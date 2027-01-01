import { halfScoreLabel, halfScoreReady } from "../lib/catalog";
import { localizeTeamName } from "../lib/zh-names";
import type { Match } from "../lib/types";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

const names: Array<[string, string, string?]> = [
  ["Maccabi Kiryat Ata Bialik", "撒冷马比卡"],
  ["Maccabi Kiryat Ata Bialik", "撒冷马比卡", "阿塔市B队亚利克马卡比"],
  ["USM Khenchela U20", "汉舍莱 U20"],
  ["USM Khenchela U20", "汉舍莱 U20", "USM Khenchela U20"],
  ["Hapoel Hod Hasharon", "霍德沙龙夏普尔"],
  ["Hapoel Hod Hasharon", "霍德沙龙夏普尔", "夏普尔 Hod 哈萨隆"],
  ["Homs Al Fidaa SC", "霍姆斯艾菲达"],
  ["Al Taliya SC", "塔利亚"],
  ["Nawair SC", "纽维尔"],
  ["Weg Taif SC", "塔伊夫维吉"],
  ["Doqarah FC U21", "多卡拉 U21"],
  ["Ramtha SC U21", "连姆沙 U21"],
  ["Al Mesaimeer SC", "米萨梅尔"],
  ["Dubai United II", "迪拜联II队"],
  ["Qatar SC Reserves", "卡塔尔体育后备队"],
  ["AS Pompier", "庞皮尔"],
  ["Mashujaa FC", "马舒贾"],
  ["SA Setif U20", "塞蒂夫 U20"],
  ["US Chaouia U20", "沙维雅 U20"],
  ["RC Kouba U20", "寇巴 U20"],
  ["CA Batna U20", "巴特纳 U20"],
  ["Manchester Basketball", "曼彻斯特篮球"],
  ["Southern Indiana Screaming Eagles", "南印第安纳大学"],
  ["Park University Buccaneers", "帕克大学"],
  ["Seoul Knights", "首尔SK骑士"],
  ["Auckland FC", "奥克兰FC"],
  ["WA Mostaganem U20", "WA穆斯塔加奈姆 U20"],
];

for (const [english, expected, chinese] of names) {
  const got = localizeTeamName(english, chinese || "");
  check(`${english} -> ${expected}`, got === expected, `got ${got}`);
}

function halfMatch(partial: Partial<Match>): Match {
  return {
    id: "ht",
    sport: "football",
    leagueId: "isr",
    leagueSlug: "isr.2",
    leagueName: "Liga Alef",
    leagueNameZh: "以色列乙",
    leagueColor: "#111",
    kickoff: "2027-01-01T11:00:00.000Z",
    kickoffTime: "19:00",
    singaporeDate: "2027-01-01",
    state: "in",
    statusText: "10'",
    minute: "10'",
    clockSeconds: null,
    clockSyncedAt: Date.now(),
    timerRunning: true,
    period: 1,
    home: { id: "h", name: "Home", nameZh: "主队", shortName: "主", abbr: "HOM", logo: "", score: 0, corners: null, yellow: 0, red: 0 },
    away: { id: "a", name: "Away", nameZh: "客队", shortName: "客", abbr: "AWY", logo: "", score: 0, corners: null, yellow: 0, red: 0 },
    htHome: 0,
    htAway: 0,
    ...partial,
  } as Match;
}

check("first half hides a premature 0-0 half score", halfScoreLabel(halfMatch({})) === "", halfScoreLabel(halfMatch({})));
check("half time shows the real half score", halfScoreLabel(halfMatch({ statusText: "中场", minute: "HT", period: 1, htHome: 1, htAway: 0 })) === "半场 1-0");
check("second half shows the real half score", halfScoreReady(halfMatch({ statusText: "81'", minute: "81'", period: 2, htHome: 0, htAway: 1 })));
check("full time shows the real half score", halfScoreLabel(halfMatch({ state: "post", statusText: "完场", minute: "", period: 2, htHome: 1, htAway: 1 })) === "半场 1-1");
check("missing half score stays hidden", halfScoreLabel(halfMatch({ state: "post", statusText: "完场", period: 2, htHome: null, htAway: null })) === "");
check("basketball does not invent a half score", halfScoreLabel(halfMatch({ sport: "basketball", state: "post", statusText: "完场", period: 4, htHome: 40, htAway: 38 })) === "");

if (failed) {
  console.error(`failed ${failed}`);
  process.exit(1);
}
console.log("ok v2.8.26 Chinese club names and real half-time scores");
