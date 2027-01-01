import { collapseBetsFixtures, mergeBetsIntoBoard } from "../lib/bets-football";
import { localizeMatchNames } from "../lib/zh-names";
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

function book(): MarketBook {
  return {
    source: "bet365",
    sourceLabel: "Bet365",
    provider: "Bet365",
    ahOpen: null,
    ahLive: null,
    ouOpen: null,
    ouLive: null,
    mlOpen: { homeEu: 1.9, drawEu: 3.2, awayEu: 3.6 },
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

const neom = match({
  id: "401900838",
  betsEventId: "13433609",
  leagueName: "Saudi Pro League",
  leagueNameZh: "沙特联",
  kickoff: "2027-01-01T14:00:00.000Z",
  singaporeDate: "2027-01-01",
  hasLiveOdds: true,
  market: book(),
  home: side("neom", "Neom SC", "内奥姆"),
  away: side("ahli", "Al Ahli", "吉达国民"),
});
const suqoor = match({
  id: "ls-1845731",
  betsEventId: "13433609",
  leagueName: "Saudi Pro League",
  leagueNameZh: "沙特联",
  kickoff: "2027-01-01T14:00:00.000Z",
  singaporeDate: "2027-01-01",
  home: side("suqoor", "Al Kholood", "胡卢德"),
  away: side("ahli2", "Al Ahli", "吉达国民"),
});
const neomBf = match({
  id: "bf-13433609",
  betsEventId: "13433609",
  leagueName: "Saudi Pro League",
  leagueNameZh: "沙特联",
  kickoff: "2027-01-01T14:00:00.000Z",
  singaporeDate: "2027-01-01",
  hasLiveOdds: true,
  market: book(),
  home: side("neom-bf", "Neom SC", "内奥姆"),
  away: side("ahli-bf", "Al Ahli", "吉达国民"),
});

const delta = match({
  id: "bf-12330430",
  betsEventId: "12330430",
  leagueName: "Egypt Division 2",
  leagueNameZh: "埃及乙",
  kickoff: "2026-12-30T12:30:00.000Z",
  singaporeDate: "2026-12-30",
  state: "post",
  statusText: "完场",
  home: side("delta", "Delta United", "德尔塔联", 0),
  away: side("nasr-cairo", "Al Nasr Cairo", "纳斯尔卡伊罗", 1),
});
const mega = match({
  id: "ls-1843812",
  betsEventId: "12330430",
  leagueName: "Egypt Division 2",
  leagueNameZh: "埃及乙",
  kickoff: "2026-12-30T12:30:00.000Z",
  singaporeDate: "2026-12-30",
  state: "post",
  statusText: "完场",
  home: side("mega", "Mega Sport", "梅加体育", 0),
  away: side("nasr", "Al Nasr", "班加西纳赛尔", 1),
});

const bafangBf = match({
  id: "bf-13664906",
  betsEventId: "13664906",
  leagueName: "Cameroon Elite One",
  leagueNameZh: "喀麦隆甲",
  kickoff: "2026-12-30T18:00:00.000Z",
  singaporeDate: "2026-12-31",
  state: "post",
  statusText: "完场",
  hasLiveOdds: true,
  market: book(),
  home: side("bafang", "Unisport Bafang", "巴方联合体育", 1),
  away: side("colombe-bf", "Colombe du Dja et Lobo", "科隆杜", 0),
});
const bafangLs = match({
  id: "ls-1906839",
  leagueName: "Cameroon Elite One",
  leagueNameZh: "喀麦隆甲",
  kickoff: "2026-12-30T18:00:00.000Z",
  singaporeDate: "2026-12-31",
  state: "post",
  statusText: "完场",
  home: side("unisport", "Unisport", "乌尼斯坡特", 1),
  away: side("colombe-ls", "Colombe", "鸽子", 0),
});

const nassrEspn = match({
  id: "401900840",
  leagueName: "Saudi Pro League",
  leagueNameZh: "沙特联",
  kickoff: "2027-01-01T16:30:00.000Z",
  singaporeDate: "2027-01-02",
  hasLiveOdds: true,
  market: book(),
  home: side("nassr", "Al Nassr", "利雅得胜利"),
  away: side("hilal", "Al Hilal", "利雅得新月"),
});
const nassrBf = match({
  id: "bf-13653216",
  betsEventId: "13653216",
  leagueName: "Saudi Pro League",
  leagueNameZh: "沙特阿拉伯职业联",
  kickoff: "2027-01-01T15:00:00.000Z",
  singaporeDate: "2027-01-01",
  home: side("nassr-bf", "Al-Nassr Riyadh", "利雅得胜利"),
  away: side("hilal-bf", "Al Hilal Riyadh", "利雅得希拉尔"),
});

async function main() {
  const saudi = collapseBetsFixtures([suqoor, neom, neomBf]);
  check("Neom and Al Suqoor stay separate", saudi.some((row) => row.home.name === "Al Kholood") && saudi.some((row) => row.home.name === "Neom SC"), saudi.map((row) => `${row.id}:${row.home.name}`).join(","));
  check("13433609 stays on Neom SC", saudi.some((row) => row.home.name === "Neom SC" && row.betsEventId === "13433609") && saudi.some((row) => row.home.name === "Al Kholood" && !row.betsEventId), saudi.map((row) => `${row.id}:${row.betsEventId}`).join(","));

  const egypt = collapseBetsFixtures([mega, delta]);
  check("Delta United and Mega Sport stay separate", egypt.length === 2 && egypt.some((row) => row.id === "bf-12330430") && egypt.some((row) => row.id === "ls-1843812"), egypt.map((row) => row.id).join(","));
  check("12330430 stays on Delta United", egypt.find((row) => row.id === "bf-12330430")?.betsEventId === "12330430" && !egypt.find((row) => row.id === "ls-1843812")?.betsEventId, egypt.map((row) => `${row.id}:${row.betsEventId}`).join(","));
  const named = localizeMatchNames(delta);
  check("Delta United keeps established Chinese names", named.home.nameZh === "三角洲联" && named.away.nameZh === "开罗纳萨", `${named.home.nameZh} v ${named.away.nameZh}`);
  const hilalNamed = localizeMatchNames(nassrBf);
  check("Al Hilal Riyadh keeps the established Chinese name", hilalNamed.away.nameZh === "利雅得新月", hilalNamed.away.nameZh);

  const cameroon = collapseBetsFixtures([bafangLs, bafangBf]);
  check("Bafang and Unisport merge", cameroon.length === 1 && cameroon[0]?.betsEventId === "13664906" && cameroon[0]?.home.score === 1 && cameroon[0]?.away.score === 0, cameroon.map((row) => `${row.id}:${row.home.name}:${row.betsEventId}`).join(","));
  check("merged Bafang row keeps odds", Boolean(cameroon[0]?.market || cameroon[0]?.hasLiveOdds), `${cameroon[0]?.hasLiveOdds}`);

  const riyadh = collapseBetsFixtures([nassrEspn, nassrBf]);
  check("Nassr and Hilal merge across the kickoff gap", riyadh.length === 1 && riyadh[0]?.betsEventId === "13653216", riyadh.map((row) => `${row.id}:${row.home.name}:${row.away.nameZh}:${row.kickoff}`).join(","));
  const merged = await mergeBetsIntoBoard([nassrEspn, bafangLs, suqoor, mega], [nassrBf, bafangBf, neomBf, delta]);
  const nassrRows = merged.filter((row) => row.id === "401900840" || row.id === "bf-13653216" || /Nassr/.test(row.home.name));
  check("merge path joins Bafang and Nassr only", merged.filter((row) => row.home.name === "Unisport" || row.home.name === "Unisport Bafang").length === 1 && nassrRows.length === 1 && nassrRows[0]?.betsEventId === "13653216" && Boolean(nassrRows[0]?.market || nassrRows[0]?.hasLiveOdds), merged.map((row) => `${row.id}:${row.home.name}:${row.betsEventId}`).join(","));
  check("merge path keeps Suqoor and Mega Sport apart", merged.some((row) => row.id === "ls-1845731") && merged.some((row) => row.home.name === "Neom SC") && merged.some((row) => row.id === "ls-1843812") && merged.some((row) => row.id === "bf-12330430"), merged.map((row) => row.id).join(","));

  if (failed) {
    console.error(`failed ${failed}`);
    process.exit(1);
  }
  console.log("ok v2.8.15 alias merges and crossed bets ids");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
