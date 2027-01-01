import { collapseBetsFixtures } from "../lib/bets-football";
import { buildLiveCommentary } from "../lib/commentary";
import { aliasTeamsMatch } from "../lib/fixture-alias";
import { capDetailGoals, ensureGoalEvents, recordLiveGoals, resetLiveGoalsForTest } from "../lib/goal-fallback";
import { preferFresher } from "../lib/live-fast";
import { preserveMatchProgress } from "../lib/live-progress";
import { applyLiveTicks } from "../lib/live-ticks";
import type { LiveTick, Match, MatchEvent } from "../lib/types";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

function side(id: string, name: string, nameZh: string, score: number | null): Match["home"] {
  return { id, name, nameZh, shortName: nameZh, abbr: name.slice(0, 3), logo: "", score, corners: null, yellow: 0, red: 0 };
}

function match(partial: Partial<Match> & Pick<Match, "id">): Match {
  return {
    sport: "football",
    leagueId: "ksa",
    leagueSlug: "ksa.1",
    leagueName: "Saudi Pro League",
    leagueNameZh: "沙特联",
    leagueColor: "#0369a1",
    kickoff: "2026-12-31T17:00:00.000Z",
    kickoffTime: "01:00",
    singaporeDate: "2026-12-31",
    state: "post",
    statusText: "完场",
    minute: "",
    clockSeconds: null,
    clockSyncedAt: Date.now(),
    timerRunning: false,
    period: 2,
    home: side("347", "Al-Ittihad Jeddah", "伊蒂哈德", 2),
    away: side("7", "Al Taawoun", "塔阿维恩", 2),
    htHome: 1,
    htAway: 0,
    venue: "",
    events: [],
    stats: null,
    corners: null,
    referenceLine: null,
    ...partial,
  };
}

const goal = (minute: string, teamId: string, player: string): MatchEvent => ({
  minute, type: "goal", teamId, player, text: "进球", scoring: true,
});

// 1. P1-1: Authoritative LiveScore 2-2 overrides previous 3-2 (cancelled 90+5' goal)
const prev32 = match({
  id: "ls-1845726",
  state: "in",
  minute: "90+5'",
  statusText: "90+5'",
  home: side("347", "Al-Ittihad Jeddah", "伊蒂哈德", 3),
  away: side("7", "Al Taawoun", "塔阿维恩", 2),
  events: [
    goal("29'", "347", "Y. En-Nesyri"),
    goal("57'", "7", "A. Hamdallah"),
    goal("88'", "347", "Ahmed Sharahili"),
    goal("90+3'", "7", "Mohammed Al Aqel"),
    goal("90+5'", "347", "G. Ilenikhena"),
  ],
});
const next22Live = match({
  id: "ls-1845726",
  state: "in",
  minute: "90+6'",
  statusText: "90+6'",
  home: side("347", "Al-Ittihad Jeddah", "伊蒂哈德", 2),
  away: side("7", "Al Taawoun", "塔阿维恩", 2),
  events: prev32.events.slice(0, 4),
});
const correctedLive = preserveMatchProgress(prev32, next22Live);
check("LiveScore VAR correction lowers live score 3-2 -> 2-2", correctedLive.home.score === 2 && correctedLive.away.score === 2);
check("Cancelled goal removed from events", correctedLive.events.length === 4);

const next22Post = match({
  id: "ls-1845726",
  state: "post",
  home: side("347", "Al-Ittihad Jeddah", "伊蒂哈德", 2),
  away: side("7", "Al Taawoun", "塔阿维恩", 2),
  events: prev32.events, // even if stale event lingered, capDetailGoals trims to 2-2
});
const cappedPost = capDetailGoals(next22Post, { home: prev32.home, away: prev32.away });
check("Finished authoritative detail keeps 2-2 over stale list 3-2", cappedPost.home.score === 2 && cappedPost.away.score === 2);
check("Detail goals trimmed to match 2-2 score", cappedPost.events.filter((e) => e.scoring).length === 4);

// Non-authoritative BetsAPI lagging 0-2 still cannot regress LiveScore 0-3
const ls03 = match({
  id: "bf-12150544",
  state: "in",
  minute: "74'",
  statusText: "74'",
  home: side("h", "Airbus", "空客", 0),
  away: side("a", "Connahs Quay", "康纳斯码头", 3),
});
const bf02 = match({
  id: "bf-12150544",
  state: "in",
  minute: "76'",
  statusText: "76'",
  home: side("h", "Airbus", "空客", 0),
  away: side("a", "Connahs Quay", "康纳斯码头", 2),
});
check("Non-authoritative bf- still cannot regress live score 0-3 -> 0-2", preserveMatchProgress(ls03, bf02).away.score === 3);

// LiveScore tick corrects live score downward; BetsAPI tick cannot
const tickLs22: LiveTick = {
  id: "ls-1845726", homeName: "Al-Ittihad Jeddah", awayName: "Al Taawoun",
  homeScore: 2, awayScore: 2, minute: "90+6'", statusText: "90+6'", state: "in",
  homeYellow: 0, awayYellow: 0, homeRed: 0, awayRed: 0, homeCorners: null, awayCorners: null, period: 2, clockSyncedAt: Date.now(),
};
const tickBf32: LiveTick = { ...tickLs22, id: "bf-13433612", homeScore: 3, awayScore: 2 };
const mergedTick = preferFresher(tickLs22, tickBf32);
check("preferFresher trusts LiveScore 2-2 over BetsAPI 3-2", mergedTick.homeScore === 2 && mergedTick.awayScore === 2);
const applied = applyLiveTicks([prev32], [tickLs22]);
check("applyLiveTicks allows LiveScore downward correction 3-2 -> 2-2", applied[0].home.score === 2 && applied[0].away.score === 2);

// 2. P1-1: Al-Taawoun duplicate collapses into one row with authoritative 2-2
check("Al-Taawoun aliases match", aliasTeamsMatch("Al Taawoun", "Al Taawon Buraidah") && aliasTeamsMatch("塔亚文", "塔阿沃恩布拉德哈"));
const collapsed = collapseBetsFixtures([
  match({ id: "ls-1845726", home: side("347", "Al-Ittihad Jeddah", "伊特蒂哈德杰德达赫", 2), away: side("7", "Al Taawoun", "塔亚文", 2) }),
  match({ id: "bf-13433612", betsEventId: "13433612", home: side("8429", "Al Ittihad Jeddah", "伊特蒂哈德杰德达赫", 3), away: side("46267", "Al Taawon Buraidah", "塔阿沃恩布拉德哈", 2) }),
]);
check("Al-Ittihad v Al-Taawoun collapses to 1 row with LiveScore 2-2", collapsed.length === 1 && collapsed[0].home.score === 2 && collapsed[0].away.score === 2, JSON.stringify(collapsed.map((m) => ({ id: m.id, s: [m.home.score, m.away.score] }))));

// 3. P1-2: Portmore United 1-0 finished beats stale 1-1
const portmoreMerged = collapseBetsFixtures([
  match({ id: "ls-1938011", home: side("4265", "Portmore United", "波特莫尔联", 1), away: side("4266", "Arnett Gardens", "阿内特花园", 0) }),
  match({ id: "bf-13616807", betsEventId: "13616807", home: side("h", "Portmore United", "波特莫尔联", 1), away: side("a", "Arnett Gardens", "阿内特花园", 1) }),
]);
check("Portmore United keeps LiveScore 1-0 over BetsAPI 1-1", portmoreMerged.length === 1 && portmoreMerged[0].home.score === 1 && portmoreMerged[0].away.score === 0);

// 4. P2-1: Sendai W 2-0 does not invent duplicate fake 约45' minutes
resetLiveGoalsForTest();
const sendaiNoTs = ensureGoalEvents(match({
  id: "bf-13628810",
  state: "in",
  minute: "45'",
  statusText: "45'",
  htHome: 2,
  htAway: 0,
  home: side("1371707", "Vegalta Sendai (W)", "仙台维加泰女足", 2),
  away: side("1371708", "Albirex Niigata (W)", "新泻天鹅女足", 0),
  events: [],
}));
check("Multiple backfilled goals have no fake 约45' minute", sendaiNoTs.events.length === 2 && sendaiNoTs.events.every((e) => e.minute === "" && e.text === "进球"), JSON.stringify(sendaiNoTs.events));
const comm = buildLiveCommentary(sendaiNoTs);
check("Commentary shows running scores 1:0 and 2:0 without fake 约45'", comm.some((l) => l.includes("1:0")) && comm.some((l) => l.includes("2:0")) && comm.every((l) => !l.includes("约45")), JSON.stringify(comm));

// Captured score-change timestamps (约12', 约31') are preserved and NOT overwritten to 约45'
resetLiveGoalsForTest();
const sendaiWithTs = recordLiveGoals(match({
  id: "bf-13628810-ts",
  state: "in",
  minute: "45'",
  statusText: "45'",
  htHome: 2,
  htAway: 0,
  home: side("1371707", "Vegalta Sendai (W)", "仙台维加泰女足", 2),
  away: side("1371708", "Albirex Niigata (W)", "新泻天鹅女足", 0),
  events: [
    { minute: "约12'", type: "goal", teamId: "1371707", player: "主队进球", text: "进球", scoring: true, unnamed: true },
    { minute: "约31'", type: "goal", teamId: "1371707", player: "主队进球", text: "进球", scoring: true, unnamed: true },
  ],
}));
check("Captured 约12' and 约31' stay intact (not overwritten to 约45')", sendaiWithTs.events.map((e) => e.minute).join(",") === "约12',约31'", sendaiWithTs.events.map((e) => e.minute).join(","));

if (failed) {
  console.error(`failed ${failed}`);
  process.exit(1);
}
console.log("ok v2.8.23 authoritative VAR/final scores, Al-Taawoun merge, and no fake duplicate goal minutes");
