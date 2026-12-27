import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardCopy,
  Clock,
  Download,
  Loader2,
  Mic,
  Play,
  Plus,
  Redo2,
  RefreshCw,
  RotateCcw,
  Scissors,
  Search,
  Sparkles,
  Square,
  Subtitles,
  Trash2,
  Undo2,
  Users,
  Volume2,
  Wand2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ElevenLabsState } from '../hooks/useElevenLabs';
import { getUiText } from '../i18n/translations';
import {
  EMOTION_SPECS,
  applyGlossaryToText,
  buildExternalDurationFitPrompt,
  formatTimecode,
  getSegmentFitInfo,
  getVoiceForProfileAndLanguage,
  getVoiceProfileSpec,
  isRtlText,
  segmentsToSrt,
  type DurationFitMeasureMode,
  type FitSegmentsResponse,
  type FittedSegmentResult,
  type GlossaryRule,
  type HealthResponse,
  type MeasuredSegmentDuration,
  type ParseDurationFitImportResult,
  type Segment,
  type SegmentEmotion,
  type SegmentRecordingMeta,
  type SpeakerChannel,
  type TargetLanguageCode,
  type UiLanguageCode,
  type VoiceProfileId,
} from '../shared/dubsync';
import { safeFetchJson } from '../utils/safeFetch';
import { DurationFitPanel } from './DurationFitPanel';

interface StepSyncEditorProps {
  jobId: string;
  duration: number;
  hasSource: boolean;
  segments: Segment[];
  speakerChannels: SpeakerChannel[];
  health: HealthResponse | null;
  elevenLabs: ElevenLabsState;
  targetLang: TargetLanguageCode;
  minGap: number;
  isOpen: boolean;
  onToggleOpen: () => void;
  onChangeSegments: (next: Segment[]) => void;
  onNotify?: (msg: string) => void;
  uiLang: UiLanguageCode;
  glossaryRules?: GlossaryRule[];
  onRecordSegment?: (seg: Segment) => void;
  segmentRecordings?: Record<number, SegmentRecordingMeta>;
  onDeleteSegmentRecording?: (segmentId: number) => Promise<void>;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  externalSeekSec?: number | null;
  onTimeUpdate?: (sec: number) => void;
  onApplySpeakerChannels?: (channels: SpeakerChannel[]) => void;
}

type StatusFilter = 'all' | 'overflow' | 'tight' | 'under' | 'digits';

interface SegmentUndoEntry {
  prevText: string;
  prevTtsText: string;
  beforeSec: number;
  afterSec: number;
}

export function StepSyncEditor({
  jobId,
  duration,
  hasSource,
  segments,
  speakerChannels,
  health,
  elevenLabs,
  targetLang,
  minGap,
  isOpen,
  onToggleOpen,
  onChangeSegments,
  onNotify,
  uiLang,
  glossaryRules,
  onRecordSegment,
  segmentRecordings,
  onDeleteSegmentRecording,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  externalSeekSec,
  onTimeUpdate,
  onApplySpeakerChannels,
}: StepSyncEditorProps) {
  const t = getUiText(uiLang);
  const secUnit = uiLang === 'en' ? 's' : uiLang === 'ru' ? 'с' : 'წმ';
  const videoRef = useRef<HTMLVideoElement>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [subtitlePosition, setSubtitlePosition] = useState<'below' | 'top'>('below');
  const lastExternalSeekRef = useRef<number | null>(null);

  useEffect(() => {
    if (externalSeekSec == null || !Number.isFinite(externalSeekSec)) return;
    if (lastExternalSeekRef.current === externalSeekSec) return;
    lastExternalSeekRef.current = externalSeekSec;
    if (videoRef.current && Math.abs(videoRef.current.currentTime - externalSeekSec) > 0.25) {
      videoRef.current.currentTime = Math.max(0, externalSeekSec);
    }
    setCurrentTime(Math.max(0, externalSeekSec));
  }, [externalSeekSec]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.code === 'Space' && videoRef.current) {
        e.preventDefault();
        if (videoRef.current.paused) {
          void videoRef.current.play().catch(() => {});
        } else {
          videoRef.current.pause();
        }
      } else if ((e.key === '[' || e.key === ']') && segments.length > 0) {
        e.preventDefault();
        const idx = segments.findIndex((s) => currentTime >= s.start - 0.05 && currentTime <= s.end + 0.05);
        const targetIdx =
          e.key === ']'
            ? Math.min(segments.length - 1, idx < 0 ? 0 : idx + 1)
            : Math.max(0, idx <= 0 ? 0 : idx - 1);
        const seg = segments[targetIdx];
        if (seg) {
          if (videoRef.current) videoRef.current.currentTime = seg.start;
          setCurrentTime(seg.start);
          setSelectedId(seg.id);
          onTimeUpdate?.(seg.start);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, segments, currentTime, onTimeUpdate]);

  // AI Duration Fitting & External Copy/Import State
  const [measureMode, setMeasureMode] = useState<DurationFitMeasureMode>('edge_tts');
  const [measuredMap, setMeasuredMap] = useState<Map<number, MeasuredSegmentDuration>>(
    () => new Map(),
  );
  const [undoMap, setUndoMap] = useState<Map<number, SegmentUndoEntry>>(() => new Map());
  const [fittingSegId, setFittingSegId] = useState<number | null>(null);
  const [copiedSegId, setCopiedSegId] = useState<number | null>(null);
  const [diarizing, setDiarizing] = useState(false);
  const [directingEmotions, setDirectingEmotions] = useState(false);

  const handleAutoDiarizeSpeakers = async () => {
    if (diarizing || segments.length === 0) return;
    setDiarizing(true);
    try {
      const data = await safeFetchJson<{
        ok: boolean;
        speakers: Array<{ channelId: string; name: string; voiceProfile: VoiceProfileId }>;
        assignments: Array<{
          id: number;
          channelId: string;
          speaker: string;
          voiceProfile: VoiceProfileId;
        }>;
      }>('/api/ai/diarize-speakers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          segments: segments.map((s) => ({
            id: s.id,
            start: s.start,
            end: s.end,
            original: s.original,
            text: s.text,
          })),
          targetLang,
        }),
      });

      const CHANNEL_COLORS = ['#0d9488', '#d97706', '#4f46e5', '#db2777'];
      if (onApplySpeakerChannels && Array.isArray(data.speakers) && data.speakers.length > 0) {
        const nextChannels: SpeakerChannel[] = data.speakers.map((sp, idx) => {
          const existing = speakerChannels.find((c) => c.id === sp.channelId);
          const vpSpec = getVoiceProfileSpec(sp.voiceProfile);
          const langVoice = getVoiceForProfileAndLanguage(sp.voiceProfile, targetLang);
          if (existing) {
            return {
              ...existing,
              name: sp.name || existing.name,
              voiceProfile: sp.voiceProfile,
              voice: existing.ttsEngine === 'edge' ? langVoice : existing.voice,
              rate: vpSpec.defaultRate,
              pitch: vpSpec.defaultPitch,
            };
          }
          return {
            id: sp.channelId,
            name: sp.name || `სპიკერი ${idx + 1}`,
            color: CHANNEL_COLORS[idx % CHANNEL_COLORS.length],
            ttsEngine: 'edge',
            voice: langVoice,
            voiceProfile: sp.voiceProfile,
            rate: vpSpec.defaultRate,
            pitch: vpSpec.defaultPitch,
            volume: 1,
            muted: false,
          };
        });
        onApplySpeakerChannels(nextChannels);
      }

      const byId = new Map((data.assignments || []).map((a) => [Number(a.id), a]));
      const updated = segments.map((seg) => {
        const hit = byId.get(seg.id);
        if (!hit) return seg;
        return {
          ...seg,
          channelId: hit.channelId,
          speaker: hit.speaker,
          voiceProfile: hit.voiceProfile,
        };
      });
      onChangeSegments(updated);
      onNotify?.(
        `AI-მ გამოყო ${data.speakers?.length || 1} მოსაუბრე და გადაანაწილა ${byId.size} ფრაზაზე.`,
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'მოსაუბრეების ავტო-გარჩევა ვერ მოხერხდა.',
      );
    } finally {
      setDiarizing(false);
    }
  };

  const handleAutoDirectEmotions = async () => {
    if (directingEmotions || segments.length === 0) return;
    setDirectingEmotions(true);
    try {
      const data = await safeFetchJson<{
        ok: boolean;
        items: Array<{ id: number; emotion: SegmentEmotion; pauseAfterMs: number }>;
      }>('/api/ai/direct-emotions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          segments: segments.map((s) => ({
            id: s.id,
            text: s.text,
            original: s.original,
          })),
        }),
      });
      const byId = new Map((data.items || []).map((i) => [Number(i.id), i]));
      const updated = segments.map((seg) => {
        const hit = byId.get(seg.id);
        if (!hit) return seg;
        return {
          ...seg,
          emotion: hit.emotion,
          pauseAfterMs: hit.pauseAfterMs,
        };
      });
      onChangeSegments(updated);
      onNotify?.(`AI რეჟისორმა დააყენა ემოციები და ბუნებრივი პაუზები (${byId.size} ფრაზა).`);
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : 'ემოციების AI რეჟისურა ვერ მოხერხდა.',
      );
    } finally {
      setDirectingEmotions(false);
    }
  };

  // Per-line TTS preview cache & playback state
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewCacheRef = useRef<Map<string, { url: string; durationSec: number }>>(new Map());
  const [previewLoadingId, setPreviewLoadingId] = useState<number | null>(null);
  const [previewPlayingId, setPreviewPlayingId] = useState<number | null>(null);
  const [previewDurations, setPreviewDurations] = useState<Map<number, number>>(() => new Map());

  useEffect(() => {
    const cache = previewCacheRef.current;
    return () => {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current = null;
      }
      for (const entry of cache.values()) {
        URL.revokeObjectURL(entry.url);
      }
      cache.clear();
    };
  }, []);

  const stopPreviewAudio = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
    }
    setPreviewPlayingId(null);
  };

  const handlePreviewSegmentTts = async (seg: Segment, forceRegen = false) => {
    if (previewPlayingId === seg.id && !forceRegen) {
      stopPreviewAudio();
      return;
    }
    stopPreviewAudio();

    const personalRec = segmentRecordings?.[seg.id];
    if (personalRec && !forceRegen) {
      const recUrl = `/api/jobs/${encodeURIComponent(jobId)}/segment-audio/${seg.id}?t=${personalRec.uploadedAtMs}`;
      const player = new Audio(recUrl);
      previewAudioRef.current = player;
      setPreviewPlayingId(seg.id);
      player.onended = () => setPreviewPlayingId(null);
      player.onerror = () => {
        setPreviewPlayingId(null);
        onNotify?.('პირადი ჩანაწერის დაკვრა ვერ მოხერხდა.');
      };
      void player.play().catch(() => {
        setPreviewPlayingId(null);
        onNotify?.('ბრაუზერმა დაბლოკა ავტო-დაკვრა — დააჭირეთ თავიდან.');
      });
      return;
    }

    const ch =
      speakerChannels.find((c) => c.id === (seg.channelId || speakerChannels[0]?.id)) ||
      speakerChannels[0];
    const spokenText = (seg.tts_text || seg.text || '').trim();
    if (!spokenText) {
      onNotify?.('ფრაზის ტექსტი ცარიელია.');
      return;
    }

    const activeRules = (glossaryRules || []).filter((r) => r.enabled);
    const cacheKey = JSON.stringify({
      t: spokenText,
      e: ch?.ttsEngine || 'edge',
      v: ch?.voice || 'ka-GE-GiorgiNeural',
      r: ch?.rate || 0,
      p: ch?.pitch || 0,
      vp: ch?.voiceProfile || seg.voiceProfile || '',
      emo: seg.emotion || 'neutral',
      el: ch?.elevenLabs || null,
      g: activeRules.map((r) => [r.term, r.replacement, r.caseSensitive, r.wholeWord]),
    });

    let cached = !forceRegen ? previewCacheRef.current.get(cacheKey) : undefined;
    if (!cached) {
      setPreviewLoadingId(seg.id);
      try {
        const res = await fetch('/api/tts-preview', {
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
            emotion: seg.emotion || 'neutral',
            targetLang,
            elevenLabs: ch?.elevenLabs,
            glossaryRules: activeRules,
          }),
        });
        if (!res.ok) {
          const errData = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(errData?.error || `HTTP ${res.status}`);
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const tempAudio = new Audio(url);
        const durSec = await new Promise<number>((resolve) => {
          tempAudio.addEventListener('loadedmetadata', () => {
            resolve(Number.isFinite(tempAudio.duration) ? tempAudio.duration : 0);
          });
          tempAudio.addEventListener('error', () => resolve(0));
        });
        const old = previewCacheRef.current.get(cacheKey);
        if (old) URL.revokeObjectURL(old.url);
        cached = { url, durationSec: durSec };
        previewCacheRef.current.set(cacheKey, cached);
        if (durSec > 0) {
          setPreviewDurations((prev) => {
            const next = new Map(prev);
            next.set(seg.id, durSec);
            return next;
          });
          setMeasuredMap((prev) => {
            const next = new Map(prev);
            const slotSec = Math.max(0.25, seg.end - seg.start);
            const ratio = Number((durSec / slotSec).toFixed(2));
            next.set(seg.id, {
              id: seg.id,
              slotSec,
              availableSec: slotSec,
              measuredSec: durSec,
              ratio,
              direction: ratio > 1.05 ? 'shorten' : ratio < 0.75 ? 'expand' : 'ok',
              engineUsed: ch?.ttsEngine || 'edge',
            });
            return next;
          });
        }
      } catch (err) {
        onNotify?.(err instanceof Error ? err.message : 'ფრაზის მოსმენა ვერ მოხერხდა.');
        setPreviewLoadingId(null);
        return;
      } finally {
        setPreviewLoadingId(null);
      }
    }

    const player = new Audio(cached.url);
    previewAudioRef.current = player;
    setPreviewPlayingId(seg.id);
    player.onended = () => setPreviewPlayingId(null);
    player.onerror = () => setPreviewPlayingId(null);
    void player.play().catch(() => {
      setPreviewPlayingId(null);
      onNotify?.('ბრაუზერმა დაბლოკა ავტო-დაკვრა — დააჭირეთ თავიდან.');
    });
  };

  const effectiveDuration = useMemo(() => {
    const maxSegEnd = segments.reduce((m, s) => Math.max(m, s.end), 0);
    return Math.max(duration || 0, maxSegEnd, 1);
  }, [duration, segments]);

  const activeSegment = useMemo(() => {
    return segments.find((s) => currentTime >= s.start && currentTime <= s.end) || null;
  }, [segments, currentTime]);

  const fitStats = useMemo(() => {
    let fit = 0;
    let tight = 0;
    let overflow = 0;
    let under = 0;
    let digits = 0;
    const map = new Map<number, ReturnType<typeof getSegmentFitInfo>>();

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const nextStart = i + 1 < segments.length ? segments[i + 1].start : undefined;
      const measured = measuredMap.get(seg.id)?.measuredSec;
      const info = getSegmentFitInfo(seg, nextStart, minGap, targetLang, measured);
      map.set(seg.id, info);
      if (info.status === 'fit') fit++;
      else if (info.status === 'tight') tight++;
      else if (info.status === 'under') under++;
      else overflow++;
      if (info.hasDigits) digits++;
    }

    return { fit, tight, overflow, under, digits, map };
  }, [segments, measuredMap, minGap, targetLang]);

  const filteredSegments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return segments.filter((s) => {
      const info = fitStats.map.get(s.id);
      if (statusFilter === 'overflow' && info?.status !== 'overflow') return false;
      if (statusFilter === 'tight' && info?.status !== 'tight') return false;
      if (statusFilter === 'under' && info?.status !== 'under') return false;
      if (statusFilter === 'digits' && !info?.hasDigits) return false;
      if (!q) return true;
      return (
        s.text.toLowerCase().includes(q) ||
        s.tts_text.toLowerCase().includes(q) ||
        s.original.toLowerCase().includes(q) ||
        String(s.id) === q
      );
    });
  }, [segments, searchQuery, statusFilter, fitStats.map]);

  const handleApplyFitResults = (
    updatedSegments: Segment[],
    results: FittedSegmentResult[],
  ) => {
    const nextUndo = new Map(undoMap);
    for (const r of results) {
      if (r.changed) {
        const existing = nextUndo.get(r.id);
        nextUndo.set(r.id, {
          prevText: existing ? existing.prevText : r.prevText,
          prevTtsText: existing ? existing.prevTtsText : r.prevTtsText,
          beforeSec: existing ? existing.beforeSec : r.beforeSec,
          afterSec: r.afterSec,
        });
      }
    }
    setUndoMap(nextUndo);
    onChangeSegments(updatedSegments);
  };

  const handleApplyExternalImport = (parsed: ParseDurationFitImportResult) => {
    const nextUndo = new Map(undoMap);
    const nextMeasured = new Map(measuredMap);
    for (const d of parsed.diffs) {
      if (d.changed) {
        const existing = nextUndo.get(d.id);
        nextUndo.set(d.id, {
          prevText: existing ? existing.prevText : d.prevText,
          prevTtsText: existing ? existing.prevTtsText : d.prevTtsText,
          beforeSec: existing ? existing.beforeSec : d.prevEstSec,
          afterSec: d.nextEstSec,
        });
        nextMeasured.delete(d.id);
      }
    }
    setUndoMap(nextUndo);
    setMeasuredMap(nextMeasured);
    onChangeSegments(parsed.mergedSegments);
  };

  const handleUndoSingle = (segId: number) => {
    const entry = undoMap.get(segId);
    if (!entry) return;
    onChangeSegments(
      segments.map((s) =>
        s.id === segId ? { ...s, text: entry.prevText, tts_text: entry.prevTtsText } : s,
      ),
    );
    const nextUndo = new Map(undoMap);
    nextUndo.delete(segId);
    setUndoMap(nextUndo);
    const nextMeasured = new Map(measuredMap);
    nextMeasured.delete(segId);
    setMeasuredMap(nextMeasured);
  };

  const handleUndoAll = () => {
    if (undoMap.size === 0) return;
    onChangeSegments(
      segments.map((s) => {
        const entry = undoMap.get(s.id);
        return entry ? { ...s, text: entry.prevText, tts_text: entry.prevTtsText } : s;
      }),
    );
    setUndoMap(new Map());
    setMeasuredMap(new Map());
    if (onNotify) {
      onNotify(
        uiLang === 'en'
          ? 'Restored previous translations.'
          : uiLang === 'ru'
            ? 'Предыдущие переводы восстановлены.'
            : 'წინა თარგმანები აღდგენილია.',
      );
    }
  };

  const handleFitSingleSegment = async (segId: number) => {
    if (fittingSegId !== null || !health?.geminiConfigured) return;
    setFittingSegId(segId);
    try {
      const ch1 = speakerChannels[0];
      const data = await safeFetchJson<FitSegmentsResponse>('/api/fit-segments-duration', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...elevenLabs.getAuthHeaders(),
        },
        body: JSON.stringify({
          segments,
          targetSegmentIds: [segId],
          measureMode,
          targetLang,
          minGap,
          speakerChannels,
          ttsEngine: ch1?.ttsEngine,
          voice: ch1?.voice,
          rate: ch1?.rate,
          pitch: ch1?.pitch,
          elevenLabs: ch1?.elevenLabs,
        }),
      });
      const nextMeasured = new Map(measuredMap);
      for (const r of data.results) {
        const ratio = Number((r.afterSec / Math.max(0.25, r.slotSec)).toFixed(2));
        nextMeasured.set(r.id, {
          id: r.id,
          slotSec: r.slotSec,
          availableSec: r.slotSec,
          measuredSec: r.afterSec,
          ratio,
          direction: ratio > 1.05 ? 'shorten' : ratio < 0.75 ? 'expand' : 'ok',
          engineUsed: data.measureMode,
        });
      }
      setMeasuredMap(nextMeasured);
      handleApplyFitResults(data.updatedSegments, data.results);
      if (onNotify) {
        const hit = data.results.find((r) => r.id === segId);
        onNotify(
          hit && hit.changed
            ? `#${segId}: ${hit.beforeSec.toFixed(2)}${secUnit} → ${hit.afterSec.toFixed(2)}${secUnit}`
            : uiLang === 'en'
              ? `#${segId} already fits timing well.`
              : uiLang === 'ru'
                ? `#${segId} уже оптимально укладывается в тайминг.`
                : `#${segId} უკვე ოპტიმალურად ჯდება დროში.`,
        );
      }
    } catch (err) {
      if (onNotify) {
        onNotify(err instanceof Error ? err.message : 'AI მორგება ვერ მოხერხდა.');
      }
    } finally {
      setFittingSegId(null);
    }
  };

  const handleCopySinglePrompt = async (segId: number) => {
    try {
      const built = buildExternalDurationFitPrompt({
        segments,
        targetLang,
        measuredMap,
        onlyMismatched: false,
        targetSegmentIds: [segId],
        minGap,
      });
      await navigator.clipboard.writeText(built.prompt);
      setCopiedSegId(segId);
      setTimeout(() => setCopiedSegId((curr) => (curr === segId ? null : curr)), 2200);
      if (onNotify) {
        onNotify(
          uiLang === 'en'
            ? `Copied external AI prompt for #${segId}.`
            : uiLang === 'ru'
              ? `Скопирован промпт для фразы #${segId}.`
              : `დაკოპირდა #${segId} ფრაზის კორექციის პრომპტი.`,
        );
      }
    } catch {
      // ignore clipboard errors
    }
  };

  const seekTo = (sec: number, autoPlay = false) => {
    const clamped = Math.max(0, Math.min(effectiveDuration, sec));
    setCurrentTime(clamped);
    if (videoRef.current) {
      videoRef.current.currentTime = clamped;
      if (autoPlay) {
        void videoRef.current.play().catch(() => {});
      }
    }
  };

  const reindex = (list: Segment[]): Segment[] =>
    list
      .slice()
      .sort((a, b) => a.start - b.start)
      .map((s, idx) => ({ ...s, id: idx + 1 }));

  const shiftAllSegments = (deltaSec: number) => {
    const next = segments.map((s) => {
      const newStart = Math.max(0, Number((s.start + deltaSec).toFixed(2)));
      const newEnd = Math.max(newStart + 0.25, Number((s.end + deltaSec).toFixed(2)));
      return { ...s, start: newStart, end: newEnd };
    });
    onChangeSegments(next);
  };

  const assignAlternateDialogue = () => {
    if (speakerChannels.length < 2) return;
    const chA = speakerChannels[0].id;
    const chB = speakerChannels[1].id;
    onChangeSegments(
      segments.map((s, idx) => ({
        ...s,
        channelId: idx % 2 === 0 ? chA : chB,
      })),
    );
  };

  const assignAllToChannel = (channelId: string) => {
    onChangeSegments(segments.map((s) => ({ ...s, channelId })));
  };

  const updateSegment = (id: number, patch: Partial<Segment>) => {
    const next = segments.map((s) => {
      if (s.id !== id) return s;
      const updated = { ...s, ...patch };
      if (patch.text !== undefined && patch.tts_text === undefined && s.tts_text === s.text) {
        updated.tts_text = patch.text;
      }
      return updated;
    });
    onChangeSegments(next);
  };

  const addSegment = () => {
    const lastEnd = segments.length > 0 ? segments[segments.length - 1].end : 0;
    const start = Number(Math.min(effectiveDuration - 0.5, lastEnd + 0.2).toFixed(2));
    const end = Number(Math.min(effectiveDuration, start + 3.0).toFixed(2));
    const next = reindex([
      ...segments,
      {
        id: segments.length + 1,
        start: Math.max(0, start),
        end: Math.max(start + 0.5, end),
        original: '',
        text: 'ახალი ქართული ფრაზა',
        tts_text: 'ახალი ქართული ფრაზა',
      },
    ]);
    onChangeSegments(next);
    setSelectedId(next[next.length - 1].id);
  };

  const splitSegment = (id: number) => {
    const target = segments.find((s) => s.id === id);
    if (!target) return;
    const mid = Number(((target.start + target.end) / 2).toFixed(2));
    const words = target.text.trim().split(/\s+/);
    const half = Math.max(1, Math.floor(words.length / 2));
    const firstText = words.slice(0, half).join(' ');
    const secondText = words.slice(half).join(' ') || firstText;

    const next = reindex([
      ...segments.filter((s) => s.id !== id),
      { ...target, end: mid, text: firstText, tts_text: firstText },
      {
        id: 0,
        start: mid,
        end: target.end,
        original: target.original,
        text: secondText,
        tts_text: secondText,
      },
    ]);
    onChangeSegments(next);
  };

  const deleteSegment = (id: number) => {
    onChangeSegments(reindex(segments.filter((s) => s.id !== id)));
    if (selectedId === id) setSelectedId(null);
  };

  const triggerDownload = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const payload = JSON.stringify({ duration: effectiveDuration, segments }, null, 2);
    triggerDownload('dubsync_segments_ka.json', payload, 'application/json;charset=utf-8');
  };

  const handleExportSrt = () => {
    triggerDownload(
      'dubsync_subtitles_ka.srt',
      segmentsToSrt(segments),
      'text/plain;charset=utf-8',
    );
  };

  return (
    <section id="section-editor" className="studio-panel overflow-hidden rounded-2xl">
      {/* Collapsible Header */}
      <div
        className={`flex flex-wrap items-start justify-between gap-3 px-4 py-4 sm:px-6 sm:py-5 ${
          isOpen ? 'border-b border-slate-900/10 dark:border-white/[0.07]' : ''
        }`}
      >
        <button
          type="button"
          onClick={onToggleOpen}
          aria-expanded={isOpen}
          className="flex flex-1 min-w-0 items-start gap-3 text-left cursor-pointer group"
        >
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-900/12 dark:border-white/[0.09] bg-white dark:bg-[#080b12] font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 group-hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 transition-colors">
            02
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-50 sm:text-lg">
              {t.editor.title}
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              {isOpen
                ? t.editor.subtitle
                : `${segments.length} ${t.common.segments} · ${t.editor.fit}: ${fitStats.fit} · ${t.editor.tight}: ${fitStats.tight} · ${t.editor.overflow}: ${fitStats.overflow}`}
            </p>
          </div>
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          {isOpen && (
            <>
              {(onUndo || onRedo) && (
                <div className="inline-flex items-center rounded-lg border border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#0d1118] overflow-hidden">
                  <button
                    type="button"
                    disabled={!canUndo}
                    onClick={onUndo}
                    title="უკან დაბრუნება (Ctrl+Z)"
                    className="inline-flex items-center justify-center px-2 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                  </button>
                  <span className="h-4 w-px bg-slate-900/10 dark:bg-white/10" />
                  <button
                    type="button"
                    disabled={!canRedo}
                    onClick={onRedo}
                    title="წინ დაბრუნება (Ctrl+Shift+Z)"
                    className="inline-flex items-center justify-center px-2 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <Redo2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              {segments.length > 0 && (
                <>
                  <button
                    type="button"
                    disabled={diarizing || directingEmotions}
                    onClick={() => void handleAutoDiarizeSpeakers()}
                    title="AI ამოიცნობს განსხვავებულ მოსაუბრეებს და ავტომატურად გადაანაწილებს სხვადასხვა ხმაზე"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-teal-600/35 dark:border-teal-400/30 bg-teal-500/10 px-2.5 py-1.5 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-500/20 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {diarizing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Users className="h-3.5 w-3.5" />
                    )}
                    <span>მოსაუბრეები (AI)</span>
                  </button>
                  <button
                    type="button"
                    disabled={directingEmotions || diarizing}
                    onClick={() => void handleAutoDirectEmotions()}
                    title="AI დააყენებს ემოციურ ინტონაციებს და ბუნებრივ პაუზებს თითოეულ ფრაზაზე"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-600/35 dark:border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-500/20 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {directingEmotions ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Wand2 className="h-3.5 w-3.5" />
                    )}
                    <span>ემოციები (AI)</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={addSegment}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#0d1118] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-slate-900/25 dark:hover:border-white/20 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t.editor.newSegment}</span>
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#0d1118] px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-slate-900/25 dark:hover:border-white/20 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>JSON</span>
              </button>
              <button
                type="button"
                onClick={handleExportSrt}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#0d1118] px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-slate-900/25 dark:hover:border-white/20 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>SRT</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onToggleOpen}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-900/12 dark:border-white/[0.09] bg-white dark:bg-[#080b12] px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-slate-900/25 dark:hover:border-white/20 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer"
          >
            {isOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
            <span>{isOpen ? t.common.collapse : t.common.expand}</span>
          </button>
        </div>
      </div>

      {isOpen && (
        <>
          {/* Video Monitor + Interactive Timeline */}
          <div className="border-b border-slate-900/10 dark:border-white/[0.07] p-4 sm:p-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
              {/* Source Video Monitor with Clean Non-Blocking Subtitle Strip */}
              <div className="lg:col-span-5 min-w-0">
                <div className="overflow-hidden rounded-xl border border-slate-900/10 dark:border-white/[0.08] bg-black shadow-lg">
                  <div className="relative flex items-center justify-center bg-black">
                    {hasSource ? (
                      <video
                        ref={videoRef}
                        src={`/api/file/${jobId}/source`}
                        controls
                        playsInline
                        onTimeUpdate={(e) => {
                          const tSec = e.currentTarget.currentTime;
                          setCurrentTime(tSec);
                          onTimeUpdate?.(tSec);
                        }}
                        className="max-h-[380px] w-full object-contain"
                      />
                    ) : (
                      <div className="flex h-48 w-full items-center justify-center text-sm text-slate-500">
                        {t.editor.videoLoading}
                      </div>
                    )}

                    {subtitlePosition === 'top' && activeSegment && (
                      <div className="pointer-events-none absolute inset-x-2 top-2 flex justify-center">
                        <div className="max-w-[94%] rounded-md bg-black/80 px-2.5 py-1 text-center text-xs font-medium leading-snug text-white shadow backdrop-blur-xs">
                          {activeSegment.text}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Cinema Caption Strip Directly Below Video */}
                  <div className="flex items-start justify-between gap-2.5 border-t border-white/[0.08] bg-[#06080d] px-3.5 py-2.5">
                    <div className="min-w-0 flex-1">
                      {subtitlePosition === 'below' ? (
                        <p className="min-h-[1.5rem] text-xs sm:text-sm leading-snug text-slate-100 break-words">
                          {activeSegment ? (
                            activeSegment.text
                          ) : (
                            <span className="text-slate-400">
                              {t.editor.subtitlePlaceholder}
                            </span>
                          )}
                        </p>
                      ) : (
                        <p className="text-xs text-slate-400">
                          {t.editor.subtitleTopHint}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSubtitlePosition((p) => (p === 'below' ? 'top' : 'below'))
                      }
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/15 bg-[#101522] px-2 py-1 text-[11px] text-slate-200 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 hover:text-white transition-colors cursor-pointer"
                    >
                      <Subtitles className="h-3 w-3" />
                      <span>{subtitlePosition === 'below' ? t.editor.posBelow : t.editor.posTop}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Interactive Timeline & Global Timing Controls */}
              <div className="flex flex-col justify-between space-y-4 lg:col-span-7 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                    <span className="text-slate-900 dark:text-slate-100 font-medium">
                      {formatTimecode(currentTime)}
                    </span>
                    <span className="text-slate-500">/</span>
                    <span>{formatTimecode(effectiveDuration)}</span>
                    <span className="text-slate-500">·</span>
                    <span>
                      {segments.length} {t.common.segments}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                      <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
                      <span>
                        {t.editor.fit} ({fitStats.fit})
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                      <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" />
                      <span>
                        {t.editor.tight} ({fitStats.tight})
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
                      <span className="h-2.5 w-2.5 rounded-xs bg-rose-500" />
                      <span>
                        {t.editor.overflow} ({fitStats.overflow})
                      </span>
                    </span>
                  </div>
                </div>

                {/* Clickable Mastering Timeline Track */}
                <div>
                  <div
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                      seekTo(pct * effectiveDuration);
                    }}
                    role="slider"
                    aria-label="ვიდეოს დროითი ზოლი"
                    aria-valuemin={0}
                    aria-valuemax={Math.round(effectiveDuration)}
                    aria-valuenow={Math.round(currentTime)}
                    tabIndex={0}
                    className="studio-inset relative h-16 w-full cursor-pointer overflow-hidden rounded-xl"
                  >
                    {segments.map((seg) => {
                      const info = fitStats.map.get(seg.id);
                      const leftPct = (seg.start / effectiveDuration) * 100;
                      const widthPct = Math.max(
                        0.65,
                        ((seg.end - seg.start) / effectiveDuration) * 100,
                      );
                      const isActive = activeSegment?.id === seg.id || selectedId === seg.id;

                      const colorClass =
                        info?.status === 'overflow'
                          ? 'bg-rose-500/80 hover:bg-rose-400'
                          : info?.status === 'tight'
                            ? 'bg-amber-500/80 hover:bg-amber-400'
                            : 'bg-emerald-500/75 hover:bg-emerald-400';

                      const segChannel = speakerChannels.find(
                        (c) => c.id === (seg.channelId || speakerChannels[0]?.id),
                      );

                      return (
                        <button
                          key={seg.id}
                          type="button"
                          title={`#${seg.id} · ${segChannel?.name || 'დიქტორი 1'} (${formatTimecode(seg.start)}–${formatTimecode(seg.end)}) · ${info?.ratio ?? 1}× · ${seg.text}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedId(seg.id);
                            seekTo(seg.start, true);
                          }}
                          style={{
                            left: `${leftPct}%`,
                            width: `${widthPct}%`,
                            borderBottom: segChannel ? `3px solid ${segChannel.color}` : undefined,
                          }}
                          className={`absolute top-2.5 bottom-2.5 rounded-xs transition-opacity cursor-pointer ${colorClass} ${
                            isActive ? 'ring-2 ring-white z-10 opacity-100' : 'opacity-80'
                          }`}
                        />
                      );
                    })}

                    <div
                      className="pointer-events-none absolute top-0 bottom-0 z-20 w-0.5 bg-[#f4d794] shadow-[0_0_10px_rgba(232,196,116,0.9)]"
                      style={{
                        left: `${Math.min(100, (currentTime / effectiveDuration) * 100)}%`,
                      }}
                    />
                  </div>

                  <div className="mt-1.5 flex justify-between font-mono text-[11px] text-slate-500 tabular-nums">
                    <span>00:00</span>
                    <span>{formatTimecode(effectiveDuration * 0.25)}</span>
                    <span>{formatTimecode(effectiveDuration * 0.5)}</span>
                    <span>{formatTimecode(effectiveDuration * 0.75)}</span>
                    <span>{formatTimecode(effectiveDuration)}</span>
                  </div>
                </div>

                {/* Pro Global Time-Shift Strip */}
                <div className="studio-inset flex flex-wrap items-center justify-between gap-3 rounded-xl px-3.5 py-2.5">
                  <span className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
                    <Clock className="h-3.5 w-3.5 text-slate-900 dark:text-slate-100 shrink-0" />
                    <span>{t.editor.shiftAllLabel}</span>
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs tabular-nums">
                    {[-0.25, -0.1, 0.1, 0.25].map((delta) => (
                      <button
                        key={delta}
                        type="button"
                        onClick={() => shiftAllSegments(delta)}
                        className="rounded-md border border-slate-900/12 dark:border-white/10 bg-slate-100 dark:bg-[#101522] px-2.5 py-1 text-slate-800 dark:text-slate-200 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 hover:text-zinc-900 dark:hover:text-[#f0ce82] transition-colors cursor-pointer"
                      >
                        {delta > 0
                          ? `+${delta.toFixed(2)}${secUnit}`
                          : `${delta.toFixed(2)}${secUnit}`}
                      </button>
                    ))}
                  </div>
                </div>

                {fitStats.digits > 0 && (
                  <p className="inline-flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.08] px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-amber-400" />
                    <span>
                      {fitStats.digits} {t.editor.digitsWarning}
                    </span>
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* AI Isochronous Duration-Fitting + External Copy/Import Bar */}
          {segments.length > 0 && (
            <div className="border-b border-slate-900/10 dark:border-white/[0.06] bg-slate-50/70 dark:bg-[#080c15] px-4 py-3.5 sm:px-6">
              <DurationFitPanel
                segments={segments}
                speakerChannels={speakerChannels}
                targetLang={targetLang}
                uiLang={uiLang}
                minGap={minGap}
                geminiConfigured={Boolean(health?.geminiConfigured)}
                elevenLabs={elevenLabs}
                measureMode={measureMode}
                onChangeMeasureMode={setMeasureMode}
                measuredMap={measuredMap}
                onUpdateMeasuredMap={setMeasuredMap}
                undoCount={undoMap.size}
                onUndoAll={handleUndoAll}
                onApplyFitResults={handleApplyFitResults}
                onApplyExternalImport={handleApplyExternalImport}
                onNotify={onNotify}
              />
            </div>
          )}

          {/* Search & Status Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-900/10 dark:border-white/[0.06] bg-slate-100/80 dark:bg-[#090d16] px-4 py-3 sm:px-6">
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.editor.searchPlaceholder}
                  className="studio-inset w-full rounded-lg py-1.5 pl-8 pr-3 text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
                />
              </div>

              {/* Status Segmented Filter */}
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: 'all', label: `${t.common.all} (${segments.length})` },
                    { id: 'overflow', label: `${t.editor.overflow} (${fitStats.overflow})` },
                    { id: 'tight', label: `${t.editor.tight} (${fitStats.tight})` },
                    {
                      id: 'under',
                      label: `${uiLang === 'en' ? 'Short <75%' : uiLang === 'ru' ? 'Короткие <75%' : 'მოკლე (<75%)'} (${fitStats.under})`,
                    },
                    { id: 'digits', label: `${t.editor.digits} (${fitStats.digits})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      statusFilter === tab.id
                        ? 'border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 text-slate-900 dark:text-slate-100'
                        : 'border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#080b12] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {speakerChannels.length >= 2 && (
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => assignAllToChannel(speakerChannels[0].id)}
                    className="rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#080b12] px-2 py-1 text-[11px] text-slate-700 dark:text-slate-300 hover:border-[#b8862d]/40 dark:hover:border-[#d4a853]/35 hover:text-zinc-900 dark:hover:text-[#f4d794] cursor-pointer"
                  >
                    {t.editor.allToCh1}
                  </button>
                  <button
                    type="button"
                    onClick={assignAlternateDialogue}
                    className="rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#080b12] px-2 py-1 text-[11px] text-slate-700 dark:text-slate-300 hover:border-[#b8862d]/40 dark:hover:border-[#d4a853]/35 hover:text-zinc-900 dark:hover:text-[#f4d794] cursor-pointer"
                  >
                    {t.editor.dialogueAlt}
                  </button>
                </div>
              )}
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {t.common.shown} {filteredSegments.length} / {segments.length}
              </span>
            </div>
          </div>

          {/* Segment Rows */}
          <div className="max-h-[540px] divide-y divide-slate-900/[0.07] dark:divide-white/[0.06] overflow-y-auto">
            {filteredSegments.length === 0 ? (
              <div className="px-6 py-10 text-center space-y-3">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {segments.length === 0
                    ? 'სეგმენტები ცარიელია — მთლიანი პირადი ხმის ბილიკი შეგიძლიათ პირდაპირ ქვემოთ (ნაბიჯი 03) დაადოთ, ან დაამატოთ ცალკეული ფრაზები მიკროფონით ჩასაწერად.'
                    : t.editor.emptyFiltered}
                </p>
                {segments.length === 0 && (
                  <button
                    type="button"
                    onClick={addSegment}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 px-3.5 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100 hover:bg-[#d4a853]/20 transition-colors cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>ახალი ფრაზის დამატება</span>
                  </button>
                )}
              </div>
            ) : (
              filteredSegments.map((seg) => {
                const info = fitStats.map.get(seg.id) || getSegmentFitInfo(seg);
                const isCurrent = activeSegment?.id === seg.id || selectedId === seg.id;
                const rtlOriginal = isRtlText(seg.original);
                const personalRec = segmentRecordings?.[seg.id];

                const shortLabel =
                  uiLang === 'en' ? 'Short' : uiLang === 'ru' ? 'Коротко' : 'მოკლე';
                const statusText =
                  info.status === 'overflow'
                    ? `${info.ratio}× · ${t.editor.overflow}`
                    : info.status === 'tight'
                      ? `${info.ratio}× · ${t.editor.tight}`
                      : info.status === 'under'
                        ? `${info.ratio}× · ${shortLabel}`
                        : `${info.ratio}× · ${t.editor.fit}`;

                const statusColor =
                  info.status === 'overflow'
                    ? 'text-rose-600 dark:text-rose-400'
                    : info.status === 'tight'
                      ? 'text-amber-600 dark:text-amber-400'
                      : info.status === 'under'
                        ? 'text-sky-600 dark:text-sky-400'
                        : 'text-emerald-700 dark:text-emerald-400';

                const undoInfo = undoMap.get(seg.id);
                const hasRealMeasure = measuredMap.has(seg.id);

                return (
                  <div
                    key={seg.id}
                    onClick={() => setSelectedId(seg.id)}
                    className={`px-4 py-4 transition-colors sm:px-6 ${
                      isCurrent
                        ? 'bg-[#d4a853]/12'
                        : 'hover:bg-slate-900/[0.025] dark:hover:bg-white/[0.02]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            seekTo(seg.start, true);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#080b12] px-2.5 py-1 font-mono text-xs font-medium text-slate-900 dark:text-slate-100 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 transition-colors cursor-pointer"
                          title="ვიდეოს გადახვევა ამ ფრაზაზე"
                        >
                          <Play className="h-3 w-3 fill-current" />
                          <span>#{seg.id}</span>
                        </button>

                        <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs tabular-nums">
                          <input
                            type="number"
                            step="0.05"
                            min="0"
                            value={seg.start}
                            aria-label={`სეგმენტი ${seg.id} დაწყება`}
                            onChange={(e) =>
                              updateSegment(seg.id, {
                                start: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="studio-inset w-[4.5rem] sm:w-20 rounded-md px-2 py-1 text-slate-800 dark:text-slate-200 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
                          />
                          <span className="text-slate-600">–</span>
                          <input
                            type="number"
                            step="0.05"
                            min="0.1"
                            value={seg.end}
                            aria-label={`სეგმენტი ${seg.id} დასრულება`}
                            onChange={(e) =>
                              updateSegment(seg.id, {
                                end: Math.max(
                                  seg.start + 0.1,
                                  Number(e.target.value) || seg.start + 0.5,
                                ),
                              })
                            }
                            className="studio-inset w-[4.5rem] sm:w-20 rounded-md px-2 py-1 text-slate-800 dark:text-slate-200 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
                          />
                          <span className="text-slate-500">წმ</span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                          <span>{info.syllables} მარცვალი</span>
                          <span aria-hidden="true">·</span>
                          <span title={hasRealMeasure ? 'TTS რეალური გაზომვა' : 'სწრაფი გათვლა'}>
                            {hasRealMeasure ? '' : '~'}
                            {info.estSec.toFixed(2)}
                            {secUnit} / {info.slotSec.toFixed(2)}
                            {secUnit}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className={`font-medium ${statusColor}`}>{statusText}</span>
                          {personalRec && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                პირადი ხმა {personalRec.durationSec.toFixed(1)}{secUnit}
                              </span>
                            </>
                          )}
                          {undoInfo && (
                            <span className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-700 dark:text-emerald-300">
                              AI: {undoInfo.beforeSec.toFixed(2)}→{undoInfo.afterSec.toFixed(2)}
                              {secUnit}
                            </span>
                          )}
                        </div>

                        {speakerChannels.length > 0 && (
                          <div className="inline-flex min-w-0 max-w-full items-center gap-1.5">
                            <span
                              className="h-2 w-2 rounded-full shrink-0"
                              style={{
                                backgroundColor:
                                  speakerChannels.find(
                                    (c) => c.id === (seg.channelId || speakerChannels[0].id),
                                  )?.color || '#d4a853',
                              }}
                            />
                            <select
                              value={seg.channelId || speakerChannels[0].id}
                              aria-label={`სეგმენტი ${seg.id} დიქტორის არხი`}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) =>
                                updateSegment(seg.id, { channelId: e.target.value })
                              }
                              className="studio-inset min-w-0 max-w-full rounded-md px-2 py-1 text-[11px] text-slate-800 dark:text-slate-200 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
                            >
                              {speakerChannels.map((ch) => (
                                <option key={ch.id} value={ch.id}>
                                  {ch.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1">
                        {/* Per-line instant TTS preview & regenerate */}
                        <button
                          type="button"
                          disabled={previewLoadingId === seg.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handlePreviewSegmentTts(seg, false);
                          }}
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                            previewPlayingId === seg.id
                              ? 'border-[#d4a853] bg-[#d4a853]/25 text-[#855c12] dark:text-[#f4d794]'
                              : 'border-[#d4a853]/35 bg-[#d4a853]/10 text-[#855c12] dark:text-[#e8c474] hover:bg-[#d4a853]/20'
                          }`}
                          title="ამ ფრაზის ხმის მყისიერი მოსმენა (გლოსარით)"
                        >
                          {previewLoadingId === seg.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : previewPlayingId === seg.id ? (
                            <Square className="h-3 w-3 fill-current" />
                          ) : (
                            <Volume2 className="h-3 w-3" />
                          )}
                          <span>
                            {previewPlayingId === seg.id
                              ? 'სტოპ'
                              : personalRec
                                ? 'ჩანაწერი'
                                : 'მოსმენა'}
                            {personalRec
                              ? ` · ${personalRec.durationSec.toFixed(1)}${secUnit}`
                              : previewDurations.has(seg.id)
                                ? ` · ${previewDurations.get(seg.id)!.toFixed(1)}${secUnit}`
                                : ''}
                          </span>
                        </button>
                        {previewDurations.has(seg.id) && !personalRec && (
                          <button
                            type="button"
                            disabled={previewLoadingId === seg.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handlePreviewSegmentTts(seg, true);
                            }}
                            className="inline-flex items-center rounded-md border border-slate-900/10 dark:border-white/[0.09] px-1.5 py-1 text-xs text-slate-600 dark:text-slate-400 hover:text-[#d4a853] cursor-pointer"
                            title="ხელახალი გენერაცია (ქეშის გარეშე)"
                          >
                            <RefreshCw className="h-3 w-3" />
                          </button>
                        )}
                        {onRecordSegment && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onRecordSegment(seg);
                            }}
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium transition-colors cursor-pointer ${
                              personalRec
                                ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                                : 'border-slate-900/10 dark:border-white/[0.09] text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-500/40'
                            }`}
                            title={
                              personalRec
                                ? 'პირადი ჩანაწერის ხელახლა ჩაწერა ან შეცვლა'
                                : 'მიკროფონით ჩაწერა ამ ფრაზისთვის'
                            }
                          >
                            <Mic className="h-3 w-3" />
                            {personalRec && <span>გადაწერა</span>}
                          </button>
                        )}
                        {personalRec && onDeleteSegmentRecording && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onDeleteSegmentRecording(seg.id);
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-900/10 dark:border-white/[0.09] px-1.5 py-1 text-xs text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-500/40 cursor-pointer"
                            title="პირადი ჩანაწერის წაშლა და TTS-ზე დაბრუნება"
                          >
                            <RotateCcw className="h-3 w-3" />
                          </button>
                        )}
                        {health?.geminiConfigured && (
                          <button
                            type="button"
                            disabled={fittingSegId !== null}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleFitSingleSegment(seg.id);
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 px-2 py-1 text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-[#d4a853]/12 transition-colors cursor-pointer disabled:opacity-45"
                            title={
                              uiLang === 'en'
                                ? 'AI fit this phrase duration (keep exact meaning)'
                                : uiLang === 'ru'
                                  ? 'AI-подгонка длительности этой фразы'
                                  : 'AI-ით ხანგრძლივობის მორგება (აზრის უცვლელად)'
                            }
                          >
                            {fittingSegId === seg.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Sparkles className="h-3 w-3" />
                            )}
                            <span>{uiLang === 'en' ? 'AI Fit' : uiLang === 'ru' ? 'AI' : 'AI მორგება'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleCopySinglePrompt(seg.id);
                          }}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-600 dark:text-slate-400 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.06] hover:text-zinc-900 dark:hover:text-[#f4d794] transition-colors cursor-pointer"
                          title={
                            uiLang === 'en'
                              ? 'Copy external AI prompt for this phrase'
                              : uiLang === 'ru'
                                ? 'Копировать промпт для этой фразы'
                                : 'ამ ფრაზის კორექციის პრომპტის კოპირება'
                          }
                        >
                          {copiedSegId === seg.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <ClipboardCopy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        {undoInfo && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleUndoSingle(seg.id);
                            }}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 transition-colors cursor-pointer"
                            title={uiLang === 'en' ? 'Undo AI edit' : uiLang === 'ru' ? 'Отменить правку' : 'წინა ტექსტის დაბრუნება'}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            splitSegment(seg.id);
                          }}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-600 dark:text-slate-400 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.06] hover:text-slate-950 dark:hover:text-slate-100 transition-colors cursor-pointer"
                          title={t.editor.splitTitle}
                        >
                          <Scissors className="h-3.5 w-3.5" />
                          <span>{t.editor.splitTitle}</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteSegment(seg.id);
                          }}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-600 dark:text-slate-400 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.06] hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                          title={t.editor.deleteTitle}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>{t.common.delete}</span>
                        </button>
                      </div>
                    </div>

                    {seg.original && (
                      <p
                        dir={rtlOriginal ? 'rtl' : 'ltr'}
                        className="mt-2 text-xs text-slate-600 dark:text-slate-400 leading-relaxed"
                      >
                        {seg.original}
                      </p>
                    )}

                    <div className="mt-2.5 grid grid-cols-1 gap-3 md:grid-cols-2">
                      <div className="min-w-0">
                        <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">
                          {t.editor.translatedLabel} (text)
                        </label>
                        <input
                          type="text"
                          value={seg.text}
                          onChange={(e) => updateSegment(seg.id, { text: e.target.value })}
                          className="studio-inset w-full min-w-0 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-slate-600 dark:text-slate-400">
                            {t.editor.ttsLabel} (tts_text)
                          </span>
                          {info.hasDigits && (
                            <span className="text-amber-600 dark:text-amber-400">
                              {t.editor.digits}
                            </span>
                          )}
                        </div>
                        <input
                          type="text"
                          value={seg.tts_text}
                          onChange={(e) => updateSegment(seg.id, { tts_text: e.target.value })}
                          className={`w-full rounded-lg border bg-white dark:bg-[#080b12] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none ${
                            info.hasDigits
                              ? 'border-amber-500/45 focus:border-amber-400'
                              : 'border-slate-900/10 dark:border-white/[0.08] focus:border-[#b8862d]/40 dark:border-[#d4a853]/35'
                          }`}
                        />
                        {glossaryRules && glossaryRules.some((r) => r.enabled) && (() => {
                          const gRes = applyGlossaryToText(seg.tts_text || seg.text, glossaryRules);
                          if (gRes.matchedCount === 0) return null;
                          return (
                            <p className="mt-1 text-[11px] text-[#855c12] dark:text-[#e8c474] truncate" title={gRes.text}>
                              გლოსარი ({gRes.matchedCount}): {gRes.text}
                            </p>
                          );
                        })()}
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                          <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                            <span>ტონი:</span>
                            <select
                              value={seg.emotion || 'neutral'}
                              onChange={(e) =>
                                updateSegment(seg.id, {
                                  emotion: e.target.value as SegmentEmotion,
                                })
                              }
                              className="rounded-md border border-slate-900/10 dark:border-white/[0.1] bg-white dark:bg-[#080b12] px-1.5 py-0.5 text-[11px] text-slate-800 dark:text-slate-200 focus:border-[#d4a853] focus:outline-none"
                            >
                              {EMOTION_SPECS.map((emo) => (
                                <option key={emo.id} value={emo.id}>
                                  {emo.labelKa}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                            <span>პაუზა:</span>
                            <input
                              type="number"
                              min={0}
                              max={3000}
                              step={50}
                              value={seg.pauseAfterMs ?? 0}
                              onChange={(e) =>
                                updateSegment(seg.id, {
                                  pauseAfterMs: Math.max(
                                    0,
                                    Math.min(3000, Math.round(Number(e.target.value) || 0)),
                                  ),
                                })
                              }
                              className="w-16 rounded-md border border-slate-900/10 dark:border-white/[0.1] bg-white dark:bg-[#080b12] px-1.5 py-0.5 font-mono text-[11px] text-slate-800 dark:text-slate-200 focus:border-[#d4a853] focus:outline-none"
                            />
                            <span className="opacity-70">ms</span>
                          </label>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
    </section>
  );
}
