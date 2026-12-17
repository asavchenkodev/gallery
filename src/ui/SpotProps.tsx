import { spotOf } from '../scene/Room';
import type { Exhibit, SpotLook } from '../types';

/** Spotlight of one postcard: on or off, power, beam and edge. */
export function SpotProps({ e, set }: { e: Exhibit; set: (p: Partial<Exhibit>) => void }) {
  const spot = spotOf(e);
  const look = (p: Partial<SpotLook>) => set({ spot: { ...e.spot, ...p } });
  return (
    <>
      <label className="check">
        <input type="checkbox" checked={e.light !== false} onChange={(ev) => set({ light: ev.target.checked })} /> Spotlight on this postcard
      </label>
      {e.light !== false && (
        <>
          <label>Power: {Math.round(spot.power * 100)}%</label>
          <input type="range" min={0.1} max={2} step={0.05} value={spot.power} onChange={(ev) => look({ power: Number(ev.target.value) })} />
          <label>Beam: {spot.angle < 0.35 ? 'narrow' : spot.angle > 0.55 ? 'wide' : 'medium'}</label>
          <input type="range" min={0.2} max={0.75} step={0.01} value={spot.angle} onChange={(ev) => look({ angle: Number(ev.target.value) })} />
          <label>Edge: {spot.softness < 0.35 ? 'sharp' : spot.softness > 0.7 ? 'very soft' : 'soft'}</label>
          <input type="range" min={0} max={1} step={0.05} value={spot.softness} onChange={(ev) => look({ softness: Number(ev.target.value) })} />
        </>
      )}
    </>
  );
}
