import * as THREE from 'three';
import { World } from './world.js';
import { WORLD_SIZE, buildMapImage } from './terrain.js';
import { Player } from './player.js';
import { Boat } from './boat.js';
import { CameraRig } from './camera.js';
import { createCharacter, animateCharacter, attachModel } from './character.js';
import { loadCast, ModelRig, cloneModel } from './models.js';
import { input, down, consumePressed, endFrame } from './input.js';
import { UI } from './ui.js';
import { MISSIONS, CLUES, CHAPTERS } from './missions.js';
import { GameAudio } from './audio.js';
import { Markers, RingCourse } from './markers.js';

const SAVE_KEY = 'tidewater-save-v1';
const $ = (id) => document.getElementById(id);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// guard vision
const VISION_RANGE = 11;
const VISION_HALF = THREE.MathUtils.degToRad(28);

class MissionFail extends Error {
  constructor(msg, silent = false) { super(msg); this.isFail = true; this.silent = silent; }
}

class Game {
  constructor() {
    const canvas = $('game');
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 5000);

    this.world = new World(this.scene, this.renderer);
    this.places = this.world.places;
    this.mapImg = buildMapImage(360);
    { // draw the offshore platform onto the minimap (it isn't terrain)
      const PL = this.places.platform, ctx = this.mapImg.getContext('2d'), k = this.mapImg.width / WORLD_SIZE;
      ctx.save();
      ctx.translate((PL.x + WORLD_SIZE / 2) * k, (PL.z + WORLD_SIZE / 2) * k);
      ctx.rotate(-PL.rot);
      ctx.fillStyle = '#c9b98a';
      ctx.fillRect(-17 * k, -10 * k, 34 * k, 20 * k);
      ctx.restore();
    }
    this.player = new Player(this.scene, this.world);
    this.boat = new Boat(this.scene, this.world, { hull: 0xf4f1ea, stripe: 0x1d6f8c, trim: 0xd9a441, maxSpeed: 21 });
    this.rival = new Boat(this.scene, this.world, { hull: 0x22252a, stripe: 0xc9a227, trim: 0x8a8a8a, maxSpeed: 23.5, accel: 9 });
    this.rival.mesh.visible = false;
    this.rivalActive = false;
    this.npcs = {
      nia: createCharacter({ skin: 0x7a4a2e, shirt: 0xe07a3f, pants: 0x2c3e66, hair: 0x1a1210, hairStyle: 'bun', shoes: 0xf2f2f2, height: 0.97, build: 0.92 }),
      theo: createCharacter({ skin: 0x5a3a26, shirt: 0xf2e6c9, pants: 0x55623a, hair: 0x111111, hairStyle: 'short', glasses: true, shoes: 0x6b4a2b, height: 1.03 }),
      dane: createCharacter({ skin: 0xe8c4a6, shirt: 0xf5f5f5, pants: 0x1f2a44, hair: 0xd8b765, hairStyle: 'slick', shoes: 0x5a3a24, height: 1.05, build: 1.08 }),
      sterling: createCharacter({ skin: 0xe2bfa0, shirt: 0x2b2f3a, pants: 0x2b2f3a, hair: 0x9a9a9a, hairStyle: 'slick', shoes: 0x111111, height: 1.03 }),
      pike: createCharacter({ skin: 0x5a3a26, shirt: 0x5b7fa6, pants: 0x3a4a66, hair: 0x111111, hairStyle: 'short', shoes: 0x3a2a1a, height: 1.02, build: 1.1 }),
      mara: createCharacter({ skin: 0xd9a984, shirt: 0x2a3440, pants: 0x2a3440, hair: 0x6b4a2b, hairStyle: 'bun', shoes: 0xdddddd, height: 0.96 }),
      boatman: createCharacter({ skin: 0xc68a5a, shirt: 0x4f6fa8, pants: 0x4f6fa8, hair: 0x222222, shoes: 0x2a2a2a, height: 1.02 }),
    };
    for (const n of Object.values(this.npcs)) { n.visible = false; this.scene.add(n); }

    // a small pool of guards (Voss Marine night crew) with visible flashlight cones
    this.guards = [];
    this.guardChars = [];
    this.guardCones = [];
    const coneGeo = new THREE.CircleGeometry(VISION_RANGE, 24, -Math.PI / 2 - VISION_HALF, VISION_HALF * 2).rotateX(-Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const c = createCharacter({ skin: 0xc68a5a, shirt: 0x4f6fa8, pants: 0x4f6fa8, hair: 0x222222, shoes: 0x2a2a2a, height: 1.02 });
      c.visible = false;
      this.scene.add(c);
      this.guardChars.push(c);
      const cone = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ color: 0xfff2a0, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      cone.visible = false;
      cone.renderOrder = 3;
      this.scene.add(cone);
      this.guardCones.push(cone);
    }

    this.rig = new CameraRig(this.camera);
    this.ui = new UI(this);
    this.audio = new GameAudio();
    this.markers = new Markers(this.scene, this.world);
    this.boatMarker = new Markers(this.scene, this.world); // shown when a step needs the boat and you're on foot
    this.needBoat = false;
    this.course = null;
    this.waiters = [];
    this.clues = [];
    this.customAction = null;
    this.state = 'title';
    this.time = 0;
    this.meter = null;
    this.timeLeft = null;
    this.maxSuspicion = 0;
    this.focus = new THREE.Vector3();
    this.clock = new THREE.Clock();

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
    canvas.addEventListener('click', () => this.lock());
    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement && this.state === 'play' && !this.ui.blocking() && performance.now() > (this.expectUnlockUntil || 0)) this.pause(true);
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.state === 'play' && !document.pointerLockElement) {
        if (this.ui.isOpen('pause')) this.pause(false);
        else if (this.ui.isOpen('journal')) this.ui.toggleJournal(false);
        else if (!this.ui.blocking()) this.pause(true);
      }
    });

    $('btn-new').onclick = () => this.start(0, true);
    $('btn-continue').onclick = () => { const s = this.loadSave(); this.start(s ? s.index : 0, false, s); };
    $('btn-resume').onclick = () => this.pause(false);
    $('btn-restart').onclick = () => { this.pause(false); this.restartMission(); };
    $('btn-quit').onclick = () => location.reload();
    $('btn-replay').onclick = () => { try { localStorage.removeItem(SAVE_KEY); } catch {} location.reload(); };
    this.ui.chapterList(CHAPTERS, (ch) => this.start(this.firstMissionOf(ch), true, null, ch));

    // swap in the real 3D characters; the play buttons unlock once they're ready
    this.ui.setLoading(0);
    loadCast('./models', (f) => this.ui.setLoading(f)).then((cast) => {
      const who = { wes: this.player.char, ...this.npcs };
      for (const [name, model] of Object.entries(cast)) {
        if (who[name]) attachModel(who[name], new ModelRig(who[name], model, name));
      }
      if (cast.guard) {
        for (const c of [...this.guardChars, this.npcs.boatman]) attachModel(c, new ModelRig(c, cloneModel(cast.guard), 'guard'));
      }
      window.__cast = Object.keys(cast);
      this.ui.setLoading(null);
    }).catch((e) => { console.warn('character models not loaded', e); this.ui.setLoading(null); });

    this.ui.loaded();
    this.ui.title(this.loadSave());
    // dev shortcut: ?mission=9 jumps straight into mission 9 (counting across all chapters)
    const jump = Number(new URLSearchParams(location.search).get('mission'));
    if (jump >= 1 && jump <= MISSIONS.length) this.start(jump - 1, true, null, MISSIONS[jump - 1].chapter);
    this.loop();
  }

  firstMissionOf(ch) { return MISSIONS.findIndex((m) => m.chapter === ch); }

  // ---------- save ----------
  loadSave() {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (s && Number.isInteger(s.index) && s.index >= 0 && s.index < MISSIONS.length) {
        return { ...s, title: MISSIONS[s.index].title, chapter: MISSIONS[s.index].chapter };
      }
    } catch {}
    return null;
  }
  save(index) {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ index, clues: this.clues.map((c) => c.id) }));
    } catch {}
  }

  // ---------- flow ----------
  async start(index, fresh, save, chapter) {
    this.audio.init();
    this.ui.show('title', false);
    this.ui.show('hud');
    this.state = 'play';
    if (!fresh && save) this.clues = (save.clues || []).map((id) => CLUES[id]).filter(Boolean);
    else if (chapter) this.clues = Object.values(CLUES).filter((c) => c.chapter < chapter); // what you'd have found before
    this.lock();
    for (let i = index; i < MISSIONS.length; i++) {
      const m = MISSIONS[i];
      this.missionIndex = i;
      this.save(i);
      const chapterStart = i === 0 || MISSIONS[i - 1].chapter !== m.chapter;
      let first = true;
      for (;;) {
        const cluesBefore = [...this.clues];
        this.resetTransient();
        this.world.setMood(m.mood || 'day');
        this.renderer.toneMappingExposure = this.world.exposure;
        m.setup(this);
        this.rig.snapBehind(this.player.inBoat ? this.boat.heading + Math.PI / 2 : this.player.yaw);
        this.objective('');
        if (first && chapterStart) {
          const ch = CHAPTERS.find((c) => c.n === m.chapter);
          await this.ui.chapterCard(ch.n, ch.title, ch.sub);
        }
        first = false;
        try {
          await m.run(this);
          break;
        } catch (e) {
          if (!e || !e.isFail) throw e;
          this.clues = cluesBefore;
          if (!e.silent) await this.ui.fail(e.message);
          this.lock();
        }
      }
      const next = MISSIONS[i + 1];
      if (next && next.chapter !== m.chapter) {
        this.save(i + 1);
        const ch = CHAPTERS.find((c) => c.n === m.chapter);
        this.releaseMouse();
        await this.ui.chapterDone(ch.n, ch.title, CHAPTERS.find((c) => c.n === next.chapter));
        this.lock();
      }
    }
    try { localStorage.removeItem(SAVE_KEY); } catch {}
    this.state = 'ending';
    this.resetTransient();
    this.world.setMood('dusk');
    this.renderer.toneMappingExposure = this.world.exposure;
    this.ui.show('hud', false);
    this.ui.show('ending');
    this.releaseMouse();
  }

  resetTransient() {
    for (const w of this.waiters) w.reject(new MissionFail('reset', true));
    this.waiters = [];
    this.markers.clear();
    if (this.course) { this.course.dispose(); this.course = null; }
    this.rivalActive = false;
    this.rivalMode = null;
    this.rival.mesh.visible = false;
    this.rival.opts.maxSpeed = 23.5;
    this.meter = null;
    this.timeLeft = null;
    this.noExit = false;
    this.needBoat = false;
    this.boatMarker.clear();
    this.clearGuards();
    this.ui.setHint('');
    this.world.setBeam(false, 0);
    if (this.player.inBoat) this.player.exitBoat(this.boat.pos.x, this.boat.pos.z);
    for (const n of Object.values(this.npcs)) { this.scene.add(n); n.visible = false; }
    this.audio.engine(false);
    this.ui.fade(false);
  }

  restartMission() {
    const ws = this.waiters;
    this.waiters = [];
    for (const w of ws) w.reject(new MissionFail('restart', true));
  }

  pause(on) {
    this.ui.show('pause', on);
    if (on) {
      const m = MISSIONS[this.missionIndex];
      $('pause-mission').textContent = `Chapter ${m.chapter} · ${m.title}`;
      this.releaseMouse();
    } else this.lock();
  }

  // release the mouse on purpose (menus, puzzles) without the "you pressed Esc" pause kicking in
  releaseMouse() {
    this.expectUnlockUntil = performance.now() + 1500;
    document.exitPointerLock?.();
  }

  lock() {
    if (this.state !== 'play' || this.ui.needsCursor()) return;
    try { const p = this.canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch {}
  }
  cursorChanged() {
    if (this.ui.needsCursor()) this.releaseMouse();
    else this.lock();
  }

  // ---------- mission API ----------
  objective(text) {
    const m = MISSIONS[this.missionIndex];
    this.ui.setObjective(m ? `CHAPTER ${m.chapter} · ${m.title.toUpperCase()}` : '', text);
  }
  talk(lines) { return this.ui.dialogue(lines); }
  toast(t) { this.ui.toast(t); }
  fade(on) { return this.ui.fade(on); }
  action(label, fn) { this.customAction = { label, fn }; }
  fail(msg) { return new MissionFail(msg); }
  addClue(c) {
    if (!this.clues.find((x) => x.id === c.id)) this.clues.push(c);
    this.audio.chime(true);
    this.toast(`Journal updated: ${c.name}`);
  }
  waitUntil(fn) { return new Promise((resolve, reject) => this.waiters.push({ fn, resolve, reject })); }
  wait(sec) { let t = 0; return this.waitUntil((dt) => (t += dt) >= sec); }
  card(_n, title, sub) {
    const m = MISSIONS[this.missionIndex];
    const k = MISSIONS.slice(0, this.missionIndex + 1).filter((x) => x.chapter === m.chapter).length;
    this.ui.missionCard(`CHAPTER ${m.chapter} · MISSION ${k}`, title, sub);
    return this.wait(1.2);
  }
  async reach(p, r, { mode = 'any' } = {}) {
    this.markers.show([p]);
    this.needBoat = mode === 'boat';
    await this.waitUntil(() => {
      if (mode === 'boat' && !this.player.inBoat) return false;
      if (mode === 'foot' && this.player.inBoat) return false;
      const at = this.player.inBoat ? this.boat.pos : this.player.pos;
      return dist(at, p) < r;
    });
    this.markers.clear();
    this.needBoat = false;
  }
  async ringCourse(points, { time = null, label = 'Pass through the channel markers' } = {}) {
    this.course = new RingCourse(this.scene, points);
    this.needBoat = true;
    this.timeLeft = time;
    const upd = () => this.objective(`${label} (${this.course.index}/${points.length})`);
    upd();
    await this.waitUntil((dt) => {
      if (this.timeLeft != null && this.player.inBoat) {
        this.timeLeft -= dt;
        if (this.timeLeft <= 0) throw new MissionFail('The storm caught you in open water. Take the straightest line through the markers!');
      }
      if (this.course.update(this.time, this.boat.pos)) { this.audio.chime(true); upd(); }
      const next = points[this.course.index];
      if (next) this.markers.show([next]); else this.markers.clear();
      return this.course.done;
    });
    this.course.dispose();
    this.course = null;
    this.needBoat = false;
    this.timeLeft = null;
  }
  async puzzle(opts) {
    this.releaseMouse();
    await this.ui.puzzle(this.clues, opts);
    this.lock();
  }

  // pick things up (on foot) or dive (from the boat) at several points, in any order
  async collect(points, { verb = 'pick it up', onFoot = true, radius, objective, onEach } = {}) {
    const items = points.map((p, i) => ({ p, i, done: false }));
    let busy = false;
    const left = () => items.filter((x) => !x.done);
    const refresh = () => {
      this.markers.show(left().map((x) => x.p));
      if (objective) this.objective(objective(points.length - left().length, points.length));
    };
    refresh();
    this.needBoat = !onFoot;
    await this.waitUntil(() => {
      if (busy) return false;
      if (!left().length) return true;
      const at = onFoot ? (this.player.inBoat ? null : this.player.pos) : (this.player.inBoat ? this.boat.pos : null);
      if (!at) return false;
      const it = left().find((x) => dist(at, x.p) < (radius ?? (onFoot ? 2.6 : 8)));
      if (it) {
        if (!onFoot && Math.abs(this.boat.speed) > 3) this.action('Slow down to stop here', null);
        else {
          this.action(`Press E to ${verb}`, async () => {
            busy = true;
            it.done = true;
            if (!onFoot) this.boat.speed = 0;
            if (onEach) await onEach(it.i, left().length);
            refresh();
            busy = false;
          });
        }
      }
      return false;
    });
    this.markers.clear();
    this.needBoat = false;
  }
  async dives(points, clues, objective) {
    await this.collect(points, {
      verb: 'dive', onFoot: false, objective,
      onEach: async (i) => {
        await this.fade(true);
        await this.wait(0.9);
        this.addClue(clues[i]);
        await this.fade(false);
      },
    });
  }

  // sneak to a point while guards patrol; their flashlight cones mean trouble
  async sneak(target, r, routes, { keepGuards = false } = {}) {
    if (routes) this.spawnGuards(routes);
    this.markers.show([target]);
    await this.waitUntil(() => {
      this.meter = { label: 'DETECTION', frac: Math.min(1, this.maxSuspicion), danger: this.maxSuspicion > 0.4 };
      if (this.maxSuspicion >= 1) throw new MissionFail('A Voss guard spotted you. Stay out of the flashlight beams and wait for them to turn away.');
      return !this.player.inBoat && dist(this.player.pos, target) < r;
    });
    this.markers.clear();
    this.meter = null;
    if (!keepGuards) this.clearGuards();
  }

  // follow a boat at a distance without being seen or losing it
  async tail(path, { speed = 13, min = 24, max = 170, driver = 'boatman' } = {}) {
    this.startRival(driver, 'path', path, speed);
    this.needBoat = true;
    let close = 0, far = 0;
    await this.waitUntil((dt) => {
      this.markers.show([this.rival.pos]);
      if (!this.player.inBoat) return false;
      const d = dist(this.rival.pos, this.boat.pos);
      const danger = d < min * 1.5 || d > max * 0.8;
      this.meter = { label: d < min * 1.5 ? 'TOO CLOSE — BACK OFF' : d > max * 0.8 ? 'LOSING THEM' : 'TAILING', frac: THREE.MathUtils.clamp((d - min) / (max - min), 0, 1), danger };
      close = d < min ? close + dt : Math.max(0, close - dt);
      far = d > max ? far + dt : Math.max(0, far - dt);
      if (close > 2) throw new MissionFail('They spotted you. Hang further back.');
      if (far > 4) throw new MissionFail('You lost them. Keep the workboat in sight.');
      return this.rivalArrived;
    });
    this.markers.clear();
    this.meter = null;
    this.needBoat = false;
  }

  // reach the target before the rival boat does
  async race(path, target, r, { speed = 18.5, driver = 'dane' } = {}) {
    this.startRival(driver, 'path', path, speed);
    this.rivalDelay = 1.5;
    this.needBoat = true;
    this.noExit = true;
    this.markers.show([target]);
    await this.waitUntil(() => {
      const me = dist(this.boat.pos, target), them = dist(this.rival.pos, target);
      this.meter = { label: me <= them ? 'YOU LEAD' : 'THE VOSSES LEAD', frac: THREE.MathUtils.clamp(them / (me + them + 0.01), 0, 1), danger: me > them };
      if (this.rivalArrived) throw new MissionFail('The Vosses reached Hollow Key first. Take a tighter line!');
      return this.player.inBoat && me < r;
    });
    this.markers.clear();
    this.meter = null;
    this.rivalMode = 'idle';
    this.noExit = false;
    this.needBoat = false;
  }

  async chase(target, r, { objective = 'Outrun the Voss boat to Gull Cay!', label = 'VOSS BOAT', failMsg = 'Dane Voss ran you down and took the relics. Stay out of reach!', rivalMax = 23.5 } = {}) {
    this.rival.opts.maxSpeed = rivalMax;
    this.noExit = true;
    this.needBoat = true;
    this.markers.show([target]);
    this.objective(objective);
    let caught = 0;
    await this.waitUntil((dt) => {
      const d = this.rival.pos.distanceTo(this.boat.pos);
      this.meter = { label, frac: Math.min(1, d / 120), danger: d < 40 };
      if (d < 7.5 && this.rivalDelay <= 0) caught += dt; else caught = Math.max(0, caught - dt * 0.5);
      if (caught > 1.2) throw new MissionFail(failMsg);
      return dist(this.boat.pos, target) < r;
    });
    this.markers.clear();
    this.meter = null;
    this.rivalActive = false;
    this.rivalMode = 'idle';
    this.noExit = false;
    this.needBoat = false;
  }

  // placement helpers
  playerAt(x, z, yaw) {
    if (this.player.inBoat) this.player.exitBoat(x, z);
    this.player.place(x, z, yaw);
  }
  mooredBoat(spot = this.places.homeDock.moor) { this.boat.place(spot.x, spot.z, spot.heading); }
  boatAt(x, z, heading) { this.boat.place(x, z, heading); }
  playerInBoat() { this.player.enterBoat(this.boat); }
  stand(name, p, face) {
    const n = this.npcs[name];
    this.scene.add(n);
    n.visible = true;
    n.position.set(p.x, this.world.groundAt(p.x, p.z), p.z);
    n.rotation.set(0, face ? Math.atan2(face.x - p.x, face.z - p.z) : 0, 0);
    n.userData.seated = false;
  }
  seat(name, key) { this.boat.seat(this.npcs[name], key); }
  hide(name) { this.npcs[name].visible = false; }
  rivalAt(spot) {
    this.rival.place(spot.x, spot.z, spot.heading);
    this.rival.mesh.visible = true;
    this.rivalMode = 'idle';
  }
  startRival(driver = 'dane', mode = 'chase', path = null, speed = 0) {
    const n = this.npcs[driver];
    n.visible = true;
    this.rival.seat(n, 'driver');
    this.rival.mesh.visible = true;
    this.rivalActive = true;
    this.rivalMode = mode;
    this.rivalPath = path;
    this.rivalSpeed = speed;
    this.rivalDelay = mode === 'chase' ? 3 : 0;
    this.rivalArrived = false;
    this.rival.pathIndex = null;
  }

  // ---------- guards ----------
  spawnGuards(routes) {
    this.clearGuards();
    routes.forEach((route, i) => {
      const c = this.guardChars[i];
      this.scene.add(c);
      c.visible = true;
      const g = { char: c, cone: this.guardCones[i], route, i: 1, wait: 0, sus: 0, seed: i * 1.7, yaw: 0, pos: new THREE.Vector3(route[0].x, 0, route[0].z) };
      g.yaw = Math.atan2(route[1].x - route[0].x, route[1].z - route[0].z);
      g.cone.visible = true;
      this.guards.push(g);
    });
  }
  clearGuards() {
    for (const g of this.guards) { g.char.visible = false; g.cone.visible = false; }
    this.guards = [];
    this.maxSuspicion = 0;
  }
  lineOfSight(a, b) {
    const d = dist(a, b);
    for (let s = 0.8; s < d - 0.5; s += 0.5) {
      const k = s / d;
      if (this.world.blocked(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k, 0.05)) return false;
    }
    return true;
  }
  updateGuards(dt, active) {
    let max = 0;
    for (const g of this.guards) {
      const tgt = g.route[g.i];
      const dx = tgt.x - g.pos.x, dz = tgt.z - g.pos.z, d = Math.hypot(dx, dz);
      let speed = 0;
      if (active) {
        if (g.wait > 0) {
          g.wait -= dt;
          g.yaw += Math.sin(this.time * 1.1 + g.seed) * dt * 0.8; // look around
        } else if (d < 0.35) {
          g.i = (g.i + 1) % g.route.length;
          g.wait = 2.4;
        } else {
          const want = Math.atan2(dx, dz);
          const a = Math.atan2(Math.sin(want - g.yaw), Math.cos(want - g.yaw));
          g.yaw += a * Math.min(1, dt * 4);
          speed = 1.45;
          g.pos.x += (dx / d) * speed * dt;
          g.pos.z += (dz / d) * speed * dt;
        }
      }
      g.pos.y = this.world.groundAt(g.pos.x, g.pos.z);
      g.char.position.copy(g.pos);
      g.char.rotation.set(0, g.yaw, 0);
      animateCharacter(g.char, dt, speed, 'move');
      g.cone.position.set(g.pos.x, g.pos.y + 0.1, g.pos.z);
      g.cone.rotation.y = g.yaw;

      const p = this.player;
      let seen = false;
      if (active && !p.inBoat) {
        const vx = p.pos.x - g.pos.x, vz = p.pos.z - g.pos.z, vd = Math.hypot(vx, vz);
        if (vd < 1.5) seen = true;
        else if (vd < VISION_RANGE) {
          const ang = Math.atan2(vx, vz) - g.yaw;
          if (Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang))) < VISION_HALF && this.lineOfSight(g.pos, p.pos)) seen = true;
        }
      }
      if (seen) g.sus += dt * (p.speed > 4.5 ? 2.2 : 1.1) * (1.3 - Math.min(1, dist(g.pos, p.pos) / VISION_RANGE) * 0.6);
      else g.sus = Math.max(0, g.sus - dt * 0.5);
      const k = Math.min(1, g.sus);
      g.cone.material.color.setRGB(1, 0.95 - k * 0.75, 0.62 - k * 0.6);
      g.cone.material.opacity = 0.26 + k * 0.25;
      max = Math.max(max, g.sus);
    }
    this.maxSuspicion = max;
  }

  // ---------- per-frame ----------
  defaultAction() {
    const p = this.player, b = this.boat;
    if (!p.inBoat) {
      if (dist(p.pos, b.pos) < 4.6) {
        return { label: 'Press E to take the helm', fn: () => { p.enterBoat(b); this.rig.idle = 10; } };
      }
      return null;
    }
    if (this.noExit || Math.abs(b.speed) > 3) return null;
    const spot = this.findExit();
    if (spot) return { label: 'Press E to step ashore', fn: () => p.exitBoat(spot.x, spot.z) };
    return null;
  }
  findExit() {
    const b = this.boat.pos;
    let best = null;
    for (let r = 2.2; r <= 6; r += 0.9) {
      for (let i = 0; i < 20; i++) {
        const a = i / 20 * Math.PI * 2;
        const x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r;
        const g = this.world.groundAt(x, z);
        if (g > -0.9 && !this.world.blocked(x, z)) {
          const score = r - g * 0.5;
          if (!best || score < best.score) best = { x, z, score };
        }
      }
      if (best) return best;
    }
    return null;
  }

  loop() {
    requestAnimationFrame(() => this.loop());
    const dt = Math.min(0.05, this.clock.getDelta());
    this.time += dt;
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
    endFrame();
  }

  update(dt) {
    const t = this.time;
    if (this.state === 'title' || this.state === 'ending') {
      const a = t * 0.04;
      this.camera.position.set(Math.cos(a) * 430, 70, Math.sin(a) * 430);
      this.camera.lookAt(0, 8, 0);
      this.boat.sync(t);
      this.world.update(dt, t, this.focus.set(0, 0, 0), this.camera);
      return;
    }

    const blocked = this.ui.blocking();
    if (!blocked) {
      if (consumePressed('KeyJ')) this.ui.toggleJournal(true);
      this.customAction = null;
      for (const w of [...this.waiters]) {
        try {
          if (w.fn(dt)) { this.waiters.splice(this.waiters.indexOf(w), 1); w.resolve(); }
        } catch (e) {
          this.waiters.splice(this.waiters.indexOf(w), 1);
          w.reject(e);
        }
      }
      const p = this.player;
      if (p.inBoat) {
        const thr = (down('KeyW', 'ArrowUp') ? 1 : 0) - (down('KeyS', 'ArrowDown') ? 1 : 0);
        const steer = (down('KeyA', 'ArrowLeft') ? 1 : 0) - (down('KeyD', 'ArrowRight') ? 1 : 0);
        this.boat.update(dt, { throttle: thr, steer }, t);
        this.audio.engine(true, Math.min(1, Math.abs(this.boat.speed) / 21 + thr * 0.15));
      } else {
        this.boat.update(dt, { throttle: 0, steer: 0 }, t);
        this.audio.engine(false);
      }
      p.update(dt, this.rig.yaw);
      this.updateGuards(dt, true);

      if (this.rival.mesh.visible) {
        const go = this.rivalActive && (this.rivalDelay -= dt) <= 0;
        if (go && this.rivalMode === 'chase') this.rival.chase(dt, this.boat.pos.clone().addScaledVector(this.boat.forward(), this.boat.speed * 0.6), t);
        else if (go && this.rivalMode === 'path') { if (this.rival.followPath(dt, this.rivalPath, this.rivalSpeed, t)) this.rivalArrived = true; }
        else this.rival.update(dt, { throttle: 0, steer: 0 }, t);
        const d = this.rival.pos.distanceTo(this.boat.pos);
        if (d < 4.8 && d > 0.01) {
          const push = this.boat.pos.clone().sub(this.rival.pos).setY(0).normalize().multiplyScalar((4.8 - d) * 0.5);
          if (this.world.groundAt(this.boat.pos.x + push.x, this.boat.pos.z + push.z) < -0.8) this.boat.pos.add(push);
          this.rival.pos.sub(push);
          this.boat.speed *= 0.85;
        }
      }

      // guide the player back to the boat when the current step can only be done from it
      const lost = this.needBoat && !p.inBoat;
      if (lost) this.boatMarker.show([this.boat.pos]); else this.boatMarker.clear();
      this.ui.setHint(lost ? 'This part is done from the skiff. Follow the yellow beam back to the boat and press E to climb aboard.' : '');

      const act = this.customAction || this.defaultAction();
      this.ui.prompt(act ? act.label : null);
      if (act && act.fn && consumePressed('KeyE')) act.fn();
    } else {
      this.ui.prompt(null);
      this.boat.sync(t);
      if (this.rival.mesh.visible) this.rival.sync(t);
      this.updateGuards(dt, false);
      this.audio.engine(false);
      if (this.ui.isOpen('journal') && consumePressed('KeyJ')) this.ui.toggleJournal(false);
    }

    for (const n of Object.values(this.npcs)) {
      if (!n.visible) continue;
      const seated = n.parent !== this.scene;
      animateCharacter(n, dt, 0, seated ? 'sit' : 'move');
      if (!seated && !this.player.inBoat) {
        const dx = this.player.pos.x - n.position.x, dz = this.player.pos.z - n.position.z;
        if (dx * dx + dz * dz < 64) {
          const want = Math.atan2(dx, dz);
          const d = Math.atan2(Math.sin(want - n.rotation.y), Math.cos(want - n.rotation.y));
          n.rotation.y += d * Math.min(1, dt * 4);
        }
      }
    }

    this.player.focus(this.focus);
    const inBoat = !!this.player.inBoat;
    this.rig.update(dt, blocked ? { mouseDX: 0, mouseDY: 0, wheel: 0 } : input, this.focus, this.world, {
      inBoat,
      autoYaw: inBoat && Math.abs(this.boat.speed) > 2 ? Math.atan2(-Math.cos(this.boat.heading), Math.sin(this.boat.heading)) : undefined,
    });
    this.world.update(dt, t, this.focus, this.camera);
    this.markers.update(t);
    this.boatMarker.update(t);

    this.ui.hud({ inBoat, speed: this.boat.speed, meter: this.meter, timeLeft: this.timeLeft });
    const at = inBoat ? this.boat.pos : this.player.pos;
    const heading = inBoat ? Math.atan2(Math.cos(this.boat.heading), Math.sin(this.boat.heading)) : Math.atan2(Math.sin(this.player.yaw), -Math.cos(this.player.yaw));
    this.ui.minimap(this.mapImg, WORLD_SIZE, at, heading, [...this.markers.points, ...this.boatMarker.points], this.rival.mesh.visible ? this.rival.pos : null, this.guards.map((g) => g.pos));
  }
}

// let the loading screen paint before the heavy world build
window.addEventListener('error', (e) => { (window.__errors ||= []).push(String(e.message)); });
window.addEventListener('unhandledrejection', (e) => { (window.__errors ||= []).push(String(e.reason && e.reason.stack || e.reason)); });

requestAnimationFrame(() => setTimeout(() => {
  try {
    window.game = new Game();
  } catch (e) {
    console.error(e);
    document.getElementById('loading').innerHTML = `<div class="logo">TIDEWATER</div><div>Could not start: ${e.message}</div>`;
  }
}, 30));
