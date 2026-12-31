import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Match, MatchStats } from "./types";

const globalStore = globalThis as typeof globalThis & { __k3StatsDb?: DatabaseSync | null };
const KEEP_MS = 18 * 60 * 60_000;

function dbPath(): string {
  return process.env.K3_STATS_SQLITE?.trim() || process.env.K3_MARKET_SQLITE?.trim() || join(process.cwd(), ".data", "k3-markets.sqlite");
}

function openDb(): DatabaseSync | null {
  if (globalStore.__k3StatsDb !== undefined) return globalStore.__k3StatsDb;
  try {
    const path = dbPath();
    mkdirSync(dirname(path), { recursive: true });
    const db = new DatabaseSync(path);
    db.exec(`create table if not exists match_stats (
      match_id text primary key,
      stats_json text not null,
      updated_at integer not null
    )`);
    globalStore.__k3StatsDb = db;
    return db;
  } catch (error) {
    console.info(`[stats] sqlite unavailable ${error instanceof Error ? error.message : "error"}`);
    globalStore.__k3StatsDb = null;
    return null;
  }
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
  const db = openDb();
  if (!db) return;
  const payload = JSON.stringify(match.stats);
  const now = Date.now();
  try {
    const write = db.prepare(`insert into match_stats (match_id, stats_json, updated_at) values (?, ?, ?)
      on conflict(match_id) do update set stats_json = excluded.stats_json, updated_at = excluded.updated_at`);
    for (const id of statsIds(match)) write.run(id, payload, now);
  } catch (error) {
    console.info(`[stats] sqlite write failed ${error instanceof Error ? error.message : "error"}`);
  }
}

export function readMatchStats(match: Pick<Match, "id" | "betsEventId">): MatchStats | null {
  const db = openDb();
  if (!db) return null;
  try {
    const read = db.prepare("select stats_json, updated_at from match_stats where match_id = ?");
    for (const id of statsIds(match)) {
      const row = read.get(id) as { stats_json?: string; updated_at?: number } | undefined;
      if (!row?.stats_json || !row.updated_at || Date.now() - row.updated_at > KEEP_MS) continue;
      const stats = JSON.parse(row.stats_json) as MatchStats;
      if (statsHaveValues(stats)) return stats;
    }
  } catch {
    return null;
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
