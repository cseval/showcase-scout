"use client";

import type { Player } from "@/lib/types";
import { TypeBadge } from "./Badge";

export default function PlayerRow({
  player,
  evalCount,
  onClick,
  onEdit,
}: {
  player: Player;
  evalCount: number;
  onClick: () => void;
  onEdit?: () => void;
}) {
  return (
    <div className="player-row">
      <button className="player-row-main" onClick={onClick}>
        <span className="pnum">{player.jerseyNumber ? `#${player.jerseyNumber}` : "—"}</span>
        <span className="pname">{player.name || <em>Name unknown</em>}</span>
        <TypeBadge type={player.playerType} />
        {evalCount > 0 && (
          <span className="badge badge-success">
            {evalCount} eval{evalCount > 1 ? "s" : ""}
          </span>
        )}
      </button>
      {onEdit && (
        <button
          className="btn btn-secondary btn-sm"
          onClick={onEdit}
          aria-label={`Edit ${player.name || player.jerseyNumber || "player"}`}
        >
          Edit
        </button>
      )}
    </div>
  );
}
