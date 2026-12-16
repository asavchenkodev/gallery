import { db } from './db';
import { uid } from './geometry';
import type { ImageAsset } from './types';

type Crop = ImageAsset['crop'];
type Rotation = ImageAsset['rotation'];

/** Draw the image turned by rotation, then cut by crop (0..1 of the turned image). */
export function drawEdited(src: CanvasImageSource & { width: number; height: number }, rotation: Rotation, crop: Crop, max: number) {
  const turned = rotation % 180 !== 0;
  const tw = turned ? src.height : src.width;
  const th = turned ? src.width : src.height;
  const cw = crop.w * tw, ch = crop.h * th;
  const k = Math.min(1, max / Math.max(cw, ch));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(cw * k));
  c.height = Math.max(1, Math.round(ch * k));
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; // JPEG has no transparency
  g.fillRect(0, 0, c.width, c.height);
  g.scale(k, k);
  g.translate(-crop.x * tw, -crop.y * th);
  // turn around the center of the turned image
  g.translate(tw / 2, th / 2);
  g.rotate((rotation * Math.PI) / 180);
  g.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
}

const toJpeg = (c: HTMLCanvasElement) =>
  new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error('toBlob'))), 'image/jpeg', 0.9));

/** Make the 2048 px and 256 px versions from the original. */
async function renderVersions(original: Blob, rotation: Rotation, crop: Crop) {
  const bmp = await createImageBitmap(original);
  const fullC = drawEdited(bmp, rotation, crop, 2048);
  const thumbC = drawEdited(bmp, rotation, crop, 256);
  bmp.close();
  return { full: await toJpeg(fullC), thumb: await toJpeg(thumbC), width: fullC.width, height: fullC.height };
}

/** Keep the original, make a 2048 px and a 256 px copy, save to the database. */
export async function addImage(file: Blob, fileName: string, id = uid()) {
  const crop = { x: 0, y: 0, w: 1, h: 1 };
  const v = await renderVersions(file, 0, crop);
  const asset: ImageAsset = { id, fileName, original: file, rotation: 0, crop, ...v };
  await db.images.put(asset);
  return asset;
}

/** Change rotation and crop. The original stays, so this can change again later. */
export async function editImage(id: string, rotation: Rotation, crop: Crop) {
  const a = await db.images.get(id);
  if (!a) return null;
  const next: ImageAsset = { ...a, rotation, crop, ...(await renderVersions(a.original, rotation, crop)) };
  await db.images.put(next);
  return next;
}

export const isImageFile = (f: File) => /^image\/(png|jpe?g)$/.test(f.type) || /\.(png|jpe?g)$/i.test(f.name);

/** Simple painted "postcards" for the starter gallery. */
export async function makeSampleCard(seed: number, title: string): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = 900;
  c.height = 620;
  const g = c.getContext('2d')!;
  let s = seed * 9301 + 49297;
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const palettes = [
    ['#f4d6a0', '#e89f71', '#b8574f', '#4f6d7a', '#2f4858'],
    ['#cfe3e8', '#9cc5c9', '#5e9aa0', '#e8c07d', '#3c5a5e'],
    ['#f6e7cb', '#d9b38c', '#8b9d77', '#566e3d', '#2e3b2a'],
    ['#f2d0d9', '#d8a7c0', '#9c89b8', '#5b5f97', '#2d3142'],
    ['#fde4b8', '#f9b872', '#d96c4f', '#8c3b4a', '#3d2c3e'],
    ['#e0ecf3', '#b5cde0', '#f3c6a5', '#6d8fa8', '#2b3f54'],
  ];
  const p = palettes[seed % palettes.length];
  const sky = g.createLinearGradient(0, 0, 0, 620);
  sky.addColorStop(0, p[0]);
  sky.addColorStop(1, p[1]);
  g.fillStyle = sky;
  g.fillRect(0, 0, 900, 620);
  g.fillStyle = 'rgba(255,250,235,0.85)';
  g.beginPath();
  g.arc(200 + r() * 500, 140 + r() * 80, 50 + r() * 30, 0, Math.PI * 2);
  g.fill();
  for (let layer = 0; layer < 3; layer++) {
    g.fillStyle = p[2 + layer];
    g.beginPath();
    const base = 330 + layer * 90;
    g.moveTo(0, 620);
    for (let x = 0; x <= 900; x += 30) g.lineTo(x, base - Math.sin(x / (90 + layer * 40) + r() * 0.3 + seed) * (50 - layer * 10) - r() * 20);
    g.lineTo(900, 620);
    g.fill();
  }
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.font = 'italic 600 44px Georgia, serif';
  g.fillText(title, 40, 580);
  return new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), 'image/jpeg', 0.9));
}

/** A simple "back side" with stamp and lines. */
export async function makeSampleBack(text: string): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = 900;
  c.height = 620;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f7f1e3';
  g.fillRect(0, 0, 900, 620);
  g.strokeStyle = '#c9bda5';
  g.lineWidth = 2;
  g.beginPath(); g.moveTo(450, 60); g.lineTo(450, 560); g.stroke();
  for (let y = 300; y <= 500; y += 60) { g.beginPath(); g.moveTo(490, y); g.lineTo(840, y); g.stroke(); }
  g.strokeStyle = '#b8574f';
  g.setLineDash([6, 4]);
  g.strokeRect(740, 60, 100, 120);
  g.setLineDash([]);
  g.fillStyle = '#4a4238';
  g.font = 'italic 30px Georgia, serif';
  text.split('\n').forEach((line, i) => g.fillText(line, 50, 140 + i * 46));
  return new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), 'image/jpeg', 0.9));
}
