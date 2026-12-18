"""Build and render a tire-only DSR158 product scene without modifying input.

Run with Blender 5.3.1:
  blender -b assets/hero-tire/truck-1200r20.blend --python-exit-code 1 \
    --python scripts/hero-tire/render_tire_only.py -- \
    --output-dir assets/hero-tire/renders/dsr158-tire-only --resolution 1254 --samples 64

The wheel meshes are removed only from this derived still-render scene. The
source .blend and public GLB remain untouched. Camera convention follows
render_views.py: tire axle on Y, upright circle in XZ, crown camera image-up +X.
"""

import argparse
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector


WHEEL_OBJECTS = {
    "barrel", "caps", "disc trim", "dish", "hex nuts", "hub opening",
    "hub well", "lip", "lug seats", "rear barrel", "return flange", "vents",
}
STAGE_OBJECTS = {"flake", "powder and tyre print"}


def args_from_cli():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--resolution", type=int, default=1254)
    parser.add_argument("--samples", type=int, default=64)
    parser.add_argument("--lens", type=float, default=85.0)
    parser.add_argument("--preview", action="store_true", help="Render only a 512px three-quarter preview")
    return parser.parse_args(argv)


def remove_wheel_and_old_stage():
    removed = {"wheel": [], "stage": [], "lights_and_cameras": 0}
    for obj in list(bpy.data.objects):
        if obj.type in {"CAMERA", "LIGHT"}:
            bpy.data.objects.remove(obj, do_unlink=True)
            removed["lights_and_cameras"] += 1
            continue
        if obj.type != "MESH":
            continue
        base_name = obj.name.rsplit(".", 1)[0].lower()
        material_names = {m.name.lower() for m in obj.data.materials if m}
        is_wheel = (base_name in WHEEL_OBJECTS or "spun steel" in material_names
                    or "polished edges" in material_names)
        is_stage = base_name in STAGE_OBJECTS
        if is_wheel or is_stage:
            removed["wheel" if is_wheel else "stage"].append(obj.name)
            bpy.data.objects.remove(obj, do_unlink=True)
    return {"wheel_count": len(removed["wheel"]), "stage_count": len(removed["stage"]),
            "lights_and_cameras_count": removed["lights_and_cameras"],
            "wheel_objects": removed["wheel"]}


def tire_collection():
    coll = bpy.data.collections.get("Tire")
    if coll is None:
        coll = bpy.data.collections.new("Tire")
        bpy.context.scene.collection.children.link(coll)
    tire_objects = [o for o in bpy.data.objects if o.type == "MESH"]
    if not tire_objects:
        raise RuntimeError("No tire meshes remain after removing wheel and stage objects")
    for obj in tire_objects:
        for existing in list(obj.users_collection):
            existing.objects.unlink(obj)
        coll.objects.link(obj)
    return coll, tire_objects


def bounds(objects):
    dg = bpy.context.evaluated_depsgraph_get()
    points = []
    for obj in objects:
        evaluated = obj.evaluated_get(dg)
        points.extend(evaluated.matrix_world @ Vector(corner) for corner in evaluated.bound_box)
    lo = Vector(tuple(min(p[i] for p in points) for i in range(3)))
    hi = Vector(tuple(max(p[i] for p in points) for i in range(3)))
    return lo, hi


def configure_rubber_surface():
    """Keep the source compound rubber map and add restrained 3D micro relief."""
    tuned = {}
    settings = {
        "Carcass": (0.78, 0.000050, 0.000020, 0.018),
        "Sidewall": (0.57, 0.000035, 0.000015, 0.024),
        "Tread": (0.70, 0.000055, 0.000025, 0.022),
        "Emboss": (0.53, 0.000018, 0.000009, 0.012),
    }
    for name, (roughness, coarse_distance, fine_distance, rough_variation) in settings.items():
        mat = bpy.data.materials.get(name)
        if mat is None or not mat.use_nodes:
            continue
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        shader = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
        if shader is None:
            continue
        shader.inputs["Metallic"].default_value = 0.0
        shader.inputs["Roughness"].default_value = roughness
        shader.inputs["IOR"].default_value = 1.50
        if "Coat Weight" in shader.inputs:
            shader.inputs["Coat Weight"].default_value = 0.0

        # Remove only prior tire-only nodes, making this script re-runnable.
        for n in list(nodes):
            if n.name.startswith("Tire-only "):
                nodes.remove(n)

        geom = nodes.new("ShaderNodeNewGeometry")
        geom.name = "Tire-only world position"
        coarse = nodes.new("ShaderNodeTexNoise")
        coarse.name = "Tire-only mould micrograin"
        coarse.noise_dimensions = "3D"
        coarse.inputs["Scale"].default_value = 360.0
        coarse.inputs["Detail"].default_value = 3.0
        coarse.inputs["Roughness"].default_value = 0.67
        fine = nodes.new("ShaderNodeTexNoise")
        fine.name = "Tire-only fine rubber grain"
        fine.noise_dimensions = "3D"
        fine.inputs["Scale"].default_value = 1450.0
        fine.inputs["Detail"].default_value = 2.0
        fine.inputs["Roughness"].default_value = 0.62
        links.new(geom.outputs["Position"], coarse.inputs["Vector"])
        links.new(geom.outputs["Position"], fine.inputs["Vector"])

        # Very small mould-scale albedo drift keeps large rubber areas from reading
        # as a flat shader while avoiding a dusty or visibly mottled surface.
        macro = nodes.new("ShaderNodeTexNoise")
        macro.name = "Tire-only compound variation"
        macro.noise_dimensions = "3D"
        macro.inputs["Scale"].default_value = 22.0
        macro.inputs["Detail"].default_value = 2.0
        macro.inputs["Roughness"].default_value = 0.58
        links.new(geom.outputs["Position"], macro.inputs["Vector"])
        ramp = nodes.new("ShaderNodeValToRGB")
        ramp.name = "Tire-only subtle compound tint"
        ramp.color_ramp.elements[0].position = 0.12
        ramp.color_ramp.elements[0].color = (0.975, 0.975, 0.975, 1)
        ramp.color_ramp.elements[1].position = 0.88
        ramp.color_ramp.elements[1].color = (1.025, 1.025, 1.025, 1)
        links.new(macro.outputs["Fac"], ramp.inputs["Fac"])
        tint = nodes.new("ShaderNodeMixRGB")
        tint.name = "Tire-only base color variation"
        tint.blend_type = "MULTIPLY"
        tint.inputs[0].default_value = 1.0
        base_color_link = next((l for l in links if l.to_node == shader and l.to_socket.name == "Base Color"), None)
        if base_color_link:
            base_color_source = base_color_link.from_socket
            links.remove(base_color_link)
            links.new(base_color_source, tint.inputs[1])
        else:
            tint.inputs[1].default_value = shader.inputs["Base Color"].default_value
        links.new(ramp.outputs["Color"], tint.inputs[2])
        links.new(tint.outputs["Color"], shader.inputs["Base Color"])

        coarse_bump = nodes.new("ShaderNodeBump")
        coarse_bump.name = "Tire-only mould-scale bump"
        coarse_bump.inputs["Strength"].default_value = 0.10
        coarse_bump.inputs["Distance"].default_value = coarse_distance
        links.new(coarse.outputs["Fac"], coarse_bump.inputs["Height"])

        # Layer onto the original compound map bump (already wired to the BSDF).
        original_bump = next((n for n in nodes if n.type == "BUMP" and n.name == "Bump"), None)
        if original_bump is not None:
            for link in list(links):
                if link.to_node == original_bump and link.to_socket.name == "Normal":
                    links.remove(link)
            links.new(coarse_bump.outputs["Normal"], original_bump.inputs["Normal"])
            fine_bump = nodes.new("ShaderNodeBump")
            fine_bump.name = "Tire-only micrograin bump"
            fine_bump.inputs["Strength"].default_value = 0.055
            fine_bump.inputs["Distance"].default_value = fine_distance
            links.new(fine.outputs["Fac"], fine_bump.inputs["Height"])
            links.new(original_bump.outputs["Normal"], fine_bump.inputs["Normal"])
            for link in list(links):
                if link.to_node == shader and link.to_socket.name == "Normal":
                    links.remove(link)
            links.new(fine_bump.outputs["Normal"], shader.inputs["Normal"])
        else:
            links.new(coarse_bump.outputs["Normal"], shader.inputs["Normal"])

        # Restrained 3D roughness variation preserves the underlying compound map.
        multiply = nodes.new("ShaderNodeMath")
        multiply.name = "Tire-only roughness amplitude"
        multiply.operation = "MULTIPLY"
        multiply.inputs[1].default_value = rough_variation
        center = nodes.new("ShaderNodeMath")
        center.name = "Tire-only roughness center"
        center.operation = "SUBTRACT"
        center.inputs[1].default_value = rough_variation * 0.5
        add = nodes.new("ShaderNodeMath")
        add.name = "Tire-only roughness variation"
        add.operation = "ADD"
        links.new(coarse.outputs["Fac"], multiply.inputs[0])
        links.new(multiply.outputs[0], center.inputs[0])
        # Preserve source roughness map multiplier if present.
        map_math = next((n for n in nodes if n.type == "MATH" and n.operation == "MULTIPLY"
                         and n.name == "Math"), None)
        base_input = map_math.outputs[0] if map_math else None
        if base_input is None:
            add.inputs[0].default_value = roughness
        else:
            links.new(base_input, add.inputs[0])
        links.new(center.outputs[0], add.inputs[1])
        for link in list(links):
            if link.to_node == shader and link.to_socket.name == "Roughness":
                links.remove(link)
        links.new(add.outputs[0], shader.inputs["Roughness"])
        tuned[name] = {"roughness_center": roughness, "micrograin_scale": 1450.0,
                       "coarse_bump_distance_m": coarse_distance,
                       "fine_bump_distance_m": fine_distance,
                       "roughness_variation": rough_variation}
    return tuned


def make_material(name, color, roughness):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1.0)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1.0)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = 0.0
    return mat


def add_cyclorama(floor_z):
    radius = 4.0
    cross = [(-30.0, floor_z), (.55, floor_z)]
    for step in range(1, 21):
        angle = math.pi * 0.5 * step / 20
        cross.append((.55 + radius * math.sin(angle), floor_z + radius * (1 - math.cos(angle))))
    cross.append((.55 + radius, floor_z + 24.0))
    verts = []
    for y, z in cross:
        verts.extend([(-30.0, y, z), (30.0, y, z)])
    faces = [(2*i, 2*i+1, 2*i+3, 2*i+2) for i in range(len(cross)-1)]
    mesh = bpy.data.meshes.new("Tire-only warm grey cyclorama mesh")
    mesh.from_pydata(verts, [], faces)
    # Keep the floor and back wall planar; smooth only the quarter-circle roll
    # so its 20 construction segments do not leave a horizontal shading band.
    for index, polygon in enumerate(mesh.polygons):
        polygon.use_smooth = 1 <= index <= 20
    mesh.materials.append(make_material("Studio warm grey", (.62, .60, .57), .86))
    obj = bpy.data.objects.new("Studio warm grey cyclorama", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.visible_shadow = False
    return obj


def aim(obj, point):
    direction = Vector(point) - obj.location
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = direction.to_track_quat("-Z", "Y")


def point_camera(camera, target, up):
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


def camera(name, target, away, lens, span, margin=1.18, up=(0, 0, 1)):
    data = bpy.data.cameras.new(name)
    data.lens = lens
    data.sensor_fit = "HORIZONTAL"
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = Vector(target) + Vector(away).normalized() * (span * margin * lens / data.sensor_width)
    point_camera(obj, target, up)
    data.dof.use_dof = False
    return obj


def area_light(name, location, target, power, color, shape, size, size_y=None):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = power
    data.color = color
    data.shape = shape
    data.size = size
    if shape == "RECTANGLE" and size_y is not None:
        data.size_y = size_y
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = location
    aim(obj, target)
    return obj


def setup_studio(scene, lo, hi):
    center = (lo + hi) * 0.5
    dims = hi - lo
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 32
    scene.cycles.use_denoising = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.color_depth = "8"
    scene.render.image_settings.compression = 18
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = 0.0
    scene.view_settings.gamma = 1.0
    scene.render.resolution_percentage = 100
    scene.render.resolution_x = 512
    scene.render.resolution_y = 512
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 12
    scene.world = scene.world or bpy.data.worlds.new("Warm neutral studio world")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (.53, .51, .49, 1)
    bg.inputs["Strength"].default_value = .25
    add_cyclorama(lo.z - 0.001)
    target = Vector((center.x, center.y, center.z))
    # Broad panels create readable rubber reflections without a lacquered look.
    area_light("Key • large softbox", (-1.9, -2.2, hi.z + 1.35), target,
               155, (1.0, .974, .936), "RECTANGLE", 2.65, 1.05)
    area_light("Fill • neutral softbox", (2.3, -1.2, hi.z + .45), target,
               95, (.92, .95, 1.0), "RECTANGLE", .48, 2.5)
    area_light("Rim • side strip", (-.35, 2.1, hi.z + .9), target,
               107, (1.0, .985, .96), "RECTANGLE", .38, 2.1)
    area_light("Top • soft reflection", (0.0, .0, hi.z + 2.0), target,
               65, (1.0, 1.0, 1.0), "RECTANGLE", 1.45, .35)
    return dims


def save_camera_metadata(cameras, path):
    data = {}
    for cam in cameras:
        q = cam.matrix_world.to_quaternion()
        data[cam.name] = {
            "location": list(cam.location),
            "forward": list(q @ Vector((0, 0, -1))),
            "image_up": list(q @ Vector((0, 1, 0))),
            "lens_mm": cam.data.lens,
            "sensor_fit": cam.data.sensor_fit,
        }
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return data


def export_rubber_texture(output_dir):
    """Write the packed compound data map beside the scene for inspection."""
    image = bpy.data.images.get("Vulcanised rubber")
    if image is None:
        return None
    path = output_dir / "textures" / "vulcanised-rubber-height-roughness.png"
    path.parent.mkdir(parents=True, exist_ok=True)
    image.filepath_raw = str(path)
    image.file_format = "PNG"
    image.colorspace_settings.name = "Non-Color"
    image.save()
    image.pack()
    return {"path": str(path), "channels": {"R": "height", "G": "roughness multiplier",
            "B": "unused", "A": "opaque"}, "colorspace": "Non-Color", "packed_in_blend": True}


def main():
    args = args_from_cli()
    out = args.output_dir.resolve()
    out.mkdir(parents=True, exist_ok=True)
    removed = remove_wheel_and_old_stage()
    collection, tires = tire_collection()
    lo, hi = bounds(tires)
    dimensions = hi - lo
    center = (lo + hi) * 0.5
    scene = bpy.context.scene
    setup_studio(scene, lo, hi)

    cameras = [
        camera("Tread", (center.x, center.y, hi.z - .001), (0, 0, 1), args.lens + 15,
               dimensions.y, 1.20, up=(1, 0, 0)),
        camera("Three-quarter", (center.x, center.y, center.z + dimensions.z * .015),
               (-.78, -.55, .22), args.lens, max(dimensions.x, dimensions.z), 1.28),
        camera("Profile", (center.x, center.y, center.z + dimensions.z * .015),
               (0, -1, 0), args.lens, max(dimensions.x, dimensions.z), 1.19),
    ]
    scene.render.resolution_x = 512 if args.preview else args.resolution
    scene.render.resolution_y = 512 if args.preview else args.resolution
    scene.cycles.samples = 24 if args.preview else args.samples

    source_path = bpy.data.filepath
    # Material A/B baseline: same isolated tire, cameras, stage and light, before
    # the new 3D micrograin and zone roughness are applied.
    scene.camera = cameras[1]
    scene.render.resolution_x = 512
    scene.render.resolution_y = 512
    scene.cycles.samples = 24
    scene.render.filepath = str(out / "baseline" / "three-quarter.png")
    Path(scene.render.filepath).parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.render.render(write_still=True)
    texture_settings = configure_rubber_surface()
    texture_manifest = export_rubber_texture(out)
    scene.render.resolution_x = 512 if args.preview else args.resolution
    scene.render.resolution_y = 512 if args.preview else args.resolution
    scene.cycles.samples = 24 if args.preview else args.samples
    if args.preview:
        scene.render.filepath = str(out / "preview-three-quarter.png")
        bpy.ops.render.render(write_still=True)
        scene.camera = cameras[0]
        scene.render.filepath = str(out / "preview-tread.png")
        bpy.ops.render.render(write_still=True)
        scene.camera = cameras[2]
        scene.render.filepath = str(out / "preview-profile.png")
        bpy.ops.render.render(write_still=True)
    else:
        render_dir = out / "final"
        render_dir.mkdir(parents=True, exist_ok=True)
        outputs = [(cameras[0], "tread.png"), (cameras[1], "three-quarter.png"),
                   (cameras[2], "profile.png")]
        for cam, filename in outputs:
            scene.camera = cam
            scene.render.filepath = str(render_dir / filename)
            bpy.ops.render.render(write_still=True)
        scene.camera = cameras[1]
        scene.render.filepath = str(render_dir / "")
        bpy.context.preferences.filepaths.save_version = 0
        blend_path = out / "dsr158-tire-only.blend"
        bpy.ops.wm.save_as_mainfile(filepath=str(blend_path), compress=True)

    camera_data = save_camera_metadata(cameras, out / "camera-setup.json")
    manifest = {
        "source": source_path,
        "derived_scene": str(out / "dsr158-tire-only.blend") if not args.preview else None,
        "blender_version": bpy.app.version_string,
        "removed_wheel_stage_objects": removed,
        "tire_mesh_count": len(tires),
        "tire_bounds_m": {"min": list(lo), "max": list(hi), "dimensions": list(dimensions)},
        "resolution": scene.render.resolution_x,
        "samples": scene.cycles.samples,
        "rubber_material_settings": texture_settings,
        "textures": [texture_manifest] if texture_manifest else [],
        "cameras": camera_data,
        "background_reference": "public/media/bizon-atlas-hero-3q.png; recreated as warm grey cyclorama",
        "notes": [
            "Derived still-render scene only; source blend and public GLB were not modified.",
            "Interior carcass and bead construction remain artistic approximation from source model.",
            "Subtle 3D micrograin uses world-space geometry coordinates to avoid UV seams.",
            "No dirt, wear, unsupported sidewall markings or fake photographic plate added.",
        ],
    }
    (out / "asset-manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print("TIRE_ONLY_RESULT=" + json.dumps({"manifest": str(out / "asset-manifest.json"),
          "removed": removed, "bounds_m": list(dimensions), "renders": [str(out / p) for p in
          (("preview-tread.png", "preview-three-quarter.png", "preview-profile.png") if args.preview else
           ("final/tread.png", "final/three-quarter.png", "final/profile.png"))]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
