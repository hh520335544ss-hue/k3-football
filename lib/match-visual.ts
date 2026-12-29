import type { Match, MatchEvent } from "./types";

export function minuteValue(raw: string): number {
  const match = raw.match(/(\d+)(?:\+(\d+))?/);
  if (!match) return 0;
  return Number(match[1]) + Number(match[2] || 0);
}

export function currentMinute(match: Match): number {
  if (match.state === "pre") return 0;
  if (match.state === "post") return Math.max(90, ...match.events.map((event) => minuteValue(event.minute)), 90);
  return Math.max(1, minuteValue(match.minute || match.statusText) || 1);
}

export interface MomentumBucket {
  minute: number;
  home: number;
  away: number;
}

export function momentumEndMinute(match: Match): number {
  if (match.state === "pre") return 0;
  if (match.state === "post") return Math.max(90, currentMinute(match));
  return Math.max(1, currentMinute(match));
}

export function buildMomentum(match: Match): MomentumBucket[] {
  const end = momentumEndMinute(match);
  if (end <= 0) return [];
  const possessionHome = match.stats?.possession[0] ?? 50;
  const shotsHome = match.stats?.shots[0] ?? 0;
  const shotsAway = match.stats?.shots[1] ?? 0;
  const cornersHome = match.stats?.corners[0] ?? match.home.corners ?? 0;
  const cornersAway = match.stats?.corners[1] ?? match.away.corners ?? 0;
  const buckets: MomentumBucket[] = [];
  let homeGoals = 0;
  let awayGoals = 0;
  for (let minute = 0; minute <= end; minute += 1) {
    for (const event of match.events) {
      if (!/\d/.test(event.minute || "") || minuteValue(event.minute) !== minute) continue;
      if (event.type === "goal" || event.type === "penalty" || event.type === "own-goal") {
        if (event.teamId === match.home.id) homeGoals += 1;
        else awayGoals += 1;
      }
    }
    const waveHome = 0.72 + 0.4 * Math.abs(Math.sin((minute + 3) * 0.47));
    const waveAway = 0.72 + 0.4 * Math.abs(Math.cos((minute + 5) * 0.41));
    let home = (5.4 + possessionHome / 11 + shotsHome / 7 + cornersHome / 6 + homeGoals * 1.4) * waveHome;
    let away = (5.4 + (100 - possessionHome) / 11 + shotsAway / 7 + cornersAway / 6 + awayGoals * 1.4) * waveAway;
    for (const event of match.events) {
      if (!/\d/.test(event.minute || "") || minuteValue(event.minute) !== minute) continue;
      const weight = event.type === "goal" || event.type === "penalty" || event.type === "own-goal" ? 6.2 : event.type === "red" ? 3.1 : event.type === "yellow" ? 2.1 : event.type === "corner" ? 2.8 : 1.4;
      if (event.teamId === match.home.id) home += weight;
      else away += weight;
    }
    buckets.push({ minute, home: Math.max(2.4, home), away: Math.max(2.4, away) });
  }
  return buckets;
}

export function derivedPressure(match: Match): {
  attacks: [number | null, number | null];
  danger: [number | null, number | null];
  derived: boolean;
} {
  const shots = match.stats?.shots ?? [null, null];
  const onTarget = match.stats?.shotsOnTarget ?? [null, null];
  const corners = match.stats?.corners ?? [match.home.corners, match.away.corners];
  const possession = match.stats?.possession ?? [null, null];
  const goals = [match.home.score, match.away.score];
  const realAttacks = match.stats?.attacks;
  const realDanger = match.stats?.danger;
  if (
    realAttacks?.[0] != null && realAttacks[1] != null
    && realDanger?.[0] != null && realDanger[1] != null
  ) {
    return {
      attacks: [realAttacks[0], realAttacks[1]],
      danger: [realDanger[0], realDanger[1]],
      derived: false,
    };
  }
  const known = [shots, onTarget, corners, possession].some((pair) => pair[0] != null || pair[1] != null)
    || match.events.length > 0
    || (match.state !== "pre" && (goals[0] != null || goals[1] != null));
  if (!known) {
    return { attacks: [null, null], danger: [null, null], derived: true };
  }
  const side = (index: 0 | 1) => {
    const shot = shots[index] ?? 0;
    const target = onTarget[index] ?? 0;
    const corner = corners[index] ?? 0;
    const poss = possession[index];
    return {
      attacks: Math.round(shot * 3 + corner * 2 + (poss == null ? 0 : poss * 0.55)),
      danger: Math.round(target * 4 + corner + (goals[index] ?? 0) * 3),
    };
  };
  const home = side(0);
  const away = side(1);
  return {
    attacks: [home.attacks, away.attacks],
    danger: [home.danger, away.danger],
    derived: true,
  };
}

export type PitchPhase = "主队进攻" | "客队进攻" | "危险进攻" | "射门" | "角球" | "中场控球" | "控球推进" | "进攻" | "防守转换" | "进球";

export function phaseFromEvent(match: Match, event?: MatchEvent): { phase: PitchPhase; side: "home" | "away" | "mid" } {
  if (!event) {
    const possession = match.stats?.possession[0];
    if (possession != null && possession >= 54) return { phase: "控球推进", side: "home" };
    if (possession != null && possession <= 46) return { phase: "控球推进", side: "away" };
    return { phase: "中场控球", side: "mid" };
  }
  const side = event.teamId === match.away.id ? "away" : "home";
  if (event.type === "goal" || event.type === "penalty" || event.type === "own-goal") return { phase: "进球", side };
  if (event.type === "corner") return { phase: "角球", side };
  if (event.type === "yellow" || event.type === "red") return { phase: "防守转换", side: side === "home" ? "away" : "home" };
  return { phase: "危险进攻", side };
}

export function livePhaseStep(match: Match, step: number): { phase: PitchPhase; side: "home" | "away" | "mid" } {
  const possession = match.stats?.possession[0];
  const shotsHome = match.stats?.shots[0] ?? 0;
  const shotsAway = match.stats?.shots[1] ?? 0;
  const homeWeight = (possession ?? 50) + shotsHome * 4;
  const awayWeight = (possession == null ? 50 : 100 - possession) + shotsAway * 4;
  const attackSide: "home" | "away" = homeWeight >= awayWeight ? "home" : "away";
  const sequence: PitchPhase[] = ["控球推进", "进攻", "危险进攻", "防守转换"];
  const phase = sequence[step % sequence.length];
  if (phase === "防守转换") return { phase, side: attackSide === "home" ? "away" : "home" };
  if (possession != null && possession > 46 && possession < 54 && phase === "控球推进") return { phase: "中场控球", side: "mid" };
  return { phase, side: attackSide };
}

export function latestKeyEvent(match: Match): MatchEvent | undefined {
  return [...match.events]
    .filter((event) => /\d/.test(event.minute || ""))
    .sort((a, b) => minuteValue(b.minute) - minuteValue(a.minute))[0];
}

export function eventLabel(match: Match, event: MatchEvent, indexFromStart: number, scoreAfter: string): string {
  const side = event.teamId === match.away.id ? "客队" : "主队";
  if (event.type === "goal" || event.type === "penalty" || event.type === "own-goal") {
    return `第${indexFromStart}个进球 (${scoreAfter}) (${side})`;
  }
  if (event.type === "yellow") return `黄牌 (${side})`;
  if (event.type === "red") return `红牌 (${side})`;
  if (event.type === "sub") return `换人 (${side})`;
  if (event.type === "corner") return `角球 (${side})`;
  return `${event.text || "比赛事件"} (${side})`;
}

export function eventIcon(type: MatchEvent["type"]): string {
  if (type === "goal" || type === "penalty" || type === "own-goal") return "⚽";
  if (type === "yellow") return "🟨";
  if (type === "red") return "🟥";
  if (type === "sub") return "🔄";
  if (type === "corner") return "🚩";
  return "•";
}
