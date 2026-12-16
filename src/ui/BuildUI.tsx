import { useRef, useState } from 'react';
import { clampOpening, onWall, OPENING_DEFAULTS, wallLength } from '../geometry';
import { db } from '../db';
import { ASSET_BY_ID, FINISH_LABELS, OBJECT_NAMES, SIGN_COLORS, SIGN_DEFAULTS } from '../catalog';
import { deletePostcard, exportMuseum, saveWallStyle, setBackImage, styleProps, updatePostcard, uploadCards } from '../library';
import { WallStylePicker } from './Pickers';
import { Catalog } from './Catalog';
import { levelLinks, lv, MAX_LEVELS, stairProblems, STAIR_KINDS } from '../levels';
import { updateModel } from '../models';
import { deleteSelected, rotateSelected } from '../scene/BuildControls';
import { FLOOR_LABELS } from '../scene/textures';
import { useStore } from '../store';
import { HOSTS } from '../placement';
import type { Decor, SignArrow, Stair, StairKind, Exhibit, FloorMaterial, HostPlacement, Museum, OpeningKind, Plaque, Postcard, Tool, Wall, WallFinish, WallPlacement, WallStyle } from '../types';

import { Icon } from './icons';
import { SpotProps } from './SpotProps';
import { ViewControls } from './ViewControls';
import { TagInput } from './Tags';

const MODES: { id: Tool; label: string; tip: string }[] = [
  { id: 'select', label: 'Select', tip: 'Select, move and change things (1)' },
  { id: 'delete', label: 'Delete', tip: 'Click things to delete them (2)' },
  { id: 'copy', label: 'Copy', tip: 'Click a thing to place more of it (3)' },
];
const DRAW: { id: Tool; label: string; tip: string }[] = [
  { id: 'wall', label: 'Wall', tip: 'Drag a line to draw a wall (4)' },
  { id: 'room', label: 'Room', tip: 'Drag a box to make a room (5)' },
];

const HINTS: Partial<Record<Tool, string>> = {
  select: 'Click to select · drag to move · right-drag or WASD to pan · Q/E to turn · wheel to zoom',
  delete: 'Click a thing to delete it · Ctrl+Z to undo · Esc to stop',
  copy: 'Click a thing to copy it, then click where the copy goes',
  wall: 'Drag a line to draw a wall · pick a style in Walls below',
  room: 'Drag a box to make a room with four walls · pick a style in Walls below',
  opening: 'Click on a wall to place it · Esc to stop',
  skylight: 'Click to place a skylight. You see it in Visit mode.',
  floor: 'Drag to paint floor tiles',
  decor: 'Click to place · select it and press R to turn · tables, stands and cases hold postcards',
  plaque: 'Click on a wall, table or stand to add text',
  postcard: 'Click on a wall to hang the postcard · Esc to cancel',
  stairs: 'Click to place stairs. They go up to the next floor. R turns them.',
};

export function BuildUI() {
  const [fileOver, setFileOver] = useState(false);
  const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes('Files');
  return (
    <div
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setFileOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setFileOver(false);
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setFileOver(false);
        uploadCards([...e.dataTransfer.files].filter((f) => /^image\/(png|jpe?g)$/.test(f.type)));
      }}
      style={{ position: 'absolute', inset: 0, pointerEvents: fileOver ? 'auto' : 'none' }}
    >
      <div style={{ pointerEvents: 'auto' }}>
        <Tools />
        <Collection />
        <Props />
        <Catalog />
        <Hint />
      </div>
      {fileOver && <div className="drop-cover">Drop PNG or JPG files to add them to your collection</div>}
    </div>
  );
}

export function TopBar() {
  const m = useStore((s) => s.museum)!;
  const s = useStore();
  const goHome = async () => {
    await savePreview();
    useStore.setState({ screen: 'home', museum: null, selected: null });
  };
  return (
    <div className="panel topbar">
      <button className="ghost icon-btn" data-tip="All galleries" onClick={goHome}>
        <Icon name="home" />
      </button>
      <input className="name" type="text" value={m.name} onChange={(e) => s.change((d) => void (d.name = e.target.value), false)} />
      <div className="seg">
        <button className={s.screen === 'build' ? 'on' : ''} onClick={() => s.set({ screen: 'build' })}>
          Build
        </button>
        <button className={s.screen === 'visit' ? 'on' : ''} onClick={() => s.set({ screen: 'visit', selected: null })}>
          Visit
        </button>
      </div>
      <div className="seg">
        {(['day', 'evening'] as const).map((k) => (
          <button key={k} className={m.settings.lightMood === k ? 'on' : ''} onClick={() => s.change((d) => void (d.settings.lightMood = k))}>
            {k === 'day' ? 'Day' : 'Evening'}
          </button>
        ))}
      </div>
      <div className="grow" />
      {s.screen === 'build' && (
        <>
          <div className="seg" title="Wall view">
            {(['full', 'cut', 'low'] as const).map((v) => (
              <button key={v} className={s.wallView === v ? 'on' : ''} onClick={() => s.set({ wallView: v })}>
                {v === 'full' ? 'Walls up' : v === 'cut' ? 'Cut' : 'Low'}
              </button>
            ))}
          </div>
          <ViewControls />
          <button className="ghost icon-btn" data-tip="Undo (Ctrl+Z)" disabled={!s.past.length} onClick={s.undo}>
            <Icon name="undo" />
          </button>
          <button className="ghost icon-btn" data-tip="Redo (Ctrl+Shift+Z)" disabled={!s.future.length} onClick={s.redo}>
            <Icon name="redo" />
          </button>
        </>
      )}
      <span className="saved">{s.saveState === 'saved' ? 'Saved' : 'Saving…'}</span>
      <button onClick={() => { savePreview(); s.set({ screen: 'library', libraryBack: 'build', selected: null }); }} title="All your postcards">
        Library
      </button>
      <button onClick={() => exportMuseum(m.id)} title="Download a backup file with all images">
        Export
      </button>
    </div>
  );
}

/** Small picture of the museum for the Home screen. */
export async function savePreview() {
  const m = useStore.getState().museum;
  const c = document.querySelector('canvas');
  if (!m || !c) return;
  const small = document.createElement('canvas');
  small.width = 480;
  small.height = 270;
  const g = small.getContext('2d')!;
  const k = Math.max(480 / c.width, 270 / c.height);
  g.drawImage(c, (480 - c.width * k) / 2, (270 - c.height * k) / 2, c.width * k, c.height * k);
  await db.museums.update(m.id, { preview: small.toDataURL('image/jpeg', 0.75) });
}

function Tools() {
  const tool = useStore((s) => s.tool);
  const setTool = useStore((s) => s.setTool);
  const open = useStore((s) => s.cardsOpen);
  const set = useStore((s) => s.set);
  const btn = (t: (typeof MODES)[number]) => (
    <button key={t.id} className={`tool ${tool === t.id ? 'on' : ''}`} data-tip={t.tip} onClick={() => setTool(t.id)}>
      <Icon name={t.id} />
      {t.label}
    </button>
  );
  return (
    <div className="panel tools">
      {MODES.map(btn)}
      <div className="sep" />
      {DRAW.map(btn)}
      <div className="sep" />
      <button className={`tool ${open ? 'on' : ''}`} data-tip="Your postcards (P)" onClick={() => set({ cardsOpen: !open })}>
        <Icon name="cards" />
        Cards
      </button>
      <div className="sep" />
      <Floors />
    </div>
  );
}

/** Floor up and down, like in building games. Shows a warning when stairs do not connect. */
function Floors() {
  const level = useStore((s) => s.level);
  const m = useStore((s) => s.museum)!;
  const set = useStore((s) => s.set);
  const go = (l: number) => set({ level: l, selected: null, hover: null });
  const link = levelLinks(m).find((x) => x.level === level);
  return (
    <div className="floors">
      <button className="ghost icon-btn" data-tip="Floor up (Page Up)" disabled={level >= MAX_LEVELS - 1} onClick={() => go(level + 1)}>▲</button>
      <div className={`floor-label ${link && !link.ok ? 'bad' : ''}`} data-tip={link ? (link.ok ? 'Stairs connect this floor' : link.reason!) : 'Ground floor'}>
        Floor {level + 1}
      </div>
      <button className="ghost icon-btn" data-tip="Floor down (Page Down)" disabled={level <= 0} onClick={() => go(level - 1)}>▼</button>
    </div>
  );
}

function Hint() {
  const tool = useStore((s) => s.tool);
  const level = useStore((s) => s.level);
  const m = useStore((s) => s.museum)!;
  const empty = !m.walls.length;
  const link = levelLinks(m).find((x) => x.level === level);
  const upEmpty = level > 0 && !m.walls.some((w) => lv(w) === level);
  const text =
    empty && tool === 'select'
      ? 'Pick the Room tool and drag a box to start your gallery'
      : upEmpty && tool === 'select'
        ? `Floor ${level + 1}: draw rooms here. The floor is made under the walls. Add stairs on the floor below.`
        : HINTS[tool];
  return (
    <>
      {link && !link.ok && tool === 'select' && <div className="panel hintbar warn" style={{ bottom: text ? 232 : 196 }}>⚠ {link.reason}</div>}
      {text && <div className="panel hintbar">{text}</div>}
    </>
  );
}

// ---------- Properties of the selected thing ----------

function Num({ label, value, onChange, min, max, step = 0.1 }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number }) {
  return (
    <>
      <label>
        {label}: {value.toFixed(2)} m
      </label>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </>
  );
}

function Props() {
  const s = useStore();
  const m = s.museum!;
  const sel = s.selected;
  // Sliders change live; one history step when you start.
  const live = useRef(false);
  const edit = (fn: Parameters<typeof s.change>[0]) => {
    if (!live.current) {
      s.beginGesture();
      live.current = true;
      setTimeout(() => (live.current = false), 600);
    }
    s.change(fn, false);
  };

  const actions = (
    <div className="btns">
      {sel?.type === 'decor' && <button onClick={rotateSelected}>Turn (R)</button>}
      <button className="danger" onClick={deleteSelected}>
        Delete
      </button>
    </div>
  );

  if (sel?.type === 'wall') {
    const w = m.walls.find((w) => w.id === sel.id);
    if (!w) return null;
    return (
      <div className="panel props">
        <WallProps w={w} edit={edit} />
        {actions}
      </div>
    );
  }

  if (sel?.type === 'opening') {
    const o = m.openings.find((o) => o.id === sel.id);
    const w = o && m.walls.find((w) => w.id === o.wallId);
    if (!o || !w) return null;
    const set = (p: Partial<typeof o>) => edit((d) => {
      const i = d.openings.findIndex((x) => x.id === o.id);
      d.openings[i] = clampOpening({ ...d.openings[i], ...p }, w);
    });
    return (
      <div className="panel props">
        <h3>Opening</h3>
        <label>Type</label>
        <select value={o.kind} onChange={(e) => {
          const kind = e.target.value as OpeningKind;
          s.change((d) => {
            const i = d.openings.findIndex((x) => x.id === o.id);
            d.openings[i] = clampOpening({ ...d.openings[i], kind, ...OPENING_DEFAULTS[kind] }, w);
          });
        }}>
          <option value="door">Door</option>
          <option value="window">Window</option>
          <option value="arch">Open arch</option>
          <option value="round-arch">Round arch</option>
        </select>
        <Num label="Width" value={o.width} min={0.6} max={4} onChange={(v) => set({ width: v })} />
        <Num label="Height" value={o.height} min={0.6} max={m.settings.wallHeight - 0.2 - o.sill} onChange={(v) => set({ height: v })} />
        {o.kind === 'window' && <Num label="From floor" value={o.sill} min={0.2} max={2} onChange={(v) => set({ sill: v })} />}
        {actions}
      </div>
    );
  }

  if (sel?.type === 'stair') {
    const st = m.stairs?.find((x) => x.id === sel.id);
    if (!st) return null;
    const problems = stairProblems(st, m);
    const set = (p: Partial<Stair>) => edit((d) => void Object.assign(d.stairs!.find((x) => x.id === st.id)!, p));
    return (
      <div className="panel props">
        <h3>Stairs</h3>
        <div className="muted small">From floor {st.level + 1} up to floor {st.level + 2}. Drag to move.</div>
        <label>Type</label>
        <select value={st.kind} onChange={(e) => s.change((d) => void (d.stairs!.find((x) => x.id === st.id)!.kind = e.target.value as StairKind))}>
          {STAIR_KINDS.map((k) => (
            <option key={k.kind} value={k.kind}>{k.name}</option>
          ))}
        </select>
        <Num label="Width" value={st.width} min={0.8} max={2} step={0.1} onChange={(v) => set({ width: v })} />
        <div className={`check-box ${problems.length ? 'bad' : 'ok'}`}>
          {problems.length ? problems.map((p) => <div key={p}>⚠ {p}</div>) : <div>✓ Connects both floors. You can walk up.</div>}
        </div>
        <div className="btns">
          <button onClick={rotateSelected}>Turn (R)</button>
          <button className="danger" onClick={deleteSelected}>Delete</button>
        </div>
      </div>
    );
  }

  if (sel?.type === 'skylight') {
    const k = m.skylights.find((x) => x.id === sel.id);
    if (!k) return null;
    const set = (p: Partial<typeof k>) => edit((d) => void Object.assign(d.skylights.find((x) => x.id === k.id)!, p));
    return (
      <div className="panel props">
        <h3>Skylight</h3>
        <label>Shape</label>
        <div className="seg">
          <button className={k.kind === 'grid' ? 'on' : ''} onClick={() => set({ kind: 'grid' })}>Grid</button>
          <button className={k.kind === 'round' ? 'on' : ''} onClick={() => set({ kind: 'round' })}>Round</button>
        </div>
        <Num label={k.kind === 'round' ? 'Size' : 'Width'} value={k.width} min={1} max={10} step={0.5} onChange={(v) => set({ width: v })} />
        {k.kind === 'grid' && <Num label="Depth" value={k.depth} min={1} max={10} step={0.5} onChange={(v) => set({ depth: v })} />}
        {actions}
      </div>
    );
  }

  if (sel?.type === 'exhibit') {
    const e = m.exhibits.find((x) => x.id === sel.id);
    if (!e) return null;
    return (
      <div className="panel props">
        <ExhibitProps e={e} edit={edit} />
        {actions}
      </div>
    );
  }

  if (sel?.type === 'plaque') {
    const p = m.plaques.find((x) => x.id === sel.id);
    if (!p) return null;
    const set = (q: Partial<Plaque>) => edit((d) => void Object.assign(d.plaques.find((x) => x.id === p.id)!, q));
    return (
      <div className="panel props">
        <h3>Text</h3>
        <label>Text</label>
        <textarea value={p.text} onChange={(e) => set({ text: e.target.value })} />
        <label>Style</label>
        <div className="seg">
          <button className={p.style === 'label' ? 'on' : ''} onClick={() => set({ style: 'label' })}>Plate</button>
          <button className={p.style === 'title' ? 'on' : ''} onClick={() => set({ style: 'title' })}>Title letters</button>
        </div>
        <label>{p.style === 'label' ? 'Plate color' : 'Letter color'}</label>
        <div className="row">
          {(p.style === 'label' ? ['#f4f1ea', '#e8ddcf', '#2f3133', '#7a5a44', '#b8574f'] : ['#3a3632', '#7a5a44', '#b8574f', '#4f6d7a', '#f4f1ea']).map((c) => (
            <button key={c} style={{ background: c, height: 22, padding: 0, outline: p.color === c ? '2px solid var(--accent)' : 'none' }} onClick={() => set({ color: c })} />
          ))}
          <input type="color" value={p.color} onChange={(e) => set({ color: e.target.value })} style={{ flex: 'none' }} />
        </div>
        <Num label="Width" value={p.width} min={0.15} max={3} step={0.05} onChange={(v) => set({ width: v })} />
        {p.placement.kind === 'wall' && (
          <Num label="Height of center" value={p.placement.height} min={0.3} max={m.settings.wallHeight - 0.2} step={0.05}
            onChange={(v) => set({ placement: { ...(p.placement as WallPlacement), height: v } })} />
        )}
        {actions}
      </div>
    );
  }

  if (sel?.type === 'decor') {
    const d = m.decor.find((x) => x.id === sel.id);
    if (!d) return null;
    return (
      <div className="panel props">
        <h3>{d.modelId ? s.models[d.modelId]?.name ?? 'Model' : d.assetId ? ASSET_BY_ID[d.assetId]?.name ?? 'Object' : OBJECT_NAMES[d.kind]}</h3>
        <div className="muted small">
          {d.kind in HOSTS ? 'Drag postcards or text onto it. They move with it.' : d.kind === 'sign' || d.kind === 'arrow-sign' ? 'Drag to move. R turns it.' : 'Drag to move. Put the cat on a bench for a nap.'}
        </div>
        {d.modelId && s.models[d.modelId] && <ModelSize id={d.modelId} />}
        {(d.kind === 'sign' || d.kind === 'arrow-sign') && <SignProps d={d} edit={edit} />}
        {actions}
      </div>
    );
  }

  if (sel?.type === 'spawn') {
    return (
      <div className="panel props">
        <h3>Visit start</h3>
        <div className="muted small">Visit mode starts here and looks the way the arrow points. Drag to move it. R turns it.</div>
        <div className="btns">
          <button onClick={() => s.change((d) => void (d.spawn.angle += Math.PI / 4))}>Turn</button>
        </div>
      </div>
    );
  }

  // Nothing selected: museum settings
  return (
    <div className="panel props">
      <h3>Gallery</h3>
      <label>Main floor</label>
      <select value={m.settings.floor} onChange={(e) => s.change((d) => void (d.settings.floor = e.target.value as FloorMaterial))}>
        {(Object.keys(FLOOR_LABELS) as FloorMaterial[]).map((k) => (
          <option key={k} value={k}>{FLOOR_LABELS[k]}</option>
        ))}
      </select>
      <Num label="Wall height" value={m.settings.wallHeight} min={2.8} max={5} step={0.1} onChange={(v) => edit((d) => void (d.settings.wallHeight = v))} />
      <SpotProps />
      <div className="muted small" style={{ marginTop: 14 }}>
        Click something to change it. Visit mode starts at the green marker. Drag it to move it, R to turn it.
      </div>
    </div>
  );
}

function ExhibitProps({ e, edit }: { e: Exhibit; edit: (fn: (m: Museum) => void) => void }) {
  const s = useStore();
  const back = useRef<HTMLInputElement>(null);
  const card = s.postcards[e.postcardId];
  const pl = onWall(e);
  if (!card) return null;
  const setCard = (p: Partial<Postcard>) => updatePostcard(card.id, p);
  const set = (p: Partial<Exhibit>) => edit((d) => void Object.assign(d.exhibits.find((x) => x.id === e.id)!, p));
  const backInfo = card.backImageId ? s.images[card.backImageId] : undefined;
  return (
    <>
      <h3>Postcard</h3>
      <div className="muted small">Text changes this postcard in every gallery.</div>
      <label>Title</label>
      <input type="text" value={card.title} onChange={(ev) => setCard({ title: ev.target.value })} />
      <div className="row">
        <div>
          <label>Date</label>
          <input type="text" value={card.date ?? ''} onChange={(ev) => setCard({ date: ev.target.value })} />
        </div>
        <div>
          <label>Place</label>
          <input type="text" value={card.place ?? ''} onChange={(ev) => setCard({ place: ev.target.value })} />
        </div>
      </div>
      <label>Note</label>
      <textarea value={card.note ?? ''} onChange={(ev) => setCard({ note: ev.target.value })} />
      <label>Tags</label>
      <TagInput tags={card.tags} onChange={(tags) => setCard({ tags })} />
      <label>Frame</label>
      <select value={e.frame} onChange={(ev) => set({ frame: ev.target.value as Exhibit['frame'] })}>
        <option value="black">Black</option>
        <option value="white">White</option>
        <option value="oak">Oak</option>
        <option value="none">No frame</option>
      </select>
      <label className="check">
        <input type="checkbox" checked={e.mat} onChange={(ev) => set({ mat: ev.target.checked })} /> White mat around the picture
      </label>
      <Num label="Width" value={e.width} min={0.3} max={2.5} step={0.05} onChange={(v) => set({ width: v })} />
      {pl && (
        <label className="check">
          <input type="checkbox" checked={e.light !== false} onChange={(ev) => set({ light: ev.target.checked })} /> Spotlight on this postcard
        </label>
      )}
      {e.placement.kind !== 'wall' && (
        <div className="btns">
          <button onClick={() => set({ placement: { ...(e.placement as HostPlacement), angle: (e.placement as HostPlacement).angle + Math.PI / 2 } })}>Turn on table</button>
        </div>
      )}
      {pl && (
        <Num label="Height of center" value={pl.height} min={0.6} max={s.museum!.settings.wallHeight - 0.5} step={0.05}
          onChange={(v) => set({ placement: { ...pl, height: v } })} />
      )}
      <label>Back side (optional)</label>
      <div className="row">
        {backInfo && <img src={backInfo.thumb} style={{ height: 40, flex: 'none', borderRadius: 4 }} />}
        <button onClick={() => back.current?.click()}>{backInfo ? 'Change' : 'Add back side'}</button>
        {backInfo && <button className="ghost" onClick={() => setBackImage(card.id, null)}>Remove</button>}
      </div>
      <input ref={back} type="file" accept="image/png,image/jpeg" hidden onChange={(ev) => { setBackImage(card.id, ev.target.files?.[0] ?? null); ev.target.value = ''; }} />
    </>
  );
}

// ---------- Postcard library (left) ----------

function Collection() {
  const s = useStore();
  const file = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [confirm, setConfirm] = useState<string | null>(null);
  if (!s.cardsOpen) return null;
  const cards = Object.values(s.postcards).filter((c) => !q || [c.title, c.place, c.date, ...c.tags].join(' ').toLowerCase().includes(q.toLowerCase()));
  const used = (id: string) => s.museum!.exhibits.some((e) => e.postcardId === id);
  return (
    <div className="panel cards-panel">
      <div className="head">
        <b>Postcards</b>
        <div className="grow" />
        <button className="ghost icon-btn" data-tip-left="Open the full library" onClick={() => { savePreview(); s.set({ screen: 'library', libraryBack: 'build', selected: null }); }}>
          ↗
        </button>
      </div>
      <input type="text" placeholder="Search or tag" value={q} onChange={(e) => setQ(e.target.value)} />
      <button className="primary" onClick={() => file.current?.click()}>Add images</button>
      <input ref={file} type="file" multiple accept="image/png,image/jpeg" hidden onChange={(e) => { uploadCards([...(e.target.files ?? [])]); e.target.value = ''; }} />
      <div className="muted small">Drag one onto a wall, table or case. Or click it, then click where it goes.</div>
      {cards.length ? (
        <div className="thumbs">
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

function WallProps({ w, edit }: { w: Wall; edit: (fn: (m: Museum) => void) => void }) {
  const s = useStore();
  const [name, setName] = useState<string | null>(null);
  const setWall = (p: Partial<Wall>) => edit((d) => void Object.assign(d.walls.find((x) => x.id === w.id)!, p));
  const apply = (st: WallStyle) => s.change((d) => void Object.assign(d.walls.find((x) => x.id === w.id)!, styleProps(st)));
  const finish = w.finish ?? 'plaster';
  return (
    <>
      <h3>Wall</h3>
      <div className="muted small">{wallLength(w).toFixed(1)} m long · drag the blue dots to change it</div>
      <label>Style</label>
      <WallStylePicker onPick={apply} />
      <label>Surface</label>
      <select value={finish} onChange={(e) => setWall({ finish: e.target.value as WallFinish })}>
        {(Object.keys(FINISH_LABELS) as WallFinish[]).map((f) => (
          <option key={f} value={f}>{FINISH_LABELS[f]}</option>
        ))}
      </select>
      <label>Colors (one per side)</label>
      <div className="row">
        <input type="color" value={w.colorLeft} onChange={(e) => setWall({ colorLeft: e.target.value })} />
        <input type="color" value={w.colorRight} onChange={(e) => setWall({ colorRight: e.target.value })} />
      </div>
      <Num label="Thickness" value={w.thickness} min={0.1} max={0.6} step={0.05} onChange={(v) => setWall({ thickness: v })} />
      {name === null ? (
        <button style={{ marginTop: 12 }} onClick={() => setName('My wall')}>Save as my style</button>
      ) : (
        <div className="row" style={{ marginTop: 12 }}>
          <input type="text" value={name} autoFocus onChange={(e) => setName(e.target.value)} />
          <button
            className="primary"
            style={{ flex: 'none' }}
            onClick={async () => {
              const st = await saveWallStyle({ name: name || 'My wall', color: w.colorLeft, finish, thickness: w.thickness });
              s.set({ wallStyle: st });
              setName(null);
            }}
          >
            Save
          </button>
        </div>
      )}
    </>
  );
}

/** Size of your own model: the longest side in meters. Changes it in every museum. */
export function ModelSize({ id }: { id: string }) {
  const m = useStore((s) => s.models[id]);
  if (!m) return null;
  const longest = Math.max(m.size.x, m.size.y, m.size.z) || 1;
  return (
    <>
      <label>Size (longest side): {(longest * m.scale).toFixed(2)} m</label>
      <input type="range" min={0.1} max={6} step={0.05} value={longest * m.scale} onChange={(e) => updateModel(id, { scale: Number(e.target.value) / longest })} />
    </>
  );
}

/** Text, arrow and color of a sign. */
function SignProps({ d, edit }: { d: Decor; edit: (fn: (m: Museum) => void) => void }) {
  const def = SIGN_DEFAULTS[d.kind as 'sign'];
  const set = (p: Partial<Decor>) => edit((m) => void Object.assign(m.decor.find((x) => x.id === d.id)!, p));
  const arrows: [SignArrow, string][] = d.kind === 'sign' ? [['none', 'None'], ['left', '←'], ['up', '↑'], ['right', '→']] : [['left', '←'], ['right', '→']];
  const color = d.color ?? def.color;
  return (
    <>
      <label>Text (up to 3 lines)</label>
      <textarea value={d.text ?? def.text} onChange={(e) => set({ text: e.target.value.split('\n').slice(0, 3).join('\n') })} />
      <label>Arrow</label>
      <div className="seg">
        {arrows.map(([a, l]) => (
          <button key={a} className={(d.arrow ?? def.arrow) === a ? 'on' : ''} onClick={() => set({ arrow: a })}>{l}</button>
        ))}
      </div>
      <label>Color</label>
      <div className="row">
        {SIGN_COLORS.map((c) => (
          <button key={c} style={{ background: c, height: 22, padding: 0, outline: color === c ? '2px solid var(--accent)' : 'none' }} onClick={() => set({ color: c })} />
        ))}
        <input type="color" value={color} onChange={(e) => set({ color: e.target.value })} style={{ flex: 'none' }} />
      </div>
    </>
  );
}
