import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Info,
  Keyboard,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type {
  AvailableModelInfo,
  ModelOptionId,
  ServerCapabilities,
  UsageSnapshot,
  UserSettings,
} from '../../types';
import { DEFAULT_SETTINGS } from '../../lib/tools';

interface SettingsViewProps {
  settings: UserSettings;
  capabilities: ServerCapabilities | null;
  usage: UsageSnapshot | null;
  isMac: boolean;
  onUpdateSettings: (next: UserSettings) => void;
  onRefreshUsage: () => void;
  onOpenShortcuts: () => void;
  onClearActivity: () => void;
  onClearChats: () => void;
}

const FALLBACK_MODELS: AvailableModelInfo[] = [
  {
    id: 'auto',
    name: 'Auto (Recommended)',
    description: 'Uses Gemini 4 Hydrogen with automatic fallback to Gemini 3.1 Flash-Lite.',
    tier: 'free',
  },
  {
    id: 'gemini-4-hydrogen',
    name: 'Gemini 4 Hydrogen',
    description: 'Flagship fast reasoning and multimodal synthesis.',
    tier: 'free',
  },
  {
    id: 'gemini-3.1-flash-lite',
    name: 'Gemini 3.1 Flash-Lite',
    description: 'Ultra-low-latency model ideal for high-frequency tasks.',
    tier: 'free',
  },
];

const TARGET_LANGUAGES = [
  'Spanish',
  'French',
  'German',
  'Arabic',
  'Hindi',
  'Urdu',
  'Japanese',
  'Chinese (Simplified)',
  'Korean',
  'Portuguese',
  'Italian',
  'Turkish',
];

const WRITER_TONES = ['Professional', 'Conversational', 'Persuasive', 'Academic', 'Friendly'];
const WRITER_LENGTHS = ['Short', 'Medium', 'Long'];
const STUDY_LEVELS = [
  'Middle School',
  'High School',
  'Undergraduate',
  'Graduate / Professional',
];
const TRANSLATOR_TONES = ['Natural', 'Formal', 'Casual', 'Technical'];
const CODING_LANGUAGES = [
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
const PROMPT_FORMATS = [
  'Structured sections with bullet points',
  'Comparison table with concise takeaways',
  'Step-by-step actionable guide',
  'Short, direct answer under 200 words',
  'Annotated code with explanation',
];

export function SettingsView({
  settings,
  capabilities,
  usage,
  isMac,
  onUpdateSettings,
  onRefreshUsage,
  onOpenShortcuts,
  onClearActivity,
  onClearChats,
}: SettingsViewProps) {
  const [draft, setDraft] = useState<UserSettings>(settings);
  const [savedNotice, setSavedNotice] = useState(false);
  const [clearedNotice, setClearedNotice] = useState<string | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const availableModels =
    capabilities?.availableModels && capabilities.availableModels.length > 0
      ? capabilities.availableModels
      : FALLBACK_MODELS;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings({
      ...draft,
      displayName: draft.displayName.trim() || 'Creator',
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleResetDefaults = () => {
    setDraft(DEFAULT_SETTINGS);
    onUpdateSettings(DEFAULT_SETTINGS);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const triggerNotice = (text: string) => {
    setClearedNotice(text);
    setTimeout(() => setClearedNotice(null), 2200);
  };

  const minutePct = usage
    ? Math.min(100, Math.round((usage.requestsLastMinute / Math.max(1, usage.minuteLimit)) * 100))
    : 0;
  const hourPct = usage
    ? Math.min(100, Math.round((usage.requestsLastHour / Math.max(1, usage.hourLimit)) * 100))
    : 0;

  const toolUsageEntries = usage ? Object.entries(usage.byTool).sort((a, b) => b[1] - a[1]) : [];
  const modelUsageEntries = usage ? Object.entries(usage.byModel).sort((a, b) => b[1] - a[1]) : [];

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-semibold text-white">Settings</h1>
        <p className="mt-1 text-sm text-slate-400">
          Choose your active Gemini model, customize defaults for each AI tool, monitor session rate limits, and manage local data.
        </p>
      </div>

      <div className="space-y-6">
        {/* Main Preferences Form: Model + General + Tool-Specific Settings */}
        <form onSubmit={handleSave} className="space-y-6">
          {/* Model Selection */}
          <section className="rounded-xl border border-slate-800/90 bg-[#0D1426] p-5 sm:p-6">
            <h2 className="font-display text-base font-semibold text-white">
              Gemini Model Selection
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Select which available free-tier Gemini model powers AI Chat, Writer, Study Assistant, Translator, Coding Assistant, Prompt Generator, Document Q&A, and Prompt Refiner.
            </p>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {availableModels.map((model) => {
                const selected = draft.selectedModel === model.id;
                return (
                  <label
                    key={model.id}
                    className={`flex cursor-pointer flex-col justify-between rounded-xl border p-4 transition-colors ${
                      selected
                        ? 'border-violet-500 bg-violet-600/12'
                        : 'border-slate-800 bg-[#080D1A] hover:border-slate-700'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-display text-sm font-semibold text-white">
                          {model.name}
                        </span>
                        <input
                          type="radio"
                          name="selectedModel"
                          value={model.id}
                          checked={selected}
                          onChange={() =>
                            setDraft({ ...draft, selectedModel: model.id as ModelOptionId })
                          }
                          className="mt-0.5 h-4 w-4 accent-violet-600 shrink-0"
                        />
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                        {model.description}
                      </p>
                    </div>
                    <p className="mt-3 font-mono text-[11px] text-slate-500">
                      {model.id} · Free tier
                    </p>
                  </label>
                );
              })}
            </div>
          </section>

          {/* General & Chat Preferences */}
          <section className="rounded-xl border border-slate-800/90 bg-[#0D1426] p-5 sm:p-6">
            <h2 className="font-display text-base font-semibold text-white">
              General & Chat Preferences
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Personalize workspace identity, AI Chat behavior, keyboard shortcuts, and local chat history persistence.
            </p>

            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="pref-name" className="block text-xs font-medium text-slate-300">
                  Display name
                </label>
                <input
                  id="pref-name"
                  type="text"
                  value={draft.displayName}
                  onChange={(e) => setDraft({ ...draft, displayName: e.target.value })}
                  placeholder="Your name"
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3.5 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="pref-style" className="block text-xs font-medium text-slate-300">
                  Default AI Chat response style
                </label>
                <select
                  id="pref-style"
                  value={draft.responseStyle}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      responseStyle: e.target.value as UserSettings['responseStyle'],
                    })
                  }
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
                >
                  <option value="concise">Concise — direct and brief</option>
                  <option value="balanced">Balanced — clear and structured</option>
                  <option value="detailed">Detailed — thorough with examples</option>
                </select>
              </div>

              <div className="space-y-3 sm:col-span-2">
                <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-sm text-slate-200">
                  <input
                    type="checkbox"
                    checked={draft.enterToSend}
                    onChange={(e) => setDraft({ ...draft, enterToSend: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-700 bg-slate-900 accent-violet-600"
                  />
                  <span>Press Enter to send messages in AI Chat</span>
                </label>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-sm text-slate-200">
                    <input
                      type="checkbox"
                      checked={draft.enableGlobalShortcuts}
                      onChange={(e) =>
                        setDraft({ ...draft, enableGlobalShortcuts: e.target.checked })
                      }
                      className="h-4 w-4 rounded border-slate-700 bg-slate-900 accent-violet-600"
                    />
                    <span>
                      Global keyboard shortcuts (
                      {isMac ? '⌘K, ⌘⇧C, ⌥0–9' : 'Ctrl+K, Ctrl+Shift+C, Alt+0–9'})
                    </span>
                  </label>

                  <button
                    type="button"
                    onClick={onOpenShortcuts}
                    className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-violet-300 hover:text-violet-200 whitespace-nowrap shrink-0"
                  >
                    <Keyboard className="h-3.5 w-3.5" />
                    <span>View all</span>
                  </button>
                </div>

                <div className="rounded-lg border border-slate-800 bg-[#080D1A] p-3.5">
                  <label className="flex cursor-pointer items-start gap-2.5 text-sm text-slate-200">
                    <input
                      type="checkbox"
                      checked={draft.persistChatsLocally}
                      onChange={(e) =>
                        setDraft({ ...draft, persistChatsLocally: e.target.checked })
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-700 bg-slate-900 accent-violet-600 shrink-0"
                    />
                    <span>
                      <span className="block font-medium">
                        Save chat history in this browser (localStorage)
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-slate-400">
                        {capabilities?.storage?.note ||
                          'No cloud database is configured for Prompt1.0. Enabling this keeps chat sessions on this device only; turning it off keeps conversations strictly in memory for the current tab session.'}
                      </span>
                    </span>
                  </label>
                </div>
              </div>
            </div>
          </section>

          {/* Tool-Specific Defaults */}
          <section className="rounded-xl border border-slate-800/90 bg-[#0D1426] p-5 sm:p-6">
            <h2 className="font-display text-base font-semibold text-white">
              Tool-Specific Defaults
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Pre-configure starting options for each specialized workspace. You can still override them per request inside any tool.
            </p>

            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="pref-writer-tone"
                  className="block text-xs font-medium text-slate-300"
                >
                  AI Writer — Default tone
                </label>
                <select
                  id="pref-writer-tone"
                  value={draft.writerDefaultTone}
                  onChange={(e) =>
                    setDraft({ ...draft, writerDefaultTone: e.target.value })
                  }
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
                >
                  {WRITER_TONES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="pref-writer-len"
                  className="block text-xs font-medium text-slate-300"
                >
                  AI Writer — Default length
                </label>
                <select
                  id="pref-writer-len"
                  value={draft.writerDefaultLength}
                  onChange={(e) =>
                    setDraft({ ...draft, writerDefaultLength: e.target.value })
                  }
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
                >
                  {WRITER_LENGTHS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="pref-study-level"
                  className="block text-xs font-medium text-slate-300"
                >
                  Study Assistant — Default level
                </label>
                <select
                  id="pref-study-level"
                  value={draft.studyDefaultLevel}
                  onChange={(e) =>
                    setDraft({ ...draft, studyDefaultLevel: e.target.value })
                  }
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
                >
                  {STUDY_LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="pref-study-count"
                  className="block text-xs font-medium text-slate-300"
                >
                  Study Assistant — Practice quiz length
                </label>
                <select
                  id="pref-study-count"
                  value={draft.studyDefaultQuestionCount}
                  onChange={(e) =>
                    setDraft({ ...draft, studyDefaultQuestionCount: Number(e.target.value) })
                  }
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
                >
                  <option value={3}>3 questions</option>
                  <option value={5}>5 questions</option>
                  <option value={7}>7 questions</option>
                </select>
              </div>

              <div>
                <label htmlFor="pref-lang" className="block text-xs font-medium text-slate-300">
                  AI Translator — Default target language
                </label>
                <select
                  id="pref-lang"
                  value={draft.defaultTargetLanguage}
                  onChange={(e) =>
                    setDraft({ ...draft, defaultTargetLanguage: e.target.value })
                  }
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
                >
                  {TARGET_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="pref-trans-tone"
                  className="block text-xs font-medium text-slate-300"
                >
                  AI Translator — Default tone
                </label>
                <select
                  id="pref-trans-tone"
                  value={draft.translatorDefaultTone}
                  onChange={(e) =>
                    setDraft({ ...draft, translatorDefaultTone: e.target.value })
                  }
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
                >
                  {TRANSLATOR_TONES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="pref-code-lang"
                  className="block text-xs font-medium text-slate-300"
                >
                  AI Coding Assistant — Default language
                </label>
                <select
                  id="pref-code-lang"
                  value={draft.codingDefaultLanguage}
                  onChange={(e) =>
                    setDraft({ ...draft, codingDefaultLanguage: e.target.value })
                  }
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
                >
                  {CODING_LANGUAGES.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="pref-prompt-fmt"
                  className="block text-xs font-medium text-slate-300"
                >
                  Prompt Generator — Default output format
                </label>
                <select
                  id="pref-prompt-fmt"
                  value={draft.promptDefaultFormat}
                  onChange={(e) =>
                    setDraft({ ...draft, promptDefaultFormat: e.target.value })
                  }
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
                >
                  {PROMPT_FORMATS.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2.5 text-sm text-slate-200">
                  <input
                    type="checkbox"
                    checked={draft.translatorIncludeNotes}
                    onChange={(e) =>
                      setDraft({ ...draft, translatorIncludeNotes: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-700 bg-slate-900 accent-violet-600"
                  />
                  <span>Include cultural nuance & usage notes by default in AI Translator</span>
                </label>
              </div>
            </div>

            {/* Save & Reset Bar */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-5">
              <button
                type="button"
                onClick={handleResetDefaults}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-800 px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset to Defaults</span>
              </button>

              <div className="flex items-center gap-3">
                {savedNotice && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
                    <Check className="h-3.5 w-3.5" />
                    <span>Preferences saved</span>
                  </span>
                )}
                <button
                  type="submit"
                  className="inline-flex min-h-[44px] items-center rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-violet-500 whitespace-nowrap"
                >
                  Save Preferences
                </button>
              </div>
            </div>
          </section>
        </form>

        {/* Live Usage & Request Limits */}
        <section className="rounded-xl border border-slate-800/90 bg-[#0D1426] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Usage & Request Limits
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Free-tier Gemini API usage is rate-limited (not unlimited). Server-enforced sliding-window limits and duplicate-request protection keep Prompt1.0 reliable alongside upstream provider quotas.
              </p>
            </div>
            <button
              type="button"
              onClick={onRefreshUsage}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-800 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Refresh</span>
            </button>
          </div>

          {usage && (usage.warningLevel === 'approaching' || usage.warningLevel === 'limit') && usage.warningMessage && (
            <div
              role="status"
              className={`mt-4 flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-xs ${
                usage.warningLevel === 'limit'
                  ? 'border-rose-500/35 bg-rose-950/35 text-rose-100'
                  : 'border-amber-500/35 bg-amber-950/30 text-amber-100'
              }`}
            >
              <AlertTriangle
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  usage.warningLevel === 'limit' ? 'text-rose-400' : 'text-amber-400'
                }`}
              />
              <p className="leading-relaxed">{usage.warningMessage}</p>
            </div>
          )}

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-800 bg-[#080D1A] p-4">
              <p className="text-xs text-slate-400">Last 60 seconds</p>
              <p className="mt-1.5 font-mono text-lg font-semibold text-white tabular-nums">
                {usage ? `${usage.requestsLastMinute} / ${usage.minuteLimit}` : '—'}
              </p>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all ${
                    minutePct >= 85 ? 'bg-amber-400' : 'bg-violet-500'
                  }`}
                  style={{ width: `${minutePct}%` }}
                />
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#080D1A] p-4">
              <p className="text-xs text-slate-400">Last 60 minutes</p>
              <p className="mt-1.5 font-mono text-lg font-semibold text-white tabular-nums">
                {usage ? `${usage.requestsLastHour} / ${usage.hourLimit}` : '—'}
              </p>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all ${
                    hourPct >= 85 ? 'bg-amber-400' : 'bg-violet-500'
                  }`}
                  style={{ width: `${hourPct}%` }}
                />
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#080D1A] p-4">
              <p className="text-xs text-slate-400">Server session total</p>
              <p className="mt-1.5 font-mono text-lg font-semibold text-white tabular-nums">
                {usage ? usage.totalRequests : 0}
              </p>
              <p className="mt-2 text-[11px] text-slate-500">
                Max input: 16,000 chars / request
              </p>
            </div>
          </div>

          {(toolUsageEntries.length > 0 || modelUsageEntries.length > 0) && (
            <div className="mt-5 grid gap-4 border-t border-slate-800/80 pt-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-slate-400">Requests by Tool</p>
                <dl className="mt-2 space-y-1.5 text-xs">
                  {toolUsageEntries.map(([tool, count]) => (
                    <div key={tool} className="flex items-center justify-between text-slate-300">
                      <dt className="capitalize">{tool}</dt>
                      <dd className="font-mono tabular-nums text-slate-400">{count}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-400">Requests by Model</p>
                <dl className="mt-2 space-y-1.5 text-xs">
                  {modelUsageEntries.map(([model, count]) => (
                    <div key={model} className="flex items-center justify-between text-slate-300">
                      <dt className="font-mono text-[11px]">{model}</dt>
                      <dd className="font-mono tabular-nums text-slate-400">{count}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          )}
        </section>

        {/* Server-Managed AI Capabilities (Read-only, never asks for API key) */}
        <section className="rounded-xl border border-slate-800/90 bg-[#0D1426] p-5 sm:p-6">
          <h2 className="font-display text-base font-semibold text-white">
            Connected AI Services & Security
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            All Gemini API calls are proxied securely through the Express backend. API keys are never exposed to or stored in the browser.
          </p>

          <dl className="mt-5 divide-y divide-slate-800/80 text-sm">
            <div className="flex flex-col justify-between gap-1 py-3 sm:flex-row sm:items-center">
              <dt className="text-slate-300">Core Text & Document Intelligence</dt>
              <dd className="flex items-center gap-2 font-mono text-xs">
                {capabilities?.textAvailable ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                    <span className="text-emerald-300">
                      Available · {capabilities.textModel}
                      {capabilities.fallbackTextModel
                        ? ` (fallback: ${capabilities.fallbackTextModel})`
                        : ''}
                    </span>
                  </>
                ) : (
                  <>
                    <Info className="h-4 w-4 text-amber-400 shrink-0" />
                    <span className="text-amber-300">Unavailable (check server configuration)</span>
                  </>
                )}
              </dd>
            </div>

            <div className="flex flex-col justify-between gap-1 py-3 sm:flex-row sm:items-center">
              <dt className="text-slate-300">AI Image Studio Rendering</dt>
              <dd className="flex items-center gap-2 font-mono text-xs">
                {capabilities?.imageGenerationAvailable ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                    <span className="text-emerald-300">
                      Enabled · {capabilities.imageModel}
                    </span>
                  </>
                ) : (
                  <>
                    <Info className="h-4 w-4 text-slate-400 shrink-0" />
                    <span className="text-slate-400">
                      Prompt refiner active · Live rendering requires image model access
                    </span>
                  </>
                )}
              </dd>
            </div>

            <div className="flex flex-col justify-between gap-1 py-3 sm:flex-row sm:items-center">
              <dt className="text-slate-300">Cross-Device Cloud Chat Sync</dt>
              <dd className="flex items-center gap-2 font-mono text-xs">
                <Info className="h-4 w-4 text-slate-400 shrink-0" />
                <span className="text-slate-400">
                  {capabilities?.storage?.cloudConfigured
                    ? 'Connected'
                    : 'Not configured · Browser-local storage only'}
                </span>
              </dd>
            </div>
          </dl>
        </section>

        {/* Local Data Controls */}
        <section className="rounded-xl border border-slate-800/90 bg-[#0D1426] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Local Session Data
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Clear conversation sessions or recent activity stored on this device.
              </p>
            </div>
            {clearedNotice && (
              <span className="text-xs font-medium text-emerald-400">{clearedNotice}</span>
            )}
          </div>

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => {
                onClearChats();
                triggerNotice('Chat sessions cleared');
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-800 bg-[#080D1A] px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-rose-500/40 hover:text-rose-200 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear Chat Sessions</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClearActivity();
                triggerNotice('Recent activity cleared');
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-800 bg-[#080D1A] px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-rose-500/40 hover:text-rose-200 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear Recent Activity</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
