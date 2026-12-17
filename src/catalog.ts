import type { DecorKind, WallFinish, WallStyle } from './types';

// ---------- Wall styles ----------

export const BUILTIN_WALL_STYLES: WallStyle[] = [
  { id: 'w-white', name: 'White plaster', color: '#f3f1ec', finish: 'plaster', thickness: 0.2, builtIn: true },
  { id: 'w-beige', name: 'Warm beige', color: '#e8ddcf', finish: 'plaster', thickness: 0.2, builtIn: true },
  { id: 'w-grey', name: 'Soft grey', color: '#d9d6d0', finish: 'plaster', thickness: 0.2, builtIn: true },
  { id: 'w-sage', name: 'Sage green', color: '#c9d3c4', finish: 'plaster', thickness: 0.2, builtIn: true },
  { id: 'w-blue', name: 'Gallery blue', color: '#3d4f63', finish: 'plaster', thickness: 0.2, builtIn: true },
  { id: 'w-red', name: 'Museum red', color: '#8c3b3b', finish: 'plaster', thickness: 0.2, builtIn: true },
  { id: 'w-charcoal', name: 'Charcoal', color: '#3a3a3a', finish: 'plaster', thickness: 0.2, builtIn: true },
  { id: 'w-concrete', name: 'Exposed concrete', color: '#ffffff', finish: 'concrete', thickness: 0.25, builtIn: true },
  { id: 'w-oak', name: 'Oak panels', color: '#ffffff', finish: 'wood', thickness: 0.2, builtIn: true },
  { id: 'w-walnut', name: 'Walnut panels', color: '#9a7458', finish: 'wood', thickness: 0.2, builtIn: true },
  { id: 'w-whitebrick', name: 'White brick', color: '#f6f3ee', finish: 'brick', thickness: 0.25, builtIn: true },
  { id: 'w-redbrick', name: 'Red brick', color: '#b9654c', finish: 'brick', thickness: 0.25, builtIn: true },
  { id: 'w-tile', name: 'White tiles', color: '#ffffff', finish: 'tile', thickness: 0.2, builtIn: true },
  { id: 'w-display', name: 'Display wall', color: '#f3f1ec', finish: 'plaster', thickness: 0.3, builtIn: true },
  // Real photo textures (free, CC0)
  { id: 'r-plaster', name: 'Real white plaster', color: '#ffffff', finish: 'real-plaster', thickness: 0.2, builtIn: true },
  { id: 'r-painted', name: 'Real painted plaster', color: '#ffffff', finish: 'real-painted', thickness: 0.2, builtIn: true },
  { id: 'r-concrete', name: 'Real concrete', color: '#ffffff', finish: 'real-concrete', thickness: 0.25, builtIn: true },
  { id: 'r-brick', name: 'Real light brick', color: '#ffffff', finish: 'real-brick', thickness: 0.25, builtIn: true },
  { id: 'r-wood', name: 'Real wood panels', color: '#ffffff', finish: 'real-wood', thickness: 0.2, builtIn: true },
  { id: 'r-tile', name: 'Real white tiles', color: '#ffffff', finish: 'real-tile', thickness: 0.2, builtIn: true },
];

export const FINISH_LABELS: Record<WallFinish, string> = {
  plaster: 'Plaster',
  concrete: 'Concrete',
  wood: 'Wood panels',
  brick: 'Brick',
  tile: 'Tiles',
  'real-plaster': 'Real plaster',
  'real-painted': 'Real painted plaster',
  'real-concrete': 'Real concrete',
  'real-brick': 'Real brick',
  'real-wood': 'Real wood panels',
  'real-tile': 'Real tiles',
};

// ---------- Objects ----------

export type ObjectCategory = 'Seating' | 'Tables and cases' | 'Plants' | 'Home touches' | 'Cats' | 'Signs';

export const OBJECTS: { kind: DecorKind; name: string; category: ObjectCategory; note: string }[] = [
  { kind: 'bench', name: 'Curved bench', category: 'Seating', note: 'Oak bench, seats two' },
  { kind: 'armchair', name: 'Armchair', category: 'Seating', note: 'Soft reading chair' },
  { kind: 'chair', name: 'Wooden chair', category: 'Seating', note: 'Simple chair with a back' },
  { kind: 'stool', name: 'Stool', category: 'Seating', note: 'Round stool, no back' },
  { kind: 'table', name: 'Table', category: 'Tables and cases', note: 'Holds postcards and text' },
  { kind: 'glass-case', name: 'Glass case', category: 'Tables and cases', note: 'Postcards under glass' },
  { kind: 'stand', name: 'Stand', category: 'Tables and cases', note: 'Slanted top for one card or text' },
  { kind: 'pedestal', name: 'Pedestal', category: 'Tables and cases', note: 'With a small sculpture' },
  { kind: 'plant', name: 'Plant', category: 'Plants', note: 'Leafy plant in a pot' },
  { kind: 'tree', name: 'Indoor tree', category: 'Plants', note: 'Tall olive tree' },
  { kind: 'cactus', name: 'Cactus', category: 'Plants', note: 'Tall cactus in a pot' },
  { kind: 'floor-lamp', name: 'Floor lamp', category: 'Home touches', note: 'Gives warm light' },
  { kind: 'rug', name: 'Rug', category: 'Home touches', note: 'Soft round rug' },
  { kind: 'bookshelf', name: 'Bookshelf', category: 'Home touches', note: 'Books and a few things' },
  { kind: 'vase', name: 'Vase', category: 'Home touches', note: 'Tall ceramic vase' },
  { kind: 'globe', name: 'Globe', category: 'Home touches', note: 'Old globe on a stand, it turns' },
  { kind: 'easel', name: 'Easel', category: 'Home touches', note: 'Wooden easel with a painting' },
  { kind: 'cat', name: 'Sleeping cat', category: 'Cats', note: 'Put it on a bench for a nap' },
  { kind: 'sitting-cat', name: 'Sitting cat', category: 'Cats', note: 'Watches your visitors' },
  { kind: 'sign', name: 'Floor sign', category: 'Signs', note: 'Board on a stand with your text and an arrow' },
  { kind: 'arrow-sign', name: 'Arrow sign', category: 'Signs', note: 'Pointer on a tall post, shows the way' },
];

/** Default look of a new sign. */
export const SIGN_DEFAULTS: Record<'sign' | 'arrow-sign', { text: string; arrow: 'none' | 'left' | 'up' | 'right'; color: string }> = {
  sign: { text: 'Exhibition', arrow: 'right', color: '#2f3133' },
  'arrow-sign': { text: 'Gallery', arrow: 'right', color: '#f4f1ea' },
};

export const SIGN_COLORS = ['#2f3133', '#f4f1ea', '#7a5a44', '#b8574f', '#4f6d7a', '#5f7a55'];

export const OBJECT_NAMES = { ...Object.fromEntries(OBJECTS.map((o) => [o.kind, o.name])), model: 'My model', asset: 'Object' } as Record<DecorKind, string>;

// ---------- Free 3D models (CC0, from Poly Haven, see public/assets/credits.json) ----------

/** size: bounding box in meters (x wide, z deep, y high). radius: walking collision, 0 = none. */
export type AssetModel = { id: string; name: string; category: ObjectCategory; note: string; size: { x: number; y: number; z: number }; radius: number };

export const ASSETS: AssetModel[] = [
  { id: 'mid_century_lounge_chair', name: 'Lounge chair', category: 'Seating', note: 'Mid-century leather chair', size: { x: 1.01, z: 1.19, y: 1.17 }, radius: 0.45 },
  { id: 'ArmChair_01', name: 'Club armchair', category: 'Seating', note: 'Classic soft armchair', size: { x: 0.85, z: 0.77, y: 1.07 }, radius: 0.4 },
  { id: 'sofa_02', name: 'Sofa', category: 'Seating', note: 'Low sofa for two', size: { x: 1.81, z: 0.82, y: 0.71 }, radius: 0.45 },
  { id: 'Ottoman_01', name: 'Ottoman', category: 'Seating', note: 'Soft footstool', size: { x: 0.88, z: 0.62, y: 0.62 }, radius: 0.35 },
  { id: 'modern_coffee_table_01', name: 'Coffee table', category: 'Tables and cases', note: 'Low modern table', size: { x: 0.6, z: 1.2, y: 0.39 }, radius: 0.35 },
  { id: 'coffee_table_round_01', name: 'Round coffee table', category: 'Tables and cases', note: 'Low round table', size: { x: 1.3, z: 1.3, y: 0.49 }, radius: 0.6 },
  { id: 'side_table_01', name: 'Side table', category: 'Tables and cases', note: 'Small wooden table', size: { x: 0.55, z: 0.45, y: 0.55 }, radius: 0.25 },
  { id: 'wooden_display_shelves_01', name: 'Display shelves', category: 'Home touches', note: 'Wooden shelves', size: { x: 0.37, z: 1.08, y: 1.56 }, radius: 0.4 },
  { id: 'potted_plant_01', name: 'Big potted plant', category: 'Plants', note: 'Tall leafy plant', size: { x: 0.59, z: 0.63, y: 1.34 }, radius: 0.28 },
  { id: 'potted_plant_02', name: 'Potted plant', category: 'Plants', note: 'Medium plant', size: { x: 0.7, z: 0.66, y: 0.84 }, radius: 0.28 },
  { id: 'potted_plant_04', name: 'Succulent', category: 'Plants', note: 'Tiny plant for tables', size: { x: 0.17, z: 0.18, y: 0.27 }, radius: 0 },
  { id: 'ceramic_vase_01', name: 'Round vase', category: 'Home touches', note: 'Ceramic vase', size: { x: 0.2, z: 0.2, y: 0.4 }, radius: 0.12 },
  { id: 'ceramic_vase_03', name: 'Slim vase', category: 'Home touches', note: 'Tall ceramic vase', size: { x: 0.11, z: 0.11, y: 0.41 }, radius: 0.08 },
  { id: 'vintage_oil_lamp', name: 'Oil lamp', category: 'Home touches', note: 'Vintage table lamp', size: { x: 0.22, z: 0.22, y: 0.8 }, radius: 0.12 },
  { id: 'marble_bust_01', name: 'Marble bust', category: 'Home touches', note: 'Classic sculpture', size: { x: 0.27, z: 0.3, y: 0.51 }, radius: 0.15 },
];

export const ASSET_BY_ID: Record<string, AssetModel> = Object.fromEntries(ASSETS.map((a) => [a.id, a]));

/** Body radius for walking collision. 0 = you can walk over it. */
export const OBJECT_RADIUS: Partial<Record<DecorKind, number>> = {
  sign: 0.25, 'arrow-sign': 0.08, plant: 0.22, pedestal: 0.3, armchair: 0.4, tree: 0.3, 'floor-lamp': 0.15, bookshelf: 0.45, vase: 0.15, 'sitting-cat': 0.12,
  chair: 0.25, stool: 0.18, cactus: 0.15, globe: 0.2, easel: 0.3,
};

/** Small line icons for the object library, 24x24. */
export const OBJECT_ICONS: Record<string, string> = {
  bench: 'M3 10h18M4 10c0 4 0 6 1 8M20 10c0 4 0 6-1 8',
  armchair: 'M6 10V6a2 2 0 012-2h8a2 2 0 012 2v4M4 10h16v6H4zM6 16v3M18 16v3',
  table: 'M3 9h18M5 9v10M19 9v10',
  'glass-case': 'M4 13h16v7H4zM5 13V6h14v7',
  stand: 'M7 6l10 3M12 8v11M8 19h8',
  pedestal: 'M8 10h8v10H8zM12 4a3 3 0 110 6 3 3 0 010-6',
  plant: 'M9 20h6l1-6H8zM12 14V8M12 8c-3 0-5-2-5-4 3 0 5 2 5 4zM12 10c3 0 5-2 5-4-3 0-5 2-5 4',
  tree: 'M12 21v-9M8 21h8M12 3a5 5 0 015 5c0 3-2 4-5 4s-5-1-5-4a5 5 0 015-5',
  'floor-lamp': 'M8 3h8l-2 5h-4zM12 8v12M8 20h8',
  rug: 'M4 12a8 4 0 1016 0 8 4 0 10-16 0zM8 12a4 2 0 108 0 4 2 0 10-8 0',
  bookshelf: 'M5 3h14v18H5zM5 9h14M5 15h14M8 4v5M10 4v5M14 10v5M9 16v5',
  vase: 'M10 3h4M10 3c0 3-3 4-3 9s2 9 5 9 5-4 5-9-3-6-3-9',
  cat: 'M4 16c0-4 4-6 8-6s8 2 8 6H4zM16 10l1-3 2 3M5 17c-1 2 3 3 6 3',
  'sitting-cat': 'M9 21c-2 0-3-3-3-7s2-6 3-7M9 7l-1-3 3 2h2l3-2-1 3c1 1 1 3 0 4M15 11c2 2 3 5 3 7s-1 3-3 3H9',
  chair: 'M8 3v9M16 3v9M8 6h8M6 12h12M7 12v8M17 12v8',
  stool: 'M6 9h12M8 9l-2 11M16 9l2 11M7 15h10',
  cactus: 'M9 21h6l1-4H8zM12 17V5M12 12H9V8M12 10h3V7',
  globe: 'M12 3a6 6 0 110 12 6 6 0 010-12zM6 9h12M12 15v3M8 21h8M12 18v3',
  easel: 'M12 3l-6 18M12 3l6 18M12 3v18M7 7h10v7H7z',
  plate: 'M4 7h16v10H4zM7 11h10M7 14h6',
  stairs: 'M4 20h4v-4h4v-4h4V8h4V4',
  sign: 'M6 4h12v9H6zM12 13v7M8 20h8M9 8.5h5M12 6.5l2 2-2 2',
  'arrow-sign': 'M12 3v18M8 21h8M5 6h11l3 2.5-3 2.5H5z',
  title: 'M5 6h14M12 6v13M9 19h6',
  erase: 'M7 20h10M5 15l8-9 6 5-7 8H8z',
  model: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5',
};
