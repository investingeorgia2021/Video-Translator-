import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Film,
  Headphones,
  Image as ImageIcon,
  Layers,
  Loader2,
  Mic,
  Mic2,
  Music,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ElevenLabsState } from '../hooks/useElevenLabs';
import { useCustomVoices } from '../hooks/useCustomVoices';
import { getTargetLangDisplayName, getUiText } from '../i18n/translations';
import {
  DEFAULT_SPEAKER_CHANNELS,
  MAX_SPEAKER_CHANNELS,
  VOICE_PROFILES,
  createDefaultElevenLabsSettings,
  getTargetLanguageSpec,
  getVoiceForProfileAndLanguage,
  getVoiceProfileSpec,
  isGttsSupported,
  type DurationFitMeasureMode,
  type HealthResponse,
  type JobStatusResponse,
  type MasteringPresetId,
  type MixMode,
  type Segment,
  type SpeakerChannel,
  type TargetLanguageCode,
  type TtsEngine,
  type UiLanguageCode,
  type VoiceProfileId,
  type VoiceSourceMode,
  type WatermarkPosition,
} from '../shared/dubsync';
import { safeFetchAudioBlob, type ClientUploadState } from '../utils/safeFetch';
import { ElevenLabsChannelPanel } from './ElevenLabsChannelPanel';

export interface TtsMixSettings {
  ttsEngine: TtsEngine;
  voice: string;
  rate: number;
  pitch: number;
  mixMode: MixMode;
  musicVolume: number;
  vocalSuppression: number;
  maxAtempo: number;
  minGap: number;
  aiFitDuration: boolean;
  aiFitMeasureMode: DurationFitMeasureMode;
  strictSync: boolean;
  embedSubtitles: boolean;
  masteringPreset: MasteringPresetId;
  voiceSourceMode: VoiceSourceMode;
  personalVoiceOffsetSec: number;
  personalVoiceVolume: number;
  personalVoiceDenoise: boolean;
  personalVoiceNormalize: boolean;
  watermarkPosition?: WatermarkPosition;
  watermarkOpacity?: number;
  watermarkScale?: number;
}

interface StepTtsMixCardProps {
  health: HealthResponse | null;
  job: JobStatusResponse;
  segments: Segment[];
  settings: TtsMixSettings;
  speakerChannels: SpeakerChannel[];
  elevenLabs: ElevenLabsState;
  isOpen: boolean;
  onToggleOpen: () => void;
  onChangeSettings: (patch: Partial<TtsMixSettings>) => void;
  onChangeSpeakerChannels: (next: SpeakerChannel[]) => void;
  onUploadBgAudio: (file: File) => Promise<void>;
  bgUploadState?: ClientUploadState;
  onCancelBgUpload?: () => void;
  onRetryBgUpload?: () => void;
  onUploadPersonalVoice: (file: File | Blob, name?: string) => Promise<void>;
  onDeletePersonalVoice: () => Promise<void>;
  onOpenFullTrackRecorder: () => void;
  onOpenBrandKits?: () => void;
  onUploadBrandingAsset?: (kind: 'watermark' | 'intro' | 'outro', file: File) => Promise<void>;
  onDeleteBrandingAsset?: (kind: 'watermark' | 'intro' | 'outro') => Promise<void>;
  onStartRender: () => Promise<void>;
  isRendering: boolean;
  targetLang: TargetLanguageCode;
  uiLang: UiLanguageCode;
}

const GEMINI_VOICES = [
  { id: 'Charon', label: 'Charon — მამაკაცი (ღრმა)' },
  { id: 'Orus', label: 'Orus — მამაკაცი (თავდაჯერებული)' },
  { id: 'Kore', label: 'Kore — ქალი (თბილი)' },
  { id: 'Aoede', label: 'Aoede — ქალი (ნათელი)' },
];

interface MasteringPreset {
  id: string;
  label: string;
  desc: string;
  patch: Partial<TtsMixSettings>;
}

const MASTERING_PRESETS: MasteringPreset[] = [
  {
    id: 'youtube_doc',
    label: 'დოკუმენტური / YouTube',
    desc: 'გიორგი · ბალანსირებული მუსიკა',
    patch: {
      ttsEngine: 'edge',
      voice: 'ka-GE-GiorgiNeural',
      rate: 0,
      pitch: 0,
      mixMode: 'keep_music_free',
      musicVolume: 0.5,
      vocalSuppression: 0.03,
      maxAtempo: 1.45,
      strictSync: true,
    },
  },
  {
    id: 'reels_dynamic',
    label: 'Reels / TikTok დინამიური',
    desc: 'სწრაფი რიტმი +6% · მკაფიო ფონი',
    patch: {
      ttsEngine: 'edge',
      voice: 'ka-GE-GiorgiNeural',
      rate: 6,
      pitch: 0,
      mixMode: 'keep_music_free',
      musicVolume: 0.65,
      vocalSuppression: 0.04,
      maxAtempo: 1.55,
      strictSync: true,
    },
  },
  {
    id: 'warm_story',
    label: 'თბილი თხრობა / პოდკასტი',
    desc: 'ეკა · რბილი მუსიკალური ფონი',
    patch: {
      ttsEngine: 'edge',
      voice: 'ka-GE-EkaNeural',
      rate: -2,
      pitch: 0,
      mixMode: 'keep_music_free',
      musicVolume: 0.35,
      vocalSuppression: 0.03,
      maxAtempo: 1.35,
      strictSync: true,
    },
  },
  {
    id: 'pure_voice',
    label: 'სუფთა დიქტორი (100% ხმა)',
    desc: 'ორიგინალი აუდიოს სრული მოხსნა',
    patch: {
      ttsEngine: 'edge',
      voice: 'ka-GE-GiorgiNeural',
      rate: 0,
      pitch: 0,
      mixMode: 'pure_georgian',
      maxAtempo: 1.45,
      strictSync: true,
    },
  },
];

export function StepTtsMixCard({
  health,
  job,
  segments,
  settings,
  speakerChannels,
  elevenLabs,
  isOpen,
  onToggleOpen,
  onChangeSettings,
  onChangeSpeakerChannels,
  onUploadBgAudio,
  bgUploadState,
  onCancelBgUpload,
  onRetryBgUpload,
  onUploadPersonalVoice,
  onDeletePersonalVoice,
  onOpenFullTrackRecorder,
  onOpenBrandKits,
  onUploadBrandingAsset,
  onDeleteBrandingAsset,
  onStartRender,
  isRendering,
  targetLang,
  uiLang,
}: StepTtsMixCardProps) {
  const t = getUiText(uiLang);
  const { voices: customVoices } = useCustomVoices();
  const gttsSupported = isGttsSupported(targetLang);
  const [previewLoading, setPreviewLoading] = useState(false);

  useEffect(() => {
    if (!gttsSupported && settings.ttsEngine === 'gtts') {
      onChangeSettings({ ...settings, ttsEngine: 'edge' });
    }
    if (!gttsSupported && speakerChannels.some((c) => c.ttsEngine === 'gtts')) {
      onChangeSpeakerChannels(
        speakerChannels.map((c) => (c.ttsEngine === 'gtts' ? { ...c, ttsEngine: 'edge' } : c)),
      );
    }
  }, [gttsSupported]);
  const [previewChannelId, setPreviewChannelId] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [bgUploading, setBgUploading] = useState(false);
  const [personalUploading, setPersonalUploading] = useState(false);
  const [personalDeleting, setPersonalDeleting] = useState(false);
  const [personalTrackRev, setPersonalTrackRev] = useState(0);
  const [activePreset, setActivePreset] = useState<string | null>('youtube_doc');
  const [selectedChannelId, setSelectedChannelId] = useState<string>(
    speakerChannels[0]?.id || 'ch1',
  );
  const bgInputRef = useRef<HTMLInputElement>(null);
  const personalInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (job.hasPersonalVoice) {
      setPersonalTrackRev((r) => r + 1);
    }
  }, [job.hasPersonalVoice, job.personalVoiceName, job.personalVoiceDuration]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const targetLangSpec = getTargetLanguageSpec(targetLang);
  const edgeVoices = [
    { id: targetLangSpec.maleEdgeVoice, label: `${targetLangSpec.maleVoiceLabel} (${t.common.free})` },
    { id: targetLangSpec.femaleEdgeVoice, label: `${targetLangSpec.femaleVoiceLabel} (${t.common.free})` },
  ];

  const selectedChannel =
    speakerChannels.find((c) => c.id === selectedChannelId) || speakerChannels[0];

  // Live 10-Second Mix Audition State (Voice + Ducked Background + Mastering)
  const [mixPreviewStartSec, setMixPreviewStartSec] = useState<number>(0);
  const [mixPreviewLoading, setMixPreviewLoading] = useState(false);
  const [mixPreviewUrl, setMixPreviewUrl] = useState<string | null>(null);
  const [mixPreviewError, setMixPreviewError] = useState<string | null>(null);
  const mixPreviewUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (mixPreviewUrlRef.current) {
        URL.revokeObjectURL(mixPreviewUrlRef.current);
        mixPreviewUrlRef.current = null;
      }
    };
  }, []);

  const handleRunMixPreview = async () => {
    if (mixPreviewLoading) return;
    if (isPersonalTrackMode && !job.hasPersonalVoice) {
      setMixPreviewError('ჯერ ჩაწერეთ ან ატვირთეთ თქვენი პირადი ხმის ბილიკი.');
      return;
    }
    setMixPreviewLoading(true);
    setMixPreviewError(null);
    try {
      const res = await fetch('/api/mix-preview', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...elevenLabs.getAuthHeaders(),
        },
        body: JSON.stringify({
          jobId: job.jobId,
          startSec: mixPreviewStartSec,
          durationSec: 10,
          voiceSourceMode: settings.voiceSourceMode || 'segments',
          mixMode: settings.mixMode,
          musicVolume: settings.musicVolume,
          vocalSuppression: settings.vocalSuppression,
          masteringPreset: settings.masteringPreset || 'broadcast_14',
          personalVoiceOffsetSec: settings.personalVoiceOffsetSec ?? 0,
          personalVoiceVolume: settings.personalVoiceVolume ?? 1.0,
          personalVoiceDenoise: Boolean(settings.personalVoiceDenoise),
          personalVoiceNormalize: Boolean(settings.personalVoiceNormalize),
          segments,
          speakerChannels,
          ttsEngine: selectedChannel?.ttsEngine || settings.ttsEngine,
          voice: selectedChannel?.voice || settings.voice,
          rate: selectedChannel?.rate ?? settings.rate,
          pitch: selectedChannel?.pitch ?? settings.pitch,
          voiceProfile: selectedChannel?.voiceProfile,
          customVoiceProfile: selectedChannel?.customVoiceProfile,
          targetLang,
          elevenLabs: selectedChannel?.elevenLabs,
        }),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errBody?.error || `HTTP ${res.status}`);
      }
      const blob = await res.blob();
      if (mixPreviewUrlRef.current) {
        URL.revokeObjectURL(mixPreviewUrlRef.current);
      }
      const nextUrl = URL.createObjectURL(blob);
      mixPreviewUrlRef.current = nextUrl;
      setMixPreviewUrl(nextUrl);
    } catch (err) {
      setMixPreviewError(
        err instanceof Error ? err.message : '10 წამიანი მიქსის მოსმენა ვერ მოხერხდა.',
      );
    } finally {
      setMixPreviewLoading(false);
    }
  };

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

  const updateChannel = (channelId: string, patch: Partial<SpeakerChannel>) => {
    const next = speakerChannels.map((c) => (c.id === channelId ? { ...c, ...patch } : c));
    onChangeSpeakerChannels(next);
    if (channelId === speakerChannels[0]?.id) {
      const ch1 = next[0];
      if (ch1) {
        onChangeSettings({
          ttsEngine: ch1.ttsEngine,
          voice: ch1.voice,
          rate: ch1.rate,
          pitch: ch1.pitch,
        });
      }
    }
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
    const next = [
      ...speakerChannels,
      {
        ...template,
        voice: getVoiceForProfileAndLanguage(template.voiceProfile, targetLang),
      },
    ];
    onChangeSpeakerChannels(next);
    setSelectedChannelId(template.id);
  };

  const removeSpeakerChannel = (channelId: string) => {
    if (speakerChannels.length <= 1) return;
    const next = speakerChannels.filter((c) => c.id !== channelId);
    onChangeSpeakerChannels(next);
    if (selectedChannelId === channelId) {
      setSelectedChannelId(next[0].id);
    }
  };

  const applyPreset = (preset: MasteringPreset) => {
    setActivePreset(preset.id);
    const mappedVoice =
      preset.patch.voice === 'ka-GE-EkaNeural'
        ? targetLangSpec.femaleEdgeVoice
        : targetLangSpec.maleEdgeVoice;
    const localizedPatch = { ...preset.patch, voice: mappedVoice };
    onChangeSettings(localizedPatch);
    if (speakerChannels[0]) {
      updateChannel(speakerChannels[0].id, {
        ...(localizedPatch.ttsEngine ? { ttsEngine: localizedPatch.ttsEngine } : {}),
        voice: mappedVoice,
        ...(typeof localizedPatch.rate === 'number' ? { rate: localizedPatch.rate } : {}),
        ...(typeof localizedPatch.pitch === 'number' ? { pitch: localizedPatch.pitch } : {}),
      });
    }
  };

  const handleManualChange = (patch: Partial<TtsMixSettings>) => {
    setActivePreset(null);
    onChangeSettings(patch);
    if (
      selectedChannel &&
      (patch.ttsEngine !== undefined ||
        patch.voice !== undefined ||
        patch.rate !== undefined ||
        patch.pitch !== undefined)
    ) {
      updateChannel(selectedChannel.id, {
        ...(patch.ttsEngine !== undefined ? { ttsEngine: patch.ttsEngine } : {}),
        ...(patch.voice !== undefined ? { voice: patch.voice } : {}),
        ...(patch.rate !== undefined ? { rate: patch.rate } : {}),
        ...(patch.pitch !== undefined ? { pitch: patch.pitch } : {}),
      });
    }
  };

  const handleEngineSwitch = (nextEngine: TtsEngine) => {
    if (nextEngine === 'gemini' && !health?.geminiConfigured) return;
    const activeVoice = selectedChannel?.voice || settings.voice;
    let nextVoice = activeVoice;
    if (nextEngine === 'edge' && !edgeVoices.some((v) => v.id === nextVoice)) {
      nextVoice = getVoiceForProfileAndLanguage(selectedChannel?.voiceProfile, targetLang);
    } else if (nextEngine === 'gemini' && !GEMINI_VOICES.some((v) => v.id === nextVoice)) {
      nextVoice = 'Charon';
    } else if (nextEngine === 'elevenlabs') {
      const existingMatch = elevenLabs.voices.find((v) => v.voiceId === nextVoice);
      const chosen = existingMatch || elevenLabs.voices[0];
      nextVoice = chosen?.voiceId || '';
      const nextElSettings = {
        ...(selectedChannel?.elevenLabs || createDefaultElevenLabsSettings(targetLang)),
        ...(chosen?.name ? { voiceName: chosen.name } : {}),
      };
      setActivePreset(null);
      if (selectedChannel) {
        updateChannel(selectedChannel.id, {
          ttsEngine: 'elevenlabs',
          voice: nextVoice,
          elevenLabs: nextElSettings,
        });
      } else {
        onChangeSettings({ ttsEngine: 'elevenlabs', voice: nextVoice });
      }
      return;
    }
    handleManualChange({ ttsEngine: nextEngine, voice: nextVoice });
  };

  const handleVoicePreview = async (channelOverride?: SpeakerChannel) => {
    const ch = channelOverride || selectedChannel;
    setPreviewLoading(true);
    setPreviewChannelId(ch?.id || null);
    setPreviewError(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }

    const matchingSeg = ch
      ? segments.find((s) => (s.channelId || 'ch1') === ch.id)
      : segments[0];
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
          ttsEngine: ch?.ttsEngine || settings.ttsEngine,
          voice: ch?.voice || settings.voice,
          rate: ch?.rate ?? settings.rate,
          pitch: ch?.pitch ?? settings.pitch,
          voiceProfile: ch?.voiceProfile,
          customVoiceProfile: ch?.customVoiceProfile,
          elevenLabs: ch?.elevenLabs,
          targetLang,
        }),
      });
      const url = URL.createObjectURL(blob);
      setPreviewUrl(url);
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'ხმის ტესტის შეცდომა.');
    } finally {
      setPreviewLoading(false);
      setPreviewChannelId(null);
    }
  };

  const handleBgFileSelect = async (file: File | undefined) => {
    if (!file) return;
    setBgUploading(true);
    try {
      await onUploadBgAudio(file);
    } finally {
      setBgUploading(false);
    }
  };

  const handlePersonalFileSelect = async (file: File | undefined) => {
    if (!file) return;
    setPersonalUploading(true);
    try {
      await onUploadPersonalVoice(file, file.name);
      setPersonalTrackRev((r) => r + 1);
    } finally {
      setPersonalUploading(false);
    }
  };

  const handlePersonalDelete = async () => {
    setPersonalDeleting(true);
    try {
      await onDeletePersonalVoice();
    } finally {
      setPersonalDeleting(false);
    }
  };

  const isPersonalTrackMode = settings.voiceSourceMode === 'personal_track';
  const recordedSegCount = Object.keys(job.segmentRecordings || {}).length;
  const secUnit = uiLang === 'en' ? 's' : uiLang === 'ru' ? 'с' : 'წმ';

  const suppressionLabel =
    settings.vocalSuppression <= 0.04
      ? t.mixer.suppressionStrong
      : settings.vocalSuppression <= 0.09
        ? t.mixer.suppressionMed
        : t.mixer.suppressionSoft;

  const ch1 = speakerChannels[0];
  const baseTtsShortName =
    settings.ttsEngine === 'elevenlabs'
      ? `ElevenLabs (${ch1?.elevenLabs?.voiceName || settings.voice || 'Voice'})`
      : settings.ttsEngine === 'gtts'
        ? `Google TTS (${targetLangSpec.code.toUpperCase()})`
        : settings.ttsEngine === 'gemini'
          ? `Gemini ${settings.voice}`
          : settings.voice === targetLangSpec.femaleEdgeVoice
            ? `Edge ${targetLangSpec.femaleVoiceLabel}`
            : `Edge ${targetLangSpec.maleVoiceLabel}`;

  const voiceShortName = isPersonalTrackMode
    ? job.hasPersonalVoice
      ? `პირადი ხმა (${job.personalVoiceDuration ? `${job.personalVoiceDuration.toFixed(1)}${secUnit}` : 'ბილიკი'})`
      : 'პირადი ხმა (ატვირთეთ ან ჩაწერეთ)'
    : recordedSegCount > 0
      ? `${baseTtsShortName} + ${recordedSegCount} ფრაზა (Mic)`
      : baseTtsShortName;

  const mixChainLabel =
    settings.mixMode === 'pure_georgian'
      ? `${t.mixer.mixPureDub} (${targetLangSpec.code.toUpperCase()})`
      : settings.mixMode === 'duck_original'
        ? `Auto-Ducking · ორიგინალი ${Math.round(settings.musicVolume * 100)}%`
        : settings.mixMode === 'custom_bg_or_ai'
          ? `Custom/AI + Ducking (${Math.round(settings.musicVolume * 100)}%)`
          : `FFmpeg + Ducking (${Math.round(settings.musicVolume * 100)}%)`;

  return (
    <section id="section-tts" className="studio-panel overflow-hidden rounded-2xl">
      {/* Collapsible Header */}
      <div
        className={`flex items-start justify-between gap-3 px-4 py-4 sm:px-6 sm:py-5 ${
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
            03
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-50 sm:text-lg">
              {t.mixer.title} · {getTargetLangDisplayName(targetLang, uiLang)}
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              {isOpen
                ? t.mixer.subtitle
                : `${voiceShortName} · ${mixChainLabel} · atempo ≤${settings.maxAtempo.toFixed(2)}×`}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={onToggleOpen}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-900/12 dark:border-white/[0.09] bg-white dark:bg-[#080b12] px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-slate-900/25 dark:hover:border-white/20 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer"
        >
          {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          <span>{isOpen ? t.common.collapse : t.common.expand}</span>
        </button>
      </div>

      {isOpen && (
        <>
          {/* Voice Source Switcher: Segments (TTS + Per-Phrase Mic) vs Full Personal Voice Track */}
          <div className="border-b border-slate-900/10 dark:border-white/[0.06] bg-slate-50/90 dark:bg-[#080c15] px-4 py-3.5 sm:px-6">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-800 dark:text-slate-200">
              <span className="inline-flex items-center gap-1.5">
                <Mic className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>გახმოვანების ხმის წყარო</span>
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {isPersonalTrackMode
                  ? job.hasPersonalVoice
                    ? `მიბმულია · ${(job.personalVoiceDuration || 0).toFixed(1)}${secUnit}`
                    : 'აუდიო ასარჩევია'
                  : `${segments.length} ფრაზა${recordedSegCount > 0 ? ` · ${recordedSegCount} პირადი ხმით` : ''}`}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => handleManualChange({ voiceSourceMode: 'segments' })}
                className={`rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                  !isPersonalTrackMode
                    ? 'border-[#b8862d]/45 dark:border-[#d4a853]/40 bg-[#d4a853]/12 text-slate-900 dark:text-slate-50'
                    : 'border-slate-900/10 dark:border-white/[0.07] bg-white dark:bg-[#0a0f1a] text-slate-700 dark:text-slate-300 hover:border-slate-900/20 dark:hover:border-white/15'
                }`}
              >
                <div className="text-xs font-semibold">
                  სეგმენტებით გახმოვანება (TTS + მიკროფონი)
                </div>
                <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                  თითოეულ ფრაზაზე TTS ან თქვენი ჩაწერილი ხმა (ნაბიჯი 02-დან)
                </div>
              </button>

              <button
                type="button"
                onClick={() =>
                  handleManualChange({
                    voiceSourceMode: 'personal_track',
                    mixMode:
                      settings.mixMode === 'keep_music_free' ? 'duck_original' : settings.mixMode,
                  })
                }
                className={`rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                  isPersonalTrackMode
                    ? 'border-emerald-500/45 bg-emerald-500/10 text-slate-900 dark:text-slate-50'
                    : 'border-slate-900/10 dark:border-white/[0.07] bg-white dark:bg-[#0a0f1a] text-slate-700 dark:text-slate-300 hover:border-slate-900/20 dark:hover:border-white/15'
                }`}
              >
                <div className="text-xs font-semibold">
                  მთლიანი პირადი ხმის ბილიკი
                </div>
                <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                  ჩაწერეთ ვიდეოს ყურებისას ან ატვირთეთ MP3/WAV/M4A · AI ხარჯი 0 ₾
                </div>
              </button>
            </div>
          </div>

          {/* One-Click Studio Mastering Presets Strip (TTS mode) */}
          {!isPersonalTrackMode && (
          <div className="border-b border-slate-900/10 dark:border-white/[0.06] bg-slate-100/80 dark:bg-[#090d16]/85 px-4 py-3.5 sm:px-6">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-900 dark:text-slate-100">
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span>სწრაფი მასტერინგ-პრესეტები (1 კლიკით)</span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {MASTERING_PRESETS.map((preset) => {
                const selected = activePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 text-slate-900 dark:text-slate-50'
                        : 'border-slate-900/10 dark:border-white/[0.07] bg-white dark:bg-[#080b12] text-slate-700 dark:text-slate-300 hover:border-slate-900/20 dark:hover:border-white/15 hover:bg-slate-50 dark:hover:bg-[#0d121d]'
                    }`}
                  >
                    <div className="text-xs font-semibold">{preset.label}</div>
                    <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">{preset.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>
          )}

          {/* Multi-Speaker Audio Channels & Studio Mixer Rack */}
          {!isPersonalTrackMode && (
          <div className="border-b border-slate-900/10 dark:border-white/[0.06] bg-slate-100/70 dark:bg-[#070a11] px-4 py-4 sm:px-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Mic2 className="h-4 w-4 text-slate-900 dark:text-slate-100 shrink-0" />
                <span>{t.mixer.channelsTitle}</span>
                <span className="font-mono text-slate-500 tabular-nums">
                  · {speakerChannels.length} / {MAX_SPEAKER_CHANNELS}
                </span>
              </div>
              {speakerChannels.length < MAX_SPEAKER_CHANNELS && (
                <button
                  type="button"
                  onClick={addSpeakerChannel}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 px-2.5 py-1 text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-[#d4a853]/12 transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t.mixer.addChannel}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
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
                        ? 'border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12'
                        : 'border-slate-900/10 dark:border-white/[0.07] bg-white dark:bg-[#080b12] hover:border-slate-900/20 dark:hover:border-white/15'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-center gap-2">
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

                    <select
                      value={
                        ch.customVoiceId ? `cv:${ch.customVoiceId}` : ch.voiceProfile || 'man'
                      }
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val.startsWith('cv:')) {
                          const cvId = val.slice(3);
                          const cv = customVoices.find((v) => v.id === cvId);
                          if (cv) {
                            if (cv.engine === 'elevenlabs' && cv.externalVoiceId) {
                              updateChannel(ch.id, {
                                ttsEngine: 'elevenlabs',
                                voice: cv.externalVoiceId,
                                customVoiceId: cv.id,
                                customVoiceProfile: undefined,
                                elevenLabs: {
                                  ...(ch.elevenLabs || createDefaultElevenLabsSettings(targetLang)),
                                  voiceName: cv.name,
                                },
                              });
                            } else {
                              updateChannel(ch.id, {
                                ttsEngine: 'edge',
                                voice: cv.baseVoice,
                                rate: cv.acousticProfile.rateOffsetPct,
                                pitch: cv.acousticProfile.pitchOffsetHz,
                                customVoiceId: cv.id,
                                customVoiceProfile: cv.acousticProfile,
                              });
                            }
                          }
                          return;
                        }
                        updateChannel(ch.id, {
                          customVoiceId: undefined,
                          customVoiceProfile: undefined,
                        });
                        handleSelectProfile(ch.id, val as VoiceProfileId);
                      }}
                      aria-label={`${ch.name} პერსონაჟის ხმა`}
                      className="mt-2 w-full min-w-0 max-w-full rounded-lg border border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#080b12] px-2 py-1.5 text-[11px] text-slate-800 dark:text-slate-200 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
                    >
                      <optgroup label="სტანდარტული ხმები">
                        {VOICE_PROFILES.map((prof) => (
                          <option key={prof.id} value={prof.id}>
                            {prof.label}
                          </option>
                        ))}
                      </optgroup>
                      {customVoices.some((v) => v.engine !== 'replicate_xtts') && (
                        <optgroup label="ჩემი ხმები">
                          {customVoices
                            .filter((v) => v.engine !== 'replicate_xtts')
                            .map((cv) => (
                              <option key={cv.id} value={`cv:${cv.id}`}>
                                ★ {cv.name} (
                                {cv.engine === 'elevenlabs' ? 'ElevenLabs' : 'ლოკალური'})
                              </option>
                            ))}
                        </optgroup>
                      )}
                    </select>

                    <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                      <span>{assignedCount} სეგმენტი</span>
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
                      aria-label={`${ch.name} ხმის დონე`}
                      className="studio-range mt-2 w-full cursor-pointer"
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
                          title="არხის დადუმება (Mute)"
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
                              ? 'border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 text-slate-900 dark:text-slate-100'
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
                        className="inline-flex items-center gap-1 rounded-md border border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#080b12] px-2 py-0.5 text-[11px] text-slate-700 dark:text-slate-300 hover:border-[#b8862d]/40 dark:hover:border-[#d4a853]/35 hover:text-zinc-900 dark:hover:text-[#f4d794] cursor-pointer disabled:opacity-45"
                      >
                        {previewLoading && previewChannelId === ch.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Play className="h-2.5 w-2.5 fill-current" />
                        )}
                        <span>{uiLang === 'en' ? 'Test' : uiLang === 'ru' ? 'Тест' : 'ტესტი'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          )}

          {/* Main Mastering Console Grid */}
          <div className="grid grid-cols-1 gap-8 p-4 sm:p-6 lg:grid-cols-12">
            {/* Left: Personal Voice Track OR Active Speaker Channel Voice & TTS Controls */}
            <div className="space-y-5 lg:col-span-6 min-w-0">
              {isPersonalTrackMode ? (
                <div className="space-y-4">
                  <div>
                    <h3 className="mb-1.5 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      <Mic className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                      <span>თქვენი პირადი ხმის ბილიკი</span>
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      ჩაწერეთ მიკროფონით ვიდეოს პარალელურად ან ატვირთეთ უკვე ჩაწერილი აუდიო ფაილი (MP3, WAV, M4A, WEBM, OGG).
                    </p>
                  </div>

                  <input
                    ref={personalInputRef}
                    type="file"
                    accept="audio/*,.mp3,.wav,.m4a,.webm,.ogg,.flac,.aac"
                    className="hidden"
                    onChange={(e) => {
                      void handlePersonalFileSelect(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={onOpenFullTrackRecorder}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/18 transition-colors cursor-pointer"
                    >
                      <Mic className="h-4 w-4 shrink-0" />
                      <span>ვიდეოსთან ერთად ჩაწერა</span>
                    </button>

                    <button
                      type="button"
                      disabled={personalUploading}
                      onClick={() => personalInputRef.current?.click()}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-900/12 dark:border-white/12 bg-white dark:bg-[#080b12] px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:border-[#b8862d]/45 dark:hover:border-[#d4a853]/40 transition-colors cursor-pointer disabled:opacity-55"
                    >
                      {personalUploading ? (
                        <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                      ) : (
                        <Upload className="h-4 w-4 shrink-0" />
                      )}
                      <span>{personalUploading ? 'იტვირთება...' : 'აუდიო ფაილის ატვირთვა'}</span>
                    </button>
                  </div>

                  {job.hasPersonalVoice ? (
                    <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/[0.06] p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          <span className="truncate">
                            {job.personalVoiceName || 'personal_voice'}
                          </span>
                          {job.personalVoiceDuration !== undefined && (
                            <span className="font-mono text-[11px] tabular-nums text-emerald-700/90 dark:text-emerald-300/80 shrink-0">
                              · {job.personalVoiceDuration.toFixed(1)}{secUnit}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={personalDeleting}
                          onClick={() => void handlePersonalDelete()}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 cursor-pointer disabled:opacity-50"
                        >
                          {personalDeleting ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Trash2 className="h-3 w-3" />
                          )}
                          <span>წაშლა</span>
                        </button>
                      </div>
                      <audio
                        key={personalTrackRev}
                        controls
                        src={`/api/file/${encodeURIComponent(job.jobId)}/personal_voice?v=${personalTrackRev}`}
                        className="h-9 w-full max-w-full"
                      />
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-slate-900/15 dark:border-white/15 bg-slate-50/70 dark:bg-[#080b12]/70 px-4 py-4 text-xs text-slate-600 dark:text-slate-400">
                      პირადი ხმის ბილიკი ჯერ არ არის მიბმული. რენდერისთვის ჩაწერეთ ხმა მიკროფონით ან ატვირთეთ აუდიო ფაილი ზემოთ ღილაკებით.
                    </div>
                  )}

                  {/* Offset & Volume */}
                  <div className="grid grid-cols-1 gap-4 border-t border-slate-900/10 dark:border-white/[0.07] pt-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="personal-voice-offset"
                        className="mb-1.5 flex justify-between text-xs"
                      >
                        <span className="text-slate-600 dark:text-slate-400">
                          დაწყების წანაცვლება (წმ)
                        </span>
                        <span className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                          +{(settings.personalVoiceOffsetSec || 0).toFixed(1)}{secUnit}
                        </span>
                      </label>
                      <input
                        id="personal-voice-offset"
                        type="number"
                        min={0}
                        max={Math.max(600, Math.ceil(job.duration || 600))}
                        step={0.1}
                        value={settings.personalVoiceOffsetSec ?? 0}
                        onChange={(e) =>
                          handleManualChange({
                            personalVoiceOffsetSec: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="studio-inset w-full rounded-xl px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:border-emerald-500/45 focus:outline-none"
                      />
                    </div>

                    <div>
                      <div className="mb-1.5 flex justify-between text-xs">
                        <span className="text-slate-600 dark:text-slate-400">
                          პირადი ხმის სიმძლავრე
                        </span>
                        <span className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                          {Math.round((settings.personalVoiceVolume ?? 1) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={1.5}
                        step={0.05}
                        value={settings.personalVoiceVolume ?? 1.0}
                        onChange={(e) =>
                          handleManualChange({ personalVoiceVolume: Number(e.target.value) })
                        }
                        className="studio-range w-full cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* Pre-render voice cleanup toggles */}
                  <div className="space-y-2.5 border-t border-slate-900/10 dark:border-white/[0.07] pt-4">
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      ხმის სტუდიური დამუშავება რენდერამდე
                    </div>
                    <label className="flex items-start gap-2.5 rounded-xl border border-slate-900/10 dark:border-white/[0.07] bg-white dark:bg-[#080b12] px-3.5 py-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(settings.personalVoiceDenoise)}
                        onChange={(e) =>
                          handleManualChange({ personalVoiceDenoise: e.target.checked })
                        }
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-600 text-emerald-500"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          ხმაურის შემცირება (Denoise)
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                          აშორებს ოთახის ფონურ გუგუნს, მიკროფონის შიშინსა და დაბალსიხშირიან ხმაურს
                        </div>
                      </div>
                    </label>

                    <label className="flex items-start gap-2.5 rounded-xl border border-slate-900/10 dark:border-white/[0.07] bg-white dark:bg-[#080b12] px-3.5 py-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(settings.personalVoiceNormalize)}
                        onChange={(e) =>
                          handleManualChange({ personalVoiceNormalize: e.target.checked })
                        }
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-600 text-emerald-500"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          ხმამაღლობის გათანაბრება (Loudnorm)
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                          ათანაბრებს ჩუმ და ხმამაღალ მონაკვეთებს მკაფიო სტუდიურ დონეზე (-16 LUFS)
                        </div>
                      </div>
                    </label>
                  </div>
                </div>
              ) : (
                <>
              <div>
                <h3 className="mb-3 flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Volume2 className="h-4 w-4 text-slate-900 dark:text-slate-100" />
                  <span>
                    {uiLang === 'en' ? 'Voice Engine' : uiLang === 'ru' ? 'Голосовой движок' : 'ხმის ძრავი'} — {selectedChannel?.name || 'Speaker 1'}
                  </span>
                </h3>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => handleEngineSwitch('edge')}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-all cursor-pointer ${
                      (selectedChannel?.ttsEngine || settings.ttsEngine) === 'edge'
                        ? 'border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 text-slate-900 dark:text-slate-50'
                        : 'border-slate-900/10 dark:border-white/[0.07] bg-white dark:bg-[#080b12] text-slate-700 dark:text-slate-300 hover:border-slate-900/20 dark:hover:border-white/15'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium">
                        Microsoft Edge Neural TTS — {t.common.free}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                        {uiLang === 'en'
                          ? `Natural neural voices (${targetLangSpec.labelEn}) · Automatic fallback`
                          : uiLang === 'ru'
                            ? `Естественные нейронные голоса (${targetLangSpec.nativeName}) · Авторезерв`
                            : `ბუნებრივი ნეირალური ხმები (${targetLangSpec.labelKa}) · ავტომატური სარეზერვო დაცვით`}
                      </div>
                    </div>
                    <span className="font-mono text-xs font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                      0 ₾
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={!gttsSupported}
                    title={
                      gttsSupported
                        ? undefined
                        : 'Google უფასო TTS ქართულ ენას არ უჭერს მხარს — გამოიყენეთ Edge Neural (0 ₾)'
                    }
                    onClick={() => handleEngineSwitch('gtts')}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-all ${
                      !gttsSupported
                        ? 'cursor-not-allowed opacity-55 border-slate-900/10 dark:border-white/[0.06] bg-slate-100/50 dark:bg-[#0b101b]/70 text-slate-500'
                        : (selectedChannel?.ttsEngine || settings.ttsEngine) === 'gtts'
                          ? 'cursor-pointer border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 text-slate-900 dark:text-slate-50'
                          : 'cursor-pointer border-slate-900/10 dark:border-white/[0.07] bg-white dark:bg-[#080b12] text-slate-700 dark:text-slate-300 hover:border-slate-900/20 dark:hover:border-white/15'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium">
                        Google Translate TTS — {t.common.free}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                        {gttsSupported
                          ? uiLang === 'en'
                            ? `Fast, reliable free synthesis (${targetLangSpec.labelEn})`
                            : uiLang === 'ru'
                              ? `Быстрый бесплатный синтез (${targetLangSpec.nativeName})`
                              : `სწრაფი და სტაბილური უფასო სინთეზი (${targetLangSpec.labelKa}) ავტომატური დაყოფით`
                          : uiLang === 'en'
                            ? 'Not supported for Georgian (HTTP 400) — use Edge Neural (0 ₾).'
                            : uiLang === 'ru'
                              ? 'Не поддерживает грузинский (HTTP 400) — используйте Edge Neural (0 ₾).'
                              : 'ქართულს არ უჭერს მხარს (HTTP 400) — გამოიყენეთ Edge Neural (0 ₾).'}
                      </div>
                    </div>
                    <span className={`font-mono text-xs font-medium shrink-0 ${gttsSupported ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}`}>
                      {gttsSupported ? '0 ₾' : 'N/A'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={!health?.geminiConfigured}
                    title={
                      health?.geminiConfigured
                        ? 'Gemini 3.8 Flash TTS'
                        : uiLang === 'en'
                          ? 'Requires server GEMINI_API_KEY — free Edge TTS works without a key'
                          : uiLang === 'ru'
                            ? 'Требуется GEMINI_API_KEY на сервере — бесплатный Edge TTS работает без ключа'
                            : 'საჭიროებს GEMINI_API_KEY-ს სერვერზე — უფასო Edge TTS სრულად მუშაობს გასაღების გარეშე'
                    }
                    onClick={() => handleEngineSwitch('gemini')}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-all ${
                      !health?.geminiConfigured
                        ? 'cursor-not-allowed border-slate-900/8 dark:border-white/[0.05] bg-slate-100/60 dark:bg-[#0b101b]/70 text-slate-500'
                        : (selectedChannel?.ttsEngine || settings.ttsEngine) === 'gemini'
                          ? 'cursor-pointer border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 text-slate-900 dark:text-slate-50'
                          : 'cursor-pointer border-slate-900/10 dark:border-white/[0.07] bg-white dark:bg-[#080b12] text-slate-700 dark:text-slate-300 hover:border-slate-900/20 dark:hover:border-white/15'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium">
                        Gemini 3.8 Flash TTS
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {health?.geminiConfigured
                          ? uiLang === 'en'
                            ? 'Charon, Orus, Kore, Aoede — expressive studio voices'
                            : uiLang === 'ru'
                              ? 'Charon, Orus, Kore, Aoede — выразительные студийные голоса'
                              : 'Charon, Orus, Kore, Aoede — ექსპრესიული სტუდიური ხმები'
                          : uiLang === 'en'
                            ? 'Disabled: server GEMINI_API_KEY is not configured'
                            : uiLang === 'ru'
                              ? 'Отключено: GEMINI_API_KEY не настроен на сервере'
                              : 'გამორთულია: სერვერზე GEMINI_API_KEY არ არის მითითებული'}
                      </div>
                    </div>
                    <span className="font-mono text-xs text-slate-500 shrink-0">API</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleEngineSwitch('elevenlabs')}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-all cursor-pointer ${
                      (selectedChannel?.ttsEngine || settings.ttsEngine) === 'elevenlabs'
                        ? 'border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 text-slate-900 dark:text-slate-50'
                        : 'border-slate-900/10 dark:border-white/[0.07] bg-white dark:bg-[#080b12] text-slate-700 dark:text-slate-300 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium">
                        ElevenLabs Studio TTS (Eleven v3 · Cloned Voices)
                      </div>
                      <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                        {elevenLabs.connected
                          ? uiLang === 'en'
                            ? `Connected · ${elevenLabs.voices.length} voices ready · Full parameter control`
                            : uiLang === 'ru'
                              ? `Подключено · ${elevenLabs.voices.length} голосов · Полный контроль параметров`
                              : `დაკავშირებულია · ${elevenLabs.voices.length} ხმა მზადაა · სრული პარამეტრებით`
                          : uiLang === 'en'
                            ? 'Enter your ElevenLabs API key locally · Cloned & library voices + quota'
                            : uiLang === 'ru'
                              ? 'Введите ваш ElevenLabs API ключ локально · Клоны, библиотека и квота'
                              : 'შეიყვანეთ თქვენი ElevenLabs API გასაღები · კლონირებული და ბიბლიოთეკის ხმები'}
                      </div>
                    </div>
                    <span
                      className={`font-mono text-xs font-medium shrink-0 ${
                        elevenLabs.connected
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {elevenLabs.connected ? '✓ LIVE' : 'API KEY'}
                    </span>
                  </button>
                </div>
              </div>

              {(selectedChannel?.ttsEngine || settings.ttsEngine) === 'edge' && (
                <div className="space-y-4 border-t border-slate-900/10 dark:border-white/[0.07] pt-4">
                  <div>
                    <label
                      htmlFor="edge-voice-select"
                      className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {uiLang === 'en' ? 'Speaker Voice' : uiLang === 'ru' ? 'Голос диктора' : 'დიქტორის ხმა'} · {targetLangSpec.nativeName} ({selectedChannel?.name})
                    </label>
                    <select
                      id="edge-voice-select"
                      value={selectedChannel?.voice || settings.voice}
                      onChange={(e) => handleManualChange({ voice: e.target.value })}
                      className="studio-inset w-full min-w-0 max-w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
                    >
                      {edgeVoices.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className="text-slate-600 dark:text-slate-400">
                          {uiLang === 'en' ? 'Speech Rate' : uiLang === 'ru' ? 'Темп речи' : 'მეტყველების ტემპი'}
                        </span>
                        <span className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                          {(selectedChannel?.rate ?? settings.rate) >= 0
                            ? `+${selectedChannel?.rate ?? settings.rate}%`
                            : `${selectedChannel?.rate ?? settings.rate}%`}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-20}
                        max={25}
                        step={1}
                        value={selectedChannel?.rate ?? settings.rate}
                        onChange={(e) => handleManualChange({ rate: Number(e.target.value) })}
                        className="studio-range w-full cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className="text-slate-600 dark:text-slate-400">
                          {uiLang === 'en' ? 'Pitch' : uiLang === 'ru' ? 'Тон (Pitch)' : 'ტონალობა (Pitch)'}
                        </span>
                        <span className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                          {(selectedChannel?.pitch ?? settings.pitch) >= 0
                            ? `+${selectedChannel?.pitch ?? settings.pitch} Hz`
                            : `${selectedChannel?.pitch ?? settings.pitch} Hz`}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-20}
                        max={20}
                        step={1}
                        value={selectedChannel?.pitch ?? settings.pitch}
                        onChange={(e) => handleManualChange({ pitch: Number(e.target.value) })}
                        className="studio-range w-full cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              )}

              {(selectedChannel?.ttsEngine || settings.ttsEngine) === 'gemini' && (
                <div className="border-t border-slate-900/10 dark:border-white/[0.07] pt-4">
                  <label
                    htmlFor="gemini-voice-select"
                    className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Gemini 3.8 ({selectedChannel?.name})
                  </label>
                  <select
                    id="gemini-voice-select"
                    value={selectedChannel?.voice || settings.voice}
                    onChange={(e) => handleManualChange({ voice: e.target.value })}
                    className="studio-inset w-full min-w-0 max-w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
                  >
                    {GEMINI_VOICES.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {(selectedChannel?.ttsEngine || settings.ttsEngine) === 'elevenlabs' && (
                <div className="border-t border-slate-900/10 dark:border-white/[0.07] pt-4">
                  <ElevenLabsChannelPanel
                    elevenLabs={elevenLabs}
                    selectedVoiceId={selectedChannel?.voice || settings.voice || ''}
                    channelSettings={selectedChannel?.elevenLabs}
                    targetLang={targetLang}
                    uiLang={uiLang}
                    estimatedChars={estimatedElevenLabsChars}
                    onSelectVoice={(voice) => {
                      if (!selectedChannel) return;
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
                      if (!selectedChannel) return;
                      updateChannel(selectedChannel.id, {
                        elevenLabs: nextEl,
                      });
                    }}
                  />
                </div>
              )}

              {/* Voice Audition Test */}
              <div className="flex flex-wrap items-center gap-3 border-t border-slate-900/10 dark:border-white/[0.07] pt-4">
                <button
                  type="button"
                  disabled={previewLoading}
                  onClick={() => void handleVoicePreview()}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 px-4 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-[#d4a853]/12 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {previewLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5 fill-current" />
                  )}
                  <span>{t.mixer.previewVoice}</span>
                </button>

                {previewUrl && (
                  <audio src={previewUrl} controls autoPlay className="h-9 w-full min-w-0 sm:flex-1" />
                )}

                {previewError && <p className="text-xs text-rose-600 dark:text-rose-400">{previewError}</p>}
              </div>

              {recordedSegCount > 0 && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                      <Mic className="h-3.5 w-3.5 shrink-0" />
                      <span>ჩაწერილი ფრაზების დამუშავება ({recordedSegCount} ფრაზა)</span>
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-slate-700 dark:text-slate-300">
                      ხმა {Math.round((settings.personalVoiceVolume ?? 1) * 100)}%
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-800 dark:text-slate-200">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(settings.personalVoiceDenoise)}
                        onChange={(e) =>
                          handleManualChange({ personalVoiceDenoise: e.target.checked })
                        }
                        className="h-3.5 w-3.5 rounded text-emerald-500"
                      />
                      <span>ხმაურის შემცირება (Denoise)</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(settings.personalVoiceNormalize)}
                        onChange={(e) =>
                          handleManualChange({ personalVoiceNormalize: e.target.checked })
                        }
                        className="h-3.5 w-3.5 rounded text-emerald-500"
                      />
                      <span>ხმამაღლობის გათანაბრება (Loudnorm)</span>
                    </label>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={1.5}
                    step={0.05}
                    value={settings.personalVoiceVolume ?? 1.0}
                    onChange={(e) =>
                      handleManualChange({ personalVoiceVolume: Number(e.target.value) })
                    }
                    className="studio-range w-full cursor-pointer"
                  />
                </div>
              )}
                </>
              )}
            </div>

            {/* Right: Background Music & Vocal Suppression */}
            <div className="space-y-5 lg:col-span-6 min-w-0">
              <div>
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Music className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                  <span>{t.mixer.audioMixTitle}</span>
                </h3>

                <div className="space-y-2.5">
                  <label
                    className={`block rounded-xl border px-4 py-3 transition-all cursor-pointer ${
                      settings.mixMode === 'duck_original'
                        ? 'border-emerald-500/50 bg-emerald-500/[0.07]'
                        : 'border-slate-900/10 dark:border-white/[0.07] bg-white dark:bg-[#080b12] hover:border-slate-900/20 dark:hover:border-white/15'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="mixMode"
                        checked={settings.mixMode === 'duck_original'}
                        onChange={() => handleManualChange({ mixMode: 'duck_original' })}
                        className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          ორიგინალი ხმის ჩაწევა საუბრისას (Auto-Ducking)
                        </div>
                        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                          ინარჩუნებს ვიდეოს ორიგინალ აუდიოს ბუნებრივად და რბილად უწევს ხმას, როცა თქვენი ხმა ან გახმოვანება ისმის.
                        </p>

                        {settings.mixMode === 'duck_original' && (
                          <div className="mt-3.5 border-t border-slate-900/10 dark:border-white/[0.07] pt-3">
                            <div className="mb-1.5 flex justify-between text-xs">
                              <span className="text-slate-600 dark:text-slate-400">
                                ორიგინალი ფონის დონე
                              </span>
                              <span className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                                {Math.round(settings.musicVolume * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.05}
                              max={1.0}
                              step={0.05}
                              value={settings.musicVolume}
                              onChange={(e) =>
                                handleManualChange({ musicVolume: Number(e.target.value) })
                              }
                              className="studio-range w-full cursor-pointer"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  </label>
                  <label
                    className={`block rounded-xl border px-4 py-3 transition-all cursor-pointer ${
                      settings.mixMode === 'keep_music_free'
                        ? 'border-emerald-500/50 bg-emerald-500/[0.07]'
                        : 'border-slate-900/10 dark:border-white/[0.07] bg-white dark:bg-[#080b12] hover:border-slate-900/20 dark:hover:border-white/15'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="mixMode"
                        checked={settings.mixMode === 'keep_music_free'}
                        onChange={() => handleManualChange({ mixMode: 'keep_music_free' })}
                        className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {t.mixer.mixKeepMusic}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                          {t.mixer.mixKeepMusicDesc}
                        </p>

                        {settings.mixMode === 'keep_music_free' && (
                          <div className="mt-3.5 grid grid-cols-1 gap-4 border-t border-slate-900/10 dark:border-white/[0.07] pt-3 sm:grid-cols-2">
                            <div>
                              <div className="mb-1.5 flex justify-between text-xs">
                                <span className="text-slate-600 dark:text-slate-400">{t.mixer.bgVolumeLabel}</span>
                                <span className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                                  {Math.round(settings.musicVolume * 100)}%
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.1}
                                max={1.0}
                                step={0.05}
                                value={settings.musicVolume}
                                onChange={(e) =>
                                  handleManualChange({ musicVolume: Number(e.target.value) })
                                }
                                className="studio-range w-full cursor-pointer"
                              />
                            </div>

                            <div>
                              <div className="mb-1.5 flex justify-between text-xs">
                                <span className="text-slate-600 dark:text-slate-400">{t.mixer.vocalSuppressionLabel}</span>
                                <span className="font-mono text-slate-900 dark:text-slate-100">{suppressionLabel}</span>
                              </div>
                              <input
                                type="range"
                                min={0.02}
                                max={0.15}
                                step={0.01}
                                value={settings.vocalSuppression}
                                onChange={(e) =>
                                  handleManualChange({ vocalSuppression: Number(e.target.value) })
                                }
                                className="studio-range w-full cursor-pointer"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </label>

                  <label
                    className={`block rounded-xl border px-4 py-3 transition-all cursor-pointer ${
                      settings.mixMode === 'pure_georgian'
                        ? 'border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12'
                        : 'border-slate-900/10 dark:border-white/[0.07] bg-white dark:bg-[#080b12] hover:border-slate-900/20 dark:hover:border-white/15'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="mixMode"
                        checked={settings.mixMode === 'pure_georgian'}
                        onChange={() => handleManualChange({ mixMode: 'pure_georgian' })}
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#d4a853]"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100">
                          <span>{t.mixer.mixPureDub}</span>
                          <VolumeX className="h-3.5 w-3.5 shrink-0 text-slate-600 dark:text-slate-400" />
                        </div>
                        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                          {t.mixer.mixPureDubDesc}
                        </p>
                      </div>
                    </div>
                  </label>

                  <label
                    className={`block rounded-xl border px-4 py-3 transition-all cursor-pointer ${
                      settings.mixMode === 'custom_bg_or_ai'
                        ? 'border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12'
                        : 'border-slate-900/10 dark:border-white/[0.07] bg-white dark:bg-[#080b12] hover:border-slate-900/20 dark:hover:border-white/15'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="mixMode"
                        checked={settings.mixMode === 'custom_bg_or_ai'}
                        onChange={() => handleManualChange({ mixMode: 'custom_bg_or_ai' })}
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#d4a853]"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {t.mixer.mixCustomAi}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                          {t.mixer.mixCustomAiDesc}
                        </p>

                        {settings.mixMode === 'custom_bg_or_ai' && (
                          <div className="mt-3.5 space-y-3 border-t border-slate-900/10 dark:border-white/[0.07] pt-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <input
                                ref={bgInputRef}
                                type="file"
                                accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg"
                                className="hidden"
                                onChange={(e) => {
                                  void handleBgFileSelect(e.target.files?.[0]);
                                  e.target.value = '';
                                }}
                              />
                              <div className="flex items-center gap-2 text-xs min-w-0">
                                {job.hasCustomBg ? (
                                  <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 min-w-0">
                                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                    <span className="truncate">
                                      {job.customBgName || t.mixer.bgUploaded}
                                    </span>
                                  </span>
                                ) : (
                                  <span className="text-slate-600 dark:text-slate-400">
                                    {t.mixer.bgNotUploaded}
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                disabled={
                                  bgUploading ||
                                  bgUploadState?.phase === 'uploading' ||
                                  bgUploadState?.phase === 'assembling'
                                }
                                onClick={() => bgInputRef.current?.click()}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-900/12 dark:border-white/10 bg-slate-100 dark:bg-[#101522] px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
                              >
                                {bgUploading ||
                                bgUploadState?.phase === 'uploading' ||
                                bgUploadState?.phase === 'assembling' ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Upload className="h-3.5 w-3.5" />
                                )}
                                <span>{t.mixer.uploadAudio}</span>
                              </button>
                            </div>

                            {bgUploadState && bgUploadState.phase !== 'idle' && (
                              <div className="rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#0a0f1a] p-2.5 space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                  <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                                    {bgUploadState.phase === 'uploading' && t.mixer.bgUploading}
                                    {bgUploadState.phase === 'assembling' && t.mixer.bgAssembling}
                                    {bgUploadState.phase === 'canceled' && t.mixer.bgUploadCanceled}
                                    {bgUploadState.phase === 'error' && (bgUploadState.error || t.mixer.bgUploading)}
                                  </span>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                                      {bgUploadState.percent}%
                                    </span>
                                    {(bgUploadState.phase === 'uploading' ||
                                      bgUploadState.phase === 'assembling') &&
                                      onCancelBgUpload && (
                                        <button
                                          type="button"
                                          onClick={onCancelBgUpload}
                                          className="inline-flex items-center gap-1 rounded border border-rose-500/35 bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                                        >
                                          <X className="h-3 w-3 shrink-0" />
                                          <span>{t.mixer.bgUploadCancel}</span>
                                        </button>
                                      )}
                                    {(bgUploadState.phase === 'error' ||
                                      bgUploadState.phase === 'canceled') &&
                                      onRetryBgUpload && (
                                        <button
                                          type="button"
                                          onClick={onRetryBgUpload}
                                          className="inline-flex items-center gap-1 rounded border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 px-2 py-0.5 text-[10px] font-semibold text-slate-900 dark:text-slate-100 hover:bg-[#d4a853]/12 cursor-pointer"
                                        >
                                          <RotateCcw className="h-3 w-3 shrink-0" />
                                          <span>{t.mixer.bgUploadRetry}</span>
                                        </button>
                                      )}
                                  </div>
                                </div>
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/[0.08]">
                                  <div
                                    className={`h-full transition-all duration-200 ${
                                      bgUploadState.phase === 'error'
                                        ? 'bg-rose-500'
                                        : bgUploadState.phase === 'canceled'
                                          ? 'bg-slate-400'
                                          : 'bg-gradient-to-r from-emerald-600 to-emerald-400'
                                    }`}
                                    style={{ width: `${Math.max(2, bgUploadState.percent)}%` }}
                                  />
                                </div>
                              </div>
                            )}

                            <div className="flex items-start gap-2 rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#0a0f1a] px-3 py-2 text-[11px] text-slate-600 dark:text-slate-400">
                              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-900 dark:text-slate-100" />
                              <span className="min-w-0 break-words">
                                {health?.replicateConfigured
                                  ? t.mixer.replicateActive
                                  : t.mixer.replicateInactive}
                              </span>
                            </div>

                            <div>
                              <div className="mb-1.5 flex justify-between text-xs">
                                <span className="text-slate-600 dark:text-slate-400">{t.mixer.bgVolumeLabel}</span>
                                <span className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                                  {Math.round(settings.musicVolume * 100)}%
                                </span>
                              </div>
                              <input
                                type="range"
                                min={0.1}
                                max={1.0}
                                step={0.05}
                                value={settings.musicVolume}
                                onChange={(e) =>
                                  handleManualChange({ musicVolume: Number(e.target.value) })
                                }
                                className="studio-range w-full cursor-pointer"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </label>
                </div>
              </div>
            </div>
          </div>

          {/* Video Branding & Channel Brand Kits Quick Bar (Logo · Intro · Outro) */}
          {(onOpenBrandKits || onUploadBrandingAsset) && !job.isAudioOnly && (
            <div className="border-t border-slate-900/10 dark:border-white/[0.06] bg-slate-50/75 dark:bg-[#0b0f17] px-4 py-3 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                    <Layers className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                    <span>ვიდეო ბრენდინგი</span>
                  </span>

                  <span className="inline-flex items-center gap-1 rounded-md border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#111622] px-2 py-1 text-[11px] text-slate-700 dark:text-slate-300">
                    <ImageIcon className="h-3 w-3 text-teal-500 shrink-0" />
                    <span>{job.hasWatermark ? job.watermarkName || 'ლოგო ✓' : 'ლოგო: არა'}</span>
                    {job.hasWatermark && onDeleteBrandingAsset && (
                      <button
                        type="button"
                        onClick={() => void onDeleteBrandingAsset('watermark')}
                        aria-label="ლოგოს წაშლა"
                        className="ml-0.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </span>

                  <span className="inline-flex items-center gap-1 rounded-md border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#111622] px-2 py-1 text-[11px] text-slate-700 dark:text-slate-300">
                    <Film className="h-3 w-3 text-indigo-500 shrink-0" />
                    <span>{job.hasIntroVideo ? job.introVideoName || 'ინტრო ✓' : 'ინტრო: არა'}</span>
                    {job.hasIntroVideo && onDeleteBrandingAsset && (
                      <button
                        type="button"
                        onClick={() => void onDeleteBrandingAsset('intro')}
                        aria-label="ინტროს წაშლა"
                        className="ml-0.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </span>

                  <span className="inline-flex items-center gap-1 rounded-md border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#111622] px-2 py-1 text-[11px] text-slate-700 dark:text-slate-300">
                    <Film className="h-3 w-3 text-amber-500 shrink-0" />
                    <span>{job.hasOutroVideo ? job.outroVideoName || 'აუტრო ✓' : 'აუტრო: არა'}</span>
                    {job.hasOutroVideo && onDeleteBrandingAsset && (
                      <button
                        type="button"
                        onClick={() => void onDeleteBrandingAsset('outro')}
                        aria-label="აუტროს წაშლა"
                        className="ml-0.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </span>
                </div>

                {onOpenBrandKits && (
                  <button
                    type="button"
                    onClick={onOpenBrandKits}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-teal-600/35 dark:border-teal-400/30 bg-teal-500/10 px-3 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-300 hover:bg-teal-500/20 transition-colors cursor-pointer"
                  >
                    <Layers className="h-3.5 w-3.5 shrink-0" />
                    <span>ლოგო · ინტრო · ბრენდ-კიტები</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Live 10-Second Mix Audition Strip (Voice + Sidechain Ducking + Mastering) */}
          <div className="border-t border-slate-900/10 dark:border-white/[0.06] bg-white/80 dark:bg-[#0d1118] px-4 py-3.5 sm:px-6">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-3 min-w-0">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <Headphones className="h-4 w-4 text-[#b45309] dark:text-[#e5a93b] shrink-0" />
                  <span>
                    {uiLang === 'en'
                      ? '10s Live Mix Audition'
                      : uiLang === 'ru'
                        ? '10с живое прослушивание микса'
                        : '10 წამიანი მიქსის მოსმენა რენდერამდე'}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-500 dark:text-slate-400">
                    {uiLang === 'en' ? 'Start:' : uiLang === 'ru' ? 'Старт:' : 'დაწყება:'}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, Math.floor((job.duration || 10) - 4))}
                    step={1}
                    value={Math.min(
                      mixPreviewStartSec,
                      Math.max(0, Math.floor((job.duration || 10) - 4)),
                    )}
                    onChange={(e) => setMixPreviewStartSec(Number(e.target.value))}
                    aria-label="მიქსის მოსმენის დაწყების წამი"
                    className="studio-range w-24 sm:w-32 cursor-pointer"
                  />
                  <span className="font-mono text-[11px] tabular-nums text-slate-800 dark:text-slate-200 w-10">
                    {mixPreviewStartSec}
                    {secUnit}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {mixPreviewUrl && (
                  <audio
                    key={mixPreviewUrl}
                    controls
                    autoPlay
                    src={mixPreviewUrl}
                    className="h-9 max-w-full sm:w-64"
                  />
                )}
                <button
                  type="button"
                  disabled={
                    mixPreviewLoading ||
                    isRendering ||
                    (isPersonalTrackMode ? !job.hasPersonalVoice : segments.length === 0)
                  }
                  onClick={() => void handleRunMixPreview()}
                  className="inline-flex min-h-[38px] items-center justify-center gap-2 rounded-xl border border-[#b45309]/40 dark:border-[#e5a93b]/40 bg-[#b45309]/10 dark:bg-[#e5a93b]/12 px-3.5 py-2 text-xs font-semibold text-[#92400e] dark:text-[#f5c76b] hover:bg-[#b45309]/16 dark:hover:bg-[#e5a93b]/18 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {mixPreviewLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                  ) : (
                    <Play className="h-3.5 w-3.5 fill-current shrink-0" />
                  )}
                  <span>
                    {mixPreviewLoading
                      ? 'იწყობა მიქსი...'
                      : uiLang === 'en'
                        ? 'Audition 10s Mix'
                        : uiLang === 'ru'
                          ? 'Слушать 10с микс'
                          : '10 წმ მიქსის მოსმენა'}
                  </span>
                </button>
              </div>
            </div>
            {mixPreviewError && (
              <p className="mt-2 text-xs text-rose-600 dark:text-rose-400 break-words">
                {mixPreviewError}
              </p>
            )}
          </div>

          {/* Live Signal Chain Preview */}
          <div className="border-t border-slate-900/10 dark:border-white/[0.06] bg-slate-100/90 dark:bg-[#080b12]/90 px-4 py-3 sm:px-6">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 font-mono text-[11px] text-slate-600 dark:text-slate-400 break-words">
              <span className="text-slate-900 dark:text-slate-100 font-medium">{t.mixer.signalChainLabel}</span>
              <span className="text-slate-800 dark:text-slate-200">{voiceShortName}</span>
              <ArrowRight className="h-3 w-3 text-slate-500 shrink-0" />
              <span className="text-slate-800 dark:text-slate-200">
                {isPersonalTrackMode
                  ? `44.1kHz PCM (${settings.personalVoiceDenoise ? 'Denoise · ' : ''}${settings.personalVoiceNormalize ? 'Loudnorm · ' : ''}+${(settings.personalVoiceOffsetSec || 0).toFixed(1)}s)`
                  : `44.1kHz PCM (${settings.strictSync ? 'Pause-First · ' : ''}minGap ${(settings.minGap ?? 0.08).toFixed(2)}s · ≤${settings.maxAtempo.toFixed(2)}×)`}
              </span>
              <ArrowRight className="h-3 w-3 text-slate-500 shrink-0" />
              <span className="text-slate-800 dark:text-slate-200">{mixChainLabel}</span>
              <ArrowRight className="h-3 w-3 text-slate-500 shrink-0" />
              <span className="text-emerald-700 dark:text-emerald-400">
                H.264 MP4 + AAC 192k
                {settings.masteringPreset === 'reels_punch'
                  ? ' · -12.5 LUFS'
                  : settings.masteringPreset === 'podcast_warm'
                    ? ' · -16 LUFS'
                    : settings.masteringPreset === 'raw_none'
                      ? ''
                      : ' · -14 LUFS'}
                {settings.embedSubtitles && segments.length > 0
                  ? ` + ${targetLang.toUpperCase()} VTT/SRT/ASS`
                  : ''}
                {job.hasWatermark ? ' + ლოგო' : ''}
                {job.hasIntroVideo ? ' + ინტრო' : ''}
                {job.hasOutroVideo ? ' + აუტრო' : ''}
              </span>
            </div>
          </div>

          {/* Sync Settings & Mastering Render CTA */}
          <div className="flex flex-col gap-5 border-t border-slate-900/10 dark:border-white/[0.07] bg-slate-50/90 dark:bg-[#0a0e18] px-4 py-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-6">
            <div className="flex w-full flex-col gap-4 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-6">
              {!isPersonalTrackMode && (
                <>
                  <div className="w-full sm:w-52">
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                        <Sliders className="h-3.5 w-3.5 shrink-0 text-slate-600 dark:text-slate-400" />
                        <span>{t.mixer.maxSpeedLabel}</span>
                      </span>
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                        {settings.maxAtempo.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1.0}
                      max={1.8}
                      step={0.05}
                      value={settings.maxAtempo}
                      onChange={(e) => handleManualChange({ maxAtempo: Number(e.target.value) })}
                      className="studio-range w-full cursor-pointer"
                    />
                  </div>

                  <div className="w-full sm:w-52">
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-700 dark:text-slate-300">
                        {uiLang === 'en'
                          ? 'Min Pause (No Slowdown)'
                          : uiLang === 'ru'
                            ? 'Мин. пауза (без замедл.)'
                            : 'მინ. პაუზა (შენელების გარეშე)'}
                      </span>
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                        {(settings.minGap ?? 0.08).toFixed(2)}{uiLang === 'en' ? 's' : uiLang === 'ru' ? 'с' : 'წმ'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={0.4}
                      step={0.01}
                      value={settings.minGap ?? 0.08}
                      onChange={(e) => handleManualChange({ minGap: Number(e.target.value) })}
                      className="studio-range w-full cursor-pointer"
                    />
                  </div>
                </>
              )}

              <div className="w-full sm:w-auto min-w-0">
                <label
                  htmlFor="mastering-preset-select"
                  className="mb-1.5 block text-xs text-slate-700 dark:text-slate-300"
                >
                  {t.mixer.masteringLabel}
                </label>
                <select
                  id="mastering-preset-select"
                  value={settings.masteringPreset || 'broadcast_14'}
                  onChange={(e) =>
                    handleManualChange({ masteringPreset: e.target.value as MasteringPresetId })
                  }
                  className="studio-inset w-full sm:w-auto max-w-full rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none cursor-pointer"
                >
                  <option value="broadcast_14">{t.mixer.masterBroadcast14}</option>
                  <option value="reels_punch">{t.mixer.masterReelsPunch}</option>
                  <option value="podcast_warm">{t.mixer.masterPodcastWarm}</option>
                  <option value="raw_none">{t.mixer.masterRawNone}</option>
                </select>
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-5">
                {!isPersonalTrackMode && (
                  <label className="inline-flex items-start sm:items-center gap-2.5 text-xs sm:text-sm text-slate-800 dark:text-slate-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={settings.strictSync}
                      onChange={(e) => handleManualChange({ strictSync: e.target.checked })}
                      className="mt-0.5 sm:mt-0 h-4 w-4 shrink-0 rounded border-slate-600 bg-white dark:bg-[#080b12] text-emerald-500"
                    />
                    <span>{t.mixer.strictSyncLabel}</span>
                  </label>
                )}

                {segments.length > 0 && (
                  <label className="inline-flex items-start sm:items-center gap-2.5 text-xs sm:text-sm text-slate-800 dark:text-slate-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={settings.embedSubtitles}
                      onChange={(e) => handleManualChange({ embedSubtitles: e.target.checked })}
                      className="mt-0.5 sm:mt-0 h-4 w-4 shrink-0 rounded border-slate-600 bg-white dark:bg-[#080b12] text-emerald-500"
                    />
                    <span>{t.mixer.embedSubtitlesLabel}</span>
                  </label>
                )}

                {!isPersonalTrackMode && health?.geminiConfigured && (
                  <div className="inline-flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-start sm:items-center gap-2 text-xs sm:text-sm text-slate-800 dark:text-slate-200 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(settings.aiFitDuration)}
                        onChange={(e) => handleManualChange({ aiFitDuration: e.target.checked })}
                        className="mt-0.5 sm:mt-0 h-4 w-4 shrink-0 rounded border-slate-600 bg-white dark:bg-[#080b12] text-[#d4a853]"
                      />
                      <span>
                        {uiLang === 'en'
                          ? 'AI Auto-Fit Duration'
                          : uiLang === 'ru'
                            ? 'AI авто-подгонка длит.'
                            : 'AI-ით ხანგრძლივობის ავტო-მორგება'}
                      </span>
                    </label>

                    {settings.aiFitDuration && (
                      <select
                        value={settings.aiFitMeasureMode || 'edge_tts'}
                        onChange={(e) =>
                          handleManualChange({
                            aiFitMeasureMode: e.target.value as DurationFitMeasureMode,
                          })
                        }
                        aria-label="AI auto-fit measurement mode"
                        className="studio-inset min-w-0 max-w-full rounded-lg px-2 py-1 text-[11px] font-medium text-slate-900 dark:text-slate-100 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none cursor-pointer"
                      >
                        <option value="edge_tts">
                          {uiLang === 'en' ? 'Edge TTS (Free)' : uiLang === 'ru' ? 'Edge TTS (0 ₾)' : 'Edge TTS (0 ₾)'}
                        </option>
                        <option value="fast_chars">
                          {uiLang === 'en' ? 'Fast (0 TTS)' : uiLang === 'ru' ? 'Быстро (0 TTS)' : 'სწრაფი (0 TTS)'}
                        </option>
                        <option value="active_tts">
                          {uiLang === 'en' ? 'Active TTS (Reused)' : uiLang === 'ru' ? 'Выбранный TTS (кэш)' : 'არჩეული TTS (კეშით)'}
                        </option>
                      </select>
                    )}
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              disabled={
                isRendering ||
                (isPersonalTrackMode ? !job.hasPersonalVoice : segments.length === 0)
              }
              onClick={() => void onStartRender()}
              className="btn-vip-emerald inline-flex w-full sm:w-auto items-center justify-center gap-2.5 rounded-xl px-5 py-3 sm:px-6 text-sm font-semibold leading-snug text-center transition-all disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
            >
              {isRendering ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              ) : isPersonalTrackMode ? (
                <Mic className="h-4 w-4 shrink-0" />
              ) : (
                <Volume2 className="h-4 w-4 shrink-0" />
              )}
              <span>
                {isRendering
                  ? t.mixer.renderingBtn
                  : isPersonalTrackMode
                    ? 'ვიდეოზე პირადი ხმის დადება'
                    : t.mixer.renderBtn}
              </span>
            </button>
          </div>
        </>
      )}
    </section>
  );
}
