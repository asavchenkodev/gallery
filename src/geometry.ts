import type { Exhibit, Museum, Opening, Point, Side, Wall, WallPlacement } from './types';

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export const snap = (v: number, grid: number) => Math.round(v / grid) * grid;

export const wallLength = (w: Wall) => Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z);

/** Unit direction a -> b and the normal of the "left" side. */
export function wallFrame(w: Wall) {
  const len = wallLength(w) || 1;
  const dx = (w.b.x - w.a.x) / len;
  const dz = (w.b.z - w.a.z) / len;
  // Rotation about Y that turns local +X into (dx, dz).
  const angle = -Math.atan2(dz, dx);
  // Local +Z after that rotation is the "left" side normal.
  return { len, dx, dz, nx: -dz, nz: dx, angle };
}

export const sideSign = (side: Side) => (side === 'left' ? 1 : -1);

/** World position of a point on a wall face. */
export function pointOnWall(w: Wall, offset: number, side: Side, out = 0.01) {
  const f = wallFrame(w);
  const s = sideSign(side) * (w.thickness / 2 + out);
  return {
    x: w.a.x + f.dx * offset + f.nx * s,
    z: w.a.z + f.dz * offset + f.nz * s,
    angle: f.angle + (side === 'left' ? 0 : Math.PI),
  };
}

/** Project a world point to a wall: offset along it and which side it is on. */
export function projectToWall(w: Wall, p: Point) {
  const f = wallFrame(w);
  const rx = p.x - w.a.x;
  const rz = p.z - w.a.z;
  const offset = rx * f.dx + rz * f.dz;
  const across = rx * f.nx + rz * f.nz;
  return { offset, side: (across >= 0 ? 'left' : 'right') as Side, across };
}

export function distToSegment(p: Point, a: Point, b: Point) {
  const abx = b.x - a.x;
  const abz = b.z - a.z;
  const l2 = abx * abx + abz * abz || 1e-9;
  let t = ((p.x - a.x) * abx + (p.z - a.z) * abz) / l2;
  t = Math.max(0, Math.min(1, t));
  const cx = a.x + abx * t;
  const cz = a.z + abz * t;
  return { d: Math.hypot(p.x - cx, p.z - cz), cx, cz };
}

/** Wall placement of an exhibit, or null for tables and cases (phase 2). */
export const onWall = (e: Exhibit): WallPlacement | null => (e.placement.kind === 'wall' ? e.placement : null);

export function exhibitHeight(e: Exhibit, aspect: number) {
  return e.width / (aspect || 1);
}

/** Size of the outer frame around the image. */
export function exhibitOuter(e: Exhibit, aspect: number) {
  const h = exhibitHeight(e, aspect);
  const matPad = e.mat ? e.width * 0.12 : 0;
  const framePad = e.frame === 'none' ? 0 : 0.03;
  return { w: e.width + 2 * (matPad + framePad), h: h + 2 * (matPad + framePad), matPad, framePad, imgH: h };
}

/** Wall segments you cannot walk through (doors and arches are open). */
export function collisionSegments(m: Museum) {
  const segs: { a: Point; b: Point; r: number }[] = [];
  for (const w of m.walls) {
    const f = wallFrame(w);
    const gaps = m.openings
      .filter((o) => o.wallId === w.id && o.kind !== 'window' && o.sill < 0.3)
      .map((o) => {
        const half = walkHalfWidth(o);
        return [o.offset - half, o.offset + half] as const;
      })
      .sort((p, q) => p[0] - q[0]);
    let start = 0;
    const push = (s: number, e: number) => {
      if (e - s < 0.01) return;
      segs.push({
        a: { x: w.a.x + f.dx * s, z: w.a.z + f.dz * s },
        b: { x: w.a.x + f.dx * e, z: w.a.z + f.dz * e },
        r: w.thickness / 2,
      });
    };
    for (const [s, e] of gaps) {
      push(start, Math.max(start, s));
      start = Math.max(start, e);
    }
    push(start, f.len);
  }
  return segs;
}

export const DECOR_RADIUS: Record<string, number> = { bench: 0.75, plant: 0.3, pedestal: 0.35, cat: 0.25 };

/** Keep an opening inside its wall. */
export function clampOpening(o: Opening, w: Wall): Opening {
  const len = wallLength(w);
  const width = Math.min(o.width, Math.max(0.3, len - 0.2));
  const offset = Math.max(width / 2 + 0.05, Math.min(len - width / 2 - 0.05, o.offset));
  return { ...o, width, offset };
}

export function bounds(m: Museum) {
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const w of m.walls) {
    for (const p of [w.a, w.b]) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
    }
  }
  if (!isFinite(minX)) return { minX: -5, minZ: -5, maxX: 5, maxZ: 5 };
  return { minX, minZ, maxX, maxZ };
}

export const OPENING_DEFAULTS: Record<Opening['kind'], { width: number; height: number; sill: number }> = {
  door: { width: 1.0, height: 2.2, sill: 0 },
  window: { width: 1.4, height: 1.3, sill: 0.9 },
  arch: { width: 2.0, height: 2.8, sill: 0 },
  'round-arch': { width: 2.6, height: 2.4, sill: 0 },
};

/** Round arch: a circle cut flat by the floor. */
export function roundArch(o: Opening) {
  const r = o.width / 2;
  const cy = o.height - r;
  const floorHalf = cy < r ? Math.sqrt(r * r - cy * cy) : 0;
  return { r, cy, floorHalf };
}

function walkHalfWidth(o: Opening) {
  if (o.kind === 'round-arch') return Math.max(0, roundArch(o).floorHalf - 0.1);
  return o.width / 2;
}
