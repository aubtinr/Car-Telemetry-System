"""Gear indicator: reported by the ECU when it can, otherwise estimated.

Most cars do not report the current gear over standard OBD-II (PID A4 exists but
is rarely supported), so this estimates it from RPM and speed. In any one gear,
engine RPM divided by road speed is a fixed number set by that gear's ratio, the
final drive and the tire size. The estimator learns those numbers by itself:

  1. While driving steadily (ratio steady for ~0.5 s, above walking pace), the
     current RPM/speed ratio is a sample of "some gear".
  2. Samples are clustered; a cluster seen for long enough becomes a confirmed
     gear. Confirmed gears are numbered by ratio, highest ratio = 1st.
  3. The live ratio is matched against the confirmed gears.

It works for manuals and automatics, with known limits:
  * It needs a few minutes of normal driving per car before every gear shows.
    A gear never used yet is not known, so if 1st has never been held steadily,
    2nd is labelled "1" until 1st is learned. Learned gears are saved per VIN.
  * N is shown when stopped, and when rolling with the engine near idle while
    the ratio matches no gear (neutral or clutch pressed). It cannot tell N
    from clutch-in, P from N, or an automatic sitting in D at a light.
  * Reverse reads like a low forward gear (OBD speed has no direction).
  * Automatics with an unlocked torque converter slip, so the ratio wanders;
    the steadiness filter skips those moments and the display holds the last gear.
"""
from __future__ import annotations

import json
import os
import threading
import time
from collections import deque
from typing import Optional

MIN_SPEED_KMH = 8.0      # below this the ratio is too noisy to use
STOPPED_KMH = 3.0
ENGINE_OFF_RPM = 300.0
IDLE_RPM = 1250.0        # rolling with rpm below this and no gear match => N / clutch
WINDOW = 8               # samples (~0.4-0.8 s at 10-20 Hz) that must agree to learn
STEADY_TOL = 0.03        # max spread within the window, as a fraction of its mean
MATCH_TOL = 0.08         # live ratio within this of a gear => that gear
# OBD speed is whole km/h, so at low speed the ratio itself is off by up to
# 0.5/speed. Both tolerances widen by that much (e.g. +5 % at 10 km/h).
MERGE_TOL = 0.06         # two clusters closer than this are the same gear
CONFIRM_SAMPLES = 25     # steady samples before a cluster counts as a gear
MAX_CLUSTERS = 14
WEIGHT_CAP = 400         # caps a cluster's inertia so it keeps adapting
SKIPPED_GEAR_STEP = 2.15 # adjacent learned ratios further apart than this => a gear between
SWITCH_SAMPLES = 3       # a new gear must hold this many samples before it shows
HOLD_S = 1.0             # keep showing the last gear this long when nothing matches
REPORTED_FRESH_S = 2.0
SAVE_EVERY_S = 30.0


class GearEstimator:
    def __init__(self, store_path: str) -> None:
        self._path = store_path
        self._lock = threading.Lock()
        self._profile = "default"
        self._clusters: list[list[float]] = []  # [ratio, weight]
        self._window: deque[tuple[float, float]] = deque(maxlen=WINDOW)  # (ratio, speed)
        self._shown: Optional[str] = None
        self._candidate: Optional[str] = None
        self._candidate_n = 0
        self._last_match_mono = 0.0
        self._ratio: Optional[float] = None
        self._reported: Optional[str] = None
        self._reported_mono: Optional[float] = None
        self._ever_reported = False
        self._engine_off = True
        self._dirty = False
        self._last_save = time.monotonic()
        self._load(self._profile)

    # ---- profiles (one set of learned gears per car) ---------------------

    def set_profile(self, key: str) -> None:
        """Switch to the learned gears of another car (keyed by VIN)."""
        with self._lock:
            if key == self._profile:
                return
            self._save_locked()
            self._profile = key
            self._clusters = []
            self._window.clear()
            self._shown = None
            self._load(key)

    def reset(self) -> None:
        """Forget the learned gears of the current car."""
        with self._lock:
            self._clusters = []
            self._window.clear()
            self._shown = None
            self._dirty = True
            self._save_locked()

    def _read_store(self) -> dict:
        try:
            with open(self._path, encoding="utf-8") as fh:
                data = json.load(fh)
            return data if isinstance(data, dict) else {}
        except (OSError, ValueError):
            return {}

    def _load(self, key: str) -> None:
        entry = self._read_store().get(key, {})
        clusters = entry.get("clusters", []) if isinstance(entry, dict) else []
        self._clusters = [
            [float(r), float(w)]
            for r, w in (c for c in clusters if isinstance(c, list) and len(c) == 2)
            if r > 0 and w > 0
        ]

    def _save_locked(self) -> None:
        if not self._dirty:
            return
        data = self._read_store()
        data[self._profile] = {"clusters": [[round(r, 3), round(w, 1)] for r, w in self._clusters]}
        try:
            os.makedirs(os.path.dirname(self._path), exist_ok=True)
            tmp = self._path + ".tmp"
            with open(tmp, "w", encoding="utf-8") as fh:
                json.dump(data, fh)
            os.replace(tmp, self._path)
            self._dirty = False
        except OSError:
            pass  # read-only disk etc.: keep learning in memory
        self._last_save = time.monotonic()

    def save(self) -> None:
        with self._lock:
            self._save_locked()

    # ---- inputs ------------------------------------------------------------

    def report(self, gear: Optional[str]) -> None:
        """Gear sent by the ECU (PID A4) this frame."""
        if gear is None:
            return
        with self._lock:
            self._reported = gear
            self._reported_mono = time.monotonic()
            self._ever_reported = True

    def update(self, rpm: Optional[float], speed_kmh: Optional[float]) -> None:
        """Feed one fresh RPM + speed pair (both from the same frame)."""
        if rpm is None or speed_kmh is None:
            return
        now = time.monotonic()
        with self._lock:
            self._step(rpm, speed_kmh, now)
            if self._dirty and now - self._last_save > SAVE_EVERY_S:
                self._save_locked()

    def _step(self, rpm: float, speed: float, now: float) -> None:
        self._engine_off = rpm < ENGINE_OFF_RPM
        if self._engine_off:
            self._window.clear()
            self._ratio = None
            self._set_shown(None, now, force=True)
            return
        if speed < STOPPED_KMH:
            self._window.clear()
            self._ratio = None
            self._set_shown("N", now, force=True)
            return

        ratio = rpm / speed
        self._window.append((ratio, speed))
        if speed < MIN_SPEED_KMH:
            # Crawling: too noisy to learn or match; holding the clutch / creeping.
            self._ratio = None
            self._propose(None, now)
            return

        recent = [r for r, _ in list(self._window)[-3:]]
        live = sum(recent) / len(recent)
        self._ratio = live

        if len(self._window) == WINDOW:
            ratios = [r for r, _ in self._window]
            slowest = min(v for _, v in self._window)
            mean = sum(ratios) / WINDOW
            if (max(ratios) - min(ratios)) / mean <= STEADY_TOL + 1.0 / slowest:
                self._learn(mean)

        gear = self._match(live, MATCH_TOL + 0.5 / speed)
        if gear is None and rpm < IDLE_RPM:
            gear = "N"  # rolling at idle with no gear engaged (or clutch in)
        self._propose(gear, now)

    def _propose(self, gear: Optional[str], now: float) -> None:
        if gear is None:
            # Mid-shift or slipping: hold the last gear briefly, then show nothing.
            if self._shown is not None and now - self._last_match_mono > HOLD_S:
                self._shown = None
            self._candidate, self._candidate_n = None, 0
            return
        self._last_match_mono = now
        self._set_shown(gear, now)

    def _set_shown(self, gear: Optional[str], now: float, force: bool = False) -> None:
        if force or self._shown is None or gear == self._shown:
            self._shown = gear
            self._candidate, self._candidate_n = None, 0
            self._last_match_mono = now
            return
        if gear == self._candidate:
            self._candidate_n += 1
        else:
            self._candidate, self._candidate_n = gear, 1
        if self._candidate_n >= SWITCH_SAMPLES:
            self._shown = gear
            self._candidate, self._candidate_n = None, 0

    # ---- learning ----------------------------------------------------------

    def _learn(self, ratio: float) -> None:
        best = None
        for c in self._clusters:
            if abs(c[0] - ratio) / c[0] <= MATCH_TOL and (best is None or abs(c[0] - ratio) < abs(best[0] - ratio)):
                best = c
        if best is None:
            if len(self._clusters) >= MAX_CLUSTERS:
                # Drop the least-seen cluster to make room (noise, not a gear).
                self._clusters.remove(min(self._clusters, key=lambda c: c[1]))
            self._clusters.append([ratio, 1.0])
        else:
            w = min(best[1], WEIGHT_CAP)
            best[0] = (best[0] * w + ratio) / (w + 1)
            best[1] += 1
        self._merge()
        self._dirty = True

    def _merge(self) -> None:
        self._clusters.sort(key=lambda c: -c[0])
        merged: list[list[float]] = []
        for c in self._clusters:
            if merged and abs(merged[-1][0] - c[0]) / merged[-1][0] <= MERGE_TOL:
                m = merged[-1]
                total = m[1] + c[1]
                m[0] = (m[0] * m[1] + c[0] * c[1]) / total
                m[1] = total
            else:
                merged.append(c)
        self._clusters = merged

    def _gears(self) -> list[tuple[str, float]]:
        """Confirmed gears as (label, ratio), 1st first."""
        confirmed = sorted((c[0] for c in self._clusters if c[1] >= CONFIRM_SAMPLES), reverse=True)
        out: list[tuple[str, float]] = []
        n = 0
        prev = None
        for r in confirmed:
            n += 2 if prev is not None and prev / r > SKIPPED_GEAR_STEP else 1
            out.append((str(n), r))
            prev = r
        return out

    def _match(self, ratio: float, tol: float) -> Optional[str]:
        best = None
        for label, r in self._gears():
            err = abs(r - ratio) / r
            if err <= tol and (best is None or err < best[1]):
                best = (label, err)
        return best[0] if best else None

    # ---- output --------------------------------------------------------------

    def snapshot(self) -> dict:
        now = time.monotonic()
        with self._lock:
            gears = self._gears()
            reported_fresh = (
                self._reported_mono is not None and now - self._reported_mono <= REPORTED_FRESH_S
            )
            if reported_fresh:
                gear, source = self._reported, "ecu"
            else:
                gear = self._shown
                # "none" = nothing to estimate from (engine off / no data yet);
                # "estimated" with gear None = between gears or not learned yet.
                source = "none" if self._engine_off else "estimated"
            return {
                "gear": gear,
                "source": source,  # ecu | estimated | none (engine off / no data)
                "learning": source != "ecu" and len(gears) < 3,
                "gears_learned": len(gears),
                "ratios": [round(r, 2) for _, r in gears],
                "ratio": round(self._ratio, 2) if self._ratio is not None else None,
                "ecu_supported": self._ever_reported,
            }
