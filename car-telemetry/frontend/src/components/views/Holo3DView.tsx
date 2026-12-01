// Holo 3D view: the car as a 3D model on a glowing turntable, with the gear,
// speed, RPM and sensors as a HUD overlay. Uses the car's own .glb when one has
// been uploaded (Menu → Vehicle & 3D model), otherwise a built-in 3D car in the
// matching body style. Falls back to the 2D outline if WebGL isn't available.

import { useEffect, useRef, useState } from "react";
import { useTelemetry } from "../../transport/useTelemetry";
import { useSettings } from "../../lib/settings";
import type { UnitSystem } from "../../lib/units";
import type { FieldName } from "../../types/telemetry";
import { GearIndicator } from "../GearIndicator";
import { CarFigure } from "./CarFigure";
import { resolveBody, vehicleName } from "./carShapes";
import { HoloCodesChip, HoloFoot, RpmBar } from "./HoloView";
import { read } from "./read";
import type { CarScene } from "./car3d";

const SIDE_FIELDS: FieldName[] = ["coolant_c", "throttle_pct", "maf_g_s", "o2_v"];

export function Holo3DView({ system, onCodes }: { system: UnitSystem; onCodes: () => void }) {
  const t = useTelemetry();
  const s = useSettings();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<CarScene | null>(null);
  const [ready, setReady] = useState(false);
  const [noWebgl, setNoWebgl] = useState(false);
  const [modelError, setModelError] = useState<string | null>(null);

  const body = resolveBody(s.carBody, t.vehicle);
  const speed = read("speed_kmh", t.fields.speed_kmh, system);
  const rpm = read("rpm", t.fields.rpm, system);
  const useGlb = !!t.vehicle?.has_model && !modelError;
  const modelUrl = `/api/vehicle/model?rev=${t.vehicle?.model_rev ?? 0}&vin=${t.vehicle?.vin ?? ""}`;

  // Create the scene once (three.js is fetched on first use).
  useEffect(() => {
    let disposed = false;
    import("./car3d")
      .then(({ CarScene }) => {
        if (disposed || !canvasRef.current) return;
        try {
          const scene = new CarScene(canvasRef.current);
          scene.onError = (msg) => setModelError(msg);
          sceneRef.current = scene;
          setReady(true);
        } catch {
          setNoWebgl(true);
        }
      })
      .catch(() => setNoWebgl(true));
    return () => {
      disposed = true;
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);

  // A new model upload gets a fresh chance to load.
  useEffect(() => setModelError(null), [t.vehicle?.model_rev]);

  // Which car to show.
  useEffect(() => {
    if (!ready || !sceneRef.current) return;
    sceneRef.current.setCar(
      useGlb ? { kind: "glb", url: modelUrl, yaw: s.modelYaw } : { kind: "builtin", body, color: s.carColor },
    );
  }, [ready, useGlb, modelUrl, s.modelYaw, body, s.carColor]);

  // Theme colors come from the CSS variables of the active theme.
  useEffect(() => {
    if (!ready || !sceneRef.current) return;
    const css = getComputedStyle(document.documentElement);
    sceneRef.current.setTheme(css.getPropertyValue("--accent").trim(), css.getPropertyValue("--bg").trim());
  }, [ready, s.theme]);

  useEffect(() => sceneRef.current?.setSpin(s.carSpin), [ready, s.carSpin]);
  sceneRef.current?.setSpeed(speed.status === "fresh" ? (t.fields.speed_kmh.value ?? 0) : 0);

  return (
    <main className={`holo3d ${s.orientation}`}>
      <div className="holo3d-stage">
        {noWebgl ? (
          <div className="holo3d-fallback">
            <CarFigure body={body} speedKmh={t.fields.speed_kmh.value} callouts={[]} engineTone="muted" />
          </div>
        ) : (
          <canvas ref={canvasRef} className="holo3d-canvas" aria-label={`3D model of ${vehicleName(t.vehicle)}`} />
        )}
      </div>

      <div className="holo3d-hud">
        <header className="holo-top">
          <div className="holo-vehicle">
            <span className="holo-vehicle-name">{vehicleName(t.vehicle)}</span>
            <span className="holo-vehicle-sub">
              {useGlb ? "your 3D model" : `built-in ${body}`}
              {noWebgl ? " · 3D not supported here" : ""}
              {modelError ? ` · ${modelError}` : ""}
            </span>
          </div>
          <HoloCodesChip onCodes={onCodes} />
        </header>

        <RpmBar reading={rpm} />

        <div className="holo3d-body">
          <div className="holo3d-left">
            <section className={`holo3d-speed ${speed.status}`}>
              <span className="holo-k">SPEED</span>
              <span className="holo-speed-num">{speed.text}</span>
              <span className="holo-speed-unit">{speed.note}</span>
            </section>
            <GearIndicator gear={t.gear} size="lg" />
          </div>

          <section className="holo3d-sensors">
            {SIDE_FIELDS.map((f) => {
              const r = read(f, t.fields[f], system);
              const live = r.status !== "unsupported" && r.status !== "nodata";
              return (
                <div key={f} className={`holo3d-sensor ${r.status}${r.inWarn ? " hot" : ""}`}>
                  <span className="holo-k">{r.label}</span>
                  <span className="holo3d-sensor-val">
                    {r.text}
                    <small> {live ? r.unit : r.note}</small>
                  </span>
                  <div className="holo3d-sensor-bar">
                    <div style={{ width: `${(r.fraction ?? 0) * 100}%` }} />
                  </div>
                </div>
              );
            })}
          </section>
        </div>

        <HoloFoot system={system} />
      </div>
    </main>
  );
}
