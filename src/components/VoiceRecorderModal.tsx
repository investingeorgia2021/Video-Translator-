import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, Play, Pause, Download, Trash2, X, Check } from 'lucide-react';
import { saveCachedAudioBlob } from '../utils/audioSessionStore';
import { formatTimecode, type Segment } from '../shared/dubsync';

interface VoiceRecorderModalProps {
  open: boolean;
  onClose: () => void;
  targetSegment?: Segment | null;
  onUseRecording?: (blob: Blob, durationSec: number, targetSegment?: Segment | null) => void;
  onNotify?: (msg: string) => void;
}

export const VoiceRecorderModal: React.FC<VoiceRecorderModalProps> = ({
  open,
  onClose,
  targetSegment,
  onUseRecording,
  onNotify,
}) => {
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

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
    return () => {
      stopTracks();
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
      if (previewAudioRef.current) previewAudioRef.current.pause();
    };
  }, [recordedUrl]);

  if (!open) return null;

  const startRecording = async () => {
    setError(null);
    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
      setRecordedUrl(null);
      setRecordedBlob(null);
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError('ამ ბრაუზერში მიკროფონის ჩაწერა არ არის მხარდაჭერილი.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];

      // Live volume meter via Web Audio API
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        setRecordedBlob(blob);
        const url = URL.createObjectURL(blob);
        setRecordedUrl(url);
        const key = targetSegment ? `mic_seg_${targetSegment.id}` : `mic_draft_${Date.now()}`;
        void saveCachedAudioBlob(key, blob).catch(() => {});
      };

      recorder.start(150);
      setRecording(true);
      setElapsedSec(0);
      const startedAt = Date.now();
      timerRef.current = window.setInterval(() => {
        setElapsedSec((Date.now() - startedAt) / 1000);
      }, 100);
    } catch {
      stopTracks();
      setError('მიკროფონზე წვდომა უარყოფილია ან მიკროფონი ვერ მოიძებნა.');
    }
  };

  const stopRecording = () => {
    setRecording(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopTracks();
    }
  };

  const togglePlay = () => {
    if (!recordedUrl) return;
    if (isPlaying && previewAudioRef.current) {
      previewAudioRef.current.pause();
      setIsPlaying(false);
      return;
    }
    const audio = new Audio(recordedUrl);
    previewAudioRef.current = audio;
    audio.onended = () => setIsPlaying(false);
    audio.onerror = () => setIsPlaying(false);
    setIsPlaying(true);
    void audio.play().catch(() => setIsPlaying(false));
  };

  const handleDownload = () => {
    if (!recordedBlob || !recordedUrl) return;
    const ext = recordedBlob.type.includes('mp4') ? 'm4a' : 'webm';
    const a = document.createElement('a');
    a.href = recordedUrl;
    a.download = targetSegment
      ? `dubsync_mic_seg_${targetSegment.id}.${ext}`
      : `dubsync_mic_recording.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleDiscard = () => {
    if (previewAudioRef.current) previewAudioRef.current.pause();
    if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    setRecordedUrl(null);
    setRecordedBlob(null);
    setElapsedSec(0);
    setIsPlaying(false);
  };

  const handleAttach = () => {
    if (!recordedBlob) return;
    onUseRecording?.(recordedBlob, elapsedSec, targetSegment);
    onNotify?.(
      targetSegment
        ? `მიკროფონის ჩანაწერი მიება ფრაზას #${targetSegment.id}.`
        : 'მიკროფონის ჩანაწერი შენახულია ბრაუზერის მეხსიერებაში.',
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-5"
      onClick={() => {
        if (!recording) onClose();
      }}
    >
      <div
        className="studio-panel-gold w-full max-w-lg rounded-2xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#e5dfd3] dark:border-[#1f2636]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center">
              <Mic className="w-4 h-4 text-rose-500 dark:text-rose-400" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#14171f] dark:text-[#f2efe9]">
                მიკროფონით ჩაწერა (Live Dub)
              </h2>
              <p className="text-xs text-[#69635a] dark:text-[#8d94a5]">
                {targetSegment
                  ? `ფრაზა #${targetSegment.id} · ${formatTimecode(targetSegment.start)}–${formatTimecode(targetSegment.end)}`
                  : 'ჩაწერეთ ცოცხალი გახმოვანება პირდაპირ ბრაუზერში'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={recording}
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-[#69635a] dark:text-[#9ca3b5] disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {targetSegment && (
            <div className="rounded-xl border border-[#d4a853]/30 bg-[#d4a853]/10 p-3 text-xs text-[#14171f] dark:text-[#f4d794]">
              <span className="font-bold mr-1.5">წასაკითხი ტექსტი:</span>
              {targetSegment.text}
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* Level Meter & Timer */}
          <div className="rounded-2xl border border-[#e5dfd3] dark:border-[#1c2332] bg-[#faf8f3] dark:bg-[#070b12] p-5 flex flex-col items-center gap-4">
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

            <div className="flex items-center gap-3">
              {!recording ? (
                <button
                  type="button"
                  onClick={() => void startRecording()}
                  className="btn-vip-gold px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer"
                >
                  <Mic className="w-4 h-4" />
                  {recordedBlob ? 'თავიდან ჩაწერა' : 'ჩაწერის დაწყება'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopRecording}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white flex items-center gap-2 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  გაჩერება
                </button>
              )}
            </div>
          </div>

          {recordedBlob && recordedUrl && (
            <div className="rounded-xl border border-[#d4a853]/30 bg-[#faf8f3] dark:bg-[#0a0f18] p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={togglePlay}
                  className="w-8 h-8 rounded-full bg-[#d4a853] text-[#0b0e15] flex items-center justify-center cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                </button>
                <div className="text-xs">
                  <div className="font-semibold text-[#14171f] dark:text-[#f2efe9]">
                    ჩანაწერი მზადაა
                  </div>
                  <div className="font-mono text-[10px] text-[#69635a] dark:text-[#8d94a5]">
                    {(recordedBlob.size / 1024).toFixed(1)} KB · IndexedDB-ში შენახულია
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
                  ჩამოტვირთვა
                </button>
                <button
                  type="button"
                  onClick={handleDiscard}
                  className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                  aria-label="წაშლა"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-[#e5dfd3] dark:border-[#1f2636] bg-[#faf8f3] dark:bg-[#080c13]">
          <button
            type="button"
            disabled={recording}
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg text-xs text-[#69635a] dark:text-[#9ca3b5] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
          >
            დახურვა
          </button>
          {recordedBlob && onUseRecording && (
            <button
              type="button"
              onClick={handleAttach}
              className="btn-vip-emerald px-4 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              {targetSegment ? 'ფრაზაზე მიმაგრება' : 'მარკერად დამატება'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
