import "./offline-fetch";
import { commentaryLine, buildTimeline } from "../lib/commentary";
import { unnamedEventAction } from "../lib/finish";
import { ensureGoalEvents } from "../lib/goal-fallback";
import { latestKeyEvent } from "../lib/match-visual";
import { localizeMatchNames, localizeTeamName } from "../lib/zh-names";
import type { Match } from "../lib/types";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

check("u20 space", localizeTeamName("MCB Oued Sly U20") === "MCB韦德西利 U20", localizeTeamName("MCB Oued Sly U20"));
check("meftah space", localizeTeamName("WB Meftah U20") === "WB梅夫塔 U20", localizeTeamName("WB Meftah U20"));
check("fodda", localizeTeamName("ORB Oued Fodda U20") === "ORB韦德福达 U20", localizeTeamName("ORB Oued Fodda U20"));
check("mostaganem", localizeTeamName("WA Mostaganem") === "WA穆斯塔加奈姆", localizeTeamName("WA Mostaganem"));
check("hercilio", localizeTeamName("Hercílio Luz") === "埃西利奥卢斯", localizeTeamName("Hercílio Luz"));
check("bashundhara stable", localizeTeamName("Bashundhara Kings", "巴舒恩德哈拉基恩格斯") === "巴顺达拉国王", localizeTeamName("Bashundhara Kings", "巴舒恩德哈拉基恩格斯"));
check("mumbai dictionary", localizeTeamName("Mumbai Soccer Prodigies") === "孟买足球神童", localizeTeamName("Mumbai Soccer Prodigies"));

const detail = localizeMatchNames({
  leagueName: "Mumbai Elite",
  leagueNameZh: "印度孟买精英联",
  home: { name: "Mumbai Port Trust", nameZh: "Mumbai Port Trust" },
  away: { name: "Mumbai Soccer Prodigies", nameZh: "Mumbai Soccer Prodigies" },
});
check("detail away zh", detail.away.nameZh === "孟买足球神童", detail.away.nameZh);

check("action goal", unnamedEventAction("goal") === "进球");

const match = {
  id: "bf-13661817",
  home: { id: "h", name: "Northern United FC", nameZh: "北方联FC", score: 1 },
  away: { id: "a", name: "Friends United", nameZh: "友联", score: 1 },
  events: [{
    minute: "90+5'",
    type: "goal",
    teamId: "h",
    player: "主队进球",
    text: "进球",
    scoring: true,
    unnamed: true,
  }],
} as unknown as Match;

const line = commentaryLine(match, match.events[0], 1, 1);
check("commentary no glued fallback", !line.includes("主队进球") && line.includes("北方联FC") && line.includes("进球"), line);
const timeline = buildTimeline(match, []);
const goal = timeline.find((item) => item.kind === "goal");
check("timeline title", goal?.title === "进球", goal?.title || "");
check("timeline team", goal?.teamName === "北方联FC", goal?.teamName || "");

const placeholder = ensureGoalEvents({
  id: "bf-13663364",
  state: "post",
  minute: "",
  statusText: "完场",
  home: { id: "h", name: "Simba", nameZh: "辛巴体育", score: 4 },
  away: { id: "a", name: "Cosmopolitan", nameZh: "科斯莫波利坦", score: 0 },
  events: [],
} as unknown as Match);
check("placeholder count", placeholder.events.length === 4, String(placeholder.events.length));
check("placeholder no 90", placeholder.events.every((event) => event.minute === "" && event.text === "进球（时间未公布）"), JSON.stringify(placeholder.events[0]));
const placeholderLine = commentaryLine(placeholder, placeholder.events[0], 4, 0);
check("placeholder commentary", placeholderLine.includes("进球（时间未公布）") && !placeholderLine.includes("第90分钟"), placeholderLine);
const placeholderTimeline = buildTimeline(placeholder, []).find((item) => item.kind === "goal");
check("placeholder timeline", placeholderTimeline?.title === "进球（时间未公布）" && placeholderTimeline.minute === "—", `${placeholderTimeline?.title} ${placeholderTimeline?.minute}`);
check("placeholder not latest", latestKeyEvent(placeholder) == null, latestKeyEvent(placeholder)?.minute || "none");

const translated: Array<[string, string]> = [
  ["CFCI", "孟买CFCI"],
  ["ES Ben Aknoun U20", "本阿克农 U20"],
  ["KCCA", "坎帕拉议会"],
  ["GC Mascara", "马斯卡拉"],
  ["JSM Tiaret", "蒂亚雷特"],
  ["NRB Teleghma", "特莱格马"],
  ["CR Beni Thour", "贝尼图尔"],
  ["Operário MS", "奥佩拉里奥MS"],
  ["AS Camberene", "坎贝伦"],
  ["AS Nordia Jerusalem U19", "耶路撒冷诺迪亚 U19"],
  ["SKAF Khemis Miliana U20", "海米斯米利亚纳 U20"],
  ["JS Omrane", "奥姆兰"],
];
for (const [english, zh] of translated) {
  const got = localizeTeamName(english);
  check(`name ${english}`, got === zh, got);
}

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("ok v2.7.3 names and timeline");
process.exit(0);
