"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { crestDisplaySrc } from "@/components/SportArt";
import { PITCH, PITCH_VIEW, metersU, polygonPoints, project, projectedPath } from "@/lib/pitch-geometry";
import type { PitchPhase } from "@/lib/match-visual";

interface Point {
  u: number;
  v: number;
  z: number;
}

interface Pose {
  ball: Point;
  from: Point;
  land: Point;
}

const HOME_CRIMSON = "#FF4D6D";
const HOME_GOLD = "#F5B731";
const AWAY_SKY = "#38BDF8";

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

/** Home defends u=0 and attacks u=1. Away defends u=1 and attacks u=0. */
function zoneFor(side: "home" | "away" | "mid", phase: PitchPhase, cornerNear: boolean): { u0: number; u1: number; v0: number; v1: number } {
  if (side === "mid" || phase === "中场控球") return { u0: 0.42, u1: 0.58, v0: 0.4, v1: 0.62 };
  const home = side === "home";
  if (phase === "角球") {
    const v = cornerNear ? 0.9 : 0.1;
    return home ? { u0: 0.9, u1: 0.992, v0: v - 0.04, v1: v + 0.04 } : { u0: 0.008, u1: 0.1, v0: v - 0.04, v1: v + 0.04 };
  }
  if (phase === "射门" || phase === "进球") {
    const edge = 1 - metersU(PITCH.penaltyDepth);
    return home ? { u0: edge - 0.04, u1: 0.9, v0: 0.42, v1: 0.58 } : { u0: 0.1, u1: 1 - edge + 0.04, v0: 0.42, v1: 0.58 };
  }
  if (phase === "危险进攻") return home ? { u0: 0.68, u1: 0.88, v0: 0.34, v1: 0.68 } : { u0: 0.12, u1: 0.32, v0: 0.34, v1: 0.68 };
  if (phase === "防守转换") return home ? { u0: 0.22, u1: 0.42, v0: 0.36, v1: 0.64 } : { u0: 0.58, u1: 0.78, v0: 0.36, v1: 0.64 };
  if (phase === "控球推进") return home ? { u0: 0.5, u1: 0.7, v0: 0.36, v1: 0.64 } : { u0: 0.3, u1: 0.5, v0: 0.36, v1: 0.64 };
  return home ? { u0: 0.56, u1: 0.8, v0: 0.34, v1: 0.66 } : { u0: 0.2, u1: 0.44, v0: 0.34, v1: 0.66 };
}

function livePose(side: "home" | "away" | "mid", phase: PitchPhase, cornerNear: boolean, now: number, moving: boolean): Pose {
  const zone = zoneFor(side, phase, cornerNear);
  if (!moving) {
    const u = (zone.u0 + zone.u1) / 2;
    const v = (zone.v0 + zone.v1) / 2;
    return {
      ball: { u, v, z: 0 },
      from: { u, v, z: 0 },
      land: { u, v, z: 0 },
    };
  }
  const cycle = (now % 2600) / 2600;
  const swing = 0.5 - 0.5 * Math.cos(cycle * Math.PI * 2);
  const u = side === "mid"
    ? lerp(zone.u0, zone.u1, 0.5 + 0.42 * Math.sin(now / 640))
    : side === "away"
      ? lerp(zone.u1, zone.u0, swing)
      : lerp(zone.u0, zone.u1, swing);
  const v = clamp(((zone.v0 + zone.v1) / 2) + Math.sin(now / 510) * ((zone.v1 - zone.v0) * 0.38), 0.08, 0.92);
  const z = 0.28 + 0.55 * Math.abs(Math.sin(cycle * Math.PI * 2));
  const fromU = side === "away" ? Math.min(0.96, u + 0.08) : side === "home" ? Math.max(0.04, u - 0.08) : u - 0.04;
  const landU = side === "away" ? Math.max(0.04, u - 0.1) : side === "home" ? Math.min(0.96, u + 0.1) : u + 0.04;
  return {
    ball: { u, v, z },
    from: { u: fromU, v: clamp(v - 0.05, 0.08, 0.92), z: 0 },
    land: { u: landU, v: clamp(v + 0.04, 0.08, 0.92), z: 0 },
  };
}

function wedgeFor(side: "home" | "away" | "mid"): Array<[number, number]> {
  if (side === "mid") return [[0.38, 0.16], [0.62, 0.16], [0.64, 0.84], [0.36, 0.84]];
  if (side === "home") return [[0.48, 0.06], [0.995, 0.02], [0.995, 0.98], [0.48, 0.94]];
  return [[0.005, 0.02], [0.52, 0.06], [0.52, 0.94], [0.005, 0.98]];
}

function flightPath(from: Point, land: Point, lift: number) {
  const points = [];
  for (let i = 0; i <= 16; i += 1) {
    const t = i / 16;
    points.push({
      u: lerp(from.u, land.u, t),
      v: lerp(from.v, land.v, t),
      z: Math.sin(Math.PI * t) * lift,
    });
  }
  return projectedPath(points);
}

function shortName(name: string) {
  const text = name.replace(/足球俱乐部$/, "").trim();
  return text.length > 8 ? `${text.slice(0, 8)}…` : text;
}

function pillCopy(side: "home" | "away" | "mid", teamName: string, actionLabel: string, live: boolean, halftime: boolean) {
  if (!live) return actionLabel || "未开赛";
  if (halftime) return "中场休息";
  if (side === "mid") return "中场争夺";
  const tag = side === "home" ? "主" : "客";
  const arrow = side === "home" ? "→" : "←";
  const action = actionLabel.replace(/^⚽\s*/, "") || "进攻推进";
  const core = `${tag} · ${shortName(teamName)} ${action}`;
  return side === "home" ? `${core} ${arrow}` : `${arrow} ${core}`;
}

function SoccerBall({ ballRef }: { ballRef: RefObject<SVGGElement | null> }) {
  return (
    <g ref={ballRef} className="pitch-ball">
      <circle r="18" fill="url(#ball-shade)" stroke="#d6d3d1" strokeWidth="0.8" />
      <path d="M0,-7.6 L5,-2.2 L2.9,5 L-2.9,5 L-5,-2.2 Z" fill="#1f2937" />
      <path d="M-13,-3.2 L-7.6,-0.4 L-9,5.8" fill="none" stroke="#1f2937" strokeWidth="1.1" />
      <path d="M13,-3.2 L7.6,-0.4 L9,5.8" fill="none" stroke="#1f2937" strokeWidth="1.1" />
      <path d="M-3.6,11.2 L0,6.8 L3.6,11.2" fill="none" stroke="#1f2937" strokeWidth="1.1" />
      <ellipse cx="-5" cy="-5.8" rx="5" ry="2.8" fill="rgba(255,255,255,0.55)" />
    </g>
  );
}

export function StadiumPitch({
  side,
  phase,
  teamName,
  actionLabel,
  cornerNear = true,
  live = false,
  halftime = false,
  homeLogo = "",
  awayLogo = "",
}: {
  side: "home" | "away" | "mid";
  phase: PitchPhase;
  teamName: string;
  actionLabel: string;
  cornerNear?: boolean;
  live?: boolean;
  halftime?: boolean;
  homeLogo?: string;
  awayLogo?: string;
}) {
  const moving = live && !halftime;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const ballRef = useRef<SVGGElement | null>(null);
  const haloRef = useRef<SVGCircleElement | null>(null);
  const shadowRef = useRef<SVGEllipseElement | null>(null);
  const arcRef = useRef<SVGPathElement | null>(null);
  const lastRef = useRef<Point>({ u: 0.5, v: 0.5, z: 0 });
  const [photoOn, setPhotoOn] = useState(true);
  const [crestFailed, setCrestFailed] = useState(false);
  const logo = crestDisplaySrc(side === "away" ? awayLogo : homeLogo);
  const label = pillCopy(side, teamName, actionLabel, live, halftime);
  const wedge = wedgeFor(side);
  const homeSide = side === "home";
  const awaySide = side === "away";
  const pillFill = homeSide ? HOME_CRIMSON : awaySide ? "#0B3A52" : "rgba(15, 23, 42, 0.88)";
  const pillStroke = homeSide ? HOME_GOLD : awaySide ? AWAY_SKY : "rgba(255,255,255,0.35)";
  const haloColor = homeSide ? HOME_GOLD : awaySide ? AWAY_SKY : "#F8FAFC";
  const wedgeFill = homeSide ? "url(#wedge-home)" : awaySide ? "url(#wedge-away)" : "url(#wedge-mid)";

  useEffect(() => {
    setCrestFailed(false);
  }, [logo, side]);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    const paint = (now: number) => {
      const pose = livePose(side, phase, cornerNear, now, moving && !reduce);
      const prev = lastRef.current;
      const blend = moving && !reduce ? 0.18 : 1;
      const ball = {
        u: lerp(prev.u, pose.ball.u, blend),
        v: lerp(prev.v, pose.ball.v, blend),
        z: lerp(prev.z, pose.ball.z, blend),
      };
      lastRef.current = ball;
      const screen = project(ball.u, ball.v, ball.z);
      const shadow = project(ball.u, ball.v, 0);
      const scale = 0.92 + ball.v * 0.28;
      ballRef.current?.setAttribute("transform", `translate(${screen.x.toFixed(2)} ${screen.y.toFixed(2)}) scale(${scale.toFixed(3)})`);
      haloRef.current?.setAttribute("cx", screen.x.toFixed(2));
      haloRef.current?.setAttribute("cy", screen.y.toFixed(2));
      haloRef.current?.setAttribute("r", (26 * scale).toFixed(2));
      shadowRef.current?.setAttribute("cx", shadow.x.toFixed(2));
      shadowRef.current?.setAttribute("cy", (shadow.y + 3).toFixed(2));
      arcRef.current?.setAttribute("d", flightPath(pose.from, pose.land, 1.1));
      const svg = svgRef.current;
      if (svg) {
        svg.setAttribute("data-ball-u", ball.u.toFixed(3));
        svg.setAttribute("data-ball-v", ball.v.toFixed(3));
        svg.setAttribute("data-moving", moving && !reduce ? "1" : "0");
      }
      if (moving && !reduce) frame = requestAnimationFrame(paint);
    };
    frame = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(frame);
  }, [phase, side, cornerNear, moving]);

  const seed = livePose(side, phase, cornerNear, 0, false);
  const seedScreen = project(seed.ball.u, seed.ball.v, 0);
  const chevrons = side === "away" ? [0.18, 0.28, 0.38] : side === "home" ? [0.62, 0.72, 0.82] : [];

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
        ref={svgRef}
        className="pitch-svg"
        viewBox={`0 0 ${PITCH_VIEW.width} ${PITCH_VIEW.height}`}
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        data-side={side}
        data-phase={phase}
        data-attack={side === "home" ? "right" : side === "away" ? "left" : "mid"}
        data-ball-u={seed.ball.u.toFixed(3)}
        data-ball-v={seed.ball.v.toFixed(3)}
        data-moving={moving ? "1" : "0"}
      >
        <defs>
          <linearGradient id="wedge-home" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="rgba(255, 77, 109, 0.08)" />
            <stop offset="1" stopColor="rgba(245, 183, 49, 0.72)" />
          </linearGradient>
          <linearGradient id="wedge-away" x1="1" y1="0" x2="0" y2="0">
            <stop offset="0" stopColor="rgba(56, 189, 248, 0.08)" />
            <stop offset="1" stopColor="rgba(56, 189, 248, 0.7)" />
          </linearGradient>
          <linearGradient id="wedge-mid" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="rgba(255,255,255,0)" />
            <stop offset="0.5" stopColor="rgba(255,255,255,0.2)" />
            <stop offset="1" stopColor="rgba(255,255,255,0)" />
          </linearGradient>
          <linearGradient id="sweep-home" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="rgba(255,255,255,0)" />
            <stop offset="0.5" stopColor="rgba(255, 236, 170, 0.85)" />
            <stop offset="1" stopColor="rgba(255,255,255,0)" />
          </linearGradient>
          <linearGradient id="sweep-away" x1="1" y1="0" x2="0" y2="0">
            <stop offset="0" stopColor="rgba(255,255,255,0)" />
            <stop offset="0.5" stopColor="rgba(186, 230, 253, 0.9)" />
            <stop offset="1" stopColor="rgba(255,255,255,0)" />
          </linearGradient>
          <radialGradient id="ball-shade" cx="0.35" cy="0.3" r="0.75">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.7" stopColor="#f3f4f6" />
            <stop offset="1" stopColor="#9ca3af" />
          </radialGradient>
          <filter id="halo-glow" x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="4.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <clipPath id="turf-clip">
            <polygon points={polygonPoints([[0, 0], [1, 0], [1, 1], [0, 1]])} />
          </clipPath>
          <clipPath id="attack-clip">
            <polygon points={polygonPoints(wedge)} />
          </clipPath>
        </defs>

        <g clipPath="url(#turf-clip)">
          <polygon className="attack-wedge" points={polygonPoints(wedge)} fill={wedgeFill} />
          {moving && side !== "mid" ? (
            <g className={`attack-sweep ${homeSide ? "to-right" : "to-left"}`} clipPath="url(#attack-clip)">
              <rect
                x={homeSide ? 520 : 80}
                y="180"
                width="280"
                height="430"
                fill={homeSide ? "url(#sweep-home)" : "url(#sweep-away)"}
              />
            </g>
          ) : null}
          {chevrons.map((u, index) => {
            const point = project(u, 0.5, 0);
            const dir = side === "away" ? -1 : 1;
            return (
              <polygon
                key={`${side}-${u}`}
              className="attack-chevron"
              style={{ animationDelay: `${index * 0.16}s` }}
              points={`${point.x - 22 * dir},${point.y - 26} ${point.x + 26 * dir},${point.y} ${point.x - 22 * dir},${point.y + 26}`}
              fill={homeSide ? "#FFF4C2" : "#E0F2FE"}
              stroke={homeSide ? "#B45309" : "#0369A1"}
              strokeWidth="2"
              />
            );
          })}
        </g>

        <path ref={arcRef} className="pitch-arc" d={flightPath(seed.from, seed.land, 1.1)} stroke={haloColor} />
        <ellipse
          ref={shadowRef}
          cx={seedScreen.x}
          cy={seedScreen.y + 3}
          rx="16"
          ry="6"
          fill="rgba(0,0,0,0.38)"
        />
        <circle
          ref={haloRef}
          className="pitch-halo"
          cx={seedScreen.x}
          cy={seedScreen.y}
          r="26"
          fill="none"
          stroke={haloColor}
          strokeWidth="5"
          filter="url(#halo-glow)"
        />
        <SoccerBall ballRef={ballRef} />

        <g className="pitch-phase-svg" transform={`translate(${project(0.5, 0.2, 0).x}, ${project(0.5, 0.2, 0).y})`}>
          <rect x="-310" y="-36" width="620" height="72" rx="36" fill={pillFill} stroke={pillStroke} strokeWidth="4" />
          {logo && !crestFailed && side !== "mid" ? (
            <image
              href={logo}
              x="-292"
              y="-24"
              width="48"
              height="48"
              preserveAspectRatio="xMidYMid meet"
              onError={() => setCrestFailed(true)}
            />
          ) : null}
          <text textAnchor={side === "mid" || !logo || crestFailed ? "middle" : "start"} x={side === "mid" || !logo || crestFailed ? 0 : -228} y="11" fill="#ffffff" fontSize="26" fontWeight="800">
            {label}
          </text>
        </g>
      </svg>
    </>
  );
}
