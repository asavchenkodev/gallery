import { useRef, useState, type ReactNode } from 'react';
import { ASSETS, BUILTIN_WALL_STYLES, OBJECT_NAMES, OBJECTS, SIGN_DEFAULTS, type ObjectCategory } from '../catalog';
import { DecorPreview, FloorPreview, OpeningPreview, SkylightPreview, StairPreview } from '../scene/Preview';
import { STAIR_KINDS } from '../levels';
import { FLOOR_LABELS, FLOOR_SWATCH } from '../scene/textures';
import { useStore, type CatalogTab } from '../store';
import { deletePostcard, uploadCards } from '../library';
import { savePreview } from './BuildUI';
import type { DecorKind, FloorMaterial, OpeningKind, Tool } from '../types';
import { AssetThumb, importModels, ObjectIcon, ObjectThumb, StyleSwatch } from './Pickers';

/** One thing you can place. */
type Entry = { key: string; name: string; note?: string; thumb: ReactNode; on: boolean; pick: () => void };

const TABS: { id: CatalogTab; label: string }[] = [
  { id: 'postcards', label: 'Library' },
  { id: 'objects', label: 'Furniture' },
  { id: 'openings', label: 'Doors & windows' },
  { id: 'stairs', label: 'Stairs' },
  { id: 'signs', label: 'Text & signs' },
  { id: 'ceiling', label: 'Skylights' },
  { id: 'floors', label: 'Floors' },
  { id: 'walls', label: 'Walls' },
];

const OBJ_CATS: ('All' | ObjectCategory | 'My models')[] = ['All', 'Seating', 'Tables and cases', 'Plants', 'Home touches', 'Cats', 'My models'];

const OPENINGS: { kind: OpeningKind; name: string; note: string }[] = [
  { kind: 'door', name: 'Door', note: 'Doorway you can walk through' },
  { kind: 'window', name: 'Window', note: 'Window with a sill' },
  { kind: 'arch', name: 'Open arch', note: 'Tall arch you can walk through' },
  { kind: 'round-arch', name: 'Round arch', note: 'Round opening, cut flat by the floor' },
];

/** Pick a tool and its options in one step. */
function use(tool: Tool, p: Record<string, unknown> = {}) {
  const s = useStore.getState();
  if (s.tool !== tool) s.setTool(tool);
  s.set(p);
}

function useEntries(tab: CatalogTab, cat: (typeof OBJ_CATS)[number]): Entry[] {
  const s = useStore();
  const t = s.tool;
  switch (tab) {
    case 'openings':
      return OPENINGS.map((o) => ({
        key: o.kind, name: o.name, note: o.note,
        thumb: <OpeningPreview kind={o.kind} fallback={<ObjectIcon kind="model" />} />,
        on: t === 'opening' && s.openingKind === o.kind,
        pick: () => use('opening', { openingKind: o.kind }),
      }));
    case 'objects': {
      const pickDecor = (kind: DecorKind, id?: string) => use('decor', { decorKind: kind, modelId: id ?? null });
      const inCat = (c: string) => c !== 'Signs' && (cat === 'All' || cat === c);
      return [
        ...OBJECTS.filter((o) => inCat(o.category)).map((o) => ({
          key: o.kind, name: o.name, note: o.note, thumb: <ObjectThumb kind={o.kind} />,
          on: t === 'decor' && s.decorKind === o.kind, pick: () => pickDecor(o.kind),
        })),
        ...ASSETS.filter((a) => inCat(a.category)).map((a) => ({
          key: a.id, name: a.name, note: a.note, thumb: <AssetThumb id={a.id} />,
          on: t === 'decor' && s.decorKind === 'asset' && s.modelId === a.id, pick: () => pickDecor('asset', a.id),
        })),
        ...Object.values(s.models).filter(() => inCat('My models')).map((m) => ({
          key: m.id, name: m.name, note: 'Your model',
          thumb: m.thumb ? <img src={m.thumb} className="model-thumb" /> : <ObjectIcon kind="model" />,
          on: t === 'decor' && s.decorKind === 'model' && s.modelId === m.id, pick: () => pickDecor('model', m.id),
        })),
      ];
    }
    case 'stairs':
      return STAIR_KINDS.map((k) => ({
        key: k.kind, name: k.name, note: k.note,
        thumb: <StairPreview kind={k.kind} fallback={<ObjectIcon kind="stairs" />} />,
        on: t === 'stairs' && s.stairKind === k.kind, pick: () => use('stairs', { stairKind: k.kind }),
      }));
    case 'signs':
      return [
        { key: 'label', name: 'Text plate', note: 'Small plate with text, on a wall or table', thumb: <ObjectIcon kind="plate" />, on: t === 'plaque' && s.plaqueStyle === 'label', pick: () => use('plaque', { plaqueStyle: 'label' }) },
        ...(['sign', 'arrow-sign'] as const).map((k) => ({
          key: k, name: OBJECT_NAMES[k], note: OBJECTS.find((o) => o.kind === k)?.note,
          thumb: <DecorPreview d={{ id: 'preview', kind: k, x: 0, z: 0, angle: 0, ...SIGN_DEFAULTS[k] }} k={k} fallback={<ObjectIcon kind={k} />} />,
          on: t === 'decor' && s.decorKind === k, pick: () => use('decor', { decorKind: k, modelId: null, signLook: null }),
        })),
        { key: 'title', name: 'Title letters', note: 'Big letters on a wall, for room names', thumb: <ObjectIcon kind="title" />, on: t === 'plaque' && s.plaqueStyle === 'title', pick: () => use('plaque', { plaqueStyle: 'title' }) },
      ];
    case 'ceiling':
      return (['grid', 'round'] as const).map((k) => ({
        key: k, name: k === 'grid' ? 'Grid skylight' : 'Round skylight', note: 'You see it in Visit mode',
        thumb: <SkylightPreview kind={k} fallback={<ObjectIcon kind="model" />} />,
        on: t === 'skylight' && s.skylightKind === k, pick: () => use('skylight', { skylightKind: k }),
      }));
    case 'floors':
      return [
        ...(Object.keys(FLOOR_LABELS) as FloorMaterial[]).map((k) => ({
          key: k, name: FLOOR_LABELS[k], note: 'Drag to paint the floor',
          thumb: <FloorPreview m={k} fallback={<span className="wall-swatch" style={{ background: FLOOR_SWATCH[k] }} />} />,
          on: t === 'floor' && s.floorMaterial === k, pick: () => use('floor', { floorMaterial: k }),
        })),
        { key: 'erase', name: 'Erase paint', note: 'Drag to remove painted floor', thumb: <ObjectIcon kind="erase" />, on: t === 'floor' && s.floorMaterial === 'erase', pick: () => use('floor', { floorMaterial: 'erase' }) },
      ];
    case 'walls':
      return [...BUILTIN_WALL_STYLES, ...s.wallStyles].map((w) => ({
        key: w.id, name: w.name, note: 'Style for new walls',
        thumb: <StyleSwatch s={w} />,
        on: (t === 'wall' || t === 'room') && s.wallStyle.id === w.id,
        pick: () => use(t === 'wall' ? 'wall' : 'room', { wallStyle: w }),
      }));
    default:
      return [];
  }
}

function Tabs() {
  const tab = useStore((s) => s.catalogTab);
  const set = useStore((s) => s.set);
  return (
    <div className="seg">
      {TABS.map((t) => (
        <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => set({ catalogTab: t.id })}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** Library tab: your postcards. Drag one into the gallery, or click it and then click where it goes. */
function PostcardTab({ q, setQ }: { q: string; setQ: (q: string) => void }) {
  const s = useStore();
  const file = useRef<HTMLInputElement>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const cards = Object.values(s.postcards).filter((c) => !q || [c.title, c.place, c.date, ...c.tags].join(' ').toLowerCase().includes(q.toLowerCase()));
  const used = (id: string) => s.museum!.exhibits.some((e) => e.postcardId === id);
  return (
    <div className="panel catalog">
      <div className="head">
        <Tabs />
        <span className="muted small">Drag a postcard onto a wall, table or case, or click it and then click where it goes.</span>
        <div className="grow" />
        <button onClick={() => { savePreview(); s.set({ screen: 'library', libraryBack: 'build', selected: null }); }}>Open full library</button>
        <button className="primary" onClick={() => file.current?.click()}>Add images</button>
        <input ref={file} type="file" multiple accept="image/png,image/jpeg" hidden onChange={(e) => { uploadCards([...(e.target.files ?? [])]); e.target.value = ''; }} />
        <input type="text" placeholder="Search or tag" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 150 }} />
      </div>
      {cards.length ? (
        <div className="row-tiles cards">
          {cards.map((c) => (
            <div
              key={c.id}
              className={`thumb ${s.placeCardId === c.id ? 'on' : ''}`}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('text/museum-image', c.id);
                e.dataTransfer.effectAllowed = 'copy';
                s.set({ placeCardId: c.id });
              }}
              onClick={() => s.set({ tool: 'postcard', placeCardId: c.id, selected: null })}
              onMouseLeave={() => confirm === c.id && setConfirm(null)}
              title={c.title}
            >
              <img src={s.images[c.frontImageId]?.thumb} draggable={false} />
              {used(c.id) && <span className="used">in use</span>}
              {confirm === c.id ? (
                <button className="x danger" style={{ display: 'block' }} onClick={(e) => { e.stopPropagation(); deletePostcard(c.id); }}>Delete everywhere?</button>
              ) : (
                <button className="x" title="Delete" onClick={(e) => { e.stopPropagation(); setConfirm(c.id); }}>×</button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="dropzone">{q ? 'Nothing found' : 'Drop PNG or JPG postcards here'}</div>
      )}
    </div>
  );
}

/** Bottom panel: everything you can place, with pictures. */
export function Catalog() {
  const tab = useStore((s) => s.catalogTab);
  const [cat, setCat] = useState<(typeof OBJ_CATS)[number]>('All');
  const [q, setQ] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const all = useEntries(tab, cat);
  if (tab === 'postcards') return <PostcardTab q={q} setQ={setQ} />;
  const list = all.filter((e) => !q || `${e.name} ${e.note ?? ''}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="panel catalog">
      <div className="head">
        <Tabs />
        {tab === 'objects' &&
          OBJ_CATS.map((c) => (
            <button key={c} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>
              {c}
            </button>
          ))}
        <div className="grow" />
        <input type="text" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 150 }} />
      </div>
      <div className="row-tiles">
        {list.map((e) => (
          <button key={e.key} className={`tile ${e.on ? 'on' : ''}`} onClick={e.pick} title={e.note}>
            {e.thumb}
            <span>{e.name}</span>
          </button>
        ))}
        {tab === 'objects' && (cat === 'All' || cat === 'My models') && (
          <button className="tile add" onClick={() => file.current?.click()} title="Import your own 3D model (GLB file)">
            <span className="plus">+</span>
            <span>Import GLB</span>
          </button>
        )}
        {!list.length && tab !== 'objects' && <div className="muted small">Nothing found.</div>}
      </div>
      <input
        ref={file}
        type="file"
        accept=".glb,model/gltf-binary"
        hidden
        onChange={(e) => {
          importModels([...(e.target.files ?? [])]).then((m) => m && use('decor', { decorKind: 'model', modelId: m.id }));
          e.target.value = '';
        }}
      />
    </div>
  );
}
