import {
  BookmarkPlus,
  Check,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  JobStatusResponse,
  SpeakerChannel,
  TargetLanguageCode,
  WatermarkPosition,
} from '../shared/dubsync';
import type { TtsMixSettings } from './StepTtsMixCard';
import {
  deleteBrandKit,
  fileToBoundedLogoDataUrl,
  loadBrandKits,
  saveBrandKit,
  type ChannelBrandKit,
} from '../utils/brandKitStore';

interface BrandKitModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeJob: JobStatusResponse | null;
  targetLang: TargetLanguageCode;
  speakerChannels: SpeakerChannel[];
  settings: TtsMixSettings;
  onChangeSettings: (patch: Partial<TtsMixSettings>) => void;
  onApplyBrandKit: (kit: ChannelBrandKit) => Promise<void>;
  onUploadBrandingAsset: (kind: 'watermark' | 'intro' | 'outro', file: File) => Promise<void>;
  onDeleteBrandingAsset: (kind: 'watermark' | 'intro' | 'outro') => Promise<void>;
}

const POSITION_OPTIONS: Array<{ id: WatermarkPosition; label: string }> = [
  { id: 'top_right', label: 'ზედა მარჯვენა' },
  { id: 'top_left', label: 'ზედა მარცხენა' },
  { id: 'bottom_right', label: 'ქვედა მარჯვენა' },
  { id: 'bottom_left', label: 'ქვედა მარცხენა' },
];

export function BrandKitModal({
  isOpen,
  onClose,
  activeJob,
  targetLang,
  speakerChannels,
  settings,
  onChangeSettings,
  onApplyBrandKit,
  onUploadBrandingAsset,
  onDeleteBrandingAsset,
}: BrandKitModalProps) {
  const [kits, setKits] = useState<ChannelBrandKit[]>([]);
  const [kitName, setKitName] = useState('');
  const [kitLogoDataUrl, setKitLogoDataUrl] = useState<string | undefined>(undefined);
  const [kitLogoName, setKitLogoName] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [uploadingKind, setUploadingKind] = useState<'watermark' | 'intro' | 'outro' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const kitLogoInputRef = useRef<HTMLInputElement | null>(null);
  const wmInputRef = useRef<HTMLInputElement | null>(null);
  const introInputRef = useRef<HTMLInputElement | null>(null);
  const outroInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setKits(loadBrandKits());
      setFeedback(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const wmPosition: WatermarkPosition = settings.watermarkPosition || 'top_right';
  const wmOpacity = settings.watermarkOpacity ?? 0.85;
  const wmScale = settings.watermarkScale ?? 0.13;

  const handleSaveKit = async () => {
    const cleanName = kitName.trim();
    if (!cleanName) {
      setFeedback({ type: 'err', text: 'შეიყვანეთ არხის შაბლონის სახელი.' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const kit: ChannelBrandKit = {
        id: `kit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        createdAt: Date.now(),
        targetLang,
        speakerChannels: speakerChannels.map((c) => ({ ...c })),
        mixMode: settings.mixMode,
        musicVolume: settings.musicVolume,
        vocalSuppression: settings.vocalSuppression,
        masteringPreset: settings.masteringPreset,
        maxAtempo: settings.maxAtempo,
        minGap: settings.minGap,
        embedSubtitles: settings.embedSubtitles,
        watermarkPosition: wmPosition,
        watermarkOpacity: wmOpacity,
        watermarkScale: wmScale,
        logoDataUrl: kitLogoDataUrl,
        logoName: kitLogoName,
      };
      const updated = saveBrandKit(kit);
      setKits(updated);
      setKitName('');
      setKitLogoDataUrl(undefined);
      setKitLogoName(undefined);
      setFeedback({ type: 'ok', text: `შაბლონი „${cleanName}“ შენახულია.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'შაბლონის შენახვა ვერ მოხერხდა.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handlePickKitLogo = async (file: File) => {
    try {
      const dataUrl = await fileToBoundedLogoDataUrl(file);
      if (!dataUrl) {
        setFeedback({ type: 'err', text: 'ლოგოს სურათი ძალიან დიდია — სცადეთ უფრო მცირე PNG/WebP.' });
        return;
      }
      setKitLogoDataUrl(dataUrl);
      setKitLogoName(file.name);
      setFeedback(null);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'ლოგოს წაკითხვა ვერ მოხერხდა.',
      });
    }
  };

  const handleApply = async (kit: ChannelBrandKit) => {
    setApplyingId(kit.id);
    setFeedback(null);
    try {
      await onApplyBrandKit(kit);
      setFeedback({ type: 'ok', text: `გამოყენებულია არხის შაბლონი „${kit.name}“.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'შაბლონის გამოყენება ვერ მოხერხდა.',
      });
    } finally {
      setApplyingId(null);
    }
  };

  const handleUploadAsset = async (kind: 'watermark' | 'intro' | 'outro', file: File) => {
    setUploadingKind(kind);
    setFeedback(null);
    try {
      await onUploadBrandingAsset(kind, file);
      setFeedback({
        type: 'ok',
        text:
          kind === 'watermark'
            ? `არხის ლოგო მიბმულია: ${file.name}`
            : kind === 'intro'
              ? `ინტრო კლიპი მიბმულია: ${file.name}`
              : `აუტრო კლიპი მიბმულია: ${file.name}`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'ფაილის ატვირთვა ვერ მოხერხდა.',
      });
    } finally {
      setUploadingKind(null);
    }
  };

  const handleDeleteAsset = async (kind: 'watermark' | 'intro' | 'outro') => {
    setUploadingKind(kind);
    setFeedback(null);
    try {
      await onDeleteBrandingAsset(kind);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'წაშლა ვერ მოხერხდა.',
      });
    } finally {
      setUploadingKind(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-5 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f141e] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b0f17]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-teal-500/15 border border-teal-500/30 flex items-center justify-center text-teal-600 dark:text-teal-400 shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                არხის ბრენდ-შაბლონები და ვიდეო ბრენდინგი
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                შეინახეთ ხმები, მიქსი და ლოგო ერთ კლიკზე გამოსაყენებლად · დაამატეთ ლოგო, ინტრო და აუტრო
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="დახურვა"
            className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {feedback && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs border ${
                feedback.type === 'ok'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                  : 'bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Section 1: Active Job Video Branding (Watermark + Intro + Outro) */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  მიმდინარე პროექტის ვიდეო ბრენდინგი
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  ავტომატურად დაიდება და მიებმება საბოლოო MP4 რენდერის დროს
                </p>
              </div>
              {!activeJob && (
                <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  ჯერ ჩატვირთეთ ვიდეო
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Watermark Logo */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0d121b] p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <ImageIcon className="w-3.5 h-3.5 text-teal-500" />
                    არხის ლოგო (PNG)
                  </span>
                  {activeJob?.hasWatermark && (
                    <button
                      type="button"
                      disabled={uploadingKind !== null}
                      onClick={() => void handleDeleteAsset('watermark')}
                      className="text-slate-400 hover:text-red-500 transition-colors"
                      title="ლოგოს წაშლა"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {activeJob?.hasWatermark ? (
                  <div className="flex items-center gap-2.5 rounded-lg bg-slate-100 dark:bg-slate-900 p-2 border border-slate-200 dark:border-slate-800">
                    <img
                      src={`/api/file/${activeJob.jobId}/watermark?t=${encodeURIComponent(activeJob.watermarkName || '1')}`}
                      alt="Watermark"
                      className="w-9 h-9 object-contain rounded bg-black/20 p-0.5 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-medium text-slate-800 dark:text-slate-200 truncate">
                        {activeJob.watermarkName || 'logo.png'}
                      </div>
                      <button
                        type="button"
                        disabled={!activeJob || uploadingKind !== null}
                        onClick={() => wmInputRef.current?.click()}
                        className="text-[10px] text-teal-600 dark:text-teal-400 hover:underline"
                      >
                        შეცვლა
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={!activeJob || uploadingKind !== null}
                    onClick={() => wmInputRef.current?.click()}
                    className="w-full min-h-[42px] rounded-lg border border-dashed border-slate-300 dark:border-slate-700 hover:border-teal-500 text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center justify-center gap-1.5 disabled:opacity-45 transition-colors"
                  >
                    {uploadingKind === 'watermark' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    ლოგოს ატვირთვა
                  </button>
                )}
                <input
                  ref={wmInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void handleUploadAsset('watermark', f);
                  }}
                />
              </div>

              {/* Intro Clip */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0d121b] p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <Film className="w-3.5 h-3.5 text-indigo-500" />
                    ინტრო (დასაწყისი)
                  </span>
                  {activeJob?.hasIntroVideo && (
                    <button
                      type="button"
                      disabled={uploadingKind !== null}
                      onClick={() => void handleDeleteAsset('intro')}
                      className="text-slate-400 hover:text-red-500 transition-colors"
                      title="ინტროს წაშლა"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {activeJob?.hasIntroVideo ? (
                  <div className="rounded-lg bg-indigo-500/10 border border-indigo-500/25 px-2.5 py-2">
                    <div className="text-[11px] font-medium text-indigo-700 dark:text-indigo-300 truncate">
                      {activeJob.introVideoName || 'intro.mp4'}
                    </div>
                    <button
                      type="button"
                      disabled={!activeJob || uploadingKind !== null}
                      onClick={() => introInputRef.current?.click()}
                      className="text-[10px] text-indigo-600 dark:text-indigo-400 hover:underline mt-0.5"
                    >
                      სხვა კლიპის არჩევა
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={!activeJob || uploadingKind !== null}
                    onClick={() => introInputRef.current?.click()}
                    className="w-full min-h-[42px] rounded-lg border border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-500 text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center justify-center gap-1.5 disabled:opacity-45 transition-colors"
                  >
                    {uploadingKind === 'intro' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    ინტრო MP4 (≤60წმ)
                  </button>
                )}
                <input
                  ref={introInputRef}
                  type="file"
                  accept="video/mp4,video/quicktime,video/webm,video/x-matroska"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void handleUploadAsset('intro', f);
                  }}
                />
              </div>

              {/* Outro Clip */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0d121b] p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <Film className="w-3.5 h-3.5 text-amber-500" />
                    აუტრო (დასასრული)
                  </span>
                  {activeJob?.hasOutroVideo && (
                    <button
                      type="button"
                      disabled={uploadingKind !== null}
                      onClick={() => void handleDeleteAsset('outro')}
                      className="text-slate-400 hover:text-red-500 transition-colors"
                      title="აუტროს წაშლა"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {activeJob?.hasOutroVideo ? (
                  <div className="rounded-lg bg-amber-500/10 border border-amber-500/25 px-2.5 py-2">
                    <div className="text-[11px] font-medium text-amber-700 dark:text-amber-300 truncate">
                      {activeJob.outroVideoName || 'outro.mp4'}
                    </div>
                    <button
                      type="button"
                      disabled={!activeJob || uploadingKind !== null}
                      onClick={() => outroInputRef.current?.click()}
                      className="text-[10px] text-amber-600 dark:text-amber-400 hover:underline mt-0.5"
                    >
                      სხვა კლიპის არჩევა
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={!activeJob || uploadingKind !== null}
                    onClick={() => outroInputRef.current?.click()}
                    className="w-full min-h-[42px] rounded-lg border border-dashed border-slate-300 dark:border-slate-700 hover:border-amber-500 text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center justify-center gap-1.5 disabled:opacity-45 transition-colors"
                  >
                    {uploadingKind === 'outro' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    აუტრო MP4 (≤60წმ)
                  </button>
                )}
                <input
                  ref={outroInputRef}
                  type="file"
                  accept="video/mp4,video/quicktime,video/webm,video/x-matroska"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void handleUploadAsset('outro', f);
                  }}
                />
              </div>
            </div>

            {/* Watermark Placement Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  ლოგოს კუთხე
                </label>
                <select
                  value={wmPosition}
                  onChange={(e) =>
                    onChangeSettings({ watermarkPosition: e.target.value as WatermarkPosition })
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  {POSITION_OPTIONS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  <span>გამჭვირვალობა</span>
                  <span className="font-mono text-slate-700 dark:text-slate-200">
                    {Math.round(wmOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={100}
                  step={5}
                  value={Math.round(wmOpacity * 100)}
                  onChange={(e) => onChangeSettings({ watermarkOpacity: Number(e.target.value) / 100 })}
                  className="w-full accent-teal-500"
                />
              </div>
              <div>
                <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  <span>ლოგოს ზომა</span>
                  <span className="font-mono text-slate-700 dark:text-slate-200">
                    {Math.round(wmScale * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={7}
                  max={24}
                  step={1}
                  value={Math.round(wmScale * 100)}
                  onChange={(e) => onChangeSettings({ watermarkScale: Number(e.target.value) / 100 })}
                  className="w-full accent-teal-500"
                />
              </div>
            </div>
          </section>

          {/* Section 2: Save Current Studio Settings as a Channel Brand Kit */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0d121b] p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <BookmarkPlus className="w-3.5 h-3.5 text-teal-500" />
              მიმდინარე პარამეტრების შენახვა ბრენდ-შაბლონად
            </h3>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={kitName}
                onChange={(e) => setKitName(e.target.value)}
                placeholder="მაგ: ჩემი YouTube არხი, TikTok ახალი ამბები..."
                className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
              />
              <button
                type="button"
                onClick={() => kitLogoInputRef.current?.click()}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 shrink-0"
              >
                <ImageIcon className="w-3.5 h-3.5 text-teal-500" />
                {kitLogoName ? `ლოგო: ${kitLogoName.slice(0, 14)}` : '+ ლოგო შაბლონში'}
              </button>
              <input
                ref={kitLogoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void handlePickKitLogo(f);
                }}
              />
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveKit()}
                className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 shrink-0 transition-colors"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                შენახვა
              </button>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              ინახავს სპიკერის ხმებს ({speakerChannels.length} არხი), მიქსის და მასტერინგის რეჟიმს ({settings.masteringPreset}),
              ლოგოს განლაგებას და სურვილისამებრ არხის ლოგოს.
            </p>
          </section>

          {/* Section 3: Saved Channel Brand Kits */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                შენახული არხის შაბლონები ({kits.length})
              </h3>
            </div>

            {kits.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                ჯერ შენახული ბრენდ-შაბლონი არ გაქვთ. შეინახეთ თქვენი არხის ხმები და მიქსი ზემოთ.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {kits.map((kit) => (
                  <div
                    key={kit.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start gap-3">
                      {kit.logoDataUrl ? (
                        <img
                          src={kit.logoDataUrl}
                          alt={kit.name}
                          className="w-10 h-10 rounded-lg object-contain bg-black/20 border border-slate-200 dark:border-slate-700 p-1 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-teal-500/10 border border-teal-500/20 flex items-center justify-center text-teal-600 dark:text-teal-400 shrink-0">
                          <Layers className="w-4 h-4" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {kit.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                          {kit.speakerChannels.length} ხმა · {kit.mixMode} · {kit.masteringPreset}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setKits(deleteBrandKit(kit.id))}
                        className="text-slate-400 hover:text-red-500 transition-colors p-1"
                        title="შაბლონის წაშლა"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={applyingId !== null}
                      onClick={() => void handleApply(kit)}
                      className="w-full min-h-[38px] rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 hover:opacity-90 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50 transition-opacity"
                    >
                      {applyingId === kit.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      გამოყენება ამ პროექტზე
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
