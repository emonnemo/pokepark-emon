# Pokémon Plush Park

A cozy browser-based 3D virtual park built with **Three.js + TypeScript + Vite**, featuring custom 3D models of your own Pokémon plushies generated via headless **Blender Python (`bpy`) scripts**.

## Features
- **Miniature Cozy Park Diorama**: Rolling grass island, animated Lilypad Pond, Picnic Meadow with gingham blanket & berry basket, Shady Grove with berry trees, swaying grass/flowers, and pastel sky dome.
- **Custom Blender Plush Pipeline**: Automated headless Blender 3.6 scripts generate fabric-textured `.glb` plush models + 4-angle Cycles preview renders (starting with **Munchy**).
- **Living Plush AI & Animations**: Plushies hop with squash-and-stretch physics, nap on the picnic blanket with floating `Zzz`, admire the pond, and greet each other with sparkles.
- **Playful Interactions**:
  - Click any plush to pet/boop it (happy double-hop + hearts) and open its Plush Card.
  - **Follow Mode** & **Hop (WASD)** to walk around the park as any plush (`Space` to jump).
  - **Toss Poké Ball (`1`)** & **Drop Berry (`2`)** — plushies chase and boop the ball or munch berries in 3 bites.
  - **Photo Mode (`P`)** — hides UI and downloads a crisp PNG postcard (with optional framed border).

## Quick Start

### Run the Web Park
```bash
npm install --prefix web
npm run dev --prefix web
```
Open `http://localhost:5173/`.

### Build for Production / Sharing
```bash
npm run build --prefix web
```
The self-contained static bundle is written to `web/dist/` (configured with `base: './'` so it deploys cleanly to Vercel, Netlify, or GitHub Pages).

## Adding a New Plushie

1. Drop reference photos (front, side, back) into `plushies/<name>/`.
2. Create `blender/plushies/<name>.py` using helpers from `blender/lib/plush_utils.py` (see `blender/plushies/munchy.py` as a template).
3. Build the `.glb` model and 4-angle previews:
   ```bash
   python3 blender/build_plush.py <name>
   ```
   This exports `web/public/models/<name>.glb` and renders PNG previews into `blender/previews/`.
4. Register the new plush in `web/src/plush/plushRegistry.ts` with `modelUrl: 'models/<name>.glb'`.

## Controls
| Action | Control |
| --- | --- |
| Orbit / Pan / Zoom | Left-drag / Right-drag / Scroll |
| Pet & Select Plush | Click plush |
| Toss Ball / Berry / Music Box / Bubbles | `1` / `2` / `3` / `4` then click meadow |
| Start / Stop Golden Berry Hunt | `H` |
| Call Everyone to Picnic | `C` |
| Cycle Day / Sunset / Night | `T` |
| Cycle Clear / Sakura / Rain / Snow | `E` |
| Toggle Cozy Sound SFX | `M` |
| Hop Around (in WASD mode) | `WASD` or Arrow keys + `Space` |
| Photo Mode | `P` (`Space`/`Enter` to snap) |
| Reset Camera / Cancel Tool | `R` / `Esc` |
| Toggle Controls Guide | `?` |
