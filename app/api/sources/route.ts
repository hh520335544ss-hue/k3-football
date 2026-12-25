import { serverApiFootballKey } from "@/lib/api-football";

export const dynamic = "force-dynamic";

export async function GET() {
  const apiFootball = Boolean(serverApiFootballKey());
  const apiSports = Boolean(process.env.API_SPORTS_KEY?.trim() || serverApiFootballKey());
  const pandascore = Boolean(process.env.PANDASCORE_API_KEY?.trim());
  const betsapi = Boolean(process.env.BETSAPI_TOKEN?.trim());
  return Response.json({
    ok: true,
    apiFootball,
    apiSports,
    pandascore,
    betsapi,
    sports: {
      football: betsapi ? "BetsAPI 足球实时源 + LiveScore / ESPN" : apiFootball ? "全网实时源 (API-Football)" : "免费公开源 (LiveScore 全球 + ESPN)",
      basketball: apiSports ? "全球篮球可接入" : "免费公开源 (LiveScore 全球篮球 + ESPN)",
      esports: pandascore ? "电竞实时源已接通" : "待配置 PANDASCORE_API_KEY",
      tennis: "免费公开源 (ESPN ATP / WTA)",
      baseball: apiSports ? "全球棒球可接入" : "免费公开源 (ESPN MLB)",
      volleyball: apiSports ? "全球排球源已接通" : "免费公开源 (ESPN 大学排球)",
      table_tennis: betsapi ? "乒乓球实时源已接通" : "待配置 BETSAPI_TOKEN",
      badminton: betsapi ? "羽毛球实时源已接通" : "待配置 BETSAPI_TOKEN",
    },
  });
}
