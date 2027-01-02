import { cacheGet, cacheSet } from "./cache";
import { leagueBySlug } from "./leagues";
import { localizeTeamName } from "./zh-names";

export type StandingForm = "胜" | "平" | "负";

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
  form: StandingForm[];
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

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  let json: Record<string, unknown>;
  try {
    const res = await fetch(`https://site.api.espn.com/apis/v2/sports/soccer/${encodeURIComponent(slug)}/standings`, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      cache: "no-store",
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error("积分榜暂时不可用");
    json = (await res.json()) as Record<string, unknown>;
  } finally {
    clearTimeout(timer);
  }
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
        teamZh: localizeTeamName(name) || name,
        played: stat(entry.stats, "gamesPlayed"),
        win: stat(entry.stats, "wins"),
        draw: stat(entry.stats, "ties"),
        loss: stat(entry.stats, "losses"),
        gd: stat(entry.stats, "pointDifferential"),
        points: stat(entry.stats, "points"),
        form: [],
      });
    }
  }
  rows.sort((a, b) => a.rank - b.rank);
  await fillRecentForm(slug, rows);
  const payload = {
    slug,
    nameZh: leagueBySlug(slug)?.nameZh || slug,
    rows,
  };
  cacheSet(cacheKey, payload, 10 * 60 * 1000);
  return payload;
}

function scoreOf(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  const row = asRecord(value);
  return num(row.value ?? row.displayValue);
}

function formFromSchedule(teamId: string, payload: Record<string, unknown>): StandingForm[] {
  const events = asArray(payload.events)
    .map((item) => asRecord(item))
    .filter((event) => {
      const comp = asRecord(asArray(event.competitions)[0]);
      const status = asRecord(asRecord(comp.status).type);
      return status.completed === true || str(status.state) === "post";
    })
    .sort((a, b) => str(a.date).localeCompare(str(b.date)));
  const form: StandingForm[] = [];
  for (const event of events) {
    const comp = asRecord(asArray(event.competitions)[0]);
    const competitors = asArray(comp.competitors).map((item) => asRecord(item));
    const self = competitors.find((item) => str(asRecord(item.team).id) === teamId || str(item.id) === teamId);
    const rival = competitors.find((item) => item !== self);
    if (!self || !rival) continue;
    const own = scoreOf(self.score);
    const other = scoreOf(rival.score);
    if (own == null || other == null) continue;
    form.push(own > other ? "胜" : own < other ? "负" : "平");
  }
  return form.slice(-5);
}

async function loadTeamForm(slug: string, teamId: string): Promise<StandingForm[]> {
  if (!teamId) return [];
  const cacheKey = `table-form:${slug}:${teamId}`;
  const cached = cacheGet<StandingForm[]>(cacheKey);
  if (cached) return cached;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3500);
  try {
    const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${encodeURIComponent(slug)}/teams/${encodeURIComponent(teamId)}/schedule`, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      cache: "no-store",
      signal: ctrl.signal,
    });
    if (!res.ok) return [];
    const form = formFromSchedule(teamId, asRecord(await res.json()));
    cacheSet(cacheKey, form, 15 * 60 * 1000);
    return form;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function fillRecentForm(slug: string, rows: StandingRow[]): Promise<void> {
  const queue = [...rows];
  const workers = Array.from({ length: Math.min(5, queue.length) }, async () => {
    while (queue.length) {
      const row = queue.shift();
      if (!row) return;
      row.form = await loadTeamForm(slug, row.teamId);
    }
  });
  await Promise.all(workers);
}
