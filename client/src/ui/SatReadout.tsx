/**
 * Intel card for one tracked satellite — the LIVE CONTACT counterpart to
 * StarReadout, same visual language (fixed bottom-left, monospace slab,
 * translucent navy) with an amber classification strip up top. Where the
 * star card's punchline is a YEAR, this card's is MILLISECONDS: the data
 * age line is the whole relativistic point, so it gets banner treatment.
 * Hidden entirely when nothing is tracked — an empty card teaches nothing.
 */
import type { CSSProperties } from "react";
import type { SatReadoutInfo } from "../data/satReadoutInfo";

interface Props {
  contact: (SatReadoutInfo & { stale: boolean }) | null;
}

const card: CSSProperties = {
  position: "fixed",
  left: "16px",
  bottom: "16px",
  padding: 0,
  overflow: "hidden",
  background: "rgba(8, 10, 22, 0.82)",
  border: "1px solid rgba(255, 179, 71, 0.4)",
  borderRadius: "10px",
  fontFamily: "ui-monospace, Menlo, monospace",
  fontSize: "12px",
  color: "#ffe2bd",
  zIndex: 20,
};

const banner: CSSProperties = {
  padding: "4px 14px",
  background: "rgba(255, 179, 71, 0.14)",
  borderBottom: "1px solid rgba(255, 179, 71, 0.35)",
  fontSize: "11px",
  fontWeight: 700,
  letterSpacing: "0.12em",
  color: "#ffb347",
};

const body: CSSProperties = {
  padding: "8px 14px 10px",
};

const staleChip: CSSProperties = {
  display: "inline-block",
  marginLeft: "8px",
  padding: "1px 8px",
  border: "1px solid #ff6b57",
  borderRadius: "999px",
  fontSize: "10px",
  letterSpacing: "0.08em",
  color: "#ff6b57",
};

export function SatReadout({ contact }: Props) {
  if (!contact) return null;
  return (
    <aside style={card}>
      <div style={banner}>▮ LIVE CONTACT ▮</div>
      <div style={body}>
        <div style={{ fontWeight: 700 }}>{contact.label}</div>
        <div style={{ marginTop: "4px" }}>
          DATA AGE: {contact.dataAgeLabel}
          {contact.stale && <span style={staleChip}>TLE STALE</span>}
        </div>
        <div>
          ALT {contact.altitudeKm.toFixed(0)} km · VEL {contact.speedKmS.toFixed(2)} km/s
        </div>
        <div style={{ fontStyle: "italic", opacity: 0.65, marginTop: "4px" }}>
          the dome shows where its light was, not where it is
        </div>
      </div>
    </aside>
  );
}
