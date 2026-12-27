import { buildLiveCommentary } from "./commentary";
import type { Match, MatchDetail, MatchEvent } from "./types";

function scoringEvents(events: MatchEvent[] | undefined): MatchEvent[] {
  return (events || []).filter((event) => event.scoring || event.type === "goal" || event.type === "penalty" || event.type === "own-goal");
}

function fallbackMinute(match: Match): string {
  const raw = `${match.minute || ""} ${match.statusText || ""}`.replace(/'/g, " ");
  const hit = raw.match(/(\d+)(?:\+(\d+))?/);
  if (hit) return hit[2] ? `${hit[1]}+${hit[2]}` : hit[1];
  if (match.state === "post") return "90";
  return "1";
}

function goalEvent(match: Match, side: "home" | "away", minute: string): MatchEvent {
  const team = side === "home" ? match.home : match.away;
  return {
    minute,
    type: "goal",
    teamId: team.id,
    player: "",
    text: `第${minute}分钟 进球`,
    scoring: true,
    unnamed: true,
  };
}

export function ensureGoalEvents<T extends Match>(match: T): T {
  if (match.state === "pre") return match;
  if (scoringEvents(match.events).length) return match;
  const home = match.home.score ?? 0;
  const away = match.away.score ?? 0;
  if (home + away <= 0) return match;
  if ((match.events || []).length) return match;
  const minute = fallbackMinute(match);
  const events: MatchEvent[] = [];
  for (let i = 0; i < home; i += 1) events.push(goalEvent(match, "home", minute));
  for (let i = 0; i < away; i += 1) events.push(goalEvent(match, "away", minute));
  const next = { ...match, events };
  const detail = next as T & Partial<MatchDetail>;
  if ("commentary" in match || detail.commentary) {
    return { ...next, commentary: buildLiveCommentary(next) } as T;
  }
  return next;
}
