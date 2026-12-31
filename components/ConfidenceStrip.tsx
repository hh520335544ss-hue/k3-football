"use client";

import { multiBookConfidence, type BookConfidence } from "@/lib/odds";
import { liveMarketFlag } from "@/lib/live-odds";
import type { MarketBook, Match } from "@/lib/types";

function trend(open: number | null, live: number): string {
  if (open == null || open === live) return "";
  const delta = live - open;
  const arrow = delta > 0 ? "↑" : "↓";
  return `${arrow}${Math.abs(delta)}`;
}

function trendClass(open: number | null, live: number): string {
  if (open == null || open === live) return "";
  return live > open ? "up" : "down";
}

export function confidenceFrom(books: MarketBook[] | null | undefined, match?: Pick<Match, "market"> | null, book?: MarketBook | null): BookConfidence | null {
  return multiBookConfidence(books && books.length ? books : book ? [book] : null, match?.market || book || null);
}

export function ConfidenceStrip({
  books,
  book,
  match,
  compact = false,
}: {
  books?: MarketBook[] | null;
  book?: MarketBook | null;
  match?: Pick<Match, "market" | "state" | "kickoff"> | null;
  compact?: boolean;
}) {
  const flag = liveMarketFlag(book || match?.market, match || { state: "pre", kickoff: "" }, "ml");
  if (flag) {
    return (
      <div className={`confidence-strip odds-stale${compact ? " compact" : ""}`} aria-label={`欧指${flag}，不作为即时盘`}>
        <div className="confidence-strip-head">
          <b>多机构信心</b>
          <span className="odds-flag">{flag}</span>
        </div>
        <p>即时欧指{flag}，不作为当前盘口</p>
      </div>
    );
  }
  const view = confidenceFrom(books, match, book);
  if (!view) return null;
  const label = view.source === "books" ? `多机构 ${view.books} 家` : "参考欧指";
  return (
    <div className={`confidence-strip${compact ? " compact" : ""}`} aria-label={`${label} 主胜 ${view.homePct}% 平局 ${view.drawPct}% 客胜 ${view.awayPct}%`}>
      <div className="confidence-strip-head">
        <b>多机构信心</b>
        <span>{label}</span>
      </div>
      <div className="confidence-strip-bar" aria-hidden="true">
        <i className="home" style={{ width: `${view.homePct}%` }} />
        <i className="draw" style={{ width: `${view.drawPct}%` }} />
        <i className="away" style={{ width: `${view.awayPct}%` }} />
      </div>
      <p>
        <span className="home">主 {view.homePct}%{trend(view.openHomePct, view.homePct) ? <em className={trendClass(view.openHomePct, view.homePct)}>{trend(view.openHomePct, view.homePct)}</em> : null}</span>
        <span className="draw">平 {view.drawPct}%{trend(view.openDrawPct, view.drawPct) ? <em className={trendClass(view.openDrawPct, view.drawPct)}>{trend(view.openDrawPct, view.drawPct)}</em> : null}</span>
        <span className="away">客 {view.awayPct}%{trend(view.openAwayPct, view.awayPct) ? <em className={trendClass(view.openAwayPct, view.awayPct)}>{trend(view.openAwayPct, view.awayPct)}</em> : null}</span>
      </p>
    </div>
  );
}
