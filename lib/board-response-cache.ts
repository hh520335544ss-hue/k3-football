// Stale-while-revalidate cache for whole /api/matches JSON responses.
// Fresh (< FRESH_MS): serve cached. Stale (< STALE_MS): serve cached and refresh in background.
import { BOARD_MAX_AGE_MS, LIVE_MAX_AGE_MS, stampAgeMs, withoutStaleLive } from "./live-fresh";
import type { ScoreboardPayload } from "./types";

type Entry = { at: number; status: number; body: string; refreshing?: boolean };

const FRESH_MS = 45_000;
const STALE_MS = 10 * 60_000;
// Today's football board must stay within v2.5.8's 60 s TTL: never replay a body older than this.
const TODAY_MAX_AGE_MS = 60_000;
// v2.6.0: beyond this age a today board is "badly stale" and the request waits for a refresh.
const HARD_STALE_MS = 180_000;
const HARD_STALE_WAIT_MS = 8_000;
const MAX_ENTRIES = 80;

const g = globalThis as unknown as { boardResponseCache?: Map<string, Entry>; boardResponseInflight?: Map<string, Promise<Response>> };
const store = (g.boardResponseCache ??= new Map<string, Entry>());
const inflight = (g.boardResponseInflight ??= new Map<string, Promise<Response>>());

function bodyFetchedAge(body: string, entryAge: number): number {
  try {
    const parsed = JSON.parse(body) as ScoreboardPayload;
    if (parsed?.fetchedAt) return stampAgeMs(parsed.fetchedAt);
  } catch {
    /* fall back to entry age */
  }
  return entryAge;
}

// Re-evaluate staleness against the underlying fetchedAt at serve time, so a replayed body
// whose data is older than the 60 s board cap is never returned as stale: false.
function guardBody(body: string, age: number, todayBoard = false): string {
  try {
    const parsed = JSON.parse(body) as ScoreboardPayload;
    if (!parsed || !Array.isArray(parsed.matches)) return body;
    if (todayBoard) return JSON.stringify(withoutStaleLive(parsed));
    if (age <= LIVE_MAX_AGE_MS) return body;
    return JSON.stringify(withoutStaleLive(parsed));
  } catch {
    return body;
  }
}

function reply(body: string, status: number, state: string): Response {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
      "X-Board-Cache": state,
    },
  });
}

async function compute(key: string, loader: () => Promise<Response>): Promise<Response> {
  const pending = inflight.get(key);
  if (pending) {
    // Do not queue behind a hung refresh forever: after 40 s fall through and start a new compute.
    const settled = await Promise.race([
      pending.then((res) => ({ res }) as { res: Response } | null).catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 40_000)),
    ]);
    if (settled) return settled.res.clone();
    if (inflight.get(key) === pending) inflight.delete(key);
  }
  const job = (async () => {
    const res = await loader();
    const body = await res.text();
    if (res.status === 200) {
      store.delete(key);
      store.set(key, { at: Date.now(), status: res.status, body });
      while (store.size > MAX_ENTRIES) {
        const oldest = store.keys().next().value;
        if (!oldest) break;
        store.delete(oldest);
      }
    }
    return new Response(body, { status: res.status, headers: res.headers });
  })().finally(() => inflight.delete(key));
  inflight.set(key, job);
  return (await job).clone();
}

export async function withBoardCache(key: string, loader: () => Promise<Response>, options?: { todayBoard?: boolean }): Promise<Response> {
  const hit = store.get(key);
  const age = hit ? Date.now() - hit.at : Infinity;
  const todayBoard = Boolean(options?.todayBoard);
  // Today's football board: freshness is judged by the body's own fetchedAt, not by when the body was stored.
  const dataAge = hit && todayBoard ? Math.max(age, bodyFetchedAge(hit.body, age)) : age;
  if (hit && age < FRESH_MS && dataAge <= (todayBoard ? BOARD_MAX_AGE_MS : Infinity)) {
    return reply(guardBody(hit.body, age, todayBoard), hit.status, "fresh");
  }
  if (todayBoard && hit && dataAge > HARD_STALE_MS) {
    // v2.6.0: badly stale (> 180 s) today board. Do not replay it straight away; wait up to
    // HARD_STALE_WAIT_MS for a synchronous refresh (single-flight) so loadBoardSwr's own
    // 180 s sync refresh is not bypassed by this outer response cache.
    const refreshed = await Promise.race([
      compute(key, loader).then((res) => res).catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), HARD_STALE_WAIT_MS)),
    ]);
    if (refreshed && refreshed.status === 200) {
      const body = await refreshed.text();
      if (bodyFetchedAge(body, 0) <= HARD_STALE_MS) return reply(guardBody(body, 0, true), 200, "sync");
    }
    const latest = store.get(key);
    if (latest && latest !== hit) {
      const latestAge = Math.max(Date.now() - latest.at, bodyFetchedAge(latest.body, Date.now() - latest.at));
      if (latestAge < dataAge) return reply(guardBody(latest.body, Date.now() - latest.at, true), latest.status, "stale");
    }
    void compute(key, loader).catch(() => undefined);
    return reply(guardBody(hit.body, age, true), hit.status, "stale");
  }
  if (todayBoard && hit) {
    // v2.5.9 stale-while-revalidate: never block the visitor on a refresh; answer now (marked stale
    // when the underlying fetchedAt is > 60 s old) and refresh in the background via single-flight.
    void compute(key, loader).catch(() => undefined);
    return reply(guardBody(hit.body, age, true), hit.status, "stale");
  }
  if (hit && age < STALE_MS) {
    void compute(key, loader).catch(() => undefined);
    return reply(guardBody(hit.body, age), hit.status, "stale");
  }
  try {
    const res = await compute(key, loader);
    res.headers.set("X-Board-Cache", "miss");
    if (todayBoard && res.status === 200) {
      const body = guardBody(await res.text(), 0, true);
      return reply(body, 200, "miss");
    }
    return res;
  } catch (error) {
    if (hit) return reply(guardBody(hit.body, age, todayBoard), hit.status, "stale-error");
    throw error;
  }
}
