import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Eraser,
  History,
  MessageSquarePlus,
  Pencil,
  SendHorizontal,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { ChatMessage, ChatSession, UserSettings } from '../../types';
import { ApiError } from '../../lib/api';
import { aiService } from '../../lib/aiService';
import { createId, formatRelativeTime } from '../../lib/tools';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { AiResponseSkeleton } from '../AiResponsePanel';
import { ErrorBanner } from '../ErrorBanner';

interface ChatViewProps {
  sessions: ChatSession[];
  activeSessionId: string;
  onSelectSession: (id: string) => void;
  onCreateSession: () => void;
  onRenameSession: (id: string, nextTitle: string) => void;
  onDeleteSession: (id: string) => void;
  onClearSessionMessages: (id: string) => void;
  onUpdateSession: (id: string, updater: (session: ChatSession) => ChatSession) => void;
  settings: UserSettings;
  prefillPrompt?: string | null;
  onConsumePrefill?: () => void;
  onLogActivity: (action: string, preview: string) => void;
  onUsageChanged: () => void;
}

const STARTER_PROMPTS = [
  {
    label: 'Compare technical choices',
    prompt: 'Compare REST vs GraphQL for a mobile-first SaaS dashboard in a concise table with trade-offs.',
  },
  {
    label: 'Plan a 4-week study schedule',
    prompt: 'Create a focused 4-week study plan to learn Python data analysis from scratch, 1 hour per day.',
  },
  {
    label: 'Draft product launch messaging',
    prompt: 'Draft a clear 3-paragraph product announcement for an all-in-one AI productivity platform.',
  },
  {
    label: 'Explain a concept simply',
    prompt: 'Explain how public-key cryptography works using an everyday analogy, then show the technical steps.',
  },
];

export function ChatView({
  sessions,
  activeSessionId,
  onSelectSession,
  onCreateSession,
  onRenameSession,
  onDeleteSession,
  onClearSessionMessages,
  onUpdateSession,
  settings,
  prefillPrompt,
  onConsumePrefill,
  onLogActivity,
  onUsageChanged,
}: ChatViewProps) {
  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? sessions[0];

  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<{
    message: string;
    hint?: string;
    retryAfterSec?: number;
    retryPrompt?: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showMobileHistory, setShowMobileHistory] = useState(false);

  // Rename & Confirmation states (non-blocking, iframe-safe)
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmClearChat, setConfirmClearChat] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (prefillPrompt) {
      setInput(prefillPrompt);
      onConsumePrefill?.();
      textareaRef.current?.focus();
    }
  }, [prefillPrompt, onConsumePrefill]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeSession?.messages.length, isStreaming]);

  useEffect(() => {
    setConfirmClearChat(false);
    setConfirmDeleteId(null);
  }, [activeSessionId]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
  };

  const startRenaming = (session: ChatSession) => {
    setConfirmDeleteId(null);
    setRenamingId(session.id);
    setRenameDraft(session.title);
  };

  const commitRename = (id: string) => {
    const trimmed = renameDraft.trim();
    if (trimmed) {
      onRenameSession(id, trimmed.slice(0, 80));
    }
    setRenamingId(null);
    setRenameDraft('');
  };

  const cancelRename = () => {
    setRenamingId(null);
    setRenameDraft('');
  };

  const handleConfirmDelete = (id: string) => {
    if (id === activeSession?.id) {
      handleStop();
    }
    onDeleteSession(id);
    setConfirmDeleteId(null);
  };

  const handleConfirmClearConversation = () => {
    if (!activeSession) return;
    handleStop();
    setError(null);
    onClearSessionMessages(activeSession.id);
    setConfirmClearChat(false);
  };

  const sendMessage = async (overrideText?: string) => {
    const trimmed = (overrideText ?? input).trim();
    if (!trimmed || isStreaming || !activeSession) return;

    setError(null);
    setConfirmClearChat(false);
    setInput('');

    const userMsg: ChatMessage = {
      id: createId(),
      role: 'user',
      text: trimmed,
      createdAt: Date.now(),
    };
    const assistantMsgId = createId();
    const assistantMsg: ChatMessage = {
      id: assistantMsgId,
      role: 'model',
      text: '',
      createdAt: Date.now(),
    };

    const nextHistory = [...activeSession.messages, userMsg];
    const shouldAutoTitle =
      activeSession.messages.length === 0 && activeSession.title === 'New conversation';
    const newTitle = shouldAutoTitle
      ? trimmed.slice(0, 44) + (trimmed.length > 44 ? '…' : '')
      : activeSession.title;

    onUpdateSession(activeSession.id, (prev) => ({
      ...prev,
      title: newTitle,
      updatedAt: Date.now(),
      messages: [...prev.messages, userMsg, assistantMsg],
    }));

    const controller = new AbortController();
    abortRef.current = controller;
    setIsStreaming(true);

    try {
      const result = await aiService.chat(
        {
          messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
          responseStyle: settings.responseStyle,
          model: settings.selectedModel,
        },
        {
          signal: controller.signal,
          onMeta: (m) => {
            if (m.model) {
              onUpdateSession(activeSession.id, (prev) => ({
                ...prev,
                messages: prev.messages.map((msg) =>
                  msg.id === assistantMsgId ? { ...msg, model: m.model } : msg
                ),
              }));
            }
          },
          onChunk: (chunkText) => {
            onUpdateSession(activeSession.id, (prev) => ({
              ...prev,
              updatedAt: Date.now(),
              messages: prev.messages.map((m) =>
                m.id === assistantMsgId ? { ...m, text: m.text + chunkText } : m
              ),
            }));
          },
        }
      );

      if (!result.text.trim()) {
        onUpdateSession(activeSession.id, (prev) => ({
          ...prev,
          messages: prev.messages.filter((m) => m.id !== assistantMsgId),
        }));
        setError({
          message: 'The AI returned an empty response.',
          hint: 'Try rephrasing your question or sending it again.',
          retryPrompt: trimmed,
        });
      } else {
        onLogActivity('Chat conversation', trimmed);
        onUsageChanged();
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        onUpdateSession(activeSession.id, (prev) => ({
          ...prev,
          messages: prev.messages.filter(
            (m) => !(m.id === assistantMsgId && m.text.trim().length === 0)
          ),
        }));
      } else {
        onUpdateSession(activeSession.id, (prev) => ({
          ...prev,
          messages: prev.messages.filter(
            (m) => m.id !== assistantMsgId && m.id !== userMsg.id
          ),
        }));
        const apiErr = err instanceof ApiError ? err : null;
        setError({
          message: apiErr?.message || 'Unable to reach AI Chat right now.',
          hint: apiErr?.hint || 'Check your connection or try again shortly.',
          retryAfterSec: apiErr?.retryAfterSec,
          retryPrompt: trimmed,
        });
      }
    } finally {
      abortRef.current = null;
      setIsStreaming(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (settings.enterToSend && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  const renderSessionRow = (session: ChatSession, isMobile = false) => {
    const isActive = session.id === activeSession?.id;
    const isRenaming = renamingId === session.id;
    const isConfirmingDelete = confirmDeleteId === session.id;

    if (isRenaming) {
      return (
        <form
          key={session.id}
          onSubmit={(e) => {
            e.preventDefault();
            commitRename(session.id);
          }}
          className="flex items-center gap-1.5 rounded-lg border border-violet-500/50 bg-[#0D1426] p-2"
        >
          <input
            type="text"
            value={renameDraft}
            onChange={(e) => setRenameDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                cancelRename();
              }
            }}
            autoFocus
            maxLength={80}
            aria-label="Rename conversation"
            className="min-h-[34px] min-w-0 flex-1 rounded bg-[#080D1A] px-2 text-xs text-white focus:outline-none"
          />
          <button
            type="submit"
            aria-label="Save new title"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-violet-600 text-white hover:bg-violet-500 shrink-0"
          >
            <Check className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={cancelRename}
            aria-label="Cancel rename"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-white shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </form>
      );
    }

    if (isConfirmingDelete) {
      return (
        <div
          key={session.id}
          className="flex items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs"
        >
          <span className="truncate font-medium text-rose-200">Delete chat?</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => handleConfirmDelete(session.id)}
              className="min-h-[30px] rounded-md bg-rose-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-500 whitespace-nowrap"
            >
              Delete
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteId(null)}
              className="min-h-[30px] rounded-md border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 whitespace-nowrap"
            >
              Cancel
            </button>
          </div>
        </div>
      );
    }

    return (
      <div
        key={session.id}
        className={`group flex items-center justify-between gap-1.5 rounded-lg px-3 py-2 transition-colors ${
          isActive
            ? 'border border-violet-500/30 bg-violet-600/15 text-white'
            : 'border border-transparent text-slate-300 hover:bg-slate-800/50 hover:text-white'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            handleStop();
            onSelectSession(session.id);
            if (isMobile) setShowMobileHistory(false);
          }}
          className="min-w-0 flex-1 text-left focus-visible:outline-none py-0.5"
        >
          <p className="truncate text-sm font-medium">{session.title}</p>
          <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
            {session.messages.length} msgs · {formatRelativeTime(session.updatedAt)}
          </p>
        </button>

        <div
          className={`flex items-center gap-0.5 shrink-0 ${
            isMobile
              ? 'opacity-100'
              : 'opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100'
          }`}
        >
          <button
            type="button"
            onClick={() => startRenaming(session)}
            aria-label={`Rename ${session.title}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setRenamingId(null);
              setConfirmDeleteId(session.id);
            }}
            aria-label={`Delete ${session.title}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-rose-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] min-h-[480px] flex-col lg:h-[calc(100dvh-4rem)] lg:flex-row">
      {/* Desktop Session History Column */}
      <aside className="hidden w-68 shrink-0 flex-col border-r border-slate-800/80 bg-[#0A101F] lg:flex">
        <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3.5">
          <span className="text-xs font-medium text-slate-400">
            Conversations ({sessions.length})
          </span>
          <button
            type="button"
            onClick={() => {
              handleStop();
              onCreateSession();
            }}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-violet-600 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-violet-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 whitespace-nowrap shrink-0"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            <span>New Chat</span>
          </button>
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto p-2.5">
          {sessions.map((session) => renderSessionRow(session, false))}
        </div>

        {/* Honest Storage Scope Footer */}
        <div className="border-t border-slate-800/80 px-4 py-2.5 text-[11px] leading-relaxed text-slate-500">
          {settings.persistChatsLocally
            ? 'Saved in this browser only · Cloud sync not configured'
            : 'Session-only memory · Clears on refresh'}
        </div>
      </aside>

      {/* Main Conversation Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Active Conversation Header (Desktop + Mobile/Tablet) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-[#0A101F]/70 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMobileHistory((v) => !v)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0 lg:hidden"
            >
              <History className="h-3.5 w-3.5 text-violet-400" />
              <span>Chats ({sessions.length})</span>
            </button>

            {activeSession && renamingId === activeSession.id ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitRename(activeSession.id);
                }}
                className="flex min-w-0 flex-1 items-center gap-1.5 max-w-md"
              >
                <input
                  type="text"
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      cancelRename();
                    }
                  }}
                  autoFocus
                  maxLength={80}
                  aria-label="Rename active chat"
                  className="min-h-[38px] min-w-0 flex-1 rounded-lg border border-violet-500/60 bg-[#080D1A] px-3 text-xs text-white focus:outline-none sm:text-sm"
                />
                <button
                  type="submit"
                  aria-label="Save chat name"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-violet-600 text-white hover:bg-violet-500 shrink-0"
                >
                  <Check className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={cancelRename}
                  aria-label="Cancel rename"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 text-slate-400 hover:text-white shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </form>
            ) : (
              activeSession && (
                <div className="flex min-w-0 items-center gap-2">
                  <h2 className="truncate font-display text-sm font-semibold text-white">
                    {activeSession.title}
                  </h2>
                  <button
                    type="button"
                    onClick={() => startRenaming(activeSession)}
                    aria-label="Rename conversation"
                    title="Rename conversation"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-800 hover:text-white shrink-0"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </div>
              )
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeSession && activeSession.messages.length > 0 && (
              confirmClearChat ? (
                <div className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-950/30 px-2.5 py-1 text-xs">
                  <span className="text-amber-200 whitespace-nowrap">Clear messages?</span>
                  <button
                    type="button"
                    onClick={handleConfirmClearConversation}
                    className="min-h-[30px] rounded bg-amber-600 px-2 py-0.5 font-medium text-white hover:bg-amber-500 whitespace-nowrap"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearChat(false)}
                    className="min-h-[30px] rounded px-1.5 py-0.5 text-slate-300 hover:text-white whitespace-nowrap"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearChat(true)}
                  disabled={isStreaming}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0D1426] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-slate-700 hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <Eraser className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Clear Conversation</span>
                  <span className="sm:hidden">Clear</span>
                </button>
              )
            )}

            <button
              type="button"
              onClick={() => {
                handleStop();
                onCreateSession();
                setShowMobileHistory(false);
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-500 whitespace-nowrap shrink-0 lg:hidden"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              <span>New</span>
            </button>
          </div>
        </div>

        {/* Mobile/Tablet Expandable Conversation Drawer */}
        {showMobileHistory && (
          <div className="border-b border-slate-800 bg-[#0B1120] p-3 lg:hidden">
            <div className="flex max-h-60 flex-col gap-1.5 overflow-y-auto">
              {sessions.map((session) => renderSessionRow(session, true))}
            </div>
            <p className="mt-2.5 border-t border-slate-800/80 pt-2 text-[11px] text-slate-500">
              {settings.persistChatsLocally
                ? 'Saved in this browser only · Cloud sync not configured'
                : 'Session-only memory · Clears on refresh'}
            </p>
          </div>
        )}

        {/* Messages Viewport */}
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
          <div className="mx-auto max-w-3xl space-y-5">
            {activeSession && activeSession.messages.length === 0 ? (
              <div className="py-6 sm:py-12">
                <h1 className="font-display text-2xl font-semibold text-white sm:text-3xl [text-wrap:balance]">
                  Start a conversation
                </h1>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-400 sm:text-base">
                  Ask anything, brainstorm ideas, debug concepts, or ask contextual follow-ups in real time.
                  Active model: <span className="font-mono text-slate-300">{settings.selectedModel}</span> · Style:{' '}
                  <span className="capitalize text-slate-300">{settings.responseStyle}</span>.
                </p>

                <div className="mt-7 grid gap-3 sm:grid-cols-2">
                  {STARTER_PROMPTS.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => void sendMessage(item.prompt)}
                      className="group rounded-xl border border-slate-800/90 bg-[#10182B] p-4 text-left transition-colors hover:border-violet-500/40 hover:bg-[#141E36] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                    >
                      <p className="text-sm font-medium text-white group-hover:text-violet-200">
                        {item.label}
                      </p>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-400">
                        {item.prompt}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              activeSession?.messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const isStreamingMessage =
                  isStreaming && !isUser && idx === activeSession.messages.length - 1;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[94%] rounded-2xl px-4 py-3.5 sm:max-w-[88%] ${
                        isUser
                          ? 'border border-violet-500/30 bg-violet-600/20 text-slate-100'
                          : 'w-full max-w-none border border-slate-800/90 bg-[#0F172A] text-slate-100'
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-2 text-xs text-slate-400">
                          <span className="font-medium text-slate-300">
                            {isUser ? settings.displayName || 'You' : 'Prompt1.0'}
                          </span>
                          {!isUser && msg.model && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-[11px] text-slate-500">
                                {msg.model}
                              </span>
                            </>
                          )}
                        </div>
                        {!isUser && msg.text && (
                          <button
                            type="button"
                            onClick={() => void handleCopy(msg.id, msg.text)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-400 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 whitespace-nowrap shrink-0"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-400" />
                                <span className="text-emerald-300">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>

                      {isUser ? (
                        <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-slate-100">
                          {msg.text}
                        </p>
                      ) : msg.text ? (
                        <div>
                          <MarkdownRenderer content={msg.text} />
                          {isStreamingMessage && (
                            <span
                              aria-hidden="true"
                              className="ml-1 inline-block h-4 w-1.5 align-middle rounded-xs bg-violet-400 animate-pulse"
                            />
                          )}
                        </div>
                      ) : (
                        <AiResponseSkeleton label="Generating response..." />
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {error && (
              <ErrorBanner
                message={error.message}
                hint={error.hint}
                retryAfterSec={error.retryAfterSec}
                onRetry={
                  error.retryPrompt ? () => void sendMessage(error.retryPrompt) : undefined
                }
                onDismiss={() => setError(null)}
              />
            )}

            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Composer */}
        <div className="border-t border-slate-800/80 bg-[#090F1E] px-4 py-3 sm:px-6 lg:px-8">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="mx-auto max-w-3xl"
          >
            <div className="flex items-end gap-2 rounded-xl border border-slate-800 bg-[#10182B] p-2 focus-within:border-violet-500/60 focus-within:ring-1 focus-within:ring-violet-500/40">
              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask Prompt1.0 anything..."
                disabled={isStreaming}
                className="max-h-40 min-h-[44px] flex-1 resize-none bg-transparent px-2 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none disabled:opacity-60 sm:text-[15px]"
              />

              {isStreaming ? (
                <button
                  type="button"
                  onClick={handleStop}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 whitespace-nowrap shrink-0"
                >
                  <SendHorizontal className="h-4 w-4" />
                  <span className="hidden sm:inline">Send</span>
                </button>
              )}
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              {settings.enterToSend
                ? 'Press Enter to send · Shift + Enter for a new line'
                : 'Click Send to submit · Enter inserts a new line'}
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}
