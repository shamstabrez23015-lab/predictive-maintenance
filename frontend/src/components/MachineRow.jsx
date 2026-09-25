function MachineRow({ name, status, temperature, vibration, risk }) {
  return (
    <div className="machine-row">
      <span>{name}</span>
      <span>{status}</span>
      <span>{temperature}°C</span>
      <span>{vibration}</span>
      <span>{risk}</span>
    </div>
  );
}

export default MachineRow;