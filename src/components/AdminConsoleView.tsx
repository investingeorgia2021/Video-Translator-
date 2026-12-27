import {
  Check,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatUserFacingError } from '../firebase';
import { getUiText } from '../i18n/translations';
import type {
  PlanUpgradeRequestRecord,
  PlatformConfigRecord,
  UiLanguageCode,
  UserPlan,
  UserProfileRecord,
  UserRole,
} from '../shared/dubsync';

interface AdminConsoleViewProps {
  users: UserProfileRecord[];
  planRequests: PlanUpgradeRequestRecord[];
  platformConfig: PlatformConfigRecord;
  loading: boolean;
  uiLang: UiLanguageCode;
  onRefresh: () => Promise<void>;
  onUpdateUser: (
    uid: string,
    patch: {
      role?: UserRole;
      plan?: UserPlan;
      monthlyRendersCount?: number;
      monthlyMinutesUsed?: number;
    },
  ) => Promise<void>;
  onResolveRequest: (
    req: PlanUpgradeRequestRecord,
    decision: 'approved' | 'rejected',
  ) => Promise<void>;
  onSavePlatformConfig: (cfg: Omit<PlatformConfigRecord, 'updatedAtMs'>) => Promise<void>;
}

export function AdminConsoleView({
  users,
  planRequests,
  platformConfig,
  loading,
  uiLang,
  onRefresh,
  onUpdateUser,
  onResolveRequest,
  onSavePlatformConfig,
}: AdminConsoleViewProps) {
  const t = getUiText(uiLang);
  const [search, setSearch] = useState('');
  const [planFilter, setPlanFilter] = useState<'all' | UserPlan>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cfgDraft, setCfgDraft] = useState({
    announcement: platformConfig.announcement,
    announcementActive: platformConfig.announcementActive,
    freeMonthlyMinutes: platformConfig.freeMonthlyMinutes,
    proMonthlyMinutes: platformConfig.proMonthlyMinutes,
    agencyMonthlyMinutes: platformConfig.agencyMonthlyMinutes,
    maintenanceNotice: platformConfig.maintenanceNotice,
  });
  const [cfgSaving, setCfgSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (planFilter !== 'all' && u.plan !== planFilter) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
      );
    });
  }, [users, search, planFilter]);

  const paidUsersCount = users.filter((u) => u.plan === 'pro' || u.plan === 'agency').length;
  const totalRenders = users.reduce((sum, u) => sum + u.monthlyRendersCount, 0);
  const pendingRequests = planRequests.filter((r) => r.status === 'pending');

  const handleUserPatch = async (
    uid: string,
    patch: {
      role?: UserRole;
      plan?: UserPlan;
      monthlyRendersCount?: number;
      monthlyMinutesUsed?: number;
    },
  ) => {
    setBusyId(uid);
    setStatusMessage(null);
    try {
      await onUpdateUser(uid, patch);
      setStatusMessage(t.admin.userUpdatedMsg);
    } catch (err) {
      setStatusMessage(formatUserFacingError(err, uiLang));
    } finally {
      setBusyId(null);
    }
  };

  const handleRequestAction = async (
    req: PlanUpgradeRequestRecord,
    decision: 'approved' | 'rejected',
  ) => {
    setBusyId(req.id);
    setStatusMessage(null);
    try {
      await onResolveRequest(req, decision);
      setStatusMessage(
        decision === 'approved' ? t.admin.reqApprovedMsg : t.admin.reqRejectedMsg,
      );
    } catch (err) {
      setStatusMessage(formatUserFacingError(err, uiLang));
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveConfig = async () => {
    setCfgSaving(true);
    setStatusMessage(null);
    try {
      await onSavePlatformConfig(cfgDraft);
      setStatusMessage(t.admin.configSavedMsg);
    } catch (err) {
      setStatusMessage(formatUserFacingError(err, uiLang));
    } finally {
      setCfgSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Real KPI Row */}
      <section className="studio-panel rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 text-slate-900 dark:text-slate-100">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                {t.admin.title}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {t.admin.subtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void onRefresh()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#080b12] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 hover:text-zinc-900 dark:hover:text-slate-900 dark:text-slate-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t.common.refresh}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-4 border-t border-slate-900/10 dark:border-white/[0.07] pt-4 lg:grid-cols-4">
          <div>
            <div className="text-xs text-slate-600 dark:text-slate-400">{t.admin.kpiUsers}</div>
            <div className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
              {users.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-600 dark:text-slate-400">{t.admin.kpiPaid}</div>
            <div className="mt-1 font-mono text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {paidUsersCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-600 dark:text-slate-400">{t.admin.kpiPending}</div>
            <div className="mt-1 font-mono text-xl font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
              {pendingRequests.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-600 dark:text-slate-400">{t.admin.kpiRenders}</div>
            <div className="mt-1 font-mono text-xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {totalRenders}
            </div>
          </div>
        </div>
      </section>

      {statusMessage && (
        <div className="rounded-xl border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 px-4 py-3 text-sm text-slate-900 dark:text-slate-100 break-words">
          {statusMessage}
        </div>
      )}

      {/* Pending Plan Upgrade Requests */}
      <section className="studio-panel overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-slate-900/10 dark:border-white/[0.07] px-5 py-4 sm:px-6">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.admin.requestsTitle} ({pendingRequests.length} {t.admin.activeUnit})
          </h3>
        </div>

        {planRequests.length === 0 ? (
          <div className="px-6 py-8 text-center text-xs text-slate-500">
            {t.admin.emptyRequests}
          </div>
        ) : (
          <div className="divide-y divide-slate-900/[0.07] dark:divide-white/[0.06]">
            {planRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {req.userName}
                    </span>
                    <span className="font-mono text-xs text-slate-600 dark:text-slate-400 break-all">
                      {req.userEmail}
                    </span>
                  </div>
                  <div className="font-mono text-xs text-slate-900 dark:text-slate-100">
                    {req.currentPlan.toUpperCase()} → {req.requestedPlan.toUpperCase()}
                    {req.note ? ` · ${req.note}` : ''}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 max-w-full sm:shrink-0">
                  {req.status === 'pending' ? (
                    <>
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => void handleRequestAction(req, 'approved')}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/25 cursor-pointer disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>{t.admin.approveBtn}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => void handleRequestAction(req, 'rejected')}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 cursor-pointer disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>{t.admin.rejectBtn}</span>
                      </button>
                    </>
                  ) : (
                    <span
                      className={`font-mono text-xs font-medium ${
                        req.status === 'approved'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {req.status === 'approved'
                        ? t.billing.statusApproved
                        : t.billing.statusRejected}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Users Directory Table */}
      <section className="studio-panel overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-900/10 dark:border-white/[0.07] px-5 py-4 sm:px-6">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.admin.usersTitle}
          </h3>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <div className="relative w-full sm:w-48">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.admin.searchPlaceholder}
                className="studio-inset w-full rounded-lg py-1.5 pl-8 pr-2.5 text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {(['all', 'free', 'pro', 'agency'] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setPlanFilter(tier)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                    planFilter === tier
                      ? 'border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 text-slate-900 dark:text-slate-100'
                      : 'border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#080b12] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tier === 'all' ? t.common.all : tier.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Mobile Stacked Cards View */}
        <div className="md:hidden divide-y divide-slate-900/[0.07] dark:divide-white/[0.06]">
          {filteredUsers.map((u) => (
            <div key={u.uid} className="p-4 space-y-3">
              <div className="min-w-0 space-y-0.5">
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100 break-words">
                  {u.displayName}
                </div>
                <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400 break-all">
                  {u.email}
                </div>
              </div>

              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5">
                <div className="min-w-0 space-y-1">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {t.admin.colPlan}
                  </div>
                  <select
                    value={u.plan}
                    disabled={busyId === u.uid}
                    onChange={(e) =>
                      void handleUserPatch(u.uid, { plan: e.target.value as UserPlan })
                    }
                    className="studio-inset w-full min-w-0 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
                  >
                    <option value="free">{t.plans.free}</option>
                    <option value="pro">{t.plans.pro}</option>
                    <option value="agency">{t.plans.agency}</option>
                  </select>
                </div>

                <div className="min-w-0 space-y-1">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {t.admin.colRole}
                  </div>
                  <select
                    value={u.role}
                    disabled={busyId === u.uid}
                    onChange={(e) =>
                      void handleUserPatch(u.uid, { role: e.target.value as UserRole })
                    }
                    className="studio-inset w-full min-w-0 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
                  >
                    <option value="user">{t.admin.roleUser}</option>
                    <option value="admin">{t.admin.roleAdmin}</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-900/[0.06] dark:border-white/[0.05]">
                <div className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {u.monthlyMinutesUsed.toFixed(1)} {t.common.minutes} · {u.monthlyRendersCount}
                </div>
                <button
                  type="button"
                  disabled={busyId === u.uid}
                  onClick={() =>
                    void handleUserPatch(u.uid, {
                      monthlyMinutesUsed: 0,
                      monthlyRendersCount: 0,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#080b12] px-2.5 py-1.5 text-[11px] text-slate-700 dark:text-slate-300 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 hover:text-zinc-900 dark:hover:text-slate-900 dark:text-slate-100 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3 shrink-0" />
                  <span>{t.admin.resetQuotaBtn}</span>
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop Table View */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-900/10 dark:border-white/[0.06] bg-slate-100/80 dark:bg-[#090d16] text-slate-600 dark:text-slate-400">
                <th className="px-5 py-3 font-medium">{t.admin.colUser}</th>
                <th className="px-4 py-3 font-medium">{t.admin.colPlan}</th>
                <th className="px-4 py-3 font-medium">{t.admin.colRole}</th>
                <th className="px-4 py-3 font-medium text-right">{t.admin.colUsage}</th>
                <th className="px-5 py-3 font-medium text-right">{t.admin.colAction}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-900/[0.07] dark:divide-white/[0.06]">
              {filteredUsers.map((u) => (
                <tr key={u.uid} className="hover:bg-slate-900/[0.025] dark:hover:bg-white/[0.02]">
                  <td className="px-5 py-3">
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      {u.displayName}
                    </div>
                    <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400 break-all">
                      {u.email}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={u.plan}
                      disabled={busyId === u.uid}
                      onChange={(e) =>
                        void handleUserPatch(u.uid, { plan: e.target.value as UserPlan })
                      }
                      className="studio-inset max-w-full rounded-lg px-2.5 py-1 text-xs text-slate-900 dark:text-slate-100 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
                    >
                      <option value="free">{t.plans.free}</option>
                      <option value="pro">{t.plans.pro}</option>
                      <option value="agency">{t.plans.agency}</option>
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={u.role}
                      disabled={busyId === u.uid}
                      onChange={(e) =>
                        void handleUserPatch(u.uid, { role: e.target.value as UserRole })
                      }
                      className="studio-inset max-w-full rounded-lg px-2.5 py-1 text-xs text-slate-900 dark:text-slate-100 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
                    >
                      <option value="user">{t.admin.roleUser}</option>
                      <option value="admin">{t.admin.roleAdmin}</option>
                    </select>
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {u.monthlyMinutesUsed.toFixed(1)} {t.common.minutes} · {u.monthlyRendersCount}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button
                      type="button"
                      disabled={busyId === u.uid}
                      onClick={() =>
                        void handleUserPatch(u.uid, {
                          monthlyMinutesUsed: 0,
                          monthlyRendersCount: 0,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#080b12] px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-300 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 hover:text-zinc-900 dark:hover:text-slate-900 dark:text-slate-100 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>{t.admin.resetQuotaBtn}</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Platform Config & Announcement Banner */}
      <section className="studio-panel rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.admin.configTitle}
          </h3>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            {t.admin.configSubtitle}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs text-slate-600 dark:text-slate-400">
              {t.admin.starterLimit}
            </label>
            <input
              type="number"
              min={1}
              max={10000}
              value={cfgDraft.freeMonthlyMinutes}
              onChange={(e) =>
                setCfgDraft((p) => ({ ...p, freeMonthlyMinutes: Number(e.target.value) || 60 }))
              }
              className="studio-inset w-full rounded-lg px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-600 dark:text-slate-400">
              {t.admin.proLimit}
            </label>
            <input
              type="number"
              min={1}
              max={100000}
              value={cfgDraft.proMonthlyMinutes}
              onChange={(e) =>
                setCfgDraft((p) => ({ ...p, proMonthlyMinutes: Number(e.target.value) || 600 }))
              }
              className="studio-inset w-full rounded-lg px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-600 dark:text-slate-400">
              {t.admin.agencyLimit}
            </label>
            <input
              type="number"
              min={1}
              max={1000000}
              value={cfgDraft.agencyMonthlyMinutes}
              onChange={(e) =>
                setCfgDraft((p) => ({
                  ...p,
                  agencyMonthlyMinutes: Number(e.target.value) || 3000,
                }))
              }
              className="studio-inset w-full rounded-lg px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="space-y-2">
          <label className="block text-xs text-slate-600 dark:text-slate-400">
            {t.admin.announcementLabel}
          </label>
          <input
            type="text"
            maxLength={280}
            value={cfgDraft.announcement}
            onChange={(e) => setCfgDraft((p) => ({ ...p, announcement: e.target.value }))}
            placeholder={t.admin.announcementPlaceholder}
            className="studio-inset w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
          />
          <label className="flex items-start gap-2 text-xs leading-snug text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={cfgDraft.announcementActive}
              onChange={(e) =>
                setCfgDraft((p) => ({ ...p, announcementActive: e.target.checked }))
              }
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-400 dark:border-slate-600 bg-white dark:bg-[#080b12] text-[#d4a853]"
            />
            <span className="min-w-0">{t.admin.announcementToggle}</span>
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={cfgSaving}
            onClick={() => void handleSaveConfig()}
            className="btn-vip-gold inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5 shrink-0" />
            <span>{cfgSaving ? t.common.saving : t.admin.saveConfigBtn}</span>
          </button>
        </div>
      </section>
    </div>
  );
}
