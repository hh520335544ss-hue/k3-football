import { cacheGet, cacheGetStale, cacheSet } from "./cache";
import { mapLimit } from "./limit";
import { localizeEspnCommentary } from "./espn-commentary";
import { colorForLeague, leagueById, rememberLeague, zhLeagueName } from "./leagues";
import { firstEspnOdds, parseEspnMarket, referenceFromMarket } from "./market";
import { teamNameZh } from "./teams-zh";
import { espnDatesForSingaporeDay, formatSingaporeTime, fullKickoffIso, inFootballMatchday, shiftSingaporeDate, singaporeDateOf } from "./time";
import type { LineupPlayer, Match, MatchDetail, MatchEvent, MatchState, MatchStats, ReferenceLine, TeamSide } from "./types";

const ESPN = "https://site.api.espn.com/apis/site/v2/sports/soccer";
const UA = "Mozilla/5.0 (compatible; LvyinDingpan/1.0)";
const LIST_TTL_MS = 15_000;
const LIVE_LIST_TTL_MS = 3_500;
const CUP_SLUGS = [
  "ita.super_cup",
  "eng.league_cup",
  "esp.copa_del_rey",
  "ita.coppa_italia",
  "ger.dfb_pokal",
  "fra.coupe_de_france",
  "uefa.champions",
  "uefa.europa",
  "afc.champions",
];

function utcScoreboardDates(now = new Date()): string[] {
  const stamps = [-1, 0, 1].map((offset) => {
    const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset));
    const y = day.getUTCFullYear();
    const m = String(day.getUTCMonth() + 1).padStart(2, "0");
    const d = String(day.getUTCDate()).padStart(2, "0");
    return `${y}${m}${d}`;
  });
  return stamps;
}
const DETAIL_TTL_MS = 3_500;

type Json = Record<string, unknown>;

async function fetchJson(url: string, timeoutMs = 12_000): Promise<Json> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`upstream ${res.status}`);
    return (await res.json()) as Json;
  } finally {
    clearTimeout(timer);
  }
}

function asRecord(value: unknown): Json {
  return value && typeof value === "object" ? (value as Json) : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function str(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function leagueIdFromUid(uid: string): string {
  const m = uid.match(/l:(\d+)/);
  return m?.[1] || "";
}

function statValue(stats: unknown, name: string): number | null {
  for (const item of asArray(stats)) {
    const row = asRecord(item);
    if (str(row.name) === name) return num(row.displayValue ?? row.value);
  }
  return null;
}

function mapState(state: string, detail = ""): MatchState {
  const blob = `${state} ${detail}`;
  if (/cancel|取消/i.test(blob)) return "other";
  if (/postpon|延期/i.test(blob)) return "other";
  if (state === "pre" || state === "in" || state === "post") return state;
  return "other";
}

function statusZh(state: MatchState, shortDetail: string, description: string): string {
  const detail = shortDetail || description;
  if (/postpon/i.test(detail) || /延期/.test(detail)) return "延期";
  if (/cancel|取消/i.test(detail) || state === "other" && /cancel/i.test(detail)) return "已取消";
  if (/halftime|ht/i.test(detail) || detail === "HT") return "中场";
  if (state === "post" && /penalt|点球|shootout|\bAP\b/i.test(detail)) return "点球完";
  if (state === "post" && /extra|aet|加时|\bET\b|\bOT\b/i.test(detail)) return "加时完";
  if (/penalt|点球|shootout/i.test(detail)) return "点球";
  if (/extra|aet|加时|\bET\b/i.test(detail)) return "加时";
  if (state === "pre") return "未开";
  if (state === "post") return "完场";
  if (state === "in") return detail || "进行中";
  return detail || "—";
}

function isFirstHalfClock(display: string, value: number | null): boolean {
  if (/^45'\+/.test(display)) return true;
  const minute = Number.parseInt(display, 10);
  if (!Number.isFinite(minute)) return (value ?? 0) <= 45 * 60;
  if (minute < 45) return true;
  if (minute === 45 && !display.includes("+")) return (value ?? 0) <= 46 * 60;
  return false;
}

function eventType(detail: Json): MatchEvent["type"] {
  if (detail.redCard) return "red";
  if (detail.yellowCard) return "yellow";
  if (detail.ownGoal) return "own-goal";
  if (detail.penaltyKick && detail.scoringPlay) return "penalty";
  if (detail.scoringPlay) return "goal";
  const text = str(asRecord(detail.type).text).toLowerCase();
  if (text.includes("substitut")) return "sub";
  return "other";
}

function parseDetails(details: unknown): {
  events: MatchEvent[];
  yellow: Record<string, number>;
  red: Record<string, number>;
  ht: Record<string, number>;
} {
  const events: MatchEvent[] = [];
  const yellow: Record<string, number> = {};
  const red: Record<string, number> = {};
  const ht: Record<string, number> = {};
  for (const raw of asArray(details)) {
    const detail = asRecord(raw);
    const teamId = str(asRecord(detail.team).id);
    const clock = asRecord(detail.clock);
    const minute = str(clock.displayValue);
    const athletes = asArray(detail.athletesInvolved).map((a) => str(asRecord(a).displayName)).filter(Boolean);
    const type = eventType(detail);
    if (detail.yellowCard) yellow[teamId] = (yellow[teamId] || 0) + 1;
    if (detail.redCard) red[teamId] = (red[teamId] || 0) + 1;
    if (detail.scoringPlay && isFirstHalfClock(minute, num(clock.value))) {
      ht[teamId] = (ht[teamId] || 0) + (num(detail.scoreValue) || 1);
    }
    events.push({
      minute,
      type,
      teamId,
      player: athletes[0] || "",
      text: str(asRecord(detail.type).text) || type,
      scoring: Boolean(detail.scoringPlay),
    });
  }
  return { events, yellow, red, ht };
}

function parseReferenceLine(oddsRaw: unknown): ReferenceLine | null {
  return referenceFromMarket(parseEspnMarket(oddsRaw));
}

function teamLogo(team: Json): string {
  const direct = str(team.logo);
  if (/^https:\/\//.test(direct)) return direct;
  const logos = asArray(team.logos).map(asRecord);
  const preferred = logos.find((logo) => asArray(logo.rel).map(str).includes("default")) || logos[0];
  const href = str(preferred?.href);
  return /^https:\/\//.test(href) ? href : "";
}

function sideFromCompetitor(
  competitor: Json,
  cards: { yellow: Record<string, number>; red: Record<string, number> },
): TeamSide {
  const team = asRecord(competitor.team);
  const id = str(team.id || competitor.id);
  const name = str(team.displayName || team.name);
  const score = num(competitor.score);
  return {
    id,
    name,
    nameZh: teamNameZh(name),
    shortName: str(team.shortDisplayName || team.abbreviation || name),
    abbr: str(team.abbreviation),
    logo: teamLogo(team),
    score: score,
    corners: statValue(competitor.statistics, "wonCorners"),
    yellow: cards.yellow[id] || 0,
    red: cards.red[id] || 0,
    rank: null,
  };
}

async function loadLeagueRanks(slug: string): Promise<Map<string, number>> {
  if (!slug || slug === "all") return new Map();
  const cacheKey = `ranks:${slug}`;
  const cached = cacheGet<Record<string, number>>(cacheKey);
  if (cached) return new Map(Object.entries(cached).map(([id, rank]) => [id, Number(rank)]));
  try {
    const json = await fetchJson(`https://site.api.espn.com/apis/v2/sports/soccer/${encodeURIComponent(slug)}/standings`);
    const ranks = new Map<string, number>();
    const groups = asArray(json.children);
    const tables = groups.length
      ? groups.map((group) => asRecord(asRecord(group).standings))
      : [asRecord(json.standings)];
    for (const table of tables) {
      for (const raw of asArray(table.entries)) {
        const entry = asRecord(raw);
        const teamId = str(asRecord(entry.team).id);
        const rankStat = asArray(entry.stats).map(asRecord).find((stat) => str(stat.name) === "rank");
        const rank = num(rankStat?.value ?? rankStat?.displayValue);
        if (teamId && rank != null) ranks.set(teamId, rank);
      }
    }
    cacheSet(cacheKey, Object.fromEntries(ranks), 30 * 60 * 1000);
    return ranks;
  } catch {
    cacheSet(cacheKey, {}, 10 * 60 * 1000);
    return new Map();
  }
}

async function resolveLeague(leagueId: string, eventId: string): Promise<{ slug: string; name: string; nameZh: string; color: string }> {
  const known = leagueById(leagueId);
  if (known) return { slug: known.slug, name: known.name, nameZh: known.nameZh, color: known.color };
  const cached = cacheGet<{ slug: string; name: string; nameZh: string; color: string }>(`league:${leagueId}`);
  if (cached) return cached;
  try {
    const summary = await fetchJson(`${ESPN}/all/summary?event=${encodeURIComponent(eventId)}`);
    const league = asRecord(asRecord(summary.header).league);
    const slug = str(league.slug) || leagueId;
    const name = str(league.name) || "足球";
    const meta = {
      slug,
      name,
      nameZh: zhLeagueName(slug, name),
      color: colorForLeague(leagueId),
    };
    rememberLeague({ id: leagueId, ...meta });
    cacheSet(`league:${leagueId}`, meta, 6 * 60 * 60 * 1000);
    return meta;
  } catch {
    return { slug: leagueId, name: "足球", nameZh: "足球", color: colorForLeague(leagueId) };
  }
}

function normalizeEvent(event: Json, league: { id: string; slug: string; name: string; nameZh: string; color: string }): Match | null {
  const comp = asRecord(asArray(event.competitions)[0]);
  const competitors = asArray(comp.competitors).map(asRecord);
  const homeC = competitors.find((c) => str(c.homeAway) === "home") || competitors[0];
  const awayC = competitors.find((c) => str(c.homeAway) === "away") || competitors[1];
  if (!homeC || !awayC) return null;
  const status = asRecord(comp.status);
  const type = asRecord(status.type);
  const statusBlob = `${str(type.state)} ${str(type.name)} ${str(type.description)} ${str(type.shortDetail)}`;
  const state = mapState(str(type.state), statusBlob);
  const cards = parseDetails(comp.details);
  const home = sideFromCompetitor(homeC, cards);
  const away = sideFromCompetitor(awayC, cards);
  if (state === "other" || state === "pre") {
    home.score = null;
    away.score = null;
  }
  const period = num(status.period) || 0;
  const showHt = state === "post" || period >= 2 || /HT|中场|halftime/i.test(str(type.shortDetail) + str(type.description));
  const kickoff = fullKickoffIso(str(event.date || comp.date));
  const shortDetail = str(type.shortDetail);
  return {
    id: `espn-${str(event.id)}`,
    sport: "football",
    leagueId: league.id,
    leagueSlug: league.slug,
    leagueName: league.name,
    leagueNameZh: league.nameZh,
    leagueColor: league.color,
    kickoff,
    kickoffTime: formatSingaporeTime(kickoff),
    singaporeDate: singaporeDateOf(kickoff),
    state,
    statusText: statusZh(state, shortDetail || statusBlob, str(type.description) || str(type.name)),
    minute: state === "in" ? shortDetail || str(status.displayClock) : "",
    clockSeconds: num(status.clock),
    period,
    home,
    away,
    htHome: showHt ? cards.ht[home.id] || 0 : null,
    htAway: showHt ? cards.ht[away.id] || 0 : null,
    venue: str(asRecord(comp.venue).fullName || asRecord(event.venue).displayName),
    events: cards.events,
    stats: {
      possession: [statValue(homeC.statistics, "possessionPct"), statValue(awayC.statistics, "possessionPct")],
      shots: [statValue(homeC.statistics, "totalShots"), statValue(awayC.statistics, "totalShots")],
      shotsOnTarget: [statValue(homeC.statistics, "shotsOnTarget"), statValue(awayC.statistics, "shotsOnTarget")],
      corners: [home.corners, away.corners],
      fouls: [statValue(homeC.statistics, "foulsCommitted"), statValue(awayC.statistics, "foulsCommitted")],
    },
    referenceLine: parseReferenceLine(comp.odds),
    market: parseEspnMarket(comp.odds),
    hasLiveOdds: Boolean(parseEspnMarket(comp.odds)),
  };
}

export async function loadScoreboard(singaporeDate: string, includeLiveCarry = false): Promise<{ matches: Match[]; warning?: string }> {
  const cacheKey = `board:v2:${singaporeDate}:${includeLiveCarry ? 1 : 0}`;
  const fresh = cacheGet<{ matches: Match[]; warning?: string }>(cacheKey);
  if (fresh) return fresh;

  const dates = [...new Set([...utcScoreboardDates(), ...espnDatesForSingaporeDay(singaporeDate), ...espnDatesForSingaporeDay(shiftSingaporeDate(singaporeDate, 1))])];
  const primaryUrls = dates.map((d) => `${ESPN}/all/scoreboard?dates=${d}&limit=400`);
  const cupUrls = CUP_SLUGS.flatMap((slug) => dates.map((d) => `${ESPN}/${slug}/scoreboard?dates=${d}&limit=200`));
  const urls = [...primaryUrls, ...cupUrls];
  const results = await mapLimit(urls, 12, (url) => fetchJson(url, 9_000));
  // Retry the primary date requests that failed once, so a transient timeout does not
  // drop a whole day and surface "部分日期的比分源请求失败".
  for (let index = 0; index < primaryUrls.length; index += 1) {
    if (results[index].status === "rejected") {
      try {
        results[index] = { status: "fulfilled", value: await fetchJson(urls[index], 9_000) };
      } catch (reason) {
        results[index] = { status: "rejected", reason };
      }
    }
  }
  const events: Json[] = [];
  const seen = new Set<string>();
  let failures = 0;
  results.forEach((result, index) => {
    if (result.status !== "fulfilled") {
      if (index < primaryUrls.length) failures += 1;
      return;
    }
    for (const raw of asArray(result.value.events)) {
      const event = asRecord(raw);
      const id = str(event.id);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      events.push(event);
    }
  });

  if (events.length === 0 && failures === primaryUrls.length) {
    const stale = cacheGetStale<{ matches: Match[]; warning?: string }>(cacheKey);
    if (stale) return { ...stale, warning: "比分源暂时不可用，正在显示上次成功数据" };
    throw new Error("live source unreachable");
  }

  const leagueJobs = new Map<string, string>();
  for (const event of events) {
    const leagueId = leagueIdFromUid(str(event.uid));
    if (leagueId && !leagueById(leagueId) && !leagueJobs.has(leagueId)) {
      leagueJobs.set(leagueId, str(event.id));
    }
  }
  await Promise.all([...leagueJobs.entries()].map(([leagueId, eventId]) => resolveLeague(leagueId, eventId)));

  const matches: Match[] = [];
  for (const event of events) {
    const leagueId = leagueIdFromUid(str(event.uid)) || "0";
    const league = (await resolveLeague(leagueId, str(event.id))) || {
      slug: leagueId,
      name: "足球",
      nameZh: "足球",
      color: colorForLeague(leagueId),
    };
    const match = normalizeEvent(event, { id: leagueId, ...league });
    if (!match) continue;
    const onDay = inFootballMatchday(match.singaporeDate, match.kickoffTime, singaporeDate);
    const liveCarry = includeLiveCarry && match.state === "in";
    if (onDay || liveCarry) matches.push(match);
  }

  const slugs = [...new Set(matches.map((match) => match.leagueSlug).filter(Boolean))];
  const rankMaps = new Map<string, Map<string, number>>();
  await Promise.all(slugs.map(async (slug) => {
    rankMaps.set(slug, await loadLeagueRanks(slug));
  }));
  for (const match of matches) {
    const ranks = rankMaps.get(match.leagueSlug);
    if (!ranks) continue;
    match.home.rank = ranks.get(match.home.id) ?? null;
    match.away.rank = ranks.get(match.away.id) ?? null;
  }

  matches.sort((a, b) => {
    const rank = (m: Match) => (m.state === "in" ? 0 : m.state === "pre" ? 1 : 2);
    const d = rank(a) - rank(b);
    if (d !== 0) return d;
    return a.kickoff.localeCompare(b.kickoff);
  });

  const payload = {
    matches,
    warning: failures ? "部分日期的比分源请求失败，已显示成功返回的场次" : undefined,
  };
  cacheSet(cacheKey, payload, includeLiveCarry ? LIVE_LIST_TTL_MS : LIST_TTL_MS);
  return payload;
}

function statsFromBox(summary: Json): MatchStats | null {
  const teams = asArray(asRecord(summary.boxscore).teams).map(asRecord);
  if (teams.length < 2) return null;
  const read = (team: Json, name: string) => statValue(team.statistics, name);
  const home = teams.find((t) => str(asRecord(t.team).homeAway) === "home") || teams[0];
  const away = teams.find((t) => str(asRecord(t.team).homeAway) === "away") || teams[1];
  // boxscore team order is often home/away via homeAway on competitor in header; fall back to order
  const headerComps = asArray(asRecord(asArray(asRecord(summary.header).competitions)[0]).competitors).map(asRecord);
  const homeId = str(asRecord(headerComps.find((c) => str(c.homeAway) === "home")?.team).id);
  const awayId = str(asRecord(headerComps.find((c) => str(c.homeAway) === "away")?.team).id);
  const homeTeam = teams.find((t) => str(asRecord(t.team).id) === homeId) || home;
  const awayTeam = teams.find((t) => str(asRecord(t.team).id) === awayId) || away;
  return {
    possession: [read(homeTeam, "possessionPct"), read(awayTeam, "possessionPct")],
    shots: [read(homeTeam, "totalShots"), read(awayTeam, "totalShots")],
    shotsOnTarget: [read(homeTeam, "shotsOnTarget"), read(awayTeam, "shotsOnTarget")],
    corners: [read(homeTeam, "wonCorners"), read(awayTeam, "wonCorners")],
    fouls: [read(homeTeam, "foulsCommitted"), read(awayTeam, "foulsCommitted")],
  };
}

function eventsFromSummary(summary: Json): MatchEvent[] {
  const out: MatchEvent[] = [];
  const headerComps = asArray(asRecord(asArray(asRecord(summary.header).competitions)[0]).competitors).map(asRecord);
  const homeId = str(asRecord(headerComps.find((c) => str(c.homeAway) === "home")?.team).id);
  const awayId = str(asRecord(headerComps.find((c) => str(c.homeAway) === "away")?.team).id);
  for (const raw of asArray(summary.keyEvents)) {
    const item = asRecord(raw);
    const type = asRecord(item.type);
    const typeText = str(type.type || type.text).toLowerCase();
    let kind: MatchEvent["type"] = "other";
    if (item.scoringPlay || typeText.includes("goal")) kind = typeText.includes("penalty") ? "penalty" : "goal";
    else if (typeText.includes("yellow")) kind = "yellow";
    else if (typeText.includes("red")) kind = "red";
    else if (typeText.includes("substitution")) kind = "sub";
    else if (typeText.includes("corner")) kind = "corner";
    if (kind === "other" && !item.scoringPlay) continue;
    const athletes = asArray(item.athletesInvolved)
      .map((a) => str(asRecord(a).displayName || asRecord(asRecord(a).athlete).displayName))
      .filter(Boolean);
    const text = str(item.text) || str(type.text);
    const sub = text.match(/Substitution,\s*[^.]+\.\s*(.+?)\s+replaces\s+(.+?)\.?$/i);
    const assist = text.match(/Assisted by\s+(.+?)(?=\s+(?:following|with|after)\b|[.,]|$)/i);
    const teamId = str(asRecord(item.team).id);
    const scoring = Boolean(item.scoringPlay) || kind === "goal" || kind === "penalty";
    const unnamed = scoring ? (teamId && teamId === awayId ? "客队进球" : teamId && teamId === homeId ? "主队进球" : "主队进球") : "";
    out.push({
      minute: str(asRecord(item.clock).displayValue),
      type: kind,
      teamId,
      player: kind === "sub" ? (sub?.[1] || athletes[0] || "") : (athletes[0] || unnamed),
      text,
      scoring: Boolean(item.scoringPlay),
      assist: kind === "goal" || kind === "penalty" ? (athletes[1] || assist?.[1]?.trim() || undefined) : undefined,
      playerOn: kind === "sub" ? (sub?.[1] || athletes[0] || undefined) : undefined,
      playerOff: kind === "sub" ? (sub?.[2] || athletes[1] || undefined) : undefined,
    });
  }
  return out;
}

function lineupsFromSummary(summary: Json): MatchDetail["lineups"] {
  const rosters = asArray(summary.rosters).map(asRecord);
  if (rosters.length < 2) return undefined;
  const read = (side: string) => {
    const roster = rosters.find((row) => str(row.homeAway) === side) || rosters[side === "home" ? 0 : 1];
    const players: LineupPlayer[] = asArray(roster.roster).map((raw) => {
      const player = asRecord(raw);
      const athlete = asRecord(player.athlete);
      const position = asRecord(player.position);
      const headshot = str(asRecord(athlete.headshot).href);
      return {
        name: str(athlete.displayName || athlete.shortName),
        jersey: str(player.jersey),
        starter: Boolean(player.starter),
        position: str(position.abbreviation || position.displayName),
        photo: /^https:\/\//.test(headshot) ? headshot : undefined,
      };
    }).filter((player) => player.name);
    return { formation: str(roster.formation), players };
  };
  const home = read("home");
  const away = read("away");
  return {
    homeFormation: home.formation,
    awayFormation: away.formation,
    home: home.players,
    away: away.players,
  };
}

export async function loadMatchDetail(eventId: string): Promise<MatchDetail> {
  if (!/^\d{5,12}$/.test(eventId)) throw new Error("invalid match id");
  const cacheKey = `detail:${eventId}`;
  const fresh = cacheGet<MatchDetail>(cacheKey);
  if (fresh) return fresh;

  const summary = await fetchJson(`${ESPN}/all/summary?event=${eventId}`);
  const header = asRecord(summary.header);
  const league = asRecord(header.league);
  const leagueId = str(league.id);
  const slug = str(league.slug);
  const name = str(league.name) || "足球";
  if (leagueId) {
    rememberLeague({
      id: leagueId,
      slug,
      name,
      nameZh: zhLeagueName(slug, name),
      color: leagueById(leagueId)?.color || colorForLeague(leagueId),
    });
  }
  const comp = asRecord(asArray(header.competitions)[0]);
  const pseudoEvent: Json = {
    id: eventId,
    uid: str(header.uid) || `l:${leagueId}`,
    date: str(comp.date),
    competitions: [
      {
        ...comp,
        details: [],
        odds: firstEspnOdds(summary.odds) ? summary.odds : summary.pickcenter,
        venue: asRecord(summary.gameInfo).venue,
      },
    ],
  };
  const base = normalizeEvent(pseudoEvent, {
    id: leagueId,
    slug,
    name,
    nameZh: zhLeagueName(slug, name),
    color: leagueById(leagueId)?.color || colorForLeague(leagueId),
  });
  if (!base) throw new Error("match not found");

  const summaryEvents = eventsFromSummary(summary);
  const yellow: Record<string, number> = {};
  const red: Record<string, number> = {};
  let htHome = 0;
  let htAway = 0;
  for (const ev of summaryEvents) {
    if (ev.type === "yellow") yellow[ev.teamId] = (yellow[ev.teamId] || 0) + 1;
    if (ev.type === "red") red[ev.teamId] = (red[ev.teamId] || 0) + 1;
  }
  for (const raw of asArray(summary.keyEvents)) {
    const item = asRecord(raw);
    if (!item.scoringPlay) continue;
    const period = num(asRecord(item.period).number);
    const clock = asRecord(item.clock);
    const firstHalf = period === 1 || ((period == null || period === 0) && isFirstHalfClock(str(clock.displayValue), num(clock.value)));
    if (!firstHalf) continue;
    const teamId = str(asRecord(item.team).id);
    if (teamId === base.home.id) htHome += 1;
    else if (teamId === base.away.id) htAway += 1;
  }
  const box = statsFromBox(summary);
  const detail: MatchDetail = {
    ...base,
    home: {
      ...base.home,
      yellow: yellow[base.home.id] || base.home.yellow,
      red: red[base.home.id] || base.home.red,
      corners: box?.corners[0] ?? base.home.corners,
    },
    away: {
      ...base.away,
      yellow: yellow[base.away.id] || base.away.yellow,
      red: red[base.away.id] || base.away.red,
      corners: box?.corners[1] ?? base.away.corners,
    },
    htHome: base.period >= 2 || base.state === "post" || base.statusText === "中场" ? htHome : base.htHome,
    htAway: base.period >= 2 || base.state === "post" || base.statusText === "中场" ? htAway : base.htAway,
    events: summaryEvents.length ? summaryEvents : base.events,
    stats: box || base.stats,
    referenceLine: parseReferenceLine(firstEspnOdds(summary.odds) ? summary.odds : summary.pickcenter) || base.referenceLine,
    market: parseEspnMarket(firstEspnOdds(summary.odds) ? summary.odds : summary.pickcenter) || base.market || null,
    commentary: asArray(summary.commentary)
      .map((c) => {
        const row = asRecord(c);
        const minute = str(asRecord(row.time).displayValue);
        const text = str(row.text);
        const raw = text ? `${minute && !text.startsWith(minute) ? `${minute} ` : ""}${text}` : "";
        return raw ? localizeEspnCommentary(raw, base) : "";
      })
      .filter(Boolean),
    lineups: lineupsFromSummary(summary),
  };
  cacheSet(cacheKey, detail, DETAIL_TTL_MS);
  return detail;
}
