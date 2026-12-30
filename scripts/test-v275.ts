import "./offline-fetch";
import { betsApiSingleton, betsBudgetAllows, resetBetsBudgetForTest, setBetsBudgetForTest } from "../lib/bets-client";
import { cacheSet, cacheGet, cacheSingleton } from "../lib/cache";
import { localizeTeamName } from "../lib/zh-names";

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) return;
  failed += 1;
  console.error(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

async function main() {
  const first = betsApiSingleton();
  const secondImport = await import("../lib/bets-client");
  const thirdImport = await import("../lib/bets-client");
  check("singleton same object", first === betsApiSingleton());
  check("second import same singleton", secondImport.betsApiSingleton() === first);
  check("third import same singleton", thirdImport.betsApiSingleton() === first);
  check("globalThis holds singleton", (globalThis as { __k3BetsApi?: unknown }).__k3BetsApi === first);

  resetBetsBudgetForTest();
  setBetsBudgetForTest({ remaining: 2000, limit: 3600 });
  secondImport.setBetsBudgetForTest({ remaining: 1500, limit: 3600 });
  check("shared remaining", betsApiSingleton().remaining === 1500, String(betsApiSingleton().remaining));
  check("shared header remaining", secondImport.betsBudgetSnapshot().remaining === 1500);

  resetBetsBudgetForTest();
  setBetsBudgetForTest({ remaining: 2000, limit: 3600, minuteCalls: 50 });
  check("minute cap blocks live", !betsBudgetAllows("live"));
  check("minute cap blocks corner", !betsBudgetAllows("corner"));

  setBetsBudgetForTest({ remaining: 2000, limit: 3600, minuteCalls: 43 });
  check("near cap keeps live", betsBudgetAllows("live"));
  check("near cap keeps corner", betsBudgetAllows("corner"));
  check("near cap keeps odds", betsBudgetAllows("odds"));
  setBetsBudgetForTest({ remaining: 2000, limit: 3600, minuteCalls: 46 });
  check("corner stays open while odds pause", betsBudgetAllows("corner") && !betsBudgetAllows("odds"));
  setBetsBudgetForTest({ remaining: 2000, limit: 3600, minuteCalls: 48 });
  check("corner stops before the minute cap", !betsBudgetAllows("corner"));

  setBetsBudgetForTest({ remaining: 2000, limit: 3600, minuteCalls: 47 });
  check("high minute keeps live", betsBudgetAllows("live"));
  check("high minute drops odds", !betsBudgetAllows("odds"));
  resetBetsBudgetForTest();

  cacheSet("v275-singleton", { ok: true }, 60_000);
  const cacheAgain = await import("../lib/cache");
  check("cache singleton", cacheAgain.cacheSingleton() === cacheSingleton());
  check("cache shared", Boolean(cacheAgain.cacheGet<{ ok: boolean }>("v275-singleton")?.ok));
  check("cache local", Boolean(cacheGet<{ ok: boolean }>("v275-singleton")?.ok));

  const names: Array<[string, string]> = [
  ["AS Otoho d'Oyo", "奥托贺"],
  ["ASD Fratres Perignano 2019", "弗拉特雷斯佩里尼亚诺"],
  ["ASD Pietrasanta", "彼得拉桑塔"],
  ["Alta Hirpinia Sport", "上伊尔皮尼亚"],
  ["CSE", "阿拉戈斯体育会"],
  ["RCAF", "柬埔寨皇家武装部队"],
  ["AS ZAM", "扎姆"],
  ["IAA", "坦桑尼亚伊阿"],
  ["IAA SC", "坦桑尼亚伊阿"],
  ["IAPE", "伊阿佩"],
  ["KMC", "坦桑尼亚KMC"],
  ["KMC FC", "坦桑尼亚KMC"],
  ["PVF U19", "越南足球学院 U19"],
  ["PVF-CAND U19", "越南人民公安 U19"],
  ["RBI", "印度储备银行"],
  ["SHB Da Nang U19", "岘港 U19"],
  ["SHB Da Nang FC U19", "岘港 U19"],
  ["TMT FA", "冈比亚TMT"],
  ["TTHL TDTT Gia Lai U19", "嘉莱体育训练中心 U19"],
];
  for (const [english, zh] of names) {
    const got = localizeTeamName(english);
    check(`name ${english}`, got === zh, got);
  }

  if (failed) {
    console.error(`${failed} failed`);
    process.exit(1);
  }
  console.log("ok v2.7.5 singleton, throttle, and names");
  process.exit(0);
}

void main();
