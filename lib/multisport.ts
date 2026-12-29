import { fetchBetsApi } from "./bets-client";
import { cacheGet, cacheGetStale, cacheSet } from "./cache";
import { basketballEspnClock, basketballStatusZh, loadLiveScoreBoard, mergeBoards } from "./livescore";
import { parseEspnMarket, referenceFromMarket } from "./market";
import { teamNameZh } from "./teams-zh";
import { espnDatesForSingaporeDay, formatSingaporeDate, formatSingaporeTime, shiftSingaporeDate, singaporeDateOf } from "./time";
import type { Match, MatchDetail, MatchState, PeriodScore, SportId, StatLine, TeamSide } from "./types";

const UA = "Mozilla/5.0 (compatible; LvyinDingpan/1.0)";
const BOARD_TTL_MS = 20_000;
const LIVE_BOARD_TTL_MS = 3_500;

type Json = Record<string, unknown>;

export interface SportKeys {
  apiSports?: string;
  pandascore?: string;
  betsapi?: string;
}

function asRecord(value: unknown): Json {
  return value && typeof value === "object" ? (value as Json) : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function str(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

async function fetchJson(url: string, headers: Record<string, string> = {}): Promise<Json> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json", ...headers },
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`upstream ${res.status}`);
    return (await res.json()) as Json;
  } finally {
    clearTimeout(timer);
  }
}

function mapState(state: string): MatchState {
  if (state === "pre" || state === "in" || state === "post") return state;
  return "other";
}

function sideFrom(competitor: Json, fallbackName: string): TeamSide {
  const team = asRecord(competitor.team);
  const athlete = asRecord(competitor.athlete);
  const name = str(team.displayName || team.shortDisplayName || athlete.displayName || fallbackName);
  const logo = str(team.logo || athlete.flag || asRecord(athlete.headshot).href);
  return {
    id: str(team.id || athlete.id || competitor.id),
    name,
    nameZh: teamNameZh(name),
    shortName: str(team.shortDisplayName || team.abbreviation || name),
    abbr: str(team.abbreviation || name.slice(0, 3)),
    logo: /^https:\/\//.test(logo) ? logo : "",
    score: num(competitor.score),
    corners: null,
    yellow: 0,
    red: 0,
    rank: null,
  };
}

function periodsFrom(home: Json, away: Json, prefix: string): PeriodScore[] {
  const homeLines = asArray(home.linescores).map(asRecord);
  const awayLines = asArray(away.linescores).map(asRecord);
  const count = Math.max(homeLines.length, awayLines.length);
  const periods: PeriodScore[] = [];
  for (let i = 0; i < count; i += 1) {
    periods.push({
      label: `${prefix}${i + 1}`,
      home: num(homeLines[i]?.value ?? homeLines[i]?.displayValue),
      away: num(awayLines[i]?.value ?? awayLines[i]?.displayValue),
    });
  }
  return periods;
}

function statusText(state: MatchState, detail: string): string {
  if (state === "post") return "完场";
  if (state === "pre") return "未开";
  if (/half/i.test(detail)) return "中场";
  return detail || "进行中";
}

function keepForDate(match: Match, singaporeDate: string, includeLive: boolean): boolean {
  return match.singaporeDate === singaporeDate || (includeLive && match.state === "in");
}

function sortMatches(matches: Match[]): Match[] {
  return matches.sort((a, b) => {
    const rank = (match: Match) => (match.state === "in" ? 0 : match.state === "pre" ? 1 : 2);
    const diff = rank(a) - rank(b);
    return diff !== 0 ? diff : a.kickoff.localeCompare(b.kickoff);
  });
}

async function loadEspnEvents(urls: string[]): Promise<Json[]> {
  const results = await Promise.allSettled(urls.map((url) => fetchJson(url)));
  const events: Json[] = [];
  for (const result of results) {
    if (result.status !== "fulfilled") continue;
    for (const raw of asArray(result.value.events)) events.push(asRecord(raw));
  }
  return events;
}

function basketballMatch(event: Json, league: { id: string; slug: string; name: string; nameZh: string; color: string }): Match | null {
  const comp = asRecord(asArray(event.competitions)[0]);
  const competitors = asArray(comp.competitors).map(asRecord);
  const homeC = competitors.find((row) => str(row.homeAway) === "home") || competitors[0];
  const awayC = competitors.find((row) => str(row.homeAway) === "away") || competitors[1];
  if (!homeC || !awayC) return null;
  const status = asRecord(comp.status || event.status);
  const type = asRecord(status.type);
  const state = mapState(str(type.state));
  const kickoff = str(event.date || comp.date);
  const detail = str(type.shortDetail || type.detail);
  const period = num(status.period) || 0;
  const clock = str(status.displayClock);
  const liveLabel = state === "in" ? basketballEspnClock(period, clock, detail) : "";
  return {
    id: `bb-${league.slug}-${str(event.id)}`,
    sport: "basketball",
    leagueId: league.id,
    leagueSlug: league.slug,
    leagueName: league.name,
    leagueNameZh: league.nameZh,
    leagueColor: league.color,
    kickoff,
    kickoffTime: formatSingaporeTime(kickoff),
    singaporeDate: singaporeDateOf(kickoff),
    state,
    statusText: state === "in" ? liveLabel : statusText(state, detail),
    minute: state === "in" ? liveLabel : "",
    clockSeconds: num(status.clock),
    period,
    home: sideFrom(homeC, "主队"),
    away: sideFrom(awayC, "客队"),
    htHome: null,
    htAway: null,
    venue: str(asRecord(comp.venue).fullName),
    events: [],
    stats: null,
    referenceLine: referenceFromMarket(parseEspnMarket(comp.odds)),
    market: parseEspnMarket(comp.odds),
    hasLiveOdds: Boolean(parseEspnMarket(comp.odds)),
    periods: periodsFrom(homeC, awayC, "Q"),
  };
}

function baseballMatch(event: Json): Match | null {
  const comp = asRecord(asArray(event.competitions)[0]);
  const competitors = asArray(comp.competitors).map(asRecord);
  const homeC = competitors.find((row) => str(row.homeAway) === "home") || competitors[0];
  const awayC = competitors.find((row) => str(row.homeAway) === "away") || competitors[1];
  if (!homeC || !awayC) return null;
  const status = asRecord(comp.status || event.status);
  const type = asRecord(status.type);
  const state = mapState(str(type.state));
  const kickoff = str(event.date || comp.date);
  const detail = str(type.shortDetail || type.detail);
  return {
    id: `bs-mlb-${str(event.id)}`,
    sport: "baseball",
    leagueId: "mlb",
    leagueSlug: "mlb",
    leagueName: "MLB",
    leagueNameZh: "美国职棒",
    leagueColor: "#0f3d7a",
    kickoff,
    kickoffTime: formatSingaporeTime(kickoff),
    singaporeDate: singaporeDateOf(kickoff),
    state,
    statusText: statusText(state, detail),
    minute: state === "in" ? detail : "",
    clockSeconds: null,
    period: num(status.period) || 0,
    home: sideFrom(homeC, "主队"),
    away: sideFrom(awayC, "客队"),
    htHome: null,
    htAway: null,
    venue: str(asRecord(comp.venue).fullName),
    events: [],
    stats: null,
    referenceLine: null,
    periods: periodsFrom(homeC, awayC, ""),
  };
}

function tennisMatches(event: Json, tour: "atp" | "wta"): Match[] {
  const tournament = str(event.name) || (tour === "atp" ? "ATP" : "WTA");
  const matches: Match[] = [];
  for (const group of asArray(event.groupings).map(asRecord)) {
    for (const raw of asArray(group.competitions)) {
      const comp = asRecord(raw);
      const competitors = asArray(comp.competitors).map(asRecord);
      const homeC = competitors.find((row) => str(row.homeAway) === "home") || competitors[0];
      const awayC = competitors.find((row) => str(row.homeAway) === "away") || competitors[1];
      if (!homeC || !awayC || !comp.id) continue;
      const status = asRecord(comp.status);
      const type = asRecord(status.type);
      const state = mapState(str(type.state));
      const kickoff = str(comp.date || comp.startDate || event.date);
      const home = sideFrom(homeC, "选手");
      const away = sideFrom(awayC, "选手");
      const periods = periodsFrom(homeC, awayC, "盘");
      const sets = periods.reduce(
        (acc, period) => {
          if (period.home == null || period.away == null) return acc;
          if (period.home > period.away) acc.home += 1;
          if (period.away > period.home) acc.away += 1;
          return acc;
        },
        { home: 0, away: 0 },
      );
      home.score = home.score ?? (periods.length ? sets.home : null);
      away.score = away.score ?? (periods.length ? sets.away : null);
      matches.push({
        id: `tn-${tour}-${str(comp.id)}`,
        sport: "tennis",
        leagueId: tour,
        leagueSlug: tour,
        leagueName: tournament,
        leagueNameZh: /[\u4e00-\u9fff]/.test(tournament) ? `${tour === "wta" ? "女子网" : "男子网"} · ${tournament}` : (tour === "wta" ? "女子网" : "男子网"),
        leagueColor: tour === "atp" ? "#1d4ed8" : "#be185d",
        kickoff,
        kickoffTime: formatSingaporeTime(kickoff),
        singaporeDate: singaporeDateOf(kickoff),
        state,
        statusText: statusText(state, str(type.shortDetail || type.detail)),
        minute: state === "in" ? str(type.shortDetail) : "",
        clockSeconds: null,
        period: num(status.period) || 0,
        home,
        away,
        htHome: null,
        htAway: null,
        venue: str(asRecord(comp.venue).fullName || asRecord(event.venue).displayName),
        events: [],
        stats: null,
        referenceLine: null,
        periods,
      });
    }
  }
  return matches;
}

async function loadEspnBasketball(date: string): Promise<Match[]> {
  const dates = espnDatesForSingaporeDay(date);
  const groups = [
    {
      league: { id: "nba", slug: "nba", name: "NBA", nameZh: "美职篮", color: "#c2410c" },
      urls: dates.map((day) => `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${day}`),
    },
    {
      league: { id: "ncaab", slug: "ncaab", name: "NCAA", nameZh: "美大学", color: "#9a3412" },
      urls: dates.map((day) => `https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?dates=${day}&limit=200`),
    },
  ];
  const seen = new Set<string>();
  const matches: Match[] = [];
  for (const group of groups) {
    const events = await loadEspnEvents(group.urls);
    for (const event of events) {
      const id = str(event.id);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const match = basketballMatch(event, group.league);
      if (match && keepForDate(match, date, date === formatSingaporeDate())) matches.push(match);
    }
  }
  return matches;
}

async function loadEspnTennis(date: string): Promise<Match[]> {
  const dates = espnDatesForSingaporeDay(date);
  const urls = dates.flatMap((day) => [
    `https://site.api.espn.com/apis/site/v2/sports/tennis/atp/scoreboard?dates=${day}`,
    `https://site.api.espn.com/apis/site/v2/sports/tennis/wta/scoreboard?dates=${day}`,
  ]);
  const results = await Promise.allSettled(urls.map((url) => fetchJson(url)));
  const matches: Match[] = [];
  const seen = new Set<string>();
  results.forEach((result, index) => {
    if (result.status !== "fulfilled") return;
    const tour = index % 2 === 0 ? "atp" : "wta";
    for (const raw of asArray(result.value.events)) {
      for (const match of tennisMatches(asRecord(raw), tour)) {
        if (seen.has(match.id)) continue;
        seen.add(match.id);
        if (keepForDate(match, date, date === formatSingaporeDate())) matches.push(match);
      }
    }
  });
  return matches;
}

function volleyballMatch(event: Json, league: { id: string; slug: string; name: string; nameZh: string; color: string }): Match | null {
  const comp = asRecord(asArray(event.competitions)[0]);
  const competitors = asArray(comp.competitors).map(asRecord);
  const homeC = competitors.find((row) => str(row.homeAway) === "home") || competitors[0];
  const awayC = competitors.find((row) => str(row.homeAway) === "away") || competitors[1];
  if (!homeC || !awayC) return null;
  const status = asRecord(comp.status || event.status);
  const type = asRecord(status.type);
  const state = mapState(str(type.state));
  const kickoff = str(event.date || comp.date);
  const detail = str(type.shortDetail || type.detail);
  return {
    id: `vb-${league.slug}-${str(event.id)}`,
    sport: "volleyball",
    leagueId: league.id,
    leagueSlug: league.slug,
    leagueName: league.name,
    leagueNameZh: league.nameZh,
    leagueColor: league.color,
    kickoff,
    kickoffTime: formatSingaporeTime(kickoff),
    singaporeDate: singaporeDateOf(kickoff),
    state,
    statusText: statusText(state, detail),
    minute: state === "in" ? detail : "",
    clockSeconds: null,
    period: num(status.period) || 0,
    home: sideFrom(homeC, "主队"),
    away: sideFrom(awayC, "客队"),
    htHome: null,
    htAway: null,
    venue: str(asRecord(comp.venue).fullName),
    events: [],
    stats: null,
    referenceLine: null,
    periods: periodsFrom(homeC, awayC, "局"),
  };
}

async function loadEspnVolleyball(date: string): Promise<Match[]> {
  const dates = espnDatesForSingaporeDay(date);
  const groups = [
    {
      league: { id: "ncaavb-m", slug: "ncaavb-m", name: "NCAA Men", nameZh: "美国大学男排", color: "#0f766e" },
      urls: dates.map((day) => `https://site.api.espn.com/apis/site/v2/sports/volleyball/mens-college-volleyball/scoreboard?dates=${day}`),
    },
    {
      league: { id: "ncaavb-w", slug: "ncaavb-w", name: "NCAA Women", nameZh: "美国大学女排", color: "#0e7490" },
      urls: dates.map((day) => `https://site.api.espn.com/apis/site/v2/sports/volleyball/womens-college-volleyball/scoreboard?dates=${day}`),
    },
  ];
  const matches: Match[] = [];
  const seen = new Set<string>();
  for (const group of groups) {
    const events = await loadEspnEvents(group.urls);
    for (const event of events) {
      const id = str(event.id);
      if (!id || seen.has(`${group.league.slug}-${id}`)) continue;
      seen.add(`${group.league.slug}-${id}`);
      const match = volleyballMatch(event, group.league);
      if (match && keepForDate(match, date, date === formatSingaporeDate())) matches.push(match);
    }
  }
  return matches;
}

async function loadEspnBaseball(date: string): Promise<Match[]> {
  const urls = espnDatesForSingaporeDay(date).map((day) => `https://site.api.espn.com/apis/site/v2/sports/baseball/mlb/scoreboard?dates=${day}`);
  const events = await loadEspnEvents(urls);
  const seen = new Set<string>();
  const matches: Match[] = [];
  for (const event of events) {
    const id = str(event.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const match = baseballMatch(event);
    if (match && keepForDate(match, date, date === formatSingaporeDate())) matches.push(match);
  }
  return matches;
}

function apiSportsHost(sport: "basketball" | "baseball" | "volleyball"): string {
  return `https://v1.${sport}.api-sports.io`;
}

function apiState(short: string): MatchState {
  const value = short.toUpperCase();
  if (["NS", "TBD", "PST"].includes(value)) return "pre";
  if (["FT", "AOT", "POST", "CANC", "AWD"].includes(value) || value.startsWith("FT")) return "post";
  if (!value) return "other";
  return "in";
}

async function loadApiSports(sport: "basketball" | "baseball" | "volleyball", date: string, key: string): Promise<Match[]> {
  const cacheKey = `apisports:${sport}:${date}:${key.slice(-4)}`;
  const cached = cacheGet<Match[]>(cacheKey);
  if (cached) return cached;
  const json = await fetchJson(
    `${apiSportsHost(sport)}/games?date=${encodeURIComponent(date)}&timezone=Asia/Singapore`,
    { "x-apisports-key": key },
  );
  const matches: Match[] = [];
  for (const raw of asArray(json.response)) {
    const row = asRecord(raw);
    const league = asRecord(row.league);
    const teams = asRecord(row.teams);
    const scores = asRecord(row.scores);
    const status = asRecord(row.status);
    const homeTeam = asRecord(teams.home);
    const awayTeam = asRecord(teams.away);
    const homeScore = asRecord(scores.home);
    const awayScore = asRecord(scores.away);
    const short = str(status.short);
    const state = apiState(short);
    const kickoff = str(row.date);
    const periods: PeriodScore[] = [];
    for (const [label, keyName] of [["Q1", "quarter_1"], ["Q2", "quarter_2"], ["Q3", "quarter_3"], ["Q4", "quarter_4"], ["OT", "over_time"]] as const) {
      if (homeScore[keyName] == null && awayScore[keyName] == null) continue;
      periods.push({ label, home: num(homeScore[keyName]), away: num(awayScore[keyName]) });
    }
    if (!periods.length) {
      for (let i = 1; i <= 5; i += 1) {
        const homeSet = homeScore[`set_${i}`] ?? homeScore[String(i)];
        const awaySet = awayScore[`set_${i}`] ?? awayScore[String(i)];
        if (homeSet == null && awaySet == null) continue;
        periods.push({ label: `盘${i}`, home: num(homeSet), away: num(awaySet) });
      }
    }
    matches.push({
      id: `as-${sport}-${str(row.id)}`,
      sport,
      leagueId: str(league.id),
      leagueSlug: str(league.id),
      leagueName: str(league.name),
      leagueNameZh: str(league.name),
      leagueColor: sport === "volleyball" ? "#0f766e" : sport === "baseball" ? "#0f3d7a" : "#c2410c",
      kickoff,
      kickoffTime: formatSingaporeTime(kickoff),
      singaporeDate: singaporeDateOf(kickoff) || date,
      state,
      statusText: state === "post" ? "完场" : state === "pre" ? "未开" : str(status.long || status.timer || "进行中"),
      minute: state === "in" ? str(status.timer || status.short) : "",
      clockSeconds: null,
      period: 0,
      home: {
        id: str(homeTeam.id),
        name: str(homeTeam.name),
        nameZh: str(homeTeam.name),
        shortName: str(homeTeam.name),
        abbr: str(homeTeam.name).slice(0, 3),
        logo: str(homeTeam.logo),
        score: num(homeScore.total ?? homeScore.points),
        corners: null,
        yellow: 0,
        red: 0,
      },
      away: {
        id: str(awayTeam.id),
        name: str(awayTeam.name),
        nameZh: str(awayTeam.name),
        shortName: str(awayTeam.name),
        abbr: str(awayTeam.name).slice(0, 3),
        logo: str(awayTeam.logo),
        score: num(awayScore.total ?? awayScore.points),
        corners: null,
        yellow: 0,
        red: 0,
      },
      htHome: null,
      htAway: null,
      venue: "",
      events: [],
      stats: null,
      referenceLine: null,
      periods,
    });
  }
  cacheSet(cacheKey, matches, date === formatSingaporeDate() && sport === "basketball" ? LIVE_BOARD_TTL_MS : BOARD_TTL_MS);
  return matches;
}

const ESPORT_LABEL: Record<string, string> = {
  "league-of-legends": "英雄联盟",
  lol: "英雄联盟",
  "cs-go": "CS2",
  cs2: "CS2",
  "cs-2": "CS2",
  "dota-2": "Dota 2",
  dota2: "Dota 2",
  valorant: "瓦罗兰特",
  "kog": "王者荣耀",
  "honor-of-kings": "王者荣耀",
};

function pandascoreSlug(raw: string): string {
  const slug = raw.toLowerCase();
  if (slug.includes("league") || slug === "lol") return "lol";
  if (slug.includes("cs")) return "cs2";
  if (slug.includes("dota")) return "dota2";
  if (slug.includes("valorant")) return "valorant";
  if (slug.includes("kog") || slug.includes("honor")) return "kog";
  return slug || "esports";
}

async function fetchPandaList(path: string, key: string): Promise<Json[]> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const res = await fetch(`https://api.pandascore.co${path}`, {
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`pandascore ${res.status}`);
    const json = await res.json();
    return Array.isArray(json) ? json.map(asRecord) : [];
  } finally {
    clearTimeout(timer);
  }
}

async function loadPandaMatches(date: string, key: string): Promise<Match[]> {
  const cacheKey = `panda:${date}:${key.slice(-4)}`;
  const cached = cacheGet<Match[]>(cacheKey);
  if (cached) return cached;
  const [running, upcoming] = await Promise.all([
    fetchPandaList("/matches/running?per_page=100", key),
    fetchPandaList("/matches/upcoming?per_page=100&sort=begin_at", key),
  ]);
  const seen = new Set<string>();
  const matches: Match[] = [];
  for (const row of [...running, ...upcoming]) {
    const id = str(row.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const opponents = asArray(row.opponents).map((item) => asRecord(asRecord(item).opponent));
    const homeOpp = opponents[0] || {};
    const awayOpp = opponents[1] || {};
    const results = asArray(row.results).map(asRecord);
    const scoreOf = (teamId: string) => num(results.find((item) => str(item.team_id) === teamId)?.score);
    const videogame = asRecord(row.videogame);
    const slug = pandascoreSlug(str(videogame.slug || videogame.name));
    const status = str(row.status);
    const state: MatchState = status === "running" ? "in" : status === "finished" ? "post" : "pre";
    const kickoff = str(row.begin_at || row.scheduled_at);
    const singaporeDate = singaporeDateOf(kickoff);
    const match: Match = {
      id: `ps-${id}`,
      sport: "esports",
      gameSlug: slug,
      leagueId: str(asRecord(row.league).id || slug),
      leagueSlug: slug,
      leagueName: str(asRecord(row.league).name || videogame.name),
      leagueNameZh: `${ESPORT_LABEL[slug] || str(videogame.name) || "电竞"} · ${str(asRecord(row.league).name)}`.replace(/ · $/, ""),
      leagueColor: "#1d4ed8",
      kickoff,
      kickoffTime: formatSingaporeTime(kickoff),
      singaporeDate,
      state,
      statusText: state === "in" ? "进行中" : state === "post" ? "完场" : "未开",
      minute: state === "in" ? "进行中" : "",
      clockSeconds: null,
      period: 0,
      home: {
        id: str(homeOpp.id),
        name: str(homeOpp.name) || "待定",
        nameZh: str(homeOpp.name) || "待定",
        shortName: str(homeOpp.acronym || homeOpp.name) || "待定",
        abbr: str(homeOpp.acronym || homeOpp.name).slice(0, 4),
        logo: str(homeOpp.image_url),
        score: scoreOf(str(homeOpp.id)),
        corners: null,
        yellow: 0,
        red: 0,
      },
      away: {
        id: str(awayOpp.id),
        name: str(awayOpp.name) || "待定",
        nameZh: str(awayOpp.name) || "待定",
        shortName: str(awayOpp.acronym || awayOpp.name) || "待定",
        abbr: str(awayOpp.acronym || awayOpp.name).slice(0, 4),
        logo: str(awayOpp.image_url),
        score: scoreOf(str(awayOpp.id)),
        corners: null,
        yellow: 0,
        red: 0,
      },
      htHome: null,
      htAway: null,
      venue: str(row.name),
      events: [],
      stats: null,
      referenceLine: null,
    };
    if (singaporeDate === date || (date === formatSingaporeDate() && state === "in") || (!singaporeDate && state !== "post")) {
      matches.push(match);
    }
  }
  cacheSet(cacheKey, matches, BOARD_TTL_MS);
  return matches;
}

function betsState(status: string): MatchState {
  if (status === "0") return "pre";
  if (status === "1") return "in";
  if (status === "3") return "post";
  return "other";
}

function parseScorePair(raw: string): [number | null, number | null] {
  const parts = raw.split("-").map((part) => num(part.trim()));
  return [parts[0] ?? null, parts[1] ?? null];
}

async function fetchBets(path: string, token: string): Promise<Json[]> {
  const json = await fetchBetsApi(path, token);
  return asArray(json.results).map(asRecord);
}

function mapBetsEvent(row: Json, sport: "table_tennis" | "badminton"): Match | null {
  const id = str(row.id);
  const home = asRecord(row.home);
  const away = asRecord(row.away);
  if (!id || !str(home.name) || !str(away.name)) return null;
  const state = betsState(str(row.time_status));
  const kickoffMs = (num(row.time) || 0) * 1000;
  const kickoff = kickoffMs ? new Date(kickoffMs).toISOString() : "";
  const [homeScore, awayScore] = parseScorePair(str(row.ss));
  const scores = asRecord(row.scores);
  const periods: PeriodScore[] = Object.keys(scores)
    .sort((a, b) => Number(a) - Number(b))
    .map((key) => {
      const line = asRecord(scores[key]);
      return { label: `局${key}`, home: num(line.home), away: num(line.away) };
    });
  const league = asRecord(row.league);
  const sportId = sport === "table_tennis" ? "92" : "94";
  return {
    id: `bt-${sportId}-${id}`,
    sport,
    leagueId: str(league.id || sport),
    leagueSlug: str(league.id || sport),
    leagueName: str(league.name) || (sport === "table_tennis" ? "Table Tennis" : "Badminton"),
    leagueNameZh: str(league.name) || (sport === "table_tennis" ? "乒乓球" : "羽毛球"),
    leagueColor: sport === "table_tennis" ? "#ea580c" : "#15803d",
    kickoff,
    kickoffTime: kickoff ? formatSingaporeTime(kickoff) : "--:--",
    singaporeDate: kickoff ? singaporeDateOf(kickoff) : "",
    state,
    statusText: state === "post" ? "完场" : state === "pre" ? "未开" : state === "in" ? "进行中" : "—",
    minute: state === "in" ? "进行中" : "",
    clockSeconds: null,
    period: periods.length,
    home: {
      id: str(home.id),
      name: str(home.name),
      nameZh: teamNameZh(str(home.name)) || str(home.name),
      shortName: str(home.name),
      abbr: str(home.name).slice(0, 3),
      logo: "",
      score: homeScore,
      corners: null,
      yellow: 0,
      red: 0,
    },
    away: {
      id: str(away.id),
      name: str(away.name),
      nameZh: teamNameZh(str(away.name)) || str(away.name),
      shortName: str(away.name),
      abbr: str(away.name).slice(0, 3),
      logo: "",
      score: awayScore,
      corners: null,
      yellow: 0,
      red: 0,
    },
    htHome: null,
    htAway: null,
    venue: "",
    events: [],
    stats: null,
    referenceLine: null,
    periods,
  };
}

const betsSportDenied = new Set<string>();

function betsDenied(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error || "");
  return /403|PERMISSION_DENIED|rejected the request/i.test(message);
}

async function loadBetsSport(sport: "table_tennis" | "badminton", date: string, token: string): Promise<Match[]> {
  const sportId = sport === "table_tennis" ? "92" : "94";
  const denyKey = `${sport}:${token.slice(-4)}`;
  if (betsSportDenied.has(denyKey)) {
    const denied = new Error("betsapi sport permission denied");
    throw denied;
  }
  const day = date.replaceAll("-", "");
  const cacheKey = `bets:${sport}:${date}:${token.slice(-4)}`;
  const cached = cacheGet<Match[]>(cacheKey);
  if (cached) return cached;
  const stale = cacheGetStale<Match[]>(cacheKey);
  const live = await fetchBets(`/v3/events/inplay?sport_id=${sportId}`, token).catch((error) => {
    if (betsDenied(error)) betsSportDenied.add(denyKey);
    return null;
  });
  const upcoming = await fetchBets(`/v3/events/upcoming?sport_id=${sportId}`, token).catch((error) => {
    if (betsDenied(error)) betsSportDenied.add(denyKey);
    return null;
  });
  const ended = await fetchBets(`/v3/events/ended?sport_id=${sportId}&day=${day}`, token).catch((error) => {
    if (betsDenied(error)) betsSportDenied.add(denyKey);
    return null;
  });
  if (!live && !upcoming && !ended) {
    if (stale?.length) return stale;
    throw new Error(betsSportDenied.has(denyKey) ? "betsapi sport permission denied" : "betsapi sport unavailable");
  }
  const seen = new Set<string>();
  const matches: Match[] = [];
  for (const row of [...(live || []), ...(upcoming || []), ...(ended || [])]) {
    const match = mapBetsEvent(row, sport);
    if (!match || seen.has(match.id)) continue;
    seen.add(match.id);
    if (match.state === "in" || match.singaporeDate === date || (!match.singaporeDate && match.state !== "post")) matches.push(match);
  }
  cacheSet(cacheKey, matches, BOARD_TTL_MS);
  return matches;
}

export function sportUnlockHint(sport: SportId, hasKey: boolean): string {
  if (sport === "basketball") return "当前显示全球篮球与美职篮公开赛程。接入更多联赛密钥后可补充更多场次。";
  if (sport === "tennis") return "当前显示网球公开赛程。当天休赛时会显示前后 3 天的真实赛果和赛程，不会显示虚构比赛。";
  if (sport === "baseball") return "当前显示美国职棒公开赛程。休赛期可能没有比赛。接入更多棒球密钥后可补充更多联赛。";
  if (sport === "volleyball") return hasKey ? "全球排球源已接通，这一天暂无赛程。" : "当前显示大学排球公开赛程。这一天如果没有公开赛程，就不会显示虚构比赛。接入全球排球密钥后可补充更多联赛。";
  if (sport === "esports") return hasKey ? "电竞源已接通，这一天暂无进行中或即将开始的比赛。" : "电竞需要在数据源设置中填写电竞密钥后才会显示真实赛程。";
  if (sport === "table_tennis") return hasKey ? "当前数据源未提供乒乓球真实赛程，页面不会显示虚构比赛。" : "乒乓球需要在数据源设置中填写比分密钥后才会显示真实赛程。";
  if (sport === "badminton") return hasKey ? "当前数据源未提供羽毛球真实赛程，页面不会显示虚构比赛。" : "羽毛球需要在数据源设置中填写比分密钥后才会显示真实赛程。";
  return "";
}

export async function loadSportBoard(
  sport: Exclude<SportId, "football">,
  date: string,
  keys: SportKeys,
): Promise<{ matches: Match[]; source: string; sourceLabel: string; warning?: string; unlockHint?: string }> {
  const cacheKey = `sport:${sport}:${date}:${keys.apiSports ? "k" : "n"}:${keys.pandascore ? "p" : "n"}:${keys.betsapi ? "b" : "n"}`;
  const cached = cacheGet<{ matches: Match[]; source: string; sourceLabel: string; warning?: string; unlockHint?: string }>(cacheKey);
  if (cached) return cached;

  let matches: Match[] = [];
  let source = "espn";
  let sourceLabel = "免费公开源";
  let warning: string | undefined;

  if (sport === "basketball") {
    const includeLive = date === formatSingaporeDate();
    const [liveScoreResult, espnResult] = await Promise.allSettled([
      loadLiveScoreBoard("basketball", date, includeLive),
      loadEspnBasketball(date),
    ]);
    const liveScoreMatches = liveScoreResult.status === "fulfilled" ? liveScoreResult.value : [];
    const espnMatches = espnResult.status === "fulfilled" ? espnResult.value : [];
    if (liveScoreResult.status === "rejected" && espnResult.status === "rejected") {
      throw new Error("live source unreachable");
    }
    matches = await mergeBoards(liveScoreMatches, espnMatches);
    source = liveScoreMatches.length ? "livescore" : "espn";
    sourceLabel = liveScoreMatches.length ? "免费公开源 · 全球篮球" : "免费公开源 · 美职篮 / 大学篮球";
    if (liveScoreResult.status === "rejected") warning = "全球篮球源暂时不可用，已显示美职篮与大学篮球";
    if (keys.apiSports) {
      try {
        const extra = await loadApiSports("basketball", date, keys.apiSports);
        const seen = new Set(matches.map((match) => `${match.home.name}|${match.away.name}|${match.kickoff}`));
        for (const match of extra) {
          const stamp = `${match.home.name}|${match.away.name}|${match.kickoff}`;
          if (!seen.has(stamp)) matches.push(match);
        }
        source = "api-sports";
        sourceLabel = "全球篮球实时源";
      } catch {
        warning = warning || "全球篮球补充源暂时不可用，已显示免费公开篮球赛程";
      }
    }
  } else if (sport === "tennis") {
    const includeLive = date === formatSingaporeDate();
    const [liveScoreResult, espnResult] = await Promise.allSettled([
      loadLiveScoreBoard("tennis", date, includeLive),
      loadEspnTennis(date),
    ]);
    const liveScoreMatches = liveScoreResult.status === "fulfilled" ? liveScoreResult.value : [];
    const espnMatches = espnResult.status === "fulfilled" ? espnResult.value : [];
    matches = await mergeBoards(liveScoreMatches, espnMatches);
    source = liveScoreMatches.length ? "livescore" : "espn";
    sourceLabel = liveScoreMatches.length ? "免费公开源 · 网球全级别" : "免费公开源 · 职业网球";
  } else if (sport === "baseball") {
    matches = await loadEspnBaseball(date);
    sourceLabel = "免费公开源 · 美国职棒";
    if (keys.apiSports) {
      try {
        const extra = await loadApiSports("baseball", date, keys.apiSports);
        matches = matches.concat(extra);
        sourceLabel = "全球棒球实时源";
      } catch {
        warning = "全球棒球源暂时不可用，已显示美国职棒";
      }
    }
  } else if (sport === "volleyball") {
    matches = await loadEspnVolleyball(date);
    sourceLabel = "免费公开源 · 大学排球";
    if (keys.apiSports) {
      try {
        const extra = await loadApiSports("volleyball", date, keys.apiSports);
        matches = matches.concat(extra);
        source = "api-sports";
        sourceLabel = "全球排球实时源";
      } catch {
        warning = "全球排球源暂时不可用，已显示大学排球";
      }
    }
  } else if (sport === "esports") {
    if (!keys.pandascore) {
      const payload = { matches: [], source: "none", sourceLabel: "电竞源未配置", unlockHint: sportUnlockHint(sport, false) };
      cacheSet(cacheKey, payload, BOARD_TTL_MS);
      return payload;
    }
    matches = await loadPandaMatches(date, keys.pandascore);
    source = "pandascore";
    sourceLabel = "电竞实时源";
  } else if (sport === "table_tennis" || sport === "badminton") {
    if (!keys.betsapi) {
      const payload = {
        matches: [],
        source: "none",
        sourceLabel: sport === "table_tennis" ? "乒乓球源未配置" : "羽毛球源未配置",
        unlockHint: sportUnlockHint(sport, false),
      };
      cacheSet(cacheKey, payload, BOARD_TTL_MS);
      return payload;
    }
    try {
      matches = await loadBetsSport(sport, date, keys.betsapi);
      source = "betsapi";
      sourceLabel = sport === "table_tennis" ? "乒乓球实时源" : "羽毛球实时源";
    } catch (error) {
      const denied = error instanceof Error && /permission denied/i.test(error.message);
      const payload = {
        matches: [] as Match[],
        source: "betsapi",
        sourceLabel: sport === "table_tennis" ? "乒乓球实时源" : "羽毛球实时源",
        warning: denied
          ? (sport === "table_tennis" ? "当前比分套餐未开通乒乓球覆盖" : "当前比分套餐未开通羽毛球覆盖")
          : (sport === "table_tennis" ? "乒乓球比分源暂时不可用" : "羽毛球比分源暂时不可用"),
        unlockHint: sportUnlockHint(sport, true),
      };
      cacheSet(cacheKey, payload, BOARD_TTL_MS);
      return payload;
    }
  }

  const keyed = sport === "volleyball" ? Boolean(keys.apiSports) : sport === "esports" ? Boolean(keys.pandascore) : sport === "table_tennis" || sport === "badminton" ? Boolean(keys.betsapi) : true;
  const payload = {
    matches: sortMatches(matches),
    source,
    sourceLabel,
    warning,
    unlockHint: matches.length ? undefined : sportUnlockHint(sport, keyed),
  };
  const liveBoard = date === formatSingaporeDate() && (sport === "basketball" || sport === "tennis");
  cacheSet(cacheKey, payload, liveBoard ? LIVE_BOARD_TTL_MS : BOARD_TTL_MS);
  return payload;
}

export async function loadSportBoardNearby(
  sport: Exclude<SportId, "football">,
  date: string,
  keys: SportKeys,
): Promise<{ matches: Match[]; source: string; sourceLabel: string; warning?: string; unlockHint?: string; nearby?: boolean }> {
  const primary = await loadSportBoard(sport, date, keys);
  if (primary.matches.length || sport === "basketball" || sport === "esports") return primary;
  if ((sport === "table_tennis" || sport === "badminton") && /未开通|暂时不可用|未配置/.test(`${primary.warning || ""}${primary.unlockHint || ""}`)) return primary;
  const offsets = [-3, -2, -1, 1, 2, 3];
  const boards = await Promise.all(offsets.map((offset) => loadSportBoard(sport, shiftSingaporeDate(date, offset), keys)));
  const seen = new Set<string>();
  const matches: Match[] = [];
  for (const board of boards) {
    for (const match of board.matches) {
      if (seen.has(match.id)) continue;
      seen.add(match.id);
      matches.push(match);
    }
  }
  if (!matches.length) return primary;
  const filled = boards.filter((board) => board.matches.length);
  const source = filled.some((board) => board.source === "livescore") ? "livescore" : filled[0]?.source || primary.source;
  const sourceLabel = filled.find((board) => board.source === source)?.sourceLabel || primary.sourceLabel;
  return {
    matches: sortMatches(matches),
    source,
    sourceLabel: `${sourceLabel} · 当天休赛，已显示前后 3 天真实赛程`,
    warning: primary.warning,
    nearby: true,
  };
}

function statLinesFromBox(summary: Json): StatLine[] {
  const teams = asArray(asRecord(summary.boxscore).teams).map(asRecord);
  if (teams.length < 2) return [];
  const home = teams.find((team) => str(team.homeAway) === "home") || teams[0];
  const away = teams.find((team) => str(team.homeAway) === "away") || teams[1];
  const wanted = [
    ["fieldGoalPct", "投篮%"],
    ["threePointFieldGoalPct", "三分%"],
    ["freeThrowPct", "罚球%"],
    ["totalRebounds", "篮板"],
    ["assists", "助攻"],
    ["steals", "抢断"],
    ["blocks", "盖帽"],
    ["turnovers", "失误"],
  ];
  const read = (team: Json, name: string) => {
    const hit = asArray(team.statistics).map(asRecord).find((stat) => str(stat.name) === name);
    return str(hit?.displayValue) || "—";
  };
  return wanted.map(([name, label]) => ({ label, home: read(home, name), away: read(away, name) }));
}

export async function loadSportDetail(id: string, keys?: SportKeys): Promise<MatchDetail> {
  const basketball = id.match(/^bb-(nba|ncaab)-(\d+)$/);
  if (basketball) {
    const league = basketball[1] === "nba" ? "nba" : "mens-college-basketball";
    const summary = await fetchJson(`https://site.api.espn.com/apis/site/v2/sports/basketball/${league}/summary?event=${basketball[2]}`);
    const header = asRecord(summary.header);
    const comp = asRecord(asArray(header.competitions)[0]);
    const event: Json = { id: basketball[2], uid: str(header.uid), date: str(comp.date), competitions: [comp], status: comp.status };
    const match = basketballMatch(event, basketball[1] === "nba"
      ? { id: "nba", slug: "nba", name: "NBA", nameZh: "美职篮", color: "#c2410c" }
      : { id: "ncaab", slug: "ncaab", name: "NCAA", nameZh: "美大学", color: "#9a3412" });
    if (!match) throw new Error("match not found");
    return { ...match, statLines: statLinesFromBox(summary), commentary: [] };
  }

  const baseball = id.match(/^bs-mlb-(\d+)$/);
  if (baseball) {
    const summary = await fetchJson(`https://site.api.espn.com/apis/site/v2/sports/baseball/mlb/summary?event=${baseball[1]}`);
    const header = asRecord(summary.header);
    const comp = asRecord(asArray(header.competitions)[0]);
    const match = baseballMatch({ id: baseball[1], date: str(comp.date), competitions: [comp], status: comp.status });
    if (!match) throw new Error("match not found");
    return { ...match, commentary: [] };
  }

  const volleyball = id.match(/^vb-(ncaavb-m|ncaavb-w)-(\d+)$/);
  if (volleyball) {
    const leaguePath = volleyball[1] === "ncaavb-m" ? "mens-college-volleyball" : "womens-college-volleyball";
    const summary = await fetchJson(`https://site.api.espn.com/apis/site/v2/sports/volleyball/${leaguePath}/summary?event=${volleyball[2]}`);
    const header = asRecord(summary.header);
    const comp = asRecord(asArray(header.competitions)[0]);
    const match = volleyballMatch(
      { id: volleyball[2], date: str(comp.date), competitions: [comp], status: comp.status },
      volleyball[1] === "ncaavb-m"
        ? { id: "ncaavb-m", slug: "ncaavb-m", name: "NCAA Men", nameZh: "美国大学男排", color: "#0f766e" }
        : { id: "ncaavb-w", slug: "ncaavb-w", name: "NCAA Women", nameZh: "美国大学女排", color: "#0e7490" },
    );
    if (!match) throw new Error("match not found");
    return { ...match, commentary: [] };
  }

  const tennis = id.match(/^tn-(atp|wta)-(\d+)$/);
  if (tennis) {
    throw new Error("detail unavailable");
  }

  const bets = id.match(/^bt-(92|94)-(\d+)$/);
  if (bets) {
    const token = keys?.betsapi?.trim() || "";
    if (!token) throw new Error("detail unavailable");
    const rows = await fetchBets(`/v1/event/view?event_id=${bets[2]}`, token);
    const match = mapBetsEvent(rows[0] || {}, bets[1] === "92" ? "table_tennis" : "badminton");
    if (!match) throw new Error("match not found");
    return { ...match, commentary: [] };
  }

  throw new Error("detail unavailable");
}
