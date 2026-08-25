/**
 * The atlas's thesis, tabulated: what you see vs. when it left.
 *
 * Deliberately POLLS the clock every 250 ms instead of subscribing — a
 * subscription would re-render at frame rate for text that only needs to
 * feel fresh. 4 Hz is smooth to read and invisible on the frame budget.
 */
import { useEffect, useState, type CSSProperties } from "react";
import { SOLAR_SYSTEM_BODIES } from "../physics/bodies";
import { simSecondsToDate } from "../physics/constants";
import { formatLightTime, formatUtc } from "../physics/format";
import { getObservedState } from "../physics/lightDelay";
import type { CelestialBody, SimSeconds } from "../physics/types";
import { simClock } from "../state/simClock";

interface Row {
  name: string;
  color: string;
  delaySeconds: number;
  emissionTime: SimSeconds;
}

const POLL_MS = 250;

const panel: CSSProperties = {
  position: "fixed",
  top: "16px",
  right: "16px",
  width: "300px",
  maxHeight: "calc(100% - 140px)",
  overflowY: "auto",
  padding: "12px 14px",
  background: "rgba(8, 10, 22, 0.82)",
  border: "1px solid rgba(120, 132, 190, 0.35)",
  borderRadius: "10px",
  fontFamily: "ui-monospace, Menlo, monospace",
  fontSize: "12px",
  color: "#cfd8ff",
  zIndex: 20,
};

export function DelayPanel({
  observer,
  visible = true,
}: {
  observer: CelestialBody;
  /** Dome mode hides this solar-system panel AND its polling timer. */
  visible?: boolean;
}) {
  const [rows, setRows] = useState<Row[]>([]);

  useEffect(() => {
    if (!visible) return; // hidden ⇒ no clock reads, no 4 Hz re-renders
    const sample = () => {
      const { t } = simClock.get(); // polled snapshot — NOT a subscription
      const observerPos = observer.positionAt(t);
      setRows(
        SOLAR_SYSTEM_BODIES.filter((b) => b !== observer).map((b) => {
          const st = getObservedState(b, observerPos, t);
          return {
            name: b.name,
            color: b.color,
            delaySeconds: st.delaySeconds,
            emissionTime: st.emissionTime,
          };
        }),
      );
    };
    sample();
    const id = setInterval(sample, POLL_MS);
    return () => clearInterval(id);
  }, [observer, visible]);

  if (!visible) return null;

  return (
    <aside style={panel}>
      <div style={{ fontWeight: 700, letterSpacing: "0.08em", marginBottom: "10px" }}>
        OBSERVED FROM: {observer.name.toUpperCase()}
      </div>
      {rows.map((row) => (
        <div key={row.name} style={{ marginBottom: "10px" }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span>
              <span
                style={{
                  display: "inline-block",
                  width: "8px",
                  height: "8px",
                  borderRadius: "50%",
                  background: row.color,
                  marginRight: "6px",
                }}
              />
              {row.name}
            </span>
            <span>{formatLightTime(row.delaySeconds)}</span>
          </div>
          <div style={{ opacity: 0.65, fontSize: "11px", marginTop: "2px" }}>
            seen as of {formatUtc(simSecondsToDate(row.emissionTime))}
          </div>
        </div>
      ))}
      <p style={{ fontStyle: "italic", opacity: 0.75, margin: "12px 0 0" }}>
        “Every row is a different ‘now’. Both are correct.”
      </p>
    </aside>
  );
}
