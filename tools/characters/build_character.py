"""
Builds one Tidewater character in Blender with MPFB (MakeHuman) and exports it as a rigged,
animated GLB for the game.

Run (from the project root; MPFB must be installed as a Blender extension):
  blender -b -P tools/characters/build_character.py -- wes
  blender -b -P tools/characters/build_character.py -- wes --preview   # also renders a PNG preview

Characters are defined in characters.json next to this file. Animations (idle, walk, run, sit)
are authored procedurally in animate.py, on MPFB's Mixamo-compatible skeleton.
"""
import bpy
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, HERE)

import animate  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
NAME = argv[0] if argv else "wes"
PREVIEW = "--preview" in argv
OUT_DIR = os.path.join(ROOT, "public", "models")

try:  # MPFB installed as a Blender 4.2+ extension
    from bl_ext.user_default.mpfb.services.humanservice import HumanService  # noqa: E402
    from bl_ext.user_default.mpfb.services.assetservice import AssetService  # noqa: E402
except ImportError:  # legacy add-on install
    from mpfb.services.humanservice import HumanService  # noqa: E402
    from mpfb.services.assetservice import AssetService  # noqa: E402


def log(*a):
    print("[tidewater]", *a, flush=True)


def find(fragment, subdir):
    """Resolve an asset by file name fragment, e.g. 'short02.mhclo' in 'hair'."""
    p = AssetService.find_asset_absolute_path(fragment, subdir)
    if p:
        return p
    for cand in AssetService.list_mhclo_assets(subdir) + AssetService.list_mhmat_assets(subdir):
        if fragment.lower() in str(cand).lower():
            return str(cand)
    raise FileNotFoundError(f"asset '{fragment}' not found in '{subdir}'")


def clear_scene():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)


def build(spec):
    clear_scene()
    macro = {
        "gender": spec["gender"], "age": spec["age"], "muscle": spec["muscle"], "weight": spec["weight"],
        "proportions": spec.get("proportions", 0.6), "height": spec["height"], "cupsize": spec.get("cupsize", 0.5),
        "firmness": spec.get("firmness", 0.6), "race": spec["race"],
    }
    basemesh = HumanService.create_human(mask_helpers=True, detailed_helpers=True, extra_vertex_groups=True,
                                         feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
    log("basemesh", basemesh.name, "verts", len(basemesh.data.vertices))

    # the skeleton must exist before anything is put on, so MPFB binds clothes/hair/eyes to it
    rig = HumanService.add_builtin_rig(basemesh, spec.get("rig", "game_engine"), import_weights=True)
    log("rig", rig.name, "bones", len(rig.data.bones))

    if spec.get("skin"):
        HumanService.set_character_skin(find(spec["skin"], "skins"), basemesh, skin_type="GAMEENGINE")

    for subdir, key in (("eyes", "eyes"), ("eyebrows", "eyebrows"), ("eyelashes", "eyelashes"), ("teeth", "teeth"), ("tongue", "tongue")):
        if spec.get(key):
            HumanService.add_mhclo_asset(find(spec[key], subdir), basemesh, asset_type=subdir.capitalize(),
                                         subdiv_levels=0, material_type="MAKESKIN")
    if spec.get("hair"):
        HumanService.add_mhclo_asset(find(spec["hair"], "hair"), basemesh, asset_type="Hair", subdiv_levels=0, material_type="MAKESKIN")
    before = set(bpy.data.objects)
    for c in spec.get("clothes", []):
        HumanService.add_mhclo_asset(find(c, "clothes"), basemesh, asset_type="Clothes", subdiv_levels=0, material_type="MAKESKIN")
    clothes = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]

    # MakeHuman's per-garment delete masks are coarse (they cut skin the garment doesn't cover);
    # replace them with the precise ray-cast mask below
    for mod in [m for m in basemesh.modifiers if m.type == "MASK" and m.name.startswith("Delete.")]:
        basemesh.modifiers.remove(mod)
    hide_under_clothes(basemesh, clothes)
    return basemesh, rig


def hide_under_clothes(basemesh, clothes, margin=0.016):
    """Hide body skin that sits inside or just under a garment so it can't poke through when moving."""
    from mathutils.bvhtree import BVHTree
    deps = bpy.context.evaluated_depsgraph_get()
    trees = [BVHTree.FromObject(c, deps) for c in clothes]
    # use the body's final shape (MPFB body settings live in shape keys, not in v.co)
    masks = [m for m in basemesh.modifiers if m.type == "MASK"]
    for m in masks:
        m.show_viewport = False
    deps.update()
    shaped = basemesh.evaluated_get(deps).to_mesh()
    final = [(v.co.copy(), v.normal.copy()) for v in shaped.vertices]
    basemesh.evaluated_get(deps).to_mesh_clear()
    for m in masks:
        m.show_viewport = True
    hidden = []
    mw = basemesh.matrix_world
    names = {g.index: g.name for g in basemesh.vertex_groups}
    protect = ("head", "neck_01", "hand_", "thumb_", "index_", "middle_", "ring_", "pinky_")
    for v in basemesh.data.vertices:
        bone_w = [(g.weight, names[g.group]) for g in v.groups if names[g.group] in basemesh.parent.data.bones]
        if bone_w and max(bone_w)[1].startswith(protect):
            continue
        co = mw @ final[v.index][0]
        n = (mw.to_3x3() @ final[v.index][1]).normalized()
        for tree in trees:
            # covered = a ray shot straight out of the skin hits the garment within a few cm
            hit, _, _, d = tree.ray_cast(co - n * 0.004, n, 0.08)
            if hit is not None:
                hidden.append(v.index)
                break
    group = basemesh.vertex_groups.new(name="UnderClothes")
    group.add(hidden, 1.0, "REPLACE")
    mod = basemesh.modifiers.new("Hide under clothes", "MASK")
    mod.vertex_group = "UnderClothes"
    mod.invert_vertex_group = True
    log("hidden under clothes:", len(hidden), "vertices")


def tint_materials(spec):
    """Optional colour overrides so each character's outfit reads clearly in game."""
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        for slot in obj.material_slots:
            m = slot.material
            if not m or not m.use_nodes:
                continue
            for rule in spec.get("tints", []):
                if rule["match"].lower() in (obj.name + " " + m.name).lower():
                    for n in m.node_tree.nodes:
                        if n.type == "BSDF_PRINCIPLED":
                            base = n.inputs["Base Color"]
                            if base.is_linked:
                                # multiply the texture by a colour so the fabric pattern stays
                                link = base.links[0]
                                mix = m.node_tree.nodes.new("ShaderNodeMix")
                                mix.data_type = "RGBA"
                                mix.blend_type = "MULTIPLY"
                                mix.inputs["Factor"].default_value = 1.0
                                m.node_tree.links.new(link.from_socket, mix.inputs["A"])
                                mix.inputs["B"].default_value = (*rule["color"], 1.0)
                                m.node_tree.links.new(mix.outputs["Result"], base)
                            else:
                                base.default_value = (*rule["color"], 1.0)


def shrink_textures(max_size=1024):
    """Keep the web download small: cap every texture at max_size px."""
    for img in bpy.data.images:
        w, h = img.size
        if max(w, h) > max_size:
            k = max_size / max(w, h)
            img.scale(max(1, int(w * k)), max(1, int(h * k)))


def export(rig, path):
    shrink_textures()
    bpy.ops.object.select_all(action="DESELECT")
    rig.select_set(True)
    for child in rig.children_recursive:
        if child.type == "MESH":
            child.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True,
        export_apply=True, export_skins=True, export_animations=True,
        export_animation_mode="ACTIONS", export_force_sampling=True, export_yup=True,
        export_image_format="JPEG", export_jpeg_quality=82,
        export_morph=False,
    )
    log("exported", path, os.path.getsize(path) // 1024, "KB")


def render_preview(rig, path, action=None, frame=1):
    scene = bpy.context.scene
    if action:
        rig.animation_data.action = bpy.data.actions[action]
    scene.frame_set(frame)
    if scene.camera is None:
        setup_stage(scene, rig)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    log("preview", path)


def setup_stage(scene, rig):
    cam_data = bpy.data.cameras.new("cam")
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    height = max((rig.matrix_world @ v.co).z for o in rig.children_recursive if o.type == "MESH" for v in o.data.vertices)
    cam.location = (0.0, -1.9 * height, height * 0.53)
    cam.rotation_euler = (math.radians(90), 0, 0)
    cam_data.lens = 50
    scene.camera = cam
    for loc, energy, size in (((2.5, -3, 4), 900, 3), ((-3, -1, 2.5), 300, 4), ((0, 3, 3), 400, 2)):
        ld = bpy.data.lights.new("l", "AREA")
        ld.energy, ld.size = energy, size
        lo = bpy.data.objects.new("l", ld)
        lo.location = loc
        lo.rotation_euler = (0, 0, 0)
        track = lo.constraints.new("TRACK_TO")
        track.target = rig
        scene.collection.objects.link(lo)
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.32, 0.36, 0.4, 1)
    scene.world = world
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 560, 760


def main():
    specs = json.load(open(os.path.join(HERE, "characters.json"), encoding="utf-8"))
    spec = specs[NAME]
    basemesh, rig = build(spec)
    tint_materials(spec)
    animate.create_actions(rig, spec)
    os.makedirs(OUT_DIR, exist_ok=True)
    export(rig, os.path.join(OUT_DIR, f"{NAME}.glb"))
    if PREVIEW:
        prev_dir = os.path.join(HERE, "previews")
        os.makedirs(prev_dir, exist_ok=True)
        render_preview(rig, os.path.join(prev_dir, f"{NAME}_idle.png"), "idle", 1)
        render_preview(rig, os.path.join(prev_dir, f"{NAME}_walk.png"), "walk", 8)
        render_preview(rig, os.path.join(prev_dir, f"{NAME}_sit.png"), "sit", 1)


main()
