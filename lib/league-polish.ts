export function polishLeagueName(nameZh: string, source = "", sport = ""): string {
  const zh = (nameZh || "").trim();
  const blob = `${zh} ${source}`.trim();
  const basketball = sport === "basketball"
    || /^(日赛|土赛|德赛|立陶宛赛|芬兰赛|西赛|奥地利赛|大不列颠赛|哈萨克斯坦赛|亚得里亚海赛|意篮甲|日篮B1|土篮超|德篮甲|立陶甲|芬篮甲|西篮甲|西篮乙|奥篮超|英篮超|哈萨克篮|亚海联)$/.test(zh)
    || /B\.?\s*League|\bBBL\b|\bBSL\b|\bLKL\b|Korisliiga|ABA League|\bSLB\b|Primera FEB|篮球/i.test(blob);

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

  if (/national league north|非职业联赛北部|英议北/i.test(blob)) return "英议北";
  if (/national league south|非职业联赛南部|英议南/i.test(blob)) return "英议南";
  if (/national league|英议联/i.test(blob) && !/north|south|北部|南部/i.test(blob)) return "英议联";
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

  const cleaned = zh.replace(/[-–—]+$/g, "").trim();
  if (cleaned && cleaned !== zh) {
    if (cleaned === "越南") return /cup|杯/i.test(blob) ? "越南杯" : /2|甲/.test(blob) ? "越南甲" : "越南超";
    return cleaned;
  }
  return zh;
}
