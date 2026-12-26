import type { AlertRule, AppSettings, CrownTrack, WatchEntry } from "./types";
import { telegramUserId } from "./telegram";

const KEYS = {
  stars: "lvyin.stars",
  alerts: "lvyin.alerts",
  crown: "lvyin.crown",
  watch: "lvyin.watch",
  settings: "lvyin.settings",
  favorites: "lvyin.favLeagues",
};

export const CLEAN_WATCH_KEY = "lvyin-clean-watch";
export const SPEED_MODE_KEY = "k3-speed-mode";
export const WAKE_LOCK_KEY = "k3-wake-lock";
const ALERT_MODE_KEY = "lvyin.alertMode";

const TELEGRAM_ISOLATED = new Set([
  KEYS.stars,
  KEYS.watch,
  KEYS.alerts,
  "lvyin.watchAlerts",
  KEYS.settings,
  ALERT_MODE_KEY,
  CLEAN_WATCH_KEY,
  SPEED_MODE_KEY,
  WAKE_LOCK_KEY,
]);

function isEmptyStored(raw: string | null): boolean {
  return raw == null || raw === "" || raw === "[]" || raw === "{}";
}

export function migrateTelegramStorage(): void {
  if (typeof window === "undefined") return;
  const id = telegramUserId();
  if (!id) return;
  const flag = `tg:${id}:migrated`;
  if (window.localStorage.getItem(flag) === "1") return;
  for (const key of TELEGRAM_ISOLATED) {
    const dest = `tg:${id}:${key}`;
    if (!isEmptyStored(window.localStorage.getItem(dest))) continue;
    const legacy = window.localStorage.getItem(key);
    if (legacy != null && legacy !== "") window.localStorage.setItem(dest, legacy);
  }
  window.localStorage.setItem(flag, "1");
}

export function scopedStorageKey(base: string): string {
  migrateTelegramStorage();
  const id = telegramUserId();
  if (!id || !TELEGRAM_ISOLATED.has(base)) return base;
  return `tg:${id}:${base}`;
}

export function loadCleanWatchPref(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(scopedStorageKey(CLEAN_WATCH_KEY)) === "1";
}

export function saveCleanWatchPref(on: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(scopedStorageKey(CLEAN_WATCH_KEY), on ? "1" : "0");
}

export function loadSpeedModePref(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(scopedStorageKey(SPEED_MODE_KEY)) === "1";
}

export function saveSpeedModePref(on: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(scopedStorageKey(SPEED_MODE_KEY), on ? "1" : "0");
}

export function loadWakeLockPref(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(scopedStorageKey(WAKE_LOCK_KEY)) === "1";
}

export function saveWakeLockPref(on: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(scopedStorageKey(WAKE_LOCK_KEY), on ? "1" : "0");
}

export function wakeLockSupported(): boolean {
  return typeof navigator !== "undefined" && Boolean((navigator as Navigator & { wakeLock?: unknown }).wakeLock);
}

export const DEFAULT_SETTINGS: AppSettings = {
  refreshSec: 15,
  sound: true,
  notifications: false,
  oddsFormat: "HK",
  demoMode: false,
  provider: "auto",
  apiFootballKey: "",
  apiSportsKey: "",
  pandascoreKey: "",
  betsapiToken: "",
  customJsonUrl: "",
  installDismissed: false,
  theme: "dark",
  goalSound: true,
  goalPopup: true,
  redSound: true,
  redPopup: true,
  cornerPopup: true,
  pinStars: true,
  alertsOnlyStars: true,
  alertMode: "stars",
  showYellow: true,
  showRank: true,
  oddsBook: "crown-bet365",
  keepAwake: false,
};

const MINI_HIDDEN_KEY = "lvyin-mini-tracker-hidden";
const MINI_COLLAPSED_KEY = "lvyin-mini-tracker-collapsed";

export function loadMiniTrackerHidden(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(MINI_HIDDEN_KEY) || "";
}
export function saveMiniTrackerHidden(id: string): void {
  if (typeof window === "undefined") return;
  if (id) window.localStorage.setItem(MINI_HIDDEN_KEY, id);
  else window.localStorage.removeItem(MINI_HIDDEN_KEY);
}
export function loadMiniTrackerCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  const raw = window.localStorage.getItem(MINI_COLLAPSED_KEY);
  if (raw == null) return window.innerWidth <= 430;
  return raw === "1";
}
export function saveMiniTrackerCollapsed(collapsed: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(MINI_COLLAPSED_KEY, collapsed ? "1" : "0");
}

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(scopedStorageKey(key));
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  localStorage.setItem(scopedStorageKey(key), JSON.stringify(value));
}

export function loadStars(): string[] {
  return read<string[]>(KEYS.stars, []);
}
export function saveStars(ids: string[]): void {
  write(KEYS.stars, ids);
}
export function loadAlerts(): AlertRule[] {
  return read<AlertRule[]>(KEYS.alerts, []);
}
export function saveAlerts(alerts: AlertRule[]): void {
  write(KEYS.alerts, alerts);
}
export function loadCrown(): Record<string, CrownTrack> {
  return read<Record<string, CrownTrack>>(KEYS.crown, {});
}
export function saveCrown(data: Record<string, CrownTrack>): void {
  write(KEYS.crown, data);
}
export function loadWatch(): WatchEntry[] {
  return read<WatchEntry[]>(KEYS.watch, []);
}
export function saveWatch(entries: WatchEntry[]): void {
  write(KEYS.watch, entries);
}
export function loadFavoriteLeagues(fallback: string[]): string[] {
  const saved = read<string[] | null>(KEYS.favorites, null);
  return Array.isArray(saved) && saved.length ? saved : fallback;
}
export function saveFavoriteLeagues(slugs: string[]): void {
  write(KEYS.favorites, slugs);
}
export function loadSettings(): AppSettings {
  const merged = { ...DEFAULT_SETTINGS, ...read<Partial<AppSettings>>(KEYS.settings, {}) };
  const storedMode = typeof window !== "undefined" ? window.localStorage.getItem(scopedStorageKey(ALERT_MODE_KEY)) : null;
  if (storedMode === "all" || storedMode === "stars" || storedMode === "major" || storedMode === "mute") {
    merged.alertMode = storedMode;
  } else if (merged.alertMode !== "all" && merged.alertMode !== "stars" && merged.alertMode !== "major" && merged.alertMode !== "mute") {
    merged.alertMode = "stars";
  } else if (!storedMode) {
    merged.alertMode = merged.alertMode || "stars";
  }
  merged.alertsOnlyStars = merged.alertMode === "stars";
  if (merged.cornerPopup == null) merged.cornerPopup = true;
  if (merged.pinStars == null) merged.pinStars = true;
  if (merged.alertMode === "mute") merged.sound = false;
  if (typeof window !== "undefined" && window.localStorage.getItem("lvyin.theme.midnight") !== "1") {
    merged.theme = "dark";
    window.localStorage.setItem("lvyin.theme.midnight", "1");
  }
  return merged;
}
export function saveSettings(settings: AppSettings): void {
  write(KEYS.settings, settings);
  if (typeof window !== "undefined" && (settings.alertMode === "all" || settings.alertMode === "stars" || settings.alertMode === "major" || settings.alertMode === "mute")) {
    window.localStorage.setItem(scopedStorageKey(ALERT_MODE_KEY), settings.alertMode);
  }
}
