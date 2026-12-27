import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { promisify } from 'util';
import ffmpegStatic from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';
import youtubedl from 'yt-dlp-exec';
import {
  buildSafeAcousticEqFilter,
  buildSafeEmotionAudioFilter,
  getTargetLanguageSpec,
  getVoiceProfileSpec,
  isXttsLanguageSupported,
  sanitizeCustomVoiceProfile,
  segmentsToAss,
  type MasteringPresetId,
  type SegmentEmotion,
  type ShortsStyleId,
  type StudioMusicTrackId,
  type SubtitleStyleOptions,
  type TargetLanguageCode,
  type VoiceAcousticProfile,
  type VoiceProfileId,
  type VoiceSampleQualityReport,
  type WatermarkPosition,
} from '../src/shared/dubsync.ts';
import { resolveSafeChildPath, validateExternalUrl } from './security.ts';

const execFileAsync = promisify(execFile);

export function getFfmpegPath(): string {
  if (typeof ffmpegStatic === 'string' && fs.existsSync(ffmpegStatic)) {
    return ffmpegStatic;
  }
  return 'ffmpeg';
}

export function getFfprobePath(): string {
  if (ffprobeStatic?.path && fs.existsSync(ffprobeStatic.path)) {
    return ffprobeStatic.path;
  }
  return 'ffprobe';
}

export async function checkBinaries(): Promise<{
  ffmpeg: boolean;
  ffprobe: boolean;
  ytDlp: boolean;
}> {
  const ffmpegOk = typeof ffmpegStatic === 'string' && fs.existsSync(ffmpegStatic);
  const ffprobeOk = Boolean(ffprobeStatic?.path && fs.existsSync(ffprobeStatic.path));

  let ytDlpOk = false;
  try {
    await youtubedl('', { version: true });
    ytDlpOk = true;
  } catch {
    // Check if binary exists inside yt-dlp-exec
    const candidate = path.resolve(process.cwd(), 'node_modules/yt-dlp-exec/bin/yt-dlp');
    ytDlpOk = fs.existsSync(candidate) || fs.existsSync(`${candidate}.exe`);
  }

  return { ffmpeg: ffmpegOk, ffprobe: ffprobeOk, ytDlp: ytDlpOk };
}

export async function runFfmpeg(args: string[]): Promise<string> {
  const bin = getFfmpegPath();
  try {
    const { stderr } = await execFileAsync(bin, ['-hide_banner', '-loglevel', 'error', ...args], {
      maxBuffer: 25 * 1024 * 1024,
      windowsHide: true,
    });
    return stderr;
  } catch (err: unknown) {
    const e = err as { stderr?: string; message?: string };
    const detail = (e.stderr || e.message || 'FFmpeg შეცდომა').trim().slice(0, 400);
    throw new Error(`FFmpeg დამუშავების შეცდომა: ${detail}`);
  }
}

export interface MediaProbeInfo {
  duration: number;
  audioChannels: number;
  hasAudio: boolean;
  hasVideo: boolean;
  width: number;
  height: number;
  videoCodec: string;
  videoPixFmt: string;
  videoCodecTag?: string;
}

export async function probeMedia(filePath: string): Promise<MediaProbeInfo> {
  const bin = getFfprobePath();
  const { stdout } = await execFileAsync(
    bin,
    ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
    { maxBuffer: 10 * 1024 * 1024, windowsHide: true },
  );

  const parsed = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      codec_tag_string?: string;
      pix_fmt?: string;
      channels?: number;
      width?: number;
      height?: number;
      duration?: string;
      disposition?: { attached_pic?: number };
    }>;
  };

  const streams = parsed.streams || [];
  const videoStream = streams.find(
    (s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1,
  );
  const audioStream = streams.find((s) => s.codec_type === 'audio');

  const duration = Number(
    parsed.format?.duration || videoStream?.duration || audioStream?.duration || 0,
  );

  return {
    duration: Number.isFinite(duration) ? Number(duration.toFixed(3)) : 0,
    audioChannels: audioStream?.channels || 0,
    hasAudio: Boolean(audioStream),
    hasVideo: Boolean(videoStream),
    width: videoStream?.width || 0,
    height: videoStream?.height || 0,
    videoCodec: String(videoStream?.codec_name || '').toLowerCase(),
    videoPixFmt: String(videoStream?.pix_fmt || '').toLowerCase(),
    videoCodecTag: String(videoStream?.codec_tag_string || '').toLowerCase(),
  };
}

export function isDirectMediaUrl(url: URL): boolean {
  const lower = url.pathname.toLowerCase();
  return /\.(mp4|mov|webm|mkv|m4v)(\?|$)/.test(lower);
}

const MAX_DOWNLOAD_BYTES = 500 * 1024 * 1024; // 500 MB
const MAX_STEM_BYTES = 150 * 1024 * 1024; // 150 MB

async function safeDownloadExternalStream(
  rawUrl: string,
  destPath: string,
  maxBytes: number,
  onLog?: (msg: string) => void,
  label = 'ვიდეო',
): Promise<{ bytes: number; hostname: string }> {
  let currentUrl = await validateExternalUrl(rawUrl);
  let response: Response | null = null;

  // Manually follow up to 5 redirects while validating every redirect target URL
  for (let hop = 0; hop < 5; hop++) {
    const res = await fetch(currentUrl.toString(), {
      redirect: 'manual',
      signal: AbortSignal.timeout(45_000),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error('გადამისამართების ბმული ცარიელია.');
      const nextUrl = new URL(loc, currentUrl).toString();
      currentUrl = await validateExternalUrl(nextUrl);
      continue;
    }

    response = res;
    break;
  }

  if (!response || !response.ok || !response.body) {
    throw new Error(
      `${label} ფაილის ჩამოტვირთვა ვერ მოხერხდა (HTTP ${response?.status ?? 'შეცდომა'}).`,
    );
  }

  const contentLength = Number(response.headers.get('content-length') || 0);
  if (contentLength > maxBytes) {
    throw new Error(
      `${label} ფაილი აღემატება დასაშვებ ${Math.round(maxBytes / (1024 * 1024))} მბ ლიმიტს.`,
    );
  }

  onLog?.(`მიმდინარეობს ${label} ფაილის ჩამოტვირთვა (${currentUrl.hostname})...`);

  let downloadedBytes = 0;
  const reader = Readable.fromWeb(response.body as unknown as import('stream/web').ReadableStream);
  reader.on('data', (chunk: Buffer) => {
    downloadedBytes += chunk.length;
    if (downloadedBytes > maxBytes) {
      reader.destroy(
        new Error(
          `${label} ფაილი აღემატება დასაშვებ ${Math.round(maxBytes / (1024 * 1024))} მბ ლიმიტს.`,
        ),
      );
    }
  });

  await pipeline(reader, fs.createWriteStream(destPath));
  return { bytes: downloadedBytes, hostname: currentUrl.hostname };
}

export async function downloadDirectVideo(
  rawUrl: string,
  destPath: string,
  onLog: (msg: string) => void,
): Promise<void> {
  const { bytes } = await safeDownloadExternalStream(
    rawUrl,
    destPath,
    MAX_DOWNLOAD_BYTES,
    onLog,
    'ვიდეო',
  );
  onLog(`ვიდეო ჩამოტვირთულია (${(bytes / (1024 * 1024)).toFixed(1)} მბ).`);
}

export async function downloadWithYtDlp(
  rawUrl: string,
  jobDir: string,
  cookiesPath: string | undefined,
  onLog: (msg: string) => void,
): Promise<string> {
  const safeUrl = await validateExternalUrl(rawUrl);
  const outputTemplate = resolveSafeChildPath(jobDir, 'source_video.%(ext)s');
  const ffmpegLocation = path.dirname(getFfmpegPath());

  onLog(`yt-dlp იწყებს ვიდეოს ჩამოტვირთვას (${safeUrl.hostname})...`);

  const flags: Record<string, string | number | boolean> = {
    output: outputTemplate,
    format: 'bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b',
    mergeOutputFormat: 'mp4',
    noPlaylist: true,
    ffmpegLocation,
    jsRuntimes: `node:${process.execPath}`,
  };

  if (cookiesPath && fs.existsSync(cookiesPath)) {
    flags.cookies = cookiesPath;
    onLog('გამოყენებულია მომხმარებლის cookies.txt ავტორიზაცია.');
  }

  try {
    await youtubedl(safeUrl.toString(), flags);
  } catch (err: unknown) {
    const e = err as { stderr?: string; message?: string };
    const fullStderr = (e.stderr || e.message || 'უცნობი შეცდომა').trim();
    if (fullStderr) {
      onLog(`yt-dlp დეტალური შეცდომა:\n${fullStderr}`);
    }
    const rawMsg = fullStderr.toLowerCase();
    if (
      rawMsg.includes('sign in') ||
      rawMsg.includes('cookies') ||
      rawMsg.includes('403') ||
      rawMsg.includes('login') ||
      rawMsg.includes('bot') ||
      rawMsg.includes('confirm your age') ||
      rawMsg.includes('blocked')
    ) {
      throw new Error(
        `სოციალურმა პლატფორმამ დაბლოკა ღრუბლოვანი სერვერის IP ან მოითხოვა ავტორიზაცია. გამოსავალი: ატვირთეთ ვიდეო ლოკალური ფაილით ან მიამაგრეთ ბრაუზერის cookies.txt ფაილი. (${fullStderr})`,
      );
    }
    throw new Error(
      `ვიდეოს ჩამოტვირთვა ბმულიდან ვერ მოხერხდა. სცადეთ ლოკალური ფაილის ატვირთვა.\n${fullStderr}`,
    );
  } finally {
    if (cookiesPath) {
      fs.rmSync(cookiesPath, { force: true });
    }
  }

  const files = fs.readdirSync(jobDir).filter((f) => f.startsWith('source_video.'));
  const mp4 = files.find((f) => f.endsWith('.mp4')) || files[0];
  if (!mp4) {
    throw new Error('ჩამოტვირთული ვიდეო ფაილი ვერ მოიძებნა.');
  }
  const finalPath = resolveSafeChildPath(jobDir, mp4);
  onLog(`ვიდეო წარმატებით ჩამოიტვირთა (${mp4}).`);
  return finalPath;
}

export interface InspectedChannelResult {
  channelTitle: string;
  channelUrl: string;
  platform: 'youtube' | 'tiktok' | 'instagram' | 'other';
  videos: Array<{
    id: string;
    title: string;
    url: string;
    duration: number;
    thumbnail?: string;
    uploader?: string;
  }>;
}

function detectPlatformFromHost(hostname: string): 'youtube' | 'tiktok' | 'instagram' | 'other' {
  const h = hostname.toLowerCase();
  if (h.includes('youtube.com') || h.includes('youtu.be')) return 'youtube';
  if (h.includes('tiktok.com')) return 'tiktok';
  if (h.includes('instagram.com')) return 'instagram';
  return 'other';
}

export async function inspectChannelWithYtDlp(
  rawUrl: string,
  maxItems = 20,
): Promise<InspectedChannelResult> {
  const safeUrl = await validateExternalUrl(rawUrl);
  const clampedLimit = Math.max(1, Math.min(25, Math.floor(maxItems)));
  const platform = detectPlatformFromHost(safeUrl.hostname);

  const flags: Record<string, string | number | boolean> = {
    dumpSingleJson: true,
    flatPlaylist: true,
    playlistEnd: clampedLimit,
    noWarnings: true,
    jsRuntimes: `node:${process.execPath}`,
  };

  let rawResult: unknown;
  try {
    rawResult = await youtubedl(safeUrl.toString(), flags);
  } catch (err: unknown) {
    const e = err as { stderr?: string; message?: string };
    const detail = (e.stderr || e.message || 'უცნობი შეცდომა').trim().slice(0, 320);
    throw new Error(`არხის ან ფლეილისტის სკანირება ვერ მოხერხდა: ${detail}`);
  }

  const parsed =
    typeof rawResult === 'string'
      ? (JSON.parse(rawResult) as Record<string, unknown>)
      : (rawResult as Record<string, unknown>);

  const channelTitle =
    String(parsed?.title || parsed?.channel || parsed?.uploader || safeUrl.hostname).trim() ||
    safeUrl.hostname;

  const rawEntries = Array.isArray(parsed?.entries)
    ? (parsed.entries as Array<Record<string, unknown>>)
    : parsed?.id
      ? [parsed]
      : [];

  const videos: InspectedChannelResult['videos'] = [];
  for (let i = 0; i < rawEntries.length && videos.length < clampedLimit; i++) {
    const entry = rawEntries[i];
    if (!entry || typeof entry !== 'object') continue;
    const id = String(entry.id || `vid_${i + 1}`);
    const title = String(entry.title || `ვიდეო #${i + 1}`).trim();
    if (title === '[Deleted video]' || title === '[Private video]') continue;

    let videoUrl = String(entry.webpage_url || entry.url || '').trim();
    if (videoUrl && !/^https?:\/\//i.test(videoUrl)) {
      if (platform === 'youtube') {
        videoUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
      } else {
        continue;
      }
    }
    if (!videoUrl && platform === 'youtube' && id) {
      videoUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
    }
    if (!videoUrl) continue;

    const thumbArr = Array.isArray(entry.thumbnails)
      ? (entry.thumbnails as Array<{ url?: string }>)
      : [];
    const thumbnail =
      typeof entry.thumbnail === 'string'
        ? entry.thumbnail
        : thumbArr.length > 0
          ? thumbArr[thumbArr.length - 1]?.url
          : undefined;

    videos.push({
      id,
      title: title.slice(0, 140),
      url: videoUrl,
      duration: Math.max(0, Number(entry.duration) || 0),
      thumbnail,
      uploader: String(entry.uploader || entry.channel || channelTitle).slice(0, 80),
    });
  }

  return {
    channelTitle: channelTitle.slice(0, 140),
    channelUrl: safeUrl.toString(),
    platform,
    videos,
  };
}

export async function extractOriginalAudio(videoPath: string, outMp3Path: string): Promise<void> {
  await runFfmpeg([
    '-y',
    '-i',
    videoPath,
    '-vn',
    '-ar',
    '44100',
    '-ac',
    '2',
    '-b:a',
    '192k',
    outMp3Path,
  ]);
}

export async function trimSilenceToStereo44kWav(
  inputAudioPath: string,
  outWavPath: string,
  compressInternalPauses = true,
): Promise<void> {
  // Pause-First mode (compressInternalPauses=false): strip ONLY leading/trailing dead silence so
  // natural breaths & dramatic pauses inside ElevenLabs/neural speech stay intact when the phrase fits.
  // Overflow mode (compressInternalPauses=true): also compress overly long internal pauses (>0.22s -> ~0.12s).
  const silenceFilter = compressInternalPauses
    ? 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02:stop_periods=-1:stop_duration=0.22:stop_threshold=-45dB:stop_silence=0.12,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03,areverse'
    : 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03,areverse';

  await runFfmpeg([
    '-y',
    '-i',
    inputAudioPath,
    '-af',
    silenceFilter,
    '-ar',
    '44100',
    '-ac',
    '2',
    '-c:a',
    'pcm_s16le',
    outWavPath,
  ]);

  // Safety fallback if aggressive silence removal emptied a very quiet/short clip
  const pcmCheck = extractWavPcm(outWavPath);
  if (pcmCheck.pcm.length < 44100 * 4 * 0.08) {
    await runFfmpeg([
      '-y',
      '-i',
      inputAudioPath,
      '-ar',
      '44100',
      '-ac',
      '2',
      '-c:a',
      'pcm_s16le',
      outWavPath,
    ]);
  }
}

export function buildAtempoChain(factor: number): string {
  const parts: string[] = [];
  let rem = factor;
  while (rem > 2.0) {
    parts.push('atempo=2.0');
    rem /= 2.0;
  }
  while (rem < 0.5) {
    parts.push('atempo=0.5');
    rem /= 0.5;
  }
  parts.push(`atempo=${rem.toFixed(4)}`);
  return parts.join(',');
}

export function buildCharacterVoiceFilterChain(
  voiceProfile?: VoiceProfileId,
  slotAtempoFactor = 1.0,
  volumeGain = 1.0,
  customVoiceProfile?: VoiceAcousticProfile,
): string[] {
  const filters: string[] = [];
  const safeCustom = customVoiceProfile ? sanitizeCustomVoiceProfile(customVoiceProfile) : undefined;
  const spec = !safeCustom && voiceProfile ? getVoiceProfileSpec(voiceProfile) : null;
  const formantShift = safeCustom ? safeCustom.formantShift : spec ? spec.formantShift : 1.0;

  // Apply studio formant & pitch-timbre shaping via sample-rate shift + compensating atempo
  let totalAtempo = slotAtempoFactor;
  if (Math.abs(formantShift - 1.0) > 0.01) {
    const shiftedRate = Math.round(44100 * formantShift);
    filters.push(`asetrate=${shiftedRate}`, 'aresample=44100');
    totalAtempo = slotAtempoFactor / formantShift;
  }

  if (Math.abs(totalAtempo - 1.0) > 0.015) {
    filters.push(buildAtempoChain(totalAtempo));
  }

  const eqChain = safeCustom ? safeCustom.eqFilter : spec?.eqFilter;
  if (eqChain) {
    filters.push(eqChain);
  }

  const safeGain = Math.max(0.25, Math.min(1.5, Number(volumeGain) || 1.0));
  if (Math.abs(safeGain - 1.0) > 0.01) {
    filters.push(`volume=${safeGain.toFixed(3)}`);
  }

  if (filters.length > 0) {
    filters.push('alimiter=limit=0.95');
  }

  return filters;
}

export async function applyAtempoToWav(
  inWavPath: string,
  outWavPath: string,
  factor: number,
  volumeGain = 1.0,
  voiceProfile?: VoiceProfileId,
  customVoiceProfile?: VoiceAcousticProfile,
): Promise<void> {
  const filters = buildCharacterVoiceFilterChain(voiceProfile, factor, volumeGain, customVoiceProfile);
  if (filters.length === 0) {
    fs.copyFileSync(inWavPath, outWavPath);
    return;
  }
  await runFfmpeg([
    '-y',
    '-i',
    inWavPath,
    '-af',
    filters.join(','),
    '-ar',
    '44100',
    '-ac',
    '2',
    '-c:a',
    'pcm_s16le',
    outWavPath,
  ]);
}

/**
 * Applies character voice formant & EQ DSP directly to a preview MP3 so audition matches final render 1:1.
 */
export async function applyVoiceProfileToMp3(
  inMp3Path: string,
  outMp3Path: string,
  voiceProfile?: VoiceProfileId,
  customVoiceProfile?: VoiceAcousticProfile,
): Promise<void> {
  if (!voiceProfile && !customVoiceProfile) {
    fs.copyFileSync(inMp3Path, outMp3Path);
    return;
  }
  const filters = buildCharacterVoiceFilterChain(voiceProfile, 1.0, 1.0, customVoiceProfile);
  if (filters.length === 0) {
    fs.copyFileSync(inMp3Path, outMp3Path);
    return;
  }
  await runFfmpeg([
    '-y',
    '-i',
    inMp3Path,
    '-af',
    filters.join(','),
    '-ar',
    '44100',
    '-ac',
    '2',
    '-b:a',
    '192k',
    outMp3Path,
  ]);
}

/**
 * Properly parses a RIFF/WAVE file by locating the "data" chunk to extract pure PCM bytes.
 */
export function extractWavPcm(wavPath: string): { pcm: Buffer; durationSec: number } {
  const buf = fs.readFileSync(wavPath);
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF') {
    return { pcm: Buffer.alloc(0), durationSec: 0 };
  }

  let offset = 12; // Skip RIFF + size + WAVE
  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString('ascii', offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const dataStart = offset + 8;

    if (chunkId === 'data') {
      const dataEnd = Math.min(buf.length, dataStart + chunkSize);
      const pcm = buf.subarray(dataStart, dataEnd);
      // Align to 4-byte stereo 16-bit frame boundary
      const alignedLen = pcm.length - (pcm.length % 4);
      const aligned = pcm.subarray(0, alignedLen);
      return {
        pcm: aligned,
        durationSec: aligned.length / (44100 * 4),
      };
    }

    // Chunks are word-aligned (padded to even byte count)
    offset = dataStart + chunkSize + (chunkSize % 2);
  }

  return { pcm: Buffer.alloc(0), durationSec: 0 };
}

/**
 * Writes a valid 44-byte RIFF WAV header + concatenated stereo 44.1kHz s16le PCM data.
 */
export function writeStereo44kWav(outPath: string, pcmChunks: Buffer[]): void {
  const totalDataBytes = pcmChunks.reduce((sum, b) => sum + b.length, 0);
  const header = Buffer.alloc(44);
  const sampleRate = 44100;
  const numChannels = 2;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;

  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + totalDataBytes, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // PCM fmt chunk size
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(totalDataBytes, 40);

  const fd = fs.openSync(outPath, 'w');
  try {
    fs.writeSync(fd, header);
    for (const chunk of pcmChunks) {
      if (chunk.length > 0) {
        fs.writeSync(fd, chunk);
      }
    }
  } finally {
    fs.closeSync(fd);
  }
}

export async function encodeWavToMp3(inWavPath: string, outMp3Path: string): Promise<void> {
  await runFfmpeg([
    '-y',
    '-i',
    inWavPath,
    '-ar',
    '44100',
    '-ac',
    '2',
    '-b:a',
    '192k',
    outMp3Path,
  ]);
}

export async function convertAudioToStereo44kWav(
  inputAudioPath: string,
  outWavPath: string,
): Promise<void> {
  await runFfmpeg([
    '-y',
    '-i',
    inputAudioPath,
    '-vn',
    '-ar',
    '44100',
    '-ac',
    '2',
    '-c:a',
    'pcm_s16le',
    outWavPath,
  ]);
}

export interface PersonalVoiceProcessOptions {
  denoise?: boolean;
  normalize?: boolean;
  volumeGain?: number;
  startOffsetSec?: number;
  targetDurationSec?: number;
  trimOuterSilence?: boolean;
}

/**
 * Processes a user's personal microphone recording or uploaded voiceover file into
 * studio-grade 44.1kHz stereo PCM WAV with optional noise reduction (highpass + afftdn),
 * broadcast loudness normalization (acompressor + loudnorm), volume gain, start offset,
 * outer silence trimming, and exact duration locking.
 */
export async function processPersonalVoiceToStereo44kWav(
  inputAudioPath: string,
  outWavPath: string,
  opts: PersonalVoiceProcessOptions = {},
): Promise<void> {
  const filters: string[] = [];

  if (opts.trimOuterSilence) {
    filters.push(
      'silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.03',
      'areverse',
      'silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.04',
      'areverse',
    );
  }

  if (opts.denoise) {
    filters.push('highpass=f=85', 'afftdn=nf=-25');
  }

  if (opts.normalize) {
    filters.push(
      'acompressor=threshold=-20dB:ratio=3:attack=15:release=180:makeup=2',
      'loudnorm=I=-16:TP=-1.5:LRA=11',
    );
  }

  const gain = Math.max(0.25, Math.min(2.0, Number(opts.volumeGain ?? 1.0)));
  if (Math.abs(gain - 1.0) > 0.01) {
    filters.push(`volume=${gain.toFixed(3)}`);
  }

  const offsetSec = Math.max(0, Math.min(36000, Number(opts.startOffsetSec ?? 0)));
  if (offsetSec > 0.01) {
    const delayMs = Math.round(offsetSec * 1000);
    filters.push(`adelay=${delayMs}|${delayMs}`);
  }

  const targetDur = Number(opts.targetDurationSec ?? 0);
  if (Number.isFinite(targetDur) && targetDur > 0.1) {
    filters.push('apad', `atrim=0:${targetDur.toFixed(3)}`);
  }

  filters.push('alimiter=limit=0.95', 'aresample=44100');

  await runFfmpeg([
    '-y',
    '-i',
    inputAudioPath,
    '-vn',
    '-af',
    filters.join(','),
    '-ar',
    '44100',
    '-ac',
    '2',
    '-c:a',
    'pcm_s16le',
    outWavPath,
  ]);

  // Safety fallback if silence trimming emptied a very quiet recording
  if (opts.trimOuterSilence) {
    const pcmCheck = extractWavPcm(outWavPath);
    if (pcmCheck.pcm.length < 44100 * 4 * 0.08) {
      await processPersonalVoiceToStereo44kWav(inputAudioPath, outWavPath, {
        ...opts,
        trimOuterSilence: false,
      });
    }
  }
}

/**
 * Mode 1: Free local FFmpeg background music preservation with Mid-Side center vocal cancellation
 * (stereo) or speech-band notch attenuation (mono).
 */
export async function extractBackgroundMusicFree(
  videoPath: string,
  outWavPath: string,
  audioChannels: number,
  vocalSuppression: number,
): Promise<void> {
  const clampedMid = Math.max(0.01, Math.min(0.25, Number(vocalSuppression) || 0.04));

  const filter =
    audioChannels >= 2
      ? `stereotools=mlev=${clampedMid.toFixed(3)}:slev=1.18,equalizer=f=1000:t=q:w=1.2:g=-4,equalizer=f=2400:t=q:w=1.4:g=-4,lowpass=f=14000,highpass=f=60`
      : `equalizer=f=500:t=q:w=1.0:g=-8,equalizer=f=1200:t=q:w=1.1:g=-11,equalizer=f=2500:t=q:w=1.2:g=-9,volume=0.65,lowpass=f=14000,highpass=f=60`;

  await runFfmpeg([
    '-y',
    '-i',
    videoPath,
    '-vn',
    '-af',
    filter,
    '-ar',
    '44100',
    '-ac',
    '2',
    '-c:a',
    'pcm_s16le',
    outWavPath,
  ]);
}

/**
 * Optional Mode 3: Replicate Demucs vocal separation (token stays strictly in memory per request).
 */
export async function runReplicateDemucs(
  originalAudioMp3Path: string,
  outWavPath: string,
  replicateToken: string,
  jobDir: string,
  onLog: (msg: string) => void,
): Promise<void> {
  onLog('Replicate AI Demucs: აუდიოს გაგზავნა ინსტრუმენტალის სუფთა გამოცალკევებისთვის...');

  const audioBytes = fs.readFileSync(originalAudioMp3Path);
  const dataUri = `data:audio/mpeg;base64,${audioBytes.toString('base64')}`;

  const createRes = await fetch('https://api.replicate.com/v1/predictions', {
    method: 'POST',
    signal: AbortSignal.timeout(30_000),
    headers: {
      Authorization: `Bearer ${replicateToken.trim()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      // cjwbw/demucs (htdemucs two-stems vocals)
      version: '25a173108cff36ef9f80f854c162d01df9e6528be175794b81158fa03836d953',
      input: {
        audio: dataUri,
        stem: 'vocals',
        output_format: 'mp3',
      },
    }),
  });

  if (!createRes.ok) {
    const errBody = await createRes.text();
    throw new Error(
      `Replicate Demucs API შეცდომა (HTTP ${createRes.status}): შეამოწმეთ ტოკენი. ${errBody.slice(0, 120)}`,
    );
  }

  let prediction = (await createRes.json()) as {
    id: string;
    status: string;
    output?: { no_vocals?: string } | string;
    error?: string;
    urls?: { get?: string };
  };

  const candidatePollUrl =
    prediction.urls?.get || `https://api.replicate.com/v1/predictions/${encodeURIComponent(prediction.id)}`;
  const parsedPollUrl = new URL(candidatePollUrl);
  if (parsedPollUrl.origin !== 'https://api.replicate.com') {
    throw new Error('Replicate API-მ დააბრუნა არასანდო სტატუსის მისამართი.');
  }
  const pollUrl = parsedPollUrl.toString();

  for (let i = 0; i < 60; i++) {
    if (prediction.status === 'succeeded') break;
    if (prediction.status === 'failed' || prediction.status === 'canceled') {
      throw new Error(`Replicate Demucs დამუშავება ჩაიშალა: ${prediction.error || 'უცნობი მიზეზი'}`);
    }
    await new Promise((r) => setTimeout(r, 3000));
    const pollRes = await fetch(pollUrl, {
      signal: AbortSignal.timeout(20_000),
      headers: { Authorization: `Bearer ${replicateToken.trim()}` },
    });
    if (!pollRes.ok) {
      throw new Error(`Replicate სტატუსის შემოწმება ვერ მოხერხდა (HTTP ${pollRes.status}).`);
    }
    prediction = (await pollRes.json()) as typeof prediction;
    if (i % 4 === 0) {
      onLog(`Replicate AI Demucs სტატუსი: ${prediction.status}...`);
    }
  }

  if (prediction.status !== 'succeeded') {
    throw new Error('Replicate AI Demucs-მა ვერ დაასრულა დამუშავება დადგენილ დროში.');
  }

  const noVocalsUrl =
    typeof prediction.output === 'object' && prediction.output?.no_vocals
      ? prediction.output.no_vocals
      : null;

  if (!noVocalsUrl) {
    throw new Error('Replicate Demucs-ის პასუხში no_vocals აუდიო ტრეკი არ მოიძებნა.');
  }

  const stemMp3 = resolveSafeChildPath(jobDir, 'demucs_no_vocals.mp3');
  await safeDownloadExternalStream(
    noVocalsUrl,
    stemMp3,
    MAX_STEM_BYTES,
    onLog,
    'Demucs ინსტრუმენტალის',
  );

  await convertAudioToStereo44kWav(stemMp3, outWavPath);
  onLog('Replicate AI Demucs: სუფთა ფონური ინსტრუმენტალი მზადაა.');
}

export interface MuxOptions {
  sourceVideoPath: string;
  georgianWavPath: string;
  bgWavPath?: string;
  musicVolume: number;
  videoDuration?: number;
  outputMp4Path: string;
  targetLang?: TargetLanguageCode;
  masteringPreset?: MasteringPresetId;
  onLog?: (msg: string) => void;
}

export interface MuxResult {
  videoTranscoded: boolean;
  sourceVideoCodec: string;
  sourcePixFmt: string;
}

export function buildMasteringFilterChain(preset?: MasteringPresetId): string {
  switch (preset) {
    case 'reels_punch':
      return 'highpass=f=85,equalizer=f=3200:t=q:w=1.2:g=2.5,acompressor=threshold=-20dB:ratio=4:attack=10:release=140:makeup=3,loudnorm=I=-12.5:TP=-1.0:LRA=9,aresample=44100';
    case 'podcast_warm':
      return 'highpass=f=65,equalizer=f=220:t=q:w=1.0:g=1.8,equalizer=f=6500:t=q:w=2.0:g=-1.8,acompressor=threshold=-17dB:ratio=2.8:attack=20:release=220:makeup=2,loudnorm=I=-16:TP=-1.5:LRA=10,aresample=44100';
    case 'raw_none':
      return '';
    case 'broadcast_14':
    default:
      return 'highpass=f=70,acompressor=threshold=-18dB:ratio=3:attack=15:release=180:makeup=2,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=44100';
  }
}

/**
 * Probes source video codec/pix_fmt and muxes into a universally browser-playable MP4
 * (using -c:v copy ONLY for H.264 yuv420p, otherwise re-encoding to libx264 high@4.1 yuv420p),
 * applying broadcast loudness mastering (-14 LUFS default), locking audio duration to exact
 * videoDuration, omitting mov_text for mobile compatibility, and writing +faststart.
 */
export async function mixAndMuxFinalVideo(opts: MuxOptions): Promise<MuxResult> {
  const langSpec = getTargetLanguageSpec(opts.targetLang);
  const probe = await probeMedia(opts.sourceVideoPath);
  const tag = (probe.videoCodecTag || '').toLowerCase();
  const hasMp4SafeTag = tag === 'avc1' || tag === 'avc3';
  const canCopyVideo = probe.videoCodec === 'h264' && probe.videoPixFmt === 'yuv420p' && hasMp4SafeTag;
  const targetDuration = Math.max(0, Number(opts.videoDuration || probe.duration || 0));
  const masterChain = buildMasteringFilterChain(opts.masteringPreset);
  const masterSuffix = masterChain ? `,${masterChain}` : '';
  const hasBg = Boolean(opts.bgWavPath && fs.existsSync(opts.bgWavPath));
  const padTail = targetDuration > 0 ? ',apad' : '';

  if (opts.onLog) {
    opts.onLog(
      canCopyVideo
        ? `ვიდეო ნაკადი თავსებადია (H.264 / yuv420p / ${tag}) — გამოიყენება 100% უდანაკარგო კოპირება.`
        : `აღმოჩნდა არა-უნივერსალური კოდეკი ან ტეგი (${probe.videoCodec || 'unknown'} / ${probe.videoPixFmt || 'unknown'} / ${tag || 'no-tag'}) — მიმდინარეობს ბრაუზერისთვის ოპტიმიზებული H.264 (avc1 · yuv420p) კოდირება...`,
    );
    if (masterChain) {
      opts.onLog(
        `ხმის მასტერინგი: ${opts.masteringPreset === 'reels_punch' ? 'Reels / TikTok (-12.5 LUFS + EQ)' : opts.masteringPreset === 'podcast_warm' ? 'პოდკასტი (-16 LUFS · თბილი EQ)' : 'Broadcast (-14 LUFS · კომპრესორი)'}`,
      );
    }
  }

  const buildMuxArgs = (useCopy: boolean): string[] => {
    const args: string[] = ['-y', '-i', opts.sourceVideoPath, '-i', opts.georgianWavPath];
    if (hasBg && opts.bgWavPath) {
      args.push('-i', opts.bgWavPath);
    }

    if (hasBg) {
      const vol = Math.max(0.05, Math.min(1.0, Number(opts.musicVolume) || 0.55)).toFixed(3);
      const filterComplex = [
        `[1:a]asplit=2[voice_sc][voice_mix]`,
        `[2:a]volume=${vol}[bg_lvl]`,
        `[bg_lvl][voice_sc]sidechaincompress=threshold=0.02:ratio=5:attack=25:release=300[bg_ducked]`,
        `[voice_mix][bg_ducked]amix=inputs=2:duration=first:dropout_transition=2:normalize=0${masterSuffix}${padTail}[aout]`,
      ].join(';');
      args.push('-filter_complex', filterComplex, '-map', '0:v:0', '-map', '[aout]');
    } else if (targetDuration > 0 || masterChain) {
      const chain = masterChain ? `${masterChain}${padTail}` : 'apad';
      args.push('-filter_complex', `[1:a]${chain}[aout]`, '-map', '0:v:0', '-map', '[aout]');
    } else {
      args.push('-map', '0:v:0', '-map', '1:a:0');
    }

    if (useCopy) {
      args.push('-c:v', 'copy');
    } else {
      args.push(
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-profile:v',
        'high',
        '-level',
        '4.1',
        '-tag:v',
        'avc1',
        '-preset',
        'veryfast',
        '-crf',
        '21',
      );
    }

    args.push(
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ar',
      '44100',
      '-ac',
      '2',
      '-metadata:s:a:0',
      `language=${langSpec.iso639_2}`,
      '-metadata:s:a:0',
      `title=${langSpec.promptName} Dub`,
    );

    if (targetDuration > 0) {
      args.push('-t', targetDuration.toFixed(3));
    } else {
      args.push('-shortest');
    }

    args.push('-movflags', '+faststart', opts.outputMp4Path);
    return args;
  };

  let didTranscode = !canCopyVideo;
  if (canCopyVideo) {
    try {
      await runFfmpeg(buildMuxArgs(true));
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const isMuxTagError =
        /could not find tag|not currently supported in container|could not write header|incorrect codec parameters|invalid argument/i.test(
          msg,
        );
      if (!isMuxTagError) throw err;
      opts.onLog?.(
        'უდანაკარგო copy ვერ მოხერხდა MP4 კონტეინერის ტეგის გამო — ავტომატურად ირთვება უნივერსალური libx264 (avc1) გადაკოდირება...',
      );
      didTranscode = true;
      await runFfmpeg(buildMuxArgs(false));
    }
  } else {
    await runFfmpeg(buildMuxArgs(false));
  }

  if (!fs.existsSync(opts.outputMp4Path) || fs.statSync(opts.outputMp4Path).size <= 4096) {
    throw new Error('საბოლოო MP4 ფაილი ვერ აიწყო ან დაზიანებულია (ზომა < 4 KB).');
  }

  return {
    videoTranscoded: didTranscode,
    sourceVideoCodec: probe.videoCodec || 'unknown',
    sourcePixFmt: probe.videoPixFmt || 'unknown',
  };
}

export interface AudioMixMasterOptions {
  voiceWavPath: string;
  bgWavPath?: string;
  musicVolume: number;
  targetDuration?: number;
  outputWavPath: string;
  outputMp3Path: string;
  masteringPreset?: MasteringPresetId;
  loopBg?: boolean;
  softFade?: boolean;
  onLog?: (msg: string) => void;
}

/**
 * Mixes dubbed voice WAV with optional background music (sidechain ducking), applies broadcast
 * loudness mastering (-14 LUFS default), and exports both stereo 44.1 kHz WAV and 192 kbps MP3.
 */
export async function mixAndMasterAudioOnly(opts: AudioMixMasterOptions): Promise<void> {
  const targetDuration = Math.max(0, Number(opts.targetDuration || 0));
  const masterChain = buildMasteringFilterChain(opts.masteringPreset);
  const masterSuffix = masterChain ? `,${masterChain}` : '';
  const hasBg = Boolean(opts.bgWavPath && fs.existsSync(opts.bgWavPath));
  const padTail = targetDuration > 0 ? ',apad' : '';

  if (opts.onLog && masterChain) {
    opts.onLog(
      `ხმის მასტერინგი: ${
        opts.masteringPreset === 'reels_punch'
          ? 'Reels / TikTok (-12.5 LUFS + EQ)'
          : opts.masteringPreset === 'podcast_warm'
            ? 'პოდკასტი (-16 LUFS · თბილი EQ)'
            : 'Broadcast (-14 LUFS · კომპრესორი)'
      }`,
    );
  }

  const args: string[] = ['-y', '-i', opts.voiceWavPath];
  if (hasBg && opts.bgWavPath) {
    if (opts.loopBg) {
      args.push('-stream_loop', '-1');
    }
    args.push('-i', opts.bgWavPath);
    const rawVol = Number(opts.musicVolume);
    const vol = Math.max(0.02, Math.min(1.0, Number.isFinite(rawVol) ? rawVol : 0.2)).toFixed(3);
    let bgChain = `volume=${vol}`;
    if (opts.softFade && targetDuration > 2.0) {
      const fadeOutDur = Math.min(1.2, Math.max(0.4, targetDuration * 0.12));
      const fadeOutStart = Math.max(0.5, targetDuration - fadeOutDur);
      bgChain += `,afade=t=in:st=0:d=0.6,afade=t=out:st=${fadeOutStart.toFixed(2)}:d=${fadeOutDur.toFixed(2)}`;
    }
    const filterComplex = [
      `[0:a]asplit=2[voice_sc][voice_mix]`,
      `[1:a]${bgChain}[bg_lvl]`,
      `[bg_lvl][voice_sc]sidechaincompress=threshold=0.02:ratio=5:attack=25:release=300[bg_ducked]`,
      `[voice_mix][bg_ducked]amix=inputs=2:duration=first:dropout_transition=2:normalize=0${masterSuffix}${padTail}[aout]`,
    ].join(';');
    args.push('-filter_complex', filterComplex, '-map', '[aout]');
  } else if (targetDuration > 0 || masterChain) {
    const chain = masterChain ? `${masterChain}${padTail}` : 'apad';
    args.push('-filter_complex', `[0:a]${chain}[aout]`, '-map', '[aout]');
  }

  args.push('-ar', '44100', '-ac', '2', '-c:a', 'pcm_s16le');
  if (targetDuration > 0) {
    args.push('-t', targetDuration.toFixed(3));
  }
  args.push(opts.outputWavPath);

  await runFfmpeg(args);

  if (!fs.existsSync(opts.outputWavPath) || fs.statSync(opts.outputWavPath).size <= 4096) {
    throw new Error('საბოლოო მასტერ აუდიო (WAV) ვერ აიწყო ან ცარიელია.');
  }

  await encodeWavToMp3(opts.outputWavPath, opts.outputMp3Path);
  if (!fs.existsSync(opts.outputMp3Path) || fs.statSync(opts.outputMp3Path).size <= 2048) {
    throw new Error('საბოლოო მასტერ აუდიო (MP3) ვერ აიწყო ან ცარიელია.');
  }
}

const activeSubtitleMuxes = new Map<string, Promise<string>>();

/**
 * Losslessly muxes a UTF-8 SRT file into an existing MP4 as a toggleable default mov_text track.
 * Cached by mtime against source MP4 and SRT, written atomically, and deduplicated across concurrent downloads.
 */
export async function muxSubtitledMp4(opts: {
  sourceMp4Path: string;
  srtPath: string;
  outputMp4Path: string;
  targetLang: TargetLanguageCode;
}): Promise<string> {
  const { sourceMp4Path, srtPath, outputMp4Path, targetLang } = opts;

  if (!fs.existsSync(sourceMp4Path) || !fs.existsSync(srtPath)) {
    throw new Error('სუბტიტრებიანი ვიდეოს ასაწყობად MP4 ან SRT ფაილი ვერ მოიძებნა.');
  }

  // Return cached file if it is newer than both source MP4 and SRT and non-empty
  if (fs.existsSync(outputMp4Path)) {
    const outStat = fs.statSync(outputMp4Path);
    const mp4Stat = fs.statSync(sourceMp4Path);
    const srtStat = fs.statSync(srtPath);
    if (
      outStat.size > 4096 &&
      outStat.mtimeMs >= mp4Stat.mtimeMs &&
      outStat.mtimeMs >= srtStat.mtimeMs
    ) {
      return outputMp4Path;
    }
  }

  const inflight = activeSubtitleMuxes.get(outputMp4Path);
  if (inflight) {
    return inflight;
  }

  const task = (async () => {
    const langSpec = getTargetLanguageSpec(targetLang);
    const tmpPath = `${outputMp4Path}.${process.pid}.${Date.now()}.tmp.mp4`;
    try {
      const args = [
        '-y',
        '-i',
        sourceMp4Path,
        '-sub_charenc',
        'UTF-8',
        '-i',
        srtPath,
        '-map',
        '0:v',
        '-map',
        '0:a',
        '-map',
        '1:0',
        '-c:v',
        'copy',
        '-c:a',
        'copy',
        '-c:s',
        'mov_text',
        '-metadata:s:s:0',
        `language=${langSpec.iso639_2}`,
        '-metadata:s:s:0',
        `title=${langSpec.nativeName}`,
        '-disposition:s:0',
        'default',
        '-movflags',
        '+faststart',
        tmpPath,
      ];

      await runFfmpeg(args);

      if (!fs.existsSync(tmpPath) || fs.statSync(tmpPath).size <= 4096) {
        throw new Error('სუბტიტრებიანი MP4 ფაილი ვერ აიწყო ან ცარიელია.');
      }

      fs.renameSync(tmpPath, outputMp4Path);
      return outputMp4Path;
    } catch (err) {
      try {
        fs.rmSync(tmpPath, { force: true });
      } catch {
        // Ignore cleanup failure
      }
      throw err;
    } finally {
      activeSubtitleMuxes.delete(outputMp4Path);
    }
  })();

  activeSubtitleMuxes.set(outputMp4Path, task);
  return task;
}

const activeBurnInRenders = new Map<string, Promise<string>>();

function escapeFfmpegFilterPath(filePath: string): string {
  return filePath
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/,/g, '\\,')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]');
}

/**
 * Hard-burns stylized UTF-8 ASS subtitles directly into the video frames using Noto Sans Georgian.
 * Guaranteed identical appearance across all players, mobile devices, YouTube, Reels, and TikTok.
 * Cached by style key + mtime against source MP4 and reference SRT/ASS timestamp, written atomically.
 */
export async function burnSubtitlesIntoMp4(opts: {
  sourceMp4Path: string;
  segments: Array<{ id?: number; start: number; end: number; text: string; original?: string }>;
  styleOpts: SubtitleStyleOptions;
  outputMp4Path: string;
  srtMtimeRefPath?: string;
}): Promise<string> {
  const { sourceMp4Path, segments, styleOpts, outputMp4Path, srtMtimeRefPath } = opts;

  if (!fs.existsSync(sourceMp4Path)) {
    throw new Error('სუბტიტრების ჩასაწერად საწყისი MP4 ვიდეო ვერ მოიძებნა.');
  }
  if (!segments.length) {
    throw new Error('სუბტიტრების სეგმენტები ცარიელია.');
  }

  if (fs.existsSync(outputMp4Path)) {
    const outStat = fs.statSync(outputMp4Path);
    const mp4Stat = fs.statSync(sourceMp4Path);
    const srtFresh =
      !srtMtimeRefPath || !fs.existsSync(srtMtimeRefPath)
        ? true
        : outStat.mtimeMs >= fs.statSync(srtMtimeRefPath).mtimeMs;
    if (outStat.size > 4096 && outStat.mtimeMs >= mp4Stat.mtimeMs && srtFresh) {
      return outputMp4Path;
    }
  }

  const inflight = activeBurnInRenders.get(outputMp4Path);
  if (inflight) {
    return inflight;
  }

  const task = (async () => {
    const nonce = `${process.pid}.${Date.now()}`;
    const tmpAssPath = `${outputMp4Path}.${nonce}.tmp.ass`;
    const tmpMp4Path = `${outputMp4Path}.${nonce}.tmp.mp4`;
    try {
      const probe = await probeMedia(sourceMp4Path);
      const assText = segmentsToAss(segments, {
        playResX: probe.width || 1280,
        playResY: probe.height || 720,
        fontName: 'Noto Sans Georgian',
        style: styleOpts,
      });
      fs.writeFileSync(tmpAssPath, assText, 'utf8');

      const fontsDir = fs.existsSync('/usr/share/fonts/truetype/noto')
        ? ':fontsdir=/usr/share/fonts/truetype/noto'
        : '';
      const escapedAss = escapeFfmpegFilterPath(tmpAssPath);

      const args = [
        '-y',
        '-i',
        sourceMp4Path,
        '-vf',
        `ass='${escapedAss}'${fontsDir}`,
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-profile:v',
        'high',
        '-level',
        '4.1',
        '-tag:v',
        'avc1',
        '-preset',
        'veryfast',
        '-crf',
        '20',
        '-c:a',
        'copy',
        '-movflags',
        '+faststart',
        tmpMp4Path,
      ];

      await runFfmpeg(args);

      if (!fs.existsSync(tmpMp4Path) || fs.statSync(tmpMp4Path).size <= 4096) {
        throw new Error('ჩაწერილი სუბტიტრებიანი MP4 ფაილი ვერ აიწყო ან ცარიელია.');
      }

      fs.renameSync(tmpMp4Path, outputMp4Path);
      return outputMp4Path;
    } catch (err) {
      try {
        fs.rmSync(tmpMp4Path, { force: true });
      } catch {
        // Ignore cleanup failure
      }
      throw err;
    } finally {
      try {
        fs.rmSync(tmpAssPath, { force: true });
      } catch {
        // Ignore cleanup failure
      }
      activeBurnInRenders.delete(outputMp4Path);
    }
  })();

  activeBurnInRenders.set(outputMp4Path, task);
  return task;
}

/**
 * Seamlessly concatenates multiple chapter audio files into a single 44.1 kHz stereo WAV and 192 kbps MP3
 * with an exact configurable pause (0..5s) between chapters. Uses pure PCM stitching after FFmpeg decode.
 */
export async function concatChaptersAudio(opts: {
  inputPaths: string[];
  pauseBetweenSec: number;
  workDir: string;
  outputWavPath: string;
  outputMp3Path: string;
}): Promise<{ durationSec: number; chapterCount: number }> {
  const validInputs = opts.inputPaths.filter((p) => p && fs.existsSync(p));
  if (validInputs.length === 0) {
    throw new Error('გასაერთიანებელი თავების აუდიო ფაილები ვერ მოიძებნა.');
  }

  const safePause = Math.max(0, Math.min(5, Number(opts.pauseBetweenSec) || 0));
  const SAMPLE_RATE = 44100;
  const BYTES_PER_FRAME = 4;
  const pauseFrames = Math.round(safePause * SAMPLE_RATE);
  const pauseChunk = pauseFrames > 0 ? Buffer.alloc(pauseFrames * BYTES_PER_FRAME) : null;

  const pcmChunks: Buffer[] = [];
  const tempWavs: string[] = [];
  let totalFrames = 0;

  try {
    for (let i = 0; i < validInputs.length; i++) {
      const tmpWav = resolveSafeChildPath(opts.workDir, `chapter_norm_${i}.wav`);
      tempWavs.push(tmpWav);
      await convertAudioToStereo44kWav(validInputs[i], tmpWav);
      const { pcm } = extractWavPcm(tmpWav);
      if (pcm.length === 0) continue;
      if (pcmChunks.length > 0 && pauseChunk) {
        pcmChunks.push(pauseChunk);
        totalFrames += pauseFrames;
      }
      pcmChunks.push(pcm);
      totalFrames += Math.floor(pcm.length / BYTES_PER_FRAME);
    }

    if (pcmChunks.length === 0) {
      throw new Error('ვერცერთი თავის აუდიო ვერ დამუშავდა.');
    }

    writeStereo44kWav(opts.outputWavPath, pcmChunks);
    await encodeWavToMp3(opts.outputWavPath, opts.outputMp3Path);

    return {
      durationSec: Number((totalFrames / SAMPLE_RATE).toFixed(2)),
      chapterCount: validInputs.length,
    };
  } finally {
    for (const tmp of tempWavs) {
      fs.rmSync(tmp, { force: true });
    }
  }
}

/**
 * Estimates fundamental pitch (F0 in Hz) and brightness from a 16kHz mono s16le PCM buffer
 * using bounded autocorrelation across voiced frames (no external ML packages required).
 */
function estimateVoiceAcousticsFromPcm16k(pcmBuf: Buffer): {
  estimatedPitchHz: number;
  brightness: 'warm' | 'balanced' | 'bright';
} {
  const SAMPLE_RATE = 16000;
  const totalSamples = Math.floor(pcmBuf.length / 2);
  if (totalSamples < SAMPLE_RATE * 0.5) {
    return { estimatedPitchHz: 145, brightness: 'balanced' };
  }

  const minLag = Math.floor(SAMPLE_RATE / 320); // 320 Hz max fundamental
  const maxLag = Math.floor(SAMPLE_RATE / 70);  // 70 Hz min fundamental
  const frameSize = 1024;
  const hop = 1024;
  const pitchSamples: number[] = [];
  let zcrSum = 0;
  let voicedFrames = 0;

  // Analyze up to 60 seconds evenly across the recording
  const maxSamples = Math.min(totalSamples, SAMPLE_RATE * 60);
  for (let start = 0; start + frameSize + maxLag < maxSamples; start += hop * 2) {
    let energy = 0;
    let zeroCrossings = 0;
    let prev = 0;
    for (let i = 0; i < frameSize; i++) {
      const s = pcmBuf.readInt16LE((start + i) * 2) / 32768;
      energy += s * s;
      if (i > 0 && ((prev >= 0 && s < 0) || (prev < 0 && s >= 0))) {
        zeroCrossings++;
      }
      prev = s;
    }
    const rms = Math.sqrt(energy / frameSize);
    if (rms < 0.03) continue; // skip silence / weak noise

    let bestLag = -1;
    let bestCorr = 0;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let sum = 0;
      let normA = 0;
      let normB = 0;
      for (let i = 0; i < frameSize; i += 2) {
        const a = pcmBuf.readInt16LE((start + i) * 2) / 32768;
        const b = pcmBuf.readInt16LE((start + i + lag) * 2) / 32768;
        sum += a * b;
        normA += a * a;
        normB += b * b;
      }
      const denom = Math.sqrt(normA * normB);
      if (denom > 0) {
        const corr = sum / denom;
        if (corr > bestCorr) {
          bestCorr = corr;
          bestLag = lag;
        }
      }
    }

    if (bestCorr > 0.55 && bestLag > 0) {
      pitchSamples.push(SAMPLE_RATE / bestLag);
      zcrSum += zeroCrossings / frameSize;
      voicedFrames++;
    }
  }

  let estimatedPitchHz = 145;
  if (pitchSamples.length > 0) {
    pitchSamples.sort((a, b) => a - b);
    // Robust median avoids octave outliers
    estimatedPitchHz = Math.round(pitchSamples[Math.floor(pitchSamples.length / 2)]);
    estimatedPitchHz = Math.max(70, Math.min(320, estimatedPitchHz));
  }

  const avgZcr = voicedFrames > 0 ? zcrSum / voicedFrames : 0.08;
  const brightness: 'warm' | 'balanced' | 'bright' =
    avgZcr < 0.068 ? 'warm' : avgZcr > 0.115 ? 'bright' : 'balanced';

  return { estimatedPitchHz, brightness };
}

/**
 * Runs real FFprobe + FFmpeg volumedetect + optional highpass/afftdn denoising on an uploaded
 * or mic-recorded voice sample, and extracts an acoustic VoiceAcousticProfile for Local Match mode.
 */
export async function analyzeAndDenoiseVoiceSample(opts: {
  inputPath: string;
  workDir: string;
  denoise: boolean;
}): Promise<{ report: VoiceSampleQualityReport; cleanWavPath?: string }> {
  const ffprobeBin = getFfprobePath();
  const ffmpegBin = getFfmpegPath();

  const { stdout: probeStdout } = await execFileAsync(
    ffprobeBin,
    ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', opts.inputPath],
    { maxBuffer: 8 * 1024 * 1024, windowsHide: true },
  );

  const parsed = JSON.parse(probeStdout) as {
    format?: { duration?: string };
    streams?: Array<{
      codec_type?: string;
      sample_rate?: string;
      channels?: number;
      duration?: string;
    }>;
  };
  const audioStream = (parsed.streams || []).find((s) => s.codec_type === 'audio');
  if (!audioStream) {
    throw new Error('ატვირთულ ფაილში აუდიო ნაკადი ვერ მოიძებნა.');
  }

  const durationSec = Number(
    Number(parsed.format?.duration || audioStream.duration || 0).toFixed(2),
  );
  const sampleRateHz = Math.max(8000, Number(audioStream.sample_rate) || 44100);
  const channels = Math.max(1, Number(audioStream.channels) || 1);

  // Run volumedetect via FFmpeg (outputs to stderr even with exit code 0)
  let volStderr = '';
  try {
    const res = await execFileAsync(
      ffmpegBin,
      ['-hide_banner', '-i', opts.inputPath, '-af', 'volumedetect', '-f', 'null', '-'],
      { maxBuffer: 8 * 1024 * 1024, windowsHide: true },
    );
    volStderr = res.stderr || '';
  } catch (err: unknown) {
    const e = err as { stderr?: string };
    volStderr = e.stderr || '';
  }

  const meanMatch = volStderr.match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i);
  const maxMatch = volStderr.match(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i);
  const meanVolumeDb = meanMatch ? Number(Number(meanMatch[1]).toFixed(1)) : -24;
  const maxVolumeDb = maxMatch ? Number(Number(maxMatch[1]).toFixed(1)) : -3;
  const isClipping = maxVolumeDb >= -0.3;

  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const pcmPath = resolveSafeChildPath(opts.workDir, `voice_analysis_${stamp}.pcm`);
  let cleanWavPath: string | undefined;

  try {
    // Extract raw 16kHz mono PCM for fast, accurate acoustic pitch & timbre analysis
    await runFfmpeg([
      '-y',
      '-i',
      opts.inputPath,
      '-vn',
      '-t',
      '60',
      '-ar',
      '16000',
      '-ac',
      '1',
      '-f',
      's16le',
      pcmPath,
    ]);
    const pcmBuf = fs.existsSync(pcmPath) ? fs.readFileSync(pcmPath) : Buffer.alloc(0);
    const { estimatedPitchHz, brightness } = estimateVoiceAcousticsFromPcm16k(pcmBuf);

    // Build honest quality assessment & recommendations
    const warnings: string[] = [];
    const recommendations: string[] = [];

    if (durationSec < 6) {
      warnings.push(`ჩანაწერი ძალიან მოკლეა (${durationSec} წმ).`);
      recommendations.push('საუკეთესო კლონირებისთვის ჩაწერეთ მინიმუმ 15–30 წამი.');
    } else if (durationSec < 12) {
      recommendations.push('კარგი შედეგისთვის რეკომენდებულია 15–45 წამი სუფთა მეტყველება.');
    } else if (durationSec > 180) {
      recommendations.push('3 წუთზე გრძელი ნიმუშიდან გამოყენებულია პირველი 60 წმ ანალიზისთვის.');
    }

    if (meanVolumeDb < -34) {
      warnings.push(`ხმის დონე ძალიან დაბალია (${meanVolumeDb} dB).`);
      recommendations.push('ისაუბრეთ მიკროფონთან უფრო ახლოს ან გააქტიურეთ ნორმალიზაცია.');
    } else if (meanVolumeDb > -10) {
      warnings.push(`ხმა ზედმეტად ხმამაღალია (${meanVolumeDb} dB).`);
    }

    if (isClipping) {
      warnings.push(`დაფიქსირდა გადატვირთვა/კლიპინგი (პიკი ${maxVolumeDb} dB).`);
      recommendations.push('დაწიეთ მიკროფონის მგრძნობელობა ან ჩაწერეთ ოდნავ უფრო შორიდან.');
    }

    if (sampleRateHz < 16000) {
      warnings.push(`დაბალი სიხშირე (${sampleRateHz} Hz).`);
      recommendations.push('სასურველია 24 kHz – 48 kHz სტუდიური ჩანაწერი.');
    }

    let qualityGrade: VoiceSampleQualityReport['qualityGrade'] = 'excellent';
    if (durationSec < 5 || meanVolumeDb < -38 || (isClipping && sampleRateHz < 16000)) {
      qualityGrade = 'poor';
    } else if (warnings.length >= 2) {
      qualityGrade = 'fair';
    } else if (warnings.length === 1 || durationSec < 15) {
      qualityGrade = 'good';
    }

    // Derive Local Voice Profile parameters relative to Edge Neural reference pitch
    // Giorgi ≈ 125 Hz, Eka ≈ 205 Hz
    const suggestedBaseVoice: 'ka-GE-GiorgiNeural' | 'ka-GE-EkaNeural' =
      estimatedPitchHz >= 168 ? 'ka-GE-EkaNeural' : 'ka-GE-GiorgiNeural';
    const refPitch = suggestedBaseVoice === 'ka-GE-EkaNeural' ? 205 : 125;
    const rawShift = estimatedPitchHz / refPitch;
    // Clamp gently so Georgian neural articulation stays natural without chipmunk/monster distortion
    const formantShift = Number(Math.max(0.86, Math.min(1.16, 1 + (rawShift - 1) * 0.65)).toFixed(3));
    const pitchOffsetHz = Math.max(-12, Math.min(12, Math.round((estimatedPitchHz - refPitch) * 0.14)));
    const highpassHz = suggestedBaseVoice === 'ka-GE-EkaNeural' ? 95 : 70;

    const acousticProfile: VoiceAcousticProfile = {
      estimatedPitchHz,
      brightness,
      suggestedBaseVoice,
      formantShift,
      pitchOffsetHz,
      rateOffsetPct: 0,
      eqFilter: buildSafeAcousticEqFilter(brightness, highpassHz),
    };

    if (opts.denoise) {
      const outPath = resolveSafeChildPath(opts.workDir, `voice_clean_${stamp}.wav`);
      await runFfmpeg([
        '-y',
        '-i',
        opts.inputPath,
        '-vn',
        '-af',
        'highpass=f=80,afftdn=nf=-25,loudnorm=I=-16:TP=-1.5:LRA=9',
        '-ar',
        '24000',
        '-ac',
        '1',
        '-c:a',
        'pcm_s16le',
        outPath,
      ]);
      if (fs.existsSync(outPath) && fs.statSync(outPath).size > 1024) {
        cleanWavPath = outPath;
      }
    }

    return {
      report: {
        durationSec,
        sampleRateHz,
        channels,
        meanVolumeDb,
        maxVolumeDb,
        isClipping,
        qualityGrade,
        warnings,
        recommendations,
        denoisedAvailable: Boolean(cleanWavPath),
        acousticProfile,
      },
      cleanWavPath,
    };
  } finally {
    fs.rmSync(pcmPath, { force: true });
  }
}

/**
 * Zero-shot voice cloning via Replicate lucataco/xtts-v2 (supports 17 languages; NOT Georgian 'ka').
 * Uses server-side process.env.REPLICATE_API_TOKEN strictly and never fakes output when unconfigured.
 */
export async function synthesizeReplicateXtts(opts: {
  text: string;
  language: string;
  speakerAudioPath: string;
  speakerMimeType?: string;
  workDir: string;
}): Promise<Buffer> {
  const token = (process.env.REPLICATE_API_TOKEN || '').trim();
  if (!token) {
    throw new Error(
      'Replicate XTTS-v2 სერვერზე არ არის კონფიგურირებული (REPLICATE_API_TOKEN აკლია). ქართულად სცადეთ ElevenLabs ან ლოკალური FFmpeg პროფილი.',
    );
  }

  const lang = String(opts.language || 'en').trim().toLowerCase();
  if (!isXttsLanguageSupported(lang)) {
    throw new Error(
      `Replicate XTTS-v2 არ უჭერს მხარს ენას „${lang}“ (ქართული 'ka' არ შედის 17 მხარდაჭერილ ენაში). ქართულისთვის გამოიყენეთ ElevenLabs (eleven_v3) ან ლოკალური FFmpeg პროფილი.`,
    );
  }

  const cleanText = String(opts.text || '').trim().slice(0, 600);
  if (!cleanText) {
    throw new Error('სატესტო ტექსტი ცარიელია.');
  }

  const speakerBytes = fs.readFileSync(opts.speakerAudioPath);
  if (speakerBytes.length > 10 * 1024 * 1024) {
    throw new Error('XTTS-v2 ხმის ნიმუში აღემატება 10 მბ-ს. გამოიყენეთ 10–45 წამიანი ჩანაწერი.');
  }

  const mime =
    opts.speakerMimeType && /^audio\//i.test(opts.speakerMimeType)
      ? opts.speakerMimeType
      : 'audio/wav';
  const speakerDataUri = `data:${mime};base64,${speakerBytes.toString('base64')}`;

  const createRes = await fetch('https://api.replicate.com/v1/predictions', {
    method: 'POST',
    signal: AbortSignal.timeout(30_000),
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      version: '684bc3855b37866c0c65add2ff39c78f3dea3f4ff103a436465326e0f438d55e',
      input: {
        text: cleanText,
        speaker: speakerDataUri,
        language: lang,
        cleanup_voice: false,
      },
    }),
  });

  if (!createRes.ok) {
    const body = await createRes.text();
    throw new Error(`Replicate XTTS-v2 API შეცდომა (HTTP ${createRes.status}): ${body.slice(0, 140)}`);
  }

  let prediction = (await createRes.json()) as {
    id: string;
    status: string;
    output?: string | string[];
    error?: string;
    urls?: { get?: string };
  };

  const candidatePollUrl =
    prediction.urls?.get || `https://api.replicate.com/v1/predictions/${encodeURIComponent(prediction.id)}`;
  const parsedPollUrl = new URL(candidatePollUrl);
  if (parsedPollUrl.origin !== 'https://api.replicate.com') {
    throw new Error('Replicate API-მ დააბრუნა არასანდო სტატუსის მისამართი.');
  }
  const pollUrl = parsedPollUrl.toString();

  for (let i = 0; i < 45; i++) {
    if (prediction.status === 'succeeded') break;
    if (prediction.status === 'failed' || prediction.status === 'canceled') {
      throw new Error(`Replicate XTTS-v2 ჩაიშალა: ${prediction.error || 'უცნობი მიზეზი'}`);
    }
    await new Promise((r) => setTimeout(r, 2000));
    const pollRes = await fetch(pollUrl, {
      signal: AbortSignal.timeout(20_000),
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!pollRes.ok) {
      throw new Error(`Replicate სტატუსის შემოწმება ვერ მოხერხდა (HTTP ${pollRes.status}).`);
    }
    prediction = (await pollRes.json()) as typeof prediction;
  }

  if (prediction.status !== 'succeeded') {
    throw new Error('Replicate XTTS-v2-მა ვერ დაასრულა გენერაცია დადგენილ დროში.');
  }

  const outUrl = Array.isArray(prediction.output) ? prediction.output[0] : prediction.output;
  if (typeof outUrl !== 'string' || !outUrl.startsWith('https://')) {
    throw new Error('Replicate XTTS-v2-ის პასუხში აუდიო ბმული არ მოიძებნა.');
  }

  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const rawOut = resolveSafeChildPath(opts.workDir, `xtts_raw_${stamp}.wav`);
  const outMp3 = resolveSafeChildPath(opts.workDir, `xtts_out_${stamp}.mp3`);
  try {
    await safeDownloadExternalStream(outUrl, rawOut, 25 * 1024 * 1024, undefined, 'XTTS-v2');
    await encodeWavToMp3(rawOut, outMp3);
    return fs.readFileSync(outMp3);
  } finally {
    fs.rmSync(rawOut, { force: true });
    fs.rmSync(outMp3, { force: true });
  }
}

// =============================================================================
// Growth Suite Media Engine: Emotion Shaping, Procedural Music Beds,
// Auto-Ducking Mixer, 9:16 Animated Shorts Export & External Lip-Sync Proxy
// =============================================================================

export async function applyEmotionToMp3(
  inputMp3Path: string,
  outputMp3Path: string,
  emotion?: SegmentEmotion,
): Promise<void> {
  const chain = buildSafeEmotionAudioFilter(emotion);
  if (!chain) {
    fs.copyFileSync(inputMp3Path, outputMp3Path);
    return;
  }
  await runFfmpeg([
    '-y',
    '-i',
    inputMp3Path,
    '-af',
    chain,
    '-c:a',
    'libmp3lame',
    '-b:a',
    '192k',
    '-ar',
    '44100',
    outputMp3Path,
  ]);
}

/**
 * Generates real, royalty-free stereo studio ambient/musical beds locally using FFmpeg `aevalsrc`
 * and warm filtering so users can audition & mix background music immediately with zero external downloads.
 */
export async function synthesizeStudioMusicTrack(
  trackId: StudioMusicTrackId,
  durationSec: number,
  outputPath: string,
  format: 'mp3' | 'wav' = 'mp3',
): Promise<string> {
  const safeDur = Math.max(5, Math.min(300, Number(durationSec) || 20));
  const fadeOutSt = Math.max(0.5, safeDur - Math.min(2.0, safeDur * 0.15)).toFixed(2);
  const fadeOutD = Math.min(2.0, safeDur * 0.15).toFixed(2);

  let exprL = '';
  let exprR = '';
  let postFilter = '';

  switch (trackId) {
    case 'cinematic_doc':
      // Deep A1/E2/A2/C3 warm harmonic drone with slow breathing modulation
      exprL =
        '(0.28*sin(2*PI*55*t)+0.20*sin(2*PI*110*t)+0.13*sin(2*PI*164.81*t)+0.09*sin(2*PI*220*t))*(0.72+0.28*sin(2*PI*0.09*t))';
      exprR =
        '(0.28*sin(2*PI*55.2*t)+0.20*sin(2*PI*109.7*t)+0.13*sin(2*PI*165.2*t)+0.09*sin(2*PI*261.63*t))*(0.72+0.28*cos(2*PI*0.08*t))';
      postFilter = `lowpass=f=680,highpass=f=38,aecho=0.8:0.88:120:0.35,afade=t=in:st=0:d=1.2,afade=t=out:st=${fadeOutSt}:d=${fadeOutD},volume=0.85`;
      break;
    case 'lofi_pulse':
      // Soft 88 BPM rhodes-like minor 7th pulse (Fmaj7/Dm7 vibe)
      exprL =
        '(0.20*sin(2*PI*174.61*t)+0.16*sin(2*PI*220*t)+0.14*sin(2*PI*261.63*t)+0.11*sin(2*PI*329.63*t))*(0.45+0.55*pow(max(0,sin(2*PI*0.733*t)),2))';
      exprR =
        '(0.20*sin(2*PI*174.9*t)+0.16*sin(2*PI*219.7*t)+0.14*sin(2*PI*262.1*t)+0.11*sin(2*PI*330.1*t))*(0.45+0.55*pow(max(0,sin(2*PI*0.733*t+0.4)),2))';
      postFilter = `lowpass=f=1250,highpass=f=60,aecho=0.7:0.65:190:0.3,afade=t=in:st=0:d=0.8,afade=t=out:st=${fadeOutSt}:d=${fadeOutD},volume=0.78`;
      break;
    case 'news_bed':
      // Clean broadcast pulse bed (104 BPM crisp rhythmic harmonic bed)
      exprL =
        '(0.22*sin(2*PI*146.83*t)+0.14*sin(2*PI*220*t)+0.10*sin(2*PI*293.66*t))*(0.35+0.65*pow(abs(sin(2*PI*1.733*t)),6))';
      exprR =
        '(0.22*sin(2*PI*147.1*t)+0.14*sin(2*PI*220.4*t)+0.10*sin(2*PI*349.23*t))*(0.35+0.65*pow(abs(cos(2*PI*1.733*t)),6))';
      postFilter = `highpass=f=90,lowpass=f=1900,aecho=0.6:0.5:110:0.25,afade=t=in:st=0:d=0.5,afade=t=out:st=${fadeOutSt}:d=${fadeOutD},volume=0.7`;
      break;
    case 'soft_piano_drone':
      // Minimal Cmaj7 gentle calm ambient bed
      exprL =
        '(0.22*sin(2*PI*130.81*t)+0.15*sin(2*PI*196*t)+0.12*sin(2*PI*246.94*t)+0.08*sin(2*PI*329.63*t))*(0.65+0.35*sin(2*PI*0.14*t))';
      exprR =
        '(0.22*sin(2*PI*131.0*t)+0.15*sin(2*PI*196.3*t)+0.12*sin(2*PI*247.3*t)+0.08*sin(2*PI*329.2*t))*(0.65+0.35*sin(2*PI*0.12*t+1.1))';
      postFilter = `lowpass=f=1100,highpass=f=55,aecho=0.75:0.8:160:0.35,afade=t=in:st=0:d=1.0,afade=t=out:st=${fadeOutSt}:d=${fadeOutD},volume=0.72`;
      break;
    case 'warm_pad':
    default:
      // Warm Gmaj9 pad
      exprL =
        '(0.24*sin(2*PI*98*t)+0.16*sin(2*PI*146.83*t)+0.12*sin(2*PI*196*t)+0.09*sin(2*PI*246.94*t))*(0.68+0.32*sin(2*PI*0.11*t))';
      exprR =
        '(0.24*sin(2*PI*98.3*t)+0.16*sin(2*PI*147.1*t)+0.12*sin(2*PI*196.4*t)+0.09*sin(2*PI*293.66*t))*(0.68+0.32*cos(2*PI*0.10*t))';
      postFilter = `lowpass=f=920,highpass=f=48,aecho=0.8:0.82:150:0.32,afade=t=in:st=0:d=1.1,afade=t=out:st=${fadeOutSt}:d=${fadeOutD},volume=0.78`;
      break;
  }

  const args = [
    '-y',
    '-f',
    'lavfi',
    '-i',
    `aevalsrc='${exprL}|${exprR}':s=44100:d=${safeDur.toFixed(2)}`,
    '-af',
    postFilter,
    '-ar',
    '44100',
    '-ac',
    '2',
  ];
  if (format === 'mp3') {
    args.push('-c:a', 'libmp3lame', '-b:a', '192k');
  } else {
    args.push('-c:a', 'pcm_s16le');
  }
  args.push(outputPath);

  await runFfmpeg(args);
  return outputPath;
}

/**
 * Mixes a voice track with background music using FFmpeg `sidechaincompress` auto-ducking.
 */
export async function mixVoiceWithAutoDucking(opts: {
  voicePath: string;
  musicPath: string;
  musicVolume: number;
  duckAmount?: number; // 0.2 (soft) to 0.9 (strong)
  outputMp3Path: string;
}): Promise<void> {
  const safeVol = Math.max(0.05, Math.min(0.95, Number(opts.musicVolume) || 0.24)).toFixed(3);
  const ratio = (2 + Math.max(0.1, Math.min(1, Number(opts.duckAmount) || 0.65)) * 7).toFixed(1);
  const filter = [
    `[0:a]asplit=2[v_sc][v_mix]`,
    `[1:a]volume=${safeVol}[m_lvl]`,
    `[m_lvl][v_sc]sidechaincompress=threshold=0.018:ratio=${ratio}:attack=25:release=360[m_ducked]`,
    `[v_mix][m_ducked]amix=inputs=2:duration=first:dropout_transition=2:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=10[out]`,
  ].join(';');

  await runFfmpeg([
    '-y',
    '-i',
    opts.voicePath,
    '-stream_loop',
    '-1',
    '-i',
    opts.musicPath,
    '-filter_complex',
    filter,
    '-map',
    '[out]',
    '-ar',
    '44100',
    '-ac',
    '2',
    '-c:a',
    'libmp3lame',
    '-b:a',
    '192k',
    opts.outputMp3Path,
  ]);
}

function formatAssTime(sec: number): string {
  const safe = Math.max(0, sec);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const cs = Math.floor((safe - Math.floor(safe)) * 100);
  return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function escapeAssText(raw: string): string {
  return String(raw || '')
    .replace(/\\/g, '')
    .replace(/[{}]/g, '')
    .replace(/\r?\n/g, ' ')
    .trim();
}

/**
 * Generates word-by-word karaoke animated ASS subtitles tailored for 1080×1920 vertical Shorts/Reels.
 */
export function buildShortsAnimatedAss(
  segments: Array<{ start: number; end: number; text: string }>,
  clipStartSec: number,
  clipEndSec: number,
  styleId: ShortsStyleId,
): string {
  const styleLine =
    styleId === 'clean_minimal'
      ? 'Style: Main,Noto Sans Georgian,68,&H00FFFFFF,&H00B4DCE8,&H00000000,&H64000000,1,0,0,0,100,100,0,0,1,3,2,2,70,70,420,1'
      : styleId === 'cinema_box'
        ? 'Style: Main,Noto Sans Georgian,64,&H00F4D794,&H00FFFFFF,&H00120D08,&HC0090B12,1,0,0,0,100,100,0,0,3,16,0,2,80,80,430,1'
        : // hormozi_gold: bold white words turning vibrant VIP gold as spoken
          'Style: Main,Noto Sans Georgian,76,&H0053A8D4,&H00FFFFFF,&H00080A10,&H80000000,1,0,0,0,100,100,0,0,1,6,3,2,65,65,460,1';

  const header = [
    '[Script Info]',
    'ScriptType: v4.00+',
    'PlayResX: 1080',
    'PlayResY: 1920',
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    styleLine,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  const events: string[] = [];
  for (const seg of segments) {
    if (seg.end <= clipStartSec || seg.start >= clipEndSec) continue;
    const relStart = Math.max(0, seg.start - clipStartSec);
    const relEnd = Math.min(clipEndSec - clipStartSec, seg.end - clipStartSec);
    const durSec = relEnd - relStart;
    if (durSec <= 0.15) continue;

    const clean = escapeAssText(seg.text);
    if (!clean) continue;
    const words = clean.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    // Group into punchy 3-5 word chunks for Shorts readability
    const chunkSize = styleId === 'hormozi_gold' ? 3 : 5;
    const totalWeight = words.reduce((acc, w) => acc + Math.max(2, w.length), 0) || 1;
    let cursor = relStart;

    for (let i = 0; i < words.length; i += chunkSize) {
      const chunk = words.slice(i, i + chunkSize);
      const chunkWeight = chunk.reduce((acc, w) => acc + Math.max(2, w.length), 0);
      const chunkDur = durSec * (chunkWeight / totalWeight);
      const chunkEnd = Math.min(relEnd, cursor + chunkDur);

      const karaokeWords = chunk.map((w) => {
        const wWeight = Math.max(2, w.length);
        const cs = Math.max(6, Math.round((chunkDur * (wWeight / chunkWeight)) * 100));
        return `{\\kf${cs}}${w}`;
      });

      const pop = styleId === 'hormozi_gold' ? '{\\fscx92\\fscy92\\t(0,90,\\fscx106\\fscy106)\\t(90,170,\\fscx100\\fscy100)}' : '';
      events.push(
        `Dialogue: 0,${formatAssTime(cursor)},${formatAssTime(chunkEnd)},Main,,0,0,0,,${pop}${karaokeWords.join(' ')}`,
      );
      cursor = chunkEnd;
    }
  }

  return [...header, ...events].join('\n');
}

/**
 * Exports a vertical 1080×1920 9:16 Reels/Shorts/TikTok MP4 with blurred studio backdrop,
 * crisp centered video foreground, and burned-in animated karaoke ASS subtitles.
 */
export async function exportVerticalShortMp4(opts: {
  sourceMp4Path: string;
  startSec: number;
  endSec: number;
  segments: Array<{ start: number; end: number; text: string }>;
  styleId: ShortsStyleId;
  layoutMode: 'blur_fill' | 'center_crop';
  outputMp4Path: string;
  outputAssPath: string;
}): Promise<void> {
  const safeStart = Math.max(0, Number(opts.startSec) || 0);
  const safeEnd = Math.max(safeStart + 1, Number(opts.endSec) || safeStart + 15);
  const clipDur = Math.min(180, safeEnd - safeStart);

  const assText = buildShortsAnimatedAss(opts.segments, safeStart, safeStart + clipDur, opts.styleId);
  fs.writeFileSync(opts.outputAssPath, assText, 'utf8');

  const fontsDir = fs.existsSync('/usr/share/fonts/truetype/noto')
    ? ':fontsdir=/usr/share/fonts/truetype/noto'
    : '';
  const escapedAss = escapeFfmpegFilterPath(opts.outputAssPath);

  const filterComplex =
    opts.layoutMode === 'center_crop'
      ? `[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,ass='${escapedAss}'${fontsDir}[vout]`
      : [
          `[0:v]split=2[bg][fg]`,
          `[bg]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=24:6,eq=brightness=-0.12:saturation=0.9[bg_blur]`,
          `[fg]scale=1080:1920:force_original_aspect_ratio=decrease[fg_fit]`,
          `[bg_blur][fg_fit]overlay=(W-w)/2:(H-h)/2,ass='${escapedAss}'${fontsDir}[vout]`,
        ].join(';');

  await runFfmpeg([
    '-y',
    '-ss',
    safeStart.toFixed(2),
    '-t',
    clipDur.toFixed(2),
    '-i',
    opts.sourceMp4Path,
    '-filter_complex',
    filterComplex,
    '-map',
    '[vout]',
    '-map',
    '0:a?',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-profile:v',
    'high',
    '-level',
    '4.1',
    '-tag:v',
    'avc1',
    '-preset',
    'veryfast',
    '-crf',
    '21',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    '44100',
    '-ac',
    '2',
    '-movflags',
    '+faststart',
    opts.outputMp4Path,
  ]);

  if (!fs.existsSync(opts.outputMp4Path) || fs.statSync(opts.outputMp4Path).size <= 4096) {
    throw new Error('9:16 ვერტიკალური ვიდეოს ექსპორტი ვერ მოხერხდა.');
  }
}

/**
 * Honest external Lip-Sync submission (Sync Labs API). Never fakes output when keys are absent.
 */
export async function submitSyncLabsLipSync(opts: {
  videoUrl: string;
  audioUrl: string;
}): Promise<{ id: string; status: string; provider: 'synclabs' }> {
  const apiKey = (process.env.SYNCLABS_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error(
      'სრული ავტო-ლიფსინკისთვის საჭიროა SYNCLABS_API_KEY სერვერზე (Settings → Secrets). სიმულირებული შედეგი არ ბრუნდება.',
    );
  }
  const safeVideo = await validateExternalUrl(opts.videoUrl);
  const safeAudio = await validateExternalUrl(opts.audioUrl);

  const res = await fetch('https://api.sync.so/v2/generate', {
    method: 'POST',
    signal: AbortSignal.timeout(25_000),
    headers: {
      'x-api-key': apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'lipsync-2',
      input: [
        { type: 'video', url: safeVideo.toString() },
        { type: 'audio', url: safeAudio.toString() },
      ],
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Sync Labs Lip-Sync API შეცდომა (HTTP ${res.status}): ${text.slice(0, 160)}`);
  }
  const data = (await res.json()) as { id?: string; status?: string };
  return {
    id: String(data.id || ''),
    status: String(data.status || 'PENDING'),
    provider: 'synclabs',
  };
}

/**
 * Extracts a bounded slice [startSec, startSec + durationSec] from any audio/video source
 * into 44.1kHz stereo PCM WAV, optionally applying Mid-Side/notch vocal suppression.
 */
export async function extractAudioClipToStereo44kWav(opts: {
  inputPath: string;
  outWavPath: string;
  startSec: number;
  durationSec: number;
  applyVocalSuppression?: boolean;
  audioChannels?: number;
  vocalSuppression?: number;
}): Promise<void> {
  const safeStart = Math.max(0, Number(opts.startSec) || 0);
  const safeDur = Math.max(2, Math.min(20, Number(opts.durationSec) || 10));
  const filters: string[] = [];

  if (opts.applyVocalSuppression) {
    const clampedMid = Math.max(0.01, Math.min(0.25, Number(opts.vocalSuppression) || 0.04));
    const channels = Number(opts.audioChannels) || 2;
    filters.push(
      channels >= 2
        ? `stereotools=mlev=${clampedMid.toFixed(3)}:slev=1.18,equalizer=f=1000:t=q:w=1.2:g=-4,equalizer=f=2400:t=q:w=1.4:g=-4,lowpass=f=14000,highpass=f=60`
        : `equalizer=f=500:t=q:w=1.0:g=-8,equalizer=f=1200:t=q:w=1.1:g=-11,equalizer=f=2500:t=q:w=1.2:g=-9,volume=0.65,lowpass=f=14000,highpass=f=60`,
    );
  }

  filters.push('apad', `atrim=0:${safeDur.toFixed(3)}`, 'aresample=44100');

  await runFfmpeg([
    '-y',
    '-ss',
    safeStart.toFixed(3),
    '-t',
    (safeDur + 0.5).toFixed(3),
    '-i',
    opts.inputPath,
    '-vn',
    '-af',
    filters.join(','),
    '-ar',
    '44100',
    '-ac',
    '2',
    '-c:a',
    'pcm_s16le',
    opts.outWavPath,
  ]);
}

/**
 * Places 0..N short speech clips at exact relative offsets onto a silent stereo 44.1kHz canvas
 * of `durationSec` seconds for fast 10-second live mix auditioning.
 */
export async function composeClipVoiceCanvasWav(opts: {
  clips: Array<{ wavPath: string; offsetSec: number }>;
  durationSec: number;
  outWavPath: string;
}): Promise<void> {
  const safeDur = Math.max(2, Math.min(20, Number(opts.durationSec) || 10));
  const validClips = opts.clips.filter((c) => fs.existsSync(c.wavPath));

  if (validClips.length === 0) {
    await runFfmpeg([
      '-y',
      '-f',
      'lavfi',
      '-i',
      `anullsrc=channel_layout=stereo:sample_rate=44100`,
      '-t',
      safeDur.toFixed(3),
      '-ar',
      '44100',
      '-ac',
      '2',
      '-c:a',
      'pcm_s16le',
      opts.outWavPath,
    ]);
    return;
  }

  const args: string[] = [
    '-y',
    '-f',
    'lavfi',
    '-t',
    safeDur.toFixed(3),
    '-i',
    'anullsrc=channel_layout=stereo:sample_rate=44100',
  ];
  const filterParts: string[] = [];
  const mixInputs: string[] = ['[0:a]'];

  validClips.forEach((clip, idx) => {
    const inputIdx = idx + 1;
    args.push('-i', clip.wavPath);
    const delayMs = Math.max(0, Math.round((Number(clip.offsetSec) || 0) * 1000));
    const label = `[c${idx}]`;
    filterParts.push(
      `[${inputIdx}:a]aformat=sample_rates=44100:channel_layouts=stereo,adelay=${delayMs}|${delayMs}${label}`,
    );
    mixInputs.push(label);
  });

  filterParts.push(
    `${mixInputs.join('')}amix=inputs=${mixInputs.length}:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95,atrim=0:${safeDur.toFixed(3)}[vout]`,
  );

  args.push(
    '-filter_complex',
    filterParts.join(';'),
    '-map',
    '[vout]',
    '-ar',
    '44100',
    '-ac',
    '2',
    '-c:a',
    'pcm_s16le',
    opts.outWavPath,
  );

  await runFfmpeg(args);
}

/**
 * Renders a fast 192kbps MP3 mix preview matching the exact sidechain ducking and mastering chain
 * used in full video/audio rendering.
 */
export async function mixPreviewAudioToMp3(opts: {
  voiceWavPath: string;
  bgWavPath?: string;
  musicVolume: number;
  masteringPreset?: MasteringPresetId;
  durationSec: number;
  outMp3Path: string;
}): Promise<void> {
  const safeDur = Math.max(2, Math.min(20, Number(opts.durationSec) || 10));
  const masterChain = buildMasteringFilterChain(opts.masteringPreset);
  const masterSuffix = masterChain ? `,${masterChain}` : '';
  const hasBg = Boolean(opts.bgWavPath && fs.existsSync(opts.bgWavPath));

  const args: string[] = ['-y', '-i', opts.voiceWavPath];
  if (hasBg && opts.bgWavPath) {
    args.push('-i', opts.bgWavPath);
    const vol = Math.max(0.02, Math.min(1.0, Number(opts.musicVolume) || 0.55)).toFixed(3);
    const filterComplex = [
      `[0:a]asplit=2[voice_sc][voice_mix]`,
      `[1:a]volume=${vol}[bg_lvl]`,
      `[bg_lvl][voice_sc]sidechaincompress=threshold=0.02:ratio=5:attack=25:release=300[bg_ducked]`,
      `[voice_mix][bg_ducked]amix=inputs=2:duration=first:dropout_transition=2:normalize=0${masterSuffix},atrim=0:${safeDur.toFixed(3)}[aout]`,
    ].join(';');
    args.push('-filter_complex', filterComplex, '-map', '[aout]');
  } else if (masterChain) {
    args.push('-filter_complex', `[0:a]${masterChain},atrim=0:${safeDur.toFixed(3)}[aout]`, '-map', '[aout]');
  } else {
    args.push('-t', safeDur.toFixed(3));
  }

  args.push('-ar', '44100', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '192k', opts.outMp3Path);
  await runFfmpeg(args);

  if (!fs.existsSync(opts.outMp3Path) || fs.statSync(opts.outMp3Path).size <= 1024) {
    throw new Error('მიქსის წინასწარი მოსმენის აწყობა ვერ მოხერხდა.');
  }
}

/**
 * Applies optional corner watermark logo overlay (PNG/JPG/WebP with configurable opacity & scale)
 * and seamlessly concatenates optional Intro and/or Outro video clips normalized to the main video's
 * resolution, pixel format, and 44.1 kHz stereo audio.
 */
export async function applyVideoBrandingAndClips(opts: {
  mainMp4Path: string;
  outputMp4Path: string;
  workDir: string;
  watermarkPath?: string;
  watermarkPosition?: WatermarkPosition;
  watermarkOpacity?: number;
  watermarkScale?: number;
  introVideoPath?: string;
  outroVideoPath?: string;
  onLog?: (msg: string) => void;
}): Promise<void> {
  const hasWatermark = Boolean(opts.watermarkPath && fs.existsSync(opts.watermarkPath));
  const hasIntro = Boolean(opts.introVideoPath && fs.existsSync(opts.introVideoPath));
  const hasOutro = Boolean(opts.outroVideoPath && fs.existsSync(opts.outroVideoPath));

  if (!hasWatermark && !hasIntro && !hasOutro) {
    if (opts.mainMp4Path !== opts.outputMp4Path) {
      fs.copyFileSync(opts.mainMp4Path, opts.outputMp4Path);
    }
    return;
  }

  const mainProbe = await probeMedia(opts.mainMp4Path);
  const targetW = Math.max(320, Math.round((mainProbe.width || 1280) / 2) * 2);
  const targetH = Math.max(240, Math.round((mainProbe.height || 720) / 2) * 2);

  const stamp = `brand_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const tmpDir = resolveSafeChildPath(opts.workDir, stamp);
  fs.mkdirSync(tmpDir, { recursive: true });

  try {
    let workingMain = opts.mainMp4Path;

    // 1. Apply corner watermark logo overlay onto the main video
    if (hasWatermark && opts.watermarkPath) {
      opts.onLog?.('ბრენდინგი: არხის ლოგოს (Watermark) დადება ვიდეოზე...');
      const watermarkedMp4 = resolveSafeChildPath(tmpDir, 'watermarked_main.mp4');
      const opacity = Math.max(0.2, Math.min(1.0, Number(opts.watermarkOpacity ?? 0.85)));
      const scaleRatio = Math.max(0.06, Math.min(0.28, Number(opts.watermarkScale ?? 0.14)));
      const logoW = Math.max(48, Math.round((targetW * scaleRatio) / 2) * 2);
      const margin = Math.max(16, Math.round(Math.min(targetW, targetH) * 0.03));

      const pos = opts.watermarkPosition || 'top_right';
      const overlayExpr =
        pos === 'top_left'
          ? `${margin}:${margin}`
          : pos === 'bottom_left'
            ? `${margin}:main_h-overlay_h-${margin}`
            : pos === 'bottom_right'
              ? `main_w-overlay_w-${margin}:main_h-overlay_h-${margin}`
              : `main_w-overlay_w-${margin}:${margin}`;

      const filterComplex = [
        `[1:v]scale=${logoW}:-1,format=rgba,colorchannelmixer=aa=${opacity.toFixed(2)}[wm]`,
        `[0:v][wm]overlay=${overlayExpr}:shortest=1[vout]`,
      ].join(';');

      await runFfmpeg([
        '-y',
        '-i',
        workingMain,
        '-i',
        opts.watermarkPath,
        '-filter_complex',
        filterComplex,
        '-map',
        '[vout]',
        '-map',
        '0:a?',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-profile:v',
        'high',
        '-level',
        '4.1',
        '-tag:v',
        'avc1',
        '-preset',
        'veryfast',
        '-crf',
        '20',
        '-c:a',
        'copy',
        '-movflags',
        '+faststart',
        watermarkedMp4,
      ]);
      workingMain = watermarkedMp4;
    }

    // 2. Concatenate optional Intro + Main + Outro with normalized video/audio streams
    if (hasIntro || hasOutro) {
      opts.onLog?.(
        `ბრენდინგი: ${hasIntro ? 'ინტრო + ' : ''}მთავარი ვიდეო${hasOutro ? ' + აუტრო' : ''} გაერთიანება...`,
      );
      const rawClips: string[] = [];
      if (hasIntro && opts.introVideoPath) rawClips.push(opts.introVideoPath);
      rawClips.push(workingMain);
      if (hasOutro && opts.outroVideoPath) rawClips.push(opts.outroVideoPath);

      const args: string[] = ['-y'];
      const filterParts: string[] = [];
      const concatInputs: string[] = [];

      for (let idx = 0; idx < rawClips.length; idx++) {
        const clipPath = rawClips[idx];
        const p = await probeMedia(clipPath);
        const clipDur = Math.max(0.5, p.duration || 3);
        args.push('-i', clipPath);

        filterParts.push(
          `[${idx}:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=30,format=yuv420p[v${idx}]`,
        );

        if (p.hasAudio) {
          filterParts.push(
            `[${idx}:a]aresample=44100,aformat=sample_rates=44100:channel_layouts=stereo[a${idx}]`,
          );
        } else {
          filterParts.push(
            `anullsrc=channel_layout=stereo:sample_rate=44100,atrim=0:${clipDur.toFixed(3)}[a${idx}]`,
          );
        }
        concatInputs.push(`[v${idx}][a${idx}]`);
      }

      filterParts.push(
        `${concatInputs.join('')}concat=n=${rawClips.length}:v=1:a=1[vfinal][afinal]`,
      );

      args.push(
        '-filter_complex',
        filterParts.join(';'),
        '-map',
        '[vfinal]',
        '-map',
        '[afinal]',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-profile:v',
        'high',
        '-level',
        '4.1',
        '-tag:v',
        'avc1',
        '-preset',
        'veryfast',
        '-crf',
        '20',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-ar',
        '44100',
        '-ac',
        '2',
        '-movflags',
        '+faststart',
        opts.outputMp4Path,
      );

      await runFfmpeg(args);
    } else if (workingMain !== opts.outputMp4Path) {
      fs.copyFileSync(workingMain, opts.outputMp4Path);
    }

    if (!fs.existsSync(opts.outputMp4Path) || fs.statSync(opts.outputMp4Path).size <= 4096) {
      throw new Error('ბრენდირებული MP4 ვიდეოს აწყობა ვერ მოხერხდა.');
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}






