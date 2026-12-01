// Side profiles of generic cars, shared by the 2D Holo view and the built-in 3D
// car, so both always show the same shape. Units are meters; x runs from the
// front bumper (0) backwards, y up from the ground. Deliberately low-poly: it is
// meant to read as a stylised outline, not any particular real car.

import type { BodyType, VehicleInfo } from "../../types/telemetry";
import type { CarBodySetting } from "../../lib/settings";

export type Pt = [number, number];

export interface CarShape {
  length: number;
  height: number;
  width: number;
  wheelR: number;
  wheels: [number, number]; // front and rear axle x
  rideY: number; // height of the sill (bottom of the body)
  upper: Pt[]; // top edge from front bumper to rear bumper, above the sill
  glass: Pt[]; // side window outline (closed polygon)
  pillar: number; // x of the B-pillar splitting the side glass
  // anchor points for the Holo view's callouts
  engine: Pt;
  intake: Pt;
  cabin: Pt;
  exhaust: Pt;
}

const SHAPES: Record<BodyType, CarShape> = {
  sedan: {
    length: 4.7, height: 1.42, width: 1.82, wheelR: 0.33, wheels: [0.98, 3.78], rideY: 0.3,
    upper: [[0.02, 0.42], [0.0, 0.62], [0.22, 0.76], [1.45, 0.9], [2.08, 1.38], [3.12, 1.42], [3.86, 1.02], [4.56, 0.97], [4.7, 0.78], [4.68, 0.42]],
    glass: [[1.62, 0.95], [2.12, 1.33], [3.08, 1.36], [3.7, 1.0]],
    pillar: 2.66, engine: [0.8, 0.86], intake: [0.06, 0.56], cabin: [2.6, 1.4], exhaust: [4.55, 0.33],
  },
  hatch: {
    length: 4.2, height: 1.46, width: 1.78, wheelR: 0.32, wheels: [0.86, 3.42], rideY: 0.3,
    upper: [[0.02, 0.42], [0.0, 0.66], [0.2, 0.78], [1.15, 0.92], [1.8, 1.42], [3.5, 1.46], [4.12, 1.1], [4.2, 0.82], [4.18, 0.42]],
    glass: [[1.32, 0.97], [1.85, 1.37], [3.44, 1.4], [3.95, 1.04]],
    pillar: 2.62, engine: [0.65, 0.88], intake: [0.06, 0.56], cabin: [2.6, 1.44], exhaust: [4.05, 0.33],
  },
  coupe: {
    length: 4.5, height: 1.3, width: 1.85, wheelR: 0.34, wheels: [0.98, 3.68], rideY: 0.28,
    upper: [[0.02, 0.38], [0.0, 0.58], [0.25, 0.7], [1.55, 0.84], [2.25, 1.26], [2.95, 1.3], [4.08, 0.95], [4.44, 0.9], [4.5, 0.7], [4.48, 0.4]],
    glass: [[1.74, 0.89], [2.28, 1.22], [2.92, 1.25], [3.78, 0.95]],
    pillar: 2.98, engine: [0.85, 0.8], intake: [0.06, 0.5], cabin: [2.6, 1.28], exhaust: [4.35, 0.31],
  },
  suv: {
    length: 4.75, height: 1.74, width: 1.9, wheelR: 0.37, wheels: [1.02, 3.84], rideY: 0.4,
    upper: [[0.02, 0.5], [0.0, 0.82], [0.15, 0.96], [1.15, 1.08], [1.78, 1.68], [4.45, 1.72], [4.7, 1.36], [4.73, 0.52]],
    glass: [[1.32, 1.12], [1.82, 1.62], [4.36, 1.64], [4.58, 1.2]],
    pillar: 2.75, engine: [0.75, 1.02], intake: [0.06, 0.7], cabin: [3.0, 1.72], exhaust: [4.6, 0.43],
  },
  pickup: {
    length: 5.4, height: 1.84, width: 2.0, wheelR: 0.4, wheels: [1.12, 4.3], rideY: 0.46,
    upper: [[0.02, 0.55], [0.0, 0.96], [0.15, 1.1], [1.35, 1.2], [1.95, 1.8], [3.06, 1.84], [3.16, 1.24], [5.35, 1.26], [5.4, 1.1], [5.38, 0.56]],
    glass: [[1.5, 1.24], [1.99, 1.75], [2.98, 1.78], [3.04, 1.25]],
    pillar: 2.55, engine: [0.8, 1.14], intake: [0.06, 0.78], cabin: [2.5, 1.84], exhaust: [5.2, 0.5],
  },
  van: {
    length: 5.0, height: 1.95, width: 1.95, wheelR: 0.36, wheels: [0.98, 4.06], rideY: 0.38,
    upper: [[0.02, 0.48], [0.0, 0.86], [0.15, 1.0], [0.85, 1.12], [1.55, 1.9], [4.86, 1.94], [5.0, 1.72], [5.0, 0.48]],
    glass: [[1.0, 1.16], [1.6, 1.84], [4.7, 1.87], [4.84, 1.22]],
    pillar: 2.1, engine: [0.5, 1.06], intake: [0.06, 0.7], cabin: [3.2, 1.94], exhaust: [4.85, 0.41],
  },
};

export function carShape(body: BodyType): CarShape {
  return SHAPES[body];
}

export function resolveBody(setting: CarBodySetting, vehicle: VehicleInfo | null): BodyType {
  if (setting !== "auto") return setting;
  return vehicle?.body ?? "sedan";
}

/** Closed outline of the whole body (top edge + sill with wheel arches), front first. */
export function bodyOutline(s: CarShape): Pt[] {
  const pts: Pt[] = [...s.upper];
  const archR = s.wheelR + 0.07;
  // Walk the sill back to front, cutting a half-circle arch over each wheel.
  const last = s.upper[s.upper.length - 1];
  pts.push([last[0] - 0.1, s.rideY]);
  for (const cx of [s.wheels[1], s.wheels[0]]) {
    pts.push([cx + archR, s.rideY]);
    for (let i = 1; i < 12; i++) {
      const a = (Math.PI * i) / 12;
      pts.push([cx + archR * Math.cos(a), s.wheelR + Math.max(0, archR * Math.sin(a) - 0.02)]);
    }
    pts.push([cx - archR, s.rideY]);
  }
  pts.push([0.1, s.rideY]);
  return pts;
}

export function vehicleName(v: VehicleInfo | null): string {
  if (!v || !v.vin) return "Vehicle";
  return [v.year, v.make, v.model].filter(Boolean).join(" ") || "Vehicle";
}
