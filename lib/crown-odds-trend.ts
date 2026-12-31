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

export type OddsTrendSource = "crown" | "bet365" | "";

export interface OddsTrendSummary {
  openMinute: string;
  liveMinute: string;
  openLine: string;
  liveLine: string;
  lineArrow: string;
  openLeft: string;
  liveLeft: string;
  leftArrow: string;
  openRight: string;
  liveRight: string;
  rightArrow: string;
}

const CHANGE_LIST_LIMIT = 6;

export function oddsTrendSourceLabel(source: string | null | undefined): string {
  const value = (source || "").trim().toLowerCase();
  if (value === "crown" || value === "singbet") return "皇冠";
  if (value === "bet365") return "Bet365";
  return "";
}

export function hasOddsTrendHistory(points: OddsHistoryPoint[] | null | undefined): boolean {
  if (!points?.length) return false;
  return points.some((point) => pointHasMarket(point, "ah") || pointHasMarket(point, "ou"));
}

/** Prefer real Crown snapshots. Bet365 is used only when Crown history is absent. */
export function chooseOddsTrend(crown: OddsHistoryPoint[] | null | undefined, bet365: OddsHistoryPoint[] | null | undefined): { source: OddsTrendSource; history: OddsHistoryPoint[] } {
  if (hasOddsTrendHistory(crown)) return { source: "crown", history: crown || [] };
  if (hasOddsTrendHistory(bet365)) return { source: "bet365", history: bet365 || [] };
  return { source: "", history: [] };
}

export function oddsTrendVisible(source: string | null | undefined, points: OddsHistoryPoint[] | null | undefined): boolean {
  return Boolean(oddsTrendSourceLabel(source)) && hasOddsTrendHistory(points);
}

function formatMarketLine(line: number | null, kind: CrownTrendKind): string {
  if (line == null) return "—";
  return kind === "ah" ? signedAh(line) : formatLineNumber(line);
}

function formatMarketWater(value: number | null, format: OddsFormat): string {
  return value == null ? "—" : formatOdds(value, format);
}

export function oddsTrendSummary(points: OddsHistoryPoint[], kind: CrownTrendKind, format: OddsFormat): OddsTrendSummary | null {
  const rows = crownMarketPoints(points, kind);
  if (!rows.length) return null;
  const open = rows[0];
  const live = rows[rows.length - 1];
  const [openLine, openLeft, openRight] = marketValues(open, kind);
  const [liveLine, liveLeft, liveRight] = marketValues(live, kind);
  return {
    openMinute: open.minute || "初盘",
    liveMinute: live.minute || "即时",
    openLine: formatMarketLine(openLine, kind),
    liveLine: formatMarketLine(liveLine, kind),
    lineArrow: rows.length > 1 ? arrow(openLine, liveLine) : "",
    openLeft: formatMarketWater(openLeft, format),
    liveLeft: formatMarketWater(liveLeft, format),
    leftArrow: rows.length > 1 ? arrow(openLeft, liveLeft) : "",
    openRight: formatMarketWater(openRight, format),
    liveRight: formatMarketWater(liveRight, format),
    rightArrow: rows.length > 1 ? arrow(openRight, liveRight) : "",
  };
}

export function oddsTrendUnchanged(points: OddsHistoryPoint[], kind: CrownTrendKind): boolean {
  return crownMarketPoints(points, kind).length > 0 && !crownMarketChanged(points, kind);
}

export function oddsTrendFlatLabel(liveLabel: string): string {
  return `初盘 = ${liveLabel || "即时"} (未变盘)`;
}

export function oddsTrendChanges(points: OddsHistoryPoint[], kind: CrownTrendKind, format: OddsFormat, limit = CHANGE_LIST_LIMIT): CrownTrendRow[] {
  const rows = crownMarketPoints(points, kind);
  const changes: CrownTrendRow[] = [];
  for (let index = 1; index < rows.length; index += 1) {
    const prev = marketValues(rows[index - 1], kind);
    const next = marketValues(rows[index], kind);
    if (!prev.some((value, slot) => value != null && next[slot] != null && value !== next[slot])) continue;
    const point = rows[index];
    changes.push({
      key: `${point.at}-${point.minute}-${index}`,
      minute: point.minute || "—",
      line: formatMarketLine(next[0], kind),
      lineArrow: arrow(prev[0], next[0]),
      left: formatMarketWater(next[1], format),
      leftArrow: arrow(prev[1], next[1]),
      right: formatMarketWater(next[2], format),
      rightArrow: arrow(prev[2], next[2]),
    });
  }
  return changes.length > limit ? changes.slice(-limit) : changes;
}
