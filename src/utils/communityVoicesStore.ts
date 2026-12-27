import {
  STARTER_COMMUNITY_VOICES,
  type CommunityVoicePreset,
} from '../shared/dubsync';

const STORAGE_KEY = 'dubsync_community_voices_v1';

export function loadCommunityVoices(): CommunityVoicePreset[] {
  let userItems: CommunityVoicePreset[] = [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        userItems = parsed.filter(
          (item): item is CommunityVoicePreset =>
            Boolean(item && typeof item === 'object' && typeof (item as CommunityVoicePreset).id === 'string'),
        );
      }
    }
  } catch {
    userItems = [];
  }
  return [...userItems, ...STARTER_COMMUNITY_VOICES];
}

export function publishCommunityVoice(
  preset: Omit<CommunityVoicePreset, 'id' | 'isUserPublished' | 'createdAtMs'>,
): CommunityVoicePreset[] {
  const newItem: CommunityVoicePreset = {
    ...preset,
    id: `cv_user_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    isUserPublished: true,
    createdAtMs: Date.now(),
  };
  let existing: CommunityVoicePreset[] = [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) existing = JSON.parse(raw) as CommunityVoicePreset[];
  } catch {
    existing = [];
  }
  const updated = [newItem, ...(Array.isArray(existing) ? existing : [])].slice(0, 40);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore quota errors
  }
  return [...updated, ...STARTER_COMMUNITY_VOICES];
}

export function removeUserCommunityVoice(id: string): CommunityVoicePreset[] {
  let existing: CommunityVoicePreset[] = [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) existing = JSON.parse(raw) as CommunityVoicePreset[];
  } catch {
    existing = [];
  }
  const filtered = (Array.isArray(existing) ? existing : []).filter((item) => item.id !== id);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(filtered));
  } catch {
    // Ignore quota errors
  }
  return [...filtered, ...STARTER_COMMUNITY_VOICES];
}
