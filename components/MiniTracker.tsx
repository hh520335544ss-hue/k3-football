"use client";

import { boardScoreText } from "@/lib/catalog";
import type { Match } from "@/lib/types";

function minuteLabel(match: Match): string {
  if (match.state === "in") return (match.minute || match.statusText || "进行中").replace(/'/g, "");
  if (match.state === "post") return match.statusText || "完场";
  if (match.state === "other") return match.statusText || "已取消";
  return match.kickoffTime || "未开";
}

export function MiniTracker({
  match,
  collapsed,
  onToggle,
  onOpen,
  onClose,
}: {
  match: Match;
  collapsed: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onClose: () => void;
}) {
  const score = boardScoreText(match);
  const minute = minuteLabel(match);
  if (collapsed) {
    return (
      <div className="mini-tracker collapsed">
        <button type="button" className="mini-tracker-ball" onClick={onOpen} aria-label={`打开 ${match.home.nameZh} 对 ${match.away.nameZh}`}>
          <b>{score}</b>
          <em>{minute}</em>
        </button>
        <button type="button" className="mini-tracker-expand" onClick={onToggle} aria-label="展开迷你盯盘">▴</button>
      </div>
    );
  }
  return (
    <div className="mini-tracker">
      <button type="button" className="mini-tracker-main" onClick={onOpen}>
        <span className="mini-tracker-kicker">{match.state === "in" ? "盯盘中" : "焦点盯盘"} · {minute}</span>
        <span className="mini-tracker-line">
          <b>{match.home.nameZh}</b>
          <strong>{score}</strong>
          <b>{match.away.nameZh}</b>
        </span>
      </button>
      <div className="mini-tracker-actions">
        <button type="button" onClick={onToggle} aria-label="收起迷你盯盘">▾</button>
        <button type="button" onClick={onClose} aria-label="关闭迷你盯盘">×</button>
      </div>
    </div>
  );
}
