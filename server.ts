import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import {
  MAX_SPEAKER_CHANNELS,
  applyGlossaryToText,
  getEmotionSpec,
  isValidTargetLanguage,
  sanitizeCustomVoiceProfile,
  sanitizeGlossaryRules,
  type AudioFromJsonRequest,
  type AudioTimingMode,
  type DurationFitMeasureMode,
  type ElevenLabsChannelSettings,
  type ElevenLabsConnectResponse,
  type FitSegmentsRequest,
  type GlossaryRule,
  type HealthResponse,
  type MasteringPresetId,
  type MeasureSegmentsRequest,
  type MixMode,
  type PrepareMode,
  type RenderRequest,
  type Segment,
  type SegmentEmotion,
  type ShortsStyleId,
  type SpeakerChannel,
  type StudioMusicTrackId,
  type SubtitleBurnPosition,
  type SubtitleBurnSize,
  type SubtitleBurnStyle,
  type TargetLanguageCode,
  type TtsEngine,
  type VoiceAcousticProfile,
  type VoiceProfileId,
  type VoiceSourceMode,
  type WatermarkPosition,
} from './src/shared/dubsync.ts';
import { normalizeGeorgianForTts } from './src/shared/georgianNormalizer.ts';
import { fitSegmentsDuration, measureSegmentsDuration } from './server/durationFit.ts';
import {
  cloneElevenLabsVoice,
  fetchElevenLabsAccount,
  generateElevenLabsSfx,
  isServerElevenLabsConfigured,
  resolveElevenLabsApiKey,
} from './server/elevenlabs.ts';
import {
  diarizeSpeakersWithGemini,
  directEmotionsAndPausesWithGemini,
  findViralClipsWithGemini,
  generatePodcastDialogueWithGemini,
  generateYouTubePackWithGemini,
  isGeminiConfigured,
  polishGeorgianTtsTextWithGemini,
  translateSegmentsWithGemini,
} from './server/gemini.ts';
import {
  JOBS_ROOT,
  MAX_ACTIVE_JOBS,
  addJobLog,
  countActiveJobs,
  createJob,
  ensureJobsRoot,
  getJob,
  serializeJobStatus,
  startJobCleanupScheduler,
} from './server/jobs.ts';
import {
  analyzeAndDenoiseVoiceSample,
  applyEmotionToMp3,
  applyVoiceProfileToMp3,
  burnSubtitlesIntoMp4,
  checkBinaries,
  composeClipVoiceCanvasWav,
  concatChaptersAudio,
  convertAudioToStereo44kWav,
  exportVerticalShortMp4,
  extractAudioClipToStereo44kWav,
  inspectChannelWithYtDlp,
  mixPreviewAudioToMp3,
  mixVoiceWithAutoDucking,
  muxSubtitledMp4,
  probeMedia,
  processPersonalVoiceToStereo44kWav,
  submitSyncLabsLipSync,
  synthesizeReplicateXtts,
  synthesizeStudioMusicTrack,
} from './server/media.ts';
import {
  addReviewComment,
  createSharePackage,
  getSharePackage,
  toggleReviewCommentResolved,
} from './server/shares.ts';
import {
  runAudioOnlyPipeline,
  runPreparePipeline,
  runRenderPipeline,
} from './server/pipeline.ts';
import {
  abortChunkedUpload,
  consumeCompletedChunkedUpload,
  createChunkedUploadSession,
  finalizeChunkedUpload,
  writeChunkPart,
  type ChunkedUploadKind,
} from './server/chunkedUploads.ts';
import { isSafeJobId, resolveSafeChildPath } from './server/security.ts';
import { synthesizeWithFallback } from './server/tts.ts';

ensureJobsRoot();
startJobCleanupScheduler();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Standard browser security response headers & no-store on API responses
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
  }
  next();
});

app.use(express.json({ limit: '15mb' }));

// Lightweight in-memory sliding-window IP rate limiter for compute & AI routes
function createRateLimiter(windowMs: number, maxRequests: number): express.RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();
  const sweeper = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits.entries()) {
      if (entry.resetAt <= now) hits.delete(key);
    }
  }, Math.max(30_000, windowMs));
  sweeper.unref();

  return (req, res, next) => {
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    const now = Date.now();
    const entry = hits.get(ip);
    if (!entry || entry.resetAt <= now) {
      hits.set(ip, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    entry.count++;
    if (entry.count > maxRequests) {
      res.status(429).json({
        error: 'ძალიან ბევრი მოთხოვნა ერთდროულად. გთხოვთ მოიცადოთ რამდენიმე წამი და სცადოთ ხელახლა.',
      });
      return;
    }
    next();
  };
}

const previewLimiter = createRateLimiter(60_000, 30);
const aiLimiter = createRateLimiter(60_000, 15);
const heavyJobLimiter = createRateLimiter(60_000, 12);
const uploadChunkLimiter = createRateLimiter(60_000, 360);

const upload = multer({
  dest: path.join(JOBS_ROOT, 'uploads'),
  limits: {
    fileSize: 500 * 1024 * 1024, // 500 MB max video/audio upload
    fields: 30,
    fieldSize: 10 * 1024 * 1024, // 10 MB for pasted JSON
  },
});

// 1. Health & Runtime Capabilities
app.get('/api/health', async (_req, res) => {
  try {
    const bins = await checkBinaries();
    const payload: HealthResponse = {
      ok: true,
      ffmpeg: bins.ffmpeg,
      ffprobe: bins.ffprobe,
      ytDlp: bins.ytDlp,
      geminiConfigured: isGeminiConfigured(),
      replicateConfigured: Boolean((process.env.REPLICATE_API_TOKEN || '').trim()),
      elevenLabsConfigured: isServerElevenLabsConfigured(),
      lipSyncConfigured: Boolean((process.env.SYNCLABS_API_KEY || '').trim()),
      freeTtsEngines: ['edge', 'gtts'],
    };
    res.json(payload);
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'სერვერის სტატუსის შემოწმება ვერ მოხერხდა.',
    });
  }
});

// 1b. ElevenLabs Account Connect Proxy (Fetches user's voices + remaining character quota; never persists key)
app.post('/api/elevenlabs/connect', previewLimiter, async (req, res) => {
  const { apiKey, usingServerKey } = resolveElevenLabsApiKey(req.headers['x-elevenlabs-key']);
  if (!apiKey) {
    res.status(400).json({
      error: 'გთხოვთ შეიყვანოთ ElevenLabs API გასაღები ხმებისა და კვოტის ჩასატვირთად.',
    });
    return;
  }

  try {
    const { voices, subscription } = await fetchElevenLabsAccount(apiKey);
    const payload: ElevenLabsConnectResponse = {
      ok: true,
      usingServerKey,
      voices,
      subscription,
    };
    res.json(payload);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'ElevenLabs-თან დაკავშირება ვერ მოხერხდა.',
    });
  }
});

const smallAudioUpload = multer({
  dest: path.join(JOBS_ROOT, 'uploads'),
  limits: {
    fileSize: 15 * 1024 * 1024, // 15 MB per sample
    files: 5,
    fields: 12,
  },
});

// 1b-clone. Real ElevenLabs Instant Voice Clone Proxy (POST /v1/voices/add)
app.post(
  '/api/elevenlabs/clone-voice',
  aiLimiter,
  smallAudioUpload.array('samples', 5),
  async (req, res) => {
    const uploadedFiles = (Array.isArray(req.files) ? req.files : []) as Express.Multer.File[];
    const cleanup = () => {
      for (const f of uploadedFiles) {
        fs.rmSync(f.path, { force: true });
      }
    };

    try {
      const { apiKey } = resolveElevenLabsApiKey(req.headers['x-elevenlabs-key']);
      if (!apiKey) {
        cleanup();
        res.status(400).json({
          error: 'ხმის კლონირება მოითხოვს ElevenLabs API გასაღების დაკავშირებას.',
        });
        return;
      }

      const name = String(req.body?.name || '').trim().slice(0, 80);
      const description = String(req.body?.description || '').trim().slice(0, 400);
      const removeBackgroundNoise =
        req.body?.removeBackgroundNoise === 'true' || req.body?.removeBackgroundNoise === true;

      if (!name) {
        cleanup();
        res.status(400).json({ error: 'გთხოვთ მიუთითოთ კლონირებული ხმის სახელი.' });
        return;
      }
      if (uploadedFiles.length === 0) {
        cleanup();
        res.status(400).json({ error: 'ატვირთეთ ან ჩაწერეთ მინიმუმ 1 აუდიო ნიმუში.' });
        return;
      }

      const result = await cloneElevenLabsVoice({
        apiKey,
        name,
        description: description || undefined,
        removeBackgroundNoise,
        files: uploadedFiles.map((f) => ({
          filePath: f.path,
          originalName: f.originalname,
          mimeType: f.mimetype,
        })),
      });

      res.json({ ok: true, voiceId: result.voiceId, name: result.name });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'ხმის კლონირება ვერ მოხერხდა.',
      });
    } finally {
      cleanup();
    }
  },
);

// 1b-sfx. Real ElevenLabs Sound Effects (SFX) Generator Proxy (POST /v1/sound-generation)
app.post('/api/elevenlabs/sfx', previewLimiter, async (req, res) => {
  try {
    const { apiKey } = resolveElevenLabsApiKey(req.headers['x-elevenlabs-key']);
    if (!apiKey) {
      res.status(400).json({
        error: 'SFX გენერაცია მოითხოვს ElevenLabs API გასაღების დაკავშირებას.',
      });
      return;
    }

    const prompt = String(req.body?.prompt || req.body?.text || '').trim().slice(0, 500);
    const durationSeconds = Number(req.body?.durationSeconds ?? 4);
    const promptInfluence = Number(req.body?.promptInfluence ?? 0.35);

    if (!prompt) {
      res.status(400).json({ error: 'გთხოვთ აღწეროთ სასურველი ხმის ეფექტი (SFX).' });
      return;
    }

    const buf = await generateElevenLabsSfx({
      apiKey,
      text: prompt,
      durationSeconds,
      promptInfluence,
    });

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.send(buf);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'SFX გენერაცია ვერ მოხერხდა.',
    });
  }
});

// 1b-analyze. Real FFmpeg Voice Sample Quality Check, Pitch/Timbre Extraction & Optional Denoise
app.post(
  '/api/voice-clone/analyze',
  aiLimiter,
  smallAudioUpload.single('sample'),
  async (req, res) => {
    const file = req.file;
    const workDir = resolveSafeChildPath(JOBS_ROOT, 'uploads');
    let cleanWavPath: string | undefined;

    try {
      if (!file) {
        res.status(400).json({ error: 'გთხოვთ ატვირთოთ ან ჩაწეროთ აუდიო ნიმუში ანალიზისთვის.' });
        return;
      }

      const wantDenoise =
        req.body?.denoise !== 'false' && req.body?.denoise !== false;

      const result = await analyzeAndDenoiseVoiceSample({
        inputPath: file.path,
        workDir,
        denoise: wantDenoise,
      });
      cleanWavPath = result.cleanWavPath;

      let denoisedWavBase64: string | undefined;
      if (cleanWavPath && fs.existsSync(cleanWavPath)) {
        const stat = fs.statSync(cleanWavPath);
        // Keep inline base64 payload bounded (~8 MB raw WAV -> ~10.6 MB base64)
        if (stat.size <= 8 * 1024 * 1024) {
          denoisedWavBase64 = fs.readFileSync(cleanWavPath).toString('base64');
        }
      }

      res.json({
        ok: true,
        report: result.report,
        denoisedWavBase64,
        denoisedMimeType: denoisedWavBase64 ? 'audio/wav' : undefined,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'აუდიო ნიმუშის ანალიზი ვერ მოხერხდა.',
      });
    } finally {
      if (file) fs.rmSync(file.path, { force: true });
      if (cleanWavPath) fs.rmSync(cleanWavPath, { force: true });
    }
  },
);

// 1b-xtts. Real Replicate XTTS-v2 Zero-Shot Voice Cloning Synthesis Proxy (17 languages; NOT ka)
app.post(
  '/api/voice-clone/xtts',
  aiLimiter,
  smallAudioUpload.single('speaker'),
  async (req, res) => {
    const file = req.file;
    const workDir = resolveSafeChildPath(JOBS_ROOT, 'uploads');

    try {
      if (!file) {
        res.status(400).json({ error: 'გთხოვთ მიუთითოთ ხმის ნიმუში (speaker).' });
        return;
      }

      const text = String(req.body?.text || '').trim().slice(0, 600);
      const language = String(req.body?.language || 'en').trim().toLowerCase();

      const mp3Buf = await synthesizeReplicateXtts({
        text,
        language,
        speakerAudioPath: file.path,
        speakerMimeType: file.mimetype,
        workDir,
      });

      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'no-store');
      res.send(mp3Buf);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Replicate XTTS-v2 სინთეზი ვერ მოხერხდა.',
      });
    } finally {
      if (file) fs.rmSync(file.path, { force: true });
    }
  },
);

// 1b-chapters. Seamless FFmpeg Chapter Concatenation (from generated chapter jobIds)
app.post('/api/chapters/merge', heavyJobLimiter, async (req, res) => {
  try {
    const body = (req.body || {}) as {
      chapterJobIds?: unknown;
      pauseBetweenSec?: number;
      title?: string;
    };
    const rawIds = Array.isArray(body.chapterJobIds) ? body.chapterJobIds : [];
    const safeIds = rawIds
      .map((id) => String(id || '').trim())
      .filter((id) => isSafeJobId(id))
      .slice(0, 40);

    if (safeIds.length === 0) {
      res.status(400).json({ error: 'აირჩიეთ მინიმუმ 1 მზა თავი გასაერთიანებლად.' });
      return;
    }

    const inputPaths: string[] = [];
    for (const cid of safeIds) {
      const chJob = getJob(cid);
      const chDir = resolveSafeChildPath(JOBS_ROOT, cid);
      const candidate =
        chJob?.outputMixWavPath && fs.existsSync(chJob.outputMixWavPath)
          ? chJob.outputMixWavPath
          : chJob?.outputWavPath && fs.existsSync(chJob.outputWavPath)
            ? chJob.outputWavPath
            : chJob?.outputMp3Path && fs.existsSync(chJob.outputMp3Path)
              ? chJob.outputMp3Path
              : resolveSafeChildPath(chDir, 'georgian_only_synced.wav');
      if (fs.existsSync(candidate)) {
        inputPaths.push(candidate);
      }
    }

    if (inputPaths.length === 0) {
      res.status(404).json({ error: 'მითითებული თავების აუდიო ფაილები ვერ მოიძებნა.' });
      return;
    }

    const title = String(body.title || 'აუდიოწიგნი — გაერთიანებული თავები').trim().slice(0, 120);
    const mergedJob = createJob(title, 'ka');
    mergedJob.isAudioOnly = true;

    const outWavPath = resolveSafeChildPath(mergedJob.dir, 'dubbed_mix_master.wav');
    const outMp3Path = resolveSafeChildPath(mergedJob.dir, 'dubbed_mix_master.mp3');
    const result = await concatChaptersAudio({
      inputPaths,
      pauseBetweenSec: Number(body.pauseBetweenSec ?? 1.2),
      workDir: mergedJob.dir,
      outputWavPath: outWavPath,
      outputMp3Path: outMp3Path,
    });

    mergedJob.outputMixWavPath = outWavPath;
    mergedJob.outputMixMp3Path = outMp3Path;
    mergedJob.outputWavPath = outWavPath;
    mergedJob.outputMp3Path = outMp3Path;
    mergedJob.duration = result.durationSec;
    mergedJob.status = 'completed';
    mergedJob.progress = 100;
    mergedJob.renderCompletedAt = Date.now();
    addJobLog(mergedJob, `გაერთიანებულია ${result.chapterCount} თავი (${result.durationSec.toFixed(1)} წმ).`);

    res.json({
      ok: true,
      jobId: mergedJob.id,
      durationSec: result.durationSec,
      chapterCount: result.chapterCount,
      mp3Url: `/api/file/${mergedJob.id}/mix_mp3`,
      wavUrl: `/api/file/${mergedJob.id}/mix_wav`,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'თავების გაერთიანება ვერ მოხერხდა.',
    });
  }
});

// 1c. Measure Spoken Duration of Segments (fast_chars / edge_tts / active_tts — works with 0 Gemini key!)
app.post('/api/measure-segments-duration', aiLimiter, async (req, res) => {
  const body = (req.body || {}) as Partial<MeasureSegmentsRequest>;
  if (!Array.isArray(body.segments) || body.segments.length === 0) {
    res.status(400).json({ error: 'გასაზომი სეგმენტების სია ცარიელია.' });
    return;
  }
  if (body.segments.length > 250) {
    res.status(400).json({ error: 'ერთდროულად მაქსიმუმ 250 ფრაზის გაზომვაა შესაძლებელი.' });
    return;
  }

  const measureMode: DurationFitMeasureMode =
    body.measureMode === 'fast_chars' ||
    body.measureMode === 'active_tts' ||
    body.measureMode === 'edge_tts'
      ? body.measureMode
      : 'edge_tts';
  const safeTargetLang: TargetLanguageCode = isValidTargetLanguage(body.targetLang)
    ? body.targetLang
    : 'ka';
  const speakerChannels = Array.isArray(body.speakerChannels)
    ? body.speakerChannels.slice(0, MAX_SPEAKER_CHANNELS)
    : undefined;

  const { apiKey: elevenLabsApiKey } = resolveElevenLabsApiKey(req.headers['x-elevenlabs-key']);
  if (measureMode === 'active_tts') {
    const usesElevenLabs =
      body.ttsEngine === 'elevenlabs' ||
      Boolean(speakerChannels?.some((c) => !c.muted && c.ttsEngine === 'elevenlabs'));
    if (usesElevenLabs && !elevenLabsApiKey) {
      res.status(400).json({
        error: 'არჩეული TTS-ით (ElevenLabs) გასაზომად შეიყვანეთ თქვენი ElevenLabs API გასაღები ან აირჩიეთ უფასო Edge TTS გაზომვა.',
      });
      return;
    }
  }

  try {
    const measurements = await measureSegmentsDuration({
      segments: body.segments,
      targetSegmentIds: Array.isArray(body.targetSegmentIds)
        ? body.targetSegmentIds.map(Number).filter((n) => Number.isInteger(n) && n > 0)
        : undefined,
      measureMode,
      targetLang: safeTargetLang,
      minGap: typeof body.minGap === 'number' ? body.minGap : 0.08,
      speakerChannels,
      ttsEngine: body.ttsEngine,
      voice: body.voice,
      rate: body.rate,
      pitch: body.pitch,
      elevenLabs: body.elevenLabs,
      elevenLabsApiKey: elevenLabsApiKey || undefined,
    });
    res.json({ ok: true, measureMode, measurements });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'ხანგრძლივობის გაზომვა ვერ მოხერხდა.',
    });
  }
});

// 1d. AI Isochronous Duration-Fitting (rewrites >105% or <75% segments with 100% preserved meaning)
app.post('/api/fit-segments-duration', aiLimiter, async (req, res) => {
  if (!isGeminiConfigured()) {
    res.status(400).json({
      error:
        'შიდა AI მორგება საჭიროებს GEMINI_API_KEY-ს სერვერზე. შეგიძლიათ გამოიყენოთ „პრომპტის კოპირება (გარე AI)“ და უკან შემოიტანოთ პასუხი.',
    });
    return;
  }

  const body = (req.body || {}) as Partial<FitSegmentsRequest>;
  if (!Array.isArray(body.segments) || body.segments.length === 0) {
    res.status(400).json({ error: 'დასამუშავებელი სეგმენტების სია ცარიელია.' });
    return;
  }
  if (body.segments.length > 250) {
    res.status(400).json({ error: 'ერთდროულად მაქსიმუმ 250 ფრაზის დამუშავებაა შესაძლებელი.' });
    return;
  }

  const measureMode: DurationFitMeasureMode =
    body.measureMode === 'fast_chars' ||
    body.measureMode === 'active_tts' ||
    body.measureMode === 'edge_tts'
      ? body.measureMode
      : 'edge_tts';
  const safeTargetLang: TargetLanguageCode = isValidTargetLanguage(body.targetLang)
    ? body.targetLang
    : 'ka';
  const speakerChannels = Array.isArray(body.speakerChannels)
    ? body.speakerChannels.slice(0, MAX_SPEAKER_CHANNELS)
    : undefined;

  const { apiKey: elevenLabsApiKey } = resolveElevenLabsApiKey(req.headers['x-elevenlabs-key']);
  if (measureMode === 'active_tts') {
    const usesElevenLabs =
      body.ttsEngine === 'elevenlabs' ||
      Boolean(speakerChannels?.some((c) => !c.muted && c.ttsEngine === 'elevenlabs'));
    if (usesElevenLabs && !elevenLabsApiKey) {
      res.status(400).json({
        error: 'არჩეული TTS-ით (ElevenLabs) გასაზომად შეიყვანეთ თქვენი ElevenLabs API გასაღები ან აირჩიეთ უფასო Edge TTS გაზომვა.',
      });
      return;
    }
  }

  try {
    const out = await fitSegmentsDuration({
      segments: body.segments,
      targetSegmentIds: Array.isArray(body.targetSegmentIds)
        ? body.targetSegmentIds.map(Number).filter((n) => Number.isInteger(n) && n > 0)
        : undefined,
      measureMode,
      targetLang: safeTargetLang,
      minGap: typeof body.minGap === 'number' ? body.minGap : 0.08,
      maxRatio: typeof body.maxRatio === 'number' ? Math.max(1.01, Math.min(1.5, body.maxRatio)) : 1.05,
      minRatio: typeof body.minRatio === 'number' ? Math.max(0.4, Math.min(0.95, body.minRatio)) : 0.75,
      speakerChannels,
      ttsEngine: body.ttsEngine,
      voice: body.voice,
      rate: body.rate,
      pitch: body.pitch,
      elevenLabs: body.elevenLabs,
      elevenLabsApiKey: elevenLabsApiKey || undefined,
    });
    res.json({
      ok: true,
      measureMode,
      results: out.results,
      updatedSegments: out.updatedSegments,
      changedCount: out.changedCount,
      measuredCount: out.measuredCount,
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'AI ხანგრძლივობის მორგება ვერ მოხერხდა.',
    });
  }
});

// 2. Instant Multi-Language Voice Audition Preview (with full Character / Custom Voice Formant & EQ DSP)
app.post('/api/tts-preview', previewLimiter, async (req, res) => {
  const {
    text,
    ttsEngine,
    voice,
    rate,
    pitch,
    voiceProfile,
    customVoiceProfile,
    emotion,
    targetLang,
    elevenLabs,
    glossaryRules,
  } = req.body as {
    text?: string;
    ttsEngine?: TtsEngine;
    voice?: string;
    rate?: number;
    pitch?: number;
    voiceProfile?: VoiceProfileId;
    customVoiceProfile?: VoiceAcousticProfile;
    emotion?: SegmentEmotion;
    targetLang?: TargetLanguageCode;
    elevenLabs?: Partial<ElevenLabsChannelSettings>;
    glossaryRules?: GlossaryRule[];
  };

  const rawCleanText = String(text || '').trim().slice(0, 600);
  if (!rawCleanText) {
    res.status(400).json({ error: 'გთხოვთ მიუთითოთ ტექსტი ხმის შესამოწმებლად.' });
    return;
  }
  const cleanText = applyGlossaryToText(rawCleanText, sanitizeGlossaryRules(glossaryRules)).text;

  const engine: TtsEngine =
    ttsEngine === 'gtts' || ttsEngine === 'gemini' || ttsEngine === 'elevenlabs' || ttsEngine === 'edge'
      ? ttsEngine
      : 'edge';
  const safeTargetLang: TargetLanguageCode = isValidTargetLanguage(targetLang) ? targetLang : 'ka';
  const safeCustomProfile = sanitizeCustomVoiceProfile(customVoiceProfile);
  const emotionSpec = getEmotionSpec(emotion);
  const effectiveRate = Math.max(-25, Math.min(30, (Number(rate) || 0) + (engine === 'elevenlabs' ? 0 : emotionSpec.rateDelta)));
  const effectivePitch = Math.max(-22, Math.min(22, (Number(pitch) || 0) + (engine === 'elevenlabs' ? 0 : emotionSpec.pitchDelta)));

  const { apiKey: elevenLabsApiKey } = resolveElevenLabsApiKey(req.headers['x-elevenlabs-key']);
  if (engine === 'elevenlabs' && !elevenLabsApiKey) {
    res.status(400).json({
      error: 'ElevenLabs ხმის ტესტისთვის შეიყვანეთ თქვენი ElevenLabs API გასაღები.',
    });
    return;
  }

  const previewDir = resolveSafeChildPath(JOBS_ROOT, 'uploads');
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const rawMp3 = resolveSafeChildPath(previewDir, `preview_raw_${stamp}.mp3`);
  const shapedMp3 = resolveSafeChildPath(previewDir, `preview_dsp_${stamp}.mp3`);
  const finalMp3 = resolveSafeChildPath(previewDir, `preview_emo_${stamp}.mp3`);

  try {
    await synthesizeWithFallback({
      text: cleanText,
      outMp3Path: rawMp3,
      workDir: previewDir,
      ttsEngine: engine,
      voice: String(voice || 'ka-GE-GiorgiNeural'),
      rate: effectiveRate,
      pitch: effectivePitch,
      targetLang: safeTargetLang,
      elevenLabsApiKey,
      elevenLabsSettings: elevenLabs,
    });

    // Keep real ElevenLabs studio/cloned voices pure (skip synthetic character formant shifting)
    await applyVoiceProfileToMp3(
      rawMp3,
      shapedMp3,
      engine === 'elevenlabs' ? undefined : voiceProfile,
      engine === 'elevenlabs' ? undefined : safeCustomProfile,
    );

    if (engine !== 'elevenlabs' && emotion && emotion !== 'neutral') {
      await applyEmotionToMp3(shapedMp3, finalMp3, emotion);
    } else {
      fs.copyFileSync(shapedMp3, finalMp3);
    }

    const audioBuf = fs.readFileSync(finalMp3);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.send(audioBuf);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'ხმის ტესტის გენერაცია ვერ მოხერხდა.',
    });
  } finally {
    fs.rmSync(rawMp3, { force: true });
    fs.rmSync(shapedMp3, { force: true });
    fs.rmSync(finalMp3, { force: true });
  }
});

// 2b. Fast 10-Second Live Mix Audition (Voice + Sidechain Ducking + Mastering before Full Render)
app.post('/api/mix-preview', previewLimiter, async (req, res) => {
  const body = (req.body || {}) as {
    jobId?: string;
    startSec?: number;
    durationSec?: number;
    voiceSourceMode?: VoiceSourceMode;
    mixMode?: MixMode;
    musicVolume?: number;
    vocalSuppression?: number;
    masteringPreset?: MasteringPresetId;
    personalVoiceOffsetSec?: number;
    personalVoiceVolume?: number;
    personalVoiceDenoise?: boolean;
    personalVoiceNormalize?: boolean;
    segments?: Segment[];
    speakerChannels?: SpeakerChannel[];
    ttsEngine?: TtsEngine;
    voice?: string;
    rate?: number;
    pitch?: number;
    voiceProfile?: VoiceProfileId;
    customVoiceProfile?: VoiceAcousticProfile;
    targetLang?: TargetLanguageCode;
    elevenLabs?: Partial<ElevenLabsChannelSettings>;
    glossaryRules?: GlossaryRule[];
  };

  const jobId = String(body.jobId || '').trim();
  if (!jobId || !isSafeJobId(jobId)) {
    res.status(400).json({ error: 'არასწორი პროექტის იდენტიფიკატორი.' });
    return;
  }
  const job = getJob(jobId);
  if (!job) {
    res.status(404).json({ error: 'პროექტი ვერ მოიძებნა.' });
    return;
  }

  const voiceSourceMode: VoiceSourceMode =
    body.voiceSourceMode === 'personal_track' ? 'personal_track' : 'segments';
  const mixMode: MixMode =
    body.mixMode === 'pure_georgian' ||
    body.mixMode === 'duck_original' ||
    body.mixMode === 'custom_bg_or_ai'
      ? body.mixMode
      : 'keep_music_free';

  const mediaDuration = Math.max(4, Number(job.duration) || 30);
  const clipDur = Math.max(4, Math.min(15, Number(body.durationSec) || 10, mediaDuration));
  const maxStart = Math.max(0, mediaDuration - Math.min(clipDur, 4));
  const startSec = Math.max(0, Math.min(maxStart, Number(body.startSec) || 0));
  const windowEnd = startSec + clipDur;

  const musicVolume = Math.max(0.05, Math.min(1.0, Number(body.musicVolume) || 0.55));
  const vocalSuppression = Math.max(0.01, Math.min(0.25, Number(body.vocalSuppression) || 0.04));
  const masteringPreset: MasteringPresetId =
    body.masteringPreset === 'reels_punch' ||
    body.masteringPreset === 'podcast_warm' ||
    body.masteringPreset === 'raw_none'
      ? body.masteringPreset
      : 'broadcast_14';

  const engine: TtsEngine =
    body.ttsEngine === 'gtts' ||
    body.ttsEngine === 'gemini' ||
    body.ttsEngine === 'elevenlabs' ||
    body.ttsEngine === 'edge'
      ? body.ttsEngine
      : 'edge';
  const safeTargetLang: TargetLanguageCode = isValidTargetLanguage(body.targetLang) ? body.targetLang : 'ka';
  const safeGlossary = sanitizeGlossaryRules(body.glossaryRules);
  const { apiKey: elevenLabsApiKey } = resolveElevenLabsApiKey(req.headers['x-elevenlabs-key']);

  if (voiceSourceMode === 'personal_track') {
    if (!job.personalVoicePath || !fs.existsSync(job.personalVoicePath)) {
      res.status(400).json({ error: 'ჯერ ჩაწერეთ ან ატვირთეთ თქვენი პირადი ხმის ბილიკი.' });
      return;
    }
  }

  const stamp = `mixprev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const tmpDir = resolveSafeChildPath(job.dir, stamp);
  fs.mkdirSync(tmpDir, { recursive: true });

  try {
    const voiceWav = resolveSafeChildPath(tmpDir, 'voice_clip.wav');

    if (voiceSourceMode === 'personal_track' && job.personalVoicePath) {
      const trackOffset = Math.max(0, Math.min(36000, Number(body.personalVoiceOffsetSec) || 0));
      const gain = Math.max(0.25, Math.min(2.0, Number(body.personalVoiceVolume ?? 1.0)));
      const denoise = Boolean(body.personalVoiceDenoise);
      const normalize = Boolean(body.personalVoiceNormalize);

      if (trackOffset >= windowEnd) {
        await composeClipVoiceCanvasWav({ clips: [], durationSec: clipDur, outWavPath: voiceWav });
      } else {
        const readFromSec = Math.max(0, startSec - trackOffset);
        const delayInClip = Math.max(0, trackOffset - startSec);
        const rawSliceWav = resolveSafeChildPath(tmpDir, 'personal_raw_slice.wav');
        await extractAudioClipToStereo44kWav({
          inputPath: job.personalVoicePath,
          outWavPath: rawSliceWav,
          startSec: readFromSec,
          durationSec: Math.max(2, clipDur - delayInClip + 0.5),
        });
        await processPersonalVoiceToStereo44kWav(rawSliceWav, voiceWav, {
          denoise,
          normalize,
          volumeGain: gain,
          startOffsetSec: delayInClip,
          targetDurationSec: clipDur,
        });
      }
    } else {
      const sourceSegments =
        Array.isArray(body.segments) && body.segments.length > 0 ? body.segments : job.segments;
      const overlapping = sourceSegments
        .filter((s) => s && typeof s.start === 'number' && typeof s.end === 'number')
        .filter((s) => s.end > startSec && s.start < windowEnd)
        .filter((s) => (s.text || '').trim().length > 0 || Boolean(job.segmentAudioPaths[s.id]))
        .slice(0, 3);

      const channels = Array.isArray(body.speakerChannels)
        ? body.speakerChannels.slice(0, MAX_SPEAKER_CHANNELS)
        : [];
      const customProfile = sanitizeCustomVoiceProfile(body.customVoiceProfile);
      const clips: Array<{ wavPath: string; offsetSec: number }> = [];

      for (let i = 0; i < overlapping.length; i++) {
        const seg = overlapping[i];
        const segWav = resolveSafeChildPath(tmpDir, `seg_${i}.wav`);
        const relOffset = Math.max(0, seg.start - startSec);
        const recordedPath = job.segmentAudioPaths[seg.id]?.path;

        if (recordedPath && fs.existsSync(recordedPath)) {
          await processPersonalVoiceToStereo44kWav(recordedPath, segWav, {
            denoise: Boolean(body.personalVoiceDenoise),
            normalize: Boolean(body.personalVoiceNormalize),
            volumeGain: Math.max(0.25, Math.min(2.0, Number(body.personalVoiceVolume ?? 1.0))),
            trimOuterSilence: true,
          });
          clips.push({ wavPath: segWav, offsetSec: relOffset });
          continue;
        }

        const rawText = String(seg.text || '').trim().slice(0, 420);
        if (!rawText) continue;
        const glossaryApplied = applyGlossaryToText(rawText, safeGlossary).text;
        const speakText =
          safeTargetLang === 'ka' ? normalizeGeorgianForTts(glossaryApplied).text : glossaryApplied;

        const ch = channels.find((c) => c.id === seg.channelId) || channels[0];
        const segEngine: TtsEngine = ch?.ttsEngine || engine;
        if (segEngine === 'elevenlabs' && !elevenLabsApiKey) {
          throw new Error('ElevenLabs მიქსის მოსასმენად შეიყვანეთ თქვენი ElevenLabs API გასაღები.');
        }

        const emoSpec = getEmotionSpec(seg.emotion);
        const baseRate = Number(ch?.rate ?? body.rate ?? 0) || 0;
        const basePitch = Number(ch?.pitch ?? body.pitch ?? 0) || 0;
        const effRate = Math.max(-25, Math.min(30, baseRate + (segEngine === 'elevenlabs' ? 0 : emoSpec.rateDelta)));
        const effPitch = Math.max(-22, Math.min(22, basePitch + (segEngine === 'elevenlabs' ? 0 : emoSpec.pitchDelta)));

        const segRawMp3 = resolveSafeChildPath(tmpDir, `seg_${i}_raw.mp3`);
        const segDspMp3 = resolveSafeChildPath(tmpDir, `seg_${i}_dsp.mp3`);
        const segEmoMp3 = resolveSafeChildPath(tmpDir, `seg_${i}_emo.mp3`);

        await synthesizeWithFallback({
          text: speakText,
          outMp3Path: segRawMp3,
          workDir: tmpDir,
          ttsEngine: segEngine,
          voice: String(ch?.voice || body.voice || 'ka-GE-GiorgiNeural'),
          rate: effRate,
          pitch: effPitch,
          targetLang: safeTargetLang,
          elevenLabsApiKey,
          elevenLabsSettings: ch?.elevenLabs || body.elevenLabs,
        });

        await applyVoiceProfileToMp3(
          segRawMp3,
          segDspMp3,
          segEngine === 'elevenlabs' ? undefined : ch?.voiceProfile || body.voiceProfile,
          segEngine === 'elevenlabs'
            ? undefined
            : sanitizeCustomVoiceProfile(ch?.customVoiceProfile) || customProfile,
        );

        if (segEngine !== 'elevenlabs' && seg.emotion && seg.emotion !== 'neutral') {
          await applyEmotionToMp3(segDspMp3, segEmoMp3, seg.emotion);
        } else {
          fs.copyFileSync(segDspMp3, segEmoMp3);
        }

        await convertAudioToStereo44kWav(segEmoMp3, segWav);
        clips.push({ wavPath: segWav, offsetSec: relOffset });
      }

      await composeClipVoiceCanvasWav({
        clips,
        durationSec: clipDur,
        outWavPath: voiceWav,
      });
    }

    // Prepare background slice according to chosen mixMode
    let bgWav: string | undefined;
    if (mixMode !== 'pure_georgian') {
      const candidateBgPath = resolveSafeChildPath(tmpDir, 'bg_clip.wav');
      if (mixMode === 'custom_bg_or_ai' && job.customBgPath && fs.existsSync(job.customBgPath)) {
        await extractAudioClipToStereo44kWav({
          inputPath: job.customBgPath,
          outWavPath: candidateBgPath,
          startSec,
          durationSec: clipDur,
        });
        bgWav = candidateBgPath;
      } else {
        const bgSource =
          (job.originalAudioPath && fs.existsSync(job.originalAudioPath) && job.originalAudioPath) ||
          (job.sourcePath && fs.existsSync(job.sourcePath) && job.sourcePath) ||
          '';
        if (bgSource) {
          await extractAudioClipToStereo44kWav({
            inputPath: bgSource,
            outWavPath: candidateBgPath,
            startSec,
            durationSec: clipDur,
            applyVocalSuppression: mixMode === 'keep_music_free',
            audioChannels: job.audioChannels || 2,
            vocalSuppression,
          });
          bgWav = candidateBgPath;
        }
      }
    }

    const outMp3 = resolveSafeChildPath(tmpDir, 'mix_preview.mp3');
    await mixPreviewAudioToMp3({
      voiceWavPath: voiceWav,
      bgWavPath: bgWav,
      musicVolume,
      masteringPreset,
      durationSec: clipDur,
      outMp3Path: outMp3,
    });

    const bytes = fs.readFileSync(outMp3);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.send(bytes);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : '10 წამიანი მიქსის მოსმენა ვერ მოხერხდა.',
    });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// 2a. Standalone FREE JSON-to-Audio Generator (No Video Required)
app.post('/api/audio-from-json', heavyJobLimiter, (req, res) => {
  if (countActiveJobs() >= MAX_ACTIVE_JOBS) {
    res.status(429).json({
      error: 'სერვერზე ამჟამად მაქსიმალური დავალებები სრულდება. გთხოვთ სცადოთ რამდენიმე წამში.',
    });
    return;
  }

  const body = (req.body || {}) as Partial<AudioFromJsonRequest>;
  const hasSegments = Array.isArray(body.segments) && body.segments.length > 0;
  const hasJson = typeof body.segmentsJson === 'string' && body.segmentsJson.trim().length > 0;
  const hasRawText = typeof body.rawText === 'string' && body.rawText.trim().length > 0;

  if (!hasSegments && !hasJson && !hasRawText) {
    res.status(400).json({
      error: 'ჩასვით ტექსტი ან JSON, ან ატვირთეთ .txt / .json ფაილი აუდიოს დასაგენერირებლად.',
    });
    return;
  }

  const ttsEngine: TtsEngine =
    body.ttsEngine === 'gtts' ||
    body.ttsEngine === 'gemini' ||
    body.ttsEngine === 'elevenlabs' ||
    body.ttsEngine === 'edge'
      ? body.ttsEngine
      : 'edge';

  const speakerChannels = Array.isArray(body.speakerChannels)
    ? body.speakerChannels.slice(0, MAX_SPEAKER_CHANNELS)
    : undefined;
  const usesGemini =
    ttsEngine === 'gemini' || Boolean(speakerChannels?.some((c) => !c.muted && c.ttsEngine === 'gemini'));
  const usesElevenLabs =
    ttsEngine === 'elevenlabs' ||
    Boolean(speakerChannels?.some((c) => !c.muted && c.ttsEngine === 'elevenlabs'));

  if (usesGemini && !isGeminiConfigured()) {
    res.status(400).json({
      error: 'Gemini 3.8 Flash TTS საჭიროებს GEMINI_API_KEY-ს. აირჩიეთ უფასო Edge Neural TTS.',
    });
    return;
  }

  const { apiKey: elevenLabsApiKey } = resolveElevenLabsApiKey(req.headers['x-elevenlabs-key']);
  if (usesElevenLabs && !elevenLabsApiKey) {
    res.status(400).json({
      error: 'ElevenLabs-ით აუდიოს შესაქმნელად შეიყვანეთ თქვენი ElevenLabs API გასაღები.',
    });
    return;
  }

  const timingMode: AudioTimingMode =
    body.timingMode === 'timecoded' ? 'timecoded' : 'sequential';

  const inputFormat =
    body.inputFormat === 'plain_text' || body.inputFormat === 'json' ? body.inputFormat : 'auto';

  const masteringPreset =
    body.masteringPreset === 'reels_punch' ||
    body.masteringPreset === 'podcast_warm' ||
    body.masteringPreset === 'raw_none' ||
    body.masteringPreset === 'broadcast_14'
      ? body.masteringPreset
      : 'broadcast_14';

  const safeTargetLang: TargetLanguageCode = isValidTargetLanguage(body.targetLang)
    ? body.targetLang
    : 'ka';

  const title = String(body.title || 'ტექსტი / JSON აუდიო').trim().slice(0, 120);
  const job = createJob(title, safeTargetLang);
  job.isAudioOnly = true;

  // Optional chunked background music track
  const bgUploadId = typeof body.bgAudioUploadId === 'string' ? body.bgAudioUploadId.trim() : '';
  if (bgUploadId) {
    try {
      const consumed = consumeCompletedChunkedUpload(bgUploadId, 'bg_audio');
      const ext = consumed.ext || '.mp3';
      const dest = resolveSafeChildPath(job.dir, `custom_bg_audio${ext}`);
      fs.renameSync(consumed.path, dest);
      job.customBgPath = dest;
      job.customBgName = consumed.filename;
      addJobLog(job, `დამატებულია ფონური მუსიკა: ${consumed.filename}`);
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'ატვირთული ფონური მუსიკა ვერ მოიძებნა. გთხოვთ სცადოთ თავიდან.',
      });
      return;
    }
  }

  const parsedMusicVol = Number(body.musicVolume);
  const safeMusicVolume = Number.isFinite(parsedMusicVol)
    ? Math.max(0.02, Math.min(1.0, parsedMusicVol))
    : 0.2;

  const audioReq: AudioFromJsonRequest = {
    segments: hasSegments ? body.segments : undefined,
    segmentsJson: hasJson ? body.segmentsJson : undefined,
    inputFormat,
    rawText: hasRawText ? body.rawText : undefined,
    timingMode,
    pauseBetweenMs: Math.max(150, Math.min(2500, Number(body.pauseBetweenMs ?? 400))),
    maxAtempo: Number(body.maxAtempo ?? 1.3),
    minGap: Number(body.minGap ?? 0.08),
    trimInternalPauses: Boolean(body.trimInternalPauses),
    speakerChannels,
    elevenLabs: body.elevenLabs,
    ttsEngine,
    voice: String(body.voice || 'ka-GE-GiorgiNeural'),
    rate: Number(body.rate) || 0,
    pitch: Number(body.pitch) || 0,
    title,
    targetLang: safeTargetLang,
    musicVolume: safeMusicVolume,
    masteringPreset,
    glossaryRules: sanitizeGlossaryRules(body.glossaryRules),
  };

  void runAudioOnlyPipeline(job, audioReq, elevenLabsApiKey || undefined);
  res.json({ ok: true, jobId: job.id, status: 'rendering' });
});

// 2a-bis. Translate JSON Segments into any Target Language via Gemini AI
app.post('/api/translate-segments', aiLimiter, async (req, res) => {
  const { segments, targetLang } = (req.body || {}) as {
    segments?: Segment[];
    targetLang?: TargetLanguageCode;
  };

  if (!Array.isArray(segments) || segments.length === 0) {
    res.status(400).json({ error: 'გთხოვთ გადასცეთ სეგმენტების სია სათარგმნად.' });
    return;
  }

  if (!isGeminiConfigured()) {
    res.status(400).json({
      error:
        'GEMINI_API_KEY არ არის კონფიგურირებული სერვერზე. შეგიძლიათ ჩასვათ უკვე ნათარგმნი JSON უფასო გახმოვანებისთვის.',
    });
    return;
  }

  const safeTargetLang: TargetLanguageCode = isValidTargetLanguage(targetLang) ? targetLang : 'ka';

  try {
    const translated = await translateSegmentsWithGemini(segments.slice(0, 250), safeTargetLang);
    res.json({ ok: true, targetLang: safeTargetLang, segments: translated });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'სეგმენტების თარგმნა ვერ მოხერხდა.',
    });
  }
});

// 2b. Inspect YouTube / Social Channel or Playlist Metadata (No Download)
app.post('/api/channel-inspect', aiLimiter, async (req, res) => {
  const { url, limit } = (req.body || {}) as { url?: string; limit?: number };
  const cleanUrl = String(url || '').trim();
  if (!cleanUrl) {
    res.status(400).json({ error: 'გთხოვთ მიუთითოთ YouTube არხის ან ფლეილისტის ბმული.' });
    return;
  }

  try {
    const info = await inspectChannelWithYtDlp(cleanUrl, Number(limit) || 18);
    res.json({
      ok: true,
      ...info,
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'არხის სკანირება ვერ მოხერხდა.',
    });
  }
});

// 2b. Chunked Upload Endpoints (bypasses Cloud Run 32 MiB HTTP/1.1 request body limit up to 500 MiB)
app.post('/api/upload/init', uploadChunkLimiter, (req, res) => {
  try {
    const body = (req.body || {}) as {
      filename?: string;
      mimeType?: string;
      totalSize?: number;
      chunkSize?: number;
      kind?: string;
    };
    const kind: ChunkedUploadKind =
      body.kind === 'bg_audio'
        ? 'bg_audio'
        : body.kind === 'audio_source'
          ? 'audio_source'
          : 'video';
    const session = createChunkedUploadSession({
      filename: String(
        body.filename || (kind === 'bg_audio' || kind === 'audio_source' ? 'audio.mp3' : 'video.mp4'),
      ),
      mimeType: typeof body.mimeType === 'string' ? body.mimeType : undefined,
      totalSize: Number(body.totalSize),
      chunkSize: body.chunkSize !== undefined ? Number(body.chunkSize) : undefined,
      kind,
    });
    res.json({ ok: true, ...session });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'ატვირთვის ინიციალიზაცია ვერ მოხერხდა.',
    });
  }
});

app.put(
  '/api/upload/:uploadId/chunk',
  uploadChunkLimiter,
  express.raw({ type: ['application/octet-stream', '*/*'], limit: '16mb' }),
  (req, res) => {
    try {
      const uploadId = String(req.params.uploadId || '');
      const indexParam = req.query.index ?? req.headers['x-chunk-index'];
      const chunkIndex = Number(Array.isArray(indexParam) ? indexParam[0] : indexParam);
      if (!Buffer.isBuffer(req.body)) {
        res.status(400).json({ error: 'არასწორი ნაწილის ფორმატი (მოსალოდნელია ბინარული ნაკადი).' });
        return;
      }
      const result = writeChunkPart(uploadId, chunkIndex, req.body);
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'ფაილის ნაწილის შენახვა ვერ მოხერხდა.',
      });
    }
  },
);

app.post('/api/upload/:uploadId/complete', uploadChunkLimiter, async (req, res) => {
  try {
    const uploadId = String(req.params.uploadId || '');
    const result = await finalizeChunkedUpload(uploadId);
    res.json(result);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'ატვირთული ფაილის აწყობა ვერ მოხერხდა.',
    });
  }
});

app.delete('/api/upload/:uploadId', uploadChunkLimiter, (req, res) => {
  const uploadId = String(req.params.uploadId || '');
  const removed = abortChunkedUpload(uploadId);
  res.json({ ok: true, removed });
});

// 3. Prepare Job (Video Download / Upload / Chunked UploadId + JSON Parse OR Gemini AI Auto-Translate)
app.post(
  '/api/prepare',
  heavyJobLimiter,
  upload.fields([
    { name: 'video', maxCount: 1 },
    { name: 'cookies', maxCount: 1 },
    { name: 'segmentsFile', maxCount: 1 },
  ]),
  (req, res) => {
    const files = (req.files || {}) as Record<string, Express.Multer.File[]>;
    const videoFile = files.video?.[0];
    const cookiesFile = files.cookies?.[0];
    const segmentsFile = files.segmentsFile?.[0];

    const body = (req.body || {}) as Record<string, string | undefined>;
    const videoUploadId = body.videoUploadId?.trim() || '';

    const cleanupFiles = () => {
      if (videoFile) fs.rmSync(videoFile.path, { force: true });
      if (cookiesFile) fs.rmSync(cookiesFile.path, { force: true });
      if (segmentsFile) fs.rmSync(segmentsFile.path, { force: true });
    };

    if (countActiveJobs() >= MAX_ACTIVE_JOBS) {
      cleanupFiles();
      res.status(429).json({
        error: 'სერვერზე ამჟამად მაქსიმალური დავალებები სრულდება. გთხოვთ სცადოთ რამდენიმე წამში.',
      });
      return;
    }

    const url = body.url?.trim() || '';
    const mode: PrepareMode =
      body.mode === 'ai_auto'
        ? 'ai_auto'
        : body.mode === 'personal_voice'
          ? 'personal_voice'
          : 'json_direct';
    const sourceLang = body.sourceLang?.trim() || 'auto';
    const targetLang: TargetLanguageCode = isValidTargetLanguage(body.targetLang?.trim())
      ? (body.targetLang!.trim() as TargetLanguageCode)
      : 'ka';
    const model = body.model?.trim() || 'gemini-helium';

    let segmentsJsonRaw = body.segmentsJson || '';
    if (segmentsFile && fs.existsSync(segmentsFile.path)) {
      try {
        segmentsJsonRaw = fs.readFileSync(segmentsFile.path, 'utf8');
      } finally {
        fs.rmSync(segmentsFile.path, { force: true });
      }
    }

    if (!videoFile && !videoUploadId && !url) {
      if (cookiesFile) fs.rmSync(cookiesFile.path, { force: true });
      res.status(400).json({
        error: 'გთხოვთ მიუთითოთ ვიდეოს ბმული ან ატვირთოთ ლოკალური ვიდეო ფაილი.',
      });
      return;
    }

    if (mode === 'json_direct' && !segmentsJsonRaw.trim()) {
      if (videoFile) fs.rmSync(videoFile.path, { force: true });
      if (cookiesFile) fs.rmSync(cookiesFile.path, { force: true });
      res.status(400).json({
        error: 'ჩასვით Gemini-ს ჩატში მომზადებული JSON თარგმანი ან ატვირთეთ .json ფაილი.',
      });
      return;
    }

    if (mode === 'ai_auto' && !isGeminiConfigured()) {
      if (videoFile) fs.rmSync(videoFile.path, { force: true });
      if (cookiesFile) fs.rmSync(cookiesFile.path, { force: true });
      res.status(400).json({
        error:
          'GEMINI_API_KEY არ არის კონფიგურირებული სერვერზე. შეგიძლიათ უფასოდ გამოიყენოთ „მზა JSON — Gemini-ს ჩატიდან“ რეჟიმი.',
      });
      return;
    }

    let uploadedVideoPath = videoFile?.path;
    let uploadedVideoExt = videoFile ? path.extname(videoFile.originalname) || '.mp4' : undefined;
    let sourceName = videoFile?.originalname || url;
    let forceAudioOnly = body.audioOnly === 'true' || body.audioOnly === '1';

    if (!uploadedVideoPath && videoUploadId) {
      try {
        const consumed = consumeCompletedChunkedUpload(videoUploadId, ['video', 'audio_source']);
        uploadedVideoPath = consumed.path;
        uploadedVideoExt = consumed.ext;
        sourceName = consumed.filename;
        if (consumed.kind === 'audio_source') {
          forceAudioOnly = true;
        }
      } catch (err) {
        if (cookiesFile) fs.rmSync(cookiesFile.path, { force: true });
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'ატვირთული ფაილი ვერ მოიძებნა. გთხოვთ სცადოთ ხელახლა.',
        });
        return;
      }
    }

    const job = createJob(sourceName, targetLang);
    if (forceAudioOnly) {
      job.isAudioOnly = true;
    }

    // Launch background pipeline without blocking the HTTP response
    void runPreparePipeline(job, {
      url: url || undefined,
      uploadedVideoPath,
      uploadedVideoExt,
      cookiesPath: cookiesFile?.path,
      mode,
      segmentsJsonRaw,
      sourceLang,
      targetLang,
      model,
      forceAudioOnly,
    });

    res.json({ jobId: job.id, status: job.status });
  },
);

// 4. Optional Clean Instrumental / Background Music Upload (Mode 3) — supports direct multipart OR chunked bgUploadId
app.post('/api/upload-bg/:jobId', upload.single('bgAudio'), (req, res) => {
  const jobId = String(req.params.jobId || '');
  const file = req.file;
  const body = (req.body || {}) as Record<string, string | undefined>;
  const bgUploadId = body.bgUploadId?.trim() || '';

  if (!isSafeJobId(jobId)) {
    if (file) fs.rmSync(file.path, { force: true });
    res.status(400).json({ error: 'დავალების იდენტიფიკატორი არასწორია.' });
    return;
  }

  const job = getJob(jobId);
  if (!job) {
    if (file) fs.rmSync(file.path, { force: true });
    res.status(404).json({ error: 'დავალება ვერ მოიძებნა ან ვადა გაუვიდა.' });
    return;
  }

  let srcPath: string | undefined;
  let originalName = '';
  let ext = '.mp3';

  if (file) {
    srcPath = file.path;
    originalName = file.originalname;
    ext = (path.extname(file.originalname) || '.mp3').replace(/[^a-z0-9.]/gi, '') || '.mp3';
  } else if (bgUploadId) {
    try {
      const consumed = consumeCompletedChunkedUpload(bgUploadId, 'bg_audio');
      srcPath = consumed.path;
      originalName = consumed.filename;
      ext = consumed.ext || '.mp3';
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? err.message
            : 'ატვირთული ფონური აუდიო ვერ მოიძებნა. სცადეთ თავიდან.',
      });
      return;
    }
  } else {
    res.status(400).json({ error: 'გთხოვთ აირჩიოთ ფონური ინსტრუმენტალის აუდიო ფაილი.' });
    return;
  }

  const dest = resolveSafeChildPath(job.dir, `custom_bg_audio${ext}`);
  fs.renameSync(srcPath, dest);

  job.customBgPath = dest;
  job.customBgName = originalName;
  addJobLog(job, `ატვირთულია სუფთა ფონური ტრეკი: ${originalName}`);

  res.json({
    ok: true,
    customBgName: job.customBgName,
  });
});

const ALLOWED_PERSONAL_AUDIO_EXTS = new Set([
  '.mp3',
  '.wav',
  '.m4a',
  '.webm',
  '.ogg',
  '.opus',
  '.aac',
  '.flac',
  '.mp4',
]);

function sanitizeAudioExt(filename: string | undefined, mimetype: string | undefined): string {
  const rawExt = path.extname(String(filename || '')).toLowerCase().replace(/[^a-z0-9.]/g, '');
  if (ALLOWED_PERSONAL_AUDIO_EXTS.has(rawExt)) return rawExt;
  const mt = String(mimetype || '').toLowerCase();
  if (mt.includes('wav')) return '.wav';
  if (mt.includes('mpeg') || mt.includes('mp3')) return '.mp3';
  if (mt.includes('mp4') || mt.includes('m4a') || mt.includes('aac')) return '.m4a';
  if (mt.includes('ogg') || mt.includes('opus')) return '.ogg';
  return '.webm';
}

function contentTypeForAudioExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case '.mp3':
      return 'audio/mpeg';
    case '.wav':
      return 'audio/wav';
    case '.m4a':
    case '.aac':
    case '.mp4':
      return 'audio/mp4';
    case '.ogg':
    case '.opus':
      return 'audio/ogg';
    case '.flac':
      return 'audio/flac';
    default:
      return 'audio/webm';
  }
}

// 4b. Upload or Replace Full Personal Voiceover Track (Mic Recording or Audio File)
app.post('/api/jobs/:jobId/personal-voice', upload.single('audio'), async (req, res) => {
  const jobId = String(req.params.jobId || '').trim();
  const file = req.file;
  if (!isSafeJobId(jobId)) {
    if (file) fs.rmSync(file.path, { force: true });
    res.status(400).json({ error: 'დავალების იდენტიფიკატორი არასწორია.' });
    return;
  }
  const job = getJob(jobId);
  if (!job) {
    if (file) fs.rmSync(file.path, { force: true });
    res.status(404).json({ error: 'დავალება ვერ მოიძებნა ან ვადა გაუვიდა.' });
    return;
  }
  if (!file || !fs.existsSync(file.path) || file.size < 128) {
    if (file) fs.rmSync(file.path, { force: true });
    res.status(400).json({ error: 'გთხოვთ ატვირთოთ ან ჩაწეროთ ვალიდური აუდიო ფაილი.' });
    return;
  }

  const ext = sanitizeAudioExt(file.originalname, file.mimetype);
  const dest = resolveSafeChildPath(job.dir, `personal_voice_track${ext}`);
  try {
    // Remove previous personal voice file if extension changed
    if (job.personalVoicePath && job.personalVoicePath !== dest) {
      fs.rmSync(job.personalVoicePath, { force: true });
    }
    fs.renameSync(file.path, dest);

    const probed = await probeMedia(dest).catch(() => null);
    if (!probed || (!probed.hasAudio && probed.duration <= 0)) {
      fs.rmSync(dest, { force: true });
      res.status(400).json({ error: 'ატვირთულ ფაილში აუდიო ნაკადი ვერ მოიძებნა.' });
      return;
    }

    const displayName = (String(req.body?.name || file.originalname || 'პირადი ხმა').trim()).slice(0, 120);
    job.personalVoicePath = dest;
    job.personalVoiceName = displayName;
    job.personalVoiceDuration = Number((probed.duration || 0).toFixed(2));
    addJobLog(job, `მიბმულია პირადი ხმის ბილიკი: ${displayName} (${job.personalVoiceDuration} წმ).`);

    res.json({
      ok: true,
      hasPersonalVoice: true,
      personalVoiceName: job.personalVoiceName,
      personalVoiceDuration: job.personalVoiceDuration,
    });
  } catch (err) {
    fs.rmSync(file.path, { force: true });
    res.status(500).json({
      error: err instanceof Error ? err.message : 'პირადი ხმის ატვირთვა ვერ მოხერხდა.',
    });
  }
});

app.delete('/api/jobs/:jobId/personal-voice', (req, res) => {
  const jobId = String(req.params.jobId || '').trim();
  if (!isSafeJobId(jobId)) {
    res.status(400).json({ error: 'დავალების იდენტიფიკატორი არასწორია.' });
    return;
  }
  const job = getJob(jobId);
  if (!job) {
    res.status(404).json({ error: 'დავალება ვერ მოიძებნა ან ვადა გაუვიდა.' });
    return;
  }
  if (job.personalVoicePath) {
    fs.rmSync(job.personalVoicePath, { force: true });
  }
  job.personalVoicePath = undefined;
  job.personalVoiceName = undefined;
  job.personalVoiceDuration = undefined;
  addJobLog(job, 'მთლიანი პირადი ხმის ბილიკი წაიშალა.');
  res.json({ ok: true });
});

// 4c. Upload, Preview, or Delete Per-Segment Personal Voice Recording
app.post(
  '/api/jobs/:jobId/segment-audio/:segmentId',
  smallAudioUpload.single('audio'),
  async (req, res) => {
    const jobId = String(req.params.jobId || '').trim();
    const segmentId = Number(req.params.segmentId);
    const file = req.file;
    if (!isSafeJobId(jobId) || !Number.isInteger(segmentId) || segmentId <= 0 || segmentId > 50000) {
      if (file) fs.rmSync(file.path, { force: true });
      res.status(400).json({ error: 'დავალების ან სეგმენტის იდენტიფიკატორი არასწორია.' });
      return;
    }
    const job = getJob(jobId);
    if (!job) {
      if (file) fs.rmSync(file.path, { force: true });
      res.status(404).json({ error: 'დავალება ვერ მოიძებნა ან ვადა გაუვიდა.' });
      return;
    }
    if (!file || !fs.existsSync(file.path) || file.size < 128) {
      if (file) fs.rmSync(file.path, { force: true });
      res.status(400).json({ error: 'გთხოვთ ატვირთოთ ან ჩაწეროთ ვალიდური ხმის ჩანაწერი.' });
      return;
    }

    const segDir = resolveSafeChildPath(job.dir, 'segment_recordings');
    fs.mkdirSync(segDir, { recursive: true });
    const ext = sanitizeAudioExt(file.originalname, file.mimetype);
    const dest = resolveSafeChildPath(segDir, `seg_${segmentId}${ext}`);
    try {
      const prev = job.segmentAudioPaths[segmentId];
      if (prev?.path && prev.path !== dest) {
        fs.rmSync(prev.path, { force: true });
      }
      fs.renameSync(file.path, dest);

      const probed = await probeMedia(dest).catch(() => null);
      if (!probed || (!probed.hasAudio && probed.duration <= 0)) {
        fs.rmSync(dest, { force: true });
        res.status(400).json({ error: 'ჩანაწერში აუდიო ნაკადი ვერ მოიძებნა.' });
        return;
      }

      const displayName = (String(req.body?.name || file.originalname || `ფრაზა #${segmentId}`).trim()).slice(0, 120);
      const durationSec = Number((probed.duration || 0).toFixed(2));
      const uploadedAtMs = Date.now();
      job.segmentAudioPaths[segmentId] = {
        path: dest,
        name: displayName,
        durationSec,
        uploadedAtMs,
      };
      addJobLog(job, `ფრაზა #${segmentId}: მიბმულია პირადი ხმის ჩანაწერი (${durationSec} წმ).`);

      res.json({
        ok: true,
        segmentId,
        recording: { durationSec, name: displayName, uploadedAtMs },
      });
    } catch (err) {
      fs.rmSync(file.path, { force: true });
      res.status(500).json({
        error: err instanceof Error ? err.message : 'ფრაზის ჩანაწერის შენახვა ვერ მოხერხდა.',
      });
    }
  },
);

app.get('/api/jobs/:jobId/segment-audio/:segmentId', (req, res) => {
  const jobId = String(req.params.jobId || '').trim();
  const segmentId = Number(req.params.segmentId);
  if (!isSafeJobId(jobId) || !Number.isInteger(segmentId) || segmentId <= 0) {
    res.status(400).json({ error: 'არასწორი მოთხოვნა.' });
    return;
  }
  const job = getJob(jobId);
  const rec = job?.segmentAudioPaths?.[segmentId];
  if (!rec || !fs.existsSync(rec.path)) {
    res.status(404).json({ error: 'ფრაზის ჩანაწერი ვერ მოიძებნა.' });
    return;
  }
  const ext = path.extname(rec.path);
  res.setHeader('Content-Type', contentTypeForAudioExt(ext));
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(rec.path);
});

app.delete('/api/jobs/:jobId/segment-audio/:segmentId', (req, res) => {
  const jobId = String(req.params.jobId || '').trim();
  const segmentId = Number(req.params.segmentId);
  if (!isSafeJobId(jobId) || !Number.isInteger(segmentId) || segmentId <= 0) {
    res.status(400).json({ error: 'არასწორი მოთხოვნა.' });
    return;
  }
  const job = getJob(jobId);
  if (!job) {
    res.status(404).json({ error: 'დავალება ვერ მოიძებნა ან ვადა გაუვიდა.' });
    return;
  }
  const rec = job.segmentAudioPaths[segmentId];
  if (rec?.path) {
    fs.rmSync(rec.path, { force: true });
  }
  delete job.segmentAudioPaths[segmentId];
  addJobLog(job, `ფრაზა #${segmentId}: პირადი ჩანაწერი წაიშალა (დაუბრუნდა TTS-ს).`);
  res.json({ ok: true, segmentId });
});

// 4c. Video Branding Assets (Corner Watermark Logo + Intro / Outro Clips)
function detectSafeImageExt(filePath: string): '.png' | '.jpg' | '.webp' | null {
  try {
    const fd = fs.openSync(filePath, 'r');
    const head = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, head, 0, 12, 0);
    fs.closeSync(fd);
    if (bytesRead >= 8 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) {
      return '.png';
    }
    if (bytesRead >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) {
      return '.jpg';
    }
    if (
      bytesRead >= 12 &&
      head.subarray(0, 4).toString('ascii') === 'RIFF' &&
      head.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return '.webp';
    }
  } catch {
    return null;
  }
  return null;
}

function sanitizeVideoExt(originalName: string): '.mp4' | '.mov' | '.webm' | '.mkv' | '.m4v' {
  const ext = path.extname(originalName || '').toLowerCase();
  if (ext === '.mov' || ext === '.webm' || ext === '.mkv' || ext === '.m4v') return ext;
  return '.mp4';
}

app.post(
  '/api/jobs/:jobId/branding/:kind',
  heavyJobLimiter,
  upload.single('file'),
  async (req, res) => {
    const file = req.file;
    const jobId = String(req.params.jobId || '').trim();
    const kind = String(req.params.kind || '').trim();

    if (!isSafeJobId(jobId)) {
      if (file) fs.rmSync(file.path, { force: true });
      res.status(400).json({ error: 'დავალების იდენტიფიკატორი არასწორია.' });
      return;
    }
    if (kind !== 'watermark' && kind !== 'intro' && kind !== 'outro') {
      if (file) fs.rmSync(file.path, { force: true });
      res.status(400).json({ error: 'ბრენდინგის ტიპი არასწორია (watermark, intro ან outro).' });
      return;
    }
    const job = getJob(jobId);
    if (!job) {
      if (file) fs.rmSync(file.path, { force: true });
      res.status(404).json({ error: 'დავალება ვერ მოიძებნა ან ვადა გაუვიდა.' });
      return;
    }
    if (!file || file.size <= 0) {
      if (file) fs.rmSync(file.path, { force: true });
      res.status(400).json({ error: 'გთხოვთ ატვირთოთ ვალიდური ფაილი.' });
      return;
    }

    const displayName = String(file.originalname || kind).trim().slice(0, 120);

    try {
      if (kind === 'watermark') {
        if (file.size > 8 * 1024 * 1024) {
          fs.rmSync(file.path, { force: true });
          res.status(400).json({ error: 'ლოგოს ფაილი არ უნდა აღემატებოდეს 8 მბ-ს.' });
          return;
        }
        const imgExt = detectSafeImageExt(file.path);
        if (!imgExt) {
          fs.rmSync(file.path, { force: true });
          res.status(400).json({ error: 'ლოგოსთვის მხარდაჭერილია მხოლოდ PNG, JPG ან WebP სურათი.' });
          return;
        }
        const dest = resolveSafeChildPath(job.dir, `brand_watermark${imgExt}`);
        if (job.watermarkPath && job.watermarkPath !== dest) {
          fs.rmSync(job.watermarkPath, { force: true });
        }
        fs.renameSync(file.path, dest);
        job.watermarkPath = dest;
        job.watermarkName = displayName;
        addJobLog(job, `დაემატა არხის ლოგო (Watermark): ${displayName}`);
        res.json({ ok: true, kind, name: displayName, job: serializeJobStatus(job) });
        return;
      }

      // Intro / Outro video clip
      if (file.size > 120 * 1024 * 1024) {
        fs.rmSync(file.path, { force: true });
        res.status(400).json({ error: 'ინტრო/აუტრო კლიპი არ უნდა აღემატებოდეს 120 მბ-ს.' });
        return;
      }
      const vidExt = sanitizeVideoExt(file.originalname);
      const dest = resolveSafeChildPath(job.dir, `brand_${kind}${vidExt}`);
      const prevPath = kind === 'intro' ? job.introVideoPath : job.outroVideoPath;
      if (prevPath && prevPath !== dest) {
        fs.rmSync(prevPath, { force: true });
      }
      fs.renameSync(file.path, dest);

      const probed = await probeMedia(dest).catch(() => null);
      if (!probed || !probed.hasVideo || probed.duration <= 0) {
        fs.rmSync(dest, { force: true });
        res.status(400).json({ error: 'ატვირთულ ფაილში ვალიდური ვიდეო ნაკადი ვერ მოიძებნა.' });
        return;
      }
      if (probed.duration > 60) {
        fs.rmSync(dest, { force: true });
        res.status(400).json({ error: 'ინტრო/აუტრო კლიპის ხანგრძლივობა მაქსიმუმ 60 წამი უნდა იყოს.' });
        return;
      }

      if (kind === 'intro') {
        job.introVideoPath = dest;
        job.introVideoName = displayName;
        addJobLog(job, `მიბმულია ინტრო კლიპი: ${displayName} (${probed.duration.toFixed(1)} წმ).`);
      } else {
        job.outroVideoPath = dest;
        job.outroVideoName = displayName;
        addJobLog(job, `მიბმულია აუტრო კლიპი: ${displayName} (${probed.duration.toFixed(1)} წმ).`);
      }
      res.json({ ok: true, kind, name: displayName, durationSec: probed.duration, job: serializeJobStatus(job) });
    } catch (err) {
      fs.rmSync(file.path, { force: true });
      res.status(500).json({
        error: err instanceof Error ? err.message : 'ბრენდინგის ფაილის შენახვა ვერ მოხერხდა.',
      });
    }
  },
);

app.delete('/api/jobs/:jobId/branding/:kind', (req, res) => {
  const jobId = String(req.params.jobId || '').trim();
  const kind = String(req.params.kind || '').trim();
  if (!isSafeJobId(jobId) || (kind !== 'watermark' && kind !== 'intro' && kind !== 'outro')) {
    res.status(400).json({ error: 'არასწორი მოთხოვნა.' });
    return;
  }
  const job = getJob(jobId);
  if (!job) {
    res.status(404).json({ error: 'დავალება ვერ მოიძებნა ან ვადა გაუვიდა.' });
    return;
  }
  if (kind === 'watermark') {
    if (job.watermarkPath) fs.rmSync(job.watermarkPath, { force: true });
    job.watermarkPath = undefined;
    job.watermarkName = undefined;
  } else if (kind === 'intro') {
    if (job.introVideoPath) fs.rmSync(job.introVideoPath, { force: true });
    job.introVideoPath = undefined;
    job.introVideoName = undefined;
  } else {
    if (job.outroVideoPath) fs.rmSync(job.outroVideoPath, { force: true });
    job.outroVideoPath = undefined;
    job.outroVideoName = undefined;
  }
  res.json({ ok: true, kind, job: serializeJobStatus(job) });
});

// 5. Render Multi-Language TTS + Sync + Vocal Suppression / Sidechain Ducking + MP4 Mux
app.post('/api/render', heavyJobLimiter, (req, res) => {
  if (countActiveJobs() >= MAX_ACTIVE_JOBS) {
    res.status(429).json({
      error: 'სერვერზე ამჟამად მაქსიმალური დავალებები სრულდება. გთხოვთ სცადოთ რამდენიმე წამში.',
    });
    return;
  }

  const body = req.body as Partial<RenderRequest>;
  const jobId = String(body.jobId || '');

  if (!isSafeJobId(jobId)) {
    res.status(400).json({ error: 'დავალების იდენტიფიკატორი არასწორია.' });
    return;
  }

  const job = getJob(jobId);
  if (!job) {
    res.status(404).json({ error: 'დავალება ვერ მოიძებნა ან ვადა გაუვიდა.' });
    return;
  }

  if (job.status === 'processing' || job.status === 'rendering') {
    res.status(409).json({ error: 'დავალება უკვე დამუშავების პროცესშია. დაელოდეთ დასრულებას.' });
    return;
  }

  const ttsEngine: TtsEngine =
    body.ttsEngine === 'gtts' ||
    body.ttsEngine === 'gemini' ||
    body.ttsEngine === 'elevenlabs' ||
    body.ttsEngine === 'edge'
      ? body.ttsEngine
      : 'edge';

  const voiceSourceMode = body.voiceSourceMode === 'personal_track' ? 'personal_track' : 'segments';
  const reqSegments = Array.isArray(body.segments) ? body.segments : job.segments;
  const allSegmentsHavePersonalVoice =
    reqSegments.length > 0 &&
    reqSegments.every((s) => {
      const id = Number(s?.id);
      return Number.isInteger(id) && Boolean(job.segmentAudioPaths?.[id]?.path && fs.existsSync(job.segmentAudioPaths[id].path));
    });

  const speakerChannels = Array.isArray(body.speakerChannels)
    ? body.speakerChannels.slice(0, MAX_SPEAKER_CHANNELS)
    : undefined;
  const usesGemini =
    voiceSourceMode !== 'personal_track' &&
    !allSegmentsHavePersonalVoice &&
    (ttsEngine === 'gemini' || Boolean(speakerChannels?.some((c) => !c.muted && c.ttsEngine === 'gemini')));
  const usesElevenLabs =
    voiceSourceMode !== 'personal_track' &&
    !allSegmentsHavePersonalVoice &&
    (ttsEngine === 'elevenlabs' ||
      Boolean(speakerChannels?.some((c) => !c.muted && c.ttsEngine === 'elevenlabs')));

  if (usesGemini && !isGeminiConfigured()) {
    res.status(400).json({
      error:
        'Gemini 3.8 Flash TTS საჭიროებს GEMINI_API_KEY-ს. აირჩიეთ უფასო Microsoft Edge Neural TTS.',
    });
    return;
  }

  const { apiKey: elevenLabsApiKey } = resolveElevenLabsApiKey(req.headers['x-elevenlabs-key']);
  if (usesElevenLabs && !elevenLabsApiKey) {
    res.status(400).json({
      error: 'ElevenLabs-ით გახმოვანებისთვის შეიყვანეთ თქვენი ElevenLabs API გასაღები მიქსერში.',
    });
    return;
  }

  const mixMode: MixMode =
    body.mixMode === 'pure_georgian' ||
    body.mixMode === 'duck_original' ||
    body.mixMode === 'custom_bg_or_ai' ||
    body.mixMode === 'keep_music_free'
      ? body.mixMode
      : 'keep_music_free';

  const renderReq: RenderRequest = {
    jobId,
    segments: reqSegments,
    ttsEngine,
    voice: String(body.voice || 'ka-GE-GiorgiNeural'),
    rate: Number(body.rate) || 0,
    pitch: Number(body.pitch) || 0,
    speakerChannels,
    elevenLabs: body.elevenLabs,
    mixMode,
    musicVolume: Number(body.musicVolume ?? 0.55),
    vocalSuppression: Number(body.vocalSuppression ?? 0.04),
    maxAtempo: Math.max(1.0, Math.min(1.8, Number(body.maxAtempo ?? 1.45))),
    strictSync: body.strictSync !== false,
    minGap: Math.max(0.02, Math.min(0.45, Number(body.minGap ?? 0.08))),
    aiFitDuration: Boolean(body.aiFitDuration ?? false),
    aiFitMeasureMode:
      body.aiFitMeasureMode === 'fast_chars' ||
      body.aiFitMeasureMode === 'active_tts' ||
      body.aiFitMeasureMode === 'edge_tts'
        ? body.aiFitMeasureMode
        : 'edge_tts',
    embedSubtitles: Boolean(body.embedSubtitles ?? true),
    audioOnly: Boolean(body.audioOnly || job.isAudioOnly),
    audioFlowMode:
      body.audioFlowMode === 'cap_pauses' ||
      body.audioFlowMode === 'continuous' ||
      body.audioFlowMode === 'original'
        ? body.audioFlowMode
        : undefined,
    maxPauseSec:
      body.maxPauseSec !== undefined && Number.isFinite(Number(body.maxPauseSec))
        ? Math.max(0.15, Math.min(3.0, Number(body.maxPauseSec)))
        : undefined,
    trimInternalPauses:
      typeof body.trimInternalPauses === 'boolean' ? body.trimInternalPauses : undefined,
    masteringPreset: ((): MasteringPresetId => {
      const m = body.masteringPreset;
      if (m === 'reels_punch' || m === 'podcast_warm' || m === 'raw_none' || m === 'broadcast_14') {
        return m;
      }
      return 'broadcast_14';
    })(),
    targetLang: isValidTargetLanguage(body.targetLang) ? body.targetLang : job.targetLang || 'ka',
    glossaryRules: sanitizeGlossaryRules(body.glossaryRules),
    voiceSourceMode,
    personalVoiceOffsetSec: Math.max(0, Math.min(36000, Number(body.personalVoiceOffsetSec ?? 0) || 0)),
    personalVoiceVolume: Math.max(0.25, Math.min(2.0, Number(body.personalVoiceVolume ?? 1.0) || 1.0)),
    personalVoiceDenoise: body.personalVoiceDenoise !== false,
    personalVoiceNormalize: body.personalVoiceNormalize !== false,
    watermarkPosition: ((): WatermarkPosition => {
      const p = body.watermarkPosition;
      if (p === 'top_left' || p === 'bottom_right' || p === 'bottom_left') return p;
      return 'top_right';
    })(),
    watermarkOpacity: Math.max(0.15, Math.min(1, Number(body.watermarkOpacity ?? 0.85) || 0.85)),
    watermarkScale: Math.max(0.06, Math.min(0.28, Number(body.watermarkScale ?? 0.13) || 0.13)),
  };

  if (renderReq.audioOnly) {
    job.isAudioOnly = true;
  }

  void runRenderPipeline(job, renderReq, elevenLabsApiKey || undefined);
  res.json({ ok: true, jobId: job.id, status: 'rendering' });
});

// 6. Poll Job Status
app.get('/api/status/:jobId', (req, res) => {
  const jobId = String(req.params.jobId || '');
  if (!isSafeJobId(jobId)) {
    res.status(400).json({ error: 'დავალების იდენტიფიკატორი არასწორია.' });
    return;
  }
  const job = getJob(jobId);
  if (!job) {
    res.status(404).json({ error: 'დავალება ვერ მოიძებნა ან ვადა გაუვიდა.' });
    return;
  }
  res.json(serializeJobStatus(job));
});

// 7. Serve Media & Export Files with 4 MiB Bounded HTTP 206 Streaming (Cloud Run 32 MiB Safe) + Disk Fallback
const FILE_JOB_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const MAX_STREAM_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MiB per 206 chunk (8x below Cloud Run's 32 MiB HTTP/1.1 limit)
const BENIGN_STREAM_ERROR_CODES = new Set([
  'ECONNABORTED',
  'EPIPE',
  'ECONNRESET',
  'ERR_STREAM_PREMATURE_CLOSE',
]);

app.get('/api/file/:jobId/:kind', async (req, res) => {
  try {
    const jobId = String(req.params.jobId || '').trim();
    const kind = String(req.params.kind || '').trim();

    if (!FILE_JOB_ID_REGEX.test(jobId)) {
      res.status(400).json({ error: 'დავალების იდენტიფიკატორი არასწორია.' });
      return;
    }

    const jobDir = resolveSafeChildPath(JOBS_ROOT, jobId);
    const job = getJob(jobId);
    const langTag = job && isValidTargetLanguage(job.targetLang) ? job.targetLang : 'ka';

    let filePath: string | undefined;
    let downloadName: string;
    let contentType: string;

    const findFirstExistingInJobDir = (candidates: string[]): string | undefined => {
      for (const name of candidates) {
        const candidatePath = resolveSafeChildPath(jobDir, name);
        if (fs.existsSync(candidatePath)) return candidatePath;
      }
      return undefined;
    };

    switch (kind) {
      case 'source':
        filePath =
          job?.sourcePath ||
          findFirstExistingInJobDir([
            'source_video.mp4',
            'source_video.webm',
            'source_video.mov',
            'source_video.mkv',
            'source_video.m4v',
          ]);
        downloadName = 'original_video.mp4';
        contentType = 'video/mp4';
        if (filePath) {
          const ext = path.extname(filePath).toLowerCase();
          if (ext === '.webm') contentType = 'video/webm';
          else if (ext === '.mov') contentType = 'video/quicktime';
          else if (ext === '.mkv') contentType = 'video/x-matroska';
        }
        break;
      case 'mp4':
        filePath = job?.outputMp4Path || resolveSafeChildPath(jobDir, 'dubbed_ka.mp4');
        downloadName = `dubbed_${langTag}.mp4`;
        contentType = 'video/mp4';
        break;
      case 'mp4_subtitled': {
        const cleanMp4 = job?.outputMp4Path || resolveSafeChildPath(jobDir, 'dubbed_ka.mp4');
        const srtFile = job?.outputSrtPath || resolveSafeChildPath(jobDir, 'georgian_dub_actual.srt');
        const subMp4 = resolveSafeChildPath(jobDir, 'dubbed_ka_subtitled.mp4');
        if (!fs.existsSync(cleanMp4)) {
          res.status(404).json({ error: 'ვიდეო ფაილი ვერ მოიძებნა.' });
          return;
        }
        if (!fs.existsSync(srtFile)) {
          res.status(404).json({ error: 'სუბტიტრების ფაილი (.SRT) ვერ მოიძებნა.' });
          return;
        }
        filePath = await muxSubtitledMp4({
          sourceMp4Path: cleanMp4,
          srtPath: srtFile,
          outputMp4Path: subMp4,
          targetLang: langTag,
        });
        downloadName = `dubbed_${langTag}_with_subs.mp4`;
        contentType = 'video/mp4';
        break;
      }
      case 'mp3':
        filePath = job?.outputMp3Path || resolveSafeChildPath(jobDir, 'georgian_only_synced.mp3');
        downloadName = `dubsync_${langTag}_synced.mp3`;
        contentType = 'audio/mpeg';
        break;
      case 'wav':
        filePath = job?.outputWavPath || resolveSafeChildPath(jobDir, 'georgian_only_synced.wav');
        downloadName = `dubsync_${langTag}_synced.wav`;
        contentType = 'audio/wav';
        break;
      case 'mix_mp3':
        filePath = job?.outputMixMp3Path || resolveSafeChildPath(jobDir, 'dubbed_mix_master.mp3');
        downloadName = `dubsync_${langTag}_dubbed_master.mp3`;
        contentType = 'audio/mpeg';
        break;
      case 'mix_wav':
        filePath = job?.outputMixWavPath || resolveSafeChildPath(jobDir, 'dubbed_mix_master.wav');
        downloadName = `dubsync_${langTag}_dubbed_master.wav`;
        contentType = 'audio/wav';
        break;
      case 'original_audio':
        filePath = job?.originalAudioPath || resolveSafeChildPath(jobDir, 'original_audio.mp3');
        downloadName = 'original_audio.mp3';
        contentType = 'audio/mpeg';
        break;
      case 'personal_voice':
        filePath = job?.personalVoicePath;
        downloadName = job?.personalVoiceName || 'personal_voice.webm';
        contentType = contentTypeForAudioExt(path.extname(filePath || '.webm'));
        break;
      case 'bg_mp3':
        filePath = job?.outputBgMp3Path || resolveSafeChildPath(jobDir, 'bg_music_extracted.mp3');
        downloadName = 'bg_music_extracted.mp3';
        contentType = 'audio/mpeg';
        break;
      case 'srt':
        filePath = job?.outputSrtPath || resolveSafeChildPath(jobDir, 'georgian_dub_actual.srt');
        downloadName = `dubsync_${langTag}_subtitles.srt`;
        contentType = 'application/x-subrip; charset=utf-8';
        break;
      case 'vtt':
        filePath = job?.outputVttPath || resolveSafeChildPath(jobDir, 'georgian_dub_actual.vtt');
        downloadName = `dubsync_${langTag}_subtitles.vtt`;
        contentType = 'text/vtt; charset=utf-8';
        break;
      case 'watermark': {
        filePath =
          job?.watermarkPath ||
          findFirstExistingInJobDir(['brand_watermark.png', 'brand_watermark.jpg', 'brand_watermark.webp']);
        downloadName = job?.watermarkName || 'watermark.png';
        const ext = path.extname(filePath || '.png').toLowerCase();
        contentType = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : 'image/png';
        break;
      }
      case 'mp4_burned': {
        const cleanMp4 = job?.outputMp4Path || resolveSafeChildPath(jobDir, 'dubbed_ka.mp4');
        const srtFile = job?.outputSrtPath || resolveSafeChildPath(jobDir, 'georgian_dub_actual.srt');
        if (!fs.existsSync(cleanMp4)) {
          res.status(404).json({ error: 'ვიდეო ფაილი ვერ მოიძებნა.' });
          return;
        }
        const rawSize = String(req.query.size || 'medium');
        const rawPos = String(req.query.pos || 'bottom');
        const rawStyle = String(req.query.style || 'outline');
        const bilingual = req.query.bilingual === '1';
        const size: SubtitleBurnSize =
          rawSize === 'small' || rawSize === 'large' ? rawSize : 'medium';
        const position: SubtitleBurnPosition =
          rawPos === 'top' || rawPos === 'middle' ? rawPos : 'bottom';
        const style: SubtitleBurnStyle = rawStyle === 'box' ? 'box' : 'outline';

        const origById = new Map<number, string>(
          (job?.segments || []).map((s) => [Number(s.id), String(s.original || '')]),
        );
        const segRows =
          job?.placedSegments && job.placedSegments.length > 0
            ? job.placedSegments.map((p) => ({
                id: p.id,
                start: p.actual_start,
                end: p.actual_end,
                text: p.text,
                original: origById.get(Number(p.id)) || undefined,
              }))
            : [];

        if (segRows.length === 0) {
          res.status(404).json({ error: 'სუბტიტრების სეგმენტები ვერ მოიძებნა — თავიდან გაუშვით რენდერი.' });
          return;
        }

        const burnedMp4 = resolveSafeChildPath(
          jobDir,
          `dubbed_ka_burned_${size}_${position}_${style}${bilingual ? '_bi' : ''}.mp4`,
        );
        filePath = await burnSubtitlesIntoMp4({
          sourceMp4Path: cleanMp4,
          segments: segRows,
          styleOpts: { size, position, style, bilingual },
          outputMp4Path: burnedMp4,
          srtMtimeRefPath: srtFile,
        });
        downloadName = `dubbed_${langTag}_${bilingual ? 'bilingual_' : ''}burned.mp4`;
        contentType = 'video/mp4';
        break;
      }
      case 'ass':
        filePath = job?.outputAssPath || resolveSafeChildPath(jobDir, 'georgian_dub_actual.ass');
        downloadName = `dubsync_${langTag}_subtitles.ass`;
        contentType = 'text/plain; charset=utf-8';
        break;
      case 'json':
        filePath = job?.outputJsonPath || resolveSafeChildPath(jobDir, 'georgian_sync_actual.json');
        downloadName = `dubsync_${langTag}_sync.json`;
        contentType = 'application/json; charset=utf-8';
        break;
      default:
        res.status(400).json({ error: 'ფაილის ტიპი არასწორია.' });
        return;
    }

    if (!filePath) {
      res.status(404).json({ error: 'ფაილი ვერ მოიძებნა ან ცარიელია' });
      return;
    }

    const absPath = path.resolve(filePath);
    if (!absPath.startsWith(jobDir + path.sep)) {
      res.status(403).json({ error: 'ფაილზე წვდომა აკრძალულია.' });
      return;
    }

    if (!fs.existsSync(absPath)) {
      res.status(404).json({ error: 'ფაილი ვერ მოიძებნა ან ცარიელია' });
      return;
    }

    const stat = fs.statSync(absPath);
    if (!stat.isFile() || stat.size <= 0) {
      res.status(404).json({ error: 'ფაილი ვერ მოიძებნა ან ცარიელია' });
      return;
    }

    const fileSize = stat.size;
    const isDownload = req.query.download === '1';

    res.setHeader('Content-Type', contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'no-store');
    if (isDownload) {
      const safeDownloadName = downloadName.replace(/[^a-zA-Z0-9._-]/g, '_');
      res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
    }

    // Handle HEAD probes immediately without reading file bytes
    if (req.method === 'HEAD') {
      res.status(200).setHeader('Content-Length', String(fileSize)).end();
      return;
    }

    const streamByteRange = (start: number, end: number) => {
      const chunkLength = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
      res.setHeader('Content-Length', String(chunkLength));

      const stream = fs.createReadStream(absPath, { start, end });
      const cleanup = () => {
        if (!stream.destroyed) stream.destroy();
      };
      req.on('close', cleanup);
      res.on('close', cleanup);
      stream.on('error', (streamErr) => {
        const errObj = streamErr as NodeJS.ErrnoException;
        if (BENIGN_STREAM_ERROR_CODES.has(errObj.code || '') || req.aborted) {
          return;
        }
        console.error(`[api/file] range stream error (${jobId}/${kind}):`, streamErr);
        if (!res.headersSent) {
          res.status(500).json({ error: errObj.message || 'ფაილის სტრიმინგის შეცდომა.' });
        } else {
          res.end();
        }
      });
      stream.pipe(res);
    };

    const rawRange = typeof req.headers.range === 'string' ? req.headers.range.trim() : '';

    // 1) Explicit Range header: ALWAYS cap each 206 chunk to <= 4 MiB so Cloud Run's 32 MiB proxy never returns HTTP 500
    if (rawRange) {
      if (!/^bytes=/i.test(rawRange)) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }

      const firstSpec = rawRange.replace(/^bytes=/i, '').split(',')[0].trim();
      const match = /^(\d*)-(\d*)$/.exec(firstSpec);
      if (!match || (match[1] === '' && match[2] === '')) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }

      let start: number;
      let requestedEnd: number;

      if (match[1] === '' && match[2] !== '') {
        // Suffix byte range: bytes=-500
        const suffix = parseInt(match[2], 10);
        if (Number.isNaN(suffix) || suffix <= 0) {
          res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
          return;
        }
        start = Math.max(0, fileSize - suffix);
        requestedEnd = fileSize - 1;
      } else {
        start = parseInt(match[1], 10);
        requestedEnd =
          match[2] !== '' ? Math.min(parseInt(match[2], 10), fileSize - 1) : fileSize - 1;
      }

      if (
        Number.isNaN(start) ||
        Number.isNaN(requestedEnd) ||
        start < 0 ||
        start > requestedEnd ||
        start >= fileSize
      ) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }

      const cappedEnd = Math.min(requestedEnd, start + MAX_STREAM_CHUNK_BYTES - 1, fileSize - 1);
      streamByteRange(start, cappedEnd);
      return;
    }

    // 2) Non-download GET for large video files (> 4 MiB) without a Range header:
    //    Return the first 4 MiB as 206 Partial Content so <video> starts immediately without hitting Cloud Run's 32 MiB wall.
    if (!isDownload && fileSize > MAX_STREAM_CHUNK_BYTES && (kind === 'mp4' || kind === 'source')) {
      streamByteRange(0, Math.min(MAX_STREAM_CHUNK_BYTES - 1, fileSize - 1));
      return;
    }

    // 3) Direct download link (?download=1) for large files (> 4 MiB): stream chunked without Content-Length
    if (isDownload && fileSize > MAX_STREAM_CHUNK_BYTES) {
      res.status(200);
      const stream = fs.createReadStream(absPath);
      const cleanup = () => {
        if (!stream.destroyed) stream.destroy();
      };
      req.on('close', cleanup);
      res.on('close', cleanup);
      stream.on('error', (streamErr) => {
        const errObj = streamErr as NodeJS.ErrnoException;
        if (BENIGN_STREAM_ERROR_CODES.has(errObj.code || '') || req.aborted) {
          return;
        }
        console.error(`[api/file] download stream error (${jobId}/${kind}):`, streamErr);
        if (!res.headersSent) {
          res.status(500).json({ error: errObj.message || 'ფაილის ჩამოტვირთვის შეცდომა.' });
        } else {
          res.end();
        }
      });
      stream.pipe(res);
      return;
    }

    // 4) Small files (<= 4 MiB): Express built-in res.sendFile
    res.sendFile(absPath, { acceptRanges: true, lastModified: false }, (err) => {
      if (!err) return;
      const sendErr = err as NodeJS.ErrnoException & { status?: number; statusCode?: number };
      const code = sendErr.code || '';
      if (
        BENIGN_STREAM_ERROR_CODES.has(code) ||
        sendErr.message?.includes('Request aborted') ||
        req.aborted
      ) {
        return;
      }
      console.error(`[api/file] sendFile error (${jobId}/${kind}):`, err);
      if (!res.headersSent) {
        const status =
          typeof sendErr.statusCode === 'number' && sendErr.statusCode >= 400 && sendErr.statusCode < 600
            ? sendErr.statusCode
            : typeof sendErr.status === 'number' && sendErr.status >= 400 && sendErr.status < 600
              ? sendErr.status
              : 500;
        res.status(status).json({ error: sendErr.message || 'ფაილის გაგზავნის შეცდომა.' });
      }
    });
  } catch (err) {
    console.error('[api/file] unexpected route error:', err);
    if (!res.headersSent) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'სერვერის შიდა შეცდომა.',
      });
    }
  }
});

// =============================================================================
// Growth Suite Endpoints
// =============================================================================

// G1. 2-Speaker Georgian Podcast Dialogue Generator (Gemini Helium)
app.post('/api/podcast/generate', aiLimiter, async (req, res) => {
  try {
    const body = (req.body || {}) as {
      topic?: string;
      style?: 'conversation' | 'debate' | 'interview' | 'explainer';
      targetMinutes?: number;
      hostAName?: string;
      hostBName?: string;
      targetLang?: TargetLanguageCode;
    };
    const style =
      body.style === 'debate' || body.style === 'interview' || body.style === 'explainer'
        ? body.style
        : 'conversation';
    const lines = await generatePodcastDialogueWithGemini({
      topic: String(body.topic || ''),
      style,
      targetMinutes: Number(body.targetMinutes) || 2,
      hostAName: body.hostAName,
      hostBName: body.hostBName,
      targetLang: isValidTargetLanguage(body.targetLang) ? body.targetLang : 'ka',
    });
    res.json({ ok: true, lines });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'პოდკასტის გენერაცია ვერ მოხერხდა.',
    });
  }
});

// G2. YouTube / TikTok / Reels Growth Pack Generator (Gemini Helium)
app.post('/api/youtube-pack/generate', aiLimiter, async (req, res) => {
  try {
    const body = (req.body || {}) as {
      title?: string;
      segments?: Array<{ start?: number; end?: number; text?: string }>;
      targetLang?: TargetLanguageCode;
    };
    const segs = Array.isArray(body.segments)
      ? body.segments.map((s) => ({
          start: Number(s?.start) || 0,
          end: Number(s?.end) || 0,
          text: String(s?.text || ''),
        }))
      : [];
    const pack = await generateYouTubePackWithGemini({
      title: String(body.title || 'DubSync პროექტი'),
      segments: segs,
      targetLang: isValidTargetLanguage(body.targetLang) ? body.targetLang : 'ka',
    });
    res.json({ ok: true, pack });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'YouTube პაკეტის გენერაცია ვერ მოხერხდა.',
    });
  }
});

// G3. Smart Georgian TTS Reading Normalizer (deterministic + optional Gemini AI polish)
app.post('/api/normalize/georgian', aiLimiter, async (req, res) => {
  try {
    const body = (req.body || {}) as {
      items?: Array<{ id: number; text: string }>;
      useAi?: boolean;
    };
    const items = Array.isArray(body.items) ? body.items.slice(0, 120) : [];
    if (items.length === 0) {
      res.status(400).json({ error: 'ტექსტის სია ცარიელია.' });
      return;
    }

    if (body.useAi) {
      const polished = await polishGeorgianTtsTextWithGemini(items);
      res.json({ ok: true, items: polished, mode: 'ai' });
      return;
    }

    const out = items.map((it) => {
      const result = normalizeGeorgianForTts(String(it.text || ''));
      return {
        id: Number(it.id),
        tts_text: result.text,
        changesCount: result.changesCount,
        changedItems: result.changedItems,
      };
    });
    res.json({ ok: true, items: out, mode: 'deterministic' });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'ქართული ნორმალიზაცია ვერ მოხერხდა.',
    });
  }
});

const VALID_MUSIC_TRACKS = new Set<StudioMusicTrackId>([
  'warm_pad',
  'cinematic_doc',
  'lofi_pulse',
  'news_bed',
  'soft_piano_drone',
]);

// G4. Procedural Studio Background Music Bed Preview
app.post('/api/music/preview', previewLimiter, async (req, res) => {
  const rawTrack = String(req.body?.trackId || 'warm_pad') as StudioMusicTrackId;
  const trackId: StudioMusicTrackId = VALID_MUSIC_TRACKS.has(rawTrack) ? rawTrack : 'warm_pad';
  const durationSec = Math.max(6, Math.min(30, Number(req.body?.durationSec) || 12));
  const outDir = resolveSafeChildPath(JOBS_ROOT, 'uploads');
  const outPath = resolveSafeChildPath(outDir, `music_${trackId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.mp3`);
  try {
    await synthesizeStudioMusicTrack(trackId, durationSec, outPath, 'mp3');
    const bytes = fs.readFileSync(outPath);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.send(bytes);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'ფონური მუსიკის გენერაცია ვერ მოხერხდა.',
    });
  } finally {
    fs.rmSync(outPath, { force: true });
  }
});

// G5. Auto-Ducking Background Music Mixer (sidechaincompress)
app.post(
  '/api/music/mix',
  heavyJobLimiter,
  smallAudioUpload.fields([
    { name: 'voiceFile', maxCount: 1 },
    { name: 'musicFile', maxCount: 1 },
  ]),
  async (req, res) => {
    const files = (req.files || {}) as Record<string, Express.Multer.File[]>;
    const uploadedVoice = files.voiceFile?.[0];
    const uploadedMusic = files.musicFile?.[0];
    const outDir = resolveSafeChildPath(JOBS_ROOT, 'uploads');
    const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const genMusicPath = resolveSafeChildPath(outDir, `duck_bg_${stamp}.wav`);
    const outMp3 = resolveSafeChildPath(outDir, `duck_mix_${stamp}.mp3`);

    try {
      let voicePath = uploadedVoice?.path || '';
      const jobId = String(req.body?.jobId || '').trim();
      if (!voicePath && jobId && isSafeJobId(jobId)) {
        const job = getJob(jobId);
        const candidateVoice =
          (job?.outputMp3Path && fs.existsSync(job.outputMp3Path) && job.outputMp3Path) ||
          (job?.outputMixMp3Path && fs.existsSync(job.outputMixMp3Path) && job.outputMixMp3Path) ||
          '';
        if (candidateVoice) {
          voicePath = candidateVoice;
        }
      }
      if (!voicePath || !fs.existsSync(voicePath)) {
        res.status(400).json({ error: 'გთხოვთ აირჩიოთ გახმოვანებული პროექტი ან ატვირთოთ ხმის ფაილი.' });
        return;
      }

      let musicPath = uploadedMusic?.path || '';
      if (!musicPath) {
        const rawTrack = String(req.body?.trackId || 'warm_pad') as StudioMusicTrackId;
        const trackId: StudioMusicTrackId = VALID_MUSIC_TRACKS.has(rawTrack) ? rawTrack : 'warm_pad';
        await synthesizeStudioMusicTrack(trackId, 24, genMusicPath, 'wav');
        musicPath = genMusicPath;
      }

      const musicVolume = Math.max(0.05, Math.min(0.95, Number(req.body?.musicVolume) || 0.24));
      const duckAmount = Math.max(0.1, Math.min(1.0, Number(req.body?.duckAmount) || 0.65));

      await mixVoiceWithAutoDucking({
        voicePath,
        musicPath,
        musicVolume,
        duckAmount,
        outputMp3Path: outMp3,
      });

      const bytes = fs.readFileSync(outMp3);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Disposition', 'attachment; filename="dubsync_autoduck_mix.mp3"');
      res.send(bytes);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'ავტო-დაქინგის მიქსირება ვერ მოხერხდა.',
      });
    } finally {
      if (uploadedVoice) fs.rmSync(uploadedVoice.path, { force: true });
      if (uploadedMusic) fs.rmSync(uploadedMusic.path, { force: true });
      fs.rmSync(genMusicPath, { force: true });
      fs.rmSync(outMp3, { force: true });
    }
  },
);

// G6. Vertical 9:16 Reels / Shorts / TikTok Export with Animated Karaoke ASS Subtitles
app.post('/api/shorts/export', heavyJobLimiter, async (req, res) => {
  const body = (req.body || {}) as {
    jobId?: string;
    startSec?: number;
    endSec?: number;
    styleId?: ShortsStyleId;
    layoutMode?: 'blur_fill' | 'center_crop';
    segments?: Array<{ start?: number; end?: number; text?: string }>;
  };

  const jobId = String(body.jobId || '').trim();
  if (!jobId || !isSafeJobId(jobId)) {
    res.status(400).json({ error: 'გთხოვთ ჯერ დაასრულოთ ვიდეოს დუბლირება სტუდიაში.' });
    return;
  }
  const job = getJob(jobId);
  if (!job) {
    res.status(404).json({ error: 'პროექტი ვერ მოიძებნა.' });
    return;
  }
  const sourceMp4 =
    (job.outputMp4Path && fs.existsSync(job.outputMp4Path) && job.outputMp4Path) ||
    (job.sourcePath && fs.existsSync(job.sourcePath) && !job.isAudioOnly && job.sourcePath) ||
    '';
  if (!sourceMp4) {
    res.status(400).json({ error: '9:16 ექსპორტისთვის საჭიროა დამუშავებული ვიდეო ფაილი (MP4).' });
    return;
  }

  const startSec = Math.max(0, Number(body.startSec) || 0);
  const maxDur = Math.max(2, job.duration || 60);
  const endSec = Math.min(maxDur, Math.max(startSec + 1, Number(body.endSec) || Math.min(maxDur, startSec + 30)));
  const styleId: ShortsStyleId =
    body.styleId === 'clean_minimal' || body.styleId === 'cinema_box' ? body.styleId : 'hormozi_gold';
  const layoutMode: 'blur_fill' | 'center_crop' =
    body.layoutMode === 'center_crop' ? 'center_crop' : 'blur_fill';
  const segs = (Array.isArray(body.segments) && body.segments.length > 0 ? body.segments : job.segments).map((s) => ({
    start: Number(s?.start) || 0,
    end: Number(s?.end) || 0,
    text: String(s?.text || ''),
  }));

  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const outMp4 = resolveSafeChildPath(job.dir, `short_9x16_${stamp}.mp4`);
  const outAss = resolveSafeChildPath(job.dir, `short_9x16_${stamp}.ass`);

  try {
    await exportVerticalShortMp4({
      sourceMp4Path: sourceMp4,
      startSec,
      endSec,
      segments: segs,
      styleId,
      layoutMode,
      outputMp4Path: outMp4,
      outputAssPath: outAss,
    });
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Content-Disposition', `attachment; filename="dubsync_short_${styleId}.mp4"`);
    res.sendFile(outMp4, () => {
      fs.rmSync(outMp4, { force: true });
      fs.rmSync(outAss, { force: true });
    });
  } catch (err) {
    fs.rmSync(outMp4, { force: true });
    fs.rmSync(outAss, { force: true });
    res.status(500).json({
      error: err instanceof Error ? err.message : '9:16 ვიდეოს ექსპორტი ვერ მოხერხდა.',
    });
  }
});

// G7. Before / After Share Page & Timestamped Client Review Links
app.post('/api/share/create', previewLimiter, (req, res) => {
  try {
    const body = (req.body || {}) as {
      jobId?: string;
      title?: string;
      mode?: 'share' | 'review';
    };
    const jobId = String(body.jobId || '').trim();
    if (!jobId || !isSafeJobId(jobId)) {
      res.status(400).json({ error: 'გთხოვთ ჯერ დაასრულოთ პროექტის რენდერი გაზიარებისთვის.' });
      return;
    }
    const job = getJob(jobId);
    if (!job) {
      res.status(404).json({ error: 'პროექტი ვერ მოიძებნა.' });
      return;
    }
    const pkg = createSharePackage({
      jobId: job.id,
      title: body.title || job.sourceName || 'DubSync პროექტი',
      durationSec: job.duration,
      hasMp4: Boolean(job.outputMp4Path && fs.existsSync(job.outputMp4Path)),
      hasMp3: Boolean(job.outputMp3Path && fs.existsSync(job.outputMp3Path)),
      hasMixMp3: Boolean(job.outputMixMp3Path && fs.existsSync(job.outputMixMp3Path)),
      hasOriginalAudio: Boolean(job.originalAudioPath && fs.existsSync(job.originalAudioPath)),
      segments: (job.segments || []).map((s) => ({
        id: s.id,
        start: s.start,
        end: s.end,
        text: s.text,
      })),
      mode: body.mode === 'review' ? 'review' : 'share',
    });
    res.json({ ok: true, pkg });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'გაზიარების ბმულის შექმნა ვერ მოხერხდა.',
    });
  }
});

app.get('/api/share/:token', (req, res) => {
  const pkg = getSharePackage(String(req.params.token || ''));
  if (!pkg) {
    res.status(404).json({ error: 'ბმული ვერ მოიძებნა ან ვადა გაუვიდა.' });
    return;
  }
  res.json({ ok: true, pkg });
});

app.post('/api/review/:token/comments', previewLimiter, (req, res) => {
  try {
    const body = (req.body || {}) as { author?: string; timeSec?: number; text?: string };
    const pkg = addReviewComment(String(req.params.token || ''), {
      author: String(body.author || 'დამკვეთი'),
      timeSec: Number(body.timeSec) || 0,
      text: String(body.text || ''),
    });
    res.json({ ok: true, pkg });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'კომენტარის დამატება ვერ მოხერხდა.',
    });
  }
});

app.patch('/api/review/:token/comments/:commentId', previewLimiter, (req, res) => {
  try {
    const pkg = toggleReviewCommentResolved(
      String(req.params.token || ''),
      String(req.params.commentId || ''),
      Boolean(req.body?.resolved),
    );
    res.json({ ok: true, pkg });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'სტატუსის განახლება ვერ მოხერხდა.',
    });
  }
});

// G8. Honest External Auto Lip-Sync Submission (Sync Labs API)
app.post('/api/lipsync/submit', aiLimiter, async (req, res) => {
  try {
    const body = (req.body || {}) as { videoUrl?: string; audioUrl?: string };
    const result = await submitSyncLabsLipSync({
      videoUrl: String(body.videoUrl || ''),
      audioUrl: String(body.audioUrl || ''),
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Lip-Sync მოთხოვნა ვერ შესრულდა.',
    });
  }
});

// G9. Smart AI Director: Auto Speaker Diarization
app.post('/api/ai/diarize-speakers', aiLimiter, async (req, res) => {
  try {
    const body = (req.body || {}) as {
      segments?: Array<{ id?: number; start?: number; end?: number; original?: string; text?: string }>;
      targetLang?: TargetLanguageCode;
    };
    const rawSegs = Array.isArray(body.segments) ? body.segments : [];
    if (rawSegs.length === 0) {
      res.status(400).json({ error: 'მოსაუბრეების გასარჩევად სეგმენტები ცარიელია.' });
      return;
    }
    const clean = rawSegs.slice(0, 140).map((s, i) => ({
      id: Number(s?.id) || i + 1,
      start: Number(s?.start) || 0,
      end: Number(s?.end) || 0,
      original: String(s?.original || ''),
      text: String(s?.text || ''),
    }));
    const targetLang: TargetLanguageCode = isValidTargetLanguage(body.targetLang) ? body.targetLang : 'ka';
    const result = await diarizeSpeakersWithGemini(clean, targetLang);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'მოსაუბრეების ავტო-გარჩევა ვერ მოხერხდა.',
    });
  }
});

// G10. Smart AI Director: Viral Reels/Shorts Moment Finder
app.post('/api/ai/viral-clips', aiLimiter, async (req, res) => {
  try {
    const body = (req.body || {}) as {
      segments?: Array<{ start?: number; end?: number; text?: string }>;
      durationSec?: number;
      title?: string;
    };
    const rawSegs = Array.isArray(body.segments) ? body.segments : [];
    if (rawSegs.length === 0) {
      res.status(400).json({ error: 'ვირუსული მომენტების საპოვნელად სეგმენტები ცარიელია.' });
      return;
    }
    const clean = rawSegs.slice(0, 180).map((s) => ({
      start: Number(s?.start) || 0,
      end: Number(s?.end) || 0,
      text: String(s?.text || ''),
    }));
    const clips = await findViralClipsWithGemini({
      segments: clean,
      durationSec: Number(body.durationSec) || 60,
      title: String(body.title || ''),
    });
    res.json({ ok: true, clips });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'ვირუსული მომენტების პოვნა ვერ მოხერხდა.',
    });
  }
});

// G11. Smart AI Director: Per-Segment Emotion & Natural Pause Director
app.post('/api/ai/direct-emotions', aiLimiter, async (req, res) => {
  try {
    const body = (req.body || {}) as {
      segments?: Array<{ id?: number; text?: string; original?: string }>;
    };
    const rawSegs = Array.isArray(body.segments) ? body.segments : [];
    if (rawSegs.length === 0) {
      res.status(400).json({ error: 'ემოციების დასაყენებლად სეგმენტები ცარიელია.' });
      return;
    }
    const clean = rawSegs.slice(0, 140).map((s, i) => ({
      id: Number(s?.id) || i + 1,
      text: String(s?.text || ''),
      original: String(s?.original || ''),
    }));
    const items = await directEmotionsAndPausesWithGemini(clean);
    res.json({ ok: true, items });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'ემოციების AI რეჟისურა ვერ მოხერხდა.',
    });
  }
});

// Explicit /api 404 JSON handler BEFORE Vite dev middleware or SPA static fallback
app.use('/api', (req, res) => {
  res.status(404).json({
    error: `API მისამართი ვერ მოიძებნა: ${req.method} ${req.originalUrl}`,
  });
});

// Shared Express JSON error handler (Multer, invalid JSON body, payload too large, uncaught errors)
const apiJsonErrorHandler: express.ErrorRequestHandler = (err, req, res, next) => {
  if (!err) {
    next();
    return;
  }
  if (res.headersSent) {
    next(err);
    return;
  }

  const e = err as { code?: string; type?: string; status?: number; statusCode?: number; message?: string };

  if (err instanceof multer.MulterError) {
    const isTooLarge = err.code === 'LIMIT_FILE_SIZE';
    const msg = isTooLarge
      ? 'ფაილი აღემატება 500 მბ ლიმიტს (413). გთხოვთ აირჩიოთ უფრო მცირე ფაილი ან გამოიყენოთ „ზომის შემცირება ატვირთვამდე“.'
      : `ფაილის ატვირთვის შეცდომა: ${err.message}`;
    res.status(isTooLarge ? 413 : 400).json({ error: msg });
    return;
  }

  if (e.type === 'entity.too.large' || e.status === 413 || e.statusCode === 413) {
    res.status(413).json({
      error: 'მოთხოვნის ზომა აღემატება სერვერის ლიმიტს (413). სცადეთ ნაწილ-ნაწილ ატვირთვა ან შეკუმშვის რეჟიმი.',
    });
    return;
  }

  if (err instanceof SyntaxError && (e.status === 400 || 'body' in err)) {
    res.status(400).json({
      error: 'მოთხოვნის JSON სტრუქტურა არასწორია.',
    });
    return;
  }

  const status = typeof e.status === 'number' && e.status >= 400 && e.status < 600 ? e.status : 500;
  const msg = err instanceof Error ? err.message : 'სერვერის შიდა შეცდომა.';

  if (req.originalUrl.startsWith('/api') || req.accepts('json')) {
    res.status(status).json({ error: msg });
    return;
  }
  res.status(status).json({ error: msg });
};

// Catch /api errors immediately before falling into Vite/static middleware
app.use('/api', apiJsonErrorHandler);

async function startServer(): Promise<void> {
  const PORT = 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // Global fallback JSON error handler at the very end of the middleware chain
  app.use(apiJsonErrorHandler);

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DubSync KA სტუდია გაშვებულია პორტზე http://0.0.0.0:${PORT}`);
  });
}

void startServer();
