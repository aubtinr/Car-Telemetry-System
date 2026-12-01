// Full-screen sheet explaining the stored trouble codes in plain English.
// Opened from the check-engine banner (any view) or the trouble-code panel.

import type { DtcState } from "../types/telemetry";
import { SEVERITY_TEXT, explainCode, type CodeExplanation } from "../lib/dtc";

const RANK = { high: 0, medium: 1, low: 2 } as const;

export function CodesSheet({ dtc, onClose }: { dtc: DtcState; onClose: () => void }) {
  const items = (dtc.status === "ok" ? dtc.codes : [])
    .map(explainCode)
    .sort((a, b) => (a.severity ? RANK[a.severity] : 3) - (b.severity ? RANK[b.severity] : 3));

  return (
    <div className="menu-backdrop sheet-backdrop" onClick={onClose}>
      <section
        className="codes-sheet"
        role="dialog"
        aria-label="Trouble codes explained"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="menu-head">
          <h2>Trouble codes</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="codes-sheet-body">
          {items.length === 0 ? (
            <p className="menu-note">
              {dtc.status === "ok" ? "No trouble codes stored." : "Codes haven't been read yet."}
            </p>
          ) : (
            items.map((c) => <CodeCard key={c.code} c={c} />)
          )}
          <p className="menu-note codes-disclaimer">
            A code says what the car's computer noticed, not always which part is broken. Use
            this as a guide; a mechanic can confirm the cause. Codes from the car's other
            computers (ABS, airbags, transmission) need a full scan tool.
          </p>
        </div>
      </section>
    </div>
  );
}

export function CodeCard({ c, compact = false }: { c: CodeExplanation; compact?: boolean }) {
  const sev = c.severity ? SEVERITY_TEXT[c.severity] : null;
  return (
    <article className={`code-card sev-${c.severity ?? "unknown"}${compact ? " compact" : ""}`}>
      <header className="code-card-head">
        <span className="code-card-id">{c.code}</span>
        <span className={`code-sev sev-${c.severity ?? "unknown"}`}>{sev ? sev.label : "Unknown urgency"}</span>
      </header>
      <div className="code-card-title">{c.title}</div>
      <p className="code-card-meaning">{c.meaning}</p>
      {!compact && sev && <p className="code-card-advice">{sev.advice}</p>}
    </article>
  );
}
