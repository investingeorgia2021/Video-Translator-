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
      className="rounded-2xl border border-[#b0822a]/45 dark:border-[#d4a853]/45 bg-white/95 dark:bg-[#0d121d]/95 p-4 sm:p-5 shadow-lg backdrop-blur-md transition-colors"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#b0822a]/35 dark:border-[#d4a853]/35 bg-[#d4a853]/12 text-[#8a5d10] dark:text-[#f4d794]">
            <ShieldAlert className="h-4.5 w-4.5" />
          </div>

          <div className="min-w-0 space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50 leading-snug">
              {t.title}
            </h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 max-w-3xl">
              {t.description}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label={t.dismissLabel}
          title={t.dismissLabel}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-900/5 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2.5 sm:pl-12">
        <button
          type="button"
          disabled={verifying}
          onClick={() => void onVerifyAndRetry()}
          className="btn-vip-gold inline-flex min-h-[40px] w-full sm:w-auto max-w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-center text-xs font-semibold whitespace-normal sm:whitespace-nowrap disabled:opacity-55 cursor-pointer"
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
          className="inline-flex min-h-[40px] w-full sm:w-auto max-w-full items-center justify-center gap-2 rounded-xl border border-[#b0822a]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/10 px-4 py-2 text-center text-xs font-semibold text-[#7c5310] dark:text-[#f4d794] hover:bg-[#d4a853]/20 transition-colors whitespace-normal sm:whitespace-nowrap"
        >
          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
          <span>{t.openFullTabBtn}</span>
        </a>

        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex min-h-[40px] w-full sm:w-auto max-w-full items-center justify-center gap-1.5 rounded-xl border border-slate-900/12 dark:border-white/12 bg-slate-100/80 dark:bg-white/[0.04] px-3.5 py-2 text-center text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-white/[0.09] transition-colors whitespace-normal sm:whitespace-nowrap cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5 shrink-0" />
          <span>{t.reloadBtn}</span>
        </button>
      </div>
    </section>
  );
}
