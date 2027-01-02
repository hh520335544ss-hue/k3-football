import { canonicalLeagueLabel, championsLeagueZh } from "./league-labels";
import { polishLeagueName } from "./league-polish";
import { isEnglandPremier } from "./zh-names";

export interface LeagueMeta {
  id: string;
  slug: string;
  name: string;
  nameZh: string;
  color: string;
}

const LEAGUES: LeagueMeta[] = [
  { id: "700", slug: "eng.1", name: "English Premier League", nameZh: "英超", color: "#6d28d9" },
  { id: "3914", slug: "eng.2", name: "English Championship", nameZh: "英冠", color: "#1d4e89" },
  { id: "3915", slug: "eng.3", name: "English League One", nameZh: "英甲", color: "#0f766e" },
  { id: "3925", slug: "eng.4", name: "English League Two", nameZh: "英乙", color: "#3f6212" },
  { id: "18481", slug: "eng.trophy", name: "English EFL Trophy", nameZh: "英锦赛", color: "#a16207" },
  { id: "3913", slug: "eng.fa", name: "English FA Cup", nameZh: "足总杯", color: "#b42318" },
  { id: "3923", slug: "eng.league_cup", name: "English League Cup", nameZh: "联赛杯", color: "#9a3412" },
  { id: "740", slug: "esp.1", name: "Spanish LALIGA", nameZh: "西甲", color: "#ea580c" },
  { id: "3921", slug: "esp.2", name: "Spanish LALIGA 2", nameZh: "西乙", color: "#c2410c" },
  { id: "730", slug: "ita.1", name: "Italian Serie A", nameZh: "意甲", color: "#1d4ed8" },
  { id: "8103", slug: "ita.super_cup", name: "Italian Supercoppa", nameZh: "意超杯", color: "#1e40af" },
  { id: "720", slug: "ger.1", name: "German Bundesliga", nameZh: "德甲", color: "#dc2626" },
  { id: "3950", slug: "ger.2", name: "German 2. Bundesliga", nameZh: "德乙", color: "#b91c1c" },
  { id: "710", slug: "fra.1", name: "French Ligue 1", nameZh: "法甲", color: "#1e3a8a" },
  { id: "715", slug: "por.1", name: "Portuguese Primeira Liga", nameZh: "葡超", color: "#15803d" },
  { id: "725", slug: "ned.1", name: "Dutch Eredivisie", nameZh: "荷甲", color: "#ea580c" },
  { id: "3946", slug: "tur.1", name: "Turkish Super Lig", nameZh: "土超", color: "#e11d48" },
  { id: "3907", slug: "bel.1", name: "Belgian Pro League", nameZh: "比甲", color: "#ca8a04" },
  { id: "745", slug: "sco.1", name: "Scottish Premiership", nameZh: "苏超", color: "#0369a1" },
  { id: "8316", slug: "ind.1", name: "Indian Super League", nameZh: "印超", color: "#047857" },
  { id: "21231", slug: "ksa.1", name: "Saudi Pro League", nameZh: "沙特联", color: "#166534" },
  { id: "3906", slug: "aus.1", name: "Australian A-League Men", nameZh: "澳超", color: "#ea580c" },
  { id: "18992", slug: "aus.w.1", name: "Australian A-League Women", nameZh: "澳女足", color: "#c2410c" },
  { id: "770", slug: "usa.1", name: "MLS", nameZh: "美职联", color: "#be123c" },
  { id: "3922", slug: "mex.1", name: "Liga MX", nameZh: "墨超", color: "#15803d" },
  { id: "630", slug: "bra.1", name: "Brazilian Serie A", nameZh: "巴甲", color: "#16a34a" },
  { id: "7450", slug: "arg.1", name: "Argentine Liga Profesional", nameZh: "阿甲", color: "#0284c7" },
  { id: "775", slug: "uefa.champions", name: "UEFA Champions League", nameZh: "欧冠", color: "#1e3a8a" },
  { id: "776", slug: "uefa.europa", name: "UEFA Europa League", nameZh: "欧联", color: "#c2410c" },
  { id: "20296", slug: "uefa.europa.conf", name: "UEFA Conference League", nameZh: "欧协联", color: "#15803d" },
  { id: "2395", slug: "fifa.world", name: "FIFA World Cup", nameZh: "世界杯", color: "#854d0e" },
  { id: "19834", slug: "club.friendly", name: "Club Friendly", nameZh: "俱乐部友谊赛", color: "#475569" },
  { id: "23541", slug: "fifa.friendly", name: "International Friendly", nameZh: "国际友谊赛", color: "#334155" },
  { id: "3937", slug: "rsa.1", name: "South African Premiership", nameZh: "南非超", color: "#166534" },
  { id: "3928", slug: "gre.1", name: "Greek Super League", nameZh: "希超", color: "#1d4ed8" },
  { id: "3945", slug: "chn.1", name: "Chinese Super League", nameZh: "中超", color: "#b91c1c" },
  { id: "2321", slug: "jpn.1", name: "Japanese J.League", nameZh: "日职", color: "#be123c" },
  { id: "3930", slug: "kor.1", name: "Korean K League 1", nameZh: "韩K联", color: "#1d4ed8" },
  { id: "19989", slug: "nor.1.promotion.relegation", name: "Norwegian Eliteserien Promotion/Relegation Playoffs", nameZh: "挪超附加", color: "#0f766e" },
  { id: "18505", slug: "ind.2", name: "Indian Football League", nameZh: "印联", color: "#047857" },
  { id: "3955", slug: "gre.1", name: "Greek Super League", nameZh: "希超", color: "#1d4ed8" },
  { id: "3940", slug: "sco.2", name: "Scottish Championship", nameZh: "苏冠", color: "#0369a1" },
  { id: "4005", slug: "crc.1", name: "Costa Rican Primera Division", nameZh: "哥斯甲", color: "#b45309" },
];

const BY_ID = new Map(LEAGUES.map((l) => [l.id, l]));
const BY_SLUG = new Map(LEAGUES.map((l) => [l.slug, l]));

const PALETTE = ["#0f766e", "#1d4ed8", "#b45309", "#be123c", "#6d28d9", "#047857", "#0369a1", "#a16207"];

export function colorForLeague(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

export function leagueById(id: string): LeagueMeta | undefined {
  return BY_ID.get(id);
}

export function leagueBySlug(slug: string): LeagueMeta | undefined {
  return BY_SLUG.get(slug);
}

/** 详情积分榜只用已收录的联赛 slug。青年赛、友谊赛没有可靠积分榜时返回空。 */
export function standingsSlugForMatch(match: { leagueSlug?: string; leagueId?: string; leagueNameZh?: string; leagueName?: string }): string {
  const blob = `${match.leagueNameZh || ""} ${match.leagueName || ""}`;
  if (/U-?\d{2}|青年|预备|后备|友谊|friendly/i.test(blob)) return "";
  if (match.leagueSlug && BY_SLUG.has(match.leagueSlug)) return match.leagueSlug;
  const byId = match.leagueId ? BY_ID.get(match.leagueId) : undefined;
  if (byId?.slug) return byId.slug;
  const zh = (match.leagueNameZh || "").trim();
  if (!zh) return "";
  const hit = LEAGUES.find((league) => league.nameZh === zh);
  return hit?.slug || "";
}

export function listLeagues(): LeagueMeta[] {
  const seen = new Set<string>();
  return LEAGUES.filter((league) => {
    if (seen.has(league.slug)) return false;
    seen.add(league.slug);
    return true;
  });
}

export function rememberLeague(meta: LeagueMeta): void {
  if (!BY_ID.has(meta.id)) {
    LEAGUES.push(meta);
    BY_ID.set(meta.id, meta);
  }
  if (meta.slug && !BY_SLUG.has(meta.slug)) BY_SLUG.set(meta.slug, meta);
}

export function zhLeagueName(slug: string, fallback: string): string {
  return BY_SLUG.get(slug)?.nameZh || fallback;
}

const SHORT_TAGS: Array<[RegExp, string]> = [
  [/eliteserien|norwegian|挪威|挪超/i, "挪超"],
  [/promotion|relegation|附加|playoff/i, "附加"],
  [/friendly|友谊/i, "友谊赛"],
  [/english premier league|英格兰超级|英超/i, "英超"],
  [/laliga\s*2|laliga2|西乙|西班牙乙/i, "西乙"],
  [/laliga|西甲/i, "西甲"],
  [/serie a|意甲/i, "意甲"],
  [/bundesliga|德甲/i, "德甲"],
  [/ligue 1|法甲/i, "法甲"],
  [/primeira|liga portugal|portuguese liga|葡超/i, "葡超"],
  [/super lig|土超/i, "土超"],
  [/saudi|沙特/i, "沙特联"],
  [/indian super|印超/i, "印超"],
  [/afc.*champions|亚冠/i, "亚冠"],
  [/caf.*champions|非冠/i, "非冠"],
  [/concacaf.*champions|中北美冠/i, "中北美冠"],
  [/champions league|欧冠/i, "欧冠"],
  [/europa league|欧联/i, "欧联"],
  [/eliteserien|norwegian|挪超/i, "挪超"],
  [/scottish championship|苏冠/i, "苏冠"],
  [/greek super|希腊超|希超/i, "希超"],
  [/indian football|印联/i, "印联"],
];

export function shortLeagueTag(nameZh: string, name = ""): string {
  const continental = championsLeagueZh(`${nameZh} ${name}`);
  if (continental) return continental;
  const labeled = canonicalLeagueLabel(`${nameZh} ${name}`);
  if (labeled) return labeled;
  if (/英国Baller/.test(nameZh)) return nameZh;
  const polished = polishLeagueName(nameZh, name);
  const zh = (polished || nameZh || "").trim();
  if (zh === "FIBA欧洲杯") return "FIBA欧杯";
  const grouped = zh.match(/^(篮冠联|欧协杯|FIBA欧洲杯|利比亚超)\s*([A-H]组)$/);
  if (grouped) return grouped[1] === "FIBA欧洲杯" ? `FIBA ${grouped[2]}` : grouped[1] === "利比亚超" ? `利比亚${grouped[2]}` : `${grouped[1].replace("联", "").replace("杯", "")}${grouped[2]}`;
  if (zh === "菲篮杯季后赛") return "菲篮杯";
  if (zh === "英依联北") return "英依联北";
  if (zh && /[\u4e00-\u9fff]/.test(zh) && zh.length <= 8 && !/[A-Za-z]{3,}/.test(zh) && !/[-–—]$/.test(zh)) {
    if (zh === "俱乐部友谊赛" || zh === "国际友谊赛") return "友谊赛";
    return zh;
  }
  const blob = `${zh} ${name}`;
  if (/eliteserien|norwegian|挪/i.test(blob) && /promotion|relegation|附加|playoff/i.test(blob)) return "挪超附加";
  if (isEnglandPremier(blob)) return "英超";
  if (/premier league/i.test(blob) && /iraq|伊拉克/i.test(blob)) return "伊拉克超";
  if (/premier league/i.test(blob) && /india|印度/i.test(blob)) return "印度超";
  if (/premier league/i.test(blob) && /egypt|埃及/i.test(blob)) return "埃及超";
  if (/premier league/i.test(blob) && /russia|俄罗斯/i.test(blob)) return "俄超";
  if (/premier league/i.test(blob) && /ukraine|乌克兰/i.test(blob)) return "乌超";
  if (/premier league|premiership/i.test(blob) && /scotland|苏格兰/i.test(blob)) return "苏超";
  for (const [pattern, tag] of SHORT_TAGS) {
    if (pattern.test(blob)) return tag;
  }
  if (zh && /[\u4e00-\u9fff]/.test(zh)) return zh.replace(/\s*·\s*/g, "").replace(/[A-Za-z]{3,}/g, "").replace(/[-–—]+$/g, "") || "联赛";
  for (const [pattern, tag] of SHORT_TAGS) {
    if (pattern.test(name)) return tag;
  }
  return "联赛";
}
