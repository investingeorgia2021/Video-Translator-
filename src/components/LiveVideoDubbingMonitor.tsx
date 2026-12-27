import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Edit3,
  Film,
  Loader2,
  Play,
  Terminal,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  formatTimecode,
  type JobStatusResponse,
  type Segment,
  type SpeakerChannel,
  type UiLanguageCode,
} from '../shared/dubsync';
import type { ClientUploadState } from '../utils/safeFetch';

interface LiveVideoDubbingMonitorProps {
  job: JobStatusResponse | null;
  localVideoUrl: string | null;
  localVideoName: string | null;
  videoUploadState: ClientUploadState;
  isSubmitting: boolean;
  segments: Segment[];
  speakerChannels: SpeakerChannel[];
  uiLang: UiLanguageCode;
  onJumpToEditor?: () => void;
  onJumpToExport?: () => void;
}

type StageState = 'pending' | 'active' | 'done' | 'error';

interface PipelineStage {
  id: 'upload' | 'transcribe' | 'translate' | 'tts' | 'mix';
  label: string;
  detail: string;
  state: StageState;
  percent?: number;
}

function computeStages(
  job: JobStatusResponse | null,
  upload: ClientUploadState,
  isSubmitting: boolean,
  hasSegments: boolean,
  uiLang: UiLanguageCode,
): PipelineStage[] {
  const isUploading =
    upload.phase === 'compressing' ||
    upload.phase === 'uploading' ||
    upload.phase === 'assembling';
  const uploadPct = Math.max(0, Math.min(100, Math.round(upload.percent || 0)));

  const logsText = (job?.logs || []).join('\n').toLowerCase();
  const status = job?.status;
  const pct = job?.progress || 0;
  const hasDubbed = Boolean(job?.hasMp4);

  const l = {
    upload:
      uiLang === 'en'
        ? 'Upload & prepare'
        : uiLang === 'ru'
          ? 'Загрузка и подготовка'
          : 'ატვირთვა და მომზადება',
    transcribe:
      uiLang === 'en'
        ? 'Speech transcription'
        : uiLang === 'ru'
          ? 'Транскрибация речи'
          : 'ტრანსკრიფცია',
    translate:
      uiLang === 'en'
        ? 'Translation & timing'
        : uiLang === 'ru'
          ? 'Перевод и тайминг'
          : 'თარგმნა და ტაიმინგი',
    tts:
      uiLang === 'en'
        ? 'Voice synthesis (TTS)'
        : uiLang === 'ru'
          ? 'Синтез голоса (TTS)'
          : 'გახმოვანება (TTS)',
    mix:
      uiLang === 'en'
        ? 'Mix, mastering & MP4'
        : uiLang === 'ru'
          ? 'Микс, мастеринг и MP4'
          : 'მიქსი და მასტერინგი',
  };

  let sUpload: StageState = 'pending';
  let sTranscribe: StageState = 'pending';
  let sTranslate: StageState = 'pending';
  let sTts: StageState = 'pending';
  let sMix: StageState = 'pending';

  if (isUploading || isSubmitting) {
    sUpload = 'active';
  } else if (upload.phase === 'error') {
    sUpload = 'error';
  } else if (job) {
    sUpload = 'done';
  }

  if (job) {
    if (status === 'completed' || hasDubbed) {
      sUpload = 'done';
      sTranscribe = 'done';
      sTranslate = 'done';
      sTts = 'done';
      sMix = 'done';
    } else if (status === 'ready_for_render') {
      sUpload = 'done';
      sTranscribe = 'done';
      sTranslate = 'done';
      sTts = 'pending';
      sMix = 'pending';
    } else if (status === 'rendering') {
      sUpload = 'done';
      sTranscribe = 'done';
      sTranslate = 'done';
      const inMix =
        pct >= 72 ||
        logsText.includes('მიქს') ||
        logsText.includes('მასტერინგ') ||
        logsText.includes('ffmpeg') ||
        logsText.includes('სუბტიტრ');
      if (inMix) {
        sTts = 'done';
        sMix = 'active';
      } else {
        sTts = 'active';
      }
    } else if (status === 'processing' || status === 'queued') {
      sUpload = 'done';
      const inTranslate =
        hasSegments ||
        pct >= 55 ||
        logsText.includes('თარგმ') ||
        logsText.includes('gemini') ||
        logsText.includes('translat');
      if (inTranslate) {
        sTranscribe = 'done';
        sTranslate = 'active';
      } else {
        sTranscribe = 'active';
      }
    } else if (status === 'error') {
      if (hasSegments || logsText.includes('tts') || logsText.includes('გახმოვან')) {
        sUpload = 'done';
        sTranscribe = 'done';
        sTranslate = 'done';
        if (logsText.includes('მიქს') || logsText.includes('ffmpeg')) {
          sTts = 'done';
          sMix = 'error';
        } else {
          sTts = 'error';
        }
      } else if (logsText.includes('თარგმ') || pct >= 50) {
        sUpload = 'done';
        sTranscribe = 'done';
        sTranslate = 'error';
      } else {
        sUpload = 'done';
        sTranscribe = 'error';
      }
    }
  }

  return [
    {
      id: 'upload',
      label: l.upload,
      detail:
        sUpload === 'active'
          ? upload.phase === 'compressing'
            ? `შეკუმშვა · ${uploadPct}%`
            : upload.phase === 'assembling'
              ? 'ფაილის შეერთება...'
              : `იტვირთება · ${uploadPct}%`
          : sUpload === 'done'
            ? 'მზადაა'
            : sUpload === 'error'
              ? 'ატვირთვის შეცდომა'
              : 'მოლოდინში',
      state: sUpload,
      percent: sUpload === 'active' ? uploadPct : undefined,
    },
    {
      id: 'transcribe',
      label: l.transcribe,
      detail:
        sTranscribe === 'active'
          ? 'აუდიოს ანალიზი...'
          : sTranscribe === 'done'
            ? 'დასრულებულია'
            : sTranscribe === 'error'
              ? 'შეცდომა'
              : 'მოლოდინში',
      state: sTranscribe,
    },
    {
      id: 'translate',
      label: l.translate,
      detail:
        sTranslate === 'active'
          ? `მუშავდება · ${Math.round(pct)}%`
          : sTranslate === 'done'
            ? hasSegments
              ? 'სინქრონი მზადაა'
              : 'დასრულებულია'
            : sTranslate === 'error'
              ? 'შეცდომა'
              : 'მოლოდინში',
      state: sTranslate,
    },
    {
      id: 'tts',
      label: l.tts,
      detail:
        sTts === 'active'
          ? `სინთეზი · ${Math.round(pct)}%`
          : sTts === 'done'
            ? 'დასრულებულია'
            : sTts === 'error'
              ? 'შეცდომა'
              : 'მოლოდინში',
      state: sTts,
    },
    {
      id: 'mix',
      label: l.mix,
      detail:
        sMix === 'active'
          ? `MP4 აწყობა · ${Math.round(pct)}%`
          : sMix === 'done'
            ? 'მასტერი მზადაა'
            : sMix === 'error'
              ? 'შეცდომა'
              : 'მოლოდინში',
      state: sMix,
    },
  ];
}

export function LiveVideoDubbingMonitor({
  job,
  localVideoUrl,
  localVideoName,
  videoUploadState,
  isSubmitting,
  segments,
  speakerChannels,
  uiLang,
  onJumpToEditor,
  onJumpToExport,
}: LiveVideoDubbingMonitorProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pendingSeekRef = useRef<{ time: number; playing: boolean } | null>(null);
  const activeRowRef = useRef<HTMLButtonElement | null>(null);

  const [abMode, setAbMode] = useState<'dubbed' | 'original'>('dubbed');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [showRawLogs, setShowRawLogs] = useState(false);

  const hasDubbedMp4 = Boolean(job?.hasMp4);
  const cacheKey = job?.renderCompletedAt || 1;

  // Auto-switch to dubbed view when a fresh render finishes
  useEffect(() => {
    if (hasDubbedMp4) {
      setAbMode('dubbed');
    } else {
      setAbMode('original');
    }
  }, [hasDubbedMp4, job?.renderCompletedAt]);

  // Determine the best live video source across the entire lifecycle
  const activeVideoSrc = useMemo(() => {
    if (hasDubbedMp4 && abMode === 'dubbed' && job) {
      return `/api/file/${encodeURIComponent(job.jobId)}/mp4?v=${cacheKey}`;
    }
    if (job?.hasSource) {
      return `/api/file/${encodeURIComponent(job.jobId)}/source?v=${cacheKey}`;
    }
    return localVideoUrl || '';
  }, [hasDubbedMp4, abMode, job, cacheKey, localVideoUrl]);

  const activeVttUrl = useMemo(() => {
    if (!job?.hasVtt || abMode !== 'dubbed') return '';
    return `/api/file/${encodeURIComponent(job.jobId)}/vtt?v=${cacheKey}`;
  }, [job?.hasVtt, job?.jobId, abMode, cacheKey]);

  const stages = useMemo(
    () => computeStages(job, videoUploadState, isSubmitting, segments.length > 0, uiLang),
    [job, videoUploadState, isSubmitting, segments.length, uiLang],
  );

  const overallPercent = useMemo(() => {
    if (job?.status === 'completed' || hasDubbedMp4) return 100;
    if (job?.status === 'ready_for_render') return 60;
    if (job?.status === 'rendering') return Math.max(62, Math.min(99, Math.round(job.progress || 65)));
    if (job?.status === 'processing' || job?.status === 'queued') {
      return Math.max(18, Math.min(58, Math.round(18 + (job.progress || 0) * 0.4)));
    }
    if (
      videoUploadState.phase === 'compressing' ||
      videoUploadState.phase === 'uploading' ||
      videoUploadState.phase === 'assembling'
    ) {
      return Math.max(2, Math.min(18, Math.round((videoUploadState.percent || 0) * 0.18)));
    }
    return 0;
  }, [job, hasDubbedMp4, videoUploadState]);

  const isWorking =
    isSubmitting ||
    videoUploadState.phase === 'compressing' ||
    videoUploadState.phase === 'uploading' ||
    videoUploadState.phase === 'assembling' ||
    job?.status === 'queued' ||
    job?.status === 'processing' ||
    job?.status === 'rendering';

  // Find currently speaking segment for live synced highlight
  const activeSegmentId = useMemo(() => {
    if (segments.length === 0) return null;
    const hit = segments.find(
      (seg) => currentTime >= seg.start - 0.1 && currentTime <= seg.end + 0.15,
    );
    return hit?.id ?? null;
  }, [segments, currentTime]);

  useEffect(() => {
    if (activeSegmentId !== null && activeRowRef.current) {
      activeRowRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeSegmentId]);

  // Don't render until user selects a video or has an active job
  if (!activeVideoSrc && !job && !isWorking) return null;

  const handleToggleAb = (nextMode: 'dubbed' | 'original') => {
    if (nextMode === abMode || (nextMode === 'dubbed' && !hasDubbedMp4)) return;
    const el = videoRef.current;
    if (el) {
      pendingSeekRef.current = {
        time: el.currentTime || 0,
        playing: !el.paused,
      };
    }
    setAbMode(nextMode);
  };

  const handleSeekTo = (sec: number) => {
    const el = videoRef.current;
    if (!el) return;
    try {
      el.currentTime = Math.max(0, sec);
      setCurrentTime(Math.max(0, sec));
      void el.play().catch(() => {});
    } catch {
      // ignore seek race
    }
  };

  const lastLogLine =
    job && job.logs && job.logs.length > 0 ? job.logs[job.logs.length - 1] : '';

  const statusHeadline = (() => {
    if (job?.status === 'completed' || hasDubbedMp4) {
      return uiLang === 'en'
        ? 'Dubbed master ready'
        : uiLang === 'ru'
          ? 'Дубляж готов'
          : 'დუბლირებული ვიდეო მზადაა';
    }
    if (job?.status === 'error' || videoUploadState.phase === 'error') {
      return uiLang === 'en'
        ? 'Processing issue'
        : uiLang === 'ru'
          ? 'Ошибка обработки'
          : 'დამუშავების შეცდომა';
    }
    if (job?.status === 'rendering') {
      return uiLang === 'en'
        ? 'Synthesizing & mixing audio'
        : uiLang === 'ru'
          ? 'Озвучка и микс аудио'
          : 'გახმოვანება და მიქსი მიმდინარეობს';
    }
    if (job?.status === 'processing' || job?.status === 'queued') {
      return uiLang === 'en'
        ? 'Analyzing & translating video'
        : uiLang === 'ru'
          ? 'Анализ и перевод видео'
          : 'ვიდეოს ანალიზი და თარგმნა';
    }
    if (job?.status === 'ready_for_render') {
      return uiLang === 'en'
        ? 'Transcript ready — review & render'
        : uiLang === 'ru'
          ? 'Текст готов — проверьте и запустите рендер'
          : 'ტექსტი მზადაა — გადაამოწმეთ და გაახმოვანეთ';
    }
    if (isWorking) {
      return uiLang === 'en'
        ? 'Uploading video...'
        : uiLang === 'ru'
          ? 'Загрузка видео...'
          : 'ვიდეო იტვირთება...';
    }
    return uiLang === 'en'
      ? 'Video preview ready'
      : uiLang === 'ru'
        ? 'Предпросмотр видео готов'
        : 'ვიდეოს წინასწარი ნახვა';
  })();

  return (
    <section className="studio-panel-gold rounded-2xl p-4 sm:p-5 space-y-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/15 text-[#855c12] dark:text-[#f4d794]">
            <Film className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                {uiLang === 'en'
                  ? 'Live Dubbing Monitor'
                  : uiLang === 'ru'
                    ? 'Живой монитор дубляжа'
                    : 'ცოცხალი დუბლირების მონიტორი'}
              </h2>
              <span className="font-mono text-[11px] text-[#9a6f1d] dark:text-[#e8c474] tabular-nums">
                {overallPercent}%
              </span>
            </div>
            <div className="truncate text-xs text-slate-500 dark:text-slate-400">
              {statusHeadline}
              {localVideoName ? ` · ${localVideoName}` : ''}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {segments.length > 0 && onJumpToEditor && (
            <button
              type="button"
              onClick={onJumpToEditor}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-900/12 dark:border-white/10 bg-white dark:bg-[#080b12] px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-[#d4a853]/50 cursor-pointer"
            >
              <Edit3 className="h-3.5 w-3.5 shrink-0" />
              <span>{uiLang === 'en' ? 'Edit lines' : 'რედაქტორი'}</span>
            </button>
          )}
          {hasDubbedMp4 && onJumpToExport && (
            <button
              type="button"
              onClick={onJumpToExport}
              className="btn-vip-emerald inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold cursor-pointer"
            >
              <span>{uiLang === 'en' ? 'Export & downloads' : 'ჩამოტვირთვა'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Main 2-Column Live Workspace: Video Monitor + 5-Stage Pipeline Tracker */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-start">
        {/* Left: Persistent Video Player + A/B Switch */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-2.5 min-w-0">
          <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-slate-900/15 dark:border-white/10 bg-[#05070c]">
            {activeVideoSrc ? (
              <video
                ref={videoRef}
                key={activeVideoSrc}
                src={activeVideoSrc}
                controls
                playsInline
                preload="metadata"
                className="h-full w-full object-contain"
                onLoadedMetadata={(e) => {
                  const el = e.currentTarget;
                  if (Number.isFinite(el.duration) && el.duration > 0) {
                    setDuration(el.duration);
                  }
                  if (pendingSeekRef.current) {
                    const { time, playing } = pendingSeekRef.current;
                    pendingSeekRef.current = null;
                    try {
                      el.currentTime = Math.max(0, time);
                    } catch {
                      // ignore
                    }
                    if (playing) {
                      void el.play().catch(() => {});
                    }
                  }
                }}
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
              >
                {activeVttUrl && (
                  <track
                    kind="subtitles"
                    src={activeVttUrl}
                    srcLang={job?.targetLang || 'ka'}
                    label="Subtitles"
                    default
                  />
                )}
              </video>
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-slate-400">
                <Loader2 className="h-7 w-7 animate-spin text-[#e8c474]" />
                <span className="text-xs">ვიდეო მზადდება...</span>
              </div>
            )}
          </div>

          {/* A/B Audio Switch + Timecodes */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 rounded-xl border border-slate-900/10 dark:border-white/[0.08] bg-slate-200/75 dark:bg-[#080b12] p-1">
              <button
                type="button"
                onClick={() => handleToggleAb('original')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                  abMode === 'original' || !hasDubbedMp4
                    ? 'bg-white dark:bg-[#182032] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <span>{uiLang === 'en' ? 'Original' : uiLang === 'ru' ? 'Оригинал' : 'ორიგინალი'}</span>
              </button>
              <button
                type="button"
                disabled={!hasDubbedMp4}
                onClick={() => handleToggleAb('dubbed')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                  !hasDubbedMp4
                    ? 'cursor-not-allowed text-slate-400 dark:text-slate-600'
                    : abMode === 'dubbed'
                      ? 'cursor-pointer bg-gradient-to-b from-[#e2ba64] to-[#c49334] text-[#0b0e15] shadow-xs'
                      : 'cursor-pointer text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <ArrowLeftRight className="h-3 w-3 shrink-0" />
                <span>{uiLang === 'en' ? 'Dubbed' : uiLang === 'ru' ? 'Дубляж' : 'დუბლირებული'}</span>
              </button>
            </div>

            <div className="flex items-center gap-2 font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums">
              <span>{formatTimecode(currentTime)}</span>
              <span>/</span>
              <span>{formatTimecode(duration || job?.duration || 0)}</span>
              {!hasDubbedMp4 && (
                <span className="hidden sm:inline text-[#9a6f1d] dark:text-[#e8c474]">
                  · {uiLang === 'en' ? 'A/B unlocks after render' : 'A/B ჩაირთვება დასრულებისას'}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Right: 5-Stage Live Pipeline Progress Tracker */}
        <div className="lg:col-span-5 xl:col-span-4 studio-inset rounded-xl p-3.5 space-y-3 min-w-0">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {uiLang === 'en'
                  ? 'Pipeline progress'
                  : uiLang === 'ru'
                    ? 'Ход обработки'
                    : 'დამუშავების ეტაპები'}
              </span>
              <span className="font-mono font-semibold text-[#9a6f1d] dark:text-[#e8c474] tabular-nums">
                {overallPercent}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-900/10 dark:bg-white/[0.07]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  job?.status === 'error' || videoUploadState.phase === 'error'
                    ? 'bg-rose-500'
                    : overallPercent >= 100
                      ? 'bg-emerald-500'
                      : 'bg-gradient-to-r from-[#c49334] to-[#f0ce82]'
                }`}
                style={{ width: `${Math.max(isWorking ? 4 : overallPercent, overallPercent)}%` }}
              />
            </div>
          </div>

          <ol className="space-y-2">
            {stages.map((stage, idx) => (
              <li
                key={stage.id}
                className={`flex items-start gap-2.5 rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                  stage.state === 'active'
                    ? 'border-[#b8862d]/45 dark:border-[#d4a853]/45 bg-[#d4a853]/12 text-slate-900 dark:text-slate-50'
                    : stage.state === 'done'
                      ? 'border-emerald-500/25 bg-emerald-500/[0.06] text-slate-800 dark:text-slate-200'
                      : stage.state === 'error'
                        ? 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-200'
                        : 'border-slate-900/5 dark:border-white/[0.05] text-slate-500 dark:text-slate-400'
                }`}
              >
                <span className="mt-0.5 shrink-0">
                  {stage.state === 'done' ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  ) : stage.state === 'active' ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#9a6f1d] dark:text-[#e8c474]" />
                  ) : stage.state === 'error' ? (
                    <AlertTriangle className="h-4 w-4 text-rose-500" />
                  ) : (
                    <Circle className="h-4 w-4 opacity-40" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium truncate">
                      {idx + 1}. {stage.label}
                    </span>
                    <span className="font-mono text-[10px] shrink-0 tabular-nums opacity-85">
                      {stage.detail}
                    </span>
                  </div>
                </div>
              </li>
            ))}
          </ol>

          {/* Latest live log status & expandable console */}
          {job?.error && (
            <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-700 dark:text-rose-300 break-words">
              {job.error}
            </div>
          )}

          {lastLogLine && (
            <div className="border-t border-slate-900/10 dark:border-white/[0.07] pt-2.5 space-y-2">
              <button
                type="button"
                onClick={() => setShowRawLogs((prev) => !prev)}
                className="flex w-full items-center justify-between gap-2 text-left text-[11px] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <Terminal className="h-3.5 w-3.5 text-[#9a6f1d] dark:text-[#e8c474] shrink-0" />
                  <span className="truncate font-mono">{lastLogLine}</span>
                </span>
                {showRawLogs ? (
                  <ChevronUp className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                )}
              </button>

              {showRawLogs && job?.logs && (
                <div className="max-h-32 overflow-y-auto rounded-lg border border-slate-900/15 dark:border-white/[0.07] bg-[#05070c] p-2.5 font-mono text-[10px] leading-relaxed text-slate-300">
                  {job.logs.map((line, i) => (
                    <div
                      key={i}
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
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Live Synchronized Transcript Strip (click any line to seek video) */}
      {segments.length > 0 && (
        <div className="border-t border-slate-900/10 dark:border-white/[0.08] pt-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {uiLang === 'en'
                ? 'Live synced transcript (click line to jump)'
                : uiLang === 'ru'
                  ? 'Синхронный текст (нажмите для перехода)'
                  : 'ცოცხალი სინქრონული ტექსტი (დააწკაპუნეთ გადასახვევად)'}
            </span>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {segments.length} ფრაზა
            </span>
          </div>

          <div className="studio-inset max-h-48 overflow-y-auto rounded-xl divide-y divide-slate-900/8 dark:divide-white/[0.05]">
            {segments.map((seg) => {
              const isCurrent = seg.id === activeSegmentId;
              const ch =
                speakerChannels.find((c) => c.id === seg.channelId) || speakerChannels[0];
              return (
                <button
                  key={seg.id}
                  ref={isCurrent ? activeRowRef : null}
                  type="button"
                  onClick={() => handleSeekTo(seg.start)}
                  className={`flex w-full items-start gap-2.5 px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                    isCurrent
                      ? 'bg-[#d4a853]/18 dark:bg-[#d4a853]/15 text-slate-950 dark:text-[#f4d794]'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-slate-500 dark:text-slate-400 shrink-0 tabular-nums w-[84px]">
                    {isCurrent && <Play className="h-2.5 w-2.5 fill-current text-[#9a6f1d] dark:text-[#e8c474]" />}
                    <span>
                      {formatTimecode(seg.start)}–{formatTimecode(seg.end)}
                    </span>
                  </span>
                  <span
                    className="mt-1.5 h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: ch?.color || '#d4a853' }}
                  />
                  <span className="min-w-0 flex-1 leading-snug break-words">
                    {seg.speaker && (
                      <strong className="mr-1.5 font-semibold text-slate-900 dark:text-slate-100">
                        {seg.speaker}:
                      </strong>
                    )}
                    <span>{seg.text || seg.tts_text}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
