import { startFootballWarmup } from "./board-warm";
import { loadAutoFootballBoard } from "./football-board";

export function ensureFootballWarmup(): void {
  try {
    startFootballWarmup((date, betsToken, footballKey) => loadAutoFootballBoard({
      date,
      tab: "",
      betsToken,
      footballKey,
    }));
  } catch {
    /* request path must stay up even if warmup fails to start */
  }
}
