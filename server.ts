import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import {
  MAX_SPEAKER_CHANNELS,
  isValidTargetLanguage,
  type AudioFromJsonRequest,
  type AudioTimingMode,
  type DurationFitMeasureMode,
  type ElevenLabsChannelSettings,
  type ElevenLabsConnectResponse,
  type FitSegmentsRequest,
  type HealthResponse,
  type MeasureSegmentsRequest,
  type MixMode,
  type PrepareMode,
  type RenderRequest,
  type Segment,
  type TargetLanguageCode,
  type TtsEngine,
  type VoiceProfileId,
} from './src/shared/dubsync.ts';
import { fitSegmentsDuration, measureSegmentsDuration } from './server/durationFit.ts';
import {
  fetchElevenLabsAccount,
  isServerElevenLabsConfigured,
  resolveElevenLabsApiKey,
} from './server/elevenlabs.ts';
import { isGeminiConfigured, translateSegmentsWithGemini } from './server/gemini.ts';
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
  applyVoiceProfileToMp3,
  checkBinaries,
  inspectChannelWithYtDlp,
  muxSubtitledMp4,
} from './server/media.ts';
import {
  runAudioOnlyPipeline,
  runPreparePipeline,
  runRenderPipeline,
} from './server/pipeline.ts';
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

// 2. Instant Multi-Language Voice Audition Preview (with full Character Voice Formant/EQ DSP)
app.post('/api/tts-preview', previewLimiter, async (req, res) => {
  const { text, ttsEngine, voice, rate, pitch, voiceProfile, targetLang, elevenLabs } = req.body as {
    text?: string;
    ttsEngine?: TtsEngine;
    voice?: string;
    rate?: number;
    pitch?: number;
    voiceProfile?: VoiceProfileId;
    targetLang?: TargetLanguageCode;
    elevenLabs?: Partial<ElevenLabsChannelSettings>;
  };

  const cleanText = String(text || '').trim().slice(0, 600);
  if (!cleanText) {
    res.status(400).json({ error: 'გთხოვთ მიუთითოთ ტექსტი ხმის შესამოწმებლად.' });
    return;
  }

  const engine: TtsEngine =
    ttsEngine === 'gtts' || ttsEngine === 'gemini' || ttsEngine === 'elevenlabs' || ttsEngine === 'edge'
      ? ttsEngine
      : 'edge';
  const safeTargetLang: TargetLanguageCode = isValidTargetLanguage(targetLang) ? targetLang : 'ka';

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

  try {
    await synthesizeWithFallback({
      text: cleanText,
      outMp3Path: rawMp3,
      workDir: previewDir,
      ttsEngine: engine,
      voice: String(voice || 'ka-GE-GiorgiNeural'),
      rate: Number(rate) || 0,
      pitch: Number(pitch) || 0,
      targetLang: safeTargetLang,
      elevenLabsApiKey,
      elevenLabsSettings: elevenLabs,
    });

    // Keep real ElevenLabs studio/cloned voices pure (skip synthetic character formant shifting)
    await applyVoiceProfileToMp3(rawMp3, shapedMp3, engine === 'elevenlabs' ? undefined : voiceProfile);

    const audioBuf = fs.readFileSync(shapedMp3);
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

  if (!hasSegments && !hasJson) {
    res.status(400).json({
      error: 'ჩასვით მზა JSON ტექსტი ან ატვირთეთ .json ფაილი უფასო აუდიოს დასაგენერირებლად.',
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

  const safeTargetLang: TargetLanguageCode = isValidTargetLanguage(body.targetLang)
    ? body.targetLang
    : 'ka';

  const title = String(body.title || 'JSON აუდიო').trim().slice(0, 120);
  const job = createJob(title, safeTargetLang);
  job.isAudioOnly = true;

  const audioReq: AudioFromJsonRequest = {
    segments: hasSegments ? body.segments : undefined,
    segmentsJson: hasJson ? body.segmentsJson : undefined,
    timingMode,
    pauseBetweenMs: Number(body.pauseBetweenMs ?? 400),
    maxAtempo: Number(body.maxAtempo ?? 1.3),
    minGap: Number(body.minGap ?? 0.08),
    speakerChannels,
    elevenLabs: body.elevenLabs,
    ttsEngine,
    voice: String(body.voice || 'ka-GE-GiorgiNeural'),
    rate: Number(body.rate) || 0,
    pitch: Number(body.pitch) || 0,
    title,
    targetLang: safeTargetLang,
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

// 3. Prepare Job (Video Download / Upload + JSON Parse OR Gemini AI Auto-Translate)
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

    if (countActiveJobs() >= MAX_ACTIVE_JOBS) {
      if (videoFile) fs.rmSync(videoFile.path, { force: true });
      if (cookiesFile) fs.rmSync(cookiesFile.path, { force: true });
      if (segmentsFile) fs.rmSync(segmentsFile.path, { force: true });
      res.status(429).json({
        error: 'სერვერზე ამჟამად მაქსიმალური დავალებები სრულდება. გთხოვთ სცადოთ რამდენიმე წამში.',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, string | undefined>;
    const url = body.url?.trim() || '';
    const mode: PrepareMode = body.mode === 'ai_auto' ? 'ai_auto' : 'json_direct';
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

    if (!videoFile && !url) {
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

    const sourceName = videoFile?.originalname || url;
    const job = createJob(sourceName, targetLang);
    const uploadedVideoExt = videoFile ? path.extname(videoFile.originalname) || '.mp4' : undefined;

    // Launch background pipeline without blocking the HTTP response
    void runPreparePipeline(job, {
      url: url || undefined,
      uploadedVideoPath: videoFile?.path,
      uploadedVideoExt,
      cookiesPath: cookiesFile?.path,
      mode,
      segmentsJsonRaw,
      sourceLang,
      targetLang,
      model,
    });

    res.json({ jobId: job.id, status: job.status });
  },
);

// 4. Optional Clean Instrumental / Background Music Upload (Mode 3)
app.post('/api/upload-bg/:jobId', upload.single('bgAudio'), (req, res) => {
  const jobId = String(req.params.jobId || '');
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

  if (!file) {
    res.status(400).json({ error: 'გთხოვთ აირჩიოთ ფონური ინსტრუმენტალის აუდიო ფაილი.' });
    return;
  }

  const ext = (path.extname(file.originalname) || '.mp3').replace(/[^a-z0-9.]/gi, '') || '.mp3';
  const dest = resolveSafeChildPath(job.dir, `custom_bg_audio${ext}`);
  fs.renameSync(file.path, dest);

  job.customBgPath = dest;
  job.customBgName = file.originalname;
  addJobLog(job, `ატვირთულია სუფთა ფონური ტრეკი: ${file.originalname}`);

  res.json({
    ok: true,
    customBgName: job.customBgName,
  });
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
    body.mixMode === 'custom_bg_or_ai' ||
    body.mixMode === 'keep_music_free'
      ? body.mixMode
      : 'keep_music_free';

  const renderReq: RenderRequest = {
    jobId,
    segments: Array.isArray(body.segments) ? body.segments : job.segments,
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
    targetLang: isValidTargetLanguage(body.targetLang) ? body.targetLang : job.targetLang || 'ka',
  };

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
      ? 'ფაილი ძალიან დიდია სერვერის ლიმიტისთვის (413). სცადეთ უფრო პატარა/შეკუმშული MP4.'
      : `ფაილის ატვირთვის შეცდომა: ${err.message}`;
    res.status(isTooLarge ? 413 : 400).json({ error: msg });
    return;
  }

  if (e.type === 'entity.too.large' || e.status === 413 || e.statusCode === 413) {
    res.status(413).json({
      error: 'ფაილი ან მოთხოვნა ძალიან დიდია სერვერის ლიმიტისთვის (413). სცადეთ უფრო პატარა/შეკუმშული MP4.',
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
      server: { middlewareMode: true },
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
