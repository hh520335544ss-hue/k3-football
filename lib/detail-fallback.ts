import { loadBetsFootballBoard, loadBetsFootballDetail } from "./bets-football";
import { loadEspnMatchExtras } from "./espn-commentary";
import { mergeMatchEvents } from "./finish";
import { localizeEventLines, toSimplifiedZh } from "./event-zh";
import { loadLiveScoreBoard, loadLiveScoreDetail, loadLiveScoreMatchFacts } from "./livescore";
import { resolveBetsEventId } from "./market";
import {
  detailNeedsBackfill,
  findMatchSnapshot,
  mergeLiveSources,
  overlayBoardSnapshot,
  peekMatchSnapshot,
  rememberMatchSnapshots,
  snapshotAsDetail,
} from "./match-snapshot";
import { formatSingaporeDate, shiftSingaporeDate } from "./time";
import type { Match, MatchDetail } from "./types";
import { localizeMatchNames } from "./zh-names";

function tidyDetailNames(detail: MatchDetail): MatchDetail {
  const named = localizeMatchNames(detail);
  return {
    ...named,
    leagueNameZh: toSimplifiedZh(named.leagueNameZh),
    home: { ...named.home, nameZh: toSimplifiedZh(named.home.nameZh) },
    away: { ...named.away, nameZh: toSimplifiedZh(named.away.nameZh) },
    commentary: localizeEventLines(named.commentary).map(toSimplifiedZh),
    events: named.events.map((event) => ({ ...event, text: localizeEventLines([event.text])[0] || event.text })),
  };
}

function foldName(value: string): string {
  return value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\u4e00-\u9fff]+/g, "");
}

function namesClose(a: string, b: string): boolean {
  const left = foldName(a);
  const right = foldName(b);
  if (!left || !right || left.length < 2 || right.length < 2) return false;
  return left === right || (left.length >= 4 && right.length >= 4 && (left.includes(right) || right.includes(left)));
}

function sameFixture(detail: Match, item: Match): boolean {
  if (item.id === detail.id) return true;
  const kickA = Date.parse(detail.kickoff);
  const kickB = Date.parse(item.kickoff);
  if (Number.isFinite(kickA) && Number.isFinite(kickB) && Math.abs(kickA - kickB) > 3 * 60 * 60 * 1000) return false;
  const home = [detail.home.name, detail.home.nameZh];
  const away = [detail.away.name, detail.away.nameZh];
  const itemHome = [item.home.name, item.home.nameZh];
  const itemAway = [item.away.name, item.away.nameZh];
  const leftWomen = [...home, ...away, detail.leagueName, detail.leagueNameZh].some((name) => /women|woman|ladies|femenino|女|\(\s*w\s*\)|(^|[\s/_-])w$/i.test(name || ""));
  const rightWomen = [...itemHome, ...itemAway, item.leagueName, item.leagueNameZh].some((name) => /women|woman|ladies|femenino|女|\(\s*w\s*\)|(^|[\s/_-])w$/i.test(name || ""));
  if (leftWomen !== rightWomen) return false;
  const direct = home.some((name) => itemHome.some((other) => namesClose(name, other)))
    && away.some((name) => itemAway.some((other) => namesClose(name, other)));
  const swapped = home.some((name) => itemAway.some((other) => namesClose(name, other)))
    && away.some((name) => itemHome.some((other) => namesClose(name, other)));
  return direct || swapped;
}

async function loadBoardDay(day: string, token: string): Promise<Match[]> {
  const [bets, live] = await Promise.allSettled([
    token ? loadBetsFootballBoard(day, token) : Promise.resolve([] as Match[]),
    loadLiveScoreBoard("soccer", day, day === formatSingaporeDate()),
  ]);
  return [
    ...(bets.status === "fulfilled" ? bets.value : []),
    ...(live.status === "fulfilled" ? live.value : []),
  ];
}

function pickBoardHit(detail: MatchDetail, pool: Match[]): Match | null {
  const hits = pool.filter((item) => sameFixture(detail, item));
  hits.sort((a, b) => Number(b.state === "in") - Number(a.state === "in") || Number(Boolean(b.betsEventId || b.id.startsWith("bf-"))) - Number(Boolean(a.betsEventId || a.id.startsWith("bf-"))));
  return hits[0] || null;
}

async function recoverBoardMatch(detail: MatchDetail, token: string): Promise<Match | null> {
  const date = detail.singaporeDate || formatSingaporeDate();
  const primary = await loadBoardDay(date, token);
  rememberMatchSnapshots(primary);
  const direct = pickBoardHit(detail, primary);
  if (direct) return direct;
  const dates = [...new Set([formatSingaporeDate(), shiftSingaporeDate(date, -1), shiftSingaporeDate(date, 1)])].filter((day) => day !== date);
  const boards = await Promise.all(dates.map((day) => loadBoardDay(day, token)));
  const pool = [...primary];
  for (const rows of boards) pool.push(...rows);
  rememberMatchSnapshots(pool);
  return pickBoardHit(detail, pool);
}

function hasStartingLineup(lineups: MatchDetail["lineups"]): boolean {
  return Boolean(lineups && (lineups.home.some((player) => player.starter) || lineups.away.some((player) => player.starter)));
}

function findRememberedLiveScore(detail: MatchDetail): Match | null {
  const snap = findMatchSnapshot(detail);
  if (snap?.id.startsWith("ls-") && sameFixture(detail, snap)) return snap;
  return null;
}

async function recoverLiveScoreMatch(detail: MatchDetail): Promise<Match | null> {
  const date = detail.singaporeDate || formatSingaporeDate();
  const dates = [...new Set([date, formatSingaporeDate(), shiftSingaporeDate(date, -1), shiftSingaporeDate(date, 1)])];
  const pool: Match[] = [];
  const boards = await Promise.all(dates.map(async (day) => {
    try {
      return await loadLiveScoreBoard("soccer", day, day === formatSingaporeDate());
    } catch {
      return [] as Match[];
    }
  }));
  for (const rows of boards) pool.push(...rows);
  rememberMatchSnapshots(pool);
  return pool.find((item) => item.id.startsWith("ls-") && sameFixture(detail, item)) || null;
}

export async function backfillMatchDetail(detail: MatchDetail, betsToken: string): Promise<MatchDetail> {
  let snap = findMatchSnapshot(detail);
  let next = overlayBoardSnapshot(detail, snap);
  const namesReady = Boolean(next.home.name && next.away.name && next.home.name !== "待定" && next.away.name !== "待定");
  if ((!snap && !namesReady) || detailNeedsBackfill(next, snap)) {
    try {
      const recovered = await recoverBoardMatch(next, betsToken);
      if (recovered) {
        snap = recovered;
        next = overlayBoardSnapshot(next, recovered);
      }
    } catch {
      /* board recovery is best-effort */
    }
  }
  let betsId = next.betsEventId || snap?.betsEventId || (snap?.id.startsWith("bf-") ? snap.id.slice(3) : "") || (next.id.startsWith("bf-") ? next.id.slice(3) : "");
  if (betsToken && !/^\d{1,12}$/.test(betsId) && namesReady && snap) {
    try {
      betsId = await resolveBetsEventId(next, betsToken, "football");
    } catch {
      betsId = "";
    }
  }
  const staleLive = next.state === "pre" && Boolean(snap && snap.state !== "pre");
  if (betsToken && /^\d{1,12}$/.test(betsId) && (detailNeedsBackfill(detail, snap) || staleLive || next.state === "in" || Boolean(snap && snap.state !== "pre"))) {
    try {
      const bets = await loadBetsFootballDetail(`bf-${betsId}`, betsToken);
      next = mergeLiveSources(next, { ...bets, id: next.id, betsEventId: betsId });
    } catch {
      /* keep the public detail if BetsAPI is briefly unavailable */
    }
  }
  if (snap) next = overlayBoardSnapshot(next, snap);
  if (betsId) next = { ...next, betsEventId: next.betsEventId || betsId };
  const scored = (next.home.score ?? 0) + (next.away.score ?? 0) > 0;
  const eventsMissing = scored && !(next.events || []).some((event) => event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal");
  const eventsNeedNames = eventsMissing || (next.events || []).some((event) => event.unnamed || !event.player || /^(主队|客队|双方)/.test(event.player));
  if ((!hasStartingLineup(next.lineups) || eventsNeedNames) && !next.id.startsWith("ls-")) {
    try {
      const liveHit = (snap?.id.startsWith("ls-") ? snap : null) || findRememberedLiveScore(next) || await recoverLiveScoreMatch(next);
      if (liveHit?.id.startsWith("ls-")) {
        const live = await loadLiveScoreDetail(liveHit.id);
        next = mergeLiveSources(next, { ...live, id: next.id, betsEventId: next.betsEventId || live.betsEventId });
      }
    } catch {
      /* keep the current detail if LiveScore lineups or incidents are briefly unavailable */
    }
  }
  const stillMissing = scored && !(next.events || []).some((event) => event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal");
  const stillUnnamed = stillMissing || (next.events || []).some((event) => event.unnamed || !event.player || /^(主队|客队|双方)/.test(event.player));
  if (stillUnnamed && next.id.startsWith("ls-")) {
    try {
      const facts = await loadLiveScoreMatchFacts(next.id.slice(3), next.state === "in", next.home.id, next.away.id, true);
      if (facts?.events?.length) {
        next = { ...next, events: mergeMatchEvents(next.events || [], facts.events, next.home.id, next.away.id) };
      }
    } catch {
      /* keep the current events if LiveScore incidents are briefly unavailable */
    }
  }
  if (stillUnnamed) {
    try {
      const extras = await loadEspnMatchExtras(next);
      if (extras?.events?.length) {
        next = {
          ...next,
          events: mergeMatchEvents(next.events || [], extras.events, next.home.id, next.away.id),
        };
      }
    } catch {
      /* ESPN incidents are optional when LiveScore or BetsAPI already named the events */
    }
  }
  const aligned = overlayBoardSnapshot(next, findMatchSnapshot(next) || snap);
  rememberMatchSnapshots([aligned]);
  return tidyDetailNames(aligned);
}

export async function detailFromSnapshot(id: string, betsToken: string): Promise<MatchDetail | null> {
  const snap = peekMatchSnapshot(id);
  if (snap) return backfillMatchDetail(snapshotAsDetail(snap.id === id ? snap : { ...snap, id }), betsToken);
  try {
    const recovered = await recoverBoardMatch({
      id,
      betsEventId: id.startsWith("bf-") ? id.slice(3) : undefined,
      leagueId: "",
      leagueSlug: "",
      leagueName: "",
      leagueNameZh: "",
      leagueColor: "",
      kickoff: "",
      kickoffTime: "",
      singaporeDate: formatSingaporeDate(),
      state: "pre",
      statusText: "",
      minute: "",
      clockSeconds: null,
      period: 0,
      home: { id: "", name: "", nameZh: "", shortName: "", abbr: "", logo: "", score: null, corners: null, yellow: 0, red: 0 },
      away: { id: "", name: "", nameZh: "", shortName: "", abbr: "", logo: "", score: null, corners: null, yellow: 0, red: 0 },
      htHome: null,
      htAway: null,
      venue: "",
      events: [],
      stats: null,
      referenceLine: null,
      commentary: [],
    }, betsToken);
    if (recovered) return backfillMatchDetail(snapshotAsDetail(recovered.id === id ? recovered : { ...recovered, id }), betsToken);
  } catch {
    return null;
  }
  return null;
}
