"use client";

import type { Team } from "@/lib/types";

export default function TeamRow({
  team,
  onClick,
}: {
  team: Team;
  onClick: () => void;
}) {
  return (
    <button className="team-row" onClick={onClick}>
      {team.name}
      {team.playerCount > 0 && (
        <span className="pill">
          {team.playerCount} player{team.playerCount > 1 ? "s" : ""}
        </span>
      )}
      <span className="chev">›</span>
    </button>
  );
}
