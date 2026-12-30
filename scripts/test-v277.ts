import "./offline-fetch";
import { parseBetsHistory } from "../lib/bets-history";
import { sameHistoryClub } from "../lib/analysis";
import { betsLeagueZh } from "../lib/bets-football";
import { localizeTeamName, rememberTeamNamePair } from "../lib/zh-names";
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

const match = {
  id: "bf-219465",
  betsEventId: "219465",
  sport: "football",
  leagueId: "849",
  leagueSlug: "849",
  leagueName: "China Super League",
  leagueNameZh: "中超",
  leagueColor: "#000",
  kickoff: "2026-12-29T10:00:00.000Z",
  kickoffTime: "18:00",
  singaporeDate: "2026-12-29",
  state: "pre",
  statusText: "未开",
  minute: "",
  clockSeconds: null,
  clockSyncedAt: null,
  timerRunning: false,
  period: 0,
  home: side("10121", "Liaoning Hongyun", "辽宁宏运"),
  away: side("43806", "Guangzhou R&F", "广州富力"),
  htHome: null,
  htAway: null,
  venue: "",
  events: [],
  stats: null,
  corners: null,
  yellowCards: { home: 0, away: 0 },
  redCards: { home: 0, away: 0 },
  referenceLine: null,
} as Match;

const sample = {
  success: 1,
  results: {
    h2h: [{
      id: "199439",
      league: { id: "849", name: "China Super League", cc: "cn" },
      home: { id: "10121", name: "Liaoning Hongyun" },
      away: { id: "43806", name: "Guangzhou R&F" },
      time: "1466924400",
      ss: "3-1",
    }],
    home: [{
      id: "199690",
      league: { id: "849", name: "China Super League", cc: "cn" },
      home: { id: "11377", name: "Changchun Yatai" },
      away: { id: "10121", name: "Liaoning Hongyun" },
      time: "1491721200",
      ss: "1-1",
    }],
    away: [{
      id: "188727",
      league: { id: "849", name: "China Super League", cc: "cn" },
      home: { id: "43806", name: "Guangzhou R&F" },
      away: { id: "10121", name: "Liaoning Hongyun" },
      time: "1491118200",
      ss: "3-1",
    }],
  },
};

const parsed = parseBetsHistory(sample, match);
check("history parsed", Boolean(parsed));
check("h2h count", parsed?.h2h.length === 1, String(parsed?.h2h.length));
check("h2h score", parsed?.h2h[0]?.homeScore === 3 && parsed?.h2h[0]?.awayScore === 1);
check("h2h league chinese", parsed?.h2h[0]?.competition === "中超", parsed?.h2h[0]?.competition || "");
check("h2h home chinese", /[\u4e00-\u9fff]/.test(parsed?.h2h[0]?.homeZh || ""), parsed?.h2h[0]?.homeZh || "");
check("h2h away chinese", /[\u4e00-\u9fff]/.test(parsed?.h2h[0]?.awayZh || ""), parsed?.h2h[0]?.awayZh || "");
check("home form result draw", parsed?.formHome?.results[0] === "平", parsed?.formHome?.results[0] || "");
check("away form result win", parsed?.formAway?.results[0] === "胜", parsed?.formAway?.results[0] || "");
check("empty history stays empty", parseBetsHistory({ results: { h2h: [], home: [], away: [] } }, match) == null);
check("league helper chinese", betsLeagueZh("China Super League", "", "cn") === "中超", betsLeagueZh("China Super League", "", "cn"));
check("unknown league stays chinese fallback", betsLeagueZh("Totally Unknown Invitational", "", "") === "近期赛事", betsLeagueZh("Totally Unknown Invitational", "", ""));
check("esteghlal clubs stay distinct", !sameHistoryClub(
  { id: "1", name: "Esteghlal", nameZh: "埃斯特拉尔" },
  { id: "2", name: "Esteghlal Khuzestan", nameZh: "胡泽斯坦独立" },
));
check("same club still matches", sameHistoryClub(
  { id: "10121", name: "Liaoning Hongyun", nameZh: "辽宁宏运" },
  { id: "10121", name: "Liaoning Hongyun", nameZh: "辽宁宏运" },
));
check("generic suffix still matches", sameHistoryClub(
  { name: "Sharjah", nameZh: "沙迦" },
  { name: "Sharjah FC", nameZh: "沙迦" },
));
rememberTeamNamePair("Al-Nasr SC", "迪拜胜利");
check("egypt source chinese stays cairo nasr", localizeTeamName("Al Nasr", "开罗纳萨", "埃及超") === "开罗纳萨", localizeTeamName("Al Nasr", "开罗纳萨", "埃及超"));
check("remembered club name beats dictionary", localizeTeamName("Sharjah Cultural Club") === "沙迦", localizeTeamName("Sharjah Cultural Club"));

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("ok v2.7.7 history parse, chinese labels, and club match");
process.exit(0);
