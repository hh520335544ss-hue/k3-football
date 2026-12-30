import "./offline-fetch";
import { mergeBetsIntoBoard, settleLiveMatch } from "../lib/bets-football";
import { monogram } from "../components/SportArt";
import {
  capMinuteToKickoff,
  kickoffImpliedMinute,
  pickElapsedMinute,
  settleFootballClock,
} from "../lib/football-clock";
import { liveMinuteLabel } from "../lib/live-clock";
import { applyLiveTicks } from "../lib/live-ticks";
import { preserveMatchProgress } from "../lib/live-progress";
import { localizeTeamName } from "../lib/zh-names";
import type { LiveTick, Match } from "../lib/types";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

function side(id: string, name: string, nameZh: string, score: number | null = 0) {
  return { id, name, nameZh, shortName: name, abbr: name.slice(0, 3), logo: "", score, corners: null, yellow: 0, red: 0 };
}

function match(partial: Partial<Match> & Pick<Match, "id" | "home" | "away">): Match {
  return {
    leagueId: "x",
    leagueSlug: "x",
    leagueName: "League",
    leagueNameZh: "联赛",
    leagueColor: "#000",
    kickoff: "2026-12-30T13:30:00.000Z",
    kickoffTime: "21:30",
    singaporeDate: "2026-12-30",
    state: "in",
    statusText: "39'",
    minute: "39'",
    clockSeconds: 0,
    clockSyncedAt: Date.parse("2026-12-30T14:06:00.000Z"),
    timerRunning: true,
    period: 1,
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

const kick = Date.parse("2026-12-30T13:30:00.000Z");
const audit = Date.parse("2026-12-30T14:06:00.000Z");
const implied = kickoffImpliedMinute("2026-12-30T13:30:00.000Z", 1, audit);
check("kickoff 21:30 implies 37 at 22:06", implied?.base === 37 && implied.extra === 0, JSON.stringify(implied));
check("39 exceeds the kickoff minute", capMinuteToKickoff("39'", "2026-12-30T13:30:00.000Z", 1, audit) === "37'", capMinuteToKickoff("39'", "2026-12-30T13:30:00.000Z", 1, audit));
check("elapsed-consistent source wins", pickElapsedMinute("39'", "32'", "2026-12-30T13:30:00.000Z", 1, audit) === "37'", pickElapsedMinute("39'", "32'", "2026-12-30T13:30:00.000Z", 1, audit));

const stuck = match({
  id: "ls-1871326-clock",
  home: side("h", "Al Minaa", "米纳"),
  away: side("a", "Al Shorta", "阿尔肖塔", 1),
});
const first = settleFootballClock(stuck, audit);
const resynced = settleFootballClock({
  ...stuck,
  minute: "39'",
  statusText: "39'",
  clockSeconds: 0,
  clockSyncedAt: audit + 40_000,
}, audit + 40_000);
const later = settleFootballClock({
  ...stuck,
  minute: "39'",
  statusText: "39'",
  clockSeconds: 0,
  clockSyncedAt: audit + 80_000,
}, audit + 80_000);
check("repeated 39:00 is capped to kickoff", first.minute === "37'", first.minute);
check("resync does not freeze the shown minute", later.minute !== "39'" && later.minute !== first.minute, `${first.minute} -> ${resynced.minute} -> ${later.minute}`);
check("shown minute stays within kickoff", [first, resynced, later].every((row) => {
  const cap = kickoffImpliedMinute(stuck.kickoff, 1, row === first ? audit : row === resynced ? audit + 40_000 : audit + 80_000);
  const shown = Number((row.minute || "").replace(/'/g, ""));
  return Boolean(cap && shown <= cap.base);
}), `${first.minute} ${resynced.minute} ${later.minute}`);

const heldTick = applyLiveTicks([stuck], [{
  id: stuck.id,
  homeName: stuck.home.name,
  awayName: stuck.away.name,
  homeScore: 0,
  awayScore: 1,
  minute: "39'",
  statusText: "39'",
  state: "in",
  homeYellow: 0,
  awayYellow: 0,
  homeRed: 0,
  awayRed: 0,
  homeCorners: null,
  awayCorners: null,
  clockSeconds: 0,
  clockSyncedAt: audit + 40_000,
  timerRunning: true,
  period: 1,
  kickoff: stuck.kickoff,
} satisfies LiveTick]);
check("same minute keeps the earlier sync", heldTick[0]?.clockSyncedAt === stuck.clockSyncedAt, String(heldTick[0]?.clockSyncedAt));

const client = liveMinuteLabel({
  ...stuck,
  minute: "39'",
  statusText: "39'",
  clockSeconds: 0,
  clockSyncedAt: audit,
}, audit, audit + 10_000);
check("client minute cannot exceed kickoff", client === "37", client);

const stoppage = settleFootballClock(match({
  id: "ls-1914229-clock",
  kickoff: "2026-12-30T12:15:00.000Z",
  minute: "90+8'",
  statusText: "90+8'",
  period: 2,
  home: side("h", "Kuching City FC", "古晋城"),
  away: side("a", "Pulau Pinang", "槟城"),
}), Date.parse("2026-12-30T14:06:00.000Z"));
check("past 90+8 stops on 补时", stoppage.minute === "补时" && stoppage.timerRunning === false && stoppage.state === "in", `${stoppage.state} ${stoppage.minute}`);

const confirm = settleFootballClock(match({
  id: "ls-1914229-late",
  kickoff: "2026-12-30T12:15:00.000Z",
  minute: "78'",
  statusText: "78'",
  period: 2,
  home: side("h", "Kuching City FC", "古晋城"),
  away: side("a", "Pulau Pinang", "槟城"),
}), Date.parse("2026-12-30T14:26:00.000Z"));
check("kickoff plus 2h10 shows 待确认", confirm.minute === "待确认" && confirm.state === "in", `${confirm.state} ${confirm.minute}`);

const finishedLate = settleFootballClock(match({
  id: "ls-1914229-done",
  kickoff: "2026-12-30T12:15:00.000Z",
  minute: "90+11'",
  statusText: "90+11'",
  period: 2,
  home: side("h", "Kuching City FC", "古晋城"),
  away: side("a", "Pulau Pinang", "槟城"),
}), Date.parse("2026-12-30T14:46:00.000Z"));
check("kickoff plus 2h30 marks finished", finishedLate.state === "post" && finishedLate.minute === "" && finishedLate.statusText === "完场", `${finishedLate.state} ${finishedLate.minute} ${finishedLate.statusText}`);

const leftover = settleLiveMatch(match({
  id: "ls-1914229-ft",
  state: "post",
  minute: "90+11'",
  statusText: "完场",
  home: side("h", "Kuching City FC", "古晋城"),
  away: side("a", "Pulau Pinang", "槟城"),
}));
check("finished match drops leftover 90+11", leftover.state === "post" && leftover.minute === "" && leftover.statusText === "完场", `${leftover.state} ${leftover.minute}`);

const closed = applyLiveTicks([match({
  id: "ls-1914229-live",
  minute: "90+8'",
  statusText: "90+8'",
  period: 2,
  home: side("h", "Kuching City FC", "古晋城"),
  away: side("a", "Pulau Pinang", "槟城"),
})], [{
  id: "ls-1914229-live",
  homeName: "Kuching City FC",
  awayName: "Pulau Pinang",
  homeScore: 0,
  awayScore: 0,
  minute: "FT",
  statusText: "FT",
  state: "post",
  homeYellow: 0,
  awayYellow: 0,
  homeRed: 0,
  awayRed: 0,
  homeCorners: null,
  awayCorners: null,
}]);
check("any FT tick finishes the match", closed[0]?.state === "post" && closed[0]?.minute === "", `${closed[0]?.state} ${closed[0]?.minute}`);

const recentKick = new Date(Date.now() - 20 * 60_000).toISOString();
const keptHigh = preserveMatchProgress(
  match({ id: "cap-prev", kickoff: recentKick, minute: "39'", statusText: "39'", home: side("h", "A", "甲"), away: side("b", "B", "乙") }),
  match({ id: "cap-prev", kickoff: recentKick, minute: "21'", statusText: "21'", home: side("h", "A", "甲"), away: side("b", "B", "乙") }),
);
check("illegal previous minute can fall back to the kickoff cap", keptHigh.minute === "21'", keptHigh.minute);

const names: Array<[string, string]> = [
  ["UD San Pedro", "圣佩德罗"],
  ["ISI Dangkor Senchey FC", "ISI森策"],
  ["Sektzia Nes Tziona U19", "内斯锡奥纳 U19"],
  ["KOZAF", "科扎夫"],
  ["G FC", "G FC"],
];
for (const [english, zh] of names) {
  const got = localizeTeamName(english);
  check(`name ${english}`, got === zh, got);
}
check("junk sektzia source still maps", localizeTeamName("Sektzia Nes Tziona U19", "塞克特齐阿内斯特齐翁阿") === "内斯锡奥纳 U19", localizeTeamName("Sektzia Nes Tziona U19", "塞克特齐阿内斯特齐翁阿"));

const crestless = ["莱韦尔斯", "沙恩瓦尼", "橙色体育", "盖济拉SC", "桑塞韦里内塞", "G FC"];
for (const name of crestless) {
  const mark = monogram(name);
  const expect = /[\u4e00-\u9fff]/.test(name) ? name.match(/[\u4e00-\u9fff]/)?.[0] : name[0];
  check(`crest ${name}`, mark === expect, mark);
}

async function main() {
  const liveScore = match({
    id: "ls-1914229",
    state: "post",
    statusText: "完场",
    minute: "FT",
    kickoff: "2026-12-30T12:15:00.000Z",
    home: side("h", "Kuching City FC", "古晋城", 0),
    away: side("a", "Pulau Pinang", "槟城", 0),
  });
  const betsLive = match({
    id: "bf-1914229",
    betsEventId: "1914229",
    state: "in",
    minute: "90+8'",
    statusText: "90+8'",
    period: 2,
    kickoff: "2026-12-30T12:15:00.000Z",
    home: side("bh", "Kuching City FC", "古晋城", 0),
    away: side("ba", "Pulau Pinang", "槟城", 0),
  });
  const merged = await mergeBetsIntoBoard([liveScore], [betsLive]);
  check("livescore FT finishes a betsapi live clock", merged[0]?.state === "post" && merged[0]?.minute === "", `${merged[0]?.state} ${merged[0]?.minute} ${merged.length}`);
  if (failed) {
    console.error(`${failed} failed`);
    process.exit(1);
  }
  console.log("ok v2.8.7 clock hold, kickoff cap, stoppage fallback, and names");
  process.exit(0);
}

void main();
