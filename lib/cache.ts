type Entry<T> = { expires: number; value: T };

const globalCache = globalThis as typeof globalThis & { __k3Cache?: Map<string, Entry<unknown>> };
const store = globalCache.__k3Cache ?? new Map<string, Entry<unknown>>();
globalCache.__k3Cache = store;
const CACHE_MAX = 4000;
const STALE_KEEP_MS = 6 * 60 * 60_000;

export function cacheSingleton(): Map<string, Entry<unknown>> {
  return store;
}

function prune(): void {
  const now = Date.now();
  for (const [key, entry] of store) {
    if (now - entry.expires > STALE_KEEP_MS) store.delete(key);
  }
  while (store.size > CACHE_MAX) {
    const oldest = store.keys().next().value;
    if (!oldest) break;
    store.delete(oldest);
  }
}

export function cacheGet<T>(key: string): T | null {
  const hit = store.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expires) return null;
  return hit.value as T;
}

export function cacheSet<T>(key: string, value: T, ttlMs: number): void {
  if (store.size >= CACHE_MAX) prune();
  store.delete(key);
  store.set(key, { value, expires: Date.now() + ttlMs });
}

export function cacheGetStale<T>(key: string): T | null {
  const hit = store.get(key);
  return hit ? (hit.value as T) : null;
}
