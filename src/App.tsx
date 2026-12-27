/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  ExternalLink,
  HardDrive,
  LogIn,
  Megaphone,
  RefreshCw,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminConsoleView } from './components/AdminConsoleView';
import { BillingView } from './components/BillingView';
import { BottomWaveformPlayer } from './components/BottomWaveformPlayer';
import { BrandKitModal } from './components/BrandKitModal';
import { ChannelImporterView } from './components/ChannelImporterView';
import { ChaptersStudioPanel } from './components/ChaptersStudioPanel';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { CreatorSuiteModal } from './components/CreatorSuiteModal';
import { GlossaryPanel } from './components/GlossaryPanel';
import { Header, type ActiveProgressInfo } from './components/Header';
import { JsonAudioStudioView } from './components/JsonAudioStudioView';
import { LiveVideoDubbingMonitor } from './components/LiveVideoDubbingMonitor';
import { MobileBottomNav } from './components/MobileBottomNav';
import { ProjectsArchiveView } from './components/ProjectsArchiveView';
import { SessionRecoveryBanner } from './components/SessionRecoveryBanner';
import { SharedReviewView } from './components/SharedReviewView';
import { SidebarNav } from './components/SidebarNav';
import { StudioToolsBar } from './components/StudioToolsBar';
import { VoiceCloneSfxPanel } from './components/VoiceCloneSfxPanel';
import { VoiceRecorderModal } from './components/VoiceRecorderModal';
import { WaveformTimeline } from './components/WaveformTimeline';
import { GlobalAudioPlayerProvider } from './contexts/GlobalAudioPlayerContext';
import { StepResultCard } from './components/StepResultCard';
import { StepSourceCard } from './components/StepSourceCard';
import { StepSyncEditor } from './components/StepSyncEditor';
import { StepTtsMixCard, type TtsMixSettings } from './components/StepTtsMixCard';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  auth,
  buildStandaloneAuthUrl,
  createGoogleAccountPickerProvider,
  describeFirebaseAuthError,
  ensureAuthPersistence,
  formatUserFacingError,
  isInsideIframe,
} from './firebase';
import { useElevenLabs } from './hooks/useElevenLabs';
import { useCustomVoices } from './hooks/useCustomVoices';
import { MyVoicesView } from './components/MyVoicesView';
import { getUiText } from './i18n/translations';
import {
  DEFAULT_PLATFORM_CONFIG,
  adminLoadAllUsers,
  adminResolvePlanRequest,
  adminSavePlatformConfig,
  adminUpdateUserAccount,
  clearAllLocalData,
  createPlanUpgradeRequest,
  deleteCloudChannel,
  deleteCloudProject,
  deleteLocalChannel,
  deleteLocalProject,
  ensureUserProfile,
  generateSafeId,
  loadCloudChannels,
  loadCloudProjects,
  loadLocalChannels,
  loadLocalProjects,
  loadLocalStorageMode,
  loadPlanRequests,
  loadPlatformConfig,
  recordUserRenderUsage,
  saveCloudChannel,
  saveCloudProject,
  saveLocalChannel,
  saveLocalProject,
  saveLocalStorageMode,
  updateUserStoragePreference,
} from './services/storageService';
import {
  DEFAULT_SPEAKER_CHANNELS,
  MAX_SPEAKER_CHANNELS,
  getTargetLanguageSpec,
  getVoiceForProfileAndLanguage,
  getVoiceProfileSpec,
  isValidTargetLanguage,
  remapChannelsToTargetLanguage,
  type GlossaryRule,
  type HealthResponse,
  type JobStatusResponse,
  type PlanUpgradeRequestRecord,
  type PlatformConfigRecord,
  type PrepareMode,
  type SavedChannelRecord,
  type SavedProjectRecord,
  type Segment,
  type SpeakerChannel,
  type StorageMode,
  type TargetLanguageCode,
  type ThemeMode,
  type TimelineMarker,
  type UiLanguageCode,
  type UserPlan,
  type UserProfileRecord,
  type UserRole,
  type WorkspaceView,
} from './shared/dubsync';
import { loadGlossaryRules, saveGlossaryRules } from './utils/glossaryStore';
import {
  IDLE_UPLOAD_STATE,
  getSessionBlocked,
  isHttpStatus,
  isSessionCheckError,
  safeFetchJson,
  setSessionBlocked,
  subscribeSessionBlocked,
  uploadFileChunked,
  verifyPreviewSession,
  type ClientUploadState,
} from './utils/safeFetch';
import { compressVideoInBrowser } from './utils/videoCompressor';
import {
  clearStudioDraft,
  formatDraftAgeLabel,
  loadStudioDraft,
  saveStudioDraft,
  type StudioLocalDraft,
} from './utils/studioDraftStore';

import { dataUrlToFile, type ChannelBrandKit } from './utils/brandKitStore';

const DEFAULT_TTS_MIX: TtsMixSettings = {
  ttsEngine: 'edge',
  voice: 'ka-GE-GiorgiNeural',
  rate: 0,
  pitch: 0,
  mixMode: 'keep_music_free',
  musicVolume: 0.5,
  vocalSuppression: 0.03,
  maxAtempo: 1.45,
  minGap: 0.08,
  aiFitDuration: false,
  aiFitMeasureMode: 'edge_tts',
  strictSync: true,
  embedSubtitles: true,
  masteringPreset: 'broadcast_14',
  voiceSourceMode: 'segments',
  personalVoiceOffsetSec: 0,
  personalVoiceVolume: 1.0,
  personalVoiceDenoise: true,
  personalVoiceNormalize: true,
  watermarkPosition: 'top_right',
  watermarkOpacity: 0.85,
  watermarkScale: 0.13,
};

export default function App() {
  // Navigation, Theme, UI Language & Target Dubbing Language State
  // Default landing view: Video Dubbing Studio
  const [activeView, setActiveView] = useState<WorkspaceView>('studio');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem('dubsync_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [uiLang, setUiLang] = useState<UiLanguageCode>(() => {
    try {
      const saved = localStorage.getItem('dubsync_ui_lang');
      return saved === 'en' || saved === 'ru' || saved === 'ka' ? saved : 'ka';
    } catch {
      return 'ka';
    }
  });
  const [targetLang, setTargetLang] = useState<TargetLanguageCode>(() => {
    try {
      const saved = localStorage.getItem('dubsync_target_lang') || '';
      return isValidTargetLanguage(saved) ? saved : 'ka';
    } catch {
      return 'ka';
    }
  });
  const [audioProgress, setAudioProgress] = useState<ActiveProgressInfo | null>(null);
  const [audioResetKey, setAudioResetKey] = useState(0);
  const [sessionBlocked, setSessionBlockedUi] = useState<boolean>(() => getSessionBlocked());
  const [verifyingSession, setVerifyingSession] = useState(false);
  const [hasPendingPrepareRetry, setHasPendingPrepareRetry] = useState(false);

  const lastPreparePayloadRef = useRef<{
    mode: PrepareMode;
    url: string;
    videoFile: File | null;
    cookiesFile: File | null;
    segmentsJson: string;
    sourceLang: string;
    targetLang: TargetLanguageCode;
    model: string;
    compressBeforeUpload?: boolean;
  } | null>(null);
  const [videoUploadState, setVideoUploadState] = useState<ClientUploadState>(IDLE_UPLOAD_STATE);
  const videoUploadAbortRef = useRef<AbortController | null>(null);
  const [bgUploadState, setBgUploadState] = useState<ClientUploadState>(IDLE_UPLOAD_STATE);
  const bgUploadAbortRef = useRef<AbortController | null>(null);
  const lastBgFileRef = useRef<File | null>(null);
  const [localVideoUrl, setLocalVideoUrl] = useState<string | null>(null);
  const [localVideoName, setLocalVideoName] = useState<string | null>(null);
  const localVideoUrlRef = useRef<string | null>(null);

  const handleVideoFilePicked = useCallback((file: File | null) => {
    if (localVideoUrlRef.current) {
      URL.revokeObjectURL(localVideoUrlRef.current);
      localVideoUrlRef.current = null;
    }
    if (file) {
      const nextUrl = URL.createObjectURL(file);
      localVideoUrlRef.current = nextUrl;
      setLocalVideoUrl(nextUrl);
      setLocalVideoName(file.name);
    } else {
      setLocalVideoUrl(null);
      setLocalVideoName(null);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (localVideoUrlRef.current) {
        URL.revokeObjectURL(localVideoUrlRef.current);
        localVideoUrlRef.current = null;
      }
    };
  }, []);

  const t = getUiText(uiLang);

  // Sync theme to <html class="dark"> & localStorage
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('dubsync_theme', theme);
    } catch {
      // Ignore storage quota issues
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = uiLang;
    try {
      localStorage.setItem('dubsync_ui_lang', uiLang);
    } catch {
      // Ignore storage quota issues
    }
  }, [uiLang]);

  useEffect(() => {
    try {
      localStorage.setItem('dubsync_target_lang', targetLang);
    } catch {
      // Ignore storage quota issues
    }
  }, [targetLang]);

  // Firebase Auth & SaaS State
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfileRecord | null>(null);
  const [storageMode, setStorageMode] = useState<StorageMode>(() => loadLocalStorageMode());
  const [platformConfig, setPlatformConfig] = useState<PlatformConfigRecord>(
    DEFAULT_PLATFORM_CONFIG,
  );

  // Projects, Channels, Billing & Admin Data
  const [cloudProjects, setCloudProjects] = useState<SavedProjectRecord[]>([]);
  const [localProjects, setLocalProjects] = useState<SavedProjectRecord[]>(() =>
    loadLocalProjects(),
  );
  const [cloudChannels, setCloudChannels] = useState<SavedChannelRecord[]>([]);
  const [localChannels, setLocalChannels] = useState<SavedChannelRecord[]>(() =>
    loadLocalChannels(),
  );
  const [planRequests, setPlanRequests] = useState<PlanUpgradeRequestRecord[]>([]);
  const [adminUsers, setAdminUsers] = useState<UserProfileRecord[]>([]);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [savingProject, setSavingProject] = useState(false);

  // Active Studio Pipeline State
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const elevenLabs = useElevenLabs(Boolean(health?.elevenLabsConfigured));
  const { voices: customVoices, saveVoice: saveCustomVoice, deleteVoice: deleteCustomVoice } =
    useCustomVoices();
  const [jobId, setJobId] = useState<string | null>(null);
  const [job, setJob] = useState<JobStatusResponse | null>(null);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [speakerChannels, setSpeakerChannels] = useState<SpeakerChannel[]>(() =>
    DEFAULT_SPEAKER_CHANNELS.slice(0, 2),
  );
  const [settings, setSettings] = useState<TtsMixSettings>(DEFAULT_TTS_MIX);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeSourceUrl, setActiveSourceUrl] = useState<string>('');
  const [activeProjectTitle, setActiveProjectTitle] = useState<string>('');
  const [externalPrefill, setExternalPrefill] = useState<{
    key: number;
    url?: string;
    json?: string;
  }>({ key: 0 });
  const [audioExternalPrefill, setAudioExternalPrefill] = useState<{
    key: number;
    json?: string;
  }>({ key: 0 });
  const [audioDraft, setAudioDraft] = useState<{
    title: string;
    segments: Segment[];
    speakerChannels: SpeakerChannel[];
    duration: number;
    completed: boolean;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [autoRenderAfterPrepare, setAutoRenderAfterPrepare] = useState(false);
  const [openSections, setOpenSections] = useState({
    source: true,
    editor: true,
    tts: true,
    result: true,
  });

  // Shared ElevenLabs-parity studio tools state (Glossary, Chapters, Mic Recorder, Clone/SFX, Waveform Timeline)
  const [glossaryRules, setGlossaryRules] = useState<GlossaryRule[]>(() => loadGlossaryRules());
  const [showGlossary, setShowGlossary] = useState(false);
  const [showBrandKits, setShowBrandKits] = useState(false);
  const [creatorSuiteOpen, setCreatorSuiteOpen] = useState(false);
  const [creatorSuiteTab, setCreatorSuiteTab] = useState<import('./shared/dubsync').CreatorSuiteTab>('shorts');
  const [activeShareToken, setActiveShareToken] = useState<string | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('review') || params.get('share') || null;
    } catch {
      return null;
    }
  });
  const openCreatorSuite = useCallback((tab: import('./shared/dubsync').CreatorSuiteTab) => {
    setCreatorSuiteTab(tab);
    setCreatorSuiteOpen(true);
  }, []);
  const [showChapters, setShowChapters] = useState(false);
  const [showRecorder, setShowRecorder] = useState(false);
  const [recorderTargetSeg, setRecorderTargetSeg] = useState<Segment | null>(null);
  const [recorderFullTrackMode, setRecorderFullTrackMode] = useState(false);
  const [showCloneSfx, setShowCloneSfx] = useState(false);
  const [timelineMarkers, setTimelineMarkers] = useState<TimelineMarker[]>([]);
  const [timelineCursorSec, setTimelineCursorSec] = useState(0);
  const [waveformSeekTriggerSec, setWaveformSeekTriggerSec] = useState<number | null>(null);

  // Command Palette, Undo/Redo History & Debounced Auto-Save State
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [pastSegments, setPastSegments] = useState<Segment[][]>([]);
  const [futureSegments, setFutureSegments] = useState<Segment[][]>([]);
  const [recoverableDraft, setRecoverableDraft] = useState<StudioLocalDraft | null>(() =>
    loadStudioDraft(),
  );
  const [autoSaveLabel, setAutoSaveLabel] = useState<string | null>(null);
  const lastCloudSyncedHashRef = useRef<string>('');

  const updateSegmentsWithHistory = useCallback((next: Segment[]) => {
    setSegments((prev) => {
      if (prev.length > 0 && JSON.stringify(prev) !== JSON.stringify(next)) {
        setPastSegments((hist) => [...hist.slice(-49), prev]);
        setFutureSegments([]);
      }
      return next;
    });
  }, []);

  const handleUndoSegments = useCallback(() => {
    setPastSegments((hist) => {
      if (hist.length === 0) return hist;
      const previous = hist[hist.length - 1];
      setSegments((curr) => {
        setFutureSegments((fut) => [curr, ...fut.slice(0, 49)]);
        return previous;
      });
      return hist.slice(0, -1);
    });
  }, []);

  const handleRedoSegments = useCallback(() => {
    setFutureSegments((fut) => {
      if (fut.length === 0) return fut;
      const next = fut[0];
      setSegments((curr) => {
        setPastSegments((hist) => [...hist.slice(-49), curr]);
        return next;
      });
      return fut.slice(1);
    });
  }, []);

  // Global keyboard shortcuts: Cmd/Ctrl+K (Command Palette), Cmd/Ctrl+Z (Undo), Cmd/Ctrl+Shift+Z (Redo)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;

      if (e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
        return;
      }

      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isTyping) return;

      if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (pastSegments.length > 0) {
          e.preventDefault();
          handleUndoSegments();
        }
      } else if (
        (e.key.toLowerCase() === 'z' && e.shiftKey) ||
        e.key.toLowerCase() === 'y'
      ) {
        if (futureSegments.length > 0) {
          e.preventDefault();
          handleRedoSegments();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pastSegments.length, futureSegments.length, handleUndoSegments, handleRedoSegments]);

  // Debounced Local Draft Auto-Save (1.5s) — zero server/Firestore quota cost
  useEffect(() => {
    if (segments.length === 0) return;
    setRecoverableDraft(null);
    const timer = window.setTimeout(() => {
      const savedAt = saveStudioDraft({
        projectTitle: activeProjectTitle || job?.sourceName || 'დუბლირების პროექტი',
        jobId,
        activeProjectId,
        targetLang,
        voiceSourceMode: settings.voiceSourceMode,
        ttsEngine: settings.ttsEngine,
        voice: settings.voice,
        voiceProfile: speakerChannels[0]?.voiceProfile || DEFAULT_SPEAKER_CHANNELS[0].voiceProfile,
        rate: settings.rate,
        pitch: settings.pitch,
        mixMode: settings.mixMode,
        musicVolume: settings.musicVolume,
        vocalSuppression: settings.vocalSuppression,
        masteringPreset: settings.masteringPreset,
        speakerChannels,
        segments,
      });
      if (savedAt) {
        const hhmm = new Date(savedAt).toLocaleTimeString('ka-GE', {
          hour: '2-digit',
          minute: '2-digit',
        });
        setAutoSaveLabel(`ავტო-შენახულია · ${hhmm}`);
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [
    segments,
    speakerChannels,
    settings.voiceSourceMode,
    settings.ttsEngine,
    settings.voice,
    settings.rate,
    settings.pitch,
    settings.mixMode,
    settings.musicVolume,
    settings.vocalSuppression,
    settings.masteringPreset,
    targetLang,
    activeProjectTitle,
    jobId,
    activeProjectId,
    job?.sourceName,
  ]);

  // Debounced Cloud Project Auto-Sync (8s) ONLY for already-saved cloud projects when content changed
  useEffect(() => {
    if (storageMode !== 'cloud' || !userProfile || !activeProjectId || segments.length === 0 || savingProject) {
      return;
    }
    const fingerprint = JSON.stringify({
      id: activeProjectId,
      segs: segments.map((s) => [s.id, s.start, s.end, s.text, s.tts_text, s.channelId, s.emotion]),
      chs: speakerChannels.map((c) => [c.id, c.ttsEngine, c.voice, c.rate, c.pitch, c.voiceProfile]),
      mix: [settings.mixMode, settings.musicVolume, settings.vocalSuppression, settings.maxAtempo],
    });
    if (fingerprint === lastCloudSyncedHashRef.current) return;

    const timer = window.setTimeout(() => {
      const title =
        activeProjectTitle ||
        job?.sourceName?.replace(/^https?:\/\//, '').slice(0, 60) ||
        `დუბლირება #${new Date().toLocaleDateString('ka-GE')}`;
      const status: 'draft' | 'ready' | 'completed' =
        job?.status === 'completed' ? 'completed' : job?.hasSource ? 'ready' : 'draft';
      void saveCloudProject(userProfile.uid, {
        id: activeProjectId,
        title,
        sourceUrl: activeSourceUrl,
        sourceName: job?.sourceName || title,
        duration: job?.duration || 0,
        status,
        segments,
        speakerChannels,
        mixMode: settings.mixMode,
        musicVolume: settings.musicVolume,
        vocalSuppression: settings.vocalSuppression,
        maxAtempo: settings.maxAtempo,
        embedSubtitles: settings.embedSubtitles,
        segmentCount: segments.length,
      })
        .then((saved) => {
          lastCloudSyncedHashRef.current = fingerprint;
          setCloudProjects((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
          const hhmm = new Date().toLocaleTimeString('ka-GE', {
            hour: '2-digit',
            minute: '2-digit',
          });
          setAutoSaveLabel(`ღრუბელში შენახულია · ${hhmm}`);
        })
        .catch(() => {
          // Local draft remains safely saved even if offline
        });
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [
    storageMode,
    userProfile,
    activeProjectId,
    segments,
    speakerChannels,
    settings.mixMode,
    settings.musicVolume,
    settings.vocalSuppression,
    settings.maxAtempo,
    settings.embedSubtitles,
    activeProjectTitle,
    activeSourceUrl,
    job?.sourceName,
    job?.duration,
    job?.status,
    job?.hasSource,
    savingProject,
  ]);

  const handleRestoreLocalDraft = () => {
    if (!recoverableDraft) return;
    const draft = recoverableDraft;
    setActiveProjectTitle(draft.projectTitle);
    setActiveProjectId(draft.activeProjectId);
    setTargetLang(draft.targetLang);
    setSpeakerChannels(
      draft.speakerChannels.length > 0
        ? draft.speakerChannels.slice(0, MAX_SPEAKER_CHANNELS)
        : DEFAULT_SPEAKER_CHANNELS.slice(0, 2),
    );
    setSettings((prev) => ({
      ...prev,
      voiceSourceMode: draft.voiceSourceMode || 'segments',
      ttsEngine: draft.ttsEngine || prev.ttsEngine,
      voice: draft.voice || prev.voice,
      rate: draft.rate ?? prev.rate,
      pitch: draft.pitch ?? prev.pitch,
      mixMode: draft.mixMode || prev.mixMode,
      musicVolume: draft.musicVolume ?? prev.musicVolume,
      vocalSuppression: draft.vocalSuppression ?? prev.vocalSuppression,
      masteringPreset: draft.masteringPreset || prev.masteringPreset,
    }));
    setSegments(draft.segments);
    const serialized = JSON.stringify({ title: draft.projectTitle, segments: draft.segments }, null, 2);
    setExternalPrefill({ key: Date.now(), json: serialized });
    setRecoverableDraft(null);
    setOpenSections((prev) => ({ ...prev, source: true, editor: true }));
    showToast(`დრაფტი აღდგენილია (${draft.segments.length} ფრაზა).`);
  };

  const handleDismissLocalDraft = () => {
    clearStudioDraft();
    setRecoverableDraft(null);
  };

  const handleChangeGlossaryRules = useCallback((next: GlossaryRule[]) => {
    setGlossaryRules(next);
    saveGlossaryRules(next);
  }, []);

  const activeGlossaryCount = glossaryRules.filter((r) => r.enabled).length;

  const [authBusy, setAuthBusy] = useState<'signing_in' | 'signing_out' | 'switching' | null>(null);
  const [authAlert, setAuthAlert] = useState<{
    code: string;
    message: string;
    showOpenNewTab: boolean;
    showRedirectFallback: boolean;
    showOriginCopy: boolean;
    originHost: string;
  } | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);

  const syncedJobIdRef = useRef<string | null>(null);
  const autoRenderTriggeredRef = useRef<string | null>(null);
  const completedOpenedRef = useRef<number | null>(null);
  const usageRecordedRef = useRef<number | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const authSessionSeqRef = useRef(0);
  const uiLangRef = useRef(uiLang);

  useEffect(() => {
    uiLangRef.current = uiLang;
  }, [uiLang]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
      toastTimerRef.current = null;
    }, 3600);
  }, []);

  const isAuthenticated = Boolean(firebaseUser || userProfile);

  const isAdmin = Boolean(
    userProfile?.role === 'admin' ||
      (firebaseUser?.emailVerified &&
        (firebaseUser.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()),
  );

  const buildFallbackProfile = useCallback((user: User): UserProfileRecord => {
    const isBootstrapAdmin =
      Boolean(user.emailVerified) &&
      (user.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
    const now = Date.now();
    return {
      uid: user.uid,
      email: String(user.email || ''),
      displayName: String(user.displayName || user.email?.split('@')[0] || 'DubSync'),
      photoURL: String(user.photoURL || ''),
      role: isBootstrapAdmin ? 'admin' : 'user',
      plan: isBootstrapAdmin ? 'agency' : 'free',
      storagePreference: 'local',
      monthlyRendersCount: 0,
      monthlyMinutesUsed: 0,
      createdAtMs: now,
      updatedAtMs: now,
    };
  }, []);

  const clearSignedInWorkspaceState = useCallback(() => {
    setUserProfile(null);
    setCloudProjects([]);
    setCloudChannels([]);
    setPlanRequests([]);
    setAdminUsers([]);
    setCloudLoading(false);
    setStorageMode((prev) => {
      const next = prev === 'cloud' ? 'local' : prev;
      saveLocalStorageMode(next);
      return next;
    });
    setActiveView((prev) => (prev === 'admin' ? 'studio' : prev));
  }, []);

  const refreshCloudWorkspace = useCallback(
    async (profile: UserProfileRecord, adminFlag: boolean, sessionSeq?: number) => {
      setCloudLoading(true);
      try {
        const [projs, chs, reqs, cfg] = await Promise.all([
          loadCloudProjects(profile.uid),
          loadCloudChannels(profile.uid),
          loadPlanRequests(profile.uid, adminFlag),
          loadPlatformConfig().catch(() => DEFAULT_PLATFORM_CONFIG),
        ]);
        if (sessionSeq !== undefined && authSessionSeqRef.current !== sessionSeq) return;
        setCloudProjects(projs);
        setCloudChannels(chs);
        setPlanRequests(reqs);
        setPlatformConfig(cfg);
        if (adminFlag) {
          const users = await adminLoadAllUsers();
          if (sessionSeq !== undefined && authSessionSeqRef.current !== sessionSeq) return;
          setAdminUsers(users);
        } else {
          setAdminUsers([]);
        }
      } catch (err) {
        console.error('Cloud workspace sync warning:', err);
      } finally {
        if (sessionSeq === undefined || authSessionSeqRef.current === sessionSeq) {
          setCloudLoading(false);
        }
      }
    },
    [],
  );

  // Handle top-level browser redirect sign-in result and ?auth=signin standalone-tab handoff
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get('auth') === 'signin') {
        url.searchParams.delete('auth');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
        if (!isInsideIframe()) {
          setShowAuthModal(true);
        }
      }
    } catch {
      // ignore URL parsing errors
    }

    if (isInsideIframe()) return;
    getRedirectResult(auth)
      .then((res) => {
        if (res?.user) {
          setAuthAlert(null);
          setShowAuthModal(false);
          showToast(getUiText(uiLangRef.current).header.authSignedInToast);
        }
      })
      .catch((err) => {
        const info = describeFirebaseAuthError(err, uiLangRef.current, false);
        if (!info.isBenign && info.message) {
          setAuthAlert({
            code: info.code,
            message: info.message,
            showOpenNewTab: false,
            showRedirectFallback: info.showRedirectFallback,
            showOriginCopy: info.showOriginCopy,
            originHost: info.originHost,
          });
        }
      });
  }, [showToast]);

  // Auth Readiness Gate (sequence-guarded against stale async responses)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      const seq = ++authSessionSeqRef.current;
      setFirebaseUser(user);
      if (user) {
        setAuthAlert(null);
        setShowAuthModal(false);
        // Immediately reflect the new user identity and clear any prior user's cloud lists
        const fallback = buildFallbackProfile(user);
        setUserProfile((prev) => (prev && prev.uid === user.uid ? prev : fallback));
        setCloudProjects([]);
        setCloudChannels([]);
        setPlanRequests([]);
        setAdminUsers([]);
        setAuthReady(true);

        try {
          const profile = await ensureUserProfile(user);
          if (authSessionSeqRef.current !== seq) return;
          setUserProfile(profile);
          const nextMode: StorageMode = profile.storagePreference || 'cloud';
          setStorageMode(nextMode);
          saveLocalStorageMode(nextMode);
          const adminFlag =
            profile.role === 'admin' ||
            (Boolean(user.emailVerified) &&
              (user.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase());
          if (!adminFlag) {
            setActiveView((prev) => (prev === 'admin' ? 'studio' : prev));
          }
          await refreshCloudWorkspace(profile, adminFlag, seq);
        } catch (err) {
          if (authSessionSeqRef.current !== seq) return;
          console.error('Profile init failed:', err);
          setUserProfile(fallback);
          setStorageMode('local');
          saveLocalStorageMode('local');
          showToast(getUiText(uiLangRef.current).header.profileSyncWarning);
        }
      } else {
        clearSignedInWorkspaceState();
        setAuthReady(true);
      }
    });
    return () => unsubscribe();
  }, [buildFallbackProfile, clearSignedInWorkspaceState, refreshCloudWorkspace, showToast]);

  // Load runtime capabilities (/api/health)
  const refreshHealth = useCallback(() => {
    return safeFetchJson<HealthResponse>('/api/health')
      .then((data) => {
        setHealth(data);
        return true;
      })
      .catch(() => false);
  }, []);

  useEffect(() => {
    void refreshHealth();
  }, [refreshHealth]);

  // Subscribe to preview gateway Cookie-check detection across all API calls
  useEffect(() => {
    return subscribeSessionBlocked((blocked) => {
      setSessionBlockedUi(blocked);
    });
  }, []);

  // Silently re-verify session when returning to the tab/frame while banner is shown
  useEffect(() => {
    if (!sessionBlocked) return;
    let checking = false;
    const handleFocusRestore = async () => {
      if (checking || document.visibilityState === 'hidden') return;
      checking = true;
      try {
        const ok = await verifyPreviewSession();
        if (ok) {
          setSubmitError(null);
          void refreshHealth();
          showToast(getUiText(uiLang).sessionBanner.restoredToast);
        }
      } finally {
        checking = false;
      }
    };
    const onFocus = () => {
      void handleFocusRestore();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void handleFocusRestore();
      }
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [sessionBlocked, uiLang, refreshHealth, showToast]);

  const runGoogleSignIn = async (mode: 'signin' | 'switch') => {
    if (authBusy) return;
    setAuthAlert(null);
    setAuthBusy(mode === 'switch' ? 'switching' : 'signing_in');
    setMobileMenuOpen(false);

    const prevUid = auth.currentUser?.uid || null;
    const provider = createGoogleAccountPickerProvider();

    try {
      // Trigger signInWithPopup immediately inside the user click gesture (never after await signOut)
      // so desktop/mobile browsers do not block the popup window. Persistence init runs in parallel.
      void ensureAuthPersistence();
      const cred = await signInWithPopup(auth, provider);
      setShowAuthModal(false);
      const switched = mode === 'switch' || Boolean(prevUid && cred.user.uid !== prevUid);
      const label = cred.user.email || cred.user.displayName || '';
      const baseToast = switched ? t.header.authSwitchedToast : t.header.authSignedInToast;
      showToast(label ? `${baseToast} (${label})` : baseToast);
    } catch (err) {
      const info = describeFirebaseAuthError(err, uiLang);
      if (info.shouldTryRedirect) {
        showToast(info.message);
        try {
          await ensureAuthPersistence();
          await signInWithRedirect(auth, provider);
          return;
        } catch (redirErr) {
          const redirInfo = describeFirebaseAuthError(redirErr, uiLang);
          if (!redirInfo.isBenign && redirInfo.message) {
            setAuthAlert({
              code: redirInfo.code,
              message: redirInfo.message,
              showOpenNewTab: redirInfo.shouldSuggestFullTab,
              showRedirectFallback: redirInfo.showRedirectFallback,
              showOriginCopy: redirInfo.showOriginCopy,
              originHost: redirInfo.originHost,
            });
          }
        }
      } else if ((!info.isBenign || info.shouldSuggestFullTab) && info.message) {
        setAuthAlert({
          code: info.code,
          message: info.message,
          showOpenNewTab: info.shouldSuggestFullTab,
          showRedirectFallback: info.showRedirectFallback,
          showOriginCopy: info.showOriginCopy,
          originHost: info.originHost,
        });
      }
    } finally {
      setAuthBusy(null);
    }
  };

  const handleRedirectSignIn = async () => {
    if (authBusy) return;
    setAuthAlert(null);
    setAuthBusy('signing_in');
    const provider = createGoogleAccountPickerProvider();
    try {
      await ensureAuthPersistence();
      await signInWithRedirect(auth, provider);
    } catch (err) {
      const info = describeFirebaseAuthError(err, uiLang);
      if (!info.isBenign && info.message) {
        setAuthAlert({
          code: info.code,
          message: info.message,
          showOpenNewTab: info.shouldSuggestFullTab,
          showRedirectFallback: info.showRedirectFallback,
          showOriginCopy: info.showOriginCopy,
          originHost: info.originHost,
        });
      }
      setAuthBusy(null);
    }
  };

  const handleCopyAuthDomain = async (host: string) => {
    const value = host || (typeof window !== 'undefined' ? window.location.hostname : '');
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      showToast(`${t.header.domainCopied}: ${value}`);
    } catch {
      showToast(value);
    }
  };

  const handleSignIn = async () => {
    await runGoogleSignIn('signin');
  };

  const handleSwitchAccount = async () => {
    await runGoogleSignIn('switch');
  };

  const handleSignOut = async () => {
    if (authBusy) return;
    authSessionSeqRef.current += 1;
    setAuthAlert(null);
    setAuthBusy('signing_out');
    setMobileMenuOpen(false);
    // Optimistically clear UI immediately so the user gets instant visual response on mobile
    setFirebaseUser(null);
    clearSignedInWorkspaceState();
    try {
      await signOut(auth);
      showToast(t.header.authSignedOutToast);
    } catch (err) {
      const info = describeFirebaseAuthError(err, uiLang);
      setAuthAlert({
        code: info.code,
        message: info.message || formatUserFacingError(err, uiLang),
        showOpenNewTab: info.shouldSuggestFullTab,
        showRedirectFallback: info.showRedirectFallback,
        showOriginCopy: info.showOriginCopy,
        originHost: info.originHost,
      });
    } finally {
      setAuthBusy(null);
    }
  };

  const handleChangeStorageMode = async (nextMode: StorageMode) => {
    if (nextMode === 'cloud' && !userProfile) {
      showToast('ღრუბლოვანი შენახვისთვის გაიარეთ Google ავტორიზაცია.');
      return;
    }
    setStorageMode(nextMode);
    saveLocalStorageMode(nextMode);
    if (userProfile) {
      try {
        await updateUserStoragePreference(userProfile.uid, nextMode);
      } catch {
        // non-blocking preference sync
      }
    }
    const modeLabel =
      nextMode === 'cloud'
        ? 'ღრუბლოვანი (Firebase)'
        : nextMode === 'local'
          ? 'ლოკალური ბრაუზერი'
          : 'მხოლოდ სესია (შენახვის გარეშე)';
    showToast(`შენახვის რეჟიმი შეიცვალა: ${modeLabel}`);
  };

  const toggleSection = (key: keyof typeof openSections) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleToggleTheme = () => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    showToast(next === 'light' ? t.dubbing.themeDayToast : t.dubbing.themeNightToast);
  };

  const handleChangeTargetLang = (nextLang: TargetLanguageCode) => {
    setTargetLang(nextLang);
    setSpeakerChannels((prev) => remapChannelsToTargetLanguage(prev, nextLang));
    const langSpec = getTargetLanguageSpec(nextLang);
    setSettings((prev) =>
      prev.ttsEngine === 'edge' ? { ...prev, voice: langSpec.maleEdgeVoice } : prev,
    );
    showToast(`${t.header.dubbingLanguage}: ${langSpec.nativeName}`);
  };

  const handleStartNewProject = () => {
    if (activeView === 'audio_studio') {
      setAudioResetKey((k) => k + 1);
      setAudioDraft(null);
      showToast(t.dubbing.newProjectToastAudio);
      return;
    }
    setActiveProjectId(null);
    setActiveProjectTitle('');
    setActiveSourceUrl('');
    setJobId(null);
    setJob(null);
    setSegments([]);
    setSubmitError(null);
    syncedJobIdRef.current = null;
    autoRenderTriggeredRef.current = null;
    setSpeakerChannels(remapChannelsToTargetLanguage(DEFAULT_SPEAKER_CHANNELS.slice(0, 2), targetLang));
    setOpenSections({ source: true, editor: true, tts: true, result: true });
    setActiveView('studio');
    showToast(t.dubbing.newProjectToastVideo);
  };

  const triggerRender = useCallback(
    async (
      targetJobId: string,
      targetSegments: Segment[],
      targetSettings: TtsMixSettings,
      targetChannels: SpeakerChannel[],
    ) => {
      setSubmitError(null);
      try {
        await safeFetchJson<{ ok: boolean; jobId: string; status: string }>('/api/render', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...elevenLabs.getAuthHeaders(),
          },
          body: JSON.stringify({
            jobId: targetJobId,
            segments: targetSegments,
            ttsEngine: targetSettings.ttsEngine,
            voice: targetSettings.voice,
            rate: targetSettings.rate,
            pitch: targetSettings.pitch,
            elevenLabs: targetChannels[0]?.elevenLabs,
            speakerChannels: targetChannels,
            mixMode: targetSettings.mixMode,
            musicVolume: targetSettings.musicVolume,
            vocalSuppression: targetSettings.vocalSuppression,
            maxAtempo: targetSettings.maxAtempo,
            minGap: targetSettings.minGap,
            aiFitDuration: targetSettings.aiFitDuration,
            aiFitMeasureMode: targetSettings.aiFitMeasureMode,
            strictSync: targetSettings.strictSync,
            embedSubtitles: targetSettings.embedSubtitles,
            masteringPreset: targetSettings.masteringPreset || 'broadcast_14',
            targetLang,
            glossaryRules: glossaryRules.filter((r) => r.enabled),
            voiceSourceMode: targetSettings.voiceSourceMode || 'segments',
            personalVoiceOffsetSec: targetSettings.personalVoiceOffsetSec ?? 0,
            personalVoiceVolume: targetSettings.personalVoiceVolume ?? 1.0,
            personalVoiceDenoise: targetSettings.personalVoiceDenoise ?? true,
            personalVoiceNormalize: targetSettings.personalVoiceNormalize ?? true,
            watermarkPosition: targetSettings.watermarkPosition || 'top_right',
            watermarkOpacity: targetSettings.watermarkOpacity ?? 0.85,
            watermarkScale: targetSettings.watermarkScale ?? 0.13,
          }),
        });

        setJob((prev) =>
          prev ? { ...prev, status: 'rendering', progress: 5, error: undefined } : prev,
        );
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : 'გახმოვანების დაწყების შეცდომა.');
      }
    },
    [targetLang, elevenLabs.getAuthHeaders, glossaryRules],
  );

  const handleUploadBrandingAsset = useCallback(
    async (kind: 'watermark' | 'intro' | 'outro', file: File) => {
      if (!jobId) {
        throw new Error('ჯერ ჩატვირთეთ ვიდეო პროექტში.');
      }
      const fd = new FormData();
      fd.append('file', file);
      const data = await safeFetchJson<{ ok: boolean; job: JobStatusResponse }>(
        `/api/jobs/${encodeURIComponent(jobId)}/branding/${kind}`,
        { method: 'POST', body: fd },
      );
      if (data.job) {
        setJob(data.job);
      }
      showToast(
        kind === 'watermark'
          ? `არხის ლოგო დაემატა: ${file.name}`
          : kind === 'intro'
            ? `ინტრო მიბმულია: ${file.name}`
            : `აუტრო მიბმულია: ${file.name}`,
      );
    },
    [jobId, showToast],
  );

  const handleDeleteBrandingAsset = useCallback(
    async (kind: 'watermark' | 'intro' | 'outro') => {
      if (!jobId) return;
      const data = await safeFetchJson<{ ok: boolean; job: JobStatusResponse }>(
        `/api/jobs/${encodeURIComponent(jobId)}/branding/${kind}`,
        { method: 'DELETE' },
      );
      if (data.job) {
        setJob(data.job);
      }
      showToast(
        kind === 'watermark'
          ? 'ლოგო წაიშალა.'
          : kind === 'intro'
            ? 'ინტრო კლიპი წაიშალა.'
            : 'აუტრო კლიპი წაიშალა.',
      );
    },
    [jobId, showToast],
  );

  const handleApplyBrandKit = useCallback(
    async (kit: ChannelBrandKit) => {
      if (isValidTargetLanguage(kit.targetLang)) {
        setTargetLang(kit.targetLang);
      }
      if (Array.isArray(kit.speakerChannels) && kit.speakerChannels.length > 0) {
        setSpeakerChannels(kit.speakerChannels.slice(0, MAX_SPEAKER_CHANNELS));
      }
      setSettings((prev) => ({
        ...prev,
        mixMode: kit.mixMode,
        musicVolume: kit.musicVolume,
        vocalSuppression: kit.vocalSuppression,
        masteringPreset: kit.masteringPreset,
        maxAtempo: kit.maxAtempo,
        minGap: kit.minGap,
        embedSubtitles: kit.embedSubtitles,
        watermarkPosition: kit.watermarkPosition,
        watermarkOpacity: kit.watermarkOpacity,
        watermarkScale: kit.watermarkScale,
      }));
      if (kit.logoDataUrl && jobId) {
        const logoFile = dataUrlToFile(kit.logoDataUrl, kit.logoName || `${kit.name}.png`);
        await handleUploadBrandingAsset('watermark', logoFile);
      }
      showToast(`ბრენდ-შაბლონი „${kit.name}“ გამოყენებულია.`);
    },
    [jobId, handleUploadBrandingAsset, showToast],
  );

  // Poll active job status every 1.2s while queued / processing / rendering
  useEffect(() => {
    if (!jobId) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      try {
        const data = await safeFetchJson<JobStatusResponse>(`/api/status/${jobId}`);
        if (cancelled) return;

        setJob(data);

        if (
          data.segments.length > 0 &&
          syncedJobIdRef.current !== data.jobId &&
          (data.status === 'ready_for_render' || data.status === 'completed')
        ) {
          syncedJobIdRef.current = data.jobId;
          setSegments(data.segments);
          setOpenSections((prev) => ({ ...prev, editor: true, tts: true }));

          // Auto-populate up to 6 character channels with detected voiceProfile specs
          const channelProfileMap = new Map<string, Segment>();
          for (const seg of data.segments) {
            if (seg.channelId && !channelProfileMap.has(seg.channelId)) {
              channelProfileMap.set(seg.channelId, seg);
            }
          }
          if (channelProfileMap.size > 0) {
            setSpeakerChannels((prev) => {
              const byId = new Map(prev.map((c) => [c.id, { ...c }]));
              for (const [chId, sampleSeg] of channelProfileMap.entries()) {
                const baseDef = DEFAULT_SPEAKER_CHANNELS.find((d) => d.id === chId);
                const spec = sampleSeg.voiceProfile
                  ? getVoiceProfileSpec(sampleSeg.voiceProfile)
                  : null;
                const existing = byId.get(chId);
                if (!existing && baseDef) {
                  byId.set(chId, {
                    ...baseDef,
                    name: sampleSeg.speaker || spec?.label || baseDef.name,
                    voiceProfile: spec?.id || baseDef.voiceProfile,
                    voice: getVoiceForProfileAndLanguage(
                      spec?.id || baseDef.voiceProfile,
                      targetLang,
                    ),
                    rate: spec?.defaultRate ?? baseDef.rate,
                    pitch: spec?.defaultPitch ?? baseDef.pitch,
                  });
                } else if (existing && spec && existing.voiceProfile !== spec.id) {
                  byId.set(chId, {
                    ...existing,
                    name: sampleSeg.speaker || spec.label,
                    voiceProfile: spec.id,
                    voice: getVoiceForProfileAndLanguage(spec.id, targetLang),
                    rate: spec.defaultRate,
                    pitch: spec.defaultPitch,
                  });
                }
              }
              return Array.from(byId.values())
                .sort((a, b) => a.id.localeCompare(b.id))
                .slice(0, MAX_SPEAKER_CHANNELS);
            });
          }

          if (
            autoRenderAfterPrepare &&
            data.status === 'ready_for_render' &&
            data.segments.length > 0 &&
            autoRenderTriggeredRef.current !== data.jobId
          ) {
            autoRenderTriggeredRef.current = data.jobId;
            void triggerRender(data.jobId, data.segments, settings, speakerChannels);
          }
        } else if (
          data.segments.length === 0 &&
          data.hasSource &&
          syncedJobIdRef.current !== data.jobId &&
          data.status === 'ready_for_render'
        ) {
          syncedJobIdRef.current = data.jobId;
          setOpenSections((prev) => ({ ...prev, editor: false, tts: true }));
        }

        if (
          data.status === 'completed' &&
          data.renderCompletedAt &&
          completedOpenedRef.current !== data.renderCompletedAt
        ) {
          completedOpenedRef.current = data.renderCompletedAt;
          setOpenSections((prev) => ({ ...prev, result: true }));
          if (Array.isArray(data.segments) && data.segments.length > 0) {
            setSegments(data.segments);
          }

          if (speakerChannels.some((c) => c.ttsEngine === 'elevenlabs') && elevenLabs.connected) {
            void elevenLabs.connect();
          }

          if (userProfile && usageRecordedRef.current !== data.renderCompletedAt) {
            usageRecordedRef.current = data.renderCompletedAt;
            void recordUserRenderUsage(userProfile, data.duration)
              .then((updated) => {
                setUserProfile((prev) => (prev ? { ...prev, ...updated } : prev));
              })
              .catch(() => {});
          }
        }

        if (
          data.status === 'queued' ||
          data.status === 'processing' ||
          data.status === 'rendering'
        ) {
          timer = setTimeout(poll, 1200);
        }
      } catch (err) {
        if (cancelled) return;
        if (isHttpStatus(err, 404)) {
          setJobId(null);
          setJob(null);
          setSubmitError(
            uiLang === 'en'
              ? 'The active job session expired or the server restarted. Please prepare the video again.'
              : uiLang === 'ru'
                ? 'Сессия задачи истекла или сервер перезапустился. Подготовьте видео заново.'
                : 'მიმდინარე დავალების სესია ამოიწურა ან სერვერი გადაიტვირთა. გთხოვთ თავიდან მოამზადოთ ვიდეო.',
          );
          return;
        }
        if (isSessionCheckError(err)) {
          timer = setTimeout(poll, 4500);
          return;
        }
        timer = setTimeout(poll, 2500);
      }
    };

    void poll();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [jobId, job?.status, autoRenderAfterPrepare, settings, speakerChannels, triggerRender, userProfile]);

  const handleSubmitPrepare = async (payload: {
    mode: PrepareMode;
    url: string;
    videoFile: File | null;
    cookiesFile: File | null;
    segmentsJson: string;
    sourceLang: string;
    targetLang: TargetLanguageCode;
    model: string;
    compressBeforeUpload?: boolean;
  }) => {
    lastPreparePayloadRef.current = payload;
    setIsSubmitting(true);
    setSubmitError(null);
    syncedJobIdRef.current = null;
    autoRenderTriggeredRef.current = null;

    if (videoUploadAbortRef.current) {
      videoUploadAbortRef.current.abort();
    }
    const abortController = new AbortController();
    videoUploadAbortRef.current = abortController;

    if (payload.url) {
      setActiveSourceUrl(payload.url);
    }
    if (payload.videoFile) {
      setActiveProjectTitle(payload.videoFile.name.replace(/\.[^.]+$/, ''));
    }

    try {
      let videoUploadId: string | null = null;

      if (payload.videoFile) {
        let fileToUpload: File = payload.videoFile;

        if (payload.compressBeforeUpload) {
          setVideoUploadState({
            phase: 'compressing',
            percent: 0,
            loadedBytes: 0,
            totalBytes: payload.videoFile.size,
          });

          const compressed = await compressVideoInBrowser(payload.videoFile, {
            signal: abortController.signal,
            onProgress: (percent) => {
              setVideoUploadState({
                phase: 'compressing',
                percent,
                loadedBytes: 0,
                totalBytes: payload.videoFile!.size,
              });
            },
          });

          if (compressed.usedFallbackOriginal) {
            showToast(t.source.compressFallbackNote);
          } else {
            const origMb = (compressed.originalBytes / (1024 * 1024)).toFixed(1);
            const nextMb = (compressed.compressedBytes / (1024 * 1024)).toFixed(1);
            showToast(`${t.source.compressSavedNote}: ${origMb} → ${nextMb} MB`);
            fileToUpload = compressed.file;
          }
        }

        setVideoUploadState({
          phase: 'uploading',
          percent: 0,
          loadedBytes: 0,
          totalBytes: fileToUpload.size,
        });

        const uploaded = await uploadFileChunked(fileToUpload, {
          filename: fileToUpload.name,
          mimeType: fileToUpload.type || 'video/mp4',
          kind: 'video',
          signal: abortController.signal,
          onProgress: (info) => {
            setVideoUploadState({
              phase: info.phase,
              percent: info.percent,
              loadedBytes: info.loadedBytes,
              totalBytes: info.totalBytes,
              chunkIndex: info.chunkIndex,
              totalChunks: info.totalChunks,
            });
          },
        });
        videoUploadId = uploaded.uploadId;
      }

      const formData = new FormData();
      formData.append('mode', payload.mode);
      if (payload.url) formData.append('url', payload.url);
      if (videoUploadId) formData.append('videoUploadId', videoUploadId);
      if (payload.cookiesFile) formData.append('cookies', payload.cookiesFile);
      if (payload.segmentsJson) formData.append('segmentsJson', payload.segmentsJson);
      formData.append('sourceLang', payload.sourceLang);
      formData.append('targetLang', payload.targetLang);
      formData.append('model', payload.model);

      const data = await safeFetchJson<{ jobId?: string }>('/api/prepare', {
        method: 'POST',
        body: formData,
        signal: abortController.signal,
      });

      if (!data.jobId) {
        throw new Error('ვიდეოს მომზადება ვერ მოხერხდა (არასრული პასუხი სერვერიდან).');
      }

      lastPreparePayloadRef.current = null;
      setHasPendingPrepareRetry(false);
      setVideoUploadState(IDLE_UPLOAD_STATE);
      setSegments([]);
      setJob(null);
      setJobId(data.jobId);
      if (payload.mode === 'personal_voice') {
        setSettings((prev) => ({
          ...prev,
          voiceSourceMode: 'personal_track',
          mixMode: 'duck_original',
        }));
      } else {
        setSettings((prev) =>
          prev.voiceSourceMode === 'personal_track'
            ? { ...prev, voiceSourceMode: 'segments' }
            : prev,
        );
      }
    } catch (err) {
      const isAbort =
        err instanceof DOMException
          ? err.name === 'AbortError'
          : err instanceof Error && err.name === 'AbortError';
      if (isAbort) {
        setHasPendingPrepareRetry(false);
        setVideoUploadState((prev) => ({
          ...prev,
          phase: 'canceled',
          error: null,
        }));
        return;
      }

      const msg = err instanceof Error ? err.message : 'სერვერთან დაკავშირების შეცდომა.';
      if (isSessionCheckError(err)) {
        setHasPendingPrepareRetry(true);
      } else {
        setHasPendingPrepareRetry(false);
      }
      if (payload.videoFile) {
        setVideoUploadState((prev) => ({
          ...prev,
          phase: 'error',
          error: msg,
        }));
      }
      setSubmitError(msg);
    } finally {
      if (videoUploadAbortRef.current === abortController) {
        videoUploadAbortRef.current = null;
      }
      setIsSubmitting(false);
    }
  };

  const handleCancelVideoUpload = () => {
    if (videoUploadAbortRef.current) {
      videoUploadAbortRef.current.abort();
      videoUploadAbortRef.current = null;
    }
    setIsSubmitting(false);
    setVideoUploadState((prev) => ({
      ...prev,
      phase: 'canceled',
      error: null,
    }));
  };

  const handleRetryVideoUpload = (forceOriginal?: boolean) => {
    const pending = lastPreparePayloadRef.current;
    if (!pending) return;
    void handleSubmitPrepare({
      ...pending,
      compressBeforeUpload: forceOriginal ? false : pending.compressBeforeUpload,
    });
  };

  const handleVerifyAndRetrySession = async () => {
    setVerifyingSession(true);
    try {
      const ok = await verifyPreviewSession();
      if (!ok) {
        showToast(t.sessionBanner.stillBlockedToast);
        return;
      }

      setSubmitError(null);
      void refreshHealth();

      const pendingPayload = lastPreparePayloadRef.current;
      if (pendingPayload && hasPendingPrepareRetry) {
        showToast(t.sessionBanner.restoredRetryingToast);
        setHasPendingPrepareRetry(false);
        void handleSubmitPrepare(pendingPayload);
      } else {
        showToast(t.sessionBanner.restoredToast);
      }
    } finally {
      setVerifyingSession(false);
    }
  };

  const handleUploadBgAudio = async (file: File) => {
    if (!jobId) return;
    lastBgFileRef.current = file;
    setSubmitError(null);

    if (bgUploadAbortRef.current) {
      bgUploadAbortRef.current.abort();
    }
    const abortController = new AbortController();
    bgUploadAbortRef.current = abortController;

    setBgUploadState({
      phase: 'uploading',
      percent: 0,
      loadedBytes: 0,
      totalBytes: file.size,
    });

    try {
      const uploaded = await uploadFileChunked(file, {
        filename: file.name,
        mimeType: file.type || 'audio/mpeg',
        kind: 'bg_audio',
        signal: abortController.signal,
        onProgress: (info) => {
          setBgUploadState({
            phase: info.phase,
            percent: info.percent,
            loadedBytes: info.loadedBytes,
            totalBytes: info.totalBytes,
            chunkIndex: info.chunkIndex,
            totalChunks: info.totalChunks,
          });
        },
      });

      const data = await safeFetchJson<{ customBgName?: string }>(`/api/upload-bg/${jobId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bgUploadId: uploaded.uploadId }),
        signal: abortController.signal,
      });

      setBgUploadState(IDLE_UPLOAD_STATE);
      lastBgFileRef.current = null;
      setJob((prev) =>
        prev
          ? {
              ...prev,
              hasCustomBg: true,
              customBgName: data.customBgName || file.name,
            }
          : prev,
      );
    } catch (err) {
      const isAbort =
        err instanceof DOMException
          ? err.name === 'AbortError'
          : err instanceof Error && err.name === 'AbortError';
      if (isAbort) {
        setBgUploadState((prev) => ({
          ...prev,
          phase: 'canceled',
          error: null,
        }));
        return;
      }
      const msg = err instanceof Error ? err.message : 'ინსტრუმენტალის ატვირთვის შეცდომა.';
      setBgUploadState((prev) => ({
        ...prev,
        phase: 'error',
        error: msg,
      }));
      setSubmitError(msg);
    } finally {
      if (bgUploadAbortRef.current === abortController) {
        bgUploadAbortRef.current = null;
      }
    }
  };

  const handleCancelBgUpload = () => {
    if (bgUploadAbortRef.current) {
      bgUploadAbortRef.current.abort();
      bgUploadAbortRef.current = null;
    }
    setBgUploadState((prev) => ({
      ...prev,
      phase: 'canceled',
      error: null,
    }));
  };

  const handleRetryBgUpload = () => {
    const file = lastBgFileRef.current;
    if (!file) return;
    void handleUploadBgAudio(file);
  };

  const handleUploadPersonalVoice = async (fileOrBlob: File | Blob, name?: string) => {
    if (!jobId) {
      showToast('ჯერ ჩატვირთეთ ვიდეო ნაბიჯ 01-ში.');
      return;
    }
    const ext =
      fileOrBlob.type.includes('mp4') || fileOrBlob.type.includes('m4a')
        ? '.m4a'
        : fileOrBlob.type.includes('mpeg') || fileOrBlob.type.includes('mp3')
          ? '.mp3'
          : fileOrBlob.type.includes('wav')
            ? '.wav'
            : fileOrBlob.type.includes('ogg')
              ? '.ogg'
              : '.webm';
    const fileName = name || (fileOrBlob instanceof File ? fileOrBlob.name : `personal_voice${ext}`);
    const fd = new FormData();
    fd.append('audio', fileOrBlob, fileName);

    const data = await safeFetchJson<{
      ok: boolean;
      personalVoiceName: string;
      personalVoiceDuration: number;
    }>(`/api/jobs/${encodeURIComponent(jobId)}/personal-voice`, {
      method: 'POST',
      body: fd,
    });

    setJob((prev) =>
      prev
        ? {
            ...prev,
            hasPersonalVoice: true,
            personalVoiceName: data.personalVoiceName,
            personalVoiceDuration: data.personalVoiceDuration,
          }
        : prev,
    );
    setSettings((prev) => ({ ...prev, voiceSourceMode: 'personal_track' }));
    showToast(`პირადი ხმის ბილიკი მიბმულია (${data.personalVoiceDuration.toFixed(1)} წმ).`);
  };

  const handleDeletePersonalVoice = async () => {
    if (!jobId) return;
    await safeFetchJson<{ ok: boolean }>(`/api/jobs/${encodeURIComponent(jobId)}/personal-voice`, {
      method: 'DELETE',
    });
    setJob((prev) =>
      prev
        ? {
            ...prev,
            hasPersonalVoice: false,
            personalVoiceName: undefined,
            personalVoiceDuration: undefined,
          }
        : prev,
    );
    showToast('პირადი ხმის ბილიკი წაიშალა.');
  };

  const handleUploadSegmentRecording = async (
    segmentId: number,
    fileOrBlob: File | Blob,
    name?: string,
  ) => {
    if (!jobId) {
      showToast('ჯერ ჩატვირთეთ ვიდეო ნაბიჯ 01-ში.');
      return;
    }
    const ext =
      fileOrBlob.type.includes('mp4') || fileOrBlob.type.includes('m4a')
        ? '.m4a'
        : fileOrBlob.type.includes('mpeg') || fileOrBlob.type.includes('mp3')
          ? '.mp3'
          : fileOrBlob.type.includes('wav')
            ? '.wav'
            : fileOrBlob.type.includes('ogg')
              ? '.ogg'
              : '.webm';
    const fileName = name || `segment_${segmentId}${ext}`;
    const fd = new FormData();
    fd.append('audio', fileOrBlob, fileName);

    const data = await safeFetchJson<{
      ok: boolean;
      segmentId: number;
      recording: {
        durationSec: number;
        name: string;
        uploadedAtMs: number;
      };
    }>(`/api/jobs/${encodeURIComponent(jobId)}/segment-audio/${segmentId}`, {
      method: 'POST',
      body: fd,
    });

    const rec = data.recording;
    setJob((prev) =>
      prev
        ? {
            ...prev,
            segmentRecordings: {
              ...(prev.segmentRecordings || {}),
              [data.segmentId]: {
                durationSec: rec.durationSec,
                name: rec.name,
                uploadedAtMs: rec.uploadedAtMs,
              },
            },
          }
        : prev,
    );
    showToast(`ფრაზა #${segmentId} ჩაიწერა პირადი ხმით (${rec.durationSec.toFixed(1)} წმ).`);
  };

  const handleDeleteSegmentRecording = async (segmentId: number) => {
    if (!jobId) return;
    await safeFetchJson<{ ok: boolean }>(
      `/api/jobs/${encodeURIComponent(jobId)}/segment-audio/${segmentId}`,
      { method: 'DELETE' },
    );
    setJob((prev) => {
      if (!prev) return prev;
      const nextRecs = { ...(prev.segmentRecordings || {}) };
      delete nextRecs[segmentId];
      return { ...prev, segmentRecordings: nextRecs };
    });
    showToast(`ფრაზა #${segmentId} დაბრუნდა TTS გახმოვანებაზე.`);
  };

  // Save Current Studio or Audio Studio Project (Cloud OR Local based on storageMode)
  const handleSaveCurrentProject = async () => {
    if (storageMode === 'session') {
      showToast('სესიურ რეჟიმში პროექტები არ ინახება. გადართეთ ღრუბელზე ან ლოკალურზე.');
      return;
    }

    const isAudioStudio = activeView === 'audio_studio';
    const targetSegments = isAudioStudio ? audioDraft?.segments || [] : segments;
    const targetChannels = isAudioStudio
      ? audioDraft?.speakerChannels || DEFAULT_SPEAKER_CHANNELS.slice(0, 4)
      : speakerChannels;

    if (targetSegments.length === 0) return;

    setSavingProject(true);
    const projId = (!isAudioStudio && activeProjectId) || generateSafeId('proj');
    const title = isAudioStudio
      ? (audioDraft?.title || '').trim() || `JSON აუდიო #${new Date().toLocaleDateString('ka-GE')}`
      : activeProjectTitle ||
        job?.sourceName?.replace(/^https?:\/\//, '').slice(0, 60) ||
        `დუბლირება #${new Date().toLocaleDateString('ka-GE')}`;
    const sourceUrl = isAudioStudio ? '' : activeSourceUrl;
    const sourceName = isAudioStudio ? 'JSON → აუდიო' : job?.sourceName || title;
    const duration = isAudioStudio ? audioDraft?.duration || 0 : job?.duration || 0;
    const status: 'draft' | 'ready' | 'completed' = isAudioStudio
      ? audioDraft?.completed
        ? 'completed'
        : 'ready'
      : job?.status === 'completed'
        ? 'completed'
        : job?.hasSource
          ? 'ready'
          : 'draft';

    try {
      if (storageMode === 'cloud' && userProfile) {
        const saved = await saveCloudProject(userProfile.uid, {
          id: projId,
          title,
          sourceUrl,
          sourceName,
          duration,
          status,
          segments: targetSegments,
          speakerChannels: targetChannels,
          mixMode: settings.mixMode,
          musicVolume: settings.musicVolume,
          vocalSuppression: settings.vocalSuppression,
          maxAtempo: settings.maxAtempo,
          embedSubtitles: settings.embedSubtitles,
          segmentCount: targetSegments.length,
        });
        if (!isAudioStudio) setActiveProjectId(saved.id);
        setCloudProjects((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
        showToast('პროექტი შენახულია ღრუბელში (Firestore).');
      } else {
        const now = Date.now();
        const record: SavedProjectRecord = {
          id: projId,
          ownerId: 'local',
          title,
          sourceUrl,
          sourceName,
          duration,
          status,
          segments: targetSegments,
          speakerChannels: targetChannels,
          mixMode: settings.mixMode,
          musicVolume: settings.musicVolume,
          vocalSuppression: settings.vocalSuppression,
          maxAtempo: settings.maxAtempo,
          embedSubtitles: settings.embedSubtitles,
          segmentCount: targetSegments.length,
          storageOrigin: 'local',
          createdAtMs: now,
          updatedAtMs: now,
        };
        const nextLocal = saveLocalProject(record);
        if (!isAudioStudio) setActiveProjectId(record.id);
        setLocalProjects(nextLocal);
        showToast('პროექტი შენახულია ლოკალურად ბრაუზერში.');
      }
    } catch (err) {
      setSubmitError(formatUserFacingError(err, uiLang));
    } finally {
      setSavingProject(false);
    }
  };

  const handleOpenSavedProject = (project: SavedProjectRecord) => {
    const serializedJson = JSON.stringify(
      {
        title: project.title,
        duration: project.duration,
        segments: project.segments,
      },
      null,
      2,
    );

    // If saved from Audio Studio (no video source), open directly in JSON Audio Studio
    if (!project.sourceUrl && project.sourceName === 'JSON → აუდიო') {
      setAudioExternalPrefill({
        key: Date.now(),
        json: serializedJson,
      });
      setActiveView('audio_studio');
      showToast(`აუდიო პროექტი „${project.title}“ ჩაიტვირთა აუდიო სტუდიაში.`);
      return;
    }

    setActiveProjectId(project.id);
    setActiveProjectTitle(project.title);
    setActiveSourceUrl(project.sourceUrl);
    setSegments(project.segments);
    setSpeakerChannels(
      project.speakerChannels.length > 0
        ? project.speakerChannels.slice(0, MAX_SPEAKER_CHANNELS)
        : DEFAULT_SPEAKER_CHANNELS.slice(0, 2),
    );
    const ch1 = project.speakerChannels[0];
    setSettings((prev) => ({
      ...prev,
      ttsEngine: ch1?.ttsEngine || prev.ttsEngine,
      voice: ch1?.voice || prev.voice,
      rate: ch1?.rate ?? prev.rate,
      pitch: ch1?.pitch ?? prev.pitch,
      mixMode: project.mixMode,
      musicVolume: project.musicVolume,
      vocalSuppression: project.vocalSuppression,
      maxAtempo: Math.max(1.0, Math.min(1.8, project.maxAtempo || 1.45)),
      strictSync: true,
      embedSubtitles: project.embedSubtitles,
    }));
    setExternalPrefill({
      key: Date.now(),
      url: project.sourceUrl || '',
      json: serializedJson,
    });
    setOpenSections((prev) => ({ ...prev, source: true }));
    setActiveView('studio');
    showToast(`პროექტი „${project.title}“ ჩაიტვირთა ვიდეო სტუდიაში.`);
  };

  const handleOpenAudioStudioFromSource = (currentJson: string) => {
    if (currentJson.trim()) {
      setAudioExternalPrefill({
        key: Date.now(),
        json: currentJson,
      });
    }
    setActiveView('audio_studio');
  };

  const handleDeleteSavedProject = async (project: SavedProjectRecord) => {
    if (project.storageOrigin === 'cloud' && userProfile) {
      await deleteCloudProject(userProfile.uid, project.id);
      setCloudProjects((prev) => prev.filter((p) => p.id !== project.id));
    } else {
      setLocalProjects(deleteLocalProject(project.id));
    }
    if (activeProjectId === project.id) setActiveProjectId(null);
    showToast('პროექტი წაიშალა.');
  };

  const handleSaveChannel = async (payload: {
    title: string;
    url: string;
    platform: 'youtube' | 'tiktok' | 'instagram' | 'other';
    videoCount: number;
  }) => {
    if (storageMode === 'cloud' && userProfile) {
      const saved = await saveCloudChannel(userProfile.uid, payload);
      setCloudChannels((prev) => [saved, ...prev.filter((c) => c.id !== saved.id)]);
      showToast('არხი შენახულია ღრუბელში.');
    } else if (storageMode === 'local') {
      const now = Date.now();
      const rec: SavedChannelRecord = {
        id: generateSafeId('ch'),
        ownerId: 'local',
        ...payload,
        storageOrigin: 'local',
        createdAtMs: now,
        updatedAtMs: now,
      };
      setLocalChannels(saveLocalChannel(rec));
      showToast('არხი შენახულია ლოკალურად.');
    }
  };

  const handleDeleteChannel = async (channelId: string) => {
    const cloudMatch = cloudChannels.find((c) => c.id === channelId);
    if (cloudMatch && userProfile) {
      await deleteCloudChannel(userProfile.uid, channelId);
      setCloudChannels((prev) => prev.filter((c) => c.id !== channelId));
    } else {
      setLocalChannels(deleteLocalChannel(channelId));
    }
    showToast('არხი წაიშალა.');
  };

  const handleOpenVideoFromChannel = (videoUrl: string, videoTitle: string) => {
    setActiveSourceUrl(videoUrl);
    setActiveProjectTitle(videoTitle);
    setActiveProjectId(null);
    setExternalPrefill({
      key: Date.now(),
      url: videoUrl,
    });
    setOpenSections((prev) => ({ ...prev, source: true }));
    setActiveView('studio');
    showToast(`ვიდეო „${videoTitle.slice(0, 42)}“ გაიხსნა სტუდიაში.`);
  };

  const handleSubmitPlanRequest = async (requestedPlan: 'pro' | 'agency', note: string) => {
    if (!userProfile) return;
    const created = await createPlanUpgradeRequest(userProfile, requestedPlan, note);
    setPlanRequests((prev) => [created, ...prev]);
  };

  const handleAdminUpdateUser = async (
    targetUid: string,
    patch: {
      role?: UserRole;
      plan?: UserPlan;
      monthlyRendersCount?: number;
      monthlyMinutesUsed?: number;
    },
  ) => {
    const targetRecord = adminUsers.find((u) => u.uid === targetUid);
    await adminUpdateUserAccount(targetUid, {
      ...patch,
      email: targetRecord?.email,
    });
    setAdminUsers((prev) => prev.map((u) => (u.uid === targetUid ? { ...u, ...patch } : u)));
    if (userProfile && targetUid === userProfile.uid) {
      setUserProfile((prev) => (prev ? { ...prev, ...patch } : prev));
    }
  };

  const handleAdminResolveRequest = async (
    req: PlanUpgradeRequestRecord,
    decision: 'approved' | 'rejected',
  ) => {
    await adminResolvePlanRequest(req, decision);
    setPlanRequests((prev) =>
      prev.map((r) => (r.id === req.id ? { ...r, status: decision } : r)),
    );
    if (decision === 'approved') {
      setAdminUsers((prev) =>
        prev.map((u) => (u.uid === req.userId ? { ...u, plan: req.requestedPlan } : u)),
      );
      if (userProfile && req.userId === userProfile.uid) {
        setUserProfile((prev) => (prev ? { ...prev, plan: req.requestedPlan } : prev));
      }
    }
  };

  const handleAdminSaveConfig = async (cfg: Omit<PlatformConfigRecord, 'updatedAtMs'>) => {
    const updated = await adminSavePlatformConfig(cfg);
    setPlatformConfig(updated);
  };

  // Combine cloud + local projects/channels cleanly
  const allProjects = [
    ...cloudProjects,
    ...localProjects.filter((lp) => !cloudProjects.some((cp) => cp.id === lp.id)),
  ].sort((a, b) => b.updatedAtMs - a.updatedAtMs);

  const allChannels = [
    ...cloudChannels,
    ...localChannels.filter((lc) => !cloudChannels.some((cc) => cc.url === lc.url)),
  ].sort((a, b) => b.updatedAtMs - a.updatedAtMs);

  const pendingRequestCount = planRequests.filter((r) => r.status === 'pending').length;

  const showEditorAndMix = Boolean(
    job &&
      job.hasSource &&
      (job.status === 'ready_for_render' ||
        job.status === 'rendering' ||
        job.status === 'completed' ||
        (job.status === 'error' && segments.length > 0)),
  );

  const showResult = Boolean(job && job.status === 'completed' && job.hasMp4);

  const availableSectionKeys: Array<keyof typeof openSections> = [
    'source',
    ...(showEditorAndMix ? (['editor', 'tts'] as const) : []),
    ...(showResult ? (['result'] as const) : []),
  ];
  const allExpanded = availableSectionKeys.every((k) => openSections[k]);

  const handleToggleAll = () => {
    const nextVal = !allExpanded;
    setOpenSections({
      source: nextVal,
      editor: nextVal,
      tts: nextVal,
      result: nextVal,
    });
  };

  const activeVideoProgress: ActiveProgressInfo | null =
    job && (job.status === 'queued' || job.status === 'processing' || job.status === 'rendering')
      ? { studio: 'studio', status: job.status, progress: job.progress }
      : null;
  const activeProgress: ActiveProgressInfo | null = activeVideoProgress || audioProgress;

  const sectionTabs: Array<{
    key: keyof typeof openSections;
    step: string;
    label: string;
    enabled: boolean;
    done: boolean;
  }> = [
    { key: 'source', step: '01', label: t.studioTabs.source, enabled: true, done: showEditorAndMix },
    {
      key: 'editor',
      step: '02',
      label: segments.length > 0 ? `${t.studioTabs.editor} (${segments.length})` : t.studioTabs.editor,
      enabled: showEditorAndMix,
      done: showResult,
    },
    {
      key: 'tts',
      step: '03',
      label: `${t.studioTabs.mixer} (${speakerChannels.length})`,
      enabled: showEditorAndMix,
      done: showResult,
    },
    { key: 'result', step: '04', label: t.studioTabs.export, enabled: showResult, done: showResult },
  ];

  if (activeShareToken) {
    return (
      <SharedReviewView
        token={activeShareToken}
        onExit={() => {
          setActiveShareToken(null);
          try {
            const url = new URL(window.location.href);
            url.searchParams.delete('share');
            url.searchParams.delete('review');
            window.history.replaceState({}, '', url.toString());
          } catch {
            // ignore
          }
        }}
      />
    );
  }

  return (
    <GlobalAudioPlayerProvider onNotify={showToast}>
      <div className="flex min-h-screen bg-[#f6f7fa] dark:bg-[#090b10] text-slate-900 dark:text-slate-100 transition-colors">
        {/* Collapsible Monochrome Sidebar Navigation */}
        <SidebarNav
          activeView={activeView}
          onSelectView={setActiveView}
          collapsed={sidebarCollapsed}
          onToggleCollapsed={() => setSidebarCollapsed((c) => !c)}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          uiLang={uiLang}
          onChangeUiLang={setUiLang}
          userProfile={userProfile}
          platformConfig={platformConfig}
          isAuthenticated={isAuthenticated}
          authEmail={userProfile?.email || firebaseUser?.email || ''}
          authBusy={authBusy}
          authReady={authReady}
          isAdmin={isAdmin}
          storageMode={storageMode}
          onChangeStorageMode={(m) => void handleChangeStorageMode(m)}
          projectCount={allProjects.length}
          savedChannelCount={allChannels.length}
          customVoiceCount={customVoices.length}
          pendingRequestCount={isAdmin ? pendingRequestCount : 0}
          onSignIn={handleSignIn}
          onSwitchAccount={handleSwitchAccount}
          onSignOut={handleSignOut}
        />

      {/* Right Main Viewport — overflow-x-clip keeps sticky Header pinned permanently on scroll */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip">
        <Header
          health={health}
          activeView={activeView}
          onSelectView={setActiveView}
          storageMode={storageMode}
          onChangeStorageMode={(m) => void handleChangeStorageMode(m)}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          uiLang={uiLang}
          onChangeUiLang={setUiLang}
          targetLang={targetLang}
          onChangeTargetLang={handleChangeTargetLang}
          canSaveProject={
            activeView === 'audio_studio'
              ? Boolean(audioDraft && audioDraft.segments.length > 0)
              : segments.length > 0
          }
          savingProject={savingProject}
          onSaveProject={handleSaveCurrentProject}
          onStartNewProject={handleStartNewProject}
          activeProgress={activeProgress}
          autoSaveLabel={autoSaveLabel}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          userProfile={userProfile}
          isAuthenticated={isAuthenticated}
          authEmail={userProfile?.email || firebaseUser?.email || ''}
          authBusy={authBusy}
          isAdmin={isAdmin}
          onSignIn={handleSignIn}
          onSwitchAccount={handleSwitchAccount}
          onSignOut={handleSignOut}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        {/* Global Auth Feedback / Preview Recovery Banner (visible across all views) */}
        {authAlert && (
          <div
            role="alert"
            className="border-b border-amber-500/35 bg-amber-500/12 dark:bg-amber-500/10 px-4 py-3 text-xs text-amber-950 dark:text-amber-100 sm:px-8"
          >
            <div className="mx-auto flex max-w-[1380px] flex-wrap items-start sm:items-center justify-between gap-2.5">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <div className="min-w-0 space-y-1">
                  <p className="break-words leading-relaxed">{authAlert.message}</p>
                  {authAlert.code && (
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-amber-900/80 dark:text-amber-200/80">
                      <span className="rounded border border-amber-600/30 dark:border-amber-400/30 bg-white/70 dark:bg-[#0b0e15]/60 px-1.5 py-0.5 break-all">
                        {authAlert.code}
                      </span>
                      {authAlert.originHost && authAlert.showOriginCopy && (
                        <span className="break-all opacity-90">{authAlert.originHost}</span>
                      )}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 max-w-full">
                <button
                  type="button"
                  disabled={Boolean(authBusy)}
                  onClick={() => void handleSwitchAccount()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-600/35 dark:border-amber-400/35 bg-white/80 dark:bg-white/[0.06] px-2.5 py-1.5 text-[11px] font-semibold text-amber-950 dark:text-amber-100 hover:bg-amber-500/20 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.header.retrySignIn}</span>
                </button>
                {authAlert.showRedirectFallback && (
                  <button
                    type="button"
                    disabled={Boolean(authBusy)}
                    onClick={() => void handleRedirectSignIn()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-600/35 dark:border-amber-400/35 bg-white/80 dark:bg-white/[0.06] px-2.5 py-1.5 text-[11px] font-semibold text-amber-950 dark:text-amber-100 hover:bg-amber-500/20 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <LogIn className="h-3.5 w-3.5 shrink-0" />
                    <span>{t.header.redirectSignIn}</span>
                  </button>
                )}
                {authAlert.showOpenNewTab && (
                  <a
                    href={buildStandaloneAuthUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-b from-[#e4be6a] to-[#c79739] px-2.5 py-1.5 text-[11px] font-semibold text-[#0b0e15] hover:brightness-105 transition-all"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    <span>{t.header.openInNewTab}</span>
                  </a>
                )}
                {authAlert.showOriginCopy && authAlert.originHost && (
                  <button
                    type="button"
                    onClick={() => void handleCopyAuthDomain(authAlert.originHost)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-600/30 dark:border-amber-400/30 bg-white/70 dark:bg-white/[0.05] px-2.5 py-1.5 text-[11px] font-medium text-amber-950 dark:text-amber-100 hover:bg-amber-500/18 transition-colors cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5 shrink-0" />
                    <span>{t.header.copyDomain}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    void handleChangeStorageMode('local');
                    setAuthAlert(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-900/12 dark:border-white/12 bg-white/60 dark:bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  <HardDrive className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.header.continueLocal}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAuthAlert(null)}
                  aria-label={t.common.clear}
                  className="rounded-lg p-1 text-amber-800/70 dark:text-amber-200/70 hover:text-amber-950 dark:hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Standalone-Tab Guided Google Sign-In Modal (?auth=signin handoff from preview iframe) */}
        {showAuthModal && !isAuthenticated && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
            <div className="studio-panel w-full max-w-md space-y-4 rounded-2xl p-5 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                    {t.header.authModalTitle}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {t.header.authModalDesc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAuthModal(false)}
                  aria-label={t.common.clear}
                  className="rounded-lg p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={Boolean(authBusy)}
                  onClick={() => void handleSignIn()}
                  className="btn-vip-gold flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold cursor-pointer disabled:opacity-55"
                >
                  <LogIn className="h-4 w-4 shrink-0" />
                  <span>{authBusy === 'signing_in' ? t.header.signingIn : `Google · ${t.header.signIn} (Popup)`}</span>
                </button>

                <button
                  type="button"
                  disabled={Boolean(authBusy)}
                  onClick={() => void handleRedirectSignIn()}
                  className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 px-4 py-2 text-xs font-semibold text-[#7c5310] dark:text-[#f4d794] hover:bg-[#d4a853]/12 transition-colors cursor-pointer disabled:opacity-55"
                >
                  <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.header.redirectSignIn}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    void handleChangeStorageMode('local');
                    setShowAuthModal(false);
                  }}
                  className="flex min-h-[38px] w-full items-center justify-center gap-2 rounded-xl border border-slate-900/12 dark:border-white/10 bg-white dark:bg-zinc-900 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
                >
                  <HardDrive className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.header.continueLocal}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Admin-Managed Global Announcement Banner */}
        {platformConfig.announcementActive && platformConfig.announcement.trim() && (
          <div className="border-b border-[#b8862d]/40 dark:border-[#d4a853]/35 bg-[#d4a853]/12 dark:bg-[#d4a853]/12 px-4 py-2 text-xs text-[#7c5310] dark:text-[#f4d794] sm:px-8">
            <div className="mx-auto flex max-w-[1380px] items-center gap-2">
              <Megaphone className="h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0 break-words">{platformConfig.announcement}</span>
            </div>
          </div>
        )}

        {/* Toast Notification */}
        {toast && (
          <div className="fixed bottom-32 right-4 z-50 flex max-w-[calc(100vw-2rem)] sm:max-w-sm items-center gap-2.5 rounded-xl border border-[#b0822a]/40 dark:border-[#d4a853]/40 bg-white/95 dark:bg-[#0d121d]/95 px-4 py-3 text-xs text-slate-800 dark:text-slate-100 shadow-2xl backdrop-blur-md lg:bottom-20">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#9c6e18] dark:text-[#e8c474]" />
            <span className="min-w-0 flex-1 break-words">{toast}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <main className="mx-auto w-full max-w-[1520px] flex-1 space-y-5 px-4 pt-5 pb-36 sm:space-y-6 sm:px-6 sm:pt-6 lg:pb-24">
          {sessionBlocked && (
            <SessionRecoveryBanner
              uiLang={uiLang}
              verifying={verifyingSession}
              hasPendingRetry={hasPendingPrepareRetry}
              onVerifyAndRetry={handleVerifyAndRetrySession}
              onDismiss={() => setSessionBlocked(false)}
            />
          )}

          {activeView === 'studio' && (
            <>
              {/* Recoverable Local Draft Banner */}
              {recoverableDraft && segments.length === 0 && !job && (
                <div className="studio-panel flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 border-l-2 border-l-[#b45309] dark:border-l-[#e5a93b]">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      ნაპოვნია ავტო-შენახული დრაფტი: „{recoverableDraft.projectTitle}“
                    </p>
                    <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {recoverableDraft.segments.length} ფრაზა · {formatDraftAgeLabel(recoverableDraft.savedAtMs)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleRestoreLocalDraft}
                      className="btn-vip-gold rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      აღდგენა
                    </button>
                    <button
                      type="button"
                      onClick={handleDismissLocalDraft}
                      className="rounded-lg border border-slate-900/12 dark:border-white/10 px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                    >
                      წაშლა
                    </button>
                  </div>
                </div>
              )}

              {/* Studio Section Navigator & Accordion Bar */}
              <nav
                aria-label="სტუდიის სექციები"
                className="studio-panel flex flex-col gap-2.5 rounded-2xl p-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
                  {sectionTabs.map((tab) => {
                    const isOpen = openSections[tab.key];
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        disabled={!tab.enabled}
                        onClick={() => toggleSection(tab.key)}
                        className={`inline-flex min-w-0 max-w-full items-center justify-between sm:justify-start gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors ${
                          !tab.enabled
                            ? 'cursor-not-allowed border-slate-900/10 dark:border-white/[0.08] bg-slate-100/80 dark:bg-[#0d1118] text-slate-400 dark:text-slate-500'
                            : isOpen
                              ? 'cursor-pointer border-[#b45309]/40 dark:border-[#e5a93b]/45 bg-[#b45309]/10 dark:bg-[#e5a93b]/12 text-[#92400e] dark:text-[#f5c76b]'
                              : 'cursor-pointer border-slate-900/12 dark:border-white/[0.10] bg-white dark:bg-[#11151e] text-slate-800 dark:text-slate-200 hover:border-[#b45309]/35 dark:hover:border-[#e5a93b]/35 hover:text-slate-950 dark:hover:text-white'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          {tab.done ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <span
                              className={`inline-flex h-5 min-w-[22px] shrink-0 items-center justify-center rounded-md px-1 font-mono text-[10px] font-semibold ${
                                !tab.enabled
                                  ? 'bg-slate-200/80 dark:bg-white/[0.05] text-slate-500'
                                  : isOpen
                                    ? 'bg-[#b45309]/15 dark:bg-[#e5a93b]/20 text-[#92400e] dark:text-[#f5c76b]'
                                    : 'bg-slate-100 dark:bg-white/[0.07] text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {tab.step}
                            </span>
                          )}
                          <span className="truncate">{tab.label}</span>
                        </span>
                        {tab.enabled &&
                          (isOpen ? (
                            <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-80" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-80" />
                          ))}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={handleToggleAll}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-900/10 dark:border-white/[0.09] bg-white dark:bg-[#11151e] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-slate-900/25 dark:hover:border-white/20 hover:text-slate-950 dark:hover:text-white transition-colors shrink-0 cursor-pointer"
                >
                  {allExpanded ? (
                    <>
                      <ChevronsDownUp className="h-3.5 w-3.5" />
                      <span>{t.studioTabs.collapseAll}</span>
                    </>
                  ) : (
                    <>
                      <ChevronsUpDown className="h-3.5 w-3.5" />
                      <span>{t.studioTabs.expandAll}</span>
                    </>
                  )}
                </button>
              </nav>

              {/* Live Video Monitor & Pipeline Progress Tracker */}
              <LiveVideoDubbingMonitor
                job={job}
                localVideoUrl={localVideoUrl}
                localVideoName={localVideoName}
                videoUploadState={videoUploadState}
                isSubmitting={isSubmitting}
                segments={segments}
                speakerChannels={speakerChannels}
                uiLang={uiLang}
                onJumpToEditor={() =>
                  setOpenSections((prev) => ({ ...prev, editor: true }))
                }
                onJumpToExport={() =>
                  setOpenSections((prev) => ({ ...prev, result: true }))
                }
              />

              {/* Studio Command Strip */}
              <StudioToolsBar
                activeGlossaryCount={activeGlossaryCount}
                elevenLabsConnected={elevenLabs.connected}
                onOpenGlossary={() => setShowGlossary(true)}
                onOpenBrandKits={() => setShowBrandKits(true)}
                onOpenChapters={() => setShowChapters(true)}
                onOpenRecorder={() => {
                  setRecorderTargetSeg(null);
                  setRecorderFullTrackMode(Boolean(job?.hasSource));
                  setShowRecorder(true);
                }}
                onOpenCloneSfx={() => setShowCloneSfx(true)}
                onOpenCreatorSuite={openCreatorSuite}
                onOpenCommandPalette={() => setCommandPaletteOpen(true)}
              />

              {/* Interactive Visual Waveform Timeline synced with segments & Step 02 video */}
              {segments.length > 0 && (
                <WaveformTimeline
                  segments={segments}
                  speakerChannels={speakerChannels}
                  durationSec={job?.duration || 0}
                  currentTime={timelineCursorSec}
                  audioUrl={
                    job?.hasOriginalAudio
                      ? `/api/file/${job.jobId}/original_audio`
                      : job?.hasMp3
                        ? `/api/file/${job.jobId}/mp3`
                        : null
                  }
                  markers={timelineMarkers}
                  onSeek={(sec) => {
                    setTimelineCursorSec(sec);
                    setWaveformSeekTriggerSec(sec);
                  }}
                  onChangeSegments={updateSegmentsWithHistory}
                  onAddMarker={(sec) => {
                    setTimelineMarkers((prev) => [
                      ...prev,
                      { id: `mk_${Date.now()}`, timeSec: sec, label: 'მარკერი', kind: 'note' },
                    ]);
                    showToast('ტაიმლაინის მარკერი დაემატა.');
                  }}
                  onNotify={showToast}
                />
              )}

              {/* Step 01: Source & Translation */}
              <StepSourceCard
                health={health}
                job={job}
                isSubmitting={isSubmitting}
                isOpen={openSections.source}
                onToggleOpen={() => toggleSection('source')}
                autoRenderAfterPrepare={autoRenderAfterPrepare}
                onToggleAutoRender={setAutoRenderAfterPrepare}
                onSubmitPrepare={handleSubmitPrepare}
                submitError={submitError}
                videoUploadState={videoUploadState}
                onCancelVideoUpload={handleCancelVideoUpload}
                onRetryVideoUpload={handleRetryVideoUpload}
                targetLang={targetLang}
                onChangeTargetLang={handleChangeTargetLang}
                uiLang={uiLang}
                externalUrl={externalPrefill.url}
                externalJson={externalPrefill.json}
                externalPrefillKey={externalPrefill.key}
                onOpenAudioStudio={handleOpenAudioStudioFromSource}
                onVideoFilePicked={handleVideoFilePicked}
              />

              {/* Step 02: Visual Sync Studio & Multi-Speaker Segment Editor */}
              {showEditorAndMix && job && (
                <StepSyncEditor
                  jobId={job.jobId}
                  duration={job.duration}
                  hasSource={job.hasSource}
                  segments={segments}
                  speakerChannels={speakerChannels}
                  health={health}
                  elevenLabs={elevenLabs}
                  targetLang={targetLang}
                  minGap={settings.minGap}
                  isOpen={openSections.editor}
                  onToggleOpen={() => toggleSection('editor')}
                  onChangeSegments={updateSegmentsWithHistory}
                  onNotify={showToast}
                  uiLang={uiLang}
                  glossaryRules={glossaryRules}
                  onRecordSegment={(seg) => {
                    setRecorderTargetSeg(seg);
                    setRecorderFullTrackMode(false);
                    setShowRecorder(true);
                  }}
                  segmentRecordings={job.segmentRecordings}
                  onDeleteSegmentRecording={handleDeleteSegmentRecording}
                  canUndo={pastSegments.length > 0}
                  canRedo={futureSegments.length > 0}
                  onUndo={handleUndoSegments}
                  onRedo={handleRedoSegments}
                  externalSeekSec={waveformSeekTriggerSec}
                  onTimeUpdate={setTimelineCursorSec}
                  onApplySpeakerChannels={setSpeakerChannels}
                />
              )}

              {/* Step 03: Multi-Speaker TTS Mixer & Mastering */}
              {showEditorAndMix && job && (
                <StepTtsMixCard
                  health={health}
                  job={job}
                  segments={segments}
                  settings={settings}
                  speakerChannels={speakerChannels}
                  elevenLabs={elevenLabs}
                  isOpen={openSections.tts}
                  onToggleOpen={() => toggleSection('tts')}
                  onChangeSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
                  onChangeSpeakerChannels={setSpeakerChannels}
                  onUploadBgAudio={handleUploadBgAudio}
                  bgUploadState={bgUploadState}
                  onCancelBgUpload={handleCancelBgUpload}
                  onRetryBgUpload={handleRetryBgUpload}
                  onUploadPersonalVoice={handleUploadPersonalVoice}
                  onDeletePersonalVoice={handleDeletePersonalVoice}
                  onOpenFullTrackRecorder={() => {
                    setRecorderTargetSeg(null);
                    setRecorderFullTrackMode(true);
                    setShowRecorder(true);
                  }}
                  onOpenBrandKits={() => setShowBrandKits(true)}
                  onUploadBrandingAsset={handleUploadBrandingAsset}
                  onDeleteBrandingAsset={handleDeleteBrandingAsset}
                  onStartRender={() => triggerRender(job.jobId, segments, settings, speakerChannels)}
                  isRendering={job.status === 'rendering'}
                  targetLang={targetLang}
                  uiLang={uiLang}
                />
              )}

              {/* Step 04: Final Dubbed Video, A/B Compare & Downloads */}
              {showResult && job && (
                <StepResultCard
                  job={job}
                  isOpen={openSections.result}
                  onToggleOpen={() => toggleSection('result')}
                  uiLang={uiLang}
                />
              )}
            </>
          )}

          {activeView === 'audio_studio' && (
            <JsonAudioStudioView
              health={health}
              elevenLabs={elevenLabs}
              targetLang={targetLang}
              onChangeTargetLang={handleChangeTargetLang}
              uiLang={uiLang}
              resetKey={audioResetKey}
              externalJson={audioExternalPrefill.json}
              externalPrefillKey={audioExternalPrefill.key}
              onProgressChange={setAudioProgress}
              onSyncDraftForSave={setAudioDraft}
              onAudioCompleted={(durationSec) => {
                if (userProfile) {
                  void recordUserRenderUsage(userProfile, durationSec)
                    .then((updated) => {
                      setUserProfile((prev) => (prev ? { ...prev, ...updated } : prev));
                    })
                    .catch(() => {});
                }
              }}
              onNotify={showToast}
              glossaryRules={glossaryRules}
              onOpenGlossary={() => setShowGlossary(true)}
              onOpenChapters={() => setShowChapters(true)}
              onOpenRecorder={() => {
                setRecorderTargetSeg(null);
                setShowRecorder(true);
              }}
              onOpenCloneSfx={() => setShowCloneSfx(true)}
              onOpenCreatorSuite={openCreatorSuite}
              customVoices={customVoices}
              onOpenMyVoices={() => setActiveView('voices')}
            />
          )}

          {activeView === 'voices' && (
            <MyVoicesView
              voices={customVoices}
              onSaveVoice={saveCustomVoice}
              onDeleteVoice={deleteCustomVoice}
              elevenLabs={elevenLabs}
              health={health}
              onNotify={showToast}
              onApplyToStudio={(voice) => {
                setSpeakerChannels((prev) => {
                  const first = prev[0] || DEFAULT_SPEAKER_CHANNELS[0];
                  const updated: SpeakerChannel =
                    voice.engine === 'elevenlabs' && voice.externalVoiceId
                      ? {
                          ...first,
                          ttsEngine: 'elevenlabs',
                          voice: voice.externalVoiceId,
                          customVoiceId: voice.id,
                          customVoiceProfile: undefined,
                          elevenLabs: {
                            ...(first.elevenLabs || {
                              modelId: 'eleven_v3',
                              stability: 0.5,
                              similarityBoost: 0.75,
                              style: 0.0,
                              useSpeakerBoost: true,
                              speed: 1.0,
                            }),
                            voiceName: voice.name,
                          },
                        }
                      : {
                          ...first,
                          ttsEngine: 'edge',
                          voice: voice.baseVoice,
                          rate: voice.acousticProfile.rateOffsetPct,
                          pitch: voice.acousticProfile.pitchOffsetHz,
                          customVoiceId: voice.id,
                          customVoiceProfile: voice.acousticProfile,
                        };
                  return [updated, ...prev.slice(1)];
                });
                setActiveView('studio');
                showToast(`ხმა „${voice.name}“ დაყენდა ვიდეო სტუდიის 1-ლ არხზე.`);
              }}
            />
          )}

          {activeView === 'projects' && (
            <ProjectsArchiveView
              projects={allProjects}
              storageMode={storageMode}
              loading={cloudLoading}
              uiLang={uiLang}
              onOpenProject={handleOpenSavedProject}
              onDeleteProject={handleDeleteSavedProject}
              onStartNewProject={() => {
                setActiveProjectId(null);
                setActiveView('studio');
              }}
              onClearLocalStorage={() => {
                clearAllLocalData();
                setLocalProjects([]);
                setLocalChannels([]);
                showToast(
                  uiLang === 'en'
                    ? 'Local browser data cleared.'
                    : uiLang === 'ru'
                      ? 'Локальные данные браузера очищены.'
                      : 'ლოკალური ბრაუზერის მონაცემები გასუფთავდა.',
                );
              }}
            />
          )}

          {activeView === 'channels' && (
            <ChannelImporterView
              savedChannels={allChannels}
              storageMode={storageMode}
              uiLang={uiLang}
              onSaveChannel={handleSaveChannel}
              onDeleteChannel={handleDeleteChannel}
              onOpenVideoInStudio={handleOpenVideoFromChannel}
            />
          )}

          {activeView === 'billing' && (
            <BillingView
              userProfile={userProfile}
              platformConfig={platformConfig}
              uiLang={uiLang}
              planRequests={
                userProfile
                  ? planRequests.filter((r) => r.userId === userProfile.uid)
                  : []
              }
              onSignIn={handleSignIn}
              onSubmitPlanRequest={handleSubmitPlanRequest}
            />
          )}

          {activeView === 'admin' && isAdmin && (
            <AdminConsoleView
              users={adminUsers}
              planRequests={planRequests}
              platformConfig={platformConfig}
              loading={cloudLoading}
              uiLang={uiLang}
              onRefresh={() =>
                userProfile ? refreshCloudWorkspace(userProfile, true) : Promise.resolve()
              }
              onUpdateUser={handleAdminUpdateUser}
              onResolveRequest={handleAdminResolveRequest}
              onSavePlatformConfig={handleAdminSaveConfig}
            />
          )}
        </main>

          {/* Global Persistent Bottom Waveform Player (visible across all views) */}
          <BottomWaveformPlayer
            theme={theme}
            uiLang={uiLang}
            sidebarCollapsed={sidebarCollapsed}
          />

          {/* Mobile Bottom Navigation Bar */}
          <MobileBottomNav
            activeView={activeView}
            mobileMenuOpen={mobileMenuOpen}
            uiLang={uiLang}
            projectCount={allProjects.length}
            customVoiceCount={customVoices.length}
            pendingRequestCount={isAdmin ? pendingRequestCount : 0}
            onSelectView={(view) => {
              setActiveView(view);
              setMobileMenuOpen(false);
            }}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />
          {/* Shared ElevenLabs-Parity Studio Modals */}
          <GlossaryPanel
            open={showGlossary}
            onClose={() => setShowGlossary(false)}
            rules={glossaryRules}
            onChangeRules={handleChangeGlossaryRules}
          />
          <ChaptersStudioPanel
            open={showChapters}
            onClose={() => setShowChapters(false)}
            speakerChannels={speakerChannels}
            targetLang={targetLang}
            elevenLabs={elevenLabs}
            glossaryRules={glossaryRules}
            onNotify={showToast}
          />
          <VoiceRecorderModal
            open={showRecorder}
            onClose={() => {
              setShowRecorder(false);
              setRecorderFullTrackMode(false);
            }}
            targetSegment={recorderTargetSeg}
            fullTrackMode={recorderFullTrackMode}
            videoUrl={
              job?.hasSource ? `/api/file/${encodeURIComponent(job.jobId)}/source` : undefined
            }
            videoDuration={job?.duration}
            onUseRecording={async (blob, _dur, seg, fileName) => {
              if (seg && jobId) {
                await handleUploadSegmentRecording(seg.id, blob, fileName);
              } else if (jobId && (recorderFullTrackMode || activeView === 'studio')) {
                await handleUploadPersonalVoice(blob, fileName);
              }
              const sec = seg ? seg.start : timelineCursorSec;
              setTimelineMarkers((prev) => [
                ...prev,
                {
                  id: `mic_${Date.now()}`,
                  timeSec: sec,
                  label: seg ? `მიკროფონი #${seg.id}` : 'პირადი ხმის ბილიკი',
                  kind: 'recording',
                },
              ]);
            }}
            onNotify={showToast}
          />
          <VoiceCloneSfxPanel
            open={showCloneSfx}
            onClose={() => setShowCloneSfx(false)}
            elevenLabs={elevenLabs}
            onSfxGenerated={(_blob, prompt) => {
              setTimelineMarkers((prev) => [
                ...prev,
                {
                  id: `sfx_${Date.now()}`,
                  timeSec: timelineCursorSec,
                  label: `SFX: ${prompt.slice(0, 32)}`,
                  kind: 'sfx',
                },
              ]);
            }}
            onNotify={showToast}
          />
          <CreatorSuiteModal
            open={creatorSuiteOpen}
            initialTab={creatorSuiteTab}
            onClose={() => setCreatorSuiteOpen(false)}
            health={health}
            activeJobId={job?.jobId || null}
            activeJobDuration={job?.duration || 0}
            projectTitle={job?.sourceName || 'DubSync პროექტი'}
            segments={segments}
            speakerChannels={speakerChannels}
            targetLang={targetLang}
            hasMp4={Boolean(job?.hasMp4)}
            hasAudioOutput={Boolean(job?.hasMp3 || job?.hasMixMp3)}
            onApplyNormalizedTts={(updates) => {
              const map = new Map(updates.map((u) => [u.id, u.tts_text]));
              setSegments((prev) =>
                prev.map((s) => (map.has(s.id) ? { ...s, tts_text: map.get(s.id)! } : s)),
              );
            }}
            onLoadPodcastIntoStudio={(lines) => {
              const jsonPayload = JSON.stringify(
                {
                  title: 'AI პოდკასტი (2 წამყვანი)',
                  segments: lines.map((ln) => ({
                    speaker: ln.speaker,
                    channelId: ln.channelId,
                    emotion: ln.emotion,
                    pauseAfterMs: ln.pauseAfterMs,
                    text: ln.text,
                    tts_text: ln.tts_text,
                  })),
                },
                null,
                2,
              );
              setAudioExternalPrefill((prev) => ({ json: jsonPayload, key: prev.key + 1 }));
              setActiveView('audio_studio');
              showToast('2-კაციანი პოდკასტი ჩაიტვირთა აუდიო სტუდიაში!');
            }}
            onApplyDirectorPreset={(preset) => {
              setSpeakerChannels((prev) =>
                prev.map((ch, idx) =>
                  idx === 0
                    ? {
                        ...ch,
                        voiceProfile: preset.voiceProfile,
                        rate: preset.rate,
                        pitch: preset.pitch,
                      }
                    : ch,
                ),
              );
              setSegments((prev) =>
                prev.map((s) => (s.emotion ? s : { ...s, emotion: preset.emotion })),
              );
            }}
            onApplyCommunityVoice={(cv) => {
              setSpeakerChannels((prev) =>
                prev.map((ch, idx) =>
                  idx === 0
                    ? {
                        ...ch,
                        name: cv.title,
                        voiceProfile: cv.voiceProfile,
                        voice: cv.baseVoice,
                        rate: cv.rate,
                        pitch: cv.pitch,
                      }
                    : ch,
                ),
              );
            }}
            onOpenShareToken={(token) => setActiveShareToken(token)}
          />
          <CommandPaletteModal
            open={commandPaletteOpen}
            onClose={() => setCommandPaletteOpen(false)}
            theme={theme}
            onToggleTheme={handleToggleTheme}
            onSelectView={(v) => {
              setActiveView(v);
              setMobileMenuOpen(false);
            }}
            onStartNewProject={handleStartNewProject}
            onOpenRecorder={() => {
              setRecorderTargetSeg(null);
              setRecorderFullTrackMode(Boolean(job?.hasSource));
              setShowRecorder(true);
            }}
            onOpenGlossary={() => setShowGlossary(true)}
            onOpenBrandKits={() => setShowBrandKits(true)}
            onOpenChapters={() => setShowChapters(true)}
            onOpenCloneSfx={() => setShowCloneSfx(true)}
            onOpenCreatorSuite={openCreatorSuite}
            canUndo={pastSegments.length > 0}
            onUndo={handleUndoSegments}
          />
          <BrandKitModal
            isOpen={showBrandKits}
            onClose={() => setShowBrandKits(false)}
            activeJob={job}
            targetLang={targetLang}
            speakerChannels={speakerChannels}
            settings={settings}
            onChangeSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
            onApplyBrandKit={handleApplyBrandKit}
            onUploadBrandingAsset={handleUploadBrandingAsset}
            onDeleteBrandingAsset={handleDeleteBrandingAsset}
          />
        </div>
      </div>
    </GlobalAudioPlayerProvider>
  );
}
