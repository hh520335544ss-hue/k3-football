import { localizeEventLine } from "./event-zh";
import { eventHasNamedPlayer, unnamedEventLabel } from "./finish";
import { minuteValue } from "./match-visual";
import { playerNameZh } from "./player-zh";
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

function sideOf(match: Match, event: MatchEvent): { name: string; tag: "主" | "客" | ""; home: boolean } {
  if (!event.teamId) return { name: "比赛", tag: "", home: true };
  const home = event.teamId !== match.away.id;
  return {
    name: home ? match.home.nameZh : match.away.nameZh,
    tag: home ? "主" : "客",
    home,
  };
}

function scoringSide(match: Match, event: MatchEvent): "home" | "away" | null {
  if (!(event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal")) return null;
  if (!event.teamId) return null;
  const home = event.teamId !== match.away.id;
  if (event.type === "own-goal") return home ? "away" : "home";
  return home ? "home" : "away";
}

export function runningScores(match: Match): Array<{ event: MatchEvent; home: number; away: number }> {
  const ordered = [...match.events].sort((a, b) => minuteValue(a.minute) - minuteValue(b.minute));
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
  const who = `${side.name}（${side.tag}）`;
  const named = eventHasNamedPlayer(event);
  const player = named ? playerNameZh(event.player) : "";
  const unnamedGoal = unnamedEventLabel(side.home, event.type === "own-goal" ? "own-goal" : "goal");
  const minute = event.minute || "—";
  const score = `${homeScore}-${awayScore}`;
  if (event.type === "goal") {
    const assist = event.assist ? `（助攻：${playerNameZh(event.assist)}）` : "";
    return `${minute} 【进球】${who}${player ? `${player} 进球` : unnamedGoal}${assist}，当前比分 ${score}`;
  }
  if (event.type === "penalty") {
    return `${minute} 【点球】${who}${player ? `${player} 点球破门` : unnamedGoal}，当前比分 ${score}`;
  }
  if (event.type === "own-goal") {
    return `${minute} 【乌龙】${who}${player ? `${player} 打进乌龙` : unnamedGoal}，当前比分 ${score}`;
  }
  if (event.type === "yellow") return `${minute} 【黄牌】${who}${player ? `${player} 吃到黄牌` : unnamedEventLabel(side.home, "yellow")}`;
  if (event.type === "red") return `${minute} 【红牌】${who}${player ? `${player} 被罚下场` : unnamedEventLabel(side.home, "red")}`;
  if (event.type === "sub") {
    const onName = playerNameZh(event.playerOn || event.player);
    const offName = playerNameZh(event.playerOff || "");
    return `${minute} 【换人】${who}换上 ${onName || "球员"}${offName ? `，换下 ${offName}` : ""}`;
  }
  if (event.type === "corner") return `${minute} 【角球】${who}获得角球`;
  const label = event.text && /[\u4e00-\u9fff]/.test(event.text) ? event.text : "比赛事件";
  return `${minute} 【${label}】${who}${player ? ` ${player}` : ""}`;
}

export function buildCommentary(match: Match): string[] {
  return runningScores(match).map(({ event, home, away }) => commentaryLine(match, event, home, away));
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
  return /进球|破门|点球|乌龙|黄牌|红牌|换人|换上|换下|比赛开始|上半场结束|下半场比赛开始|全场比赛结束|首发名单|yellow card|red card|substitution|penalty|\bgoal\b/i.test(text);
}

export function buildTimeline(match: Match, extraLines: string[] = []): TimelineItem[] {
  const items: TimelineItem[] = [];
  const scored = runningScores(match);
  for (const { event, home, away } of scored) {
    const side = sideOf(match, event);
    const named = eventHasNamedPlayer(event);
    const player = named ? playerNameZh(event.player) : "";
    const score = `${home}-${away}`;
    if (event.type === "goal" || event.type === "penalty" || event.type === "own-goal") {
      const kind = event.type === "penalty" ? "点球" : event.type === "own-goal" ? "乌龙" : "进球";
      const assist = event.assist ? playerNameZh(event.assist) : "";
      const unnamed = unnamedEventLabel(side.home, "goal");
      const goalTitle = event.type === "goal" && assist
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
        score,
        home: side.home,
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
        title: player ? `${player} ${event.type === "red" ? "红牌" : "黄牌"}` : unnamedEventLabel(side.home, event.type),
        detail: "",
        score: "",
        home: side.home,
      });
      continue;
    }
    if (event.type === "sub") {
      const onName = playerNameZh(event.playerOn || event.player);
      const offName = playerNameZh(event.playerOff || "");
      items.push({
        key: `${event.minute}-sub-${event.playerOn || event.player}-${event.playerOff || ""}`,
        kind: "sub",
        minute: minuteBadge(event.minute),
        teamName: side.name,
        teamTag: side.tag,
        title: "换人",
        detail: `换上 ${onName || "球员"}${offName ? `　换下 ${offName}` : ""}`,
        score: "",
        home: side.home,
      });
      continue;
    }
    items.push({
      key: `${event.minute}-${event.type}-${event.player}-${event.text}`,
      kind: "note",
      minute: minuteBadge(event.minute),
      teamName: side.name,
      teamTag: side.tag,
      title: event.text || "比赛事件",
      detail: player,
      score: "",
      home: side.home,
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

  const htReady = match.state === "post" || match.period >= 2 || match.statusText === "中场" || match.minute === "HT" || minuteValue(match.minute) > 45;
  if (match.state === "post" || match.statusText === "完场") {
    items.push({
      key: "ft",
      kind: "milestone",
      minute: "完",
      teamName: "",
      teamTag: "",
      title: `全场比赛结束，最终比分 ${match.home.score ?? 0}-${match.away.score ?? 0}`,
      detail: "",
      score: "",
      home: true,
    });
  }
  if (htReady && match.htHome != null && match.htAway != null) {
    items.push({
      key: "ht",
      kind: "milestone",
      minute: "HT",
      teamName: "",
      teamTag: "",
      title: `上半场结束，半场比分 ${match.htHome}-${match.htAway}`,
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
      title: "比赛正式开始",
      detail: "",
      score: "",
      home: true,
    });
  }

  const rank = (item: TimelineItem) => {
    if (item.key === "ft") return 1000;
    if (item.key === "ht") return 45.5;
    if (item.key === "ko") return -1;
    const base = minuteValue(cleanMinute(item.minute));
    return item.kind === "note" ? base + 0.01 : base + 0.02;
  };
  return items.sort((a, b) => rank(b) - rank(a));
}
