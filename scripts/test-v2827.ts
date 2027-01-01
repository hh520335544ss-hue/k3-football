import { collapseBetsFixtures, mergeBetsIntoBoard } from "../lib/bets-football";
import { aliasTeamsMatch } from "../lib/fixture-alias";
import { liveMinuteLabel } from "../lib/live-clock";
import { alignLiveTicks, preferFresher } from "../lib/live-fast";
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
    leagueId: "ksa",
    leagueSlug: "ksa.1",
    leagueName: "Saudi Pro League",
    leagueNameZh: "沙特联",
    leagueColor: "#0369a1",
    kickoff: new Date(Date.now() - 75 * 60_000).toISOString(),
    kickoffTime: "22:00",
    singaporeDate: "2027-01-01",
    state: "in",
    statusText: "51'",
    minute: "51'",
    clockSeconds: 0,
    clockSyncedAt: Date.now(),
    timerRunning: true,
    period: 2,
    home: side("1", "Home", "主队", 0),
    away: side("2", "Away", "客队", 1),
    htHome: 0,
    htAway: 1,
    venue: "",
    events: [],
    stats: null,
    corners: null,
    referenceLine: null,
    ...partial,
  };
}

async function main() {
  const now = Date.now();

  // P1-1: AL Suqoor = NEOM SC merges into single row named 内奥姆 (without merging different clubs)
  check("AL Suqoor aliases to NEOM SC", aliasTeamsMatch("AL Suqoor", "Neom SC") && aliasTeamsMatch("苏乌尔", "内奥姆"));
  check("AL Suqoor localizes to 内奥姆", localizeTeamName("AL Suqoor") === "内奥姆" && localizeTeamName("Neom SC") === "内奥姆");
  const suqoorRow = match({
    id: "ls-1845731",
    kickoff: "2027-01-01T14:00:00.000Z",
    home: side("331851", "AL Suqoor", localizeTeamName("AL Suqoor"), 0),
    away: side("7", "Al-Ahli", "吉达国民", 1),
  });
  const neomBfRow = match({
    id: "bf-13433609",
    betsEventId: "13433609",
    kickoff: "2027-01-01T14:00:00.000Z",
    home: side("b1", "Neom SC", "内奥姆", 0),
    away: side("b2", "Al Ahli", "吉达国民", 1),
  });
  const collapsedNeom = collapseBetsFixtures([suqoorRow, neomBfRow]);
  check("AL Suqoor + Neom SC collapse into 1 row named 内奥姆", collapsedNeom.length === 1 && collapsedNeom[0].home.nameZh === "内奥姆", JSON.stringify(collapsedNeom.map((r) => ({ id: r.id, h: r.home.nameZh }))));

  // P1-2: LiveScore minute stays within <=1 min across ALL paths (even 2-5 min behind BetsAPI/board)
  const ls51: LiveTick = {
    id: "ls-1799419", homeName: "Kiryat Gat", awayName: "Modiin",
    homeScore: 0, awayScore: 1, minute: "51'", statusText: "51'", state: "in",
    homeYellow: 0, awayYellow: 0, homeRed: 0, awayRed: 0, homeCorners: null, awayCorners: null,
    timerRunning: true, period: 2, clockSeconds: 0, clockSyncedAt: now,
    kickoff: new Date(now - 72 * 60_000).toISOString(),
  };
  const bf56: LiveTick = { ...ls51, id: "bf-12086677", minute: "56'", statusText: "56'" };
  check("preferFresher keeps LiveScore 51' over BetsAPI 56'", preferFresher(ls51, bf56).minute === "51'");
  check("preferFresher keeps LiveScore 1st-half 28' over BetsAPI 31'", preferFresher({ ...ls51, minute: "28'", statusText: "28'", period: 1 }, { ...bf56, minute: "31'", statusText: "31'", period: 1 }).minute === "28'");

  const board56 = match({ id: "ls-1799419", betsEventId: "12086677", minute: "56'", statusText: "56'", period: 2 });
  const aligned = alignLiveTicks([ls51], [board56], now);
  check("alignLiveTicks keeps LiveScore 51' over stale board 56'", aligned[0].minute === "51'", aligned[0].minute);

  const board84 = match({ id: "ls-1802616", minute: "84'", statusText: "84'", period: 2, kickoff: new Date(now - 105 * 60_000).toISOString() });
  const ls82Tick: LiveTick = { ...ls51, id: "ls-1802616", minute: "82'", statusText: "82'", kickoff: board84.kickoff };
  check("applyLiveTicks snaps 84' -> LiveScore 82' (2-min diff)", applyLiveTicks([board84], [ls82Tick])[0].minute === "82'");
  check("preserveMatchProgress snaps 84' -> LiveScore 82'", preserveMatchProgress(board84, { ...board84, minute: "82'", statusText: "82'" }).minute === "82'");

  // Client-side ticking snaps 84 -> 82 and caps local drift to +1 min
  const m84 = match({ id: "ls-1802616-c", minute: "84'", statusText: "84'", kickoff: new Date(now - 105 * 60_000).toISOString(), clockSyncedAt: now });
  check("liveMinuteLabel shows 84", liveMinuteLabel(m84, now, now) === "84");
  const m82 = { ...m84, minute: "82'", statusText: "82'" };
  check("liveMinuteLabel snaps 84 -> 82", liveMinuteLabel(m82, now, now) === "82");
  check("liveMinuteLabel caps local drift on ls- match to +1 min", liveMinuteLabel(m82, now, now + 4 * 60_000) === "83");

  // P1-3: LiveScore NS match (ls-1807134) is NOT promoted to live by a bare BetsAPI 0-0 timer
  const lsNs = match({
    id: "ls-1807134",
    state: "pre",
    minute: "",
    statusText: "未开",
    timerRunning: false,
    period: 0,
    kickoff: new Date(now - 40 * 60_000).toISOString(),
    home: side("h1", "Harland & Wolff Welders", "哈兰德&沃尔夫焊工", null),
    away: side("a1", "Glenavon", "格伦纳万", null),
    htHome: null,
    htAway: null,
  });
  const bfBareLive = match({
    id: "bf-12109675",
    betsEventId: "12109675",
    state: "in",
    minute: "39'",
    statusText: "39'",
    timerRunning: true,
    period: 1,
    kickoff: lsNs.kickoff,
    home: side("bh", "Welders", "韦德斯", 0),
    away: side("ba", "Glenavon", "格伦纳万", 0),
    htHome: null,
    htAway: null,
  });
  const collapsedNs = collapseBetsFixtures([lsNs, bfBareLive]);
  check("collapseBetsFixtures keeps LiveScore NS as 未开 over bare BetsAPI 0-0 timer", collapsedNs.length === 1 && collapsedNs[0].state === "pre" && collapsedNs[0].minute === "", JSON.stringify(collapsedNs[0]));
  const mergedNs = await mergeBetsIntoBoard([lsNs], [bfBareLive]);
  check("mergeBetsIntoBoard keeps LiveScore NS as 未开 over bare BetsAPI 0-0 timer", mergedNs[0].state === "pre" && mergedNs[0].minute === "", JSON.stringify({ s: mergedNs[0].state, m: mergedNs[0].minute }));
  const bfBareTick: LiveTick = {
    id: "bf-12109675", homeName: "Welders", awayName: "Glenavon",
    homeScore: 0, awayScore: 0, minute: "39'", statusText: "39'", state: "in",
    homeYellow: 0, awayYellow: 0, homeRed: 0, awayRed: 0, homeCorners: null, awayCorners: null,
    timerRunning: true, period: 1, clockSyncedAt: now, kickoff: lsNs.kickoff,
  };
  check("applyLiveTicks does not promote LiveScore NS from bare BetsAPI 0-0 tick", applyLiveTicks([lsNs], [bfBareTick])[0].state === "pre");
  check("alignLiveTicks keeps LiveScore NS as pre over bare BetsAPI 0-0 tick", alignLiveTicks([bfBareTick], [lsNs], now)[0].state === "pre");

  // P2-1: Chinese names
  const nameChecks: Array<[string, string]> = [
    ["Maccabi Neve Shaanan Eldad", "内夫沙南马卡比"],
    ["Hapoel Ironi Baqa Al Gharbiyye", "巴卡加尔比耶工人"],
    ["Madaris AL Khader U20", "哈德尔学校 U20"],
    ["Hawassa City FC", "阿瓦萨城"],
    ["Chattogram City FC", "吉大港城"],
    ["Asia Lion FC", "亚洲雄狮"],
    ["Royal Dagon FC", "皇家达贡"],
  ];
  for (const [en, expected] of nameChecks) {
    const got = localizeTeamName(en);
    check(`name ${en} -> ${expected}`, got === expected, `got ${got}`);
  }

  if (failed) {
    console.error(`failed ${failed}`);
    process.exit(1);
  }
  console.log("ok v2.8.27 Neom/Suqoor merge, LiveScore clock lock, NS guard, and Chinese names");
}
void main();
