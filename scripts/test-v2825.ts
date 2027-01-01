import { collapseBetsFixtures, mergeBetsIntoBoard } from "../lib/bets-football";
import { liveMinuteLabel } from "../lib/live-clock";
import { preferFresher } from "../lib/live-fast";
import { preserveMatchProgress } from "../lib/live-progress";
import { applyLiveTicks } from "../lib/live-ticks";
import { localizeTeamName } from "../lib/zh-names";
import type { LiveTick, Match } from "../lib/types";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

function side(id: string, name: string, nameZh: string, score: number | null): Match["home"] {
  return { id, name, nameZh, shortName: nameZh, abbr: name.slice(0, 3), logo: "", score, corners: null, yellow: 0, red: 0 };
}

function match(partial: Partial<Match> & Pick<Match, "id">): Match {
  return {
    sport: "football",
    leagueId: "hk",
    leagueSlug: "hk.1",
    leagueName: "Hong Kong Premier League",
    leagueNameZh: "香港超",
    leagueColor: "#dc2626",
    kickoff: new Date(Date.now() - 68 * 60_000).toISOString(),
    kickoffTime: "15:00",
    singaporeDate: "2027-01-01",
    state: "in",
    statusText: "中场",
    minute: "HT",
    clockSeconds: null,
    clockSyncedAt: Date.now(),
    timerRunning: false,
    period: 1,
    home: side("3530", "North District", "北区", 0),
    away: side("4614", "Eastern SC", "东方", 0),
    htHome: 0,
    htAway: 0,
    venue: "",
    events: [],
    stats: null,
    corners: null,
    referenceLine: null,
    ...partial,
  };
}

const now = Date.now();
const lsHtTick: LiveTick = {
  id: "ls-1865831",
  homeName: "North District",
  awayName: "Eastern SC",
  homeScore: 0,
  awayScore: 0,
  minute: "HT",
  statusText: "中场",
  state: "in",
  homeYellow: 0,
  awayYellow: 0,
  homeRed: 0,
  awayRed: 0,
  homeCorners: null,
  awayCorners: null,
  timerRunning: false,
  period: 1,
  clockSyncedAt: now,
  kickoff: new Date(now - 64 * 60_000).toISOString(),
};
const bf46Tick: LiveTick = {
  ...lsHtTick,
  id: "bf-12331227",
  minute: "46'",
  statusText: "46'",
  timerRunning: true,
  period: 2,
  clockSeconds: 20,
};

// 1. live-fast: LiveScore HT beats BetsAPI 46'
const fastHt = preferFresher(lsHtTick, bf46Tick);
check("preferFresher keeps LiveScore HT over BetsAPI 46'", fastHt.minute === "HT" && fastHt.statusText === "中场" && fastHt.timerRunning === false && fastHt.period === 1, JSON.stringify(fastHt));

// 2. live-fast: Second-half LiveScore 46' snaps over BetsAPI 51'
const ls46Tick: LiveTick = { ...lsHtTick, minute: "46'", statusText: "46'", timerRunning: true, period: 2 };
const bf51Tick: LiveTick = { ...bf46Tick, minute: "51'", statusText: "51'", period: 2 };
const fastSnap = preferFresher(ls46Tick, bf51Tick);
check("preferFresher snaps to LiveScore 46' over BetsAPI 51'", fastSnap.minute === "46'", fastSnap.minute);

// 3. live-ticks: BetsAPI 46' tick does NOT start 2nd half when LiveScore match is HT
const htMatch = match({ id: "ls-1865831", betsEventId: "12331227" });
const afterBf46 = applyLiveTicks([htMatch], [bf46Tick]);
check("applyLiveTicks ignores BetsAPI 46' while LiveScore match is HT", afterBf46[0].minute === "HT" && afterBf46[0].statusText === "中场" && afterBf46[0].timerRunning === false);

// 4. live-ticks: LiveScore HT tick overrides premature 50' match
const premature50 = match({ id: "ls-1865831", betsEventId: "12331227", minute: "50'", statusText: "50'", period: 2, timerRunning: true });
const afterLsHt = applyLiveTicks([premature50], [lsHtTick]);
check("applyLiveTicks accepts LiveScore HT over premature 50'", afterLsHt[0].minute === "HT" && afterLsHt[0].statusText === "中场" && afterLsHt[0].timerRunning === false);

// 5. live-ticks: LiveScore 46' snaps back from premature 51' (>2 min diff)
const premature51 = match({ id: "ls-1865831", betsEventId: "12331227", minute: "51'", statusText: "51'", period: 2, timerRunning: true });
const afterLs46 = applyLiveTicks([premature51], [ls46Tick]);
check("applyLiveTicks snaps 51' -> LiveScore 46' (>2 min diff)", afterLs46[0].minute === "46'", afterLs46[0].minute);

// 6. live-progress: preserveMatchProgress accepts LiveScore HT over premature 50' and snaps 51' -> 46'
const progHt = preserveMatchProgress(premature50, htMatch);
check("preserveMatchProgress accepts LiveScore HT over 50'", progHt.minute === "HT" && progHt.statusText === "中场" && progHt.timerRunning === false);
const progSnap = preserveMatchProgress(premature51, match({ id: "ls-1865831", minute: "46'", statusText: "46'", period: 2, timerRunning: true }));
check("preserveMatchProgress snaps 51' -> LiveScore 46'", progSnap.minute === "46'", progSnap.minute);

// 7. bets-football: collapseBetsFixtures & mergeBetsIntoBoard keep LiveScore HT over BetsAPI 46', and snap 2nd half to LiveScore 46'
const bf46Match = match({ id: "bf-12331227", betsEventId: "12331227", minute: "46'", statusText: "46'", period: 2, timerRunning: true });
const collapsedHt = collapseBetsFixtures([htMatch, bf46Match]);
check("collapseBetsFixtures keeps LiveScore HT over BetsAPI 46'", collapsedHt.length === 1 && collapsedHt[0].minute === "HT" && collapsedHt[0].statusText === "中场" && collapsedHt[0].timerRunning === false);

const bf51Match = match({ id: "bf-12331227", betsEventId: "12331227", minute: "51'", statusText: "51'", period: 2, timerRunning: true });
const ls46Match = match({ id: "ls-1865831", minute: "46'", statusText: "46'", period: 2, timerRunning: true });
const collapsed2h = collapseBetsFixtures([ls46Match, bf51Match]);
check("collapseBetsFixtures uses LiveScore 46' over BetsAPI 51'", collapsed2h.length === 1 && collapsed2h[0].minute === "46'", collapsed2h[0]?.minute);

async function runAsync() {
const mergedBoardHt = await mergeBetsIntoBoard([htMatch], [bf46Match]);
check("mergeBetsIntoBoard keeps LiveScore HT over BetsAPI 46'", mergedBoardHt[0].minute === "HT" && mergedBoardHt[0].statusText === "中场" && mergedBoardHt[0].timerRunning === false);

const mergedBoard2h = await mergeBetsIntoBoard([ls46Match], [bf51Match]);
check("mergeBetsIntoBoard snaps to LiveScore 46' over BetsAPI 51'", mergedBoard2h[0].minute === "46'", mergedBoard2h[0].minute);

// 8. live-clock: client-side ticking snaps from 51' to LiveScore 46' (>2 min diff) and clears on HT
const shown51 = liveMinuteLabel(premature51, now, now);
check("liveMinuteLabel initially shows 51", shown51 === "51", shown51);
const snapped46 = liveMinuteLabel(ls46Match, now, now);
check("liveMinuteLabel snaps from 51 to LiveScore 46 (>2 min diff)", snapped46 === "46", snapped46);
const shownHt = liveMinuteLabel(htMatch, now, now);
check("liveMinuteLabel shows 中场 on HT", shownHt === "中场", shownHt);

// 9. HKPL & syllable-transliteration team names
const hkExpect: Array<[string, string]> = [
  ["Eastern SC", "东方"],
  ["Eastern", "东方"],
  ["Kitchee", "杰志"],
  ["Lee Man", "理文"],
  ["Tai Po", "大埔"],
  ["North District", "北区"],
  ["Southern", "南区"],
  ["Kowloon City", "九龙城"],
  ["Sham Shui Po", "深水埗"],
  ["HK Rangers", "香港流浪"],
  ["Tung Sing", "东昇"],
  ["HKFC", "香港足球会"],
  ["Pen-y-Bont FC", "佩尼邦"],
  ["Hapoel Ironi Karmiel", "卡梅尔工人"],
  ["Al Malaab El Libby", "利比亚体育场"],
];
for (const [en, expected] of hkExpect) {
  const got = localizeTeamName(en);
  check(`team name ${en} -> ${expected}`, got === expected, `got ${got}`);
}

if (failed) {
  console.error(`failed ${failed}`);
  process.exit(1);
}
console.log("ok v2.8.25 LiveScore HT & 2nd-half clock authority + HKPL & transliteration names");
}
void runAsync();
