import { Type } from '@google/genai';
import {
  getResponseStyleInstruction,
  sanitizeRequestedModel,
  type RequestedModelId,
} from './gemini.ts';
import { MAX_TEXT_INPUT_CHARS } from './usage.ts';

export const MAX_CONVERSATION_TOTAL_CHARS = 48_000;
export const MAX_BASE64_BYTES = 14_500_000; // ~10.5 MB decoded binary cap

export const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export interface ConversationTurn {
  role: 'user' | 'model';
  text: string;
}

export class ValidationError extends Error {
  status = 400;
  code = 'INVALID_INPUT';
  hint?: string;

  constructor(message: string, hint?: string) {
    super(message);
    this.name = 'ValidationError';
    this.hint = hint;
  }
}

export function validateTextLength(
  value: string,
  fieldLabel: string,
  maxChars = MAX_TEXT_INPUT_CHARS
): void {
  if (value.length > maxChars) {
    throw new ValidationError(
      `${fieldLabel} exceeds the maximum allowed length of ${maxChars.toLocaleString()} characters.`,
      'Shorten your input slightly and try again.'
    );
  }
}

export function sanitizeConversationHistory(
  rawMessages: unknown,
  maxTurns = 24
): ConversationTurn[] {
  if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
    throw new ValidationError('At least one message is required.');
  }

  const sanitized = rawMessages
    .filter(
      (m): m is ConversationTurn =>
        Boolean(m) &&
        typeof m === 'object' &&
        ((m as ConversationTurn).role === 'user' || (m as ConversationTurn).role === 'model') &&
        typeof (m as ConversationTurn).text === 'string' &&
        (m as ConversationTurn).text.trim().length > 0
    )
    .slice(-maxTurns)
    .map((m) => ({
      role: m.role,
      text: m.text.trim(),
    }));

  if (sanitized.length === 0) {
    throw new ValidationError('Message content cannot be empty.');
  }

  const latest = sanitized[sanitized.length - 1];
  validateTextLength(latest.text, 'Message');

  // Enforce a total character budget across the conversation window
  let totalChars = 0;
  const bounded: ConversationTurn[] = [];
  for (let i = sanitized.length - 1; i >= 0; i--) {
    const turn = sanitized[i];
    if (totalChars + turn.text.length > MAX_CONVERSATION_TOTAL_CHARS && bounded.length > 0) {
      break;
    }
    totalChars += turn.text.length;
    bounded.unshift(turn);
  }

  return bounded;
}

function buildContextualContents(
  initialPrompt: string,
  previousOutput?: unknown,
  followUp?: unknown
): unknown {
  const cleanPrev = typeof previousOutput === 'string' ? previousOutput.trim() : '';
  const cleanFollowUp = typeof followUp === 'string' ? followUp.trim() : '';

  if (cleanPrev && cleanFollowUp) {
    validateTextLength(cleanFollowUp, 'Follow-up instruction', 4000);
    return [
      { role: 'user', parts: [{ text: initialPrompt }] },
      { role: 'model', parts: [{ text: cleanPrev.slice(0, 24_000) }] },
      {
        role: 'user',
        parts: [
          {
            text: `Apply this contextual follow-up request based on your previous response above:\n\n${cleanFollowUp}`,
          },
        ],
      },
    ];
  }

  return initialPrompt;
}

export interface StreamTaskSpec {
  tool: string;
  contents: unknown;
  systemInstruction: string;
  requestedModel: RequestedModelId;
  fingerprint: string;
}

export interface JsonTaskSpec {
  tool: string;
  contents: unknown;
  systemInstruction: string;
  requestedModel: RequestedModelId;
  responseSchema?: Record<string, unknown>;
  fingerprint: string;
}

// ---------------------------------------------------------------------------
// 1. AI Chat
// ---------------------------------------------------------------------------
export function buildChatSpec(body: Record<string, unknown>): StreamTaskSpec {
  const history = sanitizeConversationHistory(body.messages, 24);
  const responseStyle = typeof body.responseStyle === 'string' ? body.responseStyle : 'balanced';
  const requestedModel = sanitizeRequestedModel(body.model);

  const contents = history.map((m) => ({
    role: m.role,
    parts: [{ text: m.text }],
  }));

  const systemInstruction = [
    'You are Prompt1.0 Assistant, a clear, accurate, and helpful AI workspace assistant.',
    'Format answers using clean Markdown (headings, bullet lists, tables, and fenced code blocks with language tags when helpful).',
    'Preserve full context from earlier turns in the conversation.',
    'Never fabricate citations or claim to have performed external actions.',
    getResponseStyleInstruction(responseStyle),
  ].join(' ');

  const latest = history[history.length - 1]?.text ?? '';
  return {
    tool: 'chat',
    contents,
    systemInstruction,
    requestedModel,
    fingerprint: `chat:${requestedModel}:${responseStyle}:${history.length}:${latest.slice(0, 240)}`,
  };
}

// ---------------------------------------------------------------------------
// 2. AI Writer (with contextual follow-up support)
// ---------------------------------------------------------------------------
export function buildWriterSpec(body: Record<string, unknown>): StreamTaskSpec {
  const { mode, input, tone, length, audience, recipient, model, previousOutput, followUp } = body;
  if (typeof input !== 'string' || !input.trim()) {
    throw new ValidationError('Please provide input text or a topic.');
  }
  validateTextLength(input, 'Input');

  const cleanTone = typeof tone === 'string' && tone.trim() ? tone.trim() : 'Professional';
  const cleanLength = typeof length === 'string' && length.trim() ? length.trim() : 'Medium';
  const cleanAudience =
    typeof audience === 'string' && audience.trim() ? audience.trim() : 'General readers';

  let taskPrompt = '';
  switch (mode) {
    case 'article':
      taskPrompt = `Write a well-structured Markdown article on the following topic:\n\n"${input.trim()}"\n\nTarget audience: ${cleanAudience}\nTone: ${cleanTone}\nTarget length: ${cleanLength} (Short ~300 words, Medium ~650 words, Long ~1100 words).\nInclude a compelling title, clear subheadings, and a concise takeaway.`;
      break;
    case 'email':
      taskPrompt = `Draft a ready-to-send email based on these notes:\n\n"${input.trim()}"\n\nRecipient: ${typeof recipient === 'string' && recipient.trim() ? recipient.trim() : cleanAudience}\nTone: ${cleanTone}\nLength: ${cleanLength}.\nProvide a clear Subject line followed by the email body with natural greeting and sign-off.`;
      break;
    case 'rewrite':
      taskPrompt = `Rewrite the following text to improve clarity, flow, and impact while preserving all factual meaning:\n\n"""\n${input.trim()}\n"""\n\nDesired tone: ${cleanTone}\nDesired length: ${cleanLength}\nTarget audience: ${cleanAudience}.\nReturn the rewritten text directly, followed by a brief "Key Improvements" bullet list (3 bullets max).`;
      break;
    case 'summarize':
      taskPrompt = `Summarize the following content clearly and accurately:\n\n"""\n${input.trim()}\n"""\n\nTone: ${cleanTone}\nSummary depth: ${cleanLength}.\nStructure with a 1-paragraph executive overview followed by the essential key points as concise bullets.`;
      break;
    default:
      throw new ValidationError('Invalid AI Writer mode.');
  }

  const requestedModel = sanitizeRequestedModel(model);
  const contents = buildContextualContents(taskPrompt, previousOutput, followUp);

  return {
    tool: 'writer',
    contents,
    systemInstruction:
      'You are an expert editor and writing strategist inside Prompt1.0. Deliver clean, publication-ready Markdown without filler preambles like "Sure, here is...". When refining an existing draft via a follow-up request, return the complete updated draft.',
    requestedModel,
    fingerprint: `writer:${String(mode)}:${requestedModel}:${cleanTone}:${cleanLength}:${input.trim().slice(0, 180)}:${String(followUp ?? '').slice(0, 120)}`,
  };
}

// ---------------------------------------------------------------------------
// 3. Study Assistant (explain/notes/qa stream + practice structured JSON)
// ---------------------------------------------------------------------------
export function buildStudyPracticeSpec(body: Record<string, unknown>): JsonTaskSpec {
  const { topic, level, questionCount, context, model } = body;
  if (typeof topic !== 'string' || !topic.trim()) {
    throw new ValidationError('Please enter a topic or academic question.');
  }
  validateTextLength(topic, 'Topic', 4000);

  const cleanLevel = typeof level === 'string' && level.trim() ? level.trim() : 'Undergraduate';
  const extraContext =
    typeof context === 'string' && context.trim()
      ? `\n\nAdditional study context or syllabus notes:\n${context.trim().slice(0, 6000)}`
      : '';
  const count = Math.min(Math.max(Number(questionCount) || 5, 3), 10);
  const requestedModel = sanitizeRequestedModel(model);

  return {
    tool: 'study',
    contents: `Create ${count} high-quality multiple-choice practice questions on "${topic.trim()}" tailored for the ${cleanLevel} level.${extraContext}\n\nEach question must have 4 distinct options, exactly one correct answer index (0-3), a clear educational explanation of why the answer is right, and a difficulty label (Easy, Medium, or Hard).`,
    systemInstruction:
      'You are a rigorous academic tutor creating accurate, unambiguous practice questions.',
    requestedModel,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        topicTitle: { type: Type.STRING },
        questions: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              question: { type: Type.STRING },
              options: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              correctIndex: { type: Type.INTEGER },
              explanation: { type: Type.STRING },
              difficulty: { type: Type.STRING },
            },
            required: ['question', 'options', 'correctIndex', 'explanation', 'difficulty'],
          },
        },
      },
      required: ['topicTitle', 'questions'],
    },
    fingerprint: `study-practice:${requestedModel}:${cleanLevel}:${count}:${topic.trim().slice(0, 180)}`,
  };
}

export function buildStudyStreamSpec(body: Record<string, unknown>): StreamTaskSpec {
  const { mode, topic, level, context, model, previousOutput, followUp } = body;
  if (typeof topic !== 'string' || !topic.trim()) {
    throw new ValidationError('Please enter a topic or academic question.');
  }
  validateTextLength(topic, 'Topic', 4000);

  const cleanLevel = typeof level === 'string' && level.trim() ? level.trim() : 'Undergraduate';
  const extraContext =
    typeof context === 'string' && context.trim()
      ? `\n\nAdditional study context or syllabus notes:\n${context.trim().slice(0, 6000)}`
      : '';

  let prompt = '';
  switch (mode) {
    case 'explain':
      prompt = `Explain the following topic thoroughly for a ${cleanLevel} student:\n\n"${topic.trim()}"${extraContext}\n\nOrganize with: Core Intuition, Step-by-Step Breakdown, Concrete Example, Common Misconceptions, and a quick Recap.`;
      break;
    case 'notes':
      prompt = `Generate clean, exam-ready study notes for a ${cleanLevel} student on:\n\n"${topic.trim()}"${extraContext}\n\nInclude Key Definitions, Core Concepts & Formulas/Rules, Comparisons or Summary Table where helpful, and Memory Anchors.`;
      break;
    case 'qa':
      prompt = `Answer this academic question clearly for a ${cleanLevel} student:\n\n"${topic.trim()}"${extraContext}\n\nShow step-by-step reasoning, verify the final conclusion, and highlight the key principle being tested.`;
      break;
    default:
      throw new ValidationError('Invalid Study Assistant mode.');
  }

  const requestedModel = sanitizeRequestedModel(model);
  const contents = buildContextualContents(prompt, previousOutput, followUp);

  return {
    tool: 'study',
    contents,
    systemInstruction:
      'You are an experienced educator inside Prompt1.0. Produce structured, accurate educational Markdown that is easy to study from. No conversational filler. When answering a follow-up question, build directly on your previous explanation.',
    requestedModel,
    fingerprint: `study:${String(mode)}:${requestedModel}:${cleanLevel}:${topic.trim().slice(0, 180)}:${String(followUp ?? '').slice(0, 120)}`,
  };
}

// ---------------------------------------------------------------------------
// 4. AI Translator
// ---------------------------------------------------------------------------
export function buildTranslateSpec(body: Record<string, unknown>): JsonTaskSpec {
  const { text, sourceLang, targetLang, tone, includeNotes, model } = body;
  if (typeof text !== 'string' || !text.trim()) {
    throw new ValidationError('Please enter text to translate.');
  }
  validateTextLength(text, 'Source text');

  if (typeof targetLang !== 'string' || !targetLang.trim()) {
    throw new ValidationError('Please select a target language.');
  }

  const cleanTone = typeof tone === 'string' && tone.trim() ? tone.trim() : 'Natural';
  const cleanSource =
    typeof sourceLang === 'string' && sourceLang.trim() && sourceLang !== 'Auto-detect'
      ? `The source language is ${sourceLang.trim()}.`
      : 'Automatically detect the source language.';
  const requestedModel = sanitizeRequestedModel(model);

  return {
    tool: 'translator',
    contents: `${cleanSource} Translate the text below into ${targetLang.trim()} using a ${cleanTone} tone.\n\nText to translate:\n"""\n${text.trim()}\n"""\n\n${
      includeNotes
        ? 'Include 2-3 concise linguistic/cultural notes explaining idiom choices or formality.'
        : 'Return an empty array for notes.'
    } Provide romanized pronunciation only if the target script is non-Latin (otherwise return an empty string).`,
    systemInstruction:
      'You are a professional linguist and translator. Preserve nuance, formatting, and intent accurately.',
    requestedModel,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        detectedSourceLanguage: { type: Type.STRING },
        translation: { type: Type.STRING },
        pronunciation: { type: Type.STRING },
        notes: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
      },
      required: ['detectedSourceLanguage', 'translation', 'pronunciation', 'notes'],
    },
    fingerprint: `translate:${requestedModel}:${targetLang}:${cleanTone}:${text.trim().slice(0, 200)}`,
  };
}

// ---------------------------------------------------------------------------
// 5. Prompt Generator
// ---------------------------------------------------------------------------
export function buildPromptsSpec(body: Record<string, unknown>): JsonTaskSpec {
  const { category, goal, context, outputFormat, constraints, model } = body;
  if (typeof goal !== 'string' || !goal.trim()) {
    throw new ValidationError('Please describe the task or goal for your prompt.');
  }
  validateTextLength(goal, 'Goal', 4000);

  const cleanCategory = typeof category === 'string' && category.trim() ? category.trim() : 'Writing';
  const cleanContext =
    typeof context === 'string' && context.trim() ? context.trim().slice(0, 2000) : 'Not specified';
  const cleanFormat =
    typeof outputFormat === 'string' && outputFormat.trim()
      ? outputFormat.trim().slice(0, 500)
      : 'Clear structured response';
  const cleanConstraints =
    typeof constraints === 'string' && constraints.trim()
      ? constraints.trim().slice(0, 1000)
      : 'None specified';
  const requestedModel = sanitizeRequestedModel(model);

  return {
    tool: 'prompts',
    contents: `Design 3 distinct, high-performing AI prompts for the category "${cleanCategory}".
User Goal: ${goal.trim()}
Additional Context / Audience: ${cleanContext}
Preferred Output Format: ${cleanFormat}
Constraints or Tone: ${cleanConstraints}

Create 3 genuinely different prompt strategies:
1. "Direct & Focused" — crisp, ready to paste immediately.
2. "Structured Framework" — step-by-step instructions with clear output sections and bracketed [placeholders] the user can customize.
3. "Expert Roleplay" — assigns a domain specialist persona with quality criteria and self-check instructions.`,
    systemInstruction:
      'You are a senior prompt engineer. Write practical, clear, copy-ready prompts without hype or unnecessary fluff.',
    requestedModel,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        prompts: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              strategy: { type: Type.STRING },
              prompt: { type: Type.STRING },
              whyItWorks: { type: Type.STRING },
              tips: { type: Type.STRING },
            },
            required: ['title', 'strategy', 'prompt', 'whyItWorks', 'tips'],
          },
        },
      },
      required: ['prompts'],
    },
    fingerprint: `prompts:${requestedModel}:${cleanCategory}:${goal.trim().slice(0, 180)}`,
  };
}

// ---------------------------------------------------------------------------
// 6. AI Coding Assistant (with contextual follow-up support)
// ---------------------------------------------------------------------------
export function buildCodeSpec(body: Record<string, unknown>): StreamTaskSpec {
  const { mode, language, code, errorMessage, goal, model, previousOutput, followUp } = body;
  const cleanLang =
    typeof language === 'string' && language !== 'Auto-detect' && language.trim()
      ? language.trim()
      : 'the appropriate language';

  let prompt = '';
  let fingerprintCore = '';

  if (mode === 'explain') {
    if (typeof code !== 'string' || !code.trim()) {
      throw new ValidationError('Please paste code to explain.');
    }
    validateTextLength(code, 'Code');
    prompt = `Explain the following ${cleanLang} code clearly:\n\n\`\`\`\n${code.trim()}\n\`\`\`\n\nCover: What It Does (1-2 sentences), Line-by-Line or Block Breakdown, Key Concepts Used, and Potential Edge Cases or Improvements.`;
    fingerprintCore = code.trim().slice(0, 180);
  } else if (mode === 'debug') {
    if (typeof code !== 'string' || !code.trim()) {
      throw new ValidationError('Please paste the code you want to debug.');
    }
    validateTextLength(code, 'Code');
    const cleanErr =
      typeof errorMessage === 'string' && errorMessage.trim()
        ? `Observed Error / Unexpected Behavior:\n${errorMessage.trim().slice(0, 4000)}\n\n`
        : '';
    prompt = `Debug this ${cleanLang} code.\n\nCode:\n\`\`\`\n${code.trim()}\n\`\`\`\n\n${cleanErr}Provide: Root Cause, Corrected Code (complete working snippet), and How to Prevent This Bug.`;
    fingerprintCore = `${code.trim().slice(0, 140)}:${String(errorMessage ?? '').slice(0, 60)}`;
  } else if (mode === 'example') {
    if (typeof goal !== 'string' || !goal.trim()) {
      throw new ValidationError('Please describe the programming example you want.');
    }
    validateTextLength(goal, 'Goal', 4000);
    prompt = `Generate a beginner-friendly ${cleanLang} programming example for:\n\n"${goal.trim()}"\n\nInclude: A clean, well-commented runnable code snippet, Sample Input/Output, and a Plain-English Walkthrough of how each part works.`;
    fingerprintCore = goal.trim().slice(0, 180);
  } else {
    throw new ValidationError('Invalid Coding Assistant mode.');
  }

  const requestedModel = sanitizeRequestedModel(model);
  const contents = buildContextualContents(prompt, previousOutput, followUp);

  return {
    tool: 'coding',
    contents,
    systemInstruction:
      'You are a patient, pragmatic senior software engineer inside Prompt1.0. Always use properly tagged Markdown code fences and verify code correctness. When answering a follow-up request, maintain consistency with your previous code snippet.',
    requestedModel,
    fingerprint: `code:${String(mode)}:${requestedModel}:${cleanLang}:${fingerprintCore}:${String(followUp ?? '').slice(0, 120)}`,
  };
}

// ---------------------------------------------------------------------------
// 7. Document Assistant (multimodal PDF/image + text docs -> multi-turn Q&A)
// ---------------------------------------------------------------------------
export function buildDocumentSpec(body: Record<string, unknown>): StreamTaskSpec {
  const doc = body.document as Record<string, unknown> | undefined;
  if (!doc || typeof doc.fileName !== 'string' || !doc.fileName.trim()) {
    throw new ValidationError('Please upload a supported document first.');
  }

  const history = sanitizeConversationHistory(body.messages, 16);
  const safeFileName = doc.fileName.trim().slice(0, 200);
  const docParts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];

  if (typeof doc.base64Data === 'string' && doc.base64Data.length > 0) {
    const mimeType = typeof doc.mimeType === 'string' ? doc.mimeType : '';
    if (!ALLOWED_DOC_MIMES.has(mimeType)) {
      throw new ValidationError(`Unsupported binary file type: ${mimeType || 'unknown'}`);
    }
    if (doc.base64Data.length > MAX_BASE64_BYTES) {
      throw new ValidationError('Uploaded document exceeds the 10 MB size limit.');
    }
    docParts.push({
      inlineData: {
        mimeType,
        data: doc.base64Data,
      },
    });
    docParts.push({
      text: `Attached document filename: "${safeFileName}". Use this document to answer the user's questions accurately.`,
    });
  } else if (typeof doc.textContent === 'string' && doc.textContent.trim().length > 0) {
    const clipped = doc.textContent.slice(0, 120_000);
    docParts.push({
      text: `Document filename: "${safeFileName}"\n\n--- DOCUMENT CONTENT START ---\n${clipped}\n--- DOCUMENT CONTENT END ---`,
    });
  } else {
    throw new ValidationError('The uploaded document appears to be empty.');
  }

  const contents = history.map((m, idx) => {
    if (idx === 0 && m.role === 'user') {
      return {
        role: 'user',
        parts: [...docParts, { text: m.text }],
      };
    }
    return {
      role: m.role,
      parts: [{ text: m.text }],
    };
  });

  const requestedModel = sanitizeRequestedModel(body.model);
  const latest = history[history.length - 1]?.text ?? '';

  return {
    tool: 'documents',
    contents,
    systemInstruction:
      'You are Prompt1.0 Document Assistant. Answer questions strictly grounded in the uploaded document. Quote or cite relevant sections/headings when helpful. If the document does not contain the answer, state that clearly without guessing.',
    requestedModel,
    fingerprint: `doc:${requestedModel}:${safeFileName}:${history.length}:${latest.slice(0, 180)}`,
  };
}

// ---------------------------------------------------------------------------
// 8. AI Image Studio Prompt Refiner
// ---------------------------------------------------------------------------
export function buildImagePromptSpec(body: Record<string, unknown>): JsonTaskSpec {
  const { prompt, style, aspectRatio, mode, referenceImage, model } = body;
  if (typeof prompt !== 'string' || !prompt.trim()) {
    throw new ValidationError('Please describe your image idea or edit request first.');
  }
  validateTextLength(prompt, 'Prompt', 4000);

  const requestedModel = sanitizeRequestedModel(model);
  const ref = referenceImage as { data?: unknown; mimeType?: unknown } | undefined;
  const isEdit = mode === 'edit' && typeof ref?.data === 'string' && typeof ref?.mimeType === 'string';

  let contents: unknown;
  if (isEdit && ALLOWED_IMAGE_MIMES.has(ref.mimeType as string)) {
    if ((ref.data as string).length > MAX_BASE64_BYTES) {
      throw new ValidationError('Reference image exceeds the allowed size limit.');
    }
    contents = {
      parts: [
        {
          inlineData: {
            mimeType: ref.mimeType as string,
            data: ref.data as string,
          },
        },
        {
          text: `Look closely at this reference image and rewrite the user's edit request into a precise, production-ready image-editing instruction prompt.\n\nUser edit request: "${prompt.trim()}"\nDesired visual style: ${typeof style === 'string' && style ? style : 'Match original'}\nTarget aspect ratio: ${typeof aspectRatio === 'string' && aspectRatio ? aspectRatio : '1:1'}\n\nSpecify exactly what to preserve from the original image (subject identity, lighting, perspective) and what to change in 2-3 clear sentences. Return only the refined edit prompt text with no quotes or preamble.`,
        },
      ],
    };
  } else {
    contents = `Enhance the following visual concept into a single, rich, production-ready image generation prompt.\n\nConcept: "${prompt.trim()}"\nStyle: ${typeof style === 'string' && style ? style : 'Photorealistic'}\nAspect Ratio: ${typeof aspectRatio === 'string' && aspectRatio ? aspectRatio : '1:1'}\n\nSpecify subject detail, lighting, composition, lens/medium texture, and mood in 2-3 vivid sentences. Return only the enhanced prompt text with no quotes or preamble.`;
  }

  return {
    tool: 'image-studio',
    contents,
    systemInstruction:
      'You are an art director crafting crisp, evocative image generation and photo-editing prompts.',
    requestedModel,
    fingerprint: `img-prompt:${String(mode)}:${requestedModel}:${prompt.trim().slice(0, 180)}`,
  };
}
