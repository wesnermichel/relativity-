/**
 * ORBITAL WATCH intel bar — the mission-control strip above the sky dome.
 *
 * The HUD's ONE JOB IS HONESTY: it labels how old every piece of sky-data
 * is. The center clock says which instant you are looking at; the right
 * chips say how much to trust the satellite elements — LIVE means the TLE
 * capture is less than a day old, SNAPSHOT shows the capture date outright,
 * and the ⚠ N STALE counter tallies records whose element-set epoch has
 * drifted more than 7 days from sim time. Scrub fifty years into the
 * future and the whole catalog will flag itself rather than pretend.
 *
 * Pure presentation. Every number arrives via props from App's single
 * 250 ms poll — one heartbeat per app, no second timer lives here.
 */
import type { CSSProperties } from "react";
import { formatUtc } from "../physics/format";
import { simSecondsToDate } from "../physics/constants";

export interface HudBarProps {
  /** Sim seconds since J2000.0 — the same polled instant all readouts use. */
  t: number;
  /** Current cosmetic sensor look, e.g. "NORMAL" / "NVG" / "FLIR" / "CRT". */
  sensorLabel: string;
  /** LIVE = captured within the last day; SNAPSHOT = an older committed file. */
  tleSource: "live" | "snapshot";
  /** ISO-8601 capture time from tles.json ("fetchedAt"), when known. */
  tleFetchedAt?: string;
  /** Count of records whose element-set epoch sits > 7 days from sim time. */
  staleCount: number;
}

/** YYYY-MM-DD part of an ISO string, parsed (not sliced) so any parseable
    format survives; null when absent or unparseable — chip degrades to "?". */
function captureDate(iso?: string): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : null;
}

const bar: CSSProperties = {
  position: "fixed",
  top: 0,
  left: 0,
  right: 0,
  display: "grid",
  // Side rails absorb width so the clock stays truly centered regardless
  // of how long the title and chip cluster grow.
  gridTemplateColumns: "1fr auto 1fr",
  alignItems: "center",
  gap: "16px",
  padding: "8px 16px",
  background: "rgba(8, 10, 22, 0.82)",
  borderBottom: "1px solid rgba(120, 132, 190, 0.35)",
  fontFamily: "ui-monospace, Menlo, monospace",
  fontSize: "12px",
  letterSpacing: "0.08em",
  color: "#cfd8ff",
  zIndex: 30,
};

const title: CSSProperties = {
  justifySelf: "start",
  color: "#e6ecff",
  whiteSpace: "nowrap",
};

const stamp: CSSProperties = {
  justifySelf: "center",
  color: "#aeb8e8",
  whiteSpace: "nowrap",
};

const cluster: CSSProperties = {
  justifySelf: "end",
  display: "flex",
  alignItems: "center",
  gap: "8px",
};

const chip: CSSProperties = {
  padding: "3px 10px",
  background: "rgba(40, 46, 80, 0.6)",
  border: "1px solid rgba(120, 132, 190, 0.4)",
  borderRadius: "8px",
  whiteSpace: "nowrap",
};

const chipLive: CSSProperties = {
  ...chip,
  color: "#a7e8a7",
  background: "rgba(70, 110, 80, 0.35)",
  borderColor: "rgba(140, 210, 150, 0.45)",
};

const chipWarn: CSSProperties = {
  ...chip,
  color: "#ffb347",
  background: "rgba(120, 75, 20, 0.30)",
  borderColor: "rgba(255, 179, 71, 0.5)",
};

export function HudBar({ t, sensorLabel, tleSource, tleFetchedAt, staleCount }: HudBarProps) {
  return (
    <div style={bar} role="status" aria-label="Orbital Watch intel bar">
      <span style={title}>ORBITAL WATCH // RELATIVISTIC INTEL</span>
      <span style={stamp}>{formatUtc(simSecondsToDate(t))}</span>
      <span style={cluster}>
        {/* Cosmetic sensor look — keys 1-4. A toy, labeled as one. */}
        <span style={chip}>{`SENSOR: ${sensorLabel}`}</span>
        {/* Trust label: LIVE earns its name for one day past capture, then
            the honest date takes over — data never silently claims youth. */}
        <span style={tleSource === "live" ? chipLive : chip}>
          {tleSource === "live"
            ? "TLE LIVE"
            : `TLE SNAPSHOT (${captureDate(tleFetchedAt) ?? "?"})`}
        </span>
        {staleCount > 0 && (
          <span style={chipWarn}>{`⚠ ${staleCount} STALE`}</span>
        )}
      </span>
    </div>
  );
}
