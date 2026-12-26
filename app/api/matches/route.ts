import { betsCoolingDown } from "@/lib/bets-client";
import { ensureInplayMatches, lastBetsFootballBoard, loadBetsFootballBoard, mergeBetsIntoBoard, settleLiveMatch } from "@/lib/bets-football";
import { loadApiFootball, serverApiFootballKey } from "@/lib/api-football";
import { loadScoreboard } from "@/lib/espn";
import { loadLiveScoreBoard, mergeBoards } from "@/lib/livescore";
import { enrichFootballRanks } from "@/lib/analysis";
import { enrichFootballStats } from "@/lib/match-stats";
import { attachEspnOdds, attachLiveBet365Summaries, attachMarkets } from "@/lib/market";
import { loadSportBoard, loadSportBoardNearby } from "@/lib/multisport";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { formatSingaporeDate, isValidYmd } from "@/lib/time";
import type { ScoreboardPayload, SportId } from "@/lib/types";
import { localizeMatchNames } from "@/lib/zh-names";
import { hostedPaidKey, rememberMatchIds } from "@/lib/paid-access";
import { rememberMatchSnapshots } from "@/lib/match-snapshot";
import { withBoardCache } from "@/lib/board-response-cache";
import { getLiveFast } from "@/lib/live-fast";
import { applyLiveTicks } from "@/lib/live-ticks";
import { guardFootballBoard } from "@/lib/live-guard";
import { boardCacheKey, loadBoardSwr } from "@/lib/board-swr";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const LIVE_HEADERS = { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" };

function liveJson(body: unknown, status = 200) {
  return Response.json(body, { status, headers: LIVE_HEADERS });
}

const SPORTS = new Set<SportId>(["football", "basketball", "esports", "tennis", "baseball", "volleyball", "table_tennis", "badminton"]);

async function finishFootball(matches: import("@/lib/types").Match[], tab: string) {
  const scoped = tab === "live"
    ? matches.filter((match) => match.state === "in")
    : tab === "results" || tab === "post"
      ? matches.filter((match) => match.state === "post")
      : matches;
  return enrichFootballRanks(await enrichFootballStats(scoped));
}

async function overlayLiveClocks(matches: import("@/lib/types").Match[], token: string) {
  if (!matches.some((match) => match.state === "in")) return matches;
  try {
    const snapshot = await getLiveFast(token);
    return applyLiveTicks(matches, snapshot.ticks).map(settleLiveMatch);
  } catch {
    return matches.map(settleLiveMatch);
  }
}

function headerKey(request: Request, name: string, max = 120): string {
  const key = request.headers.get(name)?.trim() || "";
  return key.length > 0 && key.length <= max ? key : "";
}

export async function GET(request: Request) {
  const personal = ["x-api-football-key", "x-api-sports-key", "x-pandascore-key", "x-betsapi-token"].some((name) => request.headers.get(name));
  if (personal) return loadMatches(request);
  const url = new URL(request.url);
  const key = [...url.searchParams.entries()].sort().map(([k, v]) => `${k}=${v}`).join("&");
  return withBoardCache(key, () => loadMatches(request));
}

async function loadMatches(request: Request) {
  if (!rateLimit(clientKey(request))) {
    return liveJson({ ok: false, error: "请求过于频繁，请稍后再试" }, 429);
  }

  const url = new URL(request.url);
  const dateParam = url.searchParams.get("date") || formatSingaporeDate();
  if (!isValidYmd(dateParam)) {
    return liveJson({ ok: false, error: "日期格式无效" }, 400);
  }

  const sportParam = (url.searchParams.get("sport") || "football") as SportId;
  if (!SPORTS.has(sportParam)) {
    return liveJson({ ok: false, error: "运动类型无效" }, 400);
  }

  const provider = url.searchParams.get("provider") || "auto";
  if (!["auto", "espn", "api-football", "custom"].includes(provider)) {
    return liveJson({ ok: false, error: "数据源无效" }, 400);
  }
  const tab = url.searchParams.get("tab") || "";
  if (tab && !["", "live", "results", "post", "all"].includes(tab)) {
    return liveJson({ ok: false, error: "列表类型无效" }, 400);
  }
  const fetchedAt = new Date().toISOString();
  const personalFootball = headerKey(request, "x-api-football-key", 80);
  const personalSports = headerKey(request, "x-api-sports-key");
  const personalPanda = headerKey(request, "x-pandascore-key");
  const personalBets = headerKey(request, "x-betsapi-token");
  const hostedFootball = await hostedPaidKey(request, serverApiFootballKey());
  const hostedSports = await hostedPaidKey(request, process.env.API_SPORTS_KEY?.trim() || serverApiFootballKey());
  const hostedPanda = await hostedPaidKey(request, process.env.PANDASCORE_API_KEY);
  const hostedBets = await hostedPaidKey(request, process.env.BETSAPI_TOKEN);

  try {
    if (sportParam !== "football") {
      const keys = {
        apiSports: personalSports || hostedSports,
        pandascore: personalPanda || hostedPanda,
        betsapi: personalBets || hostedBets,
      };
      const board = url.searchParams.get("nearby") === "1"
        ? await loadSportBoardNearby(sportParam, dateParam, keys)
        : await loadSportBoard(sportParam, dateParam, keys);
      const localized = board.matches.map((match) => localizeMatchNames(match));
      const matches = sportParam === "basketball"
        ? await attachMarkets(localized, { sport: "basketball", date: dateParam, betsToken: personalBets || hostedBets })
        : localized;
      rememberMatchIds(matches);
      rememberMatchSnapshots(matches);
      const payload: ScoreboardPayload = {
        ok: true,
        source: board.source,
        sourceLabel: board.sourceLabel,
        date: dateParam,
        timezone: "Asia/Singapore",
        fetchedAt,
        cached: false,
        liveCount: matches.filter((match) => match.state === "in").length,
        matches,
        warning: board.warning,
        sport: sportParam,
        unlockHint: board.unlockHint,
      };
      return liveJson(payload);
    }

    const wantsPersonal = provider === "api-football" && personalFootball;
    const betsTokenEarly = personalBets || hostedBets;
    const wantsHosted = !wantsPersonal && provider !== "espn" && provider !== "auto" && Boolean(hostedFootball);
    const wantsHostedWithoutBets = !wantsPersonal && provider === "auto" && !betsTokenEarly && Boolean(hostedFootball);
    if (wantsPersonal || wantsHosted || wantsHostedWithoutBets) {
      const key = wantsPersonal ? personalFootball : hostedFootball;
      const loaded = await loadApiFootball(dateParam, key, wantsPersonal ? "user" : "server");
      const matches = await overlayLiveClocks(await finishFootball(await attachMarkets(loaded, {
        sport: "football",
        date: dateParam,
        betsToken: personalBets || hostedBets,
        apiFootballKey: key,
      }), tab), personalBets || hostedBets);
      rememberMatchIds(matches);
      rememberMatchSnapshots(matches);
      const payload: ScoreboardPayload = {
        ok: true,
        source: "api-football",
        sourceLabel: "全网实时源 (API-Football)",
        date: dateParam,
        timezone: "Asia/Singapore",
        fetchedAt,
        cached: false,
        liveCount: matches.filter((match) => match.state === "in").length,
        matches,
        sport: "football",
      };
      return liveJson(payload);
    }

    if (provider === "api-football" && !personalFootball && !hostedFootball) {
      return liveJson({ ok: false, error: "请先在设置中填写 API-Football 密钥" }, 400);
    }

    const today = formatSingaporeDate();
    if (provider === "espn") {
      const board = await loadScoreboard(dateParam, dateParam === today);
      const matches = await overlayLiveClocks(await finishFootball(await attachMarkets(board.matches, {
        sport: "football",
        date: dateParam,
        betsToken: personalBets || hostedBets,
        apiFootballKey: personalFootball || hostedFootball,
      }), tab), personalBets || hostedBets);
      rememberMatchIds(matches);
      rememberMatchSnapshots(matches);
      const warning = board.warning;
      const payload: ScoreboardPayload = {
        ok: true,
        source: "espn",
        sourceLabel: "免费公开源 · 主流联赛",
        date: dateParam,
        timezone: "Asia/Singapore",
        fetchedAt,
        cached: false,
        liveCount: matches.filter((match) => match.state === "in").length,
        matches,
        warning,
        sport: "football",
      };
      return liveJson(payload);
    }

    const betsToken = personalBets || hostedBets;
    const tokenHint = `${personalBets ? personalBets.slice(-4) : "hosted"}:${personalFootball ? personalFootball.slice(-4) : "hosted"}`;
    const payload = await loadBoardSwr(boardCacheKey({
      sport: "football",
      date: dateParam,
      tab,
      provider,
      tokenHint,
    }), async () => {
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
      const localized = withInplay.map((match) => localizeMatchNames(settleLiveMatch(match)));
      const withEspnOdds = await attachEspnOdds(localized, dateParam);
      const withMarkets = await attachMarkets(withEspnOdds, {
        sport: "football",
        date: dateParam,
        betsToken: personalBets || hostedBets,
        apiFootballKey: personalFootball || hostedFootball,
      });
      const withLiveBooks = betsToken ? await attachLiveBet365Summaries(withMarkets, betsToken) : withMarkets;
      const guarded = guardFootballBoard(await overlayLiveClocks(await finishFootball(withLiveBooks, tab), betsToken), dateParam);
      const matches = guarded;
      rememberMatchIds(matches);
      rememberMatchIds(localized);
      rememberMatchSnapshots(matches);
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
        fetchedAt,
        cached: false,
        liveCount: matches.filter((match) => match.state === "in").length,
        matches,
        warning,
        sport: "football",
      } satisfies ScoreboardPayload;
    });
    return liveJson(payload);
  } catch (error) {
    if (sportParam === "football" && provider !== "espn" && hostedFootball) {
      try {
        const today = formatSingaporeDate();
        const board = await loadScoreboard(dateParam, dateParam === today);
        const matches = guardFootballBoard(await overlayLiveClocks(await finishFootball(board.matches, tab), hostedBets), dateParam);
        rememberMatchIds(matches);
        rememberMatchSnapshots(matches);
        const warning = board.warning;
        return liveJson({
          ok: true,
          source: "espn",
          sourceLabel: "免费公开源 · 主流联赛",
          date: dateParam,
          timezone: "Asia/Singapore",
          fetchedAt,
          cached: false,
          liveCount: matches.filter((match) => match.state === "in").length,
          matches,
          warning: warning || "全网实时源暂时不可用，已切换免费公开源",
          sport: "football",
        } satisfies ScoreboardPayload);
      } catch {
        /* fall through */
      }
    }
    const message = error instanceof Error ? error.message : "比分源请求失败";
    return liveJson(
      {
        ok: false,
        source: provider,
        sourceLabel: "比分源",
        date: dateParam,
        timezone: "Asia/Singapore",
        fetchedAt,
        cached: false,
        liveCount: 0,
        matches: [],
        sport: sportParam,
        error: message.includes("unreachable") ? "公开比分源暂时无法连接" : "比分数据读取失败",
      } satisfies ScoreboardPayload,
      502,
    );
  }
}
