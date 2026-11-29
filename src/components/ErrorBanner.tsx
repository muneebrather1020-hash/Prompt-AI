import { useEffect, useState } from 'react';
import { AlertCircle, RotateCcw, X } from 'lucide-react';

interface ErrorBannerProps {
  message: string;
  hint?: string;
  retryAfterSec?: number;
  onRetry?: () => void;
  onDismiss?: () => void;
}

export function ErrorBanner({
  message,
  hint,
  retryAfterSec,
  onRetry,
  onDismiss,
}: ErrorBannerProps) {
  const [countdown, setCountdown] = useState<number>(retryAfterSec ?? 0);

  useEffect(() => {
    setCountdown(retryAfterSec ?? 0);
  }, [retryAfterSec, message]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setInterval(() => {
      setCountdown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [countdown > 0]);

  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-xl border border-rose-500/30 bg-rose-950/35 px-4 py-3.5 text-sm text-rose-100 sm:flex-row sm:items-start sm:justify-between"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
        <div className="space-y-1">
          <p className="font-medium text-rose-100">{message}</p>
          {hint && <p className="text-xs leading-relaxed text-rose-200/80">{hint}</p>}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            disabled={countdown > 0}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/15 px-3.5 py-1.5 text-xs font-medium text-rose-100 transition-colors hover:bg-rose-500/25 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 whitespace-nowrap shrink-0 tabular-nums"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{countdown > 0 ? `Retry in ${countdown}s` : 'Retry'}</span>
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss error"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-rose-200/80 transition-colors hover:bg-rose-500/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
