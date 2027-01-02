import assert from "node:assert/strict";
import { mergeBetsIntoBoard } from "../lib/bets-football";
import { polishLeagueName } from "../lib/league-polish";
import { computeResultPanlu, gradeResultAh, gradeResultOu } from "../lib/result-panlu";
import type { MarketBook, Match } from "../lib/types";
import { localizeTeamName } from "../lib/zh-names";

const sampleBook: MarketBook = {
  source: "bet365",
  sourceLabel: "Bet365",
  provider: "Bet365",
  ahOpen: { line: -0.5, leftEu: 1.9, rightEu: 1.95 },
  ahLive: { line: -0.75, leftEu: 1.92, rightEu: 1.92 },
  ouOpen: { line: 2.5, leftEu: 1.88, rightEu: 1.96 },
  ouLive: { line: 2.5, leftEu: 1.9, rightEu: 1.94 },
  mlOpen: null,
  mlLive: null,
  cornerOpen: null,
  cornerLive: null,
};

function mkMatch(opts: {
  id: string;
  kickoff: string;
  leagueName: string;
  leagueNameZh: string;
  homeName: string;
  homeZh?: string;
  awayName: string;
  awayZh?: string;
  market?: MarketBook | null;
  state?: Match["state"];
  homeScore?: number | null;
  awayScore?: number | null;
}): Match {
  return {
    id: opts.id,
    sport: "football",
    leagueId: "l1",
    leagueSlug: "l1",
    leagueName: opts.leagueName,
    leagueNameZh: opts.leagueNameZh,
    leagueColor: "#22c55e",
    kickoff: opts.kickoff,
    kickoffTime: "20:00",
    singaporeDate: "2027-01-02",
    state: opts.state || "pre",
    statusText: opts.state === "post" ? "完场" : "未开赛",
    minute: "",
    clockSeconds: null,
    period: 0,
    htHome: null,
    htAway: null,
    venue: "",
    events: [],
    stats: null,
    referenceLine: null,
    market: opts.market ?? null,
    home: {
      id: `${opts.id}-h`,
      name: opts.homeName,
      nameZh: opts.homeZh || localizeTeamName(opts.homeName),
      shortName: opts.homeName.slice(0, 3).toUpperCase(),
      abbr: opts.homeName.slice(0, 3).toUpperCase(),
      logo: "",
      score: opts.homeScore ?? null,
      corners: null,
      yellow: 0,
      red: 0,
    },
    away: {
      id: `${opts.id}-a`,
      name: opts.awayName,
      nameZh: opts.awayZh || localizeTeamName(opts.awayName),
      shortName: opts.awayName.slice(0, 3).toUpperCase(),
      abbr: opts.awayName.slice(0, 3).toUpperCase(),
      logo: "",
      score: opts.awayScore ?? null,
      corners: null,
      yellow: 0,
      red: 0,
    },
  };
}

async function run() {
  // 1. P1-1: All 13 cross-source duplicate pairs must merge into 1 row each, preserving LiveScore Chinese name and keeping market!
  const pairs: Array<[Match, Match, string]> = [
    [
      mkMatch({ id: "ls-1903973", kickoff: "2027-01-02T11:00:00.000Z", leagueName: "越南 - Cup", leagueNameZh: "越南杯", homeName: "Bac Ninh", homeZh: "北宁", awayName: "Dai Hoc Van Hien", awayZh: "文贤大学" }),
      mkMatch({ id: "bf-13274354", kickoff: "2027-01-02T11:00:00.000Z", leagueName: "Vietnam Cup", leagueNameZh: "越南杯", homeName: "Bac Ninh", awayName: "Van Hien University", market: sampleBook }),
      "Dai Hoc Van Hien vs Van Hien University",
    ],
    [
      mkMatch({ id: "ls-1903974", kickoff: "2027-01-02T11:00:00.000Z", leagueName: "越南 - Cup", leagueNameZh: "越南杯", homeName: "Nam Dinh", homeZh: "南定", awayName: "Phu Tho FC", awayZh: "富寿" }),
      mkMatch({ id: "bf-13274215", kickoff: "2027-01-02T11:00:00.000Z", leagueName: "Vietnam Cup", leagueNameZh: "越南杯", homeName: "Nam Dinh", awayName: "Xuan Thien Phu Tho", market: sampleBook }),
      "Phu Tho vs Xuan Thien Phu Tho",
    ],
    [
      mkMatch({ id: "ls-1875549", kickoff: "2027-01-02T12:00:00.000Z", leagueName: "意大利 - Campionato Primavera 1", leagueNameZh: "意青年", homeName: "AC Milan", homeZh: "AC米兰", awayName: "Como U20", awayZh: "科莫 U20" }),
      mkMatch({ id: "bf-12123934", kickoff: "2027-01-02T12:00:00.000Z", leagueName: "Italy Campionato Primavera 1", leagueNameZh: "意青年", homeName: "AC Milan U20", awayName: "Como U20", market: sampleBook }),
      "AC Milan vs AC Milan U20",
    ],
    [
      mkMatch({ id: "ls-1855429", kickoff: "2027-01-02T13:30:00.000Z", leagueName: "意大利 - Serie C Grp. A", leagueNameZh: "意丙A组", homeName: "Novara", homeZh: "诺瓦拉", awayName: "Juventus Next Gen", awayZh: "尤文图斯新一代" }),
      mkMatch({ id: "bf-12331019", kickoff: "2027-01-02T13:30:00.000Z", leagueName: "Italy Serie C Group A", leagueNameZh: "意丙A组", homeName: "Novara", awayName: "Juventus U23", market: sampleBook }),
      "Juventus Next Gen vs Juventus U23",
    ],
    [
      mkMatch({ id: "ls-1886235", kickoff: "2027-01-02T12:30:00.000Z", leagueName: "塞浦路斯 - 2. Division", leagueNameZh: "塞浦路斯乙", homeName: "Digenis Akritas Morphou FC", homeZh: "莫尔富迪根尼斯", awayName: "Ermis Aradippou", awayZh: "阿拉季普赫耳墨斯" }),
      mkMatch({ id: "bf-13018251", kickoff: "2027-01-02T12:30:00.000Z", leagueName: "Cyprus Division 2", leagueNameZh: "塞浦路斯乙", homeName: "Digenis Morphou", awayName: "Ermis Aradippou", market: sampleBook }),
      "Digenis Akritas Morphou vs Digenis Morphou",
    ],
    [
      mkMatch({ id: "ls-1901390", kickoff: "2027-01-02T12:55:00.000Z", leagueName: "阿联酋 - Pro League", leagueNameZh: "阿联酋超", homeName: "United FC", homeZh: "迪拜联", awayName: "Al-Ain", awayZh: "艾因" }),
      mkMatch({ id: "bf-13525595", kickoff: "2027-01-02T12:55:00.000Z", leagueName: "UAE Pro League", leagueNameZh: "阿联酋超", homeName: "Dubai United", awayName: "Al Ain SCC", market: sampleBook }),
      "UAE United FC vs Dubai United",
    ],
    [
      mkMatch({ id: "ls-1811227", kickoff: "2027-01-02T13:00:00.000Z", leagueName: "西班牙 - LaLiga2", leagueNameZh: "西乙", homeName: "Eibar", homeZh: "埃瓦尔", awayName: "Real Sociedad B", awayZh: "皇家社会B队" }),
      mkMatch({ id: "espn-401883077", kickoff: "2027-01-02T13:00:00.000Z", leagueName: "Spanish LALIGA 2", leagueNameZh: "西乙", homeName: "Eibar", awayName: "Real Sociedad II", market: sampleBook }),
      "Real Sociedad B vs Real Sociedad II",
    ],
    [
      mkMatch({ id: "ls-1861074", kickoff: "2027-01-02T13:00:00.000Z", leagueName: "坦桑尼亚 - 坦桑尼亚足球超级联赛", leagueNameZh: "坦桑超", homeName: "Namungo FC", homeZh: "纳蒙戈", awayName: "Ihefu FC", awayZh: "伊赫夫" }),
      mkMatch({ id: "bf-13612325", kickoff: "2027-01-02T13:00:00.000Z", leagueName: "Tanzania Premier League", leagueNameZh: "坦桑超", homeName: "Namungo FC", awayName: "Singida Black Stars", market: sampleBook }),
      "Ihefu vs Singida Black Stars",
    ],
    [
      mkMatch({ id: "ls-1873782", kickoff: "2027-01-02T13:00:00.000Z", leagueName: "突尼斯 - Ligue I", leagueNameZh: "突尼斯超", homeName: "Etoile Metlaoui", homeZh: "迈特莱维", awayName: "PS Sakiet Eddaier", awayZh: "萨基特埃达耶" }),
      mkMatch({ id: "bf-13639685", kickoff: "2027-01-02T13:00:00.000Z", leagueName: "Tunisia League 1", leagueNameZh: "突尼斯超", homeName: "ES Metlaoui", awayName: "Progres Sakiet Eddaier", market: sampleBook }),
      "Etoile Metlaoui vs ES Metlaoui",
    ],
    [
      mkMatch({ id: "ls-1837162", kickoff: "2027-01-02T15:00:00.000Z", leagueName: "英格兰 - Isthmian Premier Division", leagueNameZh: "英依联", homeName: "Carshalton Athletic", homeZh: "卡斯汉顿", awayName: "Three Bridges", awayZh: "三桥" }),
      mkMatch({ id: "bf-12274817", kickoff: "2027-01-02T15:00:00.000Z", leagueName: "England Isthmian Premier Division", leagueNameZh: "英依联", homeName: "Carshalton Ath", awayName: "Three Bridges", market: sampleBook }),
      "Carshalton vs Carshalton Athletic",
    ],
    [
      mkMatch({ id: "ls-1887989", kickoff: "2027-01-02T15:00:00.000Z", leagueName: "英格兰 - Northern Premier League: Midlands", leagueNameZh: "英北超", homeName: "Nuneaton Borough", homeZh: "纳尼顿镇", awayName: "Sutton Coldfield Town", awayZh: "萨顿克德菲尔德" }),
      mkMatch({ id: "bf-13676295", kickoff: "2027-01-02T15:00:00.000Z", leagueName: "England Northern League Division One", leagueNameZh: "英北超", homeName: "Nuneaton Town", awayName: "Sutton Coldfield", market: sampleBook }),
      "Nuneaton Town vs Nuneaton Borough",
    ],
    [
      mkMatch({ id: "ls-1814580", kickoff: "2027-01-02T15:30:00.000Z", leagueName: "西班牙 - Primera Federacion - Group 2", leagueNameZh: "西甲联（第2组）", homeName: "Real Madrid Castilla", homeZh: "皇马卡斯蒂亚", awayName: "CE Europa", awayZh: "欧罗巴" }),
      mkMatch({ id: "bf-12280969", kickoff: "2027-01-02T15:30:00.000Z", leagueName: "Spain Primera Division RFEF Group 2", leagueNameZh: "西甲联（第2组）", homeName: "Real Madrid B", awayName: "CE Europa", market: sampleBook }),
      "Real Madrid Castilla vs Real Madrid B",
    ],
    [
      mkMatch({ id: "ls-1845730", kickoff: "2027-01-02T16:30:00.000Z", leagueName: "Saudi Pro League", leagueNameZh: "沙特联", homeName: "Al Qadsiah", homeZh: "卡迪西亚", awayName: "Al Khaleej", awayZh: "阿尔卡利杰赛哈特" }),
      mkMatch({ id: "bf-13658122", kickoff: "2027-01-02T16:30:00.000Z", leagueName: "Saudi Arabia Pro League", leagueNameZh: "沙特联", homeName: "Al Qadisiya Al Khubar", awayName: "Al Khaleej Saihat", market: sampleBook }),
      "Al Qadsiah FC vs Al Qadsiah",
    ],
  ];

  for (const [ls, other, label] of pairs) {
    const merged = await mergeBetsIntoBoard([ls], [other]);
    assert.equal(merged.length, 1, `Expected 1 merged row for ${label}, got ${merged.length}`);
    assert.equal(merged[0].id, ls.id, `Expected LiveScore id kept for ${label}`);
    assert.equal(merged[0].home.nameZh, ls.home.nameZh, `Expected LiveScore home nameZh kept for ${label}`);
    assert.ok(merged[0].market, `Expected market kept from whichever row has odds for ${label}`);
  }

  // Negative safety test: youth side playing at a DIFFERENT kickoff must NOT merge with senior team
  const senior = mkMatch({ id: "ls-sen1", kickoff: "2027-01-02T19:45:00.000Z", leagueName: "Italy Serie A", leagueNameZh: "意甲", homeName: "AC Milan", homeZh: "AC米兰", awayName: "Como", awayZh: "科莫" });
  const youth = mkMatch({ id: "bf-yth1", kickoff: "2027-01-02T12:00:00.000Z", leagueName: "Italy Campionato Primavera 1", leagueNameZh: "意青年", homeName: "AC Milan U20", awayName: "Como U20", market: sampleBook });
  const separate = await mergeBetsIntoBoard([senior], [youth]);
  assert.equal(separate.length, 2, "Youth and senior matches at different kickoffs must NOT merge");

  // 2. P1-2: Mistranslated leagues & team names
  assert.equal(polishLeagueName("西赛", "西班牙 - Primera Federacion - Group 2", "football"), "西甲联（第2组）");
  assert.equal(polishLeagueName("西超", "西班牙 - Primera Federacion - Group 1", "football"), "西甲联（第1组）");
  assert.equal(polishLeagueName("意赛", "意大利 - Campionato Primavera 1", "football"), "意青年");
  assert.equal(polishLeagueName("意赛", "意大利 - Serie C Grp. A", "football"), "意丙A组");
  assert.equal(polishLeagueName("意大利丙级联B组", "意大利 - Serie C Grp. B", "football"), "意丙B组");
  assert.equal(polishLeagueName("塞浦路斯赛", "塞浦路斯 - 2. Division", "football"), "塞浦路斯乙");
  assert.equal(polishLeagueName("Cyprus Division 2", "Cyprus Division 2", "football"), "塞浦路斯乙");
  assert.equal(polishLeagueName("英格兰北部联盟甲", "England Northern League Division One", "football"), "英北超");

  assert.equal(localizeTeamName("Cambridge City"), "剑桥城");
  assert.equal(localizeTeamName("TT TT II Ninh Binh U19"), "宁平二队 U19");
  assert.equal(localizeTeamName("9 Athletic FC"), "9号竞技");
  assert.equal(localizeTeamName("ASK Kouritenga"), "库里滕加");
  assert.equal(localizeTeamName("Trethomas Bluebirds AFC"), "特雷托马斯蓝鸟");

  // 3. 599 Feature: 5-way 赛果盘路 badges (0 BetsAPI calls)
  assert.equal(gradeResultAh(2, 0, -0.75), "赢");
  assert.equal(gradeResultAh(1, 0, -0.75), "赢半");
  assert.equal(gradeResultAh(1, 0, -1), "走");
  assert.equal(gradeResultAh(0, 0, -0.25), "输半");
  assert.equal(gradeResultAh(0, 1, -0.5), "输");

  assert.equal(gradeResultOu(3, 1, 2.5), "大");
  assert.equal(gradeResultOu(2, 1, 2.75), "大半");
  assert.equal(gradeResultOu(1, 1, 2), "走");
  assert.equal(gradeResultOu(1, 1, 2.25), "小半");
  assert.equal(gradeResultOu(0, 1, 2.5), "小");

  const finishedMatch = mkMatch({
    id: "ls-fin1", kickoff: "2027-01-02T05:00:00.000Z", leagueName: "EPL", leagueNameZh: "英超",
    homeName: "Brighton", awayName: "Arsenal", state: "post", homeScore: 2, awayScore: 1, market: sampleBook,
  });
  const badges = computeResultPanlu(finishedMatch);
  assert.deepEqual(badges, { ah: "赢半", ou: "大", ahLine: -0.75, ouLine: 2.5 });

  // No line -> null
  const noLineFin = mkMatch({
    id: "ls-fin2", kickoff: "2027-01-02T05:00:00.000Z", leagueName: "EPL", leagueNameZh: "英超",
    homeName: "Brighton", awayName: "Arsenal", state: "post", homeScore: 2, awayScore: 1, market: null,
  });
  assert.equal(computeResultPanlu(noLineFin), null);

  // Not finished -> null
  assert.equal(computeResultPanlu(pairs[0][1]), null);

  console.log("test-v2831 passed (13/13 duplicate pairs + leagues/names + 5-way 赛果盘路)");
}

run();

// v2.8.32 regressions (integrated from Origin d73dd18 + O(N) retainTrustedLive)
import { isHotMatch } from "../lib/heat";
import { reserveMarksAgree } from "../lib/fixture-match";
import { sameClubIdentity } from "../lib/history-side";
import { canonicalLeagueLabel } from "../lib/league-labels";
import { retainTrustedLive } from "../lib/live-progress";

assert.equal(canonicalLeagueLabel("西班牙 - LaLiga2"), "西乙");
assert.equal(canonicalLeagueLabel("Spanish LALIGA 2"), "西乙");
assert.equal(isHotMatch({
  leagueSlug: "ls:西班牙:LaLiga2",
  leagueName: "西班牙 - LaLiga2",
  leagueNameZh: "西乙",
  home: { name: "Girona", nameZh: "杰罗纳" },
  away: { name: "Sabadell", nameZh: "萨巴德尔" },
} as Match), false, "LaLiga2 must not be marked hot");
assert.equal(reserveMarksAgree("Real Sociedad B", "Real Sociedad II"), true);
assert.equal(reserveMarksAgree("Real Sociedad", "Real Sociedad B"), false);
assert.equal(sameClubIdentity({ name: "Man Utd", nameZh: "曼联" }, { name: "Manchester United", nameZh: "曼联" }), true);
assert.equal(sameClubIdentity({ name: "曼联", nameZh: "曼联" }, { name: "Manchester United", nameZh: "曼联" }), true);
assert.equal(localizeTeamName("Juventus Turin U20"), "尤文图斯 U20");
assert.equal(localizeTeamName("Inter Milano U20"), "国际米兰 U20");

const synthBoard = Array.from({ length: 460 }, (_, i) => mkMatch({ id: `ls-${i}`, homeName: `ClubH${i}`, homeZh: `主${i}`, awayName: `ClubA${i}`, awayZh: `客${i}`, kickoff: "2027-01-02T15:00:00.000Z", leagueName: "英格兰 - Premier League", leagueNameZh: "英超" }));
const tRet0 = performance.now();
const retainedBoard = retainTrustedLive(synthBoard, synthBoard);
const tRetMs = performance.now() - tRet0;
assert.equal(retainedBoard.length, 460);
assert.ok(tRetMs < 200, `retainTrustedLive too slow: ${tRetMs}ms`);
console.log(`v2.8.32 regressions passed (retainTrustedLive 460x460: ${Math.round(tRetMs)}ms)`);
