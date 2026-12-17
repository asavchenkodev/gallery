import { useFrame, useThree } from '@react-three/fiber';
import { memo, useEffect, useMemo, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { bounds, onWall, pointOnWall } from '../geometry';
import { useStore } from '../store';
import { clipToSlab, levelBox, levelHeight, levelY, lv, MAX_LEVELS, SLAB, slabOf, stairShape, underStairHole } from '../levels';
import { useLevelShown } from './LevelGroup';
import type { Exhibit, FloorMaterial, Museum, Skylight, SpotLook } from '../types';
import { floorTexture, skyTexture } from './textures';
import { useDisposable } from './dispose';

export const MOODS = {
  day: {
    sunColor: '#fff3df', sunPower: 3.4, sunElev: 0.95, sunAzim: 0.6,
    hemiSky: '#e6edf7', hemiGround: '#cbb89c', hemi: 1.15,
    env: 0.35, spot: '#fff1dc', spotPower: 14,
    ceiling: '#f5f3ee', background: '#dfe6ee', fog: '#e9e6e0',
  },
  evening: {
    sunColor: '#ffad66', sunPower: 3.2, sunElev: 0.62, sunAzim: 2.3,
    hemiSky: '#d9b89a', hemiGround: '#7a5a44', hemi: 0.85,
    env: 0.22, spot: '#ffcf98', spotPower: 18,
    ceiling: '#8c7c6c', background: '#9f8f95', fog: '#4a4038',
  },
};

// ---------- Floors ----------

function quadsGeometry(rects: [number, number, number, number][], meters: number, y: number) {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (const [x0, z0, x1, z1] of rects) {
    const i = pos.length / 3;
    pos.push(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1);
    uv.push(x0 / meters, -z0 / meters, x1 / meters, -z0 / meters, x1 / meters, -z1 / meters, x0 / meters, -z1 / meters);
    idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const FloorMesh = memo(function FloorMesh({ material, rects, y, top }: { material: FloorMaterial; rects: [number, number, number, number][]; y: number; top?: boolean }) {
  const tex = floorTexture(material);
  const geo = useDisposable(() => quadsGeometry(rects, tex.meters, y), [rects, tex.meters, y]);
  // Painted floor lies just above the main floor. Polygon offset keeps it from flickering far away.
  return (
    <mesh geometry={geo} receiveShadow renderOrder={top ? 1 : 0}>
      <meshStandardMaterial
        map={tex.map}
        normalMap={tex.normalMap ?? null}
        roughnessMap={tex.roughnessMap ?? null}
        roughness={tex.roughness}
        polygonOffset={top}
        polygonOffsetFactor={top ? -2 : 0}
        polygonOffsetUnits={top ? -4 : 0}
      />
    </mesh>
  );
});

export function Floors() {
  const m = useStore((s) => s.museum)!;
  const b = bounds(m);
  const pad = 30;
  // Same list while the size stays the same, so the big floor is not built again on every change.
  const base = useMemo<[number, number, number, number][]>(
    () => [[b.minX - pad, b.minZ - pad, b.maxX + pad, b.maxZ + pad]],
    [b.minX, b.minZ, b.maxX, b.maxZ],
  );
  const grid = m.settings.gridSize;
  const areas = useMemo(
    () =>
      m.floors
        .filter((f) => f.cells.length)
        .map((f) => ({
          id: f.id,
          level: lv(f),
          material: f.material,
          rects: clipToSlab(m, lv(f), f.cells.map((c) => {
            const [i, j] = c.split(',').map(Number);
            return [i * grid, j * grid, (i + 1) * grid, (j + 1) * grid] as [number, number, number, number];
          })),
        })),
    [m.floors, m.walls, m.stairs, grid], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const shown = useLevelShown();
  const H = levelHeight(m);
  const slabs = useMemo(() => [1, 2].map((l) => ({ l, slab: slabOf(m, l) })), [m.walls, m.stairs, m.floors, H]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group>
      <FloorMesh material={m.settings.floor} rects={base} y={0} />
      {slabs.map(({ l, slab }) => slab && shown(l) && <Slab key={l} level={l} slab={slab} material={m.settings.floor} y={l * H} />)}
      {areas.map((a) => shown(a.level) && (
        <FloorMesh key={a.id + a.material} material={a.material} rects={a.rects} y={a.level * H + 0.004} top />
      ))}
    </group>
  );
}

/** Floor of an upper level: a thick plate with holes for stairs. Top is at y. */
function Slab({ level, slab, material, y }: { level: number; slab: NonNullable<ReturnType<typeof slabOf>>; material: FloorMaterial; y: number }) {
  const tex = floorTexture(material);
  const T = 0.3;
  const { geo, mats } = useDisposable(() => {
    const { x0, z0, x1, z1 } = slab.box;
    const sh = new THREE.Shape();
    sh.moveTo(x0, -z0);
    sh.lineTo(x1, -z0);
    sh.lineTo(x1, -z1);
    sh.lineTo(x0, -z1);
    sh.lineTo(x0, -z0);
    for (const h of slab.holes) sh.holes.push(rectPath(h.box));
    const geo = new THREE.ExtrudeGeometry(sh, { depth: T, bevelEnabled: false });
    const map = tex.map.clone();
    map.repeat.set(1 / tex.meters, 1 / tex.meters);
    map.needsUpdate = true;
    const mats = [
      new THREE.MeshStandardMaterial({ map, roughness: tex.roughness }),
      new THREE.MeshStandardMaterial({ color: '#ece8e1', roughness: 0.9 }),
    ];
    return { geo, mats };
  }, [slab, material], ({ geo, mats }) => {
    geo.dispose();
    for (const m of mats) {
      m.map?.dispose(); // the cloned texture
      m.dispose();
    }
  });
  // extruded along +z, turned flat: top face ends at y
  return <mesh geometry={geo} material={mats} position={[0, y - T, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow castShadow userData={{ floorLevel: level }} />;
}

/** Rectangle hole path in shape space (x, -z). */
function rectPath(r: { x0: number; z0: number; x1: number; z1: number }) {
  const p = new THREE.Path();
  p.moveTo(r.x0, -r.z1);
  p.lineTo(r.x1, -r.z1);
  p.lineTo(r.x1, -r.z0);
  p.lineTo(r.x0, -r.z0);
  p.lineTo(r.x0, -r.z1);
  return p;
}

// ---------- Ceiling and skylights ----------

function clipLine(px: number, pz: number, dx: number, dz: number, x0: number, z0: number, x1: number, z1: number) {
  let t0 = -1e9, t1 = 1e9;
  for (const [p, d, lo, hi] of [[px, dx, x0, x1], [pz, dz, z0, z1]] as const) {
    if (Math.abs(d) < 1e-9) {
      if (p < lo || p > hi) return null;
    } else {
      let a = (lo - p) / d, b = (hi - p) / d;
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a);
      t1 = Math.min(t1, b);
    }
  }
  return t1 > t0 ? [t0, t1] : null;
}

/** Diagonal lattice bars inside a grid skylight. Their shadow makes the sun pattern. */
function Lattice({ s, y }: { s: Skylight; y: number }) {
  const bars = useMemo(() => {
    const out: { x: number; z: number; len: number; rot: number }[] = [];
    const x0 = s.center.x - s.width / 2, x1 = s.center.x + s.width / 2;
    const z0 = s.center.z - s.depth / 2, z1 = s.center.z + s.depth / 2;
    const step = 0.6;
    const reach = (s.width + s.depth) / 2 + step;
    for (const dir of [1, -1]) {
      const dx = Math.SQRT1_2, dz = dir * Math.SQRT1_2;
      const nx = -dz, nz = dx;
      for (let c = -reach; c <= reach; c += step) {
        const px = s.center.x + nx * c, pz = s.center.z + nz * c;
        const t = clipLine(px, pz, dx, dz, x0, z0, x1, z1);
        if (!t) continue;
        const len = t[1] - t[0];
        const mid = (t[0] + t[1]) / 2;
        out.push({ x: px + dx * mid, z: pz + dz * mid, len, rot: -Math.atan2(dz, dx) });
      }
    }
    return out;
  }, [s]);
  return (
    <group>
      {bars.map((b, i) => (
        <mesh key={i} position={[b.x, y, b.z]} rotation={[0, b.rot, 0]} castShadow>
          <boxGeometry args={[b.len, 0.08, 0.04]} />
          <meshStandardMaterial color="#f2f2f0" roughness={0.6} />
        </mesh>
      ))}
    </group>
  );
}

export function Ceiling() {
  const m = useStore((s) => s.museum)!;
  const mood = MOODS[m.settings.lightMood];
  const h = m.settings.wallHeight;
  const depth = SLAB - 0.03; // a bit thinner than the floor above, so their tops never flicker
  const levels = useDisposable(
    () => Array.from({ length: MAX_LEVELS }, (_, l) => ceilingGeometry(m, depth, l)).map((c, l) => c && { ...c, y: levelY(m, l) + h }),
    [m.walls, m.floors, m.skylights, m.stairs, h],
    (list) => list.forEach((c) => c?.geo.dispose()),
  );
  return (
    <group>
      {levels.map(
        (c, l) =>
          c && (
            <group key={l} position={[0, c.y - h, 0]}>
              <mesh geometry={c.geo} position={[0, h, 0]} rotation={[-Math.PI / 2, 0, 0]} castShadow receiveShadow>
                <meshStandardMaterial color={mood.ceiling} emissive={mood.ceiling} emissiveIntensity={0.25} roughness={0.95} side={THREE.DoubleSide} />
              </mesh>
              {c.lights.map((s) =>
                s.kind === 'grid' ? (
                  <Lattice key={s.id} s={s} y={h + depth - 0.05} />
                ) : (
                  <mesh key={s.id} position={[s.center.x, h - 0.02, s.center.z]} rotation={[Math.PI / 2, 0, 0]}>
                    <torusGeometry args={[s.width / 2 + 0.12, 0.025, 8, 64]} />
                    <meshStandardMaterial color="#fff" emissive="#ffe2b8" emissiveIntensity={1.4} />
                  </mesh>
                ),
              )}
            </group>
          ),
      )}
      <Rails museum={m} />
    </group>
  );
}

/** Ceiling of one floor: a box over its walls with holes for skylights and stairs going up. */
function ceilingGeometry(m: Museum, depth: number, level: number) {
  const b = levelBox(m, level);
  if (!b) return null;
  const pad = 0.3;
  const x0 = b.x0 - pad, x1 = b.x1 + pad, z0 = b.z0 - pad, z1 = b.z1 + pad;
  const s = new THREE.Shape();
  // shape is in (x, -z) because we rotate it flat
  s.moveTo(x0, -z0);
  s.lineTo(x1, -z0);
  s.lineTo(x1, -z1);
  s.lineTo(x0, -z1);
  s.lineTo(x0, -z0);
  const lights: Skylight[] = [];
  const holes = (m.stairs ?? []).filter((st) => st.level === level).map((st) => stairShape(st, m).box);
  // The hole is 1 cm wider than the hole in the floor above. Its sides then hide inside that floor and do not flicker.
  const G = 0.01;
  for (const r of holes) s.holes.push(rectPath({ x0: r.x0 - G, z0: r.z0 - G, x1: r.x1 + G, z1: r.z1 + G }));
  for (const k of m.skylights) {
    if (lv(k) !== level) continue;
    const hx = k.kind === 'round' ? k.width / 2 : k.width / 2;
    const hz = k.kind === 'round' ? k.width / 2 : k.depth / 2;
    if (k.center.x - hx < x0 + 0.1 || k.center.x + hx > x1 - 0.1 || k.center.z - hz < z0 + 0.1 || k.center.z + hz > z1 - 0.1) continue;
    if (holes.some((r) => k.center.x + hx > r.x0 && k.center.x - hx < r.x1 && k.center.z + hz > r.z0 && k.center.z - hz < r.z1)) continue;
    if (lights.some((o) => Math.abs(o.center.x - k.center.x) < (hx + o.width / 2) && Math.abs(o.center.z - k.center.z) < (hz + (o.kind === 'round' ? o.width : o.depth) / 2))) continue;
    const p = new THREE.Path();
    if (k.kind === 'round') p.absarc(k.center.x, -k.center.z, hx, 0, Math.PI * 2, true);
    else {
      p.moveTo(k.center.x - hx, -k.center.z + hz);
      p.lineTo(k.center.x - hx, -k.center.z - hz);
      p.lineTo(k.center.x + hx, -k.center.z - hz);
      p.lineTo(k.center.x + hx, -k.center.z + hz);
      p.lineTo(k.center.x - hx, -k.center.z + hz);
    }
    s.holes.push(p);
    lights.push(k);
  }
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 48 });
  return { geo, lights };
}

/** Thin ceiling rails with a small spot fixture above each postcard. */
function Rails({ museum }: { museum: Museum }) {
  const h = museum.settings.wallHeight;
  const items = useMemo(() => {
    const out: { x: number; y: number; z: number; angle: number }[] = [];
    for (const e of museum.exhibits) {
      if (e.light === false) continue;
      const pl = onWall(e);
      const w = pl && museum.walls.find((w) => w.id === pl.wallId);
      if (!pl || !w) continue;
      const p = pointOnWall(w, pl.offset, pl.side, 1.1);
      if (underStairHole(museum, lv(w), p)) continue; // no ceiling here, so no rail
      out.push({ ...p, y: h + levelY(museum, lv(w)) });
    }
    return out;
  }, [museum.exhibits, museum.walls, museum.stairs]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group>
      {items.map((p, i) => (
        <group key={i} position={[p.x, p.y, p.z]} rotation={[0, p.angle, 0]}>
          <mesh position={[0, -0.03, 0]}>
            <boxGeometry args={[1.2, 0.03, 0.04]} />
            <meshStandardMaterial color="#d9d7d2" roughness={0.5} />
          </mesh>
          <mesh position={[0, -0.12, 0]}>
            <cylinderGeometry args={[0.01, 0.01, 0.16]} />
            <meshStandardMaterial color="#cfccc6" />
          </mesh>
          {/* the lamp points back to the wall, at the postcard */}
          <mesh position={[0, -0.22, -0.05]} rotation={[0.9, 0, 0]}>
            <cylinderGeometry args={[0.045, 0.035, 0.14, 16]} />
            <meshStandardMaterial color="#efedea" roughness={0.4} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

// ---------- Sky and lights ----------

export function SkyDome() {
  const mood = useStore((s) => s.museum!.settings.lightMood);
  return (
    <mesh scale={300} rotation={[0, mood === 'day' ? 0 : 1, 0]}>
      <sphereGeometry args={[1, 32, 16]} />
      <meshBasicMaterial map={skyTexture(mood)} side={THREE.BackSide} fog={false} toneMapped={false} />
    </mesh>
  );
}

const SPOTS = 8;

export const SPOT_DEFAULTS: SpotLook = { power: 1, angle: 0.42, softness: 0.75 };

/** Spotlight look of one postcard. */
export function spotOf(e: Exhibit): SpotLook {
  return { ...SPOT_DEFAULTS, ...e.spot };
}

export function Lighting({ visit }: { visit: boolean }) {
  const mood = MOODS[useStore((s) => s.museum!.settings.lightMood)];
  const { scene, gl, camera } = useThree();
  const sun = useRef<THREE.DirectionalLight>(null!);
  const spots = useRef<(THREE.SpotLight | null)[]>([]);

  useEffect(() => {
    const pm = new THREE.PMREMGenerator(gl);
    const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    return () => {
      scene.environment = null;
      env.dispose();
      pm.dispose();
    };
  }, [gl, scene]);

  useEffect(() => {
    scene.environmentIntensity = mood.env;
    scene.background = new THREE.Color(visit ? mood.background : '#ebe8e2');
  }, [scene, mood, visit]);

  // Sun and its shadow box follow the museum size.
  const b = useStore(useShallow((s) => bounds(s.museum!)));
  const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
  const r = Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + 3;
  const dir = new THREE.Vector3(Math.cos(mood.sunElev) * Math.sin(mood.sunAzim), Math.sin(mood.sunElev), Math.cos(mood.sunElev) * Math.cos(mood.sunAzim));
  useEffect(() => {
    const l = sun.current;
    l.target.position.set(cx, 0, cz);
    l.target.updateMatrixWorld();
    const c = l.shadow.camera;
    c.left = c.bottom = -r;
    c.right = c.top = r;
    c.near = 1;
    c.far = 80;
    c.updateProjectionMatrix();
  }, [cx, cz, r]);

  // Spotlights go to the postcards nearest to the camera.
  const timer = useRef(0);
  useFrame((_, dt) => {
    timer.current -= dt;
    if (timer.current > 0) return;
    timer.current = 0.25;
    const state = useStore.getState().museum!;
    const cam = camera.position;
    const list = state.exhibits
      .map((e) => {
        if (e.light === false) return null;
        const pl = onWall(e);
        const w = pl && state.walls.find((w) => w.id === pl.wallId);
        if (!pl || !w) return null;
        const p = pointOnWall(w, pl.offset, pl.side, 0);
        const f = pointOnWall(w, pl.offset, pl.side, 1.1);
        if (underStairHole(state, lv(w), f)) return null; // no ceiling for the lamp
        const ly = levelY(state, lv(w));
        return { p, f, ly, look: spotOf(e), h: pl.height + ly, d: (p.x - cam.x) ** 2 + (p.z - cam.z) ** 2 + ((ly + 1.6 - cam.y) * 3) ** 2 };
      })
      .filter((x) => x !== null)
      .sort((a, b) => a.d - b.d);
    const H = state.settings.wallHeight;
    spots.current.forEach((s, i) => {
      if (!s) return;
      const it = list[i];
      if (!it) {
        s.intensity = 0;
        return;
      }
      s.intensity = mood.spotPower * it.look.power;
      s.angle = it.look.angle;
      s.penumbra = it.look.softness;
      s.position.set(it.f.x, it.ly + H - 0.25, it.f.z);
      s.target.position.set(it.p.x, it.h, it.p.z);
      s.target.updateMatrixWorld();
    });
  });

  return (
    <>
      <hemisphereLight args={[mood.hemiSky, mood.hemiGround, mood.hemi]} />
      <directionalLight
        ref={sun}
        color={mood.sunColor}
        intensity={mood.sunPower}
        position={[cx + dir.x * 40, dir.y * 40, cz + dir.z * 40]}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.05}
      />
      {Array.from({ length: SPOTS }, (_, i) => (
        <spotLight
          key={i}
          ref={(l) => {
            spots.current[i] = l;
          }}
          color={mood.spot}
          intensity={0}
          angle={0.42}
          penumbra={0.75}
          distance={9}
          decay={1.6}
        />
      ))}
    </>
  );
}
