import type { Match, MatchDetail, ScoreboardPayload, SportId } from "./types";

const SNAP_KEY = "lvyin.matchSnap";
const memory = new Map<string, Match>();
const details = new Map<string, MatchDetail>();
const boards = new Map<string, ScoreboardPayload>();
const homeBoards = new Map<string, Match[]>();
let hydrated = false;
let persistTimer: number | null = null;

function slimMatch(match: Match): Match {
  return {
    ...match,
    events: Array.isArray(match.events) ? match.events.slice(-6) : [],
  };
}

function hydrateSnapshots(): void {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  try {
    const raw = window.sessionStorage.getItem(SNAP_KEY);
    if (!raw) return;
    const rows = JSON.parse(raw) as Match[];
    if (!Array.isArray(rows)) return;
    for (const match of rows) {
      if (match?.id && !memory.has(match.id)) memory.set(match.id, match);
    }
  } catch {
    /* ignore a corrupt snapshot cache */
  }
}

function schedulePersist(): void {
  if (typeof window === "undefined" || persistTimer != null) return;
  persistTimer = window.setTimeout(() => {
    persistTimer = null;
    try {
      const rows = [...memory.values()].slice(-240).map(slimMatch);
      window.sessionStorage.setItem(SNAP_KEY, JSON.stringify(rows));
    } catch {
      /* quota or private mode */
    }
  }, 500);
}

export function rememberMatch(match: Match): void {
  if (!match?.id) return;
  memory.set(match.id, match);
  schedulePersist();
}

export function rememberMatches(matches: Match[]): void {
  if (!matches.length) return;
  for (const match of matches) {
    if (match?.id) memory.set(match.id, match);
  }
  schedulePersist();
}

export function readMatchSnapshot(id: string): Match | null {
  hydrateSnapshots();
  return memory.get(id) || null;
}

export function rememberDetail(detail: MatchDetail): void {
  if (!detail?.id) return;
  details.set(detail.id, detail);
  memory.set(detail.id, detail);
  schedulePersist();
}

export function readMatchDetail(id: string): MatchDetail | null {
  return details.get(id) || null;
}

export function boardCacheKey(date: string, sport: SportId | string): string {
  return `${date}|${sport}`;
}

export function rememberBoard(key: string, payload: ScoreboardPayload): void {
  boards.set(key, payload);
  rememberMatches(payload.matches || []);
}

export function readBoard(key: string): ScoreboardPayload | null {
  return boards.get(key) || null;
}

export function rememberHomeBoard(sport: string, matches: Match[]): void {
  homeBoards.set(sport, matches);
  rememberMatches(matches);
}

export function readHomeBoard(sport: string): Match[] | null {
  return homeBoards.get(sport) || null;
}
