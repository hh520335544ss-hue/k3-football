"use client";

import { useEffect, useRef, useState } from "react";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  gravity: number;
}

interface Fx {
  token: string;
  giftId: string;
  qty: number;
}

const DURATION: Record<string, number> = {
  ball: 3000,
  applause: 2800,
  cheer: 3000,
  fire: 3200,
  trophy: 3600,
  crown: 3800,
  rocket: 3600,
  fireworks: 4000,
};

const SPRITES: Record<string, string> = {
  ball: "/images/gifts/football.png",
  trophy: "/images/gifts/trophy.png",
  rocket: "/images/gifts/rocket.png",
  crown: "/images/gifts/crown.png",
};

const ROCKET_NOSE = -0.757;
const spriteCache = new Map<string, HTMLImageElement>();

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOut(t: number): number {
  return 1 - (1 - t) ** 3;
}

function densityOf(qty: number): number {
  if (qty >= 10) return 2.2;
  if (qty >= 5) return 1.6;
  return 1;
}

function loadSprite(src: string): Promise<HTMLImageElement> {
  const cached = spriteCache.get(src);
  if (cached?.complete) return Promise.resolve(cached);
  return new Promise((resolve, reject) => {
    const image = cached || new Image();
    image.decoding = "async";
    image.onload = () => {
      spriteCache.set(src, image);
      resolve(image);
    };
    image.onerror = () => reject(new Error("gift sprite"));
    if (!cached) {
      spriteCache.set(src, image);
      image.src = src;
    }
  });
}

export function preloadGiftSprites(): void {
  for (const src of Object.values(SPRITES)) void loadSprite(src).catch(() => undefined);
}

function spawn(list: Particle[], count: number, make: (index: number) => Particle) {
  for (let index = 0; index < count; index += 1) list.push(make(index));
}

function drawSprite(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement | undefined,
  x: number,
  y: number,
  size: number,
  rotation: number,
  alpha: number,
) {
  if (!image || !image.complete || alpha <= 0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = "source-over";
  ctx.drawImage(image, -size / 2, -size / 2, size, size);
  ctx.restore();
}

function vignette(ctx: CanvasRenderingContext2D, w: number, h: number, amount: number, warm: boolean) {
  if (amount <= 0) return;
  const glow = ctx.createRadialGradient(w * 0.5, h * 0.48, 8, w * 0.5, h * 0.52, Math.max(w, h) * 0.72);
  glow.addColorStop(0, warm ? `rgba(255, 214, 128, ${0.22 * amount})` : `rgba(125, 211, 252, ${0.2 * amount})`);
  glow.addColorStop(0.42, `rgba(3, 8, 22, ${0.08 * amount})`);
  glow.addColorStop(1, `rgba(3, 8, 22, ${0.58 * amount})`);
  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function paintParticles(ctx: CanvasRenderingContext2D, list: Particle[], dt: number) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let index = list.length - 1; index >= 0; index -= 1) {
    const particle = list[index];
    particle.life -= dt;
    if (particle.life <= 0) {
      list.splice(index, 1);
      continue;
    }
    particle.vy += particle.gravity * dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    const alpha = clamp01(particle.life / particle.max);
    const glow = ctx.createRadialGradient(particle.x, particle.y, 0, particle.x, particle.y, particle.size * 2.4);
    glow.addColorStop(0, particle.color);
    glow.addColorStop(1, "rgba(255,255,255,0)");
    ctx.globalAlpha = alpha;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size * 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function burst(list: Particle[], x: number, y: number, count: number, colors: string[], speed: number, gravity = 40) {
  spawn(list, count, (index) => {
    const angle = (Math.PI * 2 * index) / count + (index % 3) * 0.2;
    const kick = speed * (0.45 + (index % 5) * 0.12);
    return {
      x,
      y,
      vx: Math.cos(angle) * kick,
      vy: Math.sin(angle) * kick,
      life: 0.55 + (index % 4) * 0.12,
      max: 0.9,
      size: 2.2 + (index % 3),
      color: colors[index % colors.length],
      gravity,
    };
  });
}

function ring(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, alpha: number, color: string) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(x, y, radius, radius * 0.38, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function beams(ctx: CanvasRenderingContext2D, w: number, h: number, amount: number) {
  if (amount <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const side of [-1, 1]) {
    const grad = ctx.createLinearGradient(w * 0.5 + side * w * 0.46, h * 0.08, w * 0.5, h * 0.62);
    grad.addColorStop(0, `rgba(255, 236, 170, ${0.55 * amount})`);
    grad.addColorStop(1, "rgba(255, 214, 120, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(w * 0.5 + side * w * 0.42, 0);
    ctx.lineTo(w * 0.5 - 18, h * 0.7);
    ctx.lineTo(w * 0.5 + 18, h * 0.7);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function GiftStage({ token, giftId, qty }: { token: string; giftId: string; qty: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const queue = useRef<Fx[]>([]);
  const playing = useRef<Fx | null>(null);
  const started = useRef(0);
  const particles = useRef<Particle[]>([]);
  const marks = useRef({ impact: false, waves: 0, trail: 0 });
  const [combo, setCombo] = useState<Fx | null>(null);
  const comboToken = useRef("");

  useEffect(() => {
    preloadGiftSprites();
  }, []);

  useEffect(() => {
    if (!token || !giftId) return;
    queue.current = [...queue.current, { token, giftId, qty: qty || 1 }].slice(-8);
  }, [token, giftId, qty]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let last = performance.now();
    let alive = true;
    const host = canvas.closest(".gift-stage") as HTMLElement | null;
    const stage = canvas.closest(".pitch-stage") as HTMLElement | null;

    const resize = () => {
      if (!host) return;
      const rect = host.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
    };
    resize();
    const obs = new ResizeObserver(resize);
    if (host) obs.observe(host);

    const loop = (now: number) => {
      if (!alive) return;
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      const width = canvas.width;
      const height = canvas.height;
      const w = host?.clientWidth || width;
      const h = host?.clientHeight || height;
      const dpr = width / Math.max(1, w);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (!playing.current && queue.current.length) {
        playing.current = queue.current.shift() || null;
        started.current = now;
        particles.current = [];
        marks.current = { impact: false, waves: 0, trail: 0 };
      }
      const fx = playing.current;
      if (fx && comboToken.current !== fx.token) {
        comboToken.current = fx.token;
        setCombo(fx.qty >= 5 ? fx : null);
      }
      if (!fx) {
        stage?.classList.remove("gift-playing", "gift-shake");
        if (comboToken.current) {
          comboToken.current = "";
          setCombo(null);
        }
        frame = requestAnimationFrame(loop);
        return;
      }

      stage?.classList.add("gift-playing");
      const duration = (DURATION[fx.giftId] || 3200) * (reduce ? 0.6 : 1);
      const age = now - started.current;
      const t = clamp01(age / duration);
      const fadeIn = clamp01(t / 0.12);
      const fadeOut = t > 0.82 ? 1 - (t - 0.82) / 0.18 : 1;
      const show = fadeIn * fadeOut;
      const dense = densityOf(fx.qty) * (reduce ? 0.5 : 1);
      const warm = fx.giftId !== "rocket";
      vignette(ctx, w, h, show, warm);

      const sprite = SPRITES[fx.giftId] ? spriteCache.get(SPRITES[fx.giftId]) : undefined;

      if (fx.giftId === "rocket") {
        const flight = easeOut(clamp01((t - 0.08) / 0.62));
        const x = lerp(w * 0.16, w * 0.78, flight);
        const y = lerp(h * 0.78, h * 0.22, flight);
        const angle = Math.atan2(h * 0.22 - h * 0.78, w * 0.78 - w * 0.16);
        if (t < 0.16) {
          const flash = 1 - t / 0.16;
          ring(ctx, w * 0.16, h * 0.78, 12 + (1 - flash) * 46, flash, "rgba(125, 211, 252, 0.9)");
          ring(ctx, w * 0.16, h * 0.78, 8 + (1 - flash) * 28, flash, "rgba(253, 224, 138, 0.85)");
        }
        if (flight > 0 && flight < 1 && now - marks.current.trail > 16) {
          marks.current.trail = now;
          spawn(particles.current, Math.round(14 * dense), (index) => ({
            x: x - Math.cos(angle) * 28 + (index % 5) * 2,
            y: y - Math.sin(angle) * 28 + ((index % 4) - 1.5) * 3,
            vx: -Math.cos(angle) * (40 + index * 3) + ((index % 3) - 1) * 18,
            vy: -Math.sin(angle) * (40 + index * 3) + ((index % 5) - 2) * 12,
            life: 0.28 + (index % 4) * 0.06,
            max: 0.5,
            size: 2.4 + (index % 3),
            color: index % 2 ? "rgba(56, 189, 248, 0.95)" : "rgba(251, 146, 60, 0.95)",
            gravity: 8,
          }));
        }
        if (flight < 1) {
          const shake = reduce ? 0 : Math.sin(age / 28) * 1.8;
          ctx.save();
          ctx.translate(shake, -shake * 0.45);
          drawSprite(ctx, sprite, x, y, Math.min(w, h) * (0.42 + flight * 0.08), angle - ROCKET_NOSE, show);
          ctx.restore();
          stage?.classList.add("gift-shake");
        } else {
          stage?.classList.remove("gift-shake");
        }
        if (flight >= 0.98 && !marks.current.impact) {
          marks.current.impact = true;
          burst(particles.current, w * 0.78, h * 0.22, Math.round(64 * dense), [
            "rgba(253, 224, 138, 0.95)",
            "rgba(255, 255, 255, 0.95)",
            "rgba(56, 189, 248, 0.9)",
            "rgba(251, 146, 60, 0.9)",
          ], 180, 30);
        }
        if (marks.current.impact) {
          const boom = clamp01((t - 0.7) / 0.22);
          ring(ctx, w * 0.78, h * 0.24, 16 + boom * 70, (1 - boom) * show, "rgba(253, 224, 138, 0.9)");
        }
      } else if (fx.giftId === "trophy" || fx.giftId === "crown") {
        beams(ctx, w, h, show * Math.sin(Math.min(1, t / 0.28) * Math.PI));
        const drop = easeOut(clamp01(t / 0.42));
        const bob = Math.sin(age / 280) * 5;
        const size = Math.min(w, h) * (fx.giftId === "crown" ? 0.62 : 0.58);
        const spin = Math.sin(age / 520) * 0.08;
        drawSprite(ctx, sprite, w * 0.5, lerp(h * 0.08, h * 0.46, drop) + bob, size, spin, show);
        if (now - marks.current.trail > 40) {
          marks.current.trail = now;
          spawn(particles.current, Math.round(8 * dense), (index) => {
            const orbit = age / 420 + index;
            return {
              x: w * 0.5 + Math.cos(orbit) * (36 + index * 4),
              y: h * 0.62 - ((age / 18 + index * 16) % 90),
              vx: Math.cos(orbit) * 8,
              vy: -18 - (index % 3) * 8,
              life: 0.7,
              max: 0.7,
              size: 1.8 + (index % 2),
              color: index % 2 ? "rgba(253, 224, 138, 0.95)" : "rgba(255, 255, 255, 0.9)",
              gravity: -6,
            };
          });
        }
        if (t > 0.18 && Math.floor(age / 260) !== marks.current.waves) {
          marks.current.waves = Math.floor(age / 260);
          burst(particles.current, w * (0.18 + Math.random() * 0.64), h * 0.18, 5, ["rgba(255,255,255,0.95)"], 28, 0);
        }
      } else if (fx.giftId === "ball") {
        const flight = easeOut(clamp01(t / 0.72));
        const x = lerp(w * 0.12, w * 0.5, flight);
        const y = h * 0.62 - Math.sin(flight * Math.PI) * h * 0.38;
        if (now - marks.current.trail > 24) {
          marks.current.trail = now;
          spawn(particles.current, Math.round(6 * dense), (index) => ({
            x: x - 10,
            y: y + 6,
            vx: -30 - index * 6,
            vy: 8 + index * 3,
            life: 0.4,
            max: 0.4,
            size: 2.2,
            color: "rgba(253, 224, 138, 0.95)",
            gravity: 10,
          }));
        }
        drawSprite(ctx, sprite, x, y, Math.min(w, h) * 0.34, flight * 4.2, show);
        if (flight > 0.96 && !marks.current.impact) {
          marks.current.impact = true;
          burst(particles.current, w * 0.5, h * 0.64, Math.round(28 * dense), ["rgba(253,224,138,0.95)", "rgba(255,255,255,0.9)"], 120, 20);
        }
        if (marks.current.impact) {
          const wave = clamp01((t - 0.7) / 0.24);
          ring(ctx, w * 0.5, h * 0.66, 14 + wave * 54, (1 - wave) * show, "rgba(253, 224, 138, 0.9)");
          ring(ctx, w * 0.5, h * 0.66, 8 + wave * 78, (1 - wave) * 0.7 * show, "rgba(255, 255, 255, 0.7)");
        }
      } else if (fx.giftId === "fireworks") {
        const wave = Math.min(3, Math.floor(t * 4));
        if (wave >= marks.current.waves && t < 0.92) {
          marks.current.waves = wave + 1;
          const spots = [
            [0.28, 0.32],
            [0.68, 0.26],
            [0.46, 0.2],
            [0.74, 0.38],
          ];
          const [px, py] = spots[wave % spots.length];
          burst(particles.current, w * px, h * py, Math.round(42 * dense), [
            "rgba(253, 224, 138, 0.95)",
            "rgba(248, 113, 113, 0.92)",
            "rgba(96, 165, 250, 0.92)",
            "rgba(255, 255, 255, 0.95)",
          ], 150, 70);
        }
        const sweep = (t * 1.3) % 1;
        const grad = ctx.createLinearGradient(w * sweep - 36, 0, w * sweep + 36, h);
        grad.addColorStop(0, "rgba(255,255,255,0)");
        grad.addColorStop(0.5, `rgba(255, 236, 170, ${0.28 * show})`);
        grad.addColorStop(1, "rgba(255,255,255,0)");
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      } else {
        const colors = fx.giftId === "fire"
          ? ["rgba(251, 146, 60, 0.95)", "rgba(239, 68, 68, 0.9)", "rgba(253, 224, 138, 0.9)"]
          : ["rgba(253, 224, 138, 0.92)", "rgba(255, 255, 255, 0.88)", "rgba(125, 211, 252, 0.8)"];
        if (now - marks.current.trail > 36) {
          marks.current.trail = now;
          const count = fx.giftId === "fire" ? 12 : 8;
          spawn(particles.current, Math.round(count * dense), (index) => ({
            x: w * (0.18 + ((index * 17) % 64) / 100),
            y: fx.giftId === "fire" ? h * 0.78 : h * (0.28 + (index % 4) * 0.08),
            vx: ((index % 5) - 2) * 12,
            vy: fx.giftId === "fire" ? -70 - (index % 4) * 16 : -24 - (index % 3) * 10,
            life: 0.7,
            max: 0.7,
            size: fx.giftId === "fire" ? 3.4 : 2.2,
            color: colors[index % colors.length],
            gravity: fx.giftId === "fire" ? -8 : 16,
          }));
        }
        const wave = clamp01(t / 0.7);
        ring(ctx, w * 0.5, h * 0.62, 16 + wave * 80, (1 - wave) * show, "rgba(253, 224, 138, 0.75)");
        ring(ctx, w * 0.5, h * 0.62, 10 + wave * 110, (1 - wave) * 0.6 * show, "rgba(125, 211, 252, 0.55)");
      }

      paintParticles(ctx, particles.current, dt);

      if (t >= 1 && particles.current.length < 3) {
        playing.current = null;
        particles.current = [];
        stage?.classList.remove("gift-playing", "gift-shake");
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      obs.disconnect();
      stage?.classList.remove("gift-playing", "gift-shake");
    };
  }, []);

  return (
    <div className="gift-stage" aria-hidden="true">
      <div className="gift-stage-tilt">
        <canvas ref={canvasRef} />
      </div>
      {combo ? <div className="gift-combo-3d" key={combo.token}>×{combo.qty}</div> : null}
    </div>
  );
}
