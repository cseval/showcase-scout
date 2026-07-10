export default function StatCard({
  label,
  value,
  style,
}: {
  label: string;
  value: string | number;
  style?: React.CSSProperties;
}) {
  return (
    <div className="stat-card" style={style}>
      <h3>{label}</h3>
      <div className="value">{value}</div>
    </div>
  );
}
