/**
 * Shared types, flexible Gemini-Chat JSON parser, Georgian syllable/timing estimators,
 * and SRT/timecode utilities used by both the frontend studio and Node.js backend.
 */

export type UiLanguageCode = 'ka' | 'en' | 'ru';
export type ThemeMode = 'dark' | 'light';

export type TargetLanguageCode =
  | 'ka'
  | 'en'
  | 'ru'
  | 'tr'
  | 'de'
  | 'fr'
  | 'es'
  | 'it'
  | 'he'
  | 'ar';

export interface TargetLanguageSpec {
  code: TargetLanguageCode;
  iso639_2: string;
  nativeName: string;
  labelKa: string;
  labelEn: string;
  labelRu: string;
  promptName: string;
  gttsCode: string;
  maleEdgeVoice: string;
  femaleEdgeVoice: string;
  maleVoiceLabel: string;
  femaleVoiceLabel: string;
  sampleGreeting: string;
}

export const TARGET_LANGUAGES: TargetLanguageSpec[] = [
  {
    code: 'ka',
    iso639_2: 'kat',
    nativeName: 'ქართული',
    labelKa: 'ქართული',
    labelEn: 'Georgian',
    labelRu: 'Грузинский',
    promptName: 'Georgian',
    gttsCode: 'ka',
    maleEdgeVoice: 'ka-GE-GiorgiNeural',
    femaleEdgeVoice: 'ka-GE-EkaNeural',
    maleVoiceLabel: 'გიორგი (კაცი · Edge Neural)',
    femaleVoiceLabel: 'ეკა (ქალი · Edge Neural)',
    sampleGreeting: 'გამარჯობა! ეს არის ბუნებრივი სტუდიური გახმოვანების ტესტი.',
  },
  {
    code: 'en',
    iso639_2: 'eng',
    nativeName: 'English',
    labelKa: 'ინგლისური',
    labelEn: 'English',
    labelRu: 'Английский',
    promptName: 'English',
    gttsCode: 'en',
    maleEdgeVoice: 'en-US-AndrewNeural',
    femaleEdgeVoice: 'en-US-AvaNeural',
    maleVoiceLabel: 'Andrew (Male · Edge Neural)',
    femaleVoiceLabel: 'Ava (Female · Edge Neural)',
    sampleGreeting: 'Hello! This is a studio quality multi-character voice test.',
  },
  {
    code: 'ru',
    iso639_2: 'rus',
    nativeName: 'Русский',
    labelKa: 'რუსული',
    labelEn: 'Russian',
    labelRu: 'Русский',
    promptName: 'Russian',
    gttsCode: 'ru',
    maleEdgeVoice: 'ru-RU-DmitryNeural',
    femaleEdgeVoice: 'ru-RU-SvetlanaNeural',
    maleVoiceLabel: 'Дмитрий (Муж. · Edge Neural)',
    femaleVoiceLabel: 'Светлана (Жен. · Edge Neural)',
    sampleGreeting: 'Привет! Это тест студийной многоголосой озвучки.',
  },
  {
    code: 'tr',
    iso639_2: 'tur',
    nativeName: 'Türkçe',
    labelKa: 'თურქული',
    labelEn: 'Turkish',
    labelRu: 'Турецкий',
    promptName: 'Turkish',
    gttsCode: 'tr',
    maleEdgeVoice: 'tr-TR-AhmetNeural',
    femaleEdgeVoice: 'tr-TR-EmelNeural',
    maleVoiceLabel: 'Ahmet (Erkek · Edge Neural)',
    femaleVoiceLabel: 'Emel (Kadın · Edge Neural)',
    sampleGreeting: 'Merhaba! Bu stüdyo kalitesinde seslendirme testidir.',
  },
  {
    code: 'de',
    iso639_2: 'deu',
    nativeName: 'Deutsch',
    labelKa: 'გერმანული',
    labelEn: 'German',
    labelRu: 'Немецкий',
    promptName: 'German',
    gttsCode: 'de',
    maleEdgeVoice: 'de-DE-ConradNeural',
    femaleEdgeVoice: 'de-DE-KatjaNeural',
    maleVoiceLabel: 'Conrad (Mann · Edge Neural)',
    femaleVoiceLabel: 'Katja (Frau · Edge Neural)',
    sampleGreeting: 'Hallo! Dies ist ein Test für die mehrstimmige Studiovertonung.',
  },
  {
    code: 'fr',
    iso639_2: 'fra',
    nativeName: 'Français',
    labelKa: 'ფრანგული',
    labelEn: 'French',
    labelRu: 'Французский',
    promptName: 'French',
    gttsCode: 'fr',
    maleEdgeVoice: 'fr-FR-HenriNeural',
    femaleEdgeVoice: 'fr-FR-DeniseNeural',
    maleVoiceLabel: 'Henri (Homme · Edge Neural)',
    femaleVoiceLabel: 'Denise (Femme · Edge Neural)',
    sampleGreeting: 'Bonjour ! Ceci est un test de doublage studio multi-voix.',
  },
  {
    code: 'es',
    iso639_2: 'spa',
    nativeName: 'Español',
    labelKa: 'ესპანური',
    labelEn: 'Spanish',
    labelRu: 'Испанский',
    promptName: 'Spanish',
    gttsCode: 'es',
    maleEdgeVoice: 'es-ES-AlvaroNeural',
    femaleEdgeVoice: 'es-ES-ElviraNeural',
    maleVoiceLabel: 'Álvaro (Hombre · Edge Neural)',
    femaleVoiceLabel: 'Elvira (Mujer · Edge Neural)',
    sampleGreeting: '¡Hola! Esta es una prueba de doblaje profesional de estudio.',
  },
  {
    code: 'it',
    iso639_2: 'ita',
    nativeName: 'Italiano',
    labelKa: 'იტალიური',
    labelEn: 'Italian',
    labelRu: 'Итальянский',
    promptName: 'Italian',
    gttsCode: 'it',
    maleEdgeVoice: 'it-IT-DiegoNeural',
    femaleEdgeVoice: 'it-IT-ElsaNeural',
    maleVoiceLabel: 'Diego (Uomo · Edge Neural)',
    femaleVoiceLabel: 'Elsa (Donna · Edge Neural)',
    sampleGreeting: 'Ciao! Questo è un test di doppiaggio professionale da studio.',
  },
  {
    code: 'he',
    iso639_2: 'heb',
    nativeName: 'עברית',
    labelKa: 'ებრაული',
    labelEn: 'Hebrew',
    labelRu: 'Иврит',
    promptName: 'Hebrew',
    gttsCode: 'iw',
    maleEdgeVoice: 'he-IL-AvriNeural',
    femaleEdgeVoice: 'he-IL-HilaNeural',
    maleVoiceLabel: 'Avri (גבר · Edge Neural)',
    femaleVoiceLabel: 'Hila (אישה · Edge Neural)',
    sampleGreeting: 'שלום! זוהי בדיקת דיבוב קולי באיכות אולפן.',
  },
  {
    code: 'ar',
    iso639_2: 'ara',
    nativeName: 'العربية',
    labelKa: 'არაბული',
    labelEn: 'Arabic',
    labelRu: 'Арабский',
    promptName: 'Arabic',
    gttsCode: 'ar',
    maleEdgeVoice: 'ar-SA-HamedNeural',
    femaleEdgeVoice: 'ar-SA-ZariyahNeural',
    maleVoiceLabel: 'Hamed (رجل · Edge Neural)',
    femaleVoiceLabel: 'Zariyah (امرأة · Edge Neural)',
    sampleGreeting: 'مرحباً! هذا اختبار للدبلجة الصوتية بجودة الاستوديو.',
  },
];

export function isValidTargetLanguage(code?: string): code is TargetLanguageCode {
  return TARGET_LANGUAGES.some((l) => l.code === code);
}

export function getTargetLanguageSpec(code?: string): TargetLanguageSpec {
  return TARGET_LANGUAGES.find((l) => l.code === code) || TARGET_LANGUAGES[0];
}

export function isGttsSupported(code?: string): boolean {
  return (code || 'ka') !== 'ka';
}

export function getAllowedEdgeVoices(): Set<string> {
  const set = new Set<string>();
  for (const lang of TARGET_LANGUAGES) {
    set.add(lang.maleEdgeVoice);
    set.add(lang.femaleEdgeVoice);
  }
  return set;
}

export type VoiceProfileId =
  | 'man'
  | 'woman'
  | 'child'
  | 'old_man'
  | 'old_woman'
  | 'young_man'
  | 'young_woman'
  | 'narrator';

export interface VoiceProfileSpec {
  id: VoiceProfileId;
  label: string;
  shortLabel: string;
  description: string;
  defaultBaseVoice: 'ka-GE-GiorgiNeural' | 'ka-GE-EkaNeural';
  defaultRate: number;
  defaultPitch: number;
  formantShift: number; // 1.0 = neutral, >1 = brighter/younger/child, <1 = deeper/older
  eqFilter: string;
  keywords: string[];
}

export const VOICE_PROFILES: VoiceProfileSpec[] = [
  {
    id: 'man',
    label: 'კაცი — სტანდარტული',
    shortLabel: 'კაცი',
    description: 'ბუნებრივი მამაკაცის ბარიტონი',
    defaultBaseVoice: 'ka-GE-GiorgiNeural',
    defaultRate: 0,
    defaultPitch: 0,
    formantShift: 1.0,
    eqFilter: 'highpass=f=75,equalizer=f=180:t=q:w=1.2:g=1.5',
    keywords: ['man', 'male', 'father', 'dad', 'guy', 'კაცი', 'მამაკაცი', 'მამა', 'გიორგი'],
  },
  {
    id: 'woman',
    label: 'ქალი — სტანდარტული',
    shortLabel: 'ქალი',
    description: 'მკაფიო ქალის სტუდიური ხმა',
    defaultBaseVoice: 'ka-GE-EkaNeural',
    defaultRate: 0,
    defaultPitch: 0,
    formantShift: 1.0,
    eqFilter: 'highpass=f=90,equalizer=f=3200:t=q:w=1.4:g=1.5',
    keywords: ['woman', 'female', 'mother', 'mom', 'lady', 'ქალი', 'დედა', 'ეკა'],
  },
  {
    id: 'child',
    label: 'ბავშვი — ბიჭუნა / გოგონა',
    shortLabel: 'ბავშვი',
    description: 'მაღალი ბავშვური ფორმანტი და ცოცხალი ტემპი',
    defaultBaseVoice: 'ka-GE-EkaNeural',
    defaultRate: 7,
    defaultPitch: 12,
    formantShift: 1.18,
    eqFilter: 'highpass=f=160,equalizer=f=3800:t=q:w=1.3:g=2.5,equalizer=f=220:t=q:w=1.2:g=-3',
    keywords: ['child', 'kid', 'boy', 'girl', 'baby', 'son', 'daughter', 'ბავშვი', 'ბიჭუნა', 'გოგონა', 'პატარა'],
  },
  {
    id: 'old_man',
    label: 'მოხუცი კაცი — ბაბუა',
    shortLabel: 'მოხუცი კაცი',
    description: 'დაბალი თბილი ფორმანტი და დინჯი რიტმი',
    defaultBaseVoice: 'ka-GE-GiorgiNeural',
    defaultRate: -9,
    defaultPitch: -8,
    formantShift: 0.89,
    eqFilter: 'highpass=f=65,equalizer=f=160:t=q:w=1.1:g=3.0,equalizer=f=2800:t=q:w=1.2:g=-2.5,lowpass=f=6800',
    keywords: ['old_man', 'old man', 'elderly_man', 'elderly man', 'grandpa', 'grandfather', 'old', 'მოხუცი კაცი', 'ბაბუა', 'პაპა', 'მოხუცი'],
  },
  {
    id: 'old_woman',
    label: 'მოხუცი ქალი — ბებია',
    shortLabel: 'მოხუცი ქალი',
    description: 'რბილი თბილი ტემბრი და მშვიდი მეტყველება',
    defaultBaseVoice: 'ka-GE-EkaNeural',
    defaultRate: -8,
    defaultPitch: -7,
    formantShift: 0.9,
    eqFilter: 'highpass=f=85,equalizer=f=260:t=q:w=1.2:g=2.0,equalizer=f=4200:t=q:w=1.3:g=-3.0,lowpass=f=7200',
    keywords: ['old_woman', 'old woman', 'elderly_woman', 'elderly woman', 'grandma', 'grandmother', 'ბებია', 'ბებო', 'მოხუცი ქალი'],
  },
  {
    id: 'young_man',
    label: 'ახალგაზრდა კაცი',
    shortLabel: 'ახალგ. კაცი',
    description: 'ენერგიული, ნათელი ახალგაზრდული ტემბრი',
    defaultBaseVoice: 'ka-GE-GiorgiNeural',
    defaultRate: 6,
    defaultPitch: 5,
    formantShift: 1.07,
    eqFilter: 'highpass=f=95,equalizer=f=2600:t=q:w=1.3:g=2.0',
    keywords: ['young_man', 'young man', 'teen_boy', 'youth', 'brother', 'ახალგაზრდა კაცი', 'ბიჭი', 'ძმა', 'ახალგაზრდა'],
  },
  {
    id: 'young_woman',
    label: 'ახალგაზრდა ქალი',
    shortLabel: 'ახალგ. ქალი',
    description: 'ხალისიანი, დინამიკური ახალგაზრდა ხმა',
    defaultBaseVoice: 'ka-GE-EkaNeural',
    defaultRate: 6,
    defaultPitch: 5,
    formantShift: 1.06,
    eqFilter: 'highpass=f=110,equalizer=f=3400:t=q:w=1.3:g=2.2',
    keywords: ['young_woman', 'young woman', 'teen_girl', 'sister', 'ახალგაზრდა ქალი', 'გოგო', 'და'],
  },
  {
    id: 'narrator',
    label: 'დრამატული დიქტორი / ბანი',
    shortLabel: 'დიქტორი',
    description: 'ღრმა კინო-ბასი დოკუმენტურისა და ტრეილერებისთვის',
    defaultBaseVoice: 'ka-GE-GiorgiNeural',
    defaultRate: -4,
    defaultPitch: -10,
    formantShift: 0.87,
    eqFilter: 'highpass=f=55,equalizer=f=115:t=q:w=1.0:g=4.0,equalizer=f=2200:t=q:w=1.2:g=1.5',
    keywords: ['narrator', 'announcer', 'deep', 'trailer', 'voiceover', 'დიქტორი', 'მთხრობელი', 'კომენტატორი'],
  },
];

export function getVoiceProfileSpec(profileId?: string): VoiceProfileSpec {
  const match = VOICE_PROFILES.find((p) => p.id === profileId);
  return match || VOICE_PROFILES[0];
}

export function inferVoiceProfileFromHint(raw?: string): VoiceProfileId | undefined {
  if (!raw || !raw.trim()) return undefined;
  const low = raw.trim().toLowerCase();

  // Direct ID match first
  const exact = VOICE_PROFILES.find((p) => p.id === low);
  if (exact) return exact.id;

  // Check more specific multi-word / age-qualified profiles before generic man/woman
  const priorityOrder: VoiceProfileId[] = [
    'child',
    'old_woman',
    'old_man',
    'young_woman',
    'young_man',
    'narrator',
    'woman',
    'man',
  ];
  for (const id of priorityOrder) {
    const spec = getVoiceProfileSpec(id);
    if (spec.keywords.some((kw) => low.includes(kw))) {
      return id;
    }
  }
  return undefined;
}

export function isFemaleBasedProfile(profileId?: VoiceProfileId): boolean {
  return (
    profileId === 'woman' ||
    profileId === 'child' ||
    profileId === 'old_woman' ||
    profileId === 'young_woman'
  );
}

export function getVoiceForProfileAndLanguage(
  profileId: VoiceProfileId | undefined,
  targetLang: TargetLanguageCode = 'ka',
): string {
  const spec = getTargetLanguageSpec(targetLang);
  return isFemaleBasedProfile(profileId) ? spec.femaleEdgeVoice : spec.maleEdgeVoice;
}

export function remapChannelsToTargetLanguage(
  channels: SpeakerChannel[],
  targetLang: TargetLanguageCode,
): SpeakerChannel[] {
  return channels.map((ch) => {
    if (ch.ttsEngine !== 'edge') return ch;
    const isFemale = ch.voiceProfile
      ? isFemaleBasedProfile(ch.voiceProfile)
      : TARGET_LANGUAGES.some((l) => l.femaleEdgeVoice === ch.voice);
    const langSpec = getTargetLanguageSpec(targetLang);
    return {
      ...ch,
      voice: isFemale ? langSpec.femaleEdgeVoice : langSpec.maleEdgeVoice,
    };
  });
}

export const MAX_SPEAKER_CHANNELS = 6;

export type ElevenLabsModelId =
  | 'eleven_v3'
  | 'eleven_multilingual_v2'
  | 'eleven_flash_v2_5'
  | 'eleven_turbo_v2_5';

export interface ElevenLabsModelSpec {
  id: ElevenLabsModelId;
  name: string;
  supportsGeorgian: boolean;
  supportsSpeed: boolean;
  supportsStyle: boolean;
  discreteStability: boolean;
  maxChars: number;
  badgeKa: string;
  badgeEn: string;
  badgeRu: string;
}

export const ELEVENLABS_MODELS: ElevenLabsModelSpec[] = [
  {
    id: 'eleven_v3',
    name: 'Eleven v3 (70+ ენა · ქართული ✓)',
    supportsGeorgian: true,
    supportsSpeed: false,
    supportsStyle: false,
    discreteStability: true,
    maxChars: 5000,
    badgeKa: 'ქართული ✓ · ყველაზე ბუნებრივი',
    badgeEn: 'Georgian ✓ · Most expressive',
    badgeRu: 'Грузинский ✓ · Самый естественный',
  },
  {
    id: 'eleven_multilingual_v2',
    name: 'Multilingual v2 (29 ენა)',
    supportsGeorgian: false,
    supportsSpeed: true,
    supportsStyle: true,
    discreteStability: false,
    maxChars: 10000,
    badgeKa: 'სტაბილური თხრობა (EN/RU/DE...)',
    badgeEn: 'Stable narration (29 languages)',
    badgeRu: 'Стабильная озвучка (29 языков)',
  },
  {
    id: 'eleven_flash_v2_5',
    name: 'Flash v2.5 (32 ენა · 50% იაფი)',
    supportsGeorgian: false,
    supportsSpeed: true,
    supportsStyle: true,
    discreteStability: false,
    maxChars: 40000,
    badgeKa: 'ულტრა-სწრაფი · ეკონომიური',
    badgeEn: 'Ultra-fast · 50% lower credit cost',
    badgeRu: 'Ультра-быстрый · 50% экономия',
  },
  {
    id: 'eleven_turbo_v2_5',
    name: 'Turbo v2.5 (32 ენა)',
    supportsGeorgian: false,
    supportsSpeed: true,
    supportsStyle: true,
    discreteStability: false,
    maxChars: 40000,
    badgeKa: 'სწრაფი და ბალანსირებული',
    badgeEn: 'Fast & balanced quality',
    badgeRu: 'Быстрый и сбалансированный',
  },
];

export interface ElevenLabsChannelSettings {
  modelId: ElevenLabsModelId;
  stability: number; // 0.0 to 1.0 (snapped to 0.0 | 0.5 | 1.0 for eleven_v3)
  similarityBoost: number; // 0.0 to 1.0
  style: number; // 0.0 to 1.0 (used by v2/v2.5)
  useSpeakerBoost: boolean; // used by v2/v2.5
  speed: number; // 0.7 to 1.2 (used by v2/v2.5)
  voiceName?: string;
}

export function getDefaultElevenLabsModel(targetLang: TargetLanguageCode = 'ka'): ElevenLabsModelId {
  return targetLang === 'ka' ? 'eleven_v3' : 'eleven_multilingual_v2';
}

export function createDefaultElevenLabsSettings(
  targetLang: TargetLanguageCode = 'ka',
): ElevenLabsChannelSettings {
  return {
    modelId: getDefaultElevenLabsModel(targetLang),
    stability: 0.5,
    similarityBoost: 0.75,
    style: 0.0,
    useSpeakerBoost: true,
    speed: 1.0,
  };
}

export interface ElevenLabsVoiceSummary {
  voiceId: string;
  name: string;
  category: string;
  accent?: string;
  gender?: string;
  age?: string;
  useCase?: string;
  description?: string;
  previewUrl?: string;
}

export interface ElevenLabsSubscriptionInfo {
  tier: string;
  characterCount: number;
  characterLimit: number;
  remainingCharacters: number;
  nextResetUnix?: number;
}

export interface ElevenLabsConnectResponse {
  ok: boolean;
  usingServerKey: boolean;
  voices: ElevenLabsVoiceSummary[];
  subscription: ElevenLabsSubscriptionInfo | null;
}

export interface SpeakerChannel {
  id: string;
  name: string;
  color: string;
  voiceProfile?: VoiceProfileId;
  ttsEngine: TtsEngine;
  voice: string;
  rate: number; // -20 to +25 (%)
  pitch: number; // -20 to +20 (Hz)
  volume: number; // 0.50 to 1.40
  muted?: boolean;
  solo?: boolean;
  elevenLabs?: ElevenLabsChannelSettings;
  customVoiceId?: string;
  customVoiceProfile?: VoiceAcousticProfile;
}

export const DEFAULT_SPEAKER_CHANNELS: SpeakerChannel[] = [
  {
    id: 'ch1',
    name: 'კაცი — გიორგი',
    color: '#d4a853',
    voiceProfile: 'man',
    ttsEngine: 'edge',
    voice: 'ka-GE-GiorgiNeural',
    rate: 0,
    pitch: 0,
    volume: 1.0,
    muted: false,
    solo: false,
  },
  {
    id: 'ch2',
    name: 'ქალი — ეკა',
    color: '#38bdf8',
    voiceProfile: 'woman',
    ttsEngine: 'edge',
    voice: 'ka-GE-EkaNeural',
    rate: 0,
    pitch: 0,
    volume: 1.0,
    muted: false,
    solo: false,
  },
  {
    id: 'ch3',
    name: 'ბავშვი',
    color: '#f472b6',
    voiceProfile: 'child',
    ttsEngine: 'edge',
    voice: 'ka-GE-EkaNeural',
    rate: 7,
    pitch: 12,
    volume: 1.0,
    muted: false,
    solo: false,
  },
  {
    id: 'ch4',
    name: 'მოხუცი კაცი — ბაბუა',
    color: '#a78bfa',
    voiceProfile: 'old_man',
    ttsEngine: 'edge',
    voice: 'ka-GE-GiorgiNeural',
    rate: -9,
    pitch: -8,
    volume: 1.0,
    muted: false,
    solo: false,
  },
  {
    id: 'ch5',
    name: 'მოხუცი ქალი — ბებია',
    color: '#34d399',
    voiceProfile: 'old_woman',
    ttsEngine: 'edge',
    voice: 'ka-GE-EkaNeural',
    rate: -8,
    pitch: -7,
    volume: 1.0,
    muted: false,
    solo: false,
  },
  {
    id: 'ch6',
    name: 'ახალგაზრდა კაცი',
    color: '#fb923c',
    voiceProfile: 'young_man',
    ttsEngine: 'edge',
    voice: 'ka-GE-GiorgiNeural',
    rate: 6,
    pitch: 5,
    volume: 1.0,
    muted: false,
    solo: false,
  },
];

export interface Segment {
  id: number;
  start: number;
  end: number;
  original: string;
  text: string;
  tts_text: string;
  channelId?: string;
  speaker?: string;
  voiceProfile?: VoiceProfileId;
  emotion?: SegmentEmotion;
  pauseAfterMs?: number;
}

export interface PlacedSegment {
  id: number;
  orig_start: number;
  orig_end: number;
  actual_start: number;
  actual_end: number;
  raw_dur: number;
  placed_dur: number;
  speed: number;
  native_rate?: number;
  text: string;
  tts_text: string;
  engine_used: string;
  channelId?: string;
  channelName?: string;
  voiceProfile?: VoiceProfileId;
}

export type JobStatus =
  | 'queued'
  | 'processing'
  | 'ready_for_render'
  | 'rendering'
  | 'completed'
  | 'error';

export type TtsEngine = 'edge' | 'gtts' | 'gemini' | 'elevenlabs';
export type MixMode = 'keep_music_free' | 'duck_original' | 'pure_georgian' | 'custom_bg_or_ai';
export type PrepareMode = 'json_direct' | 'ai_auto' | 'personal_voice';
export type VoiceSourceMode = 'segments' | 'personal_track';
export type AudioTimingMode = 'timecoded' | 'sequential';

export interface SegmentRecordingMeta {
  durationSec: number;
  name: string;
  uploadedAtMs: number;
}

export type UserPlan = 'free' | 'pro' | 'agency';
export type UserRole = 'user' | 'admin';
export type StorageMode = 'cloud' | 'local' | 'session';
export type WorkspaceView =
  | 'studio'
  | 'audio_studio'
  | 'voices'
  | 'projects'
  | 'channels'
  | 'billing'
  | 'admin';

export interface ChannelVideoItem {
  id: string;
  title: string;
  url: string;
  duration: number;
  thumbnail?: string;
  uploader?: string;
}

export interface ChannelInspectResponse {
  ok: boolean;
  channelTitle: string;
  channelUrl: string;
  platform: 'youtube' | 'tiktok' | 'instagram' | 'other';
  videos: ChannelVideoItem[];
}

export interface UserProfileRecord {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  role: UserRole;
  plan: UserPlan;
  storagePreference: StorageMode;
  monthlyRendersCount: number;
  monthlyMinutesUsed: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SavedProjectRecord {
  id: string;
  ownerId: string;
  title: string;
  sourceUrl: string;
  sourceName: string;
  duration: number;
  status: 'draft' | 'ready' | 'completed';
  segments: Segment[];
  speakerChannels: SpeakerChannel[];
  mixMode: MixMode;
  musicVolume: number;
  vocalSuppression: number;
  maxAtempo: number;
  embedSubtitles: boolean;
  segmentCount: number;
  storageOrigin: 'cloud' | 'local';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SavedChannelRecord {
  id: string;
  ownerId: string;
  title: string;
  url: string;
  platform: 'youtube' | 'tiktok' | 'instagram' | 'other';
  videoCount: number;
  storageOrigin: 'cloud' | 'local';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface PlanUpgradeRequestRecord {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  currentPlan: UserPlan;
  requestedPlan: 'pro' | 'agency';
  note: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface PlatformConfigRecord {
  announcement: string;
  announcementActive: boolean;
  freeMonthlyMinutes: number;
  proMonthlyMinutes: number;
  agencyMonthlyMinutes: number;
  maintenanceNotice: boolean;
  updatedAtMs: number;
}

export interface PlanTierMeta {
  id: UserPlan;
  name: string;
  audience: string;
  priceGel: string;
  cadence: string;
  monthlyMinutesDefault: number;
  maxChannels: number;
  maxSavedProjects: string;
  features: string[];
}

export const PLAN_CATALOG: PlanTierMeta[] = [
  {
    id: 'free',
    name: 'Starter უფასო',
    audience: 'ინდივიდუალური კრეატორებისთვის',
    priceGel: '0 ₾',
    cadence: 'მუდმივად უფასო',
    monthlyMinutesDefault: 60,
    maxChannels: 2,
    maxSavedProjects: '10 პროექტი',
    features: [
      '100% უფასო JSON + Edge Neural TTS',
      '2 დიქტორის აუდიო არხი მიქშერში',
      'ლოკალური FFmpeg ვოკალის ჩახშობა',
      'YouTube არხების სკანირება',
    ],
  },
  {
    id: 'pro',
    name: 'Studio Pro',
    audience: 'აქტიური YouTube არხებისთვის',
    priceGel: '49 ₾',
    cadence: 'თვეში',
    monthlyMinutesDefault: 600,
    maxChannels: 6,
    maxSavedProjects: '100 პროექტი',
    features: [
      '6 პერსონაჟის არხი (კაცი, ქალი, ბავშვი, მოხუცი, ახალგაზრდა)',
      'ღრუბლოვანი სინქრონიზაცია მოწყობილობებს შორის',
      'Gemini AI ავტო-თარგმანი და პერსონაჟების ამოცნობა',
      'შენახული არხების შეუზღუდავი სია',
    ],
  },
  {
    id: 'agency',
    name: 'Agency VIP',
    audience: 'დუბლირების სტუდიებისა და გუნდებისთვის',
    priceGel: '149 ₾',
    cadence: 'თვეში',
    monthlyMinutesDefault: 3000,
    maxChannels: 6,
    maxSavedProjects: 'შეუზღუდავი',
    features: [
      'პრიორიტეტული მასტერინგი და 3000 წუთი/თვეში',
      'სრული 6-არხიანი მრავალხმიანი პერსონაჟების სტუდია',
      'AI Demucs ინსტრუმენტალის მხარდაჭერა',
      'პერსონალური ადმინისტრატორის მხარდაჭერა',
    ],
  },
];

export interface HealthResponse {
  ok: boolean;
  ffmpeg: boolean;
  ffprobe: boolean;
  ytDlp: boolean;
  geminiConfigured: boolean;
  replicateConfigured?: boolean;
  elevenLabsConfigured?: boolean;
  lipSyncConfigured?: boolean;
  freeTtsEngines: ('edge' | 'gtts')[];
}

export interface JobStatusResponse {
  jobId: string;
  status: JobStatus;
  progress: number;
  logs: string[];
  error?: string;
  duration: number;
  audioChannels: number;
  sourceName?: string;
  isAudioOnly?: boolean;
  targetLang?: TargetLanguageCode;
  segments: Segment[];
  placedSegments: PlacedSegment[];
  hasCustomBg: boolean;
  customBgName?: string;
  hasPersonalVoice?: boolean;
  personalVoiceName?: string;
  personalVoiceDuration?: number;
  segmentRecordings?: Record<number, SegmentRecordingMeta>;
  hasSource: boolean;
  hasMp4: boolean;
  hasMp3: boolean;
  hasWav: boolean;
  hasMixMp3?: boolean;
  hasMixWav?: boolean;
  hasOriginalAudio?: boolean;
  hasBgMp3: boolean;
  hasSrt: boolean;
  hasVtt?: boolean;
  hasAss?: boolean;
  hasJson: boolean;
  hasWatermark?: boolean;
  watermarkName?: string;
  hasIntroVideo?: boolean;
  introVideoName?: string;
  hasOutroVideo?: boolean;
  outroVideoName?: string;
  videoTranscoded?: boolean;
  sourceVideoCodec?: string;
  sourcePixFmt?: string;
  masteringPreset?: MasteringPresetId;
  ttsCacheHits?: number;
  ttsCacheTotal?: number;
  renderCompletedAt?: number;
}

export type WatermarkPosition = 'top_right' | 'top_left' | 'bottom_right' | 'bottom_left';

export interface ViralClipSuggestion {
  id: string;
  title: string;
  hookReason: string;
  startSec: number;
  endSec: number;
  score: number;
}

export type MasteringPresetId = 'broadcast_14' | 'reels_punch' | 'podcast_warm' | 'raw_none';
export type SubtitleBurnSize = 'small' | 'medium' | 'large';
export type SubtitleBurnPosition = 'bottom' | 'middle' | 'top';
export type SubtitleBurnStyle = 'outline' | 'box';

export interface SubtitleStyleOptions {
  size: SubtitleBurnSize;
  position: SubtitleBurnPosition;
  style: SubtitleBurnStyle;
  bilingual?: boolean;
}

export type DurationFitMeasureMode = 'edge_tts' | 'fast_chars' | 'active_tts';
export type DurationFitDirection = 'shorten' | 'expand' | 'ok';

export interface MeasuredSegmentDuration {
  id: number;
  slotSec: number;
  availableSec: number;
  measuredSec: number;
  ratio: number;
  direction: DurationFitDirection;
  engineUsed: string;
}

export interface FittedSegmentResult {
  id: number;
  changed: boolean;
  prevText: string;
  prevTtsText: string;
  text: string;
  tts_text: string;
  slotSec: number;
  beforeSec: number;
  afterSec: number;
  direction: DurationFitDirection;
  passes: number;
}

export interface MeasureSegmentsRequest {
  segments: Segment[];
  targetSegmentIds?: number[];
  measureMode: DurationFitMeasureMode;
  targetLang?: TargetLanguageCode;
  minGap?: number;
  speakerChannels?: SpeakerChannel[];
  ttsEngine?: TtsEngine;
  voice?: string;
  rate?: number;
  pitch?: number;
  elevenLabs?: ElevenLabsChannelSettings;
}

export interface MeasureSegmentsResponse {
  ok: boolean;
  measureMode: DurationFitMeasureMode;
  measurements: MeasuredSegmentDuration[];
}

export interface FitSegmentsRequest extends MeasureSegmentsRequest {
  /** Thresholds: defaults are maxRatio=1.05 (>105% shorten), minRatio=0.75 (<75% expand) */
  maxRatio?: number;
  minRatio?: number;
}

export interface FitSegmentsResponse {
  ok: boolean;
  measureMode: DurationFitMeasureMode;
  results: FittedSegmentResult[];
  updatedSegments: Segment[];
  changedCount: number;
  measuredCount: number;
}

export type AudioFlowMode = 'cap_pauses' | 'continuous' | 'original';

export interface RenderRequest {
  jobId: string;
  segments: Segment[];
  ttsEngine: TtsEngine;
  voice: string;
  rate: number; // -20 to +25 (%)
  pitch: number; // -20 to +20 (Hz)
  speakerChannels?: SpeakerChannel[];
  elevenLabs?: ElevenLabsChannelSettings;
  mixMode: MixMode;
  musicVolume: number; // 0.10 to 1.00
  vocalSuppression: number; // 0.02 (strong) to 0.15 (soft)
  maxAtempo: number; // 1.00 to 1.80
  strictSync?: boolean; // default true — zero-drift catch-up
  minGap?: number; // default 0.08s — pause-first minimum gap between phrases
  aiFitDuration?: boolean; // optional AI isochronous duration-fitting before synthesis
  aiFitMeasureMode?: DurationFitMeasureMode;
  embedSubtitles: boolean;
  audioOnly?: boolean;
  audioFlowMode?: AudioFlowMode;
  maxPauseSec?: number;
  trimInternalPauses?: boolean;
  masteringPreset?: MasteringPresetId;
  targetLang?: TargetLanguageCode;
  glossaryRules?: GlossaryRule[];
  voiceSourceMode?: VoiceSourceMode;
  watermarkPosition?: WatermarkPosition;
  watermarkOpacity?: number; // 0.2 to 1.0
  watermarkScale?: number; // 0.08 to 0.28 of video width
  personalVoiceOffsetSec?: number;
  personalVoiceVolume?: number;
  personalVoiceDenoise?: boolean;
  personalVoiceNormalize?: boolean;
}

export type AudioInputFormat = 'auto' | 'plain_text' | 'json';

export interface AudioFromJsonRequest {
  segments?: Segment[];
  segmentsJson?: string;
  inputFormat?: AudioInputFormat;
  rawText?: string;
  timingMode: AudioTimingMode;
  pauseBetweenMs: number; // 150 to 2500 (for sequential mode)
  maxAtempo: number; // 1.00 to 1.60 (for timecoded mode)
  minGap?: number; // default 0.08s
  trimInternalPauses?: boolean;
  speakerChannels?: SpeakerChannel[];
  elevenLabs?: ElevenLabsChannelSettings;
  ttsEngine: TtsEngine;
  voice: string;
  rate: number;
  pitch: number;
  title?: string;
  targetLang?: TargetLanguageCode;
  bgAudioUploadId?: string;
  musicVolume?: number;
  masteringPreset?: MasteringPresetId;
  glossaryRules?: GlossaryRule[];
}

export interface ParseSegmentsOptions {
  allowTimeless?: boolean;
  defaultPauseSec?: number;
}

export interface ParseSegmentsResult {
  ok: boolean;
  segments: Segment[];
  hasTimestamps: boolean;
  suggestedChannels: SpeakerChannel[];
  durationHint?: number;
  sourceLanguage?: string;
  digitSegmentIds: number[];
  totalSpan: number;
  summary: string;
  error?: string;
  warnings: string[];
}

export interface SegmentFitInfo {
  syllables: number;
  estSec: number;
  slotSec: number;
  availableSec: number;
  ratio: number;
  status: 'under' | 'fit' | 'tight' | 'overflow';
  hasDigits: boolean;
}

/**
 * Converts numeric seconds OR timecode strings ("MM:SS.mmm", "HH:MM:SS,mmm", "12.5s") to float seconds.
 */
export function parseFlexibleTimestamp(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
    return val;
  }
  if (typeof val !== 'string') return null;

  const trimmed = val.trim().replace(',', '.').replace(/s$/i, '');
  if (!trimmed) return null;

  // Plain numeric string
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }

  // MM:SS(.mmm) or HH:MM:SS(.mmm)
  const parts = trimmed.split(':');
  if (parts.length === 2 || parts.length === 3) {
    const nums = parts.map((p) => Number(p.trim()));
    if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;
    if (nums.length === 2) {
      return nums[0] * 60 + nums[1];
    }
    return nums[0] * 3600 + nums[1] * 60 + nums[2];
  }

  return null;
}

function extractOuterJsonBlock(input: string): string {
  let cleaned = input.trim();

  // Remove BOM if present
  if (cleaned.charCodeAt(0) === 0xfeff) {
    cleaned = cleaned.slice(1).trim();
  }

  // Strip markdown code fences if present
  const fenceMatch = cleaned.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  if (fenceMatch && fenceMatch[1]) {
    cleaned = fenceMatch[1].trim();
  }

  // Locate outermost { ... } or [ ... ]
  const firstObj = cleaned.indexOf('{');
  const firstArr = cleaned.indexOf('[');
  let startIdx = -1;
  let openChar = '';
  let closeChar = '';

  if (firstObj !== -1 && (firstArr === -1 || firstObj < firstArr)) {
    startIdx = firstObj;
    openChar = '{';
    closeChar = '}';
  } else if (firstArr !== -1) {
    startIdx = firstArr;
    openChar = '[';
    closeChar = ']';
  }

  if (startIdx === -1) return cleaned;

  const endIdx = cleaned.lastIndexOf(closeChar);
  if (endIdx > startIdx) {
    return cleaned.slice(startIdx, endIdx + 1);
  }
  return cleaned.slice(startIdx);
}

function tryJsonParseForgiving(raw: string): unknown {
  const block = extractOuterJsonBlock(raw);
  try {
    return JSON.parse(block);
  } catch {
    // Retry after normalizing smart quotes and trailing commas
    const normalized = block
      .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/,\s*([}\]])/g, '$1');
    return JSON.parse(normalized);
  }
}

function pickFirstString(obj: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === 'string' && v.trim().length > 0) {
      return v.trim();
    }
  }
  return '';
}

function pickFirstTimestamp(obj: Record<string, unknown>, keys: string[]): number | null {
  for (const k of keys) {
    if (k in obj) {
      const parsed = parseFlexibleTimestamp(obj[k]);
      if (parsed !== null) return parsed;
    }
  }
  return null;
}

/**
 * Smart forgiving JSON parser for transcripts/translations pasted from Gemini Chat or uploaded as .json.
 * Supports both timestamped video scripts and timeless dialogue/narration JSONs (when allowTimeless = true),
 * plus automatic character/speaker voice profile detection across up to 6 channels.
 */
export function parseFlexibleSegmentsJson(
  raw: string,
  options: ParseSegmentsOptions = {},
): ParseSegmentsResult {
  const allowTimeless = Boolean(options.allowTimeless);
  const defaultPauseSec = Math.max(0.1, Number(options.defaultPauseSec ?? 0.4));

  if (!raw || !raw.trim()) {
    return {
      ok: false,
      segments: [],
      hasTimestamps: false,
      suggestedChannels: DEFAULT_SPEAKER_CHANNELS.slice(0, 2),
      digitSegmentIds: [],
      totalSpan: 0,
      summary: '',
      error: 'JSON ველი ცარიელია. ჩასვით Gemini-ს ჩატში მომზადებული JSON ან ატვირთეთ .json ფაილი.',
      warnings: [],
    };
  }

  let parsed: unknown;
  try {
    parsed = tryJsonParseForgiving(raw);
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'უცნობი სინტაქსური შეცდომა';
    return {
      ok: false,
      segments: [],
      hasTimestamps: false,
      suggestedChannels: DEFAULT_SPEAKER_CHANNELS.slice(0, 2),
      digitSegmentIds: [],
      totalSpan: 0,
      summary: '',
      error: `JSON-ის წაკითხვა ვერ მოხერხდა: ${detail}. შეამოწმეთ ფრჩხილები და მძიმეები.`,
      warnings: [],
    };
  }

  let rawList: unknown[] | null = null;
  let durationHint: number | undefined;
  let sourceLanguage: string | undefined;

  if (Array.isArray(parsed)) {
    rawList = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const rec = parsed as Record<string, unknown>;
    const dur = parseFlexibleTimestamp(rec.duration ?? rec.video_duration ?? rec.total_duration);
    if (dur !== null && dur > 0) durationHint = dur;

    if (typeof rec.language === 'string') sourceLanguage = rec.language;
    else if (typeof rec.source_language === 'string') sourceLanguage = rec.source_language;

    const candidates = [
      rec.segments,
      rec.subtitles,
      rec.dialogue,
      rec.lines,
      rec.script,
      rec.transcript,
      rec.items,
      rec.entries,
      rec.cues,
    ];
    for (const c of candidates) {
      if (Array.isArray(c)) {
        rawList = c;
        break;
      }
    }
  }

  if (!rawList) {
    return {
      ok: false,
      segments: [],
      hasTimestamps: false,
      suggestedChannels: DEFAULT_SPEAKER_CHANNELS.slice(0, 2),
      digitSegmentIds: [],
      totalSpan: 0,
      summary: '',
      error:
        'JSON-ში ვერ მოიძებნა სეგმენტების მასივი. გამოიყენეთ {"segments": [...]} ან პირდაპირი [...] ფორმატი.',
      warnings: [],
    };
  }

  const normalized: Segment[] = [];
  const warnings: string[] = [];
  const channelOrder = ['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6'];
  const paletteColors = ['#d4a853', '#38bdf8', '#f472b6', '#a78bfa', '#34d399', '#fb923c'];

  const speakerKeyToChannel = new Map<string, string>();
  const builtChannels = new Map<string, SpeakerChannel>();

  const ensureChannelRecord = (
    channelId: string,
    rawSpeaker: string,
    inferredProfile?: VoiceProfileId,
  ): void => {
    const existing = builtChannels.get(channelId);
    if (existing) {
      if (inferredProfile && !existing.voiceProfile) {
        const spec = getVoiceProfileSpec(inferredProfile);
        existing.voiceProfile = inferredProfile;
        existing.voice = spec.defaultBaseVoice;
        existing.rate = spec.defaultRate;
        existing.pitch = spec.defaultPitch;
      }
      return;
    }

    const idx = Math.max(0, channelOrder.indexOf(channelId));
    const defTemplate = DEFAULT_SPEAKER_CHANNELS[idx] || DEFAULT_SPEAKER_CHANNELS[0];
    const profileId: VoiceProfileId = inferredProfile || defTemplate.voiceProfile || 'man';
    const spec = getVoiceProfileSpec(profileId);
    const label = rawSpeaker.trim()
      ? rawSpeaker.trim().slice(0, 40)
      : inferredProfile
        ? spec.label
        : defTemplate.name;

    builtChannels.set(channelId, {
      id: channelId,
      name: label,
      color: paletteColors[idx % paletteColors.length],
      voiceProfile: profileId,
      ttsEngine: 'edge',
      voice: spec.defaultBaseVoice,
      rate: spec.defaultRate,
      pitch: spec.defaultPitch,
      volume: 1.0,
      muted: false,
      solo: false,
    });
  };

  const resolveChannelId = (
    rawChannel: string,
    rawSpeaker: string,
    inferredProfile?: VoiceProfileId,
  ): string => {
    const cleanCh = rawChannel.trim().toLowerCase();
    if (channelOrder.includes(cleanCh)) {
      ensureChannelRecord(cleanCh, rawSpeaker, inferredProfile);
      return cleanCh;
    }
    if (/^[1-6]$/.test(cleanCh)) {
      const id = `ch${cleanCh}`;
      ensureChannelRecord(id, rawSpeaker, inferredProfile);
      return id;
    }

    const spKey = (rawSpeaker.trim() || inferredProfile || '').toLowerCase();
    if (!spKey) {
      ensureChannelRecord('ch1', '', inferredProfile);
      return 'ch1';
    }

    const existing = speakerKeyToChannel.get(spKey);
    if (existing) return existing;

    const nextIdx = Math.min(channelOrder.length - 1, speakerKeyToChannel.size);
    const assigned = channelOrder[nextIdx];
    speakerKeyToChannel.set(spKey, assigned);
    ensureChannelRecord(assigned, rawSpeaker, inferredProfile);
    return assigned;
  };

  let explicitTimestampCount = 0;
  let runningCursor = 0;

  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];

    // Support plain string array items (e.g., ["გამარჯობა", "როგორ ხართ?"]) when allowTimeless
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (!trimmed) continue;
      if (!allowTimeless) {
        warnings.push(`ჩანაწერი #${i + 1} გამოტოვებულია (საჭიროა start/end ტაიმკოდები).`);
        continue;
      }
      const est = Math.max(0.6, estimateGeorgianDuration(trimmed));
      const startVal = Number(runningCursor.toFixed(3));
      const endVal = Number((runningCursor + est).toFixed(3));
      runningCursor = endVal + defaultPauseSec;
      ensureChannelRecord('ch1', '', 'man');
      normalized.push({
        id: 0,
        start: startVal,
        end: endVal,
        original: '',
        text: trimmed,
        tts_text: trimmed,
        channelId: 'ch1',
        voiceProfile: 'man',
      });
      continue;
    }

    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;

    const original = pickFirstString(rec, [
      'original',
      'he',
      'hebrew',
      'source',
      'src',
      'orig',
      'source_text',
    ]);

    const text = pickFirstString(rec, [
      'text',
      'ka',
      'georgian',
      'translation',
      'translated',
      'ka_text',
      'georgian_text',
      'line',
      'phrase',
      'content',
    ]);

    const explicitTts = pickFirstString(rec, ['tts_text', 'speech_text', 'spoken_text']);
    const finalText = text || explicitTts;
    if (!finalText) continue;
    const finalTts = explicitTts || finalText;

    const rawStart = pickFirstTimestamp(rec, ['start', 'start_time', 'from', 'startTime', 'begin']);
    let start: number;
    let end: number;

    if (rawStart !== null) {
      explicitTimestampCount++;
      start = rawStart;
      const rawEnd = pickFirstTimestamp(rec, ['end', 'end_time', 'to', 'endTime', 'stop']);
      if (rawEnd !== null && rawEnd > start) {
        end = rawEnd;
      } else {
        const est = Math.max(0.5, estimateGeorgianDuration(finalTts));
        end = Number((start + est).toFixed(3));
      }
      runningCursor = Math.max(runningCursor, end + defaultPauseSec);
    } else if (allowTimeless) {
      const est = Math.max(0.6, estimateGeorgianDuration(finalTts));
      start = Number(runningCursor.toFixed(3));
      end = Number((runningCursor + est).toFixed(3));
      runningCursor = end + defaultPauseSec;
    } else {
      warnings.push(`ჩანაწერი #${i + 1} გამოტოვებულია (ვერ მოიძებნა სწორი start დრო).`);
      continue;
    }

    const rawChannel = pickFirstString(rec, ['channelId', 'channel_id', 'channel', 'voice_channel']);
    const rawSpeaker = pickFirstString(rec, ['speaker', 'role', 'character', 'actor', 'name']);
    const rawProfile = pickFirstString(rec, [
      'voice_profile',
      'voiceProfile',
      'voice_type',
      'voiceType',
      'age_gender',
      'persona',
    ]);
    const inferredProfile =
      inferVoiceProfileFromHint(rawProfile) || inferVoiceProfileFromHint(rawSpeaker);

    const channelId = resolveChannelId(rawChannel, rawSpeaker, inferredProfile);

    normalized.push({
      id: 0,
      start: Number(start.toFixed(3)),
      end: Number(end.toFixed(3)),
      original,
      text: finalText,
      tts_text: finalTts,
      channelId,
      speaker: rawSpeaker || undefined,
      voiceProfile: inferredProfile,
    });
  }

  if (normalized.length === 0) {
    return {
      ok: false,
      segments: [],
      hasTimestamps: false,
      suggestedChannels: DEFAULT_SPEAKER_CHANNELS.slice(0, 2),
      digitSegmentIds: [],
      totalSpan: 0,
      summary: '',
      error: 'JSON-ში არცერთი ვალიდური ქართული ტექსტის სეგმენტი არ მოიძებნა.',
      warnings,
    };
  }

  const hasTimestamps = explicitTimestampCount > 0;
  if (hasTimestamps) {
    normalized.sort((a, b) => a.start - b.start || a.end - b.end);
  }

  const digitSegmentIds: number[] = [];
  for (let i = 0; i < normalized.length; i++) {
    normalized[i].id = i + 1;
    if (/\d+/.test(normalized[i].tts_text)) {
      digitSegmentIds.push(normalized[i].id);
    }
  }

  // Build ordered suggested channels list (at least 2 default channels if only 1 detected)
  const suggestedChannels = Array.from(builtChannels.values()).sort(
    (a, b) => channelOrder.indexOf(a.id) - channelOrder.indexOf(b.id),
  );
  if (suggestedChannels.length === 0) {
    suggestedChannels.push({ ...DEFAULT_SPEAKER_CHANNELS[0] }, { ...DEFAULT_SPEAKER_CHANNELS[1] });
  } else if (suggestedChannels.length === 1) {
    const second = DEFAULT_SPEAKER_CHANNELS.find((d) => d.id !== suggestedChannels[0].id);
    if (second) suggestedChannels.push({ ...second });
  }

  const totalSpan = Number(
    Math.max(durationHint ?? 0, normalized[normalized.length - 1].end).toFixed(2),
  );

  const timingLabel = hasTimestamps ? 'ტაიმკოდებით' : 'ტაიმკოდების გარეშე (უწყვეტი)';
  const speakerCount = Math.max(1, builtChannels.size);
  let summary = `ნაპოვნია ${normalized.length} სეგმენტი · ${speakerCount} პერსონაჟი · ${timingLabel} · ~${formatTimecode(totalSpan)}`;
  if (digitSegmentIds.length > 0) {
    const previewIds = digitSegmentIds.slice(0, 6).map((id) => `#${id}`).join(', ');
    const more = digitSegmentIds.length > 6 ? ` (+${digitSegmentIds.length - 6})` : '';
    summary += ` · ციფრები tts_text-ში: ${previewIds}${more}`;
  }

  return {
    ok: true,
    segments: normalized,
    hasTimestamps,
    suggestedChannels: suggestedChannels.slice(0, MAX_SPEAKER_CHANNELS),
    durationHint,
    sourceLanguage,
    digitSegmentIds,
    totalSpan,
    summary,
    warnings,
  };
}

/**
 * Counts Georgian vowels (ა, ე, ი, ო, უ) as syllable count proxy.
 */
export function countGeorgianSyllables(text: string): number {
  const matches = text.match(/[აეიოუ]/g);
  if (matches && matches.length > 0) return matches.length;
  // Fallback for Latin/numeric words so estimate isn't zero
  const fallback = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, fallback * 2);
}

/**
 * Estimates spoken Georgian duration at 5.5 syllables/sec plus light punctuation breath.
 */
export function estimateGeorgianDuration(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const syllables = countGeorgianSyllables(trimmed);
  const pauses = (trimmed.match(/[,;:.!?—–]/g) || []).length * 0.08;
  return Number((syllables / 5.5 + pauses).toFixed(2));
}

/**
 * Language-aware spoken duration estimator (seconds) for fast_chars mode.
 */
export function estimateSpokenDuration(
  text: string,
  targetLang: TargetLanguageCode = 'ka',
): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  if (targetLang === 'ka') {
    return estimateGeorgianDuration(trimmed);
  }
  const pauses = (trimmed.match(/[,;:.!?—–،؟]/g) || []).length * 0.09;
  const charsNoSpace = trimmed.replace(/\s+/g, '').length;
  // Average natural dubbing speaking speed in non-space chars/sec per language
  const charsPerSecMap: Record<TargetLanguageCode, number> = {
    ka: 13.5,
    en: 13.8,
    ru: 13.2,
    tr: 13.5,
    de: 13.0,
    fr: 14.2,
    es: 15.0,
    it: 14.8,
    he: 11.2,
    ar: 11.5,
  };
  const cps = charsPerSecMap[targetLang] || 13.5;
  return Number(Math.max(0.2, charsNoSpace / cps + pauses).toFixed(2));
}

export function getSegmentFitInfo(
  seg: Segment,
  nextSegStart?: number,
  minGap = 0.08,
  targetLang: TargetLanguageCode = 'ka',
  measuredSecOverride?: number,
): SegmentFitInfo {
  const syllables = countGeorgianSyllables(seg.tts_text || seg.text);
  const estSec =
    typeof measuredSecOverride === 'number' && Number.isFinite(measuredSecOverride) && measuredSecOverride > 0
      ? Number(measuredSecOverride.toFixed(2))
      : estimateSpokenDuration(seg.tts_text || seg.text, targetLang);
  const slotSec = Math.max(0.25, seg.end - seg.start);
  const availableSec =
    typeof nextSegStart === 'number' && nextSegStart > seg.end
      ? Math.max(slotSec, nextSegStart - seg.start - minGap)
      : slotSec;
  const ratio = Number((estSec / slotSec).toFixed(2));

  let status: 'under' | 'fit' | 'tight' | 'overflow' = 'fit';
  if (ratio > 1.35) {
    status = 'overflow';
  } else if (ratio > 1.05) {
    status = 'tight';
  } else if (ratio < 0.75) {
    status = 'under';
  }

  return {
    syllables,
    estSec,
    slotSec: Number(slotSec.toFixed(2)),
    availableSec: Number(availableSec.toFixed(2)),
    ratio,
    status,
    hasDigits: /\d+/.test(seg.tts_text || ''),
  };
}

export interface ExternalDurationPromptOptions {
  segments: Segment[];
  targetLang: TargetLanguageCode;
  measuredMap?: Map<number, MeasuredSegmentDuration>;
  onlyMismatched?: boolean;
  targetSegmentIds?: number[];
  minGap?: number;
  maxRatio?: number;
  minRatio?: number;
}

/**
 * Builds a copy-ready prompt for external AI tools (Gemini Web, ChatGPT, Claude)
 * to adjust translated phrasing length to match original audio duration with 100% meaning preserved.
 */
export function buildExternalDurationFitPrompt(
  opts: ExternalDurationPromptOptions,
): { prompt: string; count: number; ids: number[] } {
  const {
    segments,
    targetLang,
    measuredMap,
    onlyMismatched = true,
    targetSegmentIds,
    minGap = 0.08,
    maxRatio = 1.05,
    minRatio = 0.75,
  } = opts;
  const targetSpec = getTargetLanguageSpec(targetLang);
  const explicitIds =
    Array.isArray(targetSegmentIds) && targetSegmentIds.length > 0
      ? new Set(targetSegmentIds)
      : null;

  const items: Array<{
    id: number;
    speaker?: string;
    original: string;
    current_text: string;
    slot_sec: number;
    measured_sec: number;
    ratio_pct: number;
    action: 'SHORTEN' | 'EXPAND' | 'FINE_TUNE';
    target_sec: number;
    prev_context?: string;
    next_context?: string;
  }> = [];

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (explicitIds && !explicitIds.has(seg.id)) continue;

    const nextStart = i + 1 < segments.length ? segments[i + 1].start : undefined;
    const m = measuredMap?.get(seg.id);
    const fit = getSegmentFitInfo(seg, nextStart, minGap, targetLang, m?.measuredSec);
    const ratio = m ? m.ratio : fit.ratio;
    const measuredSec = m ? m.measuredSec : fit.estSec;
    const slotSec = m ? m.slotSec : fit.slotSec;

    const isLong = ratio > maxRatio;
    const isShort = ratio < minRatio;
    if (!explicitIds && onlyMismatched && !isLong && !isShort) continue;

    const action: 'SHORTEN' | 'EXPAND' | 'FINE_TUNE' = isLong
      ? 'SHORTEN'
      : isShort
        ? 'EXPAND'
        : 'FINE_TUNE';
    const targetSec = Number((slotSec * 0.94).toFixed(2));

    items.push({
      id: seg.id,
      ...(seg.speaker ? { speaker: seg.speaker } : {}),
      original: (seg.original || '').trim(),
      current_text: (seg.text || seg.tts_text || '').trim(),
      slot_sec: slotSec,
      measured_sec: measuredSec,
      ratio_pct: Math.round(ratio * 100),
      action,
      target_sec: targetSec,
      ...(i > 0 ? { prev_context: (segments[i - 1].text || '').slice(0, 90) } : {}),
      ...(i + 1 < segments.length ? { next_context: (segments[i + 1].text || '').slice(0, 90) } : {}),
    });
  }

  const prompt = [
    `You are a senior professional voice-over & dubbing adapter for ${targetSpec.promptName} (${targetSpec.nativeName}).`,
    `Task: Rewrite ONLY the wording/phrasing of each ${targetSpec.promptName} segment below so its natural spoken duration matches "target_sec" (90%–98% of "slot_sec") as closely as possible.`,
    ``,
    `STRICT RULES (MANDATORY):`,
    `1. PRESERVE 100% OF THE EXACT MEANING, facts, numbers, names, emotional tone, and speaker voice from "original" and "current_text". Never omit key facts when shortening, and never invent new facts or hollow filler when expanding.`,
    `2. When action is "SHORTEN" (ratio_pct > 105%): tighten syntax, pick shorter idiomatic ${targetSpec.promptName} synonyms, remove redundant words while keeping every single point intact.`,
    `3. When action is "EXPAND" (ratio_pct < 75%): use fuller, natural spoken ${targetSpec.promptName} phrasing and complete grammatical cadence so the speaker fills ~90–96% of the time slot naturally without sounding rushed or padded.`,
    `4. Keep every "id" exact and unchanged. Do NOT change timestamps or merge/split segments.`,
    `5. In "tts_text", spell out all numbers, years, percentages, and abbreviations naturally in ${targetSpec.promptName} words for crystal-clear TTS pronunciation.`,
    `6. Return ONLY valid JSON (no explanation text) in this exact structure:`,
    `{`,
    `  "items": [`,
    `    { "id": 1, "text": "subtitle text", "tts_text": "spoken text with numbers spelled out" }`,
    `  ]`,
    `}`,
    ``,
    `SEGMENTS TO ADJUST (${items.length}):`,
    JSON.stringify({ items }, null, 2),
  ].join('\n');

  return {
    prompt,
    count: items.length,
    ids: items.map((x) => x.id),
  };
}

export interface DurationFitImportDiffItem {
  id: number;
  prevText: string;
  prevTtsText: string;
  nextText: string;
  nextTtsText: string;
  prevEstSec: number;
  nextEstSec: number;
  slotSec: number;
  changed: boolean;
}

export interface ParseDurationFitImportResult {
  ok: boolean;
  error?: string;
  diffs: DurationFitImportDiffItem[];
  changedCount: number;
  matchedCount: number;
  unmatchedIds: number[];
  mergedSegments: Segment[];
}

/**
 * Safely parses external AI JSON output (items array, segments array, bare array, or markdown fenced JSON)
 * and merges ONLY text & tts_text by segment ID while preserving all timestamps, original text, and channels.
 */
export function parseDurationFitImportJson(
  raw: string,
  currentSegments: Segment[],
  targetLang: TargetLanguageCode = 'ka',
): ParseDurationFitImportResult {
  const emptyFail = (error: string): ParseDurationFitImportResult => ({
    ok: false,
    error,
    diffs: [],
    changedCount: 0,
    matchedCount: 0,
    unmatchedIds: [],
    mergedSegments: currentSegments,
  });

  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return emptyFail('გთხოვთ ჩასვათ გარე AI-სგან მიღებული JSON პასუხი.');
  }

  // Strip optional markdown code fences or leading prose before first { or [
  let cleaned = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!cleaned.startsWith('{') && !cleaned.startsWith('[')) {
    const firstObj = cleaned.indexOf('{');
    const firstArr = cleaned.indexOf('[');
    const startIdx =
      firstObj === -1 ? firstArr : firstArr === -1 ? firstObj : Math.min(firstObj, firstArr);
    if (startIdx >= 0) {
      cleaned = cleaned.slice(startIdx).trim();
    }
  }
  const lastBrace = Math.max(cleaned.lastIndexOf('}'), cleaned.lastIndexOf(']'));
  if (lastBrace > 0) {
    cleaned = cleaned.slice(0, lastBrace + 1);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return emptyFail(
      'JSON ფორმატი ვერ წაიკითხა. დარწმუნდით, რომ დააკოპირეთ მთლიანი { "items": [...] } ან [...] ბლოკი.',
    );
  }

  let list: unknown[] = [];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.items)) list = obj.items;
    else if (Array.isArray(obj.segments)) list = obj.segments;
    else if (Array.isArray(obj.results)) list = obj.results;
    else if (Array.isArray(obj.data)) list = obj.data;
    else if (typeof obj.id === 'number' || typeof obj.id === 'string') list = [obj];
  }

  if (list.length === 0) {
    return emptyFail('JSON-ში ვერ მოიძებნა "items" ან "segments" სია.');
  }

  const segById = new Map<number, Segment>(currentSegments.map((s) => [s.id, s]));
  const updates = new Map<number, { text: string; tts_text: string }>();
  const unmatchedIds: number[] = [];

  for (const entry of list) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const idNum = Number(rec.id);
    if (!Number.isInteger(idNum) || idNum <= 0) continue;

    const rawText = String(rec.text ?? rec.translation ?? rec.new_text ?? '').trim();
    const rawTts = String(rec.tts_text ?? rec.ttsText ?? rawText).trim();
    if (!rawText && !rawTts) continue;

    if (!segById.has(idNum)) {
      unmatchedIds.push(idNum);
      continue;
    }
    updates.set(idNum, {
      text: rawText || rawTts,
      tts_text: rawTts || rawText,
    });
  }

  if (updates.size === 0) {
    return emptyFail(
      'ვერცერთი ფრაზის ID ვერ დაემთხვა მიმდინარე სეგმენტებს. შეამოწმეთ, რომ "id" ველები უცვლელია.',
    );
  }

  const diffs: DurationFitImportDiffItem[] = [];
  const mergedSegments = currentSegments.map((seg) => {
    const upd = updates.get(seg.id);
    if (!upd) return seg;

    const changed = upd.text !== seg.text || upd.tts_text !== seg.tts_text;
    const slotSec = Number(Math.max(0.25, seg.end - seg.start).toFixed(2));
    diffs.push({
      id: seg.id,
      prevText: seg.text,
      prevTtsText: seg.tts_text,
      nextText: upd.text,
      nextTtsText: upd.tts_text,
      prevEstSec: estimateSpokenDuration(seg.tts_text || seg.text, targetLang),
      nextEstSec: estimateSpokenDuration(upd.tts_text || upd.text, targetLang),
      slotSec,
      changed,
    });

    return {
      ...seg,
      text: upd.text,
      tts_text: upd.tts_text,
    };
  });

  const changedCount = diffs.filter((d) => d.changed).length;
  return {
    ok: true,
    diffs,
    changedCount,
    matchedCount: diffs.length,
    unmatchedIds,
    mergedSegments,
  };
}

export function formatTimecode(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const wholeSecs = Math.floor(rem);
  const hundredths = Math.floor((rem - wholeSecs) * 100);
  return `${String(mins).padStart(2, '0')}:${String(wholeSecs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export function formatSrtTimestamp(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  const clampedMs = Math.min(999, Math.max(0, ms));
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(clampedMs).padStart(3, '0')}`;
}

export function segmentsToSrt(
  segments: Array<{ id?: number; start: number; end: number; text: string }>,
): string {
  return segments
    .map((seg, idx) => {
      const num = seg.id ?? idx + 1;
      return `${num}\n${formatSrtTimestamp(seg.start)} --> ${formatSrtTimestamp(seg.end)}\n${seg.text.trim()}\n`;
    })
    .join('\n');
}

export function formatVttTimestamp(sec: number): string {
  return formatSrtTimestamp(sec).replace(',', '.');
}

export function segmentsToVtt(
  segments: Array<{ id?: number; start: number; end: number; text: string }>,
): string {
  const body = segments
    .map((seg) => `${formatVttTimestamp(seg.start)} --> ${formatVttTimestamp(seg.end)}\n${seg.text.trim()}\n`)
    .join('\n');
  return `WEBVTT\n\n${body}`;
}

export function formatAssTimestamp(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const totalCs = Math.round(safe * 100);
  const cs = totalCs % 100;
  const totalSec = Math.floor(totalCs / 100);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function escapeAssText(raw: string): string {
  return String(raw || '')
    .replace(/\r?\n/g, '\\N')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .trim();
}

export function segmentsToAss(
  segments: Array<{ id?: number; start: number; end: number; text: string; original?: string }>,
  opts?: {
    playResX?: number;
    playResY?: number;
    fontName?: string;
    style?: Partial<SubtitleStyleOptions>;
  },
): string {
  const resX = Math.max(320, Math.round(opts?.playResX || 1280));
  const resY = Math.max(240, Math.round(opts?.playResY || 720));
  const isVertical = resY > resX;
  const fontName = (opts?.fontName || 'Noto Sans Georgian').replace(/,/g, ' ');
  const sizeOpt: SubtitleBurnSize = opts?.style?.size || 'medium';
  const posOpt: SubtitleBurnPosition = opts?.style?.position || 'bottom';
  const styleOpt: SubtitleBurnStyle = opts?.style?.style || 'outline';
  const isBilingual = Boolean(opts?.style?.bilingual);

  const baseScale = isVertical ? resX / 1080 : resY / 720;
  const rawFontSize =
    sizeOpt === 'small'
      ? isVertical
        ? 44
        : 32
      : sizeOpt === 'large'
        ? isVertical
          ? 64
          : 48
        : isVertical
          ? 54
          : 40;
  const fontSize = Math.max(18, Math.round(rawFontSize * baseScale));
  const origFontSize = Math.max(14, Math.round(fontSize * 0.72));
  const outlineWidth = styleOpt === 'box' ? Math.max(6, Math.round(10 * baseScale)) : Math.max(2, Math.round(3.2 * baseScale));
  const shadow = styleOpt === 'box' ? 0 : Math.max(1, Math.round(2 * baseScale));
  const borderStyle = styleOpt === 'box' ? 3 : 1;
  // BackColour is &HAABBGGRR (alpha 0x55 ~= 67% opaque dark backdrop for box mode)
  const backColour = styleOpt === 'box' ? '&H55050810' : '&H80000000';
  const alignment = posOpt === 'top' ? 8 : posOpt === 'middle' ? 5 : 2;
  const marginV =
    posOpt === 'middle'
      ? 0
      : Math.round(resY * (isVertical ? 0.12 : 0.065));
  const marginLR = Math.round(resX * (isVertical ? 0.06 : 0.05));

  const header = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${resX}`,
    `PlayResY: ${resY}`,
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Default,${fontName},${fontSize},&H00FFFFFF,&H0000FFFF,&H00000000,${backColour},1,0,0,0,100,100,0,0,${borderStyle},${outlineWidth},${shadow},${alignment},${marginLR},${marginLR},${marginV},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  const events = segments
    .filter((s) => String(s.text || '').trim().length > 0)
    .map((s) => {
      const start = formatAssTimestamp(s.start);
      const end = formatAssTimestamp(Math.max(s.start + 0.1, s.end));
      const mainLine = escapeAssText(s.text);
      const origLine = isBilingual ? escapeAssText(s.original || '') : '';
      const payload =
        origLine && origLine.toLowerCase() !== mainLine.toLowerCase()
          ? `{\\fs${origFontSize}\\b0\\c&H00D8E2F0&}${origLine}\\N{\\r}${mainLine}`
          : mainLine;
      return `Dialogue: 0,${start},${end},Default,,0,0,0,,${payload}`;
    });

  return `${header.join('\n')}\n${events.join('\n')}\n`;
}

export function isRtlText(text: string): boolean {
  return /[\u0590-\u05FF\u0600-\u06FF\u0750-\u077F]/.test(text);
}

export const SAMPLE_SEGMENTS_JSON = JSON.stringify(
  {
    language: 'Hebrew',
    translation_language: 'Georgian',
    duration: 24.5,
    segments: [
      {
        start: 0.4,
        end: 3.6,
        original: 'שלום לכולם, היום נדבר על סיפור מדהים.',
        text: 'გამარჯობა ყველას, დღეს საოცარ ისტორიაზე ვისაუბრებთ.',
        tts_text: 'გამარჯობა ყველას, დღეს საოცარ ისტორიაზე ვისაუბრებთ.',
      },
      {
        start: 3.9,
        end: 8.2,
        original: 'בשנת 2007 הכול השתנה בעיר הזאת ברגע אחד.',
        text: '2007 წელს ამ ქალაქში ყველაფერი ერთ წამში შეიცვალა.',
        tts_text: 'ორი ათას შვიდ წელს ამ ქალაქში ყველაფერი ერთ წამში შეიცვალა.',
      },
      {
        start: 8.6,
        end: 13.1,
        original: 'המוזיקה ברקע נשארת, אבל עכשיו שומעים רק גאורגית.',
        text: 'ფონური მუსიკა რჩება, მაგრამ ახლა მხოლოდ ქართული ისმის.',
        tts_text: 'ფონური მუსიკა რჩება, მაგრამ ახლა მხოლოდ ქართული ისმის.',
      },
      {
        start: 13.5,
        end: 18.4,
        original: 'כל משפט מסונכרן בדיוק מושלם עם התמונה.',
        text: 'თითოეული ფრაზა იდეალური სიზუსტით არის სინქრონიზებული კადრთან.',
        tts_text: 'თითოეული ფრაზა იდეალური სიზუსტით არის სინქრონიზებული კადრთან.',
      },
      {
        start: 18.9,
        end: 23.8,
        original: 'תודה שצפיתם, נתראה בסרטון הבא!',
        text: 'მადლობა ყურებისთვის, შევხვდებით შემდეგ ვიდეოში!',
        tts_text: 'მადლობა ყურებისთვის, შევხვდებით შემდეგ ვიდეოში!',
      },
    ],
  },
  null,
  2,
);

export const SAMPLE_DIALOGUE_AUDIO_JSON = JSON.stringify(
  {
    title: 'ოჯახური დიალოგი — 4 პერსონაჟი',
    segments: [
      {
        speaker: 'კაცი',
        voice_profile: 'man',
        text: 'დილა მშვიდობისა ყველას! დღეს მთაში გასეირნებას ვგეგმავთ.',
      },
      {
        speaker: 'ქალი',
        voice_profile: 'woman',
        text: 'რა შესანიშნავი იდეაა! თბილი ტანსაცმელი და ჩაი უკვე ჩავალაგე.',
      },
      {
        speaker: 'ბავშვი',
        voice_profile: 'child',
        text: 'ურაა! მამა, გზაში ცხენებსაც ვნახავთ?',
      },
      {
        speaker: 'ბაბუა',
        voice_profile: 'old_man',
        text: 'რა თქმა უნდა, ჩემო პატარავ. ჩვენს მთებში ახლა ყველაზე ლამაზი დროა.',
      },
      {
        speaker: 'ბებია',
        voice_profile: 'old_woman',
        text: 'ფრთხილად იარეთ და საღამოს ცხელი ხაჭაპურით დაგხვდებით.',
      },
    ],
  },
  null,
  2,
);

export const SAMPLE_PLAIN_TEXT_SCRIPT = `ნინო: დილა მშვიდობისა! დღეს გვაქვს ძალიან საინტერესო ეპიზოდი ხმოვანი სტუდიიდან.

გიორგი: გამარჯობა ნინო და მოგესალმებით მსმენელებო! როგორ შეგვიძლია ჩვეულებრივი ტექსტი წამებში აუდიოდ გადავაქციოთ?

ნინო: ძალიან მარტივად — უბრალოდ ჩასვით აბზაცები ან დიალოგი „სახელი: ტექსტი“ ფორმატით, აირჩიეთ სასურველი ხმები და დაამატეთ ფონური მუსიკა.

მთხრობელი: და რაც მთავარია, სისტემა ავტომატურად მოამზადებს სუფთა MP3 და WAV ფაილებს.`;

function guessProfileFromSpeakerName(name: string, index: number): VoiceProfileId {
  const n = name.toLowerCase();
  if (/ბავშვ|პატარა|შვილ|child|kid|boy|ребен|мальч|девоч/.test(n)) return 'child';
  if (/ბებია|მოხუცი ქალი|grandma|old.?woman|бабуш/.test(n)) return 'old_woman';
  if (/ბაბუა|მოხუცი|grandpa|old.?man|дедуш/.test(n)) return 'old_man';
  if (/მთხრობელ|დიქტორ|ავტორ|narrat|host|author|ведущ|диктор/.test(n)) return 'narrator';
  if (/გოგო|ნინო|ანა|მარიამ|თამარ|ეკა|ქალი|დედა|და|ელენე|სალომე|woman|female|girl|anna|maria|nino|eka|жен|мама|сестр|анна/.test(n)) {
    return /გოგო|girl|девуш/.test(n) ? 'young_woman' : 'woman';
  }
  if (/ბიჭი|გიორგი|დათო|ლუკა|ნიკა|სანდრო|კაცი|მამა|ძმა|man|male|giorgi|dato|муж|папа|брат/.test(n)) {
    return /ბიჭი|boy|парен/.test(n) ? 'young_man' : 'man';
  }
  const cycle: VoiceProfileId[] = ['man', 'woman', 'narrator', 'young_man', 'young_woman', 'old_man'];
  return cycle[index % cycle.length];
}

function matchSpeakerPrefix(line: string): { speaker: string; body: string } | null {
  // Match "Speaker Name: text" (supports Georgian, Cyrillic, Latin) while avoiding URLs and timestamps like 12:30
  const m = line.match(/^([^:\n]{1,28}?)\s*:\s+(.+)$/);
  if (!m) return null;
  const candidate = m[1].trim();
  const body = m[2].trim();
  if (!candidate || !body) return null;
  if (/^(https?|ftp|mailto|file)$/i.test(candidate)) return null;
  if (/^\d{1,2}(\s*[:.]\s*\d{1,2})*$/.test(candidate)) return null;
  // Require at least one letter (Georgian, Cyrillic, or Latin) and at most 4 words
  if (!/[A-Za-z\u10A0-\u10FF\u0400-\u04FF]/.test(candidate)) return null;
  if (candidate.split(/\s+/).length > 4) return null;
  return { speaker: candidate, body };
}

export function parsePlainTextToSegments(
  raw: string,
  opts?: { defaultPauseSec?: number; targetLang?: TargetLanguageCode },
): ParseSegmentsResult & { detectedFormat: 'plain_text' } {
  const cleaned = String(raw || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = cleaned.split('\n');
  const pauseSec = Math.max(0.1, Number(opts?.defaultPauseSec ?? 0.4));
  const lang: TargetLanguageCode = opts?.targetLang || 'ka';

  const entries: Array<{ speaker?: string; text: string }> = [];
  let buffer: string[] = [];

  const flushBuffer = () => {
    const joined = buffer.join(' ').replace(/\s+/g, ' ').trim();
    if (joined) entries.push({ text: joined });
    buffer = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushBuffer();
      continue;
    }
    const prefixed = matchSpeakerPrefix(line);
    if (prefixed) {
      flushBuffer();
      entries.push({ speaker: prefixed.speaker, text: prefixed.body });
    } else {
      buffer.push(line);
    }
  }
  flushBuffer();

  if (entries.length === 0) {
    return {
      ok: false,
      detectedFormat: 'plain_text',
      segments: [],
      hasTimestamps: false,
      suggestedChannels: [],
      digitSegmentIds: [],
      totalSpan: 0,
      summary: '',
      error: 'ჩასვით ტექსტი ან ატვირთეთ .txt ფაილი.',
      warnings: [],
    };
  }

  const speakerChannelMap = new Map<string, SpeakerChannel>();
  const suggestedChannels: SpeakerChannel[] = [];
  const palette = ['#d4a853', '#34d399', '#60a5fa', '#f472b6', '#a78bfa', '#fb923c'];

  const hasAnySpeakerTag = entries.some((e) => Boolean(e.speaker));
  let lastSpeakerKey = '';

  const getOrCreateChannel = (speakerName: string): SpeakerChannel => {
    const key = speakerName.toLowerCase();
    const existing = speakerChannelMap.get(key);
    if (existing) return existing;

    if (suggestedChannels.length >= MAX_SPEAKER_CHANNELS) {
      return suggestedChannels[suggestedChannels.length - 1];
    }

    const idx = suggestedChannels.length;
    const profile = guessProfileFromSpeakerName(speakerName, idx);
    const ch: SpeakerChannel = {
      id: `ch${idx + 1}`,
      name: speakerName,
      color: palette[idx % palette.length],
      voiceProfile: profile,
      ttsEngine: 'edge',
      voice: getVoiceForProfileAndLanguage(profile, lang),
      rate: 0,
      pitch: 0,
      volume: 1.0,
      muted: false,
      solo: false,
    };
    speakerChannelMap.set(key, ch);
    suggestedChannels.push(ch);
    return ch;
  };

  let cursor = 0;
  const digitSegmentIds: number[] = [];
  const segments: Segment[] = entries.map((entry, idx) => {
    let channelId = 'ch1';
    let speakerLabel: string | undefined = entry.speaker;
    let voiceProfile: VoiceProfileId | undefined;

    if (hasAnySpeakerTag) {
      if (entry.speaker) {
        const ch = getOrCreateChannel(entry.speaker);
        channelId = ch.id;
        voiceProfile = ch.voiceProfile;
        lastSpeakerKey = entry.speaker;
      } else if (lastSpeakerKey) {
        const ch = getOrCreateChannel(lastSpeakerKey);
        channelId = ch.id;
        speakerLabel = ch.name;
        voiceProfile = ch.voiceProfile;
      } else {
        const ch = getOrCreateChannel('მთხრობელი');
        channelId = ch.id;
        speakerLabel = ch.name;
        voiceProfile = ch.voiceProfile;
      }
    }

    const estDur = Math.max(1.2, Number((entry.text.length / 13.5).toFixed(2)));
    const start = Number(cursor.toFixed(2));
    const end = Number((start + estDur).toFixed(2));
    cursor = end + pauseSec;

    if (/\d/.test(entry.text)) {
      digitSegmentIds.push(idx + 1);
    }

    return {
      id: idx + 1,
      start,
      end,
      original: '',
      text: entry.text,
      tts_text: entry.text,
      channelId,
      speaker: speakerLabel,
      voiceProfile,
    };
  });

  if (suggestedChannels.length === 0) {
    const ch: SpeakerChannel = {
      ...DEFAULT_SPEAKER_CHANNELS[0],
      id: 'ch1',
      ttsEngine: 'edge',
      voice: getVoiceForProfileAndLanguage('man', lang),
    };
    suggestedChannels.push(ch);
  }

  const totalSpan = segments.length > 0 ? segments[segments.length - 1].end : 0;
  const speakerSummary =
    hasAnySpeakerTag && suggestedChannels.length > 0
      ? ` · ${suggestedChannels.length} დიქტორი (${suggestedChannels.map((c) => c.name).join(', ')})`
      : '';

  return {
    ok: true,
    detectedFormat: 'plain_text',
    segments,
    hasTimestamps: false,
    suggestedChannels,
    digitSegmentIds,
    totalSpan,
    summary: `ტექსტი ამოცნობილია: ${segments.length} ფრაზა${speakerSummary}`,
    warnings: [],
  };
}

export function parseSmartAudioInput(
  raw: string,
  mode: AudioInputFormat,
  opts?: ParseSegmentsOptions & { targetLang?: TargetLanguageCode },
): ParseSegmentsResult & { detectedFormat: 'plain_text' | 'json' } {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    return {
      ok: false,
      detectedFormat: mode === 'json' ? 'json' : 'plain_text',
      segments: [],
      hasTimestamps: false,
      suggestedChannels: [],
      digitSegmentIds: [],
      totalSpan: 0,
      summary: '',
      error: '',
      warnings: [],
    };
  }

  if (mode === 'plain_text') {
    return parsePlainTextToSegments(raw, opts);
  }

  const looksLikeJson = trimmed.startsWith('{') || trimmed.startsWith('[') || trimmed.startsWith('```');
  if (mode === 'json' || looksLikeJson) {
    const jsonRes = parseFlexibleSegmentsJson(raw, {
      allowTimeless: opts?.allowTimeless ?? true,
      defaultPauseSec: opts?.defaultPauseSec ?? 0.4,
    });
    if (jsonRes.ok || mode === 'json') {
      return { ...jsonRes, detectedFormat: 'json' };
    }
  }

  return parsePlainTextToSegments(raw, opts);
}

// ============================================================================
// Pronunciation Dictionary / Glossary, Chapters & Timeline Markers
// ============================================================================

export interface GlossaryRule {
  id: string;
  term: string;
  replacement: string;
  enabled: boolean;
  caseSensitive?: boolean;
  wholeWord?: boolean;
  note?: string;
}

export interface GlossaryApplyResult {
  text: string;
  matchedCount: number;
  appliedTerms: string[];
}

export interface AudioChapter {
  id: string;
  title: string;
  script: string;
  channelId?: string;
  ttsEngine?: TtsEngine;
  voice?: string;
  rate?: number;
  pitch?: number;
  elevenLabs?: ElevenLabsChannelSettings;
  status: 'idle' | 'generating' | 'ready' | 'error';
  jobId?: string;
  durationSec?: number;
  error?: string;
}

export interface TimelineMarker {
  id: string;
  timeSec: number;
  label: string;
  kind: 'sfx' | 'recording' | 'note';
}

export function sanitizeGlossaryRules(raw: unknown): GlossaryRule[] {
  if (!Array.isArray(raw)) return [];
  const out: GlossaryRule[] = [];
  for (let i = 0; i < raw.length && out.length < 200; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<GlossaryRule>;
    const term = String(rec.term ?? '').trim().slice(0, 120);
    const replacement = String(rec.replacement ?? '').trim().slice(0, 240);
    if (!term) continue;
    out.push({
      id: typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim().slice(0, 64) : `rule_${i + 1}`,
      term,
      replacement,
      enabled: rec.enabled !== false,
      caseSensitive: Boolean(rec.caseSensitive),
      wholeWord: rec.wholeWord !== false,
      ...(typeof rec.note === 'string' && rec.note.trim() ? { note: rec.note.trim().slice(0, 120) } : {}),
    });
  }
  return out;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const UNICODE_WORD_CHAR = '[\\p{L}\\p{N}_]';

/**
 * Applies pronunciation glossary rules strictly to spoken TTS text (never mutating display subtitles).
 * Uses Unicode letter/number boundaries so Georgian, Cyrillic, Latin, and numeric acronyms work cleanly.
 */
export function applyGlossaryToText(
  rawText: string,
  rules?: GlossaryRule[],
): GlossaryApplyResult {
  const input = String(rawText ?? '');
  if (!input || !Array.isArray(rules) || rules.length === 0) {
    return { text: input, matchedCount: 0, appliedTerms: [] };
  }

  // Sort longer terms first so "AI Studio" beats "AI"
  const active = rules
    .filter((r) => r && r.enabled && typeof r.term === 'string' && r.term.trim().length > 0)
    .sort((a, b) => b.term.trim().length - a.term.trim().length);

  if (active.length === 0) {
    return { text: input, matchedCount: 0, appliedTerms: [] };
  }

  let output = input;
  let matchedCount = 0;
  const appliedTerms: string[] = [];

  for (const rule of active) {
    const term = rule.term.trim();
    const escaped = escapeRegExp(term);
    const flags = rule.caseSensitive ? 'gu' : 'giu';
    const wholeWord = rule.wholeWord !== false;

    const pattern = wholeWord
      ? `(?<!${UNICODE_WORD_CHAR})${escaped}(?!${UNICODE_WORD_CHAR})`
      : escaped;

    let rx: RegExp;
    try {
      rx = new RegExp(pattern, flags);
    } catch {
      continue;
    }

    let localHits = 0;
    output = output.replace(rx, () => {
      localHits++;
      return rule.replacement;
    });

    if (localHits > 0) {
      matchedCount += localHits;
      appliedTerms.push(term);
    }
  }

  return { text: output, matchedCount, appliedTerms };
}

// =============================================================================
// Custom Voice Cloning, Acoustic Analysis & „ჩემი ხმები“ Library Types
// =============================================================================

export type CustomVoiceEngine = 'elevenlabs' | 'replicate_xtts' | 'local_profile';

/**
 * Official 17 languages supported by Replicate lucataco/xtts-v2.
 * Note: Georgian ('ka') is NOT natively supported by XTTS-v2.
 */
export const XTTS_SUPPORTED_LANGUAGES: ReadonlyArray<string> = [
  'en',
  'es',
  'fr',
  'de',
  'it',
  'pt',
  'pl',
  'tr',
  'ru',
  'nl',
  'cs',
  'ar',
  'zh-cn',
  'ja',
  'hu',
  'ko',
  'hi',
];

export function isXttsLanguageSupported(code?: string): boolean {
  const normalized = String(code || '').trim().toLowerCase();
  return XTTS_SUPPORTED_LANGUAGES.includes(normalized);
}

export interface VoiceAcousticProfile {
  estimatedPitchHz: number;
  brightness: 'warm' | 'balanced' | 'bright';
  suggestedBaseVoice: 'ka-GE-GiorgiNeural' | 'ka-GE-EkaNeural';
  formantShift: number;
  pitchOffsetHz: number;
  rateOffsetPct: number;
  eqFilter: string;
}

export interface VoiceSampleQualityReport {
  durationSec: number;
  sampleRateHz: number;
  channels: number;
  meanVolumeDb: number;
  maxVolumeDb: number;
  isClipping: boolean;
  qualityGrade: 'excellent' | 'good' | 'fair' | 'poor';
  warnings: string[];
  recommendations: string[];
  denoisedAvailable: boolean;
  acousticProfile: VoiceAcousticProfile;
}

export interface CustomVoiceRecord {
  id: string;
  name: string;
  description: string;
  engine: CustomVoiceEngine;
  externalVoiceId?: string;
  supportedLangs: string[];
  baseVoice: string;
  genderHint: 'male' | 'female';
  acousticProfile: VoiceAcousticProfile;
  qualitySummary?: {
    durationSec: number;
    meanVolumeDb: number;
    qualityGrade: 'excellent' | 'good' | 'fair' | 'poor';
    denoisedUsed: boolean;
  };
  hasOriginalSample: boolean;
  hasCleanSample: boolean;
  consentConfirmed: boolean;
  consentConfirmedAtMs: number;
  consentStatement: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface GeorgianReadingScript {
  id: string;
  title: string;
  mood: string;
  estSec: number;
  text: string;
}

export const GEORGIAN_READING_SCRIPTS: GeorgianReadingScript[] = [
  {
    id: 'neutral',
    title: 'ნეიტრალური დიქტორი',
    mood: 'სტუდიური · სუფთა დიქცია',
    estSec: 25,
    text: 'გამარჯობა! დღეს ჩვენ ვიწერთ ჩემი ხმის სუფთა ნიმუშს ქართულ ენაზე. მნიშვნელოვანია, რომ ვისაუბრო მშვიდად, ბუნებრივად და მკაფიოდ. წვიმიანი დილის შემდეგ მზემ თბილისის სახურავები გაათბო, ქუჩებში კი ჩუმი, სასიამოვნო ატმოსფერო ჩამოწვა. ციფრები, კითხვები და პაუზები მეხმარება სრული დიაპაზონის დაფარვაში — ერთი, ორი, სამი, ნეტავ როგორი შედეგი გამოვა?',
  },
  {
    id: 'storytelling',
    title: 'თხრობითი / აუდიოწიგნი',
    mood: 'თბილი · ღრმა პაუზები',
    estSec: 30,
    text: 'ძველ სოფელში, სადაც მთის წყარო გაუჩერებლად ჩუხჩუხებდა, ცხოვრობდა ერთი მოხუცი მეთუნე. ყოველ საღამოს იგი ჩუმად უყურებდა ვარსკვლავებიან ცას და ფიქრობდა იმაზე, თუ რამდენი ისტორია ინახება თითოეულ თიხის ჭურჭელში. „მოთმინება ყველაზე დიდი ოსტატობაა,“ — ამბობდა იგი ღიმილით და ფრთხილად ასწორებდა ახალი დოქის ნაპირს.',
  },
  {
    id: 'energetic',
    title: 'ენერგიული / პრეზენტაცია',
    mood: 'დინამიკური · სოციალური მედია',
    estSec: 22,
    text: 'წარმოიდგინე, რომ შენი ვიდეოები და პოდკასტები ერთი ღილაკით იძენს სტუდიურ ჟღერადობას! სწრაფი რიტმი, მკაფიო აქცენტები და ცოცხალი ემოცია — სწორედ ეს იჭერს მაყურებლის ყურადღებას პირველივე წამიდან. მზად ხარ შეამოწმო საკუთარი ხმა? მაშ, დავიწყოთ ახლავე!',
  },
];

export const VOICE_CLONE_CONSENT_STATEMENT =
  'ვადასტურებ, რომ ატვირთული ან ჩაწერილი ხმის ნიმუში მე მეკუთვნის ან მაქვს ხმის მფლობელის მკაფიო, კანონიერი ნებართვა მის გამოყენებაზე.';

/**
 * Safely rebuilds an FFmpeg EQ filter chain strictly from bounded numeric parameters
 * so untrusted client payloads can never inject arbitrary FFmpeg filter graphs.
 */
export function buildSafeAcousticEqFilter(
  brightness: 'warm' | 'balanced' | 'bright',
  highpassHz = 75,
): string {
  const safeHp = Math.max(55, Math.min(180, Math.round(Number(highpassHz) || 75)));
  if (brightness === 'warm') {
    return `highpass=f=${safeHp},equalizer=f=190:t=q:w=1.2:g=2.4,equalizer=f=3400:t=q:w=1.3:g=-1.6`;
  }
  if (brightness === 'bright') {
    return `highpass=f=${safeHp},equalizer=f=220:t=q:w=1.2:g=-1.5,equalizer=f=3600:t=q:w=1.3:g=2.4`;
  }
  return `highpass=f=${safeHp},equalizer=f=240:t=q:w=1.2:g=0.8,equalizer=f=3200:t=q:w=1.3:g=0.8`;
}

export function sanitizeCustomVoiceProfile(raw: unknown): VoiceAcousticProfile | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Partial<VoiceAcousticProfile>;
  const clampNum = (v: unknown, min: number, max: number, fallback: number) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  };
  const brightness: 'warm' | 'balanced' | 'bright' =
    r.brightness === 'warm' || r.brightness === 'bright' ? r.brightness : 'balanced';
  const suggestedBaseVoice: 'ka-GE-GiorgiNeural' | 'ka-GE-EkaNeural' =
    r.suggestedBaseVoice === 'ka-GE-EkaNeural' ? 'ka-GE-EkaNeural' : 'ka-GE-GiorgiNeural';
  const estimatedPitchHz = Math.round(clampNum(r.estimatedPitchHz, 65, 360, 145));
  const formantShift = Number(clampNum(r.formantShift, 0.84, 1.22, 1.0).toFixed(3));
  const pitchOffsetHz = Math.round(clampNum(r.pitchOffsetHz, -16, 16, 0));
  const rateOffsetPct = Math.round(clampNum(r.rateOffsetPct, -15, 15, 0));
  const highpassHz = suggestedBaseVoice === 'ka-GE-EkaNeural' ? 95 : 70;
  return {
    estimatedPitchHz,
    brightness,
    suggestedBaseVoice,
    formantShift,
    pitchOffsetHz,
    rateOffsetPct,
    eqFilter: buildSafeAcousticEqFilter(brightness, highpassHz),
  };
}

// =============================================================================
// Growth Suite: Emotions, Director Presets, Community Voices, Music, Shorts,
// Podcast, YouTube Pack, Review & Before/After Sharing, Batch & Lip-Sync
// =============================================================================

export type SegmentEmotion =
  | 'neutral'
  | 'cheerful'
  | 'calm'
  | 'dramatic'
  | 'whisper'
  | 'news'
  | 'sad';

export interface EmotionSpec {
  id: SegmentEmotion;
  labelKa: string;
  shortKa: string;
  rateDelta: number; // added to channel rate (%)
  pitchDelta: number; // added to channel pitch (Hz)
  volumeMul: number; // multiplier applied after synthesis
  eqHint: 'neutral' | 'bright' | 'warm' | 'dramatic' | 'whisper' | 'crisp';
  descriptionKa: string;
}

export const EMOTION_SPECS: EmotionSpec[] = [
  {
    id: 'neutral',
    labelKa: 'ნეიტრალური',
    shortKa: 'ნეიტრ.',
    rateDelta: 0,
    pitchDelta: 0,
    volumeMul: 1.0,
    eqHint: 'neutral',
    descriptionKa: 'ბუნებრივი სტუდიური ტონი',
  },
  {
    id: 'cheerful',
    labelKa: 'მხიარული',
    shortKa: 'მხიარ.',
    rateDelta: 6,
    pitchDelta: 6,
    volumeMul: 1.05,
    eqHint: 'bright',
    descriptionKa: 'ენერგიული, ცოცხალი ინტონაცია',
  },
  {
    id: 'calm',
    labelKa: 'მშვიდი',
    shortKa: 'მშვიდი',
    rateDelta: -6,
    pitchDelta: -2,
    volumeMul: 0.96,
    eqHint: 'warm',
    descriptionKa: 'რბილი, დამამშვიდებელი რიტმი',
  },
  {
    id: 'dramatic',
    labelKa: 'დრამატული',
    shortKa: 'დრამატ.',
    rateDelta: -8,
    pitchDelta: -6,
    volumeMul: 1.08,
    eqHint: 'dramatic',
    descriptionKa: 'ღრმა ბასი და კინო-ინტონაცია',
  },
  {
    id: 'whisper',
    labelKa: 'ჩურჩული',
    shortKa: 'ჩურჩ.',
    rateDelta: -5,
    pitchDelta: 2,
    volumeMul: 0.72,
    eqHint: 'whisper',
    descriptionKa: 'რბილი, ჩუმი ჰაეროვანი ხმა',
  },
  {
    id: 'news',
    labelKa: 'ახალი ამბები',
    shortKa: 'ნიუსი',
    rateDelta: 3,
    pitchDelta: 0,
    volumeMul: 1.06,
    eqHint: 'crisp',
    descriptionKa: 'მკაფიო საინფორმაციო დიქცია',
  },
  {
    id: 'sad',
    labelKa: 'სევდიანი',
    shortKa: 'სევდ.',
    rateDelta: -10,
    pitchDelta: -5,
    volumeMul: 0.9,
    eqHint: 'warm',
    descriptionKa: 'ნელი, ემოციური ტემპი',
  },
];

export function getEmotionSpec(id?: string): EmotionSpec {
  return EMOTION_SPECS.find((e) => e.id === id) || EMOTION_SPECS[0];
}

export function buildSafeEmotionAudioFilter(emotion?: SegmentEmotion): string {
  const spec = getEmotionSpec(emotion);
  switch (spec.eqHint) {
    case 'bright':
      return 'equalizer=f=3600:t=q:w=1.3:g=2.4,volume=1.05';
    case 'warm':
      return 'equalizer=f=220:t=q:w=1.1:g=2.2,lowpass=f=6800,volume=0.95';
    case 'dramatic':
      return 'equalizer=f=120:t=q:w=1.0:g=3.6,equalizer=f=2600:t=q:w=1.2:g=1.8,acompressor=threshold=-18dB:ratio=3:attack=10:release=120,volume=1.08';
    case 'whisper':
      return 'highpass=f=260,lowpass=f=5200,equalizer=f=2800:t=q:w=1.0:g=2.5,volume=0.72';
    case 'crisp':
      return 'highpass=f=95,equalizer=f=3000:t=q:w=1.4:g=2.8,acompressor=threshold=-16dB:ratio=2.8:attack=6:release=80,volume=1.06';
    default:
      return '';
  }
}

export type DirectorPresetId =
  | 'news'
  | 'documentary'
  | 'commercial'
  | 'fairytale'
  | 'podcast'
  | 'course';

export interface DirectorPresetSpec {
  id: DirectorPresetId;
  titleKa: string;
  subtitleKa: string;
  descriptionKa: string;
  voiceProfile: VoiceProfileId;
  rate: number;
  pitch: number;
  emotion: SegmentEmotion;
  masteringPreset: MasteringPresetId;
  recommendedMusicId: StudioMusicTrackId;
}

export const DIRECTOR_PRESETS: DirectorPresetSpec[] = [
  {
    id: 'news',
    titleKa: 'ახალი ამბები',
    subtitleKa: 'მკაფიო დიქცია · Broadcast',
    descriptionKa: 'სწრაფი, სანდო და მკვეთრი საინფორმაციო ჟღერადობა.',
    voiceProfile: 'man',
    rate: 3,
    pitch: 0,
    emotion: 'news',
    masteringPreset: 'broadcast_14',
    recommendedMusicId: 'news_bed',
  },
  {
    id: 'documentary',
    titleKa: 'დოკუმენტური',
    subtitleKa: 'ღრმა კინო-ბასი · თხრობითი',
    descriptionKa: 'ატმოსფერული და დინჯი ხმა ფილმებისა და ისტორიებისთვის.',
    voiceProfile: 'narrator',
    rate: -6,
    pitch: -8,
    emotion: 'dramatic',
    masteringPreset: 'broadcast_14',
    recommendedMusicId: 'cinematic_doc',
  },
  {
    id: 'commercial',
    titleKa: 'რეკლამა / Promo',
    subtitleKa: 'ენერგიული · Reels/Shorts',
    descriptionKa: 'დინამიკური და მიმზიდველი ხმა ბრენდისა და სოცმედიისთვის.',
    voiceProfile: 'young_man',
    rate: 8,
    pitch: 4,
    emotion: 'cheerful',
    masteringPreset: 'reels_punch',
    recommendedMusicId: 'lofi_pulse',
  },
  {
    id: 'fairytale',
    titleKa: 'ზღაპარი / აუდიოწიგნი',
    subtitleKa: 'თბილი · რბილი ინტონაცია',
    descriptionKa: 'მშვიდი, მყუდრო და გამოხატული თხრობა ბავშვებისა და წიგნებისთვის.',
    voiceProfile: 'old_woman',
    rate: -7,
    pitch: -3,
    emotion: 'calm',
    masteringPreset: 'podcast_warm',
    recommendedMusicId: 'warm_pad',
  },
  {
    id: 'podcast',
    titleKa: 'პოდკასტი',
    subtitleKa: 'ცოცხალი · ბუნებრივი ტემპი',
    descriptionKa: 'დაბალანსებული სასაუბრო ტემბრი ინტერვიუებისა და დიალოგებისთვის.',
    voiceProfile: 'woman',
    rate: 1,
    pitch: 0,
    emotion: 'neutral',
    masteringPreset: 'podcast_warm',
    recommendedMusicId: 'lofi_pulse',
  },
  {
    id: 'course',
    titleKa: 'სასწავლო კურსი',
    subtitleKa: 'ნელი · ადვილად აღქმადი',
    descriptionKa: 'გასაგები და სტაბილური გახმოვანება გაკვეთილებისა და ტუტორიალებისთვის.',
    voiceProfile: 'woman',
    rate: -3,
    pitch: 1,
    emotion: 'calm',
    masteringPreset: 'broadcast_14',
    recommendedMusicId: 'soft_piano_drone',
  },
];

export interface CommunityVoicePreset {
  id: string;
  title: string;
  author: string;
  category: 'news' | 'story' | 'promo' | 'podcast' | 'education';
  voiceProfile: VoiceProfileId;
  baseVoice: 'ka-GE-GiorgiNeural' | 'ka-GE-EkaNeural';
  rate: number;
  pitch: number;
  emotion: SegmentEmotion;
  description: string;
  isUserPublished?: boolean;
  createdAtMs?: number;
}

export const STARTER_COMMUNITY_VOICES: CommunityVoicePreset[] = [
  {
    id: 'cv_tbilisi_anchor',
    title: 'თბილისის წამყვანი',
    author: 'DubSync Community',
    category: 'news',
    voiceProfile: 'man',
    baseVoice: 'ka-GE-GiorgiNeural',
    rate: 4,
    pitch: -1,
    emotion: 'news',
    description: 'სწრაფი, სუფთა და საინფორმაციო გადაცემების სტილი.',
  },
  {
    id: 'cv_silk_narrator',
    title: 'კავკასიის მთხრობელი',
    author: 'DubSync Community',
    category: 'story',
    voiceProfile: 'narrator',
    baseVoice: 'ka-GE-GiorgiNeural',
    rate: -7,
    pitch: -10,
    emotion: 'dramatic',
    description: 'ღრმა, ბარიტონული ტემბრი დოკუმენტური პროექტებისთვის.',
  },
  {
    id: 'cv_warm_host',
    title: 'საღამოს პოდკასტი',
    author: 'DubSync Community',
    category: 'podcast',
    voiceProfile: 'woman',
    baseVoice: 'ka-GE-EkaNeural',
    rate: -1,
    pitch: -1,
    emotion: 'calm',
    description: 'რბილი და სასიამოვნო ქალის ხმა ხანგრძლივი მოსმენისთვის.',
  },
  {
    id: 'cv_reels_energy',
    title: 'Reels / Shorts ენერგია',
    author: 'DubSync Community',
    category: 'promo',
    voiceProfile: 'young_man',
    baseVoice: 'ka-GE-GiorgiNeural',
    rate: 9,
    pitch: 5,
    emotion: 'cheerful',
    description: 'დინამიკური რიტმი მოკლე ვირუსული ვიდეოებისთვის.',
  },
  {
    id: 'cv_academy_guide',
    title: 'ონლაინ აკადემია',
    author: 'DubSync Community',
    category: 'education',
    voiceProfile: 'woman',
    baseVoice: 'ka-GE-EkaNeural',
    rate: -3,
    pitch: 1,
    emotion: 'neutral',
    description: 'მშვიდი, სტრუქტურირებული დიქცია ლექციებისთვის.',
  },
  {
    id: 'cv_story_grandpa',
    title: 'ბაბუას ზღაპარი',
    author: 'DubSync Community',
    category: 'story',
    voiceProfile: 'old_man',
    baseVoice: 'ka-GE-GiorgiNeural',
    rate: -9,
    pitch: -8,
    emotion: 'calm',
    description: 'თბილი, დინჯი და ბრძნული თხრობა აუდიოზღაპრებისთვის.',
  },
];

export type StudioMusicTrackId =
  | 'warm_pad'
  | 'cinematic_doc'
  | 'lofi_pulse'
  | 'news_bed'
  | 'soft_piano_drone';

export interface StudioMusicTrackSpec {
  id: StudioMusicTrackId;
  titleKa: string;
  moodKa: string;
  bpmHint: string;
  descriptionKa: string;
}

export const STUDIO_MUSIC_TRACKS: StudioMusicTrackSpec[] = [
  {
    id: 'warm_pad',
    titleKa: 'თბილი ატმოსფერო',
    moodKa: 'ზღაპარი / აუდიოწიგნი',
    bpmHint: 'Ambient',
    descriptionKa: 'რბილი ჰარმონიული ფონი ხანგრძლივი თხრობისთვის.',
  },
  {
    id: 'cinematic_doc',
    titleKa: 'დოკუმენტური სიღრმე',
    moodKa: 'კინო / ისტორია',
    bpmHint: 'Deep Drone',
    descriptionKa: 'დაბალი კინემატოგრაფიული ტონი დრამატული კადრებისთვის.',
  },
  {
    id: 'lofi_pulse',
    titleKa: 'თანამედროვე პულსი',
    moodKa: 'პოდკასტი / Shorts',
    bpmHint: '88 BPM',
    descriptionKa: 'მსუბუქი რიტმული ფონი პოდკასტებისა და Reels-ისთვის.',
  },
  {
    id: 'news_bed',
    titleKa: 'ნიუს-სტუდია',
    moodKa: 'ახალი ამბები / ბიზნესი',
    bpmHint: '104 BPM',
    descriptionKa: 'სუფთა, ტექნოლოგიური პულსაცია საინფორმაციო ვიდეოებისთვის.',
  },
  {
    id: 'soft_piano_drone',
    titleKa: 'მინიმალური აკორდი',
    moodKa: 'კურსები / პრეზენტაცია',
    bpmHint: 'Calm',
    descriptionKa: 'წყნარი ფონი, რომელიც არასდროს ფარავს დიქტორის ხმას.',
  },
];

export type ShortsStyleId = 'hormozi_gold' | 'clean_minimal' | 'cinema_box';

export interface YouTubePackResult {
  titles: string[];
  description: string;
  hashtags: string[];
  pinnedComment: string;
  chaptersText: string;
}

export interface PodcastDialogueLine {
  id: number;
  speaker: string;
  channelId: 'ch1' | 'ch2';
  emotion: SegmentEmotion;
  pauseAfterMs: number;
  text: string;
  tts_text: string;
}

export interface ReviewComment {
  id: string;
  author: string;
  timeSec: number;
  text: string;
  resolved: boolean;
  createdAtMs: number;
}

export interface ReviewPackage {
  token: string;
  jobId: string;
  title: string;
  durationSec: number;
  hasMp4: boolean;
  hasMp3: boolean;
  hasMixMp3: boolean;
  hasOriginalAudio: boolean;
  segments: Array<{ id: number; start: number; end: number; text: string }>;
  comments: ReviewComment[];
  createdAtMs: number;
  mode: 'share' | 'review';
}

export interface BatchQueueItem {
  id: string;
  title: string;
  rawText: string;
  timingMode: AudioTimingMode;
  status: 'queued' | 'running' | 'done' | 'error';
  progress: number;
  jobId?: string;
  error?: string;
  createdAtMs: number;
}

export type CreatorSuiteTab =
  | 'shorts'
  | 'podcast'
  | 'normalizer'
  | 'presets'
  | 'music'
  | 'batch'
  | 'youtube_pack'
  | 'share_review'
  | 'lipsync';



