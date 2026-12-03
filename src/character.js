import * as THREE from 'three';

const matCache = new Map();
function m(color, rough = 0.8) {
  const k = color + ':' + rough;
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color, roughness: rough }));
  return matCache.get(k);
}
function part(geo, mat, parent, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

// Builds a stylised humanoid that faces +z. Feet sit at y = 0.
export function createCharacter(opts = {}) {
  const o = {
    skin: 0xc68a5a, shirt: 0x2b6cb0, pants: 0xd9c59a, hair: 0x2a1b10, shoes: 0x333333,
    hairStyle: 'short', height: 1, build: 1, glasses: false, ...opts,
  };
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(o.height);
  root.add(body);
  const skin = m(o.skin, 0.6), shirt = m(o.shirt), pants = m(o.pants), hair = m(o.hair, 0.95), shoe = m(o.shoes);

  const hips = new THREE.Group();
  hips.position.y = 0.95;
  body.add(hips);
  part(new THREE.CapsuleGeometry(0.1, 0.12, 6, 12).rotateZ(Math.PI / 2), pants, hips).scale.set(1, 1, 0.75 * o.build);

  const leg = (side) => {
    const hip = new THREE.Group();
    hip.position.set(0.1 * side * o.build, -0.04, 0);
    hips.add(hip);
    part(new THREE.CapsuleGeometry(0.062, 0.34, 6, 12), pants, hip, 0, -0.22, 0);
    const knee = new THREE.Group();
    knee.position.y = -0.44;
    hip.add(knee);
    part(new THREE.CapsuleGeometry(0.045, 0.34, 6, 12), skin, knee, 0, -0.21, 0);
    part(new THREE.BoxGeometry(0.11, 0.08, 0.25), shoe, knee, 0, -0.45, 0.04);
    return { hip, knee };
  };
  const legL = leg(1), legR = leg(-1);

  const spine = new THREE.Group();
  spine.position.y = 0.08;
  hips.add(spine);
  const torso = part(new THREE.CapsuleGeometry(0.17, 0.3, 4, 10), shirt, spine, 0, 0.3, 0);
  torso.scale.set(1.05 * o.build, 1.05, 0.62);
  part(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 8), skin, spine, 0, 0.63, 0);

  const head = new THREE.Group();
  head.position.y = 0.78;
  spine.add(head);
  const skull = part(new THREE.SphereGeometry(0.12, 16, 12), skin, head);
  skull.scale.set(0.92, 1.08, 1);
  for (const sx of [-0.042, 0.042]) {
    part(new THREE.SphereGeometry(0.016, 8, 6), m(0x1a1a1a, 0.3), head, sx, 0.02, 0.108);
  }
  part(new THREE.BoxGeometry(0.025, 0.04, 0.03), skin, head, 0, -0.01, 0.12);
  part(new THREE.BoxGeometry(0.06, 0.01, 0.01), m(0x7a3d3d), head, 0, -0.06, 0.112);

  const capGeo = new THREE.SphereGeometry(0.128, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const capMesh = part(capGeo, hair, head, 0, 0.015, -0.005);
  capMesh.scale.set(0.95, 1.1, 1.05);
  if (o.hairStyle === 'messy') {
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      part(new THREE.SphereGeometry(0.045, 6, 5), hair, head, Math.cos(a) * 0.08, 0.12, Math.sin(a) * 0.07 - 0.01);
    }
  } else if (o.hairStyle === 'long') {
    part(new THREE.BoxGeometry(0.24, 0.3, 0.08), hair, head, 0, -0.1, -0.09);
  } else if (o.hairStyle === 'bun') {
    part(new THREE.SphereGeometry(0.07, 10, 8), hair, head, 0, 0.12, -0.1);
    part(new THREE.BoxGeometry(0.22, 0.12, 0.06), hair, head, 0, -0.02, -0.1);
  } else if (o.hairStyle === 'slick') {
    part(new THREE.BoxGeometry(0.2, 0.05, 0.2), hair, head, 0, 0.12, -0.01);
  }
  if (o.glasses) {
    const fm = m(0x111111, 0.4);
    for (const sx of [-0.045, 0.045]) {
      const ring = part(new THREE.TorusGeometry(0.028, 0.006, 6, 14), fm, head, sx, 0.02, 0.118);
      ring.castShadow = false;
    }
    part(new THREE.BoxGeometry(0.035, 0.006, 0.006), fm, head, 0, 0.022, 0.12);
  }

  const arm = (side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(0.21 * side * o.build, 0.52, 0);
    spine.add(shoulder);
    part(new THREE.CapsuleGeometry(0.045, 0.21, 6, 12), shirt, shoulder, 0, -0.13, 0);
    const elbow = new THREE.Group();
    elbow.position.y = -0.29;
    shoulder.add(elbow);
    part(new THREE.CapsuleGeometry(0.036, 0.21, 6, 12), skin, elbow, 0, -0.13, 0);
    part(new THREE.SphereGeometry(0.042, 10, 8), skin, elbow, 0, -0.29, 0);
    return { shoulder, elbow };
  };
  const armL = arm(1), armR = arm(-1);

  root.userData = { parts: { body, hips, spine, head, legL, legR, armL, armR }, phase: Math.random() * 10, t: Math.random() * 10 };
  return root;
}

// mode: 'move' (speed in m/s) or 'sit'
// Swap the placeholder body for a real rigged 3D model (see models.js).
export function attachModel(c, rig) {
  c.userData.parts.body.visible = false;
  c.userData.rig = rig;
}

export function animateCharacter(c, dt, speed = 0, mode = 'move') {
  const u = c.userData, p = u.parts;
  if (u.rig) { u.rig.update(dt, speed, mode); return; }
  u.t += dt;
  if (mode === 'sit') {
    p.body.position.y = 0;
    p.spine.rotation.x = -0.05;
    for (const l of [p.legL, p.legR]) { l.hip.rotation.x = -1.45; l.knee.rotation.x = 1.4; }
    p.armL.shoulder.rotation.set(-0.7, 0, 0.12); p.armR.shoulder.rotation.set(-0.7, 0, -0.12);
    p.armL.elbow.rotation.x = -0.5; p.armR.elbow.rotation.x = -0.5;
    p.head.rotation.y = Math.sin(u.t * 0.4) * 0.3;
    return;
  }
  const walk = Math.min(1, speed / 3.5);
  const run = THREE.MathUtils.clamp((speed - 4) / 3.5, 0, 1);
  u.phase += dt * (speed > 0.1 ? 3.2 + speed * 1.25 : 0);
  const s = Math.sin(u.phase);
  const swing = (0.55 + 0.3 * run) * walk;
  p.legL.hip.rotation.x = s * swing;
  p.legR.hip.rotation.x = -s * swing;
  p.legL.knee.rotation.x = 0.04 + (0.25 + 1.0 * run) * walk * Math.max(0, Math.sin(u.phase + 1.4));
  p.legR.knee.rotation.x = 0.04 + (0.25 + 1.0 * run) * walk * Math.max(0, Math.sin(u.phase + 1.4 + Math.PI));
  p.armL.shoulder.rotation.set(-s * swing * 0.85, 0, 0.08);
  p.armR.shoulder.rotation.set(s * swing * 0.85, 0, -0.08);
  p.armL.elbow.rotation.x = -(0.15 + walk * 0.25 + run * 1.0);
  p.armR.elbow.rotation.x = -(0.15 + walk * 0.25 + run * 1.0);
  p.body.position.y = Math.abs(Math.cos(u.phase)) * 0.045 * walk;
  const breathe = Math.sin(u.t * 1.8) * 0.012 * (1 - walk);
  p.spine.rotation.x = 0.04 * walk + 0.16 * run + breathe;
  p.head.rotation.y = walk > 0.1 ? 0 : Math.sin(u.t * 0.35) * 0.25;
}
