"use client";

import { useMemo, useState } from "react";
import type { Match, MatchAnalysis, MarketBook, TeamForm } from "@/lib/types";
import { rowGoalsForTeam } from "@/lib/history-side";

type ModelPill = "rules" | "intent" | "euroasia" | "xg";

function implied(eu: number | null | undefined): number | null {
  if (eu == null || eu <= 1) return null;
  return 1 / eu;
}

function pct(value: number | null): string {
  return value == null ? "—" : `${(value * 100).toFixed(1)}%`;
}

function poisson(lambda: number, k: number): number {
  let fact = 1;
  for (let i = 2; i <= k; i += 1) fact *= i;
  return Math.exp(-lambda) * (lambda ** k) / fact;
}

function formGoals(form: TeamForm | null | undefined, team: Match["home"]): { gf: number; ga: number; n: number } | null {
  if (!form?.matches.length) return null;
  let gf = 0;
  let ga = 0;
  let n = 0;
  for (const row of form.matches) {
    const goals = rowGoalsForTeam(row, team);
    if (!goals) continue;
    gf += goals.scored;
    ga += goals.conceded;
    n += 1;
  }
  return n ? { gf, ga, n } : null;
}

export function ModelBoard({
  match,
  analysis,
}: {
  match: Match;
  analysis?: MatchAnalysis | null;
}) {
  const [pill, setPill] = useState<ModelPill>("rules");
  const book: MarketBook | null = match.market || null;
  const homeForm = formGoals(analysis?.formHome, match.home);
  const awayForm = formGoals(analysis?.formAway, match.away);
  const model = useMemo(() => {
    const homeAttack = homeForm ? homeForm.gf / homeForm.n : analysis?.standings?.home.goalsFor != null && analysis.standings.home.played
      ? analysis.standings.home.goalsFor / analysis.standings.home.played
      : null;
    const homeDefend = homeForm ? homeForm.ga / homeForm.n : analysis?.standings?.home.goalsAgainst != null && analysis.standings.home.played
      ? analysis.standings.home.goalsAgainst / analysis.standings.home.played
      : null;
    const awayAttack = awayForm ? awayForm.gf / awayForm.n : analysis?.standings?.away.goalsFor != null && analysis.standings.away.played
      ? analysis.standings.away.goalsFor / analysis.standings.away.played
      : null;
    const awayDefend = awayForm ? awayForm.ga / awayForm.n : analysis?.standings?.away.goalsAgainst != null && analysis.standings.away.played
      ? analysis.standings.away.goalsAgainst / analysis.standings.away.played
      : null;
    const homeXg = homeAttack != null && awayDefend != null ? (homeAttack + awayDefend) / 2 : homeAttack;
    const awayXg = awayAttack != null && homeDefend != null ? (awayAttack + homeDefend) / 2 : awayAttack;
    let homeWin = 0;
    let draw = 0;
    let awayWin = 0;
    let over25 = 0;
    if (homeXg != null && awayXg != null) {
      for (let h = 0; h <= 6; h += 1) {
        for (let a = 0; a <= 6; a += 1) {
          const p = poisson(homeXg, h) * poisson(awayXg, a);
          if (h > a) homeWin += p;
          else if (h === a) draw += p;
          else awayWin += p;
          if (h + a >= 3) over25 += p;
        }
      }
    }
    const ml = book?.mlLive || book?.mlOpen;
    const homeImp = implied(ml?.homeEu);
    const drawImp = implied(ml?.drawEu);
    const awayImp = implied(ml?.awayEu);
    const impSum = (homeImp || 0) + (drawImp || 0) + (awayImp || 0);
    return {
      homeXg,
      awayXg,
      homeWin: homeXg != null && awayXg != null ? homeWin : null,
      draw: homeXg != null && awayXg != null ? draw : null,
      awayWin: homeXg != null && awayXg != null ? awayWin : null,
      over25: homeXg != null && awayXg != null ? over25 : null,
      homeImp: impSum ? (homeImp || 0) / impSum : null,
      drawImp: impSum ? (drawImp || 0) / impSum : null,
      awayImp: impSum ? (awayImp || 0) / impSum : null,
    };
  }, [analysis, book, homeForm, awayForm]);

  return (
    <div className="model-board">
      <div className="live-pills model-pills" data-active={pill}>
        {([
          ["rules", "标准法则"],
          ["intent", "机构意向"],
          ["euroasia", "欧亚定值"],
          ["xg", "进球期望"],
        ] as const).map(([id, label]) => (
          <button key={id} className={pill === id ? "on" : ""} onClick={() => setPill(id)}>{label}</button>
        ))}
      </div>
      <p className="derive-note">以下数字只由本场真实积分、近况、交锋和公开盘口计算，缺数据的面板会直接标明。</p>

      {pill === "rules" && (
        <section className="model-card">
          <h3>标准法则</h3>
          {analysis?.standings ? (
            <table className="analysis-table">
              <thead><tr><th>球队</th><th>排名</th><th>积分</th><th>净胜</th></tr></thead>
              <tbody>
                {[analysis.standings.home, analysis.standings.away].map((row) => (
                  <tr key={row.nameZh}>
                    <td>{row.nameZh}</td>
                    <td>{row.rank ?? "—"}</td>
                    <td>{row.points ?? "—"}</td>
                    <td>{row.goalsFor != null && row.goalsAgainst != null ? row.goalsFor - row.goalsAgainst : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="empty-detail">暂无联赛积分，标准法则无法计算。</p>}
          <FormRule title={`${match.home.nameZh}（主）`} form={analysis?.formHome || null} goals={homeForm} />
          <FormRule title={`${match.away.nameZh}（客）`} form={analysis?.formAway || null} goals={awayForm} />
          {analysis?.h2h.length ? (
            <p>近 {analysis.h2h.length} 次交锋：{match.home.nameZh} {analysis.h2hSummary?.homeWins ?? 0}胜 {analysis.h2hSummary?.draws ?? 0}平 {analysis.h2hSummary?.awayWins ?? 0}负</p>
          ) : <p className="empty-detail">暂无历史交锋记录</p>}
        </section>
      )}

      {pill === "intent" && (
        <section className="model-card">
          <h3>机构意向</h3>
          {book ? (
            <>
              <p>来源：{book.provider || book.sourceLabel}</p>
              <p>让球初盘 {book.ahOpen?.line ?? "—"} → 即时 {book.ahLive?.line ?? "—"}</p>
              <p>大小初盘 {book.ouOpen?.line ?? "—"} → 即时 {book.ouLive?.line ?? "—"}</p>
              <p>主胜隐含 {pct(model.homeImp)} · 平 {pct(model.drawImp)} · 客胜 {pct(model.awayImp)}</p>
              <p className="muted">盘口升降只比较已返回的初值和即时值，不补造机构态度。</p>
            </>
          ) : <p className="empty-detail">本场暂无公开盘口，机构意向无法计算。</p>}
        </section>
      )}

      {pill === "euroasia" && (
        <section className="model-card">
          <h3>欧亚定值</h3>
          {book && (model.homeImp != null || book.ahLive?.line != null) ? (
            <>
              <p>欧赔去水后主胜 {pct(model.homeImp)}，客胜 {pct(model.awayImp)}</p>
              <p>亚盘即时让球 {book.ahLive?.line ?? book.ahOpen?.line ?? "—"}</p>
              {model.homeImp != null && book.ahLive?.line != null ? (
                <p>欧亚差值：主胜隐含 {pct(model.homeImp)}，对照让球 {book.ahLive.line > 0 ? `主受 ${book.ahLive.line}` : book.ahLive.line < 0 ? `主让 ${Math.abs(book.ahLive.line)}` : "平手"}。</p>
              ) : <p className="empty-detail">欧赔或亚盘缺一项，无法对照定值。</p>}
            </>
          ) : <p className="empty-detail">缺少公开欧赔或亚盘，欧亚定值无法计算。</p>}
        </section>
      )}

      {pill === "xg" && (
        <section className="model-card">
          <h3>进球期望</h3>
          {model.homeXg != null && model.awayXg != null ? (
            <>
              <p>输入：近况或积分的场均进失球。</p>
              <p>{match.home.nameZh} xG {model.homeXg.toFixed(2)} · {match.away.nameZh} xG {model.awayXg.toFixed(2)}</p>
              <p>泊松胜平负 {pct(model.homeWin)} / {pct(model.draw)} / {pct(model.awayWin)}</p>
              <p>大 2.5 概率 {pct(model.over25)}</p>
              {model.homeImp != null && model.homeWin != null ? (
                <p>相对欧赔主胜偏差 {(model.homeWin - model.homeImp) >= 0 ? "+" : ""}{((model.homeWin - model.homeImp) * 100).toFixed(1)} 个百分点</p>
              ) : <p className="muted">暂无公开欧赔，只显示进球期望。</p>}
            </>
          ) : <p className="empty-detail">近况和积分进失球都不足，进球期望无法计算。</p>}
        </section>
      )}
    </div>
  );
}

function FormRule({ title, form, goals }: { title: string; form: TeamForm | null; goals: { gf: number; ga: number; n: number } | null }) {
  if (!form) return <p className="empty-detail">{title} 暂无近期战绩</p>;
  return (
    <p className="model-form">
      {title} 近{form.matches.length}场 {form.wins}胜{form.draws}平{form.losses}负
      {goals ? ` · 进${goals.gf}失${goals.ga}` : ""}
      {` · 大2.5 ${form.over25}场`}
    </p>
  );
}
