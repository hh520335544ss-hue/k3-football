import { NextResponse } from "next/server";
import { loadMatchPanlu } from "@/lib/panlu";
import { peekMatchSnapshot } from "@/lib/match-snapshot";
import type { Match } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const matchId = (searchParams.get("matchId") || "").trim();
  const betsEventId = (searchParams.get("betsEventId") || "").trim();
  const token = (process.env.BETSAPI_TOKEN || "").trim();

  if (!matchId && !betsEventId) {
    return NextResponse.json({ matchId: "", source: "", home: null, away: null }, { status: 400 });
  }

  const snap = matchId ? peekMatchSnapshot(matchId) : null;
  const match: Match = snap
    ? { ...snap, betsEventId: snap.betsEventId || betsEventId || undefined }
    : {
        id: matchId || `bf-${betsEventId}`,
        sport: "football",
        leagueId: "",
        leagueName: "",
        leagueNameZh: "",
        kickoff: "",
        leagueSlug: "",
        leagueColor: "#22c55e",
        kickoffTime: "23:00",
        singaporeDate: "2027-01-02",
        clockSeconds: null,
        period: 0,
        htHome: null,
        htAway: null,
        venue: "",
        events: [],
        stats: null,
        referenceLine: null,
        state: "pre",
        statusText: "",
        minute: "",
        home: {
          id: (searchParams.get("homeId") || "").trim(),
          name: (searchParams.get("homeName") || "").trim(),
          nameZh: (searchParams.get("homeNameZh") || searchParams.get("homeName") || "").trim(),
          shortName: "",
          abbr: "",
          logo: "",
          score: null,
          corners: null,
          yellow: 0,
          red: 0,
        },
        away: {
          id: (searchParams.get("awayId") || "").trim(),
          name: (searchParams.get("awayName") || "").trim(),
          nameZh: (searchParams.get("awayNameZh") || searchParams.get("awayName") || "").trim(),
          shortName: "",
          abbr: "",
          logo: "",
          score: null,
          corners: null,
          yellow: 0,
          red: 0,
        },
        betsEventId: betsEventId || (matchId.startsWith("bf-") ? matchId.slice(3) : undefined),
      };

  try {
    const payload = await loadMatchPanlu(match, token);
    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "public, max-age=300",
      },
    });
  } catch {
    return NextResponse.json(
      { matchId: match.id, source: "", home: null, away: null },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
}
