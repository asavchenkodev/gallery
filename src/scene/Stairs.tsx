import { useMemo } from 'react';
import * as THREE from 'three';
import { useDisposable } from './dispose';
import { holeRails, levelY, stairGlass, stairProblems, stairShape, type Step } from '../levels';
import { useStore } from '../store';
import type { Museum, Stair } from '../types';
import { LevelGroup } from './LevelGroup';
import { floorTexture } from './textures';

/** One step. Boxes are solid down to the floor, like a built stair. Spiral steps are thin wedges. */
function StepMesh({ s, rise, mat }: { s: Step; rise: number; mat: THREE.Material }) {
  const wedge = useDisposable(() => {
    if (s.shape !== 'sector') return null;
    const sh = new THREE.Shape();
    // shape in (x, -z), turned flat later
    const pt = (a: number, r: number) => new THREE.Vector2(Math.cos(a) * r, -Math.sin(a) * r);
    sh.moveTo(pt(s.a0, s.r0).x, pt(s.a0, s.r0).y);
    sh.lineTo(pt(s.a0, s.r1).x, pt(s.a0, s.r1).y);
    sh.absarc(0, 0, s.r1, -s.a0, -s.a1, true);
    sh.lineTo(pt(s.a1, s.r0).x, pt(s.a1, s.r0).y);
    sh.absarc(0, 0, s.r0, -s.a1, -s.a0, false);
    return new THREE.ExtrudeGeometry(sh, { depth: 0.06, bevelEnabled: false, curveSegments: 6 });
  }, [s], (g) => g?.dispose());
  if (s.shape === 'rect') {
    const h = s.top;
    return (
      <mesh position={[s.x, h / 2, s.z]} material={mat} castShadow receiveShadow>
        <boxGeometry args={[s.w, h, s.d]} />
      </mesh>
    );
  }
  void rise;
  return <mesh geometry={wedge!} position={[s.x, s.top - 0.06, s.z]} rotation={[-Math.PI / 2, 0, 0]} material={mat} castShadow receiveShadow />;
}

const GLASS_H = 0.95;
const glassMat = new THREE.MeshStandardMaterial({ color: '#cfe3e6', transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide });

export function StairMesh({ st, museum, ghost, selected, danger }: { st: Stair; museum: Museum; ghost?: boolean; selected?: boolean; danger?: boolean }) {
  const sh = useMemo(() => stairShape(st, museum), [st, museum.settings.wallHeight]); // eslint-disable-line react-hooks/exhaustive-deps
  const wood = floorTexture('light-oak');
  const mat = useDisposable(
    () =>
      new THREE.MeshStandardMaterial({
        map: wood.map,
        color: '#e8d6bd',
        roughness: 0.6,
        transparent: ghost,
        opacity: ghost ? 0.5 : 1,
        emissive: new THREE.Color(danger ? '#e0392b' : selected ? '#2f6bff' : '#000'),
        emissiveIntensity: danger ? 0.35 : selected ? 0.25 : 0,
      }),
    [wood.map, ghost, selected, danger],
  );
  const spiral = sh.steps[0]?.shape === 'sector' ? sh.steps[0] : null;
  const glass = useMemo(() => stairGlass(st, museum), [st, museum.settings.wallHeight]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group userData={ghost ? undefined : { pick: { type: 'stair', id: st.id } }}>
      {sh.steps.map((s, i) => (
        // key by shape: a box step and a spiral step are different meshes (reusing one made the stairs invisible)
        <StepMesh key={`${st.kind}-${i}`} s={s} rise={sh.rise} mat={mat} />
      ))}
      {glass.map((g, i) => {
        const len = Math.hypot(g.b.x - g.a.x, g.b.z - g.a.z);
        return (
          <mesh key={`g${i}`} position={[(g.a.x + g.b.x) / 2, g.bottom + GLASS_H / 2, (g.a.z + g.b.z) / 2]} rotation={[0, -Math.atan2(g.b.z - g.a.z, g.b.x - g.a.x), 0]} material={glassMat} renderOrder={2}>
            <boxGeometry args={[len + 0.002, GLASS_H, 0.012]} />
          </mesh>
        );
      })}
      {spiral && (
        <mesh position={[spiral.x, sh.rise / 2, spiral.z]} castShadow>
          <cylinderGeometry args={[0.1, 0.1, sh.rise + 1, 20]} />
          <meshStandardMaterial color="#3a3632" metalness={0.5} roughness={0.4} transparent={ghost} opacity={ghost ? 0.5 : 1} />
        </mesh>
      )}
    </group>
  );
}

/** Rails around stair holes, so you do not fall down. */
function Rails({ museum }: { museum: Museum }) {
  const rails = useMemo(() => holeRails(museum), [museum.stairs, museum.walls, museum.settings.wallHeight]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      {rails.map((r, i) => {
        const len = Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z);
        const ang = -Math.atan2(r.b.z - r.a.z, r.b.x - r.a.x);
        return (
          <LevelGroup key={i} level={r.level} lift>
            <group position={[(r.a.x + r.b.x) / 2, 0, (r.a.z + r.b.z) / 2]} rotation={[0, ang, 0]} userData={{ noPick: true }}>
              <mesh position={[0, 1.0, 0]} castShadow>
                <boxGeometry args={[len, 0.05, 0.06]} />
                <meshStandardMaterial color="#a2774c" roughness={0.5} />
              </mesh>
              <mesh position={[0, 0.5, 0]}>
                <boxGeometry args={[len, 0.9, 0.015]} />
                <meshStandardMaterial color="#dfe9ee" transparent opacity={0.25} roughness={0.1} depthWrite={false} />
              </mesh>
            </group>
          </LevelGroup>
        );
      })}
    </>
  );
}

/** Green or red marks at the bottom and top of the selected stairs: can you walk there? */
function Ends({ st, museum }: { st: Stair; museum: Museum }) {
  const sh = stairShape(st, museum);
  const bad = stairProblems(st, museum).length > 0;
  const color = bad ? '#e0392b' : '#2f9e6b';
  const top = levelY(museum, st.level + 1) - levelY(museum, st.level);
  return (
    <>
      {[
        { p: sh.entry, y: 0.03 },
        { p: sh.exit, y: top + 0.03 },
      ].map(({ p, y }, i) => (
        <mesh key={i} position={[p.x, y, p.z]} rotation={[-Math.PI / 2, 0, 0]} userData={{ noPick: true }}>
          <ringGeometry args={[0.18, 0.26, 32]} />
          <meshBasicMaterial color={color} depthTest={false} />
        </mesh>
      ))}
    </>
  );
}

export function Stairs() {
  const m = useStore((s) => s.museum)!;
  const sel = useStore((s) => s.selected);
  const hover = useStore((s) => s.hover);
  const build = useStore((s) => s.screen === 'build');
  return (
    <group>
      {(m.stairs ?? []).map((st) => (
        <LevelGroup key={st.id} level={st.level} lift>
          <StairMesh st={st} museum={m} selected={build && sel?.type === 'stair' && sel.id === st.id} danger={hover?.type === 'stair' && hover.id === st.id} />
          {build && sel?.type === 'stair' && sel.id === st.id && <Ends st={st} museum={m} />}
        </LevelGroup>
      ))}
      <Rails museum={m} />
    </group>
  );
}
