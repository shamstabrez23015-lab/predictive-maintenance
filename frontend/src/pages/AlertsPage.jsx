import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, CheckCheck, Wrench } from "lucide-react";
import AlertCard from "../components/AlertCard";
import {
  EmptyState,
  ErrorBanner,
  TableSkeleton,
} from "../components/StateFeedback";
import StatCard from "../components/StatCard";
import { useToast } from "../context/ToastContext";
import { api, unwrapList } from "../services/api";
import { formatDateTime } from "../utils/format";

function AlertsPage() {
  const { addToast } = useToast();

  const [alerts, setAlerts] = useState([]);
  const [machines, setMachines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);

  const [severityFilter, setSeverityFilter] = useState("all");
  const [machineFilter, setMachineFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const [refreshTick, setRefreshTick] = useState(0);

  const loadAlerts = useCallback(() => {
    setLoading(true);
    setError("");
    setRefreshTick((tick) => tick + 1);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.getAlerts({
        severity: severityFilter !== "all" ? severityFilter : undefined,
        machine: machineFilter !== "all" ? machineFilter : undefined,
        status: statusFilter !== "all" ? statusFilter : undefined,
        ordering: "-created_at",
      }),
      api.getMachines({ ordering: "name" }),
    ])
      .then(([alertRes, machineRes]) => {
        if (!active) return;
        setAlerts(unwrapList(alertRes));
        setMachines(unwrapList(machineRes));
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || "Could not load alerts.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [severityFilter, machineFilter, statusFilter, refreshTick]);

  const handleAcknowledge = async (alert) => {
    setBusyId(alert.id);
    try {
      await api.acknowledgeAlert(alert.id);
      addToast(`Alert #${alert.id} acknowledged.`, "success");
      await loadAlerts();
    } catch (err) {
      addToast(err.message || "Failed to acknowledge alert.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleResolve = async (alert) => {
    setBusyId(alert.id);
    try {
      await api.resolveAlert(alert.id);
      addToast(`Alert #${alert.id} resolved.`, "success");
      await loadAlerts();
    } catch (err) {
      addToast(err.message || "Failed to resolve alert.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const activeCount = alerts.filter((a) => a.status === "Active").length;
  const ackCount = alerts.filter((a) => a.status === "Acknowledged").length;
  const resolvedCount = alerts.filter((a) => a.status === "Resolved").length;
  const criticalCount = alerts.filter((a) => a.severity === "Critical").length;

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Alerts</h1>
          <p className="page-subtitle">
            Monitor, acknowledge, and resolve warning and critical alerts
          </p>
        </div>
      </div>

      <div className="stats-container">
        <StatCard
          title="Active Alerts"
          value={activeCount}
          description="Unacknowledged"
          accent="danger"
        />
        <StatCard
          title="Acknowledged"
          value={ackCount}
          description="Under review"
          accent="warning"
        />
        <StatCard
          title="Resolved"
          value={resolvedCount}
          description="Closed issues"
          accent="success"
        />
        <StatCard
          title="Critical Severity"
          value={criticalCount}
          description="In current view"
          accent="primary"
        />
      </div>

      <div className="toolbar">
        <div className="inline-filter">
          <label htmlFor="alert-severity-filter">Severity:</label>
          <select
            id="alert-severity-filter"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
          >
            <option value="all">All Severities</option>
            <option value="Critical">Critical</option>
            <option value="Warning">Warning</option>
          </select>
        </div>

        <div className="inline-filter">
          <label htmlFor="alert-machine-filter">Machine:</label>
          <select
            id="alert-machine-filter"
            value={machineFilter}
            onChange={(e) => setMachineFilter(e.target.value)}
          >
            <option value="all">All Machines</option>
            {machines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>

        <div className="inline-filter">
          <label htmlFor="alert-status-filter">Status:</label>
          <select
            id="alert-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Acknowledged">Acknowledged</option>
            <option value="Resolved">Resolved</option>
          </select>
        </div>
      </div>

      {loading && <TableSkeleton rows={4} />}
      {!loading && error && <ErrorBanner message={error} onRetry={loadAlerts} />}

      {!loading && !error && alerts.length === 0 && (
        <EmptyState
          title="No alerts match the current filters"
          description="Try clearing filters or wait for new sensor threshold alerts."
        />
      )}

      {!loading && !error && alerts.length > 0 && (
        <div className="alerts-container">
          {alerts.map((alert) => {
            const timestampText = [
              `Created: ${formatDateTime(alert.created_at)}`,
              alert.acknowledged_at
                ? `Ack: ${formatDateTime(alert.acknowledged_at)}`
                : null,
              alert.resolved_at
                ? `Resolved: ${formatDateTime(alert.resolved_at)}`
                : null,
            ]
              .filter(Boolean)
              .join(" • ");

            return (
              <AlertCard
                key={alert.id}
                machine={alert.machine_name || `Machine #${alert.machine}`}
                message={alert.message}
                severity={alert.severity}
                status={alert.status}
                metric={alert.metric}
                time={timestampText}
                actions={
                  <>
                    {alert.status !== "Resolved" && (
                      <Link
                        to={`/maintenance?machine=${alert.machine}`}
                        className="btn btn-secondary btn-sm"
                        title="Schedule maintenance for this machine"
                      >
                        <Wrench size={14} />
                        Schedule
                      </Link>
                    )}
                    {alert.status === "Active" && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={busyId === alert.id}
                        onClick={() => handleAcknowledge(alert)}
                      >
                        <Check size={14} />
                        Acknowledge
                      </button>
                    )}
                    {alert.status !== "Resolved" && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busyId === alert.id}
                        onClick={() => handleResolve(alert)}
                      >
                        <CheckCheck size={14} />
                        Resolve
                      </button>
                    )}
                  </>
                }
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

export default AlertsPage;
