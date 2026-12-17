import { memo, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { distToSegment, roundArch, wallFrame, wallLength } from '../geometry';
import { useStore } from '../store';
import { byLevel, LevelGroup } from './LevelGroup';
import type { Opening, Point, Wall, WallFinish } from '../types';
import { wallTexture } from './textures';
import { useDisposable } from './dispose';

/** Height where walls are cut in Build mode. */
export function useViewHeight(level?: number) {
  const screen = useStore((s) => s.screen);
  const view = useStore((s) => s.wallView);
  const cur = useStore((s) => s.level);
  const h = useStore((s) => s.museum?.settings.wallHeight ?? 3.6);
  // lower floors are always drawn whole
  if (screen !== 'build' || view === 'full' || (level !== undefined && level < cur)) return h;
  return 0.25; // low view (the old cut view is gone)
}

function openingPath(o: Opening): THREE.Path {
  const p = new THREE.Path();
  const x0 = o.offset - o.width / 2;
  const x1 = o.offset + o.width / 2;
  const y0 = o.sill;
  if (o.kind === 'arch') {
    const r = o.width / 2;
    const top = Math.max(y0 + 0.1, o.sill + o.height - r);
    p.moveTo(x0, y0);
    p.lineTo(x1, y0);
    p.lineTo(x1, top);
    p.absarc(o.offset, top, r, 0, Math.PI, false);
    p.lineTo(x0, y0);
  } else if (o.kind === 'round-arch') {
    const { r, cy } = roundArch(o);
    p.absarc(o.offset, o.sill + cy, r, 0, Math.PI * 2, false);
  } else {
    p.moveTo(x0, y0);
    p.lineTo(x1, y0);
    p.lineTo(x1, y0 + o.height);
    p.lineTo(x0, y0 + o.height);
    p.lineTo(x0, y0);
  }
  return p;
}

/**
 * One wall: an extruded outline with holes for openings. Colors per side by vertex color.
 * Openings that touch the floor cut the bottom edge. Openings taller than the
 * (cut) wall cut the top edge. Openings that do both split the wall in pieces.
 */
export function buildWallGeometry(w: Wall, all: Opening[], height: number) {
  const len = wallFrame(w).len;
  const ops = [...all].sort((a, b) => a.offset - b.offset).filter((o) => o.sill < height - 0.02);
  const isFloor = (o: Opening) => o.sill < 0.01 && !(o.kind === 'round-arch' && roundArch(o).floorHalf <= 0);
  const isTall = (o: Opening) => o.sill + o.height > height - 0.02;

  // pieces between openings that cut the full height
  const pieces: [number, number][] = [];
  let x = 0;
  for (const o of ops.filter((o) => isFloor(o) && isTall(o))) {
    const [a, b] = span(o);
    if (a > x + 0.02) pieces.push([x, a]);
    x = Math.max(x, b);
  }
  if (len > x + 0.02) pieces.push([x, len]);

  const shapes = pieces.map(([p0, p1]) => {
    const inside = ops.filter((o) => !(isFloor(o) && isTall(o)) && span(o)[0] >= p0 + 0.02 && span(o)[1] <= p1 - 0.02);
    const s = new THREE.Shape();
    s.moveTo(p0, 0);
    let last = p0;
    for (const o of inside.filter(isFloor)) {
      const [x0, x1] = span(o);
      if (x0 < last + 0.02) continue;
      s.lineTo(x0, 0);
      floorOpening(s, o);
      last = x1;
    }
    s.lineTo(p1, 0);
    s.lineTo(p1, height);
    last = p1;
    for (const o of inside.filter((o) => !isFloor(o) && isTall(o)).reverse()) {
      const [x0, x1] = span(o);
      if (x1 > last - 0.02) continue;
      s.lineTo(x1, height);
      s.lineTo(x1, o.sill);
      s.lineTo(x0, o.sill);
      s.lineTo(x0, height);
      last = x0;
    }
    s.lineTo(p0, height);
    s.lineTo(p0, 0);
    for (const o of inside) if (!isFloor(o) && !isTall(o)) s.holes.push(openingPath(o));
    return s;
  });
  const g = new THREE.ExtrudeGeometry(shapes, { depth: w.thickness, bevelEnabled: false, curveSegments: 24 });
  g.translate(0, 0, -w.thickness / 2);
  return paint(g, w);
}

function span(o: Opening): [number, number] {
  return [o.offset - o.width / 2, o.offset + o.width / 2];
}

/** Continue the outline up, over and down an opening that starts at the floor. */
function floorOpening(s: THREE.Shape, o: Opening) {
  const [x0, x1] = span(o);
  if (o.kind === 'arch') {
    const r = o.width / 2;
    const cy = Math.max(0.1, o.height - r);
    s.lineTo(x0, cy);
    s.absarc(o.offset, cy, r, Math.PI, 0, true);
    s.lineTo(x1, 0);
  } else if (o.kind === 'round-arch') {
    const { r, cy, floorHalf } = roundArch(o);
    const aL = Math.atan2(-cy, -floorHalf);
    const aR = Math.atan2(-cy, floorHalf);
    s.lineTo(o.offset - floorHalf, 0);
    s.absarc(o.offset, cy, r, aL, aR, true);
    s.lineTo(o.offset + floorHalf, 0);
  } else {
    s.lineTo(x0, o.height);
    s.lineTo(x1, o.height);
    s.lineTo(x1, 0);
  }
}

function paint(g: THREE.BufferGeometry, w: Wall) {
  const n = g.getAttribute('normal');
  const colors = new Float32Array(n.count * 3);
  const left = new THREE.Color(w.colorLeft);
  const right = new THREE.Color(w.colorRight);
  const edge = left.clone().lerp(right, 0.5).multiplyScalar(0.96);
  for (let i = 0; i < n.count; i++) {
    const z = n.getZ(i);
    const c = z > 0.5 ? left : z < -0.5 ? right : edge;
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

/** Wall pieces between floor openings, used for baseboards. */
export function solidSpans(w: Wall, openings: Opening[], atY: number) {
  const len = wallFrame(w).len;
  const gaps = openings
    .filter((o) => o.sill <= atY && atY <= o.sill + o.height)
    .map((o) => {
      let half = o.width / 2;
      if (o.kind === 'round-arch') {
        const { r, cy } = roundArch(o);
        const dy = atY - cy;
        half = Math.abs(dy) < r ? Math.sqrt(r * r - dy * dy) : 0;
      }
      return [o.offset - half, o.offset + half] as const;
    })
    .filter(([a, b]) => b > a)
    .sort((a, b) => a[0] - b[0]);
  const spans: [number, number][] = [];
  let x = 0;
  for (const [a, b] of gaps) {
    if (a > x + 0.01) spans.push([x, a]);
    x = Math.max(x, b);
  }
  if (len > x + 0.01) spans.push([x, len]);
  return spans;
}

/** Wall UVs are in meters, so repeat = 1 / tile size. */
function surface(f: WallFinish | undefined) {
  const t = wallTexture(f ?? 'plaster');
  for (const m of [t.map, t.normalMap, t.roughnessMap]) m?.repeat.set(1 / t.w, 1 / t.h);
  return t;
}

/** Is this wall end joined to another wall? A free end shows its end face. */
function joined(p: Point, w: Wall, walls: Wall[]) {
  return walls.some((q) => q !== w && distToSegment(p, q.a, q.b).d < q.thickness / 2 + 0.01);
}

const WRAP = 0.006; // the baseboard goes a bit past a free end or a door side, so its end does not flicker with the wall

const WallMesh = memo(function WallMesh({ wall, openings, height, selected, danger, darkTrim, freeA, freeB }: { wall: Wall; openings: Opening[]; height: number; selected: boolean; danger?: boolean; darkTrim: string; freeA: boolean; freeB: boolean }) {
  const geo = useDisposable(() => buildWallGeometry(wall, openings, height), [wall, openings, height]);
  const f = wallFrame(wall);
  const base = useMemo(() => {
    const len = wallLength(wall);
    return solidSpans(wall, openings, 0.04).map(([a, b]) => {
      // at a joined wall end the baseboard stops at the end, else it wraps a little
      const ea = a < 0.001 ? (freeA ? WRAP : 0) : WRAP;
      const eb = b > len - 0.001 ? (freeB ? WRAP : 0) : WRAP;
      return [a - ea, b + eb] as [number, number];
    });
  }, [wall, openings, freeA, freeB]);
  const cap = useMemo(() => solidSpans(wall, openings, height - 0.01), [wall, openings, height]);
  const cut = height < 3;
  const tex = surface(wall.finish);
  return (
    <group position={[wall.a.x, 0, wall.a.z]} rotation={[0, f.angle, 0]}>
      <mesh geometry={geo} castShadow receiveShadow userData={{ pick: { type: 'wall', id: wall.id } }}>
        <meshStandardMaterial vertexColors map={tex.map} normalMap={tex.normalMap ?? null} roughnessMap={tex.roughnessMap ?? null} roughness={tex.roughness} emissive={danger ? '#e0392b' : selected ? '#2f6bff' : '#000'} emissiveIntensity={danger ? 0.35 : selected ? 0.25 : 0} />
      </mesh>
      {height > 0.3 &&
        base.map(([a, b]) => (
          <mesh key={a} position={[(a + b) / 2, 0.04, 0]} receiveShadow>
            <boxGeometry args={[b - a, 0.08, wall.thickness + 0.02]} />
            <meshStandardMaterial color={darkTrim} roughness={0.7} />
          </mesh>
        ))}
      {cut &&
        cap.map(([a, b]) => (
          <mesh key={a} position={[(a + b) / 2, height + 0.005, 0]}>
            <boxGeometry args={[b - a, 0.01, wall.thickness]} />
            <meshBasicMaterial color={selected ? '#2f6bff' : '#57534d'} />
          </mesh>
        ))}
    </group>
  );
});

const POST_LIFT = 0.003;

/** Posts take the color that the walls around them use most. */
function mostCommon(list: string[]) {
  const n = new Map<string, number>();
  for (const c of list) n.set(c.toLowerCase(), (n.get(c.toLowerCase()) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '#e4e1db';
}

/** Point where two walls cross in the middle of both, or null. */
function crossing(p: Wall, q: Wall) {
  const rx = p.b.x - p.a.x, rz = p.b.z - p.a.z;
  const sx = q.b.x - q.a.x, sz = q.b.z - q.a.z;
  const d = rx * sz - rz * sx;
  if (Math.abs(d) < 1e-9) return null;
  const t = ((q.a.x - p.a.x) * sz - (q.a.z - p.a.z) * sx) / d;
  const u = ((q.a.x - p.a.x) * rz - (q.a.z - p.a.z) * rx) / d;
  const e = 1e-3;
  if (t <= e || t >= 1 - e || u <= e || u >= 1 - e) return null; // ends already have posts
  return { x: p.a.x + rx * t, z: p.a.z + rz * t };
}

/** Small square posts where walls meet at a corner, so corners look closed. A free wall end has no post. */
const Posts = memo(function Posts({ walls, height }: { walls: Wall[]; height: number }) {
  const posts = useMemo(() => {
    const map = new Map<string, { x: number; z: number; t: number; colors: string[]; dirs: number[]; corner?: boolean }>();
    const add = (p: Point, w: Wall, t = w.thickness, corner = false) => {
      const k = `${p.x.toFixed(2)},${p.z.toFixed(2)}`;
      const o = map.get(k) ?? { x: p.x, z: p.z, t: 0, colors: [], dirs: [] };
      o.t = Math.max(o.t, t);
      o.colors.push(w.colorLeft, w.colorRight);
      o.dirs.push(Math.atan2(w.b.z - w.a.z, w.b.x - w.a.x));
      if (corner) o.corner = true;
      map.set(k, o);
    };
    for (const w of walls) for (const p of [w.a, w.b]) add(p, w);
    // A wall that ends on the side of another wall (a T): a post hides the overlapping tops.
    for (const w of walls)
      for (const p of [w.a, w.b])
        for (const q of walls) {
          if (q === w) continue;
          const { d, cx, cz } = distToSegment(p, q.a, q.b);
          const atEnd = Math.hypot(cx - q.a.x, cz - q.a.z) < 0.01 || Math.hypot(cx - q.b.x, cz - q.b.z) < 0.01;
          if (d < q.thickness / 2 + 0.01 && !atEnd) add(p, w, Math.max(w.thickness, q.thickness), true);
        }
    // Where two walls cross, a post hides their overlapping tops.
    for (let i = 0; i < walls.length; i++)
      for (let j = i + 1; j < walls.length; j++) {
        const p = crossing(walls[i], walls[j]);
        if (!p) continue;
        add(p, walls[i], walls[i].thickness, true);
        add(p, walls[j], walls[j].thickness, true);
      }
    // A post only where walls meet at an angle. Two walls in one straight line need none.
    const bent = (dirs: number[]) => dirs.some((d) => Math.abs(Math.sin(d - dirs[0])) > 0.05);
    return [...map.values()]
      .filter((o) => o.corner || (o.dirs.length >= 2 && bent(o.dirs)))
      .map((o) => ({ ...o, color: mostCommon(o.colors) }));
  }, [walls]);
  return (
    <>
      {posts.map((p) => (
        // 3 mm taller than the walls: their tops would flicker if they were level
        <mesh key={`${p.x},${p.z}`} position={[p.x, (height + POST_LIFT) / 2, p.z]} castShadow receiveShadow>
          <boxGeometry args={[p.t + 0.04, height + POST_LIFT, p.t + 0.04]} />
          <meshStandardMaterial color={p.color} roughness={0.9} />
        </mesh>
      ))}
    </>
  );
});

export function Walls() {
  const allWalls = useStore((s) => s.museum!.walls);
  const openings = useStore((s) => s.museum!.openings);
  const full = useStore((s) => s.museum!.settings.wallHeight);
  const evening = useStore((s) => s.museum!.settings.lightMood === 'evening');
  const selected = useStore((s) => s.selected);
  const hover = useStore((s) => s.hover);
  const height = useViewHeight();
  const cur = useStore((s) => s.level);
  const levels = useMemo(() => byLevel(allWalls), [allWalls]);
  // Keep the same list for a wall when its openings did not change, so its shape is not built again.
  const prevByWall = useRef<Record<string, Opening[]>>({});
  const byWall = useMemo(() => {
    const map: Record<string, Opening[]> = {};
    for (const o of openings) (map[o.wallId] ??= []).push(o);
    for (const id in map) {
      const old = prevByWall.current[id];
      if (old && old.length === map[id].length && old.every((o, i) => o === map[id][i])) map[id] = old;
    }
    prevByWall.current = map;
    return map;
  }, [openings]);
  return (
    <group>
      {levels.map(([l, walls]) => (
        <LevelGroup key={l} level={l} lift>
          {walls.map((w) => (
            <WallMesh
              key={w.id}
              wall={w}
              openings={byWall[w.id] ?? EMPTY}
              height={l < cur ? full : height}
              selected={selected?.type === 'wall' && selected.id === w.id}
              danger={hover?.type === 'wall' && hover.id === w.id}
              darkTrim={evening ? '#3d3630' : '#5a5750'}
              freeA={!joined(w.a, w, walls)}
              freeB={!joined(w.b, w, walls)}
            />
          ))}
          <Posts walls={walls} height={l < cur ? full : height} />
        </LevelGroup>
      ))}
    </group>
  );
}

const EMPTY: Opening[] = [];
