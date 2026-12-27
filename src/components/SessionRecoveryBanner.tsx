import { ExternalLink, Loader2, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { getUiText } from '../i18n/translations';
import type { UiLanguageCode } from '../shared/dubsync';

interface SessionRecoveryBannerProps {
  uiLang: UiLanguageCode;
  verifying: boolean;
  hasPendingRetry: boolean;
  onVerifyAndRetry: () => Promise<void> | void;
  onDismiss: () => void;
}

export function SessionRecoveryBanner({
  uiLang,
  verifying,
  hasPendingRetry,
  onVerifyAndRetry,
  onDismiss,
}: SessionRecoveryBannerProps) {
  const t = getUiText(uiLang).sessionBanner;
  const fullTabHref =
    typeof window !== 'undefined' && window.location?.href ? window.location.href : '/';

  return (
    <section
      role="alert"
      aria-live="polite"
      className="rounded-xl border border-[#b8862d]/40 dark:border-[#d4a853]/35 studio-panel p-4 sm:p-5 transition-colors"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-slate-100 dark:bg-[#0d1118] text-slate-900 dark:text-slate-100">
            <ShieldAlert className="h-4 w-4" />
          </div>

          <div className="min-w-0 space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50 leading-snug">
              {t.title}
            </h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400 max-w-3xl">
              {t.description}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label={t.dismissLabel}
          title={t.dismissLabel}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-50 transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 sm:pl-11">
        <button
          type="button"
          disabled={verifying}
          onClick={() => void onVerifyAndRetry()}
          className="btn-vip-gold inline-flex h-9 w-full sm:w-auto items-center justify-center gap-2 rounded-lg px-4 text-xs font-semibold whitespace-nowrap disabled:opacity-55 cursor-pointer"
        >
          {verifying ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>
            {verifying
              ? t.verifyingBtn
              : hasPendingRetry
                ? t.verifyRetryBtn
                : t.verifyOnlyBtn}
          </span>
        </button>

        <a
          href={fullTabHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-9 w-full sm:w-auto items-center justify-center gap-2 rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-[#f8f6f1] dark:bg-[#080b12] px-4 text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
        >
          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
          <span>{t.openFullTabBtn}</span>
        </a>

        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex h-9 w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg border border-slate-900/10 dark:border-white/[0.08] px-3.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5 shrink-0" />
          <span>{t.reloadBtn}</span>
        </button>
      </div>
    </section>
  );
}
