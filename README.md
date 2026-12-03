# Tidewater — Chapter One: The Bell Shoal

An open-world coastal adventure that runs in the browser: islands, boats, shipwrecks and a story told through missions.
It's built with Three.js.

## Run it

```
npm install      (first time only)
npm run dev      (opens the game in your browser)
```

Jump straight to a mission while testing, counting across all chapters (1–23): `http://localhost:5173/?mission=12`

## Controls

| Key | On foot | In the boat |
|---|---|---|
| W A S D | walk | throttle / brake / steer |
| Shift | sprint | |
| Mouse | camera | camera |
| E | interact, board the boat | dive, step ashore |
| Space | jump, next dialogue line | next dialogue line |
| J | journal (clues) | journal |
| Esc | pause / restart mission | |

## Story: seven chapters, 23 missions

Wes Calder's mother, the salvage diver Mara Calder, vanished a year ago. Her hidden clues lead Wes, Nia and
Theo into a fight with the rich Voss family over the lost gold of the 1750 wreck *Marisol*.

| Ch. | Title | Missions | Gameplay highlights |
|---|---|---|---|
| 1 | The Bell Shoal | Low Tide · Shakedown · The Bell Shoal · Keeper's Light · Run the Inlet · Gull Cay | boat course, diving, lighthouse puzzle, chase |
| 2 | The Calder Chart | Homeward · Fort Ashby · Deputy Pike | sunset sail, search the fort ruins |
| 3 | Voss Marine | Tail the Workboat · Night Shift · Lights On | tail a boat unseen, sneak past guards at night, escape |
| 4 | Hollow Key | The Blue Hole · Storm Front · An Offer | blue-hole dives, timed run through a storm, meet Sterling Voss |
| 5 | Signal | Keeper's Watch · Recon | night signal puzzle, photograph the Voss platform |
| 6 | The Platform | Pike's Plan · The Platform · Breakout | sneak onto the platform, rescue Mara, night chase |
| 7 | The Marisol | Mara's Story · Race to Hollow Key · The Gold of the Marisol | fox-lock puzzle, boat race, the finale |

- Progress saves at the start of every mission.
- **Chapter select** on the title screen jumps to any chapter. The clues from earlier chapters are added
  to your journal automatically.

## Characters

Wes, Nia, Theo and Dane are realistic 3D people. They're generated in Blender with the free MPFB
(MakeHuman) add-on and animated with idle, walk, run and sit clips made for them. The finished files are
`public/models/*.glb`.

To change a character (body, age, skin, hair, clothes), edit `tools/characters/characters.json`, then rebuild:

```
"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" -b -P tools/characters/build_character.py -- wes --preview
```

This writes `public/models/wes.glb` and a preview picture in `tools/characters/previews/`.
The animations are in `tools/characters/animate.py`.

## Code map

- `src/main.js` — game loop, mission runner, and the helpers the missions call
- `src/missions.js` — chapter 1, all clues, and the chapter list
- `src/chapters.js` — chapters 2–7
- `src/world.js`, `src/terrain.js` — islands, water, sky, buildings, docks, wreck, cave, trees
- `src/player.js`, `src/boat.js`, `src/camera.js` — movement, boat physics and rival AI, third-person camera
- `src/models.js`, `src/character.js` — 3D character loading and animation, plus the placeholder bodies
- `src/ui.js`, `src/style.css`, `index.html` — HUD, minimap, dialogue, puzzle, menus
