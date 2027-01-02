const DROP = new Set([
  "fc", "cf", "afc", "sc", "ac", "club", "sport", "de", "the", "sporting", "royal",
  "kv", "kvc", "ksv", "sk", "sv", "fk", "if", "bk", "as", "ss", "us", "rc", "cd", "ud", "sd",
  "futebol", "sad", "clube", "football",
]);

const SUFFIX_ONLY = new Set([
  ...DROP,
  "sad", "futebol", "clube",
]);

/** Club prefixes and suffixes that do not distinguish two sides of the same fixture. */
const CLUB_AFFIX = new Set([
  ...SUFFIX_ONLY,
  "cs", "deportivo", "deportiva", "dep",
]);

const CLUB_KIND = new Set(["city", "fa", "united", "town", "athletic", "wanderers", "rovers", "county"]);

const CLUB_TAIL = new Set([
  "harriers", "athletic", "ath", "hamlet", "town", "united", "utd", "fc", "sc", "city", "rovers", "wanderers", "county",
]);

const ALIAS: Record<string, string> = {
  sint: "st",
  saint: "st",
  truidense: "truiden",
  louviere: "louviere",
  gilloise: "gilloise",
  sheff: "sheffield",
  utd: "united",
  nottm: "nottingham",
  man: "manchester",
  wba: "west brom",
  wolves: "wolverhampton",
};

const NAME_ALIAS: Record<string, string> = {
  borneo: "borneo",
  "borneo fc": "borneo",
  "borneo fc samarinda": "borneo",
  "borneo samarinda": "borneo",
  "el qanah": "olympic el qanah",
  "al qanah": "olympic el qanah",
  qanah: "olympic el qanah",
  "olympic el qanah": "olympic el qanah",
  "olympic el qanah fc": "olympic el qanah",
  "difaa el jadida": "difaa el jadida",
  "difaa hassani el jadida": "difaa el jadida",
  "difaa hassani d el jadida": "difaa el jadida",
  dhj: "difaa el jadida",
  petrojet: "petrojet",
  "police fc tt": "police fc tt",
  "wembley wanderers": "wembley wanderers",
  "diamond rock": "diamond rock",
  estrela: "estrela amadora",
  "estrela da amadora": "estrela amadora",
  "cf estrela da amadora": "estrela amadora",
  feiha: "fayha",
  fayha: "fayha",
  "al feiha": "fayha",
  "al fayha": "fayha",
  ettifaq: "ettifaq",
  ittifaq: "ettifaq",
  "ettifaq dammam": "ettifaq",
  "ittifaq dammam": "ettifaq",
  "al ettifaq": "ettifaq",
  "al ittifaq": "ettifaq",
  "al ittifaq dammam": "ettifaq",
  "al ettifaq dammam": "ettifaq",
  "diamond rock fa": "diamond rock",
  "the diamond rock fa": "diamond rock",
  hearts: "heart of midlothian",
  "heart of midlothian": "heart of midlothian",
  "heart of midlothian fc": "heart of midlothian",
  qpr: "queens park rangers",
  "queens park rangers": "queens park rangers",
  brighton: "brighton hove albion",
  "brighton hove albion": "brighton hove albion",
  "brighton and hove albion": "brighton hove albion",
  "cercle brugge": "cercle brugge",
  "cercle brugge ksv": "cercle brugge",
  "raal la louviere": "raal la louviere",
  "raal louviere": "raal la louviere",
  "waasland beveren": "beveren",
  "sk beveren": "beveren",
  beveren: "beveren",
  "oh leuven": "oud heverlee leuven",
  "oud heverlee leuven": "oud heverlee leuven",
  "oud heverlee": "oud heverlee leuven",
  "kvc westerlo": "westerlo",
  westerlo: "westerlo",
  "royal charleroi sc": "charleroi",
  "royal charleroi": "charleroi",
  "sporting charleroi": "charleroi",
  charleroi: "charleroi",
  "union st gilloise": "union st gilloise",
  "union saint gilloise": "union st gilloise",
  "union sg": "union st gilloise",
  "wolverhampton wanderers": "wolverhampton",
  wolverhampton: "wolverhampton",
  wolves: "wolverhampton",
  wba: "west brom",
  "west brom": "west brom",
  "west bromwich": "west brom",
  "west bromwich albion": "west brom",
  "sheff utd": "sheffield united",
  "sheffield utd": "sheffield united",
  "sheffield united": "sheffield united",
  "nottm forest": "nottingham forest",
  "nottingham forest": "nottingham forest",
  "man utd": "manchester united",
  "man united": "manchester united",
  "manchester united": "manchester united",
  "man city": "manchester city",
  "manchester city": "manchester city",
  "milton keynes dons": "mk dons",
  "mk dons": "mk dons",
  "havant and w": "havant waterlooville",
  "havant w": "havant waterlooville",
  "havant waterlooville": "havant waterlooville",
  "cambrian united": "cambrian clydach",
  "cambrian clydach": "cambrian clydach",
  "cardiff mu": "cardiff met university",
  "cardiff met": "cardiff met university",
  "cardiff met university": "cardiff met university",
  "cardiff metropolitan": "cardiff met university",
  "cardiff metropolitan university": "cardiff met university",
  "cong an hcmc": "ho chi minh city",
  "cong an ho chi minh": "ho chi minh city",
  "ho chi minh city": "ho chi minh city",
  "ho chi minh city fc": "ho chi minh city",
  "western sydney": "western sydney wanderers",
  "western sydney wanderers": "western sydney wanderers",
  "canberra utd": "canberra united",
  "canberra united": "canberra united",
  "montego bay utd": "montego bay united",
  "montego bay united": "montego bay united",
  "dong nai city": "binh phuoc",
  "dong nai": "binh phuoc",
  "binh phuoc": "binh phuoc",
  "dagenham redbridge": "dagenham redbridge",
  "dag red": "dagenham redbridge",
  "dag and red": "dagenham redbridge",
  "es hamam sousse": "hammam sousse",
  "es hammam sousse": "hammam sousse",
  "hamam sousse": "hammam sousse",
  "hammam sousse": "hammam sousse",
  avs: "avs",
  "avs futebol": "avs",
  "avs futebol sad": "avs",
  "avs sad": "avs",
  "al ain": "ain",
  "al-ain": "ain",
  ain: "ain",
  ajman: "ajman",
  "ajman club": "ajman",
  "al ajman": "ajman",
  "kagera sugar": "kagera sugar",
  kagera: "kagera sugar",
  "pamba sc": "pamba",
  pamba: "pamba",
  "khor fakkan": "khor fakkan",
  khorfakkan: "khor fakkan",
  "khor fakkan club": "khor fakkan",
  "khorfakkan club": "khor fakkan",
};

const WOMEN_LEAGUE_IDS = new Set(["18992"]);

export function isWomenLabel(value: string): boolean {
  const text = (value || "").trim();
  if (!text) return false;
  if (/\band\s+w$/i.test(text)) return /\b(women|ladies|wfc)\b|女足|女子/i.test(text);
  return /\b(women|ladies|wfc|fem|feminino|femenino)\b|[（(]\s*w\s*[）)]|\sW$|女足|女子/i.test(text);
}

export function fixtureIsWomen(labels: Array<string | null | undefined>): boolean {
  return labels.some((label) => Boolean(label) && isWomenLabel(String(label)));
}

export function gendersAgree(left: Array<string | null | undefined>, right: Array<string | null | undefined>): boolean {
  return fixtureIsWomen(left) === fixtureIsWomen(right);
}

export function espnLeagueId(uid: string): string {
  const match = (uid || "").match(/l:(\d+)/);
  return match?.[1] || "";
}

export function espnLeagueIsWomen(uid: string, leagueName = ""): boolean {
  const id = espnLeagueId(uid);
  if (id && WOMEN_LEAGUE_IDS.has(id)) return true;
  return isWomenLabel(leagueName);
}

export function stripGenderMarks(value: string): string {
  return (value || "")
    .replace(/\(\s*w\s*\)/gi, " ")
    .replace(/\b(women|woman|ladies|femenino|femenil|female)\b/gi, " ")
    .replace(/女足|女子/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const RESERVE_CACHE = new Map<string, string>();
const RAW_NAME_CACHE = new Map<string, string>();
const CORE_TOKENS_CACHE = new Map<string, string[]>();

export function reserveSquadMark(value: string): string {
  const cached = RESERVE_CACHE.get(value);
  if (cached !== undefined) return cached;
  const text = (value || "").trim();
  let mark = "";
  if (text) {
    if (/(?:^|[\s·.\-])(?:II|2)(?:\s*队)?$/i.test(text) || /(?:II|二)队$/i.test(text)) mark = "ii";
    else if (/(?:^|[\s·.\-])B(?:\s*队)?$/i.test(text) || /B队$/i.test(text) || /布队$/.test(text)) mark = "b";
  }
  if (RESERVE_CACHE.size > 16_000) RESERVE_CACHE.clear();
  RESERVE_CACHE.set(value, mark);
  return mark;
}

function reserveClass(mark: string): string {
  return mark === "b" || mark === "ii" ? "reserve" : mark;
}

export function reserveMarksAgree(left: string, right: string): boolean {
  return reserveClass(reserveSquadMark(left)) === reserveClass(reserveSquadMark(right));
}

function collapseInitials(value: string): string {
  const tokens = value.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.length === 1 && /^[a-z]$/.test(token)) {
      let joined = token;
      let next = index + 1;
      while (next < tokens.length && tokens[next].length === 1 && /^[a-z]$/.test(tokens[next])) {
        joined += tokens[next];
        next += 1;
      }
      if (joined.length >= 2 && joined.length <= 4) {
        out.push(joined);
        index = next - 1;
        continue;
      }
    }
    out.push(token);
  }
  return out.join(" ");
}

function rawTeamName(value: string): string {
  const cached = RAW_NAME_CACHE.get(value);
  if (cached !== undefined) return cached;
  const out = collapseInitials(stripGenderMarks(value)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " ")
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, " ")
    .trim());
  if (RAW_NAME_CACHE.size > 16_000) RAW_NAME_CACHE.clear();
  RAW_NAME_CACHE.set(value, out);
  return out;
}

function stripClubSuffixes(value: string): string {
  const tokens = value.split(/\s+/).filter(Boolean);
  while (tokens.length > 1 && CLUB_AFFIX.has(tokens[tokens.length - 1])) tokens.pop();
  while (tokens.length > 1 && CLUB_AFFIX.has(tokens[0]) && tokens[0] !== "sporting") tokens.shift();
  return tokens.join(" ");
}

const NORMALIZE_CACHE = new Map<string, string>();
const TOKEN_CACHE = new Map<string, string[]>();
const MATCH_CACHE = new Map<string, boolean>();
const SUFFIX_CACHE = new Map<string, boolean>();

function rememberCache<T>(cache: Map<string, T>, key: string, value: T): T {
  if (cache.size > 40_000) cache.clear();
  cache.set(key, value);
  return value;
}

export function normalizeTeamName(value: string): string {
  const cached = NORMALIZE_CACHE.get(value);
  if (cached !== undefined) return cached;
  const raw = rawTeamName(value);
  const stripped = stripClubSuffixes(stripLeadingArticle(raw));
  return rememberCache(NORMALIZE_CACHE, value, NAME_ALIAS[raw] || NAME_ALIAS[stripped] || stripped || raw);
}

function stripLeadingArticle(value: string): string {
  const tokens = value.split(/\s+/).filter(Boolean);
  while (tokens.length > 1 && (tokens[0] === "al" || tokens[0] === "el")) tokens.shift();
  return tokens.join(" ");
}

export function teamTokens(value: string): string[] {
  const cached = TOKEN_CACHE.get(value);
  if (cached) return cached;
  const tokens = normalizeTeamName(value)
    .split(/\s+/)
    .flatMap((token) => (ALIAS[token] || token).split(/\s+/))
    .filter((token) => token && !DROP.has(token) && token !== "w");
  return rememberCache(TOKEN_CACHE, value, tokens);
}

function clubKinds(tokens: string[]): string[] {
  return tokens.filter((token) => CLUB_KIND.has(token)).sort();
}

function clubKindsConflict(left: string[], right: string[]): boolean {
  const a = clubKinds(left);
  const b = clubKinds(right);
  if (!a.length || !b.length) return false;
  return a.join(" ") !== b.join(" ");
}

function prefixAbbrevMatch(left: string, right: string): boolean {
  const shorter = left.length <= right.length ? left : right;
  const longer = left.length <= right.length ? right : left;
  if (shorter.length < 3 || shorter === longer) return false;
  if (!longer.startsWith(shorter)) return false;
  const rest = longer.slice(shorter.length).trim();
  if (!rest) return true;
  return rest.split(/\s+/).every((token) => SUFFIX_ONLY.has(token) || DROP.has(token));
}

function tokensMatch(left: string[], right: string[]): boolean {
  if (!left.length || !right.length) return false;
  if (clubKindsConflict(left, right)) return false;
  const a = left.join(" ");
  const b = right.join(" ");
  if (a === b) return true;
  if (prefixAbbrevMatch(a, b)) return true;
  if (a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a))) {
    const shorter = a.length <= b.length ? a : b;
    const longer = a.length <= b.length ? b : a;
    const rest = longer.replace(shorter, " ").replace(/\s+/g, " ").trim();
    if (!rest || rest.split(/\s+/).every((token) => SUFFIX_ONLY.has(token) || DROP.has(token) || CLUB_KIND.has(token) === false && token.length < 3)) {
      if (!clubKindsConflict(left, right)) return rest.split(/\s+/).filter(Boolean).every((token) => SUFFIX_ONLY.has(token) || DROP.has(token));
    }
  }
  const shorter = left.length <= right.length ? left : right;
  const longer = left.length <= right.length ? right : left;
  const distinctive = shorter.filter((token) => token.length >= 3 && !DROP.has(token));
  if (!distinctive.length) return false;
  if (!distinctive.every((token) => longer.includes(token))) return false;
  const leftover = longer.filter((token) => !shorter.includes(token) && !DROP.has(token) && !SUFFIX_ONLY.has(token));
  return leftover.length === 0;
}

function clubCoreTokens(value: string): string[] {
  const cached = CORE_TOKENS_CACHE.get(value);
  if (cached) return cached;
  const tokens = rawTeamName(value).split(/\s+/).filter((token) => token && token !== "w");
  while (tokens.length > 1 && (CLUB_TAIL.has(tokens[tokens.length - 1]) || SUFFIX_ONLY.has(tokens[tokens.length - 1]) || DROP.has(tokens[tokens.length - 1]))) {
    tokens.pop();
  }
  if (CORE_TOKENS_CACHE.size > 16_000) CORE_TOKENS_CACHE.clear();
  CORE_TOKENS_CACHE.set(value, tokens);
  return tokens;
}

export function clubSuffixAlign(a: string, b: string): boolean {
  const cacheKey = `${a}\0${b}`;
  const cached = SUFFIX_CACHE.get(cacheKey);
  if (cached !== undefined) return cached;
  return rememberCache(SUFFIX_CACHE, cacheKey, clubSuffixAlignUncached(a, b));
}

function clubSuffixAlignUncached(a: string, b: string): boolean {
  if (!reserveMarksAgree(a, b)) return false;
  const youth = (value: string) => (value.match(/\bU-?(1[5-9]|2[0-3])\b/i) || [])[1] || "";
  if (youth(a) !== youth(b)) return false;
  const leftRaw = rawTeamName(a).split(/\s+/).filter(Boolean);
  const rightRaw = rawTeamName(b).split(/\s+/).filter(Boolean);
  if (clubKindsConflict(leftRaw, rightRaw)) return false;
  const left = clubCoreTokens(a);
  const right = clubCoreTokens(b);
  if (!left.length || !right.length) return false;
  const leftCore = left.join(" ");
  const rightCore = right.join(" ");
  if (leftCore === rightCore) {
    const leftKinds = clubKinds(teamTokens(a)).join(" ");
    const rightKinds = clubKinds(teamTokens(b)).join(" ");
    // "Dundee" and "Dundee United" share a core after the club tail is stripped,
    // but the tail is the club. Only treat them as the same side when both carry it.
    if (leftKinds !== rightKinds) return false;
    return leftCore.replace(/\s+/g, "").length >= 3;
  }
  const shorter = left.length <= right.length ? left : right;
  const longer = left.length <= right.length ? right : left;
  const shortText = shorter.join(" ");
  const longText = longer.join(" ");
  if (shortText.replace(/\s+/g, "").length >= 4 && (longText.startsWith(`${shortText} `) || longText.startsWith(shortText))) {
    const rest = longText.slice(shortText.length).trim();
    if (!rest || rest.split(/\s+/).every((token) => DROP.has(token) || SUFFIX_ONLY.has(token))) return true;
  }
  const distinctive = shorter.filter((token) => token.length >= 3 && !DROP.has(token) && !CLUB_TAIL.has(token));
  if (!distinctive.length) return false;
  if (!distinctive.every((token) => longer.some((item) => item === token || item.startsWith(token) || token.startsWith(item)))) return false;
  const leftover = longer.filter((token) => !shorter.includes(token) && !CLUB_TAIL.has(token) && !DROP.has(token) && !SUFFIX_ONLY.has(token));
  return leftover.length === 0;
}

export function teamNamesMatch(a: string, b: string, ignoreGender = false): boolean {
  const cacheKey = `${ignoreGender ? 1 : 0}\0${a}\0${b}`;
  const cached = MATCH_CACHE.get(cacheKey);
  if (cached !== undefined) return cached;
  return rememberCache(MATCH_CACHE, cacheKey, teamNamesMatchUncached(a, b, ignoreGender));
}

function teamNamesMatchUncached(a: string, b: string, ignoreGender: boolean): boolean {
  if (!ignoreGender && isWomenLabel(a) !== isWomenLabel(b)) return false;
  if (!reserveMarksAgree(a, b)) return false;
  const youth = (value: string) => (value.match(/\bU-?(1[5-9]|2[0-3])\b/i) || [])[1] || "";
  if (youth(a) !== youth(b)) return false;
  const left = normalizeTeamName(a);
  const right = normalizeTeamName(b);
  if (!left || !right || left.length < 2 || right.length < 2) return false;
  if (left === right) return true;
  if (prefixAbbrevMatch(left, right)) return true;
  if (left.length >= 3 && right.length >= 3 && (left.startsWith(right) || right.startsWith(left))) {
    const shorter = left.length <= right.length ? left : right;
    const longer = left.length <= right.length ? right : left;
    const rest = longer.slice(shorter.length).trim();
    if (!rest || rest.split(/\s+/).every((token) => SUFFIX_ONLY.has(token) || DROP.has(token))) return true;
  }
  if (clubSuffixAlign(a, b)) return true;
  return tokensMatch(teamTokens(a), teamTokens(b));
}

export function sideNamesMatch(names: string[], other: string[], ignoreGender = false): boolean {
  for (const left of names) {
    for (const right of other) {
      if (teamNamesMatch(left, right, ignoreGender)) return true;
    }
  }
  return false;
}

export function kickoffWithinHours(a: string, b: string, hours = 6): boolean {
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return false;
  return Math.abs(ta - tb) <= hours * 60 * 60 * 1000;
}

export function kickoffWithinMinutes(a: string, b: string, minutes = 30): boolean {
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return false;
  return Math.abs(ta - tb) <= minutes * 60_000;
}

export function squadMarksAgree(left: string, right: string): boolean {
  if (!reserveMarksAgree(left, right)) return false;
  if (isWomenLabel(left) !== isWomenLabel(right)) return false;
  const youth = (value: string) => (value.match(/\bU-?(1[5-9]|2[0-3])\b/i) || [])[1] || "";
  return youth(left) === youth(right);
}

export function fixtureSidesMatch(
  home: string[],
  away: string[],
  otherHome: string[],
  otherAway: string[],
  leftMeta: string[] = [],
  rightMeta: string[] = [],
): "direct" | "swapped" | null {
  if (!gendersAgree([...home, ...away, ...leftMeta], [...otherHome, ...otherAway, ...rightMeta])) return null;
  const direct = sideNamesMatch(home, otherHome, true) && sideNamesMatch(away, otherAway, true);
  const swapped = sideNamesMatch(home, otherAway, true) && sideNamesMatch(away, otherHome, true);
  if (direct) return "direct";
  if (swapped) return "swapped";
  return null;
}

export function matchGenderLabels(match: {
  leagueName?: string;
  leagueNameZh?: string;
  home: { name?: string; nameZh?: string; shortName?: string; abbr?: string };
  away: { name?: string; nameZh?: string; shortName?: string; abbr?: string };
}): string[] {
  return [
    match.leagueName || "",
    match.leagueNameZh || "",
    match.home.name || "",
    match.home.nameZh || "",
    match.home.shortName || "",
    match.home.abbr || "",
    match.away.name || "",
    match.away.nameZh || "",
    match.away.shortName || "",
    match.away.abbr || "",
  ];
}
