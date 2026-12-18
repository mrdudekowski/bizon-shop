"""Render repeatable product views from a tire Blender scene.

Run with Blender 5.3.1:
    blender -b model.blend --python render_views.py -- --output-dir renders

If the scene has a collection named Tire, only that collection is used for
camera framing. Otherwise, visible mesh objects outside snow/stage collections
are used. The input blend is never overwritten.

Camera convention (model axis: axle Y, vertical Z): Profile looks along +Y at
the sidewall; Three-quarter reveals the negative-Y sidewall and crown; Tread
looks down at the crown with image-up aligned to world +X (rolling direction)
and image-right aligned to world -Y (tire width).
"""

import argparse
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", required=True, type=Path)
    parser.add_argument("--collection", default="Tire")
    parser.add_argument("--resolution", default=1200, type=int)
    parser.add_argument("--samples", default=64, type=int)
    parser.add_argument("--lens", default=85.0, type=float)
    return parser.parse_args(argv)


SNOW_NAMES = ("snow", "flake", "powder", "groove bed", "tyre print", "tire print")


def is_snow_or_stage(obj):
    if any(token in obj.name.lower() for token in SNOW_NAMES):
        return True
    return any("snow" in collection.name.lower() for collection in obj.users_collection)


def tire_objects(collection_name):
    collection = bpy.data.collections.get(collection_name)
    if collection is not None:
        objects = [obj for obj in collection.all_objects if obj.type == "MESH"]
        if not objects:
            raise RuntimeError(f"Collection '{collection_name}' contains no meshes")
        return objects

    objects = [obj for obj in bpy.data.objects
               if obj.type == "MESH" and not obj.hide_render and not is_snow_or_stage(obj)]
    if not objects:
        raise RuntimeError("No tire meshes found; pass --collection with the tire assembly")
    return objects


def world_bounds(objects):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    points = []
    for obj in objects:
        evaluated = obj.evaluated_get(depsgraph)
        points.extend(evaluated.matrix_world @ Vector(corner) for corner in evaluated.bound_box)
    if not points:
        raise RuntimeError("Tire assembly has no bound-box points")
    minimum = Vector(tuple(min(point[i] for point in points) for i in range(3)))
    maximum = Vector(tuple(max(point[i] for point in points) for i in range(3)))
    return minimum, maximum


def point_camera(camera, target, up):
    direction = Vector(target) - camera.location
    camera.rotation_mode = "QUATERNION"
    look = direction.to_track_quat("-Z", "Y")
    desired = Vector(up).normalized()
    current_up = look @ Vector((0, 1, 0))
    forward = direction.normalized()
    current_up -= forward * current_up.dot(forward)
    desired -= forward * desired.dot(forward)
    if desired.length > 1e-6 and current_up.length > 1e-6:
        current_up.normalize()
        desired.normalize()
        angle = math.atan2(forward.dot(current_up.cross(desired)), current_up.dot(desired))
        camera.rotation_quaternion = Quaternion(forward, angle) @ look
    else:
        camera.rotation_quaternion = look


def make_camera(name, target, away_direction, lens, frame_span, margin=1.16, up=(0, 0, 1)):
    camera_data = bpy.data.cameras.new(name)
    camera_data.lens = lens
    camera_data.sensor_fit = "HORIZONTAL"
    camera = bpy.data.objects.new(name, camera_data)
    bpy.context.scene.collection.objects.link(camera)
    direction = Vector(away_direction).normalized()
    # Square output: sensor width determines both horizontal and vertical fit.
    distance = frame_span * margin * lens / camera_data.sensor_width
    camera.location = Vector(target) + direction * distance
    point_camera(camera, target, up)
    camera_data.dof.use_dof = False
    return camera


def material_for_floor():
    mat = bpy.data.materials.get("Render studio charcoal") or bpy.data.materials.new("Render studio charcoal")
    mat.diffuse_color = (.045, .048, .052, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (.045, .048, .052, 1)
    shader.inputs["Roughness"].default_value = .78
    return mat


def add_studio_cyclorama(z):
    # A long floor rolls smoothly into a rear wall, so no finite-plane horizon
    # can cross the product frame in profile or three-quarter views.
    radius = 5.0
    section = [(-30.0, z), (.5, z)]
    for step in range(1, 13):
        angle = math.pi * .5 * step / 12
        section.append((.5 + radius * math.sin(angle), z + radius * (1 - math.cos(angle))))
    section.append((.5 + radius, z + 32.0))

    verts = []
    for y, height in section:
        verts.extend([(-30.0, y, height), (30.0, y, height)])
    faces = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(section) - 1)]
    mesh = bpy.data.meshes.new("Render studio cyclorama mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(material_for_floor())
    backdrop = bpy.data.objects.new("Render studio cyclorama", mesh)
    bpy.context.scene.collection.objects.link(backdrop)
    return backdrop


def configure_scene(scene, resolution, samples):
    bpy.context.preferences.filepaths.save_version = 0
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.resolution_x = resolution
    scene.render.resolution_y = resolution
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.color_depth = "8"
    scene.render.film_transparent = False
    scene.render.image_settings.compression = 20
    scene.view_settings.look = "AgX - High Contrast"
    scene.view_settings.exposure = -.2
    if scene.world is None:
        scene.world = bpy.data.worlds.new("Product render studio")
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes.get("Background")
    background.inputs["Color"].default_value = (.028, .031, .036, 1)
    background.inputs["Strength"].default_value = .55


def main():
    args = parse_args()
    output_dir = args.output_dir.resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    tire = tire_objects(args.collection)
    minimum, maximum = world_bounds(tire)
    dimensions = maximum - minimum
    center = (minimum + maximum) * .5

    # Keep winter particles and the frozen contact print out of the studio set.
    for obj in bpy.data.objects:
        if is_snow_or_stage(obj):
            obj.hide_render = True

    configure_scene(scene, args.resolution, args.samples)
    add_studio_cyclorama(minimum.z)

    for name in ("Product", "Tread detail", "Tread", "Three-quarter", "Profile"):
        old = bpy.data.objects.get(name)
        if old is not None and old.type == "CAMERA":
            bpy.data.objects.remove(old, do_unlink=True)

    tread_width = dimensions.y
    tread_camera = make_camera(
        "Tread", (center.x, center.y, maximum.z - .002), (0, 0, 1),
        args.lens + 15, tread_width, margin=1.18, up=(1, 0, 0),
    )
    three_quarter_camera = make_camera(
        "Three-quarter", (center.x, center.y, center.z + dimensions.z * .015),
        (-.58, -.72, .24), args.lens, max(dimensions.x, dimensions.z),
        margin=1.32,
    )
    profile_camera = make_camera(
        "Profile", (center.x, center.y, center.z + dimensions.z * .015),
        (0, -1, 0), args.lens, max(dimensions.x, dimensions.z), margin=1.20,
    )

    scene.render.filepath = str(output_dir / "")
    scene.camera = tread_camera
    kit_path = output_dir / "render-kit.blend"
    bpy.ops.wm.save_as_mainfile(filepath=str(kit_path), compress=True)

    outputs = [
        (tread_camera, "tread.png"),
        (three_quarter_camera, "three-quarter.png"),
        (profile_camera, "profile.png"),
    ]
    for camera, filename in outputs:
        scene.camera = camera
        scene.render.filepath = str(output_dir / filename)
        bpy.ops.render.render(write_still=True)

    camera_data = {}
    for camera, _ in outputs:
        rotation = camera.matrix_world.to_quaternion()
        camera_data[camera.name] = {
            "location": list(camera.location),
            "rotation_quaternion": [rotation.w, rotation.x, rotation.y, rotation.z],
            "forward": list(rotation @ Vector((0, 0, -1))),
            "image_up": list(rotation @ Vector((0, 1, 0))),
            "lens_mm": camera.data.lens,
        }

    result = {
        "source": bpy.data.filepath,
        "kit": str(kit_path),
        "bounds_m": {"min": list(minimum), "max": list(maximum), "dimensions": list(dimensions)},
        "cameras": camera_data,
        "renders": [str(output_dir / filename) for _, filename in outputs],
        "resolution": [args.resolution, args.resolution],
        "samples": args.samples,
    }
    print("RENDER_KIT_RESULT=" + json.dumps(result))


if __name__ == "__main__":
    main()
