import { fetchBetsApi } from "./bets-client";
import { betsLeagueZh } from "./bets-football";
import { cacheGet, cacheSet } from "./cache";
import type { HistoryMatch, Match, TeamForm } from "./types";
import { localizeTeamName } from "./zh-names";

type Json = Record<string, unknown>;

export interface BetsHistoryPayload {
  h2h: HistoryMatch[];
  formHome: TeamForm | null;
  formAway: TeamForm | null;
}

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

function sameLabel(left: string, right: string): boolean {
  const a = left.replace(/\s+/g, "").toLowerCase();
  const b = right.replace(/\s+/g, "").toLowerCase();
  return Boolean(a && b && a === b);
}

function perspectiveIsHome(home: Json, away: Json, perspective: Match["home"], item: HistoryMatch): boolean | null {
  const homeId = str(home.id);
  const awayId = str(away.id);
  if (perspective.id && homeId && homeId === perspective.id) return true;
  if (perspective.id && awayId && awayId === perspective.id) return false;
  const names = [perspective.name, perspective.nameZh].filter(Boolean);
  const homeNames = [str(home.name), str(home.zh_name), item.homeZh];
  const awayNames = [str(away.name), str(away.zh_name), item.awayZh];
  if (names.some((name) => homeNames.some((label) => sameLabel(name, label)))) return true;
  if (names.some((name) => awayNames.some((label) => sameLabel(name, label)))) return false;
  return null;
}

function toHistory(row: Json, perspective?: Match["home"]): HistoryMatch | null {
  const home = asRecord(row.home);
  const away = asRecord(row.away);
  const scores = scorePair(str(row.ss));
  if (!scores) return null;
  const homeName = str(home.name);
  const awayName = str(away.name);
  if (!homeName || !awayName) return null;
  const half = halfScore(row);
  const item: HistoryMatch = {
    date: historyDate(row.time),
    competition: historyLeague(row),
    homeZh: localizeTeamName(homeName, str(home.zh_name)),
    awayZh: localizeTeamName(awayName, str(away.zh_name)),
    homeScore: scores[0],
    awayScore: scores[1],
    htHome: half.htHome,
    htAway: half.htAway,
  };
  if (!perspective) return item;
  const isHome = perspectiveIsHome(home, away, perspective, item);
  if (isHome == null) return item;
  const scored = isHome ? item.homeScore : item.awayScore;
  const conceded = isHome ? item.awayScore : item.homeScore;
  item.result = scored > conceded ? "胜" : scored < conceded ? "负" : "平";
  return item;
}

function formFromRows(rows: HistoryMatch[], team: Match["home"]): TeamForm | null {
  const matches = rows.filter((row) => row.homeScore != null && row.awayScore != null).slice(0, 10);
  if (!matches.length) return null;
  const results = matches.map((row) => {
    if (row.result) return row.result;
    const home = sameLabel(row.homeZh, team.nameZh) || sameLabel(row.homeZh, team.name);
    const scored = home ? row.homeScore : row.awayScore;
    const conceded = home ? row.awayScore : row.homeScore;
    return scored > conceded ? "胜" : scored < conceded ? "负" : "平";
  });
  for (let index = 0; index < matches.length; index += 1) matches[index] = { ...matches[index], result: results[index] };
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
  const h2h = asArray(results.h2h).map(asRecord).map((row) => toHistory(row)).filter((row): row is HistoryMatch => Boolean(row)).slice(0, 10);
  const formHome = formFromRows(
    asArray(results.home).map(asRecord).map((row) => toHistory(row, match.home)).filter((row): row is HistoryMatch => Boolean(row)),
    match.home,
  );
  const formAway = formFromRows(
    asArray(results.away).map(asRecord).map((row) => toHistory(row, match.away)).filter((row): row is HistoryMatch => Boolean(row)),
    match.away,
  );
  if (!h2h.length && !formHome && !formAway) return null;
  return { h2h, formHome, formAway };
}

function historyTtl(match: Match): number {
  return match.state === "pre" ? 60 * 60_000 : 10 * 60_000;
}

function eventIdOf(match: Match): string {
  return match.betsEventId || (match.id.startsWith("bf-") ? match.id.slice(3) : "");
}

async function fetchHistory(eventId: string, token: string, chinese: boolean): Promise<unknown> {
  return fetchBetsApi(`/v1/event/history?event_id=${encodeURIComponent(eventId)}&qty=10`, token, chinese);
}

export async function loadBetsHistory(match: Match, token: string): Promise<BetsHistoryPayload | null> {
  const eventId = eventIdOf(match);
  if (!token || !/^\d{1,12}$/.test(eventId)) return null;
  const cacheKey = `bets:history:v2:${eventId}:${match.state === "pre" ? "pre" : "live"}`;
  const cached = cacheGet<BetsHistoryPayload>(cacheKey);
  if (cached) return cached;
  try {
    let parsed: BetsHistoryPayload | null = null;
    try {
      parsed = parseBetsHistory(await fetchHistory(eventId, token, true), match);
    } catch {
      parsed = null;
    }
    if (!parsed) parsed = parseBetsHistory(await fetchHistory(eventId, token, false), match);
    if (!parsed) return null;
    cacheSet(cacheKey, parsed, historyTtl(match));
    return parsed;
  } catch {
    return null;
  }
}
