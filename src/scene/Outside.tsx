import { useLoader } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { bounds } from '../geometry';
import { useStore } from '../store';
import type { LightMood, Museum } from '../types';

/**
 * The world outside the windows: sky, Norwegian fjord mountains, water,
 * a grass hill with pines under the museum, and a big cat lying on a ridge.
 * Everything is cheap: colors are baked into vertices, no lights, no shadows.
 */

const WATER = -10; // fjord level, the museum stands on a hill above it
const SKY_R = 300;
const CAT_URL = `${import.meta.env.BASE_URL}assets/outside/cat.png`;

type Palette = {
  zenith: string; horizon: string; glow: string; cloud: string;
  sun: string; ambient: string; haze: string;
  forest: string; rock: string; snow: string; grass: string; dirt: string;
  waterNear: string; waterFar: string;
  ground: string; // light on near grass and pines
  pine: string;
  catTint: string; catHaze: number;
};

const PALETTES: Record<LightMood, Palette> = {
  day: {
    zenith: '#5689cf', horizon: '#dde8f2', glow: '#fff6e0', cloud: '255,255,255',
    sun: '#fff1da', ambient: '#a9bbd2', haze: '#c4d4e5',
    forest: '#3a5a2e', rock: '#7c7b74', snow: '#f3f6f9', grass: '#6a8a45', dirt: '#7b7466',
    waterNear: '#1f4558', waterFar: '#8eb0c6',
    ground: '#f4f1e8', pine: '#3b6232',
    catTint: '#f6f8fc', catHaze: 0.08,
  },
  evening: {
    zenith: '#3b4a75', horizon: '#f2b27c', glow: '#ffd29a', cloud: '255,206,160',
    sun: '#ffab66', ambient: '#7c6f92', haze: '#cf9c8f',
    forest: '#34442c', rock: '#7a6762', snow: '#f7d3b6', grass: '#7d8c4a', dirt: '#6f5f52',
    waterNear: '#28324c', waterFar: '#d19c88',
    ground: '#e9c8a2', pine: '#55663c',
    catTint: '#ffd9b8', catHaze: 0.12,
  },
};

/** Same sun as in Lighting (Room.tsx). */
const SUN: Record<LightMood, { elev: number; azim: number }> = {
  day: { elev: 0.95, azim: 0.6 },
  evening: { elev: 0.62, azim: 2.3 },
};

function sunDir(mood: LightMood) {
  const s = SUN[mood];
  return new THREE.Vector3(Math.cos(s.elev) * Math.sin(s.azim), Math.sin(s.elev), Math.cos(s.elev) * Math.cos(s.azim));
}

// ---------- small helpers ----------

function rand(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Smooth noise around a circle, so it has no seam. t in 0..1. */
function ringNoise(seed: number, cells: number) {
  const r = rand(seed);
  const v = Array.from({ length: cells }, () => r());
  return (t: number) => {
    const x = (((t % 1) + 1) % 1) * cells;
    const i = Math.floor(x), f = x - i;
    const k = f * f * (3 - 2 * f);
    return v[i % cells] * (1 - k) + v[(i + 1) % cells] * k;
  };
}

function fractal(seed: number, base: number, octaves: number) {
  const n = Array.from({ length: octaves }, (_, o) => ringNoise(seed + o * 101, base << o));
  return (t: number) => {
    let s = 0, a = 1, sum = 0;
    for (const f of n) { s += f(t) * a; sum += a; a *= 0.5; }
    return s / sum;
  };
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const col = (hex: string) => new THREE.Color(hex);

function meshFrom(pos: number[], colors: number[], idx: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(idx);
  return g;
}

/** Quads between rows of a polar grid: rows[k][i] -> vertex index. */
function gridIndex(rows: number, seg: number) {
  const idx: number[] = [];
  for (let k = 0; k < rows - 1; k++)
    for (let i = 0; i < seg; i++) {
      const a = k * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  return idx;
}

// ---------- where the cat lies ----------

/**
 * Angle (around the museum center) where you see the cat: straight out of the first window
 * on the lowest floor, where that view meets the near mountains.
 */
function catAngle(m: Museum, cx: number, cz: number) {
  let best: { o: Museum['openings'][0]; w: Museum['walls'][0] } | null = null;
  for (const o of m.openings) {
    if (o.kind !== 'window') continue;
    const w = m.walls.find((w) => w.id === o.wallId);
    if (w && (!best || (w.level ?? 0) < (best.w.level ?? 0))) best = { o, w };
  }
  if (!best) return Math.PI / 2; // no windows: east
  const { o, w } = best;
  const ex = w.b.x - w.a.x, ez = w.b.z - w.a.z;
  const len = Math.hypot(ex, ez) || 1;
  const px = w.a.x + (ex * o.offset) / len - cx, pz = w.a.z + (ez * o.offset) / len - cz;
  // wall normal, pointing away from the museum center
  let nx = -ez / len, nz = ex / len;
  if (nx * px + nz * pz < 0) (nx = -nx), (nz = -nz);
  // walk from the window along the normal until the mountain ring
  const bq = px * nx + pz * nz, t = -bq + Math.sqrt(bq * bq - (px * px + pz * pz - CAT_R * CAT_R));
  return Math.atan2(px + nx * t, pz + nz * t);
}

// Cat picture: 379 x 221 px. Its belly lies on this line (u, v from bottom-left, 0..1).
const CAT_W = 23;
const CAT_H = (CAT_W * 221) / 379;
const CAT_R = 132; // just behind the ridge top of the near mountains
const catLine = (u: number) => 0.05 + 0.625 * (u - 0.1);
const SLOPE_K = (0.625 * CAT_H) / CAT_W; // the belly line rises this much per meter

/**
 * The ridge seen from the window, s = meters to the right of the window view.
 * A long slope rising to the right, with a peak on it. The cat lies on the top of the peak.
 */
const PEAK_S = 41;
const PEAK_H = 46; // above water
const CAT_S = PEAK_S - 2;

type Cat = { anchor: number; angle: number; y0: number };

const sOf = (a: number, anchor: number) => -Math.atan2(Math.sin(a - anchor), Math.cos(a - anchor)) * CAT_R;
const catU = (s: number) => 0.5 + (s - CAT_S) / CAT_W;

/** Ridge height, and how much it replaces the random mountains (0..1). */
function viewRidge(s: number, cat: Cat) {
  const natural = 18 + SLOPE_K * s + 13 * Math.exp(-(((s - PEAK_S) / 12.9) ** 2));
  const u = catU(s);
  const line = cat.y0 + catLine(u) * CAT_H - WATER;
  const w = smooth(-0.6, 0.05, u) * (1 - smooth(0.95, 1.6, u));
  return { h: natural * (1 - w) + line * w, weight: smooth(-40, -5, s) * (1 - smooth(50, 90, s)) };
}

// ---------- mountains ----------

type Layer = { rTop: number; rBottom: number; min: number; max: number; haze: number; seed: number };

const LAYERS: Layer[] = [
  { rTop: 130, rBottom: 96, min: 10, max: 44, haze: 0.12, seed: 11 },
  { rTop: 190, rBottom: 152, min: 26, max: 72, haze: 0.38, seed: 23 },
  { rTop: 262, rBottom: 218, min: 44, max: 100, haze: 0.6, seed: 37 },
];
const ROWS = [0, 0.15, 0.28, 0.4, 0.5, 0.59, 0.67, 0.74, 0.8, 0.85, 0.89, 0.925, 0.955, 0.98, 1];
const SEG = 720;

function mountainGeometry(L: Layer, p: Palette, sun: THREE.Vector3, cx: number, cz: number, cat: Cat | null) {
  const shape = fractal(L.seed, 12, 5);
  const sharp = fractal(L.seed + 3, 30, 3);
  const streak = fractal(L.seed + 7, 140, 3);
  const patch = fractal(L.seed + 13, 40, 3);
  const fine = fractal(L.seed + 17, 360, 2);
  const heights: number[] = [];
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG;
    // rounded big shapes plus sharp ridges, like old glacier mountains
    const ridge = 1 - Math.abs(2 * sharp(t) - 1);
    const n = 0.7 * shape(t) + 0.3 * ridge;
    let h = L.min + (L.max - L.min) * Math.pow(Math.min(1, n * 1.15), 1.5);
    if (cat) {
      const r = viewRidge(sOf(t * Math.PI * 2, cat.anchor), cat);
      h = h * (1 - r.weight) + r.h * r.weight;
    }
    heights.push(h);
  }
  const ds = ((Math.PI * 2) / SEG) * L.rTop;
  const haze = col(p.haze), sunC = col(p.sun), amb = col(p.ambient);
  const forest = col(p.forest), rock = col(p.rock), snow = col(p.snow);
  const pos: number[] = [], colors: number[] = [];
  const c = new THREE.Color(), lit = new THREE.Color();
  const n = new THREE.Vector3();
  for (const t of ROWS) {
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      const H = heights[i];
      const r = L.rBottom + (L.rTop - L.rBottom) * Math.pow(t, 0.8);
      const y = WATER + H * t;
      const sx = Math.sin(a), sz = Math.cos(a);
      pos.push(cx + sx * r, y, cz + sz * r);
      // fake normal: faces the museum, leans up, turns with the ridge slope
      const slope = (heights[Math.min(SEG, i + 1)] - heights[Math.max(0, i - 1)]) / (2 * ds);
      n.set(-sx, 0.75, -sz).addScaledVector(new THREE.Vector3(sz, 0, -sx), slope * 1.4).normalize();
      const light = Math.max(0, n.dot(sun));
      // forest low, rock higher, snow on the tops; noise makes gullies and patches
      const u = i / SEG;
      const s = streak(u + t * 0.03), q = patch(u + t * 0.11);
      const abs = H * t + (q - 0.5) * 22 + (s - 0.5) * 8;
      const tree = L.max * 0.5;
      c.copy(forest).lerp(rock, smooth(tree - 6, tree + 8, abs));
      c.lerp(snow, smooth(L.max * 0.82, L.max * 0.9, abs) * smooth(0.35, 0.6, s));
      c.multiplyScalar((0.72 + 0.5 * s) * (0.85 + 0.3 * fine(u + t * 0.02)));
      lit.copy(amb).multiplyScalar(0.6).add(new THREE.Color().copy(sunC).multiplyScalar(0.85 * light));
      c.multiply(lit);
      // soft shadow under the cat
      if (cat && L === LAYERS[0]) {
        const u = catU(sOf(a, cat.anchor));
        const under = smooth(-0.05, 0.15, u) * (1 - smooth(0.85, 1.05, u));
        c.multiplyScalar(1 - 0.45 * under * smooth(0.82, 1, t));
      }
      // haze: far away and low over the water
      c.lerp(haze, Math.min(1, L.haze + (1 - t) * 0.12));
      colors.push(c.r, c.g, c.b);
    }
  }
  return meshFrom(pos, colors, gridIndex(ROWS.length, SEG));
}

// ---------- water and hill ----------

function waterGeometry(p: Palette, cx: number, cz: number) {
  const seg = 96, radii = [0, 40, 80, 130, 200, 290];
  const near = col(p.waterNear), far = col(p.waterFar), c = new THREE.Color();
  const pos: number[] = [], colors: number[] = [];
  for (const r of radii)
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      pos.push(cx + Math.sin(a) * r, WATER, cz + Math.cos(a) * r);
      c.copy(near).lerp(far, smooth(30, 280, r));
      colors.push(c.r, c.g, c.b);
    }
  return meshFrom(pos, colors, gridIndex(radii.length, seg));
}

/**
 * The museum stands on a flat hilltop, a bit bigger than the building (you can walk 4 m outside).
 * Right after it the hill falls down to the fjord, round like a dome,
 * so from the windows you see the slope, the water and the mountains.
 */
const SLOPE: [number, number][] = [[0, -0.12], [2, -0.75], [5, -2.0], [9, -3.9], [14, -6.4], [20, -8.8], [27, WATER - 0.6]];
const TERRACE = 4.5;

type Box = { minX: number; minZ: number; maxX: number; maxZ: number };
type Hill = { box: Box; reach: number; edge: (t: number) => number };

function makeHill(box: Box): Hill {
  const noise = fractal(5, 9, 3);
  const reach = Math.hypot(box.maxX - box.minX, box.maxZ - box.minZ) / 2 + TERRACE + 4 + SLOPE[SLOPE.length - 1][0];
  return { box, reach, edge: (t) => noise(t) * 3 };
}

/** Height of the hill at a point. */
function hillY(h: Hill, x: number, z: number) {
  const b = h.box;
  const dx = Math.max(b.minX - x, 0, x - b.maxX), dz = Math.max(b.minZ - z, 0, z - b.maxZ);
  const a = Math.atan2(x - (b.minX + b.maxX) / 2, z - (b.minZ + b.maxZ) / 2) / (Math.PI * 2);
  const d = Math.hypot(dx, dz) - TERRACE - h.edge(a + 1);
  if (d <= 0) return SLOPE[0][1];
  for (let k = 1; k < SLOPE.length; k++) {
    const [x1, y1] = SLOPE[k], [x0, y0] = SLOPE[k - 1];
    if (d <= x1) return y0 + ((y1 - y0) * (d - x0)) / (x1 - x0);
  }
  return WATER - 0.6;
}

function hillGeometry(p: Palette, cx: number, cz: number, h: Hill) {
  const seg = 160;
  const light = col(p.ground);
  const g = fractal(9, 70, 3);
  const rows: number[] = [0];
  for (let r = 3; r < h.reach; r += 1.5) rows.push(r);
  rows.push(h.reach);
  const grass = col(p.grass), forest = col(p.forest), rock = col(p.rock), haze = col(p.haze), c = new THREE.Color();
  const pos: number[] = [], colors: number[] = [];
  for (const r of rows)
    for (let i = 0; i <= seg; i++) {
      const t = i / seg, a = t * Math.PI * 2;
      const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
      const y = hillY(h, x, z);
      pos.push(x, y, z);
      const v = g(t + r * 0.004);
      c.copy(grass).lerp(forest, smooth(-0.5, -4, y)).multiplyScalar(0.85 + 0.3 * v);
      c.lerp(rock, smooth(0.55, 0.8, v) * smooth(-1.5, -5, y) * 0.8).multiply(light);
      c.lerp(haze, smooth(-4, -10, y) * 0.2);
      colors.push(c.r, c.g, c.b);
    }
  return meshFrom(pos, colors, gridIndex(rows.length, seg));
}

/** Low pines on the hill, two cones each. Shading baked from the sun. */
function pineGeometry(p: Palette, sun: THREE.Vector3) {
  const parts = [
    new THREE.CylinderGeometry(0.12, 0.16, 1, 5).translate(0, 0.5, 0),
    new THREE.ConeGeometry(1.3, 2.6, 7).translate(0, 2.1, 0),
    new THREE.ConeGeometry(0.95, 2.2, 7).translate(0, 3.5, 0),
  ];
  const pos: number[] = [], colors: number[] = [], idx: number[] = [];
  const trunk = col(p.dirt).multiplyScalar(0.6), leaf = col(p.pine), light = col(p.ground);
  const n = new THREE.Vector3(), c = new THREE.Color();
  parts.forEach((g, k) => {
    const gi = g.toNonIndexed();
    gi.computeVertexNormals();
    const P = gi.getAttribute('position'), N = gi.getAttribute('normal');
    const base = pos.length / 3;
    for (let i = 0; i < P.count; i++) {
      pos.push(P.getX(i), P.getY(i), P.getZ(i));
      n.fromBufferAttribute(N, i);
      c.copy(k === 0 ? trunk : leaf).multiply(light).multiplyScalar(0.62 + 0.5 * Math.max(0, n.dot(sun)));
      colors.push(c.r, c.g, c.b);
      idx.push(base + i);
    }
    g.dispose();
    gi.dispose();
  });
  return meshFrom(pos, colors, idx);
}

/** Pines on the hill, most of them down the slope. None right in front of the cat, so the view stays open. */
function pines(geo: THREE.BufferGeometry, mat: THREE.Material, cx: number, cz: number, h: Hill, count: number, catAngle: number) {
  const r = rand(77);
  const list: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion();
  for (let tries = 0; list.length < count && tries < count * 20; tries++) {
    const a = r() * Math.PI * 2, d = r() * h.reach;
    const x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d;
    const y = hillY(h, x, z);
    if (y > -0.5 || y < WATER + 2) continue; // not on the terrace, not in the water
    const off = Math.abs(Math.atan2(Math.sin(a - catAngle), Math.cos(a - catAngle)));
    if (off < 0.7) continue;
    const s = 0.7 + r() * 0.9;
    list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y - 0.2, z), q, new THREE.Vector3(s, s * (1 + r() * 0.5), s)));
  }
  const im = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach((mx, i) => im.setMatrixAt(i, mx));
  im.computeBoundingSphere();
  im.raycast = () => {};
  return im;
}

// ---------- sky ----------

function skyTexture(mood: LightMood, p: Palette) {
  const W = 2048, H = 1024;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  const grd = g.createLinearGradient(0, 0, 0, H / 2);
  grd.addColorStop(0, p.zenith);
  if (mood === 'evening') grd.addColorStop(0.6, '#a6889c');
  grd.addColorStop(1, p.horizon);
  g.fillStyle = grd;
  g.fillRect(0, 0, W, H / 2);
  g.fillStyle = p.horizon;
  g.fillRect(0, H / 2, W, H / 2);
  // sun glow, same place as the sun light (see sphere uv: u = (azim + PI/2) / 2PI)
  const s = SUN[mood];
  const sx = (((s.azim + Math.PI / 2) / (Math.PI * 2)) % 1) * W, sy = (0.5 - s.elev / Math.PI) * H;
  for (const dx of [-W, 0, W]) {
    const sg = g.createRadialGradient(sx + dx, sy, 0, sx + dx, sy, 260);
    sg.addColorStop(0, p.glow);
    sg.addColorStop(0.08, p.glow + 'cc');
    sg.addColorStop(1, p.glow + '00');
    g.fillStyle = sg;
    g.fillRect(sx + dx - 260, sy - 260, 520, 520);
  }
  // soft clouds, low in the sky, wrap around
  const r = rand(mood === 'day' ? 3 : 4);
  for (let k = 0; k < 18; k++) {
    const cx = r() * W, cy = H * (0.22 + r() * 0.24);
    for (let i = 0; i < 22; i++) {
      const x = cx + (r() - 0.5) * 300, y = cy + (r() - 0.5) * 40, sz = 20 + r() * 50;
      for (const dx of [-W, 0, W]) {
        const cg = g.createRadialGradient(x + dx, y, 0, x + dx, y, sz);
        cg.addColorStop(0, `rgba(${p.cloud},${mood === 'day' ? 0.2 : 0.26})`);
        cg.addColorStop(1, `rgba(${p.cloud},0)`);
        g.fillStyle = cg;
        g.fillRect(x + dx - sz, y - sz, sz * 2, sz * 2);
      }
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ---------- cat ----------

const catVert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const catFrag = /* glsl */ `
uniform sampler2D map;
uniform vec3 tint;
uniform vec3 haze;
uniform float hazeAmount;
varying vec2 vUv;
void main() {
  vec4 t = texture2D(map, vUv);
  if (t.a < 0.02) discard;
  // darker near the belly line, where it touches the grass
  float line = 0.05 + 0.625 * (vUv.x - 0.1);
  float touch = smoothstep(line - 0.02, line + 0.16, vUv.y);
  vec3 c = t.rgb * tint * mix(0.62, 1.0, touch);
  c = mix(c, haze, hazeAmount);
  gl_FragColor = vec4(c, t.a);
  #include <colorspace_fragment>
}`;

function CatOnHill({ cat, p, cx, cz }: { cat: Cat; p: Palette; cx: number; cz: number }) {
  const tex = useLoader(THREE.TextureLoader, CAT_URL);
  const mat = useMemo(() => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return new THREE.ShaderMaterial({
      uniforms: {
        map: { value: tex },
        tint: { value: col(p.catTint) },
        haze: { value: col(p.haze) },
        hazeAmount: { value: p.catHaze },
      },
      vertexShader: catVert,
      fragmentShader: catFrag,
      transparent: true,
      depthWrite: false,
      fog: false,
    });
  }, [tex, p]);
  useEffect(() => () => mat.dispose(), [mat]);
  const geo = useMemo(() => new THREE.PlaneGeometry(CAT_W, CAT_H).translate(0, CAT_H / 2, 0), []);
  useEffect(() => () => geo.dispose(), [geo]);
  const x = cx + Math.sin(cat.angle) * CAT_R, z = cz + Math.cos(cat.angle) * CAT_R;
  return (
    <mesh
      geometry={geo}
      material={mat}
      position={[x, cat.y0, z]}
      rotation={[0, cat.angle + Math.PI, 0]}
      renderOrder={2}
      raycast={() => null}
    />
  );
}

// ---------- all together ----------

export function Outside() {
  const m = useStore((s) => s.museum)!;
  const mood = m.settings.lightMood;
  const p = PALETTES[mood];
  const b = bounds(m);
  const cx = Math.round((b.minX + b.maxX) / 2), cz = Math.round((b.minZ + b.maxZ) / 2);
  const boxKey = [b.minX, b.minZ, b.maxX, b.maxZ].join(',');
  const angle = catAngle(m, cx, cz);
  const angleKey = Math.round(angle * 100);

  const mat = useMemo(() => new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false }), []);
  useEffect(() => () => mat.dispose(), [mat]);

  const world = useMemo(() => {
    const sun = sunDir(mood);
    const anchor = angleKey / 100;
    // cat middle sits a bit under the peak top, so its back end rests on the top
    const cat: Cat = { anchor, angle: anchor - CAT_S / CAT_R, y0: WATER + PEAK_H - 1.5 - catLine(0.5) * CAT_H };
    const [minX, minZ, maxX, maxZ] = boxKey.split(',').map(Number);
    const hill = makeHill({ minX, minZ, maxX, maxZ });
    const pine = pineGeometry(p, sun);
    return {
      cat,
      sky: skyTexture(mood, p),
      mountains: LAYERS.map((L, i) => mountainGeometry(L, p, sun, cx, cz, i === 0 ? cat : null)),
      water: waterGeometry(p, cx, cz),
      hill: hillGeometry(p, cx, cz, hill),
      pine,
      pines: pines(pine, mat, cx, cz, hill, 160, (anchor + cat.angle) / 2),
    };
  }, [mood, p, cx, cz, boxKey, angleKey, mat]);
  useEffect(
    () => () => {
      world.sky.dispose();
      world.mountains.forEach((g) => g.dispose());
      world.water.dispose();
      world.hill.dispose();
      world.pine.dispose();
      world.pines.dispose();
    },
    [world],
  );

  return (
    <group>
      <mesh position={[cx, 0, cz]} scale={SKY_R} raycast={() => null}>
        <sphereGeometry args={[1, 48, 24]} />
        <meshBasicMaterial map={world.sky} side={THREE.BackSide} fog={false} toneMapped={false} depthWrite={false} />
      </mesh>
      {world.mountains.map((g, i) => (
        <mesh key={i} geometry={g} material={mat} raycast={() => null} />
      ))}
      <mesh geometry={world.water} material={mat} raycast={() => null} />
      <mesh geometry={world.hill} material={mat} raycast={() => null} />
      <primitive object={world.pines} />
      <CatOnHill cat={world.cat} p={p} cx={cx} cz={cz} />
    </group>
  );
}
