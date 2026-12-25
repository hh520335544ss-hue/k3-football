import { loadVenueWeather } from "@/lib/weather";
import { clientKey, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const LIVE_HEADERS = { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" };

export async function GET(request: Request) {
  if (!rateLimit(`weather:${clientKey(request)}`, 60)) {
    return Response.json({ ok: false, weather: null }, { status: 429, headers: LIVE_HEADERS });
  }
  const url = new URL(request.url);
  const venue = (url.searchParams.get("venue") || "").trim().slice(0, 80);
  const city = (url.searchParams.get("city") || "").trim().slice(0, 80);
  if (!venue) return Response.json({ ok: true, weather: null }, { headers: LIVE_HEADERS });
  const weather = await loadVenueWeather(venue, city);
  return Response.json({ ok: true, weather }, { headers: LIVE_HEADERS });
}
