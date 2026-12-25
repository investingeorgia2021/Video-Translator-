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
  getTargetLanguageSpec,
  getVoiceProfileSpec,
  type TargetLanguageCode,
  type VoiceProfileId,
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
      pix_fmt?: string;
      channels?: number;
      width?: number;
      height?: number;
      duration?: string;
    }>;
  };

  const streams = parsed.streams || [];
  const videoStream = streams.find((s) => s.codec_type === 'video');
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
): string[] {
  const filters: string[] = [];
  const spec = voiceProfile ? getVoiceProfileSpec(voiceProfile) : null;
  const formantShift = spec ? spec.formantShift : 1.0;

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

  if (spec && spec.eqFilter) {
    filters.push(spec.eqFilter);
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
): Promise<void> {
  const filters = buildCharacterVoiceFilterChain(voiceProfile, factor, volumeGain);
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
): Promise<void> {
  if (!voiceProfile) {
    fs.copyFileSync(inMp3Path, outMp3Path);
    return;
  }
  const filters = buildCharacterVoiceFilterChain(voiceProfile, 1.0, 1.0);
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
  onLog?: (msg: string) => void;
}

export interface MuxResult {
  videoTranscoded: boolean;
  sourceVideoCodec: string;
  sourcePixFmt: string;
}

/**
 * Probes source video codec/pix_fmt and muxes into a universally browser-playable MP4
 * (using -c:v copy ONLY for H.264 yuv420p, otherwise re-encoding to libx264 high@4.1 yuv420p),
 * locking audio duration to exact videoDuration, omitting mov_text for mobile compatibility,
 * and writing +faststart.
 */
export async function mixAndMuxFinalVideo(opts: MuxOptions): Promise<MuxResult> {
  const langSpec = getTargetLanguageSpec(opts.targetLang);
  const probe = await probeMedia(opts.sourceVideoPath);
  const canCopyVideo = probe.videoCodec === 'h264' && probe.videoPixFmt === 'yuv420p';
  const targetDuration = Math.max(0, Number(opts.videoDuration || probe.duration || 0));

  if (opts.onLog) {
    opts.onLog(
      canCopyVideo
        ? `ვიდეო ნაკადი თავსებადია (H.264 / yuv420p) — გამოიყენება 100% უდანაკარგო კოპირება.`
        : `აღმოჩნდა არა-უნივერსალური კოდეკი (${probe.videoCodec || 'unknown'} / ${probe.videoPixFmt || 'unknown'}) — მიმდინარეობს ბრაუზერისთვის ოპტიმიზებული H.264 (yuv420p) კოდირება...`,
    );
  }

  const args: string[] = ['-y', '-i', opts.sourceVideoPath, '-i', opts.georgianWavPath];
  const hasBg = Boolean(opts.bgWavPath && fs.existsSync(opts.bgWavPath));

  if (hasBg && opts.bgWavPath) {
    args.push('-i', opts.bgWavPath);
  }

  const padTail = targetDuration > 0 ? ',apad' : '';

  if (hasBg) {
    const vol = Math.max(0.05, Math.min(1.0, Number(opts.musicVolume) || 0.55)).toFixed(3);
    // Sidechain ducking: voice controls compressor on background music so music dips during speech
    const filterComplex = [
      `[1:a]asplit=2[voice_sc][voice_mix]`,
      `[2:a]volume=${vol}[bg_lvl]`,
      `[bg_lvl][voice_sc]sidechaincompress=threshold=0.02:ratio=5:attack=25:release=300[bg_ducked]`,
      `[voice_mix][bg_ducked]amix=inputs=2:duration=first:dropout_transition=2:normalize=0${padTail}[aout]`,
    ].join(';');

    args.push('-filter_complex', filterComplex, '-map', '0:v:0', '-map', '[aout]');
  } else if (targetDuration > 0) {
    args.push('-filter_complex', '[1:a]apad[aout]', '-map', '0:v:0', '-map', '[aout]');
  } else {
    args.push('-map', '0:v:0', '-map', '1:a:0');
  }

  if (canCopyVideo) {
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

  await runFfmpeg(args);

  if (!fs.existsSync(opts.outputMp4Path) || fs.statSync(opts.outputMp4Path).size <= 4096) {
    throw new Error('საბოლოო MP4 ფაილი ვერ აიწყო ან დაზიანებულია (ზომა < 4 KB).');
  }

  return {
    videoTranscoded: !canCopyVideo,
    sourceVideoCodec: probe.videoCodec || 'unknown',
    sourcePixFmt: probe.videoPixFmt || 'unknown',
  };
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

