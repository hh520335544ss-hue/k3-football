import { mergeMatchEvents } from "./finish";
import { mergeMatchStats } from "./stats-store";
import { kickoffWithinMinutes, squadMarksAgree } from "./fixture-match";
import { capDetailGoals } from "./goal-fallback";
import { blankFuturePrematch, restoreFutureKickoff } from "./live-guard";
import { preserveMatchProgress } from "./live-progress";
import type { Match, MatchDetail, MatchState } from "./types";

const globalStore = globalThis as typeof globalThis & { __lvyinMatchSnapshots?: Map<string, { match: Match; at: number }> };
const snapshots = globalStore.__lvyinMatchSnapshots || new Map<string, { match: Match; at: number }>();
globalStore.__lvyinMatchSnapshots = snapshots;
const SNAP_TTL_MS = 30 * 60_000;
const STATE_RANK: Record<MatchState, number> = { other: 0, pre: 1, in: 2, post: 3 };

function isStoppedMatch(match: Pick<Match, "state" | "statusText">): boolean {
  return match.state === "other" && /^(中断|腰斩|暂停|已取消|延期)$/.test(match.statusText || "");
}

function placeholderName(value: string | undefined): boolean {
  const text = String(value || "").trim();
  return !text || text === "待定" || text === "TBD";
}

export function rememberMatchSnapshots(matches: Match[]): void {
  const now = Date.now();
  for (const match of matches) {
    if (!match?.id) continue;
    const byId = snapshots.get(match.id)?.match;
    const byEvent = match.betsEventId ? snapshots.get(`bf-${match.betsEventId}`)?.match : undefined;
    const previous = byId || (byEvent && snapshotSameFixture(match, byEvent) ? byEvent : undefined);
    const kept = restoreFutureKickoff(blankFuturePrematch(previous ? preserveMatchProgress(previous, match) : match));
    snapshots.set(match.id, { match: kept, at: now });
    if (kept.betsEventId) snapshots.set(`bf-${kept.betsEventId}`, { match: kept, at: now });
  }
  if (snapshots.size > 5000) {
    for (const [id, row] of snapshots) {
      if (now - row.at > SNAP_TTL_MS) snapshots.delete(id);
    }
  }
}

export function peekMatchSnapshot(id: string): Match | null {
  const hit = snapshots.get(id);
  if (!hit) return null;
  if (Date.now() - hit.at > SNAP_TTL_MS) {
    snapshots.delete(id);
    return null;
  }
  return hit.match;
}

function snapshotSameFixture(match: Pick<Match, "id" | "betsEventId" | "home" | "away" | "kickoff">, item: Match): boolean {
  if (item.id === match.id) return true;
  if (!kickoffWithinMinutes(match.kickoff || "", item.kickoff || "", 30)) return false;
  const side = (left: Match["home"], right: Match["home"]) => [left.name, left.nameZh].some((name) => [right.name, right.nameZh].some((other) => name && other && squadMarksAgree(name, other) && (name === other || name.toLowerCase() === other.toLowerCase())));
  const straight = side(match.home, item.home) && side(match.away, item.away);
  const swapped = side(match.home, item.away) && side(match.away, item.home);
  if (!straight && !swapped) {
    const loose = (left: string, right: string) => left && right && squadMarksAgree(left, right) && left.toLowerCase() === right.toLowerCase();
    const homeHit = [match.home.name, match.home.nameZh].some((name) => [item.home.name, item.home.nameZh, item.away.name, item.away.nameZh].some((other) => loose(name, other)));
    const awayHit = [match.away.name, match.away.nameZh].some((name) => [item.home.name, item.home.nameZh, item.away.name, item.away.nameZh].some((other) => loose(name, other)));
    if (!homeHit || !awayHit) return false;
  }
  if (match.betsEventId && item.betsEventId && match.betsEventId !== item.betsEventId) return false;
  return true;
}

export function findMatchSnapshot(match: Pick<Match, "id" | "betsEventId" | "home" | "away" | "kickoff">): Match | null {
  const direct = peekMatchSnapshot(match.id);
  if (direct && snapshotSameFixture(match, direct)) return direct;
  const byEvent = match.betsEventId ? peekMatchSnapshot(`bf-${match.betsEventId}`) : null;
  if (byEvent && snapshotSameFixture(match, byEvent)) return byEvent;
  const home = (match.home.name || match.home.nameZh || "").toLowerCase();
  const away = (match.away.name || match.away.nameZh || "").toLowerCase();
  if (placeholderName(home) || placeholderName(away)) return null;
  for (const row of snapshots.values()) {
    if (Date.now() - row.at > SNAP_TTL_MS) continue;
    if (snapshotSameFixture(match, row.match)) return row.match;
  }
  return null;
}

function richerState(detail: MatchState, snap: MatchState): MatchState {
  return STATE_RANK[snap] > STATE_RANK[detail] ? snap : detail;
}

export function detailNeedsBackfill(detail: MatchDetail, snap: Match | null): boolean {
  if (placeholderName(detail.home.name) || placeholderName(detail.home.nameZh) || placeholderName(detail.away.name) || placeholderName(detail.away.nameZh)) return true;
  if (!snap) return false;
  if (STATE_RANK[snap.state] > STATE_RANK[detail.state]) return true;
  if (snap.state !== "pre" && (detail.home.score == null || detail.away.score == null) && (snap.home.score != null || snap.away.score != null)) return true;
  if (snap.state === "in" && !detail.minute && snap.minute) return true;
  return false;
}

function pickName(detailName: string, snapName: string): string {
  return placeholderName(detailName) ? (snapName || detailName) : (detailName || snapName);
}

function isCupFinishMatch(match: Match): boolean {
  return match.finishKind === "aet" || match.finishKind === "ap" || /加时完|点球完/.test(match.statusText || "");
}

function cupScore(primary: Match, secondary: Match, side: "home" | "away"): number | null {
  if (isCupFinishMatch(primary) && primary[side].score != null) return primary[side].score;
  if (isCupFinishMatch(secondary) && secondary[side].score != null) return secondary[side].score;
  return primary[side].score ?? secondary[side].score;
}

export function overlayBoardSnapshot(detail: MatchDetail, snap: Match | null): MatchDetail {
  if (!snap) return capDetailGoals(blankFuturePrematch(detail));
  if (!snapshotSameFixture(detail, snap)) return capDetailGoals(blankFuturePrematch(detail));
  const held = preserveMatchProgress(snap, detail);
  detail = { ...detail, ...held, commentary: detail.commentary, lineups: detail.lineups, analysis: detail.analysis };
  const detailStopped = isStoppedMatch(detail);
  const state = detailStopped ? detail.state : richerState(detail.state, snap.state);
  const useSnapClock = !detailStopped && state === snap.state && (STATE_RANK[snap.state] > STATE_RANK[detail.state] || !detail.minute);
  const finished = state === "post";
  const finishText = /点球完|加时完|完场/.test(detail.statusText || "")
    ? detail.statusText
    : /点球完|加时完|完场/.test(snap.statusText || "")
      ? snap.statusText
      : "完场";
  const merged = blankFuturePrematch({
    ...detail,
    betsEventId: detail.betsEventId || snap.betsEventId,
    leagueName: detail.leagueName || snap.leagueName,
    leagueNameZh: detail.leagueNameZh || snap.leagueNameZh,
    leagueSlug: detail.leagueSlug || snap.leagueSlug,
    leagueId: detail.leagueId || snap.leagueId,
    kickoff: detail.kickoff || snap.kickoff,
    kickoffTime: detail.kickoffTime || snap.kickoffTime,
    singaporeDate: detail.singaporeDate || snap.singaporeDate,
    state,
    statusText: finished ? finishText : detailStopped ? detail.statusText : useSnapClock ? (snap.statusText || detail.statusText) : (detail.statusText || snap.statusText),
    minute: finished ? "" : detailStopped ? detail.minute : useSnapClock ? (snap.minute || detail.minute) : (detail.minute || snap.minute),
    clockSeconds: detail.clockSeconds ?? snap.clockSeconds,
    clockSyncedAt: detail.clockSyncedAt ?? snap.clockSyncedAt,
    timerRunning: detail.timerRunning ?? snap.timerRunning,
    period: detail.period || snap.period,
    htHome: detail.htHome ?? snap.htHome,
    htAway: detail.htAway ?? snap.htAway,
    finishKind: detail.finishKind || snap.finishKind,
    regularHome: detail.regularHome ?? snap.regularHome,
    regularAway: detail.regularAway ?? snap.regularAway,
    extraHome: detail.extraHome ?? snap.extraHome,
    extraAway: detail.extraAway ?? snap.extraAway,
    penaltyHome: detail.penaltyHome ?? snap.penaltyHome,
    penaltyAway: detail.penaltyAway ?? snap.penaltyAway,
    penaltyKicks: detail.penaltyKicks ?? snap.penaltyKicks,
    home: {
      ...detail.home,
      id: placeholderName(detail.home.id) ? (snap.home.id || detail.home.id) : (detail.home.id || snap.home.id),
      name: pickName(detail.home.name, snap.home.name),
      nameZh: pickName(detail.home.nameZh, snap.home.nameZh),
      logo: detail.home.logo || snap.home.logo,
      score: snap.home.score ?? (detailStopped ? detail.home.score : isCupFinishMatch(detail) || isCupFinishMatch(snap) ? cupScore(detail, snap, "home") : detail.home.score),
    },
    away: {
      ...detail.away,
      id: placeholderName(detail.away.id) ? (snap.away.id || detail.away.id) : (detail.away.id || snap.away.id),
      name: pickName(detail.away.name, snap.away.name),
      nameZh: pickName(detail.away.nameZh, snap.away.nameZh),
      logo: detail.away.logo || snap.away.logo,
      score: snap.away.score ?? (detailStopped ? detail.away.score : isCupFinishMatch(detail) || isCupFinishMatch(snap) ? cupScore(detail, snap, "away") : detail.away.score),
    },
    events: mergeMatchEvents(detail.events, snap.events, detail.home.id || snap.home.id, detail.away.id || snap.away.id),
    stats: mergeMatchStats(detail.stats, snap.stats),
    market: detail.market || snap.market || null,
    referenceLine: detail.referenceLine || snap.referenceLine,
  });
  return capDetailGoals(merged, snap);
}

export function mergeLiveSources(primary: MatchDetail, live: MatchDetail): MatchDetail {
  const primaryStopped = isStoppedMatch(primary);
  const state = primaryStopped ? primary.state : richerState(primary.state, live.state);
  const takeLive = !primaryStopped && (STATE_RANK[live.state] > STATE_RANK[primary.state] || (primary.state === "pre" && live.state !== "pre"));
  return {
    ...primary,
    betsEventId: primary.betsEventId || live.betsEventId || (live.id.startsWith("bf-") ? live.id.slice(3) : undefined),
    state,
    statusText: primaryStopped ? primary.statusText : takeLive ? (live.statusText || primary.statusText) : (primary.statusText || live.statusText),
    minute: primaryStopped ? primary.minute : takeLive ? (live.minute || primary.minute) : (primary.minute || live.minute),
    clockSeconds: takeLive ? (live.clockSeconds ?? primary.clockSeconds) : (primary.clockSeconds ?? live.clockSeconds),
    clockSyncedAt: takeLive ? (live.clockSyncedAt ?? primary.clockSyncedAt) : (primary.clockSyncedAt ?? live.clockSyncedAt),
    timerRunning: takeLive ? (live.timerRunning ?? primary.timerRunning) : (primary.timerRunning ?? live.timerRunning),
    period: takeLive ? (live.period || primary.period) : (primary.period || live.period),
    htHome: primary.htHome ?? live.htHome,
    htAway: primary.htAway ?? live.htAway,
    finishKind: primary.finishKind || live.finishKind,
    regularHome: primary.regularHome ?? live.regularHome,
    regularAway: primary.regularAway ?? live.regularAway,
    extraHome: primary.extraHome ?? live.extraHome,
    extraAway: primary.extraAway ?? live.extraAway,
    penaltyHome: primary.penaltyHome ?? live.penaltyHome,
    penaltyAway: primary.penaltyAway ?? live.penaltyAway,
    penaltyKicks: primary.penaltyKicks ?? live.penaltyKicks,
    home: {
      ...primary.home,
      name: pickName(primary.home.name, live.home.name),
      nameZh: pickName(primary.home.nameZh, live.home.nameZh),
      logo: primary.home.logo || live.home.logo,
      score: primaryStopped
        ? (primary.home.score ?? live.home.score)
        : isCupFinishMatch(primary) || isCupFinishMatch(live)
        ? cupScore(primary, live, "home")
        : (takeLive ? (live.home.score ?? primary.home.score) : (primary.home.score ?? live.home.score)),
      corners: primary.home.corners ?? live.home.corners,
    },
    away: {
      ...primary.away,
      name: pickName(primary.away.name, live.away.name),
      nameZh: pickName(primary.away.nameZh, live.away.nameZh),
      logo: primary.away.logo || live.away.logo,
      score: primaryStopped
        ? (primary.away.score ?? live.away.score)
        : isCupFinishMatch(primary) || isCupFinishMatch(live)
        ? cupScore(primary, live, "away")
        : (takeLive ? (live.away.score ?? primary.away.score) : (primary.away.score ?? live.away.score)),
      corners: primary.away.corners ?? live.away.corners,
    },
    events: mergeMatchEvents(primary.events, live.events, primary.home.id || live.home.id, primary.away.id || live.away.id),
    stats: mergeMatchStats(primary.stats, live.stats),
    lineups: primary.lineups || live.lineups,
    commentary: (primary.commentary && primary.commentary.length >= (live.commentary || []).length) ? primary.commentary : (live.commentary || primary.commentary),
    market: primary.market || live.market || null,
    referenceLine: primary.referenceLine || live.referenceLine,
  };
}

export function snapshotAsDetail(snap: Match): MatchDetail {
  return {
    ...snap,
    commentary: [],
    lineups: undefined,
    analysis: null,
  };
}
