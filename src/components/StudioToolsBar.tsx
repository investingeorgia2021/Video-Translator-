import React, { useEffect, useRef, useState } from 'react';
import {
  BookMarked,
  BookOpen,
  ChevronDown,
  Command,
  Film,
  Languages,
  Layers,
  Mic,
  Music,
  Radio,
  Share2,
  Sparkles,
  Users,
  Video,
  Wand2,
  Youtube,
} from 'lucide-react';
import type { CreatorSuiteTab } from '../shared/dubsync';

interface StudioToolsBarProps {
  activeGlossaryCount: number;
  onOpenGlossary: () => void;
  onOpenBrandKits?: () => void;
  onOpenChapters: () => void;
  onOpenRecorder: () => void;
  onOpenCloneSfx: () => void;
  onOpenCreatorSuite?: (tab: CreatorSuiteTab) => void;
  onOpenCommandPalette?: () => void;
  elevenLabsConnected?: boolean;
}

const CREATOR_ITEMS: Array<{
  id: CreatorSuiteTab;
  label: string;
  desc: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'shorts', label: 'Shorts / Reels 9:16', desc: 'ვერტიკალური ვიდეო და სუბტიტრები', Icon: Film },
  { id: 'batch', label: 'Batch რიგი', desc: 'რამდენიმე ტექსტის ან ვიდეოს პარტიული დამუშავება', Icon: Layers },
  { id: 'podcast', label: '2-კაციანი პოდკასტი', desc: 'AI დიალოგის გენერაცია', Icon: Radio },
  { id: 'normalizer', label: 'ქართული ნორმალიზაცია', desc: 'რიცხვებისა და აბრევიატურების გახმოვანება', Icon: Languages },
  { id: 'music', label: 'ფონური მუსიკა', desc: 'სტუდიური ფონის მიქსინგი', Icon: Music },
  { id: 'presets', label: 'პრესეტები და ხმები', desc: 'რეჟისორული სტილები და საზოგადოების ხმები', Icon: Users },
  { id: 'youtube_pack', label: 'YouTube პაკეტი', desc: 'სათაური, აღწერა და თეგები', Icon: Youtube },
  { id: 'share_review', label: 'Before/After და გაზიარება', desc: 'გასაზიარებელი ბმული კლიენტისთვის', Icon: Share2 },
  { id: 'lipsync', label: 'Lip-Sync', desc: 'ტუჩების სინქრონიზაცია', Icon: Video },
];

export const StudioToolsBar: React.FC<StudioToolsBarProps> = ({
  activeGlossaryCount,
  onOpenGlossary,
  onOpenBrandKits,
  onOpenChapters,
  onOpenRecorder,
  onOpenCloneSfx,
  onOpenCreatorSuite,
  onOpenCommandPalette,
}) => {
  const [suiteOpen, setSuiteOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!suiteOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setSuiteOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSuiteOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [suiteOpen]);

  return (
    <div className="studio-panel rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onOpenRecorder}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/[0.07] hover:bg-rose-500/[0.14] px-3 text-xs font-medium text-rose-700 dark:text-rose-300 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Mic className="w-3.5 h-3.5 shrink-0" />
          <span>მიკროფონი</span>
        </button>

        <button
          type="button"
          onClick={onOpenGlossary}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0c0f16] hover:border-slate-900/20 dark:hover:border-white/15 px-3 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
        >
          <BookOpen className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
          <span>გლოსარი</span>
          {activeGlossaryCount > 0 && (
            <span className="font-mono text-[11px] tabular-nums text-amber-700 dark:text-amber-400">
              · {activeGlossaryCount}
            </span>
          )}
        </button>

        {onOpenBrandKits && (
          <button
            type="button"
            onClick={onOpenBrandKits}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-teal-600/30 dark:border-teal-400/25 bg-teal-500/[0.08] hover:bg-teal-500/[0.15] px-3 text-xs font-medium text-teal-800 dark:text-teal-300 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>ბრენდ-კიტი</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenChapters}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0c0f16] hover:border-slate-900/20 dark:hover:border-white/15 px-3 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
        >
          <BookMarked className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
          <span>თავები</span>
        </button>

        <button
          type="button"
          onClick={onOpenCloneSfx}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0c0f16] hover:border-slate-900/20 dark:hover:border-white/15 px-3 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Wand2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
          <span>კლონი / SFX</span>
        </button>

        {onOpenCreatorSuite && (
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setSuiteOpen((o) => !o)}
              aria-expanded={suiteOpen}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                suiteOpen
                  ? 'border-amber-500/45 bg-amber-500/12 text-amber-800 dark:text-amber-300'
                  : 'border-amber-600/30 dark:border-amber-400/25 bg-amber-500/[0.08] text-amber-800 dark:text-amber-300 hover:bg-amber-500/[0.14]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>კრეატორის ხელსაწყოები</span>
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${
                  suiteOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {suiteOpen && (
              <div className="absolute left-0 top-full z-40 mt-2 w-[310px] max-w-[90vw] rounded-xl border border-slate-900/12 dark:border-white/[0.1] bg-white dark:bg-[#11151e] p-1.5 shadow-xl">
                <div className="grid grid-cols-1 gap-0.5">
                  {CREATOR_ITEMS.map(({ id, label, desc, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setSuiteOpen(false);
                        onOpenCreatorSuite(id);
                      }}
                      className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                    >
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-tight">
                          {label}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                          {desc}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {onOpenCommandPalette && (
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0c0f16] px-2.5 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Command className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">ძიება</span>
          <kbd className="font-mono text-[10px] text-slate-400 dark:text-slate-500">⌘K</kbd>
        </button>
      )}
    </div>
  );
};
