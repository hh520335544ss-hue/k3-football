import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { MarketBook, OddsHistoryPoint } from "./types";

interface CachedEntry<T> {
  value: T;
  json: string;
  updatedAt: number;
}

const KEEP_MS = 18 * 60 * 60_000;
const FLUSH_DELAY_MS = 500;
const REFRESH_WRITE_GAP_MS = 60_000;

const globalStore = globalThis as typeof globalThis & {
  __k3MarketDb?: DatabaseSync | null;
  __k3MarketBooksCache?: Map<string, CachedEntry<MarketBook>>;
  __k3MarketHistoryCache?: Map<string, CachedEntry<OddsHistoryPoint[]>>;
  __k3MarketBooksPending?: Map<string, { json: string; updatedAt: number }>;
  __k3MarketHistoryPending?: Map<string, { json: string; updatedAt: number }>;
  __k3MarketTimer?: ReturnType<typeof setTimeout> | null;
  __k3MarketExitHook?: boolean;
};

const booksCache = globalStore.__k3MarketBooksCache ?? new Map<string, CachedEntry<MarketBook>>();
const historyCache = globalStore.__k3MarketHistoryCache ?? new Map<string, CachedEntry<OddsHistoryPoint[]>>();
const booksPending = globalStore.__k3MarketBooksPending ?? new Map<string, { json: string; updatedAt: number }>();
const historyPending = globalStore.__k3MarketHistoryPending ?? new Map<string, { json: string; updatedAt: number }>();
globalStore.__k3MarketBooksCache = booksCache;
globalStore.__k3MarketHistoryCache = historyCache;
globalStore.__k3MarketBooksPending = booksPending;
globalStore.__k3MarketHistoryPending = historyPending;

function dbPath(): string {
  return process.env.K3_MARKET_SQLITE?.trim() || join(process.cwd(), ".data", "k3-markets.sqlite");
}

function registerExitHook(): void {
  if (globalStore.__k3MarketExitHook) return;
  globalStore.__k3MarketExitHook = true;
  process.once("beforeExit", () => {
    flushMarketStore();
  });
}

function openDb(): DatabaseSync | null {
  if (globalStore.__k3MarketDb !== undefined) return globalStore.__k3MarketDb;
  try {
    const path = dbPath();
    mkdirSync(dirname(path), { recursive: true });
    const db = new DatabaseSync(path);
    db.exec("pragma journal_mode = WAL");
    db.exec("pragma synchronous = NORMAL");
    db.exec("pragma busy_timeout = 3000");
    db.exec(`create table if not exists market_books (
      event_id text primary key,
      book_json text not null,
      updated_at integer not null
    )`);
    db.exec(`create table if not exists odds_history (
      cache_key text primary key,
      history_json text not null,
      updated_at integer not null
    )`);
    const cutoff = Date.now() - KEEP_MS;
    const bookRows = db.prepare("select event_id, book_json, updated_at from market_books where updated_at > ?").all(cutoff) as Array<{
      event_id?: string;
      book_json?: string;
      updated_at?: number;
    }>;
    for (const row of bookRows) {
      if (!row.event_id || !row.book_json || !row.updated_at) continue;
      try {
        booksCache.set(row.event_id, {
          value: JSON.parse(row.book_json) as MarketBook,
          json: row.book_json,
          updatedAt: row.updated_at,
        });
      } catch {
        /* ignore malformed row */
      }
    }
    const historyRows = db.prepare("select cache_key, history_json, updated_at from odds_history where updated_at > ?").all(cutoff) as Array<{
      cache_key?: string;
      history_json?: string;
      updated_at?: number;
    }>;
    for (const row of historyRows) {
      if (!row.cache_key || !row.history_json || !row.updated_at) continue;
      try {
        const parsed = JSON.parse(row.history_json) as OddsHistoryPoint[];
        if (Array.isArray(parsed) && parsed.length) {
          historyCache.set(row.cache_key, {
            value: parsed,
            json: row.history_json,
            updatedAt: row.updated_at,
          });
        }
      } catch {
        /* ignore malformed row */
      }
    }
    globalStore.__k3MarketDb = db;
    registerExitHook();
    return db;
  } catch (error) {
    console.info(`[markets] sqlite unavailable ${error instanceof Error ? error.message : "error"}`);
    globalStore.__k3MarketDb = null;
    return null;
  }
}

export function flushMarketStore(): void {
  if (globalStore.__k3MarketTimer) {
    clearTimeout(globalStore.__k3MarketTimer);
    globalStore.__k3MarketTimer = null;
  }
  if (!booksPending.size && !historyPending.size) return;
  const db = openDb();
  if (!db) {
    booksPending.clear();
    historyPending.clear();
    return;
  }
  const booksBatch = [...booksPending.entries()];
  const historyBatch = [...historyPending.entries()];
  booksPending.clear();
  historyPending.clear();
  try {
    db.exec("begin immediate");
    if (booksBatch.length) {
      const writeBook = db.prepare(`insert into market_books (event_id, book_json, updated_at) values (?, ?, ?)
        on conflict(event_id) do update set book_json = excluded.book_json, updated_at = excluded.updated_at`);
      for (const [eventId, entry] of booksBatch) {
        writeBook.run(eventId, entry.json, entry.updatedAt);
      }
    }
    if (historyBatch.length) {
      const writeHistory = db.prepare(`insert into odds_history (cache_key, history_json, updated_at) values (?, ?, ?)
        on conflict(cache_key) do update set history_json = excluded.history_json, updated_at = excluded.updated_at`);
      for (const [cacheKey, entry] of historyBatch) {
        writeHistory.run(cacheKey, entry.json, entry.updatedAt);
      }
    }
    db.exec("commit");
  } catch (error) {
    try {
      db.exec("rollback");
    } catch {
      /* ignore rollback error */
    }
    console.info(`[markets] sqlite write failed ${error instanceof Error ? error.message : "error"}`);
  }
}

function scheduleFlush(): void {
  if (globalStore.__k3MarketTimer) return;
  const timer = setTimeout(() => {
    globalStore.__k3MarketTimer = null;
    flushMarketStore();
  }, FLUSH_DELAY_MS);
  if (typeof timer.unref === "function") timer.unref();
  globalStore.__k3MarketTimer = timer;
}

export function rememberStoredBook(eventId: string, book: MarketBook | null | undefined): void {
  if (!eventId || !book) return;
  openDb();
  const payload = JSON.stringify(book);
  const now = Date.now();
  const existing = booksCache.get(eventId);
  if (existing && existing.json === payload && now - existing.updatedAt < REFRESH_WRITE_GAP_MS) {
    return;
  }
  booksCache.set(eventId, { value: book, json: payload, updatedAt: now });
  booksPending.set(eventId, { json: payload, updatedAt: now });
  scheduleFlush();
}

export function readStoredBook(eventId: string): MarketBook | null {
  if (!eventId) return null;
  openDb();
  const entry = booksCache.get(eventId);
  if (!entry) return null;
  if (Date.now() - entry.updatedAt > KEEP_MS) {
    booksCache.delete(eventId);
    return null;
  }
  return entry.value;
}

export function rememberStoredHistory(cacheKey: string, points: OddsHistoryPoint[] | null | undefined): void {
  if (!cacheKey || !points?.length) return;
  openDb();
  const payload = JSON.stringify(points);
  const now = Date.now();
  const existing = historyCache.get(cacheKey);
  if (existing && existing.json === payload && now - existing.updatedAt < REFRESH_WRITE_GAP_MS) {
    return;
  }
  historyCache.set(cacheKey, { value: points, json: payload, updatedAt: now });
  historyPending.set(cacheKey, { json: payload, updatedAt: now });
  scheduleFlush();
}

export function readStoredHistory(cacheKey: string): OddsHistoryPoint[] | null {
  if (!cacheKey) return null;
  openDb();
  const entry = historyCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() - entry.updatedAt > KEEP_MS) {
    historyCache.delete(eventIdOrKey(cacheKey));
    return null;
  }
  return entry.value.length ? entry.value : null;
}

function eventIdOrKey(key: string): string {
  return key;
}

export function resetMarketStoreForTest(): void {
  flushMarketStore();
  const db = globalStore.__k3MarketDb;
  globalStore.__k3MarketDb = undefined;
  booksCache.clear();
  historyCache.clear();
  booksPending.clear();
  historyPending.clear();
  try {
    db?.close();
  } catch {
    /* closed */
  }
}
