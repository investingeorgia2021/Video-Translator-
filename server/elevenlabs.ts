import fs from 'fs';
import {
  ELEVENLABS_MODELS,
  type ElevenLabsChannelSettings,
  type ElevenLabsModelId,
  type ElevenLabsSubscriptionInfo,
  type ElevenLabsVoiceSummary,
  type TargetLanguageCode,
} from '../src/shared/dubsync.ts';

const ELEVENLABS_API_BASE = 'https://api.elevenlabs.io/v1';
const VOICE_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const ALLOWED_MODELS = new Set<ElevenLabsModelId>(ELEVENLABS_MODELS.map((m) => m.id));

export function isServerElevenLabsConfigured(): boolean {
  const key = (process.env.ELEVENLABS_API_KEY || '').trim();
  return key.length >= 10 && key !== 'MY_ELEVENLABS_API_KEY';
}

export function resolveElevenLabsApiKey(headerValue?: string | string[]): {
  apiKey: string;
  usingServerKey: boolean;
} {
  const rawHeader = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  const userKey = typeof rawHeader === 'string' ? rawHeader.trim() : '';
  if (userKey.length > 0) {
    return { apiKey: userKey, usingServerKey: false };
  }
  const envKey = (process.env.ELEVENLABS_API_KEY || '').trim();
  if (envKey.length >= 10 && envKey !== 'MY_ELEVENLABS_API_KEY') {
    return { apiKey: envKey, usingServerKey: true };
  }
  return { apiKey: '', usingServerKey: false };
}

export function isValidElevenLabsVoiceId(voiceId?: string): boolean {
  return typeof voiceId === 'string' && VOICE_ID_REGEX.test(voiceId.trim());
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

function snapV3Stability(val: number): 0.0 | 0.5 | 1.0 {
  if (!Number.isFinite(val)) return 0.5;
  if (val < 0.25) return 0.0;
  if (val > 0.75) return 1.0;
  return 0.5;
}

export function sanitizeElevenLabsSettings(
  raw?: Partial<ElevenLabsChannelSettings>,
  targetLang: TargetLanguageCode = 'ka',
): ElevenLabsChannelSettings {
  const defaultModel: ElevenLabsModelId =
    targetLang === 'ka' ? 'eleven_v3' : 'eleven_multilingual_v2';
  const modelId: ElevenLabsModelId =
    raw?.modelId && ALLOWED_MODELS.has(raw.modelId) ? raw.modelId : defaultModel;
  const rawStability = clamp(Number(raw?.stability ?? 0.5), 0, 1);

  return {
    modelId,
    stability: modelId === 'eleven_v3' ? snapV3Stability(rawStability) : Number(rawStability.toFixed(2)),
    similarityBoost: Number(clamp(Number(raw?.similarityBoost ?? 0.75), 0, 1).toFixed(2)),
    style: Number(clamp(Number(raw?.style ?? 0), 0, 1).toFixed(2)),
    useSpeakerBoost: raw?.useSpeakerBoost !== false,
    speed: Number(clamp(Number(raw?.speed ?? 1.0), 0.7, 1.2).toFixed(2)),
    ...(raw?.voiceName ? { voiceName: String(raw.voiceName).slice(0, 80) } : {}),
  };
}

interface RawElevenLabsError {
  detail?: string | { status?: string; message?: string };
}

async function parseElevenLabsErrorMessage(res: Response): Promise<{ code: string; message: string }> {
  let detailMsg = '';
  let detailStatus = '';
  try {
    const data = (await res.json()) as RawElevenLabsError;
    if (typeof data?.detail === 'string') {
      detailMsg = data.detail;
    } else if (data?.detail && typeof data.detail === 'object') {
      detailStatus = String(data.detail.status || '');
      detailMsg = String(data.detail.message || '');
    }
  } catch {
    // Non-JSON response body
  }

  if (res.status === 401 || detailStatus === 'invalid_api_key') {
    return {
      code: 'invalid_api_key',
      message: 'ElevenLabs API გასაღები არასწორია ან გაუქმებულია. შეამოწმეთ გასაღები.',
    };
  }
  if (res.status === 402 || detailStatus === 'quota_exceeded') {
    return {
      code: 'quota_exceeded',
      message: 'ElevenLabs-ის ანგარიშზე სიმბოლოების კვოტა ამოწურულია.',
    };
  }
  if (res.status === 404 || detailStatus === 'voice_not_found') {
    return {
      code: 'voice_not_found',
      message: 'არჩეული ElevenLabs ხმა ვერ მოიძებნა. განაახლეთ ხმების სია და აირჩიეთ სხვა ხმა.',
    };
  }
  if (res.status === 429) {
    return {
      code: 'rate_limited',
      message: 'ElevenLabs-ის მოთხოვნების ლიმიტი დროებით გადატვირთულია. სცადეთ რამდენიმე წამში.',
    };
  }
  if (res.status === 422) {
    return {
      code: 'invalid_params',
      message: `ElevenLabs პარამეტრების შეცდომა (422)${detailMsg ? `: ${detailMsg}` : ''}`,
    };
  }
  return {
    code: detailStatus || `http_${res.status}`,
    message: `ElevenLabs შეცდომა (HTTP ${res.status})${detailMsg ? `: ${detailMsg}` : ''}`,
  };
}

interface RawElevenVoice {
  voice_id?: string;
  name?: string;
  category?: string;
  description?: string;
  preview_url?: string;
  labels?: Record<string, string>;
}

interface RawElevenSubscription {
  tier?: string;
  character_count?: number;
  character_limit?: number;
  next_character_count_reset_unix?: number;
}

const CATEGORY_ORDER: Record<string, number> = {
  cloned: 0,
  generated: 1,
  professional: 2,
  high_quality: 3,
  premade: 4,
};

/**
 * Fetches the user's ElevenLabs voices (cloned + custom + library) and optional subscription quota.
 * Never logs or persists the API key.
 */
export async function fetchElevenLabsAccount(apiKey: string): Promise<{
  voices: ElevenLabsVoiceSummary[];
  subscription: ElevenLabsSubscriptionInfo | null;
}> {
  if (!apiKey || apiKey.length < 10) {
    throw new Error('გთხოვთ შეიყვანოთ ვალიდური ElevenLabs API გასაღები.');
  }

  const headers = {
    'xi-api-key': apiKey,
    Accept: 'application/json',
  };

  const [voicesRes, subRes] = await Promise.all([
    fetch(`${ELEVENLABS_API_BASE}/voices`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(20_000),
    }),
    fetch(`${ELEVENLABS_API_BASE}/user/subscription`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null),
  ]);

  if (!voicesRes.ok) {
    const parsed = await parseElevenLabsErrorMessage(voicesRes);
    throw new Error(parsed.message);
  }

  const voicesJson = (await voicesRes.json()) as { voices?: RawElevenVoice[] };
  const rawVoices = Array.isArray(voicesJson.voices) ? voicesJson.voices : [];

  const voices: ElevenLabsVoiceSummary[] = rawVoices
    .filter((v) => isValidElevenLabsVoiceId(v.voice_id))
    .map((v) => ({
      voiceId: String(v.voice_id).trim(),
      name: String(v.name || 'ElevenLabs Voice').trim().slice(0, 80),
      category: String(v.category || 'premade').toLowerCase(),
      accent: v.labels?.accent ? String(v.labels.accent).slice(0, 40) : undefined,
      gender: v.labels?.gender ? String(v.labels.gender).slice(0, 24) : undefined,
      age: v.labels?.age ? String(v.labels.age).slice(0, 32) : undefined,
      useCase: v.labels?.use_case ? String(v.labels.use_case).slice(0, 48) : undefined,
      description: v.description ? String(v.description).slice(0, 140) : undefined,
      previewUrl:
        typeof v.preview_url === 'string' && v.preview_url.startsWith('https://')
          ? v.preview_url
          : undefined,
    }))
    .sort((a, b) => {
      const rankA = CATEGORY_ORDER[a.category] ?? 10;
      const rankB = CATEGORY_ORDER[b.category] ?? 10;
      if (rankA !== rankB) return rankA - rankB;
      return a.name.localeCompare(b.name);
    });

  let subscription: ElevenLabsSubscriptionInfo | null = null;
  if (subRes && subRes.ok) {
    try {
      const subData = (await subRes.json()) as RawElevenSubscription;
      const count = Math.max(0, Number(subData.character_count) || 0);
      const limit = Math.max(0, Number(subData.character_limit) || 0);
      subscription = {
        tier: String(subData.tier || 'free'),
        characterCount: count,
        characterLimit: limit,
        remainingCharacters: Math.max(0, limit - count),
        nextResetUnix:
          typeof subData.next_character_count_reset_unix === 'number'
            ? subData.next_character_count_reset_unix
            : undefined,
      };
    } catch {
      subscription = null;
    }
  }

  return { voices, subscription };
}

export interface ElevenLabsSynthOptions {
  apiKey: string;
  text: string;
  voiceId: string;
  outMp3Path: string;
  settings?: Partial<ElevenLabsChannelSettings>;
  targetLang?: TargetLanguageCode;
}

/**
 * Synthesizes speech via ElevenLabs REST API into an MP3 file.
 * Retries up to 3 times ONLY on transient 429/5xx/network errors; fails fast on 401/402/404/422.
 */
export async function synthesizeElevenLabsTts(opts: ElevenLabsSynthOptions): Promise<{
  modelId: ElevenLabsModelId;
}> {
  if (!opts.apiKey || opts.apiKey.length < 10) {
    throw new Error('ElevenLabs API გასაღები არ არის შეყვანილი. შეიყვანეთ გასაღები მიქსერში.');
  }

  const voiceId = String(opts.voiceId || '').trim();
  if (!isValidElevenLabsVoiceId(voiceId)) {
    throw new Error('აირჩიეთ ElevenLabs ხმა სიიდან გახმოვანების დაწყებამდე.');
  }

  const cleanText = String(opts.text || '').trim();
  if (!cleanText) {
    throw new Error('გახმოვანების ტექსტი ცარიელია.');
  }

  const safeSettings = sanitizeElevenLabsSettings(opts.settings, opts.targetLang || 'ka');
  const isV3 = safeSettings.modelId === 'eleven_v3';

  // Shape voice_settings strictly per ElevenLabs model specification to prevent 422 errors
  const voiceSettingsPayload = isV3
    ? {
        stability: safeSettings.stability,
        similarity_boost: safeSettings.similarityBoost,
      }
    : {
        stability: safeSettings.stability,
        similarity_boost: safeSettings.similarityBoost,
        style: safeSettings.style,
        use_speaker_boost: safeSettings.useSpeakerBoost,
        speed: safeSettings.speed,
      };

  const url = `${ELEVENLABS_API_BASE}/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`;
  const payload = JSON.stringify({
    text: cleanText.slice(0, 4800),
    model_id: safeSettings.modelId,
    voice_settings: voiceSettingsPayload,
  });

  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'xi-api-key': opts.apiKey,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: payload,
        signal: AbortSignal.timeout(60_000),
      });

      if (!res.ok) {
        const parsed = await parseElevenLabsErrorMessage(res);
        const err = new Error(parsed.message);
        // Fail fast on non-retryable client/billing errors (do NOT burn retries)
        if (res.status === 400 || res.status === 401 || res.status === 402 || res.status === 403 || res.status === 404 || res.status === 422) {
          throw err;
        }
        lastError = err;
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, 900 * Math.pow(2, attempt - 1)));
          continue;
        }
        throw err;
      }

      const arr = await res.arrayBuffer();
      const buf = Buffer.from(arr);
      if (buf.length < 256) {
        throw new Error('ElevenLabs-მა ცარიელი აუდიო დააბრუნა.');
      }

      fs.writeFileSync(opts.outMp3Path, buf);
      return { modelId: safeSettings.modelId };
    } catch (err) {
      const e = err instanceof Error ? err : new Error('ElevenLabs ქსელის შეცდომა.');
      // Re-throw non-retryable auth/quota/param errors immediately
      if (
        e.message.includes('არასწორია') ||
        e.message.includes('კვოტა') ||
        e.message.includes('ვერ მოიძებნა') ||
        e.message.includes('422') ||
        e.message.includes('აირჩიეთ ElevenLabs ხმა')
      ) {
        throw e;
      }
      lastError = e;
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, 900 * Math.pow(2, attempt - 1)));
      }
    }
  }

  throw lastError || new Error('ElevenLabs აუდიოს გენერაცია ვერ შესრულდა.');
}

export interface ElevenLabsCloneOptions {
  apiKey: string;
  name: string;
  description?: string;
  removeBackgroundNoise?: boolean;
  files: Array<{ filePath: string; originalName: string; mimeType?: string }>;
}

/**
 * Creates a real Instant Voice Clone on the user's ElevenLabs account via POST /v1/voices/add.
 * Never logs or persists the API key; never fabricates a mock voice ID.
 */
export async function cloneElevenLabsVoice(opts: ElevenLabsCloneOptions): Promise<{
  voiceId: string;
  name: string;
}> {
  if (!opts.apiKey || opts.apiKey.length < 10) {
    throw new Error('ხმის კლონირებისთვის გთხოვთ დააკავშიროთ თქვენი ElevenLabs API გასაღები.');
  }
  const cleanName = String(opts.name || '').trim().slice(0, 80);
  if (!cleanName) {
    throw new Error('მიუთითეთ კლონირებული ხმის სახელი.');
  }
  if (!opts.files || opts.files.length === 0) {
    throw new Error('ატვირთეთ ან ჩაწერეთ მინიმუმ 1 აუდიო ნიმუში (MP3/WAV/M4A/WEBM).');
  }

  const form = new FormData();
  form.append('name', cleanName);
  if (opts.description && opts.description.trim()) {
    form.append('description', opts.description.trim().slice(0, 400));
  }
  if (opts.removeBackgroundNoise) {
    form.append('remove_background_noise', 'true');
  }

  for (const f of opts.files.slice(0, 5)) {
    const bytes = fs.readFileSync(f.filePath);
    const mime =
      f.mimeType && /^audio\//i.test(f.mimeType) ? f.mimeType : 'audio/mpeg';
    const safeName = (f.originalName || 'sample.mp3').replace(/[^a-zA-Z0-9._-]/g, '_');
    form.append('files', new Blob([bytes], { type: mime }), safeName);
  }

  const res = await fetch(`${ELEVENLABS_API_BASE}/voices/add`, {
    method: 'POST',
    headers: {
      'xi-api-key': opts.apiKey,
      Accept: 'application/json',
    },
    body: form,
    signal: AbortSignal.timeout(90_000),
  });

  if (!res.ok) {
    const parsed = await parseElevenLabsErrorMessage(res);
    throw new Error(parsed.message);
  }

  const json = (await res.json()) as { voice_id?: string };
  if (!isValidElevenLabsVoiceId(json.voice_id)) {
    throw new Error('ElevenLabs-მა არ დააბრუნა ვალიდური voice_id კლონირების შემდეგ.');
  }

  return {
    voiceId: String(json.voice_id).trim(),
    name: cleanName,
  };
}

export interface ElevenLabsSfxOptions {
  apiKey: string;
  text: string;
  durationSeconds?: number;
  promptInfluence?: number;
}

/**
 * Generates real sound effects (SFX) via ElevenLabs POST /v1/sound-generation.
 * Returns raw MP3 bytes.
 */
export async function generateElevenLabsSfx(opts: ElevenLabsSfxOptions): Promise<Buffer> {
  if (!opts.apiKey || opts.apiKey.length < 10) {
    throw new Error('SFX-ის გენერაციისთვის გთხოვთ დააკავშიროთ თქვენი ElevenLabs API გასაღები.');
  }
  const cleanPrompt = String(opts.text || '').trim().slice(0, 500);
  if (!cleanPrompt) {
    throw new Error('მიუთითეთ ხმის ეფექტის (SFX) აღწერა.');
  }

  const durationSeconds = clamp(Number(opts.durationSeconds ?? 4), 0.5, 22);
  const promptInfluence = clamp(Number(opts.promptInfluence ?? 0.35), 0, 1);

  const res = await fetch(`${ELEVENLABS_API_BASE}/sound-generation`, {
    method: 'POST',
    headers: {
      'xi-api-key': opts.apiKey,
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg',
    },
    body: JSON.stringify({
      text: cleanPrompt,
      duration_seconds: Number(durationSeconds.toFixed(1)),
      prompt_influence: Number(promptInfluence.toFixed(2)),
    }),
    signal: AbortSignal.timeout(60_000),
  });

  if (!res.ok) {
    const parsed = await parseElevenLabsErrorMessage(res);
    throw new Error(parsed.message);
  }

  const arr = await res.arrayBuffer();
  const buf = Buffer.from(arr);
  if (buf.length < 256) {
    throw new Error('ElevenLabs SFX-მა ცარიელი აუდიო დააბრუნა.');
  }
  return buf;
}

