import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  DEFAULT_SPEAKER_CHANNELS,
  MAX_SPEAKER_CHANNELS,
  estimateSpokenDuration,
  getVoiceForProfileAndLanguage,
  type DurationFitDirection,
  type DurationFitMeasureMode,
  type ElevenLabsChannelSettings,
  type FittedSegmentResult,
  type MeasuredSegmentDuration,
  type Segment,
  type SpeakerChannel,
  type TargetLanguageCode,
  type TtsEngine,
} from '../src/shared/dubsync.ts';
import {
  rewriteSegmentsForDurationWithGemini,
  type DurationRewriteInputItem,
} from './gemini.ts';
import { probeMedia, trimSilenceToStereo44kWav } from './media.ts';
import { resolveSafeChildPath } from './security.ts';
import { runWithConcurrency, synthesizeWithFallback } from './tts.ts';

export interface DurationFitOrchestratorOptions {
  segments: Segment[];
  targetSegmentIds?: number[];
  measureMode: DurationFitMeasureMode;
  targetLang: TargetLanguageCode;
  minGap?: number;
  maxRatio?: number;
  minRatio?: number;
  speakerChannels?: SpeakerChannel[];
  ttsEngine?: TtsEngine;
  voice?: string;
  rate?: number;
  pitch?: number;
  elevenLabs?: ElevenLabsChannelSettings;
  elevenLabsApiKey?: string;
  /** Optional directory where winning active_tts WAV files are preserved for direct render reuse */
  keepWavDir?: string;
  onLog?: (msg: string) => void;
}

export interface DurationFitOrchestratorOutput {
  results: FittedSegmentResult[];
  updatedSegments: Segment[];
  changedCount: number;
  measuredCount: number;
  /** Map<segmentId, wavPath> populated ONLY when keepWavDir is set and measureMode === 'active_tts' */
  cachedActiveWavs: Map<number, string>;
}

function resolveChannelMap(opts: DurationFitOrchestratorOptions) {
  const defaultChannel: SpeakerChannel = {
    id: 'ch1',
    name: 'Speaker 1',
    color: '#d4a853',
    voiceProfile: 'man',
    ttsEngine: opts.ttsEngine || 'edge',
    voice: opts.voice || getVoiceForProfileAndLanguage('man', opts.targetLang),
    rate: typeof opts.rate === 'number' ? opts.rate : 0,
    pitch: typeof opts.pitch === 'number' ? opts.pitch : 0,
    volume: 1.0,
    muted: false,
    solo: false,
    elevenLabs: opts.elevenLabs,
  };

  const configured =
    Array.isArray(opts.speakerChannels) && opts.speakerChannels.length > 0
      ? opts.speakerChannels.slice(0, MAX_SPEAKER_CHANNELS)
      : [defaultChannel];

  const byId = new Map(configured.map((c) => [c.id, c]));
  const fallback = configured[0] || defaultChannel;
  return (channelId?: string): SpeakerChannel =>
    (channelId ? byId.get(channelId) : undefined) || fallback;
}

function classifyDirection(ratio: number, maxRatio: number, minRatio: number): DurationFitDirection {
  if (ratio > maxRatio) return 'shorten';
  if (ratio < minRatio) return 'expand';
  return 'ok';
}

/**
 * Computes a fitness loss score for a measured duration vs a segment slot.
 * Lower is better; overflow beyond availableSec receives a heavy penalty so
 * natural non-sped-up speech is strongly preferred.
 */
function durationLoss(measuredSec: number, slotSec: number, availableSec: number): number {
  const idealSec = slotSec * 0.94;
  const baseErr = Math.abs(measuredSec - idealSec) / Math.max(0.3, slotSec);
  const overflowPenalty =
    measuredSec > availableSec
      ? ((measuredSec - availableSec) / Math.max(0.3, slotSec)) * 1.8
      : 0;
  return baseErr + overflowPenalty;
}

async function measureSingleTextDuration(params: {
  text: string;
  segId: number;
  tag: string;
  channel: SpeakerChannel;
  measureMode: DurationFitMeasureMode;
  targetLang: TargetLanguageCode;
  workDir: string;
  elevenLabsApiKey?: string;
}): Promise<{ sec: number; wavPath?: string; engineUsed: string }> {
  const { text, segId, tag, channel, measureMode, targetLang, workDir, elevenLabsApiKey } = params;
  const trimmed = text.trim();
  if (!trimmed) {
    return { sec: 0, engineUsed: 'empty' };
  }

  if (measureMode === 'fast_chars') {
    return {
      sec: estimateSpokenDuration(trimmed, targetLang),
      engineUsed: 'fast_chars',
    };
  }

  const useActive = measureMode === 'active_tts';
  const engine: TtsEngine = useActive ? channel.ttsEngine : 'edge';
  const voice = useActive
    ? channel.voice
    : getVoiceForProfileAndLanguage(channel.voiceProfile, targetLang);
  const rate = useActive ? channel.rate : 0;
  const pitch = useActive ? channel.pitch : 0;

  const rawMp3Path = resolveSafeChildPath(workDir, `m_${segId}_${tag}.mp3`);
  const synth = await synthesizeWithFallback({
    text: trimmed,
    outMp3Path: rawMp3Path,
    workDir,
    ttsEngine: engine,
    voice,
    rate,
    pitch,
    targetLang,
    elevenLabsApiKey: useActive ? elevenLabsApiKey : undefined,
    elevenLabsSettings: useActive ? channel.elevenLabs : undefined,
  });

  const wavPath = resolveSafeChildPath(workDir, `m_${segId}_${tag}.wav`);
  // Trim outer silence only (preserve natural internal pauses, matching Pause-First render)
  await trimSilenceToStereo44kWav(rawMp3Path, wavPath, false);
  fs.rmSync(rawMp3Path, { force: true });

  const info = await probeMedia(wavPath);
  const sec = Number(Math.max(0.1, info.duration).toFixed(2));
  return {
    sec,
    wavPath,
    engineUsed: synth.engineUsed,
  };
}

/**
 * Measures spoken duration for requested segments using the chosen strategy:
 * - 'fast_chars' (0 TTS calls, instant)
 * - 'edge_tts' (0 paid credits, real Edge Neural TTS + FFprobe)
 * - 'active_tts' (channel's selected engine, e.g. ElevenLabs / Gemini / Edge / gTTS)
 */
export async function measureSegmentsDuration(
  opts: DurationFitOrchestratorOptions,
): Promise<MeasuredSegmentDuration[]> {
  const minGap = typeof opts.minGap === 'number' ? Math.max(0.02, Math.min(0.45, opts.minGap)) : 0.08;
  const maxRatio = typeof opts.maxRatio === 'number' ? opts.maxRatio : 1.05;
  const minRatio = typeof opts.minRatio === 'number' ? opts.minRatio : 0.75;
  const resolveChannel = resolveChannelMap(opts);
  const explicitIds =
    Array.isArray(opts.targetSegmentIds) && opts.targetSegmentIds.length > 0
      ? new Set(opts.targetSegmentIds)
      : null;

  const targetIndices: number[] = [];
  for (let i = 0; i < opts.segments.length; i++) {
    if (!explicitIds || explicitIds.has(opts.segments[i].id)) {
      targetIndices.push(i);
    }
  }

  const workDir =
    opts.measureMode === 'fast_chars'
      ? ''
      : fs.mkdtempSync(path.join(os.tmpdir(), 'dubsync-measure-'));

  try {
    const concurrency = opts.measureMode === 'active_tts' ? 2 : 4;
    const measurements = await runWithConcurrency(targetIndices, concurrency, async (idx) => {
      const seg = opts.segments[idx];
      const nextStart = idx + 1 < opts.segments.length ? opts.segments[idx + 1].start : undefined;
      const slotSec = Number(Math.max(0.25, seg.end - seg.start).toFixed(2));
      const availableSec = Number(
        (typeof nextStart === 'number' && nextStart > seg.end
          ? Math.max(slotSec, nextStart - seg.start - minGap)
          : slotSec
        ).toFixed(2),
      );
      const ch = resolveChannel(seg.channelId);
      const res = await measureSingleTextDuration({
        text: seg.tts_text || seg.text || '',
        segId: seg.id,
        tag: 'p0',
        channel: ch,
        measureMode: opts.measureMode,
        targetLang: opts.targetLang,
        workDir,
        elevenLabsApiKey: opts.elevenLabsApiKey,
      });
      const ratio = Number((res.sec / slotSec).toFixed(2));
      return {
        id: seg.id,
        slotSec,
        availableSec,
        measuredSec: res.sec,
        ratio,
        direction: classifyDirection(ratio, maxRatio, minRatio),
        engineUsed: res.engineUsed,
      };
    });

    return measurements;
  } finally {
    if (workDir) {
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  }
}

/**
 * Orchestrates AI Isochronous Duration-Fitting across mismatched segments (>105% or <75%):
 * 1. Measures baseline duration (fast_chars / edge_tts / active_tts)
 * 2. Sends mismatched (or explicitly targeted) segments to Gemini with surrounding context
 * 3. In TTS modes, re-measures candidates & runs 1 targeted closed-loop refinement pass if still off
 * 4. Keeps best-of-N candidate closest to target duration (never worsens a segment)
 */
export async function fitSegmentsDuration(
  opts: DurationFitOrchestratorOptions,
): Promise<DurationFitOrchestratorOutput> {
  const minGap = typeof opts.minGap === 'number' ? Math.max(0.02, Math.min(0.45, opts.minGap)) : 0.08;
  const maxRatio = typeof opts.maxRatio === 'number' ? opts.maxRatio : 1.05;
  const minRatio = typeof opts.minRatio === 'number' ? opts.minRatio : 0.75;
  const resolveChannel = resolveChannelMap(opts);
  const explicitIds =
    Array.isArray(opts.targetSegmentIds) && opts.targetSegmentIds.length > 0
      ? new Set(opts.targetSegmentIds)
      : null;

  const tempWorkDir =
    opts.measureMode === 'fast_chars'
      ? ''
      : opts.keepWavDir
        ? opts.keepWavDir
        : fs.mkdtempSync(path.join(os.tmpdir(), 'dubsync-fit-'));

  if (tempWorkDir) {
    fs.mkdirSync(tempWorkDir, { recursive: true });
  }

  const cachedActiveWavs = new Map<number, string>();
  const shouldCleanTemp = Boolean(tempWorkDir && !opts.keepWavDir);
  const isTtsMeasure = opts.measureMode !== 'fast_chars';

  interface SegmentCandidateState {
    idx: number;
    seg: Segment;
    channel: SpeakerChannel;
    slotSec: number;
    availableSec: number;
    baselineSec: number;
    baselineWavPath?: string;
    bestText: string;
    bestTtsText: string;
    bestSec: number;
    bestLoss: number;
    bestWavPath?: string;
    direction: DurationFitDirection;
    passes: number;
  }

  try {
    const targetIndices: number[] = [];
    for (let i = 0; i < opts.segments.length; i++) {
      const seg = opts.segments[i];
      if (explicitIds && !explicitIds.has(seg.id)) continue;
      if (!(seg.tts_text || seg.text || '').trim()) continue;
      targetIndices.push(i);
    }

    if (targetIndices.length === 0) {
      return {
        results: [],
        updatedSegments: opts.segments,
        changedCount: 0,
        measuredCount: 0,
        cachedActiveWavs,
      };
    }

    if (opts.onLog) {
      opts.onLog(
        `AI ხანგრძლივობის ანალიზი: ${targetIndices.length} ფრაზის გაზომვა (${opts.measureMode})...`,
      );
    }

    const concurrency = opts.measureMode === 'active_tts' ? 2 : 4;
    const states = await runWithConcurrency(targetIndices, concurrency, async (idx) => {
      const seg = opts.segments[idx];
      const nextStart = idx + 1 < opts.segments.length ? opts.segments[idx + 1].start : undefined;
      const slotSec = Number(Math.max(0.25, seg.end - seg.start).toFixed(2));
      const availableSec = Number(
        (typeof nextStart === 'number' && nextStart > seg.end
          ? Math.max(slotSec, nextStart - seg.start - minGap)
          : slotSec
        ).toFixed(2),
      );
      const ch = resolveChannel(seg.channelId);
      const res = await measureSingleTextDuration({
        text: seg.tts_text || seg.text || '',
        segId: seg.id,
        tag: `base_${crypto.randomBytes(2).toString('hex')}`,
        channel: ch,
        measureMode: opts.measureMode,
        targetLang: opts.targetLang,
        workDir: tempWorkDir,
        elevenLabsApiKey: opts.elevenLabsApiKey,
      });
      const ratio = res.sec / slotSec;
      const direction = classifyDirection(ratio, maxRatio, minRatio);
      const state: SegmentCandidateState = {
        idx,
        seg,
        channel: ch,
        slotSec,
        availableSec,
        baselineSec: res.sec,
        baselineWavPath: res.wavPath,
        bestText: seg.text,
        bestTtsText: seg.tts_text || seg.text,
        bestSec: res.sec,
        bestLoss: durationLoss(res.sec, slotSec, availableSec),
        bestWavPath: res.wavPath,
        direction,
        passes: 0,
      };
      return state;
    });

    // Pick candidates that need rewriting: mismatched (>105% or <75%), OR explicitly targeted single segment
    const toRewritePass1 = states.filter((st) =>
      explicitIds ? true : st.direction !== 'ok',
    );

    const buildPromptItems = (
      list: SegmentCandidateState[],
      passNumber: number,
    ): DurationRewriteInputItem[] =>
      list.map((st) => {
        const ratio = st.bestSec / st.slotSec;
        const action: 'shorten' | 'expand' | 'fine_tune' =
          ratio > 1.03 ? 'shorten' : ratio < 0.78 ? 'expand' : 'fine_tune';
        return {
          id: st.seg.id,
          speaker: st.seg.speaker,
          original: (st.seg.original || '').trim(),
          currentText: st.bestText,
          currentTtsText: st.bestTtsText,
          slotSec: st.slotSec,
          targetSec: Number((st.slotSec * 0.94).toFixed(2)),
          measuredSec: st.bestSec,
          ratioPct: ratio * 100,
          action,
          prevContext:
            st.idx > 0 ? (opts.segments[st.idx - 1].text || '').slice(0, 90) : undefined,
          nextContext:
            st.idx + 1 < opts.segments.length
              ? (opts.segments[st.idx + 1].text || '').slice(0, 90)
              : undefined,
          passNumber,
        };
      });

    const evaluatePass = async (list: SegmentCandidateState[], passNumber: number) => {
      if (list.length === 0) return;
      if (opts.onLog) {
        opts.onLog(
          `AI იზოქრონული გადაწერა (ეტაპი ${passNumber}): ${list.length} ფრაზა აზრის უცვლელად...`,
        );
      }

      const rewrittenMap = await rewriteSegmentsForDurationWithGemini(
        buildPromptItems(list, passNumber),
        opts.targetLang,
      );

      await runWithConcurrency(list, concurrency, async (st) => {
        const cand = rewrittenMap.get(st.seg.id);
        if (!cand) return;
        if (cand.text === st.bestText && cand.tts_text === st.bestTtsText) return;

        st.passes = passNumber;
        const measured = await measureSingleTextDuration({
          text: cand.tts_text || cand.text,
          segId: st.seg.id,
          tag: `p${passNumber}_${crypto.randomBytes(2).toString('hex')}`,
          channel: st.channel,
          measureMode: opts.measureMode,
          targetLang: opts.targetLang,
          workDir: tempWorkDir,
          elevenLabsApiKey: opts.elevenLabsApiKey,
        });

        const candLoss = durationLoss(measured.sec, st.slotSec, st.availableSec);
        if (candLoss < st.bestLoss - 0.01 || (!isTtsMeasure && candLoss <= st.bestLoss + 0.02)) {
          // Delete previous non-winning wav if we created one
          if (st.bestWavPath && st.bestWavPath !== measured.wavPath) {
            fs.rmSync(st.bestWavPath, { force: true });
          }
          st.bestText = cand.text;
          st.bestTtsText = cand.tts_text;
          st.bestSec = measured.sec;
          st.bestLoss = candLoss;
          st.bestWavPath = measured.wavPath;
        } else if (measured.wavPath && measured.wavPath !== st.bestWavPath) {
          fs.rmSync(measured.wavPath, { force: true });
        }
      });
    };

    // Pass 1
    await evaluatePass(toRewritePass1, 1);

    // Pass 2 closed-loop refinement ONLY in TTS measurement modes (never wastes extra credits if already inside [0.78, 1.03])
    if (isTtsMeasure && toRewritePass1.length > 0) {
      const needsPass2 = toRewritePass1.filter((st) => {
        const ratio = st.bestSec / st.slotSec;
        return ratio > 1.03 || ratio < 0.78;
      });
      if (needsPass2.length > 0) {
        await evaluatePass(needsPass2, 2);
      }
    }

    const stateById = new Map<number, SegmentCandidateState>(states.map((s) => [s.seg.id, s]));
    const results: FittedSegmentResult[] = [];
    let changedCount = 0;

    const updatedSegments = opts.segments.map((seg) => {
      const st = stateById.get(seg.id);
      if (!st) return seg;

      const changed = st.bestText !== seg.text || st.bestTtsText !== seg.tts_text;
      if (changed) changedCount++;

      // If render asked to keep active_tts WAVs, register the winning WAV for zero-double-spend reuse!
      if (opts.keepWavDir && opts.measureMode === 'active_tts' && st.bestWavPath && fs.existsSync(st.bestWavPath)) {
        cachedActiveWavs.set(seg.id, st.bestWavPath);
      }

      results.push({
        id: seg.id,
        changed,
        prevText: seg.text,
        prevTtsText: seg.tts_text,
        text: st.bestText,
        tts_text: st.bestTtsText,
        slotSec: st.slotSec,
        beforeSec: st.baselineSec,
        afterSec: st.bestSec,
        direction: st.direction,
        passes: st.passes,
      });

      if (opts.onLog && changed) {
        opts.onLog(
          `AI მორგება #${seg.id}: ${st.baselineSec.toFixed(2)}წმ → ${st.bestSec.toFixed(2)}წმ (სლოტი ${st.slotSec.toFixed(2)}წმ)`,
        );
      }

      return {
        ...seg,
        text: st.bestText,
        tts_text: st.bestTtsText,
      };
    });

    return {
      results,
      updatedSegments,
      changedCount,
      measuredCount: states.length,
      cachedActiveWavs,
    };
  } finally {
    if (shouldCleanTemp && tempWorkDir) {
      fs.rmSync(tempWorkDir, { recursive: true, force: true });
    }
  }
}

export function getDefaultChannelsFallback(targetLang: TargetLanguageCode): SpeakerChannel[] {
  return DEFAULT_SPEAKER_CHANNELS.slice(0, 2).map((ch) => ({
    ...ch,
    voice: getVoiceForProfileAndLanguage(ch.voiceProfile, targetLang),
  }));
}
