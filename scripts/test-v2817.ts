import { readFileSync } from "node:fs";
import { monogram } from "../components/SportArt";
import { mapBetsFootball } from "../lib/bets-football";
import { stampLiveMarket } from "../lib/live-odds";
import { bookFromSummary } from "../lib/market";
import { normalizeMarketBook } from "../lib/quote-price";
import { fullKickoffIso } from "../lib/time";
import type { MarketBook } from "../lib/types";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

const now = Date.parse("2026-12-31T08:00:00.000Z");
const kickoff = "2026-12-31T07:00:00.000Z";

function book(partial: Partial<MarketBook>): MarketBook {
  return {
    source: "bet365",
    sourceLabel: "Bet365",
    provider: "Bet365",
    ahOpen: null,
    ahLive: null,
    ouOpen: null,
    ouLive: null,
    mlOpen: { homeEu: 1.533, drawEu: 3.7, awayEu: 5.25 },
    mlLive: { homeEu: 1.533, drawEu: 3.7, awayEu: 5.25 },
    cornerOpen: null,
    cornerLive: null,
    mlUpdatedAt: now - 30_000,
    ...partial,
  };
}

const summary = bookFromSummary({
  results: {
    bet365: {
      odds_update: { "1_1": 1798704085, "1_2": 1798704085, "1_3": 1798704012 },
      odds: {
        start: {
          "1_1": { home_od: "1.533", draw_od: "3.700", away_od: "5.250", add_time: "1798652679" },
          "1_2": { home_od: "1.950", handicap: "-1", away_od: "1.850", add_time: "1798652679" },
          "1_3": { over_od: "1.800", handicap: "2.25", under_od: "2.000", add_time: "1798652679" },
        },
        end: {
          "1_1": { home_od: "1.071", draw_od: "8.500", away_od: "23.000", ss: "1-0", time_str: "46", add_time: "1798704085" },
          "1_2": { home_od: "2.050", handicap: "-0.75", away_od: "1.750", ss: "1-0", time_str: "46", add_time: "1798704085" },
          "1_3": { over_od: "2.050", handicap: "2.25", under_od: "1.750", ss: "1-0", time_str: "46", add_time: "1798704012" },
        },
      },
    },
  },
}, "bet365", "football");

check("summary keeps the in-play moneyline", summary?.mlLive?.homeEu === 1.071 && summary.mlLive.awayEu === 23, JSON.stringify(summary?.mlLive));
check("summary stamps moneyline add_time", summary?.mlUpdatedAt === 1798704085_000, String(summary?.mlUpdatedAt));
check("summary stamps totals add_time", summary?.ouUpdatedAt === 1798704012_000, String(summary?.ouUpdatedAt));
check("summary does not copy opening odds into a missing live market", bookFromSummary({
  results: { bet365: { odds: { start: { "1_1": { home_od: "2.35", draw_od: "3.00", away_od: "2.80", add_time: "1798652171" } }, end: {} } } },
}, "bet365", "football")?.mlLive == null);

const fresh = stampLiveMarket(summary!, { state: "in", kickoff }, 1798704085_000 + 20_000);
check("fresh in-play moneyline stays current", fresh.mlFreshness === "current", String(fresh.mlFreshness));
const publicLive = stampLiveMarket(book({
  source: "espn",
  sourceLabel: "公开盘口参考",
  provider: "DraftKings",
  mlLive: { homeEu: 4.5, drawEu: 3.85, awayEu: 1.741 },
  mlOpen: { homeEu: 3.95, drawEu: 3.75, awayEu: 1.8 },
  mlUpdatedAt: null,
}), { state: "in", kickoff }, now);
check("public live odds without a source stamp stay current after a move", publicLive.mlFreshness === "current", String(publicLive.mlFreshness));
const unstampedBet365 = stampLiveMarket(book({
  mlLive: { homeEu: 2.75, drawEu: 2.4, awayEu: 2.875 },
  mlOpen: { homeEu: 2.55, drawEu: 3.75, awayEu: 2.2 },
  mlUpdatedAt: null,
}), { state: "in", kickoff }, now);
check("bet365 live odds without add_time are stale", unstampedBet365.mlFreshness === "stale", String(unstampedBet365.mlFreshness));

const equalOpen = stampLiveMarket(book({}), { state: "in", kickoff }, now);
check("live moneyline equal to opening after kickoff is stale", equalOpen.mlFreshness === "stale", String(equalOpen.mlFreshness));

const frozen = stampLiveMarket(book({
  mlLive: { homeEu: 2.75, drawEu: 2.4, awayEu: 2.875 },
  mlOpen: { homeEu: 2.55, drawEu: 3.75, awayEu: 2.2 },
  ouOpen: { line: 3, leftEu: 1.775, rightEu: 2.025 },
  ouLive: { line: 1.25, leftEu: 1.8, rightEu: 2 },
  mlUpdatedAt: now - 4 * 60_000,
  ouUpdatedAt: now - 4 * 60_000,
}), { state: "in", kickoff }, now);
check("unchanged moneyline older than 3 minutes is stale", frozen.mlFreshness === "stale", String(frozen.mlFreshness));
check("unchanged totals older than 3 minutes is stale", frozen.ouFreshness === "stale", String(frozen.ouFreshness));

const suspended = stampLiveMarket(book({
  mlLive: null,
  mlFreshness: "suspended",
  mlUpdatedAt: now - 10_000,
}), { state: "in", kickoff }, now);
check("suspended moneyline is marked 封", suspended.mlFreshness === "suspended", String(suspended.mlFreshness));

const liveNormalized = normalizeMarketBook(book({ mlLive: null }), false);
check("live normalize does not reuse opening moneyline", liveNormalized.mlLive == null);

check("espn short kickoff becomes full iso", fullKickoffIso("2026-12-31T00:00Z") === "2026-12-31T00:00:00.000Z", fullKickoffIso("2026-12-31T00:00Z"));
check("espn minute kickoff becomes full iso", fullKickoffIso("2026-12-31T13:10Z") === "2026-12-31T13:10:00.000Z", fullKickoffIso("2026-12-31T13:10Z"));

const scheduled = mapBetsFootball({
  id: "13669236",
  time: String(Date.parse("2026-12-30T21:50:54.000Z") / 1000),
  time_status: "3",
  home: { name: "Estrela do Norte" },
  away: { name: "Desportiva Ferroviaria" },
  league: { name: "Club Friendly" },
  ss: "0-0",
});
check("friendship uses the scheduled kickoff", scheduled?.kickoff === "2026-12-30T21:30:00.000Z" && scheduled.kickoffTime === "05:30", `${scheduled?.kickoff} ${scheduled?.kickoffTime}`);

const remembered = mapBetsFootball({
  id: "19990001",
  time: String(Date.parse("2026-12-31T12:00:00.000Z") / 1000),
  time_status: "0",
  home: { name: "Schedule Home" },
  away: { name: "Schedule Away" },
  league: { name: "Club Friendly" },
});
const delayed = mapBetsFootball({
  id: "19990001",
  time: String(Date.parse("2026-12-31T12:04:18.000Z") / 1000),
  time_status: "1",
  home: { name: "Schedule Home" },
  away: { name: "Schedule Away" },
  league: { name: "Club Friendly" },
  ss: "0-0",
  timer: { tm: 3, ts: 10, tt: "1" },
});
check("prematch schedule wins over a seconds-bearing actual start", remembered?.kickoff === "2026-12-31T12:00:00.000Z" && delayed?.kickoff === "2026-12-31T12:00:00.000Z", `${remembered?.kickoff} ${delayed?.kickoff}`);

for (const name of ["圣乔治体育会女足", "贾迪达", "塔帕托", "亚实基伦马卡比"]) {
  check(`crest ${name}`, monogram(name) === name[0], monogram(name));
}

const budget = readFileSync(new URL("../lib/bets-client.ts", import.meta.url), "utf8");
check("betsapi minute quota stays at 50", /const MINUTE_CAP = 50;/.test(budget));

if (failed) {
  console.error(`failed ${failed}`);
  process.exit(1);
}
console.log("ok v2.8.17 stale live odds, kickoff iso, scheduled start, crests");
