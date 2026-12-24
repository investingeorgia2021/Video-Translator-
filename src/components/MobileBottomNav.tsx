import { Film, FolderKanban, Headphones, Tv } from 'lucide-react';
import { getUiText } from '../i18n/translations';
import type { UiLanguageCode, WorkspaceView } from '../shared/dubsync';

function VipMenuIcon({ className = '', active = false }: { className?: string; active?: boolean }) {
  return (
    <svg
      viewBox="0 0 22 22"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect x="2.5" y="4.5" width="17" height="2" rx="1" fill="currentColor" />
      <rect
        x="2.5"
        y="10"
        width="12"
        height="2"
        rx="1"
        className={active ? 'fill-[#c79739] dark:fill-[#f0ce82]' : 'fill-[#b8862d] dark:fill-[#e8c474]'}
      />
      <rect x="6.5" y="15.5" width="13" height="2" rx="1" fill="currentColor" />
    </svg>
  );
}

interface MobileBottomNavProps {
  activeView: WorkspaceView;
  mobileMenuOpen: boolean;
  uiLang: UiLanguageCode;
  projectCount: number;
  pendingRequestCount: number;
  onSelectView: (view: WorkspaceView) => void;
  onOpenMobileMenu: () => void;
}

export function MobileBottomNav({
  activeView,
  mobileMenuOpen,
  uiLang,
  projectCount,
  pendingRequestCount,
  onSelectView,
  onOpenMobileMenu,
}: MobileBottomNavProps) {
  const t = getUiText(uiLang);
  const isMoreActive = mobileMenuOpen || activeView === 'billing' || activeView === 'admin';

  const items: Array<{
    id: WorkspaceView | 'more';
    label: string;
    icon?: typeof Film;
    isVipMenu?: boolean;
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
      id: 'projects',
      label: t.nav.projectsShort,
      icon: FolderKanban,
      active: !mobileMenuOpen && activeView === 'projects',
      badge: projectCount > 0 ? projectCount : undefined,
      onClick: () => onSelectView('projects'),
    },
    {
      id: 'channels',
      label: t.nav.channelsShort,
      icon: Tv,
      active: !mobileMenuOpen && activeView === 'channels',
      onClick: () => onSelectView('channels'),
    },
    {
      id: 'more',
      label: t.nav.menuShort,
      isVipMenu: true,
      active: isMoreActive,
      badge: pendingRequestCount > 0 ? pendingRequestCount : undefined,
      onClick: onOpenMobileMenu,
    },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-900/10 dark:border-white/[0.09] bg-[#fffdf9]/95 dark:bg-[#080b12]/94 backdrop-blur-xl shadow-[0_-12px_32px_rgba(0,0,0,0.14)] dark:shadow-[0_-12px_32px_rgba(0,0,0,0.65)] pb-[env(safe-area-inset-bottom)] lg:hidden transition-colors"
    >
      <div className="mx-auto grid max-w-lg grid-cols-5 px-1.5">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              aria-current={item.active ? 'page' : undefined}
              className={`relative flex min-w-0 min-h-[54px] flex-col items-center justify-center gap-1 px-1 py-1.5 text-[11px] font-medium transition-colors cursor-pointer select-none active:scale-95 ${
                item.active
                  ? 'text-[#8b6216] dark:text-[#f4d794]'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {/* VIP Gold Top Active Hairline */}
              {item.active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 h-[2px] w-9 -translate-x-1/2 rounded-full bg-gradient-to-r from-transparent via-[#c79739] dark:via-[#e8c474] to-transparent shadow-[0_0_10px_rgba(212,168,83,0.75)]"
                />
              )}

              <span className="relative flex items-center justify-center">
                {item.isVipMenu ? (
                  <VipMenuIcon
                    active={item.active}
                    className={`h-[20px] w-[20px] transition-transform ${
                      item.active
                        ? 'text-[#9a6f1d] dark:text-[#f4d794] scale-105'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  />
                ) : (
                  Icon && (
                    <Icon
                      className={`h-[19px] w-[19px] transition-transform ${
                        item.active
                          ? 'text-[#9a6f1d] dark:text-[#e8c474] scale-105'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    />
                  )
                )}
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#d4a853] px-1 font-mono text-[9px] font-bold text-[#07090e] tabular-nums">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </span>

              <span className="max-w-full truncate leading-none tracking-tight">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
