import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { betsBudgetAllows, betsCoolingDown, fetchBetsApi } from "./bets-client";
import { loadBetsHistoryResult } from "./bets-history";
import { sameClubIdentity } from "./history-side";
import type {
  HistoryMatch,
  Match,
  PanluAhResult,
  PanluMatchRow,
  PanluOuResult,
  PanluPayload,
  PanluTeamSummary,
} from "./types";

type Json = Record<string, unknown>;

export interface PastClosingOdds {
  ahLine: number | null;
  ouLine: number | null;
  source: string;
}

const PANLU_TTL_MS = 7 * 24 * 60 * 60_000;
const PANLU_EMPTY_TTL_MS = 6 * 60 * 60_000;
const BOOK_PRIORITY = ["Bet365", "bet365", "Crown", "Singbet", "SBOBET", "188Bet", "188BET", "Pinnacle", "10Bet", "WilliamHill"];

const globalPanlu = globalThis as typeof globalThis & {
  __k3PanluDb?: DatabaseSync | null;
  __k3PanluCache?: Map<string, { value: PastClosingOdds; updatedAt: number }>;
  __k3PanluInflight?: Map<string, Promise<PastClosingOdds | null>>;
};

const memCache = globalPanlu.__k3PanluCache ?? new Map<string, { value: PastClosingOdds; updatedAt: number }>();
const inflightOdds = globalPanlu.__k3PanluInflight ?? new Map<string, Promise<PastClosingOdds | null>>();
globalPanlu.__k3PanluCache = memCache;
globalPanlu.__k3PanluInflight = inflightOdds;

function dbPath(): string {
  return process.env.K3_MARKET_SQLITE?.trim() || join(process.cwd(), ".data", "k3-markets.sqlite");
}

function getPanluDb(): DatabaseSync | null {
  if (globalPanlu.__k3PanluDb !== undefined) return globalPanlu.__k3PanluDb;
  try {
    const file = dbPath();
    mkdirSync(dirname(file), { recursive: true });
    const db = new DatabaseSync(file);
    db.exec(`
      pragma journal_mode = wal;
      pragma busy_timeout = 3000;
      create table if not exists panlu_odds (
        event_id text primary key,
        odds_json text not null,
        updated_at integer not null
      );
    `);
    globalPanlu.__k3PanluDb = db;
    return db;
  } catch {
    globalPanlu.__k3PanluDb = null;
    return null;
  }
}

function isFresh(value: PastClosingOdds, updatedAt: number, now = Date.now()): boolean {
  const hasAny = value.ahLine != null || value.ouLine != null;
  return now - updatedAt <= (hasAny ? PANLU_TTL_MS : PANLU_EMPTY_TTL_MS);
}

export function readCachedPastOdds(eventId: string, now = Date.now()): PastClosingOdds | null {
  const hit = memCache.get(eventId);
  if (hit && isFresh(hit.value, hit.updatedAt, now)) return hit.value;
  const db = getPanluDb();
  if (!db) return null;
  try {
    const row = db.prepare("select odds_json, updated_at from panlu_odds where event_id = ?").get(eventId) as
      | { odds_json: string; updated_at: number }
      | undefined;
    if (!row) return null;
    const parsed = JSON.parse(row.odds_json) as PastClosingOdds;
    if (!isFresh(parsed, row.updated_at, now)) return null;
    memCache.set(eventId, { value: parsed, updatedAt: row.updated_at });
    return parsed;
  } catch {
    return null;
  }
}

export function writeCachedPastOdds(eventId: string, value: PastClosingOdds, now = Date.now()): void {
  memCache.set(eventId, { value, updatedAt: now });
  const db = getPanluDb();
  if (!db) return;
  try {
    db.prepare(
      "insert or replace into panlu_odds (event_id, odds_json, updated_at) values (?, ?, ?)"
    ).run(eventId, JSON.stringify(value), now);
  } catch {
    // Ignore transient SQLite write errors; in-memory cache still serves.
  }
}

function prettyBookSource(raw: string): string {
  const clean = raw.trim();
  if (!clean) return "";
  const lower = clean.toLowerCase();
  if (lower === "bet365") return "Bet365";
  if (lower === "crown" || lower === "singbet") return "皇冠";
  if (lower === "sbobet") return "沙巴";
  if (lower === "188bet") return "188Bet";
  if (lower === "pinnacle") return "平博";
  return clean;
}

function parseLineNumber(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) return null;
  if (text.includes(",")) {
    const parts = text.split(",").map((p) => Number(p.trim())).filter((n) => Number.isFinite(n));
    if (parts.length === 2) return (parts[0] + parts[1]) / 2;
  }
  const num = Number(text);
  return Number.isFinite(num) ? num : null;
}

function pickClosingLine(odds: Json, marketKey: "1_2" | "1_3"): number | null {
  // For past events, odds.kickoff is the true pre-match closing line (odds.end is often 88' in-play).
  for (const stage of ["kickoff", "start", "end"] as const) {
    const bucket = odds[stage];
    if (!bucket || typeof bucket !== "object") continue;
    const row = (bucket as Json)[marketKey];
    if (!row || typeof row !== "object") continue;
    const line = parseLineNumber((row as Json).handicap);
    if (line != null) return line;
  }
  return null;
}

export function parsePastSummaryOdds(payload: unknown): PastClosingOdds {
  const root = payload && typeof payload === "object" ? (payload as Json) : {};
  const results = root.results && typeof root.results === "object" ? (root.results as Json) : root;
  const availableKeys = Object.keys(results).filter((key) => results[key] && typeof results[key] === "object");
  const ordered = [
    ...BOOK_PRIORITY.filter((key) => availableKeys.includes(key)),
    ...availableKeys.filter((key) => !BOOK_PRIORITY.includes(key)),
  ];

  let bestAh: number | null = null;
  let bestOu: number | null = null;
  let bestSource = "";

  for (const key of ordered) {
    const block = results[key] as Json;
    const odds = block.odds && typeof block.odds === "object" ? (block.odds as Json) : block;
    const ah = pickClosingLine(odds, "1_2");
    const ou = pickClosingLine(odds, "1_3");
    if (ah == null && ou == null) continue;
    if (bestAh == null && ah != null) {
      bestAh = ah;
      if (!bestSource) bestSource = prettyBookSource(key);
    }
    if (bestOu == null && ou != null) {
      bestOu = ou;
      if (!bestSource) bestSource = prettyBookSource(key);
    }
    if (bestAh != null && bestOu != null) break;
  }

  return { ahLine: bestAh, ouLine: bestOu, source: bestSource };
}
/**
 * Grade Asian handicap from a team's perspective.
 * homeAhLine follows BetsAPI / market.ts convention: handicap applied to the home team
 * (e.g. -0.5 means home gives 0.5 goals; away receives +0.5).
 */
export function gradeAsianHandicap(
  homeScore: number,
  awayScore: number,
  homeAhLine: number,
  isHome: boolean,
): PanluAhResult {
  const teamLine = isHome ? homeAhLine : -homeAhLine;
  const margin = isHome ? homeScore - awayScore : awayScore - homeScore;
  const net = margin + teamLine;
  if (net > 1e-6) return "赢";
  if (net < -1e-6) return "输";
  return "走";
}

export function gradeOverUnder(homeScore: number, awayScore: number, ouLine: number): PanluOuResult {
  const diff = homeScore + awayScore - ouLine;
  if (diff > 1e-6) return "大";
  if (diff < -1e-6) return "小";
  return "走";
}

function inferHistoryTeamId(rows: HistoryMatch[]): string {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (row.homeId) counts.set(row.homeId, (counts.get(row.homeId) || 0) + 1);
    if (row.awayId && row.awayId !== row.homeId) counts.set(row.awayId, (counts.get(row.awayId) || 0) + 1);
  }
  let bestId = "";
  let bestCount = 0;
  for (const [id, count] of counts.entries()) {
    if (count > bestCount) {
      bestId = id;
      bestCount = count;
    }
  }
  return bestCount >= Math.max(2, Math.ceil(rows.length * 0.5)) ? bestId : "";
}

function rowIsHome(row: HistoryMatch, team: Match["home"], inferredId = ""): boolean | null {
  if (inferredId) {
    if (row.homeId === inferredId && row.awayId !== inferredId) return true;
    if (row.awayId === inferredId && row.homeId !== inferredId) return false;
  }
  if (team.id && row.homeId && row.homeId === team.id) return true;
  if (team.id && row.awayId && row.awayId === team.id) return false;
  const homeHit = sameClubIdentity({ id: row.homeId, name: row.homeName || row.homeZh }, team);
  const awayHit = sameClubIdentity({ id: row.awayId, name: row.awayName || row.awayZh }, team);
  if (homeHit && !awayHit) return true;
  if (awayHit && !homeHit) return false;
  return null;
}

export function summarizeTeamPanlu(
  team: Match["home"],
  historyRows: HistoryMatch[],
  oddsByEventId: Map<string, PastClosingOdds>,
): PanluTeamSummary | null {
  const recent = historyRows.slice(0, 10);
  if (!recent.length) return null;
  const inferredId = inferHistoryTeamId(recent);

  const ahChips: PanluAhResult[] = [];
  const ouChips: PanluOuResult[] = [];
  const matches: PanluMatchRow[] = [];
  const sourceCounts = new Map<string, number>();

  for (const row of recent) {
    const isHome = rowIsHome(row, team, inferredId);
    if (isHome == null) continue;
    const odds = row.eventId ? oddsByEventId.get(row.eventId) : undefined;
    const ahLine = odds?.ahLine ?? null;
    const ouLine = odds?.ouLine ?? null;
    const ahResult = ahLine != null ? gradeAsianHandicap(row.homeScore, row.awayScore, ahLine, isHome) : null;
    const ouResult = ouLine != null ? gradeOverUnder(row.homeScore, row.awayScore, ouLine) : null;

    if (ahResult) ahChips.push(ahResult);
    if (ouResult) ouChips.push(ouResult);
    if (odds?.source && (ahResult || ouResult)) {
      sourceCounts.set(odds.source, (sourceCounts.get(odds.source) || 0) + 1);
    }

    matches.push({
      eventId: row.eventId,
      date: row.date,
      competition: row.competition,
      homeZh: row.homeZh,
      awayZh: row.awayZh,
      homeScore: row.homeScore,
      awayScore: row.awayScore,
      isHome,
      ahLine,
      ahResult,
      ouLine,
      ouResult,
      source: odds?.source || undefined,
    });
  }

  if (!ahChips.length && !ouChips.length) return null;

  const ahWin = ahChips.filter((c) => c === "赢").length;
  const ahPush = ahChips.filter((c) => c === "走").length;
  const ahLoss = ahChips.filter((c) => c === "输").length;
  const ahDecided = ahWin + ahLoss;

  const ouOver = ouChips.filter((c) => c === "大").length;
  const ouPush = ouChips.filter((c) => c === "走").length;
  const ouUnder = ouChips.filter((c) => c === "小").length;
  const ouDecided = ouOver + ouUnder;

  let topSource = "";
  let topCount = 0;
  for (const [src, cnt] of sourceCounts.entries()) {
    if (cnt > topCount) {
      topSource = src;
      topCount = cnt;
    }
  }

  return {
    nameZh: team.nameZh || team.name,
    sampleCount: matches.length,
    ahChips,
    ouChips,
    ahWin,
    ahPush,
    ahLoss,
    ahWinRate: ahDecided > 0 ? Math.round((ahWin / ahDecided) * 100) : null,
    ouOver,
    ouPush,
    ouUnder,
    ouOverRate: ouDecided > 0 ? Math.round((ouOver / ouDecided) * 100) : null,
    source: topSource,
    matches,
  };
}

async function fetchPastEventOdds(eventId: string, token: string): Promise<PastClosingOdds | null> {
  const cached = readCachedPastOdds(eventId);
  if (cached) return cached;
  const existing = inflightOdds.get(eventId);
  if (existing) return existing;

  const promise = (async (): Promise<PastClosingOdds | null> => {
    if (!token || betsCoolingDown() || !betsBudgetAllows("detail")) return null;
    try {
      const payload = await fetchBetsApi(
        `/v2/event/odds/summary?event_id=${encodeURIComponent(eventId)}`,
        token,
        false,
        "",
        "detail",
      );
      const parsed = parsePastSummaryOdds(payload);
      writeCachedPastOdds(eventId, parsed);
      return parsed;
    } catch {
      return null;
    } finally {
      inflightOdds.delete(eventId);
    }
  })();

  inflightOdds.set(eventId, promise);
  return promise;
}

export async function loadMatchPanlu(match: Match, token: string): Promise<PanluPayload> {
  const empty: PanluPayload = { matchId: match.id, source: "", home: null, away: null };
  if ((match.sport && match.sport !== "football") || !token) return empty;

  const history = await loadBetsHistoryResult(match, token);
  if (history.status !== "ok") return empty;

  const homeRows = (history.payload.formHome?.matches || []).slice(0, 10);
  const awayRows = (history.payload.formAway?.matches || []).slice(0, 10);

  const eventIds = Array.from(
    new Set(
      [...homeRows, ...awayRows]
        .map((row) => row.eventId || "")
        .filter((id) => /^\d{1,12}$/.test(id)),
    ),
  );

  const oddsByEventId = new Map<string, PastClosingOdds>();
  const uncachedIds: string[] = [];
  for (const id of eventIds) {
    const hit = readCachedPastOdds(id);
    if (hit) oddsByEventId.set(id, hit);
    else uncachedIds.push(id);
  }

  // Throttle uncached lookups (concurrency 2) through the shared BetsAPI rate limiter.
  const queue = [...uncachedIds];
  const worker = async () => {
    while (queue.length > 0) {
      if (betsCoolingDown() || !betsBudgetAllows("detail")) break;
      const id = queue.shift();
      if (!id) break;
      const res = await fetchPastEventOdds(id, token);
      if (res) oddsByEventId.set(id, res);
    }
  };
  await Promise.all([worker(), worker()]);

  const home = summarizeTeamPanlu(match.home, homeRows, oddsByEventId);
  const away = summarizeTeamPanlu(match.away, awayRows, oddsByEventId);
  const source = home?.source || away?.source || "";
  return { matchId: match.id, source, home, away };
}
