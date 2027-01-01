import { leagueBySlug, listLeagues, type LeagueMeta } from "./leagues";
import type { CrownTrack, Match, WatchEntry } from "./types";

export { finishBadge, finishSubline, isLiveExtraTime, liveExtraBadge } from "./finish";

export const HOME_CATEGORIES = [
  { id: "hot", label: "热点", sport: "football" },
  { id: "football", label: "足球", sport: "football" },
  { id: "basketball", label: "篮球", sport: "basketball" },
  { id: "stars", label: "球星", sport: "stars" },
  { id: "tennis", label: "网球", sport: "tennis" },
  { id: "baseball", label: "棒球", sport: "baseball" },
  { id: "volleyball", label: "排球", sport: "volleyball" },
  { id: "table_tennis", label: "乒乓球", sport: "table_tennis" },
  { id: "badminton", label: "羽毛球", sport: "badminton" },
] as const;

export type HomeCategoryId = (typeof HOME_CATEGORIES)[number]["id"];

export const DEFAULT_FAVORITE_SLUGS = [
  "uefa.champions",
  "eng.1",
  "esp.1",
  "ita.1",
  "ger.1",
  "fra.1",
  "por.1",
  "tur.1",
  "ind.1",
  "ksa.1",
];

export type ContinentId = "europe" | "asia" | "world" | "america" | "africa" | "oceania";

export interface RegionTile {
  id: string;
  name: string;
  mark: string;
  slug: string;
  continent: ContinentId;
}

export const CONTINENTS: Array<{ id: ContinentId; label: string }> = [
  { id: "europe", label: "欧洲" },
  { id: "asia", label: "亚洲" },
  { id: "world", label: "国际" },
  { id: "america", label: "美洲" },
  { id: "africa", label: "非洲" },
  { id: "oceania", label: "大洋洲" },
];

export const REGION_TILES: RegionTile[] = [
  { id: "eng", name: "英格兰", mark: "🏴", slug: "eng.1", continent: "europe" },
  { id: "ita", name: "意大利", mark: "🇮🇹", slug: "ita.1", continent: "europe" },
  { id: "esp", name: "西班牙", mark: "🇪🇸", slug: "esp.1", continent: "europe" },
  { id: "ger", name: "德国", mark: "🇩🇪", slug: "ger.1", continent: "europe" },
  { id: "fra", name: "法国", mark: "🇫🇷", slug: "fra.1", continent: "europe" },
  { id: "por", name: "葡萄牙", mark: "🇵🇹", slug: "por.1", continent: "europe" },
  { id: "ned", name: "荷兰", mark: "🇳🇱", slug: "ned.1", continent: "europe" },
  { id: "tur", name: "土耳其", mark: "🇹🇷", slug: "tur.1", continent: "europe" },
  { id: "bel", name: "比利时", mark: "🇧🇪", slug: "bel.1", continent: "europe" },
  { id: "sco", name: "苏格兰", mark: "🏴", slug: "sco.1", continent: "europe" },
  { id: "gre", name: "希腊", mark: "🇬🇷", slug: "gre.1", continent: "europe" },
  { id: "ksa", name: "沙特", mark: "🇸🇦", slug: "ksa.1", continent: "asia" },
  { id: "ind", name: "印度", mark: "🇮🇳", slug: "ind.1", continent: "asia" },
  { id: "chn", name: "中国", mark: "🇨🇳", slug: "chn.1", continent: "asia" },
  { id: "jpn", name: "日本", mark: "🇯🇵", slug: "jpn.1", continent: "asia" },
  { id: "kor", name: "韩国", mark: "🇰🇷", slug: "kor.1", continent: "asia" },
  { id: "ucl", name: "欧冠", mark: "🏆", slug: "uefa.champions", continent: "world" },
  { id: "uel", name: "欧联", mark: "🏆", slug: "uefa.europa", continent: "world" },
  { id: "uecl", name: "欧协联", mark: "🏆", slug: "uefa.europa.conf", continent: "world" },
  { id: "world", name: "世界杯", mark: "🌍", slug: "fifa.world", continent: "world" },
  { id: "fifa", name: "国际友谊", mark: "⚽", slug: "fifa.friendly", continent: "world" },
  { id: "usa", name: "美国", mark: "🇺🇸", slug: "usa.1", continent: "america" },
  { id: "mex", name: "墨西哥", mark: "🇲🇽", slug: "mex.1", continent: "america" },
  { id: "bra", name: "巴西", mark: "🇧🇷", slug: "bra.1", continent: "america" },
  { id: "arg", name: "阿根廷", mark: "🇦🇷", slug: "arg.1", continent: "america" },
  { id: "rsa", name: "南非", mark: "🇿🇦", slug: "rsa.1", continent: "africa" },
  { id: "aus", name: "澳大利亚", mark: "🇦🇺", slug: "aus.1", continent: "oceania" },
];

export { heatScore as leagueWeight, isHotMatch, pickFeaturedMatch } from "./heat";

export function leagueMetaBySlug(slug: string): LeagueMeta | undefined {
  return leagueBySlug(slug) || listLeagues().find((league) => league.slug === slug);
}

export function boardScoreText(match: Match, spaced = false): string {
  if (match.state === "pre") return "VS";
  if (match.statusText === "待定" || match.minute === "待定") return "待定";
  if (match.home.score == null || match.away.score == null) return spaced ? "- : -" : "-:-";
  return spaced ? `${match.home.score} : ${match.away.score}` : `${match.home.score}:${match.away.score}`;
}

export function halfScoreReady(match: Pick<Match, "state" | "statusText" | "minute" | "period" | "htHome" | "htAway" | "sport">): boolean {
  if (match.sport && match.sport !== "football") return false;
  if (match.htHome == null || match.htAway == null) return false;
  if (!Number.isFinite(match.htHome) || !Number.isFinite(match.htAway)) return false;
  if (match.state === "post") return true;
  const blob = `${match.statusText || ""} ${match.minute || ""}`;
  if (/中场|\bHT\b|半场结束|下半场|加时|点球/.test(blob)) return true;
  return (match.period ?? 0) >= 2;
}

export function halfScoreLabel(match: Pick<Match, "state" | "statusText" | "minute" | "period" | "htHome" | "htAway" | "sport">): string {
  return halfScoreReady(match) ? `半场 ${match.htHome}-${match.htAway}` : "";
}

export function bothScored(match: Match): boolean {
  return (match.home.score ?? 0) > 0 && (match.away.score ?? 0) > 0 && match.state !== "pre";
}

export function totalGoals(match: Match): number {
  return (match.home.score ?? 0) + (match.away.score ?? 0);
}

export function extraTimeNote(match: Match): string | null {
  const blob = `${match.statusText} ${match.minute}`;
  if (/点球/.test(blob) && match.state === "in") return "点球大战进行中";
  if (match.state === "in" && (match.period >= 3 || match.extraHome != null || match.extraAway != null || /加时/.test(blob))) {
    return null;
  }
  const minute = Number.parseInt(match.minute || match.statusText, 10);
  if (match.state === "in" && Number.isFinite(minute) && minute >= 90 && match.extraHome == null && match.extraAway == null && match.period < 3) {
    const score = boardScoreText(match);
    return `90分钟前后 ${score}，当前 ${match.minute || match.statusText}`;
  }
  return null;
}

export interface InsightCard {
  id: string;
  match: Match;
  kind: "btts" | "ou" | "ah" | "live" | "crown";
  title: string;
  detail: string;
  tone: "blue" | "red" | "green";
}

export function buildInsights(matches: Match[], crown: Record<string, CrownTrack>): InsightCard[] {
  const cards: InsightCard[] = [];
  for (const match of matches) {
    const line = crown[match.id];
    const ref = match.referenceLine;
    const goals = totalGoals(match);
    const ou = ref?.overUnder;
    const ah = ref?.handicap;

    if (match.state !== "pre" && bothScored(match)) {
      cards.push({
        id: `${match.id}-btts`,
        match,
        kind: "btts",
        title: "双方进球",
        detail: `${match.home.nameZh} ${match.home.score}:${match.away.score} ${match.away.nameZh}，双方都已取得进球`,
        tone: "green",
      });
    } else if (match.state === "pre" && ou != null) {
      cards.push({
        id: `${match.id}-btts-pre`,
        match,
        kind: "btts",
        title: "双方进球观察",
        detail: `赛前大小球 ${ou}，可在开赛后核对双方是否都有进球`,
        tone: "blue",
      });
    }

    if (ou != null) {
      const settled = match.state !== "pre";
      const over = settled && goals > ou;
      const under = settled && goals < ou && match.state === "post";
      cards.push({
        id: `${match.id}-ou`,
        match,
        kind: "ou",
        title: over ? "大球已打出" : under ? "小球赛果" : "大小球",
        detail: settled
          ? `当前总进球 ${goals}，参考大小球 ${ou}`
          : `赛前参考大小球 ${ou}`,
        tone: over ? "red" : "blue",
      });
    }

    if (ah != null) {
      const margin = (match.home.score ?? 0) - (match.away.score ?? 0);
      const cover = match.state === "pre" ? null : margin + ah;
      cards.push({
        id: `${match.id}-ah`,
        match,
        kind: "ah",
        title: "亚盘让球",
        detail:
          cover == null
            ? `主队参考让球 ${ah > 0 ? "+" : ""}${ah}`
            : `主队参考让球 ${ah > 0 ? "+" : ""}${ah}，按当前比分净值 ${cover > 0 ? "主队占优" : cover < 0 ? "客队占优" : "走盘附近"}`,
        tone: "blue",
      });
    }

    if (match.state === "in") {
      cards.push({
        id: `${match.id}-live`,
        match,
        kind: "live",
        title: "滚球异动",
        detail: `${match.statusText || match.minute || "进行中"} · ${match.home.nameZh} ${match.home.score ?? 0}:${match.away.score ?? 0} ${match.away.nameZh}${ou != null ? ` · 大小 ${ou}` : ""}`,
        tone: "red",
      });
    }

    if (line && (line.ahLine || line.ouLine)) {
      cards.push({
        id: `${match.id}-crown`,
        match,
        kind: "crown",
        title: "皇冠记录",
        detail: [line.ahLine && `让球 ${line.ahLine}`, line.ouLine && `大小 ${line.ouLine}`].filter(Boolean).join(" · "),
        tone: "green",
      });
    }
  }
  return cards;
}

export function watchSummary(entries: WatchEntry[]): { total: number; settled: number; hits: number; rate: string } {
  const settled = entries.filter((entry) => entry.result !== "pending");
  const hits = settled.filter((entry) => entry.result === "win" || entry.result === "half-win").length;
  return {
    total: entries.length,
    settled: settled.length,
    hits,
    rate: settled.length ? `${Math.round((hits / settled.length) * 100)}%` : "—",
  };
}
