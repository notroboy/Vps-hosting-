// Entry point: wires the world, player, UI, input, save, and the render loop.
import * as THREE from 'three';
import { World, CHUNK_HEIGHT } from './world.js';
import { Player } from './player.js';
import { UI } from './ui.js';
import { Storage } from './storage.js';
import { BLOCKS } from './blocks.js';

// --- Scene boilerplate ----------------------------------------------------
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.Fog(0x87ceeb, 60, 180);

const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 500);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

scene.add(new THREE.AmbientLight(0xffffff, 0.65));
const sun = new THREE.DirectionalLight(0xffffff, 0.85);
sun.position.set(60, 120, 40);
scene.add(sun);
// Add a slight bottom fill so the dark face shading doesn't look pitch black.
scene.add(new THREE.HemisphereLight(0xb0d8ff, 0x404030, 0.25));

// --- Save / world load ----------------------------------------------------
const STORAGE_KEY = 'voxelgame_v1';
const storage = new Storage(STORAGE_KEY);
const saved = storage.load();
const seed = saved?.seed ?? Math.floor(Math.random() * 1e9);

const world = new World(scene, seed);
if (saved?.edits) world.loadEdits(saved.edits);

const player = new Player(camera, renderer.domElement, world);

// Always have the spawn chunks ready so the player doesn't fall through air.
const SPAWN_RADIUS = 2;
for (let dz = -SPAWN_RADIUS; dz <= SPAWN_RADIUS; dz++) {
  for (let dx = -SPAWN_RADIUS; dx <= SPAWN_RADIUS; dx++) {
    world.ensureChunk(dx, dz);
  }
}
// build initial meshes synchronously for spawn area
for (const ch of world.chunks.values()) ch.buildMesh();

if (saved?.player) {
  player.position.fromArray(saved.player.position);
  if (saved.player.rot) {
    camera.rotation.set(saved.player.rot[0], saved.player.rot[1], 0, 'YXZ');
  }
} else {
  player.spawnOnSurface(0.5, 0.5);
}

const ui = new UI();

// --- Block selection highlight -------------------------------------------
const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002)),
  new THREE.LineBasicMaterial({ color: 0x000000 }),
);
highlight.visible = false;
scene.add(highlight);

// --- Input ----------------------------------------------------------------
const overlay = document.getElementById('overlay');
const resetBtn = document.getElementById('resetBtn');

player.controls.addEventListener('lock',   () => overlay.classList.add('hidden'));
player.controls.addEventListener('unlock', () => overlay.classList.remove('hidden'));
overlay.addEventListener('click', e => {
  if (e.target === resetBtn) return;
  player.controls.lock();
});
resetBtn.addEventListener('click', e => {
  e.stopPropagation();
  if (!confirm('Delete saved world and start a new one?')) return;
  storage.clear();
  location.reload();
});

addEventListener('contextmenu', e => e.preventDefault());

addEventListener('mousedown', e => {
  if (!player.controls.isLocked) return;
  const hit = player.raycast();
  if (!hit) return;

  if (e.button === 0) {
    // Break
    world.setBlock(hit.x, hit.y, hit.z, BLOCKS.AIR);
  } else if (e.button === 2) {
    // Place adjacent to the face we hit
    if (!hit.normal) return;
    const nx = hit.x + hit.normal[0];
    const ny = hit.y + hit.normal[1];
    const nz = hit.z + hit.normal[2];
    if (ny < 0 || ny >= CHUNK_HEIGHT) return;
    // Don't allow placing inside the player.
    if (player.aabbContains(nx, ny, nz)) return;
    world.setBlock(nx, ny, nz, ui.currentBlock());
  }
});

addEventListener('wheel', e => {
  if (!player.controls.isLocked) return;
  ui.scroll(e.deltaY > 0 ? 1 : -1);
}, { passive: true });

// --- Periodic save --------------------------------------------------------
function saveNow() {
  storage.save({
    seed,
    edits: world.serializeEdits(),
    player: {
      position: player.position.toArray(),
      rot: [camera.rotation.x, camera.rotation.y],
    },
  });
}
setInterval(saveNow, 5000);
addEventListener('beforeunload', saveNow);

// --- Game loop ------------------------------------------------------------
const VIEW_DIST = 6;
const clock = new THREE.Clock();
let fpsAccum = 0, fpsFrames = 0, fpsDisplay = 0;

function tick() {
  const dt = Math.min(clock.getDelta(), 0.1);
  fpsAccum += dt; fpsFrames++;
  if (fpsAccum >= 0.5) {
    fpsDisplay = Math.round(fpsFrames / fpsAccum);
    fpsAccum = 0; fpsFrames = 0;
  }

  player.update(dt);
  world.update(player.position.x, player.position.z, VIEW_DIST);

  const hit = player.raycast();
  if (hit) {
    highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    highlight.visible = true;
  } else {
    highlight.visible = false;
  }

  ui.updateStatus(player, fpsDisplay);
  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}
tick();
