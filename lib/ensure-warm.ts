import { startFootballWarmup, waitForHostedSnapshot } from "./board-warm";
import { loadAutoFootballBoard } from "./football-board";
import { startWatchdog } from "./watchdog";

function loader(date: string, betsToken: string, footballKey: string) {
  return loadAutoFootballBoard({
    date,
    tab: "",
    betsToken,
    footballKey,
  });
}

export function ensureFootballWarmup(): void {
  try {
    void startFootballWarmup(loader);
    startWatchdog();
  } catch {
    /* request path must stay up even if warmup fails to start */
  }
}

export async function warmFootballBoard(): Promise<void> {
  try {
    await startFootballWarmup(loader);
    startWatchdog();
  } catch {
    /* startup must continue even if the first snapshot is late */
  }
}

export async function waitForFootballSnapshot(ms = 2_500): Promise<boolean> {
  ensureFootballWarmup();
  return waitForHostedSnapshot(ms);
}
