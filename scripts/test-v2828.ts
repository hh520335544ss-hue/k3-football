import { readFileSync } from "node:fs";
import { join } from "node:path";
import { stopFootballWarmupForTest } from "../lib/board-warm";
import { loopHealthSingleton, markLoop, resetLoopHealthForTest } from "../lib/loop-health";
import { marketLockSnapshot, resetMarketLocks } from "../lib/market";
import { stopWatchdogForTest, tickWatchdog } from "../lib/watchdog";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

// 1. Live-only staleness does NOT nuke active market locks (prevents overlapping 80-match odds storms)
resetLoopHealthForTest();
const now = Date.now();
const health = loopHealthSingleton();
health.watchdog = now - 60_000;
markLoop("live", now - 50_000);
markLoop("list", now - 10_000);
markLoop("odds", now - 10_000);
markLoop("corners", now - 10_000);

const g = globalThis as typeof globalThis & {
  __k3MarketJobs?: { backfillBusy: boolean; cornerBusy: boolean; backfillAt: number; cornerAt: number; backfillGen: number; cornerGen: number };
};
if (g.__k3MarketJobs) {
  g.__k3MarketJobs.backfillBusy = true;
  g.__k3MarketJobs.backfillAt = now - 10_000;
  g.__k3MarketJobs.cornerBusy = true;
  g.__k3MarketJobs.cornerAt = now - 10_000;
}
const savedToken = process.env.BETSAPI_TOKEN;
delete process.env.BETSAPI_TOKEN;
try {
  const fired = tickWatchdog(now);
  check("live staleness fires live", fired.includes("live"), fired.join(","));
  check("live staleness does NOT reset healthy market backfill lock", marketLockSnapshot().backfillBusy === true);
  check("live staleness does NOT reset healthy corner lock", marketLockSnapshot().cornerBusy === true);

  // 2. resetMarketLocks bumps generation counters so superseded loops exit immediately
  const genBefore = g.__k3MarketJobs?.backfillGen ?? 0;
  const cGenBefore = g.__k3MarketJobs?.cornerGen ?? 0;
  resetMarketLocks("test");
  check("resetMarketLocks increments backfillGen", (g.__k3MarketJobs?.backfillGen ?? 0) === genBefore + 1);
  check("resetMarketLocks increments cornerGen", (g.__k3MarketJobs?.cornerGen ?? 0) === cGenBefore + 1);
  check("resetMarketLocks clears busy flags", !marketLockSnapshot().backfillBusy && !marketLockSnapshot().cornerBusy);
} finally {
  if (savedToken != null) process.env.BETSAPI_TOKEN = savedToken;
  stopWatchdogForTest();
  stopFootballWarmupForTest();
  resetLoopHealthForTest();
}

// 3. Standings fetch has an AbortController timeout
const standingsSrc = readFileSync(join(process.cwd(), "lib/standings.ts"), "utf8");
check("standings fetch uses AbortController signal", standingsSrc.includes("new AbortController()") && standingsSrc.includes("signal: ctrl.signal"));

if (failed) {
  console.error(`failed ${failed}`);
  process.exit(1);
}
console.log("ok v2.8.28 targeted watchdog resets, generation-guarded market loops, and standings timeout");
