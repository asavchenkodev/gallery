import type { ReactNode } from 'react';
import { levelY } from '../levels';
import { useStore } from '../store';

/** Is this floor drawn now? In Build mode floors above the one you work on are hidden. */
export function useLevelShown() {
  const visit = useStore((s) => s.screen === 'visit');
  const cur = useStore((s) => s.level);
  return (level: number) => visit || level <= cur;
}

/**
 * Things of one floor. lift moves them up to the floor height.
 * In Build mode lower floors are shown. A click on them switches to that floor.
 */
export function LevelGroup({ level, lift, children }: { level: number; lift?: boolean; children: ReactNode }) {
  const visit = useStore((s) => s.screen === 'visit');
  const cur = useStore((s) => s.level);
  const y = useStore((s) => (lift ? levelY(s.museum!, level) : 0));
  if (!visit && level > cur) return null;
  return (
    // Always pass a full object: a removed userData prop would keep its old value.
    <group position={[0, y, 0]} userData={!visit && level < cur ? { noPick: true, lowerLevel: level } : { noPick: false, lowerLevel: null }}>
      {children}
    </group>
  );
}

/** Group a list by floor. */
export function byLevel<T extends { level?: number }>(list: T[]) {
  const map = new Map<number, T[]>();
  for (const x of list) {
    const l = x.level ?? 0;
    if (!map.has(l)) map.set(l, []);
    map.get(l)!.push(x);
  }
  return [...map.entries()];
}
