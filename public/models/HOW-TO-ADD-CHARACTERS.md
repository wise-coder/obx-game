# Adding real 3D characters

The game automatically loads proper rigged 3D characters from this folder.
If a file is missing, that character uses the simple placeholder body.

## Files the game looks for

```
public/models/wes.fbx     Wes Calder   (main character)
public/models/nia.fbx     Nia          (boat mechanic)
public/models/theo.fbx    Theo         (the brains)
public/models/dane.fbx    Dane Voss    (rival)

public/models/anims/idle.fbx
public/models/anims/walk.fbx
public/models/anims/run.fbx
public/models/anims/sit.fbx
```

`.glb` files work too, for example `wes.glb`.

## Getting them free from Mixamo (about 15 minutes)

1. Go to https://www.mixamo.com and sign in with a free Adobe account.
2. Open the **Characters** tab and pick a character for each role.
   - Choose stylized, realistic-looking people in casual clothes.
3. With a character selected, click **Download**:
   - Format: **FBX Binary (.fbx)**
   - Pose: **T-pose**
   - Save it as `wes.fbx`, `nia.fbx`, `theo.fbx` or `dane.fbx` in this folder.
4. Open the **Animations** tab and search for each animation below.
   - Tick **In Place** if the option appears.
   - Download with **Skin: Without Skin**, then save into `anims/`:
     - "Breathing Idle" → `idle.fbx`
     - "Walking" → `walk.fbx`
     - "Running" → `run.fbx`
     - "Sitting Idle" → `sit.fbx`
5. Refresh the game. The new characters appear straight away.

All Mixamo characters share one skeleton, so one set of animations works for every character.

## Using your own characters

Make or buy a character in Blender, Character Creator, or from Sketchfab or CGTrader. Rig it with a
Mixamo skeleton: upload it to Mixamo and use auto-rig. Export it as FBX or GLB with the names above.
