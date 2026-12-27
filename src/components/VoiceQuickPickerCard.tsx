import { Check, Loader2, Mic, Play, Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  VOICE_PROFILES,
  getTargetLanguageSpec,
  isGttsSupported,
  type CustomVoiceRecord,
  type SpeakerChannel,
  type TargetLanguageCode,
  type TtsEngine,
  type UiLanguageCode,
  type VoiceProfileId,
} from '../shared/dubsync';

interface VoiceQuickPickerCardProps {
  selectedChannel: SpeakerChannel | undefined;
  targetLang: TargetLanguageCode;
  uiLang: UiLanguageCode;
  geminiConfigured: boolean;
  previewLoading: boolean;
  previewChannelId: string | null;
  onSelectProfile: (channelId: string, profileId: VoiceProfileId) => void;
  onSwitchEngine: (channel: SpeakerChannel, engine: TtsEngine) => void;
  onPreviewChannel: (channel: SpeakerChannel) => void;
  customVoices?: CustomVoiceRecord[];
  onSelectCustomVoice?: (channelId: string, voice: CustomVoiceRecord) => void;
  onOpenMyVoices?: () => void;
}

type VoiceGenderFilter = 'all' | 'male' | 'female' | 'narrator';

const PROFILE_GENDER_MAP: Record<VoiceProfileId, VoiceGenderFilter> = {
  man: 'male',
  young_man: 'male',
  old_man: 'male',
  woman: 'female',
  young_woman: 'female',
  old_woman: 'female',
  child: 'female',
  narrator: 'narrator',
};

export function VoiceQuickPickerCard({
  selectedChannel,
  targetLang,
  uiLang,
  geminiConfigured,
  previewLoading,
  previewChannelId,
  onSelectProfile,
  onSwitchEngine,
  onPreviewChannel,
  customVoices = [],
  onSelectCustomVoice,
  onOpenMyVoices,
}: VoiceQuickPickerCardProps) {
  const [query, setQuery] = useState('');
  const [genderFilter, setGenderFilter] = useState<VoiceGenderFilter>('all');

  const gttsSupported = isGttsSupported(targetLang);
  const langSpec = getTargetLanguageSpec(targetLang);

  const filteredProfiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return VOICE_PROFILES.filter((prof) => {
      if (genderFilter !== 'all' && PROFILE_GENDER_MAP[prof.id] !== genderFilter) {
        return false;
      }
      if (!q) return true;
      return (
        prof.label.toLowerCase().includes(q) ||
        prof.description.toLowerCase().includes(q) ||
        prof.shortLabel.toLowerCase().includes(q) ||
        prof.keywords.some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [query, genderFilter]);

  if (!selectedChannel) return null;

  const isPreviewingActive = previewLoading && previewChannelId === selectedChannel.id;

  return (
    <div className="space-y-3">
      {/* Engine Selector */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
          <span>
            {uiLang === 'en' ? 'Voice Engine' : uiLang === 'ru' ? 'Движок голоса' : 'ხმის ძრავი'}
          </span>
          <span className="truncate max-w-[160px] text-slate-700 dark:text-slate-300">
            {selectedChannel.name}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1 rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-slate-100 dark:bg-[#0d1118] p-0.5">
          {(
            [
              { id: 'edge' as TtsEngine, label: 'Edge', disabled: false },
              {
                id: 'gtts' as TtsEngine,
                label: gttsSupported ? 'gTTS' : 'gTTS ×',
                disabled: !gttsSupported,
              },
              { id: 'gemini' as TtsEngine, label: 'Gemini', disabled: !geminiConfigured },
              { id: 'elevenlabs' as TtsEngine, label: '11Labs', disabled: false },
            ]
          ).map((eng) => {
            const active = selectedChannel.ttsEngine === eng.id;
            return (
              <button
                key={eng.id}
                type="button"
                disabled={eng.disabled}
                title={
                  eng.id === 'gtts' && !gttsSupported
                    ? 'Google უფასო TTS ქართულ ენას არ უჭერს მხარს — გამოიყენეთ Edge Neural'
                    : undefined
                }
                onClick={() => onSwitchEngine(selectedChannel, eng.id)}
                className={`rounded-md py-1.5 text-[11px] font-medium transition-colors ${
                  eng.disabled
                    ? 'cursor-not-allowed text-zinc-400 dark:text-zinc-600'
                    : active
                      ? 'cursor-pointer bg-gradient-to-b from-[#e2ba64] to-[#c49334] text-[#0b0e15]'
                      : 'cursor-pointer text-slate-600 dark:text-slate-400 hover:text-zinc-950 dark:hover:text-zinc-100'
                }`}
              >
                {eng.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Quick Search & Filter Chips */}
      {selectedChannel.ttsEngine !== 'elevenlabs' && (
        <div className="space-y-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                uiLang === 'en'
                  ? 'Filter voices...'
                  : uiLang === 'ru'
                    ? 'Поиск голоса...'
                    : 'ხმის ძებნა...'
              }
              className="w-full rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-[#f8f6f1] dark:bg-[#080b12] py-1.5 pl-8 pr-3 text-xs text-zinc-950 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:border-zinc-400 dark:focus:border-zinc-600 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'all' as VoiceGenderFilter, label: uiLang === 'en' ? 'All' : uiLang === 'ru' ? 'Все' : 'ყველა' },
                { id: 'male' as VoiceGenderFilter, label: uiLang === 'en' ? 'Male' : uiLang === 'ru' ? 'Муж.' : 'კაცი' },
                { id: 'female' as VoiceGenderFilter, label: uiLang === 'en' ? 'Female' : uiLang === 'ru' ? 'Жен.' : 'ქალი' },
                { id: 'narrator' as VoiceGenderFilter, label: uiLang === 'en' ? 'Narrator' : uiLang === 'ru' ? 'Диктор' : 'თხრობა' },
              ]
            ).map((chip) => {
              const active = genderFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setGenderFilter(chip.id)}
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'border-[#b8862d]/50 dark:border-[#d4a853]/50 bg-[#d4a853]/18 text-[#7c5310] dark:text-[#f4d794]'
                      : 'border-slate-900/10 dark:border-white/[0.08] bg-transparent text-slate-600 dark:text-slate-400 hover:text-zinc-950 dark:hover:text-zinc-100'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          {/* Voice Profile Grid */}
          <div className="max-h-[210px] space-y-1 overflow-y-auto pr-0.5">
            {filteredProfiles.map((prof) => {
              const isSelected = selectedChannel.voiceProfile === prof.id;
              return (
                <div
                  key={prof.id}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition-colors ${
                    isSelected
                      ? 'border-[#b8862d]/45 dark:border-[#d4a853]/45 bg-[#d4a853]/10'
                      : 'border-slate-900/10 dark:border-white/[0.07] hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectProfile(selectedChannel.id, prof.id)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                  >
                    <div
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
                        isSelected
                          ? 'bg-gradient-to-b from-[#e2ba64] to-[#c49334] text-[#0b0e15]'
                          : 'bg-zinc-200/80 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                      }`}
                    >
                      {isSelected ? <Check className="h-3.5 w-3.5" /> : prof.shortLabel.slice(0, 2)}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-zinc-950 dark:text-zinc-100">
                        {prof.label}
                      </div>
                      <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                        {prof.description} · {langSpec.nativeName}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={previewLoading}
                    onClick={() => {
                      if (!isSelected) onSelectProfile(selectedChannel.id, prof.id);
                      onPreviewChannel({
                        ...selectedChannel,
                        voiceProfile: prof.id,
                      });
                    }}
                    title={uiLang === 'en' ? 'Preview voice' : uiLang === 'ru' ? 'Тест голоса' : 'ხმის მოსმენა'}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-zinc-200 dark:border-zinc-700 text-slate-700 dark:text-slate-300 hover:bg-[#05070c] hover:text-white dark:hover:bg-zinc-50 dark:hover:text-zinc-950 transition-colors cursor-pointer disabled:opacity-45"
                  >
                    {isPreviewingActive && isSelected ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Play className="h-3 w-3 fill-current ml-0.5" />
                    )}
                  </button>
                </div>
              );
            })}
            {filteredProfiles.length === 0 && (
              <div className="py-4 text-center text-xs text-zinc-500">
                {uiLang === 'en'
                  ? 'No voices match this filter.'
                  : uiLang === 'ru'
                    ? 'Голоса не найдены.'
                    : 'ფილტრით ხმა ვერ მოიძებნა.'}
              </div>
            )}
          </div>
        </div>
      )}

      {/* My Saved / Cloned Voices Section */}
      {customVoices.length > 0 && onSelectCustomVoice && (
        <div className="space-y-1.5 border-t border-slate-900/10 dark:border-white/[0.08] pt-2.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="inline-flex items-center gap-1 font-semibold text-[#855c12] dark:text-[#e8c474]">
              <Mic className="h-3 w-3" />
              <span>ჩემი ხმები ({customVoices.filter((v) => v.engine !== 'replicate_xtts').length})</span>
            </span>
            {onOpenMyVoices && (
              <button
                type="button"
                onClick={onOpenMyVoices}
                className="inline-flex items-center gap-0.5 text-[10px] font-medium text-slate-500 hover:text-[#855c12] dark:hover:text-[#f4d794] cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                <span>მართვა</span>
              </button>
            )}
          </div>
          <div className="max-h-[140px] space-y-1 overflow-y-auto pr-0.5">
            {customVoices
              .filter((v) => v.engine !== 'replicate_xtts')
              .map((cv) => {
                const isSelected = selectedChannel.customVoiceId === cv.id;
                return (
                  <button
                    key={cv.id}
                    type="button"
                    onClick={() => onSelectCustomVoice(selectedChannel.id, cv)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition cursor-pointer ${
                      isSelected
                        ? 'border-[#d4a853]/60 bg-[#d4a853]/14'
                        : 'border-slate-900/10 dark:border-white/[0.07] hover:border-[#d4a853]/40'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {cv.name}
                      </div>
                      <div className="truncate font-mono text-[10px] text-slate-500">
                        {cv.engine === 'elevenlabs'
                          ? 'ElevenLabs Clone'
                          : `ლოკალური პროფილი · ${cv.acousticProfile.estimatedPitchHz} Hz`}
                      </div>
                    </div>
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-[#d4a853]" />}
                  </button>
                );
              })}
          </div>
        </div>
      )}

      {customVoices.length === 0 && onOpenMyVoices && (
        <button
          type="button"
          onClick={onOpenMyVoices}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#d4a853]/45 bg-[#d4a853]/[0.05] py-1.5 text-[11px] font-semibold text-[#855c12] dark:text-[#f4d794] hover:bg-[#d4a853]/12 transition cursor-pointer"
        >
          <Mic className="h-3 w-3" />
          <span>საკუთარი ხმის კლონირება</span>
        </button>
      )}
    </div>
  );
}
