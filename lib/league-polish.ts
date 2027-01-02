import { championsLeagueZh } from "./league-labels";

export function polishLeagueName(nameZh: string, source = "", sport = ""): string {
  const zh = (nameZh || "").trim();
  const blob = `${zh} ${source}`.trim();
  if (sport !== "basketball") {
    const continental = championsLeagueZh(`${source} ${zh}`);
    if (continental && (zh === "欧冠" || zh === "联赛" || !zh || /champions league/i.test(zh) || continental !== "欧冠")) {
      if (continental !== "欧冠" || zh === "欧冠" || /uefa|欧洲|champions league/i.test(blob)) return continental;
    }
  }
  const isFootball = sport === "football" || /primera federacion|primera division rfef|serie c|primavera|cyprus|2\.\s*division|division 2|northern league|isthmian|pro league|laliga/i.test(blob);
  const basketball = sport === "basketball"
    || (!isFootball && (
      /^(日赛|土赛|德赛|立陶宛赛|芬兰赛|西赛|奥地利赛|大不列颠赛|哈萨克斯坦赛|亚得里亚海赛|意篮甲|日篮B1|土篮超|德篮甲|立陶甲|芬篮甲|西篮甲|西篮乙|奥篮超|英篮超|哈萨克篮|亚海联)$/.test(zh)
      || /B\.?\s*League|\bBBL\b|\bBSL\b|\bLKL\b|Korisliiga|ABA League|\bSLB\b|Primera FEB|篮球/i.test(blob)
    ));

  if (basketball) {
    if (/亚得里亚|ABA League|亚海联/i.test(blob)) return "亚海联";
    if (/哈萨克/i.test(blob)) return "哈萨克篮";
    if (/大不列颠|英国|british|\bSLB\b|英篮超/i.test(blob)) return "英篮超";
    if (/奥地利|奥篮超/i.test(blob)) return "奥篮超";
    if (/立陶宛|LKL|立陶甲/i.test(blob)) return "立陶甲";
    if (/芬兰|Korisliiga|芬篮甲/i.test(blob)) return "芬篮甲";
    if (/日本|B\.?\s*League|日篮B1|日赛/i.test(blob)) return "日篮B1";
    if (/土耳其|BSL|土篮超|土赛/i.test(blob)) return "土篮超";
    if (/德国|BBL|德篮甲|德赛/i.test(blob)) return "德篮甲";
    if (/意大利|Serie A|意篮甲|^意甲$/i.test(blob) && !/Serie A2|意篮乙/i.test(blob)) return "意篮甲";
    if (/Primera FEB|西篮乙/i.test(blob)) return "西篮乙";
    if (/西班牙|ACB|Liga Endesa|西篮甲|西赛/i.test(blob)) return "西篮甲";
  }

  // v2.8.31: General "国家 - English" and specific football league fixes
  if (/primera federaci[oó]n|primera divisi[oó]n rfef|西班牙皇家足协甲/i.test(blob)) {
    const grp = blob.match(/(?:group|grp\.?|第)\s*([12])/i);
    return grp ? `西甲联（第${grp[1]}组）` : "西甲联";
  }
  if (/campionato primavera\s*1|primavera\s*1/i.test(blob)) return "意青年";
  if (/(?:italy|意大利|意赛|意联赛|意大利丙级).*serie c|serie c\s*(?:grp\.?|group)?\s*[abc]?/i.test(blob)) {
    const grp = blob.match(/(?:grp\.?|group)\s*([abc])/i) || blob.match(/([ABC])组/);
    return grp ? `意丙${grp[1].toUpperCase()}组` : "意丙";
  }
  if (/cyprus|塞浦路斯/i.test(blob) && /(?:2\.\s*division|division\s*2|second division|塞浦路斯乙)/i.test(blob)) return "塞浦路斯乙";
  if (/cyprus|塞浦路斯/i.test(blob) && /(?:cyprus league|1\.\s*division|first division|division\s*1|塞浦路斯甲)/i.test(blob)) return "塞浦路斯甲";
  if (/england northern league division one|英格兰北部联盟甲/i.test(blob)) return "英北超";
  if (/rwanda|卢旺达/i.test(blob) && /national league|卢旺达超|英议联/i.test(blob)) return "卢旺达超";
  if (/algeria|阿尔及/i.test(blob) && /u-?20/i.test(blob)) return /cup|杯/i.test(blob) ? "阿尔及U20杯" : "阿尔及U20";
  if (/saudi|沙特/i.test(blob) && /u-?21/i.test(blob)) return /cup|杯/i.test(blob) ? "沙特U21杯" : "沙特U21";
  if (/national league north|非职业联赛北部|英议北/i.test(blob)) return "英议北";
  if (/national league south|非职业联赛南部|英议南/i.test(blob)) return "英议南";
  if (/national league/i.test(blob) && !/north|south|北部|南部/i.test(blob) && /england|英格兰|english|\bcc:en\b|\bcc:eng\b/i.test(blob)) return "英议联";
  if (/英格兰全国联|英议联/.test(zh) && !/北|南/.test(zh)) return "英议联";
  if (zh === "英议联" && /england|英格兰|english national league/i.test(blob)) return "英议联";
  if (/vietnam|越南/i.test(blob) && /u-?19/i.test(blob)) return "越南U19";
  if (/ethiopia|埃塞/i.test(blob) && /women|女足|女子/i.test(blob)) return "埃塞女足";
  if (/baller/i.test(blob)) {
    if (/\(\s*vi\s*\)|虚拟/i.test(blob)) return "英国Baller虚拟联赛(30分)";
    if (/final\s*stage/i.test(blob)) return "英国Baller联赛";
    if (/30\s*min|30分/i.test(blob)) return "英国Baller联赛(30分)";
    return "英国Baller联赛";
  }
  if (/苏格兰甲|scottish league one|scotland.*league one/i.test(blob)) return "苏甲";
  if (/北爱尔兰冠军联|北爱尔兰冠|northern ireland.*championship|nifl championship/i.test(blob)) return "北爱冠";
  if (/英格兰北部超|northern premier/i.test(blob)) return "英北超";
  if (/埃塞俄比亚超|ethiopia.*premier|ethiopian premier/i.test(blob)) return "埃塞超";
  if (/塞内加尔超|senegal.*premier|ligue 1.*senegal|senegal.*ligue 1/i.test(blob)) return "塞内超";
  if (/刚果甲|congo.*ligue 1|ligue 1.*congo/i.test(blob)) return "刚果超";
  if (/southern league|southern premier|英南超/i.test(blob)) return "英南超";
  if (/senior shield|高级组银|港银牌/i.test(blob)) return "港银牌";
  if (/mulan|木兰/i.test(blob)) return "木兰女联";
  if (/u-?19/i.test(blob) && /turk|土耳其|土超|土联|土U/i.test(blob)) return "土U19";
  if (/土耳其联U1$/i.test(zh) || zh === "土耳其联U1") return "土U19";

  if (/vietnam|越南/i.test(blob) || /^越南-?$/.test(zh)) {
    if (/cup|杯/i.test(blob)) return "越南杯";
    if (/v-?league\s*2|league 2|甲/i.test(blob)) return "越南甲";
    if (/v-?league|越南超|越南-$/i.test(blob) || zh === "越南-" || zh === "越南") return "越南超";
  }

  const youth = blob.match(/U-?(1[5-9]|2[0-3])/i);
  if (youth && /U\d?$/.test(zh) && !zh.includes(`U${youth[1]}`)) {
    const restored = `${zh.replace(/U\d?$/, "")}U${youth[1]}${/杯/.test(zh) || /cup/i.test(blob) ? "杯" : ""}`;
    return restored;
  }

  const cleaned = zh.replace(/[-–—]+$/g, "").trim();
  if (cleaned && cleaned !== zh) {
    if (cleaned === "越南") return /cup|杯/i.test(blob) ? "越南杯" : /2|甲/.test(blob) ? "越南甲" : "越南超";
    return cleaned;
  }
  return zh;
}
