import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CheckCircle2, Clock, Pencil, Plus, Trash2, X } from "lucide-react";
import ConfirmDialog from "../components/ConfirmDialog";
import MaintenanceRow from "../components/MaintenanceRow";
import {
  EmptyState,
  ErrorBanner,
  TableSkeleton,
} from "../components/StateFeedback";
import StatCard from "../components/StatCard";
import { usePreferences } from "../context/PreferencesContext";
import { useToast } from "../context/ToastContext";
import { api, unwrapList } from "../services/api";

function getTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function MaintenancePage() {
  const { preferences } = usePreferences();
  const { addToast } = useToast();
  const [searchParams] = useSearchParams();
  const initialMachineParam = searchParams.get("machine") || "all";

  const [records, setRecords] = useState([]);
  const [machines, setMachines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [machineFilter, setMachineFilter] = useState(initialMachineParam);
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateOrder, setDateOrder] = useState("-date");

  const [formOpen, setFormOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [form, setForm] = useState({
    machine: initialMachineParam !== "all" ? initialMachineParam : "",
    maintenance: "",
    technician: "",
    status: "Pending",
    date: getTodayIso(),
  });
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const [busyId, setBusyId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  const loadData = useCallback(() => {
    setLoading(true);
    setError("");
    setRefreshTick((tick) => tick + 1);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      api.getMaintenanceHistory({
        machine: machineFilter !== "all" ? machineFilter : undefined,
        status: statusFilter !== "all" ? statusFilter : undefined,
        ordering: dateOrder,
      }),
      api.getMachines({ ordering: "name" }),
    ])
      .then(([recRes, machineRes]) => {
        if (!active) return;
        const machineList = unwrapList(machineRes);
        setRecords(unwrapList(recRes));
        setMachines(machineList);
        setForm((prev) => ({
          ...prev,
          machine: prev.machine || (machineList[0] ? String(machineList[0].id) : ""),
        }));
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || "Could not load maintenance history.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [machineFilter, statusFilter, dateOrder, refreshTick]);

  const openCreateModal = () => {
    setEditingRecord(null);
    setForm({
      machine:
        machineFilter !== "all"
          ? machineFilter
          : machines[0]
          ? String(machines[0].id)
          : "",
      maintenance: "",
      technician: "",
      status: "Pending",
      date: getTodayIso(),
    });
    setFormErrors({});
    setFormOpen(true);
  };

  const openEditModal = (record) => {
    setEditingRecord(record);
    setForm({
      machine: String(record.machine),
      maintenance: record.maintenance,
      technician: record.technician,
      status: record.status,
      date: record.date,
    });
    setFormErrors({});
    setFormOpen(true);
  };

  const validateForm = () => {
    const errs = {};
    if (!form.machine) errs.machine = "Select a machine.";
    if (!form.maintenance.trim())
      errs.maintenance = "Maintenance description is required.";
    if (!form.technician.trim())
      errs.technician = "Technician name is required.";
    if (!form.date) errs.date = "Date is required.";
    return errs;
  };

  const handleSave = async (event) => {
    event.preventDefault();
    const errs = validateForm();
    if (Object.keys(errs).length > 0) {
      setFormErrors(errs);
      return;
    }

    setSaving(true);
    setFormErrors({});
    const payload = {
      machine: Number(form.machine),
      maintenance: form.maintenance.trim(),
      technician: form.technician.trim(),
      status: form.status,
      date: form.date,
    };

    try {
      if (editingRecord) {
        await api.updateMaintenanceRecord(editingRecord.id, payload);
        addToast("Maintenance record updated.", "success");
      } else {
        await api.createMaintenanceRecord(payload);
        addToast("Maintenance record added.", "success");
      }
      setFormOpen(false);
      setEditingRecord(null);
      loadData();
    } catch (err) {
      addToast(err.message || "Failed to save maintenance record.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (record) => {
    const nextStatus = record.status === "Completed" ? "Pending" : "Completed";
    setBusyId(record.id);
    try {
      await api.updateMaintenanceRecord(record.id, { status: nextStatus });
      addToast(`Marked record as ${nextStatus}.`, "success");
      loadData();
    } catch (err) {
      addToast(err.message || "Failed to update status.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteMaintenanceRecord(deleteTarget.id);
      addToast("Maintenance record deleted.", "success");
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      addToast(err.message || "Failed to delete record.", "error");
    } finally {
      setDeleting(false);
    }
  };

  const pendingCount = records.filter((r) => r.status === "Pending").length;
  const completedCount = records.filter((r) => r.status === "Completed").length;
  const completionRate =
    records.length === 0
      ? 0
      : Math.round((completedCount / records.length) * 100);

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Maintenance History</h1>
          <p className="page-subtitle">
            Schedule tasks, assign technicians, and track completion across machines
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={openCreateModal}
          disabled={machines.length === 0}
        >
          <Plus size={16} />
          Add Record
        </button>
      </div>

      <div className="stats-container">
        <StatCard
          title="Total Records"
          value={records.length}
          description="Matching current filters"
          accent="primary"
        />
        <StatCard
          title="Pending"
          value={pendingCount}
          description="Scheduled tasks"
          accent="warning"
        />
        <StatCard
          title="Completed"
          value={completedCount}
          description="Finished work"
          accent="success"
        />
        <StatCard
          title="Completion Rate"
          value={`${completionRate}%`}
          description="Completed vs total"
          accent="primary"
        />
      </div>

      <div className="toolbar">
        <div className="inline-filter">
          <label htmlFor="maint-machine-filter">Machine:</label>
          <select
            id="maint-machine-filter"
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
          <label htmlFor="maint-status-filter">Status:</label>
          <select
            id="maint-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Completed">Completed</option>
          </select>
        </div>

        <div className="inline-filter">
          <label htmlFor="maint-date-order">Sort:</label>
          <select
            id="maint-date-order"
            value={dateOrder}
            onChange={(e) => setDateOrder(e.target.value)}
          >
            <option value="-date">Newest First</option>
            <option value="date">Oldest First</option>
          </select>
        </div>
      </div>

      {loading && <TableSkeleton rows={5} />}
      {!loading && error && <ErrorBanner message={error} onRetry={loadData} />}

      {!loading && !error && records.length === 0 && (
        <EmptyState
          title="No maintenance records found"
          description="Add a new maintenance task or adjust your filters."
        />
      )}

      {!loading && !error && records.length > 0 && (
        <div
          className={`maintenance-table${
            preferences.compactTables ? " table-compact" : ""
          }`}
        >
          <div className="maintenance-header maintenance-header-actions">
            <span>Machine</span>
            <span>Date</span>
            <span>Maintenance</span>
            <span>Technician</span>
            <span>Status</span>
            <span>Actions</span>
          </div>

          {records.map((record) => (
            <MaintenanceRow
              key={record.id}
              machine={record.machine_name || `Machine #${record.machine}`}
              date={record.date}
              maintenance={record.maintenance}
              technician={record.technician}
              status={record.status}
              actions={
                <>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={busyId === record.id}
                    onClick={() => handleToggleStatus(record)}
                    title={
                      record.status === "Completed"
                        ? "Mark as Pending"
                        : "Mark as Completed"
                    }
                  >
                    {record.status === "Completed" ? (
                      <>
                        <Clock size={13} /> Reopen
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={13} /> Complete
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => openEditModal(record)}
                    aria-label={`Edit maintenance record ${record.maintenance}`}
                    title="Edit record"
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn icon-btn-danger"
                    onClick={() => setDeleteTarget(record)}
                    aria-label={`Delete maintenance record ${record.maintenance}`}
                    title="Delete record"
                  >
                    <Trash2 size={15} />
                  </button>
                </>
              }
            />
          ))}
        </div>
      )}

      {formOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="maint-modal-title"
        >
          <div className="modal-card">
            <div className="modal-header">
              <h2 id="maint-modal-title">
                {editingRecord ? "Edit Maintenance Record" : "Add Maintenance Record"}
              </h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  setFormOpen(false);
                  setEditingRecord(null);
                }}
                disabled={saving}
                aria-label="Close form"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSave} noValidate className="form-grid">
              <div className="form-field form-field-full">
                <label htmlFor="maint-machine">Machine</label>
                <select
                  id="maint-machine"
                  value={form.machine}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, machine: e.target.value }))
                  }
                >
                  <option value="">Select machine...</option>
                  {machines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
                {formErrors.machine && (
                  <span className="field-error">{formErrors.machine}</span>
                )}
              </div>

              <div className="form-field form-field-full">
                <label htmlFor="maint-desc">Maintenance Description</label>
                <input
                  id="maint-desc"
                  type="text"
                  value={form.maintenance}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, maintenance: e.target.value }))
                  }
                  placeholder="e.g., Bearing inspection and lubrication"
                />
                {formErrors.maintenance && (
                  <span className="field-error">{formErrors.maintenance}</span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="maint-tech">Technician</label>
                <input
                  id="maint-tech"
                  type="text"
                  value={form.technician}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, technician: e.target.value }))
                  }
                  placeholder="e.g., Rahul"
                />
                {formErrors.technician && (
                  <span className="field-error">{formErrors.technician}</span>
                )}
              </div>

              <div className="form-field">
                <label htmlFor="maint-date">Date</label>
                <input
                  id="maint-date"
                  type="date"
                  value={form.date}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, date: e.target.value }))
                  }
                />
                {formErrors.date && (
                  <span className="field-error">{formErrors.date}</span>
                )}
              </div>

              <div className="form-field form-field-full">
                <label htmlFor="maint-status">Status</label>
                <select
                  id="maint-status"
                  value={form.status}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, status: e.target.value }))
                  }
                >
                  <option value="Pending">Pending</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>

              <div className="modal-actions form-field-full">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setFormOpen(false);
                    setEditingRecord(null);
                  }}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving
                    ? "Saving..."
                    : editingRecord
                    ? "Save Changes"
                    : "Save Record"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Maintenance Record"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.maintenance}" for ${deleteTarget.machine_name || `Machine #${deleteTarget.machine}`}?`
            : ""
        }
        confirmLabel="Delete Record"
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default MaintenancePage;
