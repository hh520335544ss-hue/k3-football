import { serverApiFootballKey } from "./api-football";
import { boardCacheKey, loadBoardSwr } from "./board-swr";
import { getLiveFast } from "./live-fast";
import { formatSingaporeDate } from "./time";

const globalWarm = globalThis as typeof globalThis & { __k3FootballWarm?: ReturnType<typeof setInterval> };

export function startFootballWarmup(loader: (date: string, betsToken: string, footballKey: string) => Promise<import("./types").ScoreboardPayload>): void {
  if (globalWarm.__k3FootballWarm) return;
  const tick = () => {
    const date = formatSingaporeDate();
    const betsToken = process.env.BETSAPI_TOKEN?.trim() || "";
    const footballKey = serverApiFootballKey();
    const key = boardCacheKey({ sport: "football", date, tab: "", provider: "auto", tokenHint: "hosted:hosted" });
    void loadBoardSwr(key, () => loader(date, betsToken, footballKey)).catch(() => undefined);
    void getLiveFast("").catch(() => undefined);
    if (betsToken) void getLiveFast(betsToken).catch(() => undefined);
  };
  tick();
  globalWarm.__k3FootballWarm = setInterval(tick, 45_000);
}
