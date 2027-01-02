import { kickFootballLoops, warmTimerSnapshot } from "./board-warm";
import { ensureBetsApiTimers, reapExpiredSlots, resetBetsApiLocks } from "./bets-client";
import { resetDayRefreshLocks } from "./bets-football";
import { loadAutoFootballBoard } from "./football-board";
import { loopHealthSingleton, loopHealthSnapshot, markLoop } from "./loop-health";
import { marketLockSnapshot, resetMarketLocks } from "./market";

const WATCHDOG_MS = 5_000;
const LIVE_STALE_MS = 45_000;
const LIST_STALE_MS = 90_000;
const ODDS_STALE_MS = 120_000;
const CORNER_STALE_MS = 270_000;
const BETS_RESET_COOLDOWN_MS = 60_000;
let lastBetsResetAt = 0;

function loader(date: string, betsToken: string, footballKey: string) {
  return loadAutoFootballBoard({
    date,
    tab: "",
    betsToken,
    footballKey,
  });
}

function stale(last: number, limit: number, now: number, started: number): boolean {
  if (!last) return now - started >= limit;
  return now - last >= limit;
}

export function tickWatchdog(now = Date.now()): string[] {
  const health = loopHealthSingleton();
  if (!health.startedAt) health.startedAt = health.watchdog || now;
  const started = health.startedAt;
  const loops = loopHealthSnapshot();
  const fired: string[] = [];
  ensureBetsApiTimers();
  reapExpiredSlots(now);
  const timers = warmTimerSnapshot();
  if (health.watchdog && (!timers.board || !timers.live) && now - started >= LIST_STALE_MS) fired.push("timers");
  if (stale(loops.live, LIVE_STALE_MS, now, started)) fired.push("live");
  if (stale(loops.list, LIST_STALE_MS, now, started)) fired.push("list");
  if (stale(loops.odds, ODDS_STALE_MS, now, started)) fired.push("odds");
  if (stale(loops.corners, CORNER_STALE_MS, now, started)) fired.push("corners");
  const locks = marketLockSnapshot();
  if (locks.backfillBusy && locks.backfillAt && now - locks.backfillAt >= 60_000) fired.push("odds-lock");
  if (locks.cornerBusy && locks.cornerAt && now - locks.cornerAt >= 60_000) fired.push("corner-lock");
  health.watchdog = now;
  if (!fired.length) return fired;
  const reason = fired.join(",");
  const marketStale = fired.includes("odds-lock") || fired.includes("corner-lock") || fired.includes("odds") || fired.includes("corners");
  const listStale = fired.includes("list") || fired.includes("timers");
  const betsStale = fired.includes("live") || listStale;
  if (betsStale && now - lastBetsResetAt >= BETS_RESET_COOLDOWN_MS) {
    lastBetsResetAt = now;
    resetBetsApiLocks(reason);
  }
  if (marketStale) resetMarketLocks(reason);
  if (listStale) resetDayRefreshLocks();
  console.info(`[watchdog] stale=${reason} live=${loops.live || 0} list=${loops.list || 0} odds=${loops.odds || 0} corners=${loops.corners || 0}`);
  if (listStale || fired.includes("live")) {
    try {
      kickFootballLoops(loader);
    } catch (error) {
      console.info(`[watchdog] reschedule failed ${error instanceof Error ? error.message : "error"}`);
    }
  }
  if (fired.includes("live")) markLoop("live", now);
  if (listStale) markLoop("list", now);
  if (fired.includes("odds") || fired.includes("odds-lock")) markLoop("odds", now);
  if (fired.includes("corners") || fired.includes("corner-lock")) markLoop("corners", now);
  return fired;
}

export function startWatchdog(): void {
  const health = loopHealthSingleton();
  if (health.watchdogTimer) return;
  if (!health.watchdog) health.watchdog = Date.now();
  health.watchdogTimer = setInterval(() => {
    try {
      tickWatchdog();
    } catch (error) {
      console.info(`[watchdog] tick failed ${error instanceof Error ? error.message : "error"}`);
    }
  }, WATCHDOG_MS);
  health.watchdogTimer.unref?.();
}

export function stopWatchdogForTest(): void {
  const health = loopHealthSingleton();
  if (health.watchdogTimer) clearInterval(health.watchdogTimer);
  health.watchdogTimer = undefined;
}
