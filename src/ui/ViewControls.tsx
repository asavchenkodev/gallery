import { viewMuseum } from '../scene/BuildControls';
import { useStore } from '../store';

const STEP = Math.PI / 12; // 15 degrees

function turn(by: number) {
  const s = useStore.getState();
  s.set({ cam: { ...s.cam, yaw: s.cam.yaw + by } });
}

const svg = (d: string) => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

/** Turn the Build view and find the museum again. */
export function ViewControls() {
  return (
    <div className="seg">
      <button className="icon-btn" data-tip="Turn left (Q snaps to the walls, middle drag turns and tilts)" onClick={() => turn(-STEP)}>
        {svg('M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4')}
      </button>
      <button className="icon-btn" data-tip="Turn right (E snaps to the walls)" onClick={() => turn(STEP)}>
        {svg('M20 12a8 8 0 1 1-2.5-5.8M20 4v4h-4')}
      </button>
      <button className="icon-btn" data-tip="Show the whole gallery (also resets the tilt)" onClick={viewMuseum}>
        {svg('M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5M9 12h6M12 9v6')}
      </button>
    </div>
  );
}
