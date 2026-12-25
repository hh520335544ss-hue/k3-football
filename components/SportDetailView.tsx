"use client";

import { useState } from "react";
import { OddsBoard } from "@/components/OddsBoard";
import { TeamCrest } from "@/components/SportArt";
import {
  convertOddsTable,
  parseCrownLine,
  parseOddsInput,
  resultLabel,
  settleHandicap,
  settleOverUnder,
} from "@/lib/odds";
import { boardScoreText } from "@/lib/catalog";
import type { AlertRule, CrownTrack, Match, MatchDetail, OddsFormat, WatchEntry } from "@/lib/types";

export function SportDetailView({
  match,
  starred,
  crown,
  alerts,
  oddsFormat,
  onClose,
  onStar,
  onSaveCrown,
  onSaveAlerts,
  onLog,
}: {
  match: Match | MatchDetail;
  starred: boolean;
  crown?: CrownTrack;
  alerts: AlertRule[];
  oddsFormat: OddsFormat;
  onClose: () => void;
  onStar: () => void;
  onSaveCrown: (track: CrownTrack) => void;
  onSaveAlerts: (alerts: AlertRule[]) => void;
  onLog: (entry: WatchEntry) => void;
}) {
  const [tab, setTab] = useState<"live" | "odds" | "alerts">("live");
  const detail = match as MatchDetail;
  const live = match.state === "in";
  const score = boardScoreText(match);

  return (
    <div className="detail match-detail sport-detail page-enter">
      <div className="detail-stage">
      <header className="sport-detail-hero">
        <div className="sport-detail-tools">
          <button className="ghost" onClick={onClose}>返回</button>
          <button className={`star ${starred ? "on" : ""}`} onClick={onStar} aria-label="关注">★</button>
        </div>
        <p className="sport-detail-league">{match.leagueNameZh}</p>
        <div className="sport-detail-score">
          <div>
            <TeamCrest logo={match.home.logo} name={match.home.nameZh} />
            <b>{match.home.nameZh}</b>
          </div>
          <strong className={live ? "live" : ""}>{score}</strong>
          <div>
            <TeamCrest logo={match.away.logo} name={match.away.nameZh} />
            <b>{match.away.nameZh}</b>
          </div>
        </div>
        <p className="muted">{match.singaporeDate} {match.kickoffTime} · {live ? match.minute || match.statusText : match.statusText || "未开"} · 新加坡·北京时间</p>
        {match.venue ? <p className="muted">{match.venue}</p> : null}
      </header>

      <div className="detail-tabs" role="tablist">
        {([
          ["live", "赛况"],
          ["odds", "指数"],
          ["alerts", "提醒"],
        ] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      {tab === "live" && (
        <div className="detail-panel">
          <h3>分节比分</h3>
          {match.periods?.length ? (
            <table className="period-table">
              <thead>
                <tr>
                  <th>球队</th>
                  {match.periods.map((period) => <th key={period.label}>{period.label}</th>)}
                  <th>总分</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{match.home.nameZh}</td>
                  {match.periods.map((period) => <td key={`h-${period.label}`}>{period.home ?? "—"}</td>)}
                  <td>{match.home.score ?? "—"}</td>
                </tr>
                <tr>
                  <td>{match.away.nameZh}</td>
                  {match.periods.map((period) => <td key={`a-${period.label}`}>{period.away ?? "—"}</td>)}
                  <td>{match.away.score ?? "—"}</td>
                </tr>
              </tbody>
            </table>
          ) : (
            <p className="empty-detail">本场暂无分节比分。</p>
          )}

          <h3>技术统计</h3>
          {detail.statLines?.length ? (
            <div className="stat-lines">
              {detail.statLines.map((line) => (
                <div className="stat-line" key={line.label}>
                  <b>{line.home}</b>
                  <span>{line.label}</span>
                  <b>{line.away}</b>
                </div>
              ))}
            </div>
          ) : (
            <p className="empty-detail">公开源暂未返回本场技术统计。</p>
          )}
        </div>
      )}

      {tab === "odds" && (
        <OddsBoard match={match} crown={crown} oddsFormat={oddsFormat} onSaveCrown={onSaveCrown} onLog={onLog} />
      )}

      {tab === "alerts" && (
        <AlertMini match={match} alerts={alerts} onSaveAlerts={onSaveAlerts} />
      )}
      </div>
    </div>
  );
}

function CrownPanel({
  match,
  crown,
  oddsFormat,
  onSaveCrown,
  onLog,
}: {
  match: Match;
  crown?: CrownTrack;
  oddsFormat: OddsFormat;
  onSaveCrown: (track: CrownTrack) => void;
  onLog: (entry: WatchEntry) => void;
}) {
  const [ahLine, setAhLine] = useState(crown?.ahLine || "平/半");
  const [ahHome, setAhHome] = useState(crown?.ahHomeOdds || "0.90");
  const [ahAway, setAhAway] = useState(crown?.ahAwayOdds || "0.94");
  const [ouLine, setOuLine] = useState(crown?.ouLine || "大2.5/3");
  const [ouOver, setOuOver] = useState(crown?.ouOverOdds || "0.88");
  const [ouUnder, setOuUnder] = useState(crown?.ouUnderOdds || "0.96");
  const [initialAh, setInitialAh] = useState(crown?.initialAhLine || "");
  const [initialOu, setInitialOu] = useState(crown?.initialOuLine || "");
  const homeScore = match.home.score ?? 0;
  const awayScore = match.away.score ?? 0;
  const homeHandicap = (() => {
    const parsed = parseCrownLine(ahLine);
    if (!parsed || parsed.market !== "ah") return null;
    if (ahLine.startsWith("受") || ahLine.startsWith("+")) return Math.abs(parsed.value);
    if (parsed.value === 0) return 0;
    return -Math.abs(parsed.value);
  })();
  const ouParsed = parseCrownLine(ouLine.startsWith("大") || ouLine.startsWith("小") ? ouLine : `大${ouLine}`);
  const ahSettle = homeHandicap == null || match.state === "pre" ? null : settleHandicap(homeHandicap, homeScore, awayScore, "home");
  const ouSettle = ouParsed && match.state !== "pre" ? settleOverUnder(ouParsed.value, homeScore, awayScore, ouLine.startsWith("小") ? "under" : "over") : null;
  const eu = parseOddsInput(ahHome, oddsFormat);
  const table = eu ? convertOddsTable(eu) : null;

  return (
    <div className="detail-panel">
      <h3>皇冠盘口与换算</h3>
      <p className="muted">记录初盘与即时盘。水位按当前盘口格式换算。</p>
      <div className="grid2">
        <div className="field"><label>初盘让球</label><input value={initialAh} onChange={(e) => setInitialAh(e.target.value)} /></div>
        <div className="field"><label>即时让球</label><input value={ahLine} onChange={(e) => setAhLine(e.target.value)} /></div>
        <div className="field"><label>主队水位</label><input value={ahHome} onChange={(e) => setAhHome(e.target.value)} /></div>
        <div className="field"><label>客队水位</label><input value={ahAway} onChange={(e) => setAhAway(e.target.value)} /></div>
        <div className="field"><label>初盘大小</label><input value={initialOu} onChange={(e) => setInitialOu(e.target.value)} /></div>
        <div className="field"><label>即时大小</label><input value={ouLine} onChange={(e) => setOuLine(e.target.value)} /></div>
        <div className="field"><label>大球水位</label><input value={ouOver} onChange={(e) => setOuOver(e.target.value)} /></div>
        <div className="field"><label>小球水位</label><input value={ouUnder} onChange={(e) => setOuUnder(e.target.value)} /></div>
      </div>
      {table && <p>主队水位换算：港 {table.hk} · 马 {table.my} · 欧 {table.eu} · 隐含概率 {table.implied}</p>}
      {ahSettle && <p>若按当前比分结算主队让球：<b>{resultLabel(ahSettle.result)}</b></p>}
      {ouSettle && <p>若按当前比分结算大小：<b>{resultLabel(ouSettle.result)}</b></p>}
      <div className="row-actions">
        <button
          className="primary"
          onClick={() => onSaveCrown({
            matchId: match.id,
            ahLine,
            ahHomeOdds: ahHome,
            ahAwayOdds: ahAway,
            ouLine,
            ouOverOdds: ouOver,
            ouUnderOdds: ouUnder,
            initialAhLine: initialAh,
            initialOuLine: initialOu,
            updatedAt: new Date().toISOString(),
          })}
        >
          保存盘口
        </button>
        <button
          className="ghost"
          onClick={() => onLog({
            id: `${Date.now()}`,
            matchId: match.id,
            matchLabel: `${match.home.nameZh} vs ${match.away.nameZh}`,
            market: `${ahLine} / ${ouLine}`,
            odds: ahHome,
            stake: "1",
            result: "pending",
            note: "",
            createdAt: new Date().toISOString(),
          })}
        >
          记一笔
        </button>
      </div>
    </div>
  );
}

function AlertMini({
  match,
  alerts,
  onSaveAlerts,
}: {
  match: Match;
  alerts: AlertRule[];
  onSaveAlerts: (alerts: AlertRule[]) => void;
}) {
  const existing = alerts[0];
  const [goal, setGoal] = useState(existing?.goal ?? true);
  return (
    <div className="detail-panel">
      <h3>比分提醒</h3>
      <label className="field">
        <span><input type="checkbox" checked={goal} onChange={(e) => setGoal(e.target.checked)} /> 比分变化时提醒</span>
      </label>
      <button
        className="primary"
        onClick={() => onSaveAlerts([{
          id: existing?.id || `${match.id}-score`,
          matchId: match.id,
          goal,
          halfTime: false,
          minuteFrom: null,
          minuteTo: null,
          scoreHome: null,
          scoreAway: null,
          enabled: true,
        }])}
      >
        保存提醒
      </button>
    </div>
  );
}
