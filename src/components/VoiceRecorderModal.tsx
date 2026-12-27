import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  Loader2,
  Mic,
  Pause,
  Play,
  Square,
  Trash2,
  Upload,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { saveCachedAudioBlob } from '../utils/audioSessionStore';
import { formatTimecode, type Segment } from '../shared/dubsync';

interface VoiceRecorderModalProps {
  open: boolean;
  onClose: () => void;
  targetSegment?: Segment | null;
  fullTrackMode?: boolean;
  videoUrl?: string;
  videoDuration?: number;
  onUseRecording?: (
    blob: Blob,
    durationSec: number,
    targetSegment?: Segment | null,
    fileName?: string,
  ) => void | Promise<void>;
  onNotify?: (msg: string) => void;
}

export const VoiceRecorderModal: React.FC<VoiceRecorderModalProps> = ({
  open,
  onClose,
  targetSegment,
  fullTrackMode = false,
  videoUrl,
  videoDuration,
  onUseRecording,
  onNotify,
}) => {
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [pickedFileName, setPickedFileName] = useState<string | undefined>(undefined);
  const [isPlaying, setIsPlaying] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [muteVideoDuringRec, setMuteVideoDuringRec] = useState(true);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showSyncedVideo = Boolean(fullTrackMode && videoUrl);

  const stopTracks = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const tr of streamRef.current.getTracks()) tr.stop();
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setLevel(0);
  };

  useEffect(() => {
    if (!open) {
      stopTracks();
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current = null;
      }
      setRecording(false);
      setIsPlaying(false);
      setError(null);
      setAttaching(false);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      stopTracks();
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
      if (previewAudioRef.current) previewAudioRef.current.pause();
    };
  }, [recordedUrl]);

  if (!open) return null;

  const clearRecorded = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    setRecordedUrl(null);
    setRecordedBlob(null);
    setPickedFileName(undefined);
    setElapsedSec(0);
    setIsPlaying(false);
  };

  const startRecording = async () => {
    setError(null);
    clearRecorded();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError('ამ ბრაუზერში მიკროფონის ჩაწერა არ არის მხარდაჭერილი. შეგიძლიათ ატვირთოთ მზა აუდიო ფაილი.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          setLevel(Math.min(100, Math.round((sum / data.length / 180) * 100)));
          rafRef.current = window.requestAnimationFrame(tick);
        };
        rafRef.current = window.requestAnimationFrame(tick);
      }

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        stopTracks();
        if (videoRef.current) {
          videoRef.current.pause();
        }
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        setRecordedBlob(blob);
        setPickedFileName(undefined);
        const url = URL.createObjectURL(blob);
        setRecordedUrl(url);
        const key = targetSegment
          ? `mic_seg_${targetSegment.id}`
          : fullTrackMode
            ? `mic_full_${Date.now()}`
            : `mic_draft_${Date.now()}`;
        void saveCachedAudioBlob(key, blob).catch(() => {});
      };

      // If recording full track over video, start synced video playback from 0:00
      if (showSyncedVideo && videoRef.current) {
        videoRef.current.currentTime = 0;
        videoRef.current.muted = muteVideoDuringRec;
        videoRef.current.volume = muteVideoDuringRec ? 0 : 0.2;
        void videoRef.current.play().catch(() => {});
      }

      recorder.start(150);
      setRecording(true);
      setElapsedSec(0);
      const startedAt = Date.now();
      timerRef.current = window.setInterval(() => {
        setElapsedSec((Date.now() - startedAt) / 1000);
      }, 100);
    } catch {
      stopTracks();
      setError('მიკროფონზე წვდომა უარყოფილია ან მიკროფონი ვერ მოიძებნა. შეგიძლიათ ატვირთოთ მზა აუდიო ფაილი.');
    }
  };

  const stopRecording = () => {
    setRecording(false);
    if (videoRef.current) {
      videoRef.current.pause();
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopTracks();
    }
  };

  const handlePickAudioFile = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    clearRecorded();
    const url = URL.createObjectURL(file);
    setRecordedBlob(file);
    setRecordedUrl(url);
    setPickedFileName(file.name);
    const probe = new Audio(url);
    probe.onloadedmetadata = () => {
      if (Number.isFinite(probe.duration) && probe.duration > 0) {
        setElapsedSec(probe.duration);
      }
    };
  };

  const togglePlay = () => {
    if (!recordedUrl) return;
    if (isPlaying && previewAudioRef.current) {
      previewAudioRef.current.pause();
      if (showSyncedVideo && videoRef.current) videoRef.current.pause();
      setIsPlaying(false);
      return;
    }
    const audio = new Audio(recordedUrl);
    previewAudioRef.current = audio;
    audio.onended = () => {
      setIsPlaying(false);
      if (showSyncedVideo && videoRef.current) videoRef.current.pause();
    };
    audio.onerror = () => setIsPlaying(false);
    setIsPlaying(true);
    if (showSyncedVideo && videoRef.current) {
      videoRef.current.currentTime = 0;
      videoRef.current.muted = true;
      void videoRef.current.play().catch(() => {});
    }
    void audio.play().catch(() => setIsPlaying(false));
  };

  const handleDownload = () => {
    if (!recordedBlob || !recordedUrl) return;
    const ext = recordedBlob.type.includes('mp4') ? 'm4a' : recordedBlob.type.includes('wav') ? 'wav' : 'webm';
    const a = document.createElement('a');
    a.href = recordedUrl;
    a.download =
      pickedFileName ||
      (targetSegment
        ? `dubsync_mic_seg_${targetSegment.id}.${ext}`
        : `dubsync_personal_voice.${ext}`);
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleAttach = async () => {
    if (!recordedBlob || !onUseRecording) return;
    setAttaching(true);
    setError(null);
    try {
      const ext = recordedBlob.type.includes('mp4') ? 'm4a' : recordedBlob.type.includes('wav') ? 'wav' : 'webm';
      const fallbackName = targetSegment
        ? `მიკროფონი_ფრაზა_${targetSegment.id}.${ext}`
        : `პირადი_ხმა.${ext}`;
      await onUseRecording(recordedBlob, elapsedSec, targetSegment, pickedFileName || fallbackName);
      clearRecorded();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ჩანაწერის შენახვა ვერ მოხერხდა.');
      onNotify?.(err instanceof Error ? err.message : 'ჩანაწერის შენახვა ვერ მოხერხდა.');
    } finally {
      setAttaching(false);
    }
  };

  const targetSlotSec = targetSegment
    ? Math.max(0.1, targetSegment.end - targetSegment.start)
    : undefined;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-5 overflow-y-auto"
      onClick={() => {
        if (!recording && !attaching) onClose();
      }}
    >
      <div
        className={`studio-panel-gold w-full ${showSyncedVideo ? 'max-w-2xl' : 'max-w-lg'} rounded-2xl overflow-hidden shadow-2xl my-auto`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-4 border-b border-[#e5dfd3] dark:border-[#1f2636]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 shrink-0 rounded-xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center">
              <Mic className="w-4 h-4 text-rose-500 dark:text-rose-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#14171f] dark:text-[#f2efe9] truncate">
                {fullTrackMode
                  ? 'მთლიანი პირადი ხმის ჩაწერა'
                  : targetSegment
                    ? `ფრაზის ჩაწერა #${targetSegment.id}`
                    : 'მიკროფონით ჩაწერა (Live Dub)'}
              </h2>
              <p className="text-xs font-mono tabular-nums text-[#69635a] dark:text-[#8d94a5] truncate">
                {targetSegment
                  ? `${formatTimecode(targetSegment.start)} – ${formatTimecode(targetSegment.end)} · სლოტი ${targetSlotSec?.toFixed(1)}წმ`
                  : fullTrackMode && videoDuration
                    ? `ვიდეოს ხანგრძლივობა · ${formatTimecode(videoDuration)}`
                    : 'ჩაწერეთ ცოცხალი გახმოვანება ან ატვირთეთ აუდიო'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={recording || attaching}
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-[#69635a] dark:text-[#9ca3b5] disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Synced Video Monitor for Full-Track Live Voiceover */}
          {showSyncedVideo && (
            <div className="space-y-2">
              <div className="relative overflow-hidden rounded-xl border border-[#e5dfd3] dark:border-[#1c2332] bg-black aspect-video max-h-60 mx-auto">
                <video
                  ref={videoRef}
                  src={videoUrl}
                  playsInline
                  muted={muteVideoDuringRec}
                  onEnded={() => {
                    if (recording) stopRecording();
                  }}
                  className="h-full w-full object-contain"
                />
                {recording && (
                  <div className="absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-md bg-rose-600/90 px-2.5 py-1 text-[11px] font-mono font-semibold text-white">
                    <span>REC</span>
                    <span>·</span>
                    <span className="tabular-nums">{formatTimecode(elapsedSec)}</span>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#69635a] dark:text-[#9ca3b5]">
                <span className="inline-flex items-center gap-1.5">
                  <Video className="h-3.5 w-3.5 shrink-0" />
                  <span>ჩაწერის დაწყებისას ვიდეო ავტომატურად ჩაირთვება სინქრონში</span>
                </span>
                <button
                  type="button"
                  disabled={recording}
                  onClick={() => setMuteVideoDuringRec((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] px-2.5 py-1 text-[11px] font-medium text-[#14171f] dark:text-[#f2efe9] hover:border-[#d4a853] disabled:opacity-50 cursor-pointer"
                >
                  {muteVideoDuringRec ? (
                    <>
                      <VolumeX className="h-3.5 w-3.5" />
                      <span>ვიდეო დადუმებულია (ექოს გარეშე)</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-3.5 w-3.5" />
                      <span>ვიდეოს ჩუმი ფონი (20%)</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Teleprompter box for per-segment recording */}
          {targetSegment && (
            <div className="rounded-xl border border-[#d4a853]/30 bg-[#d4a853]/10 p-3.5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#7c5310] dark:text-[#e8c474]">
                <span className="font-semibold">წასაკითხი ტექსტი (ტელესუფლიორი)</span>
                <span className="font-mono tabular-nums">
                  სამიზნე: {targetSlotSec?.toFixed(1)} წმ
                </span>
              </div>
              <p className="text-sm leading-relaxed font-medium text-[#14171f] dark:text-[#f4d794]">
                {targetSegment.text || targetSegment.original || 'ცარიელი ფრაზა'}
              </p>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* Level Meter, Timer & Controls */}
          <div className="rounded-2xl border border-[#e5dfd3] dark:border-[#1c2332] bg-[#faf8f3] dark:bg-[#070b12] p-4 sm:p-5 flex flex-col items-center gap-4">
            <div className="font-mono text-3xl font-bold tabular-nums text-[#14171f] dark:text-[#f2efe9]">
              {formatTimecode(elapsedSec)}
            </div>

            <div className="w-full h-3 rounded-full bg-[#e5dfd3] dark:bg-[#171e2d] overflow-hidden">
              <div
                className={`h-full transition-all duration-75 rounded-full ${
                  level > 80
                    ? 'bg-rose-500'
                    : recording
                      ? 'bg-gradient-to-r from-[#d4a853] to-[#f4d794]'
                      : 'bg-[#8d8578]'
                }`}
                style={{ width: `${recording ? level : 0}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 w-full">
              {!recording ? (
                <>
                  <button
                    type="button"
                    disabled={attaching}
                    onClick={() => void startRecording()}
                    className="btn-vip-gold w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Mic className="w-4 h-4 shrink-0" />
                    <span>{recordedBlob ? 'თავიდან ჩაწერა' : 'ჩაწერის დაწყება'}</span>
                  </button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="audio/*,.mp3,.wav,.m4a,.webm,.ogg,.flac"
                    className="hidden"
                    onChange={(e) => {
                      handlePickAudioFile(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={attaching}
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#0c111d] text-xs font-semibold text-[#14171f] dark:text-[#f2efe9] hover:border-[#d4a853] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                    <span>მზა აუდიოს ატვირთვა</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={stopRecording}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>გაჩერება</span>
                </button>
              )}
            </div>
          </div>

          {recordedBlob && recordedUrl && (
            <div className="rounded-xl border border-[#d4a853]/30 bg-[#faf8f3] dark:bg-[#0a0f18] p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={togglePlay}
                  className="w-9 h-9 shrink-0 rounded-full bg-[#d4a853] text-[#0b0e15] flex items-center justify-center cursor-pointer"
                  aria-label={isPlaying ? 'პაუზა' : 'მოსმენა'}
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                </button>
                <div className="text-xs min-w-0">
                  <div className="font-semibold text-[#14171f] dark:text-[#f2efe9] truncate">
                    {pickedFileName || 'ჩანაწერი მზადაა'}
                  </div>
                  <div className="font-mono text-[11px] tabular-nums text-[#69635a] dark:text-[#8d94a5]">
                    {elapsedSec.toFixed(1)} წმ · {(recordedBlob.size / 1024).toFixed(1)} KB
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleDownload}
                  className="px-2.5 py-1.5 rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] text-[11px] font-medium text-[#14171f] dark:text-[#f2efe9] hover:border-[#d4a853] flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>ჩამოტვირთვა</span>
                </button>
                <button
                  type="button"
                  disabled={attaching}
                  onClick={clearRecorded}
                  className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer disabled:opacity-40"
                  aria-label="წაშლა"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 px-4 sm:px-5 py-3 border-t border-[#e5dfd3] dark:border-[#1f2636] bg-[#faf8f3] dark:bg-[#080c13]">
          <button
            type="button"
            disabled={recording || attaching}
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg text-xs text-[#69635a] dark:text-[#9ca3b5] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer disabled:opacity-40"
          >
            დახურვა
          </button>
          {recordedBlob && onUseRecording && (
            <button
              type="button"
              disabled={attaching}
              onClick={() => void handleAttach()}
              className="btn-vip-emerald px-4 py-2 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {attaching ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>
                {attaching
                  ? 'იტვირთება...'
                  : targetSegment
                    ? `ფრაზაზე #${targetSegment.id} მიბმა`
                    : fullTrackMode
                      ? 'ვიდეოზე მიბმა (მთლიანი ბილიკი)'
                      : 'ვიდეოზე მიბმა'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
