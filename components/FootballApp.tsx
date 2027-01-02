"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { HomeTab, type FeedTab } from "@/components/HomeTab";
import { InsightsTab, type InsightMode } from "@/components/InsightsTab";
import { LibraryTab } from "@/components/LibraryTab";
import { ProfileTab, type ProfilePanel } from "@/components/ProfileTab";
import { MatchDetailView } from "@/components/MatchDetailView";
import { OddsMoveDrawer } from "@/components/OddsMoveDrawer";
import { MiniTracker } from "@/components/MiniTracker";
import { FollowScoreStrip } from "@/components/FollowScoreStrip";
import { ConfidenceStrip } from "@/components/ConfidenceStrip";
import { listMarketText } from "@/components/OddsBoard";
import { lineJumpBadge } from "@/lib/odds";
import { liveWaterStamp, matchHasGenuineOddsMove, oddsViewLines, openLiveMoveLine, primaryListBook } from "@/lib/odds-move";
import { liveMarketFlag } from "@/lib/live-odds";
import { SportDetailView } from "@/components/SportDetailView";
import { GlossySportIcon, HeaderGlyph } from "@/components/SportIcons";
import { TabIcon, TeamCrest } from "@/components/SportArt";
import { safeFetchJson } from "@/lib/safe-fetch";
import { DEFAULT_FAVORITE_SLUGS, HOME_CATEGORIES, boardScoreText, extraTimeNote, finishBadge, finishSubline, halfScoreLabel, isLiveExtraTime, liveExtraBadge, type HomeCategoryId } from "@/lib/catalog";
import type { NewsItem, NewsTopic } from "@/lib/news";
import { createDemoMatches, demoDetail, tickDemoMatches } from "@/lib/demo";
import {
  parseOddsInput,
  profitUnits,
} from "@/lib/odds";
import {
  loadAlerts,
  loadCrown,
  loadFavoriteLeagues,
  loadSettings,
  loadStars,
  loadMiniTrackerCollapsed,
  loadMiniTrackerHidden,
  loadWatch,
  loadCleanWatchPref,
  saveAlerts,
  saveCrown,
  saveFavoriteLeagues,
  saveMiniTrackerCollapsed,
  saveMiniTrackerHidden,
  saveSettings,
  saveStars,
  saveWatch,
} from "@/lib/storage";
import { playCornerChime, playGoalWhistle, playRedCardChime, playStrongRedAlert, unlockAlertAudio, type AlertMode } from "@/lib/alert-audio";
import { loadWatchAlerts } from "@/lib/watch-alerts";
import { arrangeInstantList, compareHotFirst, compareInstant, dailyHotLabels, instantSection, isHotMatch, pinStarredFirst, todayFocusMatches } from "@/lib/heat";
import { isPendingFixture } from "@/lib/live-guard";
import { freshLiveTicks } from "@/lib/live-fresh";
import { leagueBySlug, shortLeagueTag } from "@/lib/leagues";
import { kickoffCountdown } from "@/lib/kickoff-countdown";
import { computeResultPanlu } from "@/lib/result-panlu";
import { formatSingaporeClock, formatSingaporeDate, formatSingaporeWeekday, shiftSingaporeDate } from "@/lib/time";
import type {
  AlertRule,
  AppSettings,
  CrownTrack,
  MarketBook,
  Match,
  MatchDetail,
  OddsFormat,
  RefreshInterval,
  ScoreboardPayload,
  SportId,
  LiveTick,
  WatchEntry,
  WatchResult,
} from "@/lib/types";
import { APP_NAME, APP_VERSION } from "@/lib/version";
import { activateTelegramSession, alertHaptic, setTelegramBackButton, syncTelegramChrome, telegramHaptic } from "@/lib/telegram";
import { getLiveClock, liveMinuteLabel, subscribeLiveClock } from "@/lib/live-clock";
import { applyLiveTicks, mergeTickBatch, tickMatches } from "@/lib/live-ticks";
import { closeDroppedLiveMatches } from "@/lib/live-guard";
import { ensureGoalEvents, lastGoalText } from "@/lib/goal-fallback";
import { boardCacheKey, readBoard, readHomeBoard, readMatchDetail, readMatchSnapshot, rememberBoard, rememberDetail, rememberHomeBoard, rememberMatch, rememberMatches } from "@/lib/match-cache";
import { useProgressiveCount } from "@/lib/progressive";

type Tab = "home" | "matches" | "insights" | "library" | "me" | "watch";
type Filter = "all" | "live" | "pre" | "post" | "stars";
type SortMode = "hot" | "time" | "live" | "league";
type GameFilter = "all" | "lol" | "cs2" | "dota2" | "valorant";

const SPORT_TABS: Array<[SportId, string]> = [
  ["football", "足球"],
  ["basketball", "篮球"],
  ["esports", "电竞"],
  ["tennis", "网球"],
  ["baseball", "棒球"],
  ["volleyball", "排球"],
  ["table_tennis", "乒乓球"],
  ["badminton", "羽毛球"],
];

const SPORT_LABEL: Record<SportId, string> = {
  football: "足球",
  basketball: "篮球",
  esports: "电竞",
  tennis: "网球",
  baseball: "棒球",
  volleyball: "排球",
  table_tennis: "乒乓球",
  badminton: "羽毛球",
};

function sportHeaders(settings: AppSettings): HeadersInit {
  const headers: Record<string, string> = {};
  if (settings.apiFootballKey.trim()) headers["x-api-football-key"] = settings.apiFootballKey.trim();
  if (settings.apiSportsKey.trim()) headers["x-api-sports-key"] = settings.apiSportsKey.trim();
  if (settings.pandascoreKey.trim()) headers["x-pandascore-key"] = settings.pandascoreKey.trim();
  if (settings.betsapiToken.trim()) headers["x-betsapi-token"] = settings.betsapiToken.trim();
  return headers;
}

function homeSportOf(category: string): SportId | "stars" {
  return HOME_CATEGORIES.find((item) => item.id === category)?.sport || "football";
}

function homeMatchesFor(category: string, football: Match[], sportMatches: Match[]): Match[] {
  if (category === "stars") return [];
  const sport = homeSportOf(category);
  if (sport === "football") return football.filter((match) => !match.sport || match.sport === "football");
  return sportMatches.filter((match) => match.sport === sport);
}

function newsCategoryOf(category: string): string {
  if (category === "hot") return "all";
  return category;
}

function canOpenDetail(id: string): boolean {
  return /^\d{5,12}$/.test(id) || /^(af-\d+|bf-\d+|ls-\d+|lsb-\d+|bb-(nba|ncaab)-\d+|bs-mlb-\d+|vb-(ncaavb-m|ncaavb-w)-\d+|bt-(92|94)-\d+)$/.test(id);
}

function isFootballMatch(match: Match): boolean {
  return !match.sport || match.sport === "football";
}

interface EventBanner {
  id: string;
  kind: "goal" | "red" | "corner" | "ft";
  match: Match;
  minute: string;
  homeScore: number;
  awayScore: number;
  side?: "home" | "away";
}

type FlashKind = "goal" | "red" | "corner";

function buzz(kind: "goal" | "red" | "other" = "other") {
  // 提示音函数里已经走 Telegram 震动；这里只补横幅出现、但本次没有播音的情况。
  if (kind === "other") alertHaptic("other");
}

function inAlertScope(settings: AppSettings | null, match: Pick<Match, "id" | "leagueId" | "leagueSlug" | "leagueName" | "leagueNameZh"> | null, stars: string[]): boolean {
  if (!settings || !match) return false;
  const mode = settings.alertMode === "mute" ? (settings.alertsOnlyStars ? "stars" : "all") : settings.alertMode;
  if (mode === "stars") return stars.includes(match.id);
  if (mode === "major") return isHotMatch(match as Match);
  return true;
}

function alertsHear(settings: AppSettings | null, match: Pick<Match, "id" | "leagueId" | "leagueSlug" | "leagueName" | "leagueNameZh"> | null, stars: string[]): boolean {
  if (loadCleanWatchPref()) return false;
  return inAlertScope(settings, match, stars) && settings?.sound !== false;
}

function liveMinuteReached(match: Match, floor: number): boolean {
  const raw = `${match.minute || ""} ${match.statusText || ""}`;
  if (/\bHT\b|中场/.test(raw)) return floor <= 45;
  const hit = raw.match(/(\d+)(?:\+(\d+))?/);
  if (!hit) return false;
  return Number(hit[1]) + Number(hit[2] || 0) >= floor;
}

function liveCornerTotal(match: Match): number | null {
  const home = match.corners?.home ?? match.home.corners;
  const away = match.corners?.away ?? match.away.corners;
  if (home == null || away == null) return null;
  return home + away;
}

function liveRedTotal(match: Match): number {
  return (match.redCards?.home ?? match.home.red ?? 0) + (match.redCards?.away ?? match.away.red ?? 0);
}

function eventPopupOn(settings: AppSettings | null, kind: FlashKind): boolean {
  if (!settings) return false;
  if (kind === "goal") return settings.goalPopup !== false;
  if (kind === "red") return settings.redPopup !== false;
  return settings.cornerPopup !== false;
}

function cornerTotal(home: number | null | undefined, away: number | null | undefined): number | null {
  if (home == null || away == null) return null;
  return home + away;
}

function applyAlertMode(settings: AppSettings, mode: AlertMode): AppSettings {
  return {
    ...settings,
    alertMode: mode,
    alertsOnlyStars: mode === "stars",
    sound: mode !== "mute",
  };
}

function hasQuotedMarket(match: Match, crown?: CrownTrack): boolean {
  if (crown && (crown.ahLine || crown.ouLine)) return true;
  const book = match.market;
  if (book && (book.ahLive || book.ouLive || book.mlLive || book.ahOpen || book.ouOpen || book.mlOpen)) return true;
  const ref = match.referenceLine;
  return Boolean(ref && (ref.handicap != null || ref.overUnder != null || ref.homeOddsEu != null || ref.overOddsEu != null));
}

function minuteNumber(match: Match): number | null {
  const raw = match.minute || match.statusText;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : null;
}

function scoreText(match: Match): string {
  return boardScoreText(match);
}

function listLines(match: Match, crown?: CrownTrack): string {
  return listMarketText(match, crown);
}

function hasCrownLine(crown?: CrownTrack): boolean {
  return Boolean(crown && (crown.ahLine || crown.ouLine));
}

function isHalfTime(match: Match): boolean {
  return match.statusText === "中场" || match.minute === "中场" || match.minute === "HT" || match.statusText === "HT";
}

function subscribeIdleClock() {
  return () => undefined;
}

export function FootballApp() {
  const [tab, setTab] = useState<Tab>("home");
  const [mountedTabs, setMountedTabs] = useState({ home: true, matches: false, insights: false, library: false, me: false });
  const [homeCategory, setHomeCategory] = useState<HomeCategoryId>("hot");
  const [newsTopic, setNewsTopic] = useState<NewsTopic>("all");
  const [homeFeed, setHomeFeed] = useState<FeedTab>("football");
  const [scopeMatches, setScopeMatches] = useState<Match[]>([]);
  const [homeMatches, setHomeMatches] = useState<Match[]>([]);
  const [homeHint, setHomeHint] = useState("");
  const [news, setNews] = useState<NewsItem[]>([]);
  const [newsLoading, setNewsLoading] = useState(true);
  const [newsSource, setNewsSource] = useState("");
  const [newsError, setNewsError] = useState("");
  const [favorites, setFavorites] = useState<string[]>(DEFAULT_FAVORITE_SLUGS);
  const [favEditing, setFavEditing] = useState(false);
  const [librarySlug, setLibrarySlug] = useState("eng.1");
  const [insightMode, setInsightMode] = useState<InsightMode>("model");
  const [profilePanel, setProfilePanel] = useState<ProfilePanel>("none");
  const [filter, setFilter] = useState<Filter>("all");
  const [liveQuick, setLiveQuick] = useState<"all" | "odds" | "late" | "red" | "corners" | "stars">("all");
  const [sport, setSport] = useState<SportId>("football");
  const [gameFilter, setGameFilter] = useState<GameFilter>("all");
  const [groupMode, setGroupMode] = useState(false);
  const [quickSettings, setQuickSettings] = useState(false);
  const [query, setQuery] = useState("");
  const [leaguePick, setLeaguePick] = useState<string[]>([]);
  const [leagueNone, setLeagueNone] = useState(false);
  const [leagueDraft, setLeagueDraft] = useState<"all" | "none" | string[]>("all");
  const [oddsOnly, setOddsOnly] = useState(false);
  const [oddsOnlyDraft, setOddsOnlyDraft] = useState(false);
  const [listView, setListView] = useState<"standard" | "odds">("standard");
  const [moveOnly, setMoveOnly] = useState(false);
  const [moveMatch, setMoveMatch] = useState<Match | null>(null);
  const [listBooks, setListBooks] = useState<Record<string, MarketBook | null>>({});
  const [listBookSets, setListBookSets] = useState<Record<string, MarketBook[]>>({});
  const listBooksRef = useRef<Record<string, MarketBook | null>>({});
  const [date, setDate] = useState(formatSingaporeDate());
  const [payload, setPayload] = useState<ScoreboardPayload | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState("");
  const [stars, setStars] = useState<string[]>([]);
  const [alerts, setAlerts] = useState<AlertRule[]>([]);
  const [crown, setCrown] = useState<Record<string, CrownTrack>>({});
  const [watch, setWatch] = useState<WatchEntry[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [miniHidden, setMiniHidden] = useState("");
  const [miniCollapsed, setMiniCollapsed] = useState(false);
  const [installHidden, setInstallHidden] = useState(false);
  const [selected, setSelected] = useState<Match | null>(null);
  const [detail, setDetail] = useState<MatchDetail | null>(null);
  const [toasts, setToasts] = useState<Array<{ id: number; text: string }>>([]);
  const [eventBanner, setEventBanner] = useState<EventBanner | null>(null);
  const bannerTimer = useRef<number | null>(null);
  const tickPrev = useRef<Record<string, { home: number; away: number; red: number; corners: number | null }>>({});
  const prevStates = useRef<Record<string, Match["state"]>>({});
  const liveIndex = useRef<Match[]>([]);
  const starsRef = useRef<string[]>([]);
  const watchRef = useRef<WatchEntry[]>([]);
  const [flashIds, setFlashIds] = useState<Record<string, FlashKind>>({});
  const [goalSides, setGoalSides] = useState<Record<string, "home" | "away">>({});
  const [waterFlash, setWaterFlash] = useState<Record<string, boolean>>({});
  const prevWater = useRef<Record<string, string>>({});
  const waterTimer = useRef<number | null>(null);
  const [pull, setPull] = useState(0);
  const pullRef = useRef(0);
  const syncedAt = useRef<Record<string, number>>({});
  const lastTicks = useRef<LiveTick[]>([]);
  const listScroll = useRef(0);
  const prevRed = useRef<Record<string, number>>({});
  const prevLines = useRef<Record<string, string>>({});
  const prevCorners = useRef<Record<string, number>>({});
  const [updateReady, setUpdateReady] = useState(false);
  const [swVersion, setSwVersion] = useState(APP_VERSION);
  const [demoTick, setDemoTick] = useState(0);
  const [pendingOpen, setPendingOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [leagueSheet, setLeagueSheet] = useState(false);
  const [sortSheet, setSortSheet] = useState(false);
  const [cardsEnter, setCardsEnter] = useState(true);
  const [sortMode, setSortMode] = useState<SortMode>("hot");
  const prevScores = useRef<Record<string, { home: number; away: number }>>({});
  const flashTimers = useRef<Record<string, number>>({});
  const extrasAt = useRef(0);
  const fired = useRef<Set<string>>(new Set());
  const touchY = useRef<number | null>(null);
  const waitingWorker = useRef<ServiceWorker | null>(null);
  const hydrated = useRef(false);
  const visitedTabs = useRef<Set<Tab>>(new Set(["home"]));
  const pendingTicks = useRef<LiveTick[]>([]);
  const tickFlush = useRef<number | null>(null);
  const matchLookup = useRef<Map<string, Match>>(new Map());
  const newsSeq = useRef(0);
  const newsRef = useRef<NewsItem[]>([]);
  newsRef.current = news;
  const homeSeq = useRef(0);
  const refreshSeq = useRef(0);
  const openSeq = useRef(0);
  const selectedRef = useRef<Match | null>(null);
  selectedRef.current = selected;

  const pushToast = useCallback((text: string, holdMs = 2800) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((list) => [{ id, text }, ...list].slice(0, 3));
    window.setTimeout(() => setToasts((list) => list.filter((item) => item.id !== id)), holdMs);
  }, []);

  const settingsRef = useRef<AppSettings | null>(null);
  const showEventBanner = useCallback((banner: EventBanner) => {
    const rank = (kind: EventBanner["kind"]) => (kind === "ft" ? 5 : kind === "goal" ? 4 : kind === "red" ? 2 : 1);
    setEventBanner((prev) => (prev && rank(prev.kind) > rank(banner.kind) ? prev : banner));
    if (alertsHear(settingsRef.current, banner.match, starsRef.current)) buzz(banner.kind === "goal" || banner.kind === "red" ? banner.kind : "other");
    if (bannerTimer.current) window.clearTimeout(bannerTimer.current);
    const followed = starsRef.current.includes(banner.match.id);
    const hold = banner.kind === "ft" ? 12000 : followed && (banner.kind === "goal" || banner.kind === "red") ? 7000 : banner.kind === "goal" ? 4500 : 5000;
    bannerTimer.current = window.setTimeout(() => setEventBanner(null), hold);
  }, []);

  const announceFullTime = useCallback((previous: Match[] | undefined, next: Match[]) => {
    if (!previous?.length) return;
    const followed = new Set([...starsRef.current, ...watchRef.current.map((entry) => entry.matchId)]);
    if (!followed.size) return;
    const before = new Map(previous.map((match) => [match.id, match]));
    for (const match of next) {
      const prev = before.get(match.id);
      if (!prev || !followed.has(match.id) || prev.state !== "in" || match.state !== "post") continue;
      showEventBanner({
        id: `${match.id}:ft:${match.home.score ?? 0}-${match.away.score ?? 0}`,
        kind: "ft",
        match,
        minute: "完",
        homeScore: match.home.score ?? 0,
        awayScore: match.away.score ?? 0,
      });
    }
  }, [showEventBanner]);

  useEffect(() => {
    activateTelegramSession("dark");
    setStars(loadStars());
    setAlerts(loadAlerts());
    setCrown(loadCrown());
    setWatch(loadWatch());
    setFavorites(loadFavoriteLeagues(DEFAULT_FAVORITE_SLUGS));
    setSettings(loadSettings());
    const savedView = window.localStorage.getItem("lvyin.listView");
    if (savedView === "odds" || savedView === "standard") setListView(savedView);
    setMiniHidden(loadMiniTrackerHidden());
    setMiniCollapsed(loadMiniTrackerCollapsed());
    hydrated.current = true;
  }, []);

  useEffect(() => {
    if (!hydrated.current || !settings) return;
    saveSettings(settings);
    document.documentElement.dataset.theme = settings.theme || "dark";
    syncTelegramChrome(settings.theme === "light" ? "light" : "dark");
  }, [settings]);

  useEffect(() => {
    if (!settings?.keepAwake) return;
    let lock: { release: () => Promise<void> } | null = null;
    let stopped = false;
    const requestLock = async () => {
      try {
        const wakeLock = (navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
        if (!wakeLock) return;
        lock = await wakeLock.request("screen");
      } catch {
        /* unsupported or denied: stay silent */
      }
    };
    void requestLock();
    const onVisible = () => {
      if (!stopped && document.visibilityState === "visible") void requestLock();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release().catch(() => undefined);
    };
  }, [settings?.keepAwake]);

  const refreshNews = useCallback(async (fresh = false) => {
    const seq = ++newsSeq.current;
    setNewsLoading((prev) => prev || newsRef.current.length === 0);
    try {
      const params = new URLSearchParams({ category: newsCategoryOf(homeCategory), topic: newsTopic });
      if (fresh) params.set("refresh", "1");
      const json = await safeFetchJson<{ ok?: boolean; error?: string; items?: NewsItem[]; source?: string; warning?: string }>(`/api/news?${params}`, { cache: "no-store" }, "新闻暂时无法刷新");
      if (seq !== newsSeq.current) return;
      if (!json.ok) throw new Error(json.error || "新闻暂时无法刷新");
      setNews(Array.isArray(json.items) ? json.items : []);
      setNewsSource(json.source || "");
      setNewsError(json.warning || "");
    } catch (err) {
      if (seq !== newsSeq.current) return;
      setNewsError(err instanceof Error ? err.message : "新闻暂时无法刷新");
    } finally {
      if (seq === newsSeq.current) setNewsLoading(false);
    }
  }, [homeCategory, newsTopic]);

  const boardAbort = useRef<AbortController | null>(null);
  const payloadRef = useRef<ScoreboardPayload | null>(null);
  payloadRef.current = payload;
  const refresh = useCallback(
    async (manual = false) => {
      if (!settings) return;
      const seq = ++refreshSeq.current;
      boardAbort.current?.abort();
      const boardCtrl = new AbortController();
      boardAbort.current = boardCtrl;
      if (manual) setRefreshing(true);
      try {
        const headers = sportHeaders(settings);
        const homeSportEarly = tab === "home" ? homeSportOf(homeCategory) : null;
        const homeBoardPromise = homeSportEarly && homeSportEarly !== "football" && homeSportEarly !== "stars"
          ? Promise.all([
            safeFetchJson<ScoreboardPayload>(`/api/matches?date=${formatSingaporeDate()}&sport=${homeSportEarly}&provider=${settings.provider}&nearby=1`, { cache: "no-store", headers }, "赛程暂时无法刷新，已保留上次内容"),
            safeFetchJson<ScoreboardPayload>(`/api/matches?date=${shiftSingaporeDate(formatSingaporeDate(), 1)}&sport=${homeSportEarly}&provider=${settings.provider}`, { cache: "no-store", headers }, "赛程暂时无法刷新，已保留上次内容"),
          ])
          : null;
        if (settings.provider === "custom" && sport === "football") {
          const target = settings.customJsonUrl.trim();
          if (!/^https:\/\//i.test(target)) throw new Error("自定义接口需使用 https 地址");
          const json = await safeFetchJson<ScoreboardPayload | Match[]>(target, { cache: "no-store" }, "自定义接口暂时无法读取");
          const matches = Array.isArray(json) ? json : json.matches;
          if (!Array.isArray(matches)) throw new Error("自定义接口需返回 matches 数组");
          if (seq !== refreshSeq.current) return;
          setPayload({
            ok: true,
            source: "custom",
            sourceLabel: "自定义 JSON",
            date,
            timezone: "Asia/Singapore",
            fetchedAt: new Date().toISOString(),
            cached: false,
            liveCount: matches.filter((m: Match) => m.state === "in").length,
            matches,
          });
          setScopeMatches(matches);
        } else {
          const boardSport = sport;
          const params = new URLSearchParams({ date, provider: settings.provider, sport: boardSport });
          if (boardSport !== "football") params.set("nearby", "1");
          const json = await safeFetchJson<ScoreboardPayload>(`/api/matches?${params}`, { cache: "no-store", headers, signal: boardCtrl.signal }, "比分暂时无法刷新，已保留上次内容");
          if (!json.ok) throw new Error(json.error || "比分暂时无法刷新，已保留上次内容");
          if (seq !== refreshSeq.current) return;
          const trusted = json;
          const mergedBoard = mergeBoardKeepingFreshTicks(payloadRef.current, trusted, syncedAt.current);
          const freshTicks = freshLiveTicks(lastTicks.current);
          const liveMatches = freshTicks.length ? applyLiveTicks(mergedBoard.matches, freshTicks) : mergedBoard.matches;
          const liveBoard = { ...mergedBoard, matches: liveMatches, liveCount: liveMatches.filter((match) => match.state === "in").length };
          rememberBoard(boardCacheKey(date, boardSport), liveBoard);
          rememberMatches(liveBoard.matches);
          announceFullTime(payloadRef.current?.matches, liveBoard.matches);
          setPayload(liveBoard);
          if (tab !== "home" || homeSportOf(homeCategory) === "football" || homeSportOf(homeCategory) === "stars") setLoading(false);
          setError("");
          const today = formatSingaporeDate();
          const tomorrow = shiftSingaporeDate(today, 1);
          const footballSeed = boardSport === "football" ? json.matches : [];
          const extraDates = [today, tomorrow].filter((day) => boardSport !== "football" || day !== date);
          const refreshExtras = boardSport !== "football" || manual || Date.now() - extrasAt.current > 30_000;
          const extras = refreshExtras
            ? await Promise.all(extraDates.map(async (day) => {
              const extraJson = await safeFetchJson<ScoreboardPayload>(`/api/matches?date=${day}&provider=${settings.provider}&sport=football`, { cache: "no-store", headers, signal: boardCtrl.signal }, "比分暂时无法刷新");
              if (extraJson.ok) rememberBoard(boardCacheKey(day, "football"), extraJson);
              return extraJson.ok ? extraJson.matches : [];
            }))
            : [];
          if (seq !== refreshSeq.current) return;
          if (refreshExtras) extrasAt.current = Date.now();
          const merged = new Map<string, Match>();
          for (const match of [...footballSeed, ...extras.flat()]) merged.set(match.id, match);
          if (merged.size) {
            setScopeMatches((prev) => {
              if (!refreshExtras && boardSport === "football") {
                const next = new Map(prev.map((match) => [match.id, match]));
                for (const match of json.matches) next.set(match.id, match);
                return [...next.values()];
              }
              return [...merged.values()];
            });
          }
        }

        if (seq !== refreshSeq.current) return;
        const homeSport = homeSportOf(homeCategory);
        const homeRequest = ++homeSeq.current;
        if (homeSport === "football" || homeSport === "stars") {
          setHomeHint("");
          if (homeSport === "stars") setHomeMatches([]);
        } else {
          const [homeJson, tomorrowJson] = homeBoardPromise
            ? await homeBoardPromise
            : await Promise.all([
              safeFetchJson<ScoreboardPayload>(`/api/matches?date=${formatSingaporeDate()}&sport=${homeSport}&provider=${settings.provider}&nearby=1`, { cache: "no-store", headers }, "赛程暂时无法刷新，已保留上次内容"),
              safeFetchJson<ScoreboardPayload>(`/api/matches?date=${shiftSingaporeDate(formatSingaporeDate(), 1)}&sport=${homeSport}&provider=${settings.provider}`, { cache: "no-store", headers }, "赛程暂时无法刷新，已保留上次内容"),
            ]);
          if (seq !== refreshSeq.current || homeRequest !== homeSeq.current) return;
          const merged = new Map<string, Match>();
          for (const match of [...(homeJson.ok ? homeJson.matches : []), ...(tomorrowJson.ok ? tomorrowJson.matches : [])]) {
            if (match.sport === homeSport) merged.set(match.id, match);
          }
          const nextMatches = [...merged.values()];
          rememberHomeBoard(String(homeSport), nextMatches);
          setHomeMatches(nextMatches);
          setHomeHint(nextMatches.length ? "" : homeJson.unlockHint || tomorrowJson.unlockHint || "");
          setLoading(false);
        }
        setUpdatedAt(formatSingaporeClock());
      } catch (err) {
        const aborted = boardCtrl.signal.aborted || (err instanceof DOMException && err.name === "AbortError");
        if (!aborted && seq === refreshSeq.current) setError(err instanceof Error ? err.message : "比分暂时无法刷新，已保留上次内容");
      } finally {
        if (seq === refreshSeq.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [date, settings, sport, tab, homeCategory, announceFullTime],
  );

  const hasLiveMatches = payload?.date === date && matchesSafeLive(payload);
  const fastLivePoll = tab === "matches"
    && (sport === "football" || sport === "basketball")
    && (filter === "live" || (filter === "all" && hasLiveMatches));
  const listPollMs = fastLivePoll ? 4000 : (settings?.refreshSec || 15) * 1000;

  useEffect(() => {
    if (!settings) return;
    void refresh();
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      void refresh();
    }, listPollMs);
    const onVis = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refresh, settings, listPollMs]);

  useEffect(() => {
    if (!settings) return;
    setNews([]);
    setNewsSource("");
    setNewsError("");
    setNewsLoading(true);
    void refreshNews();
    const timer = window.setInterval(() => void refreshNews(), 5 * 60_000);
    return () => window.clearInterval(timer);
  }, [refreshNews, settings]);

  useEffect(() => {
    if (!settings?.demoMode) return;
    const timer = window.setInterval(() => setDemoTick((n) => n + 1), 4000);
    return () => window.clearInterval(timer);
  }, [settings?.demoMode]);

  useEffect(() => {
    const cached = readBoard(boardCacheKey(date, sport));
    if (cached) {
      setPayload(cached);
      setLoading(false);
      return;
    }
    setLoading(true);
  }, [date, sport]);

  const matches = useMemo(() => {
    const real = (payload?.sport && payload.sport !== sport) || (payload?.date && payload.date !== date) ? [] : payload?.matches || [];
    const filtered = sport === "esports" && gameFilter !== "all" ? real.filter((match) => match.gameSlug === gameFilter) : real;
    if (sport !== "football" || !settings?.demoMode || date !== formatSingaporeDate()) return filtered;
    const demo = tickDemoMatches(createDemoMatches(), demoTick);
    return [...demo, ...filtered];
  }, [payload, settings?.demoMode, date, demoTick, sport, gameFilter]);

  const boardMatches = useMemo(() => {
    const merged = new Map<string, Match>();
    for (const match of [...scopeMatches, ...matches]) merged.set(match.id, match);
    const list = [...merged.values()];
    if (!settings?.demoMode) return list;
    const demo = tickDemoMatches(createDemoMatches(), demoTick);
    for (const match of demo) merged.set(match.id, match);
    return [...merged.values()];
  }, [scopeMatches, matches, settings?.demoMode, demoTick]);

  useEffect(() => {
    if (!selected) return;
    const fresh = boardMatches.find((match) => match.id === selected.id);
    if (!fresh) return;
    setSelected((prev) => (prev && prev.id === fresh.id ? fresh : prev));
    if (fresh.demo) setDetail(demoDetail(fresh));
  }, [boardMatches, selected?.id]);

  useEffect(() => {
    if (!selected || selected.demo || !canOpenDetail(selected.id)) return;
    const id = selected.id;
    let cancelled = false;
    const pull = async () => {
      try {
        const json = await safeFetchJson<{ ok?: boolean; match?: MatchDetail }>(`/api/matches/${id}`, { cache: "no-store", headers: settings ? sportHeaders(settings) : {} }, "比赛详情暂时无法刷新");
        if (!cancelled && json.ok && json.match) {
          setDetail((prev) => {
            if (json.match?.analysisPending && prev?.analysis && !prev.analysisPending) return prev;
            return ensureGoalEvents(json.match as MatchDetail);
          });
        }
      } catch {
        /* keep the last good detail */
      }
    };
    const liveOpen = (detail?.state || selected.state) === "in";
    const detailPollMs = liveOpen ? 3500 : (settings?.refreshSec || 15) * 1000;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      void pull();
    }, detailPollMs);
    const onVis = () => {
      if (document.visibilityState === "visible") void pull();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [selected?.id, selected?.demo, selected?.state, detail?.state, settings]);

  useEffect(() => {
    if (!settings) return;
    let closed = false;
    let source: EventSource | null = null;
    let fallback: number | null = null;
    const headers = sportHeaders(settings);
    const apply = (ticks: LiveTick[]) => {
      if (!ticks.length) return;
      lastTicks.current = mergeTickBatch(lastTicks.current, ticks);
      const stamp = Date.now();
      for (const tick of ticks) {
        syncedAt.current[tick.id] = tick.clockSyncedAt || stamp;
        const found = liveIndex.current.find((match) => match.id === tick.id || tickMatches(match, tick));
        if (found) syncedAt.current[found.id] = tick.clockSyncedAt || stamp;
      }
      if (settings) {
        for (const tick of ticks) {
          const home = tick.homeScore ?? 0;
          const away = tick.awayScore ?? 0;
          const red = (tick.homeRed || 0) + (tick.awayRed || 0);
          const corners = cornerTotal(tick.homeCorners, tick.awayCorners);
          const prev = tickPrev.current[tick.id];
          tickPrev.current[tick.id] = { home, away, red, corners };
          const tickKeys = Object.keys(tickPrev.current);
          if (tickKeys.length > 400) {
            for (const staleId of tickKeys.slice(0, tickKeys.length - 400)) delete tickPrev.current[staleId];
          }
          if (fired.current.size > 1500) {
            const extra = [...fired.current].slice(0, fired.current.size - 1500);
            for (const key of extra) fired.current.delete(key);
          }
          if (!prev || tick.state === "pre") continue;
          const found = liveIndex.current.find((match) => match.id === tick.id || tickMatches(match, tick));
          const matchId = found?.id || tick.id;
          const match = found || {
            id: tick.id,
            sport: "football" as const,
            leagueId: "",
            leagueSlug: "",
            leagueName: "",
            leagueNameZh: "",
            leagueColor: "#1E6BFF",
            kickoff: "",
            kickoffTime: "",
            singaporeDate: "",
            state: tick.state,
            statusText: tick.statusText,
            minute: tick.minute,
            clockSeconds: null,
            period: 0,
            home: { id: "", name: tick.homeName, nameZh: tick.homeNameZh || tick.homeName, shortName: tick.homeName, abbr: "", logo: "", score: home, corners: tick.homeCorners, yellow: tick.homeYellow, red: tick.homeRed },
            away: { id: "", name: tick.awayName, nameZh: tick.awayNameZh || tick.awayName, shortName: tick.awayName, abbr: "", logo: "", score: away, corners: tick.awayCorners, yellow: tick.awayYellow, red: tick.awayRed },
            htHome: null,
            htAway: null,
            venue: "",
            events: [],
            stats: null,
            referenceLine: null,
          };
          const scoped = inAlertScope(settings, found || match, starsRef.current);
          const hear = alertsHear(settings, found || match, starsRef.current);
          const pulse = (kind: FlashKind, side?: "home" | "away") => {
            setFlashIds((prevFlash) => ({ ...prevFlash, [matchId]: kind }));
            if (side) setGoalSides((prevSide) => ({ ...prevSide, [matchId]: side }));
            const timers = flashTimers.current;
            if (timers[matchId]) window.clearTimeout(timers[matchId]);
            timers[matchId] = window.setTimeout(() => {
              setFlashIds((prevFlash) => {
                if (!(matchId in prevFlash)) return prevFlash;
                const next = { ...prevFlash };
                delete next[matchId];
                return next;
              });
              setGoalSides((prevSide) => {
                if (!(matchId in prevSide)) return prevSide;
                const next = { ...prevSide };
                delete next[matchId];
                return next;
              });
              delete timers[matchId];
            }, kind === "goal" ? 5000 : 2600);
          };
          if (home > prev.home || away > prev.away) {
            const fireKey = `${matchId}:goal:${home}-${away}`;
            if (!fired.current.has(fireKey)) {
              fired.current.add(fireKey);
              const side = home > prev.home ? "home" : "away";
              pulse("goal", side);
              if (scoped && eventPopupOn(settings, "goal")) {
                showEventBanner({
                  id: `${tick.id}:goal:${home}-${away}`,
                  kind: "goal",
                  match: { ...match, minute: tick.minute || match.minute, home: { ...match.home, score: home }, away: { ...match.away, score: away } },
                  minute: tick.minute || match.minute || match.statusText,
                  homeScore: home,
                  awayScore: away,
                  side,
                });
              }
              if (scoped && hear) {
                try { playGoalWhistle(); } catch { /* autoplay may be blocked until a tap */ }
              }
            }
          }
          if (!scoped) continue;
          if (red > prev.red) {
            const fireKey = `${matchId}:red:${red}`;
            if (!fired.current.has(fireKey)) {
              fired.current.add(fireKey);
              pulse("red");
              if (eventPopupOn(settings, "red")) {
                showEventBanner({
                  id: `${tick.id}:red:${red}`,
                  kind: "red",
                  match,
                  minute: tick.minute || match.minute || match.statusText,
                  homeScore: home,
                  awayScore: away,
                });
              }
              if (hear) {
                try { playRedCardChime(); } catch { /* autoplay may be blocked */ }
              }
            }
          }
          if (corners != null && prev.corners != null && corners > prev.corners) {
            const fireKey = `${matchId}:corner:${corners}`;
            if (!fired.current.has(fireKey)) {
              fired.current.add(fireKey);
              pulse("corner");
              if (eventPopupOn(settings, "corner")) {
                showEventBanner({
                  id: `${tick.id}:corner:${corners}`,
                  kind: "corner",
                  match: { ...match, home: { ...match.home, corners: tick.homeCorners }, away: { ...match.away, corners: tick.awayCorners } },
                  minute: tick.minute || match.minute || match.statusText,
                  homeScore: home,
                  awayScore: away,
                });
              }
              if (hear) {
                try { playCornerChime(); } catch { /* autoplay may be blocked */ }
              }
            }
          }
        }
      }
      const prev = payloadRef.current;
      if (prev) {
        const nextMatches = applyLiveTicks(prev.matches, ticks);
        if (nextMatches !== prev.matches) announceFullTime(prev.matches, nextMatches);
      }
      setPayload((current) => {
        if (!current) return current;
        const nextMatches = applyLiveTicks(current.matches, ticks);
        if (nextMatches === current.matches) return current;
        rememberMatches(nextMatches);
        return { ...current, matches: nextMatches, liveCount: nextMatches.filter((match) => match.state === "in").length };
      });
    };
    const settleLiveList = (ticks: LiveTick[]) => {
      const prev = payloadRef.current;
      if (prev) {
        const nextMatches = closeDroppedLiveMatches(prev.matches, ticks);
        if (nextMatches !== prev.matches) announceFullTime(prev.matches, nextMatches);
      }
      setPayload((current) => {
        if (!current) return current;
        const nextMatches = closeDroppedLiveMatches(current.matches, ticks);
        if (nextMatches === current.matches) return current;
        rememberMatches(nextMatches);
        return { ...current, matches: nextMatches, liveCount: nextMatches.filter((match) => match.state === "in").length };
      });
    };
    const flushTicks = () => {
      tickFlush.current = null;
      const batch = pendingTicks.current;
      pendingTicks.current = [];
      if (batch.length) apply(batch);
    };
    const queueTicks = (ticks: LiveTick[], fetchedAt?: string) => {
      const fresh = freshLiveTicks(ticks, fetchedAt);
      if (!fresh.length || closed) return;
      ticks = fresh;
      pendingTicks.current = mergeTickBatch(pendingTicks.current, ticks);
      if (tickFlush.current != null) return;
      tickFlush.current = window.requestAnimationFrame(flushTicks);
    };
    const poll = async () => {
      try {
        const json = await safeFetchJson<{ ok?: boolean; ticks?: LiveTick[]; fetchedAt?: string; stale?: boolean }>("/api/live-fast", { cache: "no-store", headers }, "即时比分暂时无法刷新");
        if (!closed && json.ok && !json.stale) {
          queueTicks(json.ticks || [], json.fetchedAt);
          settleLiveList(json.ticks || []);
        }
      } catch {
        /* keep the last scoreboard */
      }
    };
    const startFallback = () => {
      if (fallback != null) return;
      void poll();
      fallback = window.setInterval(() => {
        if (!document.hidden) void poll();
      }, 3000);
    };
    if (settings.betsapiToken.trim()) {
      startFallback();
      return () => {
        closed = true;
        if (fallback != null) window.clearInterval(fallback);
      };
    }
    try {
      source = new EventSource("/api/live-stream");
      source.addEventListener("snapshot", (event) => {
        try {
          const json = JSON.parse((event as MessageEvent).data) as { ticks?: LiveTick[]; liveIds?: string[]; fetchedAt?: string; stale?: boolean };
          if (!json.stale) {
            queueTicks(json.ticks || [], json.fetchedAt);
            if (json.liveIds) settleLiveList(json.liveIds.map((id) => ({ id } as LiveTick)));
          }
        } catch {
          /* ignore a malformed live frame and keep the last scoreboard */
        }
      });
      source.addEventListener("diff", (event) => {
        try {
          const json = JSON.parse((event as MessageEvent).data) as { ticks?: LiveTick[]; liveIds?: string[]; fetchedAt?: string; stale?: boolean };
          if (!json.stale) {
            queueTicks(json.ticks || [], json.fetchedAt);
            if (json.liveIds) settleLiveList(json.liveIds.map((id) => ({ id } as LiveTick)));
          }
        } catch {
          /* ignore a malformed live frame and keep the last scoreboard */
        }
      });
      source.onerror = () => {
        source?.close();
        source = null;
        startFallback();
      };
    } catch {
      startFallback();
    }
    const watch = window.setTimeout(() => {
      if (!source || source.readyState === EventSource.CLOSED) startFallback();
    }, 4000);
    return () => {
      closed = true;
      source?.close();
      if (fallback != null) window.clearInterval(fallback);
      window.clearTimeout(watch);
      if (tickFlush.current != null) window.cancelAnimationFrame(tickFlush.current);
      pendingTicks.current = [];
    };
  }, [settings, showEventBanner, announceFullTime]);

  useEffect(() => {
    if (!settings || matches.length === 0) return;
    const nextFlash: Record<string, FlashKind> = {};
    const nextGoalSide: Record<string, "home" | "away"> = {};
    for (const match of matches) {
      const homeScore = match.home.score ?? 0;
      const awayScore = match.away.score ?? 0;
      const key = `${homeScore}-${awayScore}`;
      const prev = prevScores.current[match.id];
      const watched = inAlertScope(settings, match, stars);
      const hear = alertsHear(settings, match, stars);
      const scored = Boolean(prev && match.state !== "pre" && (homeScore > prev.home || awayScore > prev.away));
      const cancelled = Boolean(prev && match.state !== "pre" && (homeScore < prev.home || awayScore < prev.away));
      if (cancelled && watched) {
        pushToast(`VAR 取消进球 · ${match.home.nameZh} ${homeScore}-${awayScore} ${match.away.nameZh}`, 6000);
      }
      if (scored) {
        const fireKey = `${match.id}:goal:${key}`;
        if (!fired.current.has(fireKey)) {
          fired.current.add(fireKey);
          nextFlash[match.id] = "goal";
          nextGoalSide[match.id] = homeScore > (prev?.home ?? 0) ? "home" : "away";
          if (watched && eventPopupOn(settings, "goal")) {
            showEventBanner({
              id: fireKey,
              kind: "goal",
              match,
              minute: match.minute || match.statusText,
              homeScore,
              awayScore,
              side: nextGoalSide[match.id],
            });
          }
          if (watched && hear) try { playGoalWhistle(); } catch { /* autoplay may be blocked */ }
        }
        if (watched) {
          const text = `⚽ 进球！${match.home.nameZh} ${homeScore}-${awayScore} ${match.away.nameZh}`;
          if (settings.notifications && Notification.permission === "granted") {
            new Notification(`${APP_NAME} · 进球`, { body: text });
          }
        }
      }
      const reds = (match.redCards?.home ?? match.home.red) + (match.redCards?.away ?? match.away.red);
      const prevReds = prevRed.current[match.id];
      const watchPref = loadWatchAlerts()[match.id];
      if (prevReds != null && reds > prevReds && watchPref?.redHaptic && match.state === "in") {
        const fireKey = `${match.id}:red-watch:${reds}`;
        if (!fired.current.has(fireKey)) {
          fired.current.add(fireKey);
          pushToast(`红牌强提醒 · ${match.home.nameZh} ${scoreText(match)} ${match.away.nameZh}`);
          try { playStrongRedAlert(); } catch { /* autoplay may be blocked */ }
        }
      }
      if (prevReds != null && reds > prevReds && watched && match.state !== "pre") {
        const fireKey = `${match.id}:red:${reds}`;
        if (!fired.current.has(fireKey)) {
          fired.current.add(fireKey);
          nextFlash[match.id] = "red";
          if (eventPopupOn(settings, "red")) {
            showEventBanner({
              id: fireKey,
              kind: "red",
              match,
              minute: match.minute || match.statusText,
              homeScore,
              awayScore,
            });
          }
          if (hear) try { playRedCardChime(); } catch { /* autoplay may be blocked */ }
        }
      }
      const corners = cornerTotal(match.corners?.home ?? match.home.corners, match.corners?.away ?? match.away.corners);
      const prevCornerCount = prevCorners.current[match.id];
      if (corners != null && prevCornerCount != null && corners > prevCornerCount && watched && match.state !== "pre") {
        const fireKey = `${match.id}:corner:${corners}`;
        if (!fired.current.has(fireKey)) {
          fired.current.add(fireKey);
          nextFlash[match.id] = nextFlash[match.id] || "corner";
          if (eventPopupOn(settings, "corner")) {
            showEventBanner({
              id: fireKey,
              kind: "corner",
              match,
              minute: match.minute || match.statusText,
              homeScore,
              awayScore,
            });
          }
          if (hear) try { playCornerChime(); } catch { /* autoplay may be blocked */ }
        }
      }
      prevRed.current[match.id] = reds;
      if (corners != null) prevCorners.current[match.id] = corners;
      prevScores.current[match.id] = { home: homeScore, away: awayScore };

      const minuteNow = minuteNumber(match);
      if (watchPref?.nil70 && match.state === "in" && minuteNow != null && minuteNow >= 70 && match.home.score === 0 && match.away.score === 0) {
        const fireKey = `${match.id}:nil70`;
        if (!fired.current.has(fireKey)) {
          fired.current.add(fireKey);
          pushToast(`70分钟仍 0:0 · ${match.home.nameZh} vs ${match.away.nameZh}`);
        }
      }
      const book = listBooksRef.current[match.id] || match.market || null;
      const lineKey = `${book?.ahLive?.line ?? book?.ahOpen?.line ?? ""}|${book?.ouLive?.line ?? book?.ouOpen?.line ?? ""}`;
      const prevLine = prevLines.current[match.id];
      if (watchPref?.lineJump && prevLine && lineKey !== "|" && prevLine !== lineKey && match.state !== "pre") {
        const fireKey = `${match.id}:line:${lineKey}`;
        if (!fired.current.has(fireKey)) {
          fired.current.add(fireKey);
          pushToast(`让球/大小跳盘 · ${match.home.nameZh} vs ${match.away.nameZh}`);
        }
      }
      if (lineKey !== "|") prevLines.current[match.id] = lineKey;

      for (const rule of alerts.filter((a) => a.enabled && a.matchId === match.id)) {
        if (rule.goal && scored) {
          const fireKey = `${rule.id}:goal:${key}`;
          if (!fired.current.has(fireKey)) {
            fired.current.add(fireKey);
            pushToast(`进球提醒 · ${match.home.nameZh} ${key} ${match.away.nameZh}`);
          }
        }
        if (rule.halfTime && (match.statusText === "中场" || match.period >= 2)) {
          const fireKey = `${rule.id}:ht`;
          if (!fired.current.has(fireKey)) {
            fired.current.add(fireKey);
            pushToast(`半场提醒 · ${match.home.nameZh} ${scoreText(match)} ${match.away.nameZh}`);
            if (hear && settings.sound) try { playGoalWhistle(); } catch { /* ignore */ }
          }
        }
        const minute = minuteNumber(match);
        if (
          rule.minuteFrom != null &&
          rule.minuteTo != null &&
          minute != null &&
          minute >= rule.minuteFrom &&
          minute <= rule.minuteTo &&
          (rule.scoreHome == null || match.home.score === rule.scoreHome) &&
          (rule.scoreAway == null || match.away.score === rule.scoreAway)
        ) {
          const fireKey = `${rule.id}:min:${rule.minuteFrom}-${rule.minuteTo}:${match.home.score}-${match.away.score}`;
          if (!fired.current.has(fireKey)) {
            fired.current.add(fireKey);
            pushToast(`盯盘提醒 · ${match.home.nameZh} ${minute}' ${scoreText(match)} ${match.away.nameZh}`);
            if (hear && settings.sound) try { playGoalWhistle(); } catch { /* ignore */ }
            if (settings.notifications && Notification.permission === "granted") {
              new Notification(`${APP_NAME} · 盯盘提醒`, { body: `${match.home.nameZh} ${scoreText(match)} ${match.away.nameZh}` });
            }
          }
        }
      }
    }
    if (Object.keys(nextFlash).length) {
      setFlashIds((prev) => ({ ...prev, ...nextFlash }));
      if (Object.keys(nextGoalSide).length) setGoalSides((prev) => ({ ...prev, ...nextGoalSide }));
      if (Object.values(nextFlash).some((kind) => kind === "goal" || kind === "red")) telegramHaptic("light");
      for (const [matchId, kind] of Object.entries(nextFlash)) {
        const timers = flashTimers.current;
        if (timers[matchId]) window.clearTimeout(timers[matchId]);
        timers[matchId] = window.setTimeout(() => {
          setFlashIds((prevFlash) => {
            if (!(matchId in prevFlash)) return prevFlash;
            const next = { ...prevFlash };
            delete next[matchId];
            return next;
          });
          setGoalSides((prevSide) => {
            if (!(matchId in prevSide)) return prevSide;
            const next = { ...prevSide };
            delete next[matchId];
            return next;
          });
          delete timers[matchId];
        }, kind === "goal" ? 5000 : 2600);
      }
    }
  }, [matches, alerts, settings, pushToast, stars, showEventBanner]);

  useEffect(() => {
    const followed = new Set([...stars, ...watch.map((entry) => entry.matchId)]);
    for (const match of matches) {
      const prev = prevStates.current[match.id];
      if (followed.has(match.id) && prev === "in" && match.state === "post") {
        showEventBanner({
          id: `${match.id}:ft:${match.home.score ?? 0}-${match.away.score ?? 0}`,
          kind: "ft",
          match,
          minute: "完",
          homeScore: match.home.score ?? 0,
          awayScore: match.away.score ?? 0,
        });
      }
      prevStates.current[match.id] = match.state;
    }
  }, [matches, stars, watch, showEventBanner]);

  useEffect(() => {
    const moved: Record<string, boolean> = {};
    for (const match of matches) {
      const stamp = liveWaterStamp(primaryListBook(match, listBooks[match.id]));
      const prev = prevWater.current[match.id];
      if (prev && stamp && prev !== stamp) moved[match.id] = true;
      if (stamp) prevWater.current[match.id] = stamp;
    }
    if (!Object.keys(moved).length) return;
    setWaterFlash((prev) => ({ ...prev, ...moved }));
    if (waterTimer.current) window.clearTimeout(waterTimer.current);
    waterTimer.current = window.setTimeout(() => setWaterFlash({}), 5000);
  }, [matches, listBooks]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    let cancelled = false;
    navigator.serviceWorker.register("/sw.js").then((reg) => {
      const watchUpdate = () => {
        reg.update().catch(() => undefined);
      };
      watchUpdate();
      const timer = window.setInterval(watchUpdate, 60_000);
      reg.addEventListener("updatefound", () => {
        const worker = reg.installing;
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          if (worker.state === "installed" && navigator.serviceWorker.controller) {
            waitingWorker.current = worker;
            if (!cancelled) setUpdateReady(true);
          }
        });
      });
      navigator.serviceWorker.addEventListener("message", (event) => {
        if (event.data?.type === "SW_VERSION") setSwVersion(event.data.version);
      });
      navigator.serviceWorker.controller?.postMessage("GET_VERSION");
      return () => window.clearInterval(timer);
    }).catch(() => undefined);
    const onController = () => window.location.reload();
    navigator.serviceWorker.addEventListener("controllerchange", onController);
    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener("controllerchange", onController);
    };
  }, []);

  const leagues = useMemo(() => {
    const map = new Map<string, { id: string; ids: string[]; name: string; color: string; live: number; total: number; hot: boolean }>();
    for (const match of matches) {
      const name = shortLeagueTag(match.leagueNameZh, match.leagueName) || match.leagueNameZh || match.leagueId;
      const current = map.get(name) || { id: name, ids: [], name, color: match.leagueColor, live: 0, total: 0, hot: false };
      if (!current.ids.includes(match.leagueId)) current.ids.push(match.leagueId);
      current.total += 1;
      if (match.state === "in") current.live += 1;
      if (isHotMatch(match)) current.hot = true;
      map.set(name, current);
    }
    return [...map.values()].sort((a, b) => Number(b.hot) - Number(a.hot) || b.live - a.live || b.total - a.total || a.name.localeCompare(b.name, "zh"));
  }, [matches]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return matches.filter((match) => {
      if (filter === "all" && match.state === "post" && !isHotMatch(match)) return false;
      if (filter === "live" && match.state !== "in") return false;
      if (filter === "live" && liveQuick === "odds" && !hasQuotedMarket(listBooks[match.id] ? { ...match, market: listBooks[match.id] } : match, crown[match.id])) return false;
      if (filter === "live" && liveQuick === "late" && !liveMinuteReached(match, 75)) return false;
      if (filter === "live" && liveQuick === "red" && liveRedTotal(match) <= 0) return false;
      if (filter === "live" && liveQuick === "corners" && (liveCornerTotal(match) ?? 0) < 8) return false;
      if (filter === "live" && liveQuick === "stars" && !stars.includes(match.id)) return false;
      if (filter === "pre" && match.state !== "pre") return false;
      if (filter === "post" && match.state !== "post") return false;
      if (filter === "stars" && !stars.includes(match.id)) return false;
      if (leagueNone) return false;
      if (leaguePick.length && !leaguePick.includes(match.leagueId)) return false;
      if (moveOnly && !matchHasGenuineOddsMove(match, listBooks[match.id])) return false;
      if (oddsOnly) {
        const book = listBooks[match.id];
        const merged = book ? { ...match, market: book } : match;
        if (hasQuotedMarket(merged, crown[match.id])) {
          /* keep quoted rows */
        } else if (book === undefined && match.hasLiveOdds) {
          /* keep while the live book is loading */
        } else {
          return false;
        }
      }
      if (sport === "esports" && gameFilter !== "all" && match.gameSlug !== gameFilter) return false;
      if (!q) return true;
      const blob = `${match.leagueNameZh} ${match.leagueName} ${match.home.nameZh} ${match.home.name} ${match.away.nameZh} ${match.away.name}`.toLowerCase();
      return blob.includes(q);
    }).sort((a, b) => {
      if (filter === "pre") return a.kickoff.localeCompare(b.kickoff) || a.id.localeCompare(b.id);
      if (sortMode === "hot") return (filter === "all" ? compareInstant : compareHotFirst)(a, b);
      if (sortMode === "live") {
        const rank = (m: Match) => (m.state === "in" ? 0 : m.state === "pre" ? 1 : 2);
        const d = rank(a) - rank(b);
        if (d !== 0) return d;
        return compareHotFirst(a, b);
      }
      if (sortMode === "league") {
        const d = shortLeagueTag(a.leagueNameZh, a.leagueName).localeCompare(shortLeagueTag(b.leagueNameZh, b.leagueName), "zh");
        if (d !== 0) return d;
      }
      return a.kickoff.localeCompare(b.kickoff);
    });
  }, [matches, tab, stars, filter, leaguePick, leagueNone, oddsOnly, moveOnly, crown, query, sortMode, sport, gameFilter, listBooks, liveQuick]);

  const toggleStar = useCallback((id: string) => {
    telegramHaptic("light");
    unlockAlertAudio();
    setStars((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      saveStars(next);
      return next;
    });
    if (!starsRef.current.includes(id)) {
      setMiniHidden("");
      saveMiniTrackerHidden("");
    }
  }, []);

  const openMatch = useCallback(async (match: Match) => {
    const seq = ++openSeq.current;
    listScroll.current = window.scrollY;
    const snap = readMatchSnapshot(match.id) || match;
    rememberMatch(snap);
    setSelected(snap);
    const cachedDetail = readMatchDetail(match.id);
    setDetail(cachedDetail);
    if (match.demo) {
      setDetail(demoDetail(match));
      return;
    }
    if (!canOpenDetail(match.id)) {
      setDetail({ ...snap, commentary: [], analysis: null });
      return;
    }
    try {
      const headers = settings ? sportHeaders(settings) : {};
      const json = await safeFetchJson<{ ok?: boolean; match?: MatchDetail }>(`/api/matches/${match.id}`, { cache: "no-store", headers }, "比赛详情暂时无法读取");
      if (seq !== openSeq.current) return;
      if (json.ok && json.match) {
        rememberDetail(json.match);
        setDetail(ensureGoalEvents(json.match));
        if (json.match.analysisPending) {
          await new Promise((resolve) => window.setTimeout(resolve, 700));
          if (seq !== openSeq.current) return;
          const retry = await safeFetchJson<{ ok?: boolean; match?: MatchDetail }>(`/api/matches/${match.id}`, { cache: "no-store", headers: { ...headers, "x-k3-analysis-retry": "1" } }, "比赛详情暂时无法读取");
          if (seq !== openSeq.current) return;
          if (retry.ok && retry.match) {
            rememberDetail(retry.match);
            setDetail(ensureGoalEvents(retry.match));
          }
        }
      } else if (!cachedDetail) {
        setDetail({ ...snap, commentary: [] });
      }
    } catch {
      if (seq !== openSeq.current) return;
      if (!cachedDetail) setDetail({ ...snap, commentary: [] });
    }
  }, [settings]);

  const openMatchById = useCallback((id: string) => {
    const match = matchLookup.current.get(id) || readMatchSnapshot(id);
    if (match) void openMatch(match);
  }, [openMatch]);

  useEffect(() => {
    const onPreview = (event: Event) => {
      const detail = (event as CustomEvent<{ side?: "home" | "away"; penalty?: boolean; replay?: boolean }>).detail || {};
      const demo = tickDemoMatches(createDemoMatches(), demoTick).find((match) => match.id === (detail.penalty ? "demo-pen" : "demo-1"));
      if (!demo) return;
      if (!selectedRef.current) {
        if (!settings?.demoMode) setSettings((prev) => (prev ? { ...prev, demoMode: true } : prev));
        void openMatch(demo);
        window.setTimeout(() => {
          window.dispatchEvent(new CustomEvent("k3-preview-goal", { detail: { ...detail, replay: true } }));
        }, 480);
        return;
      }
      if (!detail.replay) return;
      const side = detail.side === "away" ? "away" : "home";
      const homeScore = side === "home" ? Math.max(demo.home.score ?? 0, 1) : (demo.home.score ?? 0);
      const awayScore = side === "away" ? Math.max(demo.away.score ?? 0, 1) : (demo.away.score ?? 0);
      showEventBanner({
        id: `preview-goal:${demo.id}:${side}`,
        kind: "goal",
        match: { ...demo, home: { ...demo.home, score: homeScore }, away: { ...demo.away, score: awayScore } },
        minute: demo.minute || demo.statusText || "进行中",
        homeScore,
        awayScore,
        side,
      });
      if (alertsHear(settingsRef.current, demo, starsRef.current)) {
        try { playGoalWhistle(); } catch { /* autoplay may be blocked until a tap */ }
      }
    };
    window.addEventListener("k3-preview-goal", onPreview);
    return () => window.removeEventListener("k3-preview-goal", onPreview);
  }, [demoTick, openMatch, settings?.demoMode, showEventBanner]);
  const starMatchById = useCallback((id: string) => {
    toggleStar(id);
  }, [toggleStar]);
  const oddsMatchById = useCallback((id: string) => {
    const match = matchLookup.current.get(id) || readMatchSnapshot(id);
    if (match) setMoveMatch(match);
  }, []);

  function applyUpdate() {
    waitingWorker.current?.postMessage("SKIP_WAITING");
    navigator.serviceWorker?.getRegistration().then((reg) => reg?.waiting?.postMessage("SKIP_WAITING"));
  }

  async function checkUpdate() {
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.update();
      const json = await safeFetchJson<{ version?: string }>(`/api/version?t=${Date.now()}`, { cache: "no-store" }, "版本检查暂时失败");
      if (json.version && json.version !== APP_VERSION) {
        setUpdateReady(true);
        pushToast(`发现新版本 ${json.version}`);
      } else if (reg?.waiting) {
        setUpdateReady(true);
        pushToast("新版本已下载，点击更新");
      } else {
        pushToast(`已是最新版本 ${APP_VERSION}`);
      }
      await refresh(true);
    } catch {
      pushToast("检查更新失败，已尝试刷新数据");
      await refresh(true);
    }
  }

  starsRef.current = stars;
  watchRef.current = watch;
  settingsRef.current = settings;
  liveIndex.current = [...matches, ...homeMatches, ...scopeMatches];
  matchLookup.current = new Map([...matches, ...homeMatches, ...scopeMatches, ...boardMatches].map((match) => [match.id, match]));
  const starCount = matches.filter((match) => stars.includes(match.id)).length;
  const activeFilter: Filter = filter;
  const liveEmpty = filter === "live" && visible.length === 0 && !payload?.unlockHint;
  const listed = useMemo(() => {
    const base = liveEmpty
      ? matches.filter((match) => match.state === "pre").sort(compareHotFirst)
      : visible;
    const ordered = filter === "all" && !liveEmpty
      ? arrangeInstantList(base, stars, settings?.pinStars !== false)
      : settings?.pinStars === false ? base : pinStarredFirst(base, stars);
    return ordered.filter((match) => !isPendingFixture(match));
  }, [liveEmpty, matches, visible, stars, settings?.pinStars, filter]);
  const pendingListed = useMemo(() => {
    const q = query.trim().toLowerCase();
    return matches.filter((match) => {
      if (!isPendingFixture(match)) return false;
      if (filter === "live" || filter === "pre" || filter === "post" || filter === "stars") return false;
      if (leagueNone) return false;
      if (leaguePick.length && !leaguePick.includes(match.leagueId)) return false;
      if (!q) return true;
      const blob = `${match.leagueNameZh} ${match.leagueName} ${match.home.nameZh} ${match.home.name} ${match.away.nameZh} ${match.away.name}`.toLowerCase();
      return blob.includes(q);
    }).sort((a, b) => a.kickoff.localeCompare(b.kickoff));
  }, [matches, filter, leaguePick, leagueNone, query]);
  const pinnedFloor = useMemo(() => listed.reduce((count, match) => count + (stars.includes(match.id) ? 1 : 0), 0), [listed, stars]);
  const listEpoch = `${date}|${sport}|${filter}|${gameFilter}|${query}|${sortMode}|${leagueNone ? "none" : leaguePick.join(",")}|${oddsOnly ? "odds" : "all"}|${moveOnly ? "move" : "all"}|${listView}|${groupMode ? "group" : "flat"}`;
  const { count: paintedCount, sentinelRef } = useProgressiveCount(listed.length, listEpoch, Math.max(40, pinnedFloor));
  const painted = listed.slice(0, paintedCount);
  const focusStrip = useMemo(
    () => (filter === "all" && sport === "football" && !query.trim() ? todayFocusMatches(listed) : []),
    [filter, sport, query, listed],
  );
  const followedStrip = useMemo(() => {
    const pool = new Map<string, Match>();
    for (const match of [...matches, ...boardMatches, ...homeMatches, ...scopeMatches]) pool.set(match.id, match);
    return [...pool.values()]
      .filter((match) => stars.includes(match.id) && match.state === "in" && isFootballMatch(match))
      .sort((a, b) => Number(b.state === "in") - Number(a.state === "in") || a.kickoff.localeCompare(b.kickoff));
  }, [matches, boardMatches, homeMatches, scopeMatches, stars]);
  const watchedLive = useMemo(() => {
    const pool = new Map<string, Match>();
    for (const match of [...matches, ...boardMatches, ...homeMatches, ...scopeMatches]) pool.set(match.id, match);
    return [...pool.values()]
      .filter((match) => stars.includes(match.id) && match.state === "in" && isFootballMatch(match))
      .map((match) => {
        const book = listBooks[match.id];
        if (!book) return match;
        const liveAh = book.ahLive || book.ahOpen || match.market?.ahLive || match.market?.ahOpen;
        const liveOu = book.ouLive || book.ouOpen || match.market?.ouLive || match.market?.ouOpen;
        return { ...match, market: { ...book, ahLive: liveAh || book.ahLive, ouLive: liveOu || book.ouLive } };
      });
  }, [matches, boardMatches, homeMatches, scopeMatches, stars, listBooks]);
  const miniMatch = useMemo(() => {
    const pool = new Map<string, Match>();
    for (const match of [...homeMatches, ...scopeMatches, ...matches, ...boardMatches]) pool.set(match.id, match);
    const tracked = new Set<string>([
      ...stars,
      ...Object.entries(crown).filter(([, item]) => item.ahLine || item.ouLine).map(([id]) => id),
      ...alerts.filter((item) => item.enabled).map((item) => item.matchId),
      ...watch.map((item) => item.matchId),
    ]);
    const candidates = [...pool.values()].filter((match) => {
      if (!tracked.has(match.id)) return false;
      if (match.state === "in") return true;
      return isHotMatch(match) && match.state !== "other";
    });
    candidates.sort((a, b) => {
      const rank = (match: Match) => (match.state === "in" ? 0 : match.state === "pre" ? 1 : 2);
      return rank(a) - rank(b) || a.kickoff.localeCompare(b.kickoff);
    });
    return candidates[0] || null;
  }, [homeMatches, scopeMatches, matches, boardMatches, stars, crown, alerts, watch]);
  function setMatchAlertMode(mode: AlertMode) {
    if (!settings) return;
    unlockAlertAudio();
    setSettings(applyAlertMode(settings, mode));
    pushToast(mode === "mute" ? "已关闭提示音" : mode === "stars" ? "仅提醒已关注场次" : mode === "major" ? "仅提醒主流联赛" : "提醒全部比赛");
    if (mode !== "mute") {
      try { playGoalWhistle(); } catch { /* autoplay may be blocked until a tap */ }
    }
  }
  const leagueFilterOn = leagueNone || leaguePick.length > 0 || oddsOnly;
  const hotLeagues = leagues.filter((item) => item.hot);
  const otherLeagues = leagues.filter((item) => !item.hot);
  const allLeagueIds = leagues.flatMap((item) => item.ids);
  const selectedLeagueCount = leagueNone
    ? 0
    : leaguePick.length
      ? leagues.filter((item) => item.ids.some((id) => leaguePick.includes(id))).length
      : leagues.length;
  const hiddenMatchCount = matches.filter((match) => {
    if (leagueNone) return true;
    if (leaguePick.length && !leaguePick.includes(match.leagueId)) return true;
    return false;
  }).length;
  const filterBadge = hiddenMatchCount > 0 ? hiddenMatchCount : selectedLeagueCount;
  function draftLeagueIds() {
    if (leagueDraft === "all") return allLeagueIds;
    if (leagueDraft === "none") return [];
    return leagueDraft;
  }
  function leagueChecked(ids: string[]) {
    const current = draftLeagueIds();
    return ids.length > 0 && ids.every((id) => current.includes(id));
  }
  function setDraftFromIds(next: string[]) {
    if (!next.length) setLeagueDraft("none");
    else if (allLeagueIds.length && next.length >= allLeagueIds.length && allLeagueIds.every((id) => next.includes(id))) setLeagueDraft("all");
    else setLeagueDraft(next);
  }
  function toggleLeaguePick(ids: string[]) {
    const current = draftLeagueIds();
    const on = ids.every((id) => current.includes(id));
    const next = on ? current.filter((item) => !ids.includes(item)) : [...new Set([...current, ...ids])];
    setDraftFromIds(next);
  }
  function openLeagueSheet() {
    setLeagueDraft(leagueNone ? "none" : leaguePick.length ? [...leaguePick] : "all");
    setOddsOnlyDraft(oddsOnly);
    setLeagueSheet(true);
  }
  function confirmLeagueSheet() {
    if (leagueDraft === "all") {
      setLeaguePick([]);
      setLeagueNone(false);
    } else if (leagueDraft === "none") {
      setLeaguePick([]);
      setLeagueNone(true);
    } else {
      setLeaguePick(leagueDraft);
      setLeagueNone(false);
    }
    setOddsOnly(oddsOnlyDraft);
    setLeagueSheet(false);
  }
  function resetLeagueFilter() {
    setLeaguePick([]);
    setLeagueNone(false);
    setOddsOnly(false);
    setLeagueDraft("all");
    setOddsOnlyDraft(false);
  }
  const draftBaseMatches = matches.filter((match) => {
    if (filter === "all" && match.state === "post") return false;
    if (filter === "live" && match.state !== "in") return false;
    if (filter === "pre" && match.state !== "pre") return false;
    if (filter === "post" && match.state !== "post") return false;
    if (filter === "stars" && !stars.includes(match.id)) return false;
    if (moveOnly && !matchHasGenuineOddsMove(match, listBooks[match.id])) return false;
    if (oddsOnlyDraft) {
      const book = listBooks[match.id];
      const merged = book ? { ...match, market: book } : match;
      if (hasQuotedMarket(merged, crown[match.id])) {
        /* keep quoted rows */
      } else if (book === undefined && match.hasLiveOdds) {
        /* keep while the live book is loading */
      } else {
        return false;
      }
    }
    if (sport === "esports" && gameFilter !== "all" && match.gameSlug !== gameFilter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const blob = `${match.leagueNameZh} ${match.leagueName} ${match.home.nameZh} ${match.home.name} ${match.away.nameZh} ${match.away.name}`.toLowerCase();
    return blob.includes(q);
  });
  const draftShownCount = draftBaseMatches.filter((match) => {
    if (leagueDraft === "none") return false;
    if (leagueDraft === "all") return true;
    return leagueDraft.includes(match.leagueId);
  }).length;
  const draftHiddenCount = Math.max(0, draftBaseMatches.length - draftShownCount);
  const hotLeagueIds = hotLeagues.flatMap((item) => item.ids);
  const draftIsHot = leagueDraft !== "all" && leagueDraft !== "none" && hotLeagueIds.length > 0 && hotLeagueIds.every((id) => leagueDraft.includes(id)) && leagueDraft.every((id) => hotLeagueIds.includes(id));
  listBooksRef.current = listBooks;
  const listedRef = useRef(listed);
  listedRef.current = listed;
  const hydrateBooks = oddsOnly || moveOnly || listView === "odds";
  const oddsHydrateStamp = hydrateBooks ? listed.filter((match) => match.hasLiveOdds || match.market).map((match) => match.id).join(",") : "";
  const crownRef = useRef(crown);
  crownRef.current = crown;
  useEffect(() => {
    if (!hydrateBooks || !settings) return;
    const currentSettings = settings;
    let cancelled = false;
    const headers = sportHeaders(currentSettings);
    const inflight = new Set<string>();
    const controllers = new Set<AbortController>();
    async function worker() {
      while (!cancelled) {
        const needsBook = (item: Match) => !item.id.startsWith("demo-") && (item.hasLiveOdds || Boolean(item.market)) && listBooksRef.current[item.id] === undefined && (listView === "odds" || moveOnly || !listMarketText(item, crownRef.current[item.id]));
        const match = listedRef.current.find((item) => needsBook(item) && !item.id.startsWith("demo-") && Boolean(item.market) && !inflight.has(item.id))
          || listedRef.current.find((item) => needsBook(item) && !item.id.startsWith("demo-") && !inflight.has(item.id));
        if (!match) {
          await new Promise((resolve) => window.setTimeout(resolve, 400));
          if (!listedRef.current.some((item) => needsBook(item))) return;
          continue;
        }
        inflight.add(match.id);
        const ctrl = new AbortController();
        controllers.add(ctrl);
        try {
          const timer = window.setTimeout(() => ctrl.abort(), 12_000);
          const res = await fetch(`/api/odds?id=${encodeURIComponent(match.id)}&book=${encodeURIComponent(currentSettings.oddsBook || "crown-bet365")}&date=${encodeURIComponent(match.singaporeDate || date)}`, { cache: "no-store", headers, signal: ctrl.signal });
          window.clearTimeout(timer);
          const json = await res.json().catch(() => ({}));
          if (cancelled) return;
          if (res.status === 429 || !res.ok) {
            inflight.delete(match.id);
            await new Promise((resolve) => window.setTimeout(resolve, 1500));
            continue;
          }
          setListBooks((prev) => ({ ...prev, [match.id]: (json.book as MarketBook) || null }));
          setListBookSets((prev) => ({ ...prev, [match.id]: Array.isArray(json.books) ? json.books as MarketBook[] : [] }));
          await new Promise((resolve) => window.setTimeout(resolve, 280));
        } catch {
          if (!cancelled) {
            inflight.delete(match.id);
            await new Promise((resolve) => window.setTimeout(resolve, 800));
          }
        } finally {
          controllers.delete(ctrl);
          inflight.delete(match.id);
        }
      }
    }
    void worker();
    return () => {
      cancelled = true;
      for (const ctrl of controllers) ctrl.abort();
    };
  }, [hydrateBooks, listView, moveOnly, settings, date, oddsHydrateStamp]);
  useEffect(() => {
    if (!settings) return;
    const pending = watchedLive.filter((match) => !match.id.startsWith("demo-") && listBooksRef.current[match.id] === undefined && !match.market);
    if (!pending.length) return;
    let cancelled = false;
    const headers = sportHeaders(settings);
    void (async () => {
      for (const match of pending) {
        if (cancelled) return;
        try {
          const res = await fetch(`/api/odds?id=${encodeURIComponent(match.id)}&book=${encodeURIComponent(settings.oddsBook || "crown-bet365")}&date=${encodeURIComponent(match.singaporeDate || date)}`, { cache: "no-store", headers });
          const json = await res.json().catch(() => ({}));
          if (cancelled) return;
          setListBooks((prev) => ({ ...prev, [match.id]: (json.book as MarketBook) || match.market || null }));
          setListBookSets((prev) => ({ ...prev, [match.id]: Array.isArray(json.books) ? json.books as MarketBook[] : [] }));
        } catch {
          if (!cancelled) setListBooks((prev) => ({ ...prev, [match.id]: match.market || null }));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [watchedLive, settings, date]);
  useEffect(() => {
    if (!hydrated.current) return;
    window.localStorage.setItem("lvyin.listView", listView);
  }, [listView]);
  const indexById = useMemo(() => dailyHotLabels(matches), [matches]);
  const cardMotionKey = `${tab}|${homeCategory}|${homeFeed}|${filter}|${sport}|${gameFilter}|${leagueNone ? "none" : leaguePick.join(",")}|${oddsOnly ? "odds" : "all"}|${moveOnly ? "move" : "all"}|${listView}|${date}|${insightMode}|${librarySlug}`;
  const sheetOpen = quickSettings || leagueSheet || sortSheet;

  useEffect(() => {
    const nested = Boolean(selected) || profilePanel !== "none" || tab === "watch" || Boolean(moveMatch) || sheetOpen;
    setTelegramBackButton(nested, () => {
      if (moveMatch) {
        setMoveMatch(null);
        return;
      }
      if (quickSettings) {
        setQuickSettings(false);
        return;
      }
      if (leagueSheet) {
        setLeagueSheet(false);
        return;
      }
      if (sortSheet) {
        setSortSheet(false);
        return;
      }
      if (document.querySelector(".player-sheet-mask")) {
        window.dispatchEvent(new Event("k3-close-player-sheet"));
        return;
      }
      if (selected) {
        openSeq.current += 1;
        setSelected(null);
        setDetail(null);
        requestAnimationFrame(() => window.scrollTo(0, listScroll.current));
        return;
      }
      if (profilePanel !== "none") {
        setProfilePanel("none");
        return;
      }
      if (tab === "watch") setTab("me");
    });
    return () => setTelegramBackButton(false);
  }, [selected, profilePanel, tab, moveMatch, quickSettings, leagueSheet, sortSheet, sheetOpen]);

  useEffect(() => {
    const key = tab === "watch" ? "me" : tab;
    setMountedTabs((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  }, [tab]);

  useEffect(() => {
    setCardsEnter(false);
  }, [cardMotionKey]);

  return (
    <div className={`app${sheetOpen ? " sheet-open" : ""}${selected ? " detail-open" : ""}${!selected && miniMatch && miniMatch.id !== miniHidden ? " has-mini" : ""}`} data-theme={settings?.theme || "dark"}>
      {eventBanner ? (
        <button
          type="button"
          className={`event-banner ${eventBanner.kind}`}
          onClick={() => {
            setEventBanner(null);
            void openMatch(eventBanner.match);
          }}
        >
          <TeamCrest logo={eventBanner.match.home.logo} name={eventBanner.match.home.nameZh} size={22} />
          <span className="event-banner-main">
            <b>{`${stars.includes(eventBanner.match.id) ? "关注 · " : ""}${eventBanner.kind === "ft" ? `完场比分 ${eventBanner.homeScore}:${eventBanner.awayScore}` : eventBanner.kind === "goal" ? `进球! ${eventBanner.side === "away" ? "客队" : "主队"} ${eventBanner.homeScore}:${eventBanner.awayScore} · ${eventBanner.minute || eventBanner.match.minute || "进行中"}` : `${eventBanner.kind === "red" ? "红牌" : "角球"} · ${eventBanner.minute || "进行中"}`}`}</b>
            <em>{eventBanner.kind === "corner"
              ? `${eventBanner.match.home.nameZh} 角${eventBanner.match.corners?.home ?? eventBanner.match.home.corners ?? "—"}-${eventBanner.match.corners?.away ?? eventBanner.match.away.corners ?? "—"} ${eventBanner.match.away.nameZh}`
              : `${eventBanner.match.home.nameZh} ${eventBanner.homeScore}:${eventBanner.awayScore} ${eventBanner.match.away.nameZh}`}</em>
          </span>
          <TeamCrest logo={eventBanner.match.away.logo} name={eventBanner.match.away.nameZh} size={22} />
        </button>
      ) : null}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((toast) => (
          <ToastBar key={toast.id} text={toast.text} onClose={() => setToasts((list) => list.filter((item) => item.id !== toast.id))} />
        ))}
      </div>

      <div className="page-stage">
      {(mountedTabs.matches || tab === "matches") && (
        <header className="topbar sport-header" hidden={tab !== "matches"}>
          <div className="sport-row">
            <div className="top-side">
              <button className="icon-btn" onClick={() => setQuickSettings(true)} aria-label="设置">
                <HeaderGlyph name="settings" />
              </button>
              <button className="icon-btn" onClick={() => setSearchOpen((v) => !v)} aria-label="搜索">
                <HeaderGlyph name="search" />
              </button>
            </div>
            <div className="sport-switch">
              {SPORT_TABS.map(([id, label]) => (
                <button
                  key={id}
                  className={sport === id ? "on" : ""}
                  onClick={() => {
                    setSport(id);
                    setError("");
                    resetLeagueFilter();
                    setGameFilter("all");
                    const cached = readBoard(boardCacheKey(date, id));
                    if (cached) {
                      setPayload(cached);
                      setLoading(false);
                    } else {
                      setLoading(true);
                    }
                  }}
                >
                  <GlossySportIcon sport={id} active={sport === id} />
                  <span>{label}</span>
                </button>
              ))}
            </div>
            <div className="top-side right">
              <button className={`icon-btn ${groupMode ? "on-filter" : ""}`} onClick={() => setGroupMode((v) => !v)} aria-label={groupMode ? "分组" : "列表"}>
                <HeaderGlyph name={groupMode ? "group" : "list"} />
              </button>
              <button className={`icon-btn filter-entry ${leagueFilterOn ? "on-filter" : ""}`} onClick={openLeagueSheet} aria-label={leagueFilterOn ? `筛选，已隐藏 ${hiddenMatchCount} 场` : "筛选"}>
                <HeaderGlyph name="filter" />
                {leagueFilterOn ? <b className="filter-badge">{filterBadge}</b> : null}
              </button>
            </div>
          </div>
          {searchOpen && (
            <input className="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索球队或联赛" autoFocus />
          )}
          <div className="live-refresh" data-live-poll={fastLivePoll ? "4s" : "normal"}>
            <span>{fastLivePoll ? "实时刷新" : "比分刷新"} · {updatedAt ? "刚刚更新" : "等待更新"}</span>
            <div className="live-refresh-actions">
              <button
                type="button"
                className={`sound-toggle ${settings?.sound !== false ? "on" : ""}`}
                aria-pressed={settings?.sound !== false}
                aria-label={settings?.sound !== false ? "提示音已开启" : "提示音已关闭"}
                onClick={() => {
                  if (!settings) return;
                  unlockAlertAudio();
                  const on = settings.sound === false;
                  const next = {
                    ...settings,
                    sound: on,
                    goalSound: on,
                    alertMode: (on ? (settings.alertMode === "major" || settings.alertMode === "all" ? settings.alertMode : "stars") : "mute") as AppSettings["alertMode"],
                  };
                  saveSettings(next);
                  setSettings(next);
                }}
              >
                {settings?.sound !== false ? "提示音开" : "提示音关"}
              </button>
              <button type="button" className="live-refresh-btn" onClick={() => void refresh(true)} aria-label="立即刷新">↻</button>
            </div>
          </div>
          <div className="sub-row matches-tools">
            <div className="seg">
              {([
                ["all", "即时"],
                ["live", "滚球"],
                ["post", "赛果"],
                ["pre", "赛程"],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  className={activeFilter === id ? "on" : ""}
                  onClick={() => {
                    setTab("matches");
                    setFilter(id);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="tool-actions">
              <button
                type="button"
                className={`follow-chip ${activeFilter === "stars" ? "on" : ""}`}
                onClick={() => {
                  setTab("matches");
                  setFilter(activeFilter === "stars" ? "all" : "stars");
                }}
              >
                ★ 关注({starCount > 99 ? "99" : starCount})
              </button>
              <button
                type="button"
                className={`follow-chip ${settings?.pinStars !== false ? "on" : ""}`}
                onClick={() => settings && setSettings({ ...settings, pinStars: settings.pinStars === false })}
              >
                置顶显示
              </button>
              <button
                type="button"
                className="follow-chip"
                onClick={() => {
                  unlockAlertAudio();
                  setQuickSettings(true);
                }}
              >
                提醒
              </button>
              <button
                type="button"
                className={`follow-chip ${moveOnly ? "on" : ""}`}
                onClick={() => {
                  setTab("matches");
                  setMoveOnly((value) => !value);
                }}
              >
                异动盘口
              </button>
              <button
                type="button"
                className={`follow-chip filter-chip ${leagueFilterOn ? "on" : ""}`}
                onClick={openLeagueSheet}
              >
                筛选{leagueFilterOn ? `(${selectedLeagueCount})` : ""}
                {leagueFilterOn && hiddenMatchCount > 0 ? <em>隐{hiddenMatchCount}</em> : null}
              </button>
            </div>
          </div>
          {tab === "matches" && filter === "all" ? (
            <div className="odds-view-bar" aria-label="盘口视图切换">
              <div className="odds-toggle" role="group" aria-label="列表视图">
                <button type="button" className={listView === "standard" ? "on" : ""} onClick={() => setListView("standard")}>标准</button>
                <button type="button" className={listView === "odds" ? "on" : ""} onClick={() => setListView("odds")}>盘口视图</button>
              </div>
              <div className="odds-toggle" role="group" aria-label="盘口格式">
                {(["HK", "MY", "EU"] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    className={(settings?.oddsFormat || "HK") === fmt ? "on" : ""}
                    onClick={() => {
                      telegramHaptic("selection");
                      if (settings) setSettings({ ...settings, oddsFormat: fmt });
                    }}
                  >
                    {fmt === "HK" ? "港" : fmt === "MY" ? "马" : "欧"}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {tab === "matches" && filter === "live" ? (
            <div className="live-quick-pills" role="toolbar" aria-label="滚球快捷筛选">
              {(() => {
                const liveRows = matches.filter((match) => match.state === "in");
                const pills = [
                  ["all", "全部", liveRows.length],
                  ["odds", "有盘口", liveRows.filter((match) => hasQuotedMarket(listBooks[match.id] ? { ...match, market: listBooks[match.id] } : match, crown[match.id])).length],
                  ["late", "75'+绝杀", liveRows.filter((match) => liveMinuteReached(match, 75)).length],
                  ["red", "有红牌", liveRows.filter((match) => liveRedTotal(match) > 0).length],
                  ["corners", "大角球≥8", liveRows.filter((match) => (liveCornerTotal(match) ?? 0) >= 8).length],
                  ["stars", "我的关注", liveRows.filter((match) => stars.includes(match.id)).length],
                ] as const;
                return pills.map(([id, label, count]) => (
                  <button
                    key={id}
                    type="button"
                    className={liveQuick === id ? "on" : ""}
                    onClick={() => {
                      telegramHaptic("selection");
                      setLiveQuick(id);
                    }}
                  >
                    {label}<em>{count}</em>
                  </button>
                ));
              })()}
            </div>
          ) : null}
          {sport === "esports" && (
            <div className="sub-row game-pills">
              {([
                ["all", "全部"],
                ["lol", "英雄联盟"],
                ["cs2", "CS2"],
                ["dota2", "Dota 2"],
                ["valorant", "无畏契约"],
              ] as const).map(([id, label]) => (
                <button key={id} className={gameFilter === id ? "on" : ""} onClick={() => setGameFilter(id)}>{label}</button>
              ))}
            </div>
          )}
        </header>
      )}

      {updateReady && (
        <div className="updatebar">
          <span>发现新版本，更新后即可使用最新功能</span>
          <button className="primary" onClick={applyUpdate}>立即更新</button>
        </div>
      )}

      {settings && !settings.installDismissed && !installHidden && (
        <InstallGuide
          onClose={() => {
            const next = { ...settings, installDismissed: true };
            saveSettings(next);
            setSettings(next);
            setInstallHidden(true);
          }}
        />
      )}

      {(error || (payload?.sport === sport && payload.date === date ? payload.warning : "")) && (
        <div className="banner">{error || payload?.warning}。可打开设置中的演练模式继续测试提醒。</div>
      )}

      {(mountedTabs.home || tab === "home") && (
        <div className="tab-pane" hidden={tab !== "home"}>
        <HomeTab
          matches={homeMatchesFor(homeCategory, boardMatches, homeMatches)}
          category={homeCategory}
          feed={homeFeed}
          loading={loading}
          news={news}
          newsLoading={newsLoading}
          newsSource={newsSource}
          newsError={newsError}
          unlockHint={homeHint}
          onCategory={(id) => {
            const next = id as HomeCategoryId;
            setHomeCategory(next);
            setHomeHint("");
            setNewsTopic("all");
            const sportId = homeSportOf(next);
            if (sportId !== "football" && sportId !== "stars") {
              const cached = readHomeBoard(String(sportId));
              if (cached) {
                setHomeMatches(cached);
                setLoading(false);
              } else {
                setHomeMatches([]);
                setLoading(true);
              }
            } else {
              setLoading(false);
            }
          }}
          onFeed={setHomeFeed}
          onOpen={(match) => void openMatch(match)}
          stars={stars}
          pinStars={settings?.pinStars !== false}
          onStar={toggleStar}
          cardsEnter={cardsEnter}
          onFilter={() => {
            setTab("matches");
            openLeagueSheet();
          }}
          filterOn={leagueFilterOn}
          filterBadge={filterBadge}
          onRefreshNews={() => void refreshNews(true)}
          onOpenSettings={() => {
            setProfilePanel("source");
            setTab("me");
          }}
          onShortcut={(id) => {
            if (id === "model") {
              setInsightMode("model");
              setTab("insights");
            } else if (id === "crown") {
              setInsightMode("crown");
              setTab("insights");
            } else if (id === "library") setTab("library");
            else {
              setProfilePanel("alerts");
              setTab("me");
            }
          }}
        />
        </div>
      )}

      {(mountedTabs.insights || tab === "insights") && (
        <div className="tab-pane" hidden={tab !== "insights"}>
        <InsightsTab
          key={insightMode}
          matches={boardMatches}
          crown={crown}
          watch={watch}
          stars={stars}
          settings={settings}
          initialMode={insightMode}
          onOpen={(match) => void openMatch(match)}
          onQuickAdd={() => setTab("matches")}
          onSettings={(next) => setSettings(next)}
          onTogglePin={() => settings && setSettings({ ...settings, pinStars: settings.pinStars === false })}
        />
        </div>
      )}

      {(mountedTabs.library || tab === "library") && (
        <div className="tab-pane" hidden={tab !== "library"}>
        <LibraryTab
          matches={boardMatches}
          favorites={favorites}
          editing={favEditing}
          focusSlug={librarySlug}
          onToggleEdit={() => setFavEditing((v) => !v)}
          onToggleFavorite={(slug) => {
            setFavorites((prev) => {
              const next = prev.includes(slug) ? prev.filter((item) => item !== slug) : [...prev, slug];
              saveFavoriteLeagues(next);
              return next;
            });
          }}
          onOpenMatch={(match) => void openMatch(match)}
          onOpenLeague={(slug) => setLibrarySlug(slug)}
          onShowSchedule={(slug) => {
            const meta = leagueBySlug(slug);
            const ids = boardMatches.filter((match) => match.leagueSlug === slug).map((match) => match.leagueId);
            setLeagueNone(false);
            setLeaguePick(ids.length ? [...new Set(ids)] : meta?.id ? [meta.id] : []);
            setFilter("all");
            const today = formatSingaporeDate();
            const hasToday = boardMatches.some((match) => match.leagueSlug === slug && match.singaporeDate === today);
            const nextDay = boardMatches
              .filter((match) => match.leagueSlug === slug)
              .map((match) => match.singaporeDate)
              .sort()[0];
            setDate(hasToday || !nextDay ? today : nextDay);
            setTab("matches");
          }}
        />
        </div>
      )}

      {(mountedTabs.me || tab === "me" || tab === "watch") && settings && (
        <div className="tab-pane" hidden={tab !== "me"}>
        <ProfileTab
          settings={settings}
          stars={stars}
          alerts={alerts}
          watch={watch}
          updatedAt={updatedAt}
          swVersion={swVersion}
          panel={profilePanel}
          onPanel={setProfilePanel}
          onChange={setSettings}
          onCheckUpdate={() => void checkUpdate()}
          onOpenWatch={() => setTab("watch")}
          onOpenFavorites={() => {
            setFavEditing(true);
            setTab("library");
          }}
        />
        </div>
      )}

      {(mountedTabs.matches || tab === "matches") && (
        <div
          className="tab-pane"
          hidden={tab !== "matches"}
          onTouchStart={(e) => {
            if (window.scrollY <= 0) touchY.current = e.touches[0].clientY;
          }}
          onTouchMove={(e) => {
            if (touchY.current == null) return;
            const delta = e.touches[0].clientY - touchY.current;
            if (delta <= 0) return;
            const next = Math.min(delta, 80);
            pullRef.current = next;
            setPull((prev) => {
              if ((prev > 8) === (next > 8) && (prev > 56) === (next > 56)) return prev;
              return next;
            });
          }}
          onTouchEnd={() => {
            if (pullRef.current > 56) void refresh(true);
            pullRef.current = 0;
            setPull(0);
            touchY.current = null;
          }}
        >
          <div className={`pull ${pull > 8 ? "show" : ""}`}>{pull > 56 ? "松开刷新" : "下拉刷新"}</div>
          {payload?.sourceLabel ? <div className="source-chip">{payload.sourceLabel}</div> : null}
          <div className="date-bar">
            <button onClick={() => setDate(shiftSingaporeDate(date, -1))} aria-label="前一天">‹</button>
            <strong>{date} {formatSingaporeWeekday(date)}</strong>
            <button onClick={() => setDate(shiftSingaporeDate(date, 1))} aria-label="后一天">›</button>
          </div>
          {focusStrip.length ? (
            <div className="today-focus-strip" aria-label="今日焦点">
              <div className="today-focus-label">今日焦点</div>
              <div className="today-focus-row">
                {focusStrip.map((match) => {
                  const live = match.state === "in";
                  const score = match.state === "pre" ? "VS" : `${match.home.score ?? 0}-${match.away.score ?? 0}`;
                  const clock = live ? (liveMinuteLabel(match) || "进行中") : match.state === "post" ? (match.statusText || "完") : match.kickoffTime;
                  return (
                    <button key={match.id} type="button" className="today-focus-chip" onClick={() => openMatchById(match.id)}>
                      <span className="today-focus-league">{shortLeagueTag(match.leagueNameZh, match.leagueName)}</span>
                      <span className="today-focus-teams">{match.home.nameZh} {score} {match.away.nameZh}</span>
                      <span className={`today-focus-clock${live ? " live" : ""}`}>{clock}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
          {loading && matches.length === 0 && <div className="empty">正在读取即时比分…</div>}
          {!loading && leagueFilterOn ? (
            <div className="filter-reset-bar">
              <span>已筛选 {selectedLeagueCount} 个联赛 · 显示 {visible.length} 场 · 隐藏 {hiddenMatchCount} 场</span>
              <button type="button" onClick={resetLeagueFilter}>重置筛选</button>
            </div>
          ) : null}
          {!loading && visible.length === 0 && !liveEmpty && (
            filter === "stars" ? (
              <div className="empty follow-empty">点击赛事右侧 ★ 即可置顶关注</div>
            ) : leagueFilterOn ? (
              <div className="empty follow-empty">
                当前筛选没有比赛
                <button type="button" className="primary" onClick={resetLeagueFilter}>重置筛选</button>
              </div>
            ) : (
              <div className="sport-placeholder">
                <GlossySportIcon sport={sport} active />
                <h2>{SPORT_LABEL[sport]}</h2>
                <p>{payload?.unlockHint || "这一天暂无符合条件的比赛。不会显示虚构赛程。"}</p>
                {(payload?.source === "none" || payload?.unlockHint) && (
                  <button
                    className="primary"
                    onClick={() => {
                      setProfilePanel("source");
                      setTab("me");
                    }}
                  >
                    去数据源设置
                  </button>
                )}
              </div>
            )
          )}
          <div className={`list${cardsEnter ? " cards-enter" : ""}`}>
            {!loading && liveEmpty ? (
              <div className="live-empty">当前暂无进行中比赛</div>
            ) : null}
            {painted.map((match, index) => {
              const pinStars = settings?.pinStars !== false;
              const section = filter === "all" ? instantSection(match, stars, pinStars) : "schedule";
              const prev = painted[index - 1];
              const prevSection = prev && filter === "all" ? instantSection(prev, stars, pinStars) : "";
              const showStarHead = filter === "all" && section === "star" && (index === 0 || prevSection !== "star");
              const showFocusHead = filter === "all" && section === "focus" && (index === 0 || prevSection !== "focus");
              const scheduleDateChanged = section === "schedule" && (
                filter === "all"
                  ? (!prev || prevSection !== "schedule" || prev.singaporeDate !== match.singaporeDate)
                  : (index === 0 ? match.singaporeDate !== date : prev.singaporeDate !== match.singaporeDate)
              );
              const monotonicDate = !prev || match.singaporeDate >= prev.singaporeDate || section !== "schedule" || filter === "all";
              return (
              <div key={match.id} className={`match-slot${section === "star" ? " star-pin" : ""}`}>
                {showStarHead ? <div className="pin-section">关注置顶</div> : null}
                {showFocusHead ? <div className="focus-section">今日焦点🔥</div> : null}
                {match.singaporeDate && scheduleDateChanged && monotonicDate && (filter !== "all" || match.singaporeDate !== date || !prev || prevSection !== "schedule") ? (
                  <div className="date-bar">
                    <strong>{match.singaporeDate} {formatSingaporeWeekday(match.singaporeDate)}</strong>
                  </div>
                ) : null}
                {groupMode && (index === 0 || painted[index - 1].leagueId !== match.leagueId || painted[index - 1].singaporeDate !== match.singaporeDate) ? (
                  <div className="league-group">{shortLeagueTag(match.leagueNameZh, match.leagueName)}</div>
                ) : null}
                <MatchRow
                  match={match}
                  indexLabel={indexById.get(match.id) || ""}
                  starred={stars.includes(match.id)}
                  pinned={settings?.pinStars !== false && stars.includes(match.id)}
                  flash={flashIds[match.id] || ""}
                  goalSide={goalSides[match.id] || ""}
                  waterMove={Boolean(waterFlash[match.id])}
                  crown={crown[match.id]}
                  showYellow={settings?.showYellow !== false}
                  showRank={settings?.showRank !== false}
                  syncedAt={syncedAt.current[match.id]}
                  stagger={index}
                  oddsView={listView === "odds"}
                  oddsFormat={settings?.oddsFormat || "HK"}
                  book={primaryListBook(match, listBooks[match.id])}
                  books={listBookSets[match.id]}
                  onOpen={openMatchById}
                  onOdds={oddsMatchById}
                  onStar={starMatchById}
                />
                {extraTimeNote(match) ? <div className="extra-note">{extraTimeNote(match)}</div> : null}
              </div>
              );
            })}
            {paintedCount < listed.length ? <div ref={sentinelRef} className="list-sentinel" aria-hidden="true" /> : null}
            {pendingListed.length ? (
              <div className="pending-group">
                <button type="button" className="pending-toggle" aria-expanded={pendingOpen} onClick={() => setPendingOpen((open) => !open)}>
                  待定/延期 {pendingListed.length}
                  <span>{pendingOpen ? "收起" : "展开"}</span>
                </button>
                {pendingOpen ? pendingListed.map((match, index) => (
                  <MatchRow
                    key={match.id}
                    match={match}
                    indexLabel=""
                    starred={stars.includes(match.id)}
                    pinned={false}
                    flash=""
                    goalSide=""
                    waterMove={false}
                    crown={crown[match.id]}
                    showYellow={settings?.showYellow !== false}
                    showRank={settings?.showRank !== false}
                    syncedAt={syncedAt.current[match.id]}
                    stagger={index}
                    oddsView={listView === "odds"}
                    oddsFormat={settings?.oddsFormat || "HK"}
                    book={primaryListBook(match, listBooks[match.id])}
                    books={listBookSets[match.id]}
                    onOpen={openMatchById}
                    onOdds={oddsMatchById}
                    onStar={starMatchById}
                  />
                )) : null}
              </div>
            ) : null}
          </div>
        </div>
      )}

      {tab === "watch" && settings && (
        <div className="tab-pane">
        <WatchPanel
          entries={watch}
          matches={matches}
          oddsFormat={settings.oddsFormat}
          onBack={() => setTab("me")}
          onChange={(next) => {
            setWatch(next);
            saveWatch(next);
          }}
        />
        </div>
      )}
      </div>

      {moveMatch ? (
        <OddsMoveDrawer
          match={moveMatch}
          book={primaryListBook(moveMatch, listBooks[moveMatch.id])}
          oddsFormat={settings?.oddsFormat || "HK"}
          betsToken={settings?.betsapiToken || ""}
          onClose={() => setMoveMatch(null)}
          onBook={(book) => setListBooks((prev) => ({ ...prev, [moveMatch.id]: book }))}
        />
      ) : null}

      {selected && isFootballMatch(detail || selected) && (
        <MatchDetailView
          key={selected.id}
          match={detail ? mergeLiveDetail(detail, selected) : selected}
          starred={stars.includes(selected.id)}
          crown={crown[selected.id]}
          alerts={alerts.filter((a) => a.matchId === selected.id)}
          oddsFormat={settings?.oddsFormat || "HK"}
          oddsBook={settings?.oddsBook || "crown-bet365"}
          betsToken={settings?.betsapiToken || ""}
          onBookChange={(book) => settings && setSettings({ ...settings, oddsBook: book })}
          onClose={() => {
            openSeq.current += 1;
            setSelected(null);
            setDetail(null);
            requestAnimationFrame(() => window.scrollTo(0, listScroll.current));
          }}
          onStar={() => toggleStar(selected.id)}
          onSaveCrown={(track) => {
            const next = { ...crown, [track.matchId]: track };
            setCrown(next);
            saveCrown(next);
          }}
          onSaveAlerts={(nextForMatch) => {
            const others = alerts.filter((a) => a.matchId !== selected.id);
            const next = [...others, ...nextForMatch];
            setAlerts(next);
            saveAlerts(next);
          }}
          onLog={(entry) => {
            const next = [entry, ...watch];
            setWatch(next);
            saveWatch(next);
            pushToast("已写入盯盘记录");
          }}
          watchedLive={watchedLive}
          flashIds={flashIds}
          onOpenMatch={(match) => void openMatch(match)}
          soundOn={settings?.sound !== false}
          goalPopup={settings?.goalPopup !== false}
        />
      )}

      {selected && !isFootballMatch(detail || selected) && (
        <SportDetailView
          key={selected.id}
          match={detail || selected}
          starred={stars.includes(selected.id)}
          crown={crown[selected.id]}
          alerts={alerts.filter((a) => a.matchId === selected.id)}
          oddsFormat={settings?.oddsFormat || "HK"}
          onClose={() => {
            openSeq.current += 1;
            setSelected(null);
            setDetail(null);
            requestAnimationFrame(() => window.scrollTo(0, listScroll.current));
          }}
          onStar={() => toggleStar(selected.id)}
          onSaveCrown={(track) => {
            const next = { ...crown, [track.matchId]: track };
            setCrown(next);
            saveCrown(next);
          }}
          onSaveAlerts={(nextForMatch) => {
            const others = alerts.filter((a) => a.matchId !== selected.id);
            const next = [...others, ...nextForMatch];
            setAlerts(next);
            saveAlerts(next);
          }}
          onLog={(entry) => {
            const next = [entry, ...watch];
            setWatch(next);
            saveWatch(next);
            pushToast("已写入盯盘记录");
          }}
        />
      )}

      {quickSettings && settings && (
        <div className="sheet-mask" onClick={() => setQuickSettings(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h3>提醒与显示</h3>
            <div className="field">
              <label>自动刷新</label>
              <select value={settings.refreshSec} onChange={(e) => setSettings({ ...settings, refreshSec: Number(e.target.value) as RefreshInterval })}>
                {[10, 15, 30, 60].map((sec) => <option key={sec} value={sec}>{sec} 秒</option>)}
              </select>
            </div>
            <div className="field">
              <label>皇冠水位格式</label>
              <select value={settings.oddsFormat} onChange={(e) => { telegramHaptic("selection"); setSettings({ ...settings, oddsFormat: e.target.value as OddsFormat }); }}>
                <option value="HK">香港盘 HK</option>
                <option value="MY">马来盘 MY</option>
                <option value="EU">欧洲盘 EU</option>
              </select>
            </div>
            <label className="toggle-row"><span>演练模式</span><input type="checkbox" checked={settings.demoMode} onChange={(e) => setSettings({ ...settings, demoMode: e.target.checked })} /></label>
            <button type="button" className="ghost" onClick={() => window.dispatchEvent(new CustomEvent("k3-preview-goal", { detail: { side: "home" } }))}>预览进球特效</button>
            <label className="toggle-row"><span>进球提示</span><input type="checkbox" checked={settings.goalPopup !== false} onChange={(e) => setSettings({ ...settings, goalPopup: e.target.checked, goalSound: e.target.checked })} /></label>
            <label className="toggle-row"><span>红牌提示</span><input type="checkbox" checked={settings.redPopup !== false} onChange={(e) => setSettings({ ...settings, redPopup: e.target.checked, redSound: e.target.checked })} /></label>
            <label className="toggle-row"><span>角球提示</span><input type="checkbox" checked={settings.cornerPopup !== false} onChange={(e) => setSettings({ ...settings, cornerPopup: e.target.checked })} /></label>
            <div className="alert-scope" role="group" aria-label="提醒范围">
              <span>提醒范围</span>
              {([["stars", "仅关注"], ["major", "仅主流"], ["all", "全部"]] as const).map(([id, label]) => (
                <button key={id} type="button" className={settings.alertMode === id ? "on" : ""} onClick={() => setMatchAlertMode(id)}>{label}</button>
              ))}
            </div>
            <label className="toggle-row"><span>提示音开关</span><input type="checkbox" checked={settings.sound !== false} onChange={(e) => { unlockAlertAudio(); setSettings({ ...settings, sound: e.target.checked, alertMode: e.target.checked ? (settings.alertMode === "mute" ? "stars" : settings.alertMode) : "mute" }); }} /></label>
            <label className="toggle-row"><span>关注场次置顶显示</span><input type="checkbox" checked={settings.pinStars !== false} onChange={(e) => setSettings({ ...settings, pinStars: e.target.checked })} /></label>
            <label className="toggle-row"><span>外层列表显示黄牌</span><input type="checkbox" checked={settings.showYellow !== false} onChange={(e) => setSettings({ ...settings, showYellow: e.target.checked })} /></label>
            <label className="toggle-row"><span>显示联赛排名</span><input type="checkbox" checked={settings.showRank !== false} onChange={(e) => setSettings({ ...settings, showRank: e.target.checked })} /></label>
            <label className="toggle-row"><span>屏幕常亮</span><input type="checkbox" checked={Boolean(settings.keepAwake)} onChange={(e) => setSettings({ ...settings, keepAwake: e.target.checked })} /></label>
            <button className="primary" onClick={() => setQuickSettings(false)}>完成</button>
          </div>
        </div>
      )}

      {leagueSheet && (
        <div className="sheet-mask" onClick={() => setLeagueSheet(false)}>
          <div className="sheet league-sheet" onClick={(e) => e.stopPropagation()}>
            <h3>联赛筛选</h3>
            <div className="league-sheet-actions">
              <button type="button" className={draftIsHot ? "on" : ""} onClick={() => setDraftFromIds(hotLeagueIds)}>热门联赛</button>
              <button type="button" className={leagueDraft === "all" ? "on" : ""} onClick={() => setLeagueDraft("all")}>全选</button>
              <button
                type="button"
                onClick={() => {
                  const current = new Set(draftLeagueIds());
                  setDraftFromIds(allLeagueIds.filter((id) => !current.has(id)));
                }}
              >
                反选
              </button>
              <button type="button" className={leagueDraft === "none" ? "on" : ""} onClick={() => setLeagueDraft("none")}>清空</button>
              <button type="button" className={oddsOnlyDraft ? "on" : ""} onClick={() => setOddsOnlyDraft((value) => !value)}>仅看有实时盘口</button>
            </div>
            <p className="league-sheet-count">共筛选出 {draftShownCount} 场 / 隐藏 {draftHiddenCount} 场</p>
            <div className="league-sheet-body">
              {hotLeagues.length ? <p className="league-sheet-group">热门联赛</p> : null}
              <div className="league-check-list">
                {hotLeagues.map((item) => (
                  <label key={item.id} className={`league-check ${leagueChecked(item.ids) ? "on" : ""}`}>
                    <input type="checkbox" checked={leagueChecked(item.ids)} onChange={() => toggleLeaguePick(item.ids)} />
                    {item.live > 0 ? <i className="league-live-dot" aria-label="进行中" /> : null}
                    <span className="league-check-name" style={{ color: item.color }}>{shortLeagueTag(item.name, item.name)}</span>
                    <em>{item.live > 0 ? `${item.live}进行/` : ""}{item.total}场</em>
                  </label>
                ))}
              </div>
              {otherLeagues.length ? <p className="league-sheet-group">其他联赛</p> : null}
              <div className="league-check-list">
                {otherLeagues.map((item) => (
                  <label key={item.id} className={`league-check ${leagueChecked(item.ids) ? "on" : ""}`}>
                    <input type="checkbox" checked={leagueChecked(item.ids)} onChange={() => toggleLeaguePick(item.ids)} />
                    {item.live > 0 ? <i className="league-live-dot" aria-label="进行中" /> : null}
                    <span className="league-check-name">{shortLeagueTag(item.name, item.name)}</span>
                    <em>{item.live > 0 ? `${item.live}进行/` : ""}{item.total}场</em>
                  </label>
                ))}
              </div>
            </div>
            <div className="league-sheet-foot">
              <button type="button" className="league-sheet-reset" onClick={resetLeagueFilter}>重置筛选</button>
              <button className="primary league-sheet-done" onClick={confirmLeagueSheet}>确认筛选</button>
            </div>
          </div>
        </div>
      )}

      {sortSheet && (
        <div className="sheet-mask" onClick={() => setSortSheet(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h3>排序</h3>
            <div className="sheet-grid">
              {([
                ["hot", "热门优先"],
                ["time", "开赛时间"],
                ["live", "滚球优先"],
                ["league", "按联赛"],
              ] as const).map(([id, label]) => (
                <button key={id} className={sortMode === id ? "on" : ""} onClick={() => { setSortMode(id); setSortSheet(false); }}>
                  {label}
                </button>
              ))}
            </div>
            <p className="muted" style={{ marginTop: 10 }}>新加坡·北京时间 {formatSingaporeClock()} · 上次更新 {updatedAt || "--:--:--"}</p>
            <button className="ghost" onClick={() => { setSortSheet(false); void refresh(true); }}>立即刷新</button>
          </div>
        </div>
      )}

      {!selected && followedStrip.length ? (
        <FollowScoreStrip
          matches={followedStrip}
          flashIds={flashIds}
          onOpen={(match) => void openMatch(match)}
        />
      ) : null}

      {!selected && !followedStrip.length && miniMatch && miniMatch.id !== miniHidden ? (
        <MiniTracker
          match={miniMatch}
          collapsed={miniCollapsed}
          onToggle={() => {
            const next = !miniCollapsed;
            setMiniCollapsed(next);
            saveMiniTrackerCollapsed(next);
          }}
          onOpen={() => void openMatch(miniMatch)}
          onClose={() => {
            setMiniHidden(miniMatch.id);
            saveMiniTrackerHidden(miniMatch.id);
          }}
        />
      ) : null}

      <nav className="tabbar">
        {([
          ["home", "首页"],
          ["matches", "赛事"],
          ["insights", "盯盘"],
          ["library", "资料库"],
          ["me", "我的"],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            className={`tab ${tab === id || (id === "me" && tab === "watch") ? "on" : ""}`}
            onClick={() => {
              telegramHaptic("selection");
              setTab(id);
              if (id === "matches") setFilter("all");
              if (id === "insights") setInsightMode("model");
            }}
          >
            <span className="tab-ico">
              <TabIcon name={id} filled={tab === id || (id === "me" && tab === "watch")} />
            </span>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}

function sameBook(left?: MarketBook | null, right?: MarketBook | null): boolean {
  if (left === right) return true;
  if (!left || !right) return false;
  return left.ahLive?.line === right.ahLive?.line
    && left.ahLive?.leftEu === right.ahLive?.leftEu
    && left.ahLive?.rightEu === right.ahLive?.rightEu
    && left.ouLive?.line === right.ouLive?.line
    && left.ouLive?.leftEu === right.ouLive?.leftEu
    && left.ouLive?.rightEu === right.ouLive?.rightEu
    && left.ahOpen?.line === right.ahOpen?.line
    && left.ouOpen?.line === right.ouOpen?.line
    && left.mlLive?.homeEu === right.mlLive?.homeEu
    && left.mlLive?.drawEu === right.mlLive?.drawEu
    && left.mlLive?.awayEu === right.mlLive?.awayEu;
}

function sameMatchView(left: Match, right: Match): boolean {
  if (left === right) return true;
  return left.id === right.id
    && left.state === right.state
    && left.minute === right.minute
    && left.statusText === right.statusText
    && left.home.score === right.home.score
    && left.away.score === right.away.score
    && left.home.yellow === right.home.yellow
    && left.away.yellow === right.away.yellow
    && left.home.red === right.home.red
    && left.away.red === right.away.red
    && left.home.corners === right.home.corners
    && left.away.corners === right.away.corners
    && left.htHome === right.htHome
    && left.htAway === right.htAway
    && left.home.nameZh === right.home.nameZh
    && left.away.nameZh === right.away.nameZh
    && left.home.logo === right.home.logo
    && left.away.logo === right.away.logo
    && left.corners?.home === right.corners?.home
    && left.corners?.away === right.corners?.away
    && left.yellowCards?.home === right.yellowCards?.home
    && left.yellowCards?.away === right.yellowCards?.away
    && left.redCards?.home === right.redCards?.home
    && left.redCards?.away === right.redCards?.away
    && left.referenceLine?.handicap === right.referenceLine?.handicap
    && left.referenceLine?.overUnder === right.referenceLine?.overUnder
    && left.leagueNameZh === right.leagueNameZh
    && left.kickoffTime === right.kickoffTime
    && left.period === right.period
    && left.clockSeconds === right.clockSeconds
    && left.clockSyncedAt === right.clockSyncedAt
    && left.timerRunning === right.timerRunning
    && left.extraHome === right.extraHome
    && left.extraAway === right.extraAway
    && left.regularHome === right.regularHome
    && left.regularAway === right.regularAway
    && sameBook(left.market, right.market);
}

function sameMatchRow(prev: MatchRowProps, next: MatchRowProps): boolean {
  return sameMatchView(prev.match, next.match)
    && prev.indexLabel === next.indexLabel
    && prev.starred === next.starred
    && prev.pinned === next.pinned
    && prev.flash === next.flash
    && prev.goalSide === next.goalSide
    && prev.waterMove === next.waterMove
    && prev.crown === next.crown
    && prev.showYellow === next.showYellow
    && prev.showRank === next.showRank
    && prev.syncedAt === next.syncedAt
    && prev.oddsView === next.oddsView
    && prev.oddsFormat === next.oddsFormat
    && sameBook(prev.book, next.book)
    && prev.books === next.books
    && prev.onOpen === next.onOpen
    && prev.onOdds === next.onOdds
    && prev.onStar === next.onStar;
}

interface MatchRowProps {
  match: Match;
  indexLabel: string;
  starred: boolean;
  pinned?: boolean;
  flash: FlashKind | "";
  goalSide?: "home" | "away" | "";
  waterMove?: boolean;
  crown?: CrownTrack;
  showYellow?: boolean;
  showRank?: boolean;
  syncedAt?: number;
  stagger?: number;
  oddsView?: boolean;
  oddsFormat?: OddsFormat;
  book?: MarketBook | null;
  books?: MarketBook[];
  onOpen: (id: string) => void;
  onOdds?: (id: string) => void;
  onStar: (id: string) => void;
}

const MatchRow = memo(function MatchRow({
  match,
  indexLabel,
  starred,
  pinned = false,
  flash,
  goalSide = "",
  waterMove = false,
  crown,
  showYellow = true,
  showRank = true,
  syncedAt,
  stagger,
  oddsView = false,
  oddsFormat = "HK",
  book,
  books,
  onOpen,
  onOdds,
  onStar,
}: MatchRowProps) {
  const ht = isHalfTime(match);
  const live = match.state === "in" && !ht;
  const upcoming = match.state === "pre";
  const clock = useSyncExternalStore(live || upcoming ? subscribeLiveClock : subscribeIdleClock, getLiveClock, getLiveClock);
  const minuteText = liveMinuteLabel(match, syncedAt, clock);
  const countdown = upcoming ? kickoffCountdown(match.kickoff, clock) : "";
  const interrupted = /^(中断|腰斩|暂停)$/.test(match.statusText || "");
  const cancelled = !interrupted && (match.state === "other" || /取消|延期/.test(match.statusText || ""));
  const extraLive = isLiveExtraTime(match);
  const jump = [
    lineJumpBadge(match.market?.ahOpen?.line, match.market?.ahLive?.line, "ah") || lineJumpBadge(book?.ahOpen?.line, book?.ahLive?.line, "ah"),
    lineJumpBadge(match.market?.ouOpen?.line, match.market?.ouLive?.line, "ou") || lineJumpBadge(book?.ouOpen?.line, book?.ouLive?.line, "ou"),
  ].filter(Boolean).join(" ");
  const lines = listLines(match, crown);
  const listBook = book || match.market || null;
  const oddsLines = oddsView ? oddsViewLines(listBook, crown, oddsFormat, match.market, match.state === "in") : [];
  const ahFlag = oddsView ? liveMarketFlag(listBook, match, "ah") : "";
  const ouFlag = oddsView ? liveMarketFlag(listBook, match, "ou") : "";
  const openLive = oddsView ? openLiveMoveLine(book || match.market || null, oddsFormat) : "";
  const scoreClass = upcoming ? "pre" : ht ? "ht" : live ? "live" : "";
  const cornerHome = match.corners?.home ?? match.home.corners;
  const cornerAway = match.corners?.away ?? match.away.corners;
  const cornersKnown = cornerHome != null && cornerAway != null;
  const periodMeta = match.periods?.length
    ? match.periods.map((period) => `${period.home ?? "-"}-${period.away ?? "-"}`).join(" ")
    : "";
  const cupLine = finishSubline(match);
  const isFootballCard = !match.sport || match.sport === "football";
  const resultPanlu = computeResultPanlu(match);
  const meta = [
    halfScoreLabel(match),
    !upcoming && isFootballCard ? (cornersKnown ? `角 ${cornerHome}-${cornerAway}` : "角 —") : (!upcoming && cornersKnown ? `角 ${cornerHome}-${cornerAway}` : ""),
    periodMeta,
  ].filter(Boolean).join("   ");
  return (
    <article className={`match-card ${flash ? `flash flash-${flash}` : ""}`} style={stagger != null ? { ["--stagger" as string]: String(Math.min(stagger, 8)) } : undefined} onClick={() => onOpen(match.id)}>
      <div className="left-col">
        <span className="league-name" style={{ color: match.leagueColor }}>
          {shortLeagueTag(match.leagueNameZh, match.leagueName)}
          {isHotMatch(match) ? <i className="hot-fire">🔥</i> : null}
        </span>
        <span className="ko">{match.kickoffTime}</span>
        {match.demo || indexLabel ? <span className={`match-index${indexLabel ? " hot-index" : ""}`}>{match.demo ? "演练" : indexLabel}</span> : null}
        {pinned ? <span className="pin-tag">置顶</span> : null}
        {showRank && (match.home.rank != null || match.away.rank != null) ? (
          <span className="rank-pair">{match.home.rank ?? "–"}/{match.away.rank ?? "–"}</span>
        ) : null}
      </div>
      <div className="center-col">
        <div className="line-status">
          <span className="line-odds">{!oddsView && lines ? lines : ""}</span>
          <span className={`status ${live ? "live" : ht ? "ht" : match.state === "post" ? "ft" : interrupted ? "stop" : "pre"}`}>
            {live ? (extraLive ? liveExtraBadge(match, minuteText || liveMinuteLabel(match)) : <>{(minuteText || liveMinuteLabel(match)).replace(/'/g, "")}{(match.sport === "football" || !match.sport) && !/^(lsb-|bb-)/.test(match.id) && /^\d/.test(minuteText || liveMinuteLabel(match)) ? <i className="apos">'</i> : null}</>) : ht ? "中场" : match.state === "post" ? (finishBadge(match) || "完") : (interrupted || cancelled ? match.statusText : "未开")}
          </span>
          <span className="line-jump-inline">{!oddsView && jump ? jump : ""}</span>
        </div>
        <div className="line-teams">
          <div className="side home">
            <CardBadges team={match.home} side="home" showYellow={showYellow} yellow={match.yellowCards?.home ?? match.home.yellow} red={match.redCards?.home ?? match.home.red} />
            <span className="nm">{match.home.nameZh}</span>
            <TeamCrest logo={match.home.logo} name={match.home.nameZh} size={16} eager />
          </div>
          <div className={`score ${scoreClass} ${flash === "goal" ? "goal" : ""}`}>
            {upcoming ? boardScoreText(match) : (
              <span className="score-pair">
                <b className={`score-cell${flash === "goal" && goalSide === "home" ? " scored" : ""}`}>{match.home.score ?? "-"}</b>
                <i>-</i>
                <b className={`score-cell${flash === "goal" && goalSide === "away" ? " scored" : ""}`}>{match.away.score ?? "-"}</b>
              </span>
            )}
            {flash ? <em className={`goal-pill ${flash}`}>{flash === "goal" ? "进球!" : flash === "red" ? "红牌" : "角球"}</em> : null}
          </div>
          <div className="side away">
            <TeamCrest logo={match.away.logo} name={match.away.nameZh} size={16} eager />
            <span className="nm">{match.away.nameZh}</span>
            <CardBadges team={match.away} side="away" showYellow={showYellow} yellow={match.yellowCards?.away ?? match.away.yellow} red={match.redCards?.away ?? match.away.red} />
          </div>
        </div>
        {(book?.mlLive || book?.mlOpen || match.market?.mlLive || match.market?.mlOpen) ? (
          <ConfidenceStrip compact books={books} book={book || match.market} match={match} />
        ) : null}
        <div className="line-meta">
          {countdown ? <span className="kickoff-countdown">{countdown}</span> : null}
          {countdown && (cupLine || meta) ? "   " : null}
          {cupLine ? <span className="finish-subline">{cupLine}</span> : null}
          {cupLine && meta ? "   " : null}
          {meta}
          {resultPanlu ? (
            <span className="result-panlu-badges" aria-label="赛果盘路">
              {resultPanlu.ah ? <em className={`rp-chip ${resultPanlu.ah === "赢" ? "win" : resultPanlu.ah === "赢半" ? "win-half" : resultPanlu.ah === "输" ? "loss" : resultPanlu.ah === "输半" ? "loss-half" : "push"}`}>{resultPanlu.ah}</em> : null}
              {resultPanlu.ou ? <em className={`rp-chip ${resultPanlu.ou === "大" ? "over" : resultPanlu.ou === "大半" ? "over-half" : resultPanlu.ou === "小" ? "under" : resultPanlu.ou === "小半" ? "under-half" : "push"}`}>{resultPanlu.ou}</em> : null}
            </span>
          ) : null}
          {match.state === "in" && lastGoalText(match) ? <span className="last-goal"> · {lastGoalText(match)}</span> : null}
        </div>
        {oddsView ? (
          <button
            type="button"
            className={`odds-row-pack${waterMove ? " water-move" : ""}${ahFlag || ouFlag ? " odds-stale" : ""}`}
            onClick={(event) => {
              event.stopPropagation();
              onOdds?.(match.id);
            }}
          >
            {oddsLines.length ? oddsLines.map((line) => {
              const flag = line.label === "让" ? ahFlag : line.label === "大" ? ouFlag : "";
              return (
              <span key={line.label} className={`odds-row-line${flag ? " odds-stale" : ""}`}>
                <b>{line.label} {line.line}</b>
                <i className={line.leftTone}>{line.left}{line.leftArrow}</i>
                <i className={line.rightTone}>{line.right}{line.rightArrow}</i>
                {flag ? <em className="odds-flag">{flag}</em> : null}
                {line.jump ? <em className={line.jump.includes("升盘") ? "line-jump up" : "line-jump down"}>{line.jump}</em> : null}
              </span>
              );
            }) : (ahFlag || ouFlag) ? <span className="odds-row-empty odds-flag">{ahFlag || ouFlag}</span> : <span className="odds-row-empty">暂无盘口</span>}
            {openLive ? <span className="odds-open-live">{openLive}</span> : null}
          </button>
        ) : null}
      </div>
      <div className="right-col">
        <span className={`speed-tag ${hasCrownLine(crown) ? "crown" : ""}`}>{hasCrownLine(crown) ? "皇冠" : "极速"}</span>
        <button
          className={`star ${starred ? "on" : ""}`}
          onClick={(e) => {
            e.stopPropagation();
            onStar(match.id);
          }}
          aria-label="关注"
        >
          <svg viewBox="0 0 24 24" fill={starred ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
            <path d="M12 3.6l2.3 4.7 5.2.8-3.8 3.6.9 5.2L12 16.8 7.4 17.9l.9-5.2L4.5 9.1l5.2-.8z" />
          </svg>
        </button>
      </div>
    </article>
  );
}, sameMatchRow);

function CardBadges({ team, side, showYellow = true, yellow, red }: { team: Match["home"]; side: "home" | "away"; showYellow?: boolean; yellow?: number; red?: number }) {
  const yellowCount = yellow ?? team.yellow ?? 0;
  const redCount = red ?? team.red ?? 0;
  const yellowBadge = showYellow && yellowCount > 0 ? <span className="badge-card y">{yellowCount}</span> : null;
  const redBadge = redCount > 0 ? <span className="badge-card r">{redCount}</span> : null;
  return side === "home" ? <>{yellowBadge}{redBadge}</> : <>{redBadge}{yellowBadge}</>;
}

function InstallGuide({ onClose }: { onClose: () => void }) {
  return (
    <div className="install">
      <p>添加到桌面：iPhone 用分享，Android 用浏览器菜单。</p>
      <button className="ghost" onClick={onClose}>知道了</button>
    </div>
  );
}

function SettingsPanel({
  settings,
  swVersion,
  updatedAt,
  onChange,
  onCheckUpdate,
  onRefresh,
}: {
  settings: AppSettings;
  swVersion: string;
  updatedAt: string;
  onChange: (settings: AppSettings) => void;
  onCheckUpdate: () => void;
  onRefresh: () => void;
}) {
  return (
    <div className="panel">
      <div className="cardbox">
        <h2>{APP_NAME}</h2>
        <p className="muted">版本 {APP_VERSION} · Service Worker {swVersion}</p>
        <p className="muted">上次更新 {updatedAt || "尚未刷新"} · 时区 新加坡·北京时间 UTC+8</p>
        <div className="row-actions">
          <button className="primary" onClick={onCheckUpdate}>检查更新 / 刷新数据</button>
          <button className="ghost" onClick={onRefresh}>立即刷新比分</button>
        </div>
      </div>

      <div className="cardbox">
        <h3>外观</h3>
        <div className="theme-toggle">
          <button className={settings.theme !== "dark" ? "on" : ""} onClick={() => onChange({ ...settings, theme: "light" })}>浅色</button>
          <button className={settings.theme === "dark" ? "on" : ""} onClick={() => onChange({ ...settings, theme: "dark" })}>深色</button>
        </div>
      </div>

      <div className="cardbox">
        <h3>刷新与提醒</h3>
        <div className="field">
          <label>自动刷新间隔</label>
          <select
            value={settings.refreshSec}
            onChange={(e) => onChange({ ...settings, refreshSec: Number(e.target.value) as RefreshInterval })}
          >
            <option value={10}>10 秒</option>
            <option value={15}>15 秒</option>
            <option value={30}>30 秒</option>
            <option value={60}>60 秒</option>
          </select>
        </div>
        <label className="field">
          <span><input type="checkbox" checked={settings.sound} onChange={(e) => onChange({ ...settings, sound: e.target.checked })} /> 进球提示音</span>
        </label>
        <label className="field">
          <span>
            <input
              type="checkbox"
              checked={settings.notifications}
              onChange={async (e) => {
                const on = e.target.checked;
                if (on && "Notification" in window) await Notification.requestPermission();
                onChange({ ...settings, notifications: on });
              }}
            /> 系统通知
          </span>
        </label>
        <label className="field">
          <span><input type="checkbox" checked={settings.demoMode} onChange={(e) => onChange({ ...settings, demoMode: e.target.checked })} /> 演练模式（模拟滚球，便于测试提醒）</span>
        </label>
      </div>

      <div className="cardbox">
        <h3>数据源与皇冠盘口扩展配置</h3>
        <p className="muted">当前默认读取 ESPN 公开比分。付费源密钥只保存在本机，不会写入服务器日志。</p>
        <div className="field">
          <label>数据源</label>
          <select value={settings.provider} onChange={(e) => onChange({ ...settings, provider: e.target.value as AppSettings["provider"] })}>
            <option value="espn">ESPN 公开比分</option>
            <option value="api-football">API-Football</option>
            <option value="custom">自定义 JSON 接口</option>
          </select>
        </div>
        <div className="field">
          <label>API-Football / 纳米数据密钥</label>
          <input
            value={settings.apiFootballKey}
            onChange={(e) => onChange({ ...settings, apiFootballKey: e.target.value })}
            placeholder="稍后填入付费密钥"
            autoComplete="off"
          />
        </div>
        <div className="field">
          <label>自定义 JSON 接口（https，浏览器直连）</label>
          <input
            value={settings.customJsonUrl}
            onChange={(e) => onChange({ ...settings, customJsonUrl: e.target.value })}
            placeholder="https://example.com/matches.json"
          />
        </div>
        <div className="field">
          <label>默认盘口水位格式</label>
          <select value={settings.oddsFormat} onChange={(e) => { telegramHaptic("selection"); onChange({ ...settings, oddsFormat: e.target.value as OddsFormat }); }}>
            <option value="HK">香港盘 HK</option>
            <option value="MY">马来盘 MY</option>
            <option value="EU">欧洲盘 EU</option>
          </select>
        </div>
      </div>
    </div>
  );
}

function ToastBar({ text, onClose }: { text: string; onClose: () => void }) {
  const startX = useRef<number | null>(null);
  return (
    <div
      className="toast"
      onClick={onClose}
      onTouchStart={(event) => {
        startX.current = event.changedTouches[0]?.clientX ?? null;
      }}
      onTouchEnd={(event) => {
        const start = startX.current;
        const end = event.changedTouches[0]?.clientX;
        if (start != null && end != null && Math.abs(end - start) > 36) onClose();
        startX.current = null;
      }}
    >
      {text}
    </div>
  );
}

function WatchPanel({
  entries,
  matches,
  oddsFormat,
  onBack,
  onChange,
}: {
  entries: WatchEntry[];
  matches: Match[];
  oddsFormat: OddsFormat;
  onBack: () => void;
  onChange: (entries: WatchEntry[]) => void;
}) {
  const [matchId, setMatchId] = useState(matches[0]?.id || "");
  const [market, setMarket] = useState("上半场大0.5");
  const [odds, setOdds] = useState("0.90");
  const [stake, setStake] = useState("1");
  const summary = useMemo(() => {
    const settled = entries.filter((e) => e.result !== "pending");
    let profit = 0;
    for (const entry of settled) {
      const eu = parseOddsInput(entry.odds, oddsFormat);
      const stakeN = Number(entry.stake);
      if (eu == null || !Number.isFinite(stakeN) || stakeN <= 0) continue;
      const mapped = entry.result === "half-win" ? "half-win" : entry.result === "half-lose" ? "half-lose" : entry.result === "win" ? "win" : entry.result === "lose" ? "lose" : "push";
      profit += profitUnits(mapped, eu, stakeN);
    }
    return {
      total: entries.length,
      win: entries.filter((e) => e.result === "win" || e.result === "half-win").length,
      lose: entries.filter((e) => e.result === "lose" || e.result === "half-lose").length,
      push: entries.filter((e) => e.result === "push").length,
      profit,
    };
  }, [entries, oddsFormat]);

  return (
    <div className="panel">
      <button className="ghost" onClick={onBack}>返回我的</button>
      <div className="cardbox">
        <h2>盯盘记录</h2>
        <p>共 {summary.total} 笔 · 赢 {summary.win} · 输 {summary.lose} · 走水 {summary.push}</p>
        <p>估算盈亏 <b>{Number.isFinite(summary.profit) ? summary.profit.toFixed(2) : "—"}</b> 单位（按当前盘口格式折算）</p>
      </div>
      <div className="cardbox">
        <h3>快速记一笔</h3>
        <div className="field">
          <label>比赛</label>
          <select value={matchId} onChange={(e) => setMatchId(e.target.value)}>
            {matches.map((m) => (
              <option key={m.id} value={m.id}>{m.home.nameZh} vs {m.away.nameZh}</option>
            ))}
          </select>
        </div>
        <div className="field"><label>盘口</label><input value={market} onChange={(e) => setMarket(e.target.value)} /></div>
        <div className="grid2">
          <div className="field"><label>水位</label><input value={odds} onChange={(e) => setOdds(e.target.value)} /></div>
          <div className="field"><label>注码</label><input value={stake} onChange={(e) => setStake(e.target.value)} /></div>
        </div>
        <button
          className="primary"
          onClick={() => {
            const match = matches.find((m) => m.id === matchId);
            const entry: WatchEntry = {
              id: `${Date.now()}`,
              matchId,
              matchLabel: match ? `${match.home.nameZh} vs ${match.away.nameZh}` : "未选比赛",
              market,
              odds,
              stake,
              result: "pending",
              note: "",
              createdAt: new Date().toISOString(),
            };
            onChange([entry, ...entries]);
          }}
        >
          保存记录
        </button>
      </div>
      {entries.map((entry) => (
        <div className="cardbox" key={entry.id}>
          <b>{entry.matchLabel}</b>
          <p className="muted">{entry.market} · 水位 {entry.odds} · 注码 {entry.stake}</p>
          <select
            value={entry.result}
            onChange={(e) => onChange(entries.map((item) => item.id === entry.id ? { ...item, result: e.target.value as WatchResult } : item))}
          >
            <option value="pending">未结算</option>
            <option value="win">赢</option>
            <option value="lose">输</option>
            <option value="half-win">半赢</option>
            <option value="half-lose">半输</option>
            <option value="push">走水</option>
          </select>
        </div>
      ))}
    </div>
  );
}

function fresherScore(detailScore: number | null, liveScore: number | null) {
  if (liveScore == null) return detailScore;
  return liveScore;
}

function mergeBoardKeepingFreshTicks(
  prev: ScoreboardPayload | null,
  next: ScoreboardPayload,
  synced: Record<string, number>,
): ScoreboardPayload {
  if (!prev) return next;
  const previous = new Map(prev.matches.map((match) => [match.id, match]));
  const matches = next.matches.map((match) => {
    const current = previous.get(match.id);
    const stamp = synced[match.id];
    if (match.state === "post" || /^(补时|待确认|完场)$/.test(match.minute || match.statusText || "")) return match;
    if (!current || match.state !== "in" || current.state !== "in" || !stamp || Date.now() - stamp > 12_000) return match;
    const boardTotal = (match.home.score ?? 0) + (match.away.score ?? 0);
    const liveTotal = (current.home.score ?? 0) + (current.away.score ?? 0);
    const boardMinute = Number((match.minute || "").match(/(\d+)/)?.[1] || 0);
    const liveMinute = Number((current.minute || "").match(/(\d+)/)?.[1] || 0);
    if (liveTotal < boardTotal && liveMinute <= boardMinute) return match;
    return {
      ...match,
      minute: liveMinute >= boardMinute ? (current.minute || match.minute) : match.minute,
      statusText: (() => {
        const minute = liveMinute >= boardMinute ? (current.minute || match.minute) : match.minute;
        if (minute === "HT" || current.statusText === "中场" || match.statusText === "中场") return "中场";
        if (minute && /^\d/.test(minute)) return minute;
        return liveMinute >= boardMinute ? (current.statusText || match.statusText) : match.statusText;
      })(),
      clockSeconds: current.clockSeconds ?? match.clockSeconds,
      clockSyncedAt: current.clockSyncedAt ?? match.clockSyncedAt,
      timerRunning: current.timerRunning ?? match.timerRunning,
      period: current.period || match.period,
      home: { ...match.home, score: liveTotal >= boardTotal ? current.home.score : match.home.score, yellow: current.home.yellow, red: current.home.red },
      away: { ...match.away, score: liveTotal >= boardTotal ? current.away.score : match.away.score, yellow: current.away.yellow, red: current.away.red },
    };
  });
  return { ...next, matches, liveCount: matches.filter((match) => match.state === "in").length };
}

function matchesSafeLive(payload: ScoreboardPayload | null) {
  return Boolean(payload?.liveCount || payload?.matches.some((match) => match.state === "in"));
}

function mergeLiveDetail(detail: MatchDetail, live: Match): MatchDetail {
  const rank = { pre: 0, other: 1, in: 2, post: 3 } as const;
  const stopped = (match: Match) => match.state === "other" && /^(中断|腰斩|暂停|已取消|延期)$/.test(match.statusText || "");
  const keepStopped = stopped(detail) || (stopped(live) && (detail.state !== "in" || !/^\d/.test(detail.minute || "")));
  const state = keepStopped ? "other" : rank[live.state] >= rank[detail.state] ? live.state : detail.state;
  const takeLive = !keepStopped && rank[live.state] >= rank[detail.state];
  return {
    ...detail,
    state,
    minute: takeLive ? (live.minute || detail.minute) : (detail.minute || live.minute),
    statusText: keepStopped ? (stopped(detail) ? detail.statusText : live.statusText) : takeLive ? (live.statusText || detail.statusText) : (detail.statusText || live.statusText),
    clockSeconds: live.clockSeconds ?? detail.clockSeconds,
    clockSyncedAt: live.clockSyncedAt ?? detail.clockSyncedAt,
    timerRunning: live.timerRunning ?? detail.timerRunning,
    period: live.period || detail.period,
    htHome: live.htHome ?? detail.htHome,
    htAway: live.htAway ?? detail.htAway,
    finishKind: live.finishKind || detail.finishKind,
    regularHome: live.regularHome ?? detail.regularHome,
    regularAway: live.regularAway ?? detail.regularAway,
    extraHome: live.extraHome ?? detail.extraHome,
    extraAway: live.extraAway ?? detail.extraAway,
    penaltyHome: live.penaltyHome ?? detail.penaltyHome,
    penaltyKicks: live.penaltyKicks ?? detail.penaltyKicks,
    penaltyAway: live.penaltyAway ?? detail.penaltyAway,
    home: {
      ...detail.home,
      logo: detail.home.logo || live.home.logo,
      score: (detail.finishKind || live.finishKind || /加时完|点球完/.test(`${detail.statusText} ${live.statusText}`))
        ? (detail.home.score ?? live.home.score)
        : fresherScore(detail.home.score, live.home.score),
      corners: detail.home.corners ?? live.home.corners,
      yellow: detail.yellowCards?.home ?? detail.home.yellow,
      red: detail.redCards?.home ?? detail.home.red,
      rank: detail.home.rank ?? live.home.rank ?? null,
    },
    away: {
      ...detail.away,
      logo: detail.away.logo || live.away.logo,
      score: (detail.finishKind || live.finishKind || /加时完|点球完/.test(`${detail.statusText} ${live.statusText}`))
        ? (detail.away.score ?? live.away.score)
        : fresherScore(detail.away.score, live.away.score),
      corners: detail.away.corners ?? live.away.corners,
      yellow: detail.yellowCards?.away ?? detail.away.yellow,
      red: detail.redCards?.away ?? detail.away.red,
      rank: detail.away.rank ?? live.away.rank ?? null,
    },
    events: detail.events.length ? detail.events : live.events,
    stats: detail.stats || live.stats,
    corners: detail.corners ?? live.corners ?? null,
    yellowCards: detail.yellowCards ?? live.yellowCards,
    redCards: detail.redCards ?? live.redCards,
    venue: detail.venue || live.venue,
    venueCity: detail.venueCity || live.venueCity,
    market: detail.market || live.market || null,
    referenceLine: detail.referenceLine || live.referenceLine,
    analysis: detail.analysis,
    analysisPending: detail.analysisPending,
  };
}
