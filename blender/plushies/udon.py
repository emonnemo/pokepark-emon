"""Blender 3.6 procedural plush script for Udon (quadrupedal Slowpoke plushie).

Built from the 7 reference photos in plushies/udon/:
- Soft pastel sakura-pink plush marshmallow-loaf body, head, curled ears, and 4 stubby splayed legs
- Huge plump butter-cream rounded muzzle with wide embroidered dark mouth line & 2 diagonal nostrils
- Large creamy-white embroidered oval eyes resting cleanly above the muzzle with tiny charcoal dot pupils
- Single off-white pointed plush claw on each of the 4 short legs
- Long sweeping two-tone tail (pink base curving up & forward to a clean-seamed off-white tip)
- Tiny woven white tag tucked beneath the tail base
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

# Palette matched from Udon's 7 reference photos (tuned for ACES Filmic)
COLOR_PINK = "#E59FAD"        # Soft pastel marshmallow/sakura pink velour
COLOR_MUZZLE = "#EAE0AE"      # Warm pale butter-cream muzzle
COLOR_CREAM_TIP = "#F2EDE0"   # Off-white tail tip & 4 single toe claws
COLOR_EYE_FILL = "#EAE4D8"    # Soft creamy-white eye oval
COLOR_EYE_RIM = "#F7F4EC"     # Embroidered white eye border
COLOR_DARK = "#201E20"        # Pupils, nostrils, and wide smile line

# Quadrupedal height (including arched tail tip) sized naturally alongside Munchy (1.48) & Kaoya (1.38)
TARGET_HEIGHT = 1.04


def build_body_and_head(mat_pink: bpy.types.Material) -> bpy.types.Object:
    """Build Udon's continuous plump horizontal loaf torso flowing softly into the head."""
    mesh = bpy.data.meshes.new("UdonBodyHead")
    obj = bpy.data.objects.new("UdonBodyHead", mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    radial = 36

    # Cross sections along Y from front of pink head (-Y) to rear rump (+Y)
    # Each tuple: (y, z_center, rx_width, rz_top, rz_bottom)
    profile = [
        (-0.88, 0.56, 0.14, 0.12, 0.10),  # Front forehead crown behind muzzle
        (-0.80, 0.57, 0.34, 0.25, 0.22),  # Upper face around eyes
        (-0.66, 0.56, 0.45, 0.33, 0.29),  # Cheek / mid head
        (-0.50, 0.55, 0.47, 0.34, 0.30),  # Back of head near ears
        (-0.36, 0.50, 0.44, 0.31, 0.28),  # Gentle plush neck seam
        (-0.18, 0.48, 0.51, 0.37, 0.33),  # Shoulders
        (0.08, 0.47, 0.565, 0.42, 0.36),  # Plumpest middle loaf belly
        (0.36, 0.46, 0.560, 0.41, 0.35),  # Full hindquarters
        (0.60, 0.43, 0.475, 0.35, 0.30),  # Rounded rump taper
        (0.76, 0.39, 0.320, 0.24, 0.21),  # Back end
        (0.84, 0.36, 0.140, 0.11, 0.10),  # Tail root closure
    ]

    ring_verts: list[list[bmesh.types.BMVert]] = []
    for y, zc, rx, rz_top, rz_bot in profile:
        ring: list[bmesh.types.BMVert] = []
        for s in range(radial):
            a = (s / radial) * math.tau
            ca = math.cos(a)
            sa = math.sin(a)
            rz = rz_top if sa >= 0 else rz_bot
            # Gently flatten underside of belly so Udon has that huggable pillow-loaf base
            x = ca * rx
            z = zc + sa * rz
            if sa < -0.35:
                z += (-sa - 0.35) * 0.055
            ring.append(bm.verts.new((x, y, z)))
        ring_verts.append(ring)

    # Front & back caps
    c_front = bm.verts.new((0.0, -0.91, 0.56))
    for s in range(radial):
        sn = (s + 1) % radial
        bm.faces.new((c_front, ring_verts[0][sn], ring_verts[0][s]))

    for r_idx in range(len(ring_verts) - 1):
        r0 = ring_verts[r_idx]
        r1 = ring_verts[r_idx + 1]
        for s in range(radial):
            sn = (s + 1) % radial
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    c_back = bm.verts.new((0.0, 0.87, 0.35))
    last_r = ring_verts[-1]
    for s in range(radial):
        sn = (s + 1) % radial
        bm.faces.new((c_back, last_r[s], last_r[sn]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    pu.add_subsurf(obj, levels=1)
    pu.ensure_uvs(obj, box_scale=1.2)
    pu.assign_material(obj, mat_pink)
    return obj


def build_muzzle_and_face_lines(
    mat_muzzle: bpy.types.Material,
    mat_dark: bpy.types.Material,
) -> list[bpy.types.Object]:
    """Build Udon's proportional butter-cream snout tucked snugly onto the face + smile & nostrils."""
    # Compact, softly rounded cream snout cap matching IMG_9312, IMG_9313 & IMG_9315
    muzzle = pu.add_uv_sphere(
        "UdonMuzzle",
        location=(0.0, -0.79, 0.445),
        scale=(0.385, 0.215, 0.222),
        material=mat_muzzle,
        rotation=(0.10, 0.0, 0.0),
        segments=34,
        rings=22,
    )
    for v in muzzle.data.vertices:
        if v.co.y < 0.0:
            v.co.x *= 1.0 + 0.04 * (-v.co.y / 0.215)
    muzzle.data.update()
    pu.set_smooth_shading(muzzle)

    parts: list[bpy.types.Object] = [muzzle]

    bpy.context.view_layer.update()
    inv_m = muzzle.matrix_world.inverted()

    def project_onto_muzzle(x: float, z: float, offset: float = 0.005) -> Vector:
        origin_w = Vector((0.0, -0.75, 0.445))
        target_w = Vector((x, -1.15, z))
        dir_w = (target_w - origin_w).normalized()
        hit, loc, norm, _ = muzzle.ray_cast(inv_m @ origin_w, dir_w)
        if hit:
            return (muzzle.matrix_world @ loc) + norm.normalized() * offset
        return Vector((x, -1.01 - offset, z))

    # Fine wide dark embroidered mouth line wrapping horizontally across the lower front (IMG_9312)
    mouth_mesh = bpy.data.meshes.new("UdonMouthLine")
    mouth_obj = bpy.data.objects.new("UdonMouthLine", mouth_mesh)
    bpy.context.collection.objects.link(mouth_obj)

    bm = bmesh.new()
    steps = 26
    tube_segs = 8
    tube_r = 0.0068
    mouth_rings: list[list[bmesh.types.BMVert]] = []

    pts: list[Vector] = []
    for i in range(steps + 1):
        u = (i / steps) * 2.0 - 1.0
        mx = u * 0.355
        mz = 0.365 + 0.012 * (u * u)
        pts.append(project_onto_muzzle(mx, mz, offset=0.004))

    for i, pt in enumerate(pts):
        if i == 0:
            tangent = (pts[1] - pts[0]).normalized()
        elif i == len(pts) - 1:
            tangent = (pts[-1] - pts[-2]).normalized()
        else:
            tangent = (pts[i + 1] - pts[i - 1]).normalized()
        up = Vector((0.0, 0.0, 1.0))
        side_v = tangent.cross(up).normalized()
        up_v = side_v.cross(tangent).normalized()

        ring = []
        for s in range(tube_segs):
            a = (s / tube_segs) * math.tau
            p = pt + (side_v * math.cos(a) + up_v * math.sin(a)) * tube_r
            ring.append(bm.verts.new(p))
        mouth_rings.append(ring)

    for i in range(len(mouth_rings) - 1):
        r0, r1 = mouth_rings[i], mouth_rings[i + 1]
        for s in range(tube_segs):
            sn = (s + 1) % tube_segs
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mouth_mesh)
    bm.free()
    pu.set_smooth_shading(mouth_obj)
    pu.assign_material(mouth_obj, mat_dark)
    parts.append(mouth_obj)

    # Two slanted dark embroidered nostrils on the upper front of the cream muzzle (IMG_9312 & IMG_9318)
    for side, label in [(-1, "Right"), (1, "Left")]:
        n_pos = project_onto_muzzle(side * 0.115, 0.485, offset=0.005)
        nostril = pu.add_uv_sphere(
            f"UdonNostril_{label}",
            location=n_pos,
            scale=(0.010, 0.009, 0.032),
            material=mat_dark,
            rotation=(0.30, side * 0.42, -side * 0.24),
            segments=10,
            rings=8,
        )
        parts.append(nostril)

    return parts


def build_eyes(
    head_obj: bpy.types.Object,
    mat_eye_fill: bpy.types.Material,
    mat_eye_rim: bpy.types.Material,
    mat_dark: bpy.types.Material,
) -> list[bpy.types.Object]:
    """Build Udon's big wide-set creamy-white Slowpoke eyes nestled above the muzzle."""
    parts: list[bpy.types.Object] = []
    bpy.context.view_layer.update()
    inv_h = head_obj.matrix_world.inverted()

    def cast_head(x: float, z: float, offset: float) -> Vector:
        origin_w = Vector((0.0, -0.42, 0.58))
        target_w = Vector((x, -0.96, z))
        dir_w = (target_w - origin_w).normalized()
        hit, loc, norm, _ = head_obj.ray_cast(inv_h @ origin_w, dir_w)
        if hit:
            return (head_obj.matrix_world @ loc) + norm.normalized() * offset
        return Vector((x, -0.92 - offset, z))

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
            tuck.append(bm.verts.new(cast_head(px, pz, -0.01)))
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
        ex = side * 0.248
        ez = 0.655
        # Eyes sit lower so the bottom edge tucks cleanly behind the cream muzzle (IMG_9312 & IMG_9318)
        roll = -side * 0.28

        rim = make_projected_oval(
            f"UdonEyeRim_{label}",
            ex,
            ez,
            rx=0.148,
            rz=0.142,
            roll=roll,
            base_offset=0.008,
            dome_offset=0.006,
            mat=mat_eye_rim,
        )
        fill = make_projected_oval(
            f"UdonEyeFill_{label}",
            ex,
            ez,
            rx=0.136,
            rz=0.130,
            roll=roll,
            base_offset=0.012,
            dome_offset=0.006,
            mat=mat_eye_fill,
        )
        pupil = make_projected_oval(
            f"UdonPupil_{label}",
            ex + side * 0.008,
            ez + 0.026,
            rx=0.026,
            rz=0.025,
            roll=0.0,
            base_offset=0.018,
            dome_offset=0.005,
            mat=mat_dark,
            segs=18,
        )
        parts.extend([rim, fill, pupil])

    return parts


def build_curled_ears(mat_pink: bpy.types.Material) -> list[bpy.types.Object]:
    """Build Udon's plump rounded Slowpoke curled ears (IMG_9312, IMG_9315, IMG_9318)."""
    parts: list[bpy.types.Object] = []

    for side, label in [(-1, "Right"), (1, "Left")]:
        # Main plump rounded ear cushion
        ear = pu.add_uv_sphere(
            f"UdonEar_{label}",
            location=(side * 0.435, -0.57, 0.76),
            scale=(0.175, 0.078, 0.165),
            material=mat_pink,
            rotation=(0.18, -side * 0.42, -side * 0.24),
            segments=22,
            rings=14,
        )
        parts.append(ear)

        # Raised plush curl rim on the front face of the ear (matching Slowpoke's spiral ear in IMG_9318)
        bpy.ops.mesh.primitive_torus_add(
            major_radius=0.095,
            minor_radius=0.036,
            major_segments=22,
            minor_segments=10,
            location=(side * 0.45, -0.615, 0.765),
            rotation=(math.pi * 0.5 + 0.18, -side * 0.42, -side * 0.24),
        )
        curl = bpy.context.active_object
        curl.name = f"UdonEarCurl_{label}"
        curl.scale = (1.05, 0.92, 0.75)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        pu.set_smooth_shading(curl)
        pu.ensure_uvs(curl, box_scale=1.2)
        pu.assign_material(curl, mat_pink)
        parts.append(curl)

    return parts


def build_four_legs(
    mat_pink: bpy.types.Material,
    mat_cream: bpy.types.Material,
) -> list[bpy.types.Object]:
    """Build Udon's 4 short stubby splayed pink legs, each with 1 pointed white claw (IMG_9313 & IMG_9317)."""
    parts: list[bpy.types.Object] = []

    # (label, side, y_pos, rot_x, rot_y, rot_z)
    leg_specs = [
        ("FrontRight", -1, -0.28, 0.25, -0.55, 0.18),
        ("FrontLeft", 1, -0.28, 0.25, 0.55, -0.18),
        ("BackRight", -1, 0.45, -0.15, -0.52, -0.16),
        ("BackLeft", 1, 0.45, -0.15, 0.52, 0.16),
    ]

    for label, side, y_pos, rx, ry, rz in leg_specs:
        # Stubby tapered plush leg extending downward along -Z
        rings = [
            (Vector((0.0, 0.0, 0.06)), 0.185, 0.205, 0.0),
            (Vector((0.0, 0.0, -0.06)), 0.175, 0.190, 0.0),
            (Vector((0.0, 0.0, -0.19)), 0.145, 0.160, 0.0),
            (Vector((0.0, 0.0, -0.29)), 0.105, 0.120, 0.0),
            (Vector((0.0, 0.0, -0.34)), 0.055, 0.065, 0.0),
        ]
        leg = pu.add_lofted_mesh(
            f"UdonLeg_{label}",
            rings,
            mat_pink,
            radial_segments=18,
            cap_bottom=True,
            cap_top=True,
        )
        pu.add_subsurf(leg, levels=1)

        leg_loc = Vector((side * 0.39, y_pos, 0.29))
        leg_rot = Euler((rx, ry, rz), "XYZ")
        leg.location = leg_loc
        leg.rotation_euler = leg_rot
        parts.append(leg)

        # Single cute off-white plush claw on the front/lower tip of each foot (IMG_9313, IMG_9315, IMG_9317)
        rot_m = leg_rot.to_matrix()
        claw_world = leg_loc + rot_m @ Vector((0.0, -0.105, -0.31))
        claw = pu.add_uv_sphere(
            f"UdonClaw_{label}",
            location=claw_world,
            scale=(0.048, 0.068, 0.045),
            material=mat_cream,
            rotation=(rx + 0.3, ry, rz),
            segments=12,
            rings=10,
        )
        parts.append(claw)

    return parts


def build_two_tone_tail(
    mat_pink: bpy.types.Material,
    mat_cream: bpy.types.Material,
) -> bpy.types.Object:
    """Build Udon's iconic sweeping hooked Slowpoke tail with clean pink -> cream seam (IMG_9313 & IMG_9315)."""
    mesh = bpy.data.meshes.new("UdonTail")
    obj = bpy.data.objects.new("UdonTail", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat_pink)   # slot 0
    obj.data.materials.append(mat_cream)  # slot 1

    bm = bmesh.new()
    radial = 24

    # Smooth centerline curve tucked seamlessly into the rump, sweeping back, UP, and forward
    spine: list[tuple[Vector, float]] = [
        (Vector((0.0, 0.54, 0.38)), 0.245),  # Embedded cleanly inside rump (no seam step)
        (Vector((0.0, 0.76, 0.34)), 0.220),
        (Vector((0.0, 0.96, 0.33)), 0.190),
        (Vector((0.0, 1.13, 0.39)), 0.165),
        (Vector((0.0, 1.24, 0.52)), 0.142),
        (Vector((0.0, 1.27, 0.69)), 0.122),
        (Vector((0.0, 1.21, 0.87)), 0.105),  # <-- Seam index 6 (pink -> off-white tip!)
        (Vector((0.0, 1.11, 1.03)), 0.092),
        (Vector((0.0, 0.98, 1.16)), 0.074),
        (Vector((0.0, 0.87, 1.25)), 0.048),
        (Vector((0.0, 0.81, 1.30)), 0.020),
    ]
    seam_idx = 6

    ring_verts: list[list[bmesh.types.BMVert]] = []
    for idx, (pt, rad) in enumerate(spine):
        if idx == 0:
            tangent = (spine[1][0] - spine[0][0]).normalized()
        elif idx == len(spine) - 1:
            tangent = (spine[-1][0] - spine[-2][0]).normalized()
        else:
            tangent = (spine[idx + 1][0] - spine[idx - 1][0]).normalized()

        side_x = Vector((1.0, 0.0, 0.0))
        normal_v = tangent.cross(side_x).normalized()
        pinch = 0.985 if idx == seam_idx else 1.0

        ring = []
        for s in range(radial):
            a = (s / radial) * math.tau
            offset = (side_x * math.cos(a) + normal_v * math.sin(a)) * rad * pinch
            ring.append(bm.verts.new(pt + offset))
        ring_verts.append(ring)

    # Base cap
    c_base = bm.verts.new(spine[0][0])
    for s in range(radial):
        sn = (s + 1) % radial
        f = bm.faces.new((c_base, ring_verts[0][sn], ring_verts[0][s]))
        f.material_index = 0

    # Tube loops with crisp material switch right at seam_idx
    for idx in range(len(ring_verts) - 1):
        r0 = ring_verts[idx]
        r1 = ring_verts[idx + 1]
        mat_idx = 0 if idx < seam_idx else 1
        for s in range(radial):
            sn = (s + 1) % radial
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            f.material_index = mat_idx

    # Tip cap (cream)
    c_tip = bm.verts.new(spine[-1][0] + Vector((-0.0, -0.02, 0.02)))
    top_r = ring_verts[-1]
    for s in range(radial):
        sn = (s + 1) % radial
        f = bm.faces.new((c_tip, top_r[s], top_r[sn]))
        f.material_index = 1

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    pu.set_smooth_shading(obj)
    pu.ensure_uvs(obj, box_scale=1.2)
    return obj


def build_udon() -> tuple[bpy.types.Object, list[bpy.types.Object]]:
    pu.reset_scene()

    mat_pink = pu.make_plush_material("UdonPinkPlush", COLOR_PINK, roughness=0.91, sheen=0.58)
    mat_muzzle = pu.make_plush_material("UdonMuzzlePlush", COLOR_MUZZLE, roughness=0.92, sheen=0.50)
    mat_cream = pu.make_plush_material("UdonCreamTip", COLOR_CREAM_TIP, roughness=0.91, sheen=0.50)
    mat_eye_fill = pu.make_flat_material("UdonEyeFill", COLOR_EYE_FILL, roughness=0.84)
    mat_eye_rim = pu.make_flat_material("UdonEyeRim", COLOR_EYE_RIM, roughness=0.80)
    mat_dark = pu.make_flat_material("UdonDarkThread", COLOR_DARK, roughness=0.45, specular=0.32)

    all_parts: list[bpy.types.Object] = []

    body_head = build_body_and_head(mat_pink)
    all_parts.append(body_head)

    all_parts.extend(build_muzzle_and_face_lines(mat_muzzle, mat_dark))
    all_parts.extend(build_eyes(body_head, mat_eye_fill, mat_eye_rim, mat_dark))
    all_parts.extend(build_curled_ears(mat_pink))
    all_parts.extend(build_four_legs(mat_pink, mat_cream))
    all_parts.append(build_two_tone_tail(mat_pink, mat_cream))

    # Tiny woven white tag tucked beneath the tail base (IMG_9314 & IMG_9317)
    tag = pu.add_woven_tag(
        location=(0.04, 0.80, 0.16),
        rotation=(-0.4, 0.0, 0.1),
        width=0.06,
        length=0.095,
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
    root, meshes = build_udon()
    pu.export_glb(args.output, [root, *meshes])
    if args.preview_dir:
        pu.render_turntable_previews(
            args.preview_dir,
            "udon",
            target_height=TARGET_HEIGHT,
            cam_dist_mult=1.55,
        )


if __name__ == "__main__":
    main()
