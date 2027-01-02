"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { ChatRoom, GiftComboBanner, PitchDanmaku, latestGift, loadDanmakuPref, saveDanmakuPref } from "@/components/ChatRoom";
import { ModelBoard } from "@/components/ModelBoard";
import { OddsBoard } from "@/components/OddsBoard";
import { StadiumPitch } from "@/components/StadiumPitch";
import { GoalCelebration, type GoalCelebrationPayload } from "@/components/GoalCelebration";
import { PenaltyTracker } from "@/components/PenaltyTracker";
import { TeamCrest } from "@/components/SportArt";
import { playGoalWhistle } from "@/lib/alert-audio";
import { safeFetchJson } from "@/lib/safe-fetch";
import { boardScoreText, finishBadge, finishSubline, halfScoreReady, isLiveExtraTime, liveExtraBadge } from "@/lib/catalog";
import { buildTimeline, commentaryLine, diffStatSnapshots, isHalftimeMatch, readStatSnapshot, runningScores, type StatSnapshot, type TimelineItem } from "@/lib/commentary";
import { eventHasNamedPlayer, eventIsAway } from "@/lib/finish";
import { ensureGoalEvents } from "@/lib/goal-fallback";
import { formatLineNumber, formatOdds } from "@/lib/odds";
import { ConfidenceStrip } from "@/components/ConfidenceStrip";
import { MatchProgress } from "@/components/MatchProgress";
import { StandingsPanel } from "@/components/StandingsPanel";
import { playerDisplayName, playerNameZh } from "@/lib/player-zh";
import { telegramHaptic } from "@/lib/telegram";
import { kickoffCountdown } from "@/lib/kickoff-countdown";
import { computeResultPanlu } from "@/lib/result-panlu";
import type { PanluPayload, PanluTeamSummary } from "@/lib/types";
import { getLiveClock, liveMinuteLabel, subscribeLiveClock } from "@/lib/live-clock";
import {
  buildMomentum,
  currentMinute,
  derivedPressure,
  eventIcon,
  minuteValue,
  momentumEndMinute,
  livePhaseStep,
  phaseFromEvent,
  type PitchPhase,
} from "@/lib/match-visual";
import {
  convertOddsTable,
  parseCrownLine,
  parseOddsInput,
  resultLabel,
  settleHandicap,
  settleOverUnder,
} from "@/lib/odds";
import type { AlertRule, ChatMessage, CrownTrack, HistoryMatch, InjuryItem, LineupPlayer, MarketBook, Match, MatchAnalysis, MatchDetail, MatchEvent, OddsFormat, TeamForm, WatchEntry } from "@/lib/types";
import { h2hResultForHome, rowGoalsForTeam, summarizeH2hByIdentity, teamWasHome } from "@/lib/history-side";
import { loadCleanWatchPref, loadSpeedModePref, loadWakeLockPref, saveCleanWatchPref, saveSpeedModePref, saveWakeLockPref, wakeLockSupported } from "@/lib/storage";
import { loadMatchWatchAlert, saveMatchWatchAlert, type WatchAlertPref } from "@/lib/watch-alerts";

const GiftStage = dynamic(() => import("@/components/GiftStage").then((mod) => mod.GiftStage), { ssr: false });

const WATCH_BAR_KEY = "lvyin-detail-watch-collapsed";

function loadWatchBarCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(WATCH_BAR_KEY) === "1";
}

function saveWatchBarCollapsed(on: boolean): void {
  window.localStorage.setItem(WATCH_BAR_KEY, on ? "1" : "0");
}

type DetailTab = "live" | "intel" | "analysis" | "table" | "odds" | "chat" | "model" | "alerts";
type LivePill = "events" | "now" | "text" | "lineup" | "stats";


export function MatchDetailView({
  match: incoming,
  starred,
  crown,
  alerts,
  oddsFormat,
  oddsBook,
  betsToken,
  onBookChange,
  onClose,
  onStar,
  onSaveCrown,
  onSaveAlerts,
  onLog,
  watchedLive = [],
  flashIds = {},
  onOpenMatch,
  soundOn = true,
  goalPopup = true,
}: {
  match: Match | MatchDetail;
  starred: boolean;
  crown?: CrownTrack;
  alerts: AlertRule[];
  oddsFormat: OddsFormat;
  oddsBook?: import("@/lib/types").OddsBookId;
  betsToken?: string;
  onBookChange?: (book: import("@/lib/types").OddsBookId) => void;
  onClose: () => void;
  onStar: () => void;
  onSaveCrown: (track: CrownTrack) => void;
  onSaveAlerts: (alerts: AlertRule[]) => void;
  onLog: (entry: WatchEntry) => void;
  watchedLive?: Match[];
  flashIds?: Record<string, string>;
  onOpenMatch?: (match: Match) => void;
  soundOn?: boolean;
  goalPopup?: boolean;
}) {
  const match = useMemo(() => ensureGoalEvents(incoming), [incoming]);
  const [tab, setTab] = useState<DetailTab>("live");
  const [pill, setPill] = useState<LivePill>("events");
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [danmaku, setDanmaku] = useState(true);
  const [cleanWatch, setCleanWatch] = useState(() => (typeof window === "undefined" ? false : loadCleanWatchPref()));
  const [speedMode, setSpeedMode] = useState(false);
  const [wakeSupported, setWakeSupported] = useState(false);
  const [keepScreen, setKeepScreen] = useState(false);
  const [watchCollapsed, setWatchCollapsed] = useState(false);
  const [oddsBooks, setOddsBooks] = useState<MarketBook[]>([]);
  const [picked, setPicked] = useState<LineupPlayer | null>(null);
  const [pickedSide, setPickedSide] = useState<"home" | "away" | null>(null);
  const [giftBanner, setGiftBanner] = useState<ChatMessage | null>(null);
  const [celebration, setCelebration] = useState<GoalCelebrationPayload | null>(null);
  const [goalBurst, setGoalBurst] = useState(false);
  const [goalSide, setGoalSide] = useState<"home" | "away">("home");
  const scoreSeen = useRef("");
  const goalTimer = useRef(0);
  const seenGift = useRef<string>("");
  const giftTimer = useRef<number>(0);
  const detail = match as MatchDetail;
  const pressure = derivedPressure(match);
  const momentum = useMemo(() => buildMomentum(match), [match]);
  const phase = usePitchPhase(match);
  const statDeltas = useLiveStatDeltas(match);
  const showDanmaku = danmaku && !cleanWatch;
  const otherWatched = watchedLive.filter((item) => item.id !== match.id);
  const showWatchBar = watchedLive.length >= 1 && otherWatched.length >= 1;
  const watchMatches = [...otherWatched, ...watchedLive.filter((item) => item.id === match.id)].slice(0, 5);

  useEffect(() => {
    setDanmaku(loadDanmakuPref());
    setCleanWatch(loadCleanWatchPref());
    setSpeedMode(loadSpeedModePref());
    setWakeSupported(wakeLockSupported());
    setKeepScreen(loadWakeLockPref());
    setWatchCollapsed(loadWatchBarCollapsed());
    const onToggle = (event: Event) => setDanmaku(Boolean((event as CustomEvent).detail));
    window.addEventListener("lvyin-danmaku", onToggle);
    return () => window.removeEventListener("lvyin-danmaku", onToggle);
  }, []);

  useEffect(() => {
    if (!keepScreen || !wakeSupported) return;
    let lock: { release: () => Promise<void> } | null = null;
    let stopped = false;
    const requestLock = async () => {
      try {
        const wakeLock = (navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
        if (!wakeLock) return;
        const next = await wakeLock.request("screen");
        if (stopped) {
          void next.release().catch(() => undefined);
          return;
        }
        if (lock && lock !== next) void lock.release().catch(() => undefined);
        lock = next;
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
  }, [keepScreen, wakeSupported]);

  useEffect(() => {
    let cancelled = false;
    const pull = () => {
      safeFetchJson<{ messages?: ChatMessage[] }>(`/api/chat/${encodeURIComponent(match.id)}`, { cache: "no-store" }, "聊球暂时无法刷新")
        .then((json) => {
          if (!cancelled && Array.isArray(json.messages)) setChatMessages(json.messages);
        })
        .catch(() => undefined);
    };
    pull();
    const timer = window.setInterval(pull, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [match.id]);

  useEffect(() => {
    let cancelled = false;
    const headers: Record<string, string> = {};
    if (betsToken?.trim()) headers["x-betsapi-token"] = betsToken.trim();
    fetch(`/api/odds?id=${encodeURIComponent(match.id)}&book=${encodeURIComponent(oddsBook || "crown-bet365")}&date=${encodeURIComponent(match.singaporeDate || "")}`, { cache: "no-store", headers })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        setOddsBooks(Array.isArray(json.books) ? json.books as MarketBook[] : []);
      })
      .catch(() => {
        if (!cancelled) setOddsBooks([]);
      });
    return () => {
      cancelled = true;
    };
  }, [match.id, match.singaporeDate, oddsBook, betsToken]);

  useEffect(() => {
    const gift = latestGift(chatMessages);
    if (!gift || gift.id === seenGift.current) return;
    seenGift.current = gift.id;
    setGiftBanner(gift);
    window.clearTimeout(giftTimer.current);
    giftTimer.current = window.setTimeout(() => setGiftBanner(null), 4600);
  }, [chatMessages]);

  useEffect(() => () => {
    window.clearTimeout(giftTimer.current);
    window.clearTimeout(goalTimer.current);
  }, []);

  const fireGoal = (side: "home" | "away", penalty = false) => {
    const team = side === "away" ? match.away : match.home;
    setGoalSide(side);
    const score = penalty && match.penaltyHome != null && match.penaltyAway != null
      ? `${match.penaltyHome} : ${match.penaltyAway}`
      : `${match.home.score ?? 0} : ${match.away.score ?? 0}`;
    setGoalBurst(true);
    window.clearTimeout(goalTimer.current);
    goalTimer.current = window.setTimeout(() => setGoalBurst(false), 2800);
    if (cleanWatch || goalPopup === false) return;
    setCelebration({
      teamName: team.nameZh,
      logo: team.logo,
      score,
      penalty,
    });
    telegramHaptic("success");
    if (soundOn) {
      try { playGoalWhistle(); } catch { /* autoplay may be blocked until a tap */ }
    }
  };

  useEffect(() => {
    const stamp = `${match.id}|${match.home.score ?? ""}|${match.away.score ?? ""}|${match.penaltyHome ?? ""}|${match.penaltyAway ?? ""}`;
    const previous = scoreSeen.current;
    scoreSeen.current = stamp;
    if (!previous || !previous.startsWith(`${match.id}|`)) return;
    const [, prevHome, prevAway, prevPenHome, prevPenAway] = previous.split("|");
    const home = match.home.score ?? 0;
    const away = match.away.score ?? 0;
    const penHome = match.penaltyHome;
    const penAway = match.penaltyAway;
    if (penHome != null && prevPenHome !== "" && penHome > Number(prevPenHome)) fireGoal("home", true);
    else if (penAway != null && prevPenAway !== "" && penAway > Number(prevPenAway)) fireGoal("away", true);
    else if (prevHome !== "" && home > Number(prevHome)) fireGoal("home");
    else if (prevAway !== "" && away > Number(prevAway)) fireGoal("away");
  }, [match.id, match.home.score, match.away.score, match.penaltyHome, match.penaltyAway, cleanWatch, goalPopup, soundOn]);

  useEffect(() => {
    const onPreview = (event: Event) => {
      const detail = (event as CustomEvent<{ side?: "home" | "away"; penalty?: boolean }>).detail || {};
      fireGoal(detail.side === "away" ? "away" : "home", Boolean(detail.penalty));
    };
    window.addEventListener("k3-preview-goal", onPreview);
    return () => window.removeEventListener("k3-preview-goal", onPreview);
  }, [match.id, match.home.nameZh, match.away.nameZh, match.home.score, match.away.score, match.penaltyHome, match.penaltyAway, cleanWatch, goalPopup, soundOn]);

  const openPlayer = (player: LineupPlayer, side: "home" | "away") => {
    if (!player.name || /^(主队|客队)/.test(player.name)) return;
    telegramHaptic("light");
    setPicked(player);
    setPickedSide(side);
  };
  const closePlayer = () => {
    telegramHaptic("selection");
    setPicked(null);
    setPickedSide(null);
  };
  useEffect(() => {
    if (!picked) return;
    const onClose = () => {
      setPicked(null);
      setPickedSide(null);
    };
    window.addEventListener("k3-close-player-sheet", onClose);
    return () => window.removeEventListener("k3-close-player-sheet", onClose);
  }, [picked]);

  const openEventPlayer = (event: MatchEvent) => {
    if (!eventHasNamedPlayer(event)) return;
    const home = event.teamId === match.home.id || (event.teamId !== match.away.id && /主队/.test(event.player || ""));
    const side: "home" | "away" = home ? "home" : "away";
    const roster = [...(detail.lineups?.home || []), ...(detail.lineups?.away || [])];
    const hit = roster.find((player) => playerHit(player, event));
    openPlayer(hit || {
      name: event.player || event.playerOn || "",
      jersey: event.jersey || "",
      starter: true,
      position: "",
      id: event.playerId,
    }, side);
  };

  return (
    <div className="detail match-detail page-enter">
      <div className="detail-stage">
      <PitchHeader
        match={match}
        starred={starred}
        phase={goalBurst ? { phase: "进球", side: goalSide } : phase}
        goalBurst={goalBurst}
        danmaku={showDanmaku}
        cleanWatch={cleanWatch}
        speedMode={speedMode}
        wakeSupported={wakeSupported}
        keepScreen={keepScreen}
        onKeepScreen={() => {
          const next = !keepScreen;
          setKeepScreen(next);
          saveWakeLockPref(next);
        }}
        messages={chatMessages}
        giftBanner={cleanWatch || speedMode ? null : giftBanner}
        onClose={onClose}
        onStar={onStar}
        onAlert={() => setTab("alerts")}
        onDanmaku={() => {
          const next = !danmaku;
          setDanmaku(next);
          saveDanmakuPref(next);
        }}
        onCleanWatch={() => {
          const next = !cleanWatch;
          setCleanWatch(next);
          saveCleanWatchPref(next);
        }}
        onSpeedMode={() => {
          const next = !speedMode;
          telegramHaptic("light");
          setSpeedMode(next);
          saveSpeedModePref(next);
        }}
      />

      {speedMode ? (
        <SpeedScan match={match} oddsFormat={oddsFormat} onOpenEvent={openEventPlayer} />
      ) : null}

      <ConfidenceStrip books={oddsBooks} match={match} />

      {showWatchBar ? (
        <LiveWatchBar
          matches={watchMatches}
          currentId={match.id}
          flashIds={flashIds}
          collapsed={watchCollapsed}
          oddsFormat={oddsFormat}
          onToggle={() => {
            const next = !watchCollapsed;
            setWatchCollapsed(next);
            saveWatchBarCollapsed(next);
          }}
          onOpen={(item) => onOpenMatch?.(item)}
        />
      ) : null}

      <div className="detail-tabs" role="tablist">
        {([
          ["live", "直播"],
          ["intel", "情报"],
          ["analysis", "分析"],
          ["table", "积分榜"],
          ["odds", "指数"],
          ["chat", "聊球"],
          ["model", "数据模型"],
        ] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      {tab === "live" && (
        <>
          {match.sport && match.sport !== "football" ? null : <MatchProgress match={match} />}
          <div className="live-pills" data-active={pill}>
            {([
              ["events", "事件"],
              ["now", "即时"],
              ["text", "文字"],
              ["lineup", "首发"],
              ["stats", "统计"],
            ] as const).map(([id, label]) => (
              <button key={id} className={pill === id ? "on" : ""} onClick={() => setPill(id)}>{label}</button>
            ))}
          </div>
          {pill === "events" && (speedMode
            ? null
            : <LiveBoard match={match} momentum={momentum} pressure={pressure} onOpenEvent={openEventPlayer} />)}
          {pill === "now" && <NowPanel match={match} phase={phase.phase} commentary={detail.commentary || []} deltas={statDeltas} onOpenEvent={openEventPlayer} />}
          {pill === "text" && <TextPanel match={match} commentary={detail.commentary || []} deltas={statDeltas} pending={!("commentary" in match) && match.state !== "pre"} onOpenEvent={openEventPlayer} />}
          {pill === "lineup" && <LineupPanel match={detail} onOpenPlayer={openPlayer} />}
          {pill === "stats" && <StatsBoard match={match} pressure={pressure} />}
        </>
      )}

      <WatchAlertDrawer matchId={match.id} />

      {tab === "intel" && <IntelPanel match={detail} />}
      {tab === "analysis" && <AnalysisPanel match={match} analysis={detail.analysis} pending={Boolean(detail.analysisPending)} />}
      {tab === "table" && <StandingsPanel match={match} />}
      {tab === "odds" && (
        <>
          <OddsBoard match={match} crown={crown} oddsFormat={oddsFormat} oddsBook={oddsBook} betsToken={betsToken} onBookChange={onBookChange} onSaveCrown={onSaveCrown} onLog={onLog} />
        </>
      )}
      {tab === "chat" && <ChatRoom match={match} onMessages={setChatMessages} />}
      {tab === "model" && <ModelBoard match={match} analysis={detail.analysis} />}
      {tab === "alerts" && <AlertPanel match={match} alerts={alerts} onSaveAlerts={onSaveAlerts} />}
      </div>
      {picked && pickedSide && typeof document !== "undefined" ? createPortal(
        <PlayerSheet match={detail} player={picked} side={pickedSide} onClose={closePlayer} />,
        document.body,
      ) : null}
      {celebration && typeof document !== "undefined" ? createPortal(
        <GoalCelebration payload={celebration} onDone={() => setCelebration(null)} />,
        document.body,
      ) : null}
    </div>
  );
}

function eventSignature(match: Match) {
  const latest = latestEvent(match);
  if (!latest) return "";
  return `${latest.minute}|${latest.type}|${latest.teamId}|${latest.player}|${latest.text}`;
}

function shotTotal(match: Match) {
  return (match.stats?.shots[0] ?? 0) + (match.stats?.shots[1] ?? 0);
}

function usePitchPhase(match: Match) {
  const [phase, setPhase] = useState(() => seedPhase(match));
  const holdUntil = useRef(0);
  const seenEvent = useRef(eventSignature(match));
  const seenShots = useRef(shotTotal(match));
  const step = useRef(0);
  const matchRef = useRef(match);
  matchRef.current = match;
  const signature = eventSignature(match);
  const shots = shotTotal(match);

  useEffect(() => {
    seenEvent.current = eventSignature(matchRef.current);
    seenShots.current = shotTotal(matchRef.current);
    holdUntil.current = 0;
    step.current = 0;
    setPhase(seedPhase(matchRef.current));
  }, [match.id]);

  useEffect(() => {
    const current = matchRef.current;
    if (current.state !== "in" || isHalftimeMatch(current) || /^(中断|腰斩|暂停)$/.test(current.statusText || "")) {
      setPhase({ phase: "中场控球", side: "mid" });
      return;
    }
    if (signature && signature !== seenEvent.current) {
      seenEvent.current = signature;
      seenShots.current = shots;
      setPhase(phaseFromEvent(current, latestEvent(current)));
      holdUntil.current = Date.now() + 4000;
      return;
    }
    if (shots > seenShots.current) {
      const homeShots = current.stats?.shots[0] ?? 0;
      const awayShots = current.stats?.shots[1] ?? 0;
      seenShots.current = shots;
      setPhase({ phase: "射门", side: homeShots >= awayShots ? "home" : "away" });
      holdUntil.current = Date.now() + 4000;
    }
  }, [signature, shots, match.state, match.minute, match.statusText]);

  useEffect(() => {
    if (match.state !== "in" || isHalftimeMatch(match) || /^(中断|腰斩|暂停)$/.test(match.statusText || "")) return;
    const timer = window.setInterval(() => {
      if (Date.now() < holdUntil.current) return;
      step.current += 1;
      setPhase(livePhaseStep(matchRef.current, step.current));
    }, 3500);
    return () => window.clearInterval(timer);
  }, [match.id, match.state, match.minute, match.statusText]);

  return phase;
}

function latestEvent(match: Match) {
  return [...match.events]
    .filter((event) => /\d/.test(event.minute || ""))
    .sort((a, b) => minuteValue(b.minute) - minuteValue(a.minute))[0];
}

function seedPhase(match: Match) {
  if (match.state !== "in" || isHalftimeMatch(match) || /^(中断|腰斩|暂停)$/.test(match.statusText || "")) return { phase: "中场控球" as PitchPhase, side: "mid" as const };
  return phaseFromEvent(match, latestEvent(match));
}

function shortTeam(name: string): string {
  return name.replace(/学院$/, "").replace(/足球俱乐部$/, "") || name;
}

function phaseCopy(match: Match, phase: { phase: PitchPhase; side: "home" | "away" | "mid" }) {
  if (match.state === "pre") return { teamName: "", actionLabel: "未开赛" };
  if (isHalftimeMatch(match)) return { teamName: "", actionLabel: "中场休息" };
  if (match.state === "other" || /^(中断|腰斩|暂停)$/.test(match.statusText || "")) return { teamName: "", actionLabel: match.statusText || "中断" };
  if (phase.phase === "进球") {
    const teamName = phase.side === "away" ? match.away.nameZh : match.home.nameZh;
    return { teamName: shortTeam(teamName), actionLabel: "进球" };
  }
  if (phase.side === "mid") return { teamName: "", actionLabel: phase.phase };
  const teamName = shortTeam(phase.side === "home" ? match.home.nameZh : match.away.nameZh);
  if (phase.phase === "主队进攻" || phase.phase === "客队进攻" || phase.phase === "进攻") return { teamName, actionLabel: "进攻" };
  return { teamName, actionLabel: phase.phase };
}

function CornerFlagMark() {
  return (
    <svg className="mark corner-flag" viewBox="0 0 12 14" aria-hidden="true">
      <path d="M2.2 13.2 V1.4" fill="none" stroke="#f8fafc" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M2.6 1.5 L10.4 3.3 L2.6 5.4 Z" fill="#f59e0b" />
      <path d="M2.6 3.5 L8.6 4.5 L2.6 6.6 Z" fill="#22c55e" />
    </svg>
  );
}

function useTickingMinute(match: Match): string {
  const live = match.state === "in" && match.timerRunning !== false && match.statusText !== "中场" && match.minute !== "HT" && !/^(中断|腰斩|暂停)$/.test(match.statusText || "");
  const clock = useSyncExternalStore(live ? subscribeLiveClock : () => () => undefined, getLiveClock, getLiveClock);
  const label = liveMinuteLabel(match, match.clockSyncedAt || undefined, clock);
  if (!label) return "";
  if (label === "HT" || label === "中场") return "中场";
  return /^\d/.test(label) ? `${label.replace(/'/g, "")}'` : label;
}

function PitchHeader({
  match,
  starred,
  phase,
  goalBurst = false,
  danmaku,
  cleanWatch,
  speedMode,
  wakeSupported,
  keepScreen,
  messages,
  giftBanner,
  onClose,
  onStar,
  onAlert,
  onDanmaku,
  onCleanWatch,
  onSpeedMode,
  onKeepScreen,
}: {
  match: Match;
  starred: boolean;
  phase: { phase: PitchPhase; side: "home" | "away" | "mid" };
  goalBurst?: boolean;
  danmaku: boolean;
  cleanWatch: boolean;
  speedMode: boolean;
  wakeSupported: boolean;
  keepScreen: boolean;
  messages: ChatMessage[];
  giftBanner: ChatMessage | null;
  onClose: () => void;
  onStar: () => void;
  onAlert: () => void;
  onDanmaku: () => void;
  onCleanWatch: () => void;
  onSpeedMode: () => void;
  onKeepScreen: () => void;
}) {
  const live = match.state === "in";
  const ticking = useTickingMinute(match);
  const preClock = useSyncExternalStore(match.state === "pre" ? subscribeLiveClock : () => () => undefined, getLiveClock, getLiveClock);
  const countdown = match.state === "pre" ? kickoffCountdown(match.kickoff, preClock) : "";
  const status = match.statusText === "中场" || match.minute === "HT"
    ? "中场"
    : live
      ? (isLiveExtraTime(match) ? liveExtraBadge(match, ticking || match.minute || match.statusText) : (ticking || match.minute || match.statusText))
      : match.state === "post"
        ? finishBadge(match)
        : match.state === "other"
          ? (match.statusText || "中断")
          : "未开";
  const ht = halfScoreReady(match) ? `(${match.htHome}:${match.htAway})` : "";
  const cupLine = finishSubline(match);
  const resultPanlu = computeResultPanlu(match);
  const homeCorners = match.corners?.home ?? match.home.corners ?? match.stats?.corners[0];
  const awayCorners = match.corners?.away ?? match.away.corners ?? match.stats?.corners[1];
  const copy = phaseCopy(match, phase);

  return (
    <header className="detail-hero">
      <div className="score-float">
        <div className="score-float-top">
          <span>{match.leagueNameZh}</span>
          <span>{match.kickoffTime}</span>
        </div>
        <div className="pitch-scoreline">
          <div className="pitch-team">
            <TeamCrest logo={match.home.logo} name={match.home.nameZh} size={44} eager />
            <b>{match.home.nameZh}</b>
          </div>
          <div className="pitch-center">
            <span className={match.state === "other" && /^(中断|腰斩|暂停)$/.test(match.statusText || "") ? "status stop" : undefined}>{status} {ht}</span>
            {countdown ? <em className="kickoff-countdown">{countdown}</em> : null}
            <strong className={goalBurst ? "goal-score" : undefined}>{boardScoreText(match, true)}</strong>
            {resultPanlu ? (
              <span className="result-panlu-badges detail" aria-label="赛果盘路">
                {resultPanlu.ah ? <em className={`rp-chip ${resultPanlu.ah === "赢" ? "win" : resultPanlu.ah === "赢半" ? "win-half" : resultPanlu.ah === "输" ? "loss" : resultPanlu.ah === "输半" ? "loss-half" : "push"}`}>{resultPanlu.ah}</em> : null}
                {resultPanlu.ou ? <em className={`rp-chip ${resultPanlu.ou === "大" ? "over" : resultPanlu.ou === "大半" ? "over-half" : resultPanlu.ou === "小" ? "under" : resultPanlu.ou === "小半" ? "under-half" : "push"}`}>{resultPanlu.ou}</em> : null}
              </span>
            ) : null}
            {cupLine ? <em className="finish-subline">{cupLine}</em> : null}
          </div>
          <div className="pitch-team">
            <TeamCrest logo={match.away.logo} name={match.away.nameZh} size={44} eager />
            <b>{match.away.nameZh}</b>
          </div>
        </div>
      </div>
      {speedMode ? (
        <div className="speed-toolbar">
          <button className="pitch-icon" onClick={onClose} aria-label="返回">‹</button>
          <div className="pitch-tools">
            <button className={`pitch-icon clean-btn ${speedMode ? "on" : ""}`} onClick={onSpeedMode} aria-label="极速模式" aria-pressed={speedMode}>速</button>
            <button className={`pitch-icon clean-btn ${cleanWatch ? "on" : ""}`} onClick={onCleanWatch} aria-label="纯净盯盘" aria-pressed={cleanWatch}>净</button>
            {wakeSupported ? (
              <button type="button" className={`pitch-wake ${keepScreen ? "on" : ""}`} onClick={onKeepScreen} aria-label="防息屏" aria-pressed={keepScreen}>防息屏</button>
            ) : null}
            <button className={`pitch-icon ${starred ? "on" : ""}`} onClick={onStar} aria-label={starred ? "已关注" : "关注"}>{starred ? "★" : "☆"}</button>
            <button className="pitch-icon pulse" onClick={onAlert} aria-label="提醒"><i /></button>
          </div>
        </div>
      ) : (
      <div className={`pitch-stage side-${phase.side}${phase.phase === "进球" ? " goal-burst" : ""}`} data-state={match.state}>
        <StadiumPitch
          side={phase.side}
          phase={phase.phase}
          teamName={copy.teamName}
          actionLabel={phase.phase === "控球推进" || phase.phase === "进攻" ? "进攻推进" : copy.actionLabel}
          cornerNear={minuteValue(match.minute || match.statusText) % 2 === 0}
          live={match.state === "in" && !isHalftimeMatch(match) && !/^(中断|腰斩|暂停)$/.test(match.statusText || "")}
          halftime={isHalftimeMatch(match)}
          halted={match.state !== "in" || isHalftimeMatch(match) || /^(中断|腰斩|暂停)$/.test(match.statusText || "")}
          homeLogo={match.home.logo}
          awayLogo={match.away.logo}
          goalBurst={goalBurst}
        />
        <PenaltyTracker match={match} />
        {cleanWatch || !giftBanner ? null : <GiftStage token={giftBanner.id} giftId={giftBanner.giftId || ""} qty={giftBanner.giftQty || 1} />}
        <PitchDanmaku messages={messages} enabled={danmaku && messages.length > 0} />
        {danmaku ? <GiftComboBanner message={giftBanner} /> : null}
        <div className="pitch-toolbar">
          <button className="pitch-icon" onClick={onClose} aria-label="返回">‹</button>
          <div className="pitch-tools">
            <button className={`pitch-icon clean-btn ${speedMode ? "on" : ""}`} onClick={onSpeedMode} aria-label="极速模式" aria-pressed={speedMode}>速</button>
            <button className={`pitch-icon clean-btn ${cleanWatch ? "on" : ""}`} onClick={onCleanWatch} aria-label="纯净盯盘" aria-pressed={cleanWatch}>净</button>
            {wakeSupported ? (
              <button type="button" className={`pitch-wake ${keepScreen ? "on" : ""}`} onClick={onKeepScreen} aria-label="防息屏" aria-pressed={keepScreen}>防息屏</button>
            ) : null}
            <button className={`pitch-icon danmaku-btn ${danmaku ? "on" : ""}`} onClick={onDanmaku} aria-label="弹幕">弹</button>
            <button className={`pitch-icon ${starred ? "on" : ""}`} onClick={onStar} aria-label={starred ? "已关注" : "关注"}>{starred ? "★" : "☆"}</button>
            <button className="pitch-icon pulse" onClick={onAlert} aria-label="提醒"><i /></button>
          </div>
        </div>
        <div className="pitch-strip">
          <span><i className="mark yellow" /><b className="pitch-count">{match.yellowCards?.home ?? match.home.yellow ?? 0}</b><i className="mark red" /><b className="pitch-count">{match.redCards?.home ?? match.home.red ?? 0}</b><CornerFlagMark /><b className="pitch-count">{homeCorners ?? "—"}</b></span>
          <span><CornerFlagMark /><b className="pitch-count">{awayCorners ?? "—"}</b><i className="mark red" /><b className="pitch-count">{match.redCards?.away ?? match.away.red ?? 0}</b><i className="mark yellow" /><b className="pitch-count">{match.yellowCards?.away ?? match.away.yellow ?? 0}</b></span>
        </div>
      </div>
      )}
      <VenueWeatherBar match={match} />
    </header>
  );
}

function watchOddsText(match: Match, format: OddsFormat): string {
  const book = match.market;
  const ah = book?.ahLive || book?.ahOpen;
  const ou = book?.ouLive || book?.ouOpen;
  const ahLine = ah?.line == null ? "" : ah.line > 0 ? `+${formatLineNumber(ah.line)}` : ah.line < 0 ? `-${formatLineNumber(ah.line)}` : "0";
  const ouLine = ou?.line == null ? "" : formatLineNumber(ou.line);
  const ahOdds = ah ? `${formatOdds(ah.leftEu, format)}/${formatOdds(ah.rightEu, format)}` : "";
  const ouOdds = ou ? `${formatOdds(ou.leftEu, format)}/${formatOdds(ou.rightEu, format)}` : "";
  return [ahLine ? `让 ${ahLine} ${ahOdds}` : "", ouLine ? `大 ${ouLine} ${ouOdds}` : ""].filter(Boolean).join(" · ");
}

function LiveWatchBar({
  matches,
  currentId,
  flashIds,
  collapsed,
  oddsFormat,
  onToggle,
  onOpen,
}: {
  matches: Match[];
  currentId: string;
  flashIds: Record<string, string>;
  collapsed: boolean;
  oddsFormat: OddsFormat;
  onToggle: () => void;
  onOpen: (match: Match) => void;
}) {
  const prevOdds = useRef<Record<string, string>>({});
  const [oddsFlash, setOddsFlash] = useState<Record<string, "up" | "down">>({});
  useEffect(() => {
    const nextFlash: Record<string, "up" | "down"> = {};
    for (const item of matches) {
      const signature = [
        item.market?.ahLive?.line ?? item.market?.ahOpen?.line ?? "",
        item.market?.ahLive?.leftEu ?? item.market?.ahOpen?.leftEu ?? "",
        item.market?.ouLive?.line ?? item.market?.ouOpen?.line ?? "",
        item.market?.ouLive?.leftEu ?? item.market?.ouOpen?.leftEu ?? "",
      ].join("|");
      const before = prevOdds.current[item.id];
      if (before && before !== signature) {
        const prevLeft = Number(before.split("|")[1]);
        const nextLeft = Number(signature.split("|")[1]);
        nextFlash[item.id] = Number.isFinite(prevLeft) && Number.isFinite(nextLeft) && nextLeft < prevLeft ? "down" : "up";
      }
      prevOdds.current[item.id] = signature;
    }
    if (Object.keys(nextFlash).length) {
      setOddsFlash(nextFlash);
      const timer = window.setTimeout(() => setOddsFlash({}), 1600);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [matches]);
  const shown = matches.slice(0, 5);
  const goalNow = shown.some((item) => flashIds[item.id] === "goal");
  return (
    <section className={`live-watch-bar${collapsed ? " collapsed" : ""}`} aria-label="多场直播盯盘">
      {collapsed ? (
        <button type="button" className="live-watch-pill" onClick={onToggle} aria-expanded={false}>
          {goalNow ? <i className="live-watch-dot" aria-hidden="true" /> : null}
          <b>盯盘 {shown.length}</b>
          <span>展开</span>
        </button>
      ) : (
        <>
          <div className="live-watch-head">
            <b>盯盘 {shown.length}</b>
            <button type="button" onClick={onToggle} aria-expanded={true}>收起</button>
          </div>
          <div className="live-watch-list">
            {shown.map((item) => {
              const flash = flashIds[item.id] === "goal";
              const rawMinute = item.minute || item.statusText || "进行中";
              const minute = rawMinute === "HT" || rawMinute === "中场" ? "中场" : /^\d/.test(rawMinute) ? `${rawMinute.replace(/'/g, "")}'` : rawMinute;
              const odds = watchOddsText(item, oddsFormat);
              const move = oddsFlash[item.id];
              return (
                <button
                  type="button"
                  key={item.id}
                  className={`live-watch-chip${item.id === currentId ? " on" : ""}${flash ? " goal" : ""}${move ? ` odds-${move}` : ""}`}
                  onClick={() => onOpen(item)}
                >
                  <span className="live-watch-teams">
                    {flash ? <i className="live-watch-dot" aria-hidden="true" /> : null}
                    <b>{compactTeam(item.home.nameZh)}</b>
                    <strong>{boardScoreText(item)}</strong>
                    <b>{compactTeam(item.away.nameZh)}</b>
                  </span>
                  <em>{minute}{flash ? " 进球" : ""}</em>
                  {odds ? <i className={`live-watch-odds${move ? ` ${move}` : ""}`}>{odds}</i> : null}
                </button>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

function compactTeam(name: string): string {
  const tidy = (name || "").replace(/足球俱乐部$|俱乐部$/u, "").trim();
  return tidy.length > 3 ? tidy.slice(0, 3) : tidy;
}

const UNNAMED_EVENT = /^(主队|客队|双方)(进球|黄牌|红牌|换人|事件)$/;

function usableSubName(name?: string): string {
  const raw = (name || "").trim();
  if (!raw || UNNAMED_EVENT.test(raw)) return "";
  return raw;
}

function substitutionRows(match: MatchDetail): MatchEvent[] {
  const subs = match.events.filter((event) => event.type === "sub");
  const seen = new Set<string>();
  const rows: MatchEvent[] = [];
  for (const event of subs) {
    const on = usableSubName(event.playerOn) || usableSubName(event.player);
    const off = usableSubName(event.playerOff);
    if (!on && !off) {
      const sibling = subs.some((other) => other !== event && other.minute === event.minute && other.teamId === event.teamId && (usableSubName(other.playerOn) || usableSubName(other.player) || usableSubName(other.playerOff)));
      if (sibling) continue;
    }
    const key = `${event.minute}|${event.teamId}|${on}|${off}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(event);
  }
  return rows;
}

function SubstitutionTimeline({ match }: { match: MatchDetail }) {
  const subs = substitutionRows(match);
  if (!subs.length) return null;
  return (
    <section className="sub-timeline" aria-label="换人时间线">
      <h3>换人</h3>
      {subs.map((event, index) => {
        const away = eventIsAway(event, match.home.id, match.away.id);
        const team = away ? match.away.nameZh : match.home.nameZh;
        const onRaw = usableSubName(event.playerOn) || usableSubName(event.player);
        const offRaw = usableSubName(event.playerOff);
        const onName = onRaw ? playerNameZh(onRaw) : "上场未公布";
        const offName = offRaw ? playerNameZh(offRaw) : "";
        return (
          <div className="sub-row" key={`${event.minute}-${onRaw || offRaw || "sub"}-${index}`}>
            <span>{event.minute || "—"}</span>
            <b>{team}</b>
            <p>
              <em className="sub-on">↑ {onName}</em>
              {offName ? <em className="sub-off">↓ {offName}</em> : <em className="sub-off">↓ 下场未公布</em>}
            </p>
          </div>
        );
      })}
    </section>
  );
}

function LiveBoard({
  match,
  momentum,
  pressure,
  onOpenEvent,
}: {
  match: Match;
  momentum: ReturnType<typeof buildMomentum>;
  pressure: ReturnType<typeof derivedPressure>;
  onOpenEvent?: (event: MatchEvent) => void;
}) {
  return (
    <div className="live-board">
      <MomentumChart match={match} momentum={momentum} />
      <StatsBoard match={match} pressure={pressure} />
      <IntervalBars match={match} momentum={momentum} />
      <EventFeed match={match} onOpenEvent={onOpenEvent} />
    </div>
  );
}

function MomentumChart({ match, momentum }: { match: Match; momentum: ReturnType<typeof buildMomentum> }) {
  const ranked = momentum.flatMap((bucket) => [bucket.home, bucket.away]).sort((a, b) => a - b);
  const peak = ranked.length ? ranked[Math.min(ranked.length - 1, Math.floor(ranked.length * 0.86))] : 8;
  const max = Math.max(8, Number.isFinite(peak) ? peak * 1.18 : 8);
  const played = momentumEndMinute(match);
  const end = Math.max(90, currentMinute(match), played);
  const ticks = [0, 15, 30, 45, 60, 75, 90].filter((tick) => tick <= end);
  const homeEvents = match.events.filter((event) => event.teamId === match.home.id && /\d/.test(event.minute || ""));
  const awayEvents = match.events.filter((event) => event.teamId === match.away.id && /\d/.test(event.minute || ""));
  if (match.state === "pre" || !momentum.length) {
    return (
      <section className="momentum">
        <p className="empty-detail">{match.state === "pre" ? "开赛后显示攻防势头" : "暂无攻防势头"}</p>
      </section>
    );
  }
  return (
    <section className="momentum">
      <div className="momentum-head">
        <span><i className="home-bar" />{match.home.nameZh}</span>
        <span>{match.away.nameZh}<i className="away-bar" /></span>
      </div>
      <div className="momentum-axis">
        {ticks.map((tick) => (
          <span key={tick} style={{ left: `${(tick / end) * 100}%` }}>{tick === 45 ? "HT" : `${tick}'`}</span>
        ))}
      </div>
      <div className="momentum-icons home">
        {homeEvents.map((event, index) => (
          <span key={`h-${event.minute}-${index}`} style={{ left: `${(Math.min(minuteValue(event.minute), end) / end) * 100}%` }}>{eventIcon(event.type)}</span>
        ))}
      </div>
      <div className="momentum-plot" aria-label="攻防势头" data-played={played} data-bars={momentum.length}>
        {momentum.map((bucket) => (
          <div className="momentum-col" key={bucket.minute} style={{ left: `${((bucket.minute + 0.5) / end) * 100}%` }}>
            <i style={{ height: `${Math.min(46, Math.max(14, (bucket.home / max) * 46))}%` }} />
            <b style={{ height: `${Math.min(46, Math.max(14, (bucket.away / max) * 46))}%` }} />
          </div>
        ))}
      </div>
      <div className="momentum-icons away">
        {awayEvents.map((event, index) => (
          <span key={`a-${event.minute}-${index}`} style={{ left: `${(Math.min(minuteValue(event.minute), end) / end) * 100}%` }}>{eventIcon(event.type)}</span>
        ))}
      </div>
      <p className="derive-note">攻防势头由本场控球、射门和事件推算，柱高表示该时段压迫强度。</p>
    </section>
  );
}

function hasRealStats(match: Match): boolean {
  const stats = match.stats;
  if (!stats) return false;
  return [stats.possession, stats.shots, stats.shotsOnTarget, stats.corners, stats.fouls]
    .some((pair) => pair[0] != null || pair[1] != null);
}

function StatsBoard({ match, pressure }: { match: Match; pressure: ReturnType<typeof derivedPressure> }) {
  if (!hasRealStats(match)) return <p className="empty-detail">{match.state === "pre" ? "比赛尚未开始，暂无实时技术统计" : "暂无实时技术统计"}</p>;
  const halves = match.stats?.halves;
  const hasHalves = Boolean(halves?.first || halves?.second);
  const [period, setPeriod] = useState<"full" | "first" | "second">("full");
  const active = period === "first" ? halves?.first : period === "second" ? halves?.second : match.stats;
  const halfView = period !== "full";
  const possession = active?.possession ?? [null, null];
  const homePoss = possession[0] == null ? null : Math.round(possession[0]);
  const awayPoss = possession[1] == null ? null : Math.round(possession[1]);
  const rows = halfView
    ? [
        ["控球率", homePoss, awayPoss, "%"],
        ["角球", active?.corners[0] ?? null, active?.corners[1] ?? null, ""],
        ["射门", active?.shots[0] ?? null, active?.shots[1] ?? null, ""],
        ["射正", active?.shotsOnTarget[0] ?? null, active?.shotsOnTarget[1] ?? null, ""],
        ["犯规", active?.fouls[0] ?? null, active?.fouls[1] ?? null, ""],
      ] as const
    : [
        ["控球率", homePoss, awayPoss, "%"],
        ["进攻", pressure.attacks[0], pressure.attacks[1], ""],
        ["危险进攻", pressure.danger[0], pressure.danger[1], ""],
        ["角球", match.stats?.corners[0] ?? match.home.corners, match.stats?.corners[1] ?? match.away.corners, ""],
        ["射门", match.stats?.shots[0] ?? null, match.stats?.shots[1] ?? null, ""],
        ["射正", match.stats?.shotsOnTarget[0] ?? null, match.stats?.shotsOnTarget[1] ?? null, ""],
        ["进球", match.home.score, match.away.score, ""],
      ] as const;
  return (
    <section className="stats-board">
      {hasHalves ? (
        <div className="stat-period">
          {([
            ["full", "全场"],
            ["first", "上半场"],
            ["second", "下半场"],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" className={period === id ? "on" : ""} onClick={() => setPeriod(id)}>{label}</button>
          ))}
        </div>
      ) : null}
      <table>
        <thead>
          <tr>
            <th />
            {rows.map(([label]) => <th key={label}>{label}</th>)}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><i className="side-flag home" />主</td>
            {rows.map(([label, home, , suffix]) => <td key={label}>{home ?? "—"}{home != null ? suffix : ""}</td>)}
          </tr>
          <tr>
            <td><i className="side-flag away" />客</td>
            {rows.map(([label, , away, suffix]) => <td key={label}>{away ?? "—"}{away != null ? suffix : ""}</td>)}
          </tr>
        </tbody>
      </table>
      {halfView ? null : (
        <div className="pie-row">
          <PieChart label="危险进攻" home={pressure.danger[0]} away={pressure.danger[1]} />
          <PieChart label="进攻" home={pressure.attacks[0]} away={pressure.attacks[1]} />
          <PieChart label="控球率" home={homePoss} away={awayPoss} suffix="%" />
        </div>
      )}
      <p className="derive-note">{halfView ? "上下半场数据来自公开分段统计。" : "进攻与危险进攻由射门、射正、角球和进球推算。"}</p>
    </section>
  );
}

function PieChart({ label, home, away, suffix = "" }: { label: string; home: number | null; away: number | null; suffix?: string }) {
  if (home == null || away == null) {
    return (
      <div className="pie-card">
        <b>{label}</b>
        <span>—</span>
      </div>
    );
  }
  const total = home + away || 1;
  const homePct = home / total;
  const radius = 26;
  const circ = 2 * Math.PI * radius;
  return (
    <div className="pie-card">
      <div className="pie-label">{label}</div>
      <div className="pie-body">
        <b className="home-num">{home}{suffix}</b>
        <svg viewBox="0 0 72 72" aria-hidden="true">
          <circle cx="36" cy="36" r={radius} fill="none" stroke="#2563EB" strokeWidth="14" />
          <circle
            cx="36"
            cy="36"
            r={radius}
            fill="none"
            stroke="#EF4444"
            strokeWidth="14"
            strokeDasharray={`${homePct * circ} ${circ}`}
            transform="rotate(-90 36 36)"
          />
        </svg>
        <b className="away-num">{away}{suffix}</b>
      </div>
    </div>
  );
}

function EventFeed({ match, onOpenEvent }: { match: Match; onOpenEvent?: (event: MatchEvent) => void }) {
  const rows = [...runningScores(match)].reverse();
  if (!rows.length) return <p className="empty-detail">{match.state === "pre" ? "比赛尚未开始，暂无进球、罚牌或换人事件。" : "本场暂无进球、罚牌或换人事件。"}</p>;
  return (
    <div className="event-feed">
      {rows.map(({ event, home: homeScore, away: awayScore }, index) => {
        const named = eventHasNamedPlayer(event);
        const body = (
          <>
            <span>{eventIcon(event.type)}</span>
            <p>{commentaryLine(match, event, homeScore, awayScore)}</p>
          </>
        );
        return named && onOpenEvent ? (
          <button type="button" className={`event-line ${event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal" ? "goal" : ""}`} key={`${event.minute}-${index}`} onClick={() => onOpenEvent(event)}>
            {body}
          </button>
        ) : (
          <div className={`event-line unnamed ${event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal" ? "goal" : ""}`} key={`${event.minute}-${index}`}>
            {body}
          </div>
        );
      })}
    </div>
  );
}

function useLiveStatDeltas(match: Match): TimelineItem[] {
  const [lines, setLines] = useState<TimelineItem[]>([]);
  const prev = useRef<StatSnapshot | null>(null);
  const signature = JSON.stringify(readStatSnapshot(match));

  useEffect(() => {
    prev.current = null;
    setLines([]);
  }, [match.id]);

  useEffect(() => {
    if (match.state !== "in") return;
    const next = readStatSnapshot(match);
    if (!prev.current) {
      prev.current = next;
      return;
    }
    const added = diffStatSnapshots(match, prev.current, next);
    prev.current = next;
    if (added.length) setLines((current) => [...added, ...current].slice(0, 24));
  }, [match, signature]);

  return lines;
}

function NowPanel({
  match,
  phase,
  commentary,
  deltas,
  onOpenEvent,
}: {
  match: Match;
  phase: string;
  commentary: string[];
  deltas: TimelineItem[];
  onOpenEvent?: (event: MatchEvent) => void;
}) {
  return (
    <div className="now-live">
      <div className="detail-panel">
        <h3>即时态势</h3>
        <p>{match.home.nameZh} {boardScoreText(match)} {match.away.nameZh}</p>
        <p className="muted">{match.state === "in" ? `当前 ${liveMinuteLabel(match, match.clockSyncedAt || undefined) || match.minute || match.statusText} · ${phase}` : match.statusText || "未开赛"}</p>
        <p className="muted">{halfScoreReady(match) ? `半场 ${match.htHome}:${match.htAway} · ` : ""}角球 {match.home.corners ?? match.stats?.corners[0] ?? "—"}-{match.away.corners ?? match.stats?.corners[1] ?? "—"}</p>
        {match.referenceLine && (
          <p>参考盘：让球 {match.referenceLine.handicapLabel || "—"} · 大小 {match.referenceLine.overUnderLabel || match.referenceLine.overUnder || "—"}</p>
        )}
      </div>
      <TextPanel match={match} commentary={commentary} deltas={deltas} pending={false} onOpenEvent={onOpenEvent} />
    </div>
  );
}

function TextPanel({ match, commentary, deltas = [], pending, onOpenEvent }: { match: Match; commentary: string[]; deltas?: TimelineItem[]; pending: boolean; onOpenEvent?: (event: MatchEvent) => void }) {
  const items = buildTimeline(match, commentary, deltas);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const heightRef = useRef(0);
  const keys = items.map((item) => item.key).join("|");

  useLayoutEffect(() => {
    const scroller = rootRef.current?.closest(".detail") as HTMLElement | null;
    if (!scroller) return;
    const nextHeight = scroller.scrollHeight;
    if (heightRef.current && scroller.scrollTop > 28) {
      scroller.scrollTop += nextHeight - heightRef.current;
    }
    heightRef.current = nextHeight;
  }, [keys]);

  if (!items.length) return <p className="empty-detail">{pending ? "正在读取文字直播…" : match.state === "pre" ? "比赛尚未开始，暂无文字直播。" : "正在同步本场实时文字…"}</p>;
  return (
    <div className="text-timeline" ref={rootRef} data-live-log={match.state === "in" ? "1" : "0"}>
      {items.map((item) => {
        const event = match.events.find((row) => item.key.startsWith(`${row.minute}-`) && (row.player ? item.key.includes(row.player) : true) && (item.kind === "milestone" || item.kind === row.type || item.kind === "note"));
        const named = event ? eventHasNamedPlayer(event) : false;
        return item.kind === "milestone" ? (
          <div className={`tl-milestone${item.key === "live" ? " live" : ""}`} key={item.key}>
            <span className="tl-min">{item.minute}</span>
            <p>{item.key === "live" ? "● " : "⏱ "}{item.title}</p>
          </div>
        ) : named && event && onOpenEvent ? (
          <button type="button" className={`tl-row tl-${item.kind}`} key={item.key} onClick={() => onOpenEvent(event)}>
            <div className="tl-rail"><span>{item.minute}</span></div>
            <div className="tl-card">
              <i className="tl-icon" aria-hidden="true">
                {item.kind === "goal" || item.kind === "penalty" || item.kind === "own-goal" ? "⚽" : item.kind === "red" ? "🟥" : item.kind === "yellow" ? "🟨" : item.kind === "sub" ? "⇄" : "•"}
              </i>
              <div>
                {item.teamTag ? <b className="tl-team">[{item.teamTag}] {item.teamName}</b> : null}
                <strong>{item.title}</strong>
                {item.detail ? <p>{item.detail}</p> : null}
              </div>
              {item.score ? <em className="tl-score">{item.score}</em> : null}
            </div>
          </button>
        ) : (
          <article className={`tl-row tl-${item.kind}${named ? "" : " unnamed"}`} key={item.key}>
            <div className="tl-rail"><span>{item.minute}</span></div>
            <div className="tl-card">
              <i className="tl-icon" aria-hidden="true">
                {item.kind === "goal" || item.kind === "penalty" || item.kind === "own-goal" ? "⚽" : item.kind === "red" ? "🟥" : item.kind === "yellow" ? "🟨" : item.kind === "sub" ? "⇄" : "•"}
              </i>
              <div>
                {item.teamTag ? <b className="tl-team">[{item.teamTag}] {item.teamName}</b> : null}
                <strong>{item.title}</strong>
                {item.detail ? <p>{item.detail}</p> : null}
              </div>
              {item.score ? <em className="tl-score">{item.score}</em> : null}
            </div>
          </article>
        );
      })}
    </div>
  );
}

function lineupPoints(players: Array<{ fp?: string; starter: boolean }>, side: "home" | "away"): Array<{ x: number; y: number } | null> {
  const rows = new Map<number, number[]>();
  players.forEach((player, index) => {
    const parsed = player.fp?.match(/(\d+)\s*:\s*(\d+)/);
    if (!player.starter || !parsed) return;
    const row = Number(parsed[1]);
    const list = rows.get(row) || [];
    list.push(index);
    rows.set(row, list);
  });
  const points: Array<{ x: number; y: number } | null> = players.map(() => null);
  const rowIds = [...rows.keys()].sort((a, b) => a - b);
  const maxRow = Math.max(1, ...rowIds);
  for (const [row, indexes] of rows) {
    indexes.sort((a, b) => {
      const col = (index: number) => Number(players[index].fp?.match(/:\s*(\d+)/)?.[1] || 0);
      return col(a) - col(b);
    });
    indexes.forEach((index, order) => {
      const x = ((order + 1) / (indexes.length + 1)) * 100;
      const depth = Math.max(1, row);
      const span = Math.max(1, maxRow - 1);
      const y = side === "home" ? 8 + ((depth - 1) / span) * 38 : 92 - ((depth - 1) / span) * 38;
      points[index] = { x, y };
    });
  }
  return points;
}

function namesClose(a: string, b: string): boolean {
  const fold = (value: string) => value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\u4e00-\u9fff]+/g, "");
  const left = fold(a);
  const right = fold(b);
  if (!left || !right) return false;
  return left === right || left.includes(right) || right.includes(left);
}

function sameListedPlayer(playerName: string, listedName: string): boolean {
  const fold = (value: string) => value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\u4e00-\u9fff]+/g, "");
  const left = fold(playerName);
  const right = fold(listedName);
  if (!left || !right) return false;
  if (left === right) return true;
  const shorter = left.length <= right.length ? left : right;
  const longer = left.length <= right.length ? right : left;
  return shorter.length >= 5 && longer.includes(shorter);
}

function playerIntelNotes(match: MatchDetail, player: LineupPlayer, side: "home" | "away"): { injury: string; scorer: string } {
  const intel = match.intel;
  if (!intel) return { injury: "", scorer: "" };
  const injuries = side === "home" ? intel.home : intel.away;
  const injury = injuries.find((row) => sameListedPlayer(player.name, row.name) || sameListedPlayer(player.name, row.nameZh));
  const teamZh = side === "home" ? match.home.nameZh : match.away.nameZh;
  const team = side === "home" ? match.home.name : match.away.name;
  const scorerIndex = (intel.scorers || []).findIndex((row) => {
    const teamHit = !row.teamZh && !row.team ? true : sameListedPlayer(teamZh, row.teamZh || "") || sameListedPlayer(team, row.team || "") || (row.teamZh || "").includes(teamZh) || teamZh.includes(row.teamZh || "");
    return teamHit && (sameListedPlayer(player.name, row.name) || sameListedPlayer(player.name, row.nameZh));
  });
  const scorer = scorerIndex >= 0 ? intel.scorers[scorerIndex] : null;
  return {
    injury: injury ? `${injury.kind === "suspension" ? "停赛" : injury.kind === "doubtful" ? "存疑" : "伤病"} · ${injury.reason || "原因未公布"}${injury.returnText ? ` · 预计复出 ${injury.returnText}` : ""}` : "",
    scorer: scorer ? `联赛射手榜第 ${scorerIndex + 1} · ${scorer.goals} 球` : "",
  };
}

function playerHit(player: LineupPlayer, event: MatchEvent): boolean {
  const ids = [player.id, player.aid].filter(Boolean);
  if (ids.some((id) => id === event.playerId || id === event.playerOnId || id === event.playerOffId)) return true;
  if (player.jersey && event.jersey && player.jersey === event.jersey && !event.playerOn && !event.playerOff) return true;
  return namesClose(player.name, event.player) || namesClose(player.name, event.playerOn || "") || namesClose(player.name, event.playerOff || "");
}

function teamEvents(events: MatchEvent[], teamId: string): MatchEvent[] {
  return events.filter((event) => !event.teamId || event.teamId === teamId);
}

function playerMarks(player: LineupPlayer, events: MatchEvent[]): string[] {
  const marks: string[] = [];
  for (const event of events) {
    if (!playerHit(player, event)) continue;
    if (event.scoring) marks.push("⚽");
    else if (event.type === "yellow") marks.push("🟨");
    else if (event.type === "red") marks.push("🟥");
    else if (event.type === "sub") marks.push("🔄");
  }
  for (const event of events) {
    if (event.assist && namesClose(player.name, event.assist)) marks.push("🅰️");
  }
  return [...new Set(marks)].slice(0, 5);
}

function playerRole(position: string): string {
  const raw = (position || "").trim();
  if (!raw) return "";
  if (/门将|守门|goalkeeper|\bgk\b|^g$/i.test(raw)) return "门将";
  if (/后卫|defender|\bdf\b|^d$/i.test(raw)) return "后卫";
  if (/中场|midfield|\bmf\b|^m$/i.test(raw)) return "中场";
  if (/前锋|前锋|forward|striker|\bfw\b|^f$/i.test(raw)) return "前锋";
  return raw;
}

function playerEventLines(player: LineupPlayer, events: MatchEvent[]): string[] {
  const lines: string[] = [];
  for (const event of events) {
    if (event.assist && namesClose(player.name, event.assist) && !playerHit(player, event)) {
      lines.push(`${event.minute} 🅰️助攻`);
      continue;
    }
    if (!playerHit(player, event)) continue;
    if (event.type === "sub") {
      if (namesClose(player.name, event.playerOn || "") || (player.id && event.playerOnId === player.id) || (player.aid && event.playerOnId === player.aid)) {
        lines.push(`${event.minute} 上场`);
      } else if (namesClose(player.name, event.playerOff || "") || (player.id && event.playerOffId === player.id) || (player.aid && event.playerOffId === player.aid)) {
        lines.push(`${event.minute} 下场`);
      } else {
        lines.push(`${event.minute} 换人`);
      }
      continue;
    }
    const icon = event.scoring ? "⚽" : event.type === "yellow" ? "🟨" : event.type === "red" ? "🟥" : "";
    const label = event.assist ? `进球（助攻：${playerDisplayName(event.assist)}）` : event.text;
    lines.push(`${event.minute} ${icon}${label}`.trim());
  }
  if (player.subMinute && !lines.some((line) => line.includes(player.subMinute || ""))) {
    lines.push(`${player.subMinute} ${player.starter ? "下场" : "上场"}`);
  }
  return lines;
}

function pitchPlayerName(name: string): string {
  const zh = playerNameZh(name);
  const parts = zh.split("·").filter(Boolean);
  if (zh.replace(/·/g, "").length <= 4) return zh;
  return parts[parts.length - 1] || zh;
}

function PlayerAvatar({ player, side, marks }: { player: LineupPlayer; side: "home" | "away"; marks: string[] }) {
  const gk = /守门|GK|门将/i.test(player.position);
  return (
    <span className={`xi-node ${side}${gk ? " gk" : ""}`}>
      <span className="xi-avatar">
        <PlayerFace player={player} badge="jersey" />
        {marks.length ? <em className="xi-marks">{marks.join("")}</em> : null}
      </span>
      <span className="xi-name truncate" title={playerNameZh(player.name)}>{pitchPlayerName(player.name)}</span>
    </span>
  );
}

function PlayerFace({ player, badge = "letter" }: { player: LineupPlayer; badge?: "jersey" | "letter" }) {
  const [broken, setBroken] = useState(false);
  const letter = (playerNameZh(player.name) || "·").slice(0, 1);
  if (player.photo && !broken) {
    return <img src={player.photo} alt="" onError={() => setBroken(true)} />;
  }
  return <b className="xi-jersey">{badge === "jersey" ? (player.jersey || letter) : letter}</b>;
}

function IntervalBars({ match, momentum }: { match: Match; momentum: ReturnType<typeof buildMomentum> }) {
  const groups = Array.from({ length: 9 }, (_, index) => {
    const start = index * 10;
    const slice = momentum.filter((bucket) => bucket.minute > start && bucket.minute <= start + 10);
    const home = slice.reduce((sum, bucket) => sum + bucket.home, 0);
    const away = slice.reduce((sum, bucket) => sum + bucket.away, 0);
    return { label: `${start + 10}'`, home, away };
  });
  const peak = Math.max(1, ...groups.flatMap((group) => [group.home, group.away]));
  if (!momentum.length) return null;
  return (
    <section className="interval-bars" aria-label="十分钟攻防">
      {groups.map((group) => (
        <div className="interval-col" key={group.label}>
          <i className="home" style={{ height: `${Math.max(4, (group.home / peak) * 42)}px` }} />
          <i className="away" style={{ height: `${Math.max(4, (group.away / peak) * 42)}px` }} />
          <span>{group.label}</span>
        </div>
      ))}
      <p className="derive-note">{match.home.nameZh} / {match.away.nameZh} 每 10 分钟压迫</p>
    </section>
  );
}

function LineupPanel({ match, onOpenPlayer }: { match: MatchDetail; onOpenPlayer: (player: LineupPlayer, side: "home" | "away") => void }) {
  const lineups = match.lineups;
  const openPlayer = (player: LineupPlayer, side: "home" | "away") => {
    if (!player.name) return;
    onOpenPlayer(player, side);
  };
  if (!lineups || (!lineups.home.some((player) => player.starter) && !lineups.away.some((player) => player.starter))) {
    return (
      <div className="lineup-board">
        <SubstitutionTimeline match={match} />
        <p className="empty-detail">阵容未公布</p>
        <LineupAbsences match={match} />
      </div>
    );
  }
  const placed = [...lineups.home, ...lineups.away].some((player) => player.starter && player.fp);
  const bench = (players: LineupPlayer[]) => players.filter((player) => !player.starter && player.position !== "COACH");
  return (
    <div className="lineup-board">
      {placed ? (
        <div className="lineup-pitch" aria-label="首发阵型">
          <i className="box-penalty home" />
          <i className="box-six home" />
          <i className="box-penalty away" />
          <i className="box-six away" />
          <div className="xi-form home"><TeamCrest logo={match.home.logo} name={match.home.nameZh} size={22} />{match.home.nameZh} {lineups.homeFormation}</div>
          <div className="xi-form away"><TeamCrest logo={match.away.logo} name={match.away.nameZh} size={22} />{match.away.nameZh} {lineups.awayFormation}</div>
          {(["home", "away"] as const).map((side) => {
            const starters = lineups[side].filter((player) => player.starter);
            const points = lineupPoints(starters, side);
            return starters.map((player, index) => {
              const point = points[index];
              if (!point) return null;
              return (
                <button
                  type="button"
                  key={`${side}-${player.jersey}-${player.name}`}
                  className="xi-slot"
                  style={{ left: `${point.x}%`, top: `${point.y}%` }}
                  onClick={() => openPlayer(player, side)}
                  aria-label={`${playerNameZh(player.name)} 详情`}
                >
                  <PlayerAvatar player={player} side={side} marks={playerMarks(player, teamEvents(match.events, side === "home" ? match.home.id : match.away.id))} />
                </button>
              );
            });
          })}
        </div>
      ) : null}
      <SubstitutionTimeline match={match} />
      <section className="bench-board">
        <h3>首发名单</h3>
        <div className="bench-grid">
          {([
            [match.home.nameZh, lineups.home.filter((player) => player.starter), match.home.id, "home"],
            [match.away.nameZh, lineups.away.filter((player) => player.starter), match.away.id, "away"],
          ] as const).map(([name, players, teamId, side]) => (
            <div key={`xi-${name}`}>
              <p className="bench-team">{name}</p>
              {players.map((player) => {
                const marks = playerMarks(player, teamEvents(match.events, teamId));
                return (
                  <button type="button" className="bench-row" key={`xi-${player.jersey}-${player.name}`} onClick={() => openPlayer(player, side)}>
                    <span className="bench-avatar"><PlayerFace player={player} badge="letter" /></span>
                    <b>{player.jersey || "—"}</b>
                    <span className="truncate" title={playerNameZh(player.name)}>{playerNameZh(player.name)}{marks.length ? ` ${marks.join("")}` : ""}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </section>
      <section className="bench-board">
        <h3>替补名单</h3>
        <div className="bench-grid">
          {([
            [match.home.nameZh, bench(lineups.home), match.home.id, "home"],
            [match.away.nameZh, bench(lineups.away), match.away.id, "away"],
          ] as const).map(([name, players, teamId, side]) => (
            <div key={name}>
              <p className="bench-team">{name}</p>
              {players.map((player) => {
                const marks = playerMarks(player, teamEvents(match.events, teamId));
                return (
                  <button type="button" className="bench-row" key={`${player.jersey}-${player.name}`} onClick={() => openPlayer(player, side)}>
                    <span className="bench-avatar"><PlayerFace player={player} badge="letter" /></span>
                    <b>{player.jersey || "—"}</b>
                    <span className="truncate" title={playerNameZh(player.name)}>{playerNameZh(player.name)}{marks.length ? ` ${marks.join("")}` : ""}</span>
                    {player.subMinute ? <em>{player.subMinute}</em> : null}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </section>
      <LineupAbsences match={match} />
    </div>
  );
}

function LineupAbsences({ match }: { match: MatchDetail }) {
  const intel = match.intel;
  const home = intel?.home || [];
  const away = intel?.away || [];
  if (intel === undefined) return <p className="empty-detail">正在读取伤停情报…</p>;
  if (!home.length && !away.length) return <p className="empty-detail">暂无伤停情报</p>;
  return (
    <section className="intel-panel lineup-absences">
      <div className="intel-head">
        <h2>伤停名单</h2>
        <p>{match.home.nameZh} {home.length} 人 · {match.away.nameZh} {away.length} 人</p>
      </div>
      <InjuryList title={match.home.nameZh || match.home.name} rows={home} />
      <InjuryList title={match.away.nameZh || match.away.name} rows={away} />
    </section>
  );
}

function PlayerSheet({
  match,
  player,
  side,
  onClose,
}: {
  match: MatchDetail;
  player: LineupPlayer;
  side: "home" | "away";
  onClose: () => void;
}) {
  const lines = playerEventLines(player, teamEvents(match.events, side === "home" ? match.home.id : match.away.id));
  const notes = playerIntelNotes(match, player, side);
  const formation = side === "home" ? match.lineups?.homeFormation : match.lineups?.awayFormation;
  return (
    <div className="player-sheet-mask" onClick={onClose}>
      <div className="player-sheet" role="dialog" aria-label="球员详情" onClick={(event) => event.stopPropagation()}>
        <div className="player-sheet-head">
          <b>球员详情</b>
          <button type="button" onClick={onClose}>关闭</button>
        </div>
        <div className="player-sheet-hero">
          {player.photo ? <img className="player-sheet-photo" src={player.photo} alt="" /> : <span className="player-sheet-photo fallback">{player.jersey || "·"}</span>}
          <div>
            <strong>{playerNameZh(player.name)}{player.captain ? <i className="player-captain">队长</i> : null}</strong>
            {playerNameZh(player.name) !== player.name ? <em>{player.name}</em> : null}
            {[player.jersey ? `${player.jersey} 号` : "", playerRole(player.position), player.starter ? "首发" : "替补", formation || ""].filter(Boolean).length ? (
              <p>{[player.jersey ? `${player.jersey} 号` : "", playerRole(player.position), player.starter ? "首发" : "替补", formation ? `阵型 ${formation}` : ""].filter(Boolean).join(" · ")}</p>
            ) : null}
          </div>
        </div>
        <div className="player-sheet-team">
          <TeamCrest logo={side === "home" ? match.home.logo : match.away.logo} name={side === "home" ? match.home.nameZh : match.away.nameZh} size={22} />
          <span>{side === "home" ? match.home.nameZh : match.away.nameZh}</span>
        </div>
        <div className="player-sheet-events">
          <b>本场事件</b>
          {lines.length ? lines.map((line) => <p key={line}>{line}</p>) : <p className="player-sheet-empty">{match.state === "pre" ? "比赛尚未开始，暂无本场事件" : "本场暂无进球、罚牌或换人"}</p>}
        </div>
        <div className="player-sheet-events">
          <b>伤停与射手榜</b>
          {notes.injury ? <p>{notes.injury}</p> : <p className="player-sheet-empty">暂无该球员伤停情报</p>}
          {notes.scorer ? <p>{notes.scorer}</p> : <p className="player-sheet-empty">该球员未进入本联赛射手榜</p>}
        </div>
      </div>
    </div>
  );
}

function SpeedScan({
  match,
  oddsFormat,
  onOpenEvent,
}: {
  match: Match;
  oddsFormat: OddsFormat;
  onOpenEvent: (event: MatchEvent) => void;
}) {
  const book = match.market;
  const ah = book?.ahLive || book?.ahOpen;
  const ou = book?.ouLive || book?.ouOpen;
  return (
    <section className="speed-scan" aria-label="极速模式">
      <div className="speed-odds">
        <span>让 {ah?.line == null ? "—" : ah.line > 0 ? `+${formatLineNumber(ah.line)}` : ah.line < 0 ? `-${formatLineNumber(ah.line)}` : "0"} {ah ? `${formatOdds(ah.leftEu, oddsFormat)} / ${formatOdds(ah.rightEu, oddsFormat)}` : ""}</span>
        <span>大 {ou?.line == null ? "—" : formatLineNumber(ou.line)} {ou ? `${formatOdds(ou.leftEu, oddsFormat)} / ${formatOdds(ou.rightEu, oddsFormat)}` : ""}</span>
      </div>
      <EventFeed match={match} onOpenEvent={onOpenEvent} />
    </section>
  );
}

function cell(value: number | null | undefined): string {
  return value == null ? "—" : String(value);
}

function lastSix(form: TeamForm | null | undefined): HistoryMatch[] {
  return (form?.matches || []).slice(0, 6);
}

function lastSixStats(form: TeamForm | null | undefined, team: Match["home"]): { played: number; scored: number; conceded: number; over25: number; results: Array<"胜" | "平" | "负"> } | null {
  const rows = lastSix(form);
  if (!rows.length || !form) return null;
  let scored = 0;
  let conceded = 0;
  let counted = 0;
  for (const row of rows) {
    const goals = rowGoalsForTeam(row, team);
    if (!goals) continue;
    scored += goals.scored;
    conceded += goals.conceded;
    counted += 1;
  }
  if (!counted) return null;
  return {
    played: rows.length,
    scored: scored / counted,
    conceded: conceded / counted,
    over25: rows.filter((row) => row.homeScore + row.awayScore > 2.5).length,
    results: rows.flatMap((row) => (row.result === "胜" || row.result === "平" || row.result === "负" ? [row.result] : [])),
  };
}

function sameVenueH2h(row: HistoryMatch, match: Match): boolean {
  return teamWasHome(row, match.home) === true && teamWasHome(row, match.away) === false;
}

function VenueWeatherBar({ match }: { match: Match }) {
  const [line, setLine] = useState(match.venue || "");
  useEffect(() => {
    setLine(match.venue || "");
    if (!match.venue) return;
    let cancelled = false;
    const params = new URLSearchParams({ venue: match.venue });
    if (match.venueCity) params.set("city", match.venueCity);
    safeFetchJson<{ weather?: { venue?: string; temperatureC?: number; weather?: string; windKmh?: number } | null }>(
      `/api/weather?${params.toString()}`,
      { cache: "no-store" },
      "",
    )
      .then((json) => {
        const weather = json.weather;
        if (cancelled || !weather || weather.temperatureC == null || !weather.weather || weather.windKmh == null) return;
        setLine(`${weather.venue || match.venue} · ${weather.temperatureC}°C · ${weather.weather} · 风速 ${weather.windKmh} km/h`);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [match.id, match.venue, match.venueCity]);
  if (!line) return null;
  return <p className="venue-weather-bar">{line}</p>;
}

function WatchAlertDrawer({ matchId }: { matchId: string }) {
  const [open, setOpen] = useState(false);
  const [pref, setPref] = useState<WatchAlertPref>({ nil70: false, lineJump: false, redHaptic: false });
  useEffect(() => {
    setPref(loadMatchWatchAlert(matchId));
    setOpen(false);
  }, [matchId]);
  const toggle = (key: keyof WatchAlertPref) => {
    const next = { ...pref, [key]: !pref[key] };
    setPref(next);
    saveMatchWatchAlert(matchId, next);
    telegramHaptic("selection");
  };
  return (
    <div className="watch-alert-drawer">
      <button type="button" className="watch-alert-toggle" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
        条件提醒{pref.nil70 || pref.lineJump || pref.redHaptic ? " · 已开启" : ""}
      </button>
      {open ? (
        <div className="watch-alert-pop" role="dialog" aria-label="本场条件提醒">
          <button type="button" className={pref.nil70 ? "on" : ""} onClick={() => toggle("nil70")}>70分钟仍 0:0 提醒</button>
          <button type="button" className={pref.lineJump ? "on" : ""} onClick={() => toggle("lineJump")}>让球/大小跳盘提醒</button>
          <button type="button" className={pref.redHaptic ? "on" : ""} onClick={() => toggle("redHaptic")}>红牌强震动提醒</button>
        </div>
      ) : null}
    </div>
  );
}

function scoredRecent(form: TeamForm | null | undefined): HistoryMatch[] {
  return (form?.matches || []).filter((row) => Number.isFinite(row.homeScore) && Number.isFinite(row.awayScore)).slice(0, 6);
}

function recentOuHit(form: TeamForm | null | undefined) {
  const played = scoredRecent(form);
  if (!played.length) return null;
  const over = played.filter((row) => row.homeScore + row.awayScore > 2.5).length;
  const under = played.length - over;
  const pct = (count: number) => Math.round((count / played.length) * 100);
  return { n: played.length, over, under, overPct: pct(over), underPct: pct(under) };
}

function InjuryList({ title, rows }: { title: string; rows: InjuryItem[] }) {
  return (
    <section className="intel-team">
      <h3>{title}</h3>
      {rows.length ? rows.map((row) => (
        <article key={`${title}-${row.name}`} className="intel-player">
          <div className="intel-player-main">
            <strong>{row.nameZh || row.name}</strong>
            {row.nameZh && row.nameZh !== row.name ? <span>{row.name}</span> : null}
          </div>
          <div className="intel-player-meta">
            <span>{row.position || "位置未公布"}</span>
            <span className={row.kind === "suspension" ? "intel-tag ban" : row.kind === "doubtful" ? "intel-tag doubt" : "intel-tag"}>{row.kind === "suspension" ? "停赛" : row.kind === "doubtful" ? "存疑" : "伤病"}</span>
          </div>
          <p>{row.reason}</p>
          <p className="intel-return">{row.returnText ? `预计复出 ${row.returnText}` : "复出时间未公布"}</p>
        </article>
      )) : <p className="intel-empty-side">暂无伤停情报</p>}
    </section>
  );
}

function IntelPanel({ match }: { match: MatchDetail }) {
  const intel = match.intel;
  if (intel === undefined) return <p className="empty-detail">正在读取伤停情报…</p>;
  const home = intel?.home || [];
  const away = intel?.away || [];
  const scorers = intel?.scorers || [];
  const empty = !home.length && !away.length;
  return (
    <div className="intel-panel">
      <div className="intel-head">
        <h2>伤停情报</h2>
        <p>{match.home.nameZh} {home.length} 人 · {match.away.nameZh} {away.length} 人</p>
      </div>
      {empty ? <p className="empty-detail">暂无伤停情报</p> : null}
      <InjuryList title={match.home.nameZh || match.home.name} rows={home} />
      <InjuryList title={match.away.nameZh || match.away.name} rows={away} />
      {scorers.length ? (
        <section className="intel-scorers">
          <h3>联赛射手榜</h3>
          <ol>
            {scorers.map((row, index) => (
              <li key={`${row.name}-${row.team}`}>
                <span className="intel-rank">{index + 1}</span>
                <span className="intel-scorer-name">
                  <strong>{row.nameZh || row.name}</strong>
                  <em>{row.teamZh || row.team}</em>
                </span>
                <b>{row.goals}</b>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}


function PanluTeamRow({ team }: { team: PanluTeamSummary }) {
  return (
    <div className="panlu-team">
      <div className="panlu-team-head">
        <strong>{team.nameZh}</strong>
        <span className="panlu-rates">
          {team.ahWinRate != null ? <em>赢盘率 <b>{team.ahWinRate}%</b></em> : null}
          {team.ouOverRate != null ? <em>大球率 <b>{team.ouOverRate}%</b></em> : null}
        </span>
      </div>
      {team.ahChips.length > 0 ? (
        <div className="panlu-row">
          <span className="panlu-label">让球</span>
          <div className="panlu-chips" aria-label={`${team.nameZh}近10场让球盘路`}>
            {team.ahChips.map((chip, idx) => (
              <span key={idx} className={`panlu-chip ${chip === "赢" ? "win" : chip === "输" ? "loss" : "push"}`}>{chip}</span>
            ))}
          </div>
          <span className="panlu-tally">{team.ahWin}赢{team.ahPush}走{team.ahLoss}输</span>
        </div>
      ) : null}
      {team.ouChips.length > 0 ? (
        <div className="panlu-row">
          <span className="panlu-label">大小</span>
          <div className="panlu-chips" aria-label={`${team.nameZh}近10场大小球盘路`}>
            {team.ouChips.map((chip, idx) => (
              <span key={idx} className={`panlu-chip ${chip === "大" ? "over" : chip === "小" ? "under" : "push"}`}>{chip}</span>
            ))}
          </div>
          <span className="panlu-tally">{team.ouOver}大{team.ouPush}走{team.ouUnder}小</span>
        </div>
      ) : null}
    </div>
  );
}

function PanluSection({ match }: { match: Match }) {
  const [data, setData] = useState<PanluPayload | null>(null);
  const isFootball = !match.sport || match.sport === "football";
  const [loading, setLoading] = useState(isFootball);

  useEffect(() => {
    if (!isFootball) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams({ matchId: match.id });
    if (match.betsEventId) params.set("betsEventId", match.betsEventId);
    if (match.home.id) params.set("homeId", match.home.id);
    if (match.home.name) params.set("homeName", match.home.name);
    if (match.home.nameZh) params.set("homeNameZh", match.home.nameZh);
    if (match.away.id) params.set("awayId", match.away.id);
    if (match.away.name) params.set("awayName", match.away.name);
    if (match.away.nameZh) params.set("awayNameZh", match.away.nameZh);

    fetch(`/api/panlu?${params.toString()}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json: PanluPayload | null) => {
        if (!cancelled) {
          setData(json);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setData(null);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [match.id, match.sport, match.betsEventId, match.home.id, match.home.name, match.home.nameZh, match.away.id, match.away.name, match.away.nameZh]);

  if (!isFootball) return null;
  const hasAny = Boolean(data?.home || data?.away);

  return (
    <section className="panlu-section" aria-label="近10场盘路">
      <div className="analysis-head">
        <h3>盘路</h3>
        {data?.source ? <span className="panlu-source">赔率来源：{data.source}</span> : null}
      </div>
      {loading ? (
        <p className="empty-detail">加载中</p>
      ) : hasAny ? (
        <div className="panlu-card">
          {data?.home ? <PanluTeamRow team={data.home} /> : null}
          {data?.away ? <PanluTeamRow team={data.away} /> : null}
        </div>
      ) : (
        <p className="empty-detail">暂无数据</p>
      )}
    </section>
  );
}

function AnalysisPanel({ match, analysis, pending = false }: { match: Match; analysis?: MatchAnalysis | null; pending?: boolean }) {
  const halves = match.stats?.halves;
  const hasHalves = Boolean(halves?.first || halves?.second);
  const [period, setPeriod] = useState<"full" | "first" | "second">("full");
  const [h2hScope, setH2hScope] = useState<"all" | "venue">("all");
  if (pending || analysis === undefined) return <p className="empty-detail">加载中</p>;
  const statsMatch = period === "full" || !hasHalves
    ? match
    : { ...match, stats: (period === "first" ? halves?.first : halves?.second) || match.stats };
  const stats = liveStatRows(statsMatch);
  const homeSix = lastSixStats(analysis?.formHome, match.home);
  const awaySix = lastSixStats(analysis?.formAway, match.away);
  const ouHome = recentOuHit(analysis?.formHome);
  const ouAway = recentOuHit(analysis?.formAway);
  const h2hRows = (analysis?.h2h || []).filter((row) => h2hScope === "all" || sameVenueH2h(row, match));
  const h2hSummary = summarizeVisibleH2h(h2hRows, match);
  return (
    <div className="analysis-board">
      <ConfidenceStrip match={match} />
      <div className="analysis-crests">
        <span><TeamCrest logo={match.home.logo} name={match.home.nameZh} size={40} /><b>{match.home.nameZh}</b></span>
        <span><TeamCrest logo={match.away.logo} name={match.away.nameZh} size={40} /><b>{match.away.nameZh}</b></span>
      </div>
      <section className="last6-board" aria-label="近6场战绩">
        <h3>近6场战绩</h3>
        {homeSix || awaySix ? (
          <div className="last6-grid">
            <LastSixSide name={match.home.nameZh} stats={homeSix} />
            <LastSixSide name={match.away.nameZh} stats={awaySix} />
          </div>
        ) : (
          <p className="empty-detail">暂无数据</p>
        )}
      </section>
      <section>
        <h3>联赛积分排名对比</h3>
        {analysis?.standings ? (
          <StandingsCompare home={analysis.standings.home} away={analysis.standings.away} />
        ) : (
          <p className="empty-detail">暂无联赛积分</p>
        )}
      </section>

      <section>
        <h3>近期战绩</h3>
        {analysis?.formHome || analysis?.formAway ? (
          <>
            <FormBoard home={match.home} away={match.away} homeForm={analysis?.formHome || null} awayForm={analysis?.formAway || null} />
            {ouHome || ouAway ? (
              <div className="ou-hit">
                {ouHome ? <p><b>{match.home.nameZh}</b> 近{ouHome.n}场大球 {ouHome.over}/{ouHome.n} ({ouHome.overPct}%) · 小球 {ouHome.under}/{ouHome.n} ({ouHome.underPct}%)</p> : null}
                {ouAway ? <p><b>{match.away.nameZh}</b> 近{ouAway.n}场大球 {ouAway.over}/{ouAway.n} ({ouAway.overPct}%) · 小球 {ouAway.under}/{ouAway.n} ({ouAway.underPct}%)</p> : null}
              </div>
            ) : null}
          </>
        ) : (
          <p className="empty-detail">暂无数据</p>
        )}
      </section>

      <section>
        <h3>进球走势</h3>
        <CrownTrend home={analysis?.formHome || null} away={analysis?.formAway || null} h2h={analysis?.h2h || []} />
      </section>

      <PanluSection match={match} />
      <section>
        <h3>历史交锋</h3>
        <div className="h2h-scope" role="group" aria-label="交锋范围">
          <button type="button" className={h2hScope === "all" ? "on" : ""} onClick={() => setH2hScope("all")}>全部</button>
          <button type="button" className={h2hScope === "venue" ? "on" : ""} onClick={() => setH2hScope("venue")}>同主客</button>
        </div>
        {h2hRows.length && h2hSummary ? (
          <H2hCard match={match} rows={h2hRows} summary={h2hSummary} />
        ) : (
          <p className="empty-detail">暂无数据</p>
        )}
      </section>

      <section>
        <h3>本场实况数据对比</h3>
        {hasHalves ? (
          <div className="stat-period">
            {([
              ["full", "全场"],
              ["first", "上半场"],
              ["second", "下半场"],
            ] as const).map(([id, label]) => (
              <button key={id} type="button" className={period === id ? "on" : ""} onClick={() => setPeriod(id)}>{label}</button>
            ))}
          </div>
        ) : null}
        {stats.length ? (
          <table className="analysis-table">
            <thead>
              <tr>
                <th>{match.home.nameZh}</th>
                <th>项目</th>
                <th>{match.away.nameZh}</th>
              </tr>
            </thead>
            <tbody>
              {stats.map((row) => (
                <tr key={row.label}>
                  <td>{row.home}</td>
                  <td>{row.label}</td>
                  <td>{row.away}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="empty-detail">{match.state === "pre" ? "比赛尚未开始，暂无本场实况数据" : "暂无实时技术统计"}</p>
        )}
      </section>
    </div>
  );
}

function goalDiff(row: { goalsFor: number | null; goalsAgainst: number | null }): string {
  if (row.goalsFor == null || row.goalsAgainst == null) return "—";
  const diff = row.goalsFor - row.goalsAgainst;
  return diff > 0 ? `+${diff}` : String(diff);
}

function StandingsCompare({
  home,
  away,
}: {
  home: NonNullable<MatchAnalysis["standings"]>["home"];
  away: NonNullable<MatchAnalysis["standings"]>["away"];
}) {
  const rows = [
    ["排名", cell(home.rank), cell(away.rank)],
    ["积分", cell(home.points), cell(away.points)],
    ["进/失", home.goalsFor == null && home.goalsAgainst == null ? "—" : `${cell(home.goalsFor)}/${cell(home.goalsAgainst)}`, away.goalsFor == null && away.goalsAgainst == null ? "—" : `${cell(away.goalsFor)}/${cell(away.goalsAgainst)}`],
    ["净胜", goalDiff(home), goalDiff(away)],
  ];
  return (
    <div className="standings-compare">
      <div className="standings-compare-head">
        <b>{home.nameZh}</b>
        <span>对比</span>
        <b>{away.nameZh}</b>
      </div>
      {rows.map(([label, left, right]) => (
        <div className="standings-compare-row" key={label}>
          <strong>{left}</strong>
          <em>{label}</em>
          <strong>{right}</strong>
        </div>
      ))}
    </div>
  );
}

function LastSixSide({
  name,
  stats,
}: {
  name: string;
  stats: { played: number; scored: number; conceded: number; over25: number; results: Array<"胜" | "平" | "负"> } | null;
}) {
  if (!stats) return <div className="last6-side"><strong>{name}</strong><p className="empty-detail">暂无数据</p></div>;
  const rate = Math.round((stats.over25 / stats.played) * 100);
  return (
    <div className="last6-side">
      <strong>{name}</strong>
      <span className="form-capsules">
        {stats.results.map((result, index) => <i key={`${name}-${result}-${index}`} className={`pill ${result === "胜" ? "w" : result === "平" ? "d" : "l"}`}>{result}</i>)}
      </span>
      <p>近{stats.played}场 进 {stats.scored.toFixed(1)} · 失 {stats.conceded.toFixed(1)}</p>
      <div className="over25-bar" aria-label={`${name} 大2.5球率 ${rate}%`}>
        <i style={{ width: `${rate}%` }} />
      </div>
      <em>大2.5 {stats.over25}/{stats.played} · {rate}%</em>
    </div>
  );
}

function summarizeVisibleH2h(rows: HistoryMatch[], match: Match): MatchAnalysis["h2hSummary"] {
  return summarizeH2hByIdentity(rows, match);
}

function h2hBadge(row: HistoryMatch, match: Match): "胜" | "平" | "负" | null {
  return h2hResultForHome(row, match);
}

function HistoryLine({ row, mark }: { row: HistoryMatch; mark?: string }) {
  return (
    <p className="history-line">
      <span>{row.date.slice(5) || row.date}</span>
      <span>{mark || row.competition}</span>
      <b>{row.homeZh} {row.homeScore}-{row.awayScore} {row.awayZh}</b>
    </p>
  );
}

function rateText(hits: number, total: number): string {
  if (!total) return "暂无样本";
  return `${hits}/${total} 场 · ${Math.round((hits / total) * 100)}%`;
}

function matchRates(rows: HistoryMatch[]): { played: number; over25: number; btts: number; htPlayed: number; htGoals: number } {
  let over25 = 0;
  let btts = 0;
  let htPlayed = 0;
  let htGoals = 0;
  for (const row of rows) {
    if (row.homeScore + row.awayScore > 2.5) over25 += 1;
    if (row.homeScore > 0 && row.awayScore > 0) btts += 1;
    if (row.htHome != null && row.htAway != null) {
      htPlayed += 1;
      if (row.htHome + row.htAway > 0) htGoals += 1;
    }
  }
  return { played: rows.length, over25, btts, htPlayed, htGoals };
}

function uniqueRows(rows: HistoryMatch[]): HistoryMatch[] {
  const seen = new Set<string>();
  const out: HistoryMatch[] = [];
  for (const row of rows) {
    const key = `${row.date}:${row.homeZh}:${row.awayZh}:${row.homeScore}-${row.awayScore}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}


function H2hCard({
  match,
  rows,
  summary,
}: {
  match: Match;
  rows: HistoryMatch[];
  summary: NonNullable<MatchAnalysis["h2hSummary"]>;
}) {
  const total = Math.max(1, summary.homeWins + summary.draws + summary.awayWins);
  const played = summary.played || rows.length;
  const pct = (count: number) => Math.round((count / total) * 100);
  return (
    <div className="h2h-card">
      <div className="h2h-share" aria-label={`${match.home.nameZh} 主胜平客胜比例`}>
        <span className="home">主胜 {summary.homeWins}场<br />{pct(summary.homeWins)}%</span>
        <span className="draw">平 {summary.draws}场<br />{pct(summary.draws)}%</span>
        <span className="away">客胜 {summary.awayWins}场<br />{pct(summary.awayWins)}%</span>
      </div>
      <div className="h2h-bar" aria-label={`${match.home.nameZh} 主胜平客胜比例条`}>
        <i className="home" style={{ width: `${(summary.homeWins / total) * 100}%` }} />
        <i className="draw" style={{ width: `${(summary.draws / total) * 100}%` }} />
        <i className="away" style={{ width: `${(summary.awayWins / total) * 100}%` }} />
      </div>
      <span className="form-dots" aria-label="历史交锋胜平负">
        {rows.slice(0, 10).map((row, index) => {
          const badge = h2hBadge(row, match);
          if (!badge) return null;
          return <i key={`h2h-dot-${row.date}-${index}`} className={`form-dot ${badge === "胜" ? "w" : badge === "平" ? "d" : "l"}`} title={badge}>{badge}</i>;
        })}
      </span>
      <div className="form-spark" aria-label={`历史交锋近${Math.min(10, rows.length)}场进失球`}>
        {rows.slice(0, 10).map((row, index) => {
          const goals = rowGoalsForTeam(row, match.home);
          const scored = goals?.scored ?? row.homeScore;
          const conceded = goals?.conceded ?? row.awayScore;
          const peak = Math.max(scored, conceded, 1);
          const badge = h2hBadge(row, match);
          return (
            <span className="form-spark-col" key={`h2h-spark-${row.date}-${index}`}>
              {badge ? <i className={`pill ${badge === "胜" ? "w" : badge === "平" ? "d" : "l"}`}>{badge}</i> : null}
              <span className="form-spark-bars">
                <b className="for" style={{ height: `${(scored / peak) * 100}%` }} title={`进 ${scored}`} />
                <b className="against" style={{ height: `${(conceded / peak) * 100}%` }} title={`失 ${conceded}`} />
              </span>
              <em>{scored}-{conceded}</em>
            </span>
          );
        })}
      </div>
      <div className="h2h-metrics">
        <span><b>{rows.reduce((sum, row) => sum + row.homeScore + row.awayScore, 0)}</b>总进球</span>
        <span><b>{summary.avgGoals}</b>场均进球</span>
        <span><b>{rateText(summary.btts ?? Math.round((summary.bttsRate / 100) * played), played)}</b>双方进球率</span>
      </div>
      <p className="analysis-summary">大2.5球率 {rateText(summary.over25 ?? Math.round((summary.over25Rate / 100) * played), played)}</p>
      {summary.htPlayed ? <p className="analysis-summary">半场有球率 {rateText(summary.htGoals, summary.htPlayed)}</p> : null}
      <div className="h2h-timeline">
        {rows.map((row) => {
          const badge = h2hBadge(row, match);
          return (
            <p className="h2h-row" key={`${row.date}-${row.homeZh}-${row.awayZh}-${row.homeScore}-${row.awayScore}`}>
              <span className="h2h-date">{row.date || "日期待定"}</span>
              <span className="h2h-league">{row.competition || "近期赛事"}</span>
              <b>{row.homeZh} {row.homeScore}-{row.awayScore} {row.awayZh}</b>
              {badge ? <i className={`pill ${badge === "胜" ? "w" : badge === "平" ? "d" : "l"}`}>{badge}</i> : null}
            </p>
          );
        })}
      </div>
    </div>
  );
}

function formGoals(form: TeamForm, team: Match["home"], limit = form.matches.length): { scored: number; conceded: number; wins: number; played: number } {
  const rows = form.matches.slice(0, limit);
  return rows.reduce((acc, row, index) => {
    const goals = rowGoalsForTeam(row, team);
    if (!goals) return acc;
    const result = row.result || form.results[index] || (goals.scored > goals.conceded ? "胜" : goals.scored < goals.conceded ? "负" : "平");
    return {
      scored: acc.scored + goals.scored,
      conceded: acc.conceded + goals.conceded,
      wins: acc.wins + (result === "胜" ? 1 : 0),
      played: acc.played + 1,
    };
  }, { scored: 0, conceded: 0, wins: 0, played: 0 });
}

function formWindowText(form: TeamForm, team: Match["home"], limit: number): string {
  const stats = formGoals(form, team, limit);
  if (!stats.played) return `近${limit}场 暂无数据`;
  return `近${stats.played}场 胜率 ${Math.round((stats.wins / stats.played) * 100)}% · 场均进 ${(stats.scored / stats.played).toFixed(1)} · 失 ${(stats.conceded / stats.played).toFixed(1)}`;
}

function FormSide({ title, form, team }: { title: string; form: TeamForm | null; team: Match["home"] }) {
  if (!form?.matches.length) return <div className="form-side"><strong>{title}</strong><p className="empty-detail">暂无数据</p></div>;
  const played = form.matches.length;
  return (
    <div className="form-side">
      <strong>{title}</strong>
      <span className="form-dots" aria-label={`${title} 近${Math.min(10, played)}场胜平负`}>
        {form.matches.slice(0, 10).map((row, index) => {
          const result = row.result || form.results[index] || "";
          if (!result) return null;
          return <i key={`${title}-dot-${row.date}-${index}`} className={`form-dot ${result === "胜" ? "w" : result === "平" ? "d" : "l"}`} title={result}>{result}</i>;
        })}
      </span>
      {form.matches.length ? (
        <div className="form-spark" aria-label={`${title} 近${Math.min(10, form.matches.length)}场进失球`}>
          {form.matches.slice(0, 10).map((row, index) => {
            const goals = rowGoalsForTeam(row, team);
            if (!goals) return null;
            const scored = goals.scored;
            const conceded = goals.conceded;
            const peak = Math.max(scored, conceded, 1);
            const result = row.result || (scored > conceded ? "胜" : scored < conceded ? "负" : "平");
            return (
              <span className="form-spark-col" key={`${title}-${row.date}-${index}`}>
                <i className={`pill ${result === "胜" ? "w" : result === "平" ? "d" : "l"}`}>{result}</i>
                <span className="form-spark-bars">
                  <b className="for" style={{ height: `${(scored / peak) * 100}%` }} title={`进 ${scored}`} />
                  <b className="against" style={{ height: `${(conceded / peak) * 100}%` }} title={`失 ${conceded}`} />
                </span>
                <em>{scored}-{conceded}</em>
              </span>
            );
          })}
        </div>
      ) : null}
      <p className="analysis-summary">{formWindowText(form, team, 5)}</p>
      <p className="analysis-summary">{formWindowText(form, team, 10)}</p>
      <VenueSplit form={form} team={team} />
    </div>
  );
}

function venueStats(form: TeamForm, team: Match["home"], homeVenue: boolean): { played: number; wins: number; draws: number; losses: number; scored: number; conceded: number } | null {
  const rows = form.matches.filter((row) => {
    const isHome = teamWasHome(row, team);
    if (isHome == null) return false;
    return homeVenue ? isHome : !isHome;
  });
  if (!rows.length) return null;
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let scored = 0;
  let conceded = 0;
  for (const row of rows) {
    const goals = rowGoalsForTeam(row, team);
    if (!goals) continue;
    scored += goals.scored;
    conceded += goals.conceded;
    const result = row.result || (goals.scored > goals.conceded ? "胜" : goals.scored < goals.conceded ? "负" : "平");
    if (result === "胜") wins += 1;
    else if (result === "负") losses += 1;
    else draws += 1;
  }
  return { played: rows.length, wins, draws, losses, scored, conceded };
}

function VenueSplit({ form, team }: { form: TeamForm; team: Match["home"] }) {
  const home = venueStats(form, team, true);
  const away = venueStats(form, team, false);
  if (!home && !away) return null;
  const line = (label: string, stats: { played: number; wins: number; draws: number; losses: number; scored: number; conceded: number } | null) => (
    stats ? <p className="analysis-summary">{label} {stats.played}场 {stats.wins}胜{stats.draws}平{stats.losses}负 · 进{stats.scored}失{stats.conceded}</p> : <p className="analysis-summary">{label} 暂无数据</p>
  );
  return (
    <div className="venue-split">
      {line("主场", home)}
      {line("客场", away)}
    </div>
  );
}

function CompareBar({ label, home, away, homeText, awayText }: { label: string; home: number; away: number; homeText: string; awayText: string }) {
  const max = Math.max(home, away, 0.1);
  return (
    <div className="compare-bar">
      <span>{homeText}</span>
      <div>
        <em>{label}</em>
        <i><b className="home" style={{ width: `${(home / max) * 100}%` }} /></i>
        <i><b className="away" style={{ width: `${(away / max) * 100}%` }} /></i>
      </div>
      <span>{awayText}</span>
    </div>
  );
}

function FormBoard({ home, away, homeForm, awayForm }: { home: Match["home"]; away: Match["away"]; homeForm: TeamForm | null; awayForm: TeamForm | null }) {
  const homeGoals = homeForm ? formGoals(homeForm, home) : null;
  const awayGoals = awayForm ? formGoals(awayForm, away) : null;
  const homePlayed = homeForm?.matches.length || 0;
  const awayPlayed = awayForm?.matches.length || 0;
  return (
    <div className="form-board">
      <div className="form-compare">
        <FormSide title={home.nameZh} form={homeForm} team={home} />
        <FormSide title={away.nameZh} form={awayForm} team={away} />
      </div>
      {homePlayed || awayPlayed ? (
        <div className="compare-stack">
          <CompareBar
            label="胜率"
            home={homePlayed ? (homeForm?.wins || 0) / homePlayed : 0}
            away={awayPlayed ? (awayForm?.wins || 0) / awayPlayed : 0}
            homeText={homePlayed ? `${Math.round(((homeForm?.wins || 0) / homePlayed) * 100)}%` : "—"}
            awayText={awayPlayed ? `${Math.round(((awayForm?.wins || 0) / awayPlayed) * 100)}%` : "—"}
          />
          <CompareBar
            label="场均进球"
            home={homePlayed && homeGoals ? homeGoals.scored / homePlayed : 0}
            away={awayPlayed && awayGoals ? awayGoals.scored / awayPlayed : 0}
            homeText={homePlayed && homeGoals ? (homeGoals.scored / homePlayed).toFixed(1) : "—"}
            awayText={awayPlayed && awayGoals ? (awayGoals.scored / awayPlayed).toFixed(1) : "—"}
          />
          <CompareBar
            label="场均失球"
            home={homePlayed && homeGoals ? homeGoals.conceded / homePlayed : 0}
            away={awayPlayed && awayGoals ? awayGoals.conceded / awayPlayed : 0}
            homeText={homePlayed && homeGoals ? (homeGoals.conceded / homePlayed).toFixed(1) : "—"}
            awayText={awayPlayed && awayGoals ? (awayGoals.conceded / awayPlayed).toFixed(1) : "—"}
          />
        </div>
      ) : null}
    </div>
  );
}

function CrownTrend({ home, away, h2h }: { home: TeamForm | null; away: TeamForm | null; h2h: HistoryMatch[] }) {
  const rows = uniqueRows([...(home?.matches || []), ...(away?.matches || []), ...h2h]);
  if (!rows.length) return <p className="empty-detail">暂无足够的真实近期或交锋样本</p>;
  const rates = matchRates(rows);
  const oddsRows = rows.filter((row) => row.handicap != null || row.overUnder != null);
  return (
    <div className="crown-trend">
      <p className="analysis-summary">按真实近期与交锋比分统计，样本 {rates.played} 场</p>
      <div className="h2h-metrics">
        <span><b>{rateText(rates.over25, rates.played)}</b>大2.5球率</span>
        <span><b>{rateText(rates.btts, rates.played)}</b>双方进球率</span>
        <span><b>{rates.htPlayed ? rateText(rates.htGoals, rates.htPlayed) : "暂无半场比分"}</b>半场有球率</span>
      </div>
      {oddsRows.length ? (
        <div className="odds-trend" aria-label="真实盘口走势">
          <p className="analysis-summary">大小球 / 让球走势 · 真实盘口 {oddsRows.length} 场</p>
          {oddsRows.slice(0, 8).map((row) => (
            <p className="history-line" key={`odds-${row.date}-${row.homeZh}-${row.awayZh}`}>
              <span>{row.date.slice(5) || row.date}</span>
              <span>{row.competition}</span>
              <b>{row.handicap != null ? `让球 ${row.handicap}` : ""}{row.handicap != null && row.overUnder != null ? " · " : ""}{row.overUnder != null ? `大小 ${row.overUnder}` : ""}</b>
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function liveStatRows(match: Match): Array<{ label: string; home: string; away: string }> {
  const rows: Array<{ label: string; home: string; away: string }> = [];
  const pushPair = (label: string, pair: [number | null, number | null] | undefined, suffix = "") => {
    if (!pair || (pair[0] == null && pair[1] == null)) return;
    rows.push({
      label,
      home: pair[0] == null ? "—" : `${pair[0]}${suffix}`,
      away: pair[1] == null ? "—" : `${pair[1]}${suffix}`,
    });
  };
  pushPair("射门", match.stats?.shots);
  pushPair("射正", match.stats?.shotsOnTarget);
  pushPair("控球", match.stats?.possession, "%");
  const corners: [number | null, number | null] = [
    match.stats?.corners[0] ?? match.corners?.home ?? match.home.corners,
    match.stats?.corners[1] ?? match.corners?.away ?? match.away.corners,
  ];
  pushPair("角球", corners);
  pushPair("犯规", match.stats?.fouls);
  const yellowHome = match.yellowCards?.home ?? match.home.yellow;
  const yellowAway = match.yellowCards?.away ?? match.away.yellow;
  const redHome = match.redCards?.home ?? match.home.red;
  const redAway = match.redCards?.away ?? match.away.red;
  if (match.state !== "pre" && (match.yellowCards || yellowHome || yellowAway)) rows.push({ label: "黄牌", home: String(yellowHome), away: String(yellowAway) });
  if (match.state !== "pre" && (match.redCards || redHome || redAway)) rows.push({ label: "红牌", home: String(redHome), away: String(redAway) });
  return rows;
}

function OddsPanel({
  match,
  crown,
  oddsFormat,
  onSaveCrown,
  onLog,
}: {
  match: Match;
  crown?: CrownTrack;
  oddsFormat: OddsFormat;
  onSaveCrown: (track: CrownTrack) => void;
  onLog: (entry: WatchEntry) => void;
}) {
  const [ahLine, setAhLine] = useState(crown?.ahLine || "平/半");
  const [ahHome, setAhHome] = useState(crown?.ahHomeOdds || "0.90");
  const [ahAway, setAhAway] = useState(crown?.ahAwayOdds || "0.94");
  const [ouLine, setOuLine] = useState(crown?.ouLine || "大2.5/3");
  const [ouOver, setOuOver] = useState(crown?.ouOverOdds || "0.88");
  const [ouUnder, setOuUnder] = useState(crown?.ouUnderOdds || "0.96");
  const [initialAh, setInitialAh] = useState(crown?.initialAhLine || "");
  const [initialOu, setInitialOu] = useState(crown?.initialOuLine || "");
  const [market, setMarket] = useState("小3/3.5");
  const homeScore = match.home.score ?? 0;
  const awayScore = match.away.score ?? 0;
  const homeHandicap = (() => {
    const parsed = parseCrownLine(ahLine);
    if (!parsed || parsed.market !== "ah") return null;
    if (ahLine.startsWith("受") || ahLine.startsWith("+")) return Math.abs(parsed.value);
    if (parsed.value === 0) return 0;
    return -Math.abs(parsed.value);
  })();
  const ouParsed = parseCrownLine(ouLine.startsWith("大") || ouLine.startsWith("小") ? ouLine : `大${ouLine}`);
  const ahSettle = homeHandicap == null || match.state === "pre" ? null : settleHandicap(homeHandicap, homeScore, awayScore, "home");
  const ouSettle = ouParsed && match.state !== "pre" ? settleOverUnder(ouParsed.value, homeScore, awayScore, ouLine.startsWith("小") ? "under" : "over") : null;
  const eu = parseOddsInput(ahHome, oddsFormat);
  const table = eu ? convertOddsTable(eu) : null;

  return (
    <div className="detail-panel">
      <h3>皇冠盘口与换算</h3>
      <p className="muted">记录初盘与即时盘。四分之一盘会拆成半赢、半输或走水。水位按当前盘口格式换算。</p>
      <div className="grid2">
        <div className="field"><label>初盘让球</label><input value={initialAh} onChange={(e) => setInitialAh(e.target.value)} placeholder="半球" /></div>
        <div className="field"><label>即时让球</label><input value={ahLine} onChange={(e) => setAhLine(e.target.value)} placeholder="平/半" /></div>
        <div className="field"><label>主队水位</label><input value={ahHome} onChange={(e) => setAhHome(e.target.value)} /></div>
        <div className="field"><label>客队水位</label><input value={ahAway} onChange={(e) => setAhAway(e.target.value)} /></div>
        <div className="field"><label>初盘大小</label><input value={initialOu} onChange={(e) => setInitialOu(e.target.value)} placeholder="大2.5" /></div>
        <div className="field"><label>即时大小</label><input value={ouLine} onChange={(e) => setOuLine(e.target.value)} placeholder="小3/3.5" /></div>
        <div className="field"><label>大球水位</label><input value={ouOver} onChange={(e) => setOuOver(e.target.value)} /></div>
        <div className="field"><label>小球水位</label><input value={ouUnder} onChange={(e) => setOuUnder(e.target.value)} /></div>
      </div>
      {table && <p>主队水位换算：港 {table.hk} · 马 {table.my} · 欧 {table.eu} · 隐含概率 {table.implied}</p>}
      {ahSettle && <p>若按当前比分结算主队让球：<b>{resultLabel(ahSettle.result)}</b>（{ahSettle.parts.join(" / ")}）</p>}
      {ouSettle && <p>若按当前比分结算大小：<b>{resultLabel(ouSettle.result)}</b>（{ouSettle.parts.join(" / ")}）</p>}
      <button className="primary" onClick={() => onSaveCrown({
        matchId: match.id,
        ahLine,
        ahHomeOdds: ahHome,
        ahAwayOdds: ahAway,
        ouLine,
        ouOverOdds: ouOver,
        ouUnderOdds: ouUnder,
        initialAhLine: initialAh,
        initialOuLine: initialOu,
        updatedAt: new Date().toISOString(),
      })}>保存本场皇冠盘口</button>
      <div className="field"><label>记入盯盘</label><input value={market} onChange={(e) => setMarket(e.target.value)} /></div>
      <button className="primary" onClick={() => onLog({
        id: `${Date.now()}`,
        matchId: match.id,
        matchLabel: `${match.home.nameZh} vs ${match.away.nameZh}`,
        market,
        odds: ahHome,
        stake: "1",
        result: "pending",
        note: "",
        createdAt: new Date().toISOString(),
      })}>加入盯盘记录</button>
    </div>
  );
}

function AlertPanel({
  match,
  alerts,
  onSaveAlerts,
}: {
  match: Match;
  alerts: AlertRule[];
  onSaveAlerts: (alerts: AlertRule[]) => void;
}) {
  const [goalAlert, setGoalAlert] = useState(alerts.some((alert) => alert.goal));
  const [htAlert, setHtAlert] = useState(alerts.some((alert) => alert.halfTime));
  const [minFrom, setMinFrom] = useState("15");
  const [minTo, setMinTo] = useState("20");
  return (
    <div className="detail-panel">
      <h3>滚球盯盘提醒</h3>
      <label className="field"><span><input type="checkbox" checked={goalAlert} onChange={(e) => setGoalAlert(e.target.checked)} /> 进球提醒</span></label>
      <label className="field"><span><input type="checkbox" checked={htAlert} onChange={(e) => setHtAlert(e.target.checked)} /> 半场提醒</span></label>
      <div className="grid2">
        <div className="field"><label>分钟从</label><input value={minFrom} onChange={(e) => setMinFrom(e.target.value)} /></div>
        <div className="field"><label>分钟到</label><input value={minTo} onChange={(e) => setMinTo(e.target.value)} /></div>
      </div>
      <p className="muted">例如 15–20 分钟仍 0–0。保存后，比分刷新时自动检查。</p>
      <button className="primary" onClick={() => onSaveAlerts([{
        id: `${match.id}-rule`,
        matchId: match.id,
        goal: goalAlert,
        halfTime: htAlert,
        minuteFrom: Number(minFrom),
        minuteTo: Number(minTo),
        scoreHome: 0,
        scoreAway: 0,
        enabled: true,
      }])}>保存提醒</button>
    </div>
  );
}
