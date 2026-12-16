import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { db } from './db';
import { uid } from './geometry';
import { useStore } from './store';
import type { ModelAsset } from './types';

const loader = new GLTFLoader();
const scenes = new Map<string, Promise<THREE.Object3D>>();

function parse(file: Blob) {
  return file.arrayBuffer().then((buf) => new Promise<THREE.Object3D>((ok, fail) => loader.parse(buf, '', (g) => ok(g.scene), fail)));
}

const loaded = new Map<string, THREE.Object3D>();

/** Load once, move it so it stands on the floor at its center, then clone per use. */
async function standing(key: string, file: () => Promise<Blob>) {
  if (!scenes.has(key)) {
    scenes.set(
      key,
      file().then(async (f) => {
        const root = await parse(f);
        const box = new THREE.Box3().setFromObject(root);
        const c = box.getCenter(new THREE.Vector3());
        root.position.sub(new THREE.Vector3(c.x, box.min.y, c.z));
        const g = new THREE.Group();
        g.add(root);
        g.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true;
        });
        loaded.set(key, g);
        return g;
      }),
    );
  }
  return clone(await scenes.get(key)!);
}

/** Your own model from the database. */
export function modelScene(id: string) {
  return standing(id, () => db.models.get(id).then((m) => (m ? m.file : Promise.reject(new Error('Model not found')))));
}

/** A free model from public/assets/models. */
export function assetScene(id: string) {
  return standing('asset:' + id, () =>
    fetch(`${import.meta.env.BASE_URL}assets/models/${id}.glb`).then((r) => (r.ok ? r.blob() : Promise.reject(new Error('Model not found')))),
  );
}

/** The asset scene right now, if it is already loaded. */
export function assetSceneNow(id: string) {
  const g = loaded.get('asset:' + id);
  return g ? clone(g) : null;
}

/** Small picture of the model for the library. */
function thumbnail(obj: THREE.Object3D) {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(160, 160);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#b9a890', 2.2));
  const sun = new THREE.DirectionalLight('#ffffff', 2);
  sun.position.set(2, 3, 2);
  scene.add(sun, obj);
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3()).length();
  const center = box.getCenter(new THREE.Vector3());
  const cam = new THREE.PerspectiveCamera(35, 1, size / 100, size * 10);
  cam.position.copy(center).add(new THREE.Vector3(0.8, 0.6, 1).normalize().multiplyScalar(size * 1.3));
  cam.lookAt(center);
  r.render(scene, cam);
  const url = r.domElement.toDataURL('image/png');
  r.dispose();
  return url;
}

/** Add a GLB file to your object library. Big or tiny models get a sensible size. */
export async function importModel(file: File) {
  const root = await parse(file);
  const box = new THREE.Box3().setFromObject(root);
  const s = box.getSize(new THREE.Vector3());
  const longest = Math.max(s.x, s.y, s.z) || 1;
  // Most files use meters. If the size looks wrong, make the longest side 1 m.
  const scale = longest > 0.05 && longest < 8 ? 1 : 1 / longest;
  const m: ModelAsset = {
    id: uid(),
    name: file.name.replace(/\.glb$/i, ''),
    file,
    scale,
    size: { x: s.x, y: s.y, z: s.z },
    thumb: thumbnail(root),
  };
  await db.models.put(m);
  useStore.setState((st) => ({ models: { ...st.models, [m.id]: m } }));
  return m;
}

export async function updateModel(id: string, patch: Partial<Pick<ModelAsset, 'name' | 'scale'>>) {
  const m = useStore.getState().models[id];
  if (!m) return;
  const next = { ...m, ...patch };
  await db.models.put(next);
  useStore.setState((st) => ({ models: { ...st.models, [id]: next } }));
}

/** Delete a model from the library and from every museum. */
export async function deleteModel(id: string) {
  const s = useStore.getState();
  s.change((m) => void (m.decor = m.decor.filter((d) => d.modelId !== id)));
  const open = s.museum?.id;
  await db.museums.toCollection().modify((r) => {
    if (r.id !== open) r.plan.decor = r.plan.decor.filter((d) => d.modelId !== id);
  });
  await db.models.delete(id);
  scenes.delete(id);
  const models = { ...useStore.getState().models };
  delete models[id];
  useStore.setState({ models });
}
