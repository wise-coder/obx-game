import * as THREE from 'three';
import { fbm } from './noise.js';

export const WORLD_SIZE = 1800;
export const SEA_FLOOR = -11;

// x = east, z = south (north is -z)
export const ISLANDS = [
  { name: 'Halyard Island', x: 0, z: 0, r: 270, peak: 18, seed: 1 },
  { name: 'Gull Cay', x: -440, z: -340, r: 75, peak: 10, seed: 4 },
  { name: 'Bell Shoal', x: 430, z: 250, r: 24, peak: 3.2, seed: 9 },
  { name: 'Hollow Key', x: 260, z: 600, r: 62, peak: 8, seed: 6 },
];

// A deep circular sinkhole in Hollow Key's shallow lagoon (Chapter 4).
export const BLUE_HOLE = { x: 186, z: 656, r: 24, depth: -19 };

function coastRadius(isl, a) {
  const s = isl.seed;
  return isl.r * (1 + 0.12 * Math.sin(3 * a + s) + 0.07 * Math.sin(5 * a + s * 2.1) + 0.035 * Math.sin(11 * a + s * 0.7));
}

function islandHeight(isl, x, z) {
  const dx = x - isl.x, dz = z - isl.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  const rr = coastRadius(isl, Math.atan2(dz, dx));
  const e = rr - d; // metres inland from the coastline
  if (e <= 0) return 0.3 + e * 0.14;
  const base = isl.peak * (1 - Math.exp(-e / (rr * 0.35)));
  const n = (fbm(x * 0.011 + isl.seed * 13.1, z * 0.011 - isl.seed * 7.7, 4, isl.seed) - 0.5) * 2;
  return 0.3 + base + n * isl.peak * 0.2 * Math.min(1, e / 45);
}

export function heightAt(x, z) {
  let h = -Infinity;
  for (const isl of ISLANDS) {
    const v = islandHeight(isl, x, z);
    if (v > h) h = v;
  }
  if (h < 0) h += (fbm(x * 0.025, z * 0.025, 2, 77) - 0.5) * 1.2 * Math.min(1, -h / 4);
  h = Math.max(h, SEA_FLOOR);
  const bd = Math.hypot(x - BLUE_HOLE.x, z - BLUE_HOLE.z);
  if (bd < BLUE_HOLE.r) {
    const k = 1 - bd / BLUE_HOLE.r;
    h = Math.min(h, h + (BLUE_HOLE.depth - h) * Math.min(1, k * 2.2) ** 0.7);
  }
  return h;
}

// March inward from open sea along an angle until the ground reaches targetH.
export function findShore(isl, angle, targetH = 0.35) {
  const ca = Math.cos(angle), sa = Math.sin(angle);
  for (let d = isl.r * 1.5; d > 0; d -= 0.5) {
    const x = isl.x + ca * d, z = isl.z + sa * d;
    if (heightAt(x, z) >= targetH) return { x, z };
  }
  return { x: isl.x, z: isl.z };
}

const C = {
  deep: new THREE.Color(0x24504e),
  seabed: new THREE.Color(0xc9b78a),
  wet: new THREE.Color(0xb39c70),
  sand: new THREE.Color(0xe8d8ac),
  dry: new THREE.Color(0xb3ab68),
  grass: new THREE.Color(0x5f8a35),
  grass2: new THREE.Color(0x40692a),
  rock: new THREE.Color(0x8b8577),
};
const tmp = new THREE.Color();

export function terrainColor(x, z, h, out) {
  const n = fbm(x * 0.05, z * 0.05, 2, 5);
  if (h < -0.1) out.copy(C.seabed).lerp(C.deep, Math.min(1, -h / 9)).multiplyScalar(h < -12 ? 0.55 : 1);
  else if (h < 0.7) out.copy(C.wet).lerp(C.sand, Math.max(0, h) / 0.7);
  else if (h < 1.6) out.copy(C.sand);
  else if (h < 2.8) out.copy(C.sand).lerp(C.dry, (h - 1.6) / 1.2);
  else {
    tmp.copy(C.grass).lerp(C.grass2, n);
    out.copy(C.dry).lerp(tmp, Math.min(1, (h - 2.8) / 1.5));
    if (h > 14) out.lerp(C.rock, Math.min(1, (h - 14) / 4) * 0.7);
  }
  return out.multiplyScalar(0.9 + n * 0.2);
}

export function buildTerrainMesh() {
  const seg = 360;
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    terrainColor(x, z, h, c);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
  mesh.receiveShadow = true;
  return mesh;
}

// Small top-down picture of the world for the minimap (5 m per pixel).
export function buildMapImage(size = 360) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(size, size);
  const mpp = WORLD_SIZE / size;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = -WORLD_SIZE / 2 + (px + 0.5) * mpp, z = -WORLD_SIZE / 2 + (py + 0.5) * mpp;
      const h = heightAt(x, z);
      let r, g, b;
      if (h < 0) { const t = Math.min(1, -h / 10); r = 70 - 50 * t; g = 170 - 90 * t; b = 190 - 60 * t; }
      else if (h < 1.6) { r = 226; g = 208; b = 160; }
      else { const t = Math.min(1, h / 18); r = 110 - 40 * t; g = 150 - 30 * t; b = 80 - 30 * t; }
      const i = (py * size + px) * 4;
      img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}
