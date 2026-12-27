import {
  Download,
  Loader2,
  Pause,
  Play,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useGlobalAudioPlayer } from '../contexts/GlobalAudioPlayerContext';
import { formatTimecode, type ThemeMode, type UiLanguageCode } from '../shared/dubsync';

interface BottomWaveformPlayerProps {
  theme: ThemeMode;
  uiLang: UiLanguageCode;
  sidebarCollapsed: boolean;
}

const SPEED_STEPS = [0.75, 1, 1.25, 1.5];

export function BottomWaveformPlayer({
  theme,
  uiLang,
  sidebarCollapsed,
}: BottomWaveformPlayerProps) {
  const {
    currentTrack,
    abMode,
    isPlaying,
    currentTime,
    duration,
    playbackRate,
    volume,
    muted,
    waveformPeaks,
    downloadingKind,
    playerError,
    togglePlay,
    seek,
    setAbMode,
    setPlaybackRate,
    setVolume,
    toggleMute,
    closePlayer,
    downloadTrackKind,
  } = useGlobalAudioPlayer();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const trackWrapRef = useRef<HTMLDivElement | null>(null);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const effectiveDuration = Math.max(duration || currentTrack?.durationSec || 0, 0.01);
  const progressRatio = Math.max(0, Math.min(1, currentTime / effectiveDuration));

  // Draw crisp ElevenLabs monochrome bar waveform on HTML5 Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = trackWrapRef.current;
    if (!canvas || !wrap || !currentTrack) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(120, Math.floor(wrap.clientWidth));
    const height = 34;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const bars = waveformPeaks.length;
    const gap = width < 260 ? 1.5 : 2;
    const barW = Math.max(1.5, (width - gap * (bars - 1)) / bars);
    const isDark = theme === 'dark';

    const activeColor = isDark ? '#e8c474' : '#b8862d';
    const hoverColor = isDark ? '#9a7a3a' : '#d4a853';
    const idleColor = isDark ? '#1f2738' : '#dcd6c9';

    for (let i = 0; i < bars; i++) {
      const peak = waveformPeaks[i] ?? 0.25;
      const barH = Math.max(3, Math.round(peak * (height - 6)));
      const x = i * (barW + gap);
      const y = (height - barH) / 2;
      const ratio = i / Math.max(1, bars - 1);

      if (ratio <= progressRatio) {
        ctx.fillStyle = activeColor;
      } else if (hoverRatio !== null && ratio <= hoverRatio) {
        ctx.fillStyle = hoverColor;
      } else {
        ctx.fillStyle = idleColor;
      }

      const r = Math.min(barW / 2, 1.5);
      ctx.beginPath();
      ctx.roundRect(x, y, barW, barH, r);
      ctx.fill();
    }

    // Playhead indicator line with soft VIP Gold glow
    const headX = Math.max(1, Math.min(width - 1, progressRatio * width));
    ctx.save();
    ctx.shadowColor = isDark ? 'rgba(244, 215, 148, 0.75)' : 'rgba(184, 134, 45, 0.55)';
    ctx.shadowBlur = isPlaying ? 9 : 5;
    ctx.fillStyle = isDark ? '#f4d794' : '#855c12';
    ctx.fillRect(headX - 0.75, 2, 1.5, height - 4);
    ctx.restore();
  }, [waveformPeaks, progressRatio, hoverRatio, theme, currentTrack, isPlaying]);

  // Redraw on resize
  useEffect(() => {
    const wrap = trackWrapRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      // Trigger canvas redraw cleanly via hoverRatio no-op if needed
      setHoverRatio((prev) => (prev === null ? null : prev));
    });
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [currentTrack?.jobId]);

  if (!currentTrack) return null;

  const getRatioFromClientX = (clientX: number): number => {
    const wrap = trackWrapRef.current;
    if (!wrap) return 0;
    const rect = wrap.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    const ratio = getRatioFromClientX(e.clientX);
    seek(ratio * effectiveDuration);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ratio = getRatioFromClientX(e.clientX);
    setHoverRatio(ratio);
    if (isDragging) {
      seek(ratio * effectiveDuration);
    }
  };

  const handlePointerUp = () => {
    setIsDragging(false);
  };

  const cycleSpeed = () => {
    const idx = SPEED_STEPS.indexOf(playbackRate);
    const next = SPEED_STEPS[(idx + 1) % SPEED_STEPS.length];
    setPlaybackRate(next);
  };

  const activeMp3Kind: 'mix_mp3' | 'mp3' =
    abMode === 'mix' && currentTrack.hasMixMp3 ? 'mix_mp3' : 'mp3';
  const activeWavKind: 'mix_wav' | 'wav' =
    abMode === 'mix' && currentTrack.hasMixWav ? 'mix_wav' : 'wav';
  const hasAnyMp3 = currentTrack.hasMixMp3 || currentTrack.hasMp3;
  const hasAnyWav = currentTrack.hasMixWav || currentTrack.hasWav;
  const isDlMp3 = downloadingKind === `${currentTrack.jobId}:${activeMp3Kind}`;
  const isDlWav = downloadingKind === `${currentTrack.jobId}:${activeWavKind}`;

  return (
    <aside
      aria-label={uiLang === 'en' ? 'Audio player' : uiLang === 'ru' ? 'Аудиоплеер' : 'აუდიო პლეერი'}
      className={`fixed bottom-[58px] lg:bottom-0 left-0 right-0 z-40 border-t border-[#d4a853]/25 dark:border-[#d4a853]/20 bg-[#fffdf9]/95 dark:bg-[#080b12]/95 backdrop-blur-xl shadow-[0_-6px_22px_rgba(12,16,28,0.07)] dark:shadow-[0_-6px_26px_rgba(0,0,0,0.45)] transition-all duration-200 ${
        sidebarCollapsed ? 'lg:left-[68px]' : 'lg:left-[248px]'
      }`}
    >
      <div className="mx-auto flex h-[64px] max-w-[1600px] items-center gap-3 px-3 sm:px-5">
        {/* Play / Pause Button with soft VIP Gold glow */}
        <button
          type="button"
          onClick={togglePlay}
          aria-label={isPlaying ? 'Pause' : 'Play'}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-[#e8c474] to-[#c49334] text-[#0b0e15] hover:brightness-105 active:scale-95 active:shadow-[0_0_22px_rgba(232,196,116,0.75)] transition-all duration-200 cursor-pointer ${
            isPlaying
              ? 'shadow-[0_0_18px_rgba(212,168,83,0.6)] dark:shadow-[0_0_20px_rgba(232,196,116,0.65)] ring-2 ring-[#f4d794]/45'
              : 'shadow-[0_0_10px_rgba(212,168,83,0.28)]'
          }`}
        >
          {isPlaying ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="h-4 w-4 fill-current ml-0.5" />
          )}
        </button>

        {/* Track Title & Metadata */}
        <div className="hidden sm:flex min-w-[130px] max-w-[220px] flex-col justify-center shrink-0">
          <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-50">
            {currentTrack.title}
          </div>
          <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
            {playerError ? (
              <span className="text-rose-600 dark:text-rose-400">{playerError}</span>
            ) : (
              currentTrack.subtitle
            )}
          </div>
        </div>

        {/* Timecode Start */}
        <span className="hidden md:inline font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0 w-10 text-right">
          {formatTimecode(currentTime)}
        </span>

        {/* Interactive Canvas Waveform Scrubber */}
        <div className="flex min-w-0 flex-1 flex-col justify-center">
          <div className="flex sm:hidden items-center justify-between gap-2 text-[10px] mb-0.5">
            <span className="truncate font-medium text-slate-900 dark:text-slate-100">
              {currentTrack.title}
            </span>
            <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
              {formatTimecode(currentTime)} / {formatTimecode(effectiveDuration)}
            </span>
          </div>
          <div
            ref={trackWrapRef}
            role="slider"
            tabIndex={0}
            aria-label="Audio seekbar"
            aria-valuemin={0}
            aria-valuemax={Math.round(effectiveDuration)}
            aria-valuenow={Math.round(currentTime)}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => {
              setHoverRatio(null);
              setIsDragging(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') seek(currentTime + 5);
              if (e.key === 'ArrowLeft') seek(currentTime - 5);
              if (e.key === ' ') {
                e.preventDefault();
                togglePlay();
              }
            }}
            className="relative flex h-8 w-full cursor-pointer items-center touch-none select-none focus:outline-none"
          >
            <canvas ref={canvasRef} className="block h-[34px] w-full" />
          </div>
        </div>

        {/* Timecode End */}
        <span className="hidden md:inline font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0 w-10">
          {formatTimecode(effectiveDuration)}
        </span>

        {/* A/B Mix / Voice Toggle */}
        {currentTrack.hasMixMp3 && currentTrack.hasMp3 && (
          <div className="hidden xl:inline-flex items-center rounded-lg border border-slate-900/10 dark:border-[#d4a853]/18 bg-[#f0ece4] dark:bg-[#080b12] p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setAbMode('mix')}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-all duration-200 cursor-pointer active:scale-95 ${
                abMode === 'mix'
                  ? 'border border-[#d4a853]/45 bg-white dark:bg-[#d4a853]/20 text-[#7c5310] dark:text-[#f4d794] shadow-[0_0_12px_rgba(212,168,83,0.3)]'
                  : 'border border-transparent text-slate-500 dark:text-slate-400 hover:text-zinc-900 dark:hover:text-[#e8c474]'
              }`}
            >
              {uiLang === 'en' ? 'Mix' : uiLang === 'ru' ? 'Микс' : 'მიქსი'}
            </button>
            <button
              type="button"
              onClick={() => setAbMode('voice')}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-all duration-200 cursor-pointer active:scale-95 ${
                abMode === 'voice'
                  ? 'border border-[#d4a853]/45 bg-white dark:bg-[#d4a853]/20 text-[#7c5310] dark:text-[#f4d794] shadow-[0_0_12px_rgba(212,168,83,0.3)]'
                  : 'border border-transparent text-slate-500 dark:text-slate-400 hover:text-zinc-900 dark:hover:text-[#e8c474]'
              }`}
            >
              {uiLang === 'en' ? 'Voice' : uiLang === 'ru' ? 'Голос' : 'ხმა'}
            </button>
          </div>
        )}

        {/* Playback Speed */}
        <button
          type="button"
          onClick={cycleSpeed}
          title={uiLang === 'en' ? 'Playback speed' : uiLang === 'ru' ? 'Скорость' : 'დაკვრის სიჩქარე'}
          className={`hidden lg:inline-flex h-8 min-w-[42px] items-center justify-center rounded-lg border px-2 font-mono text-[11px] font-medium tabular-nums shrink-0 cursor-pointer transition-all duration-200 active:scale-95 active:shadow-[0_0_12px_rgba(212,168,83,0.35)] ${
            playbackRate !== 1
              ? 'border-[#d4a853]/50 bg-[#d4a853]/14 text-[#7c5310] dark:text-[#f4d794] shadow-[0_0_10px_rgba(212,168,83,0.25)]'
              : 'border-slate-900/10 dark:border-white/[0.08] bg-[#f8f6f1] dark:bg-[#080b12] text-slate-800 dark:text-slate-200 hover:border-[#d4a853]/40 hover:text-[#855c12] dark:hover:text-[#f4d794]'
          }`}
        >
          {playbackRate}×
        </button>

        {/* Volume */}
        <div className="hidden lg:flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute' : 'Mute'}
            className="rounded-md p-1.5 text-slate-600 dark:text-slate-400 hover:text-zinc-950 dark:hover:text-zinc-50 cursor-pointer"
          >
            {muted || volume <= 0.01 ? (
              <VolumeX className="h-4 w-4" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            aria-label="Volume"
            className="studio-range w-16 cursor-pointer"
          />
        </div>

        {/* Quick Chunked Downloads */}
        <div className="flex items-center gap-1 shrink-0">
          {hasAnyMp3 && (
            <button
              type="button"
              disabled={Boolean(downloadingKind)}
              onClick={() => void downloadTrackKind(currentTrack, activeMp3Kind)}
              title="Download MP3"
              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition-all duration-200 active:scale-95 active:shadow-[0_0_14px_rgba(212,168,83,0.4)] disabled:opacity-50 cursor-pointer ${
                isDlMp3
                  ? 'border-[#d4a853]/60 bg-[#d4a853]/18 text-[#855c12] dark:text-[#f4d794] shadow-[0_0_12px_rgba(212,168,83,0.35)]'
                  : 'border-slate-900/10 dark:border-white/[0.08] bg-[#f8f6f1] dark:bg-[#080b12] text-slate-900 dark:text-slate-100 hover:border-[#d4a853]/45 hover:text-[#855c12] dark:hover:text-[#f4d794] hover:shadow-[0_0_10px_rgba(212,168,83,0.2)]'
              }`}
            >
              {isDlMp3 ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
              ) : (
                <Download className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>MP3</span>
            </button>
          )}
          {hasAnyWav && (
            <button
              type="button"
              disabled={Boolean(downloadingKind)}
              onClick={() => void downloadTrackKind(currentTrack, activeWavKind)}
              title="Download WAV"
              className={`hidden sm:inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition-all duration-200 active:scale-95 active:shadow-[0_0_14px_rgba(212,168,83,0.4)] disabled:opacity-50 cursor-pointer ${
                isDlWav
                  ? 'border-[#d4a853]/60 bg-[#d4a853]/18 text-[#855c12] dark:text-[#f4d794] shadow-[0_0_12px_rgba(212,168,83,0.35)]'
                  : 'border-slate-900/10 dark:border-white/[0.08] bg-[#f8f6f1] dark:bg-[#080b12] text-slate-700 dark:text-slate-300 hover:border-[#d4a853]/45 hover:text-[#855c12] dark:hover:text-[#f4d794] hover:shadow-[0_0_10px_rgba(212,168,83,0.2)]'
              }`}
            >
              {isDlWav ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
              ) : (
                <Download className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>WAV</span>
            </button>
          )}
          <button
            type="button"
            onClick={closePlayer}
            title={uiLang === 'en' ? 'Close player' : uiLang === 'ru' ? 'Закрыть плеер' : 'პლეერის დახურვა'}
            aria-label="Close player"
            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-950 dark:hover:text-zinc-50 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}
