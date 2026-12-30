import "./offline-fetch";
import { canonicalLeagueLabel } from "../lib/league-labels";
import { isHotMatch } from "../lib/heat";
import { progressCaption, progressMarks, progressNow } from "../lib/match-progress";
import { localizeMatchNames, localizeTeamName } from "../lib/zh-names";
import type { Match } from "../lib/types";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

function side(id: string, name: string, nameZh: string) {
  return { id, name, nameZh, shortName: name, abbr: name.slice(0, 3), logo: "", score: null, corners: null, yellow: 0, red: 0 };
}

function match(partial: Partial<Match> & Pick<Match, "id" | "home" | "away">): Match {
  return {
    leagueId: "x",
    leagueSlug: "x",
    leagueName: "League",
    leagueNameZh: "联赛",
    leagueColor: "#000",
    kickoff: "2026-12-30T12:00:00.000Z",
    kickoffTime: "20:00",
    singaporeDate: "2026-12-30",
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

const names: Array<[string, string]> = [
  ["PVF-CAND U19", "越南人民公安 U19"],
  ["PVF U19", "越南足球学院 U19"],
  ["SHB Da Nang FC U19", "岘港 U19"],
  ["Nutifood Academy U19", "纽蒂福足球学院 U19"],
  ["Dong Nai City U19", "同奈 U19"],
  ["Song Lam Nghe An U19", "宋兰义安 U19"],
  ["Southern District U22", "南区 U22"],
  ["Hong Kong FC U22", "港会 U22"],
  ["MOI Kompong Dewa FC", "内政部磅德瓦"],
  ["Coffee de Madrid SK U19", "马德里咖啡 U19"],
  ["Orange Sport FSI", "橙色体育"],
  ["FACT Ladies (W)", "法克特女足"],
  ["ESM Kolea", "科莱阿"],
  ["ASD Sanseverinese", "桑塞韦里内塞"],
  ["PFC Terdu", "特尔杜"],
  ["PWD Bamenda", "巴门达工程"],
  ["America RN", "纳塔尔美洲"],
  ["Serra Branca EC", "塞拉布兰卡"],
  ["ASC Police", "毛里塔尼亚警察"],
  ["FUS Rabat", "拉巴特联盟"],
  ["Desportiva Ferroviaria", "铁路体育"],
  ["CSE", "阿拉戈斯体育会"],
  ["Al Dhafra SCC", "迪哈夫拉"],
  ["Al Karkh", "卡尔赫"],
  ["Trefelin BGC", "查福连"],
  ["Kiryat Gat SC (W)", "基里亚特加特女足"],
  ["Beitar Tel Aviv Holon", "贝塔尔特拉维夫"],
  ["Correcaminos UAT", "塔毛利帕斯走鹃"],
  ["JKT Tanzania", "坦桑尼亚国民服务"],
  ["New Zealand Breakers", "新西兰破坏者"],
  ["Gladiators Trier", "特里尔"],
  ["CBS Ambassadors", "休斯敦圣经研究学院"],
  ["ASC Gendrim", "根德林"],
  ["ASC Snim", "斯尼姆"],
];
for (const [english, zh] of names) {
  const got = localizeTeamName(english);
  check(`name ${english}`, got === zh, got);
  check(`no latin ${english}`, !/[A-Za-z]{3,}/.test(got), got);
}

check("thai league cup label", canonicalLeagueLabel("Thailand League Cup") === "泰联杯", canonicalLeagueLabel("Thailand League Cup") || "");
check("america friendlies label", canonicalLeagueLabel("America Friendlies") === "美洲友谊赛", canonicalLeagueLabel("America Friendlies") || "");
check("uzbekistan first division label", canonicalLeagueLabel("Uzbekistan 1st Division") === "乌兹别克斯坦甲", canonicalLeagueLabel("Uzbekistan 1st Division") || "");
check("english league cup stays 联赛杯", canonicalLeagueLabel("English League Cup") === "联赛杯", canonicalLeagueLabel("English League Cup") || "");

const thai = localizeMatchNames(match({
  id: "thai-cup",
  leagueName: "Thailand League Cup",
  leagueNameZh: "联赛杯",
  home: side("h", "Nakhon Pathom", "大城PK"),
  away: side("a", "Ratchaburi", "拉查布里府"),
}));
check("thai cup is not english league cup", thai.leagueNameZh === "泰联杯", thai.leagueNameZh);
check("thai cup is not hot", !isHotMatch(thai), thai.leagueNameZh);

const englishCup = match({
  id: "eng-cup",
  leagueName: "Carabao Cup",
  leagueNameZh: "联赛杯",
  leagueSlug: "eng.league_cup",
  home: side("h2", "Fulham", "富勒姆"),
  away: side("a2", "Arsenal", "阿森纳"),
});
check("english league cup stays hot", isHotMatch(englishCup));

const live = match({
  id: "live-progress",
  state: "in",
  minute: "51",
  statusText: "51'",
  home: side("home", "Ha Tinh U19", "河静 U19"),
  away: side("away", "PVF-CAND U19", "越南人民公安 U19"),
  events: [
    { minute: "25'", type: "goal", teamId: "home", player: "A", text: "进球", scoring: true },
    { minute: "36'", type: "goal", teamId: "home", player: "B", text: "进球", scoring: true },
    { minute: "40'", type: "corner", teamId: "away", player: "", text: "角球", scoring: false },
  ],
});
check("progress uses live minute", progressNow(live) === 51, String(progressNow(live)));
check("progress marks only real goal and card events", progressMarks(live).map((mark) => mark.minute).join(",") === "25,36", progressMarks(live).map((mark) => mark.label).join(","));
check("pre match progress stays unstarted", progressCaption(match({ id: "pre", home: side("h", "A", "甲"), away: side("a", "B", "乙") })) === "未开赛");
check("pre match has no invented marks", progressMarks(match({ id: "pre2", home: side("h", "A", "甲"), away: side("a", "B", "乙") })).length === 0);

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("ok v2.8.1 names, thai cup, and match progress");
process.exit(0);
