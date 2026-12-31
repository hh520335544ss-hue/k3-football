import { collapseBetsFixtures, mergeBetsIntoBoard } from "../lib/bets-football";
import { monogram } from "../components/SportArt";
import { squadMarksAgree, teamNamesMatch } from "../lib/fixture-match";
import { guardFootballBoard, settleStaleSingleSource } from "../lib/live-guard";
import { mergeBoards } from "../lib/livescore";
import { localizeMatchNames, localizeTeamName } from "../lib/zh-names";
import type { Match } from "../lib/types";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

function side(id: string, name: string, nameZh: string, score: number | null = null) {
  return { id, name, nameZh, shortName: name, abbr: name.slice(0, 3), logo: "", score, corners: null, yellow: 0, red: 0 };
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
    state: "pre",
    statusText: "未开",
    minute: "",
    clockSeconds: null,
    clockSyncedAt: null,
    timerRunning: false,
    period: 0,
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

check("cartagines accents and prefix", teamNamesMatch("C.S. Cartagines", "Cartaginés", true));
check("saprissa drops deportivo", teamNamesMatch("Deportivo Saprissa", "Saprissa", true));
check("dep prefix matches", teamNamesMatch("Dep. Saprissa", "Saprissa", true));
check("cs prefix matches", teamNamesMatch("CS Cartagines", "Cartagines", true));
check("reserve mark stays distinct", !teamNamesMatch("C.S. Cartagines B", "Cartaginés", true) && !squadMarksAgree("Cartagines B", "Cartagines"));
check("youth mark stays distinct", !teamNamesMatch("Cartagines U19", "Cartaginés", true));
check("women mark stays distinct", !teamNamesMatch("Saprissa Women", "Deportivo Saprissa", false));
check("saprissa chinese unifies", localizeTeamName("Saprissa") === "萨普里萨" && localizeTeamName("Deportivo Saprissa") === "萨普里萨", `${localizeTeamName("Saprissa")} ${localizeTeamName("Deportivo Saprissa")}`);

const costaLive = match({
  id: "ls-1937914",
  leagueName: "哥斯达黎加 - 哥斯达黎加足球甲级联赛 决赛阶段",
  leagueNameZh: "哥斯达黎加甲",
  state: "in",
  statusText: "1'",
  minute: "1'",
  hasLiveOdds: true,
  home: side("h1", "C.S. Cartagines", "卡尔塔吉尼斯", 0),
  away: side("a1", "Deportivo Saprissa", "萨普里萨", 0),
});
const costaEspn = match({
  id: "401955589",
  leagueName: "Costa Rican Primera Division",
  leagueNameZh: "哥斯甲",
  kickoff: "2026-12-31T02:18:00.000Z",
  state: "pre",
  statusText: "未开",
  home: side("h2", "Cartaginés", "卡尔塔吉尼斯"),
  away: side("a2", "Saprissa", "萨普里斯萨"),
});
const costaFar = match({
  ...costaEspn,
  id: "401955590",
  kickoff: "2026-12-31T02:40:00.000Z",
});

async function main() {
  const mergedCosta = await mergeBoards([costaLive], [costaEspn]);
  check("costa rica duplicate collapses", mergedCosta.length === 1 && mergedCosta[0]?.id === "ls-1937914", mergedCosta.map((row) => row.id).join(","));
  check("costa rica keeps odds row", Boolean(mergedCosta[0]?.hasLiveOdds) && mergedCosta[0]?.leagueNameZh === "哥斯达黎加甲", `${mergedCosta[0]?.leagueNameZh} ${mergedCosta[0]?.hasLiveOdds}`);
  check("costa rica unifies team names", mergedCosta[0]?.home.nameZh === "卡尔塔吉尼斯" && mergedCosta[0]?.away.nameZh === "萨普里萨", `${mergedCosta[0]?.home.nameZh} ${mergedCosta[0]?.away.nameZh}`);
  const collapsedCosta = collapseBetsFixtures(mergedCosta.map((row) => localizeMatchNames(row)));
  check("localized costa rica stays one row", collapsedCosta.length === 1 && collapsedCosta[0]?.away.nameZh === "萨普里萨" && collapsedCosta[0]?.leagueNameZh === "哥斯达黎加甲", collapsedCosta.map((row) => `${row.id}:${row.leagueNameZh}:${row.away.nameZh}`).join(","));

  const costaBets = match({
    id: "bf-13659368",
    betsEventId: "13659368",
    leagueName: "Costa Rica Primera Division",
    leagueNameZh: "哥斯超",
    state: "in",
    statusText: "9'",
    minute: "9'",
    hasLiveOdds: true,
    home: side("bh", "C.S. Cartagines", "卡尔塔吉尼斯", 0),
    away: side("ba", "Deportivo Saprissa", "萨普里萨", 0),
  });
  const betsMerged = await mergeBetsIntoBoard([costaEspn], [costaBets]);
  const betsLocalized = betsMerged.map((row) => localizeMatchNames(row));
  check("espn costa rica row merges into the odds fixture", betsLocalized.length === 1 && Boolean(betsLocalized[0]?.hasLiveOdds) && betsLocalized[0]?.away.nameZh === "萨普里萨" && betsLocalized[0]?.leagueNameZh === "哥斯达黎加甲", betsLocalized.map((row) => `${row.id}:${row.leagueNameZh}:${row.away.nameZh}:${row.hasLiveOdds}`).join(","));

  const far = await mergeBoards([costaLive], [costaFar]);
  check("kickoff beyond 30 min stays separate", far.length === 2, far.map((row) => row.id).join(","));

  const reserve = await mergeBoards([
    costaLive,
  ], [
    match({
      ...costaEspn,
      id: "401955591",
      home: side("h3", "Cartaginés B", "卡尔塔吉尼斯B队"),
      away: side("a3", "Saprissa", "萨普里斯萨"),
    }),
  ]);
  check("reserve side is not merged into the first team", reserve.length === 2, reserve.map((row) => row.id).join(","));

  const dundee = match({
    id: "ls-1792884",
    leagueName: "苏格兰 - Premiership",
    leagueNameZh: "苏超",
    kickoff: "2026-12-30T19:45:00.000Z",
    kickoffTime: "03:45",
    state: "post",
    statusText: "完场",
    home: side("du", "Dundee United", "邓迪联", 1),
    away: side("ce", "Celtic", "凯尔特人", 2),
  });
  const rangers = match({
    id: "ls-1792887",
    leagueName: "苏格兰 - Premiership",
    leagueNameZh: "苏超",
    kickoff: "2026-12-30T19:45:00.000Z",
    kickoffTime: "03:45",
    state: "post",
    statusText: "完场",
    hasLiveOdds: true,
    home: side("ra", "Rangers", "流浪者", 3),
    away: side("df", "Dundee FC", "邓迪", 0),
  });
  const betsDundee = match({
    id: "bf-9001",
    betsEventId: "9001",
    leagueName: "Scotland Premiership",
    leagueNameZh: "苏超",
    kickoff: "2026-12-30T19:45:00.000Z",
    kickoffTime: "03:45",
    state: "post",
    statusText: "完场",
    hasLiveOdds: true,
    home: side("bdu", "Dundee Utd", "邓迪联", 1),
    away: side("bce", "Celtic", "凯尔特人", 2),
  });
  const betsRangers = match({
    id: "bf-9002",
    betsEventId: "9002",
    leagueName: "Scotland Premiership",
    leagueNameZh: "苏超",
    kickoff: "2026-12-30T19:45:00.000Z",
    kickoffTime: "03:45",
    state: "post",
    statusText: "完场",
    hasLiveOdds: true,
    home: side("bra", "Rangers", "流浪者", 3),
    away: side("bdf", "Dundee", "邓迪", 0),
  });
  const scottish = await mergeBetsIntoBoard([dundee, rangers], [betsRangers, betsDundee]);
  const scottishIds = scottish.map((row) => row.id);
  check("dundee united survives the scottish merge", scottishIds.includes("ls-1792884") && scottishIds.includes("ls-1792887"), scottishIds.join(","));
  check("dundee united keeps its own score", scottish.find((row) => row.id === "ls-1792884")?.home.score === 1 && scottish.find((row) => row.id === "ls-1792884")?.away.name === "Celtic", JSON.stringify(scottish.find((row) => row.id === "ls-1792884")?.away));

  const now = Date.parse("2026-12-31T01:58:00.000Z");
  const stale = match({
    id: "401946426",
    leagueName: "Club Friendly",
    leagueNameZh: "俱乐部友谊赛",
    kickoff: "2026-12-31T00:00:00.000Z",
    kickoffTime: "08:00",
    state: "pre",
    statusText: "未开",
    home: side("an", "Anápolis", "安波利斯"),
    away: side("cei", "Ceilândia", "塞伊尔恩迪亚"),
  });
  const settled = settleStaleSingleSource(stale, now);
  check("single source an hour past kickoff is pending", settled.state === "other" && settled.statusText === "待定", `${settled.state} ${settled.statusText}`);
  const recent = settleStaleSingleSource({ ...stale, kickoff: "2026-12-31T01:10:00.000Z" }, now);
  check("single source within the hour stays upcoming", recent.state === "pre" && recent.statusText === "未开", `${recent.state} ${recent.statusText}`);
  const sourced = settleStaleSingleSource({ ...stale, betsEventId: "123" }, now);
  check("matched live source is not forced pending", sourced.state === "pre" && sourced.statusText === "未开", `${sourced.state} ${sourced.statusText}`);
  const guarded = guardFootballBoard([stale], "2026-12-31", "2026-12-31", now);
  check("guard shows stale espn friendly as pending", guarded[0]?.statusText === "待定" && guarded[0]?.state === "other", `${guarded[0]?.state} ${guarded[0]?.statusText}`);

  const crestless = ["圣乔治体育会女足", "乔马瓦尔里奥尔斯阿卡德姆女足", "卢亚恩多福温达蒂翁女足", "肖莫奥阿", "皇家女足", "亚实基伦马卡比", "塔帕托", "塞尔希培美洲", "桑塔克鲁兹纳塔尔", "卡塔拉诺", "戈亚图巴", "SE加马", "帕尔梅伊拉"];
  for (const name of crestless) {
    const expect = name.match(/[\u4e00-\u9fff]/)?.[0] || name[0];
    check(`crest ${name}`, monogram(name) === expect, monogram(name));
  }

  if (failed) {
    console.error(`failed ${failed}`);
    process.exit(1);
  }
  console.log("ok v2.8.12 dedupe, missing scottish fixture, stale pending, crests");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
