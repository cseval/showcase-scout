import type { PlayerType } from "@/lib/metrics";

export function TypeBadge({ type, short }: { type: PlayerType; short?: boolean }) {
  const isPitcher = type === "pitcher";
  return (
    <span className={`badge ${isPitcher ? "badge-danger" : "badge-info"}`}>
      {short ? (isPitcher ? "P" : "Pos") : isPitcher ? "Pitcher" : "Position"}
    </span>
  );
}

export function Badge({
  variant,
  children,
}: {
  variant: "success" | "warning" | "danger" | "info";
  children: React.ReactNode;
}) {
  return <span className={`badge badge-${variant}`}>{children}</span>;
}
