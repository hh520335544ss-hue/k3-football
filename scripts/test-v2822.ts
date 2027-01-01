import { arrangeInstantList, compareHomeFeed, dailyHotLabels, isHotMatch } from "../lib/heat";
import { kickoffCountdown } from "../lib/kickoff-countdown";
import { canonicalLeagueLabel } from "../lib/league-labels";
import { localizeMatchNames, localizeTeamName } from "../lib/zh-names";
import { monogram } from "../components/SportArt";
import type { Match } from "../lib/types";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

function side(name: string, nameZh: string): Match["home"] {
  return { id: name, name, nameZh, shortName: nameZh, abbr: name.slice(0, 3), logo: "", score: null, corners: null, yellow: 0, red: 0 };
}

function match(partial: Partial<Match> & Pick<Match, "id">): Match {
  return {
    sport: "football",
    leagueId: "jpn",
    leagueSlug: "ls:日本:天皇杯",
    leagueName: "日本 - 天皇杯",
    leagueNameZh: "天皇杯",
    leagueColor: "#bc002d",
    kickoff: "2027-01-01T04:45:00.000Z",
    kickoffTime: "12:45",
    singaporeDate: "2027-01-01",
    state: "pre",
    statusText: "未开",
    minute: "",
    clockSeconds: null,
    clockSyncedAt: Date.parse("2027-01-01T00:40:00.000Z"),
    timerRunning: false,
    period: 0,
    home: side("Kashima Antlers", "鹿岛鹿角"),
    away: side("Gamba Osaka", "大阪飞脚"),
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

check("Nouakchott Academie uses the published Chinese club name", localizeTeamName("Nouakchott Academie") === "努瓦克肖特学院", localizeTeamName("Nouakchott Academie"));
check("Nouakchott Academy spelling maps to the same club", localizeTeamName("Nouakchott Academy") === "努瓦克肖特学院", localizeTeamName("Nouakchott Academy"));
check("Mapinduzi Cup label", canonicalLeagueLabel("Zanzibar Mapinduzi Cup") === "桑给巴尔革命杯", canonicalLeagueLabel("Zanzibar Mapinduzi Cup") || "");

const named = localizeMatchNames(match({
  id: "bf-13671333",
  leagueSlug: "mau.1",
  leagueName: "Mauritania Division 1",
  leagueNameZh: "毛里塔联",
  home: side("Nouakchott Academie", "Nouakchott Academie"),
  away: side("AS Douanes Nouakchott", "努瓦克肖特海关"),
}));
check("board row localizes Nouakchott Academie", named.home.nameZh === "努瓦克肖特学院", named.home.nameZh);

const cupNamed = localizeMatchNames(match({
  id: "bf-13672753",
  leagueSlug: "zan.cup",
  leagueName: "Zanzibar Mapinduzi Cup",
  leagueNameZh: "Zanzibar Mapinduzi Cup",
  home: side("Mlandege", "姆兰德热"),
  away: side("Mashujaa", "马舒贾阿"),
}));
check("board row localizes Zanzibar Mapinduzi Cup", cupNamed.leagueNameZh === "桑给巴尔革命杯", cupNamed.leagueNameZh);

const final = match({ id: "ls-1935557" });
check("Emperor Cup final is hot", isHotMatch(final));
check("Emperor Cup English label is hot", isHotMatch(match({
  id: "ls-1935557-en",
  leagueSlug: "jpn.emperors_cup",
  leagueName: "Emperor's Cup",
  leagueNameZh: "Emperor's Cup",
})));
check("women emperor cup stays outside the hot tier", !isHotMatch(match({
  id: "women-cup",
  leagueName: "Emperor Cup Women",
  leagueNameZh: "天皇杯女足",
})));

const aleague = match({
  id: "ls-1843534",
  leagueSlug: "aus.1",
  leagueName: "A-League",
  leagueNameZh: "澳超",
  kickoff: "2027-01-01T04:00:00.000Z",
  kickoffTime: "12:00",
  home: side("Auckland", "奥克兰"),
  away: side("Adelaide United", "阿德莱德联"),
});
const championship = match({
  id: "ls-1802616",
  leagueSlug: "eng.2",
  leagueName: "Championship",
  leagueNameZh: "英冠",
  kickoff: "2027-01-01T12:30:00.000Z",
  kickoffTime: "20:30",
  home: side("Millwall", "米尔沃尔"),
  away: side("Wolves", "狼队"),
});
const homeOrder = [aleague, championship, final].sort((a, b) => compareHomeFeed(a, b, true));
check("Emperor Cup final ranks first among upcoming hot matches", homeOrder[0]?.id === "ls-1935557", homeOrder.map((row) => row.id).join(","));
const instant = arrangeInstantList([aleague, championship, final], [], false);
check("instant list puts the Emperor Cup final first among upcoming", instant[0]?.id === "ls-1935557", instant.map((row) => row.id).join(","));
const labels = dailyHotLabels([aleague, championship, final]);
check("Emperor Cup final gets a daily sequence label", Boolean(labels.get("ls-1935557")), labels.get("ls-1935557") || "");

check("countdown uses the published kickoff", kickoffCountdown("2027-01-01T04:45:00.000Z", Date.parse("2027-01-01T00:40:00.000Z")) === "4小时5分后开赛", kickoffCountdown("2027-01-01T04:45:00.000Z", Date.parse("2027-01-01T00:40:00.000Z")));
check("missing kickoff does not invent a countdown", kickoffCountdown("") === "暂无数据");
check("crestless club falls back to the first character", monogram("努瓦克肖特学院") === "努" && monogram("巴特纳恩") === "巴");

if (failed) {
  console.error(`failed ${failed}`);
  process.exit(1);
}
console.log("ok v2.8.22 names, Emperor Cup heat, countdown, and crest monogram");
