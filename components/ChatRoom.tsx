"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  GIFTS,
  GIFT_QTYS,
  GIFT_TARGETS,
  giftArt,
  giftById,
  giftCost,
  giftLine,
  isBigGift,
  type GiftQty,
  type GiftTarget,
} from "@/lib/gifts";
import { playerNameZh } from "@/lib/player-zh";
import type { ChatMessage, Match } from "@/lib/types";
import { telegramHaptic } from "@/lib/telegram";
import { safeFetchJson } from "@/lib/safe-fetch";

const EMOJIS = ["⚽", "🔥", "👏", "😱", "💪", "😂"];
const NICK_KEY = "lvyin-chat-nick";
const DANMAKU_KEY = "lvyin-chat-danmaku";
const COIN_KEY = "lvyin-fan-coins";
const CLAIM_KEY = "lvyin-fan-coins-claim";
const START_COINS = 1000;
const DAILY_COINS = 500;

const FAN_PREFIX = ["绿茵", "边路", "禁区", "看台", "中场", "角旗", "门线", "替补席"];
const FAN_SUFFIX = ["球迷", "观察员", "盯盘手", "解说迷", "老铁", "新援", "队长", "门将"];

function randomNickname(): string {
  const prefix = FAN_PREFIX[Math.floor(Math.random() * FAN_PREFIX.length)];
  const suffix = FAN_SUFFIX[Math.floor(Math.random() * FAN_SUFFIX.length)];
  const num = String(Math.floor(10 + Math.random() * 89));
  return `${prefix}${suffix}${num}`;
}

export function loadNickname(): string {
  if (typeof window === "undefined") return "绿茵球迷";
  const saved = window.localStorage.getItem(NICK_KEY)?.trim();
  if (saved) return saved.slice(0, 16);
  const next = randomNickname();
  window.localStorage.setItem(NICK_KEY, next);
  return next;
}

export function loadDanmakuPref(): boolean {
  if (typeof window === "undefined") return true;
  const saved = window.localStorage.getItem(DANMAKU_KEY);
  return saved == null ? true : saved === "1";
}

export function saveDanmakuPref(on: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(DANMAKU_KEY, on ? "1" : "0");
  window.dispatchEvent(new CustomEvent("lvyin-danmaku", { detail: on }));
}

function singaporeDay(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore" }).format(new Date());
}

function loadCoins(): number {
  if (typeof window === "undefined") return START_COINS;
  const raw = window.localStorage.getItem(COIN_KEY);
  if (raw == null) {
    window.localStorage.setItem(COIN_KEY, String(START_COINS));
    return START_COINS;
  }
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : START_COINS;
}

function saveCoins(value: number): void {
  window.localStorage.setItem(COIN_KEY, String(Math.max(0, Math.floor(value))));
}

function timeLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Singapore",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function levelOf(nickname: string): string {
  const code = [...nickname].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  return `Lv${(code % 8) + 1}`;
}

function giftSentence(message: ChatMessage): string {
  if (message.kind === "gift" && message.giftId && message.giftQty && message.giftTarget) {
    return giftLine(message.giftId, message.giftQty, message.giftTarget);
  }
  return message.text;
}

export function ChatRoom({
  match,
  onMessages,
}: {
  match: Match;
  onMessages?: (messages: ChatMessage[]) => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [nickname, setNickname] = useState("绿茵球迷");
  const [draftNick, setDraftNick] = useState("");
  const [editingNick, setEditingNick] = useState(false);
  const [text, setText] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [giftOpen, setGiftOpen] = useState(false);
  const [failedGiftArt, setFailedGiftArt] = useState<string[]>([]);
  useEffect(() => {
    if (!giftOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setGiftOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [giftOpen]);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [danmaku, setDanmaku] = useState(true);
  const [coins, setCoins] = useState(START_COINS);
  const [claimedToday, setClaimedToday] = useState(false);
  const [giftId, setGiftId] = useState(GIFTS[0].id);
  const [qty, setQty] = useState<GiftQty>(1);
  const [target, setTarget] = useState<GiftTarget>("all");

  useEffect(() => {
    setNickname(loadNickname());
    setDanmaku(loadDanmakuPref());
    setCoins(loadCoins());
    setClaimedToday(window.localStorage.getItem(CLAIM_KEY) === singaporeDay());
  }, []);

  useEffect(() => {
    let cancelled = false;
    let inflight = false;
    const pull = () => {
      if (inflight) return;
      inflight = true;
      safeFetchJson<{ messages?: ChatMessage[] }>(`/api/chat/${encodeURIComponent(match.id)}`, { cache: "no-store" }, "聊球暂时无法刷新")
        .then((json) => {
          if (cancelled) return;
          const next = Array.isArray(json.messages) ? json.messages : [];
          setMessages(next);
          onMessages?.(next);
        })
        .catch(() => {
          if (!cancelled) setError("聊球暂时无法刷新");
        })
        .finally(() => {
          inflight = false;
        });
    };
    pull();
    const timer = window.setInterval(pull, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [match.id, onMessages]);

  const systemLines = useMemo(() => {
    return [...match.events]
      .filter((event) => event.scoring || event.type === "red" || event.type === "yellow")
      .slice(-4)
      .map((event) => ({
        id: `sys-${event.minute}-${event.type}-${event.player}`,
        text: `${event.minute} ${event.text.replace(/助攻：([^）]+)）/g, (_, name: string) => `助攻：${playerNameZh(name.trim())}）`)}${event.player ? ` · ${playerNameZh(event.player)}` : ""}`,
      }));
  }, [match.events]);

  const selectedGift = giftById(giftId) || GIFTS[0];
  const totalCost = giftCost(selectedGift.id, qty);

  const saveNick = () => {
    const next = draftNick.trim().slice(0, 16) || nickname;
    setNickname(next);
    window.localStorage.setItem(NICK_KEY, next);
    setEditingNick(false);
  };

  const publish = (message: ChatMessage) => {
    const next = [...messages.filter((item) => item.id !== message.id), message];
    setMessages(next);
    onMessages?.(next);
  };

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    telegramHaptic("light");
    setSending(true);
    setError("");
    try {
      const json = await safeFetchJson<{ ok?: boolean; error?: string; message?: ChatMessage }>(`/api/chat/${encodeURIComponent(match.id)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname, text: body }),
      }, "发送失败，请稍后重试");
      if (!json.ok) {
        setError(json.error || "发送失败");
        return;
      }
      setText("");
      setEmojiOpen(false);
      publish(json.message as ChatMessage);
    } catch {
      setError("发送失败，请稍后重试");
    } finally {
      setSending(false);
    }
  };

  const claimDaily = () => {
    if (claimedToday) return;
    const next = coins + DAILY_COINS;
    saveCoins(next);
    window.localStorage.setItem(CLAIM_KEY, singaporeDay());
    setCoins(next);
    setClaimedToday(true);
  };

  const sendGift = async () => {
    if (sending) return;
    telegramHaptic("light");
    if (coins < totalCost) {
      setError("绿茵币不足，可先领取每日免费币");
      return;
    }
    setSending(true);
    setError("");
    try {
      const json = await safeFetchJson<{ ok?: boolean; error?: string; message?: ChatMessage }>(`/api/chat/${encodeURIComponent(match.id)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname, type: "gift", giftId: selectedGift.id, qty, target }),
      }, "礼物发送失败，请稍后重试");
      if (!json.ok) {
        setError(json.error || "礼物发送失败");
        return;
      }
      const nextCoins = coins - totalCost;
      saveCoins(nextCoins);
      setCoins(nextCoins);
      setGiftOpen(false);
      publish(json.message as ChatMessage);
    } catch {
      setError("礼物发送失败，请稍后重试");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="chat-room">
      <p className="chat-notice">*请勿发表广告/联系方式、辱骂及违反法律法规的言论</p>
      <div className="chat-toolbar">
        <button
          className={`danmaku-toggle ${danmaku ? "on" : ""}`}
          onClick={() => {
            const next = !danmaku;
            setDanmaku(next);
            saveDanmakuPref(next);
          }}
        >
          弹 {danmaku ? "开" : "关"}
        </button>
      </div>
      <div className="chat-list">
        {systemLines.map((line) => (
          <div className="chat-system" key={line.id}>赛况 · {line.text}</div>
        ))}
        {messages.length === 0 && <p className="empty-detail">还没有球迷发言。发出第一条真实留言吧。</p>}
        {messages.map((message) => (
          <article className={`chat-row ${message.kind === "gift" ? "gift-row" : ""}`} key={message.id}>
            <span className="chat-avatar" aria-hidden="true">{message.nickname.slice(0, 1)}</span>
            <i className="chat-lv">{levelOf(message.nickname)}</i>
            {message.kind === "gift" ? (
              <p><b>{message.nickname}</b> {giftSentence(message)}</p>
            ) : (
              <p><b>{message.nickname}：</b>{message.text}</p>
            )}
            <time>{timeLabel(message.createdAt)}</time>
          </article>
        ))}
      </div>
      {error ? <p className="chat-error">{error}</p> : null}
      {emojiOpen && (
        <div className="emoji-bar">
          {EMOJIS.map((emoji) => (
            <button key={emoji} onClick={() => setText((prev) => `${prev}${emoji}`)}>{emoji}</button>
          ))}
        </div>
      )}
      <div className="chat-composer">
        {editingNick ? (
          <input
            className="nick-edit"
            value={draftNick}
            maxLength={16}
            onChange={(e) => setDraftNick(e.target.value)}
            onBlur={saveNick}
            onKeyDown={(e) => { if (e.key === "Enter") saveNick(); }}
            autoFocus
          />
        ) : (
          <button className="nick-chip" onClick={() => { setDraftNick(nickname); setEditingNick(true); }}>{nickname}</button>
        )}
        <input
          value={text}
          maxLength={200}
          placeholder="说点什么.."
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") void send(); }}
        />
        <button className="emoji-btn" onClick={() => setEmojiOpen((open) => !open)} aria-label="表情">☺</button>
        <button className="gift-btn" onClick={() => { setGiftOpen(true); setEmojiOpen(false); setError(""); }} aria-label="送礼物">🎁</button>
        <button className="send-btn" onClick={() => void send()} disabled={sending || !text.trim()}>发送</button>
      </div>

      {giftOpen && typeof document !== "undefined" ? createPortal(
        <div className="gift-mask" onClick={() => setGiftOpen(false)}>
          <div className="gift-sheet" onClick={(event) => event.stopPropagation()} role="dialog" aria-label="送礼物">
            <div className="gift-sheet-head">
              <div>
                <b>绿茵币 {coins.toLocaleString("zh-CN")}</b>
                <span>免费虚拟球迷币，不涉及真实支付</span>
              </div>
              <button className="gift-claim" onClick={claimDaily} disabled={claimedToday}>
                {claimedToday ? "今日已领" : "每日免费领 +500"}
              </button>
            </div>
            <div className="gift-targets">
              {GIFT_TARGETS.map((item) => (
                <button key={item.id} className={target === item.id ? "on" : ""} onClick={() => setTarget(item.id)}>
                  {item.label}
                </button>
              ))}
            </div>
            <div className="gift-grid">
              {GIFTS.map((gift) => (
                <button key={gift.id} className={giftId === gift.id ? "on" : ""} onClick={() => setGiftId(gift.id)}>
                  {giftArt(gift.id) && !failedGiftArt.includes(gift.id) ? (
                    <img
                      className="gift-thumb"
                      src={giftArt(gift.id)}
                      alt=""
                      onError={() => setFailedGiftArt((prev) => (prev.includes(gift.id) ? prev : [...prev, gift.id]))}
                    />
                  ) : <em>{gift.emoji}</em>}
                  <b>{gift.name}</b>
                  <span>{gift.cost === 0 ? "免费" : `${gift.cost} 币`}</span>
                </button>
              ))}
            </div>
            <div className="gift-sheet-foot">
              <div className="gift-qty">
                {GIFT_QTYS.map((item) => (
                  <button key={item} className={qty === item ? "on" : ""} onClick={() => setQty(item)}>×{item}</button>
                ))}
              </div>
              <button className="gift-send" onClick={() => void sendGift()} disabled={sending}>
                送出礼物{totalCost > 0 ? ` · ${totalCost}` : ""}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      ) : null}
    </div>
  );
}

export function PitchDanmaku({ messages, enabled }: { messages: ChatMessage[]; enabled: boolean }) {
  if (!enabled || !messages.length) return null;
  const rows = messages.slice(-6);
  return (
    <div className="pitch-danmaku" aria-hidden="true">
      {rows.map((message, index) => (
        <span
          key={message.id}
          className={message.kind === "gift" ? "gift" : ""}
          style={{ top: `${12 + (index % 3) * 22}%`, animationDelay: `${index * 0.7}s` }}
        >
          {message.kind === "gift"
            ? `🎁 ${message.nickname} 送出 ${giftById(message.giftId || "")?.emoji || ""} ${giftById(message.giftId || "")?.name || message.text} ×${message.giftQty || 1}`
            : `${message.nickname}：${message.text}`}
        </span>
      ))}
    </div>
  );
}

function GiftBannerArt({ src, emoji }: { src: string; emoji: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span className="gift-banner-emoji">{emoji}</span>;
  return <img className="gift-banner-art" src={src} alt="" onError={() => setFailed(true)} />;
}

export function GiftComboBanner({ message }: { message: ChatMessage | null }) {
  if (!message || message.kind !== "gift") return null;
  const gift = giftById(message.giftId || "");
  const big = isBigGift(message.giftId);
  const art = giftArt(message.giftId);
  const combo = message.giftQty || 1;
  return (
    <div className={`gift-banner ${big ? "big" : ""}`} key={message.id}>
      {art ? <GiftBannerArt src={art} emoji={gift?.emoji || "🎁"} /> : <span className="gift-banner-emoji">{gift?.emoji || "🎁"}</span>}
      <span>{message.nickname} 送出 {gift?.name || message.text}</span>
      <b className="gift-combo-badge">×{combo}</b>
    </div>
  );
}

export function latestGift(messages: ChatMessage[]): ChatMessage | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index].kind === "gift") return messages[index];
  }
  return null;
}

