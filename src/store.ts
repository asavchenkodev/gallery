import { produce } from 'immer';
import { create } from 'zustand';
import { db } from './db';
import { BUILTIN_WALL_STYLES } from './catalog';
import type { StairKind, SignArrow, DecorKind, FloorMaterial, ModelAsset, Museum, OpeningKind, Postcard, Selection, Tool, WallStyle } from './types';

export interface ImageInfo {
  id: string;
  fileName: string;
  width: number;
  height: number;
  full: string; // object URL
  thumb: string;
}

export interface WalkSettings {
  mouseSpeed: number;
  invertY: boolean;
  headBob: boolean;
  softShadows: boolean;
}

export type WallView = 'full' | 'low';
export type CatalogTab = 'postcards' | 'openings' | 'objects' | 'stairs' | 'signs' | 'ceiling' | 'floors' | 'walls';

export interface State {
  screen: 'home' | 'build' | 'visit' | 'library';
  museum: Museum | null;
  past: Museum[];
  future: Museum[];
  images: Record<string, ImageInfo>; // shared by all museums
  postcards: Record<string, Postcard>; // shared by all museums
  saveState: 'saved' | 'saving';

  tool: Tool;
  openingKind: OpeningKind;
  skylightKind: 'grid' | 'round';
  floorMaterial: FloorMaterial | 'erase';
  decorKind: DecorKind;
  plaqueStyle: 'label' | 'title';
  /** Style for new walls, and your own saved styles. */
  wallStyle: WallStyle;
  wallStyles: WallStyle[];
  /** Your own 3D models, and the one picked for the Decor tool. */
  models: Record<string, ModelAsset>;
  modelId: string | null; // picked own model, or free model id when decorKind is 'asset'
  /** New images waiting for rotate and crop. */
  editQueue: string[];
  /** Screen to go back to from the library. */
  libraryBack: 'home' | 'build';
  placeCardId: string | null;
  selected: Selection;
  /** Thing under the mouse in Delete mode. */
  hover: Selection;
  wallView: WallView;
  /** Left postcard library panel is open. */
  /** Text, arrow and color for new signs (set by Copy). null = default look. */
  signLook: { text: string; arrow: SignArrow; color: string } | null;
  /** Floor of the building you build on. 0 = ground floor. */
  level: number;
  stairKind: StairKind;
  /** Build: turn of the next object or stair you place (R turns it). */
  placeAngle: number;
  /** Open tab of the bottom catalog. */
  catalogTab: CatalogTab;

  // Build camera, also used as the start point for Visit mode
  cam: { x: number; z: number; yaw: number; dist: number; pitch?: number }; // pitch: tilt in radians, default PITCH

  // Visit mode
  locked: boolean;
  hoverId: string | null;
  viewerId: string | null;
  /** Visit: true after the postcard viewer closed with Esc. Shows a small hint instead of the menu. */
  resumeHint: boolean;
  /** Visit: bump to jump back to the start point. */
  goStart: number;
  grabId: string | null;
  /** Visit: the object you look at (not a postcard), with what a click does. */
  hoverThing: { id: string; action: 'sit' | 'poke' } | null;
  /** Visit: id of the seat you sit on. */
  seatId: string | null;
  /** Visit: last clicked object, for its small reaction. */
  poke: { id: string; at: number } | null;
  /** Visit: a short text near the center, like "Meow!". */
  say: { text: string; at: number } | null;
  /** Visit: floor lamps you switched off. */
  lampOff: Record<string, boolean>;
  /** Visit: soft shadows are on and the frame rate is low. */
  lowFps: boolean;
  walk: WalkSettings;

  set: (p: Partial<State>) => void;
  /** Change the museum. history=false is for live drags after beginGesture. */
  change: (fn: (m: Museum) => void, history?: boolean) => void;
  beginGesture: () => void;
  undo: () => void;
  redo: () => void;
  setTool: (t: Tool) => void;
}

const MAX_HISTORY = 100;

const loadWalk = (): WalkSettings => {
  try {
    return { mouseSpeed: 1, invertY: false, headBob: false, softShadows: true, ...JSON.parse(localStorage.getItem('walk') || '{}') };
  } catch {
    return { mouseSpeed: 1, invertY: false, headBob: false, softShadows: true };
  }
};

export const useStore = create<State>((set, get) => ({
  screen: 'home',
  museum: null,
  past: [],
  future: [],
  images: {},
  postcards: {},
  saveState: 'saved',

  tool: 'select',
  openingKind: 'door',
  skylightKind: 'grid',
  floorMaterial: 'light-oak',
  decorKind: 'bench',
  plaqueStyle: 'label',
  wallStyle: BUILTIN_WALL_STYLES[0],
  wallStyles: [],
  models: {},
  modelId: null,
  editQueue: [],
  libraryBack: 'home',
  placeCardId: null,
  selected: null,
  hover: null,
  wallView: 'full',
  level: 0,
  stairKind: 'straight',
  signLook: null,
  catalogTab: 'postcards',
  placeAngle: 0,

  cam: { x: 0, z: 0, yaw: Math.PI / 4, dist: 18 },

  locked: false,
  hoverId: null,
  viewerId: null,
  resumeHint: false,
  goStart: 0,
  grabId: null,
  hoverThing: null,
  seatId: null,
  poke: null,
  say: null,
  lampOff: {},
  lowFps: false,
  walk: loadWalk(),

  set: (p) => {
    if (p.walk) localStorage.setItem('walk', JSON.stringify(p.walk));
    set(p);
  },

  change: (fn, history = true) => {
    const m = get().museum;
    if (!m) return;
    const next = produce(m, (d) => {
      fn(d);
      d.updatedAt = new Date().toISOString();
    });
    if (history) set({ museum: next, past: [...get().past, m].slice(-MAX_HISTORY), future: [] });
    else set({ museum: next });
  },

  beginGesture: () => {
    const m = get().museum;
    if (m) set({ past: [...get().past, m].slice(-MAX_HISTORY), future: [] });
  },

  undo: () => {
    const { past, museum, future } = get();
    if (!past.length || !museum) return;
    set({ museum: past[past.length - 1], past: past.slice(0, -1), future: [museum, ...future], selected: null });
  },

  redo: () => {
    const { past, museum, future } = get();
    if (!future.length || !museum) return;
    set({ museum: future[0], future: future.slice(1), past: [...past, museum], selected: null });
  },

  setTool: (t) => set({ tool: t, selected: null, hover: null, placeCardId: t === 'postcard' ? get().placeCardId : null }),
}));

// Auto-save: write the plan a short time after each change.
let timer: number | undefined;
useStore.subscribe((s, prev) => {
  if (!s.museum || s.museum === prev.museum || prev.museum?.id !== s.museum.id) return;
  if (s.saveState !== 'saving') useStore.setState({ saveState: 'saving' });
  clearTimeout(timer);
  timer = window.setTimeout(async () => {
    const m = useStore.getState().museum;
    if (!m) return;
    await db.museums.update(m.id, { plan: m, name: m.name, updatedAt: m.updatedAt });
    useStore.setState({ saveState: 'saved' });
  }, 600);
});

export const getMuseum = () => useStore.getState().museum!;

// Handy for debugging in the browser console (dev only).
if (import.meta.env.DEV) (window as unknown as { store: typeof useStore }).store = useStore;
