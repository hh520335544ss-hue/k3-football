import { collapseBetsFixtures, mergeBetsIntoBoard } from "../lib/bets-football";
import { localizeMatchNames, localizeTeamName } from "../lib/zh-names";
import type { MarketBook, Match } from "../lib/types";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

function side(id: string, name: string, nameZh: string, score: number | null = null, corners: number | null = null) {
  return { id, name, nameZh, shortName: name, abbr: name.slice(0, 3), logo: "", score, corners, yellow: 0, red: 0 };
}

function book(): MarketBook {
  return {
    source: "bet365",
    sourceLabel: "Bet365",
    provider: "Bet365",
    ahOpen: null,
    ahLive: null,
    ouOpen: null,
    ouLive: null,
    mlOpen: { homeEu: 1.9, drawEu: 3.2, awayEu: 3.6 },
    mlLive: null,
    cornerOpen: null,
    cornerLive: null,
  };
}

function match(partial: Partial<Match> & Pick<Match, "id" | "home" | "away">): Match {
  return {
    leagueId: "x",
    leagueSlug: "x",
    leagueName: "League",
    leagueNameZh: "联赛",
    leagueColor: "#000",
    kickoff: "2026-12-31T05:15:00.000Z",
    kickoffTime: "13:15",
    singaporeDate: "2026-12-31",
    state: "in",
    statusText: "72'",
    minute: "72'",
    clockSeconds: null,
    clockSyncedAt: null,
    timerRunning: true,
    period: 2,
    htHome: 0,
    htAway: 0,
    venue: "",
    events: [],
    stats: null,
    referenceLine: null,
    sport: "football",
    hasLiveOdds: true,
    market: book(),
    ...partial,
  };
}

const espn = match({
  id: "401913210",
  betsEventId: "13016141",
  leagueId: "ls:澳大利亚:A-League Women",
  leagueName: "Australian A-League Women",
  leagueNameZh: "澳女足",
  home: side("espn-home", "Central Coast Mariners", "中央海岸水手女足", 0, 3),
  away: side("espn-away", "Melbourne City", "墨尔本城FC女足", 0, 4),
});
const live = match({
  id: "ls-1884887",
  betsEventId: "13016141",
  leagueId: "28246",
  leagueName: "澳大利亚 - A-League Women",
  leagueNameZh: "澳女足",
  home: side("ls-home", "Central Coast Mariners FC (W)", "中央海岸水手女足", 0, 3),
  away: side("ls-away", "Melbourne City (W)", "墨尔本城女足", 0, 4),
});
const bets = match({
  id: "bf-13016141",
  betsEventId: "13016141",
  leagueId: "28246",
  leagueName: "Australia A-League Women",
  leagueNameZh: "澳女足",
  home: side("bf-home", "Central Coast Mariners FC (W)", "中央海岸水手女足", 0, 3),
  away: side("bf-away", "Melbourne City (W)", "墨尔本城女足", 0, 4),
});
const men = match({
  id: "401892110",
  betsEventId: "12247114",
  leagueId: "men",
  leagueName: "A-League Men",
  leagueNameZh: "澳超",
  kickoff: "2026-12-31T05:15:00.000Z",
  state: "pre",
  statusText: "未开",
  minute: "",
  timerRunning: false,
  home: side("men-home", "Central Coast Mariners FC", "中央海岸水手"),
  away: side("men-away", "Melbourne City FC", "墨尔本城FC"),
});
const youth = match({
  id: "youth-1",
  leagueName: "A-League Women U19",
  leagueNameZh: "澳女足U19",
  home: side("youth-home", "Central Coast Mariners U19", "中央海岸水手U19", 0, 3),
  away: side("youth-away", "Melbourne City U19", "墨尔本城U19", 0, 4),
});
const reserve = match({
  id: "reserve-1",
  betsEventId: "13016141",
  leagueName: "Australia A-League Women",
  leagueNameZh: "澳女足",
  home: side("res-home", "Central Coast Mariners II", "中央海岸水手二队", 0, 3),
  away: side("res-away", "Melbourne City II", "墨尔本城二队", 0, 4),
});

function mergedWomen(rows: Match[]) {
  const collapsed = collapseBetsFixtures(rows).map((row) => localizeMatchNames(row));
  const women = collapsed.filter((row) => row.betsEventId === "13016141" || row.id === "401913210" || row.id === "ls-1884887" || row.id === "bf-13016141");
  return { collapsed, women };
}

async function main() {
  const pair = mergedWomen([espn, bets]);
  check("espn and bets women rows merge", pair.women.length === 1, pair.collapsed.map((row) => `${row.id}:${row.home.nameZh}:${row.away.nameZh}`).join(","));
  check("merged women row keeps odds and corners", Boolean(pair.women[0]?.market || pair.women[0]?.hasLiveOdds) && pair.women[0]?.home.corners === 3 && pair.women[0]?.away.corners === 4 && pair.women[0]?.betsEventId === "13016141", `${pair.women[0]?.home.corners}-${pair.women[0]?.away.corners} odds=${pair.women[0]?.hasLiveOdds}`);
  check("merged women away name is 墨尔本城女足", pair.women[0]?.home.nameZh === "中央海岸水手女足" && pair.women[0]?.away.nameZh === "墨尔本城女足", `${pair.women[0]?.home.nameZh} v ${pair.women[0]?.away.nameZh}`);

  const triple = mergedWomen([espn, live, bets]);
  check("espn, livescore and bets women rows collapse to one", triple.women.length === 1, triple.collapsed.map((row) => row.id).join(","));

  const withMen = collapseBetsFixtures([espn, men, bets]).map((row) => localizeMatchNames(row));
  check("women fixture stays apart from the men's fixture", withMen.length === 2 && withMen.some((row) => row.id === "401892110") && withMen.filter((row) => row.betsEventId === "13016141").length === 1, withMen.map((row) => `${row.id}:${row.leagueNameZh}`).join(","));

  const withYouth = collapseBetsFixtures([espn, youth]);
  check("women senior stays apart from U19", withYouth.length === 2, withYouth.map((row) => row.id).join(","));
  const withReserve = collapseBetsFixtures([espn, reserve]);
  check("women first team stays apart from the reserve side", withReserve.length === 2, withReserve.map((row) => row.id).join(","));

  const merged = await mergeBetsIntoBoard([espn], [bets]);
  const named = merged.map((row) => localizeMatchNames(row));
  check("merge path joins the claimed bets row", named.length === 1 && named[0]?.betsEventId === "13016141" && named[0]?.away.nameZh === "墨尔本城女足" && named[0]?.home.corners === 3, named.map((row) => `${row.id}:${row.away.nameZh}:${row.home.corners}`).join(","));

  const zisd = localizeMatchNames(match({
    id: "bf-13673974",
    leagueName: "Zambia League Women",
    leagueNameZh: "赞比亚联女足",
    state: "pre",
    statusText: "未开",
    minute: "",
    home: side("zisd", "ZISD (W)", "ZISD (W)"),
    away: side("luyando", "Luyando Foundation FC (W)", "卢亚恩多福温达蒂翁女足"),
  }));
  const amazones = localizeMatchNames(match({
    id: "bf-13670563",
    leagueName: "Mali League Women",
    leagueNameZh: "马里联女足",
    state: "post",
    statusText: "完场",
    minute: "",
    home: side("usfas", "USFAS (W)", "乌斯法斯女足", 2, 5),
    away: side("amazones", "Amazones C5 (W)", "Amazones C5 (W)", 1, 2),
  }));
  check("ZISD keeps the acronym and women mark", zisd.home.nameZh.replace(/\s+/g, "") === "ZISD女足", zisd.home.nameZh);
  check("Amazones C5 uses the established Chinese name", amazones.away.nameZh === "亚马逊C5女足", amazones.away.nameZh);

  if (failed) {
    console.error(`failed ${failed}`);
    process.exit(1);
  }
  console.log("ok v2.8.16 women fixture merge and club names");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
