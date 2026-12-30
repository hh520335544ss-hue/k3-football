import { cacheGet, cacheSet } from "./cache";
import { loadLiveScoreBoard, loadLiveScoreLineupPayload } from "./livescore";
import { playerDisplayName, playerNameZh } from "./player-zh";
import { teamNameZh } from "./teams-zh";
import type { InjuryItem, Match, MatchIntel, ScorerItem } from "./types";
import { localizeTeamName } from "./zh-names";

const ESPN = "https://site.api.espn.com/apis/site/v2/sports/soccer";
const UA = "Mozilla/5.0 (compatible; LvyinDingpan/1.0)";
const INTEL_TTL_MS = 10 * 60_000;

type Json = Record<string, unknown>;

const LEAGUE_SLUGS: Array<[RegExp, string]> = [
  [/(?:england|英格兰).{0,24}premier league|英超/i, "eng.1"],
  [/(?:england|英格兰).{0,24}championship|英冠/i, "eng.2"],
  [/(?:england|英格兰).{0,24}(?:league one|league 1\b)|英甲/i, "eng.3"],
  [/(?:england|英格兰).{0,24}(?:league two|league 2\b)|英乙/i, "eng.4"],
  [/laliga|la liga|西甲/i, "esp.1"],
  [/\bserie a\b|意甲/i, "ita.1"],
  [/bundesliga|德甲/i, "ger.1"],
  [/(?:france|法国).{0,16}ligue 1\b|法甲/i, "fra.1"],
  [/primeira|liga portugal(?!\s*2)|葡超/i, "por.1"],
  [/eredivisie|荷甲/i, "ned.1"],
  [/saudi pro|沙特联/i, "ksa.1"],
  [/\bmls\b|美职联/i, "usa.1"],
  [/brasileir|巴甲/i, "bra.1"],
  [/liga profesional|阿甲/i, "arg.1"],
  [/champions league|欧冠/i, "uefa.champions"],
  [/europa league|欧联/i, "uefa.europa"],
];

function asRecord(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Json : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

async function fetchJson(url: string, timeoutMs = 4500): Promise<Json | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) return null;
    return asRecord(await res.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function leagueSlugOf(match: Match): string {
  const blob = `${match.leagueSlug} ${match.leagueName} ${match.leagueNameZh}`;
  if (/女|women|u-?\d|青年/i.test(blob)) return "";
  if (/伊拉克|iraq|埃及|egypt|印度|india|苏格兰|scotland|威尔士|wales/i.test(blob) && /premier league|英超/i.test(blob)) return "";
  const hit = LEAGUE_SLUGS.find(([pattern, slug]) => {
    if (!pattern.test(blob)) return false;
    if (slug === "eng.1" && /championship|英冠|league one|英甲|league two|英乙/i.test(blob)) return false;
    if (slug === "eng.3" && /scotland|苏格兰|苏甲/i.test(blob)) return false;
    if (slug === "ita.1" && /serie b|意乙|brazil|巴西/i.test(blob)) return false;
    if (slug === "fra.1" && /ligue 2|法乙|tunisia|突尼斯/i.test(blob)) return false;
    return true;
  });
  return hit?.[1] || "";
}

function normName(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(fc|sc|cf|afc|club)\b/g, " ")
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, "");
}

function namesClose(left: string, right: string): boolean {
  const a = normName(left);
  const b = normName(right);
  if (!a || !b) return false;
  return a === b || (a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a)));
}

function positionZh(value: string): string {
  const raw = value.trim();
  if (!raw) return "";
  if (/goalkeeper|^g$|^gk$/i.test(raw)) return "门将";
  if (/defend|^d$|^df$/i.test(raw)) return "后卫";
  if (/midfield|^m$|^mf$/i.test(raw)) return "中场";
  if (/forward|attack|^f$|^fw$/i.test(raw)) return "前锋";
  return raw;
}

function reasonZh(status: string, detail: string): { kind: InjuryItem["kind"]; reason: string } {
  const blob = `${status} ${detail}`;
  const suspension = /suspend|suspension|red card|yellow card|停赛|ban/i.test(blob);
  const kind: InjuryItem["kind"] = suspension ? "suspension" : "injury";
  const mapped = detail
    .replace(/hamstring/gi, "腿筋")
    .replace(/knee/gi, "膝盖")
    .replace(/ankle/gi, "脚踝")
    .replace(/muscle/gi, "肌肉")
    .replace(/groin/gi, "腹股沟")
    .replace(/calf/gi, "小腿")
    .replace(/thigh/gi, "大腿")
    .replace(/shoulder/gi, "肩部")
    .replace(/back/gi, "背部")
    .replace(/illness/gi, "疾病")
    .replace(/knock/gi, "碰撞")
    .replace(/suspended|suspension/gi, "停赛")
    .trim();
  const statusZh = /out/i.test(status) ? "缺阵"
    : /doubtful/i.test(status) ? "出战成疑"
      : /questionable/i.test(status) ? "出战不确定"
        : /day-to-day/i.test(status) ? "观察中"
          : status;
  const reason = [kind === "suspension" ? "停赛" : "伤病", mapped || statusZh].filter(Boolean).join(" · ");
  return { kind, reason };
}

function returnTextOf(row: Json): string {
  const details = asRecord(row.details);
  const raw = text(details.returnDate || row.returnDate || details.date || "");
  if (!raw) return "";
  const stamp = Date.parse(raw);
  if (!Number.isFinite(stamp)) return raw;
  return new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Singapore", month: "numeric", day: "numeric" }).format(new Date(stamp));
}

function injuryFromRow(row: Json): InjuryItem | null {
  const athlete = asRecord(row.athlete);
  const name = text(athlete.displayName || athlete.fullName || row.displayName || row.name);
  if (!name) return null;
  const status = text(row.status || asRecord(row.type).description || asRecord(row.type).name);
  if (/^active$/i.test(status)) return null;
  const detail = text(asRecord(row.details).type || asRecord(row.details).detail || row.longComment || row.shortComment || row.description);
  const mapped = reasonZh(status, detail);
  const position = positionZh(text(asRecord(athlete.position).abbreviation || asRecord(athlete.position).displayName || row.position));
  return {
    name,
    nameZh: playerNameZh(name) || name,
    position,
    reason: mapped.reason,
    kind: mapped.kind,
    returnText: returnTextOf(row),
  };
}

function teamMatches(label: string, team: Match["home"]): boolean {
  return [team.name, team.nameZh, team.shortName].filter(Boolean).some((name) => namesClose(label, name));
}

async function resolveEspnEvent(match: Match, slug: string): Promise<string> {
  if (/^\d{6,12}$/.test(match.id)) return match.id;
  const kickoff = Date.parse(match.kickoff);
  const day = Number.isFinite(kickoff) ? new Date(kickoff) : new Date();
  const stamp = `${day.getUTCFullYear()}${String(day.getUTCMonth() + 1).padStart(2, "0")}${String(day.getUTCDate()).padStart(2, "0")}`;
  const urls = [
    slug ? `${ESPN}/${slug}/scoreboard?dates=${stamp}` : "",
    `${ESPN}/all/scoreboard?dates=${stamp}`,
  ].filter(Boolean);
  for (const url of urls) {
    const payload = await fetchJson(url);
    for (const event of asArray(payload?.events)) {
      const row = asRecord(event);
      const competitors = asArray(asRecord(asArray(row.competitions)[0]).competitors);
      const names = competitors.map((item) => text(asRecord(asRecord(item).team).displayName || asRecord(asRecord(item).team).name));
      const homeHit = names.some((name) => teamMatches(name, match.home));
      const awayHit = names.some((name) => teamMatches(name, match.away));
      if (homeHit && awayHit) return text(row.id);
    }
  }
  return "";
}

function injuriesFromSummary(summary: Json, match: Match): { home: InjuryItem[]; away: InjuryItem[] } {
  const home: InjuryItem[] = [];
  const away: InjuryItem[] = [];
  for (const group of asArray(summary.injuries)) {
    const row = asRecord(group);
    const team = asRecord(row.team);
    const label = text(team.displayName || team.name);
    const bucket = teamMatches(label, match.home) ? home : teamMatches(label, match.away) ? away : null;
    if (!bucket) continue;
    for (const item of asArray(row.injuries)) {
      const parsed = injuryFromRow(asRecord(item));
      if (parsed) bucket.push(parsed);
    }
  }
  for (const side of ["home", "away"] as const) {
    const roster = asRecord(asArray(summary.rosters).find((item) => text(asRecord(item).homeAway) === side));
    const bucket = side === "home" ? home : away;
    for (const player of asArray(roster.roster)) {
      const row = asRecord(player);
      for (const injury of asArray(row.injuries)) {
        const parsed = injuryFromRow({ ...asRecord(injury), athlete: row.athlete || row });
        if (parsed && !bucket.some((item) => item.name === parsed.name)) bucket.push(parsed);
      }
    }
  }
  return { home, away };
}

async function injuriesFromLeague(slug: string, match: Match): Promise<{ home: InjuryItem[]; away: InjuryItem[] }> {
  const payload = await fetchJson(`${ESPN}/${slug}/injuries`);
  const home: InjuryItem[] = [];
  const away: InjuryItem[] = [];
  for (const group of asArray(payload?.injuries)) {
    const row = asRecord(group);
    const label = text(row.displayName || asRecord(row.team).displayName);
    const bucket = teamMatches(label, match.home) ? home : teamMatches(label, match.away) ? away : null;
    if (!bucket) continue;
    for (const item of asArray(row.injuries)) {
      const parsed = injuryFromRow(asRecord(item));
      if (parsed) bucket.push(parsed);
    }
  }
  return { home, away };
}

async function scorersFromLeague(slug: string): Promise<ScorerItem[]> {
  const payload = await fetchJson(`${ESPN}/${slug}/statistics`);
  const groups = asArray(payload?.stats);
  const goals = groups.map(asRecord).find((group) => /goal/i.test(text(group.name)) && !/against|conceded/i.test(text(group.name)));
  const leaders = asArray(goals?.leaders).slice(0, 10);
  return leaders.map((item) => {
    const row = asRecord(item);
    const athlete = asRecord(row.athlete);
    const team = asRecord(row.team || athlete.team);
    const name = text(athlete.displayName || athlete.fullName);
    const teamName = text(team.displayName || team.name);
    const goalsValue = Number(row.value);
    return {
      name,
      nameZh: playerNameZh(name) || name,
      team: teamName,
      teamZh: localizeTeamName(teamName, teamNameZh(teamName)) || teamName,
      goals: Number.isFinite(goalsValue) ? goalsValue : 0,
    };
  }).filter((item) => item.name && item.goals > 0);
}

function mergeInjuries(primary: InjuryItem[], extra: InjuryItem[]): InjuryItem[] {
  const out = [...primary];
  for (const item of extra) {
    if (!out.some((row) => row.name === item.name)) out.push(item);
  }
  return out;
}

function returnTextFromStamp(value: unknown): string {
  const raw = text(value);
  const hit = raw.match(/^(\d{4})(\d{2})(\d{2})/);
  if (!hit) return "";
  return `${Number(hit[2])}月${Number(hit[3])}日`;
}

function liveScoreKind(row: Json): InjuryItem["kind"] {
  const reason = text(row.Rs);
  const posA = Number(row.PosA);
  const rt = Number(row.Rt);
  if (posA === 8 || rt === 2 || rt === 3 || /suspend|suspension|停赛|禁赛|yellow card|red card/i.test(reason)) return "suspension";
  if (/doubt|questionable|存疑|出战成疑|50-50/i.test(reason)) return "doubtful";
  return "injury";
}

function liveScorePosition(row: Json): string {
  const raw = text(row.Pon);
  if (/守门|门将|goalkeeper/i.test(raw) || Number(row.Pos) === 1) return "门将";
  if (/后卫|defend/i.test(raw) || Number(row.Pos) === 2) return "后卫";
  if (/中场|midfield/i.test(raw) || Number(row.Pos) === 3) return "中场";
  if (/前锋|forward|attack/i.test(raw) || Number(row.Pos) === 4) return "前锋";
  return raw;
}

export function injuriesFromLiveScoreLineups(payload: Json | null | undefined): { home: InjuryItem[]; away: InjuryItem[] } {
  const home: InjuryItem[] = [];
  const away: InjuryItem[] = [];
  for (const team of asArray(payload?.Lu).map(asRecord)) {
    const bucket = Number(team.Tnb) === 2 ? away : Number(team.Tnb) === 1 ? home : null;
    if (!bucket) continue;
    for (const item of asArray(team.IS).map(asRecord)) {
      const name = [text(item.Fn), text(item.Ln)].filter(Boolean).join(" ") || text(item.Snm || item.Pn);
      if (!name) continue;
      const kind = liveScoreKind(item);
      const reason = text(item.Rs) || (kind === "suspension" ? "停赛" : kind === "doubtful" ? "存疑" : "伤病");
      bucket.push({
        name,
        nameZh: playerDisplayName(name) || name,
        position: liveScorePosition(item),
        reason,
        kind,
        returnText: returnTextFromStamp(item.Rton),
      });
    }
  }
  return { home, away };
}

async function liveScoreEventId(match: Match): Promise<string> {
  if (/^ls-\d{1,12}$/.test(match.id)) return match.id.slice(3);
  const day = match.singaporeDate;
  if (!day) return "";
  try {
    const board = await loadLiveScoreBoard("soccer", day, match.state === "in", true);
    const hit = board.find((item) => {
      if (!item.id.startsWith("ls-")) return false;
      const homeHit = [match.home.name, match.home.nameZh].some((name) => [item.home.name, item.home.nameZh].some((other) => namesClose(name, other)));
      const awayHit = [match.away.name, match.away.nameZh].some((name) => [item.away.name, item.away.nameZh].some((other) => namesClose(name, other)));
      return homeHit && awayHit;
    });
    return hit ? hit.id.slice(3) : "";
  } catch {
    return "";
  }
}

async function injuriesFromLiveScore(match: Match): Promise<{ home: InjuryItem[]; away: InjuryItem[] }> {
  const eid = await liveScoreEventId(match);
  if (!eid) return { home: [], away: [] };
  const payload = await loadLiveScoreLineupPayload(eid);
  return injuriesFromLiveScoreLineups(payload);
}

export async function loadMatchIntel(match: Match): Promise<MatchIntel> {
  const cacheKey = `intel:v2:${match.id}:${match.home.name}:${match.away.name}`;
  const cached = cacheGet<MatchIntel>(cacheKey);
  if (cached) return cached;
  const slug = leagueSlugOf(match);
  const eventId = await resolveEspnEvent(match, slug);
  const summary = eventId ? await fetchJson(`${ESPN}/all/summary?event=${encodeURIComponent(eventId)}`) : null;
  const fromSummary = summary ? injuriesFromSummary(summary, match) : { home: [], away: [] };
  const fromLeague = slug ? await injuriesFromLeague(slug, match) : { home: [], away: [] };
  const fromLiveScore = await injuriesFromLiveScore(match);
  const scorers = slug ? await scorersFromLeague(slug) : [];
  const home = mergeInjuries(fromLiveScore.home, mergeInjuries(fromSummary.home, fromLeague.home));
  const away = mergeInjuries(fromLiveScore.away, mergeInjuries(fromSummary.away, fromLeague.away));
  const intel: MatchIntel = {
    home,
    away,
    scorers,
    source: fromLiveScore.home.length || fromLiveScore.away.length ? "livescore" : eventId || slug ? "espn" : "",
  };
  cacheSet(cacheKey, intel, INTEL_TTL_MS);
  return intel;
}
