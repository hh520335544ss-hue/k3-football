import { shortLeagueTag } from "./leagues";
import { formatSingaporeDate, formatSingaporeWeekday, inFootballMatchday, shiftSingaporeDate } from "./time";
import type { Match } from "./types";

export type HeatTier = 1 | 2 | 3;

interface HeatRule {
  tier: HeatTier;
  score: number;
  zh: string[];
  slugs: string[];
  pattern?: RegExp;
  country?: RegExp;
  reject?: RegExp;
}

const MINOR = /女足|女篮|女排|女子|女超|青年|预备|后备|U-?\d{2}|友谊|资格|\bwomen\b|\bwoman\b|\bladies\b|\bfemale\b/i;

const RULES: HeatRule[] = [
  { tier: 1, score: 100, zh: ["世界杯"], slugs: ["fifa.world"], pattern: /world cup|世界杯/i, country: /fifa|国际|世界杯|world/i, reject: /女|青年|u-?\d|预选/i },
  { tier: 1, score: 99, zh: ["欧洲杯"], slugs: ["uefa.euro"], pattern: /european championship|欧洲杯|uefa euro/i, country: /uefa|欧洲|欧洲杯/i, reject: /女|青年|u-?\d|篮球|预选|fiba|europe cup|eurocup|欧洲篮球/i },
  { tier: 1, score: 98, zh: ["美洲杯"], slugs: ["conmebol.america"], pattern: /copa america|美洲杯/i, country: /conmebol|美洲|南美|美洲杯/i, reject: /女|青年|u-?\d/i },
  { tier: 1, score: 98, zh: ["亚洲杯"], slugs: ["afc.asian.cup"], pattern: /asian cup|亚洲杯/i, country: /afc|亚洲|亚洲杯/i, reject: /女|青年|u-?\d|预选/i },
  { tier: 1, score: 98, zh: ["非洲杯"], slugs: ["caf.nations"], pattern: /africa cup|非洲杯|afcon/i, country: /caf|非洲|非洲杯/i, reject: /女|青年|u-?\d|预选/i },
  { tier: 1, score: 96, zh: ["欧冠"], slugs: ["uefa.champions"], pattern: /champions league|欧冠/i, country: /uefa|欧洲|欧冠/i, reject: /女|青年|u-?\d|篮球|资格|afc|亚冠|非冠|中北美|caf|concacaf|篮冠|grp\./i },
  { tier: 1, score: 95, zh: ["亚冠精英", "亚冠"], slugs: ["afc.champions"], pattern: /afc champions|亚冠精英|亚冠/i, country: /afc|亚洲|亚冠/i, reject: /女|青年|u-?\d|二级|two/i },
  { tier: 1, score: 94, zh: ["英超"], slugs: ["eng.1"], pattern: /english premier league|英格兰超级|英超/i, country: /英格兰|england|英超/i, reject: /女|青年|u-?\d|championship|英冠|伊拉克|iraq|埃及|egypt|印度|india|俄罗斯|russia|乌克兰|ukraine|苏格兰|scotland|威尔士|wales/i },
  { tier: 1, score: 93, zh: ["美职篮", "NBA"], slugs: ["nba"], pattern: /\bnba\b|美职篮/i, country: /nba|美职篮|美国|usa|united states/i, reject: /女|发展|g league|夏季/i },
  { tier: 1, score: 92, zh: ["西甲"], slugs: ["esp.1"], pattern: /laliga|la liga|西甲/i, country: /西班牙|spain|西甲/i, reject: /女|青年|u-?\d|laliga\s*2|laliga2|西乙|西班牙乙/i },
  { tier: 1, score: 90, zh: ["意甲"], slugs: ["ita.1"], pattern: /serie a|意甲/i, country: /意大利|italy|意甲/i, reject: /女|青年|u-?\d|serie b|意乙|巴西|brazil/i },
  { tier: 1, score: 88, zh: ["德甲"], slugs: ["ger.1"], pattern: /bundesliga|德甲/i, country: /德国|germany|德甲/i, reject: /女|青年|u-?\d|2\.?\s*bundesliga|德乙|奥地利|austria/i },
  { tier: 1, score: 86, zh: ["法甲"], slugs: ["fra.1"], pattern: /ligue 1|法甲/i, country: /法国|france|法甲/i, reject: /女|青年|u-?\d|ligue 2|法乙/i },
  { tier: 1, score: 84, zh: ["欧联"], slugs: ["uefa.europa"], pattern: /europa league|欧联/i, country: /uefa|欧洲|欧联/i, reject: /女|青年|conference|欧协|资格/i },
  { tier: 1, score: 82, zh: ["欧协联"], slugs: ["uefa.europa.conf"], pattern: /conference league|欧协联/i, country: /uefa|欧洲|欧协/i, reject: /女|青年|资格/i },
  { tier: 1, score: 81, zh: ["意超杯"], slugs: ["ita.super_cup"], pattern: /supercoppa|意大利超级杯|意超杯/i, country: /意大利|italy|意超杯/i },
  { tier: 1, score: 80, zh: ["足总杯", "英足总杯"], slugs: ["eng.fa"], pattern: /\bfa cup\b|足总杯/i, country: /英格兰|england|足总杯|英足总/i, reject: /女|青年/i },
  { tier: 1, score: 80, zh: ["联赛杯", "英联杯"], slugs: ["eng.league_cup"], pattern: /league cup|carabao|efl cup|联赛杯|英联杯/i, country: /英格兰|england|英联杯|carabao|efl|联赛杯/i, reject: /女|青年|泰国|thailand|thai|泰联杯/i },
  { tier: 1, score: 80, zh: ["国王杯"], slugs: ["esp.copa_del_rey"], pattern: /copa del rey|国王杯/i, country: /西班牙|spain|国王杯/i, reject: /女|青年/i },
  { tier: 1, score: 80, zh: ["意大利杯"], slugs: ["ita.coppa_italia"], pattern: /coppa italia|意大利杯/i, country: /意大利|italy|意大利杯/i, reject: /女|青年/i },
  { tier: 1, score: 80, zh: ["德国杯"], slugs: ["ger.dfb_pokal"], pattern: /dfb[-\s]?pokal|德国杯/i, country: /德国|germany|德国杯/i, reject: /女|青年/i },
  { tier: 1, score: 79, zh: ["葡萄牙杯"], slugs: ["por.taca", "por.taca.portugal", "ls:葡萄牙:葡萄牙杯"], pattern: /ta[cç]a de portugal|portugal cup|葡萄牙杯/i, country: /葡萄牙|portugal|葡萄牙杯/i, reject: /女|青年/i },
  { tier: 1, score: 80, zh: ["天皇杯"], slugs: ["jpn.emperor", "jpn.emperors_cup", "ls:日本:天皇杯"], pattern: /emperor'?s?\s*cup|japan\s*fa\s*cup|天皇杯/i, country: /日本|japan|天皇杯/i, reject: /女|青年|u-?\d/i },
  { tier: 1, score: 78, zh: ["中职篮", "CBA"], slugs: ["cba"], pattern: /\bcba\b|中职篮/i, country: /cba|中职篮|中国|china/i, reject: /女|青年/i },
  { tier: 1, score: 76, zh: ["葡超"], slugs: ["por.1"], pattern: /primeira|liga portugal|葡超/i, country: /葡萄牙|portugal|葡超/i, reject: /女|青年|liga portugal 2|葡甲/i },
  { tier: 1, score: 74, zh: ["荷甲"], slugs: ["ned.1"], pattern: /eredivisie|荷甲/i, country: /荷兰|netherlands|holland|荷甲/i, reject: /女|青年|eerste|荷乙/i },
  { tier: 1, score: 73, zh: ["欧篮联"], slugs: ["euroleague"], pattern: /euroleague|欧篮联/i, country: /欧篮|euroleague|europe/i, reject: /女|青年/i },
  { tier: 2, score: 62, zh: ["英冠"], slugs: ["eng.2"], pattern: /championship|英冠/i, country: /英格兰|england|英冠/i, reject: /女|青年|scottish|苏冠|wales|威尔士|威冠|威超/i },
  { tier: 2, score: 61, zh: ["英甲"], slugs: ["eng.3"], pattern: /league one|league 1|英甲/i, country: /英格兰|england|英甲/i, reject: /女|青年|league two|英乙/i },
  { tier: 2, score: 60, zh: ["苏超"], slugs: ["sco.1"], pattern: /scottish premiership|苏超/i, country: /苏格兰|scotland|苏超/i, reject: /女|青年|championship|苏冠/i },
  { tier: 2, score: 58, zh: ["土超"], slugs: ["tur.1"], pattern: /super lig|土超/i, country: /土耳其|turkey|土超/i, reject: /女|青年|1\. lig|土甲/i },
  { tier: 2, score: 57, zh: ["沙特联"], slugs: ["ksa.1"], pattern: /saudi pro league|沙特联/i, country: /沙特|saudi|沙特联/i, reject: /女|青年|超杯/i },
  { tier: 2, score: 56, zh: ["巴甲"], slugs: ["bra.1"], pattern: /brasileir|巴甲/i, country: /巴西|brazil|巴甲/i, reject: /女|青年|serie b|巴乙/i },
  { tier: 2, score: 55, zh: ["阿甲"], slugs: ["arg.1"], pattern: /liga profesional|阿甲/i, country: /阿根廷|argentina|阿甲/i, reject: /女|青年/i },
  { tier: 2, score: 54, zh: ["中超"], slugs: ["chn.1"], pattern: /chinese super|中超/i, country: /中国|china|中超/i, reject: /女|青年|中甲/i },
  { tier: 2, score: 53, zh: ["美职联"], slugs: ["usa.1"], pattern: /\bmls\b|美职联|major league soccer/i, country: /美国|usa|mls|美职联/i, reject: /女|青年/i },
  { tier: 2, score: 52, zh: ["日职"], slugs: ["jpn.1"], pattern: /j\.?\s*league|日职|j1/i, country: /日本|japan|日职/i, reject: /女|青年|j2|j3|日乙/i },
  { tier: 2, score: 51, zh: ["韩K联"], slugs: ["kor.1"], pattern: /k league 1|韩k联|k联赛/i, country: /韩国|korea|韩k|k联/i, reject: /女|青年|k league 2|k2/i },
  { tier: 2, score: 50, zh: ["澳超"], slugs: ["aus.1"], pattern: /a-league|澳超/i, country: /澳大利亚|australia|澳超/i, reject: /女|青年/i },
  { tier: 2, score: 49, zh: ["比甲"], slugs: ["bel.1"], pattern: /belgian pro|比甲/i, country: /比利时|belgium|比甲/i, reject: /女|青年/i },
  { tier: 2, score: 48, zh: ["瑞超"], slugs: ["swe.1"], pattern: /allsvenskan|瑞超/i, country: /瑞典|sweden|瑞超/i, reject: /女|青年/i },
  { tier: 2, score: 47, zh: ["土杯"], slugs: ["tur.cup"], pattern: /turkish cup|土杯/i, country: /土耳其|turkey|土杯/i, reject: /女|青年|资格/i },
  { tier: 2, score: 46, zh: ["墨超"], slugs: ["mex.1"], pattern: /liga mx|墨超/i, country: /墨西哥|mexico|墨超/i, reject: /女|青年/i },
  { tier: 2, score: 45, zh: ["希腊超", "希超"], slugs: ["gre.1"], pattern: /greek super|希腊超|希超/i, country: /希腊|greece|希腊超|希超/i, reject: /女|青年/i },
  { tier: 2, score: 44, zh: ["挪超"], slugs: ["nor.1"], pattern: /eliteserien|挪超/i, country: /挪威|norway|挪超/i, reject: /女|青年|附加/i },
  { tier: 2, score: 43, zh: ["埃及超"], slugs: ["egy.1"], pattern: /egyptian premier|埃及超/i, country: /埃及|egypt|埃及超/i, reject: /女|青年|乙/i },
  { tier: 2, score: 42, zh: ["摩洛哥超"], slugs: ["mar.1"], pattern: /botola|gnf\s*1|摩洛哥超/i, country: /摩洛哥|morocco|摩洛哥超/i, reject: /女|青年|甲|gnf\s*2|botola 2/i },
  { tier: 2, score: 41, zh: ["以色列杯"], slugs: ["isr.cup"], pattern: /israel.*cup|以色列杯|state cup/i, country: /以色列|israel|以色列杯/i, reject: /女|青年/i },
];

function blobOf(match: Match): string {
  return `${match.leagueSlug} ${match.leagueNameZh} ${match.leagueName}`;
}

function isMinor(match: Match): boolean {
  return MINOR.test(`${match.leagueNameZh} ${match.leagueName} ${match.home.nameZh} ${match.away.nameZh} ${match.home.name} ${match.away.name}`);
}

function ruleHits(rule: HeatRule, match: Match, tag: string): boolean {
  const raw = blobOf(match);
  if (rule.reject?.test(raw)) return false;
  if (rule.zh.includes(match.leagueNameZh) || rule.zh.includes(tag)) {
    if (rule.country && !rule.country.test(raw) && !rule.slugs.includes(match.leagueSlug)) return false;
    return true;
  }
  if (rule.slugs.includes(match.leagueSlug)) return true;
  if (!rule.pattern?.test(raw)) return false;
  return Boolean(rule.country?.test(raw));
}

export function heatOf(match: Match): { tier: HeatTier; score: number } {
  if (isMinor(match)) return { tier: 3, score: 4 };
  const tag = shortLeagueTag(match.leagueNameZh, match.leagueName);
  for (const rule of RULES) {
    if (ruleHits(rule, match, tag)) return { tier: rule.tier, score: rule.score };
  }
  return { tier: 3, score: 12 };
}

export function heatTier(match: Match): HeatTier {
  return heatOf(match).tier;
}

export function heatScore(match: Match): number {
  return heatOf(match).score;
}

export function isHotMatch(match: Match): boolean {
  return heatTier(match) <= 2;
}

function stateRank(match: Match): number {
  if (match.state === "in") return 0;
  if (match.state === "pre") return 1;
  if (match.state === "post") return 2;
  return 3;
}

/** 即时列表：热门置顶，已完场的 T1/T2 排在普通未开赛之前，避免当天大战被低级别赛程淹没。 */
export function pinStarredFirst<T extends { id: string; state?: string; kickoff?: string }>(list: T[], stars: string[]): T[] {
  if (!stars.length || list.length < 2) return list;
  const starred = new Set(stars);
  const pinned: T[] = [];
  const rest: T[] = [];
  for (const item of list) (starred.has(item.id) ? pinned : rest).push(item);
  const rank = (item: T) => (item.state === "in" ? 0 : item.state === "pre" ? 1 : 2);
  pinned.sort((a, b) => rank(a) - rank(b) || String(a.kickoff || "").localeCompare(String(b.kickoff || "")));
  return pinned.length ? [...pinned, ...rest] : list;
}

export type InstantSection = "star" | "focus" | "schedule";

export function instantSection(match: Match, stars: string[], pinStars: boolean): InstantSection {
  if (pinStars && stars.includes(match.id)) return "star";
  if (match.state === "in") return "focus";
  if (isHotMatch(match) && (match.state === "pre" || match.state === "post")) return "focus";
  return "schedule";
}

function byKickoff(a: Match, b: Match): number {
  return a.kickoff.localeCompare(b.kickoff) || a.id.localeCompare(b.id);
}

/** 今日赛程日：新加坡当天，以及次日 11:00 前的凌晨场。 */
export function onTodaySlate(match: Match, today = formatSingaporeDate()): boolean {
  return inFootballMatchday(match.singaporeDate, match.kickoffTime, today);
}

function slateRank(match: Match, today = formatSingaporeDate()): number {
  return onTodaySlate(match, today) ? 0 : 1;
}

function liveThenKickoff(a: Match, b: Match): number {
  return Number(b.state === "in") - Number(a.state === "in") || byKickoff(a, b);
}

function liveRank(match: Match): number {
  if (match.state !== "in") return 1;
  return isHotMatch(match) ? 0 : 1;
}

function upcomingHotRank(match: Match, today = formatSingaporeDate()): number {
  if (!isHotMatch(match) || match.state !== "pre") return 2;
  return onTodaySlate(match, today) ? 0 : 1;
}

/** 首页信息流：滚球优先，今日热门未开赛紧随其后，完场热门排在未开赛之后。 */
export function compareHomeFeed(a: Match, b: Match, footballChannel: boolean): number {
  const today = formatSingaporeDate();
  const rank = (match: Match) => {
    if (match.state === "in") return isHotMatch(match) ? 0 : 1;
    if (isHotMatch(match) && match.state === "pre" && onTodaySlate(match, today)) return 2;
    if (isHotMatch(match) && match.state === "pre") return 3;
    if (isHotMatch(match) && match.state === "post" && onTodaySlate(match, today)) return 4;
    if (isHotMatch(match) && match.state === "post") return 5;
    return 6;
  };
  const rankA = rank(a);
  const rankB = rank(b);
  if (rankA !== rankB) return rankA - rankB;
  if (rankA <= 5) {
    if (!footballChannel) {
      const todayA = a.singaporeDate === today ? 0 : 1;
      const todayB = b.singaporeDate === today ? 0 : 1;
      if (todayA !== todayB) return todayA - todayB;
    }
    const heat = heatScore(b) - heatScore(a);
    if (heat) return heat;
    return a.kickoff.localeCompare(b.kickoff) || a.id.localeCompare(b.id);
  }
  const day = Number(onTodaySlate(b, today)) - Number(onTodaySlate(a, today));
  return day || (footballChannel ? compareInstant(a, b) : compareHotFirst(a, b));
}

/** 即时列表：关注置顶、滚球、今日热门未开赛，再按开赛时间排列其余场次。 */
export function arrangeInstantList(list: Match[], stars: string[], pinStars: boolean): Match[] {
  const starredIds = new Set(pinStars ? stars : []);
  const starred: Match[] = [];
  const live: Match[] = [];
  const upcomingHot: Match[] = [];
  const rest: Match[] = [];
  for (const match of list) {
    if (starredIds.has(match.id)) starred.push(match);
    else if (match.state === "in") live.push(match);
    else if (isHotMatch(match) && match.state === "pre") upcomingHot.push(match);
    else rest.push(match);
  }
  starred.sort(liveThenKickoff);
  const today = formatSingaporeDate();
  live.sort((a, b) => liveRank(a) - liveRank(b) || byKickoff(a, b));
  upcomingHot.sort((a, b) => upcomingHotRank(a, today) - upcomingHotRank(b, today) || heatScore(b) - heatScore(a) || byKickoff(a, b));
  rest.sort((a, b) => {
    const hotPost = Number(isHotMatch(b) && b.state === "post") - Number(isHotMatch(a) && a.state === "post");
    if (hotPost) return hotPost;
    return byKickoff(a, b);
  });
  return [...starred, ...live, ...upcomingHot, ...rest];
}

/** 即时：滚球优先，然后今日热门未开赛，再按开球时间列出其余场次。 */
export function compareInstant(a: Match, b: Match): number {
  const today = formatSingaporeDate();
  const bucket = (match: Match) => {
    if (match.state === "in") return 0;
    if (isHotMatch(match) && match.state === "pre") return 1;
    if (isHotMatch(match) && match.state === "post") return 2;
    if (match.state === "pre") return 3;
    if (match.state === "post") return 4;
    return 5;
  };
  const group = bucket(a) - bucket(b);
  if (group) return group;
  if (bucket(a) === 0) {
    const live = liveRank(a) - liveRank(b);
    if (live) return live;
  }
  if (bucket(a) === 1) {
    const slate = upcomingHotRank(a, today) - upcomingHotRank(b, today);
    if (slate) return slate;
    const heat = heatScore(b) - heatScore(a);
    if (heat) return heat;
  }
  return a.kickoff.localeCompare(b.kickoff) || a.id.localeCompare(b.id);
}

export function compareHotFirst(a: Match, b: Match): number {
  const bucket = (match: Match) => {
    const hot = isHotMatch(match);
    if (match.state === "in") return hot ? 0 : 1;
    if (match.state === "pre" && hot) return 2;
    if (match.state === "post" && hot) return 3;
    if (match.state === "pre") return 4;
    if (match.state === "post") return 5;
    return 6;
  };
  const group = bucket(a) - bucket(b);
  if (group) return group;
  if (isHotMatch(a) || isHotMatch(b)) {
    const heat = heatScore(b) - heatScore(a);
    if (heat) return heat;
  }
  return a.kickoff.localeCompare(b.kickoff) || a.id.localeCompare(b.id);
}

/** 今日焦点快捷条：当天热门场次，未开和进行中的大赛排在完场之前，避免被滚球列表挤出首屏。 */
export function todayFocusMatches(list: Match[], limit = 8, today = formatSingaporeDate()): Match[] {
  const rank = (match: Match) => (match.state === "in" ? 0 : match.state === "pre" ? 1 : 2);
  return list
    .filter((match) => isHotMatch(match) && onTodaySlate(match, today))
    .sort((a, b) => rank(a) - rank(b) || heatScore(b) - heatScore(a) || byKickoff(a, b))
    .slice(0, limit);
}

export function pickFeaturedMatch(matches: Match[]): Match | null {
  if (!matches.length) return null;
  const hot = matches.filter(isHotMatch);
  const upcomingHot = hot.filter((match) => match.state === "in" || match.state === "pre");
  const pool = upcomingHot.length ? upcomingHot : hot.length ? hot : matches.filter((match) => match.state === "in" || match.state === "pre");
  const source = pool.length ? pool : matches;
  const today = formatSingaporeDate();
  return [...source].sort((a, b) => {
    const day = slateRank(a, today) - slateRank(b, today);
    if (day) return day;
    const heat = heatScore(b) - heatScore(a);
    if (heat) return heat;
    const state = stateRank(a) - stateRank(b);
    if (state) return state;
    return a.kickoff.localeCompare(b.kickoff);
  })[0];
}

function hotLabelDate(match: Match): string {
  if (match.kickoffTime && match.kickoffTime < "11:00" && match.singaporeDate) return shiftSingaporeDate(match.singaporeDate, -1);
  return match.singaporeDate;
}

export function dailyHotLabels(matches: Match[]): Map<string, string> {
  const byDate = new Map<string, Match[]>();
  for (const match of matches) {
    if (!isHotMatch(match) || !match.singaporeDate) continue;
    const date = hotLabelDate(match);
    const list = byDate.get(date) || [];
    list.push(match);
    byDate.set(date, list);
  }
  const labels = new Map<string, string>();
  for (const [date, list] of byDate) {
    list.sort((a, b) => a.kickoff.localeCompare(b.kickoff) || a.id.localeCompare(b.id));
    const weekday = formatSingaporeWeekday(date);
    list.forEach((match, index) => {
      labels.set(match.id, `${weekday}${String(index + 1).padStart(3, "0")}`);
    });
  }
  return labels;
}
