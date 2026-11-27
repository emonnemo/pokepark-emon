"""Shared Blender 3.6 helpers for creating cozy, fabric-textured Pokémon plushies."""

from __future__ import annotations

import math
import os
from typing import Iterable, Sequence

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector


def reset_scene() -> None:
    """Start from a completely clean Blender scene."""
    bpy.ops.wm.read_factory_settings(use_empty=True)


def hex_to_linear_rgba(hex_color: str) -> tuple[float, float, float, float]:
    """Convert an sRGB hex string like '#7BA3B8' to Blender linear RGBA."""
    s = hex_color.lstrip("#")
    r_srgb = int(s[0:2], 16) / 255.0
    g_srgb = int(s[2:4], 16) / 255.0
    b_srgb = int(s[4:6], 16) / 255.0

    def to_linear(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (to_linear(r_srgb), to_linear(g_srgb), to_linear(b_srgb), 1.0)


def get_or_create_plush_normal_image(size: int = 256) -> bpy.types.Image:
    """Generate a seamless soft plush/terry micro-grain tangent-space normal map."""
    img_name = "PlushFabricNormal"
    if img_name in bpy.data.images:
        return bpy.data.images[img_name]

    rng = np.random.default_rng(1337)
    # Multi-frequency soft fabric grain (fine terry loops + gentle weave)
    base = rng.normal(0.0, 1.0, (size, size)).astype(np.float32)

    # Smooth via periodic box blur so loops look soft & fuzzy rather than noisy static
    def tile_blur(arr: np.ndarray, passes: int) -> np.ndarray:
        out = arr.copy()
        for _ in range(passes):
            out = (
                out
                + np.roll(out, 1, axis=0)
                + np.roll(out, -1, axis=0)
                + np.roll(out, 1, axis=1)
                + np.roll(out, -1, axis=1)
            ) * 0.2
        return out

    fine = tile_blur(base, 1)
    medium = tile_blur(base, 4)
    height = fine * 0.6 + medium * 0.9

    # Subtle diagonal fabric knit ribs
    coords = np.linspace(0, 2 * np.pi * 24, size, endpoint=False, dtype=np.float32)
    gx, gy = np.meshgrid(coords, coords)
    height += 0.14 * np.sin(gx + gy) + 0.1 * np.cos(gx - gy)

    # Compute gradients for tangent-space normal map
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.55
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.55
    dz = np.ones_like(height)

    inv_len = 1.0 / np.sqrt(dx * dx + dy * dy + dz * dz)
    nx = (-dx * inv_len) * 0.5 + 0.5
    ny = (-dy * inv_len) * 0.5 + 0.5
    nz = (dz * inv_len) * 0.5 + 0.5

    rgba = np.empty((size, size, 4), dtype=np.float32)
    rgba[:, :, 0] = np.clip(nx, 0.0, 1.0)
    rgba[:, :, 1] = np.clip(ny, 0.0, 1.0)
    rgba[:, :, 2] = np.clip(nz, 0.0, 1.0)
    rgba[:, :, 3] = 1.0

    img = bpy.data.images.new(img_name, width=size, height=size, alpha=False)
    img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(rgba.ravel())
    img.pack()
    return img


def make_plush_material(
    name: str,
    hex_color: str,
    roughness: float = 0.91,
    sheen: float = 0.55,
    normal_strength: float = 0.22,
    uv_scale: float = 8.0,
) -> bpy.types.Material:
    """Create a glTF-friendly soft velour/terry plush material."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links

    bsdf = nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba(hex_color)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular" in bsdf.inputs:
        bsdf.inputs["Specular"].default_value = 0.22
    if "Sheen" in bsdf.inputs:
        bsdf.inputs["Sheen"].default_value = sheen
    if "Sheen Tint" in bsdf.inputs:
        bsdf.inputs["Sheen Tint"].default_value = 0.7

    # Wire packed seamless plush normal map using UV coordinates (exports cleanly to GLB)
    if normal_strength > 0.0:
        tex_coord = nodes.new("ShaderNodeTexCoord")
        mapping = nodes.new("ShaderNodeMapping")
        mapping.inputs["Scale"].default_value = (uv_scale, uv_scale, uv_scale)

        tex_img = nodes.new("ShaderNodeTexImage")
        tex_img.image = get_or_create_plush_normal_image()
        tex_img.extension = "REPEAT"

        normal_map = nodes.new("ShaderNodeNormalMap")
        normal_map.inputs["Strength"].default_value = normal_strength

        links.new(tex_coord.outputs["UV"], mapping.inputs["Vector"])
        links.new(mapping.outputs["Vector"], tex_img.inputs["Vector"])
        links.new(tex_img.outputs["Color"], normal_map.inputs["Color"])
        links.new(normal_map.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def make_flat_material(
    name: str,
    hex_color: str,
    roughness: float = 0.72,
    specular: float = 0.25,
) -> bpy.types.Material:
    """Create a clean matte/embroidered material without fabric grain."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba(hex_color)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular" in bsdf.inputs:
        bsdf.inputs["Specular"].default_value = specular
    return mat


def set_smooth_shading(obj: bpy.types.Object) -> None:
    """Set smooth shading on all polygons of a mesh object."""
    if obj.type != "MESH":
        return
    for poly in obj.data.polygons:
        poly.use_smooth = True


def ensure_uvs(obj: bpy.types.Object, box_scale: float = 1.0) -> None:
    """Generate clean box-projected UVs so the plush fabric normal map tiles evenly."""
    if obj.type != "MESH":
        return
    mesh = obj.data
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv_layer = mesh.uv_layers.active.data

    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop_idx in poly.loop_indices:
            v = mesh.vertices[mesh.loops[loop_idx].vertex_index].co
            if az >= ax and az >= ay:
                u, w = v.x, v.y
            elif ax >= ay and ax >= az:
                u, w = v.y, v.z
            else:
                u, w = v.x, v.z
            uv_layer[loop_idx].uv = (u * box_scale, w * box_scale)


def add_subsurf(obj: bpy.types.Object, levels: int = 1) -> None:
    """Add and apply a Subdivision Surface modifier for soft plush curvature."""
    mod = obj.modifiers.new(name="Subsurf", type="SUBSURF")
    mod.levels = levels
    mod.render_levels = levels
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    set_smooth_shading(obj)


def assign_material(obj: bpy.types.Object, mat: bpy.types.Material) -> None:
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def add_uv_sphere(
    name: str,
    location: Sequence[float],
    scale: Sequence[float],
    material: bpy.types.Material,
    rotation: Sequence[float] = (0.0, 0.0, 0.0),
    segments: int = 28,
    rings: int = 18,
) -> bpy.types.Object:
    """Create a smooth plush ellipsoid with clean UVs."""
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=segments,
        ring_count=rings,
        radius=1.0,
        location=location,
        rotation=rotation,
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    set_smooth_shading(obj)
    ensure_uvs(obj, box_scale=1.2)
    assign_material(obj, material)
    return obj


def add_lofted_mesh(
    name: str,
    rings_data: list[tuple[Vector, float, float, float]],
    material: bpy.types.Material,
    radial_segments: int = 24,
    cap_bottom: bool = True,
    cap_top: bool = True,
) -> bpy.types.Object:
    """Build an organic lofted plush shape from elliptical cross-section rings.

    Each entry in rings_data is (center: Vector, radius_x, radius_y, tilt_x_rad).
    """
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    bm_rings: list[list[bmesh.types.BMVert]] = []

    for center, rx, ry, tilt_x in rings_data:
        rot_m = Matrix.Rotation(tilt_x, 3, "X")
        ring: list[bmesh.types.BMVert] = []
        for s in range(radial_segments):
            angle = (s / radial_segments) * math.tau
            local = Vector((math.cos(angle) * rx, math.sin(angle) * ry, 0.0))
            pos = center + (rot_m @ local)
            ring.append(bm.verts.new(pos))
        bm_rings.append(ring)

    bm.verts.ensure_lookup_table()

    for r_idx in range(len(bm_rings) - 1):
        r0 = bm_rings[r_idx]
        r1 = bm_rings[r_idx + 1]
        for s in range(radial_segments):
            sn = (s + 1) % radial_segments
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    if cap_bottom and bm_rings:
        c_bot = bm.verts.new(rings_data[0][0])
        r0 = bm_rings[0]
        for s in range(radial_segments):
            sn = (s + 1) % radial_segments
            bm.faces.new((c_bot, r0[sn], r0[s]))

    if cap_top and bm_rings:
        c_top = bm.verts.new(rings_data[-1][0])
        rt = bm_rings[-1]
        for s in range(radial_segments):
            sn = (s + 1) % radial_segments
            bm.faces.new((c_top, rt[s], rt[sn]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    set_smooth_shading(obj)
    ensure_uvs(obj, box_scale=1.2)
    assign_material(obj, material)
    return obj


def add_woven_tag(
    location: Sequence[float],
    rotation: Sequence[float],
    width: float = 0.085,
    length: float = 0.125,
) -> bpy.types.Object:
    """Create a cute folded white cloth plush tush tag with subtle printed stripes."""
    mat = make_flat_material("PlushTagWhite", "#F4EFE4", roughness=0.85, specular=0.1)
    mesh = bpy.data.meshes.new("PlushTag")
    obj = bpy.data.objects.new("PlushTag", mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    # Slightly curved thin ribbon box
    t = 0.008
    hw = width * 0.5
    verts = [
        bm.verts.new((-hw, 0.0, -t)),
        bm.verts.new((hw, 0.0, -t)),
        bm.verts.new((hw, length * 0.55, -t - 0.01)),
        bm.verts.new((-hw, length * 0.55, -t - 0.01)),
        bm.verts.new((hw, length, -t - 0.025)),
        bm.verts.new((-hw, length, -t - 0.025)),
        bm.verts.new((-hw, 0.0, t)),
        bm.verts.new((hw, 0.0, t)),
        bm.verts.new((hw, length * 0.55, t - 0.01)),
        bm.verts.new((-hw, length * 0.55, t - 0.01)),
        bm.verts.new((hw, length, t - 0.025)),
        bm.verts.new((-hw, length, t - 0.025)),
    ]
    # Top & bottom faces
    bm.faces.new((verts[6], verts[7], verts[8], verts[9]))
    bm.faces.new((verts[9], verts[8], verts[10], verts[11]))
    bm.faces.new((verts[0], verts[3], verts[2], verts[1]))
    bm.faces.new((verts[3], verts[5], verts[4], verts[2]))
    # Sides & tip
    bm.faces.new((verts[0], verts[6], verts[9], verts[3]))
    bm.faces.new((verts[3], verts[9], verts[11], verts[5]))
    bm.faces.new((verts[1], verts[2], verts[8], verts[7]))
    bm.faces.new((verts[2], verts[4], verts[10], verts[8]))
    bm.faces.new((verts[5], verts[11], verts[10], verts[4]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj.location = location
    obj.rotation_euler = Euler(rotation, "XYZ")
    set_smooth_shading(obj)
    assign_material(obj, mat)
    return obj


def normalize_plush_objects(
    objects: Iterable[bpy.types.Object],
    target_height: float = 1.45,
) -> tuple[bpy.types.Object, list[bpy.types.Object]]:
    """Center X/Y, place bottom strictly at Z=0, scale to target_height, parent to root."""
    objs = [o for o in objects if o.type == "MESH"]
    bpy.context.view_layer.update()

    min_v = Vector((1e9, 1e9, 1e9))
    max_v = Vector((-1e9, -1e9, -1e9))

    for obj in objs:
        for corner in obj.bound_box:
            wc = obj.matrix_world @ Vector(corner)
            min_v.x = min(min_v.x, wc.x)
            min_v.y = min(min_v.y, wc.y)
            min_v.z = min(min_v.z, wc.z)
            max_v.x = max(max_v.x, wc.x)
            max_v.y = max(max_v.y, wc.y)
            max_v.z = max(max_v.z, wc.z)

    current_height = max(1e-4, max_v.z - min_v.z)
    scale_factor = target_height / current_height
    center_x = (min_v.x + max_v.x) * 0.5
    center_y = (min_v.y + max_v.y) * 0.5
    bottom_z = min_v.z

    root = bpy.data.objects.new("PlushRoot", None)
    bpy.context.collection.objects.link(root)

    for obj in objs:
        obj.parent = root

    root.location = (-center_x * scale_factor, -center_y * scale_factor, -bottom_z * scale_factor)
    root.scale = (scale_factor, scale_factor, scale_factor)
    bpy.context.view_layer.update()

    return root, objs


def export_glb(output_path: str, objects: Iterable[bpy.types.Object]) -> None:
    """Export only the plush mesh hierarchy to an optimized .glb file."""
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)

    bpy.ops.export_scene.gltf(
        filepath=output_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_texcoords=True,
        export_normals=True,
        export_image_format="AUTO",
    )


def render_turntable_previews(
    preview_dir: str,
    plush_name: str,
    target_height: float = 1.45,
    cam_dist_mult: float = 1.0,
) -> list[str]:
    """Render 4 studio preview PNGs (front, three_quarter, side, back) via Cycles CPU."""
    os.makedirs(preview_dir, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 640
    scene.render.resolution_y = 640
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"

    # Soft studio world background (warm pastel cream)
    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = hex_to_linear_rgba("#EFECE4")
    bg.inputs["Strength"].default_value = 0.85

    # Soft studio ground shadow catcher / backdrop disc
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=3.5, depth=0.04, location=(0, 0, -0.02))
    floor = bpy.context.active_object
    floor.name = "_PreviewFloor"
    assign_material(floor, make_flat_material("_FloorMat", "#E5DFD2", roughness=0.95))

    # Three-point studio lighting
    def add_area_light(name: str, loc: Sequence[float], target: Vector, energy: float, size: float, color: str):
        data = bpy.data.lights.new(name=name, type="AREA")
        data.energy = energy
        data.size = size
        data.color = hex_to_linear_rgba(color)[:3]
        light = bpy.data.objects.new(name=name, object_data=data)
        bpy.context.collection.objects.link(light)
        light.location = loc
        direction = target - Vector(loc)
        light.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        return light

    aim = Vector((0.0, 0.0, target_height * 0.48))
    add_area_light("_KeyLight", (2.4, -3.2, 3.4), aim, energy=180, size=2.4, color="#FFF7EA")
    add_area_light("_FillLight", (-2.8, -2.0, 2.0), aim, energy=80, size=3.0, color="#DCEEFF")
    add_area_light("_RimLight", (0.2, 3.4, 2.8), aim, energy=110, size=2.2, color="#FFF3DE")

    cam_data = bpy.data.cameras.new("_PreviewCam")
    cam_data.lens = 58
    cam = bpy.data.objects.new("_PreviewCam", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    dist = target_height * 2.35 * cam_dist_mult
    cam_z = target_height * 0.56

    angles = [
        ("front", (0.0, -dist, cam_z)),
        ("three_quarter", (dist * 0.62, -dist * 0.78, cam_z + 0.16)),
        ("side", (dist, 0.0, cam_z)),
        ("back", (0.0, dist, cam_z + 0.08)),
    ]

    output_paths: list[str] = []
    for label, loc in angles:
        cam.location = loc
        direction = aim - Vector(loc)
        cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        out_file = os.path.join(preview_dir, f"{plush_name}_{label}.png")
        scene.render.filepath = out_file
        bpy.ops.render.render(write_still=True)
        output_paths.append(out_file)

    return output_paths
