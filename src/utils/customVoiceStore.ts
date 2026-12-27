import type { CustomVoiceRecord } from '../shared/dubsync';
import {
  deleteCachedAudioBlob,
  getCachedAudioBlob,
  loadSessionState,
  saveCachedAudioBlob,
  saveSessionState,
} from './audioSessionStore';

const CUSTOM_VOICES_STORAGE_KEY = 'dubsync_custom_voices_v1';
const VOICE_SAMPLE_PREFIX = 'customvoice:';
export const CUSTOM_VOICES_CHANGED_EVENT = 'dubsync:custom-voices-changed';

export function loadCustomVoices(): CustomVoiceRecord[] {
  const raw = loadSessionState<CustomVoiceRecord[]>(CUSTOM_VOICES_STORAGE_KEY);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((v) => v && typeof v.id === 'string' && typeof v.name === 'string')
    .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
}

export function saveCustomVoices(voices: CustomVoiceRecord[]): void {
  saveSessionState(CUSTOM_VOICES_STORAGE_KEY, voices.slice(0, 60));
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CUSTOM_VOICES_CHANGED_EVENT));
  }
}

export function upsertCustomVoice(record: CustomVoiceRecord): CustomVoiceRecord[] {
  const current = loadCustomVoices();
  const idx = current.findIndex((v) => v.id === record.id);
  const next =
    idx >= 0
      ? current.map((v, i) => (i === idx ? record : v))
      : [record, ...current];
  saveCustomVoices(next);
  return next;
}

export async function removeCustomVoice(voiceId: string): Promise<CustomVoiceRecord[]> {
  const next = loadCustomVoices().filter((v) => v.id !== voiceId);
  saveCustomVoices(next);
  await Promise.all([
    deleteCachedAudioBlob(`${VOICE_SAMPLE_PREFIX}${voiceId}:orig`),
    deleteCachedAudioBlob(`${VOICE_SAMPLE_PREFIX}${voiceId}:clean`),
  ]);
  return next;
}

export async function saveCustomVoiceSampleBlob(
  voiceId: string,
  variant: 'orig' | 'clean',
  blob: Blob,
): Promise<boolean> {
  return saveCachedAudioBlob(`${VOICE_SAMPLE_PREFIX}${voiceId}:${variant}`, blob);
}

export async function getCustomVoiceSampleBlob(
  voiceId: string,
  variant: 'orig' | 'clean',
): Promise<Blob | null> {
  return getCachedAudioBlob(`${VOICE_SAMPLE_PREFIX}${voiceId}:${variant}`);
}

export function createCustomVoiceId(): string {
  return `cv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function base64ToBlob(base64: string, mimeType = 'audio/wav'): Blob {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}
