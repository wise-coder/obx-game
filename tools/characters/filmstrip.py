"""
Renders a side-view filmstrip of a character's walk and run cycles, to check the animation by eye.

  blender -b -P tools/characters/filmstrip.py -- wes
Writes tools/characters/previews/<name>_walk_strip_<n>.png and <name>_run_strip_<n>.png.
"""
import json
import math
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
name = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "wes"
sys.argv = [sys.argv[0], "--", name]
src = open(os.path.join(HERE, "build_character.py"), encoding="utf-8").read().replace("\nmain()\n", "\n")
exec(compile(src, os.path.join(HERE, "build_character.py"), "exec"))

import animate  # noqa: E402

spec = json.load(open(os.path.join(HERE, "characters.json"), encoding="utf-8"))[name]
basemesh, rig = build(spec)  # noqa: F821
animate.create_actions(rig, spec)
scene = bpy.context.scene
render_preview(rig, os.path.join(HERE, "previews", "_tmp.png"), "walk", 1)  # noqa: F821  (sets up camera/lights)
cam = scene.camera
cam.location = (3.6, 0.0, 1.0)
cam.rotation_euler = (math.radians(90), 0, math.radians(90))
scene.render.resolution_x, scene.render.resolution_y = 300, 520
for clip, frames in (("walk", 32), ("run", 20)):
    rig.animation_data.action = bpy.data.actions[clip]
    for i in range(4):
        scene.frame_set(1 + int(i * frames / 4))
        scene.render.filepath = os.path.join(HERE, "previews", f"{name}_{clip}_strip_{i}.png")
        bpy.ops.render.render(write_still=True)
os.remove(os.path.join(HERE, "previews", "_tmp.png"))
