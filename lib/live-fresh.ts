import type { LiveTick, Match, ScoreboardPayload } from "./types";

export const LIVE_MAX_AGE_MS = 90_000;

export function stampAgeMs(value: number | string | null | undefined, now = Date.now()): number {
  if (typeof value === "number" && Number.isFinite(value)) return now - value;
  if (typeof value === "string" && value) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return now - parsed;
  }
  return Number.POSITIVE_INFINITY;
}

export function isFreshLiveStamp(value: number | string | null | undefined, now = Date.now()): boolean {
  return stampAgeMs(value, now) <= LIVE_MAX_AGE_MS;
}

export function freshLiveTicks(ticks: LiveTick[], fetchedAt?: string, now = Date.now()): LiveTick[] {
  if (fetchedAt && !isFreshLiveStamp(fetchedAt, now)) return [];
  return ticks.filter((tick) => tick.clockSyncedAt == null || isFreshLiveStamp(tick.clockSyncedAt, now));
}

export function withoutStaleLive(payload: ScoreboardPayload, now = Date.now()): ScoreboardPayload {
  const boardFresh = isFreshLiveStamp(payload.fetchedAt, now);
  const matches = payload.matches.filter((match) => matchLiveTrusted(match, payload.fetchedAt, now));
  if (boardFresh && matches.length === payload.matches.length) return { ...payload, stale: false };
  return {
    ...payload,
    cached: true,
    stale: !boardFresh || Boolean(payload.stale),
    matches,
    liveCount: matches.filter((match) => match.state === "in").length,
  };
}

export function tickIsFresh(tick: Pick<LiveTick, "clockSyncedAt">, now = Date.now()): boolean {
  return tick.clockSyncedAt == null || isFreshLiveStamp(tick.clockSyncedAt, now);
}

export function matchLiveTrusted(match: Pick<Match, "state" | "clockSyncedAt">, fetchedAt?: string, now = Date.now()): boolean {
  if (match.state !== "in") return true;
  if (fetchedAt && !isFreshLiveStamp(fetchedAt, now)) return false;
  return match.clockSyncedAt == null || isFreshLiveStamp(match.clockSyncedAt, now);
}
