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
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-[#d4a853]/25 dark:border-[#d4a853]/20 bg-[#fffdf9]/95 dark:bg-[#080b12]/95 backdrop-blur-xl shadow-[0_-6px_24px_rgba(12,16,28,0.08)] dark:shadow-[0_-8px_28px_rgba(0,0,0,0.5)] pb-[env(safe-area-inset-bottom)] lg:hidden transition-colors"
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
              className={`group relative flex min-w-0 h-[58px] flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-medium transition-all duration-200 cursor-pointer select-none active:scale-95 active:shadow-[inset_0_0_20px_rgba(212,168,83,0.28)] rounded-xl ${
                item.active
                  ? 'text-[#855c12] dark:text-[#f4d794] font-semibold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-[#855c12] dark:hover:text-[#e8c474]'
              }`}
            >
              {/* Soft radial VIP Gold glow behind active tab */}
              {item.active && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-1 inset-y-0.5 rounded-xl bg-[radial-gradient(ellipse_at_top,rgba(212,168,83,0.22),rgba(212,168,83,0.06)_55%,transparent_80%)] dark:bg-[radial-gradient(ellipse_at_top,rgba(232,196,116,0.24),rgba(212,168,83,0.07)_55%,transparent_82%)]"
                />
              )}
              {/* Glowing top hairline indicator */}
              {item.active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 h-[2.5px] w-9 -translate-x-1/2 rounded-full bg-gradient-to-r from-[#c49334] via-[#f4d794] to-[#c49334] shadow-[0_0_10px_rgba(212,168,83,0.75)] dark:shadow-[0_0_12px_rgba(232,196,116,0.85)]"
                />
              )}
              <span
                className={`relative flex items-center justify-center transition-all duration-200 ${
                  item.active
                    ? 'drop-shadow-[0_0_7px_rgba(212,168,83,0.55)] dark:drop-shadow-[0_0_9px_rgba(244,215,148,0.6)]'
                    : 'group-active:drop-shadow-[0_0_8px_rgba(212,168,83,0.6)]'
                }`}
              >
                <Icon className="h-[19px] w-[19px]" />
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-gradient-to-b from-[#e8c474] to-[#c49334] text-[#0b0e15] px-1 font-mono text-[9px] font-bold tabular-nums shadow-[0_0_8px_rgba(212,168,83,0.45)]">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </span>
              <span className="relative max-w-full truncate leading-none">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
