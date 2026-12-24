import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Pause, Play, Radio, RefreshCw } from "lucide-react";
import AlertCard from "../components/AlertCard";
import MachineRow from "../components/MachineRow";
import MaintenanceRow from "../components/MaintenanceRow";
import PredictionCard from "../components/PredictionCard";
import RecommendationCard from "../components/RecommendationCard";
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
  convertTemperature,
  formatDateTime,
  formatShortTime,
  getRiskLevel,
  getRiskPercent,
} from "../utils/format";

function Dashboard() {
  const { preferences, updatePreferences } = usePreferences();
  const [machines, setMachines] = useState([]);
  const [sensorReadings, setSensorReadings] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [maintenanceRecords, setMaintenanceRecords] = useState([]);
  const [prediction, setPrediction] = useState(null);
  const [predictionError, setPredictionError] = useState("");
  const [selectedMachineId, setSelectedMachineId] = useState("all");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const livePollingEnabled = preferences.autoRefreshSeconds > 0;

  const loadDashboard = useCallback(({ silent = false } = {}) => {
    if (silent) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setRefreshTick((tick) => tick + 1);
  }, []);

  const toggleLivePolling = () => {
    updatePreferences({
      autoRefreshSeconds: livePollingEnabled ? 0 : 10,
    });
  };

  useEffect(() => {
    let active = true;

    async function fetchAll() {
      try {
        const readingParams = {
          ordering: "timestamp",
          page: 1,
          page_size: preferences.chartReadingsLimit,
        };
        if (selectedMachineId !== "all") {
          readingParams.machine = selectedMachineId;
        }

        const [machineRes, readingRes, alertRes, maintRes] = await Promise.all([
          api.getMachines({ ordering: "id" }),
          api.getSensorReadings(readingParams),
          api.getAlerts({ ordering: "-created_at", page: 1, page_size: 5 }),
          api.getMaintenanceHistory({ ordering: "-date", page: 1, page_size: 5 }),
        ]);
        if (!active) return;

        const machineList = unwrapList(machineRes);
        setMachines(machineList);
        setSensorReadings(unwrapList(readingRes));
        setAlerts(unwrapList(alertRes));
        setMaintenanceRecords(unwrapList(maintRes));
        setError("");
        setLastUpdated(new Date().toISOString());
        setHasLoadedOnce(true);

        // Fetch a live dry-run ML prediction for the selected machine (or highest-risk machine).
        if (machineList.length > 0) {
          const targetMachine =
            selectedMachineId !== "all"
              ? machineList.find((m) => String(m.id) === String(selectedMachineId)) ||
                machineList[0]
              : [...machineList].sort(
                  (a, b) => b.failure_probability - a.failure_probability
                )[0];
          try {
            const pred = await api.predictFailure({
              machine_id: targetMachine.id,
              update_machine: false,
            });
            if (!active) return;
            setPrediction(pred);
            setPredictionError("");
          } catch (predErr) {
            if (!active) return;
            setPrediction(null);
            setPredictionError(predErr.message);
          }
        } else {
          setPrediction(null);
          setPredictionError("");
        }
      } catch (err) {
        if (!active) return;
        setError(err.message || "Could not load dashboard data.");
      } finally {
        if (active) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    }

    fetchAll();
    return () => {
      active = false;
    };
  }, [preferences.chartReadingsLimit, selectedMachineId, refreshTick]);

  // Honor real auto-refresh preference from Settings or the Live toggle.
  useEffect(() => {
    if (!preferences.autoRefreshSeconds) return undefined;
    const interval = setInterval(() => {
      loadDashboard({ silent: true });
    }, preferences.autoRefreshSeconds * 1000);
    return () => clearInterval(interval);
  }, [preferences.autoRefreshSeconds, loadDashboard]);

  const totalMachines = machines.length;
  const healthyMachines = machines.filter((m) => m.status === "Healthy").length;
  const warningMachines = machines.filter((m) => m.status === "Warning").length;
  const criticalMachines = machines.filter((m) => m.status === "Critical").length;

  const hasSimulatedReadings = useMemo(
    () => sensorReadings.some((r) => Boolean(r.is_simulated)),
    [sensorReadings]
  );

  const focusMachine = useMemo(() => {
    if (machines.length === 0) return null;
    if (selectedMachineId !== "all") {
      return (
        machines.find((m) => String(m.id) === String(selectedMachineId)) ||
        machines[0]
      );
    }
    return [...machines].sort(
      (a, b) => b.failure_probability - a.failure_probability
    )[0];
  }, [machines, selectedMachineId]);

  const temperatureData = useMemo(
    () =>
      sensorReadings.map((reading) => ({
        time: formatShortTime(reading.timestamp),
        temperature: convertTemperature(
          reading.temperature,
          preferences.temperatureUnit
        ),
      })),
    [sensorReadings, preferences.temperatureUnit]
  );

  const pressureData = useMemo(
    () =>
      sensorReadings.map((reading) => ({
        time: formatShortTime(reading.timestamp),
        pressure: reading.pressure,
      })),
    [sensorReadings]
  );

  const vibrationData = useMemo(
    () =>
      sensorReadings.map((reading) => ({
        time: formatShortTime(reading.timestamp),
        vibration: reading.vibration,
      })),
    [sensorReadings]
  );

  const distributionPct = (count) =>
    totalMachines === 0 ? 0 : Math.round((count / totalMachines) * 100);

  const displayProb = prediction
    ? getRiskPercent(prediction.failure_probability)
    : focusMachine
    ? getRiskPercent(focusMachine.failure_probability)
    : 0;

  const displayRisk = prediction
    ? prediction.risk_level
    : focusMachine
    ? getRiskLevel(focusMachine.failure_probability)
    : "Low";

  const topRecommendation =
    prediction?.recommendations?.[0]?.action ||
    (displayProb >= 70
      ? "Schedule preventive maintenance immediately"
      : displayProb >= 40
      ? "Inspect machine soon"
      : "Continue normal monitoring");

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <div className="title-with-badge">
            <h1>Predictive Maintenance Dashboard</h1>
            {hasSimulatedReadings && (
              <span className="simulated-badge" title="Recent readings include simulated telemetry">
                <Radio size={13} />
                Simulated Data Active
              </span>
            )}
          </div>
          <p className="page-subtitle">
            Live industrial machine health, telemetry, and ML failure risk
          </p>
        </div>

        <div className="live-controls">
          {lastUpdated && (
            <span className="last-updated" title="Last successful API refresh">
              <i
                className={`live-dot${livePollingEnabled ? " live-dot-active" : ""}`}
                aria-hidden="true"
              />
              Last updated: {formatDateTime(lastUpdated)}
            </span>
          )}
          <button
            type="button"
            className={`btn ${livePollingEnabled ? "btn-primary" : "btn-secondary"} btn-sm`}
            onClick={toggleLivePolling}
            aria-pressed={livePollingEnabled}
          >
            {livePollingEnabled ? <Pause size={14} /> : <Play size={14} />}
            {livePollingEnabled
              ? `Live (${preferences.autoRefreshSeconds}s)`
              : "Enable Live"}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => loadDashboard({ silent: true })}
            disabled={loading || refreshing}
          >
            <RefreshCw size={14} className={refreshing ? "spin" : ""} />
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      {loading && !hasLoadedOnce && <DashboardSkeleton />}
      {!loading && error && !hasLoadedOnce && (
        <ErrorBanner message={error} onRetry={() => loadDashboard()} />
      )}
      {error && hasLoadedOnce && (
        <ErrorBanner
          message={`Live refresh failed (showing last known data): ${error}`}
          onRetry={() => loadDashboard({ silent: true })}
        />
      )}

      {hasLoadedOnce && (
        <>
          <div className="stats-container">
            <StatCard
              title="Total Machines"
              value={totalMachines}
              description="Registered assets"
              accent="primary"
            />
            <StatCard
              title="Healthy"
              value={healthyMachines}
              description="Operating normally"
              accent="success"
            />
            <StatCard
              title="Warning"
              value={warningMachines}
              description="Need attention"
              accent="warning"
            />
            <StatCard
              title="Critical"
              value={criticalMachines}
              description="Immediate action"
              accent="danger"
            />
          </div>

          {totalMachines > 0 && (
            <section className="panel status-dist-panel">
              <div className="section-header">
                <h2>Machine Status Distribution</h2>
                <span className="muted-text">{totalMachines} total</span>
              </div>
              <div className="status-bar" aria-label="Machine status distribution">
                {healthyMachines > 0 && (
                  <div
                    className="status-bar-seg seg-healthy"
                    style={{ width: `${distributionPct(healthyMachines)}%` }}
                    title={`Healthy: ${healthyMachines}`}
                  />
                )}
                {warningMachines > 0 && (
                  <div
                    className="status-bar-seg seg-warning"
                    style={{ width: `${distributionPct(warningMachines)}%` }}
                    title={`Warning: ${warningMachines}`}
                  />
                )}
                {criticalMachines > 0 && (
                  <div
                    className="status-bar-seg seg-critical"
                    style={{ width: `${distributionPct(criticalMachines)}%` }}
                    title={`Critical: ${criticalMachines}`}
                  />
                )}
              </div>
              <div className="status-legend">
                <span>
                  <i className="legend-dot seg-healthy" />
                  Healthy: {healthyMachines} ({distributionPct(healthyMachines)}%)
                </span>
                <span>
                  <i className="legend-dot seg-warning" />
                  Warning: {warningMachines} ({distributionPct(warningMachines)}%)
                </span>
                <span>
                  <i className="legend-dot seg-critical" />
                  Critical: {criticalMachines} ({distributionPct(criticalMachines)}%)
                </span>
              </div>
            </section>
          )}

          <section className="dashboard-section">
            <div className="section-header">
              <h2>Machine Status</h2>
              <Link to="/machines" className="text-link">
                Manage Machines <ArrowRight size={14} />
              </Link>
            </div>

            {machines.length === 0 ? (
              <EmptyState
                title="No machines registered"
                description="Add a machine on the Machines page to begin monitoring."
              />
            ) : (
              <div className={`machine-table${preferences.compactTables ? " table-compact" : ""}`}>
                <div className="machine-header">
                  <span>Machine</span>
                  <span>Status</span>
                  <span>Temperature</span>
                  <span>Vibration</span>
                  <span>Risk</span>
                </div>
                {machines.map((machine) => (
                  <MachineRow
                    key={machine.id}
                    id={machine.id}
                    name={machine.name}
                    status={machine.status}
                    temperature={convertTemperature(
                      machine.temperature,
                      preferences.temperatureUnit
                    )}
                    temperatureUnit={preferences.temperatureUnit}
                    vibration={machine.vibration}
                    risk={getRiskLevel(machine.failure_probability)}
                  />
                ))}
              </div>
            )}
          </section>

          <section className="dashboard-section">
            <div className="section-header">
              <h2>Sensor Monitoring</h2>
              <div className="inline-filter">
                <label htmlFor="dashboard-machine-filter">Machine:</label>
                <select
                  id="dashboard-machine-filter"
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

          {focusMachine && (
            <section className="dashboard-section">
              <h2>
                {selectedMachineId === "all"
                  ? "Highest-Risk Machine Prediction"
                  : `ML Prediction — ${focusMachine.name}`}
              </h2>
              {predictionError && (
                <ErrorBanner
                  message={`Live ML prediction unavailable: ${predictionError}`}
                />
              )}
              <PredictionCard
                machine={focusMachine.name}
                probability={displayProb}
                prediction={
                  displayProb >= 70
                    ? "High failure risk detected"
                    : displayProb >= 40
                    ? "Elevated failure risk — monitor closely"
                    : "Low failure risk — normal operation"
                }
                risk={displayRisk}
                recommendation={topRecommendation}
                modelName={prediction?.model_name}
                datasetType={prediction?.dataset_type}
                actions={
                  <Link
                    to={`/machines/${focusMachine.id}`}
                    className="btn btn-primary btn-sm"
                  >
                    Inspect Machine
                    <ArrowRight size={14} />
                  </Link>
                }
              />
            </section>
          )}

          {prediction?.recommendations?.length > 0 && (
            <section className="dashboard-section">
              <h2>Recommended Actions ({focusMachine?.name})</h2>
              {prediction.recommendations.slice(0, 4).map((rec, index) => (
                <RecommendationCard
                  key={`${rec.metric}-${index}`}
                  machine={focusMachine?.name}
                  recommendation={rec.action}
                  priority={`${rec.priority} Priority`}
                  reason={rec.reason}
                  source={rec.source}
                />
              ))}
            </section>
          )}

          <div className="two-col-section">
            <section className="dashboard-section">
              <div className="section-header">
                <h2>Recent Alerts</h2>
                <Link to="/alerts" className="text-link">
                  View All <ArrowRight size={14} />
                </Link>
              </div>
              {alerts.length === 0 ? (
                <EmptyState
                  title="No alerts recorded"
                  description="All machines are operating within configured thresholds."
                />
              ) : (
                alerts.map((alert) => (
                  <AlertCard
                    key={alert.id}
                    machine={alert.machine_name || `Machine #${alert.machine}`}
                    message={alert.message}
                    severity={alert.severity}
                    status={alert.status}
                    metric={alert.metric}
                    time={formatDateTime(alert.created_at)}
                  />
                ))
              )}
            </section>

            <section className="dashboard-section">
              <div className="section-header">
                <h2>Recent Maintenance</h2>
                <Link to="/maintenance" className="text-link">
                  View All <ArrowRight size={14} />
                </Link>
              </div>
              {maintenanceRecords.length === 0 ? (
                <EmptyState
                  title="No maintenance records"
                  description="Log maintenance work on the Maintenance page."
                />
              ) : (
                <div className={`maintenance-table${preferences.compactTables ? " table-compact" : ""}`}>
                  <div className="maintenance-header">
                    <span>Machine</span>
                    <span>Date</span>
                    <span>Maintenance</span>
                    <span>Technician</span>
                    <span>Status</span>
                  </div>
                  {maintenanceRecords.map((record) => (
                    <MaintenanceRow
                      key={record.id}
                      machine={record.machine_name || `Machine #${record.machine}`}
                      date={record.date}
                      maintenance={record.maintenance}
                      technician={record.technician}
                      status={record.status}
                    />
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

export default Dashboard;
