import { mkdirSync, readFileSync, writeFile, writeFileSync } from "node:fs";
import { betsBudgetAllows, betsCoolingDown, fetchBetsApi } from "./bets-client";
import { cacheGet, cacheGetStale, cacheSet } from "./cache";
import { canonicalLeagueLabel, championsLeagueZh } from "./league-labels";
import { colorForLeague, shortLeagueTag } from "./leagues";
import { leagueNameZh } from "./livescore";
import { teamNameZh } from "./teams-zh";
import { countryFromCode, localizeTeamName, shortenLeagueZh } from "./zh-names";
import { formatSingaporeDate, formatSingaporeTime, inFootballMatchday, scopeFootballDateList, shiftSingaporeDate, singaporeDateOf } from "./time";
import { betsDisplayClock, pickElapsedMinute, settleFootballClock } from "./football-clock";
import { closeZombieMatch, sanitizeHalfScore } from "./live-guard";
import { retainTrustedLive } from "./live-progress";
import { aliasTeamKey, aliasTeamsMatch, mappedAliasKey } from "./fixture-alias";
import { clubSuffixAlign, fixtureIsWomen, fixtureSidesMatch, gendersAgree, isWomenLabel, kickoffWithinMinutes as kickoffWithinHalfHour, matchGenderLabels, normalizeTeamName, reserveMarksAgree, sideNamesMatch, squadMarksAgree, teamNamesMatch, teamTokens } from "./fixture-match";
import { blankFuturePrematch, futurePrematch, holdPrematureLive, restoreFutureKickoff } from "./live-guard";
import { mergeMatchEvents, reconcileEventSides } from "./finish";
import type { LineupPlayer, Match, MatchDetail, MatchEvent, MatchState, MatchStats } from "./types";

type Json = Record<string, unknown>;

const INPLAY_TTL_MS = 4_500;
const DAY_TTL_MS = 4 * 60_000;
const ENDED_TTL_MS = 3 * 60_000;
const EN_NAME_TTL_MS = 30 * 60_000;
const DETAIL_LIVE_TTL_MS = 45_000;
const DETAIL_PRE_TTL_MS = 5 * 60_000;

const scheduledKickoffs = new Map<string, number>();
const SCHEDULED_KICKOFF_DISK = "/tmp/k3-football-scheduled-kickoff.json";
let scheduledKickoffsLoaded = false;

/** Published 18:30 BRT kickoff. The feed later replaced `time` with the delayed actual start 21:50:54Z. */
const PUBLISHED_SCHEDULED_KICKOFF: Record<string, string> = {
  "13669236": "2026-12-30T21:30:00.000Z",
};

function hydrateScheduledKickoffs(): void {
  if (scheduledKickoffsLoaded) return;
  scheduledKickoffsLoaded = true;
  try {
    const rows = JSON.parse(readFileSync(SCHEDULED_KICKOFF_DISK, "utf8")) as Array<[string, number]>;
    for (const [eventId, kickoffMs] of rows) {
      if (eventId && Number.isFinite(kickoffMs) && kickoffMs > 0 && !scheduledKickoffs.has(eventId)) scheduledKickoffs.set(eventId, kickoffMs);
    }
  } catch {
    /* first run has no scheduled-kickoff snapshot */
  }
}

function persistScheduledKickoffs(): void {
  try {
    mkdirSync("/tmp", { recursive: true });
    writeFileSync(SCHEDULED_KICKOFF_DISK, JSON.stringify([...scheduledKickoffs.entries()]));
  } catch {
    /* disk snapshot is best-effort */
  }
}

function scheduledKickoffMs(eventId: string, feedMs: number, timeStatus: string): number {
  hydrateScheduledKickoffs();
  if (!feedMs) return 0;
  const seconds = Math.floor(feedMs / 1000) % 60;
  const published = Date.parse(PUBLISHED_SCHEDULED_KICKOFF[eventId] || "");
  const saved = scheduledKickoffs.get(eventId);
  const prematch = timeStatus === "0" || feedMs > Date.now();
  if (prematch && seconds === 0) {
    if (saved !== feedMs) {
      scheduledKickoffs.set(eventId, feedMs);
      persistScheduledKickoffs();
    }
    return feedMs;
  }
  if (saved && (seconds !== 0 || Math.abs(feedMs - saved) >= 60_000)) return saved;
  if (Number.isFinite(published) && (seconds !== 0 || Math.abs(feedMs - published) >= 60_000)) return published;
  return feedMs;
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

function pair(value: unknown): [number | null, number | null] {
  const list = asArray(value);
  return [num(list[0]), num(list[1])];
}

async function fetchBets(path: string, token: string, chinese = false, date = ""): Promise<Json> {
  return fetchBetsApi(path, token, chinese, date);
}

function explicitStopText(status: string): string {
  if (status === "4") return "延期";
  if (status === "5") return "取消";
  if (status === "8") return "中止";
  return "";
}

function betsState(status: string, hasScore = false, hasTimer = false, kickoffMs = 0): MatchState {
  if (status === "0") return "pre";
  if (status === "1" || status === "7") return "in";
  if (status === "2") return hasScore || hasTimer ? "in" : "other";
  if (status === "3") return "post";
  if (explicitStopText(status)) return "other";
  if (kickoffMs && kickoffMs > Date.now()) return "pre";
  if (status === "9" && kickoffMs && kickoffMs > Date.now() - 30 * 60_000) return "pre";
  return "other";
}

function listedInplay(status: string): boolean {
  return status === "1" || status === "2" || status === "7";
}

function scorePair(raw: string): [number | null, number | null] {
  const parts = raw.split("-").map((part) => num(part.trim()));
  return [parts[0] ?? null, parts[1] ?? null];
}

function minuteOf(row: Json, state: MatchState): { minute: string; statusText: string; clockSeconds: number | null; timerRunning: boolean; period: number; clockSyncedAt: number | null } {
  if (state === "pre") return { minute: "", statusText: "未开", clockSeconds: null, timerRunning: false, period: 0, clockSyncedAt: null };
  if (state === "post") return { minute: "", statusText: "完场", clockSeconds: null, timerRunning: false, period: 0, clockSyncedAt: null };
  if (state !== "in") return { minute: "待定", statusText: "待定", clockSeconds: null, timerRunning: false, period: 0, clockSyncedAt: null };
  const clock = betsDisplayClock(asRecord(row.timer));
  return { ...clock, clockSyncedAt: Date.now() };
}

function shotSide(onTarget: number | null, offTarget: number | null): number | null {
  if (onTarget == null && offTarget == null) return null;
  if (onTarget != null && offTarget != null) return onTarget + offTarget;
  if (onTarget != null) return onTarget;
  return offTarget;
}

function shotTotals(stats: Json): [number | null, number | null] {
  const onTarget = pair(stats.on_target || stats.shots_on_target);
  const offTarget = pair(stats.off_target || stats.shots_off_target);
  const shots: [number | null, number | null] = [shotSide(onTarget[0], offTarget[0]), shotSide(onTarget[1], offTarget[1])];
  if (shots[0] != null && onTarget[0] != null && shots[0] < onTarget[0]) shots[0] = onTarget[0];
  if (shots[1] != null && onTarget[1] != null && shots[1] < onTarget[1]) shots[1] = onTarget[1];
  return shots;
}

function statsOf(row: Json): MatchStats | null {
  const stats = asRecord(row.stats);
  if (!Object.keys(stats).length) return null;
  const corners = pair(stats.corners);
  // BetsAPI 的 shots 经常其实是射偏；总射门按射正 + 射偏计，两项都缺时保持空值。
  const shots = shotTotals(stats);
  const onTarget = pair(stats.on_target || stats.shots_on_target);
  const fouls = pair(stats.fouls);
  const possession = pair(stats.possession_rt || stats.possession);
  if ([...corners, ...shots, ...onTarget, ...fouls, ...possession].every((value) => value == null)) return null;
  return {
    possession,
    shots,
    shotsOnTarget: onTarget,
    corners,
    fouls,
  };
}

function isVirtualFootball(name: string): boolean {
  return /esoccer|e-soccer|e soccer|e-football|efootball|virtual|volta|cyber|simulated|gt leagues|h2h gg|ebattle|8 mins|10 mins|12 mins|6 mins|电子足球|电竞足球/i.test(name);
}

export function mapBetsFootball(row: Json): Match | null {
  const id = str(row.id);
  const home = asRecord(row.home);
  const away = asRecord(row.away);
  const league = asRecord(row.league);
  const leagueName = str(league.name) || "Football";
  if (!id || !str(home.name) || !str(away.name) || isVirtualFootball(`${leagueName} ${str(league.zh_name)}`)) return null;
  const timer = asRecord(row.timer);
  const parsedScore = scorePair(str(row.ss));
  const hasScore = parsedScore[0] != null && parsedScore[1] != null;
  const feedKickoffMs = (num(row.time) || 0) * 1000;
  const timeStatus = str(row.time_status);
  const kickoffMs = scheduledKickoffMs(id, feedKickoffMs, timeStatus);
  const kickoff = kickoffMs ? new Date(kickoffMs).toISOString() : "";
  const stopText = explicitStopText(timeStatus);
  let state = betsState(timeStatus, hasScore, num(timer.tm) != null, kickoffMs);
  if (!stopText && state === "other" && kickoffMs && kickoffMs > Date.now()) state = "pre";
  if (state === "in" && timeStatus === "2" && num(timer.tm) == null && kickoffMs && Date.now() - kickoffMs > 210 * 60_000) {
    state = hasScore ? "post" : "other";
  }
  if (state === "in" && kickoffMs && Date.now() < kickoffMs - 60_000 && !((parsedScore[0] ?? 0) + (parsedScore[1] ?? 0) > 0)) {
    state = "pre";
  }
  const futurePre = state === "pre" && kickoffMs > Date.now();
  const [homeScore, awayScore] = futurePre ? [null, null] : state === "in" && !hasScore ? [0, 0] : parsedScore;
  const scores = asRecord(row.scores);
  const half = asRecord(scores["1"]);
  const stats = statsOf(row);
  const yellow = pair(asRecord(row.stats).yellowcards);
  const red = pair(asRecord(row.stats).redcards);
  const corners = stats?.corners ?? [null, null];
  const translated = str(league.id) === "1950" ? "卢旺达超" : footballLeagueZh(leagueName, str(league.zh_name), str(league.cc));
  const tagged = shortLeagueTag(translated, `${leagueName} cc:${str(league.cc)}`);
  const leagueNameZh = /[\u4e00-\u9fff]/.test(tagged) && tagged !== "联赛" ? tagged : translated;
  const clock = stopText
    ? { minute: "", statusText: stopText, clockSeconds: null, timerRunning: false, period: 0, clockSyncedAt: null }
    : minuteOf(row, state);
  const halftime = clock.minute === "HT" || clock.statusText === "中场" || clock.statusText === "HT";
  const rawHtHome = num(half.home) ?? (state === "in" && halftime ? homeScore : null);
  const rawHtAway = num(half.away) ?? (state === "in" && halftime ? awayScore : null);
  const halfOk = !((rawHtHome != null && homeScore != null && rawHtHome > homeScore) || (rawHtAway != null && awayScore != null && rawHtAway > awayScore));
  const htHome = futurePre ? null : halfOk ? rawHtHome : null;
  const htAway = futurePre ? null : halfOk ? rawHtAway : null;
  const image = (team: Json) => {
    const imageId = str(team.image_id).trim();
    return imageId && !/^(null|undefined|none|0)$/i.test(imageId) ? `https://assets.b365api.com/images/team/m/${imageId}.png` : "";
  };
  const mapped: Match = {
    id: `bf-${id}`,
    sport: "football",
    leagueId: str(league.id) || leagueName,
    leagueSlug: str(league.id) || leagueName,
    leagueName,
    leagueNameZh: /[\u4e00-\u9fff]/.test(leagueNameZh) ? leagueNameZh : translated,
    leagueColor: colorForLeague(str(league.id) || leagueName),
    kickoff,
    kickoffTime: kickoff ? formatSingaporeTime(kickoff) : "--:--",
    singaporeDate: kickoff ? singaporeDateOf(kickoff) : "",
    state,
    statusText: clock.statusText,
    minute: clock.minute,
    clockSeconds: clock.clockSeconds,
    clockSyncedAt: clock.clockSyncedAt,
    timerRunning: clock.timerRunning,
    period: clock.period || (state === "in" ? 1 : 0),
    home: {
      id: str(home.id),
      name: str(home.name),
      nameZh: localizeTeamName(str(home.name), str(home.zh_name)) || teamNameZh(str(home.name)),
      shortName: str(home.name),
      abbr: str(home.name).slice(0, 3),
      logo: image(home),
      score: homeScore,
      corners: corners[0],
      yellow: yellow[0] ?? 0,
      red: red[0] ?? 0,
    },
    away: {
      id: str(away.id),
      name: str(away.name),
      nameZh: localizeTeamName(str(away.name), str(away.zh_name)) || teamNameZh(str(away.name)),
      shortName: str(away.name),
      abbr: str(away.name).slice(0, 3),
      logo: image(away),
      score: awayScore,
      corners: corners[1],
      yellow: yellow[1] ?? 0,
      red: red[1] ?? 0,
    },
    htHome,
    htAway,
    penaltyHome: num(asRecord(scores.pen || scores.penalty || scores.pso).home),
    penaltyAway: num(asRecord(scores.pen || scores.penalty || scores.pso).away),
    venue: "",
    events: futurePre ? [] : asArray(row.events).length ? eventsFromView(row, str(home.id), str(away.id), [str(home.name), str(home.zh_name)], [str(away.name), str(away.zh_name)]) : [],
    stats,
    corners: corners[0] != null && corners[1] != null ? { home: corners[0], away: corners[1] } : null,
    yellowCards: { home: yellow[0] ?? 0, away: yellow[1] ?? 0 },
    redCards: { home: red[0] ?? 0, away: red[1] ?? 0 },
    referenceLine: null,
    betsEventId: id,
    hasLiveOdds: Boolean(str(row.bet365_id) || row.odds),
  };
  return blankFuturePrematch(closeZombieMatch(sanitizeHalfScore(mapped)));
}

const COUNTRY_BITS: Array<[RegExp, string]> = [
  [/india|印度/i, "印度"],
  [/thailand|泰国/i, "泰"],
  [/turkey|türkiye|turkiye|土耳其/i, "土"],
  [/vietnam|越南/i, "越"],
  [/azerbaijan|阿塞拜疆/i, "阿塞"],
  [/algeria|阿尔及利亚/i, "阿尔及"],
  [/egypt|埃及/i, "埃及"],
  [/italy|意大利/i, "意"],
  [/japan|日本/i, "日"],
  [/korea|韩国/i, "韩"],
  [/china|中国/i, "中"],
  [/england|英格兰/i, "英"],
  [/spain|西班牙/i, "西"],
  [/germany|德国/i, "德"],
  [/france|法国/i, "法"],
  [/portugal|葡萄牙/i, "葡"],
  [/brazil|巴西/i, "巴"],
  [/argentina|阿根廷/i, "阿"],
  [/indonesia|印尼|印度尼西亚/i, "印尼"],
  [/malaysia|马来/i, "马来"],
  [/iran|伊朗/i, "伊朗"],
  [/zambia|赞比亚/i, "赞"],
  [/greece|希腊/i, "希"],
  [/hong kong|香港/i, "港"],
  [/cambodia|柬埔寨/i, "柬"],
  [/ethiopia|埃塞/i, "埃塞"],
  [/iraq|伊拉克/i, "伊拉克"],
  [/cameroon|喀麦隆/i, "喀麦隆"],
  [/nigeria|尼日利亚/i, "尼日"],
  [/burkina|布基纳/i, "布基纳"],
  [/gambia|冈比亚/i, "冈比亚"],
  [/myanmar|缅甸/i, "缅"],
  [/lebanon|黎巴嫩/i, "黎"],
  [/albania|阿尔巴尼亚/i, "阿尔巴"],
  [/malawi|马拉维/i, "马拉维"],
  [/liberia|利比里亚/i, "利比"],
  [/rwanda|卢旺达/i, "卢旺达"],
  [/angola|安哥拉/i, "安哥拉"],
  [/jordan|约旦/i, "约旦"],
  [/morocco|摩洛哥/i, "摩洛哥"],
  [/oman|阿曼/i, "阿曼"],
  [/libya|利比亚/i, "利比亚"],
  [/albania|阿尔巴尼亚/i, "阿尔巴"],
  [/tunisia|突尼斯/i, "突尼"],
  [/israel|以色列/i, "以色列"],
  [/senegal|塞内加尔/i, "塞内"],
  [/mauritania|毛里塔尼亚/i, "毛里塔"],
  [/syria|叙利亚/i, "叙"],
  [/northern ireland|北爱尔兰/i, "北爱"],
  [/costa rica|哥斯达黎加/i, "哥斯"],
];

function canonicalFootballLeague(leagueName: string, cc = ""): string {
  const name = leagueName.trim();
  const wales = cc === "wa" || cc === "wal" || /wales|威尔士/i.test(name);
  if (wales && /premier league/i.test(name)) return "威超";
  if (wales && /championship/i.test(name)) {
    if (/north/i.test(name)) return "威冠北";
    if (/south/i.test(name)) return "威冠南";
    return "威冠";
  }
  if (/rwanda/i.test(name) && /national league/i.test(name)) return "卢旺达超";
  if ((cc === "rw" || cc === "rwa") && /national league/i.test(name)) return "卢旺达超";
  if (/national league north/i.test(name)) return "英议北";
  if (/national league south/i.test(name)) return "英议南";
  if (/national league/i.test(name) && !/north|south/i.test(name) && (cc === "en" || cc === "eng" || /^england\b/i.test(name) || /英格兰/.test(name))) return "英议联";
  if (/southern league|southern premier/i.test(name)) return "英南超";
  if (/senior shield/i.test(name)) return "港银牌";
  if (/mulan/i.test(name)) return "木兰女联";
  if (/u-?19/i.test(name) && /turk/i.test(`${name} ${cc}`)) return "土U19";
  if (/v-?league\s*2/i.test(name)) return "越南甲";
  if (/v-?league/i.test(name)) return "越南超";
  if (/northern premier/i.test(name)) return "英北超";
  if (/isthmian/i.test(name)) return "英依联";
  const england = !wales && (cc === "en" || /^england\b/i.test(name));
  if (england && /premier league/i.test(name) && !/northern premier|southern premier/i.test(name)) return "英超";
  if (england && /championship/i.test(name)) return "英冠";
  if (england && /league one|league 1/i.test(name)) return "英甲";
  if (england && /league two|league 2/i.test(name)) return "英乙";
  if ((cc === "be" || /belgium|belgian/i.test(name)) && /pro league/i.test(name)) return "比甲";
  if ((cc === "sco" || /scotland|scottish/i.test(name)) && /premiership/i.test(name)) return "苏超";
  if ((cc === "au" || /australia|a-league/i.test(name)) && /a-league men|a league men/i.test(name)) return "澳超";
  if ((cc === "it" || /italy|italian/i.test(name)) && /serie b/i.test(name)) return "意乙";
  if ((cc === "pt" || /portugal/i.test(name)) && /liga portugal(?!\s*2)/i.test(name)) return "葡超";
  if ((cc === "pt" || /portugal|葡萄牙/i.test(name)) && /liga portugal\s*2|segunda/i.test(name)) return "葡甲";
  if ((cc === "ma" || /morocco/i.test(name)) && /botola pro/i.test(name)) return "摩洛哥超";
  return "";
}

export function betsLeagueZh(leagueName: string, chinese = "", cc = ""): string {
  const label = footballLeagueZh(leagueName, chinese, cc).trim();
  if (/[\u4e00-\u9fff]/.test(label) && label !== "足球" && label !== "联赛") return label;
  if (/[\u4e00-\u9fff]/.test(chinese)) return chinese;
  return "近期赛事";
}

function footballLeagueZh(leagueName: string, chinese = "", cc = ""): string {
  const continental = championsLeagueZh(`${leagueName} ${chinese} ${cc}`);
  if (continental) return continental;
  const labeled = canonicalLeagueLabel(`${leagueName} ${chinese}`);
  if (labeled) return labeled;
  const canonical = canonicalFootballLeague(leagueName, cc);
  if (canonical) return canonical;
  const countryCode = countryFromCode(cc);
  const moroccoBlob = `${leagueName} ${chinese} ${countryCode}`;
  if (/morocco|摩洛哥|摩纳哥/i.test(moroccoBlob) && /gnf\s*2|botola 2|摩洛哥\s*2|摩纳哥\s*2/i.test(moroccoBlob)) return "摩洛哥甲";
  if (/morocco|摩洛哥/i.test(moroccoBlob) && /gnf\s*1|botola|摩洛哥\s*1/i.test(moroccoBlob)) return "摩洛哥超";
  if (/oman|阿曼/i.test(`${leagueName} ${chinese} ${countryCode}`) && /1st division|first division|阿曼\s*1/i.test(`${leagueName} ${chinese}`)) return "阿曼甲";
  if (/[\u4e00-\u9fff]/.test(chinese)) {
    const short = shortenLeagueZh(chinese);
    if (short && short !== "联") return short;
  }
  const tagged = shortLeagueTag(leagueName, `${leagueName} ${countryCode} cc:${cc}`);
  const youth = leagueName.match(/\bU-?(1[5-9]|2[0-3])\b/i);
  const women = /women|woman|ladies|female|feminine|femenil|女足|女子/i.test(leagueName);
  const academy = /academy|青训/i.test(leagueName);
  const country = COUNTRY_BITS.find(([pattern]) => pattern.test(leagueName))?.[1] || countryCode;
  if (tagged !== "联赛" && /[\u4e00-\u9fff]/.test(tagged) && !youth && !women && !academy) return tagged;
  const level = youth ? `U${youth[1]}` : women ? "女足" : academy ? "青训" : /super cup|supercoppa|超级杯/i.test(leagueName) ? "超级杯" : /championship/i.test(leagueName) ? "冠" : /league one|league 1|1st division|first division/i.test(leagueName) ? "甲" : /cup|杯/i.test(leagueName) ? "杯" : /second division|division 2|division two|league two|segunda|serie b/i.test(leagueName) ? "乙" : /premier|super league|pro league|primera|girabola/i.test(leagueName) ? "超" : /division 1|elite|eccellenza/i.test(leagueName) ? "联" : "联赛";
  const head = country || (tagged !== "联赛" && /[\u4e00-\u9fff]/.test(tagged) ? tagged : "");
  if (!head) {
    const base = leagueNameZh("", leagueName, "football");
    return base && base !== "足球" ? base : leagueName;
  }
  if (head.includes(level)) return clipLeagueLabel(head);
  const label = `${head}${youth && women ? "女" : ""}${level}`;
  if (/[\u4e00-\u9fff]/.test(label) && label !== "联赛") return clipLeagueLabel(label);
  const base = leagueNameZh("", leagueName, "football");
  return base && base !== "足球" ? base : leagueName;
}

const TEAM_ALIAS: Record<string, string> = {
  wac: "wydadcasablanca",
  waccasablanca: "wydadcasablanca",
  wydad: "wydadcasablanca",
  wydadac: "wydadcasablanca",
  wydadcasablanca: "wydadcasablanca",
  raja: "rajacasablanca",
  rajaca: "rajacasablanca",
  rajacasablanca: "rajacasablanca",
  elsekaelhadid: "elsekkaelhadid",
  elsekkaelhadid: "elsekkaelhadid",
  eldaklyeh: "eldakhleya",
  eldakhleya: "eldakhleya",
  proxysc: "proxy",
  elmansoura: "elmansura",
  elmansura: "elmansura",
  kacm: "kacmmarrakesh",
  kacmmarrakech: "kacmmarrakesh",
  kacmmarrakesh: "kacmmarrakesh",
  rsberkane: "rsberkane",
  rsbberkane: "rsberkane",
  berkane: "rsberkane",
  manutd: "manchesterunited",
  manchesterunited: "manchesterunited",
  nottmforest: "nottinghamforest",
  nottinghamforest: "nottinghamforest",
  husaagadir: "hassaniaagadir",
  hassaniaagadir: "hassaniaagadir",
  hassania: "hassaniaagadir",
  widadtemara: "widadtemara",
  wydadtemara: "widadtemara",
  bneireineh: "bneireineh",
  bneiraina: "bneireineh",
  ahinazareth: "ahinazareth",
  achinazareth: "ahinazareth",
  haraselhodood: "haraselhodood",
  haraselhedoud: "haraselhodood",
  eshamamsousse: "eshammamsousse",
  eshammamsousse: "eshammamsousse",
  kahrbaaalasmalia: "kahrabaismailia",
  kahrabaismailia: "kahrabaismailia",
  baladiyyatalmehalla: "baladiyetelmahallah",
  baladiyetelmahallah: "baladiyetelmahallah",
  maleyeitkafrelzayiat: "maleyatkafrelzayat",
  maleyatkafrelzayat: "maleyatkafrelzayat",
};

const NORM_TEAM_CACHE = new Map<string, string>();
const STRIPPED_NAME_CACHE = new Map<string, string>();
const STRIPPED_NORM_CACHE = new Map<string, string>();

function strippedTeamName(value: string): string {
  const cached = STRIPPED_NAME_CACHE.get(value);
  if (cached !== undefined) return cached;
  const stripped = value.replace(/\(w\)|\bwomen\b|\bwoman\b|\bladies\b|\bw\b|女足|女子/gi, " ").replace(/\bU-?(1[5-9]|2[0-3])\b/gi, " ");
  if (STRIPPED_NAME_CACHE.size > 20_000) STRIPPED_NAME_CACHE.clear();
  STRIPPED_NAME_CACHE.set(value, stripped);
  return stripped;
}

function strippedNormTeam(value: string): string {
  const cached = STRIPPED_NORM_CACHE.get(value);
  if (cached !== undefined) return cached;
  const normalized = normTeam(strippedTeamName(value));
  if (STRIPPED_NORM_CACHE.size > 20_000) STRIPPED_NORM_CACHE.clear();
  STRIPPED_NORM_CACHE.set(value, normalized);
  return normalized;
}

function normTeam(value: string): string {
  const cached = NORM_TEAM_CACHE.get(value);
  if (cached !== undefined) return cached;
  const normalized = normTeamUncached(value);
  if (NORM_TEAM_CACHE.size > 20_000) NORM_TEAM_CACHE.clear();
  NORM_TEAM_CACHE.set(value, normalized);
  return normalized;
}

function normTeamUncached(value: string): string {
  const raw = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(fc|cf|afc|sc|ac|as|us|sk|club|sport|sports|de|the|football|futebol|sad|clube)\b/g, " ")
    .replace(/(足球俱乐部)$/g, "")
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, "");
  if (raw === "avs" || raw === "avsfutebolsad") return "avs";
  return TEAM_ALIAS[raw] || raw;
}

const FOLDED_TOKEN_CACHE = new Map<string, string[]>();
const SQUAD_SIDE_CACHE = new Map<string, { women: boolean; youth: string }>();

function foldedLeftTokens(value: string): string[] {
  const cached = FOLDED_TOKEN_CACHE.get(value);
  if (cached) return cached;
  const tokens = foldedLeftTokensUncached(value);
  if (FOLDED_TOKEN_CACHE.size > 20_000) FOLDED_TOKEN_CACHE.clear();
  FOLDED_TOKEN_CACHE.set(value, tokens);
  return tokens;
}

function foldedLeftTokensUncached(value: string): string[] {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(fc|cf|afc|sc|ac|as|us|sk|club|sport|sports|de|the|football|futebol|sad|clube)\b/g, " ")
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((token) => token.length >= 3);
}

const FOLD_TEAM_CACHE = new Map<string, string>();

function foldTeam(value: string): string {
  const cached = FOLD_TEAM_CACHE.get(value);
  if (cached !== undefined) return cached;
  const folded = normTeam(value).replace(/^(maccabi|hapoel|ironi|ittihad|al|el)+/g, "");
  const key = TEAM_ALIAS[folded] || folded;
  if (FOLD_TEAM_CACHE.size > 20_000) FOLD_TEAM_CACHE.clear();
  FOLD_TEAM_CACHE.set(value, key);
  return key;
}

function editDistance(a: string, b: string, limit = Number.POSITIVE_INFINITY): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let diag = prev[0];
    prev[0] = i;
    let rowMin = prev[0];
    for (let j = 1; j <= b.length; j += 1) {
      const nextDiag = prev[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + cost);
      if (prev[j] < rowMin) rowMin = prev[j];
      diag = nextDiag;
    }
    if (rowMin > limit) return limit + 1;
  }
  return prev[b.length];
}

function squadSide(value: string): { women: boolean; youth: string } {
  const cached = SQUAD_SIDE_CACHE.get(value);
  if (cached) return cached;
  const side = squadSideUncached(value);
  if (SQUAD_SIDE_CACHE.size > 20_000) SQUAD_SIDE_CACHE.clear();
  SQUAD_SIDE_CACHE.set(value, side);
  return side;
}

function squadSideUncached(value: string): { women: boolean; youth: string } {
  const youth = value.match(/\bU-?(1[5-9]|2[0-3])\b/i);
  return {
    women: /\b(women|ladies|wfc|fem|feminino|femenino)\b|\(\s*w\s*\)|女足|女子/i.test(value),
    youth: youth ? youth[1] : "",
  };
}

const CLUB_KIND_CACHE = new Map<string, string>();
const CLUB_KIND_CONFLICT_CACHE = new Map<string, boolean>();

function clubKindOf(value: string): string {
  const cached = CLUB_KIND_CACHE.get(value);
  if (cached !== undefined) return cached;
  const tokens = value.toLowerCase().split(/[^a-z0-9\u4e00-\u9fff]+/).filter(Boolean);
  const kind = ["city", "fa", "united", "town"].filter((item) => tokens.includes(item)).sort().join(" ");
  if (CLUB_KIND_CACHE.size > 20_000) CLUB_KIND_CACHE.clear();
  CLUB_KIND_CACHE.set(value, kind);
  return kind;
}

function clubKindConflict(a: string, b: string): boolean {
  const cacheKey = `${a}\0${b}`;
  const cached = CLUB_KIND_CONFLICT_CACHE.get(cacheKey);
  if (cached !== undefined) return cached;
  const left = clubKindOf(a);
  const right = clubKindOf(b);
  const conflict = Boolean(left && right && left !== right);
  if (CLUB_KIND_CONFLICT_CACHE.size > 200_000) CLUB_KIND_CONFLICT_CACHE.clear();
  CLUB_KIND_CONFLICT_CACHE.set(cacheKey, conflict);
  return conflict;
}

const NAMES_CLOSE_CACHE = new Map<string, boolean>();
const NAMES_ALIGN_CACHE = new Map<string, boolean>();
const LEAGUE_KEY_CACHE = new Map<string, string>();

function cachedBool(cache: Map<string, boolean>, key: string, value: boolean): boolean {
  if (cache.size > 200_000) cache.clear();
  cache.set(key, value);
  return value;
}

function namesClose(a: string, b: string): boolean {
  const cacheKey = `${a}\0${b}`;
  const cached = NAMES_CLOSE_CACHE.get(cacheKey);
  if (cached !== undefined) return cached;
  return cachedBool(NAMES_CLOSE_CACHE, cacheKey, namesCloseUncached(a, b));
}

function namesCloseUncached(a: string, b: string): boolean {
  const squadA = squadSide(a);
  const squadB = squadSide(b);
  if (squadA.youth !== squadB.youth || squadA.women !== squadB.women) return false;
  if (!reserveMarksAgree(a, b)) return false;
  if (clubKindConflict(a, b)) return false;
  if (aliasTeamsMatch(a, b)) return true;
  if (!latinNamesUnrelated(a, b) && !mixedScriptNames(a, b)) {
    if (teamNamesMatch(a, b, true)) return true;
    if (clubSuffixAlign(a, b)) return true;
  }
  const left = strippedNormTeam(a);
  const right = strippedNormTeam(b);
  if (!left || !right || left.length < 2 || right.length < 2) return false;
  if (left === "女足" || right === "女足" || left === "足球女足" || right === "足球女足") return false;
  if (left === right) return true;
  if (/hassania|husa|哈[萨撒]尼亚/i.test(`${a} ${b}`) && /hassania|husa|哈[萨撒]尼亚/i.test(a) && /hassania|husa|哈[萨撒]尼亚/i.test(b)) return true;
  const zhLeft = teamNameZh(a);
  const zhRight = teamNameZh(b);
  if (zhLeft && zhRight && /[\u4e00-\u9fff]/.test(zhLeft) && /[\u4e00-\u9fff]/.test(zhRight) && zhLeft === zhRight) return true;
  const tokensLeft = foldedLeftTokens(a);
  const tokensRight = foldedLeftTokens(b);
  if (tokensLeft.length && tokensRight.length) {
    const shorter = tokensLeft.length <= tokensRight.length ? tokensLeft : tokensRight;
    const longer = tokensLeft.length <= tokensRight.length ? tokensRight : tokensLeft;
    const generic = new Set(["united", "city", "town", "athletic", "rangers", "sporting", "real", "union", "club"]);
    const distinctive = shorter.filter((token) => token.length >= 3 && !generic.has(token));
    if (distinctive.length && distinctive.every((token) => longer.some((item) => item === token || item.includes(token) || token.includes(item)))) {
      const leftover = longer.filter((token) => !shorter.includes(token) && !generic.has(token));
      if (!leftover.length) return true;
    }
  }
  const shorterName = left.length <= right.length ? left : right;
  const longerName = left.length <= right.length ? right : left;
  if (shorterName.length >= 3 && longerName.startsWith(shorterName) && /^(futebol|sad|clube|fc|sc|cf)*$/.test(longerName.slice(shorterName.length))) return true;
  const cjk = /[\u4e00-\u9fff]/.test(left) || /[\u4e00-\u9fff]/.test(right);
  const min = cjk ? 2 : 4;
  if (left.length >= min && right.length >= min && (left.includes(right) || right.includes(left))) {
    const shorter = left.length <= right.length ? left : right;
    const longer = left.length <= right.length ? right : left;
    const rest = longer.replace(shorter, "");
    if (!rest || /^(futebol|sad|clube|fc|sc|cf)+$/.test(rest)) return true;
  }
  const foldedLeft = foldTeam(strippedTeamName(a));
  const foldedRight = foldTeam(strippedTeamName(b));
  if (foldedLeft && foldedRight && foldedLeft === foldedRight) return true;
  if (foldedLeft.length >= 3 && foldedRight.length >= 3 && (foldedLeft.startsWith(foldedRight) || foldedRight.startsWith(foldedLeft))) {
    const shorter = foldedLeft.length <= foldedRight.length ? foldedLeft : foldedRight;
    const longer = foldedLeft.length <= foldedRight.length ? foldedRight : foldedLeft;
    const rest = longer.slice(shorter.length);
    if (!rest || /^(futebol|sad|clube|fc|sc|cf)+$/.test(rest)) return true;
  }
  const max = Math.max(foldedLeft.length, foldedRight.length);
  if (max < 6) return false;
  const limit = Math.max(1, Math.floor(max * 0.22));
  if (Math.abs(foldedLeft.length - foldedRight.length) > limit) return false;
  return editDistance(foldedLeft, foldedRight, limit) <= limit;
}

function sideClose(match: Match, home: string, away: string): boolean {
  const homeNames = [match.home.name, match.home.nameZh];
  const awayNames = [match.away.name, match.away.nameZh];
  return homeNames.some((name) => namesClose(name, home)) && awayNames.some((name) => namesClose(name, away));
}

function preferCrest(base: string, extra: string): string {
  return base || extra;
}

export function clipLeagueLabel(label: string): string {
  if (!/[\u4e00-\u9fff]/.test(label) || /[A-Za-z]{3,}/.test(label)) return label;
  const youth = label.match(/U\d{2}/);
  if (!youth || label.length <= 8) {
    if (youth && label.includes("杯") && !label.endsWith("杯") && label.length <= 8) {
      return `${label.replace(/U\d{2}/, "").replace(/杯/g, "")}${youth[0]}杯`;
    }
    if (label.length <= 8) return label;
    return /[\u4e00-\u9fff]/.test(label) && !/[A-Za-z]{3,}/.test(label) ? label.slice(0, 8) : label;
  }
  const cup = /杯/.test(label) ? "杯" : "";
  const head = label.replace(/U\d{2}/, "").replace(/杯/g, "").replace(/联赛|联/g, "");
  const clipped = `${head.slice(0, Math.max(2, 8 - youth[0].length - cup.length))}${youth[0]}${cup}`;
  return clipped;
}

function kickoffAgeMs(match: Match, now = Date.now()): number {
  const kick = Date.parse(match.kickoff || "");
  return Number.isFinite(kick) ? now - kick : 0;
}

function authoritativeLiveId(id: string | undefined): boolean {
  return Boolean(id && (id.startsWith("ls-") || /^\d{6,}$/.test(id)));
}

function liveStillTrusted(live: Match | undefined, kickoff: string, now = Date.now()): boolean {
  if (!live || live.state !== "in") return false;
  const kick = Date.parse(kickoff || live.kickoff || "");
  const age = Number.isFinite(kick) ? now - kick : 0;
  const extraLive = live.period >= 3 || /加时|点球/.test(`${live.statusText || ""} ${live.minute || ""}`);
  const limit = extraLive || authoritativeLiveId(live.id) ? 180 * 60_000 : 150 * 60_000;
  if (age > limit) return false;
  if (!authoritativeLiveId(live.id) && age > 115 * 60_000 && (live.clockSyncedAt == null || now - live.clockSyncedAt > 90_000)) return false;
  return true;
}

function pickActiveInplay(rows: Match[]): Match | undefined {
  const finished = rows.find((row) => row.state === "post");
  const live = rows.filter((row) => row.state === "in" && row.statusText !== "待定" && row.minute !== "待定");
  const betsLive = live.filter((row) => row.id.startsWith("bf-"));
  const pool = betsLive.length ? betsLive : live;
  const picked = pool.sort((a, b) => (b.clockSyncedAt || 0) - (a.clockSyncedAt || 0) || Number(b.home.score != null) - Number(a.home.score != null))[0];
  if (finished && !liveStillTrusted(picked, finished.kickoff || picked?.kickoff || "")) return undefined;
  if (picked && kickoffAgeMs(picked) < -20 * 60_000) return undefined;
  return picked;
}

function betsActivityRank(match: Match): number {
  if (match.state === "in") return 4;
  if (match.state === "post") return 3;
  if (match.state === "pre") return 2;
  return match.statusText === "待定" ? 0 : 1;
}

function sideAlias(match: Match, side: "home" | "away"): string {
  const team = match[side];
  return mappedAliasKey(team.nameZh) || mappedAliasKey(team.name) || aliasTeamKey(team.nameZh) || aliasTeamKey(team.name) || "";
}

function pairAlias(match: Match): string {
  const home = sideAlias(match, "home");
  const away = sideAlias(match, "away");
  if (!home || !away) return "";
  return [home, away].sort().join("|");
}

function fixtureKickoffAgrees(left: Match, right: Match): boolean {
  const kickA = Date.parse(left.kickoff);
  const kickB = Date.parse(right.kickoff);
  if (!Number.isFinite(kickA) || !Number.isFinite(kickB)) return false;
  return Math.abs(kickA - kickB) <= 30 * 60_000;
}

function squadMarksAgreeOnFixture(left: Match, right: Match, leftName: string, rightName: string): boolean {
  if (!reserveMarksAgree(leftName, rightName)) return false;
  const youth = (value: string) => (value.match(/\bU-?(1[5-9]|2[0-3])\b/i) || [])[1] || "";
  if (youth(leftName) !== youth(rightName)) return false;
  const bothWomen = fixtureIsWomen(matchGenderLabels(left)) && fixtureIsWomen(matchGenderLabels(right));
  // ESPN writes A-League Women clubs without "(W)"; BetsAPI and LiveScore append it. The league already marks both rows as women.
  if (bothWomen) return true;
  return isWomenLabel(leftName) === isWomenLabel(rightName);
}

function fixtureSquadAgrees(left: Match, right: Match): boolean {
  if (!genderCompatible(left, right)) return false;
  if (fixtureYouthKey(left) !== fixtureYouthKey(right)) return false;
  const straight = squadMarksAgreeOnFixture(left, right, left.home.name, right.home.name) && squadMarksAgreeOnFixture(left, right, left.away.name, right.away.name);
  const swapped = squadMarksAgreeOnFixture(left, right, left.home.name, right.away.name) && squadMarksAgreeOnFixture(left, right, left.away.name, right.home.name);
  return straight || swapped;
}

function fixtureNameLabels(match: Match, side: "home" | "away"): string[] {
  return [match[side].name, match[side].nameZh].filter(Boolean);
}

function bothTeamNamesMatch(left: Match, right: Match): boolean {
  if (!fixtureKickoffAgrees(left, right) || !fixtureSquadAgrees(left, right)) return false;
  return Boolean(fixtureSidesMatch(
    fixtureNameLabels(left, "home"),
    fixtureNameLabels(left, "away"),
    fixtureNameLabels(right, "home"),
    fixtureNameLabels(right, "away"),
    matchGenderLabels(left),
    matchGenderLabels(right),
  ));
}

const SIDE_TOKEN_DROP = new Set(["al", "el", "fc", "sc", "cf", "club", "the", "riyadh"]);
const SIDE_TOKENS_CACHE = new Map<string, string[]>();

function sideTokens(value: string): string[] {
  const cached = SIDE_TOKENS_CACHE.get(value);
  if (cached) return cached;
  const out = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((token) => token.length >= 4 && !SIDE_TOKEN_DROP.has(token));
  if (SIDE_TOKENS_CACHE.size > 16_000) SIDE_TOKENS_CACHE.clear();
  SIDE_TOKENS_CACHE.set(value, out);
  return out;
}

function tokenOverlap(left: string, right: string): boolean {
  const a = sideTokens(left);
  const b = sideTokens(right);
  if (!a.length || !b.length || a.length !== b.length) return false;
  return a.every((token) => b.includes(token)) && b.every((token) => a.includes(token));
}

function sideLooseMatch(left: Match, right: Match, leftSide: "home" | "away", rightSide: "home" | "away"): boolean {
  const a = fixtureNameLabels(left, leftSide);
  const b = fixtureNameLabels(right, rightSide);
  return a.some((name) => b.some((other) => (
    aliasTeamsMatch(name, other)
    || teamNamesMatch(name, other, true)
    || tokenOverlap(name, other)
    || name === other
  )));
}

function bothSidesLooseMatch(left: Match, right: Match): boolean {
  const direct = sideLooseMatch(left, right, "home", "home") && sideLooseMatch(left, right, "away", "away");
  const swapped = sideLooseMatch(left, right, "home", "away") && sideLooseMatch(left, right, "away", "home");
  return direct || swapped;
}

function oneSideLooseMatch(left: Match, right: Match): boolean {
  return sideLooseMatch(left, right, "home", "home")
    || sideLooseMatch(left, right, "away", "away")
    || sideLooseMatch(left, right, "home", "away")
    || sideLooseMatch(left, right, "away", "home");
}

function kickoffEqual(left: Match, right: Match): boolean {
  const kickA = Date.parse(left.kickoff);
  const kickB = Date.parse(right.kickoff);
  return Number.isFinite(kickA) && Number.isFinite(kickB) && kickA === kickB;
}

function scoreStateConsistent(left: Match, right: Match): boolean {
  const leftScored = left.home.score != null && left.away.score != null;
  const rightScored = right.home.score != null && right.away.score != null;
  if (leftScored && rightScored && (left.home.score !== right.home.score || left.away.score !== right.away.score)) return false;
  if (left.state === "post" && right.state === "pre") return false;
  if (right.state === "post" && left.state === "pre") return false;
  return true;
}

function sharedBetsEventId(left: Match, right: Match): string {
  const leftId = left.betsEventId || (left.id.startsWith("bf-") ? left.id.slice(3) : "");
  const rightId = right.betsEventId || (right.id.startsWith("bf-") ? right.id.slice(3) : "");
  return leftId && leftId === rightId ? leftId : "";
}

function kickoffWithinHours(left: Match, right: Match, hours: number): boolean {
  const kickA = Date.parse(left.kickoff);
  const kickB = Date.parse(right.kickoff);
  return Number.isFinite(kickA) && Number.isFinite(kickB) && Math.abs(kickA - kickB) <= hours * 60 * 60_000;
}

const betsBoardNames = new Map<string, { home: string; away: string; kickoff: string }>();

function rememberBetsBoardNames(rows: Match[]): void {
  for (const row of rows) {
    if (!row.id.startsWith("bf-") || !row.home.name || !row.away.name) continue;
    betsBoardNames.set(row.id.slice(3), { home: row.home.name, away: row.away.name, kickoff: row.kickoff });
  }
  if (betsBoardNames.size > 8_000) {
    const oldest = betsBoardNames.keys().next().value;
    if (oldest) betsBoardNames.delete(oldest);
  }
}

function betsReferenceNames(eventId: string, rows: Match[]): { home: string[]; away: string[]; kickoff: string } | null {
  const owned = rows.find((row) => row.id === `bf-${eventId}`);
  if (owned) return { home: fixtureNameLabels(owned, "home"), away: fixtureNameLabels(owned, "away"), kickoff: owned.kickoff };
  const boarded = betsBoardNames.get(eventId);
  if (boarded) return { home: [boarded.home], away: [boarded.away], kickoff: boarded.kickoff };
  const saved = englishNames.get(eventId);
  if (!saved) return null;
  return { home: [saved.home], away: [saved.away], kickoff: rows.find((row) => row.betsEventId === eventId)?.kickoff || "" };
}

function refSideMatch(names: string[], ref: string[]): boolean {
  return names.some((name) => ref.some((other) => aliasTeamsMatch(name, other) || teamNamesMatch(name, other, true) || tokenOverlap(name, other) || name === other));
}

function betsNameScore(match: Match, ref: { home: string[]; away: string[]; kickoff: string }): number {
  if (ref.kickoff && match.kickoff && !kickoffWithinHours(match, { kickoff: ref.kickoff } as Match, 3)) return 0;
  const home = fixtureNameLabels(match, "home");
  const away = fixtureNameLabels(match, "away");
  const direct = refSideMatch(home, ref.home) && refSideMatch(away, ref.away);
  const swapped = refSideMatch(home, ref.away) && refSideMatch(away, ref.home);
  if (direct || swapped) return 2;
  if (refSideMatch(home, ref.home) || refSideMatch(away, ref.away) || refSideMatch(home, ref.away) || refSideMatch(away, ref.home)) return 1;
  return 0;
}

function crossedBetsBinding(left: Match, right: Match): boolean {
  const eventId = sharedBetsEventId(left, right);
  if (!eventId) return false;
  const ref = betsReferenceNames(eventId, [left, right]);
  if (!ref || !ref.home.length || !ref.away.length) return false;
  const leftScore = left.id === `bf-${eventId}` ? 2 : betsNameScore(left, ref);
  const rightScore = right.id === `bf-${eventId}` ? 2 : betsNameScore(right, ref);
  return Math.max(leftScore, rightScore) >= 1 && Math.min(leftScore, rightScore) < Math.max(leftScore, rightScore);
}

function mergeBySharedNames(left: Match, right: Match): boolean {
  if (left.sport && right.sport && left.sport !== right.sport) return false;
  if (!kickoffWithinHours(left, right, 3) && !fixtureKickoffAgrees(left, right)) return false;
  if (!genderCompatible(left, right) || !fixtureSquadAgrees(left, right)) return false;
  if (crossedBetsBinding(left, right)) return false;
  const bothSides = bothSidesLooseMatch(left, right);
  // ESPN lists Al Nassr v Al Hilal at 16:30 UTC; BetsAPI lists 15:00 UTC. Both sides match, so the pair still joins inside 3 hours.
  if (bothSides && kickoffWithinHours(left, right, 3)) return true;
  if (!fixtureKickoffAgrees(left, right)) return false;
  if (bothSides) return true;
  const eventId = sharedBetsEventId(left, right);
  if (!eventId || !kickoffEqual(left, right) || !scoreStateConsistent(left, right) || !oneSideLooseMatch(left, right)) return false;
  const ref = betsReferenceNames(eventId, [left, right]);
  if (!ref || !ref.home.length || !ref.away.length) return false;
  return betsNameScore(left, ref) === 2 && betsNameScore(right, ref) === 2;
}

function unbindBetsEvent(match: Match): Match {
  return { ...match, betsEventId: undefined, market: null, referenceLine: null, hasLiveOdds: false };
}

function resolveBetsBindings(matches: Match[]): Match[] {
  rememberBetsBoardNames(matches);
  const groups = new Map<string, Match[]>();
  for (const match of matches) {
    const eventId = match.betsEventId || (match.id.startsWith("bf-") ? match.id.slice(3) : "");
    if (!eventId) continue;
    const list = groups.get(eventId) || [];
    list.push(match);
    groups.set(eventId, list);
  }
  const drop = new Set<string>();
  for (const [eventId, rows] of groups) {
    if (rows.length < 2) continue;
    const ref = betsReferenceNames(eventId, matches);
    if (!ref || !ref.home.length || !ref.away.length) {
      for (const row of rows) {
        if (row.id === `bf-${eventId}`) continue;
        if (rows.some((other) => other.id !== row.id && bothTeamNamesMatch(row, other))) continue;
        drop.add(row.id);
      }
      continue;
    }
    const scored = rows.map((row) => ({ row, score: row.id === `bf-${eventId}` ? 2 : betsNameScore(row, ref) }));
    const best = Math.max(...scored.map((item) => item.score));
    for (const item of scored) {
      if (item.row.id === `bf-${eventId}`) continue;
      if (item.score < 2 || item.score < best) drop.add(item.row.id);
    }
  }
  if (!drop.size) return matches;
  return matches.map((match) => (drop.has(match.id) ? unbindBetsEvent(match) : match));
}

function dropCrossedBindings(matches: Match[]): Match[] {
  return resolveBetsBindings(matches);
}

function maybeSameFixture(left: Match, right: Match): boolean {
  if (left.id === right.id) return true;
  if (mergeBySharedNames(left, right)) return true;
  if (!fixtureKickoffAgrees(left, right) || !fixtureSquadAgrees(left, right)) return false;
  const leftPair = pairAlias(left);
  const rightPair = pairAlias(right);
  if (leftPair && leftPair === rightPair && genderCompatible(left, right)) return true;
  // Compare full names only. Abbr values such as "Al " collapse to the same key and would merge unrelated fixtures.
  const labels = (match: Match, side: "home" | "away") => [match[side].name, match[side].nameZh].filter(Boolean);
  if (fixtureSidesMatch(labels(left, "home"), labels(left, "away"), labels(right, "home"), labels(right, "away"), matchGenderLabels(left), matchGenderLabels(right))) return true;
  return sameBetsFixture(left, right);
}

const COLLAPSE_STOP = new Set([
  "fc", "sc", "cf", "cd", "ac", "as", "cs", "fk", "sk", "nk", "bk", "ik", "if", "sv", "bv", "rc", "ud", "sd", "ca", "cp", "gd", "ad", "ec", "se", "us", "ss",
  "club", "deportivo", "sport", "sporting", "athletic", "atletico", "real", "united", "utd", "city", "town", "rovers", "wanderers", "county", "albion", "olympique",
  "women", "ladies", "feminino", "feminin", "femenino", "reserves", "reserve", "youth", "academy", "ii", "iii", "u19", "u20", "u21", "u23",
  "al", "el", "la", "le", "les", "los", "las", "de", "del", "da", "do", "di", "du", "des", "st", "saint", "san", "santa", "the", "of", "and",
]);

function collapseTokens(row: Match): string[] {
  const keys = new Set<string>();
  const rawNames = [row.home.name, row.home.nameZh, row.away.name, row.away.nameZh];
  for (const raw of rawNames) {
    if (!raw) continue;
    const ascii = raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    for (const tok of ascii.split(/[^a-z0-9]+/)) {
      if (tok.length < 3 || COLLAPSE_STOP.has(tok)) continue;
      keys.add(tok);
      if (tok.length >= 4) keys.add("p:" + tok.slice(0, 4));
    }
    const cjk = raw.replace(/[^\u4e00-\u9fff]+/g, "");
    if (cjk.length >= 2) {
      keys.add("z:" + cjk);
      keys.add("z2:" + cjk.slice(0, 2));
    }
  }
  return [...keys];
}

export function collapseBetsFixtures(matches: Match[]): Match[] {
  rememberBetsBoardNames(matches);
  const out: Match[] = [];
  const outKick: number[] = [];
  const indexById = new Map<string, number>();
  const indexByPair = new Map<string, number>();
  const indexBySide = new Map<string, number[]>();
  const indexByToken = new Map<string, number[]>();
  const remember = (row: Match, at: number) => {
    outKick[at] = Date.parse(row.kickoff || "");
    indexById.set(row.id, at);
    if (row.betsEventId) indexById.set(`bf-${row.betsEventId}`, at);
    const pair = pairAlias(row);
    const women = fixtureIsWomen(matchGenderLabels(row)) ? "w" : "m";
    if (pair) indexByPair.set(`${row.singaporeDate}|${women}|${pair}`, at);
    for (const side of [sideAlias(row, "home"), sideAlias(row, "away")]) {
      if (!side) continue;
      const key = `${row.singaporeDate}|${women}|${side}`;
      const list = indexBySide.get(key) || [];
      if (!list.includes(at)) list.push(at);
      indexBySide.set(key, list);
    }
    for (const tok of collapseTokens(row)) {
      const list = indexByToken.get(tok);
      if (!list) indexByToken.set(tok, [at]);
      else if (!list.includes(at)) list.push(at);
    }
  };
  for (const match of matches) {
    const pair = pairAlias(match);
    const women = fixtureIsWomen(matchGenderLabels(match)) ? "w" : "m";
    let index = indexById.get(match.id);
    // A shared betsEventId is stored under bf-<id>. That key is not the same fixture unless both team names match.
    if (index != null && out[index]?.id !== match.id && !maybeSameFixture(out[index], match)) index = undefined;
    if (index == null && match.betsEventId) {
      const found = indexById.get(`bf-${match.betsEventId}`);
      if (found != null && maybeSameFixture(out[found], match)) index = found;
    }
    if (index == null && pair) {
      const found = indexByPair.get(`${match.singaporeDate}|${women}|${pair}`);
      if (found != null && maybeSameFixture(out[found], match)) index = found;
    }
    if (index == null) {
      const candidates = new Set<number>();
      for (const side of [sideAlias(match, "home"), sideAlias(match, "away")]) {
        for (const at of indexBySide.get(`${match.singaporeDate}|${women}|${side}`) || []) candidates.add(at);
      }
      for (const at of candidates) {
        if (maybeSameFixture(out[at], match)) {
          index = at;
          break;
        }
      }
    }
    // Alias keys miss pairs such as C.S. Cartagines / Cartaginés and Deportivo Saprissa / Saprissa.
    // Check only candidate rows that share a normalized token/prefix/CJK name within the 3-hour kickoff window.
    if (index == null) {
      const matchKick = Date.parse(match.kickoff || "");
      const tokenCandidates = new Set<number>();
      for (const tok of collapseTokens(match)) {
        const list = indexByToken.get(tok);
        if (!list) continue;
        for (const at of list) tokenCandidates.add(at);
      }
      for (const at of tokenCandidates) {
        const rowKick = outKick[at];
        if (Number.isFinite(matchKick) && Number.isFinite(rowKick) && Math.abs(rowKick - matchKick) > 3 * 3_600_000) {
          continue;
        }
        if (maybeSameFixture(out[at], match)) {
          index = at;
          break;
        }
      }
    }
    if (index == null) {
      remember(match, out.length);
      out.push(match);
      continue;
    }
    const current = out[index];
    const inplay = pickActiveInplay([current, match]);
    const finished = [current, match].find((row) => row.state === "post");
    const preferred = betsActivityRank(match) > betsActivityRank(current) ? match : current;
    const other = preferred === match ? current : match;
    const rowHasOdds = (row: Match) => Boolean(row.market || row.referenceLine || row.hasLiveOdds);
    const oddsOnly = rowHasOdds(current) !== rowHasOdds(match) ? (rowHasOdds(current) ? current : match) : null;
    const keepLiveScore = preferred.id.startsWith("ls-") || current.id.startsWith("ls-") || match.id.startsWith("ls-");
    const liveScore = [preferred, current, match].find((row) => row.id.startsWith("ls-"));
    const primary = oddsOnly || (keepLiveScore && liveScore ? liveScore : (inplay && inplay.id.startsWith("bf-") ? inplay : (finished || preferred)));
    const settled = inplay ? inplay : (finished || primary);
    const statsFilled = (stats: Match["stats"] | undefined) => Boolean(stats && [stats.possession, stats.shots, stats.shotsOnTarget, stats.corners, stats.fouls].some((pair) => pair && (pair[0] != null || pair[1] != null)));
    const namedGoals = (row: Match) => (row.events || []).filter((event) => (event.scoring || event.type === "goal") && event.player && !event.unnamed && !/^(主队|客队|双方)进球$/.test(event.player)).length;
    const statsSource = statsFilled(primary.stats) ? primary : statsFilled(liveScore?.stats) ? liveScore : statsFilled(other.stats) ? other : primary;
    const eventSource = namedGoals(primary) >= namedGoals(other) ? primary : other;
    out[index] = {
      ...primary,
      id: liveScore?.id || primary.id,
      stats: statsSource?.stats ?? primary.stats,
      events: eventSource.events?.length ? eventSource.events : primary.events,
      betsEventId: inplay?.betsEventId || (inplay?.id.startsWith("bf-") ? inplay.id.replace(/^bf-/, "") : primary.betsEventId || other.betsEventId || finished?.betsEventId),
      ...(() => {
        const isHt = (row: Match | undefined) => Boolean(row && (row.minute === "HT" || row.minute === "中场" || row.statusText === "中场" || row.statusText === "HT"));
        const mNum = (row: Match | undefined) => {
          const m = (row?.minute || row?.statusText || "").match(/^(\d+)/);
          return m ? Number(m[1]) : 0;
        };
        const isAuth = (row: Match | undefined) => Boolean(row && (row.id.startsWith("ls-") || /^\d{6,}$/.test(row.id)));
        const authRow = [liveScore, current, match].find((row) => isAuth(row) && row?.home.score != null && row?.away.score != null);
        const bfHasEvidence = (row: Match | undefined) => Boolean(
          row && (
            ((row.home.score ?? 0) + (row.away.score ?? 0) > 0)
            || (row.events && row.events.length > 0)
            || statsFilled(row.stats)
            || ((row.corners?.home ?? 0) + (row.corners?.away ?? 0) > 0)
            || ((row.home.yellow || 0) + (row.away.yellow || 0) + (row.home.red || 0) + (row.away.red || 0) > 0)
          )
        );
        const authPreBlocksBf = Boolean(liveScore && liveScore.state === "pre" && inplay && !isAuth(inplay) && !bfHasEvidence(inplay));
        const activeInplay = authPreBlocksBf ? undefined : inplay;
        const mergedLive = Boolean(activeInplay || (settled.state === "in" && !authPreBlocksBf));
        const lsHt = Boolean(liveScore && liveScore.state === "in" && isHt(liveScore));
        const htWins = mergedLive && (lsHt || ((isHt(current) || isHt(match)) && Math.max(mNum(current), mNum(match)) < 46));
        const lsLiveMin = Boolean(!htWins && liveScore && liveScore.state === "in" && mNum(liveScore) > 0);
        const clockSrc = authPreBlocksBf ? liveScore! : lsLiveMin ? liveScore! : (activeInplay || settled);
        const pickSide = (side: "home" | "away") => {
          if (authRow) return authRow[side].score;
          const vals = [inplay?.[side].score, settled[side].score, primary[side].score, other[side].score].filter((v): v is number => v != null);
          return vals.length ? (mergedLive ? Math.max(...vals) : vals[0]) : null;
        };
        return {
          state: authPreBlocksBf ? "pre" : (activeInplay ? "in" : settled.state),
          minute: authPreBlocksBf ? "" : htWins ? "HT" : (clockSrc.minute || settled.minute),
          statusText: authPreBlocksBf ? (liveScore?.statusText || "未开") : htWins ? "中场" : (clockSrc.minute && /^\d/.test(clockSrc.minute) ? clockSrc.minute : (clockSrc.statusText || settled.statusText)),
          timerRunning: authPreBlocksBf || htWins ? false : (clockSrc.timerRunning ?? settled.timerRunning),
          clockSeconds: authPreBlocksBf || htWins ? null : (clockSrc.clockSeconds ?? settled.clockSeconds),
          period: authPreBlocksBf ? 0 : htWins ? 1 : (clockSrc.period || settled.period),
          htHome: settled.htHome ?? primary.htHome ?? other.htHome ?? inplay?.htHome ?? null,
          htAway: settled.htAway ?? primary.htAway ?? other.htAway ?? inplay?.htAway ?? null,
          home: {
            ...primary.home,
            logo: preferCrest(primary.home.logo, other.home.logo),
            nameZh: (oddsOnly ? oddsOnly.home.nameZh : primary.home.nameZh) || other.home.nameZh,
            score: pickSide("home"),
          },
          away: {
            ...primary.away,
            logo: preferCrest(primary.away.logo, other.away.logo),
            nameZh: (oddsOnly ? oddsOnly.away.nameZh : primary.away.nameZh) || other.away.nameZh,
            score: pickSide("away"),
          },
        };
      })(),
      leagueName: oddsOnly?.leagueName || primary.leagueName,
      leagueNameZh: [oddsOnly?.leagueNameZh, primary.leagueNameZh, other.leagueNameZh]
        .filter((label): label is string => Boolean(label && /[\u4e00-\u9fff]/.test(label)))
        .sort((left, right) => right.length - left.length)[0] || primary.leagueNameZh,
      market: preferMarket(primary.market, other.market),
      referenceLine: primary.referenceLine || other.referenceLine,
      hasLiveOdds: Boolean(primary.hasLiveOdds || other.hasLiveOdds || primary.market || other.market),
    };
    remember(out[index], index);
    remember(match, index);
  }
  return resolveBetsBindings(out);
}

export function settleLiveMatch(match: Match): Match {
  match = holdPrematureLive(match);
  match = settleFootballClock(match);
  if (match.state !== "in") return match;
  const halftime = match.minute === "HT" || match.minute === "中场" || match.statusText === "中场" || match.statusText === "HT";
  const clock = halftime
    ? { minute: "HT", statusText: "中场" }
    : match.minute && /^\d/.test(match.minute)
      ? { minute: match.minute, statusText: /加时|点球/.test(match.statusText || "") ? match.statusText : match.minute }
      : match.statusText && /^\d/.test(match.statusText)
        ? { minute: match.statusText, statusText: match.statusText }
        : { minute: match.minute, statusText: match.statusText };
  const htHome = match.htHome ?? (halftime ? match.home.score : null);
  const htAway = match.htAway ?? (halftime ? match.away.score : null);
  if (clock.minute === match.minute && clock.statusText === match.statusText && htHome === match.htHome && htAway === match.htAway) return match;
  return { ...match, ...clock, htHome, htAway };
}

export function ensureInplayMatches(board: Match[], inplay: Match[]): Match[] {
  const next = [...board];
  for (const live of inplay) {
    if (live.state !== "in") continue;
    const eventId = live.betsEventId || live.id.replace(/^bf-/, "");
    const index = next.findIndex((item) => item.id === live.id || ((item.betsEventId === eventId || maybeSameFixture(item, live)) && maybeSameFixture(item, live)));
    if (index < 0) {
      next.push(settleLiveMatch(live));
      continue;
    }
    const current = next[index];
    if (current.state === "post") continue;
    const heldLive = holdPrematureLive({ ...live, kickoff: live.kickoff || current.kickoff, events: live.events?.length ? live.events : current.events });
    if (heldLive.state !== "in") continue;
    const keepLiveScore = current.id.startsWith("ls-");
    const pickedMinute = current.state === "in"
      ? pickElapsedMinute(current.minute || current.statusText, live.minute || live.statusText, current.kickoff || live.kickoff, Math.max(current.period || 1, live.period || 1))
      : (live.minute || current.minute);
    const pickedFromBase = pickedMinute === (current.minute || current.statusText);
    next[index] = settleLiveMatch({
      ...current,
      id: keepLiveScore ? current.id : live.id,
      betsEventId: eventId,
      state: "in",
      minute: pickedMinute || live.minute || current.minute,
      statusText: pickedMinute && /^\d/.test(pickedMinute) ? pickedMinute : (live.statusText || current.statusText),
      clockSeconds: pickedFromBase ? current.clockSeconds ?? live.clockSeconds : live.clockSeconds ?? current.clockSeconds,
      clockSyncedAt: pickedFromBase ? current.clockSyncedAt ?? live.clockSyncedAt : live.clockSyncedAt ?? current.clockSyncedAt,
      timerRunning: pickedFromBase ? current.timerRunning ?? live.timerRunning : live.timerRunning ?? current.timerRunning,
      period: pickedFromBase ? current.period || live.period : live.period || current.period,
      htHome: current.htHome ?? live.htHome,
      htAway: current.htAway ?? live.htAway,
      home: {
        ...current.home,
        score: live.home.score ?? current.home.score,
        logo: preferCrest(current.home.logo, live.home.logo),
        nameZh: current.home.nameZh || live.home.nameZh,
      },
      away: {
        ...current.away,
        score: live.away.score ?? current.away.score,
        logo: preferCrest(current.away.logo, live.away.logo),
        nameZh: current.away.nameZh || live.away.nameZh,
      },
      leagueName: current.leagueName || live.leagueName,
      leagueNameZh: current.leagueNameZh || live.leagueNameZh,
      market: preferMarket(current.market, live.market),
      referenceLine: current.referenceLine || live.referenceLine,
      hasLiveOdds: Boolean(current.hasLiveOdds || live.hasLiveOdds || current.market || live.market),
    });
  }
  return next.map(settleLiveMatch);
}

function latinOnlyName(value: string): boolean {
  return /[A-Za-z]/.test(value) && !/[\u4e00-\u9fff]/.test(value);
}

function mixedScriptNames(a: string, b: string): boolean {
  const aHan = /[\u4e00-\u9fff]/.test(a);
  const bHan = /[\u4e00-\u9fff]/.test(b);
  const aLat = /[A-Za-z]/.test(a);
  const bLat = /[A-Za-z]/.test(b);
  if (!((aHan && bLat && !bHan) || (bHan && aLat && !aHan))) return false;
  if (aliasTeamsMatch(a, b)) return false;
  const zhLeft = teamNameZh(a);
  const zhRight = teamNameZh(b);
  return !(zhLeft && zhRight && /[\u4e00-\u9fff]/.test(zhLeft) && /[\u4e00-\u9fff]/.test(zhRight) && zhLeft === zhRight);
}

function latinNamesUnrelated(a: string, b: string): boolean {
  if (!a || !b || !latinOnlyName(a) || !latinOnlyName(b)) return false;
  if (aliasTeamsMatch(a, b)) return false;
  const zhLeft = teamNameZh(a);
  const zhRight = teamNameZh(b);
  if (zhLeft && zhRight && /[\u4e00-\u9fff]/.test(zhLeft) && /[\u4e00-\u9fff]/.test(zhRight) && zhLeft === zhRight) return false;
  const left = normalizeTeamName(a);
  const right = normalizeTeamName(b);
  if (!left || !right) return false;
  if (left === right || left.includes(right) || right.includes(left)) return false;
  const leftTokens = teamTokens(a);
  const rightTokens = teamTokens(b);
  return !leftTokens.some((token) => rightTokens.some((other) => token === other || (token.length >= 3 && other.length >= 3 && (token.startsWith(other) || other.startsWith(token) || token.includes(other) || other.includes(token)))));
}

function namesAlignLoose(left: string, right: string): boolean {
  const cacheKey = `${left}\0${right}`;
  const cached = NAMES_ALIGN_CACHE.get(cacheKey);
  if (cached !== undefined) return cached;
  if (aliasTeamsMatch(left, right)) return cachedBool(NAMES_ALIGN_CACHE, cacheKey, true);
  if (latinNamesUnrelated(left, right) || mixedScriptNames(left, right)) return cachedBool(NAMES_ALIGN_CACHE, cacheKey, namesClose(left, right));
  return cachedBool(NAMES_ALIGN_CACHE, cacheKey, namesClose(left, right) || teamNamesMatch(left, right, true) || clubSuffixAlign(left, right));
}

function quoteFilled(quote: { line?: number | null; leftEu?: number | null; rightEu?: number | null; homeEu?: number | null; drawEu?: number | null; awayEu?: number | null } | null | undefined): boolean {
  if (!quote) return false;
  if (quote.homeEu != null || quote.drawEu != null || quote.awayEu != null) {
    return quote.homeEu != null && quote.drawEu != null && quote.awayEu != null;
  }
  return quote.leftEu != null && quote.rightEu != null;
}

function marketRichness(market: Match["market"]): number {
  if (!market) return 0;
  return [market.ahOpen, market.ahLive, market.ouOpen, market.ouLive, market.mlOpen, market.mlLive].filter(quoteFilled).length;
}

function preferMarket(left: Match["market"], right: Match["market"]): Match["market"] {
  if (!left) return right || null;
  if (!right) return left;
  const primary = marketRichness(right) > marketRichness(left) ? right : left;
  const extra = primary === left ? right : left;
  return {
    ...primary,
    ahOpen: quoteFilled(primary.ahOpen) ? primary.ahOpen : (quoteFilled(extra.ahOpen) ? extra.ahOpen : null),
    ahLive: quoteFilled(primary.ahLive) ? primary.ahLive : (quoteFilled(extra.ahLive) ? extra.ahLive : null),
    ouOpen: quoteFilled(primary.ouOpen) ? primary.ouOpen : (quoteFilled(extra.ouOpen) ? extra.ouOpen : null),
    ouLive: quoteFilled(primary.ouLive) ? primary.ouLive : (quoteFilled(extra.ouLive) ? extra.ouLive : null),
    mlOpen: quoteFilled(primary.mlOpen) ? primary.mlOpen : (quoteFilled(extra.mlOpen) ? extra.mlOpen : null),
    mlLive: quoteFilled(primary.mlLive) ? primary.mlLive : (quoteFilled(extra.mlLive) ? extra.mlLive : null),
    cornerOpen: quoteFilled(primary.cornerOpen) ? primary.cornerOpen : (quoteFilled(extra.cornerOpen) ? extra.cornerOpen : null),
    cornerLive: quoteFilled(primary.cornerLive) ? primary.cornerLive : (quoteFilled(extra.cornerLive) ? extra.cornerLive : null),
  };
}

function sideCloseLoose(match: Match, home: string, away: string): boolean {
  const homeNames = [match.home.name, match.home.nameZh];
  const awayNames = [match.away.name, match.away.nameZh];
  return homeNames.some((name) => namesAlignLoose(name, home)) && awayNames.some((name) => namesAlignLoose(name, away));
}

function unifyLeagueKey(value: string): string {
  const text = (value || "").replace(/\s+/g, "");
  if (/英议北|英议南|nationalleaguenorth|nationalleaguesouth/i.test(text)) return text;
  if (/英议联|英格兰全国联|englandnationalleague|^nationalleague$/i.test(text)) return "英议联";
  if (/英格兰乙|英乙|englandleaguetwo|englandleague2|leaguetwo/i.test(text)) return "英乙";
  if (/英依联北/.test(text)) return text;
  if (/英依联|英格兰依斯米安联|isthmian/i.test(text)) return "英依联";
  if (/坦桑超|坦桑尼亚足球超|tanzaniapremierleague/i.test(text)) return "坦桑超";
  return text;
}

function leagueMergeKey(match: Match): string {
  const blob = `${match.leagueName || ""} ${match.leagueNameZh || ""}`.trim();
  const cached = LEAGUE_KEY_CACHE.get(blob);
  if (cached !== undefined) return cached;
  const canon = canonicalLeagueLabel(blob);
  let key = "";
  if (canon) key = unifyLeagueKey(canon);
  else {
    let zh = (match.leagueNameZh || "").replace(/\s+/g, "");
    zh = zh.replace(/超级联赛/g, "超").replace(/葡萄牙超/g, "葡超");
    key = /[\u4e00-\u9fff]/.test(zh)
      ? unifyLeagueKey(zh)
      : unifyLeagueKey((match.leagueName || "").toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, ""));
  }
  if (LEAGUE_KEY_CACHE.size > 4_000) LEAGUE_KEY_CACHE.clear();
  LEAGUE_KEY_CACHE.set(blob, key);
  return key;
}

function fixtureYouthKey(match: Match): string {
  const blob = `${match.leagueName || ""} ${match.leagueNameZh || ""} ${match.home.name} ${match.away.name} ${match.home.nameZh} ${match.away.nameZh}`;
  const hit = blob.match(/U-?(1[5-9]|2[0-3])/i);
  return hit ? hit[1] : "";
}

function virtualSide(name: string): boolean {
  return /\(\s*vi\s*\)/i.test(name || "");
}

function kickoffWithinMinutes(left: string, right: string, minutes: number): boolean {
  const a = Date.parse(left);
  const b = Date.parse(right);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return Math.abs(a - b) <= minutes * 60_000;
}

function sideNamesAlign(left: Match["home"], right: Match["home"]): boolean {
  const a = [left.name, left.nameZh].filter(Boolean);
  const b = [right.name, right.nameZh].filter(Boolean);
  return a.some((name) => b.some((other) => namesAlignLoose(name, other) || aliasTeamsMatch(name, other)));
}

function sideClearlyDifferent(left: Match["home"], right: Match["home"]): boolean {
  if (sideNamesAlign(left, right)) return false;
  const names = [left.name, left.nameZh, right.name, right.nameZh].filter(Boolean);
  if (names.length < 2) return false;
  const latinOnly = (team: Match["home"]) => [team.name, team.nameZh].filter(Boolean).every((name) => /[A-Za-z]/.test(name) && !/[\u4e00-\u9fff]/.test(name));
  const hanOnly = (team: Match["home"]) => [team.name, team.nameZh].filter(Boolean).every((name) => /[\u4e00-\u9fff]/.test(name) && !/[A-Za-z]/.test(name));
  if ((latinOnly(left) && hanOnly(right)) || (hanOnly(left) && latinOnly(right))) return false;
  if ((latinOnly(left) && latinOnly(right)) || (hanOnly(left) && hanOnly(right))) return true;
  const leftLatin = latinOnly(left) || (/[A-Za-z]/.test(left.name) && !/[\u4e00-\u9fff]/.test(left.name));
  const rightLatin = latinOnly(right) || (/[A-Za-z]/.test(right.name) && !/[\u4e00-\u9fff]/.test(right.name));
  return leftLatin && rightLatin;
}

const COUNTRY_KEY_RULES: Array<[RegExp, string]> = [
  [/united arab emirates|\buae\b|阿联酋/i, "uae"],
  [/tanzania|坦桑尼亚|坦桑/i, "tanzania"],
  [/senegal|塞内加尔/i, "senegal"],
  [/india|印度/i, "india"],
  [/jordan|约旦/i, "jordan"],
  [/\boman\b|阿曼/i, "oman"],
  [/egypt|埃及/i, "egypt"],
  [/england|英格兰|英超|英冠|英甲|英乙|英议|英依|英锦|足总杯|联赛杯/i, "england"],
  [/scotland|苏格兰|苏超|苏冠|苏甲/i, "scotland"],
  [/wales|威尔士|威超|威冠/i, "wales"],
  [/iraq|伊拉克/i, "iraq"],
  [/iran|伊朗/i, "iran"],
  [/saudi|沙特/i, "saudi"],
  [/tunisia|突尼斯/i, "tunisia"],
  [/algeria|阿尔及/i, "algeria"],
  [/morocco|摩洛哥/i, "morocco"],
  [/qatar|卡塔尔/i, "qatar"],
  [/indonesia|印尼|印度尼西亚/i, "indonesia"],
  [/japan|日本/i, "japan"],
  [/korea|韩国/i, "korea"],
  [/china|中国/i, "china"],
  [/spain|西班牙|西甲|西乙/i, "spain"],
  [/germany|德国|德甲|德乙/i, "germany"],
  [/france|法国|法甲|法乙/i, "france"],
  [/italy|意大利|意甲|意乙/i, "italy"],
  [/portugal|葡萄牙|葡超|葡甲/i, "portugal"],
  [/brazil|巴西|巴甲/i, "brazil"],
  [/argentina|阿根廷|阿甲/i, "argentina"],
  [/vietnam|越南/i, "vietnam"],
  [/cyprus|塞浦路斯/i, "cyprus"],
  [/israel|以色列/i, "israel"],
  [/malaysia|马来西亚|马来超/i, "malaysia"],
  [/hong kong|中国香港|香港|港超/i, "hongkong"],
  [/libya|利比亚/i, "libya"],
  [/cameroon|喀麦隆/i, "cameroon"],
  [/gabon|加蓬/i, "gabon"],
];

const COUNTRY_KEY_CACHE = new Map<string, string>();
const MERGE_TOKEN_CACHE = new Map<string, string[]>();
const MERGE_GENERIC = new Set(["united", "city", "town", "athletic", "sporting", "real", "club", "football", "national", "olympic", "sport", "sports", "county", "rovers", "wanderers", "albion"]);
const MERGE_TAIL = new Set(["oman", "oma", "uae", "egypt", "jordan", "england", "iraq", "iran", "cairo", "irbid", "alexandria", "salalah"]);

function fixtureCountryKey(match: Match): string {
  const blob = `${match.leagueName || ""} ${match.leagueNameZh || ""}`;
  const cached = COUNTRY_KEY_CACHE.get(blob);
  if (cached !== undefined) return cached;
  const hit = COUNTRY_KEY_RULES.find(([pattern]) => pattern.test(blob))?.[1] || "";
  if (COUNTRY_KEY_CACHE.size > 4_000) COUNTRY_KEY_CACHE.clear();
  COUNTRY_KEY_CACHE.set(blob, hit);
  return hit;
}

function mergeNameTokens(value: string): string[] {
  const cached = MERGE_TOKEN_CACHE.get(value);
  if (cached) return cached;
  const text = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\bai\b/g, "al")
    .replace(/\((?:oma|omn|uae|are|ksa|qat|egy|jor|irq|irn)\)/g, " ")
    .replace(/\b(?:fc|sc|cf|afc|ac|fk|sk|club)\b/g, " ")
    .replace(/\b(?:18|19|20)\d{2}\b/g, " ")
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
    .trim();
  const tokens = text.split(/\s+/).filter(Boolean);
  while (tokens.length > 1 && (tokens[0] === "al" || tokens[0] === "el" || tokens[0] === "ai")) tokens.shift();
  while (tokens.length > 1 && MERGE_TAIL.has(tokens[tokens.length - 1])) tokens.pop();
  if (MERGE_TOKEN_CACHE.size > 20_000) MERGE_TOKEN_CACHE.clear();
  MERGE_TOKEN_CACHE.set(value, tokens);
  return tokens;
}

function mergeNamesAlign(left: string, right: string): boolean {
  if (!left || !right) return false;
  if (!/[A-Za-z]/.test(left) || !/[A-Za-z]/.test(right)) return false;
  const squadA = squadSide(left);
  const squadB = squadSide(right);
  if (squadA.youth !== squadB.youth || squadA.women !== squadB.women) return false;
  if (!reserveMarksAgree(left, right) || clubKindConflict(left, right)) return false;
  if (aliasTeamsMatch(left, right)) return true;
  const tokensLeft = mergeNameTokens(left);
  const tokensRight = mergeNameTokens(right);
  if (!tokensLeft.length || !tokensRight.length) return false;
  if (tokensLeft.join(" ") === tokensRight.join(" ")) return true;
  const shorterTokens = tokensLeft.length <= tokensRight.length ? tokensLeft : tokensRight;
  const longerTokens = tokensLeft.length <= tokensRight.length ? tokensRight : tokensLeft;
  const prefix = shorterTokens.length > 0 && shorterTokens.every((token, index) => longerTokens[index] === token);
  const contained = shorterTokens.length > 0 && shorterTokens.every((token) => longerTokens.includes(token));
  const distinctive = (tokens: string[]) => tokens.filter((token) => token.length >= 4 && !MERGE_GENERIC.has(token));
  const leftDistinct = distinctive(tokensLeft);
  const rightDistinct = distinctive(tokensRight);
  if ((prefix || contained) && distinctive(shorterTokens).length) return true;
  return false;
}

function englishSideMatch(left: Match["home"], right: Match["home"]): boolean {
  const namesLeft = [left.name, left.nameZh].filter((name) => /[A-Za-z]/.test(name));
  const namesRight = [right.name, right.nameZh].filter((name) => /[A-Za-z]/.test(name));
  return namesLeft.some((name) => namesRight.some((other) => mergeNamesAlign(name, other)));
}

function countrySidesAgree(base: Match, bets: Match): boolean {
  if (!kickoffWithinMinutes(base.kickoff, bets.kickoff, 5)) return false;
  const countryA = fixtureCountryKey(base);
  const countryB = fixtureCountryKey(bets);
  if (!countryA || countryA !== countryB) return false;
  if (fixtureYouthKey(base) !== fixtureYouthKey(bets)) return false;
  if (!gendersAgree(matchGenderLabels(base), matchGenderLabels(bets))) return false;
  if (virtualSide(base.home.name) !== virtualSide(bets.home.name) || virtualSide(base.away.name) !== virtualSide(bets.away.name)) return false;
  if (!reserveMarksAgree(base.home.name, bets.home.name) || !reserveMarksAgree(base.away.name, bets.away.name)) return false;
  return true;
}

function countryCrossSource(base: Match, bets: Match): boolean {
  if (!countrySidesAgree(base, bets)) return false;
  const straightHome = englishSideMatch(base.home, bets.home);
  const straightAway = englishSideMatch(base.away, bets.away);
  const swapHome = englishSideMatch(base.home, bets.away);
  const swapAway = englishSideMatch(base.away, bets.home);
  if (straightHome && straightAway) return true;
  if (swapHome && swapAway) return true;
  // One shared club is not enough when the other side is clearly a different team.
  // Dundee United and Dundee both play in the same Scottish round, so a prefix hit
  // must not collapse Dundee United v Celtic into Rangers v Dundee.
  if (straightHome && !straightAway && !sideClearlyDifferent(base.away, bets.away)) return true;
  if (straightAway && !straightHome && !sideClearlyDifferent(base.home, bets.home)) return true;
  if (swapHome && !swapAway && !sideClearlyDifferent(base.away, bets.home)) return true;
  if (swapAway && !swapHome && !sideClearlyDifferent(base.home, bets.away)) return true;
  return false;
}

function crossSourceEvidence(base: Match, bets: Match): boolean {
  const basePair = pairAlias(base);
  const betsPair = pairAlias(bets);
  if (basePair && basePair === betsPair) return true;
  return (aliasTeamsMatch(base.home.name, bets.home.name) || aliasTeamsMatch(base.home.nameZh, bets.home.nameZh))
    && (aliasTeamsMatch(base.away.name, bets.away.name) || aliasTeamsMatch(base.away.nameZh, bets.away.nameZh));
}

function fixtureSwapped(base: Match, hit: Match): boolean {
  const straight = Number(englishSideMatch(base.home, hit.home)) + Number(englishSideMatch(base.away, hit.away));
  const crossed = Number(englishSideMatch(base.home, hit.away)) + Number(englishSideMatch(base.away, hit.home));
  if (crossed > straight) return true;
  if (straight > crossed) return false;
  return sideCloseLoose(base, hit.away.name, hit.home.name) && !sideCloseLoose(base, hit.home.name, hit.away.name);
}

function oneSideCrossSource(base: Match, bets: Match): boolean {
  if (!kickoffWithinMinutes(base.kickoff, bets.kickoff, 5)) return false;
  const leagueA = leagueMergeKey(base);
  const leagueB = leagueMergeKey(bets);
  const countryA = fixtureCountryKey(base);
  const countryB = fixtureCountryKey(bets);
  const leagueOk = Boolean(leagueA && leagueB && leagueA === leagueB);
  const countryOk = Boolean(countryA && countryA === countryB);
  if (!leagueOk && !countryOk) return false;
  if (fixtureYouthKey(base) !== fixtureYouthKey(bets)) return false;
  if (!gendersAgree(matchGenderLabels(base), matchGenderLabels(bets))) return false;
  if (virtualSide(base.home.name) !== virtualSide(bets.home.name) || virtualSide(base.away.name) !== virtualSide(bets.away.name)) return false;
  if (!reserveMarksAgree(base.home.name, bets.home.name) || !reserveMarksAgree(base.away.name, bets.away.name)) return false;
  const homeHit = sideNamesAlign(base.home, bets.home);
  const awayHit = sideNamesAlign(base.away, bets.away);
  if (!homeHit && !awayHit) return false;
  if (homeHit && awayHit) return true;
  return homeHit ? !sideClearlyDifferent(base.away, bets.away) : !sideClearlyDifferent(base.home, bets.home);
}

function liveOrphan(match: Match): boolean {
  return match.leagueSlug === "live" || match.leagueNameZh === "滚球";
}

function genderCompatible(left: Match, right: Match): boolean {
  if (gendersAgree(matchGenderLabels(left), matchGenderLabels(right))) return true;
  return liveOrphan(left) || liveOrphan(right);
}

function kickoffMaybeClose(base: Match, bets: Match): boolean {
  if (fixtureKickoffAgrees(base, bets)) return true;
  if (!kickoffWithinHours(base, bets, 3)) return false;
  if (!fixtureSquadAgrees(base, bets)) return false;
  return bothSidesLooseMatch(base, bets);
}


const GENERAL_STRIP_SUFFIX = new Set([
  "fc", "sc", "cf", "afc", "ac", "fk", "sk", "bk", "if", "club", "scc",
  "u17", "u18", "u19", "u20", "u21", "u22", "u23",
  "b", "ii", "iii", "castilla", "next", "gen", "nextgen",
  "town", "borough", "ath", "athletic",
]);

type GeneralSideInfo = {
  tokens: string[];
  joined: string;
  compact: string;
  zh: string;
  aliasKey: string;
  aliasKeyZh: string;
};

const GENERAL_SIDE_CACHE = new Map<string, GeneralSideInfo>();

function generalSideInfo(side: Match["home"]): GeneralSideInfo {
  const name = side.name || "";
  const nameZh = side.nameZh || "";
  const cacheKey = name + "\u0000" + nameZh;
  const cached = GENERAL_SIDE_CACHE.get(cacheKey);
  if (cached) return cached;
  const cleaned = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\bnext\s+gen\b/g, " ")
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
    .trim();
  let tokens: string[] = [];
  if (cleaned) {
    const rawTokens = cleaned.split(/\s+/).filter(Boolean);
    const filtered = rawTokens.filter((t) => !GENERAL_STRIP_SUFFIX.has(t));
    tokens = filtered.length ? filtered : rawTokens;
    while (tokens.length > 1 && (tokens[0] === "al" || tokens[0] === "el")) tokens.shift();
  }
  const info: GeneralSideInfo = {
    tokens,
    joined: tokens.join(" "),
    compact: tokens.join(""),
    zh: nameZh ? nameZh.replace(/\s+/g, "") : "",
    aliasKey: name ? aliasTeamKey(name) : "",
    aliasKeyZh: nameZh ? aliasTeamKey(nameZh) : "",
  };
  if (GENERAL_SIDE_CACHE.size > 20_000) GENERAL_SIDE_CACHE.clear();
  GENERAL_SIDE_CACHE.set(cacheKey, info);
  return info;
}

function generalSideExactInfo(a: Match["home"], b: Match["home"], aI: GeneralSideInfo, bI: GeneralSideInfo): boolean {
  if (aI.joined && aI.joined === bI.joined) return true;
  if (aI.zh && aI.zh === bI.zh) return true;
  if (aI.aliasKey.length >= 2 && aI.aliasKey === bI.aliasKey && aliasTeamsMatch(a.name, b.name)) return true;
  if (aI.aliasKeyZh.length >= 2 && aI.aliasKeyZh === bI.aliasKeyZh && aliasTeamsMatch(a.nameZh, b.nameZh)) return true;
  return false;
}

function generalSideLooseInfo(a: Match["home"], b: Match["home"], aI: GeneralSideInfo, bI: GeneralSideInfo): boolean {
  if (generalSideExactInfo(a, b, aI, bI)) return true;
  if (englishSideMatch(a, b)) return true;
  const aT = aI.tokens;
  const bT = bI.tokens;
  if (!aT.length || !bT.length) return false;
  const shorter = aT.length <= bT.length ? aT : bT;
  const longer = aT.length <= bT.length ? bT : aT;
  const isPrefix = shorter.every((tok, idx) => longer[idx] === tok);
  const isContained = shorter.every((tok) => longer.includes(tok));
  if (isPrefix || isContained) {
    if (shorter.some((tok) => tok.length >= 4)) return true;
  }
  let sharedDistinct = 0;
  for (const tok of aT) {
    if (tok.length >= 4 && bT.includes(tok)) {
      sharedDistinct += 1;
      if (sharedDistinct >= 2) return true;
    }
  }
  if (aI.compact.length >= 5 && bI.compact.length >= 5 && (aI.compact.startsWith(bI.compact) || bI.compact.startsWith(aI.compact))) return true;
  return false;
}

function sameKickoffGeneralMerge(base: Match, bets: Match): boolean {
  if (base.id.slice(0, 3) === bets.id.slice(0, 3)) return false;
  if (base.kickoff !== bets.kickoff && !kickoffWithinMinutes(base.kickoff, bets.kickoff, 5)) return false;
  if (!genderCompatible(base, bets)) return false;
  if (virtualSide(base.home.name) !== virtualSide(bets.home.name) || virtualSide(base.away.name) !== virtualSide(bets.away.name)) return false;
  // Same kickoff + one team matches strictly + other team is prefix/containment/alias (ignoring FC, U20/U23, B, II, Castilla, Next Gen, Town, Borough, Ath, Athletic)
  const bh = generalSideInfo(base.home);
  const ba = generalSideInfo(base.away);
  const th = generalSideInfo(bets.home);
  const ta = generalSideInfo(bets.away);
  if (generalSideExactInfo(base.home, bets.home, bh, th) && generalSideLooseInfo(base.away, bets.away, ba, ta)) return true;
  if (generalSideExactInfo(base.away, bets.away, ba, ta) && generalSideLooseInfo(base.home, bets.home, bh, th)) return true;
  if (generalSideExactInfo(base.home, bets.away, bh, ta) && generalSideLooseInfo(base.away, bets.home, ba, th)) return true;
  if (generalSideExactInfo(base.away, bets.home, ba, th) && generalSideLooseInfo(base.home, bets.away, bh, ta)) return true;
  return false;
}

function sameBetsFixture(base: Match, bets: Match): boolean {
  if (mergeBySharedNames(base, bets)) return true;
  if (crossedBetsBinding(base, bets)) return false;
  if (base.sport && bets.sport && base.sport !== bets.sport) return false;
  if (!genderCompatible(base, bets)) return false;
  const kickA = Date.parse(base.kickoff);
  const kickB = Date.parse(bets.kickoff);
  const closeKick = kickoffWithinHalfHour(base.kickoff, bets.kickoff, 30);
  if (!Number.isFinite(kickA) || !Number.isFinite(kickB) || !closeKick) return false;
  if (sameKickoffGeneralMerge(base, bets)) return true;
  if (!fixtureSquadAgrees(base, bets)) return false;
  if (oneSideCrossSource(base, bets)) return true;
  if (countryCrossSource(base, bets)) return true;
  return sideCloseLoose(base, bets.home.name, bets.away.name)
    || sideCloseLoose(base, bets.away.name, bets.home.name)
    || sideCloseLoose(base, bets.home.nameZh, bets.away.nameZh)
    || sideCloseLoose(base, bets.away.nameZh, bets.home.nameZh);
}

function yieldEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

export async function mergeBetsIntoBoard(base: Match[], bets: Match[], preferBaseLive = false): Promise<Match[]> {
  const BUCKET_MS = 3 * 60 * 60 * 1000;
  const kickBucket = (match: Match): number | null => {
    const ms = Date.parse(match.kickoff || "");
    return Number.isFinite(ms) ? Math.floor(ms / BUCKET_MS) : null;
  };
  const mergeCandidateKeys = (match: Match): string[] => {
    const keys = new Set<string>(collapseTokens(match));
    for (const side of [match.home, match.away]) {
      const info = generalSideInfo(side);
      if (info.aliasKey.length >= 2) keys.add("ak:" + info.aliasKey);
      if (info.aliasKeyZh.length >= 2) keys.add("az:" + info.aliasKeyZh);
      if (info.zh.length >= 2) keys.add("zh:" + info.zh);
      for (const tok of info.tokens) {
        if (tok.length >= 3) keys.add("gt:" + tok);
        if (tok.length >= 4) keys.add("gp:" + tok.slice(0, 4));
      }
    }
    return [...keys];
  };
  const betsByToken = new Map<string, Match[]>();
  const betsByCountry = new Map<string, Match[]>();
  for (const item of bets) {
    for (const k of mergeCandidateKeys(item)) {
      const list = betsByToken.get(k);
      if (list) list.push(item);
      else betsByToken.set(k, [item]);
    }
    const c = fixtureCountryKey(item);
    if (c) {
      const list = betsByCountry.get(c);
      if (list) list.push(item);
      else betsByCountry.set(c, [item]);
    }
  }
  const baseByCountry = new Map<string, Match[]>();
  for (const item of base) {
    const c = fixtureCountryKey(item);
    if (c) {
      const list = baseByCountry.get(c);
      if (list) list.push(item);
      else baseByCountry.set(c, [item]);
    }
  }
  const used = new Set<string>();
  const merged: Match[] = [];
  for (let index = 0; index < base.length; index += 1) {
    const match = base[index];
    if (index > 0 && index % 16 === 0) await yieldEventLoop();
    const b = kickBucket(match);
    const hits: Match[] = [];
    if (b !== null) {
      const seen = new Set<string>();
      for (const k of mergeCandidateKeys(match)) {
        const bucket = betsByToken.get(k);
        if (!bucket) continue;
        for (const item of bucket) {
          if (used.has(item.id) || seen.has(item.id)) continue;
          seen.add(item.id);
          const ib = kickBucket(item);
          if (ib === null || Math.abs(ib - b) > 1) continue;
          if (kickoffMaybeClose(match, item) && sameBetsFixture(match, item)) {
            hits.push(item);
          }
        }
      }
    }
    let hit = hits.sort((a, b) => betsActivityRank(b) - betsActivityRank(a))[0];
    if (!hit) {
      const country = fixtureCountryKey(match);
      const peers = country
        ? (baseByCountry.get(country) || []).filter((item) => countrySidesAgree(match, item))
        : [];
      const candidates = country
        ? (betsByCountry.get(country) || []).filter((item) => !used.has(item.id) && countrySidesAgree(match, item))
        : [];
      if (peers.length === 1 && candidates.length === 1 && fixtureKickoffAgrees(match, candidates[0]) && fixtureSquadAgrees(match, candidates[0]) && crossSourceEvidence(match, candidates[0])) hit = candidates[0];
    }
    if (!hit) {
      merged.push(match);
      continue;
    }
    for (const item of hits.length ? hits : [hit]) used.add(item.id);
    const swapped = fixtureSwapped(match, hit);
    const baseOdds = Boolean(match.market || match.referenceLine || match.hasLiveOdds);
    const hitOdds = Boolean(hit.market || hit.referenceLine || hit.hasLiveOdds);
    const oddsHome = swapped ? hit.away : hit.home;
    const oddsAway = swapped ? hit.home : hit.away;
    const preferHitNames = !match.id.startsWith("ls-") && hitOdds && !baseOdds;
    const hitHasKickoffEvidence = ((hit.home.score ?? 0) + (hit.away.score ?? 0) > 0)
      || (hit.events && hit.events.length > 0)
      || Boolean(hit.stats && [hit.stats.possession, hit.stats.shots, hit.stats.shotsOnTarget, hit.stats.corners, hit.stats.fouls].some((pair) => pair && (pair[0] != null || pair[1] != null)))
      || ((hit.corners?.home ?? 0) + (hit.corners?.away ?? 0) > 0)
      || ((hit.home.yellow || 0) + (hit.away.yellow || 0) + (hit.home.red || 0) + (hit.away.red || 0) > 0);
    const baseAuthNsBlocksHit = authoritativeLiveId(match.id) && match.state === "pre" && hit.state === "in" && !hitHasKickoffEvidence;
    const liveHit = !baseAuthNsBlocksHit && (hit.state === "in" || match.state === "in");
    const finished = match.state === "post" || hit.state === "post";
    const live = liveHit && !(finished && !liveStillTrusted(hit.state === "in" ? hit : match, match.kickoff || hit.kickoff));
    const keepStopped = match.state === "other" && /中断|腰斩|暂停|已取消|延期/.test(match.statusText || "");
    const keepExtra = match.state === "in" && (match.period >= 3 || match.extraHome != null || match.extraAway != null || /加时/.test(match.statusText || ""));
    const betsExit = hit.state === "post" || /取消|延期|腰斩/.test(hit.statusText || "");
    const keepBaseLive = (preferBaseLive && match.state === "in") || keepStopped || keepExtra || (match.state === "in" && hit.state !== "in" && !betsExit);
    const keepCupScore = match.finishKind === "aet" || match.finishKind === "ap" || /加时完|点球完/.test(match.statusText || "");
    const authStillLive = match.state === "in" && authoritativeLiveId(match.id) && hit.state !== "in";
    const sourceFinished = !authStillLive && (finished
      || /^(完场|FT|结束)$/i.test(match.statusText || "")
      || /^(完场|FT|结束)$/i.test(hit.statusText || "")
      || /^(FT|完场)$/i.test(match.minute || "")
      || /^(FT|完场)$/i.test(hit.minute || ""));
    const homeScore = swapped ? hit.away.score : hit.home.score;
    const awayScore = swapped ? hit.home.score : hit.away.score;
    const inplayHit = hits.find((item) => item.state === "in" && item.statusText !== "待定") || (hit.state === "in" ? hit : null);
    const bothLive = match.state === "in" && hit.state === "in";
    const baseIsAuth = authoritativeLiveId(match.id);
    const baseHt = baseIsAuth && match.state === "in" && (match.minute === "HT" || match.minute === "中场" || match.statusText === "中场" || match.statusText === "HT");
    const baseMinNum = Number(((match.minute || match.statusText || "").match(/^(\d+)/) || [])[1] || 0);
    const hitMinNum = Number(((hit.minute || hit.statusText || "").match(/^(\d+)/) || [])[1] || 0);
    const baseAuthLiveMin = baseIsAuth && bothLive && baseMinNum > 0;
    const pickedMinute = baseHt
      ? "HT"
      : baseAuthLiveMin
        ? (match.minute || match.statusText)
        : bothLive
          ? pickElapsedMinute(match.minute || match.statusText, hit.minute || hit.statusText, match.kickoff || hit.kickoff, Math.max(match.period || 1, hit.period || 1))
          : "";
    const pickedFromBase = baseHt || baseAuthLiveMin || baseAuthNsBlocksHit || Boolean(pickedMinute && pickedMinute === (match.minute || match.statusText));
    merged.push({
      ...match,
      id: match.id.startsWith("ls-") ? match.id : (inplayHit?.id || match.id),
      betsEventId: inplayHit?.betsEventId || inplayHit?.id.replace(/^bf-/, "") || hit.betsEventId || hit.id.replace(/^bf-/, ""),
      state: sourceFinished ? "post" : keepStopped ? match.state : authStillLive || (keepBaseLive && match.state === "in" && !betsExit) ? "in" : live ? "in" : finished ? "post" : match.state,
      statusText: sourceFinished ? (match.state === "post" && /点球完|加时完|完场/.test(match.statusText || "") ? match.statusText : "完场") : baseHt ? "中场" : authStillLive || keepBaseLive ? match.statusText : live && hit.state === "in" ? (bothLive ? pickedMinute || hit.statusText || match.statusText : hit.statusText || match.statusText) : finished ? (match.state === "post" ? match.statusText : hit.statusText || "完场") : match.statusText,
      minute: sourceFinished ? "" : baseHt ? "HT" : authStillLive || keepBaseLive ? match.minute : live && hit.state === "in" ? (bothLive ? pickedMinute || hit.minute || match.minute : hit.minute || match.minute) : finished ? "" : match.minute,
      clockSeconds: sourceFinished || baseHt ? null : authStillLive || keepBaseLive || pickedFromBase ? match.clockSeconds : hit.state === "in" ? hit.clockSeconds ?? match.clockSeconds : match.clockSeconds,
      clockSyncedAt: sourceFinished ? match.clockSyncedAt : authStillLive || keepBaseLive || pickedFromBase ? match.clockSyncedAt : hit.state === "in" ? hit.clockSyncedAt ?? match.clockSyncedAt : match.clockSyncedAt,
      timerRunning: sourceFinished || baseHt ? false : authStillLive || keepBaseLive || pickedFromBase ? match.timerRunning : hit.state === "in" ? hit.timerRunning ?? match.timerRunning : match.timerRunning,
      period: baseHt ? 1 : authStillLive || keepBaseLive || pickedFromBase ? match.period : hit.state === "in" ? hit.period || match.period : match.period,
      home: {
        ...match.home,
        score: baseAuthNsBlocksHit ? null : keepBaseLive || keepCupScore || keepStopped ? match.home.score : hit.state === "in" || hit.state === "post" ? homeScore ?? match.home.score : match.home.score,
        nameZh: preferHitNames ? (oddsHome.nameZh || match.home.nameZh) : (match.home.nameZh || hit.home.nameZh),
        logo: preferCrest(match.home.logo, swapped ? hit.away.logo : hit.home.logo),
      },
      away: {
        ...match.away,
        score: baseAuthNsBlocksHit ? null : keepBaseLive || keepCupScore || keepStopped ? match.away.score : hit.state === "in" || hit.state === "post" ? awayScore ?? match.away.score : match.away.score,
        nameZh: preferHitNames ? (oddsAway.nameZh || match.away.nameZh) : (match.away.nameZh || hit.away.nameZh),
        logo: preferCrest(match.away.logo, swapped ? hit.home.logo : hit.away.logo),
      },
      leagueNameZh: preferHitNames && /[\u4e00-\u9fff]/.test(hit.leagueNameZh) ? hit.leagueNameZh : (/[\u4e00-\u9fff]/.test(match.leagueNameZh) ? match.leagueNameZh : hit.leagueNameZh || match.leagueNameZh),
      stats: keepBaseLive ? match.stats || hit.stats : match.stats || hit.stats,
      hasLiveOdds: Boolean(match.hasLiveOdds || hit.hasLiveOdds || match.market || match.referenceLine),
      market: preferMarket(match.market, hit.market),
      referenceLine: match.referenceLine || hit.referenceLine,
    });
  }
  for (const item of bets) {
    if (!used.has(item.id)) merged.push(item);
  }
  const deduped: Match[] = [];
  const dedupedByToken = new Map<string, number[]>();
  for (let indexAt = 0; indexAt < merged.length; indexAt += 1) {
    const match = merged[indexAt];
    if (indexAt > 0 && indexAt % 16 === 0) await yieldEventLoop();
    const b = kickBucket(match);
    const mKeys = mergeCandidateKeys(match);
    let index = -1;
    if (b !== null) {
      const seen = new Set<number>();
      for (const k of mKeys) {
        if (index >= 0) break;
        const indices = dedupedByToken.get(k);
        if (!indices) continue;
        for (const i of indices) {
          if (seen.has(i)) continue;
          seen.add(i);
          const item = deduped[i];
          const ib = kickBucket(item);
          if (ib === null || Math.abs(ib - b) > 1) continue;
          if (kickoffMaybeClose(item, match) && sameBetsFixture(item, match)) {
            index = i;
            break;
          }
        }
      }
    }
    if (index < 0) {
      const nextIdx = deduped.length;
      deduped.push(match);
      if (b !== null) {
        for (const k of mKeys) {
          const list = dedupedByToken.get(k);
          if (list) list.push(nextIdx);
          else dedupedByToken.set(k, [nextIdx]);
        }
      }
      continue;
    }
    const current = deduped[index];
    const rowHasOdds = (row: Match) => Boolean(row.market || row.referenceLine || row.hasLiveOdds);
    const richness = (row: Match) => (row.state === "in" ? 20 : row.statusText === "待定" || row.state === "other" ? -10 : 0)
      + (row.id.startsWith("ls-") ? 4 : 0)
      + (row.home.logo ? 1 : 0)
      + (row.away.logo ? 1 : 0)
      + (rowHasOdds(row) ? 12 : 0);
    const keep = richness(match) > richness(current) ? match : current;
    const drop = keep === match ? current : match;
    const inplay = pickActiveInplay([keep, drop]);
    const betsSide = keep.id.startsWith("bf-") ? keep : drop.id.startsWith("bf-") ? drop : null;
    const oddsSide = rowHasOdds(keep) && !rowHasOdds(drop) ? keep : rowHasOdds(drop) && !rowHasOdds(keep) ? drop : null;
    const liveSide = oddsSide || (keep.id.startsWith("ls-") ? keep : inplay && inplay.id.startsWith("bf-") ? inplay : keep.id.startsWith("bf-") ? drop : keep);
    const primary = oddsSide || (liveSide.id.startsWith("ls-") ? liveSide : (inplay && inplay.id.startsWith("bf-") ? inplay : liveSide));
    const liveScore = [keep, drop].find((row) => row.id.startsWith("ls-"));
    const namedGoals = (row: Match) => (row.events || []).filter((event) => (event.scoring || event.type === "goal") && event.player && !event.unnamed && !/^(主队|客队|双方)进球$/.test(event.player)).length;
    const eventSource = namedGoals(keep) >= namedGoals(drop) ? keep : drop;
    deduped[index] = {
      ...primary,
      id: liveScore?.id || primary.id,
      events: eventSource.events?.length ? eventSource.events : primary.events,
      stats: primary.stats || liveScore?.stats || drop.stats,
      betsEventId: inplay?.betsEventId || (inplay?.id.startsWith("bf-") ? inplay.id.replace(/^bf-/, "") : primary.betsEventId || betsSide?.betsEventId),
      state: inplay ? "in" : primary.state === "pre" && (drop.state === "in" || drop.state === "post") ? drop.state : primary.state,
      minute: inplay?.minute || (primary.state === "pre" && (drop.state === "in" || drop.state === "post") ? drop.minute : primary.minute),
      statusText: inplay?.statusText || (primary.state === "pre" && (drop.state === "in" || drop.state === "post") ? drop.statusText : primary.statusText),
      leagueNameZh: liveScore && /[\u4e00-\u9fff]/.test(liveScore.leagueNameZh) ? liveScore.leagueNameZh : primary.leagueNameZh,
      home: {
        ...liveSide.home,
        nameZh: (liveScore && /[\u4e00-\u9fff]/.test(liveScore.home.nameZh) ? liveScore.home.nameZh : liveSide.home.nameZh) || drop.home.nameZh,
        logo: preferCrest(liveSide.home.logo, drop.home.logo),
        score: (inplay && !primary.id.startsWith("ls-") ? inplay.home.score : primary.home.score) ?? drop.home.score,
      },
      away: {
        ...liveSide.away,
        nameZh: (liveScore && /[\u4e00-\u9fff]/.test(liveScore.away.nameZh) ? liveScore.away.nameZh : liveSide.away.nameZh) || drop.away.nameZh,
        logo: preferCrest(liveSide.away.logo, drop.away.logo),
        score: (inplay && !primary.id.startsWith("ls-") ? inplay.away.score : primary.away.score) ?? drop.away.score,
      },
      hasLiveOdds: Boolean(liveSide.hasLiveOdds || drop.hasLiveOdds || liveSide.market || drop.market || liveSide.referenceLine || drop.referenceLine),
      market: preferMarket(liveSide.market, drop.market),
      referenceLine: liveSide.referenceLine || drop.referenceLine,
    };
  }
  return dropCrossedBindings(collapseBetsFixtures(deduped).map((match) => blankFuturePrematch(settleLiveMatch(match)))).sort((a, b) => {
    const rank = (match: Match) => (match.state === "in" ? 0 : match.state === "pre" ? 1 : 2);
    const diff = rank(a) - rank(b);
    return diff !== 0 ? diff : a.kickoff.localeCompare(b.kickoff);
  });
}

const englishNames = new Map<string, { home: string; away: string; league: string }>();

function latinName(value: string): boolean {
  return /[A-Za-z]/.test(value) && !/^[\u4e00-\u9fff\s]+$/.test(value);
}

function rememberEnglishNames(row: Json): void {
  const id = str(row.id);
  const home = str(asRecord(row.home).name);
  const away = str(asRecord(row.away).name);
  const league = str(asRecord(row.league).name);
  if (!id || !latinName(home) || !latinName(away)) return;
  englishNames.set(id, { home, away, league: latinName(league) ? league : englishNames.get(id)?.league || league });
  if (englishNames.size > 8_000) {
    const oldest = englishNames.keys().next().value;
    if (oldest) englishNames.delete(oldest);
  }
}

function restoreEnglishNames(row: Json): Json {
  const id = str(row.id);
  const saved = id ? englishNames.get(id) : undefined;
  const home = asRecord(row.home);
  const away = asRecord(row.away);
  const league = asRecord(row.league);
  if (latinName(str(home.name)) && latinName(str(away.name))) {
    rememberEnglishNames(row);
    return row;
  }
  if (!saved) return row;
  return {
    ...row,
    home: { ...home, name: saved.home, zh_name: str(home.zh_name) || str(home.name) },
    away: { ...away, name: saved.away, zh_name: str(away.zh_name) || str(away.name) },
    league: { ...league, name: saved.league || str(league.name), zh_name: str(league.zh_name) || str(league.name) },
  };
}

function markChineseOnly(rows: Json[]): Json[] {
  return rows.map((row) => {
    const home = asRecord(row.home);
    const away = asRecord(row.away);
    const league = asRecord(row.league);
    return restoreEnglishNames({
      ...row,
      home: { ...home, zh_name: str(home.zh_name) || str(home.name) },
      away: { ...away, zh_name: str(away.zh_name) || str(away.name) },
      league: { ...league, zh_name: str(league.zh_name) || str(league.name) },
      zh_events: asArray(row.events),
    });
  });
}

function overlayEnglishNames(zhRows: Json[], enRows: Json[]): Json[] {
  if (!enRows.length) return markChineseOnly(zhRows);
  const zhById = new Map(zhRows.map((row) => [str(row.id), row]));
  const seen = new Set<string>();
  const merged: Json[] = [];
  for (const en of enRows) {
    const id = str(en.id);
    seen.add(id);
    const zh = zhById.get(id);
    if (!zh) {
      merged.push(en);
      continue;
    }
    const home = asRecord(en.home);
    const away = asRecord(en.away);
    const league = asRecord(en.league);
    const zhHome = asRecord(zh.home);
    const zhAway = asRecord(zh.away);
    const zhLeague = asRecord(zh.league);
    const mergedRow = restoreEnglishNames({
      ...en,
      ...zh,
      home: { ...home, ...zhHome, name: str(home.name) || str(zhHome.name), zh_name: str(zhHome.name) },
      away: { ...away, ...zhAway, name: str(away.name) || str(zhAway.name), zh_name: str(zhAway.name) },
      league: {
        ...league,
        ...zhLeague,
        name: str(league.name) || str(zhLeague.name),
        zh_name: str(zhLeague.name),
        cc: str(league.cc) || str(zhLeague.cc),
      },
      zh_events: asArray(zh.events),
    });
    rememberEnglishNames(mergedRow);
    merged.push(mergedRow);
  }
  for (const zh of zhRows) {
    if (!seen.has(str(zh.id))) merged.push(...markChineseOnly([zh]));
  }
  return merged;
}

function betsDayHint(path: string): string {
  const hit = path.match(/[?&]day=(\d{8})/);
  if (!hit) return "";
  return `${hit[1].slice(0, 4)}-${hit[1].slice(4, 6)}-${hit[1].slice(6, 8)}`;
}

const globalFootball = globalThis as typeof globalThis & {
  __k3BetsFootball?: {
    enRowsCache: Map<string, { at: number; rows: Json[] }>;
    inplayState: Map<string, { at: number; since: number; rows: Json[] }>;
    dayRefresh: Map<string, { at: number; job: Promise<Json[]> }>;
    lastBoard: Map<string, Match[]>;
    diskLoaded: boolean;
  };
};
const footballState = globalFootball.__k3BetsFootball ?? {
  enRowsCache: new Map<string, { at: number; rows: Json[] }>(),
  inplayState: new Map<string, { at: number; since: number; rows: Json[] }>(),
  dayRefresh: new Map<string, { at: number; job: Promise<Json[]> }>(),
  lastBoard: new Map<string, Match[]>(),
  diskLoaded: false,
};
globalFootball.__k3BetsFootball = footballState;
const enRowsCache = footballState.enRowsCache;

function nameCacheKey(path: string, token: string): string {
  return `${token.slice(-6)}:${path}`;
}

async function englishRows(path: string, token: string, ttlMs = EN_NAME_TTL_MS): Promise<Json[]> {
  const key = nameCacheKey(path, token);
  const cached = enRowsCache.get(key);
  if (cached && Date.now() - cached.at < ttlMs) return cached.rows;
  if ((betsCoolingDown() || !betsBudgetAllows(path.includes("/events/inplay") ? "live" : "list", betsDayHint(path))) && cached?.rows.length) return cached.rows;
  try {
    const json = await fetchBets(path, token, false);
    const rows = asArray(json.results).map(asRecord);
    enRowsCache.set(key, { at: Date.now(), rows });
    return rows;
  } catch {
    return cached?.rows || [];
  }
}

async function localizedRows(path: string, token: string, englishTtlMs = EN_NAME_TTL_MS): Promise<{ rows: Json[]; pager: Json }> {
  try {
    const json = await fetchBets(path, token, true);
    const zhRows = asArray(json.results).map(asRecord);
    const enRows = await englishRows(path, token, englishTtlMs);
    return { rows: overlayEnglishNames(zhRows, enRows), pager: asRecord(json.pager) };
  } catch (error) {
    const enRows = await englishRows(path, token, englishTtlMs);
    if (enRows.length) return { rows: enRows, pager: {} };
    throw error;
  }
}

const inplayState = footballState.inplayState;

export async function loadBetsInplay(token: string): Promise<Match[]> {
  const key = token.slice(-6);
  const cached = inplayState.get(key);
  const stamp = (rows: Json[], at: number) => rows
    .map(mapBetsFootball)
    .filter((match): match is Match => Boolean(match))
    .map((match) => (match.state === "in" ? settleLiveMatch({ ...match, clockSyncedAt: at }) : match.state === "post" ? settleLiveMatch(match) : match));
  if (cached && Date.now() - cached.at < INPLAY_TTL_MS) {
    return stamp(cached.rows, cached.at);
  }
  const path = "/v3/events/inplay?sport_id=1&skip_esports=1";
  const cacheFreshEnough = Boolean(cached?.rows.length && Date.now() - (cached?.at || 0) <= 150 * 60_000);
  if ((betsCoolingDown() || !betsBudgetAllows("live")) && cacheFreshEnough && cached) {
    return stamp(cached.rows, cached.at);
  }
  let incoming: Json[] = [];
  let complete = true;
  try {
    const first = await localizedRows(path, token, 60_000);
    incoming = first.rows;
    const total = num(first.pager.total);
    const perPage = num(first.pager.per_page) || incoming.length || 50;
    if (total != null && incoming.length < total) {
      complete = false;
      const pages = Math.min(6, Math.ceil(total / Math.max(1, perPage)));
      for (let page = 2; page <= pages; page += 1) {
        if (!betsBudgetAllows("live") || betsCoolingDown()) break;
        try {
          const next = await localizedRows(`${path}&page=${page}`, token, 60_000);
          if (!next.rows.length) break;
          const seen = new Set(incoming.map((row) => str(row.id)));
          for (const row of next.rows) {
            if (!seen.has(str(row.id))) incoming.push(row);
          }
        } catch {
          break;
        }
      }
      complete = total != null && incoming.length >= total;
    }
  } catch (error) {
    if (cacheFreshEnough && cached) {
      return stamp(cached.rows, cached.at);
    }
    throw error;
  }
  if (cached?.rows.length && (!complete || incoming.length < cached.rows.length)) {
    const seen = new Set(incoming.map((row) => str(row.id)));
    for (const row of cached.rows) {
      if (!seen.has(str(row.id))) incoming.push(row);
    }
  }
  const at = Date.now();
  inplayState.set(key, { at, since: Math.floor(at / 1000) - 2, rows: incoming });
  return stamp(incoming, at);
}

async function fetchDayPage(kind: "upcoming" | "ended", day: string, page: number, token: string): Promise<{ batch: Json[]; total: number | null; perPage: number }> {
  const path = `/v3/events/${kind}?sport_id=1&day=${day}&page=${page}&skip_esports=1`;
  const loaded = await localizedRows(path, token);
  return {
    batch: loaded.rows,
    total: num(loaded.pager.total),
    perPage: num(loaded.pager.per_page) || loaded.rows.length || 50,
  };
}

const dayRefresh = footballState.dayRefresh;

const DAY_REFRESH_LOCK_MS = 60_000;

async function refreshDayRows(kind: "upcoming" | "ended", day: string, token: string, cacheKey: string): Promise<Json[]> {
  const pending = dayRefresh.get(cacheKey);
  if (pending && Date.now() - pending.at < DAY_REFRESH_LOCK_MS) return pending.job;
  if (pending) dayRefresh.delete(cacheKey);
  const job = (async () => {
    const rows: Json[] = [];
    const first = await fetchDayPage(kind, day, 1, token);
    rows.push(...first.batch);
    const pageCount = first.total != null && first.perPage > 0
      ? Math.min(30, Math.max(1, Math.ceil(first.total / first.perPage)))
      : (first.batch.length >= first.perPage ? 30 : 1);
    for (let page = 2; page <= pageCount; page += 1) {
      const loaded = await fetchDayPage(kind, day, page, token);
      rows.push(...loaded.batch);
      if (!loaded.batch.length) break;
    }
    cacheSet(cacheKey, rows, kind === "upcoming" ? DAY_TTL_MS : ENDED_TTL_MS);
    return rows;
  })().finally(() => {
    const current = dayRefresh.get(cacheKey);
    if (current?.job === job) dayRefresh.delete(cacheKey);
  });
  dayRefresh.set(cacheKey, { at: Date.now(), job });
  return job;
}

export function resetDayRefreshLocks(): void {
  footballState.dayRefresh.clear();
}

async function loadDayRows(kind: "upcoming" | "ended", day: string, token: string): Promise<Json[]> {
  const cacheKey = `bf:rows:v3:${kind}:${day}:${token.slice(-6)}`;
  const fresh = cacheGet<Json[]>(cacheKey);
  if (fresh) return fresh;
  const stale = cacheGetStale<Json[]>(cacheKey);
  const dayDate = `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`;
  if (stale?.length) {
    if (!betsCoolingDown() && betsBudgetAllows("list", dayDate)) void refreshDayRows(kind, day, token, cacheKey).catch(() => undefined);
    return stale;
  }
  if (!betsBudgetAllows("list", dayDate)) {
    if (stale?.length) return stale;
    throw new Error("betsapi budget");
  }
  try {
    return await refreshDayRows(kind, day, token, cacheKey);
  } catch (error) {
    if (stale?.length) return stale;
    throw error;
  }
}

function singaporeWindow(date: string): string[] {
  return [shiftSingaporeDate(date, -1), date, shiftSingaporeDate(date, 1)].map((item) => item.replaceAll("-", ""));
}

async function loadDay(kind: "upcoming" | "ended", date: string, token: string): Promise<Match[]> {
  const cacheKey = `bf:v3:${kind}:${date}:${token.slice(-6)}`;
  const cached = cacheGet<Match[]>(cacheKey);
  if (cached) return cached;
  const stale = cacheGetStale<Match[]>(cacheKey);
  const days = singaporeWindow(date);
  const rows: Json[] = [];
  let failed = 0;
  const loadedDays = await Promise.all(days.map(async (day) => {
    try {
      return await loadDayRows(kind, day, token);
    } catch {
      failed += 1;
      return [] as Json[];
    }
  }));
  for (const dayRows of loadedDays) rows.push(...dayRows);
  if (!rows.length) {
    if (stale?.length) return stale;
    if (failed) throw new Error("betsapi day unavailable");
  }
  const seen = new Set<string>();
  const matches = rows.map(mapBetsFootball).filter((match): match is Match => {
    if (!match || seen.has(match.id)) return false;
    if (!inFootballMatchday(match.singaporeDate, match.kickoffTime, date)) return false;
    seen.add(match.id);
    return true;
  });
  if (failed && stale?.length && stale.length >= matches.length) return stale;
  if (!matches.length && stale?.length) return stale;
  if (matches.length && !failed) cacheSet(cacheKey, matches, kind === "upcoming" ? DAY_TTL_MS : ENDED_TTL_MS);
  return matches.length ? matches : (stale || []);
}

export async function loadBetsFootballEvents(date: string, token: string): Promise<Array<{ id: string; home: string; away: string; kickoff: string }>> {
  const today = formatSingaporeDate();
  const [live, upcoming, ended] = await Promise.all([
    date === today ? loadBetsInplay(token).catch(() => []) : Promise.resolve([]),
    loadDay("upcoming", date, token).catch(() => []),
    loadDay("ended", date, token).catch(() => []),
  ]);
  const seen = new Set<string>();
  const rows: Array<{ id: string; home: string; away: string; kickoff: string }> = [];
  for (const match of [...live, ...upcoming, ...ended]) {
    const id = match.betsEventId || match.id.replace(/^bf-/, "");
    if (!id || seen.has(id)) continue;
    seen.add(id);
    rows.push({ id, home: match.home.name, away: match.away.name, kickoff: match.kickoff });
  }
  return rows;
}

const lastBoard = footballState.lastBoard;
const BETS_BOARD_DISK = "/tmp/k3-football-bets-board.json";

function hydrateBetsBoardDisk(): void {
  if (footballState.diskLoaded) return;
  footballState.diskLoaded = true;
  try {
    const rows = JSON.parse(readFileSync(BETS_BOARD_DISK, "utf8")) as Array<[string, Match[]]>;
    for (const [key, matches] of rows) {
      if (!key || !Array.isArray(matches) || !matches.length || lastBoard.get(key)?.length) continue;
      lastBoard.set(key, matches);
    }
  } catch {
    /* no persisted bets board yet */
  }
}

let betsBoardDiskWriting = false;

function persistBetsBoardDisk(): void {
  if (betsBoardDiskWriting) return;
  try {
    mkdirSync("/tmp", { recursive: true });
    const body = JSON.stringify([...lastBoard.entries()]);
    betsBoardDiskWriting = true;
    writeFile(BETS_BOARD_DISK, body, () => {
      betsBoardDiskWriting = false;
    });
  } catch {
    betsBoardDiskWriting = false;
  }
}

export function lastBetsFootballBoard(date: string, token: string): Match[] {
  hydrateBetsBoardDisk();
  return lastBoard.get(`${token.slice(-6)}:${date}`) || [];
}

export function overlayMatchedFreeScores(bets: Match[], free: Match[]): Match[] {
  if (!bets.length || !free.length) return bets;
  const used = new Set<string>();
  return bets.map((match) => {
    const hit = free.find((item) => !used.has(item.id) && kickoffMaybeClose(match, item) && sameBetsFixture(match, item));
    if (!hit) return blankFuturePrematch(match);
    used.add(hit.id);
    const swapped = fixtureSwapped(match, hit);
    const homeScore = swapped ? hit.away.score : hit.home.score;
    const awayScore = swapped ? hit.home.score : hit.away.score;
    const live = hit.state === "in" && match.state !== "post";
    const finished = hit.state === "post" || match.state === "post";
    const holdPrematch = futurePrematch(match) && !live && !finished;
    return blankFuturePrematch({
      ...match,
      state: live ? "in" : finished ? "post" : match.state,
      statusText: live ? hit.statusText || match.statusText : finished ? (match.state === "post" ? match.statusText : hit.statusText || match.statusText || "完场") : match.statusText,
      minute: live ? hit.minute || match.minute : finished ? "" : match.minute,
      clockSeconds: live ? hit.clockSeconds ?? match.clockSeconds : match.clockSeconds,
      clockSyncedAt: live ? hit.clockSyncedAt ?? match.clockSyncedAt : match.clockSyncedAt,
      timerRunning: live ? hit.timerRunning ?? match.timerRunning : match.timerRunning,
      period: live ? hit.period || match.period : match.period,
      home: {
        ...match.home,
        score: holdPrematch ? null : homeScore ?? match.home.score,
        corners: match.home.corners ?? (swapped ? hit.away.corners : hit.home.corners),
      },
      away: {
        ...match.away,
        score: holdPrematch ? null : awayScore ?? match.away.score,
        corners: match.away.corners ?? (swapped ? hit.home.corners : hit.away.corners),
      },
    });
  });
}

export function peekBetsFootballMatch(id: string, token: string): Match | null {
  hydrateBetsBoardDisk();
  const eventId = id.replace(/^bf-/, "");
  const suffix = token.slice(-6);
  for (const [key, board] of lastBoard) {
    if (!key.startsWith(`${suffix}:`)) continue;
    const hit = board.find((match) => match.id === id || match.betsEventId === eventId);
    if (hit) return hit;
  }
  return null;
}

export async function loadBetsFootballBoard(date: string, token: string): Promise<Match[]> {
  hydrateBetsBoardDisk();
  const today = formatSingaporeDate();
  const boardKey = `${token.slice(-6)}:${date}`;
  const previous = lastBoard.get(boardKey) || [];
  const [liveResult, upcomingResult, endedResult] = await Promise.allSettled([
    date === today ? loadBetsInplay(token) : Promise.resolve([]),
    loadDay("upcoming", date, token),
    loadDay("ended", date, token),
  ]);
  const live = (liveResult.status === "fulfilled" ? liveResult.value : previous.filter((match) => match.state === "in"))
    .map((match) => closeZombieMatch(match))
    .filter((match) => match.state === "in" || match.singaporeDate === date);
  const upcoming = upcomingResult.status === "fulfilled" && upcomingResult.value.length
    ? upcomingResult.value
    : previous.filter((match) => match.state === "pre");
  const ended = endedResult.status === "fulfilled" && endedResult.value.length
    ? endedResult.value
    : previous.filter((match) => match.state === "post" || match.state === "other");
  if (!live.length && !upcoming.length && !ended.length && (liveResult.status === "rejected" || upcomingResult.status === "rejected" || endedResult.status === "rejected" || betsCoolingDown())) {
    if (previous.length) return previous;
    throw new Error("betsapi board unavailable");
  }
  const merged = new Map<string, Match>();
  for (const match of [...ended, ...upcoming, ...live]) {
    if (inFootballMatchday(match.singaporeDate, match.kickoffTime, date) || (date === today && match.state === "in")) merged.set(match.id, match);
  }
  const collapsed = collapseBetsFixtures([...merged.values()]).map(settleLiveMatch);
  const board = scopeFootballDateList(collapseBetsFixtures(retainTrustedLive(collapsed, previous)), date).map((match) => restoreFutureKickoff(blankFuturePrematch(match))).sort((a, b) => {
    const rank = (match: Match) => (match.state === "in" ? 0 : match.state === "pre" ? 1 : 2);
    const diff = rank(a) - rank(b);
    return diff !== 0 ? diff : a.kickoff.localeCompare(b.kickoff);
  });
  if (board.length) {
    lastBoard.set(boardKey, board);
    persistBetsBoardDisk();
  }
  return board.length ? board : previous;
}

function lineupSide(raw: unknown): { formation: string; players: LineupPlayer[] } {
  const side = asRecord(raw);
  const formation = str(side.formation);
  const read = (rows: unknown, starter: boolean): LineupPlayer[] => asArray(rows).map((item) => {
    const row = asRecord(item);
    const player = asRecord(row.player);
    const imageId = str(player.image_id || row.image_id);
    return {
      name: str(player.name || row.name || row.player_name),
      jersey: str(row.shirtnumber || row.shirt_number || row.shirtNumber || player.shirtnumber),
      starter,
      position: str(row.pos || row.position),
      fp: str(row.fp || row.Fp) || undefined,
      photo: imageId ? `https://assets.b365api.com/images/player/m/${imageId}.png` : undefined,
      id: str(player.id || row.id || row.player_id) || undefined,
      captain: Boolean(row.captain || row.is_captain || player.captain || row.cc === "1" || row.cc === 1),
    };
  }).filter((player) => player.name);
  const starters = side.startinglineup || side.starting_lineup || side.startingLineup || side.lineup || side.startXI;
  const bench = side.substitutes || side.substitute || side.bench || side.subs;
  return {
    formation,
    players: [...read(starters, true), ...read(bench, false)],
  };
}

function lineupFromPayload(payload: Json): MatchDetail["lineups"] {
  const results = asRecord(payload.results);
  const nested = asRecord(results.lineup || results.lineups || payload.lineup);
  const home = lineupSide(results.home || nested.home);
  const away = lineupSide(results.away || nested.away);
  if (!home.players.length && !away.players.length) return undefined;
  return { homeFormation: home.formation, awayFormation: away.formation, home: home.players, away: away.players };
}

function shouldFetchLineup(row: Json, state: MatchState, kickoff: string): boolean {
  if (str(row.has_lineup) === "1" || row.has_lineup === 1 || row.has_lineup === true) return true;
  if (state === "in" || state === "post") return true;
  const kick = Date.parse(kickoff || "");
  return state === "pre" && Number.isFinite(kick) && kick - Date.now() <= 2 * 60 * 60_000;
}

function foldTeamToken(name: string): string {
  return name
    .toLowerCase()
    .replace(/\bu-?\d{2}\b/g, "")
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, "")
    .replace(/(fc|足球俱乐部)$/g, "");
}

function teamNameHits(label: string, names: string[]): boolean {
  const needle = foldTeamToken(label);
  if (needle.length < 2) return false;
  return names.some((name) => {
    const other = foldTeamToken(name);
    if (other.length < 2) return false;
    return needle === other || needle.includes(other) || other.includes(needle);
  });
}

function parenTeamSide(text: string, homeNames: string[], awayNames: string[]): "home" | "away" | "" {
  const labels = [...text.matchAll(/\(([^)]+)\)/g)].map((hit) => hit[1].trim()).filter(Boolean);
  for (const label of labels) {
    if (/^(home|主队)$/i.test(label)) return "home";
    if (/^(away|客队)$/i.test(label)) return "away";
    const home = teamNameHits(label, homeNames);
    const away = teamNameHits(label, awayNames);
    if (home && !away) return "home";
    if (away && !home) return "away";
  }
  return "";
}

function eventMentions(text: string, names: string[]): boolean {
  const blob = text.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, "");
  return names.some((name) => {
    const needle = foldTeamToken(name);
    if (needle.length < 2) return false;
    if (blob.includes(needle)) return true;
    if (needle.length >= 4 && blob.includes(needle.slice(0, Math.max(4, needle.length - 2)))) return true;
    return false;
  });
}

const EVENT_DETAIL = /^(shot|header|penalty|own goal|free kick|volley|tap in|goal|yellow card|red card|substitution|assist)$/i;

function cleanEventPerson(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function foldEventName(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, "");
}

export function usableEventPerson(value: string, teamNames: string[] = []): string {
  const name = cleanEventPerson(value);
  if (!name || name.length < 2) return "";
  if (/[()[\]{}]/.test(name) || /[-–—]/.test(name)) return "";
  if (EVENT_DETAIL.test(name)) return "";
  if (/^(home|away|主队|客队|双方)$/i.test(name)) return "";
  const folded = foldEventName(name);
  if (folded.length < 2) return "";
  if (teamNames.some((team) => {
    const other = foldEventName(team || "");
    return Boolean(other) && (folded === other || (other.length >= 4 && folded.includes(other)));
  })) return "";
  if (!/[A-Za-z\u4e00-\u9fff]/.test(name)) return "";
  return name;
}

export function playersFromEventText(text: string, teamNames: string[]): { player: string; playerOn: string; playerOff: string; assist: string } {
  const empty = { player: "", playerOn: "", playerOff: "", assist: "" };
  const parts = text.split(/\s+-\s+/).map((part) => part.trim()).filter(Boolean);
  const body = parts.filter((part) => !/^\d+(?:\+\d+)?'?$/.test(part) && !/^\d+(?:st|nd|rd|th)\b/i.test(part) && !/goal|card|substitution|换人|进球|黄牌|红牌/i.test(part));
  const assistHit = text.match(/assist(?:ed by)?[:\s-]+([^()]+?)(?:\s+-\s+|$)/i);
  const assist = assistHit ? usableEventPerson(assistHit[1], teamNames) : "";
  const subHit = text.match(/substitution[:\s-]+(.+?)\s+(?:for|on for|replaces|↔|\/)\s+(.+)$/i)
    || text.match(/(.+?)\s+(?:replaces|换下)\s+(.+)$/i);
  if (subHit) {
    const playerOn = usableEventPerson(subHit[1], teamNames);
    const playerOff = usableEventPerson(subHit[2], teamNames);
    if (playerOn || playerOff) {
      return { player: playerOn, playerOn, playerOff, assist: "" };
    }
  }
  for (const part of body) {
    const paren = part.match(/^([^()]+?)\s*\(([^)]+)\)\s*$/);
    if (!paren) continue;
    const player = usableEventPerson(paren[1], teamNames);
    if (player) return { player, playerOn: "", playerOff: "", assist };
  }
  const teamThenPlayer = text.match(/\(([^)]+)\)\s*-\s*([^()]+?)\s*$/);
  if (teamThenPlayer) {
    const player = usableEventPerson(teamThenPlayer[2], teamNames);
    if (player) return { player, playerOn: "", playerOff: "", assist };
  }
  const tail = body[body.length - 1] || "";
  const player = /^\([^)]*\)$/.test(tail) ? "" : usableEventPerson(tail, teamNames);
  if (player) return { player, playerOn: "", playerOff: "", assist };
  return { ...empty, assist };
}

export function eventsFromView(row: Json, homeId: string, awayId: string, homeNames: string[] = [], awayNames: string[] = []): MatchEvent[] {
  const out: MatchEvent[] = [];
  const teamNames = [...homeNames, ...awayNames];
  for (const raw of asArray(row.events)) {
    const item = asRecord(raw);
    const text = str(item.text || item.event || item.name);
    if (!text) continue;
    const lower = text.toLowerCase();
    let type: MatchEvent["type"] = "other";
    if (/own goal|乌龙/.test(lower)) type = "own-goal";
    else if (/penalty|点球/.test(lower) && /goal|score|进/.test(lower)) type = "penalty";
    else if (/goal|进球/.test(lower)) type = "goal";
    else if (/red card|红牌|张红牌/.test(lower)) type = "red";
    else if (/yellow card|黄牌|张黄牌/.test(lower)) type = "yellow";
    else if (/substitut|换人|换下|换上|\bsub\b/.test(lower)) type = "sub";
    else continue;
    const minuteNum = str(item.time_str || item.minute || text.match(/(\d+(?:\+\d+)?)/)?.[1] || "");
    const teamHint = str(item.team || item.home_away);
    const parenSide = parenTeamSide(text, homeNames, awayNames);
    const mentionedHome = eventMentions(text, homeNames);
    const mentionedAway = eventMentions(text, awayNames);
    const hintedAway = teamHint === "away" || teamHint === "2" || num(item.team) === 2 || /\(away\)|\[away\]|客队/i.test(text);
    const hintedHome = teamHint === "home" || teamHint === "1" || num(item.team) === 1 || /\(home\)|\[home\]|主队/i.test(text);
    const side: "home" | "away" | "" = parenSide
      || (mentionedAway && !mentionedHome
        ? "away"
        : mentionedHome && !mentionedAway
          ? "home"
          : hintedAway && !hintedHome
            ? "away"
            : hintedHome && !hintedAway
              ? "home"
              : "");
    const away = side === "away";
    const sideKnown = side !== "";
    const parsed = playersFromEventText(text, teamNames);
    const named = usableEventPerson(str(item.player || item.player_name), teamNames) || parsed.player;
    const unnamed = !named;
    const player = named || (sideKnown ? `${away ? "客队" : "主队"}${type === "yellow" ? "黄牌" : type === "red" ? "红牌" : type === "sub" ? "换人" : "进球"}` : `双方${type === "yellow" ? "黄牌" : type === "red" ? "红牌" : type === "sub" ? "换人" : "进球"}`);
    const subOn = usableEventPerson(str(item.player_in || item.playerOn), teamNames) || parsed.playerOn;
    const subOff = usableEventPerson(str(item.player_out || item.playerOff), teamNames) || parsed.playerOff;
    out.push({
      minute: minuteNum ? `${minuteNum.replace(/'/g, "")}'` : "",
      type,
      teamId: !sideKnown ? "" : away ? awayId : homeId,
      player: type === "sub" ? (subOn || player) : player,
      playerOn: type === "sub" ? (subOn || player) : undefined,
      playerOff: type === "sub" ? subOff : undefined,
      assist: parsed.assist || str(item.assist) || undefined,
      unnamed: unnamed || undefined,
      playerId: unnamed ? "0" : undefined,
      text: type === "goal" ? "进球" : type === "penalty" ? "点球" : type === "own-goal" ? "乌龙" : type === "yellow" ? "黄牌" : type === "red" ? "红牌" : "换人",
      scoring: type === "goal" || type === "penalty" || type === "own-goal",
    });
  }
  return out;
}

export async function loadBetsFootballDetail(id: string, token: string): Promise<MatchDetail> {
  const eventId = id.replace(/^bf-/, "");
  if (!/^\d{1,12}$/.test(eventId)) throw new Error("比赛编号无效");
  const cacheKey = `bf:detail:${eventId}:${token.slice(-6)}`;
  const cached = cacheGet<MatchDetail>(cacheKey);
  if (cached && !detailMissingScoredEvents(cached)) return cached;
  const stale = cacheGetStale<MatchDetail>(cacheKey);
  if ((betsCoolingDown() || !betsBudgetAllows("detail")) && stale) return stale;
  const viewPath = `/v1/event/view?event_id=${encodeURIComponent(eventId)}`;
  let view: Json;
  let zhView: Json | null = null;
  try {
    const [zhResult, enResult] = await Promise.allSettled([
      fetchBets(viewPath, token, true),
      fetchBets(viewPath, token),
    ]);
    zhView = zhResult.status === "fulfilled" ? zhResult.value : null;
    if (enResult.status === "fulfilled") view = enResult.value;
    else if (zhView) view = zhView;
    else throw zhResult.status === "rejected" ? zhResult.reason : new Error("比赛详情暂时无法读取");
  } catch (error) {
    if (stale) return stale;
    throw error;
  }
  const zhRow = asRecord(asArray(zhView?.results)[0] || zhView?.results);
  const englishRow = asRecord(asArray(view.results)[0] || view.results);
  const row = overlayEnglishNames(
    Object.keys(zhRow).length ? [zhRow] : [],
    Object.keys(englishRow).length ? [englishRow] : [],
  )[0] || englishRow || zhRow;
  const match = mapBetsFootball(row);
  if (!match) throw new Error("比赛详情暂时无法读取");
  let lineups: MatchDetail["lineups"];
  if (shouldFetchLineup(row, match.state, match.kickoff)) {
    try {
      const lineupPath = `/v1/event/lineup?event_id=${encodeURIComponent(eventId)}`;
      const lineupJson = await fetchBets(lineupPath, token, true).catch(() => fetchBets(lineupPath, token));
      lineups = lineupFromPayload(lineupJson);
      if (!lineups) {
        const englishLineup = await fetchBets(lineupPath, token).catch(() => null);
        if (englishLineup) lineups = lineupFromPayload(englishLineup);
      }
    } catch {
      lineups = undefined;
    }
  }
  const homeNames = [match.home.name, match.home.nameZh, str(asRecord(row.home).zh_name), str(asRecord(zhRow.home).name), str(asRecord(englishRow.home).name)];
  const awayNames = [match.away.name, match.away.nameZh, str(asRecord(row.away).zh_name), str(asRecord(zhRow.away).name), str(asRecord(englishRow.away).name)];
  const zhEvents = eventsFromView(
    asArray(row.zh_events).length ? { ...row, events: row.zh_events } : row,
    match.home.id,
    match.away.id,
    homeNames,
    awayNames,
  );
  const englishEvents = asArray(englishRow.events).length
    ? eventsFromView(englishRow, match.home.id, match.away.id, homeNames, awayNames)
    : [];
  let events = mergeMatchEvents(zhEvents, englishEvents, match.home.id, match.away.id);
  if (!events.length && !futurePrematch(match)) {
    const historyEvents = await eventsFromHistory(eventId, token, match.home.id, match.away.id, homeNames, awayNames);
    if (historyEvents.length) events = historyEvents;
  }
  const reconciled = reconcileEventSides({
    ...match,
    events: events.length ? events : match.events,
  });
  const detail: MatchDetail = {
    ...blankFuturePrematch(reconciled),
    commentary: [],
    lineups,
  };
  const incomplete = detailMissingScoredEvents(detail);
  cacheSet(cacheKey, detail, incomplete ? 20_000 : match.state === "in" ? DETAIL_LIVE_TTL_MS : DETAIL_PRE_TTL_MS);
  return detail;
}

function detailMissingScoredEvents(detail: Pick<MatchDetail, "state" | "home" | "away" | "events">): boolean {
  if (detail.state === "pre") return false;
  const goals = (detail.home.score ?? 0) + (detail.away.score ?? 0);
  if (goals <= 0) return false;
  return !(detail.events || []).some((event) => event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal");
}

async function eventsFromHistory(
  eventId: string,
  token: string,
  homeId: string,
  awayId: string,
  homeNames: string[],
  awayNames: string[],
): Promise<MatchEvent[]> {
  try {
    const payload = await fetchBets(`/v1/event/history?event_id=${encodeURIComponent(eventId)}&qty=1`, token);
    const results = asRecord(payload.results);
    const rows = [...asArray(results.h2h), ...asArray(results.home), ...asArray(results.away), ...asArray(payload.results)];
    for (const raw of rows) {
      const row = asRecord(raw);
      if (str(row.id) !== eventId && str(row.event_id) !== eventId) continue;
      const events = eventsFromView(row, homeId, awayId, homeNames, awayNames);
      if (events.length) return events;
    }
  } catch {
    /* history is only a fallback when event/view has no incidents */
  }
  return [];
}
