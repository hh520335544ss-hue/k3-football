import { readFileSync } from "node:fs";
import { refreshBoardInBackground } from "../lib/board-swr";
import { loopHealthSingleton, resetLoopHealthForTest } from "../lib/loop-health";
import { stopWatchdogForTest, tickWatchdog } from "../lib/watchdog";
import { stopFootballWarmupForTest } from "../lib/board-warm";
import type { ScoreboardPayload } from "../lib/types";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

function payload(fetchedAt: string): ScoreboardPayload {
  return {
    ok: true,
    source: "betsapi",
    sourceLabel: "test",
    date: "2027-01-02",
    timezone: "Asia/Singapore",
    fetchedAt,
    cached: false,
    liveCount: 0,
    matches: [{
      id: "bf-1",
      sport: "football",
      leagueId: "test",
      leagueSlug: "test",
      leagueName: "Test",
      leagueNameZh: "测试",
      leagueColor: "#000",
      kickoff: "2027-01-02T12:00:00.000Z",
      kickoffTime: "20:00",
      singaporeDate: "2027-01-02",
      state: "pre",
      statusText: "未开",
      minute: "",
      clockSeconds: null,
      period: 0,
      home: { id: "h", name: "Home", nameZh: "主队", shortName: "主队", abbr: "HOM", logo: "", score: null, corners: null, yellow: 0, red: 0 },
      away: { id: "a", name: "Away", nameZh: "客队", shortName: "客队", abbr: "AWY", logo: "", score: null, corners: null, yellow: 0, red: 0 },
      htHome: null,
      htAway: null,
      venue: "",
      events: [],
      stats: null,
      referenceLine: null,
    }],
    sport: "football",
  };
}

async function main() {
  const savedToken = process.env.BETSAPI_TOKEN;
  delete process.env.BETSAPI_TOKEN;
  let loads = 0;
  const key = "football|2027-01-02|all|auto|hosted:test-v2829";
  const loader = () => {
    loads += 1;
    return new Promise<ScoreboardPayload>((resolve) => {
      setTimeout(() => resolve(payload(new Date().toISOString())), 80);
    });
  };
  const first = refreshBoardInBackground(key, loader);
  const second = refreshBoardInBackground(key, loader);
  const [a, b] = await Promise.all([first, second]);
  check("overlapping board refresh shares one load", loads === 1, `loads=${loads}`);
  check("shared refresh returns the loaded board", Boolean(a.matches.length && b.matches.length));

  resetLoopHealthForTest();
  const health = loopHealthSingleton();
  const now = Date.now();
  health.startedAt = now - 20_000;
  health.watchdog = now - 5_000;
  health.list = 0;
  health.live = now - 1_000;
  health.odds = now - 1_000;
  health.corners = now - 1_000;
  const early = tickWatchdog(now);
  check("a list loop that never finished is not stale after one watchdog tick", !early.includes("list"), early.join(","));

  health.startedAt = now - 120_000;
  health.watchdog = now - 5_000;
  health.list = 0;
  const late = tickWatchdog(now);
  check("a list loop that never finished becomes stale from process start", late.includes("list"), late.join(","));

  const warm = readFileSync(new URL("../lib/board-warm.ts", import.meta.url), "utf8");
  check("board warmup does not drop an in-flight list job at 32s", warm.includes("BOARD_TIMEOUT_MS = 90_000"));
  const swr = readFileSync(new URL("../lib/board-swr.ts", import.meta.url), "utf8");
  check("board refresh no longer rejects the shared load at 40s", !swr.includes("board refresh timeout") && swr.includes("REFRESH_HARD_MS"));

  if (savedToken != null) process.env.BETSAPI_TOKEN = savedToken;
  stopWatchdogForTest();
  stopFootballWarmupForTest();
  resetLoopHealthForTest();

  if (failed) {
    console.error(`failed ${failed}`);
    process.exit(1);
  }
  console.log("ok v2.8.29 single-flight board refresh and list-loop watchdog start");
}

void main();
