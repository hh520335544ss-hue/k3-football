import { cacheGet, cacheGetStale, cacheSet } from "./cache";
import { DISPLAY_TZ } from "./time";

export const NEWS_CATEGORIES = [
  "all",
  "football",
  "basketball",
  "baseball",
  "volleyball",
  "tennis",
  "table_tennis",
  "badminton",
  "stars",
] as const;

export const NEWS_TOPICS = ["all", "results", "highlights", "injuries", "performance"] as const;

export type NewsCategory = (typeof NEWS_CATEGORIES)[number];
export type NewsTopic = (typeof NEWS_TOPICS)[number];
export type NewsBadge = "injuries" | "highlights" | "results" | "stars" | "performance";

export interface NewsItem {
  id: string;
  title: string;
  summary: string;
  source: string;
  url: string;
  publishedAt: string;
  timeLabel: string;
  category: Exclude<NewsCategory, "all">;
  categoryLabel: string;
  topic: NewsBadge;
  topicLabel: string;
}

const NEWS_TTL_MS = 5 * 60_000;
const FALLBACK_TTL_MS = 60_000;
const UA = "Mozilla/5.0 (compatible; LvyinDingpan/1.0)";
const GOOGLE_CONCURRENCY = 6;
let googleActive = 0;
const googleWaiters: Array<() => void> = [];

const QUERIES: Record<Exclude<NewsCategory, "all">, string> = {
  football: "足球 OR 英超 OR 欧冠 OR 西甲 OR 意甲",
  basketball: "篮球 OR NBA OR CBA",
  baseball: "棒球 OR MLB OR 大谷翔平",
  volleyball: "排球 OR 女排 OR 男排",
  tennis: "网球 OR ATP OR WTA OR 郑钦文",
  table_tennis: "乒乓球 OR WTT OR 孙颖莎 OR 王楚钦",
  badminton: "羽毛球 OR BWF OR 羽联",
  stars: "(梅西 OR C罗 OR 姆巴佩 OR 哈兰德 OR 詹姆斯 OR 库里 OR 球星) (伤病 OR 伤停 OR 停赛 OR 进球 OR 帽子戏法 OR 绝杀 OR 世界波 OR 助攻 OR 表现 OR 转会 OR 加盟 OR 里程碑)",
};

const TOPIC_QUERIES: Record<Exclude<NewsTopic, "all">, string> = {
  results: "战报 OR 赢球 OR 逆转 OR 绝杀 OR 击败",
  highlights: "世界波 OR 经典进球 OR 精彩集锦 OR 戴帽 OR 破门",
  injuries: "受伤 OR 伤缺 OR 伤停 OR 休战 OR 复出 OR 停赛",
  performance: "表现 OR 助攻 OR 得分 OR 高光 OR MVP OR 两双 OR 三双 OR 里程碑",
};

const LABELS: Record<Exclude<NewsCategory, "all">, string> = {
  football: "足球",
  basketball: "篮球",
  baseball: "棒球",
  volleyball: "排球",
  tennis: "网球",
  table_tennis: "乒乓球",
  badminton: "羽毛球",
  stars: "球星",
};

const TOPIC_LABELS: Record<NewsBadge, string> = {
  injuries: "伤病",
  highlights: "进球集锦",
  results: "战报",
  stars: "球星",
  performance: "球星表现",
};

const STAR_TOPIC_LABELS: Record<NewsBadge, string> = {
  injuries: "伤病停赛",
  highlights: "经典进球",
  results: "球星表现",
  stars: "球星表现",
  performance: "球星表现",
};

const ESPN_NEWS: Partial<Record<Exclude<NewsCategory, "all">, string[]>> = {
  football: ["https://site.api.espn.com/apis/site/v2/sports/soccer/all/news"],
  basketball: ["https://site.api.espn.com/apis/site/v2/sports/basketball/nba/news"],
  baseball: ["https://site.api.espn.com/apis/site/v2/sports/baseball/mlb/news"],
  tennis: ["https://site.api.espn.com/apis/site/v2/sports/tennis/atp/news"],
  stars: [
    "https://site.api.espn.com/apis/site/v2/sports/soccer/all/news",
    "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/news",
  ],
};

const SPORT_ORDER: Array<Exclude<NewsCategory, "all">> = [
  "football",
  "basketball",
  "stars",
  "tennis",
  "baseball",
  "volleyball",
  "table_tennis",
  "badminton",
];

const STAR_NAMES = /梅西(?!阿斯)|C罗|C朗|克里斯蒂亚诺|姆巴佩|哈兰德|詹姆斯|老詹|库里|内马尔|贝林厄姆|贝林汉姆|凯恩|德布劳内|萨拉赫|维尼修斯|杜兰特|东契奇|约基奇|字母哥|孙兴慜|莫德里奇|莱万|本泽马|亚马尔|佩德里|福登|萨卡|武磊|孙颖莎|王楚钦|郑钦文|大谷翔平|大谷|哈登|樊振东|马龙/;
const MATCH_ACTION = /伤病|受伤|伤停|伤缺|停赛|禁赛|缺阵|手术|休战|复出|进球|破门|世界波|帽子戏法|戴帽|绝杀|助攻|表现|集锦|高光|MVP|转会|加盟|签约|续约|官宣|里程碑|千球|两双|三双|得分|制胜|首秀|大四喜|梅开二度|击败|战胜|取胜|不敌|战平|绝平|扳平|夺冠|晋级|出局|首发|替补|金靴|最佳|纪录|零封|扑救|红牌|离队|租借|解约|回归|大胜|逆转|\d+\s*球|\d+\s*分/;
const GOSSIP = /微博|八卦|绯闻|恋情|女友|男友|分手|出轨|离婚|娱乐圈|综艺|写真|穿搭|红毯|造型|时尚|狗仔|爆料恋|超话|私生活|约会/;
const LIFESTYLE = /火锅|哈手|宝宝|好乖|呆呆|献唱|社交平台|必点|吃什么|穿搭|综艺|写真|红毯|造型|商业契约|跨立场|私生活|恋情|哄笑|好开心|解压|话痨|定海神针|祖国的骄傲|跨界|网球首秀|打网球|爱马仕|名牌包|萌/;
const VIDEO_DUMP = /比赛视频|全场视频|视频集锦|全程视频|录像回放|高清视频|比赛录像/;
const SCORE_ONLY = /^[\d０-９\s:：\-–—－,，、.．/比]+$/;
const BARE_EVENT = /^(?:\d{8}｜)?(?:\d{4})?.{0,18}(?:总决赛|超级联赛总决赛|俱乐部超级联赛总决赛|俱乐部超级联赛)$/;
const BARE_FIXTURE = /^(?:英超|西甲|意甲|德甲|法甲|欧冠|NBA|乒超)?[:：]?\s*[\u4e00-\u9fffA-Za-z0-9 .·]+VS[\u4e00-\u9fffA-Za-z0-9 .·]+$/i;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function decodeXml(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .trim();
}

function tagText(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  return match ? decodeXml(match[1]) : "";
}

function tagAttr(block: string, tag: string, attr: string): string {
  const match = block.match(new RegExp(`<${tag}\\b([^>]*)>`, "i"));
  if (!match) return "";
  const found = match[1].match(new RegExp(`${attr}="([^"]*)"`, "i"));
  return found ? decodeXml(found[1]) : "";
}

function safeUrl(raw: string): string {
  try {
    const url = new URL(raw);
    if (url.protocol === "https:" || url.protocol === "http:") return url.toString();
  } catch {
    /* ignore invalid urls */
  }
  return "";
}

function cleanTitle(title: string, source: string): string {
  let text = title.trim();
  for (let i = 0; i < 5; i += 1) {
    const next = text
      .replace(/^(\[[^\]\n]{1,16}\]\s*)+/, "")
      .replace(/[\s_\-|]+(The Paper|澎湃新闻|篮球新闻|运动家|新浪体育|腾讯体育|网易体育)\s*$/i, "")
      .replace(/(_[^\s_]{1,40})+$/u, "")
      .trim();
    if (next === text) break;
    text = next;
  }
  if (source && text.endsWith(` - ${source}`)) text = text.slice(0, -(source.length + 3)).trim();
  text = text.replace(/\s+-\s+[^-]{1,24}$/, "").trim();
  // Keep decimal points that sit between digits, such as 29.1.
  text = (text || title.trim()).replace(/(\d)\s*[.．]\s*(\d)/g, "$1.$2");
  return restoreDroppedAverageDecimal(text);
}

function restoreDroppedAverageDecimal(title: string): string {
  return title.replace(/场均(\d{3})分/g, (full, digits: string) => {
    const raw = Number(digits);
    const restored = `${digits.slice(0, 2)}.${digits.slice(2)}`;
    const value = Number(restored);
    if (raw > 45 && value >= 8 && value <= 40) return `场均${restored}分`;
    return full;
  });
}

function normalizeTitle(title: string): string {
  const cleaned = cleanTitle(title, "").toLowerCase();
  return cleaned
    .replace(/(\d)\.(\d)/g, "$1\u0000$2")
    .replace(/[\s\p{P}]+/gu, "")
    .replace(/\u0000/g, ".");
}

const STAR_ENTITIES: Array<[RegExp, string]> = [
  [/梅西/, "梅西"],
  [/C罗|C朗|克里斯蒂亚诺/, "C罗"],
  [/姆巴佩/, "姆巴佩"],
  [/哈兰德/, "哈兰德"],
  [/詹姆斯|老詹/, "詹姆斯"],
  [/库里/, "库里"],
  [/内马尔/, "内马尔"],
  [/贝林厄姆|贝林汉姆/, "贝林厄姆"],
  [/凯恩/, "凯恩"],
  [/德布劳内/, "德布劳内"],
  [/萨拉赫/, "萨拉赫"],
  [/维尼修斯/, "维尼修斯"],
  [/杜兰特/, "杜兰特"],
  [/东契奇/, "东契奇"],
  [/约基奇/, "约基奇"],
  [/字母哥/, "字母哥"],
  [/孙兴慜/, "孙兴慜"],
  [/莫德里奇/, "莫德里奇"],
  [/莱万/, "莱万"],
  [/本泽马/, "本泽马"],
  [/亚马尔/, "亚马尔"],
  [/哈登/, "哈登"],
  [/孙颖莎/, "孙颖莎"],
  [/王楚钦/, "王楚钦"],
  [/郑钦文/, "郑钦文"],
  [/大谷翔平|大谷/, "大谷"],
];

function starEntities(title: string): string[] {
  return STAR_ENTITIES.filter(([pattern]) => pattern.test(title)).map(([, name]) => name);
}

function titleTokens(title: string): Set<string> {
  const tokens = new Set<string>();
  const han = title.replace(/[^\u4e00-\u9fff]/g, "");
  for (let i = 0; i < han.length - 1; i += 1) tokens.add(han.slice(i, i + 2));
  for (const part of title.toLowerCase().split(/[^a-z0-9.]+/)) {
    if (part.length >= 2) tokens.add(part);
  }
  return tokens;
}

function tokenJaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let hit = 0;
  for (const token of a) if (b.has(token)) hit += 1;
  return hit / (a.size + b.size - hit);
}

function storyKey(title: string): string {
  if (/库里/.test(title) && /伤病报告|伤停|受伤|伤缺|出战成疑|出战尚未|肘伤|状态堪忧|圣诞大战成疑|面临挑战/.test(title)) return "curry-availability";
  if (/C罗|C朗|克里斯蒂亚诺/.test(title) && /沙超杯|沙特超级杯|超级杯/.test(title)) return "ronaldo-saudi-cup";
  if (/C罗|C朗|克里斯蒂亚诺/.test(title) && /夺冠|打破50年|反超进球/.test(title) && /沙特|超级杯|沙超杯|利雅得胜利/.test(title)) return "ronaldo-saudi-cup";
  if (/詹姆斯|老詹/.test(title) && /助攻/.test(title) && /大O|145|146|历史第一|圣诞大战助攻|助攻王/.test(title)) return "lebron-assist-record";
  if (/哈登/.test(title) && /助攻/.test(title) && /历史第|第十|第10|微笑刺客/.test(title)) return "harden-assist-record";
  if (/伤病报告|伤停|受伤(?!病)|伤缺|出战成疑|肘伤|缺阵/.test(title)) return "injury";
  return "";
}

function sharesStar(a: string[], b: string[]): boolean {
  return a.some((name) => b.includes(name));
}

function nearDuplicateStarStory(left: NewsItem, right: NewsItem): boolean {
  const leftStars = starEntities(left.title);
  const rightStars = starEntities(right.title);
  if (!sharesStar(leftStars, rightStars)) return false;
  const score = tokenJaccard(titleTokens(left.title), titleTokens(right.title));
  if (score >= 0.42) return true;
  const leftKey = storyKey(left.title);
  if (!leftKey || leftKey !== storyKey(right.title)) return false;
  if (leftKey === "injury") return score >= 0.22;
  return true;
}

function stripHtml(value: string): string {
  return decodeXml(value.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function realSummary(raw: string, title: string, source: string): string {
  let text = stripHtml(raw);
  if (source && text.endsWith(source)) text = text.slice(0, -source.length).trim();
  text = text.replace(/\s+-\s+[^-]{1,24}$/, "").trim();
  if (!text || text === title || normalizeTitle(text) === normalizeTitle(title)) return "";
  if (text.startsWith(title) && text.length < title.length + 8) return "";
  if (!/[\u4e00-\u9fff]/.test(text) && text.length < 24) return "";
  return text.slice(0, 86);
}

function hasChinese(text: string): boolean {
  return /[\u4e00-\u9fff]/.test(text);
}

function isSpamNews(title: string, source: string): boolean {
  const blob = `${title} ${source}`;
  return /直播|免费高清|无插件|在线观看|安卓网|下载安装|录像回放|全场录像|高清直播|无需下载|超话|杂志|大片|封面|写真|穿搭|穿在身上|综艺|时尚|造型|红毯|\bins\b/i.test(blob)
    || GOSSIP.test(blob);
}

const CHANNEL_LABEL = /(?:的作品|的视频|的影片|发布了)$/;

export function isLowQualityNews(title: string): boolean {
  const text = title.trim();
  const compact = text.replace(/\s+/g, "");
  if (compact.length < 8) return true;
  if (CHANNEL_LABEL.test(compact)) return true;
  if (compact.length < 10 && !MATCH_ACTION.test(text) && !/\d+\s*[-:比]\s*\d+/.test(text)) return true;
  if (SCORE_ONLY.test(text)) return true;
  if (LIFESTYLE.test(text) || GOSSIP.test(text)) return true;
  if (VIDEO_DUMP.test(text)) return true;
  if (BARE_EVENT.test(compact) && !MATCH_ACTION.test(text)) return true;
  if (BARE_FIXTURE.test(text) && !MATCH_ACTION.test(text)) return true;
  if (/^#?[\u4e00-\u9fffA-Za-z0-9]{1,6}#?$/.test(text)) return true;
  return false;
}

export function isStarNews(title: string, source: string): boolean {
  if (!hasChinese(title) || isSpamNews(title, source) || isLowQualityNews(title)) return false;
  const compact = title.replace(/[#\s]/g, "");
  if (compact.length < 10) return false;
  return STAR_NAMES.test(title) && MATCH_ACTION.test(title);
}

function keepNewsItems(items: NewsItem[], category: NewsCategory): NewsItem[] {
  return items.filter((item) => {
    if (!item.title || isLowQualityNews(item.title)) return false;
    if (category === "stars" || item.category === "stars") return isStarNews(item.title, item.source);
    return true;
  });
}

function presentNews(payload: NewsPayload, category: NewsCategory): NewsPayload {
  return { ...payload, items: keepNewsItems(payload.items, category) };
}

function starSportOf(title: string): "football" | "basketball" | "other" {
  if (/NBA|篮球|詹姆斯|老詹|库里|杜兰特|东契奇|约基奇|字母哥|哈登|湖人|勇士|凯尔特人|雄鹿|掘金|76人|篮网|尼克斯|热火/.test(title)) return "basketball";
  if (/足球|英超|西甲|意甲|德甲|法甲|欧冠|世界杯|梅西|C罗|C朗|姆巴佩|哈兰德|凯恩|萨拉赫|贝林厄姆|维尼修斯|亚马尔|德布劳内|内马尔|孙兴慜|切尔西|曼联|曼城|利物浦|阿森纳|皇马|巴萨/.test(title)) return "football";
  return "other";
}

const INJURY_TOPIC = /伤病报告|受伤|伤停|伤缺|伤病|停赛|禁赛|缺阵|手术|休战|复出|肘伤|膝伤|腿筋|脚踝伤|肌肉伤|十字韧带/;
const STRONG_INJURY = /伤病报告|受伤(?!病)|伤停|伤缺|停赛|禁赛|缺阵|手术|肘伤|膝伤/;
const MATCH_PREVIEW = /前瞻|预告|赛前|对阵分析|比赛前瞻/;

function injuryTopic(title: string): boolean {
  if (!INJURY_TOPIC.test(title)) return false;
  if (MATCH_PREVIEW.test(title) && !STRONG_INJURY.test(title)) return false;
  return true;
}

export function classifyNewsTopic(title: string): NewsBadge {
  if (injuryTopic(title)) return "injuries";
  if (/世界波|进球|绝杀|集锦|破门|帽子戏法|戴帽|扣篮|三分/.test(title)) return "highlights";
  if (/战报|击败|战胜|逆转|取胜|晋级|夺冠/.test(title)) return "results";
  return "results";
}

export function classifyStarTopic(title: string): NewsBadge {
  if (injuryTopic(title)) return "injuries";
  if (/世界波|进球|绝杀|集锦|破门|帽子戏法|戴帽|大四喜|梅开二度|经典进球/.test(title)) return "highlights";
  return "performance";
}

function topicLabelOf(category: Exclude<NewsCategory, "all">, topic: NewsBadge): string {
  return category === "stars" ? STAR_TOPIC_LABELS[topic] : TOPIC_LABELS[topic];
}

function topicMatchesFilter(title: string, topic: NewsTopic, category?: Exclude<NewsCategory, "all">): boolean {
  if (topic === "all") return true;
  const badge = category === "stars" ? classifyStarTopic(title) : classifyNewsTopic(title);
  if (topic === "performance") return badge === "performance" || badge === "stars" || badge === "results";
  if (topic === "injuries") return badge === "injuries";
  if (topic === "highlights") return badge === "highlights";
  return /战报|赢球|逆转|绝杀|击败|战胜|取胜|晋级|夺冠/.test(title);
}

export function newsTimeLabel(iso: string, now = Date.now()): string {
  const stamp = Date.parse(iso);
  if (!Number.isFinite(stamp)) return "";
  const mins = Math.max(0, Math.floor((now - stamp) / 60_000));
  if (mins < 1) return "刚刚";
  if (mins < 60) return `${mins}分钟前`;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: DISPLAY_TZ,
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(stamp));
  const pick = (type: string) => parts.find((part) => part.type === type)?.value || "";
  return `${pick("month")}-${pick("day")} ${pick("hour")}:${pick("minute")}`;
}

async function fetchText(url: string, accept: string): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: accept },
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (res.status === 429) throw new Error("rate limited");
    if (!res.ok) throw new Error(`upstream ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

async function enqueueGoogle<T>(job: () => Promise<T>): Promise<T> {
  if (googleActive >= GOOGLE_CONCURRENCY) {
    await new Promise<void>((resolve) => googleWaiters.push(resolve));
  }
  googleActive += 1;
  try {
    return await job();
  } finally {
    googleActive -= 1;
    googleWaiters.shift()?.();
  }
}

const NEWS_SOURCE_ZH: Record<string, string> = {
  "sina sports": "新浪体育",
  "sina sports app": "新浪体育",
  "thepaper.cn": "澎湃新闻",
  "the paper": "澎湃新闻",
  "olympic channel": "奥运频道",
  "shangbao indonesia": "印尼商报",
  "news.qq.com": "腾讯新闻",
  "qq news": "腾讯新闻",
  "cctv节目官网": "央视节目官网",
  "google news": "谷歌新闻",
  "google 新闻": "谷歌新闻",
  espn: "公开新闻",
};

function newsSourceZh(source: string): string {
  const raw = source.trim();
  if (!raw) return "新闻源";
  return NEWS_SOURCE_ZH[raw.toLowerCase()] || NEWS_SOURCE_ZH[raw] || raw;
}

function makeItem(
  category: Exclude<NewsCategory, "all">,
  title: string,
  source: string,
  url: string,
  publishedAt: string,
  summary = "",
): NewsItem {
  const topic = category === "stars" ? classifyStarTopic(title) : classifyNewsTopic(title);
  return {
    id: `${category}:${normalizeTitle(title)}`,
    title,
    summary,
    source: newsSourceZh(source),
    url,
    publishedAt,
    timeLabel: newsTimeLabel(publishedAt),
    category,
    categoryLabel: LABELS[category],
    topic,
    topicLabel: topicLabelOf(category, topic),
  };
}

function parseRss(xml: string, category: Exclude<NewsCategory, "all">): NewsItem[] {
  const blocks = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  const items: NewsItem[] = [];
  for (const block of blocks) {
    const source = tagText(block, "source") || tagAttr(block, "source", "url") || "新闻源";
    const title = cleanTitle(tagText(block, "title"), source);
    const url = safeUrl(tagText(block, "link"));
    const published = tagText(block, "pubDate");
    const publishedAt = published && !Number.isNaN(Date.parse(published)) ? new Date(published).toISOString() : "";
    const summary = realSummary(tagText(block, "description"), title, source);
    if (!title || !url || !publishedAt || isSpamNews(title, source) || isLowQualityNews(title)) continue;
    if (category === "stars" && !isStarNews(title, source)) continue;
    items.push(makeItem(category, title, source, url, publishedAt, summary));
  }
  return items;
}

function sportQuery(category: NewsCategory): string {
  if (category === "all") {
    return "足球 OR 篮球 OR 棒球 OR 排球 OR 网球 OR 乒乓球 OR 羽毛球 OR 球星";
  }
  return QUERIES[category];
}

function buildQuery(category: NewsCategory, topic: NewsTopic): string {
  const sport = sportQuery(category);
  if (topic === "all") return sport;
  return `(${sport}) (${TOPIC_QUERIES[topic]})`;
}

async function loadGoogleNews(category: Exclude<NewsCategory, "all"> | "all", topic: NewsTopic, parseAs: Exclude<NewsCategory, "all">): Promise<NewsItem[]> {
  const query = encodeURIComponent(buildQuery(category, topic));
  const url = `https://news.google.com/rss/search?q=${query}&hl=zh-CN&gl=CN&ceid=CN:zh-Hans`;
  return enqueueGoogle(async () => {
    let lastError: unknown;
    for (const wait of [0, 800, 1800, 3200]) {
      if (wait) await sleep(wait);
      try {
        return parseRss(await fetchText(url, "application/rss+xml, application/xml, text/xml"), parseAs);
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError instanceof Error ? lastError : new Error("google news unavailable");
  });
}

async function loadEspnNews(category: Exclude<NewsCategory, "all">, topic: NewsTopic): Promise<NewsItem[]> {
  const urls = ESPN_NEWS[category] || ESPN_NEWS.football || [];
  const items: NewsItem[] = [];
  for (const url of urls) {
    try {
      const json = JSON.parse(await fetchText(url, "application/json")) as { articles?: Array<Record<string, unknown>> };
      for (const article of json.articles || []) {
        const title = String(article.headline || "").trim();
        const published = String(article.published || article.lastModified || "");
        const publishedAt = published && !Number.isNaN(Date.parse(published)) ? new Date(published).toISOString() : "";
        const links = article.links && typeof article.links === "object" ? (article.links as Record<string, unknown>) : {};
        const web = links.web && typeof links.web === "object" ? (links.web as Record<string, unknown>) : {};
        const href = safeUrl(String(web.href || ""));
        const source = String(article.source || article.byline || "公开新闻");
        const summary = realSummary(String(article.description || ""), title, source);
        if (!title || !href || !publishedAt || isSpamNews(title, source) || isLowQualityNews(title) || !topicMatchesFilter(title, topic, category)) continue;
        if (category === "stars" && !isStarNews(title, source)) continue;
        items.push(makeItem(category, title, source, href, publishedAt, summary));
      }
    } catch {
      /* ESPN is only a fallback */
    }
  }
  return items;
}

function dedupeSort(items: NewsItem[], limit = 48): NewsItem[] {
  const seen = new Set<string>();
  const unique: NewsItem[] = [];
  const ordered = [...items].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  for (const item of ordered) {
    const title = cleanTitle(item.title, item.source);
    const key = normalizeTitle(title);
    if (!key || seen.has(key) || isSpamNews(title, item.source) || isLowQualityNews(title)) continue;
    if (item.category === "stars" && !isStarNews(title, item.source)) continue;
    const topic = item.category === "stars" ? classifyStarTopic(title) : classifyNewsTopic(title);
    const next: NewsItem = {
      ...item,
      title,
      id: `${item.category}:${key}`,
      summary: item.summary || "",
      timeLabel: newsTimeLabel(item.publishedAt),
      topic,
      topicLabel: topicLabelOf(item.category, topic),
    };
    if (next.category === "stars" && unique.some((kept) => kept.category === "stars" && nearDuplicateStarStory(kept, next))) continue;
    seen.add(key);
    unique.push(next);
  }
  return unique.slice(0, limit);
}

const ALL_QUOTA: Record<Exclude<NewsCategory, "all">, number> = {
  football: 22,
  basketball: 8,
  stars: 6,
  tennis: 3,
  table_tennis: 3,
  baseball: 2,
  volleyball: 2,
  badminton: 2,
};

function balanceAllNews(items: NewsItem[], limit = 48): NewsItem[] {
  const unique = dedupeSort(items, 240);
  const buckets = new Map<string, NewsItem[]>();
  for (const item of unique) {
    const list = buckets.get(item.category) || [];
    list.push(item);
    buckets.set(item.category, list);
  }
  const picked: NewsItem[] = [];
  const used = new Set<string>();
  for (const category of SPORT_ORDER) {
    let taken = 0;
    for (const item of buckets.get(category) || []) {
      const titleKey = normalizeTitle(item.title);
      if (used.has(titleKey)) continue;
      picked.push(item);
      used.add(titleKey);
      taken += 1;
      if (taken >= ALL_QUOTA[category] || picked.length >= limit) break;
    }
  }
  const rest = unique
    .filter((item) => !used.has(normalizeTitle(item.title)))
    .sort((a, b) => Number(b.category === "football") - Number(a.category === "football") || b.publishedAt.localeCompare(a.publishedAt));
  for (const item of rest) {
    if (picked.length >= limit) break;
    picked.push(item);
  }
  return picked.slice(0, limit);
}

function balanceStarNews(items: NewsItem[], limit = 48): NewsItem[] {
  const unique = dedupeSort(items, 240);
  const buckets = { football: [] as NewsItem[], basketball: [] as NewsItem[], other: [] as NewsItem[] };
  for (const item of unique) buckets[starSportOf(item.title)].push(item);
  const picked: NewsItem[] = [];
  const used = new Set<string>();
  const quotas: Array<["football" | "basketball" | "other", number]> = [["football", 28], ["basketball", 12], ["other", 8]];
  for (const [sport, quota] of quotas) {
    for (const item of buckets[sport].slice(0, quota)) {
      picked.push(item);
      used.add(normalizeTitle(item.title));
    }
  }
  const rest = [...buckets.football, ...buckets.basketball, ...buckets.other]
    .filter((item) => !used.has(normalizeTitle(item.title)))
    .sort((a, b) => Number(starSportOf(b.title) === "football") - Number(starSportOf(a.title) === "football") || b.publishedAt.localeCompare(a.publishedAt));
  for (const item of rest) {
    if (picked.length >= limit) break;
    picked.push(item);
  }
  return picked.slice(0, limit);
}

type NewsPayload = { items: NewsItem[]; source: string; warning?: string };

const newsInflight = new Map<string, Promise<NewsPayload>>();

const STAR_SPORT_QUERIES = [
  "(梅西 OR C罗 OR 姆巴佩 OR 哈兰德 OR 凯恩 OR 萨拉赫 OR 贝林厄姆 OR 维尼修斯 OR 亚马尔 OR 德布劳内 OR 内马尔 OR 孙兴慜) (伤病 OR 伤停 OR 停赛 OR 进球 OR 帽子戏法 OR 绝杀 OR 助攻 OR 表现 OR 转会 OR 复出 OR 世界波)",
  "(詹姆斯 OR 库里 OR 杜兰特 OR 东契奇 OR 约基奇 OR 字母哥 OR 哈登) (伤病 OR 伤停 OR 得分 OR 助攻 OR 表现 OR 复出 OR 三双 OR 两双)",
  "(孙颖莎 OR 王楚钦 OR 郑钦文 OR 大谷翔平 OR 樊振东) (伤病 OR 伤停 OR 表现 OR 夺冠 OR 晋级 OR 决赛 OR 进球)",
];

function coalesceNews(key: string, job: () => Promise<NewsPayload>): Promise<NewsPayload> {
  const hit = newsInflight.get(key);
  if (hit) return hit;
  const pending = job().finally(() => {
    if (newsInflight.get(key) === pending) newsInflight.delete(key);
  });
  newsInflight.set(key, pending);
  return pending;
}

async function loadStarGoogleNews(topic: NewsTopic): Promise<NewsItem[]> {
  const groups = await Promise.allSettled(STAR_SPORT_QUERIES.map(async (base) => {
    const query = topic === "all" ? base : `(${base}) (${TOPIC_QUERIES[topic]})`;
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=zh-CN&gl=CN&ceid=CN:zh-Hans`;
    return enqueueGoogle(async () => {
      let lastError: unknown;
      for (const wait of [0, 800, 1800]) {
        if (wait) await sleep(wait);
        try {
          return parseRss(await fetchText(url, "application/rss+xml, application/xml, text/xml"), "stars");
        } catch (error) {
          lastError = error;
        }
      }
      throw lastError instanceof Error ? lastError : new Error("google news unavailable");
    });
  }));
  const items = groups.flatMap((group) => group.status === "fulfilled" ? group.value : []);
  if (!items.length && groups.every((group) => group.status === "rejected")) {
    throw new Error("google news unavailable");
  }
  return items;
}

async function fetchSportTopic(
  category: Exclude<NewsCategory, "all">,
  topic: NewsTopic,
  cacheKey: string,
): Promise<NewsPayload> {
  let items: NewsItem[] = [];
  let source = "谷歌新闻";
  let warning: string | undefined;
  try {
    items = category === "stars" ? await loadStarGoogleNews(topic) : await loadGoogleNews(category, topic, category);
  } catch {
    warning = "中文新闻源暂时不可用";
  }
  if (topic !== "all") items = items.filter((item) => topicMatchesFilter(item.title, topic, category));
  if (category === "stars") items = items.filter((item) => isStarNews(item.title, item.source) && hasChinese(item.title));
  else items = items.filter((item) => !isLowQualityNews(item.title));
  if (items.length) {
    const payload = {
      items: category === "stars" ? balanceStarNews(items) : dedupeSort(items),
      source,
      warning,
    };
    cacheSet(cacheKey, payload, NEWS_TTL_MS);
    return payload;
  }
  const stale = cacheGetStale<NewsPayload>(cacheKey);
  if (stale?.items.length && /Google|谷歌/.test(stale.source)) {
    return { ...stale, warning: warning || "中文新闻源暂时不可用，正在显示上次成功数据" };
  }
  const fallback = await loadEspnNews(category, topic);
  if (fallback.length) {
    const payload = {
      items: category === "stars" ? balanceStarNews(fallback) : dedupeSort(fallback),
      source: "公开新闻",
      warning: warning || "中文新闻源暂时不可用，已显示公开新闻",
    };
    cacheSet(cacheKey, payload, FALLBACK_TTL_MS);
    return payload;
  }
  return { items: [], source, warning: warning || "暂时读不到实时新闻" };
}

async function loadSportTopic(
  category: Exclude<NewsCategory, "all">,
  topic: NewsTopic,
  fresh: boolean,
): Promise<NewsPayload> {
  const cacheKey = `news:v8:${category}:${topic}`;
  if (!fresh) {
    const cached = cacheGet<NewsPayload>(cacheKey);
    if (cached) {
      const kept = presentNews(cached, category);
      if (kept.items.length) return kept;
    }
    const stale = cacheGetStale<NewsPayload>(cacheKey);
    if (stale?.items.length) {
      const kept = presentNews(stale, category);
      void coalesceNews(cacheKey, () => fetchSportTopic(category, topic, cacheKey)).catch(() => undefined);
      if (kept.items.length) return kept;
    }
  }
  return coalesceNews(cacheKey, () => fetchSportTopic(category, topic, cacheKey));
}

async function fetchAllNews(topic: NewsTopic, cacheKey: string, fresh: boolean): Promise<NewsPayload> {
  const merged: NewsItem[] = [];
  const warnings: string[] = [];
  let anyGoogle = false;
  let anyEspn = false;
  const payloads = await Promise.all(SPORT_ORDER.map((sport) => loadSportTopic(sport, topic, fresh)));
  for (const payload of payloads) {
    merged.push(...payload.items);
    if (/Google|谷歌/.test(payload.source)) anyGoogle = true;
    if (payload.source.includes("ESPN") || payload.source.includes("公开新闻")) anyEspn = true;
    if (payload.warning) warnings.push(payload.warning);
  }
  const result = {
    items: balanceAllNews(merged),
    source: anyGoogle ? "谷歌新闻" : anyEspn ? "公开新闻" : "新闻源",
    warning: merged.length ? undefined : warnings[0] || "暂时读不到实时新闻",
  };
  if (result.items.length) cacheSet(cacheKey, result, NEWS_TTL_MS);
  return result;
}

export async function loadNews(category: NewsCategory, topic: NewsTopic = "all", fresh = false): Promise<{
  items: NewsItem[];
  source: string;
  warning?: string;
  fetchedAt: string;
}> {
  const fetchedAt = new Date().toISOString();
  if (category !== "all") {
    const payload = await loadSportTopic(category, topic, fresh);
    return { ...payload, fetchedAt };
  }

  const cacheKey = `news:v8:all:${topic}`;
  if (!fresh) {
    const cached = cacheGet<NewsPayload>(cacheKey);
    if (cached) {
      const kept = presentNews(cached, "all");
      if (kept.items.length) return { ...kept, fetchedAt };
    }
    const stale = cacheGetStale<NewsPayload>(cacheKey);
    if (stale?.items.length) {
      const kept = presentNews(stale, "all");
      void coalesceNews(cacheKey, () => fetchAllNews(topic, cacheKey, false)).catch(() => undefined);
      if (kept.items.length) return { ...kept, fetchedAt };
    }
  }
  const payload = await coalesceNews(cacheKey, () => fetchAllNews(topic, cacheKey, fresh));
  return { ...payload, fetchedAt };
}

const newsWarm = globalThis as typeof globalThis & { __k3NewsWarm?: ReturnType<typeof setInterval> };

export function startNewsWarmup(): void {
  if (newsWarm.__k3NewsWarm) return;
  const tick = () => {
    void loadNews("stars", "all", true).catch(() => undefined);
    void loadNews("football", "all", true).catch(() => undefined);
    void loadNews("all", "all", true).catch(() => undefined);
  };
  tick();
  newsWarm.__k3NewsWarm = setInterval(tick, 4 * 60_000);
  newsWarm.__k3NewsWarm.unref?.();
}

export function isNewsCategory(value: string): value is NewsCategory {
  return (NEWS_CATEGORIES as readonly string[]).includes(value);
}

export function isNewsTopic(value: string): value is NewsTopic {
  return (NEWS_TOPICS as readonly string[]).includes(value);
}
