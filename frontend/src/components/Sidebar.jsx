import {
  LayoutDashboard,
  Factory,
  Wrench,
  Bell,
  BarChart3,
  Settings,
} from "lucide-react";

import "./Sidebar.css";

function Sidebar() {
  return (
    <aside className="sidebar">
      <h2>Predict-X</h2>

      <nav>
        <p className="sidebar-item">
          <LayoutDashboard size={20} />
          Dashboard
        </p>

        <p className="sidebar-item">
          <Factory size={20} />
          Machines
        </p>

        <p className="sidebar-item">
          <Wrench size={20} />
          Maintenance
        </p>

        <p className="sidebar-item">
          <Bell size={20} />
          Alerts
        </p>

        <p className="sidebar-item">
          <BarChart3 size={20} />
          Analytics
        </p>

        <p className="sidebar-item">
          <Settings size={20} />
          Settings
        </p>
      </nav>
    </aside>
  );
}

export default Sidebar;