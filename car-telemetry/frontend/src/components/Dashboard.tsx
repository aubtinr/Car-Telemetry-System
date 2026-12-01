// Top-level layout: status bar, banners, then the chosen dashboard view.
// The classic view (below) is two large gauges (Speed + RPM), four tiles,
// trouble codes, and the 60 s trend, arranged for landscape (two columns) or
// portrait (one column). Also owns the menu and the "lap saved" notice.

import { useEffect, useState } from "react";
import { useTelemetry } from "../transport/useTelemetry";
import { useSettings } from "../lib/settings";
import { StatusBar } from "./StatusBar";
import { Gauge } from "./Gauge";
import { MetricTile } from "./MetricTile";
import { TrendChart } from "./TrendChart";
import { DtcPanel } from "./DtcPanel";
import { Menu } from "./Menu";
import { RaceView } from "./views/RaceView";
import { AnalogView } from "./views/AnalogView";
import { HudView } from "./views/HudView";
import { BarsView } from "./views/BarsView";
import { OrbitView } from "./views/OrbitView";
import { TougeView } from "./views/TougeView";
import { LcdView } from "./views/LcdView";
import { PodsView } from "./views/PodsView";
import { HoloView } from "./views/HoloView";
import { Holo3DView } from "./views/Holo3DView";
import { CodesSheet } from "./CodesSheet";
import { explainCode } from "../lib/dtc";
import { fieldLabel, fmtDistance } from "../lib/units";
import { fmtDuration } from "../lib/lapsApi";
import type { FieldName, LapRecord } from "../types/telemetry";

const TILE_FIELDS: FieldName[] = ["coolant_c", "throttle_pct", "maf_g_s", "o2_v"];
const SAVED_NOTICE_MS = 10_000;

export function Dashboard() {
  const t = useTelemetry();
  const { units: system, orientation, view, explainCodes } = useSettings();
  const [codesOpen, setCodesOpen] = useState(false);
  const [trendField, setTrendField] = useState<FieldName>("speed_kmh");
  const [menu, setMenu] = useState<{ open: boolean; lapId: number | null }>({
    open: false,
    lapId: null,
  });
  const [savedLap, setSavedLap] = useState<LapRecord | null>(null);
  const [lapsVersion, setLapsVersion] = useState(0);

  useEffect(() => {
    if (!savedLap) return;
    const id = window.setTimeout(() => setSavedLap(null), SAVED_NOTICE_MS);
    return () => window.clearTimeout(id);
  }, [savedLap]);

  const disconnected = t.link === "disconnected";
  const codes = t.dtc.status === "ok" ? t.dtc.codes : [];

  return (
    <div className="app">
      <StatusBar
        system={system}
        onMenu={() => setMenu({ open: true, lapId: null })}
        onLapStopped={(lap) => {
          setSavedLap(lap);
          setLapsVersion((v) => v + 1);
        }}
      />

      {disconnected && (
        <div className="banner">
          No live vehicle data — {t.wsStatus !== "open" ? "backend/WebSocket unreachable" : "STM link down"}.
          Readings below are not current.
        </div>
      )}

      {codes.length > 0 && (
        <div className="banner warn">
          <span>
            Check engine — {codes.length} trouble code{codes.length === 1 ? "" : "s"}:{" "}
            {explainCodes
              ? codes.map((c) => `${c} (${explainCode(c).title})`).join(", ")
              : codes.join(", ")}
          </span>
          <button className="banner-btn" onClick={() => setCodesOpen(true)}>
            What does this mean?
          </button>
        </div>
      )}

      {savedLap && (
        <div className="banner ok">
          <span>
            Lap {savedLap.id} saved ·{" "}
            {fmtDuration(savedLap.duration_s === null ? null : savedLap.duration_s * 1000)} ·{" "}
            {fmtDistance(savedLap.summary?.distance_km ?? null, system)}
          </span>
          <button
            className="banner-btn"
            onClick={() => {
              setMenu({ open: true, lapId: savedLap.id });
              setSavedLap(null);
            }}
          >
            View
          </button>
        </div>
      )}

      {view === "holo" && <HoloView system={system} onCodes={() => setCodesOpen(true)} />}
      {view === "holo3d" && <Holo3DView system={system} onCodes={() => setCodesOpen(true)} />}
      {view === "race" && <RaceView system={system} />}
      {view === "touge" && <TougeView system={system} />}
      {view === "lcd" && <LcdView system={system} />}
      {view === "pods" && <PodsView system={system} />}
      {view === "analog" && <AnalogView system={system} />}
      {view === "hud" && <HudView system={system} />}
      {view === "bars" && <BarsView system={system} />}
      {view === "orbit" && <OrbitView system={system} />}

      {view === "classic" && (
        <main className={`dash ${orientation}`}>
          <div className="dash-primary">
            <section className="gauges">
              <div className="gauge-cell">
                <div className="gauge-title">{fieldLabel("speed_kmh")}</div>
                <Gauge field="speed_kmh" state={t.fields.speed_kmh} system={system} />
              </div>
              <div className="gauge-cell">
                <div className="gauge-title">{fieldLabel("rpm")}</div>
                <Gauge field="rpm" state={t.fields.rpm} system={system} />
              </div>
            </section>

            <section className="tiles">
              {TILE_FIELDS.map((f) => (
                <MetricTile key={f} field={f} state={t.fields[f]} system={system} />
              ))}
            </section>
          </div>

          <div className="dash-secondary">
            <DtcPanel dtc={t.dtc} onExplain={() => setCodesOpen(true)} />
            <TrendChart field={trendField} system={system} onFieldChange={setTrendField} />
          </div>
        </main>
      )}

      {codesOpen && <CodesSheet dtc={t.dtc} onClose={() => setCodesOpen(false)} />}

      {menu.open && (
        <Menu
          lapId={menu.lapId}
          lapsVersion={lapsVersion}
          onSelectLap={(id) => setMenu({ open: true, lapId: id })}
          onClose={() => setMenu({ open: false, lapId: null })}
        />
      )}
    </div>
  );
}
