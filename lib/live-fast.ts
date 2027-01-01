import { mkdirSync, readFileSync, writeFile } from "node:fs";
import { loadBetsInplay } from "./bets-football";
import { boardCacheKey, peekBoardPayload } from "./board-swr";
import { aliasTeamsMatch } from "./fixture-alias";
import { espnLeagueIsWomen, isWomenLabel, teamNamesMatch } from "./fixture-match";
import { kickoffAgeMs, minuteExceedsKickoff, parseFootballMinute, pickElapsedMinute, settleFootballClock } from "./football-clock";
import { isZombieLive, isZombieTick } from "./live-guard";
import { tickMatches } from "./live-ticks";
import { loadLiveScoreLive } from "./livescore";
import { LIVE_MAX_AGE_MS, freshLiveTicks } from "./live-fresh";
import { formatSingaporeDate } from "./time";
import type { LiveTick, Match } from "./types";
import { localizeTeamName } from "./zh-names";

type Json = Record<string, unknown>;

const UA = "Mozilla/5.0 (compatible; LvyinDingpan/1.0)";
const FAST_TTL_MS = 4_000;
const FAST_DISK = "/tmp/k3-football-live.json";
const FAST_REFRESH_TIMEOUT_MS = 12_000;
const FAST_COLD_WAIT_MS = 1_800;
const FAST_STALE_SYNC_MS = 90_000;
const FAST_STALE_WAIT_MS = 4_000;
let fastDiskLoaded = false;

interface FastSnapshot {
  at: number;
  source: string;
  ticks: LiveTick[];
  matches?: Match[];
  stale?: boolean;
}

const globalLive = globalThis as typeof globalThis & {
  __k3LiveBoards?: Map<string, Match[]>;
  __k3LiveSnapshots?: Map<string, FastSnapshot>;
  __k3LiveInflight?: Map<string, Promise<FastSnapshot>>;
  __k3LiveWatch?: {
    freeListeners: Set<(snapshot: FastSnapshot) => void>;
    paidListeners: Set<(snapshot: FastSnapshot) => void>;
    timer: ReturnType<typeof setInterval> | null;
    activeToken: string;
  };
};
const liveBoards = globalLive.__k3LiveBoards ?? new Map<string, Match[]>();
const snapshots = globalLive.__k3LiveSnapshots ?? new Map<string, FastSnapshot>();
const inflight = globalLive.__k3LiveInflight ?? new Map<string, Promise<FastSnapshot>>();
globalLive.__k3LiveBoards = liveBoards;
globalLive.__k3LiveSnapshots = snapshots;
globalLive.__k3LiveInflight = inflight;
const liveWatch = globalLive.__k3LiveWatch ?? {
  freeListeners: new Set<(snapshot: FastSnapshot) => void>(),
  paidListeners: new Set<(snapshot: FastSnapshot) => void>(),
  timer: null,
  activeToken: "",
};
globalLive.__k3LiveWatch = liveWatch;
const freeListeners = liveWatch.freeListeners;
const paidListeners = liveWatch.paidListeners;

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
    kickoff: match.kickoff,
  };
}

function tickFinished(tick: LiveTick): boolean {
  return tick.state === "post" || /完场|^FT$|结束/.test(`${tick.statusText || ""} ${tick.minute || ""}`);
}

function settleTick(tick: LiveTick, now = Date.now()): LiveTick {
  const settled = settleFootballClock({
    id: tick.id,
    state: tick.state,
    minute: tick.minute,
    statusText: tick.statusText,
    clockSeconds: tick.clockSeconds ?? null,
    clockSyncedAt: tick.clockSyncedAt,
    timerRunning: tick.timerRunning,
    period: tick.period || 1,
    sport: "football",
    kickoff: tick.kickoff,
  }, now);
  return {
    ...tick,
    state: settled.state as LiveTick["state"],
    minute: settled.minute,
    statusText: settled.statusText,
    clockSeconds: settled.clockSeconds,
    clockSyncedAt: settled.clockSyncedAt ?? tick.clockSyncedAt ?? now,
    timerRunning: settled.timerRunning,
    period: settled.period,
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
  if (aliasTeamsMatch(a, b)) return true;
  return teamNamesMatch(a, b, true);
}

function tickNamesAlign(a: LiveTick, b: LiveTick, left: "home" | "away", right: "home" | "away"): boolean {
  const leftNames = left === "home" ? [a.homeName, a.homeNameZh || ""] : [a.awayName, a.awayNameZh || ""];
  const rightNames = right === "home" ? [b.homeName, b.homeNameZh || ""] : [b.awayName, b.awayNameZh || ""];
  return leftNames.some((name) => rightNames.some((other) => namesAlign(name, other)));
}

function tickIsWomen(tick: LiveTick): boolean {
  return [tick.homeName, tick.awayName, tick.homeNameZh, tick.awayNameZh].some((name) => isWomenLabel(name || ""));
}

function namesAlignLooseGender(a: LiveTick, b: LiveTick): boolean {
  const direct = tickNamesAlign(a, b, "home", "home") && tickNamesAlign(a, b, "away", "away");
  const swapped = tickNamesAlign(a, b, "home", "away") && tickNamesAlign(a, b, "away", "home");
  return direct || swapped;
}

function espnNumericId(id: string): boolean {
  return /^\d{6,}$/.test(id);
}

function sameMatch(a: LiveTick, b: LiveTick): boolean {
  if (a.id === b.id) return true;
  if (tickIsWomen(a) !== tickIsWomen(b)) {
    const unmarked = tickIsWomen(a) ? b : a;
    if (!espnNumericId(unmarked.id)) return false;
    return namesAlignLooseGender(a, b);
  }
  return namesAlignLooseGender(a, b);
}

function markWomenTick(tick: LiveTick, women: boolean): LiveTick {
  if (!women) return tick;
  const mark = (name: string) => {
    const text = (name || "").trim();
    if (!text || isWomenLabel(text)) return text;
    return `${text} W`;
  };
  return {
    ...tick,
    homeName: mark(tick.homeName),
    awayName: mark(tick.awayName),
    homeNameZh: localizeTeamName(mark(tick.homeName), tick.homeNameZh),
    awayNameZh: localizeTeamName(mark(tick.awayName), tick.awayNameZh),
  };
}

function maxLiveScore(left: number | null | undefined, right: number | null | undefined): number | null {
  if (left == null && right == null) return null;
  if (left == null) return right ?? null;
  if (right == null) return left;
  return Math.max(left, right);
}

export function preferFresher(a: LiveTick, b: LiveTick): LiveTick {
  const scoreA = (a.homeScore ?? 0) + (a.awayScore ?? 0);
  const scoreB = (b.homeScore ?? 0) + (b.awayScore ?? 0);
  const winner = scoreB > scoreA || (scoreB === scoreA && minuteValue(b.minute) > minuteValue(a.minute)) ? b : a;
  const other = winner === a ? b : a;
  const named = tickIsWomen(a) && !tickIsWomen(b) ? a : tickIsWomen(b) && !tickIsWomen(a) ? b : winner;
  const id = a.id.startsWith("ls-") ? a.id : b.id.startsWith("ls-") ? b.id : winner.id;
  const kickoff = a.kickoff || b.kickoff;
  const isAuth = (tick: LiveTick) => tick.id.startsWith("ls-") || /^\d{6,}$/.test(tick.id);
  const authTick = isAuth(a) && !isAuth(b) ? a : isAuth(b) && !isAuth(a) ? b : null;
  const bestHome = authTick && authTick.homeScore != null && authTick.awayScore != null ? authTick.homeScore : maxLiveScore(a.homeScore, b.homeScore);
  const bestAway = authTick && authTick.homeScore != null && authTick.awayScore != null ? authTick.awayScore : maxLiveScore(a.awayScore, b.awayScore);
  const authLive = [a, b].find((tick) => isAuth(tick) && tick.state === "in" && !tickFinished(tick));
  const otherTickSide = authLive === a ? b : authLive === b ? a : null;
  if ((tickFinished(a) || tickFinished(b)) && !(authLive && otherTickSide && !isAuth(otherTickSide))) {
    const done = (tickFinished(a) && isAuth(a)) ? a : (tickFinished(b) && isAuth(b)) ? b : (tickFinished(a) ? a : b);
    return {
      ...winner,
      homeName: named.homeName || winner.homeName,
      awayName: named.awayName || winner.awayName,
      homeNameZh: named.homeNameZh || winner.homeNameZh,
      awayNameZh: named.awayNameZh || winner.awayNameZh,
      id,
      state: "post",
      minute: "",
      statusText: "完场",
      homeScore: done.homeScore ?? bestHome,
      awayScore: done.awayScore ?? bestAway,
      clockSeconds: null,
      clockSyncedAt: Date.now(),
      timerRunning: false,
      kickoff,
    };
  }
  const aHt = halftimeTick(a);
  const bHt = halftimeTick(b);
  const rankA = minuteRank(a.minute || a.statusText);
  const rankB = minuteRank(b.minute || b.statusText);
  const ageMs = kickoff ? kickoffAgeMs(kickoff) : 0;
  // Whenever LiveScore/ESPN says HT, always show 中场 and stop the clock, whatever BetsAPI says (even if BetsAPI ticked 46'+).
  // Otherwise (non-authoritative HT), HT beats first-half stoppage unless second half has clearly started.
  const authHt = (aHt && isAuth(a)) || (bHt && isAuth(b));
  if (authHt || ((aHt || bHt) && Math.max(rankA, rankB) < 4600 && (!kickoff || ageMs <= 75 * 60_000))) {
    return {
      ...winner,
      homeName: named.homeName || winner.homeName,
      awayName: named.awayName || winner.awayName,
      homeNameZh: named.homeNameZh || winner.homeNameZh,
      awayNameZh: named.awayNameZh || winner.awayNameZh,
      id,
      homeScore: bestHome,
      awayScore: bestAway,
      minute: "HT",
      statusText: "中场",
      homeYellow: Math.max(a.homeYellow, b.homeYellow),
      awayYellow: Math.max(a.awayYellow, b.awayYellow),
      homeRed: Math.max(a.homeRed, b.homeRed),
      awayRed: Math.max(a.awayRed, b.awayRed),
      homeCorners: winner.homeCorners ?? other.homeCorners ?? a.homeCorners ?? b.homeCorners,
      awayCorners: winner.awayCorners ?? other.awayCorners ?? a.awayCorners ?? b.awayCorners,
      clockSeconds: null,
      clockSyncedAt: Date.now(),
      timerRunning: false,
      period: 1,
      kickoff,
    };
  }
  const period = Math.max(a.period || 1, b.period || 1);
  // Whenever LiveScore/ESPN has a live minute (1st or 2nd half), it is authoritative over BetsAPI.
  let picked: string;
  const lsTick = isAuth(a) ? a : isAuth(b) ? b : null;
  const lsRank = lsTick ? minuteRank(lsTick.minute || lsTick.statusText) : -1;
  if (lsTick && lsRank >= 0) {
    picked = lsTick.minute || lsTick.statusText;
  } else {
    picked = kickoff
      ? pickElapsedMinute(a.minute || a.statusText, b.minute || b.statusText, kickoff, period)
      : (a.clockSeconds != null ? a.minute : b.clockSeconds != null ? b.minute : winner.minute);
  }
  const clocked = (lsTick && lsRank >= 0) ? lsTick : picked === (b.minute || b.statusText) ? b : picked === (a.minute || a.statusText) ? a : (a.clockSeconds != null ? a : b.clockSeconds != null ? b : winner);
  const pickedHt = picked === "HT" || picked === "中场";
  return {
    ...winner,
    homeName: named.homeName || winner.homeName,
    awayName: named.awayName || winner.awayName,
    homeNameZh: named.homeNameZh || winner.homeNameZh,
    awayNameZh: named.awayNameZh || winner.awayNameZh,
    id,
    homeScore: bestHome,
    awayScore: bestAway,
    minute: pickedHt ? "HT" : (picked || clocked.minute || winner.minute),
    statusText: pickedHt ? "中场" : (picked || clocked.statusText || winner.statusText),
    homeYellow: Math.max(a.homeYellow, b.homeYellow),
    awayYellow: Math.max(a.awayYellow, b.awayYellow),
    homeRed: Math.max(a.homeRed, b.homeRed),
    awayRed: Math.max(a.awayRed, b.awayRed),
    homeCorners: winner.homeCorners ?? other.homeCorners ?? a.homeCorners ?? b.homeCorners,
    awayCorners: winner.awayCorners ?? other.awayCorners ?? a.awayCorners ?? b.awayCorners,
    clockSeconds: pickedHt ? null : (clocked.clockSeconds ?? winner.clockSeconds),
    clockSyncedAt: clocked.clockSyncedAt ?? winner.clockSyncedAt,
    timerRunning: pickedHt ? false : (clocked.timerRunning ?? winner.timerRunning),
    period: pickedHt ? 1 : (clocked.period ?? winner.period),
    kickoff,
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
      const women = espnLeagueIsWomen(str(event.uid), `${str(comp.altGameNote)} ${str(event.name)} ${str(event.shortName)}`);
      ticks.push(markWomenTick({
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
      }, women));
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

function hydrateFastDisk(): void {
  if (fastDiskLoaded) return;
  fastDiskLoaded = true;
  try {
    const rows = JSON.parse(readFileSync(FAST_DISK, "utf8")) as Array<[string, FastSnapshot]>;
    for (const [key, snapshot] of rows) {
      if (!key || !snapshot?.at) continue;
      snapshots.set(key, snapshot);
      if (snapshot.matches) liveBoards.set(key, snapshot.matches);
    }
  } catch {
    /* no previous live snapshot */
  }
}

let fastDiskWriting = false;

function persistFastDisk(): void {
  if (fastDiskWriting) return;
  try {
    mkdirSync("/tmp", { recursive: true });
    const body = JSON.stringify([...snapshots.entries()]);
    fastDiskWriting = true;
    writeFile(FAST_DISK, body, () => {
      fastDiskWriting = false;
    });
  } catch {
    fastDiskWriting = false;
  }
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
        const betsTicks = live.filter((match) => (match.state === "in" || match.state === "post") && (match.state === "post" || !isZombieLive(match))).map(tickFromMatch);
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
    for (const tick of ticks.filter((item) => (item.state === "in" || item.state === "post") && !isZombieTick(item))) {
      const index = collapsed.findIndex((item) => sameMatch(item, tick));
      if (index < 0) collapsed.push(tick);
      else collapsed[index] = preferFresher(collapsed[index], tick);
    }
    ticks = collapsed.map((tick) => settleTick({
      ...tick,
      homeNameZh: localizeTeamName(tick.homeName, tick.homeNameZh),
      awayNameZh: localizeTeamName(tick.awayName, tick.awayNameZh),
      clockSyncedAt: tick.clockSyncedAt ?? at,
    }, at));
    liveBoards.set(key, liveMatches);
    const snapshot = { at, source, ticks, matches: liveMatches };
    snapshots.set(key, snapshot);
    if (snapshots.size > 40) {
      const oldest = snapshots.keys().next().value;
      if (oldest) snapshots.delete(oldest);
    }
    persistFastDisk();
    const group = token ? paidListeners : freeListeners;
    for (const listener of group) listener(snapshot);
    return snapshot;
  })();
  void job.catch(() => undefined);
  const timed = Promise.race([
    job,
    new Promise<FastSnapshot>((_, reject) => setTimeout(() => reject(new Error("live refresh timeout")), FAST_REFRESH_TIMEOUT_MS)),
  ]).finally(() => {
    if (inflight.get(key) === timed) inflight.delete(key);
  });
  inflight.set(key, timed);
  setTimeout(() => {
    if (inflight.get(key) === timed) inflight.delete(key);
  }, FAST_REFRESH_TIMEOUT_MS + 50);
  return timed;
}

function minuteRank(raw: string): number {
  const parsed = parseFootballMinute((raw || "").replace(/'/g, ""));
  return parsed ? parsed.base * 100 + parsed.extra : -1;
}

function hostedBoardMatches(): Match[] {
  const key = boardCacheKey({ sport: "football", date: formatSingaporeDate(), tab: "", provider: "auto", tokenHint: "hosted:hosted" });
  return peekBoardPayload(key)?.matches || [];
}

function boardMatchForTick(tick: LiveTick, matches: Match[]): Match | undefined {
  const eventId = tick.id.startsWith("bf-") ? tick.id.slice(3) : "";
  return matches.find((match) => match.id === tick.id)
    || (eventId ? matches.find((match) => match.betsEventId === eventId || match.id === `bf-${eventId}`) : undefined)
    || matches.find((match) => tickMatches(match, tick));
}

function halftimeTick(tick: LiveTick): boolean {
  return tick.minute === "HT" || tick.minute === "中场" || tick.statusText === "中场" || tick.statusText === "HT";
}

/** Publish the same live clock and merged id that /api/matches is already serving. */
export function alignLiveTicks(ticks: LiveTick[], matches: Match[] = hostedBoardMatches(), now = Date.now()): LiveTick[] {
  return ticks.map((tick) => {
    const match = boardMatchForTick(tick, matches);
    const authTickLive = (tick.id.startsWith("ls-") || /^\d{6,}$/.test(tick.id)) && tick.state === "in" && !tickFinished(tick);
    const finished = !authTickLive && (tick.state === "post" || match?.state === "post");
    const id = match?.id || tick.id;
    if (finished) {
      return {
        ...tick,
        id,
        state: "post",
        minute: "",
        statusText: match?.statusText && /点球完|加时完|完场/.test(match.statusText) ? match.statusText : "完场",
        period: Math.max(match?.period || 0, tick.period || 0, 2),
        timerRunning: false,
        clockSeconds: null,
        homeScore: match?.home.score ?? tick.homeScore,
        awayScore: match?.away.score ?? tick.awayScore,
      };
    }
    if (!match || match.state !== "in") {
      const kick = Date.parse(match?.kickoff || tick.kickoff || "");
      const matchIsAuth = Boolean(match && (match.id.startsWith("ls-") || /^\d{6,}$/.test(match.id)));
      const tickHasActivity = (tick.homeScore ?? 0) + (tick.awayScore ?? 0) > 0
        || (tick.homeCorners ?? 0) + (tick.awayCorners ?? 0) > 0
        || tick.homeYellow + tick.awayYellow + tick.homeRed + tick.awayRed > 0;
      if (match?.state === "pre" && ((Number.isFinite(kick) && kick > now) || (matchIsAuth && !authTickLive && !tickHasActivity))) {
        return {
          ...tick,
          id,
          state: "pre",
          minute: "",
          statusText: match.statusText || "未开",
          timerRunning: false,
          clockSeconds: null,
          period: 0,
          homeScore: match.home.score,
          awayScore: match.away.score,
        };
      }
      if (halftimeTick(tick) && kickoffAgeMs(tick.kickoff || "", now) > 70 * 60_000 && minuteRank(tick.minute) < 4600) {
        return { ...tick, id };
      }
      return { ...tick, id, period: tick.period || 1 };
    }
    const boardMinute = match.minute || match.statusText || "";
    const tickMinute = tick.minute || tick.statusText || "";
    const boardRank = minuteRank(boardMinute);
    const tickRank = minuteRank(tickMinute);
    const boardHeld = /^(补时|待确认|中场|HT)$/.test(boardMinute) || /^(补时|待确认|中场)$/.test(match.statusText || "");
    const boardLegal = boardHeld || (boardRank >= 0 && !minuteExceedsKickoff(boardMinute, match.kickoff || tick.kickoff || "", match.period || 1, now));
    // Never let a stale/inflated board minute overwrite a fresh authoritative LiveScore/ESPN tick (or its HT).
    if (authTickLive && (halftimeTick(tick) || tickRank >= 0)) {
      return { ...tick, id, period: tick.period || match.period || 1 };
    }
    const staleHt = halftimeTick(tick) && (boardRank >= 4600 || kickoffAgeMs(match.kickoff || tick.kickoff || "", now) > 70 * 60_000);
    const useBoard = boardLegal && (boardHeld || staleHt || boardRank >= tickRank || tickRank < 0);
    if (!useBoard) return { ...tick, id, period: tick.period || match.period || 1 };
    return {
      ...tick,
      id,
      minute: match.minute,
      statusText: match.statusText || match.minute,
      period: match.period || tick.period || 1,
      clockSeconds: match.clockSeconds ?? tick.clockSeconds,
      clockSyncedAt: match.clockSyncedAt ?? tick.clockSyncedAt,
      timerRunning: match.timerRunning ?? tick.timerRunning,
      homeScore: tick.homeScore ?? match.home.score,
      awayScore: tick.awayScore ?? match.away.score,
      kickoff: tick.kickoff || match.kickoff,
    };
  });
}

/** Board matches that are still live must each have a tick, even if the in-play feed dropped them. */
export function fillBoardLiveTicks(ticks: LiveTick[], matches: Match[] = hostedBoardMatches()): LiveTick[] {
  const next = [...ticks];
  for (const match of matches) {
    if (match.state !== "in" || isZombieLive(match)) continue;
    if (next.some((tick) => tick.id === match.id || boardMatchForTick(tick, [match])?.id === match.id)) continue;
    next.push(tickFromMatch(match));
  }
  return next;
}

function presentSnapshot(snapshot: FastSnapshot, now = Date.now()): FastSnapshot {
  const board = hostedBoardMatches();
  const aligned = alignLiveTicks(freshLiveTicks(snapshot.ticks, new Date(snapshot.at).toISOString(), now), board, now);
  const ticks = fillBoardLiveTicks(aligned, board);
  return { ...snapshot, ticks, stale: now - snapshot.at > LIVE_MAX_AGE_MS };
}

export function peekLiveMatches(token = ""): Match[] {
  hydrateFastDisk();
  const key = token ? `bets:${token.slice(-6)}` : "free";
  return liveBoards.get(key) || snapshots.get(key)?.matches || [];
}

export function peekLiveFast(token = ""): FastSnapshot | null {
  hydrateFastDisk();
  const key = token ? `bets:${token.slice(-6)}` : "free";
  const cached = snapshots.get(key) || snapshots.get("free");
  return cached ? presentSnapshot(cached) : null;
}

export function peekLiveFastRaw(token = ""): FastSnapshot | null {
  hydrateFastDisk();
  const key = token ? `bets:${token.slice(-6)}` : "free";
  return snapshots.get(key) || snapshots.get("free") || null;
}

export async function refreshLiveFast(token = ""): Promise<FastSnapshot> {
  hydrateFastDisk();
  const snapshot = await refresh(token);
  return presentSnapshot(snapshot);
}

export async function getLiveFast(token = ""): Promise<FastSnapshot> {
  hydrateFastDisk();
  const key = token ? `bets:${token.slice(-6)}` : "free";
  const cached = snapshots.get(key) || (!token ? undefined : snapshots.get("free"));
  const now = Date.now();
  if (cached && now - cached.at < FAST_TTL_MS) return presentSnapshot(cached, now);
  if (cached && now - cached.at <= FAST_STALE_SYNC_MS) {
    // Mildly stale (<= 90 s): answer instantly and refresh in the background.
    void refresh(token).catch(() => undefined);
    return presentSnapshot(cached, now);
  }
  if (cached) {
    // v2.6.0: badly stale (> 90 s) snapshot: wait briefly for a fresh pull instead of serving old ticks.
    const pending = refresh(token);
    const winner = await Promise.race([
      pending.then((snapshot) => presentSnapshot(snapshot)).catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), FAST_STALE_WAIT_MS)),
    ]);
    if (winner && Date.now() - winner.at <= FAST_STALE_SYNC_MS) return winner;
    const settled = await Promise.race([
      pending.then((snapshot) => presentSnapshot(snapshot)).catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), Math.max(0, FAST_REFRESH_TIMEOUT_MS - FAST_STALE_WAIT_MS))),
    ]);
    if (settled && Date.now() - settled.at <= FAST_STALE_SYNC_MS) return settled;
    const late = snapshots.get(key) || snapshots.get("free");
    if (late && Date.now() - late.at <= FAST_STALE_SYNC_MS) return presentSnapshot(late);
    return presentSnapshot(cached, now);
  }
  // Cold start with no snapshot at all: wait briefly (v2.5.9 fast cold start, under Render's 5 s health cap).
  const pending = refresh(token);
  const winner = await Promise.race([
    pending.then((snapshot) => presentSnapshot(snapshot)).catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), FAST_COLD_WAIT_MS)),
  ]);
  if (winner) return winner;
  const late = snapshots.get(key);
  if (late) return presentSnapshot(late);
  return { at: Date.now(), source: "pending", ticks: [], stale: true };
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
    liveWatch.activeToken = token;
    paidListeners.add(listener);
  } else {
    freeListeners.add(listener);
  }
  if (!liveWatch.timer) {
    liveWatch.timer = setInterval(() => {
      if (freeListeners.size) void refresh("").catch(() => undefined);
      if (paidListeners.size && liveWatch.activeToken) void refresh(liveWatch.activeToken).catch(() => undefined);
    }, 4000);
  }
  void getLiveFast(token).then(listener).catch(() => undefined);
  return () => {
    freeListeners.delete(listener);
    paidListeners.delete(listener);
    if (!paidListeners.size) liveWatch.activeToken = "";
    if (!freeListeners.size && !paidListeners.size && liveWatch.timer) {
      clearInterval(liveWatch.timer);
      liveWatch.timer = null;
    }
  };
}
