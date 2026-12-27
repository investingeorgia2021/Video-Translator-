import { Check, CheckCircle2, Clock, Crown, LogIn, Send } from 'lucide-react';
import { useState } from 'react';
import { formatUserFacingError } from '../firebase';
import { getUiText } from '../i18n/translations';
import {
  PLAN_CATALOG,
  type PlanUpgradeRequestRecord,
  type PlatformConfigRecord,
  type UiLanguageCode,
  type UserPlan,
  type UserProfileRecord,
} from '../shared/dubsync';

interface BillingViewProps {
  userProfile: UserProfileRecord | null;
  platformConfig: PlatformConfigRecord;
  planRequests: PlanUpgradeRequestRecord[];
  uiLang: UiLanguageCode;
  onSignIn: () => Promise<void>;
  onSubmitPlanRequest: (requestedPlan: 'pro' | 'agency', note: string) => Promise<void>;
}

const LOCALIZED_PLAN_DETAILS: Record<
  UiLanguageCode,
  Record<
    UserPlan,
    {
      audience: string;
      cadence: string;
      maxSavedProjects: string;
      features: string[];
    }
  >
> = {
  ka: {
    free: {
      audience: 'ინდივიდუალური შემქმნელებისთვის',
      cadence: 'მუდმივად უფასო',
      maxSavedProjects: '10 პროექტი',
      features: [
        '100% უფასო JSON + Edge Neural TTS',
        '2 დიქტორის არხი და ლოკალური საცავი',
        'უდანაკარგო MP4 + MP3 + WAV + SRT ექსპორტი',
      ],
    },
    pro: {
      audience: 'YouTube არხებისა და სტუდიებისთვის',
      cadence: 'თვეში',
      maxSavedProjects: '200 პროექტი',
      features: [
        '6 მრავალხმიანი პერსონაჟის არხი + 10 ენა',
        'ღრუბლოვანი Firestore სინქრონიზაცია და არქივი',
        'YouTube არხების ბიბლიოთეკა და პრიორიტეტული რენდერი',
      ],
    },
    agency: {
      audience: 'მედია სააგენტოებისა და გუნდებისთვის',
      cadence: 'თვეში',
      maxSavedProjects: 'ულიმიტო',
      features: [
        'ულიმიტო პროექტების არქივი და არხების ბიბლიოთეკა',
        'უმაღლესი თვიური კვოტა და სერვერული AI Demucs',
        'VIP მხარდაჭერა და პერსონალური კონფიგურაცია',
      ],
    },
  },
  en: {
    free: {
      audience: 'For solo creators getting started',
      cadence: 'forever free',
      maxSavedProjects: '10 projects',
      features: [
        '100% Free JSON + Edge Neural TTS',
        '2 speaker channels & local browser storage',
        'Lossless MP4 + MP3 + WAV + SRT master exports',
      ],
    },
    pro: {
      audience: 'For YouTube channels & active studios',
      cadence: 'per month',
      maxSavedProjects: '200 projects',
      features: [
        '6 multi-speaker character channels + 10 languages',
        'Cloud Firestore sync & project archive',
        'YouTube channel library & priority rendering',
      ],
    },
    agency: {
      audience: 'For media agencies & production teams',
      cadence: 'per month',
      maxSavedProjects: 'Unlimited',
      features: [
        'Unlimited project archive & saved channels',
        'Maximum monthly quota & server AI Demucs',
        'VIP support & custom studio configuration',
      ],
    },
  },
  ru: {
    free: {
      audience: 'Для начинающих авторов',
      cadence: 'всегда бесплатно',
      maxSavedProjects: '10 проектов',
      features: [
        '100% бесплатный JSON + Edge Neural TTS',
        '2 канала дикторов и локальное хранилище',
        'Экспорт MP4 + MP3 + WAV + SRT без потерь',
      ],
    },
    pro: {
      audience: 'Для YouTube-каналов и студий',
      cadence: 'в месяц',
      maxSavedProjects: '200 проектов',
      features: [
        '6 каналов персонажей + 10 языков озвучки',
        'Облачная синхронизация Firestore и архив',
        'Импорт YouTube каналов и приоритетный рендер',
      ],
    },
    agency: {
      audience: 'Для медиа-агентств и команд',
      cadence: 'в месяц',
      maxSavedProjects: 'Без лимита',
      features: [
        'Безлимитный архив проектов и библиотека каналов',
        'Максимальная квота и серверный AI Demucs',
        'VIP поддержка и персональная настройка',
      ],
    },
  },
};

export function BillingView({
  userProfile,
  platformConfig,
  planRequests,
  uiLang,
  onSignIn,
  onSubmitPlanRequest,
}: BillingViewProps) {
  const t = getUiText(uiLang);
  const [selectedRequestPlan, setSelectedRequestPlan] = useState<'pro' | 'agency' | null>(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const reqStatusLabels: Record<'pending' | 'approved' | 'rejected', string> = {
    pending: t.billing.statusPending,
    approved: t.billing.statusApproved,
    rejected: t.billing.statusRejected,
  };

  const currentPlan: UserPlan = userProfile?.plan || 'free';

  const getTierMinutes = (id: UserPlan): number => {
    if (id === 'pro') return platformConfig.proMonthlyMinutes;
    if (id === 'agency') return platformConfig.agencyMonthlyMinutes;
    return platformConfig.freeMonthlyMinutes;
  };

  const currentLimit = getTierMinutes(currentPlan);
  const usedMinutes = userProfile?.monthlyMinutesUsed || 0;
  const usedPct = Math.min(100, Math.round((usedMinutes / Math.max(1, currentLimit)) * 100));

  const handleRequestSubmit = async () => {
    if (!selectedRequestPlan) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await onSubmitPlanRequest(selectedRequestPlan, note);
      setNote('');
      setSelectedRequestPlan(null);
      setFeedback(t.billing.reqSent);
    } catch (err) {
      setFeedback(formatUserFacingError(err, uiLang));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Current Plan & Quota Summary */}
      <section className="studio-panel rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              {t.billing.title}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {t.billing.subtitle}
            </p>
          </div>

          {!userProfile && (
            <button
              type="button"
              onClick={() => void onSignIn()}
              className="btn-vip-gold inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer shrink-0"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>{t.billing.signInSync}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 border-t border-slate-900/10 dark:border-white/[0.07] pt-4 sm:grid-cols-3">
          <div>
            <div className="text-xs text-slate-600 dark:text-slate-400">
              {t.billing.activePlan}
            </div>
            <div className="mt-1 flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
              <Crown className="h-4 w-4 shrink-0" />
              <span>{t.plans[currentPlan]}</span>
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-600 dark:text-slate-400">
              {t.billing.usedMinutes}
            </div>
            <div className="mt-1 font-mono text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {usedMinutes.toFixed(1)} / {currentLimit} {t.common.minutes}
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/[0.06]">
              <div
                className="h-full bg-gradient-to-r from-[#c49334] to-[#f0ce82]"
                style={{ width: `${Math.max(2, usedPct)}%` }}
              />
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-600 dark:text-slate-400">
              {t.billing.renderedVideos}
            </div>
            <div className="mt-1 font-mono text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {userProfile?.monthlyRendersCount || 0} {t.common.videos}
            </div>
          </div>
        </div>
      </section>

      {feedback && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">
          {feedback}
        </div>
      )}

      {/* 3-Tier Commercial Pricing Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {PLAN_CATALOG.map((tier) => {
          const isCurrent = currentPlan === tier.id;
          const tierMinutes = getTierMinutes(tier.id);
          const localized = LOCALIZED_PLAN_DETAILS[uiLang][tier.id];
          return (
            <section
              key={tier.id}
              className={`flex flex-col justify-between rounded-2xl p-5 sm:p-6 ${
                tier.id === 'pro' ? 'studio-panel-gold' : 'studio-panel'
              }`}
            >
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                      {t.plans[tier.id]}
                    </h3>
                    {isCurrent && (
                      <span className="font-mono text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        {t.common.active}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    {localized.audience}
                  </p>
                </div>

                <div className="flex items-baseline gap-1.5 border-y border-slate-900/10 dark:border-white/[0.07] py-4">
                  <span className="font-mono text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 tabular-nums">
                    {tier.priceGel}
                  </span>
                  <span className="text-xs text-slate-600 dark:text-slate-400">
                    / {localized.cadence}
                  </span>
                </div>

                {/* Concrete Limits */}
                <div className="space-y-1.5 font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                  <div className="flex justify-between gap-2">
                    <span className="min-w-0 text-slate-600 dark:text-slate-400">
                      {t.billing.monthlyQuota}
                    </span>
                    <span className="shrink-0 text-right">
                      {tierMinutes} {t.common.minutes}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="min-w-0 text-slate-600 dark:text-slate-400">
                      {t.billing.speakerChannels}
                    </span>
                    <span className="shrink-0 text-right">
                      {tier.maxChannels} {t.common.channels}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="min-w-0 text-slate-600 dark:text-slate-400">
                      {t.billing.projectsArchive}
                    </span>
                    <span className="shrink-0 text-right">{localized.maxSavedProjects}</span>
                  </div>
                </div>

                <ul className="space-y-2 border-t border-slate-900/10 dark:border-white/[0.07] pt-4 text-xs text-slate-700 dark:text-slate-300">
                  {localized.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-900 dark:text-slate-100" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 pt-2">
                {isCurrent ? (
                  <button
                    type="button"
                    disabled
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-center text-xs font-medium leading-snug text-emerald-800 dark:text-emerald-300 cursor-default"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span>{t.billing.currentPlanBtn}</span>
                  </button>
                ) : tier.id === 'free' ? (
                  <button
                    type="button"
                    disabled
                    className="flex w-full items-center justify-center rounded-xl border border-slate-900/10 dark:border-white/[0.07] bg-white dark:bg-[#080b12] px-3 py-2.5 text-center text-xs font-medium leading-snug text-slate-500 cursor-default"
                  >
                    {t.billing.basePlanBtn}
                  </button>
                ) : !userProfile ? (
                  <button
                    type="button"
                    onClick={() => void onSignIn()}
                    className="btn-vip-gold flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-center text-xs font-semibold leading-snug cursor-pointer"
                  >
                    <span>{t.billing.signInActivate}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSelectedRequestPlan(tier.id === 'agency' ? 'agency' : 'pro')}
                    className={`flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-center text-xs font-semibold leading-snug transition-all cursor-pointer ${
                      tier.id === 'pro'
                        ? 'btn-vip-gold'
                        : 'border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 text-slate-900 dark:text-slate-100 hover:bg-[#d4a853]/12'
                    }`}
                  >
                    <span>
                      {t.plans[tier.id]}
                      {t.billing.requestUpgradeSuffix}
                    </span>
                  </button>
                )}
              </div>
            </section>
          );
        })}
      </div>

      {/* Upgrade Request Drawer / Card */}
      {selectedRequestPlan && userProfile && (
        <section className="studio-panel-gold rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                {t.billing.reqDrawerTitle}{' '}
                {selectedRequestPlan === 'pro' ? t.plans.pro : t.plans.agency}
              </h3>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                {t.billing.reqDrawerDesc}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedRequestPlan(null)}
              className="text-xs text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white cursor-pointer"
            >
              {t.common.cancel}
            </button>
          </div>

          <textarea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={400}
            placeholder={t.billing.reqNotePlaceholder}
            className="studio-inset w-full rounded-xl p-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
          />

          <div className="flex justify-end">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleRequestSubmit()}
              className="btn-vip-gold inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{submitting ? t.billing.sendingReqBtn : t.billing.sendReqBtn}</span>
            </button>
          </div>
        </section>
      )}

      {/* User's Plan Requests History */}
      {userProfile && planRequests.length > 0 && (
        <section className="studio-panel overflow-hidden rounded-2xl">
          <div className="border-b border-slate-900/10 dark:border-white/[0.07] px-5 py-4 sm:px-6">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.billing.historyTitle}
            </h3>
          </div>
          <div className="divide-y divide-slate-900/[0.07] dark:divide-white/[0.06]">
            {planRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-6 text-xs"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="font-medium text-slate-800 dark:text-slate-200">
                    {req.currentPlan.toUpperCase()} → {req.requestedPlan.toUpperCase()}
                  </div>
                  {req.note && (
                    <div className="text-slate-600 dark:text-slate-400 break-words">{req.note}</div>
                  )}
                </div>
                <div className="flex items-center gap-2 font-mono shrink-0">
                  <Clock className="h-3.5 w-3.5 text-slate-500" />
                  <span
                    className={
                      req.status === 'approved'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : req.status === 'rejected'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-900 dark:text-slate-100'
                    }
                  >
                    {reqStatusLabels[req.status]}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
