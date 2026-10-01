import { useEffect, useState } from "react";
import RecommendationCard from "../components/RecommendationCard";
import MaintenanceRow from "../components/MaintenanceRow";
import AlertCard from "../components/AlertCard";
import PredictionCard from "../components/PredictionCard";
import SensorChart from "../components/SensorChart";
import StatCard from "../components/StatCard";
import MachineRow from "../components/MachineRow";

function Dashboard() {
  const [machines, setMachines] = useState([]);
  const [sensorReadings, setSensorReadings] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([
      fetch("http://127.0.0.1:8000/api/machines/"),
      fetch("http://127.0.0.1:8000/api/sensor-readings/"),
    ])
      .then(async ([machineResponse, sensorResponse]) => {
        if (!machineResponse.ok || !sensorResponse.ok) {
          throw new Error("Failed to fetch backend data");
        }

        const machineData = await machineResponse.json();
        const sensorData = await sensorResponse.json();

        setMachines(machineData);
        setSensorReadings(sensorData);
        setLoading(false);
      })
      .catch((error) => {
        console.error("Error fetching data:", error);
        setError("Could not load dashboard data");
        setLoading(false);
      });
  }, []);

  const totalMachines = machines.length;

  const healthyMachines = machines.filter(
    (machine) => machine.status === "Healthy"
  ).length;

  const warningMachines = machines.filter(
    (machine) => machine.status === "Warning"
  ).length;

  const criticalMachines = machines.filter(
    (machine) => machine.status === "Critical"
  ).length;

  const getRisk = (failureProbability) => {
    if (failureProbability >= 0.7) {
      return "High";
    }

    if (failureProbability >= 0.4) {
      return "Medium";
    }

    return "Low";
  };

  const highestRiskMachine =
    machines.length > 0
      ? [...machines].sort(
          (a, b) => b.failure_probability - a.failure_probability
        )[0]
      : null;

  const temperatureData = sensorReadings.map((reading) => ({
    time: new Date(reading.timestamp).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    }),
    temperature: reading.temperature,
  }));

  const pressureData = sensorReadings.map((reading) => ({
    time: new Date(reading.timestamp).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    }),
    pressure: reading.pressure,
  }));

  const vibrationData = sensorReadings.map((reading) => ({
    time: new Date(reading.timestamp).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    }),
    vibration: reading.vibration,
  }));

  return (
    <div>
      <h1>Predictive Maintenance System</h1>
      <p>Industrial Machine Monitoring Dashboard</p>

      {loading && <p>Loading dashboard data...</p>}

      {error && <p>{error}</p>}

      {/* Statistics Cards */}
      <div className="stats-container">
        <StatCard
          title="Total Machines"
          value={totalMachines}
          description="Across all factories"
        />

        <StatCard
          title="Healthy Machines"
          value={healthyMachines}
          description="Operating normally"
        />

        <StatCard
          title="Warning"
          value={warningMachines}
          description="Need attention"
        />

        <StatCard
          title="Critical"
          value={criticalMachines}
          description="Require immediate attention"
        />
      </div>

      {/* Machine Status */}
      <section className="machine-section">
        <h2>Machine Status</h2>

        <div className="machine-table">
          <div className="machine-header">
            <span>Machine</span>
            <span>Status</span>
            <span>Temperature</span>
            <span>Vibration</span>
            <span>Risk</span>
          </div>

          {machines.map((machine) => (
            <MachineRow
              key={machine.id}
              name={machine.name}
              status={machine.status}
              temperature={machine.temperature}
              vibration={machine.vibration}
              risk={getRisk(machine.failure_probability)}
            />
          ))}
        </div>
      </section>

      {/* Real Sensor Charts */}
      <div className="sensor-grid">
        <SensorChart
          title="Temperature Monitoring"
          data={temperatureData}
          dataKey="temperature"
          unit="°C"
        />

        <SensorChart
          title="Pressure Monitoring"
          data={pressureData}
          dataKey="pressure"
          unit="PSI"
        />

        <SensorChart
          title="Vibration Monitoring"
          data={vibrationData}
          dataKey="vibration"
          unit="mm/s"
        />
      </div>

      {/* Prediction */}
      {highestRiskMachine && (
        <PredictionCard
          machine={highestRiskMachine.name}
          probability={Math.round(
            highestRiskMachine.failure_probability * 100
          )}
          prediction={
            highestRiskMachine.failure_probability >= 0.7
              ? "High failure risk"
              : highestRiskMachine.failure_probability >= 0.4
              ? "Monitor closely"
              : "Low failure risk"
          }
          risk={getRisk(highestRiskMachine.failure_probability)}
          recommendation={
            highestRiskMachine.failure_probability >= 0.7
              ? "Schedule maintenance immediately"
              : highestRiskMachine.failure_probability >= 0.4
              ? "Inspect machine soon"
              : "Continue normal monitoring"
          }
        />
      )}

      {/* Recent Alerts */}
      <section className="alerts-section">
        <h2>Recent Alerts</h2>

        <div className="alerts-container">
          <AlertCard
            machine="Machine #17"
            message="High vibration detected"
            severity="Critical"
            time="10 minutes ago"
          />

          <AlertCard
            machine="Machine #12"
            message="Temperature approaching threshold"
            severity="Warning"
            time="25 minutes ago"
          />

          <AlertCard
            machine="Machine #08"
            message="Scheduled maintenance due"
            severity="Warning"
            time="1 hour ago"
          />
        </div>
      </section>

      {/* Maintenance History */}
      <section className="maintenance-section">
        <h2>Maintenance History</h2>

        <div className="maintenance-table">
          <div className="maintenance-header">
            <span>Machine</span>
            <span>Date</span>
            <span>Maintenance</span>
            <span>Technician</span>
            <span>Status</span>
          </div>

          <MaintenanceRow
            machine="Machine #04"
            date="2026-08-20"
            maintenance="Oil replacement"
            technician="Rahul"
            status="Completed"
          />

          <MaintenanceRow
            machine="Machine #12"
            date="2026-08-18"
            maintenance="Bearing inspection"
            technician="Amit"
            status="Completed"
          />

          <MaintenanceRow
            machine="Machine #17"
            date="2026-08-15"
            maintenance="Vibration inspection"
            technician="Rahul"
            status="Completed"
          />
        </div>
      </section>

      {/* Maintenance Recommendations */}
      <section className="recommendations-section">
        <h2>Maintenance Recommendations</h2>

        <RecommendationCard
          machine="Machine #17"
          recommendation="Schedule bearing inspection"
          priority="High Priority"
          reason="High vibration detected"
        />

        <RecommendationCard
          machine="Machine #12"
          recommendation="Inspect cooling system"
          priority="Medium Priority"
          reason="Temperature above normal range"
        />

        <RecommendationCard
          machine="Machine #08"
          recommendation="Perform routine maintenance"
          priority="Low Priority"
          reason="Maintenance interval reached"
        />
      </section>
    </div>
  );
}

export default Dashboard;
