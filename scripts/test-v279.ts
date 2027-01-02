import "./offline-fetch";
import { mergeBetsIntoBoard } from "../lib/bets-football";
import { advanceFootballClock, holdFootballClock } from "../lib/football-clock";
import { aliasTeamsMatch } from "../lib/fixture-alias";
import { ensureGoalEvents, lastGoalText, recordLiveGoals } from "../lib/goal-fallback";
import { canonicalLeagueLabel } from "../lib/league-labels";
import { guardFootballBoard, settleOverduePre } from "../lib/live-guard";
import { preserveMatchProgress, retainTrustedLive } from "../lib/live-progress";
import { localizeMatchNames, localizeTeamName } from "../lib/zh-names";
import type { Match } from "../lib/types";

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
    kickoff: new Date(Date.now() - 40 * 60_000).toISOString(),
    kickoffTime: "20:00",
    singaporeDate: "2026-12-29",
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

const live = match({
  id: "ls-1843823",
  betsEventId: "13666585",
  state: "in",
  statusText: "68'",
  minute: "68'",
  period: 2,
  timerRunning: true,
  clockSyncedAt: Date.parse("2026-12-29T14:06:58.000Z"),
  home: side("h", "Telecom Egypt", "埃及电信", 1),
  away: side("a", "Proxy", "霍尔比", 0),
  leagueName: "Egypt Division 2",
  leagueNameZh: "埃及乙",
});

const lagged = match({
  ...live,
  state: "pre",
  statusText: "未开",
  minute: "",
  home: side("h", "Telecom Egypt", "埃及电信", null),
  away: side("a", "Proxy", "霍尔比", null),
});
const kept = preserveMatchProgress(live, lagged);
check("ns does not rewind live", kept.state === "in" && kept.home.score === 1 && kept.minute === "68'", `${kept.state} ${kept.home.score} ${kept.minute}`);
const rewindKick = new Date(Date.now() - 70 * 60_000).toISOString();
const rewound = preserveMatchProgress({ ...live, kickoff: rewindKick, minute: "47'", statusText: "47'" }, { ...live, kickoff: rewindKick, minute: "46'", statusText: "46'" });
check("live minute does not rewind", rewound.minute === "47'", rewound.minute);

const pending = preserveMatchProgress(live, { ...lagged, state: "other", statusText: "待定" });
check("pending does not rewind live", pending.state === "in" && pending.away.score === 0, `${pending.state} ${pending.statusText}`);

const cancelled = preserveMatchProgress(live, { ...lagged, state: "other", statusText: "已取消" });
check("cancel can leave live", cancelled.state === "other", cancelled.state);

const finished = preserveMatchProgress(live, { ...live, state: "post", statusText: "完场", minute: "" });
check("full time can leave live", finished.state === "post", finished.state);

const dropped = retainTrustedLive([], [live], Date.now());
check("partial inplay keeps live", dropped.length === 1 && dropped[0].id === "ls-1843823", String(dropped.length));

const expired = retainTrustedLive([], [{ ...live, kickoff: new Date(Date.now() - 160 * 60_000).toISOString() }], Date.now());
check("live hold ends after 150 minutes", expired.length === 0, String(expired.length));

const frozen = match({
  id: "bf-13572101",
  state: "in",
  statusText: "62'",
  minute: "62'",
  period: 2,
  timerRunning: true,
  clockSeconds: 10,
  clockSyncedAt: Date.parse("2026-12-29T14:06:58.000Z"),
  home: side("h", "Al-Orobah", "奥克杜德", 0),
  away: side("a", "Al-Ula", "欧鲁巴赫", 2),
});
const advanced = advanceFootballClock(frozen, Date.parse("2026-12-29T14:08:06.000Z"));
check("bets minute advances locally", advanced.minute === "63'", advanced.minute);
const held = holdFootballClock({ ...frozen, clockSyncedAt: Date.parse("2026-12-29T14:08:06.000Z") }, Date.parse("2026-12-29T14:08:06.000Z"));
const heldAgain = holdFootballClock({ ...frozen, clockSyncedAt: Date.parse("2026-12-29T14:09:10.000Z") }, Date.parse("2026-12-29T14:09:10.000Z"));
const heldAdvanced = advanceFootballClock(heldAgain, Date.parse("2026-12-29T14:09:10.000Z"));
check("repeated stale minute keeps original sync", held.clockSyncedAt === heldAgain.clockSyncedAt && heldAdvanced.minute === "63'", `${heldAgain.clockSyncedAt} ${heldAdvanced.minute}`);

const half = advanceFootballClock({ ...frozen, minute: "HT", statusText: "中场", timerRunning: false, period: 1 }, Date.parse("2026-12-29T14:20:00.000Z"));
check("halftime stays frozen", half.minute === "HT" && half.statusText === "中场", `${half.minute} ${half.statusText}`);

const stoppage = advanceFootballClock({ ...frozen, minute: "90+14'", statusText: "90+14'", clockSyncedAt: Date.parse("2026-12-29T14:06:58.000Z") }, Date.parse("2026-12-29T14:12:00.000Z"));
check("stoppage stays within 90+15", stoppage.minute === "90+15'", stoppage.minute);

check("grimsby alias", aliasTeamsMatch("格林斯比", "格里姆斯比") && aliasTeamsMatch("Grimsby Town", "格里姆斯比"));
check("oldham alias", aliasTeamsMatch("奥尔德汉姆", "奥德汉姆") && aliasTeamsMatch("Oldham Athletic", "奥德汉姆"));
check("league two label", canonicalLeagueLabel("英格兰乙") === "英乙" && canonicalLeagueLabel("England League Two") === "英乙");
check("uae u19 label", canonicalLeagueLabel("UAE U19 League") === "阿联酋U19联赛");

const lsTwo = match({
  id: "ls-1803715",
  leagueName: "England - League Two",
  leagueNameZh: "英乙",
  kickoff: "2026-12-29T19:45:00.000Z",
  home: side("g", "Grimsby Town", "格林斯比"),
  away: side("o", "Oldham Athletic", "奥尔德汉姆"),
  market: { source: "bet365", sourceLabel: "365", provider: "bet365", ahOpen: null, ahLive: null, ouOpen: null, ouLive: null, mlOpen: null, mlLive: null, cornerOpen: null, cornerLive: null },
  hasLiveOdds: true,
});
const bfTwo = match({
  id: "bf-12101214",
  betsEventId: "12101214",
  leagueName: "英格兰乙",
  leagueNameZh: "英格兰乙",
  kickoff: "2026-12-29T19:45:00.000Z",
  home: side("bg", "格里姆斯比", "格里姆斯比"),
  away: side("bo", "奥德汉姆", "奥德汉姆"),
});

const overdue = settleOverduePre(match({
  id: "bf-12325115",
  state: "pre",
  kickoff: "2026-12-29T12:20:00.000Z",
  home: side("h", "Al Safa", "萨法"),
  away: side("a", "Al Jil", "阿尔吉尔"),
}), Date.parse("2026-12-29T14:06:58.000Z"));
check("overdue pending relabeled", overdue.state === "other" && overdue.statusText === "延期/待确认", `${overdue.state} ${overdue.statusText}`);

const stillLive = settleOverduePre(live, Date.parse("2026-12-29T14:40:00.000Z"));
check("live is not turned into pending", stillLive.state === "in" && stillLive.home.score === 1, stillLive.state);

const staleOther = match({
  id: "bf-12325115",
  state: "other",
  statusText: "延期/待确认",
  kickoff: "2026-12-29T10:00:00.000Z",
  home: side("h", "Al Safa", "萨法"),
  away: side("a", "Al Jil", "阿尔吉尔"),
});
const guarded = guardFootballBoard([staleOther, live], "2026-12-29", "2026-12-29");
check("other older than 3h leaves today", guarded.every((row) => row.id !== "bf-12325115") && guarded.some((row) => row.id === "ls-1843823"), guarded.map((row) => row.id).join(","));

const names: Array<[string, string]> = [
  ["MC El Bayadh", "贝伊德"],
  ["ES Mostaganem", "穆斯塔加奈姆"],
  ["AS Khroub", "赫鲁布"],
  ["JSM Skikda", "斯基克达"],
  ["NRB Beni Oulbene", "贝尼乌尔本"],
  ["MO Constantine", "君士坦丁"],
  ["JS Djijel", "吉杰勒"],
  ["JRB Taghit", "塔吉特"],
  ["JS Azazga", "阿扎兹加"],
  ["BUL FC", "BUL"],
  ["UPDF FC", "乌干达国防军"],
  ["Ras Al Khaimah", "哈伊马角"],
  ["Hatta", "哈塔"],
  ["AS Douanes", "海关"],
  ["JS El Biar", "比亚尔"],
  ["Al萨法", "萨法"],
  ["塔伊夫Weg", "塔伊夫"],
];
for (const [english, zh] of names) {
  const got = localizeTeamName(english);
  check(`name ${english}`, got === zh, got);
}
check("u19 label", localizeTeamName("Ain SCC B U19").includes("U19") && !localizeTeamName("上海19岁以下").includes("岁以下"), localizeTeamName("Ain SCC B U19"));

const scored = recordLiveGoals(match({
  id: "bf-13450055",
  state: "in",
  minute: "74'",
  statusText: "74'",
  home: side("h", "Al-Tai", "霍特塔因", 1),
  away: side("a", "Mudhar", "穆德哈尔", 0),
}));
check("scored live has goal minute", scored.events.some((event) => event.scoring && /74/.test(event.minute) && /主队/.test(event.player)), JSON.stringify(scored.events[0]));
const firstHalf = recordLiveGoals(match({
  id: "ls-1901349",
  state: "in",
  minute: "62'",
  statusText: "62'",
  htHome: 3,
  htAway: 0,
  home: side("h", "Sharjah", "沙迦", 3),
  away: side("a", "Al Nasr", "迪拜胜利", 0),
}));
check("first-half goals are not stamped with the current minute", firstHalf.events.filter((event) => event.scoring).every((event) => event.minute === "" && !/62/.test(event.minute)), JSON.stringify(firstHalf.events.map((event) => event.minute)));
check("list shows last goal", lastGoalText(scored).includes("74"), lastGoalText(scored));

const postPlaceholder = ensureGoalEvents(match({
  id: "bf-post",
  state: "post",
  statusText: "完场",
  home: side("h", "Simba", "辛巴体育", 1),
  away: side("a", "Yanga", "扬加", 0),
}));
check("finished placeholder keeps unknown minute", postPlaceholder.events[0]?.minute === "" && postPlaceholder.events[0]?.text === "进球（时间未公布）", JSON.stringify(postPlaceholder.events[0]));

const named = localizeMatchNames(match({
  id: "bf-13618552",
  leagueName: "Algeria Ligue 2",
  leagueNameZh: "阿尔及乙",
  home: side("h", "NRB Beni Oulbene", "NRB Beni Oulbene"),
  away: side("a", "USM Annaba", "USM安纳巴"),
}));
check("analysis opponent uses dictionary", named.home.nameZh === "贝尼乌尔本", named.home.nameZh);

async function main() {
  const merged = await mergeBetsIntoBoard([lsTwo], [bfTwo]);
  check("grimsby duplicate merges", merged.length === 1 && merged[0].id === "ls-1803715", merged.map((row) => `${row.id}:${row.leagueNameZh}`).join(","));
  if (failed) {
    console.error(`${failed} failed`);
    process.exit(1);
  }
  console.log("ok v2.7.9 live hold, clock, aliases, ghosts, names, and goals");
  process.exit(0);
}

void main();
