import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  deleteCachedAudioBlob,
  getCachedAudioBlob,
  loadAudioHistory,
  sanitizeDownloadFilename,
  saveAudioHistory,
  saveCachedAudioBlob,
  triggerBlobDownload,
  type AudioHistoryEntry,
} from '../utils/audioSessionStore';
import { fetchMediaBlobChunked } from '../utils/safeFetch';

export interface ActiveAudioTrack {
  id: string;
  jobId: string;
  title: string;
  subtitle: string;
  durationSec: number;
  hasMp3: boolean;
  hasMixMp3: boolean;
  hasWav: boolean;
  hasMixWav: boolean;
  cachePrefix: string;
  targetLang: string;
  source: 'text_json' | 'audio_dub';
  version?: number;
}

interface GlobalAudioPlayerContextValue {
  currentTrack: ActiveAudioTrack | null;
  abMode: 'mix' | 'voice';
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  volume: number;
  muted: boolean;
  waveformPeaks: number[];
  downloadingKind: string | null;
  playerError: string | null;
  history: AudioHistoryEntry[];
  pendingRestore: AudioHistoryEntry | null;
  loadAndPlayTrack: (
    track: ActiveAudioTrack,
    opts?: { autoPlay?: boolean; preferredMode?: 'mix' | 'voice'; seekTo?: number },
  ) => void;
  togglePlay: () => void;
  seek: (sec: number) => void;
  setAbMode: (mode: 'mix' | 'voice') => void;
  setPlaybackRate: (rate: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  closePlayer: () => void;
  recordHistoryEntry: (entry: AudioHistoryEntry) => void;
  playHistoryEntry: (entry: AudioHistoryEntry) => void;
  deleteHistoryEntry: (id: string) => void;
  clearHistory: () => void;
  requestRestoreHistoryEntry: (entry: AudioHistoryEntry) => void;
  clearPendingRestore: () => void;
  downloadTrackKind: (
    track: Pick<
      ActiveAudioTrack,
      'jobId' | 'title' | 'targetLang' | 'cachePrefix'
    >,
    kind: 'mp3' | 'mix_mp3' | 'wav' | 'mix_wav',
  ) => Promise<void>;
}

const GlobalAudioPlayerContext = createContext<GlobalAudioPlayerContextValue | null>(null);

const WAVEFORM_BARS = 84;
const LAST_TRACK_KEY = 'dubsync_active_player_track_v1';

function buildDeterministicPeaks(seed: string, count = WAVEFORM_BARS): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    h ^= i * 1103515245;
    h = Math.imul(h, 2654435761);
    const n = ((h >>> 0) % 1000) / 1000;
    const envelope = 0.35 + 0.65 * Math.sin((i / Math.max(1, count - 1)) * Math.PI);
    out.push(Math.max(0.14, Math.min(0.95, (0.28 + n * 0.72) * envelope)));
  }
  return out;
}

async function computePeaksFromBlob(blob: Blob, count = WAVEFORM_BARS): Promise<number[] | null> {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    const arr = await blob.arrayBuffer();
    const ctx = new AudioCtx();
    try {
      const decoded = await ctx.decodeAudioData(arr.slice(0));
      const channel = decoded.getChannelData(0);
      const blockSize = Math.max(1, Math.floor(channel.length / count));
      const raw: number[] = [];
      let maxPeak = 0.001;
      for (let i = 0; i < count; i++) {
        const start = i * blockSize;
        const end = Math.min(channel.length, start + blockSize);
        let sum = 0;
        let peak = 0;
        const step = Math.max(1, Math.floor((end - start) / 256));
        let samples = 0;
        for (let j = start; j < end; j += step) {
          const v = Math.abs(channel[j]);
          sum += v;
          if (v > peak) peak = v;
          samples++;
        }
        const blended = samples > 0 ? (sum / samples) * 0.6 + peak * 0.4 : 0;
        raw.push(blended);
        if (blended > maxPeak) maxPeak = blended;
      }
      return raw.map((v) => Math.max(0.08, Math.min(1, v / maxPeak)));
    } finally {
      void ctx.close().catch(() => {});
    }
  } catch {
    return null;
  }
}

export function GlobalAudioPlayerProvider({
  children,
  onNotify,
}: {
  children: ReactNode;
  onNotify?: (msg: string) => void;
}) {
  const [history, setHistory] = useState<AudioHistoryEntry[]>(() => loadAudioHistory());
  const [currentTrack, setCurrentTrack] = useState<ActiveAudioTrack | null>(() => {
    try {
      const raw = localStorage.getItem(LAST_TRACK_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as ActiveAudioTrack;
    } catch {
      return null;
    }
  });
  const [abMode, setAbModeState] = useState<'mix' | 'voice'>('mix');
  const [resolvedSrc, setResolvedSrc] = useState<string>('');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRateState] = useState(1);
  const [volume, setVolumeState] = useState(0.9);
  const [muted, setMuted] = useState(false);
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>(() =>
    buildDeterministicPeaks('dubsync'),
  );
  const [downloadingKind, setDownloadingKind] = useState<string | null>(null);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<AudioHistoryEntry | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const pendingAutoPlayRef = useRef(false);
  const pendingSeekRef = useRef<number | null>(null);
  const peaksCacheRef = useRef<Map<string, number[]>>(new Map());

  // Persist current track metadata so refreshes keep the bottom bar ready
  useEffect(() => {
    try {
      if (currentTrack) {
        localStorage.setItem(LAST_TRACK_KEY, JSON.stringify(currentTrack));
      } else {
        localStorage.removeItem(LAST_TRACK_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, [currentTrack]);

  // Persist history list
  useEffect(() => {
    saveAudioHistory(history);
  }, [history]);

  // Cleanup object URL on unmount
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  // Resolve audio source (prefers IndexedDB cached blob, falls back to /api/file range URL)
  useEffect(() => {
    if (!currentTrack) {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      setResolvedSrc('');
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      return;
    }

    const kind: 'mix_mp3' | 'mp3' =
      abMode === 'mix' && currentTrack.hasMixMp3 ? 'mix_mp3' : 'mp3';
    const peakKey = `${currentTrack.jobId}:${kind}`;
    const cachedPeaks = peaksCacheRef.current.get(peakKey);
    setWaveformPeaks(cachedPeaks || buildDeterministicPeaks(peakKey));
    setDuration(currentTrack.durationSec || 0);
    setPlayerError(null);

    let cancelled = false;
    void (async () => {
      const localBlob =
        (await getCachedAudioBlob(`${currentTrack.cachePrefix}${currentTrack.jobId}:${kind}`)) ||
        (kind === 'mp3'
          ? await getCachedAudioBlob(`${currentTrack.cachePrefix}${currentTrack.jobId}:mix_mp3`)
          : await getCachedAudioBlob(`${currentTrack.cachePrefix}${currentTrack.jobId}:mp3`));

      if (cancelled) return;

      if (localBlob && localBlob.size > 0) {
        if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
        const objUrl = URL.createObjectURL(localBlob);
        objectUrlRef.current = objUrl;
        setResolvedSrc(objUrl);

        if (!cachedPeaks) {
          const decoded = await computePeaksFromBlob(localBlob);
          if (!cancelled && decoded) {
            peaksCacheRef.current.set(peakKey, decoded);
            setWaveformPeaks(decoded);
          }
        }
        return;
      }

      // Fall back to server range endpoint and opportunistically decode peaks
      const fallbackUrl = `/api/file/${encodeURIComponent(currentTrack.jobId)}/${kind}?v=${
        currentTrack.version || 1
      }`;
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      setResolvedSrc(fallbackUrl);

      // Background cache for waveform & offline persistence
      if (!cachedPeaks && currentTrack.jobId) {
        try {
          const fetched = await fetchMediaBlobChunked(
            `/api/file/${encodeURIComponent(currentTrack.jobId)}/${kind}`,
            { fallbackMime: 'audio/mpeg' },
          );
          if (cancelled) return;
          void saveCachedAudioBlob(`${currentTrack.cachePrefix}${currentTrack.jobId}:${kind}`, fetched);
          const decoded = await computePeaksFromBlob(fetched);
          if (!cancelled && decoded) {
            peaksCacheRef.current.set(peakKey, decoded);
            setWaveformPeaks(decoded);
          }
        } catch {
          // Keep deterministic waveform fallback if background fetch fails
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentTrack?.jobId, currentTrack?.version, abMode]);

  // Apply playbackRate, volume, muted to <audio>
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = playbackRate;
    el.volume = Math.max(0, Math.min(1, volume));
    el.muted = muted;
  }, [playbackRate, volume, muted, resolvedSrc]);

  const loadAndPlayTrack = useCallback(
    (
      track: ActiveAudioTrack,
      opts?: { autoPlay?: boolean; preferredMode?: 'mix' | 'voice'; seekTo?: number },
    ) => {
      const nextMode: 'mix' | 'voice' =
        opts?.preferredMode || (track.hasMixMp3 ? 'mix' : 'voice');
      pendingAutoPlayRef.current = opts?.autoPlay ?? true;
      pendingSeekRef.current = typeof opts?.seekTo === 'number' ? opts.seekTo : null;

      const sameSrc =
        currentTrack?.jobId === track.jobId &&
        currentTrack?.version === track.version &&
        abMode === nextMode;

      setCurrentTrack(track);
      setAbModeState(nextMode);
      setPlayerError(null);

      if (sameSrc && audioRef.current) {
        if (typeof opts?.seekTo === 'number') {
          try {
            audioRef.current.currentTime = Math.max(0, opts.seekTo);
          } catch {
            // ignore seek race
          }
        }
        if (opts?.autoPlay ?? true) {
          void audioRef.current.play().catch(() => {});
        }
      }
    },
    [currentTrack?.jobId, currentTrack?.version, abMode],
  );

  const togglePlay = useCallback(() => {
    const el = audioRef.current;
    if (!el || !resolvedSrc) return;
    if (el.paused) {
      void el.play().catch(() => {
        setPlayerError('აუდიოს დაკვრა ვერ მოხერხდა.');
      });
    } else {
      el.pause();
    }
  }, [resolvedSrc]);

  const seek = useCallback((sec: number) => {
    const el = audioRef.current;
    const clamped = Math.max(0, sec);
    setCurrentTime(clamped);
    if (!el) return;
    try {
      el.currentTime = Math.min(clamped, Number.isFinite(el.duration) && el.duration > 0 ? el.duration : clamped);
    } catch {
      pendingSeekRef.current = clamped;
    }
  }, []);

  const setAbMode = useCallback((mode: 'mix' | 'voice') => {
    const el = audioRef.current;
    if (el) {
      pendingSeekRef.current = el.currentTime || 0;
      pendingAutoPlayRef.current = !el.paused;
    }
    setAbModeState(mode);
  }, []);

  const setPlaybackRate = useCallback((rate: number) => {
    setPlaybackRateState(Math.max(0.5, Math.min(2, rate)));
  }, []);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    if (clamped > 0 && muted) setMuted(false);
  }, [muted]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => !prev);
  }, []);

  const closePlayer = useCallback(() => {
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
    setCurrentTrack(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setPlayerError(null);
  }, []);

  const recordHistoryEntry = useCallback((entry: AudioHistoryEntry) => {
    setHistory((prev) => {
      const filtered = prev.filter((item) => item.id !== entry.id && item.jobId !== entry.jobId);
      return [entry, ...filtered].slice(0, 30);
    });
  }, []);

  const playHistoryEntry = useCallback(
    (entry: AudioHistoryEntry) => {
      loadAndPlayTrack(
        {
          id: entry.id,
          jobId: entry.jobId,
          title: entry.title,
          subtitle: `${entry.voiceLabel} · ${entry.segmentCount} ფრაზა`,
          durationSec: entry.durationSec,
          hasMp3: entry.hasMp3,
          hasMixMp3: entry.hasMixMp3,
          hasWav: entry.hasWav,
          hasMixWav: entry.hasMixWav,
          cachePrefix: entry.cachePrefix,
          targetLang: entry.targetLang,
          source: entry.source,
          version: entry.createdAtMs,
        },
        { autoPlay: true, preferredMode: entry.hasMixMp3 ? 'mix' : 'voice' },
      );
    },
    [loadAndPlayTrack],
  );

  const deleteHistoryEntry = useCallback((id: string) => {
    setHistory((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) {
        const prefix = `${target.cachePrefix}${target.jobId}:`;
        void Promise.all([
          deleteCachedAudioBlob(`${prefix}mp3`),
          deleteCachedAudioBlob(`${prefix}mix_mp3`),
          deleteCachedAudioBlob(`${prefix}wav`),
          deleteCachedAudioBlob(`${prefix}mix_wav`),
        ]);
      }
      return prev.filter((i) => i.id !== id);
    });
  }, []);

  const clearHistory = useCallback(() => {
    setHistory([]);
  }, []);

  const requestRestoreHistoryEntry = useCallback((entry: AudioHistoryEntry) => {
    setPendingRestore(entry);
  }, []);

  const clearPendingRestore = useCallback(() => {
    setPendingRestore(null);
  }, []);

  const downloadTrackKind = useCallback(
    async (
      track: Pick<ActiveAudioTrack, 'jobId' | 'title' | 'targetLang' | 'cachePrefix'>,
      kind: 'mp3' | 'mix_mp3' | 'wav' | 'mix_wav',
    ) => {
      const isWav = kind === 'wav' || kind === 'mix_wav';
      const suffix = kind === 'mix_mp3' || kind === 'mix_wav' ? '_mix' : '';
      const ext = isWav ? '.wav' : '.mp3';
      const mime = isWav ? 'audio/wav' : 'audio/mpeg';
      const filename = sanitizeDownloadFilename(
        track.title ? `${track.title}${suffix}` : `dubsync_${track.targetLang}${suffix}`,
        `dubsync_${track.targetLang}${suffix}`,
        ext,
      );
      setDownloadingKind(`${track.jobId}:${kind}`);
      setPlayerError(null);
      try {
        let blob: Blob | null = await getCachedAudioBlob(
          `${track.cachePrefix}${track.jobId}:${kind}`,
        );
        if (!blob || blob.size === 0) {
          blob = await fetchMediaBlobChunked(
            `/api/file/${encodeURIComponent(track.jobId)}/${kind}`,
            { fallbackMime: mime },
          );
          if (blob && blob.size > 0) {
            void saveCachedAudioBlob(`${track.cachePrefix}${track.jobId}:${kind}`, blob);
          }
        }
        if (!blob || blob.size === 0) {
          throw new Error('აუდიო ფაილი ვერ მოიძებნა — თავიდან დააგენერირეთ.');
        }
        triggerBlobDownload(blob, filename);
        onNotify?.(`ჩამოტვირთვა დაიწყო: ${filename}`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'აუდიო ფაილის ჩამოტვირთვა ვერ მოხერხდა.';
        setPlayerError(msg);
        onNotify?.(msg);
      } finally {
        setDownloadingKind(null);
      }
    },
    [onNotify],
  );

  return (
    <GlobalAudioPlayerContext.Provider
      value={{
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
        history,
        pendingRestore,
        loadAndPlayTrack,
        togglePlay,
        seek,
        setAbMode,
        setPlaybackRate,
        setVolume,
        toggleMute,
        closePlayer,
        recordHistoryEntry,
        playHistoryEntry,
        deleteHistoryEntry,
        clearHistory,
        requestRestoreHistoryEntry,
        clearPendingRestore,
        downloadTrackKind,
      }}
    >
      {children}
      {/* Single persistent <audio> element shared across all workspace views */}
      <audio
        ref={audioRef}
        src={resolvedSrc || undefined}
        preload="metadata"
        className="hidden"
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          if (Number.isFinite(el.duration) && el.duration > 0) {
            setDuration(el.duration);
          }
          if (pendingSeekRef.current !== null) {
            try {
              el.currentTime = Math.max(0, pendingSeekRef.current);
            } catch {
              // ignore
            }
            pendingSeekRef.current = null;
          }
          if (pendingAutoPlayRef.current) {
            pendingAutoPlayRef.current = false;
            void el.play().catch(() => {});
          }
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime || 0);
        }}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
        onError={() => {
          if (resolvedSrc) {
            setIsPlaying(false);
            setPlayerError('აუდიო ვერ ჩაიტვირთა.');
          }
        }}
      />
    </GlobalAudioPlayerContext.Provider>
  );
}

export function useGlobalAudioPlayer(): GlobalAudioPlayerContextValue {
  const ctx = useContext(GlobalAudioPlayerContext);
  if (!ctx) {
    throw new Error('useGlobalAudioPlayer must be used within GlobalAudioPlayerProvider');
  }
  return ctx;
}
