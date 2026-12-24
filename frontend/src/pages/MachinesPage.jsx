import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Eye, Pencil, Plus, Search, Trash2 } from "lucide-react";
import ConfirmDialog from "../components/ConfirmDialog";
import MachineFormModal from "../components/MachineFormModal";
import { EmptyState, ErrorBanner, LoadingState } from "../components/StateFeedback";
import StatusBadge from "../components/StatusBadge";
import { usePreferences } from "../context/PreferencesContext";
import { useToast } from "../context/ToastContext";
import { api, unwrapList } from "../services/api";
import {
  formatTemperature,
  getRiskLevel,
  getRiskPercent,
} from "../utils/format";

function MachinesPage() {
  const { preferences } = usePreferences();
  const { addToast } = useToast();

  const [machines, setMachines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingMachine, setEditingMachine] = useState(null);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [refreshTick, setRefreshTick] = useState(0);

  const loadMachines = useCallback(() => {
    setLoading(true);
    setError("");
    setRefreshTick((tick) => tick + 1);
  }, []);

  useEffect(() => {
    let active = true;
    api
      .getMachines({
        ordering: "id",
        status: statusFilter !== "all" ? statusFilter : undefined,
      })
      .then((data) => {
        if (!active) return;
        setMachines(unwrapList(data));
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || "Failed to load machines.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [statusFilter, refreshTick]);

  const filteredMachines = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return machines;
    return machines.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.machine_type.toLowerCase().includes(q) ||
        m.location.toLowerCase().includes(q)
    );
  }, [machines, searchQuery]);

  const handleOpenCreate = () => {
    setEditingMachine(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (machine) => {
    setEditingMachine(machine);
    setModalOpen(true);
  };

  const handleSave = async (payload) => {
    setSaving(true);
    try {
      if (editingMachine) {
        await api.updateMachine(editingMachine.id, payload);
        addToast(`Updated ${payload.name}.`, "success");
      } else {
        await api.createMachine(payload);
        addToast(`Created ${payload.name}.`, "success");
      }
      setModalOpen(false);
      setEditingMachine(null);
      await loadMachines();
    } catch (err) {
      addToast(err.message || "Could not save machine.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteMachine(deleteTarget.id);
      addToast(`Deleted ${deleteTarget.name}.`, "success");
      setDeleteTarget(null);
      await loadMachines();
    } catch (err) {
      addToast(err.message || "Could not delete machine.", "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Machines</h1>
          <p className="page-subtitle">
            Register, inspect, edit, and monitor industrial equipment
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={handleOpenCreate}>
          <Plus size={16} />
          Add Machine
        </button>
      </div>

      <div className="toolbar">
        <div className="search-input-wrap">
          <Search size={16} />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, type, or location..."
            aria-label="Search machines"
          />
        </div>

        <div className="inline-filter">
          <label htmlFor="machines-status-filter">Status:</label>
          <select
            id="machines-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">All Statuses</option>
            <option value="Healthy">Healthy</option>
            <option value="Warning">Warning</option>
            <option value="Critical">Critical</option>
          </select>
        </div>
      </div>

      {loading && <LoadingState message="Loading machines..." />}
      {!loading && error && <ErrorBanner message={error} onRetry={loadMachines} />}

      {!loading && !error && filteredMachines.length === 0 && (
        <EmptyState
          title="No matching machines"
          description={
            machines.length === 0
              ? "Add your first machine to start tracking telemetry and failure risk."
              : "Try adjusting your search or status filter."
          }
          action={
            machines.length === 0 && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleOpenCreate}
              >
                <Plus size={16} />
                Add Machine
              </button>
            )
          }
        />
      )}

      {!loading && !error && filteredMachines.length > 0 && (
        <div className={`data-table-wrap${preferences.compactTables ? " table-compact" : ""}`}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Machine</th>
                <th>Type</th>
                <th>Location</th>
                <th>Status</th>
                <th>Temperature</th>
                <th>Pressure</th>
                <th>Vibration</th>
                <th>Risk</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredMachines.map((machine) => (
                <tr key={machine.id}>
                  <td className="cell-primary">
                    <Link to={`/machines/${machine.id}`} className="table-link">
                      {machine.name}
                    </Link>
                  </td>
                  <td>{machine.machine_type}</td>
                  <td>{machine.location}</td>
                  <td>
                    <StatusBadge label={machine.status} />
                  </td>
                  <td>
                    {formatTemperature(
                      machine.temperature,
                      preferences.temperatureUnit
                    )}
                  </td>
                  <td>{machine.pressure} PSI</td>
                  <td>{machine.vibration} mm/s</td>
                  <td>
                    <StatusBadge
                      label={`${getRiskLevel(machine.failure_probability)} (${getRiskPercent(
                        machine.failure_probability
                      )}%)`}
                      variant={
                        machine.failure_probability >= 0.7
                          ? "danger"
                          : machine.failure_probability >= 0.4
                          ? "warning"
                          : "success"
                      }
                    />
                  </td>
                  <td>
                    <div className="row-actions">
                      <Link
                        to={`/machines/${machine.id}`}
                        className="icon-btn"
                        aria-label={`View ${machine.name}`}
                        title="View details"
                      >
                        <Eye size={16} />
                      </Link>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => handleOpenEdit(machine)}
                        aria-label={`Edit ${machine.name}`}
                        title="Edit machine"
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn-danger"
                        onClick={() => setDeleteTarget(machine)}
                        aria-label={`Delete ${machine.name}`}
                        title="Delete machine"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <MachineFormModal
        open={modalOpen}
        initialMachine={editingMachine}
        submitting={saving}
        onSubmit={handleSave}
        onClose={() => {
          setModalOpen(false);
          setEditingMachine(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Machine"
        message={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.name}"? All associated sensor readings, alerts, and maintenance records will also be removed.`
            : ""
        }
        confirmLabel="Delete Machine"
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default MachinesPage;
