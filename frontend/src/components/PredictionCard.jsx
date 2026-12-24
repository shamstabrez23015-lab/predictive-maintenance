import StatusBadge from "./StatusBadge";
import "./PredictionCard.css";

function PredictionCard({
  machine,
  probability,
  prediction,
  risk,
  recommendation,
  modelName,
  datasetType,
  actions = null,
}) {
  const safeProb = Math.min(Math.max(Number(probability) || 0, 0), 100);
  const barClass =
    safeProb >= 70
      ? "prob-fill-danger"
      : safeProb >= 40
      ? "prob-fill-warning"
      : "prob-fill-success";

  return (
    <div className="prediction-card">
      <div className="prediction-header">
        <div>
          <span className="prediction-eyebrow">ML Failure Prediction</span>
          <h3>{machine}</h3>
        </div>
        <StatusBadge label={`${risk} Risk`} variant={risk === "High" ? "danger" : risk === "Medium" ? "warning" : "success"} />
      </div>

      <p className="prediction-label">Predicted Failure Probability</p>
      <div className="probability-row">
        <span className="probability">{safeProb}%</span>
        <div className="prob-bar" aria-hidden="true">
          <div
            className={`prob-fill ${barClass}`}
            style={{ width: `${safeProb}%` }}
          />
        </div>
      </div>

      <div className="prediction-details">
        <p>
          <strong>Assessment:</strong> {prediction}
        </p>
        <p>
          <strong>Primary Action:</strong> {recommendation}
        </p>
      </div>

      {(modelName || datasetType || actions) && (
        <div className="prediction-footer">
          <div className="prediction-meta">
            {modelName && (
              <span className="meta-chip">Model: {modelName}</span>
            )}
            {datasetType && (
              <span className="meta-chip">Data: {datasetType}</span>
            )}
          </div>
          {actions && <div className="prediction-actions">{actions}</div>}
        </div>
      )}
    </div>
  );
}

export default PredictionCard;
