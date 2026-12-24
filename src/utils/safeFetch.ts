/**
 * Safe API fetch helpers that read response text first, attach session cookies
 * (`credentials: 'include'`, `cache: 'no-store'`), detect hosting preview
 * `Cookie check` HTML interstitials, perform a silent automatic retry, and
 * notify the UI session recovery banner when third-party cookies are blocked.
 */

type SessionBlockedListener = (blocked: boolean) => void;

const sessionListeners = new Set<SessionBlockedListener>();
let sessionBlockedState = false;

export function getSessionBlocked(): boolean {
  return sessionBlockedState;
}

export function setSessionBlocked(blocked: boolean): void {
  if (sessionBlockedState === blocked) return;
  sessionBlockedState = blocked;
  for (const listener of sessionListeners) {
    try {
      listener(blocked);
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function subscribeSessionBlocked(listener: SessionBlockedListener): () => void {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

function getActiveUiLang(): 'ka' | 'en' | 'ru' {
  try {
    const saved = localStorage.getItem('dubsync_ui_lang');
    if (saved === 'en' || saved === 'ru' || saved === 'ka') return saved;
  } catch {
    // Ignore storage access restrictions
  }
  return 'ka';
}

export function getLocalizedSessionCheckMessage(lang: 'ka' | 'en' | 'ru' = getActiveUiLang()): string {
  if (lang === 'en') {
    return 'Preview session verification is required (Cookie check). Click "Verify & Retry" or open the studio in a full browser tab.';
  }
  if (lang === 'ru') {
    return 'Требуется подтверждение сессии превью (Cookie check). Нажмите «Проверить и продолжить» или откройте студию в полной вкладке.';
  }
  return 'პრევიუს სესიის გადამოწმებაა საჭირო (Cookie check). დააჭირეთ „სესიის შემოწმება და გაგრძელება“ ან გახსენით აპლიკაცია სრულ ჩანართში.';
}

export function isProxyCookieCheckHtml(raw: string): boolean {
  const lower = raw.slice(0, 4096).toLowerCase();
  if (!lower.trim()) return false;
  if (lower.includes('cookie check') || lower.includes('<title>cookie check')) {
    return true;
  }
  const looksLikeHtml =
    lower.includes('<!doctype html') ||
    lower.includes('<html') ||
    (lower.includes('<style') && lower.includes('color-scheme'));
  if (
    looksLikeHtml &&
    (lower.includes('cookie') ||
      lower.includes('accounts.google.com') ||
      lower.includes('gstatic.com') ||
      lower.includes('sign in') ||
      lower.includes('interstitial'))
  ) {
    return true;
  }
  return false;
}

function formatNonJsonHttpError(status: number, raw: string): string {
  if (isProxyCookieCheckHtml(raw)) {
    return getLocalizedSessionCheckMessage();
  }

  const snippet = raw
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);

  if (status === 413) {
    return 'ფაილი ძალიან დიდია სერვერის ლიმიტისთვის (413). სცადეთ უფრო პატარა/შეკუმშული MP4.';
  }
  if (status === 502 || status === 503 || status === 504) {
    return `სერვერი დროებით გადატვირთულია ან იტვირთება (HTTP ${status}). სცადეთ თავიდან რამდენიმე წამში.${snippet ? ` (${snippet})` : ''}`;
  }
  if (status === 404) {
    return `API მისამართი ვერ მოიძებნა (HTTP 404).${snippet ? ` (${snippet})` : ''}`;
  }
  return `სერვერმა JSON-ის ნაცვლად სხვა ფორმატის პასუხი დააბრუნა (HTTP ${status})${snippet ? `: ${snippet}` : '.'}`;
}

function tryParseJson(raw: string): { ok: true; value: unknown } | { ok: false } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false };
  try {
    return { ok: true, value: JSON.parse(trimmed) };
  } catch {
    return { ok: false };
  }
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

export class SessionCheckError extends HttpError {
  readonly isSessionCheck = true;
  constructor(message: string = getLocalizedSessionCheckMessage()) {
    super(401, message);
    this.name = 'SessionCheckError';
  }
}

export function isHttpStatus(err: unknown, status: number): boolean {
  return err instanceof HttpError && err.status === status;
}

export function isSessionCheckError(err: unknown): boolean {
  return err instanceof SessionCheckError || (err instanceof Error && err.name === 'SessionCheckError');
}

function buildApiFetchOptions(options?: RequestInit, expectJson = false): RequestInit {
  const headers = new Headers(options?.headers || undefined);
  if (expectJson && !headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  return {
    ...options,
    headers,
    credentials: options?.credentials ?? 'include',
    cache: options?.cache ?? 'no-store',
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function warmUpPreviewSession(): Promise<boolean> {
  try {
    const pingRes = await fetch(`/api/health?_t=${Date.now()}`, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    const pingRaw = await pingRes.text();
    const parsed = tryParseJson(pingRaw);
    if (parsed.ok && pingRes.ok) {
      setSessionBlocked(false);
      return true;
    }
  } catch {
    // Ignore transient network errors during warm-up
  }
  return false;
}

export async function verifyPreviewSession(): Promise<boolean> {
  return warmUpPreviewSession();
}

export async function safeFetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const reqOptions = buildApiFetchOptions(options, true);
  let res = await fetch(url, reqOptions);
  let raw = await res.text();
  let parsed = tryParseJson(raw);

  // If preview gateway intercepted with Cookie check HTML, warm up and retry once automatically
  if (!parsed.ok && isProxyCookieCheckHtml(raw)) {
    await warmUpPreviewSession();
    await sleep(550);
    res = await fetch(url, reqOptions);
    raw = await res.text();
    parsed = tryParseJson(raw);

    if (!parsed.ok && isProxyCookieCheckHtml(raw)) {
      setSessionBlocked(true);
      throw new SessionCheckError();
    }
  }

  if (!parsed.ok) {
    throw new HttpError(res.status, formatNonJsonHttpError(res.status, raw));
  }

  // Valid JSON received from backend — clear any previous session-blocked state
  if (sessionBlockedState) {
    setSessionBlocked(false);
  }

  if (!res.ok) {
    const rec =
      parsed.value && typeof parsed.value === 'object'
        ? (parsed.value as { error?: unknown; message?: unknown })
        : null;
    const serverMsg =
      (typeof rec?.error === 'string' && rec.error) ||
      (typeof rec?.message === 'string' && rec.message) ||
      `სერვერის შეცდომა (HTTP ${res.status}).`;
    throw new HttpError(res.status, serverMsg);
  }

  return parsed.value as T;
}

export async function safeFetchAudioBlob(url: string, options?: RequestInit): Promise<Blob> {
  const reqOptions = buildApiFetchOptions(options, false);
  let res = await fetch(url, reqOptions);
  let contentType = (res.headers.get('content-type') || '').toLowerCase();

  if (!res.ok || contentType.includes('text/html') || contentType.includes('application/json')) {
    let raw = await res.text();

    if (isProxyCookieCheckHtml(raw)) {
      await warmUpPreviewSession();
      await sleep(550);
      res = await fetch(url, reqOptions);
      contentType = (res.headers.get('content-type') || '').toLowerCase();

      if (res.ok && !contentType.includes('text/html') && !contentType.includes('application/json')) {
        if (sessionBlockedState) setSessionBlocked(false);
        return res.blob();
      }

      raw = await res.text();
      if (isProxyCookieCheckHtml(raw)) {
        setSessionBlocked(true);
        throw new SessionCheckError();
      }
    }

    const parsed = tryParseJson(raw);
    if (parsed.ok && parsed.value && typeof parsed.value === 'object') {
      if (sessionBlockedState) setSessionBlocked(false);
      const rec = parsed.value as { error?: unknown; message?: unknown };
      const msg =
        (typeof rec.error === 'string' && rec.error) ||
        (typeof rec.message === 'string' && rec.message);
      if (msg) throw new HttpError(res.status, msg);
    }
    throw new HttpError(res.status, formatNonJsonHttpError(res.status, raw));
  }

  if (sessionBlockedState) {
    setSessionBlocked(false);
  }

  return res.blob();
}

const MEDIA_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MiB per HTTP 206 Range request

/**
 * Fetches arbitrarily large media files (e.g. 35 MB–500 MB MP4/WAV) in 4 MiB
 * HTTP 206 Range chunks so no single response ever exceeds Cloud Run's 32 MiB
 * proxy limit. Automatically detects and retries preview Cookie-check pages.
 */
export async function fetchMediaBlobChunked(
  url: string,
  options?: {
    fallbackMime?: string;
    signal?: AbortSignal;
    onProgress?: (percent: number, loadedBytes: number, totalBytes: number) => void;
  },
): Promise<Blob> {
  const chunks: ArrayBuffer[] = [];
  let offset = 0;
  let totalSize: number | null = null;
  let resolvedMime = options?.fallbackMime || 'application/octet-stream';

  const requestChunk = async (start: number, end: number): Promise<Response> => {
    return fetch(url, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      signal: options?.signal,
      headers: {
        Range: `bytes=${start}-${end}`,
      },
    });
  };

  for (let guard = 0; guard < 1024; guard++) {
    const reqEnd =
      totalSize !== null
        ? Math.min(offset + MEDIA_CHUNK_BYTES - 1, totalSize - 1)
        : offset + MEDIA_CHUNK_BYTES - 1;

    let res = await requestChunk(offset, reqEnd);
    let contentType = (res.headers.get('content-type') || '').toLowerCase();

    if (!res.ok || contentType.includes('text/html')) {
      let raw = await res.text().catch(() => '');

      if (isProxyCookieCheckHtml(raw)) {
        await warmUpPreviewSession();
        await sleep(550);
        res = await requestChunk(offset, reqEnd);
        contentType = (res.headers.get('content-type') || '').toLowerCase();
        if (!res.ok || contentType.includes('text/html')) {
          raw = await res.text().catch(() => '');
          if (isProxyCookieCheckHtml(raw)) {
            setSessionBlocked(true);
            throw new SessionCheckError();
          }
        }
      }

      if (!res.ok || contentType.includes('text/html')) {
        const parsed = tryParseJson(raw);
        if (parsed.ok && parsed.value && typeof parsed.value === 'object') {
          if (sessionBlockedState) setSessionBlocked(false);
          const rec = parsed.value as { error?: unknown; message?: unknown };
          const msg =
            (typeof rec.error === 'string' && rec.error.trim()) ||
            (typeof rec.message === 'string' && rec.message.trim());
          if (msg) throw new HttpError(res.status, msg);
        }
        const stripped = raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 260);
        throw new HttpError(res.status, stripped || `HTTP ${res.status}`);
      }
    }

    if (sessionBlockedState) {
      setSessionBlocked(false);
    }

    if (contentType && !contentType.includes('text/html') && !contentType.includes('application/json')) {
      resolvedMime = contentType.split(';')[0].trim() || resolvedMime;
    }

    const buf = await res.arrayBuffer();
    if (buf.byteLength > 0) {
      chunks.push(buf);
    }

    if (res.status === 200) {
      options?.onProgress?.(100, buf.byteLength, buf.byteLength);
      break;
    }

    const contentRange = res.headers.get('content-range') || '';
    const rangeMatch = /^bytes\s+(\d+)-(\d+)\/(\d+)$/i.exec(contentRange.trim());
    if (rangeMatch) {
      const returnedEnd = Number(rangeMatch[2]);
      totalSize = Number(rangeMatch[3]);
      offset = returnedEnd + 1;
      const pct = totalSize > 0 ? Math.min(100, Math.round((offset / totalSize) * 100)) : 100;
      options?.onProgress?.(pct, Math.min(offset, totalSize), totalSize);
      if (offset >= totalSize) {
        break;
      }
    } else {
      offset += buf.byteLength;
      if (buf.byteLength < MEDIA_CHUNK_BYTES || buf.byteLength === 0) {
        options?.onProgress?.(100, offset, offset);
        break;
      }
    }
  }

  return new Blob(chunks, { type: resolvedMime });
}

