import { AlertTriangle, Inbox, Loader2, RefreshCw } from "lucide-react";

export function LoadingState({ message = "Loading data..." }) {
  return (
    <div className="state-box state-loading" role="status">
      <Loader2 className="spin" size={20} />
      <span>{message}</span>
    </div>
  );
}

export function ErrorBanner({ message, onRetry }) {
  return (
    <div className="state-box state-error" role="alert">
      <div className="state-error-content">
        <AlertTriangle size={20} />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
          <RefreshCw size={14} />
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title = "No records found", description, action }) {
  return (
    <div className="state-box state-empty">
      <Inbox size={28} className="state-empty-icon" />
      <p className="state-empty-title">{title}</p>
      {description && <p className="state-empty-desc">{description}</p>}
      {action && <div className="state-empty-action">{action}</div>}
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="skeleton-wrap" aria-busy="true" aria-label="Loading dashboard">
      <div className="stats-container">
        {[1, 2, 3, 4].map((idx) => (
          <div key={idx} className="skeleton-card">
            <div className="skeleton-line skeleton-sm" />
            <div className="skeleton-line skeleton-lg" />
            <div className="skeleton-line skeleton-xs" />
          </div>
        ))}
      </div>
      <div className="skeleton-panel" />
      <div className="sensor-grid sensor-grid-3">
        {[1, 2, 3].map((idx) => (
          <div key={idx} className="skeleton-chart" />
        ))}
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 5 }) {
  return (
    <div className="skeleton-table" aria-busy="true" aria-label="Loading records">
      <div className="skeleton-row skeleton-row-head" />
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="skeleton-row" />
      ))}
    </div>
  );
}
