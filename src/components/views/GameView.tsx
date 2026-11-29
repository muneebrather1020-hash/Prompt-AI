import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Pause, Play, RotateCcw, Volume2, VolumeX, Zap } from 'lucide-react';
import { NebulaPulseEngine, type HudSnapshot } from '../../game/engine';
import { gameAudio } from '../../game/audio';

interface GameViewProps {
  onExit: () => void;
  onLogActivity: (action: string, preview: string) => void;
}

const INITIAL_HUD: HudSnapshot = {
  state: 'TITLE_MENU',
  score: 0,
  bestScore: 0,
  wave: 1,
  hp: 3,
  maxHp: 3,
  combo: 1,
  peakCombo: 1,
  coresCollected: 0,
  dronesShattered: 0,
  dashCharge: 1,
  waveBanner: null,
};

function ShieldPip({ filled }: { filled: boolean }) {
  return (
    <svg
      width="16"
      height="18"
      viewBox="0 0 16 18"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M8 1L14.5 3.6V8.6C14.5 12.6 11.7 15.8 8 17C4.3 15.8 1.5 12.6 1.5 8.6V3.6L8 1Z"
        fill={filled ? '#8b5cf6' : 'rgba(30, 41, 59, 0.7)'}
        stroke={filled ? '#ddd6fe' : '#475569'}
        strokeWidth="1.25"
      />
    </svg>
  );
}

function NebulaPulseWordmark() {
  return (
    <svg
      viewBox="0 0 540 116"
      className="mx-auto w-full max-w-[440px]"
      role="img"
      aria-label="Nebula Pulse"
    >
      <defs>
        <linearGradient id="npTitleGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F8FAFC" />
          <stop offset="55%" stopColor="#DDD6FE" />
          <stop offset="100%" stopColor="#A78BFA" />
        </linearGradient>
        <linearGradient id="npAccentLine" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="rgba(167,139,250,0)" />
          <stop offset="50%" stopColor="#A78BFA" />
          <stop offset="100%" stopColor="rgba(167,139,250,0)" />
        </linearGradient>
      </defs>
      {/* Emblem diamond */}
      <polygon
        points="270,6 280,16 270,26 260,16"
        fill="#FBBF24"
        stroke="#FEF3C7"
        strokeWidth="1.2"
      />
      <text
        x="270"
        y="74"
        textAnchor="middle"
        fill="url(#npTitleGrad)"
        fontFamily="Plus Jakarta Sans, sans-serif"
        fontWeight="700"
        fontSize="50"
        letterSpacing="5"
      >
        NEBULA PULSE
      </text>
      <rect x="95" y="90" width="350" height="1.5" fill="url(#npAccentLine)" />
      <text
        x="270"
        y="110"
        textAnchor="middle"
        fill="#94A3B8"
        fontFamily="JetBrains Mono, monospace"
        fontSize="11.5"
        letterSpacing="3.5"
      >
        ORBITAL ARENA · DASH &amp; SHATTER
      </text>
    </svg>
  );
}

export function GameView({ onExit, onLogActivity }: GameViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<NebulaPulseEngine | null>(null);
  const lastLoggedGameOverRef = useRef<number>(0);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new NebulaPulseEngine(canvas, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (hud.state === 'GAME_OVER' && hud.score > 0 && lastLoggedGameOverRef.current !== hud.score) {
      lastLoggedGameOverRef.current = hud.score;
      onLogActivity(
        'Nebula Pulse run',
        `Score ${hud.score.toLocaleString()} · Wave ${hud.wave} · Peak x${hud.peakCombo} combo`
      );
    }
  }, [hud.state, hud.score, hud.wave, hud.peakCombo, onLogActivity]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    gameAudio.setMuted(next);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-[#050811] select-none">
      {/* Isolated 60fps Canvas Viewport */}
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none"
        aria-label="Nebula Pulse 2D Arena"
      />

      {/* Active Play Perimeter HUD (pointer-events-none wrapper, NO backdrop-filter over active canvas) */}
      {hud.state === 'PLAYING' && (
        <div className="pointer-events-none fixed inset-0 flex flex-col justify-between p-4 sm:p-6">
          {/* Top Perimeter Clusters */}
          <div className="flex items-start justify-between gap-4">
            {/* Top-Left: Shields + Dash Meter */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2 rounded-lg border border-slate-700/70 bg-[#070C1A]/85 px-3 py-2">
                <div className="flex items-center gap-1.5">
                  {Array.from({ length: hud.maxHp }).map((_, i) => (
                    <ShieldPip key={i} filled={i < hud.hp} />
                  ))}
                </div>
                <span className="ml-1 font-mono text-xs text-slate-300 tabular-nums">
                  {hud.hp}/{hud.maxHp}
                </span>
              </div>

              <div className="flex items-center gap-2 rounded-lg border border-slate-700/60 bg-[#070C1A]/85 px-3 py-1.5">
                <Zap
                  className={`h-3.5 w-3.5 ${
                    hud.dashCharge >= 1 ? 'text-violet-300' : 'text-slate-500'
                  }`}
                />
                <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full transition-transform duration-75 origin-left ${
                      hud.dashCharge >= 1 ? 'bg-violet-400' : 'bg-slate-500'
                    }`}
                    style={{ transform: `scaleX(${hud.dashCharge})` }}
                  />
                </div>
                <span className="font-mono text-[11px] text-slate-400">
                  {hud.dashCharge >= 1 ? 'READY' : 'CHARGE'}
                </span>
              </div>
            </div>

            {/* Center Wave Callout */}
            {hud.waveBanner && (
              <div className="hidden rounded-lg border border-violet-500/40 bg-[#0A1024]/90 px-4 py-1.5 font-display text-sm font-semibold tracking-widest text-violet-200 sm:block">
                {hud.waveBanner}
              </div>
            )}

            {/* Top-Right: Score / Wave / Combo + Audio/Pause Controls */}
            <div className="flex items-start gap-2.5">
              <div className="rounded-lg border border-slate-700/70 bg-[#070C1A]/85 px-3.5 py-2 text-right">
                <div className="font-mono text-lg font-semibold leading-none text-white tabular-nums sm:text-xl">
                  {hud.score.toLocaleString()}
                </div>
                <div className="mt-1 flex items-center justify-end gap-2 font-mono text-[11px] text-slate-400 tabular-nums">
                  <span>WAVE {hud.wave}</span>
                  <span aria-hidden="true">·</span>
                  <span className={hud.combo > 1 ? 'font-semibold text-amber-300' : 'text-slate-400'}>
                    x{hud.combo}
                  </span>
                </div>
              </div>

              <div className="pointer-events-auto flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700/70 bg-[#070C1A]/90 text-slate-200 transition-colors hover:border-violet-500/60 hover:text-white"
                >
                  {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.pauseGame()}
                  aria-label="Pause game"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700/70 bg-[#070C1A]/90 text-slate-200 transition-colors hover:border-violet-500/60 hover:text-white"
                >
                  <Pause className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Bottom Touch Dash Trigger (touch / narrow viewports only) */}
          <div className="flex items-end justify-end sm:hidden">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                engineRef.current?.triggerDash();
              }}
              className={`pointer-events-auto inline-flex h-14 items-center gap-2 rounded-xl border px-5 text-sm font-semibold transition-colors ${
                hud.dashCharge >= 1
                  ? 'border-violet-400 bg-violet-600/90 text-white'
                  : 'border-slate-700 bg-slate-900/80 text-slate-400'
              }`}
            >
              <Zap className="h-4 w-4" />
              <span>DASH</span>
            </button>
          </div>
        </div>
      )}

      {/* TITLE SCREEN OVERLAY */}
      {hud.state === 'TITLE_MENU' && (
        <div className="fixed inset-0 flex flex-col justify-between p-5 sm:p-8">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={onExit}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-800 bg-[#091022]/90 px-3.5 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-slate-700 hover:text-white whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Prompt1.0</span>
            </button>

            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-800 bg-[#091022]/90 text-slate-300 transition-colors hover:border-slate-700 hover:text-white"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>

          <div className="mx-auto flex w-full max-w-xl flex-col items-center text-center">
            <NebulaPulseWordmark />

            <p className="mt-5 max-w-md text-sm leading-relaxed text-slate-300">
              Collect golden resonance cores to multiply your score. Dash directly through red drones to shatter them, and time your dash to phase past expanding shockwaves.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <button
                type="button"
                onClick={() => engineRef.current?.startNewGame()}
                className="inline-flex min-h-[48px] items-center gap-2.5 rounded-xl bg-violet-600 px-8 py-3 font-display text-sm font-semibold text-white transition-colors hover:bg-violet-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 whitespace-nowrap shrink-0"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Start Game</span>
              </button>
            </div>

            {hud.bestScore > 0 && (
              <p className="mt-4 font-mono text-xs text-amber-300/90 tabular-nums">
                BEST SCORE · {hud.bestScore.toLocaleString()}
              </p>
            )}
          </div>

          <p className="text-center font-mono text-xs text-slate-400">
            WASD / Arrows or Drag Move · Space Dash &amp; Shatter · Esc Pause
          </p>
        </div>
      )}

      {/* PAUSE MODAL */}
      {hud.state === 'PAUSED' && (
        <div className="fixed inset-0 flex items-center justify-center bg-[#040710]/75 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-[#0C1326] p-6 text-center shadow-2xl">
            <h2 className="font-display text-xl font-semibold text-white">Game Paused</h2>
            <p className="mt-1 font-mono text-xs text-slate-400 tabular-nums">
              Score {hud.score.toLocaleString()} · Wave {hud.wave}
            </p>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => engineRef.current?.resumeGame()}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-violet-500 whitespace-nowrap"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Resume</span>
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.startNewGame()}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Restart Run</span>
              </button>
              <button
                type="button"
                onClick={onExit}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-slate-800 px-4 py-2.5 text-sm font-medium text-slate-400 hover:bg-slate-800/60 hover:text-white whitespace-nowrap"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Exit to Prompt1.0</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER MODAL */}
      {hud.state === 'GAME_OVER' && (
        <div className="fixed inset-0 flex items-center justify-center bg-[#040710]/80 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0C1326] p-6 shadow-2xl">
            <p className="text-center font-mono text-xs text-rose-400">SHIELDS DEPLETED</p>
            <h2 className="mt-1 text-center font-display text-2xl font-semibold text-white">
              Run Complete
            </h2>

            <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl border border-slate-800/90 bg-[#070C1A] p-4">
              <div>
                <p className="text-xs text-slate-400">Final Score</p>
                <p className="mt-0.5 font-mono text-xl font-semibold text-white tabular-nums">
                  {hud.score.toLocaleString()}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Best Score</p>
                <p className="mt-0.5 font-mono text-xl font-semibold text-amber-300 tabular-nums">
                  {hud.bestScore.toLocaleString()}
                </p>
              </div>
              <div className="border-t border-slate-800/80 pt-3">
                <p className="text-xs text-slate-400">Wave Reached</p>
                <p className="mt-0.5 font-mono text-sm font-medium text-slate-200 tabular-nums">
                  Wave {hud.wave}
                </p>
              </div>
              <div className="border-t border-slate-800/80 pt-3">
                <p className="text-xs text-slate-400">Peak Combo</p>
                <p className="mt-0.5 font-mono text-sm font-medium text-violet-300 tabular-nums">
                  x{hud.peakCombo}
                </p>
              </div>
              <div className="border-t border-slate-800/80 pt-3">
                <p className="text-xs text-slate-400">Cores Collected</p>
                <p className="mt-0.5 font-mono text-sm font-medium text-slate-200 tabular-nums">
                  {hud.coresCollected}
                </p>
              </div>
              <div className="border-t border-slate-800/80 pt-3">
                <p className="text-xs text-slate-400">Drones Shattered</p>
                <p className="mt-0.5 font-mono text-sm font-medium text-slate-200 tabular-nums">
                  {hud.dronesShattered}
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={() => engineRef.current?.startNewGame()}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-violet-500 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Play Again</span>
              </button>
              <button
                type="button"
                onClick={onExit}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-white whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Exit</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
