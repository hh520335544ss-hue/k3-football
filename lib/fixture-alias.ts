const TEAM_ALIAS: Record<string, string> = {
  kashiwareysol: "kashiwareysol",
  kashiwa: "kashiwareysol",
  柏雷素尔: "kashiwareysol",
  柏雷索尔: "kashiwareysol",
  gambaosaka: "gambaosaka",
  gamba: "gambaosaka",
  大阪飞脚: "gambaosaka",
  大阪钢巴: "gambaosaka",
  centralcoastmariners: "centralcoastmariners",
  centralcoast: "centralcoastmariners",
  中央海岸水手: "centralcoastmariners",
  中央海岸: "centralcoastmariners",
  中部海岸: "centralcoastmariners",
  中部海岸海员: "centralcoastmariners",
  中部海岸海员足球俱乐部: "centralcoastmariners",
  adelaideunited: "adelaideunited",
  adelaide: "adelaideunited",
  阿德莱德联: "adelaideunited",
  阿德莱德: "adelaideunited",
  avs: "avs",
  avsfutebol: "avs",
  avsfutebolsad: "avs",
  avssad: "avs",
  阿维什镇: "avs",
  borneo: "borneo",
  borneofc: "borneo",
  borneofcsamarinda: "borneo",
  borneosamarinda: "borneo",
  婆罗洲: "borneo",
  婆罗洲fc: "borneo",
  博尔内奥: "borneo",
  elqanah: "qanah",
  alqanah: "qanah",
  qanah: "qanah",
  olympicelqanah: "qanah",
  olympicelqanahfc: "qanah",
  阿尔卡纳: "qanah",
  卡纳夫: "qanah",
  difaaeljadida: "difaajadida",
  difaahassanideljadida: "difaajadida",
  difaahassanieljadida: "difaajadida",
  dhj: "difaajadida",
  杰迪代防御: "difaajadida",
  迪法埃尔贾迪达: "difaajadida",
  petrojet: "petrojet",
  彼特捷德: "petrojet",
  佩特洛捷特: "petrojet",
  policefctt: "policefctt",
  policett: "policefctt",
  特立尼达警察: "policefctt",
  警察fctt: "policefctt",
  wembleyrangers: "wembleyrangers",
  wembleyrangersvi: "wembleyrangersvi",
  wembleywanderers: "wembleywanderers",
  温布利流浪者: "wembleyrangers",
  韦姆布莱流浪者维: "wembleyrangersvi",
  diamondrock: "diamondrock",
  diamondrockfa: "diamondrock",
  thediamondrockfa: "diamondrock",
  钻石岩: "diamondrock",
  dulwichhamlet: "dulwichhamlet",
  dulwich: "dulwichhamlet",
  达维奇: "dulwichhamlet",
  达威奇: "dulwichhamlet",
  alain: "alain",
  ain: "alain",
  艾因: "alain",
  阿尔艾茵: "alain",
  艾因队: "alain",
  ajman: "ajman",
  ajmanclub: "ajman",
  阿治曼: "ajman",
  阿积曼: "ajman",
  kagerasugar: "kagerasugar",
  kagera: "kagerasugar",
  喀格拉制糖: "kagerasugar",
  卡格拉制糖: "kagerasugar",
  pamba: "pamba",
  pambasc: "pamba",
  帕姆巴: "pamba",
  khorfakkan: "khorfakkan",
  khorfakkanclub: "khorfakkan",
  豪尔费坎: "khorfakkan",
};

export function aliasTeamKey(name: string): string {
  const raw = (name || "")
    .toLowerCase()
    .replace(/\(w\)|\bwomen\b|\bwoman\b|\bladies\b|\bw\b|女足|女子/gi, " ")
    .replace(/足球俱乐部/g, " ")
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, "");
  return TEAM_ALIAS[raw] || raw;
}

export function aliasTeamsMatch(left: string, right: string): boolean {
  const a = aliasTeamKey(left);
  const b = aliasTeamKey(right);
  if (!a || !b || a.length < 2 || b.length < 2) return false;
  return a === b;
}

export function mappedAliasKey(name: string): string {
  const key = aliasTeamKey(name);
  return key && TEAM_ALIAS[key] ? TEAM_ALIAS[key] : "";
}
