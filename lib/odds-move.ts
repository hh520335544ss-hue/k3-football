import { formatLineNumber, formatOdds, lineJumpBadge } from "./odds";
import type { CrownTrack, MarketBook, Match, OddsFormat, SideQuote } from "./types";

export { lineJumpBadge };

function quoteMoved(open: SideQuote | null | undefined, live: SideQuote | null | undefined): boolean {
  if (!open || !live) return false;
  if (open.line != null && live.line != null && open.line !== live.line) return true;
  const waters: Array<[number | null, number | null]> = [
    [open.leftEu, live.leftEu],
    [open.rightEu, live.rightEu],
  ];
  return waters.some(([before, after]) => before != null && after != null && Math.abs(after - before) >= 0.1);
}

export function hasGenuineOddsMove(book: MarketBook | null | undefined): boolean {
  if (!book) return false;
  return quoteMoved(book.ahOpen, book.ahLive) || quoteMoved(book.ouOpen, book.ouLive);
}

export function matchHasGenuineOddsMove(match: Match, book?: MarketBook | null): boolean {
  return hasGenuineOddsMove(book) || hasGenuineOddsMove(match.market);
}

export function primaryListBook(match: Match, hydrated?: MarketBook | null): MarketBook | null {
  const books = [hydrated, match.market].filter((item): item is MarketBook => Boolean(item));
  return books.find((item) => item.source === "crown")
    || books.find((item) => item.source === "bet365" || /bet365/i.test(item.provider))
    || books.find((item) => item.source === "espn" || /draftkings/i.test(item.provider))
    || books[0]
    || null;
}

export function waterArrow(open: number | null | undefined, live: number | null | undefined): string {
  if (open == null || live == null || open === live) return "";
  return live > open ? "↑" : "↓";
}

export function waterTone(open: number | null | undefined, live: number | null | undefined): string {
  if (open == null || live == null || open === live) return "";
  return live > open ? "water-up" : "water-down";
}

function waterText(eu: number | null | undefined, format: OddsFormat): string {
  if (eu == null) return "—";
  return formatOdds(eu, format);
}

export interface OddsViewLine {
  label: string;
  line: string;
  left: string;
  right: string;
  leftTone: string;
  rightTone: string;
  leftArrow: string;
  rightArrow: string;
  jump: string;
}

function signedAh(line: number | null | undefined): string {
  if (line == null) return "—";
  return line > 0 ? `+${formatLineNumber(line)}` : line < 0 ? `-${formatLineNumber(line)}` : "0";
}

export function openLiveMoveLine(book: MarketBook | null, format: OddsFormat): string {
  if (!book) return "";
  const parts: string[] = [];
  if (book.ahOpen && book.ahLive && (book.ahOpen.line != null || book.ahLive.line != null)) {
    const leftArrow = waterArrow(book.ahOpen.leftEu, book.ahLive.leftEu);
    const rightArrow = waterArrow(book.ahOpen.rightEu, book.ahLive.rightEu);
    parts.push(`让 初 ${signedAh(book.ahOpen.line)} ${waterText(book.ahOpen.leftEu, format)}/${waterText(book.ahOpen.rightEu, format)} → 即 ${signedAh(book.ahLive.line)} ${waterText(book.ahLive.leftEu, format)}${leftArrow}/${waterText(book.ahLive.rightEu, format)}${rightArrow}`);
  }
  if (book.ouOpen && book.ouLive && (book.ouOpen.line != null || book.ouLive.line != null)) {
    const leftArrow = waterArrow(book.ouOpen.leftEu, book.ouLive.leftEu);
    const rightArrow = waterArrow(book.ouOpen.rightEu, book.ouLive.rightEu);
    parts.push(`大 初 ${book.ouOpen.line == null ? "—" : formatLineNumber(book.ouOpen.line)} ${waterText(book.ouOpen.leftEu, format)}/${waterText(book.ouOpen.rightEu, format)} → 即 ${book.ouLive.line == null ? "—" : formatLineNumber(book.ouLive.line)} ${waterText(book.ouLive.leftEu, format)}${leftArrow}/${waterText(book.ouLive.rightEu, format)}${rightArrow}`);
  }
  return parts[0] || "";
}

export function liveWaterStamp(book: MarketBook | null | undefined): string {
  if (!book) return "";
  return [
    book.ahLive?.line ?? "",
    book.ahLive?.leftEu ?? "",
    book.ahLive?.rightEu ?? "",
    book.ouLive?.line ?? "",
    book.ouLive?.leftEu ?? "",
    book.ouLive?.rightEu ?? "",
  ].join("|");
}

export function oddsViewLines(book: MarketBook | null, crown: CrownTrack | undefined, format: OddsFormat, fallback?: MarketBook | null, liveMatch = false): OddsViewLine[] {
  const lines: OddsViewLine[] = [];
  const ahLive = liveMatch ? book?.ahLive : (book?.ahLive || book?.ahOpen);
  const ouLive = liveMatch ? book?.ouLive : (book?.ouLive || book?.ouOpen);
  if (ahLive && (ahLive.line != null || ahLive.leftEu != null || ahLive.rightEu != null)) {
    const line = ahLive.line;
    lines.push({
      label: "让",
      line: line == null ? "—" : line > 0 ? `+${formatLineNumber(line)}` : line < 0 ? `-${formatLineNumber(line)}` : "0",
      left: waterText(ahLive.leftEu, format),
      right: waterText(ahLive.rightEu, format),
      leftTone: waterTone(book?.ahOpen?.leftEu, ahLive.leftEu),
      rightTone: waterTone(book?.ahOpen?.rightEu, ahLive.rightEu),
      leftArrow: waterArrow(book?.ahOpen?.leftEu, ahLive.leftEu),
      rightArrow: waterArrow(book?.ahOpen?.rightEu, ahLive.rightEu),
      jump: lineJumpBadge(fallback?.ahOpen?.line, fallback?.ahLive?.line, "ah") || lineJumpBadge(book?.ahOpen?.line, book?.ahLive?.line, "ah"),
    });
  } else if (crown?.ahLine) {
    lines.push({
      label: "让",
      line: crown.ahLine,
      left: crown.ahHomeOdds || "—",
      right: crown.ahAwayOdds || "—",
      leftTone: "",
      rightTone: "",
      leftArrow: "",
      rightArrow: "",
      jump: "",
    });
  }
  if (ouLive && (ouLive.line != null || ouLive.leftEu != null || ouLive.rightEu != null)) {
    lines.push({
      label: "大",
      line: ouLive.line == null ? "—" : formatLineNumber(ouLive.line),
      left: waterText(ouLive.leftEu, format),
      right: waterText(ouLive.rightEu, format),
      leftTone: waterTone(book?.ouOpen?.leftEu, ouLive.leftEu),
      rightTone: waterTone(book?.ouOpen?.rightEu, ouLive.rightEu),
      leftArrow: waterArrow(book?.ouOpen?.leftEu, ouLive.leftEu),
      rightArrow: waterArrow(book?.ouOpen?.rightEu, ouLive.rightEu),
      jump: lineJumpBadge(fallback?.ouOpen?.line, fallback?.ouLive?.line, "ou") || lineJumpBadge(book?.ouOpen?.line, book?.ouLive?.line, "ou"),
    });
  } else if (crown?.ouLine) {
    lines.push({
      label: "大",
      line: crown.ouLine,
      left: crown.ouOverOdds || "—",
      right: crown.ouUnderOdds || "—",
      leftTone: "",
      rightTone: "",
      leftArrow: "",
      rightArrow: "",
      jump: "",
    });
  }
  return lines;
}
