import type { Match, MatchEvent } from "./types";

const UNNAMED_LABEL = /^(主队|客队|双方)(进球|黄牌|红牌|换人|事件)$/;

export function unnamedEventLabel(home: boolean | null, type: MatchEvent["type"]): string {
  const side = home == null ? "双方" : home ? "主队" : "客队";
  if (type === "goal" || type === "penalty" || type === "own-goal") return `${side}进球`;
  if (type === "yellow") return `${side}黄牌`;
  if (type === "red") return `${side}红牌`;
  if (type === "sub") return `${side}换人`;
  return `${side}事件`;
}

export function unnamedEventAction(type: MatchEvent["type"]): string {
  if (type === "penalty") return "点球";
  if (type === "own-goal") return "乌龙";
  if (type === "goal") return "进球";
  if (type === "yellow") return "黄牌";
  if (type === "red") return "红牌";
  if (type === "sub") return "换人";
  return "比赛事件";
}

function fragmentPlayerName(name: string): boolean {
  return /[()[\]{}]/.test(name) || /\)\s*[-–—]/.test(name) || /[-–—]\s*$/.test(name);
}

export function eventHasNamedPlayer(event: MatchEvent): boolean {
  if (event.unnamed) return false;
  const name = (event.player || event.playerOn || event.playerOff || "").trim();
  if (!name || name.length < 2 || UNNAMED_LABEL.test(name) || fragmentPlayerName(name)) return false;
  return true;
}

export function eventSideOf(event: MatchEvent, homeId: string, awayId: string): "home" | "away" | "unknown" {
  if (awayId && event.teamId === awayId) return "away";
  if (homeId && event.teamId === homeId) return "home";
  const player = (event.player || "").trim();
  const unnamed = Boolean(event.unnamed) || UNNAMED_LABEL.test(player);
  const blob = unnamed ? `${event.text || ""}` : `${player} ${event.playerOn || ""} ${event.text || ""}`;
  if (/\(away\)|\[away\]|客队/i.test(blob) && !/\(home\)|\[home\]|主队/i.test(blob)) return "away";
  if (/\(home\)|\[home\]|主队/i.test(blob) && !/\(away\)|\[away\]|客队/i.test(blob)) return "home";
  return "unknown";
}

export function eventIsAway(event: MatchEvent, homeId: string, awayId: string): boolean {
  return eventSideOf(event, homeId, awayId) === "away";
}

export function normalizeUnnamedEvent(event: MatchEvent, homeId: string, awayId: string): MatchEvent {
  if (eventHasNamedPlayer(event)) return event;
  const side = eventSideOf(event, homeId, awayId);
  const label = unnamedEventLabel(side === "unknown" ? null : side === "home", event.type);
  return {
    ...event,
    player: label,
    playerOn: event.type === "sub" ? label : event.playerOn,
    playerId: "0",
    unnamed: true,
  };
}

function cardCount(match: { yellowCards?: { home: number; away: number } | null; redCards?: { home: number; away: number } | null; home: { yellow?: number; red?: number }; away: { yellow?: number; red?: number } }, kind: "yellow" | "red"): [number, number] {
  if (kind === "yellow") return [match.yellowCards?.home ?? match.home.yellow ?? 0, match.yellowCards?.away ?? match.away.yellow ?? 0];
  return [match.redCards?.home ?? match.home.red ?? 0, match.redCards?.away ?? match.away.red ?? 0];
}

function scoringEvent(event: MatchEvent): boolean {
  return Boolean(event.scoring) || event.type === "goal" || event.type === "penalty" || event.type === "own-goal";
}

function goalMinuteNumber(minute: string): number {
  const match = (minute || "").match(/(\d+)(?:\+(\d+))?/);
  if (!match) return 0;
  return Number(match[1]) + Number(match[2] || 0) / 100;
}

function creditSide(event: MatchEvent, homeId: string, awayId: string): "home" | "away" | "unknown" {
  const side = eventSideOf(event, homeId, awayId);
  if (side === "unknown") return "unknown";
  if (event.type === "own-goal") return side === "home" ? "away" : "home";
  return side;
}

function assignCredit(event: MatchEvent, side: "home" | "away", homeId: string, awayId: string): void {
  if (event.type === "own-goal") event.teamId = side === "home" ? awayId : homeId;
  else event.teamId = side === "away" ? awayId : homeId;
}

function inferGoalWindow(
  goals: MatchEvent[],
  targetHome: number,
  targetAway: number,
  homeId: string,
  awayId: string,
): void {
  let home = 0;
  let away = 0;
  for (const event of goals) {
    const credit = creditSide(event, homeId, awayId);
    if (credit === "home") home += 1;
    else if (credit === "away") away += 1;
  }
  const unknown = goals.filter((event) => event.type !== "own-goal" && creditSide(event, homeId, awayId) === "unknown");
  if (!unknown.length) return;
  const needHome = Math.max(0, targetHome - home);
  const needAway = Math.max(0, targetAway - away);
  if (unknown.length === needHome + needAway && (needHome === 0 || needAway === 0)) {
    const side = needAway === 0 ? "home" : "away";
    for (const event of unknown) assignCredit(event, side, homeId, awayId);
    return;
  }
  if (unknown.length === needHome && unknown.length !== needAway && needHome > 0) {
    for (const event of unknown) assignCredit(event, "home", homeId, awayId);
    return;
  }
  if (unknown.length === needAway && unknown.length !== needHome && needAway > 0) {
    for (const event of unknown) assignCredit(event, "away", homeId, awayId);
  }
}

/** Fill in missing goal sides from the half-time and full-time score sequence. */
export function inferGoalSidesFromScore<T extends {
  home: { id: string; score?: number | null };
  away: { id: string; score?: number | null };
  events: MatchEvent[];
  htHome?: number | null;
  htAway?: number | null;
}>(match: T): T {
  const homeId = match.home.id;
  const awayId = match.away.id;
  const events = match.events.map((event) => ({ ...event }));
  const goals = events.filter(scoringEvent).sort((a, b) => goalMinuteNumber(a.minute) - goalMinuteNumber(b.minute));
  if (match.htHome != null && match.htAway != null) {
    const firstHalf = goals.filter((event) => {
      const minute = goalMinuteNumber(event.minute);
      return minute > 0 && minute <= 45;
    });
    inferGoalWindow(firstHalf, match.htHome, match.htAway, homeId, awayId);
  }
  inferGoalWindow(goals, match.home.score ?? 0, match.away.score ?? 0, homeId, awayId);
  return {
    ...match,
    events: events.map((event) => normalizeUnnamedEvent(event, homeId, awayId)),
  };
}

export function reconcileEventSides<T extends {
  home: { id: string; score?: number | null; yellow?: number; red?: number };
  away: { id: string; score?: number | null; yellow?: number; red?: number };
  events: MatchEvent[];
  yellowCards?: { home: number; away: number } | null;
  redCards?: { home: number; away: number } | null;
  htHome?: number | null;
  htAway?: number | null;
}>(match: T): T {
  const homeId = match.home.id;
  const awayId = match.away.id;
  const events = match.events.map((event) => ({ ...event }));
  const assign = (event: MatchEvent, side: "home" | "away") => {
    event.teamId = side === "away" ? awayId : homeId;
  };
  for (const event of events) {
    const side = eventSideOf(event, homeId, awayId);
    if (side !== "unknown") assign(event, side);
  }
  const exclusive = (kind: "yellow" | "red") => {
    const [home, away] = cardCount(match, kind);
    if (home > 0 && away === 0) return "home" as const;
    if (away > 0 && home === 0) return "away" as const;
    return null;
  };
  for (const kind of ["yellow", "red"] as const) {
    const side = exclusive(kind);
    if (!side) continue;
    for (const event of events) {
      if (event.type === kind && eventSideOf(event, homeId, awayId) === "unknown") assign(event, side);
    }
  }
  const homeScore = match.home.score ?? 0;
  const awayScore = match.away.score ?? 0;
  const scoring = events.filter((event) => event.type === "goal" || event.type === "penalty" || event.scoring);
  if (!events.some((event) => event.type === "own-goal")) {
    const goalSide = homeScore > 0 && awayScore === 0 ? "home" : awayScore > 0 && homeScore === 0 ? "away" : null;
    if (goalSide) {
      for (const event of scoring) {
        if (event.type !== "own-goal" && eventSideOf(event, homeId, awayId) === "unknown") assign(event, goalSide);
      }
    }
  }
  return inferGoalSidesFromScore({
    ...match,
    events: events.map((event) => normalizeUnnamedEvent(event, homeId, awayId)),
  });
}

function eventKey(event: MatchEvent): string {
  return `${event.type}:${(event.minute || "").replace(/^约/, "").replace(/'/g, "")}`;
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
      if (index >= 0) {
        const currentApprox = /^约/.test(merged[index].minute || "");
        const nextApprox = /^约/.test(event.minute || "");
        if (currentApprox && !nextApprox) {
          merged[index] = !event.teamId && merged[index].teamId ? { ...event, teamId: merged[index].teamId, player: event.player || merged[index].player } : event;
        } else if (!merged[index].teamId && event.teamId) {
          merged[index] = { ...merged[index], teamId: event.teamId, player: merged[index].player || event.player };
        } else if (!eventHasNamedPlayer(merged[index]) && eventHasNamedPlayer(event) && currentApprox === nextApprox) merged[index] = event;
      }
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
  const realGoalMinutes = new Set(
    deduped
      .filter((event) => (event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal") && event.minute && !/^约/.test(event.minute))
      .map((event) => (event.minute || "").replace(/'/g, "")),
  );
  return deduped
    .filter((event) => {
      const scoring = event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal";
      if (!scoring || !/^约/.test(event.minute || "")) return true;
      return !realGoalMinutes.has((event.minute || "").replace(/^约/, "").replace(/'/g, ""));
    })
    .sort((a, b) => minuteValue(a.minute) - minuteValue(b.minute));
}

function minuteValue(minute: string): number {
  const match = (minute || "").match(/(\d+)(?:\+(\d+))?/);
  if (!match) return 0;
  return Number(match[1]) + Number(match[2] || 0) / 100;
}

export function finishBadge(match: Match): string {
  if (match.finishKind === "ap" || /点球完/.test(match.statusText || "")) return "点球完";
  if (match.finishKind === "aet" || /加时完/.test(match.statusText || "")) return "加时完";
  if (match.state === "post") return match.statusText && match.statusText !== "完场" && match.statusText !== "完" ? match.statusText : "完";
  return match.statusText || "";
}

export function isLiveExtraTime(match: Match): boolean {
  if (match.sport && match.sport !== "football") return false;
  if (/^(lsb-|bb-)/.test(match.id)) return false;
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
  if (match.sport && match.sport !== "football") return "";
  if (/^(lsb-|bb-)/.test(match.id)) return "";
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
