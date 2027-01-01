import { collapseBetsFixtures, mergeBetsIntoBoard } from "../lib/bets-football";
import { retainTrustedLive } from "../lib/live-progress";
import type { MarketBook, Match } from "../lib/types";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

function side(id: string, name: string, nameZh: string, score: number | null = null) {
  return { id, name, nameZh, shortName: name, abbr: name.slice(0, 3), logo: "", score, corners: null, yellow: 0, red: 0 };
}

function book(homeEu: number): MarketBook {
  return {
    source: "bet365",
    sourceLabel: "Bet365",
    provider: "Bet365",
    ahOpen: null,
    ahLive: null,
    ouOpen: null,
    ouLive: null,
    mlOpen: { homeEu, drawEu: 3.2, awayEu: 3.4 },
    mlLive: null,
    cornerOpen: null,
    cornerLive: null,
  };
}

function match(partial: Partial<Match> & Pick<Match, "id" | "home" | "away">): Match {
  return {
    leagueId: "x",
    leagueSlug: "x",
    leagueName: "League",
    leagueNameZh: "联赛",
    leagueColor: "#000",
    kickoff: "2026-12-31T02:00:00.000Z",
    kickoffTime: "10:00",
    singaporeDate: "2026-12-31",
    state: "pre",
    statusText: "未开始",
    minute: "",
    clockSeconds: null,
    clockSyncedAt: null,
    timerRunning: false,
    period: 1,
    htHome: null,
    htAway: null,
    venue: "",
    events: [],
    stats: null,
    referenceLine: null,
    sport: "football",
    ...partial,
  };
}

const saudiLs = match({
  id: "ls-1845731",
  betsEventId: "13433609",
  leagueName: "Saudi Pro League",
  leagueNameZh: "沙特联",
  kickoff: "2027-01-01T14:00:00.000Z",
  kickoffTime: "22:00",
  singaporeDate: "2027-01-01",
  hasLiveOdds: true,
  market: book(2.05),
  home: side("suqoor", "Al Kholood", "胡卢德"),
  away: side("ahli-ls", "Al Ahli", "吉达国民"),
});
const saudiEspn = match({
  id: "401900838",
  betsEventId: "13433609",
  leagueName: "Saudi Pro League",
  leagueNameZh: "沙特联",
  kickoff: "2027-01-01T14:00Z",
  kickoffTime: "22:00",
  singaporeDate: "2027-01-01",
  home: side("neom-espn", "Neom SC", "内奥姆"),
  away: side("ahli-espn", "Al Ahli", "吉达国民"),
});
const saudiBf = match({
  id: "bf-13433609",
  betsEventId: "13433609",
  leagueName: "Saudi Pro League",
  leagueNameZh: "沙特联",
  kickoff: "2027-01-01T14:00:00.000Z",
  kickoffTime: "22:00",
  singaporeDate: "2027-01-01",
  hasLiveOdds: true,
  market: book(1.91),
  home: side("neom-bf", "Neom SC", "内奥姆"),
  away: side("ahli-bf", "Al Ahli", "吉达国民"),
});

const egyptLs = match({
  id: "ls-1843812",
  betsEventId: "12330430",
  leagueName: "Egypt Division 2",
  leagueNameZh: "埃及乙",
  kickoff: "2026-12-30T12:30:00.000Z",
  kickoffTime: "20:30",
  singaporeDate: "2026-12-30",
  state: "post",
  statusText: "完场",
  hasLiveOdds: true,
  market: book(2.4),
  home: side("mega", "Mega Sport", "梅加体育", 3),
  away: side("nasr-ls", "Al Nasr", "班加西纳赛尔", 2),
});
const egyptBf = match({
  id: "bf-12330430",
  betsEventId: "12330430",
  leagueName: "Egypt Division 2",
  leagueNameZh: "埃及乙",
  kickoff: "2026-12-30T12:30:00.000Z",
  kickoffTime: "20:30",
  singaporeDate: "2026-12-30",
  state: "post",
  statusText: "完场",
  hasLiveOdds: true,
  market: book(1.75),
  home: side("delta", "Delta United", "三角洲联", 0),
  away: side("nasr-bf", "Al Nasr Cairo", "开罗纳萨", 1),
});

const costaLive = match({
  id: "ls-1937914",
  leagueName: "哥斯达黎加甲",
  leagueNameZh: "哥斯达黎加甲",
  kickoff: "2026-12-31T02:00:00.000Z",
  singaporeDate: "2026-12-31",
  home: side("h1", "C.S. Cartagines", "卡尔塔吉尼斯", 0),
  away: side("a1", "Deportivo Saprissa", "萨普里萨", 0),
});
const costaEspn = match({
  id: "401955589",
  betsEventId: "13659368",
  leagueName: "Costa Rican Primera Division",
  leagueNameZh: "哥斯甲",
  kickoff: "2026-12-31T02:00Z",
  singaporeDate: "2026-12-31",
  home: side("h2", "Cartaginés", "卡塔赫纳人", 0),
  away: side("a2", "Saprissa", "Saprissa", 0),
});

async function main() {
  const saudi = collapseBetsFixtures([saudiLs, saudiEspn, saudiBf]);
  const saudiSuqoor = saudi.find((row) => row.home.name === "Al Kholood");
  const saudiNeom = saudi.find((row) => row.home.name === "Neom SC");
  check("saudi shared bets id keeps both fixtures", Boolean(saudiSuqoor && saudiNeom), saudi.map((row) => `${row.id}:${row.home.name}`).join(","));
  check("13433609 stays on Neom SC", saudiNeom?.betsEventId === "13433609" && saudiNeom.away.name === "Al Ahli", `${saudiNeom?.id}:${saudiNeom?.betsEventId}`);
  check("AL Suqoor loses the crossed bets id and odds", Boolean(saudiSuqoor && !saudiSuqoor.betsEventId && !saudiSuqoor.market && !saudiSuqoor.hasLiveOdds), `${saudiSuqoor?.betsEventId}:${saudiSuqoor?.hasLiveOdds}`);
  const saudiPair = collapseBetsFixtures([saudiLs, saudiBf]);
  check("bf key does not absorb AL Suqoor into Neom SC", saudiPair.some((row) => row.home.name === "Al Kholood" && !row.betsEventId) && saudiPair.some((row) => row.id === "bf-13433609" && row.betsEventId === "13433609"), saudiPair.map((row) => `${row.id}:${row.home.name}:${row.betsEventId}`).join(","));

  const egypt = collapseBetsFixtures([egyptLs, egyptBf]);
  const mega = egypt.find((row) => row.id === "ls-1843812");
  const delta = egypt.find((row) => row.id === "bf-12330430");
  check("egypt shared bets id keeps both fixtures", egypt.length === 2 && Boolean(mega && delta), egypt.map((row) => row.id).join(","));
  check("12330430 stays on Delta United", delta?.betsEventId === "12330430" && delta.home.score === 0 && delta.away.score === 1, `${delta?.betsEventId}:${delta?.home.score}-${delta?.away.score}`);
  check("Mega Sport keeps its own score and loses crossed odds", Boolean(mega && !mega.betsEventId && mega.home.score === 3 && mega.away.score === 2 && !mega.market && !mega.hasLiveOdds), `${mega?.betsEventId}:${mega?.home.score}-${mega?.away.score}:${mega?.hasLiveOdds}`);

  const merged = await mergeBetsIntoBoard(
    [
      { ...saudiLs, betsEventId: undefined, hasLiveOdds: false, market: null },
      { ...egyptLs, betsEventId: undefined, hasLiveOdds: false, market: null },
    ],
    [saudiBf, egyptBf],
  );
  const mergedSuqoor = merged.find((row) => row.id === "ls-1845731");
  const mergedMega = merged.find((row) => row.id === "ls-1843812");
  check("merge does not bind 13433609 onto AL Suqoor", mergedSuqoor?.betsEventId !== "13433609" && merged.some((row) => row.home.name === "Neom SC" && row.betsEventId === "13433609"), merged.map((row) => `${row.id}:${row.betsEventId}:${row.home.name}`).join(","));
  check("merge does not copy Delta United score onto Mega Sport", mergedMega?.home.score === 3 && mergedMega.away.score === 2 && mergedMega.betsEventId !== "12330430", `${mergedMega?.home.score}-${mergedMega?.away.score}:${mergedMega?.betsEventId}`);

  const held = retainTrustedLive(
    [{ ...saudiNeom!, home: { ...saudiNeom!.home, score: null }, away: { ...saudiNeom!.away, score: null } }],
    [{ ...saudiLs, state: "in", home: { ...saudiLs.home, score: 2 }, away: { ...saudiLs.away, score: 1 } }],
  );
  check("live hold does not copy AL Suqoor score onto Neom SC", held[0]?.home.score == null && held[0]?.away.score == null, `${held[0]?.home.score}-${held[0]?.away.score}`);

  const costa = collapseBetsFixtures([costaLive, costaEspn]);
  check("matching costa rica names still collapse", costa.length === 1 && costa[0]?.betsEventId === "13659368", costa.map((row) => `${row.id}:${row.betsEventId}`).join(","));

  if (failed) {
    console.error(`failed ${failed}`);
    process.exit(1);
  }
  console.log("ok v2.8.14 bets id binding");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
