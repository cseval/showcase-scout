export const POSITION_CATEGORIES = [
  { name: "Footspeed", skills: ["Arm path", "Leg drive", "Stride", "Path efficiency"] },
  { name: "Arm Velo", skills: ["Overall strength", "Follow through", "Arm slot", "Leg drive"] },
  { name: "Hitting for Power", skills: ["Bat path", "Connection", "Load", "Body explosion", "Power ability"] },
  { name: "Hitting for Contact", skills: ["Adjustability", "Contact ability", "Hands", "Head position", "Pitch selection"] },
  { name: "Mental", skills: ["Response to failure", "Clutch performance", "Confidence", "Softball IQ", "Competitiveness"] },
  { name: "Defense", skills: ["Positioning", "Glovework", "Range", "Hands", "Footwork", "Arm strength"] },
] as const;

export const PITCHER_CATEGORIES = [
  { name: "Velocity", skills: ["Leg drive", "Core", "Connection"] },
  { name: "Movement", skills: ["Snap", "Overall movement", "Release point"] },
  { name: "Command", skills: ["Mechanical consistency", "Spot ability"] },
  { name: "Mental", skills: ["Response to failure", "Clutch performance", "Confidence", "Softball IQ", "Competitiveness"] },
] as const;

export type PlayerType = "position" | "pitcher";

export type Category = { name: string; skills: readonly string[] };

export function categoriesFor(type: PlayerType): readonly Category[] {
  return type === "pitcher" ? PITCHER_CATEGORIES : POSITION_CATEGORIES;
}
