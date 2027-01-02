import { serverApiFootballKey } from "./api-football";
import { boardCacheKey, commitBoardSnapshot, peekBoardBytes, peekBoardPayload, refreshBoardInBackground } from "./board-swr";
import { ensureBetsApiTimers } from "./bets-client";
import { overlayTodayLive } from "./live-overlay";
import { peekLiveFastRaw, refreshLiveFast } from "./live-fast";
import { markLoop } from "./loop-health";
import { formatSingaporeDate } from "./time";
import type { Match, ScoreboardPayload } from "./types";

const BOARD_INTERVAL_MS = 20_000;
const LIVE_INTERVAL_MS = 6_000;
const IDLE_LIVE_INTERVAL_MS = 18_000;
const BOARD_TIMEOUT_MS = 90_000;
const LIVE_TIMEOUT_MS = 12_000;
const WARM_WAIT_MS = 20_000;

const globalWarm = globalThis as typeof globalThis & {
  __k3FootballWarmBoard?: ReturnType<typeof setInterval>;
  __k3FootballWarmLive?: ReturnType<typeof setInterval>;
  __k3FootballWarmBoardJob?: Promise<void> | null;
  __k3FootballWarmLiveJob?: Promise<void> | null;
  __k3FootballWarmBoardAt?: number;
  __k3FootballWarmLiveAt?: number;
  __k3FootballWarmReady?: Promise<void> | null;
};

function hostedBoardKey(date: string): string {
  return boardCacheKey({ sport: "football", date, tab: "", provider: "auto", tokenHint: "hosted:hosted" });
}

function liveSignature(matches: Match[]): string {
  return matches
    .filter((match) => match.state === "in")
    .map((match) => `${match.id}:${match.home.score ?? ""}:${match.away.score ?? ""}:${match.minute || ""}:${match.statusText || ""}`)
    .join("|");
}

function releaseLater(kind: "board" | "live", job: Promise<void>, ms: number): void {
  const timer = setTimeout(() => {
    if (kind === "board" && globalWarm.__k3FootballWarmBoardJob === job) globalWarm.__k3FootballWarmBoardJob = null;
    if (kind === "live" && globalWarm.__k3FootballWarmLiveJob === job) globalWarm.__k3FootballWarmLiveJob = null;
  }, ms);
  void job.finally(() => {
    clearTimeout(timer);
    if (kind === "board" && globalWarm.__k3FootballWarmBoardJob === job) globalWarm.__k3FootballWarmBoardJob = null;
    if (kind === "live" && globalWarm.__k3FootballWarmLiveJob === job) globalWarm.__k3FootballWarmLiveJob = null;
  });
}

async function publishLiveSnapshot(): Promise<void> {
  const date = formatSingaporeDate();
  const key = hostedBoardKey(date);
  const current = peekBoardPayload(key);
  if (!current?.matches?.length) return;
  const betsToken = process.env.BETSAPI_TOKEN?.trim() || "";
  const overlaid = await overlayTodayLive(current, betsToken, date);
  const clockSignature = (matches: Match[]) => matches.filter((match) => match.state === "in").map((match) => `${match.id}:${match.minute}:${match.clockSyncedAt || 0}`).join("|");
  if (liveSignature(overlaid.matches) === liveSignature(current.matches) && clockSignature(overlaid.matches) === clockSignature(current.matches) && overlaid.matches.length === current.matches.length) return;
  commitBoardSnapshot(key, {
    ...overlaid,
    generatedAt: new Date().toISOString(),
    liveCount: overlaid.matches.filter((match) => match.state === "in").length,
  });
}

export function startFootballWarmup(loader: (date: string, betsToken: string, footballKey: string) => Promise<ScoreboardPayload>): Promise<void> {
  if (globalWarm.__k3FootballWarmReady) return globalWarm.__k3FootballWarmReady;
  const boardTick = () => {
    const now = Date.now();
    if (globalWarm.__k3FootballWarmBoardJob && now - (globalWarm.__k3FootballWarmBoardAt || 0) < BOARD_TIMEOUT_MS) return globalWarm.__k3FootballWarmBoardJob;
    globalWarm.__k3FootballWarmBoardAt = now;
    const date = formatSingaporeDate();
    const betsToken = process.env.BETSAPI_TOKEN?.trim() || "";
    const footballKey = serverApiFootballKey();
    const key = hostedBoardKey(date);
    const job = refreshBoardInBackground(key, () => loader(date, betsToken, footballKey), peekBoardPayload(key) || undefined)
      .then((payload) => {
        if (payload?.matches?.length) markLoop("list");
      })
      .catch(() => undefined);
    globalWarm.__k3FootballWarmBoardJob = job;
    releaseLater("board", job, BOARD_TIMEOUT_MS);
    return job;
  };

  const liveTick = () => {
    const now = Date.now();
    if (globalWarm.__k3FootballWarmLiveJob && now - (globalWarm.__k3FootballWarmLiveAt || 0) < LIVE_TIMEOUT_MS) return globalWarm.__k3FootballWarmLiveJob;
    const betsToken = process.env.BETSAPI_TOKEN?.trim() || "";
    const liveNow = peekLiveFastRaw(betsToken) || peekLiveFastRaw("");
    const liveAge = liveNow ? now - liveNow.at : Number.POSITIVE_INFINITY;
    const hasLive = Boolean(liveNow?.ticks?.some((tick) => tick.state === "in") || liveNow?.matches?.some((match) => match.state === "in"));
    if (liveNow && liveAge <= 90_000 && !hasLive && now - (globalWarm.__k3FootballWarmLiveAt || 0) < IDLE_LIVE_INTERVAL_MS) return globalWarm.__k3FootballWarmLiveJob || Promise.resolve();
    globalWarm.__k3FootballWarmLiveAt = now;
    const job = (async () => {
      await refreshLiveFast("");
      if (betsToken) await refreshLiveFast(betsToken);
      await publishLiveSnapshot();
      markLoop("live");
    })().catch(() => undefined);
    globalWarm.__k3FootballWarmLiveJob = job;
    releaseLater("live", job, LIVE_TIMEOUT_MS);
    return job;
  };

  const ready = (async () => {
    const date = formatSingaporeDate();
    const key = hostedBoardKey(date);
    peekBoardBytes(key);
    try {
      boardTick();
      liveTick();
    } catch {
      globalWarm.__k3FootballWarmBoardJob = null;
      globalWarm.__k3FootballWarmLiveJob = null;
    }
    if (!globalWarm.__k3FootballWarmBoard) {
      globalWarm.__k3FootballWarmBoard = setInterval(() => {
        try {
          boardTick();
        } catch {
          globalWarm.__k3FootballWarmBoardJob = null;
        }
      }, BOARD_INTERVAL_MS);
      globalWarm.__k3FootballWarmBoard.unref?.();
    }
    if (!globalWarm.__k3FootballWarmLive) {
      globalWarm.__k3FootballWarmLive = setInterval(() => {
        try {
          liveTick();
        } catch {
          globalWarm.__k3FootballWarmLiveJob = null;
        }
      }, LIVE_INTERVAL_MS);
      globalWarm.__k3FootballWarmLive.unref?.();
    }
    if (peekBoardBytes(key)) return;
    const started = Date.now();
    while (Date.now() - started < WARM_WAIT_MS) {
      const pending = globalWarm.__k3FootballWarmBoardJob;
      if (pending) await Promise.race([pending, new Promise((resolve) => setTimeout(resolve, 250))]);
      else await new Promise((resolve) => setTimeout(resolve, 250));
      if (peekBoardBytes(key)) {
        await publishLiveSnapshot().catch(() => undefined);
        return;
      }
    }
  })();

  globalWarm.__k3FootballWarmReady = ready;
  return ready;
}

export function kickFootballLoops(loader: (date: string, betsToken: string, footballKey: string) => Promise<ScoreboardPayload>): void {
  ensureBetsApiTimers();
  if (!globalWarm.__k3FootballWarmReady) {
    void startFootballWarmup(loader);
    return;
  }
  const date = formatSingaporeDate();
  const betsToken = process.env.BETSAPI_TOKEN?.trim() || "";
  const footballKey = serverApiFootballKey();
  const key = hostedBoardKey(date);
  if (globalWarm.__k3FootballWarmBoardJob && Date.now() - (globalWarm.__k3FootballWarmBoardAt || 0) < BOARD_TIMEOUT_MS) {
    return;
  }
  globalWarm.__k3FootballWarmLiveJob = null;
  const boardJob = refreshBoardInBackground(key, () => loader(date, betsToken, footballKey), peekBoardPayload(key) || undefined)
    .then((payload) => {
      if (payload?.matches?.length) markLoop("list");
    })
    .catch(() => undefined);
  globalWarm.__k3FootballWarmBoardJob = boardJob;
  globalWarm.__k3FootballWarmBoardAt = Date.now();
  releaseLater("board", boardJob, BOARD_TIMEOUT_MS);
  const liveJob = (async () => {
    await refreshLiveFast("");
    if (betsToken) await refreshLiveFast(betsToken);
    await publishLiveSnapshot();
    markLoop("live");
  })().catch(() => undefined);
  globalWarm.__k3FootballWarmLiveJob = liveJob;
  globalWarm.__k3FootballWarmLiveAt = Date.now();
  releaseLater("live", liveJob, LIVE_TIMEOUT_MS);
  if (!globalWarm.__k3FootballWarmBoard || !globalWarm.__k3FootballWarmLive) {
    globalWarm.__k3FootballWarmReady = null;
    void startFootballWarmup(loader);
  }
}

export function warmTimerSnapshot(): { board: boolean; live: boolean } {
  return {
    board: Boolean(globalWarm.__k3FootballWarmBoard),
    live: Boolean(globalWarm.__k3FootballWarmLive),
  };
}

export function stopFootballWarmupForTest(): void {
  if (globalWarm.__k3FootballWarmBoard) clearInterval(globalWarm.__k3FootballWarmBoard);
  if (globalWarm.__k3FootballWarmLive) clearInterval(globalWarm.__k3FootballWarmLive);
  globalWarm.__k3FootballWarmBoard = undefined;
  globalWarm.__k3FootballWarmLive = undefined;
  globalWarm.__k3FootballWarmBoardJob = null;
  globalWarm.__k3FootballWarmLiveJob = null;
  globalWarm.__k3FootballWarmReady = null;
}

export async function waitForHostedSnapshot(ms = 2_500): Promise<boolean> {
  const key = hostedBoardKey(formatSingaporeDate());
  if (peekBoardBytes(key)) return true;
  const started = Date.now();
  while (Date.now() - started < ms) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    if (peekBoardBytes(key)) return true;
  }
  return Boolean(peekBoardBytes(key));
}
