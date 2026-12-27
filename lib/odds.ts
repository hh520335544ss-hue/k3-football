import type { OddsFormat } from "./types";

export function roundOdds(n: number, digits = 3): number {
  const p = 10 ** digits;
  return Math.round(n * p) / p;
}

export function americanToEu(american: number): number | null {
  if (!Number.isFinite(american) || american === 0) return null;
  if (american > 0) return roundOdds(1 + american / 100);
  return roundOdds(1 + 100 / Math.abs(american));
}

export function parseAmerican(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value === 0 ? null : value;
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw) return null;
  if (/^(even|evens|pk|pick)$/i.test(raw)) return 100;
  const n = Number(raw.replace("+", "").trim());
  return Number.isFinite(n) && n !== 0 ? n : null;
}

export function hkToEu(hk: number): number {
  return roundOdds(hk + 1);
}

export function euToHk(eu: number): number {
  return roundOdds(eu - 1);
}

export function euToMy(eu: number): number {
  if (Math.abs(eu - 2) < 1e-9) return 1;
  if (eu > 2) return roundOdds(-1 / (eu - 1));
  return roundOdds(eu - 1);
}

export function myToEu(my: number): number {
  if (my >= 0) return roundOdds(my + 1);
  return roundOdds(1 + 1 / Math.abs(my));
}

export function hkToMy(hk: number): number {
  return euToMy(hkToEu(hk));
}

export function myToHk(my: number): number {
  return euToHk(myToEu(my));
}

export function impliedProbability(eu: number): number | null {
  if (!Number.isFinite(eu) || eu <= 1) return null;
  return 1 / eu;
}

export interface ImpliedConfidence {
  homePct: number;
  drawPct: number | null;
  awayPct: number;
  payoutPct: number;
}

export function deVigMoneyline(homeEu: number | null | undefined, drawEu: number | null | undefined, awayEu: number | null | undefined): { homePct: number; drawPct: number; awayPct: number } | null {
  if (homeEu == null || drawEu == null || awayEu == null) return null;
  if (![homeEu, drawEu, awayEu].every((value) => Number.isFinite(value) && value > 1)) return null;
  const raw = [1 / homeEu, 1 / drawEu, 1 / awayEu];
  const sum = raw[0] + raw[1] + raw[2];
  if (!(sum > 0)) return null;
  const exact = raw.map((value) => (value / sum) * 100);
  const floors = exact.map((value) => Math.floor(value));
  let remain = 100 - floors.reduce((total, value) => total + value, 0);
  const order = exact
    .map((value, index) => ({ index, frac: value - floors[index] }))
    .sort((a, b) => b.frac - a.frac || a.index - b.index);
  const rounded = [...floors];
  for (let i = 0; i < remain; i += 1) rounded[order[i].index] += 1;
  return { homePct: rounded[0], drawPct: rounded[1], awayPct: rounded[2] };
}

export interface BookConfidence {
  homePct: number;
  drawPct: number;
  awayPct: number;
  books: number;
  source: "books" | "reference";
  openHomePct: number | null;
  openDrawPct: number | null;
  openAwayPct: number | null;
}

function quoteOf(book: { mlLive?: { homeEu: number | null; drawEu: number | null; awayEu: number | null } | null; mlOpen?: { homeEu: number | null; drawEu: number | null; awayEu: number | null } | null } | null | undefined, which: "live" | "open") {
  if (!book) return null;
  const quote = which === "live" ? (book.mlLive || book.mlOpen) : (book.mlOpen || book.mlLive);
  if (!quote) return null;
  return deVigMoneyline(quote.homeEu, quote.drawEu, quote.awayEu);
}

function averageConfidence(rows: Array<{ homePct: number; drawPct: number; awayPct: number }>): { homePct: number; drawPct: number; awayPct: number } | null {
  if (!rows.length) return null;
  const home = rows.reduce((sum, row) => sum + row.homePct, 0) / rows.length;
  const draw = rows.reduce((sum, row) => sum + row.drawPct, 0) / rows.length;
  const away = rows.reduce((sum, row) => sum + row.awayPct, 0) / rows.length;
  const rounded = deVigMoneyline(100 / Math.max(home, 0.01), 100 / Math.max(draw, 0.01), 100 / Math.max(away, 0.01));
  if (rounded) return rounded;
  return { homePct: Math.round(home), drawPct: Math.round(draw), awayPct: Math.max(0, 100 - Math.round(home) - Math.round(draw)) };
}

export function multiBookConfidence(
  books: Array<{ mlLive?: { homeEu: number | null; drawEu: number | null; awayEu: number | null } | null; mlOpen?: { homeEu: number | null; drawEu: number | null; awayEu: number | null } | null }> | null | undefined,
  fallback?: { mlLive?: { homeEu: number | null; drawEu: number | null; awayEu: number | null } | null; mlOpen?: { homeEu: number | null; drawEu: number | null; awayEu: number | null } | null } | null,
): BookConfidence | null {
  const liveRows = (books || []).map((book) => quoteOf(book, "live")).filter((row): row is { homePct: number; drawPct: number; awayPct: number } => Boolean(row));
  const openRows = (books || []).map((book) => quoteOf(book, "open")).filter((row): row is { homePct: number; drawPct: number; awayPct: number } => Boolean(row));
  const live = averageConfidence(liveRows) || quoteOf(fallback, "live");
  if (!live) return null;
  const open = averageConfidence(openRows) || quoteOf(fallback, "open");
  return {
    homePct: live.homePct,
    drawPct: live.drawPct,
    awayPct: live.awayPct,
    books: liveRows.length || 1,
    source: liveRows.length > 1 ? "books" : "reference",
    openHomePct: open?.homePct ?? null,
    openDrawPct: open?.drawPct ?? null,
    openAwayPct: open?.awayPct ?? null,
  };
}

export function impliedConfidence(homeEu: number | null | undefined, drawEu: number | null | undefined, awayEu: number | null | undefined): ImpliedConfidence | null {
  const home = homeEu == null ? null : impliedProbability(homeEu);
  const away = awayEu == null ? null : impliedProbability(awayEu);
  if (home == null || away == null) return null;
  const draw = drawEu == null ? null : impliedProbability(drawEu);
  const sum = home + away + (draw ?? 0);
  if (!(sum > 0)) return null;
  return {
    homePct: (home / sum) * 100,
    drawPct: draw == null ? null : (draw / sum) * 100,
    awayPct: (away / sum) * 100,
    payoutPct: (1 / sum) * 100,
  };
}

export function parseOddsInput(raw: string, format: OddsFormat): number | null {
  const n = Number(String(raw).trim());
  if (!Number.isFinite(n)) return null;
  if (format === "EU") return n > 1 ? n : null;
  if (format === "HK") return n > 0 ? hkToEu(n) : null;
  if (n === 0) return null;
  return myToEu(n);
}

function formatWater(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  if (rounded === 0) return "—";
  return rounded.toFixed(2);
}

export function lineJumpBadge(open: number | null | undefined, live: number | null | undefined, kind: "ah" | "ou" = "ou"): string {
  if (open == null || live == null || !Number.isFinite(open) || !Number.isFinite(live) || open === live) return "";
  const sameSide = open === 0 || live === 0 || Math.sign(open) === Math.sign(live);
  const delta = kind === "ah"
    ? Math.round(((sameSide ? Math.abs(live) - Math.abs(open) : open - live)) * 100) / 100
    : Math.round((live - open) * 100) / 100;
  if (delta === 0) return "";
  const abs = Math.abs(delta);
  const body = Math.abs(abs * 2 - Math.round(abs * 2)) < 1e-9 ? abs.toFixed(1) : abs.toFixed(2);
  const signed = `${delta > 0 ? "+" : "-"}${body}`;
  return delta > 0 ? `升盘 ${signed}` : `降盘 ${signed}`;
}

export function formatOdds(eu: number | null, format: OddsFormat): string {
  if (eu == null || !Number.isFinite(eu) || eu <= 1) return "—";
  if (format === "EU") return eu.toFixed(2);
  if (format === "HK") return formatWater(euToHk(eu));
  const my = euToMy(eu);
  if (Math.abs(my - 1) < 1e-9) return "+1.00";
  return formatWater(my);
}

export function convertOddsTable(eu: number): { hk: string; my: string; eu: string; implied: string } {
  const implied = impliedProbability(eu);
  const hk = euToHk(eu);
  const my = euToMy(eu);
  const water = (value: number) => {
    const rounded = Math.round((value + Number.EPSILON) * 1000) / 1000;
    return rounded === 0 ? "—" : rounded.toFixed(3);
  };
  return {
    hk: water(hk),
    my: Math.abs(my - 1) < 1e-9 ? "+1.000" : water(my),
    eu: eu > 1 ? eu.toFixed(3) : "—",
    implied: implied == null ? "—" : `${(implied * 100).toFixed(1)}%`,
  };
}

const CN_LINES: Record<string, number> = {
  平手: 0,
  平: 0,
  "平/半": 0.25,
  平半: 0.25,
  半球: 0.5,
  半: 0.5,
  "半/一": 0.75,
  半一: 0.75,
  一球: 1,
  一: 1,
  "一/球半": 1.25,
  一球半: 1.25,
  "球半": 1.5,
  "球半/两": 1.75,
  "球半/两球": 1.75,
  两球: 2,
  "两/两球半": 2.25,
  两球半: 2.5,
  "两球半/三": 2.75,
  三球: 3,
};

export interface ParsedLine {
  raw: string;
  market: "ah" | "ou";
  side: "home" | "away" | "over" | "under" | null;
  value: number;
  parts: number[];
  label: string;
}

function splitQuarter(value: number): number[] {
  const abs = Math.abs(value);
  const sign = value < 0 ? -1 : 1;
  const frac = Math.round((abs % 1) * 100) / 100;
  if (frac === 0.25) return [sign * (abs - 0.25), sign * (abs + 0.25)];
  if (frac === 0.75) return [sign * (abs - 0.25), sign * (abs + 0.25)];
  return [value];
}

function parseNumericLine(text: string): number | null {
  const cleaned = text.replace(/[大小球让受]/g, "").trim();
  if (cleaned.includes("/")) {
    const [a, b] = cleaned.split("/").map((x) => Number(x.trim()));
    if (Number.isFinite(a) && Number.isFinite(b)) return roundOdds((a + b) / 2, 3);
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function parseCrownLine(raw: string): ParsedLine | null {
  const text = raw.trim().replace(/\s+/g, "");
  if (!text) return null;

  let market: "ah" | "ou" = "ah";
  let side: ParsedLine["side"] = null;
  let body = text;

  if (text.startsWith("大") || text.toLowerCase().startsWith("over") || text.startsWith("o")) {
    market = "ou";
    side = "over";
    body = text.replace(/^(大|over|o)/i, "");
  } else if (text.startsWith("小") || text.toLowerCase().startsWith("under") || text.startsWith("u")) {
    market = "ou";
    side = "under";
    body = text.replace(/^(小|under|u)/i, "");
  } else if (text.startsWith("受") || text.startsWith("+")) {
    side = "away";
    body = text.replace(/^受让?/, "").replace(/^\+/, "");
  } else if (text.startsWith("让") || text.startsWith("-")) {
    side = "home";
    body = text.replace(/^让/, "").replace(/^-/, "");
  }

  let value: number | null = null;
  if (CN_LINES[body] != null) value = CN_LINES[body];
  else value = parseNumericLine(body);
  if (value == null) return null;

  if (market === "ah" && side === "away") value = -Math.abs(value) === 0 ? 0 : Math.abs(value);
  if (market === "ou") value = Math.abs(value);

  const label = market === "ou" ? `${side === "under" ? "小" : "大"}${formatLineNumber(value)}` : formatAhLabel(value, side);
  return { raw, market, side, value, parts: splitQuarter(value), label };
}

export function formatLineNumber(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs === 0) return "0";
  const frac = Math.round((abs % 1) * 100) / 100;
  if (frac === 0.25) return `${trimLinePart(abs - 0.25)}/${trimLinePart(abs + 0.25)}`;
  if (frac === 0.75) return `${trimLinePart(abs - 0.25)}/${trimLinePart(abs + 0.25)}`;
  return trimLinePart(abs);
}

function trimLinePart(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  if (rounded === 0) return "0";
  return String(rounded);
}

export function ahBoardLabel(homeLine: number | null | undefined): string {
  if (homeLine == null || !Number.isFinite(homeLine)) return "—";
  if (homeLine === 0) return "平手";
  if (homeLine < 0) return formatAhLabel(Math.abs(homeLine), "home");
  return formatAhLabel(homeLine, "away");
}

export function quarterSplitNote(homeLine: number | null | undefined): string {
  if (homeLine == null || !Number.isFinite(homeLine)) return "";
  const parts = splitQuarter(homeLine);
  if (parts.length !== 2) return "";
  return `${ahBoardLabel(homeLine)}按 ${ahBoardLabel(parts[0])} 与 ${ahBoardLabel(parts[1])} 各一半结算，可能半赢或半输。`;
}

export function formatAhLabel(value: number, side: ParsedLine["side"] = "home"): string {
  const abs = Math.abs(value);
  const names: Record<string, string> = {
    "0": "平手",
    "0.25": "平/半",
    "0.5": "半球",
    "0.75": "半/一",
    "1": "一球",
    "1.25": "一/球半",
    "1.5": "球半",
    "1.75": "球半/两",
    "2": "两球",
    "2.25": "两/两球半",
    "2.5": "两球半",
    "2.75": "两球半/三",
    "3": "三球",
  };
  const name = names[String(abs)] || formatLineNumber(abs);
  if (abs === 0) return "平手";
  if (side === "away" || value < 0) return `受${name}`;
  return name;
}

export type SettleResult = "win" | "lose" | "push" | "half-win" | "half-lose";

function settleHalf(diff: number): "win" | "lose" | "push" {
  if (diff > 1e-9) return "win";
  if (diff < -1e-9) return "lose";
  return "push";
}

function combineHalves(a: "win" | "lose" | "push", b: "win" | "lose" | "push"): SettleResult {
  if (a === b) return a;
  const set = new Set([a, b]);
  if (set.has("win") && set.has("push")) return "half-win";
  if (set.has("lose") && set.has("push")) return "half-lose";
  if (set.has("win") && set.has("lose")) return "push";
  return "push";
}

export function settleAsian(
  line: ParsedLine,
  homeScore: number,
  awayScore: number,
  pick: "home" | "away" | "over" | "under",
): { result: SettleResult; halves: Array<"win" | "lose" | "push">; note: string } {
  const halves = line.parts.map((part) => {
    if (line.market === "ou") {
      const total = homeScore + awayScore;
      const diff = pick === "under" ? part - total : total - part;
      return settleHalf(diff);
    }
    const margin = homeScore - awayScore;
    const adjusted = pick === "away" ? -margin - part : margin - part;
    // part is the handicap given to the home side when pick is home: home -0.5 means part=0.5? 
    // We store AH value as the line magnitude for the favorite convention used by parseCrownLine.
    // For settlement, home pick covers when (home-away) > line if home is giving the line.
    return settleHalf(adjusted);
  });

  // Recalculate AH properly below if needed.
  const result = halves.length === 1 ? halves[0] : combineHalves(halves[0], halves[1]);
  return {
    result,
    halves,
    note: halves.map((h, i) => `${line.parts[i]} ${resultLabel(h)}`).join(" · "),
  };
}

export function settleHandicap(
  homeLine: number,
  homeScore: number,
  awayScore: number,
  pick: "home" | "away",
): { result: SettleResult; halves: Array<"win" | "lose" | "push">; parts: number[] } {
  const parts = splitQuarter(homeLine);
  const halves = parts.map((part) => {
    const margin = homeScore - awayScore + part;
    const diff = pick === "home" ? margin : -margin;
    return settleHalf(diff);
  });
  const result = halves.length === 1 ? (halves[0] as SettleResult) : combineHalves(halves[0], halves[1]);
  return { result, halves, parts };
}

export function settleOverUnder(
  line: number,
  homeScore: number,
  awayScore: number,
  pick: "over" | "under",
): { result: SettleResult; halves: Array<"win" | "lose" | "push">; parts: number[] } {
  const parts = splitQuarter(line);
  const total = homeScore + awayScore;
  const halves = parts.map((part) => {
    const diff = pick === "over" ? total - part : part - total;
    return settleHalf(diff);
  });
  const result = halves.length === 1 ? (halves[0] as SettleResult) : combineHalves(halves[0], halves[1]);
  return { result, halves, parts };
}

export function resultLabel(result: SettleResult | "win" | "lose" | "push"): string {
  switch (result) {
    case "win":
      return "赢";
    case "lose":
      return "输";
    case "push":
      return "走水";
    case "half-win":
      return "半赢";
    case "half-lose":
      return "半输";
    default:
      return result;
  }
}

export function profitUnits(result: SettleResult, euOdds: number, stake = 1): number {
  if (!Number.isFinite(euOdds) || euOdds <= 1 || !Number.isFinite(stake) || stake <= 0) return 0;
  const hk = euOdds - 1;
  switch (result) {
    case "win":
      return roundOdds(stake * hk);
    case "half-win":
      return roundOdds((stake * hk) / 2);
    case "push":
      return 0;
    case "half-lose":
      return roundOdds(-stake / 2);
    case "lose":
      return roundOdds(-stake);
    default:
      return 0;
  }
}
