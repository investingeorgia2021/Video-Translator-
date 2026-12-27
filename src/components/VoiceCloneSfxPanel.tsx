import React, { useEffect, useState } from 'react';
import {
  AudioLines,
  Wand2,
  Upload,
  Loader2,
  Download,
  AlertCircle,
  CheckCircle2,
  X,
  Play,
  Trash2,
} from 'lucide-react';
import type { ElevenLabsState } from '../hooks/useElevenLabs';

interface VoiceCloneSfxPanelProps {
  open: boolean;
  onClose: () => void;
  elevenLabs: ElevenLabsState;
  onSfxGenerated?: (blob: Blob, prompt: string) => void;
  onNotify?: (msg: string) => void;
}

export const VoiceCloneSfxPanel: React.FC<VoiceCloneSfxPanelProps> = ({
  open,
  onClose,
  elevenLabs,
  onSfxGenerated,
  onNotify,
}) => {
  const [tab, setTab] = useState<'clone' | 'sfx'>('clone');

  // Voice Clone state
  const [voiceName, setVoiceName] = useState('');
  const [voiceDesc, setVoiceDesc] = useState('');
  const [removeNoise, setRemoveNoise] = useState(true);
  const [sampleFiles, setSampleFiles] = useState<File[]>([]);
  const [cloning, setCloning] = useState(false);
  const [cloneError, setCloneError] = useState<string | null>(null);
  const [cloneSuccess, setCloneSuccess] = useState<{ voiceId: string; name: string } | null>(null);

  // SFX state
  const [sfxPrompt, setSfxPrompt] = useState('');
  const [sfxDuration, setSfxDuration] = useState(4);
  const [sfxInfluence, setSfxInfluence] = useState(0.35);
  const [generatingSfx, setGeneratingSfx] = useState(false);
  const [sfxError, setSfxError] = useState<string | null>(null);
  const [sfxBlob, setSfxBlob] = useState<Blob | null>(null);
  const [sfxUrl, setSfxUrl] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (sfxUrl) URL.revokeObjectURL(sfxUrl);
    };
  }, [sfxUrl]);

  if (!open) return null;

  const isConnected = elevenLabs.connected;

  const handleSampleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 5);
    if (files.length === 0) return;
    setSampleFiles((prev) => [...prev, ...files].slice(0, 5));
    e.target.value = '';
  };

  const handleCloneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCloneError(null);
    setCloneSuccess(null);

    if (!isConnected) {
      setCloneError('ჯერ დააკავშირეთ თქვენი ElevenLabs ანგარიში ხმის მიქშერში.');
      return;
    }
    if (!voiceName.trim() || sampleFiles.length === 0) {
      setCloneError('მიუთითეთ ხმის სახელი და ატვირთეთ მინიმუმ 1 აუდიო ნიმუში.');
      return;
    }

    setCloning(true);
    try {
      const form = new FormData();
      form.append('name', voiceName.trim());
      if (voiceDesc.trim()) form.append('description', voiceDesc.trim());
      form.append('removeBackgroundNoise', removeNoise ? 'true' : 'false');
      for (const f of sampleFiles) {
        form.append('samples', f);
      }

      const res = await fetch('/api/elevenlabs/clone-voice', {
        method: 'POST',
        headers: {
          ...elevenLabs.getAuthHeaders(),
        },
        body: form,
      });

      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        voiceId?: string;
        name?: string;
        error?: string;
      } | null;

      if (!res.ok || !data?.ok || !data.voiceId) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }

      setCloneSuccess({ voiceId: data.voiceId, name: data.name || voiceName.trim() });
      setSampleFiles([]);
      setVoiceName('');
      setVoiceDesc('');
      onNotify?.(`ხმა „${data.name || voiceName.trim()}“ წარმატებით დაკლონირდა!`);
      // Refresh connected ElevenLabs voice library
      void elevenLabs.connect();
    } catch (err) {
      setCloneError(err instanceof Error ? err.message : 'ხმის კლონირება ვერ მოხერხდა.');
    } finally {
      setCloning(false);
    }
  };

  const handleSfxSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSfxError(null);
    if (!isConnected) {
      setSfxError('SFX გენერაციისთვის დააკავშირეთ ElevenLabs ანგარიში ხმის მიქშერში.');
      return;
    }
    if (!sfxPrompt.trim()) {
      setSfxError('აღწერეთ სასურველი ხმის ეფექტი (მაგ. "cinematic thunder boom").');
      return;
    }

    setGeneratingSfx(true);
    try {
      const res = await fetch('/api/elevenlabs/sfx', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...elevenLabs.getAuthHeaders(),
        },
        body: JSON.stringify({
          prompt: sfxPrompt.trim(),
          durationSeconds: sfxDuration,
          promptInfluence: sfxInfluence,
        }),
      });

      if (!res.ok) {
        const errData = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errData?.error || `HTTP ${res.status}`);
      }

      const blob = await res.blob();
      if (sfxUrl) URL.revokeObjectURL(sfxUrl);
      const url = URL.createObjectURL(blob);
      setSfxBlob(blob);
      setSfxUrl(url);
      onNotify?.('ხმის ეფექტი (SFX) დაგენერირდა!');
    } catch (err) {
      setSfxError(err instanceof Error ? err.message : 'SFX გენერაცია ვერ მოხერხდა.');
    } finally {
      setGeneratingSfx(false);
    }
  };

  const handleDownloadSfx = () => {
    if (!sfxUrl) return;
    const a = document.createElement('a');
    a.href = sfxUrl;
    a.download = `dubsync_sfx_${Date.now()}.mp3`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="studio-panel-gold w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#e5dfd3] dark:border-[#1f2636]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#d4a853]/15 border border-[#d4a853]/35 flex items-center justify-center">
              <Wand2 className="w-4 h-4 text-[#b8862d] dark:text-[#e8c474]" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#14171f] dark:text-[#f2efe9]">
                ხმის კლონირება და ხმის ეფექტები (SFX)
              </h2>
              <p className="text-xs text-[#69635a] dark:text-[#8d94a5]">
                რეალური ElevenLabs API ინტეგრაცია — სიმულაციის გარეშე
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-[#69635a] dark:text-[#9ca3b5] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-[#e5dfd3] dark:border-[#1c2332] bg-[#faf8f3] dark:bg-[#080c14] px-5 pt-2 gap-2">
          <button
            type="button"
            onClick={() => setTab('clone')}
            className={`px-3.5 py-2 text-xs font-bold rounded-t-lg border-b-2 transition cursor-pointer flex items-center gap-1.5 ${
              tab === 'clone'
                ? 'border-[#d4a853] text-[#855c12] dark:text-[#f4d794] bg-white dark:bg-[#0b101b]'
                : 'border-transparent text-[#69635a] dark:text-[#8d94a5] hover:text-[#14171f] dark:hover:text-[#f2efe9]'
            }`}
          >
            <AudioLines className="w-3.5 h-3.5" />
            ხმის კლონირება
          </button>
          <button
            type="button"
            onClick={() => setTab('sfx')}
            className={`px-3.5 py-2 text-xs font-bold rounded-t-lg border-b-2 transition cursor-pointer flex items-center gap-1.5 ${
              tab === 'sfx'
                ? 'border-[#d4a853] text-[#855c12] dark:text-[#f4d794] bg-white dark:bg-[#0b101b]'
                : 'border-transparent text-[#69635a] dark:text-[#8d94a5] hover:text-[#14171f] dark:hover:text-[#f2efe9]'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5" />
            ხმის ეფექტები (SFX)
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {!isConnected && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <div>
                <strong>ElevenLabs არ არის დაკავშირებული.</strong> ხმის კლონირებისა და რეალური SFX
                გენერაციისთვის გახსენით <strong>ხმის მიქშერი</strong> (ElevenLabs ძრავა) და დააკავშირეთ
                თქვენი ანგარიში.
              </div>
            </div>
          )}

          {tab === 'clone' ? (
            <form onSubmit={handleCloneSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#69635a] dark:text-[#9ca3b5] mb-1">
                    ახალი ხმის სახელი
                  </label>
                  <input
                    value={voiceName}
                    onChange={(e) => setVoiceName(e.target.value)}
                    placeholder="მაგ. ჩემი დიქტორის ხმა"
                    className="w-full rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#070a10] px-3 py-2 text-xs text-[#14171f] dark:text-[#f2efe9] focus:outline-none focus:border-[#d4a853]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#69635a] dark:text-[#9ca3b5] mb-1">
                    აღწერა (არასავალდებულო)
                  </label>
                  <input
                    value={voiceDesc}
                    onChange={(e) => setVoiceDesc(e.target.value)}
                    placeholder="მაგ. თბილი ქართული ბარიტონი"
                    className="w-full rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#070a10] px-3 py-2 text-xs text-[#14171f] dark:text-[#f2efe9] focus:outline-none focus:border-[#d4a853]"
                  />
                </div>
              </div>

              <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#d4a853]/40 bg-[#d4a853]/5 p-5 cursor-pointer hover:bg-[#d4a853]/10 transition">
                <Upload className="w-6 h-6 text-[#b8862d] dark:text-[#e8c474] mb-1.5" />
                <span className="text-xs font-semibold text-[#14171f] dark:text-[#f2efe9]">
                  აირჩიეთ სუფთა ხმის ნიმუშები (MP3 / WAV / M4A / WEBM)
                </span>
                <span className="text-[11px] text-[#69635a] dark:text-[#8d94a5] mt-0.5">
                  მაქს. 5 ფაილი · 15 მბ თითო · რეკომენდებულია 30–90 წმ სუფთა მეტყველება
                </span>
                <input
                  type="file"
                  accept="audio/*"
                  multiple
                  onChange={handleSampleChange}
                  className="hidden"
                />
              </label>

              {sampleFiles.length > 0 && (
                <div className="space-y-1.5">
                  {sampleFiles.map((f, i) => (
                    <div
                      key={`${f.name}_${i}`}
                      className="flex items-center justify-between rounded-lg border border-[#e5dfd3] dark:border-[#1c2332] bg-[#faf8f3] dark:bg-[#0a0f18] px-3 py-1.5 text-xs"
                    >
                      <span className="truncate text-[#14171f] dark:text-[#f2efe9]">{f.name}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-[10px] text-[#69635a] dark:text-[#8d94a5]">
                          {(f.size / 1024).toFixed(0)} KB
                        </span>
                        <button
                          type="button"
                          onClick={() => setSampleFiles((prev) => prev.filter((_, idx) => idx !== i))}
                          className="text-rose-500 hover:bg-rose-500/10 p-1 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <label className="flex items-center gap-2 text-xs text-[#55504a] dark:text-[#a8afbe] cursor-pointer">
                <input
                  type="checkbox"
                  checked={removeNoise}
                  onChange={(e) => setRemoveNoise(e.target.checked)}
                  className="accent-[#d4a853]"
                />
                ფონური ხმაურის ავტომატური მოცილება (Remove Background Noise)
              </label>

              {cloneError && (
                <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
                  {cloneError}
                </div>
              )}

              {cloneSuccess && (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    კლონირებულია: <strong>{cloneSuccess.name}</strong> (ID:{' '}
                    <code className="font-mono">{cloneSuccess.voiceId}</code>). ხმების სია განახლდა!
                  </span>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={cloning || !isConnected || !voiceName.trim() || sampleFiles.length === 0}
                  className="btn-vip-gold px-5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 disabled:opacity-45 cursor-pointer"
                >
                  {cloning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <AudioLines className="w-3.5 h-3.5" />}
                  ხმის კლონირება
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSfxSubmit} className="space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-[#69635a] dark:text-[#9ca3b5] mb-1">
                  ხმის ეფექტის აღწერა (ინგლისურად უკეთესი შედეგია)
                </label>
                <textarea
                  value={sfxPrompt}
                  onChange={(e) => setSfxPrompt(e.target.value)}
                  rows={2}
                  placeholder="მაგ. Heavy rain hitting window with soft distant thunder"
                  className="w-full rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#070a10] p-3 text-xs text-[#14171f] dark:text-[#f2efe9] focus:outline-none focus:border-[#d4a853]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-semibold text-[#69635a] dark:text-[#9ca3b5] mb-1">
                    ხანგრძლივობა: <span className="font-mono text-[#b8862d] dark:text-[#e8c474]">{sfxDuration.toFixed(1)} წმ</span>
                  </label>
                  <input
                    type="range"
                    min={1}
                    max={15}
                    step={0.5}
                    value={sfxDuration}
                    onChange={(e) => setSfxDuration(Number(e.target.value))}
                    className="studio-range w-full"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#69635a] dark:text-[#9ca3b5] mb-1">
                    პრომპტის გავლენა: <span className="font-mono text-[#b8862d] dark:text-[#e8c474]">{Math.round(sfxInfluence * 100)}%</span>
                  </label>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={sfxInfluence}
                    onChange={(e) => setSfxInfluence(Number(e.target.value))}
                    className="studio-range w-full"
                  />
                </div>
              </div>

              {sfxError && (
                <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
                  {sfxError}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={generatingSfx || !isConnected || !sfxPrompt.trim()}
                  className="btn-vip-gold px-5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 disabled:opacity-45 cursor-pointer"
                >
                  {generatingSfx ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                  SFX გენერაცია
                </button>
              </div>

              {sfxUrl && sfxBlob && (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 space-y-2.5">
                  <audio controls src={sfxUrl} className="w-full h-9" />
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadSfx}
                      className="btn-vip-emerald px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      MP3 ჩამოტვირთვა
                    </button>
                    {onSfxGenerated && (
                      <button
                        type="button"
                        onClick={() => {
                          onSfxGenerated(sfxBlob, sfxPrompt.trim());
                          onNotify?.('SFX დაემატა ტაიმლაინის მარკერად.');
                        }}
                        className="px-3 py-1.5 rounded-lg border border-[#d4a853]/45 text-xs font-semibold text-[#855c12] dark:text-[#f4d794] flex items-center gap-1.5 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        ტაიმლაინზე მარკერად
                      </button>
                    )}
                  </div>
                </div>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
