import { betsBudgetAllows, betsBudgetSnapshot, betsCoolingDown, fetchBetsApi } from "./bets-client";
import { markLoop } from "./loop-health";
import { cacheGet, cacheGetStale, cacheSet } from "./cache";
import { mapLimit } from "./limit";
import { espnLeagueId, espnLeagueIsWomen, fixtureSidesMatch, gendersAgree, kickoffWithinMinutes, matchGenderLabels, squadMarksAgree, teamNamesMatch } from "./fixture-match";
import { isHotMatch } from "./heat";
import { leagueById } from "./leagues";
import { patchBoardMarkets } from "./board-swr";
import { americanToEu, formatAhLabel, formatLineNumber, parseAmerican } from "./odds";
import { readStoredBook, readStoredHistory, rememberStoredBook, rememberStoredHistory } from "./market-store";
import { normalizeMarketBook } from "./quote-price";
import { sourceStampMs, stampLiveMarket } from "./live-odds";
import type { MarketBook, Match, MoneyQuote, OddsBookId, OddsHistoryPoint, ReferenceLine, SideQuote, SportId } from "./types";

type Json = Record<string, unknown>;

const UA = "Mozilla/5.0 (compatible; LvyinDingpan/1.0)";
const ODDS_TTL_MS = 4_000;
const ESPN_ODDS_TTL_MS = 60_000;
const BETS_ODDS_TTL_MS = 60_000;
const LIVE_LIST_ODDS_TTL_MS = 60_000;
const PRE_LIST_ODDS_TTL_MS = 8 * 60_000;
const PRE_LIST_ODDS_MISS_TTL_MS = 75_000;
const CORNER_PRE_TTL_MS = 30 * 60_000;
const CORNER_LIVE_TTL_MS = 20 * 60_000;
const CORNER_ROUND_MIN = 20;
const CORNER_ROUND_IDLE = 28;
const CORNER_MISS_TTL_MS = 8 * 60_000;
const CORNER_ATTEMPT_CAP = 32;
const LIVE_LIST_ODDS_BUDGET_MS = 3200;
const LIVE_LIST_ODDS_CONCURRENCY = 3;
const LIVE_LIST_ODDS_CAP = 18;
const BETS_PRE_ODDS_TTL_MS = 5 * 60_000;

function asRecord(value: unknown): Json {
  return value && typeof value === "object" ? (value as Json) : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function str(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value === 0 ? 0 : value;
  if (typeof value === "string" && value.trim() !== "") {
    const cleaned = value.trim().replace(/^[\[\(]?\s*[ouOU]\s*[\]\)]?\s*/, "").replace(/^(over|under)\s+/i, "").replace(/^\+/, "").trim();
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed)) return null;
    return parsed === 0 ? 0 : parsed;
  }
  return null;
}

function euFromAmerican(value: unknown): number | null {
  const american = parseAmerican(value);
  return american == null ? null : americanToEu(american);
}

function euFromDecimal(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(String(value ?? "").trim());
  if (!Number.isFinite(parsed) || parsed <= 1) return null;
  return Math.round(parsed * 1000) / 1000;
}

function quote(line: number | null, leftEu: number | null, rightEu: number | null): SideQuote | null {
  if (line == null && leftEu == null && rightEu == null) return null;
  return { line, leftEu, rightEu };
}

function money(homeEu: number | null, drawEu: number | null, awayEu: number | null): MoneyQuote | null {
  if (homeEu == null && drawEu == null && awayEu == null) return null;
  return { homeEu, drawEu, awayEu };
}

function sideClose(node: unknown, which: "open" | "close" | "current"): Json {
  return asRecord(asRecord(node)[which]);
}

function pairedTotalLine(over: number | null, under: number | null): number | null {
  if (over != null && under != null && Math.abs(over - under) > 0.01) return null;
  return over ?? under;
}

export function referenceFromMarket(book: MarketBook | null | undefined): ReferenceLine | null {
  if (!book) return null;
  const priced = normalizeMarketBook(book);
  const ah = priced.ahLive || priced.ahOpen;
  const ou = priced.ouLive || priced.ouOpen;
  if (!ah?.line && ah?.line !== 0 && ou?.line == null) return null;
  const homeLine = ah?.line ?? null;
  return {
    source: book.provider || book.sourceLabel,
    handicap: homeLine,
    handicapLabel: homeLine == null ? "" : homeLine < 0 ? formatAhLabel(Math.abs(homeLine), "home") : homeLine > 0 ? formatAhLabel(homeLine, "away") : "平手",
    overUnder: ou?.line ?? null,
    overUnderLabel: ou?.line == null ? "" : formatLineNumber(ou.line),
    homeOddsEu: ah?.leftEu ?? null,
    awayOddsEu: ah?.rightEu ?? null,
    overOddsEu: ou?.leftEu ?? null,
    underOddsEu: ou?.rightEu ?? null,
  };
}

export function applyMarket(match: Match, book: MarketBook | null | undefined): Match {
  if (!book) return match;
  const priced = stampLiveMarket(normalizeMarketBook(book, match.state !== "in"), match);
  return { ...match, market: priced, referenceLine: referenceFromMarket(priced), hasLiveOdds: true };
}

export function espnOddsBooks(oddsRaw: unknown): Json[] {
  const list = Array.isArray(oddsRaw) ? oddsRaw : oddsRaw != null ? [oddsRaw] : [];
  return list.filter(Boolean).map(asRecord).filter((row) => Object.keys(row).length > 0);
}

export function firstEspnOdds(oddsRaw: unknown): Json | null {
  if (Array.isArray(oddsRaw)) {
    const hit = oddsRaw.find(Boolean);
    return hit && typeof hit === "object" ? asRecord(hit) : null;
  }
  if (oddsRaw && typeof oddsRaw === "object") return asRecord(oddsRaw);
  return null;
}

export function parseEspnMarket(oddsRaw: unknown): MarketBook | null {
  const first = firstEspnOdds(oddsRaw) || espnOddsBooks(oddsRaw)[0];
  if (!first) return null;
  const spread = asRecord(first.pointSpread);
  const total = asRecord(first.total);
  const moneyline = asRecord(first.moneyline);
  const homeSpreadOpen = sideClose(spread.home, "open");
  const homeSpreadClose = sideClose(spread.home, "close");
  const awaySpreadOpen = sideClose(spread.away, "open");
  const awaySpreadClose = sideClose(spread.away, "close");
  const overOpen = sideClose(total.over, "open");
  const overClose = sideClose(total.over, "close");
  const overCurrent = sideClose(total.over, "current");
  const underOpen = sideClose(total.under, "open");
  const underClose = sideClose(total.under, "close");
  const underCurrent = sideClose(total.under, "current");
  const homeMlOpen = sideClose(moneyline.home, "open");
  const homeMlClose = sideClose(moneyline.home, "close");
  const awayMlOpen = sideClose(moneyline.away, "open");
  const awayMlClose = sideClose(moneyline.away, "close");
  const drawMl = asRecord(first.drawOdds);
  const drawNode = asRecord(moneyline.draw);
  const homeOdds = asRecord(first.homeTeamOdds);
  const awayOdds = asRecord(first.awayTeamOdds);

  const ahOpen = quote(
    num(homeSpreadOpen.line) ?? num(first.spread),
    euFromAmerican(homeSpreadOpen.odds ?? homeOdds.spreadOdds),
    euFromAmerican(awaySpreadOpen.odds ?? awayOdds.spreadOdds),
  );
  const ahLive = quote(
    num(homeSpreadClose.line) ?? num(first.spread) ?? ahOpen?.line ?? null,
    euFromAmerican(homeSpreadClose.odds ?? homeOdds.spreadOdds) ?? ahOpen?.leftEu ?? null,
    euFromAmerican(awaySpreadClose.odds ?? awayOdds.spreadOdds) ?? ahOpen?.rightEu ?? null,
  );
  const ouOpen = quote(
    pairedTotalLine(num(overOpen.line), num(underOpen.line)),
    euFromAmerican(overOpen.odds ?? first.overOdds),
    euFromAmerican(underOpen.odds ?? first.underOdds),
  );
  const currentLine = pairedTotalLine(num(overCurrent.line), num(underCurrent.line));
  const closeLine = pairedTotalLine(num(overClose.line), num(underClose.line));
  const bookLine = num(first.overUnder);
  let liveLine = currentLine ?? closeLine ?? bookLine ?? ouOpen?.line ?? null;
  if (bookLine != null && liveLine != null && Math.abs(liveLine - bookLine) >= 1) liveLine = bookLine;
  if (ouOpen?.line != null && liveLine != null && Math.abs(liveLine - ouOpen.line) >= 1) {
    const mainLine = bookLine ?? currentLine;
    if (mainLine != null && Math.abs(mainLine - ouOpen.line) < 1) liveLine = mainLine;
    else if (closeLine != null && currentLine != null && Math.abs(closeLine - currentLine) >= 1) liveLine = currentLine ?? bookLine ?? liveLine;
  }
  const liveOddsFromCurrent = currentLine != null && liveLine === currentLine;
  const ouLive = quote(
    liveLine,
    euFromAmerican((liveOddsFromCurrent ? overCurrent.odds : overClose.odds) ?? first.overOdds) ?? ouOpen?.leftEu ?? null,
    euFromAmerican((liveOddsFromCurrent ? underCurrent.odds : underClose.odds) ?? first.underOdds) ?? ouOpen?.rightEu ?? null,
  );
  const drawFallback = euFromAmerican(drawMl.moneyLine ?? drawNode.moneyLine);
  const drawOpenEu = euFromAmerican(sideClose(drawNode, "open").odds) ?? drawFallback;
  const drawLiveEu = euFromAmerican(sideClose(drawNode, "close").odds) ?? drawOpenEu;
  const mlOpen = money(
    euFromAmerican(homeMlOpen.odds ?? homeOdds.moneyLine),
    drawOpenEu,
    euFromAmerican(awayMlOpen.odds ?? awayOdds.moneyLine),
  );
  const mlLive = money(
    euFromAmerican(homeMlClose.odds ?? homeOdds.moneyLine) ?? mlOpen?.homeEu ?? null,
    drawLiveEu ?? mlOpen?.drawEu ?? null,
    euFromAmerican(awayMlClose.odds ?? awayOdds.moneyLine) ?? mlOpen?.awayEu ?? null,
  );

  if (!ahOpen && !ahLive && !ouOpen && !ouLive && !mlOpen && !mlLive) return null;
  const provider = str(asRecord(first.provider).name) || "ESPN";
  return normalizeMarketBook({
    source: "espn",
    sourceLabel: "公开盘口参考",
    provider,
    ahOpen: ahOpen?.line == null && ahOpen?.leftEu == null ? null : ahOpen,
    ahLive: ahLive?.line == null && ahLive?.leftEu == null ? null : ahLive,
    ouOpen: ouOpen?.line == null && ouOpen?.leftEu == null ? null : ouOpen,
    ouLive: ouLive?.line == null && ouLive?.leftEu == null ? null : ouLive,
    mlOpen,
    mlLive,
    cornerOpen: null,
    cornerLive: null,
  });
}

function normName(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(fc|cf|afc|sc|club|the)\b/g, " ")
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
    .trim();
}

function namesClose(a: string, b: string): boolean {
  if (!squadMarksAgree(a, b)) return false;
  if (teamNamesMatch(a, b)) return true;
  if (!gendersAgree([a], [b])) return false;
  const left = normName(a);
  const right = normName(b);
  if (!left || !right || left.length < 2 || right.length < 2) return false;
  return left === right;
}

function espnGenderLabels(event: Json, home: string, away: string): string[] {
  const uid = str(event.uid);
  const league = leagueById(espnLeagueId(uid));
  const labels = [home, away, league?.name || "", league?.nameZh || "", league?.slug || ""];
  if (espnLeagueIsWomen(uid, labels.join(" "))) labels.push("Women");
  return labels;
}

function kickoffClose(a: string, b: string): boolean {
  return kickoffWithinMinutes(a, b, 30);
}

async function fetchJson(url: string, headers: Record<string, string> = {}): Promise<Json> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3500);
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json", ...headers }, signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) throw new Error(`upstream ${res.status}`);
    return (await res.json()) as Json;
  } finally {
    clearTimeout(timer);
  }
}

function oddsHistory(rows: unknown): Json[] {
  return asArray(rows).map(asRecord).filter((row) => Object.keys(row).length);
}

function rowAddTime(row: Json): number {
  const stamp = num(row.add_time);
  return stamp && stamp > 0 ? stamp : 0;
}

function rowSuspended(row: Json | null): boolean {
  if (!row) return false;
  return [row.home_od, row.draw_od, row.away_od, row.over_od, row.under_od].some((value) => {
    const text = str(value).trim();
    return text === "-" || text === "—" || /^suspend/i.test(text);
  });
}

function marketStamp(row: Json | null, fallback: unknown): number | null {
  return sourceStampMs(row?.add_time) ?? sourceStampMs(fallback);
}

function rowLooksLive(row: Json): boolean {
  const timeStr = str(row.time_str).trim();
  const ss = str(row.ss).trim();
  if (/^\d/.test(timeStr)) return true;
  return Boolean(ss && ss !== "-" && ss !== "0-0");
}

function sortedOddsRows(rows: unknown): Json[] {
  const list = oddsHistory(rows);
  if (list.length < 2) return list;
  const stamped = list.filter((row) => rowAddTime(row) > 0);
  if (stamped.length >= 2) return [...list].sort((a, b) => rowAddTime(a) - rowAddTime(b) || 0);
  const first = rowAddTime(list[0]);
  const last = rowAddTime(list[list.length - 1]);
  if (first && last && first > last) return [...list].reverse();
  if (rowLooksLive(list[0]) && !rowLooksLive(list[list.length - 1])) return [...list].reverse();
  return list;
}

function openOddsRow(rows: unknown): Json | null {
  const sorted = sortedOddsRows(rows);
  if (!sorted.length) return null;
  const prematch = sorted.filter((row) => !rowLooksLive(row));
  return prematch[0] || sorted[0];
}

function liveOddsRow(rows: unknown): Json | null {
  const sorted = sortedOddsRows(rows);
  return sorted.length ? sorted[sorted.length - 1] : null;
}

function mlAhContradict(ah: SideQuote | null | undefined, ml: MoneyQuote | null | undefined): boolean {
  if (!ah || ah.line == null || !ml) return false;
  if (Math.abs(ah.line) > 0.5) return false;
  return (ml.homeEu != null && ml.homeEu <= 1.35) || (ml.awayEu != null && ml.awayEu <= 1.35);
}

function sanitizeOpenBook(book: MarketBook): MarketBook {
  if (!mlAhContradict(book.ahOpen, book.mlOpen)) return book;
  console.warn("[odds] drop contradictory mlOpen", {
    source: book.source,
    ahOpen: book.ahOpen,
    mlOpen: book.mlOpen,
  });
  return { ...book, mlOpen: null };
}

function parseHandicap(value: unknown): number | null {
  const raw = str(value).trim().replace(/[−–]/g, "-").replace(/,/g, "/").replace(/^\+/, "");
  if (!raw) return null;
  const split = raw.match(/^([+-]?\d+(?:\.\d+)?)\s*\/\s*([+-]?\d+(?:\.\d+)?)$/);
  if (split) {
    const left = Number(split[1]);
    const right = Number(split[2]);
    if (!Number.isFinite(left) || !Number.isFinite(right)) return null;
    const mid = Math.round(((left + right) / 2) * 1000) / 1000;
    return mid === 0 ? 0 : mid;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return null;
  return parsed === 0 ? 0 : parsed;
}

function betsAh(row: Json | null): SideQuote | null {
  if (!row) return null;
  return quote(parseHandicap(row.handicap), euFromDecimal(row.home_od), euFromDecimal(row.away_od));
}

function betsOu(row: Json | null): SideQuote | null {
  if (!row) return null;
  return quote(parseHandicap(row.handicap), euFromDecimal(row.over_od), euFromDecimal(row.under_od));
}

function betsCorner(row: Json | null): { quote: SideQuote; kind: "ah" | "ou" } | null {
  if (!row) return null;
  if (row.over_od != null || row.under_od != null) {
    const next = betsOu(row);
    return next ? { quote: next, kind: "ou" } : null;
  }
  if (row.home_od != null || row.away_od != null) {
    const next = betsAh(row);
    return next ? { quote: next, kind: "ah" } : null;
  }
  return null;
}

function cornerEnds(rows: unknown): { open: SideQuote | null; live: SideQuote | null; kind?: "ah" | "ou" } {
  const list = asArray(rows).map(asRecord).filter((row) => Object.keys(row).length);
  if (!list.length) return { open: null, live: null };
  const sorted = [...list].sort((a, b) => Number(a.add_time || 0) - Number(b.add_time || 0));
  const open = betsCorner(sorted[0]);
  const live = betsCorner(sorted[sorted.length - 1]) || open;
  return {
    open: open?.quote ?? null,
    live: live?.quote ?? null,
    kind: live?.kind || open?.kind,
  };
}

function betsMl(row: Json | null): MoneyQuote | null {
  if (!row) return null;
  return money(euFromDecimal(row.home_od), euFromDecimal(row.draw_od), euFromDecimal(row.away_od));
}

const BOOK_LABEL: Record<string, { source: MarketBook["source"]; label: string }> = {
  crown: { source: "crown", label: "皇冠" },
  bet365: { source: "bet365", label: "Bet365" },
  sbobet: { source: "sbobet", label: "沙巴 SBOBET" },
  "188bet": { source: "188bet", label: "188金宝博" },
  macauslot: { source: "macauslot", label: "澳彩 Macauslot" },
};

function canonicalBookSource(name: string): string {
  const raw = name.trim();
  const compact = raw.toLowerCase().replace(/[\s_-]+/g, "");
  if (compact.includes("singbet") || compact.includes("crown") || raw.includes("皇冠")) return "crown";
  if (compact.includes("bet365")) return "bet365";
  if (compact.includes("sbobet") || compact.includes("sbo")) return "sbobet";
  if (compact.includes("188")) return "188bet";
  if (compact.includes("macau")) return "macauslot";
  return raw.toLowerCase();
}

export function bookFromBets(payload: Json, source: string, sport: SportId): MarketBook | null {
  const odds = asRecord(payload.odds || payload);
  const prefix = sport === "basketball" ? "18" : "1";
  const ahRows = odds[`${prefix}_2`];
  const ouRows = odds[`${prefix}_3`];
  const mlRows = odds[`${prefix}_1`];
  const cornerRows = odds[`${prefix}_4`];
  const corner = cornerEnds(cornerRows);
  const ahLiveRow = liveOddsRow(ahRows);
  const ouLiveRow = liveOddsRow(ouRows);
  const mlLiveRow = liveOddsRow(mlRows);
  const cornerLiveRow = liveOddsRow(cornerRows);
  const ahLive = betsAh(ahLiveRow);
  const ouLive = betsOu(ouLiveRow);
  const mlLive = betsMl(mlLiveRow);
  const ahOpen = betsAh(openOddsRow(ahRows));
  const ouOpen = betsOu(openOddsRow(ouRows));
  const mlOpen = betsMl(openOddsRow(mlRows));
  if (!ahLive && !ouLive && !mlLive && !corner.open && !corner.live) return null;
  const meta = BOOK_LABEL[canonicalBookSource(source)] || { source: "bet365" as const, label: source };
  const stats = asRecord(payload.stats);
  const oddsUpdate = asRecord(stats.odds_update || payload.odds_update);
  return normalizeMarketBook(sanitizeOpenBook({
    source: meta.source,
    sourceLabel: meta.label,
    provider: meta.label,
    ahOpen,
    ahLive,
    ouOpen,
    ouLive,
    mlOpen,
    mlLive,
    cornerOpen: corner.open,
    cornerLive: corner.live,
    cornerKind: corner.kind,
    ahUpdatedAt: marketStamp(ahLiveRow, oddsUpdate[`${prefix}_2`]),
    ouUpdatedAt: marketStamp(ouLiveRow, oddsUpdate[`${prefix}_3`]),
    mlUpdatedAt: marketStamp(mlLiveRow, oddsUpdate[`${prefix}_1`]),
    cornerUpdatedAt: marketStamp(cornerLiveRow, oddsUpdate[`${prefix}_4`]),
    ahFreshness: rowSuspended(ahLiveRow) ? "suspended" : null,
    ouFreshness: rowSuspended(ouLiveRow) ? "suspended" : null,
    mlFreshness: rowSuspended(mlLiveRow) ? "suspended" : null,
    cornerFreshness: rowSuspended(cornerLiveRow) ? "suspended" : null,
  }));
}

function summaryCorner(node: unknown, which: "open" | "live"): { quote: SideQuote; kind: "ah" | "ou" } | null {
  if (Array.isArray(node)) {
    const ends = cornerEnds(node);
    const quote = which === "open" ? ends.open : ends.live;
    return quote ? { quote, kind: ends.kind || "ou" } : null;
  }
  return betsCorner(asRecord(node));
}

function summaryMarketRow(node: unknown, which: "open" | "live"): Json | null {
  if (Array.isArray(node)) return which === "open" ? openOddsRow(node) : liveOddsRow(node);
  const row = asRecord(node);
  return Object.keys(row).length ? row : null;
}

export function bookFromSummary(payload: Json, sourceName: string, sport: SportId): MarketBook | null {
  const results = asRecord(payload.results || payload);
  const block = asRecord(results[sourceName] || results);
  const odds = asRecord(block.odds);
  let start = asRecord(block.odds_start || odds.start || block.start);
  let end = asRecord(block.odds_end || odds.end || odds.kickoff || block.end);
  const prefix = sport === "basketball" ? "18" : "1";
  const startMl = summaryMarketRow(start[`${prefix}_1`], "open");
  const endMl = summaryMarketRow(end[`${prefix}_1`], "live");
  if (startMl && endMl && rowLooksLive(startMl) && !rowLooksLive(endMl)) {
    const swapped = start;
    start = end;
    end = swapped;
  }
  const ahOpen = betsAh(summaryMarketRow(start[`${prefix}_2`], "open"));
  const ahEnd = summaryMarketRow(end[`${prefix}_2`], "live");
  const ahLive = betsAh(ahEnd);
  const ouOpen = betsOu(summaryMarketRow(start[`${prefix}_3`], "open"));
  const ouEnd = summaryMarketRow(end[`${prefix}_3`], "live");
  const ouLive = betsOu(ouEnd);
  const mlOpenRow = summaryMarketRow(start[`${prefix}_1`], "open");
  const mlOpen = mlOpenRow && rowLooksLive(mlOpenRow) ? null : betsMl(mlOpenRow);
  const mlEnd = summaryMarketRow(end[`${prefix}_1`], "live");
  const mlLive = betsMl(mlEnd);
  const cornerOpen = summaryCorner(start[`${prefix}_4`] ?? odds[`${prefix}_4`], "open");
  const cornerEndRow = summaryMarketRow(end[`${prefix}_4`] ?? odds[`${prefix}_4`], "live");
  const cornerLive = summaryCorner(end[`${prefix}_4`] ?? odds[`${prefix}_4`], "live");
  if (!ahLive && !ouLive && !mlLive && !ahOpen && !ouOpen && !mlOpen && !cornerOpen && !cornerLive) return null;
  const meta = BOOK_LABEL[canonicalBookSource(sourceName)] || { source: "bet365" as const, label: sourceName };
  const oddsUpdate = asRecord(block.odds_update);
  return normalizeMarketBook(sanitizeOpenBook({
    source: meta.source,
    sourceLabel: meta.label,
    provider: meta.label,
    ahOpen,
    ahLive,
    ouOpen,
    ouLive,
    mlOpen,
    mlLive,
    cornerOpen: cornerOpen?.quote ?? null,
    cornerLive: cornerLive?.quote ?? null,
    cornerKind: cornerLive?.kind || cornerOpen?.kind,
    ahUpdatedAt: marketStamp(ahEnd, oddsUpdate[`${prefix}_2`]),
    ouUpdatedAt: marketStamp(ouEnd, oddsUpdate[`${prefix}_3`]),
    mlUpdatedAt: marketStamp(mlEnd, oddsUpdate[`${prefix}_1`]),
    cornerUpdatedAt: marketStamp(cornerEndRow, oddsUpdate[`${prefix}_4`]),
    ahFreshness: rowSuspended(ahEnd) ? "suspended" : null,
    ouFreshness: rowSuspended(ouEnd) ? "suspended" : null,
    mlFreshness: rowSuspended(mlEnd) ? "suspended" : null,
    cornerFreshness: rowSuspended(cornerEndRow) ? "suspended" : null,
  }), false);
}

async function lookupCornerQuotes(book: MarketBook, eventId: string, source: string, token: string, sport: SportId): Promise<{ book: MarketBook; status: "hit" | "empty" | "failed" }> {
  if (sport !== "football") return { book: { ...book, cornerOpen: book.cornerOpen ?? null, cornerLive: book.cornerLive ?? null }, status: "empty" };
  if (book.cornerOpen || book.cornerLive) return { book, status: "hit" };
  const aliases = source === "crown" ? ["crown", "singbet"] : [source];
  let sawEmpty = false;
  let failed = false;
  for (const alias of aliases) {
    try {
      const payload = await fetchBetsApi(
        `/v2/event/odds?event_id=${encodeURIComponent(eventId)}&source=${encodeURIComponent(alias)}&odds_market=4`,
        token,
      );
      if (num(payload.success) === 0) {
        failed = true;
        continue;
      }
      const odds = asRecord(asRecord(payload.results).odds || payload.results);
      const corner = cornerEnds(odds["1_4"]);
      if (!corner.open && !corner.live) {
        sawEmpty = true;
        continue;
      }
      return { book: { ...book, cornerOpen: corner.open, cornerLive: corner.live, cornerKind: corner.kind }, status: "hit" };
    } catch {
      failed = true;
    }
  }
  const next = { ...book, cornerOpen: book.cornerOpen ?? null, cornerLive: book.cornerLive ?? null };
  if (sawEmpty) return { book: next, status: "empty" };
  return { book: next, status: failed ? "failed" : "empty" };
}

async function attachCornerQuotes(book: MarketBook, eventId: string, source: string, token: string, sport: SportId): Promise<MarketBook> {
  return (await lookupCornerQuotes(book, eventId, source, token, sport)).book;
}

function sourcesForBook(book: OddsBookId | undefined): string[] {
  if (book === "bet365") return ["bet365", "sbobet"];
  if (book === "sbobet") return ["sbobet", "bet365"];
  if (book === "188bet") return ["188bet", "bet365", "sbobet"];
  if (book === "macauslot") return ["macauslot", "bet365", "sbobet"];
  return ["crown", "bet365", "sbobet"];
}

async function loadBetsBook(eventId: string, token: string, sport: SportId, bookChoice: OddsBookId = "crown-bet365", live = false): Promise<MarketBook | null> {
  const cacheKey = `odds:bets:c5:${sport}:${eventId}:${bookChoice}:${token.slice(-4)}`;
  const cached = cacheGet<{ book: MarketBook | null }>(cacheKey);
  if (cached) return cached.book ? normalizeMarketBook(cached.book, !live) : cached.book;
  const ttl = live ? BETS_ODDS_TTL_MS : BETS_PRE_ODDS_TTL_MS;
  const sources = sourcesForBook(bookChoice);
  const fillLive = !live;
  let summaryResults: Json = {};
  try {
    const summary = await fetchBetsApi(`/v2/event/odds/summary?event_id=${encodeURIComponent(eventId)}`, token);
    summaryResults = asRecord(summary.results);
  } catch {
    summaryResults = {};
  }
  for (const source of sources) {
    const summaryKey = Object.keys(summaryResults).find((key) => canonicalBookSource(key) === source) || source;
    const sourceBlock = asRecord(summaryResults[summaryKey]);
    if (Object.keys(sourceBlock).length) {
      const fromSummary = bookFromSummary({ results: { [source]: sourceBlock } }, source, sport);
      if (fromSummary?.mlOpen) {
        const withCorners = normalizeMarketBook(await attachCornerQuotes(fromSummary, eventId, source, token, sport), fillLive);
        cacheSet(cacheKey, { book: withCorners }, ttl);
        return withCorners;
      }
    }
    const aliases = source === "crown" ? ["crown", "singbet"] : [source];
    for (const alias of aliases) {
      try {
        const payload = await fetchBetsApi(
          `/v2/event/odds?event_id=${encodeURIComponent(eventId)}&source=${encodeURIComponent(alias)}&odds_market=1,2,3,4`,
          token,
        );
        if (num(payload.success) === 0) continue;
        const book = bookFromBets(asRecord(payload.results), source, sport);
        if (book) {
          const priced = normalizeMarketBook(book, fillLive);
          cacheSet(cacheKey, { book: priced }, ttl);
          return priced;
        }
      } catch {
        /* try fallback bookmaker */
      }
    }
  }
  const stale = cacheGetStale<{ book: MarketBook | null }>(cacheKey);
  if (stale?.book) return stale.book;
  cacheSet(cacheKey, { book: null }, ttl);
  return null;
}

async function loadBetsEvents(sport: SportId, date: string, token: string): Promise<Json[]> {
  const cacheKey = `odds:bets:events:${sport}:${date}:${token.slice(-4)}`;
  const cached = cacheGet<Json[]>(cacheKey);
  if (cached) return cached;
  if (sport === "football") {
    const { loadBetsFootballEvents } = await import("./bets-football");
    const events = await loadBetsFootballEvents(date, token);
    const rows = events.map((event) => ({
      id: event.id,
      time: event.kickoff ? Math.floor(Date.parse(event.kickoff) / 1000) : 0,
      home: { name: event.home },
      away: { name: event.away },
    }));
    cacheSet(cacheKey, rows, 60_000);
    return rows;
  }
  const sportId = "18";
  const day = date.replaceAll("-", "");
  const paths = [
    `/v3/events/inplay?sport_id=${sportId}`,
    `/v3/events/upcoming?sport_id=${sportId}&day=${day}`,
    `/v3/events/ended?sport_id=${sportId}&day=${day}`,
  ];
  const rows: Json[] = [];
  for (const path of paths) {
    try {
      const json = await fetchBetsApi(path, token);
      if (num(json.success) === 0) continue;
      for (const raw of asArray(json.results)) rows.push(asRecord(raw));
    } catch {
      /* keep other pages */
    }
  }
  cacheSet(cacheKey, rows, ODDS_TTL_MS);
  return rows;
}

function findBetsEvent(match: Match, events: Json[]): Json | null {
  if (match.betsEventId) {
    const directId = events.find((row) => str(row.id) === match.betsEventId);
    if (directId) {
      const home = str(asRecord(directId.home).name);
      const away = str(asRecord(directId.away).name);
      const kickoffMs = (num(directId.time) || 0) * 1000;
      const kickoff = kickoffMs ? new Date(kickoffMs).toISOString() : "";
      const namesOk = (namesClose(match.home.name, home) || namesClose(match.home.nameZh, home)) && (namesClose(match.away.name, away) || namesClose(match.away.nameZh, away));
      const swappedOk = (namesClose(match.home.name, away) || namesClose(match.home.nameZh, away)) && (namesClose(match.away.name, home) || namesClose(match.away.nameZh, home));
      if ((!kickoff || !match.kickoff || kickoffClose(match.kickoff, kickoff)) && (namesOk || swappedOk || (!home && !away))) return directId;
    } else {
      return { id: match.betsEventId };
    }
  }
  if (match.id.startsWith("bf-")) return { id: match.id.slice(3) };
  for (const row of events) {
    const home = str(asRecord(row.home).name);
    const away = str(asRecord(row.away).name);
    const kickoffMs = (num(row.time) || 0) * 1000;
    const kickoff = kickoffMs ? new Date(kickoffMs).toISOString() : "";
    if (kickoff && match.kickoff && !kickoffClose(match.kickoff, kickoff)) continue;
    if (!gendersAgree(matchGenderLabels(match), [home, away, str(asRecord(row.league).name), str(asRecord(row.league).nameZh)])) continue;
    const direct = (namesClose(match.home.name, home) || namesClose(match.home.nameZh, home)) && (namesClose(match.away.name, away) || namesClose(match.away.nameZh, away));
    const swapped = (namesClose(match.home.name, away) || namesClose(match.home.nameZh, away)) && (namesClose(match.away.name, home) || namesClose(match.away.nameZh, home));
    if (direct || swapped) return row;
  }
  return null;
}

export async function resolveBetsEventId(match: Match, token: string, sport: SportId = "football"): Promise<string> {
  if (match.betsEventId && /^\d{1,12}$/.test(match.betsEventId)) return match.betsEventId;
  if (match.id.startsWith("bf-") && /^\d{1,12}$/.test(match.id.slice(3))) return match.id.slice(3);
  const events = await loadBetsEvents(sport, match.singaporeDate || "", token);
  return str(findBetsEvent(match, events)?.id);
}

const BOOK_PRIORITY = [/crown|皇冠/i, /188\s*bet|188bet/i, /bet\s*365|bet365/i];

function bookmakerRank(name: string): number {
  const index = BOOK_PRIORITY.findIndex((pattern) => pattern.test(name));
  return index === -1 ? 99 : index;
}

function parseApiFootballBook(row: Json): MarketBook | null {
  const books = asArray(row.bookmakers).map(asRecord).sort((a, b) => bookmakerRank(str(a.name)) - bookmakerRank(str(b.name)));
  const chosen = books.find((book) => bookmakerRank(str(book.name)) < 99) || null;
  if (!chosen) return null;
  const bets = asArray(chosen.bets).map(asRecord);
  const findBet = (pattern: RegExp) => bets.find((bet) => pattern.test(str(bet.name)));
  const ahBet = findBet(/asian handicap/i);
  const ouBet = findBet(/goals over\/under|over\/under/i);
  const mlBet = findBet(/match winner|1x2/i);

  const ahValues = asArray(ahBet?.values).map(asRecord);
  const homeAh = ahValues.find((item) => /^home\b/i.test(str(item.value)));
  const awayAh = ahValues.find((item) => /^away\b/i.test(str(item.value)));
  const homeLineMatch = str(homeAh?.value).match(/([+-]?\d+(?:\.\d+)?)/);
  const ahLive = quote(homeLineMatch ? Number(homeLineMatch[1]) : null, euFromDecimal(homeAh?.odd), euFromDecimal(awayAh?.odd));

  const ouValues = asArray(ouBet?.values).map(asRecord);
  const over = ouValues.find((item) => /^over\b/i.test(str(item.value)));
  const under = ouValues.find((item) => /^under\b/i.test(str(item.value)));
  const ouLineMatch = str(over?.value || under?.value).match(/(\d+(?:\.\d+)?)/);
  const ouLive = quote(ouLineMatch ? Number(ouLineMatch[1]) : null, euFromDecimal(over?.odd), euFromDecimal(under?.odd));

  const mlValues = asArray(mlBet?.values).map(asRecord);
  const mlLive = money(
    euFromDecimal(mlValues.find((item) => /^home$/i.test(str(item.value)))?.odd),
    euFromDecimal(mlValues.find((item) => /^draw$/i.test(str(item.value)))?.odd),
    euFromDecimal(mlValues.find((item) => /^away$/i.test(str(item.value)))?.odd),
  );
  if (!ahLive && !ouLive && !mlLive) return null;
  const name = str(chosen.name);
  const crown = /crown|皇冠/i.test(name);
  return {
    source: crown ? "crown" : "api-football",
    sourceLabel: crown ? "皇冠实时源" : "公开盘口参考",
    provider: name,
    ahOpen: null,
    ahLive,
    ouOpen: null,
    ouLive,
    mlOpen: null,
    mlLive,
    cornerOpen: null,
    cornerLive: null,
  };
}

async function loadApiFootballOdds(date: string, apiKey: string, live: boolean): Promise<Json[]> {
  const cacheKey = `odds:af:${live ? "live" : date}:${apiKey.slice(-4)}`;
  const cached = cacheGet<Json[]>(cacheKey);
  if (cached) return cached;
  const path = live ? "https://v3.football.api-sports.io/odds/live" : `https://v3.football.api-sports.io/odds?date=${encodeURIComponent(date)}`;
  try {
    const json = await fetchJson(path, { "x-apisports-key": apiKey });
    const rows = asArray(json.response).map(asRecord);
    cacheSet(cacheKey, rows, ODDS_TTL_MS);
    return rows;
  } catch {
    return [];
  }
}

function findApiFootballOdds(match: Match, rows: Json[]): Json | null {
  const fixtureId = match.id.startsWith("af-") ? match.id.slice(3) : "";
  if (fixtureId) {
    const hit = rows.find((row) => str(asRecord(row.fixture).id) === fixtureId);
    if (hit) return hit;
  }
  return rows.find((row) => {
    const teams = asRecord(row.teams);
    const home = str(asRecord(teams.home).name);
    const away = str(asRecord(teams.away).name);
    if (!gendersAgree(matchGenderLabels(match), [home, away, str(asRecord(row.league).name)])) return false;
    return namesClose(match.home.name, home) && namesClose(match.away.name, away);
  }) || null;
}

async function mapPool<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let index = 0;
  async function run() {
    while (index < items.length) {
      const current = index;
      index += 1;
      out[current] = await worker(items[current]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));
  return out;
}

async function loadEspnOddsEvents(sport: SportId, date: string): Promise<Json[]> {
  const cacheKey = `odds:espn:v4:${sport}:${date}`;
  const cached = cacheGet<Json[]>(cacheKey);
  if (cached) return cached;
  const base = Date.parse(`${date}T12:00:00+08:00`);
  // ESPN rejects dates=YYYYMMDD-YYYYMMDD, so each UTC+8 neighbour is a separate single-day request.
  const offsets = [-1, 0, 1];
  const days = Number.isFinite(base)
    ? offsets.map((offset) => {
        const stamp = new Date(base + offset * 86400000);
        const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(stamp);
        const pick = (type: string) => parts.find((part) => part.type === type)?.value || "";
        return `${pick("year")}${pick("month")}${pick("day")}`;
      })
    : [date.replaceAll("-", "")];
  const footballSlugs = ["eng.1", "eng.2", "eng.3", "eng.4", "sco.1", "bel.1", "por.1", "aus.1", "aus.w.1"];
  const urls = sport === "basketball"
    ? days.flatMap((day) => [
        `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${day}`,
        `https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?dates=${day}&limit=200`,
      ])
    : days.flatMap((day) => [
        `https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?dates=${day}&limit=400`,
        ...footballSlugs.map((slug) => `https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard?dates=${day}&limit=200`),
      ]);
  const events: Json[] = [];
  const seen = new Set<string>();
  // These requests used to run one after another (~1.6 s each, ~20 URLs), which made
  // every uncached /api/matches call take 20 s+. Fetch them in parallel instead.
  const results = await mapLimit(urls, 16, (url) => fetchJson(url));
  for (const result of results) {
    if (result.status !== "fulfilled") continue; // public odds are optional
    for (const raw of asArray(result.value.events)) {
      const event = asRecord(raw);
      const id = str(event.id);
      if (id && seen.has(id)) continue;
      if (id) seen.add(id);
      events.push(event);
    }
  }
  cacheSet(cacheKey, events, ESPN_ODDS_TTL_MS);
  return events;
}

function espnSides(event: Json): { home: string; away: string; odds: unknown } {
  const comp = asRecord(asArray(event.competitions)[0]);
  const competitors = asArray(comp.competitors).map(asRecord);
  const home = competitors.find((row) => str(row.homeAway) === "home") || competitors[0];
  const away = competitors.find((row) => str(row.homeAway) === "away") || competitors[1];
  const homeName = str(asRecord(home?.team).displayName || asRecord(home?.team).name);
  const awayName = str(asRecord(away?.team).displayName || asRecord(away?.team).name);
  return { home: homeName, away: awayName, odds: espnOddsBooks(comp.odds) };
}

export async function enrichMatchMarket(
  match: Match,
  options: { betsToken?: string; apiFootballKey?: string; oddsBook?: OddsBookId },
): Promise<Match> {
  let next = match;
  if (!next.market && (next.sport === "football" || next.sport === "basketball" || !next.sport)) {
    const sport: SportId = next.sport === "basketball" ? "basketball" : "football";
    const events = await loadEspnOddsEvents(sport, next.singaporeDate || "");
    for (const event of events) {
      const sides = espnSides(event);
      const eventKickoff = str(event.date);
      if (next.kickoff && eventKickoff && !kickoffClose(next.kickoff, eventKickoff)) continue;
      const sidesMatch = fixtureSidesMatch(
        [next.home.name, next.home.nameZh, next.home.abbr],
        [next.away.name, next.away.nameZh, next.away.abbr],
        [sides.home],
        [sides.away],
        matchGenderLabels(next),
        espnGenderLabels(event, sides.home, sides.away),
      );
      const direct = sidesMatch === "direct";
      const swapped = sidesMatch === "swapped";
      if (!direct && !swapped) continue;
      const book = parseEspnMarket(sides.odds);
      if (!book) continue;
      if (swapped && !direct) {
        next = applyMarket(next, {
          ...book,
          ahOpen: book.ahOpen ? { ...book.ahOpen, line: book.ahOpen.line == null ? null : -book.ahOpen.line, leftEu: book.ahOpen.rightEu, rightEu: book.ahOpen.leftEu } : null,
          ahLive: book.ahLive ? { ...book.ahLive, line: book.ahLive.line == null ? null : -book.ahLive.line, leftEu: book.ahLive.rightEu, rightEu: book.ahLive.leftEu } : null,
          mlOpen: book.mlOpen ? { homeEu: book.mlOpen.awayEu, drawEu: book.mlOpen.drawEu, awayEu: book.mlOpen.homeEu } : null,
          mlLive: book.mlLive ? { homeEu: book.mlLive.awayEu, drawEu: book.mlLive.drawEu, awayEu: book.mlLive.homeEu } : null,
        });
      } else {
        next = applyMarket(next, book);
      }
      break;
    }
  }
  const [attached] = await attachMarkets([next], {
    sport: next.sport === "basketball" ? "basketball" : "football",
    date: next.singaporeDate,
    betsToken: options.betsToken,
    apiFootballKey: options.apiFootballKey,
    oddsBook: options.oddsBook,
  });
  const enriched = attached || next;
  const eventId = enriched.betsEventId || (enriched.id.startsWith("bf-") ? enriched.id.slice(3) : "");
  if (options.betsToken && enriched.state === "in" && /^\d{1,12}$/.test(eventId) && (!enriched.sport || enriched.sport === "football")) {
    const liveBook = await loadLiveBet365Book(eventId, options.betsToken);
    if (liveBook) return applyMarket({ ...enriched, betsEventId: eventId }, liveBook);
  }
  return eventId ? { ...enriched, betsEventId: enriched.betsEventId || eventId } : enriched;
}

function swapBook(book: MarketBook): MarketBook {
  return {
    ...book,
    ahOpen: book.ahOpen ? { ...book.ahOpen, line: book.ahOpen.line == null ? null : -book.ahOpen.line, leftEu: book.ahOpen.rightEu, rightEu: book.ahOpen.leftEu } : null,
    ahLive: book.ahLive ? { ...book.ahLive, line: book.ahLive.line == null ? null : -book.ahLive.line, leftEu: book.ahLive.rightEu, rightEu: book.ahLive.leftEu } : null,
    mlOpen: book.mlOpen ? { homeEu: book.mlOpen.awayEu, drawEu: book.mlOpen.drawEu, awayEu: book.mlOpen.homeEu } : null,
    mlLive: book.mlLive ? { homeEu: book.mlLive.awayEu, drawEu: book.mlLive.drawEu, awayEu: book.mlLive.homeEu } : null,
    cornerOpen: book.cornerKind === "ah" && book.cornerOpen ? { ...book.cornerOpen, line: book.cornerOpen.line == null ? null : -book.cornerOpen.line, leftEu: book.cornerOpen.rightEu, rightEu: book.cornerOpen.leftEu } : book.cornerOpen ?? null,
    cornerLive: book.cornerKind === "ah" && book.cornerLive ? { ...book.cornerLive, line: book.cornerLive.line == null ? null : -book.cornerLive.line, leftEu: book.cornerLive.rightEu, rightEu: book.cornerLive.leftEu } : book.cornerLive ?? null,
  };
}

export async function attachEspnOdds(matches: Match[], date: string): Promise<Match[]> {
  const dates = [...new Set([date, ...matches.map((match) => match.singaporeDate).filter(Boolean)])];
  const events: Json[] = [];
  const seen = new Set<string>();
  const perDay = await Promise.all(dates.map((day) => loadEspnOddsEvents("football", day).catch(() => [] as Json[])));
  for (const dayEvents of perDay) {
    for (const event of dayEvents) {
      const id = str(event.id);
      if (id && seen.has(id)) continue;
      if (id) seen.add(id);
      events.push(event);
    }
  }
  return matches.map((match) => {
    if (match.market) return match;
    for (const event of events) {
      const sides = espnSides(event);
      const eventKickoff = str(event.date);
      if (match.kickoff && eventKickoff && !kickoffClose(match.kickoff, eventKickoff)) continue;
      const sidesMatch = fixtureSidesMatch(
        [match.home.name, match.home.nameZh, match.home.abbr],
        [match.away.name, match.away.nameZh, match.away.abbr],
        [sides.home],
        [sides.away],
        matchGenderLabels(match),
        espnGenderLabels(event, sides.home, sides.away),
      );
      const direct = sidesMatch === "direct";
      const swapped = sidesMatch === "swapped";
      if (!direct && !swapped) continue;
      const book = parseEspnMarket(sides.odds);
      if (!book) continue;
      return applyMarket(match, swapped && !direct ? swapBook(book) : book);
    }
    return match;
  });
}

export async function attachMarkets(
  matches: Match[],
  options: { sport: SportId; date: string; betsToken?: string; apiFootballKey?: string; oddsBook?: OddsBookId },
): Promise<Match[]> {
  let next = matches.map((match) => (match.market ? applyMarket(match, match.market) : match.referenceLine && !match.market ? match : match));

  if (options.apiFootballKey && options.sport === "football") {
    const [dayRows, liveRows] = await Promise.all([
      loadApiFootballOdds(options.date, options.apiFootballKey, false),
      loadApiFootballOdds(options.date, options.apiFootballKey, true),
    ]);
    const rows = [...liveRows, ...dayRows];
    next = next.map((match) => {
      const hit = findApiFootballOdds(match, rows);
      const book = hit ? parseApiFootballBook(hit) : null;
      return book ? applyMarket(match, book) : match;
    });
  }

  return next;
}

function listOddsCacheKey(eventId: string, token: string, live: boolean): string {
  return `odds:list:bet365:c6:${live ? "live" : "pre"}:${eventId}:${token.slice(-4)}`;
}

function cornerCacheKey(eventId: string, token: string): string {
  return `odds:corner:bet365:${eventId}:${token.slice(-4)}`;
}

function cornerMissKey(eventId: string, token: string): string {
  return `odds:corner-miss:bet365:${eventId}:${token.slice(-4)}`;
}

function cornerRecentlyMissed(eventId: string, token: string): boolean {
  return Boolean(cacheGet<true>(cornerMissKey(eventId, token)));
}

function rememberCornerMiss(eventId: string, token: string): void {
  cacheSet(cornerMissKey(eventId, token), true, CORNER_MISS_TTL_MS);
}

function bookHasPrice(book: MarketBook | null | undefined): boolean {
  return Boolean(book && (book.ahLive || book.ouLive || book.mlLive || book.ahOpen || book.ouOpen || book.mlOpen));
}

function withRememberedCorners(book: MarketBook, eventId: string, token: string): MarketBook {
  if (book.cornerOpen || book.cornerLive) return book;
  const remembered = cacheGet<{ cornerOpen: MarketBook["cornerOpen"]; cornerLive: MarketBook["cornerLive"]; cornerKind?: MarketBook["cornerKind"] }>(cornerCacheKey(eventId, token))
    || cacheGetStale<{ cornerOpen: MarketBook["cornerOpen"]; cornerLive: MarketBook["cornerLive"]; cornerKind?: MarketBook["cornerKind"] }>(cornerCacheKey(eventId, token));
  if (!remembered?.cornerOpen && !remembered?.cornerLive) return book;
  return {
    ...book,
    cornerOpen: remembered.cornerOpen ?? null,
    cornerLive: remembered.cornerLive ?? null,
    cornerKind: remembered.cornerKind || book.cornerKind,
  };
}

function rememberCornerQuote(eventId: string, token: string, live: boolean, book: MarketBook): void {
  if (!book.cornerOpen && !book.cornerLive) return;
  cacheSet(cornerCacheKey(eventId, token), {
    cornerOpen: book.cornerOpen ?? null,
    cornerLive: book.cornerLive ?? null,
    cornerKind: book.cornerKind,
  }, live ? CORNER_LIVE_TTL_MS : CORNER_PRE_TTL_MS);
}

function cachedListBook(eventId: string, token: string, live: boolean): MarketBook | null | undefined {
  const hit = cacheGet<{ book: MarketBook | null }>(listOddsCacheKey(eventId, token, live));
  if (hit) return hit.book;
  if (!live) {
    const legacy = cacheGet<{ book: MarketBook | null }>(`odds:list:bet365:c6:${eventId}:${token.slice(-4)}`);
    if (legacy) return legacy.book;
    const stored = readStoredBook(eventId);
    if (stored) {
      cacheSet(listOddsCacheKey(eventId, token, live), { book: stored }, PRE_LIST_ODDS_TTL_MS);
      return stored;
    }
  }
  return undefined;
}

function storedLiveFallback(eventId: string, token: string): MarketBook | null {
  const stale = cacheGetStale<{ book: MarketBook | null }>(listOddsCacheKey(eventId, token, true))?.book;
  if (stale) return withRememberedCorners(stale, eventId, token);
  const stored = readStoredBook(eventId);
  return stored ? withRememberedCorners(stored, eventId, token) : null;
}

async function loadBet365ListSummary(eventId: string, token: string, live = true): Promise<MarketBook | null> {
  const cacheKey = listOddsCacheKey(eventId, token, live);
  const cached = cachedListBook(eventId, token, live);
  if (cached !== undefined) return cached ? withRememberedCorners(cached, eventId, token) : cached;
  if (betsCoolingDown() || !betsBudgetAllows("odds")) {
    if (live) return storedLiveFallback(eventId, token);
    const stale = cacheGetStale<{ book: MarketBook | null }>(cacheKey)?.book ?? null;
    return stale ? withRememberedCorners(stale, eventId, token) : null;
  }
  try {
    const summary = await fetchBetsApi(`/v2/event/odds/summary?event_id=${encodeURIComponent(eventId)}`, token);
    const results = asRecord(summary.results);
    const sourceKey = Object.keys(results).find((key) => canonicalBookSource(key) === "bet365");
    const book = sourceKey
      ? bookFromSummary({ results: { bet365: results[sourceKey] } }, "bet365", "football")
      : null;
    const usable = Boolean(book && (book.ahLive || book.ouLive || book.mlLive || book.ahOpen || book.ouOpen || book.mlOpen || book.cornerOpen || book.cornerLive));
    const previous = cacheGetStale<{ book: MarketBook | null }>(cacheKey)?.book;
    let merged = usable && book ? withRememberedCorners({
      ...book,
      cornerOpen: book.cornerOpen || previous?.cornerOpen || null,
      cornerLive: book.cornerLive || previous?.cornerLive || null,
      cornerKind: book.cornerKind || previous?.cornerKind,
    }, eventId, token) : null;
    if (merged) rememberCornerQuote(eventId, token, live, merged);
    if (merged) rememberStoredBook(eventId, merged);
    const ttl = merged ? (live ? LIVE_LIST_ODDS_TTL_MS : PRE_LIST_ODDS_TTL_MS) : (live ? LIVE_LIST_ODDS_TTL_MS : PRE_LIST_ODDS_MISS_TTL_MS);
    cacheSet(cacheKey, { book: merged }, ttl);
    return merged;
  } catch {
    if (live) return storedLiveFallback(eventId, token);
    const stale = cacheGetStale<{ book: MarketBook | null }>(cacheKey)?.book ?? null;
    return stale ? withRememberedCorners(stale, eventId, token) : null;
  }
}

export function applyCachedPrematchBooks(matches: Match[], token: string): Match[] {
  if (!token || !matches.length) return matches;
  return matches.map((match) => {
    if (match.sport && match.sport !== "football") return match;
    if (match.state !== "pre" && match.state !== "in" && match.state !== "post") return match;
    const eventId = match.betsEventId || (match.id.startsWith("bf-") ? match.id.slice(3) : "");
    if (!/^\d{1,12}$/.test(eventId)) return match;
    const cached = cachedListBook(eventId, token, match.state === "in");
    const book = cached ? withRememberedCorners(cached, eventId, token) : cached;
    const corners = withRememberedCorners(match.market || book || { cornerOpen: null, cornerLive: null } as MarketBook, eventId, token);
    if (!book && !match.market) return match;
    if (!match.market) return book ? applyMarket(match, book) : match;
    if (match.market.cornerOpen || match.market.cornerLive || (!corners.cornerOpen && !corners.cornerLive && !book?.cornerOpen && !book?.cornerLive)) return match;
    return {
      ...match,
      market: {
        ...match.market,
        cornerOpen: corners.cornerOpen || book?.cornerOpen || match.market.cornerOpen,
        cornerLive: corners.cornerLive || book?.cornerLive || match.market.cornerLive,
        cornerKind: corners.cornerKind || book?.cornerKind || match.market.cornerKind,
      },
    };
  });
}

function liveOddsRank(match: Match): number {
  if (match.id.startsWith("ls-")) return 0;
  if (match.id.startsWith("bf-")) return 1;
  return 2;
}

export async function loadLiveBet365Book(eventId: string, token: string): Promise<MarketBook | null> {
  return loadBet365ListSummary(eventId, token);
}

const MARKET_LOCK_MS = 60_000;
const BACKFILL_BUDGET_MS = 45_000;
const CORNER_BUDGET_MS = 40_000;
const globalMarket = globalThis as typeof globalThis & {
  __k3MarketJobs?: {
    backfillBusy: boolean;
    cornerBusy: boolean;
    backfillAt: number;
    cornerAt: number;
    backfillGen: number;
    cornerGen: number;
  };
};
const marketJobs = globalMarket.__k3MarketJobs ?? {
  backfillBusy: false,
  cornerBusy: false,
  backfillAt: 0,
  cornerAt: 0,
  backfillGen: 0,
  cornerGen: 0,
};
marketJobs.backfillAt ??= 0;
marketJobs.cornerAt ??= 0;
marketJobs.backfillGen ??= 0;
marketJobs.cornerGen ??= 0;
globalMarket.__k3MarketJobs = marketJobs;

function marketLockHeld(kind: "backfill" | "corner", now = Date.now()): boolean {
  const busy = kind === "backfill" ? marketJobs.backfillBusy : marketJobs.cornerBusy;
  const at = kind === "backfill" ? marketJobs.backfillAt : marketJobs.cornerAt;
  if (!busy) return false;
  if (at && now - at < MARKET_LOCK_MS) return true;
  if (kind === "backfill") {
    marketJobs.backfillBusy = false;
    marketJobs.backfillAt = 0;
    marketJobs.backfillGen += 1;
  } else {
    marketJobs.cornerBusy = false;
    marketJobs.cornerAt = 0;
    marketJobs.cornerGen += 1;
  }
  return false;
}

export function resetMarketLocks(reason: string): void {
  marketJobs.backfillBusy = false;
  marketJobs.cornerBusy = false;
  marketJobs.backfillAt = 0;
  marketJobs.cornerAt = 0;
  marketJobs.backfillGen += 1;
  marketJobs.cornerGen += 1;
  console.info(`[watchdog] market locks reset reason=${reason}`);
}

export function marketLockSnapshot(): { backfillBusy: boolean; cornerBusy: boolean; backfillAt: number; cornerAt: number } {
  return { backfillBusy: marketJobs.backfillBusy, cornerBusy: marketJobs.cornerBusy, backfillAt: marketJobs.backfillAt, cornerAt: marketJobs.cornerAt };
}

function hasPriceMarket(match: Match): boolean {
  const market = match.market;
  return Boolean(market && (market.ahLive || market.ouLive || market.mlLive || market.ahOpen || market.ouOpen || market.mlOpen));
}

function backfillRank(match: Match): number {
  if (match.state === "in") return 0;
  if (match.state === "pre") return 1;
  if (match.betsEventId && match.id.startsWith("ls-")) return 2;
  return isHotMatch(match) ? 3 : 4;
}

function rememberCornerBook(eventId: string, token: string, live: boolean, book: MarketBook): void {
  rememberCornerQuote(eventId, token, live, book);
  const cacheKey = listOddsCacheKey(eventId, token, live);
  const cached = cacheGet<{ book: MarketBook | null }>(cacheKey) || cacheGetStale<{ book: MarketBook | null }>(cacheKey);
  const base = cached?.book && bookHasPrice(cached.book) ? cached.book : bookHasPrice(book) ? book : null;
  if (!base) return;
  const merged = {
    ...base,
    cornerOpen: book.cornerOpen ?? base.cornerOpen ?? null,
    cornerLive: book.cornerLive ?? base.cornerLive ?? null,
    cornerKind: book.cornerKind || base.cornerKind,
  };
  cacheSet(cacheKey, { book: merged }, live ? LIVE_LIST_ODDS_TTL_MS : PRE_LIST_ODDS_TTL_MS);
  rememberStoredBook(eventId, merged);
}

function scheduleCornerBackfill(matches: Match[], token: string): void {
  if (!token || !matches.length) {
    markLoop("corners");
    return;
  }
  if (marketLockHeld("corner")) return;
  if (betsCoolingDown() || !betsBudgetAllows("corner")) {
    markLoop("corners");
    return;
  }
  const now = Date.now();
  const pendingPrices = matches.some((match) => !hasPriceMarket(match) && (match.betsEventId || match.id.startsWith("bf-")) && (match.state === "in" || match.state === "pre" || match.state === "post"));
  const quota = pendingPrices ? CORNER_ROUND_MIN : CORNER_ROUND_IDLE;
  const targets = matches
    .filter((match) => hasPriceMarket(match) && (match.betsEventId || match.id.startsWith("bf-")) && !match.market?.cornerOpen && !match.market?.cornerLive)
    .filter((match) => match.state === "in" || match.state === "pre" || match.state === "post")
    .sort((a, b) => backfillRank(a) - backfillRank(b) || a.kickoff.localeCompare(b.kickoff))
    .filter((match) => match.state === "in" || match.state === "post" || Date.parse(match.kickoff) - now < 36 * 60 * 60_000)
    .filter((match) => !cornerRecentlyMissed(match.betsEventId || match.id.replace(/^bf-/, ""), token))
    .slice(0, Math.max(quota, CORNER_ATTEMPT_CAP));
  if (!targets.length) {
    markLoop("corners");
    return;
  }
  const gen = ++marketJobs.cornerGen;
  marketJobs.cornerBusy = true;
  marketJobs.cornerAt = Date.now();
  void (async () => {
    const patched: Match[] = [];
    let filled = 0;
    let empty = 0;
    let failed = 0;
    const started = Date.now();
    try {
      for (const match of targets) {
        if (marketJobs.cornerGen !== gen) break;
        if (Date.now() - started >= CORNER_BUDGET_MS) break;
        if (betsCoolingDown() || !betsBudgetAllows("corner") || filled >= quota) break;
        const eventId = match.betsEventId || match.id.replace(/^bf-/, "");
        if (!match.market) continue;
        const lookup = await lookupCornerQuotes(match.market, eventId, "bet365", token, "football");
        if (marketJobs.cornerGen !== gen) break;
        marketJobs.cornerAt = Date.now();
        if (lookup.status === "failed") {
          failed += 1;
          continue;
        }
        if (lookup.status !== "hit") {
          rememberCornerMiss(eventId, token);
          empty += 1;
          continue;
        }
        rememberCornerBook(eventId, token, match.state === "in", lookup.book);
        patched.push(applyMarket(match, lookup.book));
        filled += 1;
      }
      if (patched.length) patchBoardMarkets(patched);
      console.info(`[corners] quota=${quota} tried=${filled + empty + failed} filled=${filled} empty=${empty} failed=${failed} ${Date.now() - started}ms`);
      markLoop("corners");
    } catch (error) {
      console.info(`[corners] round failed ${error instanceof Error ? error.message : "error"}`);
    } finally {
      if (marketJobs.cornerGen === gen) {
        marketJobs.cornerBusy = false;
        marketJobs.cornerAt = 0;
      }
    }
  })();
}

export function scheduleMarketBackfill(matches: Match[], token: string): void {
  if (!token || !matches.length) {
    markLoop("odds");
    markLoop("corners");
    return;
  }
  const missingPrices = matches.filter((match) => !hasPriceMarket(match) && (match.betsEventId || match.id.startsWith("bf-")) && (match.state === "in" || match.state === "pre" || match.state === "post")).length;
  if (missingPrices <= 12) scheduleCornerBackfill(matches, token);
  if (marketLockHeld("backfill")) return;
  if (!betsBudgetAllows("odds")) {
    markLoop("odds");
    return;
  }
  const now = Date.now();
  const targets = matches
    .filter((match) => !hasPriceMarket(match) && (match.betsEventId || match.id.startsWith("bf-")))
    .filter((match) => match.state === "in" || match.state === "pre" || match.state === "post" || match.state === "other")
    .filter((match) => betsBudgetAllows("odds", match.singaporeDate))
    .sort((a, b) => backfillRank(a) - backfillRank(b) || a.kickoff.localeCompare(b.kickoff))
    .filter((match) => match.state === "in" || match.state === "post" || Date.parse(match.kickoff) - now < 36 * 60 * 60_000)
    .slice(0, 80);
  if (!targets.length) {
    markLoop("odds");
    return;
  }
  const gen = ++marketJobs.backfillGen;
  const cornersWaiting = matches.some((row) => hasPriceMarket(row) && !row.market?.cornerOpen && !row.market?.cornerLive);
  marketJobs.backfillBusy = true;
  marketJobs.backfillAt = Date.now();
  void (async () => {
    const patched: Match[] = [];
    let cursor = 0;
    let tried = 0;
    let failed = 0;
    const started = Date.now();
    const worker = async () => {
      while (cursor < targets.length) {
        if (marketJobs.backfillGen !== gen) break;
        if (Date.now() - started >= BACKFILL_BUDGET_MS) break;
        const match = targets[cursor];
        cursor += 1;
        if (!match) break;
        const minute = betsBudgetSnapshot().minute;
        if (minute >= 42 && cornersWaiting && betsBudgetAllows("corner")) break;
        const eventId = match.betsEventId || match.id.replace(/^bf-/, "");
        tried += 1;
        try {
          const book = await loadBet365ListSummary(eventId, token, match.state === "in");
          if (marketJobs.backfillGen !== gen) break;
          marketJobs.backfillAt = Date.now();
          if (book) patched.push(applyMarket(match, withRememberedCorners(book, eventId, token)));
        } catch {
          failed += 1;
          marketJobs.backfillAt = Date.now();
        }
      }
    };
    try {
      await Promise.all([worker(), worker()]);
      if (patched.length) patchBoardMarkets(patched);
      console.info(`[odds] tried=${tried} filled=${patched.length} failed=${failed} ${Date.now() - started}ms`);
      markLoop("odds");
    } catch (error) {
      console.info(`[odds] round failed ${error instanceof Error ? error.message : "error"}`);
    } finally {
      if (marketJobs.backfillGen === gen) {
        marketJobs.backfillBusy = false;
        marketJobs.backfillAt = 0;
      }
    }
  })();
}

export async function attachLiveBet365Summaries(matches: Match[], token: string): Promise<Match[]> {
  if (!token || !matches.length) return matches;
  const targets = matches.filter((match) => {
    if (match.state !== "in") return false;
    if (match.sport && match.sport !== "football") return false;
    return Boolean(match.betsEventId || match.id.startsWith("bf-"));
  }).sort((a, b) => liveOddsRank(a) - liveOddsRank(b) || a.kickoff.localeCompare(b.kickoff));
  if (!targets.length) return matches;
  const books = new Map<string, MarketBook | null>();
  const pending = targets.filter((match) => {
    const eventId = match.betsEventId || match.id.replace(/^bf-/, "");
    const cached = cachedListBook(eventId, token, true);
    if (cached !== undefined) {
      books.set(match.id, cached);
      return false;
    }
    return true;
  }).slice(0, LIVE_LIST_ODDS_CAP);
  let cursor = 0;
  const started = Date.now();
  const worker = async () => {
    while (cursor < pending.length && Date.now() - started < LIVE_LIST_ODDS_BUDGET_MS) {
      const match = pending[cursor];
      cursor += 1;
      if (!match) break;
      const eventId = match.betsEventId || match.id.replace(/^bf-/, "");
      books.set(match.id, await loadBet365ListSummary(eventId, token));
    }
  };
  await Promise.all(Array.from({ length: Math.min(LIVE_LIST_ODDS_CONCURRENCY, pending.length) }, () => worker()));
  return matches.map((match) => {
    const book = books.get(match.id);
    if (!book) return match;
    const eventId = match.betsEventId || match.id.replace(/^bf-/, "");
    const kept = match.market && (match.market.cornerOpen || match.market.cornerLive) && !book.cornerOpen && !book.cornerLive
      ? { ...book, cornerOpen: match.market.cornerOpen, cornerLive: match.market.cornerLive, cornerKind: match.market.cornerKind || book.cornerKind }
      : book;
    return applyMarket(match, withRememberedCorners(kept, eventId, token));
  });
}

export async function loadSelectedBook(eventId: string, token: string, sport: SportId, book: OddsBookId, live = false): Promise<MarketBook | null> {
  return loadBetsBook(eventId, token, sport, book, live);
}

export async function loadBookmakerBooks(eventId: string, token: string, sport: SportId, live = false): Promise<MarketBook[]> {
  const cacheKey = `odds:bets:all:c5:${sport}:${eventId}:${token.slice(-4)}`;
  const cached = cacheGet<MarketBook[]>(cacheKey);
  if (cached) return cached.map((book) => normalizeMarketBook(book, !live));
  const ttl = live ? BETS_ODDS_TTL_MS : BETS_PRE_ODDS_TTL_MS;
  const books: MarketBook[] = [];
  try {
    const summary = await fetchBetsApi(`/v2/event/odds/summary?event_id=${encodeURIComponent(eventId)}`, token);
    const results = asRecord(summary.results);
    const seen = new Set<string>();
    const known = new Set(["crown", "bet365", "sbobet", "188bet", "macauslot"]);
    for (const source of Object.keys(results)) {
      const canonical = canonicalBookSource(source);
      if (!known.has(canonical) || seen.has(canonical)) continue;
      const book = bookFromSummary({ results: { [canonical]: results[source] } }, canonical, sport);
      if (!book) continue;
      if (book.mlOpen) {
        seen.add(canonical);
        books.push(await attachCornerQuotes(book, eventId, canonical, token, sport));
        continue;
      }
      try {
        const payload = await fetchBetsApi(
          `/v2/event/odds?event_id=${encodeURIComponent(eventId)}&source=${encodeURIComponent(canonical === "crown" ? "crown" : canonical)}&odds_market=1,2,3,4`,
          token,
        );
        const historyBook = num(payload.success) === 0 ? null : bookFromBets(asRecord(payload.results), canonical, sport);
        seen.add(canonical);
        books.push(historyBook || book);
      } catch {
        seen.add(canonical);
        books.push(book);
      }
    }
    books.sort((a, b) => Number(b.source === "crown") - Number(a.source === "crown") || Number(b.source === "bet365") - Number(a.source === "bet365"));
  } catch {
    /* fall through to the selected-book loader */
  }
  if (!books.length) {
    for (const source of ["crown", "bet365", "sbobet", "188bet", "macauslot"]) {
      try {
        const payload = await fetchBetsApi(
          `/v2/event/odds?event_id=${encodeURIComponent(eventId)}&source=${encodeURIComponent(source)}&odds_market=1,2,3,4`,
          token,
        );
        if (num(payload.success) === 0) continue;
        const book = bookFromBets(asRecord(payload.results), source, sport);
        if (book) books.push(book);
      } catch {
        /* keep the books that did return */
      }
    }
  }
  const stale = cacheGetStale<MarketBook[]>(cacheKey);
  if (!books.length && stale?.length) return stale.map((book) => normalizeMarketBook(book, !live));
  const priced = books.map((book) => normalizeMarketBook(book, !live));
  cacheSet(cacheKey, priced, ttl);
  return priced;
}

function historyMinute(addTime: number, kickoff: string, index: number, timeStr: string, finished: boolean, last: boolean): string {
  if (index === 0) return "初盘";
  if (finished && last) return "终盘";
  const clock = timeStr.trim();
  if (/^\d/.test(clock)) return clock.endsWith("'") ? clock : `${clock}'`;
  const kick = Date.parse(kickoff);
  if (!Number.isFinite(kick) || !addTime) return "变盘";
  const elapsed = Math.floor((addTime * 1000 - kick) / 60_000);
  if (elapsed < 0) {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(addTime * 1000));
    const pick = (type: string) => parts.find((part) => part.type === type)?.value || "";
    return `${pick("month")}-${pick("day")} ${pick("hour")}:${pick("minute")}`;
  }
  if (elapsed === 0) return "开赛";
  if (finished && elapsed > 130) return "完场";
  return `${Math.min(elapsed, 120)}'`;
}

function scoreFromRows(rows: Array<Json | null>): { scoreHome: number | null; scoreAway: number | null } {
  for (const row of rows) {
    const ss = str(row?.ss).trim();
    const hit = ss.match(/^(\d+)\s*[-:]\s*(\d+)$/);
    if (hit) return { scoreHome: Number(hit[1]), scoreAway: Number(hit[2]) };
  }
  return { scoreHome: null, scoreAway: null };
}

function pointFromRows(ah: Json | null, ou: Json | null, ml: Json | null, at: number, minute: string): OddsHistoryPoint {
  const score = scoreFromRows([ah, ou, ml]);
  return {
    at,
    minute,
    scoreHome: score.scoreHome,
    scoreAway: score.scoreAway,
    ahLine: ah ? parseHandicap(ah.handicap) : null,
    ahHome: ah ? euFromDecimal(ah.home_od) : null,
    ahAway: ah ? euFromDecimal(ah.away_od) : null,
    ouLine: ou ? parseHandicap(ou.handicap) : null,
    ouOver: ou ? euFromDecimal(ou.over_od) : null,
    ouUnder: ou ? euFromDecimal(ou.under_od) : null,
    mlHome: ml ? euFromDecimal(ml.home_od) : null,
    mlDraw: ml ? euFromDecimal(ml.draw_od) : null,
    mlAway: ml ? euFromDecimal(ml.away_od) : null,
  };
}

function sampleHistory(points: OddsHistoryPoint[]): OddsHistoryPoint[] {
  if (points.length <= 36) return points;
  const picked = [points[0]];
  const step = (points.length - 1) / 34;
  for (let i = 1; i < 35; i += 1) picked.push(points[Math.round(i * step)]);
  picked.push(points[points.length - 1]);
  return picked.filter((point, index, list) => index === 0 || point.at !== list[index - 1].at);
}

export async function loadBookOddsHistory(
  eventId: string,
  token: string,
  source: string,
  kickoff: string,
  sport: SportId = "football",
  fallbackBook: MarketBook | null = null,
  finished = false,
): Promise<OddsHistoryPoint[]> {
  const canonical = canonicalBookSource(source);
  const cacheKey = `odds:bets:history:v2:${sport}:${eventId}:${canonical}:${finished ? "ft" : "open"}:${token.slice(-4)}`;
  const cached = cacheGet<OddsHistoryPoint[]>(cacheKey);
  if (cached?.length) return cached;
  const kept = keptOddsHistory(cacheKey);
  if (cached && !cached.length && !kept?.length) return [];
  const attempts = canonical === "bet365" ? 3 : 1;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (attempt > 0) await waitHistoryRetry(attempt === 1 ? 400 : 1200);
    if (betsCoolingDown() || !betsBudgetAllows("odds")) break;
    const loaded = await fetchBookOddsHistory(eventId, token, canonical, kickoff, sport, fallbackBook, finished);
    if (loaded?.length) {
      cacheSet(cacheKey, loaded, BETS_ODDS_TTL_MS);
      rememberStoredHistory(cacheKey, loaded);
      return loaded;
    }
    if (loaded && !loaded.length) break;
  }
  if (kept?.length) {
    cacheSet(cacheKey, kept, BETS_ODDS_TTL_MS);
    return kept;
  }
  cacheSet(cacheKey, [], 15_000);
  return [];
}

function keptOddsHistory(cacheKey: string): OddsHistoryPoint[] | null {
  const stale = cacheGetStale<OddsHistoryPoint[]>(cacheKey);
  if (stale?.length) return stale;
  return readStoredHistory(cacheKey);
}

function waitHistoryRetry(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchBookOddsHistory(
  eventId: string,
  token: string,
  canonical: string,
  kickoff: string,
  sport: SportId,
  fallbackBook: MarketBook | null,
  finished: boolean,
): Promise<OddsHistoryPoint[] | null> {
  const aliases = canonical === "crown" ? ["crown", "singbet"] : [canonical];
  const prefix = sport === "basketball" ? "18" : "1";
  let sawSuccess = false;
  for (const alias of aliases) {
    try {
      const payload = await fetchBetsApi(
        `/v2/event/odds?event_id=${encodeURIComponent(eventId)}&source=${encodeURIComponent(alias)}&odds_market=1,2,3`,
        token,
      );
      sawSuccess = true;
      if (num(payload.success) === 0) continue;
      const odds = asRecord(asRecord(payload.results).odds || payload.results);
      const byTime = (rows: Json[]) => [...rows].sort((a, b) => (num(a.add_time) || 0) - (num(b.add_time) || 0));
      const ahRows = byTime(asArray(odds[`${prefix}_2`]).map(asRecord));
      const ouRows = byTime(asArray(odds[`${prefix}_3`]).map(asRecord));
      const mlRows = byTime(asArray(odds[`${prefix}_1`]).map(asRecord));
      const stamps = [...ahRows, ...ouRows, ...mlRows]
        .map((row) => num(row.add_time) || 0)
        .filter((value) => value > 0);
      const unique = [...new Set(stamps)].sort((a, b) => a - b);
      if (!unique.length) continue;
      const latestAt = (rows: Json[], at: number) => {
        let hit: Json | null = null;
        let best = -1;
        for (const row of rows) {
          const stamp = num(row.add_time) || 0;
          // 只取该时刻及之前的盘，绝不回退到数组首条（上游常把最新/终盘放在第 0 条）。
          if (stamp && stamp <= at && stamp >= best) {
            hit = row;
            best = stamp;
          }
        }
        return hit;
      };
      const kickMs = Date.parse(kickoff);
      const rawPoints = unique.map((at) => {
        const ah = latestAt(ahRows, at);
        const ou = latestAt(ouRows, at);
        const ml = latestAt(mlRows, at);
        const timeStr = str(ah?.time_str || ou?.time_str || ml?.time_str);
        return { at, timeStr, point: pointFromRows(ah, ou, ml, at, "") };
      });
      const prematchIndex = rawPoints.findIndex((row) => {
        const scored = row.point.scoreHome != null && row.point.scoreAway != null && !(row.point.scoreHome === 0 && row.point.scoreAway === 0);
        const liveClock = /^\d/.test(row.timeStr.trim());
        const afterKick = Number.isFinite(kickMs) && row.at * 1000 >= kickMs;
        return !scored && !liveClock && !afterKick;
      });
      const ordered = prematchIndex > 0
        ? [rawPoints[prematchIndex], ...rawPoints.filter((_, index) => index !== prematchIndex)]
        : rawPoints;
      const points = ordered.map((row, index) => ({
        ...row.point,
        minute: historyMinute(row.at, kickoff, index, row.timeStr, finished, index === ordered.length - 1),
      }));
      const sampled = sampleHistory(points);
      if (sampled.length) sampled[0] = openingHistoryPoint(points, fallbackBook);
      if (finished && sampled.length) sampled[sampled.length - 1] = { ...sampled[sampled.length - 1], minute: "终盘" };
      return sampled;
    } catch {
      /* try the next alias */
    }
  }
  return sawSuccess ? [] : null;
}

function openingHistoryPoint(points: OddsHistoryPoint[], book: MarketBook | null): OddsHistoryPoint {
  const firstAh = points.find((point) => point.ahLine != null);
  const firstOu = points.find((point) => point.ouLine != null);
  const firstMl = points.find((point) => point.mlHome != null || point.mlDraw != null || point.mlAway != null);
  const base = points[0];
  return {
    ...base,
    minute: "初盘",
    ahLine: book?.ahOpen?.line ?? firstAh?.ahLine ?? null,
    ahHome: book?.ahOpen?.leftEu ?? firstAh?.ahHome ?? null,
    ahAway: book?.ahOpen?.rightEu ?? firstAh?.ahAway ?? null,
    ouLine: book?.ouOpen?.line ?? firstOu?.ouLine ?? null,
    ouOver: book?.ouOpen?.leftEu ?? firstOu?.ouOver ?? null,
    ouUnder: book?.ouOpen?.rightEu ?? firstOu?.ouUnder ?? null,
    mlHome: book?.mlOpen?.homeEu ?? firstMl?.mlHome ?? null,
    mlDraw: book?.mlOpen?.drawEu ?? firstMl?.mlDraw ?? null,
    mlAway: book?.mlOpen?.awayEu ?? firstMl?.mlAway ?? null,
  };
}
