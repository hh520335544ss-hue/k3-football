import { mkdirSync, writeFile } from "node:fs";
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { gzipSync } from "node:zlib";
import { BOARD_MAX_AGE_MS, stampAgeMs } from "./live-fresh";
import { findMatchSnapshot, rememberMatchSnapshots } from "./match-snapshot";
import { rememberMatchIds } from "./paid-access";
import type { Match, ScoreboardPayload } from "./types";
import { preserveMatchProgress, retainTrustedLive } from "./live-progress";
import { blankFuturePrematch, restoreFutureKickoff } from "./live-guard";
import { attachBoardGoals } from "./goal-fallback";
import { peekMatchSnapshot } from "./match-snapshot";
import { settleFootballClock } from "./football-clock";
import { alignKickoffDate, scopeFootballDateList } from "./time";
import { collapseBetsFixtures } from "./bets-football";
import { stampMatchMarket } from "./live-odds";
import { stampMatchStats } from "./match-stats";
import { localizeMatchNames } from "./zh-names";

interface Slot {
  value: ScoreboardPayload;
  freshUntil: number;
  staleUntil: number;
  inflight?: Promise<ScoreboardPayload>;
  inflightAt?: number;
  json?: string;
  gzip?: Buffer;
  encodedAt?: string;
  encodedStale?: boolean;
}

export interface BoardBytes {
  json: string;
  gzip: Buffer;
  fetchedAt: string;
  generatedAt: string;
  date?: string;
}

const globalBoard = globalThis as typeof globalThis & {
  __k3BoardStore?: Map<string, Slot>;
  __k3BoardPending?: Map<string, Promise<ScoreboardPayload>>;
  __k3BoardDisk?: {
    loaded: boolean;
    timer: ReturnType<typeof setTimeout> | null;
    lastWrite: number;
    writing: boolean;
    refreshSeq: number;
  };
};
const store = globalBoard.__k3BoardStore ?? new Map<string, Slot>();
const pending = globalBoard.__k3BoardPending ?? new Map<string, Promise<ScoreboardPayload>>();
globalBoard.__k3BoardStore = store;
globalBoard.__k3BoardPending = pending;
const boardDisk = globalBoard.__k3BoardDisk ?? { loaded: false, timer: null, lastWrite: 0, writing: false, refreshSeq: 0 };
globalBoard.__k3BoardDisk = boardDisk;
const MAX_SLOTS = 40;
export const BOARD_FRESH_MS = 20_000;
const FRESH_MS = BOARD_FRESH_MS;
const REFRESH_TIMEOUT_MS = 40_000;
const COLD_WAIT_MS = 2_200;
const DISK_PATH = "/tmp/k3-football-board.json";
const DISK_WRITE_GAP_MS = 20_000;

function sourceRank(value: ScoreboardPayload | undefined): number {
  if (value?.source === "betsapi") return 3;
  if (value?.source === "livescore") return 2;
  if (value?.matches?.length) return 1;
  return 0;
}

function snapshotStamp(value: ScoreboardPayload): string {
  return value.generatedAt || value.fetchedAt;
}

function encodeBoard(value: ScoreboardPayload): Pick<Slot, "json" | "gzip" | "encodedAt" | "encodedStale"> {
  const started = Date.now();
  const generatedAt = snapshotStamp(value);
  const stale = stampAgeMs(generatedAt) > BOARD_MAX_AGE_MS;
  const payload = { ...value, generatedAt, cached: true, stale };
  const json = JSON.stringify(payload);
  const gzip = gzipSync(json);
  const spent = Date.now() - started;
  if (spent >= 20) console.info(`[matches] encode ${spent}ms bytes=${json.length} gzip=${gzip.length}`);
  return { json, gzip, encodedAt: generatedAt, encodedStale: stale };
}

function alignBoardMatch(match: Match): Match {
  const snap = findMatchSnapshot(match);
  const held = snap
    ? preserveMatchProgress(match, { ...snap, id: match.id, betsEventId: match.betsEventId || snap.betsEventId })
    : match;
  const merged = held.state === match.state && held.minute === match.minute && held.statusText === match.statusText
    ? match
    : {
      ...match,
      state: held.state,
      statusText: held.statusText,
      minute: held.minute,
      clockSeconds: held.clockSeconds,
      clockSyncedAt: held.clockSyncedAt,
      timerRunning: held.timerRunning,
      period: held.period,
      home: { ...match.home, score: held.home.score },
      away: { ...match.away, score: held.away.score },
    };
  if (merged.state === "post" || merged.state === "in") return settleFootballClock(merged);
  return merged;
}

function scopeBoardPayload(value: ScoreboardPayload): ScoreboardPayload {
  if (!value?.matches?.length || (value.sport && value.sport !== "football") || !value.date) return value;
  const dated = value.matches.map((match) => localizeMatchNames(alignKickoffDate(match)));
  const collapsed = collapseBetsFixtures(dated);
  const matches = scopeFootballDateList(collapsed, value.date).map((match) => stampMatchStats(stampMatchMarket(alignBoardMatch(match))));
  return { ...value, matches, liveCount: matches.filter((match) => match.state === "in").length };
}

function remember(key: string, value: ScoreboardPayload): void {
  const previous = store.get(key);
  if (previous && stampAgeMs(previous.value.fetchedAt) < stampAgeMs(value.fetchedAt) - 1_000) return;
  // 公开赛程不能盖掉已经写好的 BetsAPI 盘。额度耗尽时也要继续用最后一份实时源快照。
  if (previous?.value?.matches?.length && previous.value.source === "betsapi" && value.source !== "betsapi") return;
  if (previous?.value?.matches?.length && sourceRank(value) < sourceRank(previous.value) && stampAgeMs(previous.value.fetchedAt) < 180_000) return;
  const retainedBase = value.matches?.length && previous?.value?.matches?.length && key.startsWith("football|")
    ? retainTrustedLive(value.matches, previous.value.matches)
    : value.matches;
  const previousById = new Map((previous?.value?.matches || []).map((match) => [match.id, match]));
  const retainedMarkets = retainedBase?.map((match) => {
    if (match.market) return match;
    const kept = previousById.get(match.id);
    if (!kept?.market) return match;
    return { ...match, market: kept.market, referenceLine: match.referenceLine || kept.referenceLine, hasLiveOdds: match.hasLiveOdds || kept.hasLiveOdds };
  });
  const retained = retainedMarkets?.length
    ? collapseBetsFixtures(attachBoardGoals(retainedMarkets, retainedMarkets.map((match) => peekMatchSnapshot(match.id))).map((match) => restoreFutureKickoff(blankFuturePrematch(match))))
    : retainedMarkets;
  const stamped = scopeBoardPayload(value.matches?.length
    ? { ...value, matches: retained || value.matches, liveCount: (retained || value.matches).filter((match) => match.state === "in").length, generatedAt: value.generatedAt || new Date().toISOString() }
    : value);
  const encoded = stamped.matches?.length ? encodeBoard(stamped) : {};
  if (stamped.matches?.length) {
    rememberMatchIds(stamped.matches);
    rememberMatchSnapshots(stamped.matches);
  }
  store.delete(key);
  store.set(key, {
    value: stamped,
    freshUntil: Date.now() + FRESH_MS,
    staleUntil: Date.now() + BOARD_MAX_AGE_MS,
    ...encoded,
  });
  while (store.size > MAX_SLOTS) {
    const oldest = store.keys().next().value;
    if (!oldest) break;
    store.delete(oldest);
  }
  scheduleDisk();
}

function scheduleDisk(): void {
  const wait = Math.max(0, DISK_WRITE_GAP_MS - (Date.now() - boardDisk.lastWrite));
  if (boardDisk.timer) return;
  boardDisk.timer = setTimeout(() => {
    boardDisk.timer = null;
    persistDisk();
  }, wait);
}

function persistDisk(): void {
  if (boardDisk.writing) return;
  try {
    const started = Date.now();
    const rows = [...store.entries()].map(([key, slot]) => [key, slot.value]);
    mkdirSync(dirname(DISK_PATH), { recursive: true });
    const body = JSON.stringify(rows);
    const spent = Date.now() - started;
    if (spent >= 20) console.info(`[matches] disk-encode ${spent}ms bytes=${body.length} slots=${rows.length}`);
    boardDisk.lastWrite = Date.now();
    boardDisk.writing = true;
    writeFile(DISK_PATH, body, () => {
      boardDisk.writing = false;
    });
  } catch {
    boardDisk.writing = false;
  }
}

function hydrateDisk(): void {
  if (boardDisk.loaded) return;
  boardDisk.loaded = true;
  try {
    const started = Date.now();
    const rows = JSON.parse(readFileSync(DISK_PATH, "utf8")) as Array<[string, ScoreboardPayload]>;
    for (const [key, value] of rows) {
      if (!key || !value?.matches) continue;
      const current = store.get(key);
      if (current?.value?.matches?.length) continue;
      if (current?.value?.fetchedAt && stampAgeMs(current.value.fetchedAt) <= stampAgeMs(value.fetchedAt)) continue;
      const matches = scopeBoardPayload({ ...value, matches: value.matches.map((match) => restoreFutureKickoff(blankFuturePrematch(match))) }).matches;
      const cleaned = { ...value, matches, liveCount: matches.filter((match) => match.state === "in").length };
      store.set(key, { value: cleaned, freshUntil: 0, staleUntil: 0, inflight: current?.inflight, inflightAt: current?.inflightAt });
      rememberMatchIds(matches);
      rememberMatchSnapshots(matches);
    }
    const spent = Date.now() - started;
    if (spent >= 20) console.info(`[matches] disk-hydrate ${spent}ms slots=${rows.length}`);
  } catch {
    /* no snapshot yet */
  }
}

export function boardCacheKey(parts: {
  sport: string;
  date: string;
  tab: string;
  provider: string;
  tokenHint: string;
}): string {
  return [parts.sport, parts.date, parts.tab || "all", parts.provider || "auto", parts.tokenHint || "hosted"].join("|");
}

function releaseRefresh(key: string, inflight: Promise<ScoreboardPayload>): void {
  if (pending.get(key) === inflight) pending.delete(key);
  const current = store.get(key);
  if (current?.inflight === inflight) {
    current.inflight = undefined;
    current.inflightAt = undefined;
  }
}

function newestSibling(key: string): ScoreboardPayload | null {
  const [sport, date] = key.split("|");
  let best: ScoreboardPayload | null = null;
  for (const [slotKey, slot] of store) {
    const parts = slotKey.split("|");
    if (parts[0] !== sport || parts[1] !== date) continue;
    if (!slot.value?.fetchedAt || !Array.isArray(slot.value.matches) || !slot.value.matches.length) continue;
    if (!best || stampAgeMs(slot.value.fetchedAt) < stampAgeMs(best.fetchedAt)) best = slot.value;
  }
  return best;
}

function startRefresh(key: string, loader: () => Promise<ScoreboardPayload>, fallback?: ScoreboardPayload): Promise<ScoreboardPayload> {
  const hit = store.get(key);
  const now = Date.now();
  if (hit?.inflight && hit.inflightAt && now - hit.inflightAt < REFRESH_TIMEOUT_MS) return hit.inflight;
  if (hit?.inflight) {
    hit.inflight = undefined;
    hit.inflightAt = undefined;
    pending.delete(key);
  }
  const waiting = pending.get(key);
  if (waiting) return waiting;
  const seq = ++boardDisk.refreshSeq;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const loadPromise = loader().then((value) => {
    remember(key, value);
    return value;
  });
  void loadPromise.catch(() => undefined);
  const inflight = Promise.race([
    loadPromise,
    new Promise<ScoreboardPayload>((_, reject) => {
      timer = setTimeout(() => reject(new Error("board refresh timeout")), REFRESH_TIMEOUT_MS);
    }),
  ])
    .catch((error) => {
      if (fallback?.matches?.length) return fallback;
      throw error;
    })
    .finally(() => {
      if (timer) clearTimeout(timer);
      if (seq) releaseRefresh(key, inflight);
    });
  pending.set(key, inflight);
  if (hit) {
    hit.inflight = inflight;
    hit.inflightAt = now;
  } else {
    store.set(key, { value: fallback || ({ matches: [] } as unknown as ScoreboardPayload), freshUntil: 0, staleUntil: 0, inflight, inflightAt: now });
  }
  return inflight;
}

function cachedPayload(value: ScoreboardPayload, now = Date.now()): ScoreboardPayload {
  const scoped = scopeBoardPayload(value);
  const age = stampAgeMs(scoped.generatedAt || scoped.fetchedAt, now);
  return { ...scoped, cached: true, stale: age > BOARD_MAX_AGE_MS };
}

export function commitBoardSnapshot(key: string, value: ScoreboardPayload): void {
  if (!value?.matches?.length) return;
  remember(key, value);
}

export function refreshBoardInBackground(
  key: string,
  loader: () => Promise<ScoreboardPayload>,
  fallback?: ScoreboardPayload,
): Promise<ScoreboardPayload> {
  return startRefresh(key, loader, fallback);
}

export function patchBoardMarkets(matches: Match[]): void {
  if (!matches.length) return;
  const byId = new Map(matches.map((match) => [match.id, match]));
  for (const [key, slot] of store) {
    let changed = false;
    const next = slot.value.matches.map((match) => {
      const hit = byId.get(match.id);
      if (!hit?.market) return match;
      changed = true;
      return { ...match, market: hit.market, referenceLine: hit.referenceLine, hasLiveOdds: true };
    });
    if (changed) {
      const value = { ...slot.value, matches: next, generatedAt: new Date().toISOString() };
      store.set(key, { ...slot, value, ...encodeBoard(value) });
    }
  }
  scheduleDisk();
}

export function peekBoardBytes(key: string): BoardBytes | null {
  hydrateDisk();
  const hit = store.get(key);
  if (!hit?.value?.matches?.length) return null;
  const scoped = scopeBoardPayload(hit.value);
  if (scoped.matches !== hit.value.matches) {
    hit.value = scoped;
    hit.json = undefined;
    hit.gzip = undefined;
  }
  const generatedAt = snapshotStamp(hit.value);
  const stale = stampAgeMs(generatedAt) > BOARD_MAX_AGE_MS;
  if (!hit.json || !hit.gzip || hit.encodedAt !== generatedAt || hit.encodedStale !== stale) {
    const encoded = encodeBoard(hit.value);
    hit.json = encoded.json;
    hit.gzip = encoded.gzip;
    hit.encodedAt = encoded.encodedAt;
    hit.encodedStale = encoded.encodedStale;
  }
  if (!hit.json || !hit.gzip) return null;
  return { json: hit.json, gzip: hit.gzip, fetchedAt: hit.value.fetchedAt, generatedAt, date: hit.value.date };
}

export function peekBoardPayload(key: string): ScoreboardPayload | null {
  hydrateDisk();
  const hit = store.get(key);
  if (!hit?.value?.matches?.length) return null;
  const scoped = scopeBoardPayload(hit.value);
  if (scoped.matches !== hit.value.matches) hit.value = scoped;
  return hit.value;
}

export async function loadBoardSwr(
  key: string,
  loader: () => Promise<ScoreboardPayload>,
  fastLoader?: () => Promise<ScoreboardPayload>,
): Promise<ScoreboardPayload> {
  hydrateDisk();
  const now = Date.now();
  const hit = store.get(key);
  const usable = Boolean(hit?.value?.fetchedAt && Array.isArray(hit.value.matches) && hit.value.matches.length);
  const age = usable && hit ? stampAgeMs(hit.value.fetchedAt, now) : Number.POSITIVE_INFINITY;
  if (usable && hit) {
    if (age > FRESH_MS) void startRefresh(key, loader, hit.value).catch(() => undefined);
    return cachedPayload(hit.value, now);
  }
  const sibling = newestSibling(key);
  if (sibling) {
    void startRefresh(key, loader, sibling).catch(() => undefined);
    return cachedPayload(sibling, now);
  }
  const refresh = startRefresh(key, loader);
  const fast = fastLoader
    ? fastLoader().then((value) => {
      if (value.matches.length) remember(key, value);
      return value;
    }).catch(() => null)
    : Promise.resolve(null);
  void refresh.catch(() => undefined);
  const winner = await Promise.race([
    refresh.then((value) => ({ value, full: true })).catch(() => null),
    fast.then((value) => (value?.matches.length ? { value, full: false } : null)),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), COLD_WAIT_MS)),
  ]);
  if (winner?.value?.matches.length) {
    const scoped = scopeBoardPayload(winner.value);
    return winner.full ? scoped : { ...scoped, cached: false, stale: false };
  }
  const late = store.get(key)?.value;
  if (late?.matches?.length) return cachedPayload(late);
  const fastLate = await Promise.race([
    fast,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 500)),
  ]);
  if (fastLate?.matches.length) return scopeBoardPayload(fastLate);
  const again = store.get(key)?.value;
  if (again?.matches?.length) return cachedPayload(again);
  if (fastLoader) {
    const forced = await Promise.race([
      fast,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1_200)),
    ]);
    if (forced?.matches.length) return scopeBoardPayload(forced);
  }
  const settled = store.get(key)?.value;
  if (settled?.matches?.length) return cachedPayload(settled);
  return {
    ok: true,
    source: "espn",
    sourceLabel: "赛程刷新中",
    date: key.split("|")[1] || "",
    timezone: "Asia/Singapore",
    fetchedAt: new Date().toISOString(),
    cached: false,
    liveCount: 0,
    matches: [],
    sport: "football",
  };
}
