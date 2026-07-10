"use client";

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
        <button
          key={n}
          className={`score-btn${value === n ? " active" : ""}`}
          onClick={() => onChange(value === n ? null : n)}
          aria-pressed={value === n}
          aria-label={`Score ${n}`}
        >
          {n}
        </button>
      ))}
    </div>
  );
}
