"use client";

// 1-10 slider for single-capture skills. Intermediate numbers are hidden —
// only the endpoint meanings show. Starts unset (muted); first touch scores.
export default function ScoreSlider({
  value,
  onChange,
  minLabel,
  maxLabel,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  minLabel: string;
  maxLabel: string;
}) {
  return (
    <div className="score-slider">
      <input
        type="range"
        min={1}
        max={10}
        step={1}
        value={value ?? 5}
        className={value == null ? "unset" : "set"}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={(e) => onChange(Number((e.target as HTMLInputElement).value))}
        aria-label={`Score from 1 (${minLabel}) to 10 (${maxLabel})`}
      />
      <div className="slider-labels">
        <span>1 · {minLabel}</span>
        {value != null ? (
          <button className="slider-clear" onClick={() => onChange(null)}>
            clear
          </button>
        ) : (
          <span className="slider-hint">slide to score</span>
        )}
        <span>10 · {maxLabel}</span>
      </div>
    </div>
  );
}
