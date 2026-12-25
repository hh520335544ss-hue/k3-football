"use client";

import { useEffect, useMemo, useRef } from "react";
import type { PitchPhase } from "@/lib/match-visual";

interface Point {
  u: number;
  v: number;
}

interface Screen {
  x: number;
  y: number;
}

const VIEW = { width: 1280, height: 720 };
const CORNERS = {
  farLeft: { x: 236, y: 168 },
  farRight: { x: 1044, y: 168 },
  nearRight: { x: 1224, y: 632 },
  nearLeft: { x: 56, y: 632 },
};
const PASS_MS = 400;
const PULSE_MS = 500;
const HOLD_MS = 90;
const STRIPE_A = "#2E5C31";
const STRIPE_B = "#254C28";
const LINE = "rgba(236, 253, 245, 0.92)";
const LINE_GLOW = "rgba(110, 231, 183, 0.55)";

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function easeOut(t: number) {
  return 1 - (1 - t) * (1 - t);
}

function iso(u: number, v: number): Screen {
  const topX = lerp(CORNERS.farLeft.x, CORNERS.farRight.x, u);
  const botX = lerp(CORNERS.nearLeft.x, CORNERS.nearRight.x, u);
  return {
    x: lerp(topX, botX, v),
    y: lerp(CORNERS.farLeft.y, CORNERS.nearLeft.y, v),
  };
}

function poly(points: Array<[number, number]>): string {
  return points.map(([u, v]) => {
    const point = iso(u, v);
    return `${point.x.toFixed(1)},${point.y.toFixed(1)}`;
  }).join(" ");
}

function linePath(points: Array<[number, number]>): string {
  return points.map(([u, v], index) => {
    const point = iso(u, v);
    return `${index === 0 ? "M" : "L"}${point.x.toFixed(1)},${point.y.toFixed(1)}`;
  }).join(" ");
}

function ellipsePath(cu: number, cv: number, ru: number, rv: number): string {
  const points: Array<[number, number]> = [];
  for (let i = 0; i <= 36; i += 1) {
    const angle = (i / 36) * Math.PI * 2;
    points.push([cu + Math.cos(angle) * ru, cv + Math.sin(angle) * rv]);
  }
  return `${linePath(points)} Z`;
}

function zoneFor(side: "home" | "away" | "mid", phase: PitchPhase, cornerNear: boolean): { u0: number; u1: number; v0: number; v1: number } {
  if (side === "mid" || phase === "中场控球") return { u0: 0.4, u1: 0.6, v0: 0.38, v1: 0.62 };
  const home = side === "home";
  if (phase === "角球") {
    const v = cornerNear ? 0.9 : 0.1;
    return home ? { u0: 0.9, u1: 0.985, v0: v - 0.04, v1: v + 0.04 } : { u0: 0.015, u1: 0.1, v0: v - 0.04, v1: v + 0.04 };
  }
  if (phase === "射门" || phase === "进球" || phase === "危险进攻") {
    return home ? { u0: 0.7, u1: 0.92, v0: 0.32, v1: 0.68 } : { u0: 0.08, u1: 0.3, v0: 0.32, v1: 0.68 };
  }
  if (phase === "防守转换") return home ? { u0: 0.22, u1: 0.42, v0: 0.36, v1: 0.64 } : { u0: 0.58, u1: 0.78, v0: 0.36, v1: 0.64 };
  if (phase === "控球推进") return home ? { u0: 0.48, u1: 0.7, v0: 0.34, v1: 0.66 } : { u0: 0.3, u1: 0.52, v0: 0.34, v1: 0.66 };
  return home ? { u0: 0.56, u1: 0.82, v0: 0.32, v1: 0.68 } : { u0: 0.18, u1: 0.44, v0: 0.32, v1: 0.68 };
}

function hash(seed: number) {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

function passPoint(zone: { u0: number; u1: number; v0: number; v1: number }, seed: number, towardGoal: number): Point {
  return {
    u: clamp(lerp(zone.u0, zone.u1, 0.18 + hash(seed) * 0.64) + towardGoal * 0.04, 0.04, 0.96),
    v: clamp(lerp(zone.v0, zone.v1, 0.16 + hash(seed + 3.1) * 0.68), 0.08, 0.92),
  };
}

function dangerPhase(phase: PitchPhase, side: "home" | "away" | "mid"): boolean {
  if (side === "mid") return false;
  return phase === "进攻" || phase === "危险进攻" || phase === "射门" || phase === "角球" || phase === "进球";
}

function phaseLabel(phase: PitchPhase, actionLabel: string, live: boolean, halted: boolean, halftime: boolean): string {
  if (halftime) return "中场";
  if (halted || !live) return actionLabel || "控球";
  if (phase === "危险进攻" || phase === "射门" || phase === "角球" || phase === "进球") return "危险进攻";
  if (phase === "中场控球" || phase === "防守转换") return "控球";
  return "进攻推进";
}

function shortName(name: string) {
  const text = name.replace(/足球俱乐部$/, "").trim();
  return text.length > 8 ? `${text.slice(0, 8)}…` : text;
}

const STRIPES = Array.from({ length: 10 }, (_, index) => {
  const u0 = index / 10;
  const u1 = (index + 1) / 10;
  return { u0, u1, fill: index % 2 === 0 ? STRIPE_A : STRIPE_B };
});

export function StadiumPitch({
  side,
  phase,
  teamName,
  actionLabel,
  cornerNear = true,
  live = false,
  halftime = false,
  halted = false,
  goalBurst = false,
}: {
  side: "home" | "away" | "mid";
  phase: PitchPhase;
  teamName: string;
  actionLabel: string;
  cornerNear?: boolean;
  live?: boolean;
  halftime?: boolean;
  halted?: boolean;
  homeLogo?: string;
  awayLogo?: string;
  goalBurst?: boolean;
}) {
  const moving = live && !halftime && !halted;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const ballRef = useRef<SVGGElement | null>(null);
  const glowRef = useRef<SVGCircleElement | null>(null);
  const lineRef = useRef<SVGLineElement | null>(null);
  const pulseRefs = useRef<Array<SVGCircleElement | null>>([]);
  const dangerRef = useRef<SVGGElement | null>(null);
  const chevronRefs = useRef<Array<SVGGElement | null>>([]);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const netHomeRef = useRef<SVGGElement | null>(null);
  const netAwayRef = useRef<SVGGElement | null>(null);
  const passRef = useRef({ from: { u: 0.5, v: 0.5 }, to: { u: 0.56, v: 0.48 }, start: 0, seq: 1 });
  const ballRefState = useRef<Point>({ u: 0.5, v: 0.5 });
  const goalFlight = useRef({ active: false, start: 0, from: { u: 0.5, v: 0.5 }, hit: false });
  const zone = useMemo(() => zoneFor(side, phase, cornerNear), [side, phase, cornerNear]);
  const scoring = Boolean(goalBurst);
  const label = scoring ? "进球" : phaseLabel(phase, actionLabel, live, halted, halftime);
  const attackName = side === "mid" ? "双方" : shortName(teamName || (side === "home" ? "主队" : "客队"));
  const dangerOn = moving && dangerPhase(phase, side);

  useEffect(() => {
    if (!scoring) {
      goalFlight.current = { active: false, start: 0, from: ballRefState.current, hit: false };
      netHomeRef.current?.classList.remove("hit");
      netAwayRef.current?.classList.remove("hit");
      return;
    }
    goalFlight.current = { active: true, start: performance.now(), from: ballRefState.current, hit: false };
  }, [scoring, side]);

  useEffect(() => {
    passRef.current = {
      from: passPoint(zone, 1, side === "away" ? -1 : 1),
      to: passPoint(zone, 2, side === "away" ? -1 : 1),
      start: performance.now(),
      seq: 2,
    };
    ballRefState.current = passRef.current.from;
  }, [zone, side]);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    const paint = (now: number) => {
      const pass = passRef.current;
      let ball = ballRefState.current;
      let lineOpacity = 0;
      let pulseT = -1;
      if (scoring && !reduce) {
        const flight = goalFlight.current;
        const target = side === "away" ? { u: 0.035, v: 0.5 } : { u: 0.965, v: 0.5 };
        const t = easeOut(clamp((now - flight.start) / 720, 0, 1));
        ball = { u: lerp(flight.from.u, target.u, t), v: lerp(flight.from.v, target.v, t) };
        if (t >= 1 && !flight.hit) {
          flight.hit = true;
          (side === "away" ? netAwayRef : netHomeRef).current?.classList.add("hit");
        }
      } else if (moving && !reduce) {
        const elapsed = now - pass.start;
        if (elapsed <= PASS_MS) {
          const t = easeOut(clamp(elapsed / PASS_MS, 0, 1));
          ball = { u: lerp(pass.from.u, pass.to.u, t), v: lerp(pass.from.v, pass.to.v, t) };
          lineOpacity = 0.95;
        } else if (elapsed <= PASS_MS + PULSE_MS) {
          ball = pass.to;
          pulseT = (elapsed - PASS_MS) / PULSE_MS;
          lineOpacity = Math.max(0, 1 - pulseT);
        } else if (elapsed > PASS_MS + PULSE_MS + HOLD_MS) {
          const nextFrom = pass.to;
          const nextTo = passPoint(zone, pass.seq + 1, side === "away" ? -1 : side === "home" ? 1 : 0);
          passRef.current = { from: nextFrom, to: nextTo, start: now, seq: pass.seq + 1 };
          ball = nextFrom;
        } else {
          ball = pass.to;
        }
      }
      ballRefState.current = ball;
      const screen = iso(ball.u, ball.v);
      const fromScreen = iso(pass.from.u, pass.from.v);
      const scale = 0.9 + ball.v * 0.28;
      ballRef.current?.setAttribute("transform", `translate(${screen.x.toFixed(2)} ${screen.y.toFixed(2)}) scale(${scale.toFixed(3)})`);
      glowRef.current?.setAttribute("cx", screen.x.toFixed(2));
      glowRef.current?.setAttribute("cy", screen.y.toFixed(2));
      glowRef.current?.setAttribute("r", (16 * scale).toFixed(2));
      if (lineRef.current) {
        lineRef.current.setAttribute("x1", fromScreen.x.toFixed(2));
        lineRef.current.setAttribute("y1", fromScreen.y.toFixed(2));
        lineRef.current.setAttribute("x2", screen.x.toFixed(2));
        lineRef.current.setAttribute("y2", screen.y.toFixed(2));
        lineRef.current.setAttribute("opacity", moving && !reduce ? lineOpacity.toFixed(3) : "0");
      }
      pulseRefs.current.forEach((node, index) => {
        if (!node) return;
        if (pulseT < 0 || !moving || reduce) {
          node.setAttribute("opacity", "0");
          return;
        }
        const local = clamp(pulseT - index * 0.14, 0, 1);
        node.setAttribute("cx", iso(pass.to.u, pass.to.v).x.toFixed(2));
        node.setAttribute("cy", iso(pass.to.u, pass.to.v).y.toFixed(2));
        node.setAttribute("r", (16 + local * (34 + index * 18)).toFixed(2));
        node.setAttribute("opacity", (0.95 * (1 - local)).toFixed(3));
      });
      const danger = moving && dangerPhase(phase, side);
      if (dangerRef.current) dangerRef.current.style.opacity = danger ? "1" : "0";
      chevronRefs.current.forEach((node, index) => {
        if (!node) return;
        if (!danger) {
          node.setAttribute("opacity", "0");
          return;
        }
        const travel = ((now / 780) + index * 0.28) % 1;
        const u = side === "home" ? 0.68 + travel * 0.26 : 0.32 - travel * 0.26;
        const point = iso(u, 0.5);
        node.setAttribute("transform", `translate(${point.x.toFixed(2)} ${point.y.toFixed(2)})`);
        node.setAttribute("opacity", (0.28 + 0.72 * Math.sin(travel * Math.PI)).toFixed(3));
      });
      if (cardRef.current) {
        const placeBelow = ball.v < 0.46;
        const card = scoring
          ? iso(side === "away" ? 0.22 : 0.78, 0.28)
          : iso(
            clamp(ball.u + (side === "away" ? 0.1 : -0.1), 0.2, 0.8),
            clamp(placeBelow ? ball.v + 0.22 : ball.v - 0.2, 0.34, 0.78),
          );
        cardRef.current.style.left = `${((card.x / VIEW.width) * 100).toFixed(2)}%`;
        cardRef.current.style.top = `${((card.y / VIEW.height) * 100).toFixed(2)}%`;
        cardRef.current.style.transform = scoring || !placeBelow ? "translate(-50%, -118%)" : "translate(-50%, 14%)";
      }
      const svg = svgRef.current;
      if (svg) {
        svg.setAttribute("data-ball-u", ball.u.toFixed(3));
        svg.setAttribute("data-ball-v", ball.v.toFixed(3));
        svg.setAttribute("data-moving", moving && !reduce ? "1" : "0");
        svg.setAttribute("data-danger", danger ? "1" : "0");
        svg.setAttribute("data-halted", halted || halftime || !live ? "1" : "0");
        svg.setAttribute("data-pass", String(pass.seq));
      }
      if ((moving || scoring) && !reduce) frame = requestAnimationFrame(paint);
    };
    frame = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(frame);
  }, [phase, side, zone, moving, halted, halftime, live, scoring]);

  const seed = iso(0.5, 0.5);
  const center = iso(0.5, 0.5);
  const goalHome = iso(1, 0.5);
  const goalAway = iso(0, 0.5);

  return (
    <>
      <div className="pitch-fallback" aria-hidden="true" />
      <svg
        ref={svgRef}
        className="pitch-svg"
        viewBox={`0 0 ${VIEW.width} ${VIEW.height}`}
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        data-side={side}
        data-phase={phase}
        data-attack={side === "home" ? "right" : side === "away" ? "left" : "mid"}
        data-ball-u="0.500"
        data-ball-v="0.500"
        data-moving={moving ? "1" : "0"}
        data-danger={dangerOn ? "1" : "0"}
        data-halted={halted || halftime || !live ? "1" : "0"}
      >
        <defs>
          <radialGradient id="danger-home" cx="1" cy="0.5" r="0.78">
            <stop offset="0" stopColor="rgba(239, 68, 68, 0.88)" />
            <stop offset="0.48" stopColor="rgba(220, 38, 38, 0.46)" />
            <stop offset="1" stopColor="rgba(127, 29, 29, 0)" />
          </radialGradient>
          <radialGradient id="danger-away" cx="0" cy="0.5" r="0.78">
            <stop offset="0" stopColor="rgba(239, 68, 68, 0.88)" />
            <stop offset="0.48" stopColor="rgba(220, 38, 38, 0.46)" />
            <stop offset="1" stopColor="rgba(127, 29, 29, 0)" />
          </radialGradient>
          <radialGradient id="ball-glow" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stopColor="rgba(250, 204, 21, 0.95)" />
            <stop offset="1" stopColor="rgba(250, 204, 21, 0)" />
          </radialGradient>
          <clipPath id="turf-clip">
            <polygon points={poly([[0, 0], [1, 0], [1, 1], [0, 1]])} />
          </clipPath>
        </defs>

        <polygon points={poly([[0, 0], [1, 0], [1, 1], [0, 1]])} fill={STRIPE_B} />
        <g clipPath="url(#turf-clip)">
          {STRIPES.map((stripe) => (
            <polygon key={stripe.u0} points={poly([[stripe.u0, 0], [stripe.u1, 0], [stripe.u1, 1], [stripe.u0, 1]])} fill={stripe.fill} />
          ))}
          <g ref={dangerRef} className="pitch-danger" opacity={dangerOn ? 1 : 0}>
            <polygon
              points={side === "away" ? poly([[0, 0], [0.42, 0], [0.42, 1], [0, 1]]) : poly([[0.58, 0], [1, 0], [1, 1], [0.58, 1]])}
              fill={side === "away" ? "url(#danger-away)" : "url(#danger-home)"}
            />
          </g>
        </g>

        <g className="pitch-lines" fill="none" stroke={LINE} strokeWidth="3.2" strokeLinejoin="round">
          <polygon points={poly([[0.02, 0.04], [0.98, 0.04], [0.98, 0.96], [0.02, 0.96]])} stroke={LINE_GLOW} strokeWidth="7" opacity="0.45" />
          <polygon points={poly([[0.02, 0.04], [0.98, 0.04], [0.98, 0.96], [0.02, 0.96]])} />
          <path d={linePath([[0.5, 0.04], [0.5, 0.96]])} />
          <path d={ellipsePath(0.5, 0.5, 0.09, 0.16)} />
          <circle cx={center.x} cy={center.y} r="4.5" fill={LINE} stroke="none" />
          <path d={linePath([[0.02, 0.22], [0.16, 0.22], [0.16, 0.78], [0.02, 0.78]])} />
          <path d={linePath([[0.02, 0.36], [0.07, 0.36], [0.07, 0.64], [0.02, 0.64]])} />
          <path d={linePath([[0.98, 0.22], [0.84, 0.22], [0.84, 0.78], [0.98, 0.78]])} />
          <path d={linePath([[0.98, 0.36], [0.93, 0.36], [0.93, 0.64], [0.98, 0.64]])} />
          <path d={ellipsePath(0.115, 0.5, 0.012, 0.02)} />
          <path d={ellipsePath(0.885, 0.5, 0.012, 0.02)} />
        </g>
        <text className="pitch-watermark" x={center.x} y={center.y + 14} textAnchor="middle">K3足球</text>
        <g ref={netAwayRef} className="pitch-goal-net">
          <rect x={goalAway.x - 8} y={goalAway.y - 28} width="10" height="56" rx="2" fill="none" stroke={LINE} strokeWidth="2.4" />
          <path d={`M${goalAway.x - 6} ${goalAway.y - 24} L${goalAway.x + 1} ${goalAway.y + 24} M${goalAway.x - 2} ${goalAway.y - 24} L${goalAway.x - 5} ${goalAway.y + 24}`} stroke="rgba(236,253,245,0.55)" strokeWidth="1.2" />
        </g>
        <g ref={netHomeRef} className="pitch-goal-net">
          <rect x={goalHome.x - 2} y={goalHome.y - 28} width="10" height="56" rx="2" fill="none" stroke={LINE} strokeWidth="2.4" />
          <path d={`M${goalHome.x} ${goalHome.y - 24} L${goalHome.x + 7} ${goalHome.y + 24} M${goalHome.x + 6} ${goalHome.y - 24} L${goalHome.x + 1} ${goalHome.y + 24}`} stroke="rgba(236,253,245,0.55)" strokeWidth="1.2" />
        </g>

        {[0, 1, 2].map((index) => (
          <g
            key={`chevron-${index}`}
            ref={(node) => {
              chevronRefs.current[index] = node;
            }}
            className="pitch-chevron"
            opacity="0"
          >
            <text className="pitch-chevron-text" textAnchor="middle" dominantBaseline="middle">
              {side === "away" ? "<<<" : ">>>"}
            </text>
          </g>
        ))}

        <line ref={lineRef} className="pitch-pass" x1={seed.x} y1={seed.y} x2={seed.x} y2={seed.y} opacity="0" />
        {[0, 1, 2].map((index) => (
          <circle
            key={`pulse-${index}`}
            ref={(node) => {
              pulseRefs.current[index] = node;
            }}
            className="pitch-sonar"
            cx={seed.x}
            cy={seed.y}
            r="8"
            opacity="0"
          />
        ))}
        <circle ref={glowRef} cx={seed.x} cy={seed.y} r="16" fill="url(#ball-glow)" />
        <g ref={ballRef} className="pitch-ball" transform={`translate(${seed.x} ${seed.y})`}>
          <circle r="7.5" fill="#FACC15" stroke="#FFFF00" strokeWidth="1.4" />
          <circle r="2.4" fill="#FFF7AE" />
        </g>
      </svg>
      <div ref={cardRef} className={`pitch-status-card side-${side}${scoring ? " goal" : ""}`} data-phase={label}>
        <i className="pitch-status-gold" />
        <div>
          <em>{attackName}</em>
          <b>{scoring ? `${attackName} · 进球` : label}</b>
        </div>
      </div>
    </>
  );
}
