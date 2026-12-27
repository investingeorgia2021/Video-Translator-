import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { ReviewComment, ReviewPackage } from '../src/shared/dubsync.ts';
import { JOBS_ROOT } from './jobs.ts';
import { resolveSafeChildPath } from './security.ts';

const SHARES_ROOT = path.join(JOBS_ROOT, 'shares');
const TOKEN_REGEX = /^[a-f0-9]{16,40}$/i;

function ensureSharesRoot(): void {
  if (!fs.existsSync(SHARES_ROOT)) {
    fs.mkdirSync(SHARES_ROOT, { recursive: true });
  }
}

export function isValidShareToken(token: string): boolean {
  return TOKEN_REGEX.test(token);
}

function getSharePath(token: string): string {
  if (!isValidShareToken(token)) {
    throw new Error('არასწორი გაზიარების ბმულის კოდი.');
  }
  ensureSharesRoot();
  return resolveSafeChildPath(SHARES_ROOT, `${token}.json`);
}

export function createSharePackage(params: {
  jobId: string;
  title: string;
  durationSec: number;
  hasMp4: boolean;
  hasMp3: boolean;
  hasMixMp3: boolean;
  hasOriginalAudio: boolean;
  segments: Array<{ id: number; start: number; end: number; text: string }>;
  mode: 'share' | 'review';
}): ReviewPackage {
  ensureSharesRoot();
  const token = crypto.randomBytes(12).toString('hex');
  const pkg: ReviewPackage = {
    token,
    jobId: params.jobId,
    title: String(params.title || 'DubSync პროექტი').trim().slice(0, 120),
    durationSec: Math.max(0, Number(params.durationSec) || 0),
    hasMp4: Boolean(params.hasMp4),
    hasMp3: Boolean(params.hasMp3),
    hasMixMp3: Boolean(params.hasMixMp3),
    hasOriginalAudio: Boolean(params.hasOriginalAudio),
    segments: params.segments.slice(0, 400).map((s) => ({
      id: Number(s.id) || 0,
      start: Number(s.start) || 0,
      end: Number(s.end) || 0,
      text: String(s.text || '').slice(0, 400),
    })),
    comments: [],
    createdAtMs: Date.now(),
    mode: params.mode === 'review' ? 'review' : 'share',
  };
  fs.writeFileSync(getSharePath(token), JSON.stringify(pkg, null, 2), 'utf8');
  return pkg;
}

export function getSharePackage(token: string): ReviewPackage | null {
  if (!isValidShareToken(token)) return null;
  const filePath = getSharePath(token);
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as ReviewPackage;
  } catch {
    return null;
  }
}

export function addReviewComment(
  token: string,
  input: { author: string; timeSec: number; text: string },
): ReviewPackage {
  const pkg = getSharePackage(token);
  if (!pkg) throw new Error('შეთანხმების გვერდი ვერ მოიძებნა ან ვადა გაუვიდა.');
  const cleanText = String(input.text || '').trim().slice(0, 500);
  if (!cleanText) throw new Error('კომენტარის ტექსტი ცარიელია.');
  const cleanAuthor = String(input.author || 'დამკვეთი').trim().slice(0, 60) || 'დამკვეთი';
  const timeSec = Math.max(0, Math.min(pkg.durationSec || 86400, Number(input.timeSec) || 0));

  const comment: ReviewComment = {
    id: crypto.randomBytes(6).toString('hex'),
    author: cleanAuthor,
    timeSec: Number(timeSec.toFixed(2)),
    text: cleanText,
    resolved: false,
    createdAtMs: Date.now(),
  };
  pkg.comments.push(comment);
  pkg.comments.sort((a, b) => a.timeSec - b.timeSec || a.createdAtMs - b.createdAtMs);
  if (pkg.comments.length > 200) {
    pkg.comments = pkg.comments.slice(-200);
  }
  fs.writeFileSync(getSharePath(token), JSON.stringify(pkg, null, 2), 'utf8');
  return pkg;
}

export function toggleReviewCommentResolved(
  token: string,
  commentId: string,
  resolved: boolean,
): ReviewPackage {
  const pkg = getSharePackage(token);
  if (!pkg) throw new Error('შეთანხმების გვერდი ვერ მოიძებნა.');
  const target = pkg.comments.find((c) => c.id === commentId);
  if (!target) throw new Error('კომენტარი ვერ მოიძებნა.');
  target.resolved = Boolean(resolved);
  fs.writeFileSync(getSharePath(token), JSON.stringify(pkg, null, 2), 'utf8');
  return pkg;
}
