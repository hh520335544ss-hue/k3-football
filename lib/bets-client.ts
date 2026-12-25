type Json = Record<string, unknown>;

const HOST = "https://api.b365api.com";
const UA = "Mozilla/5.0 (compatible; LvyinDingpan/1.0)";
const MAX_CONCURRENT = 2;
const GAP_MS = 180;
const COOLDOWN_MS = 60_000;

const inflight = new Map<string, Promise<Json>>();
const waiters: Array<() => void> = [];
let active = 0;
let nextSlot = 0;
let cooldownUntil = 0;
let upstreamCalls = 0;
let rateLimitHits = 0;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function acquire(): Promise<void> {
  while (active >= MAX_CONCURRENT) {
    await new Promise<void>((resolve) => waiters.push(resolve));
  }
  active += 1;
  const now = Date.now();
  const wait = Math.max(0, nextSlot - now);
  nextSlot = Math.max(now, nextSlot) + GAP_MS;
  if (wait) await sleep(wait);
}

function release(): void {
  active = Math.max(0, active - 1);
  const next = waiters.shift();
  if (next) next();
}

function noteRateLimit(headers: Headers): void {
  const remaining = Number(headers.get("x-ratelimit-remaining"));
  const reset = Number(headers.get("x-ratelimit-reset"));
  if (Number.isFinite(remaining) && remaining <= 0 && Number.isFinite(reset) && reset > 0) {
    cooldownUntil = Math.max(cooldownUntil, reset * 1000 + 1500);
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

export async function fetchBetsApi(path: string, token: string, chinese = false): Promise<Json> {
  const key = `${token.slice(-6)}:${chinese ? "zh" : "en"}:${path}`;
  const pending = inflight.get(key);
  if (pending) return pending;
  const job = (async () => {
    if (betsCoolingDown()) throw new Error("betsapi 429");
    await acquire();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12_000);
    try {
      if (betsCoolingDown()) throw new Error("betsapi 429");
      const join = path.includes("?") ? "&" : "?";
      const lang = chinese ? "&LNG_ID=10" : "";
      upstreamCalls += 1;
      const res = await fetch(`${HOST}${path}${join}token=${encodeURIComponent(token)}${lang}`, {
        headers: { "User-Agent": UA, Accept: "application/json" },
        signal: ctrl.signal,
        cache: "no-store",
      });
      noteRateLimit(res.headers);
      if (res.status === 429) {
        rateLimitHits += 1;
        const retry = Number(res.headers.get("retry-after"));
        const reset = Number(res.headers.get("x-ratelimit-reset"));
        let until = Date.now() + (Number.isFinite(retry) && retry > 0 ? retry * 1000 : COOLDOWN_MS);
        if (Number.isFinite(reset) && reset > 0) until = Math.max(until, reset * 1000 + 1500);
        cooldownUntil = Math.max(cooldownUntil, until);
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
