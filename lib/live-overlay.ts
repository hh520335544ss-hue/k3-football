import { collapseBetsFixtures, ensureInplayMatches, settleLiveMatch } from "./bets-football";
import { canonicalLeagueLabel } from "./league-labels";
import { colorForLeague } from "./leagues";
import { getLiveFast, peekLiveFast, peekLiveMatches } from "./live-fast";
import { freshLiveTicks } from "./live-fresh";
import { blankFuturePrematch, closeDroppedLiveMatches, guardFootballBoard } from "./live-guard";
import { applyLiveTicks, tickMatches } from "./live-ticks";
import { formatSingaporeDate, formatSingaporeTime, singaporeDateOf } from "./time";
import type { LiveTick, Match, ScoreboardPayload } from "./types";
import { localizeMatchNames, localizeTeamName } from "./zh-names";

function matchFromTick(tick: LiveTick, date: string): Match {
  const kickoff = new Date().toISOString();
  const homeZh = tick.homeNameZh || localizeTeamName(tick.homeName);
  const awayZh = tick.awayNameZh || localizeTeamName(tick.awayName);
  const leagueName = "Football";
  return localizeMatchNames({
    id: tick.id.startsWith("bf-") || tick.id.startsWith("ls-") ? tick.id : `bf-${tick.id}`,
    sport: "football",
    leagueId: "live",
    leagueSlug: "live",
    leagueName,
    leagueNameZh: canonicalLeagueLabel(leagueName) || "滚球",
    leagueColor: colorForLeague("live"),
    kickoff,
    kickoffTime: formatSingaporeTime(kickoff),
    singaporeDate: singaporeDateOf(kickoff) || date,
    state: "in",
    statusText: tick.statusText || tick.minute || "进行中",
    minute: tick.minute,
    clockSeconds: tick.clockSeconds ?? null,
    clockSyncedAt: tick.clockSyncedAt ?? Date.now(),
    timerRunning: tick.timerRunning ?? true,
    period: tick.period || 1,
    home: {
      id: "",
      name: tick.homeName,
      nameZh: homeZh,
      shortName: tick.homeName,
      abbr: tick.homeName.slice(0, 3),
      logo: "",
      score: tick.homeScore,
      corners: tick.homeCorners,
      yellow: tick.homeYellow,
      red: tick.homeRed,
    },
    away: {
      id: "",
      name: tick.awayName,
      nameZh: awayZh,
      shortName: tick.awayName,
      abbr: tick.awayName.slice(0, 3),
      logo: "",
      score: tick.awayScore,
      corners: tick.awayCorners,
      yellow: tick.awayYellow,
      red: tick.awayRed,
    },
    htHome: null,
    htAway: null,
    venue: "",
    events: [],
    stats: null,
    corners: tick.homeCorners != null && tick.awayCorners != null ? { home: tick.homeCorners, away: tick.awayCorners } : null,
    yellowCards: { home: tick.homeYellow, away: tick.awayYellow },
    redCards: { home: tick.homeRed, away: tick.awayRed },
    referenceLine: null,
    betsEventId: tick.id.startsWith("bf-") ? tick.id.slice(3) : undefined,
  });
}

function liveBoardSignature(matches: Match[]): string {
  return matches
    .filter((match) => match.state === "in")
    .map((match) => `${match.id}:${match.home.score ?? ""}:${match.away.score ?? ""}:${match.minute || ""}:${match.statusText || ""}`)
    .join("|");
}

export async function overlayTodayLive(payload: ScoreboardPayload, token: string, date: string): Promise<ScoreboardPayload> {
  if (date !== formatSingaporeDate() || payload.sport && payload.sport !== "football") return payload;
  const snapshot = peekLiveFast(token);
  if (!snapshot || snapshot.stale) void getLiveFast(token).catch(() => undefined);
  const ticks = snapshot && !snapshot.stale ? freshLiveTicks(snapshot.ticks, new Date(snapshot.at).toISOString()) : [];
  const liveMatches = peekLiveMatches(token).filter((match) => match.state === "in");
  let matches = payload.matches;
  let changed = false;
  const before = liveBoardSignature(matches);
  if (ticks.length) {
    const next = applyLiveTicks(matches, ticks);
    if (next !== matches) {
      matches = next;
      changed = true;
    }
  }
  if (liveMatches.length) {
    const merged = ensureInplayMatches(matches, liveMatches.map((match) => localizeMatchNames(settleLiveMatch(match))));
    if (liveBoardSignature(merged) !== before || merged.length !== matches.length) {
      matches = merged;
      changed = true;
    }
  }
  const missing = ticks.filter((tick) => !matches.some((match) => tickMatches(match, tick) || match.id === tick.id));
  if (missing.length) {
    matches = ensureInplayMatches(matches, missing.map((tick) => matchFromTick(tick, date)));
    changed = true;
  }
  if (snapshot && !snapshot.stale) {
    const closed = closeDroppedLiveMatches(matches, ticks, liveMatches);
    if (closed !== matches) {
      matches = closed;
      changed = true;
    }
  }
  matches = matches.map((match) => settleLiveMatch(match));
  if (changed && (matches.length !== payload.matches.length || liveBoardSignature(matches) !== before || missing.length > 0)) {
    matches = guardFootballBoard(collapseBetsFixtures(matches), date);
  }
  matches = matches.map((match) => blankFuturePrematch(match));
  return {
    ...payload,
    matches,
    liveCount: matches.filter((match) => match.state === "in").length,
  };
}
