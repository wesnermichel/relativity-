/**
 * Dome-mode layer toggle, top-right: SATELLITES ●/○. Amber when on — the
 * same amber the satellite dots themselves burn, so control and canvas
 * read as one system. Pure presentational: enabled state lives in App
 * because toggling also clears hover/pin indices (a dot that vanishes
 * must not leave its readout card behind).
 *
 * Sits BELOW the intel bar (which claims the full top strip in dome mode):
 * both are dome-only, so this offset is unconditional.
 */
import type { CSSProperties } from "react";

interface Props {
  enabled: boolean;
  onToggle: () => void;
}

const chip: CSSProperties = {
  position: "fixed",
  top: "56px",
  right: "16px",
  font: "ui-monospace, Menlo, monospace",
  fontFamily: "ui-monospace, Menlo, monospace",
  fontSize: "12px",
  letterSpacing: "0.08em",
  zIndex: 40,
};

export function SatelliteToggle({ enabled, onToggle }: Props) {
  const tint = enabled ? "#ffb347" : "#8a93c4";
  return (
    <button
      style={{
        ...chip,
        color: tint,
        background: enabled ? "rgba(255, 179, 71, 0.10)" : "rgba(8, 10, 22, 0.82)",
        border: `1px solid ${enabled ? "rgba(255, 179, 71, 0.5)" : "rgba(120, 132, 190, 0.35)"}`,
        borderRadius: "10px",
        padding: "5px 12px",
        cursor: "pointer",
      }}
      aria-pressed={enabled}
      aria-label="Toggle satellite layer"
      onClick={onToggle}
    >
      {`SATELLITES ${enabled ? "●" : "○"}`}
    </button>
  );
}
