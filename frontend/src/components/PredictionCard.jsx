import "./PredictionCard.css";
function PredictionCard({
  machine,
  probability,
  prediction,
  risk,
  recommendation,
}) {
  return (
    <div className="prediction-card">
      <h2>Failure Prediction</h2>

      <h3>{machine}</h3>

      <p className="prediction-label">
        Failure Probability
      </p>

      <div className="probability">
        {probability}%
      </div>

      <p>
        <strong>Prediction:</strong> {prediction}
      </p>

      <p>
        <strong>Risk Level:</strong> {risk}
      </p>

      <p>
        <strong>Recommendation:</strong> {recommendation}
      </p>
    </div>
  );
}

export default PredictionCard;