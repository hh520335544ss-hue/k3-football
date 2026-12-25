import type { Match, MatchEvent } from "./types";

const UNNAMED_LABEL = /^(主队|客队)(进球|黄牌|红牌|换人|事件)$/;

export function unnamedEventLabel(home: boolean, type: MatchEvent["type"]): string {
  const side = home ? "主队" : "客队";
  if (type === "goal" || type === "penalty" || type === "own-goal") return `${side}进球`;
  if (type === "yellow") return `${side}黄牌`;
  if (type === "red") return `${side}红牌`;
  if (type === "sub") return `${side}换人`;
  return `${side}事件`;
}

function usablePlayerId(id?: string): boolean {
  return Boolean(id && id !== "0");
}

export function eventHasNamedPlayer(event: MatchEvent): boolean {
  if (event.unnamed) return false;
  if (event.playerId === "0" || event.playerOnId === "0" || event.playerOffId === "0") return false;
  const hasId = event.type === "sub"
    ? usablePlayerId(event.playerOnId) || usablePlayerId(event.playerOffId) || usablePlayerId(event.playerId)
    : usablePlayerId(event.playerId);
  if (!hasId) return false;
  const name = (event.player || event.playerOn || event.playerOff || "").trim();
  if (!name || UNNAMED_LABEL.test(name)) return false;
  return true;
}

export function eventIsAway(event: MatchEvent, homeId: string, awayId: string): boolean {
  if (awayId && event.teamId === awayId) return true;
  if (homeId && event.teamId === homeId) return false;
  const blob = `${event.player || ""} ${event.playerOn || ""} ${event.text || ""}`;
  if (/客队/.test(blob)) return true;
  if (/主队/.test(blob)) return false;
  return false;
}

export function normalizeUnnamedEvent(event: MatchEvent, homeId: string, awayId: string): MatchEvent {
  if (eventHasNamedPlayer(event)) return event;
  const label = unnamedEventLabel(!eventIsAway(event, homeId, awayId), event.type);
  return {
    ...event,
    player: label,
    playerOn: event.type === "sub" ? label : event.playerOn,
    playerId: "0",
    unnamed: true,
  };
}

function eventKey(event: MatchEvent): string {
  return `${event.type}:${(event.minute || "").replace(/'/g, "")}`;
}

export function mergeMatchEvents(primary: MatchEvent[], secondary: MatchEvent[], homeId: string, awayId: string): MatchEvent[] {
  const left = primary.map((event) => normalizeUnnamedEvent(event, homeId, awayId));
  const right = secondary.map((event) => normalizeUnnamedEvent(event, homeId, awayId));
  if (!left.length) return right;
  if (!right.length) return left;
  const namedLeft = left.filter(eventHasNamedPlayer).length;
  const namedRight = right.filter(eventHasNamedPlayer).length;
  const base = namedRight > namedLeft ? right : left;
  const extra = base === left ? right : left;
  const seen = new Set(base.map(eventKey));
  const merged = [...base];
  for (const event of extra) {
    const key = eventKey(event);
    if (seen.has(key)) {
      const index = merged.findIndex((row) => eventKey(row) === key);
      if (index >= 0 && !eventHasNamedPlayer(merged[index]) && eventHasNamedPlayer(event)) merged[index] = event;
      continue;
    }
    seen.add(key);
    merged.push(event);
  }
  const named = merged.filter(eventHasNamedPlayer);
  const deduped = merged.filter((event) => {
    if (eventHasNamedPlayer(event)) return true;
    return !named.some((row) => row.type === event.type && Math.abs(minuteValue(row.minute) - minuteValue(event.minute)) <= 2);
  });
  return deduped.sort((a, b) => minuteValue(a.minute) - minuteValue(b.minute));
}

function minuteValue(minute: string): number {
  const match = (minute || "").match(/(\d+)(?:\+(\d+))?/);
  if (!match) return 0;
  return Number(match[1]) + Number(match[2] || 0) / 100;
}

export function finishBadge(match: Match): string {
  if (match.finishKind === "ap" || /点球完/.test(match.statusText || "")) return "点球完";
  if (match.finishKind === "aet" || /加时完/.test(match.statusText || "")) return "加时完";
  if (match.state === "post") return match.statusText && match.statusText !== "完场" ? match.statusText : "完场";
  return match.statusText || "";
}

export function isLiveExtraTime(match: Match): boolean {
  if (match.state !== "in") return false;
  const clock = `${match.minute || ""} ${match.statusText || ""}`;
  if (match.period >= 5 || /点球|Pen|AP|PSO/i.test(clock)) return false;
  if (/\d+\+\d+/.test(match.minute || "") && match.extraHome == null && match.extraAway == null && match.period < 3) return false;
  if (match.period >= 3) return true;
  if (match.extraHome != null || match.extraAway != null) return true;
  const minute = Number.parseInt(match.minute || match.statusText || "", 10);
  return Number.isFinite(minute) && minute > 90 || /加时/.test(clock);
}

export function liveExtraBadge(match: Match, minuteText = ""): string {
  const raw = (minuteText || match.minute || match.statusText || "").replace(/'/g, "").replace(/^加时\s*/, "").trim();
  if (!raw) return "加时";
  return /^\d/.test(raw) ? `加时 ${raw}'` : `加时 ${raw}`;
}

export function finishSubline(match: Match): string {
  if (isLiveExtraTime(match)) {
    if (match.regularHome != null && match.regularAway != null) {
      return `90' ${match.regularHome}-${match.regularAway} · 加时进行中`;
    }
    return "加时进行中";
  }
  const kind = match.finishKind
    || (/点球完/.test(match.statusText || "") ? "ap" : /加时完/.test(match.statusText || "") ? "aet" : "");
  if (kind !== "ap" && kind !== "aet") return "";
  const regularHome = match.regularHome;
  const regularAway = match.regularAway;
  if (regularHome == null || regularAway == null) return "";
  const parts = [`90' ${regularHome}-${regularAway}`];
  if (kind === "aet") {
    const home = match.home.score;
    const away = match.away.score;
    if (home != null && away != null) parts.push(`加时 ${home}-${away}`);
  } else {
    const extraHome = match.extraHome;
    const extraAway = match.extraAway;
    const afterHome = extraHome != null && extraAway != null && (extraHome !== 0 || extraAway !== 0)
      ? regularHome + extraHome
      : match.home.score;
    const afterAway = extraHome != null && extraAway != null && (extraHome !== 0 || extraAway !== 0)
      ? regularAway + extraAway
      : match.away.score;
    if (afterHome != null && afterAway != null && (afterHome !== regularHome || afterAway !== regularAway)) {
      parts.push(`加时 ${afterHome}-${afterAway}`);
    }
    if (match.penaltyHome != null && match.penaltyAway != null) {
      parts.push(`点球 ${match.penaltyHome}-${match.penaltyAway}`);
    }
  }
  return parts.join(" · ");
}

export function isCupFinish(match: Match): boolean {
  return match.finishKind === "aet" || match.finishKind === "ap" || /加时完|点球完/.test(match.statusText || "");
}
