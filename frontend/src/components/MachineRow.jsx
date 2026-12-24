import { Link } from "react-router-dom";
import StatusBadge from "./StatusBadge";

function MachineRow({
  id,
  name,
  status,
  temperature,
  temperatureUnit = "C",
  vibration,
  risk,
}) {
  return (
    <div className="machine-row">
      <span className="cell-primary">
        {id ? (
          <Link to={`/machines/${id}`} className="table-link">
            {name}
          </Link>
        ) : (
          name
        )}
      </span>
      <span>
        <StatusBadge label={status} />
      </span>
      <span>
        {temperature}°{temperatureUnit}
      </span>
      <span>{vibration} mm/s</span>
      <span>
        <StatusBadge label={risk} />
      </span>
    </div>
  );
}

export default MachineRow;
