export interface BetsTimerClock {
  minute: string;
  statusText: string;
  clockSeconds: number | null;
  timerRunning: boolean;
  period: number;
}

function asInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.trunc(parsed) : null;
  }
  return null;
}

function runningFlag(value: unknown): boolean {
  return value === 1 || value === "1" || value === true;
}

/** BetsAPI `tm` is completed minutes. 599 shows the current running minute. */
export function betsDisplayClock(timer: Record<string, unknown> | null | undefined): BetsTimerClock {
  const row = timer && typeof timer === "object" ? timer : {};
  const tm = asInt(row.tm);
  const ts = asInt(row.ts);
  const ta = asInt(row.ta) ?? 0;
  const md = asInt(row.md);
  const running = runningFlag(row.tt);
  if (tm == null) {
    return { minute: "进行中", statusText: "进行中", clockSeconds: ts, timerRunning: running, period: 1 };
  }
  const firstHalf = md == null ? tm < 45 : md <= 0;
  if (!running && (tm === 45 || (firstHalf && tm >= 45))) {
    return { minute: "HT", statusText: "中场", clockSeconds: ts, timerRunning: false, period: 1 };
  }
  const seconds = ts == null ? 0 : Math.max(0, Math.min(59, ts));
  const current = tm + 1;
  const period = md != null && md >= 1 || tm > 45 || (!firstHalf && tm >= 45) ? 2 : 1;
  let label: string;
  if (period <= 1 && (tm >= 45 || current > 45)) {
    const extra = ta > 0 ? ta : Math.max(0, current - 45);
    label = extra > 0 ? `45+${extra}'` : "45+'";
  } else if (period >= 2 && (tm >= 90 || current > 90)) {
    const extra = ta > 0 ? ta : Math.max(0, current - 90);
    label = extra > 0 ? `90+${extra}'` : "90+'";
  } else {
    label = `${Math.max(1, current)}'`;
  }
  return {
    minute: label,
    statusText: label,
    clockSeconds: ts,
    timerRunning: running,
    period,
  };
}

export function parseFootballMinute(raw: string): { base: number; extra: number } | null {
  const text = raw.replace(/'/g, "").trim();
  const match = text.match(/^(\d+)(?:\+(\d+))?$/);
  if (!match) return null;
  return { base: Number(match[1]), extra: Number(match[2] || 0) };
}

export function formatFootballMinute(base: number, extra = 0): string {
  return extra > 0 ? `${base}+${extra}'` : `${base}'`;
}

const MAX_STOPPAGE = 15;

export function clampFootballMinute(base: number, extra: number, period: number): { base: number; extra: number } {
  if (period <= 1 && base >= 45) {
    return { base: 45, extra: Math.min(MAX_STOPPAGE, Math.max(extra, base - 45)) };
  }
  if (period >= 2 && base >= 90) {
    return { base: 90, extra: Math.min(MAX_STOPPAGE, Math.max(extra, base - 90)) };
  }
  if (extra > MAX_STOPPAGE && (base === 45 || base === 90)) {
    return { base, extra: MAX_STOPPAGE };
  }
  return { base, extra };
}

function haltedClock(minute: string, statusText: string): boolean {
  return /^(中断|腰斩|暂停)$/.test(statusText || "") || statusText === "中场" || minute === "HT" || minute === "中场";
}

const globalClocks = globalThis as typeof globalThis & { __k3SourceClocks?: Map<string, { minute: string; syncedAt: number }> };
const sourceClocks = globalClocks.__k3SourceClocks ?? new Map<string, { minute: string; syncedAt: number }>();
globalClocks.__k3SourceClocks = sourceClocks;

/** Keep the previous sync time when the upstream minute has not moved, so a repeated stale clock still advances locally. */
export function holdFootballClock<T extends {
  id: string;
  state: string;
  minute: string;
  statusText: string;
  clockSyncedAt?: number | null;
  timerRunning?: boolean;
}>(match: T, now = Date.now()): T {
  if (match.state !== "in") return match;
  const minute = (match.minute || match.statusText || "").replace(/'/g, "").trim();
  const previous = sourceClocks.get(match.id);
  if (previous && previous.minute === minute && match.timerRunning !== false && !haltedClock(match.minute, match.statusText)) {
    return { ...match, clockSyncedAt: previous.syncedAt };
  }
  const syncedAt = match.clockSyncedAt || now;
  sourceClocks.set(match.id, { minute, syncedAt });
  if (sourceClocks.size > 4_000) {
    const oldest = sourceClocks.keys().next().value;
    if (oldest) sourceClocks.delete(oldest);
  }
  return { ...match, clockSyncedAt: syncedAt };
}

/** Advance a running football clock from the last upstream sync. Halftime and a stopped timer stay put. */
export function advanceFootballClock<T extends {
  state: string;
  minute: string;
  statusText: string;
  clockSeconds: number | null;
  clockSyncedAt?: number | null;
  timerRunning?: boolean;
  period: number;
  sport?: string;
}>(match: T, now = Date.now()): T {
  if (match.state !== "in") return match;
  if (match.sport && match.sport !== "football") return match;
  if (haltedClock(match.minute, match.statusText)) {
    if (match.minute === "HT" || match.statusText === "HT" || match.statusText === "中场" || match.minute === "中场") {
      return { ...match, minute: "HT", statusText: "中场", timerRunning: false };
    }
    return match;
  }
  if (match.timerRunning === false) return match;
  const raw = (match.minute || match.statusText || "").replace(/'/g, "").trim();
  const parsed = parseFootballMinute(raw);
  const synced = match.clockSyncedAt || 0;
  if (!parsed || !synced) return match;
  const elapsed = Math.max(0, Math.floor((now - synced) / 1000));
  if (elapsed < 60) return match;
  const seconds = Math.max(0, match.clockSeconds ?? 0) + elapsed;
  const advanced = Math.floor(seconds / 60);
  let base = parsed.base;
  let extra = parsed.extra;
  if (extra > 0 || base === 45 || base === 90) extra += advanced;
  else base += advanced;
  const period = match.period || (base > 45 ? 2 : 1);
  const clamped = clampFootballMinute(base, extra, period);
  const label = formatFootballMinute(clamped.base, clamped.extra);
  return {
    ...match,
    minute: label,
    statusText: label,
    clockSeconds: seconds % 60,
    clockSyncedAt: now,
    period,
  };
}
