const base = process.env.BASE_URL || "http://127.0.0.1:3000";

async function main() {
  const board = await fetch(`${base}/api/matches`, { cache: "no-store" });
  const data = await board.json();
  if (!board.ok || !data.ok) {
    console.error("scoreboard failed", board.status, data);
    process.exit(1);
  }
  const matches = data.matches || [];
  const live = matches.filter((m) => m.state === "in");
  console.log(
    JSON.stringify(
      {
        source: data.sourceLabel,
        date: data.date,
        count: matches.length,
        live: live.length,
        sample: matches.slice(0, 5).map((m) => ({
          id: m.id,
          league: m.leagueNameZh,
          state: m.state,
          minute: m.minute || m.kickoffTime,
          home: m.home.nameZh,
          away: m.away.nameZh,
          score: `${m.home.score ?? "-"}-${m.away.score ?? "-"}`,
        })),
      },
      null,
      2,
    ),
  );
  if (matches.length === 0) {
    console.error("no matches returned");
    process.exit(1);
  }
  const target = live[0] || matches.find((m) => m.state === "post") || matches[0];
  if (/^\d+$/.test(target.id)) {
    const detail = await fetch(`${base}/api/matches/${target.id}`, { cache: "no-store" });
    const body = await detail.json();
    if (!detail.ok || !body.ok) {
      console.error("detail failed", detail.status, body);
      process.exit(1);
    }
    console.log(
      "detail",
      body.match.home.nameZh,
      body.match.home.score,
      body.match.away.score,
      body.match.away.nameZh,
      "events",
      (body.match.events || []).length,
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
