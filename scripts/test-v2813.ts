import { collapseBetsFixtures, mergeBetsIntoBoard } from "../lib/bets-football";
import { teamNamesMatch } from "../lib/fixture-match";
import { retainTrustedLive } from "../lib/live-progress";
import { mergeBoards } from "../lib/livescore";
import { alignKickoffDate, scopeFootballDateList } from "../lib/time";
import { localizeMatchNames } from "../lib/zh-names";
import type { Match } from "../lib/types";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

function side(id: string, name: string, nameZh: string, shortName: string, abbr: string, score: number | null = null) {
  return { id, name, nameZh, shortName, abbr, logo: "", score, corners: null, yellow: 0, red: 0 };
}

function match(partial: Partial<Match> & Pick<Match, "id" | "home" | "away">): Match {
  return {
    leagueId: "x",
    leagueSlug: "x",
    leagueName: "League",
    leagueNameZh: "联赛",
    leagueColor: "#000",
    kickoff: "2026-12-31T02:00:00.000Z",
    kickoffTime: "10:00",
    singaporeDate: "2026-12-31",
    state: "in",
    statusText: "24'",
    minute: "24'",
    clockSeconds: null,
    clockSyncedAt: null,
    timerRunning: true,
    period: 1,
    htHome: null,
    htAway: null,
    venue: "",
    events: [],
    stats: null,
    referenceLine: null,
    sport: "football",
    ...partial,
  };
}

const costaLive = match({
  id: "ls-1937914",
  leagueName: "哥斯达黎加 - 哥斯达黎加足球甲级联赛 决赛阶段",
  leagueNameZh: "哥斯达黎加甲",
  kickoff: "2026-12-31T02:00:00.000Z",
  kickoffTime: "10:00",
  singaporeDate: "2026-12-31",
  minute: "24'",
  statusText: "24'",
  hasLiveOdds: true,
  home: side("h1", "C.S. Cartagines", "卡尔塔吉尼斯", "C.S", "C.S", 0),
  away: side("a1", "Deportivo Saprissa", "萨普里萨", "DEP", "DEP", 0),
});
const costaEspn = match({
  id: "401955589",
  leagueName: "Costa Rican Primera Division",
  leagueNameZh: "哥斯甲",
  kickoff: "2026-12-31T02:00Z",
  kickoffTime: "10:00",
  singaporeDate: "2026-12-31",
  minute: "24'",
  statusText: "24'",
  hasLiveOdds: false,
  home: side("h2", "Cartaginés", "卡塔赫纳人", "Cartaginés", "CAR", 0),
  away: side("a2", "Saprissa", "Saprissa", "Saprissa", "SAP", 0),
});
const costaBets = match({
  id: "bf-13659368",
  betsEventId: "13659368",
  leagueName: "Costa Rica Primera Division",
  leagueNameZh: "哥斯达黎加甲",
  kickoff: "2026-12-31T02:00:00.000Z",
  kickoffTime: "10:00",
  singaporeDate: "2026-12-31",
  minute: "24'",
  statusText: "24'",
  hasLiveOdds: true,
  home: side("bh", "Cartagines", "卡尔塔吉尼斯", "Cartagines", "CAR", 0),
  away: side("ba", "Deportivo Saprissa", "萨普里萨", "Deportivo Saprissa", "SAP", 0),
});

function scottish(id: string, home: string, homeZh: string, away: string, awayZh: string, homeScore: number, awayScore: number, kickoff: string): Match {
  return match({
    id,
    leagueName: id.startsWith("ls-") ? "苏格兰 - Premiership" : "Scottish Premiership",
    leagueNameZh: "苏超",
    kickoff,
    kickoffTime: "03:45",
    singaporeDate: "2026-12-31",
    state: "post",
    statusText: "完场",
    minute: "",
    timerRunning: false,
    home: side(`${id}-h`, home, homeZh, home, home.slice(0, 3), homeScore),
    away: side(`${id}-a`, away, awayZh, away, away.slice(0, 3), awayScore),
  });
}

const scottishLive = [
  scottish("ls-1792888", "St. Johnstone", "圣约翰斯顿", "Hearts", "中途岛之心", 0, 0, "2026-12-30T19:45:00.000Z"),
  scottish("ls-1792886", "Kilmarnock", "基马诺克", "Falkirk", "福尔柯克", 2, 1, "2026-12-30T19:45:00.000Z"),
  scottish("ls-1792885", "Hibernian", "希伯尼", "St. Mirren", "圣美伦", 1, 0, "2026-12-30T19:45:00.000Z"),
  scottish("ls-1792887", "Rangers", "流浪者", "Dundee FC", "邓迪", 3, 0, "2026-12-30T19:45:00.000Z"),
  scottish("ls-1792884", "Dundee United", "邓迪联", "Celtic", "凯尔特人", 1, 2, "2026-12-30T19:45:00.000Z"),
  scottish("ls-1792883", "Aberdeen", "阿伯丁", "Motherwell", "马瑟韦尔", 1, 1, "2026-12-30T19:45:00.000Z"),
];
const scottishEspn = [
  scottish("401878291", "St Johnstone", "St Johnstone", "Heart of Midlothian", "Heart of Midlothian", 0, 0, "2026-12-30T19:45Z"),
  scottish("401878293", "Kilmarnock", "Kilmarnock", "Falkirk", "Falkirk", 2, 1, "2026-12-30T19:45Z"),
  scottish("401878294", "Hibernian", "Hibernian", "St Mirren", "St Mirren", 1, 0, "2026-12-30T19:45Z"),
  scottish("401878292", "Rangers", "流浪者", "Dundee", "Dundee", 3, 0, "2026-12-30T19:45Z"),
  scottish("401878295", "Dundee United", "Dundee United", "Celtic", "凯尔特人", 1, 2, "2026-12-30T19:45Z"),
  scottish("401878296", "Aberdeen", "Aberdeen", "Motherwell", "Motherwell", 1, 1, "2026-12-30T19:45Z"),
];

async function main() {
  console.log("costa live", costaLive.id, costaLive.home.name, costaLive.away.name, costaLive.kickoff, costaLive.singaporeDate, costaLive.away.nameZh);
  console.log("costa espn", costaEspn.id, costaEspn.home.name, costaEspn.home.nameZh, costaEspn.away.name, costaEspn.away.nameZh, costaEspn.kickoff, costaEspn.leagueNameZh);
  console.log("costa bets", costaBets.id, costaBets.home.name, costaBets.away.name, costaBets.kickoff, costaBets.betsEventId);

  check("dundee is not dundee united", !teamNamesMatch("Dundee", "Dundee United", true) && !teamNamesMatch("Dundee FC", "Dundee United", true) && !teamNamesMatch("Dundee FC", "Dundee Utd", true));
  check("dundee united still matches utd", teamNamesMatch("Dundee United", "Dundee Utd", true));
  check("cartagines english names match", teamNamesMatch("C.S. Cartagines", "Cartaginés", true) && teamNamesMatch("Deportivo Saprissa", "Saprissa", true));

  const collapsed = collapseBetsFixtures([costaLive, costaEspn, costaBets]);
  check("real costa rica rows collapse across livescore espn and bets", collapsed.length === 1 && collapsed[0]?.id === "ls-1937914", collapsed.map((row) => row.id).join(","));
  const localized = collapsed.map((row) => localizeMatchNames(row));
  check("collapsed costa rica keeps chinese names", localized[0]?.away.nameZh === "萨普里萨" && localized[0]?.leagueNameZh === "哥斯达黎加甲", `${localized[0]?.away.nameZh} ${localized[0]?.leagueNameZh}`);

  const espnOnly = collapseBetsFixtures([costaBets, costaEspn]);
  check("bets bf row collapses with the espn row", espnOnly.length === 1 && espnOnly[0]?.id === "bf-13659368", espnOnly.map((row) => row.id).join(","));

  const merged = await mergeBoards([costaLive], [costaEspn]);
  const retained = retainTrustedLive(merged, [costaLive, costaEspn, costaBets]);
  check("live retention does not restore the espn duplicate", retained.length === 1 && retained[0]?.id === "ls-1937914", retained.map((row) => row.id).join(","));

  const betsMerged = await mergeBetsIntoBoard(merged, [costaBets]);
  check("bets merge keeps one costa rica fixture", betsMerged.length === 1 && betsMerged[0]?.betsEventId === "13659368", betsMerged.map((row) => `${row.id}:${row.betsEventId}`).join(","));

  const alignedEspn = alignKickoffDate(scottishEspn[3]);
  check("espn z kickoff lands on the utc+8 date", alignedEspn.singaporeDate === "2026-12-31" && alignedEspn.kickoffTime === "03:45", `${alignedEspn.singaporeDate} ${alignedEspn.kickoffTime}`);
  const wrongDate = alignKickoffDate({ ...scottishEspn[4], singaporeDate: "2026-12-30", kickoffTime: "19:45" });
  check("utc date stamp is rewritten to utc+8", wrongDate.singaporeDate === "2026-12-31" && wrongDate.kickoffTime === "03:45", `${wrongDate.singaporeDate} ${wrongDate.kickoffTime}`);

  const scottishMerged = await mergeBoards(scottishLive, scottishEspn);
  const scottishCollapsed = collapseBetsFixtures(scottishMerged);
  const dec30 = scopeFootballDateList(scottishCollapsed.map((row) => alignKickoffDate(row)), "2026-12-30", "2026-12-31");
  const dec31 = scopeFootballDateList(scottishCollapsed.map((row) => alignKickoffDate(row)), "2026-12-31", "2026-12-31");
  const dec30Ids = dec30.map((row) => row.id).sort();
  const dec31Ids = dec31.map((row) => row.id).sort();
  check("dec 30 scottish list keeps all six fixtures", dec30.length === 6 && dec30Ids.includes("ls-1792887") && dec30Ids.includes("ls-1792884"), dec30Ids.join(","));
  check("dec 31 scottish list keeps the same six fixtures", dec31.length === 6 && dec31Ids.join(",") === dec30Ids.join(","), dec31Ids.join(","));
  check("rangers and dundee united stay separate", dec30.some((row) => row.home.name === "Rangers" && row.away.name === "Dundee FC" && row.home.score === 3) && dec30.some((row) => row.home.name === "Dundee United" && row.away.name === "Celtic" && row.away.score === 2));
  check("espn dundee localizes apart from dundee united", localizeMatchNames(scottishEspn[3]).away.nameZh === "邓迪" && localizeMatchNames(scottishEspn[4]).home.nameZh === "邓迪联");

  const dec30Collapse = collapseBetsFixtures([...scottishLive, ...scottishEspn].map((row) => alignKickoffDate(row)));
  check("dec 30 path collapses espn copies without merging dundee clubs", dec30Collapse.length === 6 && dec30Collapse.some((row) => row.id === "ls-1792887") && dec30Collapse.some((row) => row.id === "ls-1792884"), dec30Collapse.map((row) => row.id).join(","));

  const saudiOdds = match({
    id: "bf-13433772",
    betsEventId: "13433772",
    leagueName: "Saudi Arabia Pro League",
    leagueNameZh: "沙特阿拉伯职业联",
    kickoff: "2026-12-31T13:10:00.000Z",
    kickoffTime: "21:10",
    singaporeDate: "2026-12-31",
    state: "pre",
    home: side("sh", "Al Ittifaq Dammam", "伊蒂法格", "Al Ittifaq Dammam", "Al "),
    away: side("sa", "Al Fayha", "法哈", "Al Fayha", "Al "),
  });
  const saudiOther = match({
    id: "ls-1871321",
    leagueName: "Saudi Pro League",
    leagueNameZh: "沙特联",
    kickoff: "2026-12-31T13:30:00.000Z",
    kickoffTime: "21:30",
    singaporeDate: "2026-12-31",
    state: "pre",
    home: side("oh", "Al-Gharraf", "格哈尔拉夫", "AL-", "AL-"),
    away: side("oa", "Al-Karma", "卡尔马", "AL-", "AL-"),
  });
  const friendlyEspn = match({
    id: "401953993",
    leagueName: "Club Friendly",
    leagueNameZh: "俱乐部友谊赛",
    kickoff: "2026-12-30T18:15Z",
    kickoffTime: "02:15",
    singaporeDate: "2026-12-31",
    state: "post",
    home: side("fh", "CSA", "阿拉戈斯体育", "CSA", "CSA"),
    away: side("fa", "América SE", "塞尔希培美洲", "América SE", "AME"),
  });
  const friendlyBets = match({
    id: "bf-13660704",
    betsEventId: "13660704",
    leagueName: "America Friendlies",
    leagueNameZh: "俱乐部友谊赛",
    kickoff: "2026-12-30T18:15:00.000Z",
    kickoffTime: "02:15",
    singaporeDate: "2026-12-31",
    state: "post",
    home: side("bh2", "CSA", "阿拉戈斯体育", "CSA", "CSA"),
    away: side("ba2", "America FC Propria", "美洲普罗普里亚", "America FC Propria", "Ame"),
  });
  const abbrSafe = collapseBetsFixtures([saudiOdds, saudiOther, friendlyEspn, friendlyBets, costaLive, costaEspn]);
  check("shared abbr Al does not merge different saudi fixtures", abbrSafe.some((row) => row.id === "bf-13433772") && abbrSafe.some((row) => row.id === "ls-1871321"), abbrSafe.map((row) => row.id).join(","));
  check("abbr AME does not merge America SE with America FC Propria", abbrSafe.some((row) => row.id === "401953993") && abbrSafe.some((row) => row.id === "bf-13660704"), abbrSafe.map((row) => row.id).join(","));
  check("costa rica still collapses beside those rows", abbrSafe.filter((row) => row.id === "ls-1937914" || row.id === "401955589").length === 1, abbrSafe.map((row) => row.id).join(","));

  if (failed) {
    console.error(`failed ${failed}`);
    process.exit(1);
  }
  console.log("ok v2.8.13 costa rica dedupe and scottish utc+8 dates");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
