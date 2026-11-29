import { useEffect, useRef, useState } from 'react';
import { Square } from 'lucide-react';
import type { ResponseMeta, UserSettings } from '../../types';
import { ApiError } from '../../lib/api';
import { aiService } from '../../lib/aiService';
import { AiResponsePanel } from '../AiResponsePanel';
import { ErrorBanner } from '../ErrorBanner';

type CodeMode = 'explain' | 'debug' | 'example';

const CODE_MODES: {
  id: CodeMode;
  label: string;
  cta: string;
  followUps: string[];
}[] = [
  {
    id: 'explain',
    label: 'Explain Code',
    cta: 'Explain Code',
    followUps: ['Explain time & space complexity', 'Show edge cases to watch for', 'Simplify for a beginner'],
  },
  {
    id: 'debug',
    label: 'Debug Error',
    cta: 'Diagnose & Fix',
    followUps: ['Add unit tests for this fix', 'Add defensive input validation', 'Refactor for readability'],
  },
  {
    id: 'example',
    label: 'Beginner Example',
    cta: 'Generate Example',
    followUps: ['Add error handling', 'Show an async version', 'Add step-by-step comments'],
  },
];

const LANGUAGES = [
  'Auto-detect',
  'JavaScript',
  'TypeScript',
  'Python',
  'HTML / CSS',
  'Java',
  'C++',
  'SQL',
  'Go',
  'Rust',
];

const SAMPLE_EXPLAIN_CODE = `function debounce<T extends (...args: unknown[]) => void>(fn: T, delayMs: number) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return (...args: Parameters<T>) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delayMs);
  };
}`;

const SAMPLE_DEBUG_CODE = `async function loadUserNames(ids) {
  return ids.map(async (id) => {
    const res = await fetch('/api/users/' + id);
    return res.json().name;
  });
}`;

interface CodingViewProps {
  settings: UserSettings;
  onLogActivity: (action: string, preview: string) => void;
  onUsageChanged: () => void;
}

export function CodingView({ settings, onLogActivity, onUsageChanged }: CodingViewProps) {
  const [mode, setMode] = useState<CodeMode>('explain');
  const [language, setLanguage] = useState(settings.codingDefaultLanguage);
  const [code, setCode] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [goal, setGoal] = useState('');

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
  const currentMode = CODE_MODES.find((m) => m.id === mode)!;

  useEffect(() => {
    setLanguage(settings.codingDefaultLanguage);
  }, [settings.codingDefaultLanguage]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const canSubmit = mode === 'example' ? Boolean(goal.trim()) : Boolean(code.trim());

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsLoading(false);
  };

  const handleRun = async (followUpInstruction?: string) => {
    if (!canSubmit || isLoading) return;
    const previousAnswer = followUpInstruction ? output : undefined;
    setError(null);
    setOutput('');
    setMeta(null);
    setIsLoading(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await aiService.code(
        {
          mode,
          language,
          code,
          errorMessage,
          goal,
          model: settings.selectedModel,
          previousOutput: previousAnswer,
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
          followUpInstruction ? `${currentMode.label} (follow-up)` : currentMode.label,
          followUpInstruction || (mode === 'example' ? goal.trim() : code.trim().split('\n')[0])
        );
        onUsageChanged();
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        if (previousAnswer) {
          setOutput(previousAnswer);
        }
        const apiErr = err instanceof ApiError ? err : null;
        setError({
          message: apiErr?.message || 'Unable to process coding request.',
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

  const loadSample = () => {
    if (mode === 'example') {
      setGoal('Read a JSON list of expenses, group totals by category, and print a clean summary');
    } else if (mode === 'debug') {
      setCode(SAMPLE_DEBUG_CODE);
      setErrorMessage('Returns array of Promises with undefined instead of user names');
    } else {
      setCode(SAMPLE_EXPLAIN_CODE);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <div className="mb-5">
        <h1 className="font-display text-2xl font-semibold text-white">AI Coding Assistant</h1>
        <p className="mt-1 text-sm text-slate-400">
          Understand unfamiliar snippets, trace runtime or compiler bugs, and learn with clear starter examples and contextual follow-ups.
        </p>
      </div>

      {/* Mode Tabs */}
      <div className="mb-5 flex gap-1.5 overflow-x-auto rounded-xl border border-slate-800/90 bg-[#0B1222] p-1.5">
        {CODE_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => {
              setMode(m.id);
              setError(null);
            }}
            className={`min-h-[44px] flex-1 rounded-lg px-4 py-2 text-xs font-medium transition-colors sm:min-h-[40px] sm:text-sm whitespace-nowrap shrink-0 ${
              mode === m.id
                ? 'bg-violet-600 text-white'
                : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="mb-5">
          <ErrorBanner
            message={error.message}
            hint={error.hint}
            retryAfterSec={error.retryAfterSec}
            onRetry={() => void handleRun(error.retryFollowUp)}
            onDismiss={() => setError(null)}
          />
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-4 rounded-xl border border-slate-800/90 bg-[#0D1426] p-4 sm:p-5 lg:col-span-5">
          <div>
            <label htmlFor="code-lang" className="block text-xs font-medium text-slate-400">
              Programming language
            </label>
            <select
              id="code-lang"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
            >
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>

          {mode === 'example' ? (
            <div>
              <label htmlFor="code-goal" className="block text-sm font-medium text-slate-200">
                What would you like an example of?
              </label>
              <textarea
                id="code-goal"
                rows={7}
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="e.g., Reading a CSV file and calculating average scores in Python, or fetching JSON with async/await in JavaScript"
                className="mt-2 w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3.5 py-3 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none focus:ring-1 focus:ring-violet-500"
              />
            </div>
          ) : (
            <>
              <div>
                <label htmlFor="code-input" className="block text-sm font-medium text-slate-200">
                  {mode === 'debug' ? 'Code with issue' : 'Code snippet'}
                </label>
                <textarea
                  id="code-input"
                  rows={9}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  spellCheck={false}
                  placeholder="Paste your code snippet here..."
                  className="mt-2 w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3.5 py-3 font-mono text-[13px] leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none focus:ring-1 focus:ring-violet-500"
                />
              </div>

              {mode === 'debug' && (
                <div>
                  <label htmlFor="code-error" className="block text-xs font-medium text-slate-400">
                    Error message or unexpected behavior (optional)
                  </label>
                  <textarea
                    id="code-error"
                    rows={3}
                    value={errorMessage}
                    onChange={(e) => setErrorMessage(e.target.value)}
                    placeholder="Paste stack trace, console error, or describe what went wrong..."
                    className="mt-1.5 w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3.5 py-2.5 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
                  />
                </div>
              )}
            </>
          )}

          {isLoading ? (
            <button
              type="button"
              onClick={handleStop}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleRun()}
              disabled={!canSubmit}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            >
              <span>{currentMode.cta}</span>
            </button>
          )}
        </div>

        <AiResponsePanel
          title={currentMode.label}
          content={output}
          isLoading={isLoading}
          loadingLabel="Analyzing code..."
          emptyTitle="Code walkthrough & fixes"
          emptyDescription="Paste code to explain or debug, or ask for a beginner-friendly example in any supported language."
          emptyStarters={[
            {
              label: `Load ${currentMode.label.toLowerCase()} sample`,
              onSelect: loadSample,
            },
          ]}
          meta={meta}
          extraHeaderMeta={language !== 'Auto-detect' ? language : undefined}
          downloadFilename={`prompt1-code-${mode}.md`}
          onRegenerate={() => void handleRun()}
          onFollowUp={(instruction) => void handleRun(instruction)}
          followUpPlaceholder="Ask a follow-up (e.g., add tests, handle null inputs, convert to Python)..."
          followUpSuggestions={currentMode.followUps}
          className="lg:col-span-7"
        />
      </div>
    </div>
  );
}
