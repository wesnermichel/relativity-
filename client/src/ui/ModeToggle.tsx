/**
 * Solar System ⟷ Sky Dome switch, parked top-center.
 *
 * Pure presentational: mode state lives in App because it decides what
 * mounts INSIDE the Canvas (CameraRig vs DomeLookControls fight over the
 * camera — they must never coexist).
 */
import type { CSSProperties } from "react";

export type ViewMode = "solar" | "dome";

interface Props {
  mode: ViewMode;
  onMode: (mode: ViewMode) => void;
}

const OPTIONS: ReadonlyArray<readonly [ViewMode, string]> = [
  ["solar", "SOLAR SYSTEM"],
  ["dome", "SKY DOME"],
];

const pill: CSSProperties = {
  position: "fixed",
  top: "16px",
  left: "50%",
  transform: "translateX(-50%)",
  display: "flex",
  gap: "4px",
  padding: "4px",
  background: "rgba(8, 10, 22, 0.82)",
  border: "1px solid rgba(120, 132, 190, 0.35)",
  borderRadius: "10px",
  fontFamily: "ui-monospace, Menlo, monospace",
  fontSize: "12px",
  zIndex: 40, // above CatalogGate backdrop (30) so dome loading/error never traps the toggle
};

const segment: CSSProperties = {
  font: "inherit",
  letterSpacing: "0.08em",
  color: "#8a93c4",
  background: "transparent",
  border: "1px solid transparent",
  borderRadius: "6px",
  padding: "5px 12px",
  cursor: "pointer",
};

const activeSegment: CSSProperties = {
  ...segment,
  color: "#e8ecff",
  background: "rgba(40, 46, 80, 0.9)",
  borderColor: "rgba(120, 132, 190, 0.55)",
};

export function ModeToggle({ mode, onMode }: Props) {
  return (
    <div role="group" aria-label="View mode" style={pill}>
      {OPTIONS.map(([value, label]) => (
        <button
          key={value}
          style={mode === value ? activeSegment : segment}
          aria-pressed={mode === value}
          onClick={() => onMode(value)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
