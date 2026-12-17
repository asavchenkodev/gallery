import { memo, useEffect, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import * as THREE from 'three';
import { exhibitOuter, onWall } from '../geometry';
import { poseOf, type Pose } from '../placement';
import { useStore } from '../store';
import type { Exhibit, Plaque } from '../types';
import { imageTextureNow, labelTexture, loadImageTexture, plaqueTexture } from './textures';
import { useDisposable } from './dispose';
import { useViewHeight } from './Walls';
import { byLevel, LevelGroup } from './LevelGroup';
import { placementLevel } from '../levels';

/** Load an image texture once and share it. */
export function useImageTexture(url: string | undefined) {
  const [tex, setTex] = useState<THREE.Texture | null>(url ? imageTextureNow(url) : null);
  useEffect(() => {
    if (!url) return setTex(null);
    const hit = imageTextureNow(url);
    if (hit) return setTex(hit);
    let alive = true;
    loadImageTexture(url).then((t) => alive && setTex(t), () => console.warn('Image did not load', url));
    return () => {
      alive = false;
    };
  }, [url]);
  return tex;
}

/** Half size of an exhibit, used to keep it inside walls and tables. */
export function exhibitSize(e: Exhibit) {
  const s = useStore.getState();
  const info = s.images[s.postcards[e.postcardId]?.frontImageId];
  const o = exhibitOuter(e, info ? info.width / info.height : 1.4);
  return { halfW: o.w / 2, halfD: o.h / 2 };
}

export const plaqueSize = (p: Plaque) => ({ halfW: p.width / 2, halfD: p.width * 0.2 });

/** A picked object, or null. Glass and other see-through parts are skipped. */
export function findPick(o: THREE.Object3D | null): { type: string; id: string; end?: 'a' | 'b' } | null {
  let pick = null;
  // noPick on the mesh or any parent (for example a lower floor in Build mode) wins
  while (o) {
    if (o.userData?.noPick) return null;
    pick ??= o.userData?.pick ?? null;
    o = o.parent;
  }
  return pick;
}

/** All picked things along a ray, nearest first. */
export function pickHits(hits: THREE.Intersection[]) {
  const out: { pick: NonNullable<ReturnType<typeof findPick>>; point: THREE.Vector3 }[] = [];
  for (const h of hits) {
    const p = findPick(h.object);
    if (p) out.push({ pick: p, point: h.point });
  }
  return out;
}

const LOADING = '#c9c4ba'; // soft gray while the image loads
const FRAME_COLORS = { black: '#1f1d1b', white: '#f4f3ef', oak: '#a2774c', none: '#ffffff' };

function PoseGroup({ pose, children }: { pose: Pose; children: ReactNode }) {
  return (
    <group position={[pose.x, pose.y, pose.z]} rotation={new THREE.Euler(pose.rx, pose.ry, 0, 'YXZ')}>
      {children}
    </group>
  );
}

/** Where a placed item is. Re-renders only when its own pose changes, not on every museum change. */
const usePose = (p: Exhibit['placement']) => useStore(useShallow((s) => poseOf(p, s.museum!)));

export const ExhibitMesh = memo(function ExhibitMesh({ e, ghost = false, hovered = false, selected = false }: { e: Exhibit; ghost?: boolean; hovered?: boolean; selected?: boolean }) {
  const card = useStore((s) => s.postcards[e.postcardId]);
  const info = useStore((s) => (card ? s.images[card.frontImageId] : undefined));
  const tex = useImageTexture(info?.full);
  const pose = usePose(e.placement);
  const where = card ? [[card.place, card.country].filter(Boolean).join(', '), card.date].filter(Boolean).join(' · ') : '';
  const showLabel = !!card && !ghost && e.placement.kind === 'wall' && !!(card.title || card.from || where || card.note);
  const labelTex = useDisposable(
    () => (showLabel ? labelTexture({ title: card.title, from: card.from, where, note: card.note }) : null),
    [showLabel, card?.title, card?.from, where, card?.note],
    (t) => t?.dispose(),
  );
  if (!pose || !card) return null;
  const aspect = info ? info.width / info.height : 1.4;
  const o = exhibitOuter(e, aspect);
  const pick = ghost ? undefined : { pick: { type: 'exhibit', id: e.id } };
  const glow = hovered || selected;
  const front = e.frame === 'none' ? 0.023 : 0.033;
  // lying flat: no shadow box behind, thinner
  const flat = e.placement.kind !== 'wall';
  const base = flat ? -0.012 : 0;
  return (
    <PoseGroup pose={pose}>
      <group position={[0, 0, base]}>
        {glow && (
          <mesh position={[0, 0, flat ? 0.013 : 0.004]} userData={{ noPick: true }}>
            <planeGeometry args={[o.w + 0.08, o.h + 0.08]} />
            <meshBasicMaterial color={selected ? '#2f6bff' : '#ffe9b0'} transparent opacity={0.55} toneMapped={false} />
          </mesh>
        )}
        <mesh position={[0, 0, 0.018]} castShadow={!ghost} userData={pick}>
          <boxGeometry args={[o.w, o.h, e.frame === 'none' ? 0.01 : 0.03]} />
          <meshStandardMaterial color={FRAME_COLORS[e.frame]} roughness={e.frame === 'oak' ? 0.6 : 0.4} transparent={ghost} opacity={ghost ? 0.6 : 1} />
        </mesh>
        {e.mat && (
          <mesh position={[0, 0, front + 0.005]} userData={pick}>
            <planeGeometry args={[e.width + 2 * o.matPad, o.imgH + 2 * o.matPad]} />
            <meshStandardMaterial color="#fbfaf6" roughness={0.9} transparent={ghost} opacity={ghost ? 0.6 : 1} />
          </mesh>
        )}
        <mesh position={[0, 0, front + 0.01]} userData={pick}>
          <planeGeometry args={[e.width, o.imgH]} />
          {/* The key makes a new material when the image is ready. Three.js does not switch a material
              from "no image" to "image" by itself, so the postcard stayed plain on slow PCs. */}
          <meshStandardMaterial key={tex ? tex.uuid : 'loading'} map={tex} color={tex ? '#fff' : LOADING} roughness={0.55} transparent={ghost} opacity={ghost ? 0.75 : 1} polygonOffset polygonOffsetFactor={-2} />
        </mesh>
        {showLabel && (
          <mesh position={[o.w / 2 + 0.18, -o.h / 2 + 0.09, 0.006]} userData={pick}>
            <boxGeometry args={[0.18, 0.18, 0.006]} />
            <meshStandardMaterial map={labelTex} roughness={0.8} />
          </mesh>
        )}
      </group>
    </PoseGroup>
  );
});

export const PlaqueMesh = memo(function PlaqueMesh({ p, ghost = false, selected = false }: { p: Plaque; ghost?: boolean; selected?: boolean }) {
  const pose = usePose(p.placement);
  const t = useDisposable(() => plaqueTexture(p.text, p.style, p.color), [p.text, p.style, p.color], (t) => t.tex.dispose());
  if (!pose) return null;
  const h = p.width / t.aspect;
  const pick = ghost ? undefined : { pick: { type: 'plaque', id: p.id } };
  const title = p.style === 'title';
  return (
    <PoseGroup pose={pose}>
      {selected && (
        <mesh position={[0, 0, 0.002]}>
          <planeGeometry args={[p.width + 0.06, h + 0.06]} />
          <meshBasicMaterial color="#2f6bff" transparent opacity={0.35} />
        </mesh>
      )}
      {!title && (
        <mesh position={[0, 0, 0.006]} castShadow={!ghost} userData={pick}>
          <boxGeometry args={[p.width, h, 0.012]} />
          <meshStandardMaterial color={p.color} roughness={0.6} transparent={ghost} opacity={ghost ? 0.6 : 1} />
        </mesh>
      )}
      <mesh position={[0, 0, title ? 0.004 : 0.0125]} userData={pick}>
        <planeGeometry args={[p.width, h]} />
        <meshStandardMaterial map={t.tex} transparent alphaTest={0.05} roughness={0.7} opacity={ghost ? 0.6 : 1} polygonOffset polygonOffsetFactor={-2} />
      </mesh>
    </PoseGroup>
  );
});

export function Plaques() {
  const m = useStore((s) => s.museum)!;
  const sel = useStore((s) => s.selected);
  const viewH = useViewHeight();
  const cur = useStore((s) => s.level);
  const groups = byLevel(m.plaques.map((p) => ({ p, level: placementLevel(p.placement, m) })));
  return (
    <group>
      {groups.map(([l, list]) => (
        <LevelGroup key={l} level={l}>
          {list.map(({ p }) =>
            l === cur && p.placement.kind === 'wall' && p.placement.height > viewH ? null : (
              <PlaqueMesh key={p.id} p={p} selected={sel?.type === 'plaque' && sel.id === p.id} />
            ),
          )}
        </LevelGroup>
      ))}
    </group>
  );
}

export function Exhibits() {
  const m = useStore((s) => s.museum)!;
  const hover = useStore((s) => s.hoverId);
  const selected = useStore((s) => s.selected);
  const viewH = useViewHeight();
  const cur = useStore((s) => s.level);
  const images = useStore((s) => s.images);
  const cards = useStore((s) => s.postcards);
  const groups = byLevel(m.exhibits.map((e) => ({ e, level: placementLevel(e.placement, m) })));
  return (
    <group>
      {groups.map(([l, list]) => (
        <LevelGroup key={l} level={l}>
          {list.map(({ e }) => {
            const pl = onWall(e);
            if (pl && l === cur) {
              const info = images[cards[e.postcardId]?.frontImageId];
              const top = pl.height + exhibitOuter(e, info ? info.width / info.height : 1.4).h / 2;
              if (top > viewH + 0.01) return null;
            }
            return <ExhibitMesh key={e.id} e={e} hovered={hover === e.id} selected={selected?.type === 'exhibit' && selected.id === e.id} />;
          })}
        </LevelGroup>
      ))}
    </group>
  );
}
