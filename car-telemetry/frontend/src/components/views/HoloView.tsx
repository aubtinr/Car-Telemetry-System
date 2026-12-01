// Holo view: a futuristic dash built around a hologram outline of a generic car
// (shape from the VIN lookup, or picked in the menu). Speed on the left, the
// current gear on the right, a segmented RPM bar on top, and leader-line
// callouts from the engine, intake, cabin and exhaust to the matching sensors.

import { useTelemetry } from "../../transport/useTelemetry";
import { useSettings } from "../../lib/settings";
import { FIELD_META, fmtDistance, type UnitSystem } from "../../lib/units";
import { fmtDuration } from "../../lib/lapsApi";
import type { FieldName } from "../../types/telemetry";
import { GearIndicator } from "../GearIndicator";
import { CarFigure, type Callout } from "./CarFigure";
import { resolveBody, vehicleName } from "./carShapes";
import { read, type Reading } from "./read";

const RPM_SEGMENTS = 40;

const toneOf = (r: Reading): Callout["tone"] =>
  r.status === "fresh" ? (r.inWarn ? "warn" : "ok") : "muted";

export function HoloView({ system, onCodes }: { system: UnitSystem; onCodes: () => void }) {
  const t = useTelemetry();
  const { carBody, orientation } = useSettings();
  const body = resolveBody(carBody, t.vehicle);
  const speed = read("speed_kmh", t.fields.speed_kmh, system);
  const rpm = read("rpm", t.fields.rpm, system);
  const throttle = read("throttle_pct", t.fields.throttle_pct, system);

  const callout = (at: Callout["at"], field: FieldName, label: string): Callout => {
    const r = read(field, t.fields[field], system);
    const live = r.status !== "unsupported" && r.status !== "nodata";
    return { at, label, value: r.text, unit: live ? r.unit : r.note, tone: toneOf(r) };
  };
  const coolant = read("coolant_c", t.fields.coolant_c, system);

  return (
    <main className={`holo ${orientation}`}>
      <header className="holo-top">
        <div className="holo-vehicle">
          <span className="holo-vehicle-name">{vehicleName(t.vehicle)}</span>
          <span className="holo-vehicle-sub">
            {t.vehicle?.vin ? `VIN …${t.vehicle.vin.slice(-6)}` : "waiting for VIN"}
            {t.vehicle?.engine ? ` · ${t.vehicle.engine}` : ""}
          </span>
        </div>
        <HoloCodesChip onCodes={onCodes} />
      </header>

      <RpmBar reading={rpm} />

      <div className="holo-mid">
        <section className={`holo-speed ${speed.status}`}>
          <span className="holo-k">SPEED</span>
          <span className="holo-speed-num">{speed.text}</span>
          <span className="holo-speed-unit">{speed.note}</span>
          <div className="holo-throttle" aria-label={`Throttle ${throttle.text}`}>
            <span className="holo-k">THR</span>
            <div className="holo-throttle-track">
              <div className="holo-throttle-fill" style={{ width: `${(throttle.fraction ?? 0) * 100}%` }} />
            </div>
          </div>
        </section>

        <section className="holo-car">
          <CarFigure
            body={body}
            speedKmh={speed.status === "fresh" ? t.fields.speed_kmh.value : 0}
            engineTone={toneOf(coolant)}
            callouts={[
              callout("engine", "coolant_c", "COOLANT"),
              callout("cabin", "throttle_pct", "THROTTLE"),
              callout("intake", "maf_g_s", "AIRFLOW"),
              callout("exhaust", "o2_v", "O₂ SENSOR"),
            ]}
          />
        </section>

        <section className="holo-gear">
          <GearIndicator gear={t.gear} size="lg" />
        </section>
      </div>

      <HoloFoot system={system} />
    </main>
  );
}

export function RpmBar({ reading }: { reading: Reading }) {
  const on = Math.round((reading.fraction ?? 0) * RPM_SEGMENTS);
  const red = Math.floor((FIELD_META.rpm.warnFraction ?? 1) * RPM_SEGMENTS);
  return (
    <div className={`holo-rpm ${reading.status}`}>
      <div className="holo-rpm-segs">
        {Array.from({ length: RPM_SEGMENTS }, (_, i) => (
          <span key={i} className={`hseg${i < on ? " on" : ""}${i >= red ? " red" : ""}`} />
        ))}
      </div>
      <div className="holo-rpm-read">
        <span className={`holo-rpm-num${reading.inWarn ? " hot" : ""}`}>{reading.text}</span>
        <span className="holo-k">{reading.status === "fresh" ? "RPM" : reading.note}</span>
      </div>
    </div>
  );
}

export function HoloCodesChip({ onCodes }: { onCodes: () => void }) {
  const t = useTelemetry();
  const n = t.dtc.status === "ok" ? t.dtc.codes.length : 0;
  return (
    <button className={`holo-chip${n ? " bad" : ""}`} onClick={onCodes}>
      {n ? `CHECK ENGINE · ${n}` : t.dtc.status === "ok" ? "NO CODES" : "CODES —"}
    </button>
  );
}

export function HoloFoot({ system }: { system: UnitSystem }) {
  const t = useTelemetry();
  const link = t.link === "fresh" ? "LIVE" : t.link === "stale" ? "STALE" : "NO LINK";
  return (
    <footer className="holo-foot">
      <span className={`holo-link ${t.link}`}>● {link}</span>
      <span className={`holo-lap${t.lap.active ? " on" : ""}`}>
        LAP {t.lap.active ? fmtDuration(t.lap.elapsedMs) : "--:--.-"}
        {t.lap.active && ` · ${fmtDistance(t.lap.distanceKm, system)}`}
      </span>
    </footer>
  );
}
