"""Cycles catalog for the existing wheel-free DSR158 studio."""
import json
import sys
from pathlib import Path
from mathutils import Vector
import bpy

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))
from deboss import apply_deboss, shade_floor, OUT, DEPTH
from render_tire_only import (area_light, aim, bounds, camera, configure_rubber_surface,
                              point_camera, remove_wheel_and_old_stage, save_camera_metadata,
                              setup_studio, tire_collection)

scene = bpy.context.scene
objects = bpy.data.objects
args = sys.argv[sys.argv.index("--")+1:]
preview = "final" not in args
folder = OUT / ("proof" if preview else "final")
folder.mkdir(exist_ok=True, parents=True)
# A fresh hero build already has the moulded wall and its Imprint layer.
if "Studio warm grey cyclorama" not in objects:
    remove_wheel_and_old_stage()
    _, tires = tire_collection()
    setup_studio(scene, *bounds(tires))
    configure_rubber_surface()
    for label in ("Tread", "Three-quarter", "Profile"):
        camera(label, (0,0,0), (0,-1,0), 110, 1.25)
if "BIZON" in objects and "baseline" not in args:
    apply_deboss()
    shade_floor()
elif "baseline" not in args and "Imprint" not in objects["Sidewall"].data.color_attributes:
    raise ValueError("Missing original dies or moulded sidewall")

floor = objects["Studio warm grey cyclorama"]
bottom = min((o.matrix_world @ v.co).z for o in bpy.data.collections["Tire"].all_objects
             if o.type == "MESH" for v in o.data.vertices)
floor.location.z = bottom + .00070246 - floor.data.vertices[0].co.z
objects["Studio warm grey cyclorama"].rotation_euler.z = -.785398
# Backlight the curved paper away from the contact patch.
tree = bpy.data.materials['Studio warm grey'].node_tree
position = tree.nodes.new("ShaderNodeNewGeometry")
radius = tree.nodes.new("ShaderNodeVectorMath")
radius.operation = 'LENGTH'
tree.links.new(position.outputs['Position'],radius.inputs[0])
fade = tree.nodes.new("ShaderNodeMapRange")
fade.interpolation_type = 'SMOOTHERSTEP'
for i, value in enumerate((.95, 2.45, 0, .39), 1):
    fade.inputs[i].default_value = value
tree.links.new(radius.outputs['Value'],fade.inputs[0])
paper = tree.nodes["Principled BSDF"]
paper.inputs["Emission Color"].default_value = (.99,.965,.94,1)
tree.links.new(fade.outputs[0],paper.inputs['Emission Strength'])
for name, rough in [('Tread', .731), ('Sidewall', .655), ('Carcass',.82)]:
    nodes = bpy.data.materials[name].node_tree.nodes
    nodes['Math'].inputs[1].default_value = rough
    nodes['Tire-only roughness amplitude'].inputs[1].default_value = .22
    nodes['Tire-only roughness center'].inputs[1].default_value = .11
    nodes['Tire-only mould micrograin'].inputs['Scale'].default_value = 205
    nodes['Tire-only compound variation'].inputs['Detail'].default_value = 5
    nodes['Tire-only mould-scale bump'].inputs['Strength'].default_value = .42
    nodes['Tire-only micrograin bump'].inputs['Strength'].default_value = .22
    ramp = nodes['Tire-only subtle compound tint'].color_ramp
    ramp.elements[0].color = (.74,.74,.74,1)
    ramp.elements[1].color = (1.25,1.25,1.25,1)

scene.view_settings.exposure = -.32
scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = .145
for obj in objects:
    if obj.type == 'LIGHT':
        obj.data.energy = {'Key':174,'Fill':40,'Rim':80,'Top':56}[obj.name.split()[0]]
        if obj.name.startswith('Key'):
            obj.location = (-2.15,-1.38,1.65)
            aim(obj,(0,0,0))
area_light("Sidewall strip", (.47,-2.35,1.05), (0,0,.22),
           45,(.94,.97,1),"RECTANGLE",1.24,.34)

def frame(name, direction, lens, span, target=(0,0,0)):
    cam = objects[name]
    cam.data.lens = lens
    cam.location = Vector(target) + Vector(direction).normalized() * (span*lens/36)
    point_camera(cam, target, (0,0,1))
    return cam

quarter = frame('Three-quarter', (-.91,-.4,.077), 112, 1.27, (0,0,-.01))
quarter.data.shift_x = -.037
profile = frame('Profile', (0,-1,0), 110, 1.29)
tread = frame('Tread', (-1,0,0), 110, 1.275, (0,0,-.01))
cams = [quarter, profile, tread]

def render(cam, label, size, samples):
    scene.camera = cam
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.cycles.samples = samples
    scene.render.filepath = str(folder / (label+'.png'))
    bpy.ops.render.render(write_still=True)

scene.cycles.use_denoising = True
if preview:
    for label in args:
        if label in ['logo','rear','raking','baseline','fill']:
            rear = label == 'rear'
            if label in ['raking','fill']:
                for lamp in objects:
                    if lamp.type == 'LIGHT':
                        lamp.data.energy *= 1.6 if lamp.name.startswith('Fill' if label=='fill' else 'Key') else .09
            if 'Detail' not in objects:
                scene.collection.objects.link(objects.new("Detail", profile.data.copy()))
            cam = frame('Detail', (.35,1,.05) if rear else (-.65,-1,.12),95,.43,(0,.151 if rear else -.151,.38))
            render(cam,label,640,12)
        else:
            render(objects[label], label.lower(), 560, 12)
else:
    scene.render.resolution_x = scene.render.resolution_y = 1254
    scene.cycles.samples = 64
    scene.camera = quarter
    scene.render.filepath = '//final/'
    bpy.context.view_layer.update()
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'DSR158.blend'),compress=True)
    metadata = save_camera_metadata(cams,OUT/'camera-setup.json')
    for cam in cams:
        metadata[cam.name]["shift_x"] = cam.data.shift_x
    (OUT/'camera-setup.json').write_text(json.dumps(metadata,indent=2))
    lights = {o.name:dict(location=list(o.location), rotation=list(o.matrix_world.to_quaternion()),
              watts=o.data.energy, color=list(o.data.color), size=[o.data.size,o.data.size_y])
              for o in objects if o.type=='LIGHT'}
    manifest = dict(cameras=metadata,lights=lights,exposure=scene.view_settings.exposure,
                    world=scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value,
                    images=[i.name for i in bpy.data.images if i.packed_file],
                    relief_mm=DEPTH,samples=64,engine=scene.render.engine,resolution=1254,
                    frames=['final/'+c.name.lower()+'.png' for c in cams])
    (OUT/'asset-manifest.json').write_text(json.dumps(manifest,indent=2,ensure_ascii=False),encoding='utf8')
    for cam in cams:
        render(cam,cam.name.lower(),1254,64)
