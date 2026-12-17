import { ASSET_BY_ID, OBJECT_RADIUS } from './catalog';
import { distToSegment } from './geometry';
import { lv } from './levels';
import { HOSTS, isHost } from './placement';
import type { Decor, Museum } from './types';

/** Half size of an object on the floor: x wide, z deep, before it turns. */
function halfSize(d: Decor) {
  if (isHost(d)) return { x: HOSTS[d.kind].w / 2, z: HOSTS[d.kind].d / 2 };
  const a = d.assetId ? ASSET_BY_ID[d.assetId] : undefined;
  if (a) return { x: a.size.x / 2, z: a.size.z / 2 };
  if (d.kind === 'bookshelf') return { x: 0.52, z: 0.18 };
  if (d.kind === 'armchair') return { x: 0.4, z: 0.36 };
  if (d.kind === 'bench') return { x: 0.85, z: 0.3 };
  const r = OBJECT_RADIUS[d.kind] ?? 0.2;
  return { x: r, z: r };
}

/** Objects with a back. Near a wall they turn their back to it. Their front is +z. */
const HAS_BACK = new Set(['bookshelf', 'armchair', 'chair', 'easel', 'sofa_02', 'ArmChair_01', 'mid_century_lounge_chair']);

const PULL = 0.3; // how near a wall an object must be to snap to it
const GAP = 0.02; // space between object and wall (and its baseboard), so they never flicker

/**
 * Put an object close to a wall, but never inside it.
 * Changes x, z and maybe angle of d. Rugs lie flat and are left alone.
 * pull=false only pushes it out of walls (for older galleries).
 */
export function fitToWall(m: Museum, d: Decor, pull = true) {
  if (d.kind === 'rug' || d.kind === 'cat') return;
  const h = halfSize(d);
  const back = HAS_BACK.has(d.assetId ?? d.kind);
  const walls = m.walls.filter((w) => lv(w) === lv(d));
  // extent of the turned box along a direction
  const ext = (nx: number, nz: number, a: number) =>
    h.x * Math.abs(Math.cos(a) * nx - Math.sin(a) * nz) + h.z * Math.abs(Math.sin(a) * nx + Math.cos(a) * nz);
  // nearest wall first: snap (and maybe turn) to it
  let best: { need: number; dist: number; half: number; nx: number; nz: number; cx: number; cz: number } | null = null;
  for (const w of walls) {
    const r = distToSegment(d, w.a, w.b);
    if (r.d < 1e-4) continue;
    const nx = (d.x - r.cx) / r.d, nz = (d.z - r.cz) / r.d;
    // only the long sides of the wall, not past its ends
    const along = Math.abs((d.x - r.cx) * (w.b.z - w.a.z) - (d.z - r.cz) * (w.b.x - w.a.x)) / Math.hypot(w.b.x - w.a.x, w.b.z - w.a.z);
    if (along < r.d * 0.99) continue;
    const need = w.thickness / 2 + ext(nx, nz, d.angle) + GAP;
    if (r.d < need + PULL && (!best || r.d - need < best.dist - best.need)) best = { need, dist: r.d, half: w.thickness / 2, nx, nz, cx: r.cx, cz: r.cz };
  }
  if (best && pull) {
    if (back) d.angle = Math.atan2(best.nx, best.nz); // front (+z) looks away from the wall
    const need = best.half + ext(best.nx, best.nz, d.angle) + GAP;
    d.x = best.cx + best.nx * need;
    d.z = best.cz + best.nz * need;
  }
  // then push out of any other wall it still goes into (in a corner)
  for (const w of walls) {
    const r = distToSegment(d, w.a, w.b);
    if (r.d < 1e-4) continue;
    const nx = (d.x - r.cx) / r.d, nz = (d.z - r.cz) / r.d;
    const need = w.thickness / 2 + ext(nx, nz, d.angle) + GAP;
    if (r.d < need) {
      d.x = r.cx + nx * need;
      d.z = r.cz + nz * need;
    }
  }
}
