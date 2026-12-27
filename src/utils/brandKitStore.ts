import type {
  MasteringPresetId,
  MixMode,
  SpeakerChannel,
  SubtitleBurnPosition,
  SubtitleBurnSize,
  SubtitleBurnStyle,
  TargetLanguageCode,
  WatermarkPosition,
} from '../shared/dubsync';

export interface ChannelBrandKit {
  id: string;
  name: string;
  createdAt: number;
  targetLang: TargetLanguageCode;
  speakerChannels: SpeakerChannel[];
  mixMode: MixMode;
  musicVolume: number;
  vocalSuppression: number;
  masteringPreset: MasteringPresetId;
  maxAtempo: number;
  minGap: number;
  embedSubtitles: boolean;
  watermarkPosition: WatermarkPosition;
  watermarkOpacity: number;
  watermarkScale: number;
  subtitleSize?: SubtitleBurnSize;
  subtitlePosition?: SubtitleBurnPosition;
  subtitleStyle?: SubtitleBurnStyle;
  subtitleBilingual?: boolean;
  logoDataUrl?: string;
  logoName?: string;
}

const STORAGE_KEY = 'dubsync_brand_kits_v1';
const MAX_KITS = 12;
const MAX_LOGO_DATA_URL_LEN = 380_000; // ~280 KB binary

export function loadBrandKits(): ChannelBrandKit[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((k) => k && typeof k === 'object' && typeof k.id === 'string' && typeof k.name === 'string')
      .slice(0, MAX_KITS) as ChannelBrandKit[];
  } catch {
    return [];
  }
}

export function saveBrandKit(kit: ChannelBrandKit): ChannelBrandKit[] {
  const safeKit: ChannelBrandKit = {
    ...kit,
    name: kit.name.trim().slice(0, 60) || 'ჩემი არხის შაბლონი',
    logoDataUrl:
      kit.logoDataUrl && kit.logoDataUrl.length <= MAX_LOGO_DATA_URL_LEN ? kit.logoDataUrl : undefined,
  };
  const existing = loadBrandKits().filter((k) => k.id !== safeKit.id);
  const next = [safeKit, ...existing].slice(0, MAX_KITS);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Fallback without logo if storage quota is tight
    const trimmed = next.map((k, idx) => (idx === 0 ? { ...k, logoDataUrl: undefined } : k));
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
      // ignore storage errors
    }
    return trimmed;
  }
  return next;
}

export function deleteBrandKit(id: string): ChannelBrandKit[] {
  const next = loadBrandKits().filter((k) => k.id !== id);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

/**
 * Converts an image File into a bounded PNG data URL (<= ~280 KB) for safe localStorage persistence.
 */
export async function fileToBoundedLogoDataUrl(file: File): Promise<string> {
  const direct = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('ლოგოს წაკითხვა ვერ მოხერხდა.'));
    reader.readAsDataURL(file);
  });

  if (direct.length <= MAX_LOGO_DATA_URL_LEN && direct.startsWith('data:image/')) {
    return direct;
  }

  // Downscale cleanly onto a max 420px canvas while preserving transparency
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('სურათის ფორმატი ვერ დამუშავდა.'));
    el.src = direct;
  });

  const maxDim = 420;
  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  const w = Math.max(16, Math.round(img.width * scale));
  const h = Math.max(16, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return direct.slice(0, MAX_LOGO_DATA_URL_LEN);
  ctx.drawImage(img, 0, 0, w, h);

  let out = canvas.toDataURL('image/png');
  if (out.length > MAX_LOGO_DATA_URL_LEN) {
    out = canvas.toDataURL('image/webp', 0.85);
  }
  return out.length <= MAX_LOGO_DATA_URL_LEN ? out : '';
}

export function dataUrlToFile(dataUrl: string, filename: string): File {
  const [header, b64] = dataUrl.split(',');
  const mimeMatch = /data:([^;]+);/.exec(header || '');
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(b64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], filename || 'channel_logo.png', { type: mime });
}
