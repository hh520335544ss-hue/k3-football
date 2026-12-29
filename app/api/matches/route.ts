import { loadApiFootball, serverApiFootballKey } from "@/lib/api-football";
import { loadScoreboard } from "@/lib/espn";
import { loadAutoFootballBoard, loadFastFootballBoard } from "@/lib/football-board";
import { settleLiveMatch } from "@/lib/bets-football";
import { attachMarkets } from "@/lib/market";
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
import { closeDroppedLiveMatches, guardFootballBoard } from "@/lib/live-guard";
import { BOARD_FRESH_MS, boardCacheKey, loadBoardSwr, peekBoardBytes, refreshBoardInBackground } from "@/lib/board-swr";
import { overlayTodayLive } from "@/lib/live-overlay";
import { ensureFootballWarmup, waitForFootballSnapshot } from "@/lib/ensure-warm";
import { stampAgeMs, withoutStaleLive } from "@/lib/live-fresh";
import { enrichFootballRanks } from "@/lib/analysis";
import { enrichFootballStats } from "@/lib/match-stats";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const LIVE_HEADERS = { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" };

function liveJson(body: unknown, status = 200) {
  return Response.json(body, { status, headers: LIVE_HEADERS });
}

function refreshHostedSnapshot(date: string, key: string, fetchedAt: string): void {
  if (stampAgeMs(fetchedAt) <= BOARD_FRESH_MS) return;
  const betsToken = process.env.BETSAPI_TOKEN?.trim() || "";
  const footballKey = serverApiFootballKey();
  void refreshBoardInBackground(key, () => loadAutoFootballBoard({
    date,
    tab: "",
    betsToken,
    footballKey,
  })).catch(() => undefined);
}

function snapshotResponse(request: Request, key: string, started: number, date: string): Response | null {
  const peekStarted = Date.now();
  const bytes = peekBoardBytes(key);
  const peekMs = Date.now() - peekStarted;
  if (!bytes) return null;
  refreshHostedSnapshot(date, key, bytes.fetchedAt);
  const acceptsGzip = (request.headers.get("accept-encoding") || "").includes("gzip");
  const totalMs = Date.now() - started;
  console.info(`[matches] snapshot peek=${peekMs}ms total=${totalMs}ms gzip=${acceptsGzip ? 1 : 0} bytes=${bytes.json.length} date=${bytes.date || date} age=${stampAgeMs(bytes.generatedAt || bytes.fetchedAt)}ms fetchedAge=${stampAgeMs(bytes.fetchedAt)}ms generated=${bytes.generatedAt}`);
  return new Response(bytes.json, {
    status: 200,
    headers: {
      ...LIVE_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Server-Timing": `peek;dur=${peekMs}, total;dur=${totalMs}`,
      Vary: "Accept-Encoding",
    },
  });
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
    const ticked = applyLiveTicks(matches, snapshot.ticks);
    const closed = snapshot.stale ? ticked : closeDroppedLiveMatches(ticked, snapshot.ticks);
    return closed.map(settleLiveMatch);
  } catch {
    return matches.map(settleLiveMatch);
  }
}

function headerKey(request: Request, name: string, max = 120): string {
  const key = request.headers.get(name)?.trim() || "";
  return key.length > 0 && key.length <= max ? key : "";
}

export async function GET(request: Request) {
  ensureFootballWarmup();
  const personal = ["x-api-football-key", "x-api-sports-key", "x-pandascore-key", "x-betsapi-token"].some((name) => request.headers.get(name));
  if (personal) return loadMatches(request);
  const url = new URL(request.url);
  const key = [...url.searchParams.entries()].sort().map(([k, v]) => `${k}=${v}`).join("&");
  const sport = url.searchParams.get("sport") || "football";
  const date = url.searchParams.get("date") || formatSingaporeDate();
  const todayBoard = sport === "football" && date === formatSingaporeDate();
  // Deploy reconciliation (v2.7.3): serve the prebuilt board snapshot directly, before the
  // deploy-only response cache + live overlay, which re-parse and re-encode the whole JSON.
  // Falls through to the response cache when no snapshot exists yet (cold start).
  const providerParam = url.searchParams.get("provider") || "auto";
  const tabParam = url.searchParams.get("tab") || "";
  if (sport === "football" && providerParam === "auto" && (!tabParam || tabParam === "all") && isValidYmd(date)) {
    const snapshot = snapshotResponse(request, boardCacheKey({
      sport: "football",
      date,
      tab: "",
      provider: "auto",
      tokenHint: "hosted:hosted",
    }), Date.now(), date);
    if (snapshot) return snapshot;
    if (date === formatSingaporeDate()) {
      // Cold start: wait briefly for the warm-up's first snapshot (same as Origin's loadMatches path).
      await waitForFootballSnapshot(2_500);
      const warmed = snapshotResponse(request, boardCacheKey({
        sport: "football",
        date,
        tab: "",
        provider: "auto",
        tokenHint: "hosted:hosted",
      }), Date.now(), date);
      if (warmed) return warmed;
    }
  }
  const cached = await withBoardCache(key, () => loadMatches(request), { todayBoard });
  // A cached body may predate the latest live-fast snapshot: re-apply the live overlay on the way out
  // so every live tick shows up in today's /api/matches with state "in".
  if (!todayBoard || cached.status !== 200) return cached;
  return overlayCachedBoard(cached, hostedBetsTokenForOverlay(request));
}

function hostedBetsTokenForOverlay(request: Request): string {
  return headerKey(request, "x-betsapi-token") || process.env.BETSAPI_TOKEN?.trim() || "";
}

async function overlayCachedBoard(response: Response, betsToken: string): Promise<Response> {
  try {
    const payload = (await response.clone().json()) as ScoreboardPayload;
    if (!payload || payload.ok === false || !Array.isArray(payload.matches)) return response;
    const today = formatSingaporeDate();
    const liveBoard = await overlayTodayLive(payload, betsToken, today);
    const headers = new Headers(response.headers);
    headers.delete("content-length");
    // Final gate: a cached body whose fetchedAt is > 60 s old must leave marked stale: true.
    return Response.json(withoutStaleLive(liveBoard), { status: 200, headers });
  } catch {
    return response;
  }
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
  const requestStarted = Date.now();
  const personalFootball = headerKey(request, "x-api-football-key", 80);
  const personalSports = headerKey(request, "x-api-sports-key");
  const personalPanda = headerKey(request, "x-pandascore-key");
  const personalBets = headerKey(request, "x-betsapi-token");
  const fullBoard = !tab || tab === "all";
  const keysStarted = Date.now();
  const [hostedFootball, hostedSports, hostedPanda, hostedBets] = await Promise.all([
    hostedPaidKey(request, serverApiFootballKey()),
    hostedPaidKey(request, process.env.API_SPORTS_KEY?.trim() || serverApiFootballKey()),
    hostedPaidKey(request, process.env.PANDASCORE_API_KEY),
    hostedPaidKey(request, process.env.BETSAPI_TOKEN),
  ]);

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
      const loaded = (await loadApiFootball(dateParam, key, wantsPersonal ? "user" : "server")).map((match) => localizeMatchNames({ ...match, sport: "football" as const }));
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
      const matches = await overlayLiveClocks(await finishFootball(await attachMarkets(board.matches.map((match) => localizeMatchNames({ ...match, sport: "football" })), {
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
    const cacheKey = boardCacheKey({
      sport: "football",
      date: dateParam,
      tab,
      provider,
      tokenHint,
    });
    const payload = await loadBoardSwr(cacheKey, () => loadAutoFootballBoard({
      date: dateParam,
      tab,
      betsToken,
      footballKey: personalFootball || hostedFootball,
      fetchedAt,
    }), () => loadFastFootballBoard(dateParam));
    const boardMs = Date.now() - requestStarted;
    if (!personalFootball && !personalBets && fullBoard) {
      const snapshot = snapshotResponse(request, cacheKey, requestStarted, dateParam);
      if (snapshot) return snapshot;
    }
    const overlayStarted = Date.now();
    const marked = withoutStaleLive(payload);
    const liveBoard = dateParam === today ? await overlayTodayLive(marked, betsToken, dateParam) : marked;
    const overlayMs = Date.now() - overlayStarted;
    const encodeStarted = Date.now();
    const response = liveJson(withoutStaleLive(liveBoard));
    console.info(`[matches] miss keys=${keysStarted - requestStarted}ms board=${boardMs}ms overlay=${overlayMs}ms encode=${Date.now() - encodeStarted}ms total=${Date.now() - requestStarted}ms`);
    return response;
  } catch (error) {
    if (sportParam === "football" && provider !== "espn" && hostedFootball) {
      try {
        const today = formatSingaporeDate();
        const board = await loadScoreboard(dateParam, dateParam === today);
        const matches = guardFootballBoard(await overlayLiveClocks(await finishFootball(board.matches.map((match) => localizeMatchNames({ ...match, sport: "football" })), tab), hostedBets), dateParam);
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
