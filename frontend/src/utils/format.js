export function getRiskLevel(failureProbability) {
  const value = Number(failureProbability) || 0;
  if (value >= 0.7) return "High";
  if (value >= 0.4) return "Medium";
  return "Low";
}

export function getRiskPercent(failureProbability) {
  const value = Math.min(Math.max(Number(failureProbability) || 0, 0), 1);
  return Math.round(value * 100);
}

export function convertTemperature(celsiusValue, unit = "C") {
  const num = Number(celsiusValue);
  if (Number.isNaN(num)) return 0;
  if (unit === "F") {
    return Number(((num * 9) / 5 + 32).toFixed(1));
  }
  return Number(num.toFixed(1));
}

export function formatTemperature(celsiusValue, unit = "C") {
  return `${convertTemperature(celsiusValue, unit)}°${unit}`;
}

export function formatDateTime(isoString) {
  if (!isoString) return "—";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString([], {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatShortTime(isoString) {
  if (!isoString) return "—";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString([], {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDate(dateString) {
  if (!dateString) return "—";
  const parts = String(dateString).split("-");
  if (parts.length === 3) {
    const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    if (!Number.isNaN(date.getTime())) {
      return date.toLocaleDateString([], {
        year: "numeric",
        month: "short",
        day: "2-digit",
      });
    }
  }
  return dateString;
}

export function getBadgeVariant(value) {
  const normalized = String(value || "").toLowerCase();
  switch (normalized) {
    case "healthy":
    case "low":
    case "completed":
    case "resolved":
      return "success";
    case "warning":
    case "medium":
    case "pending":
    case "acknowledged":
      return "warning";
    case "critical":
    case "high":
    case "active":
      return "danger";
    default:
      return "neutral";
  }
}
