import type { ScoreboardPayload } from "./types";

interface Slot {
  value: ScoreboardPayload;
  freshUntil: number;
  staleUntil: number;
  inflight?: Promise<ScoreboardPayload>;
}

const store = new Map<string, Slot>();
const pending = new Map<string, Promise<ScoreboardPayload>>();
const MAX_SLOTS = 40;
const FRESH_MS = 8_000;
const STALE_MS = 3 * 60_000;

function remember(key: string, value: ScoreboardPayload): void {
  store.delete(key);
  store.set(key, {
    value,
    freshUntil: Date.now() + FRESH_MS,
    staleUntil: Date.now() + STALE_MS,
  });
  while (store.size > MAX_SLOTS) {
    const oldest = store.keys().next().value;
    if (!oldest) break;
    store.delete(oldest);
  }
}

export function boardCacheKey(parts: {
  sport: string;
  date: string;
  tab: string;
  provider: string;
  tokenHint: string;
}): string {
  return [parts.sport, parts.date, parts.tab || "all", parts.provider || "auto", parts.tokenHint || "hosted"].join("|");
}

export async function loadBoardSwr(key: string, loader: () => Promise<ScoreboardPayload>): Promise<ScoreboardPayload> {
  const now = Date.now();
  const hit = store.get(key);
  if (hit && now < hit.freshUntil) return { ...hit.value, cached: true };
  if (hit && now < hit.staleUntil) {
    if (!hit.inflight) {
      hit.inflight = loader()
        .then((value) => {
          remember(key, value);
          return value;
        })
        .catch(() => hit.value)
        .finally(() => {
          const current = store.get(key);
          if (current) current.inflight = undefined;
        });
    }
    return { ...hit.value, cached: true };
  }
  const waiting = pending.get(key) || hit?.inflight;
  if (waiting) return waiting;
  const inflight = loader().then((value) => {
    remember(key, value);
    return value;
  });
  pending.set(key, inflight);
  if (hit) hit.inflight = inflight;
  try {
    return await inflight;
  } catch (error) {
    if (hit?.value) return { ...hit.value, cached: true };
    throw error;
  } finally {
    pending.delete(key);
  }
}
