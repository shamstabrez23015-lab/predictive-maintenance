import "./StatCard.css";

function StatCard({ title, value, description, accent = "default" }) {
  return (
    <div className={`stat-card stat-card-${accent}`}>
      <p>{title}</p>
      <h2>{value}</h2>
      <span>{description}</span>
    </div>
  );
}

export default StatCard;
