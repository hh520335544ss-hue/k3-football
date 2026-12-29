import { buildLiveCommentary } from "./commentary";
import { minuteValue } from "./match-visual";
import type { Match, MatchDetail, MatchEvent } from "./types";

const globalGoals = globalThis as typeof globalThis & {
  __k3LiveGoals?: Map<string, { home: number; away: number; events: MatchEvent[] }>;
};
const liveGoals = globalGoals.__k3LiveGoals ?? new Map<string, { home: number; away: number; events: MatchEvent[] }>();
globalGoals.__k3LiveGoals = liveGoals;

function scoringEvents(events: MatchEvent[] | undefined): MatchEvent[] {
  return (events || []).filter((event) => event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal");
}

function liveMinute(match: Match): string {
  const raw = (match.minute || match.statusText || "").replace(/'/g, "").trim();
  if (/^\d/.test(raw)) return `${raw}'`;
  if (raw === "HT" || raw === "中场") return "45'";
  return "";
}

function goalEvent(match: Match, side: "home" | "away", approximate: boolean, minuteOverride = ""): MatchEvent {
  const team = side === "home" ? match.home : match.away;
  const minute = minuteOverride || (approximate ? liveMinute(match) : "");
  const who = side === "home" ? "主队" : "客队";
  return {
    minute: minute ? (approximate && match.state === "in" ? `约${minute.replace(/^约/, "")}` : minute) : "",
    type: "goal",
    teamId: team.id,
    player: `${who}进球`,
    text: minute ? "进球" : "进球（时间未公布）",
    scoring: true,
    unnamed: true,
  };
}

function inferredGoalMinute(match: Match, side: "home" | "away", goalIndex: number): string {
  const half = side === "home" ? match.htHome : match.htAway;
  if (half != null && goalIndex < half) return "45'";
  return liveMinute(match);
}

function trimGoalsToScore(match: Match): MatchEvent[] {
  const home = match.home.score ?? 0;
  const away = match.away.score ?? 0;
  const seen = { home: 0, away: 0 };
  const kept: MatchEvent[] = [];
  for (const event of match.events || []) {
    const scoring = event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal";
    if (!scoring) {
      kept.push(event);
      continue;
    }
    const side: "home" | "away" = event.teamId && event.teamId === match.away.id ? "away" : "home";
    const limit = side === "home" ? home : away;
    if (seen[side] >= limit) continue;
    seen[side] += 1;
    kept.push(event);
  }
  return kept;
}

function repairApproximateGoals(match: Match): MatchEvent[] {
  const events = [...(match.events || [])];
  const seen = { home: 0, away: 0 };
  return events.map((event) => {
    if (!(event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal")) return event;
    const side: "home" | "away" = event.teamId && event.teamId === match.away.id ? "away" : "home";
    const index = seen[side];
    seen[side] += 1;
    if (!/^约/.test(event.minute || "")) return event;
    const half = side === "home" ? match.htHome : match.htAway;
    if (half != null && index < half && event.minute !== "约45'") return { ...event, minute: "约45'" };
    return event;
  });
}

export function ensureGoalEvents<T extends Match>(match: T): T {
  if (match.state === "pre") return match;
  const repaired = repairApproximateGoals(match);
  if (repaired !== match.events && repaired.some((event, index) => event !== match.events[index])) {
    match = { ...match, events: repaired };
  }
  const home = match.home.score ?? 0;
  const away = match.away.score ?? 0;
  if (home + away <= 0) return match;
  const trimmed = trimGoalsToScore(match);
  if (trimmed !== match.events) match = { ...match, events: trimmed };
  const existing = scoringEvents(match.events);
  const homeGoals = existing.filter((event) => event.teamId === match.home.id || event.teamId !== match.away.id).length;
  const awayGoals = existing.filter((event) => event.teamId === match.away.id).length;
  if (existing.length === home + away && existing.every((event) => event.minute || match.state !== "in")) return match;
  const events = [...(match.events || [])];
  const approximate = match.state === "in";
  for (let i = homeGoals; i < home; i += 1) events.push(goalEvent(match, "home", approximate, approximate ? inferredGoalMinute(match, "home", i) : ""));
  for (let i = awayGoals; i < away; i += 1) events.push(goalEvent(match, "away", approximate, approximate ? inferredGoalMinute(match, "away", i) : ""));
  const capped = trimGoalsToScore({ ...match, events });
  if (capped.length === (match.events || []).length && capped.every((event, index) => event === match.events[index])) return match;
  const next = { ...match, events: capped };
  const detail = next as T & Partial<MatchDetail>;
  if ("commentary" in match || detail.commentary) {
    return { ...next, commentary: buildLiveCommentary(next) } as T;
  }
  return next;
}

export function recordLiveGoals<T extends Match>(match: T): T {
  if (match.state !== "in") return ensureGoalEvents(match);
  const home = match.home.score ?? 0;
  const away = match.away.score ?? 0;
  const previous = liveGoals.get(match.id);
  let events = repairApproximateGoals({ ...match, events: match.events || [] });
  if (previous) {
    const added: MatchEvent[] = [];
    for (let i = previous.home; i < home; i += 1) added.push(goalEvent(match, "home", true));
    for (let i = previous.away; i < away; i += 1) added.push(goalEvent(match, "away", true));
    const named = scoringEvents(events).some((event) => event.minute && !/^约/.test(event.minute) && event.player && !event.unnamed);
    if (!named && added.length && scoringEvents(events).length < home + away) events = [...events, ...added];
    else if (scoringEvents(events).length < scoringEvents(previous.events).length) events = previous.events;
  }
  const next = ensureGoalEvents({ ...match, events: trimGoalsToScore({ ...match, events: repairApproximateGoals({ ...match, events }) }) });
  liveGoals.set(match.id, { home, away, events: next.events || [] });
  if (liveGoals.size > 4_000) {
    const oldest = liveGoals.keys().next().value;
    if (oldest) liveGoals.delete(oldest);
  }
  return next;
}

export function attachBoardGoals<T extends Match>(matches: T[], remembered: Array<Match | null | undefined> = []): T[] {
  return matches.map((match) => {
    const snap = remembered.find((item) => item && (item.id === match.id || (match.betsEventId && item.betsEventId === match.betsEventId)));
    const snapGoals = scoringEvents(snap?.events);
    const matchGoals = scoringEvents(match.events);
    const snapBetter = Boolean(snap) && snapGoals.length >= matchGoals.length && snapGoals.some((event) => event.minute && !/^约/.test(event.minute) && event.player && !event.unnamed);
    const richer = snap && snapBetter
      && (snap.home.score ?? null) === (match.home.score ?? null)
      && (snap.away.score ?? null) === (match.away.score ?? null)
      ? { ...match, events: snap.events }
      : match;
    return recordLiveGoals(richer);
  });
}

export function lastGoalText(match: Match): string {
  const goals = scoringEvents(match.events).filter((event) => event.minute);
  const last = [...goals].sort((a, b) => minuteValue(a.minute) - minuteValue(b.minute) || Number(/^约/.test(a.minute)) - Number(/^约/.test(b.minute))).at(-1);
  if (!last) return "";
  const named = last.player && !/^(主队|客队|双方)/.test(last.player) && !last.unnamed ? last.player : "";
  const side = last.teamId && last.teamId === match.away.id ? match.away.nameZh : match.home.nameZh;
  const who = named || side || (last.teamId === match.away.id ? "客队" : "主队");
  return `${who} ${last.minute}`.trim();
}
