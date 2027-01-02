export function ballerLeagueLabel(leagueBlob: string, teamBlob = ""): string | null {
  const league = (leagueBlob || "").trim();
  const teams = (teamBlob || "").trim();
  const blob = `${league} ${teams}`.trim();
  if (!blob) return null;
  if (!/baller/i.test(blob) && !/英国baller/i.test(blob)) return null;
  if (/\(\s*vi\s*\)|虚拟/i.test(blob)) return "英国Baller虚拟联赛(30分)";
  if (/final\s*stage/i.test(league)) return "英国Baller联赛";
  if (/30\s*min|30分/i.test(blob)) return "英国Baller联赛(30分)";
  return "英国Baller联赛";
}

const LEAGUE_CANON: Array<[RegExp, string]> = [
  [/vietnam\s*u-?19|越南冠u19|越u19|越南u19/i, "越南U19"],
  [/ethiopia\s*higher\s*league\s*women|埃塞俄比亚联女足|埃塞女足/i, "埃塞女足"],
  [/英格兰全国联/i, "英议联"],
  [/uae\s*division\s*1|uaedivision1|阿联酋甲/i, "阿联酋甲"],
  [/congo\s*premier\s*league|congopremierleague|刚果超/i, "刚果超"],
  [/qatar\s*stars\s*cup|qatarstarscup|卡塔尔星杯/i, "卡塔尔星杯"],
  [/niger\s*cup|nigercup|尼日尔杯/i, "尼日尔杯"],
  [/jamaica\s*premier\s*league|jamaicapremierleague|牙买加超|牙买加甲/i, "牙买加超"],
  [/trinidad\s*(?:&|and)?\s*tobago\s*premier|trinidad.*premier|特立尼达和多巴哥超/i, "特立尼达和多巴哥超"],
  [/tanzania\s*cup|tanzaniacup/i, "坦桑尼亚杯"],
  [/tanzania\s*premier\s*league|tanzaniapremierleague|坦桑尼亚足球超级联赛|坦桑尼亚足球超|坦桑超/i, "坦桑超"],
  [/maldives\s*premier\s*league|maldivespremierleague/i, "马尔代夫超"],
  [/mali\s*premiere\s*division|malipremieredivision/i, "马里甲"],
  [/sierra\s*leone\s*premier\s*league|sierraleonepremierleague/i, "塞拉利昂超"],
  [/ivory\s*coast\s*ligue\s*2|cote\s*d['’]?ivoire\s*ligue\s*2|ivorycoastligue2|科特迪瓦乙/i, "科特迪瓦乙"],
  [/(?:ivory\s*coast|cote\s*d['’]?ivoire)\s*(?:premier\s*division|ligue\s*1)|ivorycoastpremierdivision|ivorycoastligue1|科特迪瓦(?:超级联赛|超|甲)(?!级乙|乙)|科特超/i, "科特迪瓦超"],
  [/egypt(?:ian)?\s*premier(?:\s*league)?\s*women|egyptpremierleaguewomen|埃及女超|埃及超女足/i, "埃及女超"],
  [/egypt(?:ian)?\s*(?:division\s*2|2nd division|second division)|egyptdivision2|埃及乙/i, "埃及乙"],
  [/egypt(?:ian)?\s*(?:division\s*1|1st division|premier(?:\s*league)?)(?!\s*women)|egyptdivision1|埃及超级联赛|埃及超(?!女)/i, "埃及超"],
  [/tunisia\s*(?:league\s*1|ligue\s*1|ligue\s*professionnelle\s*1)|tunisialeague1|突尼斯甲|突尼斯超/i, "突尼斯超"],
  [/(?:uae|united arab emirates)\s*pro(?:fessional)?\s*league|阿联酋职业联|阿联酋超/i, "阿联酋超"],
  [/jordan\s*(?:pro(?:fessional)?\s*)?league|约旦联|约旦超/i, "约旦超"],
  [/oman\s*(?:professional\s*)?league|阿曼职业联|阿曼联|阿曼赛|阿曼超/i, "阿曼超"],
  [/iraq\s*premier\s*league|伊拉克足球超级联赛|伊拉克超/i, "伊拉克超"],
  [/england\s*league\s*1|england\s*league\s*one|英格兰.*league\s*one|英甲/i, "英甲"],
  [/england\s*league\s*two|england\s*league\s*2|英格兰乙|英乙/i, "英乙"],
  [/(?:uae|united arab emirates)\s*u-?19|uaeu19|阿联酋u19|uae u19 league/i, "阿联酋U19联赛"],
  [/saudi(?:\s*arabia)?\s*division\s*1|saudidivision1|沙特阿拉伯甲|沙特甲/i, "沙特甲"],
  [/hong\s*kong\s*u-?22|hongkongu22|香港U22联|港U22|香港U22/i, "香港U22"],
  [/malawi\s*(?:super\s*)?league\s*women|malawileaguewomen|马拉维超女足|马拉维女足/i, "马拉维女足"],
  [/gambia\s*gfa\s*league|gambiagfaleague|冈比亚足协联|冈比亚联赛/i, "冈比亚联赛"],
  [/rwanda\s*super\s*cup|rwandasupercup|卢旺达超级杯/i, "卢旺达超级杯"],
  [/u-?20\s*international|u20international|国际赛U20|U20国际赛/i, "U20国际赛"],
  [/emperor'?s?\s*cup|japan\s*fa\s*cup|日本足总杯|天皇杯/i, "天皇杯"],
  [/zanzibar\s*mapinduzi(?:\s*cup)?|mapinduzi\s*cup|桑给巴尔革命杯/i, "桑给巴尔革命杯"],
  [/thailand\s*league\s*cup|thai\s*league\s*cup|泰国联赛杯|泰联杯/i, "泰联杯"],
  [/uzbekistan\s*1st\s*division|uzbekistan\s*first\s*division|乌兹别克斯坦甲/i, "乌兹别克斯坦甲"],
  [/mali\s*league\s*women|mali\s*league\s*女足|马里联女足/i, "马里联女足"],
  [/america\s*friendlies|美洲友谊赛/i, "美洲友谊赛"],
  [/carling|carabao|efl cup|english league cup|英联杯|(?<!泰)联赛杯/i, "联赛杯"],
  [/ta[cç]a de portugal|portugal cup|葡萄牙杯/i, "葡萄牙杯"],
  [/liga\s*portugal\s*2|portugal\s*segunda(?:\s*liga)?|segunda\s*liga.*portugal|葡萄牙甲|葡甲/i, "葡甲"],
  [/a-?league\s*women|australia(?:n)?\s*a\s*league\s*women|澳大利亚a联女足|澳女足/i, "澳女足"],
  [/uae\s*u-?21\s*cup|uaeu21cup|阿联酋杯u21|阿联酋u21杯/i, "阿联酋U21杯"],
  [/uganda\s*premier\s*league|ugandapremierleague|乌干达超/i, "乌干达超"],
  [/costa\s*rica|costarican|哥斯达黎加|哥斯甲/i, "哥斯达黎加甲"],
  [/spanish\s*laliga\s*2|laliga\s*2|laliga2|西班牙乙|西乙/i, "西乙"],
  [/indonesia(?:n)?\s*(?:liga\s*1|super league)|印尼超/i, "印尼超"],
  [/egypt(?:ian)?\s*premier(?:\s*league)?(?!\s*women)|埃及超级联赛|埃及超(?!女)/i, "埃及超"],
  [/botola\s*pro|morocco(?:can)?\s*premier|摩洛哥超/i, "摩洛哥超"],
];

export function canonicalLeagueLabel(blob: string): string | null {
  const text = (blob || "").trim();
  if (!text) return null;
  const baller = ballerLeagueLabel(text);
  if (baller) return baller;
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
