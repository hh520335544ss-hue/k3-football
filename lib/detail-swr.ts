import type { MatchDetail } from "./types";

interface Slot {
  value: MatchDetail;
  freshUntil: number;
  staleUntil: number;
  inflight?: Promise<MatchDetail>;
}

const store = new Map<string, Slot>();
const pending = new Map<string, Promise<MatchDetail>>();
const MAX_SLOTS = 80;

function ttlFor(state: string | undefined): number {
  if (state === "in") return 12_000;
  if (state === "post") return 5 * 60_000;
  return 60_000;
}

function staleFor(state: string | undefined): number {
  if (state === "in") return 45_000;
  if (state === "post") return 15 * 60_000;
  return 3 * 60_000;
}

function analysisReady(value: MatchDetail): boolean {
  if (value.analysisPending) return false;
  const analysis = value.analysis;
  if (!analysis) return false;
  const formCount = (analysis.formHome?.matches.length || 0) + (analysis.formAway?.matches.length || 0);
  return formCount > 0 || (analysis.h2h?.length || 0) > 0;
}

function remember(key: string, value: MatchDetail): void {
  const now = Date.now();
  store.delete(key);
  store.set(key, {
    value,
    freshUntil: now + ttlFor(value.state),
    staleUntil: now + staleFor(value.state),
  });
  while (store.size > MAX_SLOTS) {
    const oldest = store.keys().next().value;
    if (!oldest) break;
    store.delete(oldest);
  }
}

export function detailCacheKey(id: string, paid: boolean): string {
  return `${id}:${paid ? "paid" : "free"}`;
}

export async function loadDetailSwr(key: string, loader: () => Promise<MatchDetail>): Promise<MatchDetail> {
  const now = Date.now();
  const hit = store.get(key);
  if (hit && now < hit.freshUntil && analysisReady(hit.value)) return hit.value;
  if (hit && now < hit.staleUntil && analysisReady(hit.value)) {
    if (!hit.inflight) {
      hit.inflight = loader()
        .then((value) => {
          if (analysisReady(value)) remember(key, value);
          return value;
        })
        .catch(() => hit.value)
        .finally(() => {
          const current = store.get(key);
          if (current) current.inflight = undefined;
        });
    }
    return hit.value;
  }
  if (hit?.inflight) return hit.inflight;
  const waiting = pending.get(key);
  if (waiting) return waiting;
  const inflight = loader().then((value) => {
    if (analysisReady(value)) remember(key, value);
    return value;
  });
  if (hit) hit.inflight = inflight;
  else pending.set(key, inflight);
  try {
    return await inflight;
  } catch (error) {
    pending.delete(key);
    if (hit?.value?.id) return hit.value;
    throw error;
  } finally {
    pending.delete(key);
  }
}

export function withBudget<T>(task: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    task.then((value) => {
      clearTimeout(timer);
      resolve(value);
    }).catch(() => {
      clearTimeout(timer);
      resolve(fallback);
    });
  });
}
