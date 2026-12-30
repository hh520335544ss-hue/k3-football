import "./offline-fetch";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mapBetsFootball } from "../lib/bets-football";
import { betsBudgetAllows, resetBetsBudgetForTest, setBetsBudgetForTest } from "../lib/bets-client";
import { ensureGoalEvents, resetLiveGoalsForTest } from "../lib/goal-fallback";
import { guardFootballBoard, holdPrematureLive } from "../lib/live-guard";
import { applyLiveTicks } from "../lib/live-ticks";
import { readStoredBook, rememberStoredBook, resetMarketStoreForTest } from "../lib/market-store";
import { localizeMatchNames, localizeTeamName } from "../lib/zh-names";
import type { MarketBook, Match, MatchEvent } from "../lib/types";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

function side(id: string, name: string, nameZh: string, score: number | null = null) {
  return { id, name, nameZh, shortName: name, abbr: name.slice(0, 3), logo: "", score, corners: null, yellow: 0, red: 0 };
}

function match(partial: Partial<Match> & Pick<Match, "id" | "home" | "away">): Match {
  return {
    leagueId: "x",
    leagueSlug: "x",
    leagueName: "League",
    leagueNameZh: "联赛",
    leagueColor: "#000",
    kickoff: new Date(Date.now() + 3 * 60_000).toISOString(),
    kickoffTime: "17:00",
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

function goal(minute: string, teamId: string, player: string, type: MatchEvent["type"] = "goal", unnamed = false): MatchEvent {
  return { minute, type, teamId, player, text: type === "penalty" ? "点球" : "进球", scoring: true, unnamed };
}

const gfc = localizeMatchNames(match({
  id: "bf-13666910",
  leagueName: "Egypt Second Division",
  leagueNameZh: "埃及乙",
  home: side("g", "G FC", "G FC"),
  away: side("n", "Nogoom FC", "Nogoom FC"),
}));
check("g fc keeps the club suffix", gfc.home.nameZh === "G FC", gfc.home.nameZh);

const restored = [
  "Altay U19",
  "Inegolspor U19",
  "Ankaragucu U19",
  "Erbil SC U21",
  "Kfar Saba 1928",
  "Al-Hilal Benghazi",
  "Sariyer U19",
].map((name) => [name, localizeTeamName(name)] as const);
check("ordinary names stay Chinese", restored.every(([, zh]) => /[\u4e00-\u9fff]/.test(zh)), restored.map(([name, zh]) => `${name}=${zh}`).join(" | "));
check("junk transliteration still falls back", localizeTeamName("Sektzia Nes Tziona U19") === "Sektzia Nes Tziona U19", localizeTeamName("Sektzia Nes Tziona U19"));

resetLiveGoalsForTest();
const penafiel = ensureGoalEvents(match({
  id: "ls-1816789",
  state: "post",
  statusText: "完场",
  home: side("3725", "Penafiel", "佩纳菲尔", 1),
  away: side("4154", "Amarante", "阿马兰特", 1),
  events: [
    goal("22'", "3725", "Max Svensson", "penalty"),
    goal("22'", "938", "双方进球", "goal", true),
    goal("38'", "4154", "Rúben Alves", "penalty"),
    goal("38'", "55285", "双方进球", "goal", true),
    goal("约45'", "4154", "客队进球", "goal", true),
  ],
}));
const penafielGoals = penafiel.events.filter((event) => event.scoring || event.type === "goal" || event.type === "penalty");
check("detail drops repeated penalty copies", penafielGoals.length === 2, penafielGoals.map((event) => `${event.minute} ${event.player}`).join(" | "));

resetLiveGoalsForTest();
const orient = ensureGoalEvents(match({
  id: "ls-1803136",
  state: "post",
  statusText: "完场",
  home: side("2749", "Leyton Orient", "莱顿东方", 1),
  away: side("2901", "Leicester", "莱斯特城", 1),
  events: [
    goal("46'", "2749", "Scarlett"),
    goal("47'", "3064", "戴恩•斯卡利特"),
    goal("90'", "2901", "Joseph"),
  ],
}));
const orientGoals = orient.events.filter((event) => event.scoring || event.type === "goal");
check("foreign duplicate within two minutes is dropped", orientGoals.length === 2 && orientGoals.some((event) => event.player === "Scarlett") && orientGoals.some((event) => event.player === "Joseph"), orientGoals.map((event) => event.player).join(","));

resetLiveGoalsForTest();
const derby = ensureGoalEvents(match({
  id: "ls-1802599",
  state: "post",
  statusText: "完场",
  home: side("2910", "Derby", "德比郡", 2),
  away: side("251", "Sheffield United", "谢菲尔德联", 2),
  events: [
    goal("44'", "2910", "Morris", "penalty"),
    goal("45'", "2910", "Salvesen"),
    goal("45+1'", "23477", "头球", "goal", true),
    goal("62'", "251", "Ayew"),
    goal("80'", "251", "Brereton Díaz"),
  ],
}));
const derbyGoals = derby.events.filter((event) => event.scoring || event.type === "goal" || event.type === "penalty");
check("different scorers one minute apart both stay", derbyGoals.some((event) => event.player === "Morris") && derbyGoals.some((event) => event.player === "Salvesen"), derbyGoals.map((event) => event.player).join(","));
check("unnamed header copy is dropped", derbyGoals.length === 4 && derbyGoals.every((event) => event.player !== "头球"), derbyGoals.map((event) => `${event.minute} ${event.player}`).join(" | "));

resetLiveGoalsForTest();
const capped = ensureGoalEvents(match({
  id: "cap",
  state: "post",
  statusText: "完场",
  home: side("h", "Home", "主队", 1),
  away: side("a", "Away", "客队", 0),
  events: [
    goal("10'", "h", "One"),
    goal("20'", "h", "Two"),
  ],
}));
check("goals per team stop at that team score", capped.events.filter((event) => event.scoring || event.type === "goal").length === 1, String(capped.events.length));

const early = holdPrematureLive(match({
  id: "ls-1843528",
  state: "in",
  statusText: "1'",
  minute: "1'",
  kickoff: new Date(Date.now() + 3 * 60_000).toISOString(),
  home: side("h", "Brisbane Roar FC", "昆士兰狮吼", 0),
  away: side("a", "Perth Glory", "珀斯光荣", 0),
}));
check("live minute before kickoff stays upcoming", early.state === "pre" && early.statusText === "未开" && early.home.score == null, `${early.state} ${early.statusText} ${early.home.score}`);

const kicked = holdPrematureLive(match({
  id: "ls-1843528",
  state: "in",
  statusText: "1'",
  minute: "1'",
  kickoff: new Date(Date.now() - 30_000).toISOString(),
  home: side("h", "Brisbane Roar FC", "昆士兰狮吼", 0),
  away: side("a", "Perth Glory", "珀斯光荣", 0),
}));
check("live is allowed inside the final minute", kicked.state === "in", kicked.state);

const scoredEarly = holdPrematureLive(match({
  id: "scored",
  state: "in",
  statusText: "1'",
  minute: "1'",
  kickoff: new Date(Date.now() + 3 * 60_000).toISOString(),
  home: side("h", "Home", "主队", 1),
  away: side("a", "Away", "客队", 0),
}));
check("a real score may go live before kickoff", scoredEarly.state === "in" && scoredEarly.home.score === 1, `${scoredEarly.state} ${scoredEarly.home.score}`);

const ticked = applyLiveTicks([
  match({
    id: "ls-1843528",
    state: "pre",
    kickoff: new Date(Date.now() + 3 * 60_000).toISOString(),
    home: side("h", "Brisbane Roar FC", "昆士兰狮吼"),
    away: side("a", "Perth Glory", "珀斯光荣"),
  }),
], [{
  id: "ls-1843528",
  homeName: "Brisbane Roar FC",
  awayName: "Perth Glory",
  homeScore: 0,
  awayScore: 0,
  minute: "1'",
  statusText: "1'",
  state: "in",
  homeYellow: 0,
  awayYellow: 0,
  homeRed: 0,
  awayRed: 0,
  homeCorners: null,
  awayCorners: null,
}]);
check("early live tick does not promote the fixture", ticked[0]?.state === "pre" && ticked[0]?.home.score == null, `${ticked[0]?.state} ${ticked[0]?.minute}`);

const mapped = mapBetsFootball({
  id: "12247115",
  time: String(Math.floor((Date.now() + 3 * 60_000) / 1000)),
  time_status: "1",
  ss: "0-0",
  home: { id: "1", name: "Brisbane Roar FC" },
  away: { id: "2", name: "Perth Glory" },
  league: { id: "1", name: "A-League" },
  timer: { tm: 1 },
});
check("betsapi live flag before kickoff stays upcoming", mapped?.state === "pre" && mapped.home.score == null, `${mapped?.state} ${mapped?.home.score}`);

const guarded = guardFootballBoard([earlyLive()], "2026-12-30");
check("board guard holds an early live row", guarded[0]?.state === "pre", guarded[0]?.state || "");

resetBetsBudgetForTest();
setBetsBudgetForTest({ remaining: 2000, limit: 3600, minuteCalls: 36 });
check("odds still allowed after the old 32 stop", betsBudgetAllows("odds") && betsBudgetAllows("corner"));
setBetsBudgetForTest({ remaining: 2000, limit: 3600, minuteCalls: 50 });
check("hard cap stays at 50", !betsBudgetAllows("odds") && !betsBudgetAllows("corner") && !betsBudgetAllows("live"));
resetBetsBudgetForTest();

const dir = mkdtempSync(join(tmpdir(), "k3-markets-"));
process.env.K3_MARKET_SQLITE = join(dir, "markets.sqlite");
resetMarketStoreForTest();
const book: MarketBook = {
  source: "bet365",
  sourceLabel: "bet365",
  provider: "bet365",
  ahOpen: { line: -0.5, leftEu: 1.9, rightEu: 1.9 },
  ahLive: { line: -0.5, leftEu: 1.9, rightEu: 1.9 },
  ouOpen: null,
  ouLive: null,
  mlOpen: null,
  mlLive: null,
  cornerOpen: { line: 9.5, leftEu: 1.85, rightEu: 1.95 },
  cornerLive: { line: 9.5, leftEu: 1.85, rightEu: 1.95 },
  cornerKind: "ou",
};
rememberStoredBook("12247115", book);
resetMarketStoreForTest();
const restoredBook = readStoredBook("12247115");
check("sqlite snapshot restores odds and corners", restoredBook?.ahLive?.line === -0.5 && restoredBook.cornerLive?.line === 9.5, JSON.stringify(restoredBook));

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("ok v2.8.4 coverage, goals, names, and early live");
process.exit(0);

function earlyLive(): Match {
  return match({
    id: "ls-1843528",
    state: "in",
    statusText: "1'",
    minute: "1'",
    kickoff: new Date(Date.now() + 3 * 60_000).toISOString(),
    home: side("h", "Brisbane Roar FC", "昆士兰狮吼", 0),
    away: side("a", "Perth Glory", "珀斯光荣", 0),
  });
}
