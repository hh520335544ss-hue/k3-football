import { loadBetsInplay } from "./bets-football";
import { teamNamesMatch } from "./fixture-match";
import { isZombieLive, isZombieTick } from "./live-guard";
import { loadLiveScoreLive } from "./livescore";
import { LIVE_MAX_AGE_MS, freshLiveTicks } from "./live-fresh";
import type { LiveTick, Match } from "./types";
import { localizeTeamName } from "./zh-names";

type Json = Record<string, unknown>;

const UA = "Mozilla/5.0 (compatible; LvyinDingpan/1.0)";
const FAST_TTL_MS = 4_000;

interface FastSnapshot {
  at: number;
  source: string;
  ticks: LiveTick[];
  matches?: Match[];
  stale?: boolean;
}

const liveBoards = new Map<string, Match[]>();

const snapshots = new Map<string, FastSnapshot>();
const inflight = new Map<string, Promise<FastSnapshot>>();
const freeListeners = new Set<(snapshot: FastSnapshot) => void>();
const paidListeners = new Set<(snapshot: FastSnapshot) => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let activeToken = "";

function asRecord(value: unknown): Json {
  return value && typeof value === "object" ? (value as Json) : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function str(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function minuteValue(raw: string): number {
  if (!raw || raw === "HT" || raw === "中场") return raw === "HT" || raw === "中场" ? 45 : 0;
  const match = raw.match(/(\d+)(?:\+(\d+))?/);
  if (!match) return 0;
  return Number(match[1]) + Number(match[2] || 0);
}

function tickFromMatch(match: Match): LiveTick {
  return {
    id: match.id,
    homeName: match.home.name,
    awayName: match.away.name,
    homeNameZh: localizeTeamName(match.home.name, match.home.nameZh),
    awayNameZh: localizeTeamName(match.away.name, match.away.nameZh),
    homeScore: match.home.score,
    awayScore: match.away.score,
    minute: match.minute,
    statusText: match.statusText,
    state: match.state,
    homeYellow: match.yellowCards?.home ?? match.home.yellow,
    awayYellow: match.yellowCards?.away ?? match.away.yellow,
    homeRed: match.redCards?.home ?? match.home.red,
    awayRed: match.redCards?.away ?? match.away.red,
    homeCorners: match.corners?.home ?? match.home.corners,
    awayCorners: match.corners?.away ?? match.away.corners,
    clockSeconds: match.clockSeconds,
    clockSyncedAt: match.clockSyncedAt ?? Date.now(),
    timerRunning: match.timerRunning,
    period: match.period,
  };
}

function norm(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, "");
}

const LIVE_ALIAS: Record<string, string> = {
  baladiyyatalmehalla: "baladiyetelmahallah",
  baladiyetelmahallah: "baladiyetelmahallah",
  maleyeitkafrelzayiat: "maleyatkafrelzayat",
  maleyatkafrelzayat: "maleyatkafrelzayat",
  kahrbaaalasmalia: "kahrabaismailia",
  kahrabaismailia: "kahrabaismailia",
  haraselhodood: "haraselhodood",
  haraselhedoud: "haraselhodood",
  alarabiirbid: "alarabi",
  alarabi: "alarabi",
};

function namesAlign(a: string, b: string): boolean {
  const leftRaw = norm(a);
  const rightRaw = norm(b);
  const left = LIVE_ALIAS[leftRaw] || leftRaw;
  const right = LIVE_ALIAS[rightRaw] || rightRaw;
  if (!left || !right || left.length < 2 || right.length < 2) return false;
  if (left === right || (left.length >= 4 && right.length >= 4 && (left.includes(right) || right.includes(left)))) return true;
  return teamNamesMatch(a, b);
}

function sameMatch(a: LiveTick, b: LiveTick): boolean {
  if (a.id === b.id) return true;
  const direct = namesAlign(a.homeName, b.homeName) && namesAlign(a.awayName, b.awayName);
  const swapped = namesAlign(a.homeName, b.awayName) && namesAlign(a.awayName, b.homeName);
  return direct || swapped;
}

function preferFresher(a: LiveTick, b: LiveTick): LiveTick {
  const scoreA = (a.homeScore ?? 0) + (a.awayScore ?? 0);
  const scoreB = (b.homeScore ?? 0) + (b.awayScore ?? 0);
  const winner = scoreB > scoreA || (scoreB === scoreA && minuteValue(b.minute) > minuteValue(a.minute)) ? b : a;
  const other = winner === a ? b : a;
  const clocked = a.clockSeconds != null ? a : b.clockSeconds != null ? b : winner;
  return {
    ...winner,
    id: a.id.startsWith("ls-") ? a.id : b.id.startsWith("ls-") ? b.id : winner.id,
    minute: clocked.minute || winner.minute,
    statusText: clocked.statusText || winner.statusText,
    homeYellow: Math.max(a.homeYellow, b.homeYellow),
    awayYellow: Math.max(a.awayYellow, b.awayYellow),
    homeRed: Math.max(a.homeRed, b.homeRed),
    awayRed: Math.max(a.awayRed, b.awayRed),
    homeCorners: winner.homeCorners ?? other.homeCorners ?? a.homeCorners ?? b.homeCorners,
    awayCorners: winner.awayCorners ?? other.awayCorners ?? a.awayCorners ?? b.awayCorners,
    clockSeconds: clocked.clockSeconds ?? winner.clockSeconds,
    clockSyncedAt: clocked.clockSyncedAt ?? winner.clockSyncedAt,
    timerRunning: clocked.timerRunning ?? winner.timerRunning,
    period: clocked.period ?? winner.period,
  };
}

async function fetchEspnLive(): Promise<LiveTick[]> {
  const ctrl = new AbortController();
  const timerId = setTimeout(() => ctrl.abort(), 6_000);
  try {
    const res = await fetch("https://site.web.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?limit=400", {
      headers: { "User-Agent": UA, Accept: "application/json" },
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`espn ${res.status}`);
    const json = (await res.json()) as Json;
    const ticks: LiveTick[] = [];
    for (const raw of asArray(json.events)) {
      const event = asRecord(raw);
      const comp = asRecord(asArray(event.competitions)[0]);
      const status = asRecord(asRecord(comp.status).type);
      if (str(status.state) !== "in") continue;
      const competitors = asArray(comp.competitors).map(asRecord);
      const home = competitors.find((row) => str(row.homeAway) === "home") || competitors[0];
      const away = competitors.find((row) => str(row.homeAway) === "away") || competitors[1];
      if (!home || !away) continue;
      const clock = str(asRecord(comp.status).displayClock || status.shortDetail || status.detail);
      ticks.push({
        id: str(event.id),
        homeName: str(asRecord(home.team).displayName || asRecord(home.team).name),
        awayName: str(asRecord(away.team).displayName || asRecord(away.team).name),
        homeNameZh: localizeTeamName(str(asRecord(home.team).displayName || asRecord(home.team).name)),
        awayNameZh: localizeTeamName(str(asRecord(away.team).displayName || asRecord(away.team).name)),
        homeScore: num(home.score),
        awayScore: num(away.score),
        minute: clock,
        statusText: clock,
        state: "in",
        homeYellow: 0,
        awayYellow: 0,
        homeRed: 0,
        awayRed: 0,
        homeCorners: null,
        awayCorners: null,
        clockSeconds: null,
        clockSyncedAt: Date.now(),
        timerRunning: true,
      });
    }
    return ticks;
  } finally {
    clearTimeout(timerId);
  }
}

async function loadFreeTicks(): Promise<{ source: string; ticks: LiveTick[]; matches: Match[] }> {
  const [liveScore, espn] = await Promise.allSettled([
    loadLiveScoreLive("soccer"),
    fetchEspnLive(),
  ]);
  const ticks: LiveTick[] = [];
  const matches: Match[] = [];
  if (liveScore.status === "fulfilled") {
    for (const match of liveScore.value) {
      if (match.state === "in" && !isZombieLive(match)) {
        matches.push(match);
        ticks.push(tickFromMatch(match));
      }
    }
  }
  if (espn.status === "fulfilled") {
    for (const tick of espn.value) {
      const index = ticks.findIndex((item) => sameMatch(item, tick));
      if (index >= 0) ticks[index] = preferFresher(ticks[index], tick);
      else ticks.push(tick);
    }
  }
  if (!ticks.length && liveScore.status === "rejected" && espn.status === "rejected") {
    throw new Error("live source unreachable");
  }
  const source = liveScore.status === "fulfilled" && liveScore.value.length ? "livescore+espn" : "espn";
  return { source, ticks, matches };
}

async function refresh(token: string): Promise<FastSnapshot> {
  const key = token ? `bets:${token.slice(-6)}` : "free";
  const pending = inflight.get(key);
  if (pending) return pending;
  const job = (async () => {
    let source = "livescore+espn";
    let ticks: LiveTick[] = [];
    let liveMatches: Match[] = [];
    if (token) {
      try {
        const live = await loadBetsInplay(token);
        liveMatches = live.filter((match) => match.state === "in" && !isZombieLive(match));
        const betsTicks = liveMatches.map(tickFromMatch);
        let freeTicks: LiveTick[] = [];
        try {
          const free = await loadFreeTicks();
          freeTicks = free.ticks;
          liveMatches = [...free.matches, ...liveMatches];
        } catch {
          freeTicks = [];
        }
        const used = new Set<number>();
        ticks = freeTicks.map((tick) => {
          const index = betsTicks.findIndex((item, itemIndex) => !used.has(itemIndex) && sameMatch(tick, item));
          if (index < 0) return tick;
          used.add(index);
          return { ...preferFresher(tick, betsTicks[index]), id: tick.id };
        });
        betsTicks.forEach((tick, index) => {
          if (!used.has(index)) ticks.push(tick);
        });
        source = "betsapi";
      } catch {
        const free = await loadFreeTicks();
        source = free.source;
        ticks = free.ticks;
        liveMatches = free.matches;
      }
    } else {
      const free = await loadFreeTicks();
      source = free.source;
      ticks = free.ticks;
      liveMatches = free.matches;
    }
    const at = Date.now();
    const collapsed: LiveTick[] = [];
    for (const tick of ticks.filter((item) => item.state === "in" && !isZombieTick(item))) {
      const index = collapsed.findIndex((item) => sameMatch(item, tick));
      if (index < 0) collapsed.push(tick);
      else collapsed[index] = preferFresher(collapsed[index], tick);
    }
    ticks = collapsed.map((tick) => ({
      ...tick,
      homeNameZh: tick.homeNameZh || localizeTeamName(tick.homeName),
      awayNameZh: tick.awayNameZh || localizeTeamName(tick.awayName),
      clockSyncedAt: tick.clockSyncedAt ?? at,
    }));
    liveBoards.set(key, liveMatches);
    const snapshot = { at, source, ticks, matches: liveMatches };
    snapshots.set(key, snapshot);
    if (snapshots.size > 40) {
      const oldest = snapshots.keys().next().value;
      if (oldest) snapshots.delete(oldest);
    }
    const group = token ? paidListeners : freeListeners;
    for (const listener of group) listener(snapshot);
    return snapshot;
  })().finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}

function presentSnapshot(snapshot: FastSnapshot, now = Date.now()): FastSnapshot {
  const ticks = freshLiveTicks(snapshot.ticks, new Date(snapshot.at).toISOString(), now);
  return { ...snapshot, ticks, stale: now - snapshot.at > LIVE_MAX_AGE_MS };
}

export function peekLiveMatches(token = ""): Match[] {
  const key = token ? `bets:${token.slice(-6)}` : "free";
  return liveBoards.get(key) || snapshots.get(key)?.matches || [];
}

export async function getLiveFast(token = ""): Promise<FastSnapshot> {
  const key = token ? `bets:${token.slice(-6)}` : "free";
  const cached = snapshots.get(key);
  const now = Date.now();
  if (cached && now - cached.at < FAST_TTL_MS) return presentSnapshot(cached, now);
  if (cached && now - cached.at <= LIVE_MAX_AGE_MS) {
    // Stale-while-revalidate within the 90 s freshness window: answer instantly and refresh in the background.
    // Render's health check hits this route and restarts the instance if it takes over 5 s.
    void refresh(token).catch(() => undefined);
    return presentSnapshot(cached, now);
  }
  // Cached snapshot is older than LIVE_MAX_AGE_MS (e.g. hours-old after idle): never serve it.
  // Wait for a refresh, but keep the Render cold-start cap of 3.5 s; on timeout/failure answer empty + stale.
  const pending = refresh(token);
  pending.catch(() => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fallback = new Promise<FastSnapshot>((resolve) => {
    timer = setTimeout(() => resolve({ at: cached ? cached.at : Date.now(), source: cached ? cached.source : "espn", ticks: [], stale: true }), 3_500);
  });
  try {
    return presentSnapshot(await Promise.race([pending, fallback]), Date.now());
  } catch {
    return { at: cached ? cached.at : Date.now(), source: cached ? cached.source : "espn", ticks: [], stale: true };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function diffTicks(previous: LiveTick[], next: LiveTick[]): LiveTick[] {
  const before = new Map(previous.map((tick) => [tick.id, tick]));
  return next.filter((tick) => {
    const old = before.get(tick.id);
    if (!old) return true;
    return old.homeScore !== tick.homeScore
      || old.awayScore !== tick.awayScore
      || old.minute !== tick.minute
      || old.statusText !== tick.statusText
      || old.state !== tick.state
      || old.homeRed !== tick.homeRed
      || old.awayRed !== tick.awayRed
      || old.homeYellow !== tick.homeYellow
      || old.awayYellow !== tick.awayYellow
      || old.homeCorners !== tick.homeCorners
      || old.awayCorners !== tick.awayCorners
      || old.clockSeconds !== tick.clockSeconds
      || old.timerRunning !== tick.timerRunning
      || old.period !== tick.period;
  });
}

export function watchLiveFast(token: string, listener: (snapshot: FastSnapshot) => void): () => void {
  if (token) {
    activeToken = token;
    paidListeners.add(listener);
  } else {
    freeListeners.add(listener);
  }
  if (!timer) {
    timer = setInterval(() => {
      if (freeListeners.size) void refresh("").catch(() => undefined);
      if (paidListeners.size && activeToken) void refresh(activeToken).catch(() => undefined);
    }, 4000);
  }
  void getLiveFast(token).then(listener).catch(() => undefined);
  return () => {
    freeListeners.delete(listener);
    paidListeners.delete(listener);
    if (!paidListeners.size) activeToken = "";
    if (!freeListeners.size && !paidListeners.size && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}
