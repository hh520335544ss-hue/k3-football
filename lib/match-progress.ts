import { currentMinute, minuteValue } from "./match-visual";
import type { Match } from "./types";

export interface ProgressMark {
  key: string;
  minute: number;
  label: string;
  kind: "goal" | "yellow" | "red" | "other";
  home: boolean | null;
}

const MARK_TYPES = new Set(["goal", "penalty", "own-goal", "yellow", "red"]);

function markKind(type: string): ProgressMark["kind"] {
  if (type === "goal" || type === "penalty" || type === "own-goal") return "goal";
  if (type === "yellow") return "yellow";
  if (type === "red") return "red";
  return "other";
}

export function progressEndMinute(match: Match): number {
  const eventMax = match.events.reduce((max, event) => Math.max(max, minuteValue(event.minute || "")), 0);
  if (match.state === "pre") return 90;
  return Math.max(90, currentMinute(match), eventMax);
}

export function progressMarks(match: Match): ProgressMark[] {
  return match.events
    .filter((event) => MARK_TYPES.has(event.type) && /\d/.test(event.minute || ""))
    .map((event, index) => ({
      key: `${event.minute}-${event.type}-${event.teamId || ""}-${index}`,
      minute: minuteValue(event.minute),
      label: event.minute,
      kind: markKind(event.type),
      home: event.teamId ? event.teamId === match.home.id : null,
    }))
    .filter((mark) => mark.minute > 0);
}

export function progressNow(match: Match): number {
  if (match.state === "pre") return 0;
  if (match.state === "post") return progressEndMinute(match);
  return currentMinute(match);
}

export function progressCaption(match: Match): string {
  if (match.state === "pre") return "未开赛";
  if (match.state === "post") return "完场";
  const minute = progressNow(match);
  return minute > 0 ? `${minute}'` : match.statusText || "进行中";
}
