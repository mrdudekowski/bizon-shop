"""Adjust and rerender the Three-quarter view of a saved tire-only scene.

Run against the derived scene:
  blender -b assets/hero-tire/renders/dsr158-tire-only/dsr158-tire-only.blend \
    --python-exit-code 1 --python scripts/hero-tire/update_tire_camera.py -- \
    --output-dir assets/hero-tire/renders/dsr158-tire-only --preview

Without --preview, saves the updated scene and replaces final/three-quarter.png.
The view is shifted toward the tread to match the site's DSR158/177/188 card renders.
"""

import argparse
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector


def get_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--preview", action="store_true")
    parser.add_argument("--resolution", type=int, default=1254)
    parser.add_argument("--samples", type=int, default=64)
    return parser.parse_args(argv)


def tire_bounds(objects):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    points = []
    for obj in objects:
        evaluated = obj.evaluated_get(depsgraph)
        points.extend(evaluated.matrix_world @ Vector(corner) for corner in evaluated.bound_box)
    lo = Vector(tuple(min(p[i] for p in points) for i in range(3)))
    hi = Vector(tuple(max(p[i] for p in points) for i in range(3)))
    return lo, hi


def aim_camera(camera, target, up=(0, 0, 1)):
    direction = Vector(target) - camera.location
    look = direction.to_track_quat("-Z", "Y")
    desired = Vector(up).normalized()
    current_up = look @ Vector((0, 1, 0))
    forward = direction.normalized()
    current_up -= forward * current_up.dot(forward)
    desired -= forward * desired.dot(forward)
    current_up.normalize()
    desired.normalize()
    angle = math.atan2(forward.dot(current_up.cross(desired)), current_up.dot(desired))
    camera.rotation_mode = "QUATERNION"
    camera.rotation_quaternion = Quaternion(forward, angle) @ look


def camera_data(camera):
    rotation = camera.matrix_world.to_quaternion()
    return {
        "location": list(camera.location),
        "forward": list(rotation @ Vector((0, 0, -1))),
        "image_up": list(rotation @ Vector((0, 1, 0))),
        "lens_mm": camera.data.lens,
        "sensor_fit": camera.data.sensor_fit,
    }


def main():
    args = get_args()
    out = args.output_dir.resolve()
    scene = bpy.context.scene
    collection = bpy.data.collections.get("Tire")
    if collection is None:
        raise RuntimeError("Saved scene has no Tire collection")
    meshes = [obj for obj in collection.all_objects if obj.type == "MESH"]
    lo, hi = tire_bounds(meshes)
    dimensions = hi - lo
    center = (lo + hi) * .5
    target = Vector((center.x, center.y, center.z + dimensions.z * .015))

    camera = bpy.data.objects.get("Three-quarter")
    if camera is None or camera.type != "CAMERA":
        raise RuntimeError("Saved scene has no Three-quarter camera")
    lens = camera.data.lens
    span = max(dimensions.x, dimensions.z)
    margin = 1.28
    away = Vector((-.78, -.55, .22)).normalized()
    distance = span * margin * lens / camera.data.sensor_width
    camera.location = target + away * distance
    aim_camera(camera, target)
    scene.camera = camera
    scene.render.resolution_x = 512 if args.preview else args.resolution
    scene.render.resolution_y = 512 if args.preview else args.resolution
    scene.cycles.samples = 24 if args.preview else args.samples
    scene.cycles.use_denoising = True

    if args.preview:
        render_path = out / "candidates" / "three-quarter-card-angle-preview.png"
    else:
        render_path = out / "final" / "three-quarter.png"
    render_path.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(render_path)
    bpy.ops.render.render(write_still=True)

    if not args.preview:
        scene.render.filepath = str(out / "final" / "")
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=bpy.data.filepath, compress=True)
        camera_path = out / "camera-setup.json"
        camera_setup = json.loads(camera_path.read_text(encoding="utf-8"))
        camera_setup["Three-quarter"] = camera_data(camera)
        camera_path.write_text(json.dumps(camera_setup, indent=2), encoding="utf-8")
        manifest_path = out / "asset-manifest.json"
        if manifest_path.exists():
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            manifest["cameras"]["Three-quarter"] = camera_data(camera)
            manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    print("CAMERA_UPDATE_RESULT=" + json.dumps({
        "preview": args.preview,
        "render": str(render_path),
        "camera": camera_data(camera),
        "target": list(target),
        "distance": distance,
    }))


if __name__ == "__main__":
    main()
