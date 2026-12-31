import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Match, MatchStats } from "./types";

interface CachedStats {
  stats: MatchStats;
  json: string;
  updatedAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __k3StatsDb?: DatabaseSync | null;
  __k3StatsCache?: Map<string, CachedStats>;
  __k3StatsPending?: Map<string, { json: string; updatedAt: number }>;
  __k3StatsTimer?: ReturnType<typeof setTimeout> | null;
  __k3StatsExitHook?: boolean;
};
const KEEP_MS = 18 * 60 * 60_000;
const FLUSH_DELAY_MS = 500;
const REFRESH_WRITE_GAP_MS = 60_000;

const cache = globalStore.__k3StatsCache ?? new Map<string, CachedStats>();
const pending = globalStore.__k3StatsPending ?? new Map<string, { json: string; updatedAt: number }>();
globalStore.__k3StatsCache = cache;
globalStore.__k3StatsPending = pending;

function dbPath(): string {
  return process.env.K3_STATS_SQLITE?.trim() || process.env.K3_MARKET_SQLITE?.trim() || join(process.cwd(), ".data", "k3-markets.sqlite");
}

function registerExitHook(): void {
  if (globalStore.__k3StatsExitHook) return;
  globalStore.__k3StatsExitHook = true;
  process.once("beforeExit", () => {
    flushStatsStore();
  });
}

function openDb(): DatabaseSync | null {
  if (globalStore.__k3StatsDb !== undefined) return globalStore.__k3StatsDb;
  try {
    const path = dbPath();
    mkdirSync(dirname(path), { recursive: true });
    const db = new DatabaseSync(path);
    db.exec("pragma journal_mode = WAL");
    db.exec("pragma synchronous = NORMAL");
    db.exec("pragma busy_timeout = 3000");
    db.exec(`create table if not exists match_stats (
      match_id text primary key,
      stats_json text not null,
      updated_at integer not null
    )`);
    const cutoff = Date.now() - KEEP_MS;
    const rows = db.prepare("select match_id, stats_json, updated_at from match_stats where updated_at > ?").all(cutoff) as Array<{
      match_id?: string;
      stats_json?: string;
      updated_at?: number;
    }>;
    for (const row of rows) {
      if (!row.match_id || !row.stats_json || !row.updated_at) continue;
      try {
        const stats = JSON.parse(row.stats_json) as MatchStats;
        if (statsHaveValues(stats)) {
          cache.set(row.match_id, { stats, json: row.stats_json, updatedAt: row.updated_at });
        }
      } catch {
        /* ignore malformed row */
      }
    }
    globalStore.__k3StatsDb = db;
    registerExitHook();
    return db;
  } catch (error) {
    console.info(`[stats] sqlite unavailable ${error instanceof Error ? error.message : "error"}`);
    globalStore.__k3StatsDb = null;
    return null;
  }
}

export function flushStatsStore(): void {
  if (globalStore.__k3StatsTimer) {
    clearTimeout(globalStore.__k3StatsTimer);
    globalStore.__k3StatsTimer = null;
  }
  if (!pending.size) return;
  const db = openDb();
  if (!db) {
    pending.clear();
    return;
  }
  const batch = [...pending.entries()];
  pending.clear();
  try {
    db.exec("begin immediate");
    const write = db.prepare(`insert into match_stats (match_id, stats_json, updated_at) values (?, ?, ?)
      on conflict(match_id) do update set stats_json = excluded.stats_json, updated_at = excluded.updated_at`);
    for (const [id, entry] of batch) {
      write.run(id, entry.json, entry.updatedAt);
    }
    db.exec("commit");
  } catch (error) {
    try {
      db.exec("rollback");
    } catch {
      /* ignore rollback error */
    }
    console.info(`[stats] sqlite write failed ${error instanceof Error ? error.message : "error"}`);
  }
}

function scheduleFlush(): void {
  if (globalStore.__k3StatsTimer) return;
  const timer = setTimeout(() => {
    globalStore.__k3StatsTimer = null;
    flushStatsStore();
  }, FLUSH_DELAY_MS);
  if (typeof timer.unref === "function") timer.unref();
  globalStore.__k3StatsTimer = timer;
}

function pairHasValue(pair: [number | null, number | null] | undefined): boolean {
  return Boolean(pair && (pair[0] != null || pair[1] != null));
}

export function statsHaveValues(stats: Match["stats"] | null | undefined): boolean {
  if (!stats) return false;
  return [stats.possession, stats.shots, stats.shotsOnTarget, stats.corners, stats.fouls].some(pairHasValue)
    || Boolean(stats.halves && (statsHaveValues(stats.halves.first) || statsHaveValues(stats.halves.second)));
}

function mergePair(
  incoming: [number | null, number | null] | undefined,
  kept: [number | null, number | null] | undefined,
): [number | null, number | null] {
  return [
    incoming?.[0] ?? kept?.[0] ?? null,
    incoming?.[1] ?? kept?.[1] ?? null,
  ];
}

function mergeHalf(
  incoming: MatchStats | null | undefined,
  kept: MatchStats | null | undefined,
): MatchStats | null {
  if (!incoming && !kept) return null;
  if (!incoming) return kept ?? null;
  if (!kept) return incoming;
  return {
    possession: mergePair(incoming.possession, kept.possession),
    shots: mergePair(incoming.shots, kept.shots),
    shotsOnTarget: mergePair(incoming.shotsOnTarget, kept.shotsOnTarget),
    corners: mergePair(incoming.corners, kept.corners),
    fouls: mergePair(incoming.fouls, kept.fouls),
  };
}

/** Keep each real number. A later null does not erase a value already seen. */
export function mergeMatchStats(incoming: Match["stats"], kept: Match["stats"]): Match["stats"] {
  if (!statsHaveValues(incoming)) return statsHaveValues(kept) ? kept : incoming ?? kept ?? null;
  if (!statsHaveValues(kept) || !incoming) return incoming;
  const halves = incoming.halves || kept?.halves
    ? {
        first: mergeHalf(incoming.halves?.first, kept?.halves?.first),
        second: mergeHalf(incoming.halves?.second, kept?.halves?.second),
      }
    : incoming.halves;
  return {
    ...kept,
    ...incoming,
    possession: mergePair(incoming.possession, kept?.possession),
    shots: mergePair(incoming.shots, kept?.shots),
    shotsOnTarget: mergePair(incoming.shotsOnTarget, kept?.shotsOnTarget),
    corners: mergePair(incoming.corners, kept?.corners),
    fouls: mergePair(incoming.fouls, kept?.fouls),
    halves,
  };
}

function statsIds(match: Pick<Match, "id" | "betsEventId">): string[] {
  const ids = [match.id];
  if (match.betsEventId) ids.push(`bf-${match.betsEventId}`);
  return ids.filter(Boolean);
}

export function rememberMatchStats(match: Pick<Match, "id" | "betsEventId" | "stats" | "state">): void {
  if (match.state !== "in" && match.state !== "post") return;
  if (!statsHaveValues(match.stats) || !match.stats) return;
  openDb();
  const payload = JSON.stringify(match.stats);
  const now = Date.now();
  let dirty = false;
  for (const id of statsIds(match)) {
    const existing = cache.get(id);
    if (existing && existing.json === payload && now - existing.updatedAt < REFRESH_WRITE_GAP_MS) {
      continue;
    }
    cache.set(id, { stats: match.stats, json: payload, updatedAt: now });
    pending.set(id, { json: payload, updatedAt: now });
    dirty = true;
  }
  if (dirty) scheduleFlush();
}

export function readMatchStats(match: Pick<Match, "id" | "betsEventId">): MatchStats | null {
  openDb();
  const now = Date.now();
  for (const id of statsIds(match)) {
    const entry = cache.get(id);
    if (!entry) continue;
    if (now - entry.updatedAt > KEEP_MS) {
      cache.delete(id);
      continue;
    }
    if (statsHaveValues(entry.stats)) return entry.stats;
  }
  return null;
}

export function restoreMatchStats<T extends Match>(match: T): T {
  if (match.state !== "in" && match.state !== "post") return match;
  const stored = readMatchStats(match);
  const stats = mergeMatchStats(match.stats, stored);
  if (!statsHaveValues(stats) || !stats) return match;
  const homeCorners = match.home.corners ?? stats.corners?.[0] ?? null;
  const awayCorners = match.away.corners ?? stats.corners?.[1] ?? null;
  const next = {
    ...match,
    stats,
    home: { ...match.home, corners: homeCorners },
    away: { ...match.away, corners: awayCorners },
    corners: homeCorners != null && awayCorners != null ? { home: homeCorners, away: awayCorners } : match.corners ?? null,
  };
  rememberMatchStats(next);
  return next;
}

export function resetStatsStoreForTest(): void {
  flushStatsStore();
  const db = globalStore.__k3StatsDb;
  globalStore.__k3StatsDb = undefined;
  cache.clear();
  pending.clear();
  try {
    db?.close();
  } catch {
    /* closed */
  }
}
