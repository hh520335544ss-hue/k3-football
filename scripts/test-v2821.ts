import { collapseBetsFixtures } from "../lib/bets-football";
import { betsDisplayClock, clampFootballMinute, settleFootballClock } from "../lib/football-clock";
import { preferFresher } from "../lib/live-fast";
import { preserveMatchProgress } from "../lib/live-progress";
import { applyLiveTicks } from "../lib/live-ticks";
import { localizeTeamName } from "../lib/zh-names";
import type { LiveTick, Match } from "../lib/types";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

function side(name: string, score: number | null): Match["home"] {
  return { id: name, name, nameZh: name, shortName: name, abbr: name.slice(0, 3), logo: "", score, corners: null, yellow: 0, red: 0 };
}

function match(partial: Partial<Match> & Pick<Match, "id">): Match {
  return {
    sport: "football",
    leagueId: "test",
    leagueSlug: "test.1",
    leagueName: "测试",
    leagueNameZh: "测试",
    leagueColor: "#333",
    kickoff: "2026-12-31T13:00:00.000Z",
    kickoffTime: "21:00",
    singaporeDate: "2026-12-31",
    state: "in",
    statusText: "45'",
    minute: "45'",
    clockSeconds: 10,
    clockSyncedAt: Date.parse("2026-12-31T13:55:00.000Z"),
    timerRunning: true,
    period: 1,
    home: side("主队", 0),
    away: side("客队", 0),
    htHome: null,
    htAway: null,
    venue: "",
    events: [],
    stats: null,
    corners: null,
    referenceLine: null,
    ...partial,
  };
}

// 1. Half-time clock stops and beats 45+10' / 45+15'
const betsStuckHt = betsDisplayClock({ tm: 59, ts: 20, ta: 3, md: 0, tt: 1 });
check("betsDisplayClock converts runaway 45+15' first-half timer to HT", betsStuckHt.minute === "HT" && betsStuckHt.statusText === "中场" && !betsStuckHt.timerRunning, JSON.stringify(betsStuckHt));

const clamp1 = clampFootballMinute(45, 15, 1);
check("first-half stoppage capped at 45+10", clamp1.base === 45 && clamp1.extra === 10, JSON.stringify(clamp1));
const clamp2 = clampFootballMinute(90, 22, 2);
check("second-half stoppage capped at 90+15", clamp2.base === 90 && clamp2.extra === 15, JSON.stringify(clamp2));

const lsHtTick: LiveTick = {
  id: "ls-1845722",
  homeName: "Al Ettifaq",
  awayName: "Al Fayha",
  homeScore: 1,
  awayScore: 0,
  minute: "HT",
  statusText: "中场",
  state: "in",
  homeYellow: 0,
  awayYellow: 0,
  homeRed: 0,
  awayRed: 0,
  homeCorners: null,
  awayCorners: null,
  timerRunning: false,
  period: 1,
  kickoff: new Date(Date.now() - 55 * 60_000).toISOString(),
};
const bfStoppageTick: LiveTick = {
  ...lsHtTick,
  id: "bf-13433772",
  minute: "45+15'",
  statusText: "45+15'",
  timerRunning: true,
  clockSeconds: 30,
};
const mergedHt = preferFresher(lsHtTick, bfStoppageTick);
check("preferFresher chooses HT over 45+15'", mergedHt.minute === "HT" && mergedHt.statusText === "中场" && mergedHt.timerRunning === false, JSON.stringify(mergedHt));

const progHt = preserveMatchProgress(
  match({ id: "bf-12338289", minute: "45+10'", statusText: "45+10'", period: 1, timerRunning: true }),
  match({ id: "bf-12338289", minute: "HT", statusText: "中场", period: 1, timerRunning: false }),
);
check("preserveMatchProgress accepts HT over 45+10'", progHt.minute === "HT" && progHt.statusText === "中场" && progHt.timerRunning === false);

const appliedHt = applyLiveTicks(
  [match({ id: "ls-1845722", betsEventId: "13433772", minute: "45+10'", statusText: "45+10'", timerRunning: true })],
  [{ ...lsHtTick, clockSyncedAt: Date.now() }],
);
check("applyLiveTicks stops clock at HT/中场", appliedHt[0].minute === "HT" && appliedHt[0].statusText === "中场" && appliedHt[0].timerRunning === false);

// 2. Second-half clock prefers LiveScore 50' over inflated 55'
const ls50: LiveTick = {
  ...lsHtTick,
  id: "ls-1917261",
  homeName: "Pyramids",
  awayName: "National Bank",
  minute: "50'",
  statusText: "50'",
  period: 2,
  timerRunning: true,
  kickoff: "2026-12-31T13:00:00.000Z",
};
const bf55: LiveTick = { ...ls50, id: "bf-13589661", minute: "55'", statusText: "55'" };
const merged2h = preferFresher(ls50, bf55);
check("preferFresher keeps LiveScore 50' over inflated 55'", merged2h.minute === "50'", merged2h.minute);

// 3. Score lag: 0-3 never regresses to 0-2
const ls03: LiveTick = { ...lsHtTick, id: "ls-1813223", homeName: "Airbus", awayName: "Connahs Quay", homeScore: 0, awayScore: 3, minute: "74'", statusText: "74'", period: 2, timerRunning: true };
const bf02: LiveTick = { ...ls03, id: "bf-12150544", homeScore: 0, awayScore: 2, minute: "76'", statusText: "76'" };
const mergedScore = preferFresher(ls03, bf02);
check("preferFresher keeps 0-3 over lagging 0-2", mergedScore.homeScore === 0 && mergedScore.awayScore === 3);

const progScore = preserveMatchProgress(
  match({ id: "bf-12150544", home: side("空客", 0), away: side("康纳斯码头", 3), minute: "74'", statusText: "74'", period: 2 }),
  match({ id: "bf-12150544", home: side("空客", 0), away: side("康纳斯码头", 2), minute: "76'", statusText: "76'", period: 2 }),
);
check("preserveMatchProgress never regresses live score", progScore.away.score === 3);

const collapsedScore = collapseBetsFixtures([
  match({ id: "ls-1813223", betsEventId: "12150544", home: side("空客", 0), away: side("康纳斯码头", 3), minute: "74'", statusText: "74'", period: 2 }),
  match({ id: "bf-12150544", betsEventId: "12150544", home: side("空客", 0), away: side("康纳斯码头", 2), minute: "76'", statusText: "76'", period: 2 }),
]);
check("collapseBetsFixtures keeps higher live score 0-3", collapsedScore.length === 1 && collapsedScore[0].away.score === 3);

// 4. Missing minute ("进行中") filled from kickoff
const noMin = settleFootballClock(
  match({
    id: "bf-13497212",
    kickoff: "2026-12-31T13:00:00.000Z",
    minute: "进行中",
    statusText: "进行中",
    timerRunning: false,
    period: 1,
  }),
  Date.parse("2026-12-31T14:35:00.000Z"),
);
check("进行中 match gets kickoff-derived minute (81')", noMin.minute === "81'" && noMin.period === 2, JSON.stringify({ minute: noMin.minute, period: noMin.period }));

// 5. Chinese team names
const teams = [
  "AS Douanes Nouakchott",
  "Ammanford AFC",
  "Beitar Kfar Saba",
  "Etoile Filante Ouagadougou",
  "Leopard St Camille",
  "MS Hapoel Lod",
  "MS Jerusalem",
  "MS Shikun Hamizrah",
  "Maccabi Amishav Petah Tikva",
  "Maccabi Nujeidat Ahmed",
  "Ayutthaya PK FC",
  "Homosha Shenga",
  "ASC Tevragh Zeine",
];
for (const name of teams) {
  const zh = localizeTeamName(name, "");
  check(`localized ${name}`, /[\u4e00-\u9fff]/.test(zh), zh);
}

if (failed) {
  console.error(`failed ${failed}`);
  process.exit(1);
}
console.log("ok v2.8.21 halftime clock, score freshness, kickoff minute, and Chinese team names");
