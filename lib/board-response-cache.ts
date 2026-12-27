// Stale-while-revalidate cache for whole /api/matches JSON responses.
// Fresh (< FRESH_MS): serve cached. Stale (< STALE_MS): serve cached and refresh in background.
import { LIVE_MAX_AGE_MS, withoutStaleLive } from "./live-fresh";
import type { ScoreboardPayload } from "./types";

type Entry = { at: number; status: number; body: string; refreshing?: boolean };

const FRESH_MS = 45_000;
const STALE_MS = 10 * 60_000;
// Today's football board must stay within v2.5.8's 60 s TTL: never replay a body older than this.
const TODAY_MAX_AGE_MS = 60_000;
const MAX_ENTRIES = 80;

const g = globalThis as unknown as { boardResponseCache?: Map<string, Entry>; boardResponseInflight?: Map<string, Promise<Response>> };
const store = (g.boardResponseCache ??= new Map<string, Entry>());
const inflight = (g.boardResponseInflight ??= new Map<string, Promise<Response>>());

// A cached body older than LIVE_MAX_AGE_MS must not replay hours-old "in" matches:
// drop untrusted live rows (and mark stale) the same way /api/matches does for its own cache.
function guardBody(body: string, age: number): string {
  if (age <= LIVE_MAX_AGE_MS) return body;
  try {
    const parsed = JSON.parse(body) as ScoreboardPayload;
    if (!parsed || !Array.isArray(parsed.matches)) return body;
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
  if (pending) return (await pending).clone();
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
  if (hit && age < FRESH_MS) return reply(hit.body, hit.status, "fresh");
  if (options?.todayBoard && age >= TODAY_MAX_AGE_MS) {
    // Older than the 60 s today-board TTL: refresh through the single-flight compute instead of
    // serving the old body. If the refresh fails, fall back to the previous body.
    try {
      const res = await compute(key, loader);
      res.headers.set("X-Board-Cache", "refresh");
      return res;
    } catch (error) {
      if (hit) return reply(guardBody(hit.body, age), hit.status, "stale-error");
      throw error;
    }
  }
  if (hit && age < STALE_MS) {
    void compute(key, loader).catch(() => undefined);
    return reply(guardBody(hit.body, age), hit.status, "stale");
  }
  try {
    const res = await compute(key, loader);
    res.headers.set("X-Board-Cache", "miss");
    return res;
  } catch (error) {
    if (hit) return reply(guardBody(hit.body, age), hit.status, "stale-error");
    throw error;
  }
}
