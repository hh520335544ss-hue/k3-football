import { formatLineNumber, formatOdds } from "./odds";
import type { OddsFormat, OddsHistoryPoint } from "./types";

export const CROWN_TREND_EMPTY = "暂无变化";

export type CrownTrendKind = "ah" | "ou";

export interface CrownTrendRow {
  key: string;
  minute: string;
  line: string;
  lineArrow: string;
  left: string;
  leftArrow: string;
  right: string;
  rightArrow: string;
}

export function isCrownHistorySource(source: string | null | undefined): boolean {
  const value = (source || "").trim().toLowerCase();
  return value === "crown" || value === "singbet";
}

function signedAh(line: number): string {
  if (line > 0) return `+${formatLineNumber(line)}`;
  if (line < 0) return `-${formatLineNumber(line)}`;
  return "0";
}

function arrow(before: number | null | undefined, after: number | null | undefined): string {
  if (before == null || after == null || !Number.isFinite(before) || !Number.isFinite(after) || before === after) return "";
  return after > before ? "↑" : "↓";
}

function pointHasMarket(point: OddsHistoryPoint, kind: CrownTrendKind): boolean {
  if (kind === "ah") return point.ahLine != null || point.ahHome != null || point.ahAway != null;
  return point.ouLine != null || point.ouOver != null || point.ouUnder != null;
}

function marketValues(point: OddsHistoryPoint, kind: CrownTrendKind): [number | null, number | null, number | null] {
  if (kind === "ah") return [point.ahLine, point.ahHome, point.ahAway];
  return [point.ouLine, point.ouOver, point.ouUnder];
}

/** Keep only snapshots that actually contain this market. Never fill gaps. */
export function crownMarketPoints(points: OddsHistoryPoint[], kind: CrownTrendKind): OddsHistoryPoint[] {
  return points.filter((point) => pointHasMarket(point, kind));
}

export function crownMarketChanged(points: OddsHistoryPoint[], kind: CrownTrendKind): boolean {
  const rows = crownMarketPoints(points, kind);
  if (rows.length < 2) return false;
  for (let index = 1; index < rows.length; index += 1) {
    const prev = marketValues(rows[index - 1], kind);
    const next = marketValues(rows[index], kind);
    if (prev.some((value, slot) => value != null && next[slot] != null && value !== next[slot])) return true;
  }
  return false;
}

export function crownTrendRows(points: OddsHistoryPoint[], kind: CrownTrendKind, format: OddsFormat): CrownTrendRow[] {
  if (!crownMarketChanged(points, kind)) return [];
  const rows = crownMarketPoints(points, kind);
  return rows.map((point, index) => {
    const prev = index > 0 ? rows[index - 1] : null;
    const [line, left, right] = marketValues(point, kind);
    const [prevLine, prevLeft, prevRight] = prev ? marketValues(prev, kind) : [null, null, null];
    return {
      key: `${point.at}-${point.minute}-${index}`,
      minute: point.minute || "—",
      line: line == null ? "—" : kind === "ah" ? signedAh(line) : formatLineNumber(line),
      lineArrow: arrow(prevLine, line),
      left: left == null ? "—" : formatOdds(left, format),
      leftArrow: arrow(prevLeft, left),
      right: right == null ? "—" : formatOdds(right, format),
      rightArrow: arrow(prevRight, right),
    };
  });
}

export function crownTrendVisible(source: string | null | undefined, points: OddsHistoryPoint[] | null | undefined): boolean {
  if (!isCrownHistorySource(source) || !points?.length) return false;
  return crownMarketChanged(points, "ah") || crownMarketChanged(points, "ou");
}
