import { CROWN_TREND_EMPTY, crownMarketChanged, crownTrendRows, crownTrendVisible, isCrownHistorySource } from "../lib/crown-odds-trend";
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

check("crown source is accepted", isCrownHistorySource("crown") && isCrownHistorySource("singbet"));
check("bet365 is not treated as crown", !isCrownHistorySource("bet365") && !crownTrendVisible("bet365", [
  point({ at: 1, minute: "初盘", ahLine: -0.5, ahHome: 1.9, ahAway: 1.95 }),
  point({ at: 2, minute: "即时", ahLine: -0.75, ahHome: 1.85, ahAway: 2.0 }),
]));

const unchanged = [
  point({ at: 1, minute: "初盘", ahLine: -0.5, ahHome: 1.9, ahAway: 1.95, ouLine: 2.5, ouOver: 1.88, ouUnder: 1.98 }),
  point({ at: 2, minute: "即时", ahLine: -0.5, ahHome: 1.9, ahAway: 1.95, ouLine: 2.5, ouOver: 1.88, ouUnder: 1.98 }),
];
check("flat crown snapshots stay empty", !crownTrendVisible("crown", unchanged) && crownTrendRows(unchanged, "ah", "HK").length === 0);
check("empty copy", CROWN_TREND_EMPTY === "暂无变化");

const moved = [
  point({ at: 1, minute: "初盘", ahLine: 1, ahHome: 1.98, ahAway: 1.88, ouLine: 2.75, ouOver: 2, ouUnder: 1.85 }),
  point({ at: 2, minute: "12-28 08:22", ahLine: 1.25, ahHome: 1.8, ahAway: 2.05, ouLine: 2.75, ouOver: 2, ouUnder: 1.85 }),
  point({ at: 3, minute: "即时", ahLine: 1.25, ahHome: 1.8, ahAway: null, ouLine: null, ouOver: null, ouUnder: null }),
];
check("asian line and water changes are detected", crownMarketChanged(moved, "ah"));
check("missing later totals do not invent a totals move", !crownMarketChanged(moved, "ou"));
const ahRows = crownTrendRows(moved, "ah", "HK");
check("timeline keeps only captured asian snapshots", ahRows.length === 3, String(ahRows.length));
check("opening line stays the captured line", ahRows[0]?.line === "+1" && ahRows[0]?.minute === "初盘", ahRows[0]?.line);
check("line rise shows an up arrow", ahRows[1]?.line === "+1/1.5" && ahRows[1]?.lineArrow === "↑", `${ahRows[1]?.line}${ahRows[1]?.lineArrow}`);
check("home water drop shows a down arrow", ahRows[1]?.leftArrow === "↓", ahRows[1]?.left);
check("missing away water stays blank", ahRows[2]?.right === "—" && ahRows[2]?.rightArrow === "", ahRows[2]?.right);
check("totals timeline stays empty without a real change", crownTrendRows(moved, "ou", "HK").length === 0);

const totalsOnly = [
  point({ at: 1, minute: "初盘", ouLine: 2.5, ouOver: 1.9, ouUnder: 1.9 }),
  point({ at: 2, minute: "即时", ouLine: 2.75, ouOver: 1.82, ouUnder: 2.02 }),
];
const ouRows = crownTrendRows(totalsOnly, "ou", "EU");
check("totals line move is shown from snapshots", ouRows[1]?.line === "2.5/3" && ouRows[1]?.lineArrow === "↑", ouRows[1]?.line);
check("one snapshot is not a timeline", crownTrendRows(totalsOnly.slice(0, 1), "ou", "EU").length === 0);

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("ok v2.8.9 crown odds timeline");
