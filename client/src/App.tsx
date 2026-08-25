import { Canvas } from "@react-three/fiber";
import { CameraRig } from "./scene/CameraRig";
import { SolarSystem } from "./scene/SolarSystem";
import { ClockDriver } from "./scene/ClockDriver";
import { ControlPanel } from "./ui/ControlPanel";
import { DelayPanel } from "./ui/DelayPanel";
import { InfoCard } from "./ui/InfoCard";
import { EARTH } from "./physics/bodies";

/** The observer of Phase 1: you, standing conceptually on Earth. */
export const OBSERVER_BODY = EARTH;

export default function App() {
  return (
    <div style={{ width: "100%", height: "100%", position: "relative" }}>
      <Canvas camera={{ position: [0, 10, 18], fov: 45 }} gl={{ antialias: true }}>
        <color attach="background" args={["#020208"]} />
        <ambientLight intensity={0.25} />
        {/* The Sun IS the light source: intensity tuned for AU-scale scene units. */}
        <pointLight position={[0, 0, 0]} intensity={4000} decay={2} />
        {/* ONE rAF driver for the whole app — the scene and UI both read its clock. */}
        <ClockDriver />
        {/* Anchors the gaze on Earth once, then hands the camera to the user. */}
        <CameraRig />
        <SolarSystem observer={OBSERVER_BODY} />
      </Canvas>
      <InfoCard />
      <ControlPanel />
      <DelayPanel observer={OBSERVER_BODY} />
    </div>
  );
}
