import { useState } from "react";
import { X } from "lucide-react";

function buildInitialForm(initialMachine) {
  return {
    name: initialMachine?.name ?? "",
    machine_type: initialMachine?.machine_type ?? "",
    location: initialMachine?.location ?? "",
    temperature: initialMachine?.temperature ?? 65,
    pressure: initialMachine?.pressure ?? 40,
    vibration: initialMachine?.vibration ?? 2.0,
    status: initialMachine?.status ?? "Healthy",
    failure_probability: initialMachine?.failure_probability ?? 0,
  };
}

function validate(form) {
  const errors = {};
  if (!form.name.trim()) errors.name = "Machine name is required.";
  if (!form.machine_type.trim())
    errors.machine_type = "Machine type is required.";
  if (!form.location.trim()) errors.location = "Location is required.";

  const temp = Number(form.temperature);
  if (form.temperature === "" || Number.isNaN(temp) || temp < -273.15) {
    errors.temperature = "Temperature must be >= -273.15 °C.";
  }

  const pressure = Number(form.pressure);
  if (form.pressure === "" || Number.isNaN(pressure) || pressure < 0) {
    errors.pressure = "Pressure must be 0 or greater.";
  }

  const vibration = Number(form.vibration);
  if (form.vibration === "" || Number.isNaN(vibration) || vibration < 0) {
    errors.vibration = "Vibration must be 0 or greater.";
  }

  const prob = Number(form.failure_probability);
  if (
    form.failure_probability === "" ||
    Number.isNaN(prob) ||
    prob < 0 ||
    prob > 1
  ) {
    errors.failure_probability = "Failure probability must be between 0 and 1.";
  }

  return errors;
}

function MachineFormModal({
  open,
  initialMachine = null,
  submitting = false,
  onSubmit,
  onClose,
}) {
  if (!open) return null;
  return (
    <MachineFormModalInner
      key={initialMachine?.id ?? "new"}
      initialMachine={initialMachine}
      submitting={submitting}
      onSubmit={onSubmit}
      onClose={onClose}
    />
  );
}

function MachineFormModalInner({
  initialMachine,
  submitting,
  onSubmit,
  onClose,
}) {
  const [form, setForm] = useState(() => buildInitialForm(initialMachine));
  const [errors, setErrors] = useState({});
  const isEditing = Boolean(initialMachine);

  const handleChange = (field) => (event) => {
    const value = event.target.value;
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: "" }));
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const validationErrors = validate(form);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    onSubmit({
      name: form.name.trim(),
      machine_type: form.machine_type.trim(),
      location: form.location.trim(),
      temperature: Number(form.temperature),
      pressure: Number(form.pressure),
      vibration: Number(form.vibration),
      status: form.status,
      failure_probability: Number(form.failure_probability),
    });
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="machine-form-title">
      <div className="modal-card">
        <div className="modal-header">
          <h2 id="machine-form-title">
            {isEditing ? "Edit Machine" : "Add New Machine"}
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close form"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="form-grid">
          <div className="form-field form-field-full">
            <label htmlFor="machine-name">Machine Name</label>
            <input
              id="machine-name"
              type="text"
              value={form.name}
              onChange={handleChange("name")}
              placeholder="e.g., Hydraulic Press 19"
            />
            {errors.name && <span className="field-error">{errors.name}</span>}
          </div>

          <div className="form-field">
            <label htmlFor="machine-type">Machine Type</label>
            <input
              id="machine-type"
              type="text"
              value={form.machine_type}
              onChange={handleChange("machine_type")}
              placeholder="e.g., Hydraulic Press"
            />
            {errors.machine_type && (
              <span className="field-error">{errors.machine_type}</span>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="machine-location">Location</label>
            <input
              id="machine-location"
              type="text"
              value={form.location}
              onChange={handleChange("location")}
              placeholder="e.g., Plant A - Bay 2"
            />
            {errors.location && (
              <span className="field-error">{errors.location}</span>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="machine-temp">Temperature (°C)</label>
            <input
              id="machine-temp"
              type="number"
              step="0.1"
              value={form.temperature}
              onChange={handleChange("temperature")}
            />
            {errors.temperature && (
              <span className="field-error">{errors.temperature}</span>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="machine-pressure">Pressure (PSI)</label>
            <input
              id="machine-pressure"
              type="number"
              step="0.1"
              value={form.pressure}
              onChange={handleChange("pressure")}
            />
            {errors.pressure && (
              <span className="field-error">{errors.pressure}</span>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="machine-vibration">Vibration (mm/s)</label>
            <input
              id="machine-vibration"
              type="number"
              step="0.1"
              value={form.vibration}
              onChange={handleChange("vibration")}
            />
            {errors.vibration && (
              <span className="field-error">{errors.vibration}</span>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="machine-status">Status</label>
            <select
              id="machine-status"
              value={form.status}
              onChange={handleChange("status")}
            >
              <option value="Healthy">Healthy</option>
              <option value="Warning">Warning</option>
              <option value="Critical">Critical</option>
            </select>
          </div>

          <div className="form-field form-field-full">
            <label htmlFor="machine-prob">Failure Probability (0 to 1)</label>
            <input
              id="machine-prob"
              type="number"
              step="0.01"
              min="0"
              max="1"
              value={form.failure_probability}
              onChange={handleChange("failure_probability")}
            />
            {errors.failure_probability && (
              <span className="field-error">{errors.failure_probability}</span>
            )}
          </div>

          <div className="modal-actions form-field-full">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting
                ? "Saving..."
                : isEditing
                ? "Save Changes"
                : "Create Machine"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default MachineFormModal;
