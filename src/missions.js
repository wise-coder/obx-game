// TIDEWATER — an original coastal adventure in seven chapters.
// Each mission has setup() (places everything; also used on retry) and run() (the script).
// Chapter 1 lives here; chapters 2-7 are in chapters.js.

const near = (a, b, r) => Math.hypot(a.x - b.x, a.z - b.z) < r;

export const CLUES = {
  log: { id: 'log', chapter: 1, name: "Mom's log page", glyph: 'S', text: '"Read my marks by their numbers. Then finish where I always finish — home, to the SOUTH." — M.C.' },
  bell: { id: 'bell', chapter: 1, name: 'Bronze bell clapper', glyph: 'E', text: 'An arrow is cut into the bronze, pointing EAST. Scratched beside it: I.' },
  compass: { id: 'compass', chapter: 1, name: 'Brass compass lid', glyph: 'N', text: 'The needle has been soldered in place, frozen on NORTH. Engraved: II.' },
  coin: { id: 'coin', chapter: 1, name: 'Silver eight-real coin', glyph: 'W', text: 'An arrow has been punched through the silver, pointing WEST. Stamped: III.' },
  fox1: { id: 'fox1', chapter: 2, name: 'Fox stone I', glyph: 'S', text: 'A fox carved into the old fort wall, its tail pointing SOUTH. Numbered I.' },
  fox2: { id: 'fox2', chapter: 2, name: 'Fox stone II', glyph: 'W', text: 'The second fox looks WEST. Numbered II.' },
  fox3: { id: 'fox3', chapter: 2, name: 'Fox stone III', glyph: 'N', text: 'The third fox faces NORTH. Numbered III.' },
  photo: { id: 'photo', chapter: 2, name: 'Faded photograph', glyph: '?', text: 'Mom and Deputy Ray Pike on the Marsh Dock, the week she vanished. On the back: "Ray knows."' },
  permit: { id: 'permit', chapter: 3, name: 'Voss salvage permit', glyph: '!', text: '"Exclusive salvage rights — Hollow Key blue hole." Signed: Sterling Voss. Countersigned: Deputy R. Pike.' },
  ingot: { id: 'ingot', chapter: 4, name: 'Gold ingot', glyph: 'Au', text: 'Stamped with a cross and the year 1750. Too heavy to be a fake.' },
  foxkey: { id: 'foxkey', chapter: 4, name: 'Iron fox key', glyph: 'E', text: 'An old iron key with a fox-head bow. Its last tooth is bent toward the EAST. Numbered IV.' },
  slate: { id: 'slate', chapter: 4, name: "Mom's dive slate", glyph: 'M', text: `"The hole is a decoy. The Marisol's gold went under Hollow Key. The fox key opens it — follow the foxes in order." — M.C.` },
  keeperlog: { id: 'keeperlog', chapter: 5, name: "Keeper's signal log", glyph: '★', text: `"Calling a boat in the dark: first the keeper's own mark (NORTH), then toward the boat (EAST), then home (SOUTH), then the boat again (EAST)."` },
};
export const PUZZLE_ANSWER = ['E', 'N', 'W', 'S'];

export function crewInBoat(g) {
  g.boat.seat(g.npcs.nia, 'p1');
  g.boat.seat(g.npcs.theo, 'p2');
}

import { LATER_MISSIONS, LATER_CHAPTERS } from './chapters.js';

const CHAPTER_ONE = [
  {
    chapter: 1,
    title: 'Low Tide',
    sub: 'Halyard Island · Outer Carolina coast',
    setup(g) {
      const P = g.places;
      g.mooredBoat();
      g.playerAt(P.homeFront.x, P.homeFront.z, P.homeFront.yaw);
      g.stand('nia', P.crewA, P.homeFront);
      g.stand('theo', P.crewB, P.homeFront);
      g.hide('dane');
    },
    async run(g) {
      const P = g.places;
      await g.card(1, this.title, this.sub);
      await g.talk([
        { who: 'Wes', text: "A year ago today, Mom's salvage boat drifted back into the harbor with nobody aboard." },
        { who: 'Wes', text: "The island moved on. The Coast Guard moved on. I didn't." },
      ]);
      g.objective('Meet Nia and Theo down at the Marsh Dock');
      await g.reach(P.crewMid, 4, { mode: 'foot' });
      await g.talk([
        { who: 'Nia', text: 'Wes! Took you long enough. Theo found something in your mom\'s old dive bag.' },
        { who: 'Theo', text: 'Sewn into the lining. A waterproof log page — her handwriting, a sketch of a ship\'s bell, and coordinates.' },
        { who: 'Wes', text: 'Those numbers… that\'s the Bell Shoal. Nobody dives there. The current eats boats.' },
        { who: 'Nia', text: 'Which is exactly why she did. I rebuilt the skiff\'s engine last night. Let\'s go find out what she found.' },
      ]);
      g.addClue(CLUES.log);
    },
  },

  {
    chapter: 1,
    title: 'Shakedown',
    sub: 'Test the skiff before open water',
    setup(g) {
      const D = g.places.homeDock;
      g.mooredBoat();
      const p = { x: D.end.x - D.dir.x * 3, z: D.end.z - D.dir.z * 3 };
      g.playerAt(p.x, p.z, Math.atan2(D.perp.x, D.perp.z));
      crewInBoat(g);
      g.hide('dane');
    },
    async run(g) {
      await g.card(2, this.title, this.sub);
      g.objective('Climb aboard the skiff');
      await g.waitUntil(() => g.player.inBoat);
      await g.talk([
        { who: 'Nia', text: "She's been rebuilt twice and sunk once. Run her through the channel markers so I know she won't quit on us out there." },
        { who: 'Nia', text: 'W to throttle, S to brake, A and D to steer. Try not to hit the sandbars.' },
      ]);
      await g.ringCourse(g.places.rings);
      await g.talk([
        { who: 'Nia', text: 'Okay. She holds. I take back half of what I said about her.' },
        { who: 'Theo', text: 'The shoal is east-southeast. Follow the marker on your map.' },
      ]);
    },
  },

  {
    chapter: 1,
    title: 'The Bell Shoal',
    sub: 'Where the current eats boats',
    setup(g) {
      const D = g.places.homeDock;
      g.boatAt(D.end.x + D.dir.x * 30, D.end.z + D.dir.z * 30, -D.angle);
      g.playerInBoat();
      crewInBoat(g);
      g.hide('dane');
    },
    async run(g) {
      const P = g.places;
      await g.card(3, this.title, this.sub);
      g.objective('Take the skiff out to the Bell Shoal');
      await g.reach(P.shoal, 60, { mode: 'boat' });
      await g.talk([
        { who: 'Theo', text: 'Sonar is lighting up. Three hard contacts on the bottom, right where her sketch said.' },
        { who: 'Wes', text: 'Park over each one. I\'ll go down.' },
      ]);
      const relics = [
        { p: P.relics[0], clue: CLUES.bell, done: false },
        { p: P.relics[1], clue: CLUES.compass, done: false },
        { p: P.relics[2], clue: CLUES.coin, done: false },
      ];
      let busy = false;
      const left = () => relics.filter((r) => !r.done);
      const refresh = () => {
        g.objective(`Drive the skiff to a yellow beam, stop on it and press E to dive (${3 - left().length}/3 found)`);
        g.markers.show(left().map((r) => r.p));
      };
      refresh();
      g.needBoat = true;
      await g.waitUntil(() => {
        if (busy) return false;
        if (!left().length) return true;
        const r = left().find((x) => g.player.inBoat && near(g.boat.pos, x.p, 8));
        if (r) {
          if (Math.abs(g.boat.speed) > 3) g.action('Slow down to dive', null);
          else g.action('Press E to dive', async () => {
            busy = true;
            g.boat.speed = 0;
            await g.fade(true);
            await g.wait(0.9);
            r.done = true;
            g.addClue(r.clue);
            await g.fade(false);
            g.toast(`Found: ${r.clue.name}`);
            refresh();
            busy = false;
          });
        }
        return false;
      });
      g.markers.clear();
      g.needBoat = false;
      await g.talk([
        { who: 'Wes', text: 'A bell clapper. A compass lid. A coin. Every one of them has a mark cut into it — and a number.' },
        { who: 'Theo', text: 'She didn\'t lose these. She hid them. Her log says "read my marks by their numbers"… that\'s a combination.' },
        { who: 'Nia', text: 'For what, though?' },
        { who: 'Wes', text: 'The old lighthouse on North Point. Mom used to say the keeper\'s lens "points the way home." I thought it was just a saying.' },
      ]);
    },
  },

  {
    chapter: 1,
    title: "Keeper's Light",
    sub: 'North Point lighthouse',
    setup(g) {
      const P = g.places;
      g.boatAt(P.shoal.x, P.shoal.z, Math.PI * 0.9);
      g.playerInBoat();
      crewInBoat(g);
      g.hide('dane');
    },
    async run(g) {
      const P = g.places;
      await g.card(4, this.title, this.sub);
      g.objective('Sail to the north pier below the lighthouse');
      await g.reach(P.northPier.end, 16, { mode: 'boat' });
      g.objective('Step ashore (E) and climb up to the lighthouse door');
      await g.reach(P.lighthouse.door, 3, { mode: 'foot' });
      await g.talk([
        { who: 'Wes', text: 'The lock\'s been forced. Fresh scratches. Someone got here before us.' },
        { who: 'Wes', text: 'But they didn\'t get the lens to turn. There\'s a brass dial plate on the mechanism — four rings, each with a compass point.' },
      ]);
      await g.puzzle();
      g.world.setBeam(true, P.beamAngle);
      g.audio.chime(true);
      await g.talk([
        { who: 'Wes', text: 'The whole lens is turning… The beam\'s pointing straight across the water. At Gull Cay.' },
        { who: 'Wes', text: 'And behind the dial plate — Mom\'s dive knife. Wrapped around the handle: "Gull Cay. Low tide. — M."' },
      ]);
    },
  },

  {
    chapter: 1,
    title: 'Run the Inlet',
    sub: "The Vosses don't share",
    setup(g) {
      const P = g.places;
      const d = P.lighthouse.door;
      g.mooredBoat(P.northPier.moor);
      g.playerAt(d.x, d.z, Math.atan2(P.lighthouse.doorDir.x, P.lighthouse.doorDir.z));
      crewInBoat(g);
      g.stand('dane', P.daneSpot, d);
      g.world.setBeam(true, P.beamAngle);
      g.rivalAt(P.rivalMoor);
    },
    async run(g) {
      const P = g.places;
      await g.card(5, this.title, this.sub);
      await g.talk([
        { who: 'Dane Voss', text: 'Calder. My father has been looking for that bell for six years. Whatever you pulled off the shoal belongs to Voss Marine.' },
        { who: 'Wes', text: 'Funny. It had my mother\'s name scratched on it.' },
        { who: 'Dane Voss', text: 'Your mother trespassed on our salvage claim. Look how that turned out for her.' },
        { who: 'Nia', text: 'WES! GET IN THE BOAT!' },
      ]);
      g.objective('Get back to the skiff — fast!');
      g.markers.show([g.boat.pos.clone()]);
      await g.waitUntil(() => g.player.inBoat);
      g.markers.clear();
      g.startRival();
      await g.talk([{ who: 'Theo', text: "He's in the Voss boat — and that thing is faster than us! Lose him in the cay shallows!" },
        { who: 'Nia', text: "He's flooding his engine — GO! Gull Cay, follow the light!" }]);
      await g.chase(P.gullApproach, 26);
      await g.talk([
        { who: 'Nia', text: "He's peeling off! That hull draws too much water to follow us into the cay." },
        { who: 'Theo', text: 'He\'ll be back. With his father.' },
      ]);
    },
  },

  {
    chapter: 1,
    title: 'Gull Cay',
    sub: 'Low tide',
    setup(g) {
      const P = g.places;
      g.boatAt(P.gullApproach.x, P.gullApproach.z, -P.gullPier.angle + Math.PI);
      g.playerInBoat();
      crewInBoat(g);
      g.hide('dane');
      g.world.setBeam(true, P.beamAngle);
    },
    async run(g) {
      const P = g.places;
      await g.card(6, this.title, this.sub);
      g.objective('Tie up at the Gull Cay landing and step ashore (E)');
      g.markers.show([P.gullPier.end]);
      await g.waitUntil(() => !g.player.inBoat);
      g.markers.clear();
      const pd = P.gullPier;
      g.stand('nia', { x: pd.start.x + pd.perp.x * 1.2, z: pd.start.z + pd.perp.z * 1.2 }, P.cave);
      g.stand('theo', { x: pd.start.x - pd.perp.x * 1.2, z: pd.start.z - pd.perp.z * 1.2 }, P.cave);
      g.objective('Find the rock cave beyond the dunes');
      await g.reach(P.cave.entrance, 3.5, { mode: 'foot' });
      g.objective('Search the cave');
      g.markers.show([P.cave.chest]);
      let opened = false;
      await g.waitUntil(() => {
        if (near(g.player.pos, P.cave.chest, 3.2)) g.action('Press E to open the iron box', () => { opened = true; });
        return opened;
      });
      g.markers.clear();
      g.world.chestLid.rotation.x = -1.1;
      g.world.chestLid.position.z -= 0.3;
      g.world.chestLid.position.y += 0.25;
      g.audio.chime(true);
      await g.talk([
        { who: 'Wes', text: 'An iron box, sealed with wax. The Calder knot pressed into it.' },
        { who: 'Wes', text: 'Inside: a waterproof case. A chart I\'ve never seen. And a voice recorder.' },
        { who: 'Mara Calder (recording)', text: "Wes. If you're hearing this, you read the marks — I knew you would." },
        { who: 'Mara Calder (recording)', text: "The ship on the Bell Shoal isn't the Marisol. It's a decoy, sunk on purpose in 1750. The real treasure never left the Carolinas." },
        { who: 'Mara Calder (recording)', text: "Sterling Voss knows. Don't trust him. Don't trust anyone on his payroll. And Wes — I'm not gone. Follow the chart." },
        { who: 'Wes', text: '…She\'s alive.' },
      ]);
    },
  },
];

export const CHAPTERS = [
  { n: 1, title: 'The Bell Shoal', sub: 'A missing mother. A drowned ship.' },
  ...LATER_CHAPTERS,
];
export const MISSIONS = [...CHAPTER_ONE, ...LATER_MISSIONS];
