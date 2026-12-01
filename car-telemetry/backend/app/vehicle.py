"""Which car is this? VIN -> make / model / year / body, plus its 3D model file.

The STM32 reads the VIN once (Mode 09 PID 02) and repeats it every ~5 s.

  * Offline (always): the manufacturer comes from the first 3 characters (WMI)
    and the model year from the 10th. Covers the common makes; unknown ones just
    show "Unknown make".
  * Online (optional, TELEM_VIN_LOOKUP=1, the default): the free NHTSA vPIC
    decoder fills in the model, trim, body style, engine and transmission. The
    result is cached in data/vehicles.json, so each car is looked up only once,
    and a failed lookup (no internet) is retried every few minutes.

3D models: a .glb file per car lives in data/models/<VIN>.glb (or default.glb,
used for any car without its own). The dashboard uploads one from the menu, or
copy it there by hand.
"""
from __future__ import annotations

import json
import os
import threading
import time
import urllib.request
from typing import Callable, Optional

NHTSA_URL = "https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/{vin}?format=json"
LOOKUP_RETRY_S = 300.0
MODEL_MAX_BYTES = 64 * 1024 * 1024

# World Manufacturer Identifier (VIN characters 1-3) -> make. Common makes sold
# in North America, Europe and Asia; not exhaustive.
WMI: dict[str, str] = {
    # USA
    "1G1": "Chevrolet", "1GC": "Chevrolet", "1GB": "Chevrolet", "1GN": "Chevrolet",
    "1G4": "Buick", "1G6": "Cadillac", "1GY": "Cadillac", "1G2": "Pontiac",
    "1GT": "GMC", "1GK": "GMC", "1GD": "GMC",
    "1FA": "Ford", "1FB": "Ford", "1FC": "Ford", "1FD": "Ford", "1FM": "Ford", "1FT": "Ford", "1FV": "Freightliner",
    "1LN": "Lincoln", "1ME": "Mercury",
    "1C3": "Chrysler", "1C4": "Chrysler / Jeep / Dodge", "1C6": "Ram", "1C8": "Chrysler",
    "1B3": "Dodge", "1B7": "Dodge", "1D3": "Dodge", "1D7": "Dodge", "1J4": "Jeep", "1J8": "Jeep",
    "1HG": "Honda", "1HF": "Honda", "1N4": "Nissan", "1N6": "Nissan", "1VW": "Volkswagen",
    "1YV": "Mazda", "1ZV": "Ford", "19U": "Acura", "19X": "Honda", "19V": "Acura",
    "4T1": "Toyota", "4T3": "Toyota", "4T4": "Toyota", "4S3": "Subaru", "4S4": "Subaru",
    "4JG": "Mercedes-Benz", "4US": "BMW", "4F2": "Mazda", "4M2": "Mercury",
    "5YJ": "Tesla", "7SA": "Tesla", "5UX": "BMW", "5UJ": "BMW", "5YM": "BMW",
    "5FN": "Honda", "5J6": "Honda", "5J8": "Acura", "5KB": "Honda", "7FA": "Honda",
    "5N1": "Nissan", "5NP": "Hyundai", "5NM": "Hyundai", "5NT": "Hyundai", "5XY": "Kia", "5XX": "Kia",
    "5TD": "Toyota", "5TF": "Toyota", "5TE": "Toyota", "5YF": "Toyota", "7MU": "Toyota",
    "5LM": "Lincoln", "5GA": "Buick", "5GT": "GMC", "55S": "Mercedes-Benz",
    "3VW": "Volkswagen", "3FA": "Ford", "3FT": "Ford", "3N1": "Nissan", "3N6": "Nissan",
    "3G1": "Chevrolet", "3GN": "Chevrolet", "3GC": "Chevrolet", "3GT": "GMC", "3HG": "Honda",
    "3MZ": "Mazda", "3MV": "Mazda", "3C4": "Chrysler / Dodge", "3C6": "Ram", "3D7": "Dodge", "3KP": "Kia",
    "2HG": "Honda", "2HK": "Honda", "2HN": "Acura", "2T1": "Toyota", "2T2": "Lexus", "2T3": "Toyota",
    "2G1": "Chevrolet", "2G2": "Pontiac", "2G4": "Buick", "2GN": "Chevrolet",
    "2FA": "Ford", "2FM": "Ford", "2FT": "Ford", "2C3": "Chrysler", "2C4": "Chrysler", "2D3": "Dodge", "2LM": "Lincoln",
    # Japan
    "JHM": "Honda", "JHL": "Honda", "JHG": "Honda", "JH4": "Acura", "JH2": "Honda (motorcycle)",
    "JN1": "Nissan", "JN3": "Nissan", "JN6": "Nissan", "JN8": "Nissan", "JNK": "Infiniti", "JNR": "Infiniti", "JNX": "Infiniti",
    "JM1": "Mazda", "JM3": "Mazda", "JM7": "Mazda", "JMZ": "Mazda",
    "JT2": "Toyota", "JT3": "Toyota", "JT4": "Toyota", "JTD": "Toyota", "JTE": "Toyota", "JTM": "Toyota",
    "JTN": "Toyota", "JTK": "Scion", "JTL": "Scion", "JTH": "Lexus", "JTJ": "Lexus", "JT6": "Lexus", "JT8": "Lexus",
    "JF1": "Subaru", "JF2": "Subaru", "JA3": "Mitsubishi", "JA4": "Mitsubishi", "JA7": "Mitsubishi",
    "JS2": "Suzuki", "JS3": "Suzuki", "JSA": "Suzuki", "JYA": "Yamaha", "JKA": "Kawasaki",
    # Korea
    "KMH": "Hyundai", "KM8": "Hyundai", "KMT": "Genesis", "KNA": "Kia", "KND": "Kia", "KNM": "Renault Samsung",
    "KL1": "Chevrolet", "KL4": "Buick", "KL7": "Chevrolet", "KPT": "SsangYong",
    # Germany
    "WBA": "BMW", "WBS": "BMW M", "WBY": "BMW i", "WBX": "BMW", "WMW": "MINI",
    "WDB": "Mercedes-Benz", "WDC": "Mercedes-Benz", "WDD": "Mercedes-Benz", "WDF": "Mercedes-Benz",
    "W1K": "Mercedes-Benz", "W1N": "Mercedes-Benz", "W1V": "Mercedes-Benz",
    "WVW": "Volkswagen", "WVG": "Volkswagen", "WV1": "Volkswagen", "WV2": "Volkswagen",
    "WAU": "Audi", "WA1": "Audi", "WUA": "Audi Sport", "WP0": "Porsche", "WP1": "Porsche",
    "W0L": "Opel", "W0V": "Opel", "WF0": "Ford (Germany)", "WME": "smart",
    # Rest of Europe
    "YV1": "Volvo", "YV4": "Volvo", "YS3": "Saab", "LYV": "Volvo",
    "SAJ": "Jaguar", "SAD": "Jaguar", "SAL": "Land Rover", "SAR": "Rover", "SCC": "Lotus",
    "SCF": "Aston Martin", "SCB": "Bentley", "SCA": "Rolls-Royce", "SBM": "McLaren", "SFD": "Alexander Dennis",
    "ZFF": "Ferrari", "ZAR": "Alfa Romeo", "ZFA": "Fiat", "ZHW": "Lamborghini", "ZAM": "Maserati", "ZAC": "Jeep / Fiat",
    "VF1": "Renault", "VF3": "Peugeot", "VF7": "Citroën", "VR1": "DS", "VSS": "SEAT", "VSK": "Nissan (Spain)",
    "TMB": "Škoda", "TRU": "Audi (Hungary)", "U5Y": "Kia (Slovakia)", "VNK": "Toyota (France)", "NMT": "Toyota (Turkey)",
    "NM0": "Ford (Turkey)", "XTA": "Lada",
    # China / other
    "LRW": "Tesla (China)", "LVS": "Ford (China)", "LSV": "Volkswagen (China)", "LFV": "Volkswagen (China)",
    "LBV": "BMW (China)", "LDC": "Peugeot/Citroën (China)", "LGX": "BYD", "LC0": "BYD", "L6T": "Geely", "LPS": "Polestar",
    "MA1": "Mahindra", "MAL": "Hyundai (India)", "MAT": "Tata", "MBH": "Suzuki (India)", "MR0": "Toyota (Thailand)",
    "MNT": "Nissan (Thailand)", "6G1": "Holden", "6FP": "Ford (Australia)", "6T1": "Toyota (Australia)",
    "9BW": "Volkswagen (Brazil)", "9BG": "Chevrolet (Brazil)", "93H": "Honda (Brazil)",
}

# Model-year code (VIN character 10) -> year in the 1980-2009 cycle.
_YEAR_CODES = "ABCDEFGHJKLMNPRSTVWXY123456789"


def model_year(vin: str) -> Optional[int]:
    code = vin[9]
    if code not in _YEAR_CODES:
        return None
    year = 1980 + _YEAR_CODES.index(code)
    # Same code repeats every 30 years. North American rule: a letter in position
    # 7 means the 2010-2039 cycle. Otherwise pick the latest year not in the future.
    if vin[6].isalpha() and year < 2010:
        year += 30
    elif year + 30 <= time.gmtime().tm_year + 1:
        year += 30
    return year


def make_from_vin(vin: str) -> Optional[str]:
    return WMI.get(vin[:3])


def body_from_class(body_class: str) -> Optional[str]:
    """NHTSA BodyClass text -> one of the dashboard's car shapes."""
    b = body_class.lower()
    if not b:
        return None
    if "pickup" in b:
        return "pickup"
    if "van" in b:  # minivan, cargo van, passenger van
        return "van"
    if "sport utility" in b or "suv" in b or "crossover" in b or "multi-purpose" in b:
        return "suv"
    if "coupe" in b or "convertible" in b or "cabriolet" in b or "roadster" in b:
        return "coupe"
    if "hatchback" in b or "wagon" in b or "liftback" in b:
        return "hatch"
    if "sedan" in b or "saloon" in b:
        return "sedan"
    return None


class VehicleInfo:
    """Holds the current VIN and what is known about it. Thread-safe."""

    def __init__(self, data_dir: str, online_lookup: bool, on_change: Callable[[], None]) -> None:
        self._dir = data_dir
        self._cache_path = os.path.join(data_dir, "vehicles.json")
        self._models_dir = os.path.join(data_dir, "models")
        self._online = online_lookup
        self._on_change = on_change
        self._lock = threading.Lock()
        self._vin: Optional[str] = None
        self._details: dict = {}
        self._lookup_running = False
        self._last_attempt: dict[str, float] = {}

    @property
    def vin(self) -> Optional[str]:
        with self._lock:
            return self._vin

    def set_vin(self, vin: str) -> bool:
        """Record the VIN from the car. Returns True when it changed."""
        with self._lock:
            changed = vin != self._vin
            if changed:
                self._vin = vin
                self._details = self._read_cache().get(vin, {})
            need_lookup = (
                self._online
                and not self._details.get("model")
                and not self._lookup_running
                and time.monotonic() - self._last_attempt.get(vin, -LOOKUP_RETRY_S) >= LOOKUP_RETRY_S
            )
            if need_lookup:
                self._lookup_running = True
                self._last_attempt[vin] = time.monotonic()
        if need_lookup:
            threading.Thread(target=self._lookup, args=(vin,), name="vin-lookup", daemon=True).start()
        return changed

    # ---- NHTSA lookup (background thread) ----------------------------------

    def _lookup(self, vin: str) -> None:
        try:
            req = urllib.request.Request(
                NHTSA_URL.format(vin=vin), headers={"User-Agent": "car-telemetry-dashboard"}
            )
            with urllib.request.urlopen(req, timeout=8) as resp:
                payload = json.load(resp)
            row = (payload.get("Results") or [{}])[0]
            details = {
                "make": _title(row.get("Make")),
                "model": (row.get("Model") or "").strip() or None,
                "year": _int(row.get("ModelYear")),
                "trim": (row.get("Trim") or "").strip() or None,
                "body_class": (row.get("BodyClass") or "").strip() or None,
                "engine": _engine(row),
                "transmission": (row.get("TransmissionStyle") or "").strip() or None,
                "drive": (row.get("DriveType") or "").strip() or None,
            }
            if details["model"]:
                with self._lock:
                    cache = self._read_cache()
                    cache[vin] = details
                    self._write_cache(cache)
                    if self._vin == vin:
                        self._details = details
                self._on_change()
        except Exception:
            pass  # offline or API down: retried after LOOKUP_RETRY_S
        finally:
            with self._lock:
                self._lookup_running = False

    def _read_cache(self) -> dict:
        try:
            with open(self._cache_path, encoding="utf-8") as fh:
                data = json.load(fh)
            return data if isinstance(data, dict) else {}
        except (OSError, ValueError):
            return {}

    def _write_cache(self, cache: dict) -> None:
        try:
            os.makedirs(self._dir, exist_ok=True)
            tmp = self._cache_path + ".tmp"
            with open(tmp, "w", encoding="utf-8") as fh:
                json.dump(cache, fh, indent=1)
            os.replace(tmp, self._cache_path)
        except OSError:
            pass

    # ---- 3D model files ----------------------------------------------------------

    def _model_path(self, key: str) -> str:
        return os.path.join(self._models_dir, f"{key}.glb")

    def model_file(self) -> Optional[str]:
        """The .glb to show: this car's own, else default.glb, else None."""
        vin = self.vin
        for key in ([vin] if vin else []) + ["default"]:
            path = self._model_path(key)
            if os.path.isfile(path):
                return path
        return None

    def save_model(self, data: bytes) -> str:
        """Store an uploaded .glb for the current car (or as default.glb with no VIN)."""
        if len(data) > MODEL_MAX_BYTES:
            raise ValueError(f"model is larger than {MODEL_MAX_BYTES // (1024 * 1024)} MB")
        if data[:4] != b"glTF":
            raise ValueError("not a binary glTF (.glb) file")
        key = self.vin or "default"
        os.makedirs(self._models_dir, exist_ok=True)
        path = self._model_path(key)
        tmp = path + ".tmp"
        with open(tmp, "wb") as fh:
            fh.write(data)
        os.replace(tmp, path)
        return key

    def delete_model(self) -> bool:
        path = self.model_file()
        if path is None:
            return False
        os.remove(path)
        return True

    # ---- snapshot for the envelope -----------------------------------------------

    def snapshot(self) -> dict:
        with self._lock:
            vin = self._vin
            d = dict(self._details)
        model_path = self.model_file()
        model_rev = int(os.path.getmtime(model_path)) if model_path else None
        if vin is None:
            return {
                "vin": None, "make": None, "model": None, "year": None, "trim": None,
                "body": None, "body_class": None, "engine": None, "transmission": None,
                "drive": None, "source": "none", "has_model": model_path is not None,
                "model_rev": model_rev,
            }
        body_class = d.get("body_class")
        return {
            "vin": vin,
            "make": d.get("make") or make_from_vin(vin),
            "model": d.get("model"),
            "year": d.get("year") or model_year(vin),
            "trim": d.get("trim"),
            "body": body_from_class(body_class or ""),
            "body_class": body_class,
            "engine": d.get("engine"),
            "transmission": d.get("transmission"),
            "drive": d.get("drive"),
            "source": "nhtsa" if d.get("model") else "vin",
            "has_model": model_path is not None,
            "model_rev": model_rev,
        }


def _title(s: Optional[str]) -> Optional[str]:
    s = (s or "").strip()
    if not s:
        return None
    # NHTSA returns "HONDA"; keep short all-caps brands (BMW, GMC, RAM) as-is.
    return s if len(s) <= 3 else s.title()


def _int(s) -> Optional[int]:
    try:
        return int(str(s).strip())
    except (TypeError, ValueError):
        return None


def _engine(row: dict) -> Optional[str]:
    litres = (row.get("DisplacementL") or "").strip()
    cyl = (row.get("EngineCylinders") or "").strip()
    fuel = (row.get("FuelTypePrimary") or "").strip()
    parts = []
    if litres:
        try:
            parts.append(f"{float(litres):.1f} L")
        except ValueError:
            pass
    if cyl:
        parts.append(f"{cyl}-cyl")
    if fuel and fuel.lower() not in ("gasoline",):
        parts.append(fuel.lower())
    return " ".join(parts) or None
