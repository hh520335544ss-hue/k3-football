import { enrichFootballRanks } from "./analysis";
import { serverApiFootballKey } from "./api-football";
import { betsCoolingDown } from "./bets-client";
import { collapseBetsFixtures, ensureInplayMatches, lastBetsFootballBoard, loadBetsFootballBoard, mergeBetsIntoBoard, settleLiveMatch } from "./bets-football";
import { loadScoreboard } from "./espn";
import { getLiveFast, peekLiveFast } from "./live-fast";
import { closeDroppedLiveMatches, guardFootballBoard } from "./live-guard";
import { applyLiveTicks } from "./live-ticks";
import { loadLiveScoreBoard, mergeBoards } from "./livescore";
import { applyCachedPrematchBooks, attachEspnOdds, attachLiveBet365Summaries, attachMarkets, scheduleMarketBackfill } from "./market";
import { rememberMatchSnapshots } from "./match-snapshot";
import { enrichFootballStats } from "./match-stats";
import { rememberMatchIds } from "./paid-access";
import { formatSingaporeDate } from "./time";
import type { Match, ScoreboardPayload } from "./types";
import { localizeMatchNames } from "./zh-names";

async function finishFootball(matches: Match[], tab: string) {
  const scoped = tab === "live"
    ? matches.filter((match) => match.state === "in")
    : tab === "results" || tab === "post"
      ? matches.filter((match) => match.state === "post")
      : matches;
  return enrichFootballRanks(await enrichFootballStats(scoped));
}

async function overlayLiveClocks(matches: Match[], token: string) {
  if (!matches.some((match) => match.state === "in")) return matches;
  try {
    let snapshot = peekLiveFast(token);
    if (!snapshot || snapshot.stale) {
      snapshot = await Promise.race([
        getLiveFast(token),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 4_000)),
      ]).catch(() => snapshot);
    } else {
      void getLiveFast(token).catch(() => undefined);
    }
    if (!snapshot || snapshot.stale) return matches.map(settleLiveMatch);
    const ticked = applyLiveTicks(matches, snapshot.ticks);
    return closeDroppedLiveMatches(ticked, snapshot.ticks).map(settleLiveMatch);
  } catch {
    return matches.map(settleLiveMatch);
  }
}

export async function loadAutoFootballBoard(options: {
  date: string;
  tab: string;
  betsToken: string;
  footballKey?: string;
  fetchedAt?: string;
}): Promise<ScoreboardPayload> {
  const today = formatSingaporeDate();
  const dateParam = options.date;
  const tab = options.tab;
  const betsToken = options.betsToken;
  const footballKey = options.footballKey || serverApiFootballKey();
  const includeLive = dateParam === today;
  const [betsResult, liveScoreResult, espnResult] = await Promise.allSettled([
    betsToken ? loadBetsFootballBoard(dateParam, betsToken) : Promise.resolve([]),
    loadLiveScoreBoard("soccer", dateParam, includeLive),
    loadScoreboard(dateParam, includeLive),
  ]);
  const keptBets = betsToken ? lastBetsFootballBoard(dateParam, betsToken) : [];
  const betsMatches = betsResult.status === "fulfilled" && betsResult.value.length
    ? betsResult.value
    : keptBets;
  const liveScoreMatches = liveScoreResult.status === "fulfilled" ? liveScoreResult.value : [];
  const espnMatches = espnResult.status === "fulfilled" ? espnResult.value.matches : [];
  if (!betsMatches.length && !liveScoreMatches.length && !espnMatches.length) {
    throw new Error("live source unreachable");
  }
  const freeMerged = mergeBoards(liveScoreMatches, espnMatches);
  const merged = betsMatches.length ? mergeBetsIntoBoard(freeMerged, betsMatches, betsCoolingDown()) : freeMerged;
  const withInplay = betsMatches.length
    ? ensureInplayMatches(merged, betsMatches.filter((match) => match.state === "in"))
    : merged;
  const localized = withInplay.map((match) => localizeMatchNames(settleLiveMatch({ ...match, sport: match.sport || "football" })));
  const withEspnOdds = await attachEspnOdds(localized, dateParam);
  const withMarkets = await attachMarkets(withEspnOdds, {
    sport: "football",
    date: dateParam,
    betsToken,
    apiFootballKey: footballKey,
  });
  const withCachedBooks = betsToken ? applyCachedPrematchBooks(withMarkets, betsToken) : withMarkets;
  const withLiveBooks = betsToken ? await attachLiveBet365Summaries(withCachedBooks, betsToken) : withCachedBooks;
  const guarded = guardFootballBoard(collapseBetsFixtures(await overlayLiveClocks(await finishFootball(withLiveBooks, tab), betsToken)), dateParam);
  const overlaid = guarded;
  scheduleMarketBackfill(overlaid, betsToken);
  rememberMatchIds(overlaid);
  rememberMatchIds(localized);
  rememberMatchSnapshots(overlaid);
  rememberMatchSnapshots(localized);
  const warning = [
    betsToken && !betsMatches.length && (betsResult.status === "rejected" || betsCoolingDown()) ? "足球实时源暂时不可用，已回退公开赛程" : "",
    betsToken && betsResult.status === "fulfilled" && !betsMatches.length ? "本页暂无实时场次，已显示公开赛程" : "",
    liveScoreResult.status === "rejected" ? "全球即时源暂时不可用，已显示公开场次" : "",
    espnResult.status === "rejected" ? "公开补充源暂时不可用" : espnResult.status === "fulfilled" ? espnResult.value.warning || "" : "",
  ].filter(Boolean).join("；") || undefined;
  return {
    ok: true,
    source: betsMatches.length ? "betsapi" : liveScoreMatches.length ? "livescore" : "espn",
    sourceLabel: betsMatches.length
      ? "足球实时源 + 全球公开赛程"
      : liveScoreMatches.length ? "免费公开源 · 全球足球" : "免费公开源 · 主流联赛",
    date: dateParam,
    timezone: "Asia/Singapore",
    fetchedAt: new Date().toISOString(),
    cached: false,
    liveCount: overlaid.filter((match) => match.state === "in").length,
    matches: overlaid,
    warning,
    sport: "football",
  };
}

export async function loadFastFootballBoard(date: string): Promise<ScoreboardPayload> {
  const includeLive = date === formatSingaporeDate();
  let liveScoreMatches: Match[] = [];
  try {
    liveScoreMatches = await loadLiveScoreBoard("soccer", date, includeLive, true);
  } catch {
    liveScoreMatches = [];
  }
  let espnMatches: Match[] = [];
  if (!liveScoreMatches.length) {
    try {
      espnMatches = (await loadScoreboard(date, includeLive)).matches;
    } catch {
      espnMatches = [];
    }
  }
  const merged = guardFootballBoard(
    collapseBetsFixtures(mergeBoards(liveScoreMatches, espnMatches).map((match) => localizeMatchNames({ ...match, sport: match.sport || "football" }))),
    date,
  );
  if (!merged.length) throw new Error("live source unreachable");
  return {
    ok: true,
    source: liveScoreMatches.length ? "livescore" : "espn",
    sourceLabel: liveScoreMatches.length ? "免费公开源 · 全球足球" : "免费公开源 · 主流联赛",
    date,
    timezone: "Asia/Singapore",
    fetchedAt: new Date().toISOString(),
    cached: false,
    liveCount: merged.filter((match) => match.state === "in").length,
    matches: merged,
    sport: "football",
  };
}
