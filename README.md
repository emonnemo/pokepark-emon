# Pokémon Plush Park

A cozy browser-based 3D virtual park built with **Three.js + TypeScript + Vite**, featuring custom 3D models of your own Pokémon plushies generated via headless **Blender Python (`bpy`) scripts**.

## Features
- **Miniature Cozy Park Diorama**: Rolling grass island, animated Lilypad Pond (with floating pool ring, **Pond Splash Water Slide**, & swimming for aquatic plushies), sunny **Rainbow Playground Slide**, Picnic Meadow with gingham blanket & berry basket, Shady Grove with interactive Campfire & berry trees, swaying grass/flowers, and Day/Sunset/Night/Auto real-time sky.
- **Custom Blender Plush Pipeline**: Automated headless Blender 3.6 scripts generate fabric-textured `.glb` plush models + 4-angle Cycles preview renders (**Munchy**, **Kaoya**, and **Udon**).
- **Signature Plush Moves (`G`)**:
  - **Munchy** — *Big Snack* (pulls out a giant berry and chomps it in 3 happy bites).
  - **Kaoya** — *Confused* (lifts both flippers to the sides of his head and tilts confused with `?` bubbles & psychic rings).
  - **Udon** — *Tail Cannon* (launches his Slowpoke tail flying and regrows a brand-new one 3 times!).
- **Living Plush AI, Swimming & Toys**:
  - Click any plush to pet, dress up (hats/scarves/bowties), view its Tush Tag & real photo, Follow, or **Hop (WASD)** (Kaoya & Udon swim with water ripples!).
  - **Toys (`1`–`5`)**: Poké Ball, Berries, Wind-Up Music Box (plushies dance!), Bubble Wand, and **Bouncy Plush Trampoline Cushion** (360° super-bounce!).
  - **Interactive Campfire (`F`)** & **Cozy Decorating Mode (`D`)** with `localStorage` persistence.
  - **Photo Mode (`P`)** & **Postcard Scrapbook Album (`B`)** — saves framed Polaroid postcards in your browser.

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

### Run with Docker (Ubuntu Server / Self-Hosted)
```bash
docker compose up -d --build
```
Then open `http://<your-server-ip>:8080`!
- **Custom port**: `PORT=3000 docker compose up -d --build`
- **Update after `git pull`**: `git pull && docker compose up -d --build`
- **Stop**: `docker compose down`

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
| Trigger Signature Move | `G` (or Plush Card button) |
| Ball / Berry / Music / Bubbles / Bouncy Cushion | `1` / `2` / `3` / `4` / `5` then click meadow |
| Light / Extinguish Campfire | `F` (or click campfire in Shady Grove) |
| Decorate Park (Saved) | `D` then click meadow |
| Start / Stop Golden Berry Hunt | `H` |
| Call Everyone to Picnic | `C` |
| Cycle Day / Sunset / Night / Auto Sky | `T` |
| Cycle Clear / Sakura / Rain / Snow | `E` |
| Toggle Cozy Sound SFX | `M` |
| Hop / Swim Around (in WASD mode) | `WASD` or Arrow keys + `Space` |
| Photo Mode / Postcard Scrapbook Album | `P` (`Space`/`Enter` to snap) / `B` |
| Reset Camera / Cancel Tool | `R` / `Esc` |
| Toggle Controls Guide | `?` |
