"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ahBoardLabel,
  formatLineNumber,
  formatOdds,
  impliedConfidence,
  lineJumpBadge,
  parseCrownLine,
  parseOddsInput,
  quarterSplitNote,
  resultLabel,
  settleHandicap,
  settleOverUnder,
} from "@/lib/odds";
import { ConfidenceStrip } from "@/components/ConfidenceStrip";
import { oddsTrendChanges, oddsTrendFlatLabel, oddsTrendSourceLabel, oddsTrendSummary, oddsTrendUnchanged, oddsTrendVisible, type CrownTrendKind } from "@/lib/crown-odds-trend";
import { moneyQuotePriced, preferPricedMoney, preferPricedSide, sideQuotePriced } from "@/lib/quote-price";
import { liveMarketFlag } from "@/lib/live-odds";
import type { CrownTrack, MarketBook, Match, OddsBookId, OddsFormat, OddsHistoryPoint, SideQuote, WatchEntry } from "@/lib/types";
import { telegramHaptic } from "@/lib/telegram";
import { safeFetchJson } from "@/lib/safe-fetch";

const BOOK_CHOICES: Array<[OddsBookId, string]> = [
  ["crown-bet365", "皇冠/Bet365"],
  ["bet365", "Bet365"],
  ["sbobet", "沙巴"],
  ["188bet", "188"],
  ["macauslot", "澳彩"],
];

type OddsPill = "ah" | "ou" | "ml" | "corner";

function signedLine(line: number | null | undefined): string {
  if (line == null || !Number.isFinite(line)) return "—";
  const body = formatLineNumber(line);
  if (line > 0) return `+${body}`;
  if (line < 0) return `-${body}`;
  return "0";
}

function waterClass(open: number | null | undefined, live: number | null | undefined): string {
  if (open == null || live == null || open === live) return "";
  return live > open ? "water-up" : "water-down";
}

function waterText(open: number | null | undefined, live: number | null | undefined, format: OddsFormat): string {
  const text = formatOdds(live ?? null, format);
  if (open == null || live == null || open === live || text === "—") return text;
  return live > open ? `${text}↑` : `${text}↓`;
}

function lineMoved(open: number | null | undefined, live: number | null | undefined): boolean {
  return open != null && live != null && open !== live;
}

function trendMark(open: number | null | undefined, live: number | null | undefined): string {
  if (open == null || live == null || Math.abs(open - live) < 0.05) return "";
  return live > open ? "↑" : "↓";
}

type MoveKind = "ah" | "ou" | "ml";

function moveValue(point: OddsHistoryPoint, kind: MoveKind): number | null {
  if (kind === "ah") return point.ahHome;
  if (kind === "ou") return point.ouOver;
  return point.mlHome;
}

function moveLine(point: OddsHistoryPoint, kind: MoveKind): string {
  if (kind === "ah") return point.ahLine == null ? "—" : signedLine(point.ahLine);
  if (kind === "ou") return point.ouLine == null ? "—" : formatLineNumber(point.ouLine);
  return "欧指";
}

function scoreText(point: OddsHistoryPoint): string {
  if (point.scoreHome == null || point.scoreAway == null) return "—";
  return `${point.scoreHome}-${point.scoreAway}`;
}

function OddsTrendChart({ points, kind }: { points: OddsHistoryPoint[]; kind: MoveKind }) {
  const values = points.map((point) => moveValue(point, kind));
  const known = values.filter((value): value is number => value != null && Number.isFinite(value));
  if (known.length < 2) return <p className="odds-note">暂无变盘记录</p>;
  const min = Math.min(...known);
  const max = Math.max(...known);
  const span = Math.max(0.08, max - min);
  const width = 320;
  const height = 112;
  const coords = values.map((value, index) => {
    const x = 8 + (index * (width - 16)) / Math.max(1, values.length - 1);
    const y = value == null ? null : 10 + ((max - value) / span) * (height - 24);
    return { x, y, value };
  });
  const path = coords.filter((item) => item.y != null).map((item, index) => `${index ? "L" : "M"}${item.x.toFixed(1)},${item.y!.toFixed(1)}`).join(" ");
  return (
    <svg className="odds-trend-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="指数走势">
      <path d={path} fill="none" stroke="currentColor" strokeWidth="2" />
      {coords.map((item, index) => item.y == null ? null : <circle key={`${item.x}-${index}`} cx={item.x} cy={item.y} r="2.4" />)}
      <text x="8" y={height - 2}>{known[0].toFixed(2)}</text>
      <text x={width - 8} y={height - 2} textAnchor="end">{known[known.length - 1].toFixed(2)}</text>
    </svg>
  );
}

function arrowClass(mark: string): string {
  return mark === "↑" ? "water-up" : mark === "↓" ? "water-down" : "";
}

function OddsTrendBoard({
  history,
  source,
  format,
  liveLabel,
}: {
  history: OddsHistoryPoint[];
  source: string;
  format: OddsFormat;
  liveLabel: string;
}) {
  const label = oddsTrendSourceLabel(source);
  if (!oddsTrendVisible(source, history) || !label) return null;
  return (
    <section className="crown-odds-trend" aria-label="盘口走势">
      <div className="crown-odds-trend-head">
        <b>盘口走势</b>
        <span>{label} · 初盘 → {liveLabel}</span>
      </div>
      <OddsTrendMarket title="亚盘" kind="ah" history={history} format={format} liveLabel={liveLabel} />
      <OddsTrendMarket title="大小球" kind="ou" history={history} format={format} liveLabel={liveLabel} />
    </section>
  );
}

function OddsTrendMarket({
  title,
  kind,
  history,
  format,
  liveLabel,
}: {
  title: string;
  kind: CrownTrendKind;
  history: OddsHistoryPoint[];
  format: OddsFormat;
  liveLabel: string;
}) {
  const summary = oddsTrendSummary(history, kind, format);
  if (!summary) return null;
  const changes = oddsTrendChanges(history, kind, format);
  return (
    <div className="crown-odds-market">
      <em>{title}</em>
      {oddsTrendUnchanged(history, kind) ? (
        <p className="odds-trend-summary">
          <span>{oddsTrendFlatLabel(liveLabel)}</span>
          <span>{summary.openLine} {summary.openLeft}/{summary.openRight}</span>
        </p>
      ) : (
        <p className="odds-trend-summary">
          <span>{summary.openMinute} {summary.openLine} {summary.openLeft}/{summary.openRight}</span>
          <span>→</span>
          <span>
            {summary.liveMinute || liveLabel}{" "}
            <b className={arrowClass(summary.lineArrow)}>{summary.liveLine}{summary.lineArrow}</b>{" "}
            <b className={arrowClass(summary.leftArrow)}>{summary.liveLeft}{summary.leftArrow}</b>
            /
            <b className={arrowClass(summary.rightArrow)}>{summary.liveRight}{summary.rightArrow}</b>
          </span>
        </p>
      )}
      {changes.length ? (
        <ol className="crown-odds-list">
          {changes.map((row) => (
            <li key={`${kind}-${row.key}`}>
              <span>{row.minute}</span>
              <b className={arrowClass(row.lineArrow)}>{row.line}{row.lineArrow}</b>
              <span className={arrowClass(row.leftArrow)}>{row.left}{row.leftArrow}</span>
              <span className={arrowClass(row.rightArrow)}>{row.right}{row.rightArrow}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

function isCrownBook(book: MarketBook | null | undefined): boolean {
  if (!book) return false;
  return book.source === "crown" || /皇冠/.test(`${book.provider} ${book.sourceLabel}`);
}

function hasCalcQuotes(book: MarketBook | null | undefined): boolean {
  if (!book) return false;
  return [book.ahOpen, book.ahLive, book.ouOpen, book.ouLive].some((quote) => (
    quote != null && (quote.line != null || quote.leftEu != null || quote.rightEu != null)
  ));
}

function fieldsFromSaved(crown: CrownTrack): CalcFields {
  return {
    initialAh: crown.initialAhLine || "",
    ahLine: crown.ahLine || "",
    ahHome: crown.ahHomeOdds || "",
    ahAway: crown.ahAwayOdds || "",
    initialOu: crown.initialOuLine || "",
    ouLine: crown.ouLine || "",
    ouOver: crown.ouOverOdds || "",
    ouUnder: crown.ouUnderOdds || "",
  };
}

function hasSavedCrown(crown?: CrownTrack): boolean {
  if (!crown) return false;
  return [crown.ahLine, crown.ahHomeOdds, crown.ahAwayOdds, crown.ouLine, crown.ouOverOdds, crown.ouUnderOdds, crown.initialAhLine, crown.initialOuLine]
    .some((value) => String(value || "").trim());
}

function lineField(line: number | null | undefined, signed: boolean): string {
  if (line == null || !Number.isFinite(line)) return "";
  return signed ? signedLine(line) : formatLineNumber(line);
}

function oddsField(eu: number | null | undefined, format: OddsFormat): string {
  if (eu == null || !Number.isFinite(eu)) return "";
  const text = formatOdds(eu, format);
  return text === "—" ? "" : text;
}

function formatNote(format: OddsFormat): string {
  if (format === "MY") return "当前按马来盘显示（负水为受热方/低水方，正水为赔付率）。水位↑为升、↓为降。";
  if (format === "EU") return "当前按欧洲盘显示。水位↑为升、↓为降。";
  return "当前按香港盘显示。香港盘 = 欧洲盘 − 1。水位↑为升、↓为降。";
}

type CalcFields = {
  initialAh: string;
  ahLine: string;
  ahHome: string;
  ahAway: string;
  initialOu: string;
  ouLine: string;
  ouOver: string;
  ouUnder: string;
};

function fieldsFromBook(book: MarketBook, format: OddsFormat): CalcFields {
  return {
    initialAh: lineField(book.ahOpen?.line, true),
    ahLine: lineField(book.ahLive?.line ?? book.ahOpen?.line, true),
    ahHome: oddsField(book.ahLive?.leftEu ?? book.ahOpen?.leftEu, format),
    ahAway: oddsField(book.ahLive?.rightEu ?? book.ahOpen?.rightEu, format),
    initialOu: lineField(book.ouOpen?.line, false),
    ouLine: lineField(book.ouLive?.line ?? book.ouOpen?.line, false),
    ouOver: oddsField(book.ouLive?.leftEu ?? book.ouOpen?.leftEu, format),
    ouUnder: oddsField(book.ouLive?.rightEu ?? book.ouOpen?.rightEu, format),
  };
}

function quoteLine(open: number | null | undefined, live: number | null | undefined, ah = false): string {
  const fmt = (line: number | null | undefined) => {
    if (line == null) return "—";
    if (!ah) return formatLineNumber(line);
    return line > 0 ? `+${formatLineNumber(line)}` : line < 0 ? `-${formatLineNumber(line)}` : "0";
  };
  if (open == null && live == null) return "";
  return `初 ${fmt(open)} → 即 ${fmt(live)}`;
}

function ConfidenceBar({ book }: { book: MarketBook | null }) {
  const live = impliedConfidence(book?.mlLive?.homeEu, book?.mlLive?.drawEu, book?.mlLive?.awayEu);
  const open = impliedConfidence(book?.mlOpen?.homeEu, book?.mlOpen?.drawEu, book?.mlOpen?.awayEu);
  const ahMove = quoteLine(book?.ahOpen?.line, book?.ahLive?.line ?? book?.ahOpen?.line, true);
  const ouMove = quoteLine(book?.ouOpen?.line, book?.ouLive?.line ?? book?.ouOpen?.line);
  if (!live && !ahMove && !ouMove) return null;
  const drawWidth = live?.drawPct ?? 0;
  const jumps = [
    lineJumpBadge(book?.ahOpen?.line, book?.ahLive?.line, "ah") ? `让球 ${lineJumpBadge(book?.ahOpen?.line, book?.ahLive?.line, "ah")}` : "",
    lineJumpBadge(book?.ouOpen?.line, book?.ouLive?.line, "ou") ? `大小 ${lineJumpBadge(book?.ouOpen?.line, book?.ouLive?.line, "ou")}` : "",
  ].filter(Boolean);
  return (
    <section className="odds-confidence odds-confidence-pin" aria-label="初盘到即时对照">
      <div className="odds-confidence-head">
        <b>初 → 即</b>
        <span>{live ? `返还率 ${live.payoutPct.toFixed(1)}%` : "返还率 —"}</span>
      </div>
      {ahMove || ouMove ? (
        <div className="odds-open-live-strip">
          {ahMove ? <span>让球 {ahMove}</span> : null}
          {ouMove ? <span>大小 {ouMove}</span> : null}
        </div>
      ) : null}
      {jumps.length ? (
        <div className="line-jump-row">
          {jumps.map((jump) => <em key={jump} className={jump.includes("升盘") ? "line-jump up" : "line-jump down"}>{jump}</em>)}
        </div>
      ) : null}
      {live ? <>
      <div className="odds-confidence-bar" role="img" aria-label={`主胜 ${live.homePct.toFixed(1)}%，平局 ${live.drawPct == null ? "—" : `${live.drawPct.toFixed(1)}%`}，客胜 ${live.awayPct.toFixed(1)}%`}>
        <i className="home" style={{ width: `${live.homePct}%` }} />
        {live.drawPct != null ? <i className="draw" style={{ width: `${drawWidth}%` }} /> : null}
        <i className="away" style={{ width: `${live.awayPct}%` }} />
      </div>
      <div className="odds-confidence-legend">
        <span className="home">主胜 {live.homePct.toFixed(1)}%{open ? <em className={trendMark(open.homePct, live.homePct) === "↑" ? "up" : trendMark(open.homePct, live.homePct) === "↓" ? "down" : ""}>{open.homePct.toFixed(1)}→{live.homePct.toFixed(1)}{trendMark(open.homePct, live.homePct)}</em> : null}</span>
        {live.drawPct != null ? <span className="draw">平局 {live.drawPct.toFixed(1)}%{open?.drawPct != null ? <em className={trendMark(open.drawPct, live.drawPct) === "↑" ? "up" : trendMark(open.drawPct, live.drawPct) === "↓" ? "down" : ""}>{open.drawPct.toFixed(1)}→{live.drawPct.toFixed(1)}{trendMark(open.drawPct, live.drawPct)}</em> : null}</span> : null}
        <span className="away">客胜 {live.awayPct.toFixed(1)}%{open ? <em className={trendMark(open.awayPct, live.awayPct) === "↑" ? "up" : trendMark(open.awayPct, live.awayPct) === "↓" ? "down" : ""}>{open.awayPct.toFixed(1)}→{live.awayPct.toFixed(1)}{trendMark(open.awayPct, live.awayPct)}</em> : null}</span>
      </div>
      </> : null}
    </section>
  );
}

function handicapSummary(line: number): string {
  const label = ahBoardLabel(line).replace(/^受/, "");
  if (line > 0) return `受 ${label}`;
  return `让 ${label}`;
}

export function listMarketText(match: Match, crown?: CrownTrack): string {
  if (crown && (crown.ahLine || crown.ouLine)) {
    const ah = crown.ahLine ? parseCrownLine(crown.ahLine) : null;
    const ouRaw = crown.ouLine.trim();
    const ou = ouRaw ? parseCrownLine(/^[大小]/.test(ouRaw) ? ouRaw : `大${ouRaw}`) : null;
    const ahText = ah
      ? (crown.ahLine.startsWith("受") || crown.ahLine.startsWith("+") ? `受 ${ahBoardLabel(Math.abs(ah.value))}` : handicapSummary(ah.value === 0 ? 0 : -Math.abs(ah.value)))
      : "";
    const ouText = ou ? `大 ${formatLineNumber(ou.value)}` : "";
    return [ahText, ouText].filter(Boolean).join(" · ");
  }
  const liveMatch = match.state === "in";
  const ah = liveMatch ? match.market?.ahLive?.line : (match.market?.ahLive?.line ?? match.referenceLine?.handicap);
  const ou = liveMatch ? match.market?.ouLive?.line : (match.market?.ouLive?.line ?? match.referenceLine?.overUnder);
  if (ah == null && ou == null) return "";
  return [ah == null ? "" : handicapSummary(ah), ou == null ? "" : `大 ${formatLineNumber(ou)}`].filter(Boolean).join(" · ");
}

function QuoteCells({
  quote,
  open,
  format,
  kind,
}: {
  quote: SideQuote | null | undefined;
  open: SideQuote | null | undefined;
  format: OddsFormat;
  kind: "ah" | "ou";
}) {
  const priced = preferPricedSide(quote, open);
  if (!priced) {
    return <><span>—</span><span>—</span><span>—</span></>;
  }
  quote = priced;
  const line = kind === "ah" ? ahBoardLabel(quote.line) : quote.line == null ? "—" : formatLineNumber(quote.line);
  return (
    <>
      <span className={waterClass(open?.leftEu, quote.leftEu)}>{waterText(open?.leftEu, quote.leftEu, format)}</span>
      <span className={lineMoved(open?.line, quote.line) ? "line-moved" : ""}>{line}</span>
      <span className={waterClass(open?.rightEu, quote.rightEu)}>{waterText(open?.rightEu, quote.rightEu, format)}</span>
    </>
  );
}

export function OddsBoard({
  match,
  crown,
  oddsFormat,
  oddsBook = "crown-bet365",
  betsToken = "",
  onBookChange,
  onSaveCrown,
  onLog,
}: {
  match: Match;
  crown?: CrownTrack;
  oddsFormat: OddsFormat;
  oddsBook?: OddsBookId;
  betsToken?: string;
  onBookChange?: (book: OddsBookId) => void;
  onSaveCrown: (track: CrownTrack) => void;
  onLog: (entry: WatchEntry) => void;
}) {
  const [format, setFormat] = useState<OddsFormat>(oddsFormat);
  const [bookChoice, setBookChoice] = useState<OddsBookId>(oddsBook);
  const [pill, setPill] = useState<OddsPill>("ah");
  const [picked, setPicked] = useState<MarketBook | null>(null);
  const [books, setBooks] = useState<MarketBook[]>([]);
  const [bookNote, setBookNote] = useState("");
  const [calcOpen, setCalcOpen] = useState(false);
  const [historyBook, setHistoryBook] = useState<MarketBook | null>(null);
  const [history, setHistory] = useState<OddsHistoryPoint[]>([]);
  const [historyPayout, setHistoryPayout] = useState<number | null>(null);
  const [historyNote, setHistoryNote] = useState("");
  const [oddsView, setOddsView] = useState<"board" | "move">("board");
  const [moveKind, setMoveKind] = useState<MoveKind>("ah");
  const [moveHistory, setMoveHistory] = useState<OddsHistoryPoint[]>([]);
  const [moveNote, setMoveNote] = useState("");
  const [trendHistory, setTrendHistory] = useState<OddsHistoryPoint[]>([]);
  const [trendSource, setTrendSource] = useState("");
  const book = picked || match.market || null;
  const rows = books.length ? books : book ? [book] : [];

  useEffect(() => {
    let cancelled = false;
    const headers: Record<string, string> = {};
    if (betsToken.trim()) headers["x-betsapi-token"] = betsToken.trim();
    const load = (attempt: number) => {
      fetch(`/api/odds?id=${encodeURIComponent(match.id)}&book=${encodeURIComponent(bookChoice)}&date=${encodeURIComponent(match.singaporeDate || "")}`, { cache: "no-store", headers })
        .then(async (res) => {
          const json = await res.json().catch(() => ({}));
          if (cancelled) return;
          if ((res.status === 429 || !res.ok) && attempt < 3) {
            window.setTimeout(() => load(attempt + 1), 900 * (attempt + 1));
            return;
          }
          setBooks(Array.isArray(json.books) ? json.books as MarketBook[] : []);
          if (json.book) {
            setPicked(json.book as MarketBook);
            setBookNote("");
          } else {
            setPicked(null);
            setBookNote(json.reason || json.error || "");
          }
        })
        .catch(() => {
          if (!cancelled && attempt < 3) window.setTimeout(() => load(attempt + 1), 900 * (attempt + 1));
          else if (!cancelled) setBookNote("盘口切换暂时失败，仍显示已有盘口");
        });
    };
    load(0);
    return () => {
      cancelled = true;
    };
  }, [match.id, match.singaporeDate, bookChoice, betsToken]);

  useEffect(() => {
    if (oddsView !== "move") return;
    let cancelled = false;
    const rawSource = (book?.source || "").trim().toLowerCase();
    const source = ["crown", "singbet", "bet365", "sbobet", "188bet", "macauslot"].includes(rawSource)
      ? (rawSource === "singbet" ? "crown" : rawSource)
      : bookChoice === "crown-bet365" ? "bet365" : bookChoice;
    const headers: Record<string, string> = {};
    if (betsToken.trim()) headers["x-betsapi-token"] = betsToken.trim();
    setMoveNote("正在读取变盘记录…");
    safeFetchJson<{ history?: OddsHistoryPoint[]; historyNote?: string }>(`/api/odds?id=${encodeURIComponent(match.id)}&book=${encodeURIComponent(bookChoice)}&date=${encodeURIComponent(match.singaporeDate || "")}&history=1&source=${encodeURIComponent(source)}`, { cache: "no-store", headers }, "变盘记录暂时无法读取")
      .then((json) => {
        if (cancelled) return;
        const rows = Array.isArray(json.history) ? json.history : [];
        setMoveHistory(rows);
        setMoveNote(rows.length ? (json.historyNote || "") : (json.historyNote || "暂无变盘记录"));
      })
      .catch(() => {
        if (!cancelled) {
          setMoveHistory([]);
          setMoveNote("暂无变盘记录");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [oddsView, match.id, match.singaporeDate, bookChoice, betsToken, book?.source]);

  useEffect(() => {
    let cancelled = false;
    const headers: Record<string, string> = {};
    if (betsToken.trim()) headers["x-betsapi-token"] = betsToken.trim();
    setTrendHistory([]);
    setTrendSource("");
    const load = (attempt: number) => {
      safeFetchJson<{ history?: OddsHistoryPoint[]; source?: string }>(
        `/api/odds?id=${encodeURIComponent(match.id)}&book=crown-bet365&date=${encodeURIComponent(match.singaporeDate || "")}&history=1&trend=1`,
        { cache: "no-store", headers },
        "盘口走势暂时无法读取",
      )
        .then((json) => {
          if (cancelled) return;
          const source = typeof json.source === "string" ? json.source : "";
          const rows = Array.isArray(json.history) ? json.history : [];
          if (!rows.length && attempt < 2) {
            window.setTimeout(() => load(attempt + 1), attempt === 0 ? 700 : 1800);
            return;
          }
          if (!rows.length) return;
          setTrendSource(source);
          setTrendHistory(rows);
        })
        .catch(() => {
          if (cancelled) return;
          if (attempt < 2) window.setTimeout(() => load(attempt + 1), attempt === 0 ? 700 : 1800);
        });
    };
    load(0);
    return () => {
      cancelled = true;
    };
  }, [match.id, match.singaporeDate, betsToken]);

  const savedCrown = hasSavedCrown(crown);
  const [ahLine, setAhLine] = useState(crown?.ahLine || "");
  const [ahHome, setAhHome] = useState(crown?.ahHomeOdds || "");
  const [ahAway, setAhAway] = useState(crown?.ahAwayOdds || "");
  const [ouLine, setOuLine] = useState(crown?.ouLine || "");
  const [ouOver, setOuOver] = useState(crown?.ouOverOdds || "");
  const [ouUnder, setOuUnder] = useState(crown?.ouUnderOdds || "");
  const [initialAh, setInitialAh] = useState(crown?.initialAhLine || "");
  const [initialOu, setInitialOu] = useState(crown?.initialOuLine || "");
  const [market, setMarket] = useState("");
  const [syncKind, setSyncKind] = useState<"saved" | "crown" | "bets" | "public" | "">(savedCrown ? "saved" : "");
  const [lock, setLock] = useState<"none" | "saved" | "manual">(savedCrown ? "saved" : "none");
  const [preferApi, setPreferApi] = useState(false);
  const crownBook = [books.find((item) => isCrownBook(item) && hasCalcQuotes(item)), isCrownBook(picked) && hasCalcQuotes(picked) ? picked : null, isCrownBook(match.market) && hasCalcQuotes(match.market) ? match.market || null : null].find(Boolean) || null;
  const betsBook = crownBook ? null : [books.find((item) => item.source === "bet365" && hasCalcQuotes(item)), books.find((item) => hasCalcQuotes(item) && !isCrownBook(item)), picked && hasCalcQuotes(picked) && !isCrownBook(picked) ? picked : null].find(Boolean) || null;
  const publicBook = crownBook || betsBook ? null : (hasCalcQuotes(match.market) ? match.market || null : null);
  const syncBook = crownBook || betsBook || publicBook;
  const homeScore = Number.isFinite(match.home.score) ? Number(match.home.score) : 0;
  const awayScore = Number.isFinite(match.away.score) ? Number(match.away.score) : 0;
  const homeHandicap = (() => {
    const parsed = parseCrownLine(ahLine);
    if (!parsed || parsed.market !== "ah") return null;
    if (ahLine.startsWith("受") || ahLine.startsWith("+")) return Math.abs(parsed.value);
    if (parsed.value === 0) return 0;
    return -Math.abs(parsed.value);
  })();
  const ouParsed = ouLine ? parseCrownLine(ouLine.startsWith("大") || ouLine.startsWith("小") ? ouLine : `大${ouLine}`) : null;
  const ahSettle = homeHandicap == null || match.state === "pre" ? null : settleHandicap(homeHandicap, homeScore, awayScore, "home");
  const ouSettle = ouParsed && match.state !== "pre" ? settleOverUnder(ouParsed.value, homeScore, awayScore, ouLine.startsWith("小") ? "under" : "over") : null;
  const formatLabel = format === "HK" ? "香港盘" : format === "MY" ? "马来盘" : "欧洲盘";

  const applyFields = (fields: CalcFields) => {
    setInitialAh(fields.initialAh);
    setAhLine(fields.ahLine);
    setAhHome(fields.ahHome);
    setAhAway(fields.ahAway);
    setInitialOu(fields.initialOu);
    setOuLine(fields.ouLine);
    setOuOver(fields.ouOver);
    setOuUnder(fields.ouUnder);
  };

  const syncLatest = () => {
    if (!syncBook) return;
    applyFields(fieldsFromBook(syncBook, format));
    setPreferApi(true);
    setLock("none");
    setSyncKind(crownBook ? "crown" : betsBook ? "bets" : "public");
  };

  useEffect(() => {
    if (lock !== "none") return;
    if (!preferApi && hasSavedCrown(crown) && crown) {
      applyFields(fieldsFromSaved(crown));
      setLock("saved");
      setSyncKind("saved");
      return;
    }
    if (!syncBook) return;
    applyFields(fieldsFromBook(syncBook, format));
    setSyncKind(crownBook ? "crown" : betsBook ? "bets" : "public");
  }, [lock, preferApi, crown, syncBook, crownBook, betsBook, format]);

  const consensus = useMemo(() => {
    if (rows.length < 2) return null;
    if (pill === "ah") {
      const lives = rows.map((item) => item.ahLive?.line).filter((line): line is number => line != null);
      if (!lives.length) return null;
      const avg = lives.reduce((sum, line) => sum + line, 0) / lives.length;
      return `让球共识 ${signedLine(avg)} · ${lives.length} 家`;
    }
    if (pill === "ou") {
      const lives = rows.map((item) => item.ouLive?.line).filter((line): line is number => line != null);
      if (!lives.length) return null;
      const avg = lives.reduce((sum, line) => sum + line, 0) / lives.length;
      return `大小共识 ${formatLineNumber(avg)} · ${lives.length} 家`;
    }
    if (pill === "ml") {
      const homes = rows.map((item) => item.mlLive?.homeEu).filter((value): value is number => value != null);
      if (!homes.length) return null;
      const avg = homes.reduce((sum, value) => sum + value, 0) / homes.length;
      return `主胜欧指均值 ${avg.toFixed(2)} · ${homes.length} 家`;
    }
    return null;
  }, [pill, rows]);

  return (
    <div className="odds-board odds-clean">
      <ConfidenceStrip books={books} book={book} match={match} />
      <div className="odds-view-switch" role="tablist" aria-label="指数视图">
        <button className={oddsView === "board" ? "on" : ""} onClick={() => setOddsView("board")}>盘口</button>
        <button className={oddsView === "move" ? "on" : ""} onClick={() => setOddsView("move")}>指数变化</button>
      </div>

      {oddsView === "move" ? (
        <section className="odds-move-panel" aria-label="指数变化">
          <div className="odds-pills" role="tablist" aria-label="变盘玩法">
            {([
              ["ah", "让球"],
              ["ou", "大小"],
              ["ml", "欧指"],
            ] as const).map(([id, label]) => (
              <button key={id} className={moveKind === id ? "on" : ""} onClick={() => setMoveKind(id)}>{label}</button>
            ))}
          </div>
          {match.state === "post" ? (
            <p className="odds-close-line">
              终盘 {moveKind === "ml"
                ? `${formatOdds(book?.mlLive?.homeEu ?? null, format)} / ${formatOdds(book?.mlLive?.drawEu ?? null, format)} / ${formatOdds(book?.mlLive?.awayEu ?? null, format)}`
                : `${moveKind === "ah" ? signedLine(book?.ahLive?.line ?? book?.ahOpen?.line) : formatLineNumber(book?.ouLive?.line ?? book?.ouOpen?.line ?? 0)} · ${formatOdds((moveKind === "ah" ? book?.ahLive?.leftEu : book?.ouLive?.leftEu) ?? null, format)} / ${formatOdds((moveKind === "ah" ? book?.ahLive?.rightEu : book?.ouLive?.rightEu) ?? null, format)}`}
            </p>
          ) : null}
          {moveNote ? <p className="odds-note">{moveNote}</p> : null}
          {moveHistory.length ? (
            <>
              <OddsTrendChart points={moveHistory} kind={moveKind} />
              <ol className="odds-move-list">
                {moveHistory.map((point, index) => {
                  const prev = moveHistory[index - 1];
                  const current = moveValue(point, moveKind);
                  const before = prev ? moveValue(prev, moveKind) : null;
                  return (
                    <li key={`${point.at}-${point.minute}-${index}`}>
                      <em>{point.minute}</em>
                      <span>{scoreText(point)}</span>
                      <span>{moveLine(point, moveKind)} · {formatOdds(current, format)}</span>
                      <b className={waterClass(before, current)}>{trendMark(before, current) || "·"}</b>
                    </li>
                  );
                })}
              </ol>
            </>
          ) : moveNote ? null : <p className="empty-detail">暂无变盘记录</p>}
        </section>
      ) : null}

      <OddsTrendBoard history={trendHistory} source={trendSource} format={format} liveLabel={match.state === "post" ? "终盘" : "即时"} />

      {oddsView === "board" ? (
      <>
      <div className="odds-pills" role="tablist" aria-label="指数玩法">
        {([
          ["ah", "让球"],
          ["ou", "总进球"],
          ["ml", "欧指"],
          ["corner", "角球"],
        ] as const).map(([id, label]) => (
          <button key={id} className={pill === id ? "on" : ""} onClick={() => setPill(id)}>{label}</button>
        ))}
      </div>

      <div className="odds-toolbar">
        <div className="book-switch slim" role="tablist" aria-label="盘口来源">
          {BOOK_CHOICES.map(([id, label]) => (
            <button
              key={id}
              className={bookChoice === id ? "on" : ""}
              onClick={() => {
                setBookChoice(id);
                onBookChange?.(id);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          className="odds-format-btn"
          onClick={() => {
            telegramHaptic("selection");
            setFormat((current) => current === "HK" ? "MY" : current === "MY" ? "EU" : "HK");
          }}
        >
          {format === "HK" ? "香港盘" : format === "MY" ? "马来盘" : "欧洲盘"}
        </button>
      </div>

      {bookNote ? <p className="odds-note">{bookNote}</p> : null}
      {!books.length ? <p className="odds-note">未配置多家机构盘口时，仅显示 1 个公开来源。不会补造水位。</p> : null}

      {pill === "corner" ? (
        rows.some((item) => sideQuotePriced(item.cornerOpen) || sideQuotePriced(item.cornerLive)) ? (
          <div className="odds-table-wrap">
            <table className="odds-grid">
              <thead>
                <tr>
                  <th>机构</th>
                  <th colSpan={3}>初值</th>
                  <th colSpan={3}>{match.state === "post" ? "终盘" : "即时"}</th>
                </tr>
                <tr className="subhead">
                  <th />
                  <th>{rows.some((item) => item.cornerKind === "ah") ? "主水" : "大水"}</th>
                  <th>盘口</th>
                  <th>{rows.some((item) => item.cornerKind === "ah") ? "客水" : "小水"}</th>
                  <th>{rows.some((item) => item.cornerKind === "ah") ? "主水" : "大水"}</th>
                  <th>盘口</th>
                  <th>{rows.some((item) => item.cornerKind === "ah") ? "客水" : "小水"}</th>
                </tr>
              </thead>
              <tbody>
                {rows.filter((item) => sideQuotePriced(item.cornerOpen) || sideQuotePriced(item.cornerLive)).map((item) => (
                  <tr key={`${item.source}-${item.provider}-corner`} className="book-row">
                    <td className="book-name">{item.provider || item.sourceLabel}</td>
                    <td colSpan={3} className="quote-pack">
                      <QuoteCells quote={preferPricedSide(item.cornerOpen, null)} open={null} format={format} kind={item.cornerKind === "ah" ? "ah" : "ou"} />
                    </td>
                    <td colSpan={3} className={`quote-pack${liveMarketFlag(item, match, "corner") ? " odds-stale" : ""}`}>
                      <QuoteCells quote={match.state === "in" ? preferPricedSide(item.cornerLive, null) : preferPricedSide(item.cornerLive, item.cornerOpen)} open={preferPricedSide(item.cornerOpen, null)} format={format} kind={item.cornerKind === "ah" ? "ah" : "ou"} />
                      {liveMarketFlag(item, match, "corner") ? <em className="odds-flag">{liveMarketFlag(item, match, "corner")}</em> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty-detail">暂无公开角球盘口。有真实角球水位时才会显示。</p>
        )
      ) : rows.some((item) => pill === "ml" ? (moneyQuotePriced(item.mlOpen) || moneyQuotePriced(item.mlLive)) : pill === "ah" ? (sideQuotePriced(item.ahOpen) || sideQuotePriced(item.ahLive)) : (sideQuotePriced(item.ouOpen) || sideQuotePriced(item.ouLive))) ? (
        <div className="odds-table-wrap">
          <table className="odds-grid">
            <thead>
              <tr>
                <th>机构</th>
                <th colSpan={3}>初值</th>
                <th colSpan={3}>{match.state === "post" ? "终盘" : "即时"}</th>
              </tr>
              <tr className="subhead">
                <th />
                <th>{pill === "ml" ? "主" : "主水"}</th>
                <th>{pill === "ml" ? "平" : "盘口"}</th>
                <th>{pill === "ml" ? "客" : "客水"}</th>
                <th>{pill === "ml" ? "主" : "主水"}</th>
                <th>{pill === "ml" ? "平" : "盘口"}</th>
                <th>{pill === "ml" ? "客" : "客水"}</th>
              </tr>
            </thead>
            <tbody>
              {rows.filter((item) => pill === "ml" ? (moneyQuotePriced(item.mlOpen) || moneyQuotePriced(item.mlLive)) : pill === "ah" ? (sideQuotePriced(item.ahOpen) || sideQuotePriced(item.ahLive)) : (sideQuotePriced(item.ouOpen) || sideQuotePriced(item.ouLive))).map((item) => (
                <tr
                  key={`${item.source}-${item.provider}`}
                  className="book-row"
                  onClick={() => {
                    setHistoryBook(item);
                    setHistory([]);
                    setHistoryPayout(impliedConfidence(item.mlLive?.homeEu, item.mlLive?.drawEu, item.mlLive?.awayEu)?.payoutPct ?? null);
                    setHistoryNote("正在读取变盘记录…");
                    const headers: Record<string, string> = {};
                    if (betsToken.trim()) headers["x-betsapi-token"] = betsToken.trim();
                    safeFetchJson<{ history?: OddsHistoryPoint[]; payoutPct?: number }>(`/api/odds?id=${encodeURIComponent(match.id)}&book=${encodeURIComponent(bookChoice)}&date=${encodeURIComponent(match.singaporeDate || "")}&history=1&source=${encodeURIComponent(item.source)}`, { cache: "no-store", headers }, "变盘记录暂时无法读取")
                      .then((json) => {
                        setHistory(Array.isArray(json.history) ? json.history : []);
                        if (typeof json.payoutPct === "number") setHistoryPayout(json.payoutPct);
                        setHistoryNote(Array.isArray(json.history) && json.history.length ? "" : "暂无变盘记录");
                      })
                      .catch(() => setHistoryNote("变盘记录暂时无法读取"));
                  }}
                >
                  <td className="book-name">{item.provider || item.sourceLabel}</td>
                  {pill === "ml" ? (
                    <>
                      <td>{formatOdds(preferPricedMoney(item.mlOpen, null)?.homeEu ?? null, format)}</td>
                      <td>{formatOdds(preferPricedMoney(item.mlOpen, null)?.drawEu ?? null, format)}</td>
                      <td>{formatOdds(preferPricedMoney(item.mlOpen, null)?.awayEu ?? null, format)}</td>
                      <td className={`${waterClass(item.mlOpen?.homeEu, (match.state === "in" ? item.mlLive : preferPricedMoney(item.mlLive, item.mlOpen))?.homeEu)}${liveMarketFlag(item, match, "ml") ? " odds-stale" : ""}`}>{waterText(item.mlOpen?.homeEu, (match.state === "in" ? item.mlLive : preferPricedMoney(item.mlLive, item.mlOpen))?.homeEu ?? null, format)}{liveMarketFlag(item, match, "ml") ? <em className="odds-flag">{liveMarketFlag(item, match, "ml")}</em> : null}</td>
                      <td className={`${waterClass(item.mlOpen?.drawEu, (match.state === "in" ? item.mlLive : preferPricedMoney(item.mlLive, item.mlOpen))?.drawEu)}${liveMarketFlag(item, match, "ml") ? " odds-stale" : ""}`}>{waterText(item.mlOpen?.drawEu, (match.state === "in" ? item.mlLive : preferPricedMoney(item.mlLive, item.mlOpen))?.drawEu ?? null, format)}</td>
                      <td className={`${waterClass(item.mlOpen?.awayEu, (match.state === "in" ? item.mlLive : preferPricedMoney(item.mlLive, item.mlOpen))?.awayEu)}${liveMarketFlag(item, match, "ml") ? " odds-stale" : ""}`}>{waterText(item.mlOpen?.awayEu, (match.state === "in" ? item.mlLive : preferPricedMoney(item.mlLive, item.mlOpen))?.awayEu ?? null, format)}</td>
                    </>
                  ) : (
                    <>
                      <td colSpan={3} className="quote-pack">
                        <QuoteCells quote={preferPricedSide(pill === "ah" ? item.ahOpen : item.ouOpen, null)} open={null} format={format} kind={pill === "ah" ? "ah" : "ou"} />
                      </td>
                      <td colSpan={3} className={`quote-pack${liveMarketFlag(item, match, pill === "ah" ? "ah" : "ou") ? " odds-stale" : ""}`}>
                        <QuoteCells
                          quote={match.state === "in" ? preferPricedSide(pill === "ah" ? item.ahLive : item.ouLive, null) : preferPricedSide(pill === "ah" ? item.ahLive : item.ouLive, pill === "ah" ? item.ahOpen : item.ouOpen)}
                          open={preferPricedSide(pill === "ah" ? item.ahOpen : item.ouOpen, null)}
                          format={format}
                          kind={pill === "ah" ? "ah" : "ou"}
                        />
                        {liveMarketFlag(item, match, pill === "ah" ? "ah" : "ou") ? <em className="odds-flag">{liveMarketFlag(item, match, pill === "ah" ? "ah" : "ou")}</em> : null}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {consensus ? <p className="odds-consensus">{consensus}</p> : null}
          {pill === "ah" && quarterSplitNote(book?.ahLive?.line ?? book?.ahOpen?.line ?? match.referenceLine?.handicap) ? (
            <p className="odds-note">{quarterSplitNote(book?.ahLive?.line ?? book?.ahOpen?.line ?? match.referenceLine?.handicap)}</p>
          ) : null}
        </div>
      ) : (
        <p className="empty-detail">本场暂无公开盘口。有真实皇冠或公开盘口时才会显示，不会补造水位。</p>
      )}
      <p className="odds-note">{formatNote(format)}</p>
      {historyBook ? (
        <div className="sheet-mask odds-history-mask" onClick={() => setHistoryBook(null)}>
          <div className="sheet odds-history-sheet" onClick={(event) => event.stopPropagation()}>
            <div className="odds-history-head">
              <b>{historyBook.provider || historyBook.sourceLabel}</b>
              <span>返还率 {historyPayout == null ? "—" : `${historyPayout.toFixed(1)}%`}</span>
              <button className="ghost" onClick={() => setHistoryBook(null)}>关闭</button>
            </div>
            {historyNote ? <p className="odds-note">{historyNote}</p> : null}
            <ol className="odds-history-list">
              {history.map((point, index) => {
                const prev = history[index - 1];
                return (
                  <li key={`${point.at}-${point.minute}`}>
                    <em>{point.minute}</em>
                    <div>
                      <span>让 {point.ahLine == null ? "—" : signedLine(point.ahLine)} · {formatOdds(point.ahHome, format)} / {formatOdds(point.ahAway, format)}</span>
                      <span className={waterClass(prev?.ahHome, point.ahHome)}>{trendMark(prev?.ahHome, point.ahHome)}</span>
                    </div>
                    <div>
                      <span>大小 {point.ouLine == null ? "—" : formatLineNumber(point.ouLine)} · {formatOdds(point.ouOver, format)} / {formatOdds(point.ouUnder, format)}</span>
                      <span className={waterClass(prev?.ouOver, point.ouOver)}>{trendMark(prev?.ouOver, point.ouOver)}</span>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      ) : null}

      </>
      ) : null}

      <button className="calc-toggle" onClick={() => setCalcOpen((open) => !open)}>
        {calcOpen ? "收起四分之一盘核算器 ▴" : "展开四分之一盘核算器 ▾"}
      </button>
      {calcOpen && (
        <div className="calc-drawer">
          <p className="muted">0.25 / 0.75 / 1.25 会拆成半赢、半输或走水。只核算真实盘口或你保存的水位。</p>
          <div className="calc-sync-row">
            {syncKind === "crown" ? <span className="calc-badge">已同步皇冠实时水位</span> : null}
            {syncKind === "bets" ? <span className="calc-badge">{`已同步 ${betsBook?.source === "bet365" ? "Bet365" : betsBook?.sourceLabel || "Bet365"} 实时水位`}</span> : null}
            {syncKind === "public" ? <span className="calc-badge">已预填公开盘口参考（配置 BETSAPI_TOKEN 后自动切换皇冠真实水位）</span> : null}
            {syncKind === "saved" ? <span className="calc-badge">已保留本场手动保存的水位</span> : null}
            {syncBook ? <button className="ghost" onClick={syncLatest}>一键同步最新水位</button> : null}
          </div>
          <div className="grid2">
            <div className="field"><label>初盘让球</label><input value={initialAh} onChange={(e) => { setLock("manual"); setInitialAh(e.target.value); }} placeholder="未记录" /></div>
            <div className="field"><label>即时让球</label><input value={ahLine} onChange={(e) => { setLock("manual"); setAhLine(e.target.value); }} placeholder="未记录" /></div>
            <div className="field"><label>主队水位</label><input value={ahHome} onChange={(e) => { setLock("manual"); setAhHome(e.target.value); }} placeholder="未记录" /></div>
            <div className="field"><label>客队水位</label><input value={ahAway} onChange={(e) => { setLock("manual"); setAhAway(e.target.value); }} placeholder="未记录" /></div>
            <div className="field"><label>初盘大小</label><input value={initialOu} onChange={(e) => { setLock("manual"); setInitialOu(e.target.value); }} placeholder="未记录" /></div>
            <div className="field"><label>即时大小</label><input value={ouLine} onChange={(e) => { setLock("manual"); setOuLine(e.target.value); }} placeholder="未记录" /></div>
            <div className="field"><label>大球水位</label><input value={ouOver} onChange={(e) => { setLock("manual"); setOuOver(e.target.value); }} placeholder="未记录" /></div>
            <div className="field"><label>小球水位</label><input value={ouUnder} onChange={(e) => { setLock("manual"); setOuUnder(e.target.value); }} placeholder="未记录" /></div>
          </div>
          {ahHome && parseOddsInput(ahHome, format) ? <p>主队水位已按{formatLabel}读取。</p> : null}
          {ahSettle && <p>若按当前比分结算主队让球：<b>{resultLabel(ahSettle.result)}</b>（{ahSettle.parts.join(" / ")}）</p>}
          {ouSettle && <p>若按当前比分结算大小：<b>{resultLabel(ouSettle.result)}</b>（{ouSettle.parts.join(" / ")}）</p>}
          <button className="primary" onClick={() => {
            onSaveCrown({
              matchId: match.id,
              ahLine,
              ahHomeOdds: ahHome,
              ahAwayOdds: ahAway,
              ouLine,
              ouOverOdds: ouOver,
              ouUnderOdds: ouUnder,
              initialAhLine: initialAh,
              initialOuLine: initialOu,
              updatedAt: new Date().toISOString(),
            });
            setPreferApi(false);
            setLock("saved");
            setSyncKind("saved");
          }}>保存本场皇冠盘口</button>
          <div className="field"><label>记入盯盘</label><input value={market} onChange={(e) => setMarket(e.target.value)} placeholder="例如 -0.5" /></div>
          <button className="primary" onClick={() => onLog({
            id: `${Date.now()}`,
            matchId: match.id,
            matchLabel: `${match.home.nameZh} vs ${match.away.nameZh}`,
            market: market || ahLine || "未填盘口",
            odds: ahHome,
            stake: "1",
            result: "pending",
            note: "",
            createdAt: new Date().toISOString(),
          })}>加入盯盘记录</button>
        </div>
      )}
    </div>
  );
}
