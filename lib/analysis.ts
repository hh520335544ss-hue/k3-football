import { cacheGet, cacheSet } from "./cache";
import { championsLeagueZh } from "./league-labels";
import { shortLeagueTag } from "./leagues";
import { leagueNameZh, loadLiveScoreBoard } from "./livescore";
import { loadStandings } from "./standings";
import { teamNameZh } from "./teams-zh";
import { localizeTeamName } from "./zh-names";
import { loadBetsHistory } from "./bets-history";
import type { HistoryMatch, Match, MatchAnalysis, StandingCompare, TeamForm } from "./types";

const HOST = "https://prod-public-api.livescore.com/v1/api/app";
const ESPN = "https://site.api.espn.com/apis/site/v2/sports/soccer";
const UA = "Mozilla/5.0 (compatible; LvyinDingpan/1.0)";
const TABLE_TTL_MS = 30 * 60_000;
const STAGE_TTL_MS = 10 * 60_000;
const ANALYSIS_TTL_MS = 10 * 60_000;
const ANALYSIS_PRE_TTL_MS = 60 * 60_000;

function analysisTtl(state: string | undefined): number {
  return state === "pre" ? ANALYSIS_PRE_TTL_MS : ANALYSIS_TTL_MS;
}

type Json = Record<string, unknown>;

const DOMESTIC_STAGE: Record<string, { scd: string; compId?: string; espn?: string }> = {
  italy: { scd: "serie-a", compId: "77", espn: "ita.1" },
  england: { scd: "premier-league", compId: "65", espn: "eng.1" },
  spain: { scd: "laliga", compId: "75", espn: "esp.1" },
  germany: { scd: "bundesliga", compId: "67", espn: "ger.1" },
  france: { scd: "ligue-1", compId: "68", espn: "fra.1" },
  egypt: { scd: "premier-league", compId: "94" },
};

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

async function fetchJson(url: string, timeoutMs = 3500): Promise<Json | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as Json;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function norm(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, "");
}

function namesMatch(a: string, b: string): boolean {
  const left = norm(a);
  const right = norm(b);
  if (!left || !right) return false;
  if (left === right) return true;
  return left.length >= 4 && right.length >= 4 && (left.includes(right) || right.includes(left));
}

function strictNamesMatch(a: string, b: string): boolean {
  const left = norm(a);
  const right = norm(b);
  if (!left || !right) return false;
  if (left === right) return true;
  const shorter = left.length <= right.length ? left : right;
  const longer = left.length <= right.length ? right : left;
  if (shorter.length < 4 || !longer.includes(shorter)) return false;
  const extra = longer.startsWith(shorter) ? longer.slice(shorter.length) : longer.endsWith(shorter) ? longer.slice(0, longer.length - shorter.length) : "";
  return /^(fc|sc|cf|afc|fk|sk|club|the)+$/.test(extra);
}

export function sameHistoryClub(
  left: { id?: string; name?: string; nameZh?: string },
  right: { id?: string; name?: string; nameZh?: string },
): boolean {
  if (left.id && right.id && left.id === right.id) return true;
  const leftEn = left.name || "";
  const rightEn = right.name || "";
  if (/[a-z]/i.test(leftEn) && /[a-z]/i.test(rightEn)) {
    return strictNamesMatch(leftEn, rightEn) || strictNamesMatch(teamNameZh(leftEn), teamNameZh(rightEn));
  }
  const leftNames = [left.nameZh || "", left.name || "", teamNameZh(left.name || ""), teamNameZh(left.nameZh || "")].filter(Boolean);
  const rightNames = [right.nameZh || "", right.name || "", teamNameZh(right.name || ""), teamNameZh(right.nameZh || "")].filter(Boolean);
  return leftNames.some((name) => rightNames.some((other) => strictNamesMatch(name, other)));
}

function teamNames(team: { id?: string; name?: string; nameZh?: string }): string[] {
  return [team.nameZh || "", team.name || "", teamNameZh(team.name || ""), teamNameZh(team.nameZh || "")].filter(Boolean);
}

function sameClub(
  left: { id?: string; name?: string; nameZh?: string },
  right: { id?: string; name?: string; nameZh?: string },
): boolean {
  if (left.id && right.id && left.id === right.id) return true;
  const a = teamNames(left);
  const b = teamNames(right);
  return a.some((x) => b.some((y) => namesMatch(x, y)));
}

interface TableRow {
  id: string;
  name: string;
  nameZh: string;
  rank: number | null;
  played: number | null;
  win: number | null;
  draw: number | null;
  loss: number | null;
  goalsFor: number | null;
  goalsAgainst: number | null;
  points: number | null;
}

function overallRows(payload: Json | null): TableRow[] {
  if (!payload) return [];
  const rows: TableRow[] = [];
  for (const rawStage of asArray(payload.Stages)) {
    const stage = asRecord(rawStage);
    const table = asRecord(stage.LeagueTable);
    const blocks = asArray(table.L);
    const candidates = blocks.length ? blocks : [table];
    for (const rawBlock of candidates) {
      const block = asRecord(rawBlock);
      const tables = asArray(block.Tables).length ? asArray(block.Tables) : [block];
      for (const rawTable of tables) {
        const group = asRecord(rawTable);
        const kind = num(group.LTT);
        if (kind != null && kind !== 1) continue;
        for (const raw of asArray(group.team)) {
          const row = asRecord(raw);
          const name = str(row.Tnm) || str(row.NmEn);
          if (!name) continue;
          rows.push({
            id: str(row.Tid),
            name: str(row.NmEn) || name,
            nameZh: teamNameZh(/[\u4e00-\u9fff]/.test(str(row.Tnm)) ? str(row.Tnm) : name),
            rank: num(row.rnk),
            played: num(row.pld),
            win: num(row.win),
            draw: num(row.drw),
            loss: num(row.lst),
            goalsFor: num(row.gf),
            goalsAgainst: num(row.ga),
            points: num(row.pts),
          });
        }
        if (rows.length) return rows;
      }
    }
  }
  return rows;
}

async function loadLiveScoreTable(compId: string): Promise<TableRow[]> {
  if (!/^\d{1,8}$/.test(compId)) return [];
  const cacheKey = `ls:table:${compId}`;
  const cached = cacheGet<TableRow[]>(cacheKey);
  if (cached) return cached;
  const payload = await fetchJson(`${HOST}/competition/${compId}/leagueTable?locale=zh`);
  const rows = overallRows(payload);
  cacheSet(cacheKey, rows, rows.length ? TABLE_TTL_MS : 5 * 60_000);
  return rows;
}

interface StageEvent {
  eid: string;
  date: string;
  sortDate: string;
  competition: string;
  homeId: string;
  awayId: string;
  homeName: string;
  awayName: string;
  homeZh: string;
  awayZh: string;
  homeScore: number;
  awayScore: number;
  htHome: number | null;
  htAway: number | null;
}

function stageDate(esd: unknown): { label: string; sort: string } {
  const stamp = str(esd).replace(/\D/g, "");
  if (stamp.length < 8) return { label: "", sort: "" };
  const sort = `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}`;
  return { label: sort, sort };
}

function competitionZh(raw: string): string {
  const text = raw.trim();
  if (!text) return "赛事";
  if (/coppa italia|意大利杯/i.test(text)) return "意大利杯";
  if (/serie a|意甲/i.test(text)) return "意甲";
  if (/portuguese liga|liga portugal|primeira liga|葡超/i.test(text) && !/liga portugal 2|葡甲|segunda/i.test(text)) return "葡超";
  if (/super cup|supercoppa|超级杯/i.test(text)) return "超级杯";
  if (/premier league|英超/i.test(text) && /egypt|埃及/i.test(text)) return "埃及超";
  if (/fa cup|足总杯/i.test(text)) return "足总杯";
  if (/league cup|carling|carabao|efl cup|联赛杯/i.test(text)) return "联赛杯";
  const continental = championsLeagueZh(text);
  if (continental) return continental;
  if (/champions league|欧冠/i.test(text)) return "欧冠";
  if (/europa league|欧联/i.test(text)) return "欧联";
  const tag = shortLeagueTag(text, text);
  if (tag && tag !== "联赛" && /[\u4e00-\u9fff]/.test(tag)) return tag;
  if (/[\u4e00-\u9fff]/.test(text)) return text;
  const named = leagueNameZh("", text, "football");
  if (named && /[\u4e00-\u9fff]/.test(named) && named !== "足球") return named;
  return "近期赛事";
}

function parseStageEvents(payload: Json | null, competition: string): StageEvent[] {
  if (!payload) return [];
  const out: StageEvent[] = [];
  for (const rawStage of asArray(payload.Stages)) {
    const stage = asRecord(rawStage);
    const label = competition || leagueNameZh(str(stage.Cnm), str(stage.Snm) || str(stage.Sds), "football");
    const competitionLabel = competitionZh(label);
    for (const raw of asArray(stage.Events)) {
      const event = asRecord(raw);
      if (num(event.Epr) !== 2) continue;
      const home = asRecord(asArray(event.T1)[0]);
      const away = asRecord(asArray(event.T2)[0]);
      const homeScore = num(event.Tr1);
      const awayScore = num(event.Tr2);
      if (homeScore == null || awayScore == null) continue;
      const homeName = str(home.NmEn) || str(home.Nm);
      const awayName = str(away.NmEn) || str(away.Nm);
      const when = stageDate(event.Esd);
      out.push({
        eid: str(event.Eid),
        date: when.label,
        sortDate: when.sort,
        competition: competitionLabel,
        homeId: str(home.ID),
        awayId: str(away.ID),
        homeName,
        awayName,
        homeZh: localizeTeamName(homeName, /[\u4e00-\u9fff]/.test(str(home.Nm)) ? str(home.Nm) : ""),
        awayZh: localizeTeamName(awayName, /[\u4e00-\u9fff]/.test(str(away.Nm)) ? str(away.Nm) : ""),
        homeScore,
        awayScore,
        htHome: num(event.Trh1),
        htAway: num(event.Trh2),
      });
    }
  }
  return out;
}

async function loadStage(ccd: string, scd: string, competition: string): Promise<{ events: StageEvent[]; table: TableRow[]; failed?: boolean }> {
  if (!/^[a-z0-9-]{2,40}$/i.test(ccd) || !/^[a-z0-9-]{2,60}$/i.test(scd)) return { events: [], table: [] };
  const cacheKey = `ls:stage:${ccd}:${scd}`;
  const cached = cacheGet<{ events: StageEvent[]; table: TableRow[] }>(cacheKey);
  if (cached) return cached;
  const url = `${HOST}/stage/soccer/${ccd}/${scd}/8?countryCode=SG&locale=zh`;
  const payload = await fetchJson(url, 4500) || await fetchJson(url, 4500);
  if (!payload) return { events: [], table: [], failed: true };
  const stage = asRecord(asArray(payload.Stages)[0]);
  const parsed = {
    events: parseStageEvents(payload, competition),
    table: overallRows({ Stages: [stage] }),
  };
  cacheSet(cacheKey, parsed, parsed.events.length || parsed.table.length ? STAGE_TTL_MS : 60_000);
  return parsed;
}

function previousSlugs(scd: string, year: number): string[] {
  return [`${scd}-${year - 1}-${year}`, `${scd}-${year - 2}-${year - 1}`, `${scd}-${year - 1}`];
}

function involves(event: StageEvent, team: Match["home"]): boolean {
  return sameHistoryClub({ id: event.homeId, name: event.homeName, nameZh: event.homeZh }, team)
    || sameHistoryClub({ id: event.awayId, name: event.awayName, nameZh: event.awayZh }, team);
}

function isMeeting(event: StageEvent, home: Match["home"], away: Match["away"]): boolean {
  const homeHit = sameHistoryClub({ id: event.homeId, name: event.homeName, nameZh: event.homeZh }, home)
    || sameHistoryClub({ id: event.awayId, name: event.awayName, nameZh: event.awayZh }, home);
  const awayHit = sameHistoryClub({ id: event.homeId, name: event.homeName, nameZh: event.homeZh }, away)
    || sameHistoryClub({ id: event.awayId, name: event.awayName, nameZh: event.awayZh }, away);
  return homeHit && awayHit;
}

function currentName(eventSide: { id: string; name: string; nameZh: string }, match?: Match): string {
  if (!match) return eventSide.nameZh;
  if (sameHistoryClub({ id: eventSide.id, name: eventSide.name, nameZh: eventSide.nameZh }, match.home)) return match.home.nameZh;
  if (sameHistoryClub({ id: eventSide.id, name: eventSide.name, nameZh: eventSide.nameZh }, match.away)) return match.away.nameZh;
  return eventSide.nameZh;
}

function toHistory(event: StageEvent, perspective?: Match["home"], match?: Match): HistoryMatch {
  const row: HistoryMatch = {
    date: event.date,
    competition: event.competition,
    homeZh: currentName({ id: event.homeId, name: event.homeName, nameZh: event.homeZh }, match),
    awayZh: currentName({ id: event.awayId, name: event.awayName, nameZh: event.awayZh }, match),
    homeScore: event.homeScore,
    awayScore: event.awayScore,
    htHome: event.htHome,
    htAway: event.htAway,
  };
  if (!perspective) return row;
  const isHome = sameHistoryClub({ id: event.homeId, name: event.homeName, nameZh: event.homeZh }, perspective);
  const scored = isHome ? event.homeScore : event.awayScore;
  const conceded = isHome ? event.awayScore : event.homeScore;
  row.result = scored > conceded ? "胜" : scored < conceded ? "负" : "平";
  return row;
}

function formFrom(events: StageEvent[], team: Match["home"], currentEid: string, match?: Match): TeamForm | null {
  const recent = events
    .filter((event) => event.eid !== currentEid && involves(event, team))
    .sort((a, b) => `${b.sortDate}${b.eid}`.localeCompare(`${a.sortDate}${a.eid}`))
    .slice(0, 10);
  if (!recent.length) return null;
  const matches = recent.map((event) => toHistory(event, team, match));
  const results = matches.map((row) => row.result || "平");
  return {
    nameZh: team.nameZh,
    results,
    matches,
    wins: results.filter((item) => item === "胜").length,
    draws: results.filter((item) => item === "平").length,
    losses: results.filter((item) => item === "负").length,
    over25: matches.filter((row) => row.homeScore + row.awayScore > 2.5).length,
  };
}

function findStanding(rows: TableRow[], team: Match["home"]): StandingCompare | null {
  const hit = rows.find((row) => sameClub({ id: row.id, name: row.name, nameZh: row.nameZh }, team));
  if (!hit || hit.rank == null) return null;
  return {
    nameZh: team.nameZh,
    rank: hit.rank,
    played: hit.played,
    win: hit.win,
    draw: hit.draw,
    loss: hit.loss,
    goalsFor: hit.goalsFor,
    goalsAgainst: hit.goalsAgainst,
    points: hit.points,
  };
}

function pairStandings(rows: TableRow[], match: Match): MatchAnalysis["standings"] {
  const home = findStanding(rows, match.home);
  const away = findStanding(rows, match.away);
  if (!home && !away) return null;
  return {
    home: home || { nameZh: match.home.nameZh, rank: null, played: null, win: null, draw: null, loss: null, goalsFor: null, goalsAgainst: null, points: null },
    away: away || { nameZh: match.away.nameZh, rank: null, played: null, win: null, draw: null, loss: null, goalsFor: null, goalsAgainst: null, points: null },
  };
}

async function loadHalfScore(eid: string): Promise<{ htHome: number | null; htAway: number | null }> {
  if (!/^\d{1,12}$/.test(eid)) return { htHome: null, htAway: null };
  const cacheKey = `ls:ht:${eid}`;
  const cached = cacheGet<{ htHome: number | null; htAway: number | null }>(cacheKey);
  if (cached) return cached;
  const payload = await fetchJson(`${HOST}/scoreboard/soccer/${eid}?countryCode=SG&locale=en`, 3500);
  const parsed = { htHome: num(payload?.Trh1), htAway: num(payload?.Trh2) };
  cacheSet(cacheKey, parsed, parsed.htHome != null && parsed.htAway != null ? 30 * 60_000 : 5 * 60_000);
  return parsed;
}

async function fillHalfScores(events: StageEvent[], match: Match, currentEid: string): Promise<void> {
  const meetings = events
    .filter((event) => event.eid !== currentEid && isMeeting(event, match.home, match.away))
    .sort((a, b) => `${b.sortDate}${b.eid}`.localeCompare(`${a.sortDate}${a.eid}`));
  const recent = events
    .filter((event) => event.eid !== currentEid && (involves(event, match.home) || involves(event, match.away)))
    .sort((a, b) => `${b.sortDate}${b.eid}`.localeCompare(`${a.sortDate}${a.eid}`))
    .slice(0, 20);
  const missing = [...new Set([...meetings.slice(0, 8), ...recent.slice(0, 12)].filter((event) => event.htHome == null || event.htAway == null).map((event) => event.eid))].slice(0, 12);
  let cursor = 0;
  const worker = async () => {
    while (cursor < missing.length) {
      const eid = missing[cursor];
      cursor += 1;
      const half = await loadHalfScore(eid);
      for (const event of events) {
        if (event.eid !== eid) continue;
        event.htHome = half.htHome;
        event.htAway = half.htAway;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, missing.length) }, () => worker()));
}

function h2hFrom(events: StageEvent[], match: Match, currentEid: string): HistoryMatch[] {
  const seen = new Set<string>();
  const rows: Array<HistoryMatch & { sortDate: string }> = [];
  for (const event of events) {
    if (event.eid === currentEid || !isMeeting(event, match.home, match.away)) continue;
    const key = `${event.sortDate}:${event.homeZh}:${event.awayZh}:${event.homeScore}-${event.awayScore}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ ...toHistory(event, undefined, match), sortDate: event.sortDate });
  }
  return rows.sort((a, b) => b.sortDate.localeCompare(a.sortDate)).slice(0, 10).map(({ sortDate: _sortDate, ...row }) => row);
}

function summarizeH2h(rows: HistoryMatch[], match: Match): MatchAnalysis["h2hSummary"] {
  if (!rows.length) return null;
  let homeWins = 0;
  let draws = 0;
  let awayWins = 0;
  let goals = 0;
  let over25 = 0;
  let btts = 0;
  let htPlayed = 0;
  let htGoals = 0;
  for (const row of rows) {
    goals += row.homeScore + row.awayScore;
    if (row.homeScore + row.awayScore > 2.5) over25 += 1;
    if (row.homeScore > 0 && row.awayScore > 0) btts += 1;
    if (row.htHome != null && row.htAway != null) {
      htPlayed += 1;
      if (row.htHome + row.htAway > 0) htGoals += 1;
    }
    if (row.homeScore === row.awayScore) {
      draws += 1;
      continue;
    }
    const winnerHome = row.homeScore > row.awayScore;
    const winnerIsCurrentHome = winnerHome
      ? namesMatch(row.homeZh, match.home.nameZh) || namesMatch(row.homeZh, match.home.name)
      : namesMatch(row.awayZh, match.home.nameZh) || namesMatch(row.awayZh, match.home.name);
    if (winnerIsCurrentHome) homeWins += 1;
    else awayWins += 1;
  }
  return {
    homeWins,
    draws,
    awayWins,
    avgGoals: Math.round((goals / rows.length) * 10) / 10,
    over25Rate: Math.round((over25 / rows.length) * 100),
    bttsRate: Math.round((btts / rows.length) * 100),
    played: rows.length,
    over25,
    btts,
    htPlayed,
    htGoals,
  };
}

function espnDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value || "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

async function findEspnEventId(match: Match): Promise<{ id: string; slug: string } | null> {
  if (/^\d{5,12}$/.test(match.id)) return { id: match.id, slug: match.leagueSlug };
  const cacheKey = `espn:event:${match.id}:${match.singaporeDate}:${match.home.name}:${match.away.name}`;
  const cached = cacheGet<{ hit: { id: string; slug: string } | null }>(cacheKey);
  if (cached) return cached.hit;
  const days = new Set<string>();
  const kickoff = new Date(match.kickoff);
  if (!Number.isNaN(kickoff.getTime())) {
    for (const offset of [-1, 0, 1]) {
      const day = new Date(kickoff.getTime() + offset * 86400000);
      days.add(day.toISOString().slice(0, 10).replaceAll("-", ""));
    }
  }
  if (match.singaporeDate) days.add(match.singaporeDate.replaceAll("-", ""));
  const payloads = await Promise.all([...days].map((day) => fetchJson(`${ESPN}/all/scoreboard?dates=${day}`, 3500)));
  for (const payload of payloads) {
    for (const raw of asArray(payload?.events)) {
      const event = asRecord(raw);
      const comp = asRecord(asArray(event.competitions)[0]);
      const competitors = asArray(comp.competitors).map(asRecord);
      const home = competitors.find((row) => str(row.homeAway) === "home") || competitors[0];
      const away = competitors.find((row) => str(row.homeAway) === "away") || competitors[1];
      const homeName = str(asRecord(home?.team).displayName || asRecord(home?.team).name);
      const awayName = str(asRecord(away?.team).displayName || asRecord(away?.team).name);
      const direct = namesMatch(teamNameZh(homeName), match.home.nameZh) || namesMatch(homeName, match.home.name) || namesMatch(homeName, match.home.nameZh);
      const reverseAway = namesMatch(teamNameZh(awayName), match.away.nameZh) || namesMatch(awayName, match.away.name) || namesMatch(awayName, match.away.nameZh);
      const swappedHome = namesMatch(teamNameZh(homeName), match.away.nameZh) || namesMatch(homeName, match.away.name);
      const swappedAway = namesMatch(teamNameZh(awayName), match.home.nameZh) || namesMatch(awayName, match.home.name);
      if ((direct && reverseAway) || (swappedHome && swappedAway)) {
        const league = asRecord(event.league) ;
        const hit = { id: str(event.id), slug: str(asRecord(comp.league).slug || league.slug || match.leagueSlug) };
        cacheSet(cacheKey, { hit }, 30 * 60_000);
        return hit;
      }
    }
  }
  cacheSet(cacheKey, { hit: null }, 10 * 60_000);
  return null;
}

function espnForm(summary: Json, match: Match): { home: TeamForm | null; away: TeamForm | null } {
  const blocks = asArray(summary.lastFiveGames).map(asRecord);
  const read = (team: Match["home"], index: number): TeamForm | null => {
    const block = blocks.find((row) => {
      const name = str(asRecord(row.team).displayName || asRecord(row.team).name);
      return namesMatch(teamNameZh(name), team.nameZh) || namesMatch(name, team.name) || namesMatch(name, team.nameZh);
    }) || blocks[index];
    if (!block) return null;
    const matches: HistoryMatch[] = [];
    for (const raw of asArray(block.events).slice(0, 10)) {
      const event = asRecord(raw);
      const opponent = str(asRecord(event.opponent).displayName || asRecord(event.opponent).name);
      const homeScore = num(event.homeTeamScore);
      const awayScore = num(event.awayTeamScore);
      if (homeScore == null || awayScore == null) continue;
      const atHome = str(event.atVs) !== "@";
      const opponentZh = localizeTeamName(opponent);
      const scored = atHome ? homeScore : awayScore;
      const conceded = atHome ? awayScore : homeScore;
      const resultRaw = str(event.gameResult).toUpperCase();
      const result = resultRaw === "W" ? "胜" : resultRaw === "L" ? "负" : resultRaw === "D" || resultRaw === "T" ? "平" : scored > conceded ? "胜" : scored < conceded ? "负" : "平";
      matches.push({
        date: espnDate(str(event.gameDate)),
        competition: competitionZh(str(event.leagueName) || str(event.competitionName) || "近期赛事"),
        homeZh: atHome ? team.nameZh : opponentZh,
        awayZh: atHome ? opponentZh : team.nameZh,
        homeScore,
        awayScore,
        result,
      });
    }
    if (!matches.length) return null;
    const results = matches.map((row) => row.result || "平");
    return {
      nameZh: team.nameZh,
      results,
      matches,
      wins: results.filter((item) => item === "胜").length,
      draws: results.filter((item) => item === "平").length,
      losses: results.filter((item) => item === "负").length,
      over25: matches.filter((row) => row.homeScore + row.awayScore > 2.5).length,
    };
  };
  return { home: read(match.home, 0), away: read(match.away, 1) };
}

function espnH2h(summary: Json, match: Match): HistoryMatch[] {
  const series = asArray(summary.seasonseries).map(asRecord).find((row) => str(row.type) === "head-to-head") || asRecord(asArray(summary.seasonseries)[0]);
  const rows: HistoryMatch[] = [];
  for (const raw of asArray(series.events)) {
    const event = asRecord(raw);
    if (str(event.status) && str(event.status) !== "post") continue;
    const competitors = asArray(event.competitors).map(asRecord);
    const home = competitors.find((row) => str(row.homeAway) === "home") || competitors[0];
    const away = competitors.find((row) => str(row.homeAway) === "away") || competitors[1];
    const homeScore = num(asRecord(home?.score).value ?? home?.score);
    const awayScore = num(asRecord(away?.score).value ?? away?.score);
    if (homeScore == null || awayScore == null) continue;
    const homeName = str(asRecord(home?.team).displayName);
    const awayName = str(asRecord(away?.team).displayName);
    rows.push({
      date: espnDate(str(event.date)),
      competition: competitionZh(str(event.competitionName) || match.leagueNameZh),
      homeZh: localizeTeamName(homeName),
      awayZh: localizeTeamName(awayName),
      homeScore,
      awayScore,
    });
  }
  return rows.slice(0, 10);
}

async function espnStandings(slug: string, match: Match): Promise<MatchAnalysis["standings"]> {
  if (!slug || slug.startsWith("ls:")) return null;
  try {
    const table = await loadStandings(slug);
    const rows: TableRow[] = table.rows.map((row) => ({
      id: row.teamId,
      name: row.team,
      nameZh: row.teamZh,
      rank: row.rank,
      played: row.played,
      win: row.win,
      draw: row.draw,
      loss: row.loss,
      goalsFor: null,
      goalsAgainst: null,
      points: row.points,
    }));
    const paired = pairStandings(rows, match);
    if (!paired) return null;
    return paired;
  } catch {
    return null;
  }
}

async function fillEspnGoals(slug: string, standings: MatchAnalysis["standings"]): Promise<MatchAnalysis["standings"]> {
  if (!standings || !slug) return standings;
  try {
    const json = await fetchJson(`https://site.api.espn.com/apis/v2/sports/soccer/${encodeURIComponent(slug)}/standings`);
    if (!json) return standings;
    const groups = asArray(json.children);
    const tables = groups.length ? groups.map((group) => asRecord(asRecord(group).standings)) : [asRecord(json.standings)];
    const goals = new Map<string, { gf: number | null; ga: number | null }>();
    for (const table of tables) {
      for (const raw of asArray(table.entries)) {
        const entry = asRecord(raw);
        const name = str(asRecord(entry.team).displayName);
        const stats = asArray(entry.stats).map(asRecord);
        const read = (key: string) => num(stats.find((stat) => str(stat.name) === key)?.value ?? stats.find((stat) => str(stat.name) === key)?.displayValue);
        goals.set(norm(teamNameZh(name)), { gf: read("pointsFor"), ga: read("pointsAgainst") });
        goals.set(norm(name), { gf: read("pointsFor"), ga: read("pointsAgainst") });
      }
    }
    const apply = (row: StandingCompare): StandingCompare => {
      const hit = goals.get(norm(row.nameZh));
      if (!hit) return row;
      return { ...row, goalsFor: row.goalsFor ?? hit.gf, goalsAgainst: row.goalsAgainst ?? hit.ga };
    };
    return { home: apply(standings.home), away: apply(standings.away) };
  } catch {
    return standings;
  }
}

async function resolveAnalysisMatch(match: Match): Promise<Match> {
  if (/^ls-\d+$/.test(match.id) && match.stageCcd && match.stageScd) return match;
  const date = match.singaporeDate || "";
  if (!date || (match.sport && match.sport !== "football")) return match;
  try {
    const board = await loadLiveScoreBoard("soccer", date, false);
    const kick = Date.parse(match.kickoff);
    const hit = board.find((item) => {
      const other = Date.parse(item.kickoff);
      if (Number.isFinite(kick) && Number.isFinite(other) && Math.abs(kick - other) > 6 * 60 * 60 * 1000) return false;
      const direct = sameClub(match.home, item.home) && sameClub(match.away, item.away);
      const swapped = sameClub(match.home, item.away) && sameClub(match.away, item.home);
      return direct || swapped;
    });
    if (!hit) return match;
    const swapped = sameClub(match.home, hit.away) && sameClub(match.away, hit.home) && !(sameClub(match.home, hit.home) && sameClub(match.away, hit.away));
    return {
      ...match,
      id: hit.id,
      stageCcd: match.stageCcd || hit.stageCcd,
      stageScd: match.stageScd || hit.stageScd,
      compId: match.compId || hit.compId,
      home: { ...match.home, id: swapped ? hit.away.id : hit.home.id },
      away: { ...match.away, id: swapped ? hit.home.id : hit.away.id },
    };
  } catch {
    return match;
  }
}

export function mergeBetsHistory(match: Match, analysis: MatchAnalysis | null, history: { h2h: HistoryMatch[]; formHome: TeamForm | null; formAway: TeamForm | null } | null): MatchAnalysis | null {
  if (!history) return analysis;
  const base = analysis || { standings: null, h2h: [], h2hSummary: null, formHome: null, formAway: null };
  const h2h = history.h2h.length ? history.h2h : base.h2h;
  const formHome = history.formHome?.matches.length ? history.formHome : base.formHome;
  const formAway = history.formAway?.matches.length ? history.formAway : base.formAway;
  return {
    standings: base.standings,
    h2h,
    h2hSummary: summarizeH2h(h2h, match),
    formHome,
    formAway,
  };
}

export async function loadMatchAnalysis(match: Match, betsToken = ""): Promise<MatchAnalysis> {
  const historyPromise = betsToken ? loadBetsHistory(match, betsToken) : Promise.resolve(null);
  const source = await resolveAnalysisMatch(match);
  const cacheKey = `analysis:v8:${match.id}:${match.betsEventId || ""}:${source.home.id}:${source.away.id}:${betsToken ? "paid" : "free"}`;
  const cached = cacheGet<MatchAnalysis>(cacheKey);
  if (cached) return cached;

  const currentEid = source.id.replace(/^(ls-|lsb-|lst-)/, "");
  const year = Number((source.singaporeDate || "").slice(0, 4)) || new Date().getUTCFullYear();
  let ccd = source.stageCcd || "";
  let scd = source.stageScd || "";
  let compId = source.compId || "";
  match = source;

  const espnRefPromise = findEspnEventId(match);
  if (/^ls-\d+$/.test(match.id) && (!ccd || !scd || !compId)) {
    const board = await fetchJson(`${HOST}/scoreboard/soccer/${currentEid}?countryCode=SG&locale=zh`);
    const stage = asRecord(board?.Stg);
    ccd = ccd || str(stage.Ccd);
    scd = scd || str(stage.Scd);
    compId = compId || str(stage.CompId);
  }

  const domestic = ccd ? DOMESTIC_STAGE[ccd] : undefined;
  const [tableLoaded, currentStage, domesticTable, domesticStage] = await Promise.all([
    compId ? loadLiveScoreTable(compId) : Promise.resolve([] as TableRow[]),
    ccd && scd ? loadStage(ccd, scd, "") : Promise.resolve({ events: [] as StageEvent[], table: [] as TableRow[], failed: Boolean(ccd || scd) }),
    domestic?.compId ? loadLiveScoreTable(domestic.compId) : Promise.resolve([] as TableRow[]),
    domestic && ccd ? loadStage(ccd, domestic.scd, "") : Promise.resolve({ events: [] as StageEvent[], table: [] as TableRow[] }),
  ]);
  let tableRows: TableRow[] = tableLoaded.length ? tableLoaded : currentStage.table;
  let events: StageEvent[] = currentStage.events;
  const cupLike = Boolean(scd && domestic && scd !== domestic.scd);
  if (domestic && (cupLike || !tableRows.length || events.length < 8)) {
    if (!tableRows.length) tableRows = domesticTable.length ? domesticTable : domesticStage.table;
    events = events.concat(domesticStage.events);
  }

  const needHistory = h2hFrom(events, match, currentEid).length < 2
    || (formFrom(events, match.home, currentEid, match)?.matches.length || 0) < 10
    || (formFrom(events, match.away, currentEid, match)?.matches.length || 0) < 10;
  if (needHistory && ccd && scd) {
    const slugs = [
      ...(domestic ? previousSlugs(domestic.scd, year) : []),
      ...previousSlugs(scd, year),
    ];
    const seenSlug = new Set<string>();
    const picked: string[] = [];
    for (const slug of slugs) {
      if (seenSlug.has(slug) || slug === scd || slug === domestic?.scd) continue;
      seenSlug.add(slug);
      picked.push(slug);
      if (picked.length >= 4) break;
    }
    const previousStages = await Promise.all(picked.map((slug) => loadStage(ccd, slug, "")));
    for (const previous of previousStages) {
      if (previous.events.length) events = events.concat(previous.events);
    }
  }

  const halfPromise = Promise.race([
    fillHalfScores(events, match, currentEid),
    new Promise<void>((resolve) => setTimeout(resolve, 1200)),
  ]);
  let standings = pairStandings(tableRows, match);

  const espnRef = await espnRefPromise;
  const summaryPromise = espnRef
    ? fetchJson(`${ESPN}/all/summary?event=${encodeURIComponent(espnRef.id)}`, 3500)
    : Promise.resolve(null);
  const standingsPromise = !standings
    ? (async () => {
      const slug = espnRef?.slug || domestic?.espn || "";
      if (!slug) return null;
      let next = await espnStandings(slug, match);
      if (!next && domestic?.espn) next = await espnStandings(domestic.espn, match);
      if (next) next = await fillEspnGoals(domestic?.espn || slug, next);
      return next;
    })()
    : Promise.resolve(standings);
  const [summary, standingHit] = await Promise.all([summaryPromise, standingsPromise, halfPromise]);
  let h2h = h2hFrom(events, match, currentEid);
  let formHome = formFrom(events, match.home, currentEid, match);
  let formAway = formFrom(events, match.away, currentEid, match);
  if (summary) {
    const espnMeetings = espnH2h(summary, match);
    if (espnMeetings.length > h2h.length) h2h = espnMeetings;
    const espnRecent = espnForm(summary, match);
    if ((espnRecent.home?.matches.length || 0) > (formHome?.matches.length || 0)) formHome = espnRecent.home;
    if ((espnRecent.away?.matches.length || 0) > (formAway?.matches.length || 0)) formAway = espnRecent.away;
  }
  if (!standings && standingHit) standings = standingHit;
  const betsHistory = await historyPromise;
  const merged = mergeBetsHistory(match, {
    standings,
    h2h,
    h2hSummary: summarizeH2h(h2h, match),
    formHome,
    formAway,
  }, betsHistory);
  const analysis: MatchAnalysis = merged || {
    standings,
    h2h,
    h2hSummary: summarizeH2h(h2h, match),
    formHome,
    formAway,
  };
  const thin = !analysis.h2h.length && !(analysis.formHome?.matches.length) && !(analysis.formAway?.matches.length);
  const stageMissing = /^ls-\d+$/.test(match.id) && (!ccd || !scd || Boolean(currentStage.failed));
  if (thin && stageMissing && !betsHistory) throw new Error("analysis stage unavailable");
  if (!thin) cacheSet(cacheKey, analysis, analysisTtl(match.state));
  return analysis;
}

export async function enrichFootballRanks(matches: Match[]): Promise<Match[]> {
  const compIds = [...new Set(matches.filter((match) => match.home.rank == null || match.away.rank == null).map((match) => match.compId || "").filter(Boolean))];
  const tables = new Map<string, TableRow[]>();
  await Promise.all(compIds.slice(0, 24).map(async (compId) => {
    tables.set(compId, await loadLiveScoreTable(compId));
  }));

  const missingDomestic = matches.filter((match) => (match.home.rank == null || match.away.rank == null) && match.stageCcd && DOMESTIC_STAGE[match.stageCcd]?.compId && !tables.get(DOMESTIC_STAGE[match.stageCcd].compId || "")?.length);
  const extraIds = [...new Set(missingDomestic.map((match) => DOMESTIC_STAGE[match.stageCcd || ""]?.compId || "").filter(Boolean))];
  await Promise.all(extraIds.map(async (compId) => {
    if (!tables.has(compId)) tables.set(compId, await loadLiveScoreTable(compId));
  }));

  return matches.map((match) => {
    if (match.home.rank != null && match.away.rank != null) return match;
    const rows = [
      ...(match.compId ? tables.get(match.compId) || [] : []),
      ...(match.stageCcd && DOMESTIC_STAGE[match.stageCcd]?.compId ? tables.get(DOMESTIC_STAGE[match.stageCcd].compId || "") || [] : []),
    ];
    if (!rows.length) return match;
    const home = findStanding(rows, match.home);
    const away = findStanding(rows, match.away);
    return {
      ...match,
      home: { ...match.home, rank: match.home.rank ?? home?.rank ?? null },
      away: { ...match.away, rank: match.away.rank ?? away?.rank ?? null },
    };
  });
}

export function applyAnalysisRanks(match: Match, analysis: MatchAnalysis | null): Match {
  if (!analysis?.standings) return match;
  return {
    ...match,
    home: { ...match.home, rank: match.home.rank ?? analysis.standings.home.rank },
    away: { ...match.away, rank: match.away.rank ?? analysis.standings.away.rank },
  };
}
