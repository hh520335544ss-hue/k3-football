import "./offline-fetch";
import { playersFromEventText, usableEventPerson } from "../lib/bets-football";

const delhiTeams = ["Northern United FC", "北方联FC", "Friends United", "友联"];
const gambiaTeams = ["Hart Academy FC", "哈特学院FC", "Gambian Dutch Lions", "冈比亚荷兰狮"];
const mumbaiTeams = ["Mumbai Port Trust", "孟买港务局", "Mumbai Soccer Prodigies", "孟买足球神童"];

const cases: Array<{ text: string; teams: string[]; player: string }> = [
  // Live bf-13661817 fragments came from this BetsAPI shape: team in parentheses, trailing dash, no player.
  { text: "28' - 1st Goal -   (友联) -", teams: delhiTeams, player: "" },
  { text: "90+5' - 2nd Goal -   (北方联FC) -", teams: delhiTeams, player: "" },
  { text: "28' - 1st Goal -   (Friends United) -", teams: delhiTeams, player: "" },
  { text: "28' - 第1个进球 - (友联) -", teams: delhiTeams, player: "" },
  { text: "28' - 进球 -   (友联) -", teams: delhiTeams, player: "" },
  { text: "9' - 1st Yellow Card -   (友联)", teams: delhiTeams, player: "" },
  { text: "70' - 2nd Yellow Card - (北方联FC)", teams: delhiTeams, player: "" },
  { text: "55' - 1st Goal -   (冈比亚荷兰狮) -", teams: gambiaTeams, player: "" },
  { text: "61' - 2nd Goal -   (哈特学院FC) -", teams: gambiaTeams, player: "" },
  { text: "2' - 1st Goal -   (孟买足球神童) -", teams: mumbaiTeams, player: "" },
  { text: "31' - 1st Goal -   (伊若尼内瑟) -", teams: ["Ironi Nesher", "伊若尼内瑟", "Hapoel Beit Shean", "贝特谢安夏普尔"], player: "" },
  { text: "45' - 1st Goal -   (Brentford) -", teams: ["Brentford", "布伦特福德"], player: "" },
  // A real player is kept only when the name sits outside the team parentheses.
  { text: "45' - 1st Goal - (Brentford) - Ivan Toney", teams: ["Brentford", "布伦特福德"], player: "Ivan Toney" },
  { text: "5' - 1st Goal - Celik (Juventus) - Shot", teams: ["Juventus", "尤文图斯"], player: "Celik" },
  { text: "67' - 1st Substitution - (阿赫利) -", teams: ["阿赫利", "伊蒂哈德"], player: "" },
];

let failed = 0;
for (const item of cases) {
  const parsed = playersFromEventText(item.text, item.teams);
  if (parsed.player !== item.player) {
    failed += 1;
    console.error(`FAIL ${JSON.stringify(item.text)} => ${JSON.stringify(parsed.player)} expected ${JSON.stringify(item.player)}`);
  }
}

const fragments = ["友联) -", "北方联FC) -", "冈比亚荷兰狮) -", "哈特学院FC) -", "孟买足球神童) -", "伊若尼内瑟) -", "", "-", "A"];
for (const fragment of fragments) {
  if (usableEventPerson(fragment, delhiTeams)) {
    failed += 1;
    console.error(`FAIL fragment accepted: ${JSON.stringify(fragment)}`);
  }
}

if (usableEventPerson("Ivan Toney", ["Brentford"]) !== "Ivan Toney") {
  failed += 1;
  console.error("FAIL real player rejected");
}

if (failed) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log(`ok ${cases.length} event lines`);
process.exit(0);
