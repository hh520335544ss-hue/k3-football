import { serverApiFootballKey } from "./api-football";
import { boardCacheKey, commitBoardSnapshot } from "./board-swr";
import { peekLiveFastRaw, refreshLiveFast } from "./live-fast";
import { formatSingaporeDate } from "./time";
import type { ScoreboardPayload } from "./types";

const BOARD_INTERVAL_MS = 45_000;
const LIVE_INTERVAL_MS = 18_000;
const BOARD_TIMEOUT_MS = 55_000;
const LIVE_TIMEOUT_MS = 12_000;

const globalWarm = globalThis as typeof globalThis & {
  __k3FootballWarmBoard?: ReturnType<typeof setInterval>;
  __k3FootballWarmLive?: ReturnType<typeof setInterval>;
  __k3FootballWarmBoardJob?: Promise<void> | null;
  __k3FootballWarmLiveJob?: Promise<void> | null;
  __k3FootballWarmBoardAt?: number;
  __k3FootballWarmLiveAt?: number;
};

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

export function startFootballWarmup(loader: (date: string, betsToken: string, footballKey: string) => Promise<ScoreboardPayload>): void {
  if (globalWarm.__k3FootballWarmBoard && globalWarm.__k3FootballWarmLive) return;
  const boardTick = () => {
    const now = Date.now();
    if (globalWarm.__k3FootballWarmBoardJob && now - (globalWarm.__k3FootballWarmBoardAt || 0) < BOARD_TIMEOUT_MS) return;
    globalWarm.__k3FootballWarmBoardAt = now;
    const date = formatSingaporeDate();
    const betsToken = process.env.BETSAPI_TOKEN?.trim() || "";
    const footballKey = serverApiFootballKey();
    const key = boardCacheKey({ sport: "football", date, tab: "", provider: "auto", tokenHint: "hosted:hosted" });
    const job = loader(date, betsToken, footballKey)
      .then((payload) => {
        commitBoardSnapshot(key, payload);
      })
      .catch(() => undefined);
    globalWarm.__k3FootballWarmBoardJob = job;
    releaseLater("board", job, BOARD_TIMEOUT_MS);
  };

  const liveTick = () => {
    const now = Date.now();
    if (globalWarm.__k3FootballWarmLiveJob && now - (globalWarm.__k3FootballWarmLiveAt || 0) < LIVE_TIMEOUT_MS) return;
    const betsToken = process.env.BETSAPI_TOKEN?.trim() || "";
    const liveNow = peekLiveFastRaw(betsToken) || peekLiveFastRaw("");
    const liveAge = liveNow ? now - liveNow.at : Number.POSITIVE_INFINITY;
    const hasLive = Boolean(liveNow?.ticks?.some((tick) => tick.state === "in") || liveNow?.matches?.some((match) => match.state === "in"));
    if (liveNow && liveAge <= 90_000 && !hasLive && now - (globalWarm.__k3FootballWarmLiveAt || 0) < BOARD_INTERVAL_MS) return;
    globalWarm.__k3FootballWarmLiveAt = now;
    const job = (async () => {
      await refreshLiveFast("");
      if (betsToken) await refreshLiveFast(betsToken);
    })().catch(() => undefined);
    globalWarm.__k3FootballWarmLiveJob = job;
    releaseLater("live", job, LIVE_TIMEOUT_MS);
  };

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
  }
  if (!globalWarm.__k3FootballWarmLive) {
    globalWarm.__k3FootballWarmLive = setInterval(() => {
      try {
        liveTick();
      } catch {
        globalWarm.__k3FootballWarmLiveJob = null;
      }
    }, LIVE_INTERVAL_MS);
  }
}
