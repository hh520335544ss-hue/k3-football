import { alignLiveTicks } from "../lib/live-fast";
import { isHotMatch } from "../lib/heat";
import { canonicalLeagueLabel } from "../lib/league-labels";
import { mergeBoards } from "../lib/livescore";
import { collapseBetsFixtures } from "../lib/bets-football";
import { fixtureSidesMatch } from "../lib/fixture-match";
import { mergeMatchEvents } from "../lib/finish";
import { lastGoalText } from "../lib/goal-fallback";
import { loadLiveScoreDetail } from "../lib/livescore";
import { sanitizeMatchStats } from "../lib/match-stats";
import { playerDisplayName } from "../lib/player-zh";
import { preserveMatchProgress } from "../lib/live-progress";
import { applyLiveTicks } from "../lib/live-ticks";
import type { LiveTick, Match, MatchEvent } from "../lib/types";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

function side(id: string, name: string, nameZh: string, score: number | null = null): Match["home"] {
  return { id, name, nameZh, shortName: name, abbr: name.slice(0, 3), logo: "", score, corners: null, yellow: 0, red: 0 };
}

function match(partial: Partial<Match> & Pick<Match, "id">): Match {
  return {
    sport: "football",
    leagueId: "por",
    leagueSlug: "ls:葡萄牙:葡萄牙杯",
    leagueName: "Portugal Cup",
    leagueNameZh: "葡萄牙杯",
    leagueColor: "#c8102e",
    kickoff: "2026-12-31T11:00:00.000Z",
    kickoffTime: "19:00",
    singaporeDate: "2026-12-31",
    state: "in",
    statusText: "72'",
    minute: "72'",
    clockSeconds: 10,
    clockSyncedAt: Date.parse("2026-12-31T12:34:00.000Z"),
    timerRunning: true,
    period: 2,
    home: side("4071", "Felgueiras", "费尔盖拉什", 1),
    away: side("100980", "Estrela", "埃斯特拉", 0),
    htHome: 0,
    htAway: 0,
    venue: "",
    events: [],
    stats: null,
    corners: null,
    referenceLine: null,
    ...partial,
  };
}

const cup = match({ id: "ls-1920904" });
check("Portugal Cup is a hot match", isHotMatch(cup));
check("ESPN Portugal Cup label is hot", isHotMatch(match({
  id: "401931826",
  leagueSlug: "por.taca.portugal",
  leagueName: "Taca de Portugal",
  leagueNameZh: "Taca de Portugal",
})));
check("Portugal Cup Chinese label", canonicalLeagueLabel("Taca de Portugal") === "葡萄牙杯");
const earlyTick = alignLiveTicks([{
  id: "ls-1917261",
  homeName: "Pyramids",
  awayName: "NBE",
  homeScore: 0,
  awayScore: 0,
  minute: "1'",
  statusText: "1'",
  state: "in",
  homeYellow: 0,
  awayYellow: 0,
  homeRed: 0,
  awayRed: 0,
  homeCorners: null,
  awayCorners: null,
  period: 1,
  kickoff: "2026-12-31T13:00:00.000Z",
}], [match({
  id: "ls-1917261",
  state: "pre",
  minute: "",
  statusText: "未开",
  period: 0,
  kickoff: "2026-12-31T13:00:00.000Z",
  home: side("pyr", "Pyramids", "金字塔", null),
  away: side("nbe", "NBE", "埃及国家银行", null),
})], Date.parse("2026-12-31T12:59:00.000Z"));
check("tick stays unopened before kickoff", earlyTick[0]?.state === "pre" && earlyTick[0]?.minute === "", `${earlyTick[0]?.state} ${earlyTick[0]?.minute}`);
check("Welsh league stays outside the hot tier", !isHotMatch(match({
  id: "ls-1813223",
  leagueSlug: "wal.1",
  leagueName: "Cymru Premier",
  leagueNameZh: "威超",
})));

const board = match({
  id: "bf-13673973",
  leagueNameZh: "赞比亚联女足",
  minute: "72'",
  statusText: "72'",
  period: 2,
  home: side("yasa", "YASA", "亚萨女足", 2),
  away: side("choma", "Choma", "乔马勇士学院女足", 2),
});
const staleHt: LiveTick = {
  id: "bf-13673973",
  homeName: "YASA",
  awayName: "Choma",
  homeScore: 2,
  awayScore: 2,
  minute: "HT",
  statusText: "中场",
  state: "in",
  homeYellow: 0,
  awayYellow: 0,
  homeRed: 0,
  awayRed: 0,
  homeCorners: null,
  awayCorners: null,
  clockSeconds: 0,
  clockSyncedAt: Date.parse("2026-12-31T12:34:00.000Z"),
  timerRunning: false,
  period: 1,
  kickoff: board.kickoff,
};
const aligned = alignLiveTicks([staleHt], [board], Date.parse("2026-12-31T12:34:00.000Z"))[0];
check("stale halftime tick follows the board minute", aligned.minute === "72'" && aligned.period === 2, `${aligned.minute} p${aligned.period}`);

const mergedId = alignLiveTicks([{
  ...staleHt,
  id: "bf-12150545",
  minute: "3'",
  statusText: "3'",
  period: 1,
  homeName: "Cardiff Met",
  awayName: "Barry Town",
  homeScore: 0,
  awayScore: 0,
}], [match({
  id: "ls-1813228",
  betsEventId: "12150545",
  minute: "5'",
  statusText: "5'",
  period: 1,
  home: side("cardiff", "Cardiff Met", "卡迪夫都会大学", 0),
  away: side("barry", "Barry Town", "巴利镇联", 0),
})], Date.parse("2026-12-31T12:35:00.000Z"))[0];
check("tick uses the merged livescore id", mergedId.id === "ls-1813228", mergedId.id);
check("lagging tick minute follows the board clock", mergedId.minute === "5'", mergedId.minute);

const finished = alignLiveTicks([{
  ...staleHt,
  id: "bf-12247114",
  state: "post",
  minute: "",
  statusText: "完场",
  period: 1,
  homeName: "Central Coast Mariners",
  awayName: "Melbourne City",
  homeScore: 2,
  awayScore: 5,
}], [match({
  id: "ls-1843526",
  betsEventId: "12247114",
  state: "post",
  minute: "",
  statusText: "完场",
  period: 2,
  home: side("ccm", "Central Coast Mariners", "中央海岸水手", 2),
  away: side("mc", "Melbourne City", "墨尔本城", 5),
})])[0];
check("finished tick keeps the merged id and second-half period", finished.id === "ls-1843526" && finished.period === 2, `${finished.id} p${finished.period}`);

const held = preserveMatchProgress(board, { ...board, minute: "HT", statusText: "中场", period: 1, timerRunning: false });
check("board does not rewind a second-half clock to a stale halftime", held.minute === "72'", held.minute);

const client = applyLiveTicks([board], [staleHt])[0];
check("client keeps the second-half minute when a stale tick says halftime", client.minute === "72'", client.minute);

const cleaned = sanitizeMatchStats({
  possession: [51, 49],
  shots: [0, 0],
  shotsOnTarget: [3, 4],
  corners: [7, 0],
  fouls: [0, 0],
  halves: {
    first: { possession: [0, 0], shots: [0, 0], shotsOnTarget: [0, 3], corners: [4, 0], fouls: [0, 0] },
    second: { possession: [0, 0], shots: [0, 0], shotsOnTarget: [3, 1], corners: [3, 0], fouls: [0, 0] },
  },
});
check("impossible zero shots are hidden", cleaned?.shots[0] == null && cleaned?.shots[1] == null, JSON.stringify(cleaned?.shots));
check("placeholder fouls are hidden", cleaned?.fouls[0] == null && cleaned?.fouls[1] == null);
check("half possession 0-0 is hidden", cleaned?.halves?.first?.possession[0] == null);
check("real corners stay", cleaned?.corners[0] === 7 && cleaned?.corners[1] === 0);

const unnamed: MatchEvent = { minute: "78'", type: "goal", teamId: "4071", player: "主队进球", unnamed: true, text: "进球", scoring: true };
const named: MatchEvent = { minute: "78'", type: "goal", teamId: "4071", player: "Lucas Duarte", playerId: "108738", text: "进球", scoring: true };
const mergedEvents = mergeMatchEvents([unnamed], [named], "4071", "100980");
check("named incident replaces an unnamed goal at the same minute", mergedEvents.some((event) => event.player === "Lucas Duarte" && !event.unnamed), JSON.stringify(mergedEvents));

check("Ventura uses the Dongqiudi Chinese name", playerDisplayName("Tiago Ventura") === "文图拉");
check("Duarte uses the Dongqiudi Chinese name", playerDisplayName("Lucas Duarte") === "卢卡斯·杜阿尔特");
check("list goal hint uses the Chinese scorer", lastGoalText(match({
  id: "ls-1920904",
  events: [{ minute: "78'", type: "goal", teamId: "4071", player: "Lucas Duarte", text: "进球", scoring: true }],
})).startsWith("卢卡斯·杜阿尔特"));

async function checkLiveScore() {
  const liveCup = match({
    id: "ls-1920904",
    leagueSlug: "ls:葡萄牙:Taca de Portugal",
    leagueName: "葡萄牙 - Taca de Portugal",
    leagueNameZh: "Taca de Portugal",
    market: null,
    hasLiveOdds: false,
  });
  const espnCup = match({
    id: "401931826",
    leagueSlug: "por.taca.portugal",
    leagueName: "Taca de Portugal",
    leagueNameZh: "Taca de Portugal",
    hasLiveOdds: true,
    home: side("401", "Felgueiras 1932", "Felgueiras 1932", 2),
    away: side("402", "Estrela", "Estrela", 0),
  });
  liveCup.home = side("21625", "Felgueiras 1932", "费尔盖拉什", 2);
  liveCup.away = side("100980", "CF Estrela da Amadora", "埃斯特拉", 0);
  const merged = await mergeBoards([liveCup], [espnCup]);
  check("merged Portugal Cup keeps the LiveScore id", merged.length === 1 && merged[0]?.id === "ls-1920904", merged.map((row) => row.id).join(","));
  const saudiLive = match({
    id: "ls-1845722",
    leagueSlug: "ls:沙特阿拉伯:Saudi Pro League",
    leagueName: "Saudi Pro League",
    leagueNameZh: "沙特联",
    kickoff: "2026-12-31T13:10:00.000Z",
    home: side("2754", "Al Ettifaq", "伊蒂法克", 0),
    away: side("3420", "Al Feiha", "费哈", 0),
  });
  const saudiEspn = match({
    id: "401900844",
    leagueSlug: "ksa.1",
    leagueName: "Saudi Pro League",
    leagueNameZh: "沙特联",
    kickoff: "2026-12-31T13:10:00.000Z",
    home: side("8363", "Al Ettifaq", "伊蒂法克", 0),
    away: side("21827", "Al Fayha", "法哈", 0),
  });
  const saudiBets = match({
    id: "bf-13433772",
    betsEventId: "13433772",
    leagueSlug: "34172",
    leagueName: "Saudi Pro League",
    leagueNameZh: "沙特阿拉伯职业联",
    kickoff: "2026-12-31T13:10:00.000Z",
    home: side("bfh", "Al Ittifaq Dammam", "伊蒂法格", 0),
    away: side("bfa", "Al Fayha", "法哈", 0),
  });
  check("Saudi spellings Feiha and Fayha are the same club", Boolean(fixtureSidesMatch(
    [saudiLive.home.name, saudiLive.home.nameZh],
    [saudiLive.away.name, saudiLive.away.nameZh],
    [saudiEspn.home.name, saudiEspn.home.nameZh],
    [saudiEspn.away.name, saudiEspn.away.nameZh],
  )));
  const saudiMerged = await mergeBoards([saudiLive], [saudiEspn]);
  check("LiveScore and ESPN Saudi rows collapse", saudiMerged.length === 1 && saudiMerged[0]?.id === "ls-1845722", saudiMerged.map((row) => row.id).join(","));
  const saudiCollapsed = collapseBetsFixtures([saudiMerged[0]!, saudiBets]);
  check("BetsAPI Saudi spelling collapses onto the LiveScore id", saudiCollapsed.length === 1 && saudiCollapsed[0]?.id === "ls-1845722", saudiCollapsed.map((row) => `${row.id}:${row.home.name}/${row.away.name}`).join(","));
  const detail = await loadLiveScoreDetail("ls-1920904");
  const goals = (detail.events || []).filter((event) => event.scoring);
  check("LiveScore detail names both Portugal Cup scorers", goals.some((event) => event.player === "Tiago Ventura") && goals.some((event) => event.player === "Lucas Duarte"), JSON.stringify(goals.map((event) => `${event.minute} ${event.player}`)));
  check("LiveScore shots are not left at zero when shots on target exist", (detail.stats?.shots[0] || 0) >= (detail.stats?.shotsOnTarget[0] || 0) && (detail.stats?.shots[1] || 0) > 0, JSON.stringify(detail.stats?.shots));
  const statsPayload = await fetch("https://prod-public-api.livescore.com/v1/api/app/statistics/soccer/1920904?countryCode=SG&locale=en").then((res) => res.json()) as { Stat?: Array<{ Tnb?: number; Cos?: number }> };
  const homeCorners = statsPayload.Stat?.find((row) => row.Tnb === 1)?.Cos;
  const awayCorners = statsPayload.Stat?.find((row) => row.Tnb === 2)?.Cos;
  check("detail corners match LiveScore", detail.stats?.corners[0] === homeCorners && detail.stats?.corners[1] === awayCorners, `${JSON.stringify(detail.stats?.corners)} vs ${homeCorners}-${awayCorners}`);
  check("missing half possession is not shown as zero", detail.stats?.halves?.first?.possession[0] == null && detail.stats?.halves?.first?.possession[1] == null, JSON.stringify(detail.stats?.halves?.first?.possession));
  check("placeholder fouls from LiveScore are hidden", detail.stats?.fouls[0] == null && detail.stats?.fouls[1] == null, JSON.stringify(detail.stats?.fouls));
}

checkLiveScore().then(() => {
  if (failed) {
    console.error(`failed ${failed}`);
    process.exit(1);
  }
  console.log("ok v2.8.18 live clock alignment, missing stats, and named goals");
}).catch((error) => {
  console.error(error);
  process.exit(1);
});
