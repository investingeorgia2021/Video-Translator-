import {
  AudioWaveform,
  Check,
  ChevronDown,
  Cloud,
  Crown,
  ExternalLink,
  Film,
  FolderKanban,
  Globe,
  HardDrive,
  Headphones,
  Languages,
  Loader2,
  LogIn,
  LogOut,
  Moon,
  Plus,
  Radio,
  RefreshCw,
  Save,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { isInsideIframe } from '../firebase';
import {
  UI_LANGUAGE_OPTIONS,
  getTargetLangDisplayName,
  getUiText,
} from '../i18n/translations';
import {
  TARGET_LANGUAGES,
  type HealthResponse,
  type StorageMode,
  type TargetLanguageCode,
  type ThemeMode,
  type UiLanguageCode,
  type UserProfileRecord,
  type WorkspaceView,
} from '../shared/dubsync';

export interface ActiveProgressInfo {
  studio: 'studio' | 'audio_studio';
  status: 'queued' | 'processing' | 'rendering';
  progress: number;
}

interface HeaderProps {
  health: HealthResponse | null;
  activeView: WorkspaceView;
  onSelectView: (view: WorkspaceView) => void;
  storageMode: StorageMode;
  onChangeStorageMode: (mode: StorageMode) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  uiLang: UiLanguageCode;
  onChangeUiLang: (lang: UiLanguageCode) => void;
  targetLang: TargetLanguageCode;
  onChangeTargetLang: (lang: TargetLanguageCode) => void;
  canSaveProject: boolean;
  savingProject: boolean;
  onSaveProject: () => Promise<void>;
  onStartNewProject: () => void;
  activeProgress: ActiveProgressInfo | null;
  userProfile: UserProfileRecord | null;
  isAuthenticated: boolean;
  authEmail: string;
  authBusy: 'signing_in' | 'signing_out' | 'switching' | null;
  isAdmin: boolean;
  onSignIn: () => Promise<void>;
  onSwitchAccount: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onOpenMobileMenu: () => void;
}

export function Header({
  activeView,
  onSelectView,
  storageMode,
  onChangeStorageMode,
  theme,
  onToggleTheme,
  uiLang,
  onChangeUiLang,
  targetLang,
  onChangeTargetLang,
  canSaveProject,
  savingProject,
  onSaveProject,
  onStartNewProject,
  activeProgress,
  userProfile,
  isAuthenticated,
  authEmail,
  authBusy,
  isAdmin,
  onSignIn,
  onSwitchAccount,
  onSignOut,
  onOpenMobileMenu,
}: HeaderProps) {
  const [scrolled, setScrolled] = useState(false);
  const [openMenu, setOpenMenu] = useState<'lang' | 'account' | null>(null);
  const headerRef = useRef<HTMLElement>(null);

  const t = getUiText(uiLang);
  const inIframe = isInsideIframe();

  // Track window scroll to compact the VIP bar smoothly while keeping it 100% pinned
  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 12);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Close popovers on outside pointerdown or Escape (touch-safe on mobile Chrome)
  useEffect(() => {
    if (!openMenu) return;
    const handlePointer = (e: PointerEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('pointerdown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [openMenu]);

  const showSaveBtn =
    (activeView === 'studio' || activeView === 'audio_studio') &&
    canSaveProject &&
    storageMode !== 'session';

  const StorageIcon =
    storageMode === 'cloud' ? Cloud : storageMode === 'local' ? HardDrive : Radio;

  const activePct = activeProgress ? Math.max(3, Math.min(100, Math.round(activeProgress.progress))) : 0;

  return (
    <header
      ref={headerRef}
      className={`sticky top-0 z-40 w-full backdrop-blur-2xl transition-[padding,box-shadow,background-color,border-color] duration-200 ${
        scrolled ? 'vip-header-glass-scrolled' : 'vip-header-glass'
      }`}
    >
      {/* Champagne-gold specular top hairline */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-[#d4a853]/55 to-transparent"
      />

      <div
        className={`mx-auto flex max-w-[1440px] items-center justify-between gap-2 sm:gap-3 px-3 sm:px-6 lg:px-8 transition-[padding] duration-200 ${
          scrolled ? 'py-1.5 sm:py-2' : 'py-2 sm:py-3'
        }`}
      >
        {/* ZONE 1: Mobile Drawer Trigger + Brand / Contextual View Title */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label={t.nav.openMenu}
            className="group relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#b8862d]/35 dark:border-[#d4a853]/30 bg-gradient-to-b from-white via-[#faf7f0] to-[#efe9dc] dark:from-[#172033] dark:via-[#111827] dark:to-[#0a0e18] shadow-[inset_0_1px_0_rgba(255,255,255,0.7),0_4px_14px_-6px_rgba(184,134,45,0.35)] dark:shadow-[inset_0_1px_0_rgba(232,196,116,0.18),0_6px_18px_-6px_rgba(0,0,0,0.75)] hover:border-[#b8862d]/65 dark:hover:border-[#e8c474]/65 active:scale-95 lg:hidden cursor-pointer transition-all"
          >
            <span className="flex w-[18px] flex-col items-start gap-[4.5px]" aria-hidden="true">
              <span className="h-[2px] w-full rounded-full bg-slate-800 dark:bg-slate-100 transition-all duration-200 group-hover:w-[15px]" />
              <span className="h-[2px] w-[12px] rounded-full bg-gradient-to-r from-[#b8862d] to-[#e4be6a] dark:from-[#d4a853] dark:to-[#f8dfa4] shadow-[0_0_8px_rgba(212,168,83,0.65)] transition-all duration-200 group-hover:w-full" />
              <span className="h-[2px] w-[14px] self-end rounded-full bg-slate-700 dark:bg-slate-200 transition-all duration-200 group-hover:w-full" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSelectView('studio')}
            className="flex items-center gap-2 min-w-0 text-left cursor-pointer group"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#b8862d]/35 dark:border-[#d4a853]/35 bg-gradient-to-b from-[#d4a853]/25 to-[#d4a853]/5 text-[#9a6f1d] dark:text-[#e8c474] lg:hidden">
              <AudioWaveform className="h-4 w-4" />
            </span>

            <div className="flex items-center gap-2 min-w-0 text-sm">
              <span className="hidden lg:inline font-semibold tracking-tight text-slate-500 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-slate-200 transition-colors whitespace-nowrap">
                DubSync KA
              </span>
              <span className="hidden lg:inline text-slate-300 dark:text-slate-700" aria-hidden="true">
                /
              </span>
              <h1 className="truncate font-semibold tracking-tight text-slate-900 dark:text-slate-50 text-[13px] sm:text-sm">
                {t.views[activeView]}
              </h1>
            </div>
          </button>
        </div>

        {/* ZONE 2: VIP Segmented Studio Switcher (Video / Audio) + Live Progress */}
        <div className="hidden md:flex items-center gap-2.5 shrink-0">
          <div
            role="tablist"
            aria-label="Studio Switcher"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-900/10 dark:border-white/[0.08] bg-slate-200/70 dark:bg-[#05070c]/90 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'studio'}
              onClick={() => {
                setOpenMenu(null);
                onSelectView('studio');
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'studio'
                  ? 'bg-gradient-to-b from-[#e4be6a] to-[#c79739] text-[#0b0e15] shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Film className="h-3.5 w-3.5 shrink-0" />
              <span>{t.header.videoTab}</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'audio_studio'}
              onClick={() => {
                setOpenMenu(null);
                onSelectView('audio_studio');
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'audio_studio'
                  ? 'bg-gradient-to-b from-[#e4be6a] to-[#c79739] text-[#0b0e15] shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Headphones className="h-3.5 w-3.5 shrink-0" />
              <span>{t.header.audioTab}</span>
            </button>
          </div>

          {activeProgress && (
            <button
              type="button"
              onClick={() => onSelectView(activeProgress.studio)}
              title={t.header.openActiveJob}
              className="inline-flex items-center gap-2 rounded-xl border border-[#b8862d]/40 dark:border-[#d4a853]/40 bg-[#d4a853]/12 px-2.5 py-1.5 text-xs font-medium text-[#8b6216] dark:text-[#f4d794] hover:bg-[#d4a853]/20 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
              <span>
                {activeProgress.status === 'rendering'
                  ? t.header.renderingLive
                  : t.header.processingLive}
              </span>
              <span className="font-mono tabular-nums font-semibold">{activePct}%</span>
            </button>
          )}
        </div>

        {/* ZONE 3: Quick Actions (New, Save, Theme, Lang/Target, VIP Account Menu) */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Quick New Project (Desktop) */}
          <button
            type="button"
            onClick={() => {
              setOpenMenu(null);
              onStartNewProject();
            }}
            title={t.header.newProject}
            className="hidden xl:inline-flex items-center gap-1.5 rounded-xl border border-slate-900/10 dark:border-white/[0.09] bg-white/75 dark:bg-[#0d121d] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#b8862d]/45 dark:hover:border-[#d4a853]/45 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span>{t.header.newProject}</span>
          </button>

          {/* Primary Save Action */}
          {showSaveBtn && (
            <button
              type="button"
              disabled={savingProject}
              onClick={() => void onSaveProject()}
              title={t.header.saveProject}
              className="btn-vip-gold inline-flex h-10 sm:h-9 items-center gap-1.5 rounded-xl px-2.5 sm:px-3.5 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Save className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">
                {savingProject ? t.header.saving : t.header.saveProject}
              </span>
            </button>
          )}

          {/* Day / Night Mode Toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? t.header.dayMode : t.header.nightMode}
            title={theme === 'dark' ? t.header.dayMode : t.header.nightMode}
            className="inline-flex h-10 w-10 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-slate-900/10 dark:border-white/[0.09] bg-white/80 dark:bg-[#0d121d] text-slate-700 dark:text-[#e8c474] hover:border-[#b8862d]/50 dark:hover:border-[#d4a853]/50 transition-colors cursor-pointer shrink-0"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4 text-slate-800" />
            )}
          </button>

          {/* Language & Target Dubbing Language Command Menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'lang' ? null : 'lang'))}
              aria-expanded={openMenu === 'lang'}
              aria-label={t.header.uiLanguage}
              title={`${t.header.uiLanguage} · ${t.header.dubbingLanguage}`}
              className={`inline-flex h-10 sm:h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                openMenu === 'lang'
                  ? 'border-[#b8862d]/60 dark:border-[#d4a853]/55 bg-[#d4a853]/15 text-[#8b6216] dark:text-[#f4d794]'
                  : 'border-slate-900/10 dark:border-white/[0.09] bg-white/80 dark:bg-[#0d121d] text-slate-700 dark:text-slate-200 hover:border-[#b8862d]/45 dark:hover:border-[#d4a853]/45'
              }`}
            >
              <Globe className="h-3.5 w-3.5 shrink-0 text-[#9a6f1d] dark:text-[#e8c474]" />
              <span className="font-mono uppercase">{uiLang}</span>
              <span className="hidden sm:inline text-slate-400 dark:text-slate-600" aria-hidden="true">
                →
              </span>
              <span className="hidden sm:inline font-mono uppercase text-[#9a6f1d] dark:text-[#e8c474]">
                {targetLang}
              </span>
            </button>

            {openMenu === 'lang' && (
              <div className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-slate-900/12 dark:border-white/[0.1] bg-white/98 dark:bg-[#0c101a]/98 p-3 shadow-2xl backdrop-blur-2xl z-50 space-y-3">
                {/* UI Language */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 px-1">
                    <Globe className="h-3.5 w-3.5 text-[#9a6f1d] dark:text-[#e8c474]" />
                    <span>{t.header.uiLanguage}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-900/10 dark:border-white/[0.07] bg-slate-100/80 dark:bg-[#070a11] p-1">
                    {UI_LANGUAGE_OPTIONS.map((opt) => {
                      const active = uiLang === opt.code;
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          onClick={() => onChangeUiLang(opt.code)}
                          className={`rounded-lg py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                            active
                              ? 'bg-gradient-to-b from-[#e4be6a] to-[#c79739] text-[#0b0e15] shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Target Translation & Dubbing Language */}
                <div className="border-t border-slate-900/8 dark:border-white/[0.07] pt-2.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 px-1">
                    <Languages className="h-3.5 w-3.5 text-[#9a6f1d] dark:text-[#e8c474]" />
                    <span>{t.header.dubbingLanguage}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1 max-h-52 overflow-y-auto pr-0.5">
                    {TARGET_LANGUAGES.map((lang) => {
                      const active = targetLang === lang.code;
                      return (
                        <button
                          key={lang.code}
                          type="button"
                          onClick={() => {
                            onChangeTargetLang(lang.code);
                            setOpenMenu(null);
                          }}
                          className={`flex items-center justify-between gap-1.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? 'border border-[#b8862d]/45 dark:border-[#d4a853]/45 bg-[#d4a853]/15 text-[#8b6216] dark:text-[#f4d794]'
                              : 'border border-transparent text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                          }`}
                        >
                          <span className="truncate">{getTargetLangDisplayName(lang.code, uiLang)}</span>
                          {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* VIP Profile, Storage Mode & Account Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === 'account' ? null : 'account'))}
              aria-expanded={openMenu === 'account'}
              className={`inline-flex h-10 sm:h-9 items-center gap-2 rounded-xl border px-2 sm:px-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                openMenu === 'account'
                  ? 'border-[#b8862d]/60 dark:border-[#d4a853]/55 bg-[#d4a853]/14 text-slate-900 dark:text-white'
                  : 'border-slate-900/10 dark:border-white/[0.09] bg-white/80 dark:bg-[#0d121d] text-slate-700 dark:text-slate-200 hover:border-[#b8862d]/45 dark:hover:border-[#d4a853]/45'
              }`}
            >
              {authBusy ? (
                <span className="flex h-6 w-6 items-center justify-center rounded-lg border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/18 text-[#8b6216] dark:text-[#f4d794] shrink-0">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                </span>
              ) : userProfile?.photoURL ? (
                <img
                  src={userProfile.photoURL}
                  alt={userProfile.displayName}
                  referrerPolicy="no-referrer"
                  className="h-6 w-6 rounded-lg object-cover border border-slate-900/10 dark:border-white/15 shrink-0"
                />
              ) : (
                <span className="flex h-6 w-6 items-center justify-center rounded-lg border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/18 font-mono text-[11px] font-bold text-[#8b6216] dark:text-[#f4d794] shrink-0">
                  {isAuthenticated
                    ? (userProfile?.displayName || authEmail || 'D').slice(0, 1).toUpperCase()
                    : 'D'}
                </span>
              )}

              <span className="hidden xl:inline-flex items-center gap-1.5">
                <span className="max-w-[100px] truncate font-semibold text-slate-800 dark:text-slate-100">
                  {isAuthenticated
                    ? userProfile
                      ? t.plans[userProfile.plan]
                      : t.plans.free
                    : t.header.guestUser}
                </span>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  ·
                </span>
                <StorageIcon className="h-3.5 w-3.5 text-[#9a6f1d] dark:text-[#e8c474]" />
              </span>

              <ChevronDown
                className={`hidden sm:block h-3.5 w-3.5 text-slate-400 transition-transform ${
                  openMenu === 'account' ? 'rotate-180' : ''
                }`}
              />
            </button>

            {openMenu === 'account' && (
              <div className="absolute right-0 mt-2 w-76 max-w-[calc(100vw-1.5rem)] max-h-[75dvh] overflow-y-auto rounded-2xl border border-slate-900/12 dark:border-white/[0.1] bg-white/98 dark:bg-[#0c101a]/98 p-3 shadow-2xl backdrop-blur-2xl z-50 space-y-3">
                {/* Account Header */}
                <div className="flex items-center gap-2.5 pb-2.5 border-b border-slate-900/8 dark:border-white/[0.07]">
                  {userProfile?.photoURL ? (
                    <img
                      src={userProfile.photoURL}
                      alt={userProfile.displayName}
                      referrerPolicy="no-referrer"
                      className="h-9 w-9 rounded-xl object-cover border border-slate-900/10 dark:border-white/15 shrink-0"
                    />
                  ) : (
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/18 font-mono text-sm font-bold text-[#8b6216] dark:text-[#f4d794] shrink-0">
                      {isAuthenticated
                        ? (userProfile?.displayName || authEmail || 'D').slice(0, 1).toUpperCase()
                        : 'D'}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-50">
                      {isAuthenticated ? userProfile?.displayName || authEmail || t.header.guestUser : t.header.guestUser}
                    </div>
                    {isAuthenticated && authEmail && (
                      <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {authEmail}
                      </div>
                    )}
                    <div className="truncate text-[11px] font-medium text-[#9a6f1d] dark:text-[#e8c474]">
                      {userProfile ? t.plans[userProfile.plan] : t.plans.free}
                      {isAdmin ? ` · ${t.header.adminBadge}` : ''}
                    </div>
                  </div>
                </div>

                {/* Primary Auth Actions (pinned near TOP so mobile taps never collide with bottom browser/preview bars) */}
                <div className="space-y-2">
                  {isAuthenticated ? (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={Boolean(authBusy)}
                        onClick={() => {
                          setOpenMenu(null);
                          void onSwitchAccount();
                        }}
                        className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#b8862d]/35 dark:border-[#d4a853]/35 bg-[#d4a853]/12 px-2.5 py-2 text-[11px] font-semibold text-[#855c12] dark:text-[#f4d794] hover:bg-[#d4a853]/22 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {authBusy === 'switching' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span className="truncate">
                          {authBusy === 'switching' ? t.header.switchingAccount : t.header.switchAccount}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={Boolean(authBusy)}
                        onClick={() => {
                          setOpenMenu(null);
                          void onSignOut();
                        }}
                        className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-2.5 py-2 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/18 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {authBusy === 'signing_out' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                        ) : (
                          <LogOut className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span className="truncate">
                          {authBusy === 'signing_out' ? t.header.signingOut : t.header.signOut}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(authBusy)}
                      onClick={() => {
                        setOpenMenu(null);
                        void onSignIn();
                      }}
                      className="btn-vip-gold flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-all cursor-pointer disabled:opacity-60"
                    >
                      {authBusy === 'signing_in' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <LogIn className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {authBusy === 'signing_in' ? t.header.signingIn : `Google · ${t.header.signIn}`}
                      </span>
                    </button>
                  )}

                  {inIframe && (
                    <a
                      href={typeof window !== 'undefined' ? window.location.href : '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setOpenMenu(null)}
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-slate-100/70 dark:bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
                    >
                      <ExternalLink className="h-3 w-3 shrink-0 text-[#9a6f1d] dark:text-[#e8c474]" />
                      <span className="truncate">{t.header.openInNewTab}</span>
                    </a>
                  )}
                </div>

                {userProfile && (
                  <div className="flex items-center justify-between rounded-xl bg-slate-100/80 dark:bg-[#070a11] px-3 py-2 text-xs">
                    <span className="text-slate-600 dark:text-slate-400">{t.header.quotaUsed}</span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {userProfile.monthlyRendersCount} · {Math.round(userProfile.monthlyMinutesUsed)}m
                    </span>
                  </div>
                )}

                {/* Storage Mode Quick Switch */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 px-1">
                    {t.header.storageMode}
                  </div>
                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-900/10 dark:border-white/[0.07] bg-slate-100/80 dark:bg-[#070a11] p-1">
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
                          title={opt.disabled ? t.header.storageCloudHint : opt.label}
                          onClick={() => onChangeStorageMode(opt.id)}
                          className={`flex flex-col items-center justify-center gap-1 rounded-lg py-1.5 text-[10px] font-semibold transition-colors ${
                            opt.disabled
                              ? 'cursor-not-allowed text-slate-400 dark:text-slate-600'
                              : active
                                ? 'cursor-pointer bg-gradient-to-b from-[#e4be6a] to-[#c79739] text-[#0b0e15]'
                                : 'cursor-pointer text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Quick Navigation & New Project */}
                <div className="space-y-1 border-t border-slate-900/8 dark:border-white/[0.07] pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onStartNewProject();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5 text-[#9a6f1d] dark:text-[#e8c474]" />
                    <span>{t.header.newProject}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onSelectView('projects');
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
                  >
                    <FolderKanban className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                    <span>{t.nav.projectsArchive}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onSelectView('billing');
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
                  >
                    <Crown className="h-3.5 w-3.5 text-[#9a6f1d] dark:text-[#e8c474]" />
                    <span>{t.nav.billingQuota}</span>
                  </button>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        onSelectView('admin');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                      <span>{t.nav.adminPanel}</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Live Render Progress Hairline embedded along bottom edge of VIP Header */}
      {activeProgress && (
        <div
          role="progressbar"
          aria-valuenow={activePct}
          aria-valuemin={0}
          aria-valuemax={100}
          className="absolute inset-x-0 bottom-0 h-[2.5px] bg-slate-900/10 dark:bg-white/[0.06] overflow-hidden"
        >
          <div
            className="h-full bg-gradient-to-r from-[#d4a853] via-[#f2d388] to-emerald-400 shadow-[0_0_12px_rgba(212,168,83,0.8)] transition-[width] duration-300 ease-out"
            style={{ width: `${activePct}%` }}
          />
        </div>
      )}
    </header>
  );
}
