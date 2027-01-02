import type { Match } from "./types";

export type ResultAhBadge = "赢" | "赢半" | "走" | "输半" | "输";
export type ResultOuBadge = "大" | "大半" | "走" | "小半" | "小";

export interface ResultPanluBadges {
  ah: ResultAhBadge | null;
  ou: ResultOuBadge | null;
  ahLine: number | null;
  ouLine: number | null;
}

/**
 * 5-way Asian handicap grading relative to the home team.
 * ahLine follows home-team convention (e.g. -0.5 means home gives 0.5).
 */
export function gradeResultAh(homeScore: number, awayScore: number, ahLine: number): ResultAhBadge {
  const diff = homeScore - awayScore + ahLine;
  if (diff >= 0.5 - 1e-6) return "赢";
  if (diff > 1e-6) return "赢半";
  if (diff >= -1e-6) return "走";
  if (diff > -0.5 + 1e-6) return "输半";
  return "输";
}

/**
 * 5-way Over/Under grading.
 */
export function gradeResultOu(homeScore: number, awayScore: number, ouLine: number): ResultOuBadge {
  const diff = homeScore + awayScore - ouLine;
  if (diff >= 0.5 - 1e-6) return "大";
  if (diff > 1e-6) return "大半";
  if (diff >= -1e-6) return "走";
  if (diff > -0.5 + 1e-6) return "小半";
  return "小";
}

/**
 * Compute 赛果盘路 badges for a finished football match using ONLY already-stored market data.
 * Prefers closing / last in-play line (ahLive / ouLive), falling back to opening line (ahOpen / ouOpen).
 * Returns null if the match is not finished or has no stored lines.
 */
export function computeResultPanlu(match: Match): ResultPanluBadges | null {
  if (match.state !== "post") return null;
  if (match.sport && match.sport !== "football") return null;
  const homeScore = match.home.score;
  const awayScore = match.away.score;
  if (homeScore == null || awayScore == null) return null;

  const ahLine = match.market?.ahLive?.line ?? match.market?.ahOpen?.line ?? null;
  const ouLine = match.market?.ouLive?.line ?? match.market?.ouOpen?.line ?? null;
  if (ahLine == null && ouLine == null) return null;

  return {
    ah: ahLine != null ? gradeResultAh(homeScore, awayScore, ahLine) : null,
    ou: ouLine != null ? gradeResultOu(homeScore, awayScore, ouLine) : null,
    ahLine,
    ouLine,
  };
}
