type Json = Record<string, unknown>;

export type BetsKind = "live" | "list" | "detail" | "odds" | "corner" | "other";

const HOST = "https://api.b365api.com";
const UA = "Mozilla/5.0 (compatible; LvyinDingpan/1.0)";
const MAX_CONCURRENT = 2;
const GAP_MS = 180;
const COOLDOWN_MS = 60_000;
const DEFAULT_LIMIT = 3600;
const LOW_RATIO = 0.25;
const LIVE_ONLY_RATIO = 0.10;
const HOUR_LOG_MS = 5 * 60_000;

const KIND_RANK: Record<BetsKind, number> = {
  live: 0,
  list: 1,
  detail: 2,
  odds: 3,
  other: 3,
  corner: 4,
};

const inflight = new Map<string, Promise<Json>>();
const waiters: Array<{ rank: number; resolve: () => void }> = [];
let active = 0;
let nextSlot = 0;
let cooldownUntil = 0;
let upstreamCalls = 0;
let rateLimitHits = 0;
let limit = DEFAULT_LIMIT;
let remaining: number | null = null;
let resetAt = 0;
let hourKey = "";
let hourLoggedAt = 0;
const hourCounts: Record<BetsKind, number> = {
  live: 0,
  list: 0,
  detail: 0,
  odds: 0,
  corner: 0,
  other: 0,
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function singaporeToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Singapore",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function currentHourKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 13);
}

function resetHourCounts(): void {
  hourCounts.live = 0;
  hourCounts.list = 0;
  hourCounts.detail = 0;
  hourCounts.odds = 0;
  hourCounts.corner = 0;
  hourCounts.other = 0;
}

function logHour(label: string, key: string): void {
  const total = hourCounts.live + hourCounts.list + hourCounts.detail + hourCounts.odds + hourCounts.corner + hourCounts.other;
  console.info(`[betsapi] ${label} hour=${key} live=${hourCounts.live} list=${hourCounts.list} detail=${hourCounts.detail} odds=${hourCounts.odds} corner=${hourCounts.corner} other=${hourCounts.other} total=${total} remaining=${remaining ?? "?"} limit=${limit}`);
}

function rollHour(now = Date.now()): void {
  const key = currentHourKey(now);
  if (!hourKey) {
    hourKey = key;
    hourLoggedAt = now;
    return;
  }
  if (key !== hourKey) {
    logHour("hourly", hourKey);
    hourKey = key;
    resetHourCounts();
    hourLoggedAt = now;
    return;
  }
  if (now - hourLoggedAt >= HOUR_LOG_MS) {
    logHour("hour-progress", hourKey);
    hourLoggedAt = now;
  }
}

function noteCall(kind: BetsKind): void {
  rollHour();
  hourCounts[kind] += 1;
  upstreamCalls += 1;
}

export function classifyBetsRequest(path: string): BetsKind {
  const lower = path.toLowerCase();
  if (lower.includes("/events/inplay")) return "live";
  if (lower.includes("/events/upcoming") || lower.includes("/events/ended")) return "list";
  if (lower.includes("odds_market=4") && !lower.includes("1,2,3")) return "corner";
  if (lower.includes("/odds")) return "odds";
  if (lower.includes("/event/view") || lower.includes("/event/lineup") || lower.includes("/event/history") || lower.includes("/event/stats")) return "detail";
  return "other";
}

export function betsDayFromPath(path: string): string {
  const hit = path.match(/[?&]day=(\d{8})/);
  if (!hit) return "";
  return `${hit[1].slice(0, 4)}-${hit[1].slice(4, 6)}-${hit[1].slice(6, 8)}`;
}

function remainingRatio(): number | null {
  if (remaining == null || limit <= 0) return null;
  return remaining / limit;
}

function isTodayDate(date: string): boolean {
  if (!date) return true;
  const today = singaporeToday();
  if (date === today) return true;
  if (/^\d{8}$/.test(date)) return `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}` === today;
  return false;
}

export function betsBudgetAllows(kind: BetsKind, date = ""): boolean {
  if (betsCoolingDown()) return false;
  if (resetAt && Date.now() >= resetAt && remaining != null && remaining <= 0) {
    remaining = limit;
    resetAt = 0;
  }
  const ratio = remainingRatio();
  if (ratio == null) return true;
  if (remaining != null && remaining <= 0) return false;
  if (ratio < LIVE_ONLY_RATIO) return kind === "live";
  if (ratio < LOW_RATIO) {
    if (kind === "corner") return false;
    if ((kind === "list" || kind === "odds" || kind === "other") && date && !isTodayDate(date)) return false;
    return true;
  }
  return true;
}

export function betsBudgetSnapshot(): { remaining: number | null; limit: number; resetAt: number; ratio: number | null; counts: Record<BetsKind, number> } {
  rollHour();
  return { remaining, limit, resetAt, ratio: remainingRatio(), counts: { ...hourCounts } };
}

export function setBetsBudgetForTest(next: { remaining: number | null; limit?: number; resetAt?: number; cooldownUntil?: number }): void {
  remaining = next.remaining;
  if (next.limit != null) limit = next.limit;
  resetAt = next.resetAt ?? 0;
  cooldownUntil = next.cooldownUntil ?? 0;
}

export function resetBetsBudgetForTest(): void {
  remaining = null;
  limit = DEFAULT_LIMIT;
  resetAt = 0;
  cooldownUntil = 0;
  resetHourCounts();
  hourKey = "";
}

async function acquire(rank: number): Promise<void> {
  while (active >= MAX_CONCURRENT) {
    await new Promise<void>((resolve) => {
      waiters.push({ rank, resolve });
      waiters.sort((a, b) => a.rank - b.rank);
    });
  }
  active += 1;
  const now = Date.now();
  const wait = Math.max(0, nextSlot - now);
  nextSlot = Math.max(now, nextSlot) + GAP_MS;
  if (wait) await sleep(wait);
}

function release(): void {
  active = Math.max(0, active - 1);
  waiters.sort((a, b) => a.rank - b.rank);
  const next = waiters.shift();
  if (next) next.resolve();
}

function parseReset(raw: string | null): number {
  const reset = Number(raw);
  if (!Number.isFinite(reset) || reset <= 0) return 0;
  if (reset < 1_000_000_000) return Date.now() + reset * 1000;
  return reset * 1000;
}

function noteRateLimit(headers: Headers): void {
  const nextRemaining = Number(headers.get("x-ratelimit-remaining"));
  const nextLimit = Number(headers.get("x-ratelimit-limit"));
  const resetMs = parseReset(headers.get("x-ratelimit-reset"));
  if (Number.isFinite(nextLimit) && nextLimit > 0) limit = nextLimit;
  if (Number.isFinite(nextRemaining)) remaining = Math.max(0, nextRemaining);
  if (resetMs) resetAt = resetMs;
  if (Number.isFinite(nextRemaining) && nextRemaining <= 0) {
    cooldownUntil = Math.max(cooldownUntil, (resetMs || Date.now() + COOLDOWN_MS) + 1500);
  }
}

export function betsCoolingDown(): boolean {
  return Date.now() < cooldownUntil;
}

export function betsUpstreamCalls(): number {
  return upstreamCalls;
}

export function betsRateLimitHits(): number {
  return rateLimitHits;
}

export async function fetchBetsApi(path: string, token: string, chinese = false, date = ""): Promise<Json> {
  const key = `${token.slice(-6)}:${chinese ? "zh" : "en"}:${path}`;
  const pending = inflight.get(key);
  if (pending) return pending;
  const kind = classifyBetsRequest(path);
  const scopeDate = date || betsDayFromPath(path);
  const job = (async () => {
    if (!betsBudgetAllows(kind, scopeDate)) throw new Error(betsCoolingDown() || (remaining != null && remaining <= 0) ? "betsapi 429" : "betsapi budget");
    await acquire(KIND_RANK[kind]);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5_000);
    try {
      if (!betsBudgetAllows(kind, scopeDate)) throw new Error(betsCoolingDown() || (remaining != null && remaining <= 0) ? "betsapi 429" : "betsapi budget");
      const join = path.includes("?") ? "&" : "?";
      const lang = chinese ? "&LNG_ID=10" : "";
      noteCall(kind);
      if (remaining != null) remaining = Math.max(0, remaining - 1);
      const res = await fetch(`${HOST}${path}${join}token=${encodeURIComponent(token)}${lang}`, {
        headers: { "User-Agent": UA, Accept: "application/json" },
        signal: ctrl.signal,
        cache: "no-store",
      });
      noteRateLimit(res.headers);
      if (res.status === 429) {
        rateLimitHits += 1;
        const retry = Number(res.headers.get("retry-after"));
        const resetMs = parseReset(res.headers.get("x-ratelimit-reset"));
        let until = Date.now() + (Number.isFinite(retry) && retry > 0 ? retry * 1000 : COOLDOWN_MS);
        if (resetMs) until = Math.max(until, resetMs + 1500);
        cooldownUntil = Math.max(cooldownUntil, until);
        remaining = 0;
        throw new Error("betsapi 429");
      }
      if (!res.ok) throw new Error(`betsapi ${res.status}`);
      const json = (await res.json()) as Json;
      if (json.success === 0 || json.success === "0") throw new Error("betsapi rejected the request");
      return json;
    } finally {
      clearTimeout(timer);
      release();
    }
  })().finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}
