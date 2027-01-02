import { enrichFootballRanks } from "./analysis";
import { serverApiFootballKey } from "./api-football";
import { betsCoolingDown } from "./bets-client";
import { collapseBetsFixtures, ensureInplayMatches, lastBetsFootballBoard, loadBetsFootballBoard, mergeBetsIntoBoard, overlayMatchedFreeScores, settleLiveMatch } from "./bets-football";
import { loadScoreboard } from "./espn";
import { getLiveFast, peekLiveFast } from "./live-fast";
import { blankFuturePrematch, closeDroppedLiveMatches, guardFootballBoard, restoreFutureKickoff, settleStaleSingleSource } from "./live-guard";
import { applyLiveTicks } from "./live-ticks";
import { loadLiveScoreBoard, mergeBoards } from "./livescore";
import { applyCachedPrematchBooks, attachEspnOdds, attachLiveBet365Summaries, attachMarkets, scheduleMarketBackfill } from "./market";
import { stampMatchMarket } from "./live-odds";
import { findMatchSnapshot, peekMatchSnapshot, rememberMatchSnapshots } from "./match-snapshot";
import { enrichFootballStats } from "./match-stats";
import { rememberMatchIds } from "./paid-access";
import { alignKickoffDate, formatSingaporeDate, scopeFootballDateList } from "./time";
import type { Match, ScoreboardPayload } from "./types";
import { localizeMatchNames } from "./zh-names";
import { preserveMatchProgress, retainTrustedLive } from "./live-progress";
import { aliasTeamKey } from "./fixture-alias";
import { attachBoardGoals } from "./goal-fallback";
import { scheduleGoalSync } from "./goal-sync";

async function finishFootball(matches: Match[], tab: string) {
  const scoped = tab === "live"
    ? matches.filter((match) => match.state === "in")
    : tab === "results" || tab === "post"
      ? matches.filter((match) => match.state === "post")
      : matches;
  return enrichFootballRanks(await enrichFootballStats(scoped));
}

type FreeBoardCache = { liveScore: Map<string, Match[]>; espn: Map<string, Match[]> };
const globalFreeBoards = globalThis as typeof globalThis & { __k3FreeBoards?: FreeBoardCache };

function freeBoardCache(): FreeBoardCache {
  const current = globalFreeBoards.__k3FreeBoards;
  if (current?.liveScore instanceof Map && current.espn instanceof Map) return current;
  const next: FreeBoardCache = { liveScore: new Map(), espn: new Map() };
  globalFreeBoards.__k3FreeBoards = next;
  return next;
}

function readFreeBoard(kind: "liveScore" | "espn", date: string): Match[] {
  return freeBoardCache()[kind].get(date) || [];
}

function writeFreeBoard(kind: "liveScore" | "espn", date: string, rows: Match[]): void {
  if (rows.length) freeBoardCache()[kind].set(date, rows);
}

function withBudget<T>(promise: Promise<T>, ms: number, fallback: () => T): Promise<T> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(fallback());
    }, ms);
    promise.then((value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    }).catch(() => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(fallback());
    });
  });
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
  const betsPromise = betsToken ? loadBetsFootballBoard(dateParam, betsToken) : Promise.resolve([]);
  const liveScorePromise = loadLiveScoreBoard("soccer", dateParam, includeLive).then((rows) => {
    const kept = scopeFootballDateList(retainTrustedLive(rows, readFreeBoard("liveScore", dateParam)), dateParam, today);
    writeFreeBoard("liveScore", dateParam, kept);
    return kept;
  });
  const espnPromise = loadScoreboard(dateParam, includeLive).then((board) => {
    const kept = scopeFootballDateList(retainTrustedLive(board.matches, readFreeBoard("espn", dateParam)), dateParam, today);
    writeFreeBoard("espn", dateParam, kept);
    return { ...board, matches: kept };
  });
  const freeBudgetMs = betsToken ? 6_000 : 12_000;
  const [betsResult, liveScoreResult, espnResult] = await Promise.allSettled([
    betsPromise,
    withBudget(liveScorePromise, freeBudgetMs, () => readFreeBoard("liveScore", dateParam)),
    withBudget(espnPromise, freeBudgetMs, () => ({ matches: readFreeBoard("espn", dateParam) })),
  ]);
  const keptBets = betsToken ? lastBetsFootballBoard(dateParam, betsToken) : [];
  const freshBets = betsResult.status === "fulfilled" && betsResult.value.length ? betsResult.value : [];
  const betsMatches = scopeFootballDateList(freshBets.length ? freshBets : keptBets, dateParam, today);
  const liveScoreMatches = scopeFootballDateList(liveScoreResult.status === "fulfilled" ? liveScoreResult.value : readFreeBoard("liveScore", dateParam), dateParam, today);
  const espnMatches = scopeFootballDateList(espnResult.status === "fulfilled" ? espnResult.value.matches : readFreeBoard("espn", dateParam), dateParam, today);
  if (!betsMatches.length && !liveScoreMatches.length && !espnMatches.length) {
    throw new Error("live source unreachable");
  }
  const freeMerged = await mergeBoards(liveScoreMatches, espnMatches);
  const betsStale = Boolean(betsToken && betsMatches.length && (!freshBets.length || betsCoolingDown() || betsResult.status === "rejected"));
  const merged = betsMatches.length
    ? (betsStale ? overlayMatchedFreeScores(betsMatches, freeMerged) : await mergeBetsIntoBoard(freeMerged, betsMatches, betsCoolingDown()))
    : freeMerged;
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
  await new Promise<void>((resolve) => setImmediate(resolve));
  const guarded = guardFootballBoard(collapseBetsFixtures(await overlayLiveClocks(await finishFootball(withLiveBooks, tab), betsToken)), dateParam);
  const aligned = guarded.map((match) => {
    const snap = findMatchSnapshot(match);
    if (!snap) return blankFuturePrematch(match);
    const held = preserveMatchProgress(match, { ...snap, id: match.id, betsEventId: match.betsEventId || snap.betsEventId });
    const snapStillPrematch = held.state === "pre" && held.home.score == null && held.away.score == null;
    const guardedSettled = match.state === "other" && (match.statusText === "待定" || match.statusText === "延期/待确认");
    return settleStaleSingleSource(settleLiveMatch(restoreFutureKickoff(blankFuturePrematch({
      ...match,
      state: guardedSettled && snapStillPrematch ? match.state : held.state,
      statusText: guardedSettled && snapStillPrematch ? match.statusText : held.statusText,
      minute: guardedSettled && snapStillPrematch ? match.minute : held.minute,
      clockSeconds: held.clockSeconds,
      clockSyncedAt: held.clockSyncedAt,
      timerRunning: held.timerRunning,
      period: held.period,
      home: { ...match.home, score: held.home.score },
      away: { ...match.away, score: held.away.score },
      events: held.events,
    }))));
  });
  const dated = scopeFootballDateList(collapseBetsFixtures(aligned.map((match) => alignKickoffDate(match))), dateParam, today);
  const enriched = await enrichFootballStats(dated);
  const crestIndex = new Map<string, string>();
  for (const pool of [liveScoreMatches, betsMatches, espnMatches, enriched]) {
    for (const row of pool) {
      for (const side of [row.home, row.away]) {
        if (!side.logo) continue;
        for (const nm of [side.name, side.nameZh]) {
          const k = aliasTeamKey(nm);
          if (k && k.length >= 2 && !crestIndex.has(k)) crestIndex.set(k, side.logo);
        }
      }
    }
  }
  const withCrests = enriched.map((match) => {
    const homeLogo = match.home.logo || crestIndex.get(aliasTeamKey(match.home.name)) || crestIndex.get(aliasTeamKey(match.home.nameZh)) || "";
    const awayLogo = match.away.logo || crestIndex.get(aliasTeamKey(match.away.name)) || crestIndex.get(aliasTeamKey(match.away.nameZh)) || "";
    if (homeLogo === match.home.logo && awayLogo === match.away.logo) return match;
    return {
      ...match,
      home: { ...match.home, logo: homeLogo },
      away: { ...match.away, logo: awayLogo },
    };
  });
  const overlaid = attachBoardGoals(withCrests, withCrests.map((match) => peekMatchSnapshot(match.id) || findMatchSnapshot(match)));
  scheduleMarketBackfill(overlaid, betsToken);
  scheduleGoalSync(overlaid, betsToken);
  rememberMatchIds(overlaid);
  rememberMatchIds(localized);
  rememberMatchSnapshots(overlaid);
  const warning = [
    betsStale ? "足球实时源暂时不可用，已保留上一份赛程，仅更新能对上的比分" : "",
    betsToken && !betsMatches.length && (betsResult.status === "rejected" || betsCoolingDown()) ? "足球实时源暂时不可用，已回退公开赛程" : "",
    betsToken && betsResult.status === "fulfilled" && !freshBets.length && !keptBets.length ? "本页暂无实时场次，已显示公开赛程" : "",
    liveScoreResult.status === "rejected" ? "全球即时源暂时不可用，已显示公开场次" : "",
    espnResult.status === "rejected" ? "公开补充源暂时不可用" : espnResult.status === "fulfilled" ? ("warning" in espnResult.value ? espnResult.value.warning || "" : "") : "",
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
    generatedAt: new Date().toISOString(),
    cached: false,
    liveCount: overlaid.filter((match) => match.state === "in").length,
    matches: overlaid.map((match) => stampMatchMarket(match)),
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
  const merged = scopeFootballDateList(guardFootballBoard(
    collapseBetsFixtures((await mergeBoards(liveScoreMatches, espnMatches)).map((match) => alignKickoffDate(localizeMatchNames({ ...match, sport: match.sport || "football" })))),
    date,
  ), date);
  if (!merged.length) throw new Error("live source unreachable");
  const enriched = await enrichFootballStats(merged);
  const matches = attachBoardGoals(enriched, enriched.map((match) => peekMatchSnapshot(match.id) || findMatchSnapshot(match)));
  return {
    ok: true,
    source: liveScoreMatches.length ? "livescore" : "espn",
    sourceLabel: liveScoreMatches.length ? "免费公开源 · 全球足球" : "免费公开源 · 主流联赛",
    date,
    timezone: "Asia/Singapore",
    fetchedAt: new Date().toISOString(),
    generatedAt: new Date().toISOString(),
    cached: false,
    liveCount: matches.filter((match) => match.state === "in").length,
    matches,
    sport: "football",
  };
}
