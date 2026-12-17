export type Id = string;
export type Point = { x: number; z: number };

export type FloorMaterial =
  | 'light-oak'
  | 'oak'
  | 'concrete'
  | 'dark-concrete'
  | 'stone'
  | 'terrazzo'
  | 'real-oak'
  | 'real-terrazzo';

export type LightMood = 'day' | 'evening';
export type OpeningKind = 'door' | 'window' | 'arch' | 'round-arch';
export type DecorKind =
  | 'bench' | 'plant' | 'pedestal' | 'cat' | HostKind
  | 'sign' | 'arrow-sign' // wayfinding signs with your text
  | 'armchair' | 'tree' | 'floor-lamp' | 'rug' | 'bookshelf' | 'vase' | 'sitting-cat'
  | 'chair' | 'stool' | 'cactus' | 'globe' | 'easel'
  | 'model' // your own 3D model, see modelId
  | 'asset'; // free model from public/assets, see assetId
/** Decor that can hold postcards and plaques. */
export type HostKind = 'table' | 'glass-case' | 'stand';
export type FrameStyle = 'none' | 'black' | 'white' | 'oak';
export type Side = 'left' | 'right';

export interface Museum {
  id: Id;
  name: string;
  version: 1;
  createdAt: string;
  updatedAt: string;
  settings: {
    gridSize: number;
    wallHeight: number;
    lightMood: LightMood;
    floor: FloorMaterial; // floor under everything
    spots?: SpotSettings; // old: one look for all spotlights. Now each postcard has its own (Exhibit.spot).
  };
  spawn: Point & { angle: number; level?: number }; // where Visit mode starts
  stairs?: Stair[];
  walls: Wall[];
  openings: Opening[];
  floors: FloorArea[];
  skylights: Skylight[];
  exhibits: Exhibit[];
  plaques: Plaque[];
  decor: Decor[];
}

export interface Wall {
  id: Id;
  level?: number; // floor of the building, 0 = ground floor
  a: Point;
  b: Point;
  thickness: number;
  colorLeft: string;
  colorRight: string;
  finish?: WallFinish; // default plaster
}

export type WallFinish =
  | 'plaster' | 'concrete' | 'wood' | 'brick' | 'tile'
  // real photo textures
  | 'real-plaster' | 'real-painted' | 'real-concrete' | 'real-brick' | 'real-wood' | 'real-tile';

/** A saved look for walls. Built-in ones live in code, your own in the database. */
export interface WallStyle {
  id: Id;
  name: string;
  color: string;
  finish: WallFinish;
  thickness: number;
  builtIn?: boolean;
}

export interface Opening {
  id: Id;
  wallId: Id;
  kind: OpeningKind;
  offset: number; // from wall start to opening center
  width: number;
  height: number;
  sill: number;
}

export interface FloorArea {
  id: Id;
  level?: number;
  cells: string[]; // "x,z" cell index
  material: FloorMaterial;
}

export interface Skylight {
  id: Id;
  level?: number;
  kind: 'grid' | 'round';
  center: Point;
  width: number;
  depth: number;
}

export type StairKind = 'straight' | 'l-shape' | 'u-shape' | 'spiral';

/** Stairs from floor `level` up to the next floor. Bottom step at (x, z), going up away from you at angle 0 (to -z). */
export interface Stair {
  id: Id;
  level: number;
  kind: StairKind;
  x: number;
  z: number;
  angle: number; // multiple of 90°
  width: number;
}

/** Postcard info lives apart from museums, so one postcard can be used anywhere. */
export interface Postcard {
  id: Id;
  frontImageId: Id;
  backImageId?: Id;
  title: string;
  date?: string;
  place?: string;
  from?: string; // who sent it
  country?: string;
  note?: string;
  tags: string[];
}

export type WallPlacement = { kind: 'wall'; wallId: Id; side: Side; offset: number; height: number };
/** On a table, stand ('table') or in a glass case ('case'). x, z are on the host. */
export type HostPlacement = { kind: 'table' | 'case'; hostId: Id; x: number; z: number; angle: number };
export type Placement = WallPlacement | HostPlacement;

/** Free text on a wall, stand or table. */
export interface Plaque {
  id: Id;
  text: string;
  style: 'label' | 'title'; // label: text on a plate; title: big letters
  color: string; // plate color (label) or letter color (title)
  width: number;
  placement: Placement;
}

/** A postcard placed in a museum. */
export interface Exhibit {
  id: Id;
  postcardId: Id;
  placement: Placement;
  width: number;
  frame: FrameStyle;
  mat: boolean;
  light?: boolean; // spotlight on this postcard, default true
  spot?: Partial<SpotLook>; // its spotlight look, default SPOT_DEFAULTS
}

/** Spotlights over postcards on walls. */
export type SpotLook = Omit<SpotSettings, 'on'>;

export interface SpotSettings {
  on: boolean;
  power: number; // 1 = normal
  angle: number; // beam half-angle in radians
  softness: number; // 0 = hard edge, 1 = very soft
}

export interface Decor {
  id: Id;
  level?: number;
  kind: DecorKind;
  x: number;
  z: number;
  angle: number;
  modelId?: Id;
  assetId?: string;
  /** Signs only. */
  text?: string;
  arrow?: SignArrow;
  color?: string;
}

export type SignArrow = 'none' | 'left' | 'up' | 'right';

/** Images are shared by all museums. */
export interface ImageAsset {
  id: Id;
  fileName: string;
  original: Blob;
  rotation: 0 | 90 | 180 | 270; // phase 2: rotate and crop on upload
  crop: { x: number; y: number; w: number; h: number };
  full: Blob; // max 2048 px
  thumb: Blob; // 256 px
  width: number;
  height: number;
}

export interface MuseumRecord {
  id: Id;
  name: string;
  updatedAt: string;
  plan: Museum;
  preview?: string; // small data URL
  lastBackup?: string;
}

export type Selection =
  | { type: 'wall' | 'opening' | 'exhibit' | 'plaque' | 'decor' | 'skylight' | 'spawn' | 'stair'; id: Id }
  | null;

export type Tool =
  | 'select'
  | 'delete'
  | 'copy'
  | 'wall'
  | 'room'
  | 'opening'
  | 'skylight'
  | 'stairs'
  | 'floor'
  | 'decor'
  | 'plaque'
  | 'postcard';

/** Your own 3D model (GLB file), shared by all museums. */
export interface ModelAsset {
  id: Id;
  name: string;
  file: Blob;
  thumb?: string; // small data URL
  scale: number; // so the model has a real size in meters
  size: { x: number; y: number; z: number }; // before scale, in model units
}
