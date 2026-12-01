// Generic car drawn as a glowing hologram outline: body, glass, spinning wheels,
// a moving road and a scan line, with leader-line callouts from parts of the car
// (engine, intake, cabin, exhaust) to live readings. Pure SVG + one rAF loop that
// moves the wheels and road marks directly, so React doesn't re-render at 60 Hz.

import { useEffect, useMemo, useRef } from "react";
import type { BodyType } from "../../types/telemetry";
import { bodyOutline, carShape, type Pt } from "./carShapes";

export interface Callout {
  at: "engine" | "intake" | "cabin" | "exhaust";
  label: string;
  value: string;
  unit: string;
  tone: "ok" | "warn" | "muted";
}

interface Props {
  body: BodyType;
  speedKmh: number | null; // drives the wheel spin + road marks; null = stopped
  callouts: Callout[];
  engineTone: "ok" | "warn" | "muted"; // hotspot color on the engine bay
}

const W = 640;
const H = 340;
const GROUND = 246;
const MAX_WHEEL_DEG_S = 720; // above this the spin strobes; cap the look, not the data

const LABEL_POS: Record<Callout["at"], { x: number; y: number; anchor: "start" | "end" }> = {
  engine: { x: 14, y: 46, anchor: "start" },
  cabin: { x: W - 14, y: 46, anchor: "end" },
  intake: { x: 14, y: 300, anchor: "start" },
  exhaust: { x: W - 14, y: 300, anchor: "end" },
};

export function CarFigure({ body, speedKmh, callouts, engineTone }: Props) {
  const s = carShape(body);
  const scale = Math.min(430 / s.length, 150 / s.height);
  const x0 = (W - s.length * scale) / 2;
  const P = (pt: Pt) => [x0 + pt[0] * scale, GROUND - pt[1] * scale] as const;
  const path = (pts: Pt[]) => pts.map((pt, i) => `${i ? "L" : "M"}${P(pt)[0].toFixed(1)} ${P(pt)[1].toFixed(1)}`).join(" ") + " Z";

  const outline = useMemo(() => path(bodyOutline(s)), [body]); // eslint-disable-line react-hooks/exhaustive-deps
  const glass = path(s.glass);
  const beltY = Math.min(...s.glass.map((g) => g[1]));
  const wheelR = s.wheelR * scale;

  // ---- animation: wheels + road marks, driven by the latest speed -------------
  const speedRef = useRef(0);
  speedRef.current = speedKmh ?? 0;
  const wheelRefs = useRef<(SVGGElement | null)[]>([]);
  const roadRef = useRef<SVGLineElement | null>(null);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let angle = 0;
    let road = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const mps = speedRef.current / 3.6;
      const degPerS = Math.min(MAX_WHEEL_DEG_S, (mps / s.wheelR) * (180 / Math.PI));
      angle = (angle - degPerS * dt) % 360; // car faces left, so wheels turn counter-clockwise
      road = (road + Math.min(mps, 40) * scale * dt * 0.6) % 48;
      wheelRefs.current.forEach((g, i) => {
        if (!g) return;
        const [cx, cy] = P([s.wheels[i], s.wheelR]);
        g.setAttribute("transform", `translate(${cx} ${cy}) rotate(${angle.toFixed(1)})`);
      });
      roadRef.current?.setAttribute("stroke-dashoffset", (-road).toFixed(1));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [body, scale]); // eslint-disable-line react-hooks/exhaustive-deps

  const [ex, ey] = P(s.engine);
  const [bx0] = P([0, 0]);
  const [bx1] = P([s.length, 0]);

  return (
    <svg className="car-figure" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${body} outline`}>
      <defs>
        <clipPath id="car-clip">
          <path d={outline} />
        </clipPath>
        <linearGradient id="scan-grad" x1="0" x2="1">
          <stop offset="0" stopColor="var(--accent)" stopOpacity="0" />
          <stop offset="0.5" stopColor="var(--accent)" stopOpacity="0.35" />
          <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="floor-glow">
          <stop offset="0" stopColor="var(--accent)" stopOpacity="0.35" />
          <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* floor: glow, perspective grid, moving lane marks */}
      <ellipse cx={W / 2} cy={GROUND + 4} rx={(bx1 - bx0) * 0.62} ry={22} fill="url(#floor-glow)" />
      <g className="car-grid">
        {[0, 1, 2, 3].map((i) => (
          <line key={`h${i}`} x1={40} x2={W - 40} y1={GROUND + 8 + i * i * 6 + i * 6} y2={GROUND + 8 + i * i * 6 + i * 6} />
        ))}
        {Array.from({ length: 13 }, (_, i) => {
          const x = 40 + ((W - 80) * i) / 12;
          return <line key={`v${i}`} x1={W / 2 + (x - W / 2) * 0.55} y1={GROUND + 8} x2={x} y2={GROUND + 62} />;
        })}
      </g>
      <line ref={roadRef} className="car-road" x1={30} x2={W - 30} y1={GROUND + 26} y2={GROUND + 26} />

      {/* body */}
      <g className="car-body">
        <path d={outline} className="car-shell" />
        <path d={glass} className="car-glass" />
        <line
          className="car-detail"
          x1={P([s.pillar, beltY])[0]}
          y1={P([s.pillar, beltY])[1]}
          x2={P([s.pillar + 0.04, beltY + 0.4])[0]}
          y2={P([s.pillar + 0.04, beltY + 0.4])[1]}
        />
        <line className="car-detail" x1={P([0.3, s.rideY + 0.1])[0]} y1={P([0.3, s.rideY + 0.1])[1]} x2={P([s.length - 0.3, s.rideY + 0.1])[0]} y2={P([s.length - 0.3, s.rideY + 0.1])[1]} />
        <circle className="car-light front" cx={P([0.08, s.upper[1][1] - 0.06])[0]} cy={P([0.08, s.upper[1][1] - 0.06])[1]} r={4} />
        <circle className="car-light rear" cx={P([s.length - 0.06, s.upper[s.upper.length - 2][1] - 0.08])[0]} cy={P([s.length - 0.06, s.upper[s.upper.length - 2][1] - 0.08])[1]} r={4} />
      </g>
      <g clipPath="url(#car-clip)">
        <rect className="car-scan" x={x0 - 80} y={0} width={80} height={H} fill="url(#scan-grad)" />
      </g>

      {/* wheels */}
      {s.wheels.map((_, i) => (
        <g key={i} ref={(el) => (wheelRefs.current[i] = el)} className="car-wheel">
          <circle r={wheelR} className="tire" />
          <circle r={wheelR * 0.62} className="rim" />
          {[0, 72, 144, 216, 288].map((a) => (
            <line key={a} x1={0} y1={0} x2={wheelR * 0.62 * Math.cos((a * Math.PI) / 180)} y2={wheelR * 0.62 * Math.sin((a * Math.PI) / 180)} />
          ))}
          <circle r={wheelR * 0.14} className="hub" />
        </g>
      ))}

      {/* engine hotspot */}
      <circle className={`car-hotspot ${engineTone}`} cx={ex} cy={ey} r={7} />

      {/* callouts */}
      {callouts.map((c) => {
        const [ax, ay] = P(s[c.at]);
        const L = LABEL_POS[c.at];
        const top = L.y < H / 2;
        const lineY = top ? L.y + 14 : L.y - 34;
        const elbowX = L.anchor === "start" ? L.x + 150 : L.x - 150;
        return (
          <g key={c.at} className={`callout ${c.tone}`}>
            <polyline points={`${ax},${ay} ${ax},${lineY} ${elbowX},${lineY} ${L.x},${lineY}`} className="callout-line" />
            <circle cx={ax} cy={ay} r={3.5} className="callout-dot" />
            <text x={L.x} y={top ? L.y - 14 : L.y - 46 + 22} textAnchor={L.anchor} className="callout-label">
              {c.label}
            </text>
            <text x={L.x} y={top ? L.y + 6 : L.y + 2} textAnchor={L.anchor} className="callout-value">
              {c.value}
              <tspan className="callout-unit"> {c.unit}</tspan>
            </text>
          </g>
        );
      })}
    </svg>
  );
}
