import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { EffectComposer, N8AO } from '@react-three/postprocessing';
import * as THREE from 'three';
import { useStore } from '../store';
import { BuildControls } from './BuildControls';
import { DecorItems } from './Decor';
import { Exhibits, Plaques } from './Exhibits';
import { Ceiling, Floors, Lighting } from './Room';
import { Outside } from './Outside';
import { Walls } from './Walls';
import { Stairs } from './Stairs';
import { WalkControls } from './WalkControls';

export function Scene() {
  const screen = useStore((s) => s.screen);
  const soft = useStore((s) => s.walk.softShadows);
  const visit = screen === 'visit';
  return (
    <Canvas
      shadows={{ type: THREE.PCFShadowMap }}
      dpr={[1, 2]}
      camera={{ fov: 45, near: 0.1, far: 800, position: [10, 14, 10] }}
      gl={{ antialias: true, toneMapping: THREE.AgXToneMapping, toneMappingExposure: 1.1 }}
    >
      <ShadowUpdates />
      <Capture />
      <Lighting visit={visit} />
      <Floors />
      <Walls />
      <Exhibits />
      <Plaques />
      <DecorItems />
      <Stairs />
      {visit && <Ceiling />}
      {visit && <Outside />}
      {visit ? <WalkControls /> : <BuildControls />}
      {visit && soft && <FpsWatch />}
      {visit && soft && (
        <EffectComposer multisampling={4}>
          <N8AO halfRes aoRadius={0.6} intensity={2.2} distanceFalloff={0.6} quality="medium" />
        </EffectComposer>
      )}
    </Canvas>
  );
}

/** Soft shadows cost a lot on slow PCs. After a few seconds, check the frame rate once. */
function FpsWatch() {
  const t = useRef({ time: 0, frames: 0, done: false });
  useFrame((_, dt) => {
    const w = t.current;
    if (w.done) return;
    w.time += dt;
    if (w.time < 3) return; // the first seconds load things, skip them
    w.frames++;
    if (w.time < 8) return;
    w.done = true;
    const fps = w.frames / (w.time - 3);
    if (fps < 30) useStore.getState().set({ lowFps: true });
  });
  return null;
}

/**
 * The scene stands still most of the time, so the sun shadow is not drawn again every frame.
 * It is drawn again after a change, and a few times a second for things that move a little (cats, models that load).
 */
function ShadowUpdates() {
  const gl = useThree((s) => s.gl);
  const t = useRef(0);
  useEffect(() => {
    const sm = gl.shadowMap;
    sm.autoUpdate = false;
    sm.needsUpdate = true;
    const unsub = useStore.subscribe((s, p) => {
      if (s.museum !== p.museum || s.level !== p.level || s.screen !== p.screen || s.wallView !== p.wallView || s.lampOff !== p.lampOff || s.poke !== p.poke)
        sm.needsUpdate = true;
    });
    return () => {
      unsub();
      sm.autoUpdate = true;
    };
  }, [gl]);
  useFrame((_, dt) => {
    t.current += dt;
    if (t.current < 0.5) return;
    t.current = 0;
    gl.shadowMap.needsUpdate = true;
  });
  return null;
}

let capture: (() => HTMLCanvasElement) | null = null;

/** Draw one frame now and return the canvas. Read it right away: the picture is gone after this task. */
export const captureScene = () => capture?.() ?? null;

function Capture() {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    capture = () => {
      gl.render(scene, camera);
      return gl.domElement;
    };
    return () => {
      capture = null;
    };
  }, [gl, scene, camera]);
  return null;
}
