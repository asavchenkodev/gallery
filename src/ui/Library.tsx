import { useEffect, useMemo, useRef, useState } from 'react';
import { db } from '../db';
import { ASSETS, BUILTIN_WALL_STYLES, FINISH_LABELS, OBJECTS } from '../catalog';
import { deletePostcard, deleteWallStyle, saveWallStyle, setBackImage, showExhibit, updatePostcard, uploadCards } from '../library';
import { useStore } from '../store';
import type { MuseumRecord, Postcard, WallFinish, WallStyle } from '../types';
import { AssetThumb, ObjectIcon, ObjectThumb, importModels, StyleSwatch } from './Pickers';
import { deleteModel, updateModel } from '../models';
import { ModelSize } from './BuildUI';
import { ImageEditor } from './ImageEditor';
import { TagInput, useAllTags } from './Tags';

type Use = 'all' | 'hung' | 'free';

type Tab = 'postcards' | 'objects' | 'walls';

/** Your libraries, shared by all museums: postcards, objects and wall styles. */
export function Library() {
  const s = useStore();
  const [tab, setTab] = useState<Tab>('postcards');
  const back = () => s.set({ screen: s.libraryBack === 'build' && s.museum ? 'build' : 'home' });
  return (
    <div className="library">
      <div className="lib-head">
        <button className="ghost" onClick={back}>
          ← Back
        </button>
        <h2>Library</h2>
        <div className="seg lib-tabs">
          {(['postcards', 'objects', 'walls'] as Tab[]).map((t) => (
            <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
              {{ postcards: 'Postcards', objects: 'Objects', walls: 'Wall styles' }[t]}
            </button>
          ))}
        </div>
      </div>
      {tab === 'postcards' && <PostcardsTab />}
      {tab === 'objects' && <ObjectsTab />}
      {tab === 'walls' && <WallsTab />}
    </div>
  );
}

type Credit = { id: string; name: string; author: string; source: string; url: string; license: string };

/** Who made the free models and textures. From public/assets/credits.json. */
function useCredits() {
  const [list, setList] = useState<Record<string, Credit>>({});
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}assets/credits.json`)
      .then((r) => r.json())
      .then((a: Credit[]) => setList(Object.fromEntries(a.map((c) => [c.id, c]))))
      .catch(() => {});
  }, []);
  return list;
}

function CreditLine({ c }: { c?: Credit }) {
  if (!c) return null;
  return (
    <a className="muted small credit" href={c.url} target="_blank" rel="noreferrer">
      {c.author}, {c.source}, {c.license}
    </a>
  );
}

function ObjectsTab() {
  const models = Object.values(useStore((s) => s.models));
  const credits = useCredits();
  const file = useRef<HTMLInputElement>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  return (
    <div className="lib-body">
      <div className="lib-grid">
        {models.map((m) => (
          <div key={m.id} className="lib-card obj">
            {m.thumb ? <img src={m.thumb} className="model-thumb big" /> : <ObjectIcon kind="model" />}
            <input type="text" className="t" value={m.name} onChange={(e) => updateModel(m.id, { name: e.target.value })} />
            <div className="muted small">My model</div>
            <div style={{ width: '100%' }}><ModelSize id={m.id} /></div>
            {confirm === m.id ? (
              <button className="danger small" onClick={() => deleteModel(m.id)}>Delete everywhere?</button>
            ) : (
              <button className="ghost danger small" onClick={() => setConfirm(m.id)}>Delete</button>
            )}
          </div>
        ))}
        {ASSETS.map((a) => (
          <div key={a.id} className="lib-card obj">
            <AssetThumb id={a.id} />
            <div className="t">{a.name}</div>
            <div className="muted small">{a.category} · free model</div>
            <div className="small">{a.note}</div>
            <CreditLine c={credits[a.id]} />
          </div>
        ))}
        {OBJECTS.map((o) => (
          <div key={o.kind} className="lib-card obj">
            <ObjectThumb kind={o.kind} />
            <div className="t">{o.name}</div>
            <div className="muted small">{o.category}</div>
            <div className="small">{o.note}</div>
          </div>
        ))}
      </div>
      <div className="lib-edit">
        <h3>Your own 3D models</h3>
        <p className="muted">Add GLB files, for example from Sketchfab or Blender. They show up under "My models" in the Decor tool.</p>
        <button className="primary" onClick={() => file.current?.click()}>Import 3D model (GLB)</button>
        <input ref={file} type="file" multiple accept=".glb,model/gltf-binary" hidden onChange={(e) => { importModels([...(e.target.files ?? [])]); e.target.value = ''; }} />
        <h3 style={{ marginTop: 24 }}>Free models and textures</h3>
        <p className="muted">The free models and "Real" wall and floor textures come from Poly Haven and ambientCG. They are CC0, so you can use them for anything. Click the author line on a card to see the source.</p>
        <h3 style={{ marginTop: 24 }}>How to use</h3>
        <p className="muted">In Build mode pick the Decor tool (key 7), choose an object, then click the floor. Tables, stands and glass cases can hold postcards and text.</p>
      </div>
    </div>
  );
}

function WallsTab() {
  const own = useStore((s) => s.wallStyles);
  const [draft, setDraft] = useState<Omit<WallStyle, 'id'>>({ name: 'My wall', color: '#e9e2d6', finish: 'plaster', thickness: 0.2 });
  const card = (st: WallStyle) => (
    <div key={st.id} className="lib-card obj">
      <StyleSwatch s={st} />
      <div className="t">{st.name}</div>
      <div className="muted small">
        {FINISH_LABELS[st.finish]} · {Math.round(st.thickness * 100)} cm
      </div>
      {!st.builtIn && (
        <button className="ghost danger small" onClick={() => deleteWallStyle(st.id)}>
          Delete
        </button>
      )}
    </div>
  );
  return (
    <div className="lib-body">
      <div className="lib-grid">
        {own.map(card)}
        {BUILTIN_WALL_STYLES.map(card)}
      </div>
      <div className="lib-edit">
        <h3>New wall style</h3>
        <label>Name</label>
        <input type="text" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        <label>Surface</label>
        <select value={draft.finish} onChange={(e) => setDraft({ ...draft, finish: e.target.value as WallFinish })}>
          {(Object.keys(FINISH_LABELS) as WallFinish[]).map((f) => (
            <option key={f} value={f}>{FINISH_LABELS[f]}</option>
          ))}
        </select>
        <label>Color</label>
        <div className="row">
          <input type="color" value={draft.color} onChange={(e) => setDraft({ ...draft, color: e.target.value })} style={{ flex: 'none' }} />
          <StyleSwatch s={draft} />
        </div>
        <label>Thickness: {Math.round(draft.thickness * 100)} cm</label>
        <input type="range" min={0.1} max={0.6} step={0.05} value={draft.thickness} onChange={(e) => setDraft({ ...draft, thickness: Number(e.target.value) })} />
        <div className="btns" style={{ marginTop: 14 }}>
          <button className="primary" onClick={() => saveWallStyle(draft)}>Add to my styles</button>
        </div>
        <p className="muted small">Your styles show up in the Wall and Room tools and in the wall settings.</p>
      </div>
    </div>
  );
}

function PostcardsTab() {
  const s = useStore();
  const [museums, setMuseums] = useState<MuseumRecord[]>([]);
  const [q, setQ] = useState('');
  const [use, setUse] = useState<Use>('all');
  const [museumId, setMuseumId] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [selId, setSelId] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const allTags = useAllTags();

  useEffect(() => {
    db.museums.toArray().then(setMuseums);
  }, []);

  // The open museum in memory is newer than the saved copy.
  const plans = useMemo(() => museums.map((r) => (s.museum && r.id === s.museum.id ? { ...r, plan: s.museum } : r)), [museums, s.museum]);

  /** postcard id -> museums where it hangs */
  const where = useMemo(() => {
    const map: Record<string, { museum: MuseumRecord; exhibitId: string }[]> = {};
    for (const r of plans) for (const e of r.plan.exhibits) (map[e.postcardId] ??= []).push({ museum: r, exhibitId: e.id });
    return map;
  }, [plans]);

  const cards = Object.values(s.postcards).filter((c) => {
    const text = [c.title, c.place, c.from, c.country, c.date, c.note, ...c.tags].join(' ').toLowerCase();
    if (q && !q.toLowerCase().split(/\s+/).every((w) => text.includes(w))) return false;
    const w = where[c.id] ?? [];
    if (use === 'hung' && !w.length) return false;
    if (use === 'free' && w.length) return false;
    if (museumId && !w.some((x) => x.museum.id === museumId)) return false;
    if (tags.length && !tags.every((t) => c.tags.includes(t))) return false;
    return true;
  });

  const sel = selId ? s.postcards[selId] : undefined;

  return (
    <>
      <div className="lib-filters">
        <input type="text" placeholder="Search title, place, note or tag" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 300 }} />
        <div className="seg">
          {(['all', 'hung', 'free'] as Use[]).map((u) => (
            <button key={u} className={use === u ? 'on' : ''} onClick={() => setUse(u)}>
              {{ all: 'All', hung: 'Hung', free: 'Not hung' }[u]}
            </button>
          ))}
        </div>
        <select value={museumId} onChange={(e) => setMuseumId(e.target.value)} style={{ maxWidth: 200 }}>
          <option value="">All galleries</option>
          {museums.map((m) => (
            <option key={m.id} value={m.id}>{m.name}</option>
          ))}
        </select>
        <span className="muted small">{Object.keys(s.postcards).length} postcards</span>
        <div style={{ flex: 1 }} />
        <button className="primary" onClick={() => file.current?.click()}>
          Add images
        </button>
        <input ref={file} type="file" multiple accept="image/png,image/jpeg" hidden onChange={(e) => { uploadCards([...(e.target.files ?? [])]); e.target.value = ''; }} />
        {allTags.map((t) => (
          <button key={t} className={`chip ${tags.includes(t) ? 'on' : ''}`} onClick={() => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])}>
            {t}
          </button>
        ))}
      </div>

      <div className="lib-body">
        <div className="lib-grid">
          {cards.map((c) => (
            <div key={c.id} className={`lib-card ${selId === c.id ? 'on' : ''}`} onClick={() => setSelId(c.id)}>
              <div className="pic" style={{ backgroundImage: `url(${s.images[c.frontImageId]?.thumb})` }} />
              <div className="t">{c.title || 'Untitled'}</div>
              <div className="muted small">
                {[c.date, c.place, c.country, where[c.id]?.length ? 'in a gallery' : ''].filter(Boolean).join(' · ') || ' '}
              </div>
            </div>
          ))}
          {!cards.length && <div className="empty">No postcards match. Try another search or filter.</div>}
        </div>
        {sel && <CardEditor key={sel.id} c={sel} where={where[sel.id] ?? []} onDeleted={() => setSelId(null)} />}
      </div>
    </>
  );
}

function CardEditor({ c, where, onDeleted }: { c: Postcard; where: { museum: MuseumRecord; exhibitId: string }[]; onDeleted: () => void }) {
  const images = useStore((s) => s.images);
  const [edit, setEdit] = useState<string | null>(null);
  const [showBack, setShowBack] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const backFile = useRef<HTMLInputElement>(null);
  const set = (p: Partial<Postcard>) => updatePostcard(c.id, p);
  const shown = showBack && c.backImageId ? images[c.backImageId] : images[c.frontImageId];
  const counts = new Map<string, { name: string; first: string; n: number }>();
  for (const w of where) {
    const x = counts.get(w.museum.id);
    counts.set(w.museum.id, { name: w.museum.name, first: x?.first ?? w.exhibitId, n: (x?.n ?? 0) + 1 });
  }

  return (
    <div className="lib-edit">
      <img className="big" src={shown?.full} />
      <div className="row" style={{ marginTop: 8 }}>
        {c.backImageId && (
          <button onClick={() => setShowBack(!showBack)}>{showBack ? 'Show front' : 'Show back'}</button>
        )}
        <button onClick={() => setEdit(showBack && c.backImageId ? c.backImageId : c.frontImageId)}>Rotate and crop</button>
      </div>

      <label>Title</label>
      <input type="text" value={c.title} onChange={(e) => set({ title: e.target.value })} />
      <div className="row">
        <div>
          <label>Date</label>
          <input type="text" value={c.date ?? ''} onChange={(e) => set({ date: e.target.value })} />
        </div>
        <div>
          <label>Place</label>
          <input type="text" value={c.place ?? ''} onChange={(e) => set({ place: e.target.value })} />
        </div>
      </div>
      <div className="row">
        <div>
          <label>From</label>
          <input type="text" placeholder="Who sent it" value={c.from ?? ''} onChange={(e) => set({ from: e.target.value })} />
        </div>
        <div>
          <label>Country</label>
          <input type="text" value={c.country ?? ''} onChange={(e) => set({ country: e.target.value })} />
        </div>
      </div>
      <label>Note</label>
      <textarea value={c.note ?? ''} onChange={(e) => set({ note: e.target.value })} />
      <label>Tags</label>
      <TagInput tags={c.tags} onChange={(tags) => set({ tags })} />

      <label>Back side</label>
      <div className="row">
        <button onClick={() => backFile.current?.click()}>{c.backImageId ? 'Change back side' : 'Add back side'}</button>
        {c.backImageId && <button className="ghost" onClick={() => { setShowBack(false); setBackImage(c.id, null); }}>Remove</button>}
      </div>
      <input ref={backFile} type="file" accept="image/png,image/jpeg" hidden onChange={(e) => { setBackImage(c.id, e.target.files?.[0] ?? null); e.target.value = ''; }} />

      <label>Where it hangs</label>
      {counts.size ? (
        [...counts.entries()].map(([mid, x]) => (
          <div key={mid} className="row where">
            <span>
              {x.name} {x.n > 1 && <span className="muted">({x.n}×)</span>}
            </span>
            <button onClick={() => showExhibit(mid, x.first)}>Show</button>
          </div>
        ))
      ) : (
        <div className="muted small">Not hung yet. Open a gallery and drag it onto a wall or table.</div>
      )}

      <div className="btns" style={{ marginTop: 16 }}>
        {confirm ? (
          <button className="danger" onClick={() => { deletePostcard(c.id); onDeleted(); }}>
            Yes, delete everywhere
          </button>
        ) : (
          <button className="danger" onClick={() => setConfirm(true)}>
            Delete postcard
          </button>
        )}
      </div>
      {edit && <ImageEditor imageId={edit} onDone={() => setEdit(null)} />}
    </div>
  );
}
