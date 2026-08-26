/**
 * ONE BODY, TWO TRUTHS — the relativity lesson in three objects:
 *   • SOLID sphere    → where the body APPEARS from Earth: the light now
 *                       entering your eyes left it `delay` seconds ago.
 *   • GHOST wireframe → where the body physically IS right now.
 *   • FAINT LINE      → the light-lag gap itself: how far the body drifted
 *                       while its image was in flight.
 *
 * Positions move imperatively every frame (zero React reconciliation).
 * Only the label TEXT flows through React state, throttled to ≥150 ms —
 * fast enough to read, slow enough to be free.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { formatLightTime } from "../physics/format";
import type { ObservedState } from "../physics/lightDelay";
import type { CelestialBody } from "../physics/types";

/** Label refresh cadence (sim-real seconds). Text doesn't need 60 Hz. */
const LABEL_INTERVAL_S = 0.15;
/** Gap² below this (~150 km) means no visible lag: the Sun and the observer
 *  themselves never displace between seen-and-is, so they get neither ghost
 *  nor connecting line. */
const NO_GAP_AU_SQUARED = 1e-12;

interface Props {
  body: CelestialBody;
  statesRef: React.RefObject<Map<string, ObservedState>>;
}

export function BodyMarker({ body, statesRef }: Props) {
  const solidRef = useRef<THREE.Mesh>(null);
  const ghostRef = useRef<THREE.Mesh>(null);

  // Two-point line dragged between observed ↔ true every frame; its on-screen
  // length IS the light-lag story. Built imperatively because <line> fights
  // the SVG intrinsics in TSX.
  const gapLine = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
    const material = new THREE.LineBasicMaterial({
      color: "#ffffff",
      transparent: true,
      opacity: 0.3,
    });
    const line = new THREE.Line(geometry, material);
    line.frustumCulled = false; // endpoints move every frame; skip stale bounds
    return line;
  }, []);

  useEffect(() => {
    const line = gapLine;
    return () => {
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
    };
  }, [gapLine]);

  /** Delay shown in the label; 0 marks the observer ("you are here"). */
  const [labelDelaySeconds, setLabelDelaySeconds] = useState(0);
  // ∞ ⇒ the label populates on the very first frame instead of 150 ms later.
  const labelCooldownRef = useRef(Number.POSITIVE_INFINITY);

  useFrame((_, deltaSeconds) => {
    const st = statesRef.current?.get(body.name);
    if (!st) return;

    const gapX = st.truePosition.x - st.observedPosition.x;
    const gapY = st.truePosition.y - st.observedPosition.y;
    const gapZ = st.truePosition.z - st.observedPosition.z;
    const hasGap = gapX * gapX + gapY * gapY + gapZ * gapZ > NO_GAP_AU_SQUARED;

    solidRef.current?.position.set(st.observedPosition.x, st.observedPosition.y, st.observedPosition.z);
    if (ghostRef.current) {
      ghostRef.current.visible = hasGap;
      ghostRef.current.position.set(st.truePosition.x, st.truePosition.y, st.truePosition.z);
    }

    gapLine.visible = hasGap;
    if (hasGap) {
      const endpoints = gapLine.geometry.getAttribute("position") as THREE.BufferAttribute;
      endpoints.setXYZ(0, st.observedPosition.x, st.observedPosition.y, st.observedPosition.z);
      endpoints.setXYZ(1, st.truePosition.x, st.truePosition.y, st.truePosition.z);
      endpoints.needsUpdate = true;
    }

    labelCooldownRef.current += deltaSeconds;
    if (labelCooldownRef.current >= LABEL_INTERVAL_S) {
      labelCooldownRef.current = 0;
      setLabelDelaySeconds(st.delaySeconds);
    }
  });

  // delaySeconds === 0 only ever happens for the observer itself.
  const delayText =
    labelDelaySeconds === 0 ? "you are here" : formatLightTime(labelDelaySeconds);

  return (
    <>
      {/* Solid = the picture arriving at your eyes now. */}
      <mesh ref={solidRef}>
        <sphereGeometry args={[body.displayRadiusAu, 32, 32]} />
        {body.name === "Sun" ? (
          // The Sun emits. A standard material lit by a light at its own
          // center illuminates nothing (outward faces point away) — the
          // brightest object in the system rendered as a dim pebble until
          // we made it self-luminous, as it deserves.
          <meshBasicMaterial color={body.color} />
        ) : (
          // Planets: sunlit, plus a small self-glow so the outer system
          // (Neptune receives ~0.3% of Earth's sunlight) never vanishes.
          <meshStandardMaterial
            color={body.color}
            emissive={body.color}
            emissiveIntensity={0.22}
          />
        )}
        {/* Html (not troika Text) keeps the app fully offline — no CDN fonts. */}
        <Html
          position={[0, body.displayRadiusAu + 0.06, 0]}
          center
          style={{ pointerEvents: "none", userSelect: "none" }}
        >
          <div
            style={{
              fontFamily: "ui-monospace, Menlo, monospace",
              fontSize: "11px",
              color: "#cfd8ff",
              whiteSpace: "nowrap",
              textShadow: "0 0 4px #000000",
              pointerEvents: "none",
            }}
          >
            {`${body.name} · ${delayText}`}
          </div>
        </Html>
      </mesh>
      {/* Ghost = where the body really is while you watch its past self. */}
      <mesh ref={ghostRef}>
        <sphereGeometry args={[body.displayRadiusAu, 32, 32]} />
        <meshBasicMaterial wireframe color="#ffffff" transparent opacity={0.18} />
      </mesh>
      {/* The gap between the two truths, drawn. */}
      <primitive object={gapLine} />
    </>
  );
}
