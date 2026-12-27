import { mkdirSync, writeFileSync } from "node:fs";
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { BOARD_MAX_AGE_MS, stampAgeMs } from "./live-fresh";
import type { Match, ScoreboardPayload } from "./types";

interface Slot {
  value: ScoreboardPayload;
  freshUntil: number;
  staleUntil: number;
  inflight?: Promise<ScoreboardPayload>;
  inflightAt?: number;
}

const globalBoard = globalThis as typeof globalThis & {
  __k3BoardStore?: Map<string, Slot>;
  __k3BoardPending?: Map<string, Promise<ScoreboardPayload>>;
};
const store = globalBoard.__k3BoardStore ?? new Map<string, Slot>();
const pending = globalBoard.__k3BoardPending ?? new Map<string, Promise<ScoreboardPayload>>();
globalBoard.__k3BoardStore = store;
globalBoard.__k3BoardPending = pending;
const MAX_SLOTS = 40;
const FRESH_MS = 8_000;
const HARD_STALE_MS = 180_000;
const HARD_STALE_WAIT_MS = 8_000;
const REFRESH_TIMEOUT_MS = 40_000;
const COLD_WAIT_MS = 2_200;
const DISK_PATH = "/tmp/k3-football-board.json";
const DISK_WRITE_GAP_MS = 20_000;
let diskLoaded = false;
let diskTimer: ReturnType<typeof setTimeout> | null = null;
let lastDiskWrite = 0;
let refreshSeq = 0;

function remember(key: string, value: ScoreboardPayload): void {
  const previous = store.get(key);
  if (previous && stampAgeMs(previous.value.fetchedAt) < stampAgeMs(value.fetchedAt) - 1_000) return;
  store.delete(key);
  store.set(key, {
    value,
    freshUntil: Date.now() + FRESH_MS,
    staleUntil: Date.now() + BOARD_MAX_AGE_MS,
  });
  while (store.size > MAX_SLOTS) {
    const oldest = store.keys().next().value;
    if (!oldest) break;
    store.delete(oldest);
  }
  scheduleDisk();
}

function scheduleDisk(): void {
  const wait = Math.max(0, DISK_WRITE_GAP_MS - (Date.now() - lastDiskWrite));
  if (diskTimer) return;
  diskTimer = setTimeout(() => {
    diskTimer = null;
    persistDisk();
  }, wait);
}

function persistDisk(): void {
  try {
    const rows = [...store.entries()].map(([key, slot]) => [key, slot.value]);
    mkdirSync(dirname(DISK_PATH), { recursive: true });
    writeFileSync(DISK_PATH, JSON.stringify(rows));
    lastDiskWrite = Date.now();
  } catch {
    /* disk snapshot is best-effort */
  }
}

function hydrateDisk(): void {
  try {
    const rows = JSON.parse(readFileSync(DISK_PATH, "utf8")) as Array<[string, ScoreboardPayload]>;
    for (const [key, value] of rows) {
      if (!key || !value?.matches) continue;
      const current = store.get(key);
      if (current?.value?.matches?.length) continue;
      if (current?.value?.fetchedAt && stampAgeMs(current.value.fetchedAt) <= stampAgeMs(value.fetchedAt)) continue;
      store.set(key, { value, freshUntil: 0, staleUntil: 0, inflight: current?.inflight, inflightAt: current?.inflightAt });
    }
    diskLoaded = true;
  } catch {
    diskLoaded = true;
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

function releaseRefresh(key: string, inflight: Promise<ScoreboardPayload>): void {
  if (pending.get(key) === inflight) pending.delete(key);
  const current = store.get(key);
  if (current?.inflight === inflight) {
    current.inflight = undefined;
    current.inflightAt = undefined;
  }
}

function newestSibling(key: string): ScoreboardPayload | null {
  const [sport, date] = key.split("|");
  let best: ScoreboardPayload | null = null;
  for (const [slotKey, slot] of store) {
    const parts = slotKey.split("|");
    if (parts[0] !== sport || parts[1] !== date) continue;
    if (!slot.value?.fetchedAt || !Array.isArray(slot.value.matches) || !slot.value.matches.length) continue;
    if (!best || stampAgeMs(slot.value.fetchedAt) < stampAgeMs(best.fetchedAt)) best = slot.value;
  }
  return best;
}

function startRefresh(key: string, loader: () => Promise<ScoreboardPayload>, fallback?: ScoreboardPayload): Promise<ScoreboardPayload> {
  const hit = store.get(key);
  const now = Date.now();
  if (hit?.inflight && hit.inflightAt && now - hit.inflightAt < REFRESH_TIMEOUT_MS) return hit.inflight;
  if (hit?.inflight) {
    hit.inflight = undefined;
    hit.inflightAt = undefined;
    pending.delete(key);
  }
  const waiting = pending.get(key);
  if (waiting) return waiting;
  const seq = ++refreshSeq;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const loadPromise = loader().then((value) => {
    remember(key, value);
    return value;
  });
  void loadPromise.catch(() => undefined);
  const inflight = Promise.race([
    loadPromise,
    new Promise<ScoreboardPayload>((_, reject) => {
      timer = setTimeout(() => reject(new Error("board refresh timeout")), REFRESH_TIMEOUT_MS);
    }),
  ])
    .catch((error) => {
      if (fallback?.matches?.length) return fallback;
      throw error;
    })
    .finally(() => {
      if (timer) clearTimeout(timer);
      if (seq) releaseRefresh(key, inflight);
    });
  pending.set(key, inflight);
  if (hit) {
    hit.inflight = inflight;
    hit.inflightAt = now;
  } else {
    store.set(key, { value: fallback || ({ matches: [] } as unknown as ScoreboardPayload), freshUntil: 0, staleUntil: 0, inflight, inflightAt: now });
  }
  return inflight;
}

function cachedPayload(value: ScoreboardPayload, now = Date.now()): ScoreboardPayload {
  const age = stampAgeMs(value.fetchedAt, now);
  return { ...value, cached: true, stale: age > BOARD_MAX_AGE_MS };
}

export function commitBoardSnapshot(key: string, value: ScoreboardPayload): void {
  if (!value?.matches?.length) return;
  remember(key, value);
}

export function patchBoardMarkets(matches: Match[]): void {
  if (!matches.length) return;
  const byId = new Map(matches.map((match) => [match.id, match]));
  for (const [key, slot] of store) {
    let changed = false;
    const next = slot.value.matches.map((match) => {
      const hit = byId.get(match.id);
      if (!hit?.market) return match;
      changed = true;
      return { ...match, market: hit.market, referenceLine: hit.referenceLine, hasLiveOdds: true };
    });
    if (changed) store.set(key, { ...slot, value: { ...slot.value, matches: next } });
  }
  scheduleDisk();
}

export async function loadBoardSwr(
  key: string,
  loader: () => Promise<ScoreboardPayload>,
  fastLoader?: () => Promise<ScoreboardPayload>,
): Promise<ScoreboardPayload> {
  hydrateDisk();
  const now = Date.now();
  const hit = store.get(key);
  const usable = Boolean(hit?.value?.fetchedAt && Array.isArray(hit.value.matches) && hit.value.matches.length);
  const age = usable && hit ? stampAgeMs(hit.value.fetchedAt, now) : Number.POSITIVE_INFINITY;
  if (usable && hit && age <= FRESH_MS) return cachedPayload(hit.value, now);
  if (usable && hit && age <= HARD_STALE_MS) {
    void startRefresh(key, loader, hit.value).catch(() => undefined);
    return cachedPayload(hit.value, now);
  }
  if (usable && hit) {
    const refresh = startRefresh(key, loader, hit.value);
    const fast = fastLoader
      ? fastLoader().then((value) => {
        if (value.matches.length) remember(key, value);
        return value;
      }).catch(() => null)
      : Promise.resolve(null);
    const winner = await Promise.race([
      refresh.then((value) => (value?.matches?.length ? value : null)).catch(() => null),
      fast.then((value) => (value?.matches.length ? value : null)),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), HARD_STALE_WAIT_MS)),
    ]);
    if (winner?.matches.length && stampAgeMs(winner.fetchedAt) <= HARD_STALE_MS) {
      return { ...winner, cached: stampAgeMs(winner.fetchedAt) > FRESH_MS, stale: stampAgeMs(winner.fetchedAt) > BOARD_MAX_AGE_MS };
    }
    const latest = store.get(key)?.value;
    if (latest?.matches?.length && stampAgeMs(latest.fetchedAt) < age) return cachedPayload(latest);
    return cachedPayload(hit.value, now);
  }
  const sibling = newestSibling(key);
  if (sibling) {
    void startRefresh(key, loader, sibling).catch(() => undefined);
    return cachedPayload(sibling, now);
  }
  const refresh = startRefresh(key, loader);
  const fast = fastLoader
    ? fastLoader().then((value) => {
      if (value.matches.length) remember(key, value);
      return value;
    }).catch(() => null)
    : Promise.resolve(null);
  const winner = await Promise.race([
    refresh.then((value) => ({ value, full: true })).catch(() => null),
    fast.then((value) => (value?.matches.length ? { value, full: false } : null)),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), COLD_WAIT_MS)),
  ]);
  if (winner?.value?.matches.length) {
    return winner.full ? winner.value : { ...winner.value, cached: false, stale: false };
  }
  const late = store.get(key)?.value;
  if (late?.matches?.length) return cachedPayload(late);
  const fastLate = await Promise.race([
    fast,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 500)),
  ]);
  if (fastLate?.matches.length) return fastLate;
  const again = store.get(key)?.value;
  if (again?.matches?.length) return cachedPayload(again);
  if (fastLoader) {
    const forced = await fast;
    if (forced?.matches.length) return forced;
  }
  return refresh;
}
