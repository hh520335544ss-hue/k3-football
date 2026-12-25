import { getIdentity } from "../cursor/identity";
import { loadBetsFootballBoard } from "./bets-football";
import { loadScoreboard } from "./espn";
import { loadLiveScoreBoard } from "./livescore";
import { formatSingaporeDate, isValidYmd, shiftSingaporeDate } from "./time";

export async function viewerVerified(request: Request): Promise<boolean> {
  const identity = await getIdentity(request);
  return identity.verified;
}

export async function hostedPaidKey(request: Request, value: string | undefined): Promise<string> {
  const key = value?.trim() || "";
  if (!key) return "";
  return (await viewerVerified(request)) ? key : "";
}

const known = new Map<string, number>();
const KNOWN_TTL_MS = 30 * 60_000;

export function rememberMatchIds(matches: Array<{ id: string; betsEventId?: string }>): void {
  const until = Date.now() + KNOWN_TTL_MS;
  for (const match of matches) {
    if (match.id) known.set(match.id, until);
    if (match.betsEventId) known.set(`bf-${match.betsEventId}`, until);
  }
  if (known.size > 4000) {
    const now = Date.now();
    for (const [id, expiry] of known) {
      if (expiry <= now) known.delete(id);
    }
  }
}

export function isKnownMatchId(id: string): boolean {
  const until = known.get(id);
  if (!until) return false;
  if (until <= Date.now()) {
    known.delete(id);
    return false;
  }
  return true;
}

export function validOddsMatchId(id: string): boolean {
  return /^(?:bf-|ls-)?\d{1,12}$/.test(id);
}

async function warmBoardIds(date: string, token: string): Promise<void> {
  const today = formatSingaporeDate();
  const includeLive = date === today;
  const [bets, liveScore, espn] = await Promise.allSettled([
    token ? loadBetsFootballBoard(date, token) : Promise.resolve([]),
    loadLiveScoreBoard("soccer", date, includeLive),
    loadScoreboard(date, includeLive),
  ]);
  if (bets.status === "fulfilled") rememberMatchIds(bets.value);
  if (liveScore.status === "fulfilled") rememberMatchIds(liveScore.value);
  if (espn.status === "fulfilled") rememberMatchIds(espn.value.matches);
}

export async function confirmOddsMatchId(id: string, date: string, token: string): Promise<boolean> {
  if (isKnownMatchId(id)) return true;
  const today = formatSingaporeDate();
  const requested = isValidYmd(date) ? date : today;
  const days = new Set([requested, today]);
  if (requested === today) days.add(shiftSingaporeDate(today, -1));
  for (const day of days) {
    await warmBoardIds(day, token);
    if (isKnownMatchId(id)) return true;
  }
  return false;
}
