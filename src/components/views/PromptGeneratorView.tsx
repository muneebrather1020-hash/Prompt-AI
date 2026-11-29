import { useEffect, useState } from 'react';
import { ArrowUpRight, Check, Copy, Download, Loader2, RotateCcw } from 'lucide-react';
import type { GeneratedPromptItem, ResponseMeta, UserSettings } from '../../types';
import { ApiError } from '../../lib/api';
import { aiService } from '../../lib/aiService';
import { AiResponseSkeleton } from '../AiResponsePanel';
import { ErrorBanner } from '../ErrorBanner';

type PromptCategory = 'Writing' | 'Education' | 'Coding' | 'Creativity';

const CATEGORIES: { id: PromptCategory; example: string }[] = [
  {
    id: 'Writing',
    example: 'Write a persuasive case study showcasing how our workflow tool reduced onboarding time by 40%',
  },
  {
    id: 'Education',
    example: 'Act as a Socratic biology tutor helping a first-year student master genetics step by step',
  },
  {
    id: 'Coding',
    example: 'Review a TypeScript REST API for security vulnerabilities, edge cases, and maintainability',
  },
  {
    id: 'Creativity',
    example: 'Brainstorm five distinctive brand positioning angles for a minimalist coffee roaster',
  },
];

interface PromptGeneratorViewProps {
  settings: UserSettings;
  onSendToChat: (prompt: string) => void;
  onLogActivity: (action: string, preview: string) => void;
  onUsageChanged: () => void;
}

export function PromptGeneratorView({
  settings,
  onSendToChat,
  onLogActivity,
  onUsageChanged,
}: PromptGeneratorViewProps) {
  const [category, setCategory] = useState<PromptCategory>('Writing');
  const [goal, setGoal] = useState('');
  const [context, setContext] = useState('');
  const [outputFormat, setOutputFormat] = useState(settings.promptDefaultFormat);
  const [constraints, setConstraints] = useState('');

  const [results, setResults] = useState<GeneratedPromptItem[]>([]);
  const [meta, setMeta] = useState<ResponseMeta | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<{
    message: string;
    hint?: string;
    retryAfterSec?: number;
  } | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const currentCat = CATEGORIES.find((c) => c.id === category)!;

  useEffect(() => {
    setOutputFormat(settings.promptDefaultFormat);
  }, [settings.promptDefaultFormat]);

  const handleGenerate = async () => {
    if (!goal.trim() || isLoading) return;
    setError(null);
    setMeta(null);
    setIsLoading(true);

    try {
      const data = await aiService.generatePrompts({
        category,
        goal,
        context,
        outputFormat,
        constraints,
        model: settings.selectedModel,
      });
      setResults(Array.isArray(data.prompts) ? data.prompts : []);
      if (data.meta) setMeta(data.meta);
      onLogActivity(`${category} prompts`, goal.trim());
      onUsageChanged();
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setError({
        message: apiErr?.message || 'Unable to generate prompts right now.',
        hint: apiErr?.hint,
        retryAfterSec: apiErr?.retryAfterSec,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = async (idx: number, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleExportAll = () => {
    if (results.length === 0) return;
    const markdown = results
      .map(
        (item, idx) =>
          `## Option 0${idx + 1}: ${item.title} (${item.strategy})\n\n\`\`\`\n${item.prompt}\n\`\`\`\n\n- **Why it works:** ${item.whyItWorks}\n- **Tip:** ${item.tips}`
      )
      .join('\n\n---\n\n');
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `prompt1-${category.toLowerCase()}-prompts.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-semibold text-white">Prompt Generator</h1>
        <p className="mt-1 text-sm text-slate-400">
          Craft effective, reusable prompts tailored for writing, education, coding, and creative workflows.
        </p>
      </div>

      {/* Category Tabs — horizontally scrollable on narrow phones */}
      <div className="mb-6 flex gap-1.5 overflow-x-auto rounded-xl border border-slate-800/90 bg-[#0B1222] p-1.5">
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCategory(c.id)}
            className={`min-h-[44px] flex-1 rounded-lg px-4 py-2 text-xs font-medium transition-colors sm:text-sm whitespace-nowrap shrink-0 ${
              category === c.id
                ? 'bg-violet-600 text-white'
                : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
            }`}
          >
            {c.id}
          </button>
        ))}
      </div>

      {error && (
        <div className="mb-6">
          <ErrorBanner
            message={error.message}
            hint={error.hint}
            retryAfterSec={error.retryAfterSec}
            onRetry={() => void handleGenerate()}
            onDismiss={() => setError(null)}
          />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Builder Form */}
        <div className="space-y-4 rounded-xl border border-slate-800/90 bg-[#0D1426] p-5 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="prompt-goal" className="text-sm font-medium text-slate-200">
                What do you want the AI to accomplish?
              </label>
              <button
                type="button"
                onClick={() => setGoal(currentCat.example)}
                className="min-h-[32px] text-xs font-medium text-violet-300 hover:text-violet-200 whitespace-nowrap shrink-0"
              >
                Use example
              </button>
            </div>
            <textarea
              id="prompt-goal"
              rows={4}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder={currentCat.example}
              className="mt-2 w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3.5 py-3 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none focus:ring-1 focus:ring-violet-500"
            />
          </div>

          <div>
            <label htmlFor="prompt-context" className="block text-xs font-medium text-slate-400">
              Audience or domain context (optional)
            </label>
            <input
              id="prompt-context"
              type="text"
              value={context}
              onChange={(e) => setContext(e.target.value)}
              placeholder="e.g., B2B SaaS marketing team, high school students, React TypeScript app"
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="prompt-format" className="block text-xs font-medium text-slate-400">
              Preferred output format
            </label>
            <select
              id="prompt-format"
              value={outputFormat}
              onChange={(e) => setOutputFormat(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
            >
              <option value="Structured sections with bullet points">
                Structured sections with bullet points
              </option>
              <option value="Comparison table with concise takeaways">
                Comparison table with concise takeaways
              </option>
              <option value="Step-by-step actionable guide">Step-by-step actionable guide</option>
              <option value="Short, direct answer under 200 words">
                Short, direct answer under 200 words
              </option>
              <option value="Annotated code with explanation">
                Annotated code with explanation
              </option>
            </select>
          </div>

          <div>
            <label htmlFor="prompt-constraints" className="block text-xs font-medium text-slate-400">
              Constraints or style rules (optional)
            </label>
            <input
              id="prompt-constraints"
              type="text"
              value={constraints}
              onChange={(e) => setConstraints(e.target.value)}
              placeholder="e.g., Avoid jargon, include concrete metrics, keep tone warm"
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={!goal.trim() || isLoading}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Generating 3 Prompt Variants...</span>
              </>
            ) : (
              <span>Generate Prompts</span>
            )}
          </button>
        </div>

        {/* Prompt Variations */}
        <div className="space-y-4 lg:col-span-7">
          {isLoading ? (
            <div className="min-h-[420px] rounded-xl border border-slate-800/90 bg-[#0D1426] p-6">
              <AiResponseSkeleton label="Engineering 3 tailored prompt strategies..." />
            </div>
          ) : results.length > 0 ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-[#0D1426] px-4 py-3 text-xs text-slate-400">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="font-medium text-slate-200">
                    {results.length} Prompt Strategies · {category}
                  </span>
                  {meta?.model && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{meta.model}</span>
                    </>
                  )}
                  {typeof meta?.latencyMs === 'number' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {(meta.latencyMs / 1000).toFixed(1)}s
                      </span>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleGenerate()}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Regenerate</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportAll}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Export</span>
                  </button>
                </div>
              </div>

              {results.map((item, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-800/90 bg-[#0D1426] p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-400">
                        Option 0{idx + 1} · {item.strategy}
                      </p>
                      <h2 className="mt-0.5 font-display text-base font-semibold text-white">
                        {item.title}
                      </h2>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopy(idx, item.prompt)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
                      >
                        {copiedIdx === idx ? (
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
                      <button
                        type="button"
                        onClick={() => onSendToChat(item.prompt)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-violet-600/20 border border-violet-500/35 px-3 py-1.5 text-xs font-medium text-violet-200 transition-colors hover:bg-violet-600/30 whitespace-nowrap shrink-0"
                      >
                        <span>Run in Chat</span>
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-3.5 rounded-lg border border-slate-800/80 bg-[#080D1A] p-4 font-mono text-[13px] leading-relaxed text-slate-200 whitespace-pre-wrap">
                    {item.prompt}
                  </div>

                  <div className="mt-3 grid gap-2 text-xs text-slate-400 sm:grid-cols-2">
                    <p>
                      <span className="font-medium text-slate-300">Why it works: </span>
                      {item.whyItWorks}
                    </p>
                    <p>
                      <span className="font-medium text-slate-300">Tip: </span>
                      {item.tips}
                    </p>
                  </div>
                </div>
              ))}
            </>
          ) : (
            <div className="flex min-h-[420px] flex-col items-center justify-center rounded-xl border border-slate-800/90 bg-[#0D1426] p-8 text-center">
              <p className="text-sm font-medium text-slate-200">Three strategies per request</p>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
                Describe your goal on the left to receive a Direct prompt, a Structured Framework with customizable placeholders, and an Expert Persona prompt ready to copy or launch in AI Chat.
              </p>
              <button
                type="button"
                onClick={() => setGoal(currentCat.example)}
                className="mt-5 inline-flex min-h-[38px] items-center rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-violet-500/45 hover:text-white"
              >
                Load {category.toLowerCase()} example
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
