const globalLag = globalThis as typeof globalThis & {
  __k3LoopLag?: { lagMs: number; maxLagMs: number; timer?: ReturnType<typeof setInterval> };
};

function state() {
  globalLag.__k3LoopLag ??= { lagMs: 0, maxLagMs: 0 };
  return globalLag.__k3LoopLag;
}

export function loopLagSnapshot(): { lagMs: number; maxLagMs: number } {
  const current = state();
  return { lagMs: current.lagMs, maxLagMs: current.maxLagMs };
}

export function startLoopLagMonitor(): void {
  const current = state();
  if (current.timer) return;
  let expected = Date.now() + 1_000;
  current.timer = setInterval(() => {
    const now = Date.now();
    const lag = Math.max(0, now - expected);
    current.lagMs = lag;
    if (lag > current.maxLagMs) current.maxLagMs = lag;
    if (lag >= 2_000) console.info(`[watchdog] event-loop lag ${lag}ms`);
    expected = now + 1_000;
  }, 1_000);
  current.timer.unref?.();
}
