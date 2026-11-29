import type { Request, Response } from 'express';

export const MINUTE_LIMIT = 20;
export const HOUR_LIMIT = 150;
export const MAX_TEXT_INPUT_CHARS = 16_000;
const DUPLICATE_COOLDOWN_MS = 1_500;

interface RateBucket {
  timestamps: number[];
  recentFingerprints: Map<string, number>;
}

export interface UsageSnapshot {
  totalRequests: number;
  requestsLastMinute: number;
  minuteLimit: number;
  requestsLastHour: number;
  hourLimit: number;
  byTool: Record<string, number>;
  byModel: Record<string, number>;
  lastRequestAt: number | null;
  warningLevel: 'none' | 'approaching' | 'limit';
  warningMessage: string | null;
}

const buckets = new Map<string, RateBucket>();
const globalUsage = {
  totalRequests: 0,
  byTool: {} as Record<string, number>,
  byModel: {} as Record<string, number>,
  lastRequestAt: null as number | null,
};

function getClientKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'local';
}

function pruneBucket(bucket: RateBucket, now: number) {
  const oneHourAgo = now - 3_600_000;
  bucket.timestamps = bucket.timestamps.filter((ts) => ts > oneHourAgo);

  for (const [fp, ts] of bucket.recentFingerprints.entries()) {
    if (now - ts > DUPLICATE_COOLDOWN_MS * 2) {
      bucket.recentFingerprints.delete(fp);
    }
  }
}

export function checkRateLimit(
  req: Request,
  res: Response,
  fingerprint?: string
): { allowed: true } | { allowed: false } {
  const now = Date.now();
  const key = getClientKey(req);
  let bucket = buckets.get(key);
  if (!bucket) {
    bucket = { timestamps: [], recentFingerprints: new Map() };
    buckets.set(key, bucket);
  }

  pruneBucket(bucket, now);

  // Prevent accidental double-click / duplicate burst submissions within 1.5s
  if (fingerprint) {
    const lastSeen = bucket.recentFingerprints.get(fingerprint);
    if (lastSeen && now - lastSeen < DUPLICATE_COOLDOWN_MS) {
      res.setHeader('Retry-After', '2');
      res.status(429).json({
        error: 'Duplicate request detected too quickly.',
        code: 'DUPLICATE_REQUEST',
        hint: 'Your previous identical request was just received. Wait 2 seconds before retrying.',
        retryAfterSec: 2,
      });
      return { allowed: false };
    }
  }

  const oneMinAgo = now - 60_000;
  const recentMinute = bucket.timestamps.filter((ts) => ts > oneMinAgo);

  if (recentMinute.length >= MINUTE_LIMIT) {
    const oldestInWindow = recentMinute[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldestInWindow + 60_000 - now) / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    res.status(429).json({
      error: `Request limit reached (${MINUTE_LIMIT} requests per minute).`,
      code: 'RATE_LIMITED',
      hint: `Please wait ${retryAfterSec}s before sending another request.`,
      retryAfterSec,
    });
    return { allowed: false };
  }

  if (bucket.timestamps.length >= HOUR_LIMIT) {
    const oldestInHour = bucket.timestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldestInHour + 3_600_000 - now) / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    res.status(429).json({
      error: `Hourly request limit reached (${HOUR_LIMIT} requests per hour).`,
      code: 'RATE_LIMITED',
      hint: `Please wait ${Math.ceil(retryAfterSec / 60)} min before continuing.`,
      retryAfterSec,
    });
    return { allowed: false };
  }

  bucket.timestamps.push(now);
  if (fingerprint) {
    bucket.recentFingerprints.set(fingerprint, now);
  }
  return { allowed: true };
}

export function clearDuplicateFingerprint(req: Request, fingerprint?: string) {
  if (!fingerprint) return;
  const key = getClientKey(req);
  const bucket = buckets.get(key);
  bucket?.recentFingerprints.delete(fingerprint);
}

export function recordUsage(tool: string, model: string) {
  globalUsage.totalRequests += 1;
  globalUsage.byTool[tool] = (globalUsage.byTool[tool] || 0) + 1;
  globalUsage.byModel[model] = (globalUsage.byModel[model] || 0) + 1;
  globalUsage.lastRequestAt = Date.now();
}

export function getUsageSnapshot(req: Request): UsageSnapshot {
  const now = Date.now();
  const key = getClientKey(req);
  const bucket = buckets.get(key);
  let requestsLastMinute = 0;
  let requestsLastHour = 0;

  if (bucket) {
    pruneBucket(bucket, now);
    const oneMinAgo = now - 60_000;
    requestsLastMinute = bucket.timestamps.filter((ts) => ts > oneMinAgo).length;
    requestsLastHour = bucket.timestamps.length;
  }

  let warningLevel: UsageSnapshot['warningLevel'] = 'none';
  let warningMessage: string | null = null;

  if (requestsLastMinute >= MINUTE_LIMIT) {
    warningLevel = 'limit';
    warningMessage = `Per-minute limit reached (${requestsLastMinute}/${MINUTE_LIMIT}). Wait a few seconds before sending another request.`;
  } else if (requestsLastHour >= HOUR_LIMIT) {
    warningLevel = 'limit';
    warningMessage = `Hourly limit reached (${requestsLastHour}/${HOUR_LIMIT}). Usage resets on a rolling 60-minute window.`;
  } else if (requestsLastMinute >= Math.floor(MINUTE_LIMIT * 0.75)) {
    warningLevel = 'approaching';
    warningMessage = `Approaching per-minute limit (${requestsLastMinute}/${MINUTE_LIMIT} requests used). Free-tier quotas are rate-limited.`;
  } else if (requestsLastHour >= Math.floor(HOUR_LIMIT * 0.8)) {
    warningLevel = 'approaching';
    warningMessage = `Approaching hourly limit (${requestsLastHour}/${HOUR_LIMIT} requests used). Free-tier quotas are rate-limited.`;
  }

  return {
    totalRequests: globalUsage.totalRequests,
    requestsLastMinute,
    minuteLimit: MINUTE_LIMIT,
    requestsLastHour,
    hourLimit: HOUR_LIMIT,
    byTool: { ...globalUsage.byTool },
    byModel: { ...globalUsage.byModel },
    lastRequestAt: globalUsage.lastRequestAt,
    warningLevel,
    warningMessage,
  };
}
