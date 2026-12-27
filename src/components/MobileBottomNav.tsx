import { Film, FolderKanban, Headphones, Menu, Mic } from 'lucide-react';
import { getUiText } from '../i18n/translations';
import type { UiLanguageCode, WorkspaceView } from '../shared/dubsync';

interface MobileBottomNavProps {
  activeView: WorkspaceView;
  mobileMenuOpen: boolean;
  uiLang: UiLanguageCode;
  projectCount: number;
  customVoiceCount?: number;
  pendingRequestCount: number;
  onSelectView: (view: WorkspaceView) => void;
  onOpenMobileMenu: () => void;
}

export function MobileBottomNav({
  activeView,
  mobileMenuOpen,
  uiLang,
  projectCount,
  customVoiceCount = 0,
  pendingRequestCount,
  onSelectView,
  onOpenMobileMenu,
}: MobileBottomNavProps) {
  const t = getUiText(uiLang);
  const isMoreActive =
    mobileMenuOpen ||
    activeView === 'channels' ||
    activeView === 'billing' ||
    activeView === 'admin';

  const items: Array<{
    id: WorkspaceView | 'more';
    label: string;
    icon: typeof Film;
    active: boolean;
    badge?: number;
    onClick: () => void;
  }> = [
    {
      id: 'studio',
      label: t.nav.videoShort,
      icon: Film,
      active: !mobileMenuOpen && activeView === 'studio',
      onClick: () => onSelectView('studio'),
    },
    {
      id: 'audio_studio',
      label: t.nav.audioShort,
      icon: Headphones,
      active: !mobileMenuOpen && activeView === 'audio_studio',
      onClick: () => onSelectView('audio_studio'),
    },
    {
      id: 'voices',
      label: t.nav.voicesShort,
      icon: Mic,
      active: !mobileMenuOpen && activeView === 'voices',
      badge: customVoiceCount > 0 ? customVoiceCount : undefined,
      onClick: () => onSelectView('voices'),
    },
    {
      id: 'projects',
      label: t.nav.projectsShort,
      icon: FolderKanban,
      active: !mobileMenuOpen && activeView === 'projects',
      badge: projectCount > 0 ? projectCount : undefined,
      onClick: () => onSelectView('projects'),
    },
    {
      id: 'more',
      label: t.nav.menuShort,
      icon: Menu,
      active: isMoreActive,
      badge: pendingRequestCount > 0 ? pendingRequestCount : undefined,
      onClick: onOpenMobileMenu,
    },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-900/[0.08] dark:border-white/[0.08] bg-white/95 dark:bg-[#0d1118]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] lg:hidden transition-colors"
    >
      <div className="mx-auto grid max-w-lg grid-cols-5 px-1">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              aria-current={item.active ? 'page' : undefined}
              className={`relative flex min-w-0 h-[54px] flex-col items-center justify-center gap-1 px-1 text-[10px] font-medium transition-colors duration-150 cursor-pointer select-none active:scale-95 ${
                item.active
                  ? 'text-amber-700 dark:text-amber-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {item.active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 h-[2px] w-7 -translate-x-1/2 rounded-full bg-[#d99b26]"
                />
              )}
              <span className="relative flex items-center justify-center">
                <Icon className="h-[19px] w-[19px]" />
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[#d99b26] text-[#0b0e15] px-1 font-mono text-[9px] font-bold tabular-nums">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </span>
              <span className="max-w-full truncate leading-none">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
