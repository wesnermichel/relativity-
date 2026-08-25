/**
 * The lesson, parked top-left: solid = seen now, wireframe = is now.
 * Collapsible (open by default) so the scene can go fullscreen-pretty
 * once it has been read.
 */
import type { CSSProperties } from "react";
import type { ViewMode } from "./ModeToggle";

const card: CSSProperties = {
  position: "fixed",
  top: "16px",
  left: "16px",
  maxWidth: "340px",
  padding: "10px 14px",
  background: "rgba(8, 10, 22, 0.82)",
  border: "1px solid rgba(120, 132, 190, 0.35)",
  borderRadius: "10px",
  fontFamily: "ui-monospace, Menlo, monospace",
  fontSize: "12px",
  lineHeight: 1.55,
  color: "#cfd8ff",
  zIndex: 20,
};

const legendRow: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "8px",
  margin: "6px 0",
};

function Swatch({ children }: { children: React.ReactNode }) {
  return <span style={{ width: "16px", textAlign: "center" }}>{children}</span>;
}

function DomeLegend() {
  return (
    <>
      <p style={{ margin: "8px 0 10px" }}>
        You stand on Earth at the center of a sphere of starlight. Each point is drawn
        where its star appeared when the light now arriving left it — each point of
        light left its star in a different year. Hover to see which.
      </p>
      <div style={{ opacity: 0.85 }}>
        <div style={legendRow}>
          <Swatch>
            <span
              style={{
                display: "inline-block",
                width: "9px",
                height: "9px",
                borderRadius: "50%",
                background: "radial-gradient(circle, #ffffff 30%, #8890ff00)",
              }}
            />
          </Swatch>
          one real star — brightness ≈ apparent magnitude
        </div>
        <div style={legendRow}>
          <Swatch>
            <span
              style={{
                display: "inline-block",
                width: "9px",
                height: "9px",
                borderRadius: "50%",
                background: "linear-gradient(90deg, #a8c2ff, #ffd2a1)",
              }}
            />
          </Swatch>
          color ≈ surface temperature (B−V): blue-hot → red-cool
        </div>
        <div style={legendRow}>
          <Swatch>↔</Swatch>
          drag to look around — no zoom: stars live at infinity
        </div>
      </div>
    </>
  );
}

export function InfoCard({ mode }: { mode: ViewMode }) {
  return (
    <details open style={card}>
      <summary style={{ cursor: "pointer", fontWeight: 700, letterSpacing: "0.08em" }}>
        WHAT AM I SEEING?
      </summary>
      {mode === "dome" ? (
        <DomeLegend />
      ) : (
        <>
          <p style={{ margin: "8px 0 10px" }}>
            Light is fast but not instant, so every look into space is a look backward in time.
            Each solid sphere shows where a body was when the light reaching Earth left it.
            Each faint wireframe shows where that body actually is right now, already moving on.
            The thin line between them is light&apos;s travel time made visible — the farther the
            body, the older its image.
          </p>
          <div style={{ opacity: 0.85 }}>
            <div style={legendRow}>
              <Swatch>
                <span
                  style={{
                    display: "inline-block",
                    width: "9px",
                    height: "9px",
                    borderRadius: "50%",
                    background: "#ffffff",
                  }}
                />
              </Swatch>
              solid sphere — where you SEE it (light&apos;s origin)
            </div>
            <div style={legendRow}>
              <Swatch>
                <span
                  style={{
                    display: "inline-block",
                    width: "9px",
                    height: "9px",
                    border: "1px dashed #aaaaaa",
                  }}
                />
              </Swatch>
              wireframe ghost — where it IS now
            </div>
            <div style={legendRow}>
              <Swatch>
                <span
                  style={{
                    display: "inline-block",
                    width: "14px",
                    height: "1px",
                    background: "rgba(255,255,255,0.6)",
                  }}
                />
              </Swatch>
              thin line — the light-lag gap between the two
            </div>
          </div>
        </>
      )}
    </details>
  );
}
