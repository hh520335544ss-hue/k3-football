import { serverApiFootballKey } from "./api-football";
import { boardCacheKey, loadBoardSwr } from "./board-swr";
import { getLiveFast } from "./live-fast";
import { formatSingaporeDate } from "./time";

const globalWarm = globalThis as typeof globalThis & {
  __k3FootballWarm?: ReturnType<typeof setInterval>;
  __k3FootballWarmBusy?: boolean;
};

export function startFootballWarmup(loader: (date: string, betsToken: string, footballKey: string) => Promise<import("./types").ScoreboardPayload>): void {
  if (globalWarm.__k3FootballWarm) return;
  const tick = () => {
    if (globalWarm.__k3FootballWarmBusy) return;
    globalWarm.__k3FootballWarmBusy = true;
    const date = formatSingaporeDate();
    const betsToken = process.env.BETSAPI_TOKEN?.trim() || "";
    const footballKey = serverApiFootballKey();
    const key = boardCacheKey({ sport: "football", date, tab: "", provider: "auto", tokenHint: "hosted:hosted" });
    const warm = Promise.allSettled([
      loadBoardSwr(key, () => loader(date, betsToken, footballKey)),
      getLiveFast(""),
      betsToken ? getLiveFast(betsToken) : Promise.resolve(null),
    ]);
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, 25_000));
    void Promise.race([warm, timeout]).finally(() => {
      globalWarm.__k3FootballWarmBusy = false;
    });
  };
  tick();
  globalWarm.__k3FootballWarm = setInterval(tick, 20_000);
}
