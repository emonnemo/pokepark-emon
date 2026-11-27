"""Blender 3.6 procedural plush script for Kaoya (sitting Psyduck plushie).

Built from the 6 reference photos in plushies/kaoya/:
- Warm golden-buttercup yellow plush head, chubby sitting body, upturned tail, and 3-finger flippers
- Paler creamy-butter duck bill (broad spoon shape with 2 tiny nostril slits) and big plump sitting feet
- Wide white embroidered oval eyes with tiny black dot pupils
- 3 chunky matte-black hair tufts fanned out on top of the head
- Signature tiny yellow temple buttons on both sides of the head + woven hip tag
"""

from __future__ import annotations

import argparse
import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
LIB_DIR = os.path.join(os.path.dirname(SCRIPT_DIR), "lib")
if LIB_DIR not in sys.path:
    sys.path.insert(0, LIB_DIR)

import plush_utils as pu  # noqa: E402

# Palette matched from Kaoya's 6 reference photos (tuned for ACES Filmic)
COLOR_YELLOW = "#E5BC35"       # Warm sunny buttercup-gold plush body
COLOR_BEAK = "#EFE08E"         # Paler creamy butter-yellow bill & feet
COLOR_HAIR = "#1E1F22"         # Soft matte charcoal-black hair tufts
COLOR_EYE_WHITE = "#F5F3EE"    # Clean white embroidered eyes
COLOR_EYE_RIM = "#D9D5CC"      # Subtle stitched outer border
COLOR_PUPIL = "#17171A"        # Iconic tiny blank Psyduck dot pupil
COLOR_NOSTRIL = "#2A241E"      # Tiny embroidered nostril dashes

TARGET_HEIGHT = 1.38


def build_body(mat_yellow: bpy.types.Material) -> bpy.types.Object:
    """Build Kaoya's super round, chubby sitting duck torso."""
    # Broad plump bottom resting low on the ground, tapering gently into a snug neck
    rings = [
        (Vector((0.0, 0.04, 0.03)), 0.16, 0.15, 0.0),
        (Vector((0.0, 0.04, 0.10)), 0.42, 0.39, 0.0),
        (Vector((0.0, 0.04, 0.24)), 0.565, 0.535, 0.0),
        (Vector((0.0, 0.03, 0.42)), 0.595, 0.560, 0.0),
        (Vector((0.0, 0.02, 0.60)), 0.545, 0.515, 0.0),
        (Vector((0.0, 0.00, 0.76)), 0.455, 0.435, 0.0),
        (Vector((0.0, -0.01, 0.89)), 0.365, 0.355, 0.0),
        (Vector((0.0, -0.01, 0.97)), 0.295, 0.285, 0.0),
    ]
    body = pu.add_lofted_mesh(
        "KaoyaBody",
        rings,
        mat_yellow,
        radial_segments=34,
        cap_bottom=True,
        cap_top=True,
    )
    pu.add_subsurf(body, levels=1)
    return body


def build_head(mat_yellow: bpy.types.Material) -> bpy.types.Object:
    """Build Kaoya's big, round, slightly wide bulbous Psyduck head."""
    head = pu.add_uv_sphere(
        "KaoyaHead",
        location=(0.0, -0.02, 1.33),
        scale=(0.515, 0.495, 0.455),
        material=mat_yellow,
        segments=36,
        rings=24,
    )
    # Subtle soft cheek fullness and gently narrower forehead crown
    for v in head.data.vertices:
        if v.co.z < 0.0:
            v.co.x *= 1.0 + 0.04 * (-v.co.z / 0.455)
            v.co.y *= 1.0 + 0.03 * (-v.co.z / 0.455)
        else:
            t = v.co.z / 0.455
            v.co.x *= 1.0 - 0.06 * (t ** 1.8)
            v.co.y *= 1.0 - 0.05 * (t ** 1.8)
    head.data.update()
    pu.set_smooth_shading(head)
    return head


def build_beak(
    mat_beak: bpy.types.Material,
    mat_nostril: bpy.types.Material,
) -> list[bpy.types.Object]:
    """Build Kaoya's broad, plump, spoon-like pale-yellow duck bill + 2 nostril dashes."""
    mesh = bpy.data.meshes.new("KaoyaBeak")
    obj = bpy.data.objects.new("KaoyaBeak", mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    radial = 30

    # Cross sections along local -Y (extruded forward toward -Y in world space)
    # Chunky, broad, plump duck bill matching IMG_9304 & IMG_9305
    profile = [
        (0.00, 0.02, 0.275, 0.195, 0.175),   # Nestled snugly into face
        (0.09, 0.00, 0.255, 0.165, 0.155),   # Slight bridge pinch under eyes
        (0.20, -0.025, 0.295, 0.155, 0.158), # Broadening duck bill spoon
        (0.32, -0.055, 0.320, 0.145, 0.162), # Widest plump rounded bill tip
        (0.41, -0.080, 0.265, 0.118, 0.132), # Soft rounded front curve
        (0.47, -0.098, 0.160, 0.072, 0.080), # Front tip bevel
        (0.50, -0.104, 0.055, 0.024, 0.028), # Closed plump rounded front
    ]

    ring_verts: list[list[bmesh.types.BMVert]] = []
    for y_fwd, z_off, rx, rz_top, rz_bot in profile:
        ring: list[bmesh.types.BMVert] = []
        for s in range(radial):
            a = (s / radial) * math.tau
            ca = math.cos(a)
            sa = math.sin(a)
            rz = rz_top if sa >= 0 else rz_bot
            # Slightly flatter top bridge, plumper rounded underside like IMG_9304 & IMG_9305
            x = ca * rx
            z = z_off + sa * rz
            if sa > 0.2:
                z -= 0.012 * (sa - 0.2) * (1.0 - abs(ca))
            ring.append(bm.verts.new((x, -y_fwd, z)))
        ring_verts.append(ring)

    # Back cap
    c_back = bm.verts.new((0.0, 0.02, 0.02))
    for s in range(radial):
        sn = (s + 1) % radial
        bm.faces.new((c_back, ring_verts[0][s], ring_verts[0][sn]))

    # Side loops
    for r_idx in range(len(ring_verts) - 1):
        r0 = ring_verts[r_idx]
        r1 = ring_verts[r_idx + 1]
        for s in range(radial):
            sn = (s + 1) % radial
            bm.faces.new((r0[s], r1[s], r1[sn], r0[sn]))

    # Front cap
    c_front = bm.verts.new((0.0, -0.515, -0.106))
    top_r = ring_verts[-1]
    for s in range(radial):
        sn = (s + 1) % radial
        bm.faces.new((c_front, top_r[sn], top_r[s]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj.location = (0.0, -0.34, 1.19)
    pu.add_subsurf(obj, levels=1)
    pu.ensure_uvs(obj, box_scale=1.2)
    pu.assign_material(obj, mat_beak)

    # Two tiny embroidered dark nostril dashes nestled flush on the upper bill bridge
    parts: list[bpy.types.Object] = [obj]
    bpy.context.view_layer.update()
    inv_beak = obj.matrix_world.inverted()
    for side, label in [(-1, "Right"), (1, "Left")]:
        # Raycast downward onto the top of the bill so nostrils sit 100% flush
        ray_o = inv_beak @ Vector((side * 0.092, -0.515, 1.60))
        ray_d = Vector((0.0, 0.0, -1.0))
        hit, loc, norm, _ = obj.ray_cast(ray_o, ray_d)
        if hit:
            world_loc = obj.matrix_world @ loc + norm.normalized() * 0.005
        else:
            world_loc = Vector((side * 0.092, -0.515, 1.31))
        nostril = pu.add_uv_sphere(
            f"KaoyaNostril_{label}",
            location=world_loc,
            scale=(0.010, 0.028, 0.007),
            material=mat_nostril,
            rotation=(0.28, 0.0, side * 0.24),
            segments=10,
            rings=8,
        )
        parts.append(nostril)

    return parts


def build_hair_tufts(mat_hair: bpy.types.Material) -> list[bpy.types.Object]:
    """Build Kaoya's 3 chunky matte-black plush hair paddles on top of the crown."""
    tufts: list[bpy.types.Object] = []
    # (label, x_offset, tilt_y, height, width)
    specs = [
        ("Right", -0.095, -0.34, 0.225, 0.056),
        ("Center", 0.000, 0.00, 0.255, 0.062),
        ("Left", 0.095, 0.34, 0.225, 0.056),
    ]

    for label, x_off, tilt_y, height, width in specs:
        rings = [
            (Vector((0.0, 0.0, 0.00)), width * 0.72, 0.026, 0.0),
            (Vector((0.0, 0.0, height * 0.35)), width * 0.92, 0.030, 0.0),
            (Vector((0.0, 0.0, height * 0.72)), width * 1.04, 0.028, 0.0),
            (Vector((0.0, 0.0, height * 0.93)), width * 0.78, 0.022, 0.0),
            (Vector((0.0, 0.0, height)), width * 0.32, 0.012, 0.0),
        ]
        tuft = pu.add_lofted_mesh(
            f"KaoyaHair_{label}",
            rings,
            mat_hair,
            radial_segments=16,
            cap_bottom=True,
            cap_top=True,
        )
        tuft.location = (x_off, 0.01, 1.725)
        tuft.rotation_euler = Euler((-0.12, tilt_y, 0.0), "XYZ")
        pu.add_subsurf(tuft, levels=1)
        tufts.append(tuft)

    return tufts


def build_eyes(
    head_obj: bpy.types.Object,
    mat_eye_white: bpy.types.Material,
    mat_eye_rim: bpy.types.Material,
    mat_pupil: bpy.types.Material,
) -> list[bpy.types.Object]:
    """Build Kaoya's wide blank embroidered oval eyes."""
    parts: list[bpy.types.Object] = []
    bpy.context.view_layer.update()
    inv_head = head_obj.matrix_world.inverted()

    def cast_head(x: float, z: float, offset: float) -> Vector:
        # Cast from inside the head straight through (x, -0.50, z) so (x, z) match real head coordinates 1:1
        origin_w = Vector((0.0, 0.08, 1.33))
        target_w = Vector((x, -0.50, z))
        dir_w = (target_w - origin_w).normalized()
        hit, loc, norm, _ = head_obj.ray_cast(inv_head @ origin_w, dir_w)
        if hit:
            world_loc = head_obj.matrix_world @ loc
            return world_loc + norm.normalized() * offset
        return Vector((x, -0.50 - offset, z))

    def make_projected_oval(
        name: str,
        cx: float,
        cz: float,
        rx: float,
        rz: float,
        roll: float,
        base_offset: float,
        dome_offset: float,
        mat: bpy.types.Material,
        segs: int = 28,
    ) -> bpy.types.Object:
        mesh = bpy.data.meshes.new(name)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        bm = bmesh.new()

        cr = math.cos(roll)
        sr = math.sin(roll)

        def rot_pt(lx: float, lz: float) -> tuple[float, float]:
            return (cx + lx * cr - lz * sr, cz + lx * sr + lz * cr)

        c_vert = bm.verts.new(cast_head(cx, cz, base_offset + dome_offset))
        rings = 4
        ring_list: list[list[bmesh.types.BMVert]] = []
        for r_idx in range(1, rings + 1):
            frac = r_idx / rings
            off = base_offset + dome_offset * math.cos(frac * math.pi * 0.5)
            ring = []
            for s in range(segs):
                a = (s / segs) * math.tau
                px, pz = rot_pt(math.cos(a) * rx * frac, math.sin(a) * rz * frac)
                ring.append(bm.verts.new(cast_head(px, pz, off)))
            ring_list.append(ring)

        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((c_vert, ring_list[0][s], ring_list[0][sn]))
        for r_idx in range(rings - 1):
            r0, r1 = ring_list[r_idx], ring_list[r_idx + 1]
            for s in range(segs):
                sn = (s + 1) % segs
                bm.faces.new((r0[s], r1[s], r1[sn], r0[sn]))

        tuck = []
        for s in range(segs):
            a = (s / segs) * math.tau
            px, pz = rot_pt(math.cos(a) * rx * 1.02, math.sin(a) * rz * 1.02)
            tuck.append(bm.verts.new(cast_head(px, pz, -0.008)))
        outer = ring_list[-1]
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((outer[s], tuck[s], tuck[sn], outer[sn]))

        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
        pu.set_smooth_shading(obj)
        pu.assign_material(obj, mat)
        return obj

    for side, label in [(-1, "Right"), (1, "Left")]:
        ex = side * 0.235
        ez = 1.465
        # Big plump wide-set Psyduck eyes matching IMG_9304 & IMG_9309
        roll = -side * 0.38

        rim = make_projected_oval(
            f"KaoyaEyeRim_{label}",
            ex,
            ez,
            rx=0.118,
            rz=0.155,
            roll=roll,
            base_offset=0.007,
            dome_offset=0.006,
            mat=mat_eye_rim,
        )
        white = make_projected_oval(
            f"KaoyaEyeWhite_{label}",
            ex,
            ez,
            rx=0.108,
            rz=0.145,
            roll=roll,
            base_offset=0.011,
            dome_offset=0.006,
            mat=mat_eye_white,
        )
        pupil = make_projected_oval(
            f"KaoyaPupil_{label}",
            ex,
            ez - 0.004,
            rx=0.023,
            rz=0.025,
            roll=0.0,
            base_offset=0.017,
            dome_offset=0.005,
            mat=mat_pupil,
            segs=18,
        )
        parts.extend([rim, white, pupil])

    return parts


def build_arms(mat_yellow: bpy.types.Material) -> list[bpy.types.Object]:
    """Build Kaoya's plump webbed duck flipper arms with 3 rounded finger tips."""
    parts: list[bpy.types.Object] = []

    for side, label in [(-1, "Right"), (1, "Left")]:
        # Plump paddle arm extending along +Z before rotation
        rings = [
            (Vector((0.0, 0.0, 0.00)), 0.165, 0.125, 0.0),
            (Vector((0.0, 0.0, 0.14)), 0.190, 0.125, 0.0),
            (Vector((0.0, 0.0, 0.30)), 0.185, 0.105, 0.0),
            (Vector((0.0, 0.0, 0.44)), 0.145, 0.078, 0.0),
            (Vector((0.0, 0.0, 0.51)), 0.085, 0.048, 0.0),
            (Vector((0.0, 0.0, 0.54)), 0.032, 0.022, 0.0),
        ]
        arm = pu.add_lofted_mesh(
            f"KaoyaArm_{label}",
            rings,
            mat_yellow,
            radial_segments=22,
            cap_bottom=True,
            cap_top=True,
        )
        pu.add_subsurf(arm, levels=1)

        # Outward, gently downward and slightly forward like IMG_9304 & IMG_9307
        arm_rot = Euler((0.22, side * 2.04, -side * 0.24), "XYZ")
        arm_loc = Vector((side * 0.39, -0.03, 0.80))
        arm.location = arm_loc
        arm.rotation_euler = arm_rot
        parts.append(arm)

        # 3 soft webbed finger points at the paddle tip (clearly seen in IMG_9307 & IMG_9309)
        rot_mat = arm_rot.to_matrix()
        finger_specs = [
            (-0.072, 0.49, 0.048, 0.032, 0.072),
            (0.000, 0.525, 0.052, 0.034, 0.082),
            (0.072, 0.49, 0.048, 0.032, 0.072),
        ]
        for f_idx, (fx, fz, sx, sy, sz) in enumerate(finger_specs):
            world_tip = arm_loc + rot_mat @ Vector((fx, 0.0, fz))
            finger = pu.add_uv_sphere(
                f"KaoyaFinger_{label}_{f_idx}",
                location=world_tip,
                scale=(sx, sy, sz),
                material=mat_yellow,
                rotation=arm_rot,
                segments=12,
                rings=10,
            )
            parts.append(finger)

    return parts


def build_feet(mat_beak: bpy.types.Material) -> list[bpy.types.Object]:
    """Build Kaoya's smooth chunky pale-yellow sitting pillow feet (IMG_9304 & IMG_9308)."""
    parts: list[bpy.types.Object] = []

    for side, label in [(-1, "Right"), (1, "Left")]:
        # Splayed forward & outward, smoothly rounded pillow cushions resting flush on Z=0.02
        yaw = -side * 0.44
        pitch = 0.26
        fx = side * 0.435
        fy = -0.33
        fz = 0.235

        foot = pu.add_uv_sphere(
            f"KaoyaFoot_{label}",
            location=(fx, fy, fz),
            scale=(0.245, 0.285, 0.215),
            material=mat_beak,
            rotation=(pitch, 0.0, yaw),
            segments=26,
            rings=18,
        )
        # Gently flatten bottom contact so Kaoya sits solidly with belly & feet grounded
        world_m = foot.matrix_world
        inv_m = world_m.inverted()
        for v in foot.data.vertices:
            wp = world_m @ v.co
            if wp.z < 0.03:
                wp.z = 0.03 + (wp.z - 0.03) * 0.15
                v.co = inv_m @ wp
        foot.data.update()
        parts.append(foot)

    return parts


def build_tail(mat_yellow: bpy.types.Material) -> bpy.types.Object:
    """Build Kaoya's chubby blunt-tipped upturned duck tail (IMG_9305 & IMG_9306)."""
    rings = [
        (Vector((0.0, 0.36, 0.26)), 0.225, 0.195, 0.30),
        (Vector((0.0, 0.50, 0.35)), 0.195, 0.170, 0.52),
        (Vector((0.0, 0.59, 0.48)), 0.155, 0.135, 0.85),
        (Vector((0.0, 0.60, 0.61)), 0.118, 0.105, 1.18),
        (Vector((0.0, 0.56, 0.69)), 0.068, 0.062, 1.38),
    ]
    tail = pu.add_lofted_mesh(
        "KaoyaTail",
        rings,
        mat_yellow,
        radial_segments=20,
        cap_bottom=True,
        cap_top=True,
    )
    pu.add_subsurf(tail, levels=1)
    return tail


def build_kaoya() -> tuple[bpy.types.Object, list[bpy.types.Object]]:
    pu.reset_scene()

    mat_yellow = pu.make_plush_material("KaoyaYellowPlush", COLOR_YELLOW, roughness=0.90, sheen=0.60)
    mat_beak = pu.make_plush_material("KaoyaBeakPlush", COLOR_BEAK, roughness=0.91, sheen=0.52)
    mat_hair = pu.make_plush_material("KaoyaHairPlush", COLOR_HAIR, roughness=0.93, normal_strength=0.14)
    mat_eye_white = pu.make_flat_material("KaoyaEyeWhite", COLOR_EYE_WHITE, roughness=0.82)
    mat_eye_rim = pu.make_flat_material("KaoyaEyeRim", COLOR_EYE_RIM, roughness=0.85)
    mat_pupil = pu.make_flat_material("KaoyaPupil", COLOR_PUPIL, roughness=0.45, specular=0.35)
    mat_nostril = pu.make_flat_material("KaoyaNostril", COLOR_NOSTRIL, roughness=0.75)

    all_parts: list[bpy.types.Object] = []

    body = build_body(mat_yellow)
    all_parts.append(body)

    head = build_head(mat_yellow)
    all_parts.append(head)

    all_parts.extend(build_beak(mat_beak, mat_nostril))
    all_parts.extend(build_hair_tufts(mat_hair))
    all_parts.extend(build_eyes(head, mat_eye_white, mat_eye_rim, mat_pupil))
    all_parts.extend(build_arms(mat_yellow))
    all_parts.extend(build_feet(mat_beak))
    all_parts.append(build_tail(mat_yellow))

    # Signature small woven yellow-cream tush tag on rear-left lower hip (IMG_9305, IMG_9306, IMG_9308)
    tag = pu.add_woven_tag(
        location=(0.46, 0.30, 0.16),
        rotation=(-0.2, 0.1, -0.75),
        width=0.065,
        length=0.115,
    )
    all_parts.append(tag)

    return pu.normalize_plush_objects(all_parts, target_height=TARGET_HEIGHT)


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", required=True, help="Output .glb file path")
    parser.add_argument("--preview-dir", default="", help="Optional preview PNG folder")
    return parser.parse_args(argv)


def main() -> None:
    args = parse_args()
    root, meshes = build_kaoya()
    pu.export_glb(args.output, [root, *meshes])
    if args.preview_dir:
        pu.render_turntable_previews(args.preview_dir, "kaoya", target_height=TARGET_HEIGHT)


if __name__ == "__main__":
    main()
