import "./offline-fetch";
import { betsBudgetAllows, classifyBetsRequest, resetBetsBudgetForTest, setBetsBudgetForTest } from "../lib/bets-client";
import { overlayMatchedFreeScores } from "../lib/bets-football";
import { commitBoardSnapshot, peekBoardBytes, peekBoardPayload } from "../lib/board-swr";
import { formatSingaporeDate, shiftSingaporeDate } from "../lib/time";
import type { Match, ScoreboardPayload } from "../lib/types";
import { localizeTeamName } from "../lib/zh-names";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

function side(name: string, score: number | null) {
  return { id: name, name, nameZh: name, shortName: name, abbr: name.slice(0, 3), logo: "", score, corners: null, yellow: 0, red: 0 };
}

function match(partial: Partial<Match> & Pick<Match, "id" | "home" | "away">): Match {
  return {
    sport: "football",
    leagueId: "1",
    leagueSlug: "league",
    leagueName: "League",
    leagueNameZh: "联赛",
    leagueColor: "#000",
    kickoff: "2026-12-29T10:00:00.000Z",
    kickoffTime: "18:00",
    singaporeDate: "2026-12-29",
    state: "in",
    statusText: "上半场",
    minute: "20'",
    clockSeconds: null,
    period: 1,
    htHome: null,
    htAway: null,
    venue: "",
    events: [],
    stats: null,
    corners: null,
    yellowCards: { home: 0, away: 0 },
    redCards: { home: 0, away: 0 },
    referenceLine: null,
    ...partial,
  };
}

check("classify live", classifyBetsRequest("/v3/events/inplay?sport_id=1") === "live");
check("classify list", classifyBetsRequest("/v3/events/upcoming?sport_id=1&day=20261229") === "list");
check("classify detail", classifyBetsRequest("/v1/event/view?event_id=1") === "detail");
check("classify history", classifyBetsRequest("/v1/event/history?event_id=1&qty=10") === "history");
check("classify odds", classifyBetsRequest("/v2/event/odds/summary?event_id=1") === "odds");
check("classify corner", classifyBetsRequest("/v2/event/odds?event_id=1&source=bet365&odds_market=4") === "corner");

resetBetsBudgetForTest();
setBetsBudgetForTest({ remaining: 1200, limit: 3600 });
check("healthy live", betsBudgetAllows("live"));
check("healthy corner", betsBudgetAllows("corner"));

const today = formatSingaporeDate();
const yesterday = shiftSingaporeDate(today, -1);
setBetsBudgetForTest({ remaining: 800, limit: 3600 });
check("low keeps live", betsBudgetAllows("live"));
check("low keeps today list", betsBudgetAllows("list", today));
check("low pauses corner", !betsBudgetAllows("corner"));
check("low pauses yesterday list", !betsBudgetAllows("list", yesterday));
check("low pauses yesterday odds", !betsBudgetAllows("odds", yesterday));
check("low keeps today odds", betsBudgetAllows("odds", today));
check("low keeps detail", betsBudgetAllows("detail"));

setBetsBudgetForTest({ remaining: 300, limit: 3600 });
check("critical live only", betsBudgetAllows("live") && !betsBudgetAllows("list", today) && !betsBudgetAllows("detail") && !betsBudgetAllows("history") && !betsBudgetAllows("odds", today) && !betsBudgetAllows("corner"));

setBetsBudgetForTest({ remaining: 0, limit: 3600, cooldownUntil: Date.now() + 60_000 });
check("exhausted blocks live", !betsBudgetAllows("live"));
resetBetsBudgetForTest();

const kept = match({
  id: "bf-1",
  betsEventId: "1",
  home: side("Alpha FC", 0),
  away: side("Beta FC", 0),
});
const unmatched = match({
  id: "bf-2",
  betsEventId: "2",
  home: side("Gamma FC", 1),
  away: side("Delta FC", 1),
  minute: "33'",
});
const liveScore = match({
  id: "ls-1",
  home: side("Alpha FC", 2),
  away: side("Beta FC", 1),
  minute: "67'",
  statusText: "下半场",
});
const extraLive = match({
  id: "ls-9",
  home: side("Only LiveScore", 3),
  away: side("Other LiveScore", 0),
});
const overlaid = overlayMatchedFreeScores([kept, unmatched], [liveScore, extraLive]);
check("overlay keeps bets count", overlaid.length === 2, String(overlaid.length));
check("overlay updates matched score", overlaid[0]?.home.score === 2 && overlaid[0]?.away.score === 1, `${overlaid[0]?.home.score}-${overlaid[0]?.away.score}`);
check("overlay updates matched minute", overlaid[0]?.minute === "67'", overlaid[0]?.minute || "");
check("overlay keeps unmatched bets", overlaid[1]?.id === "bf-2" && overlaid[1]?.home.score === 1, overlaid[1]?.id || "");
check("overlay does not add livescore only", !overlaid.some((item) => item.id === "ls-9"));

const names: Array<[string, string]> = [
  ["ASA", "阿拉皮拉卡"],
  ["America SE", "塞尔希培美洲"],
  ["América SE", "塞尔希培美洲"],
  ["CRAC", "卡塔拉诺"],
  ["CSA", "阿拉戈斯体育"],
  ["Campinense PB", "坎皮嫩塞"],
  ["Democrata SL", "七湖民主"],
  ["São Luiz-RS", "南大河圣路易斯"],
  ["UD Leiria", "莱里亚"],
  ["Broadbridge Heath", "布罗德布里奇希思"],
];
for (const [english, zh] of names) {
  const got = localizeTeamName(english);
  check(`name ${english}`, got === zh, got);
}

const key = "football|2026-12-29|all|auto|test-v274";
const payload: ScoreboardPayload = {
  ok: true,
  source: "betsapi",
  sourceLabel: "足球实时源 + 全球公开赛程",
  date: "2026-12-29",
  timezone: "Asia/Singapore",
  fetchedAt: "2026-12-29T10:00:00.000Z",
  generatedAt: "2026-12-29T10:00:05.000Z",
  cached: false,
  liveCount: 1,
  matches: [kept],
  sport: "football",
};
commitBoardSnapshot(key, payload);
const bytes = peekBoardBytes(key);
const parsed = bytes ? JSON.parse(bytes.json) as ScoreboardPayload : null;
check("snapshot generatedAt", parsed?.generatedAt === "2026-12-29T10:00:05.000Z", parsed?.generatedAt || "");
commitBoardSnapshot(key, {
  ...payload,
  source: "livescore",
  sourceLabel: "免费公开源 · 全球足球",
  fetchedAt: "2026-12-29T10:01:00.000Z",
  generatedAt: "2026-12-29T10:01:00.000Z",
  matches: [liveScore],
});
check("snapshot keeps betsapi", peekBoardPayload(key)?.source === "betsapi", peekBoardPayload(key)?.source || "");

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("ok v2.7.4 budget, snapshot, and names");
process.exit(0);
