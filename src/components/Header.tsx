import {
  AudioWaveform,
  Languages,
  Loader2,
  Menu,
  Moon,
  Plus,
  Save,
  Sun,
} from 'lucide-react';
import {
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
  storageMode,
  theme,
  onToggleTheme,
  uiLang,
  targetLang,
  onChangeTargetLang,
  canSaveProject,
  savingProject,
  onSaveProject,
  onStartNewProject,
  activeProgress,
  onOpenMobileMenu,
}: HeaderProps) {
  const t = getUiText(uiLang);

  const viewTitle = (() => {
    switch (activeView) {
      case 'audio_studio':
        return uiLang === 'en'
          ? 'Text / JSON to Audio'
          : uiLang === 'ru'
            ? 'Текст / JSON в аудио'
            : 'ტექსტი / JSON → აუდიო';
      case 'studio':
        return t.nav.videoStudio;
      case 'voices':
        return t.nav.myVoices;
      case 'projects':
        return t.nav.projectsArchive;
      case 'channels':
        return t.nav.channelsImport;
      case 'billing':
        return t.nav.billingQuota;
      case 'admin':
        return t.nav.adminPanel;
    }
  })();

  const showSaveBtn =
    (activeView === 'studio' || activeView === 'audio_studio') &&
    canSaveProject &&
    storageMode !== 'session';

  const activePct = activeProgress
    ? Math.max(3, Math.min(100, Math.round(activeProgress.progress)))
    : 0;

  return (
    <header className="sticky top-0 z-30 w-full border-b border-slate-900/10 dark:border-white/[0.08] bg-[#fffdf9]/92 dark:bg-[#080b12]/90 backdrop-blur-xl transition-colors">
      <div className="flex h-14 items-center justify-between gap-3 px-4 sm:px-6">
        {/* Left: Mobile Menu Trigger + Breadcrumb Title */}
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open menu"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-900/10 dark:border-white/[0.08] text-slate-700 dark:text-slate-300 lg:hidden cursor-pointer"
          >
            <Menu className="h-4 w-4" />
          </button>

          <div className="flex lg:hidden h-7 w-7 shrink-0 items-center justify-center rounded-md bg-gradient-to-b from-[#e2ba64] to-[#c49334] text-[#0b0e15]">
            <AudioWaveform className="h-3.5 w-3.5" />
          </div>

          <div className="flex min-w-0 items-center gap-2 text-sm">
            <span className="hidden sm:inline text-zinc-400 dark:text-zinc-500 font-medium">
              DubSync KA
            </span>
            <span className="hidden sm:inline text-zinc-300 dark:text-zinc-700">/</span>
            <h1 className="truncate font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              {viewTitle}
            </h1>
          </div>

          {activeProgress && (
            <div className="hidden md:flex items-center gap-2 pl-2 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0 text-zinc-950 dark:text-zinc-100" />
              <span className="font-mono tabular-nums">{activePct}%</span>
            </div>
          )}
        </div>

        {/* Right: Target Language + New + Save + Theme Toggle */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Compact Target Dubbing Language Selector */}
          {(activeView === 'audio_studio' || activeView === 'studio') && (
            <div className="hidden sm:flex items-center gap-1.5 rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-[#f8f6f1] dark:bg-[#080b12] px-2.5 h-8">
              <Languages className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
              <select
                value={targetLang}
                onChange={(e) => onChangeTargetLang(e.target.value as TargetLanguageCode)}
                aria-label={t.dubbing.targetLangLabel}
                className="bg-transparent text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none cursor-pointer"
              >
                {TARGET_LANGUAGES.map((lang) => (
                  <option
                    key={lang.code}
                    value={lang.code}
                    className="bg-white text-zinc-950 dark:bg-[#080b12] dark:text-zinc-100"
                  >
                    {getTargetLangDisplayName(lang.code, uiLang)}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Save Project */}
          {showSaveBtn && (
            <button
              type="button"
              disabled={savingProject}
              onClick={() => void onSaveProject()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#080b12] px-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {savingProject ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
              ) : (
                <Save className="h-3.5 w-3.5 shrink-0" />
              )}
              <span className="hidden sm:inline">{t.header.saveProject}</span>
            </button>
          )}

          {/* New Project */}
          {(activeView === 'audio_studio' || activeView === 'studio') && (
            <button
              type="button"
              onClick={onStartNewProject}
              className="btn-vip-gold inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 sm:px-3 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">{t.header.newProject}</span>
            </button>
          )}

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Switch to Light (#ffffff)' : 'Switch to Dark (#09090b)'}
            aria-label="Toggle theme"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#080b12] text-slate-700 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="h-3.5 w-3.5" />
            ) : (
              <Moon className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Hairline live progress indicator when rendering */}
      {activeProgress && (
        <div className="h-[2px] w-full bg-slate-200/85 dark:bg-white/[0.08] overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#c49334] to-[#f0ce82] transition-all duration-300"
            style={{ width: `${activePct}%` }}
          />
        </div>
      )}
    </header>
  );
}
