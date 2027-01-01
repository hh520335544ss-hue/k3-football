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
    return { minute: "HT", statusText: "中场", clockSeconds: null, timerRunning: false, period: 1 };
  }
  const current = tm + 1;
  // BetsAPI sometimes leaves tt=1 running through half-time (e.g. tm=55..60 with md=0).
  if (firstHalf && tm >= 45 && current - 45 > Math.max(ta > 0 ? ta + 2 : 0, MAX_FIRST_HALF_STOPPAGE)) {
    return { minute: "HT", statusText: "中场", clockSeconds: null, timerRunning: false, period: 1 };
  }
  const period = md != null && md >= 1 || tm > 45 || (!firstHalf && tm >= 45) ? 2 : 1;
  let label: string;
  if (period <= 1 && (tm >= 45 || current > 45)) {
    const extra = Math.min(MAX_FIRST_HALF_STOPPAGE, ta > 0 ? ta : Math.max(0, current - 45));
    label = extra > 0 ? `45+${extra}'` : "45+'";
  } else if (period >= 2 && (tm >= 90 || current > 90)) {
    const extra = Math.min(MAX_SECOND_HALF_STOPPAGE, ta > 0 ? ta : Math.max(0, current - 90));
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

const MAX_FIRST_HALF_STOPPAGE = 10;
const MAX_SECOND_HALF_STOPPAGE = 15;
const MAX_STOPPAGE = MAX_SECOND_HALF_STOPPAGE;
const CONFIRM_AFTER_MS = 130 * 60_000;
const FINISH_AFTER_MS = 150 * 60_000;
const HALF_BREAK_MIN = 15;

export function minuteRankValue(base: number, extra: number): number {
  return base * 100 + extra;
}

/** Highest football minute the kickoff clock can justify, including a 15-minute break before the second half. */
export function kickoffImpliedMinute(kickoff: string, period: number, now = Date.now()): { base: number; extra: number } | null {
  const kick = Date.parse(kickoff || "");
  if (!Number.isFinite(kick) || now < kick) return null;
  const ageMin = (now - kick) / 60_000;
  const firstHalfDisplay = Math.floor(ageMin) + 1;
  if (period <= 1) {
    if (firstHalfDisplay <= 45) return { base: Math.max(1, firstHalfDisplay), extra: 0 };
    return { base: 45, extra: Math.max(0, firstHalfDisplay - 45) };
  }
  const played = Math.floor(Math.max(0, ageMin - HALF_BREAK_MIN)) + 1;
  if (period >= 3) {
    const extraPlayed = Math.max(91, played);
    return { base: Math.min(130, extraPlayed), extra: 0 };
  }
  if (played <= 90) return { base: Math.max(46, played), extra: 0 };
  return { base: 90, extra: played - 90 };
}

export function minuteExceedsKickoff(minute: string, kickoff: string, period: number, now = Date.now()): boolean {
  const parsed = parseFootballMinute((minute || "").replace(/'/g, ""));
  const implied = kickoffImpliedMinute(kickoff, period, now);
  if (!parsed || !implied) return false;
  return minuteRankValue(parsed.base, parsed.extra) > minuteRankValue(implied.base, implied.extra);
}

export function capMinuteToKickoff(minute: string, kickoff: string, period: number, now = Date.now()): string {
  const parsed = parseFootballMinute((minute || "").replace(/'/g, ""));
  const implied = kickoffImpliedMinute(kickoff, period, now);
  if (!parsed || !implied) return minute;
  if (minuteRankValue(parsed.base, parsed.extra) <= minuteRankValue(implied.base, implied.extra)) return minute;
  return formatFootballMinute(implied.base, implied.extra);
}

export function extraTimeClock(minute: string, statusText = "", period = 0): boolean {
  if (period >= 3) return true;
  const blob = `${minute || ""} ${statusText || ""}`;
  if (/加时|点球/.test(blob)) return true;
  const parsed = parseFootballMinute((minute || statusText || "").replace(/'/g, "").replace(/^加时\s*/, ""));
  return Boolean(parsed && parsed.base > 90 && parsed.base <= 130 && parsed.extra === 0);
}

export function stoppagePastConfirm(minute: string, statusText = ""): boolean {
  if (extraTimeClock(minute, statusText)) return false;
  const parsed = parseFootballMinute((minute || statusText || "").replace(/'/g, ""));
  if (!parsed) return false;
  return parsed.base === 90 && parsed.extra >= 7;
}

export function kickoffAgeMs(kickoff: string, now = Date.now()): number {
  const kick = Date.parse(kickoff || "");
  return Number.isFinite(kick) ? now - kick : 0;
}

export function pickElapsedMinute(left: string, right: string, kickoff: string, period: number, now = Date.now()): string {
  const implied = kickoffImpliedMinute(kickoff, clockPeriod(left || right, period) === 2 || clockPeriod(right || left, period) === 2 ? 2 : clockPeriod(left || right, period), now);
  const score = (minute: string) => {
    const parsed = parseFootballMinute((minute || "").replace(/'/g, ""));
    if (!parsed) return Number.POSITIVE_INFINITY;
    const capped = implied && minuteRankValue(parsed.base, parsed.extra) > minuteRankValue(implied.base, implied.extra)
      ? implied
      : parsed;
    if (!implied) return -minuteRankValue(capped.base, capped.extra);
    return Math.abs(minuteRankValue(capped.base, capped.extra) - minuteRankValue(implied.base, implied.extra));
  };
  const leftScore = score(left);
  const rightScore = score(right);
  const chosen = rightScore < leftScore ? right : left;
  return kickoff ? capMinuteToKickoff(chosen, kickoff, period, now) : chosen;
}

export { CONFIRM_AFTER_MS, FINISH_AFTER_MS };

export function clampFootballMinute(base: number, extra: number, period: number): { base: number; extra: number } {
  if (period >= 3 && base > 90 && base <= 130) return { base, extra: 0 };
  if (period <= 1 && base >= 45) {
    return { base: 45, extra: Math.min(MAX_FIRST_HALF_STOPPAGE, Math.max(extra, base - 45)) };
  }
  if (period >= 2 && base >= 90) {
    return { base: 90, extra: Math.min(MAX_SECOND_HALF_STOPPAGE, Math.max(extra, base - 90)) };
  }
  if (base === 45 && extra > MAX_FIRST_HALF_STOPPAGE) {
    return { base: 45, extra: MAX_FIRST_HALF_STOPPAGE };
  }
  if (base === 90 && extra > MAX_SECOND_HALF_STOPPAGE) {
    return { base: 90, extra: MAX_SECOND_HALF_STOPPAGE };
  }
  return { base, extra };
}

/** Derive an approximate clock from kickoff when a live feed omits the minute (e.g. "进行中"). */
export function kickoffEstimatedClock(kickoff: string, now = Date.now()): {
  minute: string;
  statusText: string;
  period: number;
  timerRunning: boolean;
} | null {
  const kick = Date.parse(kickoff || "");
  if (!Number.isFinite(kick) || now < kick) return null;
  const ageMin = (now - kick) / 60_000;
  if (ageMin < 45) {
    const label = `${Math.max(1, Math.floor(ageMin) + 1)}'`;
    return { minute: label, statusText: label, period: 1, timerRunning: true };
  }
  if (ageMin < 45 + HALF_BREAK_MIN) {
    return { minute: "HT", statusText: "中场", period: 1, timerRunning: false };
  }
  const played = Math.floor(ageMin - HALF_BREAK_MIN) + 1;
  if (played <= 90) {
    const label = `${Math.max(46, played)}'`;
    return { minute: label, statusText: label, period: 2, timerRunning: true };
  }
  const extra = Math.min(MAX_SECOND_HALF_STOPPAGE, played - 90);
  const label = formatFootballMinute(90, extra);
  return { minute: label, statusText: label, period: 2, timerRunning: true };
}

export function clockPeriod(minute: string, period = 1): number {
  if (period >= 3 || extraTimeClock(minute, "", period)) return Math.max(period, 3);
  const parsed = parseFootballMinute((minute || "").replace(/'/g, ""));
  if (!parsed) return period >= 2 ? 2 : 1;
  if (parsed.base >= 46) return 2;
  if (parsed.base < 45) return 1;
  return period >= 2 ? 2 : 1;
}

export function clockConfirmLabel(minute: string, statusText: string, kickoff: string, now = Date.now()): string {
  if (extraTimeClock(minute, statusText)) return "";
  const age = kickoffAgeMs(kickoff, now);
  if (age >= CONFIRM_AFTER_MS) return "待确认";
  if (stoppagePastConfirm(minute, statusText)) return "补时";
  return "";
}

function haltedClock(minute: string, statusText: string): boolean {
  return /^(中断|腰斩|暂停|补时|待确认)$/.test(statusText || "")
    || /^(中断|腰斩|暂停|补时|待确认|HT|中场)$/.test(minute || "")
    || statusText === "中场";
}

const globalClocks = globalThis as typeof globalThis & { __k3SourceClocks?: Map<string, { minute: string; syncedAt: number; seconds: number | null }> };
const sourceClocks = globalClocks.__k3SourceClocks ?? new Map<string, { minute: string; syncedAt: number; seconds: number | null }>();
globalClocks.__k3SourceClocks = sourceClocks;

/** Keep the previous sync time when the upstream minute has not moved, so a repeated stale clock still advances locally. */
export function holdFootballClock<T extends {
  id: string;
  state: string;
  minute: string;
  statusText: string;
  clockSeconds?: number | null;
  clockSyncedAt?: number | null;
  timerRunning?: boolean;
}>(match: T, now = Date.now()): T {
  if (match.state !== "in") return match;
  const minute = (match.minute || match.statusText || "").replace(/'/g, "").trim();
  const previous = sourceClocks.get(match.id);
  if (previous && previous.minute === minute && match.timerRunning !== false && !haltedClock(match.minute, match.statusText)) {
    const incoming = match.clockSeconds;
    const rewound = (incoming == null || incoming <= 0) && (previous.seconds ?? 0) > 0;
    return {
      ...match,
      clockSyncedAt: previous.syncedAt,
      clockSeconds: rewound ? previous.seconds : (incoming ?? previous.seconds ?? match.clockSeconds ?? null),
    };
  }
  const syncedAt = match.clockSyncedAt || now;
  sourceClocks.set(match.id, { minute, syncedAt, seconds: match.clockSeconds ?? null });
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
  kickoff?: string;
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
  const seconds = Math.max(0, match.clockSeconds ?? 0) + elapsed;
  if (seconds < 60) return match;
  const advanced = Math.floor(seconds / 60);
  let base = parsed.base;
  let extra = parsed.extra;
  if (extra > 0 || base === 45 || base === 90) extra += advanced;
  else base += advanced;
  const period = extraTimeClock(match.minute, match.statusText, match.period) ? Math.max(match.period || 3, 3) : (match.period || (base > 45 ? 2 : 1));
  if (period <= 1 && base >= 45 && Math.max(extra, base - 45) > MAX_FIRST_HALF_STOPPAGE) {
    return { ...match, minute: "HT", statusText: "中场", clockSeconds: null, clockSyncedAt: now, timerRunning: false, period: 1 };
  }
  const clamped = clampFootballMinute(base, extra, period);
  let label = formatFootballMinute(clamped.base, clamped.extra);
  if (match.kickoff) label = capMinuteToKickoff(label, match.kickoff, period, now);
  return {
    ...match,
    minute: label,
    statusText: label,
    clockSeconds: seconds % 60,
    clockSyncedAt: now,
    period,
  };
}

export function settleFootballClock<T extends {
  id: string;
  state: string;
  minute: string;
  statusText: string;
  clockSeconds: number | null;
  clockSyncedAt?: number | null;
  timerRunning?: boolean;
  period: number;
  sport?: string;
  kickoff?: string;
  finishKind?: string;
}>(match: T, now = Date.now()): T {
  const finished = match.state === "post" || /^(完场|FT|结束)$/i.test(match.statusText || "") || /^(FT|完场)$/i.test(match.minute || "");
  if (finished) {
    const keep = /点球完|加时完|完场/.test(match.statusText || "") ? match.statusText : "完场";
    return { ...match, state: "post", statusText: keep, minute: "", timerRunning: false, clockSeconds: null, clockSyncedAt: now };
  }
  if (match.state !== "in") return match;
  const age = kickoffAgeMs(match.kickoff || "", now);
  const extraLive = extraTimeClock(match.minute, match.statusText, match.period);
  const finishAfter = extraLive ? 210 * 60_000 : FINISH_AFTER_MS;
  if (age >= finishAfter) {
    return { ...match, state: "post", statusText: extraLive && /点球/.test(`${match.statusText} ${match.minute}`) ? "点球完" : extraLive ? "加时完" : "完场", minute: "", timerRunning: false, clockSeconds: null, clockSyncedAt: now };
  }
  const confirm = clockConfirmLabel(match.minute, match.statusText, match.kickoff || "", now);
  if (confirm) {
    return { ...match, minute: confirm, statusText: confirm, timerRunning: false, clockSyncedAt: now };
  }
  // Fill missing minute ("进行中" / empty) from kickoff when a live feed omits timer data.
  const rawLabel = (match.minute || match.statusText || "").trim();
  if ((!rawLabel || rawLabel === "进行中") && match.kickoff) {
    const est = kickoffEstimatedClock(match.kickoff, now);
    if (est) {
      match = {
        ...match,
        minute: est.minute,
        statusText: est.statusText,
        period: est.period,
        timerRunning: est.timerRunning,
        clockSeconds: est.timerRunning ? (match.clockSeconds ?? 0) : null,
        clockSyncedAt: now,
      };
    }
  }
  const held = holdFootballClock(match, now);
  const advanced = advanceFootballClock(held, now);
  const period = clockPeriod(advanced.minute || advanced.statusText, extraTimeClock(advanced.minute, advanced.statusText, advanced.period) ? Math.max(advanced.period || 3, 3) : (advanced.period || 1));
  // Clamp raw upstream stoppage (e.g. 45+15' -> HT if past 55 min from kickoff, else 45+10').
  let normalized = advanced;
  const parsedNorm = parseFootballMinute((normalized.minute || normalized.statusText || "").replace(/'/g, ""));
  if (parsedNorm) {
    if (period <= 1 && parsedNorm.base === 45 && parsedNorm.extra > MAX_FIRST_HALF_STOPPAGE) {
      normalized = { ...normalized, minute: "HT", statusText: "中场", clockSeconds: null, timerRunning: false, period: 1 };
    } else if (period <= 1 && parsedNorm.base === 45 && parsedNorm.extra >= MAX_FIRST_HALF_STOPPAGE && age > 55 * 60_000 && age <= 68 * 60_000) {
      normalized = { ...normalized, minute: "HT", statusText: "中场", clockSeconds: null, timerRunning: false, period: 1 };
    } else {
      const clamped = clampFootballMinute(parsedNorm.base, parsedNorm.extra, period);
      const clampedLabel = formatFootballMinute(clamped.base, clamped.extra);
      if (clampedLabel !== normalized.minute) {
        normalized = { ...normalized, minute: clampedLabel, statusText: clampedLabel, period };
      }
    }
  }
  if (!normalized.kickoff) return normalized;
  const capped = capMinuteToKickoff(normalized.minute || normalized.statusText, normalized.kickoff, period, now);
  const next = capped === normalized.minute ? normalized : { ...normalized, minute: capped, statusText: capped, period };
  const again = clockConfirmLabel(next.minute, next.statusText, next.kickoff || "", now);
  if (again) return { ...next, minute: again, statusText: again, timerRunning: false, clockSyncedAt: now };
  if (extraTimeClock(next.minute, next.statusText, next.period) && next.state === "in") {
    const clock = (next.minute || next.statusText || "").replace(/^加时\s*/, "").trim();
    const label = clock && clock !== "加时" ? `加时 ${clock.replace(/'/g, "")}'` : "加时";
    return { ...next, statusText: label, period: Math.max(next.period || 3, 3) };
  }
  return next;
}
