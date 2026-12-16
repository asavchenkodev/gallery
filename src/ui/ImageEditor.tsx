import { useEffect, useRef, useState } from 'react';
import { db } from '../db';
import { drawEdited } from '../images';
import { applyImageEdit } from '../library';
import { useStore } from '../store';
import type { ImageAsset } from '../types';

type Crop = ImageAsset['crop'];
type Rotation = ImageAsset['rotation'];
const FULL: Crop = { x: 0, y: 0, w: 1, h: 1 };
const MIN = 0.05;

const turnCrop = (c: Crop, cw: boolean): Crop =>
  cw ? { x: 1 - c.y - c.h, y: c.x, w: c.h, h: c.w } : { x: c.y, y: 1 - c.x - c.w, w: c.h, h: c.w };

/** Rotate and crop one image. The original file is kept. */
export function ImageEditor({ imageId, note, onDone, onSkipAll }: { imageId: string; note?: string; onDone: () => void; onSkipAll?: () => void }) {
  const [bmp, setBmp] = useState<ImageBitmap | null>(null);
  const [rotation, setRotation] = useState<Rotation>(0);
  const [crop, setCrop] = useState<Crop>(FULL);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: string; sx: number; sy: number; start: Crop } | null>(null);

  useEffect(() => {
    let alive = true;
    db.images.get(imageId).then(async (a) => {
      if (!a || !alive) return;
      setRotation(a.rotation);
      setCrop(a.crop);
      setBmp(await createImageBitmap(a.original));
    });
    return () => {
      alive = false;
    };
  }, [imageId]);

  // Whole turned image as a preview; the crop is drawn on top of it.
  useEffect(() => {
    if (!bmp) return;
    setPreview(drawEdited(bmp, rotation, FULL, 1400).toDataURL('image/jpeg', 0.85));
  }, [bmp, rotation]);

  const turn = (cw: boolean) => {
    setRotation((r) => (((r + (cw ? 90 : 270)) % 360) as Rotation));
    setCrop((c) => turnCrop(c, cw));
  };

  const down = (e: React.PointerEvent, mode: string) => {
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { mode, sx: e.clientX, sy: e.clientY, start: crop };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    const r = box.current?.getBoundingClientRect();
    if (!d || !r) return;
    const dx = (e.clientX - d.sx) / r.width;
    const dy = (e.clientY - d.sy) / r.height;
    let { x, y, w, h } = d.start;
    if (d.mode === 'move') {
      x = Math.max(0, Math.min(1 - w, x + dx));
      y = Math.max(0, Math.min(1 - h, y + dy));
    } else {
      if (d.mode.includes('l')) { const nx = Math.max(0, Math.min(x + w - MIN, x + dx)); w += x - nx; x = nx; }
      if (d.mode.includes('r')) w = Math.max(MIN, Math.min(1 - x, w + dx));
      if (d.mode.includes('t')) { const ny = Math.max(0, Math.min(y + h - MIN, y + dy)); h += y - ny; y = ny; }
      if (d.mode.includes('b')) h = Math.max(MIN, Math.min(1 - y, h + dy));
    }
    setCrop({ x, y, w, h });
  };

  const save = async () => {
    setBusy(true);
    await applyImageEdit(imageId, rotation, crop);
    setBusy(false);
    onDone();
  };

  const name = useStore((s) => s.images[imageId]?.fileName);
  const pct = (v: number) => `${v * 100}%`;
  return (
    <div className="modal" onPointerMove={move} onPointerUp={() => (drag.current = null)}>
      <div className="editor">
        <div className="editor-head">
          <b>Rotate and crop</b>
          <span className="muted small">{note ?? name}</span>
        </div>
        <div className="editor-stage">
          {preview ? (
            <div className="editor-img" ref={box}>
              <img src={preview} draggable={false} />
              <div className="crop" style={{ left: pct(crop.x), top: pct(crop.y), width: pct(crop.w), height: pct(crop.h) }} onPointerDown={(e) => down(e, 'move')}>
                {['tl', 'tr', 'bl', 'br', 't', 'b', 'l', 'r'].map((m) => (
                  <span key={m} className={`h h-${m}`} onPointerDown={(e) => down(e, m)} />
                ))}
              </div>
            </div>
          ) : (
            <div className="muted">Loading…</div>
          )}
        </div>
        <div className="row editor-btns">
          <button onClick={() => turn(false)}>⟲ Rotate left</button>
          <button onClick={() => turn(true)}>⟳ Rotate right</button>
          <button onClick={() => setCrop(FULL)}>No crop</button>
          <span />
          {onSkipAll && <button className="ghost" onClick={onSkipAll}>Skip all</button>}
          <button onClick={onDone}>{onSkipAll ? 'Skip' : 'Cancel'}</button>
          <button className="primary" disabled={busy || !bmp} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
    </div>
  );
}

/** Shows the editor for each new upload, one after another. */
export function EditQueue() {
  const queue = useStore((s) => s.editQueue);
  if (!queue.length) return null;
  const next = () => useStore.setState((s) => ({ editQueue: s.editQueue.slice(1) }));
  return (
    <ImageEditor
      key={queue[0]}
      imageId={queue[0]}
      note={queue.length > 1 ? `${queue.length} images left` : undefined}
      onDone={next}
      onSkipAll={() => useStore.setState({ editQueue: [] })}
    />
  );
}
