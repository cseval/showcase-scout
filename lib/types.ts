import type { Timestamp } from "firebase/firestore";
import type { PlayerType } from "./metrics";
import type { ScoresMap } from "./scoring";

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
  coachName: string; // optional "coach or school" label, may be ""
  scores: ScoresMap;
  categoryAverages: Record<string, number>;
  composite: number;
  notes: string;
  createdAt: Timestamp | null;
};

export type Selection = {
  playerId: string;
  selectedBy: string;
  selectedAt: Timestamp | null;
};
