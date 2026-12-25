import type { Match, MatchEvent } from "./types";

export type PenaltyKick = "scored" | "missed";

export interface PenaltyKicks {
  home: PenaltyKick[];
  away: PenaltyKick[];
}

export function isPenaltyShootout(match: Match): boolean {
  const blob = `${match.statusText || ""} ${match.minute || ""}`;
  if (match.period >= 5) return true;
  if (/(^|[^A-Za-z])(Pen|AP|PSO)([^A-Za-z]|$)/i.test(blob)) return true;
  if (/点球/.test(blob)) return true;
  return match.penaltyHome != null && match.penaltyAway != null && (match.state === "in" || match.finishKind === "ap" || /点球完/.test(blob));
}

export function penaltyScoreText(match: Match): string | null {
  if (match.penaltyHome == null || match.penaltyAway == null) return null;
  return `${match.penaltyHome}:${match.penaltyAway}`;
}

function kickFromEvent(event: MatchEvent): PenaltyKick | null {
  const blob = `${event.text || ""} ${event.type || ""}`;
  if (/miss|saved|wide|post|射失|罚失|被扑|未进|打飞/.test(blob)) return "missed";
  if (event.scoring || event.type === "penalty" || /score|goal|进|命中/.test(blob)) return "scored";
  return null;
}

export function kicksFromEvents(match: Match): PenaltyKicks | null {
  if (!isPenaltyShootout(match)) return null;
  const home: PenaltyKick[] = [];
  const away: PenaltyKick[] = [];
  for (const event of match.events) {
    const shootout = /点球大战|shoot-?out|PSO/i.test(`${event.minute} ${event.text}`) || /^P/i.test(event.minute || "") || event.minute === "点";
    if (!shootout) continue;
    const kick = kickFromEvent(event);
    if (!kick) continue;
    if (event.teamId === match.away.id) away.push(kick);
    else if (event.teamId === match.home.id) home.push(kick);
  }
  if (!home.length && !away.length) return null;
  return { home, away };
}

export function realPenaltyKicks(match: Match): PenaltyKicks | null {
  const stored = match.penaltyKicks;
  if (stored && (stored.home.length || stored.away.length)) {
    return { home: [...stored.home], away: [...stored.away] };
  }
  return kicksFromEvents(match);
}
