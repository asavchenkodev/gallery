import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { bounds, clampOpening, distToSegment, onWall, OPENING_DEFAULTS, pointOnWall, projectToWall, snap, uid, wallFrame, wallLength } from '../geometry';
import { fitToWall } from '../decorFit';
import { addWalls, removeOverlaps, roomWalls, styleProps } from '../library';
import { getMuseum, useStore } from '../store';
import type { Decor, Exhibit, Plaque, Museum, Opening, Point, Selection, Skylight, Stair, Wall } from '../types';
import { levelY, lv } from '../levels';
import { StairMesh } from './Stairs';
import { DecorItem } from './Decor';
import { ExhibitMesh, exhibitSize, findPick, pickHits, PlaqueMesh, plaqueSize } from './Exhibits';
import { placementFromHits } from '../placement';
import { SIGN_DEFAULTS } from '../catalog';

type Pick = { type: string; id: string; end?: 'a' | 'b' };

type Drag =
  | { kind: 'pan'; ground: Point }
  | { kind: 'turn'; x: number; y: number; yaw: number; pitch: number }
  | { kind: 'wall' | 'room' | 'floor'; start: Point }
  | { kind: 'move'; pick: Pick; start: Point; moved: boolean; sx: number; sy: number; orig: Museum };

/** Helper marks while drawing walls: a ring where it snaps, lines where it lines up. */
type SnapMark = { at: Point; type: 'end' | 'line' | 'grid'; guides: [Point, Point][] };

type Preview =
  | { kind: 'line'; a: Point; b: Point; mark?: SnapMark }
  | { kind: 'rect'; a: Point; b: Point; fill: boolean; mark?: SnapMark }
  | { kind: 'point'; mark: SnapMark }
  | { kind: 'opening'; o: Opening; wall: Wall }
  | { kind: 'exhibit'; e: Exhibit }
  | { kind: 'plaque'; p: Plaque }
  | { kind: 'decor'; d: Decor }
  | { kind: 'skylight'; s: Skylight }
  | { kind: 'stair'; st: Stair }
  | null;

const PITCH = 0.95; // default camera tilt, radians above the ground
const PITCH_MIN = 0.25; // almost from the side
const PITCH_MAX = 1.5; // almost straight down
const pitchOf = (c: { pitch?: number }) => c.pitch ?? PITCH;
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);


export function BuildControls() {
  const { camera, gl, scene } = useThree();
  const [preview, setPreview] = useState<Preview>(null);
  const drag = useRef<Drag | null>(null);
  const keys = useRef(new Set<string>());
  const cur = useRef({ ...useStore.getState().cam, pitch: pitchOf(useStore.getState().cam), y: 0 });
  const ray = useMemo(() => new THREE.Raycaster(), []);

  // ---------- helpers ----------
  const setRay = (cx: number, cy: number) => {
    const r = gl.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), camera);
  };
  const groundAt = (): Point | null => {
    const st = useStore.getState();
    ground.constant = -levelY(st.museum!, st.level);
    const p = ray.ray.intersectPlane(ground, new THREE.Vector3());
    return p ? { x: p.x, z: p.z } : null;
  };
  const hits = () => ray.intersectObjects(scene.children, true);
  const firstPick = () => {
    for (const h of hits()) {
      const p = findPick(h.object);
      if (p) return { pick: p, hit: h };
    }
    return null;
  };
  /** A thing on a lower floor under the pointer: its floor and pick. */
  const lowerPick = () => {
    for (const h of hits()) {
      let o: THREE.Object3D | null = h.object;
      let pick = null;
      while (o) {
        pick ??= o.userData?.pick ?? null;
        if (o.userData?.lowerLevel != null) return pick ? { level: o.userData.lowerLevel as number, pick } : null;
        if (o.userData?.noPick) break;
        o = o.parent;
      }
    }
    return null;
  };
  const wallHit = () => {
    for (const h of hits()) {
      const p = findPick(h.object);
      if (p?.type === 'wall') {
        const w = getMuseum().walls.find((w) => w.id === p.id);
        if (w) return { wall: w, point: h.point };
      }
    }
    return null;
  };
  const grid = () => getMuseum().settings.gridSize;
  const snapP = (p: Point, g = grid()): Point => ({ x: snap(p.x, g), z: snap(p.z, g) });
  /**
   * Snap for walls and rooms. First the ends of other walls, then a point on a wall,
   * then the grid, lined up with the ends of other walls.
   * from: start of the wall being drawn. Then it stays straight along x or z unless you drag far to the side.
   */
  const smartSnap = (p: Point, from?: Point): SnapMark => {
    const s = useStore.getState();
    const m = getMuseum();
    const near = m.walls.filter((w) => lv(w) === s.level || lv(w) === s.level - 1);
    const ends = near.flatMap((w) => [w.a, w.b]).filter((e) => !from || Math.hypot(e.x - from.x, e.z - from.z) > 0.01);
    let best: Point | null = null, bd = 0.45;
    for (const e of ends) {
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d < bd) [best, bd] = [e, d];
    }
    if (best) return { at: { ...best }, type: 'end', guides: [] };
    for (const w of near) {
      if (lv(w) !== s.level) continue;
      const r = distToSegment(p, w.a, w.b);
      if (r.d < 0.3) return { at: { x: Math.round(r.cx * 20) / 20, z: Math.round(r.cz * 20) / 20 }, type: 'line', guides: [] };
    }
    // grid, straight from the start when drawing
    let q = snapP(p);
    let lockX = false, lockZ = false;
    if (from) {
      const dx = p.x - from.x, dz = p.z - from.z;
      if (Math.abs(dz) < Math.abs(dx) * 0.45) [q, lockZ] = [snapP({ x: p.x, z: from.z }), true];
      else if (Math.abs(dx) < Math.abs(dz) * 0.45) [q, lockX] = [snapP({ x: from.x, z: p.z }), true];
    }
    // line up with wall ends nearby
    const guides: [Point, Point][] = [];
    let ax: Point | null = null, az: Point | null = null;
    for (const e of ends) {
      if (!lockX && Math.abs(e.x - p.x) < 0.3 && (!ax || Math.abs(e.z - p.z) < Math.abs(ax.z - p.z))) ax = e;
      if (!lockZ && Math.abs(e.z - p.z) < 0.3 && (!az || Math.abs(e.x - p.x) < Math.abs(az.x - p.x))) az = e;
    }
    if (ax) q = { ...q, x: ax.x };
    if (az) q = { ...q, z: az.z };
    if (ax) guides.push([ax, q]);
    if (az) guides.push([az, q]);
    return { at: q, type: 'grid', guides };
  };
  const wallEnd = (a: Point, p: Point) => smartSnap(p, a).at;

  /** Where a postcard would go for the current ray: a wall, a table, a stand or a case. */
  const exhibitTarget = (base: Exhibit | null, postcardId: string) => {
    const e: Exhibit = base ?? { id: uid(), postcardId, placement: { kind: 'wall', wallId: '', side: 'left', offset: 0, height: 1.55 }, width: 0.8, frame: 'black', mat: true };
    const placement = placementFromHits(pickHits(hits()), getMuseum(), exhibitSize(e), {
      keepHeight: base ? null : 1.55,
      skip: e.id,
      angle: base && base.placement.kind !== 'wall' ? base.placement.angle : 0,
    });
    if (!placement) return null;
    // smaller on tables and in cases
    const width = !base && placement.kind !== 'wall' ? 0.3 : e.width;
    return { e: { ...e, placement, width, frame: !base && placement.kind !== 'wall' ? ('none' as const) : e.frame, mat: !base && placement.kind !== 'wall' ? false : e.mat } };
  };

  const plaqueTarget = (base: Plaque | null) => {
    const style = useStore.getState().plaqueStyle;
    const p: Plaque = base ?? {
      id: uid(), text: style === 'title' ? 'Room title' : 'Your text here', style,
      color: style === 'title' ? '#3a3632' : '#f4f1ea', width: style === 'title' ? 1.4 : 0.35,
      placement: { kind: 'wall', wallId: '', side: 'left', offset: 0, height: 1.5 },
    };
    const placement = placementFromHits(pickHits(hits()), getMuseum(), plaqueSize(p), {
      keepHeight: base ? null : style === 'title' ? 2.4 : 1.45,
      skip: p.id,
    });
    return placement ? { p: { ...p, placement } } : null;
  };

  const openingTarget = () => {
    const h = wallHit();
    if (!h) return null;
    const kind = useStore.getState().openingKind;
    const pr = projectToWall(h.wall, { x: h.point.x, z: h.point.z });
    const o = clampOpening({ id: uid(), wallId: h.wall.id, kind, offset: snap(pr.offset, 0.1), ...OPENING_DEFAULTS[kind] }, h.wall);
    return { o, wall: h.wall };
  };

  // ---------- pointer ----------
  useEffect(() => {
    const el = gl.domElement;

    const down = (ev: PointerEvent) => {
      el.setPointerCapture(ev.pointerId);
      setRay(ev.clientX, ev.clientY);
      // Middle drag, or Alt + drag: turn the view to any angle.
      if (ev.button === 1 || ev.altKey) {
        ev.preventDefault();
        const c0 = useStore.getState().cam;
        drag.current = { kind: 'turn', x: ev.clientX, y: ev.clientY, yaw: c0.yaw, pitch: pitchOf(c0) };
        return;
      }
      const g = groundAt();
      if (!g) return;
      if (ev.button !== 0) {
        drag.current = { kind: 'pan', ground: g };
        return;
      }
      const s = useStore.getState();
      switch (s.tool) {
        case 'wall':
        case 'room':
        case 'floor':
          drag.current = { kind: s.tool, start: s.tool === 'floor' ? g : smartSnap(g).at };
          return;
        case 'opening': {
          const t = openingTarget();
          if (t) {
            s.change((m) => void m.openings.push(t.o));
            s.set({ selected: { type: 'opening', id: t.o.id } });
          }
          return;
        }
        case 'postcard': {
          if (!s.placeCardId) return;
          const t = exhibitTarget(null, s.placeCardId);
          if (t) placeExhibit(t.e);
          return;
        }
        case 'plaque': {
          const t = plaqueTarget(null);
          if (t) {
            s.change((m) => void m.plaques.push(t.p));
            s.set({ tool: 'select', selected: { type: 'plaque', id: t.p.id } });
          }
          return;
        }
        case 'decor': {
          if ((s.decorKind === 'model' || s.decorKind === 'asset') && !s.modelId) return;
          const d: Decor = { id: uid(), kind: s.decorKind, ...snapP(g, 0.25), angle: s.placeAngle, ...decorRef(s.decorKind, s.modelId), ...lvl(s.level) };
          fitToWall(getMuseum(), d);
          s.change((m) => void m.decor.push(d));
          return;
        }
        case 'stairs': {
          const st: Stair = { id: uid(), level: s.level, kind: s.stairKind, ...snapP(g, 0.25), angle: stairAngle(s.placeAngle), width: 1 };
          s.change((m) => void (m.stairs ??= []).push(st));
          s.set({ tool: 'select', selected: { type: 'stair', id: st.id } });
          return;
        }
        case 'skylight': {
          const k = s.skylightKind;
          const sk: Skylight = { id: uid(), kind: k, center: snapP(g), width: k === 'grid' ? 4 : 3, depth: k === 'grid' ? 3 : 3, ...lvl(s.level) };
          s.change((m) => void m.skylights.push(sk));
          s.set({ selected: { type: 'skylight', id: sk.id } });
          return;
        }
        case 'delete': {
          const p = firstPick();
          const sel = p && asSelection(p.pick);
          if (sel) {
            s.set({ selected: sel, hover: null });
            deleteSelected();
          }
          return;
        }
        case 'copy': {
          const p = firstPick();
          if (p) copyFrom(p.pick);
          return;
        }
        case 'select': {
          const p = firstPick();
          const low = p ? null : lowerPick();
          if (low) {
            // Clicked a thing on a lower floor: go to that floor and select it.
            const sel = asSelection(low.pick);
            s.set({ level: low.level, selected: sel });
            return;
          }
          if (!p || p.pick.type === 'ghost') {
            s.set({ selected: null });
            drag.current = { kind: 'pan', ground: g };
            return;
          }
          const sel = p.pick.type === 'handle' ? { type: 'wall' as const, id: p.pick.id } : { type: p.pick.type as 'wall', id: p.pick.id };
          s.set({ selected: sel });
          drag.current = { kind: 'move', pick: p.pick, start: g, moved: false, sx: ev.clientX, sy: ev.clientY, orig: getMuseum() };
        }
      }
    };

    const move = (ev: PointerEvent) => {
      const t = drag.current;
      if (t?.kind === 'turn') {
        const st = useStore.getState().cam;
        // left and right turn the view, up and down tilt it
        const pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, t.pitch + (ev.clientY - t.y) * 0.005));
        useStore.getState().set({ cam: { ...st, yaw: t.yaw - (ev.clientX - t.x) * 0.006, pitch } });
        return;
      }
      setRay(ev.clientX, ev.clientY);
      const g = groundAt();
      if (!g) return;
      const d = drag.current;
      const s = useStore.getState();
      if (d?.kind === 'pan') {
        const st = useStore.getState().cam;
        const nx = st.x + d.ground.x - g.x;
        const nz = st.z + d.ground.z - g.z;
        s.set({ cam: { ...st, x: nx, z: nz } });
        cur.current.x = nx;
        cur.current.z = nz;
        placeCamera();
        return;
      }
      if (d?.kind === 'wall') {
        const mark = smartSnap(g, d.start);
        return setPreview({ kind: 'line', a: d.start, b: mark.at, mark });
      }
      if (d?.kind === 'room') {
        const mark = smartSnap(g);
        return setPreview({ kind: 'rect', a: d.start, b: mark.at, fill: false, mark });
      }
      if (d?.kind === 'floor') {
        const gs = grid();
        const a = { x: Math.floor(Math.min(d.start.x, g.x) / gs) * gs, z: Math.floor(Math.min(d.start.z, g.z) / gs) * gs };
        const b = { x: Math.ceil(Math.max(d.start.x, g.x) / gs) * gs, z: Math.ceil(Math.max(d.start.z, g.z) / gs) * gs };
        return setPreview({ kind: 'rect', a, b, fill: true });
      }
      if (d?.kind === 'move') {
        if (!d.moved) {
          if (Math.hypot(ev.clientX - d.sx, ev.clientY - d.sy) < 4) return;
          d.moved = true;
          s.beginGesture();
        }
        if (d.pick.type === 'exhibit') {
          const base = getMuseum().exhibits.find((e) => e.id === d.pick.id);
          const t = base && exhibitTarget(base, base.postcardId);
          if (t) s.change((m) => void (m.exhibits = m.exhibits.map((e) => (e.id === t.e.id ? t.e : e))), false);
        } else if (d.pick.type === 'plaque') {
          const base = getMuseum().plaques.find((p) => p.id === d.pick.id);
          const t = base && plaqueTarget(base);
          if (t) s.change((m) => void (m.plaques = m.plaques.map((p) => (p.id === t.p.id ? t.p : p))), false);
        } else dragItem(d, g);
        return;
      }
      // hover previews
      if (s.tool === 'delete') {
        const p = firstPick();
        const h = p ? asSelection(p.pick) : null;
        if (h?.id !== s.hover?.id) s.set({ hover: h });
        return setPreview(null);
      }
      if (s.tool === 'opening') {
        const t = openingTarget();
        return setPreview(t ? { kind: 'opening', ...t } : null);
      }
      if (s.tool === 'plaque') {
        const t = plaqueTarget(null);
        return setPreview(t ? { kind: 'plaque', ...t } : null);
      }
      if (s.tool === 'postcard' && s.placeCardId) {
        const t = exhibitTarget(null, s.placeCardId);
        return setPreview(t ? { kind: 'exhibit', ...t } : null);
      }
      if (s.tool === 'decor') {
        const gd: Decor = { id: 'ghost', kind: s.decorKind, ...snapP(g, 0.25), angle: s.placeAngle, ...decorRef(s.decorKind, s.modelId), ...lvl(s.level) };
        fitToWall(getMuseum(), gd);
        return setPreview({ kind: 'decor', d: gd });
      }
      if (s.tool === 'stairs') return setPreview({ kind: 'stair', st: { id: 'ghost', level: s.level, kind: s.stairKind, ...snapP(g, 0.25), angle: stairAngle(s.placeAngle), width: 1 } });
      if (s.tool === 'skylight') {
        const k = s.skylightKind;
        return setPreview({ kind: 'skylight', s: { id: 'ghost', kind: k, center: snapP(g), width: k === 'grid' ? 4 : 3, depth: 3 } });
      }
      if (s.tool === 'wall' || s.tool === 'room') return setPreview({ kind: 'point', mark: smartSnap(g) });
      if (s.tool === 'floor') {
        const gs = grid();
        const a = { x: Math.floor(g.x / gs) * gs, z: Math.floor(g.z / gs) * gs };
        return setPreview({ kind: 'rect', a, b: { x: a.x + gs, z: a.z + gs }, fill: true });
      }
      setPreview(null);
    };

    const up = (ev: PointerEvent) => {
      el.releasePointerCapture(ev.pointerId);
      const d = drag.current;
      drag.current = null;
      if (!d) return;
      const s = useStore.getState();
      setRay(ev.clientX, ev.clientY);
      const g = groundAt();
      if (d.kind === 'wall' && g) {
        const b = wallEnd(d.start, g);
        if (Math.hypot(b.x - d.start.x, b.z - d.start.z) >= grid() - 1e-6) {
          const w: Wall = { id: uid(), a: d.start, b, ...styleProps(s.wallStyle), ...lvl(s.level) };
          s.change((m) => addWalls(m, [w]));
        }
      }
      if (d.kind === 'room' && g) {
        const b = smartSnap(g).at;
        if (Math.abs(b.x - d.start.x) >= 1 && Math.abs(b.z - d.start.z) >= 1) s.change((m) => addWalls(m, roomWalls(d.start, b, undefined, s.wallStyle).map((w) => ({ ...w, ...lvl(s.level) }))));
      }
      if (d.kind === 'floor' && g) paintFloor(d.start, g);
      // A wall moved onto another wall: cut the doubled part (part of the same undo step)
      if (d.kind === 'move' && d.moved && (d.pick.type === 'wall' || d.pick.type === 'handle')) s.change(removeOverlaps, false);
      setPreview(null);
    };

    const over = (ev: DragEvent) => {
      if (!ev.dataTransfer?.types.includes('text/museum-image')) return;
      ev.preventDefault();
      setRay(ev.clientX, ev.clientY);
      const id = useStore.getState().placeCardId;
      const t = id ? exhibitTarget(null, id) : null;
      setPreview(t ? { kind: 'exhibit', ...t } : null);
    };
    const drop = (ev: DragEvent) => {
      const id = ev.dataTransfer?.getData('text/museum-image');
      if (!id) return;
      ev.preventDefault();
      ev.stopPropagation();
      setRay(ev.clientX, ev.clientY);
      const t = exhibitTarget(null, id);
      if (t) placeExhibit(t.e);
      setPreview(null);
    };
    const leave = () => setPreview(null);
    const wheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const st = useStore.getState().cam;
      useStore.getState().set({ cam: { ...st, dist: Math.max(4, Math.min(60, st.dist * Math.exp(ev.deltaY * 0.0012))) } });
    };
    const menu = (ev: Event) => ev.preventDefault();
    el.style.cursor = { delete: 'not-allowed', copy: 'copy', select: 'default' }[useStore.getState().tool as string] ?? 'crosshair';

    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointerleave', leave);
    el.addEventListener('dragover', over);
    el.addEventListener('drop', drop);
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('contextmenu', menu);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('dragover', over);
      el.removeEventListener('drop', drop);
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('contextmenu', menu);
    };
  });

  // ---------- keys ----------
  useEffect(() => {
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement;
    const kd = (e: KeyboardEvent) => {
      if (typing(e)) return;
      const s = useStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.code === 'KeyZ') {
        e.preventDefault();
        return e.shiftKey ? s.redo() : s.undo();
      }
      if (mod && e.code === 'KeyY') {
        e.preventDefault();
        return s.redo();
      }
      if (mod) return;
      keys.current.add(e.code);
      if (e.code === 'KeyQ') s.set({ cam: { ...s.cam, yaw: nextAxis(s.cam.yaw, -1) } });
      if (e.code === 'KeyE') s.set({ cam: { ...s.cam, yaw: nextAxis(s.cam.yaw, 1) } });
      if (e.code === 'Delete' || e.code === 'Backspace') deleteSelected();
      if (e.code === 'KeyR') {
        if (s.tool === 'decor' || s.tool === 'stairs') {
          // turn the thing you are about to place
          const a = s.placeAngle + (s.tool === 'stairs' ? Math.PI / 2 : Math.PI / 4);
          s.set({ placeAngle: a });
          setPreview((p) => (p?.kind === 'decor' ? { ...p, d: { ...p.d, angle: a } } : p?.kind === 'stair' ? { ...p, st: { ...p.st, angle: stairAngle(a) } } : p));
        } else rotateSelected();
      }
      if (e.code === 'Escape') {
        setPreview(null);
        s.setTool('select');
      }
    };
    const ku = (e: KeyboardEvent) => keys.current.delete(e.code);
    const blur = () => keys.current.clear();
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('blur', blur);
    };
  }, []);

  // ---------- camera ----------
  const placeCamera = () => {
    const c = cur.current;
    const h = Math.cos(c.pitch) * c.dist;
    camera.position.set(c.x + Math.sin(c.yaw) * h, c.y + Math.sin(c.pitch) * c.dist, c.z + Math.cos(c.yaw) * h);
    camera.lookAt(c.x, c.y, c.z);
  };

  useFrame((_, dt) => {
    const s = useStore.getState();
    const t = s.cam;
    const k = keys.current;
    const fx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const fz = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    if (fx || fz) {
      const sp = t.dist * 0.9 * dt;
      const cs = Math.cos(cur.current.yaw), sn = Math.sin(cur.current.yaw);
      s.set({ cam: { ...t, x: t.x + (fx * cs + fz * sn) * sp, z: t.z + (-fx * sn + fz * cs) * sp } });
    }
    keepNear(s);
    const a = 1 - Math.exp(-dt * 10);
    const c = cur.current;
    const t2 = useStore.getState().cam;
    c.x += (t2.x - c.x) * a;
    c.z += (t2.z - c.z) * a;
    // Turn the short way. Without this, a big yaw from Visit made the view spin many times.
    c.yaw = t2.yaw + wrapAngle(c.yaw - t2.yaw);
    c.yaw += (t2.yaw - c.yaw) * a;
    c.dist += (t2.dist - c.dist) * a;
    c.pitch += (pitchOf(t2) - c.pitch) * a;
    c.y += (levelY(s.museum!, s.level) - c.y) * a;
    placeCamera();
  });

  const lift = useStore((s) => levelY(s.museum!, s.level));
  const worldPreview = preview?.kind === 'exhibit' || preview?.kind === 'plaque';
  return (
    <>
      <group position={[0, lift, 0]}>
        <BuildHelpers />
        {!worldPreview && <PreviewView p={preview} />}
      </group>
      {worldPreview && <PreviewView p={preview} />}
    </>
  );
}

// ---------- actions ----------

/** Selection for a picked mesh. Wall end handles select their wall. */
function asSelection(p: Pick): NonNullable<Selection> | null {
  if (p.type === 'ghost') return null;
  if (p.type === 'handle') return { type: 'wall', id: p.id };
  return { type: p.type as NonNullable<Selection>['type'], id: p.id };
}

/** Copy mode: pick the tool and options that place more of this thing. */
function copyFrom(p: Pick) {
  const s = useStore.getState();
  const m = getMuseum();
  const sel = asSelection(p);
  if (!sel) return;
  if (sel.type === 'wall') {
    const w = m.walls.find((x) => x.id === sel.id);
    if (!w) return;
    s.setTool('wall');
    s.set({ wallStyle: { id: 'copied', name: 'Copied wall', color: w.colorLeft, finish: w.finish ?? 'plaster', thickness: w.thickness } });
  } else if (sel.type === 'opening') {
    const o = m.openings.find((x) => x.id === sel.id);
    if (!o) return;
    s.setTool('opening');
    s.set({ openingKind: o.kind });
  } else if (sel.type === 'decor') {
    const d = m.decor.find((x) => x.id === sel.id);
    if (!d) return;
    s.setTool('decor');
    s.set({ decorKind: d.kind, modelId: d.modelId ?? d.assetId ?? null, signLook: d.text !== undefined ? { text: d.text, arrow: d.arrow ?? 'none', color: d.color ?? '#2f3133' } : null });
  } else if (sel.type === 'plaque') {
    const q = m.plaques.find((x) => x.id === sel.id);
    if (!q) return;
    s.setTool('plaque');
    s.set({ plaqueStyle: q.style });
  } else if (sel.type === 'exhibit') {
    const e = m.exhibits.find((x) => x.id === sel.id);
    if (!e) return;
    s.setTool('postcard');
    s.set({ placeCardId: e.postcardId });
  } else if (sel.type === 'stair') {
    const st = m.stairs?.find((x) => x.id === sel.id);
    if (!st) return;
    s.setTool('stairs');
    s.set({ stairKind: st.kind });
  } else if (sel.type === 'skylight') {
    const k = m.skylights.find((x) => x.id === sel.id);
    if (!k) return;
    s.setTool('skylight');
    s.set({ skylightKind: k.kind });
  }
}

function placeExhibit(e: Exhibit) {
  const s = useStore.getState();
  s.change((m) => void m.exhibits.push(e));
  s.set({ tool: 'select', placeCardId: null, selected: { type: 'exhibit', id: e.id } });
}

function paintFloor(a: Point, b: Point) {
  const s = useStore.getState();
  const g = s.museum!.settings.gridSize;
  const i0 = Math.floor(Math.min(a.x, b.x) / g), i1 = Math.ceil(Math.max(a.x, b.x) / g);
  const j0 = Math.floor(Math.min(a.z, b.z) / g), j1 = Math.ceil(Math.max(a.z, b.z) / g);
  const cells = new Set<string>();
  for (let i = i0; i < Math.max(i1, i0 + 1); i++) for (let j = j0; j < Math.max(j1, j0 + 1); j++) cells.add(`${i},${j}`);
  const mat = s.floorMaterial;
  const level = s.level;
  s.change((m) => {
    for (const f of m.floors) if (lv(f) === level) f.cells = f.cells.filter((c) => !cells.has(c));
    if (mat !== 'erase') {
      let area = m.floors.find((f) => f.material === mat && lv(f) === level);
      if (!area) m.floors.push((area = { id: uid(), material: mat, cells: [], ...lvl(level) }));
      area.cells.push(...cells);
    }
    m.floors = m.floors.filter((f) => f.cells.length);
  });
}

export function deleteSelected() {
  const s = useStore.getState();
  const sel = s.selected;
  if (!sel) return;
  s.change((m) => {
    if (sel.type === 'wall') {
      m.walls = m.walls.filter((w) => w.id !== sel.id);
      m.openings = m.openings.filter((o) => o.wallId !== sel.id);
      m.exhibits = m.exhibits.filter((e) => onWall(e)?.wallId !== sel.id);
      m.plaques = m.plaques.filter((p) => p.placement.kind !== 'wall' || p.placement.wallId !== sel.id);
    }
    if (sel.type === 'opening') m.openings = m.openings.filter((o) => o.id !== sel.id);
    if (sel.type === 'exhibit') m.exhibits = m.exhibits.filter((o) => o.id !== sel.id);
    if (sel.type === 'plaque') m.plaques = m.plaques.filter((o) => o.id !== sel.id);
    if (sel.type === 'decor') {
      m.decor = m.decor.filter((o) => o.id !== sel.id);
      // things on a deleted table go back to the library
      m.exhibits = m.exhibits.filter((e) => e.placement.kind === 'wall' || e.placement.hostId !== sel.id);
      m.plaques = m.plaques.filter((p) => p.placement.kind === 'wall' || p.placement.hostId !== sel.id);
    }
    if (sel.type === 'skylight') m.skylights = m.skylights.filter((o) => o.id !== sel.id);
    if (sel.type === 'stair') m.stairs = (m.stairs ?? []).filter((o) => o.id !== sel.id);
  });
  s.set({ selected: null });
}

/** Stairs turn in steps of 90°. */
const stairAngle = (a: number) => Math.round(a / (Math.PI / 2)) * (Math.PI / 2);

export function rotateSelected() {
  const s = useStore.getState();
  const sel = s.selected;
  if (sel?.type === 'spawn') return s.change((m) => void (m.spawn.angle += Math.PI / 4));
  if (sel?.type === 'stair')
    return s.change((m) => {
      const st = m.stairs?.find((x) => x.id === sel.id);
      if (st) st.angle = Math.round((st.angle + Math.PI / 2) / (Math.PI / 2)) * (Math.PI / 2);
    });
  if (sel?.type !== 'decor') return;
  s.change((m) => {
    const d = m.decor.find((d) => d.id === sel.id);
    if (d) d.angle += Math.PI / 4;
  });
}

/** The next view angle along the x or z axis, turning left (-1) or right (1). */
/** Angle in the range -PI..PI. */
export function wrapAngle(a: number) {
  return a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
}

export function nextAxis(yaw: number, dir: -1 | 1) {
  const q = Math.PI / 2;
  const k = yaw / q;
  return (dir > 0 ? Math.floor(k + 1e-3) + 1 : Math.ceil(k - 1e-3) - 1) * q;
}

const VIEW_MARGIN = 12;

/** Keep the Build camera near the building, so you cannot get lost. */
function keepNear(s: ReturnType<typeof useStore.getState>) {
  const b = bounds(s.museum!);
  const c = s.cam;
  const x = Math.max(b.minX - VIEW_MARGIN, Math.min(b.maxX + VIEW_MARGIN, c.x));
  const z = Math.max(b.minZ - VIEW_MARGIN, Math.min(b.maxZ + VIEW_MARGIN, c.z));
  if (x !== c.x || z !== c.z) s.set({ cam: { ...c, x, z } });
}

/** Look at the whole building from above. */
export function viewMuseum() {
  const s = useStore.getState();
  const b = bounds(s.museum!);
  const size = Math.max(b.maxX - b.minX, b.maxZ - b.minZ);
  s.set({ cam: { ...s.cam, x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2, dist: Math.max(10, Math.min(60, size * 1.6)), pitch: undefined } }); // back to the normal tilt
}

const samePt = (p: Point, q: Point) => Math.abs(p.x - q.x) < 1e-3 && Math.abs(p.z - q.z) < 1e-3;

/** Move the dragged thing. Starts from the museum as it was when the drag began. */
function dragItem(d: Extract<Drag, { kind: 'move' }>, g: Point) {
  const s = useStore.getState();
  const orig = d.orig;
  const gs = orig.settings.gridSize;
  const dx = snap(g.x - d.start.x, gs), dz = snap(g.z - d.start.z, gs);
  const { pick } = d;

  if (pick.type === 'wall' || pick.type === 'handle') {
    const w0 = orig.walls.find((w) => w.id === pick.id);
    if (!w0) return;
    const moveEnd = (p: Point) => ({ x: p.x + dx, z: p.z + dz });
    const ends: Point[] = pick.type === 'handle' ? [w0[pick.end!]] : [w0.a, w0.b];
    s.change((m) => {
      m.walls = orig.walls.map((w) => {
        const nw = { ...w };
        if (w.id === pick.id && pick.type === 'wall') return { ...w, a: moveEnd(w.a), b: moveEnd(w.b) };
        if (ends.some((e) => samePt(e, w.a))) nw.a = moveEnd(w.a);
        if (ends.some((e) => samePt(e, w.b))) nw.b = moveEnd(w.b);
        return nw;
      });
      m.walls = m.walls.filter((w) => wallLength(w) > 0.05);
      fitToWalls(m);
    }, false);
    return;
  }
  if (pick.type === 'spawn') {
    s.change((m) => {
      m.spawn.x = orig.spawn.x + snap(g.x - d.start.x, 0.25);
      m.spawn.z = orig.spawn.z + snap(g.z - d.start.z, 0.25);
      m.spawn.level = s.level;
    }, false);
    return;
  }
  if (pick.type === 'decor') {
    s.change((m) => {
      const o = orig.decor.find((x) => x.id === pick.id);
      const n = m.decor.find((x) => x.id === pick.id);
      if (o && n) {
        n.x = o.x + snap(g.x - d.start.x, 0.25);
        n.z = o.z + snap(g.z - d.start.z, 0.25);
        n.angle = o.angle;
        fitToWall(m, n);
      }
    }, false);
    return;
  }
  if (pick.type === 'stair') {
    s.change((m) => {
      const o = orig.stairs?.find((x) => x.id === pick.id);
      const n = m.stairs?.find((x) => x.id === pick.id);
      if (o && n) {
        n.x = o.x + snap(g.x - d.start.x, 0.25);
        n.z = o.z + snap(g.z - d.start.z, 0.25);
      }
    }, false);
    return;
  }
  if (pick.type === 'skylight') {
    s.change((m) => {
      const o = orig.skylights.find((x) => x.id === pick.id);
      const n = m.skylights.find((x) => x.id === pick.id);
      if (o && n) n.center = { x: o.center.x + dx, z: o.center.z + dz };
    }, false);
    return;
  }
  if (pick.type === 'opening') {
    const o = orig.openings.find((x) => x.id === pick.id);
    const w = o && orig.walls.find((w) => w.id === o.wallId);
    if (!o || !w) return;
    const f = wallFrame(w);
    const along = snap((g.x - d.start.x) * f.dx + (g.z - d.start.z) * f.dz, 0.1);
    s.change((m) => {
      const i = m.openings.findIndex((x) => x.id === pick.id);
      m.openings[i] = clampOpening({ ...o, offset: o.offset + along }, w);
    }, false);
    return;
  }
}

/** Make a wall shorter or longer. Its start stays. Walls joined at its end move with it. */
export function setWallLength(m: Museum, id: string, len: number) {
  const w = m.walls.find((w) => w.id === id);
  if (!w || len < 0.1) return;
  const l = wallLength(w);
  if (l < 1e-6) return;
  const old = { ...w.b };
  const nb = { x: w.a.x + ((w.b.x - w.a.x) / l) * len, z: w.a.z + ((w.b.z - w.a.z) / l) * len };
  for (const x of m.walls) {
    if (lv(x) !== lv(w)) continue;
    if (samePt(x.a, old)) x.a = { ...nb };
    if (samePt(x.b, old)) x.b = { ...nb };
  }
  m.walls = m.walls.filter((w) => wallLength(w) > 0.05);
  fitToWalls(m);
}

/** Keep openings and postcards inside their (maybe shorter) walls. */
function fitToWalls(m: Museum) {
  for (const o of m.openings) {
    const w = m.walls.find((w) => w.id === o.wallId);
    if (w) Object.assign(o, clampOpening(o, w));
  }
  m.openings = m.openings.filter((o) => m.walls.some((w) => w.id === o.wallId));
  for (const e of m.exhibits) {
    const pl = onWall(e);
    const w = pl && m.walls.find((w) => w.id === pl.wallId);
    if (pl && w) pl.offset = Math.max(0, Math.min(wallLength(w), pl.offset));
  }
}

// ---------- helpers drawn only in Build mode ----------

const ARROW = (() => {
  const sh = new THREE.Shape();
  sh.moveTo(0, -0.62);
  sh.lineTo(0.2, -0.36);
  sh.lineTo(-0.2, -0.36);
  sh.lineTo(0, -0.62);
  return new THREE.ShapeGeometry(sh);
})();

/** Where Visit mode starts, and which way you look. Drag to move, R to turn. */
function StartMark({ p, selected }: { p: Museum['spawn']; selected: boolean }) {
  const color = selected ? '#2f6bff' : '#2f9e6b';
  return (
    <group position={[p.x, 0, p.z]} rotation={[0, p.angle, 0]} userData={{ pick: { type: 'spawn', id: 'spawn' } }}>
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.24, 0.32, 40]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.24, 40]} />
        <meshBasicMaterial color={color} transparent opacity={0.25} />
      </mesh>
      <mesh geometry={ARROW} position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[1, -1, 1]}>
        <meshBasicMaterial color={color} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0.8, 0]}>
        <cylinderGeometry args={[0.02, 0.02, 1.6, 8]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <mesh position={[0, 1.6, 0]}>
        <sphereGeometry args={[0.1, 16, 12]} />
        <meshBasicMaterial color={color} />
      </mesh>
    </group>
  );
}

function BuildHelpers() {
  const m = useStore((s) => s.museum)!;
  const sel = useStore((s) => s.selected);
  const cam = useStore((s) => s.cam);
  const hover = useStore((s) => s.hover);
  const level = useStore((s) => s.level);
  const here = (x: { level?: number } | undefined) => lv(x) === level;
  const gridHelper = useMemo(() => {
    const g = new THREE.GridHelper(80, 160, '#b9b3a8', '#d4cfc6');
    (g.material as THREE.Material).transparent = true;
    (g.material as THREE.Material).opacity = 0.55;
    (g.material as THREE.Material).depthWrite = false; // never hides the floor, so no flicker
    (g.material as THREE.Material).depthWrite = false;
    return g;
  }, []);
  const selWall = sel?.type === 'wall' ? m.walls.find((w) => w.id === sel.id) : undefined;
  return (
    <group>
      <primitive object={gridHelper} position={[snap(cam.x, 1), 0.006, snap(cam.z, 1)]} />
      {m.openings.map((o) => {
        const w = m.walls.find((w) => w.id === o.wallId);
        if (!w || !here(w)) return null;
        return <OpeningBox key={o.id} o={o} w={w} selected={(sel?.type === 'opening' && sel.id === o.id) || (hover?.type === 'opening' && hover.id === o.id)} danger={hover?.id === o.id} />;
      })}
      {m.skylights.filter(here).map((k) => (
        <SkylightMark key={k.id} s={k} selected={sel?.type === 'skylight' && sel.id === k.id} />
      ))}
      {here(m.spawn) && <StartMark p={m.spawn} selected={sel?.type === 'spawn'} />}
      {selWall &&
        (['a', 'b'] as const).map((end) => (
          <mesh key={end} position={[selWall[end].x, 0.2, selWall[end].z]} userData={{ pick: { type: 'handle', id: selWall.id, end } }}>
            <sphereGeometry args={[0.18, 20, 12]} />
            <meshBasicMaterial color="#2f6bff" />
          </mesh>
        ))}
    </group>
  );
}

function OpeningBox({ o, w, selected, ghost, danger }: { o: Opening; w: Wall; selected?: boolean; ghost?: boolean; danger?: boolean }) {
  const f = wallFrame(w);
  const p = pointOnWall(w, o.offset, 'left', -w.thickness / 2);
  return (
    <mesh
      position={[p.x, o.sill + o.height / 2, p.z]}
      rotation={[0, f.angle, 0]}
      userData={ghost ? undefined : { pick: { type: 'opening', id: o.id } }}
    >
      <boxGeometry args={[o.width, o.height, w.thickness + 0.06]} />
      <meshBasicMaterial color={danger ? '#e0392b' : '#2f6bff'} transparent opacity={ghost ? 0.35 : selected ? 0.3 : 0.0} depthWrite={false} />
    </mesh>
  );
}

function SkylightMark({ s, selected, ghost }: { s: Skylight; selected?: boolean; ghost?: boolean }) {
  const round = s.kind === 'round';
  return (
    <mesh
      position={[s.center.x, 0.02, s.center.z]}
      rotation={[-Math.PI / 2, 0, 0]}
      userData={ghost ? undefined : { pick: { type: 'skylight', id: s.id } }}
    >
      {round ? <circleGeometry args={[s.width / 2, 48]} /> : <planeGeometry args={[s.width, s.depth]} />}
      <meshBasicMaterial color={selected ? '#2f6bff' : '#8fb4e8'} transparent opacity={ghost ? 0.3 : selected ? 0.35 : 0.22} depthWrite={false} />
    </mesh>
  );
}

/** Ring at the snap point and thin lines to the wall ends it lines up with. */
function SnapView({ m }: { m: SnapMark }) {
  const color = m.type === 'end' ? '#22a06b' : m.type === 'line' ? '#2f6bff' : '#8a8780';
  return (
    <group>
      <mesh position={[m.at.x, 0.03, m.at.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[m.type === 'grid' ? 0.08 : 0.14, m.type === 'grid' ? 0.12 : 0.2, 32]} />
        <meshBasicMaterial color={color} depthTest={false} transparent />
      </mesh>
      {m.guides.map(([a, b], i) => {
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        if (len < 0.05) return null;
        return (
          <mesh key={i} position={[(a.x + b.x) / 2, 0.03, (a.z + b.z) / 2]} rotation={[-Math.PI / 2, 0, -Math.atan2(b.z - a.z, b.x - a.x)]}>
            <planeGeometry args={[len, 0.03]} />
            <meshBasicMaterial color="#2f6bff" transparent opacity={0.7} depthTest={false} />
          </mesh>
        );
      })}
    </group>
  );
}

function PreviewView({ p }: { p: Preview }) {
  if (!p) return null;
  if (p.kind === 'point') return <SnapView m={p.mark} />;
  if (p.kind === 'line') {
    const len = Math.hypot(p.b.x - p.a.x, p.b.z - p.a.z);
    return (
      <>
        {p.mark && <SnapView m={p.mark} />}
        <mesh position={[(p.a.x + p.b.x) / 2, 0.6, (p.a.z + p.b.z) / 2]} rotation={[0, -Math.atan2(p.b.z - p.a.z, p.b.x - p.a.x), 0]}>
          <boxGeometry args={[Math.max(0.05, len), 1.2, 0.2]} />
          <meshBasicMaterial color="#2f6bff" transparent opacity={0.35} />
        </mesh>
      </>
    );
  }
  if (p.kind === 'rect') {
    const w = Math.abs(p.b.x - p.a.x), d = Math.abs(p.b.z - p.a.z);
    const cx = (p.a.x + p.b.x) / 2, cz = (p.a.z + p.b.z) / 2;
    if (p.fill)
      return (
        <mesh position={[cx, 0.02, cz]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[Math.max(w, 0.01), Math.max(d, 0.01)]} />
          <meshBasicMaterial color="#2f6bff" transparent opacity={0.3} depthWrite={false} />
        </mesh>
      );
    const walls = roomWalls(p.a, p.b);
    return (
      <>
        {p.mark && <SnapView m={p.mark} />}
        {walls.map((wl, i) => {
          const l = wallLength(wl);
          return (
            <mesh key={i} position={[(wl.a.x + wl.b.x) / 2, 0.6, (wl.a.z + wl.b.z) / 2]} rotation={[0, wallFrame(wl).angle, 0]}>
              <boxGeometry args={[Math.max(0.05, l), 1.2, 0.2]} />
              <meshBasicMaterial color="#2f6bff" transparent opacity={0.35} />
            </mesh>
          );
        })}
      </>
    );
  }
  if (p.kind === 'opening') return <OpeningBox o={p.o} w={p.wall} ghost />;
  if (p.kind === 'exhibit') return <ExhibitMesh e={p.e} ghost />;
  if (p.kind === 'plaque') return <PlaqueMesh p={p.p} ghost />;
  if (p.kind === 'decor') return <DecorItem d={p.d} onBench={false} ghost />;
  if (p.kind === 'skylight') return <SkylightMark s={p.s} ghost />;
  if (p.kind === 'stair') return <StairMesh st={p.st} museum={useStore.getState().museum!} ghost />;
  return null;
}


/** The store keeps the picked model or free model id in modelId. */
function decorRef(kind: Decor['kind'], id: string | null): Partial<Decor> {
  if (kind === 'sign' || kind === 'arrow-sign') return { ...SIGN_DEFAULTS[kind], ...useStore.getState().signLook };
  if (!id) return {};
  if (kind === 'model') return { modelId: id };
  if (kind === 'asset') return { assetId: id };
  return {};
}

/** level field for new things. Ground floor things keep no field, like before. */
const lvl = (level: number) => (level ? { level } : {});
