"use client";

import { useEffect, useState } from "react";
import { formatLineNumber, formatOdds, lineJumpBadge } from "@/lib/odds";
import { oddsViewLines, primaryListBook, waterArrow, waterTone } from "@/lib/odds-move";
import type { MarketBook, Match, OddsFormat } from "@/lib/types";

function signed(line: number | null | undefined): string {
  if (line == null || !Number.isFinite(line)) return "—";
  const body = formatLineNumber(line);
  if (line > 0) return `+${body}`;
  if (line < 0) return `-${body}`;
  return "0";
}

export function OddsMoveDrawer({
  match,
  book,
  oddsFormat,
  betsToken,
  onClose,
  onBook,
}: {
  match: Match;
  book: MarketBook | null;
  oddsFormat: OddsFormat;
  betsToken?: string;
  onClose: () => void;
  onBook?: (book: MarketBook) => void;
}) {
  const [liveBook, setLiveBook] = useState<MarketBook | null>(book);
  const [note, setNote] = useState("");

  useEffect(() => {
    setLiveBook(book);
    let cancelled = false;
    const ctrl = new AbortController();
    const load = (attempt: number) => {
      fetch(`/api/odds?id=${encodeURIComponent(match.id)}&book=crown-bet365&date=${encodeURIComponent(match.singaporeDate || "")}`, {
        cache: "no-store",
        headers: betsToken ? { "x-betsapi-token": betsToken } : {},
        signal: ctrl.signal,
      })
        .then(async (res) => {
          const json = await res.json().catch(() => ({}));
          if (cancelled) return;
          if ((res.status === 429 || !res.ok) && attempt < 3) {
            window.setTimeout(() => load(attempt + 1), 900 * (attempt + 1));
            return;
          }
          const fetched = (json.book as MarketBook) || null;
          if (fetched) onBook?.(fetched);
          const next = primaryListBook(match, fetched) || book || match.market || null;
          setLiveBook(next);
          if (!next) setNote(json.reason || json.error || "这场暂无可用的初盘与即时盘");
        })
        .catch(() => {
          if (cancelled) return;
          if (attempt < 3) window.setTimeout(() => load(attempt + 1), 900 * (attempt + 1));
          else if (!book && !match.market) setNote("盘口暂时无法读取");
        });
    };
    load(0);
    return () => {
      cancelled = true;
      ctrl.abort();
    };
  }, [match, book, betsToken]);

  const shown = liveBook || book || match.market || null;
  const lines = oddsViewLines(shown, undefined, oddsFormat, match.market);
  const ahJump = lineJumpBadge(match.market?.ahOpen?.line, match.market?.ahLive?.line, "ah") || lineJumpBadge(shown?.ahOpen?.line, shown?.ahLive?.line, "ah");
  const ouJump = lineJumpBadge(match.market?.ouOpen?.line, match.market?.ouLive?.line, "ou") || lineJumpBadge(shown?.ouOpen?.line, shown?.ouLive?.line, "ou");

  return (
    <div className="sheet-mask" onClick={onClose}>
      <div className="sheet odds-move-sheet" onClick={(event) => event.stopPropagation()} role="dialog" aria-label="盘口异动">
        <div className="odds-move-head">
          <div>
            <b>{match.home.nameZh} vs {match.away.nameZh}</b>
            <span>{shown ? `${shown.provider || shown.sourceLabel} · 初盘 → 即时` : "盘口异动"}</span>
          </div>
          <button type="button" onClick={onClose}>关闭</button>
        </div>
        {ahJump || ouJump ? (
          <div className="line-jump-row">
            {ahJump ? <em className={ahJump.includes("升盘") ? "line-jump up" : "line-jump down"}>让球 {ahJump}</em> : null}
            {ouJump ? <em className={ouJump.includes("升盘") ? "line-jump up" : "line-jump down"}>大小 {ouJump}</em> : null}
          </div>
        ) : null}
        {shown ? (
          <div className="odds-move-grid">
            <div>
              <span>让球初盘</span>
              <b>{signed(shown.ahOpen?.line)}</b>
              <em>{formatOdds(shown.ahOpen?.leftEu ?? null, oddsFormat)} / {formatOdds(shown.ahOpen?.rightEu ?? null, oddsFormat)}</em>
            </div>
            <div>
              <span>让球即时</span>
              <b>{signed(shown.ahLive?.line ?? shown.ahOpen?.line)}</b>
              <em>
                <i className={waterTone(shown.ahOpen?.leftEu, shown.ahLive?.leftEu)}>{formatOdds(shown.ahLive?.leftEu ?? shown.ahOpen?.leftEu ?? null, oddsFormat)}{waterArrow(shown.ahOpen?.leftEu, shown.ahLive?.leftEu)}</i>
                {" / "}
                <i className={waterTone(shown.ahOpen?.rightEu, shown.ahLive?.rightEu)}>{formatOdds(shown.ahLive?.rightEu ?? shown.ahOpen?.rightEu ?? null, oddsFormat)}{waterArrow(shown.ahOpen?.rightEu, shown.ahLive?.rightEu)}</i>
              </em>
            </div>
            <div>
              <span>大小初盘</span>
              <b>{shown.ouOpen?.line == null ? "—" : formatLineNumber(shown.ouOpen.line)}</b>
              <em>{formatOdds(shown.ouOpen?.leftEu ?? null, oddsFormat)} / {formatOdds(shown.ouOpen?.rightEu ?? null, oddsFormat)}</em>
            </div>
            <div>
              <span>大小即时</span>
              <b>{(shown.ouLive?.line ?? shown.ouOpen?.line) == null ? "—" : formatLineNumber((shown.ouLive?.line ?? shown.ouOpen?.line) as number)}</b>
              <em>
                <i className={waterTone(shown.ouOpen?.leftEu, shown.ouLive?.leftEu)}>{formatOdds(shown.ouLive?.leftEu ?? shown.ouOpen?.leftEu ?? null, oddsFormat)}{waterArrow(shown.ouOpen?.leftEu, shown.ouLive?.leftEu)}</i>
                {" / "}
                <i className={waterTone(shown.ouOpen?.rightEu, shown.ouLive?.rightEu)}>{formatOdds(shown.ouLive?.rightEu ?? shown.ouOpen?.rightEu ?? null, oddsFormat)}{waterArrow(shown.ouOpen?.rightEu, shown.ouLive?.rightEu)}</i>
              </em>
            </div>
          </div>
        ) : (
          <p className="odds-note">{note || "正在读取盘口…"}</p>
        )}
        {lines.length === 0 && shown ? <p className="odds-note">当前机构没有可展示的让球或大小球。</p> : null}
        {!shown?.ahOpen && !shown?.ouOpen ? <p className="odds-note">缺少初盘时不标记升降或水位异动。</p> : null}
      </div>
    </div>
  );
}
