import { fetchBetsApi } from "./bets-client";
import { betsLeagueZh } from "./bets-football";
import { cacheGet, cacheSet } from "./cache";
import { sameClubIdentity } from "./history-side";
import type { HistoryMatch, Match, TeamForm } from "./types";
import { localizeTeamName } from "./zh-names";

type Json = Record<string, unknown>;

export interface BetsHistoryPayload {
  h2h: HistoryMatch[];
  formHome: TeamForm | null;
  formAway: TeamForm | null;
}

export type BetsHistoryLoad =
  | { status: "ok"; payload: BetsHistoryPayload }
  | { status: "empty" }
  | { status: "failed" };

function asRecord(value: unknown): Json {
  return value && typeof value === "object" ? (value as Json) : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function str(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function scorePair(raw: string): [number, number] | null {
  const match = raw.trim().match(/^(\d+)\s*[-:]\s*(\d+)/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2])];
}

function historyDate(raw: unknown): string {
  const seconds = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(seconds) || seconds <= 0) return "";
  return new Date(seconds * 1000).toISOString().slice(0, 10);
}

function halfScore(row: Json): { htHome: number | null; htAway: number | null } {
  const scores = asRecord(row.scores);
  const first = asRecord(scores["1"] || scores.ht || scores.half);
  const htHome = Number(first.home);
  const htAway = Number(first.away);
  return {
    htHome: Number.isFinite(htHome) ? htHome : null,
    htAway: Number.isFinite(htAway) ? htAway : null,
  };
}

function historyLeague(row: Json): string {
  const league = asRecord(row.league);
  return betsLeagueZh(str(league.name), str(league.zh_name), str(league.cc));
}

function historyContext(row: Json, match?: Match): string {
  const league = asRecord(row.league);
  return `${str(league.name)} ${str(league.zh_name)} ${str(league.cc)} ${historyLeague(row)} ${match?.leagueName || ""} ${match?.leagueNameZh || ""}`;
}

function inferMajorityTeamId(rows: Json[]): string {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const hId = str(asRecord(row.home).id);
    const aId = str(asRecord(row.away).id);
    if (hId) counts.set(hId, (counts.get(hId) || 0) + 1);
    if (aId && aId !== hId) counts.set(aId, (counts.get(aId) || 0) + 1);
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

function perspectiveIsHome(home: Json, away: Json, perspective: Match["home"], inferredId = ""): boolean | null {
  const homeId = str(home.id);
  const awayId = str(away.id);
  if (inferredId) {
    if (homeId === inferredId && awayId !== inferredId) return true;
    if (awayId === inferredId && homeId !== inferredId) return false;
  }
  if (perspective.id && homeId && homeId === perspective.id) return true;
  if (perspective.id && awayId && awayId === perspective.id) return false;
  const homeHit = sameClubIdentity({ id: homeId, name: str(home.name) }, perspective);
  const awayHit = sameClubIdentity({ id: awayId, name: str(away.name) }, perspective);
  if (homeHit && !awayHit) return true;
  if (awayHit && !homeHit) return false;
  return null;
}

function toHistory(row: Json, match: Match, perspective?: Match["home"], inferredId = ""): HistoryMatch | null {
  const home = asRecord(row.home);
  const away = asRecord(row.away);
  const scores = scorePair(str(row.ss));
  if (!scores) return null;
  const homeName = str(home.name);
  const awayName = str(away.name);
  if (!homeName || !awayName) return null;
  const half = halfScore(row);
  const context = historyContext(row, match);
  const item: HistoryMatch = {
    eventId: str(row.id) || undefined,
    date: historyDate(row.time),
    competition: historyLeague(row),
    homeZh: localizeTeamName(homeName, str(home.zh_name), context),
    awayZh: localizeTeamName(awayName, str(away.zh_name), context),
    homeScore: scores[0],
    awayScore: scores[1],
    htHome: half.htHome,
    htAway: half.htAway,
    homeId: str(home.id),
    awayId: str(away.id),
    homeName,
    awayName,
  };
  if (!perspective) return item;
  const isHome = perspectiveIsHome(home, away, perspective, inferredId);
  if (isHome == null) return item;
  const scored = isHome ? item.homeScore : item.awayScore;
  const conceded = isHome ? item.awayScore : item.homeScore;
  item.result = scored > conceded ? "胜" : scored < conceded ? "负" : "平";
  return item;
}

function formFromRows(rows: HistoryMatch[], team: Match["home"]): TeamForm | null {
  const matches = rows.filter((row) => row.homeScore != null && row.awayScore != null && row.result).slice(0, 10);
  if (!matches.length) return null;
  const results = matches.map((row) => row.result as "胜" | "平" | "负");
  return {
    nameZh: team.nameZh,
    results,
    matches,
    wins: results.filter((item) => item === "胜").length,
    draws: results.filter((item) => item === "平").length,
    losses: results.filter((item) => item === "负").length,
    over25: matches.filter((row) => row.homeScore + row.awayScore > 2.5).length,
  };
}

export function parseBetsHistory(payload: unknown, match: Match): BetsHistoryPayload | null {
  const results = asRecord(asRecord(payload).results || payload);
  const h2h = asArray(results.h2h).map(asRecord).map((row) => toHistory(row, match)).filter((row): row is HistoryMatch => Boolean(row)).slice(0, 10);
  const rawHomeRows = asArray(results.home).map(asRecord);
  const rawAwayRows = asArray(results.away).map(asRecord);
  const homeBetsId = inferMajorityTeamId(rawHomeRows);
  const awayBetsId = inferMajorityTeamId(rawAwayRows);
  const formHome = formFromRows(
    rawHomeRows.map((row) => toHistory(row, match, match.home, homeBetsId)).filter((row): row is HistoryMatch => Boolean(row)),
    match.home,
  );
  const formAway = formFromRows(
    rawAwayRows.map((row) => toHistory(row, match, match.away, awayBetsId)).filter((row): row is HistoryMatch => Boolean(row)),
    match.away,
  );
  if (!h2h.length && !formHome && !formAway) return null;
  return { h2h, formHome, formAway };
}

function eventIdOf(match: Match): string {
  return match.betsEventId || (match.id.startsWith("bf-") ? match.id.slice(3) : "");
}

async function fetchHistory(eventId: string, token: string, chinese: boolean): Promise<unknown> {
  return fetchBetsApi(`/v1/event/history?event_id=${encodeURIComponent(eventId)}&qty=10`, token, chinese);
}

export async function loadBetsHistoryResult(match: Match, token: string): Promise<BetsHistoryLoad> {
  const eventId = eventIdOf(match);
  if (!token || !/^\d{1,12}$/.test(eventId)) return { status: "empty" };
  const cacheKey = `bets:history:v5:${eventId}`;
  const cached = cacheGet<BetsHistoryLoad>(cacheKey);
  if (cached) return cached;
  try {
    let parsed: BetsHistoryPayload | null = null;
    let failed = false;
    try {
      parsed = parseBetsHistory(await fetchHistory(eventId, token, true), match);
    } catch {
      failed = true;
      parsed = null;
    }
    if (!parsed) {
      try {
        parsed = parseBetsHistory(await fetchHistory(eventId, token, false), match);
        failed = false;
      } catch {
        failed = true;
      }
    }
    if (parsed) {
      const ok = { status: "ok" as const, payload: parsed };
      cacheSet(cacheKey, ok, 60 * 60_000);
      return ok;
    }
    if (failed) return { status: "failed" };
    const empty = { status: "empty" as const };
    cacheSet(cacheKey, empty, 60 * 60_000);
    return empty;
  } catch {
    return { status: "failed" };
  }
}

export async function loadBetsHistory(match: Match, token: string): Promise<BetsHistoryPayload | null> {
  const loaded = await loadBetsHistoryResult(match, token);
  return loaded.status === "ok" ? loaded.payload : null;
}
