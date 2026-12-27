import type { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  OperationType,
  db,
  handleFirestoreError,
} from '../firebase';
import {
  DEFAULT_SPEAKER_CHANNELS,
  type MixMode,
  type PlanUpgradeRequestRecord,
  type PlatformConfigRecord,
  type SavedChannelRecord,
  type SavedProjectRecord,
  type Segment,
  type SpeakerChannel,
  type StorageMode,
  type UserPlan,
  type UserProfileRecord,
  type UserRole,
} from '../shared/dubsync';

const LOCAL_PROJECTS_KEY = 'dubsync_ka_projects_v1';
const LOCAL_CHANNELS_KEY = 'dubsync_ka_channels_v1';
const LOCAL_STORAGE_MODE_KEY = 'dubsync_ka_storage_mode_v1';

export const DEFAULT_PLATFORM_CONFIG: PlatformConfigRecord = {
  announcement: '',
  announcementActive: false,
  freeMonthlyMinutes: 60,
  proMonthlyMinutes: 600,
  agencyMonthlyMinutes: 3000,
  maintenanceNotice: false,
  updatedAtMs: 0,
};

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof val === 'object' && 'seconds' in val) {
    return Number((val as { seconds?: number }).seconds || 0) * 1000;
  }
  return Date.now();
}

export function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

function sanitizeSegmentsForStorage(segments: Segment[]): Segment[] {
  return segments.slice(0, 400).map((s, idx) => ({
    id: idx + 1,
    start: Number(Math.max(0, Number(s.start) || 0).toFixed(3)),
    end: Number(Math.max(0.1, Number(s.end) || 0.5).toFixed(3)),
    original: String(s.original || '').slice(0, 400),
    text: String(s.text || '').slice(0, 400),
    tts_text: String(s.tts_text || s.text || '').slice(0, 400),
    channelId: String(s.channelId || 'ch1').slice(0, 16),
    ...(s.speaker ? { speaker: String(s.speaker).slice(0, 60) } : {}),
    ...(s.voiceProfile ? { voiceProfile: s.voiceProfile } : {}),
  }));
}

function sanitizeChannelsForStorage(channels: SpeakerChannel[]): SpeakerChannel[] {
  const list = channels.length > 0 ? channels.slice(0, 6) : DEFAULT_SPEAKER_CHANNELS.slice(0, 2);
  return list.map((c, idx) => ({
    id: String(c.id || `ch${idx + 1}`).slice(0, 16),
    name: String(c.name || `დიქტორი ${idx + 1}`).slice(0, 60),
    color: String(c.color || '#d4a853').slice(0, 24),
    ...(c.voiceProfile ? { voiceProfile: c.voiceProfile } : {}),
    ttsEngine:
      c.ttsEngine === 'gtts' || c.ttsEngine === 'gemini' || c.ttsEngine === 'elevenlabs'
        ? c.ttsEngine
        : 'edge',
    voice: String(c.voice || 'ka-GE-GiorgiNeural').slice(0, 80),
    rate: Math.max(-20, Math.min(25, Number(c.rate) || 0)),
    pitch: Math.max(-20, Math.min(20, Number(c.pitch) || 0)),
    volume: Number(Math.max(0.5, Math.min(1.4, Number(c.volume ?? 1.0))).toFixed(2)),
    muted: Boolean(c.muted),
    solo: Boolean(c.solo),
    ...(c.elevenLabs
      ? {
          elevenLabs: {
            modelId:
              c.elevenLabs.modelId === 'eleven_multilingual_v2' ||
              c.elevenLabs.modelId === 'eleven_flash_v2_5' ||
              c.elevenLabs.modelId === 'eleven_turbo_v2_5'
                ? c.elevenLabs.modelId
                : 'eleven_v3',
            stability: Number(Math.max(0, Math.min(1, Number(c.elevenLabs.stability ?? 0.5))).toFixed(2)),
            similarityBoost: Number(
              Math.max(0, Math.min(1, Number(c.elevenLabs.similarityBoost ?? 0.75))).toFixed(2),
            ),
            style: Number(Math.max(0, Math.min(1, Number(c.elevenLabs.style ?? 0))).toFixed(2)),
            useSpeakerBoost: c.elevenLabs.useSpeakerBoost !== false,
            speed: Number(Math.max(0.7, Math.min(1.2, Number(c.elevenLabs.speed ?? 1.0))).toFixed(2)),
            ...(c.elevenLabs.voiceName
              ? { voiceName: String(c.elevenLabs.voiceName).slice(0, 80) }
              : {}),
          },
        }
      : {}),
  }));
}

// ==========================================
// LOCAL STORAGE HELPERS (Guest / Local Mode)
// ==========================================

export function loadLocalStorageMode(): StorageMode {
  try {
    const val = window.localStorage.getItem(LOCAL_STORAGE_MODE_KEY);
    if (val === 'cloud' || val === 'local' || val === 'session') return val;
  } catch {
    // ignore storage access issues
  }
  return 'local';
}

export function saveLocalStorageMode(mode: StorageMode): void {
  try {
    window.localStorage.setItem(LOCAL_STORAGE_MODE_KEY, mode);
  } catch {
    // ignore
  }
}

export function loadLocalProjects(): SavedProjectRecord[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_PROJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as SavedProjectRecord[];
  } catch {
    return [];
  }
}

export function saveLocalProject(project: SavedProjectRecord): SavedProjectRecord[] {
  const existing = loadLocalProjects().filter((p) => p.id !== project.id);
  const next = [project, ...existing].slice(0, 30);
  try {
    window.localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(next));
  } catch {
    // ignore quota error
  }
  return next;
}

export function deleteLocalProject(projectId: string): SavedProjectRecord[] {
  const next = loadLocalProjects().filter((p) => p.id !== projectId);
  try {
    window.localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function loadLocalChannels(): SavedChannelRecord[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_CHANNELS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as SavedChannelRecord[];
  } catch {
    return [];
  }
}

export function saveLocalChannel(channel: SavedChannelRecord): SavedChannelRecord[] {
  const existing = loadLocalChannels().filter((c) => c.id !== channel.id && c.url !== channel.url);
  const next = [channel, ...existing].slice(0, 30);
  try {
    window.localStorage.setItem(LOCAL_CHANNELS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function deleteLocalChannel(channelId: string): SavedChannelRecord[] {
  const next = loadLocalChannels().filter((c) => c.id !== channelId);
  try {
    window.localStorage.setItem(LOCAL_CHANNELS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function clearAllLocalData(): void {
  try {
    window.localStorage.removeItem(LOCAL_PROJECTS_KEY);
    window.localStorage.removeItem(LOCAL_CHANNELS_KEY);
  } catch {
    // ignore
  }
}

// ==========================================
// FIRESTORE CLOUD PERSISTENCE (RBAC-Hardened)
// ==========================================

export async function ensureUserProfile(user: User): Promise<UserProfileRecord> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const d = snap.data();
      return {
        uid: String(d.uid || user.uid),
        email: String(d.email || user.email || ''),
        displayName: String(d.displayName || user.displayName || 'მომხმარებელი'),
        photoURL: String(d.photoURL || user.photoURL || ''),
        role: d.role === 'admin' ? 'admin' : 'user',
        plan: d.plan === 'pro' || d.plan === 'agency' ? d.plan : 'free',
        storagePreference:
          d.storagePreference === 'local' || d.storagePreference === 'session'
            ? d.storagePreference
            : 'cloud',
        monthlyRendersCount: Number(d.monthlyRendersCount || 0),
        monthlyMinutesUsed: Number(d.monthlyMinutesUsed || 0),
        createdAtMs: toMs(d.createdAt),
        updatedAtMs: toMs(d.updatedAt),
      };
    }

    const isBootstrapAdmin =
      Boolean(user.emailVerified) &&
      (user.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

    const newProfilePayload = {
      uid: user.uid,
      email: String(user.email || '').slice(0, 200),
      displayName: String(user.displayName || 'DubSync მომხმარებელი').slice(0, 100),
      photoURL: String(user.photoURL || '').slice(0, 500),
      role: (isBootstrapAdmin ? 'admin' : 'user') as UserRole,
      plan: (isBootstrapAdmin ? 'agency' : 'free') as UserPlan,
      storagePreference: 'cloud' as StorageMode,
      monthlyRendersCount: 0,
      monthlyMinutesUsed: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, newProfilePayload);
    const now = Date.now();
    return {
      uid: newProfilePayload.uid,
      email: newProfilePayload.email,
      displayName: newProfilePayload.displayName,
      photoURL: newProfilePayload.photoURL,
      role: newProfilePayload.role,
      plan: newProfilePayload.plan,
      storagePreference: newProfilePayload.storagePreference,
      monthlyRendersCount: 0,
      monthlyMinutesUsed: 0,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserStoragePreference(
  uid: string,
  storagePreference: StorageMode,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      storagePreference,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function recordUserRenderUsage(
  profile: UserProfileRecord,
  durationSec: number,
): Promise<{ monthlyRendersCount: number; monthlyMinutesUsed: number }> {
  const path = `users/${profile.uid}`;
  const addedMinutes = Number((Math.max(1, durationSec) / 60).toFixed(2));
  const nextCount = Math.min(100000, profile.monthlyRendersCount + 1);
  const nextMinutes = Math.min(100000, Number((profile.monthlyMinutesUsed + addedMinutes).toFixed(2)));
  try {
    await updateDoc(doc(db, 'users', profile.uid), {
      monthlyRendersCount: nextCount,
      monthlyMinutesUsed: nextMinutes,
      updatedAt: serverTimestamp(),
    });
    return { monthlyRendersCount: nextCount, monthlyMinutesUsed: nextMinutes };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function loadCloudProjects(uid: string): Promise<SavedProjectRecord[]> {
  const path = `users/${uid}/projects`;
  try {
    const q = query(collection(db, 'users', uid, 'projects'), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    const list: SavedProjectRecord[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        ownerId: String(d.ownerId || uid),
        title: String(d.title || 'უსათაურო პროექტი'),
        sourceUrl: String(d.sourceUrl || ''),
        sourceName: String(d.sourceName || ''),
        duration: Number(d.duration || 0),
        status: d.status === 'completed' || d.status === 'ready' ? d.status : 'draft',
        segments: Array.isArray(d.segments) ? (d.segments as Segment[]) : [],
        speakerChannels:
          Array.isArray(d.speakerChannels) && d.speakerChannels.length > 0
            ? (d.speakerChannels as SpeakerChannel[])
            : DEFAULT_SPEAKER_CHANNELS.slice(0, 2),
        mixMode:
          d.mixMode === 'pure_georgian' ||
          d.mixMode === 'custom_bg_or_ai' ||
          d.mixMode === 'duck_original'
            ? (d.mixMode as MixMode)
            : 'keep_music_free',
        musicVolume: Number(d.musicVolume ?? 0.5),
        vocalSuppression: Number(d.vocalSuppression ?? 0.03),
        maxAtempo: Number(d.maxAtempo ?? 1.3),
        embedSubtitles: Boolean(d.embedSubtitles ?? true),
        segmentCount: Number(d.segmentCount || 0),
        storageOrigin: 'cloud',
        createdAtMs: toMs(d.createdAt),
        updatedAtMs: toMs(d.updatedAt),
      };
    });
    return list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveCloudProject(
  uid: string,
  project: Omit<SavedProjectRecord, 'ownerId' | 'storageOrigin' | 'createdAtMs' | 'updatedAtMs'> & {
    isExisting?: boolean;
  },
): Promise<SavedProjectRecord> {
  const safeId = project.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || generateSafeId('proj');
  const path = `users/${uid}/projects/${safeId}`;
  const ref = doc(db, 'users', uid, 'projects', safeId);

  const cleanSegments = sanitizeSegmentsForStorage(project.segments);
  const cleanChannels = sanitizeChannelsForStorage(project.speakerChannels);

  const baseFields = {
    title: String(project.title || 'დუბლირების პროექტი').trim().slice(0, 160) || 'დუბლირების პროექტი',
    sourceUrl: String(project.sourceUrl || '').trim().slice(0, 1000),
    sourceName: String(project.sourceName || '').trim().slice(0, 200),
    duration: Math.max(0, Math.min(86400, Number(project.duration) || 0)),
    status: project.status,
    segments: cleanSegments,
    speakerChannels: cleanChannels,
    mixMode: project.mixMode,
    musicVolume: Math.max(0.05, Math.min(1.0, Number(project.musicVolume) || 0.5)),
    vocalSuppression: Math.max(0.01, Math.min(0.25, Number(project.vocalSuppression) || 0.03)),
    maxAtempo: Math.max(1.0, Math.min(1.6, Number(project.maxAtempo) || 1.3)),
    embedSubtitles: Boolean(project.embedSubtitles),
    segmentCount: cleanSegments.length,
    updatedAt: serverTimestamp(),
  };

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, baseFields);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...baseFields,
        createdAt: serverTimestamp(),
      });
    }

    const now = Date.now();
    return {
      id: safeId,
      ownerId: uid,
      title: baseFields.title,
      sourceUrl: baseFields.sourceUrl,
      sourceName: baseFields.sourceName,
      duration: baseFields.duration,
      status: baseFields.status,
      segments: cleanSegments,
      speakerChannels: cleanChannels,
      mixMode: baseFields.mixMode,
      musicVolume: baseFields.musicVolume,
      vocalSuppression: baseFields.vocalSuppression,
      maxAtempo: baseFields.maxAtempo,
      embedSubtitles: baseFields.embedSubtitles,
      segmentCount: cleanSegments.length,
      storageOrigin: 'cloud',
      createdAtMs: existingSnap.exists() ? toMs(existingSnap.data().createdAt) : now,
      updatedAtMs: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudProject(uid: string, projectId: string): Promise<void> {
  const path = `users/${uid}/projects/${projectId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'projects', projectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function loadCloudChannels(uid: string): Promise<SavedChannelRecord[]> {
  const path = `users/${uid}/channels`;
  try {
    const q = query(collection(db, 'users', uid, 'channels'), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          ownerId: String(d.ownerId || uid),
          title: String(d.title || 'არხი'),
          url: String(d.url || ''),
          platform:
            d.platform === 'youtube' || d.platform === 'tiktok' || d.platform === 'instagram'
              ? d.platform
              : 'other',
          videoCount: Number(d.videoCount || 0),
          storageOrigin: 'cloud' as const,
          createdAtMs: toMs(d.createdAt),
          updatedAtMs: toMs(d.updatedAt),
        };
      })
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveCloudChannel(
  uid: string,
  channel: {
    id?: string;
    title: string;
    url: string;
    platform: 'youtube' | 'tiktok' | 'instagram' | 'other';
    videoCount: number;
  },
): Promise<SavedChannelRecord> {
  const safeId = (channel.id || generateSafeId('ch')).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const path = `users/${uid}/channels/${safeId}`;
  const ref = doc(db, 'users', uid, 'channels', safeId);

  const fields = {
    title: String(channel.title || 'არხი').trim().slice(0, 160) || 'არხი',
    url: String(channel.url || '').trim().slice(0, 1000),
    platform: channel.platform,
    videoCount: Math.max(0, Math.min(10000, Number(channel.videoCount) || 0)),
    updatedAt: serverTimestamp(),
  };

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, fields);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...fields,
        createdAt: serverTimestamp(),
      });
    }
    const now = Date.now();
    return {
      id: safeId,
      ownerId: uid,
      ...fields,
      storageOrigin: 'cloud',
      createdAtMs: existingSnap.exists() ? toMs(existingSnap.data().createdAt) : now,
      updatedAtMs: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCloudChannel(uid: string, channelId: string): Promise<void> {
  const path = `users/${uid}/channels/${channelId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'channels', channelId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ==========================================
// PLAN REQUESTS, PLATFORM CONFIG & ADMIN
// ==========================================

export async function loadPlanRequests(
  uid: string,
  isAdmin: boolean,
): Promise<PlanUpgradeRequestRecord[]> {
  const path = 'planRequests';
  try {
    const q = isAdmin
      ? query(collection(db, 'planRequests'), limit(50))
      : query(collection(db, 'planRequests'), where('userId', '==', uid), limit(20));
    const snap = await getDocs(q);
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          id: docSnap.id,
          userId: String(d.userId || ''),
          userEmail: String(d.userEmail || ''),
          userName: String(d.userName || ''),
          currentPlan: (d.currentPlan === 'pro' || d.currentPlan === 'agency'
            ? d.currentPlan
            : 'free') as UserPlan,
          requestedPlan: (d.requestedPlan === 'agency' ? 'agency' : 'pro') as 'pro' | 'agency',
          note: String(d.note || ''),
          status: (d.status === 'approved' || d.status === 'rejected'
            ? d.status
            : 'pending') as 'pending' | 'approved' | 'rejected',
          createdAtMs: toMs(d.createdAt),
          updatedAtMs: toMs(d.updatedAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createPlanUpgradeRequest(
  profile: UserProfileRecord,
  requestedPlan: 'pro' | 'agency',
  note: string,
): Promise<PlanUpgradeRequestRecord> {
  const safeId = generateSafeId('req');
  const path = `planRequests/${safeId}`;
  const payload = {
    userId: profile.uid,
    userEmail: profile.email.slice(0, 200),
    userName: profile.displayName.slice(0, 100),
    currentPlan: profile.plan,
    requestedPlan,
    note: note.trim().slice(0, 400),
    status: 'pending' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'planRequests', safeId), payload);
    const now = Date.now();
    return {
      id: safeId,
      userId: payload.userId,
      userEmail: payload.userEmail,
      userName: payload.userName,
      currentPlan: payload.currentPlan,
      requestedPlan: payload.requestedPlan,
      note: payload.note,
      status: 'pending',
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function loadPlatformConfig(): Promise<PlatformConfigRecord> {
  const path = 'platformConfig/public';
  try {
    const snap = await getDoc(doc(db, 'platformConfig', 'public'));
    if (!snap.exists()) return DEFAULT_PLATFORM_CONFIG;
    const d = snap.data();
    return {
      announcement: String(d.announcement || ''),
      announcementActive: Boolean(d.announcementActive),
      freeMonthlyMinutes: Number(d.freeMonthlyMinutes || 60),
      proMonthlyMinutes: Number(d.proMonthlyMinutes || 600),
      agencyMonthlyMinutes: Number(d.agencyMonthlyMinutes || 3000),
      maintenanceNotice: Boolean(d.maintenanceNotice),
      updatedAtMs: toMs(d.updatedAt),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function adminSavePlatformConfig(
  cfg: Omit<PlatformConfigRecord, 'updatedAtMs'>,
): Promise<PlatformConfigRecord> {
  const path = 'platformConfig/public';
  const ref = doc(db, 'platformConfig', 'public');
  const payload = {
    announcement: String(cfg.announcement || '').trim().slice(0, 280),
    announcementActive: Boolean(cfg.announcementActive),
    freeMonthlyMinutes: Math.max(1, Math.min(10000, Number(cfg.freeMonthlyMinutes) || 60)),
    proMonthlyMinutes: Math.max(1, Math.min(100000, Number(cfg.proMonthlyMinutes) || 600)),
    agencyMonthlyMinutes: Math.max(1, Math.min(1000000, Number(cfg.agencyMonthlyMinutes) || 3000)),
    maintenanceNotice: Boolean(cfg.maintenanceNotice),
    updatedAt: serverTimestamp(),
  };

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, payload);
    }
    return {
      ...payload,
      updatedAtMs: Date.now(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function adminLoadAllUsers(): Promise<UserProfileRecord[]> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(100)));
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data();
        return {
          uid: docSnap.id,
          email: String(d.email || ''),
          displayName: String(d.displayName || 'მომხმარებელი'),
          photoURL: String(d.photoURL || ''),
          role: d.role === 'admin' ? ('admin' as UserRole) : ('user' as UserRole),
          plan: (d.plan === 'pro' || d.plan === 'agency' ? d.plan : 'free') as UserPlan,
          storagePreference: (d.storagePreference === 'local' || d.storagePreference === 'session'
            ? d.storagePreference
            : 'cloud') as StorageMode,
          monthlyRendersCount: Number(d.monthlyRendersCount || 0),
          monthlyMinutesUsed: Number(d.monthlyMinutesUsed || 0),
          createdAtMs: toMs(d.createdAt),
          updatedAtMs: toMs(d.updatedAt),
        };
      })
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function adminUpdateUserAccount(
  targetUid: string,
  patch: {
    role?: UserRole;
    plan?: UserPlan;
    monthlyRendersCount?: number;
    monthlyMinutesUsed?: number;
    email?: string;
  },
): Promise<void> {
  const path = `users/${targetUid}`;
  const updatePayload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.role) updatePayload.role = patch.role;
  if (patch.plan) updatePayload.plan = patch.plan;
  if (typeof patch.monthlyRendersCount === 'number') {
    updatePayload.monthlyRendersCount = Math.max(0, Math.min(100000, patch.monthlyRendersCount));
  }
  if (typeof patch.monthlyMinutesUsed === 'number') {
    updatePayload.monthlyMinutesUsed = Math.max(0, Math.min(100000, patch.monthlyMinutesUsed));
  }

  try {
    const userRef = doc(db, 'users', targetUid);
    await updateDoc(userRef, updatePayload);

    // Keep /admins/{targetUid} registry synchronized with user role so Firestore rules enforce RBAC
    if (patch.role === 'admin') {
      const markerRef = doc(db, 'admins', targetUid);
      const markerSnap = await getDoc(markerRef);
      if (!markerSnap.exists()) {
        let safeEmail = (patch.email || '').trim();
        if (safeEmail.length < 3) {
          const userSnap = await getDoc(userRef);
          safeEmail = String(userSnap.data()?.email || '').trim();
        }
        if (safeEmail.length >= 3) {
          await setDoc(markerRef, {
            uid: targetUid,
            email: safeEmail.slice(0, 200),
            grantedAt: serverTimestamp(),
          });
        }
      }
    } else if (patch.role === 'user') {
      const markerRef = doc(db, 'admins', targetUid);
      const markerSnap = await getDoc(markerRef);
      if (markerSnap.exists()) {
        await deleteDoc(markerRef);
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminResolvePlanRequest(
  request: PlanUpgradeRequestRecord,
  decision: 'approved' | 'rejected',
): Promise<void> {
  const reqPath = `planRequests/${request.id}`;
  try {
    await updateDoc(doc(db, 'planRequests', request.id), {
      status: decision,
      updatedAt: serverTimestamp(),
    });
    if (decision === 'approved') {
      await adminUpdateUserAccount(request.userId, { plan: request.requestedPlan });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, reqPath);
  }
}
