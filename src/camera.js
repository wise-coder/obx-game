import * as THREE from 'three';

const clamp = THREE.MathUtils.clamp;

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.yaw = Math.PI;
    this.pitch = 0.3;
    this.dist = 6.5;
    this.curDist = 6.5;
    this.target = new THREE.Vector3();
    this.idle = 10;
    this.first = true;
  }

  snapBehind(facingYaw) {
    this.yaw = facingYaw + Math.PI;
    this.first = true;
  }

  update(dt, input, focus, world, opts = {}) {
    const { mouseDX: mdx, mouseDY: mdy } = input;
    if (mdx || mdy) this.idle = 0; else this.idle += dt;
    this.yaw -= mdx * 0.0026;
    this.pitch = clamp(this.pitch + mdy * 0.0022, -0.2, 1.25);
    if (input.wheel) this.dist = clamp(this.dist + input.wheel * 0.004, 3, 18);

    if (opts.autoYaw !== undefined && this.idle > 1.0) {
      let d = opts.autoYaw - this.yaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * Math.min(1, dt * 1.8);
    }
    const want = opts.inBoat ? Math.max(this.dist, 11) : this.dist;
    this.curDist += (want - this.curDist) * Math.min(1, dt * 4);

    if (this.first || this.target.distanceTo(focus) > 40) { this.target.copy(focus); this.first = false; }
    else this.target.lerp(focus, 1 - Math.exp(-dt * 12));

    const cp = Math.cos(this.pitch);
    const ox = Math.sin(this.yaw) * cp, oy = Math.sin(this.pitch), oz = Math.cos(this.yaw) * cp;
    // pull the camera in front of walls (buildings, rocks) instead of clipping inside them
    let dist = this.curDist;
    if (!opts.inBoat) {
      for (let s = 0.6; s < dist; s += 0.25) {
        if (this.target.y + oy * s < 9 && world.blocked(this.target.x + ox * s, this.target.z + oz * s, 0.25)) {
          dist = Math.max(1.2, s - 0.4);
          break;
        }
      }
    }
    if (dist < this.shown || this.shown === undefined) this.shown = dist;
    else this.shown += (dist - this.shown) * Math.min(1, dt * 3);
    const pos = new THREE.Vector3(
      this.target.x + ox * this.shown,
      this.target.y + oy * this.shown,
      this.target.z + oz * this.shown,
    );
    const floor = Math.max(world.groundAt(pos.x, pos.z), 0) + 0.6;
    if (pos.y < floor) pos.y = floor;
    this.camera.position.copy(pos);
    this.camera.lookAt(this.target);
  }
}
