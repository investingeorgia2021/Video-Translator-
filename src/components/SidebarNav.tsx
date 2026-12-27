import {
  AudioWaveform,
  Cloud,
  Crown,
  Film,
  FolderKanban,
  HardDrive,
  Headphones,
  Loader2,
  LogIn,
  LogOut,
  Mic,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sun,
  Tv,
  X,
} from 'lucide-react';
import { UI_LANGUAGE_OPTIONS, getUiText } from '../i18n/translations';
import {
  PLAN_CATALOG,
  type PlatformConfigRecord,
  type StorageMode,
  type ThemeMode,
  type UiLanguageCode,
  type UserProfileRecord,
  type WorkspaceView,
} from '../shared/dubsync';

interface SidebarNavProps {
  activeView: WorkspaceView;
  onSelectView: (view: WorkspaceView) => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  uiLang: UiLanguageCode;
  onChangeUiLang: (lang: UiLanguageCode) => void;
  userProfile: UserProfileRecord | null;
  platformConfig?: PlatformConfigRecord;
  isAuthenticated: boolean;
  authEmail: string;
  authBusy: 'signing_in' | 'signing_out' | 'switching' | null;
  authReady: boolean;
  isAdmin: boolean;
  storageMode: StorageMode;
  onChangeStorageMode: (mode: StorageMode) => void;
  projectCount: number;
  savedChannelCount: number;
  customVoiceCount?: number;
  pendingRequestCount: number;
  onSignIn: () => Promise<void>;
  onSwitchAccount: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function SidebarNav({
  activeView,
  onSelectView,
  collapsed,
  onToggleCollapsed,
  mobileOpen,
  onCloseMobile,
  theme,
  onToggleTheme,
  uiLang,
  onChangeUiLang,
  userProfile,
  platformConfig,
  isAuthenticated,
  authEmail,
  authBusy,
  authReady,
  isAdmin,
  storageMode,
  onChangeStorageMode,
  projectCount,
  savedChannelCount,
  customVoiceCount = 0,
  pendingRequestCount,
  onSignIn,
  onSwitchAccount,
  onSignOut,
}: SidebarNavProps) {
  const t = getUiText(uiLang);

  // Compute user monthly quota for ElevenLabs bottom-left quota bar
  const currentPlan = userProfile?.plan || 'free';
  const planLimitMin = (() => {
    if (platformConfig) {
      if (currentPlan === 'agency') return platformConfig.agencyMonthlyMinutes || 3000;
      if (currentPlan === 'pro') return platformConfig.proMonthlyMinutes || 600;
      return platformConfig.freeMonthlyMinutes || 60;
    }
    const tier = PLAN_CATALOG.find((p) => p.id === currentPlan);
    return tier?.monthlyMinutesDefault || 60;
  })();
  const usedMin = Math.max(0, Number(userProfile?.monthlyMinutesUsed || 0));
  const quotaPct = Math.min(100, Math.round((usedMin / Math.max(1, planLimitMin)) * 100));

  // Primary ElevenLabs order: Text/JSON -> Audio first (default view)
  const navItems: Array<{
    id: WorkspaceView;
    label: string;
    icon: typeof Film;
    count?: number;
    adminOnly?: boolean;
  }> = [
    { id: 'audio_studio', label: t.nav.audioStudio, icon: Headphones },
    { id: 'studio', label: t.nav.videoStudio, icon: Film },
    { id: 'voices', label: t.nav.myVoices, icon: Mic, count: customVoiceCount },
    { id: 'projects', label: t.nav.projectsArchive, icon: FolderKanban, count: projectCount },
    { id: 'channels', label: t.nav.channelsImport, icon: Tv, count: savedChannelCount },
    { id: 'billing', label: t.nav.billingQuota, icon: Crown },
    {
      id: 'admin',
      label: t.nav.adminPanel,
      icon: ShieldCheck,
      count: pendingRequestCount > 0 ? pendingRequestCount : undefined,
      adminOnly: true,
    },
  ];

  const visibleItems = navItems.filter((item) => !item.adminOnly || isAdmin);

  const handleNavClick = (view: WorkspaceView) => {
    onSelectView(view);
    onCloseMobile();
  };

  const renderInner = (isMobileDrawer: boolean) => {
    const isCompact = !isMobileDrawer && collapsed;

    return (
      <div className="flex h-full flex-col bg-[#fcfbf8] dark:bg-[#080b12] border-r border-slate-900/10 dark:border-white/[0.08] transition-colors">
        {/* Brand Row */}
        <div
          className={`flex h-14 items-center border-b border-slate-900/10 dark:border-white/[0.08] px-3.5 ${
            isCompact ? 'justify-center' : 'justify-between gap-2'
          }`}
        >
          <button
            type="button"
            onClick={() => handleNavClick('audio_studio')}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-b from-[#e2ba64] to-[#c49334] text-[#0b0e15]">
              <AudioWaveform className="h-4 w-4" />
            </div>
            {!isCompact && (
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-50 leading-tight">
                  DubSync KA
                </div>
                <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                  {t.brandSub}
                </div>
              </div>
            )}
          </button>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label={t.nav.closeMenu}
              className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 hover:text-zinc-950 dark:hover:text-zinc-50 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          ) : (
            !isCompact && (
              <button
                type="button"
                onClick={onToggleCollapsed}
                title={t.nav.collapsePanel}
                className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 hover:text-zinc-950 dark:hover:text-zinc-50 transition-colors cursor-pointer"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            )
          )}
        </div>

        {/* Expand button when collapsed */}
        {isCompact && (
          <div className="flex justify-center border-b border-slate-900/10 dark:border-white/[0.07] py-2">
            <button
              type="button"
              onClick={onToggleCollapsed}
              title={t.nav.expandPanel}
              className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 hover:text-zinc-950 dark:hover:text-zinc-50 transition-colors cursor-pointer"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Primary Navigation */}
        <nav aria-label="Main navigation" className="flex-1 space-y-0.5 overflow-y-auto px-2.5 py-3">
          {!isCompact && (
            <div className="px-2.5 pb-1.5 text-[10px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              {uiLang === 'en' ? 'Studio' : uiLang === 'ru' ? 'Студия' : 'სტუდია'}
            </div>
          )}
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                title={isCompact ? item.label : undefined}
                aria-current={active ? 'page' : undefined}
                className={`flex w-full items-center rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
                  isCompact ? 'justify-center px-2 py-2.5' : 'justify-between gap-2.5 px-2.5 py-2'
                } ${
                  active
                    ? 'border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/15 dark:bg-[#d4a853]/12 text-[#855c12] dark:text-[#f4d794]'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-zinc-200/50 dark:hover:bg-zinc-900 hover:text-zinc-950 dark:hover:text-zinc-100'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  {!isCompact && <span className="truncate">{item.label}</span>}
                </span>
                {!isCompact && typeof item.count === 'number' && item.count > 0 && (
                  <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Controls: Theme + Language + Storage */}
        {!isCompact && (
          <div className="border-t border-slate-900/10 dark:border-white/[0.07] px-3 py-2.5 space-y-2.5">
            {/* Theme & UI Language Row */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleTheme}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#080b12] py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                {theme === 'dark' ? (
                  <Sun className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Moon className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>
                  {theme === 'dark'
                    ? uiLang === 'en'
                      ? 'Light'
                      : uiLang === 'ru'
                        ? 'Светлая'
                        : 'თეთრი'
                    : uiLang === 'en'
                      ? 'Dark'
                      : uiLang === 'ru'
                        ? 'Тёмная'
                        : 'მუქი'}
                </span>
              </button>
              <div className="inline-flex items-center rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#080b12] p-0.5">
                {UI_LANGUAGE_OPTIONS.map((opt) => (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => onChangeUiLang(opt.code)}
                    className={`rounded-md px-1.5 py-1 font-mono text-[10px] font-semibold uppercase transition-colors cursor-pointer ${
                      uiLang === opt.code
                        ? 'bg-gradient-to-b from-[#e2ba64] to-[#c49334] text-[#0b0e15]'
                        : 'text-slate-500 dark:text-slate-400 hover:text-zinc-950 dark:hover:text-zinc-100'
                    }`}
                  >
                    {opt.code}
                  </button>
                ))}
              </div>
            </div>

            {/* Compact Storage Mode Switch */}
            <div className="grid grid-cols-3 gap-0.5 rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-[#f0ece4] dark:bg-[#080b12] p-0.5">
              {(
                [
                  { id: 'cloud', label: t.header.storageShort.cloud, icon: Cloud, disabled: !isAuthenticated },
                  { id: 'local', label: t.header.storageShort.local, icon: HardDrive, disabled: false },
                  { id: 'session', label: t.header.storageShort.session, icon: Radio, disabled: false },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = storageMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={opt.disabled}
                    onClick={() => onChangeStorageMode(opt.id)}
                    title={opt.disabled ? t.header.storageCloudHint : opt.label}
                    className={`flex items-center justify-center gap-1 rounded-md py-1 text-[10px] font-medium transition-colors ${
                      opt.disabled
                        ? 'cursor-not-allowed text-zinc-400 dark:text-zinc-600'
                        : active
                          ? 'cursor-pointer bg-white dark:bg-[#d4a853]/18 text-[#7c5310] dark:text-[#f4d794] shadow-xs'
                          : 'cursor-pointer text-slate-500 dark:text-slate-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    <Icon className="h-3 w-3 shrink-0" />
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Bottom-Left Profile & Usage Quota Bar (ElevenLabs Signature) */}
        <div
          className={`border-t border-slate-900/10 dark:border-white/[0.08] p-3 ${
            isMobileDrawer ? 'pb-24' : ''
          }`}
        >
          {!isCompact && (
            <button
              type="button"
              onClick={() => handleNavClick('billing')}
              className="mb-3 w-full rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#0b101b] p-2.5 text-left hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {userProfile ? t.plans[userProfile.plan] : t.plans.free}
                </span>
                <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {usedMin.toFixed(1)} / {planLimitMin} წთ
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/85 dark:bg-white/[0.08]">
                <div
                  className={`h-full rounded-full transition-all ${
                    quotaPct >= 90 ? 'bg-rose-500' : 'bg-gradient-to-r from-[#c49334] to-[#f0ce82]'
                  }`}
                  style={{ width: `${Math.max(quotaPct > 0 ? 3 : 0, quotaPct)}%` }}
                />
              </div>
              <div className="mt-1 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                <span>
                  {uiLang === 'en'
                    ? 'Monthly quota'
                    : uiLang === 'ru'
                      ? 'Месячный лимит'
                      : 'თვის კვოტა'}
                </span>
                <span className="font-mono">{quotaPct}%</span>
              </div>
            </button>
          )}

          {!authReady ? (
            <div className="h-9 animate-pulse rounded-lg bg-zinc-200/70 dark:bg-zinc-800" />
          ) : isAuthenticated ? (
            isCompact ? (
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleTheme}
                  title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 hover:text-zinc-950 dark:hover:text-zinc-50 cursor-pointer"
                >
                  {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </button>
                {userProfile?.photoURL ? (
                  <img
                    src={userProfile.photoURL}
                    alt={userProfile.displayName}
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 shrink-0 rounded-full border border-zinc-200 dark:border-zinc-700 object-cover"
                  />
                ) : (
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-zinc-50 dark:bg-zinc-100 dark:text-zinc-950 font-mono text-xs font-semibold">
                    {(userProfile?.displayName || authEmail || 'D').slice(0, 1).toUpperCase()}
                  </div>
                )}
                <button
                  type="button"
                  disabled={Boolean(authBusy)}
                  onClick={() => void onSignOut()}
                  title={t.header.signOut}
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer disabled:opacity-50"
                >
                  {authBusy === 'signing_out' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <LogOut className="h-4 w-4" />
                  )}
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {userProfile?.photoURL ? (
                    <img
                      src={userProfile.photoURL}
                      alt={userProfile.displayName}
                      referrerPolicy="no-referrer"
                      className="h-8 w-8 shrink-0 rounded-full border border-zinc-200 dark:border-zinc-700 object-cover"
                    />
                  ) : (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#05070c] text-zinc-50 dark:bg-zinc-100 dark:text-zinc-950 font-mono text-xs font-semibold">
                      {(userProfile?.displayName || authEmail || 'D').slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-50">
                      {userProfile?.displayName || authEmail || t.header.guestUser}
                    </div>
                    <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                      {authEmail}
                      {isAdmin ? ` · ${t.header.adminBadge}` : ''}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={Boolean(authBusy)}
                    onClick={() => {
                      onCloseMobile();
                      void onSwitchAccount();
                    }}
                    className="flex h-8 items-center justify-center gap-1 rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#080b12] px-2 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                  >
                    {authBusy === 'switching' ? (
                      <Loader2 className="h-3 w-3 animate-spin shrink-0" />
                    ) : (
                      <RefreshCw className="h-3 w-3 shrink-0" />
                    )}
                    <span className="truncate">{t.header.switchAccount}</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(authBusy)}
                    onClick={() => {
                      onCloseMobile();
                      void onSignOut();
                    }}
                    className="flex h-8 items-center justify-center gap-1 rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#080b12] px-2 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:border-rose-500/40 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer disabled:opacity-50"
                  >
                    {authBusy === 'signing_out' ? (
                      <Loader2 className="h-3 w-3 animate-spin shrink-0" />
                    ) : (
                      <LogOut className="h-3 w-3 shrink-0" />
                    )}
                    <span className="truncate">{t.header.signOut}</span>
                  </button>
                </div>
              </div>
            )
          ) : (
            <button
              type="button"
              disabled={Boolean(authBusy)}
              onClick={() => {
                onCloseMobile();
                void onSignIn();
              }}
              title={`Google · ${t.header.signIn}`}
              className={`btn-vip-gold flex h-9 w-full items-center justify-center gap-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60 ${
                isCompact ? 'p-2' : 'px-3'
              }`}
            >
              {authBusy === 'signing_in' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
              ) : (
                <LogIn className="h-3.5 w-3.5 shrink-0" />
              )}
              {!isCompact && (
                <span>
                  {authBusy === 'signing_in' ? t.header.signingIn : `Google · ${t.header.signIn}`}
                </span>
              )}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <aside
        className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-all duration-200 ${
          collapsed ? 'w-[68px]' : 'w-[248px]'
        }`}
      >
        {renderInner(false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-[272px] max-w-[85vw] shadow-2xl">
            {renderInner(true)}
          </aside>
        </div>
      )}
    </>
  );
}
