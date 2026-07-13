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
      <span className="chev">›</span>
    </button>
  );
}
