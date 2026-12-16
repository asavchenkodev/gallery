import { spotSettings } from '../scene/Room';
import { useStore } from '../store';
import type { SpotSettings } from '../types';

/** Museum settings for the spotlights over postcards. */
export function SpotProps() {
  const s = useStore();
  const m = s.museum!;
  const spots = spotSettings(m);
  const set = (p: Partial<SpotSettings>) => s.change((d) => void (d.settings.spots = { ...spotSettings(d), ...p }));
  return (
    <>
      <label className="check" style={{ marginTop: 12 }}>
        <input type="checkbox" checked={spots.on} onChange={(e) => set({ on: e.target.checked })} /> Spotlights over postcards
      </label>
      {spots.on && (
        <>
          <label>Power: {Math.round(spots.power * 100)}%</label>
          <input type="range" min={0.1} max={2} step={0.05} value={spots.power} onChange={(e) => set({ power: Number(e.target.value) })} />
          <label>Beam: {spots.angle < 0.35 ? 'narrow' : spots.angle > 0.55 ? 'wide' : 'medium'}</label>
          <input type="range" min={0.2} max={0.75} step={0.01} value={spots.angle} onChange={(e) => set({ angle: Number(e.target.value) })} />
          <label>Edge: {spots.softness < 0.35 ? 'sharp' : spots.softness > 0.7 ? 'very soft' : 'soft'}</label>
          <input type="range" min={0} max={1} step={0.05} value={spots.softness} onChange={(e) => set({ softness: Number(e.target.value) })} />
          <div className="muted small">You can turn off the light for one postcard in its settings.</div>
        </>
      )}
    </>
  );
}
