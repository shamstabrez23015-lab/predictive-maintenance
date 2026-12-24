import StatusBadge from "./StatusBadge";
import "./RecommendationCard.css";

const SOURCE_LABELS = {
  ml_risk_score: "ML Risk Score",
  sensor_threshold: "Sensor Threshold",
  operational_parameter: "Operational Parameter",
};

function RecommendationCard({
  machine,
  recommendation,
  priority,
  reason,
  source,
}) {
  const normalizedPriority = String(priority || "").replace(/ Priority$/i, "");
  const badgeVariant =
    normalizedPriority.toLowerCase() === "high"
      ? "danger"
      : normalizedPriority.toLowerCase() === "medium"
      ? "warning"
      : "success";

  return (
    <div className="recommendation-card">
      <div className="recommendation-main">
        <div className="recommendation-title">
          <h3>{machine}</h3>
          <StatusBadge label={priority} variant={badgeVariant} />
          {source && (
            <span className="meta-chip">{SOURCE_LABELS[source] || source}</span>
          )}
        </div>
        <p className="recommendation-action">{recommendation}</p>
        <span className="recommendation-reason">{reason}</span>
      </div>
    </div>
  );
}

export default RecommendationCard;
