import "./offline-fetch";
import { mapBetsFootball } from "../lib/bets-football";
import { injuriesFromLiveScoreLineups } from "../lib/intel";
import { guardFootballBoard, restoreFutureKickoff, settleOverduePre } from "../lib/live-guard";
import { preserveMatchProgress } from "../lib/live-progress";
import { overlayBoardSnapshot, rememberMatchSnapshots, peekMatchSnapshot } from "../lib/match-snapshot";
import { normalizeMarketBook, preferPricedSide, sideQuotePriced } from "../lib/quote-price";
import { localizeTeamName } from "../lib/zh-names";
import type { MarketBook, Match, MatchDetail } from "../lib/types";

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
    kickoff: new Date(Date.now() + 3 * 60 * 60_000).toISOString(),
    kickoffTime: "21:00",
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
    ...partial,
  };
}

const lineOnly = { line: 10.5, leftEu: null, rightEu: null };
const pricedOpen = { line: 9.5, leftEu: 1.9, rightEu: 1.95 };
check("line-only quote is not priced", !sideQuotePriced(lineOnly));
check("live line falls back to opening water", preferPricedSide(lineOnly, pricedOpen)?.leftEu === 1.9);
check("missing opening water hides the quote", preferPricedSide(lineOnly, lineOnly) == null);

const book = normalizeMarketBook({
  source: "bet365",
  sourceLabel: "Bet365",
  provider: "Bet365",
  ahOpen: { line: -0.5, leftEu: 1.88, rightEu: 1.98 },
  ahLive: { line: -0.5, leftEu: null, rightEu: null },
  ouOpen: { line: 2.5, leftEu: null, rightEu: null },
  ouLive: { line: 2.5, leftEu: null, rightEu: null },
  mlOpen: { homeEu: 1.7, drawEu: 3.6, awayEu: 4.8 },
  mlLive: { homeEu: null, drawEu: null, awayEu: null },
  cornerOpen: pricedOpen,
  cornerLive: lineOnly,
} satisfies MarketBook);
check("handicap live falls back to opening water", book.ahLive?.leftEu === 1.88 && book.ahLive?.rightEu === 1.98);
check("totals without water are hidden", book.ouOpen == null && book.ouLive == null);
check("moneyline live falls back to opening odds", book.mlLive?.homeEu === 1.7);
check("corner live falls back to opening water", book.cornerLive?.line === 9.5 && book.cornerLive?.leftEu === 1.9);

const futureKick = Math.floor((Date.now() + 4 * 60 * 60_000) / 1000);
const futureFixed = mapBetsFootball({
  id: "13223008",
  time: futureKick,
  time_status: "2",
  home: { name: "Dubai United" },
  away: { name: "Al Ain" },
  league: { name: "UAE Pro League" },
});
check("future time_status 2 stays upcoming", futureFixed?.state === "pre" && futureFixed.statusText === "未开", `${futureFixed?.state} ${futureFixed?.statusText}`);

const futureTba = mapBetsFootball({
  id: "12281550",
  time: futureKick,
  time_status: "9",
  home: { name: "Melaka" },
  away: { name: "Johor DT" },
  league: { name: "Malaysia Super League" },
});
check("future time_status 9 stays upcoming", futureTba?.state === "pre" && futureTba.statusText === "未开", `${futureTba?.state} ${futureTba?.statusText}`);

const postponed = mapBetsFootball({
  id: "1",
  time: futureKick,
  time_status: "4",
  home: { name: "Home" },
  away: { name: "Away" },
  league: { name: "League" },
});
check("explicit postponed stays pending", postponed?.state === "other" && postponed.statusText === "延期", `${postponed?.state} ${postponed?.statusText}`);

const cancelled = mapBetsFootball({
  id: "2",
  time: futureKick,
  time_status: "5",
  home: { name: "Home" },
  away: { name: "Away" },
  league: { name: "League" },
});
check("explicit cancelled stays pending", cancelled?.state === "other" && cancelled.statusText === "取消", `${cancelled?.state} ${cancelled?.statusText}`);

const abandoned = mapBetsFootball({
  id: "3",
  time: futureKick,
  time_status: "8",
  home: { name: "Home" },
  away: { name: "Away" },
  league: { name: "League" },
});
check("explicit abandoned stays pending", abandoned?.state === "other" && abandoned.statusText === "中止", `${abandoned?.state} ${abandoned?.statusText}`);

const futurePending = restoreFutureKickoff(match({
  id: "bf-13223008",
  state: "other",
  statusText: "待定",
  minute: "待定",
  home: side("h", "Dubai United", "迪拜联队"),
  away: side("a", "Al Ain", "阿尔艾茵"),
}));
check("future pending returns to upcoming", futurePending.state === "pre" && futurePending.statusText === "未开", `${futurePending.state} ${futurePending.statusText}`);

const futureGuard = guardFootballBoard([match({
  id: "bf-12281550",
  state: "other",
  statusText: "待定",
  home: side("h", "Melaka", "马六甲"),
  away: side("a", "Johor DT", "柔佛DT"),
})], "2026-12-30", "2026-12-30");
check("guard keeps future fixture on the main list", futureGuard[0]?.state === "pre" && futureGuard[0]?.statusText === "未开", `${futureGuard[0]?.state} ${futureGuard[0]?.statusText}`);

const beforeKick = settleOverduePre(match({
  id: "bf-future",
  state: "pre",
  statusText: "未开",
  kickoff: new Date(Date.now() + 20 * 60_000).toISOString(),
  home: side("h", "Home", "主队"),
  away: side("a", "Away", "客队"),
}));
check("overdue rule ignores future kickoff", beforeKick.state === "pre" && beforeKick.statusText === "未开");

const liveList = match({
  id: "ls-1936033",
  state: "in",
  statusText: "67'",
  minute: "67'",
  home: side("h", "Home", "主队", 2),
  away: side("a", "Away", "客队", 0),
  events: [{ minute: "12'", type: "goal", teamId: "h", player: "Scorer", text: "进球", scoring: true }],
});
const staleDetail = {
  ...match({
    id: "ls-1936033",
    state: "pre",
    statusText: "未开",
    home: side("h", "Home", "主队"),
    away: side("a", "Away", "客队"),
  }),
  commentary: [],
} as MatchDetail;
rememberMatchSnapshots([liveList]);
const aligned = overlayBoardSnapshot(staleDetail, peekMatchSnapshot("ls-1936033"));
check("detail follows the live list snapshot", aligned.state === "in" && aligned.home.score === 2 && aligned.away.score === 0, `${aligned.state} ${aligned.home.score}-${aligned.away.score}`);

const held = preserveMatchProgress(liveList, {
  ...liveList,
  events: [{ minute: "约67'", type: "goal", teamId: "h", player: "主队进球", text: "进球", scoring: true, unnamed: true }],
});
check("real goal minutes beat estimates", held.events[0]?.minute === "12'", held.events[0]?.minute);

check("coffee de madrid keeps a chinese name", localizeTeamName("Coffee de Madrid SK U19") === "马德里咖啡 U19", localizeTeamName("Coffee de Madrid SK U19"));

const injuries = injuriesFromLiveScoreLineups({
  Lu: [
    { Tnb: 1, IS: [{ Fn: "Benjamin", Ln: "Lecomte", Pon: "守门员", Pos: 1, PosA: 7, Rs: "跟腱损伤", Rt: 4, Rton: 20270531000000 }] },
    { Tnb: 2, IS: [{ Fn: "Nilson", Ln: "Angulo", Pon: "前锋", Pos: 4, PosA: 8, Rs: "累计黄牌停赛", Rt: 2 }] },
  ],
});
check("livescore injury keeps reason and return", injuries.home[0]?.reason === "跟腱损伤" && injuries.home[0]?.returnText === "5月31日" && injuries.home[0]?.position === "门将" && injuries.home[0]?.kind === "injury", JSON.stringify(injuries.home[0]));
check("livescore suspension is marked", injuries.away[0]?.kind === "suspension" && injuries.away[0]?.name === "Nilson Angulo", JSON.stringify(injuries.away[0]));

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("ok v2.8.2 odds, pending fixtures, progress, and injuries");
process.exit(0);
