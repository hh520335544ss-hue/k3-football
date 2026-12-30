import "./offline-fetch";
import { arrangeInstantList, compareHomeFeed, dailyHotLabels } from "../lib/heat";
import { standingsSlugForMatch } from "../lib/leagues";
import { localizeTeamName } from "../lib/zh-names";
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

check("jordan u20 uses country dictionary", localizeTeamName("Jordan U20", "乔尔丹 U20") === "约旦 U20", localizeTeamName("Jordan U20", "乔尔丹 U20"));
check("lebanon u20 uses country dictionary", localizeTeamName("Lebanon U20", "莱班翁 U20") === "黎巴嫩 U20", localizeTeamName("Lebanon U20", "莱班翁 U20"));
check("turkey youth national team", localizeTeamName("Turkey U19") === "土耳其 U19", localizeTeamName("Turkey U19"));
check("nutifood keeps academy name", localizeTeamName("Nutifood Academy U19") === "纽蒂福足球学院 U19", localizeTeamName("Nutifood Academy U19"));
check("unknown academy stays english", localizeTeamName("Example Academy U19") === "Example Academy U19", localizeTeamName("Example Academy U19"));
check("istanbulspor", localizeTeamName("Istanbulspor AS U19") === "伊斯坦布尔体育 U19", localizeTeamName("Istanbulspor AS U19"));
check("beyoglu", localizeTeamName("Beyoglu Yeni Carsi FK U19") === "贝伊奥卢耶尼卡西 U19", localizeTeamName("Beyoglu Yeni Carsi FK U19"));
check("coffee madrid is chinese", localizeTeamName("Coffee de Madrid SK U19") === "马德里咖啡 U19", localizeTeamName("Coffee de Madrid SK U19"));
check("as armee", localizeTeamName("AS Armee") === "国家军队", localizeTeamName("AS Armee"));
check("morvant", localizeTeamName("Morvant Caledonia Utd") === "莫尔万特喀里多尼亚联", localizeTeamName("Morvant Caledonia Utd"));
check("queens park curly apostrophe", localizeTeamName("Queen’s Park CC") === "女王公园CC", localizeTeamName("Queen’s Park CC"));

const live = match({
  id: "live-1",
  state: "in",
  leagueNameZh: "特立尼达和多巴哥超",
  leagueName: "Trinidad Premier League",
  kickoff: "2026-12-30T00:00:00.000Z",
  home: side("h1", "Cunupia FC", "库努皮亚FC"),
  away: side("a1", "Club Sando", "桑多"),
});
const epl = match({
  id: "epl-1",
  leagueNameZh: "英超",
  leagueName: "英格兰 - Premier League",
  leagueSlug: "ls:英格兰:Premier League",
  kickoff: "2026-12-30T19:30:00.000Z",
  kickoffTime: "03:30",
  singaporeDate: "2026-12-31",
  home: side("h2", "Fulham", "富勒姆"),
  away: side("a2", "Arsenal", "阿森纳"),
});
const finished = match({
  id: "epl-post",
  state: "post",
  leagueNameZh: "英超",
  leagueName: "英格兰 - Premier League",
  kickoff: "2026-12-29T19:30:00.000Z",
  kickoffTime: "03:30",
  singaporeDate: "2026-12-30",
  home: side("h3", "Tottenham", "热刺"),
  away: side("a3", "Brighton", "布莱顿"),
});
const minor = match({
  id: "minor-1",
  leagueNameZh: "越南U19",
  leagueName: "Vietnam U19",
  kickoff: "2026-12-30T08:00:00.000Z",
  home: side("h4", "Ha Tinh U19", "河静 U19"),
    away: side("a4", "Nutifood Academy U19", "纽蒂福足球学院 U19"),
});

const instant = arrangeInstantList([minor, finished, epl, live], [], true);
check("instant puts live before upcoming hot", instant[0]?.id === "live-1" && instant[1]?.id === "epl-1", instant.map((row) => row.id).join(","));
check("home puts live before upcoming hot", compareHomeFeed(live, epl, true) < 0 && compareHomeFeed(epl, finished, true) < 0);

const labels = dailyHotLabels([
  finished,
  epl,
  match({
    id: "epl-2",
    leagueNameZh: "英超",
    leagueName: "Premier League",
    kickoff: "2026-12-30T20:15:00.000Z",
    kickoffTime: "04:15",
    singaporeDate: "2026-12-31",
    home: side("h5", "Aston Villa", "阿斯顿维拉"),
    away: side("a5", "Liverpool", "利物浦"),
  }),
]);
check("early kickoff keeps matchday index", labels.get("epl-1") === "周三001" || Boolean(labels.get("epl-1")?.endsWith("001")), labels.get("epl-1") || "");
check("premier league maps to standings slug", standingsSlugForMatch(epl) === "eng.1", standingsSlugForMatch(epl));
check("youth league has no standings slug", standingsSlugForMatch(minor) === "");

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("ok v2.8.0 names, hot order, and standings slug");
process.exit(0);
