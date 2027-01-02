import { parseFootballMinute } from "./football-clock";
import { aliasTeamKey, aliasTeamsMatch } from "./fixture-alias";
import { teamNamesMatch } from "./fixture-match";
import { tickMatches } from "./live-ticks";
import { belongsOnFootballDate, formatSingaporeDate } from "./time";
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

export function prematureLive<T extends Pick<Match, "state" | "kickoff" | "home" | "away" | "events">>(match: T, now = Date.now()): boolean {
  if (match.state !== "in") return false;
  const kick = Date.parse(match.kickoff || "");
  if (!Number.isFinite(kick) || now >= kick - 60_000) return false;
  const scored = (match.home.score ?? 0) + (match.away.score ?? 0) > 0;
  const hasEvent = (match.events || []).some((event) => event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal" || Boolean(event.minute));
  return !scored && !hasEvent;
}

export function holdPrematureLive<T extends Match>(match: T, now = Date.now()): T {
  if (!prematureLive(match, now)) return match;
  return {
    ...match,
    state: "pre",
    statusText: "未开",
    minute: "",
    timerRunning: false,
    clockSeconds: null,
    clockSyncedAt: null,
    period: 0,
    htHome: null,
    htAway: null,
    home: { ...match.home, score: null },
    away: { ...match.away, score: null },
  };
}

export function finishWindowReached(match: Pick<Match, "kickoff" | "minute" | "statusText" | "period">, now = Date.now()): boolean {
  const kick = Date.parse(match.kickoff || "");
  const age = Number.isFinite(kick) ? now - kick : 0;
  return age >= 150 * 60_000;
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

export function restoreFutureKickoff<T extends Match>(match: T, now = Date.now()): T {
  if (match.state !== "other" && match.statusText !== "待定" && match.minute !== "待定") return match;
  if (/取消|延期|腰斩|中断|暂停|中止|已取消/.test(match.statusText || "") && match.statusText !== "待定") return match;
  const kick = Date.parse(match.kickoff || "");
  if (!Number.isFinite(kick) || kick <= now) return match;
  return { ...match, state: "pre", statusText: "未开", minute: "" };
}

function singleSourceFixture(match: Pick<Match, "id" | "betsEventId">): boolean {
  if (match.betsEventId) return false;
  if (match.id.startsWith("bf-")) return false;
  return true;
}

/** ESPN-only or LiveScore-only rows can stay STATUS_SCHEDULED long after kickoff. */
export function settleStaleSingleSource<T extends Match>(match: T, now = Date.now()): T {
  if (!singleSourceFixture(match)) return match;
  if (match.state === "in" || match.state === "post") return match;
  if (match.home.score != null || match.away.score != null) return match;
  if (match.minute && /^\d/.test(match.minute)) return match;
  const kick = Date.parse(match.kickoff || "");
  if (!Number.isFinite(kick) || now - kick <= 60 * 60_000) return match;
  if (match.state !== "pre" && match.state !== "other") return match;
  if (/取消|延期|腰斩|中断|暂停|中止|已取消/.test(match.statusText || "") && match.statusText !== "待定" && match.statusText !== "延期/待确认" && match.statusText !== "未开") {
    return match;
  }
  return { ...match, state: "other", statusText: "待定", minute: "" };
}

export function settleOverduePre<T extends Match>(match: T, now = Date.now()): T {
  if (match.state === "in" || match.state === "post") return match;
  if (match.home.score != null || match.away.score != null) return match;
  const kick = Date.parse(match.kickoff || "");
  if (!Number.isFinite(kick) || now - kick < 30 * 60_000) return match;
  if (match.state !== "pre" && match.state !== "other") return match;
  if (match.state === "other" && /取消|延期|腰斩|中断|暂停/.test(match.statusText || "") && match.statusText !== "待定" && match.statusText !== "延期/待确认") {
    return match;
  }
  return { ...match, state: "other", statusText: "延期/待确认", minute: "" };
}

function matchHasMarket(match: Match): boolean {
  return Boolean(match.market || match.referenceLine || match.hasLiveOdds);
}

function compactClub(name: string): string {
  return aliasTeamKey(name).replace(/(footballclub|fc|sc|club)$/g, "");
}

function sameClubName(left: string, right: string): boolean {
  if (!left || !right) return false;
  if (left === right) return true;
  const youth = (value: string) => (value.match(/\bU-?(1[5-9]|2[0-3])\b/i) || [])[1] || "";
  if (youth(left) !== youth(right)) return false;
  if (aliasTeamsMatch(left, right) || teamNamesMatch(left, right, true)) return true;
  const a = compactClub(left);
  const b = compactClub(right);
  if (a.length < 5 || b.length < 5) return false;
  return a === b;
}

function sharesTeam(left: Match, right: Match): boolean {
  const leftNames = [left.home.name, left.home.nameZh, left.home.shortName, left.away.name, left.away.nameZh, left.away.shortName];
  const rightNames = [right.home.name, right.home.nameZh, right.home.shortName, right.away.name, right.away.nameZh, right.away.shortName];
  return leftNames.some((name) => rightNames.some((other) => sameClubName(name, other)));
}

function sameFixtureDay(left: Match, right: Match): boolean {
  if (left.singaporeDate && right.singaporeDate) return left.singaporeDate === right.singaporeDate;
  const kickA = Date.parse(left.kickoff || "");
  const kickB = Date.parse(right.kickoff || "");
  if (!Number.isFinite(kickA) || !Number.isFinite(kickB)) return false;
  return Math.abs(kickA - kickB) <= 18 * HOUR_MS;
}

function validConflictFixture(match: Match): boolean {
  if (match.state === "pre" || match.state === "in" || match.state === "post") return true;
  return matchHasMarket(match);
}

export function isPendingFixture(match: Pick<Match, "state" | "statusText">): boolean {
  if (match.state !== "other") return false;
  return !/^(中断|腰斩|暂停)$/.test(match.statusText || "");
}

function kickoffAlreadyPassed(match: Match, now = Date.now()): boolean {
  const kick = Date.parse(match.kickoff || "");
  return Number.isFinite(kick) && now - kick > 3 * HOUR_MS;
}

function uniqueMatchNames(match: Match): string[] {
  const out: string[] = [];
  for (const name of [match.home.name, match.home.nameZh, match.home.shortName, match.away.name, match.away.nameZh, match.away.shortName]) {
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}

export function hideConflictingGhosts<T extends Match>(matches: T[], now = Date.now()): T[] {
  if (!matches.some(isPendingFixture)) return matches;
  const validEntries = matches
    .filter(validConflictFixture)
    .map((m) => ({ match: m, names: uniqueMatchNames(m) }));
  const byAlias = new Map<string, typeof validEntries>();
  for (const entry of validEntries) {
    for (const name of entry.names) {
      const k = aliasTeamKey(name);
      if (k && k.length >= 2) {
        const list = byAlias.get(k);
        if (list) list.push(entry);
        else byAlias.set(k, [entry]);
      }
      const c = compactClub(name);
      if (c && c.length >= 5 && c !== k) {
        const list = byAlias.get(c);
        if (list) list.push(entry);
        else byAlias.set(c, [entry]);
      }
    }
  }
  return matches.filter((match) => {
    if (!isPendingFixture(match)) return true;
    if (kickoffAlreadyPassed(match, now)) return false;
    const names = uniqueMatchNames(match);
    // Fast O(1) alias/compact index check first
    for (const name of names) {
      for (const key of [aliasTeamKey(name), compactClub(name)]) {
        if (!key || key.length < 2) continue;
        const hits = byAlias.get(key);
        if (!hits) continue;
        for (const entry of hits) {
          if (entry.match.id === match.id) continue;
          if (!sameFixtureDay(match, entry.match)) continue;
          if (entry.names.some((other) => sameClubName(name, other))) return false;
        }
      }
    }
    const conflict = validEntries.some((entry) => {
      if (entry.match.id === match.id) return false;
      if (!sameFixtureDay(match, entry.match)) return false;
      return names.some((name) => entry.names.some((other) => sameClubName(name, other)));
    });
    return !conflict;
  });
}

export function futurePrematch(match: Pick<Match, "state" | "kickoff">, now = Date.now()): boolean {
  if (match.state !== "pre") return false;
  const kick = Date.parse(match.kickoff || "");
  return Number.isFinite(kick) && kick > now;
}

export function blankFuturePrematch<T extends Match>(match: T, now = Date.now()): T {
  if (!futurePrematch(match, now)) return match;
  if (match.home.score == null && match.away.score == null && match.htHome == null && match.htAway == null && !(match.events || []).length) return match;
  return {
    ...match,
    htHome: null,
    htAway: null,
    events: [],
    home: { ...match.home, score: null },
    away: { ...match.away, score: null },
  };
}

export function guardFootballBoard<T extends Match>(matches: T[], date: string, today = formatSingaporeDate(), now = Date.now()): T[] {
  const next: T[] = [];
  for (const match of matches) {
    const guarded = blankFuturePrematch(settleStaleSingleSource(holdPrematureLive(settleOverduePre(restoreFutureKickoff(demoteFutureLive(demoteZombieMatch(match, today) || match, now), now), now), now), now), now);
    if (!guarded) continue;
    if (date === today && guarded.singaporeDate && guarded.singaporeDate < today && guarded.state !== "in") continue;
    if (date === today && isPendingFixture(guarded) && kickoffAlreadyPassed(guarded, now)) continue;
    if (!belongsOnFootballDate(guarded, date, today)) continue;
    next.push(guarded);
  }
  return hideConflictingGhosts(next, now);
}

export function isZombieTick(tick: Pick<LiveTick, "state" | "minute" | "statusText">): boolean {
  if (tick.state !== "in") return false;
  return Math.max(stoppageExtra(tick.minute), stoppageExtra(tick.statusText)) > 30;
}
