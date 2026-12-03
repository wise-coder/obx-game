"""
Procedural animation clips for MPFB's Mixamo-compatible skeleton.

All rotations are described in the armature's rest space (Blender: Z up, character faces -Y,
character's left is +X) and converted into each pose bone's local frame, so the same numbers work
for every body shape MPFB generates.

Sign conventions (rotation about +X):
  legs / arms swing forward  -> negative angle
  knee bends (shin goes back) -> positive angle
  spine / head lean forward   -> positive angle
"""
import math
import bpy
from mathutils import Quaternion, Vector

X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
FPS = 30


# Role names used below -> bone names in each MPFB skeleton.
GAME_ENGINE = {
    "Hips": "pelvis", "Spine": "spine_01", "Spine1": "spine_02", "Spine2": "spine_03", "Neck": "neck_01", "Head": "head",
    "LeftShoulder": "clavicle_l", "RightShoulder": "clavicle_r", "LeftArm": "upperarm_l", "RightArm": "upperarm_r",
    "LeftForeArm": "lowerarm_l", "RightForeArm": "lowerarm_r", "LeftHand": "hand_l", "RightHand": "hand_r",
    "LeftUpLeg": "thigh_l", "RightUpLeg": "thigh_r", "LeftLeg": "calf_l", "RightLeg": "calf_r",
    "LeftFoot": "foot_l", "RightFoot": "foot_r",
}
for _f in ("index", "middle", "ring", "pinky", "thumb"):
    for _i in (1, 2, 3):
        GAME_ENGINE[f"Left{_f}{_i}"] = f"{_f}_0{_i}_l"
        GAME_ENGINE[f"Right{_f}{_i}"] = f"{_f}_0{_i}_r"


def bone_map(rig):
    if "pelvis" in rig.data.bones:
        return GAME_ENGINE
    return {k: "mixamorig:" + k for k in GAME_ENGINE}


class Poser:
    def __init__(self, rig):
        self.rig = rig
        self.map = bone_map(rig)
        self.role = {v: k for k, v in self.map.items()}
        self.rest = {pb.name: rig.data.bones[pb.name].matrix_local.to_quaternion() for pb in rig.pose.bones}
        self.rest_m = {pb.name: rig.data.bones[pb.name].matrix_local.to_3x3() for pb in rig.pose.bones}
        hips = rig.data.bones[self.map["Hips"]]
        self.hips_z = hips.head_local.z
        self.arm_drop = {side: self._arm_drop(side) for side in ("Left", "Right")}
        # MPFB's rest pose has the elbows pre-bent ~45 deg forward; straighten them so the clips
        # control the real elbow bend. Stored as bone-local corrections applied before posing.
        self.rest_fix = {}
        for side in ("Left", "Right"):
            up, fore = self.map[side + "Arm"], self.map[side + "ForeArm"]
            bu, bf = rig.data.bones[up], rig.data.bones[fore]
            du = (bu.tail_local - bu.head_local).normalized()
            df = (bf.tail_local - bf.head_local).normalized()
            Q = df.rotation_difference(du)
            M = self.rest[fore]
            self.rest_fix[fore] = M.inverted() @ Q @ M
        # finger curl axes: in the rest pose palms face down, so a finger curls by turning toward -Z
        self.curl_axis = {}
        for role, bname in self.map.items():
            if any(f in role for f in ("index", "middle", "ring", "pinky", "thumb")) and bname in rig.data.bones:
                bb = rig.data.bones[bname]
                d = (bb.tail_local - bb.head_local).normalized()
                ax = d.cross(Vector((0, 0, -1)))
                if ax.length > 1e-4:
                    self.curl_axis[bname] = ax.normalized()

    def _arm_drop(self, side):
        """Rotation (armature space) taking this arm from its rest pose to hanging ~80 deg below horizontal."""
        bone = self.rig.data.bones[self.map[side + "Arm"]]
        v = (bone.tail_local - bone.head_local).normalized()
        sx = 1 if side == "Left" else -1
        a = math.radians(80)
        target = Vector((sx * math.cos(a), 0.02, -math.sin(a))).normalized()
        return v.rotation_difference(target)

    @staticmethod
    def world_rotation(pairs):
        R = Quaternion()
        for item in pairs:
            q = item if isinstance(item, Quaternion) else Quaternion(item[0], item[1])
            R = q @ R
        return R

    def apply(self, pose, frame):
        """
        Each bone's (axis, angle) pairs are rotations about armature-space axes, applied to the bone
        *where its parent has already carried it*. So "bend the elbow about X" still means a forward
        bend after the upper arm has been lowered, instead of twisting around the rest-pose hinge.
        """
        posed = {}  # bone name -> armature-space rotation after posing

        def visit(pb):
            bone = pb.bone
            if bone.parent:
                rel = self.rest[bone.parent.name].inverted() @ self.rest[bone.name]
                carried = posed[bone.parent.name] @ rel
            else:
                carried = self.rest[bone.name]
            pairs = pose.get(self.role.get(pb.name, ""), [])
            fix = self.rest_fix.get(pb.name, Quaternion())
            if pairs and pairs[0][0] == "curl":
                # finger curl is defined relative to the hand itself, not the world
                ax = self.curl_axis.get(pb.name)
                if ax is not None:
                    M = self.rest[pb.name]
                    fix = M.inverted() @ Quaternion(ax, pairs[0][1]) @ M
                pairs = []
            R = self.world_rotation(pairs) if pairs else Quaternion()
            carried = carried @ fix
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = fix @ (carried.inverted() @ R @ carried)
            pb.keyframe_insert("rotation_quaternion", frame=frame)
            posed[pb.name] = R @ carried
            for child in pb.children:
                visit(child)

        for pb in self.rig.pose.bones:
            if pb.parent is None:
                visit(pb)
        hips = self.rig.pose.bones[self.map["Hips"]]
        off = Vector(pose.get("_hips_offset", (0, 0, 0)))
        hips.location = self.rest_m[hips.name].inverted() @ off
        hips.keyframe_insert("location", frame=frame)


def relaxed_fingers(pose, curl=1.0):
    """Natural half-closed hands: each finger joint curls toward the palm, the thumb tucks in."""
    for side in ("Left", "Right"):
        for f, spread in (("index", 0.0), ("middle", 0.08), ("ring", 0.16), ("pinky", 0.26)):
            pose[f"{side}{f}1"] = [("curl", 0.25 * curl * (1 + spread))]
            pose[f"{side}{f}2"] = [("curl", 0.4 * curl * (1 + spread))]
            pose[f"{side}{f}3"] = [("curl", 0.3 * curl)]
        pose[f"{side}thumb2"] = [("curl", 0.15 * curl)]
        pose[f"{side}thumb3"] = [("curl", 0.2 * curl)]
    return pose


def arms_down(p, swing_l=0.0, swing_r=0.0, elbow_l=-0.2, elbow_r=-0.2, out=0.0, curl=1.0):
    return relaxed_fingers({
        "LeftArm": [p.arm_drop["Left"], (Y, -out), (X, swing_l)],
        "RightArm": [p.arm_drop["Right"], (Y, out), (X, swing_r)],
        "LeftForeArm": [(X, elbow_l)],
        "RightForeArm": [(X, elbow_r)],
        # wrists trail the swing a little, like relaxed hands do
        "LeftHand": [(Y, 0.1), (X, 0.25 * swing_l)],
        "RightHand": [(Y, -0.1), (X, 0.25 * swing_r)],
        # collarbones follow the arm so the whole shoulder moves, not just the arm
        "LeftShoulder": [(X, 0.18 * swing_l)],
        "RightShoulder": [(X, 0.18 * swing_r)],
    }, curl)


def idle(p, t):
    ph = 2 * math.pi * t
    br = math.sin(ph)
    sway = math.sin(ph * 0.5)
    # relaxed arms drift with breathing and the slow weight shift
    pose = arms_down(p,
                     swing_l=0.05 * br + 0.06 * math.sin(ph * 0.5 + 0.4),
                     swing_r=-0.04 * br + 0.06 * math.sin(ph * 0.5 + 2.0),
                     elbow_l=-0.22 - 0.06 * math.sin(ph + 0.6),
                     elbow_r=-0.26 - 0.06 * math.sin(ph + 1.9),
                     out=-0.03 * br)
    pose.update({
        "Spine": [(X, 0.01 * br)],
        "Spine2": [(X, -0.025 * br)],
        "Neck": [(X, 0.02 * br)],
        "Head": [(Z, 0.12 * math.sin(ph * 0.5 + 1)), (X, 0.03)],
        "Hips": [(Y, 0.025 * sway)],
        "LeftUpLeg": [(Y, -0.025 * sway + 0.045), (Z, -0.05)],
        "RightUpLeg": [(Y, -0.025 * sway - 0.045), (Z, 0.05)],
        "_hips_offset": (0.012 * sway, 0, -0.004 * (1 - br)),
    })
    return pose


def gait(p, t, run=False):
    ph = 2 * math.pi * t
    s = math.sin(ph)
    hip_amp = 0.78 if run else 0.42
    hipL, hipR = -hip_amp * s, hip_amp * s
    k0, k1 = (0.35, 1.45) if run else (0.06, 0.62)
    kneeL = k0 + k1 * max(0.0, math.cos(ph)) ** 1.4
    kneeR = k0 + k1 * max(0.0, math.cos(ph + math.pi)) ** 1.4
    footL = -(hipL + kneeL) * (0.5 if run else 0.75) + (0.15 if not run else 0.25) * max(0.0, -math.cos(ph))
    footR = -(hipR + kneeR) * (0.5 if run else 0.75) + (0.15 if not run else 0.25) * max(0.0, -math.cos(ph + math.pi))
    # arms swing opposite the legs, lagging slightly behind them like a real stride
    arm = 0.55 if run else 0.42
    sa = math.sin(ph - 0.3)
    elbow = -1.5 if run else -0.18
    bend = 0.12 if run else 0.26
    pose = arms_down(p, swing_l=arm * sa, swing_r=-arm * sa,
                     elbow_l=elbow - bend * max(0.0, -sa),
                     elbow_r=elbow - bend * max(0.0, sa),
                     out=0.16 if run else 0.04, curl=2.4 if run else 1.0)
    lean = 0.2 if run else 0.04
    bob = (0.05 if run else 0.022) * (abs(s) * 2 - 1) if run else -0.022 * math.cos(2 * ph)
    pose.update({
        "LeftUpLeg": [(X, hipL)],
        "RightUpLeg": [(X, hipR)],
        "LeftLeg": [(X, kneeL)],
        "RightLeg": [(X, kneeR)],
        "LeftFoot": [(X, footL)],
        "RightFoot": [(X, footR)],
        "Hips": [(Z, (0.16 if run else 0.1) * s), (Y, 0.04 * math.cos(ph))],
        "Spine": [(X, lean * 0.5), (Z, -(0.1 if run else 0.06) * s)],
        "Spine1": [(X, lean * 0.3), (Z, -(0.08 if run else 0.05) * s)],
        "Spine2": [(X, lean * 0.2), (Z, -(0.12 if run else 0.08) * s)],
        "Neck": [(X, -lean * 0.4), (Z, (0.1 if run else 0.06) * s)],
        "Head": [(X, -lean * 0.3), (Z, 0.04 * s)],
        "_hips_offset": (0.0, 0.0, bob - (0.05 if run else 0.0)),
    })
    return pose


def sit(p, t):
    ph = 2 * math.pi * t
    br = math.sin(ph)
    drop = p.hips_z - 0.55  # pelvis ends 0.55 m above the feet's floor
    pose = arms_down(p, swing_l=-0.75, swing_r=-0.75, elbow_l=-0.55, elbow_r=-0.55, out=0.05)
    pose.update({
        "LeftUpLeg": [(X, -1.5), (Z, -0.12)],
        "RightUpLeg": [(X, -1.5), (Z, 0.12)],
        "LeftLeg": [(X, 1.5)],
        "RightLeg": [(X, 1.5)],
        "LeftFoot": [(X, -0.1)],
        "RightFoot": [(X, -0.1)],
        "Spine": [(X, 0.05 + 0.01 * br)],
        "Spine2": [(X, -0.02 * br)],
        "Head": [(Z, 0.35 * math.sin(ph * 0.5)), (X, 0.05)],
        "_hips_offset": (0, 0, -drop),
    })
    return pose


CLIPS = {
    # name: (pose function, frames per loop)
    "idle": (idle, 120),
    "walk": (lambda p, t: gait(p, t, False), 32),
    "run": (lambda p, t: gait(p, t, True), 20),
    "sit": (sit, 120),
}


def create_actions(rig, spec=None, step=2):
    p = Poser(rig)
    rig.animation_data_create()
    bpy.context.scene.render.fps = FPS
    made = []
    for name, (fn, frames) in CLIPS.items():
        action = bpy.data.actions.new(name)
        action.use_fake_user = True
        rig.animation_data.action = action
        for f in range(0, frames + 1, step):
            p.apply(fn(p, f / frames), f + 1)
        made.append(action)
        # push to its own NLA track so the glTF exporter keeps every clip
        track = rig.animation_data.nla_tracks.new()
        track.name = name
        track.strips.new(name, 1, action)
        track.mute = True
        rig.animation_data.action = None
    rig.animation_data.action = bpy.data.actions["idle"]
    return made
