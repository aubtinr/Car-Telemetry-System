# Car Telemetry — STM32 → Pi → React

Reads OBD-II telemetry that a NUCLEO-F446RE forwards over USB serial, decodes it on
the Raspberry Pi, and shows it on a React gauge dashboard. Built to the handoff spec,
with one agreed change: **the STM32 sends raw, untranslated OBD-II values and the Pi
applies the standard OBD-II formulas** (see `docs/raw-frame-contract.md`).

```
STM32 (raw OBD bytes over USART2→ST-LINK USB)
        │  newline-delimited JSON, 115200 8N1
        ▼
Python backend  (serial reader → OBD decode → freshness/state → WebSocket)
        │  /ws/telemetry  (+ /api/health, /api/latest)
        ▼
React dashboard (Speed + RPM gauges, 4 tiles, unit toggle, 60s trend)
```

## What works today

- **Runs with no hardware.** Mock mode synthesizes *raw* STM frames and pushes them
  through the real decoder + state machine, so the whole stack runs on a laptop.
- Decode layer for the six PIDs (rpm, speed, coolant, MAF, throttle, O₂ B1S1).
- Stored trouble codes (Mode 03) checked every 5 s, shown in an always-visible
  panel ("No codes" / the code list / "No response from ECU") plus an alert banner.
- Freshness tracking: per-field age, stale flags (2 s default / 5 s coolant), STM
  link fresh/stale/disconnected, sequence-gap and STM-reboot detection, error counters.
- Robust serial framing: split/combined reads, oversized-line recovery, bad-JSON
  recovery, auto-reconnect on unplug (~1 Hz).
- UI: large Speed + RPM gauges, coolant/throttle/MAF/O₂ tiles, a selectable 60 s
  trend line, explicit connection indicators, and a visible MOCK badge that never
  silently replaces live data.
- Lap recording: **Start lap / Stop lap** in the top bar. Every frame in between is
  saved to SQLite on the Pi (`backend/data/laps.sqlite3`) with a summary (duration,
  distance, per-metric min/avg/max, trouble codes seen). Saved laps are under
  **Menu → Saved laps**, each with a full-lap chart. A lap cut off by a crash or
  power loss is closed and marked "recovered" on the next start (≤ ~1 s lost).
- Menu: layout (Auto / Landscape / Portrait), color theme (Midnight, Daylight,
  Ember, Track, Night), and units, remembered per browser.
- **Holo** view: futuristic dash around a glowing outline of a generic car (sedan,
  hatch, coupe, SUV, pickup or van, picked from the VIN or in the menu), with live
  callouts from the engine / intake / cabin / exhaust, speed, RPM bar and gear.
- **Holo 3D** view: the car as a 3D model on a turntable (drag to rotate) with the
  same HUD. Upload a `.glb` of your exact car in **Menu → Vehicle & 3D model**;
  until then a built-in 3D car in the matching body style is shown.
- **Gear indicator** (Holo views, Race, HUD): `N`, `1`…`6`… Read from the car when
  it supports PID A4 (rare); otherwise *estimated* from RPM ÷ speed, learned per
  car while you drive. Works on manuals and automatics. See "Gear indicator" below.
- **Trouble codes in plain English**: ~480 standard codes with what they mean and
  how urgent they are; tap the check-engine banner (any view) for details, look up
  any code in the menu. Unknown/brand-specific codes still get a decoded summary.
- **Vehicle**: the STM reads the VIN; the Pi shows make + year offline and the
  model / trim / body style via the free NHTSA lookup when online.

## Quick start (laptop, no hardware)

Two terminals.

**Backend (mock mode is the default):**
```bash
cd backend
python3 -m pip install -r requirements.txt       # first time
python3 run.py                                    # serves on http://localhost:8000
```

**Frontend (dev server with hot reload, proxies to the backend):**
```bash
cd frontend
npm install                                       # first time
npm run dev                                        # http://localhost:5173
```

Open **http://localhost:5173**. You'll see a live mock drive.

- Want to see the failure states? Start the backend with
  `TELEM_MOCK_SCENARIO=cycle python3 run.py` — it rotates through normal → stale
  coolant → unsupported O₂ → unplugged → reconnect every 8 s (trouble codes
  appear during stale coolant / unsupported O₂).
- Want the UI with *no backend at all*? Open **http://localhost:5173/?mock=1**
  (client-side mock; labeled "UI MOCK").

## Single-origin / production build

Build the UI and let the backend serve it (this is how it runs on the Pi, and what
Chromium kiosk points at):

```bash
./scripts/build_frontend.sh      # builds frontend/ and copies dist → backend/static
cd backend && python3 run.py     # now http://localhost:8000 serves the UI + API + WS
```

## Updating an existing Pi install

The 3D view adds one frontend dependency (`three`), so after pulling these
changes run `npm install` once before building:

```bash
cd frontend && npm install && cd ..
./scripts/build_frontend.sh
```

Then reflash the STM32 with the updated `obd2_stm32_starter/main.c` (adds the
VIN and gear requests). The dashboard still works with the old firmware: there
is just no VIN / car name, and the gear is always estimated.

## Gear indicator

Standard OBD-II rarely reports the gear, so the Pi estimates it (`backend/app/gear.py`):
in any gear, RPM ÷ speed is a fixed number. While you drive steadily the Pi
learns those numbers, numbers them by ratio (highest = 1st) and matches the live
ratio against them. Learned gears are saved per VIN in `backend/data/gears.json`.

- **Needs a few minutes of normal driving per car** before every gear appears. A
  gear never held steadily yet is unknown, so if 1st hasn't been learned, 2nd shows
  as "1" for a while. **Menu → Vehicle → Re-learn gears** starts over.
- **N** shows when stopped, or rolling at idle with no gear matching (neutral /
  clutch in). It can't tell N from clutch-in, P from N, or an automatic waiting in
  D at a light. Reverse reads like a low gear (OBD speed has no direction).
- **–** shows between gears (mid-shift, torque-converter slip) and while learning.
- If the car answers PID A4, its own gear is shown instead ("from car"). That
  decoding follows the published PID table and hasn't been checked on a car that
  supports it yet.

## 3D car models

The Holo 3D view loads `GET /api/vehicle/model`: this car's file
(`backend/data/models/<VIN>.glb`) or, failing that, `default.glb`. Upload from
**Menu → Vehicle & 3D model** (from the Pi's touchscreen or any phone/laptop on
the same network at `http://<pi>:8000`), or copy the file there yourself.

- Binary glTF (`.glb`) only, up to 64 MB. Draco-compressed models aren't supported.
- Many free/paid car models exist (Sketchfab etc.); check the license. Keep it
  under ~100k triangles for a smooth frame rate on the Pi.
- If it faces the wrong way, use the 0° / 90° / 180° / 270° buttons in the menu.

## Running against real hardware

1. Wire the NUCLEO to the Pi per the handoff (USB A→Mini-B to the ST-LINK CN1).
2. Find the port: `ls /dev/serial/by-id/` (preferred) or expect `/dev/ttyACM0`.
3. Make sure your user is in the `dialout` group and no other serial monitor is open.
4. Start the backend in live mode:
   ```bash
   cd backend
   TELEM_MOCK=0 TELEM_SERIAL_PORT=/dev/serial/by-id/usb-STMicro...-if00 python3 run.py
   ```
   (or copy `backend/.env.example` to `.env` and edit it).

The firmware must emit the raw frame in `docs/raw-frame-contract.md`. Confirm that
contract with the firmware author; if the real byte layout differs, the only file to
change is `backend/app/obd.py`.

## Configuration (env vars)

| Var | Default | Meaning |
|-----|---------|---------|
| `TELEM_MOCK` | `1` | `1` = synthetic raw frames, `0` = open the real serial port |
| `TELEM_MOCK_SCENARIO` | `drive` | `drive` (calm demo) or `cycle` (rotate test states) |
| `TELEM_SERIAL_PORT` | `/dev/ttyACM0` | Serial device (live mode) |
| `TELEM_SERIAL_BAUD` | `115200` | Baud (8N1) |
| `TELEM_PORT` | `8000` | HTTP/WS port |
| `TELEM_STM_LINK_TIMEOUT_MS` | `2000` | No valid frame for this long → link stale |
| `TELEM_STALE_DEFAULT_MS` | `2000` | Per-field stale threshold (coolant uses 5000) |
| `TELEM_DTC_STALE_MS` | `15000` | Trouble-code check older than this → shown as stale |
| `TELEM_LAP_DB` | `backend/data/laps.sqlite3` | Where recorded laps are stored |
| `TELEM_DATA_DIR` | `backend/data` | Learned gears, cached VIN lookups, 3D models |
| `TELEM_VIN_LOOKUP` | `1` | `1` = look the VIN up online (NHTSA, VIN only, once per car); `0` = offline |

## Layout

```
backend/   FastAPI + serial reader + OBD decode + state machine (+ mock)
  app/obd.py       ← the raw→units translation (revisit with firmware author)
  app/state.py     ← freshness, support, seq/reboot tracking, envelope assembly
  app/laps.py      ← lap recording + summaries (SQLite)
  app/gear.py      ← gear: ECU-reported or estimated from rpm/speed (learned per VIN)
  app/vehicle.py   ← VIN → make/model/year/body, 3D model files
  app/serial_reader.py / mock.py / server.py / config.py
frontend/  React + TypeScript + Vite
  src/transport/   ← WebSocket client (+ client mock), aging, history
  src/components/  ← Gauge, MetricTile, StatusBar, TrendChart, Dashboard
  src/components/views/  ← dashboard styles, incl. HoloView, Holo3DView (+ car3d.ts)
  src/lib/dtc.ts   ← plain-English trouble-code dictionary
docs/      raw-frame-contract.md (STM→Pi schema)
deploy/    systemd unit + Chromium kiosk notes (for the Pi)
scripts/   build_frontend.sh
```

## Deferred to later (by design)

Final gauge styling, CSV export, and car-power integration. (Start-on-boot is set
up by `deploy/install_autostart.sh`; see `deploy/kiosk.md`.) The current look is a clean,
functional placeholder.
