"use client";

import { HOME_CATEGORIES, boardScoreText, bothScored, finishBadge, finishSubline, halfScoreLabel, pickFeaturedMatch, totalGoals, type HomeCategoryId } from "@/lib/catalog";
import { compareHomeFeed, dailyHotLabels, isHotMatch, pinStarredFirst } from "@/lib/heat";
import { isPendingFixture } from "@/lib/live-guard";
import { listMarketText } from "@/components/OddsBoard";
import { shortLeagueTag } from "@/lib/leagues";
import { kickoffCountdown } from "@/lib/kickoff-countdown";
import { formatSingaporeDate, formatSingaporeWeekday } from "@/lib/time";
import type { Match } from "@/lib/types";
import type { NewsBadge, NewsItem } from "@/lib/news";
import { ShortcutArt, TeamCrest } from "@/components/SportArt";
import { HeaderGlyph } from "@/components/SportIcons";
import { APP_NAME } from "@/lib/version";
import { depthTiltHandlers } from "@/components/DepthTilt";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { getLiveClock, liveMinuteLabel, subscribeLiveClock } from "@/lib/live-clock";
import { lastGoalText } from "@/lib/goal-fallback";

function pickHomeFeatured(matches: Match[], footballChannel: boolean): Match | null {
  if (footballChannel || matches.length === 0) return pickFeaturedMatch(matches);
  const today = formatSingaporeDate();
  const todayUpcoming = matches.filter((match) => isHotMatch(match) && match.singaporeDate === today && (match.state === "in" || match.state === "pre"));
  if (todayUpcoming.length) return pickFeaturedMatch(todayUpcoming);
  return pickFeaturedMatch(matches);
}

type FeedTab = "football" | "live" | "focus" | "over" | "btts";
type StarFilter = "all" | "injuries" | "highlights" | "performance";

const STAR_TOPIC_PILLS: Array<[StarFilter, string]> = [
  ["all", "全部球星"],
  ["injuries", "伤病停赛"],
  ["highlights", "经典进球"],
  ["performance", "球星表现"],
];

const STAR_CHIPS: Array<{ id: string; label: string; keys: string[] }> = [
  { id: "messi", label: "梅西", keys: ["梅西", "Messi", "messi"] },
  { id: "ronaldo", label: "C罗", keys: ["C罗", "C朗", "克里斯蒂亚诺", "Ronaldo", "ronaldo"] },
  { id: "mbappe", label: "姆巴佩", keys: ["姆巴佩", "Mbappe", "mbappe", "Mbappé"] },
  { id: "haaland", label: "哈兰德", keys: ["哈兰德", "Haaland", "haaland"] },
  { id: "james", label: "詹姆斯", keys: ["詹姆斯", "勒布朗"] },
  { id: "curry", label: "库里", keys: ["库里", "Curry", "curry"] },
];

const HERO_LEAGUE: Record<string, string> = {
  意超杯: "意大利超级杯",
};

function starTopicOf(item: NewsItem): StarFilter {
  if (item.topic === "injuries") return "injuries";
  if (item.topic === "highlights") return "highlights";
  return "performance";
}

function matchesStarChip(item: NewsItem, chipId: string): boolean {
  if (!chipId) return true;
  const chip = STAR_CHIPS.find((entry) => entry.id === chipId);
  if (!chip) return true;
  const blob = `${item.title}${item.summary}${item.source}`;
  return chip.keys.some((key) => blob.includes(key));
}

function badgeClass(topic: NewsBadge): string {
  if (topic === "injuries") return "injuries";
  if (topic === "highlights") return "highlights";
  if (topic === "performance" || topic === "stars" || topic === "results") return "performance";
  return topic;
}

export function HomeTab({
  matches,
  category,
  feed,
  loading,
  news,
  newsLoading,
  newsSource,
  newsError,
  unlockHint,
  onCategory,
  onFeed,
  onOpen,
  stars = [],
  pinStars = true,
  onStar,
  cardsEnter = false,
  onShortcut,
  onFilter,
  filterOn = false,
  filterBadge = 0,
  onRefreshNews,
  onOpenSettings,
}: {
  matches: Match[];
  category: string;
  feed: FeedTab;
  loading: boolean;
  news: NewsItem[];
  newsLoading: boolean;
  newsSource: string;
  newsError: string;
  unlockHint?: string;
  onCategory: (id: string) => void;
  onFeed: (id: FeedTab) => void;
  onOpen: (match: Match) => void;
  stars?: string[];
  pinStars?: boolean;
  onStar?: (id: string) => void;
  cardsEnter?: boolean;
  onShortcut: (id: "model" | "crown" | "library" | "alerts") => void;
  onFilter: () => void;
  filterOn?: boolean;
  filterBadge?: number;
  onRefreshNews: () => void;
  onOpenSettings: () => void;
}) {
  const selected = HOME_CATEGORIES.find((item) => item.id === category) || HOME_CATEGORIES[0];
  const starsChannel = selected.id === "stars";
  const footballChannel = selected.id === "hot" || selected.id === "football";
  const scopedMatches = starsChannel
    ? []
    : matches.filter((match) => {
      if (footballChannel) return !match.sport || match.sport === "football";
      return match.sport === selected.sport;
    });
  const featured = starsChannel ? null : pickHomeFeatured(scopedMatches, footballChannel);
  const feedMatches = scopedMatches
    .filter((match) => {
      if (!footballChannel) return true;
      if (feed === "live") return match.state === "in";
      if (feed === "focus") return isHotMatch(match) || match.state === "in";
      if (feed === "over") return (match.referenceLine?.overUnder ?? 0) >= 2.5 || (match.state !== "pre" && totalGoals(match) >= 3);
      if (feed === "btts") return bothScored(match) || match.state === "pre";
      return true;
    })
    .sort((a, b) => compareHomeFeed(a, b, footballChannel));

  const heroLeague = featured ? HERO_LEAGUE[featured.leagueNameZh] || featured.leagueNameZh : "";
  const heroYear = featured?.singaporeDate.slice(0, 4) || "";
  const [homeQuery, setHomeQuery] = useState("");
  const [homeSearchOpen, setHomeSearchOpen] = useState(false);
  const [starFilter, setStarFilter] = useState<StarFilter>("all");
  const [starChip, setStarChip] = useState("");
  const [headlineOpen, setHeadlineOpen] = useState(false);
  const clock = useSyncExternalStore(subscribeLiveClock, getLiveClock, getLiveClock);
  const pendingFeed = feedMatches.filter((match) => isPendingFixture(match));
  const activeFeed = feedMatches.filter((match) => !isPendingFixture(match));
  const [pendingOpen, setPendingOpen] = useState(false);
  const shownFeed = pinStars
    ? pinStarredFirst(
      homeQuery.trim()
        ? activeFeed.filter((match) => `${match.home.nameZh}${match.away.nameZh}${match.leagueNameZh}${match.home.name}${match.away.name}`.includes(homeQuery.trim()))
        : activeFeed,
      stars,
    )
    : (homeQuery.trim()
      ? activeFeed.filter((match) => `${match.home.nameZh}${match.away.nameZh}${match.leagueNameZh}${match.home.name}${match.away.name}`.includes(homeQuery.trim()))
      : activeFeed);
  const upcomingBase = scopedMatches
    .filter((match) => match.state === "pre")
    .sort((a, b) => compareHomeFeed(a, b, footballChannel))
    .slice(0, 12);
  const upcomingFeed = pinStars ? pinStarredFirst(upcomingBase, stars) : upcomingBase;
  const hotLabels = useMemo(() => dailyHotLabels(scopedMatches), [scopedMatches]);
  const sportChannel = !starsChannel && !footballChannel;
  const scheduleText = (match: Match) => {
    const day = match.singaporeDate.slice(5);
    if (match.state === "post") return `${day} 已完场`;
    if (match.state === "in") return `${day} 进行中`;
    return `${day} 即将开赛`;
  };

  useEffect(() => {
    setStarFilter("all");
    setStarChip("");
    setHeadlineOpen(false);
  }, [category]);

  const visibleNews = useMemo(() => {
    const query = homeQuery.trim();
    return news.filter((item) => {
      if (starsChannel) {
        if (starFilter !== "all" && starTopicOf(item) !== starFilter) return false;
        if (!matchesStarChip(item, starChip)) return false;
      }
      if (!query) return true;
      return `${item.title}${item.summary}${item.source}${item.categoryLabel}${item.topicLabel}`.includes(query);
    });
  }, [news, starsChannel, starFilter, starChip, homeQuery]);

  const headline = starsChannel ? visibleNews[0] || null : null;
  const starEmpty = starsChannel && !newsLoading && !newsError && news.length > 0 && visibleNews.length === 0;
  const starChipMiss = Boolean(starChip) && starEmpty;

  return (
    <div className={`home-tab${starsChannel ? " stars-home" : ""}${cardsEnter ? " cards-enter" : ""}`}>
      <header className="home-hero-bar">
        <div className="home-brand-row">
          <span className="home-brand-lockup">
            <img className="brand-logo" src="/brand/k3-crown-logo.png" alt="" width={28} height={28} />
            <strong>{APP_NAME}</strong>
          </span>
          <div className="home-brand-tools">
            <button className="icon-btn" onClick={() => setHomeSearchOpen((v) => !v)} aria-label="搜索">
              <HeaderGlyph name="search" />
            </button>
            <button className={`icon-btn filter-entry ${filterOn ? "on-filter" : ""}`} onClick={onFilter} aria-label={filterOn ? `筛选，角标 ${filterBadge}` : "筛选"}>
              <HeaderGlyph name="filter" />
              {filterOn ? <b className="filter-badge">{filterBadge}</b> : null}
            </button>
          </div>
        </div>
        {homeSearchOpen && (
          <input className="search" value={homeQuery} onChange={(e) => setHomeQuery(e.target.value)} placeholder={starsChannel ? "搜索球星或资讯" : "搜索球队或联赛"} autoFocus />
        )}
        <div className="home-cats">
          {HOME_CATEGORIES.map((item) => (
            <button key={item.id} className={category === item.id ? "on" : ""} onClick={() => onCategory(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {starsChannel ? (
        <section className="star-page">
          {headline ? (
            <article className="star-headline">
              <span className="news-tags">
                <span className="news-pill">球星头条</span>
                <span className={`news-topic ${badgeClass(headline.topic)}`}>{headline.topicLabel}</span>
              </span>
              <strong>{headline.title}</strong>
              {headline.summary ? <p>{headline.summary}</p> : null}
              <em>{headline.source} · {headline.timeLabel} · 北京时间/新加坡时间</em>
              <div className="star-headline-actions">
                <button type="button" className="ghost" onClick={() => setHeadlineOpen((open) => !open)}>
                  {headlineOpen ? "收起详情" : "展开详情"}
                </button>
                <a href={headline.url} target="_blank" rel="noopener noreferrer">阅读原文</a>
              </div>
              {headlineOpen ? (
                <div className="star-headline-detail">
                  <p>{headline.summary || headline.title}</p>
                  <span>{headline.source} · {headline.timeLabel}</span>
                </div>
              ) : null}
            </article>
          ) : (
            <div className="star-headline empty-star">
              {newsLoading ? "正在读取球星头条…" : "暂时没有读到球星头条，可稍后刷新"}
            </div>
          )}

          <div className="news-topics star-filters">
            {STAR_TOPIC_PILLS.map(([id, label]) => (
              <button key={id} className={starFilter === id ? "on" : ""} onClick={() => setStarFilter(id)}>
                {label}
              </button>
            ))}
          </div>
          <div className="star-chips">
            <button className={!starChip ? "on" : ""} onClick={() => setStarChip("")}>热门球星</button>
            {STAR_CHIPS.map((chip) => (
              <button key={chip.id} className={starChip === chip.id ? "on" : ""} onClick={() => setStarChip(chip.id)}>
                {chip.label}
              </button>
            ))}
          </div>

          <div className="news-head">
            <div>
              <h2>球星动态</h2>
              <p className="muted">{newsSource || "实时中文球星资讯"} · 新加坡·北京时间</p>
            </div>
            <button className="ghost" onClick={onRefreshNews}>刷新</button>
          </div>
          {newsLoading && news.length === 0 && <div className="empty">正在读取球星资讯…</div>}
          {newsError && news.length === 0 && <div className="empty">{newsError}</div>}
          {!newsLoading && !newsError && news.length === 0 && <div className="empty">这一栏暂时没有读到实时球星资讯。</div>}
          {starChipMiss ? <div className="empty">暂无该球星最新快讯，可切换查看全部球星</div> : null}
          {starEmpty && !starChipMiss ? <div className="empty">这一栏暂时没有符合条件的球星资讯。</div> : null}
          <div className="news-list">
            {visibleNews.map((item) => (
              <a
                key={item.id}
                className="news-card star-card"
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span className="news-tags">
                  <span className="news-pill">{item.categoryLabel}</span>
                  <span className={`news-topic ${badgeClass(item.topic)}`}>{item.topicLabel}</span>
                </span>
                <strong>{item.title}</strong>
                {item.summary ? <p className="news-summary">{item.summary}</p> : null}
                <em>{item.source} · {item.timeLabel}</em>
              </a>
            ))}
          </div>
        </section>
      ) : (
        <>
          {featured ? (
            <button className="feature-card depth-tilt" onClick={() => onOpen(featured)} {...depthTiltHandlers()}>
              <span className="stadium-glow left" />
              <span className="stadium-glow right" />
              <span className="stadium-pitch" />
              <span className="feature-kicker">
                {heroYear} {heroLeague}{isHotMatch(featured) ? "🔥" : ""}
                {featured.state === "in" ? " · 进行中" : featured.state === "post" ? ` · ${finishBadge(featured)}` : " · 焦点战"}
              </span>
              <span className="feature-teams">
                <span className="feature-side">
                  <TeamCrest logo={featured.home.logo} name={featured.home.nameZh} size={48} />
                  <b>{featured.home.nameZh}</b>
                </span>
                <span className="feature-vs">
                  {boardScoreText(featured)}
                </span>
                <span className="feature-side">
                  <TeamCrest logo={featured.away.logo} name={featured.away.nameZh} size={48} />
                  <b>{featured.away.nameZh}</b>
                </span>
              </span>
              <span className="feature-meta">
                {sportChannel ? `${scheduleText(featured)} · ${featured.kickoffTime}` : `${featured.singaporeDate} ${formatSingaporeWeekday(featured.singaporeDate)} · ${featured.state === "post" ? finishBadge(featured) : `${featured.kickoffTime} 开赛`}`}{featured.state === "pre" ? ` · ${kickoffCountdown(featured.kickoff, clock)}` : ""} · 新加坡·北京时间
                {finishSubline(featured) ? ` · ${finishSubline(featured)}` : ""}
              </span>
              <span className="feature-venue">{featured.venue || "查看比赛详情与皇冠盯盘"}</span>
            </button>
          ) : sportChannel && !loading ? null : (
            <div className="feature-card empty-feature">{loading ? `正在挑选今日${selected.label}焦点…` : `这一栏暂无${selected.label}焦点赛程`}</div>
          )}

          <div className="shortcut-row">
            {([
              ["model", "数据模型"],
              ["crown", "皇冠盯盘"],
              ["library", "资料库"],
              ["alerts", "提醒中心"],
            ] as const).map(([id, label]) => (
              <button key={id} onClick={() => onShortcut(id)}>
                <ShortcutArt name={id} />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {footballChannel ? (
            <div className="feed-tabs">
              {([
                ["football", "足球"],
                ["live", "滚球"],
                ["focus", "焦点"],
                ["over", "大球"],
                ["btts", "双方进球"],
              ] as const).map(([id, label]) => (
                <button key={id} className={feed === id ? "on" : ""} onClick={() => onFeed(id)}>
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <div className="feed-tabs">
              <button className="on">{selected.label}即时</button>
            </div>
          )}

          <div className="feed-list">
            {shownFeed.length === 0 && feed === "live" && footballChannel && !unlockHint ? (
              <>
                <div className="live-empty">当前暂无进行中比赛</div>
                {upcomingFeed.map((match) => (
                    <div key={match.id} className="feed-card" style={{ ["--stagger" as string]: "1" }} role="button" tabIndex={0} onClick={() => onOpen(match)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onOpen(match); }}>
                      <div className="feed-top">
                        <span className="feed-league">
                          <span className="league-pill" style={{ color: match.leagueColor }}>{shortLeagueTag(match.leagueNameZh, match.leagueName)}{isHotMatch(match) ? "🔥" : ""}</span>
                          {pinStars && stars.includes(match.id) ? <i className="pin-tag">置顶</i> : null}
                        </span>
                        <span className="feed-top-side">
                          <em>{hotLabels.get(match.id) ? `${hotLabels.get(match.id)} · ` : ""}{match.kickoffTime}</em>
                          <button type="button" className={`feed-star ${stars.includes(match.id) ? "on" : ""}`} aria-label={stars.includes(match.id) ? "取消置顶关注" : "置顶关注"} onClick={(e) => { e.stopPropagation(); onStar?.(match.id); }}>{stars.includes(match.id) ? "★" : "☆"}</button>
                        </span>
                      </div>
                      <div className="feed-score">
                        <b>{match.home.nameZh}</b>
                        <TeamCrest logo={match.home.logo} name={match.home.nameZh} size={22} />
                        <strong>VS</strong>
                        <TeamCrest logo={match.away.logo} name={match.away.nameZh} size={22} />
                        <b>{match.away.nameZh}</b>
                      </div>
                      <div className="feed-sub">
                        {match.singaporeDate} {match.kickoffTime} · {kickoffCountdown(match.kickoff, clock)}
                      </div>
                    </div>
                  ))}
              </>
            ) : shownFeed.length === 0 ? (
              <div className="empty">
                <p>{loading ? `正在读取${selected.label}赛程…` : unlockHint || (sportChannel ? `前后 3 天暂无${selected.label}公开赛程。` : "这一栏暂时没有符合条件的比赛。")}</p>
                {unlockHint ? (
                  <button className="primary news-settings" onClick={onOpenSettings}>去数据源设置</button>
                ) : null}
              </div>
            ) : null}
            {shownFeed.map((match, index) => (
              <div key={match.id} className="feed-card" style={{ ["--stagger" as string]: String(Math.min(index + 1, 8)) }} role="button" tabIndex={0} onClick={() => onOpen(match)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onOpen(match); }}>
                <div className="feed-top">
                  <span className="feed-league">
                    <span className="league-pill" style={{ color: match.leagueColor }}>{shortLeagueTag(match.leagueNameZh, match.leagueName)}{isHotMatch(match) ? "🔥" : ""}</span>
                    {pinStars && stars.includes(match.id) ? <i className="pin-tag">置顶</i> : null}
                  </span>
                  <span className="feed-top-side">
                    <em className={match.state === "in" ? "live" : ""}>{hotLabels.get(match.id) ? `${hotLabels.get(match.id)} · ` : ""}{sportChannel ? scheduleText(match) : match.state === "in" ? (liveMinuteLabel(match, match.clockSyncedAt || undefined, clock) || match.statusText || match.minute) : match.state === "post" ? finishBadge(match) : match.kickoffTime}</em>
                    <button type="button" className={`feed-star ${stars.includes(match.id) ? "on" : ""}`} aria-label={stars.includes(match.id) ? "取消置顶关注" : "置顶关注"} onClick={(e) => { e.stopPropagation(); onStar?.(match.id); }}>{stars.includes(match.id) ? "★" : "☆"}</button>
                  </span>
                </div>
                <div className="feed-score">
                  <b>{match.home.nameZh}</b>
                  <TeamCrest logo={match.home.logo} name={match.home.nameZh} size={22} />
                  <strong>{boardScoreText(match)}</strong>
                  <TeamCrest logo={match.away.logo} name={match.away.nameZh} size={22} />
                  <b>{match.away.nameZh}</b>
                </div>
                <div className="feed-sub">
                  {sportChannel ? `${scheduleText(match)} · ${match.kickoffTime}` : `${match.singaporeDate} ${match.kickoffTime}`}
                  {match.state === "pre" ? ` · ${kickoffCountdown(match.kickoff, clock)}` : ""}
                  {finishSubline(match) ? <> · <span className="finish-subline">{finishSubline(match)}</span></> : null}
                  {match.state === "in" && listMarketText(match) ? ` · ${listMarketText(match)}` : match.referenceLine?.overUnder != null ? ` · 大小 ${match.referenceLine.overUnder}` : ""}
                  {halfScoreLabel(match) ? ` · ${halfScoreLabel(match)}` : ""}
                  {(!match.sport || match.sport === "football") && match.state !== "pre" && (match.corners?.home ?? match.home.corners) != null && (match.corners?.away ?? match.away.corners) != null ? ` · 角 ${match.corners?.home ?? match.home.corners}-${match.corners?.away ?? match.away.corners}` : ""}
                  {(!match.sport || match.sport === "football") && match.state !== "pre" && ((match.yellowCards?.home ?? match.home.yellow ?? 0) + (match.yellowCards?.away ?? match.away.yellow ?? 0) > 0) ? ` · 黄 ${(match.yellowCards?.home ?? match.home.yellow ?? 0)}-${(match.yellowCards?.away ?? match.away.yellow ?? 0)}` : ""}
                  {(!match.sport || match.sport === "football") && match.state !== "pre" && ((match.redCards?.home ?? match.home.red ?? 0) + (match.redCards?.away ?? match.away.red ?? 0) > 0) ? ` · 红 ${(match.redCards?.home ?? match.home.red ?? 0)}-${(match.redCards?.away ?? match.away.red ?? 0)}` : ""}
                  {(!match.sport || match.sport === "football") && bothScored(match) ? " · 双方进球" : ""}
                  {match.state === "in" && lastGoalText(match) ? ` · ${lastGoalText(match)}` : ""}
                </div>
              </div>
            ))}
            {pendingFeed.length ? (
              <div className="pending-group">
                <button type="button" className="pending-toggle" aria-expanded={pendingOpen} onClick={() => setPendingOpen((open) => !open)}>
                  待定/延期 {pendingFeed.length}
                  <span>{pendingOpen ? "收起" : "展开"}</span>
                </button>
                {pendingOpen ? pendingFeed.map((match) => (
                  <div key={match.id} className="feed-card" role="button" tabIndex={0} onClick={() => onOpen(match)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onOpen(match); }}>
                    <div className="feed-top">
                      <span className="feed-league">
                        <span className="league-pill" style={{ color: match.leagueColor }}>{shortLeagueTag(match.leagueNameZh, match.leagueName)}</span>
                      </span>
                      <span className="feed-top-side"><em>{match.statusText || "待定"}</em></span>
                    </div>
                    <div className="feed-score">
                      <b>{match.home.nameZh}</b>
                      <TeamCrest logo={match.home.logo} name={match.home.nameZh} size={22} />
                      <strong>VS</strong>
                      <TeamCrest logo={match.away.logo} name={match.away.nameZh} size={22} />
                      <b>{match.away.nameZh}</b>
                    </div>
                    <div className="feed-sub">{match.singaporeDate} {match.kickoffTime}</div>
                  </div>
                )) : null}
              </div>
            ) : null}
          </div>

        </>
      )}
    </div>
  );
}

export type { FeedTab, HomeCategoryId };
