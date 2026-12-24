import { useState } from "react";
import { NavLink } from "react-router-dom";
import {
  Activity,
  BarChart3,
  Bell,
  Factory,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Settings,
  User,
  Wrench,
  X,
} from "lucide-react";

import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import LoginModal from "./LoginModal";
import "./Sidebar.css";

const NAV_ITEMS = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/machines", label: "Machines", icon: Factory },
  { to: "/maintenance", label: "Maintenance", icon: Wrench },
  { to: "/alerts", label: "Alerts", icon: Bell },
  { to: "/analytics", label: "Analytics", icon: BarChart3 },
  { to: "/settings", label: "Settings", icon: Settings },
];

function Sidebar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const { user, authenticated, signOut } = useAuth();
  const { addToast } = useToast();

  const handleSignOut = async () => {
    await signOut();
    addToast("Signed out.", "info");
  };

  return (
    <>
      <div className="mobile-topbar">
        <div className="brand-mark">
          <Activity size={20} />
          <span>Predict-X</span>
        </div>
        <button
          type="button"
          className="mobile-menu-btn"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>

      {mobileOpen && (
        <div
          className="sidebar-overlay"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-brand">
          <Activity size={24} className="sidebar-brand-icon" />
          <div>
            <h2>Predict-X</h2>
            <span>Industrial Monitoring</span>
          </div>
        </div>

        <nav aria-label="Main navigation">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `sidebar-item${isActive ? " sidebar-item-active" : ""}`
              }
            >
              <Icon size={19} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          {authenticated && user ? (
            <div className="sidebar-auth-box">
              <div className="sidebar-user">
                <User size={15} />
                <span>{user.username}</span>
              </div>
              <button
                type="button"
                className="sidebar-auth-btn"
                onClick={handleSignOut}
              >
                <LogOut size={14} />
                Sign Out
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="sidebar-auth-btn"
              onClick={() => setLoginOpen(true)}
            >
              <LogIn size={14} />
              Sign In
            </button>
          )}
          <p style={{ marginTop: 12 }}>Predict-X v1.0</p>
          <span>Predictive Maintenance</span>
        </div>
      </aside>

      <LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} />
    </>
  );
}

export default Sidebar;
