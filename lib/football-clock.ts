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

export function clampFootballMinute(base: number, extra: number, period: number): { base: number; extra: number } {
  if (period <= 1 && base >= 45) {
    return { base: 45, extra: Math.max(extra, base - 45) };
  }
  if (period >= 2 && base >= 90) {
    return { base: 90, extra: Math.max(extra, base - 90) };
  }
  return { base, extra };
}
