"use client";

import { useEffect, useMemo, useState } from "react";
import { LeagueEmblem, RegionMark } from "@/components/SportArt";
import { CONTINENTS, REGION_TILES, boardScoreText, leagueMetaBySlug, type ContinentId } from "@/lib/catalog";
import { listLeagues, shortLeagueTag } from "@/lib/leagues";
import type { Match } from "@/lib/types";
import { safeFetchJson } from "@/lib/safe-fetch";

interface StandingRow {
  rank: number;
  teamZh: string;
  played: number | null;
  win: number | null;
  draw: number | null;
  loss: number | null;
  points: number | null;
}

export function LibraryTab({
  matches,
  favorites,
  editing,
  onToggleEdit,
  onToggleFavorite,
  onOpenMatch,
  onOpenLeague,
  onShowSchedule,
  focusSlug,
}: {
  matches: Match[];
  favorites: string[];
  editing: boolean;
  onToggleEdit: () => void;
  onToggleFavorite: (slug: string) => void;
  onOpenMatch: (match: Match) => void;
  onOpenLeague: (slug: string) => void;
  onShowSchedule: (slug: string) => void;
  focusSlug: string;
}) {
  const [query, setQuery] = useState("");
  const [continent, setContinent] = useState<ContinentId>("europe");
  const [activeSlug, setActiveSlug] = useState(focusSlug);
  const [table, setTable] = useState<StandingRow[]>([]);
  const [tableError, setTableError] = useState("");

  useEffect(() => {
    if (focusSlug) setActiveSlug(focusSlug);
  }, [focusSlug]);

  useEffect(() => {
    if (!activeSlug) {
      setTable([]);
      return;
    }
    let cancelled = false;
    setTableError("");
    safeFetchJson<{ ok?: boolean; error?: string; rows?: StandingRow[] }>(`/api/standings?slug=${encodeURIComponent(activeSlug)}`, { cache: "no-store" }, "积分榜暂时无法读取")
      .then((json) => {
        if (cancelled) return;
        if (!json.ok) {
          setTable([]);
          setTableError(json.error || "该赛事暂无积分榜");
          return;
        }
        setTable(json.rows || []);
      })
      .catch(() => {
        if (!cancelled) setTableError("积分榜暂时无法读取");
      });
    return () => {
      cancelled = true;
    };
  }, [activeSlug]);

  const q = query.trim().toLowerCase();
  const searchHits = useMemo(() => {
    if (!q) return [];
    const leagues = listLeagues()
      .filter((league) => `${league.nameZh} ${league.name} ${league.slug}`.toLowerCase().includes(q))
      .map((league) => ({ kind: "league" as const, slug: league.slug, label: league.nameZh }));
    const regions = REGION_TILES.filter((tile) => tile.name.includes(query.trim())).map((tile) => ({
      kind: "league" as const,
      slug: tile.slug,
      label: tile.name,
    }));
    const teams = matches
      .filter((match) => `${match.home.nameZh} ${match.away.nameZh} ${match.home.name} ${match.away.name}`.toLowerCase().includes(q))
      .slice(0, 8)
      .map((match) => ({ kind: "match" as const, match, label: `${match.home.nameZh} vs ${match.away.nameZh}` }));
    return [...leagues, ...regions, ...teams].slice(0, 12);
  }, [q, query, matches]);

  const leagueMatches = matches.filter((match) => !activeSlug || match.leagueSlug === activeSlug);
  const activeName = activeSlug ? leagueMetaBySlug(activeSlug)?.nameZh || activeSlug : "";

  function openSlug(slug: string) {
    setActiveSlug(slug);
    onOpenLeague(slug);
  }

  return (
    <div className="library-tab">
      <header className="library-hero">
        <div className="library-title">资料库</div>
        <label className="library-search">
          <span>⌕</span>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="请输入赛事球队或联赛搜索" />
        </label>
      </header>

      {q && (
        <div className="search-hits">
          {searchHits.length === 0 && <div className="empty">没有找到相关赛事或球队</div>}
          {searchHits.map((hit, index) => (
            <button
              key={`${hit.kind}-${hit.label}-${index}`}
              onClick={() => {
                if (hit.kind === "match") onOpenMatch(hit.match);
                else openSlug(hit.slug);
              }}
            >
              {hit.label}
            </button>
          ))}
        </div>
      )}

      <section className="lib-section">
        <div className="lib-head">
          <h2>我的收藏</h2>
          <button onClick={onToggleEdit}>{editing ? "完成" : "编辑"}</button>
        </div>
        <div className="fav-grid">
          {favorites.map((slug) => {
            const league = leagueMetaBySlug(slug);
            return (
              <button key={slug} className={activeSlug === slug ? "on" : ""} onClick={() => (editing ? onToggleFavorite(slug) : openSlug(slug))}>
                <LeagueEmblem slug={slug} color={league?.color} />
                <span>{league?.nameZh || slug}</span>
                {editing ? <em>移除</em> : null}
              </button>
            );
          })}
        </div>
        {editing && (
          <div className="fav-grid add-grid">
            {listLeagues()
              .filter((league) => !favorites.includes(league.slug))
              .slice(0, 15)
              .map((league) => (
                <button key={league.slug} onClick={() => onToggleFavorite(league.slug)}>
                  <LeagueEmblem slug={league.slug} color={league.color} />
                  <span>{league.nameZh}</span>
                  <em>加入</em>
                </button>
              ))}
          </div>
        )}
        <p className="lib-note">收藏的联赛可在编辑里增减，点联赛即可查看近期比赛和积分。</p>
      </section>

      <button className="rank-banner" onClick={() => openSlug(activeSlug || "eng.1")}>
        <span>联赛积分与数据排行</span>
        <em>去看看</em>
      </button>

      <div className="continent-tabs">
        {CONTINENTS.map((item) => (
          <button key={item.id} className={continent === item.id ? "on" : ""} onClick={() => setContinent(item.id)}>
            {item.label}
          </button>
        ))}
      </div>
      <div className="region-grid">
        {REGION_TILES.filter((tile) => tile.continent === continent).map((tile) => (
          <button key={tile.id} className={activeSlug === tile.slug ? "on" : ""} onClick={() => openSlug(tile.slug)}>
            <RegionMark id={tile.id} slug={tile.slug} />
            <span>{tile.name}</span>
          </button>
        ))}
      </div>

      {activeSlug && (
        <section className="lib-section">
          <div className="lib-head">
            <h2>{activeName}</h2>
            <button onClick={() => onShowSchedule(activeSlug)}>看赛程</button>
          </div>
          {tableError && <p className="muted">{tableError}</p>}
          {table.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>排名</th><th>球队</th><th>赛</th><th>胜</th><th>平</th><th>负</th><th>分</th></tr>
                </thead>
                <tbody>
                  {table.slice(0, 20).map((row) => (
                    <tr key={`${row.rank}-${row.teamZh}`}>
                      <td>{row.rank}</td>
                      <td>{row.teamZh}</td>
                      <td>{row.played ?? "—"}</td>
                      <td>{row.win ?? "—"}</td>
                      <td>{row.draw ?? "—"}</td>
                      <td>{row.loss ?? "—"}</td>
                      <td>{row.points ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="feed-list">
            {leagueMatches.length === 0 && <div className="empty">这两天暂无该联赛的比赛，积分榜仍可查看。</div>}
            {leagueMatches.map((match) => (
              <button key={match.id} className="feed-card" onClick={() => onOpenMatch(match)}>
                <div className="feed-top">
                  <span>{shortLeagueTag(match.leagueNameZh, match.leagueName)}</span>
                  <em>{match.state === "pre" ? match.kickoffTime : match.statusText}</em>
                </div>
                <div className="feed-score">
                  <b>{match.home.nameZh}</b>
                  <strong>{boardScoreText(match)}</strong>
                  <b>{match.away.nameZh}</b>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
