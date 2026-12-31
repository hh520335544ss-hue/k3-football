import { betsBudgetAllows, betsCoolingDown, fetchBetsApi } from "./bets-client";
import { eventsFromView, mapBetsFootball } from "./bets-football";
import { cacheGet } from "./cache";
import { loadLiveScoreBoard, loadLiveScoreMatchFacts } from "./livescore";
import { kickoffWithinMinutes, squadMarksAgree } from "./fixture-match";
import { findMatchSnapshot, rememberMatchSnapshots } from "./match-snapshot";
import type { Match, MatchDetail, MatchEvent } from "./types";

type Json = Record<string, unknown>;

const globalSync = globalThis as typeof globalThis & {
  __k3GoalSync?: { busy: boolean; seen: Map<string, string> };
};
const syncState = globalSync.__k3GoalSync ?? { busy: false, seen: new Map<string, string>() };
globalSync.__k3GoalSync = syncState;

const LIVE_SCORE_CAP = 8;
const BETS_VIEW_CAP = 4;

function asRecord(value: unknown): Json {
  return value && typeof value === "object" ? (value as Json) : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function scoreKey(match: Match): string {
  return `${match.home.score ?? ""}-${match.away.score ?? ""}`;
}

function scoringGoal(event: MatchEvent): boolean {
  return Boolean(event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal");
}

function namedGoal(event: MatchEvent): boolean {
  if (!scoringGoal(event) || !event.minute || /^约/.test(event.minute) || event.unnamed) return false;
  return Boolean(event.player) && !/^(主队|客队|双方)进球$/.test(event.player);
}

function realGoals(events: MatchEvent[] | undefined): boolean {
  const goals = (events || []).filter(scoringGoal);
  return goals.length > 0 && goals.every(namedGoal);
}

function needsRealMinutes(match: Match): boolean {
  if (match.state !== "in" && match.state !== "post") return false;
  const goals = (match.home.score ?? 0) + (match.away.score ?? 0);
  if (goals <= 0) return false;
  const named = (match.events || []).filter(namedGoal).length;
  return named < goals || !realGoals(match.events);
}

function fold(value: string): string {
  return value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\u4e00-\u9fff]+/g, "");
}

function namesClose(left: string, right: string): boolean {
  const a = fold(left);
  const b = fold(right);
  if (!a || !b || a.length < 2 || b.length < 2) return false;
  return a === b || (a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a)));
}

function squadClose(left: string, right: string): boolean {
  return Boolean(left && right && squadMarksAgree(left, right) && namesClose(left, right));
}

function sameFixture(match: Match, item: Match): boolean {
  if (item.id === match.id) return true;
  if (!kickoffWithinMinutes(match.kickoff || "", item.kickoff || "", 30)) return false;
  if (match.betsEventId && (item.betsEventId === match.betsEventId || item.id === `bf-${match.betsEventId}`)) {
    const homeHit = [match.home.name, match.home.nameZh].some((name) => [item.home.name, item.home.nameZh].some((other) => squadClose(name, other)));
    const awayHit = [match.away.name, match.away.nameZh].some((name) => [item.away.name, item.away.nameZh].some((other) => squadClose(name, other)));
    return homeHit && awayHit;
  }
  const home = [match.home.name, match.home.nameZh];
  const away = [match.away.name, match.away.nameZh];
  return home.some((name) => [item.home.name, item.home.nameZh].some((other) => squadClose(name, other)))
    && away.some((name) => [item.away.name, item.away.nameZh].some((other) => squadClose(name, other)));
}

function rememberEvents(match: Match, events: MatchEvent[], source?: Match | null): void {
  if (!realGoals(events)) return;
  if (source && source.id !== match.id && !sameFixture(match, source)) return;
  rememberMatchSnapshots([{
    ...match,
    state: source?.state && source.state !== "pre" ? source.state : match.state,
    statusText: source?.state === "in" || source?.state === "post" ? (source.statusText || match.statusText) : match.statusText,
    minute: source?.minute || match.minute,
    home: { ...match.home, score: match.state === "pre" ? null : source?.home.score ?? match.home.score },
    away: { ...match.away, score: match.state === "pre" ? null : source?.away.score ?? match.away.score },
    events: match.state === "pre" ? [] : events,
  }]);
}

async function liveScoreId(match: Match): Promise<string> {
  if (match.id.startsWith("ls-")) return match.id.slice(3);
  const snap = findMatchSnapshot(match);
  if (snap?.id.startsWith("ls-")) return snap.id.slice(3);
  try {
    const board = await loadLiveScoreBoard("soccer", match.singaporeDate, match.state === "in", true);
    const hit = board.find((item) => item.id.startsWith("ls-") && sameFixture(match, item));
    return hit ? hit.id.slice(3) : "";
  } catch {
    return "";
  }
}

async function syncFromLiveScore(match: Match): Promise<boolean> {
  const eid = await liveScoreId(match);
  if (!eid) return false;
  const facts = await loadLiveScoreMatchFacts(eid, match.state === "in", match.home.id, match.away.id, true);
  if (!facts?.events?.length || !realGoals(facts.events)) return false;
  rememberEvents(match, facts.events);
  return true;
}

async function syncFromBetsView(match: Match, token: string): Promise<boolean> {
  const eventId = match.betsEventId || (match.id.startsWith("bf-") ? match.id.slice(3) : "");
  if (!token || !/^\d{1,12}$/.test(eventId)) return false;
  const cached = cacheGet<MatchDetail>(`bf:detail:${eventId}:${token.slice(-6)}`);
  if (cached && realGoals(cached.events)) {
    rememberEvents(match, cached.events, cached);
    return true;
  }
  if (betsCoolingDown() || !betsBudgetAllows("detail") || !betsBudgetAllows("corner")) return false;
  const payload = await fetchBetsApi(`/v1/event/view?event_id=${encodeURIComponent(eventId)}`, token);
  const row = asRecord(asArray(payload.results)[0] || payload.results);
  const mapped = mapBetsFootball(row);
  const events = eventsFromView(row, match.home.id, match.away.id, [match.home.name, match.home.nameZh], [match.away.name, match.away.nameZh]);
  if (!realGoals(events)) return false;
  rememberEvents(match, events, mapped);
  return true;
}

async function runGoalSync(matches: Match[], token: string): Promise<void> {
  const targets = matches.filter(needsRealMinutes);
  let liveScoreCalls = 0;
  let betsCalls = 0;
  for (const match of targets) {
    const key = `${match.id}:${scoreKey(match)}`;
    if (syncState.seen.get(match.id) === key) continue;
    const snap = findMatchSnapshot(match);
    if (snap && realGoals(snap.events) && scoreKey(snap) === scoreKey(match)) {
      syncState.seen.set(match.id, key);
      continue;
    }
    let filled = false;
    if (liveScoreCalls < LIVE_SCORE_CAP) {
      liveScoreCalls += 1;
      try {
        filled = await syncFromLiveScore(match);
      } catch {
        filled = false;
      }
    }
    if (!filled && token && betsCalls < BETS_VIEW_CAP) {
      betsCalls += 1;
      try {
        filled = await syncFromBetsView(match, token);
      } catch {
        filled = false;
      }
    }
    if (filled) syncState.seen.set(match.id, key);
  }
  if (syncState.seen.size > 4000) syncState.seen.clear();
}

export function scheduleGoalSync(matches: Match[], token: string): void {
  if (syncState.busy || !matches.length) return;
  syncState.busy = true;
  void runGoalSync(matches, token).catch(() => undefined).finally(() => {
    syncState.busy = false;
  });
}
