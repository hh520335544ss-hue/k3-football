import { cacheGet, cacheSet } from "./cache";
import { applyLiveScoreFacts, loadLiveScoreMatchFacts } from "./livescore";
import { mergeMatchStats, restoreMatchStats, statsHaveValues } from "./stats-store";
import type { Match } from "./types";

export { mergeMatchStats, statsHaveValues };

const UA = "Mozilla/5.0 (compatible; LvyinDingpan/1.0)";
const ENRICH_BUDGET_MS = 1500;
const CONCURRENCY = 4;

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

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function blankZeroPair(pair: [number | null, number | null] | undefined): [number | null, number | null] | undefined {
  if (!pair) return pair;
  return pair[0] === 0 && pair[1] === 0 ? [null, null] : pair;
}

function sanitizeHalf(stats: Match["stats"]): Match["stats"] {
  if (!stats) return stats;
  const on = stats.shotsOnTarget || [null, null];
  const shots: [number | null, number | null] = [
    stats.shots?.[0] != null && on[0] != null && stats.shots[0] < on[0] ? null : stats.shots?.[0] ?? null,
    stats.shots?.[1] != null && on[1] != null && stats.shots[1] < on[1] ? null : stats.shots?.[1] ?? null,
  ];
  if (shots[0] === 0 && (on[0] || 0) > 0) shots[0] = null;
  if (shots[1] === 0 && (on[1] || 0) > 0) shots[1] = null;
  const fouls = stats.fouls?.[0] === 0 && stats.fouls?.[1] === 0 && (on[0] || 0) + (on[1] || 0) > 0
    ? [null, null] as [null, null]
    : stats.fouls;
  return {
    ...stats,
    possession: blankZeroPair(stats.possession) || stats.possession,
    shots,
    fouls,
  };
}

export function sanitizeMatchStats(stats: Match["stats"]): Match["stats"] {
  if (!stats) return stats;
  const next = sanitizeHalf(stats);
  if (!next) return next;
  if (!stats.halves) return next;
  return {
    ...next,
    halves: {
      first: stats.halves.first ? sanitizeHalf(stats.halves.first) : null,
      second: stats.halves.second ? sanitizeHalf(stats.halves.second) : null,
    },
  };
}

export function stampMatchStats(match: Match): Match {
  const restored = restoreMatchStats({
    ...match,
    stats: sanitizeMatchStats(match.stats),
  });
  const homeCorners = restored.home.corners;
  const awayCorners = restored.away.corners;
  const corners = homeCorners != null && awayCorners != null ? { home: homeCorners, away: awayCorners } : null;
  return {
    ...restored,
    stats: sanitizeMatchStats(restored.stats),
    corners,
    yellowCards: { home: restored.home.yellow, away: restored.away.yellow },
    redCards: { home: restored.home.red, away: restored.away.red },
  };
}

async function mapPool<T>(items: T[], limit: number, deadline: number, worker: (item: T) => Promise<void>): Promise<void> {
  let index = 0;
  async function run() {
    while (index < items.length && Date.now() < deadline) {
      const current = index;
      index += 1;
      await worker(items[current]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));
}

function needsFacts(match: Match): boolean {
  return match.state === "in" || match.state === "post";
}

interface EspnFacts {
  corners: { home: number; away: number } | null;
  yellow: { home: number; away: number };
  red: { home: number; away: number };
  sawCard: boolean;
}

async function fetchEspnSummary(eventId: string, live: boolean): Promise<EspnFacts | null> {
  const cacheKey = `espn:facts:${eventId}:${live ? "in" : "post"}`;
  const cached = cacheGet<EspnFacts>(cacheKey);
  if (cached) return cached;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2800);
  try {
    const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${encodeURIComponent(eventId)}`, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (!res.ok) return null;
    const summary = asRecord(await res.json());
    const teams = asArray(asRecord(summary.boxscore).teams).map(asRecord);
    const headerComps = asArray(asRecord(asArray(asRecord(summary.header).competitions)[0]).competitors).map(asRecord);
    const homeId = str(asRecord(headerComps.find((row) => str(row.homeAway) === "home")?.team).id);
    const awayId = str(asRecord(headerComps.find((row) => str(row.homeAway) === "away")?.team).id);
    const read = (teamId: string, name: string) => {
      const team = teams.find((row) => str(asRecord(row.team).id) === teamId);
      for (const item of asArray(team?.statistics)) {
        const row = asRecord(item);
        if (str(row.name) === name) return num(row.displayValue ?? row.value);
      }
      return null;
    };
    const yellow = { home: 0, away: 0 };
    const red = { home: 0, away: 0 };
    let sawCard = false;
    for (const raw of asArray(summary.keyEvents)) {
      const item = asRecord(raw);
      const teamId = str(asRecord(item.team).id);
      const side = teamId && teamId === awayId ? "away" : teamId && teamId === homeId ? "home" : null;
      if (!side) continue;
      const typeText = str(asRecord(item.type).text || asRecord(item.type).type).toLowerCase();
      if (item.redCard || typeText.includes("red")) {
        red[side] += 1;
        sawCard = true;
      } else if (item.yellowCard || typeText.includes("yellow")) {
        yellow[side] += 1;
        sawCard = true;
      }
    }
    const homeCorners = homeId ? read(homeId, "wonCorners") : null;
    const awayCorners = awayId ? read(awayId, "wonCorners") : null;
    if (homeCorners == null && awayCorners == null && !sawCard) return null;
    const facts: EspnFacts = {
      corners: homeCorners != null && awayCorners != null ? { home: homeCorners, away: awayCorners } : null,
      yellow,
      red,
      sawCard,
    };
    cacheSet(cacheKey, facts, live ? 3_500 : 20 * 60_000);
    return facts;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function applyEspnFacts(match: Match, facts: { corners: { home: number; away: number } | null; yellow: { home: number; away: number }; red: { home: number; away: number }; sawCard: boolean }): Match {
  const homeCorners = match.home.corners ?? facts.corners?.home ?? null;
  const awayCorners = match.away.corners ?? facts.corners?.away ?? null;
  const yellow = facts.sawCard || match.home.yellow || match.away.yellow
    ? { home: match.home.yellow || facts.yellow.home, away: match.away.yellow || facts.yellow.away }
    : { home: match.home.yellow, away: match.away.yellow };
  const red = facts.sawCard || match.home.red || match.away.red
    ? { home: match.home.red || facts.red.home, away: match.away.red || facts.red.away }
    : { home: match.home.red, away: match.away.red };
  return stampMatchStats({
    ...match,
    home: { ...match.home, corners: homeCorners, yellow: yellow.home, red: red.home },
    away: { ...match.away, corners: awayCorners, yellow: yellow.away, red: red.away },
  });
}

export async function enrichFootballStats(matches: Match[]): Promise<Match[]> {
  const deadline = Date.now() + ENRICH_BUDGET_MS;
  const next = matches.map((match) => stampMatchStats(match));
  const liveScoreJobs = next
    .map((match, index) => ({ match, index }))
    .filter(({ match }) => /^ls-\d+$/.test(match.id) && needsFacts(match))
    .sort((a, b) => Number(b.match.state === "in") - Number(a.match.state === "in"));

  await mapPool(liveScoreJobs, CONCURRENCY, deadline, async ({ match, index }) => {
    const eid = match.id.slice(3);
    const goals = (match.home.score ?? 0) + (match.away.score ?? 0);
    const unnamedGoal = (match.events || []).some((event) => (event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal") && (event.unnamed || /^(主队|客队|双方)进球$/.test(event.player || "")));
    const needEvents = (match.state === "in" || match.state === "post") && goals > 0 && (unnamedGoal || !(match.events || []).some((event) => event.scoring || event.type === "goal"));
    const facts = await loadLiveScoreMatchFacts(eid, match.state === "in", match.home.id, match.away.id, needEvents);
    if (facts) next[index] = stampMatchStats(applyLiveScoreFacts(next[index], facts));
  });

  const espnJobs = next
    .map((match, index) => ({ match, index }))
    .filter(({ match }) => /^\d{5,12}$/.test(match.id) && needsFacts(match) && (match.home.corners == null || match.away.corners == null));

  await mapPool(espnJobs, CONCURRENCY, deadline, async ({ match, index }) => {
    const facts = await fetchEspnSummary(match.id, match.state === "in");
    if (facts) next[index] = applyEspnFacts(next[index], facts);
  });

  return next.map((match) => stampMatchStats(match));
}
