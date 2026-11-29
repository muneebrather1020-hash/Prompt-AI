import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  FileText,
  SendHorizontal,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import type { UserSettings } from '../../types';
import { ApiError } from '../../lib/api';
import { aiService } from '../../lib/aiService';
import { createId } from '../../lib/tools';
import { AiResponseSkeleton } from '../AiResponsePanel';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { ErrorBanner } from '../ErrorBanner';

interface UploadedDoc {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  textContent?: string;
  base64Data?: string;
}

interface DocMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  model?: string;
  latencyMs?: number;
}

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

const BINARY_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

const TEXT_EXTENSIONS = new Set([
  '.txt',
  '.md',
  '.csv',
  '.json',
  '.html',
  '.xml',
  '.js',
  '.ts',
  '.tsx',
  '.py',
  '.css',
  '.yaml',
  '.yml',
  '.log',
]);

const QUICK_QUESTIONS = [
  'Summarize the main points of this document.',
  'List key facts, dates, or numbers mentioned.',
  'What action items or recommendations are included?',
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

interface DocumentViewProps {
  settings: UserSettings;
  onLogActivity: (action: string, preview: string) => void;
  onUsageChanged: () => void;
}

export function DocumentView({
  settings,
  onLogActivity,
  onUsageChanged,
}: DocumentViewProps) {
  const [doc, setDoc] = useState<UploadedDoc | null>(null);
  const [messages, setMessages] = useState<DocMessage[]>([]);
  const [question, setQuestion] = useState('');
  const [lastQuestion, setLastQuestion] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<{
    message: string;
    hint?: string;
    retryAfterSec?: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const loadFile = (file: File) => {
    setError(null);

    if (file.size > MAX_FILE_BYTES) {
      setError({
        message: 'File exceeds the 10 MB upload limit.',
        hint: 'Please upload a smaller PDF, image, or text document.',
      });
      return;
    }

    const lowerName = file.name.toLowerCase();
    const dotIdx = lowerName.lastIndexOf('.');
    const ext = dotIdx >= 0 ? lowerName.slice(dotIdx) : '';

    if (BINARY_MIMES.has(file.type) || ext === '.pdf') {
      const mimeType = file.type || 'application/pdf';
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const base64 = result.includes(',') ? result.split(',')[1] : result;
        setDoc({
          fileName: file.name,
          mimeType,
          sizeBytes: file.size,
          base64Data: base64,
        });
        setMessages([]);
      };
      reader.onerror = () => {
        setError({ message: 'Failed to read the selected file.' });
      };
      reader.readAsDataURL(file);
      return;
    }

    if (file.type.startsWith('text/') || TEXT_EXTENSIONS.has(ext)) {
      const reader = new FileReader();
      reader.onload = () => {
        const content = String(reader.result || '');
        if (!content.trim()) {
          setError({ message: 'The selected text file is empty.' });
          return;
        }
        setDoc({
          fileName: file.name,
          mimeType: file.type || 'text/plain',
          sizeBytes: file.size,
          textContent: content,
        });
        setMessages([]);
      };
      reader.onerror = () => {
        setError({ message: 'Failed to read the selected text document.' });
      };
      reader.readAsText(file);
      return;
    }

    setError({
      message: `Unsupported file format: ${file.name}`,
      hint: 'Supported formats: PDF, TXT, MD, CSV, JSON, code files, and PNG/JPG/WEBP document scans.',
    });
  };

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
  };

  const handleCopyAnswer = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const askQuestion = async (overrideQ?: string) => {
    const trimmed = (overrideQ ?? question).trim();
    if (!doc || !trimmed || isStreaming) return;

    setError(null);
    setQuestion('');
    setLastQuestion(trimmed);

    const userMsg: DocMessage = { id: createId(), role: 'user', text: trimmed };
    const modelId = createId();
    const modelMsg: DocMessage = { id: modelId, role: 'model', text: '' };

    const nextHistory = [...messages, userMsg];
    setMessages([...nextHistory, modelMsg]);

    const controller = new AbortController();
    abortRef.current = controller;
    setIsStreaming(true);

    try {
      const result = await aiService.document(
        {
          document: {
            fileName: doc.fileName,
            mimeType: doc.mimeType,
            textContent: doc.textContent,
            base64Data: doc.base64Data,
          },
          messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
          model: settings.selectedModel,
        },
        {
          signal: controller.signal,
          onChunk: (chunk) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === modelId ? { ...m, text: m.text + chunk } : m))
            );
          },
          onMeta: (m) => {
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === modelId
                  ? { ...msg, model: m.model ?? msg.model, latencyMs: m.latencyMs ?? msg.latencyMs }
                  : msg
              )
            );
          },
        }
      );

      if (result.text.trim()) {
        onLogActivity(`Document Q&A (${doc.fileName})`, trimmed);
        onUsageChanged();
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setMessages((prev) => prev.filter((m) => m.id !== modelId));
        const apiErr = err instanceof ApiError ? err : null;
        setError({
          message: apiErr?.message || 'Unable to analyze this document.',
          hint: apiErr?.hint,
          retryAfterSec: apiErr?.retryAfterSec,
        });
      }
    } finally {
      abortRef.current = null;
      setIsStreaming(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-semibold text-white">Document Assistant</h1>
        <p className="mt-1 text-sm text-slate-400">
          Upload a PDF, text document, spreadsheet export, or scan and ask grounded questions about its contents.
        </p>
      </div>

      {error && (
        <div className="mb-6">
          <ErrorBanner
            message={error.message}
            hint={error.hint}
            retryAfterSec={error.retryAfterSec}
            onRetry={lastQuestion && doc ? () => void askQuestion(lastQuestion) : undefined}
            onDismiss={() => setError(null)}
          />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Upload & Document Info Column */}
        <div className="space-y-4 lg:col-span-4">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.txt,.md,.csv,.json,.html,.xml,.js,.ts,.tsx,.py,.yaml,.yml,.png,.jpg,.jpeg,.webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) loadFile(file);
              e.target.value = '';
            }}
            className="hidden"
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) loadFile(file);
            }}
            className={`rounded-xl border border-dashed p-6 text-center transition-colors ${
              isDragging
                ? 'border-violet-400 bg-violet-500/10'
                : 'border-slate-700 bg-[#0D1426] hover:border-slate-600'
            }`}
          >
            <Upload className="mx-auto h-6 w-6 text-violet-400" />
            <p className="mt-3 text-sm font-medium text-white">
              {doc ? 'Replace document' : 'Upload a document'}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              Drag and drop or browse. Supports PDF, TXT, MD, CSV, JSON, code, and PNG/JPG scans up to 10 MB.
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-violet-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-violet-500 whitespace-nowrap"
            >
              Choose File
            </button>
          </div>

          {doc && (
            <div className="rounded-xl border border-slate-800/90 bg-[#0D1426] p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <FileText className="mt-0.5 h-4 w-4 shrink-0 text-violet-400" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-white">{doc.fileName}</p>
                    <p className="mt-0.5 font-mono text-xs text-slate-400 tabular-nums">
                      {formatBytes(doc.sizeBytes)} · {doc.mimeType}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    abortRef.current?.abort();
                    setDoc(null);
                    setMessages([]);
                  }}
                  aria-label="Remove document"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-rose-400 shrink-0"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              {doc.textContent && (
                <div className="mt-3 max-h-36 overflow-y-auto rounded-lg border border-slate-800 bg-[#080D1A] p-3 font-mono text-[11px] leading-relaxed text-slate-400">
                  {doc.textContent.slice(0, 800)}
                  {doc.textContent.length > 800 ? '…' : ''}
                </div>
              )}

              <div className="mt-4 space-y-1.5">
                <p className="text-xs font-medium text-slate-400">Quick actions</p>
                {QUICK_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={isStreaming}
                    onClick={() => void askQuestion(q)}
                    className="block min-h-[40px] w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-2 text-left text-xs text-slate-200 transition-colors hover:border-violet-500/40 hover:text-white disabled:opacity-50"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Document Q&A Column */}
        <div className="flex min-h-[480px] flex-col rounded-xl border border-slate-800/90 bg-[#0D1426] lg:col-span-8">
          <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-3.5 text-xs text-slate-400">
            <span className="truncate">
              {doc ? `Analyzing: ${doc.fileName}` : 'Document Q&A Workspace'}
            </span>
            {messages.length > 0 && !isStreaming && (
              <button
                type="button"
                onClick={() => setMessages([])}
                className="text-xs font-medium text-slate-400 hover:text-slate-200 whitespace-nowrap shrink-0"
              >
                Clear Q&A
              </button>
            )}
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
            {!doc ? (
              <div className="flex h-full min-h-[300px] flex-col items-center justify-center text-center">
                <p className="text-sm font-medium text-slate-300">No document loaded yet</p>
                <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500">
                  Upload a PDF, Markdown note, CSV file, or document scan on the left to start asking questions grounded in your file.
                </p>
              </div>
            ) : messages.length === 0 ? (
              <div className="flex h-full min-h-[300px] flex-col items-center justify-center text-center">
                <p className="text-sm font-medium text-white">Document ready</p>
                <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-400">
                  Ask a question below or pick a quick action to summarize, extract key details, or verify facts from {doc.fileName}.
                </p>
              </div>
            ) : (
              messages.map((msg, idx) => {
                const isLastStreaming =
                  isStreaming && idx === messages.length - 1 && msg.role === 'model';
                return (
                  <div
                    key={msg.id}
                    className={`rounded-xl px-4 py-3 ${
                      msg.role === 'user'
                        ? 'ml-auto max-w-[85%] border border-violet-500/30 bg-violet-600/20 text-sm text-slate-100'
                        : 'border border-slate-800 bg-[#080D1A] text-slate-100'
                    }`}
                  >
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                      <div className="flex flex-wrap items-center gap-x-2">
                        <span className="font-medium text-slate-300">
                          {msg.role === 'user' ? 'Question' : 'Document Answer'}
                        </span>
                        {msg.role === 'model' && msg.model && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-[11px] text-slate-500">
                              {msg.model}
                            </span>
                          </>
                        )}
                        {msg.role === 'model' &&
                          typeof msg.latencyMs === 'number' &&
                          !isLastStreaming && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[11px] tabular-nums text-slate-500">
                                {(msg.latencyMs / 1000).toFixed(1)}s
                              </span>
                            </>
                          )}
                      </div>

                      {msg.role === 'model' && msg.text && !isLastStreaming && (
                        <button
                          type="button"
                          onClick={() => void handleCopyAnswer(msg.id, msg.text)}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-slate-400 hover:bg-slate-800 hover:text-white whitespace-nowrap shrink-0"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-400" />
                              <span className="text-emerald-300">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    {msg.role === 'user' ? (
                      <p className="whitespace-pre-wrap">{msg.text}</p>
                    ) : msg.text ? (
                      <div>
                        <MarkdownRenderer content={msg.text} />
                        {isLastStreaming && (
                          <span
                            aria-hidden="true"
                            className="ml-1 inline-block h-4 w-1.5 align-middle rounded-xs bg-violet-400 animate-pulse"
                          />
                        )}
                      </div>
                    ) : (
                      <AiResponseSkeleton label="Reading document..." />
                    )}
                  </div>
                );
              })
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void askQuestion();
            }}
            className="border-t border-slate-800/80 p-3.5"
          >
            <div className="flex items-center gap-2.5">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                disabled={!doc || isStreaming}
                placeholder={
                  doc
                    ? `Ask a question about ${doc.fileName}...`
                    : 'Upload a document first to ask questions...'
                }
                className="min-h-[44px] flex-1 rounded-lg border border-slate-800 bg-[#080D1A] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none disabled:opacity-50"
              />
              {isStreaming ? (
                <button
                  type="button"
                  onClick={handleStop}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-100 hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!doc || !question.trim()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <SendHorizontal className="h-4 w-4" />
                  <span>Ask</span>
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
