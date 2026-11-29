import type {
  GeneratedPromptItem,
  ModelOptionId,
  PracticeQuestion,
  ResponseMeta,
} from '../types';
import { ApiError, postJson, streamSsePost } from './api';

export interface StreamHandlers {
  onChunk: (text: string) => void;
  onMeta?: (meta: ResponseMeta) => void;
  signal?: AbortSignal;
}

export interface TranslateResponse {
  detectedSourceLanguage: string;
  translation: string;
  pronunciation: string;
  notes: string[];
  meta?: ResponseMeta;
}

export interface StudyPracticeResponse {
  topicTitle: string;
  questions: PracticeQuestion[];
  meta?: ResponseMeta;
}

export interface PromptGeneratorResponse {
  prompts: GeneratedPromptItem[];
  meta?: ResponseMeta;
}

export interface ImagePromptResponse {
  enhancedPrompt: string;
  meta?: ResponseMeta;
}

export interface ImageGenerateResponse {
  imageDataUrl: string;
  caption?: string;
  meta?: ResponseMeta;
}

// Per-tool in-flight lock to prevent accidental double-clicks or rapid repeated submits
const inFlightByTool = new Set<string>();

async function withSingleFlight<T>(toolKey: string, task: () => Promise<T>): Promise<T> {
  if (inFlightByTool.has(toolKey)) {
    throw new ApiError('A request for this tool is already in progress.', {
      code: 'REQUEST_IN_FLIGHT',
      hint: 'Wait for the current response to finish or click Stop before sending another.',
    });
  }
  inFlightByTool.add(toolKey);
  try {
    return await task();
  } finally {
    inFlightByTool.delete(toolKey);
  }
}

export const aiService = {
  chat(
    params: {
      messages: Array<{ role: 'user' | 'model'; text: string }>;
      responseStyle: string;
      model: ModelOptionId;
    },
    handlers: StreamHandlers
  ) {
    return withSingleFlight('chat', () => streamSsePost('/api/ai/chat', params, handlers));
  },

  writer(
    params: {
      mode: 'article' | 'email' | 'rewrite' | 'summarize';
      input: string;
      tone: string;
      length: string;
      audience?: string;
      recipient?: string;
      model: ModelOptionId;
      previousOutput?: string;
      followUp?: string;
    },
    handlers: StreamHandlers
  ) {
    return withSingleFlight('writer', () => streamSsePost('/api/ai/writer', params, handlers));
  },

  studyStream(
    params: {
      mode: 'explain' | 'notes' | 'qa';
      topic: string;
      level: string;
      context?: string;
      model: ModelOptionId;
      previousOutput?: string;
      followUp?: string;
    },
    handlers: StreamHandlers
  ) {
    return withSingleFlight('study', () => streamSsePost('/api/ai/study', params, handlers));
  },

  studyPractice(
    params: {
      topic: string;
      level: string;
      context?: string;
      questionCount: number;
      model: ModelOptionId;
    },
    signal?: AbortSignal
  ) {
    return withSingleFlight('study', () =>
      postJson<StudyPracticeResponse>(
        '/api/ai/study',
        { ...params, mode: 'practice' },
        signal
      )
    );
  },

  translate(
    params: {
      text: string;
      sourceLang: string;
      targetLang: string;
      tone: string;
      includeNotes: boolean;
      model: ModelOptionId;
    },
    signal?: AbortSignal
  ) {
    return withSingleFlight('translator', () =>
      postJson<TranslateResponse>('/api/ai/translate', params, signal)
    );
  },

  generatePrompts(
    params: {
      category: string;
      goal: string;
      context?: string;
      outputFormat?: string;
      constraints?: string;
      model: ModelOptionId;
    },
    signal?: AbortSignal
  ) {
    return withSingleFlight('prompts', () =>
      postJson<PromptGeneratorResponse>('/api/ai/prompts', params, signal)
    );
  },

  code(
    params: {
      mode: 'explain' | 'debug' | 'example';
      language: string;
      code?: string;
      errorMessage?: string;
      goal?: string;
      model: ModelOptionId;
      previousOutput?: string;
      followUp?: string;
    },
    handlers: StreamHandlers
  ) {
    return withSingleFlight('coding', () => streamSsePost('/api/ai/code', params, handlers));
  },

  document(
    params: {
      document: {
        fileName: string;
        mimeType: string;
        textContent?: string;
        base64Data?: string;
      };
      messages: Array<{ role: 'user' | 'model'; text: string }>;
      model: ModelOptionId;
    },
    handlers: StreamHandlers
  ) {
    return withSingleFlight('documents', () =>
      streamSsePost('/api/ai/document', params, handlers)
    );
  },

  refineImagePrompt(
    params: {
      mode: 'create' | 'edit';
      prompt: string;
      style: string;
      aspectRatio: string;
      model: ModelOptionId;
      referenceImage?: { data: string; mimeType: string };
    },
    signal?: AbortSignal
  ) {
    return withSingleFlight('image-prompt', () =>
      postJson<ImagePromptResponse>('/api/ai/image-prompt', params, signal)
    );
  },

  generateImage(
    params: {
      prompt: string;
      style: string;
      aspectRatio: string;
      negativePrompt?: string;
    },
    signal?: AbortSignal
  ) {
    return withSingleFlight('image-generate', () =>
      postJson<ImageGenerateResponse>('/api/ai/image', params, signal)
    );
  },
};
