import { applyAnalysisRanks, loadMatchAnalysis, mergeBetsHistory } from "@/lib/analysis";
import { loadBetsHistoryResult } from "@/lib/bets-history";
import { cacheGet, cacheSet } from "@/lib/cache";
import { analysisHasHistory } from "@/lib/history-side";
import { buildLiveCommentary } from "@/lib/commentary";
import { loadBetsFootballDetail } from "@/lib/bets-football";
import { loadApiFootballDetail, serverApiFootballKey } from "@/lib/api-football";
import { backfillMatchDetail, detailFromSnapshot } from "@/lib/detail-fallback";
import { localizeEventLines } from "@/lib/event-zh";
import { reconcileEventSides } from "@/lib/finish";
import { loadMatchDetail } from "@/lib/espn";
import { loadMatchIntel } from "@/lib/intel";
import { loadLiveScoreDetail } from "@/lib/livescore";
import { enrichMatchMarket } from "@/lib/market";
import { findMatchSnapshot, overlayBoardSnapshot, rememberMatchSnapshots } from "@/lib/match-snapshot";
import type { Match, MatchDetail } from "@/lib/types";
import { loadSportBoard, loadSportDetail } from "@/lib/multisport";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { formatSingaporeDate } from "@/lib/time";
import { localizeMatchNames } from "@/lib/zh-names";
import { hostedPaidKey, rememberMatchIds } from "@/lib/paid-access";
import { detailCacheKey, loadDetailSwr, withBudget } from "@/lib/detail-swr";
import { getLiveFast } from "@/lib/live-fast";
import { applyLiveTicks } from "@/lib/live-ticks";
import { blankFuturePrematch, closeZombieMatch, settleStaleSingleSource } from "@/lib/live-guard";
import { ensureFootballWarmup } from "@/lib/ensure-warm";
import { capDetailGoals, ensureGoalEvents } from "@/lib/goal-fallback";
import { eventHasNamedPlayer } from "@/lib/finish";
import { mergeMatchStats, sanitizeMatchStats, stampMatchStats } from "@/lib/match-stats";
import { settleLiveMatch } from "@/lib/bets-football";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const LIVE_HEADERS = { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" };

function liveJson(body: unknown, status = 200) {
  return Response.json(body, { status, headers: LIVE_HEADERS });
}

async function withFootballAnalysis(match: Match | MatchDetail): Promise<MatchDetail> {
  const detail = match as MatchDetail;
  const base: MatchDetail = {
    ...match,
    commentary: localizeEventLines(detail.commentary || []),
    lineups: detail.lineups,
    analysis: detail.analysis,
  };
  if (match.sport && match.sport !== "football") return base;
  const reconciled = ensureGoalEvents(reconcileEventSides({ ...match, events: match.events || [] }));
  try {
    const analysis = await loadMatchAnalysis(reconciled);
    const ranked = applyAnalysisRanks(reconciled, analysis);
    const commentary = reconciled.events.length
      ? buildLiveCommentary({ ...reconciled, events: reconciled.events })
      : (detail.commentary && detail.commentary.length ? localizeEventLines(detail.commentary) : buildLiveCommentary(reconciled));
    return {
      ...base,
      ...reconciled,
      ...ranked,
      analysis,
      commentary,
    };
  } catch {
    return {
      ...base,
      ...reconciled,
      analysis: null,
      commentary: reconciled.events.length ? buildLiveCommentary(reconciled) : ((detail.commentary && detail.commentary.length) ? localizeEventLines(detail.commentary) : buildLiveCommentary(reconciled)),
    };
  }
}

function betsTokenOf(request: Request, hostedBets: string): string {
  const personalBets = request.headers.get("x-betsapi-token")?.trim() || "";
  return personalBets && personalBets.length <= 120 ? personalBets : hostedBets;
}

function alignDetailWithBoard(match: MatchDetail): MatchDetail {
  const snap = findMatchSnapshot(match);
  const aligned = overlayBoardSnapshot(match, snap);
  const settled = aligned.sport && aligned.sport !== "football" ? aligned : settleStaleSingleSource({ ...aligned, ...settleLiveMatch(aligned) });
  rememberMatchSnapshots([settled]);
  return settled;
}

async function overlayDetailClock(match: MatchDetail, token: string): Promise<MatchDetail> {
  const snap = findMatchSnapshot(match);
  if (snap && snap.state === "in" && match.state !== "in" && match.state !== "post") {
    match = overlayBoardSnapshot(match, snap);
  }
  if (match.state !== "in" || (match.sport && match.sport !== "football")) return alignDetailWithBoard(match);
  try {
    const snapshot = await getLiveFast(token);
    const [next] = applyLiveTicks([match], snapshot.ticks);
    const merged = next ? { ...match, ...next } : match;
    return alignDetailWithBoard(closeZombieMatch(settleLiveMatch(merged) as MatchDetail));
  } catch {
    return alignDetailWithBoard(match);
  }
}

async function finishFootballDetail(
  loaded: MatchDetail,
  request: Request,
  hostedBets: string,
  footballKey: string,
): Promise<MatchDetail> {
  const token = betsTokenOf(request, hostedBets);
  const earlySnap = findMatchSnapshot(loaded);
  const earlyEventId = loaded.betsEventId || earlySnap?.betsEventId || (loaded.id.startsWith("bf-") ? loaded.id.slice(3) : "");
  if (earlyEventId) loaded.betsEventId = earlyEventId;
  const historyPromise = token && earlyEventId
    ? withBudget(loadBetsHistoryResult(loaded, token), 8000, { status: "failed" as const })
    : Promise.resolve({ status: "empty" as const });
  const analysisPromise = withBudget(loadMatchAnalysis(loaded, token), 12000, null);
  const filled = await withBudget(backfillMatchDetail(loaded, token), 4200, loaded);
  const snap = findMatchSnapshot(filled);
  const betsEventId = filled.betsEventId || snap?.betsEventId || earlyEventId || (filled.id.startsWith("bf-") ? filled.id.slice(3) : "");
  if (betsEventId) filled.betsEventId = betsEventId;
  const [enriched, analysisRaw, historyLoad] = await Promise.all([
    withBudget(enrichMatchMarket(filled, { betsToken: token, apiFootballKey: footballKey }), 2800, filled),
    analysisPromise,
    historyPromise,
  ]);
  const retrying = request.headers.get("x-k3-analysis-retry") === "1";
  const stableKey = `analysis:stable:v9:${filled.id}:${filled.betsEventId || betsEventId || ""}`;
  const cachedStable = cacheGet<MatchDetail["analysis"]>(stableKey);
  const history = historyLoad.status === "ok" ? historyLoad.payload : null;
  let analysis = cachedStable || mergeBetsHistory(filled, analysisRaw, history);
  const expectHistory = Boolean(token && (filled.betsEventId || betsEventId));
  const historyFailed = historyLoad.status === "failed";
  let analysisPending = false;
  if (cachedStable && analysisHasHistory(cachedStable)) {
    analysis = cachedStable;
  } else if (expectHistory && historyFailed && !retrying) {
    analysisPending = true;
  } else if (analysisHasHistory(analysis)) {
    cacheSet(stableKey, analysis, 60 * 60_000);
  } else if (expectHistory && !retrying && !analysisHasHistory(analysis)) {
    analysisPending = true;
  }
  const namedGoals = (events: MatchDetail["events"] | undefined) => (events || []).filter((event) => (event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal") && eventHasNamedPlayer(event)).length;
  const filledNamed = namedGoals(filled.events);
  const enrichedNamed = namedGoals(enriched.events);
  const merged = ensureGoalEvents(reconcileEventSides({
    ...filled,
    ...enriched,
    events: enrichedNamed > filledNamed ? enriched.events : filledNamed > enrichedNamed ? filled.events : filled.events.length >= (enriched.events || []).length ? filled.events : enriched.events,
    stats: sanitizeMatchStats(mergeMatchStats(filled.stats, enriched.stats)),
    lineups: filled.lineups,
    commentary: filled.commentary,
  }) as MatchDetail);
  const ranked = applyAnalysisRanks(merged, analysis);
  const commentary = merged.events.length
    ? buildLiveCommentary({ ...merged, events: merged.events })
    : (merged.commentary && merged.commentary.length ? localizeEventLines(merged.commentary) : buildLiveCommentary({ ...merged, events: merged.events }));
  const match = localizeMatchNames({
    ...merged,
    ...ranked,
    analysis,
    analysisPending,
    commentary,
  });
  const guarded = closeZombieMatch(match);
  const keptId = guarded.betsEventId || betsEventId || findMatchSnapshot(guarded)?.betsEventId || "";
  const resolvedBase = keptId ? { ...guarded, betsEventId: keptId } : guarded;
  const intel = await withBudget(loadMatchIntel(resolvedBase), 8000, { home: [], away: [], scorers: [], source: "" });
  const resolved = { ...resolvedBase, intel };
  rememberMatchIds([resolved]);
  const aligned = stampMatchStats(capDetailGoals(blankFuturePrematch(alignDetailWithBoard(resolved)), findMatchSnapshot(resolved))) as MatchDetail;
  rememberMatchSnapshots([aligned]);
  return aligned;
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  ensureFootballWarmup();
  if (!rateLimit(`detail:${clientKey(request)}`, 180)) {
    return liveJson({ ok: false, error: "请求过于频繁，请稍后再试" }, 429);
  }
  const { id } = await context.params;
  const personalKey = request.headers.get("x-api-football-key")?.trim() || "";
  const hostedKey = await hostedPaidKey(request, serverApiFootballKey());
  const hostedBets = await hostedPaidKey(request, process.env.BETSAPI_TOKEN);
  const footballKey = personalKey && personalKey.length <= 80 ? personalKey : hostedKey;
  const paid = Boolean(footballKey || betsTokenOf(request, hostedBets));

  if (/^af-\d{1,12}$/.test(id)) {
    const key = personalKey && personalKey.length <= 80 ? personalKey : hostedKey;
    if (!key) return liveJson({ ok: false, error: "全网实时源未配置" }, 400);
    try {
      const match = localizeMatchNames(await withFootballAnalysis(await loadApiFootballDetail(id, key, personalKey ? "user" : "server")));
      rememberMatchIds([match]);
      rememberMatchSnapshots([match]);
      return liveJson({ ok: true, match, fetchedAt: new Date().toISOString() });
    } catch {
      const fallback = await detailFromSnapshot(id, betsTokenOf(request, hostedBets));
      if (fallback) return liveJson({ ok: true, match: closeZombieMatch(fallback), fetchedAt: new Date().toISOString() });
      return liveJson({ ok: false, error: "比赛详情暂时无法读取" }, 502);
    }
  }

  if (/^bf-\d{1,12}$/.test(id)) {
    const token = betsTokenOf(request, hostedBets);
    if (!token) return liveJson({ ok: false, error: "BetsAPI 未配置" }, 400);
    try {
      const loaded = localizeMatchNames(await overlayDetailClock(await loadDetailSwr(detailCacheKey(id, paid), async () => {
        const detail = await loadBetsFootballDetail(id, token);
        return finishFootballDetail(detail, request, hostedBets, footballKey);
      }), token));
      const match = capDetailGoals(loaded, findMatchSnapshot(loaded));
      return liveJson({ ok: true, match, fetchedAt: new Date().toISOString() });
    } catch {
      const fallback = await detailFromSnapshot(id, token);
      if (fallback) {
        try {
          const match = localizeMatchNames(await finishFootballDetail(fallback, request, hostedBets, footballKey));
          return liveJson({ ok: true, match: capDetailGoals(closeZombieMatch(match), findMatchSnapshot(match)), fetchedAt: new Date().toISOString() });
        } catch {
          return liveJson({ ok: true, match: capDetailGoals(closeZombieMatch(fallback), findMatchSnapshot(fallback)), fetchedAt: new Date().toISOString() });
        }
      }
      return liveJson({ ok: false, error: "比赛详情暂时无法读取" }, 502);
    }
  }

  if (/^ls-\d{1,12}$/.test(id) || /^lsb-\d{1,12}$/.test(id) || /^lst-\d{1,12}$/.test(id)) {
    try {
      const match = await loadDetailSwr(detailCacheKey(id, paid), async () => {
        let loaded = await withBudget(loadLiveScoreDetail(id), 4500, null as unknown as MatchDetail);
        if (!loaded) throw new Error("比赛详情暂时无法读取");
        if (id.startsWith("lsb-") && loaded.state === "in") {
          try {
            const board = await loadSportBoard("basketball", loaded.singaporeDate || formatSingaporeDate(), {});
            const hit = board.matches.find((item) => item.id === id);
            if (hit && hit.state === "in" && hit.statusText && hit.statusText !== "未开") {
              loaded = {
                ...loaded,
                statusText: hit.statusText,
                minute: hit.minute || hit.statusText,
                period: hit.period,
                clockSeconds: hit.clockSeconds,
              };
            }
          } catch {
            /* keep the LiveScore quarter label if ESPN is briefly unavailable */
          }
        }
        if (id.startsWith("ls-")) return finishFootballDetail(loaded, request, hostedBets, footballKey);
        return localizeMatchNames(await withBudget(enrichMatchMarket(loaded, {
          betsToken: betsTokenOf(request, hostedBets),
          apiFootballKey: footballKey,
        }), 4000, loaded)) as MatchDetail;
      });
      const liveMatch = id.startsWith("ls-") ? localizeMatchNames(await overlayDetailClock(match, betsTokenOf(request, hostedBets))) : match;
      const aligned = id.startsWith("ls-") ? capDetailGoals(alignDetailWithBoard(liveMatch), findMatchSnapshot(liveMatch)) : liveMatch;
      rememberMatchIds([aligned]);
      rememberMatchSnapshots([aligned as Match]);
      return liveJson({ ok: true, match: aligned, fetchedAt: new Date().toISOString() });
    } catch {
      const fallback = await detailFromSnapshot(id, betsTokenOf(request, hostedBets));
      if (fallback) return liveJson({ ok: true, match: id.startsWith("ls-") ? capDetailGoals(closeZombieMatch(fallback), findMatchSnapshot(fallback)) : fallback, fetchedAt: new Date().toISOString() });
      return liveJson({ ok: false, error: "比赛详情暂时无法读取" }, 502);
    }
  }

  if (/^(bb-(nba|ncaab)-\d+|bs-mlb-\d+|vb-(ncaavb-m|ncaavb-w)-\d+|bt-(92|94)-\d+)$/.test(id)) {
    try {
      const loaded = await loadSportDetail(id, {
        betsapi: betsTokenOf(request, hostedBets),
      });
      const match = await enrichMatchMarket(loaded, {
        betsToken: betsTokenOf(request, hostedBets),
      });
      rememberMatchIds([match]);
      return liveJson({ ok: true, match, fetchedAt: new Date().toISOString() });
    } catch {
      return liveJson({ ok: false, error: "比赛详情暂时无法读取" }, 502);
    }
  }

  const espnRawId = /^espn-\d{5,12}$/.test(id) ? id.slice(5) : /^\d{5,12}$/.test(id) ? id : "";
  if (!espnRawId) {
    return liveJson({ ok: false, error: "比赛编号无效" }, 400);
  }
  try {
    const match = await loadDetailSwr(detailCacheKey(id, paid), async () => {
      const loaded = await loadMatchDetail(espnRawId);
      return finishFootballDetail(loaded, request, hostedBets, footballKey);
    });
    return liveJson({ ok: true, match, fetchedAt: new Date().toISOString() });
  } catch {
    const fallback = await detailFromSnapshot(id, betsTokenOf(request, hostedBets));
    if (fallback) return liveJson({ ok: true, match: closeZombieMatch(fallback), fetchedAt: new Date().toISOString() });
    return liveJson({ ok: false, error: "比赛详情暂时无法读取" }, 502);
  }
}
