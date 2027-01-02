export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.npm_lifecycle_event !== "build" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { warmFootballBoard } = await import("@/lib/ensure-warm");
    const { startNewsWarmup } = await import("@/lib/news");
    const { startLoopLagMonitor } = await import("@/lib/loop-lag");
    startLoopLagMonitor();
    // v2.7.4: wait for the first board snapshot (max 20 s) before warming the rest.
    await Promise.race([
      warmFootballBoard(),
      new Promise<void>((resolve) => setTimeout(resolve, 20_000)),
    ]);
    startNewsWarmup();
    setTimeout(() => void warmBoard().catch(() => undefined), 1500);
  }
  // v2.5.9: do not block startup on the DB ping.
  void import("@/lib/db").then(({ sql }) => sql("select 1")).catch(() => undefined);
}

// Warm the football board cache in the background so the first visitor after a
// restart or free-tier wake-up gets a cached response instead of a cold 10 s+ load.
export async function warmBoard() {
  const port = process.env.PORT || "3000";
  const base = `http://127.0.0.1:${port}`;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      const res = await fetch(`${base}/api/version`, { cache: "no-store" });
      if (res.ok) break;
    } catch {
      /* server not listening yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  const { formatSingaporeDate, shiftSingaporeDate } = await import("@/lib/time");
  const today = formatSingaporeDate();
  for (const day of [today, shiftSingaporeDate(today, 1)]) {
    try {
      await fetch(`${base}/api/matches?date=${day}&provider=auto&sport=football`, { cache: "no-store" });
    } catch {
      /* best effort */
    }
  }
  try {
    await fetch(`${base}/api/live-fast`, { cache: "no-store" });
  } catch {
    /* best effort */
  }
}
