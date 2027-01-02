export type LoopName = "live" | "list" | "odds" | "corners";

export interface LoopHealthState {
  live: number;
  list: number;
  odds: number;
  corners: number;
  watchdog: number;
  startedAt: number;
  watchdogTimer?: ReturnType<typeof setInterval>;
}

const globalHealth = globalThis as typeof globalThis & { __k3LoopHealth?: LoopHealthState };

function createHealth(): LoopHealthState {
  return { live: 0, list: 0, odds: 0, corners: 0, watchdog: 0, startedAt: Date.now() };
}

export function loopHealthSingleton(): LoopHealthState {
  globalHealth.__k3LoopHealth ??= createHealth();
  return globalHealth.__k3LoopHealth;
}

export function markLoop(name: LoopName, at = Date.now()): void {
  loopHealthSingleton()[name] = at;
}

export function loopHealthSnapshot(): Record<LoopName, number> & { watchdog: number } {
  const state = loopHealthSingleton();
  return {
    live: state.live,
    list: state.list,
    odds: state.odds,
    corners: state.corners,
    watchdog: state.watchdog,
  };
}

export function resetLoopHealthForTest(): void {
  const state = loopHealthSingleton();
  state.live = 0;
  state.list = 0;
  state.odds = 0;
  state.corners = 0;
  state.watchdog = 0;
  state.startedAt = Date.now();
}
