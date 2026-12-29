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
const MINUTE_CAP = 50;
const MINUTE_MS = 60_000;

const KIND_RANK: Record<BetsKind, number> = {
  live: 0,
  list: 1,
  detail: 2,
  odds: 3,
  other: 3,
  corner: 4,
};

interface BetsApiState {
  inflight: Map<string, Promise<Json>>;
  waiters: Array<{ rank: number; resolve: () => void }>;
  active: number;
  nextSlot: number;
  cooldownUntil: number;
  upstreamCalls: number;
  rateLimitHits: number;
  limit: number;
  remaining: number | null;
  headerRemaining: number | null;
  resetAt: number;
  hourKey: string;
  hourCounts: Record<BetsKind, number>;
  minuteAt: number[];
  hourTimer?: ReturnType<typeof setInterval>;
}

const globalBets = globalThis as typeof globalThis & { __k3BetsApi?: BetsApiState };

function emptyCounts(): Record<BetsKind, number> {
  return { live: 0, list: 0, detail: 0, odds: 0, corner: 0, other: 0 };
}

function createState(): BetsApiState {
  return {
    inflight: new Map(),
    waiters: [],
    active: 0,
    nextSlot: 0,
    cooldownUntil: 0,
    upstreamCalls: 0,
    rateLimitHits: 0,
    limit: DEFAULT_LIMIT,
    remaining: null,
    headerRemaining: null,
    resetAt: 0,
    hourKey: "",
    hourCounts: emptyCounts(),
    minuteAt: [],
  };
}

export function betsApiSingleton(): BetsApiState {
  globalBets.__k3BetsApi ??= createState();
  return globalBets.__k3BetsApi;
}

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

function pruneMinute(now = Date.now()): void {
  const state = betsApiSingleton();
  while (state.minuteAt.length && now - state.minuteAt[0] >= MINUTE_MS) state.minuteAt.shift();
}

function minuteCount(now = Date.now()): number {
  pruneMinute(now);
  return betsApiSingleton().minuteAt.length;
}

function logHour(key: string): void {
  const state = betsApiSingleton();
  const counts = state.hourCounts;
  const total = counts.live + counts.list + counts.detail + counts.odds + counts.corner + counts.other;
  const remaining = state.headerRemaining ?? state.remaining;
  console.info(`[betsapi] hourly hour=${key} live=${counts.live} list=${counts.list} detail=${counts.detail} odds=${counts.odds} corner=${counts.corner} other=${counts.other} total=${total} remaining=${remaining ?? "?"} limit=${state.limit}`);
}

function rollHour(now = Date.now()): void {
  const state = betsApiSingleton();
  const key = currentHourKey(now);
  if (!state.hourKey) {
    state.hourKey = key;
    return;
  }
  if (key === state.hourKey) return;
  logHour(state.hourKey);
  state.hourKey = key;
  state.hourCounts = emptyCounts();
}

function ensureHourLogger(): void {
  const state = betsApiSingleton();
  if (state.hourTimer) return;
  state.hourTimer = setInterval(() => {
    try {
      rollHour();
    } catch {
      /* hour log must not stop the client */
    }
  }, 15_000);
  state.hourTimer.unref?.();
}

function noteCall(kind: BetsKind): void {
  const state = betsApiSingleton();
  rollHour();
  state.hourCounts[kind] += 1;
  state.upstreamCalls += 1;
  state.minuteAt.push(Date.now());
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
  const state = betsApiSingleton();
  if (state.remaining == null || state.limit <= 0) return null;
  return state.remaining / state.limit;
}

function isTodayDate(date: string): boolean {
  if (!date) return true;
  const today = singaporeToday();
  if (date === today) return true;
  if (/^\d{8}$/.test(date)) return `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}` === today;
  return false;
}

function minuteAllows(kind: BetsKind): boolean {
  const used = minuteCount();
  if (used >= MINUTE_CAP) return false;
  if (kind === "corner" && used >= 42) return false;
  if ((kind === "odds" || kind === "other") && used >= 46) return false;
  if (kind === "detail" && used >= 48) return false;
  return true;
}

export function betsBudgetAllows(kind: BetsKind, date = ""): boolean {
  const state = betsApiSingleton();
  if (betsCoolingDown()) return false;
  if (state.resetAt && Date.now() >= state.resetAt && state.remaining != null && state.remaining <= 0) {
    state.remaining = state.limit;
    state.headerRemaining = state.limit;
    state.resetAt = 0;
  }
  if (!minuteAllows(kind)) return false;
  const ratio = remainingRatio();
  if (ratio == null) return true;
  if (state.remaining != null && state.remaining <= 0) return false;
  if (ratio < LIVE_ONLY_RATIO) return kind === "live";
  if (ratio < LOW_RATIO) {
    if (kind === "corner") return false;
    if ((kind === "list" || kind === "odds" || kind === "other") && date && !isTodayDate(date)) return false;
    return true;
  }
  return true;
}

export function betsBudgetSnapshot(): { remaining: number | null; limit: number; resetAt: number; ratio: number | null; counts: Record<BetsKind, number>; minute: number } {
  rollHour();
  const state = betsApiSingleton();
  return {
    remaining: state.headerRemaining ?? state.remaining,
    limit: state.limit,
    resetAt: state.resetAt,
    ratio: remainingRatio(),
    counts: { ...state.hourCounts },
    minute: minuteCount(),
  };
}

export function setBetsBudgetForTest(next: { remaining: number | null; limit?: number; resetAt?: number; cooldownUntil?: number; minuteCalls?: number }): void {
  const state = betsApiSingleton();
  state.remaining = next.remaining;
  state.headerRemaining = next.remaining;
  if (next.limit != null) state.limit = next.limit;
  state.resetAt = next.resetAt ?? 0;
  state.cooldownUntil = next.cooldownUntil ?? 0;
  if (next.minuteCalls != null) {
    const now = Date.now();
    state.minuteAt = Array.from({ length: next.minuteCalls }, () => now);
  }
}

export function resetBetsBudgetForTest(): void {
  const state = betsApiSingleton();
  state.remaining = null;
  state.headerRemaining = null;
  state.limit = DEFAULT_LIMIT;
  state.resetAt = 0;
  state.cooldownUntil = 0;
  state.hourCounts = emptyCounts();
  state.hourKey = "";
  state.minuteAt = [];
}

async function acquire(rank: number): Promise<void> {
  const state = betsApiSingleton();
  while (state.active >= MAX_CONCURRENT) {
    await new Promise<void>((resolve) => {
      state.waiters.push({ rank, resolve });
      state.waiters.sort((a, b) => a.rank - b.rank);
    });
  }
  state.active += 1;
  const now = Date.now();
  const wait = Math.max(0, state.nextSlot - now);
  state.nextSlot = Math.max(now, state.nextSlot) + GAP_MS;
  if (wait) await sleep(wait);
}

function release(): void {
  const state = betsApiSingleton();
  state.active = Math.max(0, state.active - 1);
  state.waiters.sort((a, b) => a.rank - b.rank);
  const next = state.waiters.shift();
  if (next) next.resolve();
}

function parseReset(raw: string | null): number {
  const reset = Number(raw);
  if (!Number.isFinite(reset) || reset <= 0) return 0;
  if (reset < 1_000_000_000) return Date.now() + reset * 1000;
  return reset * 1000;
}

function noteRateLimit(headers: Headers): void {
  const state = betsApiSingleton();
  const nextRemaining = Number(headers.get("x-ratelimit-remaining"));
  const nextLimit = Number(headers.get("x-ratelimit-limit"));
  const resetMs = parseReset(headers.get("x-ratelimit-reset"));
  if (Number.isFinite(nextLimit) && nextLimit > 0) state.limit = nextLimit;
  if (Number.isFinite(nextRemaining)) {
    state.remaining = Math.max(0, nextRemaining);
    state.headerRemaining = Math.max(0, nextRemaining);
  }
  if (resetMs) state.resetAt = resetMs;
  if (Number.isFinite(nextRemaining) && nextRemaining <= 0) {
    state.cooldownUntil = Math.max(state.cooldownUntil, (resetMs || Date.now() + COOLDOWN_MS) + 1500);
  }
}

export function betsCoolingDown(): boolean {
  return Date.now() < betsApiSingleton().cooldownUntil;
}

export function betsUpstreamCalls(): number {
  return betsApiSingleton().upstreamCalls;
}

export function betsRateLimitHits(): number {
  return betsApiSingleton().rateLimitHits;
}

export async function fetchBetsApi(path: string, token: string, chinese = false, date = ""): Promise<Json> {
  ensureHourLogger();
  const state = betsApiSingleton();
  const key = `${token.slice(-6)}:${chinese ? "zh" : "en"}:${path}`;
  const pending = state.inflight.get(key);
  if (pending) return pending;
  const kind = classifyBetsRequest(path);
  const scopeDate = date || betsDayFromPath(path);
  const job = (async () => {
    if (!betsBudgetAllows(kind, scopeDate)) throw new Error(betsCoolingDown() || (state.remaining != null && state.remaining <= 0) ? "betsapi 429" : "betsapi budget");
    await acquire(KIND_RANK[kind]);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5_000);
    try {
      if (!betsBudgetAllows(kind, scopeDate)) {
        const left = betsApiSingleton().remaining;
        throw new Error(betsCoolingDown() || (left != null && left <= 0) ? "betsapi 429" : "betsapi budget");
      }
      const join = path.includes("?") ? "&" : "?";
      const lang = chinese ? "&LNG_ID=10" : "";
      noteCall(kind);
      const current = betsApiSingleton();
      if (current.remaining != null) current.remaining = Math.max(0, current.remaining - 1);
      const res = await fetch(`${HOST}${path}${join}token=${encodeURIComponent(token)}${lang}`, {
        headers: { "User-Agent": UA, Accept: "application/json" },
        signal: ctrl.signal,
        cache: "no-store",
      });
      noteRateLimit(res.headers);
      if (res.status === 429) {
        const failed = betsApiSingleton();
        failed.rateLimitHits += 1;
        const retry = Number(res.headers.get("retry-after"));
        const resetMs = parseReset(res.headers.get("x-ratelimit-reset"));
        let until = Date.now() + (Number.isFinite(retry) && retry > 0 ? retry * 1000 : COOLDOWN_MS);
        if (resetMs) until = Math.max(until, resetMs + 1500);
        failed.cooldownUntil = Math.max(failed.cooldownUntil, until);
        failed.remaining = 0;
        failed.headerRemaining = 0;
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
  })().finally(() => betsApiSingleton().inflight.delete(key));
  state.inflight.set(key, job);
  return job;
}
