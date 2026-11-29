import { gameAudio } from './audio';

export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export interface HudSnapshot {
  state: GameState;
  score: number;
  bestScore: number;
  wave: number;
  hp: number;
  maxHp: number;
  combo: number;
  peakCombo: number;
  coresCollected: number;
  dronesShattered: number;
  dashCharge: number; // 0..1
  waveBanner: string | null;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface Star {
  x: number;
  y: number;
  depth: number;
  size: number;
  alpha: number;
}

interface CoreOrb {
  id: number;
  x: number;
  y: number;
  radius: number;
  pulse: number;
  kind: 'energy' | 'repair';
}

interface Drone {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  angle: number;
  speed: number;
  windup: number; // >0 = spawning telegraph
  hitFlash: number;
}

interface BeamHazard {
  id: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  telegraph: number; // counts down from ~0.85s
  maxTelegraph: number;
  activeTime: number; // brief lethal beam flash
  maxActive: number;
  width: number;
}

interface NovaHazard {
  id: number;
  x: number;
  y: number;
  telegraph: number; // counts down from ~0.9s
  maxTelegraph: number;
  radius: number;
  maxRadius: number;
  expandSpeed: number;
  triggered: boolean;
  hitPlayer: boolean;
}

const BEST_SCORE_KEY = 'prompt1_nebula_pulse_best_v1';
const PARTICLE_POOL_SIZE = 240;

export class NebulaPulseEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHudChange: (snapshot: HudSnapshot) => void;

  private width = 960;
  private height = 600;
  private dpr = 1;

  private rafId: number | null = null;
  private lastTime = 0;
  private elapsed = 0;

  private state: GameState = 'TITLE_MENU';
  private score = 0;
  private bestScore = 0;
  private wave = 1;
  private coresCollected = 0;
  private dronesShattered = 0;
  private combo = 1;
  private peakCombo = 1;
  private comboTimer = 0;
  private waveBanner: string | null = null;
  private waveBannerTimer = 0;

  // Player state
  private player = {
    x: 480,
    y: 300,
    vx: 0,
    vy: 0,
    angle: -Math.PI / 2,
    radius: 14,
    hp: 3,
    maxHp: 3,
    invuln: 0,
    dashTime: 0,
    dashCooldown: 0,
    dashMaxCooldown: 1.35,
    dashDirX: 0,
    dashDirY: -1,
    squashX: 1,
    squashY: 1,
    hitFlash: 0,
    trailTimer: 0,
  };

  // Input state (strictly separating held vs edge-triggered + buffer)
  private heldKeys = new Set<string>();
  private dashBufferTimer = 0;
  private pointerActive = false;
  private pointerTargetX = 480;
  private pointerTargetY = 300;

  // Juice
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private screenFlashAlpha = 0;
  private screenFlashColor = '#ffffff';

  // Entities
  private nextEntityId = 1;
  private stars: Star[] = [];
  private particles: Particle[] = [];
  private cores: CoreOrb[] = [];
  private drones: Drone[] = [];
  private beams: BeamHazard[] = [];
  private novas: NovaHazard[] = [];

  // Spawners
  private droneSpawnTimer = 1.1;
  private beamSpawnTimer = 4.5;
  private novaSpawnTimer = 7.5;
  private hudSyncTimer = 0;

  constructor(canvas: HTMLCanvasElement, onHudChange: (snapshot: HudSnapshot) => void) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context.');
    }
    this.ctx = context;
    this.onHudChange = onHudChange;

    try {
      const saved = Number(localStorage.getItem(BEST_SCORE_KEY) || '0');
      if (Number.isFinite(saved) && saved > 0) this.bestScore = saved;
    } catch {
      // ignore
    }

    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        size: 2,
        color: '#a78bfa',
      });
    }

    this.resize();
    this.initStars();
    this.bindEvents();
    this.emitHud();

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private initStars() {
    this.stars = [];
    for (let i = 0; i < 95; i++) {
      const depth = 0.25 + Math.random() * 0.75;
      this.stars.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        depth,
        size: 0.9 + depth * 1.4,
        alpha: 0.2 + depth * 0.55,
      });
    }
  }

  private resize = () => {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect?.width || window.innerWidth));
    const h = Math.max(320, Math.floor(rect?.height || window.innerHeight));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = w;
    this.height = h;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;

    // Keep player inside bounds on resize
    this.player.x = Math.min(Math.max(this.player.x, 36), w - 36);
    this.player.y = Math.min(Math.max(this.player.y, 36), h - 36);
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      (e.target instanceof HTMLElement &&
        (e.target.tagName === 'INPUT' ||
          e.target.tagName === 'TEXTAREA' ||
          e.target.tagName === 'SELECT' ||
          e.target.isContentEditable))
    ) {
      return;
    }

    const code = e.code;

    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (this.state === 'PLAYING') {
        this.pauseGame();
      } else if (this.state === 'PAUSED') {
        this.resumeGame();
      }
      return;
    }

    if (this.state === 'TITLE_MENU' && (code === 'Enter' || code === 'Space')) {
      this.startNewGame();
      return;
    }

    if (this.state === 'GAME_OVER' && (code === 'Enter' || code === 'Space')) {
      this.startNewGame();
      return;
    }

    if (this.state !== 'PLAYING') return;

    // Edge-triggered Dash with 120ms input buffer
    if ((code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') && !e.repeat) {
      this.dashBufferTimer = 0.12;
    }

    this.heldKeys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.heldKeys.delete(e.code);
  };

  private handleBlur = () => {
    this.heldKeys.clear();
    this.pointerActive = false;
    if (this.state === 'PLAYING') {
      this.pauseGame();
    }
  };

  private handlePointerDown = (e: PointerEvent) => {
    if (this.state !== 'PLAYING') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const rect = this.canvas.getBoundingClientRect();
    this.pointerActive = true;
    this.pointerTargetX = e.clientX - rect.left;
    this.pointerTargetY = e.clientY - rect.top;
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (!this.pointerActive || this.state !== 'PLAYING') return;
    const rect = this.canvas.getBoundingClientRect();
    this.pointerTargetX = e.clientX - rect.left;
    this.pointerTargetY = e.clientY - rect.top;
  };

  private handlePointerUp = () => {
    this.pointerActive = false;
  };

  private bindEvents() {
    window.addEventListener('resize', this.resize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
  }

  destroy() {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
  }

  triggerDash() {
    if (this.state === 'PLAYING') {
      this.dashBufferTimer = 0.14;
    }
  }

  startNewGame() {
    this.state = 'PLAYING';
    this.score = 0;
    this.wave = 1;
    this.coresCollected = 0;
    this.dronesShattered = 0;
    this.combo = 1;
    this.peakCombo = 1;
    this.comboTimer = 0;
    this.waveBanner = 'WAVE 1';
    this.waveBannerTimer = 1.6;

    this.player = {
      x: this.width / 2,
      y: this.height / 2,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
      radius: 14,
      hp: 3,
      maxHp: 3,
      invuln: 1.0,
      dashTime: 0,
      dashCooldown: 0,
      dashMaxCooldown: 1.35,
      dashDirX: 0,
      dashDirY: -1,
      squashX: 1,
      squashY: 1,
      hitFlash: 0,
      trailTimer: 0,
    };

    this.heldKeys.clear();
    this.dashBufferTimer = 0;
    this.pointerActive = false;
    this.hitstopTimer = 0;
    this.shakeIntensity = 0;
    this.screenFlashAlpha = 0;

    this.cores = [];
    this.drones = [];
    this.beams = [];
    this.novas = [];
    for (const p of this.particles) p.active = false;

    this.droneSpawnTimer = 1.0;
    this.beamSpawnTimer = 4.2;
    this.novaSpawnTimer = 7.0;

    // Seed initial collectible cores
    this.spawnCore('energy');
    this.spawnCore('energy');
    this.spawnDrone();

    gameAudio.playStart();
    this.emitHud();
  }

  pauseGame() {
    if (this.state !== 'PLAYING') return;
    this.state = 'PAUSED';
    this.heldKeys.clear();
    this.pointerActive = false;
    this.emitHud();
  }

  resumeGame() {
    if (this.state !== 'PAUSED') return;
    this.state = 'PLAYING';
    this.lastTime = performance.now();
    this.emitHud();
  }

  returnToTitle() {
    this.state = 'TITLE_MENU';
    this.heldKeys.clear();
    this.pointerActive = false;
    this.emitHud();
  }

  private saveBestScore() {
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      try {
        localStorage.setItem(BEST_SCORE_KEY, String(this.bestScore));
      } catch {
        // ignore
      }
    }
  }

  private emitHud() {
    const dashCharge =
      this.player.dashCooldown <= 0
        ? 1
        : Math.max(0, Math.min(1, 1 - this.player.dashCooldown / this.player.dashMaxCooldown));

    this.onHudChange({
      state: this.state,
      score: this.score,
      bestScore: this.bestScore,
      wave: this.wave,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      combo: this.combo,
      peakCombo: this.peakCombo,
      coresCollected: this.coresCollected,
      dronesShattered: this.dronesShattered,
      dashCharge,
      waveBanner: this.waveBanner,
    });
  }

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    color: string,
    maxLife: number
  ) {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) {
        p.active = true;
        p.x = x;
        p.y = y;
        p.vx = vx;
        p.vy = vy;
        p.size = size;
        p.color = color;
        p.life = maxLife;
        p.maxLife = maxLife;
        return;
      }
    }
  }

  private burstParticles(x: number, y: number, color: string, count: number, speed = 180) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = speed * (0.4 + Math.random() * 0.9);
      this.spawnParticle(
        x,
        y,
        Math.cos(angle) * spd,
        Math.sin(angle) * spd,
        2 + Math.random() * 2.8,
        color,
        0.28 + Math.random() * 0.32
      );
    }
  }

  private spawnCore(kind: 'energy' | 'repair') {
    const margin = 64;
    let x = margin + Math.random() * Math.max(40, this.width - margin * 2);
    let y = margin + Math.random() * Math.max(40, this.height - margin * 2);

    // Avoid spawning directly on top of the player
    for (let tries = 0; tries < 8; tries++) {
      const dist = Math.hypot(x - this.player.x, y - this.player.y);
      if (dist > 130) break;
      x = margin + Math.random() * Math.max(40, this.width - margin * 2);
      y = margin + Math.random() * Math.max(40, this.height - margin * 2);
    }

    this.cores.push({
      id: this.nextEntityId++,
      x,
      y,
      radius: kind === 'repair' ? 12 : 10,
      pulse: Math.random() * Math.PI * 2,
      kind,
    });
  }

  private spawnDrone() {
    const edge = Math.floor(Math.random() * 4);
    let x = 0;
    let y = 0;
    const pad = 42;
    if (edge === 0) {
      x = pad + Math.random() * (this.width - pad * 2);
      y = pad;
    } else if (edge === 1) {
      x = this.width - pad;
      y = pad + Math.random() * (this.height - pad * 2);
    } else if (edge === 2) {
      x = pad + Math.random() * (this.width - pad * 2);
      y = this.height - pad;
    } else {
      x = pad;
      y = pad + Math.random() * (this.height - pad * 2);
    }

    const baseSpeed = 95 + this.wave * 15 + Math.random() * 30;
    this.drones.push({
      id: this.nextEntityId++,
      x,
      y,
      vx: 0,
      vy: 0,
      radius: 13,
      angle: 0,
      speed: Math.min(baseSpeed, 255),
      windup: 0.72,
      hitFlash: 0,
    });
  }

  private spawnBeam() {
    const horizontal = Math.random() < 0.5;
    let x1 = 0;
    let y1 = 0;
    let x2 = 0;
    let y2 = 0;

    if (horizontal) {
      const targetY = Math.min(
        Math.max(this.player.y + (Math.random() - 0.5) * 120, 60),
        this.height - 60
      );
      x1 = 0;
      y1 = targetY;
      x2 = this.width;
      y2 = targetY + (Math.random() - 0.5) * 70;
    } else {
      const targetX = Math.min(
        Math.max(this.player.x + (Math.random() - 0.5) * 120, 60),
        this.width - 60
      );
      x1 = targetX;
      y1 = 0;
      x2 = targetX + (Math.random() - 0.5) * 70;
      y2 = this.height;
    }

    const telegraph = Math.max(0.62, 0.9 - this.wave * 0.03);
    this.beams.push({
      id: this.nextEntityId++,
      x1,
      y1,
      x2,
      y2,
      telegraph,
      maxTelegraph: telegraph,
      activeTime: 0.24,
      maxActive: 0.24,
      width: 14,
    });
    gameAudio.playTelegraph();
  }

  private spawnNova() {
    const margin = 90;
    const x = margin + Math.random() * Math.max(40, this.width - margin * 2);
    const y = margin + Math.random() * Math.max(40, this.height - margin * 2);
    const telegraph = Math.max(0.68, 0.95 - this.wave * 0.025);

    this.novas.push({
      id: this.nextEntityId++,
      x,
      y,
      telegraph,
      maxTelegraph: telegraph,
      radius: 14,
      maxRadius: 155 + Math.min(this.wave * 10, 75),
      expandSpeed: 290 + Math.min(this.wave * 18, 120),
      triggered: false,
      hitPlayer: false,
    });
    gameAudio.playTelegraph();
  }

  private damagePlayer(sourceX: number, sourceY: number) {
    if (this.player.invuln > 0 || this.player.dashTime > 0) return;

    this.player.hp -= 1;
    this.player.invuln = 1.45;
    this.player.hitFlash = 0.22;
    this.combo = 1;
    this.comboTimer = 0;
    this.hitstopTimer = 0.065;
    this.shakeIntensity = 12;
    this.screenFlashAlpha = 0.28;
    this.screenFlashColor = '#f43f5e';

    const dx = this.player.x - sourceX;
    const dy = this.player.y - sourceY;
    const len = Math.hypot(dx, dy) || 1;
    this.player.vx = (dx / len) * 280;
    this.player.vy = (dy / len) * 280;

    this.burstParticles(this.player.x, this.player.y, '#fb7185', 22, 240);

    if (this.player.hp <= 0) {
      this.player.hp = 0;
      this.state = 'GAME_OVER';
      this.saveBestScore();
      gameAudio.playGameOver();
    } else {
      gameAudio.playDamage();
    }
    this.emitHud();
  }

  private pointToSegmentDist(
    px: number,
    py: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number
  ): number {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  private update(dt: number) {
    this.elapsed += dt;

    // Star parallax drift
    const starSpeed = this.state === 'PLAYING' ? 22 : 12;
    for (const s of this.stars) {
      s.y += starSpeed * s.depth * dt;
      if (s.y > this.height + 4) {
        s.y = -4;
        s.x = Math.random() * this.width;
      }
    }

    // Update particles always (smooth even in attract/end)
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
    }

    if (this.state !== 'PLAYING') {
      return;
    }

    // Decay screen shake & flash
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 36);
    this.screenFlashAlpha = Math.max(0, this.screenFlashAlpha - dt * 1.4);

    if (this.waveBannerTimer > 0) {
      this.waveBannerTimer -= dt;
      if (this.waveBannerTimer <= 0) {
        this.waveBanner = null;
        this.emitHud();
      }
    }

    // Hitstop freeze frame for tactile impact weight
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    // Timers
    if (this.player.invuln > 0) this.player.invuln = Math.max(0, this.player.invuln - dt);
    if (this.player.hitFlash > 0) this.player.hitFlash = Math.max(0, this.player.hitFlash - dt);
    if (this.player.dashCooldown > 0) {
      this.player.dashCooldown = Math.max(0, this.player.dashCooldown - dt);
    }
    if (this.dashBufferTimer > 0) {
      this.dashBufferTimer = Math.max(0, this.dashBufferTimer - dt);
    }

    if (this.combo > 1) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 1;
        this.emitHud();
      }
    }

    // Movement input vector
    let ix = 0;
    let iy = 0;
    if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) iy -= 1;
    if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) iy += 1;
    if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) ix -= 1;
    if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) ix += 1;

    if (ix === 0 && iy === 0 && this.pointerActive) {
      const pdx = this.pointerTargetX - this.player.x;
      const pdy = this.pointerTargetY - this.player.y;
      const dist = Math.hypot(pdx, pdy);
      if (dist > 14) {
        ix = pdx / dist;
        iy = pdy / dist;
      }
    } else if (ix !== 0 || iy !== 0) {
      const mag = Math.hypot(ix, iy);
      ix /= mag;
      iy /= mag;
    }

    // Execute buffered Dash when ready
    if (this.dashBufferTimer > 0 && this.player.dashCooldown <= 0 && this.player.dashTime <= 0) {
      this.dashBufferTimer = 0;
      this.player.dashTime = 0.17;
      this.player.dashCooldown = this.player.dashMaxCooldown;
      const dirX = ix !== 0 || iy !== 0 ? ix : Math.cos(this.player.angle);
      const dirY = ix !== 0 || iy !== 0 ? iy : Math.sin(this.player.angle);
      this.player.dashDirX = dirX;
      this.player.dashDirY = dirY;
      this.player.squashX = 1.42;
      this.player.squashY = 0.68;
      this.shakeIntensity = Math.max(this.shakeIntensity, 4);
      this.burstParticles(this.player.x, this.player.y, '#a78bfa', 10, 140);
      gameAudio.playDash();
    }

    // Physics update
    if (this.player.dashTime > 0) {
      this.player.dashTime -= dt;
      const dashSpeed = 760;
      this.player.vx = this.player.dashDirX * dashSpeed;
      this.player.vy = this.player.dashDirY * dashSpeed;
      this.player.angle = Math.atan2(this.player.dashDirY, this.player.dashDirX);
      this.spawnParticle(
        this.player.x,
        this.player.y,
        -this.player.dashDirX * 60 + (Math.random() - 0.5) * 40,
        -this.player.dashDirY * 60 + (Math.random() - 0.5) * 40,
        5,
        '#c4b5fd',
        0.18
      );
    } else {
      const maxSpeed = 335;
      const accel = 18;
      const targetVx = ix * maxSpeed;
      const targetVy = iy * maxSpeed;
      this.player.vx += (targetVx - this.player.vx) * Math.min(1, accel * dt);
      this.player.vy += (targetVy - this.player.vy) * Math.min(1, accel * dt);

      const speed = Math.hypot(this.player.vx, this.player.vy);
      if (speed > 25) {
        const desiredAngle = Math.atan2(this.player.vy, this.player.vx);
        let diff = desiredAngle - this.player.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.player.angle += diff * Math.min(1, 16 * dt);

        this.player.trailTimer -= dt;
        if (this.player.trailTimer <= 0) {
          this.player.trailTimer = 0.035;
          this.spawnParticle(
            this.player.x - Math.cos(this.player.angle) * 12,
            this.player.y - Math.sin(this.player.angle) * 12,
            -this.player.vx * 0.25,
            -this.player.vy * 0.25,
            2.4,
            '#7c3aed',
            0.22
          );
        }
      }
    }

    // Spring squash-and-stretch back to 1,1
    this.player.squashX += (1 - this.player.squashX) * Math.min(1, 14 * dt);
    this.player.squashY += (1 - this.player.squashY) * Math.min(1, 14 * dt);

    this.player.x += this.player.vx * dt;
    this.player.y += this.player.vy * dt;

    // Arena boundary clamp
    const pad = 22;
    if (this.player.x < pad) {
      this.player.x = pad;
      this.player.vx = Math.max(0, this.player.vx);
    } else if (this.player.x > this.width - pad) {
      this.player.x = this.width - pad;
      this.player.vx = Math.min(0, this.player.vx);
    }
    if (this.player.y < pad) {
      this.player.y = pad;
      this.player.vy = Math.max(0, this.player.vy);
    } else if (this.player.y > this.height - pad) {
      this.player.y = this.height - pad;
      this.player.vy = Math.min(0, this.player.vy);
    }

    // Collectibles
    for (let i = this.cores.length - 1; i >= 0; i--) {
      const core = this.cores[i];
      core.pulse += dt * 4.5;
      const dist = Math.hypot(this.player.x - core.x, this.player.y - core.y);
      const pickupRadius = this.player.radius + core.radius + (this.player.dashTime > 0 ? 14 : 6);
      if (dist <= pickupRadius) {
        this.cores.splice(i, 1);

        if (core.kind === 'repair') {
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + 1);
          this.score += 150 * this.combo;
          this.burstParticles(core.x, core.y, '#34d399', 18, 200);
          gameAudio.playWaveUp();
        } else {
          this.coresCollected += 1;
          this.score += 100 * this.combo;
          this.combo = Math.min(8, this.combo + 1);
          this.peakCombo = Math.max(this.peakCombo, this.combo);
          this.comboTimer = 4.5;
          // Reward aggressive collection with instant dash recharge boost
          this.player.dashCooldown = Math.max(0, this.player.dashCooldown - 0.55);
          this.burstParticles(core.x, core.y, '#fbbf24', 16, 190);
          gameAudio.playCorePickup(this.combo);

          // Wave progression every 5 cores
          const nextWave = Math.floor(this.coresCollected / 5) + 1;
          if (nextWave > this.wave) {
            this.wave = nextWave;
            this.waveBanner = `WAVE ${this.wave}`;
            this.waveBannerTimer = 1.8;
            gameAudio.playWaveUp();
            if (this.wave % 3 === 0 && this.player.hp < this.player.maxHp) {
              this.spawnCore('repair');
            }
          }
        }

        this.saveBestScore();
        if (this.cores.filter((c) => c.kind === 'energy').length < 2) {
          this.spawnCore('energy');
        }
        this.emitHud();
      }
    }

    // Spawners with smooth difficulty ramp
    const maxDrones = Math.min(4 + this.wave * 2, 16);
    this.droneSpawnTimer -= dt;
    if (this.droneSpawnTimer <= 0 && this.drones.length < maxDrones) {
      this.spawnDrone();
      this.droneSpawnTimer = Math.max(0.75, 2.35 - this.wave * 0.16);
    }

    if (this.wave >= 2) {
      this.beamSpawnTimer -= dt;
      if (this.beamSpawnTimer <= 0) {
        this.spawnBeam();
        this.beamSpawnTimer = Math.max(2.1, 5.2 - this.wave * 0.28);
      }
    }

    if (this.wave >= 3) {
      this.novaSpawnTimer -= dt;
      if (this.novaSpawnTimer <= 0) {
        this.spawnNova();
        this.novaSpawnTimer = Math.max(2.8, 6.4 - this.wave * 0.3);
      }
    }

    // Update Drones
    for (let i = this.drones.length - 1; i >= 0; i--) {
      const d = this.drones[i];
      if (d.hitFlash > 0) d.hitFlash = Math.max(0, d.hitFlash - dt);

      if (d.windup > 0) {
        d.windup -= dt;
        d.angle += dt * 5;
        continue;
      }

      const dx = this.player.x - d.x;
      const dy = this.player.y - d.y;
      const dist = Math.hypot(dx, dy) || 1;
      const desiredVx = (dx / dist) * d.speed;
      const desiredVy = (dy / dist) * d.speed;
      d.vx += (desiredVx - d.vx) * Math.min(1, 2.2 * dt);
      d.vy += (desiredVy - d.vy) * Math.min(1, 2.2 * dt);
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.angle += dt * 2.8;

      if (dist <= this.player.radius + d.radius) {
        if (this.player.dashTime > 0) {
          // Dash-Shatter parry!
          this.drones.splice(i, 1);
          this.dronesShattered += 1;
          this.score += 150 * this.combo;
          this.combo = Math.min(8, this.combo + 1);
          this.peakCombo = Math.max(this.peakCombo, this.combo);
          this.comboTimer = 4.5;
          this.hitstopTimer = 0.045;
          this.shakeIntensity = Math.max(this.shakeIntensity, 8);
          this.screenFlashAlpha = 0.14;
          this.screenFlashColor = '#a78bfa';
          this.burstParticles(d.x, d.y, '#fb7185', 18, 250);
          this.burstParticles(d.x, d.y, '#c4b5fd', 10, 180);
          gameAudio.playShatter();
          this.saveBestScore();
          this.emitHud();
        } else {
          this.drones.splice(i, 1);
          this.damagePlayer(d.x, d.y);
        }
      }
    }

    // Update Beam Lancers
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      if (b.telegraph > 0) {
        b.telegraph -= dt;
      } else {
        b.activeTime -= dt;
        if (b.activeTime <= 0) {
          this.beams.splice(i, 1);
          continue;
        }
        const dist = this.pointToSegmentDist(
          this.player.x,
          this.player.y,
          b.x1,
          b.y1,
          b.x2,
          b.y2
        );
        if (dist <= this.player.radius + b.width * 0.45) {
          this.damagePlayer((b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2);
        }
      }
    }

    // Update Nova Pulses
    for (let i = this.novas.length - 1; i >= 0; i--) {
      const n = this.novas[i];
      if (n.telegraph > 0) {
        n.telegraph -= dt;
        continue;
      }
      if (!n.triggered) {
        n.triggered = true;
        this.shakeIntensity = Math.max(this.shakeIntensity, 4);
      }
      n.radius += n.expandSpeed * dt;
      if (n.radius >= n.maxRadius) {
        this.novas.splice(i, 1);
        continue;
      }

      if (!n.hitPlayer) {
        const dist = Math.hypot(this.player.x - n.x, this.player.y - n.y);
        if (Math.abs(dist - n.radius) <= this.player.radius + 5) {
          if (this.player.dashTime <= 0) {
            n.hitPlayer = true;
            this.damagePlayer(n.x, n.y);
          }
        }
      }
    }

    // Throttled HUD update for smooth dash meter without spamming React
    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.08) {
      this.hudSyncTimer = 0;
      this.emitHud();
    }
  }

  private render() {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Camera shake offset
    if (this.shakeIntensity > 0.1) {
      const sx = (Math.random() - 0.5) * this.shakeIntensity;
      const sy = (Math.random() - 0.5) * this.shakeIntensity;
      ctx.translate(sx, sy);
    }

    // Deep navy orbital arena background
    const bgGrad = ctx.createRadialGradient(
      this.width * 0.5,
      this.height * 0.45,
      30,
      this.width * 0.5,
      this.height * 0.5,
      Math.max(this.width, this.height) * 0.78
    );
    bgGrad.addColorStop(0, '#101A36');
    bgGrad.addColorStop(0.6, '#090F20');
    bgGrad.addColorStop(1, '#050811');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(-20, -20, this.width + 40, this.height + 40);

    // Subtle tactical arena grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.05)';
    ctx.lineWidth = 1;
    const gridStep = 64;
    ctx.beginPath();
    for (let x = gridStep; x < this.width; x += gridStep) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
    }
    for (let y = gridStep; y < this.height; y += gridStep) {
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
    }
    ctx.stroke();

    // Parallax starfield
    for (const s of this.stars) {
      ctx.fillStyle = `rgba(226, 232, 240, ${s.alpha})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Live animated attract centerpiece on Title Screen
    if (this.state === 'TITLE_MENU') {
      const cx = this.width * 0.5;
      const cy = this.height * 0.52;
      const baseR = Math.min(this.width, this.height) * 0.27;

      for (let ring = 0; ring < 3; ring++) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(this.elapsed * (ring % 2 === 0 ? 0.22 : -0.16) + ring);
        ctx.strokeStyle =
          ring === 0
            ? 'rgba(139, 92, 246, 0.28)'
            : ring === 1
              ? 'rgba(56, 189, 248, 0.16)'
              : 'rgba(251, 191, 36, 0.14)';
        ctx.lineWidth = ring === 0 ? 1.5 : 1;
        ctx.setLineDash(ring === 1 ? [10, 14] : []);
        ctx.beginPath();
        ctx.arc(0, 0, baseR + ring * 44, 0, Math.PI * 2);
        ctx.stroke();

        // Orbiting shard
        const ox = Math.cos(this.elapsed * (0.7 + ring * 0.25)) * (baseR + ring * 44);
        const oy = Math.sin(this.elapsed * (0.7 + ring * 0.25)) * (baseR + ring * 44);
        ctx.fillStyle = ring === 2 ? '#fbbf24' : '#a78bfa';
        ctx.beginPath();
        ctx.arc(ox, oy, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
      return;
    }

    // Render Nova Pulses
    for (const n of this.novas) {
      if (n.telegraph > 0) {
        const progress = 1 - n.telegraph / n.maxTelegraph;
        ctx.save();
        ctx.strokeStyle = `rgba(251, 113, 133, ${0.25 + progress * 0.55})`;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.maxRadius * (0.35 + progress * 0.65), 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = `rgba(244, 63, 94, ${0.14 + progress * 0.3})`;
        ctx.beginPath();
        ctx.arc(n.x, n.y, 12 + progress * 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        const fade = Math.max(0, 1 - n.radius / n.maxRadius);
        ctx.save();
        ctx.strokeStyle = `rgba(251, 113, 133, ${0.35 + fade * 0.65})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Render Beam Lancers
    for (const b of this.beams) {
      ctx.save();
      if (b.telegraph > 0) {
        const progress = 1 - b.telegraph / b.maxTelegraph;
        const blink = Math.sin(this.elapsed * 32) > 0 ? 0.85 : 0.35;
        ctx.strokeStyle = `rgba(251, 191, 36, ${blink * (0.35 + progress * 0.65)})`;
        ctx.lineWidth = 1.5 + progress * 1.5;
        ctx.setLineDash([10, 8]);
        ctx.beginPath();
        ctx.moveTo(b.x1, b.y1);
        ctx.lineTo(b.x2, b.y2);
        ctx.stroke();
      } else {
        const alpha = Math.max(0, b.activeTime / b.maxActive);
        ctx.strokeStyle = `rgba(244, 63, 94, ${alpha * 0.85})`;
        ctx.lineWidth = b.width;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(b.x1, b.y1);
        ctx.lineTo(b.x2, b.y2);
        ctx.stroke();

        ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
        ctx.lineWidth = b.width * 0.35;
        ctx.beginPath();
        ctx.moveTo(b.x1, b.y1);
        ctx.lineTo(b.x2, b.y2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Render Cores
    for (const core of this.cores) {
      const pulseScale = 1 + Math.sin(core.pulse) * 0.14;
      const isRepair = core.kind === 'repair';
      const primary = isRepair ? '#34d399' : '#fbbf24';
      const glow = isRepair ? 'rgba(52, 211, 153, 0.22)' : 'rgba(251, 191, 36, 0.24)';

      ctx.save();
      ctx.translate(core.x, core.y);
      ctx.scale(pulseScale, pulseScale);

      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, core.radius * 2.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(this.elapsed * 2.2);
      ctx.fillStyle = primary;
      ctx.beginPath();
      ctx.moveTo(0, -core.radius);
      ctx.lineTo(core.radius, 0);
      ctx.lineTo(0, core.radius);
      ctx.lineTo(-core.radius, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, core.radius * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Render Drones
    for (const d of this.drones) {
      ctx.save();
      ctx.translate(d.x, d.y);

      if (d.windup > 0) {
        const progress = 1 - d.windup / 0.72;
        ctx.strokeStyle = `rgba(251, 113, 133, ${0.35 + progress * 0.6})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, d.radius * (2.2 - progress * 1.1), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        continue;
      }

      ctx.rotate(d.angle);
      ctx.fillStyle = d.hitFlash > 0 ? '#ffffff' : '#f43f5e';
      ctx.strokeStyle = '#fda4af';
      ctx.lineWidth = 1.5;

      // 6-point hazard diamond/hex
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * 2 * i) / 6;
        const r = i % 2 === 0 ? d.radius : d.radius * 0.62;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#1e1b4b';
      ctx.beginPath();
      ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Render Particles
    for (const p of this.particles) {
      if (!p.active) continue;
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + alpha * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Render Player Craft
    const invulnBlink = this.player.invuln > 0 && Math.floor(this.elapsed * 22) % 2 === 0;
    if (!invulnBlink) {
      ctx.save();
      ctx.translate(this.player.x, this.player.y);
      ctx.rotate(this.player.angle);
      ctx.scale(this.player.squashX, this.player.squashY);

      // Dash aura
      if (this.player.dashTime > 0) {
        ctx.fillStyle = 'rgba(167, 139, 250, 0.35)';
        ctx.beginPath();
        ctx.arc(0, 0, this.player.radius * 1.9, 0, Math.PI * 2);
        ctx.fill();
      }

      // Sleek vector ship silhouette
      ctx.fillStyle =
        this.player.hitFlash > 0
          ? '#ffffff'
          : this.player.dashTime > 0
            ? '#ddd6fe'
            : '#a78bfa';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(-11, -11);
      ctx.lineTo(-6, 0);
      ctx.lineTo(-11, 11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Core cockpit
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(2, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Subtle impact screen flash
    if (this.screenFlashAlpha > 0.01) {
      ctx.fillStyle = this.screenFlashColor;
      ctx.globalAlpha = this.screenFlashAlpha;
      ctx.fillRect(-20, -20, this.width + 40, this.height + 40);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  private loop = (now: number) => {
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0), 0.05);

    this.update(dt);
    this.render();

    this.rafId = requestAnimationFrame(this.loop);
  };
}
