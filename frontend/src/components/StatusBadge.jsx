import { getBadgeVariant } from "../utils/format";

function StatusBadge({ label, variant }) {
  const tone = variant || getBadgeVariant(label);
  return <span className={`status-badge badge-${tone}`}>{label}</span>;
}

export default StatusBadge;
