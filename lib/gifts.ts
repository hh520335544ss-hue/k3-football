export type GiftTarget = "all" | "home" | "away";
export type GiftQty = 1 | 5 | 10;

export interface GiftItem {
  id: string;
  emoji: string;
  name: string;
  cost: number;
}

export const GIFTS: GiftItem[] = [
  { id: "ball", emoji: "⚽", name: "助威足球", cost: 0 },
  { id: "applause", emoji: "👏", name: "全场掌声", cost: 10 },
  { id: "cheer", emoji: "🍺", name: "干杯庆祝", cost: 20 },
  { id: "fire", emoji: "🔥", name: "燃爆全场", cost: 50 },
  { id: "trophy", emoji: "🏆", name: "冠军奖杯", cost: 99 },
  { id: "rocket", emoji: "🚀", name: "绝杀火箭", cost: 199 },
  { id: "crown", emoji: "👑", name: "球王皇冠", cost: 520 },
  { id: "fireworks", emoji: "🎆", name: "冠军烟花", cost: 999 },
];

export const GIFT_TARGETS: Array<{ id: GiftTarget; label: string; short: string }> = [
  { id: "all", label: "全场助威", short: "全场" },
  { id: "home", label: "支持主队", short: "主队" },
  { id: "away", label: "支持客队", short: "客队" },
];

export const GIFT_QTYS: GiftQty[] = [1, 5, 10];

export function giftById(id: string): GiftItem | undefined {
  return GIFTS.find((gift) => gift.id === id);
}

export function isGiftTarget(value: string): value is GiftTarget {
  return value === "all" || value === "home" || value === "away";
}

export function isGiftQty(value: number): value is GiftQty {
  return value === 1 || value === 5 || value === 10;
}

export function giftTargetLabel(target: GiftTarget | undefined): string {
  return GIFT_TARGETS.find((item) => item.id === target)?.short || "全场";
}

export function giftLine(giftId: string, qty: number, target: GiftTarget): string {
  const gift = giftById(giftId);
  if (!gift) return "";
  return `为 ${giftTargetLabel(target)} 送出 ${gift.emoji} ${gift.name} ×${qty}`;
}

export function giftCost(giftId: string, qty: number): number {
  const gift = giftById(giftId);
  if (!gift) return Number.POSITIVE_INFINITY;
  return gift.cost * qty;
}

export function isBigGift(giftId: string | undefined): boolean {
  const gift = giftId ? giftById(giftId) : undefined;
  return Boolean(gift && gift.cost >= 99);
}

export const GIFT_ART: Record<string, string> = {
  ball: "/images/gifts/football.png",
  trophy: "/images/gifts/trophy.png",
  rocket: "/images/gifts/rocket.png",
  crown: "/images/gifts/crown.png",
};

export function giftArt(giftId: string | undefined): string {
  return giftId ? GIFT_ART[giftId] || "" : "";
}
