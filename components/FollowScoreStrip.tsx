"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { liveMinuteLabel } from "@/lib/live-clock";
import type { Match } from "@/lib/types";

const POS_KEY = "lvyin-follow-strip-pos";
const COLLAPSE_KEY = "lvyin-follow-strip-collapsed";
const HIDDEN_KEY = "lvyin-follow-strip-hidden";

function loadCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(COLLAPSE_KEY) === "1";
}

function loadHidden(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(HIDDEN_KEY) === "1";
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

function redText(match: Match): string {
  const home = match.redCards?.home ?? match.home.red ?? 0;
  const away = match.redCards?.away ?? match.away.red ?? 0;
  if (!home && !away) return "";
  return `红 ${home}-${away}`;
}

function cssPx(name: string, fallback: number): number {
  if (typeof window === "undefined") return fallback;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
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
  const [hidden, setHidden] = useState(false);
  const [index, setIndex] = useState(0);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ dx: number; dy: number; moved: boolean } | null>(null);
  const suppressOpen = useRef(false);
  const root = useRef<HTMLDivElement | null>(null);
  const matchKey = matches.map((match) => match.id).join(",");
  const seenKey = useRef("");

  useEffect(() => {
    setCollapsed(loadCollapsed());
    setHidden(loadHidden());
    setPos(loadPos());
  }, []);

  useEffect(() => {
    if (!seenKey.current) {
      seenKey.current = matchKey;
      return;
    }
    if (seenKey.current === matchKey) return;
    seenKey.current = matchKey;
    setHidden(false);
    window.localStorage.setItem(HIDDEN_KEY, "0");
  }, [matchKey]);

  useEffect(() => {
    if (index >= matches.length) setIndex(0);
  }, [index, matches.length]);

  useEffect(() => {
    if (matches.length < 2 || collapsed || hidden) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % matches.length);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [matches.length, collapsed, hidden]);

  if (!matches.length || hidden) return null;
  const match = matches[Math.min(index, matches.length - 1)];
  const flash = flashIds[match.id] === "goal";
  const reds = redText(match);

  const clamp = (x: number, y: number) => {
    const node = root.current;
    const width = node?.offsetWidth || 220;
    const height = node?.offsetHeight || 56;
    const tab = cssPx("--tab-h", 58) + cssPx("--safe-bottom", 0);
    const top = cssPx("--safe-top", 0) + 8;
    const maxX = Math.max(8, window.innerWidth - width - 8);
    const maxY = Math.max(top, window.innerHeight - height - tab - 10);
    return { x: Math.min(maxX, Math.max(8, x)), y: Math.min(maxY, Math.max(top, y)) };
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest("button") && !target.closest(".follow-strip-main, .follow-strip-pill")) return;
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
    suppressOpen.current = Boolean(drag.current?.moved);
    drag.current = null;
  };

  const openUnlessDragged = (match: Match) => {
    if (suppressOpen.current) {
      suppressOpen.current = false;
      return;
    }
    onOpen(match);
  };

  const step = (delta: number) => {
    setIndex((current) => (current + delta + matches.length) % matches.length);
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
        <div className="follow-strip-collapsed">
          <button
            type="button"
            className="follow-strip-pill"
            onClick={() => openUnlessDragged(match)}
          >
            <i className="follow-strip-dot" />
            <b>{scoreText(match)}</b>
            <span>{minuteText(match)}</span>
            {reds ? <span className="follow-strip-red">{reds}</span> : null}
          </button>
          <button
            type="button"
            className="follow-strip-icon"
            aria-label="展开迷你盯盘"
            onClick={() => {
              setCollapsed(false);
              window.localStorage.setItem(COLLAPSE_KEY, "0");
            }}
          >
            ▴
          </button>
        </div>
      ) : (
        <>
          <div className="follow-strip-head">
            <span>关注滚球 · {index + 1}/{matches.length}</span>
            <span className="follow-strip-head-actions">
              <button
                type="button"
                onClick={() => {
                  setCollapsed(true);
                  window.localStorage.setItem(COLLAPSE_KEY, "1");
                }}
              >
                收起
              </button>
              <button
                type="button"
                aria-label="关闭迷你盯盘"
                onClick={() => {
                  setHidden(true);
                  window.localStorage.setItem(HIDDEN_KEY, "1");
                }}
              >
                关闭
              </button>
            </span>
          </div>
          <button type="button" className="follow-strip-main" onClick={() => openUnlessDragged(match)}>
            <em>{minuteText(match)}{reds ? ` · ${reds}` : ""}</em>
            <strong>
              <b>{match.home.nameZh}</b>
              <i>{scoreText(match)}</i>
              <b>{match.away.nameZh}</b>
            </strong>
          </button>
          {matches.length > 1 ? (
            <div className="follow-strip-switch">
              <button type="button" onClick={() => step(-1)}>上一场</button>
              <button type="button" onClick={() => step(1)}>下一场</button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
