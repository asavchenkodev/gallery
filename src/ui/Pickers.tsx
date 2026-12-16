import { importModel } from '../models';
import { BUILTIN_WALL_STYLES, FINISH_LABELS, OBJECT_ICONS } from '../catalog';
import { useStore } from '../store';
import type { DecorKind, WallFinish, WallStyle } from '../types';
import { AssetPreview, ObjectPreview, WallPreview } from '../scene/Preview';

export function ObjectIcon({ kind }: { kind: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" className="obj-icon">
      <path d={OBJECT_ICONS[kind] ?? OBJECT_ICONS.model} />
    </svg>
  );
}

/** 3D picture of a built-in object. Shows the icon while it draws. */
export function ObjectThumb({ kind }: { kind: DecorKind }) {
  return <ObjectPreview kind={kind} fallback={<ObjectIcon kind={kind} />} />;
}

/** 3D picture of a free model. */
export function AssetThumb({ id }: { id: string }) {
  return <AssetPreview id={id} fallback={<ObjectIcon kind="model" />} />;
}

const FINISH_BG: Record<WallFinish, string> = {
  plaster: 'none',
  concrete: 'radial-gradient(circle at 25% 30%, rgba(0,0,0,.25) 1.5px, transparent 2px), radial-gradient(circle at 75% 70%, rgba(0,0,0,.25) 1.5px, transparent 2px)',
  wood: 'repeating-linear-gradient(90deg, rgba(120,80,40,.25) 0 1px, transparent 1px 7px), linear-gradient(#e2c4a0, #d6b48c)',
  brick: 'repeating-linear-gradient(0deg, rgba(0,0,0,.18) 0 1px, transparent 1px 6px)',
  tile: 'repeating-linear-gradient(0deg, rgba(0,0,0,.15) 0 1px, transparent 1px 9px), repeating-linear-gradient(90deg, rgba(0,0,0,.15) 0 1px, transparent 1px 9px)',
  'real-plaster': 'none',
  'real-painted': 'none',
  'real-concrete': 'none',
  'real-brick': 'linear-gradient(#d9b98a, #d9b98a)',
  'real-wood': 'linear-gradient(#6b3a26, #6b3a26)',
  'real-tile': 'none',
};

/** 3D picture of a wall style. Shows a flat swatch while it draws. */
export function StyleSwatch({ s }: { s: Pick<WallStyle, 'color' | 'finish'> }) {
  return <WallPreview color={s.color} finish={s.finish} fallback={<FlatSwatch s={s} />} />;
}

function FlatSwatch({ s }: { s: Pick<WallStyle, 'color' | 'finish'> }) {
  return <span className="wall-swatch" style={{ backgroundColor: s.color, backgroundImage: FINISH_BG[s.finish], backgroundBlendMode: 'multiply' }} />;
}

/** Built-in wall styles and your own. */
export function WallStylePicker({ value, onPick }: { value?: string; onPick: (s: WallStyle) => void }) {
  const own = useStore((s) => s.wallStyles);
  const tile = (s: WallStyle) => (
    <button key={s.id} className={`tile ${value === s.id ? 'on' : ''}`} onClick={() => onPick(s)} title={`${FINISH_LABELS[s.finish]}, ${Math.round(s.thickness * 100)} cm`}>
      <StyleSwatch s={s} />
      <span>{s.name}</span>
    </button>
  );
  return (
    <div className="picker">
      <div className="tiles">{BUILTIN_WALL_STYLES.map(tile)}</div>
      {own.length > 0 && (
        <>
          <div className="title">My styles</div>
          <div className="tiles">{own.map(tile)}</div>
        </>
      )}
    </div>
  );
}

/** Import GLB files. Returns the last one. */
export async function importModels(files: File[]) {
  let last;
  for (const f of files) {
    try {
      last = await importModel(f);
    } catch {
      alert(`Could not read ${f.name}. Only GLB files work.`);
    }
  }
  return last;
}
