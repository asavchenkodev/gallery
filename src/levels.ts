import { distToSegment, wallFrame } from './geometry';
import type { Museum, Placement, Point, Stair, StairKind, Wall } from './types';

// Floors of the building ("levels"). Level 0 is the ground floor.
// Each level is one wall height plus the ceiling slab above it.

export const SLAB = 0.35; // ceiling and floor between two levels
export const MAX_LEVELS = 3;

export const lv = (x: { level?: number } | undefined) => x?.level ?? 0;
export const levelHeight = (m: Museum) => m.settings.wallHeight + SLAB;
export const levelY = (m: Museum, level: number) => level * levelHeight(m);

/** Highest level that has something on it. Stairs count for the level they lead to. */
export function topLevel(m: Museum) {
  let top = 0;
  for (const x of [...m.walls, ...m.decor, ...m.floors]) top = Math.max(top, lv(x));
  for (const st of m.stairs ?? []) top = Math.max(top, st.level + 1);
  return Math.min(top, MAX_LEVELS - 1);
}

/** Level of a placed postcard or text: the level of its wall or table. */
export function placementLevel(p: Placement, m: Museum) {
  if (p.kind === 'wall') return lv(m.walls.find((w) => w.id === p.wallId));
  return lv(m.decor.find((d) => d.id === p.hostId));
}

// ---------- stairs ----------

export const STAIR_KINDS: { kind: StairKind; name: string; note: string }[] = [
  { kind: 'straight', name: 'Straight stairs', note: 'One long flight' },
  { kind: 'l-shape', name: 'L-shaped stairs', note: 'Turns right at a landing' },
  { kind: 'u-shape', name: 'U-shaped stairs', note: 'Turns back at a landing, short' },
  { kind: 'spiral', name: 'Spiral stairs', note: 'Round, takes little space' },
];

const TREAD = 0.27;
const RISE = 0.19;

/** One walkable piece of a stair: a box (rect) or a ring slice (sector). Local or world coords. */
export type Step =
  | { shape: 'rect'; x: number; z: number; w: number; d: number; top: number } // w along x, d along z
  | { shape: 'sector'; x: number; z: number; r0: number; r1: number; a0: number; a1: number; top: number };

export interface StairShape {
  steps: Step[];
  /** Footprint, axis aligned (angle is a multiple of 90°). The hole in the floor above. */
  box: { x0: number; z0: number; x1: number; z1: number };
  entry: Point; // where you stand before the first step
  exit: Point; // where you stand after the last step, on the floor above
  rise: number;
}

/** Steps and footprint of a stair, in world x, z. Step tops are heights above its level. */
export function stairShape(st: Stair, m: Museum): StairShape {
  const H = levelHeight(m);
  const w = st.width;
  let n = Math.max(6, Math.round(H / RISE));
  const local: Step[] = [];
  let entry: Point = { x: 0, z: 0.4 };
  let exit: Point;
  if (st.kind === 'straight') {
    for (let i = 0; i < n; i++) local.push({ shape: 'rect', x: 0, z: -(i + 0.5) * TREAD, w, d: TREAD, top: 0 });
    exit = { x: 0, z: -n * TREAD - 0.4 };
  } else if (st.kind === 'l-shape') {
    const n1 = Math.floor(n / 2);
    const n2 = n - n1 - 1;
    for (let i = 0; i < n1; i++) local.push({ shape: 'rect', x: 0, z: -(i + 0.5) * TREAD, w, d: TREAD, top: 0 });
    const lz = -n1 * TREAD - w / 2;
    local.push({ shape: 'rect', x: 0, z: lz, w, d: w, top: 0 });
    for (let j = 0; j < n2; j++) local.push({ shape: 'rect', x: w / 2 + (j + 0.5) * TREAD, z: lz, w: TREAD, d: w, top: 0 });
    exit = { x: w / 2 + n2 * TREAD + 0.4, z: lz };
  } else if (st.kind === 'u-shape') {
    if (n % 2 === 0) n += 1; // same steps up both flights, so you come out next to where you went in
    const k = (n - 1) / 2;
    const gap = 0.1;
    const xa = -(w + gap) / 2, xb = (w + gap) / 2;
    for (let i = 0; i < k; i++) local.push({ shape: 'rect', x: xa, z: -(i + 0.5) * TREAD, w, d: TREAD, top: 0 });
    local.push({ shape: 'rect', x: 0, z: -k * TREAD - w / 2, w: 2 * w + gap, d: w, top: 0 });
    for (let j = 0; j < k; j++) local.push({ shape: 'rect', x: xb, z: -k * TREAD + (j + 0.5) * TREAD, w, d: TREAD, top: 0 });
    entry = { x: xa, z: 0.4 };
    exit = { x: xb, z: 0.4 };
  } else {
    // spiral: 1.25 turns around a post, starting toward you, ending to the left
    const r = Math.max(0.9, w + 0.15);
    const sweep = Math.PI * 2.5;
    const da = sweep / n;
    const a = Math.PI / 2; // first step points to +z (toward the entry)
    for (let i = 0; i < n; i++) local.push({ shape: 'sector', x: 0, z: -r, r0: 0.12, r1: r, a0: a + i * da, a1: a + (i + 1) * da, top: 0 });
    const end = a + sweep;
    exit = { x: Math.cos(end) * (r + 0.4), z: -r + Math.sin(end) * (r + 0.4) };
    entry = { x: Math.cos(a + da / 2) * r * 0.55, z: 0.4 };
  }
  local.forEach((s, i) => (s.top = Math.min(H, (i + 1) * (H / local.length))));
  // to world
  const c = Math.cos(st.angle), s = Math.sin(st.angle);
  const tp = (p: Point): Point => ({ x: st.x + p.x * c + p.z * s, z: st.z - p.x * s + p.z * c });
  const quarter = ((Math.round(st.angle / (Math.PI / 2)) % 4) + 4) % 4;
  const steps: Step[] = local.map((p) => {
    const q = tp(p);
    if (p.shape === 'rect') return { ...p, ...q, w: quarter % 2 ? p.d : p.w, d: quarter % 2 ? p.w : p.d };
    // world angle of a local polar angle: local (cos a, sin a) -> rotated
    return { ...p, ...q, a0: p.a0 - st.angle, a1: p.a1 - st.angle };
  });
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const p of steps) {
    const hx = p.shape === 'rect' ? p.w / 2 : p.r1, hz = p.shape === 'rect' ? p.d / 2 : p.r1;
    x0 = Math.min(x0, p.x - hx); x1 = Math.max(x1, p.x + hx);
    z0 = Math.min(z0, p.z - hz); z1 = Math.max(z1, p.z + hz);
  }
  return { steps, box: { x0, z0, x1, z1 }, entry: tp(entry), exit: tp(exit), rise: H };
}

/** Is a world point on this step? */
export function onStep(p: Point, s: Step) {
  if (s.shape === 'rect') return Math.abs(p.x - s.x) <= s.w / 2 && Math.abs(p.z - s.z) <= s.d / 2;
  const dx = p.x - s.x, dz = p.z - s.z;
  const r = Math.hypot(dx, dz);
  if (r < s.r0 || r > s.r1) return false;
  // angle in the same turn as the step
  let a = Math.atan2(dz, dx);
  while (a < s.a0) a += Math.PI * 2;
  return a <= s.a1;
}

// ---------- floors between levels ----------

export type Rect = { x0: number; z0: number; x1: number; z1: number };

/** Box around the walls of one level. With no walls, the box around its painted floor. Null when it has none. */
export function levelBox(m: Museum, level: number): Rect | null {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const w of m.walls) {
    if (lv(w) !== level) continue;
    const t = w.thickness / 2;
    for (const p of [w.a, w.b]) {
      x0 = Math.min(x0, p.x - t); x1 = Math.max(x1, p.x + t);
      z0 = Math.min(z0, p.z - t); z1 = Math.max(z1, p.z + t);
    }
  }
  if (isFinite(x0)) return { x0, z0, x1, z1 };
  // No walls yet: painted floor makes the floor, so you can stand on it.
  const g = m.settings.gridSize;
  for (const f of m.floors) {
    if (lv(f) !== level) continue;
    for (const c of f.cells) {
      const [i, j] = c.split(',').map(Number);
      x0 = Math.min(x0, i * g); x1 = Math.max(x1, (i + 1) * g);
      z0 = Math.min(z0, j * g); z1 = Math.max(z1, (j + 1) * g);
    }
  }
  return isFinite(x0) ? { x0, z0, x1, z1 } : null;
}

/** Floor of an upper level: the box around its walls, with holes where stairs come up. */
export function slabOf(m: Museum, level: number) {
  if (level === 0) return null;
  const box = levelBox(m, level);
  if (!box) return null;
  const holes = (m.stairs ?? []).filter((s) => s.level === level - 1).map((s) => stairShape(s, m));
  return { box, holes };
}

const inRect = (p: Point, r: Rect, pad = 0) => p.x >= r.x0 - pad && p.x <= r.x1 + pad && p.z >= r.z0 - pad && p.z <= r.z1 + pad;

/** All surfaces you can stand on: floors of each level and stair steps. y is the top, low the bottom, world y. */
export function walkSurfaces(m: Museum) {
  const out: { at: (p: Point) => boolean; y: number; low: number }[] = [{ at: () => true, y: 0, low: -1 }];
  const H = levelHeight(m);
  for (let l = 1; l < MAX_LEVELS; l++) {
    const slab = slabOf(m, l);
    if (!slab) continue;
    const y = l * H;
    out.push({ at: (p) => inRect(p, slab.box) && !slab.holes.some((h) => inRect(p, h.box)), y, low: y - SLAB });
  }
  for (const st of m.stairs ?? []) {
    const base = levelY(m, st.level);
    // box steps are solid down to the floor, spiral steps are thin
    for (const s of stairShape(st, m).steps) out.push({ at: (p) => onStep(p, s), y: base + s.top, low: s.shape === 'rect' ? base : base + s.top - 0.06 });
  }
  return out;
}

/** Rails around stair holes on upper floors, open where the stairs come out. */
export function holeRails(m: Museum) {
  const rails: { a: Point; b: Point; level: number }[] = [];
  for (const st of m.stairs ?? []) {
    const sh = stairShape(st, m);
    const { x0, z0, x1, z1 } = sh.box;
    const edges: [Point, Point][] = [
      [{ x: x0, z: z0 }, { x: x1, z: z0 }],
      [{ x: x1, z: z0 }, { x: x1, z: z1 }],
      [{ x: x1, z: z1 }, { x: x0, z: z1 }],
      [{ x: x0, z: z1 }, { x: x0, z: z0 }],
    ];
    // the edge next to the exit gets a gap as wide as the stairs
    let best = 0, bd = Infinity;
    edges.forEach(([a, b], i) => {
      const d = distToSegment(sh.exit, a, b).d;
      if (d < bd) [bd, best] = [d, i];
    });
    edges.forEach(([a, b], i) => {
      if (i !== best) return rails.push({ a, b, level: st.level + 1 });
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
      const t = (sh.exit.x - a.x) * dx + (sh.exit.z - a.z) * dz;
      const g0 = Math.max(0, t - st.width / 2 - 0.05), g1 = Math.min(len, t + st.width / 2 + 0.05);
      if (g0 > 0.05) rails.push({ a, b: { x: a.x + dx * g0, z: a.z + dz * g0 }, level: st.level + 1 });
      if (len - g1 > 0.05) rails.push({ a: { x: a.x + dx * g1, z: a.z + dz * g1 }, b, level: st.level + 1 });
    });
  }
  return rails;
}

// ---------- walking ----------
const STEP_UP = 0.35; // highest step you can walk up
const HEAD = 1.8; // things lower than this above your feet block you

type Surfaces = ReturnType<typeof walkSurfaces>;

/** Height of the floor or step under you. Only surfaces you can step onto count. */
export function groundAt(list: Surfaces, p: Point, feet: number) {
  let best = 0;
  for (const s of list) if (s.y <= feet + STEP_UP && s.y > best && s.at(p)) best = s.y;
  return best;
}

/** Something solid between your knees and your head: you cannot walk there. */
export function blocked(list: Surfaces, p: Point, feet: number) {
  return list.some((s) => s.y > feet + STEP_UP && s.low < feet + HEAD && s.at(p));
}

// ---------- connection check ----------

const CLEAR = 0.35; // free space you need around the first and the last step

function wallNear(m: Museum, level: number, p: Point, r: number) {
  return m.walls.some((w) => lv(w) === level && distToSegment(p, w.a, w.b).d < w.thickness / 2 + r - 0.05 && !doorAt(m, w, p));
}

/** True when a door or arch in the wall is at this point. */
function doorAt(m: Museum, w: Wall, p: Point) {
  const f = wallFrame(w);
  const off = (p.x - w.a.x) * f.dx + (p.z - w.a.z) * f.dz;
  return m.openings.some((o) => o.wallId === w.id && o.kind !== 'window' && o.sill < 0.3 && Math.abs(off - o.offset) < o.width / 2);
}

/** Does a wall of this level cut through the stairs? */
function wallCuts(m: Museum, level: number, box: Rect) {
  const inner = { x0: box.x0 + 0.05, z0: box.z0 + 0.05, x1: box.x1 - 0.05, z1: box.z1 - 0.05 };
  return m.walls.some((w) => {
    if (lv(w) !== level) return false;
    for (let t = 0; t <= 1; t += 0.05) {
      const p = { x: w.a.x + (w.b.x - w.a.x) * t, z: w.a.z + (w.b.z - w.a.z) * t };
      if (inRect(p, inner)) return true;
    }
    return false;
  });
}

/** Problems of one stair, in plain words. Empty = it connects both floors. */
export function stairProblems(st: Stair, m: Museum): string[] {
  const sh = stairShape(st, m);
  const out: string[] = [];
  const up = st.level + 1;
  if (up >= MAX_LEVELS) return [`There is no floor above floor ${st.level + 1}.`];
  const slab = slabOf(m, up);
  if (!slab) out.push(`Floor ${up + 1} has no walls yet, so it has no floor to step on.`);
  else if (!inRect(sh.exit, slab.box) || slab.holes.some((h) => inRect(sh.exit, h.box)))
    out.push(`The top step does not lead onto floor ${up + 1}. Move or turn the stairs.`);
  else if (wallNear(m, up, sh.exit, CLEAR)) out.push(`A wall on floor ${up + 1} blocks the top of the stairs.`);
  if (wallNear(m, st.level, sh.entry, CLEAR)) out.push('A wall blocks the bottom step.');
  if (wallCuts(m, st.level, sh.box)) out.push(`A wall on floor ${st.level + 1} goes through the stairs.`);
  if (slab && wallCuts(m, up, sh.box)) out.push(`A wall on floor ${up + 1} goes through the stair hole.`);
  return out;
}

/** For each upper floor: is there at least one working stair up to it? */
export function levelLinks(m: Museum) {
  const top = topLevel(m);
  const res: { level: number; ok: boolean; reason?: string }[] = [];
  for (let l = 1; l <= top; l++) {
    const stairs = (m.stairs ?? []).filter((s) => s.level === l - 1);
    if (!stairs.length) res.push({ level: l, ok: false, reason: `No stairs go up to floor ${l + 1}.` });
    else if (!stairs.some((s) => !stairProblems(s, m).length)) res.push({ level: l, ok: false, reason: `The stairs to floor ${l + 1} do not connect. Select them to see why.` });
    else res.push({ level: l, ok: true });
  }
  return res;
}

/** Rectangles [x0, z0, x1, z1] minus a box. Gives up to 4 pieces per rectangle. */
export function cutRects(rects: [number, number, number, number][], h: Rect) {
  const out: [number, number, number, number][] = [];
  for (const [x0, z0, x1, z1] of rects) {
    if (h.x0 >= x1 || h.x1 <= x0 || h.z0 >= z1 || h.z1 <= z0) {
      out.push([x0, z0, x1, z1]);
      continue;
    }
    if (h.z0 > z0) out.push([x0, z0, x1, h.z0]);
    if (h.z1 < z1) out.push([x0, h.z1, x1, z1]);
    const za = Math.max(z0, h.z0), zb = Math.min(z1, h.z1);
    if (h.x0 > x0) out.push([x0, za, h.x0, zb]);
    if (h.x1 < x1) out.push([h.x1, za, x1, zb]);
  }
  return out;
}

/** Painted floor on an upper level stays inside its floor and leaves the stair holes open. */
export function clipToSlab(m: Museum, level: number, rects: [number, number, number, number][]) {
  const slab = slabOf(m, level);
  if (!slab) return rects;
  const b = slab.box;
  let out = rects
    .map(([x0, z0, x1, z1]) => [Math.max(x0, b.x0), Math.max(z0, b.z0), Math.min(x1, b.x1), Math.min(z1, b.z1)] as [number, number, number, number])
    .filter(([x0, z0, x1, z1]) => x1 > x0 && z1 > z0);
  for (const h of slab.holes) out = cutRects(out, h.box);
  return out;
}

/** Is this point under a stair hole in the ceiling of this level? There is no ceiling there. */
export function underStairHole(m: Museum, level: number, p: Point, pad = 0.15) {
  return (m.stairs ?? []).some((st) => st.level === level && inRect(p, stairShape(st, m).box, pad));
}

/** Glass panels along the open sides of stair steps, so you do not fall off. World coords, bottom = step top. */
export function stairGlass(st: Stair, m: Museum) {
  const sh = stairShape(st, m);
  const out: { a: Point; b: Point; bottom: number }[] = [];
  const rects = sh.steps.filter((s): s is Extract<Step, { shape: 'rect' }> => s.shape === 'rect');
  const near = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.z - q.z) < 0.5;
  for (const s of rects) {
    const x0 = s.x - s.w / 2, x1 = s.x + s.w / 2, z0 = s.z - s.d / 2, z1 = s.z + s.d / 2;
    const edges: [Point, Point, Point][] = [
      // a, b, a point just outside the edge
      [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: s.x, z: z0 - 0.05 }],
      [{ x: x0, z: z1 }, { x: x1, z: z1 }, { x: s.x, z: z1 + 0.05 }],
      [{ x: x0, z: z0 }, { x: x0, z: z1 }, { x: x0 - 0.05, z: s.z }],
      [{ x: x1, z: z0 }, { x: x1, z: z1 }, { x: x1 + 0.05, z: s.z }],
    ];
    const rise = sh.rise / sh.steps.length;
    for (const [a, b, o] of edges) {
      const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      if (near(mid, sh.entry) || near(mid, sh.exit)) continue; // the way on and off stays open
      // a step next to this edge, at about the same height: no glass between them
      const next = rects.some((q) => q !== s && Math.abs(q.top - s.top) < rise * 1.5 && Math.abs(o.x - q.x) <= q.w / 2 + 0.06 && Math.abs(o.z - q.z) <= q.d / 2 + 0.06);
      if (!next) out.push({ a, b, bottom: s.top });
    }
  }
  // spiral: glass on the outer edge of each step
  for (const s of sh.steps) {
    if (s.shape !== 'sector') continue;
    const pt = (an: number) => ({ x: s.x + Math.cos(an) * s.r1, z: s.z + Math.sin(an) * s.r1 });
    const a = pt(s.a0), b = pt(s.a1);
    if (near(a, sh.entry) && near(b, sh.entry)) continue;
    if (near(a, sh.exit) && near(b, sh.exit)) continue;
    out.push({ a, b, bottom: s.top });
  }
  return out;
}
