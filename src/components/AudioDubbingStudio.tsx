import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileAudio,
  FileJson,
  FileText,
  Headphones,
  Languages,
  Loader2,
  Mic2,
  Music,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Sliders,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useGlobalAudioPlayer } from '../contexts/GlobalAudioPlayerContext';
import type { ElevenLabsState } from '../hooks/useElevenLabs';
import { getTargetLangDisplayName, getUiText } from '../i18n/translations';
import {
  DEFAULT_SPEAKER_CHANNELS,
  SAMPLE_SEGMENTS_JSON,
  TARGET_LANGUAGES,
  VOICE_PROFILES,
  createDefaultElevenLabsSettings,
  formatTimecode,
  getTargetLanguageSpec,
  getVoiceForProfileAndLanguage,
  getVoiceProfileSpec,
  isGttsSupported,
  parseFlexibleSegmentsJson,
  remapChannelsToTargetLanguage,
  type AudioFlowMode,
  type HealthResponse,
  type JobStatusResponse,
  type MasteringPresetId,
  type MixMode,
  type PrepareMode,
  type Segment,
  type SpeakerChannel,
  type TargetLanguageCode,
  type TtsEngine,
  type UiLanguageCode,
  type VoiceProfileId,
} from '../shared/dubsync';
import {
  clearSessionState,
  deleteCachedAudioBlobsByPrefix,
  getCachedAudioBlob,
  loadSessionState,
  saveCachedAudioBlob,
  saveSessionState,
  triggerBlobDownload,
} from '../utils/audioSessionStore';
import {
  IDLE_UPLOAD_STATE,
  fetchMediaBlobChunked,
  isHttpStatus,
  safeFetchAudioBlob,
  safeFetchJson,
  uploadFileChunked,
  type ClientUploadState,
} from '../utils/safeFetch';
import { ElevenLabsChannelPanel } from './ElevenLabsChannelPanel';
import type { ActiveProgressInfo } from './Header';

interface AudioDubbingStudioProps {
  health: HealthResponse | null;
  elevenLabs: ElevenLabsState;
  targetLang: TargetLanguageCode;
  onChangeTargetLang: (lang: TargetLanguageCode) => void;
  uiLang: UiLanguageCode;
  resetKey?: number;
  onProgressChange?: (info: ActiveProgressInfo | null) => void;
  onAudioCompleted?: (durationSec: number) => void;
  onNotify?: (msg: string) => void;
}

const SOURCE_LANG_OPTIONS = [
  { code: 'auto', labelKa: 'ავტო-ამოცნობა', labelEn: 'Auto-detect', labelRu: 'Автоопределение' },
  { code: 'en', labelKa: 'ინგლისური', labelEn: 'English', labelRu: 'Английский' },
  { code: 'ru', labelKa: 'რუსული', labelEn: 'Russian', labelRu: 'Русский' },
  { code: 'tr', labelKa: 'თურქული', labelEn: 'Turkish', labelRu: 'Турецкий' },
  { code: 'de', labelKa: 'გერმანული', labelEn: 'German', labelRu: 'Немецкий' },
  { code: 'fr', labelKa: 'ფრანგული', labelEn: 'French', labelRu: 'Французский' },
  { code: 'es', labelKa: 'ესპანური', labelEn: 'Spanish', labelRu: 'Испанский' },
  { code: 'it', labelKa: 'იტალიური', labelEn: 'Italian', labelRu: 'Итальянский' },
  { code: 'ka', labelKa: 'ქართული', labelEn: 'Georgian', labelRu: 'Грузинский' },
];

const MODEL_OPTIONS = [
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (სწრაფი)' },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (ზუსტი)' },
];

function buildAudioDubPrompt(targetLang: TargetLanguageCode): string {
  const spec = getTargetLanguageSpec(targetLang);
  return `Listen carefully to the attached audio file and transcribe + translate every spoken phrase into natural ${spec.promptName} (${spec.nativeName}) for studio audio dubbing.
Keep exact start and end timestamps in seconds matching the original speech. Identify each distinct speaker role using "speaker" and "voice_profile" from ["man", "woman", "child", "old_man", "old_woman", "young_man", "young_woman", "narrator"].
Write numbers/abbreviations naturally spelled out in ${spec.promptName} inside "tts_text".

Return ONLY valid JSON:
{
  "segments": [
    {
      "id": 1,
      "start": 0.5,
      "end": 3.4,
      "speaker": "Speaker 1",
      "voice_profile": "man",
      "text": "${spec.sampleGreeting}",
      "tts_text": "${spec.sampleGreeting}"
    }
  ]
}`;
}

function formatBytesMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const AUDIO_DUB_SESSION_KEY = 'dubsync_audio_dub_session';
const AUDIO_DUB_CACHE_PREFIX = 'audiodub:';

interface SavedAudioDubSession {
  prepareMode: PrepareMode;
  rawJson: string;
  sourceLang: string;
  aiModel: string;
  defaultTtsEngine: TtsEngine;
  jobId: string | null;
  job: JobStatusResponse | null;
  segments: Segment[];
  speakerChannels: SpeakerChannel[];
  selectedChannelId: string;
  mixMode: MixMode;
  musicVolume: number;
  vocalSuppression: number;
  audioFlowMode: AudioFlowMode;
  maxPauseSec: number;
  trimInternalPauses: boolean;
  maxAtempo: number;
  minGap: number;
  strictSync: boolean;
  masteringPreset: MasteringPresetId;
  abMode: 'mix' | 'original' | 'voice';
}

export function AudioDubbingStudio({
  health,
  elevenLabs,
  targetLang,
  onChangeTargetLang,
  uiLang,
  resetKey,
  onProgressChange,
  onAudioCompleted,
  onNotify,
}: AudioDubbingStudioProps) {
  const t = getUiText(uiLang);
  const d = t.audioDub;
  const targetLangSpec = getTargetLanguageSpec(targetLang);
  const globalPlayer = useGlobalAudioPlayer();

  const savedSessionRef = useRef<SavedAudioDubSession | null | undefined>(undefined);
  if (savedSessionRef.current === undefined) {
    savedSessionRef.current = loadSessionState<SavedAudioDubSession>(AUDIO_DUB_SESSION_KEY);
  }
  const initialSession = savedSessionRef.current;

  // Source audio upload state
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceUploadId, setSourceUploadId] = useState<string | null>(null);
  const [sourceUploadState, setSourceUploadState] = useState<ClientUploadState>(IDLE_UPLOAD_STATE);
  const [isDragging, setIsDragging] = useState(false);
  const sourceAbortRef = useRef<AbortController | null>(null);
  const sourceInputRef = useRef<HTMLInputElement | null>(null);

  // Translation mode
  const [prepareMode, setPrepareMode] = useState<PrepareMode>(
    () => initialSession?.prepareMode || 'json_direct',
  );
  const [rawJson, setRawJson] = useState(() => initialSession?.rawJson || '');
  const [sourceLang, setSourceLang] = useState(() => initialSession?.sourceLang || 'auto');
  const [aiModel, setAiModel] = useState(() => initialSession?.aiModel || 'gemini-2.5-flash');
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  // Job & editor state
  const [defaultTtsEngine, setDefaultTtsEngine] = useState<TtsEngine>(
    () => initialSession?.defaultTtsEngine || 'edge',
  );
  const [jobId, setJobId] = useState<string | null>(() => initialSession?.jobId || null);
  const [job, setJob] = useState<JobStatusResponse | null>(() => initialSession?.job || null);
  const [segments, setSegments] = useState<Segment[]>(() =>
    Array.isArray(initialSession?.segments) ? initialSession.segments : [],
  );
  const [speakerChannels, setSpeakerChannels] = useState<SpeakerChannel[]>(() =>
    Array.isArray(initialSession?.speakerChannels) && initialSession.speakerChannels.length > 0
      ? initialSession.speakerChannels
      : remapChannelsToTargetLanguage(DEFAULT_SPEAKER_CHANNELS.slice(0, 4), targetLang),
  );
  const [selectedChannelId, setSelectedChannelId] = useState<string>(
    () => initialSession?.selectedChannelId || 'ch1',
  );

  // Mix & mastering state
  const [mixMode, setMixMode] = useState<MixMode>(
    () => initialSession?.mixMode || 'keep_music_free',
  );
  const [musicVolume, setMusicVolume] = useState(() =>
    typeof initialSession?.musicVolume === 'number' ? initialSession.musicVolume : 0.55,
  );
  const [vocalSuppression, setVocalSuppression] = useState(() =>
    typeof initialSession?.vocalSuppression === 'number' ? initialSession.vocalSuppression : 0.05,
  );
  const [audioFlowMode, setAudioFlowMode] = useState<AudioFlowMode>(
    () => initialSession?.audioFlowMode || 'cap_pauses',
  );
  const [maxPauseSec, setMaxPauseSec] = useState<number>(() =>
    typeof initialSession?.maxPauseSec === 'number' ? initialSession.maxPauseSec : 0.9,
  );
  const [trimInternalPauses, setTrimInternalPauses] = useState<boolean>(() =>
    typeof initialSession?.trimInternalPauses === 'boolean'
      ? initialSession.trimInternalPauses
      : true,
  );
  const [maxAtempo, setMaxAtempo] = useState(() =>
    typeof initialSession?.maxAtempo === 'number' ? initialSession.maxAtempo : 1.45,
  );
  const [minGap, setMinGap] = useState(() =>
    typeof initialSession?.minGap === 'number' ? initialSession.minGap : 0.08,
  );
  const [strictSync, setStrictSync] = useState(() =>
    typeof initialSession?.strictSync === 'boolean' ? initialSession.strictSync : true,
  );
  const [masteringPreset, setMasteringPreset] = useState<MasteringPresetId>(
    () => initialSession?.masteringPreset || 'broadcast_14',
  );

  // Optional custom background audio upload
  const [bgFile, setBgFile] = useState<File | null>(null);
  const [bgUploadState, setBgUploadState] = useState<ClientUploadState>(IDLE_UPLOAD_STATE);
  const bgAbortRef = useRef<AbortController | null>(null);
  const bgInputRef = useRef<HTMLInputElement | null>(null);

  // Request status & errors
  const [isPreparing, setIsPreparing] = useState(false);
  const [isRendering, setIsRendering] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [downloadingKind, setDownloadingKind] = useState<string | null>(null);
  const [localAudioUrls, setLocalAudioUrls] = useState<{ mp3?: string; mix_mp3?: string }>({});
  const [usingLocalCache, setUsingLocalCache] = useState(false);

  // Voice preview
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  // A/B player
  const [abMode, setAbMode] = useState<'mix' | 'original' | 'voice'>(
    () => initialSession?.abMode || 'mix',
  );
  const abAudioRef = useRef<HTMLAudioElement | null>(null);
  const pendingSeekRef = useRef<number | null>(null);
  const lastCompletedRef = useRef<number>(initialSession?.job?.renderCompletedAt || 0);
  const prevResetKeyRef = useRef<number | undefined>(resetKey);
  const localAudioUrlsRef = useRef<{ mp3?: string; mix_mp3?: string }>({});
  localAudioUrlsRef.current = localAudioUrls;

  const selectedChannel =
    speakerChannels.find((c) => c.id === selectedChannelId) || speakerChannels[0];

  const parsedJsonPreview = useMemo(() => {
    if (!rawJson.trim()) return null;
    return parseFlexibleSegmentsJson(rawJson);
  }, [rawJson]);

  const estimatedElevenLabsChars = useMemo(() => {
    const chMap = new Map(speakerChannels.map((c) => [c.id, c]));
    const fallbackCh = speakerChannels[0];
    let total = 0;
    for (const seg of segments) {
      const ch = (seg.channelId ? chMap.get(seg.channelId) : undefined) || fallbackCh;
      if (ch?.ttsEngine === 'elevenlabs' && !ch.muted) {
        total += (seg.tts_text || seg.text || '').trim().length;
      }
    }
    return total;
  }, [segments, speakerChannels]);

  const gttsSupported = isGttsSupported(targetLang);

  // Remap speaker voices when global target language changes (and switch gTTS -> Edge on Georgian)
  useEffect(() => {
    setSpeakerChannels((prev) =>
      remapChannelsToTargetLanguage(prev, targetLang).map((ch) =>
        !isGttsSupported(targetLang) && ch.ttsEngine === 'gtts'
          ? { ...ch, ttsEngine: 'edge' }
          : ch,
      ),
    );
    if (!isGttsSupported(targetLang)) {
      setDefaultTtsEngine((prev) => (prev === 'gtts' ? 'edge' : prev));
    }
  }, [targetLang]);

  // Cleanup preview URL
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  // Persist Audio File Dubbing session across tab switches and page refreshes
  useEffect(() => {
    saveSessionState<SavedAudioDubSession>(AUDIO_DUB_SESSION_KEY, {
      prepareMode,
      rawJson,
      sourceLang,
      aiModel,
      defaultTtsEngine,
      jobId,
      job,
      segments,
      speakerChannels,
      selectedChannelId,
      mixMode,
      musicVolume,
      vocalSuppression,
      audioFlowMode,
      maxPauseSec,
      trimInternalPauses,
      maxAtempo,
      minGap,
      strictSync,
      masteringPreset,
      abMode,
    });
  }, [
    prepareMode,
    rawJson,
    sourceLang,
    aiModel,
    defaultTtsEngine,
    jobId,
    job,
    segments,
    speakerChannels,
    selectedChannelId,
    mixMode,
    musicVolume,
    vocalSuppression,
    audioFlowMode,
    maxPauseSec,
    trimInternalPauses,
    maxAtempo,
    minGap,
    strictSync,
    masteringPreset,
    abMode,
  ]);

  // Abort uploads and revoke cached audio object URLs on unmount
  useEffect(() => {
    return () => {
      sourceAbortRef.current?.abort();
      bgAbortRef.current?.abort();
      if (localAudioUrlsRef.current.mp3) URL.revokeObjectURL(localAudioUrlsRef.current.mp3);
      if (localAudioUrlsRef.current.mix_mp3) URL.revokeObjectURL(localAudioUrlsRef.current.mix_mp3);
    };
  }, []);

  // Load any locally cached MP3 blobs for the restored jobId
  useEffect(() => {
    if (!jobId) {
      setLocalAudioUrls((prev) => {
        if (prev.mp3) URL.revokeObjectURL(prev.mp3);
        if (prev.mix_mp3) URL.revokeObjectURL(prev.mix_mp3);
        return {};
      });
      return;
    }
    let cancelled = false;
    void (async () => {
      const [mp3Blob, mixBlob] = await Promise.all([
        getCachedAudioBlob(`${AUDIO_DUB_CACHE_PREFIX}${jobId}:mp3`),
        getCachedAudioBlob(`${AUDIO_DUB_CACHE_PREFIX}${jobId}:mix_mp3`),
      ]);
      if (cancelled) return;
      if (mp3Blob || mixBlob) {
        setLocalAudioUrls((prev) => {
          if (prev.mp3) URL.revokeObjectURL(prev.mp3);
          if (prev.mix_mp3) URL.revokeObjectURL(prev.mix_mp3);
          return {
            ...(mp3Blob ? { mp3: URL.createObjectURL(mp3Blob) } : {}),
            ...(mixBlob ? { mix_mp3: URL.createObjectURL(mixBlob) } : {}),
          };
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [jobId]);

  // Reset ONLY when user clicks "+ New Project" (never on remount)
  useEffect(() => {
    if (resetKey === prevResetKeyRef.current) return;
    prevResetKeyRef.current = resetKey;
    if (!resetKey) return;
    handleReset();
  }, [resetKey]);

  // Poll job status while processing or rendering
  useEffect(() => {
    if (!jobId) return;
    const status = job?.status;
    if (status === 'ready_for_render' || status === 'completed' || status === 'error') {
      return;
    }

    let cancelled = false;
    const poll = async () => {
      try {
        const next = await safeFetchJson<JobStatusResponse>(`/api/status/${encodeURIComponent(jobId)}`);
        if (cancelled) return;
        setJob(next);

        if (next.status === 'processing' || next.status === 'queued') {
          onProgressChange?.({
            studio: 'audio_studio',
            status: next.status,
            progress: next.progress,
          });
        } else if (next.status === 'rendering') {
          onProgressChange?.({
            studio: 'audio_studio',
            status: next.status,
            progress: next.progress,
          });
        } else {
          onProgressChange?.(null);
        }

        if (next.status === 'ready_for_render') {
          setIsPreparing(false);
          if (next.segments?.length > 0 && segments.length === 0) {
            setSegments(next.segments);
            const hasMultipleSpeakers = new Set(next.segments.map((s) => s.speaker || '').filter(Boolean)).size > 1;
            if (hasMultipleSpeakers) {
              const rawSpeakers = Array.from(new Set(next.segments.map((s) => s.speaker || '').filter(Boolean))).slice(0, 6);
              const mapped = remapChannelsToTargetLanguage(
                DEFAULT_SPEAKER_CHANNELS.slice(0, Math.max(2, rawSpeakers.length)),
                targetLang,
              ).map((ch) => ({
                ...ch,
                ttsEngine: defaultTtsEngine,
                elevenLabs:
                  defaultTtsEngine === 'elevenlabs'
                    ? ch.elevenLabs || createDefaultElevenLabsSettings(targetLang)
                    : ch.elevenLabs,
              }));
              const speakerToCh = new Map<string, string>();
              rawSpeakers.forEach((sp, idx) => {
                speakerToCh.set(sp, mapped[idx]?.id || mapped[0].id);
              });
              setSpeakerChannels(mapped);
              setSelectedChannelId(mapped[0].id);
              setSegments(
                next.segments.map((seg) => ({
                  ...seg,
                  channelId: seg.channelId || speakerToCh.get(seg.speaker || '') || mapped[0].id,
                })),
              );
            }
          }
          setUsingLocalCache(false);
          onNotify?.(d.readyToast);
        } else if (next.status === 'completed') {
          setIsPreparing(false);
          setIsRendering(false);
          setUsingLocalCache(false);
          if (next.renderCompletedAt && next.renderCompletedAt !== lastCompletedRef.current) {
            lastCompletedRef.current = next.renderCompletedAt;
            const preferredMode: 'mix' | 'voice' = next.hasMixMp3 ? 'mix' : 'voice';
            setAbMode(preferredMode);
            const dubTitle = sourceFile?.name?.replace(/\.[^.]+$/, '') || 'დუბლირებული აუდიო';
            const snippet = segments.map((s) => s.text).join(' ').replace(/\s+/g, ' ').trim().slice(0, 110);
            globalPlayer.recordHistoryEntry({
              id: `audiodub-${jobId}`,
              jobId,
              source: 'audio_dub',
              title: dubTitle,
              snippet,
              voiceLabel: speakerChannels[0]?.name || 'დუბლირება',
              engineLabel: defaultTtsEngine === 'elevenlabs' ? 'ElevenLabs' : 'Edge Neural',
              targetLang,
              segmentCount: next.placedSegments?.length || segments.length,
              durationSec: next.duration || 0,
              hasMp3: Boolean(next.hasMp3),
              hasMixMp3: Boolean(next.hasMixMp3),
              hasWav: Boolean(next.hasWav),
              hasMixWav: Boolean(next.hasMixWav),
              cachePrefix: AUDIO_DUB_CACHE_PREFIX,
              createdAtMs: next.renderCompletedAt,
            });
            globalPlayer.loadAndPlayTrack(
              {
                id: `audiodub-${jobId}`,
                jobId,
                title: dubTitle,
                subtitle: `${speakerChannels[0]?.name || 'დუბლირება'} · ${next.placedSegments?.length || segments.length} ფრაზა`,
                durationSec: next.duration || 0,
                hasMp3: Boolean(next.hasMp3),
                hasMixMp3: Boolean(next.hasMixMp3),
                hasWav: Boolean(next.hasWav),
                hasMixWav: Boolean(next.hasMixWav),
                cachePrefix: AUDIO_DUB_CACHE_PREFIX,
                targetLang,
                source: 'audio_dub',
                version: next.renderCompletedAt,
              },
              { autoPlay: true, preferredMode },
            );
            onAudioCompleted?.(next.duration || 0);
            onNotify?.(d.completedToast);
          }
          // Background cache generated MP3/mix MP3/WAV into IndexedDB so returning later never loses it
          void (async () => {
            const kinds: Array<{ kind: 'mp3' | 'mix_mp3' | 'wav' | 'mix_wav'; ok: boolean; mime: string }> = [
              { kind: 'mp3', ok: Boolean(next.hasMp3), mime: 'audio/mpeg' },
              { kind: 'mix_mp3', ok: Boolean(next.hasMixMp3), mime: 'audio/mpeg' },
              { kind: 'wav', ok: Boolean(next.hasWav), mime: 'audio/wav' },
              { kind: 'mix_wav', ok: Boolean(next.hasMixWav), mime: 'audio/wav' },
            ];
            for (const item of kinds) {
              if (!item.ok) continue;
              try {
                const blob = await fetchMediaBlobChunked(
                  `/api/file/${encodeURIComponent(jobId)}/${item.kind}`,
                  { fallbackMime: item.mime },
                );
                await saveCachedAudioBlob(`${AUDIO_DUB_CACHE_PREFIX}${jobId}:${item.kind}`, blob);
                if (item.kind === 'mp3' || item.kind === 'mix_mp3') {
                  const k = item.kind;
                  setLocalAudioUrls((prev) => {
                    if (prev[k]) URL.revokeObjectURL(prev[k]!);
                    return { ...prev, [k]: URL.createObjectURL(blob) };
                  });
                }
              } catch {
                // Ignore background cache failures
              }
            }
          })();
        } else if (next.status === 'error') {
          setIsPreparing(false);
          setIsRendering(false);
          setErrorMsg(next.error || 'დაფიქსირდა შეცდომა.');
        }
      } catch (err) {
        if (cancelled) return;
        if (isHttpStatus(err, 404)) {
          const [cachedMp3, cachedMix] = await Promise.all([
            getCachedAudioBlob(`${AUDIO_DUB_CACHE_PREFIX}${jobId}:mp3`),
            getCachedAudioBlob(`${AUDIO_DUB_CACHE_PREFIX}${jobId}:mix_mp3`),
          ]);
          if (cancelled) return;
          if (cachedMp3 || cachedMix) {
            setUsingLocalCache(true);
            setIsPreparing(false);
            setIsRendering(false);
            onProgressChange?.(null);
            return;
          }
          setJobId(null);
          setJob(null);
          setUsingLocalCache(false);
          setIsPreparing(false);
          setIsRendering(false);
          onProgressChange?.(null);
        }
      }
    };

    void poll();
    const timer = window.setInterval(() => void poll(), 1200);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [jobId, job?.status, segments.length, targetLang, defaultTtsEngine]);

  const handleReset = () => {
    sourceAbortRef.current?.abort();
    bgAbortRef.current?.abort();
    setSourceFile(null);
    setSourceUploadId(null);
    setSourceUploadState(IDLE_UPLOAD_STATE);
    setBgFile(null);
    setBgUploadState(IDLE_UPLOAD_STATE);
    setJobId(null);
    setJob(null);
    setSegments([]);
    setRawJson('');
    setErrorMsg(null);
    setUsingLocalCache(false);
    setIsPreparing(false);
    setIsRendering(false);
    setAudioFlowMode('cap_pauses');
    setMaxPauseSec(0.9);
    setTrimInternalPauses(true);
    setAbMode('mix');
    lastCompletedRef.current = 0;
    clearSessionState(AUDIO_DUB_SESSION_KEY);
    void deleteCachedAudioBlobsByPrefix(AUDIO_DUB_CACHE_PREFIX);
    onProgressChange?.(null);
  };

  const startSourceUpload = async (file: File) => {
    sourceAbortRef.current?.abort();
    const controller = new AbortController();
    sourceAbortRef.current = controller;

    setErrorMsg(null);
    setSourceFile(file);
    setSourceUploadId(null);
    setJobId(null);
    setJob(null);
    setSegments([]);
    setSourceUploadState({
      phase: 'uploading',
      percent: 0,
      loadedBytes: 0,
      totalBytes: file.size,
    });

    try {
      const res = await uploadFileChunked(file, {
        kind: 'audio_source',
        filename: file.name,
        mimeType: file.type || 'audio/mpeg',
        signal: controller.signal,
        onProgress: (info) => {
          setSourceUploadState({
            phase: info.phase,
            percent: info.percent,
            loadedBytes: info.loadedBytes,
            totalBytes: info.totalBytes,
            chunkIndex: info.chunkIndex,
            totalChunks: info.totalChunks,
          });
        },
      });
      if (controller.signal.aborted) return;
      setSourceUploadId(res.uploadId);
      setSourceUploadState({
        phase: 'idle',
        percent: 100,
        loadedBytes: file.size,
        totalBytes: file.size,
      });
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        setSourceUploadState({ ...IDLE_UPLOAD_STATE, phase: 'canceled' });
        return;
      }
      const msg = err instanceof Error ? err.message : 'აუდიოს ატვირთვა ვერ მოხერხდა.';
      setSourceUploadState({
        phase: 'error',
        percent: 0,
        loadedBytes: 0,
        totalBytes: file.size,
        error: msg,
      });
      setErrorMsg(msg);
    }
  };

  const handleSelectSourceFile = (file?: File | null) => {
    if (!file) return;
    if (sourceInputRef.current) sourceInputRef.current.value = '';
    void startSourceUpload(file);
  };

  const handleUploadBgAudio = async (file?: File | null) => {
    if (!file || !jobId) return;
    if (bgInputRef.current) bgInputRef.current.value = '';

    bgAbortRef.current?.abort();
    const controller = new AbortController();
    bgAbortRef.current = controller;

    setBgFile(file);
    setErrorMsg(null);
    setBgUploadState({
      phase: 'uploading',
      percent: 0,
      loadedBytes: 0,
      totalBytes: file.size,
    });

    try {
      const uploaded = await uploadFileChunked(file, {
        kind: 'bg_audio',
        filename: file.name,
        mimeType: file.type || 'audio/mpeg',
        signal: controller.signal,
        onProgress: (info) => {
          setBgUploadState({
            phase: info.phase,
            percent: info.percent,
            loadedBytes: info.loadedBytes,
            totalBytes: info.totalBytes,
            chunkIndex: info.chunkIndex,
            totalChunks: info.totalChunks,
          });
        },
      });
      if (controller.signal.aborted) return;

      await safeFetchJson<{ ok: boolean; name?: string }>(`/api/upload-bg/${encodeURIComponent(jobId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bgUploadId: uploaded.uploadId }),
      });

      setBgUploadState({
        phase: 'idle',
        percent: 100,
        loadedBytes: file.size,
        totalBytes: file.size,
      });
      setJob((prev) => (prev ? { ...prev, hasCustomBg: true, customBgName: file.name } : prev));
      onNotify?.(`ფონური მუსიკა მიმაგრებულია: ${file.name}`);
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        setBgUploadState({ ...IDLE_UPLOAD_STATE, phase: 'canceled' });
        return;
      }
      const msg = err instanceof Error ? err.message : 'ინსტრუმენტალის ატვირთვა ვერ მოხერხდა.';
      setBgUploadState({
        phase: 'error',
        percent: 0,
        loadedBytes: 0,
        totalBytes: file.size,
        error: msg,
      });
      setErrorMsg(msg);
    }
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(buildAudioDubPrompt(targetLang));
      setCopiedPrompt(true);
      onNotify?.(d.promptCopied);
      window.setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleJsonFilePick = async (file?: File | null) => {
    if (!file) return;
    if (jsonInputRef.current) jsonInputRef.current.value = '';
    const text = await file.text();
    setRawJson(text);
  };

  const handlePrepare = async () => {
    setErrorMsg(null);
    if (!sourceUploadId) {
      setErrorMsg(d.noFileError);
      return;
    }
    if (prepareMode === 'json_direct' && !rawJson.trim()) {
      setErrorMsg(d.noJsonError);
      return;
    }
    if (prepareMode === 'ai_auto' && !health?.geminiConfigured) {
      setErrorMsg(d.aiUnavailableNote);
      return;
    }

    setIsPreparing(true);
    try {
      const formData = new FormData();
      formData.append('videoUploadId', sourceUploadId);
      formData.append('audioOnly', 'true');
      formData.append('mode', prepareMode);
      formData.append('targetLang', targetLang);
      formData.append('sourceLang', sourceLang);
      formData.append('model', aiModel);
      if (prepareMode === 'json_direct') {
        formData.append('segmentsJson', rawJson);
      }

      const res = await safeFetchJson<{ jobId: string; status: JobStatusResponse['status'] }>(
        '/api/prepare',
        {
          method: 'POST',
          body: formData,
        },
      );

      setJobId(res.jobId);
      setJob(null);
      setSegments([]);
    } catch (err) {
      setIsPreparing(false);
      setErrorMsg(err instanceof Error ? err.message : 'აუდიოს მომზადება ვერ მოხერხდა.');
    }
  };

  const handleSelectDefaultEngine = (engine: TtsEngine) => {
    setDefaultTtsEngine(engine);
    setSpeakerChannels((prev) =>
      prev.map((ch) => ({
        ...ch,
        ttsEngine: engine,
        elevenLabs:
          engine === 'elevenlabs'
            ? ch.elevenLabs || createDefaultElevenLabsSettings(targetLang)
            : ch.elevenLabs,
      })),
    );
  };

  const handleRender = async () => {
    if (!jobId) return;
    if (segments.length === 0) {
      setErrorMsg(d.noJsonError);
      return;
    }
    setErrorMsg(null);
    setIsRendering(true);

    try {
      const primaryCh = selectedChannel || speakerChannels[0];
      await safeFetchJson<{ ok: boolean }>('/api/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobId,
          segments,
          ttsEngine: primaryCh?.ttsEngine || defaultTtsEngine || 'edge',
          voice: primaryCh?.voice || targetLangSpec.maleEdgeVoice,
          rate: primaryCh?.rate ?? 0,
          pitch: primaryCh?.pitch ?? 0,
          speakerChannels,
          mixMode,
          musicVolume,
          vocalSuppression,
          maxAtempo,
          strictSync,
          minGap,
          audioFlowMode,
          maxPauseSec,
          trimInternalPauses,
          masteringPreset,
          embedSubtitles: false,
          audioOnly: true,
          targetLang,
        }),
      });
      setJob((prev) => (prev ? { ...prev, status: 'rendering', progress: 4 } : prev));
    } catch (err) {
      setIsRendering(false);
      setErrorMsg(err instanceof Error ? err.message : 'დუბლირების გაშვება ვერ მოხერხდა.');
    }
  };

  const handleUpdateSegment = (id: number, patch: Partial<Segment>) => {
    setSegments((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const handleDeleteSegment = (id: number) => {
    setSegments((prev) => prev.filter((s) => s.id !== id));
  };

  const handleAddSegment = () => {
    const lastEnd = segments.length > 0 ? segments[segments.length - 1].end : 0;
    const nextId = segments.length > 0 ? Math.max(...segments.map((s) => s.id)) + 1 : 1;
    setSegments((prev) => [
      ...prev,
      {
        id: nextId,
        start: Number((lastEnd + 0.2).toFixed(2)),
        end: Number((lastEnd + 3.2).toFixed(2)),
        original: '',
        text: targetLangSpec.sampleGreeting,
        tts_text: targetLangSpec.sampleGreeting,
        channelId: speakerChannels[0]?.id || 'ch1',
      },
    ]);
  };

  const handleUpdateChannel = (id: string, patch: Partial<SpeakerChannel>) => {
    setSpeakerChannels((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const handleChangeChannelProfile = (id: string, profileId: VoiceProfileId) => {
    const spec = getVoiceProfileSpec(profileId);
    const voice = getVoiceForProfileAndLanguage(profileId, targetLang);
    handleUpdateChannel(id, {
      voiceProfile: profileId,
      voice,
      rate: spec.defaultRate,
      pitch: spec.defaultPitch,
      name: spec.shortLabel,
    });
  };

  const handlePreviewVoice = async (ch: SpeakerChannel) => {
    setPreviewingId(ch.id);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (ch.ttsEngine === 'elevenlabs' && elevenLabs.apiKey) {
        headers['x-elevenlabs-key'] = elevenLabs.apiKey;
      }
      const blob = await safeFetchAudioBlob('/api/tts-preview', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          text: targetLangSpec.sampleGreeting,
          ttsEngine: ch.ttsEngine,
          voice: ch.voice,
          rate: ch.rate,
          pitch: ch.pitch,
          voiceProfile: ch.voiceProfile,
          targetLang,
          elevenLabs: ch.elevenLabs,
        }),
      });
      const url = URL.createObjectURL(blob);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
      if (previewAudioRef.current) {
        previewAudioRef.current.src = url;
        void previewAudioRef.current.play().catch(() => {});
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ხმის ტესტი ვერ ჩაირთო.');
    } finally {
      setPreviewingId(null);
    }
  };

  const handleSwitchAb = (nextMode: 'mix' | 'original' | 'voice') => {
    if (nextMode === abMode) return;
    const el = abAudioRef.current;
    if (el) {
      pendingSeekRef.current = el.currentTime || 0;
    }
    setAbMode(nextMode);
  };

  const handleDownload = async (kind: string, filename: string, mime: string) => {
    if (!jobId) return;
    setDownloadingKind(kind);
    setErrorMsg(null);
    try {
      let blob: Blob | null = null;
      if (!usingLocalCache) {
        try {
          blob = await fetchMediaBlobChunked(`/api/file/${encodeURIComponent(jobId)}/${kind}`, {
            fallbackMime: mime,
          });
        } catch (serverErr) {
          const cached = await getCachedAudioBlob(`${AUDIO_DUB_CACHE_PREFIX}${jobId}:${kind}`);
          if (cached) {
            blob = cached;
            setUsingLocalCache(true);
          } else {
            throw serverErr;
          }
        }
      } else {
        blob = await getCachedAudioBlob(`${AUDIO_DUB_CACHE_PREFIX}${jobId}:${kind}`);
      }
      if (!blob || blob.size === 0) {
        throw new Error('ფაილი ვერ მოიძებნა — გთხოვთ თავიდან დააგენერიროთ.');
      }
      triggerBlobDownload(blob, filename);
      if (kind === 'mp3' || kind === 'mix_mp3' || kind === 'wav' || kind === 'mix_wav') {
        void saveCachedAudioBlob(`${AUDIO_DUB_CACHE_PREFIX}${jobId}:${kind}`, blob);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ჩამოტვირთვა ვერ მოხერხდა.');
    } finally {
      setDownloadingKind(null);
    }
  };

  const isSourceUploading =
    sourceUploadState.phase === 'uploading' || sourceUploadState.phase === 'assembling';
  const isBgUploading = bgUploadState.phase === 'uploading' || bgUploadState.phase === 'assembling';
  const isJobBusy =
    isPreparing ||
    isRendering ||
    job?.status === 'queued' ||
    job?.status === 'processing' ||
    job?.status === 'rendering';
  const isReadyToEdit = Boolean(job && (job.status === 'ready_for_render' || job.status === 'completed'));
  const isCompleted = Boolean(job && job.status === 'completed' && (job.hasMixMp3 || job.hasMp3));

  const cacheKey = job?.renderCompletedAt || Date.now();
  const activeAudioSrc = useMemo(() => {
    if (!jobId || !isCompleted) return '';
    if (abMode === 'original' && job?.hasOriginalAudio && !usingLocalCache) {
      return `/api/file/${encodeURIComponent(jobId)}/original_audio?t=${cacheKey}`;
    }
    if (abMode === 'voice' || !job?.hasMixMp3) {
      return (
        localAudioUrls.mp3 ||
        (usingLocalCache ? '' : `/api/file/${encodeURIComponent(jobId)}/mp3?t=${cacheKey}`)
      );
    }
    return (
      localAudioUrls.mix_mp3 ||
      (usingLocalCache ? '' : `/api/file/${encodeURIComponent(jobId)}/mix_mp3?t=${cacheKey}`)
    );
  }, [
    abMode,
    cacheKey,
    isCompleted,
    job?.hasMixMp3,
    job?.hasOriginalAudio,
    jobId,
    localAudioUrls.mix_mp3,
    localAudioUrls.mp3,
    usingLocalCache,
  ]);

  const langTag = job?.targetLang || targetLang;

  return (
    <div className="space-y-6">
      <audio ref={previewAudioRef} className="hidden" />

      {/* Top Info + Language Bar */}
      <section className="studio-panel rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-50 sm:text-xl flex items-center gap-2">
              <FileAudio className="h-5 w-5 text-slate-900 dark:text-slate-100 shrink-0" />
              <span>{d.title}</span>
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {d.subtitle}
            </p>
          </div>
          {(sourceFile || job) && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#0b101a] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 cursor-pointer self-start sm:self-auto"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{d.resetFileBtn}</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-900/10 dark:border-white/[0.07] pt-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <label
              htmlFor="audiodub-target-lang"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              <Languages className="h-4 w-4 text-slate-900 dark:text-slate-100 shrink-0" />
              <span>{t.dubbing.targetLangLabel}:</span>
            </label>
            <select
              id="audiodub-target-lang"
              value={targetLang}
              disabled={isJobBusy}
              onChange={(e) => onChangeTargetLang(e.target.value as TargetLanguageCode)}
              className="studio-inset rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-900 dark:text-zinc-100 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none cursor-pointer"
            >
              {TARGET_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {getTargetLangDisplayName(lang.code, uiLang)}
                </option>
              ))}
            </select>
          </div>
          {job?.duration ? (
            <div className="flex items-center gap-2 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span>{formatTimecode(job.duration)}</span>
              <span>·</span>
              <span>{segments.length} {t.common.segments}</span>
              <span>·</span>
              <span>{job.audioChannels || 2} ch</span>
            </div>
          ) : null}
        </div>

        {/* Always-visible 0₾ Free Stack Strip */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.07] px-3 py-2 text-[11px] font-medium text-emerald-800 dark:text-emerald-200">
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 px-2 py-0.5 font-bold text-emerald-900 dark:text-emerald-100">
            0 ₾ {uiLang === 'en' ? 'FREE MODE' : uiLang === 'ru' ? 'БЕСПЛАТНО' : 'უფასო რეჟიმი'}
          </span>
          <span>✓ {uiLang === 'en' ? 'Ready JSON' : uiLang === 'ru' ? 'Готовый JSON' : 'მზა JSON'}</span>
          <span aria-hidden="true">·</span>
          <span>✓ Edge Neural TTS</span>
          <span aria-hidden="true">·</span>
          <span>
            ✓ {uiLang === 'en' ? 'FFmpeg vocal removal' : uiLang === 'ru' ? 'Подавление вокала FFmpeg' : 'FFmpeg ვოკალის ჩახშობა'}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {uiLang === 'en' ? 'MP3/WAV only (no MP4)' : uiLang === 'ru' ? 'Только MP3/WAV (без MP4)' : 'მხოლოდ MP3/WAV (ვიდეოს გარეშე)'}
          </span>
        </div>
      </section>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-200 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-500" />
            <span className="break-words">{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-500 hover:text-rose-700 dark:hover:text-rose-100 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Step 1: Audio Upload + Translation Mode */}
      <section className="studio-panel rounded-2xl p-4 sm:p-6 space-y-5">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {d.sourceStepTitle}
        </h3>

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            handleSelectSourceFile(e.dataTransfer.files?.[0]);
          }}
          className={`rounded-2xl border-2 border-dashed p-5 sm:p-7 text-center transition-colors ${
            isDragging
              ? 'border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12'
              : sourceUploadId
                ? 'border-emerald-500/45 bg-emerald-500/[0.05]'
                : 'border-slate-900/15 dark:border-white/15 bg-slate-50/70 dark:bg-[#080c14]/70'
          }`}
        >
          <input
            ref={sourceInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg,.aac,.webm,.opus"
            className="hidden"
            onChange={(e) => handleSelectSourceFile(e.target.files?.[0])}
          />

          <div className="flex flex-col items-center gap-3">
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
                sourceUploadId
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'bg-[#d4a853]/12 text-slate-900 dark:text-slate-100'
              }`}
            >
              {isSourceUploading ? (
                <Loader2 className="h-6 w-6 animate-spin" />
              ) : sourceUploadId ? (
                <CheckCircle2 className="h-6 w-6" />
              ) : (
                <Upload className="h-6 w-6" />
              )}
            </div>

            {sourceFile ? (
              <div className="space-y-1 max-w-full">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 break-all">
                  {sourceFile.name}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {formatBytesMb(sourceFile.size)}
                  {sourceUploadId ? ` · ${d.uploadReadyLabel}` : ''}
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">{d.dropHint}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{d.formatsHint}</p>
              </div>
            )}

            {/* Live chunked upload progress */}
            {isSourceUploading && (
              <div className="w-full max-w-md space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-[11px] font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                  <span>
                    {sourceUploadState.phase === 'assembling'
                      ? d.assemblingLabel
                      : d.uploadingLabel}
                  </span>
                  <span>
                    {sourceUploadState.percent}% ({formatBytesMb(sourceUploadState.loadedBytes)} /{' '}
                    {formatBytesMb(sourceUploadState.totalBytes)})
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#d4a853] to-emerald-400 transition-all duration-200"
                    style={{ width: `${sourceUploadState.percent}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {isSourceUploading ? (
                <button
                  type="button"
                  onClick={() => sourceAbortRef.current?.abort()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-700 dark:text-rose-200 hover:bg-rose-500/20 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>{t.common.cancel}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={isJobBusy}
                    onClick={() => sourceInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 px-4 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100 hover:bg-[#d4a853]/12 cursor-pointer disabled:opacity-45"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>{d.chooseAudioBtn}</span>
                  </button>
                  {(sourceUploadState.phase === 'error' || sourceUploadState.phase === 'canceled') &&
                    sourceFile && (
                      <button
                        type="button"
                        onClick={() => void startSourceUpload(sourceFile)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-900/15 dark:border-white/15 bg-white dark:bg-[#0d1320] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 cursor-pointer"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>{d.retryUploadBtn}</span>
                      </button>
                    )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* Translation Mode Selector (Both Ready JSON & AI Auto) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setPrepareMode('json_direct')}
            className={`rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
              prepareMode === 'json_direct'
                ? 'border-[#b8862d]/40 dark:border-[#d4a853]/35/65 bg-[#d4a853]/12 shadow-sm'
                : 'border-slate-900/10 dark:border-white/10 bg-white/60 dark:bg-[#090d16]/70 hover:border-slate-900/20 dark:hover:border-white/20'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <FileJson className="h-4 w-4 text-emerald-500 shrink-0" />
              <span>{d.modeJsonTitle}</span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{d.modeJsonDesc}</p>
          </button>

          <button
            type="button"
            onClick={() => setPrepareMode('ai_auto')}
            className={`rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
              prepareMode === 'ai_auto'
                ? 'border-[#b8862d]/40 dark:border-[#d4a853]/35/65 bg-[#d4a853]/12 shadow-sm'
                : 'border-slate-900/10 dark:border-white/10 bg-white/60 dark:bg-[#090d16]/70 hover:border-slate-900/20 dark:hover:border-white/20'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <Sparkles className="h-4 w-4 text-[#d4a853] shrink-0" />
              <span>{d.modeAiTitle}</span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{d.modeAiDesc}</p>
          </button>
        </div>

        {/* Mode Content */}
        {prepareMode === 'json_direct' ? (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyPrompt()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-900/12 dark:border-white/12 bg-white dark:bg-[#0b101a] px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 cursor-pointer"
              >
                {copiedPrompt ? (
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedPrompt ? d.promptCopied : d.copyPromptBtn}</span>
              </button>
              <input
                ref={jsonInputRef}
                type="file"
                accept=".json,.txt"
                className="hidden"
                onChange={(e) => void handleJsonFilePick(e.target.files?.[0])}
              />
              <button
                type="button"
                onClick={() => jsonInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-900/12 dark:border-white/12 bg-white dark:bg-[#0b101a] px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{d.uploadJsonBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => setRawJson(SAMPLE_SEGMENTS_JSON)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-900/12 dark:border-white/12 bg-white dark:bg-[#0b101a] px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>{d.insertSampleBtn}</span>
              </button>
            </div>

            <textarea
              value={rawJson}
              onChange={(e) => setRawJson(e.target.value)}
              rows={5}
              placeholder={d.jsonPlaceholder}
              className="studio-inset w-full rounded-xl p-3 font-mono text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
            />
            {parsedJsonPreview && (
              <p
                className={`text-xs ${
                  parsedJsonPreview.ok
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {parsedJsonPreview.ok ? `✓ ${parsedJsonPreview.summary}` : parsedJsonPreview.error}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {!health?.geminiConfigured && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-500" />
                  <span>{d.aiUnavailableNote}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPrepareMode('json_direct')}
                  className="shrink-0 rounded-lg border border-amber-500/45 bg-amber-500/20 px-3 py-1.5 font-semibold hover:bg-amber-500/30 cursor-pointer"
                >
                  {d.switchToJsonBtn}
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="audiodub-src-lang"
                  className="text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  {d.aiSourceLangLabel}
                </label>
                <select
                  id="audiodub-src-lang"
                  value={sourceLang}
                  onChange={(e) => setSourceLang(e.target.value)}
                  className="studio-inset w-full rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none cursor-pointer"
                >
                  {SOURCE_LANG_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {uiLang === 'en' ? opt.labelEn : uiLang === 'ru' ? opt.labelRu : opt.labelKa}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="audiodub-ai-model"
                  className="text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  {d.aiModelLabel}
                </label>
                <select
                  id="audiodub-ai-model"
                  value={aiModel}
                  onChange={(e) => setAiModel(e.target.value)}
                  className="studio-inset w-full rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none cursor-pointer"
                >
                  {MODEL_OPTIONS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Upfront Free Voice Engine & Default Background Mode (visible before preparing audio) */}
        <div className="space-y-3 border-t border-slate-900/10 dark:border-white/[0.07] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <Mic2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
              <span>
                {uiLang === 'en'
                  ? 'Voice Engine (default applied to all speakers)'
                  : uiLang === 'ru'
                    ? 'Движок озвучки (применяется ко всем дикторам)'
                    : 'გახმოვანების ხმის ძრავი (უფასო არჩევა წინასწარ)'}
              </span>
            </span>
            {speakerChannels[0] && (
              <button
                type="button"
                disabled={previewingId === 'quick_edge'}
                onClick={() => {
                  const sampleCh: SpeakerChannel = {
                    ...speakerChannels[0],
                    id: 'quick_edge',
                    ttsEngine: defaultTtsEngine === 'elevenlabs' ? 'edge' : defaultTtsEngine,
                  };
                  void handlePreviewVoice(sampleCh);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer disabled:opacity-50"
              >
                {previewingId === 'quick_edge' ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Play className="h-3 w-3" />
                )}
                <span>
                  {uiLang === 'en'
                    ? 'Test free voice'
                    : uiLang === 'ru'
                      ? 'Проверить бесплатный голос'
                      : 'უფასო ხმის მოსმენა'}
                </span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => handleSelectDefaultEngine('edge')}
              className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                defaultTtsEngine === 'edge'
                  ? 'border-emerald-500/70 bg-emerald-500/12 shadow-sm'
                  : 'border-slate-900/10 dark:border-white/10 bg-white/60 dark:bg-[#090d16]/70 hover:border-emerald-500/40'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Edge Neural
                </span>
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-200">
                  0 ₾ {uiLang === 'en' ? 'FREE' : uiLang === 'ru' ? 'БЕСПЛ.' : 'უფასო'}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {uiLang === 'en'
                  ? 'Recommended natural studio voices without API key.'
                  : uiLang === 'ru'
                    ? 'Рекомендуемые студийные голоса без API-ключа.'
                    : 'რეკომენდებული ბუნებრივი ხმები API გასაღების გარეშე.'}
              </p>
            </button>

            <button
              type="button"
              disabled={!gttsSupported}
              onClick={() => handleSelectDefaultEngine('gtts')}
              title={
                gttsSupported
                  ? undefined
                  : 'Google უფასო TTS ქართულ ენას არ უჭერს მხარს — გამოიყენეთ Edge Neural (0 ₾)'
              }
              className={`rounded-xl border p-3 text-left transition-all ${
                !gttsSupported
                  ? 'cursor-not-allowed opacity-55 border-slate-900/10 dark:border-white/10 bg-slate-100/50 dark:bg-[#090d16]/40'
                  : defaultTtsEngine === 'gtts'
                    ? 'cursor-pointer border-emerald-500/70 bg-emerald-500/12 shadow-sm'
                    : 'cursor-pointer border-slate-900/10 dark:border-white/10 bg-white/60 dark:bg-[#090d16]/70 hover:border-emerald-500/40'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Google TTS
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                    gttsSupported
                      ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-200'
                      : 'bg-slate-500/20 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {gttsSupported
                    ? `0 ₾ ${uiLang === 'en' ? 'FREE' : uiLang === 'ru' ? 'БЕСПЛ.' : 'უფასო'}`
                    : uiLang === 'en'
                      ? 'No KA'
                      : uiLang === 'ru'
                        ? 'Нет KA'
                        : 'არა KA'}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {gttsSupported
                  ? uiLang === 'en'
                    ? 'Lightweight backup free voice synthesis.'
                    : uiLang === 'ru'
                      ? 'Лёгкий резервный бесплатный синтез.'
                      : 'მსუბუქი სარეზერვო უფასო გახმოვანება.'
                  : uiLang === 'en'
                    ? 'Not supported for Georgian — use Edge Neural (0 ₾).'
                    : uiLang === 'ru'
                      ? 'Не поддерживает грузинский — используйте Edge Neural (0 ₾).'
                      : 'ქართულს არ უჭერს მხარს — გამოიყენეთ Edge Neural (0 ₾).'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => handleSelectDefaultEngine('elevenlabs')}
              className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                defaultTtsEngine === 'elevenlabs'
                  ? 'border-[#b8862d]/40 dark:border-[#d4a853]/35/70 bg-[#d4a853]/12 shadow-sm'
                  : 'border-slate-900/10 dark:border-white/10 bg-white/60 dark:bg-[#090d16]/70 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  ElevenLabs
                </span>
                <span className="rounded bg-[#d4a853]/12 px-1.5 py-0.5 text-[10px] font-bold text-slate-900 dark:text-slate-100">
                  API
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {uiLang === 'en'
                  ? 'Premium expressive voices with your API key.'
                  : uiLang === 'ru'
                    ? 'Премиум голоса с вашим API-ключом.'
                    : 'პრემიუმ ხმები საკუთარი API გასაღებით.'}
              </p>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {uiLang === 'en' ? 'Background audio:' : uiLang === 'ru' ? 'Фон аудио:' : 'ფონური აუდიო:'}
            </span>
            <button
              type="button"
              onClick={() => setMixMode('keep_music_free')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                mixMode === 'keep_music_free'
                  ? 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-800 dark:text-emerald-200'
                  : 'border border-slate-900/10 dark:border-white/10 text-slate-600 dark:text-slate-400'
              }`}
            >
              <Music className="h-3 w-3" />
              <span>
                {uiLang === 'en'
                  ? 'FFmpeg Vocal Removal (0 ₾)'
                  : uiLang === 'ru'
                    ? 'Подавление вокала FFmpeg (0 ₾)'
                    : 'FFmpeg ვოკალის ჩახშობა (0 ₾)'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setMixMode('pure_georgian')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                mixMode === 'pure_georgian'
                  ? 'bg-emerald-500/20 border border-emerald-500/50 text-emerald-800 dark:text-emerald-200'
                  : 'border border-slate-900/10 dark:border-white/10 text-slate-600 dark:text-slate-400'
              }`}
            >
              <Mic2 className="h-3 w-3" />
              <span>{d.mixPureVoiceTitle}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            disabled={
              isSourceUploading ||
              isJobBusy ||
              !sourceUploadId ||
              (prepareMode === 'json_direct' && !rawJson.trim()) ||
              (prepareMode === 'ai_auto' && !health?.geminiConfigured)
            }
            onClick={() => void handlePrepare()}
            className="btn-vip-gold inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-45"
          >
            {isPreparing || job?.status === 'processing' || job?.status === 'queued' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>
              {isPreparing || job?.status === 'processing' || job?.status === 'queued'
                ? `${d.preparingBtn} ${job?.progress ? `${job.progress}%` : ''}`
                : d.prepareBtn}
            </span>
          </button>
        </div>
      </section>

      {/* Step 2 & 3: Shown after audio is prepared */}
      {isReadyToEdit && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Segments + Speakers */}
          <section className="studio-panel rounded-2xl p-4 sm:p-6 space-y-5 lg:col-span-7 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Users className="h-4 w-4 text-slate-900 dark:text-slate-100" />
                <span>
                  {d.segmentsTitle} ({segments.length})
                </span>
              </h3>
              <button
                type="button"
                onClick={handleAddSegment}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-900/12 dark:border-white/12 bg-white dark:bg-[#0b101a] px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{d.addSegmentBtn}</span>
              </button>
            </div>

            {/* Compact Speaker Channels Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {speakerChannels.map((ch) => {
                const isSelected = ch.id === selectedChannel?.id;
                return (
                  <div
                    key={ch.id}
                    onClick={() => setSelectedChannelId(ch.id)}
                    className={`rounded-xl border p-2.5 space-y-2 cursor-pointer transition-colors ${
                      isSelected
                        ? 'border-[#b8862d]/40 dark:border-[#d4a853]/35/65 bg-[#d4a853]/12'
                        : 'border-slate-900/10 dark:border-white/10 bg-white/60 dark:bg-[#080c14]/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: ch.color }}
                        />
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {ch.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handlePreviewVoice(ch);
                          }}
                          disabled={previewingId === ch.id}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-900/10 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 cursor-pointer"
                          title="Preview voice"
                        >
                          {previewingId === ch.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Play className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={ch.voiceProfile || 'man'}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          handleChangeChannelProfile(ch.id, e.target.value as VoiceProfileId)
                        }
                        className="studio-inset rounded-lg px-2 py-1 text-[11px] text-slate-800 dark:text-slate-200"
                      >
                        {VOICE_PROFILES.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.shortLabel}
                          </option>
                        ))}
                      </select>
                      <select
                        value={ch.ttsEngine}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          const engine = e.target.value as TtsEngine;
                          handleUpdateChannel(ch.id, {
                            ttsEngine: engine,
                            elevenLabs:
                              engine === 'elevenlabs'
                                ? ch.elevenLabs || createDefaultElevenLabsSettings(targetLang)
                                : ch.elevenLabs,
                          });
                        }}
                        className="studio-inset rounded-lg px-2 py-1 text-[11px] text-slate-800 dark:text-slate-200"
                      >
                        <option value="edge">Edge Neural (0 ₾)</option>
                        <option value="elevenlabs">ElevenLabs</option>
                        <option value="gtts" disabled={!gttsSupported}>
                          {gttsSupported ? 'Google TTS (0 ₾)' : 'Google TTS (არა KA)'}
                        </option>
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>

            {selectedChannel?.ttsEngine === 'elevenlabs' && (
              <ElevenLabsChannelPanel
                elevenLabs={elevenLabs}
                selectedVoiceId={selectedChannel.voice}
                channelSettings={selectedChannel.elevenLabs}
                targetLang={targetLang}
                uiLang={uiLang}
                estimatedChars={estimatedElevenLabsChars}
                onSelectVoice={(voice) =>
                  handleUpdateChannel(selectedChannel.id, {
                    voice: voice.voiceId,
                    elevenLabs: {
                      ...(selectedChannel.elevenLabs || createDefaultElevenLabsSettings(targetLang)),
                      voiceName: voice.name,
                    },
                  })
                }
                onChangeSettings={(next) =>
                  handleUpdateChannel(selectedChannel.id, { elevenLabs: next })
                }
              />
            )}

            {/* Editable Segments List */}
            <div className="max-h-[420px] overflow-y-auto space-y-2 pr-1">
              {segments.map((seg) => (
                <div
                  key={seg.id}
                  className="studio-inset rounded-xl p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 font-mono tabular-nums">
                      <span className="text-slate-400">#{seg.id}</span>
                      <input
                        type="number"
                        step="0.1"
                        value={seg.start}
                        onChange={(e) =>
                          handleUpdateSegment(seg.id, { start: Number(e.target.value) || 0 })
                        }
                        className="w-16 rounded-md border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#080b12] px-1.5 py-0.5 text-[11px] text-slate-900 dark:text-slate-100"
                      />
                      <span className="text-slate-400">–</span>
                      <input
                        type="number"
                        step="0.1"
                        value={seg.end}
                        onChange={(e) =>
                          handleUpdateSegment(seg.id, { end: Number(e.target.value) || 0 })
                        }
                        className="w-16 rounded-md border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#080b12] px-1.5 py-0.5 text-[11px] text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={seg.channelId || speakerChannels[0]?.id || 'ch1'}
                        onChange={(e) =>
                          handleUpdateSegment(seg.id, { channelId: e.target.value })
                        }
                        className="rounded-md border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#080b12] px-2 py-0.5 text-[11px] text-slate-800 dark:text-slate-200"
                      >
                        {speakerChannels.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => handleDeleteSegment(seg.id)}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-rose-500/15 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={seg.text}
                    onChange={(e) =>
                      handleUpdateSegment(seg.id, {
                        text: e.target.value,
                        tts_text: e.target.value,
                      })
                    }
                    className="w-full rounded-lg border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#080b12] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Right: Background Audio Mode + Mastering + Render */}
          <section className="studio-panel rounded-2xl p-4 sm:p-6 space-y-5 lg:col-span-5 min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Sliders className="h-4 w-4 text-slate-900 dark:text-slate-100" />
              <span>{d.mixTitle}</span>
            </h3>

            {/* Mix Mode Cards */}
            <div className="space-y-2.5">
              {(
                [
                  {
                    id: 'keep_music_free' as MixMode,
                    icon: Music,
                    title: d.mixKeepMusicTitle,
                    desc: d.mixKeepMusicDesc,
                  },
                  {
                    id: 'pure_georgian' as MixMode,
                    icon: Mic2,
                    title: d.mixPureVoiceTitle,
                    desc: d.mixPureVoiceDesc,
                  },
                  {
                    id: 'custom_bg_or_ai' as MixMode,
                    icon: Volume2,
                    title: d.mixCustomBgTitle,
                    desc: d.mixCustomBgDesc,
                  },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = mixMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMixMode(opt.id)}
                    className={`w-full rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      active
                        ? 'border-[#b8862d]/40 dark:border-[#d4a853]/35/65 bg-[#d4a853]/12'
                        : 'border-slate-900/10 dark:border-white/10 bg-white/60 dark:bg-[#080c14]/70 hover:border-slate-900/20 dark:hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <Icon className="h-4 w-4 text-slate-900 dark:text-slate-100 shrink-0" />
                      <span>{opt.title}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Sliders for music preservation / custom bg */}
            {mixMode !== 'pure_georgian' && (
              <div className="studio-inset rounded-xl p-3.5 space-y-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-300">{d.musicVolLabel}</span>
                    <span className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                      {Math.round(musicVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={musicVolume}
                    onChange={(e) => setMusicVolume(Number(e.target.value))}
                    className="w-full accent-[#d4a853]"
                  />
                </div>

                {mixMode === 'keep_music_free' && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-600 dark:text-slate-300">{d.vocalSupLabel}</span>
                      <span className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                        {vocalSuppression.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.01}
                      max={0.25}
                      step={0.01}
                      value={vocalSuppression}
                      onChange={(e) => setVocalSuppression(Number(e.target.value))}
                      className="w-full accent-[#d4a853]"
                    />
                  </div>
                )}

                {mixMode === 'custom_bg_or_ai' && (
                  <div className="space-y-2 pt-1">
                    <input
                      ref={bgInputRef}
                      type="file"
                      accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg"
                      className="hidden"
                      onChange={(e) => void handleUploadBgAudio(e.target.files?.[0])}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isBgUploading}
                        onClick={() => bgInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-[#d4a853]/12 cursor-pointer disabled:opacity-45"
                      >
                        {isBgUploading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Upload className="h-3.5 w-3.5" />
                        )}
                        <span>{d.uploadBgBtn}</span>
                      </button>
                      {isBgUploading && (
                        <button
                          type="button"
                          onClick={() => bgAbortRef.current?.abort()}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1.5 text-xs text-rose-500 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                          <span>{t.common.cancel}</span>
                        </button>
                      )}
                      {job?.customBgName && !isBgUploading && (
                        <span className="text-[11px] text-emerald-600 dark:text-emerald-400 truncate max-w-[180px]">
                          ✓ {job.customBgName}
                        </span>
                      )}
                    </div>
                    {isBgUploading && (
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
                        <div
                          className="h-full rounded-full bg-[#d4a853] transition-all"
                          style={{ width: `${bgUploadState.percent}%` }}
                        />
                      </div>
                    )}
                    {bgUploadState.phase === 'error' && bgFile && (
                      <button
                        type="button"
                        onClick={() => void handleUploadBgAudio(bgFile)}
                        className="text-[11px] text-amber-600 dark:text-amber-300 underline cursor-pointer"
                      >
                        {d.retryUploadBtn}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Mastering Preset & Pause / Rhythm Controls */}
            <div className="studio-inset rounded-xl p-3.5 space-y-3.5">
              <div className="space-y-1">
                <label
                  htmlFor="audiodub-mastering"
                  className="text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  {t.mixer.masteringLabel}
                </label>
                <select
                  id="audiodub-mastering"
                  value={masteringPreset}
                  onChange={(e) => setMasteringPreset(e.target.value as MasteringPresetId)}
                  className="w-full rounded-lg border border-slate-900/12 dark:border-white/12 bg-white dark:bg-[#080b12] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none cursor-pointer"
                >
                  <option value="broadcast_14">{t.mixer.masterBroadcast14}</option>
                  <option value="reels_punch">{t.mixer.masterReelsPunch}</option>
                  <option value="podcast_warm">{t.mixer.masterPodcastWarm}</option>
                  <option value="raw_none">{t.mixer.masterRawNone}</option>
                </select>
              </div>

              {/* Pause & Rhythm Control */}
              <div className="space-y-2.5 border-t border-slate-900/8 dark:border-white/8 pt-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {uiLang === 'en'
                      ? 'Pause & Rhythm Control'
                      : uiLang === 'ru'
                        ? 'Управление паузами и ритмом'
                        : 'პაუზების და რიტმის მართვა'}
                  </span>
                  <span className="rounded-md bg-emerald-500/12 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                    {audioFlowMode === 'cap_pauses'
                      ? uiLang === 'en'
                        ? `≤ ${maxPauseSec.toFixed(2)}s`
                        : uiLang === 'ru'
                          ? `≤ ${maxPauseSec.toFixed(2)}с`
                          : `≤ ${maxPauseSec.toFixed(2)} წმ`
                      : audioFlowMode === 'continuous'
                        ? uiLang === 'en'
                          ? `= ${maxPauseSec.toFixed(2)}s`
                          : uiLang === 'ru'
                            ? `= ${maxPauseSec.toFixed(2)}с`
                            : `= ${maxPauseSec.toFixed(2)} წმ`
                        : uiLang === 'en'
                          ? 'Original'
                          : uiLang === 'ru'
                            ? 'Оригинал'
                            : 'ორიგინალი'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                  {(
                    [
                      {
                        id: 'cap_pauses' as AudioFlowMode,
                        label:
                          uiLang === 'en'
                            ? 'Cap Pauses'
                            : uiLang === 'ru'
                              ? 'Лимит пауз'
                              : 'პაუზების ლიმიტი',
                        sub:
                          uiLang === 'en'
                            ? 'Recommended'
                            : uiLang === 'ru'
                              ? 'Рекомендуется'
                              : 'რეკომენდებული',
                      },
                      {
                        id: 'continuous' as AudioFlowMode,
                        label:
                          uiLang === 'en'
                            ? 'Continuous Flow'
                            : uiLang === 'ru'
                              ? 'Непрерывный поток'
                              : 'უწყვეტი ნაკადი',
                        sub:
                          uiLang === 'en'
                            ? 'Fixed gaps'
                            : uiLang === 'ru'
                              ? 'Ровные паузы'
                              : 'თანაბარი პაუზები',
                      },
                      {
                        id: 'original' as AudioFlowMode,
                        label:
                          uiLang === 'en'
                            ? 'Original Timecodes'
                            : uiLang === 'ru'
                              ? 'Ориг. таймкоды'
                              : 'ორიგინალი ტაიმკოდები',
                        sub:
                          uiLang === 'en'
                            ? 'Strict timestamps'
                            : uiLang === 'ru'
                              ? 'Строгий тайминг'
                              : 'ზუსტი დროებით',
                      },
                    ]
                  ).map((opt) => {
                    const active = audioFlowMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAudioFlowMode(opt.id)}
                        className={`rounded-lg border px-2.5 py-2 text-left transition-all cursor-pointer ${
                          active
                            ? 'border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 text-slate-900 dark:text-slate-100'
                            : 'border-slate-900/10 dark:border-white/10 bg-white/50 dark:bg-white/[0.03] text-slate-600 dark:text-slate-300 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35'
                        }`}
                      >
                        <div className="text-[11px] font-semibold leading-tight">{opt.label}</div>
                        <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                          {opt.sub}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {audioFlowMode !== 'original' && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-600 dark:text-slate-300">
                        {audioFlowMode === 'continuous'
                          ? uiLang === 'en'
                            ? 'Fixed pause between phrases'
                            : uiLang === 'ru'
                              ? 'Фикс. пауза между фразами'
                              : 'ფიქსირებული პაუზა ფრაზებს შორის'
                          : uiLang === 'en'
                            ? 'Max pause between phrases'
                            : uiLang === 'ru'
                              ? 'Макс. пауза между фразами'
                              : 'მაქს. პაუზა ფრაზებს შორის'}
                      </span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {maxPauseSec.toFixed(2)}{uiLang === 'en' ? 's' : uiLang === 'ru' ? 'с' : ' წმ'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={2.5}
                      step={0.05}
                      value={maxPauseSec}
                      onChange={(e) => setMaxPauseSec(Number(e.target.value))}
                      className="w-full accent-[#d4a853]"
                    />
                    <p className="text-[10px] leading-snug text-slate-500 dark:text-slate-400">
                      {audioFlowMode === 'continuous'
                        ? uiLang === 'en'
                          ? 'Plays phrases back-to-back with an even rhythm and no trailing silence.'
                          : uiLang === 'ru'
                            ? 'Склеивает фразы подряд с ровным ритмом и без тишины в конце.'
                            : 'ფრაზები მიჰყვება ერთმანეთს თანაბარი პაუზით, ბოლოში ზედმეტი სიჩუმის გარეშე.'
                        : uiLang === 'en'
                          ? 'Keeps natural short pauses and automatically trims long dead gaps down to this limit.'
                          : uiLang === 'ru'
                            ? 'Сохраняет короткие естественные паузы и сжимает длинную тишину до заданного предела.'
                            : 'ინარჩუნებს მოკლე ბუნებრივ პაუზებს და გრძელ სიჩუმეებს ავტომატურად ამცირებს ამ ლიმიტამდე.'}
                    </p>
                  </div>
                )}

                <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={trimInternalPauses}
                    onChange={(e) => setTrimInternalPauses(e.target.checked)}
                    className="mt-0.5 rounded accent-[#d4a853]"
                  />
                  <span>
                    {uiLang === 'en'
                      ? 'Compress long pauses inside phrases'
                      : uiLang === 'ru'
                        ? 'Сжимать длинные паузы внутри фраз'
                        : 'ფრაზის შიდა გრძელი პაუზების შეკუმშვა'}
                  </span>
                </label>
              </div>

              {audioFlowMode === 'original' && (
                <div className="space-y-3 border-t border-slate-900/8 dark:border-white/8 pt-3">
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Max speed</span>
                        <span className="font-mono tabular-nums">{maxAtempo.toFixed(2)}x</span>
                      </div>
                      <input
                        type="range"
                        min={1.0}
                        max={1.8}
                        step={0.05}
                        value={maxAtempo}
                        onChange={(e) => setMaxAtempo(Number(e.target.value))}
                        className="w-full accent-[#d4a853]"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Min gap</span>
                        <span className="font-mono tabular-nums">{minGap.toFixed(2)}s</span>
                      </div>
                      <input
                        type="range"
                        min={0.02}
                        max={0.4}
                        step={0.02}
                        value={minGap}
                        onChange={(e) => setMinGap(Number(e.target.value))}
                        className="w-full accent-[#d4a853]"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={strictSync}
                      onChange={(e) => setStrictSync(e.target.checked)}
                      className="rounded accent-[#d4a853]"
                    />
                    <span>Pause-First Strict Sync</span>
                  </label>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={isJobBusy || isBgUploading || segments.length === 0}
              onClick={() => void handleRender()}
              className="btn-vip-emerald w-full inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold cursor-pointer disabled:opacity-45"
            >
              {isRendering || job?.status === 'rendering' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Headphones className="h-4 w-4" />
              )}
              <span>
                {isRendering || job?.status === 'rendering'
                  ? `${d.renderingBtn} ${job?.progress ? `${job.progress}%` : ''}`
                  : d.renderBtn}
              </span>
            </button>
          </section>
        </div>
      )}

      {/* Progress Logs */}
      {job && job.logs.length > 0 && (job.status === 'processing' || job.status === 'rendering') && (
        <section className="studio-panel rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <Terminal className="h-3.5 w-3.5 text-[#d4a853]" />
              <span>{job.status === 'rendering' ? d.renderingBtn : d.preparingBtn}</span>
            </span>
            <span className="font-mono tabular-nums">{job.progress}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#d4a853] to-emerald-400 transition-all duration-300"
              style={{ width: `${job.progress}%` }}
            />
          </div>
          <div className="studio-inset max-h-32 overflow-y-auto rounded-lg p-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
            {job.logs.slice(-8).map((line, i) => (
              <div key={i} className="break-words">
                {line}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Result Card with Instant A/B Audio Player + Exports */}
      {isCompleted && job && (
        <section className="studio-panel rounded-2xl p-4 sm:p-6 space-y-5 border border-emerald-500/35">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" />
              <span>{d.resultTitle}</span>
            </h3>
            {typeof job.ttsCacheTotal === 'number' && job.ttsCacheTotal > 0 && (
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] text-emerald-700 dark:text-emerald-300 tabular-nums">
                {d.cacheHitLabel}: {job.ttsCacheHits || 0}/{job.ttsCacheTotal}
              </span>
            )}
          </div>

          {/* A/B Switcher */}
          <div className="studio-inset rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {job.hasMixMp3 && (
                <button
                  type="button"
                  onClick={() => handleSwitchAb('mix')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                    abMode === 'mix'
                      ? 'bg-[#d4a853] text-[#0b0e15]'
                      : 'border border-slate-900/12 dark:border-white/12 text-slate-700 dark:text-slate-300 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35'
                  }`}
                >
                  {d.abDubbed}
                </button>
              )}
              {job.hasOriginalAudio && (
                <button
                  type="button"
                  onClick={() => handleSwitchAb('original')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                    abMode === 'original'
                      ? 'bg-sky-500 text-white'
                      : 'border border-slate-900/12 dark:border-white/12 text-slate-700 dark:text-slate-300 hover:border-sky-500/50'
                  }`}
                >
                  {d.abOriginal}
                </button>
              )}
              {job.hasMp3 && (
                <button
                  type="button"
                  onClick={() => handleSwitchAb('voice')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                    abMode === 'voice'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'border border-slate-900/12 dark:border-white/12 text-slate-700 dark:text-slate-300 hover:border-emerald-500/50'
                  }`}
                >
                  {d.abPureVoice}
                </button>
              )}
            </div>

            <audio
              ref={abAudioRef}
              key={activeAudioSrc}
              controls
              src={activeAudioSrc}
              className="w-full"
              onLoadedMetadata={() => {
                if (pendingSeekRef.current !== null && abAudioRef.current) {
                  abAudioRef.current.currentTime = pendingSeekRef.current;
                  pendingSeekRef.current = null;
                  void abAudioRef.current.play().catch(() => {});
                }
              }}
            />
          </div>

          {/* Export Buttons */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {job.hasMixMp3 && (
              <button
                type="button"
                disabled={downloadingKind === 'mix_mp3'}
                onClick={() =>
                  void handleDownload('mix_mp3', `dubsync_${langTag}_master.mp3`, 'audio/mpeg')
                }
                className="btn-vip-gold inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {downloadingKind === 'mix_mp3' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>{d.dlMixMp3}</span>
              </button>
            )}
            {job.hasMixWav && (
              <button
                type="button"
                disabled={downloadingKind === 'mix_wav'}
                onClick={() =>
                  void handleDownload('mix_wav', `dubsync_${langTag}_master.wav`, 'audio/wav')
                }
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 px-3 py-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100 hover:bg-[#d4a853]/12 cursor-pointer disabled:opacity-50"
              >
                {downloadingKind === 'mix_wav' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>{d.dlMixWav}</span>
              </button>
            )}
            {job.hasMp3 && (
              <button
                type="button"
                disabled={downloadingKind === 'mp3'}
                onClick={() =>
                  void handleDownload('mp3', `dubsync_${langTag}_voice.mp3`, 'audio/mpeg')
                }
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-900/12 dark:border-white/12 bg-white dark:bg-[#0b101a] px-3 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-emerald-500/45 cursor-pointer disabled:opacity-50"
              >
                {downloadingKind === 'mp3' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>{d.dlVoiceMp3}</span>
              </button>
            )}
            {job.hasWav && (
              <button
                type="button"
                disabled={downloadingKind === 'wav'}
                onClick={() =>
                  void handleDownload('wav', `dubsync_${langTag}_voice.wav`, 'audio/wav')
                }
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-900/12 dark:border-white/12 bg-white dark:bg-[#0b101a] px-3 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-emerald-500/45 cursor-pointer disabled:opacity-50"
              >
                {downloadingKind === 'wav' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>{d.dlVoiceWav}</span>
              </button>
            )}
            {job.hasBgMp3 && (
              <button
                type="button"
                disabled={downloadingKind === 'bg_mp3'}
                onClick={() =>
                  void handleDownload('bg_mp3', `dubsync_background.mp3`, 'audio/mpeg')
                }
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-900/12 dark:border-white/12 bg-white dark:bg-[#0b101a] px-3 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 cursor-pointer disabled:opacity-50"
              >
                <Music className="h-3.5 w-3.5" />
                <span>{d.dlBgMp3}</span>
              </button>
            )}
            {job.hasSrt && (
              <button
                type="button"
                disabled={downloadingKind === 'srt'}
                onClick={() =>
                  void handleDownload('srt', `dubsync_${langTag}.srt`, 'application/x-subrip')
                }
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-900/12 dark:border-white/12 bg-white dark:bg-[#0b101a] px-3 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 cursor-pointer disabled:opacity-50"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>{d.dlSrt}</span>
              </button>
            )}
            {job.hasAss && (
              <button
                type="button"
                disabled={downloadingKind === 'ass'}
                onClick={() =>
                  void handleDownload('ass', `dubsync_${langTag}.ass`, 'text/plain')
                }
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-900/12 dark:border-white/12 bg-white dark:bg-[#0b101a] px-3 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 cursor-pointer disabled:opacity-50"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>{d.dlAss}</span>
              </button>
            )}
            {job.hasJson && (
              <button
                type="button"
                disabled={downloadingKind === 'json'}
                onClick={() =>
                  void handleDownload('json', `dubsync_${langTag}_sync.json`, 'application/json')
                }
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-900/12 dark:border-white/12 bg-white dark:bg-[#0b101a] px-3 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 cursor-pointer disabled:opacity-50"
              >
                <FileJson className="h-3.5 w-3.5" />
                <span>{d.dlJson}</span>
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
