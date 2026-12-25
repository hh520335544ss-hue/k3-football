import { clientKey, rateLimit } from "@/lib/rate-limit";
import { loadStandings } from "@/lib/standings";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!rateLimit(clientKey(request))) {
    return Response.json({ ok: false, error: "请求过于频繁，请稍后再试" }, { status: 429 });
  }
  const slug = new URL(request.url).searchParams.get("slug") || "";
  try {
    const table = await loadStandings(slug);
    return Response.json({ ok: true, ...table });
  } catch (error) {
    const message = error instanceof Error ? error.message : "积分榜读取失败";
    const status = message === "联赛参数无效" ? 400 : 502;
    return Response.json({ ok: false, error: message, rows: [] }, { status });
  }
}
