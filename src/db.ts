import Dexie, { type Table } from 'dexie';
import type { ImageAsset, ModelAsset, MuseumRecord, Postcard, WallStyle } from './types';

class MuseumDB extends Dexie {
  museums!: Table<MuseumRecord, string>;
  images!: Table<ImageAsset, string>;
  postcards!: Table<Postcard, string>;
  wallStyles!: Table<WallStyle, string>;
  models!: Table<ModelAsset, string>;

  constructor() {
    super('my-museum');
    this.version(1).stores({
      museums: 'id, updatedAt',
      images: 'id',
      postcards: 'id',
    });
    this.version(2).stores({ wallStyles: 'id', models: 'id' });
  }
}

export const db = new MuseumDB();

/** Ask the browser not to clear our data when disk is low. */
export function askPersistentStorage() {
  navigator.storage?.persist?.().catch(() => {});
}
