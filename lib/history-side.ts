import type { HistoryMatch, Match, MatchAnalysis, TeamForm } from "./types";

export interface ClubRef {
  id?: string;
  name?: string;
  nameZh?: string;
}

const CLUB_ALIAS_GROUPS = [
  ["manchester united", "man utd", "man united", "manchester utd"],
  ["al nasr", "al nasr sc", "al nasr dubai", "dubai al nasr", "nasr dubai"],
  ["sharjah", "sharjah scc", "sharjah cultural", "sharjah cultural club"],
  ["al hamriyah", "hamriyah", "al hamriya", "hamriya"],
  ["al fath", "fath", "al fateh"],
];

function foldClub(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\bu-?(1[5-9]|2[0-3])\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(fc|sc|cf|afc|fk|sk|wfc|club|the)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function aliasGroup(name: string): string {
  const key = foldClub(name);
  if (!key) return "";
  for (const group of CLUB_ALIAS_GROUPS) {
    if (group.includes(key)) return group[0];
  }
  return "";
}

export function englishClubsMatch(left: string, right: string): boolean {
  const a = foldClub(left);
  const b = foldClub(right);
  if (!a || !b) return false;
  if (a === b) return true;
  const groupA = aliasGroup(left);
  const groupB = aliasGroup(right);
  return Boolean(groupA && groupA === groupB);
}

function chineseSourceName(club: ClubRef): string {
  const name = (club.name || "").trim();
  return /[\u4e00-\u9fff]/.test(name) ? name.replace(/\s+/g, "") : "";
}

function chineseLabel(club: ClubRef): string {
  return (club.nameZh || "").replace(/\s+/g, "");
}

function chineseClubsMatch(left: ClubRef, right: ClubRef): boolean {
  const leftSource = chineseSourceName(left);
  const rightSource = chineseSourceName(right);
  if (leftSource && rightSource && leftSource === rightSource) return true;
  if (leftSource && leftSource === chineseLabel(right)) return true;
  if (rightSource && rightSource === chineseLabel(left)) return true;
  return false;
}

export function sameClubIdentity(left: ClubRef, right: ClubRef): boolean {
  if (left.id && right.id && left.id === right.id) return true;
  const leftEn = left.name || "";
  const rightEn = right.name || "";
  if (/[a-z]/i.test(leftEn) && /[a-z]/i.test(rightEn) && englishClubsMatch(leftEn, rightEn)) return true;
  return chineseClubsMatch(left, right);
}

export function historyHomeRef(row: HistoryMatch): ClubRef {
  return { id: row.homeId, name: row.homeName, nameZh: row.homeZh };
}

export function historyAwayRef(row: HistoryMatch): ClubRef {
  return { id: row.awayId, name: row.awayName, nameZh: row.awayZh };
}

export function teamWasHome(row: HistoryMatch, team: ClubRef): boolean | null {
  const homeHit = sameClubIdentity(historyHomeRef(row), team);
  const awayHit = sameClubIdentity(historyAwayRef(row), team);
  if (homeHit && !awayHit) return true;
  if (awayHit && !homeHit) return false;
  return null;
}

export function h2hResultForHome(row: HistoryMatch, match: { home: ClubRef; away: ClubRef }): "胜" | "平" | "负" | null {
  if (row.homeScore === row.awayScore) return "平";
  const currentHomeWasHome = teamWasHome(row, match.home);
  const currentAwayWasHome = teamWasHome(row, match.away);
  let homeWonHistorical = row.homeScore > row.awayScore;
  if (currentHomeWasHome === true) return homeWonHistorical ? "胜" : "负";
  if (currentHomeWasHome === false) return homeWonHistorical ? "负" : "胜";
  if (currentAwayWasHome === true) return homeWonHistorical ? "负" : "胜";
  if (currentAwayWasHome === false) return homeWonHistorical ? "胜" : "负";
  return null;
}

export function summarizeH2hByIdentity(rows: HistoryMatch[], match: { home: ClubRef; away: ClubRef }): MatchAnalysis["h2hSummary"] {
  if (!rows.length) return null;
  let homeWins = 0;
  let draws = 0;
  let awayWins = 0;
  let goals = 0;
  let over25 = 0;
  let btts = 0;
  let htPlayed = 0;
  let htGoals = 0;
  for (const row of rows) {
    goals += row.homeScore + row.awayScore;
    if (row.homeScore + row.awayScore > 2.5) over25 += 1;
    if (row.homeScore > 0 && row.awayScore > 0) btts += 1;
    if (row.htHome != null && row.htAway != null) {
      htPlayed += 1;
      if (row.htHome + row.htAway > 0) htGoals += 1;
    }
    const badge = h2hResultForHome(row, match);
    if (badge === "平") draws += 1;
    else if (badge === "胜") homeWins += 1;
    else if (badge === "负") awayWins += 1;
  }
  return {
    homeWins,
    draws,
    awayWins,
    avgGoals: Math.round((goals / rows.length) * 10) / 10,
    over25Rate: Math.round((over25 / rows.length) * 100),
    bttsRate: Math.round((btts / rows.length) * 100),
    played: rows.length,
    over25,
    btts,
    htPlayed,
    htGoals,
  };
}

export function rowGoalsForTeam(row: HistoryMatch, team: ClubRef): { scored: number; conceded: number } | null {
  const home = teamWasHome(row, team);
  if (home == null) return null;
  return {
    scored: home ? row.homeScore : row.awayScore,
    conceded: home ? row.awayScore : row.homeScore,
  };
}

export function resultForTeam(row: HistoryMatch, team: ClubRef): "胜" | "平" | "负" | null {
  if (row.homeScore === row.awayScore) return "平";
  const goals = rowGoalsForTeam(row, team);
  if (!goals) return null;
  return goals.scored > goals.conceded ? "胜" : "负";
}

export function analysisWeight(analysis: { h2h?: HistoryMatch[]; formHome?: TeamForm | null; formAway?: TeamForm | null } | null | undefined): number {
  if (!analysis) return 0;
  return (analysis.h2h?.length || 0) * 3
    + (analysis.formHome?.matches.length || 0)
    + (analysis.formAway?.matches.length || 0);
}

export function analysisHasHistory(analysis: MatchAnalysis | null | undefined): boolean {
  if (!analysis) return false;
  return (analysis.h2h?.length || 0) > 0
    || (analysis.formHome?.matches.length || 0) > 0
    || (analysis.formAway?.matches.length || 0) > 0;
}

export function chooseHomologousAnalysis(
  match: Pick<Match, "home" | "away">,
  analysis: MatchAnalysis | null,
  history: { h2h: HistoryMatch[]; formHome: TeamForm | null; formAway: TeamForm | null } | null,
): MatchAnalysis | null {
  if (!history) return analysis;
  const historyPack = {
    h2h: history.h2h,
    formHome: history.formHome,
    formAway: history.formAway,
  };
  const base = analysis || { standings: null, h2h: [], h2hSummary: null, formHome: null, formAway: null };
  const useHistory = analysisWeight(historyPack) > analysisWeight(base);
  const h2h = useHistory ? history.h2h : base.h2h;
  const formHome = useHistory ? (history.formHome || base.formHome) : (base.formHome || history.formHome);
  const formAway = useHistory ? (history.formAway || base.formAway) : (base.formAway || history.formAway);
  return {
    standings: base.standings,
    h2h,
    h2hSummary: summarizeH2hByIdentity(h2h, match),
    formHome,
    formAway,
  };
}

export function alignHistoryRow(row: HistoryMatch, match: { home: ClubRef & { nameZh: string }; away: ClubRef & { nameZh: string } }): HistoryMatch {
  const homeHit = sameClubIdentity(historyHomeRef(row), match.home)
    ? match.home.nameZh
    : sameClubIdentity(historyHomeRef(row), match.away)
      ? match.away.nameZh
      : row.homeZh;
  const awayHit = sameClubIdentity(historyAwayRef(row), match.home)
    ? match.home.nameZh
    : sameClubIdentity(historyAwayRef(row), match.away)
      ? match.away.nameZh
      : row.awayZh;
  return { ...row, homeZh: homeHit || row.homeZh, awayZh: awayHit || row.awayZh };
}

export function alignAnalysisNames(match: {
  home: ClubRef & { nameZh: string };
  away: ClubRef & { nameZh: string };
  analysis?: MatchAnalysis | null;
}): MatchAnalysis | null | undefined {
  const analysis = match.analysis;
  if (!analysis) return analysis;
  const alignForm = (form: TeamForm | null, team: ClubRef & { nameZh: string }): TeamForm | null => {
    if (!form) return null;
    return {
      ...form,
      nameZh: team.nameZh,
      matches: form.matches.map((row) => alignHistoryRow(row, match)),
    };
  };
  const h2h = analysis.h2h.map((row) => alignHistoryRow(row, match));
  return {
    ...analysis,
    h2h,
    h2hSummary: summarizeH2hByIdentity(h2h, match),
    formHome: alignForm(analysis.formHome, match.home),
    formAway: alignForm(analysis.formAway, match.away),
  };
}
