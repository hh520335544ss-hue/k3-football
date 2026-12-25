const EVENT_WORDS: Array<[RegExp, string]> = [
  [/\bYellow Card\b/gi, "黄牌"],
  [/\bRed Card\b/gi, "红牌"],
  [/\bSecond Yellow\b/gi, "两黄变红"],
  [/\bOwn Goal\b/gi, "乌龙"],
  [/\bSubstitution\b/gi, "换人"],
  [/\bPenalty\b/gi, "点球"],
  [/\bGoal\b/gi, "进球"],
  [/\bCorner\b/gi, "角球"],
  [/\bOffside\b/gi, "越位"],
  [/\bKick[- ]?off\b/gi, "开球"],
  [/\bHalf[- ]?time\b/gi, "中场"],
  [/\bFull[- ]?time\b/gi, "完场"],
  [/\bShot On Target\b/gi, "射正"],
  [/\bShot Off Target\b/gi, "射偏"],
  [/\bShot Blocked\b/gi, "射门被挡"],
  [/\bFree Kick\b/gi, "任意球"],
  [/\bGoal Kick\b/gi, "球门球"],
  [/\bThrow[- ]?in\b/gi, "界外球"],
  [/\bVideo Assistant Referee\b/gi, "视频助理裁判"],
  [/\bVAR\b/g, "视频助理裁判"],
  [/\bAssist\b/gi, "助攻"],
  [/\bAssists\b/gi, "助攻"],
];

export function localizeEventLine(text: string): string {
  let next = String(text || "");
  if (!next) return "";
  next = next
    .replace(/\bYellow Card at\s+/gi, "黄牌 ")
    .replace(/\bRed Card at\s+/gi, "红牌 ")
    .replace(/\bSubstitution at\s+/gi, "换人 ")
    .replace(/\bGoal at\s+/gi, "进球 ")
    .replace(/\bPenalty at\s+/gi, "点球 ");
  for (const [pattern, zh] of EVENT_WORDS) next = next.replace(pattern, zh);
  return next.replace(/\s{2,}/g, " ").trim();
}

export function localizeEventLines(lines: string[] | undefined): string[] {
  return (lines || []).map(localizeEventLine).filter(Boolean);
}

const TRAD: Record<string, string> = {
  奧: "奥",
  亞: "亚",
  國: "国",
  際: "际",
  隊: "队",
  聯: "联",
  賽: "赛",
  盃: "杯",
  與: "与",
  後: "后",
  東: "东",
  門: "门",
  馬: "马",
  爾: "尔",
  羅: "罗",
  華: "华",
  萬: "万",
};

export function toSimplifiedZh(value: string): string {
  return String(value || "").replace(/[奧亞國際隊聯賽盃與後東門馬爾羅華萬]/g, (ch) => TRAD[ch] || ch);
}
