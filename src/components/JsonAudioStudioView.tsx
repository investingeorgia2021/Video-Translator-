import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  FileAudio,
  FileJson,
  FileText,
  History,
  Languages,
  Loader2,
  Music,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Users,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useGlobalAudioPlayer } from '../contexts/GlobalAudioPlayerContext';
import type { ElevenLabsState } from '../hooks/useElevenLabs';
import { getTargetLangDisplayName, getUiText } from '../i18n/translations';
import { StudioToolsBar } from './StudioToolsBar';
import { WaveformTimeline } from './WaveformTimeline';
import {
  DEFAULT_SPEAKER_CHANNELS,
  MAX_SPEAKER_CHANNELS,
  SAMPLE_DIALOGUE_AUDIO_JSON,
  SAMPLE_PLAIN_TEXT_SCRIPT,
  SAMPLE_SEGMENTS_JSON,
  TARGET_LANGUAGES,
  VOICE_PROFILES,
  applyGlossaryToText,
  createDefaultElevenLabsSettings,
  formatTimecode,
  getTargetLanguageSpec,
  getVoiceForProfileAndLanguage,
  getVoiceProfileSpec,
  isGttsSupported,
  parseSmartAudioInput,
  remapChannelsToTargetLanguage,
  type AudioInputFormat,
  type AudioTimingMode,
  type CustomVoiceRecord,
  type DurationFitMeasureMode,
  type FittedSegmentResult,
  type GlossaryRule,
  type HealthResponse,
  type JobStatusResponse,
  type MasteringPresetId,
  type MeasuredSegmentDuration,
  type ParseDurationFitImportResult,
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
  sanitizeDownloadFilename,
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
import { AudioDubbingStudio } from './AudioDubbingStudio';
import { DurationFitPanel } from './DurationFitPanel';
import { ElevenLabsChannelPanel } from './ElevenLabsChannelPanel';
import type { ActiveProgressInfo } from './Header';
import { VoiceQuickPickerCard } from './VoiceQuickPickerCard';

interface JsonAudioStudioViewProps {
  health: HealthResponse | null;
  elevenLabs: ElevenLabsState;
  targetLang: TargetLanguageCode;
  onChangeTargetLang: (lang: TargetLanguageCode) => void;
  uiLang: UiLanguageCode;
  resetKey?: number;
  externalJson?: string;
  externalPrefillKey?: number;
  onProgressChange?: (info: ActiveProgressInfo | null) => void;
  onSyncDraftForSave?: (payload: {
    title: string;
    segments: Segment[];
    speakerChannels: SpeakerChannel[];
    duration: number;
    completed: boolean;
  }) => void;
  onAudioCompleted?: (durationSec: number) => void;
  onNotify?: (msg: string) => void;
  glossaryRules?: GlossaryRule[];
  onOpenGlossary?: () => void;
  onOpenChapters?: () => void;
  onOpenRecorder?: () => void;
  onOpenCloneSfx?: () => void;
  onOpenCreatorSuite?: (tab: import('../shared/dubsync').CreatorSuiteTab) => void;
  customVoices?: CustomVoiceRecord[];
  onOpenMyVoices?: () => void;
}

function buildMultiCharPrompt(targetLang: TargetLanguageCode): string {
  const spec = getTargetLanguageSpec(targetLang);
  return `Write a ${spec.promptName} (${spec.nativeName}) script/translation as valid JSON for multi-character voice-over.
For each phrase, include "speaker" (character name/role), "voice_profile" chosen from ["man", "woman", "child", "old_man", "old_woman", "young_man", "young_woman", "narrator"], "text" (${spec.promptName}), and "tts_text" (numbers spelled out naturally in ${spec.promptName} words). Optional "start" and "end" timestamps in seconds if synced to a timeline.

Return ONLY valid JSON:
{
  "title": "Title",
  "segments": [
    {
      "speaker": "Man",
      "voice_profile": "man",
      "text": "${spec.sampleGreeting}",
      "tts_text": "${spec.sampleGreeting}"
    }
  ]
}`;
}

const STUDIO_MODE_STORAGE_KEY = 'dubsync_audio_studio_mode';
const TEXT_JSON_SESSION_KEY = 'dubsync_text_json_audio_session';
const TEXT_JSON_CACHE_PREFIX = 'textjson:';

interface SavedTextJsonSession {
  title: string;
  inputFormat: AudioInputFormat;
  rawJson: string;
  segments: Segment[];
  speakerChannels: SpeakerChannel[];
  selectedChannelId: string;
  timingMode: AudioTimingMode;
  pauseBetweenMs: number;
  globalSpeed: number;
  trimInternalPauses: boolean;
  maxAtempo: number;
  masteringPreset: MasteringPresetId;
  musicVolume: number;
  resultAbMode: 'mix' | 'voice';
  jobId: string | null;
  job: JobStatusResponse | null;
}

function formatRelativeTime(ms: number, uiLang: UiLanguageCode): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) {
    return uiLang === 'en' ? 'just now' : uiLang === 'ru' ? 'только что' : 'ახლახან';
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return uiLang === 'en' ? `${diffMin}m ago` : uiLang === 'ru' ? `${diffMin} мин назад` : `${diffMin} წთ წინ`;
  }
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    return uiLang === 'en' ? `${diffHr}h ago` : uiLang === 'ru' ? `${diffHr} ч назад` : `${diffHr} სთ წინ`;
  }
  return new Date(ms).toLocaleDateString(uiLang === 'en' ? 'en-US' : uiLang === 'ru' ? 'ru-RU' : 'ka-GE');
}

export function JsonAudioStudioView({
  health,
  elevenLabs,
  targetLang,
  onChangeTargetLang,
  uiLang,
  resetKey,
  externalJson,
  externalPrefillKey,
  onProgressChange,
  onSyncDraftForSave,
  onAudioCompleted,
  onNotify,
  glossaryRules,
  onOpenGlossary,
  onOpenChapters,
  onOpenRecorder,
  onOpenCloneSfx,
  onOpenCreatorSuite,
  customVoices,
  onOpenMyVoices,
}: JsonAudioStudioViewProps) {
  const t = getUiText(uiLang);
  const targetLangSpec = getTargetLanguageSpec(targetLang);
  const globalPlayer = useGlobalAudioPlayer();

  const savedSessionRef = useRef<SavedTextJsonSession | null | undefined>(undefined);
  if (savedSessionRef.current === undefined) {
    savedSessionRef.current = loadSessionState<SavedTextJsonSession>(TEXT_JSON_SESSION_KEY);
  }
  const initialSession = savedSessionRef.current;

  // ElevenLabs default: Text / JSON -> Audio opens first!
  const [studioMode, setStudioMode] = useState<'dub_file' | 'from_json'>(() => {
    const savedMode = loadSessionState<string>(STUDIO_MODE_STORAGE_KEY);
    return savedMode === 'dub_file' ? 'dub_file' : 'from_json';
  });
  const [inspectorTab, setInspectorTab] = useState<'settings' | 'history'>('settings');
  const [mobilePane, setMobilePane] = useState<'editor' | 'settings' | 'history'>('editor');
  const [segmentsOpen, setSegmentsOpen] = useState(false);
  const [showLogs, setShowLogs] = useState(false);

  const [title, setTitle] = useState(
    () => initialSession?.title || 'ტექსტი / JSON აუდიო პროექტი',
  );
  const [inputFormat, setInputFormat] = useState<AudioInputFormat>(
    () => initialSession?.inputFormat || 'auto',
  );
  const [rawJson, setRawJson] = useState(() => initialSession?.rawJson || '');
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
  const [timingMode, setTimingMode] = useState<AudioTimingMode>(
    () => initialSession?.timingMode || 'sequential',
  );
  const [pauseBetweenMs, setPauseBetweenMs] = useState<number>(() =>
    typeof initialSession?.pauseBetweenMs === 'number' ? initialSession.pauseBetweenMs : 400,
  );
  const [globalSpeed, setGlobalSpeed] = useState<number>(() =>
    typeof initialSession?.globalSpeed === 'number' ? initialSession.globalSpeed : 0,
  );
  const [trimInternalPauses, setTrimInternalPauses] = useState<boolean>(() =>
    typeof initialSession?.trimInternalPauses === 'boolean'
      ? initialSession.trimInternalPauses
      : true,
  );
  const [maxAtempo, setMaxAtempo] = useState<number>(() =>
    typeof initialSession?.maxAtempo === 'number' ? initialSession.maxAtempo : 1.3,
  );
  const [masteringPreset, setMasteringPreset] = useState<MasteringPresetId>(
    () => initialSession?.masteringPreset || 'broadcast_14',
  );
  const [bgFile, setBgFile] = useState<File | null>(null);
  const [bgUploadId, setBgUploadId] = useState<string | null>(null);
  const [bgUploadState, setBgUploadState] = useState<ClientUploadState>(IDLE_UPLOAD_STATE);
  const [musicVolume, setMusicVolume] = useState<number>(() =>
    typeof initialSession?.musicVolume === 'number' ? initialSession.musicVolume : 0.2,
  );
  const [resultAbMode, setResultAbMode] = useState<'mix' | 'voice'>(
    () => initialSession?.resultAbMode || 'mix',
  );
  const [promptCopied, setPromptCopied] = useState(false);
  const [translating, setTranslating] = useState(false);

  // Duration Fit state (timecoded mode)
  const [fitMeasureMode, setFitMeasureMode] = useState<DurationFitMeasureMode>('edge_tts');
  const [fitMeasuredMap, setFitMeasuredMap] = useState<Map<number, MeasuredSegmentDuration>>(
    () => new Map(),
  );
  const [fitUndoMap, setFitUndoMap] = useState<
    Map<number, { prevText: string; prevTtsText: string }>
  >(() => new Map());

  // Generation, Polling, Download & Local Cache State
  const [jobId, setJobId] = useState<string | null>(() => initialSession?.jobId || null);
  const [job, setJob] = useState<JobStatusResponse | null>(() => initialSession?.job || null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [downloadingKind, setDownloadingKind] = useState<string | null>(null);
  const [usingLocalCache, setUsingLocalCache] = useState(false);

  // Voice Preview State
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewChannelId, setPreviewChannelId] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const bgInputRef = useRef<HTMLInputElement>(null);
  const bgAbortRef = useRef<AbortController | null>(null);
  const completedNotifiedRef = useRef<number | null>(
    initialSession?.job?.renderCompletedAt || null,
  );
  const prevResetKeyRef = useRef<number | undefined>(resetKey);

  const selectedChannel =
    speakerChannels.find((c) => c.id === selectedChannelId) || speakerChannels[0];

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

  const parsedResult = useMemo(() => {
    if (!rawJson.trim()) return null;
    return parseSmartAudioInput(rawJson, inputFormat, {
      allowTimeless: true,
      defaultPauseSec: pauseBetweenMs / 1000,
      targetLang,
    });
  }, [rawJson, inputFormat, pauseBetweenMs, targetLang]);

  const applyParsedJsonText = (
    nextRaw: string,
    autoNotify?: string,
    formatOverride?: AudioInputFormat,
  ) => {
    const modeToUse = formatOverride || inputFormat;
    if (formatOverride) setInputFormat(formatOverride);
    setRawJson(nextRaw);
    const res = parseSmartAudioInput(nextRaw, modeToUse, {
      allowTimeless: true,
      defaultPauseSec: pauseBetweenMs / 1000,
      targetLang,
    });
    if (res.ok) {
      setSegments(res.segments);
      if (res.suggestedChannels.length > 0) {
        const remapped = remapChannelsToTargetLanguage(res.suggestedChannels, targetLang).map(
          (ch) => ({ ...ch, rate: globalSpeed }),
        );
        setSpeakerChannels(remapped);
        setSelectedChannelId(remapped[0].id);
      }
      setTimingMode(res.hasTimestamps ? 'timecoded' : 'sequential');
      if (autoNotify && onNotify) onNotify(autoNotify);
    } else if (!nextRaw.trim()) {
      setSegments([]);
    }
  };

  // Handle restore triggered from History tab (even if user clicked it from another tab later)
  useEffect(() => {
    const entry = globalPlayer.pendingRestore;
    if (!entry || entry.source !== 'text_json') return;
    setStudioMode('from_json');
    setTitle(entry.title);
    if (entry.rawDraft) {
      applyParsedJsonText(
        entry.rawDraft,
        uiLang === 'en'
          ? 'Restored script from history.'
          : uiLang === 'ru'
            ? 'Текст восстановлен из истории.'
            : 'ტექსტი აღდგა ისტორიიდან.',
        entry.inputFormat || 'auto',
      );
    }
    setMobilePane('editor');
    globalPlayer.clearPendingRestore();
  }, [globalPlayer.pendingRestore]);

  const handleGlobalSpeedChange = (nextRate: number) => {
    setGlobalSpeed(nextRate);
    setSpeakerChannels((prev) => prev.map((ch) => ({ ...ch, rate: nextRate })));
  };

  const handleUploadBgMusic = async (file: File | undefined) => {
    if (!file) return;
    bgAbortRef.current?.abort();
    const controller = new AbortController();
    bgAbortRef.current = controller;

    setSubmitError(null);
    setBgFile(file);
    setBgUploadId(null);
    setBgUploadState({
      phase: 'uploading',
      percent: 0,
      loadedBytes: 0,
      totalBytes: file.size,
    });

    try {
      const res = await uploadFileChunked(file, {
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
      setBgUploadId(res.uploadId);
      setBgUploadState({
        phase: 'idle',
        percent: 100,
        loadedBytes: file.size,
        totalBytes: file.size,
      });
      onNotify?.(
        uiLang === 'en'
          ? `Background music uploaded: ${file.name}`
          : uiLang === 'ru'
            ? `Фоновая музыка загружена: ${file.name}`
            : `ფონური მუსიკა აიტვირთა: ${file.name}`,
      );
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        setBgUploadState(IDLE_UPLOAD_STATE);
        setBgFile(null);
        setBgUploadId(null);
        return;
      }
      setBgUploadState({
        phase: 'error',
        percent: 0,
        loadedBytes: 0,
        totalBytes: file.size,
        error: err instanceof Error ? err.message : 'ფონური მუსიკის ატვირთვა ვერ მოხერხდა.',
      });
    }
  };

  const handleClearBgMusic = () => {
    bgAbortRef.current?.abort();
    setBgFile(null);
    setBgUploadId(null);
    setBgUploadState(IDLE_UPLOAD_STATE);
    if (bgInputRef.current) bgInputRef.current.value = '';
  };

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    saveSessionState(STUDIO_MODE_STORAGE_KEY, studioMode);
  }, [studioMode]);

  useEffect(() => {
    const payload: SavedTextJsonSession = {
      title,
      inputFormat,
      rawJson,
      segments,
      speakerChannels,
      selectedChannelId,
      timingMode,
      pauseBetweenMs,
      globalSpeed,
      trimInternalPauses,
      maxAtempo,
      masteringPreset,
      musicVolume,
      resultAbMode,
      jobId,
      job,
    };
    saveSessionState(TEXT_JSON_SESSION_KEY, payload);
  }, [
    title,
    inputFormat,
    rawJson,
    segments,
    speakerChannels,
    selectedChannelId,
    timingMode,
    pauseBetweenMs,
    globalSpeed,
    trimInternalPauses,
    maxAtempo,
    masteringPreset,
    musicVolume,
    resultAbMode,
    jobId,
    job,
  ]);

  useEffect(() => {
    setSpeakerChannels((prev) =>
      remapChannelsToTargetLanguage(prev, targetLang).map((ch) =>
        !isGttsSupported(targetLang) && ch.ttsEngine === 'gtts'
          ? { ...ch, ttsEngine: 'edge' }
          : ch,
      ),
    );
  }, [targetLang]);

  const handleClearSavedSession = () => {
    bgAbortRef.current?.abort();
    setTitle('ტექსტი / JSON აუდიო პროექტი');
    setInputFormat('auto');
    setRawJson('');
    setSegments([]);
    setJobId(null);
    setJob(null);
    setSubmitError(null);
    setUsingLocalCache(false);
    setGlobalSpeed(0);
    setTrimInternalPauses(true);
    setMasteringPreset('broadcast_14');
    setBgFile(null);
    setBgUploadId(null);
    setBgUploadState(IDLE_UPLOAD_STATE);
    setMusicVolume(0.2);
    setResultAbMode('mix');
    setSpeakerChannels(remapChannelsToTargetLanguage(DEFAULT_SPEAKER_CHANNELS.slice(0, 4), targetLang));
    setSelectedChannelId('ch1');
    completedNotifiedRef.current = null;
    clearSessionState(TEXT_JSON_SESSION_KEY);
    void deleteCachedAudioBlobsByPrefix(TEXT_JSON_CACHE_PREFIX);
  };

  useEffect(() => {
    if (resetKey === prevResetKeyRef.current) return;
    prevResetKeyRef.current = resetKey;
    if (!resetKey) return;
    handleClearSavedSession();
  }, [resetKey]);

  useEffect(() => {
    if (!externalPrefillKey || !externalJson || !externalJson.trim()) return;
    setStudioMode('from_json');
    applyParsedJsonText(externalJson);
  }, [externalPrefillKey, externalJson]);

  useEffect(() => {
    if (!onProgressChange) return;
    if (
      job &&
      (job.status === 'queued' || job.status === 'processing' || job.status === 'rendering')
    ) {
      onProgressChange({
        studio: 'audio_studio',
        status: job.status,
        progress: job.progress,
      });
    } else {
      onProgressChange(null);
    }
  }, [job?.status, job?.progress, onProgressChange]);

  useEffect(() => {
    if (!onSyncDraftForSave) return;
    onSyncDraftForSave({
      title,
      segments,
      speakerChannels,
      duration: job?.duration || parsedResult?.totalSpan || 0,
      completed: Boolean(job?.status === 'completed' && job?.hasMp3),
    });
  }, [
    title,
    segments,
    speakerChannels,
    job?.duration,
    job?.status,
    job?.hasMp3,
    parsedResult?.totalSpan,
    onSyncDraftForSave,
  ]);

  const cacheCompletedJobBlobs = async (completedJob: JobStatusResponse) => {
    const id = completedJob.jobId;
    const tasks: Array<Promise<void>> = [];
    const fetchAndStore = async (kind: 'mp3' | 'mix_mp3' | 'wav' | 'mix_wav', mime: string) => {
      try {
        const blob = await fetchMediaBlobChunked(`/api/file/${encodeURIComponent(id)}/${kind}`, {
          fallbackMime: mime,
        });
        await saveCachedAudioBlob(`${TEXT_JSON_CACHE_PREFIX}${id}:${kind}`, blob);
      } catch {
        // Ignore background cache failures
      }
    };
    if (completedJob.hasMp3) tasks.push(fetchAndStore('mp3', 'audio/mpeg'));
    if (completedJob.hasMixMp3) tasks.push(fetchAndStore('mix_mp3', 'audio/mpeg'));
    if (completedJob.hasWav) tasks.push(fetchAndStore('wav', 'audio/wav'));
    if (completedJob.hasMixWav) tasks.push(fetchAndStore('mix_wav', 'audio/wav'));
    await Promise.all(tasks);
  };

  useEffect(() => {
    if (!jobId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      try {
        const data = await safeFetchJson<JobStatusResponse>(`/api/status/${encodeURIComponent(jobId)}`);
        if (cancelled) return;
        setUsingLocalCache(false);
        setJob(data);

        if (data.status === 'completed') {
          await cacheCompletedJobBlobs(data);
          if (cancelled) return;

          const isNewCompletion =
            data.renderCompletedAt && completedNotifiedRef.current !== data.renderCompletedAt;
          if (isNewCompletion) {
            const completedAt = data.renderCompletedAt || Date.now();
            completedNotifiedRef.current = completedAt;
            const preferred: 'mix' | 'voice' = data.hasMixMp3 ? 'mix' : 'voice';
            setResultAbMode(preferred);

            const primaryCh = speakerChannels[0];
            const engineLabel =
              primaryCh?.ttsEngine === 'elevenlabs'
                ? 'ElevenLabs'
                : primaryCh?.ttsEngine === 'gemini'
                  ? 'Gemini'
                  : primaryCh?.ttsEngine === 'gtts'
                    ? 'gTTS'
                    : 'Edge Neural';
            const snippet = (rawJson || segments.map((s) => s.text).join(' '))
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 110);

            globalPlayer.recordHistoryEntry({
              id: `textjson-${data.jobId}`,
              jobId: data.jobId,
              source: 'text_json',
              title: title.trim() || 'ტექსტი / JSON აუდიო',
              snippet,
              voiceLabel: primaryCh?.name || 'დიქტორი',
              engineLabel,
              targetLang,
              segmentCount: data.placedSegments.length || segments.length,
              durationSec: data.duration || 0,
              hasMp3: Boolean(data.hasMp3),
              hasMixMp3: Boolean(data.hasMixMp3),
              hasWav: Boolean(data.hasWav),
              hasMixWav: Boolean(data.hasMixWav),
              cachePrefix: TEXT_JSON_CACHE_PREFIX,
              createdAtMs: completedAt,
              rawDraft: rawJson,
              inputFormat,
            });

            globalPlayer.loadAndPlayTrack(
              {
                id: `textjson-${data.jobId}`,
                jobId: data.jobId,
                title: title.trim() || 'ტექსტი / JSON აუდიო',
                subtitle: `${primaryCh?.name || engineLabel} · ${data.placedSegments.length} ფრაზა`,
                durationSec: data.duration || 0,
                hasMp3: Boolean(data.hasMp3),
                hasMixMp3: Boolean(data.hasMixMp3),
                hasWav: Boolean(data.hasWav),
                hasMixWav: Boolean(data.hasMixWav),
                cachePrefix: TEXT_JSON_CACHE_PREFIX,
                targetLang,
                source: 'text_json',
                version: completedAt,
              },
              { autoPlay: true, preferredMode: preferred },
            );

            if (onAudioCompleted) onAudioCompleted(data.duration);
            if (speakerChannels.some((c) => c.ttsEngine === 'elevenlabs') && elevenLabs.connected) {
              void elevenLabs.connect();
            }
            onNotify?.(
              data.hasMixMp3
                ? 'აუდიო ფონური მუსიკით მზადაა!'
                : 'აუდიო (MP3 + WAV) მზადაა!',
            );
          }
        }

        if (
          data.status === 'queued' ||
          data.status === 'processing' ||
          data.status === 'rendering'
        ) {
          timer = setTimeout(poll, 1100);
        }
      } catch (err) {
        if (cancelled) return;
        if (isHttpStatus(err, 404)) {
          const [cachedMp3, cachedMix] = await Promise.all([
            getCachedAudioBlob(`${TEXT_JSON_CACHE_PREFIX}${jobId}:mp3`),
            getCachedAudioBlob(`${TEXT_JSON_CACHE_PREFIX}${jobId}:mix_mp3`),
          ]);
          if (cancelled) return;
          if (cachedMp3 || cachedMix) {
            setUsingLocalCache(true);
            setSubmitError(null);
            return;
          }
          setJobId(null);
          setJob(null);
          setUsingLocalCache(false);
          return;
        }
        timer = setTimeout(poll, 2200);
      }
    };

    void poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [jobId]);

  const handleDownloadFile = async (
    kind: 'mp3' | 'mix_mp3' | 'wav' | 'mix_wav' | 'srt' | 'json',
    suffix: string,
    ext: string,
    mime: string,
  ) => {
    const activeJobId = job?.jobId || jobId;
    if (!activeJobId) return;
    setDownloadingKind(kind);
    setSubmitError(null);
    const filename = sanitizeDownloadFilename(
      title ? `${title}${suffix}` : `dubsync_${targetLang}${suffix}`,
      `dubsync_${targetLang}${suffix}`,
      ext,
    );
    try {
      let blob: Blob | null = null;
      if (!usingLocalCache) {
        try {
          blob = await fetchMediaBlobChunked(
            `/api/file/${encodeURIComponent(activeJobId)}/${kind}`,
            { fallbackMime: mime },
          );
        } catch (serverErr) {
          const cached = await getCachedAudioBlob(`${TEXT_JSON_CACHE_PREFIX}${activeJobId}:${kind}`);
          if (cached) {
            blob = cached;
            setUsingLocalCache(true);
          } else {
            throw serverErr;
          }
        }
      } else {
        blob = await getCachedAudioBlob(`${TEXT_JSON_CACHE_PREFIX}${activeJobId}:${kind}`);
      }
      if (!blob || blob.size === 0) {
        throw new Error('ფაილი ვერ მოიძებნა — გთხოვთ თავიდან დააგენერიროთ.');
      }
      triggerBlobDownload(blob, filename);
      if (kind === 'mp3' || kind === 'mix_mp3' || kind === 'wav' || kind === 'mix_wav') {
        void saveCachedAudioBlob(`${TEXT_JSON_CACHE_PREFIX}${activeJobId}:${kind}`, blob);
      }
      onNotify?.(`ჩამოტვირთვა დაიწყო: ${filename}`);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'აუდიო ფაილის ჩამოტვირთვა ვერ მოხერხდა.');
    } finally {
      setDownloadingKind(null);
    }
  };

  const updateChannel = (channelId: string, patch: Partial<SpeakerChannel>) => {
    setSpeakerChannels((prev) =>
      prev.map((c) => (c.id === channelId ? { ...c, ...patch } : c)),
    );
  };

  useEffect(() => {
    if (
      selectedChannel &&
      selectedChannel.ttsEngine === 'elevenlabs' &&
      elevenLabs.voices.length > 0 &&
      !elevenLabs.voices.some((v) => v.voiceId === selectedChannel.voice)
    ) {
      const first = elevenLabs.voices[0];
      updateChannel(selectedChannel.id, {
        voice: first.voiceId,
        elevenLabs: {
          ...(selectedChannel.elevenLabs || createDefaultElevenLabsSettings(targetLang)),
          voiceName: first.name,
        },
      });
    }
  }, [selectedChannel?.id, selectedChannel?.ttsEngine, selectedChannel?.voice, elevenLabs.voices]);

  const handleSwitchChannelEngine = (ch: SpeakerChannel, nextEngine: TtsEngine) => {
    if (nextEngine === 'elevenlabs') {
      const existingMatch = elevenLabs.voices.find((v) => v.voiceId === ch.voice);
      const chosen = existingMatch || elevenLabs.voices[0];
      updateChannel(ch.id, {
        ttsEngine: 'elevenlabs',
        voice: chosen?.voiceId || '',
        elevenLabs: {
          ...(ch.elevenLabs || createDefaultElevenLabsSettings(targetLang)),
          ...(chosen?.name ? { voiceName: chosen.name } : {}),
        },
      });
      return;
    }
    if (nextEngine === 'edge') {
      updateChannel(ch.id, {
        ttsEngine: 'edge',
        voice: getVoiceForProfileAndLanguage(ch.voiceProfile, targetLang),
      });
      return;
    }
    if (nextEngine === 'gemini') {
      updateChannel(ch.id, {
        ttsEngine: 'gemini',
        voice: 'Charon',
      });
      return;
    }
    updateChannel(ch.id, { ttsEngine: nextEngine });
  };

  const handleSelectProfile = (channelId: string, profileId: VoiceProfileId) => {
    const spec = getVoiceProfileSpec(profileId);
    updateChannel(channelId, {
      voiceProfile: profileId,
      name: spec.label,
      ttsEngine: 'edge',
      voice: getVoiceForProfileAndLanguage(profileId, targetLang),
      rate: spec.defaultRate,
      pitch: spec.defaultPitch,
    });
  };

  const addSpeakerChannel = () => {
    if (speakerChannels.length >= MAX_SPEAKER_CHANNELS) return;
    const usedIds = new Set(speakerChannels.map((c) => c.id));
    const template =
      DEFAULT_SPEAKER_CHANNELS.find((d) => !usedIds.has(d.id)) ||
      DEFAULT_SPEAKER_CHANNELS[speakerChannels.length % DEFAULT_SPEAKER_CHANNELS.length];
    const nextChannel = {
      ...template,
      voice: getVoiceForProfileAndLanguage(template.voiceProfile, targetLang),
      id: `ch${speakerChannels.length + 1}`,
    };
    const safeId = usedIds.has(nextChannel.id)
      ? `ch${Date.now().toString().slice(-3)}`
      : nextChannel.id;
    const created = { ...nextChannel, id: safeId };
    setSpeakerChannels((prev) => [...prev, created]);
    setSelectedChannelId(created.id);
  };

  const removeSpeakerChannel = (channelId: string) => {
    if (speakerChannels.length <= 1) return;
    const next = speakerChannels.filter((c) => c.id !== channelId);
    setSpeakerChannels(next);
    if (selectedChannelId === channelId) setSelectedChannelId(next[0].id);
    setSegments((prev) =>
      prev.map((s) => (s.channelId === channelId ? { ...s, channelId: next[0].id } : s)),
    );
  };

  const handleVoicePreview = async (channelOverride?: SpeakerChannel) => {
    const ch = channelOverride || selectedChannel;
    if (!ch) return;
    setPreviewLoading(true);
    setPreviewChannelId(ch.id);
    setPreviewError(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    const matchingSeg = segments.find((s) => (s.channelId || speakerChannels[0]?.id) === ch.id);
    const sampleText =
      matchingSeg?.tts_text?.trim() ||
      segments[0]?.tts_text?.trim() ||
      targetLangSpec.sampleGreeting;
    try {
      const blob = await safeFetchAudioBlob('/api/tts-preview', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...elevenLabs.getAuthHeaders(),
        },
        body: JSON.stringify({
          text: sampleText,
          ttsEngine: ch.ttsEngine,
          voice: ch.voice,
          rate: ch.rate,
          pitch: ch.pitch,
          voiceProfile: ch.voiceProfile,
          customVoiceProfile: ch.customVoiceProfile,
          elevenLabs: ch.elevenLabs,
          targetLang,
          glossaryRules: (glossaryRules || []).filter((r) => r.enabled),
        }),
      });
      setPreviewUrl(URL.createObjectURL(blob));
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'ხმის ტესტის შეცდომა.');
    } finally {
      setPreviewLoading(false);
      setPreviewChannelId(null);
    }
  };

  // Per-line instant TTS preview cache inside Text/JSON studio
  const lineAudioRef = useRef<HTMLAudioElement | null>(null);
  const lineCacheRef = useRef<Map<string, { url: string; durSec: number }>>(new Map());
  const [lineLoadingId, setLineLoadingId] = useState<number | null>(null);
  const [linePlayingId, setLinePlayingId] = useState<number | null>(null);
  const [lineDurations, setLineDurations] = useState<Map<number, number>>(() => new Map());

  useEffect(() => {
    const cache = lineCacheRef.current;
    return () => {
      if (lineAudioRef.current) {
        lineAudioRef.current.pause();
        lineAudioRef.current = null;
      }
      for (const entry of cache.values()) {
        URL.revokeObjectURL(entry.url);
      }
      cache.clear();
    };
  }, []);

  const handleLinePreview = async (seg: Segment, forceRegen = false) => {
    if (linePlayingId === seg.id && !forceRegen) {
      lineAudioRef.current?.pause();
      setLinePlayingId(null);
      return;
    }
    lineAudioRef.current?.pause();
    setLinePlayingId(null);

    const ch =
      speakerChannels.find((c) => c.id === (seg.channelId || speakerChannels[0]?.id)) ||
      speakerChannels[0];
    const spokenText = (seg.tts_text || seg.text || '').trim();
    if (!spokenText) return;

    const activeRules = (glossaryRules || []).filter((r) => r.enabled);
    const key = JSON.stringify([
      spokenText,
      ch?.ttsEngine || 'edge',
      ch?.voice || 'ka-GE-GiorgiNeural',
      ch?.rate ?? 0,
      ch?.pitch ?? 0,
      activeRules.map((r) => [r.term, r.replacement, r.caseSensitive, r.wholeWord]),
    ]);

    let entry = !forceRegen ? lineCacheRef.current.get(key) : undefined;
    if (!entry) {
      setLineLoadingId(seg.id);
      try {
        const blob = await safeFetchAudioBlob('/api/tts-preview', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...elevenLabs.getAuthHeaders(),
          },
          body: JSON.stringify({
            text: spokenText,
            ttsEngine: ch?.ttsEngine || 'edge',
            voice: ch?.voice || 'ka-GE-GiorgiNeural',
            rate: ch?.rate ?? 0,
            pitch: ch?.pitch ?? 0,
            voiceProfile: ch?.voiceProfile || seg.voiceProfile,
            customVoiceProfile: ch?.customVoiceProfile,
            elevenLabs: ch?.elevenLabs,
            targetLang,
            glossaryRules: activeRules,
          }),
        });
        const url = URL.createObjectURL(blob);
        const probe = new Audio(url);
        const durSec = await new Promise<number>((resolve) => {
          probe.addEventListener('loadedmetadata', () =>
            resolve(Number.isFinite(probe.duration) ? probe.duration : 0),
          );
          probe.addEventListener('error', () => resolve(0));
        });
        const prev = lineCacheRef.current.get(key);
        if (prev) URL.revokeObjectURL(prev.url);
        entry = { url, durSec };
        lineCacheRef.current.set(key, entry);
        if (durSec > 0) {
          setLineDurations((m) => {
            const next = new Map(m);
            next.set(seg.id, durSec);
            return next;
          });
        }
      } catch (err) {
        onNotify?.(err instanceof Error ? err.message : 'ფრაზის მოსმენა ვერ მოხერხდა.');
        setLineLoadingId(null);
        return;
      } finally {
        setLineLoadingId(null);
      }
    }

    const player = new Audio(entry.url);
    lineAudioRef.current = player;
    setLinePlayingId(seg.id);
    player.onended = () => setLinePlayingId(null);
    player.onerror = () => setLinePlayingId(null);
    void player.play().catch(() => setLinePlayingId(null));
  };

  const handleJsonFileUpload = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    const baseName = file.name.replace(/\.[^.]+$/, '');
    if (baseName) setTitle(baseName);
    const trimmed = text.trim();
    const isTxt = file.name.toLowerCase().endsWith('.txt');
    const looksJson = trimmed.startsWith('{') || trimmed.startsWith('[');
    const nextMode: AudioInputFormat = isTxt && !looksJson ? 'plain_text' : 'auto';
    applyParsedJsonText(text, `ფაილი „${file.name}“ ჩაიტვირთა.`, nextMode);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(buildMultiCharPrompt(targetLang));
      setPromptCopied(true);
      setTimeout(() => setPromptCopied(false), 2200);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleTranslateSegments = async () => {
    if (segments.length === 0 || translating) return;
    setTranslating(true);
    setSubmitError(null);
    try {
      const data = await safeFetchJson<{ ok: boolean; segments: Segment[] }>(
        '/api/translate-segments',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ segments, targetLang }),
        },
      );
      if (Array.isArray(data.segments) && data.segments.length > 0) {
        setSegments(data.segments);
        setRawJson(JSON.stringify({ title, segments: data.segments }, null, 2));
        onNotify?.(t.dubbing.translatedToast);
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'თარგმნა ვერ მოხერხდა.');
    } finally {
      setTranslating(false);
    }
  };

  const handleAddBlankSegment = () => {
    const last = segments[segments.length - 1];
    const start = last ? Number((last.end + pauseBetweenMs / 1000).toFixed(2)) : 0;
    const end = Number((start + 2.5).toFixed(2));
    const nextSeg: Segment = {
      id: segments.length + 1,
      start,
      end,
      original: '',
      text: 'ახალი ფრაზა.',
      tts_text: 'ახალი ფრაზა.',
      channelId: selectedChannel?.id || speakerChannels[0]?.id || 'ch1',
    };
    setSegments((prev) => [...prev, nextSeg]);
    setSegmentsOpen(true);
  };

  const handleSegmentUpdate = (id: number, patch: Partial<Segment>) => {
    setSegments((prev) =>
      prev.map((s) =>
        s.id === id
          ? {
              ...s,
              ...patch,
              ...(patch.text !== undefined ? { tts_text: patch.text } : {}),
            }
          : s,
      ),
    );
  };

  const handleDeleteSegment = (id: number) => {
    setSegments((prev) => prev.filter((s) => s.id !== id).map((s, idx) => ({ ...s, id: idx + 1 })));
  };

  const handleAssignBulk = (mode: 'all_ch1' | 'alternate') => {
    const ch1 = speakerChannels[0]?.id || 'ch1';
    const ch2 = speakerChannels[1]?.id || ch1;
    setSegments((prev) =>
      prev.map((s, idx) => ({
        ...s,
        channelId: mode === 'all_ch1' ? ch1 : idx % 2 === 0 ? ch1 : ch2,
      })),
    );
  };

  const handleApplyAudioFitResults = (
    updatedSegments: Segment[],
    results: FittedSegmentResult[],
  ) => {
    const nextUndo = new Map(fitUndoMap);
    for (const r of results) {
      if (r.changed && !nextUndo.has(r.id)) {
        nextUndo.set(r.id, { prevText: r.prevText, prevTtsText: r.prevTtsText });
      }
    }
    setFitUndoMap(nextUndo);
    setSegments(updatedSegments);
    setRawJson(JSON.stringify({ title, segments: updatedSegments }, null, 2));
  };

  const handleApplyAudioExternalImport = (parsed: ParseDurationFitImportResult) => {
    const nextUndo = new Map(fitUndoMap);
    for (const d of parsed.diffs) {
      if (d.changed && !nextUndo.has(d.id)) {
        nextUndo.set(d.id, { prevText: d.prevText, prevTtsText: d.prevTtsText });
      }
    }
    setFitUndoMap(nextUndo);
    setFitMeasuredMap(new Map());
    setSegments(parsed.mergedSegments);
    setRawJson(JSON.stringify({ title, segments: parsed.mergedSegments }, null, 2));
  };

  const handleUndoAudioFitAll = () => {
    if (fitUndoMap.size === 0) return;
    const restored = segments.map((s) => {
      const entry = fitUndoMap.get(s.id);
      return entry ? { ...s, text: entry.prevText, tts_text: entry.prevTtsText } : s;
    });
    setSegments(restored);
    setRawJson(JSON.stringify({ title, segments: restored }, null, 2));
    setFitUndoMap(new Map());
    setFitMeasuredMap(new Map());
  };

  const handleGenerateAudio = async () => {
    if (segments.length === 0) return;
    setIsSubmitting(true);
    setSubmitError(null);
    completedNotifiedRef.current = null;

    try {
      const ch1 = speakerChannels[0] || DEFAULT_SPEAKER_CHANNELS[0];
      const data = await safeFetchJson<{ ok: boolean; jobId: string }>('/api/audio-from-json', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...elevenLabs.getAuthHeaders(),
        },
        body: JSON.stringify({
          title,
          segments,
          rawText: rawJson,
          inputFormat,
          timingMode,
          pauseBetweenMs,
          maxAtempo,
          trimInternalPauses,
          speakerChannels,
          ttsEngine: ch1.ttsEngine,
          voice: ch1.voice,
          rate: ch1.rate,
          pitch: ch1.pitch,
          elevenLabs: ch1.elevenLabs,
          targetLang,
          bgAudioUploadId: bgUploadId || undefined,
          musicVolume,
          masteringPreset,
          glossaryRules: (glossaryRules || []).filter((r) => r.enabled),
        }),
      });
      setJob(null);
      setJobId(data.jobId);
      setResultAbMode(bgUploadId ? 'mix' : 'voice');
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'აუდიოს გენერაცია ვერ დაიწყო.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePlayCurrentInGlobal = () => {
    if (!job || !(job.hasMp3 || job.hasMixMp3)) return;
    globalPlayer.loadAndPlayTrack(
      {
        id: `textjson-${job.jobId}`,
        jobId: job.jobId,
        title: title.trim() || 'ტექსტი / JSON აუდიო',
        subtitle: `${speakerChannels[0]?.name || 'Edge Neural'} · ${job.placedSegments.length} ფრაზა`,
        durationSec: job.duration || 0,
        hasMp3: Boolean(job.hasMp3),
        hasMixMp3: Boolean(job.hasMixMp3),
        hasWav: Boolean(job.hasWav),
        hasMixWav: Boolean(job.hasMixWav),
        cachePrefix: TEXT_JSON_CACHE_PREFIX,
        targetLang,
        source: 'text_json',
        version: job.renderCompletedAt || Date.now(),
      },
      { autoPlay: true, preferredMode: job.hasMixMp3 ? resultAbMode : 'voice' },
    );
  };

  const isBgUploading = bgUploadState.phase === 'uploading' || bgUploadState.phase === 'assembling';
  const isBusy =
    isSubmitting || job?.status === 'queued' || job?.status === 'processing' || job?.status === 'rendering';
  const isReadyResult = Boolean(job && job.status === 'completed' && (job.hasMp3 || job.hasMixMp3));
  const charCount = rawJson.length;
  const textJsonHistory = globalPlayer.history;

  return (
    <div className="space-y-4">
      {/* Compact Monochrome Sub-mode Switcher: Text/JSON TTS (Default) | Audio File Dubbing */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-900/10 dark:border-white/[0.08] pb-3">
        <div className="inline-flex rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-slate-100 dark:bg-[#0d1118] p-0.5">
          <button
            type="button"
            onClick={() => setStudioMode('from_json')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              studioMode === 'from_json'
                ? 'bg-white dark:bg-[#d4a853]/18 text-[#7c5310] dark:text-[#f4d794] shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-zinc-950 dark:hover:text-zinc-100'
            }`}
          >
            <FileText className="h-3.5 w-3.5 shrink-0" />
            <span>{t.audioDub.tabFromJson}</span>
          </button>
          <button
            type="button"
            onClick={() => setStudioMode('dub_file')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              studioMode === 'dub_file'
                ? 'bg-white dark:bg-[#d4a853]/18 text-[#7c5310] dark:text-[#f4d794] shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-zinc-950 dark:hover:text-zinc-100'
            }`}
          >
            <FileAudio className="h-3.5 w-3.5 shrink-0" />
            <span>{t.audioDub.tabDubFile}</span>
          </button>
        </div>

        {studioMode === 'from_json' && (
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            <span>{segments.length} {t.common.segments}</span>
            <span aria-hidden="true">·</span>
            <span>{speakerChannels.length} {t.common.channels}</span>
            <span aria-hidden="true">·</span>
            <span>{targetLangSpec.nativeName}</span>
          </div>
        )}
      </div>

      {studioMode === 'dub_file' ? (
        <AudioDubbingStudio
          health={health}
          elevenLabs={elevenLabs}
          targetLang={targetLang}
          onChangeTargetLang={onChangeTargetLang}
          uiLang={uiLang}
          resetKey={resetKey}
          onProgressChange={onProgressChange}
          onAudioCompleted={onAudioCompleted}
          onNotify={onNotify}
        />
      ) : (
        <>
          {onOpenGlossary && onOpenChapters && onOpenRecorder && onOpenCloneSfx && (
            <StudioToolsBar
              activeGlossaryCount={(glossaryRules || []).filter((r) => r.enabled).length}
              elevenLabsConnected={elevenLabs.connected}
              onOpenGlossary={onOpenGlossary}
              onOpenChapters={onOpenChapters}
              onOpenRecorder={onOpenRecorder}
              onOpenCloneSfx={onOpenCloneSfx}
              onOpenCreatorSuite={onOpenCreatorSuite}
            />
          )}

          {segments.length > 0 && (
            <WaveformTimeline
              segments={segments}
              speakerChannels={speakerChannels}
              durationSec={job?.duration || 0}
              currentTime={globalPlayer.currentTime}
              audioUrl={
                job && (job.hasMixMp3 || job.hasMp3)
                  ? `/api/file/${job.jobId}/${job.hasMixMp3 ? 'mix_mp3' : 'mp3'}`
                  : null
              }
              onSeek={(sec) => globalPlayer.seek(sec)}
              onChangeSegments={(next) => {
                setSegments(next);
              }}
              onNotify={onNotify}
              title="ტაიმლაინი (ტექსტი / JSON)"
            />
          )}

          {/* Mobile Pane Switcher (Editor / Settings / History) */}
          <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-slate-100 dark:bg-[#0d1118] p-0.5 lg:hidden">
            {(
              [
                {
                  id: 'editor' as const,
                  label: uiLang === 'en' ? 'Editor' : uiLang === 'ru' ? 'Редактор' : 'რედაქტორი',
                },
                {
                  id: 'settings' as const,
                  label: uiLang === 'en' ? 'Settings' : uiLang === 'ru' ? 'Настройки' : 'პარამეტრები',
                },
                {
                  id: 'history' as const,
                  label:
                    uiLang === 'en'
                      ? `History (${textJsonHistory.length})`
                      : uiLang === 'ru'
                        ? `История (${textJsonHistory.length})`
                        : `ისტორია (${textJsonHistory.length})`,
                },
              ]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMobilePane(tab.id);
                  if (tab.id === 'settings' || tab.id === 'history') setInspectorTab(tab.id);
                }}
                className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  mobilePane === tab.id
                    ? 'bg-white dark:bg-[#d4a853]/18 text-[#7c5310] dark:text-[#f4d794] shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* ElevenLabs 2-Pane Interior: Central Editor Canvas + Right Inspector Panel */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            {/* CENTRAL SCRIPT EDITOR */}
            <div
              className={`lg:col-span-7 xl:col-span-8 min-w-0 space-y-5 ${
                mobilePane !== 'editor' ? 'hidden lg:block' : ''
              }`}
            >
              {/* Main Editor Canvas */}
              <section className="rounded-xl border border-slate-900/10 dark:border-white/[0.08] studio-panel overflow-hidden">
                {/* Editor Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-900/10 dark:border-white/[0.08] px-4 py-2.5 bg-zinc-50/70 dark:bg-[#080b12]/60">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {/* Input Format Segmented Control */}
                    <div className="inline-flex rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#07090e] p-0.5">
                      {(
                        [
                          {
                            id: 'auto' as AudioInputFormat,
                            label: uiLang === 'en' ? 'Auto' : uiLang === 'ru' ? 'Авто' : 'ავტო',
                          },
                          {
                            id: 'plain_text' as AudioInputFormat,
                            label: uiLang === 'en' ? 'Text' : uiLang === 'ru' ? 'Текст' : 'ტექსტი',
                          },
                          { id: 'json' as AudioInputFormat, label: 'JSON' },
                        ]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => applyParsedJsonText(rawJson, undefined, opt.id)}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                            inputFormat === opt.id
                              ? 'bg-gradient-to-b from-[#e2ba64] to-[#c49334] text-[#0b0e15]'
                              : 'text-slate-600 dark:text-slate-400 hover:text-zinc-950 dark:hover:text-zinc-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {/* File Upload */}
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".json,.txt,text/plain,application/json"
                      className="hidden"
                      onChange={(e) => void handleJsonFileUpload(e.target.files?.[0])}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#07090e] px-2.5 py-1.5 text-[11px] font-medium text-slate-800 dark:text-slate-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5 shrink-0" />
                      <span>{t.audioStudio.uploadJson}</span>
                    </button>
                  </div>

                  {/* Sample & Prompt Actions */}
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        applyParsedJsonText(
                          SAMPLE_PLAIN_TEXT_SCRIPT,
                          'ჩაიტვირთა უბრალო ტექსტის ნიმუში.',
                          'plain_text',
                        )
                      }
                      className="rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
                    >
                      {uiLang === 'en' ? 'Text Sample' : uiLang === 'ru' ? 'Пример текста' : 'ტექსტის ნიმუში'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        applyParsedJsonText(
                          SAMPLE_DIALOGUE_AUDIO_JSON,
                          'ჩაიტვირთა JSON დიალოგის ნიმუში.',
                          'json',
                        )
                      }
                      className="rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
                    >
                      JSON
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        applyParsedJsonText(
                          SAMPLE_SEGMENTS_JSON,
                          'ჩაიტვირთა ტაიმკოდებიანი ნიმუში.',
                          'json',
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
                    >
                      <Clock className="h-3 w-3" />
                      <span>{uiLang === 'en' ? 'Timecoded' : uiLang === 'ru' ? 'Таймкоды' : 'ტაიმკოდები'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyPrompt()}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
                    >
                      {promptCopied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                      <span>{promptCopied ? t.audioStudio.promptCopied : t.audioStudio.copyPrompt}</span>
                    </button>
                  </div>
                </div>

                {/* Title Input */}
                <div className="px-4 pt-3.5 sm:px-5">
                  <input
                    id="audio-project-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={t.audioStudio.projectTitlePlaceholder}
                    className="w-full bg-transparent text-base font-semibold tracking-tight text-slate-900 dark:text-slate-50 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none"
                  />
                </div>

                {/* Spacious Distraction-Free Script Textarea */}
                <div className="px-4 py-3 sm:px-5">
                  <textarea
                    value={rawJson}
                    onChange={(e) => applyParsedJsonText(e.target.value)}
                    rows={12}
                    spellCheck={false}
                    placeholder={
                      inputFormat === 'json'
                        ? `ჩასვით ნებისმიერი JSON — ტაიმკოდებით ან ტაიმკოდების გარეშე:\n[\n  { "speaker": "კაცი", "voice_profile": "man", "text": "გამარჯობა!" },\n  { "speaker": "ქალი", "voice_profile": "woman", "text": "როგორ ხარ?" }\n]`
                        : `დაიწყეთ ტექსტის აკრეფა ან ჩასვით აბზაცები, დიქტორის სახელებით ან JSON ფორმატში...\n\nნინო: გამარჯობა! დღეს ახალ აუდიო ეპიზოდს ვწერთ.\n\nგიორგი: მოგესალმებით ყველას! შეგიძლიათ ატვირთოთ .txt ან .json ფაილიც.`
                    }
                    className={`w-full min-h-[260px] resize-y bg-transparent text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none ${
                      inputFormat === 'json' ? 'font-mono text-[13px]' : 'font-sans'
                    }`}
                  />
                </div>

                {/* Inline Parse Feedback */}
                {parsedResult && (
                  <div className="px-4 pb-2 sm:px-5">
                    <div
                      className={`flex flex-wrap items-center justify-between gap-2 text-xs ${
                        parsedResult.ok
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      <span className="font-mono">{parsedResult.ok ? parsedResult.summary : parsedResult.error}</span>
                      {!parsedResult.ok && inputFormat === 'json' && rawJson.trim() && (
                        <button
                          type="button"
                          onClick={() => applyParsedJsonText(rawJson, undefined, 'plain_text')}
                          className="underline cursor-pointer"
                        >
                          {uiLang === 'en' ? 'Parse as plain text' : 'მარტო ტექსტად წაკითხვა'}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {submitError && (
                  <div className="mx-4 mb-3 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 sm:mx-5">
                    {submitError}
                  </div>
                )}

                {/* Bottom Action Bar (ElevenLabs Character Counter + Primary Generate Button) */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-900/10 dark:border-white/[0.08] px-4 py-3 sm:px-5 bg-zinc-50/60 dark:bg-[#080b12]/60">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    <span>{charCount} {uiLang === 'en' ? 'chars' : uiLang === 'ru' ? 'симв.' : 'სიმბ.'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{segments.length} {t.common.segments}</span>
                    {segments.length > 0 && health?.geminiConfigured && (
                      <>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          disabled={translating || isBusy}
                          onClick={() => void handleTranslateSegments()}
                          className="inline-flex items-center gap-1 font-sans text-xs font-medium text-slate-800 dark:text-slate-200 hover:underline cursor-pointer disabled:opacity-45"
                        >
                          {translating ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Sparkles className="h-3 w-3" />
                          )}
                          <span>
                            {translating
                              ? t.dubbing.translatingBtn
                              : `${t.dubbing.translateBtn} (${targetLangSpec.nativeName})`}
                          </span>
                        </button>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2 ml-auto">
                    {rawJson.trim() && (
                      <button
                        type="button"
                        onClick={handleClearSavedSession}
                        title={uiLang === 'en' ? 'Clear' : uiLang === 'ru' ? 'Очистить' : 'გასუფთავება'}
                        className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#07090e] px-3 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-zinc-950 dark:hover:text-zinc-100 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">
                          {uiLang === 'en' ? 'Clear' : uiLang === 'ru' ? 'Очистить' : 'გასუფთავება'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy || isBgUploading || segments.length === 0}
                      onClick={() => void handleGenerateAudio()}
                      className="btn-vip-gold inline-flex h-9 items-center justify-center gap-2 rounded-lg px-4 sm:px-5 text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      {isBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                      ) : (
                        <Wand2 className="h-4 w-4 shrink-0" />
                      )}
                      <span>
                        {isBusy ? t.audioStudio.generatingBtn : t.audioStudio.generateBtn}
                      </span>
                    </button>
                  </div>
                </div>
              </section>

              {/* Inline Generation Progress / Ready Summary Strip */}
              {job && (
                <section className="rounded-xl border border-slate-900/10 dark:border-white/[0.08] studio-panel p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      {job.status === 'completed' ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : isBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin text-slate-900 dark:text-slate-100 shrink-0" />
                      ) : null}
                      <span className="font-semibold text-slate-900 dark:text-slate-50">
                        {job.status === 'completed'
                          ? uiLang === 'en'
                            ? 'Audio ready'
                            : uiLang === 'ru'
                              ? 'Аудио готово'
                              : 'აუდიო მზადაა'
                          : job.status === 'error'
                            ? uiLang === 'en'
                              ? 'Error'
                              : uiLang === 'ru'
                                ? 'Ошибка'
                                : 'შეცდომა'
                            : t.header.renderingLive}
                      </span>
                      {isReadyResult && (
                        <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          · {formatTimecode(job.duration)} · {job.placedSegments.length} {t.common.segments}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {isReadyResult && (
                        <>
                          <button
                            type="button"
                            onClick={handlePlayCurrentInGlobal}
                            className="btn-vip-gold inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-[11px] font-semibold cursor-pointer"
                          >
                            <Play className="h-3 w-3 fill-current" />
                            <span>{uiLang === 'en' ? 'Play' : uiLang === 'ru' ? 'Слушать' : 'მოსმენა'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={downloadingKind !== null}
                            onClick={() =>
                              void handleDownloadFile(
                                job.hasMixMp3 ? 'mix_mp3' : 'mp3',
                                job.hasMixMp3 ? '_mix' : '',
                                '.mp3',
                                'audio/mpeg',
                              )
                            }
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-200 dark:border-zinc-700 px-2.5 text-[11px] font-medium text-slate-900 dark:text-slate-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                          >
                            {downloadingKind === (job.hasMixMp3 ? 'mix_mp3' : 'mp3') ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Download className="h-3 w-3" />
                            )}
                            <span>MP3</span>
                          </button>
                          {(job.hasMixWav || job.hasWav) && (
                            <button
                              type="button"
                              disabled={downloadingKind !== null}
                              onClick={() =>
                                void handleDownloadFile(
                                  job.hasMixWav ? 'mix_wav' : 'wav',
                                  job.hasMixWav ? '_mix' : '',
                                  '.wav',
                                  'audio/wav',
                                )
                              }
                              className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-200 dark:border-zinc-700 px-2.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                            >
                              {downloadingKind === (job.hasMixWav ? 'mix_wav' : 'wav') ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Download className="h-3 w-3" />
                              )}
                              <span>WAV</span>
                            </button>
                          )}
                          {job.hasSrt && !usingLocalCache && (
                            <button
                              type="button"
                              disabled={downloadingKind !== null}
                              onClick={() =>
                                void handleDownloadFile('srt', '', '.srt', 'application/x-subrip')
                              }
                              className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-200 dark:border-zinc-700 px-2 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                            >
                              <span>SRT</span>
                            </button>
                          )}
                          {job.hasJson && !usingLocalCache && (
                            <button
                              type="button"
                              disabled={downloadingKind !== null}
                              onClick={() =>
                                void handleDownloadFile('json', '_sync', '.json', 'application/json')
                              }
                              className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-200 dark:border-zinc-700 px-2 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                            >
                              <span>JSON</span>
                            </button>
                          )}
                        </>
                      )}
                      {job.logs.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowLogs((prev) => !prev)}
                          className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 cursor-pointer"
                        >
                          <span>{showLogs ? 'ლოგის დამალვა' : 'ლოგი'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {job.status !== 'completed' && (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/85 dark:bg-white/[0.08]">
                      <div
                        className={`h-full transition-all duration-300 ${
                          job.status === 'error'
                            ? 'bg-rose-500'
                            : 'bg-gradient-to-r from-[#c49334] to-[#f0ce82]'
                        }`}
                        style={{ width: `${Math.max(3, job.progress)}%` }}
                      />
                    </div>
                  )}

                  {job.error && (
                    <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-2.5 text-xs text-rose-700 dark:text-rose-300 break-words">
                      {job.error}
                    </div>
                  )}

                  {showLogs && job.logs.length > 0 && (
                    <div className="max-h-32 overflow-y-auto rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-[#05070c] p-2.5 font-mono text-[11px] leading-relaxed text-zinc-300">
                      {job.logs.map((line, idx) => (
                        <div
                          key={idx}
                          className={
                            line.includes('შეცდომა:')
                              ? 'text-rose-400'
                              : line.includes('მზადაა!')
                                ? 'text-emerald-400'
                                : 'text-zinc-300'
                          }
                        >
                          {line}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Expandable Segments & Speaker Assignment Editor */}
              {segments.length > 0 && (
                <section className="rounded-xl border border-slate-900/10 dark:border-white/[0.08] studio-panel overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setSegmentsOpen((prev) => !prev)}
                    className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <Users className="h-4 w-4 text-zinc-500" />
                      <span>
                        {uiLang === 'en'
                          ? `Segments & Speakers (${segments.length})`
                          : uiLang === 'ru'
                            ? `Фразы и дикторы (${segments.length})`
                            : `ფრაზებისა და დიქტორების განაწილება (${segments.length})`}
                      </span>
                    </div>
                    {segmentsOpen ? (
                      <ChevronUp className="h-4 w-4 text-zinc-500" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-zinc-500" />
                    )}
                  </button>

                  {segmentsOpen && (
                    <div className="border-t border-slate-900/10 dark:border-white/[0.08] p-4 space-y-3">
                      {timingMode === 'timecoded' && (
                        <DurationFitPanel
                          segments={segments}
                          speakerChannels={speakerChannels}
                          targetLang={targetLang}
                          uiLang={uiLang}
                          minGap={0.08}
                          geminiConfigured={Boolean(health?.geminiConfigured)}
                          elevenLabs={elevenLabs}
                          measureMode={fitMeasureMode}
                          onChangeMeasureMode={setFitMeasureMode}
                          measuredMap={fitMeasuredMap}
                          onUpdateMeasuredMap={setFitMeasuredMap}
                          undoCount={fitUndoMap.size}
                          onUndoAll={handleUndoAudioFitAll}
                          onApplyFitResults={handleApplyAudioFitResults}
                          onApplyExternalImport={handleApplyAudioExternalImport}
                          onNotify={onNotify}
                        />
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleAssignBulk('all_ch1')}
                            className="rounded-md border border-slate-900/10 dark:border-white/[0.08] px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                          >
                            ყველა → არხი 1
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAssignBulk('alternate')}
                            className="rounded-md border border-slate-900/10 dark:border-white/[0.08] px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                          >
                            დიალოგი 1↔2
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={handleAddBlankSegment}
                          className="inline-flex items-center gap-1 rounded-md border border-zinc-200 dark:border-zinc-700 px-2.5 py-1 text-[11px] font-medium text-slate-900 dark:text-slate-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                          <span>ფრაზის დამატება</span>
                        </button>
                      </div>

                      <div className="max-h-[420px] divide-y divide-slate-900/10 dark:divide-white/[0.07] overflow-y-auto rounded-lg border border-slate-900/10 dark:border-white/[0.08]">
                        {segments.map((seg) => {
                          const assignedCh =
                            speakerChannels.find((c) => c.id === seg.channelId) || speakerChannels[0];
                          return (
                            <div key={seg.id} className="p-3 space-y-2 bg-white dark:bg-[#07090e]/60">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 font-mono text-[11px] text-zinc-500 tabular-nums">
                                  <span>#{seg.id}</span>
                                  {timingMode === 'timecoded' && (
                                    <span>
                                      {formatTimecode(seg.start)}–{formatTimecode(seg.end)}
                                    </span>
                                  )}
                                  {seg.speaker && (
                                    <span className="text-slate-700 dark:text-slate-300">
                                      · {seg.speaker}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className="h-2 w-2 rounded-full shrink-0"
                                    style={{ backgroundColor: assignedCh?.color || '#71717a' }}
                                  />
                                  <select
                                    value={seg.channelId || speakerChannels[0]?.id || 'ch1'}
                                    onChange={(e) =>
                                      handleSegmentUpdate(seg.id, { channelId: e.target.value })
                                    }
                                    aria-label={`ფრაზა #${seg.id} პერსონაჟი`}
                                    className="rounded-md border border-slate-900/10 dark:border-white/[0.08] bg-[#f8f6f1] dark:bg-[#080b12] px-2 py-1 text-[11px] text-slate-900 dark:text-slate-100 focus:outline-none"
                                  >
                                    {speakerChannels.map((ch) => (
                                      <option key={ch.id} value={ch.id}>
                                        {ch.name}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    disabled={lineLoadingId === seg.id}
                                    onClick={() => void handleLinePreview(seg, false)}
                                    title="ფრაზის მყისიერი მოსმენა (გლოსარით)"
                                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium cursor-pointer disabled:opacity-50 ${
                                      linePlayingId === seg.id
                                        ? 'border-[#d4a853] bg-[#d4a853]/25 text-[#855c12] dark:text-[#f4d794]'
                                        : 'border-[#d4a853]/35 bg-[#d4a853]/10 text-[#855c12] dark:text-[#e8c474] hover:bg-[#d4a853]/20'
                                    }`}
                                  >
                                    {lineLoadingId === seg.id ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : linePlayingId === seg.id ? (
                                      <Square className="h-3 w-3 fill-current" />
                                    ) : (
                                      <Volume2 className="h-3 w-3" />
                                    )}
                                    <span>
                                      {linePlayingId === seg.id ? 'სტოპ' : 'მოსმენა'}
                                      {lineDurations.has(seg.id)
                                        ? ` · ${lineDurations.get(seg.id)!.toFixed(1)}წმ`
                                        : ''}
                                    </span>
                                  </button>
                                  {lineDurations.has(seg.id) && (
                                    <button
                                      type="button"
                                      disabled={lineLoadingId === seg.id}
                                      onClick={() => void handleLinePreview(seg, true)}
                                      title="ხელახალი გენერაცია"
                                      className="rounded p-1 text-zinc-400 hover:text-[#d4a853] cursor-pointer"
                                    >
                                      <RefreshCw className="h-3 w-3" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteSegment(seg.id)}
                                    title="წაშლა"
                                    className="rounded p-1 text-zinc-400 hover:text-rose-500 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                              <textarea
                                value={seg.tts_text}
                                onChange={(e) => handleSegmentUpdate(seg.id, { text: e.target.value })}
                                rows={2}
                                className="w-full rounded-md border border-slate-900/10 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-[#0b101b]/70 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-zinc-400 dark:focus:border-zinc-600 focus:outline-none"
                              />
                              {glossaryRules && glossaryRules.some((r) => r.enabled) && (() => {
                                const g = applyGlossaryToText(seg.tts_text || seg.text, glossaryRules);
                                if (g.matchedCount === 0) return null;
                                return (
                                  <p className="text-[11px] text-[#855c12] dark:text-[#e8c474] truncate" title={g.text}>
                                    გლოსარი ({g.matchedCount}): {g.text}
                                  </p>
                                );
                              })()}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </section>
              )}
            </div>

            {/* RIGHT INSPECTOR PANEL (Settings / History) */}
            <aside
              className={`lg:col-span-5 xl:col-span-4 lg:sticky lg:top-[72px] rounded-xl border border-slate-900/10 dark:border-white/[0.08] studio-panel overflow-hidden ${
                mobilePane === 'editor' ? 'hidden lg:block' : ''
              }`}
            >
              {/* Segmented Top Tabs: Settings | History */}
              <div className="grid grid-cols-2 border-b border-slate-900/10 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => {
                    setInspectorTab('settings');
                    setMobilePane('settings');
                  }}
                  className={`flex items-center justify-center gap-1.5 py-3 text-xs font-semibold transition-colors cursor-pointer border-b-2 ${
                    inspectorTab === 'settings'
                      ? 'border-[#b8862d] dark:border-[#e8c474] text-[#7c5310] dark:text-[#f4d794]'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>{uiLang === 'en' ? 'Settings' : uiLang === 'ru' ? 'Настройки' : 'Settings'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInspectorTab('history');
                    setMobilePane('history');
                  }}
                  className={`flex items-center justify-center gap-1.5 py-3 text-xs font-semibold transition-colors cursor-pointer border-b-2 ${
                    inspectorTab === 'history'
                      ? 'border-[#b8862d] dark:border-[#e8c474] text-[#7c5310] dark:text-[#f4d794]'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <History className="h-3.5 w-3.5" />
                  <span>
                    {uiLang === 'en' ? 'History' : uiLang === 'ru' ? 'История' : 'History'}
                    {textJsonHistory.length > 0 ? ` (${textJsonHistory.length})` : ''}
                  </span>
                </button>
              </div>

              {inspectorTab === 'settings' ? (
                <div className="max-h-[calc(100vh-190px)] overflow-y-auto p-4 space-y-5 divide-y divide-slate-900/10 dark:divide-white/[0.07]">
                  {/* 1. Target Language (compact mobile access) */}
                  <div className="space-y-1.5 sm:hidden">
                    <label
                      htmlFor="inspector-target-lang"
                      className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500"
                    >
                      <Languages className="h-3.5 w-3.5" />
                      <span>{t.dubbing.targetLangLabel}</span>
                    </label>
                    <select
                      id="inspector-target-lang"
                      value={targetLang}
                      onChange={(e) => onChangeTargetLang(e.target.value as TargetLanguageCode)}
                      className="w-full rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-[#f8f6f1] dark:bg-[#080b12] px-2.5 py-1.5 text-xs text-zinc-950 dark:text-zinc-100"
                    >
                      {TARGET_LANGUAGES.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {getTargetLangDisplayName(lang.code, uiLang)}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* 2. Voice Quick-Picker Card with Filters */}
                  <div className="pt-0 space-y-3">
                    <VoiceQuickPickerCard
                      selectedChannel={selectedChannel}
                      targetLang={targetLang}
                      uiLang={uiLang}
                      geminiConfigured={Boolean(health?.geminiConfigured)}
                      previewLoading={previewLoading}
                      previewChannelId={previewChannelId}
                      onSelectProfile={(chId, profId) => {
                        updateChannel(chId, {
                          customVoiceId: undefined,
                          customVoiceProfile: undefined,
                        });
                        handleSelectProfile(chId, profId);
                      }}
                      onSwitchEngine={handleSwitchChannelEngine}
                      onPreviewChannel={(ch) => void handleVoicePreview(ch)}
                      customVoices={customVoices}
                      onSelectCustomVoice={(chId, cv) => {
                        if (cv.engine === 'elevenlabs' && cv.externalVoiceId) {
                          updateChannel(chId, {
                            ttsEngine: 'elevenlabs',
                            voice: cv.externalVoiceId,
                            customVoiceId: cv.id,
                            customVoiceProfile: undefined,
                            elevenLabs: {
                              ...(selectedChannel?.elevenLabs || createDefaultElevenLabsSettings(targetLang)),
                              voiceName: cv.name,
                            },
                          });
                        } else {
                          updateChannel(chId, {
                            ttsEngine: 'edge',
                            voice: cv.baseVoice,
                            rate: cv.acousticProfile.rateOffsetPct,
                            pitch: cv.acousticProfile.pitchOffsetHz,
                            customVoiceId: cv.id,
                            customVoiceProfile: cv.acousticProfile,
                          });
                        }
                        onNotify?.(`არჩეულია საკუთარი ხმა: ${cv.name}`);
                      }}
                      onOpenMyVoices={onOpenMyVoices}
                    />

                    {selectedChannel?.ttsEngine === 'elevenlabs' && (
                      <ElevenLabsChannelPanel
                        elevenLabs={elevenLabs}
                        selectedVoiceId={selectedChannel.voice || ''}
                        channelSettings={selectedChannel.elevenLabs}
                        targetLang={targetLang}
                        uiLang={uiLang}
                        estimatedChars={estimatedElevenLabsChars}
                        onSelectVoice={(voice) => {
                          updateChannel(selectedChannel.id, {
                            ttsEngine: 'elevenlabs',
                            voice: voice.voiceId,
                            elevenLabs: {
                              ...(selectedChannel.elevenLabs || createDefaultElevenLabsSettings(targetLang)),
                              voiceName: voice.name,
                            },
                          });
                        }}
                        onChangeSettings={(nextEl) => {
                          updateChannel(selectedChannel.id, { elevenLabs: nextEl });
                        }}
                      />
                    )}

                    {previewUrl && (
                      <audio src={previewUrl} controls autoPlay className="h-8 w-full" />
                    )}
                    {previewError && (
                      <p className="text-[11px] text-rose-600 dark:text-rose-400">{previewError}</p>
                    )}
                  </div>

                  {/* 3. Timing, Speed & Pause Sliders */}
                  <div className="pt-4 space-y-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {uiLang === 'en' ? 'Pacing & Pauses' : uiLang === 'ru' ? 'Темп и паузы' : 'რიტმი და პაუზები'}
                      </span>
                      <div className="inline-flex rounded-md border border-slate-900/10 dark:border-white/[0.08] bg-slate-100 dark:bg-[#0d1118] p-0.5 text-[10px]">
                        <button
                          type="button"
                          onClick={() => setTimingMode('sequential')}
                          className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                            timingMode === 'sequential'
                              ? 'bg-white dark:bg-[#d4a853]/18 text-[#7c5310] dark:text-[#f4d794]'
                              : 'text-zinc-500'
                          }`}
                        >
                          Sequential
                        </button>
                        <button
                          type="button"
                          onClick={() => setTimingMode('timecoded')}
                          className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                            timingMode === 'timecoded'
                              ? 'bg-white dark:bg-[#d4a853]/18 text-[#7c5310] dark:text-[#f4d794]'
                              : 'text-zinc-500'
                          }`}
                        >
                          Timecoded
                        </button>
                      </div>
                    </div>

                    {timingMode === 'sequential' ? (
                      <>
                        <div className="space-y-1.5">
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-600 dark:text-slate-400">პაუზა ფრაზებს შორის</span>
                            <span className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                              {(pauseBetweenMs / 1000).toFixed(2)} წმ
                            </span>
                          </div>
                          <input
                            type="range"
                            min={150}
                            max={2500}
                            step={50}
                            value={pauseBetweenMs}
                            onChange={(e) => setPauseBetweenMs(Number(e.target.value))}
                            className="studio-range w-full cursor-pointer"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex justify-between text-xs">
                            <span className="text-slate-600 dark:text-slate-400">საერთო სიჩქარე</span>
                            <span className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                              {globalSpeed >= 0 ? `+${globalSpeed}%` : `${globalSpeed}%`}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-20}
                            max={25}
                            step={1}
                            value={globalSpeed}
                            onChange={(e) => handleGlobalSpeedChange(Number(e.target.value))}
                            className="studio-range w-full cursor-pointer"
                          />
                        </div>
                      </>
                    ) : (
                      <div className="space-y-1.5">
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-600 dark:text-slate-400">მაქს. აჩქარება (atempo)</span>
                          <span className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                            {maxAtempo.toFixed(2)}×
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1.0}
                          max={1.6}
                          step={0.05}
                          value={maxAtempo}
                          onChange={(e) => setMaxAtempo(Number(e.target.value))}
                          className="studio-range w-full cursor-pointer"
                        />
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

                  {/* 4. Multi-Character Speaker Mixer */}
                  <div className="pt-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        დიქტორების არხები · {speakerChannels.length}/{MAX_SPEAKER_CHANNELS}
                      </span>
                      {speakerChannels.length < MAX_SPEAKER_CHANNELS && (
                        <button
                          type="button"
                          onClick={addSpeakerChannel}
                          className="inline-flex items-center gap-1 rounded-md border border-zinc-200 dark:border-zinc-700 px-2 py-1 text-[11px] font-medium text-slate-800 dark:text-slate-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                          <span>დამატება</span>
                        </button>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      {speakerChannels.map((ch) => {
                        const isSelected = selectedChannel?.id === ch.id;
                        const count = segments.filter(
                          (s) => (s.channelId || speakerChannels[0]?.id) === ch.id,
                        ).length;
                        return (
                          <div
                            key={ch.id}
                            onClick={() => setSelectedChannelId(ch.id)}
                            className={`rounded-lg border p-2.5 space-y-2 transition-colors cursor-pointer ${
                              isSelected
                                ? 'border-[#b8862d]/45 dark:border-[#d4a853]/45 bg-[#d4a853]/10'
                                : 'border-slate-900/10 dark:border-white/[0.08] hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.04]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="h-2 w-2 rounded-full shrink-0"
                                  style={{ backgroundColor: ch.color }}
                                />
                                <input
                                  type="text"
                                  value={ch.name}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => updateChannel(ch.id, { name: e.target.value })}
                                  className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-zinc-950 dark:text-zinc-100 focus:outline-none"
                                />
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <span className="font-mono text-[10px] text-zinc-500 tabular-nums">
                                  {count}
                                </span>
                                {speakerChannels.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      removeSpeakerChannel(ch.id);
                                    }}
                                    className="rounded p-0.5 text-zinc-400 hover:text-rose-500 cursor-pointer"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <select
                                value={ch.voiceProfile || 'man'}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) =>
                                  handleSelectProfile(ch.id, e.target.value as VoiceProfileId)
                                }
                                className="min-w-0 flex-1 rounded-md border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#07090e] px-2 py-1 text-[11px] text-slate-800 dark:text-slate-200 focus:outline-none"
                              >
                                {VOICE_PROFILES.map((prof) => (
                                  <option key={prof.id} value={prof.id}>
                                    {prof.shortLabel}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  updateChannel(ch.id, { muted: !ch.muted });
                                }}
                                className={`h-6 w-6 rounded font-mono text-[10px] font-bold border cursor-pointer ${
                                  ch.muted
                                    ? 'border-rose-500/50 bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                    : 'border-zinc-200 dark:border-zinc-700 text-zinc-500'
                                }`}
                              >
                                M
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  updateChannel(ch.id, { solo: !ch.solo });
                                }}
                                className={`h-6 w-6 rounded font-mono text-[10px] font-bold border cursor-pointer ${
                                  ch.solo
                                    ? 'border-[#b8862d]/50 dark:border-[#d4a853]/50 bg-[#d4a853]/18 text-[#7c5310] dark:text-[#f4d794]'
                                    : 'border-zinc-200 dark:border-zinc-700 text-zinc-500'
                                }`}
                              >
                                S
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* 5. Background Music & Mastering */}
                  <div className="pt-4 space-y-3">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <Music className="h-3.5 w-3.5 text-zinc-500" />
                      <span>ფონური მუსიკა და მასტერინგი</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={bgInputRef}
                        type="file"
                        accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac"
                        className="hidden"
                        onChange={(e) => void handleUploadBgMusic(e.target.files?.[0])}
                      />
                      <button
                        type="button"
                        disabled={isBgUploading}
                        onClick={() => bgInputRef.current?.click()}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-[#f8f6f1] dark:bg-[#080b12] px-3 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                      >
                        {isBgUploading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Upload className="h-3.5 w-3.5" />
                        )}
                        <span>{isBgUploading ? `${bgUploadState.percent}%` : 'მუსიკის ატვირთვა'}</span>
                      </button>

                      {bgFile && (
                        <div className="flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-700 dark:text-emerald-300 max-w-[180px]">
                          <span className="truncate">{bgFile.name}</span>
                          <button
                            type="button"
                            onClick={handleClearBgMusic}
                            className="hover:text-rose-500 cursor-pointer shrink-0"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </div>

                    {bgUploadId && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-600 dark:text-slate-400">მუსიკის ხმა</span>
                          <span className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                            {Math.round(musicVolume * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.02}
                          max={1}
                          step={0.02}
                          value={musicVolume}
                          onChange={(e) => setMusicVolume(Number(e.target.value))}
                          className="studio-range w-full cursor-pointer"
                        />
                      </div>
                    )}

                    <div className="space-y-1">
                      <label
                        htmlFor="json-audio-mastering"
                        className="text-[11px] font-medium text-slate-500 dark:text-slate-400"
                      >
                        {t.mixer.masteringLabel}
                      </label>
                      <select
                        id="json-audio-mastering"
                        value={masteringPreset}
                        onChange={(e) => setMasteringPreset(e.target.value as MasteringPresetId)}
                        className="w-full rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-[#f8f6f1] dark:bg-[#080b12] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none cursor-pointer"
                      >
                        <option value="broadcast_14">{t.mixer.masterBroadcast14}</option>
                        <option value="reels_punch">{t.mixer.masterReelsPunch}</option>
                        <option value="podcast_warm">{t.mixer.masterPodcastWarm}</option>
                        <option value="raw_none">{t.mixer.masterRawNone}</option>
                      </select>
                    </div>
                  </div>
                </div>
              ) : (
                /* HISTORY TAB (IndexedDB + localStorage backed) */
                <div className="max-h-[calc(100vh-190px)] overflow-y-auto divide-y divide-slate-900/10 dark:divide-white/[0.07]">
                  {textJsonHistory.length === 0 ? (
                    <div className="px-5 py-12 text-center space-y-2">
                      <History className="mx-auto h-7 w-7 text-zinc-400 dark:text-zinc-600" />
                      <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        {uiLang === 'en'
                          ? 'No generated audio yet'
                          : uiLang === 'ru'
                            ? 'История генераций пуста'
                            : 'გენერაციების ისტორია ცარიელია'}
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        {uiLang === 'en'
                          ? 'Completed tracks are automatically saved here for instant replay and download.'
                          : uiLang === 'ru'
                            ? 'Готовые аудио автоматически сохраняются здесь.'
                            : 'დაგენერირებული აუდიო ავტომატურად ინახება აქ მოსასმენად და ჩამოსატვირთად.'}
                      </p>
                    </div>
                  ) : (
                    textJsonHistory.map((item) => {
                      const isActive = globalPlayer.currentTrack?.jobId === item.jobId;
                      return (
                        <div
                          key={item.id}
                          className={`p-3.5 space-y-2 transition-colors ${
                            isActive ? 'bg-[#d4a853]/10 dark:bg-[#d4a853]/12' : 'hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.04]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-50">
                                {item.title}
                              </div>
                              <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                                {item.snippet || `${item.segmentCount} ფრაზა`}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => globalPlayer.deleteHistoryEntry(item.id)}
                              title="წაშლა"
                              className="rounded p-1 text-zinc-400 hover:text-rose-500 shrink-0 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px] text-zinc-500 tabular-nums">
                            <span>{item.voiceLabel}</span>
                            <span>·</span>
                            <span>{formatTimecode(item.durationSec)}</span>
                            <span>·</span>
                            <span>{formatRelativeTime(item.createdAtMs, uiLang)}</span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <button
                              type="button"
                              onClick={() => globalPlayer.playHistoryEntry(item)}
                              className="btn-vip-gold inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-[11px] font-semibold cursor-pointer"
                            >
                              <Play className="h-2.5 w-2.5 fill-current" />
                              <span>{uiLang === 'en' ? 'Play' : uiLang === 'ru' ? 'Пуск' : 'მოსმენა'}</span>
                            </button>
                            {item.rawDraft && item.source === 'text_json' && (
                              <button
                                type="button"
                                onClick={() => globalPlayer.requestRestoreHistoryEntry(item)}
                                className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-200 dark:border-zinc-700 px-2 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 cursor-pointer"
                              >
                                <RotateCcw className="h-2.5 w-2.5" />
                                <span>{uiLang === 'en' ? 'Restore' : 'აღდგენა'}</span>
                              </button>
                            )}
                            {(item.hasMixMp3 || item.hasMp3) && (
                              <button
                                type="button"
                                onClick={() =>
                                  void globalPlayer.downloadTrackKind(
                                    item,
                                    item.hasMixMp3 ? 'mix_mp3' : 'mp3',
                                  )
                                }
                                className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-200 dark:border-zinc-700 px-2 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 cursor-pointer"
                              >
                                <Download className="h-2.5 w-2.5" />
                                <span>MP3</span>
                              </button>
                            )}
                            {(item.hasMixWav || item.hasWav) && (
                              <button
                                type="button"
                                onClick={() =>
                                  void globalPlayer.downloadTrackKind(
                                    item,
                                    item.hasMixWav ? 'mix_wav' : 'wav',
                                  )
                                }
                                className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-200 dark:border-zinc-700 px-2 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 cursor-pointer"
                              >
                                <Download className="h-2.5 w-2.5" />
                                <span>WAV</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
