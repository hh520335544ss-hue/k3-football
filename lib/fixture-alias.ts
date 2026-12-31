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
  grimsby: "grimsby",
  grimsbytown: "grimsby",
  格林斯比: "grimsby",
  格里姆斯比: "grimsby",
  oldham: "oldham",
  oldhamathletic: "oldham",
  奥尔德汉姆: "oldham",
  奥德汉姆: "oldham",
  newportcounty: "newportcounty",
  newport: "newportcounty",
  纽波特郡队: "newportcounty",
  纽波特郡: "newportcounty",
  shrewsbury: "shrewsbury",
  shrewsburytown: "shrewsbury",
  舒斯贝利: "shrewsbury",
  什鲁斯伯里: "shrewsbury",
  accrington: "accrington",
  accringtonstanley: "accrington",
  艾宁顿: "accrington",
  阿克利顿斯坦利: "accrington",
  rotherham: "rotherham",
  rotherhamunited: "rotherham",
  罗瑟汉姆: "rotherham",
  罗瑟勒姆: "rotherham",
  hatta: "hatta",
  hattadubai: "hatta",
  hattaclub: "hatta",
  hattasc: "hatta",
  哈塔: "hatta",
  哈塔杜拜: "hatta",
  哈特塔杜巴伊: "hatta",
  alwahda: "alwahda",
  alwahdaabudhabi: "alwahda",
  alwahdasc: "alwahda",
  阿尔瓦赫达: "alwahda",
  阿尔瓦达: "alwahda",
  阿尔瓦达阿布扎比: "alwahda",
  瓦赫达: "alwahda",
  瓦赫达阿布扎比: "alwahda",
  瓦赫达阿布德哈比: "alwahda",
  bafang: "unisportbafang",
  unisport: "unisportbafang",
  unisportbafang: "unisportbafang",
  乌尼斯坡特: "unisportbafang",
  巴方联合体育: "unisportbafang",
  colombe: "colombe",
  colombedudjaetlobo: "colombe",
  鸽子: "colombe",
  科隆杜: "colombe",
  alhilal: "alhilal",
  alhilalriyadh: "alhilal",
  利雅得新月: "alhilal",
  利雅得希拉尔: "alhilal",
  希拉尔: "alhilal",
  deltaunited: "deltaunited",
  三角洲联: "deltaunited",
  德尔塔联: "deltaunited",
  alnasrcairo: "alnasrcairo",
  开罗纳萨: "alnasrcairo",
  纳斯尔卡伊罗: "alnasrcairo",
};

export function aliasTeamKey(name: string): string {
  const raw = (name || "")
    .toLowerCase()
    .replace(/\(w\)|\bwomen\b|\bwoman\b|\bladies\b|\bw\b|女足|女子/gi, " ")
    .replace(/足球俱乐部/g, " ")
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, "");
  return TEAM_ALIAS[raw] || raw;
}

function aliasWomen(value: string): boolean {
  return /\b(women|ladies|wfc|fem|feminino|femenino)\b|\(\s*w\s*\)|\sW$|女足|女子/i.test(value || "");
}

function aliasYouth(value: string): string {
  return ((value || "").match(/\bU-?(1[5-9]|2[0-3])\b/i) || [])[1] || "";
}

function aliasReserve(value: string): string {
  const text = (value || "").trim();
  if (!text) return "";
  if (/(?:^|[\s·.\-])(?:II|2)(?:\s*队)?$/i.test(text) || /(?:II|二)队$/i.test(text)) return "ii";
  if (/(?:^|[\s·.\-])B(?:\s*队)?$/i.test(text) || /B队$/i.test(text) || /布队$/.test(text)) return "b";
  return "";
}

export function aliasTeamsMatch(left: string, right: string): boolean {
  if (aliasWomen(left) !== aliasWomen(right)) return false;
  if (aliasYouth(left) !== aliasYouth(right)) return false;
  if (aliasReserve(left) !== aliasReserve(right)) return false;
  const a = aliasTeamKey(left);
  const b = aliasTeamKey(right);
  if (!a || !b || a.length < 2 || b.length < 2) return false;
  return a === b;
}

export function mappedAliasKey(name: string): string {
  const key = aliasTeamKey(name);
  return key && TEAM_ALIAS[key] ? TEAM_ALIAS[key] : "";
}
