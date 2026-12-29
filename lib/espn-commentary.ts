import { cacheGet, cacheSet } from "./cache";
import { firstEspnOdds, parseEspnMarket } from "./market";
import { playerNameZh } from "./player-zh";
import type { MarketBook, Match, MatchEvent } from "./types";

const ESPN = "https://site.api.espn.com/apis/site/v2/sports/soccer";
const UA = "Mozilla/5.0 (compatible; LvyinDingpan/1.0)";

type Json = Record<string, unknown>;

export interface EspnMatchExtras {
  eventId: string;
  commentary: string[];
  events: MatchEvent[];
  photos: Record<string, string>;
  market: MarketBook | null;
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

function norm(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
    .trim();
}

function namesClose(a: string, b: string): boolean {
  const left = norm(a);
  const right = norm(b);
  if (!left || !right || left.length < 3 || right.length < 3) return false;
  return left === right || left.includes(right) || right.includes(left);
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

function ymd(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

function candidateDates(match: Match): string[] {
  const dates = new Set<string>();
  const kickoff = Date.parse(match.kickoff);
  if (Number.isFinite(kickoff)) {
    for (const offset of [-1, 0, 1]) dates.add(ymd(new Date(kickoff + offset * 86400000)));
  }
  if (match.singaporeDate) {
    const base = Date.parse(`${match.singaporeDate}T12:00:00+08:00`);
    if (Number.isFinite(base)) {
      for (const offset of [-1, 0, 1]) dates.add(ymd(new Date(base + offset * 86400000)));
    }
  }
  return [...dates];
}

function teamHit(match: Match, homeName: string, awayName: string): boolean {
  const homeNames = [match.home.name, match.home.nameZh, match.home.shortName];
  const awayNames = [match.away.name, match.away.nameZh, match.away.shortName];
  const homeOk = homeNames.some((name) => namesClose(name, homeName));
  const awayOk = awayNames.some((name) => namesClose(name, awayName));
  if (homeOk && awayOk) return true;
  const swappedHome = homeNames.some((name) => namesClose(name, awayName));
  const swappedAway = awayNames.some((name) => namesClose(name, homeName));
  return swappedHome && swappedAway;
}

async function findEspnEventId(match: Match): Promise<string> {
  const cacheKey = `espn:find:${match.id}:${match.singaporeDate}`;
  const cached = cacheGet<string>(cacheKey);
  if (cached != null) return cached;
  const boards = await Promise.all(candidateDates(match).map((date) => fetchJson(`${ESPN}/all/scoreboard?dates=${date}`)));
  for (const board of boards) {
    for (const raw of asArray(board?.events)) {
      const event = asRecord(raw);
      const comp = asRecord(asArray(event.competitions)[0]);
      const competitors = asArray(comp.competitors).map(asRecord);
      const home = competitors.find((row) => str(row.homeAway) === "home") || competitors[0];
      const away = competitors.find((row) => str(row.homeAway) === "away") || competitors[1];
      const homeName = str(asRecord(home?.team).displayName || asRecord(home?.team).name);
      const awayName = str(asRecord(away?.team).displayName || asRecord(away?.team).name);
      if (teamHit(match, homeName, awayName)) {
        const id = str(event.id);
        cacheSet(cacheKey, id, 30 * 60_000);
        return id;
      }
    }
  }
  cacheSet(cacheKey, "", 5 * 60_000);
  return "";
}

function teamZh(match: Match, english: string): string {
  if (namesClose(english, match.home.name) || namesClose(english, match.home.nameZh) || /braga/i.test(english)) {
    return match.home.nameZh;
  }
  if (namesClose(english, match.away.name) || namesClose(english, match.away.nameZh) || /viseu|academico/i.test(english)) {
    return match.away.nameZh;
  }
  return english;
}

function sideTag(match: Match, english: string): string {
  const zh = teamZh(match, english);
  if (zh === match.home.nameZh) return `${zh}（主）`;
  if (zh === match.away.nameZh) return `${zh}（客）`;
  return zh;
}

function minutePrefix(text: string): { minute: string; body: string } {
  const hit = text.match(/^(\d+(?:'\+\d+'?|\+\d+)?)'?\s+(.*)$/);
  if (!hit) return { minute: "", body: text };
  const minute = hit[1].replace(/'/g, "").replace(/\+$/, "");
  return { minute: minute.includes("+") ? `${minute}'` : `${minute}'`, body: hit[2] };
}

function zhPlayer(name: string): string {
  return playerNameZh(name.replace(/\s+\(.*\)$/, "").trim());
}

export function localizeEspnCommentary(raw: string, match: Match): string {
  const { minute, body } = minutePrefix(raw.trim());
  const stamp = minute ? `${minute} ` : "";
  const text = body.trim();
  if (!text) return "";

  if (/lineups are announced/i.test(text)) return `${stamp}双方首发名单公布，球员正在热身。`;
  if (/^first half begins/i.test(text)) return `${stamp}上半场比赛开始。`;
  if (/^second half begins/i.test(text)) return `${stamp}下半场比赛开始。`;
  if (/first half ends/i.test(text)) {
    const score = text.match(/(\d+)\s*,\s*.*?(\d+)/);
    return score ? `${stamp}上半场结束，半场比分 ${score[1]}-${score[2]}。` : `${stamp}上半场结束。`;
  }
  if (/second half ends|match ends|full time/i.test(text)) {
    const score = text.match(/(\d+)\s*,\s*.*?(\d+)/);
    return score ? `${stamp}全场比赛结束，最终比分 ${score[1]}-${score[2]}。` : `${stamp}全场比赛结束。`;
  }

  const corner = text.match(/^Corner,\s*([^.]+)\.\s*(?:Conceded by\s+(.+?))?\.?$/i);
  if (corner) {
    const conceded = corner[2] ? `，由${zhPlayer(corner[2])}送出` : "";
    return `${stamp}${sideTag(match, corner[1])}获得角球${conceded}。`;
  }

  const attempt = text.match(/^Attempt (saved|missed|blocked)\.\s*(.+?)\s*\(([^)]+)\)\s*(.*)$/i);
  if (attempt) {
    const verb = attempt[1].toLowerCase() === "saved" ? "射门被扑出" : attempt[1].toLowerCase() === "blocked" ? "射门被封堵" : "射门偏出";
    return `${stamp}${zhPlayer(attempt[2])}（${teamZh(match, attempt[3])}）${verb}。`;
  }

  const foul = text.match(/^Foul by\s+(.+?)\s*\(([^)]+)\)/i);
  if (foul) return `${stamp}${zhPlayer(foul[1])}（${teamZh(match, foul[2])}）犯规。`;

  const free = text.match(/^(.+?)\s*\(([^)]+)\)\s*wins a free kick(?:\s+(.+))?/i);
  if (free) {
    const where = /right wing/i.test(free[3] || "") ? "右路" : /left wing/i.test(free[3] || "") ? "左路" : /attacking/i.test(free[3] || "") ? "前场" : /defensive/i.test(free[3] || "") ? "后场" : "";
    return `${stamp}${zhPlayer(free[1])}（${teamZh(match, free[2])}）在${where || "场上"}赢得任意球。`;
  }

  const offside = text.match(/^Offside,\s*([^.]+)\.\s*(.+?)\s+is caught offside/i);
  if (offside) return `${stamp}${zhPlayer(offside[2])}（${teamZh(match, offside[1])}）越位。`;

  const sub = text.match(/^Substitution,\s*([^.]+)\.\s*(.+?)\s+replaces\s+(.+?)\.?$/i);
  if (sub) return `${stamp}${sideTag(match, sub[1])}换人：${zhPlayer(sub[2])}换下${zhPlayer(sub[3])}。`;

  const yellow = text.match(/^(.+?)\s*\(([^)]+)\)\s*is shown the yellow card/i);
  if (yellow) return `${stamp}${zhPlayer(yellow[1])}（${teamZh(match, yellow[2])}）被出示黄牌。`;

  const red = text.match(/^(.+?)\s*\(([^)]+)\)\s*(?:is shown the red card|is sent off)/i);
  if (red) return `${stamp}${zhPlayer(red[1])}（${teamZh(match, red[2])}）被出示红牌。`;

  const goal = text.match(/^Goal!\s*(.+?)\s+(\d+)\s*,\s*(.+?)\s+(\d+)\.\s*(.+?)\s*\(([^)]+)\)\s*(.*)$/i);
  if (goal) {
    const assist = text.match(/Assisted by\s+(.+?)(?=\s+(?:following|with|after)\b|[.,]|$)/i);
    const penalty = /penalty/i.test(goal[7] || text);
    const own = /own goal/i.test(text);
    const kind = own ? "打进乌龙" : penalty ? "点球破门" : "破门得分";
    const assistText = assist ? `，助攻 ${zhPlayer(assist[1])}` : "";
    return `${stamp}进球！${teamZh(match, goal[1])} ${goal[2]}-${goal[4]} ${teamZh(match, goal[3])}。${zhPlayer(goal[5])}（${teamZh(match, goal[6])}）${kind}${assistText}。`;
  }

  const penaltyConceded = text.match(/^Penalty conceded by\s+(.+?)\s*\(([^)]+)\)/i);
  if (penaltyConceded) return `${stamp}${zhPlayer(penaltyConceded[1])}（${teamZh(match, penaltyConceded[2])}）在禁区内犯规，判罚点球。`;

  const penaltyWon = text.match(/^Penalty\s+([^.]+)\.\s*(.+?)\s+draws a foul/i);
  if (penaltyWon) return `${stamp}${sideTag(match, penaltyWon[1])}获得点球，${zhPlayer(penaltyWon[2])}在禁区内被侵犯。`;

  const handball = text.match(/^Handball by\s+(.+?)\s*\(([^)]+)\)/i);
  if (handball) return `${stamp}${zhPlayer(handball[1])}（${teamZh(match, handball[2])}）手球。`;

  const added = text.match(/Fourth official has announced\s+(\d+)\s+minutes? of added time/i);
  if (added) return `${stamp}第四官员示意补时 ${added[1]} 分钟。`;

  if (/delay over/i.test(text)) return `${stamp}比赛延误结束，双方继续比赛。`;
  const injury = text.match(/Delay in match because of an injury\s+(.+?)\s*\(([^)]+)\)/i);
  if (injury) return `${stamp}${zhPlayer(injury[1])}（${teamZh(match, injury[2])}）受伤，比赛暂时中断。`;
  const delay = text.match(/Delay in match\s*\(([^)]+)\)/i);
  if (delay) return `${stamp}${sideTag(match, delay[1])}一方比赛出现延误。`;

  const named = text.replace(/([A-ZÀ-ÿ][A-Za-zÀ-ÿ'’.\-]+(?:\s+[A-ZÀ-ÿ][A-Za-zÀ-ÿ'’.\-]+){0,3})\s*\(([^)]+)\)/g, (_, player, team) => `${zhPlayer(player)}（${teamZh(match, team)}）`);
  return `${stamp}${named}`;
}

function eventsFromSummary(summary: Json, match: Match): MatchEvent[] {
  const out: MatchEvent[] = [];
  const header = asRecord(summary.header);
  const comp = asRecord(asArray(header.competitions)[0]);
  const competitors = asArray(comp.competitors).map(asRecord);
  const homeEspn = str(asRecord((competitors.find((row) => str(row.homeAway) === "home") || competitors[0])?.team).id);
  for (const raw of asArray(summary.keyEvents)) {
    const item = asRecord(raw);
    const type = asRecord(item.type);
    const typeText = str(type.type || type.text).toLowerCase();
    let kind: MatchEvent["type"] = "other";
    if (item.scoringPlay || typeText.includes("goal") || typeText.includes("penalty")) {
      kind = typeText.includes("own") ? "own-goal" : typeText.includes("penalty") ? "penalty" : "goal";
    } else if (typeText.includes("yellow")) kind = "yellow";
    else if (typeText.includes("red")) kind = "red";
    else if (typeText.includes("substitution")) kind = "sub";
    else continue;
    const athletes = asArray(item.athletesInvolved)
      .map((row) => str(asRecord(row).displayName || asRecord(asRecord(row).athlete).displayName))
      .filter(Boolean);
    const espnTeam = str(asRecord(item.team).id);
    const teamId = espnTeam && espnTeam === homeEspn ? match.home.id : match.away.id;
    const minuteRaw = str(asRecord(item.clock).displayValue).replace(/'/g, "");
    const minute = minuteRaw ? `${minuteRaw.replace(/\+$/, "")}'`.replace("+'", "+") : "";
    const event: MatchEvent = {
      minute: minute.replace("''", "'"),
      type: kind,
      teamId,
      player: athletes[0] || "",
      unnamed: athletes[0] ? undefined : true,
      text: kind === "goal" ? "进球" : kind === "penalty" ? "点球" : kind === "own-goal" ? "乌龙" : kind === "yellow" ? "黄牌" : kind === "red" ? "红牌" : "换人",
      scoring: kind === "goal" || kind === "penalty" || kind === "own-goal",
    };
    if (kind === "sub") {
      const text = str(item.text);
      const parsed = text.match(/Substitution,\s*[^.]+\.\s*(.+?)\s+replaces\s+(.+?)\.?$/i);
      event.playerOn = parsed?.[1] || athletes[0] || "";
      event.playerOff = parsed?.[2] || athletes[1] || "";
      event.player = event.playerOn;
      if (event.player) event.unnamed = undefined;
    } else if (event.scoring && athletes[1]) {
      event.assist = athletes[1];
    } else {
      const assist = str(item.text).match(/Assisted by\s+(.+?)(?=\s+(?:following|with|after)\b|[.,]|$)/i);
      if (event.scoring && assist) event.assist = assist[1].trim();
    }
    out.push(event);
  }
  return out;
}

function photosFromSummary(summary: Json): Record<string, string> {
  const photos: Record<string, string> = {};
  for (const raw of asArray(summary.rosters)) {
    for (const playerRaw of asArray(asRecord(raw).roster)) {
      const athlete = asRecord(asRecord(playerRaw).athlete);
      const href = str(asRecord(athlete.headshot).href);
      const name = str(athlete.displayName || athlete.shortName);
      if (name && /^https:\/\//.test(href)) photos[norm(name)] = href;
    }
  }
  return photos;
}

export async function loadEspnMatchExtras(match: Match): Promise<EspnMatchExtras | null> {
  if (match.sport && match.sport !== "football") return null;
  const cacheKey = `espn:extras:${match.id}:${match.state}`;
  const cached = cacheGet<EspnMatchExtras>(cacheKey);
  if (cached) return cached;
  const eventId = /^\d{5,12}$/.test(match.id) ? match.id : await findEspnEventId(match);
  if (!eventId) return null;
  const summary = await fetchJson(`${ESPN}/all/summary?event=${eventId}`);
  if (!summary) return null;
  const commentary = asArray(summary.commentary)
    .map((row) => localizeEspnCommentary(str(asRecord(row).text), match))
    .filter(Boolean);
  const extras: EspnMatchExtras = {
    eventId,
    commentary,
    events: eventsFromSummary(summary, match),
    photos: photosFromSummary(summary),
    market: parseEspnMarket(firstEspnOdds(summary.odds) ? summary.odds : summary.pickcenter),
  };
  cacheSet(cacheKey, extras, match.state === "in" ? 4_000 : 60_000);
  return extras;
}

export function photoForName(photos: Record<string, string>, name: string): string {
  const key = norm(name);
  if (photos[key]) return photos[key];
  const hit = Object.entries(photos).find(([other]) => namesClose(other, name));
  return hit?.[1] || "";
}
