import { ensureInplayMatches, settleLiveMatch } from "./bets-football";
import { canonicalLeagueLabel } from "./league-labels";
import { colorForLeague } from "./leagues";
import { getLiveFast, peekLiveMatches } from "./live-fast";
import { freshLiveTicks } from "./live-fresh";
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

export async function overlayTodayLive(payload: ScoreboardPayload, token: string, date: string): Promise<ScoreboardPayload> {
  if (date !== formatSingaporeDate() || payload.sport && payload.sport !== "football") return payload;
  let ticks: LiveTick[] = [];
  let liveMatches: Match[] = [];
  try {
    const snapshot = await Promise.race([
      getLiveFast(token),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);
    if (snapshot && !snapshot.stale) ticks = freshLiveTicks(snapshot.ticks, new Date(snapshot.at).toISOString());
    liveMatches = peekLiveMatches(token).filter((match) => match.state === "in");
  } catch {
    liveMatches = peekLiveMatches(token).filter((match) => match.state === "in");
  }
  let matches = ticks.length ? applyLiveTicks(payload.matches, ticks) : payload.matches;
  if (liveMatches.length) matches = ensureInplayMatches(matches, liveMatches.map((match) => localizeMatchNames(settleLiveMatch(match))));
  const missing = ticks.filter((tick) => !matches.some((match) => tickMatches(match, tick) || match.id === tick.id));
  if (missing.length) {
    matches = ensureInplayMatches(matches, missing.map((tick) => matchFromTick(tick, date)));
  }
  matches = matches.map((match) => localizeMatchNames(settleLiveMatch(match)));
  return {
    ...payload,
    matches,
    liveCount: matches.filter((match) => match.state === "in").length,
  };
}
