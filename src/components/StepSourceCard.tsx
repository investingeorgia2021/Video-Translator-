import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  Cookie,
  Copy,
  FileJson,
  FileVideo,
  Headphones,
  Languages,
  Link2,
  Loader2,
  Mic,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  Wand2,
  X,
  RotateCcw,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { getTargetLangDisplayName, getUiText } from '../i18n/translations';
import { isBrowserCompressionSupported } from '../utils/videoCompressor';
import type { ClientUploadState } from '../utils/safeFetch';
import {
  SAMPLE_SEGMENTS_JSON,
  TARGET_LANGUAGES,
  getTargetLanguageSpec,
  parseFlexibleSegmentsJson,
  type HealthResponse,
  type JobStatusResponse,
  type PrepareMode,
  type TargetLanguageCode,
  type UiLanguageCode,
} from '../shared/dubsync';

interface StepSourceCardProps {
  health: HealthResponse | null;
  job: JobStatusResponse | null;
  isSubmitting: boolean;
  isOpen: boolean;
  onToggleOpen: () => void;
  autoRenderAfterPrepare: boolean;
  onToggleAutoRender: (val: boolean) => void;
  onSubmitPrepare: (payload: {
    mode: PrepareMode;
    url: string;
    videoFile: File | null;
    cookiesFile: File | null;
    segmentsJson: string;
    sourceLang: string;
    targetLang: TargetLanguageCode;
    model: string;
    compressBeforeUpload?: boolean;
  }) => Promise<void>;
  submitError: string | null;
  videoUploadState?: ClientUploadState;
  onCancelVideoUpload?: () => void;
  onRetryVideoUpload?: (forceOriginal?: boolean) => void;
  targetLang: TargetLanguageCode;
  onChangeTargetLang: (lang: TargetLanguageCode) => void;
  uiLang: UiLanguageCode;
  externalUrl?: string;
  externalJson?: string;
  externalPrefillKey?: number;
  onOpenAudioStudio?: (currentJson: string) => void;
  onVideoFilePicked?: (file: File | null) => void;
}

const SOURCE_LANGUAGES = [
  { value: 'auto', label: 'ავტომატური ამოცნობა' },
  { value: 'Hebrew', label: 'ებრაული (עברית)' },
  { value: 'English', label: 'ინგლისური (English)' },
  { value: 'Russian', label: 'რუსული (Русский)' },
  { value: 'Turkish', label: 'თურქული (Türkçe)' },
  { value: 'German', label: 'გერმანული (Deutsch)' },
  { value: 'French', label: 'ფრანგული (Français)' },
  { value: 'Spanish', label: 'ესპანური (Español)' },
  { value: 'Italian', label: 'იტალიური (Italiano)' },
  { value: 'Arabic', label: 'არაბული (العربية)' },
];

const GEMINI_MODELS = [
  { value: 'gemini-helium', label: 'Gemini Helium — რეკომენდებული (ზუსტი და სწრაფი)' },
  { value: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite — ულტრასწრაფი' },
];

function buildGeminiChatPrompt(targetLang: TargetLanguageCode): string {
  const spec = getTargetLanguageSpec(targetLang);
  return `Watch/listen to the entire video from 0.00 seconds to the very end without skipping anything.
Transcribe every spoken sentence with exact start and end timestamps (float seconds), identify who is speaking ("speaker" label and "voice_profile" from: "man", "woman", "child", "old_man", "old_woman", "young_man", "young_woman", "narrator"), and translate into natural, concise ${spec.promptName} (${spec.nativeName}) suitable for voice-over dubbing.
Also provide "tts_text" in ${spec.promptName} where ALL numbers, years, dates, and percentages are spelled out naturally in ${spec.promptName} words for crystal-clear TTS pronunciation.

Return ONLY valid JSON in this exact format:
{
  "duration": 60.0,
  "segments": [
    {
      "start": 0.40,
      "end": 3.80,
      "speaker": "Man",
      "voice_profile": "man",
      "original": "original spoken phrase",
      "text": "${spec.sampleGreeting}",
      "tts_text": "${spec.sampleGreeting}"
    }
  ]
}`;
}

export function StepSourceCard({
  health,
  job,
  isSubmitting,
  isOpen,
  onToggleOpen,
  autoRenderAfterPrepare,
  onToggleAutoRender,
  onSubmitPrepare,
  submitError,
  videoUploadState,
  onCancelVideoUpload,
  onRetryVideoUpload,
  targetLang,
  onChangeTargetLang,
  uiLang,
  externalUrl,
  externalJson,
  externalPrefillKey,
  onOpenAudioStudio,
  onVideoFilePicked,
}: StepSourceCardProps) {
  const t = getUiText(uiLang);
  const targetLangSpec = getTargetLanguageSpec(targetLang);
  const [mode, setMode] = useState<PrepareMode>('json_direct');
  const [url, setUrl] = useState('');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [compressBeforeUpload, setCompressBeforeUpload] = useState(false);
  const [cookiesFile, setCookiesFile] = useState<File | null>(null);
  const [showCookies, setShowCookies] = useState(false);
  const [segmentsJson, setSegmentsJson] = useState('');
  const [sourceLang, setSourceLang] = useState('auto');
  const [model, setModel] = useState('gemini-helium');
  const [isDragging, setIsDragging] = useState(false);
  const [promptCopied, setPromptCopied] = useState(false);
  const compressionSupported = useMemo(() => isBrowserCompressionSupported(), []);

  useEffect(() => {
    onVideoFilePicked?.(videoFile);
  }, [videoFile, onVideoFilePicked]);

  useEffect(() => {
    if (!externalPrefillKey) return;
    if (typeof externalUrl === 'string' && externalUrl.trim()) {
      setUrl(externalUrl);
      setVideoFile(null);
    }
    if (typeof externalJson === 'string' && externalJson.trim()) {
      setSegmentsJson(externalJson);
      setMode('json_direct');
    }
  }, [externalPrefillKey, externalUrl, externalJson]);

  const videoInputRef = useRef<HTMLInputElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const cookiesInputRef = useRef<HTMLInputElement>(null);
  const logsEndRef = useRef<HTMLDivElement>(null);

  const parsedPreview = useMemo(() => {
    if (!segmentsJson.trim()) return null;
    return parseFlexibleSegmentsJson(segmentsJson);
  }, [segmentsJson]);

  const isBusy = isSubmitting || job?.status === 'processing' || job?.status === 'queued';

  const handleVideoDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) setVideoFile(file);
  };

  const handleJsonFileUpload = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    setSegmentsJson(text);
  };

  const handleCopyGeminiPrompt = async () => {
    try {
      await navigator.clipboard.writeText(buildGeminiChatPrompt(targetLang));
      setPromptCopied(true);
      setTimeout(() => setPromptCopied(false), 2200);
    } catch {
      // Fallback if clipboard API unavailable
    }
  };

  const handleSubmit = async () => {
    await onSubmitPrepare({
      mode,
      url: url.trim(),
      videoFile,
      cookiesFile,
      segmentsJson,
      sourceLang,
      targetLang,
      model,
      compressBeforeUpload: Boolean(videoFile && compressBeforeUpload && compressionSupported),
    });
  };

  const hasVideoSource = Boolean(videoFile) || url.trim().length > 0;
  const hasValidJson = Boolean(parsedPreview?.ok);
  const geminiReady = Boolean(health?.geminiConfigured);
  const isCheckingHealth = health === null;

  const canSubmit =
    !isBusy &&
    hasVideoSource &&
    (mode === 'personal_voice' ? true : mode === 'ai_auto' ? geminiReady : hasValidJson);

  return (
    <section id="section-source" className="studio-panel overflow-hidden rounded-2xl">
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
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-900/10 dark:border-white/[0.09] bg-slate-100 dark:bg-[#080b12] font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 group-hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 transition-colors">
            01
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-50 sm:text-lg">
              {t.source.title}
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              {isOpen
                ? t.source.subtitle
                : job?.sourceName
                  ? `${t.source.activeSource}: ${job.sourceName}`
                  : t.source.clickToExpand}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={onToggleOpen}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-900/10 dark:border-white/[0.09] bg-white dark:bg-[#080b12] px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-slate-900/25 dark:hover:border-white/20 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer"
        >
          {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          <span>{isOpen ? t.common.collapse : t.common.expand}</span>
        </button>
      </div>

      {isOpen && (
        <>
          {/* Responsive Mode Switcher Bar + Target Dubbing Language Selector */}
          <div className="border-b border-slate-900/10 dark:border-white/[0.06] bg-slate-100/70 dark:bg-[#090d16]/80 px-4 py-3 sm:px-6 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div
              className="grid w-full grid-cols-1 gap-1.5 rounded-xl border border-slate-900/10 dark:border-white/[0.07] bg-white/90 dark:bg-[#080b12] p-1 sm:inline-flex sm:w-auto sm:flex-wrap"
              role="tablist"
              aria-label={t.source.title}
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'json_direct'}
                onClick={() => setMode('json_direct')}
                className={`flex min-w-0 w-full sm:w-auto items-center justify-center sm:justify-start gap-2 rounded-lg px-3.5 py-2 text-xs font-medium leading-snug text-center sm:text-left transition-all cursor-pointer ${
                  mode === 'json_direct'
                    ? 'bg-gradient-to-b from-zinc-200 to-zinc-100 dark:from-zinc-800 dark:to-zinc-900 text-slate-900 dark:text-slate-100 border border-[#b8862d]/40 dark:border-[#d4a853]/35 shadow-sm'
                    : 'border border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <FileJson className="h-3.5 w-3.5 shrink-0" />
                <span>{t.source.tabJson}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'ai_auto'}
                onClick={() => setMode('ai_auto')}
                className={`flex min-w-0 w-full sm:w-auto items-center justify-center sm:justify-start gap-2 rounded-lg px-3.5 py-2 text-xs font-medium leading-snug text-center sm:text-left transition-all cursor-pointer ${
                  mode === 'ai_auto'
                    ? 'bg-gradient-to-b from-blue-500/20 to-blue-500/10 text-blue-800 dark:text-blue-200 border border-blue-500/35 shadow-sm'
                    : 'border border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>{t.source.tabAi}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'personal_voice'}
                onClick={() => setMode('personal_voice')}
                className={`flex min-w-0 w-full sm:w-auto items-center justify-center sm:justify-start gap-2 rounded-lg px-3.5 py-2 text-xs font-medium leading-snug text-center sm:text-left transition-all cursor-pointer ${
                  mode === 'personal_voice'
                    ? 'bg-gradient-to-b from-rose-500/20 to-rose-500/10 text-rose-800 dark:text-rose-200 border border-rose-500/35 shadow-sm'
                    : 'border border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Mic className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {uiLang === 'en'
                    ? 'Personal Voice'
                    : uiLang === 'ru'
                      ? 'Свой голос'
                      : 'პირადი ხმის დადება'}
                </span>
              </button>
              {onOpenAudioStudio && (
                <button
                  type="button"
                  onClick={() => onOpenAudioStudio(segmentsJson)}
                  className="flex min-w-0 w-full sm:w-auto items-center justify-center sm:justify-start gap-2 rounded-lg border border-emerald-600/30 dark:border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium leading-snug text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/20 transition-all cursor-pointer"
                >
                  <Headphones className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.source.tabAudioOnly}</span>
                </button>
              )}
            </div>

            {/* Target Translation & Dubbing Language Picker */}
            <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2 w-full xl:w-auto min-w-0">
              <label
                htmlFor="video-target-lang-select"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                <Languages className="h-3.5 w-3.5 text-slate-900 dark:text-slate-100 shrink-0" />
                <span>{t.dubbing.targetLangLabel}:</span>
              </label>
              <select
                id="video-target-lang-select"
                value={targetLang}
                onChange={(e) => onChangeTargetLang(e.target.value as TargetLanguageCode)}
                disabled={isBusy}
                className="studio-inset min-w-0 w-full sm:w-auto max-w-full rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none cursor-pointer"
              >
                {TARGET_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.code.toUpperCase()} · {getTargetLangDisplayName(lang.code, uiLang)} ({lang.nativeName})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Main Grid */}
          <div className="grid grid-cols-1 gap-6 p-4 sm:p-6 lg:grid-cols-12">
            {/* Left Column: Video Source */}
            <div className="space-y-4 lg:col-span-5 min-w-0">
              <div>
                <label
                  htmlFor="video-url-input"
                  className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {t.source.videoUrlLabel}
                </label>
                <div className="relative">
                  <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    id="video-url-input"
                    type="url"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder={t.source.videoUrlPlaceholder}
                    disabled={isBusy}
                    className="studio-inset w-full rounded-xl py-2.5 pl-10 pr-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="flex items-center gap-3 text-xs text-slate-500">
                <div className="h-px flex-1 bg-slate-900/10 dark:bg-white/[0.07]" />
                <span>{t.source.orUploadLocal}</span>
                <div className="h-px flex-1 bg-slate-900/10 dark:bg-white/[0.07]" />
              </div>

              {/* Cinema Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleVideoDrop}
                onClick={() => !isBusy && videoInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && !isBusy) {
                    e.preventDefault();
                    videoInputRef.current?.click();
                  }
                }}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-7 text-center transition-all ${
                  isDragging
                    ? 'border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12'
                    : videoFile
                      ? 'border-emerald-500/45 bg-emerald-500/[0.08] dark:bg-emerald-500/[0.06]'
                      : 'border-slate-900/15 dark:border-white/[0.12] bg-slate-100/70 dark:bg-[#080b12]/80 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 dark:hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 hover:bg-slate-100 dark:hover:bg-[#0b101b]'
                }`}
              >
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*,.mp4,.mov,.webm,.mkv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    if (f) setVideoFile(f);
                    e.target.value = '';
                  }}
                />

                {videoFile ? (
                  <div className="flex w-full items-center justify-between gap-3 text-left">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                        <FileVideo className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{videoFile.name}</p>
                        <p className="font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                          {(videoFile.size / (1024 * 1024)).toFixed(2)} მბ
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setVideoFile(null);
                        if (videoInputRef.current) videoInputRef.current.value = '';
                      }}
                      className="rounded-lg p-2 text-slate-500 dark:text-slate-400 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.06] hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                      title="ფაილის წაშლა"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#101522] text-slate-900 dark:text-slate-100 shadow-sm">
                      <Upload className="h-5 w-5" />
                    </div>
                    <p className="mt-3 text-sm font-medium text-slate-900 dark:text-slate-100">
                      {t.source.dropzoneTitle}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-slate-500">
                      {t.source.dropzoneHint}
                    </p>
                  </>
                )}
              </div>

              {/* Upload Mode Selector (Lossless Chunked vs Optional Browser Compression) */}
              {videoFile && (
                <div className="rounded-xl border border-slate-900/10 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#080c15] p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      {t.source.uploadModeLabel}
                    </span>
                    {videoFile.size > 30 * 1024 * 1024 && (
                      <span className="font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        4 MB × {Math.ceil(videoFile.size / (4 * 1024 * 1024))}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setCompressBeforeUpload(false)}
                      className={`flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-all cursor-pointer disabled:opacity-60 ${
                        !compressBeforeUpload
                          ? 'border-emerald-600/45 dark:border-emerald-500/45 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
                          : 'border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#0c111d] text-slate-700 dark:text-slate-300 hover:border-slate-900/25 dark:hover:border-white/20'
                      }`}
                    >
                      <span className="text-xs font-semibold">{t.source.uploadModeOriginal}</span>
                      <span className="mt-0.5 text-[11px] leading-snug text-slate-600 dark:text-slate-400">
                        {t.source.uploadModeOriginalDesc}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy || !compressionSupported}
                      onClick={() => setCompressBeforeUpload(true)}
                      className={`flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                        compressBeforeUpload
                          ? 'border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 text-slate-900 dark:text-slate-100'
                          : 'border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#0c111d] text-slate-700 dark:text-slate-300 hover:border-slate-900/25 dark:hover:border-white/20'
                      }`}
                    >
                      <span className="text-xs font-semibold">{t.source.uploadModeCompress}</span>
                      <span className="mt-0.5 text-[11px] leading-snug text-slate-600 dark:text-slate-400">
                        {t.source.uploadModeCompressDesc}
                      </span>
                    </button>
                  </div>

                  {compressBeforeUpload ? (
                    <p className="text-[11px] leading-snug text-amber-800 dark:text-amber-200/90">
                      {t.source.compressSpeedNote}
                    </p>
                  ) : (
                    videoFile.size > 30 * 1024 * 1024 && (
                      <p className="text-[11px] leading-snug text-emerald-800 dark:text-emerald-300/90">
                        {t.source.largeFileChunkNote}
                      </p>
                    )
                  )}
                </div>
              )}

              {/* Optional cookies.txt */}
              <div className="border-t border-slate-900/10 dark:border-white/[0.07] pt-3">
                <button
                  type="button"
                  onClick={() => setShowCookies((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 transition-colors cursor-pointer"
                >
                  {showCookies ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <Cookie className="h-3.5 w-3.5 shrink-0" />
                  <span className="text-left">{t.source.cookiesToggle}</span>
                </button>

                {showCookies && (
                  <div className="studio-inset mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5">
                    <input
                      ref={cookiesInputRef}
                      type="file"
                      accept=".txt"
                      className="hidden"
                      onChange={(e) => setCookiesFile(e.target.files?.[0] || null)}
                    />
                    <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-600 dark:text-slate-400">
                      {cookiesFile ? cookiesFile.name : t.source.cookiesEmpty}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => cookiesInputRef.current?.click()}
                        className="rounded-lg border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#121826] px-2.5 py-1 text-xs text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        {t.common.choose}
                      </button>
                      {cookiesFile && (
                        <button
                          type="button"
                          onClick={() => setCookiesFile(null)}
                          className="rounded-lg px-2 py-1 text-xs text-rose-600 dark:text-rose-400 hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.06] cursor-pointer"
                        >
                          {t.common.delete}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: JSON Direct OR AI Auto */}
            <div className="flex flex-col justify-between space-y-4 lg:col-span-7 min-w-0">
              {mode === 'json_direct' ? (
                <>
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="json-segments-input"
                        className="text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        {t.source.jsonLabel}
                      </label>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCopyGeminiPrompt()}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                            promptCopied
                              ? 'border-emerald-600/40 dark:border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                              : 'border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 text-slate-900 dark:text-slate-100 hover:bg-[#d4a853]/20'
                          }`}
                        >
                          {promptCopied ? (
                            <Check className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <Copy className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span>{promptCopied ? t.source.promptCopied : t.source.copyPrompt}</span>
                        </button>

                        <input
                          ref={jsonInputRef}
                          type="file"
                          accept=".json,.txt"
                          className="hidden"
                          onChange={(e) => {
                            void handleJsonFileUpload(e.target.files?.[0]);
                            e.target.value = '';
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => jsonInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#080b12] px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-slate-900/25 dark:hover:border-white/20 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors cursor-pointer"
                        >
                          <Upload className="h-3.5 w-3.5 shrink-0" />
                          <span>{t.source.uploadJson}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setSegmentsJson(SAMPLE_SEGMENTS_JSON)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-900/10 dark:border-white/10 bg-white dark:bg-[#080b12] px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 hover:border-blue-500/40 hover:bg-blue-500/10 transition-colors cursor-pointer"
                        >
                          <FileJson className="h-3.5 w-3.5 shrink-0" />
                          <span>{t.source.sample}</span>
                        </button>

                        {segmentsJson && (
                          <button
                            type="button"
                            onClick={() => setSegmentsJson('')}
                            className="rounded-lg px-2 py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                          >
                            {t.common.clear}
                          </button>
                        )}
                      </div>
                    </div>

                    <textarea
                      id="json-segments-input"
                      value={segmentsJson}
                      onChange={(e) => setSegmentsJson(e.target.value)}
                      disabled={isBusy}
                      rows={8}
                      spellCheck={false}
                      placeholder={`{\n  "segments": [\n    { "start": 0.4, "end": 3.8, "original": "...", "text": "${targetLangSpec.sampleGreeting}", "tts_text": "${targetLangSpec.sampleGreeting}" }\n  ]\n}`}
                      className="studio-inset w-full rounded-xl p-3.5 font-mono text-xs leading-relaxed text-slate-900 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none disabled:opacity-60"
                    />

                    {parsedPreview && (
                      <div
                        className={`rounded-xl border px-3.5 py-2.5 font-mono text-xs break-words ${
                          parsedPreview.ok
                            ? 'border-emerald-600/30 dark:border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                            : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {parsedPreview.ok ? parsedPreview.summary : parsedPreview.error}
                      </div>
                    )}
                  </div>

                  <div className="space-y-3 border-t border-slate-900/10 dark:border-white/[0.07] pt-4">
                    {/* Live Readiness Checklist */}
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium ${
                          hasVideoSource
                            ? 'border-emerald-600/30 dark:border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                            : 'border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                        }`}
                      >
                        {hasVideoSource ? (
                          <Check className="h-3 w-3 shrink-0" />
                        ) : (
                          <AlertCircle className="h-3 w-3 shrink-0" />
                        )}
                        <span>{hasVideoSource ? t.source.readyVideo : t.source.missingVideo}</span>
                      </span>

                      <span
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium ${
                          hasValidJson
                            ? 'border-emerald-600/30 dark:border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                            : parsedPreview && !parsedPreview.ok
                              ? 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                              : 'border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                        }`}
                      >
                        {hasValidJson ? (
                          <Check className="h-3 w-3 shrink-0" />
                        ) : (
                          <AlertCircle className="h-3 w-3 shrink-0" />
                        )}
                        <span>
                          {hasValidJson
                            ? t.source.readyJson
                            : parsedPreview && !parsedPreview.ok
                              ? t.source.invalidJson
                              : t.source.missingJson}
                        </span>
                      </span>

                      {hasVideoSource && !hasValidJson && (
                        <button
                          type="button"
                          onClick={() => setSegmentsJson(SAMPLE_SEGMENTS_JSON)}
                          className="inline-flex items-center gap-1 rounded-lg border border-blue-500/35 bg-blue-500/10 px-2.5 py-1 font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-500/20 transition-colors cursor-pointer"
                        >
                          <FileJson className="h-3 w-3 shrink-0" />
                          <span>{t.source.insertSampleQuick}</span>
                        </button>
                      )}
                    </div>

                    <div className="flex flex-col gap-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                      <label className="inline-flex items-start sm:items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={autoRenderAfterPrepare}
                          onChange={(e) => onToggleAutoRender(e.target.checked)}
                          className="mt-0.5 sm:mt-0 h-4 w-4 shrink-0 rounded border-slate-400 dark:border-slate-600 bg-white dark:bg-[#080b12] text-[#d4a853]"
                        />
                        <span>{t.source.autoRenderLabel}</span>
                      </label>

                      <button
                        type="button"
                        disabled={!canSubmit}
                        onClick={() => void handleSubmit()}
                        className="btn-vip-gold inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold leading-snug text-center transition-all disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                      >
                        {isBusy ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                        ) : (
                          <Wand2 className="h-4 w-4 shrink-0" />
                        )}
                        <span>{t.source.prepareBtn}</span>
                      </button>
                    </div>
                  </div>
                </>
              ) : mode === 'personal_voice' ? (
                <div className="flex h-full flex-col justify-between space-y-5">
                  <div className="space-y-3.5">
                    <div className="rounded-xl border border-[#b8862d]/30 dark:border-[#d4a853]/25 bg-[#d4a853]/8 p-4 space-y-2">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        <Mic className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0" />
                        <span>
                          {uiLang === 'en'
                            ? 'Attach Your Personal Voice Directly to Video'
                            : uiLang === 'ru'
                              ? 'Наложите свой голос прямо на видео'
                              : 'თქვენი პირადი ხმის პირდაპირ ვიდეოზე მიბმა'}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                        {uiLang === 'en'
                          ? 'Load your video immediately with 0 AI cost. Next, either record live over the video, upload a full MP3/WAV voiceover track, or add timed phrases and record them one by one — with Auto-Ducking or full original mute plus Denoise & Loudnorm.'
                          : uiLang === 'ru'
                            ? 'Загрузите видео без затрат на AI. Затем запишите голос прямо поверх видео, загрузите готовый MP3/WAV или записывайте отдельные фразы — с авто-дакингом или полным отключением оригинала, шумоподавлением и нормализацией.'
                            : 'ვიდეო მომზადდება მყისიერად (0 AI ხარჯით, JSON-ის გარეშე). შემდეგ ნაბიჯში შეძლებთ ვიდეოს ყურების პარალელურად ცოცხლად ჩაწერას, მზა MP3/WAV აუდიოს მიბმას ან ცალკეული ფრაზების ჩაწერას — ორიგინალის ჩაწევით (Ducking) ან სრული გამორთვით და ხმაურის შემცირებით.'}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[11px] font-mono text-slate-600 dark:text-slate-400">
                        <span>0 AI ხარჯი</span>
                        <span aria-hidden="true">·</span>
                        <span>ვიდეო + მიკროფონი</span>
                        <span aria-hidden="true">·</span>
                        <span>MP3 / WAV / M4A</span>
                        <span aria-hidden="true">·</span>
                        <span>Ducking / Mute</span>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-3 border-t border-slate-900/10 dark:border-white/[0.07] pt-4">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`inline-flex items-center gap-1.5 font-medium ${
                          hasVideoSource
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {hasVideoSource ? (
                          <Check className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span>{hasVideoSource ? t.source.readyVideo : t.source.missingVideo}</span>
                      </span>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={!canSubmit}
                        onClick={() => void handleSubmit()}
                        className="btn-vip-gold inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold leading-snug text-center transition-all disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                      >
                        {isBusy ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                        ) : (
                          <Mic className="h-4 w-4 shrink-0" />
                        )}
                        <span>
                          {uiLang === 'en'
                            ? 'Load Video for Personal Voice'
                            : uiLang === 'ru'
                              ? 'Загрузить видео для своего голоса'
                              : 'ვიდეოს ჩატვირთვა პირადი ხმისთვის'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex h-full flex-col justify-between space-y-5">
                  <div className="space-y-4">
                    {!isCheckingHealth && !geminiReady && (
                      <div className="space-y-2.5 rounded-xl border border-amber-500/35 bg-amber-500/12 dark:bg-amber-500/10 p-3.5 text-sm text-amber-900 dark:text-amber-200">
                        <p className="break-words leading-relaxed">{t.source.geminiMissing}</p>
                        <button
                          type="button"
                          onClick={() => setMode('json_direct')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-white/80 dark:bg-[#080b12] px-3 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 hover:bg-[#d4a853]/20 transition-colors cursor-pointer"
                        >
                          <FileJson className="h-3.5 w-3.5 shrink-0" />
                          <span>{t.source.switchToReadyJson}</span>
                        </button>
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div className="min-w-0">
                        <label
                          htmlFor="source-lang-select"
                          className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          {t.source.sourceLangLabel}
                        </label>
                        <select
                          id="source-lang-select"
                          value={sourceLang}
                          onChange={(e) => setSourceLang(e.target.value)}
                          disabled={isBusy}
                          className="studio-inset w-full min-w-0 max-w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
                        >
                          {SOURCE_LANGUAGES.map((l) => (
                            <option key={l.value} value={l.value}>
                              {l.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="min-w-0">
                        <label
                          htmlFor="gemini-model-select"
                          className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
                        >
                          {t.source.modelLabel}
                        </label>
                        <select
                          id="gemini-model-select"
                          value={model}
                          onChange={(e) => setModel(e.target.value)}
                          disabled={isBusy}
                          className="studio-inset w-full min-w-0 max-w-full rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
                        >
                          {GEMINI_MODELS.map((m) => (
                            <option key={m.value} value={m.value}>
                              {m.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {t.source.aiInfoHint} ({getTargetLangDisplayName(targetLang, uiLang)})
                    </p>
                  </div>

                  <div className="space-y-3 border-t border-slate-900/10 dark:border-white/[0.07] pt-4">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium ${
                          hasVideoSource
                            ? 'border-emerald-600/30 dark:border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                            : 'border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                        }`}
                      >
                        {hasVideoSource ? (
                          <Check className="h-3 w-3 shrink-0" />
                        ) : (
                          <AlertCircle className="h-3 w-3 shrink-0" />
                        )}
                        <span>{hasVideoSource ? t.source.readyVideo : t.source.missingVideo}</span>
                      </span>

                      <span
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium ${
                          isCheckingHealth
                            ? 'border-slate-500/30 bg-slate-500/10 text-slate-700 dark:text-slate-300'
                            : geminiReady
                              ? 'border-emerald-600/30 dark:border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                              : 'border-amber-500/35 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                        }`}
                      >
                        {isCheckingHealth ? (
                          <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                        ) : geminiReady ? (
                          <Check className="h-3 w-3 shrink-0" />
                        ) : (
                          <AlertCircle className="h-3 w-3 shrink-0" />
                        )}
                        <span>
                          {isCheckingHealth
                            ? t.source.checkingServer
                            : geminiReady
                              ? t.source.readyGemini
                              : t.source.missingGemini}
                        </span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {!isCheckingHealth && !geminiReady && (
                        <button
                          type="button"
                          onClick={() => setMode('json_direct')}
                          className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl border border-slate-900/12 dark:border-white/12 bg-white dark:bg-[#080b12] px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 transition-colors cursor-pointer"
                        >
                          <FileJson className="h-3.5 w-3.5 shrink-0 text-slate-900 dark:text-slate-100" />
                          <span>{t.source.switchToReadyJson}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!canSubmit}
                        onClick={() => void handleSubmit()}
                        className="btn-vip-gold inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold leading-snug text-center transition-all disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                      >
                        {isBusy ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                        ) : (
                          <Sparkles className="h-4 w-4 shrink-0" />
                        )}
                        <span>{t.source.prepareAiBtn}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Live Chunked Upload / Compression Progress Bar */}
      {videoUploadState && videoUploadState.phase !== 'idle' && (
        <div className="border-t border-slate-900/10 dark:border-white/[0.07] bg-slate-100/90 dark:bg-[#090d16] px-4 py-3.5 sm:px-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              {(videoUploadState.phase === 'compressing' ||
                videoUploadState.phase === 'uploading' ||
                videoUploadState.phase === 'assembling') && (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#b0822a] dark:text-zinc-100" />
              )}
              <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                {videoUploadState.phase === 'compressing' && t.source.compressingVideo}
                {videoUploadState.phase === 'uploading' && t.source.uploadingVideo}
                {videoUploadState.phase === 'assembling' && t.source.assemblingVideo}
                {videoUploadState.phase === 'canceled' && t.source.uploadCanceled}
                {videoUploadState.phase === 'error' && (videoUploadState.error || submitError || t.source.uploadingVideo)}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {videoUploadState.percent}%
                {videoUploadState.totalBytes > 0 && videoUploadState.phase === 'uploading' && (
                  <span className="ml-1.5 text-[11px] font-normal text-slate-600 dark:text-slate-400">
                    {(videoUploadState.loadedBytes / (1024 * 1024)).toFixed(1)} / {(videoUploadState.totalBytes / (1024 * 1024)).toFixed(1)} მბ
                  </span>
                )}
              </span>

              {(videoUploadState.phase === 'compressing' ||
                videoUploadState.phase === 'uploading' ||
                videoUploadState.phase === 'assembling') &&
                onCancelVideoUpload && (
                  <button
                    type="button"
                    onClick={onCancelVideoUpload}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                  >
                    <X className="h-3 w-3 shrink-0" />
                    <span>{t.source.uploadCancelBtn}</span>
                  </button>
                )}

              {(videoUploadState.phase === 'error' || videoUploadState.phase === 'canceled') &&
                onRetryVideoUpload && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {compressBeforeUpload && (
                      <button
                        type="button"
                        onClick={() => {
                          setCompressBeforeUpload(false);
                          onRetryVideoUpload(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-600/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                      >
                        <Upload className="h-3 w-3 shrink-0" />
                        <span>{t.source.switchToOriginalRetry}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRetryVideoUpload(false)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 px-2.5 py-1 text-[11px] font-semibold text-slate-900 dark:text-slate-100 hover:bg-[#d4a853]/20 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3 shrink-0" />
                      <span>{t.source.uploadRetryBtn}</span>
                    </button>
                  </div>
                )}
            </div>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/[0.08]">
            <div
              className={`h-full transition-all duration-200 ${
                videoUploadState.phase === 'error'
                  ? 'bg-rose-500'
                  : videoUploadState.phase === 'canceled'
                    ? 'bg-slate-400'
                    : videoUploadState.phase === 'compressing'
                      ? 'bg-gradient-to-r from-[#b0822a] to-[#f0ce82]'
                      : 'bg-gradient-to-r from-emerald-600 to-emerald-400'
              }`}
              style={{ width: `${Math.max(2, videoUploadState.percent)}%` }}
            />
          </div>
        </div>
      )}

      {/* Inline Submit Error */}
      {(submitError || job?.error) && (
        <div className="border-t border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-800 dark:text-rose-200 sm:px-6 whitespace-pre-wrap break-words">
          {submitError || job?.error}
        </div>
      )}

      {/* Progress & Studio Console Log Deck */}
      {job && (
        <div className="border-t border-slate-900/10 dark:border-white/[0.07] bg-slate-900/95 dark:bg-[#080b12]/90 px-4 py-4 sm:px-6">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-2 font-medium text-slate-200">
              <Terminal className="h-3.5 w-3.5 text-slate-900 dark:text-slate-100 shrink-0" />
              <span>{t.source.logsTitle}</span>
              <span className="text-slate-500">·</span>
              <span className="font-mono text-slate-300">
                {job.status === 'processing' && t.header.processingLive}
                {job.status === 'ready_for_render' && t.projects.statusReady}
                {job.status === 'rendering' && t.header.renderingLive}
                {job.status === 'completed' && t.projects.statusCompleted}
                {job.status === 'error' && 'Error'}
                {job.status === 'queued' && '...'}
              </span>
            </span>
            <span className="font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums">{job.progress}%</span>
          </div>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className={`h-full transition-all duration-300 ${
                job.status === 'error'
                  ? 'bg-rose-500'
                  : job.status === 'completed'
                    ? 'bg-emerald-500'
                    : 'bg-gradient-to-r from-[#c49334] to-[#f0ce82]'
              }`}
              style={{ width: `${Math.max(2, job.progress)}%` }}
            />
          </div>

          <div className="mt-3 max-h-36 overflow-y-auto overflow-x-auto rounded-xl border border-white/[0.06] bg-[#05070c] p-3 font-mono text-xs leading-relaxed text-slate-300 break-words">
            {job.logs.length === 0 ? (
              <span className="text-slate-500">იწყება ოპერაცია...</span>
            ) : (
              job.logs.map((line, i) => (
                <div
                  key={i}
                  className={
                    line.includes('შეცდომა:')
                      ? 'text-rose-400'
                      : line.includes('მზადაა!') || line.includes('წარმატებით')
                        ? 'text-emerald-400'
                        : 'text-slate-300'
                  }
                >
                  {line}
                </div>
              ))
            )}
            <div ref={logsEndRef} />
          </div>
        </div>
      )}
    </section>
  );
}
