import type { Timestamp } from "firebase/firestore";
import type { PlayerType } from "./metrics";
import type { ScoresMap, VelocityEntry } from "./scoring";

export type Team = {
  id: string;
  name: string;
  nameLower: string;
  playerCount: number;
};

export type Player = {
  id: string;
  jerseyNumber: string | null;
  name: string | null;
  playerType: PlayerType;
  createdBy: string;
  createdAt: Timestamp | null;
  mergedInto: string | null;
};

export type Evaluation = {
  id: string;
  teamId: string;
  teamName: string;
  playerId: string;
  playerNumber: string | null;
  playerName: string | null;
  playerType: PlayerType;
  coachId: string;
  coachEmail: string;
  coachName: string; // required
  coachCollege: string; // required
  scores: ScoresMap;
  velocity: VelocityEntry | null; // pitcher evals only
  categoryAverages: Record<string, number>; // 1-5 per category
  composite: number; // weighted, 80-point scale
  notes: string;
  createdAt: Timestamp | null;
  // Soft-void: a director can exclude an evaluation from all rankings,
  // averages, and export while keeping it in the database (restorable).
  // Undefined on legacy docs = not voided.
  voided?: boolean;
  voidedAt?: Timestamp | null;
};

export type Selection = {
  playerId: string;
  selectedBy: string;
  selectedAt: Timestamp | null;
};
