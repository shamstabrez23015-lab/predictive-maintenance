function MaintenanceRow({ machine, date, maintenance, technician, status }) {
  return (
    <div className="maintenance-row">
      <span>{machine}</span>
      <span>{date}</span>
      <span>{maintenance}</span>
      <span>{technician}</span>
      <span>{status}</span>
    </div>
  );
}

export default MaintenanceRow;