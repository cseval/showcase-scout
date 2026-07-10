import { categoriesFor, type PlayerType } from "./metrics";

// Nested map: category name -> skill name -> 1..5
export type ScoresMap = Record<string, Record<string, number>>;

export type CategoryAvg = {
  name: string;
  avg: number | null;
  scored: number;
  total: number;
};

export type ComputedScores = {
  catAvgs: CategoryAvg[];
  categoryAverages: Record<string, number>; // only non-null categories
  composite: number | null;
};

const mean = (nums: number[]): number | null =>
  nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;

export function computeScores(type: PlayerType, scores: ScoresMap): ComputedScores {
  const catAvgs: CategoryAvg[] = categoriesFor(type).map((cat) => {
    const vals = cat.skills
      .map((skill) => scores[cat.name]?.[skill])
      .filter((v): v is number => v != null);
    return { name: cat.name, avg: mean(vals), scored: vals.length, total: cat.skills.length };
  });

  const categoryAverages: Record<string, number> = {};
  for (const c of catAvgs) {
    if (c.avg != null) categoryAverages[c.name] = c.avg;
  }

  // Categories are equally weighted regardless of skill count.
  const composite = mean(catAvgs.filter((c) => c.avg != null).map((c) => c.avg as number));
  return { catAvgs, categoryAverages, composite };
}

export const fmt = (n: number | null | undefined): string =>
  n == null ? "—" : n.toFixed(2);

export function playerLabel(p: { jerseyNumber?: string | null; name?: string | null }): string {
  return [p.jerseyNumber ? `#${p.jerseyNumber}` : null, p.name || null]
    .filter(Boolean)
    .join(" ");
}
