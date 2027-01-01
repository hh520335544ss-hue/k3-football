import "./offline-fetch";
import { collapseBetsFixtures, eventsFromView, mapBetsFootball, mergeBetsIntoBoard } from "../lib/bets-football";
import { mergeBoards } from "../lib/livescore";
import { applyLiveTicks } from "../lib/live-ticks";
import { aliasTeamsMatch } from "../lib/fixture-alias";
import { mergeMatchEvents } from "../lib/finish";
import { blankFuturePrematch, guardFootballBoard, restoreFutureKickoff } from "../lib/live-guard";
import { preserveMatchProgress } from "../lib/live-progress";
import { betsBudgetAllows, resetBetsBudgetForTest, setBetsBudgetForTest } from "../lib/bets-client";
import { buildLiveCommentary, runningScores } from "../lib/commentary";
import { reconcileEventSides } from "../lib/finish";
import { attachBoardGoals, ensureGoalEvents, recordLiveGoals, resetLiveGoalsForTest } from "../lib/goal-fallback";
import { todayFocusMatches } from "../lib/heat";
import { progressMarks } from "../lib/match-progress";
import { formatSingaporeDate } from "../lib/time";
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
    kickoff: "2026-12-30T06:00:00.000Z",
    kickoffTime: "14:00",
    singaporeDate: formatSingaporeDate(),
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

const parsed = eventsFromView({
  events: [
    { text: "25' - 1st Goal - (河静 U19) -" },
    { text: "66' - 1st Goal - (越南人民公安 U19) -" },
    { text: "70' - 2nd Goal - (PVF-CAND) -" },
  ],
}, "194818", "956604", ["Ha Tinh U19", "河静 U19"], ["PVF-CAND U19", "越南人民公安 U19"]);
check("paren home goal", parsed[0]?.teamId === "194818", parsed[0]?.teamId || "");
check("paren away goal", parsed[1]?.teamId === "956604", parsed[1]?.teamId || "");
check("paren short away name", parsed[2]?.teamId === "956604", parsed[2]?.teamId || "");

resetLiveGoalsForTest();
const haTinh = reconcileEventSides(match({
  id: "bf-13668227",
  state: "in",
  minute: "89'",
  statusText: "89'",
  htHome: 2,
  htAway: 0,
  home: side("194818", "Ha Tinh U19", "河静 U19", 3),
  away: side("956604", "PVF-CAND U19", "越南人民公安 U19", 3),
  events: [
    { minute: "25'", type: "goal", teamId: "", player: "双方进球", text: "进球", scoring: true, unnamed: true },
    { minute: "36'", type: "goal", teamId: "", player: "双方进球", text: "进球", scoring: true, unnamed: true },
    { minute: "62'", type: "goal", teamId: "", player: "双方进球", text: "进球", scoring: true, unnamed: true },
  ],
}));
const filled = ensureGoalEvents(haTinh);
const realMinutes = filled.events.filter((event) => event.scoring && event.minute && !/^约/.test(event.minute)).map((event) => event.minute);
const fillers = filled.events.filter((event) => event.scoring && (!event.minute || /^约/.test(event.minute)));
check("real minutes stay on the three known goals", realMinutes.join(",") === "25',36',62'", realMinutes.join(","));
check("fillers only cover the missing three goals", fillers.length === 3, String(fillers.length));
check("known goals are home after score inference", filled.events.filter((event) => ["25'", "36'", "62'"].includes(event.minute)).every((event) => event.teamId === "194818"), JSON.stringify(filled.events));
check("missing goals are away fillers", fillers.every((event) => event.teamId === "956604"), JSON.stringify(fillers));
const later = ensureGoalEvents({ ...filled, minute: "90'", statusText: "90'" });
check("filler minutes stay put on the next render", later.events.filter((event) => !event.minute || /^约/.test(event.minute)).map((event) => event.minute).join(",") === fillers.map((event) => event.minute).join(","), later.events.map((event) => event.minute).join(","));
const scored = runningScores(later).filter((row) => row.event.scoring);
const last = scored.at(-1);
check("running score ends at 3-3", last?.home === 3 && last?.away === 3, `${last?.home}-${last?.away}`);
check("first goal running score is 1-0", scored[0]?.home === 1 && scored[0]?.away === 0, `${scored[0]?.home}-${scored[0]?.away}`);
const lines = buildLiveCommentary(later).filter((line) => line.includes("进球"));
check("commentary no longer writes away goals as 0-1", lines.every((line) => !/当前比分 0:[123]/.test(line)), lines.join(" | "));
check("progress marks use real and stored minutes", progressMarks(later).map((mark) => mark.minute).sort((a, b) => a - b).join(",") === later.events.filter((event) => event.scoring && event.minute).map((event) => Number(String(event.minute).replace(/[^\d]/g, ""))).sort((a, b) => a - b).join(","), progressMarks(later).map((mark) => mark.label).join(","));

resetLiveGoalsForTest();
const at66 = recordLiveGoals(match({
  id: "bf-13668227-live",
  state: "in",
  minute: "66'",
  statusText: "66'",
  htHome: 2,
  htAway: 0,
  home: side("194818", "Ha Tinh U19", "河静 U19", 3),
  away: side("956604", "PVF-CAND U19", "越南人民公安 U19", 1),
  events: [
    { minute: "25'", type: "goal", teamId: "194818", player: "主队进球", text: "进球", scoring: true, unnamed: true },
    { minute: "36'", type: "goal", teamId: "194818", player: "主队进球", text: "进球", scoring: true, unnamed: true },
    { minute: "62'", type: "goal", teamId: "194818", player: "主队进球", text: "进球", scoring: true, unnamed: true },
  ],
}));
check("away goal records the minute it happened", at66.events.some((event) => event.teamId === "956604" && event.minute === "约66'"), at66.events.map((event) => event.minute).join(","));
const at73 = recordLiveGoals({
  ...at66,
  minute: "73'",
  statusText: "73'",
  away: { ...at66.away, score: 2 },
  events: at66.events.filter((event) => !/^约/.test(event.minute)),
});
const at82 = recordLiveGoals({
  ...at73,
  minute: "82'",
  statusText: "82'",
  away: { ...at73.away, score: 3 },
  events: at73.events.filter((event) => !/^约/.test(event.minute)),
});
const at89 = ensureGoalEvents({ ...at82, minute: "89'", statusText: "89'" });
const kept = at89.events.filter((event) => event.teamId === "956604").map((event) => event.minute).sort();
check("stored away minutes stay 66/73/82", kept.join(",") === "约66',约73',约82'", kept.join(","));
check("real home goals are not given extra approx minutes", at89.events.filter((event) => event.teamId === "194818").every((event) => !/^约/.test(event.minute)), at89.events.map((event) => `${event.minute}:${event.teamId}`).join(","));

const covered = ensureGoalEvents(match({
  id: "bf-covered",
  state: "in",
  minute: "80'",
  statusText: "80'",
  home: side("h", "Home", "主队", 1),
  away: side("a", "Away", "客队", 0),
  events: [
    { minute: "12'", type: "goal", teamId: "h", player: "Scorer", text: "进球", scoring: true },
    { minute: "约80'", type: "goal", teamId: "h", player: "主队进球", text: "进球", scoring: true, unnamed: true },
  ],
}));
check("real goal drops the extra approx filler", covered.events.filter((event) => event.scoring).length === 1 && covered.events[0]?.minute === "12'", JSON.stringify(covered.events));

const names: Array<[string, string, string]> = [
  ["Sektzia Nes Tziona U19", "塞克特齐阿内斯特齐翁阿", "内斯锡奥纳 U19"],
  ["Ankara Keciorengucu U19", "安卡拉凯西奥雷恩古库", "凯西奥伦古库 U19"],
  ["Buyukcekmecegucu U19", "", "布克切克梅杰 U19"],
  ["Esenler Erokspor U19", "", "厄洛克士邦 U19"],
  ["Kartal Bulvarspor U19", "", "布尔瓦尔体育 U19"],
  ["Amanat Baghdad U21", "阿曼阿特巴格赫达德 U21", "巴格达阿曼纳 U21"],
  ["Maleyeit (Kafr El Zayiat)", "马里耶特(卡弗尔阿尔萨伊阿特)", "玛列亚特"],
  ["Al Zawraa U21", "扎夫拉阿 U21", "扎瓦拉 U21"],
  ["Al-Jazeera U21", "亚吉拉安曼 U21", "杰济拉 U21"],
  ["Al-Jazeera U21", "贾泽埃拉 U21", "杰济拉 U21"],
  ["El Obour SC", "埃尔奥伯", "埃尔奥布尔"],
  ["Al-Saqer FC", "萨埃尔", "阿尔萨克尔"],
  ["Al Qanater", "安阿特尔", "加纳特"],
  ["Al-Baqaa U21", "巴阿阿 U21", "巴卡 U21"],
  ["Shabab Al Ordon U21", "沙巴布奥尔多恩 U21", "约旦青年 U21"],
  ["Dubai United U23", "杜巴伊联 U23", "迪拜联 U23"],
  ["Maccabi Kishronot Hadera (W)", "马卡比基斯赫罗诺特哈德洛女足", "哈德拉马卡比女足"],
  ["Negeri Sembilan II", "纳格瑞森美兰II队", "森美兰II队"],
  ["The Elite Ladies FC (W)", "精英女足FC女足", "精英女足"],
];
for (const [english, chinese, expected] of names) {
  const got = localizeTeamName(english, chinese);
  check(`name ${english}`, got === expected, got);
  check(`suffix once ${english}`, !/女足.*女足|U21.*U21|II队.*II/.test(got), got);
}

const elite = localizeMatchNames(match({
  id: "elite",
  leagueName: "Zambia Women Super League",
  leagueNameZh: "赞比亚女超",
  home: side("h", "The Elite Ladies FC (W)", "精英女足FC"),
  away: side("a", "Green Eagles FC (W)", "绿鹰女足"),
}));
check("elite ladies does not repeat 女足", elite.home.nameZh === "精英女足", elite.home.nameZh);

const today = formatSingaporeDate();
const focus = todayFocusMatches([
  match({
    id: "live-minor",
    state: "in",
    minute: "20'",
    statusText: "20'",
    leagueName: "Vietnam U19",
    leagueNameZh: "越南U19",
    singaporeDate: today,
    home: side("h1", "A", "甲", 1),
    away: side("a1", "B", "乙", 0),
  }),
  match({
    id: "epl-done",
    state: "post",
    statusText: "完场",
    leagueSlug: "eng.1",
    leagueName: "English Premier League",
    leagueNameZh: "英超",
    singaporeDate: today,
    kickoff: "2026-12-29T19:30:00.000Z",
    kickoffTime: "03:30",
    home: side("h3", "Hull City", "赫尔城", 0),
    away: side("a3", "Leeds", "利兹联", 5),
  }),
  match({
    id: "epl",
    state: "pre",
    leagueSlug: "eng.1",
    leagueName: "English Premier League",
    leagueNameZh: "英超",
    singaporeDate: today,
    kickoffTime: "03:30",
    home: side("h2", "Manchester United", "曼联"),
    away: side("a2", "Sunderland", "桑德兰"),
  }),
]);
check("today focus keeps premier league visible", focus.some((item) => item.id === "epl"), focus.map((item) => item.id).join(","));
check("today focus ranks upcoming premier league ahead of finished games", focus[0]?.id === "epl", focus.map((item) => item.id).join(","));

const futureKick = new Date(Date.now() + 6 * 60 * 60_000).toISOString();
const benficaB = match({
  id: "ls-1816786",
  state: "pre",
  kickoff: futureKick,
  betsEventId: "12154198",
  htHome: 2,
  htAway: 1,
  leagueName: "Liga Portugal 2",
  leagueNameZh: "葡甲",
  home: side("bh", "Benfica B", "本菲卡二队", 3),
  away: side("ba", "Sporting CP B", "葡萄牙体育二队", 1),
  events: [{ minute: "25'", type: "goal", teamId: "bh", player: "主队进球", text: "进球", scoring: true }],
});
const blanked = blankFuturePrematch(benficaB);
check("future pre score is cleared", blanked.home.score == null && blanked.away.score == null && blanked.htHome == null && blanked.events.length === 0);

const mappedUpcoming = mapBetsFootball({
  id: "13667438",
  time: Math.floor((Date.now() + 5 * 60 * 60_000) / 1000),
  time_status: "0",
  ss: "2-3",
  scores: { 1: { home: "1", away: "0" } },
  home: { name: "Al-Arabi Irbid U21" },
  away: { name: "Al-Hussein SC U21" },
  league: { name: "Jordan Shield Cup" },
  events: [{ text: "12' - 1st Goal - (Al-Arabi Irbid U21) -" }],
});
check("upcoming bets score stays empty", mappedUpcoming?.state === "pre" && mappedUpcoming.home.score == null && mappedUpcoming.htHome == null && mappedUpcoming.events.length === 0, `${mappedUpcoming?.home.score} ${mappedUpcoming?.events.length}`);

const firstTeam = match({
  id: "ls-1816484",
  state: "post",
  kickoff: new Date(Date.now() - 20 * 60 * 60_000).toISOString(),
  betsEventId: "13633793",
  home: side("h", "Benfica", "本菲卡", 3),
  away: side("a", "Sporting CP", "葡萄牙体育", 1),
});
const women = match({
  id: "ls-1884888",
  state: "post",
  kickoff: new Date(Date.parse(futureKick) - 3 * 60 * 60_000).toISOString(),
  betsEventId: "13016089",
  leagueName: "A-League Women",
  home: side("wh", "Brisbane Roar FC W", "布里斯班狮吼女足", 0),
  away: side("wa", "Perth Glory W", "珀斯光荣女足", 1),
});
const men = match({
  id: "ls-1843528",
  state: "pre",
  kickoff: futureKick,
  leagueName: "A-League Men",
  home: side("mh", "Brisbane Roar FC", "昆士兰狮吼"),
  away: side("ma", "Perth Glory", "珀斯光荣"),
});
check("reserve side does not alias first team", !aliasTeamsMatch("Benfica B", "Benfica") && !aliasTeamsMatch("本菲卡二队", "本菲卡"));
check("women side does not alias men", !aliasTeamsMatch("Brisbane Roar FC W", "Brisbane Roar FC"));

const held = preserveMatchProgress(benficaB, { ...benficaB, home: { ...benficaB.home, score: null }, away: { ...benficaB.away, score: null }, htHome: null, htAway: null, events: [] });
check("future pre does not keep a previous score", held.home.score == null && held.htHome == null && held.events.length === 0);

const mergedEvents = mergeMatchEvents(
  [{ minute: "26'", type: "goal", teamId: "a", player: "客队进球", text: "进球", scoring: true, unnamed: true }],
  [{ minute: "约26'", type: "goal", teamId: "a", player: "客队进球", text: "进球", scoring: true, unnamed: true }],
  "h",
  "a",
);
check("real minute replaces approx duplicate", mergedEvents.length === 1 && mergedEvents[0]?.minute === "26'", mergedEvents.map((event) => event.minute).join(","));

resetLiveGoalsForTest();
const academy = ensureGoalEvents(match({
  id: "bf-13668474",
  state: "in",
  minute: "37'",
  statusText: "37'",
  home: side("h", "PVF", "越南足球学院 U19", 0),
  away: side("a", "Hanoi Police", "河内公安 U19", 1),
  events: [
    { minute: "26'", type: "goal", teamId: "a", player: "客队进球", text: "进球", scoring: true, unnamed: true },
    { minute: "约26'", type: "goal", teamId: "a", player: "客队进球", text: "进球", scoring: true, unnamed: true },
  ],
}));
check("list drops approx when real minute exists", academy.events.filter((event) => event.scoring || event.type === "goal").length === 1 && academy.events.some((event) => event.minute === "26'"), academy.events.map((event) => event.minute).join(","));

resetLiveGoalsForTest();
const haTinhDetail = ensureGoalEvents(reconcileEventSides(match({
  id: "bf-13668227-detail",
  state: "post",
  statusText: "完场",
  htHome: 2,
  htAway: 0,
  home: side("194818", "Ha Tinh U19", "河静 U19", 3),
  away: side("956604", "PVF-CAND U19", "越南人民公安 U19", 3),
  events: [
    { minute: "25'", type: "goal", teamId: "", player: "双方进球", text: "进球", scoring: true, unnamed: true },
    { minute: "36'", type: "goal", teamId: "", player: "双方进球", text: "进球", scoring: true, unnamed: true },
    { minute: "约45'", type: "goal", teamId: "194818", player: "主队进球", text: "进球", scoring: true, unnamed: true },
    { minute: "62'", type: "goal", teamId: "", player: "双方进球", text: "进球", scoring: true, unnamed: true },
    { minute: "约66'", type: "goal", teamId: "956604", player: "客队进球", text: "进球", scoring: true, unnamed: true },
    { minute: "66'", type: "goal", teamId: "", player: "双方进球", text: "进球", scoring: true, unnamed: true },
    { minute: "约73'", type: "goal", teamId: "956604", player: "客队进球", text: "进球", scoring: true, unnamed: true },
    { minute: "73'", type: "goal", teamId: "", player: "双方进球", text: "进球", scoring: true, unnamed: true },
    { minute: "81'", type: "goal", teamId: "", player: "双方进球", text: "进球", scoring: true, unnamed: true },
    { minute: "约82'", type: "goal", teamId: "956604", player: "客队进球", text: "进球", scoring: true, unnamed: true },
  ],
})));
const haTinhGoals = haTinhDetail.events.filter((event) => event.scoring || event.type === "goal");
check("detail keeps six real goal minutes", haTinhGoals.map((event) => event.minute).join(",") === "25',36',62',66',73',81'", haTinhGoals.map((event) => event.minute).join(","));
check("same-minute approx goals are dropped", haTinhGoals.every((event) => !/^约/.test(event.minute)), haTinhGoals.map((event) => event.minute).join(","));
check("approx away side copies onto the real minute", haTinhGoals.filter((event) => event.minute === "66'" || event.minute === "73'" || event.minute === "81'").every((event) => event.teamId === "956604"), JSON.stringify(haTinhGoals));
check("remaining real goals take the home side from the score", haTinhGoals.filter((event) => event.minute === "25'" || event.minute === "36'" || event.minute === "62'").every((event) => event.teamId === "194818"), JSON.stringify(haTinhGoals));

resetLiveGoalsForTest();
const policeList = match({
  id: "bf-13668473",
  state: "in",
  minute: "90+3'",
  statusText: "90+3'",
  home: side("h", "Ho Chi Minh Police U19", "胡志明市公安 U19", 2),
  away: side("a", "Khanh Hoa U19", "庆和 U19", 0),
  events: [
    { minute: "14'", type: "goal", teamId: "h", player: "主队进球", text: "进球", scoring: true, unnamed: true },
    { minute: "约45'", type: "goal", teamId: "h", player: "主队进球", text: "进球", scoring: true, unnamed: true },
  ],
});
const policeSnap: Match = {
  ...policeList,
  events: [
    { minute: "14'", type: "goal", teamId: "h", player: "主队进球", text: "进球", scoring: true, unnamed: true },
    { minute: "60'", type: "goal", teamId: "h", player: "主队进球", text: "进球", scoring: true, unnamed: true },
  ],
};
const written = attachBoardGoals([policeList], [policeSnap])[0];
check("real detail minutes write back to the list", written?.events.filter((event) => event.scoring || event.type === "goal").map((event) => event.minute).join(",") === "14',60'", written?.events.map((event) => event.minute).join(","));

const pending = restoreFutureKickoff(match({
  id: "bf-13226816",
  state: "other",
  statusText: "待定",
  minute: "待定",
  kickoff: futureKick,
  leagueName: "UAE Reserve League",
  leagueNameZh: "阿联酋后备队联",
  home: side("h", "Al Nasr SC U23", "迪拜胜利 U23"),
  away: side("a", "Al Wasl U23", "艾华斯尔 U23"),
}));
check("future u23 with kickoff is upcoming", pending.state === "pre" && pending.statusText === "未开", `${pending.state} ${pending.statusText}`);
const heldPending = preserveMatchProgress(
  match({
    id: "bf-13226816",
    state: "pre",
    statusText: "未开",
    kickoff: futureKick,
    home: side("h", "Al Nasr SC U23", "迪拜胜利 U23"),
    away: side("a", "Al Wasl U23", "艾华斯尔 U23"),
  }),
  match({
    id: "bf-13226816",
    state: "other",
    statusText: "待定",
    minute: "待定",
    kickoff: futureKick,
    home: side("h", "Al Nasr SC U23", "迪拜胜利 U23"),
    away: side("a", "Al Wasl U23", "艾华斯尔 U23"),
  }),
);
check("future pending snapshot cannot hide a valid kickoff", heldPending.state === "pre" && heldPending.statusText === "未开", `${heldPending.state} ${heldPending.statusText}`);
const guardedPending = guardFootballBoard([
  { ...pending, singaporeDate: "2026-12-31", kickoffTime: "20:00" },
  match({
    id: "bf-13226817",
    state: "other",
    statusText: "待定",
    minute: "待定",
    kickoff: futureKick,
    singaporeDate: "2026-12-31",
    kickoffTime: "20:00",
    home: side("h2", "Al Ain SCC U23", "艾因 U23"),
    away: side("a2", "Dubai United U23", "杜巴伊联 U23"),
  }),
], "2026-12-31", "2026-12-30");
check("guard lists future reserve fixtures as upcoming", guardedPending.length === 2 && guardedPending.every((item) => item.state === "pre" && item.statusText === "未开"), guardedPending.map((item) => `${item.id}:${item.statusText}`).join(","));

check("wahda names unify", localizeTeamName("Al-Wahda") === "阿尔瓦赫达" && localizeTeamName("Al Wahda Abu Dhabi") === "阿尔瓦赫达", `${localizeTeamName("Al-Wahda")} ${localizeTeamName("Al Wahda Abu Dhabi")}`);
check("hatta names unify", localizeTeamName("Hatta") === "哈塔" && localizeTeamName("Hatta Dubai") === "哈塔" && localizeTeamName("Hatta Dubai U23") === "哈塔 U23", `${localizeTeamName("Hatta")} ${localizeTeamName("Hatta Dubai")} ${localizeTeamName("Hatta Dubai U23")}`);
check("wahda u23 names unify", localizeTeamName("Al Wahda Abu Dhabi U23") === "阿尔瓦赫达 U23", localizeTeamName("Al Wahda Abu Dhabi U23"));
check("g fc stays readable", localizeTeamName("G FC") === "G FC", localizeTeamName("G FC"));
check("one character translation is rejected", localizeTeamName("G FC", "格") === "G FC", localizeTeamName("G FC", "格"));

resetBetsBudgetForTest();
setBetsBudgetForTest({ remaining: 2000, limit: 3600, minuteCalls: 43 });
check("corner still allowed at 43", betsBudgetAllows("corner"));
setBetsBudgetForTest({ remaining: 2000, limit: 3600, minuteCalls: 46 });
check("corner still allowed after odds pause", betsBudgetAllows("corner") && !betsBudgetAllows("odds"));
setBetsBudgetForTest({ remaining: 2000, limit: 3600, minuteCalls: 48 });
check("corner stops before the minute cap", !betsBudgetAllows("corner") && betsBudgetAllows("live"));
setBetsBudgetForTest({ remaining: 2000, limit: 3600, minuteCalls: 50 });
check("minute cap still blocks corner", !betsBudgetAllows("corner") && !betsBudgetAllows("live"));
resetBetsBudgetForTest();

const collapsed = collapseBetsFixtures([
  match({
    id: "ls-1901347",
    state: "pre",
    kickoff: futureKick,
    singaporeDate: "2026-12-30",
    leagueName: "UAE Pro League",
    leagueNameZh: "阿联酋超",
    home: side("h", "Al-Wahda", "阿尔瓦赫达"),
    away: side("a", "Hatta", "哈塔"),
  }),
  match({
    id: "bf-13424406",
    state: "pre",
    kickoff: futureKick,
    singaporeDate: "2026-12-30",
    betsEventId: "13424406",
    leagueName: "UAE Pro League",
    leagueNameZh: "阿联酋超",
    home: side("h2", "Al Wahda Abu Dhabi", "阿尔瓦达阿布扎比"),
    away: side("a2", "Hatta Dubai", "哈塔杜拜"),
  }),
]);
check("wahda and hatta rows merge", collapsed.length === 1 && collapsed[0]?.id === "ls-1901347" && collapsed[0]?.betsEventId === "13424406", collapsed.map((item) => item.id).join(","));

void mergeBetsIntoBoard([men], [women]).then((rows) => {
  const hit = rows.find((item) => item.id === "ls-1843528");
  check("men fixture does not take women score", hit?.home.score == null && hit?.betsEventId !== "13016089", `${hit?.home.score} ${hit?.betsEventId}`);
  const espnWomen = match({
    id: "401913211",
    state: "post",
    statusText: "完场",
    kickoff: new Date(Date.parse(futureKick) - 3 * 60 * 60_000).toISOString(),
    leagueName: "Australian A-League Women",
    leagueNameZh: "澳女超",
    home: side("ewh", "Brisbane Roar", "布里斯班狮吼", 0),
    away: side("ewa", "Perth Glory", "珀斯光荣", 1),
  });
  void mergeBoards([men], [espnWomen]).then((espnRows) => {
    const espnHit = espnRows.find((item) => item.id === "ls-1843528");
    check("espn women result does not score the men fixture", espnHit?.state === "pre" && espnHit.home.score == null && espnHit.away.score == null, `${espnHit?.state} ${espnHit?.home.score}-${espnHit?.away.score}`);
    const ticked = applyLiveTicks([men], [{
      id: "401913211",
      homeName: "Brisbane Roar",
      awayName: "Perth Glory",
      homeScore: 0,
      awayScore: 1,
      minute: "",
      statusText: "完场",
      state: "post",
      homeYellow: 0,
      awayYellow: 0,
      homeRed: 0,
      awayRed: 0,
      homeCorners: null,
      awayCorners: null,
    }]);
    check("finished women tick does not close the men fixture", ticked[0]?.state === "pre" && ticked[0]?.home.score == null, `${ticked[0]?.state} ${ticked[0]?.home.score}`);
    return mergeBetsIntoBoard(
    [match({
      id: "ls-1901347",
      state: "pre",
      kickoff: futureKick,
      singaporeDate: "2026-12-30",
      leagueName: "UAE Pro League",
      leagueNameZh: "阿联酋超",
      home: side("h", "Al-Wahda", "阿尔瓦赫达"),
      away: side("a", "Hatta", "哈塔"),
    })],
    [match({
      id: "bf-13424406",
      state: "pre",
      kickoff: futureKick,
      singaporeDate: "2026-12-30",
      betsEventId: "13424406",
      leagueName: "UAE Pro League",
      leagueNameZh: "阿联酋超",
      home: side("h2", "Al Wahda Abu Dhabi", "阿尔瓦达阿布扎比"),
      away: side("a2", "Hatta Dubai", "哈塔杜拜"),
    })],
  ).then((merged) => {
    check("merge binds wahda fixture once", merged.length === 1 && merged[0]?.betsEventId === "13424406", merged.map((item) => `${item.id}:${item.betsEventId}`).join(","));
    if (failed) {
      console.error(`${failed} failed`);
      process.exit(1);
    }
    console.log("ok v2.8.3 goals, names, scores, and today focus");
    process.exit(0);
    });
  });
});
