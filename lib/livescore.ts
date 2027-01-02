import { cacheGet, cacheGetStale, cacheSet } from "./cache";
import { loadEspnMatchExtras, photoForName } from "./espn-commentary";
import { colorForLeague } from "./leagues";
import { teamNameZh } from "./teams-zh";
import { rememberTeamNamePair, cachedTeamNameZh, localizeTeamName } from "./zh-names";
import { canonicalLeagueLabel, championsLeagueZh } from "./league-labels";
import { localizeEventLines } from "./event-zh";
import { playerDisplayName } from "./player-zh";
import { mergeMatchEvents, normalizeUnnamedEvent } from "./finish";
import { fixtureSidesMatch, gendersAgree, kickoffWithinMinutes, matchGenderLabels, reserveMarksAgree, reserveSquadMark, teamNamesMatch } from "./fixture-match";
import { holdPrematureLive } from "./live-guard";
import { formatSingaporeDate, inFootballMatchday, shiftSingaporeDate } from "./time";
import type { Match, MatchDetail, MatchEvent, MatchState, MatchStats, PeriodScore, SportId, TeamSide } from "./types";

const HOST = "https://prod-public-api.livescore.com/v1/api/app";
const LOGO = "https://lsm-static-prod.livescore.com/medium";
const UA = "Mozilla/5.0 (compatible; LvyinDingpan/1.0)";
const LIVE_TTL_MS = 3_500;
const DAY_TTL_MS = 60_000;
const LIVE_DAY_TTL_MS = 4_000;
const DETAIL_TTL_MS = 3_500;

type Json = Record<string, unknown>;
type LiveSport = "soccer" | "basketball" | "tennis";

const LOCALE = "zh";
const LIST_KICKOFF = new Map<string, { iso: string; date: string; time: string }>();

const COUNTRY_ZH: Record<string, string> = {
  Egypt: "埃及",
  Turkiye: "土耳其",
  Turkey: "土耳其",
  Azerbaijan: "阿塞拜疆",
  England: "英格兰",
  Portugal: "葡萄牙",
  Italy: "意大利",
  Indonesia: "印尼",
  "Saudi Arabia": "沙特",
  Spain: "西班牙",
  Germany: "德国",
  France: "法国",
  Japan: "日本",
  "South Korea": "韩国",
  China: "中国",
  Netherlands: "荷兰",
  Belgium: "比利时",
  Scotland: "苏格兰",
  Greece: "希腊",
  Brazil: "巴西",
  Argentina: "阿根廷",
  USA: "美国",
  Mexico: "墨西哥",
  Australia: "澳大利亚",
  Albania: "阿尔巴尼亚",
  Algeria: "阿尔及利亚",
  Cameroon: "喀麦隆",
  "Burkina Faso": "布基纳法索",
  India: "印度",
  Norway: "挪威",
  Sweden: "瑞典",
  Denmark: "丹麦",
  Switzerland: "瑞士",
  Austria: "奥地利",
  Poland: "波兰",
  Croatia: "克罗地亚",
  Serbia: "塞尔维亚",
  Ukraine: "乌克兰",
  Russia: "俄罗斯",
  Qatar: "卡塔尔",
  UAE: "阿联酋",
  "United Arab Emirates": "阿联酋",
  Iran: "伊朗",
  Iraq: "伊拉克",
  Morocco: "摩洛哥",
  Tunisia: "突尼斯",
  Nigeria: "尼日利亚",
  Ghana: "加纳",
  "South Africa": "南非",
  Colombia: "哥伦比亚",
  Chile: "智利",
  Uruguay: "乌拉圭",
  Peru: "秘鲁",
  Ecuador: "厄瓜多尔",
  Canada: "加拿大",
  Ireland: "爱尔兰",
  Wales: "威尔士",
  Gabon: "加蓬",
  Jordan: "约旦",
  "Northern Ireland": "北爱尔兰",
  Israel: "以色列",
  Cyprus: "塞浦路斯",
  Romania: "罗马尼亚",
  Bulgaria: "保加利亚",
  Hungary: "匈牙利",
  "Czech Republic": "捷克",
  Slovakia: "斯洛伐克",
  Slovenia: "斯洛文尼亚",
  Finland: "芬兰",
  Iceland: "冰岛",
  Thailand: "泰国",
  Vietnam: "越南",
  Malaysia: "马来西亚",
  Singapore: "新加坡",
  Philippines: "菲律宾",
  Tanzania: "坦桑尼亚",
  Bahrain: "巴林",
  Jamaica: "牙买加",
  Libya: "利比亚",
  Kenya: "肯尼亚",
  Uganda: "乌干达",
  Zambia: "赞比亚",
  Zimbabwe: "津巴布韦",
  Senegal: "塞内加尔",
  Mali: "马里",
  "Ivory Coast": "科特迪瓦",
  "Cote d'Ivoire": "科特迪瓦",
  Angola: "安哥拉",
  Mozambique: "莫桑比克",
  Rwanda: "卢旺达",
  Ethiopia: "埃塞俄比亚",
  Sudan: "苏丹",
  Oman: "阿曼",
  Kuwait: "科威特",
  Lebanon: "黎巴嫩",
  Yemen: "也门",
  Syria: "叙利亚",
  Palestine: "巴勒斯坦",
  Bangladesh: "孟加拉",
  Myanmar: "缅甸",
  Cambodia: "柬埔寨",
  Laos: "老挝",
  "Hong Kong": "中国香港",
  "Chinese Taipei": "中华台北",
  Taiwan: "中华台北",
  "New Zealand": "新西兰",
  "Costa Rica": "哥斯达黎加",
  Honduras: "洪都拉斯",
  Guatemala: "危地马拉",
  Panama: "巴拿马",
  "El Salvador": "萨尔瓦多",
  Paraguay: "巴拉圭",
  Bolivia: "玻利维亚",
  Venezuela: "委内瑞拉",
};

const LEAGUE_RULES: Array<{ country?: RegExp; league: RegExp; zh: string }> = [
  { country: /egypt|埃及/i, league: /premier league/i, zh: "埃及超" },
  { country: /turk|土耳其/i, league: /cup.*qualif|qualif.*cup|杯.*资格/i, zh: "土杯资格赛" },
  { country: /turk|土耳其/i, league: /cup/i, zh: "土杯" },
  { country: /turk|土耳其/i, league: /super lig|süper lig/i, zh: "土超" },
  { country: /azerbaijan|阿塞拜疆/i, league: /premier league/i, zh: "阿塞超" },
  { country: /england|英格兰/i, league: /^premier league$/i, zh: "英超" },
  { league: /england premier league/i, zh: "英超" },
  { country: /england|英格兰/i, league: /championship/i, zh: "英冠" },
  { league: /england championship/i, zh: "英冠" },
  { country: /england|英格兰/i, league: /league 1|league one/i, zh: "英甲" },
  { league: /england league one|england league 1/i, zh: "英甲" },
  { country: /england|英格兰/i, league: /league 2|league two/i, zh: "英乙" },
  { league: /england league two|england league 2/i, zh: "英乙" },
  { country: /belgium|比利时/i, league: /pro league|jupiler|belgian pro/i, zh: "比甲" },
  { league: /belgian pro league/i, zh: "比甲" },
  { country: /scotland|苏格兰/i, league: /premiership/i, zh: "苏超" },
  { country: /australia|澳大利亚/i, league: /a-league men|a league men/i, zh: "澳超" },
  { league: /a-league men|a league men/i, zh: "澳超" },
  { country: /wales|威尔士/i, league: /championship/i, zh: "威冠" },
  { country: /^england$/i, league: /efl trophy|trophy/i, zh: "英锦赛" },
  { country: /^england$/i, league: /fa cup/i, zh: "足总杯" },
  { country: /^england$/i, league: /league cup|carabao/i, zh: "联赛杯" },
  { country: /portugal|葡萄牙/i, league: /primeira|liga portugal(?! 2)/i, zh: "葡超" },
  { country: /portugal|葡萄牙/i, league: /liga portugal 2|segunda/i, zh: "葡甲" },
  { country: /iran|伊朗/i, league: /persian gulf/i, zh: "伊朗超" },
  { country: /iran|伊朗/i, league: /azadegan/i, zh: "伊朗甲" },
  { country: /thailand|泰国/i, league: /thai league|超级/i, zh: "泰超" },
  { country: /wales|威尔士/i, league: /cymru|premier/i, zh: "威超" },
  { country: /cameroon|喀麦隆/i, league: /elite|甲级/i, zh: "喀麦隆甲" },
  { country: /tanzania|坦桑尼亚/i, league: /premier league/i, zh: "坦桑超" },
  { country: /bahrain|巴林/i, league: /division 2|second division|乙/i, zh: "巴林乙" },
  { country: /bahrain|巴林/i, league: /premier|division 1|超/i, zh: "巴林超" },
  { country: /morocco|摩洛哥/i, league: /gnf\s*2|botola 2/i, zh: "摩洛哥甲" },
  { country: /morocco|摩洛哥/i, league: /botola pro|botola|gnf\s*1|gnf/i, zh: "摩洛哥超" },
  { league: /botola pro/i, zh: "摩洛哥超" },
  { country: /oman|阿曼/i, league: /1st division|first division|division 1|阿曼\s*1/i, zh: "阿曼甲" },
  { country: /jamaica|牙买加/i, league: /premier/i, zh: "牙买加超" },
  { country: /algeria|阿尔及利亚/i, league: /ligue 1|甲级/i, zh: "阿尔及甲" },
  { country: /albania|阿尔巴尼亚/i, league: /kategoria|superiore|超级/i, zh: "阿尔巴超" },
  { country: /united arab emirates|^uae$|阿联酋/i, league: /pro league|premier/i, zh: "阿联酋超" },
  { country: /tunisia|突尼斯/i, league: /ligue/i, zh: "突尼斯超" },
  { country: /burkina|布基纳/i, league: /ligue 1/i, zh: "布基纳超" },
  { country: /gabon|加蓬/i, league: /championnat|division 1|冠军/i, zh: "加蓬超" },
  { country: /jordan|约旦/i, league: /pro league|premier/i, zh: "约旦超" },
  { country: /england|英格兰/i, league: /isthmian.*north|north.*isthmian/i, zh: "英依联北" },
  { country: /england|英格兰/i, league: /isthmian/i, zh: "英依联" },
  { country: /italy|意大利/i, league: /super cup|supercoppa|超级杯/i, zh: "意超杯" },
  { country: /italy|意大利/i, league: /serie a/i, zh: "意甲" },
  { country: /italy|意大利/i, league: /serie b/i, zh: "意乙" },
  { country: /indonesia|印度尼西亚/i, league: /super league|liga 1|足球联赛/i, zh: "印尼超" },
  { country: /saudi|沙特/i, league: /super cup|超级杯/i, zh: "沙超杯" },
  { country: /saudi|沙特/i, league: /professional|pro league|premier/i, zh: "沙特联" },
  { country: /scotland|苏格兰/i, league: /championship/i, zh: "苏冠" },
  { country: /scotland|苏格兰/i, league: /league one|league 1/i, zh: "苏甲" },
  { country: /scotland|苏格兰/i, league: /league two|league 2/i, zh: "苏乙" },
  { country: /greece|希腊/i, league: /super league/i, zh: "希超" },
  { country: /south africa|南非/i, league: /premiership|premier/i, zh: "南非超" },
  { country: /morocco|摩洛哥/i, league: /botola/i, zh: "摩洛哥超" },
  { country: /jamaica|牙买加/i, league: /premier league/i, zh: "牙买加超" },
  { country: /libya|利比亚/i, league: /premier league/i, zh: "利比亚超" },
  { country: /spain|西班牙/i, league: /segunda|laliga\s*2|laliga2/i, zh: "西乙" },
  { country: /spain|西班牙/i, league: /laliga|la liga/i, zh: "西甲" },
  { country: /germany|德国/i, league: /bundesliga/i, zh: "德甲" },
  { country: /france|法国/i, league: /ligue 1/i, zh: "法甲" },
  { country: /japan|日本/i, league: /emperor|天皇杯/i, zh: "天皇杯" },
  { country: /japan|日本/i, league: /j1|j-league|j league/i, zh: "日职" },
  { country: /netherlands|荷兰/i, league: /eredivisie/i, zh: "荷甲" },
  { country: /brazil|巴西/i, league: /serie a/i, zh: "巴甲" },
  { country: /argentina|阿根廷/i, league: /liga profesional|primera/i, zh: "阿甲" },
  { country: /usa|美国/i, league: /mls|major league/i, zh: "美职联" },
  { country: /india|印度/i, league: /super league/i, zh: "印超" },
  { country: /china|中国/i, league: /super league/i, zh: "中超" },
  { country: /malaysia|马来西亚/i, league: /super league/i, zh: "马来超" },
  { league: /afc.*champions league elite|champions league elite/i, zh: "亚冠精英" },
  { league: /afc.*champions league two|champions league two/i, zh: "亚冠二级" },
  { league: /afc.*champions league/i, zh: "亚冠" },
  { league: /caf.*champions league/i, zh: "非冠" },
  { league: /concacaf.*champions/i, zh: "中北美冠" },
  { league: /champions league/i, zh: "欧冠" },
  { league: /europa league/i, zh: "欧联" },
  { league: /conference league/i, zh: "欧协联" },
  { league: /friendly/i, zh: "友谊赛" },
];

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

async function fetchJson(url: string): Promise<Json> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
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

async function cachedJson(key: string, url: string, ttlMs: number): Promise<Json> {
  const fresh = cacheGet<Json>(key);
  if (fresh) return fresh;
  try {
    const json = await fetchJson(url);
    cacheSet(key, json, ttlMs);
    return json;
  } catch (error) {
    const stale = cacheGetStale<Json>(key);
    if (stale) return stale;
    throw error;
  }
}

function digits(value: unknown): string {
  const raw = str(value).replace(/\D/g, "");
  return raw.length >= 12 ? raw.padStart(14, "0").slice(0, 14) : "";
}

function kickoffFromListEsd(value: unknown): { iso: string; date: string; time: string } {
  const stamp = digits(value);
  if (!stamp) return { iso: "", date: "", time: "--:--" };
  const date = `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}`;
  const time = `${stamp.slice(8, 10)}:${stamp.slice(10, 12)}`;
  const parsed = new Date(`${date}T${time}:${stamp.slice(12, 14)}+08:00`);
  return { iso: Number.isNaN(parsed.getTime()) ? `${date}T${time}:00+08:00` : parsed.toISOString(), date, time };
}

/** `/info/soccer/` and `/scoreboard/soccer/` Esd is UTC, unlike the UTC+8 list/live feed. */
function kickoffFromUtcEsd(value: unknown): { iso: string; date: string; time: string } {
  const stamp = digits(value);
  if (!stamp) return { iso: "", date: "", time: "--:--" };
  const isoUtc = `${stamp.slice(0, 4)}-${stamp.slice(4, 6)}-${stamp.slice(6, 8)}T${stamp.slice(8, 10)}:${stamp.slice(10, 12)}:${stamp.slice(12, 14)}Z`;
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) return { iso: "", date: "", time: "--:--" };
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Singapore",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value || "";
  return {
    iso: date.toISOString(),
    date: `${pick("year")}-${pick("month")}-${pick("day")}`,
    time: `${pick("hour")}:${pick("minute")}`,
  };
}

const COUNTRY_SHORT: Record<string, string> = {
  埃及: "埃及",
  Egypt: "埃及",
  土耳其: "土",
  Turkiye: "土",
  Turkey: "土",
  阿塞拜疆: "阿塞",
  Azerbaijan: "阿塞",
  葡萄牙: "葡",
  Portugal: "葡",
  意大利: "意",
  Italy: "意",
  英格兰: "英",
  England: "英",
  沙特阿拉伯: "沙特",
  "Saudi Arabia": "沙特",
  南非: "南非",
  "South Africa": "南非",
  印度尼西亚: "印尼",
  Indonesia: "印尼",
  美国: "美",
  USA: "美",
  日本: "日",
  Japan: "日",
  韩国: "韩",
  "South Korea": "韩",
  中国: "中",
  China: "中",
  西班牙: "西",
  Spain: "西",
  德国: "德",
  Germany: "德",
  法国: "法",
  France: "法",
  荷兰: "荷",
  Netherlands: "荷",
  比利时: "比",
  Belgium: "比",
  苏格兰: "苏",
  Scotland: "苏",
  希腊: "希腊",
  Greece: "希腊",
  巴西: "巴",
  Brazil: "巴",
  阿根廷: "阿",
  Argentina: "阿",
  墨西哥: "墨",
  Mexico: "墨",
  澳大利亚: "澳",
  Australia: "澳",
  泰国: "泰",
  Thailand: "泰",
  马来西亚: "马来",
  Malaysia: "马来",
  伊朗: "伊朗",
  Iran: "伊朗",
  威尔士: "威",
  Wales: "威",
  阿联酋: "阿联酋",
  UAE: "阿联酋",
  "United Arab Emirates": "阿联酋",
  突尼斯: "突尼斯",
  Tunisia: "突尼斯",
  阿尔及利亚: "阿尔及",
  Algeria: "阿尔及",
  阿尔巴尼亚: "阿尔巴",
  Albania: "阿尔巴",
  喀麦隆: "喀麦隆",
  Cameroon: "喀麦隆",
  加蓬: "加蓬",
  Gabon: "加蓬",
  布基纳法索: "布基纳",
  "Burkina Faso": "布基纳",
  约旦: "约旦",
  Jordan: "约旦",
  捷克共和国: "捷克",
  捷克: "捷克",
  "Czech Republic": "捷克",
  波兰: "波兰",
  Poland: "波兰",
  塞尔维亚: "塞尔维亚",
  Serbia: "塞尔维亚",
  斯洛伐克: "斯洛伐克",
  Slovakia: "斯洛伐克",
  菲律宾: "菲",
  Philippines: "菲",
  印度: "印",
  India: "印",
  坦桑尼亚: "坦桑",
  Tanzania: "坦桑",
  巴林: "巴林",
  Bahrain: "巴林",
  牙买加: "牙买加",
  Jamaica: "牙买加",
  利比亚: "利比亚",
  Libya: "利比亚",
  摩洛哥: "摩洛哥",
  Morocco: "摩洛哥",
  肯尼亚: "肯尼亚",
  Kenya: "肯尼亚",
};

function hasHan(value: string): boolean {
  return /[\u4e00-\u9fff]/.test(value);
}

function countryShort(country: string): string {
  if (COUNTRY_SHORT[country]) return COUNTRY_SHORT[country];
  if (COUNTRY_ZH[country]) return COUNTRY_SHORT[COUNTRY_ZH[country]] || COUNTRY_ZH[country];
  if (hasHan(country)) return country.replace(/共和国$/, "").replace(/足球联赛$/, "");
  return "";
}

function countryMatches(country: string, pattern: RegExp): boolean {
  const zh = COUNTRY_ZH[country] || country;
  return pattern.test(country) || pattern.test(zh);
}

function basketGroupSuffix(league: string): string {
  const hit = league.match(/(?:grp\.?|group)\s*([a-h])/i);
  return hit ? ` ${hit[1].toUpperCase()}组` : "";
}

export function leagueNameZh(country: string, league: string, sport: SportId): string {
  const blob = `${country} ${league}`;
  if (sport === "football") {
    const continental = championsLeagueZh(blob);
    if (continental) return continental;
    const labeled = canonicalLeagueLabel(blob);
    if (labeled) return labeled;
  }
  if (sport === "basketball") {
    if (/nba|美职篮/i.test(blob)) return "美职篮";
    if (/ABA League|亚得里亚/i.test(blob)) return "亚海联";
    if (countryMatches(country, /哈萨克斯坦|kazakhstan/i)) return "哈萨克篮";
    if (countryMatches(country, /大不列颠|英国|britain|england/i) || /\bSLB\b/i.test(league)) return "英篮超";
    if (countryMatches(country, /奥地利|austria/i)) return "奥篮超";
    if (countryMatches(country, /立陶宛|lithuania/i) || /\bLKL\b/i.test(league)) return "立陶甲";
    if (countryMatches(country, /芬兰|finland/i) || /Korisliiga/i.test(league)) return "芬篮甲";
    if (countryMatches(country, /日本|japan/i) || /B\.?\s*League/i.test(league)) return "日篮B1";
    if (countryMatches(country, /土耳其|turkey/i) || /\bBSL\b/i.test(league)) return "土篮超";
    if (countryMatches(country, /德国|germany/i) || /\bBBL\b/i.test(league)) return "德篮甲";
    if (countryMatches(country, /意大利|italy/i) && /serie a2/i.test(league)) return "意篮乙";
    if (countryMatches(country, /意大利|italy/i) && /serie a|意甲/i.test(league)) return "意篮甲";
    if (/Primera FEB/i.test(league)) return "西篮乙";
    if (countryMatches(country, /西班牙|spain/i) && /acb|endesa|primera/i.test(league)) return "西篮甲";
    if (/ncaa|ncaab|美大学/i.test(blob)) return "美大学";
    if (/bnxt/i.test(blob)) return "比荷联";
    if (countryMatches(country, /匈牙利|hungary/i) && /nbi/i.test(league)) return "匈篮甲";
    if (countryMatches(country, /意大利|italy/i) && /serie a2/i.test(league)) return "意篮乙";
    if (/wkbl/i.test(league)) return "韩女篮";
    if (countryMatches(country, /韩国|korea/i) && /\bkbl\b/i.test(league)) return "韩篮甲";
    if (countryMatches(country, /巴西|brazil/i) && /\bnbb\b/i.test(league)) return "巴篮甲";
    if (/euroleague|欧洲篮球联赛|欧篮联/i.test(blob)) return "欧篮联";
    if (/eurocup|欧洲杯篮球赛|欧协杯/i.test(blob)) return `欧协杯${basketGroupSuffix(league)}`;
    if (/fiba europe cup|europe cup|fiba欧洲杯/i.test(blob) || /fiba|欧洲杯$/i.test(country)) return `FIBA欧洲杯${basketGroupSuffix(league)}`;
    if (/^欧冠$/.test(country) || /champions league|篮球欧冠|篮冠联/i.test(blob) || (/grp\.?\s*[a-h]|group\s*[a-h]/i.test(league) && /欧冠|champions/i.test(blob))) return `篮冠联${basketGroupSuffix(league)}`;
    if (/\bcba\b|中职篮/i.test(blob)) return "中职篮";
    if (/拉脱维亚|latvia-estonian|latvian-estonian/i.test(blob)) return "拉爱联";
    if (countryMatches(country, /阿根廷|argentina/i) || /^lnb$/i.test(league)) return "阿篮联";
    if (countryMatches(country, /澳大利亚|australia/i) && /nbl/i.test(league)) return "澳职篮";
    if (countryMatches(country, /巴西|brazil/i) && /nbb/i.test(league)) return "巴篮甲";
    if (countryMatches(country, /捷克|czech/i)) return "捷篮甲";
    if (/elite 2/i.test(league) || (countryMatches(country, /法国|france/i) && /elite 2/i.test(league))) return "法篮乙";
    if (countryMatches(country, /法国|france/i) && /pro a/i.test(league)) return "法篮甲";
    if (/elite league/i.test(league)) return "希篮乙";
    if (countryMatches(country, /希腊|greece/i)) return "希腊篮超";
    if (/governors cup/i.test(league)) return /playoff|季后/i.test(league) ? "菲篮杯季后赛" : "菲篮杯";
    if (countryMatches(country, /菲律宾|philippine/i)) return "菲杯";
    if (/basket liga/i.test(league)) return "波篮甲";
    if (countryMatches(country, /波兰|poland/i)) return "波兰篮甲";
    if (countryMatches(country, /塞尔维亚|serbia/i) && /a league|a1|甲/i.test(league)) return "塞篮甲";
    if (countryMatches(country, /塞尔维亚|serbia/i)) return "塞篮甲";
    if (countryMatches(country, /斯洛伐克|slovak/i)) return "斯洛伐克篮超";
    if (/kbl/i.test(league)) return "韩篮甲";
  }
  if (sport === "tennis") {
    if (hasHan(country) && !/[A-Za-z]{3,}/.test(country)) {
      if (hasHan(league) && !/[A-Za-z]{3,}/.test(league)) return league.length <= 8 ? league : country;
      return country;
    }
    return hasHan(league) ? league : "网球";
  }

  for (const rule of LEAGUE_RULES) {
    if (rule.country && !countryMatches(country, rule.country) && !rule.country.test(country)) continue;
    if (rule.league.test(league)) {
      if (rule.zh === "利比亚超") {
        const group = league.match(/(?:grp\.?|group)\s*([ab])/i);
        return group ? `利比亚超 ${group[1].toUpperCase()}组` : "利比亚超";
      }
      return rule.zh;
    }
  }
  if ((/^league one$/i.test(league.trim()) || /^league 1$/i.test(league.trim())) && (!country || countryMatches(country, /英格兰|england/i))) return "英甲";
  if (/england premier league/i.test(`${country} ${league}`) && !/northern premier|southern premier/i.test(league)) return "英超";
  if (/^premier league$/i.test(league.trim()) && (!country || countryMatches(country, /英格兰|england/i))) return "英超";
  if (/england championship/i.test(`${country} ${league}`)) return "英冠";
  if (/^championship$/i.test(league.trim()) && (!country || countryMatches(country, /英格兰|england/i))) return "英冠";
  if (/^league two$/i.test(league.trim()) || /^league 2$/i.test(league.trim())) {
    if (!country || countryMatches(country, /英格兰|england/i)) return "英乙";
  }
  if (/belgian pro league/i.test(league) || (countryMatches(country, /比利时|belgium/i) && /pro league/i.test(league))) return "比甲";
  if (/a-league men|a league men/i.test(league)) return "澳超";
  if (/^premiership$/i.test(league.trim()) && countryMatches(country, /苏格兰|scotland/i)) return "苏超";
  if (/^serie b$/i.test(league.trim()) && (!country || countryMatches(country, /意大利|italy/i))) return "意乙";
  if (/^liga portugal$/i.test(league.trim()) || /liga portugal(?!\s*2)/i.test(league)) return "葡超";
  if (/botola pro/i.test(league)) return "摩洛哥超";
  if (countryMatches(country, /英格兰|england/i) && /联赛冠军杯|efl trophy|trophy/i.test(league)) return "英锦赛";
  if (countryMatches(country, /意大利|italy/i) && /超级杯|super cup|supercoppa/i.test(league)) return "意超杯";
  if (countryMatches(country, /日本|japan/i) && /天皇杯|emperor/i.test(league)) return "天皇杯";
  if (countryMatches(country, /印度尼西亚|indonesia/i) && /联赛|league|liga/i.test(league)) return "印尼超";
  if (countryMatches(country, /泰国|thailand/i) && /超级|super|thai league/i.test(league)) return "泰超";
  if (countryMatches(country, /希腊|greece/i) && /杯|cup/i.test(league)) return "希腊杯";
  if (countryMatches(country, /土耳其|turk/i) && /cup|杯/i.test(league)) return /qualif|资格/i.test(league) ? "土杯资格赛" : "土杯";
  if (countryMatches(country, /墨西哥|mexico/i) && /femenil|女/i.test(league)) return /playoff|季后/i.test(league) ? "墨女超季后赛" : "墨女超";
  if (countryMatches(country, /伊朗|iran/i) && /persian gulf/i.test(league)) return "伊朗超";
  if (countryMatches(country, /伊朗|iran/i) && /azadegan/i.test(league)) return "伊朗甲";
  if (countryMatches(country, /葡萄牙|portugal/i) && /liga portugal 2/i.test(league)) return "葡甲";
  if (countryMatches(country, /阿联酋|united arab emirates|uae/i) && /pro league/i.test(league)) return "阿联酋超";
  if (countryMatches(country, /约旦|jordan/i) && /pro league/i.test(league)) return "约旦超";
  if (countryMatches(country, /马来西亚|malaysia/i) && /super league/i.test(league)) return "马来超";
  if (countryMatches(country, /埃及|egypt/i) && /premier league/i.test(league) && /women|woman|ladies|女/i.test(league)) return "埃及女超";
  if (countryMatches(country, /埃及|egypt/i) && /division\s*2|2nd division|second division/i.test(league)) return "埃及乙";
  if (countryMatches(country, /埃及|egypt/i) && /division\s*1|1st division|premier league/i.test(league)) return "埃及超";
  if (countryMatches(country, /突尼斯|tunisia/i) && /league\s*1|ligue\s*1|ligue\s*i/i.test(league)) return "突尼斯超";
  if (countryMatches(country, /阿曼|oman/i) && /professional league|oman league/i.test(league)) return "阿曼超";
  if (countryMatches(country, /约旦|jordan/i) && /^(?:pro league|league)$/i.test(league.trim())) return "约旦超";
  if (countryMatches(country, /威尔士|wales/i) && /premier league/i.test(league)) return "威超";
  if (countryMatches(country, /布基纳|burkina/i) && /ligue 1/i.test(league)) return "布基纳超";
  if (countryMatches(country, /突尼斯|tunisia/i) && /ligue i|ligue 1/i.test(league)) return "突尼斯超";
  if (countryMatches(country, /英格兰|england/i) && /isthmian/i.test(league)) return /north|北/i.test(league) ? "英依联北" : "英依联";
  if (/national league north|非职业联赛北部/i.test(`${country} ${league}`)) return "英议北";
  if (/national league south|非职业联赛南部/i.test(`${country} ${league}`)) return "英议南";
  if (/national league/i.test(league) && countryMatches(country, /卢旺达|rwanda/i)) return "卢旺达超";
  if (/national league/i.test(league) && countryMatches(country, /英格兰|england/i)) return "英议联";
  if (/southern league|southern premier/i.test(league)) return "英南超";
  if (/senior shield|高级组银/i.test(`${country} ${league}`)) return "港银牌";
  if (/mulan|木兰/i.test(`${country} ${league}`)) return "木兰女联";
  if (/u-?19/i.test(league) && countryMatches(country, /土耳其|turkey/i)) return "土U19";
  if (countryMatches(country, /越南|vietnam/i) && /cup|杯/i.test(league)) return "越南杯";
  if (countryMatches(country, /越南|vietnam/i) && /v-?league\s*2|league 2/i.test(league)) return "越南甲";
  if (countryMatches(country, /越南|vietnam/i) && /v-?league|league/i.test(league)) return "越南超";
  if (countryMatches(country, /南非|south africa/i)) return "南非超";

  const short = countryShort(country);
  if (hasHan(league) && !/[A-Za-z]{3,}/.test(league)) {
    if (/超级杯/.test(league)) return `${short || ""}超杯` || league;
    if (/杯/.test(league)) return league.length <= 6 ? league : `${short}杯`;
    if (/甲级/.test(league)) return `${short}甲`;
    if (/乙级/.test(league)) return `${short}乙`;
    if (/超级联赛|足球联赛|冠军全国/.test(league)) return `${short}超`;
    if (league.length <= 6) return league;
  }

  if (/women|woman|ladies|female|女足|女子/i.test(`${league} ${country}`)) {
    const womenShort = short || countryShort(country);
    if (womenShort) return `${womenShort}女足`.slice(0, 8);
  }
  if (/academy|youth academy|青训/i.test(league)) {
    const academyShort = short || countryShort(country);
    if (academyShort) return `${academyShort}青训`.slice(0, 8);
  }
  if (short && /super cup|supercoppa|超级杯/i.test(league)) return `${short}超级杯`.slice(0, 8);
  if (short && /cup|杯/i.test(league)) return /qualif|资格/i.test(league) ? `${short}杯资格` : `${short}杯`;
  if (short && /league one|league 1|division 1|1st division|甲级/i.test(league) && !/ligue 1/i.test(league)) return `${short}甲`;
  if (short && /league two|league 2|division 2|乙级/i.test(league)) return `${short}乙`;
  if (short && /northern premier|southern premier/i.test(league)) return `${short}地区超`;
  if (short && /championship/i.test(league)) return `${short}冠`;
  if (short && /premier league|premiership|super league|pro league|primeira|liga portugal(?! 2)|liga 1|ligue 1|ligue i|division 1|超级/i.test(league)) return `${short}超`;
  if (short) return /(?:联赛|杯|超|甲|乙|赛)$/.test(short) ? short : `${short}赛`;
  if (hasHan(country) && !/[A-Za-z]{3,}/.test(`${country}${league}`)) return country;
  return sport === "basketball" ? "篮球" : "足球";
}

const INTERRUPTED_EPS = /^(int\.?|aband\.?|susp\.?)|中断|腰斩|暂停/i;

function interruptedLabel(eps: string, epr: number | null): string {
  if (/aband|腰斩/i.test(eps)) return "腰斩";
  if (/susp|暂停/i.test(eps)) return "暂停";
  if (/int\.?|中断/i.test(eps) || epr === 6) return "中断";
  return "";
}

function liveMinuteNumber(eps: string): number {
  const match = String(eps || "").match(/(\d+)(?:\+(\d+))?/);
  if (!match) return 0;
  return Number(match[1]);
}

function isStoppageClock(eps: string): boolean {
  return /^\d+\+\d+/.test(String(eps || "").trim());
}

function mapState(epr: number | null, eps: string): MatchState {
  if (epr === 3 || /canc\.?|取消/i.test(eps)) return "other";
  if (/postp|延期/i.test(eps)) return "other";
  if (INTERRUPTED_EPS.test(eps) || epr === 6) return "other";
  if (epr === 2) return "post";
  if (epr === 1) return "in";
  if (epr === 0) return "pre";
  if (/^(FT|AET|AP)$/i.test(eps)) return "post";
  if (/^(Pen|P)$/i.test(eps)) return "in";
  if (/^\d/.test(eps) || eps === "HT" || /^(OT|ET|\d?OT)$/i.test(eps) || /Q[1-4]|OT|ET/i.test(eps)) return "in";
  return "pre";
}

function readBasketClock(text: string): string {
  const src = String(text || "").trim();
  if (!src) return "";
  const mmss = src.match(/(\d{1,2}):(\d{2})/);
  if (mmss) return `${mmss[1].padStart(2, "0")}:${mmss[2]}`;
  const tenths = src.match(/(?:^|[^\d.])(\d{1,2})\.(\d)(?:[^\d]|$)/) || src.match(/^(\d{1,2})\.(\d)$/);
  if (!tenths) return "";
  const seconds = Number(tenths[1]);
  if (!Number.isFinite(seconds) || seconds >= 60) return "";
  return `00:${String(seconds).padStart(2, "0")}`;
}

function padBasketClock(clock: string): string {
  return readBasketClock(clock) || clock.trim();
}

export function basketballEspnClock(period: number, displayClock: string, detail = ""): string {
  const clock = readBasketClock(displayClock) || readBasketClock(detail);
  const hasClock = Boolean(clock);
  if (/half|中场/i.test(`${detail} ${displayClock}`) && !hasClock) return "中场";
  if (period >= 5) return hasClock ? `加时 ${clock}` : "加时";
  if (period >= 1 && period <= 4) return hasClock ? `第${period}节 ${clock}` : basketballStatusZh(detail || displayClock) || `第${period}节`;
  return basketballStatusZh(detail || displayClock);
}

export function basketballStatusZh(detail: string | null | undefined): string {
  const text = String(detail ?? "").trim();
  if (!text || /^(NS|未开)$/i.test(text)) return "进行中";
  if (/^(HT|中场|half)/i.test(text) || /half/i.test(text)) return "中场";
  if (/^(FT|完场)$/i.test(text)) return "完场";
  const quarter = text.match(/^([1-4])Q$/i);
  if (quarter) return `第${quarter[1]}节`;
  if (/^OT/i.test(text) || /加时/.test(text)) {
    const otClock = text.match(/(\d{1,2}:\d{2})/);
    return otClock ? `加时 ${padBasketClock(otClock[1])}` : "加时";
  }
  const clockFirst = text.match(/(\d{1,2}:\d{2}|\d{1,2}\.\d)\s*[-–]\s*([1-4])(?:st|nd|rd|th)?/i);
  if (clockFirst) return `第${clockFirst[2]}节 ${padBasketClock(clockFirst[1])}`;
  const periodFirst = text.match(/([1-4])(?:st|nd|rd|th)\s*(?:quarter|period)?\s*(\d{1,2}:\d{2}|\d{1,2}\.\d)?/i);
  if (periodFirst) return periodFirst[2] ? `第${periodFirst[1]}节 ${padBasketClock(periodFirst[2])}` : `第${periodFirst[1]}节`;
  const zh = text.match(/第([1-4])节(?:\s*(\d{1,2}:\d{2}|\d{1,2}\.\d))?/);
  if (zh) return zh[2] ? `第${zh[1]}节 ${padBasketClock(zh[2])}` : `第${zh[1]}节`;
  return text;
}

function basketballPeriodOf(event: Json, eps: string): number {
  if (num(event.Tr1OT) != null || num(event.Tr2OT) != null || /^OT/i.test(eps) || /加时/.test(eps)) return 5;
  const label = basketballStatusZh(eps);
  const quarter = label.match(/第([1-4])节/);
  if (quarter) return Number(quarter[1]);
  for (const period of [4, 3, 2, 1]) {
    if (num(event[`Tr1Q${period}`]) != null || num(event[`Tr2Q${period}`]) != null) return period;
  }
  return 0;
}

function basketballLiveLabel(event: Json, eps: string): string {
  const fromEps = eps && !/^(NS|FT)$/i.test(eps) ? basketballStatusZh(eps) : "";
  if (fromEps && fromEps !== "进行中") return fromEps;
  if (num(event.Tr1OT) != null || num(event.Tr2OT) != null) return "加时";
  for (const quarter of [4, 3, 2, 1]) {
    if (num(event[`Tr1Q${quarter}`]) != null || num(event[`Tr2Q${quarter}`]) != null) return `第${quarter}节`;
  }
  return fromEps || "进行中";
}

function statusText(state: MatchState, eps: string, sport: SportId, epr: number | null = null, extraTime = false): string {
  if (epr === 3 || /canc\.?|取消/i.test(eps) || state === "other" && /canc/i.test(eps)) return "已取消";
  if (/postp/i.test(eps)) return "延期";
  const stopped = interruptedLabel(eps, epr);
  if (stopped) return stopped;
  if (eps === "HT") return "中场";
  if (state === "post" && (/^(OT|AET)$/i.test(eps) || /加时/.test(eps))) return "加时完";
  if (/^AP$/i.test(eps) || (state === "post" && /点球/.test(eps))) return "点球完";
  if (state === "pre") return "未开";
  if (state === "post") return "完场";
  if (state === "in") {
    if (sport === "basketball") return basketballStatusZh(eps);
    if (/^(Pen|P)$/i.test(eps) || /点球/.test(eps)) return "点球";
    if (extraTime) {
      const clock = (eps || "").replace(/'/g, "").trim();
      return clock ? `加时 ${clock}'` : "加时";
    }
    return eps || "进行中";
  }
  return "已取消";
}

function womenAmericaName(name: string, nameZh: string, league: string, country: string): string {
  const blob = `${league} ${country}`;
  if (!/femenil|women|女子|女足|女超|liga mx f/i.test(blob)) return nameZh;
  if (/america|américa|美洲/i.test(`${name} ${nameZh}`)) return "墨西哥美洲女足";
  return nameZh;
}

function liveScoreEnglishName(localized: string, englishRaw: string): string {
  const english = englishRaw || localized;
  if (!englishRaw || !localized || hasHan(localized) || hasHan(englishRaw)) return english;
  if (teamNamesMatch(localized, englishRaw, true)) return englishRaw;
  return localized;
}

function teamFrom(raw: unknown, score: number | null, league = "", country = ""): TeamSide {
  const team = asRecord(asArray(raw)[0] || raw);
  const localized = str(team.Nm) || "待定";
  const english = liveScoreEnglishName(localized, str(team.NmEn));
  const mapped = localizeTeamName(english, hasHan(localized) ? localized : "") || cachedTeamNameZh(english) || teamNameZh(hasHan(localized) ? localized : english);
  if (english && hasHan(mapped)) rememberTeamNamePair(english, mapped);
  const nameZh = womenAmericaName(english || localized, mapped, league, country);
  const img = str(team.Img ?? team.ImgUrl ?? team.image).trim();
  const teamId = str(team.ID);
  // LiveScore 偶发给出会 404 的 teambadge 路径；马哈拉的真实队徽在 enet/{id}.png。
  const logoPath = img === "teambadge/ghazl-al-mehalla.png" && teamId === "102108" ? "enet/102108.png" : img;
  const logo = logoPath && !/^(null|undefined|none|n\/a|0)$/i.test(logoPath) ? `${LOGO}/${logoPath.replace(/^\/+/, "")}` : "";
  return {
    id: str(team.ID) || english,
    name: english,
    nameZh,
    shortName: str(team.Abr) || nameZh,
    abbr: str(team.Abr) || english.slice(0, 3).toUpperCase(),
    logo: /^https:\/\//.test(logo) ? logo : "",
    score,
    corners: null,
    yellow: 0,
    red: 0,
    rank: null,
  };
}

function periodsFrom(event: Json): PeriodScore[] {
  const labels = [
    ["Q1", "Tr1Q1", "Tr2Q1"],
    ["Q2", "Tr1Q2", "Tr2Q2"],
    ["Q3", "Tr1Q3", "Tr2Q3"],
    ["Q4", "Tr1Q4", "Tr2Q4"],
    ["OT", "Tr1OT", "Tr2OT"],
  ] as const;
  return labels
    .map(([label, homeKey, awayKey]) => ({
      label,
      home: num(event[homeKey]),
      away: num(event[awayKey]),
    }))
    .filter((row) => row.home != null || row.away != null);
}

function mapEvent(stage: Json, event: Json, sport: SportId, kickoffMode: "list" | "utc"): Match | null {
  const eid = str(event.Eid);
  if (!eid) return null;
  const country = str(stage.Cnm);
  const league = str(stage.Snm) || str(stage.Ccd) || country;
  const eps = str(event.Eps);
  const state = mapState(num(event.Epr), eps);
  const kickoff = kickoffMode === "utc" ? kickoffFromUtcEsd(event.Esd) : kickoffFromListEsd(event.Esd);
  if (kickoffMode === "list" && eid && kickoff.iso) {
    LIST_KICKOFF.set(`${sport}:${eid}`, kickoff);
  }
  const epr = num(event.Epr);
  const interrupted = state === "other" && Boolean(interruptedLabel(eps, epr));
  const cancelled = state === "other" && !interrupted && (epr === 3 || /canc\.?|取消|postp|延期/i.test(eps));
  const missingScore = num(event.Tr1) == null || num(event.Tr2) == null;
  const homeScore = state === "pre" || cancelled || (state === "other" && !interrupted && missingScore) ? null : num(event.Tr1);
  const awayScore = state === "pre" || cancelled || (state === "other" && !interrupted && missingScore) ? null : num(event.Tr2);
  const extraTimeLive = state === "in" && sport !== "basketball" && sport !== "tennis" && !isStoppageClock(eps) && (
    liveMinuteNumber(eps) > 90 || num(event.Tr1ET) != null || num(event.Tr2ET) != null
  );
  const liveMinute = liveMinuteNumber(eps) + Number((String(eps).match(/\+(\d+)/) || [])[1] || 0);
  const zh = leagueNameZh(country, league, sport);
  const leagueId = `ls:${country}:${league}`;
  return holdPrematureLive({
    id: sport === "basketball" ? `lsb-${eid}` : sport === "tennis" ? `lst-${eid}` : `ls-${eid}`,
    sport,
    leagueId,
    leagueSlug: leagueId,
    leagueName: `${country} - ${league}`.replace(/^ - | - $/g, ""),
    leagueNameZh: zh,
    leagueColor: colorForLeague(leagueId),
    kickoff: kickoff.iso,
    kickoffTime: kickoff.time,
    singaporeDate: kickoff.date,
    state,
    statusText: sport === "basketball" && state === "in" ? basketballLiveLabel(event, eps) : statusText(state, eps, sport, epr, extraTimeLive),
    minute: state === "in" ? (sport === "basketball" ? basketballLiveLabel(event, eps) : eps) : "",
    clockSeconds: null,
    clockSyncedAt: state === "in" ? Date.now() : null,
    timerRunning: state === "in" && eps !== "HT",
    period: sport === "basketball" ? basketballPeriodOf(event, eps) : /^(Pen|P)$/i.test(eps) ? 5 : extraTimeLive ? (liveMinute > 105 ? 4 : 3) : state === "in" && /^\d/.test(eps) ? (Number.parseInt(eps, 10) > 45 ? 2 : 1) : 0,
    home: teamFrom(event.T1, homeScore, league, country),
    away: teamFrom(event.T2, awayScore, league, country),
    htHome: num(event.Trh1),
    htAway: num(event.Trh2),
    finishKind: /^AP$/i.test(eps) ? "ap" : /^AET$/i.test(eps) ? "aet" : undefined,
    regularHome: num(event.Tr1OR),
    regularAway: num(event.Tr2OR),
    extraHome: num(event.Tr1ET),
    extraAway: num(event.Tr2ET),
    penaltyHome: num(event.Trp1),
    penaltyAway: num(event.Trp2),
    venue: str(asRecord(event.Venue).Vnm),
    venueCity: str(asRecord(event.Venue).Vcy) || undefined,
    events: [],
    stats: null,
    referenceLine: null,
    periods: sport === "basketball" ? periodsFrom(event) : undefined,
    compId: str(stage.CompId) || undefined,
    stageCcd: str(stage.Ccd) || undefined,
    stageScd: str(stage.Scd) || undefined,
  });
}

function flattenStages(payload: Json, sport: SportId): Match[] {
  const matches: Match[] = [];
  for (const rawStage of asArray(payload.Stages)) {
    const stage = asRecord(rawStage);
    for (const rawEvent of asArray(stage.Events)) {
      const match = mapEvent(stage, asRecord(rawEvent), sport, "list");
      if (match) matches.push(match);
    }
  }
  return matches;
}

function overlayLiveScore(base: Match, live: Match): Match {
  const liveExit = live.state === "post" || /取消|延期|腰斩|中断/.test(live.statusText || "");
  const keepBaseLive = base.state === "in" && live.state !== "in" && !liveExit;
  const state = keepBaseLive ? "in" : live.state;
  return {
    ...base,
    state,
    minute: keepBaseLive ? (base.minute || live.minute) : (live.minute || base.minute),
    statusText: keepBaseLive ? (base.statusText || live.statusText) : (live.statusText || base.statusText),
    clockSeconds: live.clockSeconds ?? base.clockSeconds,
    clockSyncedAt: live.clockSyncedAt ?? base.clockSyncedAt,
    timerRunning: keepBaseLive ? (base.timerRunning ?? live.timerRunning) : (live.timerRunning ?? base.timerRunning),
    period: live.period || base.period,
    htHome: live.htHome ?? base.htHome,
    htAway: live.htAway ?? base.htAway,
    home: { ...base.home, score: live.home.score ?? base.home.score },
    away: { ...base.away, score: live.away.score ?? base.away.score },
    penaltyHome: live.penaltyHome ?? base.penaltyHome,
    penaltyAway: live.penaltyAway ?? base.penaltyAway,
    penaltyKicks: live.penaltyKicks ?? base.penaltyKicks,
    finishKind: live.finishKind || base.finishKind,
  };
}

/** 日期接口偶发提前给出滚球分钟；未进 live 列表且离开球还早时，保持未开赛。 */
export function keepUnstartedUntilLive(match: Match, liveIds: Set<string> | null, now = Date.now()): Match {
  if (!liveIds || liveIds.has(match.id) || match.state !== "in") return match;
  const kickoff = Date.parse(match.kickoff);
  if (!Number.isFinite(kickoff) || kickoff - now <= 15 * 60_000) return match;
  const home = match.home.score ?? 0;
  const away = match.away.score ?? 0;
  if (home !== 0 || away !== 0) return match;
  return {
    ...match,
    state: "pre",
    minute: "",
    statusText: "未开",
    clockSeconds: null,
    clockSyncedAt: null,
    timerRunning: false,
    period: 0,
    home: { ...match.home, score: null },
    away: { ...match.away, score: null },
  };
}

function sortMatches(matches: Match[]): Match[] {
  return matches.sort((a, b) => {
    const rank = (match: Match) => (match.state === "in" ? 0 : match.state === "pre" ? 1 : 2);
    const diff = rank(a) - rank(b);
    return diff !== 0 ? diff : a.kickoff.localeCompare(b.kickoff);
  });
}

export async function loadLiveScoreBoard(sport: LiveSport, date: string, includeLive: boolean, quick = false): Promise<Match[]> {
  const ymd = date.replaceAll("-", "");
  const sportId: SportId = sport === "basketball" ? "basketball" : sport === "tennis" ? "tennis" : "football";
  const dayUrl = `${HOST}/date/${sport}/${ymd}/8?countryCode=SG&locale=${LOCALE}`;
  const liveUrl = `${HOST}/live/${sport}/8?countryCode=SG&locale=${LOCALE}`;
  const tomorrow = sport === "soccer" ? shiftSingaporeDate(date, 1).replaceAll("-", "") : "";
  const dayPromise = cachedJson(`ls:date:${LOCALE}:${sport}:${ymd}`, dayUrl, includeLive ? LIVE_DAY_TTL_MS : DAY_TTL_MS);
  const livePromise = includeLive ? cachedJson(`ls:live:${LOCALE}:${sport}`, liveUrl, LIVE_TTL_MS) : Promise.resolve(null);
  const nextPromise = tomorrow ? cachedJson(`ls:date:${LOCALE}:${sport}:${tomorrow}`, `${HOST}/date/${sport}/${tomorrow}/8?countryCode=SG&locale=${LOCALE}`, DAY_TTL_MS) : Promise.resolve(null);
  if (quick) {
    const day = await dayPromise;
    const mergedQuick = new Map<string, Match>();
    for (const match of flattenStages(day, sportId)) mergedQuick.set(match.id, match);
    const extras = await Promise.race([
      Promise.allSettled([livePromise, nextPromise]),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 400)),
    ]);
    let quickLiveIds: Set<string> | null = null;
    if (extras) {
      const [liveResult, nextResult] = extras;
      if (includeLive && liveResult.status === "fulfilled" && liveResult.value) {
        quickLiveIds = new Set<string>();
        for (const match of flattenStages(liveResult.value, sportId)) {
          quickLiveIds.add(match.id);
          const previous = mergedQuick.get(match.id);
          mergedQuick.set(match.id, previous ? overlayLiveScore(previous, match) : match);
        }
      }
      if (nextResult.status === "fulfilled" && nextResult.value) {
        for (const match of flattenStages(nextResult.value, sportId)) {
          if (inFootballMatchday(match.singaporeDate, match.kickoffTime, date) && !mergedQuick.has(match.id)) {
            mergedQuick.set(match.id, match);
          }
        }
      }
    }
    return sortMatches(
      [...mergedQuick.values()]
        .map((match) => keepUnstartedUntilLive(match, quickLiveIds))
        .filter((match) => inFootballMatchday(match.singaporeDate, match.kickoffTime, date) || (includeLive && match.state === "in")),
    );
  }
  const [dayResult, liveResult, nextResult] = await Promise.allSettled([dayPromise, livePromise, nextPromise]);
  if (dayResult.status === "rejected") throw dayResult.reason;
  const day = dayResult.value;
  const merged = new Map<string, Match>();
  for (const match of flattenStages(day, sportId)) merged.set(match.id, match);
  let liveIds: Set<string> | null = null;
  if (includeLive && liveResult.status === "fulfilled" && liveResult.value) {
    liveIds = new Set<string>();
    for (const match of flattenStages(liveResult.value, sportId)) {
      liveIds.add(match.id);
      const previous = merged.get(match.id);
      merged.set(match.id, previous ? overlayLiveScore(previous, match) : match);
    }
  }
  if (sport === "soccer" && nextResult.status === "fulfilled" && nextResult.value) {
    for (const match of flattenStages(nextResult.value, sportId)) {
      if (inFootballMatchday(match.singaporeDate, match.kickoffTime, date) && !merged.has(match.id)) {
        merged.set(match.id, match);
      }
    }
  }
  return sortMatches(
    [...merged.values()]
      .map((match) => keepUnstartedUntilLive(match, liveIds))
      .filter((match) => inFootballMatchday(match.singaporeDate, match.kickoffTime, date) || (includeLive && match.state === "in")),
  );
}

export async function loadLiveScoreLive(sport: LiveSport): Promise<Match[]> {
  const liveUrl = `${HOST}/live/${sport}/8?countryCode=SG&locale=${LOCALE}`;
  const live = await cachedJson(`ls:live:${LOCALE}:${sport}`, liveUrl, 2_000);
  const sportId: SportId = sport === "basketball" ? "basketball" : sport === "tennis" ? "tennis" : "football";
  return flattenStages(live, sportId).filter((match) => match.state === "in");
}

const NORM_NAME_CACHE = new Map<string, string>();
const SIDE_CLOSE_CACHE = new Map<string, boolean>();

function normName(value: string): string {
  const cached = NORM_NAME_CACHE.get(value);
  if (cached !== undefined) return cached;
  const normalized = normNameUncached(value);
  if (NORM_NAME_CACHE.size > 20_000) NORM_NAME_CACHE.clear();
  NORM_NAME_CACHE.set(value, normalized);
  return normalized;
}

function normNameUncached(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(fc|cf|afc|sc|ac|club|the|futebol|sad|clube)\b/g, " ")
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
    .trim();
}

function namesClose(a: TeamSide, b: TeamSide): boolean {
  const cacheKey = `${a.name}\0${a.nameZh}\0${a.shortName}\0${a.abbr}\0${b.name}\0${b.nameZh}\0${b.shortName}\0${b.abbr}`;
  const cached = SIDE_CLOSE_CACHE.get(cacheKey);
  if (cached !== undefined) return cached;
  const matched = namesCloseUncached(a, b);
  if (SIDE_CLOSE_CACHE.size > 200_000) SIDE_CLOSE_CACHE.clear();
  SIDE_CLOSE_CACHE.set(cacheKey, matched);
  return matched;
}

function namesCloseUncached(a: TeamSide, b: TeamSide): boolean {
  if (!gendersAgree([a.name, a.nameZh, a.shortName, a.abbr], [b.name, b.nameZh, b.shortName, b.abbr])) return false;
  const labelsLeft = [a.name, a.nameZh, a.shortName, a.abbr];
  const labelsRight = [b.name, b.nameZh, b.shortName, b.abbr];
  const leftMarks = [a.name, a.nameZh].filter(Boolean);
  const rightMarks = [b.name, b.nameZh].filter(Boolean);
  if (leftMarks.length && rightMarks.length && !leftMarks.some((left) => rightMarks.some((right) => reserveMarksAgree(left, right)))) return false;
  if (labelsLeft.some((left) => labelsRight.some((right) => teamNamesMatch(left, right, true)))) return true;
  const left = labelsLeft.map(normName).filter((item) => item.length >= 2);
  const right = labelsRight.map(normName).filter((item) => item.length >= 2);
  for (const x of left) {
    for (const y of right) {
      if (x === y) return true;
      const shorter = x.length <= y.length ? x : y;
      const longer = x.length <= y.length ? y : x;
      if (shorter.length >= 3 && longer.startsWith(shorter)) {
        const rest = longer.slice(shorter.length).trim();
        if (!rest || rest.split(/\s+/).every((token) => /^(fc|cf|sc|futebol|sad|clube)$/.test(token))) return true;
      }
    }
  }
  return false;
}

function sideLabels(team: TeamSide): string[] {
  return [team.name, team.nameZh, team.shortName, team.abbr].filter((item) => item && item.length >= 2);
}

function kickoffClose(a: Match, b: Match): boolean {
  if (a.kickoff && b.kickoff && kickoffWithinMinutes(a.kickoff, b.kickoff, 30)) return true;
  if (a.kickoff && b.kickoff && Number.isFinite(Date.parse(a.kickoff)) && Number.isFinite(Date.parse(b.kickoff))) return false;
  return Boolean(a.singaporeDate && a.singaporeDate === b.singaporeDate);
}

function sameFixture(a: Match, b: Match): boolean {
  if (!kickoffClose(a, b)) return false;
  if (fixtureSidesMatch(sideLabels(a.home), sideLabels(a.away), sideLabels(b.home), sideLabels(b.away), matchGenderLabels(a), matchGenderLabels(b))) return true;
  if (!gendersAgree(matchGenderLabels(a), matchGenderLabels(b))) return false;
  return (namesClose(a.home, b.home) && namesClose(a.away, b.away)) || (namesClose(a.home, b.away) && namesClose(a.away, b.home));
}

function alignEspn(live: Match, espn: Match): Match {
  const sides = fixtureSidesMatch(sideLabels(live.home), sideLabels(live.away), sideLabels(espn.home), sideLabels(espn.away), matchGenderLabels(live), matchGenderLabels(espn));
  const swapped = sides === "swapped" || (sides == null && namesClose(live.home, espn.away) && namesClose(live.away, espn.home) && !(namesClose(live.home, espn.home) && namesClose(live.away, espn.away)));
  if (!swapped) return espn;
  const market = espn.market
    ? {
        ...espn.market,
        ahOpen: espn.market.ahOpen ? { ...espn.market.ahOpen, line: espn.market.ahOpen.line == null ? null : -espn.market.ahOpen.line, leftEu: espn.market.ahOpen.rightEu, rightEu: espn.market.ahOpen.leftEu } : null,
        ahLive: espn.market.ahLive ? { ...espn.market.ahLive, line: espn.market.ahLive.line == null ? null : -espn.market.ahLive.line, leftEu: espn.market.ahLive.rightEu, rightEu: espn.market.ahLive.leftEu } : null,
        mlOpen: espn.market.mlOpen ? { homeEu: espn.market.mlOpen.awayEu, drawEu: espn.market.mlOpen.drawEu, awayEu: espn.market.mlOpen.homeEu } : null,
        mlLive: espn.market.mlLive ? { homeEu: espn.market.mlLive.awayEu, drawEu: espn.market.mlLive.drawEu, awayEu: espn.market.mlLive.homeEu } : null,
        cornerOpen: espn.market.cornerKind === "ah" && espn.market.cornerOpen ? { ...espn.market.cornerOpen, line: espn.market.cornerOpen.line == null ? null : -espn.market.cornerOpen.line, leftEu: espn.market.cornerOpen.rightEu, rightEu: espn.market.cornerOpen.leftEu } : espn.market.cornerOpen ?? null,
        cornerLive: espn.market.cornerKind === "ah" && espn.market.cornerLive ? { ...espn.market.cornerLive, line: espn.market.cornerLive.line == null ? null : -espn.market.cornerLive.line, leftEu: espn.market.cornerLive.rightEu, rightEu: espn.market.cornerLive.leftEu } : espn.market.cornerLive ?? null,
      }
    : espn.market;
  return {
    ...espn,
    home: espn.away,
    away: espn.home,
    htHome: espn.htAway,
    htAway: espn.htHome,
    market,
    referenceLine: espn.referenceLine
      ? {
          ...espn.referenceLine,
          handicap: espn.referenceLine.handicap == null ? null : -espn.referenceLine.handicap,
          homeOddsEu: espn.referenceLine.awayOddsEu,
          awayOddsEu: espn.referenceLine.homeOddsEu,
        }
      : null,
  };
}

function fixtureHasOdds(match: Match): boolean {
  return Boolean(match.market || match.referenceLine || match.hasLiveOdds);
}

function hanLabel(value: string | undefined): boolean {
  return Boolean(value && /[\u4e00-\u9fff]/.test(value));
}

function unifyMergedFixture(kept: Match, live: Match, espn: Match): Match {
  const aligned = alignEspn(live, espn);
  const liveOdds = fixtureHasOdds(live);
  const espnOdds = fixtureHasOdds(aligned);
  const oddsSide = liveOdds && !espnOdds ? live : espnOdds && !liveOdds ? aligned : kept;
  const leagueNameZh = [live.leagueNameZh, aligned.leagueNameZh, kept.leagueNameZh]
    .filter((label) => hanLabel(label))
    .sort((left, right) => right.length - left.length)[0] || kept.leagueNameZh;
  const sideName = (side: "home" | "away") => {
    const preferred = oddsSide[side].nameZh;
    if (hanLabel(preferred)) return preferred;
    if (hanLabel(kept[side].nameZh)) return kept[side].nameZh;
    return kept[side].nameZh || preferred;
  };
  return {
    ...kept,
    // Keep the LiveScore id so list cards, live-fast ticks, and the detail page stay on one fixture.
    id: /^ls-\d/.test(live.id) ? live.id : (liveOdds !== espnOdds ? oddsSide.id : kept.id),
    leagueName: oddsSide.leagueName || kept.leagueName,
    leagueNameZh,
    betsEventId: kept.betsEventId || live.betsEventId || aligned.betsEventId,
    home: {
      ...kept.home,
      name: oddsSide.home.name || kept.home.name,
      nameZh: sideName("home"),
    },
    away: {
      ...kept.away,
      name: oddsSide.away.name || kept.away.name,
      nameZh: sideName("away"),
    },
    market: kept.market || live.market || aligned.market || null,
    referenceLine: kept.referenceLine || live.referenceLine || aligned.referenceLine,
    hasLiveOdds: Boolean(kept.hasLiveOdds || live.hasLiveOdds || aligned.hasLiveOdds || kept.market || live.market || aligned.market),
  };
}

function preferLiveScore(live: Match, espn: Match): Match {
  const aligned = alignEspn(live, espn);
  const liveActive = live.state === "in" || live.state === "post";
  const state = liveActive || aligned.state === "pre" ? live.state : aligned.state;
  const holdPrematch = live.state === "pre" && Number.isFinite(Date.parse(live.kickoff || "")) && Date.parse(live.kickoff) > Date.now();
  const basketball = live.sport === "basketball" || aligned.sport === "basketball";
  let statusText = live.state === "in"
    ? live.statusText
    : live.statusText && live.statusText !== "未开"
      ? live.statusText
      : aligned.statusText || live.statusText;
  let minute = live.state === "in" ? live.minute || aligned.minute : live.minute || aligned.minute;
  if (state === "in") {
    if (!statusText || statusText === "未开" || statusText === "完场") {
      statusText = aligned.statusText && aligned.statusText !== "未开" ? aligned.statusText : aligned.minute || live.minute || "进行中";
    }
    if (!minute) minute = aligned.minute || statusText || "进行中";
    if (basketball) {
      const espnLive = aligned.state === "in" || live.state === "in";
      const espnLabel = espnLive
        ? basketballEspnClock(aligned.period || 0, aligned.minute || aligned.statusText, aligned.statusText || aligned.minute)
        : "";
      if (espnLabel && espnLabel !== "进行中") {
        statusText = espnLabel;
        minute = espnLabel;
      } else {
        statusText = basketballStatusZh(statusText || minute);
        minute = basketballStatusZh(minute || statusText);
      }
    }
  }
  return {
    ...live,
    state,
    statusText,
    minute,
    period: basketball && aligned.period ? aligned.period : live.period,
    clockSeconds: basketball && aligned.clockSeconds != null ? aligned.clockSeconds : live.clockSeconds,
    home: {
      ...live.home,
      nameZh: hasHan(live.home.nameZh) ? live.home.nameZh : aligned.home.nameZh || live.home.nameZh,
      logo: live.home.logo || aligned.home.logo,
      score: holdPrematch ? null : live.home.score ?? aligned.home.score,
      corners: live.home.corners ?? aligned.home.corners,
      yellow: live.home.yellow || aligned.home.yellow,
      red: live.home.red || aligned.home.red,
      rank: live.home.rank ?? aligned.home.rank ?? null,
    },
    away: {
      ...live.away,
      nameZh: hasHan(live.away.nameZh) ? live.away.nameZh : aligned.away.nameZh || live.away.nameZh,
      logo: live.away.logo || aligned.away.logo,
      score: holdPrematch ? null : live.away.score ?? aligned.away.score,
      corners: live.away.corners ?? aligned.away.corners,
      yellow: live.away.yellow || aligned.away.yellow,
      red: live.away.red || aligned.away.red,
      rank: live.away.rank ?? aligned.away.rank ?? null,
    },
    htHome: holdPrematch ? null : live.htHome ?? aligned.htHome,
    htAway: holdPrematch ? null : live.htAway ?? aligned.htAway,
    finishKind: live.finishKind || aligned.finishKind,
    regularHome: live.regularHome ?? aligned.regularHome,
    regularAway: live.regularAway ?? aligned.regularAway,
    extraHome: live.extraHome ?? aligned.extraHome,
    extraAway: live.extraAway ?? aligned.extraAway,
    penaltyHome: live.penaltyHome ?? aligned.penaltyHome,
    penaltyAway: live.penaltyAway ?? aligned.penaltyAway,
    stats: live.stats || aligned.stats,
    market: live.market || aligned.market || null,
    referenceLine: live.referenceLine || aligned.referenceLine,
    hasLiveOdds: Boolean(live.hasLiveOdds || aligned.hasLiveOdds || live.market || aligned.market || live.referenceLine || aligned.referenceLine),
  };
}

export async function mergeBoards(primary: Match[], secondary: Match[]): Promise<Match[]> {
  const BUCKET_MS = 30 * 60_000;
  const byBucket = new Map<number, Match[]>();
  const byDateUndated = new Map<string, Match[]>();
  const kickBucket = (match: Match): number | null => {
    const ms = Date.parse(match.kickoff || "");
    return Number.isFinite(ms) ? Math.floor(ms / BUCKET_MS) : null;
  };
  for (const item of secondary) {
    const b = kickBucket(item);
    if (b !== null) {
      const list = byBucket.get(b);
      if (list) list.push(item);
      else byBucket.set(b, [item]);
    } else if (item.singaporeDate) {
      const list = byDateUndated.get(item.singaporeDate);
      if (list) list.push(item);
      else byDateUndated.set(item.singaporeDate, [item]);
    }
  }
  const used = new Set<string>();
  const merged: Match[] = [];
  for (let index = 0; index < primary.length; index += 1) {
    const live = primary[index];
    if (index > 0 && index % 2 === 0) await new Promise<void>((resolve) => setImmediate(resolve));
    const b = kickBucket(live);
    let espn: Match | undefined;
    if (b !== null) {
      for (let off = -1; off <= 1 && !espn; off += 1) {
        const bucket = byBucket.get(b + off);
        if (!bucket) continue;
        espn = bucket.find((item) => !used.has(item.id) && kickoffClose(live, item) && sameFixture(live, item));
      }
      if (!espn && live.singaporeDate) {
        const undated = byDateUndated.get(live.singaporeDate);
        if (undated) espn = undated.find((item) => !used.has(item.id) && kickoffClose(live, item) && sameFixture(live, item));
      }
    } else {
      espn = secondary.find((item) => !used.has(item.id) && kickoffClose(live, item) && sameFixture(live, item));
    }
    if (espn) {
      used.add(espn.id);
      merged.push(unifyMergedFixture(preferLiveScore(live, espn), live, espn));
    } else {
      merged.push(live);
    }
  }
  for (const item of secondary) {
    if (!used.has(item.id)) merged.push(item);
  }
  return sortMatches(merged);
}

function incidentPlayer(row: Json): string {
  return str(row.Pn || row.Snm || row.Ln || [str(row.Fn), str(row.Ln)].filter(Boolean).join(" "));
}

function incidentRawId(row: Json): string {
  return str(row.Aid || row.Pid || row.ID);
}

function incidentPlayerId(row: Json): string {
  const id = incidentRawId(row);
  return !id || id === "0" ? "" : id;
}

function incidentUnnamed(row: Json, named: string): boolean {
  return !named;
}

function unnamedIncidentLabel(side: 0 | 1, type: MatchEvent["type"]): string {
  const who = side === 0 ? "主队" : "客队";
  if (type === "goal" || type === "penalty" || type === "own-goal") return `${who}进球`;
  if (type === "yellow") return `${who}黄牌`;
  if (type === "red") return `${who}红牌`;
  if (type === "sub") return `${who}换人`;
  return `${who}事件`;
}

function incidentMinute(row: Json): string {
  const minuteBase = num(row.Min);
  const extra = num(row.MinEx);
  return minuteBase == null ? "" : extra ? `${minuteBase}+${extra}'` : `${minuteBase}'`;
}

/** LiveScore nests assisted goals as `{ Min, Incs: [{ IT: 36 }, { IT: 63 }] }` with no outer IT. */
function flattenIncidentGroups(node: unknown, groups: Json[][]): void {
  if (Array.isArray(node)) {
    for (const item of node) flattenIncidentGroups(item, groups);
    return;
  }
  if (!node || typeof node !== "object") return;
  const row = node as Json;
  const nested = Array.isArray(row.Incs) ? row.Incs : null;
  if (nested?.length) {
    const kids: Json[] = [];
    for (const child of nested) {
      if (!child || typeof child !== "object" || Array.isArray(child)) continue;
      const rec = child as Json;
      if (Array.isArray(rec.Incs) && rec.Incs.length) flattenIncidentGroups(rec, groups);
      else kids.push(rec);
    }
    if (row.IT != null) kids.unshift(row);
    if (kids.length) groups.push(kids);
    return;
  }
  if (row.IT != null) {
    groups.push([row]);
    return;
  }
  for (const [key, value] of Object.entries(row)) {
    if (key === "Incs") continue;
    if (Array.isArray(value) || (value && typeof value === "object")) flattenIncidentGroups(value, groups);
  }
}

function minuteSort(minute: string): number {
  const match = minute.match(/(\d+)(?:\+(\d+))?/);
  if (!match) return 0;
  return Number(match[1]) + Number(match[2] || 0) / 100;
}

function incidentType(code: number): MatchEvent["type"] | null {
  if (code === 36 || code === 39 || code === 47) return "goal";
  if (code === 37) return "penalty";
  if (code === 38) return "own-goal";
  if (code === 43) return "yellow";
  if (code === 44 || code === 45) return "red";
  if (code === 61 || code === 60 || code === 4 || code === 5) return "sub";
  return null;
}

function incidentPeriods(payload: Json): unknown {
  const incs = payload.Incs;
  if (!incs || typeof incs !== "object" || Array.isArray(incs)) return incs;
  const row = incs as Json;
  const ordered: unknown[] = [];
  for (const key of ["1", "2", "3", "4"]) {
    if (row[key] != null) ordered.push(row[key]);
  }
  for (const [key, value] of Object.entries(row)) {
    if (key === "1" || key === "2" || key === "3" || key === "4") continue;
    ordered.push(value);
  }
  return ordered;
}

function shootoutKickResult(row: Json): "scored" | "missed" | null {
  const blob = `${str(row.Pn)} ${str(row.Scr)} ${str(row.Res)} ${str(row.Txt)} ${str(row.IT)}`.toLowerCase();
  if (/miss|saved|wide|post|射失|罚失|被扑|未进/.test(blob)) return "missed";
  if (/score|goal|进|命中/.test(blob)) return "scored";
  return null;
}

function isShootoutIncident(key: string, row: Json): boolean {
  const blob = `${key} ${str(row.Pn)} ${str(row.Txt)} ${str(row.Min)}`.toLowerCase();
  if (/^(5|pen|pso|shoot)/i.test(key)) return true;
  return /点球|shoot-?out|pso|\bpen\b/.test(blob);
}

function parseShootoutKicks(payload: Json): { home: Array<"scored" | "missed">; away: Array<"scored" | "missed"> } | null {
  const incs = payload.Incs;
  if (!incs || typeof incs !== "object" || Array.isArray(incs)) return null;
  const home: Array<"scored" | "missed"> = [];
  const away: Array<"scored" | "missed"> = [];
  for (const [key, value] of Object.entries(incs as Json)) {
    if (key === "1" || key === "2" || key === "3" || key === "4") continue;
    const groups: Json[][] = [];
    flattenIncidentGroups(value, groups);
    for (const group of groups) {
      for (const row of group) {
        if (!isShootoutIncident(key, row)) continue;
        const kick = shootoutKickResult(row);
        if (!kick) continue;
        if (num(row.Nm) === 2) away.push(kick);
        else if (num(row.Nm) === 1) home.push(kick);
      }
    }
  }
  if (!home.length && !away.length) return null;
  return { home, away };
}

function parseIncidents(payload: Json, homeId: string, awayId: string): { events: MatchEvent[]; yellow: [number, number]; red: [number, number]; penaltyKicks: { home: Array<"scored" | "missed">; away: Array<"scored" | "missed"> } | null } {
  const groups: Json[][] = [];
  flattenIncidentGroups(incidentPeriods(payload), groups);
  const events: MatchEvent[] = [];
  const assists: Array<{ minute: string; teamId: string; player: string }> = [];
  const yellow: [number, number] = [0, 0];
  const red: [number, number] = [0, 0];
  const seen = new Set<string>();
  const pushRow = (row: Json, pairedAssist = "") => {
    const code = num(row.IT) || 0;
    const minute = incidentMinute(row);
    const side = num(row.Nm) === 2 ? 1 : 0;
    const teamId = side === 0 ? homeId : awayId;
    const named = incidentPlayer(row);
    const playerId = incidentPlayerId(row);
    const unnamed = incidentUnnamed(row, named);
    const typeHint = incidentType(code);
    const player = unnamed
      ? (typeHint ? unnamedIncidentLabel(side === 0 ? 0 : 1, typeHint) : "")
      : named;
    const jersey = str(row.Pnum || row.Snu);
    if (code === 63) {
      if (named) assists.push({ minute, teamId, player: named });
      return;
    }
    const type = typeHint;
    if (!type || type === "sub") return;
    const key = `${type}:${minute}:${teamId}:${playerId || player || jersey}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (type === "yellow") yellow[side] += 1;
    if (type === "red") red[side] += 1;
    const assist = pairedAssist || undefined;
    events.push({
      minute,
      type,
      teamId,
      player,
      playerId: unnamed ? "0" : (playerId || undefined),
      jersey: jersey || undefined,
      unnamed: unnamed || undefined,
      assist,
      text: type === "goal"
        ? (assist ? `进球（助攻：${playerDisplayName(assist)}）` : "进球")
        : type === "penalty" ? "点球" : type === "own-goal" ? "乌龙" : type === "yellow" ? "黄牌" : type === "red" ? "红牌" : "换人",
      scoring: type === "goal" || type === "penalty" || type === "own-goal",
    });
  };
  for (const group of groups) {
    const assistRow = group.find((row) => num(row.IT) === 63);
    const goalRow = group.find((row) => {
      const code = num(row.IT) || 0;
      return code === 36 || code === 39 || code === 37 || code === 47;
    });
    const paired = assistRow && goalRow ? incidentPlayer(assistRow) : "";
    for (const row of group) {
      if (str(row.IR).toLowerCase() === "no_goal") continue;
      if (goalRow && row === goalRow && paired) pushRow(row, paired);
      else pushRow(row);
    }
  }
  for (const assist of assists) {
    const goal = events.find((event) => event.scoring && event.minute === assist.minute && event.teamId === assist.teamId && !event.assist);
    if (goal) {
      goal.assist = assist.player;
      if (goal.type === "goal") goal.text = `进球（助攻：${playerDisplayName(assist.player)}）`;
    }
  }
  events.sort((a, b) => minuteSort(a.minute) - minuteSort(b.minute));
  return { events, yellow, red, penaltyKicks: parseShootoutKicks(payload) };
}

function shotTotal(row: Json): number | null {
  const on = num(row.Shon);
  const off = num(row.Shof);
  const blocked = num(row.Shbl);
  const partsKnown = on != null || off != null || blocked != null;
  const sum = partsKnown ? (on || 0) + (off || 0) + (blocked || 0) : null;
  const total = num(row.Ths);
  // LiveScore often leaves Ths at 0 while shots on/off target are already populated.
  if (sum != null && sum > 0 && (total == null || total <= 0 || (on != null && total < on))) return sum;
  if (total != null && total > 0) return total;
  if (total === 0 && sum === 0) return null;
  return total ?? sum;
}

function blankPair(pair: [number | null, number | null]): [number | null, number | null] {
  return pair[0] === 0 && pair[1] === 0 ? [null, null] : pair;
}

function statsFromRows(home: Json, away: Json): MatchStats {
  const cards = (num(home.Ycs) || 0) + (num(away.Ycs) || 0) + (num(home.Rcs) || 0) + (num(away.Rcs) || 0);
  const shotBits = (num(home.Shon) || 0) + (num(away.Shon) || 0) + (num(home.Shof) || 0) + (num(away.Shof) || 0);
  const fouls: [number | null, number | null] = [num(home.Fls), num(away.Fls)];
  return {
    possession: blankPair([num(home.Pss), num(away.Pss)]),
    shots: [shotTotal(home), shotTotal(away)],
    shotsOnTarget: [num(home.Shon), num(away.Shon)],
    corners: [num(home.Cos), num(away.Cos)],
    // A 0-0 foul line beside cards or shots is an empty LiveScore placeholder, not a real zero.
    fouls: fouls[0] === 0 && fouls[1] === 0 && (cards > 0 || shotBits > 0) ? [null, null] : fouls,
  };
}

function statsHaveValues(stats: MatchStats | null): boolean {
  if (!stats) return false;
  return [stats.possession, stats.shots, stats.shotsOnTarget, stats.corners, stats.fouls]
    .some((pair) => pair[0] != null || pair[1] != null);
}

function halfStatsFrom(payload: Json, half: "1" | "2"): MatchStats | null {
  const blocks = asArray(payload.PStat).map(asRecord);
  if (blocks.length < 2) return null;
  const homeBlock = blocks.find((row) => num(asRecord(row["1"]).Tnb) === 1 || num(asRecord(row["2"]).Tnb) === 1) || blocks[0];
  const awayBlock = blocks.find((row) => num(asRecord(row["1"]).Tnb) === 2 || num(asRecord(row["2"]).Tnb) === 2) || blocks[1];
  const home = asRecord(homeBlock[half]);
  const away = asRecord(awayBlock[half]);
  if (!Object.keys(home).length || !Object.keys(away).length) return null;
  return statsFromRows(home, away);
}

function statsFrom(payload: Json): MatchStats | null {
  if (!payload || !Array.isArray(payload.Stat)) return null;
  const rows = payload.Stat.map(asRecord);
  if (rows.length < 2) return null;
  const home = rows.find((row) => num(row.Tnb) === 1) || rows[0];
  const away = rows.find((row) => num(row.Tnb) === 2) || rows[1];
  const stats = statsFromRows(home, away);
  const first = halfStatsFrom(payload, "1");
  const second = halfStatsFrom(payload, "2");
  if (first || second) stats.halves = { first, second };
  return statsHaveValues(stats) || stats.halves ? stats : null;
}

export interface LiveScoreFacts {
  stats: MatchStats | null;
  corners: { home: number; away: number } | null;
  yellowCards: { home: number; away: number } | null;
  redCards: { home: number; away: number } | null;
  events: MatchEvent[];
  htHome: number | null;
  htAway: number | null;
  penaltyKicks?: { home: Array<"scored" | "missed">; away: Array<"scored" | "missed"> } | null;
}

function cardPair(payload: Json): { yellow: { home: number; away: number }; red: { home: number; away: number } } | null {
  if (!Array.isArray(payload.Stat)) return null;
  const rows = payload.Stat.map(asRecord);
  if (rows.length < 2) return null;
  const home = rows.find((row) => num(row.Tnb) === 1) || rows[0];
  const away = rows.find((row) => num(row.Tnb) === 2) || rows[1];
  const homeYellow = num(home.Ycs);
  const awayYellow = num(away.Ycs);
  const homeRed = num(home.Rcs);
  const awayRed = num(away.Rcs);
  if (homeYellow == null && awayYellow == null && homeRed == null && awayRed == null) return null;
  return {
    yellow: { home: homeYellow ?? 0, away: awayYellow ?? 0 },
    red: { home: homeRed ?? 0, away: awayRed ?? 0 },
  };
}

async function fetchJsonTimeout(url: string, timeoutMs: number): Promise<Json> {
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

export async function loadLiveScoreMatchFacts(
  eid: string,
  live: boolean,
  homeId = "",
  awayId = "",
  needEvents = false,
): Promise<LiveScoreFacts | null> {
  const ttl = live ? 3_500 : 20 * 60_000;
  const cacheKey = `ls:facts:v8:${LOCALE}:${eid}:${live ? "in" : "post"}:${needEvents ? "full" : "list"}`;
  const cached = cacheGet<LiveScoreFacts>(cacheKey);
  const staleFacts = (): LiveScoreFacts | null => {
    const keys = [
      cacheKey,
      `ls:facts:v8:${LOCALE}:${eid}:in:full`,
      `ls:facts:v8:${LOCALE}:${eid}:in:list`,
      `ls:facts:v8:${LOCALE}:${eid}:post:full`,
      `ls:facts:v8:${LOCALE}:${eid}:post:list`,
    ];
    for (const key of keys) {
      const hit = cacheGetStale<LiveScoreFacts>(key);
      if (hit?.stats) return hit;
    }
    return cached;
  };
  if (cached?.stats && (!needEvents || cached.events.length)) return cached;

  const [statsPayload, incidentPayload] = await Promise.all([
    fetchJsonTimeout(`${HOST}/statistics/soccer/${eid}?countryCode=SG&locale=${LOCALE}`, 2800).catch(() => null),
    needEvents
      ? fetchJsonTimeout(`${HOST}/incidents/soccer/${eid}?countryCode=SG&locale=${LOCALE}`, 2800).catch(() => null)
      : Promise.resolve(null),
  ]);
  const stats = statsPayload ? statsFrom(statsPayload) : null;
  const corners = stats && stats.corners[0] != null && stats.corners[1] != null
    ? { home: stats.corners[0], away: stats.corners[1] }
    : null;
  const statCards = statsPayload ? cardPair(statsPayload) : null;
  let incidents = incidentPayload;
  if (!incidents && !statCards) {
    try {
      incidents = await fetchJsonTimeout(`${HOST}/incidents/soccer/${eid}?countryCode=SG&locale=${LOCALE}`, 2800);
    } catch {
      incidents = null;
    }
  }
  const kept = staleFacts();
  if (!statsPayload && !incidents) return kept;
  const parsed = incidents ? parseIncidents(incidents, homeId, awayId) : null;
  const keptStats = stats ?? kept?.stats ?? null;
  const facts: LiveScoreFacts = {
    stats: keptStats,
    corners: keptStats && keptStats.corners[0] != null && keptStats.corners[1] != null
      ? { home: keptStats.corners[0], away: keptStats.corners[1] }
      : corners ?? kept?.corners ?? null,
    yellowCards: statCards?.yellow ?? (parsed ? { home: parsed.yellow[0], away: parsed.yellow[1] } : cached?.yellowCards ?? null),
    redCards: statCards?.red ?? (parsed ? { home: parsed.red[0], away: parsed.red[1] } : cached?.redCards ?? null),
    events: parsed?.events ?? cached?.events ?? [],
    htHome: incidents ? num(incidents.Trh1) : cached?.htHome ?? null,
    htAway: incidents ? num(incidents.Trh2) : cached?.htAway ?? null,
    penaltyKicks: parsed?.penaltyKicks ?? cached?.penaltyKicks ?? null,
  };
  cacheSet(cacheKey, facts, ttl);
  if (!needEvents) cacheSet(`ls:facts:v8:${LOCALE}:${eid}:${live ? "in" : "post"}:list`, facts, ttl);
  return facts;
}

export function applyLiveScoreFacts(match: Match, facts: LiveScoreFacts): Match {
  const homeCorners = facts.corners?.home ?? match.home.corners;
  const awayCorners = facts.corners?.away ?? match.away.corners;
  const yellow = facts.yellowCards ?? { home: match.home.yellow, away: match.away.yellow };
  const red = facts.redCards ?? { home: match.home.red, away: match.away.red };
  return {
    ...match,
    htHome: match.htHome ?? facts.htHome,
    htAway: match.htAway ?? facts.htAway,
    home: { ...match.home, corners: homeCorners, yellow: yellow.home, red: red.home },
    away: { ...match.away, corners: awayCorners, yellow: yellow.away, red: red.away },
    stats: facts.stats ?? match.stats,
    events: facts.events.length ? mergeMatchEvents(match.events || [], facts.events, match.home.id, match.away.id) : match.events,
    penaltyKicks: facts.penaltyKicks ?? match.penaltyKicks ?? null,
    corners: homeCorners != null && awayCorners != null ? { home: homeCorners, away: awayCorners } : match.corners ?? null,
    yellowCards: yellow,
    redCards: red,
  };
}

function playerPhoto(_raw: Json): string {
  return "";
}

function starterFlags(players: Json[]): boolean[] {
  const codes = players.map((player) => num(player.PosA) ?? num(player.Pos));
  const benchCount = codes.filter((code) => code === 5).length;
  const positional = benchCount >= 3 && codes.every((code) => code == null || code <= 5 || code === 10);
  return players.map((player, index) => {
    const code = codes[index];
    if (code === 10) return false;
    if (positional) return code != null && code >= 1 && code <= 4;
    if (str(player.Fp)) return true;
    return code != null && code <= 11;
  });
}

function subMinuteLabel(row: Json): string {
  const minute = num(row.Min);
  const extra = num(row.MinEx);
  if (minute == null) return "";
  return extra ? `${minute}+${extra}'` : `${minute}'`;
}

function lineupNameByJersey(lineups: MatchDetail["lineups"], side: 0 | 1, jersey: string, fallback: string): string {
  if (!lineups || !jersey) return fallback;
  const players = side === 0 ? lineups.home : lineups.away;
  return players.find((player) => player.jersey === jersey)?.name || fallback;
}

export function parseLineupSubs(payload: Json, homeId: string, awayId: string, lineups?: MatchDetail["lineups"]): MatchEvent[] {
  const groups = asRecord(payload.Subs);
  const rows = Object.values(groups).flatMap((value) => asArray(value).map(asRecord));
  const events: MatchEvent[] = [];
  const used = new Set<number>();
  rows.forEach((row, index) => {
    if (used.has(index) || num(row.IT) !== 5) return;
    const minute = subMinuteLabel(row);
    const side = num(row.Nm) === 2 ? 1 : 0;
    const onJersey = str(row.Pnum || row.Snu);
    const onName = lineupNameByJersey(lineups, side, onJersey, str(row.Pn || row.Ln || [str(row.Fn), str(row.Ln)].filter(Boolean).join(" ")));
    const offJersey = str(row.PnumO);
    const offIndex = rows.findIndex((item, itemIndex) => !used.has(itemIndex) && num(item.IT) === 4 && subMinuteLabel(item) === minute && num(item.Nm) === num(row.Nm) && (!offJersey || str(item.Pnum) === offJersey));
    const off = offIndex >= 0 ? rows[offIndex] : null;
    if (offIndex >= 0) used.add(offIndex);
    used.add(index);
    const offFallback = off ? str(off.Pn || off.Ln || [str(off.Fn), str(off.Ln)].filter(Boolean).join(" ")) : "";
    const offName = lineupNameByJersey(lineups, side, offJersey || str(off?.Pnum), offFallback);
    const unnamed = incidentUnnamed(row, onName) && incidentUnnamed(off || {}, offName);
    if (!onName && !offName && !unnamed) return;
    const fallback = unnamedIncidentLabel(side === 0 ? 0 : 1, "sub");
    events.push({
      minute,
      type: "sub",
      teamId: side === 0 ? homeId : awayId,
      player: unnamed ? fallback : (onName || offName),
      playerOn: unnamed ? fallback : onName,
      playerOff: unnamed ? "" : offName,
      playerOnId: unnamed ? "0" : (str(row.Aid || row.Pid) || undefined),
      playerOffId: unnamed ? "0" : (str(off?.Aid || off?.Pid) || undefined),
      jersey: onJersey || undefined,
      unnamed: unnamed || undefined,
      text: "换人",
      scoring: false,
    });
  });
  return events;
}

async function loadLiveScoreCommentary(eid: string): Promise<string[]> {
  const cacheKey = `ls:commentary:${LOCALE}:${eid}`;
  const cached = cacheGet<string[]>(cacheKey);
  if (cached) return cached;
  try {
    const payload = await fetchJsonTimeout(`${HOST}/commentary/soccer/${eid}?countryCode=SG&locale=${LOCALE}`, 2800);
    const rows = asArray(payload.Com || payload.Comments || payload.Incs || payload.Events);
    const lines = localizeEventLines(rows.map((raw) => {
      const row = asRecord(raw);
      const minute = subMinuteLabel(row);
      const text = str(row.Txt || row.Text || row.Nm || row.Comment);
      return text ? `${minute ? `${minute} ` : ""}${text}` : "";
    }).filter(Boolean));
    cacheSet(cacheKey, lines, 8_000);
    return lines;
  } catch {
    cacheSet(cacheKey, [], 30_000);
    return [];
  }
}

export async function loadLiveScoreLineupPayload(eid: string): Promise<Json | null> {
  if (!/^\d{1,12}$/.test(eid)) return null;
  try {
    const packed = await loadLiveScoreLineups(eid);
    return packed.subs || null;
  } catch {
    return null;
  }
}

async function loadLiveScoreLineups(eid: string): Promise<{ lineups: MatchDetail["lineups"]; subs: Json }> {
  const cacheKey = `ls:lineups:v5:${LOCALE}:${eid}`;
  const cached = cacheGet<{ lineups: MatchDetail["lineups"]; subs: Json }>(cacheKey);
  if (cached) return cached;
  const payload = await fetchJsonTimeout(`${HOST}/lineups/soccer/${eid}?countryCode=SG&locale=${LOCALE}`, 4000);
  const teams = asArray(payload.Lu).map(asRecord);
  if (teams.length < 2) return { lineups: undefined, subs: payload };
  const read = (tnb: number) => {
    const team = teams.find((row) => num(row.Tnb) === tnb) || teams[tnb - 1];
    const formation = asArray(team.Fo).map((part) => str(part)).filter(Boolean).join("-");
    const rawPlayers = asArray(team.Ps).map(asRecord);
    const starters = starterFlags(rawPlayers);
    const players = rawPlayers.map((player, index) => {
      const name = str(player.Pn) || str(player.Ln) || str(player.Snm) || [str(player.Fn), str(player.Ln)].filter(Boolean).join(" ");
      return {
        name,
        jersey: str(player.Snu || player.Pnum),
        starter: starters[index],
        position: str(player.Pon),
        fp: str(player.Fp) || undefined,
        photo: playerPhoto(player) || undefined,
        id: str(player.Pid || player.Aid) || undefined,
        aid: str(player.Aid || player.Pid) || undefined,
        captain: player.Cp === 1 || player.Cp === "1" || player.Cap === 1 || player.captain === true,
      };
    }).filter((player) => player.name);
    return { formation, players };
  };
  const home = read(1);
  const away = read(2);
  const packed = {
    lineups: {
      homeFormation: home.formation,
      awayFormation: away.formation,
      home: home.players,
      away: away.players,
    },
    subs: payload,
  };
  cacheSet(cacheKey, packed, 60_000);
  return packed;
}

function applyKickoff(match: Match, kick: { iso: string; date: string; time: string }): Match {
  if (!kick.iso) return match;
  return { ...match, kickoff: kick.iso, kickoffTime: kick.time, singaporeDate: kick.date };
}

async function preferListKickoff(
  match: Match,
  eid: string,
  sport: LiveSport,
  sportId: SportId,
  detailEsd: unknown,
): Promise<Match> {
  const remembered = LIST_KICKOFF.get(`${sportId}:${eid}`);
  if (remembered?.iso) return applyKickoff(match, remembered);
  const utc = kickoffFromUtcEsd(detailEsd);
  const anchor = utc.date || match.singaporeDate || formatSingaporeDate();
  const dates = [...new Set([anchor, match.singaporeDate, shiftSingaporeDate(anchor, -1), shiftSingaporeDate(anchor, 1)].filter(Boolean))];
  const boards = await Promise.all(dates.map(async (date) => {
    try {
      return await loadLiveScoreBoard(sport, date, false);
    } catch {
      return [];
    }
  }));
  for (const board of boards) {
    const hit = board.find((item) => item.id === match.id);
    if (hit?.kickoff) {
      const kick = { iso: hit.kickoff, date: hit.singaporeDate, time: hit.kickoffTime };
      LIST_KICKOFF.set(`${sportId}:${eid}`, kick);
      return applyKickoff(match, kick);
    }
  }
  return utc.iso ? applyKickoff(match, utc) : match;
}

export async function loadLiveScoreDetail(id: string): Promise<MatchDetail> {
  const football = id.match(/^ls-(\d{1,12})$/);
  const basketball = id.match(/^lsb-(\d{1,12})$/);
  const tennis = id.match(/^lst-(\d{1,12})$/);
  const eid = football?.[1] || basketball?.[1] || tennis?.[1];
  if (!eid) throw new Error("比赛编号无效");
  const sport: LiveSport = basketball ? "basketball" : tennis ? "tennis" : "soccer";
  const cacheKey = `ls:detail:v12:${LOCALE}:${sport}:${eid}`;
  const cached = cacheGet<MatchDetail>(cacheKey);
  if (cached) return cached;

  const [scoreboard, infoResult] = await Promise.all([
    fetchJson(`${HOST}/scoreboard/${sport}/${eid}?countryCode=SG&locale=${LOCALE}`),
    fetchJson(`${HOST}/info/${sport}/${eid}?locale=${LOCALE}`).catch(() => ({}) as Json),
  ]);
  const info = infoResult || {};
  const stage = asRecord(scoreboard.Stg);
  const detailSport: SportId = basketball ? "basketball" : tennis ? "tennis" : "football";
  let match = mapEvent(
    { ...stage, Cnm: str(stage.Cnm || stage.Csnm), Snm: str(stage.Snm || stage.CompN) },
    { ...scoreboard, Esd: scoreboard.Esd || info.Esd },
    detailSport,
    "utc",
  );
  const skeleton = !asArray(scoreboard.T1).length || !asArray(scoreboard.T2).length || !match || match.home.name === "待定" || match.away.name === "待定";
  if (skeleton) {
    const kickoff = kickoffFromUtcEsd(scoreboard.Esd || info.Esd);
    const dates = [...new Set([kickoff.date, formatSingaporeDate(), shiftSingaporeDate(formatSingaporeDate(), -1), shiftSingaporeDate(formatSingaporeDate(), 1)].filter(Boolean))];
    const boards = await Promise.all(dates.map(async (date) => {
      try {
        return await loadLiveScoreBoard(sport, date, true);
      } catch {
        return [];
      }
    }));
    for (const board of boards) {
      const hit = board.find((item) => item.id === id);
      if (hit && hit.home.name !== "待定" && hit.away.name !== "待定") {
        match = hit;
        break;
      }
    }
  }
  if (!match) throw new Error("比赛详情暂时无法读取");
  match = await preferListKickoff(match, eid, sport, detailSport, scoreboard.Esd || info.Esd);

  let events: MatchEvent[] = [];
  let stats: MatchStats | null = null;
  let lineups: MatchDetail["lineups"];
  let commentary: string[] = [];
  let extrasResult: Awaited<ReturnType<typeof loadEspnMatchExtras>> = null;
  if (football) {
    const extrasPromise = Promise.race([
      loadEspnMatchExtras(match).catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);
    const [facts, packedResult, commentaryResult, extras] = await Promise.all([
      loadLiveScoreMatchFacts(eid, match.state === "in", match.home.id, match.away.id, true).catch(() => null),
      loadLiveScoreLineups(eid).catch(() => null),
      loadLiveScoreCommentary(eid).catch(() => [] as string[]),
      extrasPromise,
    ]);
    commentary = commentaryResult;
    extrasResult = extras;
    if (facts) {
      const applied = applyLiveScoreFacts(match, facts);
      match.home = applied.home;
      match.away = applied.away;
      match.htHome = applied.htHome;
      match.htAway = applied.htAway;
      match.corners = applied.corners;
      match.yellowCards = applied.yellowCards;
      match.redCards = applied.redCards;
      stats = applied.stats;
      events = applied.events;
    }
    try {
      const packed = packedResult;
      if (!packed) throw new Error("lineups unavailable");
      lineups = packed.lineups;
      const subs = parseLineupSubs(packed.subs, match.home.id, match.away.id, lineups);
      if (subs.length) {
        const seen = new Set(events.map((event) => `${event.type}:${event.minute}:${event.player}`));
        for (const sub of subs) {
          const key = `${sub.type}:${sub.minute}:${sub.player}`;
          if (!seen.has(key)) events.push(sub);
        }
        events.sort((a, b) => minuteSort(a.minute) - minuteSort(b.minute));
      }
      if (lineups) {
        const stamp = (players: NonNullable<MatchDetail["lineups"]>["home"]) => players.map((player) => {
          const sub = subs.find((event) => {
            if (player.id && (event.playerOnId === player.id || event.playerOffId === player.id || event.playerId === player.id)) return true;
            if (player.aid && (event.playerOnId === player.aid || event.playerOffId === player.aid || event.playerId === player.aid)) return true;
            if (player.jersey && event.jersey && player.jersey === event.jersey) return true;
            return event.playerOn === player.name || event.playerOff === player.name || event.player === player.name;
          });
          return sub?.minute ? { ...player, subMinute: sub.minute } : player;
        });
        lineups = { ...lineups, home: stamp(lineups.home), away: stamp(lineups.away) };
      }
    } catch {
      lineups = undefined;
    }
  }

  if (football) {
    try {
      const extras = extrasResult;
      if (extras) {
        if (extras.commentary.length) commentary = extras.commentary;
        const roster = [...(lineups?.home || []), ...(lineups?.away || [])];
        const fullName = (raw: string) => {
          if (!raw) return raw;
          const fold = (value: string) => value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "");
          const needle = fold(raw);
          const hit = roster.find((player) => {
            const full = fold(player.name);
            return full === needle || full.includes(needle) || needle.includes(full) || player.name.toLowerCase().includes(raw.toLowerCase().replace(/^[a-z]\.\s*/i, ""));
          });
          // Keep the incident name when the lineup only has a shorter surname.
          if (hit?.name && fold(hit.name).length >= needle.length) return hit.name;
          return raw;
        };
        for (const event of events) {
          event.player = fullName(event.player);
          if (event.assist) event.assist = fullName(event.assist);
          if (event.playerOn) event.playerOn = fullName(event.playerOn);
          if (event.playerOff) event.playerOff = fullName(event.playerOff);
          if (!event.scoring || event.assist) continue;
          const hit = extras.events.find((item) => item.scoring && item.minute.replace(/'/g, "") === event.minute.replace(/'/g, "") && item.assist);
          if (hit?.assist) event.assist = fullName(hit.assist);
        }
        if (!events.some((event) => event.type === "sub") && extras.events.some((event) => event.type === "sub")) {
          events.push(...extras.events.filter((event) => event.type === "sub"));
          events.sort((a, b) => minuteSort(a.minute) - minuteSort(b.minute));
        }
        if (lineups) {
          const paint = (players: NonNullable<MatchDetail["lineups"]>["home"]) => players.map((player) => ({
            ...player,
            photo: player.photo || photoForName(extras.photos, player.name) || undefined,
          }));
          lineups = { ...lineups, home: paint(lineups.home), away: paint(lineups.away) };
        }
        if (extras.market) {
          match.market = extras.market;
        }
      }
    } catch {
      /* LiveScore incidents remain the source of truth if ESPN is unavailable */
    }
  }

  const detail: MatchDetail = {
    ...match,
    events: events.map((event) => normalizeUnnamedEvent(event, match.home.id, match.away.id)),
    stats,
    lineups,
    corners: match.home.corners != null && match.away.corners != null ? { home: match.home.corners, away: match.away.corners } : null,
    yellowCards: { home: match.home.yellow, away: match.away.yellow },
    redCards: { home: match.home.red, away: match.away.red },
    commentary: localizeEventLines(commentary.length ? commentary : events.map((event) => `${event.minute} ${event.text}${event.player ? ` · ${event.player}` : ""}`)),
  };
  if (detail.home.name !== "待定" && detail.away.name !== "待定") cacheSet(cacheKey, detail, DETAIL_TTL_MS);
  return detail;
}

export function liveScoreDateParam(date = formatSingaporeDate()): string {
  return date.replaceAll("-", "");
}
