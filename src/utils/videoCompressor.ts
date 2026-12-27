/**
 * Optional native browser-side video compressor using HTMLVideoElement + Canvas +
 * AudioContext + MediaRecorder. Runs without external CDNs or COOP/COEP headers
 * so Firebase popup auth remains unaffected.
 */

export interface CompressVideoOptions {
  maxHeight?: number;
  videoBitrate?: number;
  audioBitrate?: number;
  targetFps?: number;
  signal?: AbortSignal;
  onProgress?: (percent: number) => void;
}

export interface CompressVideoResult {
  file: File;
  originalBytes: number;
  compressedBytes: number;
  usedFallbackOriginal: boolean;
  reason?: string;
}

function pickSupportedRecorderMime(): { mimeType: string; ext: string } | null {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return null;
  }
  const candidates: Array<{ mimeType: string; ext: string }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: '.mp4' },
    { mimeType: 'video/mp4', ext: '.mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: '.webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: '.webm' },
    { mimeType: 'video/webm', ext: '.webm' },
  ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mimeType)) {
        return c;
      }
    } catch {
      // Ignore probe error
    }
  }
  return null;
}

export function isBrowserCompressionSupported(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const canvas = document.createElement('canvas');
  return Boolean(
    typeof canvas.captureStream === 'function' &&
      typeof MediaRecorder !== 'undefined' &&
      pickSupportedRecorderMime(),
  );
}

function replaceFileExt(filename: string, ext: string): string {
  const base = filename.replace(/\.[^.]+$/, '') || 'video';
  return `${base}_compressed${ext}`;
}

export async function compressVideoInBrowser(
  file: File,
  options: CompressVideoOptions = {},
): Promise<CompressVideoResult> {
  const originalBytes = file.size;
  if (options.signal?.aborted) {
    throw new DOMException('Compression aborted', 'AbortError');
  }

  const picked = pickSupportedRecorderMime();
  if (!picked || !isBrowserCompressionSupported()) {
    return {
      file,
      originalBytes,
      compressedBytes: originalBytes,
      usedFallbackOriginal: true,
      reason: 'unsupported',
    };
  }

  const maxHeight = options.maxHeight ?? 720;
  const videoBitrate = options.videoBitrate ?? 1_500_000; // ~1.5 Mbps (~11 MB/min)
  const audioBitrate = options.audioBitrate ?? 96_000;
  const targetFps = options.targetFps ?? 30;

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.src = objectUrl;
  video.playsInline = true;
  video.preload = 'auto';
  video.crossOrigin = 'anonymous';
  video.muted = false;

  let audioCtx: AudioContext | null = null;
  let canvasStream: MediaStream | null = null;
  let rafId: number | null = null;
  let recorder: MediaRecorder | null = null;
  let aborted = false;

  const cleanup = () => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {
      // Ignore
    }
    if (canvasStream) {
      for (const track of canvasStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore
        }
      }
      canvasStream = null;
    }
    if (audioCtx) {
      try {
        void audioCtx.close();
      } catch {
        // Ignore
      }
      audioCtx = null;
    }
    URL.revokeObjectURL(objectUrl);
  };

  const onAbort = () => {
    aborted = true;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // Ignore
      }
    }
    cleanup();
  };

  if (options.signal) {
    options.signal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    await new Promise<void>((resolve, reject) => {
      const onLoaded = () => {
        video.removeEventListener('loadedmetadata', onLoaded);
        video.removeEventListener('error', onErr);
        resolve();
      };
      const onErr = () => {
        video.removeEventListener('loadedmetadata', onLoaded);
        video.removeEventListener('error', onErr);
        reject(new Error('ვიდეოს წაკითხვა ვერ მოხერხდა შეკუმშვისთვის.'));
      };
      video.addEventListener('loadedmetadata', onLoaded);
      video.addEventListener('error', onErr);
    });

    if (aborted || options.signal?.aborted) {
      throw new DOMException('Compression aborted', 'AbortError');
    }

    const srcW = video.videoWidth || 1280;
    const srcH = video.videoHeight || 720;
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;

    if (duration <= 0 || srcW <= 0 || srcH <= 0) {
      cleanup();
      return {
        file,
        originalBytes,
        compressedBytes: originalBytes,
        usedFallbackOriginal: true,
        reason: 'metadata',
      };
    }

    const scale = srcH > maxHeight ? maxHeight / srcH : 1;
    const outW = Math.max(2, Math.round((srcW * scale) / 2) * 2);
    const outH = Math.max(2, Math.round((srcH * scale) / 2) * 2);

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      cleanup();
      return {
        file,
        originalBytes,
        compressedBytes: originalBytes,
        usedFallbackOriginal: true,
        reason: 'canvas',
      };
    }

    canvasStream = canvas.captureStream(targetFps);
    const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    // Route video audio silently through AudioContext into the MediaRecorder stream
    try {
      const AudioCtxCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtxCtor) {
        audioCtx = new AudioCtxCtor();
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume().catch(() => {});
        }
        const source = audioCtx.createMediaElementSource(video);
        const dest = audioCtx.createMediaStreamDestination();
        source.connect(dest);
        for (const aTrack of dest.stream.getAudioTracks()) {
          combinedTracks.push(aTrack);
        }
      }
    } catch {
      // Fallback: continue without audio routing if browser blocks it
      video.muted = true;
    }

    const combinedStream = new MediaStream(combinedTracks);
    const chunks: BlobPart[] = [];

    const recorderOpts: MediaRecorderOptions = {
      mimeType: picked.mimeType,
      videoBitsPerSecond: videoBitrate,
      audioBitsPerSecond: audioBitrate,
    };

    recorder = new MediaRecorder(combinedStream, recorderOpts);

    const finishedBlob = await new Promise<Blob>((resolve, reject) => {
      if (!recorder) {
        reject(new Error('MediaRecorder unavailable'));
        return;
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
        }
      };

      recorder.onerror = () => {
        reject(new Error('ბრაუზერული შეკუმშვის შეცდომა.'));
      };

      recorder.onstop = () => {
        if (aborted || options.signal?.aborted) {
          reject(new DOMException('Compression aborted', 'AbortError'));
          return;
        }
        const baseMime = picked.mimeType.split(';')[0] || 'video/webm';
        resolve(new Blob(chunks, { type: baseMime }));
      };

      const drawLoop = () => {
        if (aborted || options.signal?.aborted) return;
        if (video.ended) {
          if (recorder && recorder.state !== 'inactive') {
            recorder.stop();
          }
          return;
        }
        ctx.drawImage(video, 0, 0, outW, outH);
        if (duration > 0) {
          const pct = Math.min(99, Math.round((video.currentTime / duration) * 100));
          options.onProgress?.(pct);
        }
        rafId = requestAnimationFrame(drawLoop);
      };

      video.onended = () => {
        ctx.drawImage(video, 0, 0, outW, outH);
        options.onProgress?.(100);
        if (recorder && recorder.state !== 'inactive') {
          recorder.stop();
        }
      };

      recorder.start(500);
      options.onProgress?.(0);
      void video
        .play()
        .then(() => {
          rafId = requestAnimationFrame(drawLoop);
        })
        .catch(() => {
          if (recorder && recorder.state !== 'inactive') {
            try {
              recorder.stop();
            } catch {
              // Ignore
            }
          }
          reject(new Error('ბრაუზერმა ვერ გაუშვა ვიდეო შეკუმშვისთვის.'));
        });
    });

    cleanup();

    // Only keep compressed output if it is actually smaller than the original
    if (!finishedBlob.size || finishedBlob.size >= originalBytes) {
      return {
        file,
        originalBytes,
        compressedBytes: originalBytes,
        usedFallbackOriginal: true,
        reason: 'not_smaller',
      };
    }

    const baseMime = picked.mimeType.split(';')[0] || 'video/webm';
    const compressedFile = new File([finishedBlob], replaceFileExt(file.name, picked.ext), {
      type: baseMime,
      lastModified: Date.now(),
    });

    return {
      file: compressedFile,
      originalBytes,
      compressedBytes: compressedFile.size,
      usedFallbackOriginal: false,
    };
  } catch (err) {
    cleanup();
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return {
      file,
      originalBytes,
      compressedBytes: originalBytes,
      usedFallbackOriginal: true,
      reason: err instanceof Error ? err.message : 'failed',
    };
  } finally {
    if (options.signal) {
      options.signal.removeEventListener('abort', onAbort);
    }
  }
}
