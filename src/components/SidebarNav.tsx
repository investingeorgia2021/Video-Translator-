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
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  RefreshCw,
  ShieldCheck,
  Tv,
  X,
} from 'lucide-react';
import { getUiText } from '../i18n/translations';
import type {
  StorageMode,
  UiLanguageCode,
  UserProfileRecord,
  WorkspaceView,
} from '../shared/dubsync';

interface SidebarNavProps {
  activeView: WorkspaceView;
  onSelectView: (view: WorkspaceView) => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  uiLang: UiLanguageCode;
  userProfile: UserProfileRecord | null;
  isAuthenticated: boolean;
  authEmail: string;
  authBusy: 'signing_in' | 'signing_out' | 'switching' | null;
  authReady: boolean;
  isAdmin: boolean;
  storageMode: StorageMode;
  onChangeStorageMode: (mode: StorageMode) => void;
  projectCount: number;
  savedChannelCount: number;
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
  uiLang,
  userProfile,
  isAuthenticated,
  authEmail,
  authBusy,
  authReady,
  isAdmin,
  storageMode,
  onChangeStorageMode,
  projectCount,
  savedChannelCount,
  pendingRequestCount,
  onSignIn,
  onSwitchAccount,
  onSignOut,
}: SidebarNavProps) {
  const t = getUiText(uiLang);

  const navItems: Array<{
    id: WorkspaceView;
    label: string;
    icon: typeof Film;
    count?: number;
    adminOnly?: boolean;
  }> = [
    { id: 'studio', label: t.nav.videoStudio, icon: Film },
    { id: 'audio_studio', label: t.nav.audioStudio, icon: Headphones },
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
      <div className="flex h-full flex-col bg-[#fcfbf8] dark:bg-[#080b12] border-r border-slate-900/10 dark:border-white/[0.07] transition-colors">
        {/* Brand Row */}
        <div
          className={`flex items-center border-b border-slate-900/10 dark:border-white/[0.07] px-3.5 py-4 ${
            isCompact ? 'justify-center' : 'justify-between gap-2'
          }`}
        >
          <button
            type="button"
            onClick={() => handleNavClick('studio')}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-gradient-to-b from-[#d4a853]/25 to-[#d4a853]/5 text-[#9a6f1d] dark:text-[#e8c474]">
              <AudioWaveform className="h-4.5 w-4.5" />
            </div>
            {!isCompact && (
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-50">
                  DubSync KA
                </div>
                <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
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
              className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-900/5 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          ) : (
            !isCompact && (
              <button
                type="button"
                onClick={onToggleCollapsed}
                title={t.nav.collapsePanel}
                className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-900/5 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            )
          )}
        </div>

        {/* Expand button when collapsed on desktop */}
        {isCompact && (
          <div className="flex justify-center border-b border-slate-900/10 dark:border-white/[0.06] py-2">
            <button
              type="button"
              onClick={onToggleCollapsed}
              title={t.nav.expandPanel}
              className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-900/5 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Primary Navigation */}
        <nav aria-label="Main navigation" className="flex-1 space-y-1 overflow-y-auto p-2.5">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                title={isCompact ? item.label : undefined}
                className={`flex w-full items-center rounded-xl text-sm font-medium transition-all cursor-pointer ${
                  isCompact ? 'justify-center px-2 py-2.5' : 'justify-between gap-2.5 px-3 py-2.5'
                } ${
                  active
                    ? 'border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/15 dark:bg-[#d4a853]/12 text-[#855c12] dark:text-[#f4d794]'
                    : 'border border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-900/5 dark:hover:bg-white/[0.04] hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  {!isCompact && <span className="truncate">{item.label}</span>}
                </span>
                {!isCompact && typeof item.count === 'number' && item.count > 0 && (
                  <span className="font-mono text-xs tabular-nums opacity-80">{item.count}</span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Storage Mode Selector */}
        {!isCompact && (
          <div className="border-t border-slate-900/10 dark:border-white/[0.06] p-3 space-y-2">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t.header.storageMode}
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-900/10 dark:border-white/[0.07] bg-slate-100/90 dark:bg-[#05070c] p-1">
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
                    className={`flex flex-col items-center justify-center gap-1 rounded-md py-1.5 text-[10px] font-medium transition-colors ${
                      opt.disabled
                        ? 'cursor-not-allowed text-slate-400 dark:text-slate-600'
                        : active
                          ? 'cursor-pointer bg-[#d4a853]/22 dark:bg-[#d4a853]/18 text-[#855c12] dark:text-[#f4d794]'
                          : 'cursor-pointer text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* User Account Footer (generous bottom padding in mobile drawer to stay clear of preview bottom tabs) */}
        <div
          className={`border-t border-slate-900/10 dark:border-white/[0.07] p-3 ${
            isMobileDrawer ? 'pb-24' : ''
          }`}
        >
          {!authReady ? (
            <div className="h-10 animate-pulse rounded-xl bg-slate-200/70 dark:bg-white/[0.04]" />
          ) : isAuthenticated ? (
            isCompact ? (
              <div className="flex flex-col items-center gap-2">
                {userProfile?.photoURL ? (
                  <img
                    src={userProfile.photoURL}
                    alt={userProfile.displayName}
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 shrink-0 rounded-lg border border-slate-900/10 dark:border-white/10 object-cover"
                  />
                ) : (
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#b8862d]/40 dark:border-[#d4a853]/30 bg-[#d4a853]/15 font-mono text-xs font-semibold text-[#855c12] dark:text-[#f4d794]">
                    {(userProfile?.displayName || authEmail || 'D').slice(0, 1).toUpperCase()}
                  </div>
                )}
                <button
                  type="button"
                  disabled={Boolean(authBusy)}
                  onClick={() => void onSwitchAccount()}
                  title={t.header.switchAccount}
                  className="rounded-lg p-1.5 text-[#9a6f1d] dark:text-[#e8c474] hover:bg-[#d4a853]/15 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {authBusy === 'switching' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="button"
                  disabled={Boolean(authBusy)}
                  onClick={() => void onSignOut()}
                  title={t.header.signOut}
                  className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-rose-500/10 hover:text-rose-500 dark:hover:text-rose-400 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {authBusy === 'signing_out' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <LogOut className="h-4 w-4" />
                  )}
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  {userProfile?.photoURL ? (
                    <img
                      src={userProfile.photoURL}
                      alt={userProfile.displayName}
                      referrerPolicy="no-referrer"
                      className="h-8 w-8 shrink-0 rounded-lg border border-slate-900/10 dark:border-white/10 object-cover"
                    />
                  ) : (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#b8862d]/40 dark:border-[#d4a853]/30 bg-[#d4a853]/15 font-mono text-xs font-semibold text-[#855c12] dark:text-[#f4d794]">
                      {(userProfile?.displayName || authEmail || 'D').slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                      {userProfile?.displayName || authEmail || t.header.guestUser}
                    </div>
                    {authEmail && (
                      <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                        {authEmail}
                      </div>
                    )}
                    <div className="truncate text-[11px] text-[#9a6f1d] dark:text-[#e8c474]">
                      {userProfile ? t.plans[userProfile.plan] : t.plans.free}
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
                    className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[#b8862d]/35 dark:border-[#d4a853]/35 bg-[#d4a853]/12 px-2 py-1.5 text-[11px] font-semibold text-[#855c12] dark:text-[#f4d794] hover:bg-[#d4a853]/22 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {authBusy === 'switching' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5 shrink-0" />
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
                    className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-2 py-1.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/18 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {authBusy === 'signing_out' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                    ) : (
                      <LogOut className="h-3.5 w-3.5 shrink-0" />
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
              className={`btn-vip-gold flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl text-xs font-semibold transition-all cursor-pointer disabled:opacity-60 ${
                isCompact ? 'p-2.5' : 'px-3 py-2.5'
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
      {/* Desktop Sticky Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-all duration-200 ${
          collapsed ? 'w-[68px]' : 'w-[252px]'
        }`}
      >
        {renderInner(false)}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/65 backdrop-blur-xs"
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
