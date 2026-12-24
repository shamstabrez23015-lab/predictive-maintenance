import StatusBadge from "./StatusBadge";
import "./AlertCard.css";

function AlertCard({
  machine,
  message,
  severity,
  status,
  metric,
  time,
  actions = null,
}) {
  return (
    <div
      className={`alert-card alert-card-${String(severity || "").toLowerCase()}`}
    >
      <div className="alert-card-main">
        <div className="alert-card-title">
          <h3>{machine}</h3>
          <StatusBadge label={severity} />
          {status && <StatusBadge label={status} />}
          {metric && <span className="meta-chip">{metric}</span>}
        </div>
        <p>{message}</p>
        {time && <span className="alert-time">{time}</span>}
      </div>

      {actions && <div className="alert-card-actions">{actions}</div>}
    </div>
  );
}

export default AlertCard;
