import { cacheGet, cacheSet } from "./cache";
import { leagueBySlug } from "./leagues";
import { teamNameZh } from "./teams-zh";

export interface StandingRow {
  rank: number;
  teamId: string;
  team: string;
  teamZh: string;
  played: number | null;
  win: number | null;
  draw: number | null;
  loss: number | null;
  gd: number | null;
  points: number | null;
}

const UA = "Mozilla/5.0 (compatible; LvyinDingpan/1.0)";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function str(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function stat(stats: unknown, name: string): number | null {
  for (const item of asArray(stats)) {
    const row = asRecord(item);
    if (str(row.name) === name) return num(row.value ?? row.displayValue);
  }
  return null;
}

export async function loadStandings(slug: string): Promise<{ slug: string; nameZh: string; rows: StandingRow[] }> {
  if (!/^[a-z0-9]+(?:[._-][a-z0-9]+)*$/i.test(slug) || slug.length > 40) throw new Error("联赛参数无效");
  const cacheKey = `table:${slug}`;
  const cached = cacheGet<{ slug: string; nameZh: string; rows: StandingRow[] }>(cacheKey);
  if (cached) return cached;

  const res = await fetch(`https://site.api.espn.com/apis/v2/sports/soccer/${encodeURIComponent(slug)}/standings`, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error("积分榜暂时不可用");
  const json = (await res.json()) as Record<string, unknown>;
  const groups = asArray(json.children);
  const tables = groups.length ? groups.map((group) => asRecord(asRecord(group).standings)) : [asRecord(json.standings)];
  const rows: StandingRow[] = [];
  for (const table of tables) {
    for (const raw of asArray(table.entries)) {
      const entry = asRecord(raw);
      const team = asRecord(entry.team);
      const name = str(team.displayName || team.name);
      const rank = stat(entry.stats, "rank");
      if (!name || rank == null) continue;
      rows.push({
        rank,
        teamId: str(team.id),
        team: name,
        teamZh: teamNameZh(name),
        played: stat(entry.stats, "gamesPlayed"),
        win: stat(entry.stats, "wins"),
        draw: stat(entry.stats, "ties"),
        loss: stat(entry.stats, "losses"),
        gd: stat(entry.stats, "pointDifferential"),
        points: stat(entry.stats, "points"),
      });
    }
  }
  rows.sort((a, b) => a.rank - b.rank);
  const payload = {
    slug,
    nameZh: leagueBySlug(slug)?.nameZh || slug,
    rows,
  };
  cacheSet(cacheKey, payload, 10 * 60 * 1000);
  return payload;
}
