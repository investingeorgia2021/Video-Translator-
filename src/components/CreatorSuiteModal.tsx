import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Film,
  Globe,
  Languages,
  Layers,
  Loader2,
  Mic,
  Music,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Share2,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Users,
  Video,
  X,
  Youtube,
} from 'lucide-react';
import {
  DIRECTOR_PRESETS,
  EMOTION_SPECS,
  STUDIO_MUSIC_TRACKS,
  formatTimecode,
  type BatchQueueItem,
  type CommunityVoicePreset,
  type CreatorSuiteTab,
  type DirectorPresetSpec,
  type HealthResponse,
  type MasteringPresetId,
  type PodcastDialogueLine,
  type ReviewPackage,
  type Segment,
  type ShortsStyleId,
  type SpeakerChannel,
  type StudioMusicTrackId,
  type TargetLanguageCode,
  type YouTubePackResult,
} from '../shared/dubsync';
import { normalizeGeorgianForTts } from '../shared/georgianNormalizer';
import { loadBatchQueue, saveBatchQueue } from '../utils/batchQueueStore';
import {
  loadCommunityVoices,
  publishCommunityVoice,
  removeUserCommunityVoice,
} from '../utils/communityVoicesStore';

interface CreatorSuiteModalProps {
  open: boolean;
  initialTab: CreatorSuiteTab;
  onClose: () => void;
  health: HealthResponse | null;
  activeJobId: string | null;
  activeJobDuration: number;
  projectTitle: string;
  segments: Segment[];
  speakerChannels: SpeakerChannel[];
  targetLang: TargetLanguageCode;
  hasMp4: boolean;
  hasAudioOutput: boolean;
  onApplyNormalizedTts: (updates: Array<{ id: number; tts_text: string }>) => void;
  onLoadPodcastIntoStudio: (lines: PodcastDialogueLine[]) => void;
  onApplyDirectorPreset: (preset: DirectorPresetSpec, masteringPreset?: MasteringPresetId) => void;
  onApplyCommunityVoice: (preset: CommunityVoicePreset) => void;
  onOpenShareToken: (token: string) => void;
}

const SUITE_TABS: Array<{ id: CreatorSuiteTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'shorts', label: 'Shorts 9:16', icon: Film },
  { id: 'podcast', label: '2-კაციანი პოდკასტი', icon: Radio },
  { id: 'normalizer', label: 'ქართ. ნორმალიზაცია', icon: Languages },
  { id: 'presets', label: 'პრესეტები & ხმები', icon: Users },
  { id: 'music', label: 'ფონური მუსიკა', icon: Music },
  { id: 'batch', label: 'Batch რიგი', icon: Layers },
  { id: 'youtube_pack', label: 'YouTube პაკეტი', icon: Youtube },
  { id: 'share_review', label: 'Before/After & Review', icon: Share2 },
  { id: 'lipsync', label: 'Lip-Sync', icon: Video },
];

export const CreatorSuiteModal: React.FC<CreatorSuiteModalProps> = ({
  open,
  initialTab,
  onClose,
  health,
  activeJobId,
  activeJobDuration,
  projectTitle,
  segments,
  speakerChannels,
  targetLang,
  hasMp4,
  hasAudioOutput,
  onApplyNormalizedTts,
  onLoadPodcastIntoStudio,
  onApplyDirectorPreset,
  onApplyCommunityVoice,
  onOpenShareToken,
}) => {
  const [tab, setTab] = useState<CreatorSuiteTab>(initialTab);
  const [toast, setToast] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const audioPreviewRef = useRef<HTMLAudioElement | null>(null);
  const [previewPlayingKey, setPreviewPlayingKey] = useState('');

  // Shorts 9:16 state
  const [shortStart, setShortStart] = useState(0);
  const [shortEnd, setShortEnd] = useState(30);
  const [shortStyle, setShortStyle] = useState<ShortsStyleId>('hormozi_gold');
  const [shortLayout, setShortLayout] = useState<'blur_fill' | 'center_crop'>('blur_fill');
  const [exportingShort, setExportingShort] = useState(false);
  const [previewWordIdx, setPreviewWordIdx] = useState(0);

  // Podcast generator state
  const [podTopic, setPodTopic] = useState('');
  const [podStyle, setPodStyle] = useState<'conversation' | 'debate' | 'interview' | 'explainer'>('conversation');
  const [podMinutes, setPodMinutes] = useState(2);
  const [hostA, setHostA] = useState('გიორგი');
  const [hostB, setHostB] = useState('ეკა');
  const [podLoading, setPodLoading] = useState(false);
  const [podLines, setPodLines] = useState<PodcastDialogueLine[]>([]);

  // Normalizer state
  const [normLoadingAi, setNormLoadingAi] = useState(false);
  const [aiNormalized, setAiNormalized] = useState<Array<{ id: number; tts_text: string }> | null>(null);
  const [normTestInput, setNormTestInput] = useState(
    '2026 წ. კომპანიამ დახარჯა $1,250 და გაზარდა მოგება 35%-ით, მაგ. თბილისში და ა.შ.',
  );

  // Community & Director Presets state
  const [communityVoices, setCommunityVoices] = useState<CommunityVoicePreset[]>(() => loadCommunityVoices());
  const [communityCat, setCommunityCat] = useState<string>('all');
  const [pubTitle, setPubTitle] = useState('');
  const [pubDesc, setPubDesc] = useState('');
  const [pubCategory, setPubCategory] = useState<CommunityVoicePreset['category']>('podcast');

  // Music Auto-Ducking state
  const [selectedTrack, setSelectedTrack] = useState<StudioMusicTrackId>('warm_pad');
  const [musicVolume, setMusicVolume] = useState(0.24);
  const [duckAmount, setDuckAmount] = useState(0.7);
  const [customMusicFile, setCustomMusicFile] = useState<File | null>(null);
  const [customVoiceFile, setCustomVoiceFile] = useState<File | null>(null);
  const [mixingMusic, setMixingMusic] = useState(false);

  // Batch queue state
  const [batchItems, setBatchItems] = useState<BatchQueueItem[]>(() => loadBatchQueue());
  const [batchTitle, setBatchTitle] = useState('');
  const [batchText, setBatchText] = useState('');
  const [batchRunning, setBatchRunning] = useState(false);
  const batchCancelRef = useRef(false);

  // YouTube Pack state
  const [ytLoading, setYtLoading] = useState(false);
  const [ytPack, setYtPack] = useState<YouTubePackResult | null>(null);
  const [copiedKey, setCopiedKey] = useState('');

  // Share / Review state
  const [shareMode, setShareMode] = useState<'share' | 'review'>('review');
  const [shareLoading, setShareLoading] = useState(false);
  const [sharePkg, setSharePkg] = useState<ReviewPackage | null>(null);

  // Lip-Sync state
  const [lsVideoUrl, setLsVideoUrl] = useState('');
  const [lsAudioUrl, setLsAudioUrl] = useState('');
  const [lsSubmitting, setLsSubmitting] = useState(false);
  const [lsResult, setLsResult] = useState<{ id: string; status: string } | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setErrorMsg('');
      const maxD = Math.max(5, Math.round(activeJobDuration || 30));
      setShortStart(0);
      setShortEnd(Math.min(30, maxD));
    }
  }, [open, initialTab, activeJobDuration]);

  useEffect(() => {
    saveBatchQueue(batchItems);
  }, [batchItems]);

  // Animated karaoke word cycling in the 9:16 live preview box
  useEffect(() => {
    if (!open || tab !== 'shorts') return;
    const id = window.setInterval(() => {
      setPreviewWordIdx((prev) => (prev + 1) % 6);
    }, 520);
    return () => window.clearInterval(id);
  }, [open, tab]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 2400);
  };

  const copyText = (text: string, key: string) => {
    void navigator.clipboard.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((c) => (c === key ? '' : c)), 1600);
  };

  const stopPreview = () => {
    if (audioPreviewRef.current) {
      audioPreviewRef.current.pause();
      audioPreviewRef.current = null;
    }
    setPreviewPlayingKey('');
  };

  const playBlobPreview = async (key: string, fetcher: () => Promise<Blob>) => {
    if (previewPlayingKey === key) {
      stopPreview();
      return;
    }
    stopPreview();
    setErrorMsg('');
    setPreviewPlayingKey(key);
    try {
      const blob = await fetcher();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioPreviewRef.current = audio;
      audio.onended = () => {
        URL.revokeObjectURL(url);
        setPreviewPlayingKey('');
      };
      await audio.play();
    } catch (err) {
      setPreviewPlayingKey('');
      setErrorMsg(err instanceof Error ? err.message : 'აუდიო პრევიუ ვერ ჩაირთო.');
    }
  };

  const deterministicDiffs = useMemo(() => {
    return segments
      .map((s) => {
        const res = normalizeGeorgianForTts(s.tts_text || s.text);
        return { id: s.id, before: s.tts_text || s.text, after: res.text, changes: res.changesCount };
      })
      .filter((x) => x.changes > 0);
  }, [segments]);

  const sampleNormPreview = useMemo(() => normalizeGeorgianForTts(normTestInput), [normTestInput]);

  if (!open) return null;

  // Handlers
  const handleExportShort = async () => {
    if (!activeJobId) {
      setErrorMsg('9:16 ექსპორტისთვის ჯერ დაასრულეთ ვიდეოს დუბლირება სტუდიაში.');
      return;
    }
    setExportingShort(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/shorts/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId: activeJobId,
          startSec: shortStart,
          endSec: shortEnd,
          styleId: shortStyle,
          layoutMode: shortLayout,
          segments: segments.map((s) => ({ start: s.start, end: s.end, text: s.text })),
        }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || 'ექსპორტი ვერ მოხერხდა.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `dubsync_short_${shortStyle}.mp4`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('9:16 ვიდეო ჩამოიტვირთა!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ექსპორტის შეცდომა.');
    } finally {
      setExportingShort(false);
    }
  };

  const handleGeneratePodcast = async () => {
    setPodLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/podcast/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: podTopic,
          style: podStyle,
          targetMinutes: podMinutes,
          hostAName: hostA,
          hostBName: hostB,
          targetLang,
        }),
      });
      const data = (await res.json()) as { lines?: PodcastDialogueLine[]; error?: string };
      if (!res.ok || !data.lines) throw new Error(data.error || 'გენერაცია ვერ მოხერხდა.');
      setPodLines(data.lines);
      showToast(`შეიქმნა ${data.lines.length} რეპლიკა!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'პოდკასტის შეცდომა.');
    } finally {
      setPodLoading(false);
    }
  };

  const handleAiPolishNormalization = async () => {
    if (segments.length === 0) {
      setErrorMsg('სეგმენტების სია ცარიელია.');
      return;
    }
    setNormLoadingAi(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/normalize/georgian', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          useAi: true,
          items: segments.slice(0, 60).map((s) => ({ id: s.id, text: s.text })),
        }),
      });
      const data = (await res.json()) as { items?: Array<{ id: number; tts_text: string }>; error?: string };
      if (!res.ok || !data.items) throw new Error(data.error || 'AI ნორმალიზაცია ვერ მოხერხდა.');
      setAiNormalized(data.items);
      showToast('AI ფონეტიკური ნორმალიზაცია მზადაა!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'შეცდომა.');
    } finally {
      setNormLoadingAi(false);
    }
  };

  const handleMixAutoDuck = async () => {
    setMixingMusic(true);
    setErrorMsg('');
    try {
      const form = new FormData();
      if (customVoiceFile) form.append('voiceFile', customVoiceFile);
      else if (activeJobId) form.append('jobId', activeJobId);
      if (customMusicFile) form.append('musicFile', customMusicFile);
      form.append('trackId', selectedTrack);
      form.append('musicVolume', String(musicVolume));
      form.append('duckAmount', String(duckAmount));

      const res = await fetch('/api/music/mix', { method: 'POST', body: form });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || 'მიქსირება ვერ მოხერხდა.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'dubsync_autoduck_mix.mp3';
      a.click();
      URL.revokeObjectURL(url);
      showToast('Auto-Ducking მიქსი ჩამოიტვირთა!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'შეცდომა.');
    } finally {
      setMixingMusic(false);
    }
  };

  const handleAddBatchItem = () => {
    if (!batchText.trim()) return;
    const item: BatchQueueItem = {
      id: `batch_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      title: batchTitle.trim() || `პროექტი #${batchItems.length + 1}`,
      rawText: batchText.trim(),
      timingMode: 'sequential',
      status: 'queued',
      progress: 0,
      createdAtMs: Date.now(),
    };
    setBatchItems((prev) => [item, ...prev]);
    setBatchTitle('');
    setBatchText('');
  };

  const handleRunBatchQueue = async () => {
    const queued = batchItems.filter((i) => i.status === 'queued' || i.status === 'error');
    if (queued.length === 0) return;
    batchCancelRef.current = false;
    setBatchRunning(true);
    setErrorMsg('');

    for (const item of queued) {
      if (batchCancelRef.current) break;
      setBatchItems((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, status: 'running', progress: 12, error: undefined } : x)),
      );
      try {
        const startRes = await fetch('/api/audio-from-json', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            rawText: item.rawText,
            inputFormat: 'auto',
            timingMode: item.timingMode,
            pauseBetweenMs: 420,
            maxAtempo: 1.25,
            speakerChannels,
            ttsEngine: speakerChannels[0]?.ttsEngine || 'edge',
            voice: speakerChannels[0]?.voice || 'ka-GE-GiorgiNeural',
            rate: speakerChannels[0]?.rate || 0,
            pitch: speakerChannels[0]?.pitch || 0,
            title: item.title,
            targetLang,
            masteringPreset: 'broadcast_14',
          }),
        });
        const startData = (await startRes.json()) as { jobId?: string; error?: string };
        if (!startRes.ok || !startData.jobId) {
          throw new Error(startData.error || 'სერიული გაშვება ვერ დაიწყო.');
        }
        const jobId = startData.jobId;
        let done = false;
        for (let attempt = 0; attempt < 90; attempt++) {
          await new Promise((r) => setTimeout(r, 1200));
          const stRes = await fetch(`/api/status/${encodeURIComponent(jobId)}`);
          const stData = (await stRes.json()) as { status?: string; progress?: number; error?: string };
          if (!stRes.ok) {
            throw new Error(stData.error || 'სტატუსის წაკითხვა ვერ მოხერხდა.');
          }
          if (stData.status === 'completed') {
            setBatchItems((prev) =>
              prev.map((x) => (x.id === item.id ? { ...x, status: 'done', progress: 100, jobId } : x)),
            );
            done = true;
            break;
          }
          if (stData.status === 'error') {
            throw new Error(stData.error || 'გახმოვანება ჩაიშალა.');
          }
          setBatchItems((prev) =>
            prev.map((x) =>
              x.id === item.id ? { ...x, progress: Math.max(15, Number(stData.progress) || 25), jobId } : x,
            ),
          );
        }
        if (!done) throw new Error('დროის ლიმიტი ამოიწურა.');
      } catch (err) {
        setBatchItems((prev) =>
          prev.map((x) =>
            x.id === item.id
              ? { ...x, status: 'error', error: err instanceof Error ? err.message : 'შეცდომა' }
              : x,
          ),
        );
      }
    }
    setBatchRunning(false);
    showToast('სერიული დამუშავება დასრულდა!');
  };

  const handleGenerateYouTubePack = async () => {
    setYtLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/youtube-pack/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: projectTitle || 'DubSync პროექტი',
          segments: segments.map((s) => ({ start: s.start, end: s.end, text: s.text })),
          targetLang,
        }),
      });
      const data = (await res.json()) as { pack?: YouTubePackResult; error?: string };
      if (!res.ok || !data.pack) throw new Error(data.error || 'გენერაცია ვერ მოხერხდა.');
      setYtPack(data.pack);
      showToast('YouTube / TikTok პაკეტი მზადაა!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'შეცდომა.');
    } finally {
      setYtLoading(false);
    }
  };

  const handleCreateShareLink = async () => {
    if (!activeJobId) {
      setErrorMsg('ჯერ დაასრულეთ ვიდეოს ან აუდიოს გენერაცია ბმულის შესაქმნელად.');
      return;
    }
    setShareLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/share/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId: activeJobId, title: projectTitle, mode: shareMode }),
      });
      const data = (await res.json()) as { pkg?: ReviewPackage; error?: string };
      if (!res.ok || !data.pkg) throw new Error(data.error || 'ბმული ვერ შეიქმნა.');
      setSharePkg(data.pkg);
      showToast('გასაზიარებელი ბმული მზადაა!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'შეცდომა.');
    } finally {
      setShareLoading(false);
    }
  };

  const handleSubmitLipSync = async () => {
    setLsSubmitting(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/lipsync/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoUrl: lsVideoUrl, audioUrl: lsAudioUrl }),
      });
      const data = (await res.json()) as { id?: string; status?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Lip-Sync ვერ გაიშვა.');
      setLsResult({ id: String(data.id || ''), status: String(data.status || 'PENDING') });
      showToast('Lip-Sync დავალება გაგზავნილია!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'შეცდომა.');
    } finally {
      setLsSubmitting(false);
    }
  };

  const handlePublishPreset = () => {
    if (!pubTitle.trim()) return;
    const baseCh = speakerChannels[0];
    const next = publishCommunityVoice({
      title: pubTitle.trim(),
      author: 'ჩემი სტუდია',
      category: pubCategory,
      voiceProfile: baseCh?.voiceProfile || 'man',
      baseVoice: baseCh?.voice === 'ka-GE-EkaNeural' ? 'ka-GE-EkaNeural' : 'ka-GE-GiorgiNeural',
      rate: baseCh?.rate || 0,
      pitch: baseCh?.pitch || 0,
      emotion: 'neutral',
      description: pubDesc.trim() || 'სტუდიური მორგებული ხმის პრესეტი.',
    });
    setCommunityVoices(next);
    setPubTitle('');
    setPubDesc('');
    showToast('პრესეტი დაემატა საერთო ბიბლიოთეკაში!');
  };

  const filteredCommunity =
    communityCat === 'all'
      ? communityVoices
      : communityVoices.filter((v) => v.category === communityCat);

  const shareUrl = sharePkg
    ? `${window.location.origin}${window.location.pathname}?${sharePkg.mode === 'review' ? 'review' : 'share'}=${sharePkg.token}`
    : '';

  const previewPhrase = segments[0]?.text || 'სტუდიური გახმოვანება ერთი ღილაკით';
  const previewWords = previewPhrase.split(/\s+/).slice(0, 6);

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-5xl max-h-[92vh] rounded-2xl border border-slate-900/12 dark:border-white/10 bg-[#f6f7fa] dark:bg-[#0d1118] text-slate-900 dark:text-slate-100 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-[#d8d0c0] dark:border-[#1c2333] bg-white/80 dark:bg-[#0a0e18] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#d4a853] to-[#b8862d] flex items-center justify-center text-[#0b0e15] shrink-0 shadow-[0_0_18px_rgba(212,168,83,0.3)]">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold truncate">კრეატორისა და ზრდის სტუდია</h2>
              <p className="text-[11px] text-[#7c7467] dark:text-[#8d97aa] truncate">
                Shorts, პოდკასტი, ნორმალიზაცია, პრესეტები, Auto-Ducking, Batch, YouTube პაკეტი & Review
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopPreview();
              onClose();
            }}
            className="w-8 h-8 rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] hover:border-[#d4a853] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Tabs */}
        <div className="px-3 sm:px-5 py-2 border-b border-[#d8d0c0] dark:border-[#1c2333] bg-[#eee9de] dark:bg-[#070a10] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {SUITE_TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  stopPreview();
                  setErrorMsg('');
                  setTab(t.id);
                }}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#d4a853] to-[#b8862d] text-[#0b0e15] shadow-[0_0_16px_rgba(212,168,83,0.3)]'
                    : 'text-[#5b5347] dark:text-[#99a3b5] hover:bg-white/60 dark:hover:bg-[#121826]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Feedback Banners */}
        {(toast || errorMsg) && (
          <div className="px-4 sm:px-6 pt-3">
            {toast && (
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{toast}</span>
              </div>
            )}
            {errorMsg && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-300">
                {errorMsg}
              </div>
            )}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {/* 1. SHORTS 9:16 */}
          {tab === 'shorts' && (
            <div className="grid grid-cols-1 md:grid-cols-5 gap-5">
              <div className="md:col-span-2 flex flex-col items-center">
                <div className="relative w-full max-w-[230px] aspect-[9/16] rounded-2xl border-2 border-[#d4a853]/40 bg-gradient-to-b from-[#111829] via-[#0c111d] to-[#06080d] overflow-hidden shadow-[0_12px_40px_rgba(0,0,0,0.45)] flex flex-col justify-center items-center p-4">
                  <div className="absolute top-3 left-3 text-[9px] font-mono px-2 py-0.5 rounded bg-black/60 text-[#f4d794]">
                    9:16 · 1080×1920
                  </div>
                  <div
                    className={`w-full rounded-lg border border-white/10 flex items-center justify-center text-[10px] text-white/50 ${
                      shortLayout === 'center_crop' ? 'h-full bg-white/5' : 'aspect-video bg-white/10'
                    }`}
                  >
                    ვიდეო კადრი ({shortLayout === 'center_crop' ? 'Crop' : 'Blur Fill'})
                  </div>
                  <div className="absolute bottom-12 inset-x-3 text-center">
                    <div
                      className={`inline-flex flex-wrap justify-center gap-1 leading-tight ${
                        shortStyle === 'cinema_box'
                          ? 'bg-black/80 px-2.5 py-1.5 rounded-lg'
                          : ''
                      }`}
                    >
                      {previewWords.map((w, idx) => (
                        <span
                          key={`${w}-${idx}`}
                          className={`text-sm font-extrabold transition-all duration-150 ${
                            shortStyle === 'hormozi_gold'
                              ? idx === previewWordIdx
                                ? 'text-[#f4d794] scale-110 drop-shadow-[0_0_8px_rgba(244,215,148,0.6)]'
                                : 'text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]'
                              : shortStyle === 'cinema_box'
                                ? idx === previewWordIdx
                                  ? 'text-[#f4d794]'
                                  : 'text-white/90'
                                : idx === previewWordIdx
                                  ? 'text-[#d4a853]'
                                  : 'text-white'
                          }`}
                        >
                          {w}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="md:col-span-3 space-y-4">
                <div>
                  <h3 className="text-sm font-bold">Reels / Shorts / TikTok ვერტიკალური ექსპორტი</h3>
                  <p className="text-xs text-[#6b6355] dark:text-[#98a2b3] mt-0.5">
                    ამოჭერით საუკეთესო მომენტი 9:16 ფორმატში და დაადეთ ანიმირებული ქართული სუბტიტრები.
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'hormozi_gold', label: 'VIP Gold Pop' },
                      { id: 'clean_minimal', label: 'Clean Minimal' },
                      { id: 'cinema_box', label: 'Cinema Box' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setShortStyle(st.id)}
                      className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition cursor-pointer ${
                        shortStyle === st.id
                          ? 'border-[#d4a853] bg-[#d4a853]/15 text-[#855c12] dark:text-[#f4d794]'
                          : 'border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16]'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setShortLayout('blur_fill')}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer ${
                      shortLayout === 'blur_fill'
                        ? 'border-[#d4a853] bg-[#d4a853]/15 text-[#855c12] dark:text-[#f4d794]'
                        : 'border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16]'
                    }`}
                  >
                    Blur Fill (სრული კადრი)
                  </button>
                  <button
                    type="button"
                    onClick={() => setShortLayout('center_crop')}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer ${
                      shortLayout === 'center_crop'
                        ? 'border-[#d4a853] bg-[#d4a853]/15 text-[#855c12] dark:text-[#f4d794]'
                        : 'border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16]'
                    }`}
                  >
                    Center Crop (მთლიანი ეკრანი)
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16] p-3.5">
                  <label className="space-y-1 text-xs">
                    <span className="text-[#6b6355] dark:text-[#98a2b3]">დაწყება (წმ)</span>
                    <input
                      type="number"
                      min={0}
                      max={Math.max(1, Math.floor(activeJobDuration || 600))}
                      value={shortStart}
                      onChange={(e) => setShortStart(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-transparent px-2.5 py-1.5 font-mono text-xs"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="text-[#6b6355] dark:text-[#98a2b3]">დასრულება (წმ)</span>
                    <input
                      type="number"
                      min={shortStart + 1}
                      max={Math.max(2, Math.ceil(activeJobDuration || 600))}
                      value={shortEnd}
                      onChange={(e) => setShortEnd(Math.max(shortStart + 1, Number(e.target.value) || shortStart + 15))}
                      className="w-full rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-transparent px-2.5 py-1.5 font-mono text-xs"
                    />
                  </label>
                </div>

                <button
                  type="button"
                  disabled={exportingShort || !hasMp4}
                  onClick={handleExportShort}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#d4a853] to-[#b8862d] px-4 py-3 text-xs font-bold text-[#0b0e15] shadow-[0_0_24px_rgba(212,168,83,0.3)] disabled:opacity-45 cursor-pointer"
                >
                  {exportingShort ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                  <span>
                    {exportingShort
                      ? 'მიმდინარეობს 9:16 რენდერი...'
                      : hasMp4
                        ? `ჩამოტვირთვა 9:16 MP4 (${Math.max(1, shortEnd - shortStart)} წმ)`
                        : 'ჯერ დაასრულეთ ვიდეოს დუბლირება'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* 2. 2-SPEAKER PODCAST GENERATOR */}
          {tab === 'podcast' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="text-xs space-y-1">
                  <span className="text-[#6b6355] dark:text-[#98a2b3]">წამყვანი 1 (ch1)</span>
                  <input
                    value={hostA}
                    onChange={(e) => setHostA(e.target.value)}
                    className="w-full rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16] px-3 py-2 text-xs"
                  />
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-[#6b6355] dark:text-[#98a2b3]">წამყვანი 2 (ch2)</span>
                  <input
                    value={hostB}
                    onChange={(e) => setHostB(e.target.value)}
                    className="w-full rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16] px-3 py-2 text-xs"
                  />
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-[#6b6355] dark:text-[#98a2b3]">ფორმატი</span>
                  <select
                    value={podStyle}
                    onChange={(e) => setPodStyle(e.target.value as typeof podStyle)}
                    className="w-full rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16] px-3 py-2 text-xs"
                  >
                    <option value="conversation">თავისუფალი საუბარი</option>
                    <option value="interview">ინტერვიუ</option>
                    <option value="debate">დებატები</option>
                    <option value="explainer">სასწავლო განხილვა</option>
                  </select>
                </label>
                <label className="text-xs space-y-1">
                  <span className="text-[#6b6355] dark:text-[#98a2b3]">ხანგრძლივობა (~წთ)</span>
                  <select
                    value={podMinutes}
                    onChange={(e) => setPodMinutes(Number(e.target.value))}
                    className="w-full rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16] px-3 py-2 text-xs"
                  >
                    <option value={1}>1 წუთი</option>
                    <option value={2}>2 წუთი</option>
                    <option value={3}>3 წუთი</option>
                    <option value={4}>4 წუთი</option>
                  </select>
                </label>
              </div>

              <textarea
                rows={4}
                value={podTopic}
                onChange={(e) => setPodTopic(e.target.value)}
                placeholder="ჩასვით სტატია, გაკვეთილის ჩანაწერები ან თემა (მაგ: „როგორ შეცვალა ხელოვნურმა ინტელექტმა მცირე ბიზნესი საქართველოში 2026 წელს“)..."
                className="w-full rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16] p-3 text-xs leading-relaxed outline-none focus:border-[#d4a853]"
              />

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={podLoading || podTopic.trim().length < 10}
                  onClick={handleGeneratePodcast}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#d4a853] to-[#b8862d] px-4 py-2.5 text-xs font-bold text-[#0b0e15] disabled:opacity-45 cursor-pointer"
                >
                  {podLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  <span>{podLoading ? 'დიალოგი იქმნება...' : '2-კაციანი პოდკასტის გენერაცია'}</span>
                </button>
                {podLines.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onLoadPodcastIntoStudio(podLines);
                      onClose();
                    }}
                    className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                  >
                    <Mic className="w-4 h-4" />
                    <span>ჩატვირთვა სტუდიაში ({podLines.length} რეპლიკა)</span>
                  </button>
                )}
              </div>

              {podLines.length > 0 && (
                <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                  {podLines.map((ln) => (
                    <div
                      key={ln.id}
                      className={`rounded-xl border p-3 text-xs ${
                        ln.channelId === 'ch1'
                          ? 'border-[#d4a853]/35 bg-[#d4a853]/5'
                          : 'border-sky-500/30 bg-sky-500/5'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-bold">{ln.speaker} ({ln.channelId})</span>
                        <span className="text-[10px] font-mono opacity-70">
                          {EMOTION_SPECS.find((e) => e.id === ln.emotion)?.shortKa || ln.emotion} · პაუზა {ln.pauseAfterMs}ms
                        </span>
                      </div>
                      <p className="leading-relaxed">{ln.text}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 3. SMART GEORGIAN NORMALIZER */}
          {tab === 'normalizer' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16] p-4 space-y-2.5">
                <div className="text-xs font-bold">სწრაფი შემოწმება (რიცხვები, ვალუტა, თარიღები, აბრევიატურები)</div>
                <textarea
                  rows={2}
                  value={normTestInput}
                  onChange={(e) => setNormTestInput(e.target.value)}
                  className="w-full rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-transparent p-2.5 text-xs"
                />
                <div className="rounded-lg bg-[#d4a853]/10 border border-[#d4a853]/30 p-2.5 text-xs leading-relaxed">
                  <span className="font-bold text-[#855c12] dark:text-[#f4d794]">TTS წაკითხვა: </span>
                  {sampleNormPreview.text}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold">
                  პროექტში ნაპოვნი ცვლილებები: {deterministicDiffs.length} სეგმენტი
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={deterministicDiffs.length === 0}
                    onClick={() => {
                      onApplyNormalizedTts(deterministicDiffs.map((d) => ({ id: d.id, tts_text: d.after })));
                      showToast(`განახლდა ${deterministicDiffs.length} სეგმენტის tts_text!`);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#d4a853] to-[#b8862d] px-3.5 py-2 text-xs font-bold text-[#0b0e15] disabled:opacity-45 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>ავტო-ნორმალიზაცია (0 API)</span>
                  </button>
                  <button
                    type="button"
                    disabled={normLoadingAi || segments.length === 0}
                    onClick={handleAiPolishNormalization}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4a853]/50 bg-[#d4a853]/10 px-3.5 py-2 text-xs font-bold text-[#855c12] dark:text-[#f4d794] disabled:opacity-45 cursor-pointer"
                  >
                    {normLoadingAi ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    <span>AI ფონეტიკური დამუშავება</span>
                  </button>
                </div>
              </div>

              {aiNormalized && aiNormalized.length > 0 && (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      AI-ს მიერ დამუშავებული ვერსია ({aiNormalized.length} სტრიქონი)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onApplyNormalizedTts(aiNormalized);
                        setAiNormalized(null);
                        showToast('AI tts_text გამოყენებულია!');
                      }}
                      className="rounded-lg bg-emerald-600 text-white px-3 py-1 text-[11px] font-bold cursor-pointer"
                    >
                      ყველას შენახვა
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                {deterministicDiffs.length === 0 ? (
                  <div className="text-xs text-[#7c7467] dark:text-[#8c96a8] py-4 text-center">
                    აქტიურ სეგმენტებში ციფრები ან შემოკლებები არ მოიძებნა.
                  </div>
                ) : (
                  deterministicDiffs.map((d) => (
                    <div key={d.id} className="rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16] p-3 text-xs space-y-1">
                      <div className="font-mono text-[10px] text-[#855c12] dark:text-[#e8c474]">#{d.id} · {d.changes} ცვლილება</div>
                      <div className="opacity-65 line-through">{d.before}</div>
                      <div className="font-medium text-emerald-700 dark:text-emerald-300">{d.after}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 4. DIRECTOR PRESETS & COMMUNITY VOICES */}
          {tab === 'presets' && (
            <div className="space-y-6">
              <div className="space-y-2.5">
                <h3 className="text-sm font-bold">მზა დიქტორული პრესეტები (1-კლიკით)</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {DIRECTOR_PRESETS.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16] p-3.5 space-y-2 flex flex-col justify-between"
                    >
                      <div>
                        <div className="text-xs font-bold text-[#855c12] dark:text-[#f4d794]">{p.titleKa}</div>
                        <div className="text-[10px] opacity-65">{p.subtitleKa}</div>
                        <p className="text-[11px] mt-1 leading-snug opacity-85">{p.descriptionKa}</p>
                      </div>
                      <div className="flex gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            playBlobPreview(`dir_${p.id}`, async () => {
                              const res = await fetch('/api/tts-preview', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  text: 'გამარჯობა! ეს არის სტუდიური დიქტორის პრესეტის ნიმუში.',
                                  ttsEngine: 'edge',
                                  voice: p.voiceProfile === 'woman' || p.voiceProfile === 'old_woman' ? 'ka-GE-EkaNeural' : 'ka-GE-GiorgiNeural',
                                  rate: p.rate,
                                  pitch: p.pitch,
                                  voiceProfile: p.voiceProfile,
                                  emotion: p.emotion,
                                  targetLang: 'ka',
                                }),
                              });
                              if (!res.ok) throw new Error('პრევიუ ვერ ჩაირთო.');
                              return res.blob();
                            })
                          }
                          className="inline-flex items-center justify-center rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] px-2.5 py-1.5 text-[11px] cursor-pointer"
                        >
                          {previewPlayingKey === `dir_${p.id}` ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onApplyDirectorPreset(p, p.masteringPreset);
                            showToast(`გამოყენებულია: ${p.titleKa}`);
                          }}
                          className="flex-1 rounded-lg bg-[#d4a853]/15 hover:bg-[#d4a853]/25 border border-[#d4a853]/35 px-2.5 py-1.5 text-[11px] font-bold text-[#855c12] dark:text-[#f4d794] cursor-pointer"
                        >
                          გამოყენება
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-3 border-t border-[#d8d0c0] dark:border-[#1c2333] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold flex items-center gap-1.5">
                    <Globe className="w-4 h-4 text-[#d4a853]" />
                    <span>საერთო ხმების ბიბლიოთეკა (Community Voices)</span>
                  </h3>
                  <div className="flex flex-wrap gap-1">
                    {['all', 'news', 'story', 'promo', 'podcast', 'education'].map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setCommunityCat(c)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                          communityCat === c
                            ? 'bg-[#d4a853] text-[#0b0e15]'
                            : 'bg-white dark:bg-[#090d16] border border-[#d8d0c0] dark:border-[#242c3e]'
                        }`}
                      >
                        {c === 'all' ? 'ყველა' : c}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {filteredCommunity.map((v) => (
                    <div key={v.id} className="rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16] p-3 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold">{v.title}</div>
                          <div className="text-[10px] opacity-60">{v.author} · {v.category}</div>
                        </div>
                        {v.isUserPublished && (
                          <button
                            type="button"
                            onClick={() => setCommunityVoices(removeUserCommunityVoice(v.id))}
                            className="text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] opacity-80 leading-snug">{v.description}</p>
                      <button
                        type="button"
                        onClick={() => {
                          onApplyCommunityVoice(v);
                          showToast(`არხზე დაყენდა: ${v.title}`);
                        }}
                        className="w-full rounded-lg border border-[#d4a853]/35 bg-[#d4a853]/10 py-1.5 text-[11px] font-bold text-[#855c12] dark:text-[#f4d794] cursor-pointer"
                      >
                        გამოყენება არხზე
                      </button>
                    </div>
                  ))}
                </div>

                {/* Publish current active channel as preset */}
                <div className="rounded-xl border border-dashed border-[#d4a853]/45 bg-[#d4a853]/5 p-3.5 flex flex-wrap gap-2 items-center">
                  <input
                    value={pubTitle}
                    onChange={(e) => setPubTitle(e.target.value)}
                    placeholder="ახალი პრესეტის სახელი..."
                    className="flex-1 min-w-[140px] rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#080c14] px-2.5 py-1.5 text-xs"
                  />
                  <input
                    value={pubDesc}
                    onChange={(e) => setPubDesc(e.target.value)}
                    placeholder="მოკლე აღწერა..."
                    className="flex-1 min-w-[140px] rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#080c14] px-2.5 py-1.5 text-xs"
                  />
                  <select
                    value={pubCategory}
                    onChange={(e) => setPubCategory(e.target.value as CommunityVoicePreset['category'])}
                    className="rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#080c14] px-2 py-1.5 text-xs"
                  >
                    <option value="podcast">podcast</option>
                    <option value="news">news</option>
                    <option value="story">story</option>
                    <option value="promo">promo</option>
                    <option value="education">education</option>
                  </select>
                  <button
                    type="button"
                    disabled={!pubTitle.trim()}
                    onClick={handlePublishPreset}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#d4a853] text-[#0b0e15] px-3 py-1.5 text-xs font-bold disabled:opacity-45 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>გაზიარება</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 5. SMART MUSIC & AUTO-DUCKING */}
          {tab === 'music' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {STUDIO_MUSIC_TRACKS.map((tr) => (
                  <div
                    key={tr.id}
                    onClick={() => {
                      setSelectedTrack(tr.id);
                      setCustomMusicFile(null);
                    }}
                    className={`rounded-xl border p-3.5 cursor-pointer transition space-y-1.5 ${
                      selectedTrack === tr.id && !customMusicFile
                        ? 'border-[#d4a853] bg-[#d4a853]/10'
                        : 'border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold">{tr.titleKa}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void playBlobPreview(`mus_${tr.id}`, async () => {
                            const res = await fetch('/api/music/preview', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ trackId: tr.id, durationSec: 12 }),
                            });
                            if (!res.ok) throw new Error('მუსიკის პრევიუ ვერ ჩაირთო.');
                            return res.blob();
                          });
                        }}
                        className="w-7 h-7 rounded-lg bg-[#d4a853]/20 text-[#855c12] dark:text-[#f4d794] flex items-center justify-center cursor-pointer"
                      >
                        {previewPlayingKey === `mus_${tr.id}` ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                      </button>
                    </div>
                    <div className="text-[10px] font-mono opacity-65">{tr.moodKa} · {tr.bpmHint}</div>
                    <p className="text-[11px] opacity-80">{tr.descriptionKa}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16] p-4">
                <label className="text-xs space-y-1">
                  <div className="flex justify-between">
                    <span>მუსიკის ხმა</span>
                    <span className="font-mono font-bold">{Math.round(musicVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={0.8}
                    step={0.01}
                    value={musicVolume}
                    onChange={(e) => setMusicVolume(Number(e.target.value))}
                    className="w-full accent-[#d4a853]"
                  />
                </label>
                <label className="text-xs space-y-1">
                  <div className="flex justify-between">
                    <span>Auto-Ducking ძალა</span>
                    <span className="font-mono font-bold">{Math.round(duckAmount * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={duckAmount}
                    onChange={(e) => setDuckAmount(Number(e.target.value))}
                    className="w-full accent-[#d4a853]"
                  />
                </label>
                <label className="text-xs flex items-center gap-2 rounded-lg border border-dashed border-[#d8d0c0] dark:border-[#2a3347] px-3 py-2 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-[#d4a853]" />
                  <span className="truncate">{customMusicFile ? customMusicFile.name : 'საკუთარი მუსიკის ატვირთვა (MP3/WAV)'}</span>
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => setCustomMusicFile(e.target.files?.[0] || null)}
                  />
                </label>
                <label className="text-xs flex items-center gap-2 rounded-lg border border-dashed border-[#d8d0c0] dark:border-[#2a3347] px-3 py-2 cursor-pointer">
                  <Mic className="w-3.5 h-3.5 text-[#d4a853]" />
                  <span className="truncate">
                    {customVoiceFile ? customVoiceFile.name : activeJobId ? 'გამოიყენება აქტიური პროექტის ხმა' : 'ატვირთეთ დიქტორის აუდიო'}
                  </span>
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => setCustomVoiceFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>

              <button
                type="button"
                disabled={mixingMusic || (!activeJobId && !customVoiceFile)}
                onClick={handleMixAutoDuck}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#d4a853] to-[#b8862d] px-4 py-3 text-xs font-bold text-[#0b0e15] disabled:opacity-45 cursor-pointer"
              >
                {mixingMusic ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                <span>{mixingMusic ? 'მიმდინარეობს Auto-Ducking მიქსირება...' : 'ჩამოტვირთვა მიქსირებული MP3 (Auto-Ducking)'}</span>
              </button>
            </div>
          )}

          {/* 6. BATCH / SERIES QUEUE */}
          {tab === 'batch' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16] p-4 space-y-2.5">
                <input
                  value={batchTitle}
                  onChange={(e) => setBatchTitle(e.target.value)}
                  placeholder="გაკვეთილის ან ეპიზოდის სათაური..."
                  className="w-full rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-transparent px-3 py-2 text-xs"
                />
                <textarea
                  rows={3}
                  value={batchText}
                  onChange={(e) => setBatchText(e.target.value)}
                  placeholder="ჩასვით ტექსტი ან JSON სეგმენტები რიგში დასამატებლად..."
                  className="w-full rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-transparent p-2.5 text-xs"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!batchText.trim()}
                      onClick={handleAddBatchItem}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#b45309]/40 dark:border-[#e5a93b]/40 bg-[#b45309]/10 dark:bg-[#e5a93b]/12 px-3.5 py-2 text-xs font-semibold text-[#92400e] dark:text-[#f5c76b] disabled:opacity-45 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>რიგში დამატება</span>
                    </button>
                    {batchRunning ? (
                      <button
                        type="button"
                        onClick={() => {
                          batchCancelRef.current = true;
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>რიგის შეჩერება</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!batchItems.some((i) => i.status === 'queued' || i.status === 'error')}
                        onClick={handleRunBatchQueue}
                        className="btn-vip-gold inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-45 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>ყველას ავტო-გახმოვანება</span>
                      </button>
                    )}
                    {!batchRunning && batchItems.some((i) => i.status === 'error') && (
                      <button
                        type="button"
                        onClick={() =>
                          setBatchItems((prev) =>
                            prev.map((x) =>
                              x.status === 'error' ? { ...x, status: 'queued', progress: 0, error: undefined } : x,
                            ),
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-900/12 dark:border-white/10 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>შეცდომების გამეორება</span>
                      </button>
                    )}
                    {!batchRunning && batchItems.some((i) => i.status === 'done') && (
                      <button
                        type="button"
                        onClick={() => setBatchItems((prev) => prev.filter((x) => x.status !== 'done'))}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-900/12 dark:border-white/10 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>დასრულებულების წაშლა</span>
                      </button>
                    )}
                  </div>
                  {batchItems.length > 0 && (
                    <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      {batchItems.filter((i) => i.status === 'done').length}/{batchItems.length} მზადაა
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
                {batchItems.length === 0 ? (
                  <div className="text-xs text-[#7c7467] dark:text-[#8c96a8] py-4 text-center">
                    რიგი ცარიელია. დაამატეთ რამდენიმე ეპიზოდი ერთდროული დამუშავებისთვის.
                  </div>
                ) : (
                  batchItems.map((it) => (
                    <div key={it.id} className="rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16] p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{it.title}</div>
                          <div className="text-[10px] opacity-60 truncate">{it.rawText.slice(0, 70)}</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {it.status === 'done' && it.jobId && (
                            <a
                              href={`/api/file/${encodeURIComponent(it.jobId)}/mp3`}
                              download={`${it.title}.mp3`}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-2.5 py-1 text-[10px] font-bold"
                            >
                              <Download className="w-3 h-3" />
                              <span>MP3</span>
                            </a>
                          )}
                          {it.status === 'error' && (
                            <button
                              type="button"
                              onClick={() =>
                                setBatchItems((prev) =>
                                  prev.map((x) => (x.id === it.id ? { ...x, status: 'queued', error: undefined } : x)),
                                )
                              }
                              className="text-amber-500 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setBatchItems((prev) => prev.filter((x) => x.id !== it.id))}
                            className="text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#e6dfd3] dark:bg-[#1a2232] overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            it.status === 'done'
                              ? 'bg-emerald-500'
                              : it.status === 'error'
                                ? 'bg-rose-500'
                                : 'bg-gradient-to-r from-[#d4a853] to-[#f4d794]'
                          }`}
                          style={{ width: `${it.status === 'done' ? 100 : it.progress}%` }}
                        />
                      </div>
                      {it.error && <div className="text-[10px] text-rose-500">{it.error}</div>}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 7. YOUTUBE / TIKTOK PACK */}
          {tab === 'youtube_pack' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold">YouTube / TikTok / Reels პაკეტი</h3>
                  <p className="text-xs opacity-70">სათაურები, აღწერა, ჰეშთეგები, ჩამაგრებული კომენტარი და ქართული თავები.</p>
                </div>
                <button
                  type="button"
                  disabled={ytLoading || segments.length === 0}
                  onClick={handleGenerateYouTubePack}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#d4a853] to-[#b8862d] px-4 py-2.5 text-xs font-bold text-[#0b0e15] disabled:opacity-45 cursor-pointer"
                >
                  {ytLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  <span>{ytLoading ? 'იქმნება...' : 'პაკეტის გენერაცია'}</span>
                </button>
              </div>

              {ytPack && (
                <div className="space-y-3">
                  <div className="rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16] p-3.5 space-y-2">
                    <div className="flex justify-between text-xs font-bold">
                      <span>5 სათაურის ვარიანტი</span>
                      <button type="button" onClick={() => copyText(ytPack.titles.join('\n'), 'titles')} className="text-[#855c12] dark:text-[#f4d794] inline-flex items-center gap-1 cursor-pointer">
                        {copiedKey === 'titles' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>კოპირება</span>
                      </button>
                    </div>
                    <ul className="space-y-1 text-xs">
                      {ytPack.titles.map((t, i) => (
                        <li key={i} className="rounded-lg bg-slate-100 dark:bg-[#0c111d] px-2.5 py-1.5">{i + 1}. {t}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16] p-3.5 space-y-1.5">
                    <div className="flex justify-between text-xs font-bold">
                      <span>ვიდეოს აღწერა</span>
                      <button type="button" onClick={() => copyText(ytPack.description, 'desc')} className="text-[#855c12] dark:text-[#f4d794] inline-flex items-center gap-1 cursor-pointer">
                        {copiedKey === 'desc' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>კოპირება</span>
                      </button>
                    </div>
                    <p className="text-xs whitespace-pre-wrap leading-relaxed opacity-90">{ytPack.description}</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16] p-3.5 space-y-1.5">
                      <div className="flex justify-between text-xs font-bold">
                        <span>თავების ტაიმკოდები</span>
                        <button type="button" onClick={() => copyText(ytPack.chaptersText, 'ch')} className="text-[#855c12] dark:text-[#f4d794] inline-flex items-center gap-1 cursor-pointer">
                          {copiedKey === 'ch' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>კოპირება</span>
                        </button>
                      </div>
                      <pre className="text-[11px] font-mono whitespace-pre-wrap">{ytPack.chaptersText}</pre>
                    </div>
                    <div className="rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16] p-3.5 space-y-2">
                      <div className="flex justify-between text-xs font-bold">
                        <span>ჰეშთეგები & კომენტარი</span>
                        <button type="button" onClick={() => copyText(ytPack.hashtags.map((h) => `#${h}`).join(' '), 'tags')} className="text-[#855c12] dark:text-[#f4d794] inline-flex items-center gap-1 cursor-pointer">
                          {copiedKey === 'tags' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          <span>კოპირება</span>
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1 text-[11px] text-[#855c12] dark:text-[#f4d794]">
                        {ytPack.hashtags.map((h) => <span key={h}>#{h}</span>)}
                      </div>
                      <div className="text-[11px] border-t border-[#e2dacb] dark:border-[#1f283b] pt-2 opacity-85">
                        <strong>Pinned:</strong> {ytPack.pinnedComment}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 8. BEFORE / AFTER & CLIENT REVIEW */}
          {tab === 'share_review' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-bold">Before / After პრეზენტაცია და დამკვეთის შეთანხმების რეჟიმი</h3>
                <p className="text-xs opacity-75 mt-0.5">
                  შექმენით ბმული, სადაც მომხმარებელი ან დამკვეთი შეადარებს ორიგინალსა და დუბლირებულ ვერსიას და ზუსტ ტაიმკოდზე დატოვებს კომენტარს.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setShareMode('share')}
                  className={`rounded-xl border px-3.5 py-2 text-xs font-bold cursor-pointer ${
                    shareMode === 'share'
                      ? 'border-[#d4a853] bg-[#d4a853]/15 text-[#855c12] dark:text-[#f4d794]'
                      : 'border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16]'
                  }`}
                >
                  Before / After გასაზიარებელი გვერდი
                </button>
                <button
                  type="button"
                  onClick={() => setShareMode('review')}
                  className={`rounded-xl border px-3.5 py-2 text-xs font-bold cursor-pointer ${
                    shareMode === 'review'
                      ? 'border-[#d4a853] bg-[#d4a853]/15 text-[#855c12] dark:text-[#f4d794]'
                      : 'border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16]'
                  }`}
                >
                  დამკვეთის შეთანხმება (კომენტარები)
                </button>
              </div>
              <button
                type="button"
                disabled={shareLoading || (!hasMp4 && !hasAudioOutput)}
                onClick={handleCreateShareLink}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#d4a853] to-[#b8862d] px-4 py-2.5 text-xs font-bold text-[#0b0e15] disabled:opacity-45 cursor-pointer"
              >
                {shareLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Share2 className="w-4 h-4" />}
                <span>{shareLoading ? 'იქმნება...' : 'ბმულის შექმნა'}</span>
              </button>

              {sharePkg && (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 space-y-2.5">
                  <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    ბმული მზადაა! ({sharePkg.mode === 'review' ? 'Review რეჟიმი' : 'Before / After'})
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      readOnly
                      value={shareUrl}
                      className="w-full sm:flex-1 sm:min-w-[200px] min-w-0 rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#080c14] px-3 py-1.5 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => copyText(shareUrl, 'shareUrl')}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#d4a853] text-[#0b0e15] px-3 py-1.5 text-xs font-bold cursor-pointer"
                    >
                      {copiedKey === 'shareUrl' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>კოპირება</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenShareToken(sharePkg.token);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#d4a853]/50 px-3 py-1.5 text-xs font-bold cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>გახსნა</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 9. EXTERNAL AUTO LIP-SYNC */}
          {tab === 'lipsync' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16] p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold">სრული ავტო-ლიფსინკი (Sync Labs API)</h3>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      health?.lipSyncConfigured
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {health?.lipSyncConfigured ? 'დაკავშირებულია' : 'საჭიროა SYNCLABS_API_KEY'}
                  </span>
                </div>
                <p className="text-xs opacity-75 leading-relaxed">
                  ტუჩების მოძრაობის ავტომატური სინქრონიზაცია ახალ გახმოვანებასთან გარე სერვერზე. გასაღების დამატებამდე სისტემა პატიოსნად გაცნობებთ სტატუსს და არ ქმნის სიმულირებულ ვიდეოს.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="text-xs space-y-1">
                  <span>საწყისი ვიდეოს საჯარო HTTPS ბმული</span>
                  <input
                    type="url"
                    value={lsVideoUrl}
                    onChange={(e) => setLsVideoUrl(e.target.value)}
                    placeholder="https://.../video.mp4"
                    className="w-full rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16] px-3 py-2 text-xs"
                  />
                </label>
                <label className="text-xs space-y-1">
                  <span>დუბლირებული აუდიოს საჯარო HTTPS ბმული</span>
                  <input
                    type="url"
                    value={lsAudioUrl}
                    onChange={(e) => setLsAudioUrl(e.target.value)}
                    placeholder="https://.../dubbed.mp3"
                    className="w-full rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16] px-3 py-2 text-xs"
                  />
                </label>
              </div>

              <button
                type="button"
                disabled={lsSubmitting || !lsVideoUrl.trim() || !lsAudioUrl.trim()}
                onClick={handleSubmitLipSync}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#d4a853] to-[#b8862d] px-4 py-2.5 text-xs font-bold text-[#0b0e15] disabled:opacity-45 cursor-pointer"
              >
                {lsSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Video className="w-4 h-4" />}
                <span>ლიფსინკის გაშვება</span>
              </button>

              {lsResult && (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs">
                  დავალება გაგზავნილია — ID: <span className="font-mono font-bold">{lsResult.id}</span> · სტატუსი: {lsResult.status}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer mini hint */}
        <div className="px-5 py-2.5 border-t border-[#d8d0c0] dark:border-[#1c2333] bg-white/60 dark:bg-[#0a0e18] flex items-center justify-between text-[10px] text-[#7c7467] dark:text-[#8690a3]">
          <span>DubSync KA · Growth Suite</span>
          <span>აქტიური სეგმენტები: <strong className="font-mono">{segments.length}</strong> · {formatTimecode(activeJobDuration || 0)}</span>
        </div>
      </div>
    </div>
  );
};
