import {
  AlertTriangle,
  ArrowLeftRight,
  Captions,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileAudio,
  FileJson,
  FileText,
  Film,
  Loader2,
  Music,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getUiText } from '../i18n/translations';
import {
  formatTimecode,
  type JobStatusResponse,
  type SubtitleBurnPosition,
  type SubtitleBurnSize,
  type SubtitleBurnStyle,
  type UiLanguageCode,
} from '../shared/dubsync';
import {
  HttpError,
  fetchMediaBlobChunked,
  isSessionCheckError,
} from '../utils/safeFetch';

interface StepResultCardProps {
  job: JobStatusResponse;
  isOpen: boolean;
  onToggleOpen: () => void;
  uiLang: UiLanguageCode;
}

function describeMediaErrorCode(code: number | undefined): string {
  switch (code) {
    case 1:
      return 'MEDIA_ERR_ABORTED (1)';
    case 2:
      return 'MEDIA_ERR_NETWORK (2)';
    case 3:
      return 'MEDIA_ERR_DECODE (3)';
    case 4:
      return 'MEDIA_ERR_SRC_NOT_SUPPORTED (4)';
    default:
      return 'MEDIA_ERR_UNKNOWN';
  }
}

export function StepResultCard({
  job,
  isOpen,
  onToggleOpen,
  uiLang,
}: StepResultCardProps) {
  const t = getUiText(uiLang);
  const langTag = job.targetLang || 'ka';
  const cacheKey = job.renderCompletedAt || 1;
  const mp4StreamUrl = `/api/file/${job.jobId}/mp4?v=${cacheKey}`;
  const sourceStreamUrl = `/api/file/${job.jobId}/source?v=${cacheKey}`;
  const vttTrackUrl = `/api/file/${job.jobId}/vtt?v=${cacheKey}`;

  const videoRef = useRef<HTMLVideoElement>(null);
  const pendingSeekRef = useRef<{ time: number; playing: boolean } | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const fallbackAbortRef = useRef<AbortController | null>(null);
  const fallbackAttemptedRef = useRef<Record<string, boolean>>({});

  const [abMode, setAbMode] = useState<'dubbed' | 'original'>('dubbed');
  const [blobSrc, setBlobSrc] = useState<string | null>(null);
  const [fallbackLoading, setFallbackLoading] = useState(false);
  const [fallbackProgress, setFallbackProgress] = useState<number>(0);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [serverErrorDetail, setServerErrorDetail] = useState<string | null>(null);

  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<number>(0);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [burnSize, setBurnSize] = useState<SubtitleBurnSize>('medium');
  const [burnPos, setBurnPos] = useState<SubtitleBurnPosition>('bottom');
  const [burnStyle, setBurnStyle] = useState<SubtitleBurnStyle>('outline');

  const directSrc = abMode === 'dubbed' ? mp4StreamUrl : sourceStreamUrl;
  const activeVideoSrc = blobSrc || directSrc;

  // Revoke any active Blob URL and cancel pending chunk fetches when job, render, or A/B stream changes
  useEffect(() => {
    if (fallbackAbortRef.current) {
      fallbackAbortRef.current.abort();
      fallbackAbortRef.current = null;
    }
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
    setBlobSrc(null);
    setFallbackLoading(false);
    setFallbackProgress(0);
    setPlayerError(null);
    setServerErrorDetail(null);
  }, [job.jobId, cacheKey, abMode]);

  // Reset per-URL fallback guard when a new render completes
  useEffect(() => {
    fallbackAttemptedRef.current = {};
    setDownloadError(null);
  }, [job.jobId, cacheKey]);

  // Ensure Blob URL & in-flight fallback request are cleaned up on unmount
  useEffect(() => {
    return () => {
      if (fallbackAbortRef.current) {
        fallbackAbortRef.current.abort();
        fallbackAbortRef.current = null;
      }
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, []);

  // Explicitly reload the <video> element when the active src changes (prevents 0:00 stalls on mobile Chrome)
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !activeVideoSrc) return;
    el.load();
  }, [activeVideoSrc]);

  const handleSwitchAb = (nextMode: 'dubbed' | 'original') => {
    if (nextMode === abMode) return;
    const vid = videoRef.current;
    pendingSeekRef.current = {
      time: vid && Number.isFinite(vid.currentTime) ? vid.currentTime : 0,
      playing: Boolean(vid && !vid.paused),
    };
    setAbMode(nextMode);
  };

  const handleVideoLoadedMetadata = () => {
    setPlayerError(null);
    setServerErrorDetail(null);
    const el = videoRef.current;
    const pending = pendingSeekRef.current;
    if (!el || !pending) return;
    pendingSeekRef.current = null;
    try {
      const targetTime =
        Number.isFinite(el.duration) && el.duration > 0
          ? Math.min(pending.time, Math.max(0, el.duration - 0.05))
          : pending.time;
      el.currentTime = targetTime;
      if (pending.playing) {
        void el.play().catch(() => {});
      }
    } catch {
      // Ignore seek race on initial load
    }
  };

  const loadVideoViaBlobFallback = async (streamUrl: string, mediaErrLabel: string) => {
    if (fallbackAbortRef.current) {
      fallbackAbortRef.current.abort();
    }
    const controller = new AbortController();
    fallbackAbortRef.current = controller;

    setFallbackLoading(true);
    setFallbackProgress(0);
    setPlayerError(null);
    setServerErrorDetail(null);

    try {
      const blob = await fetchMediaBlobChunked(streamUrl, {
        fallbackMime: 'video/mp4',
        signal: controller.signal,
        onProgress: (pct) => setFallbackProgress(pct),
      });

      if (controller.signal.aborted) return;

      if (blob.size < 4096) {
        setPlayerError(`Empty media payload (${blob.size} B) · ${mediaErrLabel}`);
        return;
      }

      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
      }
      const nextBlobUrl = URL.createObjectURL(
        blob.type && blob.type.startsWith('video/')
          ? blob
          : new Blob([blob], { type: 'video/mp4' }),
      );
      blobUrlRef.current = nextBlobUrl;
      setBlobSrc(nextBlobUrl);
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err instanceof HttpError) {
        setPlayerError(`HTTP ${err.status} · ${mediaErrLabel}`);
        if (err.message && err.message !== `HTTP ${err.status}`) {
          setServerErrorDetail(err.message.slice(0, 320));
        }
      } else if (isSessionCheckError(err)) {
        setPlayerError(`Cookie check · ${mediaErrLabel}`);
        setServerErrorDetail(err instanceof Error ? err.message : '');
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        setPlayerError(`${msg} · ${mediaErrLabel}`);
      }
    } finally {
      if (fallbackAbortRef.current === controller) {
        fallbackAbortRef.current = null;
        setFallbackLoading(false);
      }
    }
  };

  const handleVideoError = () => {
    const el = videoRef.current;
    const mediaErrLabel = describeMediaErrorCode(el?.error?.code);

    // If we haven't tried the chunked Blob fallback for this stream URL yet, run it automatically
    if (!blobSrc && !fallbackAttemptedRef.current[directSrc]) {
      fallbackAttemptedRef.current[directSrc] = true;
      void loadVideoViaBlobFallback(directSrc, mediaErrLabel);
      return;
    }

    setPlayerError(mediaErrLabel);
  };

  const handleManualRetry = () => {
    delete fallbackAttemptedRef.current[directSrc];
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
    setBlobSrc(null);
    setPlayerError(null);
    setServerErrorDetail(null);
    void loadVideoViaBlobFallback(directSrc, 'MANUAL_RETRY');
  };

  const handleChunkedDownload = async (
    key: string,
    url: string,
    filename: string,
    fallbackMime: string,
  ) => {
    if (downloadingKey) return;
    setDownloadingKey(key);
    setDownloadProgress(0);
    setDownloadError(null);
    try {
      const blob = await fetchMediaBlobChunked(url, {
        fallbackMime,
        onProgress: (pct) => setDownloadProgress(pct),
      });
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ფაილის ჩამოტვირთვა ვერ მოხერხდა.';
      setDownloadError(msg);
    } finally {
      setDownloadingKey(null);
      setDownloadProgress(0);
    }
  };

  const syncMetrics = useMemo(() => {
    const list = job.placedSegments;
    if (!list.length) {
      return { avgShiftMs: 0, maxSpeed: 1.0 };
    }
    let totalAbsShift = 0;
    let maxSpeed = 1.0;
    for (const row of list) {
      totalAbsShift += Math.abs(row.actual_start - row.orig_start);
      if (row.speed > maxSpeed) maxSpeed = row.speed;
    }
    return {
      avgShiftMs: Math.round((totalAbsShift / list.length) * 1000),
      maxSpeed,
    };
  }, [job.placedSegments]);

  const qualityLabelValue = job.videoTranscoded
    ? t.result.qualityTranscoded
    : t.result.qualityCopy;

  const secUnit = uiLang === 'en' ? 's' : uiLang === 'ru' ? 'с' : 'წმ';
  const msUnit = uiLang === 'en' ? 'ms' : uiLang === 'ru' ? 'мс' : 'მწმ';

  return (
    <section id="section-result" className="studio-panel-gold overflow-hidden rounded-2xl">
      {/* Collapsible Header */}
      <div
        className={`flex items-start justify-between gap-3 px-4 py-4 sm:px-6 sm:py-5 ${
          isOpen ? 'border-b border-slate-900/10 dark:border-white/[0.08]' : ''
        }`}
      >
        <button
          type="button"
          onClick={onToggleOpen}
          aria-expanded={isOpen}
          className="flex flex-1 min-w-0 items-start gap-3 text-left cursor-pointer group"
        >
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/15 font-mono text-xs font-semibold text-emerald-800 dark:text-emerald-300">
            04
          </span>
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight text-slate-900 dark:text-slate-50 sm:text-lg">
              <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span className="truncate">{t.result.title}</span>
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              {isOpen
                ? t.result.subtitle
                : `${t.result.readySummaryPrefix} · ${job.placedSegments.length} ${t.common.segments} · ±${syncMetrics.avgShiftMs} ${msUnit}`}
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
          {/* Real Mastering Summary Strip */}
          <div className="grid grid-cols-2 gap-4 border-b border-slate-900/10 dark:border-white/[0.06] bg-slate-100/80 dark:bg-[#080b12]/80 px-4 py-3.5 sm:grid-cols-4 sm:px-6 font-mono tabular-nums">
            <div className="min-w-0">
              <div className="text-[11px] text-slate-500">{t.result.placedLabel}</div>
              <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100 break-words">
                {job.placedSegments.length} {t.common.segments}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[11px] text-slate-500">{t.result.avgShiftLabel}</div>
              <div className="mt-0.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                ±{syncMetrics.avgShiftMs} {msUnit}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[11px] text-slate-500">{t.result.maxSpeedLabel}</div>
              <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                {syncMetrics.maxSpeed.toFixed(2)}×
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[11px] text-slate-500">{t.result.qualityLabel}</div>
              <div
                className="mt-0.5 text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug break-words"
                title={
                  job.sourceVideoCodec
                    ? `${job.sourceVideoCodec}${job.sourcePixFmt ? ` / ${job.sourcePixFmt}` : ''}`
                    : undefined
                }
              >
                {qualityLabelValue}
                {typeof job.ttsCacheHits === 'number' &&
                  job.ttsCacheHits > 0 &&
                  typeof job.ttsCacheTotal === 'number' && (
                    <span className="ml-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      · {t.result.ttsCacheLabel} {job.ttsCacheHits}/{job.ttsCacheTotal}
                    </span>
                  )}
              </div>
            </div>
          </div>

          {/* A/B Cinema Player + Download Deck */}
          <div className="grid grid-cols-1 gap-6 border-b border-slate-900/10 dark:border-white/[0.07] p-4 sm:p-6 lg:grid-cols-12 items-start">
            <div className="space-y-3 lg:col-span-7 min-w-0">
              {/* Instant A/B Compare Switch */}
              {job.hasSource && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <ArrowLeftRight className="h-3.5 w-3.5 text-slate-900 dark:text-slate-100" />
                    <span>{t.result.abCompareLabel}</span>
                  </span>

                  <div className="inline-flex max-w-full flex-wrap rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#080b12] p-0.5">
                    <button
                      type="button"
                      onClick={() => handleSwitchAb('dubbed')}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        abMode === 'dubbed'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {t.result.abDubbed}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwitchAb('original')}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        abMode === 'original'
                          ? 'bg-slate-700 text-white'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {t.result.abOriginal}
                    </button>
                  </div>
                </div>
              )}

              <div className="relative flex min-h-[200px] items-center justify-center overflow-hidden rounded-xl border border-slate-900/10 dark:border-white/[0.08] bg-black shadow-xl">
                <video
                  ref={videoRef}
                  src={activeVideoSrc}
                  controls
                  playsInline
                  preload="metadata"
                  onLoadedMetadata={handleVideoLoadedMetadata}
                  onError={handleVideoError}
                  className="max-h-[440px] w-full object-contain"
                >
                  {abMode === 'dubbed' && job.hasVtt && (
                    <track
                      kind="subtitles"
                      src={vttTrackUrl}
                      srcLang={langTag}
                      label={langTag.toUpperCase()}
                      default
                    />
                  )}
                </video>

                {fallbackLoading && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/80 px-4 text-center text-xs text-slate-200">
                    <Loader2 className="h-5 w-5 animate-spin text-slate-900 dark:text-slate-100" />
                    <span>
                      {t.result.playerFallbackLoading}
                      {fallbackProgress > 0 ? ` (${fallbackProgress}%)` : ''}
                    </span>
                  </div>
                )}
              </div>

              {playerError && (
                <div className="flex flex-col gap-2.5 rounded-xl border border-rose-500/35 bg-rose-50 dark:bg-rose-950/35 p-3.5 text-xs text-rose-900 dark:text-rose-100 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-semibold">{t.result.playerErrorTitle}</div>
                      <div className="font-mono text-rose-800 dark:text-rose-200 break-words">
                        {playerError}
                      </div>
                      {serverErrorDetail && (
                        <div className="rounded-lg border border-rose-500/25 bg-white/80 dark:bg-black/30 px-2.5 py-1.5 text-rose-900 dark:text-rose-100 break-words">
                          {serverErrorDetail}
                        </div>
                      )}
                      <div className="text-[11px] text-rose-700/85 dark:text-rose-300/80">
                        {t.result.playerErrorHint}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={fallbackLoading}
                    onClick={handleManualRetry}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-rose-500/40 bg-white dark:bg-[#080b12] px-3 py-1.5 text-xs font-semibold text-rose-800 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${fallbackLoading ? 'animate-spin' : ''}`} />
                    <span>{t.result.playerRetryBtn}</span>
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-3 lg:col-span-5 min-w-0">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t.result.downloadsTitle}
              </h3>

              {downloadError && (
                <div className="rounded-xl border border-rose-500/35 bg-rose-50 dark:bg-rose-950/35 px-3 py-2 text-xs text-rose-800 dark:text-rose-200 break-words">
                  {downloadError}
                </div>
              )}

              <div className="space-y-2.5">
                {job.hasMp4 && job.hasSrt && (
                  <button
                    type="button"
                    disabled={Boolean(downloadingKey)}
                    onClick={() =>
                      void handleChunkedDownload(
                        'mp4_subtitled',
                        `/api/file/${job.jobId}/mp4_subtitled?v=${cacheKey}`,
                        `dubbed_${langTag}_with_subs.mp4`,
                        'video/mp4',
                      )
                    }
                    className="btn-vip-emerald flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3.5 text-sm font-semibold transition-all cursor-pointer disabled:opacity-70"
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      {downloadingKey === 'mp4_subtitled' ? (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                      ) : (
                        <Captions className="h-4 w-4 shrink-0" />
                      )}
                      <span className="min-w-0 break-words text-left leading-snug">
                        {downloadingKey === 'mp4_subtitled'
                          ? downloadProgress > 0
                            ? `${t.result.dlMp4WithSubs} · ${downloadProgress}%`
                            : t.result.dlMp4Preparing
                          : t.result.dlMp4WithSubs}
                      </span>
                    </span>
                    <Download className="h-4 w-4 shrink-0" />
                  </button>
                )}

                {job.hasMp4 && (
                  <button
                    type="button"
                    disabled={Boolean(downloadingKey)}
                    onClick={() =>
                      void handleChunkedDownload(
                        'mp4',
                        mp4StreamUrl,
                        `dubbed_${langTag}.mp4`,
                        'video/mp4',
                      )
                    }
                    className={`${
                      job.hasSrt
                        ? 'studio-inset text-slate-900 dark:text-slate-100 hover:border-slate-900/25 dark:hover:border-white/20 hover:bg-slate-100 dark:hover:bg-[#101625] py-3 font-medium'
                        : 'btn-vip-emerald py-3.5 font-semibold'
                    } flex w-full items-center justify-between gap-3 rounded-xl px-4 text-sm transition-all cursor-pointer disabled:opacity-70`}
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      {downloadingKey === 'mp4' ? (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                      ) : (
                        <Film className={`h-4 w-4 shrink-0 ${job.hasSrt ? 'text-emerald-700 dark:text-emerald-400' : ''}`} />
                      )}
                      <span className="min-w-0 break-words text-left leading-snug">
                        {downloadingKey === 'mp4'
                          ? `${t.result.dlMp4NoSubs} · ${downloadProgress}%`
                          : job.hasSrt
                            ? t.result.dlMp4NoSubs
                            : t.result.dlMp4}
                      </span>
                    </span>
                    <Download className={`h-4 w-4 shrink-0 ${job.hasSrt ? 'text-slate-600 dark:text-slate-400' : ''}`} />
                  </button>
                )}

                {job.hasMp4 && job.hasSrt && (
                  <p className="px-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400 break-words">
                    {t.result.dlMp4SubsNote}
                  </p>
                )}

                {job.hasMp4 && job.placedSegments.length > 0 && (
                  <div className="rounded-xl border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                        <Sparkles className="h-3.5 w-3.5 shrink-0" />
                        <span>{t.result.burnDesignerTitle}</span>
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 font-sans text-[10px] font-bold text-white ${
                          burnStyle === 'box'
                            ? 'bg-black/75'
                            : 'bg-slate-700/80 [text-shadow:0_1px_2px_#000,0_0_2px_#000]'
                        }`}
                      >
                        ა ბ გ · {burnPos === 'top' ? t.result.burnPosTop : burnPos === 'middle' ? t.result.burnPosMiddle : t.result.burnPosBottom}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <label className="min-w-0 space-y-1 text-[10px] font-medium text-slate-600 dark:text-slate-400">
                        <span>{t.result.burnSizeLabel}</span>
                        <select
                          value={burnSize}
                          onChange={(e) => setBurnSize(e.target.value as SubtitleBurnSize)}
                          className="studio-inset w-full rounded-lg px-2 py-1 text-xs font-medium text-slate-900 dark:text-slate-100 cursor-pointer"
                        >
                          <option value="small">{t.result.burnSizeSmall}</option>
                          <option value="medium">{t.result.burnSizeMedium}</option>
                          <option value="large">{t.result.burnSizeLarge}</option>
                        </select>
                      </label>

                      <label className="min-w-0 space-y-1 text-[10px] font-medium text-slate-600 dark:text-slate-400">
                        <span>{t.result.burnPosLabel}</span>
                        <select
                          value={burnPos}
                          onChange={(e) => setBurnPos(e.target.value as SubtitleBurnPosition)}
                          className="studio-inset w-full rounded-lg px-2 py-1 text-xs font-medium text-slate-900 dark:text-slate-100 cursor-pointer"
                        >
                          <option value="bottom">{t.result.burnPosBottom}</option>
                          <option value="middle">{t.result.burnPosMiddle}</option>
                          <option value="top">{t.result.burnPosTop}</option>
                        </select>
                      </label>

                      <label className="min-w-0 space-y-1 text-[10px] font-medium text-slate-600 dark:text-slate-400">
                        <span>{t.result.burnStyleLabel}</span>
                        <select
                          value={burnStyle}
                          onChange={(e) => setBurnStyle(e.target.value as SubtitleBurnStyle)}
                          className="studio-inset w-full rounded-lg px-2 py-1 text-xs font-medium text-slate-900 dark:text-slate-100 cursor-pointer"
                        >
                          <option value="outline">{t.result.burnStyleOutline}</option>
                          <option value="box">{t.result.burnStyleBox}</option>
                        </select>
                      </label>
                    </div>

                    <button
                      type="button"
                      disabled={Boolean(downloadingKey)}
                      onClick={() =>
                        void handleChunkedDownload(
                          'mp4_burned',
                          `/api/file/${job.jobId}/mp4_burned?size=${burnSize}&pos=${burnPos}&style=${burnStyle}&v=${cacheKey}`,
                          `dubbed_${langTag}_burned.mp4`,
                          'video/mp4',
                        )
                      }
                      className="btn-vip-gold flex w-full items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-semibold transition-all cursor-pointer disabled:opacity-70"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        {downloadingKey === 'mp4_burned' ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                        ) : (
                          <Sparkles className="h-4 w-4 shrink-0" />
                        )}
                        <span className="min-w-0 break-words text-left leading-snug">
                          {downloadingKey === 'mp4_burned'
                            ? downloadProgress > 0
                              ? `${t.result.dlMp4Burned} · ${downloadProgress}%`
                              : t.result.dlMp4BurnedPreparing
                            : t.result.dlMp4Burned}
                        </span>
                      </span>
                      <Download className="h-4 w-4 shrink-0" />
                    </button>
                  </div>
                )}

                {job.hasMp3 && (
                  <button
                    type="button"
                    disabled={Boolean(downloadingKey)}
                    onClick={() =>
                      void handleChunkedDownload(
                        'mp3',
                        `/api/file/${job.jobId}/mp3?v=${cacheKey}`,
                        `dubsync_${langTag}_synced.mp3`,
                        'audio/mpeg',
                      )
                    }
                    className="studio-inset flex w-full items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 hover:border-slate-900/25 dark:hover:border-white/20 hover:bg-slate-100 dark:hover:bg-[#101625] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      {downloadingKey === 'mp3' ? (
                        <Loader2 className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0 animate-spin" />
                      ) : (
                        <FileAudio className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                      )}
                      <span className="truncate">
                        {downloadingKey === 'mp3'
                          ? `${t.result.dlMp3} · ${downloadProgress}%`
                          : t.result.dlMp3}
                      </span>
                    </span>
                    <Download className="h-4 w-4 text-slate-600 dark:text-slate-400 shrink-0" />
                  </button>
                )}

                {job.hasWav && (
                  <button
                    type="button"
                    disabled={Boolean(downloadingKey)}
                    onClick={() =>
                      void handleChunkedDownload(
                        'wav',
                        `/api/file/${job.jobId}/wav?v=${cacheKey}`,
                        `dubsync_${langTag}_synced.wav`,
                        'audio/wav',
                      )
                    }
                    className="studio-inset flex w-full items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 hover:border-slate-900/25 dark:hover:border-white/20 hover:bg-slate-100 dark:hover:bg-[#101625] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      {downloadingKey === 'wav' ? (
                        <Loader2 className="h-4 w-4 text-slate-900 dark:text-slate-100 shrink-0 animate-spin" />
                      ) : (
                        <FileAudio className="h-4 w-4 text-slate-900 dark:text-slate-100 shrink-0" />
                      )}
                      <span className="truncate">
                        {downloadingKey === 'wav'
                          ? `${t.result.dlWav} · ${downloadProgress}%`
                          : t.result.dlWav}
                      </span>
                    </span>
                    <Download className="h-4 w-4 text-slate-600 dark:text-slate-400 shrink-0" />
                  </button>
                )}

                {job.hasBgMp3 && (
                  <button
                    type="button"
                    disabled={Boolean(downloadingKey)}
                    onClick={() =>
                      void handleChunkedDownload(
                        'bg_mp3',
                        `/api/file/${job.jobId}/bg_mp3?v=${cacheKey}`,
                        'bg_music_extracted.mp3',
                        'audio/mpeg',
                      )
                    }
                    className="studio-inset flex w-full items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 hover:border-slate-900/25 dark:hover:border-white/20 hover:bg-slate-100 dark:hover:bg-[#101625] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      {downloadingKey === 'bg_mp3' ? (
                        <Loader2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0 animate-spin" />
                      ) : (
                        <Music className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                      )}
                      <span className="truncate">
                        {downloadingKey === 'bg_mp3'
                          ? `${t.result.dlBg} · ${downloadProgress}%`
                          : t.result.dlBg}
                      </span>
                    </span>
                    <Download className="h-4 w-4 text-slate-600 dark:text-slate-400 shrink-0" />
                  </button>
                )}

                {job.hasSrt && (
                  <a
                    href={`/api/file/${job.jobId}/srt?download=1`}
                    download={`dubsync_${langTag}_actual.srt`}
                    className="studio-inset flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 hover:border-slate-900/25 dark:hover:border-white/20 hover:bg-slate-100 dark:hover:bg-[#101625] transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <FileText className="h-4 w-4 text-slate-900 dark:text-slate-100 shrink-0" />
                      <span className="truncate">{t.result.dlSrt}</span>
                    </span>
                    <Download className="h-4 w-4 text-slate-600 dark:text-slate-400 shrink-0" />
                  </a>
                )}

                {job.hasAss && (
                  <a
                    href={`/api/file/${job.jobId}/ass?download=1`}
                    download={`dubsync_${langTag}_subtitles.ass`}
                    className="studio-inset flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 hover:border-slate-900/25 dark:hover:border-white/20 hover:bg-slate-100 dark:hover:bg-[#101625] transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <Captions className="h-4 w-4 text-slate-900 dark:text-slate-100 shrink-0" />
                      <span className="truncate">{t.result.dlAss}</span>
                    </span>
                    <Download className="h-4 w-4 text-slate-600 dark:text-slate-400 shrink-0" />
                  </a>
                )}

                {job.hasJson && (
                  <a
                    href={`/api/file/${job.jobId}/json?download=1`}
                    download={`dubsync_${langTag}_sync_actual.json`}
                    className="studio-inset flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 hover:border-slate-900/25 dark:hover:border-white/20 hover:bg-slate-100 dark:hover:bg-[#101625] transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <FileJson className="h-4 w-4 text-slate-600 dark:text-slate-400 shrink-0" />
                      <span className="truncate">{t.result.dlJson}</span>
                    </span>
                    <Download className="h-4 w-4 text-slate-600 dark:text-slate-400 shrink-0" />
                  </a>
                )}
              </div>
            </div>
          </div>

          {/* Sync Audit Table */}
          <div className="p-4 sm:p-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t.result.auditTitle}
              </h3>
              <span className="font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                {job.placedSegments.length} {t.common.segments} · 44.1 kHz Stereo PCM
              </span>
            </div>

            {/* Mobile Stacked Cards View */}
            <div className="studio-inset md:hidden max-h-96 overflow-y-auto rounded-xl divide-y divide-slate-900/[0.07] dark:divide-white/[0.06]">
              {job.placedSegments.map((row) => {
                const shift = row.actual_start - row.orig_start;
                const shiftColor =
                  Math.abs(shift) <= 0.15
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : Math.abs(shift) <= 0.5
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-rose-600 dark:text-rose-400';

                const nativePct = Math.round(row.native_rate ?? 0);
                const nativeLabel =
                  nativePct > 0 ? `+${nativePct}%` : nativePct < 0 ? `${nativePct}%` : '';

                const speedColor =
                  row.speed <= 1.08 && nativePct <= 10
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : row.speed <= 1.4
                      ? 'text-slate-900 dark:text-slate-100'
                      : 'text-rose-600 dark:text-rose-400';

                return (
                  <div key={row.id} className="p-3 space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        #{row.id} · {row.engine_used}
                      </span>
                      <span className="flex flex-wrap items-center gap-2">
                        <span className={shiftColor}>
                          {shift >= 0 ? `+${shift.toFixed(2)}${secUnit}` : `${shift.toFixed(2)}${secUnit}`}
                        </span>
                        <span className={speedColor}>
                          {nativeLabel ? `TTS ${nativeLabel} · ${row.speed.toFixed(2)}×` : `${row.speed.toFixed(2)}×`}
                        </span>
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
                      <span>
                        {t.result.colOrig}: {formatTimecode(row.orig_start)}–{formatTimecode(row.orig_end)}
                      </span>
                      <span className="text-slate-900 dark:text-slate-100">
                        {t.result.colActual}: {formatTimecode(row.actual_start)}–{formatTimecode(row.actual_end)}
                      </span>
                    </div>
                    <p className="text-slate-800 dark:text-slate-200 leading-snug break-words">
                      {row.text}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table View */}
            <div className="studio-inset hidden md:block max-h-80 overflow-auto rounded-xl">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 border-b border-slate-900/10 dark:border-white/[0.08] bg-slate-100 dark:bg-[#0e1320] text-slate-600 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">#</th>
                    <th className="px-3 py-2.5 font-medium whitespace-nowrap">
                      {t.result.colOrig}
                    </th>
                    <th className="px-3 py-2.5 font-medium whitespace-nowrap">
                      {t.result.colActual}
                    </th>
                    <th className="px-3 py-2.5 font-medium whitespace-nowrap text-right">
                      {t.result.colShift}
                    </th>
                    <th className="px-3 py-2.5 font-medium whitespace-nowrap text-right">
                      {t.result.colSpeed}
                    </th>
                    <th className="px-3 py-2.5 font-medium whitespace-nowrap">
                      {t.result.colEngine}
                    </th>
                    <th className="px-3 py-2.5 font-medium">{t.result.colText}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-900/[0.07] dark:divide-white/[0.05]">
                  {job.placedSegments.map((row) => {
                    const shift = row.actual_start - row.orig_start;
                    const shiftColor =
                      Math.abs(shift) <= 0.15
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : Math.abs(shift) <= 0.5
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-rose-600 dark:text-rose-400';

                    const nativePct = Math.round(row.native_rate ?? 0);
                    const nativeLabel =
                      nativePct > 0 ? `+${nativePct}%` : nativePct < 0 ? `${nativePct}%` : '';

                    const speedColor =
                      row.speed <= 1.08 && nativePct <= 10
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : row.speed <= 1.4
                          ? 'text-slate-900 dark:text-slate-100'
                          : 'text-rose-600 dark:text-rose-400';

                    return (
                      <tr
                        key={row.id}
                        className="hover:bg-slate-900/[0.025] dark:hover:bg-white/[0.025]"
                      >
                        <td className="px-3 py-2 font-mono text-slate-500 tabular-nums">
                          #{row.id}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {formatTimecode(row.orig_start)}–{formatTimecode(row.orig_end)}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                          {formatTimecode(row.actual_start)}–{formatTimecode(row.actual_end)}
                        </td>
                        <td
                          className={`px-3 py-2 font-mono tabular-nums text-right whitespace-nowrap ${shiftColor}`}
                        >
                          {shift >= 0 ? `+${shift.toFixed(2)}${secUnit}` : `${shift.toFixed(2)}${secUnit}`}
                        </td>
                        <td
                          className={`px-3 py-2 font-mono tabular-nums text-right whitespace-nowrap ${speedColor}`}
                          title={
                            nativeLabel
                              ? `Edge TTS ${nativeLabel} · FFmpeg atempo ${row.speed.toFixed(2)}×`
                              : `FFmpeg atempo ${row.speed.toFixed(2)}×`
                          }
                        >
                          {nativeLabel ? (
                            <span>
                              TTS {nativeLabel} · {row.speed.toFixed(2)}×
                            </span>
                          ) : (
                            <span>{row.speed.toFixed(2)}×</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {row.engine_used}
                        </td>
                        <td
                          className="px-3 py-2 text-slate-800 dark:text-slate-200 max-w-md truncate"
                          title={row.text}
                        >
                          {row.text}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
