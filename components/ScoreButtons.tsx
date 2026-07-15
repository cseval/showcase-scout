"use client";

import { SCORE_LABELS } from "@/lib/metrics";

export default function ScoreButtons({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
}) {
  return (
    <div className="score-btns">
      {[1, 2, 3, 4, 5].map((n) => (
        <div className="score-btn-col" key={n}>
          <button
            className={`score-btn${value === n ? " active" : ""}`}
            onClick={() => onChange(value === n ? null : n)}
            aria-pressed={value === n}
            aria-label={`Score ${n} — ${SCORE_LABELS[n]}`}
          >
            {n}
          </button>
          <span className="score-btn-label" aria-hidden="true">
            {SCORE_LABELS[n]}
          </span>
        </div>
      ))}
    </div>
  );
}
