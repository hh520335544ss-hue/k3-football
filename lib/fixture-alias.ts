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
