import { fillBoardLiveTicks } from "../lib/live-fast";
import { sanitizeMatchStats, stampMatchStats } from "../lib/match-stats";
import { mergeMatchStats, readMatchStats, rememberMatchStats } from "../lib/stats-store";
import { preserveMatchProgress } from "../lib/live-progress";
import type { LiveTick, Match, MatchStats } from "../lib/types";

process.env.K3_STATS_SQLITE = "/tmp/k3-stats-v2819.sqlite";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

function side(name: string, score: number | null, corners: number | null = null): Match["home"] {
  return { id: name, name, nameZh: name, shortName: name, abbr: name.slice(0, 3), logo: "", score, corners, yellow: 0, red: 0 };
}

function match(partial: Partial<Match> & Pick<Match, "id">): Match {
  return {
    sport: "football",
    leagueId: "por",
    leagueSlug: "por.taca",
    leagueName: "葡萄牙杯",
    leagueNameZh: "葡萄牙杯",
    leagueColor: "#c8102e",
    kickoff: "2026-12-31T11:00:00.000Z",
    kickoffTime: "19:00",
    singaporeDate: "2026-12-31",
    state: "post",
    statusText: "完场",
    minute: "",
    clockSeconds: null,
    clockSyncedAt: Date.parse("2026-12-31T13:42:00.000Z"),
    timerRunning: false,
    period: 2,
    home: side("费尔盖拉什", 2, 7),
    away: side("埃斯特拉", 0, 1),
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

const good: MatchStats = {
  possession: [48, 52],
  shots: [9, 12],
  shotsOnTarget: [4, 6],
  corners: [7, 1],
  fouls: [null, null],
};

const emptied: MatchStats = {
  possession: [null, null],
  shots: [null, null],
  shotsOnTarget: [null, null],
  corners: [null, null],
  fouls: [null, null],
};

const merged = mergeMatchStats(emptied, good);
check("empty refresh keeps the last good shots", merged?.shots[0] === 9 && merged?.shots[1] === 12, JSON.stringify(merged?.shots));
check("empty refresh keeps corners and shots on target", merged?.corners[0] === 7 && merged?.shotsOnTarget[1] === 6);

const kept = preserveMatchProgress(match({ id: "ls-1920904", stats: good }), match({ id: "ls-1920904", stats: emptied, home: side("费尔盖拉什", 2, null), away: side("埃斯特拉", 0, null) }));
check("finished progress keeps previous stats", kept.stats?.shots[0] === 9 && kept.stats?.corners[1] === 1, JSON.stringify(kept.stats));

rememberMatchStats(match({ id: "ls-1920904", betsEventId: "13519076", stats: good }));
check("stored stats survive a new read", readMatchStats({ id: "ls-1920904" })?.shots[1] === 12);
const restored = stampMatchStats(match({
  id: "ls-1920904",
  betsEventId: "13519076",
  stats: emptied,
  home: side("费尔盖拉什", 2, null),
  away: side("埃斯特拉", 0, null),
}));
check("finished detail restores stored shots", restored.stats?.shots[0] === 9 && restored.stats?.shotsOnTarget[0] === 4, JSON.stringify(restored.stats?.shots));
check("finished detail restores stored corners", restored.corners?.home === 7 && restored.corners?.away === 1, JSON.stringify(restored.corners));

const sanitized = sanitizeMatchStats(good);
check("real shot totals stay after sanitize", sanitized?.shots[0] === 9 && sanitized?.shotsOnTarget[1] === 6);

const live = match({
  id: "bf-13497212",
  betsEventId: "13497212",
  state: "in",
  statusText: "进行中",
  minute: "进行中",
  period: 1,
  kickoff: new Date(Date.now() - 20 * 60_000).toISOString(),
  home: side("博格沙拉", 0),
  away: side("卢旺达爱国军", 1),
  leagueNameZh: "卢旺达超",
});
const otherTick: LiveTick = {
  id: "ls-1813223",
  homeName: "Airbus",
  awayName: "Connahs Quay",
  homeScore: 0,
  awayScore: 1,
  minute: "45'",
  statusText: "45'",
  state: "in",
  homeYellow: 0,
  awayYellow: 0,
  homeRed: 0,
  awayRed: 0,
  homeCorners: null,
  awayCorners: null,
  period: 1,
};
const filled = fillBoardLiveTicks([otherTick], [live]);
check("live board match without a feed tick still gets one", filled.some((tick) => tick.id === "bf-13497212" && tick.state === "in" && tick.awayScore === 1), filled.map((tick) => tick.id).join(","));
check("existing tick is not duplicated", filled.filter((tick) => tick.id === "ls-1813223").length === 1);

if (failed) {
  console.error(`failed ${failed}`);
  process.exit(1);
}
console.log("ok v2.8.19 finished stats stay and live board ticks are filled");
