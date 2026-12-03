import * as THREE from 'three';

const beamGeo = new THREE.CylinderGeometry(1.1, 1.1, 60, 24, 1, true).translate(0, 30, 0);
const ringGeo = new THREE.TorusGeometry(2.2, 0.12, 8, 40).rotateX(Math.PI / 2);

// Glowing objective beacons. Several can be shown at once.
export class Markers {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.pool = [];
    this.active = [];
  }
  _make() {
    const g = new THREE.Group();
    const bm = new THREE.MeshBasicMaterial({ color: 0xffc94d, transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
    const beam = new THREE.Mesh(beamGeo, bm);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffc94d, fog: false }));
    g.add(beam, ring);
    g.userData = { beam, ring };
    this.scene.add(g);
    return g;
  }
  show(points) {
    this.clear();
    for (const p of points) {
      const g = this.pool.pop() || this._make();
      g.visible = true;
      g.position.set(p.x, Math.max(this.world.groundAt(p.x, p.z), 0) + 0.08, p.z);
      g.userData.point = p;
      this.active.push(g);
    }
  }
  clear() {
    for (const g of this.active) { g.visible = false; this.pool.push(g); }
    this.active = [];
  }
  get points() { return this.active.map((g) => g.userData.point); }
  update(t) {
    for (const g of this.active) {
      const s = 1 + Math.sin(t * 3) * 0.12;
      g.userData.ring.scale.set(s, 1, s);
      g.userData.beam.material.opacity = 0.2 + Math.sin(t * 2) * 0.06;
    }
  }
}

// Floating channel-marker gates for the boat course.
export class RingCourse {
  constructor(scene, points) {
    this.scene = scene;
    this.points = points;
    this.index = 0;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.rings = points.map((p, i) => {
      const next = points[i + 1] || points[i - 1];
      const g = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color: 0xff8a2a, emissive: 0xff6a00, emissiveIntensity: 0.6 });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.3, 10, 40), mat);
      ring.position.y = 2.4;
      g.add(ring);
      for (const side of [-1, 1]) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 1.6, 10), new THREE.MeshStandardMaterial({ color: side < 0 ? 0xd62828 : 0x2a9d4f }));
        b.position.set(side * 3.8, 0.4, 0);
        b.castShadow = true;
        g.add(b);
      }
      g.position.set(p.x, 0, p.z);
      g.rotation.y = Math.atan2(next.x - p.x, next.z - p.z);
      this.group.add(g);
      return { g, mat };
    });
  }
  update(t, boatPos) {
    this.rings.forEach((r, i) => {
      const cur = i === this.index;
      r.g.visible = i >= this.index;
      r.mat.emissiveIntensity = cur ? 0.9 + Math.sin(t * 6) * 0.4 : 0.15;
      r.g.position.y = Math.sin(t * 1.5 + i) * 0.1;
    });
    const p = this.points[this.index];
    if (p && Math.hypot(boatPos.x - p.x, boatPos.z - p.z) < 5.5) {
      this.index++;
      return true;
    }
    return false;
  }
  get done() { return this.index >= this.points.length; }
  dispose() { this.scene.remove(this.group); }
}
