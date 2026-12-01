// Slide-over menu: dashboard view, display settings (layout, theme, units) and saved laps.
// Selecting a lap swaps the menu body for that lap's detail view.

import { useEffect, useRef, useState } from "react";
import { CAR_BODIES, CAR_COLORS, THEMES, VIEWS, useSettings, type LayoutMode } from "../lib/settings";
import { useTelemetry } from "../transport/useTelemetry";
import { DICTIONARY_SIZE, searchCodes } from "../lib/dtc";
import { deleteModel, resetGears, uploadModel } from "../lib/vehicleApi";
import { CodeCard } from "./CodesSheet";
import { vehicleName } from "./views/carShapes";
import { fmtDistance, toDisplay, type UnitSystem } from "../lib/units";
import { fmtDate, fmtDuration, listLaps } from "../lib/lapsApi";
import type { LapRecord } from "../types/telemetry";
import { LapDetailView } from "./LapDetail";

interface Props {
  lapId: number | null;
  lapsVersion: number; // bumped when a lap is saved, so the list refetches
  onSelectLap: (id: number | null) => void;
  onClose: () => void;
}

const LAYOUTS: { id: LayoutMode; label: string }[] = [
  { id: "auto", label: "Auto" },
  { id: "landscape", label: "Landscape" },
  { id: "portrait", label: "Portrait" },
];

export function Menu({ lapId, lapsVersion, onSelectLap, onClose }: Props) {
  const s = useSettings();

  return (
    <div className="menu-backdrop" onClick={onClose}>
      <aside
        className="menu"
        role="dialog"
        aria-label="Menu"
        onClick={(e) => e.stopPropagation()}
      >
        {lapId !== null ? (
          <LapDetailView
            id={lapId}
            system={s.units}
            onBack={() => onSelectLap(null)}
            onDeleted={() => onSelectLap(null)}
          />
        ) : (
          <>
            <div className="menu-head">
              <h2>Menu</h2>
              <button className="icon-btn" onClick={onClose} aria-label="Close menu">
                ✕
              </button>
            </div>

            <div className="menu-body">
              <ViewPicker />

              <section className="menu-section">
                <h3>Layout</h3>
                <div className="segmented" role="group" aria-label="Layout">
                  {LAYOUTS.map((l) => (
                    <button
                      key={l.id}
                      className={s.layout === l.id ? "active" : ""}
                      onClick={() => s.set({ layout: l.id })}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
                <p className="menu-note">
                  Auto follows the screen's shape (now {s.orientation}).
                </p>
              </section>

              <section className="menu-section">
                <h3>Color theme</h3>
                <div className="theme-grid">
                  {THEMES.map((th) => (
                    <button
                      key={th.id}
                      className={`theme-btn${s.theme === th.id ? " active" : ""}`}
                      onClick={() => s.set({ theme: th.id })}
                    >
                      <span
                        className="theme-swatch"
                        style={{ background: th.swatch[0], borderColor: th.swatch[1] }}
                      >
                        <span style={{ background: th.swatch[1] }} />
                      </span>
                      <span className="theme-text">
                        <span className="theme-label">{th.label}</span>
                        <span className="theme-hint">{th.hint}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </section>

              <section className="menu-section">
                <h3>Units</h3>
                <div className="segmented" role="group" aria-label="Unit system">
                  {(["imperial", "metric"] as UnitSystem[]).map((u) => (
                    <button
                      key={u}
                      className={s.units === u ? "active" : ""}
                      onClick={() => s.set({ units: u })}
                    >
                      {u === "imperial" ? "Imperial" : "Metric"}
                    </button>
                  ))}
                </div>
              </section>

              <CodesSection />

              <VehicleSection />

              <section className="menu-section">
                <h3>Saved laps</h3>
                <LapList version={lapsVersion} system={s.units} onSelect={onSelectLap} />
              </section>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}

// Dashboard style: ‹ › step through the views; the list below jumps straight to one.
function ViewPicker() {
  const s = useSettings();
  const i = Math.max(0, VIEWS.findIndex((v) => v.id === s.view));
  const step = (d: number) => s.set({ view: VIEWS[(i + d + VIEWS.length) % VIEWS.length].id });
  const cur = VIEWS[i];

  return (
    <section className="menu-section">
      <h3>Dashboard view</h3>
      <div className="view-stepper">
        <button className="icon-btn" onClick={() => step(-1)} aria-label="Previous view">
          ‹
        </button>
        <div className="view-current">
          <span className="view-current-label">{cur.label}</span>
          <span className="view-current-hint">
            {cur.hint} · {i + 1}/{VIEWS.length}
          </span>
        </div>
        <button className="icon-btn" onClick={() => step(1)} aria-label="Next view">
          ›
        </button>
      </div>
      <div className="view-chips" role="group" aria-label="Dashboard view">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            className={`view-chip${v.id === s.view ? " active" : ""}`}
            onClick={() => s.set({ view: v.id })}
          >
            {v.label}
          </button>
        ))}
      </div>
      {s.view !== "classic" && (
        <p className="menu-note">Layout (below) applies to the Classic view.</p>
      )}
    </section>
  );
}

function LapList({
  version,
  system,
  onSelect,
}: {
  version: number;
  system: UnitSystem;
  onSelect: (id: number) => void;
}) {
  const [laps, setLaps] = useState<LapRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listLaps()
      .then((l) => !cancelled && setLaps(l))
      .catch(() => !cancelled && setError("Couldn't load laps (is the backend running?)"));
    return () => {
      cancelled = true;
    };
  }, [version]);

  if (error) return <p className="menu-note">{error}</p>;
  if (laps === null) return <p className="menu-note">Loading…</p>;
  if (laps.length === 0)
    return <p className="menu-note">No laps yet. Tap “Start lap” in the top bar to record one.</p>;

  return (
    <ul className="lap-list">
      {laps.map((lap) => {
        const maxSpeed = toDisplay("speed_kmh", lap.summary?.fields.speed_kmh.max ?? null, system);
        return (
          <li key={lap.id}>
            <button className="lap-row" onClick={() => onSelect(lap.id)}>
              <span className="lap-row-main">
                <span className="lap-row-title">
                  Lap {lap.id}
                  {lap.mode === "mock" && <span className="badge warn">MOCK</span>}
                  {lap.summary?.recovered && <span className="badge muted">RECOVERED</span>}
                </span>
                <span className="lap-row-date">{fmtDate(lap.started_at)}</span>
              </span>
              <span className="lap-row-stats">
                <span>{fmtDuration(lap.duration_s === null ? null : lap.duration_s * 1000, false)}</span>
                <span>{fmtDistance(lap.summary?.distance_km ?? null, system)}</span>
                <span>
                  max {maxSpeed.value} {maxSpeed.unit}
                </span>
              </span>
              <span className="lap-row-chevron" aria-hidden>
                ›
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// Trouble codes: plain-English toggle + look up any code.
function CodesSection() {
  const s = useSettings();
  const [q, setQ] = useState("");
  const results = searchCodes(q, 6);

  return (
    <section className="menu-section">
      <h3>Trouble codes</h3>
      <label className="toggle-row">
        <input
          type="checkbox"
          checked={s.explainCodes}
          onChange={(e) => s.set({ explainCodes: e.target.checked })}
        />
        <span>Explain codes in plain English</span>
      </label>
      <input
        className="text-input"
        type="search"
        placeholder={`Look up a code, e.g. P0420 or "misfire" (${DICTIONARY_SIZE} built in)`}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {q.trim() && results.length === 0 && <p className="menu-note">No matching codes.</p>}
      <div className="code-results">
        {results.map((c) => (
          <CodeCard key={c.code} c={c} compact />
        ))}
      </div>
    </section>
  );
}

// Vehicle: what the car says it is, the drawn car's look, its 3D model and gears.
function VehicleSection() {
  const s = useSettings();
  const t = useTelemetry();
  const v = t.vehicle;
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const backend = !t.isMockTransport;

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg(label);
    } catch (e) {
      setMsg(`Failed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const g = t.gear;
  const gearNote =
    g.source === "ecu" || g.ecu_supported
      ? "This car reports its gear directly."
      : g.gears_learned === 0
        ? "Learning: drive normally for a few minutes and gears will appear."
        : `Learned ${g.gears_learned} gear${g.gears_learned === 1 ? "" : "s"} so far (estimated from RPM ÷ speed).`;

  return (
    <section className="menu-section">
      <h3>Vehicle &amp; 3D model</h3>
      <div className="vehicle-card">
        <div className="vehicle-name">{vehicleName(v)}</div>
        <div className="menu-note">
          {v?.vin ? (
            <>
              VIN {v.vin}
              {v.trim ? ` · ${v.trim}` : ""}
              {v.body_class ? ` · ${v.body_class}` : ""}
              {v.engine ? ` · ${v.engine}` : ""}
              {v.transmission ? ` · ${v.transmission}` : ""}
              {!v.model && " · model name needs an internet lookup (see README)"}
            </>
          ) : (
            "The VIN appears once the car answers (ignition on)."
          )}
        </div>
      </div>

      <h4 className="menu-sub">Car shape (Holo views)</h4>
      <div className="view-chips" role="group" aria-label="Car shape">
        {CAR_BODIES.map((b) => (
          <button
            key={b.id}
            className={`view-chip${s.carBody === b.id ? " active" : ""}`}
            onClick={() => s.set({ carBody: b.id })}
          >
            {b.label}
            {b.id === "auto" && v?.body ? ` (${v.body})` : ""}
          </button>
        ))}
      </div>

      <h4 className="menu-sub">Built-in 3D car color</h4>
      <div className="color-row" role="group" aria-label="Car color">
        {CAR_COLORS.map((c) => (
          <button
            key={c}
            className={`color-dot${s.carColor === c ? " active" : ""}`}
            style={{ background: c }}
            onClick={() => s.set({ carColor: c })}
            aria-label={`Color ${c}`}
          />
        ))}
      </div>
      <label className="toggle-row">
        <input type="checkbox" checked={s.carSpin} onChange={(e) => s.set({ carSpin: e.target.checked })} />
        <span>Slowly turn the 3D car (drag to rotate it either way)</span>
      </label>

      <h4 className="menu-sub">Your car's 3D model</h4>
      <p className="menu-note">
        {v?.has_model
          ? "A 3D model is stored and shown in the Holo 3D view."
          : "Upload a .glb file of your car to replace the built-in one in Holo 3D. It's saved for this car's VIN."}
      </p>
      <input
        ref={fileRef}
        type="file"
        accept=".glb,model/gltf-binary"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void run("Model uploaded.", () => uploadModel(f));
        }}
      />
      <div className="btn-row">
        <button className="menu-btn" disabled={busy || !backend} onClick={() => fileRef.current?.click()}>
          {v?.has_model ? "Replace model…" : "Upload .glb…"}
        </button>
        {v?.has_model && (
          <button className="menu-btn" disabled={busy} onClick={() => void run("Model removed.", deleteModel)}>
            Remove
          </button>
        )}
      </div>
      {v?.has_model && (
        <div className="segmented" role="group" aria-label="Model facing">
          {[0, 90, 180, 270].map((deg) => (
            <button key={deg} className={s.modelYaw === deg ? "active" : ""} onClick={() => s.set({ modelYaw: deg })}>
              {deg}°
            </button>
          ))}
        </div>
      )}

      <h4 className="menu-sub">Gear indicator</h4>
      <p className="menu-note">{gearNote}</p>
      {confirmReset ? (
        <div className="btn-row">
          <button
            className="danger-btn"
            onClick={() => {
              setConfirmReset(false);
              void run("Gear learning reset.", resetGears);
            }}
          >
            Forget learned gears
          </button>
          <button className="menu-btn" onClick={() => setConfirmReset(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <button
          className="menu-btn"
          disabled={busy || !backend || g.source === "ecu"}
          onClick={() => setConfirmReset(true)}
        >
          Re-learn gears
        </button>
      )}
      {!backend && <p className="menu-note">Uploads and gear learning need the backend (not ?mock=1).</p>}
      {msg && <p className="menu-note">{msg}</p>}
    </section>
  );
}
