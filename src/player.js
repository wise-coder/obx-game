import * as THREE from 'three';
import { createCharacter, animateCharacter } from './character.js';
import { down, consumePressed } from './input.js';

const DEEP = -1.1;      // deeper than this you can't wade
const STEP = 0.9;       // max step-up height

export class Player {
  constructor(scene, world) {
    this.world = world;
    this.scene = scene;
    this.char = createCharacter({ role: 'wes',  skin: 0xc98d63, shirt: 0x2f6e8e, pants: 0xcbb48a, hair: 0x6b4a2b, hairStyle: 'messy', shoes: 0xe8e2d4 });
    scene.add(this.char);
    this.pos = new THREE.Vector3();
    this.yaw = 0;
    this.vy = 0;
    this.speed = 0;
    this.vel = new THREE.Vector2();
    this.onGround = true;
    this.inBoat = null;
  }

  place(x, z, yaw = 0) {
    this.pos.set(x, this.world.groundAt(x, z), z);
    this.yaw = yaw;
    this.vy = 0;
    this.vel.set(0, 0);
    this.sync(0);
  }

  enterBoat(boat) {
    this.inBoat = boat;
    boat.mesh.add(this.char);
    const s = boat.seats.driver;
    this.char.position.set(s.x, s.y - 0.9, s.z);
    this.char.rotation.set(0, Math.PI / 2, 0);
  }

  exitBoat(x, z) {
    const boat = this.inBoat;
    this.inBoat = null;
    this.scene.add(this.char);
    const dx = x - boat.pos.x, dz = z - boat.pos.z;
    this.place(x, z, Math.atan2(dx, dz));
  }

  update(dt, camYaw) {
    if (this.inBoat) { animateCharacter(this.char, dt, 0, 'sit'); return; }
    let mx = 0, mz = 0;
    if (down('KeyW', 'ArrowUp')) mz += 1;
    if (down('KeyS', 'ArrowDown')) mz -= 1;
    if (down('KeyA', 'ArrowLeft')) mx -= 1;
    if (down('KeyD', 'ArrowRight')) mx += 1;

    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
    const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    let wx = fx * mz + rx * mx, wz = fz * mz + rz * mx;
    const len = Math.hypot(wx, wz);
    const ground = this.world.groundAt(this.pos.x, this.pos.z);
    const wading = ground < -0.2;
    let target = down('ShiftLeft', 'ShiftRight') ? 7.0 : 3.0;
    if (wading) target *= 0.55;
    if (len > 0) { wx /= len; wz /= len; } else target = 0;

    const k = 1 - Math.exp(-dt * (len > 0 ? 10 : 14));
    this.vel.x += (wx * target - this.vel.x) * k;
    this.vel.y += (wz * target - this.vel.y) * k;
    this.speed = this.vel.length();

    if (len > 0) {
      const want = Math.atan2(wx, wz);
      let d = want - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * Math.min(1, dt * 12);
    }

    // horizontal move with per-axis fallback so you slide along edges
    const tryMove = (nx, nz) => {
      const g = this.world.groundAt(nx, nz);
      if (g < DEEP) return false;
      if (g - this.pos.y > STEP && this.onGround) return false;
      return true;
    };
    const nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.y * dt;
    if (tryMove(nx, nz)) { this.pos.x = nx; this.pos.z = nz; }
    else if (tryMove(nx, this.pos.z)) { this.pos.x = nx; this.vel.y = 0; }
    else if (tryMove(this.pos.x, nz)) { this.pos.z = nz; this.vel.x = 0; }
    else this.vel.set(0, 0);
    this.world.resolve(this.pos, 0.35);

    // vertical
    const g = this.world.groundAt(this.pos.x, this.pos.z);
    if (this.onGround && consumePressed('Space') && !wading) { this.vy = 5.2; this.onGround = false; }
    this.vy -= 16 * dt;
    this.pos.y += this.vy * dt;
    if (this.onGround && this.pos.y - g < 0.35 && this.vy <= 0) this.pos.y = g;
    if (this.pos.y <= g) { this.pos.y = g; this.vy = 0; this.onGround = true; }
    else if (this.pos.y - g > 0.35) this.onGround = false;

    this.sync(dt);
  }

  sync(dt) {
    this.char.position.copy(this.pos);
    this.char.rotation.set(0, this.yaw, 0);
    animateCharacter(this.char, dt, this.speed);
  }

  // world-space point to aim the camera at
  focus(out) {
    if (this.inBoat) return out.copy(this.inBoat.pos).setY(2.2);
    return out.copy(this.pos).setY(this.pos.y + 1.6);
  }
}
