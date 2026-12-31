export const DISPLAY_TZ = "Asia/Singapore";

export function singaporeNow(date = new Date()): Date {
  return date;
}

export function formatSingaporeDate(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: DISPLAY_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** ESPN kickoffs such as `2026-12-31T00:00Z` become a full ISO instant. */
export function fullKickoffIso(value: string): string {
  const raw = (value || "").trim();
  if (!raw) return "";
  const short = raw.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})Z$/);
  const parsed = Date.parse(short ? `${short[1]}:00.000Z` : raw);
  if (!Number.isFinite(parsed)) return raw;
  return new Date(parsed).toISOString();
}

export function formatSingaporeTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--:--";
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: DISPLAY_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

export function formatSingaporeClock(date = new Date()): string {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: DISPLAY_TZ,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

export function singaporeDateOf(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return formatSingaporeDate(d);
}

export function formatSingaporeWeekday(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const utc = Date.UTC(y, (m || 1) - 1, d || 1, 4, 0, 0);
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: DISPLAY_TZ,
    weekday: "short",
  }).format(new Date(utc));
}

export function shiftSingaporeDate(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const utc = Date.UTC(y, m - 1, d + days, 4, 0, 0);
  return formatSingaporeDate(new Date(utc));
}

/** ESPN `dates=` is a US calendar day. Cover the Singapore day with padding. */
export function espnDatesForSingaporeDay(ymd: string): string[] {
  const prev = shiftSingaporeDate(ymd, -1).replaceAll("-", "");
  const cur = ymd.replaceAll("-", "");
  const next = shiftSingaporeDate(ymd, 1).replaceAll("-", "");
  return [prev, cur, next];
}

export function isValidYmd(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  return utc.getUTCFullYear() === year && utc.getUTCMonth() === month - 1 && utc.getUTCDate() === day;
}

/** Kickoff strings such as `2026-12-30T19:45Z` and `2026-12-30T19:45:00.000Z` share one UTC+8 date. */
export function alignKickoffDate<T extends { kickoff?: string; kickoffTime?: string; singaporeDate?: string }>(match: T): T {
  if (!match.kickoff || !Number.isFinite(Date.parse(match.kickoff))) return match;
  const singaporeDate = singaporeDateOf(match.kickoff);
  const kickoffTime = formatSingaporeTime(match.kickoff);
  if (!singaporeDate || (singaporeDate === match.singaporeDate && kickoffTime === match.kickoffTime)) return match;
  return { ...match, singaporeDate, kickoffTime };
}

/** Football matchday in UTC+8: the selected date, plus the next morning before 11:00. */
export function inFootballMatchday(singaporeDate: string, kickoffTime: string, date: string): boolean {
  if (!singaporeDate || !date) return false;
  if (singaporeDate === date) return true;
  return singaporeDate === shiftSingaporeDate(date, 1) && Boolean(kickoffTime) && kickoffTime < "11:00";
}

/** A date list keeps that matchday. Today's list may also keep a match that is still live after midnight. */
export function belongsOnFootballDate(
  match: { singaporeDate?: string; kickoffTime?: string; state?: string },
  date: string,
  today = formatSingaporeDate(),
): boolean {
  if (inFootballMatchday(match.singaporeDate || "", match.kickoffTime || "", date)) return true;
  return date === today && match.state === "in";
}

export function scopeFootballDateList<T extends { singaporeDate?: string; kickoffTime?: string; state?: string }>(
  matches: T[],
  date: string,
  today = formatSingaporeDate(),
): T[] {
  return matches.filter((match) => belongsOnFootballDate(match, date, today));
}
