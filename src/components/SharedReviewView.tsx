import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Circle,
  Clock,
  Copy,
  Headphones,
  MessageSquarePlus,
  Send,
  Share2,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { formatTimecode, type ReviewPackage } from '../shared/dubsync';

interface SharedReviewViewProps {
  token: string;
  onExit: () => void;
}

export const SharedReviewView: React.FC<SharedReviewViewProps> = ({ token, onExit }) => {
  const [pkg, setPkg] = useState<ReviewPackage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [abMode, setAbMode] = useState<'dubbed' | 'original'>('dubbed');
  const [currentTime, setCurrentTime] = useState(0);
  const [author, setAuthor] = useState('დამკვეთი');
  const [commentText, setCommentText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const dubbedAudioRef = useRef<HTMLAudioElement | null>(null);
  const origAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    fetch(`/api/share/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = (await res.json()) as { ok?: boolean; pkg?: ReviewPackage; error?: string };
        if (!res.ok || !data.pkg) throw new Error(data.error || 'გვერდი ვერ მოიძებნა.');
        if (active) setPkg(data.pkg);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'შეცდომა ჩატვირთვისას.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const jumpToTime = (sec: number) => {
    const safe = Math.max(0, sec);
    setCurrentTime(safe);
    if (videoRef.current) videoRef.current.currentTime = safe;
    if (dubbedAudioRef.current) dubbedAudioRef.current.currentTime = safe;
    if (origAudioRef.current) origAudioRef.current.currentTime = safe;
  };

  const switchAb = (next: 'dubbed' | 'original') => {
    const nowTime =
      videoRef.current?.currentTime ||
      dubbedAudioRef.current?.currentTime ||
      origAudioRef.current?.currentTime ||
      currentTime;
    setAbMode(next);
    if (next === 'original') {
      dubbedAudioRef.current?.pause();
      if (videoRef.current) videoRef.current.muted = true;
      if (origAudioRef.current) {
        origAudioRef.current.currentTime = nowTime;
        void origAudioRef.current.play().catch(() => {});
      }
    } else {
      origAudioRef.current?.pause();
      if (videoRef.current) {
        videoRef.current.muted = false;
        videoRef.current.currentTime = nowTime;
      } else if (dubbedAudioRef.current) {
        dubbedAudioRef.current.currentTime = nowTime;
        void dubbedAudioRef.current.play().catch(() => {});
      }
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pkg || !commentText.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/review/${encodeURIComponent(pkg.token)}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          author: author.trim() || 'დამკვეთი',
          timeSec: currentTime,
          text: commentText.trim(),
        }),
      });
      const data = (await res.json()) as { pkg?: ReviewPackage; error?: string };
      if (!res.ok || !data.pkg) throw new Error(data.error || 'კომენტარი ვერ დაემატა.');
      setPkg(data.pkg);
      setCommentText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'შეცდომა.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleResolved = async (commentId: string, resolved: boolean) => {
    if (!pkg) return;
    try {
      const res = await fetch(
        `/api/review/${encodeURIComponent(pkg.token)}/comments/${encodeURIComponent(commentId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ resolved }),
        },
      );
      const data = (await res.json()) as { pkg?: ReviewPackage };
      if (res.ok && data.pkg) setPkg(data.pkg);
    } catch {
      // ignore transient error
    }
  };

  const handleCopyUrl = () => {
    try {
      void navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const mp4Url = pkg ? `/api/file/${encodeURIComponent(pkg.jobId)}/mp4` : '';
  const dubbedMp3Url = pkg
    ? `/api/file/${encodeURIComponent(pkg.jobId)}/${pkg.hasMixMp3 ? 'mix_mp3' : 'mp3'}`
    : '';
  const origAudioUrl = pkg ? `/api/file/${encodeURIComponent(pkg.jobId)}/original_audio` : '';

  return (
    <div className="min-h-screen bg-[#f6f7fa] dark:bg-[#090b10] text-slate-900 dark:text-slate-100 px-4 py-6 sm:px-8">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-2 rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#0b0f18] px-3 py-2 text-xs font-semibold hover:border-[#d4a853]/60 transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>სტუდიაში დაბრუნება</span>
          </button>

          <button
            type="button"
            onClick={handleCopyUrl}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#d4a853] to-[#b8862d] px-3.5 py-2 text-xs font-bold text-[#0b0e15] shadow-[0_0_20px_rgba(212,168,83,0.28)] cursor-pointer"
          >
            {copied ? <CheckCircle2 className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
            <span>{copied ? 'ბმული დაკოპირდა!' : 'ბმულის კოპირება'}</span>
          </button>
        </div>

        {loading && (
          <div className="studio-panel rounded-2xl p-10 text-center text-sm text-[#6b6355] dark:text-[#98a2b3]">
            იტვირთება შეთანხმების გვერდი...
          </div>
        )}

        {!loading && error && (
          <div className="studio-panel rounded-2xl p-8 text-center space-y-2 border-rose-500/40">
            <div className="text-sm font-bold text-rose-500">{error}</div>
          </div>
        )}

        {!loading && pkg && (
          <>
            <div className="studio-panel rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#855c12] dark:text-[#f4d794]">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{pkg.mode === 'review' ? 'დამკვეთის შეთანხმების რეჟიმი' : 'Before / After პრეზენტაცია'}</span>
                  </div>
                  <h1 className="text-xl sm:text-2xl font-bold mt-1">{pkg.title}</h1>
                </div>
                <div className="font-mono text-xs tabular-nums rounded-lg border border-[#d4a853]/30 bg-[#d4a853]/10 px-3 py-1.5 text-[#855c12] dark:text-[#f4d794]">
                  {formatTimecode(currentTime)} / {formatTimecode(pkg.durationSec)}
                </div>
              </div>

              {/* Before / After A/B Switcher */}
              {pkg.hasOriginalAudio && (
                <div className="inline-flex rounded-xl border border-slate-900/12 dark:border-white/10 bg-slate-100 dark:bg-[#0d1118] p-1 gap-1">
                  <button
                    type="button"
                    onClick={() => switchAb('original')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                      abMode === 'original'
                        ? 'bg-[#2a2f3d] text-white shadow-sm'
                        : 'text-[#6b6355] dark:text-[#98a2b3] hover:text-[#1e1b16] dark:hover:text-white'
                    }`}
                  >
                    <Headphones className="w-3.5 h-3.5" />
                    <span>ორიგინალი (Before)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => switchAb('dubbed')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                      abMode === 'dubbed'
                        ? 'bg-gradient-to-r from-[#d4a853] to-[#b8862d] text-[#0b0e15] shadow-[0_0_18px_rgba(212,168,83,0.35)]'
                        : 'text-[#6b6355] dark:text-[#98a2b3] hover:text-[#1e1b16] dark:hover:text-white'
                    }`}
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>დუბლირებული (After)</span>
                  </button>
                </div>
              )}

              {/* Player */}
              {pkg.hasMp4 ? (
                <div className="rounded-xl overflow-hidden bg-black border border-[#d8d0c0] dark:border-[#1e2638]">
                  <video
                    ref={videoRef}
                    src={mp4Url}
                    controls
                    muted={abMode === 'original'}
                    onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                    className="w-full max-h-[460px] object-contain"
                  />
                </div>
              ) : pkg.hasMp3 || pkg.hasMixMp3 ? (
                <div className="rounded-xl border border-[#d8d0c0] dark:border-[#1e2638] bg-white dark:bg-[#090d16] p-4 space-y-2">
                  <div className="text-xs font-semibold text-[#855c12] dark:text-[#f4d794]">
                    {abMode === 'original' ? 'ორიგინალი აუდიო' : 'დუბლირებული მასტერ აუდიო'}
                  </div>
                  <audio
                    ref={dubbedAudioRef}
                    src={abMode === 'original' && pkg.hasOriginalAudio ? origAudioUrl : dubbedMp3Url}
                    controls
                    onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                    className="w-full"
                  />
                </div>
              ) : null}

              {/* Hidden synced original audio element for Video A/B comparison */}
              {pkg.hasMp4 && pkg.hasOriginalAudio && (
                <audio ref={origAudioRef} src={origAudioUrl} preload="auto" className="hidden" />
              )}
            </div>

            {/* Timestamped Client Comments */}
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
              <div className="lg:col-span-3 studio-panel rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold flex items-center gap-2">
                    <MessageSquarePlus className="w-4 h-4 text-[#d4a853]" />
                    <span>ტაიმკოდ-კომენტარები ({pkg.comments.length})</span>
                  </h2>
                </div>

                <form onSubmit={handleAddComment} className="space-y-2.5">
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={author}
                      onChange={(e) => setAuthor(e.target.value)}
                      placeholder="თქვენი სახელი"
                      className="flex-1 min-w-[140px] rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#080c14] px-3 py-2 text-xs outline-none focus:border-[#d4a853]"
                    />
                    <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#d4a853]/35 bg-[#d4a853]/10 px-3 py-2 text-xs font-mono font-bold text-[#855c12] dark:text-[#f4d794]">
                      <Clock className="w-3.5 h-3.5" />
                      <span>{formatTimecode(currentTime)}</span>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      placeholder="მაგ: ამ წამზე ინტონაცია ცოტა უფრო თბილი იყოს..."
                      className="flex-1 rounded-xl border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#080c14] px-3 py-2 text-xs outline-none focus:border-[#d4a853]"
                    />
                    <button
                      type="submit"
                      disabled={submitting || !commentText.trim()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#d4a853] to-[#b8862d] px-4 py-2 text-xs font-bold text-[#0b0e15] disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>დამატება</span>
                    </button>
                  </div>
                </form>

                <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                  {pkg.comments.length === 0 ? (
                    <div className="text-xs text-[#7c7467] dark:text-[#8c96a8] py-4 text-center">
                      ჯერ კომენტარები არ არის. გადაახვიეთ სასურველ წამზე და დატოვეთ შენიშვნა.
                    </div>
                  ) : (
                    pkg.comments.map((c) => (
                      <div
                        key={c.id}
                        className={`rounded-xl border p-3 flex items-start justify-between gap-3 transition ${
                          c.resolved
                            ? 'border-emerald-500/25 bg-emerald-500/5 opacity-75'
                            : 'border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#090d16]'
                        }`}
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => jumpToTime(c.timeSec)}
                              className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#d4a853]/15 text-[#855c12] dark:text-[#f4d794] hover:bg-[#d4a853]/25 cursor-pointer"
                            >
                              {formatTimecode(c.timeSec)}
                            </button>
                            <span className="text-xs font-semibold truncate">{c.author}</span>
                          </div>
                          <p className={`text-xs leading-relaxed ${c.resolved ? 'line-through' : ''}`}>
                            {c.text}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleToggleResolved(c.id, !c.resolved)}
                          title={c.resolved ? 'ხელახლა გახსნა' : 'შესრულებულად მონიშვნა'}
                          className="shrink-0 text-[#855c12] dark:text-[#e8c474] cursor-pointer"
                        >
                          {c.resolved ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                          ) : (
                            <Circle className="w-4 h-4 opacity-60 hover:opacity-100" />
                          )}
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="lg:col-span-2 studio-panel rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold">ტექსტი / სეგმენტები</h2>
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="inline-flex items-center gap-1 text-[11px] text-[#855c12] dark:text-[#f4d794] cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>კოპირება</span>
                  </button>
                </div>
                <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                  {pkg.segments.slice(0, 60).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => jumpToTime(s.start)}
                      className="w-full text-left rounded-lg border border-[#e3dccf] dark:border-[#1d2436] bg-white dark:bg-[#080c14] hover:border-[#d4a853]/50 p-2.5 transition cursor-pointer"
                    >
                      <div className="font-mono text-[10px] text-[#855c12] dark:text-[#e8c474]">
                        {formatTimecode(s.start)} → {formatTimecode(s.end)}
                      </div>
                      <div className="text-xs mt-0.5 leading-snug">{s.text}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
