import { isNewsCategory, isNewsTopic, loadNews, startNewsWarmup } from "@/lib/news";
import { clientKey, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  startNewsWarmup();
  if (!rateLimit(`news:${clientKey(request)}`, 40)) {
    return Response.json({ ok: false, error: "请求过于频繁，请稍后再试" }, { status: 429 });
  }
  const url = new URL(request.url);
  const category = url.searchParams.get("category") || "all";
  const topic = url.searchParams.get("topic") || "all";
  if (!isNewsCategory(category)) {
    return Response.json({ ok: false, error: "新闻分类无效" }, { status: 400 });
  }
  if (!isNewsTopic(topic)) {
    return Response.json({ ok: false, error: "新闻话题无效" }, { status: 400 });
  }
  const fresh = url.searchParams.get("refresh") === "1";
  try {
    const payload = await loadNews(category, topic, fresh);
    return Response.json({
      ok: true,
      category,
      topic,
      timezone: "Asia/Singapore",
      fetchedAt: payload.fetchedAt,
      source: payload.source,
      warning: payload.warning,
      items: payload.items,
    });
  } catch {
    return Response.json({ ok: false, error: "新闻暂时无法读取", items: [] }, { status: 502 });
  }
}
