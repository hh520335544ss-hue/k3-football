import type { MarketBook, MoneyQuote, SideQuote } from "./types";

export function sideQuotePriced(quote: SideQuote | null | undefined): quote is SideQuote {
  return Boolean(
    quote
    && quote.leftEu != null
    && quote.rightEu != null
    && Number.isFinite(quote.leftEu)
    && Number.isFinite(quote.rightEu),
  );
}

export function moneyQuotePriced(quote: MoneyQuote | null | undefined): quote is MoneyQuote {
  return Boolean(
    quote
    && quote.homeEu != null
    && quote.drawEu != null
    && quote.awayEu != null
    && Number.isFinite(quote.homeEu)
    && Number.isFinite(quote.drawEu)
    && Number.isFinite(quote.awayEu),
  );
}

export function preferPricedSide(live: SideQuote | null | undefined, open: SideQuote | null | undefined): SideQuote | null {
  if (sideQuotePriced(live)) return live;
  if (sideQuotePriced(open)) return open;
  return null;
}

export function preferPricedMoney(live: MoneyQuote | null | undefined, open: MoneyQuote | null | undefined): MoneyQuote | null {
  if (moneyQuotePriced(live)) return live;
  if (moneyQuotePriced(open)) return open;
  return null;
}

export function normalizeMarketBook(book: MarketBook, fillLiveFromOpen = true): MarketBook {
  const ahOpen = sideQuotePriced(book.ahOpen) ? book.ahOpen : null;
  const ouOpen = sideQuotePriced(book.ouOpen) ? book.ouOpen : null;
  const mlOpen = moneyQuotePriced(book.mlOpen) ? book.mlOpen : null;
  const cornerOpen = sideQuotePriced(book.cornerOpen) ? book.cornerOpen : null;
  return {
    ...book,
    ahOpen,
    ahLive: fillLiveFromOpen ? preferPricedSide(book.ahLive, ahOpen) : (sideQuotePriced(book.ahLive) ? book.ahLive : null),
    ouOpen,
    ouLive: fillLiveFromOpen ? preferPricedSide(book.ouLive, ouOpen) : (sideQuotePriced(book.ouLive) ? book.ouLive : null),
    mlOpen,
    mlLive: fillLiveFromOpen ? preferPricedMoney(book.mlLive, mlOpen) : (moneyQuotePriced(book.mlLive) ? book.mlLive : null),
    cornerOpen,
    cornerLive: fillLiveFromOpen ? preferPricedSide(book.cornerLive, cornerOpen) : (sideQuotePriced(book.cornerLive) ? book.cornerLive : null),
  };
}

export function marketHasPricedQuote(book: MarketBook | null | undefined): boolean {
  if (!book) return false;
  const clean = normalizeMarketBook(book);
  return Boolean(clean.ahOpen || clean.ahLive || clean.ouOpen || clean.ouLive || clean.mlOpen || clean.mlLive || clean.cornerOpen || clean.cornerLive);
}
