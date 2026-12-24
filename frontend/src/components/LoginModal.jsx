import { useState } from "react";
import { Lock, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";

function LoginModal({ open, onClose }) {
  const { signIn } = useAuth();
  const { addToast } = useToast();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!username.trim() || !password) {
      setError("Enter both username and password.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const signedInUser = await signIn(username.trim(), password);
      addToast(`Signed in as ${signedInUser.username}.`, "success");
      setUsername("");
      setPassword("");
      onClose();
    } catch (err) {
      setError(err.message || "Sign-in failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="login-modal-title">
      <div className="modal-card modal-sm">
        <div className="modal-header">
          <div className="modal-title-group">
            <Lock size={18} />
            <h2 id="login-modal-title">Sign In</h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close sign-in dialog"
          >
            <X size={18} />
          </button>
        </div>

        <p className="modal-body-text">
          Sign in with your Django user account to obtain a session token for
          protected administrative and maintenance operations.
        </p>

        <form onSubmit={handleSubmit} noValidate className="form-grid">
          <div className="form-field form-field-full">
            <label htmlFor="login-username">Username</label>
            <input
              id="login-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>

          <div className="form-field form-field-full">
            <label htmlFor="login-password">Password</label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {error && (
            <div className="form-field-full field-error" role="alert">
              {error}
            </div>
          )}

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
              {submitting ? "Signing in..." : "Sign In"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default LoginModal;
