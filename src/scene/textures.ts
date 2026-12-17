import * as THREE from 'three';
import type { FloorMaterial } from '../types';

// All textures are drawn in code, so the app needs no image files.

const cache = new Map<string, THREE.Texture>();

function rand(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function canvasTexture(key: string, size: number, draw: (g: CanvasRenderingContext2D, r: () => number) => void, srgb = true) {
  const hit = cache.get(key);
  if (hit) return hit;
  const t = drawTexture(key, size, draw, srgb);
  cache.set(key, t);
  return t;
}

/** A new texture drawn in code. Not kept: the caller must dispose it. */
function drawTexture(key: string, size: number, draw: (g: CanvasRenderingContext2D, r: () => number) => void, srgb = true) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  draw(g, rand(key.length * 977 + 13));
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function noise(g: CanvasRenderingContext2D, r: () => number, size: number, count: number, alpha: number, light = false) {
  for (let i = 0; i < count; i++) {
    const v = light ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${r() * alpha})`;
    const s = 1 + r() * 3;
    g.fillRect(r() * size, r() * size, s, s);
  }
}

function planks(base: [number, number, number], key: string) {
  // 1 texture = 2 m x 2 m, planks 0.2 m wide
  return canvasTexture(key, 1024, (g, r) => {
    const rows = 10;
    const h = 1024 / rows;
    for (let i = 0; i < rows; i++) {
      let x = -r() * 400;
      while (x < 1024) {
        const len = 400 + r() * 500;
        const k = 0.95 + r() * 0.08;
        g.fillStyle = `rgb(${base[0] * k},${base[1] * k},${base[2] * k})`;
        g.fillRect(x, i * h, len, h);
        // grain
        for (let j = 0; j < 14; j++) {
          g.strokeStyle = `rgba(80,50,20,${0.04 + r() * 0.06})`;
          g.lineWidth = 1 + r();
          const y = i * h + r() * h;
          g.beginPath();
          g.moveTo(x, y);
          g.bezierCurveTo(x + len / 3, y + (r() - 0.5) * 8, x + (2 * len) / 3, y + (r() - 0.5) * 8, x + len, y);
          g.stroke();
        }
        g.fillStyle = 'rgba(60,40,20,0.35)';
        g.fillRect(x, i * h, 2, h);
        x += len;
      }
      g.fillStyle = 'rgba(60,40,20,0.3)';
      g.fillRect(0, i * h, 1024, 2);
    }
  });
}

function concrete(base: number, key: string, chips = false) {
  return canvasTexture(key, 512, (g, r) => {
    g.fillStyle = `rgb(${base},${base - 2},${base - 5})`;
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 40; i++) {
      const x = r() * 512, y = r() * 512, s = 40 + r() * 120;
      const grd = g.createRadialGradient(x, y, 0, x, y, s);
      const d = r() > 0.5 ? 255 : 0;
      grd.addColorStop(0, `rgba(${d},${d},${d},0.05)`);
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd;
      g.fillRect(x - s, y - s, s * 2, s * 2);
    }
    noise(g, r, 512, 9000, 0.08);
    noise(g, r, 512, 4000, 0.06, true);
    if (chips) {
      const colors = ['#b9a48f', '#8d8a84', '#e8e2d8', '#6f6a63', '#c9b8a0'];
      for (let i = 0; i < 900; i++) {
        g.fillStyle = colors[Math.floor(r() * colors.length)];
        g.beginPath();
        g.ellipse(r() * 512, r() * 512, 1 + r() * 4, 1 + r() * 3, r() * 3, 0, Math.PI * 2);
        g.fill();
      }
    }
  });
}

function stone() {
  return canvasTexture('stone', 512, (g, r) => {
    const n = 4;
    const s = 512 / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const k = 160 + r() * 30;
        g.fillStyle = `rgb(${k},${k - 6},${k - 14})`;
        g.fillRect(i * s, j * s, s, s);
      }
    noise(g, r, 512, 8000, 0.08);
    g.strokeStyle = 'rgba(70,64,56,0.6)';
    g.lineWidth = 3;
    for (let i = 0; i <= n; i++) {
      g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, 512); g.stroke();
      g.beginPath(); g.moveTo(0, i * s); g.lineTo(512, i * s); g.stroke();
    }
  });
}

/** Floor texture and its real size in meters. */
export function floorTexture(m: FloorMaterial): { map: THREE.Texture; normalMap?: THREE.Texture; roughnessMap?: THREE.Texture; meters: number; roughness: number } {
  switch (m) {
    case 'real-oak': return { ...realTexture('WoodFloor062'), meters: 2, roughness: 1 };
    case 'real-terrazzo': return { ...realTexture('Tiles040'), meters: 2.4, roughness: 1 };
    case 'light-oak': return { map: planks([214, 186, 150], 'light-oak'), meters: 2, roughness: 0.55 };
    case 'oak': return { map: planks([160, 112, 70], 'oak'), meters: 2, roughness: 0.5 };
    case 'concrete': return { map: concrete(170, 'concrete'), meters: 3, roughness: 0.7 };
    case 'dark-concrete': return { map: concrete(92, 'dark-concrete'), meters: 3, roughness: 0.45 };
    case 'stone': return { map: stone(), meters: 2.4, roughness: 0.6 };
    case 'terrazzo': return { map: concrete(214, 'terrazzo', true), meters: 1.5, roughness: 0.35 };
  }
}

export const FLOOR_LABELS: Record<FloorMaterial, string> = {
  'light-oak': 'Light oak',
  oak: 'Oak',
  concrete: 'Concrete',
  'dark-concrete': 'Dark concrete',
  stone: 'Stone tiles',
  terrazzo: 'Terrazzo',
  'real-oak': 'Oak parquet (real)',
  'real-terrazzo': 'Terrazzo tiles (real)',
};

export const FLOOR_SWATCH: Record<FloorMaterial, string> = {
  'light-oak': '#d6ba96',
  oak: '#a07046',
  concrete: '#aaa8a3',
  'dark-concrete': '#5c5a57',
  stone: '#a59d92',
  terrazzo: '#dcd6cc',
  'real-oak': '#b07a48',
  'real-terrazzo': '#d8d6d2',
};

/** Soft plaster for walls. White, so wall color comes from vertex colors. */
export function plasterTexture() {
  return canvasTexture('plaster', 512, (g, r) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 60; i++) {
      const x = r() * 512, y = r() * 512, s = 30 + r() * 90;
      const grd = g.createRadialGradient(x, y, 0, x, y, s);
      grd.addColorStop(0, 'rgba(0,0,0,0.015)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd;
      g.fillRect(x - s, y - s, s * 2, s * 2);
    }
    noise(g, r, 512, 6000, 0.02);
  });
}

/** Sky dome picture seen through skylights. */
export function skyTexture(mood: 'day' | 'evening') {
  return canvasTexture('sky-' + mood, 1024, (g, r) => {
    const grd = g.createLinearGradient(0, 0, 0, 1024);
    if (mood === 'day') {
      grd.addColorStop(0, '#5d8fd6');
      grd.addColorStop(0.5, '#8fb7ea');
      grd.addColorStop(1, '#dbe8f6');
    } else {
      grd.addColorStop(0, '#4c5d80');
      grd.addColorStop(0.45, '#a88a98');
      grd.addColorStop(1, '#f2b77d');
    }
    g.fillStyle = grd;
    g.fillRect(0, 0, 1024, 1024);
    // clouds: groups of soft circles
    const tint = mood === 'day' ? '255,255,255' : '255,214,170';
    for (let c = 0; c < 14; c++) {
      const cx = r() * 1024, cy = r() * 1024;
      for (let i = 0; i < 26; i++) {
        const x = cx + (r() - 0.5) * 260, y = cy + (r() - 0.5) * 90, s = 30 + r() * 60;
        const cg = g.createRadialGradient(x, y, 0, x, y, s);
        cg.addColorStop(0, `rgba(${tint},${mood === 'day' ? 0.22 : 0.3})`);
        cg.addColorStop(1, `rgba(${tint},0)`);
        g.fillStyle = cg;
        g.fillRect(x - s, y - s, s * 2, s * 2);
      }
    }
  });
}

/** Label next to a postcard, like in an art gallery: title, from, place and date, note. New texture: dispose it. */
export function labelTexture(l: { title: string; from?: string; where?: string; note?: string }) {
  return drawTexture('label', 512, (g) => {
    g.fillStyle = '#fbfaf7';
    g.fillRect(0, 0, 512, 512);
    let y = 62;
    g.fillStyle = '#2b2a28';
    g.font = '600 40px Georgia, "Times New Roman", serif';
    y = wrap(g, l.title || 'Untitled', 34, y, 444, 46, 2) + 46;
    g.fillStyle = '#55514b';
    g.font = '30px system-ui, sans-serif';
    if (l.from) y = wrap(g, 'From ' + l.from, 34, y, 444, 36, 1) + 36;
    if (l.where) y = wrap(g, l.where, 34, y, 444, 36, 2) + 36;
    if (l.note) {
      y += 14;
      g.fillStyle = '#77736c';
      g.font = 'italic 27px system-ui, sans-serif';
      wrap(g, l.note, 34, y, 444, 34, Math.max(1, Math.floor((490 - y) / 34) + 1));
    }
  });
}

/** Draw text in lines. Returns the y of the last line. */
function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number, maxLines: number) {
  const words = text.split(/\s+/);
  let line = '';
  let lines = 0;
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (g.measureText(test).width > maxW && line) {
      g.fillText(line, x, y);
      y += lh;
      line = w;
      if (++lines >= maxLines - 1) break;
    } else line = test;
  }
  if (line) g.fillText(line, x, y);
  return y;
}

/** Text for a plaque. Returns the texture and its width / height. */
export function plaqueTexture(text: string, style: 'label' | 'title', color: string) {
  const W = style === 'title' ? 1600 : 1024;
  const title = style === 'title';
  const size = title ? 110 : 64;
  const lh = size * 1.25;
  const pad = title ? 20 : 60;
  const g0 = document.createElement('canvas').getContext('2d')!;
  const font = title ? `500 ${size}px Georgia, 'Times New Roman', serif` : `${size}px system-ui, sans-serif`;
  g0.font = font;
  const lines: string[] = [];
  for (const para of (text || ' ').split('\n')) {
    let line = '';
    for (const w of para.split(/\s+/)) {
      const test = line ? line + ' ' + w : w;
      if (g0.measureText(test).width > W - 2 * pad && line) {
        lines.push(line);
        line = w;
      } else line = test;
    }
    lines.push(line);
  }
  const c = document.createElement('canvas');
  c.width = W;
  c.height = Math.ceil(lines.length * lh + 2 * pad);
  const g = c.getContext('2d')!;
  g.font = font;
  g.textBaseline = 'top';
  g.textAlign = title ? 'center' : 'left';
  // title: letters in the color; label: dark or light text that reads on the plate
  g.fillStyle = title ? color : isLight(color) ? '#2b2a28' : '#f6f3ee';
  lines.forEach((l, i) => g.fillText(l, title ? W / 2 : pad, pad + i * lh + (lh - size) / 2));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return { tex, aspect: W / c.height };
}

function isLight(hex: string) {
  const c = new THREE.Color(hex);
  return 0.299 * c.r + 0.587 * c.g + 0.114 * c.b > 0.55;
}

/** A tiling surface. w and h: size of one tile in meters. */
export type Surface = {
  map: THREE.Texture;
  normalMap?: THREE.Texture;
  roughnessMap?: THREE.Texture;
  w: number;
  h: number;
  roughness: number;
  ready?: Promise<unknown>;
};

/** Real photo wall textures: finish -> texture folder and tile size in meters. */
const REAL_WALLS: Record<string, { id: string; w: number; h: number }> = {
  'real-plaster': { id: 'Plaster001', w: 2, h: 2 },
  'real-painted': { id: 'PaintedPlaster017', w: 2, h: 1 },
  'real-concrete': { id: 'Concrete034', w: 3, h: 1.5 },
  'real-brick': { id: 'Bricks105', w: 2, h: 1 },
  'real-wood': { id: 'wooden_panels', w: 2, h: 2 },
  'real-tile': { id: 'Tiles107', w: 1.5, h: 1.5 },
};

function realSurface(id: string, w: number, h: number): Surface {
  const t = realTexture(id);
  return { ...t, w, h, roughness: 1 };
}

/** Wall surface textures. Light, so the wall color tints them. */
export function wallTexture(f: import('../types').WallFinish): Surface {
  const r = REAL_WALLS[f];
  if (r) return realSurface(r.id, r.w, r.h);
  const flat = (map: THREE.Texture, m: number, roughness: number): Surface => ({ map, w: m, h: m, roughness });
  switch (f) {
    case 'concrete':
      return flat(concreteWall(), 2.4, 0.85);
    case 'wood':
      return flat(woodPanels(), 2.4, 0.6);
    case 'brick':
      return flat(bricks(), 1.3, 0.9);
    case 'tile':
      return flat(tiles(), 1.2, 0.3);
    default:
      return flat(plasterTexture(), 3, 0.95);
  }
}

function concreteWall() {
  return canvasTexture('wall-concrete', 512, (g, r) => {
    g.fillStyle = '#e4e2de';
    g.fillRect(0, 0, 512, 512);
    noise(g, r, 512, 12000, 0.07);
    noise(g, r, 512, 5000, 0.08, true);
    // panel joints and tie holes, like cast concrete
    g.strokeStyle = 'rgba(0,0,0,0.12)';
    g.lineWidth = 2;
    g.strokeRect(1, 1, 510, 255);
    g.strokeRect(1, 256, 510, 255);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    for (const x of [64, 192, 320, 448]) for (const y of [64, 192, 320, 448]) {
      g.beginPath();
      g.arc(x, y, 5, 0, Math.PI * 2);
      g.fill();
    }
  });
}

function woodPanels() {
  return canvasTexture('wall-wood', 512, (g, r) => {
    const n = 8;
    for (let i = 0; i < n; i++) {
      const k = 0.92 + r() * 0.1;
      g.fillStyle = `rgb(${226 * k},${196 * k},${160 * k})`;
      g.fillRect((i * 512) / n, 0, 512 / n, 512);
      for (let j = 0; j < 10; j++) {
        g.strokeStyle = `rgba(110,70,30,${0.05 + r() * 0.06})`;
        g.lineWidth = 1 + r();
        const x = (i * 512) / n + r() * (512 / n);
        g.beginPath();
        g.moveTo(x, 0);
        g.bezierCurveTo(x + (r() - 0.5) * 8, 170, x + (r() - 0.5) * 8, 340, x, 512);
        g.stroke();
      }
      g.fillStyle = 'rgba(70,45,20,0.35)';
      g.fillRect((i * 512) / n, 0, 2, 512);
    }
  });
}

function bricks() {
  return canvasTexture('wall-brick', 512, (g, r) => {
    g.fillStyle = '#d9d4cc';
    g.fillRect(0, 0, 512, 512);
    const rows = 8;
    const h = 512 / rows;
    const w = 512 / 4;
    for (let i = 0; i < rows; i++) {
      const off = i % 2 ? w / 2 : 0;
      for (let x = -off; x < 512; x += w) {
        const k = 0.85 + r() * 0.2;
        g.fillStyle = `rgb(${250 * k},${246 * k},${240 * k})`;
        g.fillRect(x + 3, i * h + 3, w - 6, h - 6);
      }
    }
    noise(g, r, 512, 6000, 0.08);
  });
}

function tiles() {
  return canvasTexture('wall-tile', 256, (g, r) => {
    g.fillStyle = '#d8d6d2';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        const k = 0.96 + r() * 0.04;
        g.fillStyle = `rgb(${255 * k},${255 * k},${252 * k})`;
        g.fillRect(i * 64 + 2, j * 64 + 2, 60, 60);
      }
  });
}

// ---------- Real photo textures (CC0, see public/assets/credits.json) ----------

export type RealTexture = { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture; ready: Promise<unknown> };

const loader = new THREE.TextureLoader();
const real = new Map<string, RealTexture>();

/** Color, normal and roughness maps from public/assets/textures/<id>/. Loaded once. */
export function realTexture(id: string): RealTexture {
  const hit = real.get(id);
  if (hit) return hit;
  const load = (name: string, srgb: boolean) => {
    let t!: THREE.Texture;
    const p = new Promise((ok) => {
      t = loader.load(`${import.meta.env.BASE_URL}assets/textures/${id}/${name}.jpg`, ok, undefined, ok);
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return [t, p] as const;
  };
  const [map, a] = load('color', true);
  const [normalMap, b] = load('normal', false);
  const [roughnessMap, c] = load('roughness', false);
  const t = { map, normalMap, roughnessMap, ready: Promise.all([a, b, c]) };
  real.set(id, t);
  return t;
}

/** Sign face: your text and an arrow on a colored board. aspect = width / height. New texture: dispose it. */
export function signTexture(text: string, arrow: 'none' | 'left' | 'up' | 'right', color: string, aspect: number) {
  const H = 256;
  const W = Math.round(H * aspect);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = color;
  g.fillRect(0, 0, W, H);
  const ink = isLight(color) ? '#2b2a28' : '#f6f3ee';
  g.fillStyle = ink;
  g.strokeStyle = ink;
  // arrow on the side it points to (up: on the left)
  const a = H * 0.5;
  const ax = arrow === 'right' ? W - a * 0.9 : a * 0.9;
  if (arrow !== 'none') {
    g.save();
    g.translate(ax, H / 2);
    g.rotate(arrow === 'right' ? 0 : arrow === 'left' ? Math.PI : -Math.PI / 2);
    g.lineWidth = H * 0.07;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(-a * 0.38, 0);
    g.lineTo(a * 0.38, 0);
    g.moveTo(a * 0.08, -a * 0.3);
    g.lineTo(a * 0.38, 0);
    g.lineTo(a * 0.08, a * 0.3);
    g.stroke();
    g.restore();
  }
  const x0 = arrow === 'none' || arrow === 'right' ? H * 0.14 : a * 1.6;
  const x1 = arrow === 'right' ? W - a * 1.6 : W - H * 0.14;
  const lines = (text || ' ').split('\n').slice(0, 3);
  let size = H * (lines.length === 1 ? 0.34 : lines.length === 2 ? 0.26 : 0.2);
  g.font = `500 ${size}px system-ui, sans-serif`;
  const widest = Math.max(...lines.map((l) => g.measureText(l).width));
  if (widest > x1 - x0) size *= (x1 - x0) / widest;
  g.font = `500 ${size}px system-ui, sans-serif`;
  g.textBaseline = 'middle';
  g.textAlign = arrow === 'right' ? 'right' : 'left';
  const lh = size * 1.2;
  lines.forEach((l, i) => g.fillText(l, arrow === 'right' ? x1 : x0, H / 2 + (i - (lines.length - 1) / 2) * lh));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return { tex, aspect };
}

// ---------- Postcard images ----------

const imageLoader = new THREE.TextureLoader();
const images = new Map<string, THREE.Texture>();
const loading = new Map<string, Promise<THREE.Texture>>();

/** The image texture if it is loaded. */
export const imageTextureNow = (url: string) => images.get(url) ?? null;

/** Load an image texture once and share it. */
export function loadImageTexture(url: string) {
  let p = loading.get(url);
  if (!p) {
    p = imageLoader.loadAsync(url).then((t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      if (loading.get(url) === p) images.set(url, t); // not dropped while loading
      else t.dispose();
      return t;
    });
    loading.set(url, p);
    p.catch(() => loading.delete(url));
  }
  return p;
}

/** Free the GPU memory of an image that is not used any more (edited or deleted). */
export function dropImageTexture(url: string) {
  images.get(url)?.dispose();
  images.delete(url);
  loading.delete(url);
}
