// Chunked voxel world with terrain generation, per-chunk meshing, and edit tracking.
import * as THREE from 'three';
import { BLOCKS, BLOCK_DEFS, isTransparent } from './blocks.js';
import { makePerlin, hash2 } from './noise.js';

export const CHUNK_SIZE   = 16;
export const CHUNK_HEIGHT = 80;
const SEA_LEVEL = 28;

// Geometry for the 6 cube faces.
// d: neighbor offset to test for culling
// n: outward normal
// v: 4 corners as [x, y, z] in [0..1] relative to block min
// shade: brightness multiplier applied to the block color (cheap AO)
// face: which color slot of the block to use (top/side/bottom)
const FACES = [
  { d: [ 1, 0, 0], n: [ 1, 0, 0], v: [[1,0,0],[1,1,0],[1,1,1],[1,0,1]], shade: 0.75, face: 'side'   },
  { d: [-1, 0, 0], n: [-1, 0, 0], v: [[0,0,1],[0,1,1],[0,1,0],[0,0,0]], shade: 0.75, face: 'side'   },
  { d: [ 0, 1, 0], n: [ 0, 1, 0], v: [[0,1,0],[0,1,1],[1,1,1],[1,1,0]], shade: 1.00, face: 'top'    },
  { d: [ 0,-1, 0], n: [ 0,-1, 0], v: [[0,0,1],[0,0,0],[1,0,0],[1,0,1]], shade: 0.50, face: 'bottom' },
  { d: [ 0, 0, 1], n: [ 0, 0, 1], v: [[1,0,1],[1,1,1],[0,1,1],[0,0,1]], shade: 0.65, face: 'side'   },
  { d: [ 0, 0,-1], n: [ 0, 0,-1], v: [[0,0,0],[0,1,0],[1,1,0],[1,0,0]], shade: 0.65, face: 'side'   },
];

const chunkKey = (cx, cz) => cx + ',' + cz;

export class World {
  constructor(scene, seed = 1337) {
    this.scene  = scene;
    this.seed   = seed;
    this.perlin = makePerlin(seed);
    this.chunks = new Map();
    this.edits  = new Map(); // chunkKey -> Map("lx,y,lz" -> blockId)
    this.opaqueMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.transMat  = new THREE.MeshLambertMaterial({
      vertexColors: true, transparent: true, opacity: 0.55, side: THREE.DoubleSide,
    });
  }

  worldToChunk(x, z) {
    return [Math.floor(x / CHUNK_SIZE), Math.floor(z / CHUNK_SIZE)];
  }

  ensureChunk(cx, cz) {
    const k = chunkKey(cx, cz);
    let ch = this.chunks.get(k);
    if (!ch) {
      ch = new Chunk(this, cx, cz);
      ch.generate();
      this._applyEdits(ch);
      this.chunks.set(k, ch);
      ch.dirty = true;
      // mark neighbors dirty so the seams between chunks cull correctly
      this._markDirty(cx - 1, cz);
      this._markDirty(cx + 1, cz);
      this._markDirty(cx, cz - 1);
      this._markDirty(cx, cz + 1);
    }
    return ch;
  }

  _applyEdits(chunk) {
    const edits = this.edits.get(chunkKey(chunk.cx, chunk.cz));
    if (!edits) return;
    for (const [pos, id] of edits) {
      const [lx, y, lz] = pos.split(',').map(Number);
      chunk.setLocal(lx, y, lz, id);
    }
  }

  _markDirty(cx, cz) {
    const ch = this.chunks.get(chunkKey(cx, cz));
    if (ch) ch.dirty = true;
  }

  getBlock(x, y, z) {
    if (y < 0 || y >= CHUNK_HEIGHT) return BLOCKS.AIR;
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const ch = this.chunks.get(chunkKey(cx, cz));
    if (!ch) return BLOCKS.AIR;
    return ch.getLocal(x - cx * CHUNK_SIZE, y, z - cz * CHUNK_SIZE);
  }

  setBlock(x, y, z, id, recordEdit = true) {
    if (y < 0 || y >= CHUNK_HEIGHT) return;
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const ch = this.ensureChunk(cx, cz);
    const lx = x - cx * CHUNK_SIZE;
    const lz = z - cz * CHUNK_SIZE;
    ch.setLocal(lx, y, lz, id);
    ch.dirty = true;
    if (recordEdit) {
      const k = chunkKey(cx, cz);
      let edits = this.edits.get(k);
      if (!edits) { edits = new Map(); this.edits.set(k, edits); }
      edits.set(`${lx},${y},${lz}`, id);
    }
    // mark neighbor chunks dirty if edit is on a chunk border
    if (lx === 0)              this._markDirty(cx - 1, cz);
    if (lx === CHUNK_SIZE - 1) this._markDirty(cx + 1, cz);
    if (lz === 0)              this._markDirty(cx, cz - 1);
    if (lz === CHUNK_SIZE - 1) this._markDirty(cx, cz + 1);
  }

  // Stream chunks in/out around (centerX, centerZ). Rate-limited so first
  // frames don't lock up — view fills in over a second or so.
  update(centerX, centerZ, viewDist) {
    const [pcx, pcz] = this.worldToChunk(centerX, centerZ);

    // Find missing chunks within view, sort by distance.
    const missing = [];
    for (let dz = -viewDist; dz <= viewDist; dz++) {
      for (let dx = -viewDist; dx <= viewDist; dx++) {
        if (dx * dx + dz * dz > viewDist * viewDist) continue;
        const cx = pcx + dx, cz = pcz + dz;
        if (!this.chunks.has(chunkKey(cx, cz))) {
          missing.push({ cx, cz, d: dx * dx + dz * dz });
        }
      }
    }
    missing.sort((a, b) => a.d - b.d);
    const MAX_GEN_PER_FRAME = 3;
    for (let i = 0; i < Math.min(MAX_GEN_PER_FRAME, missing.length); i++) {
      this.ensureChunk(missing[i].cx, missing[i].cz);
    }

    // Rebuild dirty meshes, nearest first, rate-limited.
    const dirty = [];
    for (const ch of this.chunks.values()) {
      if (ch.dirty) {
        const dx = ch.cx - pcx, dz = ch.cz - pcz;
        dirty.push({ ch, d: dx * dx + dz * dz });
      }
    }
    dirty.sort((a, b) => a.d - b.d);
    const MAX_REBUILDS_PER_FRAME = 4;
    for (let i = 0; i < Math.min(MAX_REBUILDS_PER_FRAME, dirty.length); i++) {
      dirty[i].ch.buildMesh();
    }

    // Unload far chunks.
    const unload = viewDist + 2;
    for (const [k, ch] of this.chunks) {
      const ddx = ch.cx - pcx, ddz = ch.cz - pcz;
      if (ddx * ddx + ddz * ddz > unload * unload) {
        ch.dispose();
        this.chunks.delete(k);
      }
    }
  }

  // Convert in-memory edits to a JSON-friendly shape for localStorage.
  serializeEdits() {
    const out = {};
    for (const [k, edits] of this.edits) out[k] = Array.from(edits.entries());
    return out;
  }

  loadEdits(data) {
    this.edits.clear();
    for (const [k, arr] of Object.entries(data || {})) {
      this.edits.set(k, new Map(arr));
    }
  }
}

class Chunk {
  constructor(world, cx, cz) {
    this.world = world;
    this.cx = cx;
    this.cz = cz;
    this.blocks = new Uint8Array(CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE);
    this.mesh = null;
    this.transMesh = null;
    this.dirty = false;
  }

  _idx(x, y, z) { return y * CHUNK_SIZE * CHUNK_SIZE + z * CHUNK_SIZE + x; }

  getLocal(x, y, z) {
    if (x < 0 || x >= CHUNK_SIZE || z < 0 || z >= CHUNK_SIZE || y < 0 || y >= CHUNK_HEIGHT) {
      // Defer to world for cross-chunk lookups.
      return this.world.getBlock(this.cx * CHUNK_SIZE + x, y, this.cz * CHUNK_SIZE + z);
    }
    return this.blocks[this._idx(x, y, z)];
  }

  setLocal(x, y, z, id) {
    this.blocks[this._idx(x, y, z)] = id;
  }

  generate() {
    const { perlin, seed } = this.world;
    const baseX = this.cx * CHUNK_SIZE;
    const baseZ = this.cz * CHUNK_SIZE;

    // Heightmap pass.
    const heights = new Int32Array(CHUNK_SIZE * CHUNK_SIZE);
    for (let z = 0; z < CHUNK_SIZE; z++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        const wx = baseX + x, wz = baseZ + z;
        const n = perlin.fbm(wx * 0.015, wz * 0.015, 5);
        const h = Math.floor(SEA_LEVEL + n * 18 + 8);
        heights[z * CHUNK_SIZE + x] = Math.max(2, Math.min(CHUNK_HEIGHT - 1, h));
      }
    }

    // Block placement pass.
    for (let z = 0; z < CHUNK_SIZE; z++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        const h = heights[z * CHUNK_SIZE + x];
        for (let y = 0; y <= h; y++) {
          let id;
          if (y === 0)            id = BLOCKS.STONE;
          else if (y < h - 3)     id = BLOCKS.STONE;
          else if (y < h)         id = BLOCKS.DIRT;
          else if (h <= SEA_LEVEL + 1) id = BLOCKS.SAND;
          else                    id = BLOCKS.GRASS;
          this.setLocal(x, y, z, id);
        }
      }
    }

    // Trees — deterministic, only on grass, away from chunk edges to avoid clipping.
    for (let z = 2; z < CHUNK_SIZE - 2; z++) {
      for (let x = 2; x < CHUNK_SIZE - 2; x++) {
        const h = heights[z * CHUNK_SIZE + x];
        if (h <= SEA_LEVEL + 1) continue;
        if (this.getLocal(x, h, z) !== BLOCKS.GRASS) continue;
        const wx = baseX + x, wz = baseZ + z;
        const r = hash2(wx, wz, seed);
        if (r < 0.012) {
          const height = 4 + Math.floor(hash2(wx, wz, seed + 17) * 3);
          this._placeTree(x, h + 1, z, height);
        }
      }
    }
  }

  _placeTree(x, y, z, height) {
    for (let i = 0; i < height; i++) {
      if (y + i < CHUNK_HEIGHT) this.setLocal(x, y + i, z, BLOCKS.WOOD);
    }
    const top = y + height - 1;
    for (let dy = -2; dy <= 1; dy++) {
      const r = dy <= -1 ? 2 : 1;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (dx === 0 && dz === 0 && dy < 1) continue;
          const lx = x + dx, ly = top + dy, lz = z + dz;
          if (lx < 0 || lx >= CHUNK_SIZE) continue;
          if (lz < 0 || lz >= CHUNK_SIZE) continue;
          if (ly < 0 || ly >= CHUNK_HEIGHT) continue;
          if (this.blocks[this._idx(lx, ly, lz)] === BLOCKS.AIR) {
            this.setLocal(lx, ly, lz, BLOCKS.LEAVES);
          }
        }
      }
    }
  }

  buildMesh() {
    this.dirty = false;

    const opaque = { pos: [], nrm: [], col: [], idx: [], vi: 0 };
    const trans  = { pos: [], nrm: [], col: [], idx: [], vi: 0 };

    const baseX = this.cx * CHUNK_SIZE;
    const baseZ = this.cz * CHUNK_SIZE;

    for (let y = 0; y < CHUNK_HEIGHT; y++) {
      for (let z = 0; z < CHUNK_SIZE; z++) {
        for (let x = 0; x < CHUNK_SIZE; x++) {
          const id = this.blocks[this._idx(x, y, z)];
          if (id === BLOCKS.AIR) continue;
          const def = BLOCK_DEFS[id];
          const isTrans = def.transparent;

          for (const f of FACES) {
            const nx = x + f.d[0], ny = y + f.d[1], nz = z + f.d[2];
            let neighbor;
            if (nx < 0 || nx >= CHUNK_SIZE || nz < 0 || nz >= CHUNK_SIZE) {
              neighbor = this.world.getBlock(baseX + nx, ny, baseZ + nz);
            } else if (ny < 0 || ny >= CHUNK_HEIGHT) {
              neighbor = BLOCKS.AIR;
            } else {
              neighbor = this.blocks[this._idx(nx, ny, nz)];
            }
            // Cull face if neighbor is opaque, or if it's the same transparent block.
            if (!isTransparent(neighbor)) continue;
            if (isTrans && neighbor === id) continue;

            const base = def.colors[f.face];
            const r = base[0] * f.shade;
            const g = base[1] * f.shade;
            const b = base[2] * f.shade;

            const buf = isTrans ? trans : opaque;
            for (const v of f.v) {
              buf.pos.push(x + v[0], y + v[1], z + v[2]);
              buf.nrm.push(f.n[0], f.n[1], f.n[2]);
              buf.col.push(r, g, b);
            }
            buf.idx.push(buf.vi, buf.vi + 1, buf.vi + 2, buf.vi, buf.vi + 2, buf.vi + 3);
            buf.vi += 4;
          }
        }
      }
    }

    this._installMesh('mesh',      opaque, this.world.opaqueMat);
    this._installMesh('transMesh', trans,  this.world.transMat);
  }

  _installMesh(slot, buf, material) {
    if (this[slot]) {
      this.world.scene.remove(this[slot]);
      this[slot].geometry.dispose();
      this[slot] = null;
    }
    if (buf.pos.length === 0) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(buf.pos, 3));
    geo.setAttribute('normal',   new THREE.Float32BufferAttribute(buf.nrm, 3));
    geo.setAttribute('color',    new THREE.Float32BufferAttribute(buf.col, 3));
    geo.setIndex(buf.idx);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(this.cx * CHUNK_SIZE, 0, this.cz * CHUNK_SIZE);
    this.world.scene.add(mesh);
    this[slot] = mesh;
  }

  dispose() {
    if (this.mesh)      { this.world.scene.remove(this.mesh);      this.mesh.geometry.dispose(); }
    if (this.transMesh) { this.world.scene.remove(this.transMesh); this.transMesh.geometry.dispose(); }
  }
}
