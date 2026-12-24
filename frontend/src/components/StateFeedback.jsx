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
