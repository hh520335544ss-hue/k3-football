import { aliasTeamsMatch } from "./fixture-alias";
import { gendersAgree, matchGenderLabels, teamNamesMatch } from "./fixture-match";
import { holdPrematureLive } from "./live-guard";
import type { LiveTick, Match } from "./types";

const TICK_ALIAS: Record<string, string> = {
  baladiyyatalmehalla: "baladiyetelmahallah",
  baladiyetelmahallah: "baladiyetelmahallah",
  maleyeitkafrelzayiat: "maleyatkafrelzayat",
  maleyatkafrelzayat: "maleyatkafrelzayat",
  kahrbaaalasmalia: "kahrabaismailia",
  kahrabaismailia: "kahrabaismailia",
  haraselhodood: "haraselhodood",
  haraselhedoud: "haraselhodood",
  alarabiirbid: "alarabi",
  alarabi: "alarabi",
};

function tickName(value: string): string {
  const raw = (value || "").toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, "");
  return TICK_ALIAS[raw] || raw;
}

function tickNameHit(left: string, right: string): boolean {
  const a = tickName(left);
  const b = tickName(right);
  if (!a || !b || a.length < 2 || b.length < 2) return false;
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a))) return true;
  if (aliasTeamsMatch(left, right)) return true;
  return teamNamesMatch(left, right, true);
}

export function tickMatches(match: Match, tick: LiveTick): boolean {
  if (tick.id === match.id) return true;
  const tickNamed = Boolean(tick.homeName || tick.awayName || tick.homeNameZh || tick.awayNameZh);
  if (!tickNamed) return Boolean(match.betsEventId && (tick.id === match.betsEventId || tick.id === `bf-${match.betsEventId}`));
  const tickLabels = [tick.homeName, tick.awayName, tick.homeNameZh, tick.awayNameZh];
  if (!gendersAgree(matchGenderLabels(match), tickLabels)) {
    const espnOrphan = /^\d{6,}$/.test(tick.id) || (/^bf-\d{6,}$/.test(tick.id) && !match.betsEventId);
    if (!espnOrphan) return false;
  }
  const home = [match.home.name, match.home.nameZh];
  const away = [match.away.name, match.away.nameZh];
  const tickHome = [tick.homeName, tick.homeNameZh || ""];
  const tickAway = [tick.awayName, tick.awayNameZh || ""];
  const direct = home.some((name) => tickHome.some((tickNameValue) => tickNameHit(name, tickNameValue)))
    && away.some((name) => tickAway.some((tickNameValue) => tickNameHit(name, tickNameValue)));
  const swapped = home.some((name) => tickAway.some((tickNameValue) => tickNameHit(name, tickNameValue)))
    && away.some((name) => tickHome.some((tickNameValue) => tickNameHit(name, tickNameValue)));
  return direct || swapped;
}

function minuteRank(raw: string): number {
  if (!raw || raw === "HT" || raw === "中场") return raw === "HT" || raw === "中场" ? 4500 : 0;
  const match = raw.match(/(\d+)(?:\+(\d+))?/);
  if (!match) return 0;
  return Number(match[1]) * 100 + Number(match[2] || 0);
}

function unifiedStatus(minute: string, statusText: string): string {
  if (minute === "HT" || statusText === "中场" || statusText === "HT") return "中场";
  if (minute && /^\d/.test(minute)) return minute;
  if (statusText && /^\d/.test(statusText)) return statusText;
  return statusText || minute;
}

function staleHalftimeTick(match: Match, tick: LiveTick): boolean {
  const tickHt = tick.minute === "HT" || tick.minute === "中场" || tick.statusText === "中场" || tick.statusText === "HT";
  if (!tickHt) return false;
  // LiveScore/ESPN HT is always authoritative — never drop it as stale.
  if (isAuthTickId(tick.id)) return false;
  if (minuteRank(match.minute || match.statusText) >= 4600) return true;
  const kick = Date.parse(match.kickoff || "");
  return Number.isFinite(kick) && Date.now() - kick > 70 * 60_000;
}

function isAuthTickId(id: string | undefined): boolean {
  return Boolean(id && (id.startsWith("ls-") || /^\d{6,}$/.test(id)));
}

function liveTickScore(tickScore: number | null | undefined, matchScore: number | null | undefined, tickId: string): number | null {
  if (tickScore == null) return matchScore ?? null;
  if (matchScore == null) return tickScore;
  return isAuthTickId(tickId) ? tickScore : Math.max(tickScore, matchScore);
}

function fresherMinute(match: Match, tick: LiveTick): string {
  const next = tick.minute || match.minute;
  if (!next) return match.minute;
  if (match.state === "post") return match.minute;
  if (tick.state !== "in" || match.state !== "in") return next;
  if (staleHalftimeTick(match, tick)) return match.minute;
  const tickHt = tick.minute === "HT" || tick.minute === "中场" || tick.statusText === "中场" || tick.statusText === "HT";
  if (tickHt) return "HT";
  const matchHt = match.minute === "HT" || match.minute === "中场" || match.statusText === "中场" || match.statusText === "HT";
  const authTick = isAuthTickId(tick.id);
  const authMatch = isAuthTickId(match.id);
  if (matchHt) {
    // Do not revert from half-time back to first-half stoppage (e.g. 45+10').
    if (minuteRank(next) > 0 && minuteRank(next) < 4600) return "HT";
    // For a LiveScore/ESPN match in HT, do not let a BetsAPI tick start the 2nd half early.
    if (authMatch && !authTick) return "HT";
    return next;
  }
  if (/中断|腰斩|暂停|完场|补时|待确认/.test(next)) return next;
  const nextRank = minuteRank(next);
  const curRank = minuteRank(match.minute || match.statusText);
  // LiveScore/ESPN minute is authoritative in both halves (snaps whenever different).
  if (authTick && nextRank >= 0) return next;
  return nextRank >= curRank ? next : match.minute;
}

function sameTickView(match: Match, tick: LiveTick): boolean {
  const extra = match.period >= 3 || match.extraHome != null || match.extraAway != null || /加时/.test(match.statusText || "");
  const nextState = tick.state === "in" || match.state === "in" ? "in" : tick.state;
  const nextMinute = fresherMinute(match, tick);
  const nextStatus = extra ? match.statusText : unifiedStatus(nextMinute, tick.statusText || match.statusText);
  const nextHomeScore = nextState === "in" ? liveTickScore(tick.homeScore, match.home.score, tick.id) : (tick.homeScore ?? match.home.score);
  const nextAwayScore = nextState === "in" ? liveTickScore(tick.awayScore, match.away.score, tick.id) : (tick.awayScore ?? match.away.score);
  const nextHomeCorners = tick.homeCorners ?? match.home.corners;
  const nextAwayCorners = tick.awayCorners ?? match.away.corners;
  const nextCorners = tick.homeCorners != null && tick.awayCorners != null
    ? tick.homeCorners === match.corners?.home && tick.awayCorners === match.corners?.away
    : true;
  return match.state === nextState
    && match.minute === nextMinute
    && match.statusText === nextStatus
    && match.home.score === nextHomeScore
    && match.away.score === nextAwayScore
    && match.home.yellow === tick.homeYellow
    && match.away.yellow === tick.awayYellow
    && match.home.red === tick.homeRed
    && match.away.red === tick.awayRed
    && match.home.corners === nextHomeCorners
    && match.away.corners === nextAwayCorners
    && nextCorners
    && match.clockSeconds === (tick.clockSeconds ?? match.clockSeconds)
    && match.timerRunning === (tick.timerRunning ?? match.timerRunning)
    && match.clockSyncedAt === (tick.clockSyncedAt ?? match.clockSyncedAt)
    && !((nextMinute === "HT" || nextStatus === "中场") && (match.htHome == null || match.htAway == null));
}

export function applyLiveTicks(matches: Match[], ticks: LiveTick[]): Match[] {
  if (!ticks.length) return matches;
  let changed = false;
  const next = matches.map((match) => {
    const tick = ticks.find((item) => tickMatches(match, item));
    if (!tick || match.state === "other" || match.state === "post") return match;
    const kick = Date.parse(match.kickoff || "");
    if (match.state === "pre" && Number.isFinite(kick) && kick > Date.now() && tick.id !== match.id) return match;
    if (match.state === "pre" && tick.state === "in") {
      const scored = (tick.homeScore ?? 0) + (tick.awayScore ?? 0) > 0;
      const activity = scored || (tick.homeCorners ?? 0) + (tick.awayCorners ?? 0) > 0 || tick.homeYellow + tick.awayYellow + tick.homeRed + tick.awayRed > 0;
      if (Number.isFinite(kick) && Date.now() < kick - 60_000 && !scored) return match;
      // If LiveScore/ESPN says NS (pre), do not promote to live from a bare BetsAPI 0-0 timer with no match activity.
      if (isAuthTickId(match.id) && !isAuthTickId(tick.id) && !activity) return match;
    }
    if (tick.clockSyncedAt != null && Date.now() - tick.clockSyncedAt > 90_000) return match;
    if (tick.state === "post" || /完场|FT|结束/.test(`${tick.statusText || ""} ${tick.minute || ""}`)) {
      const authMatch = match.id.startsWith("ls-") || /^\d{6,}$/.test(match.id);
      const authTick = tick.id.startsWith("ls-") || /^\d{6,}$/.test(tick.id);
      const kickAge = Number.isFinite(kick) ? Date.now() - kick : 0;
      if (authMatch && match.state === "in" && !authTick && kickAge < 180 * 60_000) return match;
      changed = true;
      return {
        ...match,
        state: "post" as const,
        statusText: "完场",
        minute: "",
        timerRunning: false,
        clockSeconds: null,
        clockSyncedAt: tick.clockSyncedAt ?? Date.now(),
        home: { ...match.home, score: tick.homeScore ?? match.home.score },
        away: { ...match.away, score: tick.awayScore ?? match.away.score },
      };
    }
    if (sameTickView(match, tick)) return match;
    changed = true;
    const extra = match.period >= 3 || match.extraHome != null || match.extraAway != null || /加时/.test(match.statusText || "");
    const nextState: Match["state"] = tick.state === "in" || match.state === "in" ? "in" : tick.state;
    const minute = fresherMinute(match, tick);
    const statusText = extra ? match.statusText : unifiedStatus(minute, tick.statusText || match.statusText);
    const halftime = minute === "HT" || statusText === "中场" || statusText === "HT";
    const homeScore = nextState === "in" ? liveTickScore(tick.homeScore, match.home.score, tick.id) : (tick.homeScore ?? match.home.score);
    const awayScore = nextState === "in" ? liveTickScore(tick.awayScore, match.away.score, tick.id) : (tick.awayScore ?? match.away.score);
    return {
      ...match,
      betsEventId: match.betsEventId || (tick.id.startsWith("bf-") ? tick.id.replace(/^bf-/, "") : match.betsEventId),
      state: nextState,
      minute: halftime ? "HT" : minute,
      statusText: halftime ? "中场" : statusText,
      htHome: match.htHome ?? (halftime ? homeScore : null),
      htAway: match.htAway ?? (halftime ? awayScore : null),
      home: {
        ...match.home,
        score: homeScore,
        yellow: tick.homeYellow,
        red: tick.homeRed,
        corners: tick.homeCorners ?? match.home.corners,
      },
      away: {
        ...match.away,
        score: awayScore,
        yellow: tick.awayYellow,
        red: tick.awayRed,
        corners: tick.awayCorners ?? match.away.corners,
      },
      corners: tick.homeCorners != null && tick.awayCorners != null ? { home: tick.homeCorners, away: tick.awayCorners } : match.corners,
      yellowCards: { home: tick.homeYellow, away: tick.awayYellow },
      redCards: { home: tick.homeRed, away: tick.awayRed },
      clockSeconds: halftime ? null : (tick.clockSeconds ?? match.clockSeconds),
      clockSyncedAt: (tick.minute || tick.statusText) === (match.minute || match.statusText) && match.clockSyncedAt
        ? match.clockSyncedAt
        : (tick.clockSyncedAt ?? match.clockSyncedAt ?? Date.now()),
      timerRunning: halftime || /^(补时|待确认)$/.test(minute) ? false : (tick.timerRunning ?? match.timerRunning),
      period: halftime ? 1 : (tick.period || match.period),
    };
  });
  const held = (changed ? next : matches).map((match) => holdPrematureLive(match));
  return held.some((match, index) => match !== (changed ? next : matches)[index]) ? held : (changed ? next : matches);
}

export function mergeTickBatch(current: LiveTick[], incoming: LiveTick[]): LiveTick[] {
  if (!incoming.length) return current;
  const map = new Map(current.map((tick) => [tick.id, tick]));
  for (const tick of incoming) map.set(tick.id, tick);
  return [...map.values()];
}
