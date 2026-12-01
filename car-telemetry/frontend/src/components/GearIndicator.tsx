// Current gear: "N", "1".."10", or "–" when unknown (mid-shift, no data, still
// learning). The small caption says where it came from, because an estimate
// should never pass for a reading from the car.

import type { GearInfo } from "../types/telemetry";

interface Props {
  gear: GearInfo;
  size?: "sm" | "md" | "lg";
  showCaption?: boolean;
}

export function GearIndicator({ gear, size = "md", showCaption = true }: Props) {
  const g = gear.gear;
  const glyph = g ?? "–";
  let caption: string;
  if (gear.source === "ecu") caption = "from car";
  else if (gear.source === "none") caption = "no data";
  else if (g === null && gear.learning) caption = "learning gears";
  else if (g === null) caption = "between gears";
  else if (gear.learning) caption = `est. · learning (${gear.gears_learned})`;
  else caption = "estimated";

  return (
    <div
      className={`gear gear-${size}${g === null ? " unknown" : ""}${g === "N" ? " neutral" : ""}`}
      aria-label={`Gear ${g ?? "unknown"}`}
    >
      <span className="gear-label">GEAR</span>
      <span key={glyph} className="gear-glyph">
        {glyph}
      </span>
      {showCaption && <span className="gear-caption">{caption}</span>}
    </div>
  );
}
