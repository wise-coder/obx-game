import * as THREE from 'three';

const SHALLOW = -0.8;

function hullShape(inset = 0) {
  const s = new THREE.Shape();
  const w = 1.0 - inset;
  s.moveTo(-2.6 + inset, -w);
  s.lineTo(1.2 - inset, -w);
  s.quadraticCurveTo(2.6 - inset * 2, -w + 0.1, 3.2 - inset * 2.2, 0);
  s.quadraticCurveTo(2.6 - inset * 2, w - 0.1, 1.2 - inset, w);
  s.lineTo(-2.6 + inset, w);
  s.lineTo(-2.6 + inset, -w);
  return s;
}

function buildSkiff({ hull, stripe, trim }) {
  const g = new THREE.Group();
  const M = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...extra });
  const add = (geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };

  const outer = hullShape(0);
  const ring = hullShape(0);
  ring.holes.push(hullShape(0.13));
  const walls = new THREE.ExtrudeGeometry(ring, { depth: 0.85, bevelEnabled: false });
  walls.rotateX(-Math.PI / 2);
  add(walls, M(hull));
  const band = new THREE.ExtrudeGeometry(ring, { depth: 0.12, bevelEnabled: false });
  band.rotateX(-Math.PI / 2);
  add(band, M(stripe), 0, 0.85, 0).scale.set(1.002, 1, 1.002);
  const bottom = new THREE.ExtrudeGeometry(outer, { depth: 0.28, bevelEnabled: false });
  bottom.rotateX(-Math.PI / 2);
  add(bottom, M(0xd9d4c7, { roughness: 0.8 }));

  // console + windscreen + wheel
  add(new THREE.BoxGeometry(0.6, 0.85, 0.9), M(hull), 0.25, 0.7, 0);
  const glass = add(new THREE.BoxGeometry(0.05, 0.45, 0.88), M(0x9fd3e6, { transparent: true, opacity: 0.45, roughness: 0.05 }), 0.5, 1.33, 0);
  glass.rotation.z = 0.35;
  glass.castShadow = false;
  const wheel = add(new THREE.TorusGeometry(0.16, 0.025, 6, 16), M(0x222222), -0.07, 1.15, 0);
  wheel.rotation.y = Math.PI / 2;
  wheel.rotation.x = 0.5;
  // seats
  add(new THREE.BoxGeometry(0.5, 0.42, 0.75), M(trim), -0.6, 0.49, 0);
  add(new THREE.BoxGeometry(0.55, 0.36, 1.5), M(trim), 1.55, 0.46, 0);
  add(new THREE.BoxGeometry(0.5, 0.34, 1.3), M(trim), -1.95, 0.45, 0);
  // outboard motor
  add(new THREE.BoxGeometry(0.55, 0.75, 0.45), M(0x1b1b1b, { roughness: 0.35 }), -2.85, 1.0, 0);
  add(new THREE.BoxGeometry(0.2, 0.9, 0.12), M(0x2a2a2a), -2.85, 0.25, 0);
  // nav lights + cleats
  add(new THREE.SphereGeometry(0.05, 8, 6), M(0xff3b3b, { emissive: 0xff2020 }), 2.4, 0.98, -0.62);
  add(new THREE.SphereGeometry(0.05, 8, 6), M(0x3bff6b, { emissive: 0x20ff50 }), 2.4, 0.98, 0.62);
  return g;
}

class Wake {
  constructor(scene) {
    this.items = [];
    const geo = new THREE.CircleGeometry(1, 16);
    geo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 46; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false;
      m.renderOrder = 2;
      scene.add(m);
      this.items.push({ m, life: 0 });
    }
    this.i = 0;
    this.timer = 0;
  }
  update(dt, boat) {
    const sp = Math.abs(boat.speed);
    this.timer -= dt;
    if (sp > 2.5 && this.timer <= 0) {
      this.timer = 0.045;
      const f = boat.forward();
      for (const side of [-1, 1]) {
        const it = this.items[this.i++ % this.items.length];
        it.life = 1.6;
        it.max = 1.6;
        it.m.visible = true;
        it.m.position.set(boat.pos.x - f.x * 2.6 - f.z * side * 0.6, 0.04, boat.pos.z - f.z * 2.6 + f.x * side * 0.6);
        it.op = Math.min(0.55, sp / 25);
      }
    }
    for (const it of this.items) {
      if (it.life <= 0) continue;
      it.life -= dt;
      const t = 1 - it.life / it.max;
      it.m.scale.setScalar(0.5 + t * 3.2);
      it.m.material.opacity = it.op * (1 - t);
      if (it.life <= 0) it.m.visible = false;
    }
  }
}

export class Boat {
  constructor(scene, world, opts = {}) {
    this.world = world;
    this.opts = { hull: 0xf4f1ea, stripe: 0x1d6f8c, trim: 0xd9a441, maxSpeed: 21, accel: 7.5, ...opts };
    this.mesh = buildSkiff(this.opts);
    scene.add(this.mesh);
    this.pos = new THREE.Vector3();
    this.heading = 0;
    this.speed = 0;
    this.steer = 0;
    this.pitch = 0;
    this.roll = 0;
    this.phase = Math.random() * 10;
    this.bumped = 0;
    this.wake = new Wake(scene);
    this.seats = {
      driver: new THREE.Vector3(-0.6, 0.72, 0),
      p1: new THREE.Vector3(1.55, 0.66, 0.4),
      p2: new THREE.Vector3(1.55, 0.66, -0.4),
      p3: new THREE.Vector3(-1.95, 0.64, 0.25),
    };
  }

  forward() { return new THREE.Vector3(Math.cos(this.heading), 0, -Math.sin(this.heading)); }

  place(x, z, heading) {
    this.pos.set(x, 0, z);
    this.heading = heading;
    this.speed = 0;
    this.steer = 0;
    this.pathIndex = null;
    this.sync(0);
  }

  seat(char, key) {
    const s = this.seats[key];
    this.mesh.add(char);
    char.visible = true;
    char.position.set(s.x, s.y - 0.9, s.z);
    char.rotation.set(0, Math.PI / 2, 0);
  }

  update(dt, ctl, t) {
    const { throttle = 0, steer = 0 } = ctl;
    const max = this.opts.maxSpeed;
    if (throttle > 0) this.speed += throttle * this.opts.accel * dt;
    else if (throttle < 0) this.speed += throttle * (this.speed > 0 ? 14 : 4) * dt;
    this.speed *= 1 - (throttle === 0 ? 0.7 : 0.12) * dt;
    this.speed = THREE.MathUtils.clamp(this.speed, -5, max);

    this.steer += (steer - this.steer) * Math.min(1, dt * 5);
    const sf = THREE.MathUtils.clamp(Math.abs(this.speed) / 6, 0, 1);
    this.heading += this.steer * 1.35 * sf * Math.sign(this.speed || 1) * (1 - 0.3 * Math.abs(this.speed) / max) * dt;

    const f = this.forward();
    const nx = this.pos.x + f.x * this.speed * dt, nz = this.pos.z + f.z * this.speed * dt;
    const dirSign = Math.sign(this.speed) || 1;
    const bx = nx + f.x * 3.0 * dirSign, bz = nz + f.z * 3.0 * dirSign;
    this.bumped = Math.max(0, this.bumped - dt);
    if (this.world.groundAt(bx, bz) > SHALLOW || this.world.groundAt(nx, nz) > SHALLOW) {
      if (Math.abs(this.speed) > 4) this.bumped = 0.6;
      this.speed *= -0.25;
    } else {
      this.pos.x = nx;
      this.pos.z = nz;
    }

    const targetPitch = 0.07 * (this.speed / max) + (throttle > 0 && this.speed < max * 0.6 ? 0.03 : 0);
    this.pitch += (targetPitch - this.pitch) * Math.min(1, dt * 3);
    this.roll += (-this.steer * 0.12 * sf - this.roll) * Math.min(1, dt * 4);
    this.sync(t);
    this.wake.update(dt, this);
  }

  sync(t) {
    const bob = Math.sin(t * 1.6 + this.phase) * 0.05;
    this.mesh.position.set(this.pos.x, -0.15 + bob, this.pos.z);
    this.mesh.rotation.set(this.roll + Math.sin(t * 1.1 + this.phase) * 0.02, this.heading, this.pitch + Math.sin(t * 1.3 + this.phase) * 0.015, 'YXZ');
  }

  // follow a list of waypoints at a cruising speed (used for tailing and racing)
  followPath(dt, path, speed, t) {
    if (this.pathIndex == null) this.pathIndex = 0;
    // advance past waypoints we've reached, then steer at the current one
    while (this.pathIndex < path.length - 1 && Math.hypot(path[this.pathIndex].x - this.pos.x, path[this.pathIndex].z - this.pos.z) < 16) this.pathIndex++;
    const wp = path[this.pathIndex];
    const want = Math.atan2(-(wp.z - this.pos.z), wp.x - this.pos.x);
    let diff = Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading));
    const ahead = (a, d) => this.world.groundAt(this.pos.x + Math.cos(a) * d, this.pos.z - Math.sin(a) * d);
    if (ahead(this.heading, 18) > -1.5) diff = ahead(this.heading + 0.6, 18) < ahead(this.heading - 0.6, 18) ? 1 : -1;
    const throttle = this.speed < speed ? 1 : 0;
    this.update(dt, { throttle, steer: THREE.MathUtils.clamp(diff * 2, -1, 1) }, t);
    // arrived only when the FINAL waypoint is reached
    return this.pathIndex === path.length - 1 && Math.hypot(wp.x - this.pos.x, wp.z - this.pos.z) < 18;
  }

  // simple pursuit AI with shallow-water avoidance
  chase(dt, target, t) {
    const depthAhead = (a, d) => this.world.groundAt(this.pos.x + Math.cos(a) * d, this.pos.z - Math.sin(a) * d);
    const want = Math.atan2(-(target.z - this.pos.z), target.x - this.pos.x);
    let diff = Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading));
    if (depthAhead(this.heading, 22) > -1.5 || depthAhead(this.heading, 10) > -1.5) {
      const l = depthAhead(this.heading + 0.6, 22), r = depthAhead(this.heading - 0.6, 22);
      diff = l < r ? 1 : -1;
    }
    this.update(dt, { throttle: 1, steer: THREE.MathUtils.clamp(diff * 2, -1, 1) }, t);
  }
}
