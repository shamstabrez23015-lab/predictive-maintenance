import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import App from "./App";
import { AuthProvider } from "./context/AuthContext";
import { PreferencesProvider } from "./context/PreferencesContext";
import { ToastProvider } from "./context/ToastContext";

const MOCK_MACHINES = [
  {
    id: 1,
    name: "Hydraulic Press 17",
    machine_type: "Hydraulic Press",
    location: "Plant A - Bay 4",
    temperature: 89.0,
    pressure: 58.0,
    vibration: 7.2,
    status: "Critical",
    failure_probability: 0.92,
  },
  {
    id: 2,
    name: "CNC Lathe 01",
    machine_type: "CNC Machine",
    location: "Plant A - Bay 1",
    temperature: 64.0,
    pressure: 39.0,
    vibration: 1.5,
    status: "Healthy",
    failure_probability: 0.12,
  },
];

const MOCK_READINGS = [
  {
    id: 10,
    machine: 1,
    temperature: 89.0,
    pressure: 58.0,
    vibration: 7.2,
    timestamp: "2026-12-20T12:00:00Z",
  },
];

const MOCK_ALERTS = [
  {
    id: 101,
    machine: 1,
    machine_name: "Hydraulic Press 17",
    message: "Critical vibration detected: 7.2 mm/s",
    severity: "Critical",
    metric: "vibration",
    status: "Active",
    created_at: "2026-12-20T12:00:00Z",
    acknowledged_at: null,
    resolved_at: null,
  },
];

const MOCK_MAINTENANCE = [
  {
    id: 201,
    machine: 2,
    machine_name: "CNC Lathe 01",
    date: "2026-12-18",
    maintenance: "Spindle lubrication",
    technician: "Rahul",
    status: "Pending",
  },
];

const MOCK_PREDICTION = {
  machine_id: 1,
  machine_name: "Hydraulic Press 17",
  updated_machine: false,
  failure_probability: 0.92,
  predicted_failure: true,
  risk_level: "High",
  predicted_status: "Critical",
  model_name: "random_forest",
  model_version: "1.0.0",
  dataset_type: "synthetic",
  recommendations: [
    {
      priority: "High",
      action: "Inspect bearings, shaft alignment, and mounting bolts immediately",
      reason: "Critical vibration (7.2 mm/s) exceeds 6.0 mm/s",
      source: "sensor_threshold",
      metric: "vibration",
    },
  ],
};

const MOCK_MODEL_INFO = {
  model_name: "random_forest",
  model_version: "1.0.0",
  dataset_type: "synthetic",
  dataset_note: "Trained on synthetic industrial data.",
  test_metrics: {
    recall: 0.7086,
    f1_score: 0.6149,
    roc_auc: 0.8559,
  },
};

function makeJsonResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => "application/json" },
    json: async () => data,
  };
}

function mockBackend({
  machines = MOCK_MACHINES,
  readings = MOCK_READINGS,
  alerts = MOCK_ALERTS,
  maintenance = MOCK_MAINTENANCE,
} = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, opts = {}) => {
    const target = String(url);
    const method = (opts.method || "GET").toUpperCase();

    if (target.includes("/api/auth/me/")) {
      return makeJsonResponse({
        authenticated: false,
        auth_required_for_writes: false,
        user: null,
      });
    }
    if (target.includes("/api/auth/login/")) {
      return makeJsonResponse({
        token: "mock-token-123",
        user: { id: 1, username: "operator", email: "", is_staff: false },
      });
    }
    if (target.includes("/api/auth/logout/")) {
      return makeJsonResponse({ detail: "Signed out." });
    }
    if (target.includes("/api/predict/")) {
      return method === "GET"
        ? makeJsonResponse(MOCK_MODEL_INFO)
        : makeJsonResponse(MOCK_PREDICTION);
    }
    if (target.includes("/api/alerts/") && target.endsWith("/acknowledge/")) {
      return makeJsonResponse({ ...alerts[0], status: "Acknowledged" });
    }
    if (target.includes("/api/alerts/") && target.endsWith("/resolve/")) {
      return makeJsonResponse({ ...alerts[0], status: "Resolved" });
    }
    if (target.includes("/api/alerts/")) {
      return makeJsonResponse(alerts);
    }
    if (target.includes("/api/maintenance-history/")) {
      if (method === "POST") {
        const body = JSON.parse(opts.body);
        return makeJsonResponse({ id: 202, machine_name: "CNC Lathe 01", ...body }, 201);
      }
      if (method === "PATCH") {
        const body = JSON.parse(opts.body);
        return makeJsonResponse({ ...maintenance[0], ...body });
      }
      return makeJsonResponse(maintenance);
    }
    if (target.includes("/api/sensor-readings/")) {
      return makeJsonResponse(readings);
    }
    if (target.match(/\/api\/machines\/\d+\/$/)) {
      if (method === "DELETE") {
        return { ok: true, status: 204, headers: { get: () => "" } };
      }
      return makeJsonResponse(machines[0]);
    }
    if (target.includes("/api/machines/")) {
      if (method === "POST") {
        const body = JSON.parse(opts.body);
        return makeJsonResponse({ id: 3, ...body }, 201);
      }
      return makeJsonResponse(machines);
    }

    return makeJsonResponse({ detail: "Not mocked" }, 404);
  });
}

function renderAt(route = "/") {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <PreferencesProvider>
        <ToastProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </ToastProvider>
      </PreferencesProvider>
    </MemoryRouter>
  );
}

describe("Predict-X App", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders Dashboard with live API data, simulated badge, and ML prediction", async () => {
    const fetchSpy = mockBackend({
      readings: [{ ...MOCK_READINGS[0], rpm: 2200, is_simulated: true }],
    });
    const user = userEvent.setup();
    renderAt("/");

    expect(
      await screen.findByRole("heading", { name: /predictive maintenance dashboard/i })
    ).toBeInTheDocument();

    expect(await screen.findAllByText("Hydraulic Press 17")).not.toHaveLength(0);
    expect(screen.getAllByText("CNC Lathe 01").length).toBeGreaterThan(0);
    expect(await screen.findByText("92%")).toBeInTheDocument();
    expect(screen.getByText("Critical vibration detected: 7.2 mm/s")).toBeInTheDocument();
    expect(screen.getByText("Spindle lubrication")).toBeInTheDocument();
    expect(screen.getByText(/Model: random_forest/i)).toBeInTheDocument();
    expect(screen.getByText(/simulated data active/i)).toBeInTheDocument();
    expect(screen.getByText(/last updated:/i)).toBeInTheDocument();

    // Selecting a machine triggers a machine-specific sensor-readings request
    await user.selectOptions(screen.getByLabelText(/machine:/i), "1");
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining("machine=1"),
        expect.anything()
      );
    });

    // Toggling Live polling persists the interval preference
    const liveBtn = screen.getByRole("button", { name: /enable live/i });
    await user.click(liveBtn);
    expect(
      await screen.findByRole("button", { name: /live \(10s\)/i })
    ).toBeInTheDocument();
    const saved = JSON.parse(window.localStorage.getItem("predictx_preferences_v1"));
    expect(saved.autoRefreshSeconds).toBe(10);
  });

  it("keeps last known Dashboard data when a manual refresh fails", async () => {
    const fetchSpy = mockBackend();
    const user = userEvent.setup();
    renderAt("/");

    expect(await screen.findByText("92%")).toBeInTheDocument();

    fetchSpy.mockRejectedValue(new TypeError("Network down"));
    await user.click(screen.getByRole("button", { name: /^refresh$/i }));

    expect(
      await screen.findByText(/live refresh failed \(showing last known data\)/i)
    ).toBeInTheDocument();
    expect(screen.getByText("92%")).toBeInTheDocument();
  });

  it("navigates via sidebar and renders 404 page for unknown routes", async () => {
    mockBackend();
    const user = userEvent.setup();
    renderAt("/");

    const alertsLink = await screen.findByRole("link", { name: /alerts/i });
    await user.click(alertsLink);
    expect(await screen.findByRole("heading", { name: "Alerts" })).toBeInTheDocument();
    expect(alertsLink).toHaveClass("sidebar-item-active");

    // Unmount and render an unknown path directly.
    renderAt("/does-not-exist");
    expect(await screen.findByText("404")).toBeInTheDocument();
    expect(await screen.findByText(/page not found/i)).toBeInTheDocument();
  });

  it("supports creating and deleting machines with confirmation on Machines page", async () => {
    const fetchSpy = mockBackend();
    const user = userEvent.setup();
    renderAt("/machines");

    expect(await screen.findByText("Hydraulic Press 17")).toBeInTheDocument();

    // Open Add Machine modal and create one.
    await user.click(screen.getByRole("button", { name: /add machine/i }));
    await user.type(screen.getByLabelText(/machine name/i), "Rotary Pump 99");
    await user.type(screen.getByLabelText(/machine type/i), "Pump");
    await user.type(screen.getByLabelText(/location/i), "Plant C");
    await user.click(screen.getByRole("button", { name: /create machine/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining("/api/machines/"),
        expect.objectContaining({ method: "POST" })
      );
    });

    // Delete machine via confirmation modal.
    await user.click(
      screen.getByRole("button", { name: /delete hydraulic press 17/i })
    );
    const dialog = screen.getByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: /delete machine/i })
    );

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining("/api/machines/1/"),
        expect.objectContaining({ method: "DELETE" })
      );
    });
  });

  it("acknowledges and resolves alerts on Alerts page", async () => {
    const fetchSpy = mockBackend();
    const user = userEvent.setup();
    renderAt("/alerts");

    expect(
      await screen.findByText("Critical vibration detected: 7.2 mm/s")
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^acknowledge$/i }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining("/api/alerts/101/acknowledge/"),
        expect.objectContaining({ method: "POST" })
      );
    });

    await user.click(screen.getByRole("button", { name: /^resolve$/i }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining("/api/alerts/101/resolve/"),
        expect.objectContaining({ method: "POST" })
      );
    });
  });

  it("toggles maintenance record status and edits details on Maintenance page", async () => {
    const fetchSpy = mockBackend();
    const user = userEvent.setup();
    renderAt("/maintenance");

    expect(await screen.findByText("Spindle lubrication")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /complete/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining("/api/maintenance-history/201/"),
        expect.objectContaining({ method: "PATCH" })
      );
    });

    await user.click(
      screen.getByRole("button", { name: /edit maintenance record spindle lubrication/i })
    );
    const techInput = screen.getByLabelText(/technician/i);
    await user.clear(techInput);
    await user.type(techInput, "Priya");
    await user.click(screen.getByRole("button", { name: /save changes/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining("/api/maintenance-history/201/"),
        expect.objectContaining({
          method: "PATCH",
          body: expect.stringContaining("Priya"),
        })
      );
    });
  });

  it("renders Analytics empty state when no records exist", async () => {
    mockBackend({ machines: [], readings: [], maintenance: [] });
    renderAt("/analytics");

    expect(
      await screen.findByText(/no analytics data yet/i)
    ).toBeInTheDocument();
  });

  it("renders Analytics trend cards, risk distribution, and maintenance summary", async () => {
    mockBackend();
    renderAt("/analytics");

    expect(
      await screen.findByRole("heading", { name: /historical sensor trend analysis/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /failure-risk distribution/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /maintenance activity summary/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /tasks by technician/i })
    ).toBeInTheDocument();
  });

  it("loads live model metadata and persists preferences on Settings page", async () => {
    mockBackend();
    const user = userEvent.setup();
    renderAt("/settings");

    expect(await screen.findByText("random_forest")).toBeInTheDocument();
    expect(screen.getByText(/70\.9%/)).toBeInTheDocument();

    const unitSelect = screen.getByLabelText(/temperature display unit/i);
    await user.selectOptions(unitSelect, "F");

    const saved = JSON.parse(window.localStorage.getItem("predictx_preferences_v1"));
    expect(saved.temperatureUnit).toBe("F");
  });

  it("signs in and signs out via real auth modal and stores token", async () => {
    const fetchSpy = mockBackend();
    const user = userEvent.setup();
    renderAt("/");

    await user.click(await screen.findByRole("button", { name: /sign in/i }));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByLabelText(/username/i), "operator");
    await user.type(within(dialog).getByLabelText(/password/i), "StrongPass123!");
    await user.click(within(dialog).getByRole("button", { name: /^sign in$/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining("/api/auth/login/"),
        expect.objectContaining({ method: "POST" })
      );
    });
    expect(window.localStorage.getItem("predictx_auth_token")).toBe("mock-token-123");
    expect(await screen.findByText("operator")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /sign out/i }));
    await waitFor(() => {
      expect(window.localStorage.getItem("predictx_auth_token")).toBeNull();
    });
  });
});
