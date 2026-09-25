import "./AlertCard.css";
function AlertCard({ machine, message, severity, time }) {
  return (
    <div className="alert-card">
      <div>
        <h3>{machine}</h3>
        <p>{message}</p>
      </div>

      <div>
        <strong>{severity}</strong>
        <span>{time}</span>
      </div>
    </div>
  );
}

export default AlertCard;