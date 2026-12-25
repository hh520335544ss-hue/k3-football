import { cacheGet, cacheSet } from "./cache";
import { colorForLeague } from "./leagues";
import { teamNameZh } from "./teams-zh";
import { formatSingaporeDate, formatSingaporeTime, singaporeDateOf } from "./time";
import type { Match, MatchDetail, MatchEvent, MatchState, MatchStats, TeamSide } from "./types";

const HOST = "https://v3.football.api-sports.io";
const LIVE_TTL_MS = 3_500;
const DATE_TTL_MS = 60_000;
const DETAIL_TTL_MS = 3_500;

type Row = Record<string, unknown>;

export function serverApiFootballKey(): string {
  return process.env.API_FOOTBALL_KEY?.trim() || "";
}

function stateOf(short: string): MatchState {
  if (["1H", "2H", "HT", "ET", "BT", "P", "LIVE", "INT"].includes(short)) return "in";
  if (["FT", "AET", "PEN", "AWD", "WO"].includes(short)) return "post";
  if (["NS", "TBD", "PST"].includes(short)) return "pre";
  return "other";
}

function asRecord(value: unknown): Row {
  return value && typeof value === "object" ? (value as Row) : {};
}

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.replace("%", ""));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function side(team: Row, goals: unknown, stats?: Partial<TeamSide>): TeamSide {
  const name = String(team.name || "");
  return {
    id: String(team.id || ""),
    name,
    nameZh: teamNameZh(name),
    shortName: name,
    abbr: name.slice(0, 3).toUpperCase(),
    logo: String(team.logo || ""),
    score: typeof goals === "number" ? goals : goals == null ? null : Number(goals),
    corners: stats?.corners ?? null,
    yellow: stats?.yellow ?? 0,
    red: stats?.red ?? 0,
    rank: null,
  };
}

async function apiGet(path: string, apiKey: string): Promise<Row[]> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const res = await fetch(`${HOST}${path}`, {
      headers: { "x-apisports-key": apiKey },
      cache: "no-store",
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`api-football ${res.status}`);
    const json = (await res.json()) as { response?: Row[]; errors?: unknown };
    if (json.errors && typeof json.errors === "object" && Object.keys(json.errors as object).length > 0) {
      throw new Error("api-football rejected the request");
    }
    return json.response || [];
  } finally {
    clearTimeout(timer);
  }
}

function mapFixture(row: Row): Match | null {
  const fixture = asRecord(row.fixture);
  const league = asRecord(row.league);
  const teams = asRecord(row.teams);
  const goals = asRecord(row.goals);
  const score = asRecord(row.score);
  const status = asRecord(fixture.status);
  const short = String(status.short || "");
  const state = stateOf(short);
  const kickoff = String(fixture.date || "");
  const elapsed = status.elapsed;
  const extra = status.extra;
  const homeTeam = asRecord(teams.home);
  const awayTeam = asRecord(teams.away);
  if (!fixture.id || !homeTeam.name || !awayTeam.name) return null;
  const minute = state === "in" && short !== "HT"
    ? `${elapsed ?? ""}${extra ? `+${extra}` : ""}'`
    : short === "HT" ? "中场" : "";
  return {
    id: `af-${fixture.id}`,
    leagueId: String(league.id || ""),
    leagueSlug: String(league.id || ""),
    leagueName: String(league.name || ""),
    leagueNameZh: String(league.name || ""),
    leagueColor: colorForLeague(String(league.id || "x")),
    kickoff,
    kickoffTime: formatSingaporeTime(kickoff),
    singaporeDate: singaporeDateOf(kickoff),
    state,
    statusText: state === "in" ? (short === "HT" ? "中场" : minute || "进行中") : state === "post" ? "完场" : "未开",
    minute,
    clockSeconds: typeof elapsed === "number" ? elapsed * 60 : null,
    period: short === "2H" || short === "FT" || short === "ET" ? 2 : 1,
    home: side(homeTeam, goals.home),
    away: side(awayTeam, goals.away),
    htHome: typeof asRecord(score.halftime).home === "number" ? (asRecord(score.halftime).home as number) : null,
    htAway: typeof asRecord(score.halftime).away === "number" ? (asRecord(score.halftime).away as number) : null,
    venue: String(asRecord(fixture.venue).name || ""),
    events: [],
    stats: null,
    referenceLine: null,
  };
}

async function cachedFixtures(path: string, apiKey: string, cacheKey: string, ttl: number): Promise<Match[]> {
  const cached = cacheGet<Match[]>(cacheKey);
  if (cached) return cached;
  const rows = await apiGet(path, apiKey);
  const matches = rows.map(mapFixture).filter((match): match is Match => Boolean(match));
  cacheSet(cacheKey, matches, ttl);
  return matches;
}

export async function loadApiFootball(date: string, apiKey: string, scope = "user"): Promise<Match[]> {
  const live = await cachedFixtures("/fixtures?live=all", apiKey, `af:live:${scope}`, LIVE_TTL_MS);
  const day = await cachedFixtures(
    `/fixtures?date=${encodeURIComponent(date)}&timezone=Asia/Singapore`,
    apiKey,
    `af:date:${scope}:${date}`,
    date === formatSingaporeDate() ? 4_000 : DATE_TTL_MS,
  );
  const merged = new Map<string, Match>();
  for (const match of day) merged.set(match.id, match);
  for (const match of live) merged.set(match.id, match);
  const today = formatSingaporeDate();
  const matches = [...merged.values()].filter((match) => match.singaporeDate === date || (date === today && match.state === "in"));
  matches.sort((a, b) => {
    const rank = (match: Match) => (match.state === "in" ? 0 : match.state === "pre" ? 1 : 2);
    const diff = rank(a) - rank(b);
    return diff !== 0 ? diff : a.kickoff.localeCompare(b.kickoff);
  });
  return matches;
}

function statPair(rows: Row[], homeId: string, awayId: string, label: string): [number | null, number | null] {
  const read = (teamId: string) => {
    const block = rows.find((row) => String(asRecord(row.team).id) === teamId);
    const stats = Array.isArray(block?.statistics) ? block.statistics as Row[] : [];
    const hit = stats.find((item) => String(item.type) === label);
    return num(hit?.value);
  };
  return [read(homeId), read(awayId)];
}

function mapEvents(rows: Row[]): MatchEvent[] {
  return rows.map((row) => {
    const type = String(row.type || "");
    const detail = String(row.detail || "");
    const elapsed = asRecord(row.time).elapsed;
    const extra = asRecord(row.time).extra;
    let kind: MatchEvent["type"] = "other";
    if (type === "Goal") kind = /penalty/i.test(detail) ? "penalty" : /own/i.test(detail) ? "own-goal" : "goal";
    else if (type === "Card") kind = /red/i.test(detail) ? "red" : "yellow";
    else if (type === "subst") kind = "sub";
    else if (/corner/i.test(type) || /corner/i.test(detail)) kind = "corner";
    return {
      minute: `${elapsed ?? ""}${extra ? `+${extra}` : ""}'`,
      type: kind,
      teamId: String(asRecord(row.team).id || ""),
      player: String(asRecord(row.player).name || ""),
      text: detail || type,
      scoring: kind === "goal" || kind === "penalty" || kind === "own-goal",
    };
  });
}

export async function loadApiFootballDetail(matchId: string, apiKey: string, scope = "user"): Promise<MatchDetail> {
  const fixtureId = matchId.replace(/^af-/, "");
  if (!/^\d{1,12}$/.test(fixtureId)) throw new Error("invalid match id");
  const cacheKey = `af:detail:${scope}:${fixtureId}`;
  const cached = cacheGet<MatchDetail>(cacheKey);
  if (cached) return cached;

  const fixtures = await apiGet(`/fixtures?id=${fixtureId}`, apiKey);
  const base = fixtures[0] ? mapFixture(fixtures[0]) : null;
  if (!base) throw new Error("match not found");

  const [statsRows, eventRows] = await Promise.all([
    apiGet(`/fixtures/statistics?fixture=${fixtureId}`, apiKey).catch(() => []),
    apiGet(`/fixtures/events?fixture=${fixtureId}`, apiKey).catch(() => []),
  ]);
  const events = mapEvents(eventRows);
  const stats: MatchStats | null = statsRows.length
    ? {
        possession: statPair(statsRows, base.home.id, base.away.id, "Ball Possession"),
        shots: statPair(statsRows, base.home.id, base.away.id, "Total Shots"),
        shotsOnTarget: statPair(statsRows, base.home.id, base.away.id, "Shots on Goal"),
        corners: statPair(statsRows, base.home.id, base.away.id, "Corner Kicks"),
        fouls: statPair(statsRows, base.home.id, base.away.id, "Fouls"),
        attacks: statPair(statsRows, base.home.id, base.away.id, "Attacks"),
        danger: statPair(statsRows, base.home.id, base.away.id, "Dangerous Attacks"),
      }
    : null;
  const yellow = { home: 0, away: 0 };
  const red = { home: 0, away: 0 };
  for (const event of events) {
    const sideKey = event.teamId === base.away.id ? "away" : "home";
    if (event.type === "yellow") yellow[sideKey] += 1;
    if (event.type === "red") red[sideKey] += 1;
  }
  const detail: MatchDetail = {
    ...base,
    home: {
      ...base.home,
      corners: stats?.corners[0] ?? base.home.corners,
      yellow: yellow.home,
      red: red.home,
    },
    away: {
      ...base.away,
      corners: stats?.corners[1] ?? base.away.corners,
      yellow: yellow.away,
      red: red.away,
    },
    events,
    stats,
    commentary: events.map((event) => `${event.minute} ${event.text}${event.player ? ` · ${event.player}` : ""}`),
  };
  cacheSet(cacheKey, detail, DETAIL_TTL_MS);
  return detail;
}
