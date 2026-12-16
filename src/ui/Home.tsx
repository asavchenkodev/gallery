import { useEffect, useRef, useState } from 'react';
import { db } from '../db';
import { createMuseum, deleteMuseum, exportMuseum, importMuseum, loadLibrary, openMuseum } from '../library';
import { useStore } from '../store';
import type { MuseumRecord } from '../types';

export function Home() {
  const [list, setList] = useState<MuseumRecord[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const load = () => db.museums.orderBy('updatedAt').reverse().toArray().then(setList);
  useEffect(() => {
    load();
  }, []);

  const create = async (starter: boolean) => {
    setBusy(true);
    const id = await createMuseum(starter);
    await openMuseum(id);
  };

  const onImport = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      await importMuseum(f);
      await load();
    } catch (e) {
      alert((e as Error).message || 'Could not import this file.');
    }
    setBusy(false);
  };

  return (
    <div className="home">
      <h1>My galleries</h1>
      <div className="muted">Build a gallery, hang your postcards, then walk inside.</div>
      <div className="actions">
        <button className="primary" disabled={busy} onClick={() => create(true)}>
          New starter gallery
        </button>
        <button disabled={busy} onClick={() => create(false)}>
          New empty gallery
        </button>
        <button disabled={busy} onClick={() => file.current?.click()}>
          Import file
        </button>
        <button
          onClick={async () => {
            await loadLibrary();
            useStore.setState({ screen: 'library', libraryBack: 'home' });
          }}
        >
          Library
        </button>
        <input ref={file} type="file" accept=".zip" hidden onChange={(e) => onImport(e.target.files?.[0])} />
      </div>
      {list && !list.length && <div className="empty">No galleries yet. Start with the starter gallery, it has a few sample postcards.</div>}
      <div className="cards">
        {list?.map((m) => (
          <div className="card" key={m.id}>
            <div className="pic" style={m.preview ? { backgroundImage: `url(${m.preview})` } : undefined} onClick={() => openMuseum(m.id)} />
            <div className="body">
              <div className="name">
                {m.name}
                <div className="muted small">
                  {m.lastBackup ? `Backup: ${new Date(m.lastBackup).toLocaleDateString()}` : 'No backup yet'}
                </div>
              </div>
              <button className="ghost" title="Save a backup file" onClick={() => exportMuseum(m.id).then(load)}>
                Export
              </button>
              {confirm === m.id ? (
                <button className="danger" onClick={() => deleteMuseum(m.id).then(load)}>
                  Sure?
                </button>
              ) : (
                <button className="ghost danger" onClick={() => setConfirm(m.id)}>
                  Delete
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
