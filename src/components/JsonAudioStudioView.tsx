import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileAudio,
  FileJson,
  FileText,
  Headphones,
  Languages,
  Loader2,
  Mic2,
  Play,
  Plus,
  Sliders,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  Users,
  Volume2,
  Wand2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ElevenLabsState } from '../hooks/useElevenLabs';
import { getTargetLangDisplayName, getUiText } from '../i18n/translations';
import {
  DEFAULT_SPEAKER_CHANNELS,
  MAX_SPEAKER_CHANNELS,
  SAMPLE_DIALOGUE_AUDIO_JSON,
  SAMPLE_SEGMENTS_JSON,
  TARGET_LANGUAGES,
  VOICE_PROFILES,
  createDefaultElevenLabsSettings,
  formatTimecode,
  getTargetLanguageSpec,
  getVoiceForProfileAndLanguage,
  getVoiceProfileSpec,
  parseFlexibleSegmentsJson,
  remapChannelsToTargetLanguage,
  type AudioTimingMode,
  type DurationFitMeasureMode,
  type FittedSegmentResult,
  type HealthResponse,
  type JobStatusResponse,
  type MeasuredSegmentDuration,
  type ParseDurationFitImportResult,
  type Segment,
  type SpeakerChannel,
  type TargetLanguageCode,
  type TtsEngine,
  type UiLanguageCode,
  type VoiceProfileId,
} from '../shared/dubsync';
import { isHttpStatus, safeFetchAudioBlob, safeFetchJson } from '../utils/safeFetch';
import { DurationFitPanel } from './DurationFitPanel';
import { ElevenLabsChannelPanel } from './ElevenLabsChannelPanel';
import type { ActiveProgressInfo } from './Header';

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
}: JsonAudioStudioViewProps) {
  const t = getUiText(uiLang);
  const targetLangSpec = getTargetLanguageSpec(targetLang);

  const [title, setTitle] = useState('JSON აუდიო პროექტი');
  const [rawJson, setRawJson] = useState('');
  const [segments, setSegments] = useState<Segment[]>([]);
  const [speakerChannels, setSpeakerChannels] = useState<SpeakerChannel[]>(() =>
    remapChannelsToTargetLanguage(DEFAULT_SPEAKER_CHANNELS.slice(0, 4), targetLang),
  );
  const [selectedChannelId, setSelectedChannelId] = useState<string>('ch1');
  const [timingMode, setTimingMode] = useState<AudioTimingMode>('sequential');
  const [pauseBetweenMs, setPauseBetweenMs] = useState<number>(400);
  const [maxAtempo, setMaxAtempo] = useState<number>(1.3);
  const [promptCopied, setPromptCopied] = useState(false);
  const [translating, setTranslating] = useState(false);

  // AI Duration Fitting + External Copy/Import state (active in timecoded mode)
  const [fitMeasureMode, setFitMeasureMode] = useState<DurationFitMeasureMode>('edge_tts');
  const [fitMeasuredMap, setFitMeasuredMap] = useState<Map<number, MeasuredSegmentDuration>>(
    () => new Map(),
  );
  const [fitUndoMap, setFitUndoMap] = useState<
    Map<number, { prevText: string; prevTtsText: string }>
  >(() => new Map());

  // Generation & Polling State
  const [jobId, setJobId] = useState<string | null>(null);
  const [job, setJob] = useState<JobStatusResponse | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Live Character Voice Preview State
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewChannelId, setPreviewChannelId] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const masterAudioRef = useRef<HTMLAudioElement>(null);
  const completedNotifiedRef = useRef<number | null>(null);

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

  // Parse JSON whenever rawJson changes
  const parsedResult = useMemo(() => {
    if (!rawJson.trim()) return null;
    return parseFlexibleSegmentsJson(rawJson, {
      allowTimeless: true,
      defaultPauseSec: pauseBetweenMs / 1000,
    });
  }, [rawJson, pauseBetweenMs]);

  const applyParsedJsonText = (nextRaw: string, autoNotify?: string) => {
    setRawJson(nextRaw);
    const res = parseFlexibleSegmentsJson(nextRaw, {
      allowTimeless: true,
      defaultPauseSec: pauseBetweenMs / 1000,
    });
    if (res.ok) {
      setSegments(res.segments);
      if (res.suggestedChannels.length > 0) {
        const remapped = remapChannelsToTargetLanguage(res.suggestedChannels, targetLang);
        setSpeakerChannels(remapped);
        setSelectedChannelId(remapped[0].id);
      }
      setTimingMode(res.hasTimestamps ? 'timecoded' : 'sequential');
      if (autoNotify && onNotify) {
        onNotify(autoNotify);
      }
    } else if (!nextRaw.trim()) {
      setSegments([]);
    }
  };

  // Revoke preview Blob URL on unmount or replacement to prevent memory leaks
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  // Remap all channel Edge voices whenever global targetLang changes
  useEffect(() => {
    setSpeakerChannels((prev) => remapChannelsToTargetLanguage(prev, targetLang));
  }, [targetLang]);

  // Reset Audio Studio when user clicks "+ New Project" in VIP Header
  useEffect(() => {
    if (!resetKey) return;
    setTitle('JSON აუდიო პროექტი');
    setRawJson('');
    setSegments([]);
    setJobId(null);
    setJob(null);
    setSubmitError(null);
    setSpeakerChannels(remapChannelsToTargetLanguage(DEFAULT_SPEAKER_CHANNELS.slice(0, 4), targetLang));
    setSelectedChannelId('ch1');
  }, [resetKey]);

  // Prefill from Studio Step 1 or Saved Project
  useEffect(() => {
    if (!externalPrefillKey || !externalJson || !externalJson.trim()) return;
    applyParsedJsonText(externalJson);
  }, [externalPrefillKey, externalJson]);

  // Report active Audio Studio progress up to VIP Header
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

  // Sync draft snapshot up to App so Header "Save Project" works here too
  useEffect(() => {
    if (!onSyncDraftForSave) return;
    onSyncDraftForSave({
      title,
      segments,
      speakerChannels,
      duration: job?.duration || parsedResult?.totalSpan || 0,
      completed: Boolean(job?.status === 'completed' && job?.hasMp3),
    });
  }, [title, segments, speakerChannels, job?.duration, job?.status, job?.hasMp3, parsedResult?.totalSpan, onSyncDraftForSave]);

  // Poll active audio job
  useEffect(() => {
    if (!jobId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      try {
        const data = await safeFetchJson<JobStatusResponse>(`/api/status/${jobId}`);
        if (cancelled) return;
        setJob(data);

        if (
          data.status === 'completed' &&
          data.renderCompletedAt &&
          completedNotifiedRef.current !== data.renderCompletedAt
        ) {
          completedNotifiedRef.current = data.renderCompletedAt;
          if (onAudioCompleted) onAudioCompleted(data.duration);
          if (speakerChannels.some((c) => c.ttsEngine === 'elevenlabs') && elevenLabs.connected) {
            void elevenLabs.connect();
          }
          if (onNotify) onNotify('ქართული აუდიო (MP3 + WAV) მზადაა!');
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
          setJobId(null);
          setJob(null);
          setSubmitError(
            uiLang === 'en'
              ? 'The active audio job expired or the server restarted. Please generate again.'
              : uiLang === 'ru'
                ? 'Текущая аудио-задача истекла или сервер перезапустился. Запустите генерацию снова.'
                : 'მიმდინარე აუდიო დავალება ამოიწურა ან სერვერი გადაიტვირთა. გთხოვთ თავიდან დააგენერიროთ.',
          );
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
  }, [jobId, onAudioCompleted, onNotify]);

  const updateChannel = (channelId: string, patch: Partial<SpeakerChannel>) => {
    setSpeakerChannels((prev) =>
      prev.map((c) => (c.id === channelId ? { ...c, ...patch } : c)),
    );
  };

  // Auto-select the first available ElevenLabs voice once connected if active channel has none yet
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
    if (selectedChannelId === channelId) {
      setSelectedChannelId(next[0].id);
    }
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
          elevenLabs: ch.elevenLabs,
          targetLang,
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

  const handleJsonFileUpload = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    const baseName = file.name.replace(/\.[^.]+$/, '');
    if (baseName) setTitle(baseName);
    applyParsedJsonText(text, `ფაილი „${file.name}“ ჩაიტვირთა.`);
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
        if (onNotify) onNotify(t.dubbing.translatedToast);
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
      text: 'ახალი ქართული ფრაზა.',
      tts_text: 'ახალი ქართული ფრაზა.',
      channelId: selectedChannel?.id || speakerChannels[0]?.id || 'ch1',
    };
    setSegments((prev) => [...prev, nextSeg]);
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
          timingMode,
          pauseBetweenMs,
          maxAtempo,
          speakerChannels,
          ttsEngine: ch1.ttsEngine,
          voice: ch1.voice,
          rate: ch1.rate,
          pitch: ch1.pitch,
          elevenLabs: ch1.elevenLabs,
          targetLang,
        }),
      });
      setJob(null);
      setJobId(data.jobId);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'აუდიოს გენერაცია ვერ დაიწყო.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSeekAudio = (sec: number) => {
    const el = masterAudioRef.current;
    if (!el) return;
    try {
      el.currentTime = Math.max(0, sec);
      void el.play().catch(() => {});
    } catch {
      // Ignore seek race
    }
  };

  const isBusy =
    isSubmitting || job?.status === 'queued' || job?.status === 'processing' || job?.status === 'rendering';
  const cacheKey = job?.renderCompletedAt || Date.now();
  const isReadyResult = Boolean(job && job.status === 'completed' && job.hasMp3);

  return (
    <div className="space-y-6">
      {/* Studio Overview Strip + Target Dubbing/Translation Language Bar */}
      <section className="studio-panel rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-50 sm:text-xl">
              {t.audioStudio.title} ({targetLangSpec.nativeName})
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {t.dubbing.targetLangHintAudio}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            <span className="text-emerald-600 dark:text-emerald-400">0 ₾ {t.common.free} TTS</span>
            <span aria-hidden="true">·</span>
            <span>{segments.length} {t.common.segments}</span>
            <span aria-hidden="true">·</span>
            <span>{speakerChannels.length} {t.common.channels}</span>
          </div>
        </div>

        {/* Target Language Picker + Optional 1-Click AI Translation */}
        <div className="flex flex-col gap-2.5 border-t border-slate-900/10 dark:border-white/[0.07] pt-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <label
              htmlFor="audio-target-lang-select"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              <Languages className="h-4 w-4 text-[#9a6f1d] dark:text-[#e8c474] shrink-0" />
              <span>{t.dubbing.targetLangLabel}:</span>
            </label>
            <select
              id="audio-target-lang-select"
              value={targetLang}
              disabled={isBusy || translating}
              onChange={(e) => onChangeTargetLang(e.target.value as TargetLanguageCode)}
              className="studio-inset w-full sm:w-auto min-w-0 max-w-full rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-900 dark:text-[#f4d794] focus:border-[#d4a853]/60 focus:outline-none cursor-pointer"
            >
              {TARGET_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {getTargetLangDisplayName(lang.code, uiLang)}
                </option>
              ))}
            </select>
          </div>

          {segments.length > 0 && health?.geminiConfigured && (
            <button
              type="button"
              disabled={translating || isBusy}
              onClick={() => void handleTranslateSegments()}
              className="inline-flex w-full sm:w-auto max-w-full items-center justify-center gap-1.5 rounded-xl border border-[#b8862d]/45 dark:border-[#d4a853]/40 bg-[#d4a853]/12 px-3.5 py-2 text-center text-xs font-semibold text-[#855c12] dark:text-[#f4d794] hover:bg-[#d4a853]/20 transition-colors cursor-pointer disabled:opacity-45 whitespace-normal sm:whitespace-nowrap"
            >
              {translating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>
                {translating
                  ? t.dubbing.translatingBtn
                  : `${t.dubbing.translateBtn} (${targetLangSpec.nativeName})`}
              </span>
            </button>
          )}
        </div>
      </section>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left Column: JSON Input + Segments Editor */}
        <section className="studio-panel rounded-2xl p-4 sm:p-6 space-y-5 lg:col-span-6 min-w-0">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="audio-project-title" className="text-xs font-medium text-slate-700 dark:text-slate-300">
                1. {uiLang === 'en' ? 'Project Title & JSON Source' : uiLang === 'ru' ? 'Название проекта и JSON' : 'პროექტის სახელი და JSON წყარო'}
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,.txt"
                  className="hidden"
                  onChange={(e) => void handleJsonFileUpload(e.target.files?.[0])}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#080b12] px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-slate-900/25 dark:hover:border-white/20 cursor-pointer whitespace-normal sm:whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.audioStudio.uploadJson}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    applyParsedJsonText(
                      SAMPLE_DIALOGUE_AUDIO_JSON,
                      uiLang === 'en'
                        ? 'Loaded 5-character dialogue sample.'
                        : uiLang === 'ru'
                          ? 'Загружен пример диалога из 5 персонажей.'
                          : 'ჩაიტვირთა 5-პერსონაჟიანი ოჯახური დიალოგის ნიმუში.',
                    )
                  }
                  className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-[#d4a853]/35 bg-[#d4a853]/10 px-2.5 py-1.5 text-xs font-medium text-[#7c5310] dark:text-[#f4d794] hover:bg-[#d4a853]/20 cursor-pointer whitespace-normal sm:whitespace-nowrap"
                >
                  <Users className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.audioStudio.sampleBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    applyParsedJsonText(
                      SAMPLE_SEGMENTS_JSON,
                      uiLang === 'en'
                        ? 'Loaded timecoded sample.'
                        : uiLang === 'ru'
                          ? 'Загружен пример с таймкодами.'
                          : 'ჩაიტვირთა ტაიმკოდებიანი ნიმუში.',
                    )
                  }
                  className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#080b12] px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 hover:border-blue-500/40 cursor-pointer whitespace-normal sm:whitespace-nowrap"
                >
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span>{uiLang === 'en' ? 'Timecoded' : uiLang === 'ru' ? 'Таймкоды' : 'ტაიმკოდებით'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyPrompt()}
                  className={`inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer whitespace-normal sm:whitespace-nowrap ${
                    promptCopied
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                      : 'border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#080b12] text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {promptCopied ? <Check className="h-3.5 w-3.5 shrink-0" /> : <Copy className="h-3.5 w-3.5 shrink-0" />}
                  <span>{promptCopied ? t.audioStudio.promptCopied : t.audioStudio.copyPrompt}</span>
                </button>
              </div>
            </div>

            <input
              id="audio-project-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t.audioStudio.projectTitlePlaceholder}
              className="studio-inset w-full rounded-xl px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:border-[#d4a853]/60 focus:outline-none"
            />

            <textarea
              value={rawJson}
              onChange={(e) => applyParsedJsonText(e.target.value)}
              rows={7}
              spellCheck={false}
              placeholder={`ჩასვით ნებისმიერი JSON — ტაიმკოდებით ან ტაიმკოდების გარეშე:\n[\n  { "speaker": "კაცი", "voice_profile": "man", "text": "გამარჯობა!" },\n  { "speaker": "ბავშვი", "voice_profile": "child", "text": "რა კარგი დღეა!" },\n  { "speaker": "ბაბუა", "voice_profile": "old_man", "text": "მოგესალმებით ყველას." }\n]`}
              className="studio-inset w-full rounded-xl p-3.5 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:border-[#d4a853]/60 focus:outline-none"
            />

            {parsedResult && (
              <div
                className={`rounded-xl border px-3.5 py-2 font-mono text-xs break-words ${
                  parsedResult.ok
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                    : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                }`}
              >
                {parsedResult.ok ? parsedResult.summary : parsedResult.error}
              </div>
            )}
          </div>

          {/* Segments Quick Editor */}
          <div className="border-t border-slate-900/10 dark:border-white/[0.07] pt-4 space-y-3">
            {timingMode === 'timecoded' && segments.length > 0 && (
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
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                ფრაზების რედაქტორი და პერსონაჟების განაწილება ({segments.length})
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {segments.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleAssignBulk('all_ch1')}
                      className="rounded-lg border border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#080b12] px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white cursor-pointer"
                    >
                      ყველა → არხი 1
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAssignBulk('alternate')}
                      className="rounded-lg border border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#080b12] px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white cursor-pointer"
                    >
                      დიალოგი 1↔2
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={handleAddBlankSegment}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#d4a853]/35 bg-[#d4a853]/10 px-2.5 py-1 text-[11px] font-medium text-[#7c5310] dark:text-[#f4d794] hover:bg-[#d4a853]/20 cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  <span>ფრაზის დამატება</span>
                </button>
              </div>
            </div>

            {segments.length === 0 ? (
              <div className="studio-inset rounded-xl px-4 py-8 text-center">
                <Headphones className="mx-auto h-7 w-7 text-slate-600" />
                <p className="mt-2.5 text-sm text-slate-700 dark:text-slate-300">
                  ჩასვით JSON ტექსტი ზემოთ ან ჩატვირთეთ მზა ნიმუში
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  მხარდაჭერილია ტაიმკოდებიანი თარგმანებიც და ტაიმკოდების არმქონე დიალოგებიც.
                </p>
              </div>
            ) : (
              <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                {segments.map((seg) => {
                  const assignedCh =
                    speakerChannels.find((c) => c.id === seg.channelId) || speakerChannels[0];
                  return (
                    <div
                      key={seg.id}
                      className="studio-inset rounded-xl p-2.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-mono text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                          <span className="text-slate-500">#{seg.id}</span>
                          {timingMode === 'timecoded' && (
                            <span>
                              {formatTimecode(seg.start)}–{formatTimecode(seg.end)}
                            </span>
                          )}
                          {seg.speaker && (
                            <span className="text-slate-700 dark:text-slate-300">· {seg.speaker}</span>
                          )}
                        </div>

                        <div className="flex min-w-0 max-w-full items-center gap-1.5">
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: assignedCh?.color || '#d4a853' }}
                          />
                          <select
                            value={seg.channelId || speakerChannels[0]?.id || 'ch1'}
                            onChange={(e) =>
                              handleSegmentUpdate(seg.id, { channelId: e.target.value })
                            }
                            aria-label={`ფრაზა #${seg.id} პერსონაჟი`}
                            className="min-w-0 max-w-full flex-1 sm:flex-none sm:max-w-[175px] rounded-lg border border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#0d121d] px-2 py-1 text-[11px] text-slate-800 dark:text-slate-200 focus:border-[#d4a853]/60 focus:outline-none"
                          >
                            {speakerChannels.map((ch) => (
                              <option key={ch.id} value={ch.id}>
                                {ch.name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => handleDeleteSegment(seg.id)}
                            title="ფრაზის წაშლა"
                            className="rounded p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <textarea
                        value={seg.tts_text}
                        onChange={(e) => handleSegmentUpdate(seg.id, { text: e.target.value })}
                        rows={2}
                        className="w-full rounded-lg border border-slate-900/10 dark:border-white/[0.06] bg-white dark:bg-[#080b12] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-[#d4a853]/50 focus:outline-none"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Right Column: Timing Mode + 6-Channel Multi-Character Mixer + Generate CTA */}
        <section className="studio-panel rounded-2xl p-4 sm:p-6 space-y-5 lg:col-span-6 min-w-0">
          {/* Timing Mode Selector */}
          <div className="space-y-3">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              2. {uiLang === 'en' ? 'Timing Mode' : uiLang === 'ru' ? 'Режим тайминга' : 'დროითი განლაგების რეჟიმი'}
            </div>

            <div
              className="grid grid-cols-1 gap-1.5 rounded-xl border border-slate-900/10 dark:border-white/[0.07] bg-slate-200/75 dark:bg-[#07090e] p-1 sm:grid-cols-2"
              role="tablist"
              aria-label="Timing Mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={timingMode === 'sequential'}
                onClick={() => setTimingMode('sequential')}
                className={`rounded-lg px-3 py-2.5 text-xs font-medium transition-all cursor-pointer ${
                  timingMode === 'sequential'
                    ? 'border border-[#d4a853]/40 bg-[#d4a853]/15 text-[#7c5310] dark:text-[#f4d794]'
                    : 'border border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {t.audioStudio.timingSequential}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={timingMode === 'timecoded'}
                onClick={() => setTimingMode('timecoded')}
                className={`rounded-lg px-3 py-2.5 text-xs font-medium transition-all cursor-pointer ${
                  timingMode === 'timecoded'
                    ? 'border border-[#d4a853]/40 bg-[#d4a853]/15 text-[#7c5310] dark:text-[#f4d794]'
                    : 'border border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {t.audioStudio.timingTimecoded}
              </button>
            </div>

            {timingMode === 'sequential' ? (
              <div className="studio-inset rounded-xl p-3.5">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-slate-700 dark:text-slate-300">პაუზა ფრაზებს შორის</span>
                  <span className="font-mono text-[#9a6b15] dark:text-[#e8c474] tabular-nums">
                    {pauseBetweenMs} მწმ ({(pauseBetweenMs / 1000).toFixed(2)} წმ)
                  </span>
                </div>
                <input
                  type="range"
                  min={150}
                  max={2000}
                  step={50}
                  value={pauseBetweenMs}
                  onChange={(e) => setPauseBetweenMs(Number(e.target.value))}
                  className="studio-range w-full cursor-pointer"
                />
                <p className="mt-1.5 text-[11px] text-slate-500">
                  ყველა ფრაზა იკითხება ბუნებრივ სიჩქარეზე, აჩქარების გარეშე — იდეალურია პოდკასტებისთვის, დიალოგებისთვის და აუდიოწიგნებისთვის.
                </p>
              </div>
            ) : (
              <div className="studio-inset rounded-xl p-3.5">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                    <Sliders className="h-3.5 w-3.5 text-slate-600 dark:text-slate-400" />
                    <span>მაქსიმალური აჩქარება (atempo)</span>
                  </span>
                  <span className="font-mono text-[#9a6b15] dark:text-[#e8c474] tabular-nums">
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
                <p className="mt-1.5 text-[11px] text-slate-500">
                  თითოეული ფრაზა ჯდება ზუსტ start წამზე, შუალედებში სიჩუმით — მზადაა პირდაპირ CapCut/Premiere-ში ვიდეოზე დასადებად.
                </p>
              </div>
            )}
          </div>

          {/* 6-Channel Multi-Character Voice Mixer */}
          <div className="border-t border-slate-900/10 dark:border-white/[0.07] pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Mic2 className="h-4 w-4 text-[#9a6b15] dark:text-[#e8c474] shrink-0" />
                <span>3. მრავალხმიანი პერსონაჟების მიქშერი</span>
                <span className="font-mono text-slate-500 tabular-nums">
                  · {speakerChannels.length}/{MAX_SPEAKER_CHANNELS}
                </span>
              </div>
              {speakerChannels.length < MAX_SPEAKER_CHANNELS && (
                <button
                  type="button"
                  onClick={addSpeakerChannel}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#d4a853]/35 bg-[#d4a853]/10 px-2.5 py-1 text-xs font-medium text-[#7c5310] dark:text-[#f4d794] hover:bg-[#d4a853]/20 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>პერსონაჟის დამატება</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {speakerChannels.map((ch) => {
                const isSelected = selectedChannel?.id === ch.id;
                const assignedCount = segments.filter(
                  (s) => (s.channelId || speakerChannels[0]?.id) === ch.id,
                ).length;

                return (
                  <div
                    key={ch.id}
                    onClick={() => setSelectedChannelId(ch.id)}
                    className={`rounded-xl border p-3 transition-all cursor-pointer ${
                      isSelected
                        ? 'border-[#d4a853]/55 bg-[#d4a853]/[0.08]'
                        : 'border-slate-900/10 dark:border-white/[0.07] bg-white dark:bg-[#0b101b] hover:border-slate-900/20 dark:hover:border-white/15'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: ch.color }}
                        />
                        <input
                          type="text"
                          value={ch.name}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => updateChannel(ch.id, { name: e.target.value })}
                          className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none"
                        />
                      </div>
                      {speakerChannels.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeSpeakerChannel(ch.id);
                          }}
                          title="არხის წაშლა"
                          className="rounded p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>

                    {/* Character Profile Dropdown */}
                    <select
                      value={ch.voiceProfile || 'man'}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        handleSelectProfile(ch.id, e.target.value as VoiceProfileId)
                      }
                      aria-label={`${ch.name} ხმის ტიპი`}
                      className="mt-2 w-full min-w-0 max-w-full rounded-lg border border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#080b12] px-2 py-1.5 text-[11px] text-slate-800 dark:text-slate-200 focus:border-[#d4a853]/60 focus:outline-none"
                    >
                      {VOICE_PROFILES.map((prof) => (
                        <option key={prof.id} value={prof.id}>
                          {prof.label}
                        </option>
                      ))}
                    </select>

                    <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                      <span>{assignedCount} ფრაზა</span>
                      <span>ხმა {Math.round((ch.volume ?? 1) * 100)}%</span>
                    </div>

                    <input
                      type="range"
                      min={0.5}
                      max={1.4}
                      step={0.05}
                      value={ch.volume ?? 1.0}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        updateChannel(ch.id, { volume: Number(e.target.value) })
                      }
                      className="studio-range mt-1.5 w-full cursor-pointer"
                    />

                    <div className="mt-2.5 flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateChannel(ch.id, { muted: !ch.muted });
                          }}
                          className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold cursor-pointer ${
                            ch.muted
                              ? 'border-rose-500/50 bg-rose-500/20 text-rose-700 dark:text-rose-300'
                              : 'border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#080b12] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                          }`}
                          title="დადუმება (Mute)"
                        >
                          M
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateChannel(ch.id, { solo: !ch.solo });
                          }}
                          className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold cursor-pointer ${
                            ch.solo
                              ? 'border-[#d4a853]/60 bg-[#d4a853]/25 text-[#7c5310] dark:text-[#f4d794]'
                              : 'border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#080b12] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                          }`}
                          title="მხოლოდ ეს არხი (Solo)"
                        >
                          S
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={previewLoading}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleVoicePreview(ch);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#080b12] px-2.5 py-0.5 text-[11px] text-slate-800 dark:text-slate-200 hover:border-[#d4a853]/50 hover:text-[#7c5310] dark:hover:text-[#f4d794] cursor-pointer disabled:opacity-45"
                      >
                        {previewLoading && previewChannelId === ch.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Play className="h-2.5 w-2.5 fill-current" />
                        )}
                        <span>{uiLang === 'en' ? 'Play' : uiLang === 'ru' ? 'Тест' : 'მოსმენა'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Active Channel Fine-Tuning */}
            {selectedChannel && (
              <div className="studio-inset rounded-xl p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                    <Volume2 className="h-3.5 w-3.5 text-[#9a6b15] dark:text-[#e8c474]" />
                    <span>დაზუსტება: {selectedChannel.name}</span>
                  </span>
                  <div className="inline-flex w-full sm:w-auto max-w-full flex-wrap rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-slate-200/75 dark:bg-[#07090e] p-0.5">
                    {(
                      [
                        { id: 'edge', label: 'Edge (0 ₾)', disabled: false },
                        { id: 'gtts', label: 'gTTS (0 ₾)', disabled: false },
                        {
                          id: 'gemini',
                          label: 'Gemini',
                          disabled: !health?.geminiConfigured,
                        },
                        { id: 'elevenlabs', label: 'ElevenLabs', disabled: false },
                      ] as Array<{ id: TtsEngine; label: string; disabled: boolean }>
                    ).map((eng) => (
                      <button
                        key={eng.id}
                        type="button"
                        disabled={eng.disabled}
                        onClick={() => handleSwitchChannelEngine(selectedChannel, eng.id)}
                        className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                          eng.disabled
                            ? 'cursor-not-allowed text-slate-600'
                            : selectedChannel.ttsEngine === eng.id
                              ? 'cursor-pointer bg-[#d4a853]/20 text-[#7c5310] dark:text-[#f4d794]'
                              : 'cursor-pointer text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {eng.label}
                      </button>
                    ))}
                  </div>
                </div>

                {selectedChannel.ttsEngine === 'elevenlabs' ? (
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
                      updateChannel(selectedChannel.id, {
                        elevenLabs: nextEl,
                      });
                    }}
                  />
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <div className="mb-1 flex justify-between text-[11px]">
                        <span className="text-slate-600 dark:text-slate-400">სიჩქარე</span>
                        <span className="font-mono text-[#9a6b15] dark:text-[#e8c474] tabular-nums">
                          {selectedChannel.rate >= 0
                            ? `+${selectedChannel.rate}%`
                            : `${selectedChannel.rate}%`}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-20}
                        max={25}
                        step={1}
                        value={selectedChannel.rate}
                        onChange={(e) =>
                          updateChannel(selectedChannel.id, { rate: Number(e.target.value) })
                        }
                        className="studio-range w-full cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="mb-1 flex justify-between text-[11px]">
                        <span className="text-slate-600 dark:text-slate-400">ტონალობა (Pitch)</span>
                        <span className="font-mono text-[#9a6b15] dark:text-[#e8c474] tabular-nums">
                          {selectedChannel.pitch >= 0
                            ? `+${selectedChannel.pitch} Hz`
                            : `${selectedChannel.pitch} Hz`}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-20}
                        max={20}
                        step={1}
                        value={selectedChannel.pitch}
                        onChange={(e) =>
                          updateChannel(selectedChannel.id, { pitch: Number(e.target.value) })
                        }
                        className="studio-range w-full cursor-pointer"
                      />
                    </div>
                  </div>
                )}

                {previewUrl && (
                  <audio src={previewUrl} controls autoPlay className="h-9 w-full" />
                )}
                {previewError && <p className="text-xs text-rose-600 dark:text-rose-400">{previewError}</p>}
              </div>
            )}
          </div>

          {submitError && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200 break-words">
              {submitError}
            </div>
          )}

          {/* Primary Gold CTA */}
          <button
            type="button"
            disabled={isBusy || segments.length === 0}
            onClick={() => void handleGenerateAudio()}
            className="btn-vip-gold flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-sm font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
          >
            {isBusy ? (
              <Loader2 className="h-4.5 w-4.5 animate-spin shrink-0" />
            ) : (
              <Wand2 className="h-4.5 w-4.5 shrink-0" />
            )}
            <span>
              {isBusy ? t.audioStudio.generatingBtn : t.audioStudio.generateBtn}
            </span>
          </button>
        </section>
      </div>

      {/* Live Generation Console */}
      {job && (
        <section className="studio-panel rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
              <Terminal className="h-3.5 w-3.5 text-[#9a6b15] dark:text-[#e8c474]" />
              <span>{uiLang === 'en' ? 'Audio Generator Log' : uiLang === 'ru' ? 'Журнал генератора' : 'აუდიო გენერატორის ჟურნალი'}</span>
              <span className="text-slate-500">·</span>
              <span className="font-mono text-slate-600 dark:text-slate-400">
                {job.status === 'rendering' && t.header.renderingLive}
                {job.status === 'completed' && t.projects.statusCompleted}
                {job.status === 'error' && (uiLang === 'en' ? 'Error' : uiLang === 'ru' ? 'Ошибка' : 'შეცდომა')}
                {job.status === 'queued' && (uiLang === 'en' ? 'Queued' : uiLang === 'ru' ? 'В очереди' : 'რიგშია')}
              </span>
            </span>
            <span className="font-mono font-medium text-[#9a6b15] dark:text-[#e8c474] tabular-nums">
              {job.progress}%
            </span>
          </div>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/[0.06]">
            <div
              className={`h-full transition-all duration-300 ${
                job.status === 'error'
                  ? 'bg-rose-500'
                  : job.status === 'completed'
                    ? 'bg-emerald-500'
                    : 'bg-gradient-to-r from-[#c49334] to-[#f0ce82]'
              }`}
              style={{ width: `${Math.max(3, job.progress)}%` }}
            />
          </div>

          {job.error && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-800 dark:text-rose-200 break-words">
              {job.error}
            </div>
          )}

          <div className="max-h-32 overflow-y-auto overflow-x-auto rounded-xl border border-slate-900/12 dark:border-white/[0.06] bg-[#05070c] p-3 font-mono text-xs leading-relaxed text-slate-300 break-words">
            {job.logs.map((line, idx) => (
              <div
                key={idx}
                className={
                  line.includes('შეცდომა:')
                    ? 'text-rose-400'
                    : line.includes('მზადაა!')
                      ? 'text-emerald-400'
                      : 'text-slate-300'
                }
              >
                {line}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Ready Master Audio Player & Downloads */}
      {isReadyResult && job && (
        <section className="studio-panel-gold rounded-2xl p-4 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                {uiLang === 'en' ? 'Master Audio Ready' : uiLang === 'ru' ? 'Готовый аудиомастер' : 'მზა აუდიო მასტერი'} ({targetLang.toUpperCase()})
              </h3>
            </div>
            <div className="font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums">
              {formatTimecode(job.duration)} · 44.1 kHz Stereo · {job.placedSegments.length} {t.common.segments}
            </div>
          </div>

          {/* Studio Master Audio Player */}
          <div className="studio-inset rounded-xl p-4">
            <audio
              ref={masterAudioRef}
              src={`/api/file/${job.jobId}/mp3?v=${cacheKey}`}
              controls
              className="w-full"
            />
          </div>

          {/* Direct Download Grid (MP3 + WAV + SRT + JSON) */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {job.hasMp3 && (
              <a
                href={`/api/file/${job.jobId}/mp3?download=1`}
                download={`${title || `dubsync_${targetLang}`}.mp3`}
                className="btn-vip-emerald flex items-center justify-between gap-2 rounded-xl px-4 py-3 text-xs font-semibold"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <FileAudio className="h-4 w-4 shrink-0" />
                  <span className="truncate">{t.audioStudio.dlMp3}</span>
                </span>
                <Download className="h-4 w-4 shrink-0" />
              </a>
            )}
            {job.hasWav && (
              <a
                href={`/api/file/${job.jobId}/wav?download=1`}
                download={`${title || `dubsync_${targetLang}`}.wav`}
                className="btn-vip-gold flex items-center justify-between gap-2 rounded-xl px-4 py-3 text-xs font-semibold"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <FileAudio className="h-4 w-4 shrink-0" />
                  <span className="truncate">{t.audioStudio.dlWav}</span>
                </span>
                <Download className="h-4 w-4 shrink-0" />
              </a>
            )}
            {job.hasSrt && (
              <a
                href={`/api/file/${job.jobId}/srt?download=1`}
                download={`${title || `dubsync_${targetLang}`}.srt`}
                className="studio-inset flex items-center justify-between gap-2 rounded-xl px-4 py-3 text-xs font-medium text-slate-900 dark:text-slate-100 hover:border-slate-900/25 dark:hover:border-white/20"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <FileText className="h-4 w-4 text-[#9a6b15] dark:text-[#e8c474] shrink-0" />
                  <span className="truncate">{t.audioStudio.dlSrt}</span>
                </span>
                <Download className="h-4 w-4 text-slate-600 dark:text-slate-400 shrink-0" />
              </a>
            )}
            {job.hasJson && (
              <a
                href={`/api/file/${job.jobId}/json?download=1`}
                download={`${title || `dubsync_${targetLang}`}_sync.json`}
                className="studio-inset flex items-center justify-between gap-2 rounded-xl px-4 py-3 text-xs font-medium text-slate-900 dark:text-slate-100 hover:border-slate-900/25 dark:hover:border-white/20"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <FileJson className="h-4 w-4 text-slate-600 dark:text-slate-400 shrink-0" />
                  <span className="truncate">{t.audioStudio.dlJson}</span>
                </span>
                <Download className="h-4 w-4 text-slate-600 dark:text-slate-400 shrink-0" />
              </a>
            )}
          </div>

          {/* Clickable Segment Playback Table (Stacked Cards on Mobile, Table on Desktop) */}
          {job.placedSegments.length > 0 && (
            <>
              <div className="studio-inset md:hidden max-h-80 overflow-y-auto rounded-xl divide-y divide-slate-900/10 dark:divide-white/[0.05]">
                {job.placedSegments.map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => handleSeekAudio(row.actual_start)}
                    className="w-full p-3 text-left space-y-1 text-xs cursor-pointer hover:bg-[#d4a853]/[0.08] transition-colors"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums">
                      <span className="text-slate-500">
                        #{row.id} · <span className="text-slate-700 dark:text-slate-300">{row.channelName || 'Speaker'}</span>
                      </span>
                      <span className="text-[#9a6b15] dark:text-[#e8c474]">
                        {formatTimecode(row.actual_start)}–{formatTimecode(row.actual_end)}
                      </span>
                    </div>
                    <p className="text-slate-800 dark:text-slate-200 leading-snug break-words">
                      {row.text}
                    </p>
                  </button>
                ))}
              </div>

              <div className="studio-inset hidden md:block max-h-64 overflow-auto rounded-xl">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 border-b border-slate-900/10 dark:border-white/[0.08] bg-slate-100/95 dark:bg-[#0e1320] text-slate-700 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2 font-medium">#</th>
                      <th className="px-3 py-2 font-medium whitespace-nowrap">{t.result.colActual}</th>
                      <th className="px-3 py-2 font-medium whitespace-nowrap">{uiLang === 'en' ? 'Speaker' : uiLang === 'ru' ? 'Диктор' : 'პერსონაჟი'}</th>
                      <th className="px-3 py-2 font-medium">{t.result.colText}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-900/10 dark:divide-white/[0.05]">
                    {job.placedSegments.map((row) => (
                      <tr
                        key={row.id}
                        onClick={() => handleSeekAudio(row.actual_start)}
                        className="cursor-pointer hover:bg-[#d4a853]/[0.08] transition-colors"
                      >
                        <td className="px-3 py-2 font-mono text-slate-500 tabular-nums">#{row.id}</td>
                        <td className="px-3 py-2 font-mono text-[#9a6b15] dark:text-[#e8c474] tabular-nums whitespace-nowrap">
                          {formatTimecode(row.actual_start)}–{formatTimecode(row.actual_end)}
                        </td>
                        <td className="px-3 py-2 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {row.channelName || 'Speaker'}
                        </td>
                        <td className="px-3 py-2 text-slate-800 dark:text-slate-200 max-w-md truncate">{row.text}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
