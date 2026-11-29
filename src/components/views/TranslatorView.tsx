import { useEffect, useState } from 'react';
import { ArrowLeftRight, Check, Copy, Download, Loader2, RotateCcw } from 'lucide-react';
import type { ResponseMeta, UserSettings } from '../../types';
import { ApiError } from '../../lib/api';
import { aiService } from '../../lib/aiService';
import { AiResponseSkeleton } from '../AiResponsePanel';
import { ErrorBanner } from '../ErrorBanner';

const LANGUAGES = [
  'English',
  'Spanish',
  'French',
  'German',
  'Italian',
  'Portuguese',
  'Arabic',
  'Hindi',
  'Urdu',
  'Chinese (Simplified)',
  'Japanese',
  'Korean',
  'Turkish',
  'Russian',
  'Dutch',
  'Swedish',
  'Indonesian',
  'Vietnamese',
];

const TONES = ['Natural', 'Formal', 'Casual', 'Technical'];

interface TranslateResult {
  detectedSourceLanguage: string;
  translation: string;
  pronunciation: string;
  notes: string[];
  meta?: ResponseMeta;
}

interface TranslatorViewProps {
  settings: UserSettings;
  onLogActivity: (action: string, preview: string) => void;
  onUsageChanged: () => void;
}

export function TranslatorView({
  settings,
  onLogActivity,
  onUsageChanged,
}: TranslatorViewProps) {
  const [sourceLang, setSourceLang] = useState('Auto-detect');
  const [targetLang, setTargetLang] = useState(
    LANGUAGES.includes(settings.defaultTargetLanguage)
      ? settings.defaultTargetLanguage
      : 'Spanish'
  );
  const [tone, setTone] = useState(settings.translatorDefaultTone);
  const [includeNotes, setIncludeNotes] = useState(settings.translatorIncludeNotes);
  const [sourceText, setSourceText] = useState('');

  const [result, setResult] = useState<TranslateResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<{
    message: string;
    hint?: string;
    retryAfterSec?: number;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (LANGUAGES.includes(settings.defaultTargetLanguage)) {
      setTargetLang(settings.defaultTargetLanguage);
    }
    setTone(settings.translatorDefaultTone);
    setIncludeNotes(settings.translatorIncludeNotes);
  }, [
    settings.defaultTargetLanguage,
    settings.translatorDefaultTone,
    settings.translatorIncludeNotes,
  ]);

  const handleSwap = () => {
    if (sourceLang === 'Auto-detect') {
      if (result?.detectedSourceLanguage && LANGUAGES.includes(result.detectedSourceLanguage)) {
        setSourceLang(targetLang);
        setTargetLang(result.detectedSourceLanguage);
      } else {
        setSourceLang(targetLang);
        setTargetLang('English');
      }
    } else {
      const prevSource = sourceLang;
      setSourceLang(targetLang);
      setTargetLang(prevSource);
    }

    if (result?.translation) {
      setSourceText(result.translation);
      setResult(null);
    }
  };

  const handleTranslate = async () => {
    if (!sourceText.trim() || isLoading) return;
    setError(null);
    setIsLoading(true);

    try {
      const data = await aiService.translate({
        text: sourceText,
        sourceLang,
        targetLang,
        tone,
        includeNotes,
        model: settings.selectedModel,
      });
      setResult(data);
      onLogActivity(`Translated to ${targetLang}`, sourceText.trim());
      onUsageChanged();
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      setError({
        message: apiErr?.message || 'Unable to translate text right now.',
        hint: apiErr?.hint,
        retryAfterSec: apiErr?.retryAfterSec,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!result?.translation) return;
    try {
      await navigator.clipboard.writeText(result.translation);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleExport = () => {
    if (!result?.translation) return;
    const parts = [
      `# Translation (${result.detectedSourceLanguage || sourceLang} → ${targetLang})`,
      '',
      result.translation,
    ];
    if (result.pronunciation) {
      parts.push('', '## Pronunciation', result.pronunciation);
    }
    if (result.notes?.length) {
      parts.push('', '## Nuance & Usage Notes', ...result.notes.map((n) => `- ${n}`));
    }
    const blob = new Blob([parts.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `prompt1-translation-${targetLang.toLowerCase().replace(/\s+/g, '-')}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-6">
        <h1 className="font-display text-2xl font-semibold text-white">AI Translator</h1>
        <p className="mt-1 text-sm text-slate-400">
          Translate across languages while preserving tone, intent, and cultural nuance.
        </p>
      </div>

      {/* Controls Bar */}
      <div className="mb-5 flex flex-col gap-3 rounded-xl border border-slate-800/90 bg-[#0D1426] p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Source language"
            value={sourceLang}
            onChange={(e) => setSourceLang(e.target.value)}
            className="min-h-[44px] flex-1 rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none sm:flex-none"
          >
            <option value="Auto-detect">Auto-detect</option>
            {LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleSwap}
            aria-label="Swap languages"
            className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-[#080D1A] text-slate-300 transition-colors hover:border-slate-700 hover:text-white"
          >
            <ArrowLeftRight className="h-4 w-4" />
          </button>

          <select
            aria-label="Target language"
            value={targetLang}
            onChange={(e) => setTargetLang(e.target.value)}
            className="min-h-[44px] flex-1 rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none sm:flex-none"
          >
            {LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <label htmlFor="translate-tone" className="text-xs font-medium text-slate-400">
              Tone
            </label>
            <select
              id="translate-tone"
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              className="min-h-[44px] rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-1.5 text-xs font-medium text-slate-100 focus:border-violet-500 focus:outline-none"
            >
              {TONES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={includeNotes}
              onChange={(e) => setIncludeNotes(e.target.checked)}
              className="h-4 w-4 rounded border-slate-700 bg-slate-900 accent-violet-600"
            />
            <span>Include nuance notes</span>
          </label>
        </div>
      </div>

      {error && (
        <div className="mb-5">
          <ErrorBanner
            message={error.message}
            hint={error.hint}
            retryAfterSec={error.retryAfterSec}
            onRetry={() => void handleTranslate()}
            onDismiss={() => setError(null)}
          />
        </div>
      )}

      {/* Split Translation Panes */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="flex flex-col rounded-xl border border-slate-800/90 bg-[#0D1426]">
          <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3 text-xs text-slate-400">
            <span>
              {sourceLang}
              {sourceLang === 'Auto-detect' && result?.detectedSourceLanguage
                ? ` · Detected: ${result.detectedSourceLanguage}`
                : ''}
            </span>
            <span className="font-mono tabular-nums">{sourceText.length} chars</span>
          </div>

          <textarea
            rows={10}
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value)}
            placeholder="Enter or paste text to translate..."
            className="flex-1 resize-none bg-transparent p-4 text-[15px] leading-relaxed text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />

          <div className="flex items-center justify-between border-t border-slate-800/80 px-4 py-3">
            <button
              type="button"
              onClick={() => {
                setSourceText('');
                setResult(null);
              }}
              disabled={!sourceText}
              className="min-h-[40px] px-2 text-xs font-medium text-slate-400 hover:text-slate-200 disabled:opacity-40"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => void handleTranslate()}
              disabled={!sourceText.trim() || isLoading}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Translating...</span>
                </>
              ) : (
                <span>Translate</span>
              )}
            </button>
          </div>
        </div>

        <div className="flex flex-col rounded-xl border border-slate-800/90 bg-[#0D1426]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-4 py-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
              <span className="font-medium text-slate-200">{targetLang}</span>
              {result?.meta?.model && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{result.meta.model}</span>
                </>
              )}
              {typeof result?.meta?.latencyMs === 'number' && !isLoading && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {(result.meta.latencyMs / 1000).toFixed(1)}s
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {result?.translation && !isLoading && (
                <button
                  type="button"
                  onClick={() => void handleTranslate()}
                  aria-label="Regenerate translation"
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Retry</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleExport}
                disabled={!result?.translation || isLoading}
                aria-label="Export translation as Markdown"
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Export</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopy()}
                disabled={!result?.translation}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0"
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

          <div className="flex-1 p-4">
            {isLoading ? (
              <AiResponseSkeleton label={`Translating into ${targetLang}...`} />
            ) : result ? (
              <div className="space-y-4">
                <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-slate-100">
                  {result.translation}
                </p>

                {result.pronunciation && (
                  <div className="border-t border-slate-800/80 pt-3">
                    <p className="text-xs font-medium text-slate-400">Pronunciation</p>
                    <p className="mt-1 font-mono text-xs text-violet-200">
                      {result.pronunciation}
                    </p>
                  </div>
                )}

                {result.notes?.length > 0 && (
                  <div className="border-t border-slate-800/80 pt-3">
                    <p className="text-xs font-medium text-slate-400">Nuance & Usage Notes</p>
                    <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-slate-300 marker:text-violet-400">
                      {result.notes.map((note, idx) => (
                        <li key={idx}>{note}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex h-full min-h-[220px] flex-col items-center justify-center text-center">
                <p className="text-sm font-medium text-slate-200">Translation output</p>
                <p className="mt-1 max-w-xs text-xs text-slate-500">
                  Enter text on the left and click Translate to see the result, pronunciation, and phrasing notes.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setSourceText(
                      'Hello! We are launching our updated workspace next Tuesday and would love your feedback.'
                    )
                  }
                  className="mt-4 inline-flex min-h-[38px] items-center rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-violet-500/45 hover:text-white"
                >
                  Load sample phrase
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
