import { diffTicks, getLiveFast, watchLiveFast } from "@/lib/live-fast";
import { hostedPaidKey } from "@/lib/paid-access";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import type { LiveTick } from "@/lib/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function tokenFrom(request: Request): Promise<string> {
  const personal = request.headers.get("x-betsapi-token")?.trim() || "";
  if (personal && personal.length <= 120) return personal;
  return hostedPaidKey(request, process.env.BETSAPI_TOKEN);
}

export async function GET(request: Request) {
  if (!rateLimit(`stream:${clientKey(request)}`, 20)) {
    return new Response("请求过于频繁，请稍后再试", { status: 429 });
  }
  const token = await tokenFrom(request);
  const encoder = new TextEncoder();
  let stop: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  let previous: LiveTick[] = [];

  const shutdown = () => {
    if (heartbeat) clearInterval(heartbeat);
    heartbeat = null;
    stop?.();
    stop = null;
  };

  const stream = new ReadableStream({
    start(controller) {
      try {
        controller.enqueue(encoder.encode(`: connected\n\n`));
      } catch {
        shutdown();
      }
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          shutdown();
        }
      };
      stop = watchLiveFast(token, (snapshot) => {
        const changed = previous.length ? diffTicks(previous, snapshot.ticks) : snapshot.ticks;
        previous = snapshot.ticks;
        const stale = Boolean(snapshot.stale);
        send(previous.length && changed.length !== snapshot.ticks.length ? "diff" : "snapshot", {
          source: snapshot.source,
          fetchedAt: new Date(snapshot.at).toISOString(),
          stale,
          ticks: stale ? [] : changed,
          liveIds: stale ? [] : snapshot.ticks.map((tick) => tick.id),
        });
      });
      heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: ping\n\n`));
        } catch {
          shutdown();
        }
      }, 15_000);
      request.signal.addEventListener("abort", () => {
        shutdown();
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      });
    },
    cancel() {
      shutdown();
    },
  });

  void getLiveFast(token).catch(() => undefined);

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
      Connection: "keep-alive",
    },
  });
}
