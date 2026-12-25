import { addChat, addGift, listChat, validMatchId } from "@/lib/chat-store";
import { clientKey, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const HEADERS = { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" };
const MAX_BODY = 4096;

export async function GET(request: Request, context: { params: Promise<{ matchId: string }> }) {
  if (!rateLimit(`chat-read:${clientKey(request)}`, 90)) {
    return Response.json({ ok: false, error: "请求过于频繁，请稍后再试", messages: [] }, { status: 429, headers: HEADERS });
  }
  const { matchId } = await context.params;
  if (!validMatchId(matchId)) {
    return Response.json({ ok: false, error: "比赛编号无效", messages: [] }, { status: 400, headers: HEADERS });
  }
  try {
    const messages = await listChat(matchId);
    return Response.json({ ok: true, messages }, { headers: HEADERS });
  } catch {
    return Response.json({ ok: false, error: "聊球暂时无法读取", messages: [] }, { status: 502, headers: HEADERS });
  }
}

export async function POST(request: Request, context: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await context.params;
  if (!validMatchId(matchId)) {
    return Response.json({ ok: false, error: "比赛编号无效" }, { status: 400, headers: HEADERS });
  }
  if (!rateLimit(`chat:${clientKey(request)}`, 30)) {
    return Response.json({ ok: false, error: "发送太频繁，请稍后再试" }, { status: 429, headers: HEADERS });
  }
  const declared = Number(request.headers.get("content-length") || "0");
  if (Number.isFinite(declared) && declared > MAX_BODY) {
    return Response.json({ ok: false, error: "发送内容过长" }, { status: 413, headers: HEADERS });
  }
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY) {
      return Response.json({ ok: false, error: "发送内容过长" }, { status: 413, headers: HEADERS });
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch {
      return Response.json({ ok: false, error: "发送内容无效" }, { status: 400, headers: HEADERS });
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return Response.json({ ok: false, error: "发送内容无效" }, { status: 400, headers: HEADERS });
    }
    const body = parsed as {
      nickname?: unknown;
      text?: unknown;
      type?: unknown;
      giftId?: unknown;
      qty?: unknown;
      target?: unknown;
    };
    const nickname = typeof body.nickname === "string" ? body.nickname : "";
    const message = body.type === "gift"
      ? await addGift(
        matchId,
        nickname,
        typeof body.giftId === "string" ? body.giftId : "",
        typeof body.qty === "number" ? body.qty : Number.NaN,
        typeof body.target === "string" ? body.target : "",
      )
      : await addChat(matchId, nickname, typeof body.text === "string" ? body.text : "");
    return Response.json({ ok: true, message }, { headers: HEADERS });
  } catch (error) {
    const message = error instanceof Error ? error.message : "发送失败";
    const status = message.includes("请") ? 400 : 502;
    return Response.json({ ok: false, error: status === 400 ? message : "发送失败" }, { status, headers: HEADERS });
  }
}
