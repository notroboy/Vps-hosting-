# Voxel — a tiny Minecraft

A browser-based voxel game built with Three.js, hitting all five milestones:

1. **First-person camera in a voxel world** — pointer-lock look, WASD walk, gravity, jump, AABB collision against blocks.
2. **Random terrain with hills and trees** — seedable Perlin fbm heightmap, grass / dirt / stone / sand layers, deterministic tree scatter.
3. **Destroy / place blocks** — DDA voxel raycast for crosshair targeting, LMB break, RMB place against the hit face.
4. **Infinite chunk loading** — 16×16×80 chunks streamed in around the player by distance, rate-limited generation + meshing, far chunks unload.
5. **Tools, hotbar, saving, polish** — 9-slot hotbar (number keys / scroll wheel), block-edge selection highlight, edits + seed + player pose autosaved to localStorage every 5 s and on unload, "new world" button, F to toggle fly.

## Run it

It's a static page that uses ES modules and an importmap, so it needs to be served over HTTP (not `file://`). Any static server works:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

or

```sh
npx serve .
```

## Controls

| Action            | Key               |
|-------------------|-------------------|
| Move              | WASD              |
| Jump              | Space             |
| Sprint            | Shift             |
| Toggle flight     | F                 |
| Fly up / down     | Space / Shift     |
| Break block       | Left click        |
| Place block       | Right click       |
| Select hotbar     | 1–9 or scroll     |
| Release mouse     | Esc               |

## Files

- `index.html` — entry, importmap, HUD/overlay styles
- `src/main.js` — scene setup, input wiring, save loop, render loop
- `src/world.js` — chunk store, terrain gen, per-face meshing, edit tracking
- `src/player.js` — pointer-lock controls, swept-AABB collision, voxel raycast
- `src/blocks.js` — block IDs and per-face colors
- `src/noise.js` — seedable Perlin noise + fbm
- `src/ui.js` — hotbar HUD and status line
- `src/storage.js` — localStorage wrapper

Saves are just the seed + edit deltas (terrain regenerates from seed), so the save stays small no matter how far you wander.
