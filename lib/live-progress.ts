import { mergeMatchStats } from "./stats-store";
import { aliasTeamsMatch } from "./fixture-alias";
import { fixtureSidesMatch, kickoffWithinMinutes, matchGenderLabels, squadMarksAgree } from "./fixture-match";
import { kickoffAgeMs, minuteExceedsKickoff, parseFootballMinute } from "./football-clock";
import { futurePrematch, restoreFutureKickoff } from "./live-guard";
import type { Match, MatchState } from "./types";

const LIVE_HOLD_MS = 150 * 60_000;

const STATE_RANK: Record<MatchState, number> = { other: 0, pre: 1, in: 2, post: 3 };

export function isExplicitExit(match: Pick<Match, "state" | "statusText">): boolean {
  if (match.state === "post") return true;
  return /取消|延期|腰斩|中断/.test(match.statusText || "");
}

export function liveHoldActive(match: Pick<Match, "kickoff" | "state">, now = Date.now()): boolean {
  if (match.state !== "in") return false;
  const kick = Date.parse(match.kickoff || "");
  if (!Number.isFinite(kick)) return true;
  return now - kick <= LIVE_HOLD_MS;
}

function squadSideAgrees(left: Match, right: Match): boolean {
  const straight = [left.home.name, left.home.nameZh].some((name) => [right.home.name, right.home.nameZh].some((other) => name && other && squadMarksAgree(name, other)))
    && [left.away.name, left.away.nameZh].some((name) => [right.away.name, right.away.nameZh].some((other) => name && other && squadMarksAgree(name, other)));
  const swapped = [left.home.name, left.home.nameZh].some((name) => [right.away.name, right.away.nameZh].some((other) => name && other && squadMarksAgree(name, other)))
    && [left.away.name, left.away.nameZh].some((name) => [right.home.name, right.home.nameZh].some((other) => name && other && squadMarksAgree(name, other)));
  return straight || swapped;
}

function heldTokenOverlap(left: string, right: string): boolean {
  const tokens = (value: string) => value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((token) => token.length >= 4 && token !== "al" && token !== "el" && token !== "fc" && token !== "sc" && token !== "riyadh");
  const a = tokens(left);
  const b = tokens(right);
  if (!a.length || !b.length || a.length !== b.length) return false;
  return a.every((token) => b.includes(token)) && b.every((token) => a.includes(token));
}

function sameHeldFixture(left: Match, right: Match): boolean {
  if (left.id && left.id === right.id) return true;
  if (!squadSideAgrees(left, right)) return false;
  const labels = (match: Match, side: "home" | "away") => [match[side].name, match[side].nameZh].filter(Boolean);
  const names = (match: Match, side: "home" | "away") => [match[side].name, match[side].nameZh].filter(Boolean);
  const sideHit = (a: Match, b: Match, side: "home" | "away") => names(a, side).some((name) => names(b, side).some((other) => aliasTeamsMatch(name, other) || name === other || heldTokenOverlap(name, other)));
  const bothSides = Boolean(fixtureSidesMatch(labels(left, "home"), labels(left, "away"), labels(right, "home"), labels(right, "away"), matchGenderLabels(left), matchGenderLabels(right)))
    || (sideHit(left, right, "home") && sideHit(left, right, "away"));
  if (bothSides && kickoffWithinMinutes(left.kickoff || "", right.kickoff || "", 180)) return true;
  if (!kickoffWithinMinutes(left.kickoff || "", right.kickoff || "", 30)) return false;
  return sideHit(left, right, "home") && sideHit(left, right, "away");
}

function isAuthoritativeId(id: string | undefined): boolean {
  return Boolean(id && (id.startsWith("ls-") || /^\d{6,}$/.test(id)));
}

function keptScore(next: number | null | undefined, previous: number | null | undefined, live = false, authoritative = false): number | null {
  if (next == null) return previous ?? null;
  if (previous == null) return next;
  if (!live || authoritative) return next;
  return Math.max(next, previous);
}

function realGoalEvents(events: Match["events"] | undefined): boolean {
  return (events || []).some((event) => (event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal") && event.minute && !/^约/.test(event.minute) && event.player && !event.unnamed);
}

function keptEvents(previous: Match, incoming: Match): Match["events"] {
  const sameScore = (incoming.home.score ?? null) === (previous.home.score ?? null) && (incoming.away.score ?? null) === (previous.away.score ?? null);
  const scoreReduced = ((incoming.home.score ?? 0) < (previous.home.score ?? 0)) || ((incoming.away.score ?? 0) < (previous.away.score ?? 0));
  if (scoreReduced) return incoming.events || [];
  if (sameScore && realGoalEvents(previous.events) && !realGoalEvents(incoming.events)) return previous.events;
  if (incoming.events?.length) return incoming.events;
  return previous.events;
}

export function preserveMatchProgress<T extends Match>(previous: T | null | undefined, incoming: T): T {
  if (!previous) return restoreFutureKickoff(incoming);
  if (previous.id && incoming.id && previous.id !== incoming.id && !sameHeldFixture(previous, incoming)) return restoreFutureKickoff(incoming);
  if (futurePrematch(incoming)) {
    return {
      ...incoming,
      htHome: null,
      htAway: null,
      events: [],
      home: { ...incoming.home, score: null },
      away: { ...incoming.away, score: null },
      betsEventId: incoming.betsEventId || (previous.betsEventId && kickoffWithinMinutes(previous.kickoff || "", incoming.kickoff || "", 30) && squadSideAgrees(previous, incoming) ? previous.betsEventId : undefined),
    };
  }
  const exit = isExplicitExit(incoming);
  const keepLive = previous.state === "in" && incoming.state !== "in" && incoming.state !== "post" && !exit && liveHoldActive(previous);
  const incomingExtraLive = incoming.state === "in" && isAuthoritativeId(incoming.id) && (incoming.period >= 3 || /加时|点球/.test(`${incoming.statusText || ""} ${incoming.minute || ""}`) || /^9[1-9]|^1[0-2]\d/.test((incoming.minute || incoming.statusText || "").replace(/'/g, "")));
  const keepPost = previous.state === "post" && incoming.state !== "post" && !exit && !(incomingExtraLive && kickoffAgeMs(incoming.kickoff || previous.kickoff || "") <= 180 * 60_000);
  const state = keepLive ? "in" : keepPost ? "post" : incoming.state;
  const minuteRank = (match: Match) => {
    const parsed = parseFootballMinute((match.minute || match.statusText || "").replace(/'/g, ""));
    return parsed ? parsed.base * 100 + parsed.extra : -1;
  };
  const previousIllegal = minuteExceedsKickoff(previous.minute || previous.statusText, previous.kickoff || incoming.kickoff, previous.period || 1);
  const incomingConfirm = /^(补时|待确认)$/.test(incoming.minute || incoming.statusText || "");
  const previousHalftime = previous.minute === "HT" || previous.minute === "中场" || previous.statusText === "中场" || previous.statusText === "HT";
  const incomingHalftime = incoming.minute === "HT" || incoming.minute === "中场" || incoming.statusText === "中场" || incoming.statusText === "HT";
  const liveNow = state === "in";
  const incomingAuth = isAuthoritativeId(incoming.id);
  const prevRank = minuteRank(previous);
  const incRank = minuteRank(incoming);
  const staleHalftime = !incomingAuth && previous.state === "in" && incoming.state === "in" && incomingHalftime && prevRank >= 4600 && kickoffAgeMs(previous.kickoff || incoming.kickoff || "") > 70 * 60_000;
  const keepHalftimeOverFirstHalf = previous.state === "in" && incoming.state === "in" && previousHalftime && !incomingHalftime && incRank >= 0 && incRank < 4600;
  const acceptIncomingHalftime = incoming.state === "in" && incomingHalftime && !staleHalftime;
  const snapAuthSecondHalf = incomingAuth && previous.state === "in" && incoming.state === "in" && !incomingHalftime && incRank >= 4600 && prevRank >= 0 && Math.abs(incRank - prevRank) > 200;
  const rewindClock = !acceptIncomingHalftime && !snapAuthSecondHalf && previous.state === "in" && incoming.state === "in" && !previousIllegal && !incomingConfirm && (keepHalftimeOverFirstHalf || (prevRank > incRank && incRank >= 0) || staleHalftime);
  const usePreviousClock = keepLive || rewindClock || (previous.state === "in" && incoming.state === "in" && !incoming.minute && Boolean(previous.minute));
  const finalHalftime = acceptIncomingHalftime || keepHalftimeOverFirstHalf;
  return restoreFutureKickoff({
    ...incoming,
    state,
    statusText: finalHalftime ? "中场" : (keepLive || rewindClock ? (previous.statusText || incoming.statusText) : incoming.statusText),
    minute: finalHalftime ? "HT" : (keepLive || usePreviousClock ? (previous.minute || incoming.minute) : incoming.minute),
    clockSeconds: finalHalftime ? null : (keepLive || rewindClock ? (previous.clockSeconds ?? incoming.clockSeconds) : incoming.clockSeconds),
    clockSyncedAt: keepLive || rewindClock ? (previous.clockSyncedAt ?? incoming.clockSyncedAt) : incoming.clockSyncedAt,
    timerRunning: finalHalftime ? false : (keepLive || rewindClock ? (previous.timerRunning ?? incoming.timerRunning) : incoming.timerRunning),
    period: finalHalftime ? 1 : (keepLive || rewindClock ? (previous.period || incoming.period) : incoming.period),
    htHome: incoming.htHome ?? previous.htHome,
    htAway: incoming.htAway ?? previous.htAway,
    home: {
      ...incoming.home,
      score: keptScore(incoming.home.score, previous.home.score, liveNow, incomingAuth),
      logo: incoming.home.logo || previous.home.logo,
    },
    away: {
      ...incoming.away,
      score: keptScore(incoming.away.score, previous.away.score, liveNow, incomingAuth),
      logo: incoming.away.logo || previous.away.logo,
    },
    events: keptEvents(previous, incoming),
    stats: mergeMatchStats(incoming.stats, previous.stats),
    betsEventId: incoming.betsEventId || previous.betsEventId,
  });
}

export function retainTrustedLive<T extends Match>(next: T[], previous: T[], now = Date.now()): T[] {
  if (!previous.length) return next;
  const merged = next.map((match) => {
    const prev = previous.find((item) => sameHeldFixture(item, match));
    return prev ? preserveMatchProgress(prev, match) : match;
  });
  for (const prev of previous) {
    if (prev.state !== "in" || !liveHoldActive(prev, now)) continue;
    const hit = merged.find((item) => sameHeldFixture(item, prev));
    if (hit) continue;
    const finished = next.find((item) => sameHeldFixture(item, prev) && (item.state === "post" || isExplicitExit(item)));
    if (finished) continue;
    merged.push(prev);
  }
  return merged;
}

export function stateAdvanced(previous: MatchState, incoming: MatchState): boolean {
  return STATE_RANK[incoming] >= STATE_RANK[previous];
}
