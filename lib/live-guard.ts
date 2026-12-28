import { parseFootballMinute } from "./football-clock";
import { teamNamesMatch } from "./fixture-match";
import { tickMatches } from "./live-ticks";
import { formatSingaporeDate } from "./time";
import type { LiveTick, Match } from "./types";

const HOUR_MS = 60 * 60 * 1000;

export function stoppageExtra(raw: string | undefined): number {
  const parsed = parseFootballMinute((raw || "").replace(/'/g, ""));
  if (!parsed) return 0;
  if (parsed.base !== 45 && parsed.base !== 90 && parsed.base !== 105 && parsed.base !== 120) return parsed.extra;
  return parsed.extra;
}

export function isImpossibleHalf(match: Pick<Match, "htHome" | "htAway" | "home" | "away">): boolean {
  const home = match.home.score;
  const away = match.away.score;
  if (match.htHome != null && home != null && match.htHome > home) return true;
  if (match.htAway != null && away != null && match.htAway > away) return true;
  return false;
}

export function sanitizeHalfScore<T extends Pick<Match, "htHome" | "htAway" | "home" | "away">>(match: T): T {
  if (!isImpossibleHalf(match)) return match;
  return { ...match, htHome: null, htAway: null };
}

export function isZombieLive(match: Pick<Match, "state" | "minute" | "statusText" | "kickoff" | "timerRunning">, now = Date.now()): boolean {
  if (match.state !== "in") return false;
  const extra = Math.max(stoppageExtra(match.minute), stoppageExtra(match.statusText));
  if (extra > 30) return true;
  const kick = Date.parse(match.kickoff || "");
  if (!Number.isFinite(kick)) return false;
  const age = now - kick;
  if (age > 4 * HOUR_MS) return true;
  if (age > 3 * HOUR_MS && match.timerRunning === false) return true;
  if (age > 150 * 60_000 && match.timerRunning === false && /完场|FT|结束/.test(`${match.statusText || ""} ${match.minute || ""}`)) return true;
  return false;
}

export function demoteFutureLive<T extends Match>(match: T, now = Date.now()): T {
  if (match.state !== "in") return match;
  const kick = Date.parse(match.kickoff || "");
  if (!Number.isFinite(kick) || kick - now < 20 * 60_000) return match;
  return { ...match, state: "pre", statusText: "未开", minute: "", timerRunning: false, clockSeconds: null };
}

export function finishWindowReached(match: Pick<Match, "kickoff" | "minute" | "statusText" | "period">, now = Date.now()): boolean {
  const kick = Date.parse(match.kickoff || "");
  const age = Number.isFinite(kick) ? now - kick : 0;
  if (age >= 108 * 60_000) return true;
  const minute = Number.parseInt(String(match.minute || match.statusText || ""), 10);
  if (Number.isFinite(minute) && minute >= 90 && age >= 100 * 60_000) return true;
  return (match.period || 0) >= 2 && age >= 108 * 60_000;
}

export function closeFinishedMatch<T extends Match>(match: T): T {
  return {
    ...match,
    state: "post",
    statusText: "完场",
    minute: "",
    timerRunning: false,
    clockSeconds: null,
  };
}

export function closeDroppedLiveMatches<T extends Match>(matches: T[], ticks: LiveTick[], liveMatches: Match[] = []): T[] {
  let changed = false;
  const next = matches.map((match) => {
    if (match.state !== "in") return match;
    const stillLive = ticks.some((tick) => tick.id === match.id || tickMatches(match, tick))
      || liveMatches.some((live) => live.id === match.id || tickMatches(match, {
        id: live.id,
        homeName: live.home.name,
        awayName: live.away.name,
        homeNameZh: live.home.nameZh,
        awayNameZh: live.away.nameZh,
        homeScore: live.home.score,
        awayScore: live.away.score,
        minute: live.minute,
        statusText: live.statusText,
        state: live.state,
        homeYellow: live.home.yellow,
        awayYellow: live.away.yellow,
        homeRed: live.home.red,
        awayRed: live.away.red,
        homeCorners: live.home.corners,
        awayCorners: live.away.corners,
      }));
    if (stillLive || !finishWindowReached(match)) return match;
    changed = true;
    return closeFinishedMatch(match);
  });
  return changed ? next : matches;
}

export function closeZombieMatch<T extends Match>(match: T): T {
  const cleaned = sanitizeHalfScore(match);
  if (!isZombieLive(cleaned)) return cleaned;
  return {
    ...cleaned,
    state: "post",
    statusText: "完场",
    minute: "",
    timerRunning: false,
    clockSeconds: null,
  };
}

export function demoteZombieMatch<T extends Match>(match: T, today = formatSingaporeDate()): T | null {
  const closed = closeZombieMatch(match);
  if (closed.state === "in") return closed;
  if (match.state === "in" && closed.singaporeDate && closed.singaporeDate < today) return null;
  return closed;
}

export function settleOverduePre<T extends Match>(match: T, now = Date.now()): T {
  if (match.state !== "pre") return match;
  const kick = Date.parse(match.kickoff || "");
  if (!Number.isFinite(kick) || now - kick < 25 * 60_000) return match;
  return { ...match, state: "other", statusText: "待定", minute: "" };
}

function matchHasMarket(match: Match): boolean {
  return Boolean(match.market || match.referenceLine || match.hasLiveOdds);
}

function sameClubName(left: string, right: string): boolean {
  if (!left || !right) return false;
  if (left === right) return true;
  return teamNamesMatch(left, right, true);
}

function sharesTeam(left: Match, right: Match): boolean {
  const leftNames = [left.home.name, left.home.nameZh, left.away.name, left.away.nameZh];
  const rightNames = [right.home.name, right.home.nameZh, right.away.name, right.away.nameZh];
  return leftNames.some((name) => rightNames.some((other) => sameClubName(name, other)));
}

function validConflictFixture(match: Match): boolean {
  if (match.state === "pre" || match.state === "in" || match.state === "post") return true;
  return matchHasMarket(match);
}

export function hideConflictingGhosts<T extends Match>(matches: T[]): T[] {
  return matches.filter((match) => {
    if (match.state !== "other" || matchHasMarket(match)) return true;
    const kick = Date.parse(match.kickoff || "");
    if (!Number.isFinite(kick)) return true;
    const conflict = matches.some((other) => {
      if (other.id === match.id) return false;
      if (!validConflictFixture(other)) return false;
      const otherKick = Date.parse(other.kickoff || "");
      if (!Number.isFinite(otherKick) || Math.abs(kick - otherKick) > 2 * HOUR_MS) return false;
      return sharesTeam(match, other);
    });
    return !conflict;
  });
}

export function guardFootballBoard<T extends Match>(matches: T[], date: string, today = formatSingaporeDate()): T[] {
  const next: T[] = [];
  for (const match of matches) {
    const guarded = settleOverduePre(demoteFutureLive(demoteZombieMatch(match, today) || match), Date.now());
    if (!guarded) continue;
    if (date === today && guarded.singaporeDate && guarded.singaporeDate < today && guarded.state !== "in") continue;
    next.push(guarded);
  }
  return hideConflictingGhosts(next);
}

export function isZombieTick(tick: Pick<LiveTick, "state" | "minute" | "statusText">): boolean {
  if (tick.state !== "in") return false;
  return Math.max(stoppageExtra(tick.minute), stoppageExtra(tick.statusText)) > 30;
}
