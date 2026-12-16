# My Gallery

A small web app to build your own cozy 3D gallery and hang your postcards in it.

- **Build mode**: a 2.5D planner on a grid. Draw walls and rooms, add doors, windows,
  arches, skylights, floor paint and decor (benches, plants, pedestals, a sleeping cat).
- **Visit mode**: walk inside in first person, like in a game.
- **Postcards**: add PNG or JPG images, rotate and crop them (the original is kept),
  hang them on walls or lay them on tables, stands and in glass cases. Add a back side,
  title, date, place, note and tags.
- **Floors and stairs**: up to 3 floors. Straight, L, U and spiral stairs. The app checks that stairs connect the floors.
- **Signs**: floor signs and arrow signs with your own text.
- **Postcard library**: all postcards of all galleries in one place. Search, filter by tag,
  by gallery, or hung / not hung. "Show" jumps to where a postcard hangs.
- **Text plaques**: room titles and notes on walls, tables and stands.
- **Object library**: benches, tables, glass cases, plants, lamps, shelves, cats and more,
  with categories and search. Plus 15 free real 3D models (chairs, sofa, tables,
  plants, vases, a lamp, a marble bust). Import your own 3D models (GLB files) too.
  Every object shows a real 3D preview.
- **Wall styles**: plaster, concrete, wood panels, brick and tiles in many colors,
  plus real photo textures. Two real floors too (oak parquet, terrazzo). Save your own styles.

Everything runs in your browser. No account, no server. Data is saved in the
browser (IndexedDB). Use **Export** to save a backup file (zip), and **Import file**
on the home screen to load it again.

## Run

```bash
npm install
npm run dev
```

Open the address it prints (usually http://localhost:5173). Desktop browser with mouse and keyboard.

## Put it online (GitHub Pages)

The workflow `.github/workflows/deploy.yml` builds the app and puts it on GitHub Pages
on every push to `main`.

1. On GitHub open the repository, then **Settings → Pages**.
2. Under **Build and deployment → Source** choose **GitHub Actions**.
3. Push to `main`. The site is at `https://<your-user>.github.io/<repo>/`.

Your galleries stay in each visitor's own browser. Nothing is uploaded.

## Controls

**Build**

| Input | Action |
| --- | --- |
| 1 to 5 | Select, Delete, Copy, Wall, Room. Everything else: pick it in the catalog at the bottom |
| P | Show or hide the postcard panel |
| Page Up / Page Down | Floor up / down |
| Left drag | Use the tool, or move the selected thing |
| Right drag, WASD | Pan |
| Q / E | Turn the view 90° |
| Wheel | Zoom |
| R | Turn the selected object or stairs |
| Delete | Delete the selected thing |
| Ctrl+Z / Ctrl+Shift+Z | Undo / redo |
| Esc | Back to Select |

**Visit**

| Input | Action |
| --- | --- |
| Mouse | Look around |
| W A S D (hold) | Walk |
| Shift | Run |
| Click a postcard | View it big. F flips it |
| E on a postcard | Pick it up, look at a wall or table, click to put it there. E again puts it back |
| Esc | Menu |

## Code map

- `src/types.ts` data model (gallery plan, postcards, images)
- `src/store.ts` app state, undo/redo, auto-save
- `src/library.ts` galleries and postcards: create, open, upload, export, import
- `src/placement.ts` where things go: walls, tables, stands, glass cases
- `src/catalog.ts` built-in objects and wall styles
- `src/models.ts` loads GLB models: your own and the free ones
- `src/scene/Preview.tsx` small 3D pictures for the pickers
- `public/assets/` free CC0 models and textures, see `CREDITS.md`
- `src/scene/` 3D parts: walls, room (floors, ceiling, lights), postcards, decor, build and walk controls
- `src/ui/` screens and panels

Free models and textures: Poly Haven and ambientCG, all CC0. See `CREDITS.md`.

Tech: Vite, TypeScript, React, Three.js with React Three Fiber, Zustand, Immer, Dexie, fflate.
