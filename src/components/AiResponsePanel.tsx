import { useState } from 'react';
import { Check, Copy, Download, RotateCcw, SendHorizontal } from 'lucide-react';
import type { ResponseMeta } from '../types';
import { MarkdownRenderer } from './MarkdownRenderer';

export interface EmptyStarterOption {
  label: string;
  onSelect: () => void;
}

interface AiResponsePanelProps {
  title: string;
  content: string;
  isLoading: boolean;
  loadingLabel?: string;
  emptyTitle: string;
  emptyDescription: string;
  emptyStarters?: EmptyStarterOption[];
  meta?: ResponseMeta | null;
  downloadFilename?: string;
  onRegenerate?: () => void;
  onFollowUp?: (instruction: string) => void;
  followUpPlaceholder?: string;
  followUpSuggestions?: string[];
  extraHeaderMeta?: string;
  className?: string;
}

export function AiResponseSkeleton({ label }: { label?: string }) {
  return (
    <div className="space-y-4 py-2" aria-busy="true" aria-live="polite">
      <div className="flex items-center gap-2.5 text-xs text-violet-300">
        <span className="inline-block h-2 w-2 rounded-full bg-violet-400 animate-pulse" />
        <span>{label || 'Generating response...'}</span>
      </div>
      <div className="space-y-3 animate-pulse">
        <div className="h-5 w-2/5 rounded-md bg-slate-800/90" />
        <div className="h-3.5 w-full rounded bg-slate-800/70" />
        <div className="h-3.5 w-11/12 rounded bg-slate-800/70" />
        <div className="h-3.5 w-4/5 rounded bg-slate-800/70" />
        <div className="pt-2 space-y-2.5">
          <div className="h-4 w-1/3 rounded-md bg-slate-800/80" />
          <div className="h-3.5 w-full rounded bg-slate-800/60" />
          <div className="h-3.5 w-5/6 rounded bg-slate-800/60" />
        </div>
      </div>
    </div>
  );
}

export function AiResponsePanel({
  title,
  content,
  isLoading,
  loadingLabel,
  emptyTitle,
  emptyDescription,
  emptyStarters,
  meta,
  downloadFilename = 'prompt1-output.md',
  onRegenerate,
  onFollowUp,
  followUpPlaceholder = 'Ask a contextual follow-up or refinement...',
  followUpSuggestions,
  extraHeaderMeta,
  className = '',
}: AiResponsePanelProps) {
  const [copied, setCopied] = useState(false);
  const [followUpText, setFollowUpText] = useState('');

  const wordCount = content.trim() ? content.trim().split(/\s+/).length : 0;

  const handleCopy = async () => {
    if (!content) return;
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleDownload = () => {
    if (!content) return;
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = downloadFilename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const submitFollowUp = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isLoading || !onFollowUp) return;
    setFollowUpText('');
    onFollowUp(trimmed);
  };

  return (
    <div
      className={`flex min-h-[420px] flex-col rounded-xl border border-slate-800/90 bg-[#0D1426] ${className}`}
    >
      {/* Unified Response Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
          <span className="font-medium text-slate-200">{title}</span>
          {wordCount > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{wordCount} words</span>
            </>
          )}
          {extraHeaderMeta && (
            <>
              <span aria-hidden="true">·</span>
              <span>{extraHeaderMeta}</span>
            </>
          )}
          {meta?.model && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-400">{meta.model}</span>
            </>
          )}
          {typeof meta?.latencyMs === 'number' && !isLoading && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-slate-500">
                {(meta.latencyMs / 1000).toFixed(1)}s
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {content && !isLoading && onRegenerate && (
            <button
              type="button"
              onClick={onRegenerate}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Regenerate</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDownload}
            disabled={!content || isLoading}
            aria-label="Download response as Markdown"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Export</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopy()}
            disabled={!content}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            {copied ? (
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
        </div>
      </div>

      {/* Response Body */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-5">
        {isLoading && !content ? (
          <AiResponseSkeleton label={loadingLabel} />
        ) : content ? (
          <div>
            <MarkdownRenderer content={content} />
            {isLoading && (
              <span
                aria-hidden="true"
                className="ml-1 inline-block h-4 w-1.5 align-middle rounded-xs bg-violet-400 animate-pulse"
              />
            )}
          </div>
        ) : (
          <div className="flex h-full min-h-[260px] flex-col items-center justify-center text-center px-4">
            <p className="text-sm font-medium text-slate-200">{emptyTitle}</p>
            <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-500">
              {emptyDescription}
            </p>
            {emptyStarters && emptyStarters.length > 0 && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                {emptyStarters.map((starter) => (
                  <button
                    key={starter.label}
                    type="button"
                    onClick={starter.onSelect}
                    className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-violet-500/45 hover:text-white whitespace-nowrap"
                  >
                    {starter.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Contextual Follow-up Bar */}
      {onFollowUp && content && !isLoading && (
        <div className="border-t border-slate-800/80 bg-[#0A1020] p-3.5 sm:px-5">
          {followUpSuggestions && followUpSuggestions.length > 0 && (
            <div className="mb-2.5 flex gap-1.5 overflow-x-auto pb-0.5">
              {followUpSuggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => submitFollowUp(suggestion)}
                  className="min-h-[34px] rounded-lg border border-slate-800 bg-[#0D1426] px-2.5 py-1 text-xs text-slate-300 transition-colors hover:border-violet-500/45 hover:text-white whitespace-nowrap shrink-0"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitFollowUp(followUpText);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={followUpText}
              onChange={(e) => setFollowUpText(e.target.value)}
              placeholder={followUpPlaceholder}
              className="min-h-[44px] flex-1 rounded-lg border border-slate-800 bg-[#080D1A] px-3.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none sm:text-sm"
            />
            <button
              type="submit"
              disabled={!followUpText.trim()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0 sm:text-sm"
            >
              <SendHorizontal className="h-4 w-4" />
              <span className="hidden sm:inline">Refine</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
