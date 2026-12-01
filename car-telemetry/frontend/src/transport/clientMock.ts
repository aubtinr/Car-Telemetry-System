// Client-side mock transport: generates envelopes in the browser, no backend.
// Enabled with ?mock=1 in the URL. The handoff asks for a mock provider that
// uses the exact same envelope/field names and never silently replaces live data,
// so this is clearly flagged as a mock transport in the UI.
//
// (The backend also has a mock mode, which is the fuller test because it exercises
// the decoder and framing. This one exists so the UI alone runs with zero setup.)

import type { Envelope, FieldName, GearInfo, VehicleInfo } from "../types/telemetry";

// Same looping drive + 6-speed gearbox as the backend mock (backend/app/mock.py).
const GEAR_RPM_PER_KMH = [118, 66, 45, 34.5, 27.5, 22.5];
const IDLE_RPM = 800;
const CYCLE_S = 70;

function driveSpeed(t: number): { speed: number; phase: "stop" | "accel" | "cruise" | "decel" } {
  const p = t % CYCLE_S;
  if (p < 5) return { speed: 0, phase: "stop" };
  if (p < 25) return { speed: 95 * (1 - (1 - (p - 5) / 20) ** 2), phase: "accel" };
  if (p < 45) return { speed: 95 + 12 * Math.sin((p - 25) / 3.2), phase: "cruise" };
  if (p < 62) return { speed: Math.max(0, 94.6 * (1 - (p - 45) / 17) ** 1.4), phase: "decel" };
  return { speed: 0, phase: "stop" };
}

const MOCK_VEHICLE: VehicleInfo = {
  vin: "1HGCM82633A004352", // NHTSA's example VIN, not a real customer car
  make: "Honda",
  model: "Accord",
  year: 2003,
  trim: "EX",
  body: "sedan",
  body_class: "Sedan/Saloon",
  engine: "2.4 L 4-cyl",
  transmission: "Manual",
  drive: "FWD",
  source: "vin",
  has_model: false,
  model_rev: null,
};

const FIELDS: FieldName[] = [
  "rpm",
  "speed_kmh",
  "coolant_c",
  "maf_g_s",
  "throttle_pct",
  "o2_v",
];

export function startClientMock(onEnvelope: (env: Envelope) => void): () => void {
  const t0 = performance.now();
  let seq = 0;
  let gear = 0; // 0 = neutral
  let clutchUntil = 0;
  let nextGear = 0;
  let engineRpm = IDLE_RPM;
  let lastT = 0;

  const shift = (t: number, g: number) => {
    clutchUntil = t + 0.35;
    nextGear = g;
  };

  const tick = () => {
    const t = (performance.now() - t0) / 1000;
    const dt = Math.max(0, t - lastT);
    lastT = t;
    const { speed, phase } = driveSpeed(t);
    const clutch = t < clutchUntil;
    if (clutch) {
      engineRpm = Math.max(IDLE_RPM + 200, engineRpm - 4000 * dt);
    } else {
      if (nextGear) {
        gear = nextGear;
        nextGear = 0;
      }
      if (speed < 2 || (phase === "decel" && speed < 9)) gear = 0;
      else if (gear === 0) gear = 1;
      if (gear === 0) {
        engineRpm = IDLE_RPM + rand(-25, 25);
      } else {
        const inGear = speed * GEAR_RPM_PER_KMH[gear - 1];
        if (inGear > (phase === "accel" ? 2900 : 2600) && gear < 6) shift(t, gear + 1);
        else if (inGear < 1250 && gear > 1) shift(t, gear - 1);
        engineRpm = Math.max(IDLE_RPM + 300, inGear) * (1 + rand(-0.008, 0.008));
      }
    }
    const rpm = clamp(engineRpm, 0, 6500);
    const coolant = Math.min(95, 35 + t * 1.2) + rand(-0.5, 0.5);
    const baseThrottle = clutch ? 0 : { accel: 45, cruise: 18, decel: 0, stop: 0 }[phase];
    const throttle = clamp(baseThrottle + rand(-3, 3), 0, 100);
    // The UI-only mock knows the true gear, so it skips the estimator.
    const gearInfo: GearInfo = {
      gear: clutch ? null : gear === 0 ? "N" : String(gear),
      source: "estimated",
      learning: false,
      gears_learned: 6,
      ratios: GEAR_RPM_PER_KMH,
      ratio: speed > 3 ? rpm / speed : null,
      ecu_supported: false,
    };
    const maf = Math.max(1, 2 + throttle * 0.25 + rpm / 900 + rand(-0.4, 0.4));
    const o2 = clamp(0.45 + 0.35 * Math.sin(t / 1.3), 0.1, 0.9);

    const values: Record<FieldName, number | null> = {
      rpm: round(rpm, 0),
      speed_kmh: round(speed, 0),
      coolant_c: round(coolant, 1),
      maf_g_s: round(maf, 2),
      throttle_pct: round(throttle, 1),
      o2_v: round(o2, 3),
    };
    const age_ms = {} as Record<FieldName, number | null>;
    const supported = {} as Record<FieldName, boolean | null>;
    const stale = {} as Record<FieldName, boolean>;
    for (const f of FIELDS) {
      age_ms[f] = 0;
      supported[f] = true;
      stale[f] = false;
    }

    // Alternate 20 s with no codes / 20 s with two, so both panel states show.
    const showCodes = Math.floor(t / 20) % 2 === 1;

    seq = (seq + 1) % 0xffffffff;
    const env: Envelope = {
      type: "telemetry_update",
      v: 1,
      mode: "mock",
      serial_connected: true,
      stm_link: "fresh",
      last_frame_age_ms: 0,
      received_at: new Date().toISOString(),
      source_session: 1,
      errors: { parse: 0, oversize: 0, decode: 0, seq_gaps: 0 },
      frame: {
        type: "telemetry",
        v: 1,
        seq,
        uptime_ms: Math.floor(performance.now() - t0),
        values,
        age_ms,
        supported,
        stale,
      },
      dtc: {
        status: "ok",
        codes: showCodes ? ["P0301", "P0420"] : [],
        age_ms: 0,
        stale: false,
      },
      // Laps are recorded by the backend; the UI-only mock can't record them.
      lap: { active: false, id: null, started_at: null, elapsed_ms: null, distance_km: null },
      gear: gearInfo,
      vehicle: MOCK_VEHICLE,
    };
    onEnvelope(env);
  };

  tick();
  const id = window.setInterval(tick, 100); // 10 Hz
  return () => window.clearInterval(id);
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}
function rand(lo: number, hi: number) {
  return lo + Math.random() * (hi - lo);
}
function round(v: number, d: number) {
  const p = Math.pow(10, d);
  return Math.round(v * p) / p;
}
