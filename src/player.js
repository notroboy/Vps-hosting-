// First-person controller: pointer-lock look, WASD + gravity + AABB collision,
// voxel raycast for block targeting.
import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { isSolid } from './blocks.js';

const PLAYER_WIDTH  = 0.6;
const PLAYER_HEIGHT = 1.8;
const EYE_HEIGHT    = 1.62;

const GRAVITY      = 28;
const JUMP_SPEED   = 9;
const WALK_SPEED   = 5;
const SPRINT_SPEED = 8;
const FLY_SPEED    = 12;

const REACH = 6;

export class Player {
  constructor(camera, domElement, world) {
    this.camera   = camera;
    this.world    = world;
    this.controls = new PointerLockControls(camera, domElement);

    this.position = new THREE.Vector3(0, 60, 0);
    this.velocity = new THREE.Vector3();
    this.onGround = false;
    this.flying   = false;
    this.keys     = {};
    this.jumpPressed = false;

    addEventListener('keydown', e => {
      this.keys[e.code] = true;
      if (e.code === 'KeyF' && !e.repeat) {
        this.flying = !this.flying;
        this.velocity.y = 0;
      }
      if (e.code === 'Space' && !e.repeat) this.jumpPressed = true;
    });
    addEventListener('keyup', e => { this.keys[e.code] = false; });
  }

  // Place the player on top of the highest non-air block at (x, z).
  spawnOnSurface(x = 0.5, z = 0.5) {
    let y = 79;
    while (y > 0 && this.world.getBlock(Math.floor(x), y, Math.floor(z)) === 0) y--;
    this.position.set(x, y + 1.01, z);
    this.velocity.set(0, 0, 0);
  }

  update(dt) {
    // Build local move from camera yaw.
    const forwardAxis = (this.keys['KeyW'] ? 1 : 0) - (this.keys['KeyS'] ? 1 : 0);
    const rightAxis   = (this.keys['KeyD'] ? 1 : 0) - (this.keys['KeyA'] ? 1 : 0);
    const sprint      = this.keys['ShiftLeft'] || this.keys['ShiftRight'];
    const speed       = this.flying ? FLY_SPEED : (sprint && !this.keys['ControlLeft'] ? SPRINT_SPEED : WALK_SPEED);

    const fv = new THREE.Vector3();
    this.camera.getWorldDirection(fv);
    fv.y = 0; fv.normalize();
    // right = forward × up  (so when forward = -Z, right = +X)
    const rv = new THREE.Vector3(-fv.z, 0, fv.x);

    const move = new THREE.Vector3();
    move.addScaledVector(fv, forwardAxis);
    move.addScaledVector(rv, rightAxis);
    if (move.lengthSq() > 0) move.normalize();
    move.multiplyScalar(speed);

    this.velocity.x = move.x;
    this.velocity.z = move.z;

    if (this.flying) {
      let vy = 0;
      if (this.keys['Space'])       vy += 1;
      if (this.keys['ShiftLeft'] || this.keys['ControlLeft']) vy -= 1;
      this.velocity.y = vy * FLY_SPEED;
    } else {
      this.velocity.y -= GRAVITY * dt;
      if (this.onGround && this.jumpPressed) {
        this.velocity.y = JUMP_SPEED;
      }
    }
    this.jumpPressed = false;

    // Move axis-by-axis so sliding along walls works naturally.
    this._moveAxis('x', this.velocity.x * dt);
    const yHit = this._moveAxis('y', this.velocity.y * dt);
    this.onGround = yHit && this.velocity.y < 0;
    if (yHit) this.velocity.y = 0;
    this._moveAxis('z', this.velocity.z * dt);

    this.camera.position.set(
      this.position.x,
      this.position.y + EYE_HEIGHT,
      this.position.z,
    );
  }

  // Move along a single axis up to delta, in small steps small enough that we
  // never tunnel through a 1m block.
  _moveAxis(axis, delta) {
    if (delta === 0) return false;
    const STEP = 0.2;
    const sign = Math.sign(delta);
    let remaining = Math.abs(delta);
    let collided = false;
    while (remaining > 0) {
      const step = Math.min(STEP, remaining) * sign;
      this.position[axis] += step;
      if (this._collides()) {
        this.position[axis] -= step;
        collided = true;
        break;
      }
      remaining -= Math.abs(step);
    }
    return collided;
  }

  _collides() {
    const p = this.position;
    const hw = PLAYER_WIDTH / 2;
    const minX = Math.floor(p.x - hw);
    const maxX = Math.floor(p.x + hw);
    const minY = Math.floor(p.y);
    const maxY = Math.floor(p.y + PLAYER_HEIGHT);
    const minZ = Math.floor(p.z - hw);
    const maxZ = Math.floor(p.z + hw);
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          if (isSolid(this.world.getBlock(x, y, z))) return true;
        }
      }
    }
    return false;
  }

  raycast(maxDist = REACH) {
    const origin = this.camera.position.clone();
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    return voxelRaycast(this.world, origin, dir, maxDist);
  }

  aabbContains(x, y, z) {
    // Does the 1x1x1 block at (x, y, z) overlap the player AABB?
    const p = this.position;
    const hw = PLAYER_WIDTH / 2;
    return (
      x + 1 > p.x - hw && x < p.x + hw &&
      y + 1 > p.y      && y < p.y + PLAYER_HEIGHT &&
      z + 1 > p.z - hw && z < p.z + hw
    );
  }
}

// Amanatides & Woo voxel traversal. Returns the first solid block hit, with
// `normal` set to the outward normal of the entry face (so a placement at
// hit + normal lands flush against that face).
export function voxelRaycast(world, origin, dir, maxDist) {
  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);

  const stepX = dir.x > 0 ? 1 : (dir.x < 0 ? -1 : 0);
  const stepY = dir.y > 0 ? 1 : (dir.y < 0 ? -1 : 0);
  const stepZ = dir.z > 0 ? 1 : (dir.z < 0 ? -1 : 0);

  const tDeltaX = stepX !== 0 ? Math.abs(1 / dir.x) : Infinity;
  const tDeltaY = stepY !== 0 ? Math.abs(1 / dir.y) : Infinity;
  const tDeltaZ = stepZ !== 0 ? Math.abs(1 / dir.z) : Infinity;

  let tMaxX = stepX !== 0
    ? (stepX > 0 ? (x + 1 - origin.x) : (origin.x - x)) * tDeltaX
    : Infinity;
  let tMaxY = stepY !== 0
    ? (stepY > 0 ? (y + 1 - origin.y) : (origin.y - y)) * tDeltaY
    : Infinity;
  let tMaxZ = stepZ !== 0
    ? (stepZ > 0 ? (z + 1 - origin.z) : (origin.z - z)) * tDeltaZ
    : Infinity;

  let normal = null;
  let t = 0;

  // First, in case we already start inside a solid block (e.g. inside a wall).
  if (isSolid(world.getBlock(x, y, z))) return { x, y, z, normal: [0, 1, 0] };

  while (t <= maxDist) {
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      x += stepX; t = tMaxX; tMaxX += tDeltaX; normal = [-stepX, 0, 0];
    } else if (tMaxY < tMaxZ) {
      y += stepY; t = tMaxY; tMaxY += tDeltaY; normal = [0, -stepY, 0];
    } else {
      z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; normal = [0, 0, -stepZ];
    }
    if (isSolid(world.getBlock(x, y, z))) {
      return { x, y, z, normal };
    }
  }
  return null;
}
