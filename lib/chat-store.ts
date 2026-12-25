import { sql } from "./db";
import { giftById, giftLine, isGiftQty, isGiftTarget, type GiftTarget } from "./gifts";
import type { ChatMessage } from "./types";

const MATCH_ID = /^(?:ls-|bf-|af-)?[a-z0-9-]{1,40}$/i;

export function validMatchId(id: string): boolean {
  return MATCH_ID.test(id);
}

function cleanNickname(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, 16);
}

function cleanText(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, 200);
}

type ChatRow = {
  id: string;
  match_id: string;
  nickname: string;
  body: string;
  created_at: string | Date;
  kind?: string | null;
  gift_id?: string | null;
  gift_qty?: number | null;
  gift_target?: string | null;
};

function toMessage(row: ChatRow): ChatMessage {
  const gift = row.kind === "gift" && row.gift_id && giftById(row.gift_id);
  const target = row.gift_target && isGiftTarget(row.gift_target) ? row.gift_target : "all";
  return {
    id: row.id,
    matchId: row.match_id,
    nickname: row.nickname,
    text: row.body,
    createdAt: new Date(row.created_at).toISOString(),
    kind: gift ? "gift" : "text",
    giftId: gift ? row.gift_id || undefined : undefined,
    giftQty: gift ? row.gift_qty || 1 : undefined,
    giftTarget: gift ? target : undefined,
  };
}

export async function listChat(matchId: string): Promise<ChatMessage[]> {
  const rows = await sql<ChatRow>(
    "select id, match_id, nickname, body, created_at, kind, gift_id, gift_qty, gift_target from chat_messages where match_id = $1 order by created_at asc limit 120",
    [matchId],
  );
  return rows.map(toMessage);
}

export async function addChat(matchId: string, nicknameRaw: string, textRaw: string): Promise<ChatMessage> {
  const nickname = cleanNickname(nicknameRaw) || "绿茵球迷";
  const text = cleanText(textRaw);
  if (!text) throw new Error("请输入聊天内容");
  if (/https?:\/\/|www\.|微信|qq\s*[:：]|电话|1\d{10}/i.test(text)) {
    throw new Error("请勿发表广告或联系方式");
  }
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const rows = await sql<ChatRow>(
    "insert into chat_messages (id, match_id, nickname, body, kind) values ($1, $2, $3, $4, 'text') returning id, match_id, nickname, body, created_at, kind, gift_id, gift_qty, gift_target",
    [id, matchId, nickname, text],
  );
  await trimChat(matchId);
  return toMessage(rows[0]);
}

async function trimChat(matchId: string): Promise<void> {
  await sql(
    `delete from chat_messages
     where match_id = $1
       and id not in (
         select id from chat_messages where match_id = $1 order by created_at desc limit 200
       )`,
    [matchId],
  );
}

export async function addGift(
  matchId: string,
  nicknameRaw: string,
  giftIdRaw: string,
  qtyRaw: number,
  targetRaw: string,
): Promise<ChatMessage> {
  const nickname = cleanNickname(nicknameRaw) || "绿茵球迷";
  const gift = giftById(giftIdRaw);
  const qty = Number(qtyRaw);
  if (!gift) throw new Error("请选择礼物");
  if (!isGiftQty(qty)) throw new Error("请选择礼物数量");
  if (!isGiftTarget(targetRaw)) throw new Error("请选择助威对象");
  const target: GiftTarget = targetRaw;
  const text = giftLine(gift.id, qty, target);
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const rows = await sql<ChatRow>(
    "insert into chat_messages (id, match_id, nickname, body, kind, gift_id, gift_qty, gift_target) values ($1, $2, $3, $4, 'gift', $5, $6, $7) returning id, match_id, nickname, body, created_at, kind, gift_id, gift_qty, gift_target",
    [id, matchId, nickname, text, gift.id, qty, target],
  );
  await trimChat(matchId);
  return toMessage(rows[0]);
}
