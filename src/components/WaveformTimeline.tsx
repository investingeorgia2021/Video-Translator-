import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ZoomIn,
  ZoomOut,
  Scissors,
  Merge,
  VolumeX,
  Volume2,
  Bookmark,
} from 'lucide-react';
import {
  formatTimecode,
  type Segment,
  type SpeakerChannel,
  type TimelineMarker,
} from '../shared/dubsync';

interface WaveformTimelineProps {
  segments: Segment[];
  speakerChannels: SpeakerChannel[];
  durationSec: number;
  currentTime: number;
  audioUrl?: string | null;
  markers?: TimelineMarker[];
  mutedSegmentIds?: Set<number>;
  onSeek: (timeSec: number) => void;
  onChangeSegments: (next: Segment[]) => void;
  onToggleMuteSegment?: (segId: number) => void;
  onAddMarker?: (timeSec: number) => void;
  onNotify?: (msg: string) => void;
  title?: string;
}

type DragMode =
  | { kind: 'move'; segId: number; startX: number; origStart: number; origEnd: number }
  | { kind: 'resize-left'; segId: number; startX: number; origStart: number; origEnd: number }
  | { kind: 'resize-right'; segId: number; startX: number; origStart: number; origEnd: number }
  | { kind: 'scrub'; startX: number };

const BASE_PX_PER_SEC = 72;

export const WaveformTimeline: React.FC<WaveformTimelineProps> = ({
  segments,
  speakerChannels,
  durationSec,
  currentTime,
  audioUrl,
  markers = [],
  mutedSegmentIds,
  onSeek,
  onChangeSegments,
  onToggleMuteSegment,
  onAddMarker,
  onNotify,
  title = 'ვიზუალური ტაიმლაინი (Waveform)',
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [zoom, setZoom] = useState(1.2);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [dragState, setDragState] = useState<DragMode | null>(null);

  const effectiveDuration = useMemo(() => {
    const maxSegEnd = segments.reduce((m, s) => Math.max(m, s.end), 0);
    return Math.max(5, durationSec || 0, maxSegEnd + 1);
  }, [durationSec, segments]);

  const pxPerSec = BASE_PX_PER_SEC * zoom;
  const totalWidth = Math.max(640, Math.round(effectiveDuration * pxPerSec));

  // Decode real waveform peaks from audioUrl if available
  useEffect(() => {
    if (!audioUrl) {
      setPeaks([]);
      return;
    }
    let cancelled = false;
    const decode = async () => {
      try {
        const res = await fetch(audioUrl);
        if (!res.ok) return;
        const arr = await res.arrayBuffer();
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        try {
          const decoded = await ctx.decodeAudioData(arr.slice(0));
          const ch = decoded.getChannelData(0);
          const buckets = Math.min(1800, Math.max(120, Math.floor(decoded.duration * 25)));
          const blockSize = Math.max(1, Math.floor(ch.length / buckets));
          const nextPeaks: number[] = [];
          for (let i = 0; i < buckets; i++) {
            let max = 0;
            const start = i * blockSize;
            const end = Math.min(ch.length, start + blockSize);
            for (let j = start; j < end; j += Math.max(1, Math.floor(blockSize / 64))) {
              const v = Math.abs(ch[j]);
              if (v > max) max = v;
            }
            nextPeaks.push(max);
          }
          if (!cancelled) setPeaks(nextPeaks);
        } finally {
          void ctx.close().catch(() => {});
        }
      } catch {
        if (!cancelled) setPeaks([]);
      }
    };
    void decode();
    return () => {
      cancelled = true;
    };
  }, [audioUrl]);

  // Draw waveform canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const height = 44;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const drawWidth = Math.min(totalWidth, 4096);
    canvas.width = drawWidth * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, drawWidth, height);

    const isDark = document.documentElement.classList.contains('dark');
    const barActive = isDark ? 'rgba(232, 196, 116, 0.55)' : 'rgba(184, 134, 45, 0.45)';
    const barIdle = isDark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(100, 92, 78, 0.20)';
    const midY = height / 2;

    if (peaks.length > 0) {
      const step = drawWidth / peaks.length;
      const playheadRatio = Math.min(1, Math.max(0, currentTime / effectiveDuration));
      for (let i = 0; i < peaks.length; i++) {
        const amp = Math.max(0.08, peaks[i]);
        const h = amp * (height - 8);
        const x = i * step;
        ctx.fillStyle = i / peaks.length <= playheadRatio ? barActive : barIdle;
        ctx.fillRect(x, midY - h / 2, Math.max(1.5, step - 1), h);
      }
    } else {
      // Subtle center baseline when raw audio isn't decoded yet
      ctx.fillStyle = barIdle;
      ctx.fillRect(0, midY - 0.5, drawWidth, 1);
    }
  }, [peaks, totalWidth, currentTime, effectiveDuration]);

  // Global drag listeners for smooth block move / resize / playhead scrub
  useEffect(() => {
    if (!dragState) return;
    const handleMove = (e: PointerEvent) => {
      if (dragState.kind === 'scrub') {
        const container = scrollRef.current;
        if (!container) return;
        const rect = container.getBoundingClientRect();
        const x = e.clientX - rect.left + container.scrollLeft;
        const nextTime = Math.max(0, Math.min(effectiveDuration, x / pxPerSec));
        onSeek(nextTime);
        return;
      }

      const deltaSec = (e.clientX - dragState.startX) / pxPerSec;
      const next = segments.map((s) => {
        if (s.id !== dragState.segId) return s;
        if (dragState.kind === 'move') {
          const dur = Math.max(0.25, dragState.origEnd - dragState.origStart);
          const newStart = Math.max(0, Number((dragState.origStart + deltaSec).toFixed(2)));
          return { ...s, start: newStart, end: Number((newStart + dur).toFixed(2)) };
        }
        if (dragState.kind === 'resize-left') {
          const newStart = Math.max(
            0,
            Math.min(dragState.origEnd - 0.25, Number((dragState.origStart + deltaSec).toFixed(2))),
          );
          return { ...s, start: newStart };
        }
        const newEnd = Math.max(
          dragState.origStart + 0.25,
          Number((dragState.origEnd + deltaSec).toFixed(2)),
        );
        return { ...s, end: newEnd };
      });
      onChangeSegments(next);
    };
    const handleUp = () => setDragState(null);
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [dragState, pxPerSec, segments, effectiveDuration, onChangeSegments, onSeek]);

  const handleSplitAtPlayhead = () => {
    const target =
      segments.find((s) => currentTime > s.start + 0.2 && currentTime < s.end - 0.2) ||
      segments.find((s) => s.id === selectedId);
    if (!target) {
      onNotify?.('დააყენეთ პლეიჰედი ფრაზის შიგნით ან აირჩიეთ ფრაზა გასაყოფად.');
      return;
    }
    const splitTime =
      currentTime > target.start + 0.2 && currentTime < target.end - 0.2
        ? Number(currentTime.toFixed(2))
        : Number(((target.start + target.end) / 2).toFixed(2));

    const words = target.text.trim().split(/\s+/);
    const half = Math.max(1, Math.floor(words.length / 2));
    const partA = words.slice(0, half).join(' ');
    const partB = words.slice(half).join(' ') || partA;

    const next = segments
      .filter((s) => s.id !== target.id)
      .concat([
        { ...target, end: splitTime, text: partA, tts_text: partA },
        { ...target, id: 0, start: splitTime, text: partB, tts_text: partB },
      ])
      .sort((a, b) => a.start - b.start)
      .map((s, idx) => ({ ...s, id: idx + 1 }));

    onChangeSegments(next);
    onNotify?.(`ფრაზა #${target.id} გაიყო ${formatTimecode(splitTime)}-ზე.`);
  };

  const handleMergeWithNext = () => {
    if (segments.length < 2) return;
    const sorted = segments.slice().sort((a, b) => a.start - b.start);
    const idx =
      selectedId !== null
        ? sorted.findIndex((s) => s.id === selectedId)
        : sorted.findIndex((s) => currentTime >= s.start && currentTime <= s.end);
    if (idx < 0 || idx >= sorted.length - 1) {
      onNotify?.('აირჩიეთ ფრაზა (არა ბოლო), რომ შეუერთოთ შემდეგს.');
      return;
    }
    const a = sorted[idx];
    const b = sorted[idx + 1];
    const merged: Segment = {
      ...a,
      end: Math.max(a.end, b.end),
      original: [a.original, b.original].filter(Boolean).join(' '),
      text: `${a.text} ${b.text}`.replace(/\s+/g, ' ').trim(),
      tts_text: `${a.tts_text || a.text} ${b.tts_text || b.text}`.replace(/\s+/g, ' ').trim(),
    };
    const next = sorted
      .filter((_, i) => i !== idx && i !== idx + 1)
      .concat(merged)
      .sort((x, y) => x.start - y.start)
      .map((s, i) => ({ ...s, id: i + 1 }));
    onChangeSegments(next);
    onNotify?.(`ფრაზები #${a.id} და #${b.id} გაერთიანდა.`);
  };

  const rulerStepSec = zoom >= 2.5 ? 1 : zoom >= 1.1 ? 2 : 5;
  const ticks: number[] = [];
  for (let t = 0; t <= effectiveDuration; t += rulerStepSec) {
    ticks.push(t);
  }

  const getChannelColor = (channelId?: string) => {
    const ch = speakerChannels.find((c) => c.id === (channelId || speakerChannels[0]?.id));
    return ch?.color || '#d4a853';
  };

  const selectedSeg = segments.find((s) => s.id === selectedId) || null;
  const isSelectedMuted = selectedSeg ? Boolean(mutedSegmentIds?.has(selectedSeg.id)) : false;

  return (
    <section className="studio-panel rounded-2xl overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-[#e5dfd3] dark:border-[#1c2332] bg-[#faf8f3]/80 dark:bg-[#080c14]">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-xs font-bold text-[#14171f] dark:text-[#f2efe9] truncate">
            {title}
          </span>
          <span className="font-mono text-[11px] tabular-nums text-[#855c12] dark:text-[#e8c474]">
            {formatTimecode(currentTime)} / {formatTimecode(effectiveDuration)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleSplitAtPlayhead}
            className="inline-flex items-center gap-1 rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#0a0f18] px-2.5 py-1 text-[11px] font-medium text-[#2d2922] dark:text-[#d7dce7] hover:border-[#d4a853] cursor-pointer"
            title="გაყავით ფრაზა პლეიჰედზე"
          >
            <Scissors className="w-3 h-3" />
            გაყოფა
          </button>
          <button
            type="button"
            onClick={handleMergeWithNext}
            className="inline-flex items-center gap-1 rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#0a0f18] px-2.5 py-1 text-[11px] font-medium text-[#2d2922] dark:text-[#d7dce7] hover:border-[#d4a853] cursor-pointer"
            title="შეუერთეთ არჩეული ფრაზა შემდეგს"
          >
            <Merge className="w-3 h-3" />
            შეერთება
          </button>
          {onToggleMuteSegment && selectedSeg && (
            <button
              type="button"
              onClick={() => onToggleMuteSegment(selectedSeg.id)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                isSelectedMuted
                  ? 'border-rose-500/50 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                  : 'border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#0a0f18] text-[#2d2922] dark:text-[#d7dce7] hover:border-[#d4a853]'
              }`}
              title="ფრაზის ჩახშობა/ჩართვა"
            >
              {isSelectedMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
              {isSelectedMuted ? 'ჩართვა' : 'Mute'}
            </button>
          )}
          {onAddMarker && (
            <button
              type="button"
              onClick={() => onAddMarker(currentTime)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#0a0f18] px-2 py-1 text-[11px] font-medium text-[#2d2922] dark:text-[#d7dce7] hover:border-[#d4a853] cursor-pointer"
              title="მარკერის დამატება ამ დროზე"
            >
              <Bookmark className="w-3 h-3" />
            </button>
          )}
          <div className="flex items-center gap-0.5 rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#0a0f18] p-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.3).toFixed(2))))}
              className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/5 text-[#55504a] dark:text-[#9ca3b5] cursor-pointer"
              aria-label="დაპატარავება"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-1.5 font-mono text-[10px] tabular-nums text-[#69635a] dark:text-[#8d94a5]">
              {zoom.toFixed(1)}×
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(5, Number((z + 0.3).toFixed(2))))}
              className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/5 text-[#55504a] dark:text-[#9ca3b5] cursor-pointer"
              aria-label="გადიდება"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable track */}
      <div
        ref={scrollRef}
        className="overflow-x-auto bg-[#f4f0e7] dark:bg-[#06090f] select-none"
      >
        <div
          className="relative"
          style={{ width: `${totalWidth}px`, minHeight: '132px' }}
        >
          {/* Time Ruler (click/drag to scrub) */}
          <div
            onPointerDown={(e) => {
              const container = scrollRef.current;
              if (!container) return;
              const rect = container.getBoundingClientRect();
              const x = e.clientX - rect.left + container.scrollLeft;
              onSeek(Math.max(0, Math.min(effectiveDuration, x / pxPerSec)));
              setDragState({ kind: 'scrub', startX: e.clientX });
            }}
            className="relative h-7 border-b border-[#dfd7c8] dark:border-[#1a2232] bg-[#ece6da] dark:bg-[#0a0f18] cursor-ew-resize"
          >
            {ticks.map((t) => (
              <div
                key={t}
                className="absolute top-0 bottom-0 border-l border-[#cfc6b5] dark:border-[#242c3e] pl-1 pt-0.5 text-[10px] font-mono tabular-nums text-[#69635a] dark:text-[#7c8498]"
                style={{ left: `${t * pxPerSec}px` }}
              >
                {formatTimecode(t).slice(0, 5)}
              </div>
            ))}
          </div>

          {/* Waveform Layer */}
          <div className="relative h-11 border-b border-[#e5dfd3] dark:border-[#141a28]">
            <canvas
              ref={canvasRef}
              style={{ width: `${totalWidth}px`, height: '44px' }}
              className="block"
            />
          </div>

          {/* Phrase Blocks Lane */}
          <div className="relative h-14">
            {segments.map((seg) => {
              const left = seg.start * pxPerSec;
              const width = Math.max(26, (seg.end - seg.start) * pxPerSec);
              const color = getChannelColor(seg.channelId);
              const isSelected = selectedId === seg.id;
              const isMuted = Boolean(mutedSegmentIds?.has(seg.id));

              return (
                <div
                  key={seg.id}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setSelectedId(seg.id);
                    onSeek(seg.start);
                    setDragState({
                      kind: 'move',
                      segId: seg.id,
                      startX: e.clientX,
                      origStart: seg.start,
                      origEnd: seg.end,
                    });
                  }}
                  style={{
                    left: `${left}px`,
                    width: `${width}px`,
                    borderColor: isSelected ? '#f4d794' : color,
                    backgroundColor: isMuted ? 'rgba(100,116,139,0.22)' : `${color}28`,
                  }}
                  className={`group absolute top-2 bottom-2 rounded-lg border-2 flex items-center overflow-hidden cursor-grab active:cursor-grabbing transition-shadow ${
                    isSelected ? 'z-20 shadow-[0_0_0_2px_rgba(232,196,116,0.4)]' : 'z-10'
                  } ${isMuted ? 'opacity-55 line-through' : ''}`}
                  title={`#${seg.id} · ${formatTimecode(seg.start)}–${formatTimecode(seg.end)} · ${seg.text}`}
                >
                  {/* Left resize handle */}
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelectedId(seg.id);
                      setDragState({
                        kind: 'resize-left',
                        segId: seg.id,
                        startX: e.clientX,
                        origStart: seg.start,
                        origEnd: seg.end,
                      });
                    }}
                    className="w-2 h-full cursor-col-resize hover:bg-white/30 shrink-0"
                  />
                  <span className="px-1.5 text-[11px] font-medium text-[#14171f] dark:text-[#f2efe9] truncate flex-1 pointer-events-none">
                    <span className="font-mono text-[10px] opacity-75 mr-1">#{seg.id}</span>
                    {seg.text}
                  </span>
                  {/* Right resize handle */}
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelectedId(seg.id);
                      setDragState({
                        kind: 'resize-right',
                        segId: seg.id,
                        startX: e.clientX,
                        origStart: seg.start,
                        origEnd: seg.end,
                      });
                    }}
                    className="w-2 h-full cursor-col-resize hover:bg-white/30 shrink-0"
                  />
                </div>
              );
            })}
          </div>

          {/* Markers */}
          {markers.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onSeek(m.timeSec)}
              style={{ left: `${m.timeSec * pxPerSec}px` }}
              className="absolute top-0 z-30 -translate-x-1/2 px-1 py-0.5 rounded-b text-[9px] font-bold bg-[#d4a853] text-[#0b0e15] shadow cursor-pointer"
              title={`${m.label} (${formatTimecode(m.timeSec)})`}
            >
              {m.kind === 'sfx' ? 'SFX' : m.kind === 'recording' ? 'MIC' : '•'}
            </button>
          ))}

          {/* Synced Playhead */}
          <div
            className="pointer-events-none absolute top-0 bottom-0 z-30 w-0.5 bg-[#b8862d] dark:bg-[#f4d794] shadow-[0_0_8px_rgba(232,196,116,0.9)]"
            style={{ left: `${Math.min(totalWidth, Math.max(0, currentTime * pxPerSec))}px` }}
          >
            <div className="w-2.5 h-2.5 -ml-[4px] rounded-b-sm bg-[#b8862d] dark:bg-[#f4d794]" />
          </div>
        </div>
      </div>
    </section>
  );
};
