import { lockMouse } from '../pointerLock';
import { useEffect, useState } from 'react';
import { useStore } from '../store';

export function VisitUI() {
  const locked = useStore((s) => s.locked);
  const hover = useStore((s) => s.hoverId);
  const grab = useStore((s) => s.grabId);
  const viewer = useStore((s) => s.viewerId);
  const resume = useStore((s) => s.resumeHint);
  const thing = useStore((s) => s.hoverThing);
  const seat = useStore((s) => s.seatId);
  const lowFps = useStore((s) => s.lowFps && s.walk.softShadows);
  useEffect(() => {
    if (!lowFps) return;
    const kd = (e: KeyboardEvent) => e.code === 'KeyL' && softOff();
    window.addEventListener('keydown', kd);
    return () => window.removeEventListener('keydown', kd);
  }, [lowFps]);
  return (
    <>
      {locked && !viewer && <div className="crosshair" />}
      {locked && !viewer && grab && <div className="look-hint">Look at a wall · click to hang · E to put back</div>}
      {locked && !viewer && !grab && hover && <div className="look-hint">Click to view · E to move</div>}
      {locked && !viewer && !grab && !hover && thing && <div className="look-hint">{thing.action === 'sit' ? 'Click or E to sit' : 'Click'}</div>}
      {locked && !viewer && !grab && !hover && !thing && seat && <div className="look-hint">Click, E or a walk key to stand up</div>}
      {locked && !viewer && <Say />}
      {locked && lowFps && <div className="panel fps-hint">Low frame rate. Press <kbd>L</kbd> to turn off soft shadows.</div>}
      {!locked && !viewer && (resume ? <ResumeHint /> : <PauseMenu />)}
      {viewer && <Viewer id={viewer} />}
    </>
  );
}

function softOff() {
  const s = useStore.getState();
  s.set({ walk: { ...s.walk, softShadows: false }, lowFps: false });
}

/** Lock the mouse to walk again. Must run inside a click or key press. */
function walkOn() {
  const c = document.querySelector('canvas');
  if (c) lockMouse(c);
}

/** After Esc in the postcard view: a small hint, not the whole menu. */
function ResumeHint() {
  useEffect(() => {
    const kd = (e: KeyboardEvent) => {
      if (e.code === 'Escape') useStore.getState().set({ resumeHint: false }); // second Esc: menu
      if (e.code === 'Space' || e.code === 'Enter') walkOn();
    };
    window.addEventListener('keydown', kd);
    return () => window.removeEventListener('keydown', kd);
  }, []);
  return (
    <div className="resume" onClick={walkOn}>
      <div className="look-hint">Click to keep walking · Esc for the menu</div>
    </div>
  );
}

function PauseMenu() {
  const s = useStore();
  const walk = s.walk;
  const start = walkOn;
  return (
    <div className="pause" onClick={(e) => e.target === e.currentTarget && start()}>
      <div className="box">
        <h2>{s.museum!.name}</h2>
        <div className="muted">Click to walk inside.</div>
        <div className="keys">
          <span><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd></span><span>Walk (hold)</span>
          <span><kbd>Shift</kbd></span><span>Run</span>
          <span>Mouse</span><span>Look around</span>
          <span>Right button</span><span>Hold to look closer</span>
          <span>Click</span><span>View a postcard, sit down, or touch a cat, plant or lamp</span>
          <span><kbd>E</kbd></span><span>Pick up a postcard and move it</span>
          <span><kbd>Esc</kbd></span><span>This menu</span>
        </div>
        <label>Mouse speed</label>
        <input type="range" min={0.3} max={2.5} step={0.1} value={walk.mouseSpeed} onChange={(e) => s.set({ walk: { ...walk, mouseSpeed: Number(e.target.value) } })} />
        <label className="check"><input type="checkbox" checked={walk.invertY} onChange={(e) => s.set({ walk: { ...walk, invertY: e.target.checked } })} /> Invert mouse up and down</label>
        <label className="check"><input type="checkbox" checked={walk.headBob} onChange={(e) => s.set({ walk: { ...walk, headBob: e.target.checked } })} /> Gentle head bob</label>
        {s.lowFps && walk.softShadows && (
          <div className="fps-warn">
            Low frame rate on this computer. <button onClick={softOff}>Turn off soft shadows</button>
          </div>
        )}
        <label className="check"><input type="checkbox" checked={walk.softShadows} onChange={(e) => s.set({ walk: { ...walk, softShadows: e.target.checked } })} /> Soft corner shadows (turn off if slow)</label>
        <div className="row" style={{ marginTop: 18 }}>
          <button onClick={() => s.set({ screen: 'build' })}>Build</button>
          <button onClick={() => { s.set({ goStart: s.goStart + 1 }); start(); }}>Go to start</button>
          <button className="primary" onClick={start}>Walk</button>
        </div>
      </div>
    </div>
  );
}

function Viewer({ id }: { id: string }) {
  const ex = useStore((s) => s.museum!.exhibits.find((x) => x.id === id));
  const e = useStore((s) => (ex ? s.postcards[ex.postcardId] : undefined));
  const images = useStore((s) => s.images);
  const [flipped, setFlipped] = useState(false);
  const back = e?.backImageId ? images[e.backImageId] : undefined;
  /** Close and keep walking. Works from a click or key press. */
  const close = () => {
    useStore.getState().set({ viewerId: null });
    if (!document.pointerLockElement) walkOn();
  };

  useEffect(() => {
    const kd = (ev: KeyboardEvent) => {
      // Browsers do not allow walking on right after Esc, so show a small hint then.
      if (ev.code === 'Escape') useStore.getState().set({ viewerId: null, resumeHint: true });
      if (ev.code === 'Space' || ev.code === 'Enter') {
        ev.preventDefault();
        close();
      }
      if (ev.code === 'KeyF' && back) setFlipped((f) => !f);
    };
    window.addEventListener('keydown', kd);
    return () => window.removeEventListener('keydown', kd);
  }, [back]);

  if (!e) return null;
  const front = images[e.frontImageId];
  return (
    // Click anywhere closes it, except on buttons.
    <div className="viewer" onClick={(ev) => !(ev.target as HTMLElement).closest('button') && close()}>
      <div className="card3d">
        <div className={`flip ${flipped ? 'back' : ''}`}>
          {front && <img src={front.full} />}
          {back && <img className="b" src={back.full} />}
        </div>
      </div>
      <div className="info">
        <h2>{e.title || 'Untitled'}</h2>
        <div className="meta">{[e.from && `From ${e.from}`, [e.place, e.country].filter(Boolean).join(', '), e.date].filter(Boolean).join(' · ')}</div>
        {e.note && <p>{e.note}</p>}
        <div style={{ marginTop: 20 }}>
          {back && <button onClick={() => setFlipped(!flipped)}>Flip (F)</button>}
          <button onClick={close}>Close (click or Space)</button>
        </div>
      </div>
    </div>
  );
}

/** A short text near the center for a moment, like a cat saying "Meow!". */
function Say() {
  const say = useStore((s) => s.say);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!say) return;
    const t = setTimeout(() => tick((n) => n + 1), 1600);
    return () => clearTimeout(t);
  }, [say]);
  if (!say || performance.now() - say.at > 1500) return null;
  return <div key={say.at} className="say">{say.text}</div>;
}
