import "./offline-fetch";
import { parseBetsHistory } from "../lib/bets-history";
import { mergeBetsHistory } from "../lib/analysis";
import { betsBudgetAllows, classifyBetsRequest, resetBetsBudgetForTest, setBetsBudgetForTest } from "../lib/bets-client";
import { chooseHomologousAnalysis, h2hResultForHome, summarizeH2hByIdentity } from "../lib/history-side";
import type { HistoryMatch, Match, MatchAnalysis } from "../lib/types";
import { localizeMatchNames, localizeTeamName, rememberTeamNamePair } from "../lib/zh-names";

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
  id: "ls-1901349",
  betsEventId: "13424409",
  sport: "football",
  leagueId: "uae",
  leagueSlug: "uae",
  leagueName: "UAE Pro League",
  leagueNameZh: "阿联酋超",
  leagueColor: "#000",
  kickoff: "2026-12-29T10:00:00.000Z",
  kickoffTime: "18:00",
  singaporeDate: "2026-12-29",
  state: "in",
  statusText: "上半场",
  minute: "20'",
  clockSeconds: null,
  clockSyncedAt: null,
  timerRunning: true,
  period: 1,
  home: side("4774", "Sharjah Cultural Club", "沙迦"),
  away: side("4777", "Al-Nasr SC", "迪拜胜利"),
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

const invertedRow: HistoryMatch = {
  date: "2026-01-06",
  competition: "阿联酋超",
  homeZh: "纳萨",
  awayZh: "沙迦",
  homeScore: 2,
  awayScore: 4,
  homeId: "8801",
  awayId: "8802",
  homeName: "Al Nasr",
  awayName: "Sharjah",
};

check("opponent home with different display name is a home win", h2hResultForHome(invertedRow, match) === "胜", String(h2hResultForHome(invertedRow, match)));
check("unmatched names do not guess a badge", h2hResultForHome({
  ...invertedRow,
  homeId: "",
  awayId: "",
  homeName: "",
  awayName: "",
}, match) == null);

const summary = summarizeH2hByIdentity([
  invertedRow,
  { ...invertedRow, date: "2025-04-18", homeScore: 2, awayScore: 1 },
  { ...invertedRow, date: "2024-03-14", homeName: "Sharjah", awayName: "Al Nasr", homeZh: "沙迦", awayZh: "纳萨", homeScore: 2, awayScore: 2 },
], match);
check("identity summary counts home win", summary?.homeWins === 1, String(summary?.homeWins));
check("identity summary counts away win", summary?.awayWins === 1, String(summary?.awayWins));
check("identity summary counts draw", summary?.draws === 1, String(summary?.draws));

const parsed = parseBetsHistory({
  results: {
    h2h: [{
      league: { name: "UAE Pro League", cc: "ae" },
      home: { id: "8801", name: "Al Nasr" },
      away: { id: "8802", name: "Sharjah" },
      time: "1767657600",
      ss: "2-4",
    }],
    home: [],
    away: [{
      league: { name: "UAE Pro League", cc: "ae" },
      home: { id: "8801", name: "Al Nasr" },
      away: { id: "9900", name: "Al Fujairah" },
      time: "1767657600",
      ss: "3-1",
    }],
  },
}, match);
check("parsed h2h keeps english names", parsed?.h2h[0]?.homeName === "Al Nasr", parsed?.h2h[0]?.homeName || "");
check("parsed h2h display uses dubai victory", parsed?.h2h[0]?.homeZh === "迪拜胜利", parsed?.h2h[0]?.homeZh || "");
check("away form win stays win when club was home", parsed?.formAway?.results[0] === "胜", parsed?.formAway?.results[0] || "");

const named = localizeMatchNames({
  ...match,
  analysis: {
    standings: null,
    h2h: parsed?.h2h || [],
    h2hSummary: null,
    formHome: null,
    formAway: parsed?.formAway || null,
  } as MatchAnalysis,
});
check("header and h2h share dubai victory", named.away.nameZh === "迪拜胜利" && named.analysis?.h2h[0]?.homeZh === "迪拜胜利", `${named.away.nameZh}/${named.analysis?.h2h[0]?.homeZh}`);
check("aligned summary still home win", (named.analysis?.h2hSummary?.homeWins || 0) === 1, String(named.analysis?.h2hSummary?.homeWins));

rememberTeamNamePair("Custom Club FC", "记住俱乐部");
check("remembered name beats source chinese", localizeTeamName("Custom Club FC", "数据源名") === "记住俱乐部", localizeTeamName("Custom Club FC", "数据源名"));
check("dictionary beats source chinese", localizeTeamName("Sharjah Cultural Club", "沙迦文化") === "沙迦", localizeTeamName("Sharjah Cultural Club", "沙迦文化"));
check("uae al nasr maps to dubai victory", localizeTeamName("Al Nasr", "纳萨", "阿联酋超") === "迪拜胜利", localizeTeamName("Al Nasr", "纳萨", "阿联酋超"));
check("saudi al nassr stays riyadh victory", localizeTeamName("Al Nassr", "", "沙特联") === "利雅得胜利", localizeTeamName("Al Nassr", "", "沙特联"));
check("egypt al nasr is not dubai victory", localizeTeamName("Al Nasr", "开罗纳萨", "埃及超") === "开罗纳萨", localizeTeamName("Al Nasr", "开罗纳萨", "埃及超"));

const thin: MatchAnalysis = {
  standings: null,
  h2h: [invertedRow, invertedRow, invertedRow, invertedRow],
  h2hSummary: null,
  formHome: null,
  formAway: null,
};
const richHistory = {
  h2h: Array.from({ length: 10 }, (_, index) => ({ ...invertedRow, date: `2024-01-${String(index + 1).padStart(2, "0")}` })),
  formHome: null,
  formAway: null,
};
const chosen = chooseHomologousAnalysis(match, thin, richHistory);
check("richer same-source history wins", chosen?.h2h.length === 10, String(chosen?.h2h.length));
const kept = mergeBetsHistory(match, chosen, { h2h: thin.h2h, formHome: null, formAway: null });
check("thinner later source does not replace richer set", kept?.h2h.length === 10, String(kept?.h2h.length));

resetBetsBudgetForTest();
setBetsBudgetForTest({ remaining: 2000, limit: 3600, minuteCalls: 48 });
check("history still allowed at detail cutoff", betsBudgetAllows("history"));
check("detail blocked at 48", !betsBudgetAllows("detail"));
setBetsBudgetForTest({ remaining: 2000, limit: 3600, minuteCalls: 48, historyMinuteCalls: 3 });
check("history quota blocks fourth call", !betsBudgetAllows("history"));
setBetsBudgetForTest({ remaining: 2000, limit: 3600, minuteCalls: 50, historyMinuteCalls: 0 });
check("total minute cap still blocks history", !betsBudgetAllows("history"));
check("history path uses dedicated kind", classifyBetsRequest("/v1/event/history?event_id=9&qty=10") === "history");
resetBetsBudgetForTest();

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("ok v2.7.8 identity, names, stable history, and history quota");
process.exit(0);
