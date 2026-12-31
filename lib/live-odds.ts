import type { MarketBook, MarketFreshness, Match, MoneyQuote, SideQuote } from "./types";

export const LIVE_ODDS_STALE_MS = 3 * 60_000;

export function sourceStampMs(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(String(value ?? "").trim());
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed < 1e12 ? Math.round(parsed * 1000) : Math.round(parsed);
}

export function freshnessLabel(state: MarketFreshness | null | undefined): string {
  if (state === "suspended") return "封";
  if (state === "stale") return "停更";
  return "";
}

export function marketIsCurrent(state: MarketFreshness | null | undefined): boolean {
  return state !== "suspended" && state !== "stale";
}

function sameSide(left: SideQuote | null | undefined, right: SideQuote | null | undefined): boolean {
  if (!left || !right) return false;
  return left.line === right.line && left.leftEu === right.leftEu && left.rightEu === right.rightEu;
}

function sameMoney(left: MoneyQuote | null | undefined, right: MoneyQuote | null | undefined): boolean {
  if (!left || !right) return false;
  return left.homeEu === right.homeEu && left.drawEu === right.drawEu && left.awayEu === right.awayEu;
}

function sidePriced(quote: SideQuote | null | undefined): boolean {
  return Boolean(quote && quote.leftEu != null && quote.rightEu != null);
}

function moneyPriced(quote: MoneyQuote | null | undefined): boolean {
  return Boolean(quote && quote.homeEu != null && quote.drawEu != null && quote.awayEu != null);
}

function kickoffPassed(kickoff: string | undefined, now: number): boolean {
  const kick = Date.parse(kickoff || "");
  return !Number.isFinite(kick) || now >= kick;
}

function classifyMarket(input: {
  live: boolean;
  priced: boolean;
  equalsOpen: boolean;
  updatedAt: number | null | undefined;
  suspended: boolean;
  afterKickoff: boolean;
  requireStamp: boolean;
  now: number;
}): MarketFreshness | null {
  if (!input.live) return input.priced ? "current" : null;
  if (input.suspended) return "suspended";
  if (!input.priced) return "stale";
  if (input.afterKickoff && input.equalsOpen) return "stale";
  if (input.requireStamp && !input.updatedAt) return "stale";
  if (input.updatedAt && input.now - input.updatedAt > LIVE_ODDS_STALE_MS) return "stale";
  return "current";
}

export function stampLiveMarket(book: MarketBook, match: Pick<Match, "state" | "kickoff">, now = Date.now()): MarketBook {
  const live = match.state === "in";
  const afterKickoff = kickoffPassed(match.kickoff, now);
  const requireStamp = book.source === "bet365" || book.source === "crown" || book.source === "sbobet" || book.source === "188bet" || book.source === "macauslot";
  return {
    ...book,
    ahFreshness: classifyMarket({
      live,
      priced: sidePriced(book.ahLive),
      equalsOpen: sameSide(book.ahLive, book.ahOpen),
      updatedAt: book.ahUpdatedAt,
      suspended: book.ahFreshness === "suspended",
      afterKickoff,
      requireStamp,
      now,
    }),
    ouFreshness: classifyMarket({
      live,
      priced: sidePriced(book.ouLive),
      equalsOpen: sameSide(book.ouLive, book.ouOpen),
      updatedAt: book.ouUpdatedAt,
      suspended: book.ouFreshness === "suspended",
      afterKickoff,
      requireStamp,
      now,
    }),
    mlFreshness: classifyMarket({
      live,
      priced: moneyPriced(book.mlLive),
      equalsOpen: sameMoney(book.mlLive, book.mlOpen),
      updatedAt: book.mlUpdatedAt,
      suspended: book.mlFreshness === "suspended",
      afterKickoff,
      requireStamp,
      now,
    }),
    cornerFreshness: classifyMarket({
      live,
      priced: sidePriced(book.cornerLive),
      equalsOpen: sameSide(book.cornerLive, book.cornerOpen),
      updatedAt: book.cornerUpdatedAt,
      suspended: book.cornerFreshness === "suspended",
      afterKickoff,
      requireStamp,
      now,
    }),
  };
}

export function stampMatchMarket<T extends Match>(match: T, now = Date.now()): T {
  if (!match.market) return match;
  return { ...match, market: stampLiveMarket(match.market, match, now) };
}

export function liveMarketFlag(book: MarketBook | null | undefined, match: Pick<Match, "state" | "kickoff">, kind: "ah" | "ou" | "ml" | "corner", now = Date.now()): string {
  if (!book || match.state !== "in") return "";
  const stamped = stampLiveMarket(book, match, now);
  const state = kind === "ah" ? stamped.ahFreshness : kind === "ou" ? stamped.ouFreshness : kind === "ml" ? stamped.mlFreshness : stamped.cornerFreshness;
  return freshnessLabel(state);
}
