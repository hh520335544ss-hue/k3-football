"use client";

import { useMemo, useState } from "react";
import { boardScoreText, bothScored, buildInsights, totalGoals, watchSummary } from "@/lib/catalog";
import { shortLeagueTag } from "@/lib/leagues";
import type { AppSettings, CrownTrack, Match, WatchEntry } from "@/lib/types";
import { unlockAlertAudio } from "@/lib/alert-audio";

type Mode = "model" | "live" | "crown";
type Chip = "all" | "btts" | "ou" | "ah" | "mine";

function signalWidth(kind: string, match: Match): number {
  if (kind === "btts") return bothScored(match) ? 100 : match.state === "pre" ? 46 : 28;
  if (kind === "ou") {
    const line = match.referenceLine?.overUnder;
    if (line == null) return 40;
    if (match.state === "pre") return 52;
    return Math.max(12, Math.min(100, Math.round((totalGoals(match) / Math.max(line, 0.5)) * 70)));
  }
  if (kind === "ah") return match.state === "pre" ? 48 : 64;
  if (kind === "live") {
    const minute = Number.parseInt(match.minute || match.statusText, 10);
    return Number.isFinite(minute) ? Math.max(18, Math.min(100, minute)) : 60;
  }
  return 72;
}

export function InsightsTab({
  matches,
  crown,
  watch,
  stars = [],
  settings,
  initialMode = "model",
  onOpen,
  onQuickAdd,
  onSettings,
  onTogglePin,
}: {
  matches: Match[];
  crown: Record<string, CrownTrack>;
  watch: WatchEntry[];
  stars?: string[];
  settings?: AppSettings | null;
  initialMode?: Mode;
  onOpen: (match: Match) => void;
  onQuickAdd?: () => void;
  onSettings?: (next: AppSettings) => void;
  onTogglePin?: () => void;
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [chip, setChip] = useState<Chip>("all");
  const summary = watchSummary(watch);
  const starred = matches
    .filter((match) => stars.includes(match.id))
    .sort((a, b) => Number(b.state === "in") - Number(a.state === "in") || a.kickoff.localeCompare(b.kickoff));
  const cards = useMemo(() => {
    const all = buildInsights(matches, crown);
    return all.filter((card) => {
      if (mode === "live" && card.kind !== "live" && card.match.state !== "in") return false;
      if (mode === "crown" && card.kind !== "crown") return false;
      if (chip === "btts") return card.kind === "btts";
      if (chip === "ou") return card.kind === "ou";
      if (chip === "ah") return card.kind === "ah";
      if (chip === "mine") return card.kind === "crown";
      return true;
    });
  }, [matches, crown, mode, chip]);

  return (
    <div className="insights-tab">
      <header className="insight-hero">
        <div className="insight-title">分析盯盘</div>
        <div className="pill-switch">
          {([
            ["model", "智能分析"],
            ["live", "滚球异动"],
            ["crown", "皇冠记录"],
          ] as const).map(([id, label]) => (
            <button key={id} className={mode === id ? "on" : ""} onClick={() => setMode(id)}>
              {label}
            </button>
          ))}
        </div>
      </header>
      <div className="chip-row">
        {([
          ["all", "全部"],
          ["btts", "双方进球"],
          ["ou", "大小球"],
          ["ah", "亚盘让球"],
          ["mine", "我的记录"],
        ] as const).map(([id, label]) => (
          <button key={id} className={chip === id ? "on" : ""} onClick={() => setChip(id)}>
            {label}
          </button>
        ))}
      </div>

      <div className="summary-strip">
        <span>盯盘记录 <b>{summary.total}</b></span>
        <span>已结算 <b>{summary.settled}</b></span>
        <span>命中率 <b>{summary.rate}</b></span>
      </div>

      {settings && onSettings ? (
        <div className="alert-settings">
          <div className="alert-settings-head">
            <b>滚球提醒</b>
            <button type="button" className={`follow-chip ${settings.pinStars !== false ? "on" : ""}`} onClick={onTogglePin}>置顶显示</button>
          </div>
          <label className="toggle-row"><span>进球提示</span><input type="checkbox" checked={settings.goalPopup !== false} onChange={(e) => onSettings({ ...settings, goalPopup: e.target.checked, goalSound: e.target.checked })} /></label>
          <label className="toggle-row"><span>红牌提示</span><input type="checkbox" checked={settings.redPopup !== false} onChange={(e) => onSettings({ ...settings, redPopup: e.target.checked, redSound: e.target.checked })} /></label>
          <label className="toggle-row"><span>角球提示</span><input type="checkbox" checked={settings.cornerPopup !== false} onChange={(e) => onSettings({ ...settings, cornerPopup: e.target.checked })} /></label>
          <div className="alert-scope" role="group" aria-label="提醒范围">
            <span>提醒范围</span>
            {([["stars", "仅关注"], ["major", "仅主流"], ["all", "全部"]] as const).map(([id, label]) => (
              <button key={id} type="button" className={settings.alertMode === id ? "on" : ""} onClick={() => onSettings({ ...settings, alertMode: id, alertsOnlyStars: id === "stars" })}>{label}</button>
            ))}
          </div>
          <label className="toggle-row"><span>提示音开关</span><input type="checkbox" checked={settings.sound !== false} onChange={(e) => { unlockAlertAudio(); onSettings({ ...settings, sound: e.target.checked, alertMode: e.target.checked ? (settings.alertMode === "mute" ? "stars" : settings.alertMode) : "mute" }); }} /></label>
        </div>
      ) : null}

      <div className="insight-list watch-star-list">
        {starred.length === 0 ? (
          <div className="empty watch-empty">
            <b>还没有关注的比赛</b>
            <p>去赛事页点 ★，关注的滚球场次会显示在这里。</p>
            {onQuickAdd ? <button className="primary" onClick={onQuickAdd}>去赛事页关注</button> : null}
          </div>
        ) : starred.map((match) => (
          <button key={`star-${match.id}`} className="insight-card" onClick={() => onOpen(match)}>
            <div className="insight-kicker">
              <span className="league-pill" style={{ color: match.leagueColor }}>{shortLeagueTag(match.leagueNameZh, match.leagueName)}</span>
              <em>{match.state === "in" ? (match.statusText || match.minute || "进行中") : `${match.singaporeDate} ${match.kickoffTime}`}</em>
            </div>
            <b>
              {match.home.nameZh}
              <strong>{boardScoreText(match)}</strong>
              {match.away.nameZh}
            </b>
            <div className="stat-chips">
              <span>已关注</span>
              {match.referenceLine?.overUnder != null ? <span>大小 {match.referenceLine.overUnder}</span> : null}
              {match.referenceLine?.handicap != null ? <span>让球 {match.referenceLine.handicap}</span> : null}
            </div>
          </button>
        ))}
      </div>

      {(chip === "mine" || mode === "crown") && watch.length > 0 && (
        <div className="insight-list">
          {watch.map((entry) => (
            <article className="insight-card" key={entry.id}>
              <div className="insight-kicker">
                <span className="signal blue">我的记录</span>
                <em>{entry.result === "pending" ? "未结算" : entry.result}</em>
              </div>
              <b>{entry.matchLabel}</b>
              <div className="stat-chips">
                <span>{entry.market}</span>
                <span>水位 {entry.odds}</span>
                <span>注码 {entry.stake}</span>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="insight-list">
        {cards.length === 0 && <div className="empty">暂时没有可展示的分析卡片。可先在比赛详情里记下皇冠盘口。</div>}
        {cards.map((card) => (
          <button key={card.id} className="insight-card" onClick={() => onOpen(card.match)}>
            <div className="insight-kicker">
              <span className="league-pill" style={{ color: card.match.leagueColor }}>{shortLeagueTag(card.match.leagueNameZh, card.match.leagueName)}</span>
              <em>{card.match.singaporeDate} {card.match.kickoffTime}</em>
            </div>
            <div className="insight-head">
              <span className={`signal ${card.tone}`}>{card.title}</span>
              <span className="meter" aria-hidden="true"><i className={card.tone} style={{ width: `${signalWidth(card.kind, card.match)}%` }} /></span>
            </div>
            <b>
              {card.match.home.nameZh}
              <strong>{boardScoreText(card.match)}</strong>
              {card.match.away.nameZh}
            </b>
            <div className="stat-chips">
              {card.match.state === "in" ? <span>{card.match.statusText || card.match.minute}</span> : null}
              {card.match.referenceLine?.overUnder != null ? <span>大小 {card.match.referenceLine.overUnder}</span> : null}
              {card.match.referenceLine?.handicap != null ? <span>让球 {card.match.referenceLine.handicap}</span> : null}
              {bothScored(card.match) ? <span>双方进球</span> : null}
            </div>
            <p>{card.detail}</p>
          </button>
        ))}
      </div>
    </div>
  );
}

export type { Mode as InsightMode };
