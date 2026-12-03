// Loads real rigged 3D characters (Mixamo / Blender exports) from /public/models.
//
//   public/models/wes.glb | .fbx      <- one file per character (rigged, with skin)
//   public/models/nia.*  theo.*  dane.*
//   public/models/anims/idle.fbx  walk.fbx  run.fbx  sit.fbx   <- shared animations (Mixamo "Without Skin")
//
// Any file that is missing falls back gracefully (missing character -> simple placeholder body,
// missing animation -> nearest available one). Animations can also be embedded in the character file
// as clips named idle / walk / run / sit.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export const CAST = ['wes', 'nia', 'theo', 'dane', 'sterling', 'pike', 'mara', 'guard'];
const ROLES = ['idle', 'walk', 'run', 'sit'];
const HEIGHTS = { wes: 1.8, nia: 1.66, theo: 1.86, dane: 1.88, sterling: 1.84, pike: 1.83, mara: 1.7, guard: 1.84 };

// An independent copy of a loaded character (own skeleton), for extras like guards.
export function cloneModel(model) {
  return { ...model, scene: SkeletonUtils.clone(model.scene) };
}

// Download with progress (onFrac gets 0..1 as bytes arrive).
async function readWithProgress(res, onFrac) {
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body || !total) { const b = await res.arrayBuffer(); onFrac(1); return b; }
  const reader = res.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onFrac(Math.min(1, got / total));
  }
  const out = new Uint8Array(got);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  onFrac(1);
  return out.buffer;
}

async function fetchModel(base, onFrac = () => {}) {
  for (const ext of ['glb', 'gltf', 'fbx']) {
    const url = `${base}.${ext}`;
    let res;
    try { res = await fetch(url); } catch { continue; }
    const type = res.headers.get('content-type') || '';
    if (!res.ok || type.includes('text/html')) continue; // dev server answers missing files with index.html
    const buf = await readWithProgress(res, onFrac);
    const path = url.slice(0, url.lastIndexOf('/') + 1);
    try {
      if (ext === 'fbx') {
        const obj = new FBXLoader().parse(buf, path);
        return { scene: obj, animations: obj.animations || [] };
      }
      const gltf = await new GLTFLoader().parseAsync(ext === 'glb' ? buf : new TextDecoder().decode(buf), path);
      return { scene: gltf.scene, animations: gltf.animations || [] };
    } catch (e) {
      console.warn('Could not parse', url, e);
    }
  }
  return null;
}

const key = (name) => name.toLowerCase().replace(/^mixamorig\d*[:_]?/, '').replace(/[^a-z0-9]/g, '');

// Rename animation tracks so they hit this model's bones even if the rig prefixes differ,
// and pin the hips horizontally so walk/run stay in place (the game moves the character).
function retarget(clip, boneNames) {
  const map = new Map(boneNames.map((n) => [key(n), n]));
  const tracks = [];
  for (const t of clip.tracks) {
    const dot = t.name.lastIndexOf('.');
    const node = t.name.slice(0, dot), prop = t.name.slice(dot + 1);
    const target = map.get(key(node));
    if (!target) continue;
    if (prop === 'scale') continue;
    const nt = t.clone();
    nt.name = `${target}.${prop}`;
    // The hips carry each rig's own up-axis and unit scale, which differ between exporters
    // (Blender, Mixamo FBX, glTF). Keep the model's rest hips so it always stands upright at the
    // right height, and animate only the bone rotations below them.
    if (prop === 'position') continue;
    if (key(node) === 'hips') continue;
    tracks.push(nt);
  }
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

// onProgress(fraction 0..1) reports the overall download progress of all characters.
export async function loadCast(base = './models', onProgress = () => {}) {
  const shared = {};
  const frac = Object.fromEntries(CAST.map((n) => [n, 0]));
  const report = () => onProgress(Object.values(frac).reduce((a, b) => a + b, 0) / CAST.length);
  const cast = {};
  await Promise.all(CAST.map(async (name) => {
    const m = await fetchModel(`${base}/${name}`, (f) => { frac[name] = f; report(); });
    frac[name] = 1;
    report();
    if (m) cast[name] = { ...m, shared };
  }));
  return cast;
}

export class ModelRig {
  constructor(root, model, name) {
    const wrapper = new THREE.Group();
    const obj = model.scene;
    const bones = [];
    obj.traverse((o) => {
      if (o.isMesh || o.isSkinnedMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const mt of mats) {
          if (!mt) continue;
          if (mt.map) mt.map.colorSpace = THREE.SRGBColorSpace;
          // Only hair-like cards need see-through edges; use alpha-clipping for those (sorts correctly)
          // and make skin, eyes and clothes fully solid.
          const fuzzy = /hair|afro|bob|braid|ponytail|short0|long0|eyebrow|eyelash/i.test(`${mt.name} ${o.name}`);
          mt.transparent = false;
          mt.depthWrite = true;
          mt.opacity = 1;
          mt.alphaTest = fuzzy ? 0.45 : 0;
          if (fuzzy) mt.side = THREE.DoubleSide;
          mt.needsUpdate = true;
        }
      }
      if (o.isBone) bones.push(o.name);
    });
    wrapper.add(obj);
    obj.updateMatrixWorld(true);
    let box = new THREE.Box3().setFromObject(obj);
    const h = Math.max(0.01, box.max.y - box.min.y);
    obj.scale.multiplyScalar((HEIGHTS[name] || 1.75) / h);
    obj.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(obj);
    obj.position.y -= box.min.y;
    this.wrapper = wrapper;
    root.add(wrapper);

    this.mixer = new THREE.AnimationMixer(obj);
    this.actions = {};
    const byName = {};
    for (const c of model.animations) byName[c.name.toLowerCase()] = c;
    this.ownSit = false;
    for (const r of ROLES) {
      // clips made for this exact rig play untouched (hips sway and bob included);
      // shared clips from other rigs get retargeted
      const own = Object.entries(byName).find(([n]) => n.includes(r))?.[1];
      if (own) { this.actions[r] = this.mixer.clipAction(own); if (r === 'sit') this.ownSit = true; }
      else if (model.shared[r]) this.actions[r] = this.mixer.clipAction(retarget(model.shared[r], bones));
    }
    this.current = null;
  }

  play(state) {
    const fallback = { sit: ['sit', 'idle'], run: ['run', 'walk', 'idle'], walk: ['walk', 'idle'], idle: ['idle'] };
    const pick = fallback[state].find((s) => this.actions[s]);
    const a = pick && this.actions[pick];
    if (!a || a === this.current) return a;
    a.reset().setEffectiveWeight(1).fadeIn(0.25).play();
    if (this.current) this.current.fadeOut(0.25);
    this.current = a;
    return a;
  }

  update(dt, speed, mode) {
    const state = mode === 'sit' ? 'sit' : speed > 4.6 ? 'run' : speed > 0.35 ? 'walk' : 'idle';
    const a = this.play(state);
    if (a) {
      if (state === 'walk') a.timeScale = THREE.MathUtils.clamp(speed / 1.45, 0.6, 2.2);
      else if (state === 'run') a.timeScale = THREE.MathUtils.clamp(speed / 4.8, 0.8, 1.6);
      else a.timeScale = 1;
    }
    // In the boat the character's root sits 0.9 m below the bench. With a sit clip the (fixed)
    // hips already land on the bench; without one the character stands on the deck instead.
    // A sit clip authored for this rig (feet on the ground, hips at 0.46 m) needs the model raised
    // so its hips land on the bench too.
    const lift = mode !== 'sit' ? 0 : this.ownSit ? 0.43 : this.actions.sit ? 0 : 0.44;
    this.wrapper.position.y += (lift - this.wrapper.position.y) * Math.min(1, dt * 10);
    this.mixer.update(dt);
  }
}
