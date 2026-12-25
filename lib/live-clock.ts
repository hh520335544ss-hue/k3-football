import type { Match } from "./types";

let now = Date.now();
const listeners = new Set<() => void>();
let timer: number | null = null;

function ensureClock(): void {
  if (timer != null || typeof window === "undefined") return;
  timer = window.setInterval(() => {
    now = Date.now();
    for (const listener of listeners) listener();
  }, 1000);
}

export function subscribeLiveClock(listener: () => void): () => void {
  listeners.add(listener);
  ensureClock();
  return () => {
    listeners.delete(listener);
    if (!listeners.size && timer != null) {
      window.clearInterval(timer);
      timer = null;
    }
  };
}

export function getLiveClock(): number {
  return now;
}

export function liveMinuteLabel(match: Match, syncedAt?: number, clock = Date.now()): string {
  const raw = (match.minute || match.statusText || "").replace(/'/g, "").trim();
  if ((!raw || !/^\d/.test(raw)) && match.state === "in" && (!match.sport || match.sport === "football")) {
    const kick = Date.parse(match.kickoff);
    if (Number.isFinite(kick)) {
      const elapsed = Math.max(1, Math.floor((clock - kick) / 60_000));
      if (elapsed <= 45) return String(elapsed);
      if (elapsed < 60) return "中场";
      return String(Math.min(90, elapsed - 15));
    }
  }
  if (!raw) return "";
  if (match.sport && match.sport !== "football") return raw;
  if (raw === "HT" || raw === "中场" || !/^\d+/.test(raw) || !syncedAt) return raw;
  const base = Number(raw.match(/^(\d+)/)?.[1] || 0);
  const extra = Number(raw.match(/\+(\d+)/)?.[1] || 0);
  const advanced = Math.min(2, Math.floor((clock - syncedAt) / 60_000));
  return extra ? `${base}+${extra + advanced}` : `${base + advanced}`;
}
