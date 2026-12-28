export type TelegramTheme = "dark" | "light";

export interface TelegramUser {
  id?: number;
  first_name?: string;
  last_name?: string;
  username?: string;
}

interface TelegramSafeArea {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}

interface TelegramBackButton {
  show: () => void;
  hide: () => void;
  onClick: (callback: () => void) => void;
  offClick?: (callback: () => void) => void;
  isVisible?: boolean;
}

interface TelegramHaptic {
  impactOccurred: (style: "light" | "medium" | "heavy" | "rigid" | "soft") => void;
  selectionChanged?: () => void;
  notificationOccurred?: (type: "error" | "success" | "warning") => void;
}

export interface TelegramWebApp {
  ready: () => void;
  expand: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  viewportHeight?: number;
  viewportStableHeight?: number;
  safeAreaInset?: TelegramSafeArea;
  contentSafeAreaInset?: TelegramSafeArea;
  BackButton?: TelegramBackButton;
  HapticFeedback?: TelegramHaptic;
  initDataUnsafe?: { user?: TelegramUser };
  onEvent?: (event: string, callback: () => void) => void;
  offEvent?: (event: string, callback: () => void) => void;
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

const DARK_CHROME = "#0B101B";
const LIGHT_CHROME = "#F8FAFC";

let sessionStarted = false;
let backBound = false;
let backHandler: (() => void) | null = null;
let viewportBound = false;

export function getTelegramWebApp(): TelegramWebApp | null {
  if (typeof window === "undefined") return null;
  return window.Telegram?.WebApp ?? null;
}

export function telegramUserId(): string {
  const id = getTelegramWebApp()?.initDataUnsafe?.user?.id;
  return id == null ? "" : String(id);
}

export function telegramUserBadge(): string {
  const user = getTelegramWebApp()?.initDataUnsafe?.user;
  if (!user?.id) return "";
  const name = [user.first_name, user.last_name].filter(Boolean).join(" ").trim();
  const handle = user.username ? `@${user.username}` : "";
  if (name && handle) return `${name} · ${handle}`;
  return name || handle;
}

function insetValue(area: TelegramSafeArea | undefined, edge: keyof TelegramSafeArea): number {
  const value = Number(area?.[edge] ?? 0);
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

export function applyTelegramViewport(tg = getTelegramWebApp()): void {
  if (!tg || typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.add("tg-webapp");
  const stable = Number(tg.viewportStableHeight || tg.viewportHeight || 0);
  if (stable > 0) {
    root.style.setProperty("--tg-viewport-stable-height", `${Math.round(stable)}px`);
  }
  const top = Math.max(insetValue(tg.safeAreaInset, "top"), insetValue(tg.contentSafeAreaInset, "top"));
  const bottom = Math.max(insetValue(tg.safeAreaInset, "bottom"), insetValue(tg.contentSafeAreaInset, "bottom"));
  root.style.setProperty("--tg-safe-area-inset-top", `${top}px`);
  root.style.setProperty("--tg-safe-area-inset-bottom", `${bottom}px`);
  root.style.setProperty("--tg-content-safe-area-inset-top", `${insetValue(tg.contentSafeAreaInset, "top")}px`);
  root.style.setProperty("--tg-content-safe-area-inset-bottom", `${insetValue(tg.contentSafeAreaInset, "bottom")}px`);
}

export function syncTelegramChrome(theme: TelegramTheme = "dark"): void {
  const tg = getTelegramWebApp();
  if (!tg) return;
  const color = theme === "light" ? LIGHT_CHROME : DARK_CHROME;
  try {
    tg.setHeaderColor?.(color);
  } catch {
    /* older Telegram clients may reject custom header colors */
  }
  try {
    tg.setBackgroundColor?.(color);
  } catch {
    /* older Telegram clients may reject custom background colors */
  }
}

function onTelegramBackClick(): void {
  backHandler?.();
}

function bindViewport(tg: TelegramWebApp): void {
  if (viewportBound) return;
  viewportBound = true;
  const refresh = () => applyTelegramViewport(tg);
  tg.onEvent?.("viewportChanged", refresh);
  tg.onEvent?.("safeAreaChanged", refresh);
  tg.onEvent?.("contentSafeAreaChanged", refresh);
}

export function activateTelegramSession(theme: TelegramTheme = "dark"): boolean {
  const tg = getTelegramWebApp();
  if (!tg) return false;
  try {
    tg.ready();
  } catch {
    /* ignore */
  }
  try {
    tg.expand();
  } catch {
    /* ignore */
  }
  applyTelegramViewport(tg);
  syncTelegramChrome(theme);
  bindViewport(tg);
  if (tg.BackButton && !backBound) {
    try {
      tg.BackButton.onClick(onTelegramBackClick);
      backBound = true;
    } catch {
      /* ignore */
    }
  }
  sessionStarted = true;
  return true;
}

export function telegramSessionActive(): boolean {
  return sessionStarted && Boolean(getTelegramWebApp());
}

export function setTelegramBackButton(visible: boolean, onBack?: () => void): void {
  const tg = getTelegramWebApp();
  if (!tg?.BackButton) return;
  if (onBack) backHandler = onBack;
  if (!backBound) {
    try {
      tg.BackButton.onClick(onTelegramBackClick);
      backBound = true;
    } catch {
      /* ignore */
    }
  }
  try {
    if (visible) tg.BackButton.show();
    else tg.BackButton.hide();
  } catch {
    /* ignore */
  }
}

export function telegramHaptic(kind: "light" | "selection" | "warning" | "success" = "light"): void {
  const haptic = getTelegramWebApp()?.HapticFeedback;
  if (!haptic) return;
  try {
    if (kind === "selection") haptic.selectionChanged?.();
    else if (kind === "warning") haptic.notificationOccurred?.("warning");
    else if (kind === "success") haptic.notificationOccurred?.("success");
    else haptic.impactOccurred("light");
  } catch {
    /* some WebViews block haptics */
  }
}

/** 进球用 success，红牌用 warning；Telegram 不可用时回退到系统震动。 */
export function alertHaptic(kind: "goal" | "red" | "other" = "other"): void {
  const haptic = typeof window !== "undefined" ? window.Telegram?.WebApp?.HapticFeedback : undefined;
  const notice = kind === "goal" ? "success" : "warning";
  if (haptic?.notificationOccurred) {
    try {
      haptic.notificationOccurred(notice);
      return;
    } catch {
      /* fall through to the browser vibrator */
    }
  }
  try {
    navigator.vibrate?.(kind === "red" ? [80, 40, 80] : [40, 30, 40]);
  } catch {
    /* some browsers block vibration */
  }
}
