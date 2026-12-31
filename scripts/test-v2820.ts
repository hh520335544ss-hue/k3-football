import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { commitBoardSnapshot, peekBoardBytes, peekBoardPayload } from "../lib/board-swr";
import { readStoredBook, readStoredHistory, rememberStoredBook, rememberStoredHistory, resetMarketStoreForTest } from "../lib/market-store";
import { readMatchStats, rememberMatchStats, resetStatsStoreForTest, restoreMatchStats } from "../lib/stats-store";
import type { MarketBook, Match, MatchStats, OddsHistoryPoint, ScoreboardPayload } from "../lib/types";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

const dir = mkdtempSync(join(tmpdir(), "k3-v2820-"));
try {
  const sqlitePath = join(dir, "markets.sqlite");
  process.env.K3_MARKET_SQLITE = sqlitePath;
  process.env.K3_STATS_SQLITE = sqlitePath;
  resetMarketStoreForTest();
  resetStatsStoreForTest();

  const stats: MatchStats = {
    possession: [51, 49],
    shots: [10, 8],
    shotsOnTarget: [5, 3],
    corners: [6, 4],
    fouls: [9, 11],
  };

  const sampleMatch: Match = {
    sport: "football",
    id: "ls-999001",
    betsEventId: "888001",
    leagueId: "eng",
    leagueSlug: "eng.1",
    leagueName: "英超",
    leagueNameZh: "英超",
    leagueColor: "#3d195b",
    kickoff: "2026-12-31T12:00:00.000Z",
    kickoffTime: "20:00",
    singaporeDate: "2026-12-31",
    state: "post",
    statusText: "完场",
    minute: "",
    clockSeconds: null,
    clockSyncedAt: Date.now(),
    timerRunning: false,
    period: 2,
    home: { id: "h", name: "Arsenal", nameZh: "阿森纳", shortName: "阿森纳", abbr: "ARS", logo: "", score: 2, corners: 6, yellow: 1, red: 0 },
    away: { id: "a", name: "Chelsea", nameZh: "切尔西", shortName: "切尔西", abbr: "CHE", logo: "", score: 1, corners: 4, yellow: 2, red: 0 },
    htHome: 1,
    htAway: 0,
    venue: "",
    events: [],
    stats,
    corners: { home: 6, away: 4 },
    referenceLine: null,
  };

  // 1. Stats store persistence across simulated restart
  rememberMatchStats(sampleMatch);
  resetStatsStoreForTest();
  const reloadedStats = readMatchStats({ id: "ls-999001", betsEventId: "888001" });
  check("stats survive sqlite restart", reloadedStats?.shots[0] === 10 && reloadedStats?.corners[1] === 4, JSON.stringify(reloadedStats));

  // 2. Market store persistence across simulated restart
  const book: MarketBook = {
    provider: "Bet365",
    source: "bet365",
    sourceLabel: "Bet365",
    ahOpen: { line: -0.5, leftEu: 1.9, rightEu: 1.95 },
    ahLive: { line: -0.5, leftEu: 1.9, rightEu: 1.95 },
    ouOpen: { line: 2.5, leftEu: 1.85, rightEu: 2.0 },
    ouLive: { line: 2.5, leftEu: 1.85, rightEu: 2.0 },
    mlOpen: { homeEu: 1.8, drawEu: 3.6, awayEu: 4.2 },
    mlLive: { homeEu: 1.8, drawEu: 3.6, awayEu: 4.2 },
    cornerOpen: null,
    cornerLive: null,
  };
  const point: OddsHistoryPoint = {
    at: Date.now(),
    minute: "即时",
    scoreHome: 1,
    scoreAway: 0,
    ahLine: -0.5,
    ahHome: 1.9,
    ahAway: 1.95,
    ouLine: 2.5,
    ouOver: 1.85,
    ouUnder: 2.0,
    mlHome: 1.8,
    mlDraw: 3.6,
    mlAway: 4.2,
  };
  rememberStoredBook("888001", book);
  rememberStoredHistory("hist-888001", [point]);
  resetMarketStoreForTest();
  check("market book survives sqlite restart", readStoredBook("888001")?.ahLive?.line === -0.5);
  check("odds history survives sqlite restart", readStoredHistory("hist-888001")?.length === 1);

  // 3. Hot-path speed: 500 restoreMatchStats calls should be < 200ms (no per-call fsync)
  const restoreStart = Date.now();
  for (let i = 0; i < 500; i += 1) {
    restoreMatchStats(sampleMatch);
  }
  const restoreMs = Date.now() - restoreStart;
  check("500 restoreMatchStats fast (<200ms)", restoreMs < 200, `${restoreMs}ms`);

  // 4. peekBoardBytes serves pre-encoded bytes without re-scoping or re-encoding
  const key = "football|2026-12-31|all|auto|v2820-test";
  const payload: ScoreboardPayload = {
    ok: true,
    source: "betsapi",
    sourceLabel: "BetsAPI",
    date: "2026-12-31",
    timezone: "Asia/Singapore",
    fetchedAt: new Date().toISOString(),
    generatedAt: new Date().toISOString(),
    cached: false,
    liveCount: 0,
    matches: Array.from({ length: 120 }, (_, i) => ({
      ...sampleMatch,
      id: `ls-999${String(i).padStart(3, "0")}`,
      betsEventId: `888${String(i).padStart(3, "0")}`,
    })),
    sport: "football",
  };
  commitBoardSnapshot(key, payload);
  const first = peekBoardBytes(key);
  const peekStart = Date.now();
  let sameRef = true;
  for (let i = 0; i < 100; i += 1) {
    const next = peekBoardBytes(key);
    if (!next || !first || next.json !== first.json) sameRef = false;
  }
  const peekMs = Date.now() - peekStart;
  check("peekBoardBytes reuses cached json buffer", sameRef);
  check("100 peekBoardBytes calls fast (<100ms)", peekMs < 100, `${peekMs}ms`);
  const payload1 = peekBoardPayload(key);
  const payload2 = peekBoardPayload(key);
  check("peekBoardPayload returns cached object without re-scoping", Boolean(payload1 && payload1 === payload2));
} finally {
  resetMarketStoreForTest();
  resetStatsStoreForTest();
  rmSync(dir, { recursive: true, force: true });
}

if (failed) {
  console.error(`failed ${failed}`);
  process.exit(1);
}
console.log("ok v2.8.20 sqlite WAL+batched writes and zero-recompute peekBoardBytes");
