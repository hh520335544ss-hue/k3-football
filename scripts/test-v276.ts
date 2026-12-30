import "./offline-fetch";
import { betsApiSingleton, betsBudgetAllows, fetchBetsApi, resetBetsBudgetForTest, setBetsBudgetForTest, setBetsFetchTimeoutForTest, stopBetsTimersForTest } from "../lib/bets-client";
import { stopFootballWarmupForTest } from "../lib/board-warm";
import { resetLoopHealthForTest } from "../lib/loop-health";
import { marketLockSnapshot } from "../lib/market";
import { stopWatchdogForTest, tickWatchdog } from "../lib/watchdog";
import { localizeTeamName } from "../lib/zh-names";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

function jsonResponse(body: unknown, headers: Record<string, string> = {}, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

async function main() {
  const originalFetch = globalThis.fetch;
  resetBetsBudgetForTest();
  resetLoopHealthForTest();
  stopWatchdogForTest();

  setBetsFetchTimeoutForTest(250);
  globalThis.fetch = (() => new Promise<Response>(() => undefined)) as typeof fetch;
  const hungStarted = Date.now();
  let hungRejected = false;
  try {
    await fetchBetsApi("/v3/events/inplay?sport_id=1", "test-token");
  } catch {
    hungRejected = true;
  }
  check("hung fetch rejects", hungRejected);
  check("hung fetch releases slot", betsApiSingleton().active === 0, String(betsApiSingleton().active));
  check("hung fetch clears inflight", betsApiSingleton().inflight.size === 0, String(betsApiSingleton().inflight.size));
  check("hung fetch timed out", Date.now() - hungStarted < 2_000, String(Date.now() - hungStarted));

  globalThis.fetch = (async () => jsonResponse({ success: 1, results: [] }, { "x-ratelimit-remaining": "1800", "x-ratelimit-limit": "3600" })) as typeof fetch;
  setBetsFetchTimeoutForTest(2_000);
  const recovered = await fetchBetsApi("/v3/events/inplay?sport_id=1&skip_esports=1", "test-token");
  check("loop recovers after hung fetch", recovered.success === 1);
  check("recovered slot free", betsApiSingleton().active === 0);

  globalThis.fetch = (async () => {
    throw new Error("upstream down");
  }) as typeof fetch;
  let threw = false;
  try {
    await fetchBetsApi("/v3/events/upcoming?sport_id=1", "test-token");
  } catch {
    threw = true;
  }
  check("thrown fetch rejects", threw);
  check("thrown fetch releases slot", betsApiSingleton().active === 0, String(betsApiSingleton().active));

  globalThis.fetch = (async () => jsonResponse({ success: 1, results: [{ id: "1" }] }, { "x-ratelimit-remaining": "1790", "x-ratelimit-limit": "3600" })) as typeof fetch;
  const afterThrow = await fetchBetsApi("/v3/events/ended?sport_id=1", "test-token");
  check("loop recovers after throw", afterThrow.success === 1);

  resetBetsBudgetForTest();
  setBetsBudgetForTest({ remaining: 2000, limit: 3600 });
  globalThis.fetch = (async () => jsonResponse({ success: 1, results: [] })) as typeof fetch;
  await fetchBetsApi("/v3/events/inplay?sport_id=1&missing=1", "test-token");
  check("missing rate header does not zero remaining", (betsApiSingleton().remaining ?? 0) > 0, String(betsApiSingleton().remaining));
  check("missing rate header keeps list allowed", betsBudgetAllows("list"));

  resetBetsBudgetForTest();
  setBetsBudgetForTest({ remaining: 0, limit: 3600, cooldownUntil: Date.now() - 1 });
  check("zero remaining still probes live", betsBudgetAllows("live"));
  check("zero remaining blocks list", !betsBudgetAllows("list"));

  const jobs = (globalThis as { __k3MarketJobs?: { backfillBusy: boolean; cornerBusy: boolean; backfillAt: number; cornerAt: number } }).__k3MarketJobs;
  if (jobs) {
    jobs.cornerBusy = true;
    jobs.cornerAt = Date.now() - 61_000;
    jobs.backfillBusy = true;
    jobs.backfillAt = Date.now() - 61_000;
  }
  const state = betsApiSingleton();
  state.active = 2;
  state.holds = [{ id: 1, at: Date.now() - 61_000 }, { id: 2, at: Date.now() - 61_000 }];
  const savedBetsToken = process.env.BETSAPI_TOKEN;
  delete process.env.BETSAPI_TOKEN;
  let fired: string[] = [];
  try {
    fired = tickWatchdog(Date.now());
    check("watchdog notices stale locks", fired.includes("odds-lock") && fired.includes("corner-lock"), fired.join(","));
    check("watchdog clears corner lock", !marketLockSnapshot().cornerBusy);
    check("watchdog clears odds lock", !marketLockSnapshot().backfillBusy);
    check("watchdog clears semaphore", betsApiSingleton().active === 0, String(betsApiSingleton().active));
  } finally {
    if (savedBetsToken == null) delete process.env.BETSAPI_TOKEN;
    else process.env.BETSAPI_TOKEN = savedBetsToken;
  }

  check("name USM El Harrach", localizeTeamName("USM El Harrach") === "哈拉奇", localizeTeamName("USM El Harrach"));
  check("name Alexandria Petroleum", localizeTeamName("Alexandria Petroleum") === "亚历山大石油", localizeTeamName("Alexandria Petroleum"));

  const again = await import("../lib/bets-client");
  check("singleton still shared", again.betsApiSingleton() === betsApiSingleton());

  globalThis.fetch = originalFetch;
  resetBetsBudgetForTest();
  stopWatchdogForTest();
  stopFootballWarmupForTest();
  stopBetsTimersForTest();
  delete process.env.BETSAPI_TOKEN;

  if (failed) {
    console.error(`${failed} failed`);
    process.exit(1);
  }
  console.log("ok v2.7.6 timeout, watchdog, and names");
  process.exit(0);
}

void main();
