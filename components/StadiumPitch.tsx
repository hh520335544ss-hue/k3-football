"use client";

import { useEffect, useState } from "react";
import { PITCH, PITCH_VIEW, metersU, polygonPoints, project, projectedPath } from "@/lib/pitch-geometry";
import type { PitchPhase } from "@/lib/match-visual";

interface Pose {
  ball: { u: number; v: number };
  from: { u: number; v: number };
  land: { u: number; v: number };
  lift: number;
}

/** Home defends u=0 and attacks u=1. Away defends u=1 and attacks u=0. */
function poseFor(side: "home" | "away" | "mid", phase: PitchPhase, cornerNear: boolean): Pose {
  if (side === "mid" || phase === "中场控球") {
    return {
      ball: { u: 0.5, v: 0.52 },
      from: { u: 0.46, v: 0.5 },
      land: { u: 0.54, v: 0.52 },
      lift: 0.4,
    };
  }
  const home = side === "home";
  const cornerV = cornerNear ? 0.98 : 0.02;
  if (phase === "控球推进") {
    return {
      ball: { u: home ? 0.58 : 0.42, v: 0.5 },
      from: { u: 0.5, v: 0.48 },
      land: { u: home ? 0.68 : 0.32, v: 0.54 },
      lift: 0.45,
    };
  }
  if (phase === "防守转换") {
    return {
      ball: { u: home ? 0.38 : 0.62, v: 0.46 },
      from: { u: home ? 0.62 : 0.38, v: 0.52 },
      land: { u: home ? 0.28 : 0.72, v: 0.44 },
      lift: 0.7,
    };
  }
  if (phase === "角球") {
    return {
      ball: { u: home ? 0.992 : 0.008, v: cornerV },
      from: { u: home ? 0.992 : 0.008, v: cornerV },
      land: { u: home ? 0.86 : 0.14, v: cornerNear ? 0.56 : 0.44 },
      lift: 2.4,
    };
  }
  if (phase === "射门" || phase === "进球") {
    const edge = 1 - metersU(PITCH.penaltyDepth);
    return {
      ball: { u: home ? edge : 1 - edge, v: 0.48 },
      from: { u: home ? edge : 1 - edge, v: 0.48 },
      land: { u: home ? 0.992 : 0.008, v: phase === "进球" ? 0.5 : 0.5 },
      lift: phase === "进球" ? 2.1 : 1.6,
    };
  }
  if (phase === "危险进攻") {
    return {
      ball: { u: home ? 0.78 : 0.22, v: 0.55 },
      from: { u: home ? 0.58 : 0.42, v: 0.5 },
      land: { u: home ? 0.86 : 0.14, v: 0.52 },
      lift: 0.8,
    };
  }
  return {
    ball: { u: home ? 0.66 : 0.34, v: 0.54 },
    from: { u: 0.5, v: 0.5 },
    land: { u: home ? 0.78 : 0.22, v: 0.52 },
    lift: 0.6,
  };
}

function wedgeFor(side: "home" | "away" | "mid", _phase: PitchPhase): Array<[number, number]> {
  if (side === "mid") return [[0.38, 0.16], [0.62, 0.16], [0.64, 0.84], [0.36, 0.84]];
  if (side === "home") return [[0.5, 0.08], [0.995, 0.02], [0.995, 0.98], [0.5, 0.92]];
  return [[0.005, 0.02], [0.5, 0.08], [0.5, 0.92], [0.005, 0.98]];
}

function flightPoints(pose: Pose, steps = 18) {
  const points = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const u = pose.from.u + (pose.land.u - pose.from.u) * t;
    const v = pose.from.v + (pose.land.v - pose.from.v) * t;
    const z = Math.sin(Math.PI * t) * pose.lift;
    points.push({ u, v, z, t });
  }
  return points;
}

function SoccerBall({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g className="pitch-ball" transform={`translate(${x}, ${y})`}>
      <circle r={r} fill="url(#ball-shade)" stroke="#d6d3d1" strokeWidth="0.8" />
      <path d={`M0,${-r * 0.42} L${r * 0.28},${-r * 0.12} L${r * 0.16},${r * 0.28} L${-r * 0.16},${r * 0.28} L${-r * 0.28},${-r * 0.12} Z`} fill="#1f2937" />
      <path d={`M${-r * 0.72},${-r * 0.18} L${-r * 0.42},${-r * 0.02} L${-r * 0.5},${r * 0.32}`} fill="none" stroke="#1f2937" strokeWidth="1.1" />
      <path d={`M${r * 0.72},${-r * 0.18} L${r * 0.42},${-r * 0.02} L${r * 0.5},${r * 0.32}`} fill="none" stroke="#1f2937" strokeWidth="1.1" />
      <path d={`M${-r * 0.2},${r * 0.62} L0,${r * 0.38} L${r * 0.2},${r * 0.62}`} fill="none" stroke="#1f2937" strokeWidth="1.1" />
      <ellipse cx={-r * 0.28} cy={-r * 0.32} rx={r * 0.28} ry={r * 0.16} fill="rgba(255,255,255,0.55)" />
    </g>
  );
}

export function StadiumPitch({
  side,
  phase,
  teamName,
  actionLabel,
  cornerNear = true,
}: {
  side: "home" | "away" | "mid";
  phase: PitchPhase;
  teamName: string;
  actionLabel: string;
  cornerNear?: boolean;
}) {
  const pose = poseFor(side, phase, cornerNear);
  const flight = flightPoints(pose);
  const [progress, setProgress] = useState(phase === "角球" ? 0.08 : 0.42);
  const [photoOn, setPhotoOn] = useState(true);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setProgress(phase === "角球" ? 0.08 : 0.42);
      return;
    }
    let frame = 0;
    const started = performance.now();
    const loop = (now: number) => {
      const cycle = ((now - started) / 2200) % 1;
      setProgress(cycle);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [phase, side, cornerNear]);
  const shown = flight[Math.min(flight.length - 1, Math.round(progress * (flight.length - 1)))];
  const ball = project(shown.u, shown.v, shown.z);
  const shadow = project(shown.u, shown.v, 0);
  const land = project(pose.land.u, pose.land.v, 0);
  const wedge = wedgeFor(side, phase);
  const airPath = projectedPath(flight);
  const ballR = 13 + 5 * shown.v;

  return (
    <>
      <div className="pitch-fallback" aria-hidden="true" />
      {photoOn ? (
        <img
          className="pitch-photo"
          src="/stadium-3d-backdrop.jpg"
          alt=""
          onError={() => setPhotoOn(false)}
        />
      ) : null}
      <span className="pitch-light" aria-hidden="true" />
      <svg
        className="pitch-svg"
        viewBox={`0 0 ${PITCH_VIEW.width} ${PITCH_VIEW.height}`}
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
        data-side={side}
        data-phase={phase}
        data-ball-u={shown.u.toFixed(3)}
        data-ball-v={shown.v.toFixed(3)}
        data-start-u={pose.from.u.toFixed(3)}
        data-start-v={pose.from.v.toFixed(3)}
        data-trail-u={pose.from.u.toFixed(3)}
        data-land-u={pose.land.u.toFixed(3)}
      >
        <defs>
          <linearGradient id="wedge-home" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="rgba(255, 255, 255, 0)" />
            <stop offset="1" stopColor="rgba(255, 255, 255, 0.28)" />
          </linearGradient>
          <linearGradient id="wedge-away" x1="1" y1="0" x2="0" y2="0">
            <stop offset="0" stopColor="rgba(255, 255, 255, 0)" />
            <stop offset="1" stopColor="rgba(255, 255, 255, 0.28)" />
          </linearGradient>
          <linearGradient id="wedge-mid" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="rgba(255,255,255,0)" />
            <stop offset="0.5" stopColor="rgba(255,255,255,0.18)" />
            <stop offset="1" stopColor="rgba(255,255,255,0)" />
          </linearGradient>
          <radialGradient id="ball-shade" cx="0.35" cy="0.3" r="0.75">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.7" stopColor="#f3f4f6" />
            <stop offset="1" stopColor="#9ca3af" />
          </radialGradient>
          <filter id="label-shadow" x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow dx="0" dy="1.5" stdDeviation="2.2" floodColor="#04140a" floodOpacity="0.8" />
          </filter>
          <clipPath id="turf-clip">
            <polygon points={polygonPoints([[0, 0], [1, 0], [1, 1], [0, 1]])} />
          </clipPath>
        </defs>

        <g clipPath="url(#turf-clip)">
          <polygon
            className="attack-wedge"
            points={polygonPoints(wedge)}
            fill={side === "away" ? "url(#wedge-away)" : side === "home" ? "url(#wedge-home)" : "url(#wedge-mid)"}
          />
        </g>

        <path className="pitch-arc" d={airPath} />
        <ellipse
          cx={shadow.x}
          cy={shadow.y + 2}
          rx={ballR * 0.95}
          ry={ballR * 0.34}
          fill="rgba(0,0,0,0.38)"
        />
        <circle className="pitch-ripple" cx={land.x} cy={land.y} r={ballR + 4} />
        <SoccerBall x={ball.x} y={ball.y} r={ballR} />

        <g className="pitch-phase-svg" transform={`translate(${project(0.5, 0.18, 0).x}, ${project(0.5, 0.18, 0).y})`}>
          <rect x="-168" y="-28" width="336" height="56" rx="28" fill="rgba(255, 255, 255, 0.86)" />
          <text textAnchor="middle" y="10" fill="#0f172a" fontSize="28" fontWeight="750">
            {teamName ? `${teamName} / ${actionLabel.replace(/^⚽\s*/, "")}` : actionLabel}
          </text>
        </g>
      </svg>
    </>
  );
}
