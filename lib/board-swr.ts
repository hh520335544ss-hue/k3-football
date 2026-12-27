import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { LIVE_MAX_AGE_MS, stampAgeMs, withoutStaleLive } from "./live-fresh";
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
const DISK_PATH = "/tmp/k3-football-board.json";
let diskLoaded = false;

function remember(key: string, value: ScoreboardPayload): void {
  store.delete(key);
  store.set(key, {
    value,
    freshUntil: Date.now() + FRESH_MS,
    staleUntil: Date.now() + LIVE_MAX_AGE_MS,
  });
  while (store.size > MAX_SLOTS) {
    const oldest = store.keys().next().value;
    if (!oldest) break;
    store.delete(oldest);
  }
  persistDisk();
}

function persistDisk(): void {
  try {
    const rows = [...store.entries()].map(([key, slot]) => [key, slot.value]);
    mkdirSync(dirname(DISK_PATH), { recursive: true });
    writeFileSync(DISK_PATH, JSON.stringify(rows));
  } catch {
    /* disk snapshot is best-effort */
  }
}

function hydrateDisk(): void {
  if (diskLoaded) return;
  diskLoaded = true;
  try {
    const rows = JSON.parse(readFileSync(DISK_PATH, "utf8")) as Array<[string, ScoreboardPayload]>;
    for (const [key, value] of rows) {
      if (!key || !value?.matches) continue;
      store.set(key, { value, freshUntil: 0, staleUntil: 0 });
    }
  } catch {
    /* no previous snapshot */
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

function startRefresh(key: string, loader: () => Promise<ScoreboardPayload>, fallback?: ScoreboardPayload): Promise<ScoreboardPayload> {
  const hit = store.get(key);
  if (hit?.inflight) return hit.inflight;
  const waiting = pending.get(key);
  if (waiting) return waiting;
  const inflight = loader()
    .then((value) => {
      remember(key, value);
      return value;
    })
    .catch((error) => {
      if (fallback) return fallback;
      throw error;
    })
    .finally(() => {
      pending.delete(key);
      const current = store.get(key);
      if (current) current.inflight = undefined;
    });
  pending.set(key, inflight);
  if (hit) hit.inflight = inflight;
  return inflight;
}

export async function loadBoardSwr(key: string, loader: () => Promise<ScoreboardPayload>): Promise<ScoreboardPayload> {
  hydrateDisk();
  const now = Date.now();
  const hit = store.get(key);
  const age = hit ? stampAgeMs(hit.value.fetchedAt, now) : Number.POSITIVE_INFINITY;
  if (hit && age <= FRESH_MS) return { ...hit.value, cached: true, stale: false };
  if (hit && age <= LIVE_MAX_AGE_MS) {
    void startRefresh(key, loader, hit.value);
    return { ...hit.value, cached: true, stale: false };
  }
  if (hit) {
    void startRefresh(key, loader, hit.value);
    return withoutStaleLive({ ...hit.value, cached: true });
  }
  return startRefresh(key, loader);
}
