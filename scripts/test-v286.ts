import "./offline-fetch";
import { cachedTeamNameZh, localizeMatchNames, localizeTeamName, rememberTeamNamePair } from "../lib/zh-names";
import type { Match } from "../lib/types";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

const names: Array<[string, string, string]> = [
  ["Pulau Pinang", "槟城尤", "槟城"],
  ["Pulau Pinang FC", "槟城尤", "槟城"],
  ["Penang", "槟城尤", "槟城"],
  ["Penang FC", "", "槟城"],
  ["Penang FA", "槟城尤", "槟城"],
  ["Maleyat Kafr El Zayat", "", "玛列亚特"],
  ["Maleyat Kafr El Zayat", "Maleyat Kafr El Zayat", "玛列亚特"],
  ["Maleyeit Kafr El Zayiat", "马里耶特(卡弗尔阿尔萨伊阿特)", "玛列亚特"],
  ["Asyut Petroleum", "艾斯尤特石油", "艾斯尤特石油"],
  ["G FC", "", "G FC"],
];
for (const [english, chinese, expected] of names) {
  const got = localizeTeamName(english, chinese);
  check(`name ${english} / ${chinese || "-"}`, got === expected, got);
}

rememberTeamNamePair("Pulau Pinang", "槟城尤");
check("bad penang source is not cached", cachedTeamNameZh("Pulau Pinang") !== "槟城尤", cachedTeamNameZh("Pulau Pinang"));
check("dictionary still wins after a bad pair", localizeTeamName("Pulau Pinang", "槟城尤") === "槟城", localizeTeamName("Pulau Pinang", "槟城尤"));

const named = localizeMatchNames({
  id: "ls-1914229",
  sport: "football",
  leagueId: "malaysia",
  leagueSlug: "malaysia",
  leagueName: "Super League",
  leagueNameZh: "马来西亚超级联赛",
  leagueColor: "#000",
  kickoff: "2026-12-30T12:15:00.000Z",
  kickoffTime: "20:15",
  singaporeDate: "2026-12-30",
  state: "in",
  statusText: "27'",
  minute: "27'",
  clockSeconds: null,
  clockSyncedAt: null,
  timerRunning: true,
  period: 1,
  home: { id: "8753", name: "Kuching City FC", nameZh: "Kuching City FC", shortName: "KUC", abbr: "KUC", logo: "", score: 0, corners: null, yellow: 0, red: 0 },
  away: { id: "11542", name: "Pulau Pinang", nameZh: "槟城尤", shortName: "PUL", abbr: "PUL", logo: "", score: 0, corners: null, yellow: 0, red: 0 },
  htHome: null,
  htAway: null,
  venue: "",
  events: [],
  stats: null,
  referenceLine: null,
} as Match);
check("kuching stays 古晋城", named.home.nameZh === "古晋城", named.home.nameZh);
check("pulau pinang drops the stray 尤", named.away.nameZh === "槟城", named.away.nameZh);

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("ok v2.8.6 names");
process.exit(0);
