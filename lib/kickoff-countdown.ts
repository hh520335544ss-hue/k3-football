/** Upcoming kickoff countdown from the published kickoff instant. Missing kickoff stays empty of invented times. */
export function kickoffCountdown(kickoff: string, now = Date.now()): string {
  const kick = Date.parse(kickoff || "");
  if (!Number.isFinite(kick)) return "暂无数据";
  const diff = kick - now;
  if (diff <= 0) return "即将开球";
  const totalMin = Math.floor(diff / 60_000);
  const days = Math.floor(totalMin / (60 * 24));
  const hours = Math.floor((totalMin % (60 * 24)) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `${days}天${hours}小时后开赛`;
  if (hours > 0) return `${hours}小时${mins}分后开赛`;
  if (mins > 0) return `${mins}分钟后开赛`;
  return "即将开球";
}
