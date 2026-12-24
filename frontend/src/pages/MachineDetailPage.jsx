import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Cpu, Pencil, Plus, Radio, Trash2 } from "lucide-react";
import AlertCard from "../components/AlertCard";
import ConfirmDialog from "../components/ConfirmDialog";
import MachineFormModal from "../components/MachineFormModal";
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
import StatusBadge from "../components/StatusBadge";
import { usePreferences } from "../context/PreferencesContext";
import { useToast } from "../context/ToastContext";
import { api, unwrapList } from "../services/api";
import {
  convertTemperature,
  formatDateTime,
  formatShortTime,
  formatTemperature,
  getRiskLevel,
  getRiskPercent,
} from "../utils/format";

function MachineDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { preferences } = usePreferences();
  const { addToast } = useToast();

  const [machine, setMachine] = useState(null);
  const [readings, setReadings] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [maintenance, setMaintenance] = useState([]);
  const [prediction, setPrediction] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [predicting, setPredicting] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [readingForm, setReadingForm] = useState({
    temperature: "",
    pressure: "",
    vibration: "",
    rpm: "",
  });
  const [readingErrors, setReadingErrors] = useState({});
  const [addingReading, setAddingReading] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const loadMachineDetails = useCallback(() => {
    setLoading(true);
    setError("");
    setRefreshTick((tick) => tick + 1);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.getMachine(id),
      api.getSensorReadings({ machine: id, ordering: "timestamp" }),
      api.getAlerts({ machine: id, ordering: "-created_at" }),
      api.getMaintenanceHistory({ machine: id, ordering: "-date" }),
    ])
      .then(([machineRes, readingRes, alertRes, maintRes]) => {
        if (!active) return;
        setMachine(machineRes);
        setReadings(unwrapList(readingRes));
        setAlerts(unwrapList(alertRes));
        setMaintenance(unwrapList(maintRes));
        setReadingForm({
          temperature: machineRes.temperature,
          pressure: machineRes.pressure,
          vibration: machineRes.vibration,
          rpm: machineRes.rpm ?? "",
        });
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || "Could not load machine details.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id, refreshTick]);

  const handleRunPrediction = async () => {
    if (!machine) return;
    setPredicting(true);
    try {
      const result = await api.predictFailure({
        machine_id: machine.id,
        update_machine: true,
      });
      setPrediction(result);
      addToast(
        `ML prediction updated (${getRiskPercent(result.failure_probability)}% failure risk).`,
        "success"
      );
      loadMachineDetails();
    } catch (err) {
      addToast(err.message || "Failed to run prediction.", "error");
    } finally {
      setPredicting(false);
    }
  };

  const handleEditSave = async (payload) => {
    setSaving(true);
    try {
      await api.updateMachine(machine.id, payload);
      addToast(`Updated ${payload.name}.`, "success");
      setEditOpen(false);
      loadMachineDetails();
    } catch (err) {
      addToast(err.message || "Failed to update machine.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await api.deleteMachine(machine.id);
      addToast(`Deleted ${machine.name}.`, "success");
      navigate("/machines");
    } catch (err) {
      addToast(err.message || "Failed to delete machine.", "error");
      setDeleting(false);
    }
  };

  const handleAddReading = async (event) => {
    event.preventDefault();
    const errs = {};
    const temp = Number(readingForm.temperature);
    const pressure = Number(readingForm.pressure);
    const vibration = Number(readingForm.vibration);
    const hasRpm = readingForm.rpm !== "" && readingForm.rpm !== null;
    const rpm = hasRpm ? Number(readingForm.rpm) : null;

    if (readingForm.temperature === "" || Number.isNaN(temp) || temp < -273.15) {
      errs.temperature = "Temperature must be >= -273.15 °C.";
    }
    if (readingForm.pressure === "" || Number.isNaN(pressure) || pressure < 0) {
      errs.pressure = "Pressure must be 0 or greater.";
    }
    if (readingForm.vibration === "" || Number.isNaN(vibration) || vibration < 0) {
      errs.vibration = "Vibration must be 0 or greater.";
    }
    if (hasRpm && (Number.isNaN(rpm) || rpm < 0 || rpm > 20000)) {
      errs.rpm = "RPM must be between 0 and 20000.";
    }

    if (Object.keys(errs).length > 0) {
      setReadingErrors(errs);
      return;
    }

    setAddingReading(true);
    setReadingErrors({});
    try {
      await api.createSensorReading({
        machine: machine.id,
        temperature: temp,
        pressure,
        vibration,
        ...(hasRpm ? { rpm } : {}),
        is_simulated: false,
      });
      addToast("Sensor reading recorded and processed.", "success");
      loadMachineDetails();
    } catch (err) {
      addToast(err.message || "Failed to record reading.", "error");
    } finally {
      setAddingReading(false);
    }
  };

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

  if (loading) {
    return (
      <div className="page-container">
        <DashboardSkeleton />
      </div>
    );
  }

  if (error || !machine) {
    return (
      <div className="page-container">
        <Link to="/machines" className="back-link">
          <ArrowLeft size={16} /> Back to Machines
        </Link>
        <ErrorBanner
          message={error || "Machine not found."}
          onRetry={loadMachineDetails}
        />
      </div>
    );
  }

  const riskLevel = getRiskLevel(machine.failure_probability);
  const riskPct = getRiskPercent(machine.failure_probability);
  const pendingMaint = maintenance.filter((m) => m.status === "Pending").length;
  const completedMaint = maintenance.filter((m) => m.status === "Completed").length;

  return (
    <div className="page-container">
      <Link to="/machines" className="back-link">
        <ArrowLeft size={16} /> Back to Machines
      </Link>

      <div className="page-header">
        <div>
          <div className="title-with-badge">
            <h1>{machine.name}</h1>
            <StatusBadge label={machine.status} />
          </div>
          <p className="page-subtitle">
            {machine.machine_type} • {machine.location}
          </p>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleRunPrediction}
            disabled={predicting}
          >
            <Cpu size={16} />
            {predicting ? "Running Model..." : "Run ML Prediction"}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setEditOpen(true)}
          >
            <Pencil size={15} />
            Edit
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2 size={15} />
            Delete
          </button>
        </div>
      </div>

      <div className="stats-container">
        <StatCard
          title="Temperature"
          value={formatTemperature(
            machine.temperature,
            preferences.temperatureUnit
          )}
          description="Latest reading"
          accent={
            machine.temperature >= 85
              ? "danger"
              : machine.temperature >= 75
              ? "warning"
              : "success"
          }
        />
        <StatCard
          title="Pressure"
          value={`${machine.pressure} PSI`}
          description="Latest reading"
          accent={
            machine.pressure >= 60
              ? "danger"
              : machine.pressure >= 50
              ? "warning"
              : "success"
          }
        />
        <StatCard
          title="Vibration"
          value={`${machine.vibration} mm/s`}
          description="Latest reading"
          accent={
            machine.vibration >= 6
              ? "danger"
              : machine.vibration >= 4
              ? "warning"
              : "success"
          }
        />
        {machine.rpm !== null && machine.rpm !== undefined && (
          <StatCard
            title="RPM"
            value={`${machine.rpm}`}
            description="Rotational speed"
            accent="primary"
          />
        )}
        <StatCard
          title="Failure Risk"
          value={`${riskPct}%`}
          description={`${riskLevel} risk level`}
          accent={
            riskLevel === "High"
              ? "danger"
              : riskLevel === "Medium"
              ? "warning"
              : "success"
          }
        />
      </div>

      {prediction && (
        <section className="dashboard-section">
          <PredictionCard
            machine={machine.name}
            probability={getRiskPercent(prediction.failure_probability)}
            prediction={
              prediction.predicted_failure
                ? "Model predicts imminent failure risk"
                : "Model predicts normal operating condition"
            }
            risk={prediction.risk_level}
            recommendation={
              prediction.recommendations?.[0]?.action || "Continue monitoring"
            }
            modelName={prediction.model_name}
            datasetType={prediction.dataset_type}
          />
          {prediction.recommendations?.length > 0 && (
            <div className="section-stack">
              {prediction.recommendations.map((rec, idx) => (
                <RecommendationCard
                  key={`${rec.metric}-${idx}`}
                  machine={machine.name}
                  recommendation={rec.action}
                  priority={`${rec.priority} Priority`}
                  reason={rec.reason}
                  source={rec.source}
                />
              ))}
            </div>
          )}
        </section>
      )}

      <section className="dashboard-section">
        <h2>Record New Sensor Reading</h2>
        <form
          onSubmit={handleAddReading}
          className="panel inline-form inline-form-4"
          noValidate
        >
          <div className="form-field">
            <label htmlFor="reading-temp">Temperature (°C)</label>
            <input
              id="reading-temp"
              type="number"
              step="0.1"
              value={readingForm.temperature}
              onChange={(e) =>
                setReadingForm((p) => ({ ...p, temperature: e.target.value }))
              }
            />
            {readingErrors.temperature && (
              <span className="field-error">{readingErrors.temperature}</span>
            )}
          </div>
          <div className="form-field">
            <label htmlFor="reading-pressure">Pressure (PSI)</label>
            <input
              id="reading-pressure"
              type="number"
              step="0.1"
              value={readingForm.pressure}
              onChange={(e) =>
                setReadingForm((p) => ({ ...p, pressure: e.target.value }))
              }
            />
            {readingErrors.pressure && (
              <span className="field-error">{readingErrors.pressure}</span>
            )}
          </div>
          <div className="form-field">
            <label htmlFor="reading-vibration">Vibration (mm/s)</label>
            <input
              id="reading-vibration"
              type="number"
              step="0.1"
              value={readingForm.vibration}
              onChange={(e) =>
                setReadingForm((p) => ({ ...p, vibration: e.target.value }))
              }
            />
            {readingErrors.vibration && (
              <span className="field-error">{readingErrors.vibration}</span>
            )}
          </div>
          <div className="form-field">
            <label htmlFor="reading-rpm">RPM (optional)</label>
            <input
              id="reading-rpm"
              type="number"
              step="10"
              placeholder="e.g., 1500"
              value={readingForm.rpm}
              onChange={(e) =>
                setReadingForm((p) => ({ ...p, rpm: e.target.value }))
              }
            />
            {readingErrors.rpm && (
              <span className="field-error">{readingErrors.rpm}</span>
            )}
          </div>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={addingReading}
          >
            <Plus size={16} />
            {addingReading ? "Recording..." : "Add Reading"}
          </button>
        </form>
      </section>

      <section className="dashboard-section">
        <h2>Sensor History Charts</h2>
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
        <h2>Sensor Readings ({readings.length})</h2>
        {readings.length === 0 ? (
          <EmptyState title="No sensor readings recorded for this machine" />
        ) : (
          <div
            className={`data-table-wrap${
              preferences.compactTables ? " table-compact" : ""
            }`}
          >
            <table className="data-table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Temperature</th>
                  <th>Pressure</th>
                  <th>Vibration</th>
                  <th>RPM</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {[...readings].reverse().map((r) => (
                  <tr key={r.id}>
                    <td>{formatDateTime(r.timestamp)}</td>
                    <td>
                      {formatTemperature(
                        r.temperature,
                        preferences.temperatureUnit
                      )}
                    </td>
                    <td>{r.pressure} PSI</td>
                    <td>{r.vibration} mm/s</td>
                    <td>{r.rpm !== null && r.rpm !== undefined ? r.rpm : "—"}</td>
                    <td>
                      {r.is_simulated ? (
                        <span className="simulated-badge">
                          <Radio size={12} /> Simulated
                        </span>
                      ) : (
                        <StatusBadge label="Recorded" variant="neutral" />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="two-col-section">
        <section className="dashboard-section">
          <h2>Alerts ({alerts.length})</h2>
          {alerts.length === 0 ? (
            <EmptyState title="No alerts for this machine" />
          ) : (
            alerts.map((alert) => (
              <AlertCard
                key={alert.id}
                machine={machine.name}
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
            <h2>
              Maintenance History ({completedMaint} Done / {pendingMaint} Pending)
            </h2>
            <Link to={`/maintenance?machine=${machine.id}`} className="text-link">
              Schedule Task
            </Link>
          </div>
          {maintenance.length === 0 ? (
            <EmptyState title="No maintenance records for this machine" />
          ) : (
            <div className="maintenance-table">
              <div className="maintenance-header">
                <span>Machine</span>
                <span>Date</span>
                <span>Maintenance</span>
                <span>Technician</span>
                <span>Status</span>
              </div>
              {maintenance.map((record) => (
                <MaintenanceRow
                  key={record.id}
                  machine={machine.name}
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

      <MachineFormModal
        open={editOpen}
        initialMachine={machine}
        submitting={saving}
        onSubmit={handleEditSave}
        onClose={() => setEditOpen(false)}
      />

      <ConfirmDialog
        open={deleteOpen}
        title="Delete Machine"
        message={`Are you sure you want to delete "${machine.name}"? All linked readings, alerts, and maintenance records will be deleted.`}
        confirmLabel="Delete Machine"
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
}

export default MachineDetailPage;
