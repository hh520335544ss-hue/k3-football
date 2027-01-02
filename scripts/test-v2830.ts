import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { aliasTeamKey } from "../lib/fixture-alias";
import { guardFootballBoard } from "../lib/live-guard";
import {
  gradeAsianHandicap,
  gradeOverUnder,
  parsePastSummaryOdds,
  readCachedPastOdds,
  summarizeTeamPanlu,
  writeCachedPastOdds,
} from "../lib/panlu";
import type { HistoryMatch, Match } from "../lib/types";
import { localizeTeamName } from "../lib/zh-names";

function mkMatch(overrides: Partial<Match> & { id: string; homeName: string; awayName: string }): Match {
  const { id, homeName, awayName, ...rest } = overrides;
  return {
    id,
    sport: "football",
    leagueId: "test",
    leagueName: "Test League",
    leagueNameZh: "测试联赛",
    kickoff: "2027-01-02T15:00:00.000Z",
    leagueSlug: "",
    leagueColor: "#22c55e",
    kickoffTime: "23:00",
    singaporeDate: "2027-01-02",
    clockSeconds: null,
    period: 0,
    htHome: null,
    htAway: null,
    venue: "",
    events: [],
    stats: null,
    referenceLine: null,
    state: "pre",
    statusText: "未开赛",
    minute: "",
    home: {
      id: `${id}-h`,
      name: homeName,
      nameZh: localizeTeamName(homeName),
      shortName: homeName.slice(0, 3).toUpperCase(),
      abbr: homeName.slice(0, 3).toUpperCase(),
      logo: "",
      score: null,
      corners: null,
      yellow: 0,
      red: 0,
    },
    away: {
      id: `${id}-a`,
      name: awayName,
      nameZh: localizeTeamName(awayName),
      shortName: awayName.slice(0, 3).toUpperCase(),
      abbr: awayName.slice(0, 3).toUpperCase(),
      logo: "",
      score: null,
      corners: null,
      yellow: 0,
      red: 0,
    },
    ...rest,
  };
}

// 1. P1-1: Tanzanian Premier League club aliases unify Dodoma FC / Dodoma Jiji FC and Kitayosce / Tabora United / TRA United
assert.equal(aliasTeamKey("Dodoma FC"), aliasTeamKey("Dodoma Jiji FC"));
assert.equal(aliasTeamKey("多多马"), aliasTeamKey("多多马城FC"));
assert.equal(aliasTeamKey("Kitayosce FC"), aliasTeamKey("TRA United"));
assert.equal(aliasTeamKey("Tabora United"), aliasTeamKey("TRA United"));
assert.equal(aliasTeamKey("基塔约斯"), aliasTeamKey("塔博拉联"));

// 2. P2-1: LiveScore Postp. National League matches survive guardFootballBoard even when other clubs share 3-letter shortNames (HAR/BAR)
const nowMs = Date.parse("2027-01-02T02:00:00.000Z");
const hornchurch = mkMatch({
  id: "ls-1823708",
  homeName: "Hornchurch",
  awayName: "Hartlepool United",
  state: "other",
  statusText: "延期",
});
const forestGreen = mkMatch({
  id: "ls-1823707",
  homeName: "Forest Green Rovers",
  awayName: "Barrow",
  state: "other",
  statusText: "延期",
});
const harrogate = mkMatch({
  id: "ls-999001",
  homeName: "Harrogate Town",
  awayName: "Barton Rovers",
  state: "pre",
  statusText: "未开赛",
});
const guarded = guardFootballBoard([hornchurch, forestGreen, harrogate], "2027-01-02", "2027-01-02", nowMs);
assert.equal(guarded.some((m) => m.id === "ls-1823708" && m.statusText === "延期"), true, "Hornchurch v Hartlepool must stay");
assert.equal(guarded.some((m) => m.id === "ls-1823707" && m.statusText === "延期"), true, "Forest Green v Barrow must stay");

// 3. P2-2: Consistent Chinese localization for small-league English & half-English teams
assert.equal(localizeTeamName("MC Ouled Yaich U20"), "奥莱德亚伊什 U20");
assert.equal(localizeTeamName("Rahmatgonj MFS"), "拉赫马特冈杰");
assert.equal(localizeTeamName("Digenis Akritas Morphou FC"), "莫尔富迪根尼斯");
assert.equal(localizeTeamName("APEA Akrotiri"), "阿克罗蒂里");
assert.equal(localizeTeamName("CEA Setif Women"), "塞蒂夫女足");
assert.equal(localizeTeamName("URA"), "乌干达税务局");
assert.equal(localizeTeamName("UPDF FC"), "乌干达国防军");
assert.equal(localizeTeamName("IRB Sidi M'hamed Benali"), "西迪穆罕默德本阿里");
assert.equal(localizeTeamName("Emirates Club RAK"), "酋长俱乐部");
assert.equal(localizeTeamName("TRA United"), "塔博拉联");
assert.equal(localizeTeamName("Dodoma Jiji FC"), "多多马城");

// 4. Feature 5: 盘路 grading (home/away AH, quarter-ball, push, O/U) & missing-line omission
assert.equal(gradeAsianHandicap(2, 1, -0.5, true), "赢");
assert.equal(gradeAsianHandicap(2, 1, -0.5, false), "输");
assert.equal(gradeAsianHandicap(1, 0, -1, true), "走");
assert.equal(gradeAsianHandicap(0, 0, -0.25, true), "输");
assert.equal(gradeAsianHandicap(0, 0, -0.25, false), "赢");
assert.equal(gradeOverUnder(2, 1, 2.5), "大");
assert.equal(gradeOverUnder(1, 1, 2.5), "小");
assert.equal(gradeOverUnder(2, 0, 2), "走");

const parsedOdds = parsePastSummaryOdds({
  results: {
    Bet365: {
      odds: {
        kickoff: {
          "1_2": { handicap: "-0.75", home_od: "1.95", away_od: "1.90" },
          "1_3": { handicap: "2.5", over_od: "1.88", under_od: "1.98" },
        },
        end: {
          "1_2": { handicap: "0", home_od: "2.15", away_od: "1.72" },
          "1_3": { handicap: "3.5", over_od: "9.50", under_od: "1.06" },
        },
      },
    },
  },
});
assert.equal(parsedOdds.ahLine, -0.75);
assert.equal(parsedOdds.ouLine, 2.5);
assert.equal(parsedOdds.source, "Bet365");

const team = { id: "t1", name: "Brighton", nameZh: "布莱顿", shortName: "BHA", abbr: "BHA", logo: "", score: null, corners: null, yellow: 0, red: 0 };
const history: HistoryMatch[] = [
  { eventId: "e1", date: "2026-12-28", competition: "英超", homeId: "t1", awayId: "t2", homeName: "Brighton", awayName: "Arsenal", homeZh: "布莱顿", awayZh: "阿森纳", homeScore: 2, awayScore: 1, result: "胜" },
  { eventId: "e2", date: "2026-12-21", competition: "英超", homeId: "t3", awayId: "t1", homeName: "Chelsea", awayName: "Brighton", homeZh: "切尔西", awayZh: "布莱顿", homeScore: 1, awayScore: 1, result: "平" },
  { eventId: "e3", date: "2026-12-14", competition: "英超", homeId: "t1", awayId: "t4", homeName: "Brighton", awayName: "Everton", homeZh: "布莱顿", awayZh: "埃弗顿", homeScore: 0, awayScore: 0, result: "平" },
];
const oddsMap = new Map([
  ["e1", { ahLine: -0.5, ouLine: 2.5, source: "Bet365" }],
  ["e2", { ahLine: -0.5, ouLine: 2.5, source: "Bet365" }],
  // e3 intentionally has no line -> must be omitted, not guessed
  ["e3", { ahLine: null, ouLine: null, source: "" }],
]);
const summary = summarizeTeamPanlu(team, history, oddsMap);
assert.ok(summary);
assert.deepEqual(summary.ahChips, ["赢", "赢"]);
assert.deepEqual(summary.ouChips, ["大", "小"]);
assert.equal(summary.ahWinRate, 100);
assert.equal(summary.ouOverRate, 50);
assert.equal(summary.source, "Bet365");

// Verify SQLite roundtrip for panlu_odds in isolated temp dir
const dir = mkdtempSync(join(tmpdir(), "k3-panlu-test-"));
process.env.K3_MARKET_SQLITE = join(dir, "panlu.sqlite");
writeCachedPastOdds("9990001", { ahLine: -0.5, ouLine: 2.5, source: "Bet365" });
const cached = readCachedPastOdds("9990001");
assert.deepEqual(cached, { ahLine: -0.5, ouLine: 2.5, source: "Bet365" });
rmSync(dir, { recursive: true, force: true });

console.log("test-v2830 passed");
