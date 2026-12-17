import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { bounds, collisionSegments, distToSegment } from '../geometry';
import { ASSET_BY_ID, OBJECT_RADIUS } from '../catalog';
import { HOSTS, isHost, placementFromHits } from '../placement';
import { getMuseum, useStore, type State } from '../store';
import { blocked, groundAt, holeRails, stairGlass, stairShape, levelHeight, levelY, lv, MAX_LEVELS, walkSurfaces } from '../levels';
import { exhibitSize, findPick, pickHits } from './Exhibits';
import type { Decor, Museum, Point } from '../types';
import { wrapAngle } from './BuildControls';
import { lockMouse, makeJumpFilter } from '../pointerLock';

const EYE = 1.6;
const WALK = 3.2;
const RUN = WALK * 1.5;
const FOV = 70;
const ZOOM_FOV = 30; // about 2.3x closer
const MARGIN = 4; // how far you can walk outside the building
const BODY = 0.25;
const REACH = 5; // how far you can look at a postcard


const SEAT_KINDS = new Set(['bench', 'armchair', 'chair', 'stool']);
const NO_POKE = new Set(['table', 'glass-case', 'stand', 'rug', 'sign', 'arrow-sign', 'bookshelf', 'model']);
const CAT_SAYS = ['Meow!', 'Purr…', 'Mrrr?', 'Meow meow!', 'Prrrr…'];
const SIT_EYE = 1.15; // eye height when you sit

/** What a click does with this object in Visit mode, or null. */
function actionOf(d: Decor): 'sit' | 'poke' | null {
  const a = d.assetId ? ASSET_BY_ID[d.assetId] : undefined;
  if (SEAT_KINDS.has(d.kind) || a?.category === 'Seating') return 'sit';
  if (NO_POKE.has(d.kind)) return null;
  return 'poke';
}

/** Things you bump into: wall pieces and furniture. */
function obstacles(m: Museum, level = 0) {
  const segs = collisionSegments({ ...m, walls: m.walls.filter((w) => lv(w) === level) });
  for (const r of holeRails(m)) if (r.level === level) segs.push({ a: r.a, b: r.b, r: 0.05 });
  // glass along the sides of stairs
  for (const st of m.stairs ?? []) if (st.level === level) for (const g of stairGlass(st, m)) segs.push({ a: g.a, b: g.b, r: 0.03 });
  // post in the middle of spiral stairs
  for (const st of m.stairs ?? []) {
    const c = st.kind === 'spiral' ? stairShape(st, m).steps[0] : null;
    if (c && st.level === level) segs.push({ a: c, b: c, r: 0.1 });
  }
  for (const d of m.decor) {
    if (lv(d) !== level) continue;
    if (isHost(d)) {
      const h = HOSTS[d.kind];
      const c = Math.cos(d.angle), s = Math.sin(d.angle);
      const half = Math.max(0, h.w / 2 - h.d / 2);
      segs.push({ a: { x: d.x - c * half, z: d.z + s * half }, b: { x: d.x + c * half, z: d.z - s * half }, r: h.d / 2 });
    } else if (d.kind === 'bench') {
      const c = Math.cos(d.angle), s = Math.sin(d.angle);
      segs.push({ a: { x: d.x - c * 0.6, z: d.z + s * 0.6 }, b: { x: d.x + c * 0.6, z: d.z - s * 0.6 }, r: 0.22 });
    } else if (d.assetId && ASSET_BY_ID[d.assetId]) {
      // Free model: a capsule along its longer side. Small things have radius 0.
      const a = ASSET_BY_ID[d.assetId];
      if (!a.radius) continue;
      const long = Math.max(a.size.x, a.size.z), short = Math.min(a.size.x, a.size.z);
      const half = (long - short) / 2;
      const ang = a.size.x >= a.size.z ? d.angle : d.angle + Math.PI / 2;
      const c = Math.cos(ang), s = Math.sin(ang);
      segs.push({ a: { x: d.x - c * half, z: d.z + s * half }, b: { x: d.x + c * half, z: d.z - s * half }, r: Math.min(a.radius, short / 2) });
    } else {
      const model = d.modelId ? useStore.getState().models[d.modelId] : undefined;
      const r = model ? (Math.max(model.size.x, model.size.z) * model.scale) / 2 : OBJECT_RADIUS[d.kind];
      if (r) segs.push({ a: { x: d.x, z: d.z }, b: { x: d.x, z: d.z }, r });
    }
  }
  return segs;
}

/** Push the body out of anything it overlaps. This makes you slide along walls. */
function resolve(p: Point, segs: ReturnType<typeof obstacles>) {
  for (let iter = 0; iter < 4; iter++) {
    let moved = false;
    for (const s of segs) {
      const { d, cx, cz } = distToSegment(p, s.a, s.b);
      const min = s.r + BODY;
      if (d < min) {
        if (d < 1e-6) {
          p.x += min;
        } else {
          p.x = cx + ((p.x - cx) / d) * min;
          p.z = cz + ((p.z - cz) / d) * min;
        }
        moved = true;
      }
    }
    if (!moved) break;
  }
}

export function WalkControls() {
  const { camera, gl, scene } = useThree();
  const keys = useRef(new Set<string>());
  const look = useRef({ yaw: 0, pitch: 0 });
  const pos = useRef<Point>({ x: 0, z: 0 });
  const vel = useRef({ x: 0, z: 0 });
  const bob = useRef(0);
  const zoom = useRef(false);
  const grabStart = useRef(false);
  const ray = useMemo(() => new THREE.Raycaster(), []);
  const center = useMemo(() => new THREE.Vector2(0, 0), []);
  const museum = useStore((s) => s.museum)!;
  const segsByLevel = useMemo(() => Array.from({ length: MAX_LEVELS }, (_, l) => obstacles(museum, l)), [museum.walls, museum.openings, museum.decor, museum.stairs]); // eslint-disable-line
  const surfaces = useMemo(() => walkSurfaces(museum), [museum.walls, museum.stairs, museum.floors, museum.settings.wallHeight]); // eslint-disable-line
  const y = useRef(0); // feet height
  const vy = useRef(0);

  /** Sit down on a seat and look where it faces. */
  const sit = (id: string) => {
    const s = useStore.getState();
    const d = s.museum!.decor.find((x) => x.id === id);
    if (!d) return;
    keys.current.clear();
    vel.current = { x: 0, z: 0 };
    look.current = { yaw: d.angle + Math.PI, pitch: -0.05 };
    s.set({ seatId: id, hoverThing: null });
  };
  /** Stand up in front of the seat. */
  const stand = () => {
    const s = useStore.getState();
    const d = s.museum!.decor.find((x) => x.id === s.seatId);
    s.set({ seatId: null });
    if (!d) return;
    const m = s.museum!;
    pos.current = { x: d.x + Math.sin(d.angle) * 0.8, z: d.z + Math.cos(d.angle) * 0.8 };
    y.current = levelY(m, lv(d));
    resolve(pos.current, obstacles(m, lv(d)));
  };
  /** A small reaction: a cat talks, a plant sways, a lamp turns on or off. */
  const poke = (id: string) => {
    const s = useStore.getState();
    const d = s.museum!.decor.find((x) => x.id === id);
    if (!d) return;
    const now = performance.now();
    const p: Partial<ReturnType<typeof useStore.getState>> = { poke: { id, at: now } };
    if (d.kind === 'cat' || d.kind === 'sitting-cat') p.say = { text: CAT_SAYS[Math.floor(Math.random() * CAT_SAYS.length)], at: now };
    if (d.kind === 'floor-lamp') p.lampOff = { ...s.lampOff, [id]: !s.lampOff[id] };
    s.set(p);
  };

  // Start at the start marker.
  const goStart = useStore((s) => s.goStart);
  useEffect(() => {
    const sp = getMuseum().spawn;
    const m = getMuseum();
    pos.current = { x: sp.x, z: sp.z };
    vel.current = { x: 0, z: 0 };
    look.current = { yaw: sp.angle, pitch: 0 };
    y.current = levelY(m, lv(sp));
    vy.current = 0;
    resolve(pos.current, obstacles(m, lv(sp)));
    useStore.getState().set({ seatId: null, hoverThing: null });
  }, [goStart]);

  useEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = FOV;
      camera.updateProjectionMatrix();
    }
    return () => {
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.fov = 45;
        camera.updateProjectionMatrix();
      }
      // Build mode starts where you stopped walking.
      const s = useStore.getState();
      const level = s.museum ? Math.max(0, Math.min(MAX_LEVELS - 1, Math.floor((y.current + 0.5) / levelHeight(s.museum)))) : 0;
      s.set({ cam: { ...s.cam, x: pos.current.x, z: pos.current.z, yaw: look.current.yaw }, level, seatId: null, hoverThing: null });
      if (document.pointerLockElement) document.exitPointerLock();
    };
  }, [camera]);

  useEffect(() => {
    const el = gl.domElement;
    const lock = () => {
      const s = useStore.getState();
      if (s.viewerId) return;
      // Browsers wait about one second after Esc before they allow a new lock.
      lockMouse(el);
    };
    const jumps = makeJumpFilter();
    const onLock = () => {
      const locked = document.pointerLockElement === el;
      const s = useStore.getState();
      // Esc while holding a postcard puts it back.
      if (!locked && s.grabId) {
        s.undo();
        s.set({ grabId: null });
      }
      // Esc in the postcard view: close it and show a small hint, not the menu.
      if (!locked && s.viewerId) s.set({ viewerId: null, resumeHint: true });
      s.set(locked ? { locked, resumeHint: false } : { locked });
      if (!locked) keys.current.clear();
      jumps.reset();
    };
    const move = (e: MouseEvent) => {
      if (document.pointerLockElement !== el || useStore.getState().viewerId) return;
      // Browsers sometimes send one huge jump. Skip it.
      if (!jumps.ok(e.movementX, e.movementY)) return;
      const { mouseSpeed, invertY } = useStore.getState().walk;
      const k = 0.0022 * mouseSpeed * (camera instanceof THREE.PerspectiveCamera ? camera.fov / FOV : 1); // slower when zoomed
      look.current.yaw = wrapAngle(look.current.yaw - e.movementX * k);
      look.current.pitch -= e.movementY * k * (invertY ? -1 : 1);
      look.current.pitch = Math.max(-1.45, Math.min(1.45, look.current.pitch));
    };
    const down = (e: MouseEvent) => {
      if (document.pointerLockElement !== el) return lock();
      if (e.button === 2) zoom.current = true; // hold right button to look closer
      if (e.button !== 0) return;
      const s = useStore.getState();
      // The mouse stays locked while a postcard is open, so the browser does not show its notice again.
      if (s.viewerId) return s.set({ viewerId: null });
      if (s.grabId) {
        s.set({ grabId: null }); // hang it here
        return;
      }
      if (s.hoverId) {
        keys.current.clear();
        s.set({ viewerId: s.hoverId });
        return;
      }
      if (s.seatId) return stand();
      if (s.hoverThing?.action === 'sit') return sit(s.hoverThing.id);
      if (s.hoverThing?.action === 'poke') poke(s.hoverThing.id);
    };
    const kd = (e: KeyboardEvent) => {
      if (document.pointerLockElement !== el) return;
      const s = useStore.getState();
      if (s.viewerId) return; // the postcard view handles its own keys
      if (s.seatId) {
        // Sitting: E or a walk key stands you up.
        if (['KeyE', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) stand();
        if (e.code !== 'KeyE') keys.current.add(e.code);
        return;
      }
      keys.current.add(e.code);
      if (e.code === 'KeyE' && !s.grabId && !s.hoverId && s.hoverThing?.action === 'sit') return sit(s.hoverThing.id);
      if (e.code === 'KeyE') {
        if (s.grabId) {
          s.undo(); // put it back where it was
          s.set({ grabId: null });
        } else if (s.hoverId) {
          s.beginGesture();
          grabStart.current = true;
          s.set({ grabId: s.hoverId });
        }
      }
    };
    const ku = (e: KeyboardEvent) => keys.current.delete(e.code);
    const up = (e: MouseEvent) => {
      if (e.button === 2) zoom.current = false;
    };
    const menu = (e: Event) => e.preventDefault();
    el.addEventListener('mousedown', down);
    window.addEventListener('mouseup', up);
    el.addEventListener('contextmenu', menu);
    document.addEventListener('pointerlockchange', onLock);
    document.addEventListener('mousemove', move);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    return () => {
      el.removeEventListener('mousedown', down);
      window.removeEventListener('mouseup', up);
      el.removeEventListener('contextmenu', menu);
      document.removeEventListener('pointerlockchange', onLock);
      document.removeEventListener('mousemove', move);
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
    };
  }, [gl]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    // Smooth zoom: narrow view while the right button is held.
    if (camera instanceof THREE.PerspectiveCamera) {
      const want = zoom.current && document.pointerLockElement ? ZOOM_FOV : FOV;
      if (Math.abs(camera.fov - want) > 0.05) {
        camera.fov += (want - camera.fov) * (1 - Math.exp(-dt * 12));
        camera.updateProjectionMatrix();
      }
    }
    const s = useStore.getState();
    if (s.seatId) {
      const d = s.museum!.decor.find((x) => x.id === s.seatId);
      if (d) {
        camera.position.set(d.x + Math.sin(d.angle) * 0.05, levelY(s.museum!, lv(d)) + SIT_EYE, d.z + Math.cos(d.angle) * 0.05);
        camera.rotation.set(look.current.pitch, look.current.yaw, 0, 'YXZ');
        camera.updateMatrixWorld();
        pos.current = { x: d.x, z: d.z };
        lookAt(s);
        return;
      }
      s.set({ seatId: null });
    }
    const k = keys.current;
    const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const r = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const speed = k.has('ShiftLeft') || k.has('ShiftRight') ? RUN : WALK;
    const yaw = look.current.yaw;
    // forward is -Z in camera space
    let tx = -Math.sin(yaw) * f + Math.cos(yaw) * r;
    let tz = -Math.cos(yaw) * f - Math.sin(yaw) * r;
    const l = Math.hypot(tx, tz);
    if (l > 0) {
      tx = (tx / l) * speed;
      tz = (tz / l) * speed;
    }
    // soft start and stop (about 0.15 s)
    const a = 1 - Math.exp(-dt / 0.06);
    vel.current.x += (tx - vel.current.x) * a;
    vel.current.z += (tz - vel.current.z) * a;
    const p = pos.current;
    const m = s.museum!;
    const level = Math.max(0, Math.min(MAX_LEVELS - 1, Math.floor((y.current + 0.5) / levelHeight(m))));
    // Move one axis at a time, so you slide along the side of stairs.
    const tryMove = (nx: number, nz: number) => {
      if (!blocked(surfaces, { x: nx, z: nz }, y.current)) {
        p.x = nx;
        p.z = nz;
      }
    };
    tryMove(p.x + vel.current.x * dt, p.z);
    tryMove(p.x, p.z + vel.current.z * dt);
    resolve(p, segsByLevel[level]);
    // Stand on the highest floor or step under your feet. Fall softly when it is lower.
    const ground = groundAt(surfaces, p, y.current);
    if (ground >= y.current - 0.01) {
      y.current += (ground - y.current) * Math.min(1, dt * 18);
      vy.current = 0;
    } else {
      vy.current -= 9.8 * dt;
      y.current = Math.max(ground, y.current + vy.current * dt);
    }
    // Stay near the building.
    const b = bounds(s.museum!);
    p.x = Math.max(b.minX - MARGIN, Math.min(b.maxX + MARGIN, p.x));
    p.z = Math.max(b.minZ - MARGIN, Math.min(b.maxZ + MARGIN, p.z));

    const v = Math.hypot(vel.current.x, vel.current.z);
    bob.current += v * dt * 5.5;
    const bobY = s.walk.headBob ? Math.sin(bob.current) * 0.025 * Math.min(1, v / WALK) : 0;
    camera.position.set(p.x, y.current + EYE + bobY, p.z);
    camera.rotation.set(look.current.pitch, yaw, 0, 'YXZ');
    camera.updateMatrixWorld();

    lookAt(s);
  });

  /** What are we looking at? */
  function lookAt(s: ReturnType<typeof useStore.getState>) {
    ray.setFromCamera(center, camera);
    ray.far = s.grabId ? 8 : REACH;
    const hits = ray.intersectObjects(scene.children, true);
    if (s.grabId) {
      moveGrabbed(s.grabId, hits);
      return;
    }
    let hover: string | null = null;
    let thing: State['hoverThing'] = null;
    for (const h of hits) {
      if (seeThrough(h.object)) continue; // glass, rails, glow
      const pk = findPick(h.object);
      if (!pk) break; // a post, floor or ceiling is in the way
      if (pk.type === 'decor' && pk.id === s.seatId) continue;
      if (pk.type === 'exhibit') hover = pk.id;
      if (pk.type === 'decor' && h.distance < 3) {
        const d = s.museum!.decor.find((x) => x.id === pk.id);
        const action = d ? actionOf(d) : null;
        if (action && !(action === 'sit' && s.seatId)) thing = { id: pk.id, action };
      }
      break;
    }
    if (hover !== s.hoverId) s.set({ hoverId: hover });
    if (thing?.id !== s.hoverThing?.id || thing?.action !== s.hoverThing?.action) s.set({ hoverThing: thing });
  }

  return null;
}

/** Glass and similar parts: the view goes through them. */
function seeThrough(o: THREE.Object3D | null) {
  for (; o; o = o.parent) if (o.userData?.noPick) return true;
  return false;
}

/** The grabbed postcard follows your view along walls, tables and cases. */
function moveGrabbed(id: string, hits: THREE.Intersection[]) {
  const s = useStore.getState();
  const m = s.museum!;
  const e = m.exhibits.find((e) => e.id === id);
  if (!e) return;
  const placement = placementFromHits(pickHits(hits), m, exhibitSize(e), {
    skip: id,
    angle: e.placement.kind === 'wall' ? 0 : e.placement.angle,
  });
  // Change the museum only when the spot is new. A change every frame redraws the whole scene.
  if (!placement || samePlacement(placement, e.placement)) return;
  s.change((mm) => {
    const x = mm.exhibits.find((x) => x.id === id);
    if (x) x.placement = placement;
  }, false);
}

function samePlacement(a: object, b: object) {
  const ka = Object.keys(a) as (keyof typeof a)[];
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
}
