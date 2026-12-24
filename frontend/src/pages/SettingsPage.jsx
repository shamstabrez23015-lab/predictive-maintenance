import { useEffect, useState } from "react";
import { Cpu, RotateCcw, Server, SlidersHorizontal } from "lucide-react";
import { ErrorBanner, LoadingState } from "../components/StateFeedback";
import { usePreferences } from "../context/PreferencesContext";
import { useToast } from "../context/ToastContext";
import { API_BASE_URL, api } from "../services/api";

function SettingsPage() {
  const { preferences, updatePreferences, resetPreferences } = usePreferences();
  const { addToast } = useToast();

  const [modelInfo, setModelInfo] = useState(null);
  const [loadingInfo, setLoadingInfo] = useState(true);
  const [infoError, setInfoError] = useState("");

  useEffect(() => {
    let active = true;
    api
      .getModelInfo()
      .then((data) => {
        if (active) {
          setModelInfo(data);
          setInfoError("");
        }
      })
      .catch((err) => {
        if (active) {
          setInfoError(err.message || "Could not load ML model metadata.");
        }
      })
      .finally(() => {
        if (active) setLoadingInfo(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleReset = () => {
    resetPreferences();
    addToast("Dashboard preferences reset to defaults.", "info");
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Settings</h1>
          <p className="page-subtitle">
            Application information and browser-persisted dashboard preferences
          </p>
        </div>
      </div>

      <section className="panel settings-section">
        <div className="section-header">
          <div className="modal-title-group">
            <SlidersHorizontal size={19} />
            <h2>Dashboard Preferences</h2>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleReset}>
            <RotateCcw size={14} />
            Reset Defaults
          </button>
        </div>
        <p className="muted-text settings-note">
          Preferences are saved locally in your browser via <code>localStorage</code> and
          apply immediately across the Dashboard, Machines, Alerts, Maintenance, and Analytics pages.
        </p>

        <div className="settings-grid">
          <div className="form-field">
            <label htmlFor="pref-temp-unit">Temperature Display Unit</label>
            <select
              id="pref-temp-unit"
              value={preferences.temperatureUnit}
              onChange={(e) => {
                updatePreferences({ temperatureUnit: e.target.value });
                addToast(`Temperature unit set to °${e.target.value}.`, "success");
              }}
            >
              <option value="C">Celsius (°C)</option>
              <option value="F">Fahrenheit (°F)</option>
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="pref-refresh">Dashboard Auto-Refresh</label>
            <select
              id="pref-refresh"
              value={preferences.autoRefreshSeconds}
              onChange={(e) => {
                const val = Number(e.target.value);
                updatePreferences({ autoRefreshSeconds: val });
                addToast(
                  val === 0
                    ? "Auto-refresh turned off."
                    : `Auto-refresh set to every ${val}s.`,
                  "success"
                );
              }}
            >
              <option value={0}>Off (manual refresh)</option>
              <option value={10}>Every 10 seconds</option>
              <option value={15}>Every 15 seconds</option>
              <option value={30}>Every 30 seconds</option>
              <option value={60}>Every 60 seconds</option>
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="pref-chart-limit">Default Chart Reading Limit</label>
            <select
              id="pref-chart-limit"
              value={preferences.chartReadingsLimit}
              onChange={(e) => {
                const val = Number(e.target.value);
                updatePreferences({ chartReadingsLimit: val });
                addToast(`Chart reading limit set to ${val}.`, "success");
              }}
            >
              <option value={10}>10 readings</option>
              <option value={25}>25 readings</option>
              <option value={50}>50 readings</option>
              <option value={100}>100 readings</option>
            </select>
          </div>

          <div className="form-field checkbox-field">
            <label htmlFor="pref-compact" className="checkbox-label">
              <input
                id="pref-compact"
                type="checkbox"
                checked={preferences.compactTables}
                onChange={(e) => {
                  updatePreferences({ compactTables: e.target.checked });
                  addToast(
                    e.target.checked
                      ? "Compact table density enabled."
                      : "Standard table density enabled.",
                    "success"
                  );
                }}
              />
              Use compact table density
            </label>
          </div>
        </div>
      </section>

      <section className="panel settings-section">
        <div className="modal-title-group" style={{ marginBottom: 14 }}>
          <Server size={19} />
          <h2>Application & API Information</h2>
        </div>

        <dl className="info-grid">
          <div>
            <dt>Application</dt>
            <dd>Predict-X Industrial Predictive Maintenance System</dd>
          </div>
          <div>
            <dt>Frontend Stack</dt>
            <dd>React 19 + Vite 8 + React Router + Recharts</dd>
          </div>
          <div>
            <dt>Configured API URL</dt>
            <dd>
              <code>{API_BASE_URL}</code>
            </dd>
          </div>
          <div>
            <dt>Configuration Source</dt>
            <dd>
              <code>VITE_API_URL</code> environment variable
            </dd>
          </div>
        </dl>
      </section>

      <section className="panel settings-section">
        <div className="modal-title-group" style={{ marginBottom: 14 }}>
          <Cpu size={19} />
          <h2>Active ML Model Metadata</h2>
        </div>

        {loadingInfo && <LoadingState message="Fetching model metadata..." />}
        {!loadingInfo && infoError && <ErrorBanner message={infoError} />}
        {!loadingInfo && !infoError && modelInfo && (
          <>
            <dl className="info-grid">
              <div>
                <dt>Selected Algorithm</dt>
                <dd>{modelInfo.model_name}</dd>
              </div>
              <div>
                <dt>Model Version</dt>
                <dd>{modelInfo.model_version}</dd>
              </div>
              <div>
                <dt>Dataset Type</dt>
                <dd>{modelInfo.dataset_type}</dd>
              </div>
              <div>
                <dt>Failure-Class Recall (Test)</dt>
                <dd>
                  {modelInfo.test_metrics?.recall !== undefined
                    ? `${(modelInfo.test_metrics.recall * 100).toFixed(1)}%`
                    : "—"}
                </dd>
              </div>
              <div>
                <dt>F1 Score (Test)</dt>
                <dd>{modelInfo.test_metrics?.f1_score ?? "—"}</dd>
              </div>
              <div>
                <dt>ROC-AUC (Test)</dt>
                <dd>{modelInfo.test_metrics?.roc_auc ?? "—"}</dd>
              </div>
            </dl>
            {modelInfo.dataset_note && (
              <p className="dataset-disclaimer">{modelInfo.dataset_note}</p>
            )}
          </>
        )}
      </section>
    </div>
  );
}

export default SettingsPage;
