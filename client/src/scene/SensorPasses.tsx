/**
 * COSMETIC SENSORS — NVG / FLIR / CRT post-processing looks.
 *
 * The physics underneath stays exact — even our fantasy night-vision can't
 * change what the light says. These passes only repaint the photons the
 * scene already produced: retimed luminance, regraded color, added grain.
 * Scrub to 1888 and "NVG" shows you a 19th-century sky through a 20th-
 * century tube; that contradiction is the point — instrumentation lies
 * prettily, the retarded-position solver does not.
 *
 * DESIGN: ONE ShaderPass with a uMode switch (0 passthrough · 1 NVG ·
 * 2 FLIR · 3 CRT) instead of a pass per look. A mode change is a single
 * uniform assignment through a ref — no composer rebuild, no target
 * reallocaton, no GC churn on the keybind.
 *
 * RENDER OWNERSHIP: registering useFrame at priority > 0 tells R3F to stop
 * auto-rendering and hands us the frame. That switch is GLOBAL for the
 * Canvas — so at mode 0 we do NOT skip composer.render() and let R3F draw
 * (nothing would: auto-render stays off while any positive-priority
 * subscriber lives); mode 0 renders as a straight passthrough blit, one
 * fullscreen texture copy, which costs ~nothing next to the alternatives.
 * Everything else keeps working because it runs EARLIER in the same frame:
 * ClockDriver ticks sim time at priority 0, drei's OrbitControls updates
 * the camera at -1 — both land before our composer.render() sees them.
 */
import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Vector2 } from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";

/** HUD labels for modes 0..3 — App reads this so there is one name table. */
export const SENSOR_MODE_LABELS = ["NORMAL", "NVG", "FLIR", "CRT"] as const;

const SensorShader = {
  uniforms: {
    tDiffuse: { value: null },
    uMode: { value: 0 },
    /** Wall-clock seconds since mount: sensor artifacts animate even while
        the universe is paused — they're electronics, not physics. */
    uTime: { value: 0 },
    // Vector2 so the resize effect can .set() it in place (a plain array
    // has no .set — and UniformsUtils.clone preserves the Vector2 type).
    uResolution: { value: new Vector2(1, 1) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform int uMode;
    uniform float uTime;
    uniform vec2 uResolution;
    varying vec2 vUv;

    // Rec.709 relative luminance — the "brightness" every look below re-grades.
    // NAMED relLuma, NOT luminance: three.js injects its own luminance(const in vec3)
    // into every ShaderMaterial's prefix, and a same-name-different-qualifiers
    // redeclaration is a hard GLSL compile error (the black-canvas bug of
    // 2026-08-26 — the whole pass silently rendered nothing).
    float relLuma(vec3 c) {
      return dot(c, vec3(0.2126, 0.7152, 0.0722));
    }

    // Cheap hash noise, seeded per-pixel AND per-frame via uTime.
    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    // MODE 1 · NIGHT VISION: crush the frame onto one green phosphor,
    // lift the shadows (tubes amplify hard), roll animated grain over it,
    // and vignette like an intensifier that never quite edges evenly.
    vec3 nvg(vec3 src) {
      float lum = clamp(relLuma(src) * 1.35, 0.0, 1.0);
      float boosted = pow(lum, 0.85);
      vec3 col = vec3(boosted * 0.18, boosted, boosted * 0.22);
      float g = hash12(vUv * uResolution + fract(uTime * 61.7) * 913.0);
      col += (g - 0.5) * 0.14;
      float d = distance(vUv, vec2(0.5)) * 1.41421356; // 0 center -> 1 corner
      col *= 1.0 - smoothstep(0.35, 1.05, d);
      return col;
    }

    // MODE 2 · FLIR IRONBOW: thermal cameras paint heat as color. Luminance
    // stands in for temperature, pushed through a contrast S-curve (Hermite)
    // so mids separate like a hot pavement at 3am, then mapped along the
    // classic black -> purple -> orange -> white ironbow gradient.
    vec3 flir(vec3 src) {
      float lum = clamp(relLuma(src), 0.0, 1.0);
      lum = lum * lum * (3.0 - 2.0 * lum);
      if (lum < 0.45)      return mix(vec3(0.00, 0.00, 0.00), vec3(0.30, 0.02, 0.46), lum / 0.45);
      else if (lum < 0.75) return mix(vec3(0.30, 0.02, 0.46), vec3(1.00, 0.42, 0.05), (lum - 0.45) / 0.30);
      else                 return mix(vec3(1.00, 0.42, 0.05), vec3(1.08, 1.04, 0.95), (lum - 0.75) / 0.25);
    }

    // MODE 3 · CRT: scanlines sin(uv.y * resolution.y * PI) modulating
    // brightness one cycle every two pixel rows, a slight RGB channel shift
    // (the beam never lands three times on exactly the same column), and a
    // subtle flicker — all cosmetic, all honest about being fake.
    vec3 crt(vec2 uv) {
      float shift = 1.2 / uResolution.x;
      vec3 col;
      col.r = texture2D(tDiffuse, uv + vec2(shift, 0.0)).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - vec2(shift, 0.0)).b;
      col *= 0.86 + 0.14 * sin(uv.y * uResolution.y * 3.14159265);
      col *= 1.0 + 0.02 * sin(uTime * 73.0);
      return col;
    }

    void main() {
      vec4 src = texture2D(tDiffuse, vUv);
      vec3 col;
      if (uMode == 1)      col = nvg(src.rgb);
      else if (uMode == 2) col = flir(src.rgb);
      else if (uMode == 3) col = crt(vUv);
      else                 col = src.rgb;
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

interface Props {
  /** 0 NORMAL · 1 NVG · 2 FLIR · 3 CRT — changes are uniform writes only. */
  mode: number;
}

export function SensorPasses({ mode }: Props) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);

  const composerRef = useRef<EffectComposer | null>(null);
  const passRef = useRef<ShaderPass | null>(null);

  // Latest mode readable from effects without re-running them.
  const modeRef = useRef(mode);
  modeRef.current = mode;

  // Build ONCE per (renderer, scene, camera) — deliberately NOT per mode or
  // per resize. Cleanup disposes the composer's render targets; StrictMode's
  // double-mount therefore leaves zero targets behind.
  useEffect(() => {
    const composer = new EffectComposer(gl);
    composer.addPass(new RenderPass(scene, camera));
    const pass = new ShaderPass(SensorShader);
    pass.uniforms.uMode.value = modeRef.current; // survive mid-session remounts
    composer.addPass(pass);
    // OutputPass applies tone mapping + linear→sRGB. Without it the final
    // blit writes linear light straight to the canvas — the whole universe
    // renders ~4× darker than authored (second half of the black-canvas bug).
    composer.addPass(new OutputPass());
    composer.setSize(size.width, size.height);
    composerRef.current = composer;
    passRef.current = pass;
    return () => {
      // three@0.180 EffectComposer.dispose() frees RTs + copyPass but NOT
      // added passes — dispose our ShaderPass (material + fsQuad) explicitly.
      pass.dispose();
      composer.dispose();
      composerRef.current = null;
      passRef.current = null;
    };
    // Size is deliberately absent from these deps — viewport changes are
    // handled by the resize effect below and must NOT rebuild the composer.
  }, [gl, scene, camera]);

  // Resize: retarget the composer's buffers + the shader's pixel metrics
  // (scanline density and grain both key off uResolution).
  useEffect(() => {
    composerRef.current?.setSize(size.width, size.height);
    const res = passRef.current?.uniforms.uResolution.value;
    if (res instanceof Vector2) res.set(size.width, size.height);
  }, [size.width, size.height]);

  // Mode flips are ONE uniform write — no rebuild by design.
  useEffect(() => {
    const pass = passRef.current;
    if (pass) pass.uniforms.uMode.value = mode;
  }, [mode]);

  // Priority 1 REPLACES R3F's automatic render for the whole Canvas —
  // this call IS the frame. uTime accumulates wall dt imperatively.
  useFrame((_, dt) => {
    const composer = composerRef.current;
    const pass = passRef.current;
    if (!composer || !pass) return;
    pass.uniforms.uTime.value += dt;
    composer.render(dt);
  }, 1);

  return null;
}
