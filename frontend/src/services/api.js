const DEFAULT_API_BASE_URL = "http://127.0.0.1:8000";

export const API_BASE_URL = (
  import.meta.env.VITE_API_URL || DEFAULT_API_BASE_URL
).replace(/\/+$/, "");

export const AUTH_TOKEN_STORAGE_KEY = "predictx_auth_token";

export function getStoredAuthToken() {
  try {
    return window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

export function setStoredAuthToken(token) {
  try {
    if (token) {
      window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

export class ApiError extends Error {
  constructor(message, status, data = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

function buildQueryString(params = {}) {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      searchParams.set(key, String(value));
    }
  });
  const qs = searchParams.toString();
  return qs ? `?${qs}` : "";
}

function extractErrorMessage(data, fallback) {
  if (!data) return fallback;
  if (typeof data === "string") return data;
  if (typeof data.detail === "string") return data.detail;

  if (typeof data === "object") {
    const messages = Object.entries(data).map(([field, value]) => {
      const text = Array.isArray(value) ? value.join(" ") : String(value);
      return `${field}: ${text}`;
    });
    if (messages.length > 0) return messages.join(" | ");
  }

  return fallback;
}

async function request(path, options = {}) {
  const { params, body, headers, ...rest } = options;
  const url = `${API_BASE_URL}${path}${buildQueryString(params)}`;

  const token = getStoredAuthToken();
  const fetchOptions = {
    ...rest,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Token ${token}` } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  };

  let response;
  try {
    response = await fetch(url, fetchOptions);
  } catch (networkError) {
    throw new ApiError(
      `Unable to reach the Predict-X backend at ${API_BASE_URL}. Please ensure the Django server is running.`,
      0,
      { cause: networkError.message }
    );
  }

  if (response.status === 204) {
    return null;
  }

  const contentType = response.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const data = isJson ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    const fallback = `Request failed with status ${response.status}`;
    throw new ApiError(extractErrorMessage(data, fallback), response.status, data);
  }

  return data;
}

export function unwrapList(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.results)) return payload.results;
  return [];
}

export const api = {
  // Machines
  getMachines: (params) => request("/api/machines/", { params }),
  getMachine: (id) => request(`/api/machines/${id}/`),
  createMachine: (data) =>
    request("/api/machines/", { method: "POST", body: data }),
  updateMachine: (id, data) =>
    request(`/api/machines/${id}/`, { method: "PATCH", body: data }),
  deleteMachine: (id) =>
    request(`/api/machines/${id}/`, { method: "DELETE" }),

  // Sensor Readings
  getSensorReadings: (params) => request("/api/sensor-readings/", { params }),
  createSensorReading: (data) =>
    request("/api/sensor-readings/", { method: "POST", body: data }),

  // Alerts
  getAlerts: (params) => request("/api/alerts/", { params }),
  createAlert: (data) =>
    request("/api/alerts/", { method: "POST", body: data }),
  updateAlert: (id, data) =>
    request(`/api/alerts/${id}/`, { method: "PATCH", body: data }),
  acknowledgeAlert: (id) =>
    request(`/api/alerts/${id}/acknowledge/`, { method: "POST" }),
  resolveAlert: (id) =>
    request(`/api/alerts/${id}/resolve/`, { method: "POST" }),
  deleteAlert: (id) => request(`/api/alerts/${id}/`, { method: "DELETE" }),

  // Maintenance History
  getMaintenanceHistory: (params) =>
    request("/api/maintenance-history/", { params }),
  createMaintenanceRecord: (data) =>
    request("/api/maintenance-history/", { method: "POST", body: data }),
  updateMaintenanceRecord: (id, data) =>
    request(`/api/maintenance-history/${id}/`, { method: "PATCH", body: data }),
  deleteMaintenanceRecord: (id) =>
    request(`/api/maintenance-history/${id}/`, { method: "DELETE" }),

  // ML Failure Prediction
  getModelInfo: () => request("/api/predict/"),
  predictFailure: (payload) =>
    request("/api/predict/", { method: "POST", body: payload }),

  // Authentication
  getAuthStatus: () => request("/api/auth/me/"),
  login: (username, password) =>
    request("/api/auth/login/", {
      method: "POST",
      body: { username, password },
    }),
  logout: () => request("/api/auth/logout/", { method: "POST" }),
};
