import { buildLiveCommentary } from "./commentary";
import { eventSideOf, inferGoalSidesFromScore } from "./finish";
import { minuteValue } from "./match-visual";
import { playerDisplayName } from "./player-zh";
import type { Match, MatchDetail, MatchEvent } from "./types";

const globalGoals = globalThis as typeof globalThis & {
  __k3LiveGoals?: Map<string, { home: number; away: number; events: MatchEvent[] }>;
};
const liveGoals = globalGoals.__k3LiveGoals ?? new Map<string, { home: number; away: number; events: MatchEvent[] }>();
globalGoals.__k3LiveGoals = liveGoals;

function scoringEvents(events: MatchEvent[] | undefined): MatchEvent[] {
  return (events || []).filter((event) => event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal");
}

function isFillerGoal(event: MatchEvent): boolean {
  if (!(event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal")) return false;
  if (/^约/.test(event.minute || "")) return true;
  return !event.minute && (Boolean(event.unnamed) || /时间未公布|进球/.test(event.text || ""));
}

function realScoringEvents(events: MatchEvent[] | undefined): MatchEvent[] {
  return scoringEvents(events).filter((event) => !isFillerGoal(event));
}

function liveMinute(match: Match): string {
  const raw = (match.minute || match.statusText || "").replace(/'/g, "").trim();
  if (/^\d/.test(raw)) return `${raw}'`;
  if (raw === "HT" || raw === "中场") return "45'";
  return "";
}

function creditedSide(match: Match, event: MatchEvent): "home" | "away" | "" {
  const side = eventSideOf(event, match.home.id, match.away.id);
  if (side === "unknown") return "";
  if (event.type === "own-goal") return side === "home" ? "away" : "home";
  return side;
}

function goalEvent(match: Match, side: "home" | "away", approximate: boolean, minuteOverride?: string): MatchEvent {
  const team = side === "home" ? match.home : match.away;
  const minute = minuteOverride !== undefined ? minuteOverride : (approximate ? liveMinute(match) : "");
  const who = side === "home" ? "主队" : "客队";
  return {
    minute: minute ? (approximate && match.state === "in" ? `约${minute.replace(/^约/, "")}` : minute) : "",
    type: "goal",
    teamId: team.id,
    player: `${who}进球`,
    text: minute ? "进球" : (match.state === "post" ? "进球（时间未公布）" : "进球"),
    scoring: true,
    unnamed: true,
  };
}

function inferredGoalMinute(match: Match, side: "home" | "away", goalIndex: number): string {
  const half = side === "home" ? match.htHome : match.htAway;
  if (half != null && goalIndex < half) return "45'";
  return liveMinute(match);
}

function storedFillerMinutes(match: Match, side: "home" | "away"): string[] {
  const stored = liveGoals.get(match.id)?.events || [];
  return scoringEvents(stored)
    .filter((event) => isFillerGoal(event) && creditedSide(match, event) === side && event.minute)
    .map((event) => event.minute);
}

function minuteKey(minute: string | undefined): string {
  return (minute || "").replace(/^约/, "").replace(/'/g, "");
}

export function dropApproxGoalDuplicates(events: MatchEvent[] | undefined): MatchEvent[] {
  const rows = events || [];
  const fillers = new Map<string, MatchEvent>();
  for (const event of scoringEvents(rows)) {
    if (!isFillerGoal(event)) continue;
    const key = minuteKey(event.minute);
    if (key && !fillers.has(key)) fillers.set(key, event);
  }
  const realMinutes = new Set(
    scoringEvents(rows)
      .filter((event) => !isFillerGoal(event) && minuteKey(event.minute))
      .map((event) => minuteKey(event.minute)),
  );
  if (!realMinutes.size) return rows;
  const kept: MatchEvent[] = [];
  for (const event of rows) {
    if (isFillerGoal(event) && realMinutes.has(minuteKey(event.minute))) continue;
    const filler = !isFillerGoal(event) && (event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal")
      ? fillers.get(minuteKey(event.minute))
      : undefined;
    if (filler?.teamId && !event.teamId) {
      kept.push({
        ...event,
        teamId: filler.teamId,
        player: event.player && !event.unnamed ? event.player : (filler.player || event.player),
      });
      continue;
    }
    kept.push(event);
  }
  const claimed = new Set<MatchEvent>();
  for (const filler of scoringEvents(kept).filter(isFillerGoal)) {
    if (!filler.teamId) continue;
    const fillerMinute = Number(minuteKey(filler.minute));
    if (!Number.isFinite(fillerMinute)) continue;
    const candidates = kept.filter((event) => {
      if (claimed.has(event) || isFillerGoal(event) || event.teamId) return false;
      if (!(event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal")) return false;
      const minute = Number(minuteKey(event.minute));
      return Number.isFinite(minute) && Math.abs(minute - fillerMinute) <= 2;
    });
    if (candidates.length !== 1) continue;
    const target = candidates[0];
    claimed.add(target);
    const index = kept.indexOf(target);
    if (index >= 0) {
      kept[index] = {
        ...target,
        teamId: filler.teamId,
        player: target.player && !target.unnamed ? target.player : (filler.player || target.player),
      };
    }
  }
  return kept;
}

function genericGoal(event: MatchEvent): boolean {
  const player = (event.player || "").trim();
  return Boolean(event.unnamed) || /^(主队|客队|双方)进球$/.test(player) || /^(点球|头球|乌龙)$/.test(player) || isFillerGoal(event);
}

function playerKey(event: MatchEvent): string {
  return (event.player || "").toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, "");
}

function sameGoalSide(match: Match, left: MatchEvent, right: MatchEvent): boolean {
  if (left.teamId && right.teamId && left.teamId === right.teamId) return true;
  const leftSide = creditedSide(match, left);
  const rightSide = creditedSide(match, right);
  return Boolean(leftSide && rightSide && leftSide === rightSide);
}

function foreignTeam(match: Match, event: MatchEvent): boolean {
  return Boolean(event.teamId) && event.teamId !== match.home.id && event.teamId !== match.away.id;
}

function sameRecordedGoal(match: Match, left: MatchEvent, right: MatchEvent): boolean {
  const gap = Math.abs(minuteValue(left.minute) - minuteValue(right.minute));
  if (!Number.isFinite(gap) || gap > 2) return false;
  const leftKey = playerKey(left);
  const rightKey = playerKey(right);
  if (leftKey && leftKey === rightKey && !genericGoal(left) && !genericGoal(right)) return true;
  if (sameGoalSide(match, left, right) && (genericGoal(left) || genericGoal(right))) return true;
  if ((foreignTeam(match, left) || foreignTeam(match, right) || genericGoal(left) || genericGoal(right)) && gap <= 2) return true;
  return false;
}

function preferGoal(left: MatchEvent, right: MatchEvent): MatchEvent {
  const leftApprox = /^约/.test(left.minute || "");
  const rightApprox = /^约/.test(right.minute || "");
  if (leftApprox !== rightApprox) return leftApprox ? right : left;
  if (genericGoal(left) !== genericGoal(right)) return genericGoal(left) ? right : left;
  return left;
}

export function dedupeRecordedGoals(match: Match): MatchEvent[] {
  const events = [...(match.events || [])];
  const drop = new Set<MatchEvent>();
  const goals = scoringEvents(events);
  for (let i = 0; i < goals.length; i += 1) {
    const left = goals[i];
    if (drop.has(left)) continue;
    for (let j = i + 1; j < goals.length; j += 1) {
      const right = goals[j];
      if (drop.has(right) || !sameRecordedGoal(match, left, right)) continue;
      const kept = preferGoal(left, right);
      drop.add(kept === left ? right : left);
      if (kept !== left) break;
    }
  }
  return drop.size ? events.filter((event) => !drop.has(event)) : events;
}

function trimGoalsToScore(match: Match): MatchEvent[] {
  const home = match.home.score ?? 0;
  const away = match.away.score ?? 0;
  const total = home + away;
  const real = realScoringEvents(match.events);
  const fillers = scoringEvents(match.events).filter(isFillerGoal);
  const keepFillers = Math.max(0, total - real.length);
  const keptFillers = fillers.slice(0, keepFillers);
  const kept: MatchEvent[] = [];
  const seen = { home: 0, away: 0 };
  for (const event of match.events || []) {
    const scoring = event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal";
    if (!scoring) {
      kept.push(event);
      continue;
    }
    if (isFillerGoal(event) && !keptFillers.includes(event)) continue;
    if (!isFillerGoal(event) && !real.includes(event)) continue;
    const side = creditedSide(match, event);
    if (side === "home" || side === "away") {
      const limit = side === "home" ? home : away;
      if (seen[side] >= limit) continue;
      seen[side] += 1;
    } else if (seen.home + seen.away >= total) {
      continue;
    }
    kept.push(event);
  }
  return kept;
}

function repairApproximateGoals(match: Match): MatchEvent[] {
  const events = [...(match.events || [])];
  const counts = new Map<string, number>();
  for (const event of events) {
    if (!(event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal")) continue;
    if (/^约/.test(event.minute || "")) {
      counts.set(event.minute, (counts.get(event.minute) || 0) + 1);
    }
  }
  // Never overwrite distinct captured minutes (e.g. 约12', 约31') with 约45'.
  // If multiple unnamed goals share the same fake approximate minute (e.g. two 约45'), drop the fake minute.
  return events.map((event) => {
    if (!(event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal")) return event;
    if (/^约/.test(event.minute || "") && (counts.get(event.minute) || 0) > 1) {
      return { ...event, minute: "", text: match.state === "post" ? "进球（时间未公布）" : "进球" };
    }
    return event;
  });
}

function rememberLiveGoals(match: Match): void {
  if (match.state !== "in" || !match.id) return;
  liveGoals.set(match.id, {
    home: match.home.score ?? 0,
    away: match.away.score ?? 0,
    events: match.events || [],
  });
  if (liveGoals.size > 4_000) {
    const oldest = liveGoals.keys().next().value;
    if (oldest) liveGoals.delete(oldest);
  }
}

function withCommentary<T extends Match>(match: T, previous: T): T {
  const detail = match as T & Partial<MatchDetail>;
  if ("commentary" in previous || detail.commentary) {
    return { ...match, commentary: buildLiveCommentary(match) } as T;
  }
  return match;
}

export function capDetailGoals<T extends Match>(detail: T, list?: Pick<Match, "home" | "away"> | null): T {
  const detailAuthFinished = detail.state === "post"
    && (detail.id.startsWith("ls-") || /^\d{6,}$/.test(detail.id))
    && detail.home.score != null
    && detail.away.score != null;
  if (detailAuthFinished) return ensureGoalEvents(detail);
  const listHome = list?.home.score;
  const listAway = list?.away.score;
  const scored = listHome != null && listAway != null && (listHome !== detail.home.score || listAway !== detail.away.score)
    ? { ...detail, home: { ...detail.home, score: listHome }, away: { ...detail.away, score: listAway } }
    : detail;
  return ensureGoalEvents(scored);
}

export function ensureGoalEvents<T extends Match>(match: T): T {
  if (match.state === "pre") return match;
  const deduped = dedupeRecordedGoals({ ...match, events: dropApproxGoalDuplicates(match.events) });
  if (deduped.length !== (match.events || []).length || deduped.some((event, index) => event !== match.events[index])) {
    match = { ...match, events: deduped };
  }
  const scoredHome = match.home.score ?? 0;
  const scoredAway = match.away.score ?? 0;
  if (scoredHome + scoredAway > 0 && realScoringEvents(match.events).length >= scoredHome + scoredAway) {
    const withoutFillers = (match.events || []).filter((event) => !isFillerGoal(event));
    if (withoutFillers.length !== (match.events || []).length) match = { ...match, events: withoutFillers };
  }
  const assigned = inferGoalSidesFromScore(match);
  match = assigned;
  const repaired = repairApproximateGoals(match);
  if (repaired.some((event, index) => event !== match.events[index])) {
    match = { ...match, events: repaired };
  }
  if (match.home.score == null || match.away.score == null) {
    rememberLiveGoals(match);
    return match;
  }
  const home = match.home.score;
  const away = match.away.score;
  if (home + away <= 0) {
    const withoutGoals = (match.events || []).filter((event) => !(event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal"));
    const next = withoutGoals.length === (match.events || []).length ? match : { ...match, events: withoutGoals };
    rememberLiveGoals(next);
    return next;
  }
  const trimmed = trimGoalsToScore(match);
  if (trimmed.length !== (match.events || []).length || trimmed.some((event, index) => event !== match.events[index])) {
    match = { ...match, events: trimmed };
  }
  const real = realScoringEvents(match.events);
  const fillers = scoringEvents(match.events).filter(isFillerGoal);
  const missing = Math.max(0, home + away - real.length);
  if (missing === 0) {
    const withoutFillers = (match.events || []).filter((event) => !isFillerGoal(event));
    const next = withoutFillers.length === (match.events || []).length ? match : { ...match, events: withoutFillers };
    rememberLiveGoals(next);
    return next === match ? match : withCommentary(next, match);
  }
  const events = [...(match.events || [])];
  const keptFillers = fillers.slice(0, missing);
  if (keptFillers.length !== fillers.length) {
    const drop = new Set(fillers.slice(missing));
    match = { ...match, events: events.filter((event) => !drop.has(event)) };
  }
  const currentFillers = scoringEvents(match.events).filter(isFillerGoal);
  const credited = { home: 0, away: 0 };
  for (const event of scoringEvents(match.events)) {
    const side = creditedSide(match, event);
    if (side === "home" || side === "away") credited[side] += 1;
  }
  const approximate = match.state === "in";
  const nextEvents = [...(match.events || [])];
  const usedStored = { home: 0, away: 0 };
  const toAdd = missing - currentFillers.length;
  const usedApproxMinutes = new Set(
    scoringEvents(nextEvents).filter((e) => /^约/.test(e.minute || "")).map((e) => e.minute),
  );
  const addFiller = (side: "home" | "away", index: number) => {
    const stored = storedFillerMinutes(match, side)[usedStored[side]];
    usedStored[side] += 1;
    let minute = "";
    if (stored && !usedApproxMinutes.has(stored)) {
      minute = stored;
    } else if (approximate && toAdd === 1) {
      const candidate = inferredGoalMinute(match, side, index);
      const tagged = candidate ? `约${candidate.replace(/^约/, "")}` : "";
      if (tagged && !usedApproxMinutes.has(tagged)) minute = candidate;
    }
    if (minute) usedApproxMinutes.add(`约${minute.replace(/^约/, "")}`);
    nextEvents.push(goalEvent(match, side, approximate, minute));
  };
  let fillerIndex = { home: credited.home, away: credited.away };
  for (let i = currentFillers.length; i < missing; i += 1) {
    const side: "home" | "away" = credited.home < home ? "home" : "away";
    addFiller(side, fillerIndex[side]);
    credited[side] += 1;
    fillerIndex[side] += 1;
  }
  const capped = trimGoalsToScore({ ...match, events: nextEvents });
  const changed = capped.length !== (match.events || []).length || capped.some((event, index) => event !== match.events[index]);
  const next = changed ? { ...match, events: capped } : match;
  rememberLiveGoals(next);
  if (!changed) return next;
  return withCommentary(next, match);
}

export function recordLiveGoals<T extends Match>(match: T): T {
  if (match.state !== "in") return ensureGoalEvents(match);
  const home = match.home.score ?? 0;
  const away = match.away.score ?? 0;
  const previous = liveGoals.get(match.id);
  let events = repairApproximateGoals({ ...match, events: match.events || [] });
  if (previous) {
    const added: MatchEvent[] = [];
    const previousReal = realScoringEvents(previous.events).length;
    const currentReal = realScoringEvents(events).length;
    if (currentReal < home + away) {
      const previousFillers = scoringEvents(previous.events).filter(isFillerGoal);
      const currentFillers = scoringEvents(events).filter(isFillerGoal);
      if (!currentFillers.length && previousFillers.length) {
        events = [...events, ...previousFillers];
      }
      const credited = { home: 0, away: 0 };
      for (const event of scoringEvents(events)) {
        const side = creditedSide({ ...match, events }, event);
        if (side === "home" || side === "away") credited[side] += 1;
      }
      for (let i = previous.home; i < home; i += 1) {
        if (credited.home + credited.away >= home + away) break;
        if (currentReal + scoringEvents(events).filter(isFillerGoal).length >= home + away) break;
        added.push(goalEvent(match, "home", true));
        credited.home += 1;
      }
      for (let i = previous.away; i < away; i += 1) {
        if (credited.home + credited.away >= home + away) break;
        if (realScoringEvents(events).length + scoringEvents(events).filter(isFillerGoal).length + added.length >= home + away) break;
        added.push(goalEvent(match, "away", true));
        credited.away += 1;
      }
    }
    const named = scoringEvents(events).some((event) => event.minute && !/^约/.test(event.minute) && event.player && !event.unnamed);
    if (!named && added.length && scoringEvents(events).length < home + away) events = [...events, ...added];
    else if (scoringEvents(events).length < scoringEvents(previous.events).length && previousReal <= realScoringEvents(events).length) {
      events = previous.events;
    }
  } else if (realScoringEvents(events).length < home + away) {
    // First sighting records the filler minute now; later renders reuse it.
  }
  const next = ensureGoalEvents({ ...match, events: trimGoalsToScore({ ...match, events: repairApproximateGoals({ ...match, events }) }) });
  rememberLiveGoals(next);
  return next;
}

export function attachBoardGoals<T extends Match>(matches: T[], remembered: Array<Match | null | undefined> = []): T[] {
  return matches.map((match) => {
    const snap = remembered.find((item) => item && item.id === match.id);
    const snapGoals = scoringEvents(snap?.events);
    const matchGoals = scoringEvents(match.events);
    const realMinutes = (events: MatchEvent[]) => events.filter((event) => event.minute && !/^约/.test(event.minute)).length;
    const snapBetter = Boolean(snap) && realMinutes(snapGoals) > realMinutes(matchGoals);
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
  const named = last.player && !/^(主队|客队|双方)/.test(last.player) && !last.unnamed ? playerDisplayName(last.player) : "";
  const side = creditedSide(match, last);
  const who = named || (side === "away" ? match.away.nameZh : side === "home" ? match.home.nameZh : "") || (last.teamId === match.away.id ? "客队" : "主队");
  return `${who} ${last.minute}`.trim();
}

export function resetLiveGoalsForTest(): void {
  liveGoals.clear();
}
