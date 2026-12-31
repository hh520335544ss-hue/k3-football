import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { oddsTrendFlatLabel, oddsTrendUnchanged } from "../lib/crown-odds-trend";
import { readStoredHistory, rememberStoredHistory, resetMarketStoreForTest } from "../lib/market-store";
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

const flat = [
  point({ at: 1, minute: "初盘", ahLine: -0.5, ahHome: 1.9, ahAway: 1.95, ouLine: 2.5, ouOver: 1.88, ouUnder: 1.98 }),
  point({ at: 2, minute: "变盘", ahLine: -0.5, ahHome: 1.9, ahAway: 1.95, ouLine: 2.5, ouOver: 1.88, ouUnder: 1.98 }),
];
const moved = [
  point({ at: 1, minute: "初盘", ahLine: -0.5, ahHome: 1.9, ahAway: 1.95 }),
  point({ at: 2, minute: "即时", ahLine: -0.75, ahHome: 1.85, ahAway: 2 }),
];

check("flat history is unchanged", oddsTrendUnchanged(flat, "ah") && oddsTrendUnchanged(flat, "ou"));
check("moved history is not unchanged", !oddsTrendUnchanged(moved, "ah"));
check("live flat label", oddsTrendFlatLabel("即时") === "初盘 = 即时 (未变盘)");
check("closing flat label", oddsTrendFlatLabel("终盘") === "初盘 = 终盘 (未变盘)");

const dir = mkdtempSync(join(tmpdir(), "k3-history-"));
process.env.K3_MARKET_SQLITE = join(dir, "markets.sqlite");
resetMarketStoreForTest();
const key = "odds:bets:history:v2:football:12070999:bet365:ft:test";
rememberStoredHistory(key, moved);
rememberStoredHistory(key, []);
resetMarketStoreForTest();
const restored = readStoredHistory(key);
check("sqlite keeps the last good history", restored?.length === 2 && restored[1]?.ahLine === -0.75, JSON.stringify(restored));
check("empty history is not stored", readStoredHistory("missing-history") == null);

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log("ok v2.8.11 history keep and unchanged label");
