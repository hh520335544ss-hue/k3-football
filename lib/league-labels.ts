const LEAGUE_CANON: Array<[RegExp, string]> = [
  [/uae\s*division\s*1|uaedivision1|阿联酋甲/i, "阿联酋甲"],
  [/congo\s*premier\s*league|congopremierleague|刚果超/i, "刚果超"],
  [/qatar\s*stars\s*cup|qatarstarscup|卡塔尔星杯/i, "卡塔尔星杯"],
  [/niger\s*cup|nigercup|尼日尔杯/i, "尼日尔杯"],
  [/jamaica\s*premier\s*league|jamaicapremierleague|牙买加超|牙买加甲/i, "牙买加超"],
  [/trinidad\s*(?:&|and)?\s*tobago\s*premier|trinidad.*premier|特立尼达和多巴哥超/i, "特立尼达和多巴哥超"],
  [/tanzania\s*cup|tanzaniacup/i, "坦桑尼亚杯"],
  [/maldives\s*premier\s*league|maldivespremierleague/i, "马尔代夫超"],
  [/mali\s*premiere\s*division|malipremieredivision/i, "马里甲"],
  [/sierra\s*leone\s*premier\s*league|sierraleonepremierleague/i, "塞拉利昂超"],
  [/ivory\s*coast\s*ligue\s*2|ivorycoastligue2/i, "科特迪瓦乙"],
  [/emperor'?s?\s*cup|japan\s*fa\s*cup|日本足总杯|天皇杯/i, "天皇杯"],
  [/carling|carabao|efl cup|english league cup|联赛杯/i, "联赛杯"],
  [/liga\s*portugal\s*2|portugal\s*segunda(?:\s*liga)?|segunda\s*liga.*portugal|葡萄牙甲|葡甲/i, "葡甲"],
  [/a-?league\s*women|australia(?:n)?\s*a\s*league\s*women|澳大利亚a联女足|澳女足/i, "澳女足"],
];

export function canonicalLeagueLabel(blob: string): string | null {
  const text = (blob || "").trim();
  if (!text) return null;
  for (const [pattern, zh] of LEAGUE_CANON) {
    if (pattern.test(text)) return zh;
  }
  return null;
}

export function championsLeagueZh(blob: string): string | null {
  const text = (blob || "").trim();
  if (!text) return null;
  const asian = /afc|亚足联|亚洲|亚冠/i.test(text);
  const african = /caf|非洲|非冠/i.test(text);
  const concacaf = /concacaf|中北美|中北美洲/i.test(text);
  if (asian && /champions league elite|亚冠精英/i.test(text)) {
    return "亚冠精英";
  }
  if (asian && /champions league two|亚冠二级|亚冠2/i.test(text)) return "亚冠二级";
  if (asian && /champions league|亚冠/i.test(text)) return "亚冠";
  if (african && /champions league|非洲冠军|非冠/i.test(text)) return "非冠";
  if (concacaf && /champions/i.test(text)) return "中北美冠";
  if (/conference league|欧协联/i.test(text) && !asian && !african && !concacaf) return "欧协联";
  if (/europa league|欧联/i.test(text) && !/conference|欧协/i.test(text) && !asian && !african && !concacaf) return "欧联";
  if (/champions league|欧冠/i.test(text) && !asian && !african && !concacaf && !/conference|europa|欧联|欧协|篮球|basket/i.test(text)) return "欧冠";
  return null;
}
