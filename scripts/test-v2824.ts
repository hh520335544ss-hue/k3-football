import { mergeBetsIntoBoard } from "../lib/bets-football";
import { clockConfirmLabel, extraTimeClock, settleFootballClock } from "../lib/football-clock";
import { alignLiveTicks, preferFresher } from "../lib/live-fast";
import { liveMinuteLabel } from "../lib/live-clock";
import { applyLiveTicks } from "../lib/live-ticks";
import { isLowQualityNews, isStarNews } from "../lib/news";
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
    leagueId: "jpn",
    leagueSlug: "ls:日本:天皇杯",
    leagueName: "日本 - 天皇杯",
    leagueNameZh: "天皇杯",
    leagueColor: "#bc002d",
    kickoff: "2027-01-01T04:45:00.000Z",
    kickoffTime: "12:45",
    singaporeDate: "2027-01-01",
    state: "in",
    statusText: "加时 91'",
    minute: "91'",
    clockSeconds: 10,
    clockSyncedAt: Date.parse("2027-01-01T06:41:00.000Z"),
    timerRunning: true,
    period: 3,
    home: side("kas", "Kashima Antlers", "鹿岛鹿角", 0),
    away: side("gam", "Gamba Osaka", "大阪飞脚", 0),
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

const womenCases: Array<[string, string]> = [
  ["Wellington Phoenix (W)", "惠灵顿凤凰女足"],
  ["Wellington Phoenix W", "惠灵顿凤凰女足"],
  ["Wellington Phoenix （W）", "惠灵顿凤凰女足"],
  ["Wellington Phoenix Women", "惠灵顿凤凰女足"],
  ["Newcastle Jets (W)", "纽卡斯尔喷气机女足"],
  ["Newcastle Jets W", "纽卡斯尔喷气机女足"],
  ["Western Sydney Wanderers (W)", "西悉尼流浪者女足"],
  ["Central Coast Mariners (W)", "中央海岸水手女足"],
  ["Brisbane Roar (W)", "布里斯班狮吼女足"],
  ["Perth Glory (W)", "珀斯光荣女足"],
  ["Melbourne City (W)", "墨尔本城女足"],
  ["Melbourne Victory (W)", "墨尔本胜利女足"],
  ["Sydney FC (W)", "悉尼FC女足"],
  ["Adelaide United (W)", "阿德莱德联女足"],
  ["Auckland FC (W)", "奥克兰FC女足"],
  ["Macarthur FC (W)", "麦克阿瑟女足"],
  ["Western United (W)", "西部联女足"],
];

for (const [english, zh] of womenCases) {
  const got = localizeTeamName(english);
  check(`${english} localizes`, got === zh, got);
  check(`${english} does not keep a leftover 夫`, !got.includes("夫"), got);
}

check("cached garbled Wellington women name is replaced", localizeTeamName("Wellington Phoenix W", "韦尔利恩格托恩凤凰夫女足") === "惠灵顿凤凰女足", localizeTeamName("Wellington Phoenix W", "韦尔利恩格托恩凤凰夫女足"));
check("Havant and W stays the club name", localizeTeamName("Havant and W") === "哈文特沃特卢维尔", localizeTeamName("Havant and W"));

const menCases: Array<[string, string]> = [
  ["Wellington Phoenix", "惠灵顿凤凰"],
  ["Newcastle Jets", "纽卡斯尔喷气机"],
  ["Western Sydney Wanderers", "西悉尼流浪者"],
  ["Central Coast Mariners", "中央海岸水手"],
  ["Brisbane Roar", "布里斯班狮吼"],
  ["Perth Glory", "珀斯光荣"],
  ["Melbourne City", "墨尔本城"],
  ["Melbourne Victory", "墨尔本胜利"],
  ["Sydney FC", "悉尼FC"],
  ["Adelaide United", "阿德莱德联"],
  ["Auckland FC", "奥克兰FC"],
  ["Macarthur FC", "麦克阿瑟"],
  ["Western United", "西部联"],
];
for (const [english, zh] of menCases) {
  check(`${english} localizes`, localizeTeamName(english) === zh, localizeTeamName(english));
}

check("channel label 的作品 is dropped", isLowQualityNews("尤文图斯足球俱乐部的作品"));
check("channel label 的视频 is dropped", isLowQualityNews("某某足球的视频"));
check("channel label 发布了 is dropped", isLowQualityNews("尤文图斯足球俱乐部发布了"));
check("short title without action is dropped", isLowQualityNews("今日看点"));
check("real match headline stays", !isLowQualityNews("伊普斯维奇vs切尔西，罗杰斯世界波破门！"));
check("star page rejects channel label", !isStarNews("尤文图斯足球俱乐部的作品", "新浪网"));
check("star page keeps a real star headline", isStarNews("亚马尔伤愈复出，巴萨客战西班牙人迎首战", "懂球帝"));
check("star page drops a club match report without a named star", !isStarNews("伊普斯维奇vs切尔西，罗杰斯世界波破门！", "新浪网"));
check("star page does not treat 梅西阿斯 as 梅西", !isStarNews("伤停速览：热那亚主帅德罗西确认梅西阿斯伤缺数周", "新浪网"));
check("all news still drops channel labels", isLowQualityNews("尤文图斯足球俱乐部的作品"));

const etNow = Date.parse("2027-01-01T06:42:00.000Z");
check("91' is extra time, not stoppage", extraTimeClock("91'", "加时 91'", 3));
check("extra time is not labeled 补时", clockConfirmLabel("91'", "加时 91'", "2027-01-01T04:45:00.000Z", etNow) === "", clockConfirmLabel("91'", "加时 91'", "2027-01-01T04:45:00.000Z", etNow));
const settledEt = settleFootballClock(match({ id: "ls-1935557" }), etNow);
check("extra-time cup stays live", settledEt.state === "in" && settledEt.statusText !== "完场" && settledEt.minute !== "补时" && settledEt.statusText !== "补时", `${settledEt.state} ${settledEt.minute} ${settledEt.statusText}`);
check("extra-time status says 加时", /^加时/.test(settledEt.statusText), settledEt.statusText);
check("client clock shows 加时 during extra time", liveMinuteLabel(match({ id: "ls-1935557" }), undefined, etNow).startsWith("加时"), liveMinuteLabel(match({ id: "ls-1935557" }), undefined, etNow));

const stoppage = settleFootballClock(match({
  id: "ls-stoppage",
  minute: "90+7'",
  statusText: "90+7'",
  period: 2,
  kickoff: "2027-01-01T04:45:00.000Z",
}), Date.parse("2027-01-01T06:30:00.000Z"));
check("90+7 still becomes 补时", stoppage.minute === "补时" && stoppage.state === "in", `${stoppage.state} ${stoppage.minute}`);

const lsLive: LiveTick = {
  id: "ls-1935557",
  homeName: "Kashima Antlers",
  awayName: "Gamba Osaka",
  homeNameZh: "鹿岛鹿角",
  awayNameZh: "大阪飞脚",
  homeScore: 0,
  awayScore: 0,
  minute: "91'",
  statusText: "加时 91'",
  state: "in",
  homeYellow: 0,
  awayYellow: 0,
  homeRed: 0,
  awayRed: 0,
  homeCorners: null,
  awayCorners: null,
  period: 3,
  timerRunning: true,
  clockSyncedAt: etNow,
  kickoff: "2027-01-01T04:45:00.000Z",
};
const bfDone: LiveTick = { ...lsLive, id: "bf-1935557", state: "post", minute: "FT", statusText: "完场", timerRunning: false, period: 2 };
const mergedTick = preferFresher(lsLive, bfDone);
check("LiveScore extra time beats a BetsAPI full-time tick", mergedTick.state === "in" && mergedTick.minute === "91'", `${mergedTick.state} ${mergedTick.minute} ${mergedTick.statusText}`);

const kept = applyLiveTicks([match({ id: "ls-1935557" })], [bfDone]);
check("BetsAPI FT does not close a LiveScore cup still in extra time", kept[0]?.state === "in", `${kept[0]?.state} ${kept[0]?.statusText}`);

const aligned = alignLiveTicks([lsLive], [match({ id: "ls-1935557", state: "post", statusText: "完场", minute: "", timerRunning: false })], etNow);
check("live LiveScore tick is not overwritten by a finished board row", aligned[0]?.state === "in" && aligned[0]?.minute === "91'", `${aligned[0]?.state} ${aligned[0]?.minute}`);

async function main() {
  const extraKickoff = new Date(Date.now() - 117 * 60_000).toISOString();
  const merged = await mergeBetsIntoBoard(
    [match({ id: "ls-1935557", kickoff: extraKickoff })],
    [match({ id: "bf-1935557", betsEventId: "1935557", kickoff: extraKickoff, state: "post", statusText: "完场", minute: "", timerRunning: false, period: 2 })],
  );
  check("board merge keeps the Emperor Cup final live in extra time", merged[0]?.state === "in" && merged[0]?.statusText !== "完场", `${merged[0]?.state} ${merged[0]?.statusText} ${merged[0]?.minute}`);

  if (failed) {
    console.error(`failed ${failed}`);
    process.exit(1);
  }
  console.log("ok v2.8.24 Wellington/A-League names, news title filter, and extra-time cup status");
}

void main();
