import "./RecommendationCard.css";

function RecommendationCard({
  machine,
  recommendation,
  priority,
  reason,
}) {
  return (
    <div className="recommendation-card">
      <div>
        <h3>{machine}</h3>
        <p>{recommendation}</p>
      </div>

      <div className="recommendation-info">
        <strong>{priority}</strong>
        <span>{reason}</span>
      </div>
    </div>
  );
}

export default RecommendationCard;