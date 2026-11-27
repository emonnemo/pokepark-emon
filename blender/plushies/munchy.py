"""Blender 3.6 procedural plush script for Munchy (Munchlax plushie).

Built from the 4 reference photos in plushies/munchy/:
- Dusty pastel steel-blue plush body, head, tall ears, flippers, and jagged waist skirt
- Warm oatmeal-cream lower head band (wrapping 360 deg), chest oval patch, and plump feet
- Big vertical oval embroidered eyes with small charcoal dot pupils & two tiny upward fangs
- Caramel-brown oval paw pads, tiny white foot claws, 3-point hand tips, and woven hip tag
"""

from __future__ import annotations

import argparse
import math
import os
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

# Allow importing shared plush_utils when executed by Blender
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
LIB_DIR = os.path.join(os.path.dirname(SCRIPT_DIR), "lib")
if LIB_DIR not in sys.path:
    sys.path.insert(0, LIB_DIR)

import plush_utils as pu  # noqa: E402

# Palette matched directly from Munchy reference photos (tuned for ACES Filmic)
COLOR_BLUE = "#638DA5"        # Dusty steel-teal/denim plush velour
COLOR_CREAM = "#E6D9BF"       # Warm oatmeal cream (jaw, belly oval, feet)
COLOR_EYE_FILL = "#DED3BC"    # Soft warm beige inner eye oval
COLOR_EYE_RIM = "#F5EFE1"     # Embroidered cream-white eye border
COLOR_PUPIL = "#1A1A1D"       # Small charcoal embroidered pupil dot
COLOR_FANG = "#EFE5D1"        # Tiny triangular cream fang
COLOR_FANG_OUTLINE = "#746B62"
COLOR_PAW_PAD = "#966238"     # Warm caramel brown foot sole pad
COLOR_CLAW = "#F5F0E6"        # Soft off-white felt foot claws

TARGET_HEIGHT = 1.48


def build_two_tone_head(
    mat_blue: bpy.types.Material,
    mat_cream: bpy.types.Material,
) -> bpy.types.Object:
    """Build Munchy's plump head with an exact clean 360-deg seam between blue top & cream jaw."""
    mesh = bpy.data.meshes.new("MunchyHead")
    obj = bpy.data.objects.new("MunchyHead", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat_blue)   # slot 0
    obj.data.materials.append(mat_cream)  # slot 1

    bm = bmesh.new()
    radial = 40
    # Latitude parameter u in [-1, 1]; seam sits cleanly at latitude index seam_idx
    # Lower jaw cream occupies roughly the bottom 36% of the head height.
    cream_lat_steps = 8
    blue_lat_steps = 13
    total_rings = cream_lat_steps + blue_lat_steps  # excludes poles

    head_center = Vector((0.0, 0.0, 1.43))
    rx_base = 0.555
    ry_base = 0.495
    rz_base = 0.468

    def seam_phi(theta: float) -> float:
        # theta = -pi/2 is front (-Y), +pi/2 is back (+Y)
        front_factor = -math.sin(theta)  # +1 at front, -1 at back
        # Gentle smile-line seam in front, subtle upward arch in back (IMG_8142)
        return -0.28 - 0.05 * front_factor + 0.03 * (math.cos(2 * theta))

    def head_point(phi: float, theta: float, seam_pinch: float = 1.0) -> Vector:
        # phi in (-pi/2, +pi/2)
        c_phi = math.cos(phi)
        s_phi = math.sin(phi)

        # Chubby rounded lower cheeks & soft dome crown (matching IMG_8138 & IMG_8139)
        cheek_swell = 1.0 + 0.065 * math.exp(-((phi + 0.22) / 0.48) ** 2)
        crown_taper = 1.0 - 0.11 * max(0.0, s_phi) ** 1.7

        rx = rx_base * cheek_swell * crown_taper * seam_pinch
        ry = ry_base * (1.0 + 0.045 * math.exp(-((phi + 0.15) / 0.52) ** 2)) * crown_taper * seam_pinch
        rz = rz_base

        x = math.cos(theta) * c_phi * rx
        y = math.sin(theta) * c_phi * ry
        z = s_phi * rz

        # Soft cozy nestle at very bottom where chin meets neck
        if s_phi < -0.74:
            z = -0.74 * rz + (s_phi + 0.74) * rz * 0.68

        return head_center + Vector((x, y, z))

    ring_verts: list[list[bmesh.types.BMVert]] = []
    # Build latitude rings from south pole up to seam, then seam up to north pole
    for r_idx in range(1, total_rings + 1):
        ring: list[bmesh.types.BMVert] = []
        is_seam = r_idx == cream_lat_steps
        pinch = 0.991 if is_seam else 1.0
        for s in range(radial):
            theta = (s / radial) * math.tau
            s_phi = seam_phi(theta)
            if r_idx <= cream_lat_steps:
                t = r_idx / cream_lat_steps
                phi = -math.pi * 0.5 + t * (s_phi + math.pi * 0.5)
            else:
                t = (r_idx - cream_lat_steps) / (blue_lat_steps + 1)
                phi = s_phi + t * (math.pi * 0.5 - s_phi)
            ring.append(bm.verts.new(head_point(phi, theta, pinch)))
        ring_verts.append(ring)

    south_pole = bm.verts.new(head_point(-math.pi * 0.5, 0.0))
    north_pole = bm.verts.new(head_point(math.pi * 0.5, 0.0))

    # South cap (cream)
    for s in range(radial):
        sn = (s + 1) % radial
        f = bm.faces.new((south_pole, ring_verts[0][sn], ring_verts[0][s]))
        f.material_index = 1

    # Latitude quads
    for r_idx in range(len(ring_verts) - 1):
        r0 = ring_verts[r_idx]
        r1 = ring_verts[r_idx + 1]
        mat_idx = 1 if r_idx < (cream_lat_steps - 1) else 0
        for s in range(radial):
            sn = (s + 1) % radial
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            f.material_index = mat_idx

    # North cap (blue)
    top_ring = ring_verts[-1]
    for s in range(radial):
        sn = (s + 1) % radial
        f = bm.faces.new((north_pole, top_ring[s], top_ring[sn]))
        f.material_index = 0

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    pu.set_smooth_shading(obj)
    pu.ensure_uvs(obj, box_scale=1.2)
    return obj


def build_ears(mat_blue: bpy.types.Material) -> list[bpy.types.Object]:
    """Build Munchy's two tall, chunky, plush stuffed ears with soft rounded tips."""
    ears: list[bpy.types.Object] = []
    for side, label in [(-1, "Right"), (1, "Left")]:
        rings = [
            (Vector((0.0, 0.0, 0.00)), 0.275, 0.225, 0.0),
            (Vector((0.0, 0.0, 0.14)), 0.245, 0.200, 0.0),
            (Vector((0.0, 0.0, 0.30)), 0.195, 0.158, 0.0),
            (Vector((0.0, 0.0, 0.46)), 0.135, 0.108, 0.0),
            (Vector((0.0, 0.0, 0.60)), 0.078, 0.062, 0.0),
            (Vector((0.0, 0.0, 0.67)), 0.040, 0.034, 0.0),
        ]
        ear = pu.add_lofted_mesh(
            f"MunchyEar_{label}",
            rings,
            mat_blue,
            radial_segments=22,
            cap_bottom=True,
            cap_top=True,
        )
        # Position cleanly into the crown with a gentle plush outward tilt
        ear.location = (side * 0.23, 0.015, 1.71)
        ear.rotation_euler = Euler((0.03, side * 0.17, -side * 0.05), "XYZ")
        pu.add_subsurf(ear, levels=1)
        ears.append(ear)
    return ears


def build_body(mat_blue: bpy.types.Material) -> bpy.types.Object:
    """Build Munchy's chubby rounded pear-shaped plush torso."""
    rings = [
        (Vector((0.0, 0.01, 0.14)), 0.15, 0.14, 0.0),
        (Vector((0.0, 0.01, 0.21)), 0.39, 0.35, 0.0),
        (Vector((0.0, 0.01, 0.34)), 0.545, 0.49, 0.0),
        (Vector((0.0, 0.00, 0.50)), 0.585, 0.52, 0.0),
        (Vector((0.0, -0.01, 0.66)), 0.555, 0.495, 0.0),
        (Vector((0.0, -0.01, 0.82)), 0.495, 0.44, 0.0),
        (Vector((0.0, -0.01, 0.96)), 0.435, 0.39, 0.0),
        (Vector((0.0, 0.00, 1.07)), 0.380, 0.345, 0.0),
        (Vector((0.0, 0.00, 1.15)), 0.320, 0.295, 0.0),
    ]
    body = pu.add_lofted_mesh(
        "MunchyBody",
        rings,
        mat_blue,
        radial_segments=32,
        cap_bottom=True,
        cap_top=True,
    )
    pu.add_subsurf(body, levels=1)
    return body


def build_belly_patch(
    body_obj: bpy.types.Object,
    mat_cream: bpy.types.Material,
) -> bpy.types.Object:
    """Build Munchy's plump wide-oval cream chest patch right under the chin."""
    mesh = bpy.data.meshes.new("MunchyBellyPatch")
    obj = bpy.data.objects.new("MunchyBellyPatch", mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    segs = 32
    rings = 5
    center_z = 0.855
    rx = 0.295
    rz = 0.225

    bpy.context.view_layer.update()
    inv_body = body_obj.matrix_world.inverted()

    def project_to_body(x: float, z: float, offset: float) -> Vector:
        # Cast ray from inside torso outward toward front (-Y)
        origin_w = Vector((x * 0.45, 0.02, z))
        target_w = Vector((x, -1.2, z))
        direction_w = (target_w - origin_w).normalized()
        hit, loc, norm, _ = body_obj.ray_cast(inv_body @ origin_w, direction_w)
        if hit:
            return loc + norm.normalized() * offset
        return Vector((x, -0.46 - offset, z))

    center_v = bm.verts.new(project_to_body(0.0, center_z, 0.014))
    ring_list: list[list[bmesh.types.BMVert]] = []

    for r_idx in range(1, rings + 1):
        frac = r_idx / rings
        # Smooth dome offset: pillowed slightly in middle, tucked gently at stitched rim
        offset = 0.014 * math.cos(frac * math.pi * 0.46) + 0.003
        ring: list[bmesh.types.BMVert] = []
        for s in range(segs):
            a = (s / segs) * math.tau
            px = math.cos(a) * rx * frac
            pz = center_z + math.sin(a) * rz * frac
            ring.append(bm.verts.new(project_to_body(px, pz, offset)))
        ring_list.append(ring)

    # Inner fan
    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((center_v, ring_list[0][s], ring_list[0][sn]))

    # Concentric quads
    for r_idx in range(rings - 1):
        r0 = ring_list[r_idx]
        r1 = ring_list[r_idx + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((r0[s], r1[s], r1[sn], r0[sn]))

    # Tuck outer rim slightly inward into body so there is never any visible gap
    rim_in = [
        bm.verts.new(
            project_to_body(
                math.cos((s / segs) * math.tau) * rx * 1.01,
                center_z + math.sin((s / segs) * math.tau) * rz * 1.01,
                -0.012,
            )
        )
        for s in range(segs)
    ]
    outer = ring_list[-1]
    for s in range(segs):
        sn = (s + 1) % segs
        bm.faces.new((outer[s], rim_in[s], rim_in[sn], outer[sn]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    pu.set_smooth_shading(obj)
    pu.ensure_uvs(obj, box_scale=1.2)
    pu.assign_material(obj, mat_cream)
    return obj


def build_jagged_skirt(mat_blue: bpy.types.Material) -> list[bpy.types.Object]:
    """Build Munchy's signature 360-degree ring of crisp triangular felt waist points."""
    flaps: list[bpy.types.Object] = []
    num_flaps = 15

    for i in range(num_flaps):
        angle = (i / num_flaps) * math.tau - math.pi * 0.5
        # Follow fuller torso contour around Z = 0.38
        rx = 0.545
        ry = 0.485
        bx = math.cos(angle) * rx
        by = math.sin(angle) * ry
        bz = 0.385 + 0.01 * math.sin(i * 2.3)

        mesh = bpy.data.meshes.new(f"MunchySkirtFlap_{i}")
        obj = bpy.data.objects.new(f"MunchySkirtFlap_{i}", mesh)
        bpy.context.collection.objects.link(obj)

        bm = bmesh.new()
        # Crisp triangular plush felt point (matching IMG_8138 & IMG_8142)
        hw = 0.145
        length = 0.255 + 0.015 * ((i % 3) - 1)
        thick_base = 0.028
        thick_mid = 0.018
        thick_tip = 0.006

        v_root_l_top = bm.verts.new((-hw, -0.07, thick_base))
        v_root_c_top = bm.verts.new((0.0, -0.07, thick_base * 1.15))
        v_root_r_top = bm.verts.new((hw, -0.07, thick_base))

        v_mid_l_top = bm.verts.new((-hw * 0.52, length * 0.48, thick_mid))
        v_mid_c_top = bm.verts.new((0.0, length * 0.48, thick_mid * 1.15))
        v_mid_r_top = bm.verts.new((hw * 0.52, length * 0.48, thick_mid))

        v_tip_top = bm.verts.new((0.0, length, thick_tip))

        v_root_l_bot = bm.verts.new((-hw, -0.07, -thick_base))
        v_root_c_bot = bm.verts.new((0.0, -0.07, -thick_base * 1.15))
        v_root_r_bot = bm.verts.new((hw, -0.07, -thick_base))

        v_mid_l_bot = bm.verts.new((-hw * 0.52, length * 0.48, -thick_mid))
        v_mid_c_bot = bm.verts.new((0.0, length * 0.48, -thick_mid * 1.15))
        v_mid_r_bot = bm.verts.new((hw * 0.52, length * 0.48, -thick_mid))

        v_tip_bot = bm.verts.new((0.0, length, -thick_tip))

        # Top faces
        bm.faces.new((v_root_l_top, v_root_c_top, v_mid_c_top, v_mid_l_top))
        bm.faces.new((v_root_c_top, v_root_r_top, v_mid_r_top, v_mid_c_top))
        bm.faces.new((v_mid_l_top, v_mid_c_top, v_tip_top))
        bm.faces.new((v_mid_c_top, v_mid_r_top, v_tip_top))

        # Bottom faces
        bm.faces.new((v_root_c_bot, v_root_l_bot, v_mid_l_bot, v_mid_c_bot))
        bm.faces.new((v_root_r_bot, v_root_c_bot, v_mid_c_bot, v_mid_r_bot))
        bm.faces.new((v_mid_c_bot, v_mid_l_bot, v_tip_bot))
        bm.faces.new((v_mid_r_bot, v_mid_c_bot, v_tip_bot))

        # Side seams & root cap
        bm.faces.new((v_root_l_bot, v_root_l_top, v_mid_l_top, v_mid_l_bot))
        bm.faces.new((v_mid_l_bot, v_mid_l_top, v_tip_top, v_tip_bot))
        bm.faces.new((v_root_r_top, v_root_r_bot, v_mid_r_bot, v_mid_r_top))
        bm.faces.new((v_mid_r_top, v_mid_r_bot, v_tip_bot, v_tip_top))
        bm.faces.new((v_root_l_top, v_root_l_bot, v_root_c_bot, v_root_c_top))
        bm.faces.new((v_root_c_top, v_root_c_bot, v_root_r_bot, v_root_r_top))

        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()

        # Crisp felt points flaring downward & outward ~52 deg
        yaw = angle - math.pi * 0.5
        flare_pitch = -0.88 + 0.05 * math.cos(i * 1.9)
        obj.location = (bx, by, bz)
        obj.rotation_euler = Euler((flare_pitch, 0.0, yaw), "XYZ")
        pu.set_smooth_shading(obj)
        pu.ensure_uvs(obj, box_scale=1.2)
        pu.assign_material(obj, mat_blue)
        flaps.append(obj)

    return flaps


def build_arms(mat_blue: bpy.types.Material) -> list[bpy.types.Object]:
    """Build Munchy's plump flipper-like plush arms blended cleanly into the shoulders."""
    parts: list[bpy.types.Object] = []

    for side, label in [(-1, "Right"), (1, "Left")]:
        rings = [
            (Vector((0.0, 0.0, 0.00)), 0.165, 0.130, 0.0),
            (Vector((0.0, 0.0, 0.14)), 0.175, 0.132, 0.0),
            (Vector((0.0, 0.0, 0.28)), 0.155, 0.112, 0.0),
            (Vector((0.0, 0.0, 0.41)), 0.118, 0.085, 0.0),
            (Vector((0.0, 0.0, 0.50)), 0.065, 0.048, 0.0),
            (Vector((0.0, 0.0, 0.54)), 0.022, 0.018, 0.0),
        ]
        arm = pu.add_lofted_mesh(
            f"MunchyArm_{label}",
            rings,
            mat_blue,
            radial_segments=20,
            cap_bottom=True,
            cap_top=True,
        )
        pu.add_subsurf(arm, levels=1)

        # Tuck root slightly deeper into shoulder so silhouette flows smoothly like IMG_8138
        arm_rot = Euler((0.12, side * 2.12, -side * 0.14), "XYZ")
        arm_loc = Vector((side * 0.34, -0.02, 0.94))
        arm.location = arm_loc
        arm.rotation_euler = arm_rot
        parts.append(arm)

        # 3 cute pinched fabric finger/claw nubs at the hand tip
        rot_mat = arm_rot.to_matrix()
        for f_idx, f_offset in enumerate([-0.046, 0.0, 0.046]):
            local_tip = Vector((f_offset, -0.008 * abs(f_idx - 1), 0.525))
            world_tip = arm_loc + rot_mat @ local_tip
            finger = pu.add_uv_sphere(
                f"MunchyFinger_{label}_{f_idx}",
                location=world_tip,
                scale=(0.027, 0.022, 0.046),
                material=mat_blue,
                rotation=arm_rot,
                segments=10,
                rings=8,
            )
            parts.append(finger)

    return parts


def build_feet(
    mat_cream: bpy.types.Material,
    mat_pad: bpy.types.Material,
    mat_claw: bpy.types.Material,
) -> list[bpy.types.Object]:
    """Build Munchy's chunky cream oval feet, caramel sole pads, and tiny front claws."""
    parts: list[bpy.types.Object] = []

    for side, label in [(-1, "Right"), (1, "Left")]:
        yaw = -side * 0.22
        fx = side * 0.265
        fy = -0.03
        fz = 0.115

        # Plump pillow foot slightly flattened on the bottom
        foot = pu.add_uv_sphere(
            f"MunchyFoot_{label}",
            location=(fx, fy, fz),
            scale=(0.205, 0.255, 0.122),
            material=mat_cream,
            rotation=(0.0, 0.0, yaw),
            segments=24,
            rings=16,
        )
        # Softly flatten the bottom vertices so Munchy stands firmly
        for v in foot.data.vertices:
            if v.co.z < -0.095:
                v.co.z = -0.095 + (v.co.z + 0.095) * 0.25
        foot.data.update()
        parts.append(foot)

        # Warm caramel-brown oval paw pad on the sole (visible in IMG_8142)
        rot_m = Euler((0.0, 0.0, yaw), "XYZ").to_matrix()
        pad_loc = Vector((fx, fy, fz)) + rot_m @ Vector((0.0, 0.03, -0.101))
        pad = pu.add_uv_sphere(
            f"MunchyPawPad_{label}",
            location=pad_loc,
            scale=(0.115, 0.145, 0.016),
            material=mat_pad,
            rotation=(0.0, 0.0, yaw),
            segments=18,
            rings=10,
        )
        parts.append(pad)

        # 3 tiny white plush toenails along the front toe rim (peeking under front skirt)
        for c_idx, c_ang in enumerate([-0.34, 0.0, 0.34]):
            local_claw = Vector((math.sin(c_ang) * 0.135, -0.235 * math.cos(c_ang), -0.025))
            claw_world = Vector((fx, fy, fz)) + rot_m @ local_claw
            claw = pu.add_uv_sphere(
                f"MunchyToeClaw_{label}_{c_idx}",
                location=claw_world,
                scale=(0.032, 0.052, 0.026),
                material=mat_claw,
                rotation=(0.0, 0.0, yaw - c_ang * 0.5),
                segments=10,
                rings=8,
            )
            parts.append(claw)

    return parts


def build_face_details(
    head_obj: bpy.types.Object,
    mat_eye_fill: bpy.types.Material,
    mat_eye_rim: bpy.types.Material,
    mat_pupil: bpy.types.Material,
    mat_fang: bpy.types.Material,
    mat_fang_outline: bpy.types.Material,
) -> list[bpy.types.Object]:
    """Build Munchy's wide vertical embroidered eyes, tiny pupils, and two upward fangs."""
    parts: list[bpy.types.Object] = []
    bpy.context.view_layer.update()
    inv_head = head_obj.matrix_world.inverted()

    def cast_head(x: float, z: float, offset: float) -> Vector:
        origin = Vector((x * 0.35, 0.05, z))
        target = Vector((x, -1.4, z))
        direction = (target - origin).normalized()
        hit, loc, norm, _ = head_obj.ray_cast(inv_head @ origin, direction)
        if hit:
            return loc + norm.normalized() * offset
        return Vector((x, -0.50 - offset, z))

    def make_projected_oval(
        name: str,
        cx: float,
        cz: float,
        rx: float,
        rz: float,
        base_offset: float,
        dome_offset: float,
        mat: bpy.types.Material,
        segs: int = 28,
    ) -> bpy.types.Object:
        mesh = bpy.data.meshes.new(name)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        bm = bmesh.new()

        c_vert = bm.verts.new(cast_head(cx, cz, base_offset + dome_offset))
        rings = 4
        ring_list: list[list[bmesh.types.BMVert]] = []
        for r_idx in range(1, rings + 1):
            frac = r_idx / rings
            off = base_offset + dome_offset * math.cos(frac * math.pi * 0.5)
            ring = []
            for s in range(segs):
                a = (s / segs) * math.tau
                px = cx + math.cos(a) * rx * frac
                pz = cz + math.sin(a) * rz * frac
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

        # Tuck outer edge cleanly into head surface
        tuck = [
            bm.verts.new(
                cast_head(
                    cx + math.cos((s / segs) * math.tau) * rx * 1.02,
                    cz + math.sin((s / segs) * math.tau) * rz * 1.02,
                    -0.008,
                )
            )
            for s in range(segs)
        ]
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

    def make_projected_fang(
        name: str,
        cx: float,
        base_z: float,
        width: float,
        height: float,
        offset: float,
        mat: bpy.types.Material,
    ) -> bpy.types.Object:
        mesh = bpy.data.meshes.new(name)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        bm = bmesh.new()

        hw = width * 0.5
        # Front triangle slightly proud of head, back triangle tucked inside head
        f0 = bm.verts.new(cast_head(cx - hw, base_z, offset))
        f1 = bm.verts.new(cast_head(cx + hw, base_z, offset))
        f2 = bm.verts.new(cast_head(cx, base_z + height, offset + 0.002))

        b0 = bm.verts.new(cast_head(cx - hw * 1.04, base_z - 0.008, -0.008))
        b1 = bm.verts.new(cast_head(cx + hw * 1.04, base_z - 0.008, -0.008))
        b2 = bm.verts.new(cast_head(cx, base_z + height * 1.02, -0.008))

        bm.faces.new((f0, f1, f2))
        bm.faces.new((b1, b0, b2))
        bm.faces.new((f0, b0, b1, f1))
        bm.faces.new((f1, b1, b2, f2))
        bm.faces.new((f2, b2, b0, f0))

        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
        pu.set_smooth_shading(obj)
        pu.assign_material(obj, mat)
        return obj

    for side, label in [(-1, "Right"), (1, "Left")]:
        ex = side * 0.215
        ez = 1.505

        # Raised embroidered white-cream border ring (plump wide oval like IMG_8138!)
        rim = make_projected_oval(
            f"MunchyEyeRim_{label}",
            ex,
            ez,
            rx=0.124,
            rz=0.152,
            base_offset=0.008,
            dome_offset=0.007,
            mat=mat_eye_rim,
        )
        parts.append(rim)

        # Warm beige oval inner eye
        fill = make_projected_oval(
            f"MunchyEyeFill_{label}",
            ex,
            ez,
            rx=0.108,
            rz=0.135,
            base_offset=0.013,
            dome_offset=0.006,
            mat=mat_eye_fill,
        )
        parts.append(fill)

        # Iconic tiny charcoal dot pupil slightly below center (IMG_8138!)
        pupil = make_projected_oval(
            f"MunchyPupil_{label}",
            ex - side * 0.004,
            ez - 0.014,
            rx=0.024,
            rz=0.027,
            base_offset=0.019,
            dome_offset=0.005,
            mat=mat_pupil,
            segs=18,
        )
        parts.append(pupil)

        # Tiny upward embroidered fang right on the jaw seam below each eye
        fx = side * 0.168
        fz = 1.275
        fang_bg = make_projected_fang(
            f"MunchyFangOutline_{label}",
            fx,
            fz - 0.004,
            width=0.072,
            height=0.058,
            offset=0.009,
            mat=mat_fang_outline,
        )
        fang_fg = make_projected_fang(
            f"MunchyFang_{label}",
            fx,
            fz - 0.002,
            width=0.054,
            height=0.045,
            offset=0.014,
            mat=mat_fang,
        )
        parts.extend([fang_bg, fang_fg])

    return parts


def build_munchy() -> tuple[bpy.types.Object, list[bpy.types.Object]]:
    pu.reset_scene()

    mat_blue = pu.make_plush_material("MunchyBluePlush", COLOR_BLUE, roughness=0.91, sheen=0.58)
    mat_cream = pu.make_plush_material("MunchyCreamPlush", COLOR_CREAM, roughness=0.92, sheen=0.52)
    mat_eye_fill = pu.make_flat_material("MunchyEyeFill", COLOR_EYE_FILL, roughness=0.86)
    mat_eye_rim = pu.make_flat_material("MunchyEyeRim", COLOR_EYE_RIM, roughness=0.80)
    mat_pupil = pu.make_flat_material("MunchyPupil", COLOR_PUPIL, roughness=0.45, specular=0.35)
    mat_fang = pu.make_flat_material("MunchyFang", COLOR_FANG, roughness=0.84)
    mat_fang_outline = pu.make_flat_material("MunchyFangOutline", COLOR_FANG_OUTLINE, roughness=0.88)
    mat_pad = pu.make_plush_material("MunchyPawPad", COLOR_PAW_PAD, roughness=0.88, normal_strength=0.14)
    mat_claw = pu.make_flat_material("MunchyClaw", COLOR_CLAW, roughness=0.84)

    all_parts: list[bpy.types.Object] = []

    head = build_two_tone_head(mat_blue, mat_cream)
    all_parts.append(head)

    all_parts.extend(build_ears(mat_blue))

    body = build_body(mat_blue)
    all_parts.append(body)

    belly = build_belly_patch(body, mat_cream)
    all_parts.append(belly)

    all_parts.extend(build_jagged_skirt(mat_blue))
    all_parts.extend(build_arms(mat_blue))
    all_parts.extend(build_feet(mat_cream, mat_pad, mat_claw))
    all_parts.extend(
        build_face_details(head, mat_eye_fill, mat_eye_rim, mat_pupil, mat_fang, mat_fang_outline)
    )

    # Signature white woven Banpresto tag tucked under Munchy's hip skirt (IMG_8139 & IMG_8140)
    tag = pu.add_woven_tag(
        location=(-0.50, 0.22, 0.34),
        rotation=(-0.25, 0.15, 2.35),
        width=0.085,
        length=0.135,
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
    root, meshes = build_munchy()
    pu.export_glb(args.output, [root, *meshes])
    if args.preview_dir:
        pu.render_turntable_previews(args.preview_dir, "munchy", target_height=TARGET_HEIGHT)


if __name__ == "__main__":
    main()
