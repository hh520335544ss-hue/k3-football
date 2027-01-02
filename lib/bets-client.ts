type Json = Record<string, unknown>;

export type BetsKind = "live" | "list" | "detail" | "history" | "odds" | "corner" | "other";

const HOST = "https://api.b365api.com";
const UA = "Mozilla/5.0 (compatible; LvyinDingpan/1.0)";
const MAX_CONCURRENT = 2;
const GAP_MS = 180;
const COOLDOWN_MS = 60_000;
const DEFAULT_LIMIT = 3600;
const LOW_RATIO = 0.25;
const LIVE_ONLY_RATIO = 0.10;
const MINUTE_CAP = 50;
const HISTORY_MINUTE_CAP = 3;
const MINUTE_MS = 60_000;
const FETCH_TIMEOUT_MS = 8_000;
const ACQUIRE_TIMEOUT_MS = 8_000;
const SLOT_HOLD_MS = 60_000;
const PROGRESS_MS = 5 * 60_000;

const KIND_RANK: Record<BetsKind, number> = {
  live: 0,
  list: 1,
  detail: 2,
  history: 2,
  corner: 4,
  odds: 3,
  other: 4,
};

interface SlotHold {
  id: number;
  at: number;
}

interface BetsApiState {
  inflight: Map<string, Promise<Json>>;
  waiters: Array<{ rank: number; resolve: () => void }>;
  active: number;
  holds: SlotHold[];
  nextHoldId: number;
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
  historyMinuteAt: number[];
  hourTimer?: ReturnType<typeof setInterval>;
  progressAt: number;
  fetchTimeoutMs: number;
}

const globalBets = globalThis as typeof globalThis & { __k3BetsApi?: BetsApiState };

function emptyCounts(): Record<BetsKind, number> {
  return { live: 0, list: 0, detail: 0, history: 0, odds: 0, corner: 0, other: 0 };
}

function createState(): BetsApiState {
  return {
    inflight: new Map(),
    waiters: [],
    active: 0,
    holds: [],
    nextHoldId: 1,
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
    historyMinuteAt: [],
    progressAt: 0,
    fetchTimeoutMs: FETCH_TIMEOUT_MS,
  };
}

export function betsApiSingleton(): BetsApiState {
  globalBets.__k3BetsApi ??= createState();
  const state = globalBets.__k3BetsApi;
  state.holds ??= [];
  state.nextHoldId ??= 1;
  state.fetchTimeoutMs ??= FETCH_TIMEOUT_MS;
  state.progressAt ??= 0;
  state.historyMinuteAt ??= [];
  state.hourCounts.history ??= 0;
  return state;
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
  while (state.historyMinuteAt.length && now - state.historyMinuteAt[0] >= MINUTE_MS) state.historyMinuteAt.shift();
}

function minuteCount(now = Date.now()): number {
  pruneMinute(now);
  return betsApiSingleton().minuteAt.length;
}

function historyMinuteCount(now = Date.now()): number {
  pruneMinute(now);
  return betsApiSingleton().historyMinuteAt.length;
}

function headerNumber(headers: Headers, name: string): number | null {
  const raw = headers.get(name);
  if (raw == null || raw.trim() === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function logHour(key: string): void {
  const state = betsApiSingleton();
  const counts = state.hourCounts;
  const total = counts.live + counts.list + counts.detail + counts.history + counts.odds + counts.corner + counts.other;
  const remaining = state.headerRemaining ?? state.remaining;
  console.info(`[betsapi] hourly hour=${key} live=${counts.live} list=${counts.list} detail=${counts.detail} history=${counts.history} odds=${counts.odds} corner=${counts.corner} other=${counts.other} total=${total} remaining=${remaining ?? "?"} limit=${state.limit}`);
}

export function logBetsProgress(now = Date.now()): void {
  const state = betsApiSingleton();
  rollHour(now);
  pruneMinute(now);
  reapExpiredSlots(now);
  const counts = state.hourCounts;
  const total = counts.live + counts.list + counts.detail + counts.history + counts.odds + counts.corner + counts.other;
  const remaining = state.headerRemaining ?? state.remaining;
  console.info(`[betsapi] progress hour=${state.hourKey || currentHourKey(now)} live=${counts.live} list=${counts.list} detail=${counts.detail} history=${counts.history} odds=${counts.odds} corner=${counts.corner} other=${counts.other} total=${total} remaining=${remaining ?? "?"} limit=${state.limit} active=${state.active} waiters=${state.waiters.length} inflight=${state.inflight.size} minute=${state.minuteAt.length}`);
  state.progressAt = now;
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
      const now = Date.now();
      rollHour(now);
      reapExpiredSlots(now);
      if (!state.progressAt || now - state.progressAt >= PROGRESS_MS) logBetsProgress(now);
    } catch {
      /* hour log must not stop the client */
    }
  }, 15_000);
  state.hourTimer.unref?.();
}

export function ensureBetsApiTimers(): void {
  const state = betsApiSingleton();
  if (!state.hourTimer) ensureHourLogger();
}

function noteCall(kind: BetsKind): void {
  const state = betsApiSingleton();
  rollHour();
  state.hourCounts[kind] += 1;
  state.upstreamCalls += 1;
  const now = Date.now();
  state.minuteAt.push(now);
  if (kind === "history") state.historyMinuteAt.push(now);
}

export function classifyBetsRequest(path: string): BetsKind {
  const lower = path.toLowerCase();
  if (lower.includes("/events/inplay")) return "live";
  if (lower.includes("/events/upcoming") || lower.includes("/events/ended")) return "list";
  if (lower.includes("odds_market=4") && !lower.includes("1,2,3")) return "corner";
  if (lower.includes("/odds")) return "odds";
  if (lower.includes("/event/history") && lower.includes("qty=10")) return "history";
  if (lower.includes("/event/history")) return "detail";
  if (lower.includes("/event/view") || lower.includes("/event/lineup") || lower.includes("/event/stats")) return "detail";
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
  if (kind === "history") return historyMinuteCount() < HISTORY_MINUTE_CAP;
  if (kind === "corner" && used >= 48) return false;
  if ((kind === "odds" || kind === "other") && used >= 46) return false;
  if (kind === "detail" && used >= 48) return false;
  return true;
}

function recoverBudget(now = Date.now()): void {
  const state = betsApiSingleton();
  if (state.resetAt && now >= state.resetAt && state.remaining != null && state.remaining <= 0) {
    state.remaining = state.limit;
    state.headerRemaining = state.limit;
    state.resetAt = 0;
    state.cooldownUntil = 0;
  }
}

export function betsBudgetAllows(kind: BetsKind, date = ""): boolean {
  const state = betsApiSingleton();
  recoverBudget();
  if (betsCoolingDown()) return false;
  if (!minuteAllows(kind)) return false;
  const ratio = remainingRatio();
  if (ratio == null) return true;
  if (state.remaining != null && state.remaining <= 0) return kind === "live";
  if (ratio < LIVE_ONLY_RATIO) return kind === "live";
  if (ratio < LOW_RATIO) {
    if (kind === "corner") return false;
    if ((kind === "list" || kind === "odds" || kind === "other") && date && !isTodayDate(date)) return false;
    return true;
  }
  return true;
}

export function betsBudgetSnapshot(): { remaining: number | null; limit: number; resetAt: number; ratio: number | null; counts: Record<BetsKind, number>; minute: number; active: number; waiters: number; inflight: number } {
  rollHour();
  const state = betsApiSingleton();
  return {
    remaining: state.headerRemaining ?? state.remaining,
    limit: state.limit,
    resetAt: state.resetAt,
    ratio: remainingRatio(),
    counts: { ...state.hourCounts },
    minute: minuteCount(),
    active: state.active,
    waiters: state.waiters.length,
    inflight: state.inflight.size,
  };
}

export function setBetsBudgetForTest(next: { remaining: number | null; limit?: number; resetAt?: number; cooldownUntil?: number; minuteCalls?: number; historyMinuteCalls?: number }): void {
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
  if (next.historyMinuteCalls != null) {
    const now = Date.now();
    state.historyMinuteAt = Array.from({ length: next.historyMinuteCalls }, () => now);
  }
}

export function setBetsFetchTimeoutForTest(ms: number): void {
  betsApiSingleton().fetchTimeoutMs = ms;
}

export function stopBetsTimersForTest(): void {
  const state = betsApiSingleton();
  if (state.hourTimer) clearInterval(state.hourTimer);
  state.hourTimer = undefined;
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
  state.historyMinuteAt = [];
  state.active = 0;
  state.holds = [];
  state.waiters = [];
  state.inflight.clear();
  state.nextSlot = 0;
  state.fetchTimeoutMs = FETCH_TIMEOUT_MS;
  state.progressAt = 0;
}

function wakeWaiter(): void {
  const state = betsApiSingleton();
  state.waiters.sort((a, b) => a.rank - b.rank);
  const next = state.waiters.shift();
  if (next) next.resolve();
}

export function reapExpiredSlots(now = Date.now()): number {
  const state = betsApiSingleton();
  const kept: SlotHold[] = [];
  let expired = 0;
  for (const hold of state.holds) {
    if (now - hold.at >= SLOT_HOLD_MS) expired += 1;
    else kept.push(hold);
  }
  if (!expired && state.active === state.holds.length) return 0;
  state.holds = kept;
  const before = state.active;
  state.active = kept.length;
  const freed = Math.max(expired, before - state.active);
  for (let i = 0; i < freed; i += 1) wakeWaiter();
  return freed;
}

export function resetBetsApiLocks(reason: string): void {
  const state = betsApiSingleton();
  const waiters = state.waiters.splice(0);
  state.active = 0;
  state.holds = [];
  state.nextSlot = 0;
  state.inflight.clear();
  for (const waiter of waiters) waiter.resolve();
  console.info(`[watchdog] betsapi locks reset reason=${reason}`);
}

async function acquire(rank: number): Promise<number> {
  const state = betsApiSingleton();
  const started = Date.now();
  while (state.active >= MAX_CONCURRENT) {
    reapExpiredSlots();
    if (state.active < MAX_CONCURRENT) break;
    if (Date.now() - started >= ACQUIRE_TIMEOUT_MS) throw new Error("betsapi busy");
    await new Promise<void>((resolve) => {
      const waiter = { rank, resolve };
      state.waiters.push(waiter);
      state.waiters.sort((a, b) => a.rank - b.rank);
      setTimeout(() => {
        const index = state.waiters.indexOf(waiter);
        if (index >= 0) state.waiters.splice(index, 1);
        resolve();
      }, 250);
    });
  }
  const id = state.nextHoldId;
  state.nextHoldId += 1;
  state.holds.push({ id, at: Date.now() });
  state.active = state.holds.length;
  const now = Date.now();
  const wait = Math.max(0, state.nextSlot - now);
  state.nextSlot = Math.max(now, state.nextSlot) + GAP_MS;
  if (wait) await sleep(wait);
  return id;
}

function release(id: number): void {
  const state = betsApiSingleton();
  const index = state.holds.findIndex((hold) => hold.id === id);
  if (index < 0) return;
  state.holds.splice(index, 1);
  state.active = state.holds.length;
  wakeWaiter();
}

function parseReset(raw: string | null): number {
  if (raw == null || raw.trim() === "") return 0;
  const reset = Number(raw);
  if (!Number.isFinite(reset) || reset <= 0) return 0;
  if (reset < 1_000_000_000) return Date.now() + reset * 1000;
  return reset * 1000;
}

function noteRateLimit(headers: Headers): void {
  const state = betsApiSingleton();
  const nextRemaining = headerNumber(headers, "x-ratelimit-remaining");
  const nextLimit = headerNumber(headers, "x-ratelimit-limit");
  const resetMs = parseReset(headers.get("x-ratelimit-reset"));
  if (nextLimit != null && nextLimit > 0) state.limit = nextLimit;
  if (nextRemaining != null) {
    state.remaining = Math.max(0, nextRemaining);
    state.headerRemaining = Math.max(0, nextRemaining);
  }
  if (resetMs) state.resetAt = resetMs;
  if (nextRemaining != null && nextRemaining <= 0) {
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

async function readJson(res: Response, signal: AbortSignal): Promise<Json> {
  if (signal.aborted) throw new Error("betsapi timeout");
  return await new Promise<Json>((resolve, reject) => {
    const onAbort = () => reject(new Error("betsapi timeout"));
    signal.addEventListener("abort", onAbort, { once: true });
    res.json().then((json) => {
      signal.removeEventListener("abort", onAbort);
      resolve(json as Json);
    }, (error) => {
      signal.removeEventListener("abort", onAbort);
      reject(error);
    });
  });
}

export async function fetchBetsApi(path: string, token: string, chinese = false, date = "", kindOverride?: BetsKind): Promise<Json> {
  ensureHourLogger();
  const state = betsApiSingleton();
  const key = `${token.slice(-6)}:${chinese ? "zh" : "en"}:${path}`;
  const pending = state.inflight.get(key);
  if (pending) return pending;
  const kind = kindOverride || classifyBetsRequest(path);
  const scopeDate = date || betsDayFromPath(path);
  const job = (async () => {
    if (!betsBudgetAllows(kind, scopeDate)) throw new Error(betsCoolingDown() || (state.remaining != null && state.remaining <= 0) ? "betsapi 429" : "betsapi budget");
    let holdId = 0;
    const ctrl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      holdId = await acquire(KIND_RANK[kind]);
      const timeoutMs = betsApiSingleton().fetchTimeoutMs || FETCH_TIMEOUT_MS;
      timer = setTimeout(() => ctrl.abort(), timeoutMs);
      if (!betsBudgetAllows(kind, scopeDate)) {
        const left = betsApiSingleton().remaining;
        throw new Error(betsCoolingDown() || (left != null && left <= 0) ? "betsapi 429" : "betsapi budget");
      }
      const join = path.includes("?") ? "&" : "?";
      const lang = chinese ? "&LNG_ID=10" : "";
      noteCall(kind);
      const current = betsApiSingleton();
      if (current.remaining != null) current.remaining = Math.max(0, current.remaining - 1);
      const res = await Promise.race([
        fetch(`${HOST}${path}${join}token=${encodeURIComponent(token)}${lang}`, {
          headers: { "User-Agent": UA, Accept: "application/json" },
          signal: ctrl.signal,
          cache: "no-store",
        }),
        new Promise<Response>((_, reject) => {
          const abortWait = () => reject(new Error("betsapi timeout"));
          if (ctrl.signal.aborted) abortWait();
          else ctrl.signal.addEventListener("abort", abortWait, { once: true });
        }),
      ]);
      noteRateLimit(res.headers);
      if (res.status === 429) {
        const failed = betsApiSingleton();
        failed.rateLimitHits += 1;
        const retry = headerNumber(res.headers, "retry-after");
        const resetMs = parseReset(res.headers.get("x-ratelimit-reset"));
        let until = Date.now() + (retry != null && retry > 0 ? retry * 1000 : COOLDOWN_MS);
        if (resetMs) until = Math.max(until, resetMs + 1500);
        failed.cooldownUntil = Math.max(failed.cooldownUntil, until);
        failed.remaining = 0;
        failed.headerRemaining = 0;
        throw new Error("betsapi 429");
      }
      if (!res.ok) throw new Error(`betsapi ${res.status}`);
      const json = await readJson(res, ctrl.signal);
      if (json.success === 0 || json.success === "0") throw new Error("betsapi rejected the request");
      return json;
    } finally {
      if (timer) clearTimeout(timer);
      if (holdId) release(holdId);
    }
  })().finally(() => betsApiSingleton().inflight.delete(key));
  state.inflight.set(key, job);
  return job;
}
