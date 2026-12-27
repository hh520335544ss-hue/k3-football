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
