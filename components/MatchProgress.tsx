"use client";

import { progressCaption, progressEndMinute, progressMarks, progressNow } from "@/lib/match-progress";
import type { Match } from "@/lib/types";

export function MatchProgress({ match }: { match: Match }) {
  const end = progressEndMinute(match);
  const now = progressNow(match);
  const marks = progressMarks(match);
  const width = end > 0 ? Math.min(100, (now / end) * 100) : 0;
  return (
    <section className="match-progress" aria-label="比赛进程">
      <div className="match-progress-head">
        <b>比赛进程</b>
        <span>{progressCaption(match)}</span>
      </div>
      <div className="match-progress-track">
        <i className="match-progress-fill" style={{ width: `${width}%` }} />
        <em className="match-progress-ht" style={{ left: `${(45 / end) * 100}%` }}>HT</em>
        {marks.map((mark) => (
          <span
            key={mark.key}
            className={`match-progress-mark ${mark.kind}${mark.home == null ? "" : mark.home ? " home" : " away"}`}
            style={{ left: `${Math.min(100, (mark.minute / end) * 100)}%` }}
            title={`${mark.label} ${mark.kind === "goal" ? "进球" : mark.kind === "yellow" ? "黄牌" : mark.kind === "red" ? "红牌" : "事件"}`}
          />
        ))}
      </div>
      <div className="match-progress-scale">
        <span>0'</span>
        <span>45'</span>
        <span>{end}'</span>
      </div>
      {marks.length === 0 ? <p className="match-progress-empty">{match.state === "pre" ? "开赛后按真实比赛时间推进" : "本场暂无进球或牌的事件"}</p> : null}
    </section>
  );
}
