import { clampFootballMinute, formatFootballMinute, parseFootballMinute } from "./football-clock";
import type { Match } from "./types";

const TICK_MS = 5000;
const lastShown = new Map<string, string>();

let now = Date.now();
const listeners = new Set<() => void>();
let timer: number | null = null;

function ensureClock(): void {
  if (timer != null || typeof window === "undefined") return;
  timer = window.setInterval(() => {
    now = Date.now();
    for (const listener of listeners) listener();
  }, TICK_MS);
}

export function subscribeLiveClock(listener: () => void): () => void {
  listeners.add(listener);
  now = Date.now();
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

export function useLiveClockTick(): number {
  return getLiveClock();
}

function halted(match: Match): boolean {
  return /^(中断|腰斩|暂停)$/.test(match.statusText || "") || match.statusText === "中场" || match.minute === "HT" || match.minute === "中场";
}

function minuteRank(label: string): number {
  const parsed = parseFootballMinute(label);
  if (!parsed) return -1;
  return parsed.base * 100 + parsed.extra;
}

export function liveMinuteLabel(match: Match, syncedAt?: number, clock = Date.now()): string {
  const raw = (match.minute || match.statusText || "").replace(/'/g, "").trim();
  if ((match.sport && match.sport !== "football") || /^(lsb-|bb-)/.test(match.id)) {
    if (match.state === "in" && (!raw || /^(NS|未开|进行中)$/i.test(raw))) return raw && raw !== "NS" && raw !== "未开" ? raw : "进行中";
    return raw;
  }
  if (halted(match) || match.state !== "in") return raw === "HT" ? "中场" : raw;
  if (match.period >= 5 || /点球|^点$|Pen|PSO/i.test(`${match.statusText || ""} ${match.minute || ""}`)) return "点球";
  if ((!raw || !/^\d/.test(raw)) && match.state === "in") {
    const kick = Date.parse(match.kickoff);
    if (Number.isFinite(kick)) {
      const elapsed = Math.max(1, Math.floor((clock - kick) / 60_000) + 1);
      if (elapsed <= 45) return String(elapsed);
      if (elapsed < 60) return "中场";
      return String(Math.min(90, elapsed - 15));
    }
  }
  if (!raw) return "";
  if (raw === "HT" || raw === "中场" || !/^\d+/.test(raw)) return raw;

  const parsed = parseFootballMinute(raw);
  if (!parsed) return raw;
  const synced = match.clockSyncedAt || syncedAt || 0;
  const running = match.timerRunning !== false;
  let base = parsed.base;
  let extra = parsed.extra;
  if (running && synced) {
    const elapsed = Math.max(0, Math.floor((clock - synced) / 1000));
    const seconds = Math.max(0, match.clockSeconds ?? 0) + elapsed;
    const advanced = Math.floor(seconds / 60);
    if (extra > 0 || base === 45 || base === 90) extra += advanced;
    else base += advanced;
    const clamped = clampFootballMinute(base, extra, match.period || (base > 45 || extra > 0 ? 2 : 1));
    base = clamped.base;
    extra = clamped.extra;
  }
  let label = extra > 0 ? `${base}+${extra}` : String(base);
  const previous = lastShown.get(match.id);
  if (previous && minuteRank(label) >= 0 && minuteRank(previous) > minuteRank(label) && match.state === "in" && !halted(match)) {
    label = previous;
  } else if (minuteRank(label) >= 0) {
    lastShown.set(match.id, label);
  }
  return label;
}

export function liveMinuteText(match: Match, syncedAt?: number, clock = Date.now()): string {
  const label = liveMinuteLabel(match, syncedAt, clock);
  if (!label) return "";
  return /^\d/.test(label) ? formatFootballMinute(Number(label.match(/^(\d+)/)?.[1] || 0), Number(label.match(/\+(\d+)/)?.[1] || 0)) : label;
}
