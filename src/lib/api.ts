import type { ResponseMeta, ServerCapabilities, UsageSnapshot } from '../types';

export class ApiError extends Error {
  code?: string;
  hint?: string;
  status?: number;
  retryAfterSec?: number;

  constructor(
    message: string,
    options?: { code?: string; hint?: string; status?: number; retryAfterSec?: number }
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = options?.code;
    this.hint = options?.hint;
    this.status = options?.status;
    this.retryAfterSec = options?.retryAfterSec;
  }
}

function wrapNetworkError(err: unknown): never {
  if (err instanceof ApiError) throw err;
  if ((err as Error)?.name === 'AbortError') throw err;

  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  throw new ApiError(
    offline
      ? 'You appear to be offline.'
      : 'Network error — unable to reach the Prompt1.0 server.',
    {
      code: 'NETWORK_ERROR',
      hint: offline
        ? 'Reconnect to the internet and click Retry.'
        : 'Check your connection or wait a moment, then click Retry.',
    }
  );
}

async function parseErrorResponse(res: Response): Promise<ApiError> {
  const retryHeader = res.headers.get('Retry-After');
  const retryHeaderSec = retryHeader ? Number.parseInt(retryHeader, 10) : NaN;

  try {
    const data = await res.json();
    const retryAfterSec =
      typeof data?.retryAfterSec === 'number'
        ? data.retryAfterSec
        : Number.isFinite(retryHeaderSec)
          ? retryHeaderSec
          : undefined;
    return new ApiError(data?.error || `Request failed (${res.status})`, {
      code: data?.code,
      hint: data?.hint,
      status: res.status,
      retryAfterSec,
    });
  } catch {
    return new ApiError(`Request failed with status ${res.status}`, {
      status: res.status,
      retryAfterSec: Number.isFinite(retryHeaderSec) ? retryHeaderSec : undefined,
    });
  }
}

export async function fetchCapabilities(): Promise<ServerCapabilities> {
  try {
    const res = await fetch('/api/capabilities');
    if (!res.ok) {
      throw await parseErrorResponse(res);
    }
    return res.json();
  } catch (err) {
    wrapNetworkError(err);
  }
}

export async function fetchUsage(): Promise<UsageSnapshot> {
  try {
    const res = await fetch('/api/usage');
    if (!res.ok) {
      throw await parseErrorResponse(res);
    }
    return res.json();
  } catch (err) {
    wrapNetworkError(err);
  }
}

export async function postJson<T>(
  url: string,
  body: Record<string, unknown>,
  signal?: AbortSignal
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    wrapNetworkError(err);
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  return res.json() as Promise<T>;
}

function processSseFrame(
  frame: string,
  callbacks: {
    onChunk: (text: string) => void;
    onMeta?: (meta: ResponseMeta) => void;
  }
): { text: string; meta?: ResponseMeta } {
  const trimmed = frame.trim();
  if (!trimmed) return { text: '' };

  const lines = trimmed.split('\n');
  let eventType = 'message';
  const dataLines: string[] = [];

  for (const line of lines) {
    if (line.startsWith(':')) continue;
    if (line.startsWith('event:')) {
      eventType = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trim());
    }
  }

  const rawData = dataLines.join('\n');
  if (!rawData) return { text: '' };

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawData);
  } catch {
    return { text: '' };
  }

  if (eventType === 'meta' || eventType === 'done') {
    const meta: ResponseMeta = {
      model: typeof parsed.model === 'string' ? parsed.model : undefined,
      fallbackUsed: typeof parsed.fallbackUsed === 'boolean' ? parsed.fallbackUsed : undefined,
      latencyMs: typeof parsed.latencyMs === 'number' ? parsed.latencyMs : undefined,
    };
    if (meta.model || meta.latencyMs !== undefined) {
      callbacks.onMeta?.(meta);
    }
    return { text: '', meta };
  }

  if (eventType === 'chunk' && typeof parsed.text === 'string') {
    callbacks.onChunk(parsed.text);
    return { text: parsed.text };
  }

  if (eventType === 'error') {
    throw new ApiError(
      typeof parsed.error === 'string' ? parsed.error : 'AI stream interrupted.',
      {
        code: typeof parsed.code === 'string' ? parsed.code : undefined,
        hint: typeof parsed.hint === 'string' ? parsed.hint : undefined,
      }
    );
  }

  return { text: '' };
}

export async function streamSsePost(
  url: string,
  body: Record<string, unknown>,
  handlers: {
    onChunk: (text: string) => void;
    onMeta?: (meta: ResponseMeta) => void;
    signal?: AbortSignal;
  }
): Promise<{ text: string; meta: ResponseMeta }> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify(body),
      signal: handlers.signal,
    });
  } catch (err) {
    wrapNetworkError(err);
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  let latestMeta: ResponseMeta = {};
  const mergedOnMeta = (meta: ResponseMeta) => {
    latestMeta = { ...latestMeta, ...meta };
    handlers.onMeta?.(latestMeta);
  };

  try {
    const reader = res.body?.getReader();
    if (!reader) {
      const text = (await res.text()).replace(/\r\n/g, '\n');
      let fullText = '';
      for (const frame of text.split('\n\n')) {
        const resFrame = processSseFrame(frame, {
          onChunk: handlers.onChunk,
          onMeta: mergedOnMeta,
        });
        fullText += resFrame.text;
      }
      return { text: fullText, meta: latestMeta };
    }

    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        break;
      }

      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
      const frames = buffer.split('\n\n');
      buffer = frames.pop() ?? '';

      for (const frame of frames) {
        const resFrame = processSseFrame(frame, {
          onChunk: handlers.onChunk,
          onMeta: mergedOnMeta,
        });
        fullText += resFrame.text;
      }
    }

    if (buffer.trim()) {
      for (const frame of buffer.replace(/\r\n/g, '\n').split('\n\n')) {
        const resFrame = processSseFrame(frame, {
          onChunk: handlers.onChunk,
          onMeta: mergedOnMeta,
        });
        fullText += resFrame.text;
      }
    }

    return { text: fullText, meta: latestMeta };
  } catch (err) {
    wrapNetworkError(err);
  }
}
