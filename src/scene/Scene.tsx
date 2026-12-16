import { Canvas } from '@react-three/fiber';
import { EffectComposer, N8AO } from '@react-three/postprocessing';
import * as THREE from 'three';
import { useStore } from '../store';
import { BuildControls } from './BuildControls';
import { DecorItems } from './Decor';
import { Exhibits, Plaques } from './Exhibits';
import { Ceiling, Floors, Lighting, SkyDome } from './Room';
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
      gl={{ antialias: true, preserveDrawingBuffer: true, toneMapping: THREE.AgXToneMapping, toneMappingExposure: 1.1 }}
    >
      <Lighting visit={visit} />
      <Floors />
      <Walls />
      <Exhibits />
      <Plaques />
      <DecorItems />
      <Stairs />
      {visit && <Ceiling />}
      {visit && <SkyDome />}
      {visit ? <WalkControls /> : <BuildControls />}
      {visit && soft && (
        <EffectComposer multisampling={4}>
          <N8AO aoRadius={0.6} intensity={2.2} distanceFalloff={0.6} quality="medium" />
        </EffectComposer>
      )}
    </Canvas>
  );
}
