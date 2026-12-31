import "./offline-fetch";
import { settleLiveMatch } from "../lib/bets-football";
import { advanceFootballClock, holdFootballClock, settleFootballClock } from "../lib/football-clock";
import { guardFootballBoard } from "../lib/live-guard";
import { liveMinuteLabel } from "../lib/live-clock";
import { preserveMatchProgress, retainTrustedLive } from "../lib/live-progress";
import { findMatchSnapshot, overlayBoardSnapshot, rememberMatchSnapshots } from "../lib/match-snapshot";
import { belongsOnFootballDate, scopeFootballDateList } from "../lib/time";
import type { Match, MatchDetail } from "../lib/types";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

function side(id: string, name: string, nameZh: string, score: number | null = 1) {
  return { id, name, nameZh, shortName: name, abbr: name.slice(0, 3), logo: "", score, corners: null, yellow: 0, red: 0 };
}

function match(partial: Partial<Match> & Pick<Match, "id" | "home" | "away">): Match {
  return {
    leagueId: "x",
    leagueSlug: "x",
    leagueName: "League",
    leagueNameZh: "联赛",
    leagueColor: "#000",
    kickoff: "2026-12-30T12:55:00.000Z",
    kickoffTime: "20:55",
    singaporeDate: "2026-12-30",
    state: "in",
    statusText: "90+5'",
    minute: "90+5'",
    clockSeconds: 1,
    clockSyncedAt: Date.parse("2026-12-30T14:50:00.000Z"),
    timerRunning: true,
    period: 2,
    htHome: 0,
    htAway: 0,
    venue: "",
    events: [],
    stats: null,
    referenceLine: null,
    sport: "football",
    ...partial,
  };
}

const wahdaLive = match({
  id: "ls-1901347",
  home: side("h", "Al Wahda", "阿尔瓦赫达", 1),
  away: side("a", "Hatta", "哈塔", 0),
});
const ahliLive = match({
  id: "ls-1901296",
  minute: "90+7'",
  statusText: "90+7'",
  clockSeconds: 56,
  home: side("h2", "Al Ahli Dubai", "迪拜阿赫利", 2),
  away: side("a2", "Ittihad Kalba", "伊蒂哈德卡尔巴", 1),
});
const wahdaDone = match({
  ...wahdaLive,
  state: "post",
  statusText: "完场",
  minute: "",
  timerRunning: false,
  clockSeconds: null,
});
const tomorrowFixture = match({
  id: "ls-tomorrow",
  state: "pre",
  statusText: "未开",
  minute: "",
  kickoff: "2026-12-31T12:00:00.000Z",
  kickoffTime: "20:00",
  singaporeDate: "2026-12-31",
  timerRunning: false,
  clockSeconds: null,
  home: side("h3", "Tomorrow Home", "明日主队", null),
  away: side("a3", "Tomorrow Away", "明日客队", null),
});
const morning = match({
  id: "ls-morning",
  state: "pre",
  statusText: "未开",
  minute: "",
  kickoff: "2026-12-31T01:30:00.000Z",
  kickoffTime: "09:30",
  singaporeDate: "2026-12-31",
  timerRunning: false,
  home: side("h4", "Morning Home", "清晨主队", null),
  away: side("a4", "Morning Away", "清晨客队", null),
});

check("yesterday kickoff stays off tomorrow", !belongsOnFootballDate(wahdaLive, "2026-12-31", "2026-12-30"), wahdaLive.singaporeDate);
check("today still lists its own kickoff", belongsOnFootballDate(wahdaDone, "2026-12-30", "2026-12-30"));
check("next morning before 11:00 stays on the previous matchday", belongsOnFootballDate(morning, "2026-12-30", "2026-12-30"));
check("today can keep an overnight live match", belongsOnFootballDate({ ...wahdaLive, singaporeDate: "2026-12-29" }, "2026-12-30", "2026-12-30"));

const leaked = retainTrustedLive([tomorrowFixture], [wahdaLive, ahliLive], Date.parse("2026-12-30T15:02:00.000Z"));
check("shared live hold can reattach a missing live row", leaked.some((row) => row.id === "ls-1901347") && leaked.some((row) => row.id === "ls-1901296"), leaked.map((row) => row.id).join(","));
const tomorrow = scopeFootballDateList(leaked, "2026-12-31", "2026-12-30");
check("tomorrow list drops yesterday live rows", tomorrow.length === 1 && tomorrow[0]?.id === "ls-tomorrow", tomorrow.map((row) => row.id).join(","));

const boardNow = Date.parse("2026-12-30T04:00:00.000Z");
const guardedTomorrow = guardFootballBoard([wahdaLive, ahliLive, tomorrowFixture, morning], "2026-12-31", "2026-12-30", boardNow);
check("guard keeps only the requested matchday", guardedTomorrow.every((row) => row.id !== "ls-1901347" && row.id !== "ls-1901296") && guardedTomorrow.some((row) => row.id === "ls-tomorrow"), guardedTomorrow.map((row) => row.id).join(","));

const guardedToday = guardFootballBoard([wahdaDone, morning], "2026-12-30", "2026-12-30", boardNow);
check("today keeps the finished kickoff and the next-morning fixture", guardedToday.some((row) => row.id === "ls-1901347") && guardedToday.some((row) => row.id === "ls-morning"), guardedToday.map((row) => row.id).join(","));

rememberMatchSnapshots([wahdaDone]);
const staleTomorrow = preserveMatchProgress(wahdaLive, findMatchSnapshot(wahdaLive) || wahdaDone);
check("finished snapshot wins over a stale live date row", staleTomorrow.state === "post" && staleTomorrow.statusText === "完场", `${staleTomorrow.state} ${staleTomorrow.statusText} ${staleTomorrow.minute}`);
const rewind = preserveMatchProgress(wahdaDone, wahdaLive);
check("live row cannot rewind a finished match", rewind.state === "post", `${rewind.state} ${rewind.minute}`);

const leftoverDetail = overlayBoardSnapshot({
  ...ahliLive,
  state: "post",
  statusText: "完场",
  minute: "90+7'",
  commentary: [],
} as MatchDetail, { ...ahliLive, state: "post", statusText: "完场", minute: "90+7'" });
check("finished detail drops leftover 90+7", leftoverDetail.state === "post" && leftoverDetail.minute === "" && leftoverDetail.statusText === "完场", `${leftoverDetail.state} ${leftoverDetail.minute} ${leftoverDetail.statusText}`);

const stoppageNow = Date.parse("2026-12-30T14:40:00.000Z");
const seven = settleFootballClock(match({
  id: "ls-1936030-clock",
  kickoff: "2026-12-30T12:40:00.000Z",
  minute: "90+7'",
  statusText: "90+7'",
  clockSeconds: 12,
  clockSyncedAt: stoppageNow,
  home: side("n", "Al Nahda", "阿尔纳赫达"),
  away: side("k", "Kalba", "卡尔巴"),
}), stoppageNow);
check("90+7 switches to 补时", seven.minute === "补时" && seven.statusText === "补时" && seven.timerRunning === false && seven.state === "in", `${seven.state} ${seven.minute}`);

const six = settleFootballClock(match({
  id: "ls-1936030-six",
  kickoff: "2026-12-30T12:40:00.000Z",
  minute: "90+6'",
  statusText: "90+6'",
  clockSeconds: 10,
  clockSyncedAt: stoppageNow,
  timerRunning: true,
  home: side("n", "Al Nahda", "阿尔纳赫达"),
  away: side("k", "Kalba", "卡尔巴"),
}), stoppageNow);
check("90+6 stays until the next stoppage minute", six.minute === "90+6'", six.minute);

const clientSeven = liveMinuteLabel(match({
  id: "ls-1936030-client",
  kickoff: "2026-12-30T12:40:00.000Z",
  minute: "90+6'",
  statusText: "90+6'",
  clockSeconds: 50,
  clockSyncedAt: stoppageNow,
  home: side("n", "Al Nahda", "阿尔纳赫达"),
  away: side("k", "Kalba", "卡尔巴"),
}), stoppageNow, stoppageNow + 15_000);
check("client clock leaves 90+6 for 补时", clientSeven === "补时", clientSeven);

const synced = Date.parse("2026-12-30T14:10:00.000Z");
const running = match({
  id: "bf-clock-seconds",
  kickoff: "2026-12-30T12:50:00.000Z",
  minute: "62'",
  statusText: "62'",
  clockSeconds: 42,
  clockSyncedAt: synced,
  timerRunning: true,
  period: 2,
  home: side("r", "Runner", "跑动"),
  away: side("s", "Side", "边路"),
});
const soon = advanceFootballClock(running, synced + 20_000);
check("seconds already on the clock advance before a full minute", soon.minute === "63'", soon.minute);

const held = holdFootballClock({ ...running, id: "bf-clock-hold", clockSeconds: 42, clockSyncedAt: synced }, synced);
const resynced = holdFootballClock({
  ...running,
  id: "bf-clock-hold",
  clockSeconds: 0,
  clockSyncedAt: synced + 40_000,
}, synced + 40_000);
check("same minute keeps the earlier seconds", resynced.clockSyncedAt === held.clockSyncedAt && resynced.clockSeconds === 42, `${resynced.clockSyncedAt} ${resynced.clockSeconds}`);
const resumed = settleFootballClock({
  ...running,
  id: "bf-clock-hold",
  clockSeconds: 0,
  clockSyncedAt: synced + 40_000,
}, synced + 40_000);
check("resync does not pause the normal clock for a full minute", resumed.minute === "63'", resumed.minute);

const finished = settleLiveMatch(match({
  id: "ls-1901296-ft",
  state: "post",
  statusText: "完场",
  minute: "90+7'",
  home: side("h2", "Al Ahli Dubai", "迪拜阿赫利", 2),
  away: side("a2", "Ittihad Kalba", "伊蒂哈德卡尔巴", 1),
}));
check("finished settle clears 90+7", finished.state === "post" && finished.minute === "" && finished.statusText === "完场", `${finished.state} ${finished.minute}`);

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("ok v2.8.8 date-list state and clock handoff");
