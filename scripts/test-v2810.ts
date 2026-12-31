import {
  chooseOddsTrend,
  oddsTrendChanges,
  oddsTrendSourceLabel,
  oddsTrendSummary,
  oddsTrendVisible,
} from "../lib/crown-odds-trend";
import type { OddsHistoryPoint } from "../lib/types";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

function point(partial: Partial<OddsHistoryPoint> & Pick<OddsHistoryPoint, "at" | "minute">): OddsHistoryPoint {
  return {
    scoreHome: null,
    scoreAway: null,
    ahLine: null,
    ahHome: null,
    ahAway: null,
    ouLine: null,
    ouOver: null,
    ouUnder: null,
    mlHome: null,
    mlDraw: null,
    mlAway: null,
    ...partial,
  };
}

const bet365 = [
  point({ at: 1, minute: "初盘", ahLine: -1.25, ahHome: 1.8, ahAway: 2, ouLine: 2.75, ouOver: 1.95, ouUnder: 1.85 }),
  point({ at: 2, minute: "12-30 19:53", ahLine: -1.75, ahHome: 1.85, ahAway: 1.95, ouLine: 3, ouOver: 1.95, ouUnder: 1.85 }),
  point({ at: 3, minute: "12-30 20:10", ahLine: -1.75, ahHome: 1.85, ahAway: 1.95, ouLine: 3, ouOver: 1.95, ouUnder: 1.85 }),
  point({ at: 4, minute: "51'", ahLine: -1, ahHome: 1.725, ahAway: 1.975, ouLine: 6.75, ouOver: 1.775, ouUnder: 2.025 }),
];

check("bet365 is labeled Bet365", oddsTrendSourceLabel("bet365") === "Bet365");
check("bet365 is never labeled 皇冠", oddsTrendSourceLabel("bet365") !== "皇冠");
check("crown is labeled 皇冠", oddsTrendSourceLabel("crown") === "皇冠" && oddsTrendSourceLabel("singbet") === "皇冠");

const fallback = chooseOddsTrend([], bet365);
check("missing crown history falls back to bet365", fallback.source === "bet365" && fallback.history === bet365);
const preferred = chooseOddsTrend([
  point({ at: 9, minute: "初盘", ahLine: -0.5, ahHome: 1.9, ahAway: 1.95 }),
  point({ at: 10, minute: "即时", ahLine: -0.75, ahHome: 1.88, ahAway: 1.98 }),
], bet365);
check("crown history wins when it exists", preferred.source === "crown" && preferred.history[0]?.ahLine === -0.5);
check("no history stays hidden", chooseOddsTrend([], []).source === "" && !oddsTrendVisible("", []) && !oddsTrendVisible("bet365", []));
check("bet365 history is visible", oddsTrendVisible("bet365", bet365));
check("unlabeled source stays hidden", !oddsTrendVisible("sbobet", bet365));

const ah = oddsTrendSummary(bet365, "ah", "HK");
check("asian summary runs from opening to latest", ah?.openMinute === "初盘" && ah.liveMinute === "51'" && ah.openLine === "-1/1.5" && ah.liveLine === "-1", `${ah?.openLine} ${ah?.liveLine}`);
check("asian line rise shows an up arrow", ah?.lineArrow === "↑", ah?.lineArrow);
check("home water drop shows a down arrow", ah?.leftArrow === "↓", ah?.leftArrow);

const changes = oddsTrendChanges(bet365, "ah", "HK");
check("unchanged snapshots are omitted from the short list", changes.length === 2, String(changes.length));
check("change list keeps real times", changes[0]?.minute === "12-30 19:53" && changes[1]?.minute === "51'", changes.map((row) => row.minute).join(","));
check("change list does not invent a missing water", oddsTrendChanges([
  point({ at: 1, minute: "初盘", ahLine: -0.5, ahHome: 1.9, ahAway: 1.9 }),
  point({ at: 2, minute: "即时", ahLine: -0.5, ahHome: 1.8, ahAway: null }),
], "ah", "EU")[0]?.right === "—");

const many = Array.from({ length: 9 }, (_, index) => point({
  at: index + 1,
  minute: index === 0 ? "初盘" : `${index}'`,
  ahLine: -0.5 - index * 0.25,
  ahHome: 1.9,
  ahAway: 1.9,
}));
check("short list keeps the latest six changes", oddsTrendChanges(many, "ah", "HK").length === 6 && oddsTrendChanges(many, "ah", "HK")[0]?.minute === "3'");

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("ok v2.8.10 odds trend source and change list");
