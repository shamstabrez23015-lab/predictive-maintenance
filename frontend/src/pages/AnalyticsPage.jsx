import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import SensorChart from "../components/SensorChart";
import { EmptyState, ErrorBanner, LoadingState } from "../components/StateFeedback";
import StatCard from "../components/StatCard";
import { usePreferences } from "../context/PreferencesContext";
import { api, unwrapList } from "../services/api";
import {
  convertTemperature,
  formatShortTime,
  getRiskPercent,
} from "../utils/format";

const HEALTH_COLORS = {
  Healthy: "#16a34a",
  Warning: "#d97706",
  Critical: "#dc2626",
};

function AnalyticsPage() {
  const { preferences } = usePreferences();

  const [machines, setMachines] = useState([]);
  const [readings, setReadings] = useState([]);
  const [selectedMachineId, setSelectedMachineId] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [refreshTick, setRefreshTick] = useState(0);

  const loadAnalytics = useCallback(() => {
    setLoading(true);
    setError("");
    setRefreshTick((tick) => tick + 1);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.getMachines({ ordering: "-failure_probability" }),
      api.getSensorReadings({
        ordering: "timestamp",
        page: 1,
        page_size: preferences.chartReadingsLimit,
      }),
    ])
      .then(([machineRes, readingRes]) => {
        if (!active) return;
        setMachines(unwrapList(machineRes));
        setReadings(unwrapList(readingRes));
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || "Could not load analytics data.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [preferences.chartReadingsLimit, refreshTick]);

  const healthDistribution = useMemo(() => {
    const counts = { Healthy: 0, Warning: 0, Critical: 0 };
    machines.forEach((m) => {
      if (counts[m.status] !== undefined) counts[m.status] += 1;
    });
    return Object.entries(counts)
      .filter(([, count]) => count > 0)
      .map(([name, value]) => ({ name, value }));
  }, [machines]);

  const riskChartData = useMemo(
    () =>
      machines.map((m) => ({
        name: m.name,
        risk: getRiskPercent(m.failure_probability),
        status: m.status,
      })),
    [machines]
  );

  const avgRisk = useMemo(() => {
    if (machines.length === 0) return 0;
    const total = machines.reduce(
      (sum, m) => sum + getRiskPercent(m.failure_probability),
      0
    );
    return Math.round(total / machines.length);
  }, [machines]);

  const maxRisk = useMemo(() => {
    if (machines.length === 0) return 0;
    return Math.max(...machines.map((m) => getRiskPercent(m.failure_probability)));
  }, [machines]);

  const highRiskCount = machines.filter(
    (m) => m.failure_probability >= 0.7
  ).length;

  const filteredReadings = useMemo(() => {
    if (selectedMachineId === "all") return readings;
    return readings.filter(
      (r) => String(r.machine) === String(selectedMachineId)
    );
  }, [readings, selectedMachineId]);

  const temperatureData = useMemo(
    () =>
      filteredReadings.map((r) => ({
        time: formatShortTime(r.timestamp),
        temperature: convertTemperature(
          r.temperature,
          preferences.temperatureUnit
        ),
      })),
    [filteredReadings, preferences.temperatureUnit]
  );

  const pressureData = useMemo(
    () =>
      filteredReadings.map((r) => ({
        time: formatShortTime(r.timestamp),
        pressure: r.pressure,
      })),
    [filteredReadings]
  );

  const vibrationData = useMemo(
    () =>
      filteredReadings.map((r) => ({
        time: formatShortTime(r.timestamp),
        vibration: r.vibration,
      })),
    [filteredReadings]
  );

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Analytics</h1>
          <p className="page-subtitle">
            Machine health distribution, failure risk breakdown, and telemetry trends
          </p>
        </div>
      </div>

      {loading && <LoadingState message="Loading analytics..." />}
      {!loading && error && (
        <ErrorBanner message={error} onRetry={loadAnalytics} />
      )}

      {!loading && !error && machines.length === 0 && readings.length === 0 && (
        <EmptyState
          title="No analytics data yet"
          description="Register machines and record sensor readings to generate charts and risk statistics."
        />
      )}

      {!loading && !error && (machines.length > 0 || readings.length > 0) && (
        <>
          <div className="stats-container">
            <StatCard
              title="Average Failure Risk"
              value={`${avgRisk}%`}
              description="Across all machines"
              accent="primary"
            />
            <StatCard
              title="Peak Failure Risk"
              value={`${maxRisk}%`}
              description="Highest risk asset"
              accent={maxRisk >= 70 ? "danger" : maxRisk >= 40 ? "warning" : "success"}
            />
            <StatCard
              title="High-Risk Machines"
              value={highRiskCount}
              description="Probability ≥ 70%"
              accent="danger"
            />
            <StatCard
              title="Readings Analyzed"
              value={filteredReadings.length}
              description={`Limit: ${preferences.chartReadingsLimit}`}
              accent="success"
            />
          </div>

          <div className="sensor-grid">
            <div className="sensor-chart">
              <div className="sensor-chart-header">
                <h3>Machine Health Distribution</h3>
                <span className="chart-unit-pill">{machines.length} machines</span>
              </div>
              {healthDistribution.length === 0 ? (
                <div className="chart-empty" style={{ height: 280 }}>
                  <p>No machines registered yet.</p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={280}>
                  <PieChart>
                    <Pie
                      data={healthDistribution}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      outerRadius={95}
                      label={({ name, percent }) =>
                        `${name} (${Math.round((percent || 0) * 100)}%)`
                      }
                    >
                      {healthDistribution.map((entry) => (
                        <Cell
                          key={entry.name}
                          fill={HEALTH_COLORS[entry.name] || "#6b7280"}
                        />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>

            <div className="sensor-chart">
              <div className="sensor-chart-header">
                <h3>Failure Risk by Machine</h3>
                <span className="chart-unit-pill">%</span>
              </div>
              {riskChartData.length === 0 ? (
                <div className="chart-empty" style={{ height: 280 }}>
                  <p>No machine risk data available.</p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart
                    data={riskChartData}
                    margin={{ top: 8, right: 16, left: -12, bottom: 24 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: "#6b7280" }}
                      interval={0}
                      angle={-20}
                      textAnchor="end"
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fontSize: 12, fill: "#6b7280" }}
                    />
                    <Tooltip formatter={(val) => [`${val}%`, "Failure Risk"]} />
                    <Bar dataKey="risk" radius={[6, 6, 0, 0]}>
                      {riskChartData.map((entry) => (
                        <Cell
                          key={entry.name}
                          fill={
                            entry.risk >= 70
                              ? "#dc2626"
                              : entry.risk >= 40
                              ? "#d97706"
                              : "#16a34a"
                          }
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <section className="dashboard-section">
            <div className="section-header">
              <h2>Sensor Telemetry Trends</h2>
              <div className="inline-filter">
                <label htmlFor="analytics-machine-filter">Machine:</label>
                <select
                  id="analytics-machine-filter"
                  value={selectedMachineId}
                  onChange={(e) => setSelectedMachineId(e.target.value)}
                >
                  <option value="all">All Machines</option>
                  {machines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="sensor-grid sensor-grid-3">
              <SensorChart
                title="Temperature"
                data={temperatureData}
                dataKey="temperature"
                unit={`°${preferences.temperatureUnit}`}
                color="#dc2626"
              />
              <SensorChart
                title="Pressure"
                data={pressureData}
                dataKey="pressure"
                unit="PSI"
                color="#2563eb"
              />
              <SensorChart
                title="Vibration"
                data={vibrationData}
                dataKey="vibration"
                unit="mm/s"
                color="#d97706"
              />
            </div>
          </section>
        </>
      )}
    </div>
  );
}

export default AnalyticsPage;
