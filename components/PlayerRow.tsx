"use client";

import type { Player } from "@/lib/types";
import { TypeBadge } from "./Badge";

export default function PlayerRow({
  player,
  evalCount,
  onClick,
}: {
  player: Player;
  evalCount: number;
  onClick: () => void;
}) {
  return (
    <button className="player-row" onClick={onClick}>
      <span className="pnum">{player.jerseyNumber ? `#${player.jerseyNumber}` : "—"}</span>
      <span className="pname">{player.name || <em>Name unknown</em>}</span>
      <TypeBadge type={player.playerType} />
      {evalCount > 0 && (
        <span className="badge badge-success">
          {evalCount} eval{evalCount > 1 ? "s" : ""}
        </span>
      )}
    </button>
  );
}
