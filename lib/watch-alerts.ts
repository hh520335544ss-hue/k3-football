import { scopedStorageKey } from "./storage";

export interface WatchAlertPref {
  nil70: boolean;
  lineJump: boolean;
  redHaptic: boolean;
}

const KEY = "lvyin.watchAlerts";

const EMPTY: WatchAlertPref = { nil70: false, lineJump: false, redHaptic: false };

function storageKey(): string {
  return scopedStorageKey(KEY);
}

export function loadWatchAlerts(): Record<string, WatchAlertPref> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(storageKey());
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<WatchAlertPref>>;
    const next: Record<string, WatchAlertPref> = {};
    for (const [id, value] of Object.entries(parsed || {})) {
      next[id] = {
        nil70: Boolean(value?.nil70),
        lineJump: Boolean(value?.lineJump),
        redHaptic: Boolean(value?.redHaptic),
      };
    }
    return next;
  } catch {
    return {};
  }
}

export function loadMatchWatchAlert(matchId: string): WatchAlertPref {
  return loadWatchAlerts()[matchId] || { ...EMPTY };
}

export function saveMatchWatchAlert(matchId: string, pref: WatchAlertPref): void {
  if (typeof window === "undefined") return;
  const all = loadWatchAlerts();
  if (!pref.nil70 && !pref.lineJump && !pref.redHaptic) delete all[matchId];
  else all[matchId] = pref;
  window.localStorage.setItem(storageKey(), JSON.stringify(all));
}
