import React from 'react';
import {
  BookMarked,
  BookOpen,
  Film,
  Languages,
  Layers,
  Mic,
  Music,
  Radio,
  Share2,
  Users,
  Video,
  Wand2,
  Youtube,
} from 'lucide-react';
import type { CreatorSuiteTab } from '../shared/dubsync';

interface StudioToolsBarProps {
  activeGlossaryCount: number;
  onOpenGlossary: () => void;
  onOpenChapters: () => void;
  onOpenRecorder: () => void;
  onOpenCloneSfx: () => void;
  onOpenCreatorSuite?: (tab: CreatorSuiteTab) => void;
  elevenLabsConnected?: boolean;
}

export const StudioToolsBar: React.FC<StudioToolsBarProps> = ({
  activeGlossaryCount,
  onOpenGlossary,
  onOpenChapters,
  onOpenRecorder,
  onOpenCloneSfx,
  onOpenCreatorSuite,
  elevenLabsConnected,
}) => {
  return (
    <div className="studio-panel rounded-xl px-3.5 py-2.5 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-[#855c12] dark:text-[#e8c474]">
          სტუდიის ინსტრუმენტები
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenGlossary}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#d4a853]/35 bg-[#d4a853]/10 hover:bg-[#d4a853]/20 px-2.5 py-1.5 text-xs font-semibold text-[#855c12] dark:text-[#f4d794] transition cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>გლოსარი</span>
            {activeGlossaryCount > 0 && (
              <span className="font-mono text-[10px] px-1.5 py-0.2 rounded-full bg-[#d4a853] text-[#0b0e15] font-bold">
                {activeGlossaryCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={onOpenChapters}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16] hover:border-[#d4a853]/50 px-2.5 py-1.5 text-xs font-medium text-[#1e1b16] dark:text-[#e2e7f0] transition cursor-pointer"
          >
            <BookMarked className="w-3.5 h-3.5 text-[#b8862d] dark:text-[#e8c474]" />
            <span>თავები / აუდიოწიგნი</span>
          </button>
          <button
            type="button"
            onClick={onOpenRecorder}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16] hover:border-rose-500/45 px-2.5 py-1.5 text-xs font-medium text-[#1e1b16] dark:text-[#e2e7f0] transition cursor-pointer"
          >
            <Mic className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400" />
            <span>მიკროფონი</span>
          </button>
          <button
            type="button"
            onClick={onOpenCloneSfx}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16] hover:border-[#d4a853]/50 px-2.5 py-1.5 text-xs font-medium text-[#1e1b16] dark:text-[#e2e7f0] transition cursor-pointer"
          >
            <Wand2 className="w-3.5 h-3.5 text-[#b8862d] dark:text-[#e8c474]" />
            <span>კლონი / SFX</span>
            {elevenLabsConnected && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" title="ElevenLabs დაკავშირებულია" />
            )}
          </button>
        </div>
      </div>

      {onOpenCreatorSuite && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-[#e5decb] dark:border-[#1a2232]">
          {(
            [
              { id: 'shorts', label: 'Shorts 9:16', Icon: Film },
              { id: 'podcast', label: '2-კაციანი პოდკასტი', Icon: Radio },
              { id: 'normalizer', label: 'ნორმალიზაცია', Icon: Languages },
              { id: 'presets', label: 'პრესეტები & ხმები', Icon: Users },
              { id: 'music', label: 'ფონური მუსიკა', Icon: Music },
              { id: 'batch', label: 'Batch რიგი', Icon: Layers },
              { id: 'youtube_pack', label: 'YouTube პაკეტი', Icon: Youtube },
              { id: 'share_review', label: 'Before/After & Review', Icon: Share2 },
              { id: 'lipsync', label: 'Lip-Sync', Icon: Video },
            ] as Array<{ id: CreatorSuiteTab; label: string; Icon: React.ComponentType<{ className?: string }> }>
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onOpenCreatorSuite(id)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#d8d0c0]/80 dark:border-[#222b3d] bg-[#faf7f0] dark:bg-[#0b101b] hover:border-[#d4a853]/60 hover:bg-[#d4a853]/10 px-2 py-1 text-[11px] font-medium text-[#3b342b] dark:text-[#d5dce8] transition cursor-pointer"
            >
              <Icon className="w-3 h-3 text-[#b8862d] dark:text-[#e8c474]" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
