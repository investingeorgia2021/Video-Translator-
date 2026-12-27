import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileDown,
  Loader2,
  RotateCcw,
  Sparkles,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { ElevenLabsState } from '../hooks/useElevenLabs';
import {
  buildExternalDurationFitPrompt,
  getSegmentFitInfo,
  parseDurationFitImportJson,
  type DurationFitMeasureMode,
  type FitSegmentsResponse,
  type FittedSegmentResult,
  type MeasureSegmentsResponse,
  type MeasuredSegmentDuration,
  type ParseDurationFitImportResult,
  type Segment,
  type SpeakerChannel,
  type TargetLanguageCode,
  type UiLanguageCode,
} from '../shared/dubsync';
import { safeFetchJson } from '../utils/safeFetch';

interface DurationFitPanelProps {
  segments: Segment[];
  speakerChannels: SpeakerChannel[];
  targetLang: TargetLanguageCode;
  uiLang: UiLanguageCode;
  minGap?: number;
  geminiConfigured: boolean;
  elevenLabs: ElevenLabsState;
  measureMode: DurationFitMeasureMode;
  onChangeMeasureMode: (mode: DurationFitMeasureMode) => void;
  measuredMap: Map<number, MeasuredSegmentDuration>;
  onUpdateMeasuredMap: (next: Map<number, MeasuredSegmentDuration>) => void;
  undoCount: number;
  onUndoAll: () => void;
  onApplyFitResults: (updatedSegments: Segment[], results: FittedSegmentResult[]) => void;
  onApplyExternalImport: (parsed: ParseDurationFitImportResult) => void;
  onNotify?: (msg: string) => void;
}

const COPY = {
  ka: {
    title: 'AI ხანგრძლივობის მორგება (აზრის უცვლელად)',
    subtitle: 'ასწორებს ზედმეტად გრძელ (>105%) და ძალიან მოკლე (<75%) ფრაზებს — შიგნით AI-ით ან გარე კოპირებით.',
    modeEdge: 'Edge TTS (0 ₾)',
    modeFast: 'სწრაფი (0 TTS)',
    modeActive: 'არჩეული TTS',
    elevenLabsWarn: 'არჩეული TTS რეჟიმი ElevenLabs-ზე ხარჯავს კრედიტს გაზომვისას. უფასოდ გასაზომად აირჩიეთ Edge TTS (0 ₾).',
    fitAllBtn: 'AI-ით მორგება',
    fittingBtn: 'მორგება მიმდინარეობს...',
    copyPromptBtn: 'პრომპტის კოპირება (გარე AI)',
    measuringCopyBtn: 'იზომება და კოპირდება...',
    copiedBtn: 'დაკოპირდა!',
    importBtn: 'გასწორებულის შემოტანა',
    undoBtn: 'დაბრუნება',
    scopeMismatched: 'მხოლოდ აცდენილები',
    scopeAll: 'ყველა ფრაზა',
    longLabel: 'გრძელი (>105%)',
    shortLabel: 'მოკლე (<75%)',
    allGoodLabel: 'ყველა ფრაზა დროში ჯდება',
    noGeminiTip: 'სერვერზე GEMINI_API_KEY არ არის — გამოიყენეთ „პრომპტის კოპირება (გარე AI)“ + „შემოტანა“ უფასოდ.',
    importTitle: 'გარე AI-სგან გასწორებული JSON-ის შემოტანა',
    importHint: 'ჩასვით ChatGPT / Gemini / Claude-დან დაბრუნებული JSON ({ "items": [...] } ან [...]). შეიცვლება მხოლოდ ტექსტები ID-ით — ტაიმკოდები და სპიკერები უცვლელი დარჩება.',
    importPlaceholder: '{\n  "items": [\n    { "id": 1, "text": "...", "tts_text": "..." }\n  ]\n}',
    uploadFile: '.json ფაილი',
    applyImportBtn: 'ცვლილებების გამოყენება',
    cancelBtn: 'დახურვა',
    sec: 'წმ',
  },
  en: {
    title: 'AI Duration Fitting (Meaning Preserved)',
    subtitle: 'Rewrites overly long (>105%) and too short (<75%) phrases — via built-in AI or external Copy/Import.',
    modeEdge: 'Edge TTS (Free)',
    modeFast: 'Fast (0 TTS)',
    modeActive: 'Active TTS',
    elevenLabsWarn: 'Active TTS mode consumes ElevenLabs credits while measuring. Pick Edge TTS (Free) for 0 credits.',
    fitAllBtn: 'AI Fit All',
    fittingBtn: 'Fitting durations...',
    copyPromptBtn: 'Copy Prompt (External AI)',
    measuringCopyBtn: 'Measuring & copying...',
    copiedBtn: 'Copied!',
    importBtn: 'Import Corrected JSON',
    undoBtn: 'Undo',
    scopeMismatched: 'Mismatched only',
    scopeAll: 'All phrases',
    longLabel: 'Long (>105%)',
    shortLabel: 'Short (<75%)',
    allGoodLabel: 'All phrases fit timing',
    noGeminiTip: 'Server GEMINI_API_KEY not set — use Copy Prompt (External AI) + Import for free.',
    importTitle: 'Import Corrected JSON from External AI',
    importHint: 'Paste JSON returned by ChatGPT / Gemini / Claude ({ "items": [...] } or [...]). Only text & tts_text update by ID — timestamps & speakers stay intact.',
    importPlaceholder: '{\n  "items": [\n    { "id": 1, "text": "...", "tts_text": "..." }\n  ]\n}',
    uploadFile: '.json file',
    applyImportBtn: 'Apply Changes',
    cancelBtn: 'Close',
    sec: 's',
  },
  ru: {
    title: 'AI-подгонка длительности (без потери смысла)',
    subtitle: 'Адаптирует слишком длинные (>105%) и короткие (<75%) фразы — встроенным AI или через копирование наружу.',
    modeEdge: 'Edge TTS (0 ₾)',
    modeFast: 'Быстро (0 TTS)',
    modeActive: 'Выбранный TTS',
    elevenLabsWarn: 'Режим выбранного TTS расходует кредиты ElevenLabs при замере. Выберите Edge TTS для замера за 0 кредитов.',
    fitAllBtn: 'Подогнать AI',
    fittingBtn: 'Подгонка длительности...',
    copyPromptBtn: 'Копировать промпт (внешн. AI)',
    measuringCopyBtn: 'Замер и копирование...',
    copiedBtn: 'Скопировано!',
    importBtn: 'Импорт исправленного JSON',
    undoBtn: 'Отменить',
    scopeMismatched: 'Только несовпавшие',
    scopeAll: 'Все фразы',
    longLabel: 'Длинные (>105%)',
    shortLabel: 'Короткие (<75%)',
    allGoodLabel: 'Все фразы укладываются в тайминг',
    noGeminiTip: 'GEMINI_API_KEY не настроен — используйте «Копировать промпт» и «Импорт» бесплатно.',
    importTitle: 'Импорт исправленного JSON от внешнего AI',
    importHint: 'Вставьте JSON от ChatGPT / Gemini / Claude ({ "items": [...] } или [...]). Обновятся только тексты по ID — таймкоды и дикторы не изменятся.',
    importPlaceholder: '{\n  "items": [\n    { "id": 1, "text": "...", "tts_text": "..." }\n  ]\n}',
    uploadFile: 'Файл .json',
    applyImportBtn: 'Применить изменения',
    cancelBtn: 'Закрыть',
    sec: 'с',
  },
} as const;

export function DurationFitPanel({
  segments,
  speakerChannels,
  targetLang,
  uiLang,
  minGap = 0.08,
  geminiConfigured,
  elevenLabs,
  measureMode,
  onChangeMeasureMode,
  measuredMap,
  onUpdateMeasuredMap,
  undoCount,
  onUndoAll,
  onApplyFitResults,
  onApplyExternalImport,
  onNotify,
}: DurationFitPanelProps) {
  const L = COPY[uiLang] || COPY.ka;
  const [fitting, setFitting] = useState(false);
  const [copying, setCopying] = useState(false);
  const [copiedBanner, setCopiedBanner] = useState<string | null>(null);
  const [copyScope, setCopyScope] = useState<'mismatched' | 'all'>('mismatched');
  const [importOpen, setImportOpen] = useState(false);
  const [importRaw, setImportRaw] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const usesElevenLabs = useMemo(
    () => speakerChannels.some((c) => !c.muted && c.ttsEngine === 'elevenlabs'),
    [speakerChannels],
  );

  const mismatchCounts = useMemo(() => {
    let longCount = 0;
    let shortCount = 0;
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const nextStart = i + 1 < segments.length ? segments[i + 1].start : undefined;
      const m = measuredMap.get(seg.id);
      const fit = getSegmentFitInfo(seg, nextStart, minGap, targetLang, m?.measuredSec);
      if (fit.ratio > 1.05) longCount++;
      else if (fit.ratio < 0.75) shortCount++;
    }
    return { longCount, shortCount, total: longCount + shortCount };
  }, [segments, measuredMap, minGap, targetLang]);

  const parsedImport = useMemo(() => {
    if (!importRaw.trim()) return null;
    return parseDurationFitImportJson(importRaw, segments, targetLang);
  }, [importRaw, segments, targetLang]);

  const handleFitAll = async () => {
    if (fitting || segments.length === 0 || !geminiConfigured) return;
    setFitting(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const ch1 = speakerChannels[0];
      const data = await safeFetchJson<FitSegmentsResponse>('/api/fit-segments-duration', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...elevenLabs.getAuthHeaders(),
        },
        body: JSON.stringify({
          segments,
          measureMode,
          targetLang,
          minGap,
          speakerChannels,
          ttsEngine: ch1?.ttsEngine,
          voice: ch1?.voice,
          rate: ch1?.rate,
          pitch: ch1?.pitch,
          elevenLabs: ch1?.elevenLabs,
        }),
      });

      // Update measured durations map with the freshly measured post-fit durations
      const nextMeasured = new Map(measuredMap);
      for (const r of data.results) {
        const ratio = Number((r.afterSec / Math.max(0.25, r.slotSec)).toFixed(2));
        nextMeasured.set(r.id, {
          id: r.id,
          slotSec: r.slotSec,
          availableSec: r.slotSec,
          measuredSec: r.afterSec,
          ratio,
          direction: ratio > 1.05 ? 'shorten' : ratio < 0.75 ? 'expand' : 'ok',
          engineUsed: data.measureMode,
        });
      }
      onUpdateMeasuredMap(nextMeasured);

      onApplyFitResults(data.updatedSegments, data.results);

      const summary =
        uiLang === 'en'
          ? `AI fit completed: ${data.changedCount} of ${data.measuredCount} phrases adjusted.`
          : uiLang === 'ru'
            ? `AI-подгонка завершена: обновлено ${data.changedCount} из ${data.measuredCount} фраз.`
            : `AI მორგება დასრულდა: შეცვლილია ${data.changedCount} ფრაზა (${data.measuredCount}-დან).`;
      setStatusMsg(summary);
      if (onNotify) onNotify(summary);

      if (measureMode === 'active_tts' && usesElevenLabs && elevenLabs.connected) {
        void elevenLabs.connect();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI ხანგრძლივობის მორგება ვერ მოხერხდა.');
    } finally {
      setFitting(false);
    }
  };

  const handleCopyExternalPrompt = async () => {
    if (copying || segments.length === 0) return;
    setCopying(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      let activeMeasured = measuredMap;

      // In TTS modes, measure real seconds first so the external prompt has exact spoken durations!
      if (measureMode !== 'fast_chars') {
        try {
          const ch1 = speakerChannels[0];
          const res = await safeFetchJson<MeasureSegmentsResponse>('/api/measure-segments-duration', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...elevenLabs.getAuthHeaders(),
            },
            body: JSON.stringify({
              segments,
              measureMode,
              targetLang,
              minGap,
              speakerChannels,
              ttsEngine: ch1?.ttsEngine,
              voice: ch1?.voice,
              rate: ch1?.rate,
              pitch: ch1?.pitch,
              elevenLabs: ch1?.elevenLabs,
            }),
          });
          const nextMap = new Map<number, MeasuredSegmentDuration>();
          for (const m of res.measurements) {
            nextMap.set(m.id, m);
          }
          activeMeasured = nextMap;
          onUpdateMeasuredMap(nextMap);
        } catch (measureErr) {
          // Non-fatal: still allow copying with fast estimation if TTS measurement fails
          setErrorMsg(
            measureErr instanceof Error
              ? `${measureErr.message} (გამოყენებულია სწრაფი გათვლა)`
              : null,
          );
        }
      }

      const built = buildExternalDurationFitPrompt({
        segments,
        targetLang,
        measuredMap: activeMeasured,
        onlyMismatched: copyScope === 'mismatched',
        minGap,
      });

      if (built.count === 0) {
        // Fallback to copying all segments if mismatched filter had 0 items
        const allBuilt = buildExternalDurationFitPrompt({
          segments,
          targetLang,
          measuredMap: activeMeasured,
          onlyMismatched: false,
          minGap,
        });
        await navigator.clipboard.writeText(allBuilt.prompt);
        const msg =
          uiLang === 'en'
            ? `Copied external prompt for all ${allBuilt.count} phrases (none exceeded thresholds).`
            : uiLang === 'ru'
              ? `Скопирован промпт для всех ${allBuilt.count} фраз.`
              : `ყველა ფრაზა ჯდება დროში — დაკოპირდა ყველა ${allBuilt.count} ფრაზის პრომპტი.`;
        setCopiedBanner(msg);
        if (onNotify) onNotify(msg);
      } else {
        await navigator.clipboard.writeText(built.prompt);
        const msg =
          uiLang === 'en'
            ? `Copied external AI prompt for ${built.count} phrases.`
            : uiLang === 'ru'
              ? `Скопирован промпт для внешнего AI (${built.count} фраз).`
              : `დაკოპირდა გარე AI პრომპტი ${built.count} ფრაზისთვის.`;
        setCopiedBanner(msg);
        if (onNotify) onNotify(msg);
      }

      setTimeout(() => setCopiedBanner(null), 3500);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'ბუფერში კოპირება ვერ მოხერხდა. შეამოწმეთ ბრაუზერის უფლებები.',
      );
    } finally {
      setCopying(false);
    }
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    setImportRaw(text);
  };

  const handleConfirmImport = () => {
    if (!parsedImport || !parsedImport.ok) return;
    onApplyExternalImport(parsedImport);
    const msg =
      uiLang === 'en'
        ? `Imported ${parsedImport.changedCount} updated phrases (timestamps preserved).`
        : uiLang === 'ru'
          ? `Импортировано ${parsedImport.changedCount} обновлённых фраз (таймкоды сохранены).`
          : `შემოტანილია ${parsedImport.changedCount} გასწორებული ფრაზა (ტაიმკოდები შენარჩუნებულია).`;
    setStatusMsg(msg);
    if (onNotify) onNotify(msg);
    setImportRaw('');
    setImportOpen(false);
  };

  return (
    <div className="rounded-xl border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-gradient-to-b from-[#d4a853]/[0.07] to-transparent p-3.5 space-y-3">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <Wand2 className="h-3.5 w-3.5 text-slate-900 dark:text-slate-100 shrink-0" />
            <span>{L.title}</span>
            {mismatchCounts.total > 0 ? (
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-medium">
                {mismatchCounts.longCount > 0 && (
                  <span className="rounded-md border border-rose-500/30 bg-rose-500/10 px-1.5 py-0.5 text-rose-700 dark:text-rose-300">
                    {L.longLabel}: {mismatchCounts.longCount}
                  </span>
                )}
                {mismatchCounts.shortCount > 0 && (
                  <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 text-sky-700 dark:text-sky-300">
                    {L.shortLabel}: {mismatchCounts.shortCount}
                  </span>
                )}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-3 w-3" />
                <span>{L.allGoodLabel}</span>
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">{L.subtitle}</p>
        </div>

        {/* 3-Mode Measurement Selector */}
        <div
          className="inline-flex w-full sm:w-auto max-w-full flex-wrap rounded-lg border border-slate-900/12 dark:border-white/10 bg-slate-200/75 dark:bg-[#080b12] p-0.5"
          role="group"
          aria-label="Duration measurement mode"
        >
          {(
            [
              { id: 'edge_tts', label: L.modeEdge },
              { id: 'fast_chars', label: L.modeFast },
              { id: 'active_tts', label: L.modeActive },
            ] as Array<{ id: DurationFitMeasureMode; label: string }>
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onChangeMeasureMode(m.id)}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                measureMode === m.id
                  ? 'bg-[#d4a853]/12 text-slate-900 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* ElevenLabs Active TTS Credit Warning */}
      {measureMode === 'active_tts' && usesElevenLabs && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{L.elevenLabsWarn}</span>
        </div>
      )}

      {/* Action Buttons Row */}
      <div className="flex flex-wrap items-center gap-2">
        {/* 1. Built-in AI Fit All */}
        <button
          type="button"
          disabled={fitting || copying || segments.length === 0 || !geminiConfigured}
          title={!geminiConfigured ? L.noGeminiTip : undefined}
          onClick={() => void handleFitAll()}
          className="inline-flex w-full sm:w-auto max-w-full items-center justify-center gap-1.5 rounded-lg border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 px-3 py-1.5 text-center text-xs font-semibold text-slate-900 dark:text-slate-100 hover:bg-[#d4a853]/12 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45"
        >
          {fitting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
          ) : (
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>
            {fitting
              ? L.fittingBtn
              : `${L.fitAllBtn}${mismatchCounts.total > 0 ? ` (${mismatchCounts.total})` : ''}`}
          </span>
        </button>

        {/* 2. Copy External AI Prompt + Scope Switch */}
        <div className="flex w-full flex-col sm:inline-flex sm:w-auto sm:flex-row max-w-full sm:items-center rounded-lg border border-slate-900/12 dark:border-white/12 bg-white dark:bg-[#080b12] overflow-hidden">
          <button
            type="button"
            disabled={copying || fitting || segments.length === 0}
            onClick={() => void handleCopyExternalPrompt()}
            className="inline-flex w-full sm:w-auto items-center justify-center gap-1.5 px-3 py-1.5 text-center text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer disabled:opacity-45"
          >
            {copying ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0 text-slate-900 dark:text-slate-100" />
            ) : copiedBanner ? (
              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <ClipboardCopy className="h-3.5 w-3.5 shrink-0 text-slate-900 dark:text-slate-100" />
            )}
            <span>
              {copying ? L.measuringCopyBtn : copiedBanner ? L.copiedBtn : L.copyPromptBtn}
            </span>
          </button>
          <select
            value={copyScope}
            onChange={(e) => setCopyScope(e.target.value as 'mismatched' | 'all')}
            aria-label="Prompt copy scope"
            className="w-full sm:w-auto min-w-0 max-w-full border-t sm:border-t-0 sm:border-l border-slate-900/12 dark:border-white/10 bg-slate-50 dark:bg-[#0c111d] px-2.5 py-1.5 text-[11px] text-slate-700 dark:text-slate-300 focus:outline-none cursor-pointer"
          >
            <option value="mismatched">{L.scopeMismatched}</option>
            <option value="all">{L.scopeAll}</option>
          </select>
        </div>

        {/* 3. Import Corrected JSON from External AI */}
        <button
          type="button"
          onClick={() => {
            setImportOpen((v) => !v);
            setErrorMsg(null);
          }}
          className={`inline-flex w-full sm:w-auto max-w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-center text-xs font-medium transition-colors cursor-pointer ${
            importOpen
              ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
              : 'border-slate-900/12 dark:border-white/12 bg-white dark:bg-[#080b12] text-slate-800 dark:text-slate-200 hover:border-emerald-500/40'
          }`}
        >
          <FileDown className="h-3.5 w-3.5 shrink-0" />
          <span>{L.importBtn}</span>
        </button>

        {/* 4. Undo All Button */}
        {undoCount > 0 && (
          <button
            type="button"
            onClick={() => {
              onUndoAll();
              setStatusMsg(null);
            }}
            className="inline-flex w-full sm:w-auto max-w-full items-center justify-center gap-1.5 rounded-lg border border-slate-900/15 dark:border-white/15 bg-white dark:bg-[#080b12] px-2.5 py-1.5 text-center text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-amber-500/45 hover:text-amber-700 dark:hover:text-amber-300 transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" />
            <span>
              {L.undoBtn} ({undoCount})
            </span>
          </button>
        )}
      </div>

      {/* Feedback Messages */}
      {!geminiConfigured && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">{L.noGeminiTip}</p>
      )}
      {copiedBanner && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-800 dark:text-emerald-300">
          {copiedBanner}
        </div>
      )}
      {statusMsg && !copiedBanner && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-800 dark:text-emerald-300">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* External AI JSON Re-Import Drawer */}
      {importOpen && (
        <div className="rounded-xl border border-emerald-500/30 bg-white dark:bg-[#080c15] p-3.5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {L.importTitle}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                {L.importHint}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.txt"
                className="hidden"
                onChange={(e) => void handleImportFile(e.target.files?.[0])}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-900/12 dark:border-white/10 bg-slate-50 dark:bg-[#080b12] px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-[#b8862d]/40 dark:border-[#d4a853]/35 cursor-pointer"
              >
                <Upload className="h-3 w-3" />
                <span>{L.uploadFile}</span>
              </button>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="rounded-lg p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                aria-label={L.cancelBtn}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <textarea
            value={importRaw}
            onChange={(e) => setImportRaw(e.target.value)}
            rows={5}
            spellCheck={false}
            placeholder={L.importPlaceholder}
            className="studio-inset w-full rounded-xl p-3 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:border-emerald-500/50 focus:outline-none"
          />

          {parsedImport && !parsedImport.ok && (
            <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              {parsedImport.error}
            </div>
          )}

          {parsedImport && parsedImport.ok && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300">
                <span>
                  {uiLang === 'en'
                    ? `Matched ${parsedImport.matchedCount} phrases · ${parsedImport.changedCount} will update`
                    : uiLang === 'ru'
                      ? `Совпало ${parsedImport.matchedCount} фраз · обновится ${parsedImport.changedCount}`
                      : `დაემთხვა ${parsedImport.matchedCount} ფრაზა · შეიცვლება ${parsedImport.changedCount}`}
                </span>
                {parsedImport.unmatchedIds.length > 0 && (
                  <span className="font-mono text-[11px] text-amber-700 dark:text-amber-300">
                    ID არ მოიძებნა: {parsedImport.unmatchedIds.slice(0, 6).join(', ')}
                  </span>
                )}
              </div>

              {/* Compact Before -> After Diff Preview */}
              <div className="max-h-44 overflow-y-auto rounded-lg border border-slate-900/10 dark:border-white/[0.08] divide-y divide-slate-900/10 dark:divide-white/[0.06] text-[11px]">
                {parsedImport.diffs.map((d) => (
                  <div key={d.id} className="p-2 space-y-1 bg-slate-50/70 dark:bg-[#080b12]">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        #{d.id}
                      </span>
                      <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400">
                        <span>
                          {d.prevEstSec.toFixed(2)}
                          {L.sec}
                        </span>
                        <ArrowRight className="h-2.5 w-2.5" />
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                          {d.nextEstSec.toFixed(2)}
                          {L.sec}
                        </span>
                        <span>
                          / {d.slotSec.toFixed(2)}
                          {L.sec}
                        </span>
                      </span>
                    </div>
                    {d.changed ? (
                      <div className="space-y-0.5">
                        <div className="line-through text-slate-500 truncate">{d.prevText}</div>
                        <div className="text-slate-900 dark:text-slate-100 font-medium">
                          {d.nextText}
                        </div>
                      </div>
                    ) : (
                      <div className="text-slate-500 italic">უცვლელია</div>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setImportRaw('');
                    setImportOpen(false);
                  }}
                  className="rounded-lg border border-slate-900/12 dark:border-white/10 px-3 py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  {L.cancelBtn}
                </button>
                <button
                  type="button"
                  disabled={parsedImport.changedCount === 0}
                  onClick={handleConfirmImport}
                  className="btn-vip-emerald inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-45"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>
                    {L.applyImportBtn} ({parsedImport.changedCount})
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
