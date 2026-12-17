import { useFrame } from '@react-three/fiber';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useStore } from '../store';
import { byLevel, LevelGroup } from './LevelGroup';
import { lv } from '../levels';
import type { Decor } from '../types';
import { assetScene, assetSceneNow, modelScene } from '../models';
import { HOSTS } from '../placement';
import { ASSET_BY_ID } from '../catalog';
import { floorTexture, signTexture } from './textures';
import { useDisposable } from './dispose';
import { SIGN_DEFAULTS } from '../catalog';

/** Curved "waterfall" bench made from one bent wooden board. */
function Bench() {
  const geo = useMemo(() => {
    const s = new THREE.Shape();
    const L = 0.8, H = 0.45, T = 0.05, R = 0.12;
    s.moveTo(-L, 0);
    s.lineTo(-L, H - R);
    s.quadraticCurveTo(-L, H, -L + R, H);
    s.lineTo(L - R, H);
    s.quadraticCurveTo(L, H, L, H - R);
    s.lineTo(L, 0);
    s.lineTo(L - T, 0);
    s.lineTo(L - T, H - R);
    s.quadraticCurveTo(L - T, H - T, L - R, H - T);
    s.lineTo(-L + R, H - T);
    s.quadraticCurveTo(-L + T, H - T, -L + T, H - R);
    s.lineTo(-L + T, 0);
    s.lineTo(-L, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.42, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 12 });
    g.translate(0, 0, -0.21);
    return g;
  }, []);
  const wood = floorTexture('light-oak');
  return (
    <mesh geometry={geo} castShadow receiveShadow>
      <meshStandardMaterial map={wood.map} color="#d9b48c" roughness={0.55} />
    </mesh>
  );
}

function Plant() {
  const leaves = useMemo(() => {
    const out: { p: [number, number, number]; r: [number, number, number]; s: number }[] = [];
    for (let i = 0; i < 22; i++) {
      const a = i * 2.4;
      const h = 0.55 + (i / 22) * 0.75;
      const rr = 0.08 + Math.sin(i * 1.7) * 0.05 + (1 - i / 22) * 0.12;
      out.push({ p: [Math.cos(a) * rr, h, Math.sin(a) * rr], r: [0.6 * Math.cos(a), a, 0.6 * Math.sin(a)], s: 0.11 + (i % 3) * 0.02 });
    }
    return out;
  }, []);
  return (
    <group>
      <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.2, 0.15, 0.44, 24]} />
        <meshStandardMaterial color="#e8e4dc" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.6, 0]}>
        <cylinderGeometry args={[0.012, 0.015, 0.8]} />
        <meshStandardMaterial color="#5b4a32" />
      </mesh>
      {leaves.map((l, i) => (
        <mesh key={i} position={l.p} rotation={l.r} scale={[l.s, l.s * 0.25, l.s * 0.7]} castShadow>
          <sphereGeometry args={[1, 12, 8]} />
          <meshStandardMaterial color={i % 2 ? '#3f6b3a' : '#4f7d45'} roughness={0.7} />
        </mesh>
      ))}
    </group>
  );
}

function Pedestal() {
  return (
    <group>
      <mesh position={[0, 0.5, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.5, 1, 0.5]} />
        <meshStandardMaterial color="#f4f2ee" roughness={0.85} />
      </mesh>
      <mesh position={[0, 1.2, 0]} castShadow>
        <torusKnotGeometry args={[0.1, 0.035, 96, 12]} />
        <meshStandardMaterial color="#b0804c" metalness={0.8} roughness={0.35} />
      </mesh>
    </group>
  );
}

/** A sleeping ginger cat, curled up. It breathes slowly. */
function Cat() {
  const body = useRef<THREE.Group>(null!);
  useFrame(({ clock }) => {
    const k = 1 + Math.sin(clock.elapsedTime * 1.6) * 0.03;
    body.current.scale.set(1, k, 1);
  });
  const fur = '#d98c4a';
  const light = '#f1c38f';
  return (
    <group>
      <group ref={body}>
        <mesh position={[0, 0.09, 0]} scale={[0.2, 0.1, 0.15]} castShadow>
          <sphereGeometry args={[1, 24, 16]} />
          <meshStandardMaterial color={fur} roughness={0.9} />
        </mesh>
        {/* stripes */}
        {[-0.08, 0, 0.08].map((x) => (
          <mesh key={x} position={[x, 0.12, 0]} scale={[0.025, 0.08, 0.13]}>
            <sphereGeometry args={[1, 12, 8]} />
            <meshStandardMaterial color="#b86c30" roughness={0.9} />
          </mesh>
        ))}
      </group>
      <group position={[0.17, 0.08, 0.06]} rotation={[0, -0.5, -0.2]}>
        <mesh scale={[0.075, 0.065, 0.08]} castShadow>
          <sphereGeometry args={[1, 20, 14]} />
          <meshStandardMaterial color={fur} roughness={0.9} />
        </mesh>
        <mesh position={[0.06, -0.015, 0]} scale={[0.03, 0.025, 0.035]}>
          <sphereGeometry args={[1, 12, 8]} />
          <meshStandardMaterial color={light} roughness={0.9} />
        </mesh>
        {[-0.04, 0.04].map((z) => (
          <mesh key={z} position={[-0.01, 0.06, z]} rotation={[z * 4, 0, -0.2]}>
            <coneGeometry args={[0.025, 0.05, 4]} />
            <meshStandardMaterial color={fur} roughness={0.9} />
          </mesh>
        ))}
        {/* closed eyes */}
        {[-0.03, 0.03].map((z) => (
          <mesh key={z} position={[0.07, 0.015, z]} rotation={[0, 0, Math.PI / 2]}>
            <capsuleGeometry args={[0.003, 0.014, 2, 4]} />
            <meshBasicMaterial color="#3a2a1e" />
          </mesh>
        ))}
      </group>
      <mesh position={[0, 0.03, 0]} rotation={[Math.PI / 2, 0, 0.6]} castShadow>
        <torusGeometry args={[0.19, 0.028, 8, 32, Math.PI * 1.1]} />
        <meshStandardMaterial color={fur} roughness={0.9} />
      </mesh>
    </group>
  );
}

/** Oak table on slim legs. */
function Table() {
  const h = HOSTS.table;
  const wood = floorTexture('light-oak');
  return (
    <group>
      <mesh position={[0, h.top - 0.02, 0]} castShadow receiveShadow>
        <boxGeometry args={[h.w, 0.04, h.d]} />
        <meshStandardMaterial map={wood.map} color="#d9b48c" roughness={0.5} />
      </mesh>
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => (
        <mesh key={`${sx}${sz}`} position={[sx * (h.w / 2 - 0.08), (h.top - 0.04) / 2, sz * (h.d / 2 - 0.08)]} castShadow>
          <cylinderGeometry args={[0.022, 0.018, h.top - 0.04, 12]} />
          <meshStandardMaterial color="#2e2b28" roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
}

/** White base with a glass box on top. */
function GlassCase() {
  const h = HOSTS['glass-case'];
  const gh = 0.28;
  return (
    <group>
      <mesh position={[0, (h.top - 0.01) / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[h.w, h.top - 0.01, h.d]} />
        <meshStandardMaterial color="#f2f0eb" roughness={0.85} />
      </mesh>
      <mesh position={[0, h.top - 0.005, 0]} receiveShadow>
        <boxGeometry args={[h.w - 0.04, 0.01, h.d - 0.04]} />
        <meshStandardMaterial color="#3b3a38" roughness={0.9} />
      </mesh>
      <mesh position={[0, h.top + gh / 2, 0]} userData={{ noPick: true }}>
        <boxGeometry args={[h.w, gh, h.d]} />
        <meshStandardMaterial color="#e8f2f4" transparent opacity={0.14} roughness={0.05} metalness={0.1} depthWrite={false} />
      </mesh>
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => (
        <mesh key={`${sx}${sz}`} position={[sx * (h.w / 2 - 0.005), h.top + gh / 2, sz * (h.d / 2 - 0.005)]} userData={{ noPick: true }}>
          <boxGeometry args={[0.01, gh, 0.01]} />
          <meshStandardMaterial color="#c9c6c0" metalness={0.6} roughness={0.3} />
        </mesh>
      ))}
    </group>
  );
}

/** Small reading stand with a slanted top. */
function Stand() {
  const h = HOSTS.stand;
  return (
    <group>
      <mesh position={[0, (h.top - 0.05) / 2, 0]} castShadow>
        <boxGeometry args={[0.08, h.top - 0.05, 0.08]} />
        <meshStandardMaterial color="#2e2b28" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.01, 0]} receiveShadow>
        <boxGeometry args={[0.36, 0.02, 0.3]} />
        <meshStandardMaterial color="#2e2b28" roughness={0.5} />
      </mesh>
      <mesh position={[0, h.top - 0.012, 0]} rotation={[h.tilt, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[h.w, 0.02, h.d]} />
        <meshStandardMaterial color="#3a3734" roughness={0.6} />
      </mesh>
    </group>
  );
}


// ---------- More objects for the library ----------

function Armchair() {
  const fabric = '#c9b49a';
  return (
    <group>
      <mesh position={[0, 0.25, 0.02]} castShadow receiveShadow>
        <boxGeometry args={[0.7, 0.2, 0.62]} />
        <meshStandardMaterial color={fabric} roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.55, -0.27]} castShadow>
        <boxGeometry args={[0.7, 0.6, 0.14]} />
        <meshStandardMaterial color={fabric} roughness={0.95} />
      </mesh>
      {[-0.31, 0.31].map((x) => (
        <mesh key={x} position={[x, 0.42, 0.02]} castShadow>
          <boxGeometry args={[0.1, 0.22, 0.62]} />
          <meshStandardMaterial color={fabric} roughness={0.95} />
        </mesh>
      ))}
      <mesh position={[0, 0.38, 0.04]} castShadow>
        <boxGeometry args={[0.52, 0.08, 0.52]} />
        <meshStandardMaterial color="#d8c6ad" roughness={0.95} />
      </mesh>
      {[[-0.3, -0.25], [0.3, -0.25], [-0.3, 0.28], [0.3, 0.28]].map(([x, z]) => (
        <mesh key={`${x}${z}`} position={[x, 0.07, z]}>
          <cylinderGeometry args={[0.02, 0.015, 0.14]} />
          <meshStandardMaterial color="#5b4330" />
        </mesh>
      ))}
    </group>
  );
}

function Tree() {
  const leaves = useMemo(() => {
    const out: [number, number, number, number][] = [];
    for (let i = 0; i < 30; i++) {
      const a = i * 2.4, r = 0.15 + (i % 5) * 0.08;
      out.push([Math.cos(a) * r, 1.4 + (i % 7) * 0.12, Math.sin(a) * r, 0.16 + (i % 3) * 0.04]);
    }
    return out;
  }, []);
  return (
    <group>
      <mesh position={[0, 0.2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.28, 0.22, 0.4, 24]} />
        <meshStandardMaterial color="#b9a38a" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.9, 0]} castShadow>
        <cylinderGeometry args={[0.03, 0.045, 1.1, 8]} />
        <meshStandardMaterial color="#6b5a45" roughness={0.9} />
      </mesh>
      {leaves.map(([x, y, z, r], i) => (
        <mesh key={i} position={[x, y, z]} scale={[r, r * 0.8, r]} castShadow>
          <icosahedronGeometry args={[1, 0]} />
          <meshStandardMaterial color={i % 2 ? '#7d8f5c' : '#8fa06a'} roughness={0.8} flatShading />
        </mesh>
      ))}
    </group>
  );
}

/** Board on a stand. Text on both sides, so it reads from both ways. */
function FloorSign({ d }: { d: Decor }) {
  const def = SIGN_DEFAULTS.sign;
  const W = 0.62, H = 0.44;
  const text = d.text ?? def.text, arrow = d.arrow ?? def.arrow, color = d.color ?? def.color;
  const t = useDisposable(() => signTexture(text, arrow, color, W / H), [text, arrow, color], (x) => x.tex.dispose());
  const back = useDisposable(() => signTexture(text, mirror(arrow), color, W / H), [text, arrow, color], (x) => x.tex.dispose());
  return (
    <group>
      <mesh position={[0, 0.015, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.2, 0.22, 0.03, 32]} />
        <meshStandardMaterial color="#2b2a28" metalness={0.6} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.55, 0]} castShadow>
        <cylinderGeometry args={[0.015, 0.015, 1.1, 12]} />
        <meshStandardMaterial color="#2b2a28" metalness={0.6} roughness={0.4} />
      </mesh>
      <group position={[0, 1.2, 0]} rotation={[-0.12, 0, 0]}>
        <mesh castShadow>
          <boxGeometry args={[W + 0.03, H + 0.03, 0.02]} />
          <meshStandardMaterial color="#2b2a28" metalness={0.4} roughness={0.5} />
        </mesh>
        <mesh position={[0, 0, 0.0105]}>
          <planeGeometry args={[W, H]} />
          <meshStandardMaterial map={t.tex} roughness={0.7} />
        </mesh>
        <mesh position={[0, 0, -0.0105]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[W, H]} />
          <meshStandardMaterial map={back.tex} roughness={0.7} />
        </mesh>
      </group>
    </group>
  );
}

/** Arrow-shaped pointer on a tall post. The arrow turns with the sign. */
function ArrowSign({ d }: { d: Decor }) {
  const def = SIGN_DEFAULTS['arrow-sign'];
  const arrow = d.arrow === 'left' ? 'left' : 'right';
  const W = 0.9, H = 0.22, T = 0.03;
  const left = arrow === 'left';
  const geo = useMemo(() => {
    // board with a pointed end, pointing to +x
    const s = new THREE.Shape();
    s.moveTo(0, -H / 2);
    s.lineTo(W - H / 2, -H / 2);
    s.lineTo(W, 0);
    s.lineTo(W - H / 2, H / 2);
    s.lineTo(0, H / 2);
    s.lineTo(0, -H / 2);
    const g = new THREE.ExtrudeGeometry(s, { depth: T, bevelEnabled: false });
    g.translate(0, 0, -T / 2);
    return g;
  }, []);
  const color = d.color ?? def.color;
  // text without the drawn arrow: the board shape is the arrow
  const text = d.text ?? def.text;
  const front = useDisposable(() => signTexture(text, 'none', color, (W - H / 2) / H), [text, color], (x) => x.tex.dispose());
  return (
    <group>
      <mesh position={[0, 0.015, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.16, 0.18, 0.03, 32]} />
        <meshStandardMaterial color="#3a3632" metalness={0.5} roughness={0.5} />
      </mesh>
      <mesh position={[0, 1.1, 0]} castShadow>
        <cylinderGeometry args={[0.025, 0.025, 2.2, 12]} />
        <meshStandardMaterial color="#3a3632" metalness={0.5} roughness={0.5} />
      </mesh>
      <group position={[0, 1.95, 0]} scale={[left ? -1 : 1, 1, 1]}>
        <mesh geometry={geo} position={[-0.05, 0, 0.045]} castShadow>
          <meshStandardMaterial color={color} roughness={0.6} side={THREE.DoubleSide} />
        </mesh>
        {[1, -1].map((side) => (
          <mesh key={side} position={[-0.05 + (W - H / 2) / 2, 0, 0.045 + (side * (T / 2 + 0.001))]} rotation={[0, side > 0 ? 0 : Math.PI, 0]} scale={[left ? -1 : 1, 1, 1]}>
            <planeGeometry args={[W - H / 2, H]} />
            <meshStandardMaterial map={front.tex} roughness={0.7} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

const mirror = (a: NonNullable<Decor['arrow']>) => (a === 'left' ? 'right' : a === 'right' ? 'left' : a);

function FloorLamp({ off = false }: { off?: boolean }) {
  return (
    <group>
      <mesh position={[0, 0.015, 0]} receiveShadow>
        <cylinderGeometry args={[0.16, 0.16, 0.03, 24]} />
        <meshStandardMaterial color="#2e2b28" />
      </mesh>
      <mesh position={[0, 0.75, 0]}>
        <cylinderGeometry args={[0.012, 0.012, 1.5]} />
        <meshStandardMaterial color="#2e2b28" />
      </mesh>
      <mesh position={[0, 1.5, 0]}>
        <cylinderGeometry args={[0.14, 0.22, 0.28, 24, 1, true]} />
        <meshStandardMaterial color="#f3e6cf" emissive="#ffd9a0" emissiveIntensity={off ? 0 : 0.9} side={THREE.DoubleSide} />
      </mesh>
      {/* Off = no light, but the light stays, so the scene does not need new shaders. */}
      <pointLight position={[0, 1.45, 0]} color="#ffcf8f" intensity={off ? 0 : 1.6} distance={4} decay={2} />
    </group>
  );
}

function Rug() {
  return (
    <group>
      <mesh position={[0, 0.006, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[1, 64]} />
        <meshStandardMaterial color="#c9a986" roughness={1} />
      </mesh>
      <mesh position={[0, 0.008, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.8, 0.86, 64]} />
        <meshStandardMaterial color="#8c5f45" roughness={1} />
      </mesh>
    </group>
  );
}

function Bookshelf() {
  const books = useMemo(() => {
    const out: { x: number; y: number; w: number; h: number; c: string }[] = [];
    const colors = ['#8c3b3b', '#3d4f63', '#c9a986', '#5f6f52', '#e8ddcf', '#2e2b28', '#b9654c'];
    let k = 0;
    for (const y of [0.42, 0.82, 1.22, 1.62]) {
      let x = -0.42;
      while (x < 0.3) {
        const w = 0.03 + ((k * 7) % 5) * 0.01;
        const h = 0.24 + ((k * 3) % 4) * 0.03;
        out.push({ x: x + w / 2, y: y + h / 2, w, h, c: colors[k % colors.length] });
        x += w + 0.004;
        k++;
      }
    }
    return out;
  }, []);
  const wood = '#cfae88';
  return (
    <group>
      <mesh position={[0, 0.95, -0.16]} castShadow receiveShadow>
        <boxGeometry args={[1, 1.9, 0.02]} />
        <meshStandardMaterial color={wood} roughness={0.6} />
      </mesh>
      {[-0.49, 0.49].map((x) => (
        <mesh key={x} position={[x, 0.95, 0]} castShadow>
          <boxGeometry args={[0.03, 1.9, 0.34]} />
          <meshStandardMaterial color={wood} roughness={0.6} />
        </mesh>
      ))}
      {[0.02, 0.4, 0.8, 1.2, 1.6, 1.89].map((y) => (
        <mesh key={y} position={[0, y, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.96, 0.03, 0.34]} />
          <meshStandardMaterial color={wood} roughness={0.6} />
        </mesh>
      ))}
      {books.map((b, i) => (
        <mesh key={i} position={[b.x, b.y, 0]} castShadow>
          <boxGeometry args={[b.w, b.h, 0.22]} />
          <meshStandardMaterial color={b.c} roughness={0.8} />
        </mesh>
      ))}
    </group>
  );
}

function Vase() {
  const geo = useMemo(() => {
    const pts = [[0, 0], [0.09, 0], [0.13, 0.15], [0.12, 0.35], [0.06, 0.5], [0.05, 0.58], [0.07, 0.62]].map(([x, y]) => new THREE.Vector2(x, y));
    return new THREE.LatheGeometry(pts, 32);
  }, []);
  return (
    <mesh geometry={geo} castShadow receiveShadow>
      <meshStandardMaterial color="#d7c3a5" roughness={0.4} />
    </mesh>
  );
}

/** A grey cat sitting upright. Its tail moves slowly. */
function SittingCat() {
  const tail = useRef<THREE.Mesh>(null!);
  useFrame(({ clock }) => {
    tail.current.rotation.y = Math.sin(clock.elapsedTime * 0.8) * 0.4;
  });
  const fur = '#8d8a86';
  return (
    <group>
      <mesh position={[0, 0.13, 0]} scale={[0.1, 0.14, 0.12]} castShadow>
        <sphereGeometry args={[1, 20, 14]} />
        <meshStandardMaterial color={fur} roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.3, 0.03]} scale={[0.075, 0.07, 0.07]} castShadow>
        <sphereGeometry args={[1, 20, 14]} />
        <meshStandardMaterial color={fur} roughness={0.9} />
      </mesh>
      {[-0.04, 0.04].map((x) => (
        <mesh key={x} position={[x, 0.37, 0.03]} rotation={[0, 0, -x * 6]}>
          <coneGeometry args={[0.022, 0.05, 4]} />
          <meshStandardMaterial color={fur} roughness={0.9} />
        </mesh>
      ))}
      {[-0.026, 0.026].map((x) => (
        <mesh key={x} position={[x, 0.31, 0.095]}>
          <sphereGeometry args={[0.009, 8, 6]} />
          <meshBasicMaterial color="#c8b04a" />
        </mesh>
      ))}
      <mesh ref={tail} position={[0, 0.02, -0.08]}>
        <torusGeometry args={[0.1, 0.018, 8, 20, Math.PI * 0.9]} />
        <meshStandardMaterial color={fur} roughness={0.9} />
      </mesh>
    </group>
  );
}

/** Your own GLB model. */
function ModelObject({ id }: { id: string }) {
  const scale = useStore((s) => s.models[id]?.scale ?? 1);
  const [obj, setObj] = useState<THREE.Object3D | null>(null);
  useEffect(() => {
    let alive = true;
    modelScene(id).then((o) => alive && setObj(o)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [id]);
  if (!obj)
    return (
      <mesh position={[0, 0.25, 0]}>
        <boxGeometry args={[0.5, 0.5, 0.5]} />
        <meshStandardMaterial color="#ddd" transparent opacity={0.4} />
      </mesh>
    );
  return <primitive object={obj} scale={scale} />;
}

/** Free model from the built-in library. */
function AssetObject({ id }: { id: string }) {
  const [obj, setObj] = useState<THREE.Object3D | null>(() => assetSceneNow(id));
  useEffect(() => {
    if (obj) return;
    let alive = true;
    assetScene(id).then((o) => alive && setObj(o)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!obj) return null;
  return <primitive object={obj} />;
}

const RING: Partial<Record<Decor['kind'], number>> = { bench: 0.85, table: 0.95, 'glass-case': 0.8, rug: 1.05, bookshelf: 0.6, armchair: 0.5 };



const OAK = '#b98f62';

/** Simple wooden chair. Its back is at -z, you sit looking to +z. */
function Chair() {
  return (
    <group>
      <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.44, 0.04, 0.42]} />
        <meshStandardMaterial color={OAK} roughness={0.6} />
      </mesh>
      {[[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.18], [0.19, 0.18]].map(([x, z]) => (
        <mesh key={`${x},${z}`} position={[x, 0.225, z]} castShadow>
          <boxGeometry args={[0.035, 0.45, 0.035]} />
          <meshStandardMaterial color={OAK} roughness={0.6} />
        </mesh>
      ))}
      {[-0.19, 0.19].map((x) => (
        <mesh key={x} position={[x, 0.68, -0.18]} castShadow>
          <boxGeometry args={[0.035, 0.45, 0.035]} />
          <meshStandardMaterial color={OAK} roughness={0.6} />
        </mesh>
      ))}
      <mesh position={[0, 0.82, -0.18]} castShadow>
        <boxGeometry args={[0.42, 0.12, 0.03]} />
        <meshStandardMaterial color={OAK} roughness={0.6} />
      </mesh>
    </group>
  );
}

function Stool() {
  return (
    <group>
      <mesh position={[0, 0.46, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.18, 0.18, 0.05, 28]} />
        <meshStandardMaterial color="#3e3a35" roughness={0.5} />
      </mesh>
      {[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2;
        return (
          <mesh key={i} position={[Math.cos(a) * 0.12, 0.22, Math.sin(a) * 0.12]} rotation={[Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12]} castShadow>
            <cylinderGeometry args={[0.015, 0.015, 0.46]} />
            <meshStandardMaterial color={OAK} roughness={0.6} />
          </mesh>
        );
      })}
    </group>
  );
}

function Cactus() {
  const green = '#5f7a4f';
  return (
    <group>
      <mesh position={[0, 0.13, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.15, 0.11, 0.26, 24]} />
        <meshStandardMaterial color="#c2714f" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.65, 0]} castShadow>
        <capsuleGeometry args={[0.07, 0.7, 6, 16]} />
        <meshStandardMaterial color={green} roughness={0.8} />
      </mesh>
      <mesh position={[0.13, 0.78, 0]} castShadow>
        <capsuleGeometry args={[0.045, 0.22, 6, 12]} />
        <meshStandardMaterial color={green} roughness={0.8} />
      </mesh>
      <mesh position={[0.08, 0.62, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <capsuleGeometry args={[0.04, 0.08, 6, 12]} />
        <meshStandardMaterial color={green} roughness={0.8} />
      </mesh>
      <mesh position={[-0.12, 0.92, 0]} castShadow>
        <capsuleGeometry args={[0.04, 0.16, 6, 12]} />
        <meshStandardMaterial color={green} roughness={0.8} />
      </mesh>
      <mesh position={[-0.07, 0.82, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <capsuleGeometry args={[0.035, 0.07, 6, 12]} />
        <meshStandardMaterial color={green} roughness={0.8} />
      </mesh>
    </group>
  );
}

/** Old globe on a wooden stand. It turns slowly. */
function Globe() {
  const ball = useRef<THREE.Mesh>(null!);
  useFrame((_, dt) => {
    ball.current.rotation.y += dt * 0.15;
  });
  const map = useMemo(() => {
    // simple drawn map: sea with a few soft land shapes
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = '#b9c7b5';
    g.fillRect(0, 0, 256, 128);
    g.fillStyle = '#d8c79c';
    for (const [x, y, rx, ry] of [[40, 40, 26, 18], [60, 80, 14, 26], [130, 38, 34, 16], [140, 78, 18, 22], [200, 50, 30, 20], [215, 96, 14, 9]]) {
      g.beginPath();
      g.ellipse(x, y, rx, ry, 0.3, 0, Math.PI * 2);
      g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  return (
    <group>
      <mesh position={[0, 0.02, 0]} receiveShadow>
        <cylinderGeometry args={[0.18, 0.2, 0.04, 24]} />
        <meshStandardMaterial color={OAK} roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.4, 0]} castShadow>
        <cylinderGeometry args={[0.02, 0.025, 0.76]} />
        <meshStandardMaterial color={OAK} roughness={0.6} />
      </mesh>
      <group position={[0, 0.98, 0]} rotation={[0, 0, 0.41]}>
        <mesh ref={ball} castShadow>
          <sphereGeometry args={[0.2, 32, 20]} />
          <meshStandardMaterial map={map} roughness={0.5} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.225, 0.008, 6, 48, Math.PI]} />
          <meshStandardMaterial color="#a88a4a" metalness={0.6} roughness={0.4} />
        </mesh>
      </group>
    </group>
  );
}

/** Wooden easel with a small landscape painting. It faces +z. */
function Easel() {
  const art = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 120;
    const g = c.getContext('2d')!;
    const sky = g.createLinearGradient(0, 0, 0, 70);
    sky.addColorStop(0, '#9fb7c9');
    sky.addColorStop(1, '#e9d9bd');
    g.fillStyle = sky;
    g.fillRect(0, 0, 160, 120);
    g.fillStyle = '#7f9470';
    g.beginPath();
    g.moveTo(0, 80);
    g.quadraticCurveTo(50, 55, 90, 75);
    g.quadraticCurveTo(130, 92, 160, 70);
    g.lineTo(160, 120);
    g.lineTo(0, 120);
    g.fill();
    g.fillStyle = '#e6b35a';
    g.beginPath();
    g.arc(118, 38, 12, 0, Math.PI * 2);
    g.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  const tilt = -0.18;
  return (
    <group>
      {[-0.28, 0.28].map((x) => (
        <mesh key={x} position={[x, 0.8, 0.05]} rotation={[tilt, 0, x > 0 ? -0.08 : 0.08]} castShadow>
          <boxGeometry args={[0.04, 1.65, 0.03]} />
          <meshStandardMaterial color={OAK} roughness={0.6} />
        </mesh>
      ))}
      <mesh position={[0, 0.72, -0.3]} rotation={[0.35, 0, 0]} castShadow>
        <boxGeometry args={[0.04, 1.5, 0.03]} />
        <meshStandardMaterial color={OAK} roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.72, 0.12]} castShadow>
        <boxGeometry args={[0.66, 0.04, 0.08]} />
        <meshStandardMaterial color={OAK} roughness={0.6} />
      </mesh>
      <group position={[0, 1.04, 0.075]} rotation={[tilt, 0, 0]}>
        <mesh castShadow>
          <boxGeometry args={[0.6, 0.46, 0.025]} />
          <meshStandardMaterial color="#efe9dd" roughness={0.9} />
        </mesh>
        <mesh position={[0, 0, 0.014]}>
          <planeGeometry args={[0.56, 0.42]} />
          <meshStandardMaterial map={art} roughness={0.8} />
        </mesh>
      </group>
    </group>
  );
}

const PLANTS = new Set(['plant', 'tree', 'cactus', 'potted_plant_01', 'potted_plant_02', 'potted_plant_04']);

/** Small move after a click in Visit mode: plants sway, cats hop, other things wiggle. */
function usePokeMotion(d: Decor) {
  const ref = useRef<THREE.Group>(null);
  const moving = useRef(false);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const p = useStore.getState().poke;
    const t = p && p.id === d.id ? (performance.now() - p.at) / 1000 : 9;
    const T = 1.6;
    if (t > T) {
      if (moving.current) {
        g.rotation.set(0, 0, 0);
        g.position.set(0, 0, 0);
        moving.current = false;
      }
      return;
    }
    moving.current = true;
    const fade = 1 - t / T;
    if (PLANTS.has(d.assetId ?? d.kind)) {
      g.rotation.z = Math.sin(t * 9) * 0.07 * fade;
      g.rotation.x = Math.sin(t * 7 + 1) * 0.04 * fade;
    } else if (d.kind === 'cat' || d.kind === 'sitting-cat') {
      g.position.y = Math.abs(Math.sin(t * 10)) * 0.06 * fade;
    } else {
      g.rotation.y = Math.sin(t * 14) * 0.05 * fade;
    }
  });
  return ref;
}

export const DecorItem = memo(function DecorItem({ d, onBench, ghost }: { d: Decor; onBench: boolean; ghost?: boolean }) {
  const selected = useStore((s) => s.selected?.type === 'decor' && s.selected.id === d.id);
  const danger = useStore((s) => s.hover?.type === 'decor' && s.hover.id === d.id);
  const y = d.kind === 'cat' && onBench ? 0.45 : 0;
  const asset = d.assetId ? ASSET_BY_ID[d.assetId] : undefined;
  const ring = asset ? Math.max(0.25, Math.hypot(asset.size.x, asset.size.z) / 2) : RING[d.kind] ?? 0.35;
  const lampOff = useStore((s) => !!s.lampOff[d.id]);
  const anim = usePokeMotion(d);
  return (
    <group position={[d.x, y, d.z]} rotation={[0, d.angle, 0]} userData={ghost ? undefined : { pick: { type: 'decor', id: d.id } }}>
     <group ref={anim}>
      {d.kind === 'bench' && <Bench />}
      {d.kind === 'plant' && <Plant />}
      {d.kind === 'pedestal' && <Pedestal />}
      {d.kind === 'cat' && <Cat />}
      {d.kind === 'table' && <Table />}
      {d.kind === 'glass-case' && <GlassCase />}
      {d.kind === 'stand' && <Stand />}
      {d.kind === 'armchair' && <Armchair />}
      {d.kind === 'tree' && <Tree />}
      {d.kind === 'floor-lamp' && <FloorLamp off={lampOff} />}
      {d.kind === 'rug' && <Rug />}
      {d.kind === 'bookshelf' && <Bookshelf />}
      {d.kind === 'vase' && <Vase />}
      {d.kind === 'chair' && <Chair />}
      {d.kind === 'stool' && <Stool />}
      {d.kind === 'cactus' && <Cactus />}
      {d.kind === 'globe' && <Globe />}
      {d.kind === 'easel' && <Easel />}
      {d.kind === 'sitting-cat' && <SittingCat />}
      {d.kind === 'sign' && <FloorSign d={d} />}
      {d.kind === 'arrow-sign' && <ArrowSign d={d} />}
      {d.kind === 'model' && d.modelId && <ModelObject id={d.modelId} />}
      {d.kind === 'asset' && d.assetId && <AssetObject id={d.assetId} />}
     </group>
      {(selected || ghost || danger) && (
        <mesh position={[0, 0.01 - y, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[ring, ring + 0.05, 48]} />
          <meshBasicMaterial color={danger ? '#e0392b' : '#2f6bff'} transparent opacity={ghost ? 0.5 : 0.9} />
        </mesh>
      )}
    </group>
  );
});

export function DecorItems() {
  const list = useStore((s) => s.museum!.decor);
  const benches = list.filter((d) => d.kind === 'bench');
  return (
    <group>
      {byLevel(list).map(([l, items]) => (
        <LevelGroup key={l} level={l} lift>
          {items.map((d) => (
            <DecorItem key={d.id} d={d} onBench={d.kind === 'cat' && benches.some((b) => lv(b) === l && Math.hypot(b.x - d.x, b.z - d.z) < 0.75)} />
          ))}
        </LevelGroup>
      ))}
    </group>
  );
}
