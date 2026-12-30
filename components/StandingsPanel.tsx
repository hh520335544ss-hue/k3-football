"use client";

import { useEffect, useState } from "react";
import { teamNamesMatch } from "@/lib/fixture-match";
import { standingsSlugForMatch } from "@/lib/leagues";
import { safeFetchJson } from "@/lib/safe-fetch";
import type { Match } from "@/lib/types";

interface StandingRow {
  rank: number;
  teamId: string;
  team: string;
  teamZh: string;
  points: number | null;
  gd: number | null;
  form: Array<"胜" | "平" | "负">;
}

function sameSide(row: StandingRow, side: Match["home"]): boolean {
  if (row.teamZh && side.nameZh && row.teamZh === side.nameZh) return true;
  if (row.team && side.name && teamNamesMatch(row.team, side.name)) return true;
  if (row.teamZh && side.nameZh && teamNamesMatch(row.teamZh, side.nameZh)) return true;
  return false;
}

function cell(value: number | null): string {
  return value == null ? "暂无数据" : String(value);
}

export function StandingsPanel({ match }: { match: Match }) {
  const slug = standingsSlugForMatch(match);
  const [rows, setRows] = useState<StandingRow[] | null>(slug ? null : []);
  const [title, setTitle] = useState(match.leagueNameZh || "");

  useEffect(() => {
    if (!slug) {
      setRows([]);
      return;
    }
    let cancelled = false;
    setRows(null);
    safeFetchJson<{ ok?: boolean; nameZh?: string; rows?: StandingRow[] }>(`/api/standings?slug=${encodeURIComponent(slug)}`, { cache: "no-store" }, "积分榜暂时无法读取")
      .then((json) => {
        if (cancelled) return;
        if (!json.ok || !json.rows?.length) {
          setRows([]);
          return;
        }
        setTitle(json.nameZh || match.leagueNameZh || "");
        setRows(json.rows);
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [slug, match.leagueNameZh]);

  if (!slug || (rows && rows.length === 0)) return <p className="empty-detail">暂无数据</p>;
  if (!rows) return <p className="empty-detail">正在读取积分榜…</p>;

  return (
    <section className="standings-panel" aria-label="积分榜">
      <h3>{title || "积分榜"}</h3>
      <div className="standings-table" role="table">
        <div className="standings-table-head" role="row">
          <span>排名</span>
          <span>球队</span>
          <span>积分</span>
          <span>净胜球</span>
          <span>近况</span>
        </div>
        {rows.map((row) => {
          const home = sameSide(row, match.home);
          const away = sameSide(row, match.away);
          const form = row.form?.length ? row.form.join("") : "暂无数据";
          return (
            <div key={`${row.teamId}-${row.rank}`} className={`standings-table-row${home || away ? " is-side" : ""}`} role="row">
              <span>{row.rank}</span>
              <b>{row.teamZh || row.team}</b>
              <span>{cell(row.points)}</span>
              <span>{row.gd == null ? "暂无数据" : row.gd > 0 ? `+${row.gd}` : String(row.gd)}</span>
              <em>{form}</em>
            </div>
          );
        })}
      </div>
    </section>
  );
}
