export type PlayerType = "position" | "pitcher";

export type Category = {
  name: string;
  skills: readonly string[];
  weight: number; // share of the weighted composite
};

// Composite is reported as a 20-80 scout grade (baseball scouting scale):
// weighted 1-5 average mapped linearly, 1 -> 20, 3 -> 50, 5 -> 80.
export const MAX_COMPOSITE = 80;

// 1-5 meaning, shown on scoring screens.
export const SCORE_GUIDE = "5 elite · 4 great · 3 good · 2 below average · 1 bad / no skill";

// Short per-button labels (index = score).
export const SCORE_LABELS: Record<number, string> = {
  1: "Bad",
  2: "Below avg",
  3: "Good",
  4: "Great",
  5: "Elite",
};

// Position players: 30% power, 30% contact, 20% defense, 20% mental.
export const POSITION_CATEGORIES: readonly Category[] = [
  { name: "Hitting for Power", skills: ["Overall power"], weight: 0.3 },
  { name: "Hitting for Contact", skills: ["Overall contact"], weight: 0.3 },
  {
    name: "Defense",
    skills: ["Positioning", "Glovework", "Range", "Hands", "Footwork", "Arm strength"],
    weight: 0.2,
  },
  {
    name: "Mental",
    skills: ["Response to failure", "Clutch performance", "Confidence", "Softball IQ", "Competitiveness"],
    weight: 0.2,
  },
];

// Pitchers: 35% velocity, 25% movement, 15% command, 25% mental.
// Velocity combines manually-entered speeds (fastball rating + speed-gap
// rating, see scoring.ts) with a 1-5 tunneling score.
export const PITCHER_CATEGORIES: readonly Category[] = [
  { name: "Velocity", skills: ["Tunneling"], weight: 0.35 },
  { name: "Movement", skills: ["Overall movement"], weight: 0.25 },
  { name: "Command", skills: ["Overall command"], weight: 0.15 },
  {
    name: "Mental",
    skills: ["Response to failure", "Clutch performance", "Confidence", "Softball IQ", "Competitiveness"],
    weight: 0.25,
  },
];

export function categoriesFor(type: PlayerType): readonly Category[] {
  return type === "pitcher" ? PITCHER_CATEGORIES : POSITION_CATEGORIES;
}
