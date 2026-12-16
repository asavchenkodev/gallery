import { createRoot, extend, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { OPENING_DEFAULTS } from '../geometry';
import type { Decor, DecorKind, FloorMaterial, OpeningKind, StairKind, WallFinish } from '../types';
import { DecorItem } from './Decor';
import { floorTexture, wallTexture } from './textures';
import { buildWallGeometry } from './Walls';
import { StairMesh } from './Stairs';
import { emptyMuseum } from '../library';
import { assetScene } from '../models';

// Small 3D pictures for the object and wall style pickers.
// One hidden canvas draws them one by one. Pictures are kept in localStorage.

const SIZE = 192;
const STORE = 'preview:3:';
const mem = new Map<string, string>();
let root: ReturnType<typeof createRoot> | null = null;
let queue: Promise<unknown> = Promise.resolve();

function cached(key: string) {
  return mem.get(key) ?? localStorage.getItem(STORE + key) ?? undefined;
}

/** Fits the camera to the content, draws one frame and returns it as an image. */
function Snap({ dir, children, onDone }: { dir: THREE.Vector3; children: ReactNode; onDone: (url: string) => void }) {
  const { gl, scene, camera } = useThree();
  const group = useRef<THREE.Group>(null);
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const sphere = new THREE.Box3().setFromObject(group.current!).getBoundingSphere(new THREE.Sphere());
    const dist = sphere.radius / Math.sin(THREE.MathUtils.degToRad(cam.fov / 2));
    cam.position.copy(sphere.center).addScaledVector(dir.clone().normalize(), dist);
    cam.near = dist / 20;
    cam.far = dist * 4;
    cam.lookAt(sphere.center);
    cam.updateProjectionMatrix();
    gl.render(scene, cam);
    onDone(gl.domElement.toDataURL('image/webp', 0.85));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <hemisphereLight args={['#ffffff', '#b9a890', 2]} />
      <directionalLight position={[2, 3, 5]} intensity={2.4} />
      <group ref={group}>{children}</group>
    </>
  );
}

function draw(key: string, dir: THREE.Vector3, content: () => ReactNode, prepare?: () => Promise<unknown>) {
  const job = queue.then(async () => {
    const hit = cached(key);
    if (hit) return hit;
    await prepare?.();
    if (!root) {
      const canvas = document.createElement('canvas');
      extend(THREE as unknown as Parameters<typeof extend>[0]); // <Canvas> does this, a plain root does not
      root = createRoot(canvas);
      await root.configure({
        gl: { antialias: true, alpha: true, preserveDrawingBuffer: true, toneMapping: THREE.AgXToneMapping, toneMappingExposure: 1.1 },
        size: { width: SIZE, height: SIZE, top: 0, left: 0 },
        dpr: 1,
        frameloop: 'never',
        camera: { fov: 30 },
      });
    }
    // Give up after 5 s, so one broken picture does not stop all others.
    const url = await new Promise<string>((ok, fail) => {
      setTimeout(() => fail(new Error('Preview took too long')), 5000);
      root!.render(<Snap key={key} dir={dir} onDone={ok}>{content()}</Snap>);
    });
    mem.set(key, url);
    try {
      localStorage.setItem(STORE + key, url);
    } catch {
      // Storage is full. The picture stays in memory only.
    }
    return url;
  });
  queue = job.catch(() => {});
  return job;
}

function usePreview(key: string, dir: THREE.Vector3, content: () => ReactNode, prepare?: () => Promise<unknown>) {
  const [done, setDone] = useState<{ key: string; url: string }>();
  const url = done?.key === key ? done.url : cached(key);
  useEffect(() => {
    if (url) return;
    let alive = true;
    draw(key, dir, content, prepare).then((u) => alive && setDone({ key, url: u }));
    return () => {
      alive = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return url;
}

const OBJECT_VIEW = new THREE.Vector3(0.9, 0.6, 1.3);
const WALL_VIEW = new THREE.Vector3(0.6, 0.25, 1);

/** Picture of a built-in object. */
export function ObjectPreview({ kind, fallback }: { kind: DecorKind; fallback: ReactNode }) {
  const url = usePreview(`obj:${kind}`, OBJECT_VIEW, () => <DecorItem d={{ id: 'preview', kind, x: 0, z: 0, angle: 0 }} onBench={false} />);
  return url ? <img className="preview" src={url} alt="" /> : <>{fallback}</>;
}

/** Picture of any decor, for example a sign with its own text. key must change with the look. */
export function DecorPreview({ d, k, fallback }: { d: Decor; k: string; fallback: ReactNode }) {
  const url = usePreview(`decor:${k}`, OBJECT_VIEW, () => <DecorItem d={d} onBench={false} />);
  return url ? <img className="preview" src={url} alt="" /> : <>{fallback}</>;
}

/** Picture of a free model. */
export function AssetPreview({ id, fallback }: { id: string; fallback: ReactNode }) {
  const url = usePreview(
    `asset:${id}`,
    OBJECT_VIEW,
    () => <DecorItem d={{ id: 'preview', kind: 'asset', assetId: id, x: 0, z: 0, angle: 0 }} onBench={false} />,
    () => assetScene(id),
  );
  return url ? <img className="preview" src={url} alt="" /> : <>{fallback}</>;
}

/** A short piece of wall with its baseboard. */
function WallSample({ color, finish }: { color: string; finish: WallFinish }) {
  const W = 1.6, H = 1.1, T = 0.14;
  const t = useMemo(() => {
    const t = wallTexture(finish);
    const fit = (x?: THREE.Texture) => {
      if (!x) return null;
      const c = x.clone();
      c.repeat.set(W / t.w, H / t.h);
      c.needsUpdate = true;
      return c;
    };
    return { map: fit(t.map), normalMap: fit(t.normalMap), roughnessMap: fit(t.roughnessMap), roughness: t.roughness };
  }, [finish]);
  return (
    <group>
      <mesh position={[0, H / 2, 0]}>
        <boxGeometry args={[W, H, T]} />
        <meshStandardMaterial color={color} map={t.map} normalMap={t.normalMap} roughnessMap={t.roughnessMap} roughness={t.roughness} />
      </mesh>
      <mesh position={[0, 0.04, T / 2 + 0.006]}>
        <boxGeometry args={[W, 0.08, 0.012]} />
        <meshStandardMaterial color="#3a3530" roughness={0.7} />
      </mesh>
    </group>
  );
}

/** Picture of a wall style. */
export function WallPreview({ color, finish, fallback }: { color: string; finish: WallFinish; fallback: ReactNode }) {
  const url = usePreview(`wall:${finish}:${color}`, WALL_VIEW, () => <WallSample color={color} finish={finish} />, () => wallTexture(finish).ready ?? Promise.resolve());
  return url ? <img className="preview wall" src={url} alt="" /> : <>{fallback}</>;
}

/** A piece of wall with a door, window or arch in it. */
function OpeningSample({ kind }: { kind: OpeningKind }) {
  const o = OPENING_DEFAULTS[kind];
  const len = o.width + 1.4;
  const geo = useMemo(
    () =>
      buildWallGeometry(
        { id: 'p', a: { x: 0, z: 0 }, b: { x: len, z: 0 }, thickness: 0.2, colorLeft: '#efebe4', colorRight: '#efebe4' },
        [{ id: 'o', wallId: 'p', kind, offset: len / 2, ...o }],
        3,
      ),
    [kind, len, o],
  );
  const wood = floorTexture('light-oak');
  return (
    <group position={[-len / 2, 0, 0]}>
      <mesh geometry={geo}>
        <meshStandardMaterial vertexColors roughness={0.9} />
      </mesh>
      <mesh position={[len / 2, -0.01, 0.6]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[len, 1.6]} />
        <meshStandardMaterial map={wood.map} color="#e6d2b8" roughness={0.6} />
      </mesh>
    </group>
  );
}

const OPENING_VIEW = new THREE.Vector3(0.35, 0.15, 1);

/** Picture of a door, window or arch. */
export function OpeningPreview({ kind, fallback }: { kind: OpeningKind; fallback: ReactNode }) {
  const url = usePreview(`opening:${kind}`, OPENING_VIEW, () => <OpeningSample kind={kind} />);
  return url ? <img className="preview" src={url} alt="" /> : <>{fallback}</>;
}

/** A square of ceiling with a grid or round skylight, seen from below. */
function SkylightSample({ kind }: { kind: 'grid' | 'round' }) {
  const geo = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(-1.6, -1.6);
    s.lineTo(1.6, -1.6);
    s.lineTo(1.6, 1.6);
    s.lineTo(-1.6, 1.6);
    s.lineTo(-1.6, -1.6);
    const h = new THREE.Path();
    if (kind === 'round') h.absarc(0, 0, 1, 0, Math.PI * 2, true);
    else {
      h.moveTo(-1.1, -0.8);
      h.lineTo(-1.1, 0.8);
      h.lineTo(1.1, 0.8);
      h.lineTo(1.1, -0.8);
      h.lineTo(-1.1, -0.8);
    }
    s.holes.push(h);
    return new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: false, curveSegments: 40 });
  }, [kind]);
  return (
    <group rotation={[Math.PI / 2, 0, 0]}>
      <mesh geometry={geo}>
        <meshStandardMaterial color="#e9e6e0" roughness={0.95} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0, 0.21]}>
        <planeGeometry args={[3, 3]} />
        <meshBasicMaterial color="#cfe2f7" />
      </mesh>
      {kind === 'grid' &&
        [-0.6, 0, 0.6].map((x) => (
          <mesh key={x} position={[x, 0, 0.1]}>
            <boxGeometry args={[0.05, 1.6, 0.05]} />
            <meshStandardMaterial color="#f6f6f4" />
          </mesh>
        ))}
    </group>
  );
}

/** Picture of a skylight. */
export function SkylightPreview({ kind, fallback }: { kind: 'grid' | 'round'; fallback: ReactNode }) {
  const url = usePreview(`skylight:${kind}`, new THREE.Vector3(0.3, -1, 0.5), () => <SkylightSample kind={kind} />);
  return url ? <img className="preview" src={url} alt="" /> : <>{fallback}</>;
}

/** Picture of a floor material: one tile seen from above at an angle. */
function FloorSample({ m }: { m: FloorMaterial }) {
  const t = floorTexture(m);
  const map = useMemo(() => {
    const c = t.map.clone();
    c.repeat.set(2 / t.meters, 2 / t.meters);
    c.needsUpdate = true;
    return c;
  }, [t]);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]}>
      <boxGeometry args={[2, 2, 0.06]} />
      <meshStandardMaterial map={map} roughness={t.roughness} />
    </mesh>
  );
}

/** Picture of a floor material. */
export function FloorPreview({ m, fallback }: { m: FloorMaterial; fallback: ReactNode }) {
  const t = floorTexture(m) as { ready?: Promise<unknown> };
  const url = usePreview(`floor:${m}`, new THREE.Vector3(0.5, 1.4, 0.8), () => <FloorSample m={m} />, () => t.ready ?? Promise.resolve());
  return url ? <img className="preview" src={url} alt="" /> : <>{fallback}</>;
}

/** Picture of a stair type. */
export function StairPreview({ kind, fallback }: { kind: StairKind; fallback: ReactNode }) {
  const url = usePreview(`stair:${kind}`, new THREE.Vector3(1, 0.9, 0.7), () => (
    <StairMesh st={{ id: 'p', level: 0, kind, x: 0, z: 0, angle: 0, width: 1 }} museum={emptyMuseum()} />
  ));
  return url ? <img className="preview" src={url} alt="" /> : <>{fallback}</>;
}
