import { GoogleGenAI, ThinkingLevel, type GenerateContentResponse } from '@google/genai';

export const PRIMARY_TEXT_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_TEXT_MODEL = 'gemini-3.1-flash-lite';
export const TEXT_MODEL = PRIMARY_TEXT_MODEL;

export type RequestedModelId = 'auto' | typeof PRIMARY_TEXT_MODEL | typeof FALLBACK_TEXT_MODEL;

export interface AvailableModelInfo {
  id: RequestedModelId;
  name: string;
  description: string;
  tier: 'free';
}

export const AVAILABLE_TEXT_MODELS: AvailableModelInfo[] = [
  {
    id: 'auto',
    name: 'Auto (Recommended)',
    description: 'Uses Gemini 4 Hydrogen with automatic fallback to Gemini 3.1 Flash-Lite if busy.',
    tier: 'free',
  },
  {
    id: PRIMARY_TEXT_MODEL,
    name: 'Gemini 4 Hydrogen',
    description: 'Higher reasoning quality for complex writing, study breakdowns, and debugging.',
    tier: 'free',
  },
  {
    id: FALLBACK_TEXT_MODEL,
    name: 'Gemini 3.1 Flash-Lite',
    description: 'Fast, low-latency model ideal for quick chats, translations, and prompt drafting.',
    tier: 'free',
  },
];

const ALLOWED_TEXT_MODELS = new Set<string>([
  'auto',
  PRIMARY_TEXT_MODEL,
  FALLBACK_TEXT_MODEL,
]);

const ALLOWED_IMAGE_MODELS = new Set([
  'gemini-3.1-flash-lite-image',
  'gemini-nano-banana-2.1',
  'gemini-3-pro-image',
]);

// Short cooldown if the primary model hits rate limit / overload so subsequent
// auto requests respond immediately on the fast free-tier fallback model.
let primaryCooldownUntil = 0;

export interface NormalizedApiError {
  status: number;
  code: string;
  message: string;
  hint?: string;
}

export function sanitizeRequestedModel(model?: unknown): RequestedModelId {
  if (typeof model === 'string' && ALLOWED_TEXT_MODELS.has(model)) {
    return model as RequestedModelId;
  }
  return 'auto';
}

export function getApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return key;
}

export function getConfiguredImageModel(): string | null {
  const configured = process.env.GEMINI_IMAGE_MODEL?.trim();
  if (!configured) return null;
  return ALLOWED_IMAGE_MODELS.has(configured) ? configured : null;
}

export function createGeminiClient(): GoogleGenAI {
  const apiKey = getApiKey();
  if (!apiKey) {
    throw Object.assign(
      new Error('Gemini API key is not configured on the server.'),
      { status: 503, code: 'API_KEY_MISSING' }
    );
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function getCapabilities() {
  const apiKeyConfigured = Boolean(getApiKey());
  const imageModel = getConfiguredImageModel();
  const imageGenerationAvailable = apiKeyConfigured && Boolean(imageModel);

  return {
    textAvailable: apiKeyConfigured,
    textModel: PRIMARY_TEXT_MODEL,
    fallbackTextModel: FALLBACK_TEXT_MODEL,
    availableModels: apiKeyConfigured ? AVAILABLE_TEXT_MODELS : [],
    imageGenerationAvailable,
    imageModel,
    imageUnavailableReason: !apiKeyConfigured
      ? 'No Gemini API key is configured on the server.'
      : !imageModel
        ? 'Live image rendering requires a supported Gemini image model and billing-enabled API access.'
        : null,
    storage: {
      cloudConfigured: false,
      mode: 'browser-local' as const,
      note: 'No server database is configured. Chat history is kept on this browser only when local persistence is enabled in Settings.',
    },
  };
}

function redactSecrets(text: string): string {
  // Defensively strip any accidental AIza... key fragments from error strings
  return text.replace(/AIza[0-9A-Za-z\-_]{15,}/g, '[REDACTED_KEY]');
}

function extractReadableMessage(raw: string): string {
  const trimmed = redactSecrets(raw.trim());
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: { message?: string };
        message?: string;
      };
      if (parsed?.error?.message) return redactSecrets(parsed.error.message);
      if (parsed?.message) return redactSecrets(parsed.message);
    } catch {
      // fall through
    }
  }
  return trimmed;
}

export function normalizeGeminiError(err: unknown): NormalizedApiError {
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : 'An unexpected AI service error occurred.';

  const cleanMessage = extractReadableMessage(rawMessage);

  const statusFromErr =
    typeof (err as { status?: unknown })?.status === 'number'
      ? (err as { status: number }).status
      : undefined;

  const codeFromErr =
    typeof (err as { code?: unknown })?.code === 'string'
      ? (err as { code: string }).code
      : undefined;

  if (codeFromErr === 'API_KEY_MISSING' || rawMessage.includes('API_KEY_MISSING')) {
    return {
      status: 503,
      code: 'API_KEY_MISSING',
      message: 'AI service is currently unavailable because GEMINI_API_KEY is not configured.',
      hint: 'Add a valid Gemini API key in Settings > Secrets and restart the workspace.',
    };
  }

  if (
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('API key not valid') ||
    statusFromErr === 401
  ) {
    return {
      status: 401,
      code: 'API_KEY_INVALID',
      message: 'The configured Gemini API key was rejected by the service.',
      hint: 'Verify your Gemini API key in Settings > Secrets.',
    };
  }

  if (rawMessage.includes('PERMISSION_DENIED') || statusFromErr === 403) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message: 'Access to this Gemini model was denied for the current API key.',
      hint: 'Check key permissions or select an authorized key in Settings > Secrets.',
    };
  }

  if (
    rawMessage.includes('RESOURCE_EXHAUSTED') ||
    rawMessage.includes('quota') ||
    statusFromErr === 429
  ) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message: 'Rate limit or quota reached for the selected Gemini model.',
      hint: 'Wait a few seconds and click Retry, or switch to Gemini 3.1 Flash-Lite in the model selector.',
    };
  }

  if (rawMessage.includes('NOT_FOUND') || statusFromErr === 404) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      message: 'The requested Gemini model is unavailable or unsupported.',
      hint: 'Switch to Auto or another available model in the sidebar or Settings.',
    };
  }

  if (
    rawMessage.includes('UNAVAILABLE') ||
    rawMessage.includes('overloaded') ||
    rawMessage.includes('high demand') ||
    statusFromErr === 503
  ) {
    return {
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'The Gemini service is experiencing temporary high demand.',
      hint: 'Please wait a moment and click Retry.',
    };
  }

  if (rawMessage.includes('SAFETY') || rawMessage.includes('blocked')) {
    return {
      status: 422,
      code: 'CONTENT_BLOCKED',
      message: 'The request could not be completed due to safety filters.',
      hint: 'Try rephrasing your input with clearer or safer context.',
    };
  }

  return {
    status: statusFromErr && statusFromErr >= 400 && statusFromErr < 600 ? statusFromErr : 502,
    code: codeFromErr || 'AI_SERVICE_ERROR',
    message: cleanMessage.length > 260 ? `${cleanMessage.slice(0, 260)}...` : cleanMessage,
    hint: 'Please try again in a few seconds.',
  };
}

function shouldFallback(err: unknown): boolean {
  const normalized = normalizeGeminiError(err);
  return (
    normalized.status === 429 ||
    normalized.status === 503 ||
    normalized.status === 500 ||
    normalized.status === 404 ||
    normalized.code === 'RESOURCE_EXHAUSTED' ||
    normalized.code === 'SERVICE_UNAVAILABLE' ||
    normalized.code === 'MODEL_NOT_FOUND'
  );
}

function buildModelConfig(
  model: string,
  baseConfig: Record<string, unknown>
): Record<string, unknown> {
  if (model === PRIMARY_TEXT_MODEL) {
    return {
      ...baseConfig,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    };
  }
  return {
    ...baseConfig,
    thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
  };
}

function getOrderedTextModels(requested: RequestedModelId): string[] {
  if (requested === PRIMARY_TEXT_MODEL) {
    return [PRIMARY_TEXT_MODEL, FALLBACK_TEXT_MODEL];
  }
  if (requested === FALLBACK_TEXT_MODEL) {
    return [FALLBACK_TEXT_MODEL, PRIMARY_TEXT_MODEL];
  }
  // Auto mode respects short cooldown when primary hits 429/503
  if (Date.now() < primaryCooldownUntil) {
    return [FALLBACK_TEXT_MODEL, PRIMARY_TEXT_MODEL];
  }
  return [PRIMARY_TEXT_MODEL, FALLBACK_TEXT_MODEL];
}

export async function withRetry<T>(
  operation: () => Promise<T>,
  retries = 2,
  baseDelayMs = 700
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      const normalized = normalizeGeminiError(err);
      const isRetryable =
        normalized.status === 429 ||
        normalized.status === 502 ||
        normalized.status === 503 ||
        normalized.status === 504;

      if (!isRetryable || attempt === retries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, baseDelayMs * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

export async function generateTextWithFallback(params: {
  contents: unknown;
  config?: Record<string, unknown>;
  requestedModel?: RequestedModelId;
}): Promise<{
  response: GenerateContentResponse;
  usedModel: string;
  fallbackUsed: boolean;
}> {
  const ai = createGeminiClient();
  const requested = params.requestedModel ?? 'auto';
  const models = getOrderedTextModels(requested);
  let lastError: unknown;

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const isLastModel = i === models.length - 1;
    const retriesForModel = model === FALLBACK_TEXT_MODEL ? 2 : isLastModel ? 1 : 0;
    try {
      const response = await withRetry(
        () =>
          ai.models.generateContent({
            model,
            contents: params.contents as never,
            config: buildModelConfig(model, params.config ?? {}) as never,
          }),
        retriesForModel,
        1500
      );
      return {
        response,
        usedModel: model,
        fallbackUsed: model !== PRIMARY_TEXT_MODEL,
      };
    } catch (err) {
      lastError = err;
      if (model === PRIMARY_TEXT_MODEL && shouldFallback(err)) {
        primaryCooldownUntil = Date.now() + 180_000;
      }
      if (!isLastModel && shouldFallback(err)) {
        await new Promise((resolve) => setTimeout(resolve, 600));
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

export async function generateTextStreamWithFallback(params: {
  contents: unknown;
  config?: Record<string, unknown>;
  requestedModel?: RequestedModelId;
}): Promise<{
  stream: AsyncGenerator<GenerateContentResponse>;
  usedModel: string;
  fallbackUsed: boolean;
}> {
  const ai = createGeminiClient();
  const requested = params.requestedModel ?? 'auto';
  const models = getOrderedTextModels(requested);
  let lastError: unknown;

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    try {
      const stream = await withRetry(() =>
        ai.models.generateContentStream({
          model,
          contents: params.contents as never,
          config: buildModelConfig(model, params.config ?? {}) as never,
        })
      );
      return {
        stream,
        usedModel: model,
        fallbackUsed: i > 0,
      };
    } catch (err) {
      lastError = err;
      if (model === PRIMARY_TEXT_MODEL && shouldFallback(err)) {
        primaryCooldownUntil = Date.now() + 60_000;
      }
      if (i < models.length - 1 && shouldFallback(err)) {
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

export function parseJsonSafely<T>(rawText: string | undefined, fallback: T): T {
  const trimmed = (rawText ?? '').trim();
  if (!trimmed) return fallback;

  // Strip optional markdown code fences if present
  const cleaned = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}

export function getResponseStyleInstruction(style?: string): string {
  switch (style) {
    case 'concise':
      return 'Keep responses crisp, direct, and concise while remaining accurate and complete.';
    case 'detailed':
      return 'Provide thorough, well-structured explanations with clear headings and helpful examples where appropriate.';
    default:
      return 'Provide clear, well-organized, balanced responses tailored to the user’s request.';
  }
}
