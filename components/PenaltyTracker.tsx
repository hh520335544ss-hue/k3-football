"use client";

import { isPenaltyShootout, penaltyScoreText, realPenaltyKicks } from "@/lib/penalty";
import type { Match } from "@/lib/types";

function KickMark({ kind }: { kind: "scored" | "missed" }) {
  return <i className={`pen-kick ${kind}`} aria-label={kind === "scored" ? "点球命中" : "点球未进"}>{kind === "scored" ? "⚽" : "❌"}</i>;
}

export function PenaltyTracker({ match }: { match: Match }) {
  if (!isPenaltyShootout(match)) return null;
  const score = penaltyScoreText(match);
  if (!score) return null;
  const kicks = realPenaltyKicks(match);
  return (
    <div className="pen-tracker" data-pen-tracker={kicks ? "kicks" : "score"}>
      {kicks ? kicks.home.slice(-5).map((kind, index) => <KickMark key={`h-${index}`} kind={kind} />) : null}
      <b className="pen-score">{kicks ? score : `点球 ${score}`}</b>
      {kicks ? kicks.away.slice(-5).map((kind, index) => <KickMark key={`a-${index}`} kind={kind} />) : null}
    </div>
  );
}
