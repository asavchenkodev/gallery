import { strFromU8, strToU8, unzip, zip } from 'fflate';
import { db } from './db';
import { projectToWall, uid } from './geometry';
import { poseOf } from './placement';
import { lv, placementLevel } from './levels';
import { fitToWall } from './decorFit';
import { addImage, editImage, makeSampleBack, makeSampleCard } from './images';
import { useStore, type ImageInfo } from './store';
import { dropImageTexture } from './scene/textures';
import type { Decor, ImageAsset, ModelAsset, Museum, Point, Postcard, Wall, WallStyle } from './types';

export const WHITE = '#f3f1ec';
export const BEIGE = '#e8ddcf';

export function emptyMuseum(name = 'My gallery'): Museum {
  const now = new Date().toISOString();
  return {
    id: uid(),
    name,
    version: 1,
    createdAt: now,
    updatedAt: now,
    settings: { gridSize: 0.5, wallHeight: 3.6, lightMood: 'day', floor: 'light-oak' },
    spawn: { x: 0, z: 0, angle: 0 },
    walls: [],
    openings: [],
    floors: [],
    skylights: [],
    exhibits: [],
    plaques: [],
    decor: [],
  };
}

/** Four walls of a box. Left side of each wall faces inside. */
/** Wall look from a style. */
export const styleProps = (s: WallStyle) => ({ thickness: s.thickness, colorLeft: s.color, colorRight: s.color, finish: s.finish });

export function roomWalls(p: Point, q: Point, color = WHITE, style?: WallStyle): Wall[] {
  const x0 = Math.min(p.x, q.x), x1 = Math.max(p.x, q.x);
  const z0 = Math.min(p.z, q.z), z1 = Math.max(p.z, q.z);
  const c = [
    { x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 },
  ];
  return c.map((a, i) => ({
    id: uid(), a, b: c[(i + 1) % 4], thickness: 0.2, colorLeft: color, colorRight: color, ...(style ? styleProps(style) : {}),
  }));
}

const sameSeg = (w: Wall, a: Point, b: Point) =>
  (near(w.a, a) && near(w.b, b)) || (near(w.a, b) && near(w.b, a));
const near = (p: Point, q: Point) => Math.abs(p.x - q.x) < 1e-3 && Math.abs(p.z - q.z) < 1e-3;

/** Add walls. Parts that lie on top of an existing wall are left out. */
export function addWalls(m: Museum, walls: Wall[]) {
  for (const w of walls) if (!m.walls.some((o) => lv(o) === lv(w) && sameSeg(o, w.a, w.b))) m.walls.push(w);
  removeOverlaps(m);
}

/**
 * Two walls on the same line flicker in 3D (z-fighting).
 * Cut away the parts of a wall that another wall already covers.
 * Walls with doors, postcards or text on them are never cut.
 */
export function removeOverlaps(m: Museum) {
  const busy = new Set<string>([
    ...m.openings.map((o) => o.wallId),
    ...[...m.exhibits, ...m.plaques].flatMap((x) => (x.placement.kind === 'wall' ? [x.placement.wallId] : [])),
  ]);
  const out: Wall[] = [];
  m.walls.forEach((w, i) => {
    if (busy.has(w.id)) return void out.push(w);
    const others = [...out, ...m.walls.slice(i + 1).filter((o) => busy.has(o.id))].filter((o) => lv(o) === lv(w));
    out.push(...cutWall(w, others));
  });
  if (out.length !== m.walls.length || out.some((w, i) => w !== m.walls[i])) m.walls = out;
}

/** The pieces of w that no other wall covers. */
function cutWall(w: Wall, others: Wall[]): Wall[] {
  const dx = w.b.x - w.a.x, dz = w.b.z - w.a.z;
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) return [w];
  const ux = dx / len, uz = dz / len;
  const along = (p: Point) => (p.x - w.a.x) * ux + (p.z - w.a.z) * uz;
  const off = (p: Point) => Math.abs((p.x - w.a.x) * uz - (p.z - w.a.z) * ux);
  const covered: [number, number][] = [];
  for (const o of others) {
    if (off(o.a) > 0.05 || off(o.b) > 0.05) continue; // not on the same line
    const t0 = Math.max(0, Math.min(along(o.a), along(o.b)));
    const t1 = Math.min(len, Math.max(along(o.a), along(o.b)));
    if (t1 - t0 > 0.01) covered.push([t0, t1]);
  }
  if (!covered.length) return [w];
  covered.sort((p, q) => p[0] - q[0]);
  const pieces: [number, number][] = [];
  let t = 0;
  for (const [a, b] of covered) {
    if (a - t > 0.1) pieces.push([t, a]);
    t = Math.max(t, b);
  }
  if (len - t > 0.1) pieces.push([t, len]);
  const at = (k: number) => ({ x: w.a.x + ux * k, z: w.a.z + uz * k });
  return pieces.map(([a, b], i) => ({ ...w, id: i ? uid() : w.id, a: at(a), b: at(b) }));
}

async function starterMuseum(): Promise<Museum> {
  const m = emptyMuseum('My first gallery');
  addWalls(m, roomWalls({ x: -6, z: -5 }, { x: 6, z: 5 }));
  const hall = [...m.walls];
  const east = roomWalls({ x: 6, z: -4 }, { x: 14, z: 4 }, BEIGE).filter((w) => !(w.a.x === 6 && w.b.x === 6));
  m.walls.push(...east);
  // hall east wall: beige on the side of room 2
  hall[1].colorRight = BEIGE;
  const display: Wall = { id: uid(), a: { x: -2, z: 2.5 }, b: { x: 1, z: 2.5 }, thickness: 0.3, colorLeft: WHITE, colorRight: WHITE };
  m.walls.push(display);

  m.openings.push(
    { id: uid(), wallId: hall[1].id, kind: 'round-arch', offset: 5, width: 2.6, height: 2.4, sill: 0 },
    { id: uid(), wallId: hall[2].id, kind: 'door', offset: 9, width: 1.2, height: 2.3, sill: 0 },
    { id: uid(), wallId: east[0].id, kind: 'window', offset: 4, width: 2, height: 1.3, sill: 1 },
  );
  m.skylights.push(
    { id: uid(), kind: 'grid', center: { x: 0, z: -1 }, width: 5, depth: 4 },
  );

  // Floor 2: a quiet room over room 2, up a straight stair
  const SAGE = '#e3e6dc';
  const upper = roomWalls({ x: 6, z: -4 }, { x: 14, z: 4 }, SAGE).map((w) => ({ ...w, level: 1 }));
  m.walls.push(...upper);
  m.openings.push({ id: uid(), wallId: upper[1].id, kind: 'window', offset: 4, width: 2.4, height: 1.5, sill: 0.9 });
  m.skylights.push({ id: uid(), kind: 'round', center: { x: 9, z: -1 }, width: 3, depth: 3, level: 1 });
  m.stairs = [{ id: uid(), level: 0, kind: 'straight', x: 12.9, z: 3.05, angle: 0, width: 1 }];
  // dark concrete floor in room 2
  const cells: string[] = [];
  for (let x = 12; x < 28; x++) for (let z = -8; z < 8; z++) cells.push(`${x},${z}`);
  m.floors.push({ id: uid(), material: 'dark-concrete', cells });

  m.decor.push(
    { id: uid(), kind: 'bench', x: 0, z: -1, angle: 0 },
    { id: uid(), kind: 'cat', x: 0.4, z: -1, angle: 0.6 },
    { id: uid(), kind: 'bench', x: 10, z: 1.5, angle: 0 },
    { id: uid(), kind: 'plant', x: -5.3, z: -4.3, angle: 0 },
    { id: uid(), kind: 'plant', x: 6.8, z: 3.3, angle: 1 },
    { id: uid(), kind: 'asset', assetId: 'mid_century_lounge_chair', x: 8, z: 2.2, angle: 0.5, level: 1 },
    { id: uid(), kind: 'asset', assetId: 'side_table_01', x: 9.2, z: 2.8, angle: 0, level: 1 },
    { id: uid(), kind: 'asset', assetId: 'potted_plant_01', x: 6.8, z: -3.2, angle: 0, level: 1 },
    { id: uid(), kind: 'rug', x: 8.6, z: 1.6, angle: 0, level: 1 },
    { id: uid(), kind: 'sitting-cat', x: 9.6, z: 1.4, angle: -0.6, level: 1 },
    { id: uid(), kind: 'pedestal', x: -4.5, z: 1.5, angle: 0 },
  );
  m.spawn = { x: -4.5, z: -3.8, angle: -0.75 * Math.PI }; // corner, looking into the hall

  const titles = ['Lisbon tram', 'Lake at dawn', 'Old harbour', 'Hills in June', 'Night train', 'Sea of clouds', 'Quiet village', 'Mountain hut', 'Snowy street', 'Evening port'];
  const places: [Wall, number, Point][] = [
    [hall[0], 3, { x: 0, z: 0 }],
    [hall[0], 6, { x: 0, z: 0 }],
    [hall[0], 9, { x: 0, z: 0 }],
    [hall[3], 5, { x: 0, z: 0 }],
    [display, 1.5, { x: 0, z: 0 }],
    [east[1], 2.5, { x: 10, z: 0 }],
    [east[1], 5.5, { x: 10, z: 0 }],
    [upper[0], 3, { x: 10, z: 0 }],
    [upper[0], 5.5, { x: 10, z: 0 }],
    [upper[3], 4, { x: 10, z: 0 }],
  ];
  for (let i = 0; i < places.length; i++) {
    const [w, offset, inside] = places[i];
    const img = await addImage(await makeSampleCard(i, titles[i]), `sample-${i + 1}.jpg`);
    const card: Postcard = { id: uid(), frontImageId: img.id, title: titles[i], date: `${2015 + i}`, place: 'Sample', note: 'A sample postcard. Replace it with your own.', tags: ['sample'] };
    if (i === 0) {
      const back = await addImage(await makeSampleBack('Greetings from Lisbon!\nThe trams are yellow\nand the cats are lazy.'), 'sample-back.jpg');
      card.backImageId = back.id;
    }
    await db.postcards.put(card);
    m.exhibits.push({
      id: uid(), postcardId: card.id,
      placement: { kind: 'wall', wallId: w.id, side: projectToWall(w, inside).side, offset, height: 1.55 },
      width: i === 4 ? 1.1 : 0.8, frame: (['black', 'oak', 'white'] as const)[i % 3], mat: i % 2 === 0,
    });
  }

  // A table, a glass case and a stand, with postcards and text on them
  const table = { id: uid(), kind: 'table' as const, x: 10, z: -2, angle: 0 };
  const glass = { id: uid(), kind: 'glass-case' as const, x: 3.5, z: 2.8, angle: 0 };
  const stand = { id: uid(), kind: 'stand' as const, x: -2.2, z: 3.8, angle: 0 };
  m.decor.push(table, glass, stand);
  const small: [string, Decor, number, number, string][] = [
    ['Little port', table, -0.4, 0, 'table'],
    ['Old bridge', table, 0.35, 0.05, 'table'],
    ['Market day', glass, -0.3, 0, 'case'],
    ['Blue door', glass, 0.3, 0, 'case'],
  ];
  for (const [title, host, x, z, kind] of small) {
    const img = await addImage(await makeSampleCard(titles.length + m.exhibits.length, title), `${title}.jpg`);
    const card: Postcard = { id: uid(), frontImageId: img.id, title, tags: ['sample', kind === 'case' ? 'small series' : 'table'] };
    await db.postcards.put(card);
    m.exhibits.push({
      id: uid(), postcardId: card.id, width: 0.32, frame: 'none', mat: false,
      placement: { kind: kind as 'table' | 'case', hostId: host.id, x, z, angle: kind === 'table' ? (x > 0 ? -0.15 : 0.1) : 0 },
    });
  }
  m.plaques.push(
    { id: uid(), text: 'Postcards from my travels', style: 'title', color: '#3a3632', width: 2.6, placement: { kind: 'wall', wallId: hall[0].id, side: 'left', offset: 6, height: 2.55 } },
    { id: uid(), text: 'Upstairs: the quiet room', style: 'title', color: '#3a3632', width: 2.6, placement: { kind: 'wall', wallId: upper[0].id, side: projectToWall(upper[0], { x: 10, z: 0 }).side, offset: 4.25, height: 2.55 } },
    { id: uid(), text: 'Welcome! Walk around and click a postcard to see it closer.', style: 'label', color: '#f4f1ea', width: 0.4, placement: { kind: 'table', hostId: stand.id, x: 0, z: 0, angle: 0 } },
  );
  return m;
}

export async function createMuseum(starter: boolean) {
  const m = starter ? await starterMuseum() : emptyMuseum();
  await db.museums.put({ id: m.id, name: m.name, updatedAt: m.updatedAt, plan: m });
  return m.id;
}

/** Load all postcards and images once. They are shared by all museums. */
export async function loadLibrary() {
  const [cards, assets, wallStyles, models] = await Promise.all([db.postcards.toArray(), db.images.toArray(), db.wallStyles.toArray(), db.models.toArray()]);
  const old = useStore.getState().images;
  const images: Record<string, ImageInfo> = {};
  for (const a of assets) images[a.id] = old[a.id] ?? toInfo(a);
  useStore.setState({ images, postcards: Object.fromEntries(cards.map((c) => [c.id, c])), wallStyles, models: Object.fromEntries(models.map((m) => [m.id, m])) });
}

export async function openMuseum(id: string) {
  const rec = await db.museums.get(id);
  if (!rec) return;
  rec.plan.plaques ??= []; // museums made before plaques existed
  removeOverlaps(rec.plan); // older museums could have walls on top of each other
  for (const d of rec.plan.decor) fitToWall(rec.plan, d, false); // objects inside a wall flicker
  // Older galleries had one spotlight look for all postcards. Give it to each postcard.
  const old = rec.plan.settings.spots;
  if (old) {
    for (const e of rec.plan.exhibits) {
      if (!old.on) e.light = false;
      e.spot = { power: old.power, angle: old.angle, softness: old.softness };
    }
    delete rec.plan.settings.spots;
  }
  await loadLibrary();
  const b = rec.plan.walls.length ? centerOf(rec.plan) : { x: 0, z: 0 };
  useStore.setState({
    museum: rec.plan, past: [], future: [], selected: null, tool: 'select', screen: 'build', level: 0,
    cam: { x: b.x, z: b.z, yaw: Math.PI / 4, dist: 20 },
  });
}

function centerOf(m: Museum) {
  let x = 0, z = 0;
  for (const w of m.walls) { x += w.a.x + w.b.x; z += w.a.z + w.b.z; }
  return { x: x / (m.walls.length * 2), z: z / (m.walls.length * 2) };
}

export function toInfo(a: ImageAsset): ImageInfo {
  return {
    id: a.id, fileName: a.fileName, width: a.width, height: a.height,
    full: URL.createObjectURL(a.full), thumb: URL.createObjectURL(a.thumb),
  };
}

/** Postcards and images stay in the library when a museum is deleted. */
export async function deleteMuseum(id: string) {
  await db.museums.delete(id);
}

/** Free an image that is not used any more: its object URLs and its 3D texture. */
function freeImage(info: ImageInfo) {
  URL.revokeObjectURL(info.full);
  URL.revokeObjectURL(info.thumb);
  dropImageTexture(info.full);
}

function addInfo(a: ImageAsset) {
  useStore.setState((s) => ({ images: { ...s.images, [a.id]: toInfo(a) } }));
}

function putCard(c: Postcard) {
  useStore.setState((s) => ({ postcards: { ...s.postcards, [c.id]: c } }));
  return db.postcards.put(c);
}

/** Each uploaded image becomes a new postcard in the library. Then rotate and crop opens. */
export async function uploadCards(files: File[]) {
  const added: string[] = [];
  for (const f of files) {
    try {
      const a = await addImage(f, f.name);
      addInfo(a);
      await putCard({ id: uid(), frontImageId: a.id, title: f.name.replace(/\.[^.]+$/, ''), tags: [] });
      added.push(a.id);
    } catch {
      alert(`Could not read ${f.name}`);
    }
  }
  useStore.setState((s) => ({ editQueue: [...s.editQueue, ...added] }));
}

/** Save a new rotation and crop, and show the new picture everywhere. */
export async function applyImageEdit(id: string, rotation: ImageAsset['rotation'], crop: ImageAsset['crop']) {
  const a = await editImage(id, rotation, crop);
  if (!a) return;
  const old = useStore.getState().images[id];
  useStore.setState((s) => ({ images: { ...s.images, [id]: toInfo(a) } }));
  if (old) setTimeout(() => freeImage(old), 2000);
}

export function updatePostcard(id: string, patch: Partial<Postcard>) {
  const c = useStore.getState().postcards[id];
  if (c) putCard({ ...c, ...patch });
}

export async function setBackImage(id: string, file: File | null) {
  if (!file) return updatePostcard(id, { backImageId: undefined });
  const a = await addImage(file, file.name);
  addInfo(a);
  updatePostcard(id, { backImageId: a.id });
  useStore.setState((s) => ({ editQueue: [...s.editQueue, a.id] }));
}

/** Delete a postcard from the library and from the open museum. */
export async function deletePostcard(id: string) {
  const s = useStore.getState();
  const c = s.postcards[id];
  if (!c) return;
  s.change((m) => void (m.exhibits = m.exhibits.filter((e) => e.postcardId !== id)));
  // also take it off the walls of the other museums
  const open = useStore.getState().museum?.id;
  await db.museums.toCollection().modify((r) => {
    if (r.id !== open) r.plan.exhibits = r.plan.exhibits.filter((e) => e.postcardId !== id);
  });
  await db.postcards.delete(id);
  const imgs = [c.frontImageId, c.backImageId].filter((x): x is string => !!x);
  await db.images.bulkDelete(imgs);
  const images = { ...useStore.getState().images };
  for (const i of imgs) {
    if (images[i]) freeImage(images[i]);
    delete images[i];
  }
  const postcards = { ...useStore.getState().postcards };
  delete postcards[id];
  useStore.setState({ images, postcards });
}

// ---------- Export and import (one zip file) ----------

export async function exportMuseum(id: string) {
  const rec = await db.museums.get(id);
  if (!rec) return;
  const cardIds = [...new Set(rec.plan.exhibits.map((e) => e.postcardId))];
  const cards = (await db.postcards.bulkGet(cardIds)).filter((c): c is Postcard => !!c);
  const imageIds = cards.flatMap((c) => [c.frontImageId, c.backImageId]).filter((x): x is string => !!x);
  const assets = (await db.images.bulkGet(imageIds)).filter((a): a is ImageAsset => !!a);
  const meta = assets.map((a) => ({ id: a.id, fileName: a.fileName, rotation: a.rotation, crop: a.crop, originalType: a.original.type }));
  const modelIds = [...new Set(rec.plan.decor.map((d) => d.modelId).filter((x): x is string => !!x))];
  const models = (await db.models.bulkGet(modelIds)).filter((m): m is ModelAsset => !!m);
  const files: Record<string, Uint8Array> = {
    'museum.json': strToU8(JSON.stringify({ plan: rec.plan, postcards: cards, images: meta, models: models.map(({ file: _f, ...rest }) => rest) }, null, 2)),
  };
  for (const m of models) files[`models/${m.id}.glb`] = new Uint8Array(await m.file.arrayBuffer());
  for (const a of assets) {
    files[`images/${a.id}.jpg`] = new Uint8Array(await a.full.arrayBuffer());
    files[`originals/${a.id}`] = new Uint8Array(await a.original.arrayBuffer());
  }
  const data = await new Promise<Uint8Array>((ok, fail) => zip(files, { level: 0 }, (err, out) => (err ? fail(err) : ok(out))));
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type: 'application/zip' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${rec.name.replace(/[^\w\- ]+/g, '').trim() || 'gallery'}.gallery.zip`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  await db.museums.update(id, { lastBackup: new Date().toISOString() });
}

/** Import makes a new copy: new ids for the museum, postcards and images. */
export async function importMuseum(file: File) {
  const buf = new Uint8Array(await file.arrayBuffer());
  const files = await new Promise<Record<string, Uint8Array>>((ok, fail) => unzip(buf, (err, out) => (err ? fail(err) : ok(out))));
  if (!files['museum.json']) throw new Error('This is not a gallery file.');
  type Meta = { id: string; fileName: string; rotation?: ImageAsset['rotation']; crop?: ImageAsset['crop']; originalType?: string };
  const data = JSON.parse(strFromU8(files['museum.json'])) as { plan: Museum; postcards: Postcard[]; images: Meta[]; models?: Omit<ModelAsset, 'file'>[] };
  const modelMap: Record<string, string> = {};
  for (const m of data.models ?? []) {
    const bytes = files[`models/${m.id}.glb`];
    if (!bytes) continue;
    const n: ModelAsset = { ...m, id: uid(), file: new Blob([bytes as BlobPart], { type: 'model/gltf-binary' }) };
    await db.models.put(n);
    modelMap[m.id] = n.id;
  }
  const imgMap: Record<string, string> = {};
  for (const meta of data.images) {
    const original = files[`originals/${meta.id}`];
    const bytes = original ?? files[`images/${meta.id}.jpg`];
    if (!bytes) continue;
    const a = await addImage(new Blob([bytes as BlobPart], { type: original ? meta.originalType || 'image/jpeg' : 'image/jpeg' }), meta.fileName);
    if (original && meta.rotation !== undefined && meta.crop) await editImage(a.id, meta.rotation, meta.crop);
    imgMap[meta.id] = a.id;
  }
  const cardMap: Record<string, string> = {};
  for (const c of data.postcards) {
    if (!imgMap[c.frontImageId]) continue;
    const n: Postcard = { ...c, id: uid(), frontImageId: imgMap[c.frontImageId], backImageId: c.backImageId ? imgMap[c.backImageId] : undefined, tags: c.tags ?? [] };
    await db.postcards.put(n);
    cardMap[c.id] = n.id;
  }
  const plan: Museum = {
    ...data.plan,
    plaques: data.plan.plaques ?? [],
    decor: data.plan.decor.filter((d) => !d.modelId || modelMap[d.modelId]).map((d) => (d.modelId ? { ...d, modelId: modelMap[d.modelId] } : d)),
    id: uid(),
    exhibits: data.plan.exhibits.filter((e) => cardMap[e.postcardId]).map((e) => ({ ...e, postcardId: cardMap[e.postcardId] })),
  };
  await db.museums.put({ id: plan.id, name: plan.name, updatedAt: new Date().toISOString(), plan });
}

/** Open a museum and point the Build camera at one exhibit. */
export async function showExhibit(museumId: string, exhibitId: string) {
  if (useStore.getState().museum?.id !== museumId) await openMuseum(museumId);
  const m = useStore.getState().museum;
  const e = m?.exhibits.find((x) => x.id === exhibitId);
  const pose = e && m && poseOf(e.placement, m);
  const cam = useStore.getState().cam;
  useStore.setState({
    screen: 'build',
    tool: 'select',
    selected: e ? { type: 'exhibit', id: e.id } : null,
    level: e && m ? placementLevel(e.placement, m) : 0,
    cam: pose ? { ...cam, x: pose.x, z: pose.z, dist: 9 } : cam,
  });
}

// ---------- Your own wall styles ----------

export async function saveWallStyle(style: Omit<WallStyle, 'id'>) {
  const st: WallStyle = { ...style, id: uid(), builtIn: false };
  await db.wallStyles.put(st);
  useStore.setState((s) => ({ wallStyles: [...s.wallStyles, st] }));
  return st;
}

export async function deleteWallStyle(id: string) {
  await db.wallStyles.delete(id);
  useStore.setState((s) => ({ wallStyles: s.wallStyles.filter((x) => x.id !== id) }));
}

/** Start an empty floor with the same walls and windows as the floor below. */
export function copyLevelBelow(m: Museum, level: number) {
  if (level < 1 || m.walls.some((w) => lv(w) === level)) return;
  const ids = new Map<string, string>();
  for (const w of m.walls) {
    if (lv(w) !== level - 1) continue;
    const id = uid();
    ids.set(w.id, id);
    m.walls.push({ ...w, id, a: { ...w.a }, b: { ...w.b }, level });
  }
  for (const o of [...m.openings]) {
    const id = ids.get(o.wallId);
    if (id && o.kind === 'window') m.openings.push({ ...o, id: uid(), wallId: id });
  }
}
