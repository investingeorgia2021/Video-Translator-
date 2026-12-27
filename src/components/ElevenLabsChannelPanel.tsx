import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ElevenLabsState } from '../hooks/useElevenLabs';
import {
  ELEVENLABS_MODELS,
  createDefaultElevenLabsSettings,
  type ElevenLabsChannelSettings,
  type ElevenLabsModelId,
  type ElevenLabsVoiceSummary,
  type TargetLanguageCode,
  type UiLanguageCode,
} from '../shared/dubsync';

interface ElevenLabsChannelPanelProps {
  elevenLabs: ElevenLabsState;
  selectedVoiceId: string;
  channelSettings?: ElevenLabsChannelSettings;
  targetLang: TargetLanguageCode;
  uiLang: UiLanguageCode;
  estimatedChars: number;
  onSelectVoice: (voice: ElevenLabsVoiceSummary) => void;
  onChangeSettings: (next: ElevenLabsChannelSettings) => void;
}

const LABELS = {
  ka: {
    apiTitle: 'ElevenLabs API გასაღები',
    localNote: 'ინახება მხოლოდ ამ ბრაუზერში (სერვერზე არ ინახება)',
    serverKeyBadge: 'სერვერის გასაღები აქტიურია',
    keyPlaceholder: 'sk_... შეიყვანეთ თქვენი ElevenLabs API გასაღები',
    connect: 'დაკავშირება',
    refresh: 'განახლება',
    clearKey: 'წაშლა',
    connectedVoices: 'ხმა ჩაიტვირთა',
    quotaTitle: 'დარჩენილი კვოტა',
    projectEstimate: 'მიმდინარე პროექტი',
    chars: 'სიმბოლო',
    quotaLowWarning: 'ყურადღება: პროექტის სიმბოლოები აღემატება დარჩენილ კვოტას.',
    voiceCatalog: 'ხმების არჩევანი',
    searchPlaceholder: 'ძებნა სახელით, სქესით ან აქცენტით...',
    filterAll: 'ყველა',
    filterMine: 'ჩემი / კლონირებული',
    filterLibrary: 'ბიბლიოთეკა',
    noVoicesFound: 'ფილტრით ხმები ვერ მოიძებნა.',
    connectPrompt: 'შეიყვანეთ ElevenLabs API გასაღები და დააჭირეთ „დაკავშირებას“, რომ ჩაიტვირთოს თქვენი ხმების სია და კვოტა.',
    modelLabel: 'ElevenLabs მოდელი',
    georgianWarn: 'ქართული ენის სრული მხარდაჭერა აქვს Eleven v3 მოდელს.',
    switchToV3: 'გადართე Eleven v3-ზე',
    stability: 'სტაბილურობა (Stability)',
    creative: 'კრეატიული (0.0)',
    natural: 'ბუნებრივი (0.5)',
    robust: 'სტაბილური (1.0)',
    similarity: 'მსგავსება (Similarity)',
    style: 'სტილის ექსპრესია (Style)',
    speed: 'ნატიური სიჩქარე (Speed)',
    speakerBoost: 'Speaker Boost (ხმის სიმკვეთრე)',
    v3ParamNote: 'Eleven v3 ავტომატურად მართავს ექსპრესიას, ხოლო დროის სინქრონიზაციას აკეთებს პაუზა-პრიორიტეტის ძრავი.',
    samplePreview: 'უფასო ნიმუში (0 კრედიტი)',
    clonedBadge: 'ჩემი ხმა',
  },
  en: {
    apiTitle: 'ElevenLabs API Key',
    localNote: 'Stored only in this browser locally (never saved on server)',
    serverKeyBadge: 'Server key active',
    keyPlaceholder: 'sk_... paste your ElevenLabs API key',
    connect: 'Connect',
    refresh: 'Refresh',
    clearKey: 'Clear',
    connectedVoices: 'voices loaded',
    quotaTitle: 'Remaining Quota',
    projectEstimate: 'Current Project',
    chars: 'chars',
    quotaLowWarning: 'Warning: estimated project characters exceed remaining quota.',
    voiceCatalog: 'Voice Selection',
    searchPlaceholder: 'Search by name, gender, or accent...',
    filterAll: 'All',
    filterMine: 'My / Cloned',
    filterLibrary: 'Library',
    noVoicesFound: 'No voices match your filter.',
    connectPrompt: 'Enter your ElevenLabs API key and click Connect to load your voices and remaining quota.',
    modelLabel: 'ElevenLabs Model',
    georgianWarn: 'Eleven v3 is recommended for native Georgian speech synthesis.',
    switchToV3: 'Switch to Eleven v3',
    stability: 'Stability',
    creative: 'Creative (0.0)',
    natural: 'Natural (0.5)',
    robust: 'Robust (1.0)',
    similarity: 'Similarity Boost',
    style: 'Style Exaggeration',
    speed: 'Native Speed',
    speakerBoost: 'Speaker Boost (Vocal Clarity)',
    v3ParamNote: 'Eleven v3 controls expressiveness via Stability, while Pause-First Sync handles timeline fitting.',
    samplePreview: 'Free sample (0 credits)',
    clonedBadge: 'My Voice',
  },
  ru: {
    apiTitle: 'API-ключ ElevenLabs',
    localNote: 'Хранится только в этом браузере (не сохраняется на сервере)',
    serverKeyBadge: 'Серверный ключ активен',
    keyPlaceholder: 'sk_... введите ваш API-ключ ElevenLabs',
    connect: 'Подключить',
    refresh: 'Обновить',
    clearKey: 'Удалить',
    connectedVoices: 'голосов загружено',
    quotaTitle: 'Остаток квоты',
    projectEstimate: 'Текущий проект',
    chars: 'симв.',
    quotaLowWarning: 'Внимание: символов в проекте больше, чем осталось в квоте.',
    voiceCatalog: 'Выбор голоса',
    searchPlaceholder: 'Поиск по имени, полу или акценту...',
    filterAll: 'Все',
    filterMine: 'Мои / Клоны',
    filterLibrary: 'Библиотека',
    noVoicesFound: 'Голоса по фильтру не найдены.',
    connectPrompt: 'Введите API-ключ ElevenLabs и нажмите «Подключить», чтобы загрузить список голосов и квоту.',
    modelLabel: 'Модель ElevenLabs',
    georgianWarn: 'Для грузинского языка рекомендуется модель Eleven v3.',
    switchToV3: 'Переключить на Eleven v3',
    stability: 'Стабильность (Stability)',
    creative: 'Креативный (0.0)',
    natural: 'Естественный (0.5)',
    robust: 'Стабильный (1.0)',
    similarity: 'Сходство (Similarity)',
    style: 'Стиль (Style)',
    speed: 'Скорость (Speed)',
    speakerBoost: 'Speaker Boost (чёткость)',
    v3ParamNote: 'Eleven v3 управляет выразительностью через Stability, а тайминг подгоняет Pause-First синхронизация.',
    samplePreview: 'Бесплатный образец (0 кред.)',
    clonedBadge: 'Мой голос',
  },
} as const;

export function ElevenLabsChannelPanel({
  elevenLabs,
  selectedVoiceId,
  channelSettings,
  targetLang,
  uiLang,
  estimatedChars,
  onSelectVoice,
  onChangeSettings,
}: ElevenLabsChannelPanelProps) {
  const txt = LABELS[uiLang] || LABELS.ka;
  const [draftKey, setDraftKey] = useState(elevenLabs.apiKey);
  const [showKey, setShowKey] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'mine' | 'library'>('all');
  const [playingSampleId, setPlayingSampleId] = useState<string | null>(null);
  const sampleAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setDraftKey(elevenLabs.apiKey);
  }, [elevenLabs.apiKey]);

  useEffect(() => {
    return () => {
      if (sampleAudioRef.current) {
        sampleAudioRef.current.pause();
        sampleAudioRef.current = null;
      }
    };
  }, []);

  const settings: ElevenLabsChannelSettings = useMemo(() => {
    const base = createDefaultElevenLabsSettings(targetLang);
    return channelSettings ? { ...base, ...channelSettings } : base;
  }, [channelSettings, targetLang]);

  const activeModel =
    ELEVENLABS_MODELS.find((m) => m.id === settings.modelId) || ELEVENLABS_MODELS[0];

  // Auto-select first available voice when connected and channel has no valid ElevenLabs voice yet
  useEffect(() => {
    if (!elevenLabs.connected || elevenLabs.voices.length === 0) return;
    const exists = elevenLabs.voices.some((v) => v.voiceId === selectedVoiceId);
    if (!exists) {
      onSelectVoice(elevenLabs.voices[0]);
    }
  }, [elevenLabs.connected, elevenLabs.voices, selectedVoiceId, onSelectVoice]);

  const filteredVoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return elevenLabs.voices.filter((v) => {
      const isMine = v.category === 'cloned' || v.category === 'generated' || v.category === 'professional';
      if (categoryFilter === 'mine' && !isMine) return false;
      if (categoryFilter === 'library' && isMine) return false;
      if (!q) return true;
      const haystack = `${v.name} ${v.category} ${v.accent || ''} ${v.gender || ''} ${v.useCase || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [elevenLabs.voices, searchQuery, categoryFilter]);

  const mineCount = useMemo(
    () =>
      elevenLabs.voices.filter(
        (v) => v.category === 'cloned' || v.category === 'generated' || v.category === 'professional',
      ).length,
    [elevenLabs.voices],
  );

  const toggleSamplePreview = (voice: ElevenLabsVoiceSummary) => {
    if (!voice.previewUrl) return;
    if (playingSampleId === voice.voiceId) {
      sampleAudioRef.current?.pause();
      sampleAudioRef.current = null;
      setPlayingSampleId(null);
      return;
    }
    if (sampleAudioRef.current) {
      sampleAudioRef.current.pause();
      sampleAudioRef.current = null;
    }
    const audio = new Audio(voice.previewUrl);
    sampleAudioRef.current = audio;
    setPlayingSampleId(voice.voiceId);
    audio.onended = () => setPlayingSampleId(null);
    audio.onerror = () => setPlayingSampleId(null);
    void audio.play().catch(() => setPlayingSampleId(null));
  };

  const handleModelChange = (nextModelId: ElevenLabsModelId) => {
    const nextStability =
      nextModelId === 'eleven_v3'
        ? settings.stability < 0.25
          ? 0.0
          : settings.stability > 0.75
            ? 1.0
            : 0.5
        : settings.stability;
    onChangeSettings({
      ...settings,
      modelId: nextModelId,
      stability: nextStability,
    });
  };

  const sub = elevenLabs.subscription;
  const quotaPct =
    sub && sub.characterLimit > 0
      ? Math.min(100, Math.round((sub.characterCount / sub.characterLimit) * 100))
      : 0;
  const exceedsQuota = Boolean(sub && estimatedChars > sub.remainingCharacters);

  return (
    <div className="space-y-4 rounded-xl border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-slate-50/90 dark:bg-[#080c14] p-3.5 sm:p-4">
      {/* 1. API Key Connection & Quota Strip */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
            <KeyRound className="h-3.5 w-3.5 text-slate-900 dark:text-slate-100" />
            <span>{txt.apiTitle}</span>
            {elevenLabs.connected && (
              <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/12 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-3 w-3" />
                {elevenLabs.voices.length} {txt.connectedVoices}
              </span>
            )}
            {elevenLabs.usingServerKey && (
              <span className="rounded-md border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 px-1.5 py-0.5 text-[10px] font-medium text-slate-900 dark:text-slate-100">
                {txt.serverKeyBadge}
              </span>
            )}
          </div>
          <span className="text-[10px] text-slate-500 dark:text-slate-400">{txt.localNote}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:flex-1 sm:min-w-[200px]">
            <input
              type={showKey ? 'text' : 'password'}
              value={draftKey}
              onChange={(e) => setDraftKey(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void elevenLabs.connect(draftKey);
                }
              }}
              placeholder={txt.keyPlaceholder}
              autoComplete="off"
              spellCheck={false}
              className="w-full rounded-xl border border-slate-900/12 dark:border-white/[0.1] bg-white dark:bg-[#080b12] py-2 pl-3 pr-9 font-mono text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowKey((s) => !s)}
              aria-label="Toggle API key visibility"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>

          <button
            type="button"
            disabled={elevenLabs.loading}
            onClick={() => void elevenLabs.connect(draftKey)}
            className="btn-vip-gold inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer disabled:opacity-60"
          >
            {elevenLabs.loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            <span>{elevenLabs.connected ? txt.refresh : txt.connect}</span>
          </button>

          {(draftKey || elevenLabs.apiKey) && (
            <button
              type="button"
              onClick={() => {
                setDraftKey('');
                elevenLabs.clearKey();
              }}
              title={txt.clearKey}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-500/25 bg-rose-500/8 px-2.5 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/15 transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {elevenLabs.error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{elevenLabs.error}</span>
          </div>
        )}

        {/* Quota & Estimated Project Character Cost */}
        {(sub || estimatedChars > 0) && (
          <div className="rounded-xl border border-slate-900/10 dark:border-white/[0.07] bg-white/80 dark:bg-[#060911] p-2.5 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              {sub ? (
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <span className="font-medium">{txt.quotaTitle}:</span>
                  <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
                    {sub.remainingCharacters.toLocaleString()}
                  </span>
                  <span className="font-mono text-slate-400 tabular-nums">
                    / {sub.characterLimit.toLocaleString()} {txt.chars} ({sub.tier})
                  </span>
                </div>
              ) : (
                <span className="text-slate-500 dark:text-slate-400">{txt.projectEstimate}</span>
              )}

              {estimatedChars > 0 && (
                <div
                  className={`font-mono text-[11px] font-semibold tabular-nums ${
                    exceedsQuota
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {txt.projectEstimate}: ~{estimatedChars.toLocaleString()} {txt.chars}
                </div>
              )}
            </div>

            {sub && sub.characterLimit > 0 && (
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/[0.08]">
                <div
                  className={`h-full transition-all ${
                    quotaPct > 90 ? 'bg-rose-500' : quotaPct > 70 ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                  style={{ width: `${quotaPct}%` }}
                />
              </div>
            )}

            {exceedsQuota && (
              <div className="flex items-center gap-1.5 text-[11px] text-rose-600 dark:text-rose-400">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>{txt.quotaLowWarning}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. Live Voice Catalog */}
      {!elevenLabs.connected ? (
        <div className="rounded-xl border border-dashed border-slate-900/15 dark:border-white/[0.1] bg-white/50 dark:bg-white/[0.02] px-3.5 py-4 text-center text-xs text-slate-600 dark:text-slate-400">
          {txt.connectPrompt}
        </div>
      ) : (
        <>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Volume2 className="h-3.5 w-3.5 text-slate-900 dark:text-slate-100" />
                <span>{txt.voiceCatalog}</span>
              </div>
              <div className="flex w-full sm:w-auto max-w-full flex-wrap items-center gap-1 rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#080b12] p-0.5 text-[11px]">
                {(
                  [
                    { id: 'all', label: `${txt.filterAll} (${elevenLabs.voices.length})` },
                    { id: 'mine', label: `${txt.filterMine} (${mineCount})` },
                    { id: 'library', label: txt.filterLibrary },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCategoryFilter(tab.id)}
                    className={`rounded-md px-2 py-1 font-medium transition-colors cursor-pointer ${
                      categoryFilter === tab.id
                        ? 'bg-[#d4a853]/12 text-slate-900 dark:text-slate-100'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={txt.searchPlaceholder}
                className="w-full rounded-xl border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#080b12] py-2 pl-8 pr-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[#b8862d]/40 dark:border-[#d4a853]/35 focus:outline-none"
              />
            </div>

            <div className="grid max-h-56 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
              {filteredVoices.length === 0 ? (
                <div className="col-span-full py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  {txt.noVoicesFound}
                </div>
              ) : (
                filteredVoices.map((voice) => {
                  const active = selectedVoiceId === voice.voiceId;
                  const isMine =
                    voice.category === 'cloned' ||
                    voice.category === 'generated' ||
                    voice.category === 'professional';
                  const isPlaying = playingSampleId === voice.voiceId;
                  const metaParts = [voice.gender, voice.accent, voice.useCase].filter(Boolean);

                  return (
                    <div
                      key={voice.voiceId}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 transition-all ${
                        active
                          ? 'border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12'
                          : 'border-slate-900/10 dark:border-white/[0.07] bg-white dark:bg-[#060911] hover:border-slate-900/20 dark:hover:border-white/15'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectVoice(voice)}
                        className="flex flex-1 min-w-0 items-center gap-2 text-left cursor-pointer"
                      >
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-[10px] ${
                            active
                              ? 'border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853] text-[#0b0e15]'
                              : 'border-slate-300 dark:border-white/15 text-transparent'
                          }`}
                        >
                          <Check className="h-3 w-3" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {voice.name}
                            </span>
                            {isMine && (
                              <span className="shrink-0 rounded bg-[#d4a853]/12 px-1.5 py-0.5 text-[9px] font-semibold text-slate-900 dark:text-slate-100">
                                {txt.clonedBadge}
                              </span>
                            )}
                          </div>
                          {metaParts.length > 0 && (
                            <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                              {metaParts.join(' · ')}
                            </div>
                          )}
                        </div>
                      </button>

                      {voice.previewUrl && (
                        <button
                          type="button"
                          onClick={() => toggleSamplePreview(voice)}
                          title={txt.samplePreview}
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                            isPlaying
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                              : 'border-slate-900/10 dark:border-white/[0.08] bg-slate-100 dark:bg-white/[0.04] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {isPlaying ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* 3. Model & Full Voice Settings */}
          <div className="space-y-3 border-t border-slate-900/10 dark:border-white/[0.07] pt-3">
            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Sparkles className="h-3.5 w-3.5 text-slate-900 dark:text-slate-100" />
                <span>{txt.modelLabel}</span>
              </label>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {ELEVENLABS_MODELS.map((m) => {
                  const selected = settings.modelId === m.id;
                  const badge = uiLang === 'en' ? m.badgeEn : uiLang === 'ru' ? m.badgeRu : m.badgeKa;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleModelChange(m.id)}
                      className={`rounded-xl border px-3 py-2 text-left transition-all cursor-pointer ${
                        selected
                          ? 'border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 text-slate-900 dark:text-slate-50'
                          : 'border-slate-900/10 dark:border-white/[0.07] bg-white dark:bg-[#060911] text-slate-700 dark:text-slate-300 hover:border-slate-900/20 dark:hover:border-white/15'
                      }`}
                    >
                      <div className="text-xs font-semibold">{m.name}</div>
                      <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">{badge}</div>
                    </button>
                  );
                })}
              </div>

              {targetLang === 'ka' && !activeModel.supportsGeorgian && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
                  <span className="flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    {txt.georgianWarn}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleModelChange('eleven_v3')}
                    className="rounded-lg bg-[#d4a853] px-2.5 py-1 text-[11px] font-semibold text-[#0b0e15] hover:brightness-105 cursor-pointer"
                  >
                    {txt.switchToV3}
                  </button>
                </div>
              )}
            </div>

            {/* Sliders Grid */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {/* Stability (3 discrete modes on eleven_v3; continuous slider on v2/v2.5) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-400">{txt.stability}</span>
                  <span className="font-mono font-medium tabular-nums text-slate-800 dark:text-slate-200">
                    {Math.round(settings.stability * 100)}%
                  </span>
                </div>
                {activeModel.discreteStability ? (
                  <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-1 rounded-xl border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#080b12] p-1">
                    {(
                      [
                        { val: 0.0, label: txt.creative },
                        { val: 0.5, label: txt.natural },
                        { val: 1.0, label: txt.robust },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() => onChangeSettings({ ...settings, stability: opt.val })}
                        className={`min-w-0 rounded-lg px-1.5 py-1.5 text-center text-[10px] font-semibold leading-tight transition-colors cursor-pointer ${
                          Math.abs(settings.stability - opt.val) < 0.1
                            ? 'bg-gradient-to-b from-[#e4be6a] to-[#c79739] text-[#0b0e15]'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                ) : (
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.stability}
                    onChange={(e) =>
                      onChangeSettings({ ...settings, stability: Number(e.target.value) })
                    }
                    className="w-full accent-[#d4a853]"
                  />
                )}
              </div>

              {/* Similarity Boost */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-400">{txt.similarity}</span>
                  <span className="font-mono font-medium tabular-nums text-slate-800 dark:text-slate-200">
                    {Math.round(settings.similarityBoost * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.similarityBoost}
                  onChange={(e) =>
                    onChangeSettings({ ...settings, similarityBoost: Number(e.target.value) })
                  }
                  className="w-full accent-[#d4a853]"
                />
              </div>

              {/* Style Exaggeration & Speed & Speaker Boost (active on v2/v2.5) */}
              {activeModel.supportsStyle ? (
                <>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-600 dark:text-slate-400">{txt.style}</span>
                      <span className="font-mono font-medium tabular-nums text-slate-800 dark:text-slate-200">
                        {Math.round(settings.style * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={settings.style}
                      onChange={(e) =>
                        onChangeSettings({ ...settings, style: Number(e.target.value) })
                      }
                      className="w-full accent-[#d4a853]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-600 dark:text-slate-400">{txt.speed}</span>
                      <span className="font-mono font-medium tabular-nums text-slate-800 dark:text-slate-200">
                        {settings.speed.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.7}
                      max={1.2}
                      step={0.05}
                      value={settings.speed}
                      onChange={(e) =>
                        onChangeSettings({ ...settings, speed: Number(e.target.value) })
                      }
                      className="w-full accent-[#d4a853]"
                    />
                  </div>

                  <label className="col-span-full flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-900/10 dark:border-white/[0.07] bg-white dark:bg-[#060911] px-3 py-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <span className="min-w-0">{txt.speakerBoost}</span>
                    <input
                      type="checkbox"
                      checked={settings.useSpeakerBoost}
                      onChange={(e) =>
                        onChangeSettings({ ...settings, useSpeakerBoost: e.target.checked })
                      }
                      className="h-4 w-4 accent-[#d4a853]"
                    />
                  </label>
                </>
              ) : (
                <div className="col-span-full rounded-xl border border-slate-900/8 dark:border-white/[0.06] bg-white/70 dark:bg-[#060911] px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400">
                  {txt.v3ParamNote}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
