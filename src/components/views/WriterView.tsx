import { useEffect, useRef, useState } from 'react';
import { Square } from 'lucide-react';
import type { ResponseMeta, UserSettings } from '../../types';
import { ApiError } from '../../lib/api';
import { aiService } from '../../lib/aiService';
import { AiResponsePanel } from '../AiResponsePanel';
import { ErrorBanner } from '../ErrorBanner';

type WriterMode = 'article' | 'email' | 'rewrite' | 'summarize';

const MODES: {
  id: WriterMode;
  label: string;
  placeholder: string;
  cta: string;
  sample: string;
  followUps: string[];
}[] = [
  {
    id: 'article',
    label: 'Article Generator',
    placeholder: 'e.g., How small teams can adopt AI workflows without disrupting daily operations',
    cta: 'Generate Article',
    sample: 'How small remote teams can run sharper async weekly planning meetings in under 15 minutes',
    followUps: ['Make the intro punchier', 'Add a concise executive summary', 'Tighten to ~350 words'],
  },
  {
    id: 'email',
    label: 'Email Writer',
    placeholder: 'e.g., Follow up with a client after a product demo, recap 3 benefits, propose a Tuesday call',
    cta: 'Draft Email',
    sample: 'Follow up with a prospective client after our product walkthrough, highlight onboarding speed, and propose two 20-minute slots next week',
    followUps: ['Make it shorter and warmer', 'Add 2 alternative subject lines', 'Make the CTA clearer'],
  },
  {
    id: 'rewrite',
    label: 'Paragraph Rewriter',
    placeholder: 'Paste the paragraph or draft you want rewritten for better clarity, flow, and impact...',
    cta: 'Rewrite Text',
    sample: 'We are writing to inform you that due to some unforeseen delays in our supply chain operations, the expected delivery window for your order will unfortunately need to be shifted back by roughly three to four business days.',
    followUps: ['Make it more direct', 'Soften the tone', 'Convert to bullet points'],
  },
  {
    id: 'summarize',
    label: 'Content Summarizer',
    placeholder: 'Paste meeting notes, an article, or a long report to condense into executive takeaways...',
    cta: 'Summarize Content',
    sample: 'Q3 product sync: Mobile sign-up conversion rose 18% after reducing form fields from 7 to 3. Support tickets around CSV imports dropped 35% once inline validation launched. Next sprint focuses on tablet layout polish and faster export downloads.',
    followUps: ['Extract action items only', 'Reduce to 3 sentences', 'Format as a status update'],
  },
];

const TONES = ['Professional', 'Conversational', 'Persuasive', 'Academic', 'Friendly'];
const LENGTHS = ['Short', 'Medium', 'Long'];

interface WriterViewProps {
  settings: UserSettings;
  onLogActivity: (action: string, preview: string) => void;
  onUsageChanged: () => void;
}

export function WriterView({ settings, onLogActivity, onUsageChanged }: WriterViewProps) {
  const [mode, setMode] = useState<WriterMode>('article');
  const [input, setInput] = useState('');
  const [tone, setTone] = useState(settings.writerDefaultTone);
  const [length, setLength] = useState(settings.writerDefaultLength);
  const [audience, setAudience] = useState('');
  const [recipient, setRecipient] = useState('');

  const [output, setOutput] = useState('');
  const [meta, setMeta] = useState<ResponseMeta | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<{
    message: string;
    hint?: string;
    retryAfterSec?: number;
    retryFollowUp?: string;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const currentMode = MODES.find((m) => m.id === mode)!;

  useEffect(() => {
    setTone(settings.writerDefaultTone);
    setLength(settings.writerDefaultLength);
  }, [settings.writerDefaultTone, settings.writerDefaultLength]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsLoading(false);
  };

  const handleGenerate = async (followUpInstruction?: string) => {
    if (!input.trim() || isLoading) return;
    const previousDraft = followUpInstruction ? output : undefined;
    setError(null);
    setOutput('');
    setMeta(null);
    setIsLoading(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await aiService.writer(
        {
          mode,
          input,
          tone,
          length,
          audience,
          recipient,
          model: settings.selectedModel,
          previousOutput: previousDraft,
          followUp: followUpInstruction,
        },
        {
          signal: controller.signal,
          onChunk: (chunk) => setOutput((prev) => prev + chunk),
          onMeta: (m) => setMeta(m),
        }
      );

      if (result.text.trim()) {
        onLogActivity(
          followUpInstruction ? `${currentMode.label} (refined)` : currentMode.label,
          followUpInstruction || input.trim()
        );
        onUsageChanged();
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        if (previousDraft) {
          setOutput(previousDraft);
        }
        const apiErr = err instanceof ApiError ? err : null;
        setError({
          message: apiErr?.message || 'Failed to generate written content.',
          hint: apiErr?.hint,
          retryAfterSec: apiErr?.retryAfterSec,
          retryFollowUp: followUpInstruction,
        });
      }
    } finally {
      abortRef.current = null;
      setIsLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <div className="mb-5">
        <h1 className="font-display text-2xl font-semibold text-white">AI Writer</h1>
        <p className="mt-1 text-sm text-slate-400">
          Draft structured articles, send-ready emails, sharper rewrites, and crisp summaries with contextual refinements.
        </p>
      </div>

      {/* Horizontally scrollable mode bar on small screens */}
      <div className="mb-5 flex gap-1.5 overflow-x-auto rounded-xl border border-slate-800/90 bg-[#0B1222] p-1.5">
        {MODES.map((m) => {
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setMode(m.id);
                setError(null);
              }}
              className={`min-h-[44px] flex-1 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors sm:min-h-[40px] sm:text-sm whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
              }`}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="mb-5">
          <ErrorBanner
            message={error.message}
            hint={error.hint}
            retryAfterSec={error.retryAfterSec}
            onRetry={() => void handleGenerate(error.retryFollowUp)}
            onDismiss={() => setError(null)}
          />
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Input Column */}
        <div className="space-y-4 rounded-xl border border-slate-800/90 bg-[#0D1426] p-4 sm:p-5 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="writer-input" className="text-sm font-medium text-slate-200">
                {mode === 'article'
                  ? 'Article topic or outline'
                  : mode === 'email'
                    ? 'Key points for your email'
                    : mode === 'rewrite'
                      ? 'Original paragraph'
                      : 'Content to summarize'}
              </label>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {input.length.toLocaleString()} / 16,000
              </span>
            </div>
            <textarea
              id="writer-input"
              rows={7}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={currentMode.placeholder}
              className="mt-2 w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3.5 py-3 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none focus:ring-1 focus:ring-violet-500"
            />
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label htmlFor="writer-tone" className="block text-xs font-medium text-slate-400">
                Tone
              </label>
              <select
                id="writer-tone"
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
              >
                {TONES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="writer-length" className="block text-xs font-medium text-slate-400">
                Length
              </label>
              <select
                id="writer-length"
                value={length}
                onChange={(e) => setLength(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
              >
                {LENGTHS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {mode === 'email' ? (
            <div>
              <label htmlFor="writer-recipient" className="block text-xs font-medium text-slate-400">
                Recipient (optional)
              </label>
              <input
                id="writer-recipient"
                type="text"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder="e.g., Hiring manager, enterprise customer, team lead"
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
              />
            </div>
          ) : (
            <div>
              <label htmlFor="writer-audience" className="block text-xs font-medium text-slate-400">
                Target audience (optional)
              </label>
              <input
                id="writer-audience"
                type="text"
                value={audience}
                onChange={(e) => setAudience(e.target.value)}
                placeholder="e.g., Startup founders, students, technical buyers"
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
              />
            </div>
          )}

          <div className="pt-1">
            {isLoading ? (
              <button
                type="button"
                onClick={handleStop}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>Stop Generating</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleGenerate()}
                disabled={!input.trim()}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
              >
                <span>{currentMode.cta}</span>
              </button>
            )}
          </div>
        </div>

        {/* Unified AI Response Panel with Contextual Follow-ups */}
        <AiResponsePanel
          title={currentMode.label}
          content={output}
          isLoading={isLoading}
          loadingLabel={`Drafting your ${currentMode.label.toLowerCase()}...`}
          emptyTitle="Your draft will appear here"
          emptyDescription="Choose a writing mode, describe your topic or paste source text, and refine the result with contextual follow-ups."
          emptyStarters={[
            {
              label: `Load ${currentMode.label.toLowerCase()} example`,
              onSelect: () => setInput(currentMode.sample),
            },
          ]}
          meta={meta}
          downloadFilename={`prompt1-${mode}.md`}
          onRegenerate={() => void handleGenerate()}
          onFollowUp={(instruction) => void handleGenerate(instruction)}
          followUpPlaceholder="Refine this draft (e.g., make it shorter, change tone, add examples)..."
          followUpSuggestions={currentMode.followUps}
          className="lg:col-span-7"
        />
      </div>
    </div>
  );
}
