import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, RotateCcw, Square, XCircle } from 'lucide-react';
import type { PracticeQuestion, ResponseMeta, UserSettings } from '../../types';
import { ApiError } from '../../lib/api';
import { aiService } from '../../lib/aiService';
import { AiResponsePanel, AiResponseSkeleton } from '../AiResponsePanel';
import { ErrorBanner } from '../ErrorBanner';

type StudyMode = 'explain' | 'notes' | 'qa' | 'practice';

const STUDY_MODES: {
  id: StudyMode;
  label: string;
  placeholder: string;
  cta: string;
  sample: string;
  followUps: string[];
}[] = [
  {
    id: 'explain',
    label: 'Explain Topic',
    placeholder: 'e.g., How CRISPR-Cas9 edits DNA, or Big-O notation in computer science',
    cta: 'Explain Topic',
    sample: 'How Big-O time complexity works and how to tell O(n) from O(n log n)',
    followUps: ['Explain with a simple analogy', 'Give a harder example', 'Summarize in 5 bullets'],
  },
  {
    id: 'notes',
    label: 'Study Notes',
    placeholder: 'e.g., Causes and timeline of the Industrial Revolution, or Cellular Respiration',
    cta: 'Generate Notes',
    sample: 'Cellular respiration: glycolysis, Krebs cycle, and oxidative phosphorylation',
    followUps: ['Add a comparison table', 'Create memory mnemonics', 'Highlight exam traps'],
  },
  {
    id: 'qa',
    label: 'Academic Q&A',
    placeholder: 'e.g., Why does increasing temperature generally speed up chemical reaction rates?',
    cta: 'Answer Question',
    sample: 'Why does increasing temperature generally speed up chemical reaction rates according to collision theory?',
    followUps: ['Show the underlying equation', 'Give a real-world counterexample', 'Simplify for quick review'],
  },
  {
    id: 'practice',
    label: 'Practice Questions',
    placeholder: 'e.g., Organic chemistry functional groups, or Macroeconomics fiscal policy',
    cta: 'Create Practice Quiz',
    sample: 'Macroeconomics fiscal policy vs monetary policy',
    followUps: [],
  },
];

const LEVELS = ['Middle School', 'High School', 'Undergraduate', 'Graduate / Professional'];

interface StudyViewProps {
  settings: UserSettings;
  onLogActivity: (action: string, preview: string) => void;
  onUsageChanged: () => void;
}

export function StudyView({ settings, onLogActivity, onUsageChanged }: StudyViewProps) {
  const [mode, setMode] = useState<StudyMode>('explain');
  const [topic, setTopic] = useState('');
  const [level, setLevel] = useState(settings.studyDefaultLevel);
  const [context, setContext] = useState('');
  const [questionCount, setQuestionCount] = useState(settings.studyDefaultQuestionCount);

  const [markdownOutput, setMarkdownOutput] = useState('');
  const [meta, setMeta] = useState<ResponseMeta | null>(null);
  const [quizTitle, setQuizTitle] = useState('');
  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<{
    message: string;
    hint?: string;
    retryAfterSec?: number;
    retryFollowUp?: string;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const currentMode = STUDY_MODES.find((m) => m.id === mode)!;

  useEffect(() => {
    setLevel(settings.studyDefaultLevel);
    setQuestionCount(settings.studyDefaultQuestionCount);
  }, [settings.studyDefaultLevel, settings.studyDefaultQuestionCount]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const answeredCount = Object.keys(selectedAnswers).length;
  const correctCount = questions.reduce(
    (sum, q, idx) => sum + (selectedAnswers[idx] === q.correctIndex ? 1 : 0),
    0
  );

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsLoading(false);
  };

  const handleRun = async (followUpInstruction?: string) => {
    if (!topic.trim() || isLoading) return;
    const previousAnswer = followUpInstruction ? markdownOutput : undefined;
    setError(null);
    setMeta(null);
    setIsLoading(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      if (mode === 'practice') {
        setQuestions([]);
        setSelectedAnswers({});
        setQuizTitle('');
        const data = await aiService.studyPractice(
          {
            topic,
            level,
            context,
            questionCount,
            model: settings.selectedModel,
          },
          controller.signal
        );
        setQuizTitle(data.topicTitle || topic.trim());
        setQuestions(Array.isArray(data.questions) ? data.questions : []);
        if (data.meta) setMeta(data.meta);
        onLogActivity('Practice quiz', topic.trim());
        onUsageChanged();
      } else {
        setMarkdownOutput('');
        const result = await aiService.studyStream(
          {
            mode,
            topic,
            level,
            context,
            model: settings.selectedModel,
            previousOutput: previousAnswer,
            followUp: followUpInstruction,
          },
          {
            signal: controller.signal,
            onChunk: (chunk) => setMarkdownOutput((prev) => prev + chunk),
            onMeta: (m) => setMeta(m),
          }
        );
        if (result.text.trim()) {
          onLogActivity(
            followUpInstruction ? `${currentMode.label} (follow-up)` : currentMode.label,
            followUpInstruction || topic.trim()
          );
          onUsageChanged();
        }
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        if (previousAnswer) {
          setMarkdownOutput(previousAnswer);
        }
        const apiErr = err instanceof ApiError ? err : null;
        setError({
          message: apiErr?.message || 'Unable to generate study material.',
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
        <h1 className="font-display text-2xl font-semibold text-white">Study Assistant</h1>
        <p className="mt-1 text-sm text-slate-400">
          Master difficult topics with structured explanations, concise notes, academic Q&A, contextual follow-ups, and interactive quizzes.
        </p>
      </div>

      {/* Mode Tabs */}
      <div className="mb-5 flex gap-1.5 overflow-x-auto rounded-xl border border-slate-800/90 bg-[#0B1222] p-1.5">
        {STUDY_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => {
              setMode(m.id);
              setError(null);
            }}
            className={`min-h-[44px] flex-1 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors sm:min-h-[40px] sm:text-sm whitespace-nowrap shrink-0 ${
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
        {/* Controls */}
        <div className="space-y-4 rounded-xl border border-slate-800/90 bg-[#0D1426] p-4 sm:p-5 lg:col-span-4">
          <div>
            <label htmlFor="study-topic" className="block text-sm font-medium text-slate-200">
              {mode === 'qa' ? 'Your academic question' : 'Topic or concept'}
            </label>
            <textarea
              id="study-topic"
              rows={4}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder={currentMode.placeholder}
              className="mt-2 w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3.5 py-3 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none focus:ring-1 focus:ring-violet-500"
            />
          </div>

          <div>
            <label htmlFor="study-level" className="block text-xs font-medium text-slate-400">
              Academic level
            </label>
            <select
              id="study-level"
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-2 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
            >
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>

          {mode === 'practice' && (
            <div>
              <label htmlFor="study-count" className="block text-xs font-medium text-slate-400">
                Number of questions ({questionCount})
              </label>
              <input
                id="study-count"
                type="range"
                min={3}
                max={8}
                value={questionCount}
                onChange={(e) => setQuestionCount(Number(e.target.value))}
                className="mt-2 w-full accent-violet-500"
              />
              <div className="mt-1 flex justify-between font-mono text-[11px] text-slate-500 tabular-nums">
                <span>3</span>
                <span>5</span>
                <span>8</span>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="study-context" className="block text-xs font-medium text-slate-400">
              Syllabus focus or textbook notes (optional)
            </label>
            <textarea
              id="study-context"
              rows={3}
              value={context}
              onChange={(e) => setContext(e.target.value)}
              placeholder="Paste key terms, chapter scope, or exam emphasis..."
              className="mt-1.5 w-full rounded-lg border border-slate-800 bg-[#080D1A] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
            />
          </div>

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
              disabled={!topic.trim()}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            >
              <span>{currentMode.cta}</span>
            </button>
          )}
        </div>

        {/* Output Panel */}
        {mode === 'practice' ? (
          <div className="flex min-h-[440px] flex-col rounded-xl border border-slate-800/90 bg-[#0D1426] lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-4 py-3 sm:px-5">
              <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-400">
                <span className="font-medium text-slate-200">{quizTitle || 'Practice Quiz'}</span>
                {questions.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Score {correctCount}/{questions.length} ({answeredCount} answered)
                    </span>
                  </>
                )}
                {meta?.model && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-slate-500">{meta.model}</span>
                  </>
                )}
              </div>

              {questions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedAnswers({})}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-800 px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset Answers</span>
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5">
              {isLoading ? (
                <AiResponseSkeleton label={`Building ${questionCount} ${level.toLowerCase()} practice questions...`} />
              ) : questions.length > 0 ? (
                <div className="space-y-5">
                  {questions.map((q, qIdx) => {
                    const chosen = selectedAnswers[qIdx];
                    const hasAnswered = chosen !== undefined;
                    return (
                      <div
                        key={qIdx}
                        className="rounded-xl border border-slate-800/90 bg-[#080D1A] p-4 sm:p-5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-sm font-medium leading-relaxed text-white">
                            <span className="mr-2 font-mono text-violet-400 tabular-nums">
                              0{qIdx + 1}.
                            </span>
                            {q.question}
                          </p>
                          <span className="shrink-0 font-mono text-[11px] text-slate-500">
                            {q.difficulty}
                          </span>
                        </div>

                        <div className="mt-3.5 space-y-2">
                          {q.options.map((opt, optIdx) => {
                            const isChosen = chosen === optIdx;
                            const isRight = optIdx === q.correctIndex;
                            let stateClasses =
                              'border-slate-800 bg-[#0D1426] text-slate-200 hover:border-slate-700';

                            if (hasAnswered) {
                              if (isRight) {
                                stateClasses =
                                  'border-emerald-500/50 bg-emerald-950/35 text-emerald-100';
                              } else if (isChosen) {
                                stateClasses =
                                  'border-rose-500/50 bg-rose-950/35 text-rose-100';
                              } else {
                                stateClasses = 'border-slate-800/60 bg-[#0D1426]/60 text-slate-500';
                              }
                            }

                            return (
                              <button
                                key={optIdx}
                                type="button"
                                disabled={hasAnswered}
                                onClick={() =>
                                  setSelectedAnswers((prev) => ({ ...prev, [qIdx]: optIdx }))
                                }
                                className={`flex min-h-[44px] w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors ${stateClasses}`}
                              >
                                <span>
                                  <span className="mr-2 font-mono text-xs opacity-70">
                                    {String.fromCharCode(65 + optIdx)}.
                                  </span>
                                  {opt}
                                </span>
                                {hasAnswered && isRight && (
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                                )}
                                {hasAnswered && isChosen && !isRight && (
                                  <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {hasAnswered && (
                          <p className="mt-3 border-t border-slate-800/80 pt-3 text-xs leading-relaxed text-slate-300">
                            <span className="font-medium text-white">Explanation: </span>
                            {q.explanation}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex h-full min-h-[260px] flex-col items-center justify-center text-center px-4">
                  <p className="text-sm font-medium text-slate-200">Interactive practice quiz</p>
                  <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-slate-500">
                    Enter a topic on the left to generate graded multiple-choice questions with step-by-step answer explanations.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTopic(currentMode.sample)}
                    className="mt-5 inline-flex min-h-[38px] items-center rounded-lg border border-slate-800 bg-[#080D1A] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-violet-500/45 hover:text-white"
                  >
                    Load sample quiz topic
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <AiResponsePanel
            title={currentMode.label}
            content={markdownOutput}
            isLoading={isLoading}
            loadingLabel={`Preparing ${level.toLowerCase()} ${currentMode.label.toLowerCase()}...`}
            emptyTitle="Structured study output"
            emptyDescription="Enter any concept, syllabus section, or academic question to generate clear study guides and ask follow-up questions."
            emptyStarters={[
              {
                label: `Load ${currentMode.label.toLowerCase()} example`,
                onSelect: () => setTopic(currentMode.sample),
              },
            ]}
            meta={meta}
            extraHeaderMeta={level}
            downloadFilename={`prompt1-study-${mode}.md`}
            onRegenerate={() => void handleRun()}
            onFollowUp={(instruction) => void handleRun(instruction)}
            followUpPlaceholder="Ask a follow-up question about this explanation..."
            followUpSuggestions={currentMode.followUps}
            className="lg:col-span-8"
          />
        )}
      </div>
    </div>
  );
}
