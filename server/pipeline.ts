import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  MAX_SPEAKER_CHANNELS,
  applyGlossaryToText,
  parseFlexibleSegmentsJson,
  parseSmartAudioInput,
  sanitizeGlossaryRules,
  segmentsToAss,
  segmentsToSrt,
  segmentsToVtt,
  type AudioFlowMode,
  type AudioFromJsonRequest,
  type PlacedSegment,
  type PrepareMode,
  type RenderRequest,
  type Segment,
  type SpeakerChannel,
  type TargetLanguageCode,
  type VoiceProfileId,
} from '../src/shared/dubsync.ts';
import { fitSegmentsDuration } from './durationFit.ts';
import { isGeminiConfigured, transcribeAndTranslateWithGemini } from './gemini.ts';
import { addJobLog, setJobProgress, type Job } from './jobs.ts';
import {
  applyAtempoToWav,
  applyVideoBrandingAndClips,
  convertAudioToStereo44kWav,
  downloadDirectVideo,
  downloadWithYtDlp,
  encodeWavToMp3,
  extractBackgroundMusicFree,
  extractOriginalAudio,
  extractWavPcm,
  isDirectMediaUrl,
  mixAndMasterAudioOnly,
  mixAndMuxFinalVideo,
  probeMedia,
  processPersonalVoiceToStereo44kWav,
  runReplicateDemucs,
  trimSilenceToStereo44kWav,
  writeStereo44kWav,
} from './media.ts';
import { resolveSafeChildPath, validateExternalUrl } from './security.ts';
import { runWithConcurrency, synthesizeWithFallback } from './tts.ts';

export interface PrepareParams {
  url?: string;
  uploadedVideoPath?: string;
  uploadedVideoExt?: string;
  cookiesPath?: string;
  mode: PrepareMode;
  segmentsJsonRaw?: string;
  sourceLang: string;
  targetLang?: TargetLanguageCode;
  model: string;
  forceAudioOnly?: boolean;
}

export async function runPreparePipeline(job: Job, params: PrepareParams): Promise<void> {
  try {
    if (params.targetLang) {
      job.targetLang = params.targetLang;
    }
    setJobProgress(job, 5, 'processing');
    addJobLog(job, 'დავალების მომზადება დაიწყო...');

    let sourceVideoPath: string;

    if (params.uploadedVideoPath && fs.existsSync(params.uploadedVideoPath)) {
      const ext = (params.uploadedVideoExt || '.mp4').replace(/[^a-z0-9.]/gi, '') || '.mp4';
      sourceVideoPath = resolveSafeChildPath(job.dir, `source_video${ext}`);
      fs.renameSync(params.uploadedVideoPath, sourceVideoPath);
      addJobLog(job, `ატვირთული ვიდეო მიღებულია (${job.sourceName || 'ვიდეო'}).`);
      setJobProgress(job, 28);
    } else if (params.url && params.url.trim()) {
      const validatedUrl = await validateExternalUrl(params.url.trim());
      if (isDirectMediaUrl(validatedUrl)) {
        const extMatch = validatedUrl.pathname.match(/\.(mp4|mov|webm|mkv|m4v)$/i);
        const ext = extMatch ? extMatch[0].toLowerCase() : '.mp4';
        sourceVideoPath = resolveSafeChildPath(job.dir, `source_video${ext}`);
        await downloadDirectVideo(validatedUrl.toString(), sourceVideoPath, (m) =>
          addJobLog(job, m),
        );
      } else {
        sourceVideoPath = await downloadWithYtDlp(
          validatedUrl.toString(),
          job.dir,
          params.cookiesPath,
          (m) => addJobLog(job, m),
        );
      }
      setJobProgress(job, 35);
    } else {
      throw new Error('გთხოვთ მიუთითოთ ვიდეოს ბმული ან ატვირთოთ ლოკალური ვიდეო ფაილი.');
    }

    // Remove temporary cookies file immediately after download
    if (params.cookiesPath) {
      fs.rmSync(params.cookiesPath, { force: true });
    }

    job.sourcePath = sourceVideoPath;

    addJobLog(job, 'მედია ფაილის მეტამონაცემების ანალიზი FFprobe-ით...');
    const probe = await probeMedia(sourceVideoPath);
    const treatAsAudioOnly = Boolean(params.forceAudioOnly || (!probe.hasVideo && probe.hasAudio));
    if (params.forceAudioOnly && !probe.hasAudio) {
      throw new Error('ატვირთულ ფაილში აუდიო ნაკადი ვერ მოიძებნა. გთხოვთ ატვირთოთ ვალიდური აუდიო ფაილი.');
    }
    if (!probe.hasVideo && !probe.hasAudio) {
      throw new Error('ატვირთულ ფაილში არც ვიდეო და არც აუდიო ნაკადი ვერ მოიძებნა. გთხოვთ ატვირთოთ ვალიდური ფაილი.');
    }
    if (probe.duration <= 0) {
      throw new Error('ფაილის ხანგრძლივობის დადგენა ვერ მოხერხდა.');
    }

    job.duration = probe.duration;
    job.audioChannels = probe.audioChannels || 2;
    if (treatAsAudioOnly) {
      job.isAudioOnly = true;
      addJobLog(
        job,
        `აუდიო-მხოლოდ რეჟიმი: ხანგრძლივობა ${probe.duration.toFixed(2)} წმ · აუდიო არხები: ${probe.audioChannels || 1} (ვიდეო/MP4 არ შეიქმნება).`,
      );
    } else {
      job.isAudioOnly = false;
      addJobLog(
        job,
        `ვიდეო მზადაა: ხანგრძლივობა ${probe.duration.toFixed(2)} წმ · ${probe.width}×${probe.height} · აუდიო არხები: ${probe.audioChannels || 0}.`,
      );
    }
    setJobProgress(job, 48);

    if (probe.hasAudio) {
      const origAudioPath = resolveSafeChildPath(job.dir, 'original_audio.mp3');
      addJobLog(job, job.isAudioOnly ? 'ორიგინალი აუდიოს კონვერტაცია და მომზადება...' : 'ორიგინალი აუდიო ბილიკის ამოღება...');
      await extractOriginalAudio(sourceVideoPath, origAudioPath);
      job.originalAudioPath = origAudioPath;
    } else {
      addJobLog(job, 'შენიშვნა: საწყის ვიდეოს არ აქვს აუდიო ტრეკი — დაემატება სუფთა გახმოვანება.');
    }
    setJobProgress(job, 62);

    const hasJsonText = Boolean(params.segmentsJsonRaw && params.segmentsJsonRaw.trim().length > 0);

    if (params.mode === 'personal_voice') {
      job.segments = [];
      setJobProgress(job, 100, 'ready_for_render');
      addJobLog(
        job,
        'ვიდეო მზადაა პირადი ხმის დასადებად (0 AI ხარჯი) — ატვირთეთ აუდიო ბილიკი ან ჩაწერეთ მიკროფონით.',
      );
      return;
    }

    if (params.mode === 'json_direct' || hasJsonText) {
      addJobLog(job, 'JSON თარგმანის დამუშავება და სეგმენტების ნორმალიზაცია (0 API ხარჯი)...');
      const parsed = parseFlexibleSegmentsJson(params.segmentsJsonRaw || '');
      if (!parsed.ok) {
        throw new Error(parsed.error || 'JSON თარგმანი არასწორია.');
      }
      job.segments = parsed.segments;
      addJobLog(job, `თარგმანი ჩაიტვირთა: ${parsed.summary}`);
      if (parsed.digitSegmentIds.length > 0) {
        addJobLog(
          job,
          `რჩევა: სეგმენტებში ${parsed.digitSegmentIds.map((id) => `#${id}`).join(', ')} ნაპოვნია ციფრები — სურვილისამებრ ჩაწერეთ სიტყვიერად tts_text ველში.`,
        );
      }
      setJobProgress(job, 100, 'ready_for_render');
      addJobLog(job, 'სტუდია მზადაა რედაქტირებისა და ქართული გახმოვანებისთვის.');
      return;
    }

    // Mode 2: AI Auto-Transcribe & Translate via Gemini Files API
    if (!job.originalAudioPath || !fs.existsSync(job.originalAudioPath)) {
      throw new Error('AI ანალიზისთვის ვიდეოს უნდა ჰქონდეს აუდიო ბილიკი.');
    }

    setJobProgress(job, 72);
    const aiSegments = await transcribeAndTranslateWithGemini(
      job.originalAudioPath,
      job.duration,
      params.sourceLang,
      params.model,
      (m) => addJobLog(job, m),
      params.targetLang || 'ka',
    );

    job.segments = aiSegments;
    setJobProgress(job, 100, 'ready_for_render');
    addJobLog(job, 'AI ტრანსკრიფცია და თარგმანი მზადაა. შეგიძლიათ დაიწყოთ გახმოვანება.');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'დაფიქსირდა მოულოდნელი შეცდომა მომზადებისას.';
    job.error = msg;
    addJobLog(job, `შეცდომა: ${msg}`);
    setJobProgress(job, job.progress, 'error');
  } finally {
    if (params.cookiesPath) {
      fs.rmSync(params.cookiesPath, { force: true });
    }
    if (params.uploadedVideoPath && fs.existsSync(params.uploadedVideoPath)) {
      fs.rmSync(params.uploadedVideoPath, { force: true });
    }
  }
}

export async function runRenderPipeline(
  job: Job,
  req: RenderRequest,
  elevenLabsApiKey?: string,
): Promise<void> {
  let partsDirToClean: string | null = null;
  try {
    if (req.targetLang) {
      job.targetLang = req.targetLang;
    }
    if (req.audioOnly) {
      job.isAudioOnly = true;
    }
    if (!job.sourcePath || !fs.existsSync(job.sourcePath)) {
      if (!job.isAudioOnly || !job.originalAudioPath || !fs.existsSync(job.originalAudioPath)) {
        throw new Error('საწყისი მედია ფაილი ვერ მოიძებნა. თავიდან ატვირთეთ ფაილი.');
      }
    }

    const musicVolume = Math.max(0.05, Math.min(1.0, Number(req.musicVolume) || 0.55));
    const vocalSuppression = Math.max(0.02, Math.min(0.15, Number(req.vocalSuppression) || 0.04));
    const isPersonalTrackMode = req.voiceSourceMode === 'personal_track';
    const personalDenoise = req.personalVoiceDenoise !== false;
    const personalNormalize = req.personalVoiceNormalize !== false;

    const georgianWavPath = resolveSafeChildPath(job.dir, 'georgian_only_synced.wav');
    let finalMixTargetDuration = job.duration;

    if (isPersonalTrackMode) {
      if (!job.personalVoicePath || !fs.existsSync(job.personalVoicePath)) {
        throw new Error('გთხოვთ ჯერ ჩაწეროთ ან ატვირთოთ თქვენი პირადი ხმის ბილიკი.');
      }

      job.error = undefined;
      job.placedSegments = [];
      setJobProgress(job, 15, 'rendering');
      const fxTags = [
        personalDenoise ? 'ხმაურის შემცირება' : null,
        personalNormalize ? 'ხმამაღლობის გათანაბრება' : null,
      ]
        .filter(Boolean)
        .join(' + ');
      addJobLog(
        job,
        `მთლიანი პირადი ხმის ბილიკის დამუშავება (${job.personalVoiceName || 'პირადი ხმა'}${fxTags ? ` · ${fxTags}` : ''})...`,
      );

      await processPersonalVoiceToStereo44kWav(job.personalVoicePath, georgianWavPath, {
        denoise: personalDenoise,
        normalize: personalNormalize,
        volumeGain: Math.max(0.25, Math.min(2.0, Number(req.personalVoiceVolume ?? 1.0))),
        startOffsetSec: Math.max(0, Number(req.personalVoiceOffsetSec ?? 0)),
        targetDurationSec: job.duration > 0 ? job.duration : undefined,
        trimOuterSilence: false,
      });

      job.outputWavPath = georgianWavPath;
      setJobProgress(job, 62);
      const georgianMp3Path = resolveSafeChildPath(job.dir, 'georgian_only_synced.mp3');
      await encodeWavToMp3(georgianWavPath, georgianMp3Path);
      job.outputMp3Path = georgianMp3Path;
      addJobLog(job, 'პირადი ხმის ბილიკი მზადაა ვიდეოსთან შერევისთვის.');
    } else {
    const defaultChannel: SpeakerChannel = {
      id: 'ch1',
      name: 'კაცი — გიორგი',
      color: '#d4a853',
      voiceProfile: 'man',
      ttsEngine: req.ttsEngine,
      voice: req.voice,
      rate: req.rate,
      pitch: req.pitch,
      volume: 1.0,
      muted: false,
      solo: false,
      elevenLabs: req.elevenLabs,
    };

    const configuredChannels =
      Array.isArray(req.speakerChannels) && req.speakerChannels.length > 0
        ? req.speakerChannels.slice(0, MAX_SPEAKER_CHANNELS)
        : [defaultChannel];

    const channelMap = new Map(configuredChannels.map((c) => [c.id, c]));
    const fallbackChannel = configuredChannels[0] || defaultChannel;
    const anySolo = configuredChannels.some((c) => Boolean(c.solo));

    const resolveChannelForSegment = (channelId?: string) => {
      if (channelId && channelMap.has(channelId)) {
        return channelMap.get(channelId)!;
      }
      return fallbackChannel;
    };

    const isChannelAudible = (ch: SpeakerChannel) => {
      if (anySolo) return Boolean(ch.solo) && !ch.muted;
      return !ch.muted;
    };

    const glossaryRules = sanitizeGlossaryRules(req.glossaryRules);
    let glossaryAppliedHits = 0;

    type SegmentWithOrigin = Segment & { originId: number };
    const sanitizedSegments: SegmentWithOrigin[] = req.segments
      .map((s) => {
        const displayText = String(s.text || '').trim();
        const rawTtsText = String(s.tts_text || s.text || '').trim();
        const gloss = applyGlossaryToText(rawTtsText, glossaryRules);
        glossaryAppliedHits += gloss.matchedCount;
        const origId = Number(s.id) || 0;
        return {
          id: origId,
          originId: origId,
          start: Math.max(0, Number(s.start) || 0),
          end: Math.max(0.1, Number(s.end) || 0.5),
          original: String(s.original || '').trim(),
          text: displayText,
          tts_text: gloss.text,
          channelId: typeof s.channelId === 'string' && s.channelId.trim() ? s.channelId.trim() : fallbackChannel.id,
          speaker: typeof s.speaker === 'string' ? s.speaker.trim() : undefined,
        };
      })
      .filter((s) => {
        const hasPersonalRec = Boolean(
          s.originId > 0 &&
            job.segmentAudioPaths?.[s.originId]?.path &&
            fs.existsSync(job.segmentAudioPaths[s.originId].path),
        );
        if (!hasPersonalRec && s.tts_text.length === 0) return false;
        const ch = resolveChannelForSegment(s.channelId);
        return isChannelAudible(ch);
      })
      .sort((a, b) => a.start - b.start)
      .map((s, idx) => ({
        ...s,
        id: idx + 1,
        end: s.end <= s.start ? Number((s.start + 0.5).toFixed(3)) : Number(s.end.toFixed(3)),
      }));

    if (sanitizedSegments.length === 0) {
      throw new Error('გახმოვანებისთვის არცერთი აქტიური სეგმენტი არ არის (შეამოწმეთ Mute/Solo არხები).');
    }

    job.segments = req.segments;
    job.error = undefined;
    job.placedSegments = [];
    setJobProgress(job, 5, 'rendering');
    if (glossaryAppliedHits > 0) {
      addJobLog(job, `გამოთქმის ლექსიკონი: გამოყენებულია ${glossaryAppliedHits} ჩანაცვლება (სუბტიტრები უცვლელია).`);
    }

    const partsDir = resolveSafeChildPath(job.dir, 'parts');
    partsDirToClean = partsDir;
    fs.rmSync(partsDir, { recursive: true, force: true });
    fs.mkdirSync(partsDir, { recursive: true });

    const ttsCacheDir = resolveSafeChildPath(job.dir, 'tts_cache');
    fs.mkdirSync(ttsCacheDir, { recursive: true });
    let ttsCacheHits = 0;

    let activeSegments = sanitizedSegments;
    const total = activeSegments.length;
    const minGap = Math.max(0.02, Math.min(0.45, Number(req.minGap ?? 0.08)));
    const strictSync = req.strictSync !== false;
    const maxAtempo = Math.max(1.0, Math.min(1.8, Number(req.maxAtempo) || 1.45));

    let cachedActiveWavs = new Map<number, string>();
    if (req.aiFitDuration && isGeminiConfigured()) {
      const fitMode = req.aiFitMeasureMode || 'edge_tts';
      const fitCacheDir = resolveSafeChildPath(partsDir, 'fit_cache');
      addJobLog(
        job,
        `ჩართულია AI ხანგრძლივობის ავტო-მორგება (${fitMode}) >105% და <75% ფრაზებისთვის...`,
      );
      setJobProgress(job, 7);
      try {
        const fitOut = await fitSegmentsDuration({
          segments: activeSegments,
          measureMode: fitMode,
          targetLang: req.targetLang || 'ka',
          minGap,
          speakerChannels: configuredChannels,
          ttsEngine: req.ttsEngine,
          voice: req.voice,
          rate: req.rate,
          pitch: req.pitch,
          elevenLabs: req.elevenLabs,
          elevenLabsApiKey,
          keepWavDir: fitMode === 'active_tts' ? fitCacheDir : undefined,
          onLog: (m) => addJobLog(job, m),
        });
        const originById = new Map(activeSegments.map((s) => [s.id, s.originId]));
        activeSegments = fitOut.updatedSegments.map((s) => ({
          ...s,
          originId: originById.get(s.id) ?? s.id,
        }));
        cachedActiveWavs = fitOut.cachedActiveWavs;
        // Keep job.segments in sync so SRT/VTT subtitles match the rewritten speech
        const updatedMap = new Map(activeSegments.map((s) => [s.id, s]));
        job.segments = job.segments.map((orig) => {
          const upd = updatedMap.get(orig.id);
          return upd ? { ...orig, text: upd.text, tts_text: upd.tts_text } : orig;
        });
        addJobLog(
          job,
          `AI ხანგრძლივობის მორგება დასრულდა: შეცვლილია ${fitOut.changedCount}/${fitOut.measuredCount} ფრაზა.`,
        );
      } catch (fitErr) {
        addJobLog(
          job,
          `გაფრთხილება: AI ხანგრძლივობის მორგება გამოტოვებულია (${fitErr instanceof Error ? fitErr.message : 'შეცდომა'}) — გრძელდება არსებული თარგმანით.`,
        );
      }
    }

    const audioFlowMode: AudioFlowMode =
      req.audioFlowMode === 'cap_pauses' ||
      req.audioFlowMode === 'continuous' ||
      req.audioFlowMode === 'original'
        ? req.audioFlowMode
        : job.isAudioOnly
          ? 'cap_pauses'
          : 'original';
    const maxPauseSec = Math.max(
      0.15,
      Math.min(3.0, Number(req.maxPauseSec ?? (job.isAudioOnly ? 0.9 : 99))),
    );
    const trimInternalPauses =
      typeof req.trimInternalPauses === 'boolean'
        ? req.trimInternalPauses
        : Boolean(job.isAudioOnly);

    const activeChannelIds = new Set(activeSegments.map((s) => resolveChannelForSegment(s.channelId).id));
    addJobLog(
      job,
      `იწყება ${total} სეგმენტის გახმოვანება (${activeChannelIds.size} დიქტორის არხი · ${
        audioFlowMode === 'continuous'
          ? `უწყვეტი ნაკადი ${maxPauseSec.toFixed(2)}წმ`
          : audioFlowMode === 'cap_pauses'
            ? `მაქს. პაუზა ${maxPauseSec.toFixed(2)}წმ`
            : `პაუზა-პრიორიტეტი ${Math.round(minGap * 1000)}მწმ`
      }${trimInternalPauses ? ' · შიდა პაუზების შეკუმშვა' : ''})...`,
    );

    // Step 1 & 2: Synthesize every segment & trim ONLY outer dead silence first (preserving natural internal pauses)
    let completedCount = 0;
    const synthMeta = await runWithConcurrency(activeSegments, 2, async (seg) => {
      const ch = resolveChannelForSegment(seg.channelId);
      const rawMp3 = resolveSafeChildPath(partsDir, `seg_${seg.id}_raw.mp3`);
      const trimWav = resolveSafeChildPath(partsDir, `seg_${seg.id}_trim.wav`);
      const baseRate = Number.isFinite(ch.rate) ? ch.rate : req.rate;
      const basePitch = Number.isFinite(ch.pitch) ? ch.pitch : req.pitch;
      const engineChoice = ch.ttsEngine || req.ttsEngine;
      const voiceChoice = ch.voice || req.voice;

      const activeEl = ch.elevenLabs || req.elevenLabs;
      const cacheKey = crypto
        .createHash('sha256')
        .update(
          JSON.stringify({
            text: seg.tts_text,
            engine: engineChoice,
            voice: voiceChoice,
            rate: baseRate,
            pitch: basePitch,
            targetLang: req.targetLang || 'ka',
            el: engineChoice === 'elevenlabs' ? activeEl || null : null,
          }),
        )
        .digest('hex')
        .slice(0, 24);
      const cachedMp3 = resolveSafeChildPath(ttsCacheDir, `${cacheKey}.mp3`);

      let engineUsed: string = engineChoice;
      let isPersonalRecording = false;
      const personalRec =
        seg.originId > 0 ? job.segmentAudioPaths?.[seg.originId] : undefined;
      const preSynthesizedWav = cachedActiveWavs.get(seg.id);

      if (personalRec && fs.existsSync(personalRec.path)) {
        // User recorded/uploaded their own voice for this specific phrase — skip TTS completely!
        await processPersonalVoiceToStereo44kWav(personalRec.path, trimWav, {
          denoise: personalDenoise,
          normalize: personalNormalize,
          trimOuterSilence: true,
        });
        engineUsed = 'პირადი ხმა (Mic)';
        isPersonalRecording = true;
        ttsCacheHits++;
      } else if (preSynthesizedWav && fs.existsSync(preSynthesizedWav)) {
        // Reuse exact winning WAV from active_tts AI-fit so paid ElevenLabs credits are NEVER spent twice!
        fs.copyFileSync(preSynthesizedWav, trimWav);
        engineUsed = `${engineChoice} (AI-fit cached)`;
        ttsCacheHits++;
      } else if (fs.existsSync(cachedMp3) && fs.statSync(cachedMp3).size > 256) {
        // Fast partial re-render: reuse previously synthesized unchanged phrase from persistent job cache
        fs.copyFileSync(cachedMp3, rawMp3);
        engineUsed = `${engineChoice} (cached)`;
        ttsCacheHits++;
        await trimSilenceToStereo44kWav(rawMp3, trimWav, trimInternalPauses);
      } else {
        const synth = await synthesizeWithFallback({
          text: seg.tts_text,
          outMp3Path: rawMp3,
          workDir: partsDir,
          ttsEngine: engineChoice,
          voice: voiceChoice,
          rate: baseRate,
          pitch: basePitch,
          targetLang: req.targetLang || 'ka',
          elevenLabsApiKey,
          elevenLabsSettings: activeEl,
          segmentLabel: `სეგმენტი #${seg.id} (${ch.name})`,
          onLog: (m) => addJobLog(job, m),
        });
        engineUsed = synth.engineUsed;
        if (fs.existsSync(rawMp3) && fs.statSync(rawMp3).size > 256) {
          const tmpCache = resolveSafeChildPath(ttsCacheDir, `${cacheKey}.${process.pid}.tmp`);
          try {
            fs.copyFileSync(rawMp3, tmpCache);
            fs.renameSync(tmpCache, cachedMp3);
          } catch {
            try {
              fs.rmSync(tmpCache, { force: true });
            } catch {
              // Ignore cache write errors
            }
          }
        }
        // Trim outer silence (and optionally long internal pauses for compact audio dubbing)
        await trimSilenceToStereo44kWav(rawMp3, trimWav, trimInternalPauses);
      }

      completedCount++;
      const pct = 10 + (completedCount / total) * 42;
      setJobProgress(job, pct);
      if (completedCount === total || completedCount % Math.max(1, Math.floor(total / 6)) === 0) {
        addJobLog(job, `გახმოვანებულია ${completedCount}/${total} ფრაზა...`);
      }

      return {
        id: seg.id,
        rawMp3: fs.existsSync(rawMp3) ? rawMp3 : trimWav,
        trimWav,
        engineUsed,
        isPersonalRecording,
        ttsEngine: engineChoice,
        voice: voiceChoice,
        baseRate,
        basePitch,
        channelId: ch.id,
        channelName: ch.name,
        voiceProfile: isPersonalRecording ? undefined : ((ch.voiceProfile || seg.voiceProfile) as VoiceProfileId | undefined),
        customVoiceProfile: isPersonalRecording ? undefined : ch.customVoiceProfile,
        volumeGain: isPersonalRecording
          ? Math.max(0.25, Math.min(2.0, Number(req.personalVoiceVolume ?? 1.0)))
          : Number(ch.volume ?? 1.0),
      };
    });

    job.ttsCacheHits = ttsCacheHits;
    job.ttsCacheTotal = total;
    if (ttsCacheHits > 0) {
      addJobLog(
        job,
        `TTS ქეში: ${ttsCacheHits}/${total} უცვლელი ფრაზა მყისიერად აღდგა ქეშიდან (დაიზოგა დრო და კვოტა).`,
      );
    }

    // Step 3: Pause-First Zero-Drift Sync + Sample-Accurate PCM Stitching (44100 Hz, 16-bit stereo)
    // Voices are NEVER slowed down (factor >= 1.0): shorter phrases keep 1.00x and fill the remaining slot with natural pause.
    addJobLog(
      job,
      'პაუზა-პრიორიტეტის ნულოვანი დრიფტის სინქრონიზაცია (შენელების გარეშე · მხოლოდ გადაჭარბებისას ადაპტაცია)...',
    );
    setJobProgress(job, 56);

    const SAMPLE_RATE = 44100;
    const BYTES_PER_FRAME = 4;
    let currentFrame = 0;
    const pcmChunks: Buffer[] = [];
    const placedSegments: PlacedSegment[] = [];
    let nativeReSynthCount = 0;
    let internalPauseCompressedCount = 0;
    let cappedPauseCount = 0;
    let savedPauseSec = 0;

    for (let i = 0; i < activeSegments.length; i++) {
      const seg = activeSegments[i];
      const meta = synthMeta[i];
      let activeTrimWav = meta.trimWav;
      let rawDur = extractWavPcm(activeTrimWav).durationSec;
      let nativeRateUsed = meta.baseRate;
      let engineUsedFinal = meta.engineUsed;

      const targetStart = seg.start;
      const prevEndSec = currentFrame / SAMPLE_RATE;
      const driftBefore = Math.max(0, prevEndSec - targetStart);
      const effectiveGap =
        i > 0 ? (strictSync && driftBefore > 0.35 ? Math.min(minGap, 0.03) : minGap) : 0;

      let actualStart: number;
      if (audioFlowMode === 'continuous') {
        if (i === 0) {
          actualStart = 0;
          if (targetStart > 0.25) {
            cappedPauseCount++;
            savedPauseSec += targetStart;
          }
        } else {
          const origGap = Math.max(0, targetStart - prevEndSec);
          actualStart = prevEndSec + maxPauseSec;
          if (origGap > maxPauseSec + 0.15) {
            cappedPauseCount++;
            savedPauseSec += origGap - maxPauseSec;
          }
        }
      } else if (audioFlowMode === 'cap_pauses') {
        if (i === 0) {
          actualStart = Math.min(Math.max(0, targetStart), maxPauseSec);
          if (targetStart > maxPauseSec + 0.15) {
            cappedPauseCount++;
            savedPauseSec += targetStart - actualStart;
          }
        } else {
          const rawDesiredStart = Math.max(targetStart, prevEndSec + effectiveGap);
          const rawGap = rawDesiredStart - prevEndSec;
          if (rawGap > maxPauseSec) {
            cappedPauseCount++;
            savedPauseSec += rawGap - maxPauseSec;
            actualStart = prevEndSec + maxPauseSec;
          } else {
            actualStart = rawDesiredStart;
          }
        }
      } else {
        actualStart = Math.max(targetStart, prevEndSec + effectiveGap);
      }

      // Strict deadline from original timeline (in compact audio modes keep natural 1.0x speed unless original mode)
      const isLastSegment = i === activeSegments.length - 1;
      const nextDeadline =
        audioFlowMode !== 'original'
          ? actualStart + rawDur
          : !isLastSegment
            ? activeSegments[i + 1].start - minGap
            : job.duration > 0.5
              ? job.duration - 0.05
              : actualStart + rawDur;

      const available =
        audioFlowMode !== 'original' ? rawDur : Math.max(0.3, nextDeadline - actualStart);

      // Stage 0 (0-credit): If phrase overflows, compress long internal dead pauses (>0.22s) BEFORE touching voice speed
      if (rawDur > available && !meta.isPersonalRecording) {
        try {
          const tightWav = resolveSafeChildPath(partsDir, `seg_${seg.id}_tight.wav`);
          await trimSilenceToStereo44kWav(meta.rawMp3, tightWav, true);
          const tightDur = extractWavPcm(tightWav).durationSec;
          if (tightDur > 0.1 && tightDur < rawDur - 0.03) {
            activeTrimWav = tightWav;
            rawDur = tightDur;
            internalPauseCompressedCount++;
          }
        } catch {
          // Keep outer-trimmed WAV if pause compression fails
        }
      }

      // Stage A (Edge TTS only — FREE): Native Neural Edge Rate FIRST (never re-spends paid ElevenLabs credits)
      const canUseNativeEdgeBoost =
        !meta.isPersonalRecording &&
        meta.ttsEngine === 'edge' &&
        engineUsedFinal.toLowerCase().includes('edge');
      if (rawDur > available && rawDur / available > 1.12 && canUseNativeEdgeBoost) {
        const nativePct = Math.min(35, Math.round((rawDur / available - 1) * 100));
        const boostedRate = Math.min(45, Math.max(meta.baseRate + 5, meta.baseRate + nativePct));

        if (boostedRate > meta.baseRate) {
          try {
            const fastMp3 = resolveSafeChildPath(partsDir, `seg_${seg.id}_fast.mp3`);
            const fastTrimWav = resolveSafeChildPath(partsDir, `seg_${seg.id}_fast_trim.wav`);
            const fastRes = await synthesizeWithFallback({
              text: seg.tts_text,
              outMp3Path: fastMp3,
              workDir: partsDir,
              ttsEngine: 'edge',
              voice: meta.voice,
              rate: boostedRate,
              pitch: meta.basePitch,
              targetLang: req.targetLang || 'ka',
              segmentLabel: `სეგმენტი #${seg.id} (ტემპი +${boostedRate}%)`,
              onLog: () => {},
            });
            await trimSilenceToStereo44kWav(fastMp3, fastTrimWav, true);
            const fastDur = extractWavPcm(fastTrimWav).durationSec;
            if (fastDur > 0.1 && fastDur < rawDur) {
              activeTrimWav = fastTrimWav;
              rawDur = fastDur;
              nativeRateUsed = boostedRate;
              engineUsedFinal = fastRes.engineUsed;
              nativeReSynthCount++;
            }
          } catch {
            // Keep existing trimmed WAV if fast re-synthesis transiently fails
          }
        }
      }

      // Stage B: Fine FFmpeg atempo catch-up (STRICTLY >= 1.0 — NEVER slows down any voice!)
      const fitWav = resolveSafeChildPath(partsDir, `seg_${seg.id}_fit.wav`);
      let factor = 1.0;

      if (rawDur > available) {
        const neededFactor = rawDur / available;
        const driftSec = Math.max(0, actualStart - targetStart);

        if (strictSync) {
          const catchupCap =
            driftSec > 0.5 || isLastSegment
              ? Math.min(1.7, Math.max(maxAtempo, 1.55, neededFactor))
              : Math.max(maxAtempo, 1.55);
          factor = Math.max(1.0, Math.min(catchupCap, neededFactor));
        } else if (maxAtempo > 1.0) {
          factor = Math.max(1.0, Math.min(maxAtempo, neededFactor));
        }

        if (factor <= 1.015) {
          factor = 1.0;
        }
      }

      // Preserve pure studio timbre of real ElevenLabs voices (skip synthetic formant shifting)
      const effectiveVoiceProfile =
        meta.ttsEngine === 'elevenlabs' ? undefined : meta.voiceProfile;
      const effectiveCustomProfile =
        meta.ttsEngine === 'elevenlabs' ? undefined : meta.customVoiceProfile;
      await applyAtempoToWav(
        activeTrimWav,
        fitWav,
        factor,
        meta.volumeGain,
        effectiveVoiceProfile,
        effectiveCustomProfile,
      );

      const { pcm: segPcm, durationSec: placedDur } = extractWavPcm(fitWav);
      const targetFrame = Math.max(currentFrame, Math.round(actualStart * SAMPLE_RATE));

      if (targetFrame > currentFrame) {
        const padFrames = targetFrame - currentFrame;
        pcmChunks.push(Buffer.alloc(padFrames * BYTES_PER_FRAME));
        currentFrame = targetFrame;
      }

      const finalActualStart = currentFrame / SAMPLE_RATE;
      pcmChunks.push(segPcm);
      currentFrame += Math.floor(segPcm.length / BYTES_PER_FRAME);
      const finalActualEnd = currentFrame / SAMPLE_RATE;

      placedSegments.push({
        id: seg.id,
        orig_start: Number(seg.start.toFixed(3)),
        orig_end: Number(seg.end.toFixed(3)),
        actual_start: Number(finalActualStart.toFixed(3)),
        actual_end: Number(finalActualEnd.toFixed(3)),
        raw_dur: Number(rawDur.toFixed(3)),
        placed_dur: Number(placedDur.toFixed(3)),
        speed: Number(factor.toFixed(2)),
        native_rate: nativeRateUsed,
        text: seg.text,
        tts_text: seg.tts_text,
        engine_used: engineUsedFinal,
        channelId: meta.channelId,
        channelName: meta.channelName,
        voiceProfile: meta.voiceProfile,
      });

      if (i % Math.max(1, Math.floor(total / 5)) === 0) {
        setJobProgress(job, 56 + ((i + 1) / total) * 14);
      }
    }

    if (internalPauseCompressedCount > 0) {
      addJobLog(
        job,
        `პაუზა-პრიორიტეტი: ${internalPauseCompressedCount} გადაჭარბებულ ფრაზაზე შეიკუმშა შიდა პაუზა; დანარჩენებმა შეინარჩუნეს 100% ბუნებრივი რიტმი.`,
      );
    }
    if (nativeReSynthCount > 0) {
      addJobLog(
        job,
        `ჭკვიანი ტემპი: ${nativeReSynthCount} ფრაზა ადაპტირდა ბუნებრივი Edge TTS სიჩქარით დრიფტის თავიდან ასაცილებლად.`,
      );
    }

    if (cappedPauseCount > 0) {
      addJobLog(
        job,
        `პაუზების კონტროლი: შეიკუმშა ${cappedPauseCount} გრძელი პაუზა (დაიზოგა ${savedPauseSec.toFixed(1)} წმ მკვდარი სიჩუმე).`,
      );
    }

    // Lock stitched PCM audio track:
    // - Video or 'original' mode: exact job.duration
    // - Audio-only compact modes ('cap_pauses' / 'continuous'): stop cleanly 0.25s after final speech (no dead tail)
    let finalPcmChunks = pcmChunks;
    if (job.isAudioOnly && audioFlowMode !== 'original') {
      const tailPadFrames = Math.round(0.25 * SAMPLE_RATE);
      pcmChunks.push(Buffer.alloc(tailPadFrames * BYTES_PER_FRAME));
      currentFrame += tailPadFrames;
      finalMixTargetDuration = Math.max(0.5, currentFrame / SAMPLE_RATE);
    } else if (job.duration > 0) {
      const exactVideoFrames = Math.round(job.duration * SAMPLE_RATE);
      if (exactVideoFrames > currentFrame) {
        pcmChunks.push(Buffer.alloc((exactVideoFrames - currentFrame) * BYTES_PER_FRAME));
      } else if (currentFrame > exactVideoFrames) {
        const exactBytes = exactVideoFrames * BYTES_PER_FRAME;
        const merged = Buffer.concat(pcmChunks);
        finalPcmChunks = [merged.subarray(0, exactBytes)];
      }
    }

    writeStereo44kWav(georgianWavPath, finalPcmChunks);
    job.outputWavPath = georgianWavPath;
    job.placedSegments = placedSegments;

    // Step 4: Export Dubbed MP3, actual SRT, WebVTT (for HTML5 <track>), and sync report JSON
    addJobLog(job, 'MP3 ბილიკის, SRT/WebVTT სუბტიტრების და სინქრონიზაციის ანგარიშის გენერაცია...');
    setJobProgress(job, 72);

    const georgianMp3Path = resolveSafeChildPath(job.dir, 'georgian_only_synced.mp3');
    await encodeWavToMp3(georgianWavPath, georgianMp3Path);
    job.outputMp3Path = georgianMp3Path;

    const subtitleRows = placedSegments.map((p) => ({
      id: p.id,
      start: p.actual_start,
      end: p.actual_end,
      text: p.text,
    }));

    const srtPath = resolveSafeChildPath(job.dir, 'georgian_dub_actual.srt');
    fs.writeFileSync(srtPath, segmentsToSrt(subtitleRows), 'utf8');
    job.outputSrtPath = srtPath;

    const vttPath = resolveSafeChildPath(job.dir, 'georgian_dub_actual.vtt');
    fs.writeFileSync(vttPath, segmentsToVtt(subtitleRows), 'utf8');
    job.outputVttPath = vttPath;

    const assSourcePath = job.sourcePath && fs.existsSync(job.sourcePath) ? job.sourcePath : undefined;
    const srcProbe = assSourcePath && !job.isAudioOnly ? await probeMedia(assSourcePath).catch(() => null) : null;
    const assPath = resolveSafeChildPath(job.dir, 'georgian_dub_actual.ass');
    fs.writeFileSync(
      assPath,
      segmentsToAss(subtitleRows, {
        playResX: srcProbe?.width || 1280,
        playResY: srcProbe?.height || 720,
        fontName: 'Noto Sans Georgian',
      }),
      'utf8',
    );
    job.outputAssPath = assPath;

    const syncJsonPath = resolveSafeChildPath(job.dir, 'georgian_sync_actual.json');
    fs.writeFileSync(
      syncJsonPath,
      JSON.stringify(
        {
          jobId: job.id,
          video_duration: job.duration,
          mix_mode: req.mixMode,
          tts_engine: req.ttsEngine,
          voice: req.voice,
          max_atempo: maxAtempo,
          strict_sync: strictSync,
          segments: placedSegments,
        },
        null,
        2,
      ),
      'utf8',
    );
    job.outputJsonPath = syncJsonPath;
    }

    // Step 5: Background Music Preservation / Original Ducking / Vocal Removal
    let bgWavPath: string | undefined;
    job.outputBgMp3Path = undefined;
    const hasOriginalAudio = Boolean(job.originalAudioPath && fs.existsSync(job.originalAudioPath));

    if (req.mixMode === 'duck_original') {
      if (hasOriginalAudio) {
        addJobLog(
          job,
          'ორიგინალი აუდიოს შენარჩუნება ავტო-დაქინგით (საუბრისას ორიგინალი ავტომატურად ჩაიწევს)...',
        );
        setJobProgress(job, 80);
        const origWav = resolveSafeChildPath(job.dir, 'bg_music_extracted.wav');
        await convertAudioToStereo44kWav(job.originalAudioPath!, origWav);
        bgWavPath = origWav;
      } else {
        addJobLog(job, 'საწყის ვიდეოს აუდიო არ აქვს — გამოიყენება მხოლოდ პირადი ხმა.');
      }
    } else if (req.mixMode === 'keep_music_free') {
      if (hasOriginalAudio) {
        addJobLog(
          job,
          job.audioChannels >= 2
            ? 'ფონური მუსიკის გამოყოფა: სტერეო Mid-Side ვოკალის ჩახშობა (უფასო FFmpeg)...'
            : 'ფონური ატმოსფეროს დამუშავება: მონო მეტყველების დიაპაზონის ჩახშობა...',
        );
        setJobProgress(job, 80);
        const bgSourcePath =
          job.sourcePath && fs.existsSync(job.sourcePath) ? job.sourcePath : job.originalAudioPath!;
        const extractedWav = resolveSafeChildPath(job.dir, 'bg_music_extracted.wav');
        await extractBackgroundMusicFree(
          bgSourcePath,
          extractedWav,
          job.audioChannels,
          vocalSuppression,
        );
        bgWavPath = extractedWav;

        const bgMp3 = resolveSafeChildPath(job.dir, 'bg_music_extracted.mp3');
        await encodeWavToMp3(extractedWav, bgMp3);
        job.outputBgMp3Path = bgMp3;
      } else {
        addJobLog(job, 'საწყის ვიდეოს აუდიო არ აქვს — გამოიყენება მხოლოდ ქართული ხმა.');
      }
    } else if (req.mixMode === 'custom_bg_or_ai') {
      setJobProgress(job, 80);
      const extractedWav = resolveSafeChildPath(job.dir, 'bg_music_extracted.wav');
      const serverReplicateToken = (process.env.REPLICATE_API_TOKEN || '').trim();
      if (job.customBgPath && fs.existsSync(job.customBgPath)) {
        addJobLog(job, `ატვირთული სუფთა ინსტრუმენტალის მომზადება (${job.customBgName || 'ფონური ტრეკი'})...`);
        await convertAudioToStereo44kWav(job.customBgPath, extractedWav);
        bgWavPath = extractedWav;
      } else if (serverReplicateToken && job.originalAudioPath) {
        await runReplicateDemucs(
          job.originalAudioPath,
          extractedWav,
          serverReplicateToken,
          job.dir,
          (m) => addJobLog(job, m),
        );
        bgWavPath = extractedWav;
      } else if (hasOriginalAudio) {
        addJobLog(
          job,
          'ინსტრუმენტალი ან სერვერის Replicate ტოკენი არ არის დაყენებული — გამოიყენება უფასო FFmpeg ვოკალის ჩახშობა.',
        );
        const bgSourcePath =
          job.sourcePath && fs.existsSync(job.sourcePath) ? job.sourcePath : job.originalAudioPath!;
        await extractBackgroundMusicFree(
          bgSourcePath,
          extractedWav,
          job.audioChannels,
          vocalSuppression,
        );
        bgWavPath = extractedWav;
      }

      if (bgWavPath && fs.existsSync(bgWavPath)) {
        const bgMp3 = resolveSafeChildPath(job.dir, 'bg_music_extracted.mp3');
        await encodeWavToMp3(bgWavPath, bgMp3);
        job.outputBgMp3Path = bgMp3;
      }
    } else {
      addJobLog(job, 'რეჟიმი: მხოლოდ დუბლირებული ხმა (ორიგინალი აუდიო სრულად ჩანაცვლდება).');
    }

    // Step 6: Browser-Safe Video Muxing OR Audio-Only Master Export + Sidechain Ducking
    setJobProgress(job, 90);
    const masteringPreset = req.masteringPreset || 'broadcast_14';
    job.masteringPreset = masteringPreset;

    if (job.isAudioOnly) {
      addJobLog(
        job,
        bgWavPath
          ? 'საბოლოო მასტერ აუდიოს აწყობა (Sidechain Ducking + Broadcast მასტერინგი)...'
          : 'საბოლოო სუფთა გახმოვანებული აუდიოს მასტერინგი (WAV + MP3)...',
      );
      const outMixWavPath = resolveSafeChildPath(job.dir, 'dubbed_mix_master.wav');
      const outMixMp3Path = resolveSafeChildPath(job.dir, 'dubbed_mix_master.mp3');
      await mixAndMasterAudioOnly({
        voiceWavPath: georgianWavPath,
        bgWavPath,
        musicVolume,
        targetDuration: finalMixTargetDuration,
        outputWavPath: outMixWavPath,
        outputMp3Path: outMixMp3Path,
        masteringPreset,
        onLog: (m) => addJobLog(job, m),
      });

      const mixMp3Stat = fs.statSync(outMixMp3Path);
      job.outputMixWavPath = outMixWavPath;
      job.outputMixMp3Path = outMixMp3Path;
      job.renderCompletedAt = Date.now();
      setJobProgress(job, 100, 'completed');
      addJobLog(
        job,
        `მზადაა! დუბლირებული აუდიო (dubbed_${job.targetLang}.mp3 · ${(mixMp3Stat.size / (1024 * 1024)).toFixed(2)} MB) წარმატებით აეწყო.`,
      );
    } else {
      addJobLog(
        job,
        bgWavPath
          ? 'საბოლოო MP4 ვიდეოს აწყობა (Sidechain Ducking + კოდეკის თავსებადობის შემოწმება)...'
          : 'საბოლოო MP4 ვიდეოს აწყობა (100% გახმოვანება + კოდეკის თავსებადობის შემოწმება)...',
      );

      const outMp4Path = resolveSafeChildPath(job.dir, 'dubbed_ka.mp4');
      const hasBranding =
        Boolean(job.watermarkPath && fs.existsSync(job.watermarkPath)) ||
        Boolean(job.introVideoPath && fs.existsSync(job.introVideoPath)) ||
        Boolean(job.outroVideoPath && fs.existsSync(job.outroVideoPath));
      const baseMuxPath = hasBranding
        ? resolveSafeChildPath(job.dir, 'dubbed_ka_base.mp4')
        : outMp4Path;

      const muxResult = await mixAndMuxFinalVideo({
        sourceVideoPath: job.sourcePath!,
        georgianWavPath: georgianWavPath,
        bgWavPath,
        musicVolume,
        videoDuration: job.duration,
        outputMp4Path: baseMuxPath,
        targetLang: req.targetLang || job.targetLang || 'ka',
        masteringPreset,
        onLog: (m) => addJobLog(job, m),
      });

      if (hasBranding) {
        setJobProgress(job, 94, 'rendering');
        await applyVideoBrandingAndClips({
          mainMp4Path: baseMuxPath,
          outputMp4Path: outMp4Path,
          workDir: job.dir,
          watermarkPath: job.watermarkPath,
          watermarkPosition: req.watermarkPosition || 'top_right',
          watermarkOpacity: req.watermarkOpacity ?? 0.85,
          watermarkScale: req.watermarkScale ?? 0.14,
          introVideoPath: job.introVideoPath,
          outroVideoPath: job.outroVideoPath,
          onLog: (m) => addJobLog(job, m),
        });
        fs.rmSync(baseMuxPath, { force: true });
      }

      const outStat = fs.statSync(outMp4Path);
      if (outStat.size <= 4096) {
        throw new Error('საბოლოო MP4 ფაილი დაზიანებულია ან ცარიელია.');
      }

      job.videoTranscoded = hasBranding ? true : muxResult.videoTranscoded;
      job.sourceVideoCodec = muxResult.sourceVideoCodec;
      job.sourcePixFmt = muxResult.sourcePixFmt;
      job.outputMp4Path = outMp4Path;
      job.renderCompletedAt = Date.now();
      setJobProgress(job, 100, 'completed');
      addJobLog(
        job,
        `მზადაა! საბოლოო ვიდეო (dubbed_${job.targetLang}.mp4 · ${(outStat.size / (1024 * 1024)).toFixed(2)} MB) წარმატებით აეწყო.`,
      );
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'გახმოვანებისას დაფიქსირდა მოულოდნელი შეცდომა.';
    job.error = msg;
    addJobLog(job, `შეცდომა: ${msg}`);
    setJobProgress(job, job.progress, 'error');
  } finally {
    if (partsDirToClean) {
      fs.rmSync(partsDirToClean, { recursive: true, force: true });
    }
  }
}

/**
 * Standalone 100% FREE JSON-to-Georgian Audio pipeline (no video required).
 * Supports both exact timecoded stitching and continuous sequential narration with configurable pauses,
 * plus up to 6 multi-character voice channels with FFmpeg formant/timbre DSP, exporting WAV + MP3 + SRT + JSON.
 */
export async function runAudioOnlyPipeline(
  job: Job,
  req: AudioFromJsonRequest,
  elevenLabsApiKey?: string,
): Promise<void> {
  let partsDirToClean: string | null = null;
  try {
    job.isAudioOnly = true;
    if (req.targetLang) {
      job.targetLang = req.targetLang;
    }
    job.error = undefined;
    job.placedSegments = [];
    setJobProgress(job, 5, 'rendering');
    addJobLog(job, `იწყება აუდიოს გენერაცია ტექსტი/JSON-იდან (${job.targetLang.toUpperCase()})...`);

    let sourceSegments: Segment[] = Array.isArray(req.segments) ? req.segments : [];
    let autoChannels: SpeakerChannel[] | undefined;

    const rawSourceInput =
      typeof req.rawText === 'string' && req.rawText.trim()
        ? req.rawText
        : typeof req.segmentsJson === 'string' && req.segmentsJson.trim()
          ? req.segmentsJson
          : '';

    if (sourceSegments.length === 0 && rawSourceInput) {
      const parsed = parseSmartAudioInput(rawSourceInput, req.inputFormat || 'auto', {
        allowTimeless: true,
        defaultPauseSec: Math.max(0.1, (Number(req.pauseBetweenMs) || 400) / 1000),
        targetLang: job.targetLang,
      });
      if (!parsed.ok) {
        throw new Error(parsed.error || 'ტექსტის ან JSON-ის ფორმატი არასწორია.');
      }
      sourceSegments = parsed.segments;
      autoChannels = parsed.suggestedChannels;
      addJobLog(job, `წყარო წაკითხულია: ${parsed.summary}`);
    }

    const defaultChannel: SpeakerChannel = {
      id: 'ch1',
      name: 'კაცი — გიორგი',
      color: '#d4a853',
      voiceProfile: 'man',
      ttsEngine: req.ttsEngine || 'edge',
      voice: req.voice || 'ka-GE-GiorgiNeural',
      rate: Number(req.rate) || 0,
      pitch: Number(req.pitch) || 0,
      volume: 1.0,
      muted: false,
      solo: false,
      elevenLabs: req.elevenLabs,
    };

    const configuredChannels =
      Array.isArray(req.speakerChannels) && req.speakerChannels.length > 0
        ? req.speakerChannels.slice(0, MAX_SPEAKER_CHANNELS)
        : autoChannels && autoChannels.length > 0
          ? autoChannels.slice(0, MAX_SPEAKER_CHANNELS)
          : [defaultChannel];

    const channelMap = new Map(configuredChannels.map((c) => [c.id, c]));
    const fallbackChannel = configuredChannels[0] || defaultChannel;
    const anySolo = configuredChannels.some((c) => Boolean(c.solo));

    const resolveChannelForSegment = (channelId?: string) => {
      if (channelId && channelMap.has(channelId)) {
        return channelMap.get(channelId)!;
      }
      return fallbackChannel;
    };

    const isChannelAudible = (ch: SpeakerChannel) => {
      if (anySolo) return Boolean(ch.solo) && !ch.muted;
      return !ch.muted;
    };

    const timingMode = req.timingMode === 'timecoded' ? 'timecoded' : 'sequential';
    const pauseBetweenSec = Math.max(0.1, Math.min(2.5, (Number(req.pauseBetweenMs) || 400) / 1000));
    const minGap = Math.max(0.01, Math.min(0.25, Number(req.minGap ?? 0.05)));
    const maxAtempo = Math.max(1.0, Math.min(1.6, Number(req.maxAtempo) || 1.3));

    const glossaryRules = sanitizeGlossaryRules(req.glossaryRules);
    let glossaryAppliedHits = 0;

    const sanitizedSegments: Segment[] = sourceSegments
      .map((s, idx) => {
        const displayText = String(s.text || '').trim();
        const rawTtsText = String(s.tts_text || s.text || '').trim();
        const gloss = applyGlossaryToText(rawTtsText, glossaryRules);
        glossaryAppliedHits += gloss.matchedCount;
        return {
          id: Number(s.id) || idx + 1,
          start: Math.max(0, Number(s.start) || 0),
          end: Math.max(0.1, Number(s.end) || 0.5),
          original: String(s.original || '').trim(),
          text: displayText,
          tts_text: gloss.text,
          channelId:
            typeof s.channelId === 'string' && s.channelId.trim()
              ? s.channelId.trim()
              : fallbackChannel.id,
          speaker: typeof s.speaker === 'string' ? s.speaker.trim() : undefined,
          voiceProfile: s.voiceProfile,
        };
      })
      .filter((s) => {
        if (s.tts_text.length === 0) return false;
        const ch = resolveChannelForSegment(s.channelId);
        return isChannelAudible(ch);
      });
    if (glossaryAppliedHits > 0) {
      addJobLog(job, `გამოთქმის ლექსიკონი: გამოყენებულია ${glossaryAppliedHits} ჩანაცვლება (ტექსტი უცვლელია).`);
    }

    if (timingMode === 'timecoded') {
      sanitizedSegments.sort((a, b) => a.start - b.start);
    }

    const orderedSegments = sanitizedSegments.map((s, idx) => ({
      ...s,
      id: idx + 1,
      end: s.end <= s.start ? Number((s.start + 0.5).toFixed(3)) : Number(s.end.toFixed(3)),
    }));

    if (orderedSegments.length === 0) {
      throw new Error('აუდიოს გენერაციისთვის არცერთი აქტიური ფრაზა არ არის (შეამოწმეთ Mute/Solo არხები).');
    }

    job.segments = orderedSegments;

    const partsDir = resolveSafeChildPath(job.dir, 'parts');
    partsDirToClean = partsDir;
    fs.rmSync(partsDir, { recursive: true, force: true });
    fs.mkdirSync(partsDir, { recursive: true });

    const total = orderedSegments.length;
    const activeChannelIds = new Set(orderedSegments.map((s) => resolveChannelForSegment(s.channelId).id));
    addJobLog(
      job,
      `რეჟიმი: ${timingMode === 'timecoded' ? 'ზუსტი ტაიმკოდები' : `უწყვეტი კითხვა (პაუზა ${Math.round(pauseBetweenSec * 1000)} მწმ)`} · ${total} ფრაზა · ${activeChannelIds.size} პერსონაჟის არხი.`,
    );

    let completedCount = 0;
    const synthMeta = await runWithConcurrency(orderedSegments, 2, async (seg) => {
      const ch = resolveChannelForSegment(seg.channelId);
      const rawMp3 = resolveSafeChildPath(partsDir, `seg_${seg.id}_raw.mp3`);
      const trimWav = resolveSafeChildPath(partsDir, `seg_${seg.id}_trim.wav`);
      const engineChoice = ch.ttsEngine || req.ttsEngine || 'edge';

      const { engineUsed } = await synthesizeWithFallback({
        text: seg.tts_text,
        outMp3Path: rawMp3,
        workDir: partsDir,
        ttsEngine: engineChoice,
        voice: ch.voice || req.voice || 'ka-GE-GiorgiNeural',
        rate: Number.isFinite(ch.rate) ? ch.rate : req.rate || 0,
        pitch: Number.isFinite(ch.pitch) ? ch.pitch : req.pitch || 0,
        targetLang: req.targetLang || 'ka',
        elevenLabsApiKey,
        elevenLabsSettings: ch.elevenLabs || req.elevenLabs,
        segmentLabel: `ფრაზა #${seg.id} (${ch.name})`,
        onLog: (m) => addJobLog(job, m),
      });

      // Trim outer dead silence; optionally compress long internal dead pauses inside phrases
      await trimSilenceToStereo44kWav(rawMp3, trimWav, Boolean(req.trimInternalPauses));

      completedCount++;
      const pct = 10 + (completedCount / total) * 58;
      setJobProgress(job, pct);
      if (completedCount === total || completedCount % Math.max(1, Math.floor(total / 6)) === 0) {
        addJobLog(job, `გახმოვანებულია ${completedCount}/${total} ფრაზა...`);
      }

      return {
        id: seg.id,
        rawMp3,
        trimWav,
        engineUsed,
        ttsEngine: engineChoice,
        channelId: ch.id,
        channelName: ch.name,
        voiceProfile: (ch.voiceProfile || seg.voiceProfile) as VoiceProfileId | undefined,
        customVoiceProfile: ch.customVoiceProfile,
        volumeGain: Number(ch.volume ?? 1.0),
      };
    });

    addJobLog(job, 'პერსონაჟების ფორმანტ-ტემბრული DSP დამუშავება და 44.1 kHz Stereo PCM შეწებება...');
    setJobProgress(job, 72);

    const SAMPLE_RATE = 44100;
    const BYTES_PER_FRAME = 4;
    let currentFrame = 0;
    const pcmChunks: Buffer[] = [];
    const placedSegments: PlacedSegment[] = [];

    for (let i = 0; i < orderedSegments.length; i++) {
      const seg = orderedSegments[i];
      const meta = synthMeta[i];
      let activeTrimWav = meta.trimWav;
      let rawDur = extractWavPcm(activeTrimWav).durationSec;

      const fitWav = resolveSafeChildPath(partsDir, `seg_${seg.id}_fit.wav`);
      let factor = 1.0;
      let targetStartSec = 0;

      if (timingMode === 'timecoded') {
        const minStartSec = currentFrame / SAMPLE_RATE + (i > 0 ? minGap : 0);
        targetStartSec = Math.max(seg.start, minStartSec);

        const targetEnd =
          i + 1 < orderedSegments.length
            ? orderedSegments[i + 1].start - minGap
            : Math.max(seg.end, targetStartSec + rawDur);

        const available = Math.max(0.35, targetEnd - targetStartSec);
        if (rawDur > available) {
          try {
            const tightWav = resolveSafeChildPath(partsDir, `seg_${seg.id}_tight.wav`);
            await trimSilenceToStereo44kWav(meta.rawMp3, tightWav, true);
            const tightDur = extractWavPcm(tightWav).durationSec;
            if (tightDur > 0.1 && tightDur < rawDur - 0.03) {
              activeTrimWav = tightWav;
              rawDur = tightDur;
            }
          } catch {
            // keep outer-trimmed wav
          }
        }
        if (rawDur > available && maxAtempo > 1.0) {
          factor = Math.max(1.0, Math.min(maxAtempo, rawDur / available));
          if (factor <= 1.015) factor = 1.0;
        }
      } else {
        // Sequential continuous narration with configurable breath pause between segments
        targetStartSec = i === 0 ? 0.08 : currentFrame / SAMPLE_RATE + pauseBetweenSec;
        factor = 1.0;
      }

      const effectiveVoiceProfile =
        meta.ttsEngine === 'elevenlabs' ? undefined : meta.voiceProfile;
      const effectiveCustomProfile =
        meta.ttsEngine === 'elevenlabs' ? undefined : meta.customVoiceProfile;
      await applyAtempoToWav(
        activeTrimWav,
        fitWav,
        factor,
        meta.volumeGain,
        effectiveVoiceProfile,
        effectiveCustomProfile,
      );

      const { pcm: segPcm, durationSec: placedDur } = extractWavPcm(fitWav);
      const targetFrame = Math.max(currentFrame, Math.round(targetStartSec * SAMPLE_RATE));

      if (targetFrame > currentFrame) {
        const padFrames = targetFrame - currentFrame;
        pcmChunks.push(Buffer.alloc(padFrames * BYTES_PER_FRAME));
        currentFrame = targetFrame;
      }

      const finalActualStart = currentFrame / SAMPLE_RATE;
      pcmChunks.push(segPcm);
      currentFrame += Math.floor(segPcm.length / BYTES_PER_FRAME);
      const finalActualEnd = currentFrame / SAMPLE_RATE;

      placedSegments.push({
        id: seg.id,
        orig_start: Number(seg.start.toFixed(3)),
        orig_end: Number(seg.end.toFixed(3)),
        actual_start: Number(finalActualStart.toFixed(3)),
        actual_end: Number(finalActualEnd.toFixed(3)),
        raw_dur: Number(rawDur.toFixed(3)),
        placed_dur: Number(placedDur.toFixed(3)),
        speed: Number(factor.toFixed(2)),
        text: seg.text,
        tts_text: seg.tts_text,
        engine_used: meta.engineUsed,
        channelId: meta.channelId,
        channelName: meta.channelName,
        voiceProfile: meta.voiceProfile,
      });
    }

    // Small trailing breath silence (0.2s) for clean audio ending
    pcmChunks.push(Buffer.alloc(Math.round(0.2 * SAMPLE_RATE) * BYTES_PER_FRAME));
    currentFrame += Math.round(0.2 * SAMPLE_RATE);

    job.duration = Number((currentFrame / SAMPLE_RATE).toFixed(3));
    job.placedSegments = placedSegments;

    const georgianWavPath = resolveSafeChildPath(job.dir, 'georgian_only_synced.wav');
    writeStereo44kWav(georgianWavPath, pcmChunks);
    job.outputWavPath = georgianWavPath;

    addJobLog(job, 'MP3 (192 kbps), უდანაკარგო WAV, SRT და JSON ანგარიშის ფორმირება...');
    setJobProgress(job, 82);

    const georgianMp3Path = resolveSafeChildPath(job.dir, 'georgian_only_synced.mp3');
    await encodeWavToMp3(georgianWavPath, georgianMp3Path);
    job.outputMp3Path = georgianMp3Path;

    // Optional background music mixing + loudness mastering
    const hasCustomBg = Boolean(job.customBgPath && fs.existsSync(job.customBgPath));
    const chosenPreset = req.masteringPreset || 'broadcast_14';
    if (hasCustomBg && job.customBgPath) {
      addJobLog(
        job,
        `ფონური მუსიკის შერევა (${job.customBgName || 'ფონური ტრეკი'} · ხმა ${Math.round((Number(req.musicVolume ?? 0.2)) * 100)}%)...`,
      );
      setJobProgress(job, 88);
      const bgWavPath = resolveSafeChildPath(partsDir, 'custom_bg_44k.wav');
      await convertAudioToStereo44kWav(job.customBgPath, bgWavPath);

      const outMixWavPath = resolveSafeChildPath(job.dir, 'dubbed_mix_master.wav');
      const outMixMp3Path = resolveSafeChildPath(job.dir, 'dubbed_mix_master.mp3');
      await mixAndMasterAudioOnly({
        voiceWavPath: georgianWavPath,
        bgWavPath,
        musicVolume: Number(req.musicVolume ?? 0.2),
        targetDuration: job.duration,
        outputWavPath: outMixWavPath,
        outputMp3Path: outMixMp3Path,
        masteringPreset: chosenPreset,
        loopBg: true,
        softFade: true,
        onLog: (m) => addJobLog(job, m),
      });
      job.outputMixWavPath = outMixWavPath;
      job.outputMixMp3Path = outMixMp3Path;
    } else if (chosenPreset !== 'raw_none') {
      // Master pure voice MP3/WAV cleanly when a mastering preset is active
      setJobProgress(job, 90);
      const masteredWav = resolveSafeChildPath(partsDir, 'voice_mastered.wav');
      const masteredMp3 = resolveSafeChildPath(partsDir, 'voice_mastered.mp3');
      await mixAndMasterAudioOnly({
        voiceWavPath: georgianWavPath,
        musicVolume: 0,
        targetDuration: job.duration,
        outputWavPath: masteredWav,
        outputMp3Path: masteredMp3,
        masteringPreset: chosenPreset,
        onLog: (m) => addJobLog(job, m),
      });
      fs.copyFileSync(masteredWav, georgianWavPath);
      fs.copyFileSync(masteredMp3, georgianMp3Path);
    }

    const srtPath = resolveSafeChildPath(job.dir, 'georgian_dub_actual.srt');
    const srtContent = segmentsToSrt(
      placedSegments.map((p) => ({
        id: p.id,
        start: p.actual_start,
        end: p.actual_end,
        text: p.text,
      })),
    );
    fs.writeFileSync(srtPath, srtContent, 'utf8');
    job.outputSrtPath = srtPath;

    const syncJsonPath = resolveSafeChildPath(job.dir, 'georgian_sync_actual.json');
    fs.writeFileSync(
      syncJsonPath,
      JSON.stringify(
        {
          jobId: job.id,
          mode: 'audio_only',
          input_format: req.inputFormat || 'auto',
          timing_mode: timingMode,
          pause_between_ms: Math.round(pauseBetweenSec * 1000),
          mastering_preset: chosenPreset,
          has_bg_music: hasCustomBg,
          audio_duration: job.duration,
          segments: placedSegments,
        },
        null,
        2,
      ),
      'utf8',
    );
    job.outputJsonPath = syncJsonPath;

    job.renderCompletedAt = Date.now();
    setJobProgress(job, 100, 'completed');
    addJobLog(
      job,
      hasCustomBg
        ? `მზადაა! აუდიო ფონური მუსიკით დაგენერირდა (${job.duration.toFixed(2)} წმ · MP3 + WAV + SRT).`
        : `მზადაა! აუდიო წარმატებით დაგენერირდა (${job.duration.toFixed(2)} წმ · MP3 + WAV + SRT).`,
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'აუდიოს გენერაციისას დაფიქსირდა მოულოდნელი შეცდომა.';
    job.error = msg;
    addJobLog(job, `შეცდომა: ${msg}`);
    setJobProgress(job, job.progress, 'error');
  } finally {
    if (partsDirToClean) {
      fs.rmSync(partsDirToClean, { recursive: true, force: true });
    }
  }
}
