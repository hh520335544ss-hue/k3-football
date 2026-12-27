import { ensureFootballWarmup } from "@/lib/ensure-warm";
import { getLiveFast } from "@/lib/live-fast";
import { freshLiveTicks, isFreshLiveStamp } from "@/lib/live-fresh";
import { hostedPaidKey, rememberMatchIds } from "@/lib/paid-access";
import { clientKey, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const LIVE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

async function tokenFrom(request: Request): Promise<string> {
  const personal = request.headers.get("x-betsapi-token")?.trim() || "";
  if (personal && personal.length <= 120) return personal;
  return hostedPaidKey(request, process.env.BETSAPI_TOKEN);
}

export async function GET(request: Request) {
  ensureFootballWarmup();
  if (!rateLimit(`fast:${clientKey(request)}`, 180)) {
    return Response.json({ ok: false, error: "请求过于频繁，请稍后再试" }, { status: 429, headers: LIVE_HEADERS });
  }
  try {
    const snapshot = await getLiveFast(await tokenFrom(request));
    const fetchedAt = new Date(snapshot.at).toISOString();
    const stale = Boolean(snapshot.stale) || !isFreshLiveStamp(fetchedAt);
    const ticks = freshLiveTicks(snapshot.ticks, fetchedAt);
    rememberMatchIds(ticks);
    return Response.json(
      {
        ok: true,
        source: snapshot.source,
        fetchedAt,
        stale,
        ticks,
      },
      { headers: LIVE_HEADERS },
    );
  } catch {
    return Response.json({ ok: false, error: "即时比分暂时无法读取", ticks: [] }, { status: 502, headers: LIVE_HEADERS });
  }
}
