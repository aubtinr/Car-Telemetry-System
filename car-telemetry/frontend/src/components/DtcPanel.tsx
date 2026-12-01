// Trouble-code (DTC) panel. Always on screen, so "No codes" is a positive
// statement rather than an absence. Codes come from a Mode 03 check every ~5 s.

import type { DtcState } from "../types/telemetry";
import { useSettings } from "../lib/settings";
import { SEVERITY_TEXT, explainCode } from "../lib/dtc";

const SYSTEMS: Record<string, string> = {
  P: "Powertrain",
  C: "Chassis",
  B: "Body",
  U: "Network",
};

export function DtcPanel({ dtc, onExplain }: { dtc: DtcState; onExplain?: () => void }) {
  const { explainCodes } = useSettings();
  const hasCodes = dtc.status === "ok" && dtc.codes.length > 0;

  let statusClass: string;
  let summary: string;
  if (dtc.status === "pending") {
    statusClass = "nodata";
    summary = "Checking…";
  } else if (dtc.status === "no_response") {
    statusClass = "nodata";
    summary = "No response from ECU";
  } else if (hasCodes) {
    statusClass = "bad";
    summary = `${dtc.codes.length} code${dtc.codes.length === 1 ? "" : "s"} stored`;
  } else {
    statusClass = "ok";
    summary = "No codes";
  }

  return (
    <section className={`dtc ${statusClass}${dtc.stale ? " stale" : ""}`}>
      <div className="dtc-head">
        <div className="tile-label">Trouble codes</div>
        <div className="dtc-checked">
          {dtc.stale ? `STALE · last checked ${fmtAge(dtc.ageMs)}` : "checked every 5 s"}
        </div>
      </div>
      <div className="dtc-summary-row">
        <div className="dtc-summary">{summary}</div>
        {hasCodes && onExplain && (
          <button className="dtc-explain-btn" onClick={onExplain}>
            What do these mean?
          </button>
        )}
      </div>
      {hasCodes && (
        <ul className="dtc-list">
          {dtc.codes.map((code) => {
            const c = explainCode(code);
            return (
              <li key={code} className={`dtc-code${explainCodes ? " explained" : ""}`}>
                <span className="dtc-code-id">{code}</span>
                {explainCodes ? (
                  <span className="dtc-code-text">
                    <span className="dtc-code-title">{c.title}</span>
                    {c.severity && (
                      <span className={`code-sev sev-${c.severity}`}>{SEVERITY_TEXT[c.severity].label}</span>
                    )}
                  </span>
                ) : (
                  <span className="dtc-code-sys">{SYSTEMS[code[0]] ?? ""}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}

    </section>
  );
}

function fmtAge(ms: number | null): string {
  if (ms === null) return "never";
  return `${Math.round(ms / 1000)} s ago`;
}
