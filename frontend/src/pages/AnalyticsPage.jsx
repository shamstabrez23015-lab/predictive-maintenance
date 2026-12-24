import { useCallback, useEffect, useMemo, useState } from "react";
import { Minus, TrendingDown, TrendingUp } from "lucide-react";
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
import {
  DashboardSkeleton,
  EmptyState,
  ErrorBanner,
} from "../components/StateFeedback";
import StatCard from "../components/StatCard";
import { usePreferences } from "../context/PreferencesContext";
import { api, unwrapList } from "../services/api";
import {
  computeMetricTrend,
  convertTemperature,
  formatShortTime,
  getRiskPercent,
} from "../utils/format";

const HEALTH_COLORS = {
  Healthy: "#16a34a",
  Warning: "#d97706",
  Critical: "#dc2626",
};

const RISK_BUCKET_COLORS = {
  "Low (<40%)": "#16a34a",
  "Medium (40–69%)": "#d97706",
  "High (≥70%)": "#dc2626",
};

function TrendCard({ label, trend, unit }) {
  if (!trend) return null;
  const Icon =
    trend.direction === "Rising"
      ? TrendingUp
      : trend.direction === "Falling"
      ? TrendingDown
      : Minus;
  const cls =
    trend.direction === "Rising"
      ? "trend-rising"
      : trend.direction === "Falling"
      ? "trend-falling"
      : "trend-stable";

  return (
    <div className="trend-card">
      <div className="trend-card-header">
        <h3>{label}</h3>
        <span className={`trend-pill ${cls}`}>
          <Icon size={13} />
          {trend.direction}
        </span>
      </div>
      <div className="trend-stats">
        <div>
          Min
          <strong>
            {trend.min} {unit}
          </strong>
        </div>
        <div>
          Avg
          <strong>
            {trend.avg} {unit}
          </strong>
        </div>
        <div>
          Max
          <strong>
            {trend.max} {unit}
          </strong>
        </div>
      </div>
    </div>
  );
}

function AnalyticsPage() {
  const { preferences } = usePreferences();

  const [machines, setMachines] = useState([]);
  const [readings, setReadings] = useState([]);
  const [maintenance, setMaintenance] = useState([]);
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
    const readingParams = {
      ordering: "timestamp",
      page: 1,
      page_size: preferences.chartReadingsLimit,
    };
    if (selectedMachineId !== "all") {
      readingParams.machine = selectedMachineId;
    }

    Promise.all([
      api.getMachines({ ordering: "-failure_probability" }),
      api.getSensorReadings(readingParams),
      api.getMaintenanceHistory({ ordering: "-date" }),
    ])
      .then(([machineRes, readingRes, maintRes]) => {
        if (!active) return;
        setMachines(unwrapList(machineRes));
        setReadings(unwrapList(readingRes));
        setMaintenance(unwrapList(maintRes));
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
  }, [preferences.chartReadingsLimit, selectedMachineId, refreshTick]);

  const healthDistribution = useMemo(() => {
    const counts = { Healthy: 0, Warning: 0, Critical: 0 };
    machines.forEach((m) => {
      if (counts[m.status] !== undefined) counts[m.status] += 1;
    });
    return Object.entries(counts)
      .filter(([, count]) => count > 0)
      .map(([name, value]) => ({ name, value }));
  }, [machines]);

  const riskDistribution = useMemo(() => {
    const buckets = {
      "Low (<40%)": 0,
      "Medium (40–69%)": 0,
      "High (≥70%)": 0,
    };
    machines.forEach((m) => {
      const p = Number(m.failure_probability) || 0;
      if (p >= 0.7) buckets["High (≥70%)"] += 1;
      else if (p >= 0.4) buckets["Medium (40–69%)"] += 1;
      else buckets["Low (<40%)"] += 1;
    });
    return Object.entries(buckets).map(([tier, count]) => ({ tier, count }));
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

  const tempTrend = useMemo(
    () =>
      computeMetricTrend(readings, "temperature", (v) =>
        convertTemperature(v, preferences.temperatureUnit)
      ),
    [readings, preferences.temperatureUnit]
  );
  const pressTrend = useMemo(
    () => computeMetricTrend(readings, "pressure"),
    [readings]
  );
  const vibTrend = useMemo(
    () => computeMetricTrend(readings, "vibration"),
    [readings]
  );

  const technicianSummary = useMemo(() => {
    const map = {};
    maintenance.forEach((rec) => {
      const tech = rec.technician || "Unassigned";
      if (!map[tech]) {
        map[tech] = { technician: tech, Completed: 0, Pending: 0 };
      }
      if (rec.status === "Completed") map[tech].Completed += 1;
      else map[tech].Pending += 1;
    });
    return Object.values(map);
  }, [maintenance]);

  const completedMaint = maintenance.filter((m) => m.status === "Completed").length;
  const pendingMaint = maintenance.filter((m) => m.status === "Pending").length;
  const maintCompletionRate =
    maintenance.length === 0
      ? 0
      : Math.round((completedMaint / maintenance.length) * 100);

  const temperatureData = useMemo(
    () =>
      readings.map((r) => ({
        time: formatShortTime(r.timestamp),
        temperature: convertTemperature(
          r.temperature,
          preferences.temperatureUnit
        ),
      })),
    [readings, preferences.temperatureUnit]
  );

  const pressureData = useMemo(
    () =>
      readings.map((r) => ({
        time: formatShortTime(r.timestamp),
        pressure: r.pressure,
      })),
    [readings]
  );

  const vibrationData = useMemo(
    () =>
      readings.map((r) => ({
        time: formatShortTime(r.timestamp),
        vibration: r.vibration,
      })),
    [readings]
  );

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Analytics</h1>
          <p className="page-subtitle">
            Machine health statistics, failure-risk distribution, historical sensor trends, and maintenance summaries
          </p>
        </div>
      </div>

      {loading && <DashboardSkeleton />}
      {!loading && error && (
        <ErrorBanner message={error} onRetry={loadAnalytics} />
      )}

      {!loading &&
        !error &&
        machines.length === 0 &&
        readings.length === 0 &&
        maintenance.length === 0 && (
          <EmptyState
            title="No analytics data yet"
            description="Register machines and record sensor readings to generate charts and risk statistics."
          />
        )}

      {!loading &&
        !error &&
        (machines.length > 0 || readings.length > 0 || maintenance.length > 0) && (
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
                accent={
                  maxRisk >= 70
                    ? "danger"
                    : maxRisk >= 40
                    ? "warning"
                    : "success"
                }
              />
              <StatCard
                title="High-Risk Machines"
                value={highRiskCount}
                description="Probability ≥ 70%"
                accent="danger"
              />
              <StatCard
                title="Maintenance Completion"
                value={`${maintCompletionRate}%`}
                description={`${completedMaint} done / ${pendingMaint} pending`}
                accent="success"
              />
            </div>

            <div className="sensor-grid sensor-grid-3" style={{ marginTop: 20 }}>
              <div className="sensor-chart">
                <div className="sensor-chart-header">
                  <h3>Machine Health Distribution</h3>
                  <span className="chart-unit-pill">{machines.length} total</span>
                </div>
                {healthDistribution.length === 0 ? (
                  <div className="chart-empty" style={{ height: 260 }}>
                    <p>No machines registered yet.</p>
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={260}>
                    <PieChart>
                      <Pie
                        data={healthDistribution}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        outerRadius={86}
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
                  <h3>Failure-Risk Distribution</h3>
                  <span className="chart-unit-pill">Machines</span>
                </div>
                {machines.length === 0 ? (
                  <div className="chart-empty" style={{ height: 260 }}>
                    <p>No risk data available.</p>
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={260}>
                    <BarChart
                      data={riskDistribution}
                      margin={{ top: 8, right: 16, left: -18, bottom: 12 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis
                        dataKey="tier"
                        tick={{ fontSize: 11, fill: "#6b7280" }}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 12, fill: "#6b7280" }}
                      />
                      <Tooltip />
                      <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                        {riskDistribution.map((entry) => (
                          <Cell
                            key={entry.tier}
                            fill={RISK_BUCKET_COLORS[entry.tier] || "#6b7280"}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>

              <div className="sensor-chart">
                <div className="sensor-chart-header">
                  <h3>Failure Risk by Machine</h3>
                  <span className="chart-unit-pill">%</span>
                </div>
                {riskChartData.length === 0 ? (
                  <div className="chart-empty" style={{ height: 260 }}>
                    <p>No machine risk data available.</p>
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height={260}>
                    <BarChart
                      data={riskChartData}
                      margin={{ top: 8, right: 16, left: -18, bottom: 28 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis
                        dataKey="name"
                        tick={{ fontSize: 10, fill: "#6b7280" }}
                        interval={0}
                        angle={-25}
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
                <h2>Historical Sensor Trend Analysis</h2>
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

              {readings.length > 0 && (
                <div className="trend-grid">
                  <TrendCard
                    label="Temperature"
                    trend={tempTrend}
                    unit={`°${preferences.temperatureUnit}`}
                  />
                  <TrendCard
                    label="Pressure"
                    trend={pressTrend}
                    unit="PSI"
                  />
                  <TrendCard
                    label="Vibration"
                    trend={vibTrend}
                    unit="mm/s"
                  />
                </div>
              )}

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

            <section className="dashboard-section">
              <h2>Maintenance Activity Summary</h2>
              {technicianSummary.length === 0 ? (
                <EmptyState
                  title="No maintenance activity recorded"
                  description="Schedule and complete tasks on the Maintenance page to view technician summaries."
                />
              ) : (
                <div className="sensor-chart">
                  <div className="sensor-chart-header">
                    <h3>Tasks by Technician</h3>
                    <span className="chart-unit-pill">
                      {completedMaint} completed • {pendingMaint} pending
                    </span>
                  </div>
                  <ResponsiveContainer width="100%" height={260}>
                    <BarChart
                      data={technicianSummary}
                      margin={{ top: 8, right: 20, left: -12, bottom: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                      <XAxis
                        dataKey="technician"
                        tick={{ fontSize: 12, fill: "#6b7280" }}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 12, fill: "#6b7280" }}
                      />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="Completed" stackId="a" fill="#16a34a" radius={[0, 0, 0, 0]} />
                      <Bar dataKey="Pending" stackId="a" fill="#d97706" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>
          </>
        )}
    </div>
  );
}

export default AnalyticsPage;
