import dns from 'dns/promises';
import net from 'net';
import path from 'path';

const JOB_ID_REGEX = /^[a-f0-9-]{8,64}$/i;

export function isSafeJobId(jobId: string): boolean {
  return JOB_ID_REGEX.test(jobId);
}

/**
 * Resolves a child path inside a trusted base directory and ensures no path traversal escapes it.
 */
export function resolveSafeChildPath(baseDir: string, ...segments: string[]): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, ...segments);
  if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('უსაფრთხოების შეცდომა: ფაილის მისამართი სცდება დასაშვებ საქაღალდეს.');
  }
  return resolvedTarget;
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized.startsWith('::ffff:')) {
    const v4 = normalized.slice(7);
    if (net.isIPv4(v4)) return isPrivateOrReservedIpv4(v4);
  }
  if (net.isIPv4(normalized)) {
    return isPrivateOrReservedIpv4(normalized);
  }
  if (net.isIPv6(normalized)) {
    if (
      normalized === '::1' ||
      normalized === '::' ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb') ||
      normalized.startsWith('ff')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

/**
 * Validates that a user-supplied URL is a public HTTP/HTTPS address and does not resolve
 * to loopback, private networks, or cloud metadata endpoints.
 */
export async function validateExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('ბმულის ფორმატი არასწორია. შეიყვანეთ სწორი https:// მისამართი.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('დაშვებულია მხოლოდ http:// ან https:// ბმულები.');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('შიდა ან ლოკალური მისამართების ჩამოტვირთვა დაბლოკილია.');
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('პრივატული ან ლოკალური IP მისამართის გამოყენება დაბლოკილია.');
    }
    return parsed;
  }

  try {
    const records = await dns.lookup(hostname, { all: true });
    if (!records.length) {
      throw new Error('დომენის მისამართი ვერ მოიძებნა.');
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        throw new Error('ბმული მიუთითებს დაცულ შიდა ქსელზე და ჩამოტვირთვა შეჩერდა.');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('დაცულ')) throw err;
    throw new Error(`დომენთან დაკავშირება ვერ მოხერხდა (${hostname}). შეამოწმეთ ბმული.`);
  }

  return parsed;
}
