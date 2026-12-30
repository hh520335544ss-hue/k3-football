import "./offline-fetch";
import { capDetailGoals, ensureGoalEvents, resetLiveGoalsForTest } from "../lib/goal-fallback";
import { mergeMatchEvents } from "../lib/finish";
import { overlayBoardSnapshot, rememberMatchSnapshots } from "../lib/match-snapshot";
import type { Match, MatchDetail, MatchEvent } from "../lib/types";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

function side(id: string, name: string, score: number | null) {
  return { id, name, nameZh: name, shortName: name, abbr: name.slice(0, 3), logo: "", score, corners: null, yellow: 0, red: 0 };
}

function goal(minute: string, teamId: string, player: string, type: MatchEvent["type"] = "goal", unnamed = false): MatchEvent {
  return { minute, type, teamId, player, text: unnamed ? "进球（时间未公布）" : "进球", scoring: true, unnamed };
}

function detail(partial: Partial<MatchDetail> & Pick<MatchDetail, "id" | "home" | "away" | "events">): MatchDetail {
  return {
    leagueId: "x",
    leagueSlug: "x",
    leagueName: "League",
    leagueNameZh: "联赛",
    leagueColor: "#000",
    kickoff: "2026-12-30T08:00:00.000Z",
    kickoffTime: "16:00",
    singaporeDate: "2026-12-30",
    state: "post",
    statusText: "完场",
    minute: "",
    clockSeconds: null,
    clockSyncedAt: null,
    timerRunning: false,
    period: 0,
    htHome: null,
    htAway: null,
    venue: "",
    stats: null,
    referenceLine: null,
    sport: "football",
    commentary: [],
    ...partial,
  };
}

function goalCount(match: Match): number {
  return (match.events || []).filter((event) => event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal").length;
}

const cases: Array<{ id: string; score: [number, number]; home: string; away: string; events: MatchEvent[] }> = [
  {
    id: "ls-1803711",
    score: [3, 3],
    home: "2787",
    away: "3076",
    events: [goal("25'", "2787", "Walton"), goal("41'", "2787", "Woods"), goal("50'", "2787", "Anderson"), goal("56'", "3076", "Mullin", "own-goal"), goal("70'", "3076", "Lolos"), goal("72'", "3076", "Aljofree"), goal("90+6'", "3076", "Agbaire")],
  },
  {
    id: "ls-1803146",
    score: [1, 2],
    home: "3059",
    away: "2945",
    events: [goal("", "2945", "客队进球", "goal", true), goal("30'", "3059", "Wing"), goal("88'", "2945", "Leonard", "penalty"), goal("89'", "2945", "Leonard")],
  },
  {
    id: "ls-1816484",
    score: [3, 1],
    home: "304",
    away: "3442",
    events: [goal("5'", "3442", "Zalazar"), goal("25'", "304", "Pavlidis"), goal("34'", "304", "Prestianni"), goal("90+1'", "304", "Inácio"), goal("90+1'", "304", "主队进球", "own-goal", true)],
  },
  {
    id: "bf-13647477",
    score: [4, 5],
    home: "52029",
    away: "186868",
    events: [goal("", "52029", "主队进球", "goal", true), goal("5'", "186868", "客队进球", "goal", true), goal("17'", "52029", "主队进球", "goal", true), goal("39'", "186868", "客队进球", "goal", true), goal("42'", "52029", "主队进球", "goal", true), goal("51'", "186868", "客队进球", "goal", true), goal("68'", "186868", "客队进球", "goal", true), goal("79'", "52029", "主队进球", "goal", true), goal("81'", "52029", "主队进球", "goal", true), goal("90+6'", "186868", "客队进球", "goal", true)],
  },
  {
    id: "ls-1919988",
    score: [3, 2],
    home: "11680",
    away: "7153",
    events: [goal("", "11680", "主队进球", "goal", true), goal("30'", "11680", "主队进球", "goal", true), goal("51'", "7153", "客队进球", "goal", true), goal("62'", "7153", "客队进球", "goal", true), goal("64'", "9386", "双方进球", "goal", true), goal("66'", "11680", "主队进球", "goal", true)],
  },
];

for (const row of cases) {
  resetLiveGoalsForTest();
  const capped = ensureGoalEvents(detail({
    id: row.id,
    home: side(row.home, "Home", row.score[0]),
    away: side(row.away, "Away", row.score[1]),
    events: row.events,
  }));
  check(`${row.id} caps to the score`, goalCount(capped) === row.score[0] + row.score[1], `${goalCount(capped)} ${capped.events.map((event) => event.minute + event.player).join(",")}`);
}

resetLiveGoalsForTest();
const list = detail({
  id: "ls-1803711",
  home: side("2787", "Accrington", 3),
  away: side("3076", "Rotherham", 3),
  events: [goal("25'", "2787", "Walton"), goal("41'", "2787", "Woods"), goal("50'", "2787", "Anderson"), goal("70'", "3076", "Lolos"), goal("72'", "3076", "Aljofree"), goal("90+6'", "3076", "Agbaire")],
});
rememberMatchSnapshots([list]);
const staleDetail = detail({
  id: "ls-1803711",
  home: side("2787", "Accrington", 4),
  away: side("3076", "Rotherham", 3),
  events: cases[0].events,
});
const merged = overlayBoardSnapshot(staleDetail, list);
check("list score wins over detail score", merged.home.score === 3 && merged.away.score === 3, `${merged.home.score}-${merged.away.score}`);
check("forward merge caps goals to the list score", goalCount(merged) === 6, String(goalCount(merged)));

resetLiveGoalsForTest();
const cached = detail({
  id: "bf-13647477",
  home: side("52029", "Fortin", 4),
  away: side("186868", "Kunupia", 5),
  events: mergeMatchEvents(cases[3].events, cases[3].events.slice(0, 2), "52029", "186868"),
});
const cachedCapped = capDetailGoals(cached, list.home.score == null ? null : { home: side("52029", "Fortin", 4), away: side("186868", "Kunupia", 5) });
check("cached detail is capped after merge", goalCount(cachedCapped) === 9, String(goalCount(cachedCapped)));

resetLiveGoalsForTest();
const zero = capDetailGoals(detail({
  id: "bf-13666228",
  state: "in",
  statusText: "81'",
  home: side("159811", "Home", 1),
  away: side("1038873", "Away", 0),
  events: [goal("81'", "159811", "主队进球", "goal", true)],
}), { home: side("159811", "Home", 0), away: side("1038873", "Away", 0) });
check("list 0-0 clears a detail goal", zero.home.score === 0 && zero.away.score === 0 && goalCount(zero) === 0, `${zero.home.score}-${zero.away.score} ${goalCount(zero)}`);

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("ok v2.8.5 detail goal cap");
process.exit(0);
