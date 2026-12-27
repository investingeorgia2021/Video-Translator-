import {
  AlertTriangle,
  AudioWaveform,
  Check,
  CheckCircle2,
  Cpu,
  Edit3,
  Globe2,
  Loader2,
  Mic,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useGlobalAudioPlayer } from '../contexts/GlobalAudioPlayerContext';
import type { ElevenLabsState } from '../hooks/useElevenLabs';
import {
  GEORGIAN_READING_SCRIPTS,
  VOICE_CLONE_CONSENT_STATEMENT,
  XTTS_SUPPORTED_LANGUAGES,
  createDefaultElevenLabsSettings,
  formatTimecode,
  type CustomVoiceEngine,
  type CustomVoiceRecord,
  type HealthResponse,
  type VoiceSampleQualityReport,
} from '../shared/dubsync';
import {
  base64ToBlob,
  createCustomVoiceId,
  getCustomVoiceSampleBlob,
  saveCustomVoiceSampleBlob,
} from '../utils/customVoiceStore';
import { saveCachedAudioBlob } from '../utils/audioSessionStore';
import { safeFetchAudioBlob, safeFetchJson } from '../utils/safeFetch';

interface MyVoicesViewProps {
  voices: CustomVoiceRecord[];
  onSaveVoice: (record: CustomVoiceRecord) => void;
  onDeleteVoice: (voiceId: string) => Promise<void>;
  elevenLabs: ElevenLabsState;
  health: HealthResponse | null;
  onNotify?: (msg: string) => void;
  onApplyToStudio?: (voice: CustomVoiceRecord) => void;
}

type WizardStep = 1 | 2 | 3 | 4;
type LibraryFilter = 'all' | CustomVoiceEngine;

interface SampleItem {
  id: string;
  file: File;
  name: string;
  sizeBytes: number;
  url: string;
  source: 'upload' | 'mic';
}

interface AnalyzeResponse {
  ok: boolean;
  report: VoiceSampleQualityReport;
  denoisedWavBase64?: string;
  denoisedMimeType?: string;
}

const ENGINE_META: Record<
  CustomVoiceEngine,
  { label: string; badge: string; shortNote: string }
> = {
  local_profile: {
    label: 'ლოკალური ხმის პროფილი',
    badge: '0 ₾ · FFmpeg DSP',
    shortNote: 'არგებს ქართულ Edge Neural ხმას თქვენი ხმის სიხშირესა და ტემბრს (არ არის ნეირონული კლონი)',
  },
  elevenlabs: {
    label: 'ElevenLabs Instant Clone',
    badge: 'ნეირონული · ქართული ✓',
    shortNote: 'რეალური ხმის კლონი ElevenLabs-ზე (eleven_v3 ქართული და 70+ ენა)',
  },
  replicate_xtts: {
    label: 'Replicate XTTS-v2',
    badge: '17 ენა · KA არა',
    shortNote: 'Zero-shot კლონირება EN/RU/TR/DE/FR/ES... (ქართულს არ უჭერს მხარს)',
  },
};

const GRADE_STYLE: Record<
  VoiceSampleQualityReport['qualityGrade'],
  { label: string; className: string }
> = {
  excellent: {
    label: 'შესანიშნავი',
    className: 'text-emerald-600 dark:text-emerald-400 border-emerald-500/35 bg-emerald-500/10',
  },
  good: {
    label: 'კარგი',
    className: 'text-[#855c12] dark:text-[#f4d794] border-[#d4a853]/40 bg-[#d4a853]/12',
  },
  fair: {
    label: 'საშუალო',
    className: 'text-amber-600 dark:text-amber-400 border-amber-500/35 bg-amber-500/10',
  },
  poor: {
    label: 'სუსტი',
    className: 'text-rose-600 dark:text-rose-400 border-rose-500/35 bg-rose-500/10',
  },
};

export function MyVoicesView({
  voices,
  onSaveVoice,
  onDeleteVoice,
  elevenLabs,
  health,
  onNotify,
  onApplyToStudio,
}: MyVoicesViewProps) {
  const player = useGlobalAudioPlayer();
  const [searchQuery, setSearchQuery] = useState('');
  const [filterEngine, setFilterEngine] = useState<LibraryFilter>('all');
  const [wizardOpen, setWizardOpen] = useState(false);

  // Library card inline states
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [testingVoiceId, setTestingVoiceId] = useState<string | null>(null);
  const [cardTestText, setCardTestText] = useState<Record<string, string>>({});
  const [cardTestLang, setCardTestLang] = useState<Record<string, string>>({});
  const [cardTestBusyId, setCardTestBusyId] = useState<string | null>(null);

  // Wizard state
  const [step, setStep] = useState<WizardStep>(1);
  const [samples, setSamples] = useState<SampleItem[]>([]);
  const [activeScriptId, setActiveScriptId] = useState(GEORGIAN_READING_SCRIPTS[0].id);

  // Mic recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Step 2: Analysis & Denoise
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [report, setReport] = useState<VoiceSampleQualityReport | null>(null);
  const [denoisedBlob, setDenoisedBlob] = useState<Blob | null>(null);
  const [denoisedUrl, setDenoisedUrl] = useState<string | null>(null);
  const [useDenoised, setUseDenoised] = useState(true);

  // Step 3: Config & Consent
  const [voiceName, setVoiceName] = useState('');
  const [voiceDesc, setVoiceDesc] = useState('');
  const [selectedEngine, setSelectedEngine] = useState<CustomVoiceEngine>('local_profile');
  const [consentChecked, setConsentChecked] = useState(false);

  // Step 4: Clone / Test / Save
  const [testTextKa, setTestTextKa] = useState(
    'გამარჯობა! ეს არის ჩემი შენახული ხმის მყისიერი ტესტირება სტუდიურ გარემოში.',
  );
  const [testTextXtts, setTestTextXtts] = useState(
    'Hello! This is an instant preview of my cloned voice on DubSync studio.',
  );
  const [xttsLang, setXttsLang] = useState('en');
  const [cloningBusy, setCloningBusy] = useState(false);
  const [createdElevenVoiceId, setCreatedElevenVoiceId] = useState<string | null>(null);
  const [testBusy, setTestBusy] = useState(false);
  const [testAudioUrl, setTestAudioUrl] = useState<string | null>(null);
  const [wizardError, setWizardError] = useState<string | null>(null);
  const [savingBusy, setSavingBusy] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeScript = useMemo(
    () =>
      GEORGIAN_READING_SCRIPTS.find((s) => s.id === activeScriptId) ||
      GEORGIAN_READING_SCRIPTS[0],
    [activeScriptId],
  );

  const filteredVoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return voices.filter((v) => {
      if (filterEngine !== 'all' && v.engine !== filterEngine) return false;
      if (!q) return true;
      return (
        v.name.toLowerCase().includes(q) ||
        v.description.toLowerCase().includes(q) ||
        ENGINE_META[v.engine].label.toLowerCase().includes(q)
      );
    });
  }, [voices, searchQuery, filterEngine]);

  const stopRecordingResources = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    setMicLevel(0);
  };

  useEffect(() => {
    return () => {
      stopRecordingResources();
      samples.forEach((s) => URL.revokeObjectURL(s.url));
      if (denoisedUrl) URL.revokeObjectURL(denoisedUrl);
      if (testAudioUrl) URL.revokeObjectURL(testAudioUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resetWizard = () => {
    stopRecordingResources();
    setIsRecording(false);
    setRecordSec(0);
    setMicError(null);
    samples.forEach((s) => URL.revokeObjectURL(s.url));
    if (denoisedUrl) URL.revokeObjectURL(denoisedUrl);
    if (testAudioUrl) URL.revokeObjectURL(testAudioUrl);
    setSamples([]);
    setStep(1);
    setAnalyzing(false);
    setAnalyzeError(null);
    setReport(null);
    setDenoisedBlob(null);
    setDenoisedUrl(null);
    setUseDenoised(true);
    setVoiceName('');
    setVoiceDesc('');
    setSelectedEngine('local_profile');
    setConsentChecked(false);
    setCreatedElevenVoiceId(null);
    setTestAudioUrl(null);
    setWizardError(null);
    setCloningBusy(false);
    setTestBusy(false);
    setSavingBusy(false);
  };

  const openWizard = () => {
    resetWizard();
    setWizardOpen(true);
  };

  const closeWizard = () => {
    resetWizard();
    setWizardOpen(false);
  };

  const handleAddFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const incoming: SampleItem[] = [];
    const remaining = Math.max(0, 5 - samples.length);
    for (let i = 0; i < Math.min(remaining, fileList.length); i++) {
      const f = fileList[i];
      if (!f.type.startsWith('audio/') && !f.type.startsWith('video/')) {
        setMicError('გთხოვთ აირჩიოთ აუდიო ან ვიდეო ფაილი (MP3/WAV/M4A/OGG/WebM).');
        continue;
      }
      if (f.size > 15 * 1024 * 1024) {
        setMicError(`ფაილი „${f.name}“ აღემატება 15 მბ ლიმიტს.`);
        continue;
      }
      incoming.push({
        id: `s_${Date.now()}_${i}`,
        file: f,
        name: f.name,
        sizeBytes: f.size,
        url: URL.createObjectURL(f),
        source: 'upload',
      });
    }
    if (incoming.length > 0) {
      setMicError(null);
      setSamples((prev) => [...prev, ...incoming].slice(0, 5));
      // Clear stale analysis if sample changed
      setReport(null);
      setDenoisedBlob(null);
      if (denoisedUrl) {
        URL.revokeObjectURL(denoisedUrl);
        setDenoisedUrl(null);
      }
    }
  };

  const handleRemoveSample = (id: string) => {
    setSamples((prev) => {
      const target = prev.find((s) => s.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((s) => s.id !== id);
    });
    setReport(null);
  };

  const startRecording = async () => {
    if (samples.length >= 5) {
      setMicError('მაქსიმუმ 5 ნიმუშის დამატებაა შესაძლებელი.');
      return;
    }
    setMicError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicError('თქვენს ბრაუზერში მიკროფონის ჩაწერა მიუწვდომელია.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;
      chunksRef.current = [];

      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const updateMeter = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        setMicLevel(Math.min(100, Math.round((sum / data.length / 180) * 100)));
        rafRef.current = requestAnimationFrame(updateMeter);
      };
      updateMeter();

      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stopRecordingResources();
        setIsRecording(false);
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 1024) {
          setMicError('ჩანაწერი ძალიან მოკლეა. სცადეთ ხელახლა.');
          return;
        }
        const ext = (recorder.mimeType || '').includes('ogg') ? 'ogg' : 'webm';
        const fileName = `mic_sample_${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.${ext}`;
        const file = new File([blob], fileName, { type: blob.type });
        setSamples((prev) =>
          [
            ...prev,
            {
              id: `mic_${Date.now()}`,
              file,
              name: fileName,
              sizeBytes: file.size,
              url: URL.createObjectURL(blob),
              source: 'mic' as const,
            },
          ].slice(0, 5),
        );
        setReport(null);
      };

      recorder.start(250);
      setRecordSec(0);
      setIsRecording(true);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSec((s) => s + 1);
      }, 1000);
    } catch {
      stopRecordingResources();
      setIsRecording(false);
      setMicError('მიკროფონზე წვდომა უარყოფილია. გთხოვთ ნება დართოთ ბრაუზერში.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const runAnalysis = async () => {
    if (samples.length === 0) return;
    setAnalyzing(true);
    setAnalyzeError(null);
    setStep(2);

    try {
      const form = new FormData();
      form.append('sample', samples[0].file);
      form.append('denoise', 'true');
      const res = await safeFetchJson<AnalyzeResponse>('/api/voice-clone/analyze', {
        method: 'POST',
        body: form,
      });
      setReport(res.report);
      if (denoisedUrl) {
        URL.revokeObjectURL(denoisedUrl);
        setDenoisedUrl(null);
      }
      if (res.denoisedWavBase64) {
        const clean = base64ToBlob(res.denoisedWavBase64, res.denoisedMimeType || 'audio/wav');
        setDenoisedBlob(clean);
        setDenoisedUrl(URL.createObjectURL(clean));
        setUseDenoised(true);
      } else {
        setDenoisedBlob(null);
        setUseDenoised(false);
      }
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : 'ნიმუშის ანალიზი ვერ მოხერხდა.');
    } finally {
      setAnalyzing(false);
    }
  };

  const ensureElevenLabsClone = async (): Promise<string> => {
    if (createdElevenVoiceId) return createdElevenVoiceId;
    if (!elevenLabs.connected) {
      throw new Error('ElevenLabs კლონირებისთვის დააკავშირეთ API გასაღები სტუდიის მიქსერში.');
    }
    setCloningBusy(true);
    try {
      const form = new FormData();
      form.append('name', voiceName.trim());
      if (voiceDesc.trim()) form.append('description', voiceDesc.trim());
      form.append('removeBackgroundNoise', useDenoised ? 'true' : 'false');

      if (useDenoised && denoisedBlob) {
        form.append('samples', new File([denoisedBlob], 'clean_sample.wav', { type: 'audio/wav' }));
        samples.slice(1, 5).forEach((s) => form.append('samples', s.file));
      } else {
        samples.slice(0, 5).forEach((s) => form.append('samples', s.file));
      }

      const headers: Record<string, string> = {};
      if (elevenLabs.apiKey?.trim()) {
        headers['X-ElevenLabs-Key'] = elevenLabs.apiKey.trim();
      }
      const res = await safeFetchJson<{ ok: boolean; voiceId: string; name: string }>(
        '/api/elevenlabs/clone-voice',
        { method: 'POST', headers, body: form },
      );
      setCreatedElevenVoiceId(res.voiceId);
      void elevenLabs.connect();
      return res.voiceId;
    } finally {
      setCloningBusy(false);
    }
  };

  const handleInstantTest = async () => {
    if (!report || !consentChecked) return;
    setWizardError(null);
    setTestBusy(true);

    try {
      let blob: Blob;
      if (selectedEngine === 'elevenlabs') {
        const elVoiceId = await ensureElevenLabsClone();
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (elevenLabs.apiKey?.trim()) headers['X-ElevenLabs-Key'] = elevenLabs.apiKey.trim();
        blob = await safeFetchAudioBlob('/api/tts-preview', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            text: testTextKa.trim(),
            ttsEngine: 'elevenlabs',
            voice: elVoiceId,
            targetLang: 'ka',
            elevenLabs: { ...createDefaultElevenLabsSettings('ka'), voiceName: voiceName.trim() },
          }),
        });
      } else if (selectedEngine === 'replicate_xtts') {
        if (!health?.replicateConfigured) {
          throw new Error(
            'Replicate XTTS-v2 სერვერზე არ არის კონფიგურირებული (აკლია REPLICATE_API_TOKEN). ქართულისთვის სცადეთ ლოკალური პროფილი ან ElevenLabs.',
          );
        }
        const speakerBlob = useDenoised && denoisedBlob ? denoisedBlob : samples[0]?.file;
        if (!speakerBlob) throw new Error('ხმის ნიმუში ვერ მოიძებნა.');
        const form = new FormData();
        form.append(
          'speaker',
          speakerBlob instanceof File
            ? speakerBlob
            : new File([speakerBlob], 'speaker.wav', { type: 'audio/wav' }),
        );
        form.append('text', testTextXtts.trim());
        form.append('language', xttsLang);
        blob = await safeFetchAudioBlob('/api/voice-clone/xtts', {
          method: 'POST',
          body: form,
        });
      } else {
        blob = await safeFetchAudioBlob('/api/tts-preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: testTextKa.trim(),
            ttsEngine: 'edge',
            voice: report.acousticProfile.suggestedBaseVoice,
            rate: report.acousticProfile.rateOffsetPct,
            pitch: report.acousticProfile.pitchOffsetHz,
            customVoiceProfile: report.acousticProfile,
            targetLang: 'ka',
          }),
        });
      }

      if (testAudioUrl) URL.revokeObjectURL(testAudioUrl);
      const url = URL.createObjectURL(blob);
      setTestAudioUrl(url);
      const playId = `cv_test_${Date.now()}`;
      await saveCachedAudioBlob(`customvoice_play:${playId}:mp3`, blob);
      player.loadAndPlayTrack(
        {
          id: playId,
          jobId: playId,
          title: `${voiceName.trim() || 'ჩემი ხმა'} — ტესტი`,
          subtitle: ENGINE_META[selectedEngine].label,
          durationSec: 0,
          hasMp3: true,
          hasMixMp3: false,
          hasWav: false,
          hasMixWav: false,
          cachePrefix: 'customvoice_play:',
          targetLang: selectedEngine === 'replicate_xtts' ? xttsLang : 'ka',
          source: 'text_json',
        },
        { autoPlay: true },
      );
    } catch (err) {
      setWizardError(err instanceof Error ? err.message : 'ხმის ტესტირება ვერ მოხერხდა.');
    } finally {
      setTestBusy(false);
    }
  };

  const handleSaveNewVoice = async () => {
    if (!report || !consentChecked || !voiceName.trim()) {
      setWizardError('შეავსეთ ხმის სახელი და დაადასტურეთ თანხმობა.');
      return;
    }
    setWizardError(null);
    setSavingBusy(true);

    try {
      let externalVoiceId: string | undefined;
      if (selectedEngine === 'elevenlabs') {
        externalVoiceId = await ensureElevenLabsClone();
      } else if (selectedEngine === 'replicate_xtts' && !health?.replicateConfigured) {
        throw new Error(
          'Replicate XTTS-v2 სერვერზე არ არის კონფიგურირებული (REPLICATE_API_TOKEN აკლია). შეინახეთ „ლოკალური ხმის პროფილით“ ან დააკავშირეთ ElevenLabs.',
        );
      }

      const id = createCustomVoiceId();
      const origSaved = samples[0]
        ? await saveCustomVoiceSampleBlob(id, 'orig', samples[0].file)
        : false;
      const cleanSaved = denoisedBlob
        ? await saveCustomVoiceSampleBlob(id, 'clean', denoisedBlob)
        : false;

      const now = Date.now();
      const record: CustomVoiceRecord = {
        id,
        name: voiceName.trim().slice(0, 64),
        description: voiceDesc.trim().slice(0, 200),
        engine: selectedEngine,
        externalVoiceId,
        supportedLangs:
          selectedEngine === 'replicate_xtts'
            ? [...XTTS_SUPPORTED_LANGUAGES]
            : ['ka', 'en', 'ru', 'tr', 'de', 'fr', 'es', 'it', 'he', 'ar'],
        baseVoice: report.acousticProfile.suggestedBaseVoice,
        genderHint:
          report.acousticProfile.suggestedBaseVoice === 'ka-GE-EkaNeural' ? 'female' : 'male',
        acousticProfile: report.acousticProfile,
        qualitySummary: {
          durationSec: report.durationSec,
          meanVolumeDb: report.meanVolumeDb,
          qualityGrade: report.qualityGrade,
          denoisedUsed: Boolean(useDenoised && cleanSaved),
        },
        hasOriginalSample: origSaved,
        hasCleanSample: cleanSaved,
        consentConfirmed: true,
        consentConfirmedAtMs: now,
        consentStatement: VOICE_CLONE_CONSENT_STATEMENT,
        createdAtMs: now,
        updatedAtMs: now,
      };

      onSaveVoice(record);
      onNotify?.(`ხმა „${record.name}“ შენახულია „ჩემი ხმების“ ბიბლიოთეკაში.`);
      closeWizard();
    } catch (err) {
      setWizardError(err instanceof Error ? err.message : 'ხმის შენახვა ვერ მოხერხდა.');
    } finally {
      setSavingBusy(false);
    }
  };

  const handlePlaySample = async (voice: CustomVoiceRecord) => {
    const variant: 'clean' | 'orig' = voice.hasCleanSample ? 'clean' : 'orig';
    let blob = await getCustomVoiceSampleBlob(voice.id, variant);
    if (!blob && variant === 'clean' && voice.hasOriginalSample) {
      blob = await getCustomVoiceSampleBlob(voice.id, 'orig');
    }
    if (!blob) {
      onNotify?.('ამ ხმის საწყისი აუდიო ნიმუში ბრაუზერის მეხსიერებაში ვერ მოიძებნა.');
      return;
    }
    const playId = `cv_sample_${voice.id}_${Date.now()}`;
    await saveCachedAudioBlob(`customvoice_play:${playId}:mp3`, blob);
    player.loadAndPlayTrack(
      {
        id: playId,
        jobId: playId,
        title: `${voice.name} (ნიმუში)`,
        subtitle: variant === 'clean' ? 'FFmpeg-ით გაწმენდილი ჩანაწერი' : 'ორიგინალი ჩანაწერი',
        durationSec: voice.qualitySummary?.durationSec || 0,
        hasMp3: true,
        hasMixMp3: false,
        hasWav: false,
        hasMixWav: false,
        cachePrefix: 'customvoice_play:',
        targetLang: 'ka',
        source: 'text_json',
      },
      { autoPlay: true },
    );
  };

  const handleCardSynthesizeTest = async (voice: CustomVoiceRecord) => {
    const isXtts = voice.engine === 'replicate_xtts';
    const text = (
      cardTestText[voice.id] ||
      (isXtts
        ? 'Hello! Testing my saved voice profile in DubSync studio.'
        : 'გამარჯობა! ეს არის ჩემი შენახული ხმის ტესტი.')
    ).trim();
    if (!text) return;

    setCardTestBusyId(voice.id);
    try {
      let blob: Blob;
      if (voice.engine === 'elevenlabs' && voice.externalVoiceId) {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (elevenLabs.apiKey?.trim()) headers['X-ElevenLabs-Key'] = elevenLabs.apiKey.trim();
        blob = await safeFetchAudioBlob('/api/tts-preview', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            text,
            ttsEngine: 'elevenlabs',
            voice: voice.externalVoiceId,
            targetLang: 'ka',
            elevenLabs: { ...createDefaultElevenLabsSettings('ka'), voiceName: voice.name },
          }),
        });
      } else if (voice.engine === 'replicate_xtts') {
        const speakerBlob =
          (await getCustomVoiceSampleBlob(voice.id, 'clean')) ||
          (await getCustomVoiceSampleBlob(voice.id, 'orig'));
        if (!speakerBlob) throw new Error('XTTS-v2 ნიმუში ბრაუზერში ვერ მოიძებნა.');
        const form = new FormData();
        form.append('speaker', new File([speakerBlob], 'speaker.wav', { type: speakerBlob.type || 'audio/wav' }));
        form.append('text', text);
        form.append('language', cardTestLang[voice.id] || 'en');
        blob = await safeFetchAudioBlob('/api/voice-clone/xtts', {
          method: 'POST',
          body: form,
        });
      } else {
        blob = await safeFetchAudioBlob('/api/tts-preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            ttsEngine: 'edge',
            voice: voice.baseVoice,
            rate: voice.acousticProfile.rateOffsetPct,
            pitch: voice.acousticProfile.pitchOffsetHz,
            customVoiceProfile: voice.acousticProfile,
            targetLang: 'ka',
          }),
        });
      }

      const playId = `cv_live_${voice.id}_${Date.now()}`;
      await saveCachedAudioBlob(`customvoice_play:${playId}:mp3`, blob);
      player.loadAndPlayTrack(
        {
          id: playId,
          jobId: playId,
          title: `${voice.name} — ტესტი`,
          subtitle: ENGINE_META[voice.engine].label,
          durationSec: 0,
          hasMp3: true,
          hasMixMp3: false,
          hasWav: false,
          hasMixWav: false,
          cachePrefix: 'customvoice_play:',
          targetLang: voice.engine === 'replicate_xtts' ? cardTestLang[voice.id] || 'en' : 'ka',
          source: 'text_json',
        },
        { autoPlay: true },
      );
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'ხმის ტესტირება ვერ მოხერხდა.');
    } finally {
      setCardTestBusyId(null);
    }
  };

  const commitEdit = (voice: CustomVoiceRecord) => {
    const cleanName = editName.trim();
    if (!cleanName) return;
    onSaveVoice({
      ...voice,
      name: cleanName.slice(0, 64),
      description: editDesc.trim().slice(0, 200),
      updatedAtMs: Date.now(),
    });
    setEditingId(null);
    onNotify?.('ხმის მონაცემები განახლდა.');
  };

  const canProceedToStep3 = Boolean(report && !analyzing);
  const canProceedToStep4 = Boolean(report && consentChecked && voiceName.trim().length > 0);

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="studio-panel rounded-2xl p-5 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-b from-[#e2ba64] to-[#c49334] text-[#0b0e15]">
              <AudioWaveform className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
                ჩემი ხმები და კლონირების სტუდია
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                საკუთარი ხმის ჩაწერა, FFmpeg ხმაურის გაწმენდა, ხარისხის შემოწმება და გამოყენება ყველა სტუდიაში
              </p>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={openWizard}
          className="btn-vip-gold inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold whitespace-nowrap cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>ახალი ხმის შექმნა</span>
        </button>
      </div>

      {/* Engine Status Strip (Honest, Zero Fakes) */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="studio-panel rounded-xl p-3.5 flex items-start gap-3">
          <Cpu className="h-4 w-4 mt-0.5 shrink-0 text-[#b8862d] dark:text-[#e8c474]" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                ლოკალური პროფილი (0 ₾)
              </span>
              <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">მზადაა</span>
            </div>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
              FFmpeg ტემბრ/ტონალობის ადაპტაცია ქართულ Edge Neural ხმაზე. არ არის ნეირონული კლონი.
            </p>
          </div>
        </div>
        <div className="studio-panel rounded-xl p-3.5 flex items-start gap-3">
          <Sparkles className="h-4 w-4 mt-0.5 shrink-0 text-[#b8862d] dark:text-[#e8c474]" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                ElevenLabs Clone
              </span>
              <span
                className={`text-[10px] font-mono ${
                  elevenLabs.connected
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {elevenLabs.connected ? 'დაკავშირებულია' : 'API გასაღები აკლია'}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
              ნამდვილი ნეირონული კლონი ქართულით (<span className="font-mono">eleven_v3</span>) და 70+ ენით.
            </p>
          </div>
        </div>
        <div className="studio-panel rounded-xl p-3.5 flex items-start gap-3">
          <Globe2 className="h-4 w-4 mt-0.5 shrink-0 text-[#b8862d] dark:text-[#e8c474]" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Replicate XTTS-v2
              </span>
              <span
                className={`text-[10px] font-mono ${
                  health?.replicateConfigured
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {health?.replicateConfigured ? 'მზადაა' : 'ტოკენი აკლია'}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
              Zero-shot კლონირება 17 ენაზე (EN/RU/TR/DE/FR...). ქართული არ შედის.
            </p>
          </div>
        </div>
      </div>

      {/* Creation Wizard Drawer/Card */}
      {wizardOpen && (
        <section className="studio-panel rounded-2xl border-[#d4a853]/40 overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-900/10 dark:border-white/[0.08] px-5 py-3.5">
            <div className="flex items-center gap-2.5">
              <Wand2 className="h-4 w-4 text-[#b8862d] dark:text-[#e8c474]" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                ახალი ხმის შექმნის ვიზარდი
              </h2>
            </div>
            <button
              type="button"
              onClick={closeWizard}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer"
              aria-label="დახურვა"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* 4-Step Progress Bar */}
          <div className="grid grid-cols-4 border-b border-slate-900/10 dark:border-white/[0.07] bg-[#f8f5ee] dark:bg-[#080b12]">
            {(
              [
                { n: 1 as WizardStep, label: '1. ნიმუში' },
                { n: 2 as WizardStep, label: '2. ხარისხი & დენოიზი' },
                { n: 3 as WizardStep, label: '3. ძრავა & თანხმობა' },
                { n: 4 as WizardStep, label: '4. ტესტი & შენახვა' },
              ] as const
            ).map((s) => {
              const active = step === s.n;
              const done = step > s.n;
              return (
                <button
                  key={s.n}
                  type="button"
                  disabled={
                    (s.n === 2 && samples.length === 0) ||
                    (s.n === 3 && !canProceedToStep3) ||
                    (s.n === 4 && !canProceedToStep4)
                  }
                  onClick={() => setStep(s.n)}
                  className={`py-2.5 px-2 text-[11px] font-semibold border-b-2 transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
                    active
                      ? 'border-[#d4a853] text-[#855c12] dark:text-[#f4d794] bg-[#d4a853]/10'
                      : done
                        ? 'border-emerald-500/60 text-emerald-700 dark:text-emerald-400'
                        : 'border-transparent text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {s.label}
                </button>
              );
            })}
          </div>

          <div className="p-5 space-y-5">
            {/* STEP 1: Sample Collection + Guided Georgian Script */}
            {step === 1 && (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                {/* Left: Mic + Upload */}
                <div className="space-y-4">
                  {/* Live Microphone Recorder */}
                  <div className="rounded-xl border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#090d16] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        მიკროფონით ჩაწერა
                      </span>
                      <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                        {formatTimecode(recordSec)}
                      </span>
                    </div>

                    {/* Live Input Level Bar */}
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/[0.08]">
                      <div
                        className={`h-full rounded-full transition-all duration-75 ${
                          micLevel > 85
                            ? 'bg-rose-500'
                            : micLevel > 40
                              ? 'bg-[#d4a853]'
                              : 'bg-emerald-500'
                        }`}
                        style={{ width: `${isRecording ? Math.max(4, micLevel) : 0}%` }}
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      {!isRecording ? (
                        <button
                          type="button"
                          onClick={() => void startRecording()}
                          className="inline-flex h-9 items-center gap-2 rounded-lg bg-rose-600 hover:bg-rose-500 px-3.5 text-xs font-semibold text-white transition cursor-pointer"
                        >
                          <Mic className="h-3.5 w-3.5" />
                          <span>ჩაწერის დაწყება</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={stopRecording}
                          className="inline-flex h-9 items-center gap-2 rounded-lg bg-slate-900 dark:bg-slate-100 px-3.5 text-xs font-semibold text-white dark:text-slate-950 transition cursor-pointer"
                        >
                          <Square className="h-3 w-3 fill-current" />
                          <span>გაჩერება და შენახვა</span>
                        </button>
                      )}
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        სასურველია 15–45 წამი სუფთა მეტყველება
                      </span>
                    </div>
                  </div>

                  {/* File Upload Dropzone */}
                  <div className="rounded-xl border border-dashed border-[#d4a853]/50 bg-[#d4a853]/[0.04] p-4 flex flex-col items-center text-center gap-2">
                    <Upload className="h-5 w-5 text-[#b8862d] dark:text-[#e8c474]" />
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      ან ატვირთეთ აუდიო / ვიდეო ფაილი (5-მდე)
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      MP3, WAV, M4A, OGG, WebM · მაქს. 15 მბ თითო ფაილზე
                    </p>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="audio/*,video/*"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        handleAddFiles(e.target.files);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="mt-1 inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#d4a853]/45 bg-white dark:bg-[#0b101b] px-3 text-xs font-semibold text-[#855c12] dark:text-[#f4d794] hover:bg-[#d4a853]/12 cursor-pointer"
                    >
                      <span>ფაილის არჩევა</span>
                    </button>
                  </div>

                  {micError && (
                    <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
                      {micError}
                    </div>
                  )}

                  {/* Collected Samples List */}
                  {samples.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        არჩეული ნიმუშები ({samples.length}/5)
                      </div>
                      {samples.map((s) => (
                        <div
                          key={s.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#090d16] px-3 py-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-medium text-slate-800 dark:text-slate-100">
                              {s.name}
                            </div>
                            <div className="font-mono text-[10px] text-slate-500 tabular-nums">
                              {(s.sizeBytes / 1024).toFixed(0)} KB · {s.source === 'mic' ? 'მიკროფონი' : 'ფაილი'}
                            </div>
                          </div>
                          <audio src={s.url} controls className="h-7 w-36 shrink-0" />
                          <button
                            type="button"
                            onClick={() => handleRemoveSample(s.id)}
                            className="rounded-md p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                            aria-label="წაშლა"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Right: Guided Georgian Reading Script */}
                <div className="rounded-xl border border-slate-900/10 dark:border-white/[0.08] bg-[#fcfaf5] dark:bg-[#090d16] p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#855c12] dark:text-[#e8c474]">
                      ქართული წასაკითხი სკრიპტი ჩაწერისთვის
                    </span>
                    <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                      ~{activeScript.estSec} წმ
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {GEORGIAN_READING_SCRIPTS.map((sc) => (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => setActiveScriptId(sc.id)}
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                          sc.id === activeScript.id
                            ? 'border-[#d4a853]/55 bg-[#d4a853]/18 text-[#7c5310] dark:text-[#f4d794]'
                            : 'border-slate-900/10 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        {sc.title}
                      </button>
                    ))}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {activeScript.mood}
                  </div>
                  <blockquote className="flex-1 rounded-lg border border-slate-900/10 dark:border-white/[0.06] bg-white dark:bg-[#0c111d] p-4 text-[15px] leading-relaxed text-slate-800 dark:text-slate-100">
                    {activeScript.text}
                  </blockquote>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    რჩევა: ჩაწერეთ წყნარ ოთახში, მიკროფონიდან 15–20 სმ დაშორებით, ექოს და ფონური მუსიკის გარეშე.
                  </p>
                </div>
              </div>
            )}

            {/* STEP 2: Quality Report & FFmpeg Denoise A/B */}
            {step === 2 && (
              <div className="space-y-4">
                {analyzing ? (
                  <div className="py-10 flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
                    <Loader2 className="h-6 w-6 animate-spin text-[#d4a853]" />
                    <span className="text-xs font-medium">
                      მიმდინარეობს FFmpeg აკუსტიკური ანალიზი და ხმაურის მოცილება...
                    </span>
                  </div>
                ) : analyzeError ? (
                  <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 text-xs text-rose-600 dark:text-rose-400 space-y-2">
                    <div>{analyzeError}</div>
                    <button
                      type="button"
                      onClick={() => void runAnalysis()}
                      className="inline-flex h-8 items-center rounded-lg border border-rose-500/40 px-3 font-semibold cursor-pointer"
                    >
                      ხელახლა ცდა
                    </button>
                  </div>
                ) : (
                  report && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          ნიმუშის ტექნიკური ანგარიში (FFmpeg)
                        </div>
                        <span
                          className={`rounded-md border px-2.5 py-0.5 text-[11px] font-semibold ${
                            GRADE_STYLE[report.qualityGrade].className
                          }`}
                        >
                          ხარისხი: {GRADE_STYLE[report.qualityGrade].label}
                        </span>
                      </div>

                      {/* Real Measured Metrics */}
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                        <div className="rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#090d16] p-3">
                          <div className="text-[10px] text-slate-500">ხანგრძლივობა</div>
                          <div className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-50">
                            {report.durationSec.toFixed(1)} წმ
                          </div>
                        </div>
                        <div className="rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#090d16] p-3">
                          <div className="text-[10px] text-slate-500">საშუალო დონე</div>
                          <div className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-50">
                            {report.meanVolumeDb} dB
                          </div>
                        </div>
                        <div className="rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#090d16] p-3">
                          <div className="text-[10px] text-slate-500">პიკი / კლიპინგი</div>
                          <div
                            className={`mt-1 font-mono text-sm font-bold tabular-nums ${
                              report.isClipping
                                ? 'text-rose-500'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {report.maxVolumeDb} dB
                          </div>
                        </div>
                        <div className="rounded-lg border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#090d16] p-3">
                          <div className="text-[10px] text-slate-500">ძირითადი ტონი (F0)</div>
                          <div className="mt-1 font-mono text-sm font-bold tabular-nums text-[#855c12] dark:text-[#f4d794]">
                            {report.acousticProfile.estimatedPitchHz} Hz
                          </div>
                        </div>
                      </div>

                      {/* Warnings & Recommendations */}
                      {(report.warnings.length > 0 || report.recommendations.length > 0) && (
                        <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-3.5 space-y-1.5 text-xs">
                          {report.warnings.map((w, i) => (
                            <div key={i} className="flex items-start gap-2 text-amber-700 dark:text-amber-300">
                              <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                              <span>{w}</span>
                            </div>
                          ))}
                          {report.recommendations.map((r, i) => (
                            <div key={`rec_${i}`} className="text-slate-600 dark:text-slate-300 pl-5">
                              • {r}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* A/B Denoise Comparison */}
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        <div
                          className={`rounded-xl border p-3.5 space-y-2 transition ${
                            !useDenoised
                              ? 'border-[#d4a853]/55 bg-[#d4a853]/[0.07]'
                              : 'border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#090d16]'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              A · ორიგინალი ჩანაწერი
                            </span>
                            <button
                              type="button"
                              onClick={() => setUseDenoised(false)}
                              className={`text-[11px] font-semibold cursor-pointer ${
                                !useDenoised ? 'text-[#855c12] dark:text-[#f4d794]' : 'text-slate-500'
                              }`}
                            >
                              {!useDenoised ? 'არჩეულია ✓' : 'არჩევა'}
                            </button>
                          </div>
                          {samples[0] && (
                            <audio src={samples[0].url} controls className="w-full h-8" />
                          )}
                        </div>

                        <div
                          className={`rounded-xl border p-3.5 space-y-2 transition ${
                            useDenoised && denoisedUrl
                              ? 'border-[#d4a853]/55 bg-[#d4a853]/[0.07]'
                              : 'border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#090d16]'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              B · ხმაურმოცილებული (FFmpeg)
                            </span>
                            {denoisedUrl && (
                              <button
                                type="button"
                                onClick={() => setUseDenoised(true)}
                                className={`text-[11px] font-semibold cursor-pointer ${
                                  useDenoised ? 'text-[#855c12] dark:text-[#f4d794]' : 'text-slate-500'
                                }`}
                              >
                                {useDenoised ? 'არჩეულია ✓' : 'არჩევა'}
                              </button>
                            )}
                          </div>
                          {denoisedUrl ? (
                            <audio src={denoisedUrl} controls className="w-full h-8" />
                          ) : (
                            <div className="text-[11px] text-slate-500">
                              გასუფთავებული ვერსია ვერ შეიქმნა ამ ფორმატიდან.
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                )}
              </div>
            )}

            {/* STEP 3: Engine Selection + Name + Safety Consent */}
            {step === 3 && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      ხმის სახელი *
                    </label>
                    <input
                      type="text"
                      value={voiceName}
                      onChange={(e) => setVoiceName(e.target.value)}
                      placeholder="მაგ: ჩემი სტუდიური ხმა"
                      maxLength={64}
                      className="w-full rounded-lg border border-slate-900/15 dark:border-white/[0.1] bg-white dark:bg-[#090d16] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[#d4a853] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      მოკლე აღწერა (არასავალდებულო)
                    </label>
                    <input
                      type="text"
                      value={voiceDesc}
                      onChange={(e) => setVoiceDesc(e.target.value)}
                      placeholder="მაგ: თბილი დიქტორის ტონი YouTube-ისთვის"
                      maxLength={160}
                      className="w-full rounded-lg border border-slate-900/15 dark:border-white/[0.1] bg-white dark:bg-[#090d16] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-[#d4a853] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    აირჩიეთ კლონირების ძრავა
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                    {(['local_profile', 'elevenlabs', 'replicate_xtts'] as CustomVoiceEngine[]).map(
                      (eng) => {
                        const active = selectedEngine === eng;
                        const meta = ENGINE_META[eng];
                        const unavailable =
                          (eng === 'elevenlabs' && !elevenLabs.connected) ||
                          (eng === 'replicate_xtts' && !health?.replicateConfigured);
                        return (
                          <button
                            key={eng}
                            type="button"
                            onClick={() => {
                              setSelectedEngine(eng);
                              setCreatedElevenVoiceId(null);
                            }}
                            className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                              active
                                ? 'border-[#d4a853] bg-[#d4a853]/12'
                                : 'border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#090d16] hover:border-[#d4a853]/45'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                                {meta.label}
                              </span>
                              {active && <CheckCircle2 className="h-4 w-4 shrink-0 text-[#d4a853]" />}
                            </div>
                            <div className="mt-1 font-mono text-[10px] text-[#855c12] dark:text-[#e8c474]">
                              {meta.badge}
                            </div>
                            <p className="mt-1.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                              {meta.shortNote}
                            </p>
                            {unavailable && (
                              <div className="mt-2 text-[10px] font-medium text-amber-600 dark:text-amber-400">
                                {eng === 'elevenlabs'
                                  ? 'საჭიროა ElevenLabs API გასაღების დაკავშირება მიქსერში'
                                  : 'საჭიროა REPLICATE_API_TOKEN სერვერზე'}
                              </div>
                            )}
                          </button>
                        );
                      },
                    )}
                  </div>
                </div>

                {/* Mandatory Safety & Consent Confirmation */}
                <label className="flex items-start gap-3 rounded-xl border border-[#d4a853]/35 bg-[#d4a853]/[0.06] p-3.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentChecked}
                    onChange={(e) => setConsentChecked(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#d4a853] cursor-pointer"
                  />
                  <div className="space-y-0.5 text-xs">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#b8862d] dark:text-[#e8c474]" />
                      <span>უსაფრთხოების და თანხმობის დადასტურება (სავალდებულო)</span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      {VOICE_CLONE_CONSENT_STATEMENT}
                    </p>
                  </div>
                </label>
              </div>
            )}

            {/* STEP 4: Instant Test Preview & Save */}
            {step === 4 && report && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-900/10 dark:border-white/[0.08] bg-[#fcfaf5] dark:bg-[#090d16] px-4 py-3 text-xs">
                  <div>
                    <span className="font-bold text-slate-900 dark:text-slate-100">{voiceName}</span>
                    <span className="mx-2 text-slate-400">·</span>
                    <span className="text-[#855c12] dark:text-[#e8c474]">
                      {ENGINE_META[selectedEngine].label}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                    F0 {report.acousticProfile.estimatedPitchHz} Hz · ფორმანტი ×
                    {report.acousticProfile.formantShift}
                  </div>
                </div>

                {selectedEngine === 'replicate_xtts' && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-slate-600 dark:text-slate-300">XTTS-v2 სატესტო ენა:</span>
                    <select
                      value={xttsLang}
                      onChange={(e) => setXttsLang(e.target.value)}
                      className="rounded-lg border border-slate-900/15 dark:border-white/[0.1] bg-white dark:bg-[#090d16] px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100"
                    >
                      {XTTS_SUPPORTED_LANGUAGES.map((code) => (
                        <option key={code} value={code}>
                          {code.toUpperCase()}
                        </option>
                      ))}
                    </select>
                    <span className="text-[11px] text-amber-600 dark:text-amber-400">
                      (ქართული არ შედის XTTS-v2-ის 17 ენაში)
                    </span>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    სატესტო ტექსტი
                  </label>
                  <textarea
                    rows={3}
                    value={selectedEngine === 'replicate_xtts' ? testTextXtts : testTextKa}
                    onChange={(e) =>
                      selectedEngine === 'replicate_xtts'
                        ? setTestTextXtts(e.target.value)
                        : setTestTextKa(e.target.value)
                    }
                    className="w-full rounded-xl border border-slate-900/15 dark:border-white/[0.1] bg-white dark:bg-[#090d16] p-3 text-xs text-slate-900 dark:text-slate-100 focus:border-[#d4a853] focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={testBusy || cloningBusy}
                    onClick={() => void handleInstantTest()}
                    className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#d4a853]/50 bg-[#d4a853]/12 hover:bg-[#d4a853]/20 px-4 text-xs font-semibold text-[#855c12] dark:text-[#f4d794] transition cursor-pointer disabled:opacity-50"
                  >
                    {testBusy || cloningBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5 fill-current" />
                    )}
                    <span>
                      {cloningBusy ? 'კლონის შექმნა...' : testBusy ? 'გენერაცია...' : 'მყისიერი ტესტირება'}
                    </span>
                  </button>

                  {testAudioUrl && (
                    <audio src={testAudioUrl} controls className="h-9 w-full sm:flex-1 sm:min-w-[200px] max-w-full" />
                  )}
                </div>

                {wizardError && (
                  <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-400">
                    {wizardError}
                  </div>
                )}
              </div>
            )}

            {/* Wizard Footer Navigation */}
            <div className="flex items-center justify-between border-t border-slate-900/10 dark:border-white/[0.08] pt-4">
              <button
                type="button"
                onClick={() => (step === 1 ? closeWizard() : setStep((step - 1) as WizardStep))}
                className="h-9 rounded-lg border border-slate-900/10 dark:border-white/[0.1] px-3.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
              >
                {step === 1 ? 'გაუქმება' : 'უკან'}
              </button>

              {step === 1 && (
                <button
                  type="button"
                  disabled={samples.length === 0 || isRecording}
                  onClick={() => void runAnalysis()}
                  className="btn-vip-gold h-9 rounded-lg px-4 text-xs font-bold cursor-pointer disabled:opacity-45"
                >
                  ხარისხის შემოწმება და გაგრძელება
                </button>
              )}
              {step === 2 && (
                <button
                  type="button"
                  disabled={!canProceedToStep3}
                  onClick={() => setStep(3)}
                  className="btn-vip-gold h-9 rounded-lg px-4 text-xs font-bold cursor-pointer disabled:opacity-45"
                >
                  ძრავის არჩევაზე გადასვლა
                </button>
              )}
              {step === 3 && (
                <button
                  type="button"
                  disabled={!canProceedToStep4}
                  onClick={() => setStep(4)}
                  className="btn-vip-gold h-9 rounded-lg px-4 text-xs font-bold cursor-pointer disabled:opacity-45"
                >
                  ტესტირებაზე გადასვლა
                </button>
              )}
              {step === 4 && (
                <button
                  type="button"
                  disabled={savingBusy || cloningBusy}
                  onClick={() => void handleSaveNewVoice()}
                  className="btn-vip-gold inline-flex h-9 items-center gap-2 rounded-lg px-4 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {savingBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  <span>ბიბლიოთეკაში შენახვა</span>
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Search & Filter Row */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ხმის ძებნა სახელით ან ძრავით..."
            className="w-full rounded-xl border border-slate-900/10 dark:border-white/[0.08] bg-white dark:bg-[#090d16] py-2 pl-9 pr-3 text-xs text-slate-900 dark:text-slate-100 focus:border-[#d4a853] focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all' as LibraryFilter, label: `ყველა (${voices.length})` },
              { id: 'local_profile' as LibraryFilter, label: 'ლოკალური' },
              { id: 'elevenlabs' as LibraryFilter, label: 'ElevenLabs' },
              { id: 'replicate_xtts' as LibraryFilter, label: 'XTTS-v2' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterEngine(f.id)}
              className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition cursor-pointer ${
                filterEngine === f.id
                  ? 'border-[#d4a853]/55 bg-[#d4a853]/15 text-[#855c12] dark:text-[#f4d794]'
                  : 'border-slate-900/10 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Empty State / Voices Grid */}
      {filteredVoices.length === 0 ? (
        <div className="studio-panel rounded-2xl p-10 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#d4a853]/35 bg-[#d4a853]/10 text-[#b8862d] dark:text-[#e8c474]">
            <Mic className="h-6 w-6" />
          </div>
          <div className="text-sm font-bold text-slate-900 dark:text-slate-50">
            {voices.length === 0 ? 'ჯერ არ გაქვთ შექმნილი საკუთარი ხმა' : 'ფილტრით ხმა ვერ მოიძებნა'}
          </div>
          <p className="mx-auto max-w-md text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            ჩაწერეთ 15–30 წამიანი ქართული ნიმუში მიკროფონით ან ატვირთეთ აუდიო ფაილი — სისტემა შეამოწმებს ხარისხს, გაასუფთავებს ხმაურს და ხმას ხელმისაწვდომს გახდის ყველა სტუდიაში.
          </p>
          {voices.length === 0 && (
            <button
              type="button"
              onClick={openWizard}
              className="btn-vip-gold inline-flex h-9 items-center gap-2 rounded-xl px-4 text-xs font-bold cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>პირველი ხმის შექმნა</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {filteredVoices.map((v) => {
            const isEditing = editingId === v.id;
            const isTesting = testingVoiceId === v.id;
            const meta = ENGINE_META[v.engine];
            return (
              <div key={v.id} className="studio-panel rounded-2xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full rounded-lg border border-[#d4a853]/50 bg-white dark:bg-[#090d16] px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100"
                        />
                        <input
                          type="text"
                          value={editDesc}
                          onChange={(e) => setEditDesc(e.target.value)}
                          placeholder="აღწერა..."
                          className="w-full rounded-lg border border-slate-900/10 dark:border-white/[0.1] bg-white dark:bg-[#090d16] px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-300"
                        />
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => commitEdit(v)}
                            className="btn-vip-gold h-7 rounded-md px-2.5 text-[11px] font-bold cursor-pointer"
                          >
                            შენახვა
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="h-7 rounded-md border border-slate-900/10 dark:border-white/[0.1] px-2.5 text-[11px] cursor-pointer"
                          >
                            გაუქმება
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-bold text-slate-900 dark:text-slate-50">
                            {v.name}
                          </span>
                          <span className="shrink-0 font-mono text-[10px] text-[#855c12] dark:text-[#e8c474]">
                            {meta.badge}
                          </span>
                        </div>
                        {v.description && (
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {v.description}
                          </p>
                        )}
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400">
                          <span>F0 {v.acousticProfile.estimatedPitchHz} Hz</span>
                          <span>ფორმანტი ×{v.acousticProfile.formantShift}</span>
                          {v.qualitySummary && (
                            <span>ნიმუში {v.qualitySummary.durationSec.toFixed(1)} წმ</span>
                          )}
                          <span className="text-emerald-600 dark:text-emerald-400">თანხმობა ✓</span>
                        </div>
                      </>
                    )}
                  </div>

                  {!isEditing && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(v.id);
                          setEditName(v.name);
                          setEditDesc(v.description);
                        }}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer"
                        title="რედაქტირება"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteVoice(v.id)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                        title="წაშლა"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Card Actions */}
                <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-900/10 dark:border-white/[0.07] pt-3">
                  {(v.hasCleanSample || v.hasOriginalSample) && (
                    <button
                      type="button"
                      onClick={() => void handlePlaySample(v)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-900/10 dark:border-white/[0.1] bg-white dark:bg-[#090d16] px-2.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-[#d4a853]/50 cursor-pointer"
                    >
                      <Volume2 className="h-3.5 w-3.5 text-[#b8862d] dark:text-[#e8c474]" />
                      <span>ნიმუში</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setTestingVoiceId(isTesting ? null : v.id)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#d4a853]/40 bg-[#d4a853]/10 px-2.5 text-[11px] font-semibold text-[#855c12] dark:text-[#f4d794] hover:bg-[#d4a853]/20 cursor-pointer"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    <span>ტესტი ტექსტზე</span>
                  </button>
                  {onApplyToStudio && v.engine !== 'replicate_xtts' && (
                    <button
                      type="button"
                      onClick={() => onApplyToStudio(v)}
                      className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-900/10 dark:border-white/[0.1] px-2.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-[#d4a853]/50 cursor-pointer"
                    >
                      <span>სტუდიაში გამოყენება</span>
                    </button>
                  )}
                </div>

                {/* Expandable Live Test Drawer */}
                {isTesting && (
                  <div className="rounded-xl border border-slate-900/10 dark:border-white/[0.08] bg-[#f8f5ee] dark:bg-[#080b12] p-3 space-y-2">
                    {v.engine === 'replicate_xtts' && (
                      <div className="flex items-center gap-2 text-[11px]">
                        <span className="text-slate-500">ენა:</span>
                        <select
                          value={cardTestLang[v.id] || 'en'}
                          onChange={(e) =>
                            setCardTestLang((prev) => ({ ...prev, [v.id]: e.target.value }))
                          }
                          className="rounded-md border border-slate-900/10 dark:border-white/[0.1] bg-white dark:bg-[#090d16] px-2 py-1 font-mono text-[11px]"
                        >
                          {XTTS_SUPPORTED_LANGUAGES.map((code) => (
                            <option key={code} value={code}>
                              {code.toUpperCase()}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={
                          cardTestText[v.id] ??
                          (v.engine === 'replicate_xtts'
                            ? 'Hello! Testing my saved voice profile.'
                            : 'გამარჯობა! ეს არის ჩემი შენახული ხმის ტესტი.')
                        }
                        onChange={(e) =>
                          setCardTestText((prev) => ({ ...prev, [v.id]: e.target.value }))
                        }
                        className="flex-1 rounded-lg border border-slate-900/10 dark:border-white/[0.1] bg-white dark:bg-[#090d16] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        disabled={cardTestBusyId === v.id}
                        onClick={() => void handleCardSynthesizeTest(v)}
                        className="btn-vip-gold h-8 shrink-0 rounded-lg px-3 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        {cardTestBusyId === v.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          'მოსმენა'
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
