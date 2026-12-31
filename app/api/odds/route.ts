import { loadMatchDetail } from "@/lib/espn";
import { loadLiveScoreDetail } from "@/lib/livescore";
import { chooseOddsTrend, hasOddsTrendHistory } from "@/lib/crown-odds-trend";
import { loadBookOddsHistory, loadBookmakerBooks, loadSelectedBook, resolveBetsEventId } from "@/lib/market";
import { normalizeMarketBook } from "@/lib/quote-price";
import { stampLiveMarket } from "@/lib/live-odds";
import { peekBetsFootballMatch } from "@/lib/bets-football";
import { peekMatchSnapshot } from "@/lib/match-snapshot";
import { impliedConfidence } from "@/lib/odds";
import { confirmOddsMatchId, hostedPaidKey, validOddsMatchId } from "@/lib/paid-access";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { isValidYmd } from "@/lib/time";
import type { MarketBook, Match, OddsBookId } from "@/lib/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const BOOKS = new Set<OddsBookId>(["crown-bet365", "bet365", "sbobet", "188bet", "macauslot"]);
const LIVE_HEADERS = { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" };

async function matchForOdds(id: string): Promise<Match | null> {
  if (/^bf-\d{1,12}$/.test(id)) {
    return {
      id,
      betsEventId: id.slice(3),
      leagueId: "",
      leagueSlug: "",
      leagueName: "",
      leagueNameZh: "",
      leagueColor: "",
      kickoff: "",
      kickoffTime: "",
      singaporeDate: "",
      state: "pre",
      statusText: "",
      minute: "",
      clockSeconds: null,
      period: 1,
      home: { id: "", name: "", nameZh: "", shortName: "", abbr: "", logo: "", score: null, corners: null, yellow: 0, red: 0 },
      away: { id: "", name: "", nameZh: "", shortName: "", abbr: "", logo: "", score: null, corners: null, yellow: 0, red: 0 },
      htHome: null,
      htAway: null,
      venue: "",
      events: [],
      stats: null,
      referenceLine: null,
      sport: "football",
    };
  }
  const snap = peekMatchSnapshot(id);
  if (snap) return snap;
  try {
    if (/^ls-\d{1,12}$/.test(id)) return await loadLiveScoreDetail(id);
    if (/^\d{5,12}$/.test(id)) return await loadMatchDetail(id);
  } catch {
    return peekMatchSnapshot(id);
  }
  return null;
}

export async function GET(request: Request) {
  if (!rateLimit(`odds:${clientKey(request)}`, 180)) {
    return Response.json({ ok: false, error: "请求过于频繁，请稍后再试" }, { status: 429, headers: LIVE_HEADERS });
  }
  const url = new URL(request.url);
  const id = url.searchParams.get("id") || "";
  if (/^demo-[a-z0-9-]{1,32}$/i.test(id)) {
    return Response.json({ ok: true, book: null, books: [], reason: "演练场次没有盘口" }, { headers: LIVE_HEADERS });
  }
  if (!validOddsMatchId(id)) {
    return Response.json({ ok: false, error: "比赛编号无效", book: null, books: [] }, { status: 400, headers: LIVE_HEADERS });
  }
  const dateParam = url.searchParams.get("date") || "";
  if (dateParam && !isValidYmd(dateParam)) {
    return Response.json({ ok: false, error: "日期格式无效", book: null, books: [] }, { status: 400, headers: LIVE_HEADERS });
  }
  const bookParam = (url.searchParams.get("book") || "crown-bet365") as OddsBookId;
  const book = BOOKS.has(bookParam) ? bookParam : "crown-bet365";
  const personal = request.headers.get("x-betsapi-token")?.trim() || "";
  const hosted = await hostedPaidKey(request, process.env.BETSAPI_TOKEN);
  const token = personal && personal.length <= 120 ? personal : hosted;
  if (!token) {
    return Response.json({ ok: true, book: null, books: [], reason: "未配置 BetsAPI，仅显示已有公开盘口" }, { headers: LIVE_HEADERS });
  }
  if (!(await confirmOddsMatchId(id, dateParam, token))) {
    return Response.json({ ok: true, book: null, books: [], reason: "这场比赛还没有对应的盘口" }, { headers: LIVE_HEADERS });
  }
  try {
    const match = await matchForOdds(id);
    const peeked = peekBetsFootballMatch(id, token);
    const live = (match?.state === "in") || peeked?.state === "in";
    const oddsMatch = { state: live ? "in" as const : (peeked?.state || match?.state || "pre"), kickoff: peeked?.kickoff || match?.kickoff || "" };
    const presentBook = (item: MarketBook | null | undefined) => item ? stampLiveMarket(normalizeMarketBook(item, !live), oddsMatch) : item;
    const eventId = match ? await resolveBetsEventId(match, token, "football") : "";
    if (!/^\d{1,12}$/.test(eventId)) {
      return Response.json({ ok: true, book: null, books: [], reason: "这场比赛还没有对应的 BetsAPI 盘口编号" }, { headers: LIVE_HEADERS });
    }
    const books = await loadBookmakerBooks(eventId, token, "football", live);
    const market = books.find((item) => item.source === book || (book === "crown-bet365" && (item.source === "crown" || item.source === "bet365")))
      || await loadSelectedBook(eventId, token, "football", book, live);
    if (url.searchParams.get("history") === "1") {
      const sourceParam = (url.searchParams.get("source") || market?.source || "bet365").trim().toLowerCase();
      const allowed = ["crown", "singbet", "bet365", "sbobet", "188bet", "macauslot"];
      const marketSource = (market?.source || "").trim().toLowerCase();
      const source = allowed.includes(sourceParam)
        ? (sourceParam === "singbet" ? "crown" : sourceParam)
        : allowed.includes(marketSource)
          ? (marketSource === "singbet" ? "crown" : marketSource)
          : "bet365";
      const historyBook = books.find((item) => item.source === source) || market;
      const finished = match?.state === "post" || peekBetsFootballMatch(id, token)?.state === "post";
      if (url.searchParams.get("trend") === "1") {
        const crownBook = books.find((item) => item.source === "crown") || null;
        const crownHistory = await loadBookOddsHistory(eventId, token, "crown", match?.kickoff || "", "football", crownBook, finished);
        const bet365History = hasOddsTrendHistory(crownHistory)
          ? []
          : await loadBookOddsHistory(eventId, token, "bet365", match?.kickoff || "", "football", books.find((item) => item.source === "bet365") || market, finished);
        const chosen = chooseOddsTrend(crownHistory, bet365History);
        return Response.json({
          ok: true,
          book: presentBook(market) ?? null,
          books: books.map((item) => presentBook(item)).filter((item): item is MarketBook => Boolean(item)),
          requested: book,
          history: chosen.history,
          opening: chosen.history[0] || null,
          closing: chosen.history.length ? chosen.history[chosen.history.length - 1] : null,
          historyNote: "",
          source: chosen.source,
        }, { headers: LIVE_HEADERS });
      }
      const strictCrown = url.searchParams.get("strict") === "1";
      let history = await loadBookOddsHistory(eventId, token, source, match?.kickoff || "", "football", historyBook, finished);
      let historyNote = history.length ? "" : (strictCrown ? "暂无变化" : "暂无变盘记录");
      let historySource = source;
      if (!history.length && source === "crown" && !strictCrown) {
        const fallback = await loadBookOddsHistory(eventId, token, "bet365", match?.kickoff || "", "football", books.find((item) => item.source === "bet365") || historyBook, finished);
        if (fallback.length) {
          history = fallback;
          historySource = "bet365";
          historyNote = "皇冠暂无独立变盘，以下为 Bet365 变盘记录";
        }
      }
      const payout = impliedConfidence(historyBook?.mlLive?.homeEu, historyBook?.mlLive?.drawEu, historyBook?.mlLive?.awayEu);
      return Response.json({
        ok: true,
        book: presentBook(market) ?? null,
        books: books.map((item) => presentBook(item)).filter((item): item is MarketBook => Boolean(item)),
        requested: book,
        history,
        opening: history[0] || null,
        closing: history.length ? history[history.length - 1] : null,
        historyNote,
        payoutPct: payout?.payoutPct ?? null,
        source: historySource,
      }, { headers: LIVE_HEADERS });
    }
    return Response.json({
      ok: true,
      book: presentBook(market) ?? null,
      books: books.map((item) => presentBook(item)).filter((item): item is MarketBook => Boolean(item)),
      requested: book,
    }, { headers: LIVE_HEADERS });
  } catch {
    return Response.json({ ok: false, error: "盘口暂时无法读取" }, { status: 502, headers: LIVE_HEADERS });
  }
}
