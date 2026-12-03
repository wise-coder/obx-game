import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { heightAt, buildTerrainMesh, ISLANDS, findShore, SEA_FLOOR, BLUE_HOLE } from './terrain.js';
import { rng } from './noise.js';

const mats = new Map();
export function mat(color, extra) {
  const key = color + '|' + (extra ? JSON.stringify(extra) : '');
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...extra });
    mats.set(key, m);
  }
  return m;
}
function mesh(geo, color, extra) {
  const m = new THREE.Mesh(geo, mat(color, extra));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
const box = (w, h, d, color, extra) => mesh(new THREE.BoxGeometry(w, h, d), color, extra);
const cyl = (rt, rb, h, seg, color, extra) => mesh(new THREE.CylinderGeometry(rt, rb, h, seg), color, extra);
const dirOf = (a) => ({ x: Math.cos(a), z: Math.sin(a) });
const add = (p, d, s) => ({ x: p.x + d.x * s, z: p.z + d.z * s });
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function makeWaterNormals(size = 256) {
  const data = new Uint8Array(size * size * 4);
  const waves = [[3, 1, 1, 0], [1, 4, 0.8, 1.3], [-5, 2, 0.5, 2.1], [7, -3, 0.35, 0.4], [2, 9, 0.25, 4.0], [-11, 5, 0.15, 2.7], [13, 11, 0.1, 5.1], [-17, -6, 0.07, 1.1]];
  const k = 0.016;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      let du = 0, dv = 0;
      for (const [kx, ky, a, ph] of waves) {
        const c = Math.cos(2 * Math.PI * (kx * u + ky * v) + ph) * a * 2 * Math.PI;
        du += c * kx; dv += c * ky;
      }
      let nx = -du * k, ny = -dv * k, nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l; ny /= l; nz /= l;
      const i = (y * size + x) * 4;
      data[i] = (nx * 0.5 + 0.5) * 255; data[i + 1] = (ny * 0.5 + 0.5) * 255; data[i + 2] = (nz * 0.5 + 0.5) * 255; data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export class World {
  constructor(scene, renderer) {
    this.scene = scene;
    this.colliders = [];
    this.platforms = [];
    this.keepClear = [];
    this.places = {};
    this.sunDir = new THREE.Vector3(-0.45, 0.62, 0.4).normalize();
    this.rand = rng(1337);
    this.lamps = [];
    this.mood = 'day';
    this.exposure = 1.05;

    this._sky(renderer);
    this._lights();
    this.terrain = buildTerrainMesh();
    scene.add(this.terrain);
    this._water();
    this._layout();
    this._vegetation();
    this._clouds();
  }

  // ---------- queries ----------
  _local(p, x, z) {
    const dx = x - p.x, dz = z - p.z;
    return [dx * p.c - dz * p.s, dx * p.s + dz * p.c];
  }
  groundAt(x, z) {
    let h = heightAt(x, z);
    for (const p of this.platforms) {
      const [lx, lz] = this._local(p, x, z);
      if (Math.abs(lx) <= p.hw && Math.abs(lz) <= p.hd && p.top > h) h = p.top;
    }
    return h;
  }
  blocked(x, z, r = 0.35) {
    for (const c of this.colliders) {
      const [lx, lz] = this._local(c, x, z);
      if (Math.abs(lx) < c.hw + r && Math.abs(lz) < c.hd + r) return true;
    }
    return false;
  }
  resolve(pos, r = 0.35) {
    for (const c of this.colliders) {
      const [lx, lz] = this._local(c, pos.x, pos.z);
      const ox = c.hw + r - Math.abs(lx), oz = c.hd + r - Math.abs(lz);
      if (ox > 0 && oz > 0) {
        let nx = lx, nz = lz;
        if (ox < oz) nx = Math.sign(lx || 1) * (c.hw + r);
        else nz = Math.sign(lz || 1) * (c.hd + r);
        pos.x = c.x + nx * c.c + nz * c.s;
        pos.z = c.z - nx * c.s + nz * c.c;
      }
    }
  }
  addCollider(x, z, hw, hd, rot = 0) {
    this.colliders.push({ x, z, hw, hd, c: Math.cos(rot), s: Math.sin(rot) });
  }
  addPlatform(x, z, hw, hd, rot, top) {
    this.platforms.push({ x, z, hw, hd, top, c: Math.cos(rot), s: Math.sin(rot) });
  }

  // ---------- environment ----------
  _sky(renderer) {
    const uniforms = {
      top: { value: new THREE.Vector3(0.2, 0.48, 0.86) },
      horizon: { value: new THREE.Vector3(0.82, 0.91, 0.95) },
      sunDir: { value: this.sunDir },
    };
    this.skyUniforms = uniforms;
    const skyMat = new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `varying vec3 vDir;
        void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; varying vec3 vDir;
        void main(){
          vec3 d = normalize(vDir);
          float h = max(d.y, 0.0);
          vec3 col = mix(horizon, top, pow(h, 0.5));
          if (d.y < 0.0) col = mix(horizon, vec3(0.5,0.68,0.76), min(1.0, -d.y * 4.0));
          float s = max(dot(d, normalize(sunDir)), 0.0);
          col += vec3(1.0,0.92,0.75) * (pow(s, 900.0) * 4.0 + pow(s, 14.0) * 0.28);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 16), skyMat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -1;
    this.scene.add(this.sky);

    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat));
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.scene.environment = pmrem.fromScene(envScene, 0.02).texture;
    this.scene.environmentIntensity = 0.6;
    this.scene.fog = new THREE.Fog(new THREE.Color().setRGB(0.8, 0.89, 0.94, THREE.SRGBColorSpace), 220, 1600);
  }

  _lights() {
    this.hemi = new THREE.HemisphereLight(0xcfe6ff, 0x9c8a62, 0.75);
    this.scene.add(this.hemi);
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 1; sc.far = 400;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.04;
    this.scene.add(sun, sun.target);
    this.sun = sun;
  }

  _water() {
    const tex = makeWaterNormals(256);
    tex.repeat.set(240, 240);
    this.waterTex = tex;
    const m = this.waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x1b7a90, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.8,
      normalMap: tex, normalScale: new THREE.Vector2(0.5, 0.5), envMapIntensity: 1.3,
    });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), m);
    water.rotation.x = -Math.PI / 2;
    water.receiveShadow = true;
    water.renderOrder = 1;
    this.scene.add(water);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), mat(0x24504e, { roughness: 1 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = SEA_FLOOR - 0.2;
    this.scene.add(floor);
  }

  _clouds() {
    this.clouds = [];
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x8899aa, fog: false });
    const r = rng(99);
    for (let i = 0; i < 16; i++) {
      const parts = [];
      const n = 4 + Math.floor(r() * 4);
      for (let j = 0; j < n; j++) {
        const g = new THREE.SphereGeometry(20 + r() * 22, 10, 8);
        g.translate((j - n / 2) * 24 + r() * 10, r() * 10, r() * 24 - 12);
        parts.push(g);
      }
      const c = new THREE.Mesh(mergeGeometries(parts), m);
      c.scale.set(1, 0.45, 1);
      const a = r() * Math.PI * 2, d = 500 + r() * 1300;
      c.position.set(Math.cos(a) * d, 260 + r() * 160, Math.sin(a) * d);
      this.scene.add(c);
      this.clouds.push(c);
    }
  }

  // ---------- layout of the story locations ----------
  _layout() {
    const [main, gull, shoal] = ISLANDS;
    const P = this.places;

    // Marsh Dock (south) + Calder shack + town
    const aDock = Math.PI / 2 + 0.18;
    P.homeDock = this._dock(findShore(main, aDock, 0.35), aDock, 24);
    const aHome = aDock + 0.13;
    const homeOut = dirOf(aHome);
    const home = add(findShore(main, aHome, 2.0), homeOut, -8);
    this._stiltHouse(home.x, home.z, Math.PI / 2 - aHome, 0x7fb3c8, 0x6a4b3a);
    const front = add(home, homeOut, 7.5);
    const toDock = { x: P.homeDock.start.x - front.x, z: P.homeDock.start.z - front.z };
    P.homeFront = { ...front, yaw: Math.atan2(toDock.x, toDock.z) };
    const crewMid = add(P.homeDock.start, P.homeDock.dir, -3);
    P.crewMid = crewMid;
    P.crewA = add(crewMid, P.homeDock.perp, 1.3);
    P.crewB = add(crewMid, P.homeDock.perp, -1.3);
    this._clearPath(front, crewMid, 5);
    this.keepClear.push({ ...home, r: 9 });

    const colors = [0xe9c46a, 0xf4a261, 0x9ec1a3, 0xe76f51, 0xc9d6df, 0xf1e3c6, 0xb5838d, 0x8ecae6];
    const townAngles = [-0.6, -0.47, -0.34, -0.2, 0.32, 0.45, 0.58, 0.72];
    townAngles.forEach((off, i) => {
      const a = aDock + off;
      const p = add(findShore(main, a, 2.0), dirOf(a), -9 - (i % 2) * 6);
      this._stiltHouse(p.x, p.z, Math.PI / 2 - a, colors[i], i % 3 ? 0x5b4636 : 0x3e4a55);
      this.keepClear.push({ ...p, r: 9 });
    });

    // North Point lighthouse + north pier
    const aLight = -Math.PI / 2 - 0.12;
    const lh = add(findShore(main, aLight, 2.5), dirOf(aLight), -6);
    const aPier = aLight - 0.2;
    P.northPier = this._dock(findShore(main, aPier, 0.35), aPier, 22);
    const toPier = { x: P.northPier.start.x - lh.x, z: P.northPier.start.z - lh.z };
    const tl = Math.hypot(toPier.x, toPier.z);
    const doorDir = { x: toPier.x / tl, z: toPier.z / tl };
    P.lighthouse = { ...lh, door: add(lh, doorDir, 4.6), doorDir };
    this._lighthouse(lh, doorDir);
    this._clearPath(P.lighthouse.door, P.northPier.start, 5);
    this.keepClear.push({ ...lh, r: 16 });
    P.rivalMoor = { ...add(add(P.northPier.end, P.northPier.dir, -3), P.northPier.perp, -2.8), heading: -aPier };
    P.daneSpot = add(P.northPier.start, P.northPier.dir, -4);

    // Voss estate on the east hill
    const aM = -0.15;
    const mp = add(findShore(main, aM, 9), dirOf(aM), -6);
    this._mansion(mp, aM);
    P.mansion = { ...mp, front: add(mp, dirOf(aM), 17), approach: add(mp, dirOf(aM), 42) };
    this._clearPath(P.mansion.front, P.mansion.approach, 4);
    this.keepClear.push({ ...mp, r: 30 });

    // Bell Shoal wreck site
    const relicAngles = [Math.PI * 0.85, Math.PI * 1.35, Math.PI * 0.35];
    P.relics = relicAngles.map((a) => {
      let r = 40;
      let p = add(shoal, dirOf(a), r);
      while (heightAt(p.x, p.z) > -1.8 && r < 90) { r += 4; p = add(shoal, dirOf(a), r); }
      return p;
    });
    P.shoal = add(shoal, dirOf(Math.PI), 35);
    this._wreck(P.relics[0], relicAngles[0] + 1.2);
    this._debris(P.relics[1], 1);
    this._debris(P.relics[2], 2);

    // Shakedown course in front of the Marsh Dock
    const D = P.homeDock;
    P.rings = [[45, 18], [95, -28], [145, 30], [90, 80]].map(([f, s]) => {
      let p = add(add(D.end, D.dir, f), D.perp, s);
      let guard = 0;
      while (heightAt(p.x, p.z) > -2.4 && guard++ < 20) p = add(p, D.dir, 10);
      return p;
    });

    // Gull Cay
    const aG = Math.atan2(main.z - gull.z, main.x - gull.x);
    P.gullPier = this._dock(findShore(gull, aG, 0.35), aG, 16);
    P.gullApproach = add(P.gullPier.end, P.gullPier.dir, 22);
    const g = P.gullPier;
    const cave = add(findShore(gull, aG, 3.0), g.dir, -12);
    P.cave = { ...cave, entrance: add(cave, g.dir, 5.5), chest: add(cave, g.dir, -1.2) };
    this.chestLid = this._cave(cave, g.dir);
    this._clearPath(g.start, cave, 6);
    this.keepClear.push({ ...cave, r: 10 });

    // Lighthouse beam aims at Gull Cay
    P.beamAngle = Math.atan2(cave.z - lh.z, cave.x - lh.x);

    this._layoutLaterChapters();
  }

  _clearPath(a, b, r) {
    const n = Math.ceil(dist2(a, b) / 4);
    for (let i = 0; i <= n; i++) this.keepClear.push({ x: a.x + (b.x - a.x) * i / n, z: a.z + (b.z - a.z) * i / n, r });
  }

  _dock(shore, angle, length, width = 2.4) {
    const dir = dirOf(angle), perp = { x: -dir.z, z: dir.x };
    const deckY = Math.max(0.95, heightAt(shore.x, shore.z) + 0.45);
    const cx = shore.x + dir.x * length / 2, cz = shore.z + dir.z * length / 2;
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    g.rotation.y = -angle;
    const planks = [];
    const n = Math.floor(length / 0.55);
    for (let i = 0; i < n; i++) {
      const b = new THREE.BoxGeometry(0.5, 0.12, width + (i % 3 === 0 ? 0.1 : 0));
      b.translate(-length / 2 + 0.275 + i * 0.55, deckY, 0);
      planks.push(b);
    }
    const deck = new THREE.Mesh(mergeGeometries(planks), mat(0x9a7b56));
    deck.castShadow = deck.receiveShadow = true;
    g.add(deck);
    const posts = [];
    for (let s = 0; s <= length; s += 3) {
      for (const side of [-1, 1]) {
        const c = new THREE.CylinderGeometry(0.13, 0.15, 9.4, 6);
        c.translate(-length / 2 + s, deckY - 4.3, side * (width / 2 + 0.05));
        posts.push(c);
      }
    }
    for (const side of [-1, 1]) {
      const b = new THREE.BoxGeometry(length, 0.18, 0.14);
      b.translate(0, deckY - 0.15, side * (width / 2 - 0.1));
      posts.push(b);
    }
    const pm = new THREE.Mesh(mergeGeometries(posts), mat(0x6e5a43));
    pm.castShadow = true;
    g.add(pm);
    this.scene.add(g);
    this.addPlatform(cx, cz, length / 2, width / 2, -angle, deckY + 0.06);
    this._clearPath(shore, add(shore, dir, -6), 5);
    const end = add(shore, dir, length);
    return {
      start: { ...shore }, end, angle, dir, perp, deckY,
      moor: { ...add(add(end, dir, -3), perp, width / 2 + 1.6), heading: -angle },
    };
  }

  _stiltHouse(x, z, rot, wall, roof) {
    const g = new THREE.Group();
    const c = Math.cos(rot), s = Math.sin(rot);
    const corners = [[-2.6, -2], [2.6, -2], [-2.6, 2], [2.6, 2]];
    let minH = Infinity, maxH = -Infinity;
    for (const [lx, lz] of corners) {
      const h = heightAt(x + lx * c + lz * s, z - lx * s + lz * c);
      minH = Math.min(minH, h); maxH = Math.max(maxH, h);
    }
    const baseY = maxH + 1.7;
    for (const [lx, lz] of corners) {
      const ph = baseY - minH + 0.6;
      const p = cyl(0.14, 0.17, ph, 6, 0x6b5640);
      p.position.set(lx, baseY - ph / 2, lz);
      g.add(p);
    }
    const floor = box(6, 0.3, 5, 0x8a6f52); floor.position.y = baseY; g.add(floor);
    const walls = box(5.4, 2.7, 4.4, wall); walls.position.y = baseY + 1.5; g.add(walls);
    const rg = new THREE.ConeGeometry(1, 1, 4); rg.rotateY(Math.PI / 4);
    const rf = mesh(rg, roof, { flatShading: true });
    rf.scale.set(4.5, 1.9, 3.8); rf.position.y = baseY + 2.85 + 0.95; g.add(rf);
    const porch = box(6, 0.2, 1.8, 0x8a6f52); porch.position.set(0, baseY, 3.4); g.add(porch);
    const rail = box(6, 0.08, 0.08, 0xf2efe8); rail.position.set(0, baseY + 0.95, 4.25); g.add(rail);
    for (let i = -3; i <= 3; i += 1.5) {
      const rp = box(0.08, 0.95, 0.08, 0xf2efe8); rp.position.set(i, baseY + 0.5, 4.25); g.add(rp);
    }
    for (const wx of [-1.5, 1.5]) {
      const w = box(1.0, 0.9, 0.06, 0x23384a, { roughness: 0.15, metalness: 0.4 });
      w.position.set(wx, baseY + 1.7, 2.22); g.add(w);
      const sw = box(1.0, 0.9, 0.06, 0x23384a, { roughness: 0.15, metalness: 0.4 });
      sw.position.set(wx, baseY + 1.7, -2.22); g.add(sw);
    }
    const door = box(0.9, 1.9, 0.06, 0x5a3a24); door.position.set(0, baseY + 1.1, 2.22); g.add(door);
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    this.scene.add(g);
    this.addCollider(x, z, 3.1, 2.6, rot);
  }

  _lighthouse(p, doorDir) {
    const g = new THREE.Group();
    g.position.set(p.x, heightAt(p.x, p.z) - 0.3, p.z);
    const base = cyl(4.2, 4.5, 1.2, 24, 0x9e9a90); base.position.y = 0.6; g.add(base);
    const H = 24, segs = 6;
    for (let i = 0; i < segs; i++) {
      const r0 = 3.3 - (i / segs), r1 = 3.3 - ((i + 1) / segs);
      const m = cyl(r1, r0, H / segs, 24, i % 2 === 0 ? 0xf3efe6 : 0xb8322a);
      m.position.y = 1.2 + (i + 0.5) * H / segs;
      g.add(m);
    }
    const top = 1.2 + H;
    const gal = cyl(3.0, 2.5, 0.4, 24, 0x2d2d2d); gal.position.y = top + 0.2; g.add(gal);
    const rail = mesh(new THREE.TorusGeometry(2.9, 0.05, 6, 32), 0x2d2d2d);
    rail.rotation.x = Math.PI / 2; rail.position.y = top + 1.2; g.add(rail);
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      const rp = cyl(0.04, 0.04, 1.0, 4, 0x2d2d2d); rp.position.set(Math.cos(a) * 2.9, top + 0.7, Math.sin(a) * 2.9); g.add(rp);
    }
    const lantern = cyl(1.6, 1.6, 2.2, 16, 0xfff3c4, { emissive: 0xffe08a, emissiveIntensity: 1.3, roughness: 0.1 });
    lantern.position.y = top + 1.5; g.add(lantern);
    const cap = mesh(new THREE.ConeGeometry(2.0, 1.6, 16), 0xb8322a); cap.position.y = top + 3.4; g.add(cap);
    const ball = mesh(new THREE.SphereGeometry(0.3, 10, 8), 0x2d2d2d); ball.position.y = top + 4.3; g.add(ball);
    const door = box(1.3, 2.3, 0.3, 0x3b2a1e);
    door.position.set(doorDir.x * 3.25, 2.35, doorDir.z * 3.25);
    door.rotation.y = Math.atan2(doorDir.x, doorDir.z);
    g.add(door);
    for (let i = 0; i < 3; i++) {
      const a = Math.atan2(doorDir.z, doorDir.x) + Math.PI + i * 0.6 - 0.6;
      const r = 3.1 - (6 + i * 6) / H;
      const w = box(0.6, 0.9, 0.1, 0x1d2b36);
      w.position.set(Math.cos(a) * r, 7 + i * 6, Math.sin(a) * r);
      w.rotation.y = Math.atan2(Math.cos(a), Math.sin(a));
      g.add(w);
    }
    // the beam, switched on by the story
    const bg = new THREE.ConeGeometry(7, 260, 24, 1, true);
    bg.translate(0, -130, 0);
    bg.rotateZ(Math.PI / 2);
    this.beam = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({
      color: 0xfff1b0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    }));
    this.beam.position.y = top + 1.5;
    this.beam.visible = false;
    g.add(this.beam);
    this.scene.add(g);
    this.addCollider(p.x, p.z, 4.3, 4.3, 0);

    // keeper's cottage
    const perp = { x: -doorDir.z, z: doorDir.x };
    const cp = add(add(p, perp, 13), doorDir, 2);
    const cg = new THREE.Group();
    const cy = heightAt(cp.x, cp.z);
    const walls = box(6, 3, 5, 0xf3efe6); walls.position.y = 1.2; cg.add(walls);
    const rg = new THREE.ConeGeometry(1, 1, 4); rg.rotateY(Math.PI / 4);
    const rf = mesh(rg, 0xb8322a, { flatShading: true }); rf.scale.set(4.6, 1.8, 3.9); rf.position.y = 3.6; cg.add(rf);
    cg.position.set(cp.x, cy, cp.z);
    cg.rotation.y = Math.atan2(doorDir.x, doorDir.z);
    this.scene.add(cg);
    this.addCollider(cp.x, cp.z, 3.2, 2.7, cg.rotation.y);
    this.keepClear.push({ ...cp, r: 8 });
  }

  setBeam(on, angle) {
    this.beam.visible = on;
    this.beamTarget = on ? (this.mood === 'night' ? 0.3 : 0.09) : 0;
    this.beam.rotation.y = -angle;
  }

  _mansion(p, faceAngle) {
    const g = new THREE.Group();
    const rot = Math.PI / 2 - faceAngle;
    const c = Math.cos(rot), s = Math.sin(rot);
    let minH = Infinity, maxH = -Infinity;
    for (let lx = -17; lx <= 17; lx += 4) for (let lz = -13; lz <= 13; lz += 4) {
      const h = heightAt(p.x + lx * c + lz * s, p.z - lx * s + lz * c);
      minH = Math.min(minH, h); maxH = Math.max(maxH, h);
    }
    g.position.set(p.x, maxH, p.z);
    g.rotation.y = rot;
    const th = maxH - minH + 2;
    const terrace = box(34, th, 26, 0xd8cdb8); terrace.position.y = -th / 2 + 0.3; g.add(terrace);
    const body = box(22, 7.5, 12, 0xf7f4ee); body.position.y = 0.3 + 3.75; g.add(body);
    for (const sx of [-1, 1]) {
      const w = box(8, 5, 10, 0xf1ede4); w.position.set(sx * 14.5, 0.3 + 2.5, -0.5); g.add(w);
      const wr = mesh(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4), 0x3a4048, { flatShading: true });
      wr.scale.set(6, 2.2, 7.3); wr.position.set(sx * 14.5, 0.3 + 5 + 1.1, -0.5); g.add(wr);
    }
    const roof = mesh(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4), 0x3a4048, { flatShading: true });
    roof.scale.set(16.5, 3.4, 9.2); roof.position.y = 0.3 + 7.5 + 1.7; g.add(roof);
    for (let i = 0; i < 6; i++) {
      const col = cyl(0.35, 0.38, 7, 14, 0xffffff); col.position.set(-6 + i * 2.4, 0.3 + 3.5, 7.4); g.add(col);
    }
    const port = box(15, 0.6, 3.2, 0xffffff); port.position.set(0, 7.9, 7.4); g.add(port);
    for (const wy of [2.4, 5.6]) for (let wx = -9.5; wx <= 9.5; wx += 2.4) {
      if (Math.abs(wx) < 1 && wy < 3) continue;
      const w = box(1.2, 1.7, 0.08, 0x1f3344, { roughness: 0.1, metalness: 0.5 });
      w.position.set(wx, 0.3 + wy, 6.04); g.add(w);
    }
    const door = box(1.8, 2.8, 0.1, 0x3b2a1e); door.position.set(0, 0.3 + 1.4, 6.06); g.add(door);
    const pool = box(10, 0.25, 5, 0x3fc1e0, { emissive: 0x0b5a6b, roughness: 0.05 }); pool.position.set(-9, 0.42, 10.2); g.add(pool);
    for (let i = 0; i < 6; i++) {
      const h = box(2.6, 1.3, 1.2, 0x2f5a2a); h.position.set(4 + i * 2.2, 0.95, 12); g.add(h);
    }
    this.scene.add(g);
    this.addCollider(p.x, p.z, 17, 13, rot);
  }

  _wreck(center, angle) {
    const g = new THREE.Group();
    g.position.set(center.x, heightAt(center.x, center.z) + 0.1, center.z);
    g.rotation.set(0, -angle, 0.14);
    const wood = 0x4a3a2a;
    const keel = box(16, 0.5, 0.6, wood); keel.position.y = 0.2; g.add(keel);
    for (let i = 0; i < 9; i++) {
      const arc = i % 3 === 1 ? Math.PI * 0.6 : Math.PI;
      const tg = new THREE.TorusGeometry(2.6 - Math.abs(i - 4) * 0.15, 0.16, 6, 14, arc);
      tg.rotateZ(Math.PI);
      tg.rotateY(Math.PI / 2);
      const rib = mesh(tg, wood);
      rib.position.set(-7 + i * 1.75, 2.6, 0);
      g.add(rib);
    }
    for (let i = 0; i < 5; i++) {
      const pl = box(4 + i, 0.12, 0.35, 0x5b4632);
      pl.position.set(-4 + i * 1.6, 0.6 + i * 0.25, 1.9 - (i % 2) * 3.8);
      pl.rotation.x = 0.4 * (i % 2 ? 1 : -1);
      g.add(pl);
    }
    const cannon = cyl(0.22, 0.3, 2.4, 10, 0x2b2b2b, { metalness: 0.6, roughness: 0.5 });
    cannon.rotation.z = Math.PI / 2; cannon.position.set(3, 0.5, -2.6); g.add(cannon);
    this.scene.add(g);
  }

  _debris(p, seed) {
    const r = rng(seed * 31);
    const g = new THREE.Group();
    g.position.set(p.x, heightAt(p.x, p.z), p.z);
    for (let i = 0; i < 4; i++) {
      const b = cyl(0.45, 0.45, 1.1, 10, 0x5c4630);
      b.position.set(r() * 6 - 3, 0.3, r() * 6 - 3);
      b.rotation.set(Math.PI / 2 * r(), r() * 3, 0);
      g.add(b);
    }
    const chest = box(1.2, 0.7, 0.8, 0x4a3524); chest.position.set(0, 0.3, 0); chest.rotation.y = r() * 3; g.add(chest);
    this.scene.add(g);
  }

  _cave(center, openDir) {
    const r = rng(7);
    const rockGeo = new THREE.DodecahedronGeometry(1, 1);
    const rockMat = mat(0x7d776b, { flatShading: true, roughness: 1 });
    const open = Math.atan2(openDir.z, openDir.x);
    const n = 13;
    for (let i = 0; i < n; i++) {
      const a = open + 0.95 + (i / (n - 1)) * (Math.PI * 2 - 1.9);
      const s = 2.4 + r() * 1.4;
      const px = center.x + Math.cos(a) * 5.4, pz = center.z + Math.sin(a) * 5.4;
      const m = new THREE.Mesh(rockGeo, rockMat);
      m.scale.set(s, s * 1.4, s);
      m.position.set(px, heightAt(px, pz) + s * 0.6, pz);
      m.rotation.set(r() * 3, r() * 3, r() * 3);
      m.castShadow = m.receiveShadow = true;
      this.scene.add(m);
      this.addCollider(px, pz, s * 0.7, s * 0.7, 0);
    }
    const gy = heightAt(center.x, center.z);
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(rockGeo, rockMat);
      m.scale.set(5, 2.2, 4.5);
      m.position.set(center.x + (i - 1) * 2.5 * Math.sin(open), gy + 6.2, center.z - (i - 1) * 2.5 * Math.cos(open));
      m.rotation.set(r(), r() * 3, r());
      m.castShadow = true;
      this.scene.add(m);
    }
    // iron box
    const chestPos = add(center, openDir, -1.2);
    const cg = new THREE.Group();
    const b = box(1.3, 0.7, 0.85, 0x3b3631, { metalness: 0.5, roughness: 0.6 }); b.position.y = 0.35; cg.add(b);
    const lid = box(1.36, 0.22, 0.9, 0x3b3631, { metalness: 0.5, roughness: 0.6 }); lid.position.y = 0.8; cg.add(lid);
    for (const sx of [-0.45, 0.45]) {
      const band = box(0.1, 1.0, 0.92, 0xc9a227, { metalness: 0.8, roughness: 0.3 }); band.position.set(sx, 0.5, 0); cg.add(band);
    }
    cg.position.set(chestPos.x, heightAt(chestPos.x, chestPos.z), chestPos.z);
    cg.rotation.y = Math.atan2(openDir.x, openDir.z);
    this.scene.add(cg);
    const light = new THREE.PointLight(0xffb45a, 30, 16, 2);
    light.position.set(chestPos.x, gy + 2.2, chestPos.z);
    this.scene.add(light);
    return lid;
  }

  // ---------- palms, bushes, rocks ----------
  _vegetation() {
    const r = this.rand;
    const ok = (x, z, minH, maxH) => {
      const h = heightAt(x, z);
      if (h < minH || h > maxH) return false;
      for (const k of this.keepClear) if (Math.hypot(k.x - x, k.z - z) < k.r) return false;
      if (this.blocked(x, z, 1.5)) return false;
      return true;
    };
    const sample = (count, minH, maxH) => {
      const out = [];
      let tries = 0;
      while (out.length < count && tries++ < count * 40) {
        const isl = r() < 0.86 ? ISLANDS[0] : ISLANDS[1];
        const a = r() * Math.PI * 2, d = Math.sqrt(r()) * isl.r * 1.25;
        const x = isl.x + Math.cos(a) * d, z = isl.z + Math.sin(a) * d;
        if (ok(x, z, minH, maxH)) out.push({ x, z, h: heightAt(x, z) });
      }
      return out;
    };

    // palm trunk (bent) + crown
    const trunk = new THREE.CylinderGeometry(0.16, 0.28, 7, 7, 10);
    trunk.translate(0, 3.5, 0);
    const tp = trunk.attributes.position;
    for (let i = 0; i < tp.count; i++) { const y = tp.getY(i); tp.setX(i, tp.getX(i) + 0.025 * y * y); }
    trunk.computeVertexNormals();
    const fronds = [];
    for (let i = 0; i < 9; i++) {
      const g = new THREE.PlaneGeometry(0.9, 3.8, 1, 7);
      const pos = g.attributes.position;
      for (let j = 0; j < pos.count; j++) {
        const w = pos.getX(j), t = pos.getY(j) + 1.9;
        const taper = 1 - (t / 3.8) * 0.85;
        pos.setXYZ(j, t, 0.55 * t - 0.17 * t * t, w * taper);
      }
      g.rotateZ((r() - 0.5) * 0.3);
      g.rotateY(i / 9 * Math.PI * 2 + r() * 0.4);
      fronds.push(g);
    }
    const crown = mergeGeometries(fronds);
    crown.computeVertexNormals();
    crown.translate(1.225, 7, 0);
    const palms = sample(460, 0.8, 13);
    const trunkMesh = new THREE.InstancedMesh(trunk, mat(0x8b7355), palms.length);
    const crownMesh = new THREE.InstancedMesh(crown, mat(0x3f7d2c, { side: THREE.DoubleSide }), palms.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pv = new THREE.Vector3();
    palms.forEach((p, i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * Math.PI * 2);
      const s = 0.75 + r() * 0.55;
      sc.set(s, s, s);
      pv.set(p.x, p.h - 0.2, p.z);
      m.compose(pv, q, sc);
      trunkMesh.setMatrixAt(i, m);
      crownMesh.setMatrixAt(i, m);
    });
    for (const im of [trunkMesh, crownMesh]) { im.castShadow = true; im.receiveShadow = true; this.scene.add(im); }

    // bushes
    const bushes = sample(520, 1.6, 16);
    const bush = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), mat(0xffffff, { flatShading: true }), bushes.length);
    const col = new THREE.Color();
    bushes.forEach((p, i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6);
      const s = 0.6 + r() * 1.1;
      sc.set(s * 1.3, s * 0.8, s * 1.2);
      pv.set(p.x, p.h + s * 0.25, p.z);
      m.compose(pv, q, sc);
      bush.setMatrixAt(i, m);
      bush.setColorAt(i, col.setHSL(0.24 + r() * 0.08, 0.45, 0.22 + r() * 0.1));
    });
    bush.castShadow = true; bush.receiveShadow = true;
    this.scene.add(bush);

    // shoreline rocks
    const rocks = sample(170, -1.5, 1.2);
    const rock = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), mat(0x8d877a, { flatShading: true, roughness: 1 }), rocks.length);
    rocks.forEach((p, i) => {
      q.setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3));
      const s = 0.4 + r() * 1.2;
      sc.set(s, s * 0.7, s);
      pv.set(p.x, p.h, p.z);
      m.compose(pv, q, sc);
      rock.setMatrixAt(i, m);
    });
    rock.castShadow = true; rock.receiveShadow = true;
    this.scene.add(rock);
  }

  // ===================== Chapters 2-7 locations =====================
  _l2w(c, rot, lx, lz) {
    const co = Math.cos(rot), si = Math.sin(rot);
    return { x: c.x + lx * co + lz * si, z: c.z - lx * si + lz * co };
  }

  _layoutLaterChapters() {
    const main = ISLANDS[0], hollow = ISLANDS[3];
    const P = this.places;

    // Fort Ashby ruins (west side of Halyard Island)
    const aFort = Math.PI + 0.12;
    const fortC = add(findShore(main, aFort, 3.0), dirOf(aFort), -30);
    P.fort = this._fort(fortC, aFort);
    this.keepClear.push({ ...fortC, r: 24 });
    this._clearPath(P.fort.gate, add(P.fort.gate, dirOf(aFort), 22), 4);

    // Voss Marine boatyard (east-south-east)
    P.yard = this._boatyard(main, 0.45);

    // Hollow Key: pier, cave and the blue hole in its lagoon
    const aH = Math.atan2(main.z - hollow.z, main.x - hollow.x);
    P.hollowPier = this._dock(findShore(hollow, aH, 0.35), aH, 14);
    P.hollowApproach = add(P.hollowPier.end, P.hollowPier.dir, 24);
    const cdir = dirOf(aH + 0.9);
    const hc = add(findShore(hollow, aH + 0.9, 2.5), cdir, -10);
    P.hollowCave = { ...hc, entrance: add(hc, cdir, 5.5), chest: add(hc, cdir, -1.2) };
    this.hollowLid = this._cave(hc, cdir);
    this.keepClear.push({ ...hc, r: 10 });
    this._clearPath(P.hollowPier.start, hc, 5);
    P.blueHole = { x: BLUE_HOLE.x, z: BLUE_HOLE.z };
    P.blueDives = [0.4, 2.5, 4.6].map((a) => add(BLUE_HOLE, dirOf(a), 9));

    // Voss salvage platform (open sea, north-east)
    P.platform = this._platform({ x: 520, z: -430 }, 0.35);
    P.platformBeamAngle = Math.atan2(P.platform.z - P.lighthouse.z, P.platform.x - P.lighthouse.x);
  }

  _fort(c, a) {
    const rot = Math.PI / 2 - a; // local +z faces the sea
    const g = new THREE.Group();
    const gy = heightAt(c.x, c.z);
    g.position.set(c.x, gy - 1.2, c.z);
    g.rotation.y = rot;
    const stone = 0x8f8676, H = 4.4, half = 13;
    const wall = (lx, lz, len, alongX) => {
      const w = alongX ? len : 1.6, d = alongX ? 1.6 : len;
      const m = box(w, H, d, stone, { roughness: 1 });
      m.position.set(lx, H / 2, lz);
      g.add(m);
      const p = this._l2w(c, rot, lx, lz);
      this.addCollider(p.x, p.z, w / 2, d / 2, rot);
    };
    wall(0, -half, 2 * half, true);
    wall(-half, 0, 2 * half, false);
    wall(half, 0, 2 * half, false);
    wall(-8, half, 10, true);
    wall(8, half, 10, true); // 6 m gate gap in the front wall
    for (const [lx, lz] of [[-half, -half], [half, -half], [-half, half], [half, half]]) {
      const t = cyl(2.8, 3.2, H + 1.6, 10, 0x857c6c, { roughness: 1 });
      t.position.set(lx, (H + 1.6) / 2, lz);
      g.add(t);
      const p = this._l2w(c, rot, lx, lz);
      this.addCollider(p.x, p.z, 2.8, 2.8, rot);
    }
    const r = rng(41);
    for (let i = 0; i < 16; i++) {
      const m = mesh(new THREE.DodecahedronGeometry(0.4 + r() * 0.6, 0), stone, { flatShading: true, roughness: 1 });
      m.position.set((r() - 0.5) * 20, 1.25, (r() - 0.5) * 20);
      m.rotation.set(r() * 3, r() * 3, r() * 3);
      g.add(m);
    }
    const cannon = cyl(0.28, 0.4, 2.8, 12, 0x2b2b2b, { metalness: 0.6, roughness: 0.5 });
    cannon.rotation.x = Math.PI / 2 - 0.15;
    cannon.position.set(5, 1.9, 9.5);
    g.add(cannon);
    const stones = [[-9, -9], [9.5, -7], [-1, -10.6]].map(([lx, lz]) => {
      const p = this._l2w(c, rot, lx, lz);
      const s = box(0.9, 1.1, 0.6, 0xb5ab98, { roughness: 1 });
      s.position.set(lx, heightAt(p.x, p.z) - (gy - 1.2) + 0.5, lz);
      g.add(s);
      const mark = box(0.42, 0.42, 0.05, 0x4a2e1c);
      mark.position.set(lx, s.position.y + 0.15, lz + 0.31);
      g.add(mark);
      return p;
    });
    this.scene.add(g);
    return { x: c.x, z: c.z, gate: this._l2w(c, rot, 0, half + 4), inside: this._l2w(c, rot, 0, 4), stones };
  }

  _lamp(p, h = 5) {
    const pole = cyl(0.1, 0.12, h, 6, 0x333333);
    pole.position.set(p.x, heightAt(p.x, p.z) + h / 2, p.z);
    this.scene.add(pole);
    const bulb = mesh(new THREE.SphereGeometry(0.25, 10, 8), 0xfff1c4, { emissive: 0xffd27a, emissiveIntensity: 1.5 });
    bulb.position.set(p.x, heightAt(p.x, p.z) + h, p.z);
    this.scene.add(bulb);
    const l = new THREE.PointLight(0xffd9a0, 0, 28, 1.6);
    l.position.copy(bulb.position);
    this.scene.add(l);
    this.lamps.push(l);
  }

  _boatyard(main, a) {
    const dir = dirOf(a), perp = { x: -dir.z, z: dir.x };
    const dock = this._dock(findShore(main, a, 0.35), a, 26);
    const base = add(findShore(main, a, 2.0), dir, -4);
    const at = (u, v) => add(add(base, dir, u), perp, v);
    const rot = Math.PI / 2 - a;
    const place = (m, p, y) => {
      m.position.set(p.x, heightAt(p.x, p.z) + y, p.z);
      m.rotation.y = rot;
      this.scene.add(m);
      return m;
    };
    // warehouse
    const wh = at(-18, -10);
    place(box(20, 9, 12, 0x5d7486, { roughness: 0.7, metalness: 0.3 }), wh, 4.3);
    place(box(20.8, 0.4, 12.8, 0x3c4a55), wh, 8.9);
    place(box(8, 6, 0.2, 0x2c3740), at(-11.9, -10), 3);
    place(box(10, 1.4, 0.2, 0xc9a227, { emissive: 0x6b5410 }), at(-11.85, -10), 7.4);
    this.addCollider(wh.x, wh.z, 10, 6, rot);
    // office
    const of = at(-12, 12);
    place(box(7, 3.2, 5, 0xf1ede4), of, 1.4);
    place(box(7.4, 0.3, 5.4, 0x3c4a55), of, 3.1);
    place(box(1.4, 1, 0.06, 0xffe7a8, { emissive: 0xffd27a, emissiveIntensity: 0.7 }), at(-9.47, 10.4), 1.8);
    place(box(1, 2, 0.06, 0x5a3a24), at(-9.47, 13), 1.0);
    this.addCollider(of.x, of.z, 3.5, 2.5, rot);
    // crates and containers
    for (const [u, v] of [[-6, -5], [-7, -2.6], [-28, 11], [-24, 15]]) {
      const p = at(u, v);
      place(box(2, 2, 2, 0x8a6a3e), p, 1);
      this.addCollider(p.x, p.z, 1, 1, rot);
    }
    for (const [u, v, c] of [[-31, -4, 0xb5402f], [-31, 1, 0x2f6db5]]) {
      const p = at(u, v);
      place(box(2.4, 2.6, 6, c, { roughness: 0.6, metalness: 0.3 }), p, 1.3);
      this.addCollider(p.x, p.z, 1.2, 3, rot);
    }
    for (const p of [at(-2.5, -14), at(-2.5, 20), at(-27, 6)]) this._lamp(p);
    this.keepClear.push({ ...at(-15, 2), r: 30 });
    this._clearPath(dock.start, at(-30, 2), 6);
    return {
      dock, dir, perp, rot,
      office: of,
      officeDoor: at(-8.3, 13),
      landing: add(dock.start, dir, 4),
      guardRoutes: [[at(-4, -12), at(-4, 18)], [at(-26, 5), at(-8.5, 5)]],
      watch: add(add(dock.end, dir, 95), perp, -50),
    };
  }

  _platform(c, rot) {
    const g = new THREE.Group();
    g.position.set(c.x, 0, c.z);
    g.rotation.y = rot;
    this.scene.add(g);
    const top = 2.4, hw = 17, hd = 10;
    const deck = box(hw * 2, 0.6, hd * 2, 0x6f6a5f, { roughness: 0.9 });
    deck.position.y = top - 0.3;
    g.add(deck);
    const hull = box(hw * 2 + 1, 2.7, hd * 2 + 1, 0x3d4650, { roughness: 0.6, metalness: 0.4 });
    hull.position.y = top - 1.95;
    g.add(hull);
    const stripe = box(hw * 2 + 1.05, 0.3, hd * 2 + 1.05, 0xc9a227);
    stripe.position.y = top - 0.75;
    g.add(stripe);
    // railings, with a gap on the north side for boarding
    const rail = (lx, lz, len, alongX) => {
      const m = box(alongX ? len : 0.08, 0.08, alongX ? 0.08 : len, 0xdddddd);
      m.position.set(lx, top + 1.0, lz);
      g.add(m);
    };
    rail(0, -hd + 0.2, hw * 2, true);
    rail(-hw + 0.2, 0, hd * 2, false);
    rail(hw - 0.2, 0, hd * 2, false);
    rail(6, hd - 0.2, 22, true);
    rail(-15, hd - 0.2, 4, true);
    const col = (lx, lz, w, d) => { const p = this._l2w(c, rot, lx, lz); this.addCollider(p.x, p.z, w / 2, d / 2, rot); };
    for (const [lx, lz, color] of [[-13, -6, 0xb5402f], [-5, -6, 0x2f6db5]]) {
      const m = box(6, 2.6, 2.4, color, { roughness: 0.6, metalness: 0.3 });
      m.position.set(lx, top + 1.3, lz);
      g.add(m);
      col(lx, lz, 6, 2.4);
    }
    const cabin = box(6, 3, 5, 0xe8e4da);
    cabin.position.set(11, top + 1.5, -5);
    g.add(cabin);
    const door = box(1, 2, 0.08, 0x5a3a24);
    door.position.set(11, top + 1, -2.46);
    g.add(door);
    const win = box(1.2, 0.8, 0.06, 0xffe7a8, { emissive: 0xffd27a, emissiveIntensity: 0.8 });
    win.position.set(13, top + 1.9, -2.46);
    g.add(win);
    col(11, -5, 6, 5);
    const mast = cyl(0.35, 0.45, 14, 10, 0xc9a227);
    mast.position.set(15.5, top + 7, 8.5);
    g.add(mast);
    const boom = box(16, 0.4, 0.4, 0xc9a227);
    boom.position.set(9, top + 12, 8.5);
    boom.rotation.z = -0.35;
    g.add(boom);
    this.addPlatform(c.x, c.z, hw, hd, rot, top);
    for (const [lx, lz] of [[-16, 9.5], [16, -9.5], [0, 9.5]]) {
      const p = this._l2w(c, rot, lx, lz);
      const l = new THREE.PointLight(0xffd9a0, 0, 26, 1.6);
      l.position.set(p.x, top + 4, p.z);
      this.scene.add(l);
      this.lamps.push(l);
    }
    return {
      x: c.x, z: c.z, rot, top,
      moor: { ...this._l2w(c, rot, -11, hd + 2.8), heading: rot },
      boardSpot: this._l2w(c, rot, -11, hd - 1.4),
      cabinDoor: this._l2w(c, rot, 11, -1.4),
      guardRoutes: [[[13, 0], [-2, 0]], [[3.5, -8.5], [3.5, 6]]].map((r) => r.map(([lx, lz]) => this._l2w(c, rot, lx, lz))),
      photoSpots: [[-30, 2], [2, -26], [30, -2]].map(([lx, lz]) => this._l2w(c, rot, lx, lz)),
    };
  }

  // ===================== time of day & weather =====================
  setMood(name) {
    const MOODS = {
      day: { top: [0.2, 0.48, 0.86], hor: [0.82, 0.91, 0.95], sun: 0xfff0d8, sunI: 2.7, dir: [-0.45, 0.62, 0.4], hs: 0xcfe6ff, hg: 0x9c8a62, hi: 0.75, fog: [0.8, 0.89, 0.94], near: 220, far: 1600, exp: 1.05, env: 0.6, water: 0x1b7a90, lamps: 0, cloud: 0x8899aa, rain: false },
      dusk: { top: [0.17, 0.22, 0.48], hor: [0.98, 0.6, 0.38], sun: 0xffa060, sunI: 1.8, dir: [-0.85, 0.16, 0.35], hs: 0xffc9a0, hg: 0x5a4a50, hi: 0.6, fog: [0.86, 0.62, 0.5], near: 160, far: 1250, exp: 1.0, env: 0.35, water: 0x1d5f78, lamps: 18, cloud: 0xb07a60, rain: false },
      night: { top: [0.015, 0.03, 0.08], hor: [0.06, 0.1, 0.18], sun: 0x9fb8ff, sunI: 0.55, dir: [0.3, 0.75, -0.45], hs: 0x4a5a86, hg: 0x10141c, hi: 0.38, fog: [0.04, 0.07, 0.12], near: 90, far: 780, exp: 1.35, env: 0.12, water: 0x0d2f45, lamps: 45, cloud: 0x0a0d14, rain: false },
      storm: { top: [0.27, 0.3, 0.34], hor: [0.47, 0.51, 0.54], sun: 0xc8d2dc, sunI: 0.9, dir: [-0.3, 0.8, 0.3], hs: 0xa8b4c0, hg: 0x4a4a48, hi: 0.75, fog: [0.42, 0.46, 0.49], near: 35, far: 420, exp: 1.0, env: 0.3, water: 0x2a5560, lamps: 12, cloud: 0x445058, rain: true },
    };
    const m = MOODS[name] || MOODS.day;
    this.mood = MOODS[name] ? name : 'day';
    this.skyUniforms.top.value.set(...m.top);
    this.skyUniforms.horizon.value.set(...m.hor);
    this.sunDir.set(...m.dir).normalize();
    this.sun.color.set(m.sun);
    this.sun.intensity = m.sunI;
    this.hemi.color.set(m.hs);
    this.hemi.groundColor.set(m.hg);
    this.hemi.intensity = m.hi;
    this.scene.fog.color.setRGB(...m.fog, THREE.SRGBColorSpace);
    this.scene.fog.near = m.near;
    this.scene.fog.far = m.far;
    this.scene.environmentIntensity = m.env;
    this.waterMat.color.set(m.water);
    this.exposure = m.exp;
    for (const l of this.lamps) l.intensity = m.lamps;
    for (const c of this.clouds) c.material.emissive.set(m.cloud);
    this.setRain(m.rain);
    if (this.beam && this.beam.visible) this.beamTarget = this.mood === 'night' ? 0.3 : 0.09;
  }

  setRain(on) {
    if (on && !this.rain) {
      const n = 2600, pos = new Float32Array(n * 6);
      for (let i = 0; i < n; i++) {
        const x = (Math.random() - 0.5) * 70, y = Math.random() * 40, z = (Math.random() - 0.5) * 70;
        pos.set([x, y, z, x - 0.15, y - 0.9, z], i * 6);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xc8d4de, transparent: true, opacity: 0.45, fog: false }));
      this.rain.frustumCulled = false;
      this.scene.add(this.rain);
    }
    if (this.rain) this.rain.visible = on;
  }

  update(dt, t, focus, camera) {
    this.waterTex.offset.set(t * 0.011, t * 0.006);
    this.sky.position.copy(camera.position);
    this.sun.position.copy(focus).addScaledVector(this.sunDir, 160);
    this.sun.target.position.copy(focus);
    for (const c of this.clouds) {
      c.position.x += dt * 4;
      if (c.position.x > 1900) c.position.x = -1900;
    }
    if (this.rain && this.rain.visible) {
      this.rain.position.set(camera.position.x, camera.position.y - 15, camera.position.z);
      const arr = this.rain.geometry.attributes.position.array;
      for (let i = 0; i < arr.length; i += 6) {
        arr[i + 1] -= dt * 32; arr[i + 4] -= dt * 32;
        if (arr[i + 4] < 0) { arr[i + 1] += 40; arr[i + 4] += 40; }
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
    if (this.beam.visible) {
      const m = this.beam.material;
      m.opacity += (this.beamTarget - m.opacity) * Math.min(1, dt * 1.5);
    }
  }
}
