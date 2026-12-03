// TIDEWATER — Chapters 2 to 7. Original story.
// Mission API (see main.js): card, talk, objective, reach, collect, dives, sneak, tail, race, chase,
// ringCourse, puzzle, wait, stand, seat, hide, rivalAt, startRival, mooredBoat, boatAt, playerAt, playerInBoat.
import { CLUES, crewInBoat } from './missions.js';
import { ISLANDS } from './terrain.js';

const add = (p, d, s) => ({ x: p.x + d.x * s, z: p.z + d.z * s });
const toward = (from, to) => Math.atan2(to.x - from.x, to.z - from.z); // yaw to face `to`
const heading = (from, to) => Math.atan2(-(to.z - from.z), to.x - from.x); // boat heading toward `to`

// Nudge a sea waypoint away from land until the water is properly deep.
function deep(g, p, minDepth = -3) {
  const q = { ...p };
  for (let i = 0; i < 60 && g.world.groundAt(q.x, q.z) > minDepth; i++) {
    let best = ISLANDS[0], bd = Infinity;
    for (const isl of ISLANDS) {
      const d = Math.hypot(q.x - isl.x, q.z - isl.z) - isl.r;
      if (d < bd) { bd = d; best = isl; }
    }
    const dx = q.x - best.x, dz = q.z - best.z, l = Math.hypot(dx, dz) || 1;
    q.x += (dx / l) * 8;
    q.z += (dz / l) * 8;
  }
  return q;
}
const homeApproach = (g) => deep(g, add(g.places.homeDock.end, g.places.homeDock.dir, 35));
const otherSide = (moor, perp, k = 5.6) => ({ x: moor.x - perp.x * k, z: moor.z - perp.z * k, heading: moor.heading });
function crewAndMara(g) { crewInBoat(g); g.seat('mara', 'p3'); }

export const LATER_CHAPTERS = [
  { n: 2, title: 'The Calder Chart', sub: 'Every mark on the map is a door.' },
  { n: 3, title: 'Voss Marine', sub: 'Follow the boat. Find the paper trail.' },
  { n: 4, title: 'Hollow Key', sub: 'What the sea keeps, it hides.' },
  { n: 5, title: 'Signal', sub: 'A light in the dark answers back.' },
  { n: 6, title: 'The Platform', sub: 'Bring her home.' },
  { n: 7, title: 'The Marisol', sub: 'The gold, the truth, and the tide.' },
];

export const LATER_MISSIONS = [
  // ===================================================== CHAPTER 2
  {
    chapter: 2, title: 'Homeward', sub: 'Sundown over the Sound', mood: 'dusk',
    setup(g) {
      const P = g.places;
      g.boatAt(P.gullApproach.x, P.gullApproach.z, heading(P.gullApproach, P.homeDock.end));
      g.playerInBoat();
      crewInBoat(g);
    },
    async run(g) {
      const P = g.places;
      await g.card(0, this.title, this.sub);
      await g.talk([
        { who: 'Theo', text: "I've been staring at your mom's chart the whole time. Three marks. The bell, we found. A fox over a star-shaped wall. And a circle with a hole in it." },
        { who: 'Nia', text: 'A star-shaped wall… Fort Ashby. The old ruin on the west side.' },
        { who: 'Wes', text: "Let's get home before the Vosses come looking. Fort Ashby at first light." },
      ]);
      g.objective('Take the skiff home to the Marsh Dock');
      await g.reach(P.homeDock.moor, 16, { mode: 'boat' });
      await g.talk([{ who: 'Nia', text: "Get some sleep, Wes. You look like a ghost." }]);
    },
  },
  {
    chapter: 2, title: 'Fort Ashby', sub: 'The star-shaped wall', mood: 'day',
    setup(g) {
      const P = g.places;
      const start = add(P.fort.gate, { x: Math.cos(Math.PI + 0.12), z: Math.sin(Math.PI + 0.12) }, 18);
      g.playerAt(start.x, start.z, toward(start, P.fort.gate));
      g.stand('theo', add(P.fort.gate, { x: 1, z: 0 }, 2), start);
    },
    async run(g) {
      const P = g.places;
      await g.card(0, this.title, this.sub);
      g.objective('Meet Theo at the gate of the Fort Ashby ruins');
      await g.reach(P.fort.gate, 4, { mode: 'foot' });
      await g.talk([
        { who: 'Theo', text: 'Built in 1748, abandoned two years later. Same years as the Marisol. Coincidence is not a thing historians believe in.' },
        { who: 'Theo', text: "The chart shows a fox. Look for foxes carved into the stone — I'll check the outer wall." },
      ]);
      const foxes = [CLUES.fox1, CLUES.fox2, CLUES.fox3];
      await g.collect(P.fort.stones, {
        verb: 'examine the carved stone',
        objective: (n, t) => `Search inside the fort for carved fox stones (${n}/${t})`,
        onEach: async (i) => g.addClue(foxes[i]),
      });
      g.addClue(CLUES.photo);
      await g.talk([
        { who: 'Wes', text: 'Behind the third stone… a tin box. A photograph. Mom, on the Marsh Dock, with Deputy Ray Pike.' },
        { who: 'Wes', text: 'Dated the week she disappeared. On the back, in her handwriting: "Ray knows."' },
        { who: 'Theo', text: 'Pike told everyone it was an accident. Storm, bad luck, the end.' },
      ]);
    },
  },
  {
    chapter: 2, title: 'Deputy Pike', sub: 'Ray knows', mood: 'day',
    setup(g) {
      const P = g.places;
      g.playerAt(P.homeFront.x, P.homeFront.z, P.homeFront.yaw);
      g.stand('pike', P.crewMid, P.homeFront);
      g.mooredBoat();
    },
    async run(g) {
      const P = g.places;
      await g.card(0, this.title, this.sub);
      g.objective('Deputy Pike is waiting at the Marsh Dock. Talk to him');
      await g.reach(P.crewMid, 3.5, { mode: 'foot' });
      await g.talk([
        { who: 'Deputy Pike', text: "Wes. Heard you've been out on the Bell Shoal. People drown on the Bell Shoal." },
        { who: 'Wes', text: '(shows the photograph) You were with her. The week she vanished.' },
        { who: 'Deputy Pike', text: "…She asked me to look into Voss Marine's salvage permits. I told her to leave it alone. She didn't." },
        { who: 'Deputy Pike', text: 'The last time she called, she said one thing: "Their workboat goes out to Hollow Key every evening."' },
        { who: 'Deputy Pike', text: "Now I'm telling you what I told her. Stay away from Voss Marine." },
        { who: 'Wes', text: "You know I won't." },
      ]);
    },
  },

  // ===================================================== CHAPTER 3
  {
    chapter: 3, title: 'Tail the Workboat', sub: "Don't let them see you", mood: 'dusk',
    setup(g) {
      const P = g.places, Y = P.yard;
      const w = deep(g, Y.watch);
      g.boatAt(w.x, w.z, heading(w, Y.dock.end));
      g.playerInBoat();
      crewInBoat(g);
      g.rivalAt(Y.dock.moor);
    },
    async run(g) {
      const P = g.places, Y = P.yard;
      await g.card(0, this.title, this.sub);
      await g.talk([
        { who: 'Nia', text: "There. The Voss workboat, right on schedule. If Pike's telling the truth, it's heading for Hollow Key." },
        { who: 'Nia', text: "Hang back. Close enough to keep it in sight, far enough that they don't notice us." },
      ]);
      g.objective('Follow the Voss workboat. Keep your distance, but don\'t lose it');
      const path = [add(Y.dock.end, Y.dir, 50), { x: 360, z: 330 }, P.hollowApproach].map((p) => deep(g, p));
      await g.tail(path, { speed: 13 });
      await g.talk([
        { who: 'Theo', text: "They're stopping off Hollow Key… dropping a line into the water. Right over the lagoon." },
        { who: 'Theo', text: 'The circle with the hole on your mom\'s chart. It\'s the blue hole. The Vosses are already working it.' },
        { who: 'Wes', text: 'Then there\'s paperwork. A company like that doesn\'t dig without a permit. It\'ll be in their office.' },
      ]);
    },
  },
  {
    chapter: 3, title: 'Night Shift', sub: 'Voss Marine boatyard', mood: 'night',
    setup(g) {
      const Y = g.places.yard;
      g.mooredBoat(Y.dock.moor);
      crewInBoat(g);
      g.playerAt(Y.landing.x, Y.landing.z, toward(Y.landing, Y.office));
    },
    async run(g) {
      const Y = g.places.yard;
      await g.card(0, this.title, this.sub);
      await g.talk([
        { who: 'Nia', text: "Two guards on the night shift. Watch their flashlights. If the beam turns red, you've been seen." },
        { who: 'Theo', text: 'The office is the white building with the lit window. We keep the engine warm.' },
      ]);
      g.objective('Sneak into the Voss Marine office. Stay out of the flashlight beams');
      await g.sneak(Y.officeDoor, 1.8, Y.guardRoutes);
      g.addClue(CLUES.permit);
      await g.talk([
        { who: 'Wes', text: '(whispering) Salvage permit. "Exclusive rights: Hollow Key blue hole." Signed Sterling Voss.' },
        { who: 'Wes', text: '…Countersigned by Deputy R. Pike.' },
      ]);
    },
  },
  {
    chapter: 3, title: 'Lights On', sub: 'Get out', mood: 'night',
    setup(g) {
      const Y = g.places.yard;
      g.mooredBoat(Y.dock.moor);
      crewInBoat(g);
      g.playerAt(Y.officeDoor.x, Y.officeDoor.z, toward(Y.officeDoor, Y.landing));
      g.rivalAt(otherSide(Y.dock.moor, Y.dock.perp));
    },
    async run(g) {
      const P = g.places, Y = P.yard;
      await g.card(0, this.title, this.sub);
      g.objective('Sneak back to the skiff at the end of the dock');
      await g.sneak(Y.dock.moor, 4.5, Y.guardRoutes, { keepGuards: true });
      g.objective('Climb aboard (E)!');
      await g.waitUntil(() => g.player.inBoat);
      g.clearGuards();
      g.startRival('boatman');
      await g.talk([{ who: 'Guard', text: 'Hey! HEY! Somebody\'s on the dock — get the boat!' }]);
      await g.chase(homeApproach(g), 25, {
        objective: 'Outrun the Voss night boat back to the Marsh Dock!',
        failMsg: 'The night crew caught you. Keep the throttle down and steer clear of the shallows.',
        label: 'VOSS NIGHT BOAT',
      });
      await g.talk([
        { who: 'Nia', text: 'They turned back. Too many houses with their lights on.' },
        { who: 'Wes', text: "Pike signed it. Whatever happened to Mom, he's part of it." },
      ]);
    },
  },

  // ===================================================== CHAPTER 4
  {
    chapter: 4, title: 'The Blue Hole', sub: 'Hollow Key lagoon', mood: 'day',
    setup(g) {
      g.mooredBoat();
      g.playerInBoat();
      crewInBoat(g);
    },
    async run(g) {
      const P = g.places;
      await g.card(0, this.title, this.sub);
      g.objective('Sail south to the blue hole off Hollow Key');
      await g.reach(P.blueHole, 40, { mode: 'boat' });
      await g.talk([
        { who: 'Theo', text: 'Look at the color change. That hole drops forty meters straight down.' },
        { who: 'Wes', text: "Voss's lines go down in three places. I'll check each one." },
      ]);
      await g.dives(P.blueDives, [CLUES.ingot, CLUES.foxkey, CLUES.slate],
        (n, t) => `Stop over each Voss line (yellow beams) and dive (${n}/${t})`);
      await g.talk([
        { who: 'Wes', text: "A gold bar stamped 1750. An iron key with a fox's head. And… Mom's dive slate." },
        { who: 'Wes', text: '"The hole is a decoy. The gold went under Hollow Key. The fox key opens it — follow the foxes in order."' },
        { who: 'Nia', text: 'Wes. Look at the sky.' },
      ]);
    },
  },
  {
    chapter: 4, title: 'Storm Front', sub: 'Beat the squall home', mood: 'storm',
    setup(g) {
      const P = g.places;
      const s = P.blueDives[0];
      g.boatAt(s.x, s.z, heading(s, P.homeDock.end));
      g.playerInBoat();
      crewInBoat(g);
    },
    async run(g) {
      const P = g.places;
      await g.card(0, this.title, this.sub);
      await g.talk([
        { who: 'Nia', text: "That's a squall line, and it's moving fast. We follow the channel markers home or we don't get home." },
      ]);
      const a = P.hollowApproach, b = add(P.homeDock.end, P.homeDock.dir, 30);
      const perp = { x: -(b.z - a.z), z: b.x - a.x };
      const pl = Math.hypot(perp.x, perp.z);
      const pts = [0.15, 0.35, 0.55, 0.75, 0.95].map((k, i) => deep(g, {
        x: a.x + (b.x - a.x) * k + (perp.x / pl) * (i % 2 ? 22 : -22),
        z: a.z + (b.z - a.z) * k + (perp.z / pl) * (i % 2 ? 22 : -22),
      }));
      await g.ringCourse(pts, { time: 95, label: 'Race the storm through the channel markers' });
      g.objective('Tie up at the Marsh Dock');
      await g.reach(P.homeDock.moor, 16, { mode: 'boat' });
      await g.talk([{ who: 'Theo', text: 'Made it. Barely. Wes — there\'s someone on your porch.' }]);
    },
  },
  {
    chapter: 4, title: 'An Offer', sub: 'Sterling Voss', mood: 'dusk',
    setup(g) {
      const M = g.places.mansion;
      g.playerAt(M.approach.x, M.approach.z, toward(M.approach, M.front));
      g.stand('sterling', M.front, M.approach);
      g.stand('dane', add(M.front, { x: 1, z: 1 }, 2.2), M.approach);
    },
    async run(g) {
      const M = g.places.mansion;
      await g.card(0, this.title, this.sub);
      g.objective('Sterling Voss has "invited" you to his estate. Walk up to him');
      await g.reach(M.front, 3.5, { mode: 'foot' });
      await g.talk([
        { who: 'Sterling Voss', text: "Wes Calder. You have your mother's eyes. And her habit of going places she shouldn't." },
        { who: 'Sterling Voss', text: "You have a key that belongs to me, and a chart. I'll pay more than your family has ever seen." },
        { who: 'Wes', text: 'Where is my mother?' },
        { who: 'Sterling Voss', text: "Mara is… my guest. Safe, comfortable, and very stubborn. Bring me the key and you can see her." },
        { who: 'Wes', text: "No deal." },
        { who: 'Sterling Voss', text: 'Then I hope you swim better than she does. Dane, show him out.' },
      ]);
      const out = { x: M.approach.x, z: M.approach.z };
      g.objective('Leave the Voss estate');
      await g.reach(out, 6, { mode: 'foot' });
      await g.talk([
        { who: 'Wes', text: "She's alive. He's holding her somewhere. And I'm going to find out where." },
      ]);
    },
  },

  // ===================================================== CHAPTER 5
  {
    chapter: 5, title: "Keeper's Watch", sub: 'North Point, midnight', mood: 'night',
    setup(g) {
      const L = g.places.lighthouse;
      g.mooredBoat(g.places.northPier.moor);
      const s = add(L.door, L.doorDir, 3);
      g.playerAt(s.x, s.z, toward(s, L.door));
      g.stand('nia', add(s, { x: 1, z: 0 }, 2), L.door);
      g.stand('theo', add(s, { x: -1, z: 0 }, 2), L.door);
    },
    async run(g) {
      const P = g.places, L = P.lighthouse;
      await g.card(0, this.title, this.sub);
      g.addClue(CLUES.keeperlog);
      await g.talk([
        { who: 'Theo', text: "There's only one place out there Voss could keep someone: his salvage platform, past the north-east reef." },
        { who: 'Nia', text: 'If Mara is there, she can see this lighthouse. Your mom used to signal you home with it, right?' },
        { who: 'Wes', text: "The keeper's code. It's in the old signal log." },
      ]);
      g.objective('Climb to the lamp room and send the keeper\'s signal');
      await g.reach(L.door, 2.5, { mode: 'foot' });
      await g.puzzle({
        answer: ['N', 'E', 'S', 'E'], kicker: "KEEPER'S SIGNAL", title: 'Signal the platform', button: 'Flash the lamp',
        clueIds: ['keeperlog'], hint: 'Follow the log line by line: the keeper\'s mark, toward the boat, home, toward the boat again.',
      });
      g.world.setBeam(true, P.platformBeamAngle);
      g.audio.chime(true);
      await g.wait(2.5);
      await g.talk([
        { who: 'Nia', text: 'Wes… out there. A light. On, off, on.' },
        { who: 'Wes', text: "North, east, south, east. She's answering. She's on the platform." },
      ]);
    },
  },
  {
    chapter: 5, title: 'Recon', sub: 'Circle the platform', mood: 'night',
    setup(g) {
      const P = g.places;
      g.mooredBoat(P.northPier.moor);
      g.playerInBoat();
      crewInBoat(g);
    },
    async run(g) {
      const P = g.places;
      await g.card(0, this.title, this.sub);
      g.objective('Sail out to the Voss platform, north-east of the lighthouse');
      await g.reach(P.platform, 90, { mode: 'boat' });
      await g.talk([{ who: 'Theo', text: "Get pictures of every side: guards, boats, where the cabin is. We'll need a plan." }]);
      await g.collect(P.platform.photoSpots, {
        verb: 'take a photo', onFoot: false, radius: 14,
        objective: (n, t) => `Circle the platform and photograph it from each yellow beam (${n}/${t})`,
        onEach: async () => { g.audio.chime(true); g.toast('Photo taken'); },
      });
      const near = deep(g, add(g.boat.pos, { x: 1, z: 0 }, 14));
      g.rivalAt({ ...near, heading: g.boat.heading + Math.PI });
      g.rival.seat(g.npcs.pike, 'driver');
      g.npcs.pike.visible = true;
      await g.talk([
        { who: 'Nia', text: "Boat coming in fast — no lights!" },
        { who: 'Deputy Pike', text: "Easy. Easy! It's me." },
        { who: 'Wes', text: 'You signed their permit. You let them take her.' },
        { who: 'Deputy Pike', text: "Voss said he'd ruin my family if I didn't sign. I've hated myself every day since." },
        { who: 'Deputy Pike', text: "I can't undo it. But I can help you bring her home. Tomorrow night. Meet me at the Marsh Dock." },
      ]);
    },
  },

  // ===================================================== CHAPTER 6
  {
    chapter: 6, title: "Pike's Plan", sub: 'Tools for the job', mood: 'dusk',
    setup(g) {
      const P = g.places;
      g.mooredBoat();
      g.playerAt(P.crewMid.x, P.crewMid.z, toward(P.crewMid, P.homeFront));
      g.stand('pike', P.crewA, P.crewMid);
      g.stand('nia', P.crewB, P.crewMid);
    },
    async run(g) {
      const P = g.places;
      await g.card(0, this.title, this.sub);
      await g.talk([
        { who: 'Deputy Pike', text: "At midnight I call in a fire at the boatyard. Half of Voss's crew goes ashore. That leaves two guards on the platform." },
        { who: 'Deputy Pike', text: "The cabin's padlocked. You'll need bolt cutters." },
        { who: 'Nia', text: "There's a pair in Wes's shed. On the porch." },
      ]);
      await g.collect([P.homeFront], {
        verb: 'grab the bolt cutters',
        objective: () => 'Grab the bolt cutters from the porch of your shack',
        onEach: async () => g.toast('Got the bolt cutters'),
      });
      g.objective('Back to the skiff');
      await g.reach(P.homeDock.moor, 4.5, { mode: 'any' });
      await g.talk([{ who: 'Deputy Pike', text: "Good luck, son. Bring her home." }]);
    },
  },
  {
    chapter: 6, title: 'The Platform', sub: 'Two guards. One door.', mood: 'night',
    setup(g) {
      const PL = g.places.platform;
      g.mooredBoat(PL.moor);
      crewInBoat(g);
      g.playerAt(PL.boardSpot.x, PL.boardSpot.z, toward(PL.boardSpot, PL.cabinDoor));
    },
    async run(g) {
      const PL = g.places.platform;
      await g.card(0, this.title, this.sub);
      await g.talk([
        { who: 'Theo', text: '(radio) The fire call worked. Two guards left on deck. The cabin is the white box by the crane.' },
      ]);
      g.objective('Reach the cabin door without being seen');
      await g.sneak(PL.cabinDoor, 1.6, PL.guardRoutes, { keepGuards: true });
      g.objective('Cut the padlock');
      let cut = false;
      await g.waitUntil(() => {
        g.action('Press E to cut the padlock', () => { cut = true; });
        return cut;
      });
      g.clearGuards();
      g.stand('mara', { x: PL.cabinDoor.x, z: PL.cabinDoor.z }, g.player.pos);
      await g.talk([
        { who: 'Mara Calder', text: '…Wes?' },
        { who: 'Wes', text: 'Mom.' },
        { who: 'Mara Calder', text: 'You read the marks. I knew you would. I knew it.' },
        { who: 'Mara Calder', text: "We hug later. Right now we run. They'll be back any minute." },
      ]);
    },
  },
  {
    chapter: 6, title: 'Breakout', sub: 'Full throttle', mood: 'night',
    setup(g) {
      const P = g.places, PL = P.platform;
      g.mooredBoat(PL.moor);
      g.playerInBoat();
      crewAndMara(g);
      const r = deep(g, { x: PL.x + 60, z: PL.z + 10 });
      g.rivalAt({ ...r, heading: heading(r, PL) });
    },
    async run(g) {
      const P = g.places;
      await g.card(0, this.title, this.sub);
      g.startRival('boatman');
      await g.talk([{ who: 'Mara Calder', text: "Their patrol boat! Head for the north pier. Pike will have the Coast Guard there." }]);
      await g.chase(deep(g, add(P.northPier.end, P.northPier.dir, 30)), 26, {
        objective: 'Outrun the patrol boat to the north pier!',
        failMsg: 'The patrol boat cut you off. Keep moving and stay out of its path.',
        label: 'PATROL BOAT', rivalMax: 21.5,
      });
      await g.talk([
        { who: 'Deputy Pike', text: '(over the radio) Coast Guard has the patrol boat. You\'re clear, Calders. Welcome home, Mara.' },
        { who: 'Mara Calder', text: 'Take us home, Wes. Then I\'ll tell you everything.' },
      ]);
    },
  },

  // ===================================================== CHAPTER 7
  {
    chapter: 7, title: "Mara's Story", sub: 'The truth about the Marisol', mood: 'dusk',
    setup(g) {
      const P = g.places;
      g.mooredBoat();
      g.playerAt(P.homeFront.x, P.homeFront.z, P.homeFront.yaw);
      const f = P.homeFront, d = P.homeDock.dir;
      g.stand('mara', add(f, d, 2.5), f);
      g.stand('nia', add(add(f, d, 2), { x: d.z, z: -d.x }, 2), f);
      g.stand('theo', add(add(f, d, 2), { x: -d.z, z: d.x }, 2), f);
    },
    async run(g) {
      await g.card(0, this.title, this.sub);
      await g.talk([
        { who: 'Mara Calder', text: "In 1750 a hurricane drove the Marisol onto the shoals. Her captain didn't let the gold sink with her." },
        { who: 'Mara Calder', text: 'He hid it in a cave under Hollow Key and sank a decoy in the blue hole. Then he built Fort Ashby to guard the secret.' },
        { who: 'Mara Calder', text: "Sterling found out I'd worked it out. He took me so I'd open the vault for him. I refused." },
        { who: 'Mara Calder', text: 'The vault door has a fox lock. The foxes at the fort tell you how to turn it, and the key adds the last turn. Do you have them?' },
      ]);
      await g.puzzle({
        answer: ['S', 'W', 'N', 'E'], kicker: 'THE FOX LOCK', title: 'Set the fox key', button: 'Test the key',
        clueIds: ['fox1', 'fox2', 'fox3', 'foxkey'],
        hint: 'Turn each ring to the direction of the fox with that number (I, II, III). Ring IV follows the bent tooth of the key.',
      });
      await g.talk([
        { who: 'Mara Calder', text: "South, west, north, east. That's it. That's the combination." },
        { who: 'Theo', text: 'Uh… guys. The Voss boat just tore out of the boatyard. Heading south.' },
        { who: 'Mara Calder', text: "Sterling's going for the vault himself. Wes, the skiff, now!" },
      ]);
    },
  },
  {
    chapter: 7, title: 'Race to Hollow Key', sub: 'Winner takes the Marisol', mood: 'day',
    setup(g) {
      const P = g.places, D = P.homeDock;
      g.mooredBoat();
      g.playerInBoat();
      crewAndMara(g);
      g.rivalAt(otherSide(D.moor, D.perp, 6));
    },
    async run(g) {
      const P = g.places, D = P.homeDock;
      await g.card(0, this.title, this.sub);
      await g.talk([{ who: 'Nia', text: "Dane's driving, Sterling's aboard. They have the faster boat, so we take the tighter line!" }]);
      g.objective('Beat the Voss boat to the Hollow Key pier!');
      const path = [add(D.end, D.dir, 45), P.hollowApproach].map((p) => deep(g, p));
      await g.race(path, P.hollowPier.end, 18, { speed: 16.5, driver: 'dane' });
      await g.talk([{ who: 'Mara Calder', text: 'We beat them! But not by much. Get to the cave!' }]);
    },
  },
  {
    chapter: 7, title: 'The Gold of the Marisol', sub: 'Hollow Key', mood: 'day',
    setup(g) {
      const P = g.places, H = P.hollowPier, C = P.hollowCave;
      g.mooredBoat(H.moor);
      const s = add(H.start, H.dir, -3);
      g.playerAt(s.x, s.z, toward(s, C.entrance));
      g.stand('mara', add(s, { x: H.dir.z, z: -H.dir.x }, 1.5), C.entrance);
      g.stand('nia', add(s, { x: -H.dir.z, z: H.dir.x }, 1.5), C.entrance);
      g.stand('theo', add(s, H.dir, 2), C.entrance);
    },
    async run(g) {
      const P = g.places, C = P.hollowCave;
      await g.card(0, this.title, this.sub);
      g.objective('Find the vault in the cave on Hollow Key');
      await g.reach(C.entrance, 3.5, { mode: 'foot' });
      g.stand('sterling', add(C.entrance, { x: 1, z: 0.4 }, 4), g.player.pos);
      g.stand('dane', add(C.entrance, { x: -0.6, z: 1 }, 4), g.player.pos);
      await g.talk([
        { who: 'Sterling Voss', text: "Thank you, Wes. You've done all the hard work. The key, please." },
        { who: 'Mara Calder', text: "It's over, Sterling. Kidnapping, fraud, a forged salvage permit." },
        { who: 'Sterling Voss', text: 'Who would ever—' },
        { who: 'Deputy Pike', text: "I would. Sterling Voss, Dane Voss, you're under arrest. The Coast Guard's on the beach behind you." },
      ]);
      g.stand('pike', add(C.entrance, { x: 0.3, z: -1 }, 5), g.npcs.sterling.position);
      await g.wait(0.6);
      g.hide('sterling');
      g.hide('dane');
      g.objective('Open the fox vault');
      g.markers.show([C.chest]);
      let opened = false;
      await g.waitUntil(() => {
        if (Math.hypot(g.player.pos.x - C.chest.x, g.player.pos.z - C.chest.z) < 3.2) g.action('Press E to turn the fox key', () => { opened = true; });
        return opened;
      });
      g.markers.clear();
      g.world.hollowLid.rotation.x = -1.1;
      g.world.hollowLid.position.z -= 0.3;
      g.world.hollowLid.position.y += 0.25;
      g.audio.chime(true);
      await g.talk([
        { who: 'Wes', text: '…Gold. Coins, bars, a crucifix the size of my arm. The whole cargo of the Marisol.' },
        { who: 'Theo', text: "Two hundred and seventy-six years, and it's been right here." },
        { who: 'Mara Calder', text: "It doesn't belong to the Vosses, and it doesn't belong to us. It belongs to this island. We'll make sure it stays here." },
        { who: 'Nia', text: 'So… what now?' },
        { who: 'Wes', text: "Now we go home. All of us." },
      ]);
    },
  },
];
