import type { BatchQueueItem } from '../shared/dubsync';

const STORAGE_KEY = 'dubsync_batch_queue_v1';

export function loadBatchQueue(): BatchQueueItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is BatchQueueItem => Boolean(x && typeof x === 'object' && typeof (x as BatchQueueItem).id === 'string'))
      .map((item) => (item.status === 'running' ? { ...item, status: 'queued' as const, progress: 0 } : item));
  } catch {
    return [];
  }
}

export function saveBatchQueue(items: BatchQueueItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, 30)));
  } catch {
    // Ignore quota errors
  }
}
