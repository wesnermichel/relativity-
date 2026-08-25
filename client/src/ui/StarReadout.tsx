/**
 * The punchline card, bottom-left: one star, its distance, and the year
 * its light left. Hidden entirely when no star is hovered/pinned — an
 * empty card teaches nothing.
 */
import type { CSSProperties } from "react";
import type { StarReadout } from "../data/starReadoutInfo";

interface Props {
  star: StarReadout | null;
}

const card: CSSProperties = {
  position: "fixed",
  left: "16px",
  bottom: "16px",
  padding: "10px 14px",
  background: "rgba(8, 10, 22, 0.82)",
  border: "1px solid rgba(120, 132, 190, 0.35)",
  borderRadius: "10px",
  fontFamily: "ui-monospace, Menlo, monospace",
  fontSize: "12px",
  color: "#cfd8ff",
  zIndex: 20,
};

export function StarReadout({ star }: Props) {
  if (!star) return null;
  return (
    <aside style={card}>
      <div style={{ fontWeight: 700 }}>
        {star.label} · mag {star.mag.toFixed(1)} · {star.distLy.toFixed(2)} ly · light left{" "}
        {Number.isFinite(star.emissionYear) ? star.emissionYear : "—"}
      </div>
      <div style={{ fontStyle: "italic", opacity: 0.65, marginTop: "4px" }}>
        every point of light is a different century
      </div>
    </aside>
  );
}
