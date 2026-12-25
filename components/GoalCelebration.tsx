"use client";

import { useEffect, useRef } from "react";
import { TeamCrest } from "@/components/SportArt";

const CONFETTI = [
  { x: -86, y: -70, c: "#F5B731", d: "0ms", s: 8, r: 18 },
  { x: 92, y: -62, c: "#FF4D6D", d: "40ms", s: 7, r: -24 },
  { x: -104, y: 8, c: "#38BDF8", d: "70ms", s: 9, r: 40 },
  { x: 108, y: 16, c: "#22C55E", d: "20ms", s: 7, r: -16 },
  { x: -52, y: -96, c: "#F8FAFC", d: "90ms", s: 6, r: 28 },
  { x: 58, y: -98, c: "#F5B731", d: "55ms", s: 8, r: -32 },
  { x: -118, y: -28, c: "#FF4D6D", d: "110ms", s: 6, r: 12 },
  { x: 122, y: -18, c: "#38BDF8", d: "80ms", s: 7, r: 36 },
  { x: -34, y: 86, c: "#22C55E", d: "30ms", s: 7, r: -20 },
  { x: 40, y: 90, c: "#F8FAFC", d: "100ms", s: 6, r: 22 },
  { x: -78, y: 64, c: "#F5B731", d: "60ms", s: 8, r: -40 },
  { x: 82, y: 70, c: "#FF4D6D", d: "15ms", s: 7, r: 14 },
  { x: 6, y: -112, c: "#38BDF8", d: "45ms", s: 6, r: -8 },
  { x: -10, y: 104, c: "#F5B731", d: "85ms", s: 7, r: 30 },
  { x: -126, y: 34, c: "#22C55E", d: "25ms", s: 6, r: -18 },
  { x: 128, y: 42, c: "#F8FAFC", d: "75ms", s: 7, r: 26 },
  { x: -64, y: -40, c: "#FF4D6D", d: "35ms", s: 5, r: 44 },
  { x: 70, y: -36, c: "#22C55E", d: "65ms", s: 5, r: -36 },
];

export interface GoalCelebrationPayload {
  teamName: string;
  logo: string;
  score: string;
  penalty?: boolean;
}

export function GoalCelebration({
  payload,
  onDone,
}: {
  payload: GoalCelebrationPayload;
  onDone: () => void;
}) {
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const timer = window.setTimeout(() => onDoneRef.current(), 2800);
    return () => window.clearTimeout(timer);
  }, [payload]);

  return (
    <div className="goal-celebrate" role="status" aria-live="polite" data-goal-celebrate="1">
      <div className="goal-celebrate-card">
        <div className="goal-celebrate-art" aria-hidden="true">
          {CONFETTI.map((bit, index) => (
            <i
              key={index}
              className="goal-confetti"
              style={{
                ["--dx" as string]: `${bit.x}px`,
                ["--dy" as string]: `${bit.y}px`,
                ["--rot" as string]: `${bit.r}deg`,
                animationDelay: bit.d,
                background: bit.c,
                width: bit.s,
                height: Math.max(4, bit.s - 2),
              }}
            />
          ))}
          <svg className="goal-net-svg" viewBox="0 0 200 132">
            <defs>
              <linearGradient id="goal-net-fill" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="rgba(248,250,252,0.22)" />
                <stop offset="1" stopColor="rgba(148,163,184,0.06)" />
              </linearGradient>
            </defs>
            <g className="goal-net-mesh">
              <path d="M46 30 C78 22 128 24 162 34 C176 58 178 86 164 108 C128 120 78 118 44 106 C30 82 30 54 46 30 Z" fill="url(#goal-net-fill)" />
              <path d="M58 32 C62 58 60 86 54 104" />
              <path d="M78 28 C84 56 82 88 74 110" />
              <path d="M100 27 C108 56 106 90 98 112" />
              <path d="M122 28 C130 56 128 90 120 110" />
              <path d="M144 32 C150 58 148 86 140 106" />
              <path d="M40 48 C78 40 132 42 168 52" />
              <path d="M36 66 C76 58 134 60 172 70" />
              <path d="M38 84 C78 78 132 80 168 90" />
              <path d="M44 100 C80 96 128 98 162 106" />
            </g>
            <path className="goal-post" d="M42 28 C40 54 40 82 46 108" />
            <path className="goal-post" d="M42 28 C86 16 132 18 164 32" />
            <path className="goal-post" d="M164 32 C170 58 170 86 162 110" />
            <path className="goal-post goal-post-base" d="M46 108 C86 120 126 120 162 110" />
            <g className="goal-ball-flight">
              <circle cx="0" cy="0" r="13" fill="#F8FAFC" stroke="#0B101B" strokeWidth="1.6" />
              <path d="M0-8 L5-2.4 L2.4 5 L-3.2 5 L-5.6-2.2 Z" fill="#0B101B" />
              <path d="M0-13 A13 13 0 0 1 9.4-7" fill="none" stroke="#0B101B" strokeWidth="1.2" />
              <path d="M-12 3.4 A13 13 0 0 0 -2.2 12" fill="none" stroke="#0B101B" strokeWidth="1.2" />
              <path d="M10.4 4.6 A13 13 0 0 1 3.4 12" fill="none" stroke="#0B101B" strokeWidth="1.2" />
            </g>
          </svg>
        </div>
        <b className="goal-celebrate-badge">{payload.penalty ? "GOAL! · 点球" : "GOAL! · 进球"}</b>
        <div className="goal-celebrate-team">
          <TeamCrest logo={payload.logo} name={payload.teamName} size={22} eager />
          <span>{payload.teamName} 进球</span>
        </div>
        <strong className="goal-celebrate-score">{payload.score}</strong>
      </div>
    </div>
  );
}
