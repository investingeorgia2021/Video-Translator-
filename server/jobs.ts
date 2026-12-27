import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  JobStatus,
  JobStatusResponse,
  MasteringPresetId,
  PlacedSegment,
  Segment,
  SegmentRecordingMeta,
  TargetLanguageCode,
} from '../src/shared/dubsync.ts';
import { isSafeJobId, resolveSafeChildPath } from './security.ts';
import {
  cleanupExpiredChunkedUploads,
  ensureChunkedUploadsDirs,
  setChunkedUploadsRoot,
} from './chunkedUploads.ts';

export const JOBS_ROOT = '/tmp/dubsync_jobs';
export const MAX_ACTIVE_JOBS = 6;
const MAX_JOBS_IN_MEMORY = 40;
const MAX_JOB_AGE_MS = 2 * 60 * 60 * 1000; // 2 hours
const CLEANUP_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes

export interface Job {
  id: string;
  dir: string;
  createdAt: number;
  updatedAt: number;
  status: JobStatus;
  progress: number;
  logs: string[];
  error?: string;
  duration: number;
  audioChannels: number;
  sourceName?: string;
  isAudioOnly?: boolean;
  targetLang: TargetLanguageCode;
  sourcePath?: string;
  originalAudioPath?: string;
  customBgPath?: string;
  customBgName?: string;
  personalVoicePath?: string;
  personalVoiceName?: string;
  personalVoiceDuration?: number;
  segmentAudioPaths: Record<number, { path: string; name: string; durationSec: number; uploadedAtMs: number }>;
  segments: Segment[];
  placedSegments: PlacedSegment[];
  outputMp4Path?: string;
  outputMp3Path?: string;
  outputWavPath?: string;
  outputMixMp3Path?: string;
  outputMixWavPath?: string;
  outputBgMp3Path?: string;
  outputSrtPath?: string;
  outputVttPath?: string;
  outputAssPath?: string;
  outputJsonPath?: string;
  watermarkPath?: string;
  watermarkName?: string;
  introVideoPath?: string;
  introVideoName?: string;
  outroVideoPath?: string;
  outroVideoName?: string;
  videoTranscoded?: boolean;
  sourceVideoCodec?: string;
  sourcePixFmt?: string;
  masteringPreset?: MasteringPresetId;
  ttsCacheHits?: number;
  ttsCacheTotal?: number;
  renderCompletedAt?: number;
}

const jobs = new Map<string, Job>();

export function ensureJobsRoot(): void {
  fs.mkdirSync(JOBS_ROOT, { recursive: true });
  fs.mkdirSync(path.join(JOBS_ROOT, 'uploads'), { recursive: true });
  ensureChunkedUploadsDirs();
}

export function countActiveJobs(): number {
  let active = 0;
  for (const job of jobs.values()) {
    if (job.status === 'queued' || job.status === 'processing' || job.status === 'rendering') {
      active++;
    }
  }
  return active;
}

function evictOldestFinishedJobsIfNeeded(): void {
  if (jobs.size < MAX_JOBS_IN_MEMORY) return;
  const finished = Array.from(jobs.values())
    .filter((j) => j.status === 'completed' || j.status === 'error' || j.status === 'ready_for_render')
    .sort((a, b) => a.updatedAt - b.updatedAt);

  for (const old of finished) {
    if (jobs.size < MAX_JOBS_IN_MEMORY) break;
    jobs.delete(old.id);
    try {
      fs.rmSync(old.dir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  }
}

export function createJob(sourceName?: string, targetLang: TargetLanguageCode = 'ka'): Job {
  ensureJobsRoot();
  evictOldestFinishedJobsIfNeeded();
  const id = crypto.randomUUID();
  const dir = resolveSafeChildPath(JOBS_ROOT, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(dir, 'parts'), { recursive: true });

  const now = Date.now();
  const job: Job = {
    id,
    dir,
    createdAt: now,
    updatedAt: now,
    status: 'queued',
    progress: 0,
    logs: [],
    duration: 0,
    audioChannels: 2,
    sourceName,
    targetLang,
    segmentAudioPaths: {},
    segments: [],
    placedSegments: [],
  };

  jobs.set(id, job);
  return job;
}

export function getJob(jobId: string): Job | undefined {
  if (!isSafeJobId(jobId)) return undefined;
  return jobs.get(jobId);
}

export function addJobLog(job: Job, message: string): void {
  const now = new Date();
  const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
  job.logs.push(`[${ts}] ${message}`);
  if (job.logs.length > 400) {
    job.logs.splice(0, job.logs.length - 400);
  }
  job.updatedAt = Date.now();
}

export function setJobProgress(job: Job, progress: number, status?: JobStatus): void {
  job.progress = Math.max(0, Math.min(100, Math.round(progress)));
  if (status) job.status = status;
  job.updatedAt = Date.now();
}

export function serializeJobStatus(job: Job): JobStatusResponse {
  const segmentRecordings: Record<number, SegmentRecordingMeta> = {};
  for (const [segIdStr, meta] of Object.entries(job.segmentAudioPaths || {})) {
    const segId = Number(segIdStr);
    if (Number.isInteger(segId) && segId > 0 && meta?.path && fs.existsSync(meta.path)) {
      segmentRecordings[segId] = {
        durationSec: meta.durationSec,
        name: meta.name,
        uploadedAtMs: meta.uploadedAtMs,
      };
    }
  }

  return {
    jobId: job.id,
    status: job.status,
    progress: job.progress,
    logs: job.logs,
    error: job.error,
    duration: job.duration,
    audioChannels: job.audioChannels,
    sourceName: job.sourceName,
    isAudioOnly: Boolean(job.isAudioOnly),
    targetLang: job.targetLang,
    segments: job.segments,
    placedSegments: job.placedSegments,
    hasCustomBg: Boolean(job.customBgPath && fs.existsSync(job.customBgPath)),
    customBgName: job.customBgName,
    hasPersonalVoice: Boolean(job.personalVoicePath && fs.existsSync(job.personalVoicePath)),
    personalVoiceName: job.personalVoiceName,
    personalVoiceDuration: job.personalVoiceDuration,
    segmentRecordings,
    hasSource: Boolean(job.sourcePath && fs.existsSync(job.sourcePath)),
    hasMp4: Boolean(job.outputMp4Path && fs.existsSync(job.outputMp4Path)),
    hasMp3: Boolean(job.outputMp3Path && fs.existsSync(job.outputMp3Path)),
    hasWav: Boolean(job.outputWavPath && fs.existsSync(job.outputWavPath)),
    hasMixMp3: Boolean(job.outputMixMp3Path && fs.existsSync(job.outputMixMp3Path)),
    hasMixWav: Boolean(job.outputMixWavPath && fs.existsSync(job.outputMixWavPath)),
    hasOriginalAudio: Boolean(job.originalAudioPath && fs.existsSync(job.originalAudioPath)),
    hasBgMp3: Boolean(job.outputBgMp3Path && fs.existsSync(job.outputBgMp3Path)),
    hasSrt: Boolean(job.outputSrtPath && fs.existsSync(job.outputSrtPath)),
    hasVtt: Boolean(job.outputVttPath && fs.existsSync(job.outputVttPath)),
    hasAss: Boolean(job.outputAssPath && fs.existsSync(job.outputAssPath)),
    hasJson: Boolean(job.outputJsonPath && fs.existsSync(job.outputJsonPath)),
    hasWatermark: Boolean(job.watermarkPath && fs.existsSync(job.watermarkPath)),
    watermarkName: job.watermarkName,
    hasIntroVideo: Boolean(job.introVideoPath && fs.existsSync(job.introVideoPath)),
    introVideoName: job.introVideoName,
    hasOutroVideo: Boolean(job.outroVideoPath && fs.existsSync(job.outroVideoPath)),
    outroVideoName: job.outroVideoName,
    videoTranscoded: job.videoTranscoded,
    sourceVideoCodec: job.sourceVideoCodec,
    sourcePixFmt: job.sourcePixFmt,
    masteringPreset: job.masteringPreset,
    ttsCacheHits: job.ttsCacheHits,
    ttsCacheTotal: job.ttsCacheTotal,
    renderCompletedAt: job.renderCompletedAt,
  };
}

export function cleanupExpiredJobs(): void {
  ensureJobsRoot();
  const cutoff = Date.now() - MAX_JOB_AGE_MS;

  for (const [id, job] of jobs.entries()) {
    if (job.updatedAt < cutoff) {
      jobs.delete(id);
      try {
        fs.rmSync(job.dir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup errors for transient files
      }
    }
  }

  try {
    const entries = fs.readdirSync(JOBS_ROOT, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === 'uploads' || entry.name === 'chunked') continue;
      const fullPath = resolveSafeChildPath(JOBS_ROOT, entry.name);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.mtimeMs < cutoff && !jobs.has(entry.name)) {
          fs.rmSync(fullPath, { recursive: true, force: true });
        }
      } catch {
        // Ignore
      }
    }

    cleanupExpiredChunkedUploads(cutoff);

    // Clean orphaned upload temp files older than 2 hours
    const uploadsDir = path.join(JOBS_ROOT, 'uploads');
    if (fs.existsSync(uploadsDir)) {
      for (const fname of fs.readdirSync(uploadsDir)) {
        const fpath = resolveSafeChildPath(uploadsDir, fname);
        try {
          if (fs.statSync(fpath).mtimeMs < cutoff) {
            fs.rmSync(fpath, { force: true });
          }
        } catch {
          // Ignore
        }
      }
    }
  } catch {
    // Ignore directory scan errors
  }
}

export function startJobCleanupScheduler(): void {
  setChunkedUploadsRoot(JOBS_ROOT);
  ensureJobsRoot();
  cleanupExpiredJobs();
  const timer = setInterval(cleanupExpiredJobs, CLEANUP_INTERVAL_MS);
  timer.unref();
}
