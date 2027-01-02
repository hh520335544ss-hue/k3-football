import { betsBudgetSnapshot, betsCoolingDown } from "@/lib/bets-client";
import { boardCacheKey, peekBoardBytes } from "@/lib/board-swr";
import { warmTimerSnapshot } from "@/lib/board-warm";
import { loopHealthSnapshot } from "@/lib/loop-health";
import { loopLagSnapshot } from "@/lib/loop-lag";
import { marketLockSnapshot } from "@/lib/market";
import { formatSingaporeDate } from "@/lib/time";
import { APP_VERSION } from "@/lib/version";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function iso(at: number): string | null {
  return at ? new Date(at).toISOString() : null;
}

export async function GET() {
  const date = formatSingaporeDate();
  const key = boardCacheKey({
    sport: "football",
    date,
    tab: "",
    provider: "auto",
    tokenHint: "hosted:hosted",
  });
  const snapshot = peekBoardBytes(key);
  const loops = loopHealthSnapshot();
  const budget = betsBudgetSnapshot();
  const locks = marketLockSnapshot();
  const timers = warmTimerSnapshot();
  const lag = loopLagSnapshot();
  return Response.json({
    ok: true,
    version: APP_VERSION,
    now: new Date().toISOString(),
    snapshot: {
      date,
      generatedAt: snapshot?.generatedAt || null,
      fetchedAt: snapshot?.fetchedAt || null,
    },
    loops: {
      live: iso(loops.live),
      list: iso(loops.list),
      odds: iso(loops.odds),
      corners: iso(loops.corners),
      watchdog: iso(loops.watchdog),
    },
    betsapi: {
      remaining: budget.remaining,
      limit: budget.limit,
      minute: budget.minute,
      active: budget.active,
      waiters: budget.waiters,
      inflight: budget.inflight,
      coolingDown: betsCoolingDown(),
    },
    locks: {
      backfillBusy: locks.backfillBusy,
      cornerBusy: locks.cornerBusy,
    },
    timers,
    eventLoop: lag,
  }, {
    headers: { "Cache-Control": "no-store" },
  });
}
