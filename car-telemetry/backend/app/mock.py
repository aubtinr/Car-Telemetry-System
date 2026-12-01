"""Mock source: synthesize *raw* STM frames and push them through the real pipeline.

Important: the mock emits the same NDJSON raw lines a real STM would, and they go
through `engine.ingest_line` exactly like hardware. So mock mode exercises the
decoder, the framing tolerance, and the freshness logic -- not just the UI.

Scenarios (TELEM_MOCK_SCENARIO):
  drive  -- a calm, plausible healthy drive. Good for a first look / demo.
  cycle  -- rotates through the required test states so each can be seen:
            normal -> stale-coolant -> unsupported-O2 -> unplug -> reconnect -> ...
            Trouble codes P0301 + P0420 are reported during stale-coolant and
            unsupported-O2; during reconnect the ECU "doesn't answer" the DTC request.

The simulated car has a 6-speed gearbox: it pulls away, shifts up, cruises,
slows down and stops in a ~70 s loop, so RPM and speed relate the way they do in
a real car and the gear estimator can learn and show gears. It also reports a VIN
(the NHTSA example VIN of a 2003 Honda Accord, not a real customer's car).
"""
from __future__ import annotations

import json
import math
import random
import threading
import time
from typing import Callable

from .config import config
from .state import TelemetryEngine

PERIOD_S = 0.1  # 10 Hz; real hardware runs roughly 10-20 Hz
DTC_PERIOD_S = 5.0  # matches the firmware's Mode 03 check
MOCK_VIN = "1HGCM82633A004352"

# Engine rpm per km/h in each gear (gear ratio x final drive / tire size).
GEAR_RPM_PER_KMH = [118.0, 66.0, 45.0, 34.5, 27.5, 22.5]
IDLE_RPM = 800.0
DRIVE_CYCLE_S = 70.0


def drive_speed(t: float) -> tuple[float, str]:
    """Speed (km/h) and phase of the looping drive: stop, pull away, cruise, slow down."""
    p = t % DRIVE_CYCLE_S
    if p < 5:
        return 0.0, "stop"
    if p < 25:
        k = (p - 5) / 20
        return 95 * (1 - (1 - k) ** 2), "accel"
    if p < 45:
        return 95 + 12 * math.sin((p - 25) / 3.2), "cruise"
    if p < 62:
        k = (p - 45) / 17
        return max(0.0, 94.6 * (1 - k) ** 1.4), "decel"
    return 0.0, "stop"


class Gearbox:
    """A driver with a 6-speed: shifts up near 2900 rpm, down near 1250, clutch in to stop."""

    def __init__(self) -> None:
        self.gear = 0           # 0 = neutral
        self.clutch_until = 0.0 # clutch pressed (mid-shift) until this time
        self.next_gear = 0
        self.rpm = IDLE_RPM

    def step(self, t: float, dt: float, speed: float, phase: str) -> float:
        if t < self.clutch_until:
            # Clutch in: engine falls toward idle while the gear changes.
            self.rpm = max(IDLE_RPM + 200, self.rpm - 4000 * dt)
            return self.rpm
        if self.next_gear:
            self.gear, self.next_gear = self.next_gear, 0

        if speed < 2 or (phase == "decel" and speed < 9):
            self.gear = 0  # stopped, or clutch in to roll to a stop
        elif self.gear == 0:
            self.gear = 1

        if self.gear == 0:
            self.rpm = IDLE_RPM + random.uniform(-25, 25)
            return self.rpm

        in_gear = speed * GEAR_RPM_PER_KMH[self.gear - 1]
        if phase == "accel" and in_gear > 2900 and self.gear < 6:
            self._shift(t, self.gear + 1)
        elif phase != "accel" and in_gear > 2600 and self.gear < 6:
            self._shift(t, self.gear + 1)
        elif in_gear < 1250 and self.gear > 1:
            self._shift(t, self.gear - 1)
        # Slipping the clutch when pulling away keeps the engine above idle.
        self.rpm = max(IDLE_RPM + 300, in_gear) * (1 + random.uniform(-0.008, 0.008))
        return self.rpm

    def _shift(self, t: float, gear: int) -> None:
        self.clutch_until = t + 0.35
        self.next_gear = gear


def _hex(*vals: int) -> str:
    return "".join(f"{v & 0xFF:02X}" for v in vals)


class MockSource:
    def __init__(self, engine: TelemetryEngine, on_frame: Callable[[], None]) -> None:
        self.engine = engine
        self._on_frame = on_frame
        self._thread = None
        self._stop = threading.Event()
        self._seq = 0
        self._t0 = time.monotonic()
        self._boot = time.monotonic()
        self._last_dtc: float | None = None
        self._gearbox = Gearbox()
        self._last_t = 0.0

    @property
    def connected(self) -> bool:
        return True  # the "serial port" (our generator) is always open in mock mode

    @property
    def mode(self) -> str:
        return "mock"

    def start(self) -> None:
        self._thread = threading.Thread(target=self._run, name="mock-source", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        if self._thread:
            self._thread.join(timeout=2.0)

    # ---- waveform: a gentle, believable drive ----------------------------

    def _readings(self, t: float):
        # Looping drive through a simulated 6-speed gearbox.
        dt = max(0.0, t - self._last_t)
        self._last_t = t
        speed, phase = drive_speed(t)
        rpm = self._gearbox.step(t, dt, speed, phase)
        rpm = max(0, min(6500, rpm))
        coolant = min(95, 35 + t * 1.2) + random.uniform(-0.5, 0.5)   # warms up then holds
        base_throttle = {"accel": 45.0, "cruise": 18.0, "decel": 0.0, "stop": 0.0}[phase]
        if t < self._gearbox.clutch_until:
            base_throttle = 0.0  # off the gas while shifting
        throttle = max(0, min(100, base_throttle + random.uniform(-3, 3)))
        maf = max(1.0, 2 + throttle * 0.25 + rpm / 900.0 + random.uniform(-0.4, 0.4))
        o2 = max(0.1, min(0.9, 0.45 + 0.35 * math.sin(t / 1.3)))
        return rpm, speed, coolant, maf, throttle, o2

    def _encode_raw(self, rpm, speed, coolant, maf, throttle, o2, skip=()):
        """Turn real values back into raw OBD data bytes (inverse of the formulas)."""
        pids = {}
        if "rpm" not in skip:
            r = int(round(rpm * 4))
            pids["0C"] = _hex((r >> 8) & 0xFF, r & 0xFF)
        if "speed_kmh" not in skip:
            pids["0D"] = _hex(int(round(speed)))
        if "coolant_c" not in skip:
            pids["05"] = _hex(int(round(coolant)) + 40)
        if "maf_g_s" not in skip:
            m = int(round(maf * 100))
            pids["10"] = _hex((m >> 8) & 0xFF, m & 0xFF)
        if "throttle_pct" not in skip:
            pids["11"] = _hex(int(round(throttle * 255 / 100)))
        if "o2_v" not in skip:
            pids["14"] = _hex(int(round(o2 * 200)), 0x80)
        return pids

    # ---- scenario state machine -----------------------------------------

    def _scenario_params(self, elapsed: float):
        """Return (skip_fields, unsupported_fields, emit_frame) for 'cycle'."""
        if config.mock_scenario != "cycle":
            # 'drive': occasionally skip a sample so ages wiggle a little, nothing dramatic.
            skip = {"o2_v"} if (int(elapsed * 5) % 37 == 0) else set()
            return skip, set(), True

        phase = int(elapsed // 8) % 5
        if phase == 0:          # 0-8s  normal
            return set(), set(), True
        if phase == 1:          # 8-16s coolant goes stale (stops updating)
            return {"coolant_c"}, set(), True
        if phase == 2:          # 16-24s O2 reported unsupported
            return {"o2_v"}, {"o2_v"}, True
        if phase == 3:          # 24-32s STM unplugged: emit NO frames at all
            return set(), set(), False
        return set(), set(), True  # 32-40s reconnected

    def _run(self) -> None:
        next_t = time.monotonic()
        while not self._stop.is_set():
            now = time.monotonic()
            if now < next_t:
                time.sleep(min(PERIOD_S, next_t - now))
                continue
            next_t += PERIOD_S

            elapsed = now - self._t0
            skip, unsupported, emit = self._scenario_params(elapsed)
            if not emit:
                continue  # simulate the link going silent

            rpm, speed, coolant, maf, throttle, o2 = self._readings(elapsed)
            pids = self._encode_raw(rpm, speed, coolant, maf, throttle, o2, skip=skip)

            self._seq = (self._seq + 1) % (1 << 32)
            uptime_ms = int((now - self._boot) * 1000)
            obj = {
                "type": "obd_raw",
                "v": 1,
                "seq": self._seq,
                "uptime_ms": uptime_ms,
                "pids": pids,
            }
            if unsupported:
                obj["unsupported"] = [self._pid_for(f) for f in unsupported]
            self._emit(obj)

            if self._last_dtc is None or now - self._last_dtc >= DTC_PERIOD_S:
                self._last_dtc = now
                self._emit(self._dtc_line(elapsed, uptime_ms))
                self._emit({"type": "obd_vin", "v": 1, "uptime_ms": uptime_ms, "vin": MOCK_VIN})

    def _emit(self, obj: dict) -> None:
        line = json.dumps(obj, separators=(",", ":"))
        if self.engine.ingest_line(line):
            self._on_frame()

    @staticmethod
    def _dtc_line(elapsed: float, uptime_ms: int) -> dict:
        codes: list[str] = []
        responded = 1
        if config.mock_scenario == "cycle":
            phase = int(elapsed // 8) % 5
            if phase in (1, 2):
                codes = ["0301", "0420"]  # raw bytes for P0301 (misfire), P0420 (catalyst)
            elif phase == 4:
                responded = 0
        return {
            "type": "obd_dtc",
            "v": 1,
            "uptime_ms": uptime_ms,
            "responded": responded,
            "codes": codes,
        }

    @staticmethod
    def _pid_for(field: str) -> str:
        from .obd import PIDS
        for p in PIDS:
            if p.field == field:
                return p.pid
        return "00"
