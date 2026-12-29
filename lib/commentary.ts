import { localizeEventLine } from "./event-zh";
import { eventHasNamedPlayer, eventSideOf, unnamedEventAction } from "./finish";
import { parseFootballMinute } from "./football-clock";
import { minuteValue } from "./match-visual";
import { playerDisplayName } from "./player-zh";
import type { Match, MatchEvent } from "./types";

export interface TimelineItem {
  key: string;
  kind: "goal" | "penalty" | "own-goal" | "yellow" | "red" | "sub" | "milestone" | "note";
  minute: string;
  teamName: string;
  teamTag: "主" | "客" | "";
  title: string;
  detail: string;
  score: string;
  home: boolean;
}

function sideOf(match: Match, event: MatchEvent): { name: string; tag: "主" | "客" | ""; home: boolean | null } {
  const side = eventSideOf(event, match.home.id, match.away.id);
  if (side === "away") return { name: match.away.nameZh, tag: "客", home: false };
  if (side === "home") return { name: match.home.nameZh, tag: "主", home: true };
  return { name: "双方", tag: "", home: null };
}

function scoringSide(match: Match, event: MatchEvent): "home" | "away" | null {
  if (!(event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal")) return null;
  const side = sideOf(match, event);
  if (side.home == null) return null;
  const home = side.home;
  if (event.type === "own-goal") return home ? "away" : "home";
  return home ? "home" : "away";
}

export function runningScores(match: Match): Array<{ event: MatchEvent; home: number; away: number }> {
  const ordered = [...match.events].sort((a, b) => chronoMinute(a.minute) - chronoMinute(b.minute));
  let home = 0;
  let away = 0;
  return ordered.map((event) => {
    const side = scoringSide(match, event);
    if (side === "home") home += 1;
    if (side === "away") away += 1;
    return { event, home, away };
  });
}

export function commentaryLine(match: Match, event: MatchEvent, homeScore: number, awayScore: number): string {
  const side = sideOf(match, event);
  const who = side.tag ? `[${side.tag}] ${side.name}` : side.name;
  const named = eventHasNamedPlayer(event);
  const player = named ? playerDisplayName(event.player) : "";
  const unnamedGoal = unnamedEventAction(event.type === "own-goal" ? "own-goal" : event.type === "penalty" ? "penalty" : "goal");
  const minute = event.minute || "—";
  const shownHome = event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal"
    ? (homeScore + awayScore > 0 ? homeScore : (match.home.score ?? 0))
    : homeScore;
  const shownAway = event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal"
    ? (homeScore + awayScore > 0 ? awayScore : (match.away.score ?? 0))
    : awayScore;
  const score = `${shownHome}-${shownAway}`;
  if (event.type === "goal") {
    const assist = event.assist ? `（助攻：${playerDisplayName(event.assist)}）` : "";
    if (event.unnamed && (/第.+分钟 进球/.test(event.text || "") || /时间未公布/.test(event.text || ""))) {
      return `⚽ ${event.text}，当前比分 ${score}`;
    }
    return `${minute} 【进球】${who}${player ? ` ${player} 进球` : unnamedGoal}${assist}，当前比分 ${score}`;
  }
  if (event.type === "penalty") {
    return `${minute} 【点球】${who}${player ? ` ${player} 点球破门` : unnamedGoal}，当前比分 ${score}`;
  }
  if (event.type === "own-goal") {
    return `${minute} 【乌龙】${who}${player ? ` ${player} 打进乌龙` : unnamedGoal}，当前比分 ${score}`;
  }
  if (event.type === "yellow") return `${minute} 【黄牌】${who}${player ? ` ${player} 吃到黄牌` : unnamedEventAction("yellow")}`;
  if (event.type === "red") return `${minute} 【红牌】${who}${player ? ` ${player} 被罚下场` : unnamedEventAction("red")}`;
  if (event.type === "sub") {
    const onName = playerDisplayName(event.playerOn || event.player);
    const offName = playerDisplayName(event.playerOff || "");
    return `${minute} 【换人】${who}换上 ${onName || "球员"}${offName ? `，换下 ${offName}` : ""}`;
  }
  if (event.type === "corner") return `${minute} 【角球】${who}获得角球`;
  const label = event.text && /[\u4e00-\u9fff]/.test(event.text) ? event.text : "比赛事件";
  return `${minute} 【${label}】${who}${player ? ` ${player}` : ""}`;
}

export function isHalftimeMatch(match: Match): boolean {
  const blob = `${match.minute || ""} ${match.statusText || ""}`;
  return match.state === "in" && (/中场/.test(blob) || /\bHT\b/i.test(blob));
}

export function liveClockLabel(match: Match): string {
  if (match.state === "post") return "90'";
  if (isHalftimeMatch(match)) return "45'";
  const raw = (match.minute || match.statusText || "").replace(/'/g, "").trim();
  if (/^\d/.test(raw)) return `${raw}'`;
  const minute = Math.max(1, minuteValue(match.minute || match.statusText) || 1);
  return `${minute}'`;
}

function scoreColon(match: Match): string {
  return `${match.home.score ?? 0}:${match.away.score ?? 0}`;
}

function halfScore(match: Match): string {
  const home = match.htHome ?? match.home.score ?? 0;
  const away = match.htAway ?? match.away.score ?? 0;
  return `${home}:${away}`;
}

export function buildCommentary(match: Match): string[] {
  return buildLiveCommentary(match);
}

export function buildLiveCommentary(match: Match): string[] {
  return [...buildTimeline(match)].reverse().map((item) => {
    const tag = item.teamTag ? `[${item.teamTag}] ` : "";
    const team = item.teamName ? `${item.teamName} ` : "";
    const score = item.score ? `，当前比分 ${item.score.replace("-", ":")}` : "";
    if (/^第.+分钟 进球$/.test(item.title)) {
      return `⚽ ${item.title}${score}`.replace(/\s+/g, " ").trim();
    }
    const title = item.title.startsWith(item.minute) ? item.title : `${item.minute} ${item.title}`;
    return `${tag}${team}${title}${score}`.replace(/\s+/g, " ").trim();
  });
}

export function chronoMinute(raw: string): number {
  const text = (raw || "").replace(/'/g, "").trim();
  if (!text || text === "—") return 0;
  if (text === "HT" || text === "中场") return 45.95;
  if (text === "完" || text === "FT") return 90.99;
  const parsed = parseFootballMinute(text);
  if (!parsed) return minuteValue(text);
  const stoppage = parsed.extra > 0 || /\+/.test(raw || "");
  return parsed.base + (stoppage ? 0.5 : 0) + parsed.extra / 100;
}

function cleanMinute(minute: string): string {
  return minute.replace(/'/g, "").replace(/\+$/, "").trim();
}

function minuteBadge(minute: string): string {
  const raw = cleanMinute(minute);
  if (!raw) return "—";
  if (raw === "HT" || raw === "中场") return "HT";
  if (raw === "完" || raw === "FT") return "完";
  return `${raw}'`;
}

function isKeyCommentary(text: string): boolean {
  return /进球|破门|点球|乌龙|黄牌|红牌|换人|换上|换下|比赛开始|比赛正式开始|比赛进行中|上半场结束|下半场|全场比赛结束|首发名单|yellow card|red card|substitution|penalty|\bgoal\b/i.test(text);
}

export interface StatSnapshot {
  shots: [number | null, number | null];
  shotsOnTarget: [number | null, number | null];
  corners: [number | null, number | null];
  danger: [number | null, number | null];
  possession: [number | null, number | null];
}

export function readStatSnapshot(match: Match): StatSnapshot {
  return {
    shots: match.stats?.shots ?? [null, null],
    shotsOnTarget: match.stats?.shotsOnTarget ?? [null, null],
    corners: match.stats?.corners ?? [match.home.corners, match.away.corners],
    danger: match.stats?.danger ?? [null, null],
    possession: match.stats?.possession ?? [null, null],
  };
}

function pairText(pair: [number | null, number | null]): string {
  return `${pair[0] ?? 0}:${pair[1] ?? 0}`;
}

function deltaItem(match: Match, side: 0 | 1, title: string, key: string): TimelineItem {
  const home = side === 0;
  return {
    key,
    kind: "note",
    minute: liveClockLabel(match),
    teamName: home ? match.home.nameZh : match.away.nameZh,
    teamTag: home ? "主" : "客",
    title,
    detail: "",
    score: "",
    home,
  };
}

export function diffStatSnapshots(match: Match, prev: StatSnapshot, next: StatSnapshot): TimelineItem[] {
  const items: TimelineItem[] = [];
  const clock = liveClockLabel(match);
  (["corners", "shots", "shotsOnTarget", "danger"] as const).forEach((field) => {
    const labels = {
      corners: "获得角球",
      shots: "完成射门",
      shotsOnTarget: "射正",
      danger: "危险进攻",
    } as const;
    const totals = {
      corners: "角球",
      shots: "射门",
      shotsOnTarget: "射正",
      danger: "危险进攻",
    } as const;
    ([0, 1] as const).forEach((side) => {
      const before = prev[field][side];
      const after = next[field][side];
      if (before == null || after == null || after <= before) return;
      items.push(deltaItem(
        match,
        side,
        `${labels[field]}（当前${totals[field]} ${pairText(next[field])}）`,
        `delta-${field}-${side}-${after}-${clock}`,
      ));
    });
  });
  const prevHome = prev.possession[0];
  const nextHome = next.possession[0];
  if (prevHome != null && nextHome != null && Math.abs(nextHome - prevHome) >= 2) {
    const awayPoss = next.possession[1] ?? (100 - nextHome);
    items.push({
      key: `delta-poss-${nextHome}-${clock}`,
      kind: "note",
      minute: clock,
      teamName: "",
      teamTag: "",
      title: `控球率更新为 ${match.home.nameZh} ${nextHome}% · ${match.away.nameZh} ${awayPoss}%`,
      detail: "",
      score: "",
      home: true,
    });
  }
  return items;
}

export function buildTimeline(match: Match, extraLines: string[] = [], deltaLines: TimelineItem[] = []): TimelineItem[] {
  const items: TimelineItem[] = [];
  const scored = runningScores(match);
  for (const { event, home, away } of scored) {
    const side = sideOf(match, event);
    const named = eventHasNamedPlayer(event);
    const player = named ? playerDisplayName(event.player) : "";
    const score = `${home}-${away}`;
    if (event.type === "goal" || event.type === "penalty" || event.type === "own-goal") {
      const kind = event.type === "penalty" ? "点球" : event.type === "own-goal" ? "乌龙" : "进球";
      const assist = event.assist ? playerDisplayName(event.assist) : "";
      const unnamed = unnamedEventAction(event.type === "penalty" ? "penalty" : event.type === "own-goal" ? "own-goal" : "goal");
      const goalHome = home + away > 0 ? home : (match.home.score ?? 0);
      const goalAway = home + away > 0 ? away : (match.away.score ?? 0);
      const goalTitle = event.unnamed && (/第.+分钟 进球/.test(event.text || "") || /时间未公布/.test(event.text || ""))
        ? event.text
        : event.type === "goal" && assist
        ? `${player && player !== unnamed ? `${player} ` : ""}进球（助攻：${assist}）`
        : (player && player !== unnamed ? `${player} ${kind}` : unnamed);
      items.push({
        key: `${event.minute}-${event.type}-${event.player}-${score}`,
        kind: event.type,
        minute: minuteBadge(event.minute),
        teamName: side.name,
        teamTag: side.tag,
        title: goalTitle,
        detail: "",
        score: `${goalHome}-${goalAway}`,
        home: side.home !== false,
      });
      continue;
    }
    if (event.type === "yellow" || event.type === "red") {
      items.push({
        key: `${event.minute}-${event.type}-${event.player}`,
        kind: event.type,
        minute: minuteBadge(event.minute),
        teamName: side.name,
        teamTag: side.tag,
        title: player ? `${player} ${event.type === "red" ? "红牌" : "黄牌"}` : unnamedEventAction(event.type),
        detail: "",
        score: "",
        home: side.home !== false,
      });
      continue;
    }
    if (event.type === "sub") {
      const onName = playerDisplayName(event.playerOn || event.player);
      const offName = playerDisplayName(event.playerOff || "");
      items.push({
        key: `${event.minute}-sub-${event.playerOn || event.player}-${event.playerOff || ""}`,
        kind: "sub",
        minute: minuteBadge(event.minute),
        teamName: side.name,
        teamTag: side.tag,
        title: "换人",
        detail: `换上 ${onName || "球员"}${offName ? `　换下 ${offName}` : ""}`,
        score: "",
        home: side.home !== false,
      });
      continue;
    }
    items.push({
      key: `${event.minute}-${event.type}-${event.player}-${event.text}`,
      kind: "note",
      minute: minuteBadge(event.minute),
      teamName: side.name,
      teamTag: side.tag,
      title: /VAR|视频助理/.test(event.text || "") ? `视频助理裁判 · ${event.text || "判罚复核"}` : (event.text || "比赛事件"),
      detail: player,
      score: "",
      home: side.home !== false,
    });
  }

  extraLines.forEach((line, index) => {
    const text = localizeEventLine(line.trim());
    if (!text || isKeyCommentary(text)) return;
    const minuteHit = text.match(/^(\d+(?:\+\d+)?)/);
    items.push({
      key: `note-${index}-${text}`,
      kind: "note",
      minute: minuteHit ? `${minuteHit[1]}'` : "—",
      teamName: "",
      teamTag: "",
      title: text.replace(/^\d+(?:\+\d+)?'\s*/, ""),
      detail: "",
      score: "",
      home: true,
    });
  });

  deltaLines.forEach((item) => {
    if (!items.some((row) => row.key === item.key)) items.push(item);
  });

  const clock = parseFootballMinute((match.minute || match.statusText || "").replace(/'/g, ""));
  const secondHalf = match.state === "post" || match.period >= 2 || (!isHalftimeMatch(match) && (clock?.base ?? 0) >= 46);
  const htReady = match.state === "post" || match.period >= 2 || isHalftimeMatch(match) || (clock?.base ?? 0) > 45;
  if (match.state === "post" || match.statusText === "完场") {
    items.push({
      key: "ft",
      kind: "milestone",
      minute: "90'",
      teamName: "",
      teamTag: "",
      title: `全场比赛结束，最终比分 ${scoreColon(match)}`,
      detail: "",
      score: "",
      home: true,
    });
  }
  if (secondHalf && (match.state === "in" || match.state === "post")) {
    items.push({
      key: "sh",
      kind: "milestone",
      minute: "46'",
      teamName: "",
      teamTag: "",
      title: "下半场易边再战",
      detail: "",
      score: "",
      home: true,
    });
  }
  if (htReady) {
    items.push({
      key: "ht",
      kind: "milestone",
      minute: "45'",
      teamName: "",
      teamTag: "",
      title: `上半场结束，当前比分 ${halfScore(match)}`,
      detail: "",
      score: "",
      home: true,
    });
  }
  if (match.state === "in" || match.state === "post") {
    items.push({
      key: "ko",
      kind: "milestone",
      minute: "0'",
      teamName: "",
      teamTag: "",
      title: `比赛正式开始，${match.home.nameZh} vs ${match.away.nameZh}`,
      detail: "",
      score: "",
      home: true,
    });
  }
  if (match.state === "in") {
    const clock = liveClockLabel(match);
    const liveTitle = isHalftimeMatch(match)
      ? `中场休息 · 当前比分 ${scoreColon(match)}，实时监听下半场开球与后续事件…`
      : `比赛进行中 · 当前比分 ${scoreColon(match)}，双方正在中场争夺，实时监听进球、红黄牌与角球推送…`;
    items.push({
      key: "live",
      kind: "milestone",
      minute: clock,
      teamName: "",
      teamTag: "",
      title: liveTitle,
      detail: "实时状态",
      score: "",
      home: true,
    });
  }

  const rank = (item: TimelineItem) => {
    if (item.key === "live") return 2000;
    if (item.key === "ft") return 90.99;
    if (item.key === "sh") return 45.97;
    if (item.key === "ht") return 45.95;
    if (item.key === "ko") return -1;
    if (item.key.startsWith("delta-")) return chronoMinute(cleanMinute(item.minute)) + 0.03;
    const base = chronoMinute(cleanMinute(item.minute));
    return item.kind === "note" ? base + 0.01 : base + 0.02;
  };
  return items.sort((a, b) => rank(b) - rank(a));
}
