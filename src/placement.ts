import { pointOnWall, projectToWall, snap, wallLength } from './geometry';
import { levelY, lv } from './levels';
import type { Decor, HostKind, Museum, Placement, Wall } from './types';

/** Size of the top of each host, in meters. Stands have a slanted top. */
export const HOSTS: Record<HostKind, { w: number; d: number; top: number; tilt: number; kind: 'table' | 'case' }> = {
  table: { w: 1.6, d: 0.8, top: 0.76, tilt: 0, kind: 'table' },
  'glass-case': { w: 1.3, d: 0.7, top: 0.92, tilt: 0, kind: 'case' },
  stand: { w: 0.5, d: 0.36, top: 1.05, tilt: 0.35, kind: 'table' },
};

export const isHost = (d: Decor | undefined): d is Decor & { kind: HostKind } => !!d && d.kind in HOSTS;

/** Position and rotation of a placed item. Local +Z of the item points out of its surface. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  rx: number; // applied after ry (Euler order YXZ)
  ry: number;
}

export function poseOf(p: Placement, m: Museum): Pose | null {
  if (p.kind === 'wall') {
    const w = m.walls.find((w) => w.id === p.wallId);
    if (!w) return null;
    const q = pointOnWall(w, p.offset, p.side, 0);
    return { x: q.x, y: p.height + levelY(m, lv(w)), z: q.z, rx: 0, ry: q.angle };
  }
  const host = m.decor.find((d) => d.id === p.hostId);
  if (!isHost(host)) return null;
  const h = HOSTS[host.kind];
  // point on the (maybe slanted) top, in host space
  const ly = h.top - p.z * Math.sin(h.tilt) + 0.002;
  const lz = p.z * Math.cos(h.tilt);
  const c = Math.cos(host.angle), s = Math.sin(host.angle);
  return {
    x: host.x + p.x * c + lz * s,
    y: ly + levelY(m, lv(host)),
    z: host.z - p.x * s + lz * c,
    rx: -Math.PI / 2 + h.tilt,
    ry: host.angle + (h.tilt ? 0 : p.angle),
  };
}

/** Host-space x, z for a world point, kept inside the top. */
export function toHost(host: Decor & { kind: HostKind }, wx: number, wz: number, halfW = 0.1, halfD = 0.1) {
  const h = HOSTS[host.kind];
  const dx = wx - host.x, dz = wz - host.z;
  const c = Math.cos(host.angle), s = Math.sin(host.angle);
  const lx = dx * c - dz * s;
  const lz = (dx * s + dz * c) / Math.cos(h.tilt);
  const mx = Math.max(0, h.w / 2 - halfW - 0.03);
  const mz = Math.max(0, h.d / 2 - halfD - 0.03);
  return { x: Math.max(-mx, Math.min(mx, snap(lx, 0.02))), z: Math.max(-mz, Math.min(mz, snap(lz, 0.02))) };
}

/** Wall placement for a hit point, kept inside the wall. */
export function wallPlacement(w: Wall, hx: number, hy: number, hz: number, halfW: number, height: number | null, wallHeight: number): Placement {
  const pr = projectToWall(w, { x: hx, z: hz });
  const len = wallLength(w);
  return {
    kind: 'wall',
    wallId: w.id,
    side: pr.side,
    offset: Math.max(halfW + 0.05, Math.min(len - halfW - 0.05, snap(pr.offset, 0.05))),
    height: height ?? Math.max(0.4, Math.min(wallHeight - 0.4, snap(hy, 0.05))),
  };
}

export type PickInfo = { type: string; id: string; end?: 'a' | 'b' };

/**
 * Where an item would go for a list of ray hits: the first wall or host.
 * skip: id of the item being moved, so it does not block its own ray.
 */
export function placementFromHits(
  hits: { pick: PickInfo; point: { x: number; y: number; z: number } }[],
  m: Museum,
  size: { halfW: number; halfD: number },
  opts: { keepHeight?: number | null; angle?: number; skip?: string } = {},
): Placement | null {
  for (const h of hits) {
    if (h.pick.id === opts.skip) continue;
    if (h.pick.type === 'wall') {
      const w = m.walls.find((w) => w.id === h.pick.id);
      if (!w) return null;
      return wallPlacement(w, h.point.x, h.point.y - levelY(m, lv(w)), h.point.z, size.halfW, opts.keepHeight ?? null, m.settings.wallHeight);
    }
    if (h.pick.type === 'decor') {
      const d = m.decor.find((d) => d.id === h.pick.id);
      if (!isHost(d)) continue;
      const q = toHost(d, h.point.x, h.point.z, size.halfW, size.halfD);
      return { kind: HOSTS[d.kind].kind, hostId: d.id, x: q.x, z: q.z, angle: opts.angle ?? 0 };
    }
    if (h.pick.type === 'exhibit' || h.pick.type === 'plaque') continue; // things lying on hosts
  }
  return null;
}
