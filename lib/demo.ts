import type { Match, MatchDetail } from "./types";
import { formatSingaporeDate, formatSingaporeTime } from "./time";

function baseDemo(now: Date): Match[] {
  const kick = new Date(now.getTime() - 28 * 60_000).toISOString();
  const later = new Date(now.getTime() + 50 * 60_000).toISOString();
  const day = formatSingaporeDate(now);
  return [
    {
      id: "demo-1",
      leagueId: "demo",
      leagueSlug: "demo",
      leagueName: "Demo League",
      leagueNameZh: "演练联赛",
      leagueColor: "#0f766e",
      kickoff: kick,
      kickoffTime: formatSingaporeTime(kick),
      singaporeDate: day,
      state: "in",
      statusText: "28'",
      minute: "28'",
      clockSeconds: 28 * 60,
      period: 1,
      home: side("d-h1", "演练主队", 0, 2, 1, 0),
      away: side("d-a1", "演练客队", 0, 1, 0, 0),
      htHome: null,
      htAway: null,
      venue: "演练球场",
      events: [
        { minute: "9'", type: "corner", teamId: "d-h1", player: "演练主队", text: "演练主队 角球", scoring: false },
        { minute: "12'", type: "yellow", teamId: "d-a1", player: "演练客队", text: "演练客队 黄牌", scoring: false },
        { minute: "18'", type: "corner", teamId: "d-a1", player: "演练客队", text: "演练客队 角球", scoring: false },
        { minute: "21'", type: "sub", teamId: "d-h1", player: "演练主队", text: "演练主队 换人", scoring: false },
        { minute: "26'", type: "corner", teamId: "d-h1", player: "演练主队", text: "演练主队 角球", scoring: false },
      ],
      stats: {
        possession: [54, 46],
        shots: [6, 3],
        shotsOnTarget: [2, 1],
        corners: [2, 1],
        fouls: [4, 5],
      },
      referenceLine: null,
      demo: true,
    },
    {
      id: "demo-pen",
      leagueId: "demo",
      leagueSlug: "demo",
      leagueName: "Demo League",
      leagueNameZh: "演练联赛",
      leagueColor: "#0f766e",
      kickoff: kick,
      kickoffTime: formatSingaporeTime(kick),
      singaporeDate: day,
      state: "in",
      statusText: "点球",
      minute: "点",
      clockSeconds: null,
      timerRunning: false,
      period: 5,
      home: side("d-hp", "演练主队", 1, 4, 1, 0),
      away: side("d-ap", "演练客队", 1, 3, 2, 0),
      htHome: 0,
      htAway: 1,
      penaltyHome: 2,
      penaltyAway: 2,
      penaltyKicks: { home: ["scored", "scored", "missed"], away: ["missed", "scored", "scored"] },
      venue: "演练球场",
      events: [
        { minute: "点", type: "penalty", teamId: "d-hp", player: "演练主队", text: "点球大战 命中", scoring: true },
        { minute: "点", type: "other", teamId: "d-ap", player: "演练客队", text: "点球大战 射失", scoring: false },
        { minute: "点", type: "penalty", teamId: "d-hp", player: "演练主队", text: "点球大战 命中", scoring: true },
        { minute: "点", type: "penalty", teamId: "d-ap", player: "演练客队", text: "点球大战 命中", scoring: true },
        { minute: "点", type: "other", teamId: "d-hp", player: "演练主队", text: "点球大战 射失", scoring: false },
        { minute: "点", type: "penalty", teamId: "d-ap", player: "演练客队", text: "点球大战 命中", scoring: true },
      ],
      stats: null,
      referenceLine: null,
      demo: true,
    },
    {
      id: "demo-pen-total",
      leagueId: "demo",
      leagueSlug: "demo",
      leagueName: "Demo League",
      leagueNameZh: "演练联赛",
      leagueColor: "#0f766e",
      kickoff: kick,
      kickoffTime: formatSingaporeTime(kick),
      singaporeDate: day,
      state: "in",
      statusText: "点球",
      minute: "点",
      clockSeconds: null,
      timerRunning: false,
      period: 5,
      home: side("d-ht", "演练主队", 1, 4, 1, 0),
      away: side("d-at", "演练客队", 1, 3, 2, 0),
      htHome: 0,
      htAway: 1,
      penaltyHome: 2,
      penaltyAway: 4,
      penaltyKicks: null,
      venue: "演练球场",
      events: [
        { minute: "67'", type: "goal", teamId: "d-at", player: "演练客队", text: "演练客队 进球", scoring: true },
        { minute: "81'", type: "goal", teamId: "d-ht", player: "演练主队", text: "演练主队 进球", scoring: true },
      ],
      stats: null,
      referenceLine: null,
      demo: true,
    },
    {
      id: "demo-2",
      leagueId: "demo",
      leagueSlug: "demo",
      leagueName: "Demo League",
      leagueNameZh: "演练联赛",
      leagueColor: "#0f766e",
      kickoff: later,
      kickoffTime: formatSingaporeTime(later),
      singaporeDate: day,
      state: "pre",
      statusText: "未开",
      minute: "",
      clockSeconds: null,
      period: 0,
      home: side("d-h2", "演练红队", null, null, 0, 0),
      away: side("d-a2", "演练蓝队", null, null, 0, 0),
      htHome: null,
      htAway: null,
      venue: "演练球场",
      events: [],
      stats: null,
      referenceLine: null,
      demo: true,
    },
  ];
}

function side(
  id: string,
  name: string,
  score: number | null,
  corners: number | null,
  yellow: number,
  red: number,
) {
  return {
    id,
    name,
    nameZh: name,
    shortName: name,
    abbr: name.slice(0, 2),
    logo: "",
    score,
    corners,
    yellow,
    red,
    rank: null,
  };
}

export function createDemoMatches(now = new Date()): Match[] {
  return baseDemo(now);
}

export function demoDetail(match: Match): MatchDetail {
  const starters = (prefix: string) =>
    ["门将", "后卫", "后卫", "后卫", "后卫", "中场", "中场", "中场", "前锋", "前锋", "前锋"].map((position, index) => ({
      name: `${prefix}${index + 1}号`,
      jersey: String(index + 1),
      starter: true,
      position,
    }));
  return {
    ...match,
    commentary: match.events.map((event) => `${event.minute} ${event.text}`),
    lineups: {
      homeFormation: "4-3-3",
      awayFormation: "4-3-3",
      home: starters("演练主队"),
      away: starters("演练客队"),
    },
  };
}

export function tickDemoMatches(matches: Match[], tick: number): Match[] {
  return matches.map((match) => {
    if (!match.demo || match.state !== "in" || match.id === "demo-pen" || match.id === "demo-pen-total") return match;
    const minuteNum = Math.min(90, 28 + tick);
    const period = minuteNum >= 46 ? 2 : 1;
    const htReached = minuteNum >= 45;
    let home = match.home.score ?? 0;
    let away = match.away.score ?? 0;
    // Scripted goals so alert testing is predictable: 32' home, 51' away.
    if (minuteNum >= 32) home = Math.max(home, 1);
    if (minuteNum >= 51) away = Math.max(away, 1);
    const events = [...match.events];
    if (home >= 1 && !events.some((event) => event.type === "goal" && event.teamId === match.home.id)) {
      events.push({ minute: "32'", type: "goal", teamId: match.home.id, player: match.home.nameZh, text: "演练主队 进球", scoring: true });
    }
    if (away >= 1 && !events.some((event) => event.type === "goal" && event.teamId === match.away.id)) {
      events.push({ minute: "51'", type: "goal", teamId: match.away.id, player: match.away.nameZh, text: "演练客队 进球", scoring: true });
    }
    const awayRed = minuteNum >= 36 ? 1 : 0;
    if (awayRed && !events.some((event) => event.type === "red" && event.teamId === match.away.id)) {
      events.push({ minute: "36'", type: "red", teamId: match.away.id, player: match.away.nameZh, text: "演练客队 红牌", scoring: false });
    }
    const htHome = htReached ? 1 : null;
    const htAway = htReached ? 0 : null;
    const finished = minuteNum >= 90;
    return {
      ...match,
      state: finished ? "post" : "in",
      period: finished ? 2 : period,
      minute: finished ? "" : `${minuteNum}'`,
      statusText: finished ? "完场" : `${minuteNum}'`,
      clockSeconds: minuteNum * 60,
      events,
      home: { ...match.home, score: home, corners: 2 + Math.floor(tick / 8) },
      away: { ...match.away, score: away, red: minuteNum >= 36 ? 1 : 0 },
      corners: { home: 2 + Math.floor(tick / 8), away: match.away.corners ?? 1 },
      redCards: { home: 0, away: minuteNum >= 36 ? 1 : 0 },
      htHome,
      htAway,
    };
  });
}
