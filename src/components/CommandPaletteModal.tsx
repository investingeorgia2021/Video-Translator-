import {
  BookMarked,
  BookOpen,
  Crown,
  Film,
  FolderKanban,
  Headphones,
  Languages,
  Layers,
  Mic,
  Moon,
  Music,
  Plus,
  Radio,
  RotateCcw,
  Search,
  Share2,
  Sun,
  Tv,
  Users,
  Video,
  Wand2,
  X,
  Youtube,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CreatorSuiteTab, ThemeMode, WorkspaceView } from '../shared/dubsync';

export interface CommandPaletteAction {
  id: string;
  group: 'ნავიგაცია' | 'სტუდია' | 'კრეატორი';
  label: string;
  hint?: string;
  keywords: string;
  icon: typeof Film;
  run: () => void;
}

interface CommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onSelectView: (view: WorkspaceView) => void;
  onStartNewProject: () => void;
  onOpenRecorder: () => void;
  onOpenGlossary: () => void;
  onOpenBrandKits?: () => void;
  onOpenChapters: () => void;
  onOpenCloneSfx: () => void;
  onOpenCreatorSuite: (tab: CreatorSuiteTab) => void;
  canUndo?: boolean;
  onUndo?: () => void;
}

export function CommandPaletteModal({
  open,
  onClose,
  theme,
  onToggleTheme,
  onSelectView,
  onStartNewProject,
  onOpenRecorder,
  onOpenGlossary,
  onOpenBrandKits,
  onOpenChapters,
  onOpenCloneSfx,
  onOpenCreatorSuite,
  canUndo,
  onUndo,
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const actions = useMemo<CommandPaletteAction[]>(() => {
    const list: CommandPaletteAction[] = [
      {
        id: 'nav-studio',
        group: 'ნავიგაცია',
        label: 'ვიდეო-დუბლირების სტუდია',
        hint: 'მთავარი სტუდია',
        keywords: 'video studio dubbing ვიდეო სტუდია',
        icon: Film,
        run: () => onSelectView('studio'),
      },
      {
        id: 'nav-audio',
        group: 'ნავიგაცია',
        label: 'ტექსტი / JSON → აუდიო სტუდია',
        hint: 'TTS გენერატორი',
        keywords: 'audio tts json აუდიო ტექსტი',
        icon: Headphones,
        run: () => onSelectView('audio_studio'),
      },
      {
        id: 'nav-voices',
        group: 'ნავიგაცია',
        label: 'ჩემი ხმები',
        hint: 'პირადი და კლონირებული ხმები',
        keywords: 'voices clone ხმები',
        icon: Mic,
        run: () => onSelectView('voices'),
      },
      {
        id: 'nav-projects',
        group: 'ნავიგაცია',
        label: 'პროექტების არქივი',
        hint: 'შენახული დუბლირებები',
        keywords: 'projects archive არქივი პროექტები',
        icon: FolderKanban,
        run: () => onSelectView('projects'),
      },
      {
        id: 'nav-channels',
        group: 'ნავიგაცია',
        label: 'არხების იმპორტი',
        hint: 'YouTube არხები',
        keywords: 'channels youtube არხები',
        icon: Tv,
        run: () => onSelectView('channels'),
      },
      {
        id: 'nav-billing',
        group: 'ნავიგაცია',
        label: 'ტარიფები და კვოტა',
        keywords: 'billing plan quota ტარიფი',
        icon: Crown,
        run: () => onSelectView('billing'),
      },
      {
        id: 'studio-rec',
        group: 'სტუდია',
        label: 'მიკროფონით ჩაწერა (პირადი ხმა)',
        hint: 'ვიდეოზე პირადი ხმა',
        keywords: 'mic record personal voice მიკროფონი ჩაწერა პირადი',
        icon: Mic,
        run: onOpenRecorder,
      },
      {
        id: 'studio-glossary',
        group: 'სტუდია',
        label: 'გლოსარი და წარმოთქმის წესები',
        keywords: 'glossary pronunciation გლოსარი',
        icon: BookOpen,
        run: onOpenGlossary,
      },
      ...(onOpenBrandKits
        ? [
            {
              id: 'studio-brand-kits',
              group: 'სტუდია' as const,
              label: 'არხის ბრენდ-შაბლონები, ლოგო და ინტრო/აუტრო',
              hint: 'Brand Kit',
              keywords: 'brand kit watermark logo intro outro ბრენდ ლოგო ინტრო აუტრო',
              icon: Layers,
              run: onOpenBrandKits,
            },
          ]
        : []),
      {
        id: 'studio-chapters',
        group: 'სტუდია',
        label: 'თავები და აუდიოწიგნი',
        keywords: 'chapters audiobook თავები',
        icon: BookMarked,
        run: onOpenChapters,
      },
      {
        id: 'studio-sfx',
        group: 'სტუდია',
        label: 'ხმის კლონირება და SFX ეფექტები',
        keywords: 'clone sfx sound effects კლონი',
        icon: Wand2,
        run: onOpenCloneSfx,
      },
      {
        id: 'studio-new',
        group: 'სტუდია',
        label: 'ახალი პროექტის დაწყება',
        keywords: 'new project reset ახალი პროექტი',
        icon: Plus,
        run: onStartNewProject,
      },
      {
        id: 'studio-theme',
        group: 'სტუდია',
        label: theme === 'dark' ? 'ნათელ თემაზე გადართვა' : 'მუქ თემაზე გადართვა',
        keywords: 'theme dark light თემა მუქი ნათელი',
        icon: theme === 'dark' ? Sun : Moon,
        run: onToggleTheme,
      },
      {
        id: 'creator-shorts',
        group: 'კრეატორი',
        label: 'Shorts / Reels 9:16 ექსპორტი',
        hint: 'ვერტიკალური ვიდეო',
        keywords: 'shorts reels tiktok 9:16 vertical',
        icon: Film,
        run: () => onOpenCreatorSuite('shorts'),
      },
      {
        id: 'creator-batch',
        group: 'კრეატორი',
        label: 'Batch პარტიული რიგი',
        hint: 'რამდენიმე ვიდეო / ტექსტი ერთად',
        keywords: 'batch queue პარტიული რიგი',
        icon: Layers,
        run: () => onOpenCreatorSuite('batch'),
      },
      {
        id: 'creator-podcast',
        group: 'კრეატორი',
        label: '2-კაციანი AI პოდკასტი',
        keywords: 'podcast dialogue პოდკასტი',
        icon: Radio,
        run: () => onOpenCreatorSuite('podcast'),
      },
      {
        id: 'creator-norm',
        group: 'კრეატორი',
        label: 'ქართული ტექსტის ნორმალიზაცია',
        keywords: 'normalizer numbers georgian ნორმალიზაცია',
        icon: Languages,
        run: () => onOpenCreatorSuite('normalizer'),
      },
      {
        id: 'creator-music',
        group: 'კრეატორი',
        label: 'ფონური მუსიკა და Ducking',
        keywords: 'music background მუსიკა',
        icon: Music,
        run: () => onOpenCreatorSuite('music'),
      },
      {
        id: 'creator-presets',
        group: 'კრეატორი',
        label: 'რეჟისორული პრესეტები და ხმები',
        keywords: 'presets community voices პრესეტები',
        icon: Users,
        run: () => onOpenCreatorSuite('presets'),
      },
      {
        id: 'creator-yt',
        group: 'კრეატორი',
        label: 'YouTube პაკეტი (სათაური, აღწერა, თეგები)',
        keywords: 'youtube seo pack',
        icon: Youtube,
        run: () => onOpenCreatorSuite('youtube_pack'),
      },
      {
        id: 'creator-share',
        group: 'კრეატორი',
        label: 'Before/After გაზიარება და Review',
        keywords: 'share review link გაზიარება',
        icon: Share2,
        run: () => onOpenCreatorSuite('share_review'),
      },
      {
        id: 'creator-lipsync',
        group: 'კრეატორი',
        label: 'Lip-Sync ტუჩების სინქრონიზაცია',
        keywords: 'lipsync video',
        icon: Video,
        run: () => onOpenCreatorSuite('lipsync'),
      },
    ];

    if (canUndo && onUndo) {
      list.unshift({
        id: 'studio-undo',
        group: 'სტუდია',
        label: 'ბოლო ცვლილების გაუქმება (Undo)',
        hint: 'Ctrl+Z',
        keywords: 'undo revert გაუქმება',
        icon: RotateCcw,
        run: onUndo,
      });
    }
    return list;
  }, [
    theme,
    onToggleTheme,
    onSelectView,
    onStartNewProject,
    onOpenRecorder,
    onOpenGlossary,
    onOpenBrandKits,
    onOpenChapters,
    onOpenCloneSfx,
    onOpenCreatorSuite,
    canUndo,
    onUndo,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        (a.hint && a.hint.toLowerCase().includes(q)) ||
        a.keywords.toLowerCase().includes(q) ||
        a.group.toLowerCase().includes(q),
    );
  }, [actions, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  if (!open) return null;

  const execute = (action: CommandPaletteAction | undefined) => {
    if (!action) return;
    onClose();
    action.run();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 backdrop-blur-xs px-3 pt-[10vh]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="სწრაფი მენიუ"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActiveIdx((i) => (filtered.length ? (i + 1) % filtered.length : 0));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActiveIdx((i) =>
              filtered.length ? (i - 1 + filtered.length) % filtered.length : 0,
            );
          } else if (e.key === 'Enter') {
            e.preventDefault();
            execute(filtered[activeIdx]);
          }
        }}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-900/12 dark:border-white/[0.1] bg-white dark:bg-[#11151e] shadow-2xl"
      >
        <div className="flex items-center gap-2.5 border-b border-slate-900/[0.08] dark:border-white/[0.08] px-4 py-3">
          <Search className="h-4 w-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="მოძებნეთ ხელსაწყო, ხედი ან მოქმედება..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="დახურვა"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500">
              შესაბამისი მოქმედება ვერ მოიძებნა.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const selected = idx === activeIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => execute(item)}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-amber-500/12 text-amber-900 dark:text-amber-200'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        selected
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    />
                    <span className="truncate text-xs sm:text-sm font-medium">{item.label}</span>
                  </span>
                  <span className="shrink-0 font-mono text-[10px] text-slate-400 dark:text-slate-500">
                    {item.hint || item.group}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-900/[0.08] dark:border-white/[0.08] bg-slate-50/80 dark:bg-[#0c0f16] px-4 py-2 font-mono text-[10px] text-slate-500">
          <span>↑↓ არჩევა · Enter გაშვება</span>
          <span>Esc დახურვა</span>
        </div>
      </div>
    </div>
  );
}
