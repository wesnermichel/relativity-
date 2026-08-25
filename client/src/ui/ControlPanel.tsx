/**
 * Time-travel console: play/pause, simulation rate, "now" reset, and a
 * date scrubber. Subscribes via useSyncExternalStore so the displayed date
 * tracks playback live; when paused the clock's state object stops changing
 * identity, so React re-renders nothing.
 */
import { useSyncExternalStore, type CSSProperties } from "react";
import { dateToSimSeconds, simSecondsToDate } from "../physics/constants";
import { simClock } from "../state/simClock";

const SPEED_PRESETS: ReadonlyArray<readonly [number, string]> = [
  [1, "real"],
  [60, "1 min/s"],
  [3600, "1 h/s"],
  [86400, "1 day/s"],
  [604800, "1 wk/s"],
];

/** Sim seconds → "YYYY-MM-DDTHH:mm" in LOCAL wall-clock (datetime-local format). */
function toInputValue(t: number): string {
  const d = simSecondsToDate(t);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

const card: CSSProperties = {
  position: "fixed",
  left: "50%",
  bottom: "16px",
  transform: "translateX(-50%)",
  display: "flex",
  alignItems: "center",
  gap: "8px",
  padding: "10px 14px",
  background: "rgba(8, 10, 22, 0.82)",
  border: "1px solid rgba(120, 132, 190, 0.35)",
  borderRadius: "10px",
  fontFamily: "ui-monospace, Menlo, monospace",
  fontSize: "12px",
  color: "#cfd8ff",
  zIndex: 20,
};

const control: CSSProperties = {
  font: "inherit",
  color: "#cfd8ff",
  background: "rgba(40, 46, 80, 0.6)",
  border: "1px solid rgba(120, 132, 190, 0.4)",
  borderRadius: "6px",
  padding: "4px 10px",
  cursor: "pointer",
};

export function ControlPanel() {
  const { t, playing, speed } = useSyncExternalStore(simClock.subscribe, simClock.get);

  // datetime-local emits half-typed values mid-edit; ignore anything Date can't parse.
  const onDateChange = (value: string) => {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) simClock.setTime(dateToSimSeconds(parsed));
  };

  return (
    <div style={card}>
      <button style={control} onClick={() => simClock.setPlaying(!playing)}>
        {playing ? "Pause" : "Play"}
      </button>
      <select
        style={control}
        value={String(speed)}
        onChange={(e) => simClock.setSpeed(Number(e.target.value))}
        aria-label="Simulation speed"
      >
        {SPEED_PRESETS.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <button
        style={control}
        onClick={() => simClock.setTime(dateToSimSeconds(new Date()))}
      >
        Now
      </button>
      <input
        type="datetime-local"
        style={{ ...control, colorScheme: "dark" }}
        value={toInputValue(t)}
        onChange={(e) => onDateChange(e.target.value)}
        aria-label="Simulation date and time"
      />
    </div>
  );
}
