import StatusBadge from "./StatusBadge";
import { formatDate } from "../utils/format";

function MaintenanceRow({
  machine,
  date,
  maintenance,
  technician,
  status,
  actions = null,
}) {
  return (
    <div className={`maintenance-row${actions ? " maintenance-row-actions" : ""}`}>
      <span className="cell-primary">{machine}</span>
      <span>{formatDate(date)}</span>
      <span>{maintenance}</span>
      <span>{technician}</span>
      <span>
        <StatusBadge label={status} />
      </span>
      {actions && <span className="row-actions">{actions}</span>}
    </div>
  );
}

export default MaintenanceRow;
