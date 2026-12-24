"""
Predict-X Standalone Sensor Data Simulator.

Generates continuously changing, physically bounded SIMULATED readings for
temperature, pressure, vibration, and RPM across multiple machines and sends
them through the existing Django REST API (`/api/sensor-readings/`).

All posted readings include `"is_simulated": true` so simulated telemetry is
always clearly distinguished from real plant sensor data.

Usage examples:
    python backend/sensor_simulator.py
    python backend/sensor_simulator.py --interval 5 --cycles 10 --mode mixed
    python backend/sensor_simulator.py --machines 1,4,7 --mode critical --cycles 3
    python backend/sensor_simulator.py --dry-run --cycles 2

Stop at any time with Ctrl+C.
"""

import argparse
from dataclasses import dataclass
import json
import os
import random
import signal
import sys
import time
import urllib.error
import urllib.request

DEFAULT_API_URL = "http://127.0.0.1:8000"
DEFAULT_INTERVAL_SECONDS = 5.0
DEFAULT_MAX_READINGS = 200

# Physically realistic operating ranges per simulated condition.
# Aligned with Predict-X backend SENSOR_THRESHOLDS:
#   temperature: warning >= 75 °C, critical >= 85 °C
#   pressure:    warning >= 50 PSI, critical >= 60 PSI
#   vibration:   warning >= 4.0 mm/s, critical >= 6.0 mm/s
PROFILE_RANGES = {
    "normal": {
        "temperature": (52.0, 72.0, 1.6),
        "pressure": (30.0, 47.0, 1.4),
        "vibration": (0.8, 3.3, 0.25),
        "rpm": (1250.0, 1780.0, 45.0),
    },
    "warning": {
        "temperature": (74.0, 83.5, 1.5),
        "pressure": (49.0, 58.5, 1.3),
        "vibration": (3.9, 5.7, 0.3),
        "rpm": (1800.0, 2250.0, 55.0),
    },
    "critical": {
        "temperature": (85.0, 96.0, 1.6),
        "pressure": (59.0, 71.0, 1.5),
        "vibration": (6.0, 8.6, 0.35),
        "rpm": (2150.0, 2650.0, 65.0),
    },
}

STATUS_TO_PROFILE = {
    "Healthy": "normal",
    "Warning": "warning",
    "Critical": "critical",
}


def _clamp(value, low, high):
    return max(low, min(high, value))


@dataclass
class MachineSensorState:
    machine_id: int
    name: str
    profile: str
    temperature: float
    pressure: float
    vibration: float
    rpm: float

    @classmethod
    def from_machine(cls, machine_dict, profile, rng):
        ranges = PROFILE_RANGES[profile]

        def seed_metric(key, fallback):
            low, high, _ = ranges[key]
            raw = machine_dict.get(key)
            if raw is None:
                return rng.uniform(low, high)
            try:
                value = float(raw)
            except (TypeError, ValueError):
                return fallback
            return _clamp(value, low, high)

        return cls(
            machine_id=int(machine_dict["id"]),
            name=str(machine_dict.get("name", f"Machine #{machine_dict['id']}")),
            profile=profile,
            temperature=round(seed_metric("temperature", rng.uniform(*ranges["temperature"][:2])), 2),
            pressure=round(seed_metric("pressure", rng.uniform(*ranges["pressure"][:2])), 2),
            vibration=round(seed_metric("vibration", rng.uniform(*ranges["vibration"][:2])), 3),
            rpm=round(seed_metric("rpm", rng.uniform(*ranges["rpm"][:2])), 1),
        )

    def step(self, rng):
        """Advance sensor readings via a smooth bounded random walk."""
        ranges = PROFILE_RANGES[self.profile]

        def walk(current, key, precision):
            low, high, max_step = ranges[key]
            # Mild pull toward the band center keeps readings realistic over time.
            center = (low + high) / 2.0
            drift = (center - current) * 0.08
            delta = rng.uniform(-max_step, max_step) + drift
            return round(_clamp(current + delta, low, high), precision)

        self.temperature = walk(self.temperature, "temperature", 2)
        self.pressure = walk(self.pressure, "pressure", 2)
        self.vibration = walk(self.vibration, "vibration", 3)
        self.rpm = walk(self.rpm, "rpm", 1)

        return {
            "machine": self.machine_id,
            "temperature": self.temperature,
            "pressure": self.pressure,
            "vibration": self.vibration,
            "rpm": self.rpm,
            "is_simulated": True,
        }


def choose_profile(machine_dict, mode, index):
    if mode in PROFILE_RANGES:
        return mode
    # Mixed mode respects the machine's current status when present, otherwise rotates.
    mapped = STATUS_TO_PROFILE.get(machine_dict.get("status"))
    if mapped:
        return mapped
    return ("normal", "warning", "critical")[index % 3]


def _unwrap_list(payload):
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict) and isinstance(payload.get("results"), list):
        return payload["results"]
    return []


class ApiClient:
    """Minimal stdlib HTTP client for talking to the Predict-X Django API."""

    def __init__(self, base_url=DEFAULT_API_URL, timeout=10.0, token=None):
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.token = token

    def _headers(self, content_type=False):
        headers = {}
        if content_type:
            headers["Content-Type"] = "application/json"
        if self.token:
            headers["Authorization"] = f"Token {self.token}"
        return headers

    def get_machines(self):
        url = f"{self.base_url}/api/machines/"
        request = urllib.request.Request(
            url,
            headers=self._headers(),
            method="GET",
        )
        with urllib.request.urlopen(request, timeout=self.timeout) as response:
            return _unwrap_list(json.loads(response.read().decode("utf-8")))

    def post_sensor_reading(self, payload):
        url = f"{self.base_url}/api/sensor-readings/"
        data = json.dumps(payload).encode("utf-8")
        request = urllib.request.Request(
            url,
            data=data,
            headers=self._headers(content_type=True),
            method="POST",
        )
        with urllib.request.urlopen(request, timeout=self.timeout) as response:
            return json.loads(response.read().decode("utf-8"))


class SensorSimulator:
    def __init__(
        self,
        api_client=None,
        api_url=DEFAULT_API_URL,
        interval=DEFAULT_INTERVAL_SECONDS,
        mode="mixed",
        machine_ids=None,
        max_readings=DEFAULT_MAX_READINGS,
        dry_run=False,
        seed=None,
        token=None,
    ):
        self.api_client = api_client or ApiClient(base_url=api_url, token=token)
        self.interval = max(float(interval), 0.1)
        self.mode = mode
        self.machine_ids = set(machine_ids) if machine_ids else None
        self.max_readings = max(int(max_readings), 0)
        self.dry_run = bool(dry_run)
        self.rng = random.Random(seed)
        self._stop_requested = False

        self.states = []
        self.total_sent = 0
        self.total_errors = 0

    def request_stop(self):
        self._stop_requested = True

    def initialize_states(self):
        machines = self.api_client.get_machines()
        if self.machine_ids is not None:
            machines = [m for m in machines if int(m["id"]) in self.machine_ids]

        self.states = [
            MachineSensorState.from_machine(
                machine,
                choose_profile(machine, self.mode, idx),
                self.rng,
            )
            for idx, machine in enumerate(machines)
        ]
        return self.states

    def run_cycle(self):
        """Generate and send one reading per tracked machine (respecting max_readings)."""
        cycle_results = []
        for state in self.states:
            if self._stop_requested:
                break
            if self.max_readings and self.total_sent >= self.max_readings:
                self._stop_requested = True
                break

            payload = state.step(self.rng)
            if self.dry_run:
                self.total_sent += 1
                cycle_results.append({"status": "dry_run", "payload": payload})
                print(
                    f"[SIMULATED][DRY-RUN] {state.name} ({state.profile}): "
                    f"T={payload['temperature']}°C P={payload['pressure']}PSI "
                    f"V={payload['vibration']}mm/s RPM={payload['rpm']}"
                )
                continue

            try:
                created = self.api_client.post_sensor_reading(payload)
                self.total_sent += 1
                cycle_results.append({"status": "ok", "payload": payload, "response": created})
                print(
                    f"[SIMULATED] {state.name} ({state.profile}): "
                    f"T={payload['temperature']}°C P={payload['pressure']}PSI "
                    f"V={payload['vibration']}mm/s RPM={payload['rpm']} "
                    f"-> id={created.get('id')}"
                )
            except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, OSError) as exc:
                self.total_errors += 1
                cycle_results.append({"status": "error", "payload": payload, "error": str(exc)})
                print(
                    f"[SIMULATED][ERROR] Failed to post reading for {state.name}: {exc}",
                    file=sys.stderr,
                )

        return cycle_results

    def run(self, cycles=0):
        """Run simulator for `cycles` iterations (0 = run until stopped)."""
        if not self.states:
            self.initialize_states()

        if not self.states:
            print("[SIMULATED] No matching machines found. Nothing to simulate.")
            return {
                "cycles_completed": 0,
                "readings_sent": 0,
                "errors": self.total_errors,
            }

        print(
            f"[SIMULATED] Starting Predict-X simulator for {len(self.states)} machine(s) "
            f"(mode={self.mode}, interval={self.interval}s, "
            f"cycles={'infinite' if cycles == 0 else cycles}, "
            f"max_readings={'unlimited' if self.max_readings == 0 else self.max_readings})."
        )
        print("[SIMULATED] Press Ctrl+C to stop.")

        completed = 0
        try:
            while not self._stop_requested:
                completed += 1
                print(f"\n[SIMULATED] --- Cycle {completed} ---")
                self.run_cycle()

                if cycles > 0 and completed >= cycles:
                    break
                if self._stop_requested:
                    break

                # Sleep in short increments so Ctrl+C / stop requests respond promptly.
                deadline = time.monotonic() + self.interval
                while not self._stop_requested and time.monotonic() < deadline:
                    time.sleep(min(0.25, max(0.0, deadline - time.monotonic())))
        except KeyboardInterrupt:
            print("\n[SIMULATED] Stop signal received. Shutting down cleanly...")

        summary = {
            "cycles_completed": completed,
            "readings_sent": self.total_sent,
            "errors": self.total_errors,
        }
        print(
            f"[SIMULATED] Stopped. Cycles: {completed}, "
            f"Readings sent: {self.total_sent}, Errors: {self.total_errors}."
        )
        return summary


def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description="Simulate live industrial sensor telemetry for Predict-X.",
    )
    parser.add_argument(
        "--api-url",
        default=DEFAULT_API_URL,
        help=f"Base URL of the Django backend (default: {DEFAULT_API_URL})",
    )
    parser.add_argument(
        "--interval",
        type=float,
        default=DEFAULT_INTERVAL_SECONDS,
        help=f"Seconds between simulation cycles (default: {DEFAULT_INTERVAL_SECONDS}, min: 1.0)",
    )
    parser.add_argument(
        "--cycles",
        type=int,
        default=0,
        help="Number of cycles to run (0 = run continuously until stopped)",
    )
    parser.add_argument(
        "--mode",
        choices=("mixed", "normal", "warning", "critical"),
        default="mixed",
        help="Operating condition mode (default: mixed)",
    )
    parser.add_argument(
        "--machines",
        default="",
        help="Optional comma-separated machine IDs to simulate (e.g., 1,2,4)",
    )
    parser.add_argument(
        "--max-readings",
        type=int,
        default=DEFAULT_MAX_READINGS,
        help=(
            f"Safety cap on total posted readings per run "
            f"(default: {DEFAULT_MAX_READINGS}, 0 = unlimited)"
        ),
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Generate and print simulated readings without posting to the API",
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=None,
        help="Optional random seed for reproducible simulation runs",
    )
    parser.add_argument(
        "--token",
        default=os.environ.get("PREDICTX_API_TOKEN"),
        help="Optional DRF API token (or set PREDICTX_API_TOKEN env var) when write auth is enabled",
    )
    return parser.parse_args(argv)


def main(argv=None):
    args = parse_args(argv)
    if args.interval < 1.0:
        print("Error: --interval must be at least 1.0 second to avoid flooding the API.", file=sys.stderr)
        return 2
    if args.cycles < 0:
        print("Error: --cycles cannot be negative.", file=sys.stderr)
        return 2

    machine_ids = None
    if args.machines.strip():
        try:
            machine_ids = [int(part.strip()) for part in args.machines.split(",") if part.strip()]
        except ValueError:
            print("Error: --machines must be comma-separated integers.", file=sys.stderr)
            return 2

    simulator = SensorSimulator(
        api_url=args.api_url,
        interval=args.interval,
        mode=args.mode,
        machine_ids=machine_ids,
        max_readings=args.max_readings,
        dry_run=args.dry_run,
        seed=args.seed,
        token=args.token,
    )

    def _handle_signal(_signum, _frame):
        simulator.request_stop()

    signal.signal(signal.SIGINT, _handle_signal)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, _handle_signal)

    try:
        simulator.run(cycles=args.cycles)
    except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, OSError) as exc:
        print(f"[SIMULATED][ERROR] Unable to connect to backend at {args.api_url}: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
