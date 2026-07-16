import { categoriesFor, type PlayerType } from "./metrics";

// Nested map: category name -> skill name -> 1..5
export type ScoresMap = Record<string, Record<string, number>>;

// Manually-entered pitch speeds (mph). Null = not recorded.
export type VelocityEntry = {
  highMph: number | null; // fastball / rise
  lowMph: number | null; // change up
};

export type CategoryAvg = {
  name: string;
  weight: number;
  avg: number | null; // 1-5
  scored: number;
  total: number;
};

export type ComputedScores = {
  catAvgs: CategoryAvg[];
  categoryAverages: Record<string, number>; // only non-null categories, 1-5
  composite: number | null; // weighted, on the 80-point scale
};

const mean = (nums: number[]): number | null =>
  nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;

// Slider skills capture 1-10; internally everything weighs on the 1-5 scale.
// Endpoints pin exactly (1 -> 1, 10 -> 5); steps are evenly spaced (4/9 each).
export const sliderToFive = (v: number): number => 1 + ((v - 1) * 4) / 9;
export const fiveToSlider = (v: number): number => 1 + ((v - 1) * 9) / 4;

// Fastball speed -> 1-5 rating (spec: <50=1, 50-54=2, 55-59=3, 60-62=4, 63+=5).
export function fastballRating(mph: number): number {
  if (mph >= 63) return 5;
  if (mph >= 60) return 4;
  if (mph >= 55) return 3;
  if (mph >= 50) return 2;
  return 1;
}

// Fastball-to-changeup differential -> 1-5 rating (~10+ mph gap is plus).
export function speedGapRating(highMph: number, lowMph: number): number {
  const gap = highMph - lowMph;
  if (gap >= 13) return 5;
  if (gap >= 10) return 4;
  if (gap >= 7) return 3;
  if (gap >= 4) return 2;
  return 1;
}

/**
 * Category average = mean of its 1-5 components; for the pitcher Velocity
 * category the derived fastball + speed-gap ratings count as components
 * alongside the tunneling score. Composite = weighted mean of scored
 * categories (weights renormalized over what's scored), scaled to 80.
 */
export function computeScores(
  type: PlayerType,
  scores: ScoresMap,
  velocity?: VelocityEntry | null
): ComputedScores {
  const catAvgs: CategoryAvg[] = categoriesFor(type).map((cat) => {
    const vals = cat.skills
      .map((skill) => {
        const v = scores[cat.name]?.[skill];
        if (v == null) return null;
        // Slider skills are stored 1-10; convert to the 1-5 weighting scale.
        return cat.slider?.skill === skill ? sliderToFive(v) : v;
      })
      .filter((v): v is number => v != null);
    let total = cat.skills.length;

    if (type === "pitcher" && cat.name === "Velocity") {
      total += 2; // fastball rating + speed-gap rating
      if (velocity?.highMph != null) {
        vals.push(fastballRating(velocity.highMph));
        if (velocity.lowMph != null) {
          vals.push(speedGapRating(velocity.highMph, velocity.lowMph));
        }
      }
    }

    return { name: cat.name, weight: cat.weight, avg: mean(vals), scored: vals.length, total };
  });

  const categoryAverages: Record<string, number> = {};
  for (const c of catAvgs) {
    if (c.avg != null) categoryAverages[c.name] = c.avg;
  }

  const scoredCats = catAvgs.filter((c) => c.avg != null);
  const weightSum = scoredCats.reduce((s, c) => s + c.weight, 0);
  // Weighted 1-5 mean mapped onto the 20-80 scouting scale:
  // 1 -> 20, 3 -> 50, 5 -> 80 (MAX_COMPOSITE).
  const composite =
    weightSum > 0
      ? 20 +
        (scoredCats.reduce((s, c) => s + c.weight * (c.avg as number), 0) / weightSum - 1) * 15
      : null;

  return { catAvgs, categoryAverages, composite };
}

export const fmt = (n: number | null | undefined): string =>
  n == null ? "—" : n.toFixed(2);

// Composite on the 80-point scale — one decimal.
export const fmt80 = (n: number | null | undefined): string =>
  n == null ? "—" : n.toFixed(1);

export function playerLabel(p: { jerseyNumber?: string | null; name?: string | null }): string {
  return [p.jerseyNumber ? `#${p.jerseyNumber}` : null, p.name || null]
    .filter(Boolean)
    .join(" ");
}
