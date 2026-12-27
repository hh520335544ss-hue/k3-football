import { fetchBetsApi } from "./bets-client";
import { cacheGet, cacheSet } from "./cache";
import type { HistoryMatch, Match, TeamForm } from "./types";
import { canonicalLeagueLabel } from "./league-labels";
import { localizeTeamName } from "./zh-names";

type Json = Record<string, unknown>;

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

function toHistory(row: Json, perspective?: Match["home"]): HistoryMatch | null {
  const home = asRecord(row.home);
  const away = asRecord(row.away);
  const scores = scorePair(str(row.ss));
  if (!scores) return null;
  const homeName = str(home.name);
  const awayName = str(away.name);
  if (!homeName || !awayName) return null;
  const item: HistoryMatch = {
    date: historyDate(row.time),
    competition: canonicalLeagueLabel(str(asRecord(row.league).name)) || str(asRecord(row.league).name) || "近期赛事",
    homeZh: localizeTeamName(homeName, str(home.zh_name)),
    awayZh: localizeTeamName(awayName, str(away.zh_name)),
    homeScore: scores[0],
    awayScore: scores[1],
  };
  if (!perspective) return item;
  const homeId = str(home.id);
  const isHome = homeId && perspective.id ? homeId === perspective.id : item.homeZh === perspective.nameZh || homeName === perspective.name;
  const scored = isHome ? item.homeScore : item.awayScore;
  const conceded = isHome ? item.awayScore : item.homeScore;
  item.result = scored > conceded ? "胜" : scored < conceded ? "负" : "平";
  return item;
}

function formFromRows(rows: HistoryMatch[], team: Match["home"]): TeamForm | null {
  const matches = rows.filter((row) => row.homeScore != null && row.awayScore != null).slice(0, 10);
  if (!matches.length) return null;
  const results = matches.map((row) => row.result || "平");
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

export async function loadBetsHistory(match: Match, token: string): Promise<{
  h2h: HistoryMatch[];
  formHome: TeamForm | null;
  formAway: TeamForm | null;
} | null> {
  const eventId = match.betsEventId || (match.id.startsWith("bf-") ? match.id.slice(3) : "");
  if (!token || !/^\d{1,12}$/.test(eventId)) return null;
  const cacheKey = `bets:history:${eventId}:${token.slice(-6)}`;
  const cached = cacheGet<{ h2h: HistoryMatch[]; formHome: TeamForm | null; formAway: TeamForm | null }>(cacheKey);
  if (cached) return cached;
  try {
    const json = await fetchBetsApi(`/v1/event/history?event_id=${encodeURIComponent(eventId)}&qty=10`, token, true);
    const results = asRecord(json.results);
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
    const payload = { h2h, formHome, formAway };
    cacheSet(cacheKey, payload, 10 * 60_000);
    return payload;
  } catch {
    return null;
  }
}
