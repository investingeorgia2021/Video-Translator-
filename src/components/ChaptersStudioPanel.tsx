import React, { useState } from 'react';
import {
  BookMarked,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Play,
  Download,
  Loader2,
  Layers,
  X,
  Scissors,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import type { ElevenLabsState } from '../hooks/useElevenLabs';
import { useGlobalAudioPlayer } from '../contexts/GlobalAudioPlayerContext';
import {
  type AudioChapter,
  type GlossaryRule,
  type JobStatusResponse,
  type SpeakerChannel,
  type TargetLanguageCode,
} from '../shared/dubsync';
import { triggerBlobDownload } from '../utils/audioSessionStore';
import { fetchMediaBlobChunked, safeFetchJson } from '../utils/safeFetch';

interface ChaptersStudioPanelProps {
  open: boolean;
  onClose: () => void;
  speakerChannels: SpeakerChannel[];
  targetLang: TargetLanguageCode;
  elevenLabs: ElevenLabsState;
  glossaryRules: GlossaryRule[];
  onNotify?: (msg: string) => void;
}

const DEFAULT_CHAPTERS: AudioChapter[] = [
  {
    id: 'ch_1',
    title: 'თავი 1 — შესავალი',
    script: 'მოგესალმებით ჩვენს აუდიოწიგნში. ეს არის პირველი თავი, სადაც ისტორია იწყება.',
    status: 'idle',
  },
  {
    id: 'ch_2',
    title: 'თავი 2 — განვითარება',
    script: 'მეორე თავში მოვლენები სწრაფად ვითარდება და მთავარი გმირი ახალ აღმოჩენას აკეთებს.',
    status: 'idle',
  },
];

export const ChaptersStudioPanel: React.FC<ChaptersStudioPanelProps> = ({
  open,
  onClose,
  speakerChannels,
  targetLang,
  elevenLabs,
  glossaryRules,
  onNotify,
}) => {
  const player = useGlobalAudioPlayer();
  const [chapters, setChapters] = useState<AudioChapter[]>(DEFAULT_CHAPTERS);
  const [pauseBetweenSec, setPauseBetweenSec] = useState(1.2);
  const [bookTitle, setBookTitle] = useState('ჩემი აუდიოწიგნი');
  const [autoSplitInput, setAutoSplitInput] = useState('');
  const [showAutoSplit, setShowAutoSplit] = useState(false);
  const [merging, setMerging] = useState(false);
  const [mergedResult, setMergedResult] = useState<{
    jobId: string;
    durationSec: number;
    chapterCount: number;
    mp3Url: string;
    wavUrl: string;
  } | null>(null);

  if (!open) return null;

  const updateChapter = (id: string, patch: Partial<AudioChapter>) => {
    setChapters((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const addChapter = () => {
    const num = chapters.length + 1;
    setChapters((prev) => [
      ...prev,
      {
        id: `ch_${Date.now()}`,
        title: `თავი ${num}`,
        script: '',
        channelId: speakerChannels[0]?.id,
        status: 'idle',
      },
    ]);
  };

  const removeChapter = (id: string) => {
    setChapters((prev) => prev.filter((c) => c.id !== id));
  };

  const moveChapter = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= chapters.length) return;
    setChapters((prev) => {
      const next = prev.slice();
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleAutoSplit = () => {
    const raw = autoSplitInput.trim();
    if (!raw) return;
    const blocks = raw
      .split(/\n{2,}|(?=^#{1,3}\s+)/m)
      .map((b) => b.trim())
      .filter(Boolean);
    if (blocks.length === 0) return;
    const generated: AudioChapter[] = blocks.map((block, i) => {
      const lines = block.split('\n');
      const first = lines[0].replace(/^#{1,3}\s*/, '').trim();
      const hasHeading = lines.length > 1 && first.length <= 70;
      return {
        id: `ch_${Date.now()}_${i}`,
        title: hasHeading ? first : `თავი ${i + 1}`,
        script: hasHeading ? lines.slice(1).join('\n').trim() : block,
        channelId: speakerChannels[0]?.id,
        status: 'idle',
      };
    });
    setChapters(generated);
    setShowAutoSplit(false);
    setAutoSplitInput('');
    onNotify?.(`ტექსტი დაიყო ${generated.length} თავად.`);
  };

  const pollJob = async (jobId: string): Promise<JobStatusResponse> => {
    for (let i = 0; i < 90; i++) {
      const st = await safeFetchJson<JobStatusResponse>(`/api/status/${jobId}`);
      if (st.status === 'completed' || st.status === 'error') return st;
      await new Promise((r) => setTimeout(r, 1200));
    }
    throw new Error('თავის გენერაციამ ძალიან დიდი დრო წაიღო.');
  };

  const generateChapter = async (ch: AudioChapter): Promise<string | null> => {
    const text = ch.script.trim();
    if (!text) {
      updateChapter(ch.id, { status: 'error', error: 'თავის ტექსტი ცარიელია.' });
      return null;
    }
    const chosenCh =
      speakerChannels.find((c) => c.id === (ch.channelId || speakerChannels[0]?.id)) ||
      speakerChannels[0];

    updateChapter(ch.id, { status: 'generating', error: undefined });
    try {
      const created = await safeFetchJson<{ ok: boolean; jobId: string }>('/api/audio-from-json', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...elevenLabs.getAuthHeaders(),
        },
        body: JSON.stringify({
          rawText: text,
          inputFormat: 'plain_text',
          timingMode: 'sequential',
          pauseBetweenMs: 420,
          ttsEngine: chosenCh?.ttsEngine || 'edge',
          voice: chosenCh?.voice || 'ka-GE-GiorgiNeural',
          rate: chosenCh?.rate ?? 0,
          pitch: chosenCh?.pitch ?? 0,
          speakerChannels: chosenCh ? [chosenCh] : undefined,
          elevenLabs: chosenCh?.elevenLabs,
          title: ch.title,
          targetLang,
          masteringPreset: 'podcast_warm',
          glossaryRules: glossaryRules.filter((r) => r.enabled),
        }),
      });

      const done = await pollJob(created.jobId);
      if (done.status === 'error') {
        throw new Error(done.error || 'გენერაცია ჩაიშალა.');
      }

      updateChapter(ch.id, {
        status: 'ready',
        jobId: created.jobId,
        durationSec: done.duration,
      });
      return created.jobId;
    } catch (err) {
      updateChapter(ch.id, {
        status: 'error',
        error: err instanceof Error ? err.message : 'შეცდომა',
      });
      return null;
    }
  };

  const handleGenerateAllAndMerge = async () => {
    setMerging(true);
    setMergedResult(null);
    try {
      const jobIds: string[] = [];
      for (const ch of chapters) {
        if (!ch.script.trim()) continue;
        if (ch.status === 'ready' && ch.jobId) {
          jobIds.push(ch.jobId);
          continue;
        }
        const jid = await generateChapter(ch);
        if (jid) jobIds.push(jid);
      }

      if (jobIds.length === 0) {
        onNotify?.('ვერცერთი თავი ვერ დაგენერირდა გასაერთიანებლად.');
        return;
      }

      const merged = await safeFetchJson<{
        ok: boolean;
        jobId: string;
        durationSec: number;
        chapterCount: number;
        mp3Url: string;
        wavUrl: string;
      }>('/api/chapters/merge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chapterJobIds: jobIds,
          pauseBetweenSec,
          title: bookTitle,
        }),
      });
      setMergedResult(merged);
      player.loadAndPlayTrack(
        {
          id: `chapters-${merged.jobId}`,
          jobId: merged.jobId,
          title: `${bookTitle} (${merged.chapterCount} თავი)`,
          subtitle: `სრული აუდიოწიგნი · ${merged.durationSec.toFixed(1)} წმ`,
          durationSec: merged.durationSec,
          hasMp3: true,
          hasMixMp3: true,
          hasWav: true,
          hasMixWav: true,
          cachePrefix: 'chapters_master_',
          targetLang,
          source: 'text_json',
        },
        { autoPlay: true, preferredMode: 'mix' },
      );
      onNotify?.(`გაერთიანებულია ${merged.chapterCount} თავი (${merged.durationSec.toFixed(1)} წმ).`);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'თავების გაერთიანება ვერ მოხერხდა.');
    } finally {
      setMerging(false);
    }
  };

  const downloadFile = async (url: string, name: string) => {
    try {
      const blob = await fetchMediaBlobChunked(url);
      triggerBlobDownload(blob, name);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'ჩამოტვირთვა ვერ მოხერხდა.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="studio-panel-gold w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#e5dfd3] dark:border-[#1f2636]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#d4a853]/15 border border-[#d4a853]/35 flex items-center justify-center shrink-0">
              <BookMarked className="w-4 h-4 text-[#b8862d] dark:text-[#e8c474]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[#14171f] dark:text-[#f2efe9] truncate">
                თავებად დაყოფილი აუდიოწიგნების სტუდია (Chapters)
              </h2>
              <p className="text-xs text-[#69635a] dark:text-[#8d94a5]">
                დაყავით გრძელი სკრიპტი თავებად, აირჩიეთ ხმა თითო თავისთვის და გააერთიანეთ ერთ მასტერ MP3/WAV-ში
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

        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {/* Controls bar */}
          <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-[#e5dfd3] dark:border-[#1d2433] bg-[#faf8f3] dark:bg-[#0a0e16] p-3.5">
            <div className="flex-1 min-w-[180px]">
              <label className="block text-[11px] font-semibold text-[#69635a] dark:text-[#9ca3b5] mb-1">
                პროექტის / წიგნის სახელი
              </label>
              <input
                value={bookTitle}
                onChange={(e) => setBookTitle(e.target.value)}
                className="w-full rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#070a10] px-3 py-1.5 text-xs text-[#14171f] dark:text-[#f2efe9] focus:outline-none focus:border-[#d4a853]"
              />
            </div>
            <div className="w-40">
              <label className="block text-[11px] font-semibold text-[#69635a] dark:text-[#9ca3b5] mb-1">
                პაუზა თავებს შორის: <span className="font-mono text-[#b8862d] dark:text-[#e8c474]">{pauseBetweenSec.toFixed(1)}წმ</span>
              </label>
              <input
                type="range"
                min={0}
                max={5}
                step={0.2}
                value={pauseBetweenSec}
                onChange={(e) => setPauseBetweenSec(Number(e.target.value))}
                className="studio-range w-full"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAutoSplit((v) => !v)}
                className="px-3 py-1.5 rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#080c14] text-xs font-medium text-[#14171f] dark:text-[#f2efe9] hover:border-[#d4a853] flex items-center gap-1.5 cursor-pointer"
              >
                <Scissors className="w-3.5 h-3.5" />
                ავტო-დაყოფა
              </button>
              <button
                type="button"
                onClick={addChapter}
                className="px-3 py-1.5 rounded-lg border border-[#d4a853]/40 bg-[#d4a853]/12 text-xs font-semibold text-[#855c12] dark:text-[#f4d794] hover:bg-[#d4a853]/20 flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                ახალი თავი
              </button>
            </div>
          </div>

          {showAutoSplit && (
            <div className="rounded-xl border border-[#d4a853]/35 bg-[#d4a853]/8 p-3.5 space-y-2.5">
              <p className="text-xs text-[#55504a] dark:text-[#d7dce7]">
                ჩასვით გრძელი ტექსტი — სისტემა ავტომატურად დაყოფს თავებად ცარიელი ხაზებით ან <code># სათაურით</code>.
              </p>
              <textarea
                value={autoSplitInput}
                onChange={(e) => setAutoSplitInput(e.target.value)}
                rows={4}
                placeholder={'# თავი 1\nპირველი აბზაცი...\n\n# თავი 2\nმეორე აბზაცი...'}
                className="w-full rounded-lg border border-[#d8d0c0] dark:border-[#242c3e] bg-white dark:bg-[#070a10] p-2.5 text-xs text-[#14171f] dark:text-[#f2efe9] focus:outline-none focus:border-[#d4a853]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAutoSplit(false)}
                  className="px-3 py-1 rounded-lg text-xs text-[#69635a] dark:text-[#9ca3b5] cursor-pointer"
                >
                  გაუქმება
                </button>
                <button
                  type="button"
                  onClick={handleAutoSplit}
                  className="btn-vip-gold px-3 py-1 rounded-lg text-xs font-bold cursor-pointer"
                >
                  თავებად დაყოფა
                </button>
              </div>
            </div>
          )}

          {/* Chapters list */}
          <div className="space-y-3">
            {chapters.map((ch, idx) => (
              <div
                key={ch.id}
                className="rounded-xl border border-[#e5dfd3] dark:border-[#1d2433] bg-white/75 dark:bg-[#090d16] p-3.5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 w-full sm:flex-1 sm:min-w-[200px] min-w-0">
                    <span className="font-mono text-xs font-bold text-[#b8862d] dark:text-[#e8c474] px-2 py-0.5 rounded bg-[#d4a853]/15">
                      {idx + 1}
                    </span>
                    <input
                      value={ch.title}
                      onChange={(e) => updateChapter(ch.id, { title: e.target.value })}
                      className="flex-1 min-w-0 rounded-lg border border-[#ded7c9] dark:border-[#222a3c] bg-white dark:bg-[#070a10] px-2.5 py-1 text-xs font-semibold text-[#14171f] dark:text-[#f2efe9] focus:outline-none focus:border-[#d4a853]"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {speakerChannels.length > 0 && (
                      <select
                        value={ch.channelId || speakerChannels[0].id}
                        onChange={(e) => updateChapter(ch.id, { channelId: e.target.value })}
                        className="rounded-lg border border-[#ded7c9] dark:border-[#222a3c] bg-white dark:bg-[#070a10] px-2 py-1 text-[11px] text-[#14171f] dark:text-[#f2efe9]"
                      >
                        {speakerChannels.map((sc) => (
                          <option key={sc.id} value={sc.id}>
                            {sc.name}
                          </option>
                        ))}
                      </select>
                    )}

                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveChapter(idx, -1)}
                      className="p-1 rounded border border-[#ded7c9] dark:border-[#222a3c] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === chapters.length - 1}
                      onClick={() => moveChapter(idx, 1)}
                      className="p-1 rounded border border-[#ded7c9] dark:border-[#222a3c] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>

                    <button
                      type="button"
                      disabled={ch.status === 'generating'}
                      onClick={() => void generateChapter(ch)}
                      className="px-2.5 py-1 rounded-lg border border-[#d4a853]/40 bg-[#d4a853]/12 text-[11px] font-semibold text-[#855c12] dark:text-[#f4d794] hover:bg-[#d4a853]/25 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      {ch.status === 'generating' ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Play className="w-3 h-3" />
                      )}
                      გენერაცია
                    </button>

                    {ch.status === 'ready' && ch.jobId && (
                      <button
                        type="button"
                        onClick={() =>
                          void downloadFile(`/api/file/${ch.jobId}/mp3`, `${ch.title.replace(/\s+/g, '_')}.mp3`)
                        }
                        className="px-2 py-1 rounded-lg border border-emerald-500/40 bg-emerald-500/12 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        MP3
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => removeChapter(ch.id)}
                      className="p-1 rounded text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <textarea
                  value={ch.script}
                  onChange={(e) =>
                    updateChapter(ch.id, { script: e.target.value, status: ch.status === 'ready' ? 'idle' : ch.status })
                  }
                  rows={2}
                  placeholder="ჩაწერეთ ამ თავის ტექსტი..."
                  className="w-full rounded-lg border border-[#ded7c9] dark:border-[#222a3c] bg-white dark:bg-[#070a10] p-2.5 text-xs text-[#14171f] dark:text-[#f2efe9] focus:outline-none focus:border-[#d4a853]"
                />

                {ch.status === 'ready' && ch.durationSec && (
                  <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    მზადაა · <span className="font-mono">{ch.durationSec.toFixed(1)} წმ</span>
                  </div>
                )}
                {ch.status === 'error' && ch.error && (
                  <div className="flex items-center gap-1.5 text-[11px] text-rose-600 dark:text-rose-400">
                    <AlertCircle className="w-3.5 h-3.5" />
                    {ch.error}
                  </div>
                )}
              </div>
            ))}
          </div>

          {mergedResult && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-emerald-800 dark:text-emerald-200">
                <strong className="mr-2">სრული აუდიოწიგნი მზადაა!</strong>
                {mergedResult.chapterCount} თავი · <span className="font-mono">{mergedResult.durationSec.toFixed(1)} წმ</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void downloadFile(mergedResult.mp3Url, `${bookTitle.replace(/\s+/g, '_')}.mp3`)}
                  className="btn-vip-emerald px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  MP3
                </button>
                <button
                  type="button"
                  onClick={() => void downloadFile(mergedResult.wavUrl, `${bookTitle.replace(/\s+/g, '_')}.wav`)}
                  className="px-3 py-1.5 rounded-lg border border-emerald-500/40 text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  WAV
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-t border-[#e5dfd3] dark:border-[#1f2636] bg-[#faf8f3] dark:bg-[#080c13]">
          <span className="text-xs text-[#69635a] dark:text-[#8d94a5]">
            სულ {chapters.length} თავი · პაუზა {pauseBetweenSec.toFixed(1)} წმ
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg text-xs text-[#69635a] dark:text-[#9ca3b5] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            >
              დახურვა
            </button>
            <button
              type="button"
              disabled={merging || chapters.length === 0}
              onClick={() => void handleGenerateAllAndMerge()}
              className="btn-vip-gold px-4 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {merging ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Layers className="w-3.5 h-3.5" />}
              ყველას გენერაცია და გაერთიანება
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
