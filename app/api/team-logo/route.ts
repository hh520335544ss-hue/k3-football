import { clientKey, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const ALLOWED_HOSTS = new Set([
  "lsm-static-prod.livescore.com",
  "assets.b365api.com",
  "a.espncdn.com",
  "media.api-sports.io",
]);

const logoCache = new Map<string, { type: string; body: ArrayBuffer; at: number }>();
const missCache = new Map<string, number>();
const inflight = new Map<string, Promise<{ type: string; body: ArrayBuffer } | null>>();
const CACHE_MS = 86_400_000;
const MISS_MS = 5 * 60_000;
const CACHE_MAX = 150;
const CACHE_BYTES_MAX = 15 * 1024 * 1024;
const MAX_BYTES = 400_000;
const MAX_SRC = 500;
const UPSTREAM_MS = 3000;
const CONCURRENCY = 6;
let active = 0;
const waiters: Array<() => void> = [];
let cachedBytes = 0;

const IMAGE_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "public, max-age=86400, immutable",
  "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
};

const FALLBACK_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <path d="M32 4 56 14v18c0 14-10 24-24 28C18 56 8 46 8 32V14z" fill="#152033"/>
  <path d="M32 8 52 16v15c0 12-8 20-20 24-12-4-20-12-20-24V16z" fill="none" stroke="#F5B731" stroke-width="2"/>
  <text x="32" y="39" text-anchor="middle" fill="#F5B731" font-size="22" font-weight="800" font-family="sans-serif">队</text>
</svg>`;

function allowedUrl(raw: string): URL | null {
  if (!raw || raw.length > MAX_SRC) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return null;
    if (!ALLOWED_HOSTS.has(url.hostname)) return null;
    if (url.username || url.password) return null;
    if (url.port && url.port !== "443") return null;
    if (!/\.(png|jpg|jpeg|webp)$/i.test(url.pathname) && !url.pathname.includes("/teamlogos/") && !url.pathname.includes("/images/team/") && !url.pathname.includes("/medium/")) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

function sniffImage(body: ArrayBuffer): string | null {
  const bytes = new Uint8Array(body);
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
    return "image/webp";
  }
  return null;
}

function imageResponse(type: string, body: ArrayBuffer | string, cache = true): Response {
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": type,
      ...IMAGE_HEADERS,
      "Cache-Control": cache ? IMAGE_HEADERS["Cache-Control"] : "public, max-age=120",
    },
  });
}

function fallbackResponse(): Response {
  return imageResponse("image/svg+xml; charset=utf-8", FALLBACK_SVG, false);
}

function rememberMiss(key: string): void {
  if (missCache.size >= CACHE_MAX) {
    const oldest = missCache.keys().next().value;
    if (oldest) missCache.delete(oldest);
  }
  missCache.set(key, Date.now());
}

function evictLogo(): void {
  while (logoCache.size > CACHE_MAX || cachedBytes > CACHE_BYTES_MAX) {
    const oldest = logoCache.keys().next().value;
    if (!oldest) break;
    const hit = logoCache.get(oldest);
    logoCache.delete(oldest);
    cachedBytes -= hit?.body.byteLength || 0;
  }
  if (cachedBytes < 0) cachedBytes = 0;
}

function rememberLogo(key: string, type: string, body: ArrayBuffer): void {
  const previous = logoCache.get(key);
  if (previous) cachedBytes -= previous.body.byteLength;
  logoCache.delete(key);
  logoCache.set(key, { type, body, at: Date.now() });
  cachedBytes += body.byteLength;
  evictLogo();
}

async function withSlot<T>(job: () => Promise<T>): Promise<T> {
  if (active >= CONCURRENCY) {
    await new Promise<void>((resolve) => waiters.push(resolve));
  }
  active += 1;
  try {
    return await job();
  } finally {
    active -= 1;
    waiters.shift()?.();
  }
}

async function fetchAllowed(start: URL): Promise<{ url: URL; body: ArrayBuffer } | null> {
  let current = start;
  for (let hop = 0; hop < 3; hop += 1) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), UPSTREAM_MS);
    try {
      const upstream = await fetch(current, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; LvyinDingpan/1.0)", Accept: "image/png,image/jpeg,image/webp" },
        redirect: "manual",
        cache: "force-cache",
        signal: ctrl.signal,
      });
      if (upstream.status >= 300 && upstream.status < 400) {
        const location = upstream.headers.get("location");
        if (!location) return null;
        const next = allowedUrl(new URL(location, current).href);
        if (!next) return null;
        current = next;
        continue;
      }
      if (!upstream.ok) return null;
      const declared = Number(upstream.headers.get("content-length") || "0");
      if (Number.isFinite(declared) && declared > MAX_BYTES) return null;
      const body = await upstream.arrayBuffer();
      if (body.byteLength < 200 || body.byteLength > MAX_BYTES) return null;
      return { url: current, body };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

async function loadLogo(target: URL): Promise<{ type: string; body: ArrayBuffer } | null> {
  const key = target.href;
  const pending = inflight.get(key);
  if (pending) return pending;
  const job = withSlot(async () => {
    const fetched = await fetchAllowed(target);
    const type = fetched ? sniffImage(fetched.body) : null;
    if (!fetched || !type) return null;
    return { type, body: fetched.body };
  }).finally(() => {
    inflight.delete(key);
  });
  inflight.set(key, job);
  return job;
}

export async function GET(request: Request) {
  const src = new URL(request.url).searchParams.get("src") || "";
  const target = allowedUrl(src);
  if (!target) return fallbackResponse();

  const cached = logoCache.get(target.href);
  if (cached && Date.now() - cached.at < CACHE_MS) {
    logoCache.delete(target.href);
    logoCache.set(target.href, cached);
    return imageResponse(cached.type, cached.body);
  }
  const missed = missCache.get(target.href);
  if (missed && Date.now() - missed < MISS_MS) return fallbackResponse();

  if (!rateLimit(`logo:${clientKey(request)}`, 2400)) {
    return fallbackResponse();
  }

  const loaded = await loadLogo(target);
  if (!loaded) {
    rememberMiss(target.href);
    return fallbackResponse();
  }
  rememberLogo(target.href, loaded.type, loaded.body);
  return imageResponse(loaded.type, loaded.body);
}
