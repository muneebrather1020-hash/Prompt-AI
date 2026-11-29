import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  createGeminiClient,
  generateTextStreamWithFallback,
  generateTextWithFallback,
  getCapabilities,
  getConfiguredImageModel,
  normalizeGeminiError,
  parseJsonSafely,
  withRetry,
} from './server/gemini.ts';
import {
  ValidationError,
  buildChatSpec,
  buildCodeSpec,
  buildDocumentSpec,
  buildImagePromptSpec,
  buildPromptsSpec,
  buildStudyPracticeSpec,
  buildStudyStreamSpec,
  buildTranslateSpec,
  buildWriterSpec,
  type JsonTaskSpec,
  type StreamTaskSpec,
} from './server/aiEngine.ts';
import {
  AGENT_TOOL_LIST,
  MAX_AGENT_STEPS,
  buildAgentPlan,
  executeAgentStep,
  synthesizeAgentRun,
} from './server/agentEngine.ts';
import {
  getMultiDeviceSyncSnapshot,
  updateMultiDeviceSyncState,
  upsertApprovalDecision,
  type SyncedAgentTaskState,
  type SyncedApprovalItem,
} from './server/syncStore.ts';
import {
  checkRateLimit,
  clearDuplicateFingerprint,
  getUsageSnapshot,
  recordUsage,
} from './server/usage.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '15mb' }));

// Baseline security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

function sendJsonError(res: Response, err: unknown) {
  if (err instanceof ValidationError) {
    return res.status(err.status).json({
      error: err.message,
      code: err.code,
      hint: err.hint,
    });
  }
  const normalized = normalizeGeminiError(err);
  return res.status(normalized.status).json({
    error: normalized.message,
    code: normalized.code,
    hint: normalized.hint,
  });
}

function initSse(res: Response) {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write(': connected\n\n');
}

function writeSseEvent(res: Response, event: string, payload: unknown) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
}

async function executeStreamTask(req: Request, res: Response, spec: StreamTaskSpec) {
  if (!checkRateLimit(req, res, spec.fingerprint).allowed) return;

  createGeminiClient();
  const startedAt = Date.now();
  initSse(res);

  let clientClosed = false;
  res.on('close', () => {
    clientClosed = true;
  });

  const heartbeat = setInterval(() => {
    if (!clientClosed) {
      try {
        res.write(': ping\n\n');
      } catch {
        clientClosed = true;
      }
    }
  }, 8000);

  try {
    const { stream, usedModel, fallbackUsed } = await generateTextStreamWithFallback({
      contents: spec.contents,
      requestedModel: spec.requestedModel,
      config: {
        systemInstruction: spec.systemInstruction,
      },
    });

    recordUsage(spec.tool, usedModel);

    if (!clientClosed) {
      writeSseEvent(res, 'meta', { model: usedModel, fallbackUsed });
    }

    for await (const chunk of stream) {
      if (clientClosed) break;
      const text = chunk.text;
      if (text) {
        writeSseEvent(res, 'chunk', { text });
      }
    }

    if (!clientClosed) {
      writeSseEvent(res, 'done', {
        ok: true,
        model: usedModel,
        fallbackUsed,
        latencyMs: Date.now() - startedAt,
      });
      res.end();
    }
  } catch (err) {
    clearDuplicateFingerprint(req, spec.fingerprint);
    if (!clientClosed) {
      const normalized = normalizeGeminiError(err);
      writeSseEvent(res, 'error', {
        error: normalized.message,
        code: normalized.code,
        hint: normalized.hint,
      });
      res.end();
    }
  } finally {
    clearInterval(heartbeat);
  }
}

async function executeJsonTask(req: Request, res: Response, spec: JsonTaskSpec) {
  if (!checkRateLimit(req, res, spec.fingerprint).allowed) return null;

  const startedAt = Date.now();
  try {
    const config: Record<string, unknown> = {
      systemInstruction: spec.systemInstruction,
    };
    if (spec.responseSchema) {
      config.responseMimeType = 'application/json';
      config.responseSchema = spec.responseSchema;
    }

    const { response, usedModel, fallbackUsed } = await generateTextWithFallback({
      requestedModel: spec.requestedModel,
      contents: spec.contents,
      config,
    });

    recordUsage(spec.tool, usedModel);
    return {
      text: response.text ?? '',
      meta: { model: usedModel, fallbackUsed, latencyMs: Date.now() - startedAt },
    };
  } catch (err) {
    clearDuplicateFingerprint(req, spec.fingerprint);
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Capabilities & Usage endpoints
// ---------------------------------------------------------------------------
app.get('/api/capabilities', (_req: Request, res: Response) => {
  res.json(getCapabilities());
});

app.get('/api/usage', (req: Request, res: Response) => {
  res.json(getUsageSnapshot(req));
});

// ---------------------------------------------------------------------------
// 1. AI Chat (streaming multi-turn)
// ---------------------------------------------------------------------------
app.post('/api/ai/chat', async (req: Request, res: Response) => {
  try {
    const spec = buildChatSpec((req.body ?? {}) as Record<string, unknown>);
    await executeStreamTask(req, res, spec);
  } catch (err) {
    if (!res.headersSent) sendJsonError(res, err);
  }
});

// ---------------------------------------------------------------------------
// 2. AI Writer (streaming + contextual follow-up)
// ---------------------------------------------------------------------------
app.post('/api/ai/writer', async (req: Request, res: Response) => {
  try {
    const spec = buildWriterSpec((req.body ?? {}) as Record<string, unknown>);
    await executeStreamTask(req, res, spec);
  } catch (err) {
    if (!res.headersSent) sendJsonError(res, err);
  }
});

// ---------------------------------------------------------------------------
// 3. Study Assistant (explain/notes/qa streaming + follow-up; practice JSON)
// ---------------------------------------------------------------------------
app.post('/api/ai/study', async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.mode === 'practice') {
      const spec = buildStudyPracticeSpec(body);
      const outcome = await executeJsonTask(req, res, spec);
      if (!outcome) return;

      const parsed = parseJsonSafely<{ topicTitle?: string; questions?: unknown[] }>(
        outcome.text,
        { topicTitle: String(body.topic ?? '').trim(), questions: [] }
      );
      if (!Array.isArray(parsed.questions) || parsed.questions.length === 0) {
        return res.status(502).json({
          error: 'Could not generate valid practice questions from the model response.',
          code: 'INVALID_MODEL_JSON',
          hint: 'Please click Retry or narrow the topic slightly.',
        });
      }
      return res.json({ ...parsed, meta: outcome.meta });
    }

    const spec = buildStudyStreamSpec(body);
    await executeStreamTask(req, res, spec);
  } catch (err) {
    if (!res.headersSent) sendJsonError(res, err);
  }
});

// ---------------------------------------------------------------------------
// 4. AI Translator (structured JSON)
// ---------------------------------------------------------------------------
app.post('/api/ai/translate', async (req: Request, res: Response) => {
  try {
    const spec = buildTranslateSpec((req.body ?? {}) as Record<string, unknown>);
    const outcome = await executeJsonTask(req, res, spec);
    if (!outcome) return;

    const parsed = parseJsonSafely<{
      detectedSourceLanguage?: string;
      translation?: string;
      pronunciation?: string;
      notes?: string[];
    }>(outcome.text, {});

    if (!parsed.translation) {
      return res.status(502).json({
        error: 'The translation service returned an incomplete payload.',
        code: 'INVALID_MODEL_JSON',
        hint: 'Please click Retry to translate again.',
      });
    }

    return res.json({ ...parsed, meta: outcome.meta });
  } catch (err) {
    sendJsonError(res, err);
  }
});

// ---------------------------------------------------------------------------
// 5. Prompt Generator (structured JSON with 3 variations)
// ---------------------------------------------------------------------------
app.post('/api/ai/prompts', async (req: Request, res: Response) => {
  try {
    const spec = buildPromptsSpec((req.body ?? {}) as Record<string, unknown>);
    const outcome = await executeJsonTask(req, res, spec);
    if (!outcome) return;

    const parsed = parseJsonSafely<{ prompts?: unknown[] }>(outcome.text, { prompts: [] });
    if (!Array.isArray(parsed.prompts) || parsed.prompts.length === 0) {
      return res.status(502).json({
        error: 'Could not parse generated prompt strategies.',
        code: 'INVALID_MODEL_JSON',
        hint: 'Please click Retry.',
      });
    }

    return res.json({ ...parsed, meta: outcome.meta });
  } catch (err) {
    sendJsonError(res, err);
  }
});

// ---------------------------------------------------------------------------
// 6. AI Coding Assistant (streaming + contextual follow-up)
// ---------------------------------------------------------------------------
app.post('/api/ai/code', async (req: Request, res: Response) => {
  try {
    const spec = buildCodeSpec((req.body ?? {}) as Record<string, unknown>);
    await executeStreamTask(req, res, spec);
  } catch (err) {
    if (!res.headersSent) sendJsonError(res, err);
  }
});

// ---------------------------------------------------------------------------
// 7. Document Assistant (multimodal PDF/image + text docs -> streaming Q&A)
// ---------------------------------------------------------------------------
app.post('/api/ai/document', async (req: Request, res: Response) => {
  try {
    const spec = buildDocumentSpec((req.body ?? {}) as Record<string, unknown>);
    await executeStreamTask(req, res, spec);
  } catch (err) {
    if (!res.headersSent) sendJsonError(res, err);
  }
});

// ---------------------------------------------------------------------------
// 8. AI Image Studio (Prompt Enhancer + Capability-Gated Generation)
// ---------------------------------------------------------------------------
app.post('/api/ai/image-prompt', async (req: Request, res: Response) => {
  try {
    const spec = buildImagePromptSpec((req.body ?? {}) as Record<string, unknown>);
    const outcome = await executeJsonTask(req, res, spec);
    if (!outcome) return;

    return res.json({
      enhancedPrompt: outcome.text.trim(),
      meta: outcome.meta,
    });
  } catch (err) {
    sendJsonError(res, err);
  }
});

app.post('/api/ai/image', async (req: Request, res: Response) => {
  try {
    const imageModel = getConfiguredImageModel();
    if (!imageModel) {
      return res.status(503).json({
        error:
          'Live image generation is currently disabled because no supported Gemini image model is configured for this prototype environment.',
        code: 'IMAGE_MODEL_UNAVAILABLE',
        hint: 'Set GEMINI_IMAGE_MODEL on the server with a billing-enabled Gemini API key to enable image rendering.',
      });
    }

    const { prompt, aspectRatio, style, negativePrompt } = req.body ?? {};
    if (typeof prompt !== 'string' || !prompt.trim()) {
      return res.status(400).json({ error: 'Please enter an image prompt.' });
    }

    const fingerprint = `img-gen:${prompt.trim().slice(0, 180)}:${String(aspectRatio ?? '1:1')}`;
    if (!checkRateLimit(req, res, fingerprint).allowed) return;

    const validRatios = new Set(['1:1', '16:9', '4:3', '3:4', '9:16']);
    const safeRatio = validRatios.has(aspectRatio) ? aspectRatio : '1:1';

    const composedPrompt = [
      prompt.trim(),
      typeof style === 'string' && style.trim() ? `Style: ${style.trim()}.` : '',
      typeof negativePrompt === 'string' && negativePrompt.trim()
        ? `Avoid: ${negativePrompt.trim()}.`
        : '',
    ]
      .filter(Boolean)
      .join(' ');

    const startedAt = Date.now();
    const ai = createGeminiClient();
    const response = await withRetry(() =>
      ai.models.generateContent({
        model: imageModel,
        contents: {
          parts: [{ text: composedPrompt }],
        },
        config: {
          imageConfig: {
            aspectRatio: safeRatio,
          },
        },
      })
    );

    let imageDataUrl: string | null = null;
    let caption = '';

    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.inlineData?.data) {
        const mime = part.inlineData.mimeType || 'image/png';
        imageDataUrl = `data:${mime};base64,${part.inlineData.data}`;
      } else if (part.text) {
        caption += part.text;
      }
    }

    if (!imageDataUrl) {
      return res.status(502).json({
        error: 'The image model returned a response without image data.',
        code: 'NO_IMAGE_RETURNED',
        hint: 'Try refining the prompt and generating again.',
      });
    }

    recordUsage('image-studio', imageModel);
    return res.json({
      imageDataUrl,
      caption: caption.trim(),
      meta: { model: imageModel, fallbackUsed: false, latencyMs: Date.now() - startedAt },
    });
  } catch (err) {
    sendJsonError(res, err);
  }
});

// ---------------------------------------------------------------------------
// 9. Prompt1.0 Agent Mode (Modular Tool Registry, Planner, Step Executor, Synthesizer)
// ---------------------------------------------------------------------------
app.get('/api/agent/tools', (_req: Request, res: Response) => {
  res.json({
    maxSteps: MAX_AGENT_STEPS,
    tools: AGENT_TOOL_LIST.map((t) => ({
      id: t.id,
      viewId: t.viewId,
      category: t.category,
      targetApp: t.targetApp,
      name: t.name,
      description: t.description,
      capabilities: t.capabilities,
      alwaysRequiresApproval: Boolean(t.alwaysRequiresApproval),
    })),
  });
});

app.get('/api/agent/sync', (_req: Request, res: Response) => {
  res.json(getMultiDeviceSyncSnapshot());
});

app.post('/api/agent/sync', (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    activeTask?: SyncedAgentTaskState | null;
    approvals?: SyncedApprovalItem[];
  };
  const updated = updateMultiDeviceSyncState(body);
  res.json(updated);
});

app.post('/api/agent/approval/:id', (req: Request, res: Response) => {
  const approvalId = String(req.params.id ?? '');
  const body = (req.body ?? {}) as Partial<
    Pick<SyncedApprovalItem, 'status' | 'executionResult' | 'content' | 'recipient' | 'subject'>
  >;
  const updated = upsertApprovalDecision(approvalId, body);
  if (!updated) {
    return res.status(404).json({ error: 'Approval request not found.' });
  }
  return res.json(updated);
});

app.post('/api/agent/plan', async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const goalPreview = typeof body.goal === 'string' ? body.goal.trim().slice(0, 180) : '';
    const fingerprint = `agent-plan:${String(body.model ?? 'auto')}:${goalPreview}`;
    if (!checkRateLimit(req, res, fingerprint).allowed) return;

    try {
      const plan = await buildAgentPlan(body);
      return res.json(plan);
    } catch (err) {
      clearDuplicateFingerprint(req, fingerprint);
      throw err;
    }
  } catch (err) {
    sendJsonError(res, err);
  }
});

app.post('/api/agent/execute-step', async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const stepId = typeof body.stepId === 'string' ? body.stepId : 'step';
    const toolId = typeof body.toolId === 'string' ? body.toolId : 'tool';
    const fingerprint = `agent-exec:${stepId}:${toolId}:${Date.now().toString().slice(0, -3)}`;
    if (!checkRateLimit(req, res, fingerprint).allowed) return;

    try {
      const result = await executeAgentStep(body);
      return res.json(result);
    } catch (err) {
      clearDuplicateFingerprint(req, fingerprint);
      throw err;
    }
  } catch (err) {
    sendJsonError(res, err);
  }
});

app.post('/api/agent/synthesize', async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const goalPreview = typeof body.goal === 'string' ? body.goal.trim().slice(0, 140) : '';
    const fingerprint = `agent-synth:${goalPreview}:${Array.isArray(body.completedSteps) ? body.completedSteps.length : 0}`;
    if (!checkRateLimit(req, res, fingerprint).allowed) return;

    try {
      const result = await synthesizeAgentRun(body);
      return res.json(result);
    } catch (err) {
      clearDuplicateFingerprint(req, fingerprint);
      throw err;
    }
  } catch (err) {
    sendJsonError(res, err);
  }
});

// ---------------------------------------------------------------------------
// Frontend serving (Vite middleware in dev, static dist in prod)
// ---------------------------------------------------------------------------
async function startServer() {
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Prompt1.0 server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  const safeMsg = err instanceof Error ? err.message : 'Unknown startup error';
  console.error('Failed to start Prompt1.0 server:', safeMsg);
  process.exit(1);
});
