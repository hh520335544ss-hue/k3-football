export type AlertMode = "all" | "stars" | "major" | "mute";

const ALERT_MODE_KEY = "lvyin.alertMode";

let audioCtx: AudioContext | null = null;

export function loadAlertMode(): AlertMode {
  if (typeof window === "undefined") return "stars";
  const raw = window.localStorage.getItem(ALERT_MODE_KEY);
  if (raw === "all" || raw === "stars" || raw === "major" || raw === "mute") return raw;
  return "stars";
}

export function saveAlertMode(mode: AlertMode): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(ALERT_MODE_KEY, mode);
}

export function unlockAlertAudio(): void {
  try {
    const Ctx = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") void audioCtx.resume();
  } catch {
    /* autoplay stays locked until a tap */
  }
}

function context(): AudioContext | null {
  unlockAlertAudio();
  return audioCtx;
}

function tone(ctx: AudioContext, frequency: number, start: number, duration: number, type: OscillatorType, gainValue: number): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(gainValue, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

export function playGoalWhistle(): void {
  const ctx = context();
  if (!ctx) return;
  const now = ctx.currentTime;
  tone(ctx, 1860, now, 0.16, "square", 0.045);
  tone(ctx, 1480, now + 0.12, 0.22, "square", 0.04);
  try {
    navigator.vibrate?.([35, 40, 35]);
  } catch {
    /* vibration may be blocked */
  }
}

export function playRedCardChime(): void {
  const ctx = context();
  if (!ctx) return;
  const now = ctx.currentTime;
  tone(ctx, 420, now, 0.14, "triangle", 0.07);
  tone(ctx, 280, now + 0.16, 0.22, "sawtooth", 0.05);
  try {
    navigator.vibrate?.([80]);
  } catch {
    /* vibration may be blocked */
  }
}

export function playStrongRedAlert(): void {
  const ctx = context();
  if (ctx) {
    const now = ctx.currentTime;
    tone(ctx, 520, now, 0.12, "square", 0.09);
    tone(ctx, 240, now + 0.14, 0.28, "sawtooth", 0.08);
    tone(ctx, 180, now + 0.42, 0.22, "square", 0.07);
  }
  try {
    navigator.vibrate?.([120, 40, 160, 40, 180]);
  } catch {
    /* vibration may be blocked */
  }
}

export function playCornerChime(): void {
  const ctx = context();
  if (!ctx) return;
  const now = ctx.currentTime;
  tone(ctx, 980, now, 0.08, "sine", 0.05);
  tone(ctx, 1320, now + 0.09, 0.12, "triangle", 0.04);
  try {
    navigator.vibrate?.([24]);
  } catch {
    /* vibration may be blocked */
  }
}

export function alertModeLabel(mode: AlertMode): string {
  if (mode === "all") return "全部";
  if (mode === "mute") return "静音";
  return "仅我关注";
}
