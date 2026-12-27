import type {
  MasteringPresetId,
  MixMode,
  Segment,
  SpeakerChannel,
  TargetLanguageCode,
  TtsEngine,
  VoiceProfileId,
  VoiceSourceMode,
} from '../shared/dubsync';

export interface StudioLocalDraft {
  version: 1;
  savedAtMs: number;
  projectTitle: string;
  jobId: string | null;
  activeProjectId: string | null;
  targetLang: TargetLanguageCode;
  voiceSourceMode: VoiceSourceMode;
  ttsEngine: TtsEngine;
  voice: string;
  voiceProfile?: VoiceProfileId;
  rate: number;
  pitch: number;
  mixMode: MixMode;
  musicVolume: number;
  vocalSuppression: number;
  masteringPreset: MasteringPresetId;
  speakerChannels: SpeakerChannel[];
  segments: Segment[];
}

const DRAFT_STORAGE_KEY = 'dubsync_studio_autosave_draft_v1';
const MAX_DRAFT_CHARS = 450_000;

export function saveStudioDraft(draft: Omit<StudioLocalDraft, 'version' | 'savedAtMs'>): number | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    if (!draft.segments || draft.segments.length === 0) return null;
    const savedAtMs = Date.now();
    const payload: StudioLocalDraft = {
      version: 1,
      savedAtMs,
      ...draft,
    };
    const serialized = JSON.stringify(payload);
    if (serialized.length > MAX_DRAFT_CHARS) return null;
    window.localStorage.setItem(DRAFT_STORAGE_KEY, serialized);
    return savedAtMs;
  } catch {
    return null;
  }
}

export function loadStudioDraft(): StudioLocalDraft | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StudioLocalDraft>;
    if (parsed.version !== 1 || !Array.isArray(parsed.segments) || parsed.segments.length === 0) {
      return null;
    }
    return parsed as StudioLocalDraft;
  } catch {
    return null;
  }
}

export function clearStudioDraft(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function formatDraftAgeLabel(savedAtMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - savedAtMs) / 1000));
  if (diffSec < 15) return 'ახლახანს';
  if (diffSec < 60) return `${diffSec} წმ წინ`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} წთ წინ`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} სთ წინ`;
  return new Date(savedAtMs).toLocaleDateString('ka-GE');
}
