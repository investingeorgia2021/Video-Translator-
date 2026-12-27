import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { isSafeJobId, resolveSafeChildPath } from './security.ts';

export const CHUNKED_MAX_TOTAL_BYTES = 500 * 1024 * 1024; // 500 MiB max
export const CHUNKED_MIN_CHUNK_BYTES = 64 * 1024; // 64 KiB min
export const CHUNKED_MAX_CHUNK_BYTES = 16 * 1024 * 1024; // 16 MiB max (client sends 4 MiB)
export const CHUNKED_DEFAULT_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MiB default
const MAX_ACTIVE_UPLOAD_SESSIONS = 24;
const UPLOAD_SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

export type ChunkedUploadKind = 'video' | 'bg_audio' | 'audio_source';

interface UploadSession {
  id: string;
  kind: ChunkedUploadKind;
  filename: string;
  mimeType: string;
  ext: string;
  totalSize: number;
  chunkSize: number;
  totalChunks: number;
  partsDir: string;
  receivedChunkSizes: Map<number, number>;
  receivedBytes: number;
  status: 'uploading' | 'completed';
  assembledPath?: string;
  createdAt: number;
  updatedAt: number;
}

const sessions = new Map<string, UploadSession>();

let jobsRootRef = '/tmp/dubsync_jobs';

export function setChunkedUploadsRoot(jobsRoot: string): void {
  jobsRootRef = jobsRoot;
  ensureChunkedUploadsDirs();
}

export function ensureChunkedUploadsDirs(): void {
  fs.mkdirSync(path.join(jobsRootRef, 'uploads'), { recursive: true });
  fs.mkdirSync(path.join(jobsRootRef, 'chunked'), { recursive: true });
}

function sanitizeExtension(filename: string, kind: ChunkedUploadKind): string {
  const rawExt = path.extname(filename || '').toLowerCase();
  const cleaned = rawExt.replace(/[^a-z0-9.]/g, '');
  if (cleaned && cleaned.startsWith('.') && cleaned.length <= 10) {
    return cleaned;
  }
  return kind === 'bg_audio' || kind === 'audio_source' ? '.mp3' : '.mp4';
}

function sanitizeDisplayFilename(filename: string, fallbackExt: string): string {
  const base = path.basename(String(filename || '')).trim();
  const cleaned = base.replace(/[\r\n\t\0]/g, '_').slice(0, 180);
  return cleaned || `upload${fallbackExt}`;
}

function evictExpiredIfNeeded(): void {
  const cutoff = Date.now() - UPLOAD_SESSION_TTL_MS;
  cleanupExpiredChunkedUploads(cutoff);
}

export function createChunkedUploadSession(params: {
  filename: string;
  mimeType?: string;
  totalSize: number;
  chunkSize?: number;
  kind?: ChunkedUploadKind;
}): {
  uploadId: string;
  chunkSize: number;
  totalChunks: number;
  maxTotalBytes: number;
} {
  ensureChunkedUploadsDirs();
  evictExpiredIfNeeded();

  if (sessions.size >= MAX_ACTIVE_UPLOAD_SESSIONS) {
    throw new Error('სერვერზე ამჟამად ძალიან ბევრი აქტიური ატვირთვაა. გთხოვთ სცადოთ რამდენიმე წამში.');
  }

  const kind: ChunkedUploadKind =
    params.kind === 'bg_audio'
      ? 'bg_audio'
      : params.kind === 'audio_source'
        ? 'audio_source'
        : 'video';
  const totalSize = Number(params.totalSize);
  if (!Number.isFinite(totalSize) || totalSize <= 0 || !Number.isInteger(totalSize)) {
    throw new Error('ფაილის ზომა არასწორია.');
  }
  if (totalSize > CHUNKED_MAX_TOTAL_BYTES) {
    throw new Error(
      `ფაილი ძალიან დიდია (${(totalSize / (1024 * 1024)).toFixed(1)} მბ). მაქსიმალური დასაშვები ზომაა ${Math.round(CHUNKED_MAX_TOTAL_BYTES / (1024 * 1024))} მბ.`,
    );
  }

  const rawChunkSize = Number(params.chunkSize || CHUNKED_DEFAULT_CHUNK_BYTES);
  const chunkSize = Math.min(
    CHUNKED_MAX_CHUNK_BYTES,
    Math.max(CHUNKED_MIN_CHUNK_BYTES, Number.isFinite(rawChunkSize) ? Math.floor(rawChunkSize) : CHUNKED_DEFAULT_CHUNK_BYTES),
  );
  const totalChunks = Math.max(1, Math.ceil(totalSize / chunkSize));

  const uploadId = crypto.randomUUID();
  const ext = sanitizeExtension(params.filename, kind);
  const filename = sanitizeDisplayFilename(params.filename, ext);
  const partsDir = resolveSafeChildPath(path.join(jobsRootRef, 'chunked'), uploadId);
  fs.mkdirSync(partsDir, { recursive: true });

  const now = Date.now();
  const session: UploadSession = {
    id: uploadId,
    kind,
    filename,
    mimeType: String(params.mimeType || 'application/octet-stream').slice(0, 120),
    ext,
    totalSize,
    chunkSize,
    totalChunks,
    partsDir,
    receivedChunkSizes: new Map(),
    receivedBytes: 0,
    status: 'uploading',
    createdAt: now,
    updatedAt: now,
  };

  sessions.set(uploadId, session);

  return {
    uploadId,
    chunkSize,
    totalChunks,
    maxTotalBytes: CHUNKED_MAX_TOTAL_BYTES,
  };
}

export function writeChunkPart(
  uploadId: string,
  chunkIndex: number,
  data: Buffer,
): {
  ok: true;
  uploadId: string;
  chunkIndex: number;
  receivedChunks: number;
  totalChunks: number;
  receivedBytes: number;
  totalSize: number;
} {
  if (!isSafeJobId(uploadId)) {
    throw new Error('ატვირთვის იდენტიფიკატორი არასწორია.');
  }
  const session = sessions.get(uploadId);
  if (!session) {
    throw new Error('ატვირთვის სესია ვერ მოიძებნა ან ვადა გაუვიდა.');
  }
  if (session.status !== 'uploading') {
    throw new Error('ატვირთვის სესია უკვე დასრულებულია.');
  }
  if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= session.totalChunks) {
    throw new Error('ფაილის ნაწილის ინდექსი არასწორია.');
  }
  if (!Buffer.isBuffer(data) || data.byteLength === 0) {
    throw new Error('მიღებული ფაილის ნაწილი ცარიელია.');
  }
  if (data.byteLength > CHUNKED_MAX_CHUNK_BYTES) {
    throw new Error('ფაილის ნაწილი აღემატება დასაშვებ ლიმიტს.');
  }

  const prevSize = session.receivedChunkSizes.get(chunkIndex) ?? 0;
  const projectedTotal = session.receivedBytes - prevSize + data.byteLength;
  if (projectedTotal > session.totalSize) {
    throw new Error('ატვირთული მონაცემების ზომა აღემატება გამოცხადებულ ფაილის ზომას.');
  }

  fs.mkdirSync(session.partsDir, { recursive: true });
  const partPath = resolveSafeChildPath(session.partsDir, `part_${String(chunkIndex).padStart(5, '0')}.bin`);
  const tmpPath = resolveSafeChildPath(session.partsDir, `part_${String(chunkIndex).padStart(5, '0')}.tmp`);
  fs.writeFileSync(tmpPath, data);
  fs.renameSync(tmpPath, partPath);

  session.receivedChunkSizes.set(chunkIndex, data.byteLength);
  session.receivedBytes = projectedTotal;
  session.updatedAt = Date.now();

  return {
    ok: true,
    uploadId: session.id,
    chunkIndex,
    receivedChunks: session.receivedChunkSizes.size,
    totalChunks: session.totalChunks,
    receivedBytes: session.receivedBytes,
    totalSize: session.totalSize,
  };
}

export async function finalizeChunkedUpload(uploadId: string): Promise<{
  ok: true;
  uploadId: string;
  filename: string;
  size: number;
  kind: ChunkedUploadKind;
}> {
  if (!isSafeJobId(uploadId)) {
    throw new Error('ატვირთვის იდენტიფიკატორი არასწორია.');
  }
  const session = sessions.get(uploadId);
  if (!session) {
    throw new Error('ატვირთვის სესია ვერ მოიძებნა ან ვადა გაუვიდა.');
  }
  if (session.status === 'completed' && session.assembledPath && fs.existsSync(session.assembledPath)) {
    return {
      ok: true,
      uploadId: session.id,
      filename: session.filename,
      size: session.totalSize,
      kind: session.kind,
    };
  }

  for (let i = 0; i < session.totalChunks; i++) {
    const partPath = resolveSafeChildPath(session.partsDir, `part_${String(i).padStart(5, '0')}.bin`);
    if (!fs.existsSync(partPath)) {
      throw new Error(`ატვირთვა არასრულია: აკლია ნაწილი #${i + 1}/${session.totalChunks}.`);
    }
  }

  ensureChunkedUploadsDirs();
  const uploadsDir = path.join(jobsRootRef, 'uploads');
  const finalPath = resolveSafeChildPath(uploadsDir, `chunked_${session.id}${session.ext}`);
  const tempAssembled = resolveSafeChildPath(uploadsDir, `chunked_${session.id}.assembling.tmp`);

  try {
    await new Promise<void>((resolve, reject) => {
      const ws = fs.createWriteStream(tempAssembled);
      ws.on('error', reject);

      const appendNext = (index: number) => {
        if (index >= session.totalChunks) {
          ws.end(() => resolve());
          return;
        }
        const partPath = resolveSafeChildPath(
          session.partsDir,
          `part_${String(index).padStart(5, '0')}.bin`,
        );
        const rs = fs.createReadStream(partPath);
        rs.on('error', (err) => {
          ws.destroy();
          reject(err);
        });
        rs.on('end', () => appendNext(index + 1));
        rs.pipe(ws, { end: false });
      };

      appendNext(0);
    });

    const stat = fs.statSync(tempAssembled);
    if (stat.size !== session.totalSize) {
      fs.rmSync(tempAssembled, { force: true });
      throw new Error(
        `ფაილის ზომა არ ემთხვევა (${stat.size} ბაიტი, მოსალოდნელი იყო ${session.totalSize}). სცადეთ თავიდან.`,
      );
    }

    fs.renameSync(tempAssembled, finalPath);
    fs.rmSync(session.partsDir, { recursive: true, force: true });

    session.assembledPath = finalPath;
    session.status = 'completed';
    session.updatedAt = Date.now();

    return {
      ok: true,
      uploadId: session.id,
      filename: session.filename,
      size: stat.size,
      kind: session.kind,
    };
  } catch (err) {
    fs.rmSync(tempAssembled, { force: true });
    throw err;
  }
}

export function consumeCompletedChunkedUpload(
  uploadId: string,
  expectedKind?: ChunkedUploadKind | ChunkedUploadKind[],
): {
  path: string;
  filename: string;
  ext: string;
  size: number;
  kind: ChunkedUploadKind;
} {
  if (!isSafeJobId(uploadId)) {
    throw new Error('ატვირთვის იდენტიფიკატორი არასწორია.');
  }
  const session = sessions.get(uploadId);
  if (!session || session.status !== 'completed' || !session.assembledPath) {
    throw new Error('ატვირთული ფაილი ვერ მოიძებნა ან ვადა გაუვიდა. გთხოვთ ატვირთოთ თავიდან.');
  }
  if (expectedKind) {
    const allowed = Array.isArray(expectedKind) ? expectedKind : [expectedKind];
    if (!allowed.includes(session.kind)) {
      throw new Error('ატვირთული ფაილის ტიპი არ შეესაბამება მოთხოვნილ ოპერაციას.');
    }
  }
  if (!fs.existsSync(session.assembledPath)) {
    sessions.delete(uploadId);
    throw new Error('ატვირთული ფაილი აღარ არსებობს სერვერზე. გთხოვთ ატვირთოთ თავიდან.');
  }

  sessions.delete(uploadId);
  return {
    path: session.assembledPath,
    filename: session.filename,
    ext: session.ext,
    size: session.totalSize,
    kind: session.kind,
  };
}

export function abortChunkedUpload(uploadId: string): boolean {
  if (!isSafeJobId(uploadId)) return false;
  const session = sessions.get(uploadId);
  if (!session) return false;
  sessions.delete(uploadId);
  try {
    fs.rmSync(session.partsDir, { recursive: true, force: true });
  } catch {
    // Ignore cleanup errors
  }
  if (session.assembledPath) {
    try {
      fs.rmSync(session.assembledPath, { force: true });
    } catch {
      // Ignore cleanup errors
    }
  }
  return true;
}

export function cleanupExpiredChunkedUploads(cutoffMs: number): void {
  for (const [id, session] of sessions.entries()) {
    if (session.updatedAt < cutoffMs) {
      sessions.delete(id);
      try {
        fs.rmSync(session.partsDir, { recursive: true, force: true });
      } catch {
        // Ignore
      }
      if (session.assembledPath) {
        try {
          fs.rmSync(session.assembledPath, { force: true });
        } catch {
          // Ignore
        }
      }
    }
  }

  const chunkedRoot = path.join(jobsRootRef, 'chunked');
  if (!fs.existsSync(chunkedRoot)) return;
  try {
    for (const entry of fs.readdirSync(chunkedRoot, { withFileTypes: true })) {
      const fullPath = resolveSafeChildPath(chunkedRoot, entry.name);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.mtimeMs < cutoffMs && !sessions.has(entry.name)) {
          fs.rmSync(fullPath, { recursive: true, force: true });
        }
      } catch {
        // Ignore
      }
    }
  } catch {
    // Ignore
  }
}
