"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { liveMinuteLabel } from "@/lib/live-clock";
import type { Match } from "@/lib/types";

const POS_KEY = "lvyin-follow-strip-pos";
const COLLAPSE_KEY = "lvyin-follow-strip-collapsed";

function loadCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(COLLAPSE_KEY) === "1";
}

function loadPos(): { x: number; y: number } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(POS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { x?: number; y?: number };
    if (!Number.isFinite(parsed.x) || !Number.isFinite(parsed.y)) return null;
    return { x: Number(parsed.x), y: Number(parsed.y) };
  } catch {
    return null;
  }
}

function minuteText(match: Match): string {
  if (match.state === "in") return liveMinuteLabel(match) || match.minute || match.statusText || "进行中";
  if (match.state === "pre") return match.kickoffTime || "未开";
  return match.statusText || "完";
}

function scoreText(match: Match): string {
  if (match.state === "pre") return "VS";
  return `${match.home.score ?? "-"}-${match.away.score ?? "-"}`;
}

export function FollowScoreStrip({
  matches,
  flashIds,
  onOpen,
}: {
  matches: Match[];
  flashIds: Record<string, string>;
  onOpen: (match: Match) => void;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [index, setIndex] = useState(0);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ dx: number; dy: number; moved: boolean } | null>(null);
  const root = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setCollapsed(loadCollapsed());
    setPos(loadPos());
  }, []);

  useEffect(() => {
    if (index >= matches.length) setIndex(0);
  }, [index, matches.length]);

  useEffect(() => {
    if (matches.length < 2 || collapsed) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % matches.length);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [matches.length, collapsed]);

  if (!matches.length) return null;
  const match = matches[Math.min(index, matches.length - 1)];
  const flash = flashIds[match.id] === "goal";

  const clamp = (x: number, y: number) => {
    const node = root.current;
    const width = node?.offsetWidth || 220;
    const height = node?.offsetHeight || 56;
    const tab = 58;
    const maxX = Math.max(8, window.innerWidth - width - 8);
    const maxY = Math.max(8, window.innerHeight - height - tab - 10);
    return { x: Math.min(maxX, Math.max(8, x)), y: Math.min(maxY, Math.max(8, y)) };
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button")) return;
    const rect = root.current?.getBoundingClientRect();
    if (!rect) return;
    drag.current = { dx: event.clientX - rect.left, dy: event.clientY - rect.top, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const next = clamp(event.clientX - drag.current.dx, event.clientY - drag.current.dy);
    if (Math.abs(event.movementX) + Math.abs(event.movementY) > 0) drag.current.moved = true;
    setPos(next);
  };

  const onPointerUp = () => {
    if (pos) window.localStorage.setItem(POS_KEY, JSON.stringify(pos));
    drag.current = null;
  };

  const style = pos
    ? { left: pos.x, top: pos.y, right: "auto", bottom: "auto" }
    : undefined;

  return (
    <div
      ref={root}
      className={`follow-strip${collapsed ? " collapsed" : ""}${flash ? " goal-flash" : ""}`}
      style={style}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      {collapsed ? (
        <button
          type="button"
          className="follow-strip-pill"
          onClick={() => {
            setCollapsed(false);
            window.localStorage.setItem(COLLAPSE_KEY, "0");
          }}
        >
          <i className="follow-strip-dot" />
          <b>{scoreText(match)}</b>
          <span>{minuteText(match)}</span>
        </button>
      ) : (
        <>
          <div className="follow-strip-head">
            <span>{match.state === "in" ? "关注滚球" : "即将开赛"} · {index + 1}/{matches.length}</span>
            <button
              type="button"
              onClick={() => {
                setCollapsed(true);
                window.localStorage.setItem(COLLAPSE_KEY, "1");
              }}
            >
              收起
            </button>
          </div>
          <button type="button" className="follow-strip-main" onClick={() => onOpen(match)}>
            <em>{minuteText(match)}</em>
            <strong>
              <b>{match.home.nameZh}</b>
              <i>{scoreText(match)}</i>
              <b>{match.away.nameZh}</b>
            </strong>
          </button>
          {matches.length > 1 ? (
            <div className="follow-strip-switch">
              <button type="button" onClick={() => setIndex((current) => (current - 1 + matches.length) % matches.length)}>上一场</button>
              <button type="button" onClick={() => setIndex((current) => (current + 1) % matches.length)}>下一场</button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
