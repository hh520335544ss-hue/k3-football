const hits = new Map<string, number[]>();
const KEY_MAX = 3000;

function prune(now: number, windowMs: number): void {
  if (hits.size <= KEY_MAX) return;
  for (const [key, times] of hits) {
    const recent = times.filter((stamp) => now - stamp < windowMs);
    if (!recent.length) hits.delete(key);
    else hits.set(key, recent);
  }
  while (hits.size > KEY_MAX) {
    const oldest = hits.keys().next().value;
    if (!oldest) break;
    hits.delete(oldest);
  }
}

export function rateLimit(key: string, limit = 180, windowMs = 60_000): boolean {
  const now = Date.now();
  prune(now, windowMs);
  const recent = (hits.get(key) || []).filter((stamp) => now - stamp < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

export function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim().slice(0, 80) || "anon";
  return (request.headers.get("x-real-ip") || "anon").slice(0, 80);
}
