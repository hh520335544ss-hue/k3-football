import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { MarketBook, OddsHistoryPoint } from "./types";

const globalStore = globalThis as typeof globalThis & { __k3MarketDb?: DatabaseSync | null };

function dbPath(): string {
  return process.env.K3_MARKET_SQLITE?.trim() || join(process.cwd(), ".data", "k3-markets.sqlite");
}

function openDb(): DatabaseSync | null {
  if (globalStore.__k3MarketDb !== undefined) return globalStore.__k3MarketDb;
  try {
    const path = dbPath();
    mkdirSync(dirname(path), { recursive: true });
    const db = new DatabaseSync(path);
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
    globalStore.__k3MarketDb = db;
    return db;
  } catch (error) {
    console.info(`[markets] sqlite unavailable ${error instanceof Error ? error.message : "error"}`);
    globalStore.__k3MarketDb = null;
    return null;
  }
}

export function rememberStoredBook(eventId: string, book: MarketBook | null | undefined): void {
  if (!eventId || !book) return;
  const db = openDb();
  if (!db) return;
  try {
    db.prepare(`insert into market_books (event_id, book_json, updated_at) values (?, ?, ?)
      on conflict(event_id) do update set book_json = excluded.book_json, updated_at = excluded.updated_at`)
      .run(eventId, JSON.stringify(book), Date.now());
  } catch (error) {
    console.info(`[markets] sqlite write failed ${error instanceof Error ? error.message : "error"}`);
  }
}

export function readStoredBook(eventId: string): MarketBook | null {
  if (!eventId) return null;
  const db = openDb();
  if (!db) return null;
  try {
    const row = db.prepare("select book_json, updated_at from market_books where event_id = ?").get(eventId) as { book_json?: string; updated_at?: number } | undefined;
    if (!row?.book_json || !row.updated_at || Date.now() - row.updated_at > 18 * 60 * 60_000) return null;
    return JSON.parse(row.book_json) as MarketBook;
  } catch {
    return null;
  }
}

export function rememberStoredHistory(cacheKey: string, points: OddsHistoryPoint[] | null | undefined): void {
  if (!cacheKey || !points?.length) return;
  const db = openDb();
  if (!db) return;
  try {
    db.prepare(`insert into odds_history (cache_key, history_json, updated_at) values (?, ?, ?)
      on conflict(cache_key) do update set history_json = excluded.history_json, updated_at = excluded.updated_at`)
      .run(cacheKey, JSON.stringify(points), Date.now());
  } catch (error) {
    console.info(`[markets] history sqlite write failed ${error instanceof Error ? error.message : "error"}`);
  }
}

export function readStoredHistory(cacheKey: string): OddsHistoryPoint[] | null {
  if (!cacheKey) return null;
  const db = openDb();
  if (!db) return null;
  try {
    const row = db.prepare("select history_json, updated_at from odds_history where cache_key = ?").get(cacheKey) as { history_json?: string; updated_at?: number } | undefined;
    if (!row?.history_json || !row.updated_at || Date.now() - row.updated_at > 18 * 60 * 60_000) return null;
    const parsed = JSON.parse(row.history_json) as OddsHistoryPoint[];
    return Array.isArray(parsed) && parsed.length ? parsed : null;
  } catch {
    return null;
  }
}

export function resetMarketStoreForTest(): void {
  const db = globalStore.__k3MarketDb;
  globalStore.__k3MarketDb = undefined;
  try {
    db?.close();
  } catch {
    /* closed */
  }
}
