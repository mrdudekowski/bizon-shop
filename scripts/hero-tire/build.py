"""Run with Blender 5.3 in a new background process. Dimensions below in mm."""
import sys
from math import atan2, sin, cos, pi, tau
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).parent))
sys.dont_write_bytecode = True
from tread import drive_pitch
from rubber import compound_map, add_surface
from winter import winter_stage
from deboss import apply_deboss, shade_floor

ROOT = Path(__file__).resolve().parents[2]
output = ROOT
if "--output-root" in sys.argv:
    output = Path(sys.argv[sys.argv.index("--output-root")+1]).resolve()
SOURCE = output / "assets/hero-tire"
PUBLIC = output / "public/models"
for folder in (SOURCE, PUBLIC):
    folder.mkdir(parents=True, exist_ok=True)

R = 1125 / 2
W = 315 / 2
DEPTH = 18
BEAD = 20 * 25.4 / 2
RIM = 8.5 * 25.4 / 2
COUNT = 48
PITCH = tau * R / COUNT

assert bpy.app.background and bpy.app.version[:2] == (5, 3)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.length_unit = "MILLIMETERS"
bpy.context.preferences.filepaths.save_version = 0


def material(name, color, roughness, metallic=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = mat.diffuse_color
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    return mat


body = material("Carcass", (.006, .0065, .007), .84)
wall = material("Sidewall", (.012, .013, .014), .635)
tread = material("Tread", (.019, .020, .021), .78)
raised = material("Emboss", (.007, .0075, .008), .44)
steel = material("Spun steel", (.46, .48, .50), .29, .95)
chrome = material("Polished edges", (.66, .68, .69), .17, .98)
inside = material("Recess", (.038, .041, .045), .48, .78)


def bake_cavities(bm, layer):
    # Trace the unrolled pitch with neighbours on both sides of the UV seam.
    bm.verts.index_update()
    points, polygons = [], []
    for shift in (-PITCH, 0, PITCH):
        base = len(points)
        points.extend(v.co + Vector((0, shift, 0)) for v in bm.verts)
        polygons.extend([base + v.index for v in f.verts] for f in bm.faces)
    tree = BVHTree.FromPolygons(points, polygons)
    rays = [Vector((cos(i*tau/24), sin(i*tau/24), slope)).normalized()
            for slope in (.36, 1.15) for i in range(24)]
    for v in bm.verts:
        origin = v.co + Vector((0, 0, .06))
        blocked = 0
        if v.co.z < -.1:
            for ray in rays:
                distance = tree.ray_cast(origin, ray, 24)[3]
                if distance is not None:
                    blocked += 1 - distance / 24
        height = max(0, min(1, (v.co.z + DEPTH) / DEPTH))
        shade = (.035 + .965 * height**1.65) * (1 - .84 * blocked / len(rays))
        v[layer] = (shade, shade, shade, 1)


def radial(w, r, a):
    return (r * sin(a), -w, r * cos(a))


def mesh(name, verts, faces, mat, bevel=0, repeat=1, bend=None, smooth=True):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.materials.append(mat)
    bm = bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.0001)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    if bevel:
        edges = [e for e in bm.edges if e.is_manifold and e.calc_face_angle() > .47]
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=2, profile=.57,
                        affect='EDGES', clamp_overlap=True)
    for f in bm.faces:
        f.smooth = smooth
    for e in bm.edges:
        e.smooth = e.calc_face_angle(0) < (.63 if bend else .99)
    if bend:
        uv = bm.loops.layers.uv.new("Rubber")
        ao = bm.verts.layers.float_color.new("Depth")
        bake_cavities(bm, ao)
        for f in bm.faces:
            for loop in f.loops:
                x, y, z = loop.vert.co
                loop[uv].uv = (x / PITCH, (y + z * .4) / PITCH)
        for v in bm.verts:
            v.co = bend(*v.co)
        assert all(e.is_manifold for e in bm.edges), "Open tread"
    elif mat == body:
        # A planar side projection collapses the entire groove bed to a line.
        # Unwrap the circumference and keep the angular seam on a tile edge.
        uv = bm.loops.layers.uv.new("Rubber")
        distance = {0: 0}
        for a, b in zip(half, half[1:]):
            distance[round(b[0], 1)] = distance[round(a[0], 1)] + (Vector(b)-Vector(a)).length
        for f in bm.faces:
            angles = [atan2(loop.vert.co.x, loop.vert.co.z) for loop in f.loops]
            seam = max(angles) - min(angles) > pi
            for loop, angle in zip(f.loops, angles):
                if seam and angle < 0:
                    angle += tau
                v = loop.vert.co
                width = (1 if v.y < 0 else -1) * distance[round(abs(v.y), 1)]
                loop[uv].uv = (width / PITCH, angle * COUNT / tau)
    elif mat == wall:
        uv = bm.loops.layers.uv.new("Rubber")
        for f in bm.faces:
            for loop in f.loops:
                v = loop.vert.co
                loop[uv].uv = (v.x / PITCH, v.z / PITCH)
    elif mat in (steel, chrome, inside):
        wear = bm.verts.layers.float_color.new("Wear")
        for v in bm.verts:
            x, y, z = v.co
            r, a = (x*x+z*z)**.5, atan2(x, z)
            stain = 0
            if name == "Vents":
                edge = ((r-195)/30)**2 + (a/.145)**2
                stain = .48 * max(0, 1-abs(edge-1)*2.8)
            elif name == "Dish":
                stain = .22 * max(0, 1-abs(r-125)/27) * (.5+.5*cos(10*a))
            elif name in ("Hex nuts", "Lug seats", "Barrel"):
                stain = .31 * max(0, min(1, (128+y)/18))
            elif name == "Lip" and r > 265:
                stain = .32 * max(0, sin(7*a+.7)*cos(3*a))**4
            v[wear] = (1-stain, 1-stain*1.04, 1-stain*1.12, 1)
    bmesh.ops.scale(bm, vec=(.001,) * 3, verts=list(bm.verts))
    bm.to_mesh(data)
    bm.free()
    if "Wear" in data.color_attributes:
        data.color_attributes.render_color_index = data.color_attributes.find("Wear")
    data.update()
    assert not data.validate(), name
    for i in range(repeat):
        obj = bpy.data.objects.new(name, data)
        scene.collection.objects.link(obj)
        obj.rotation_euler.y = i * tau / repeat
    return data


def turn(name, profile, mat, n=128, repeat=1, offset=0, bevel=0):
    # Closed revolved section: axial coordinate, radius.
    k = len(profile)
    verts = [(r * sin(i * tau/n), -w, offset + r * cos(i * tau/n))
             for i in range(n) for w, r in profile]
    faces = [(i*k+j, ((i+1)%n)*k+j, ((i+1)%n)*k+(j+1)%k, i*k+(j+1)%k)
             for i in range(n) for j in range(k)]
    return mesh(name, verts, faces, mat, bevel, repeat)


# Rounded, symmetric casing and recessed belt. Rings follow the sidewall.
def crown(x):
    return R - 5 * (x / 142)**2 - max(abs(x) - 125, 0)**2 * .019


half = [(0, R-DEPTH), (70, crown(70)-DEPTH), (125, crown(125)-DEPTH),
        (137, crown(137)-DEPTH), (142, crown(142)-DEPTH), (145, crown(145)-DEPTH),
        (144.4, 524), (143, 518), (141, 514), (141, 504), (126, 495)]
turn("Groove bed", half + [(-x, r) for x, r in reversed(half[1:])], body, 192)
for side in (-1, 1):
    def ring(name, profile, mat=wall):
        turn(name, [(side*x, r) for x, r in profile], mat, 160)
    ring("Sidewall", [(RIM-4, BEAD), (117, BEAD), (124, 267), (128, 284),
                      (133, 298), (140, 316), (148, 342), (153, 367),
                      (W-2.47, 391), (W-2.47, 407), (153.5, 432), (152, 461),
                      (147, 484), (142, 504), (141, 510), (132, 505),
                      (117, 465), (111, 322)])
    for x, r in [(132.5, 298), (136.8, 308), (151, 463), (148, 477), (143, 497)]:
        ring("Mould line", [(x-2, r-2), (x+1, r-1.6), (x+1.6, r),
                            (x+.5, r+1.8), (x-2, r+2)], raised)
    ring("Bead guard", [(120, 269), (127, 270), (130, 277), (129, 284),
                        (126, 286), (121, 278)], raised)
    ring("Shoulder seam", [(142, 514), (144, 514), (144, 515.5), (142, 516)], raised)

# Fine radial mould serrations on the exposed shoulder. Each ridge follows
# the changing sidewall width from the seam to the tread root.
verts, faces = [], []
for side in (-1, 1):
    for i in range(24):
        a = i*tau/(COUNT*24)
        start = len(verts)
        for r, w in [(515, 142.3), (524, 144.35), (530, 144.75)]:
            for dx, da in [(-.2, -.0017), (.63, 0), (-.2, .0017)]:
                verts.append(radial(side*(w+dx), r, a+da))
        for j in (0, 1, 3, 4):
            k = start + j
            faces.append((k, k+1, k+4, k+3))
mesh("Shoulder grain", verts, faces, raised, repeat=COUNT, smooth=False)

verts, faces = drive_pitch(PITCH, DEPTH)


def wrap(x, y, z):
    return radial(x, crown(x) + z, y/R)


mesh("Drive blocks", verts, faces, tread, 0, COUNT, wrap)

# Vented pressed disc. Each sector connects a rounded opening to the dish.
turn("Barrel", [(-RIM, 246), (-RIM-8, 262), (-RIM, 267), (-RIM+6, BEAD),
                (RIM-6, BEAD), (RIM+6, 267), (RIM+12, 267), (RIM+14, 262),
                (RIM+5, 245), (55, 240), (38, 232), (21, 222), (-RIM, 233)], steel)
turn("Lip", [(117, 256), (122, 260), (125, 267), (123, 271), (116, 271),
             (113, 267), (112, 262)], chrome)
turn("Rear barrel", [(-110, 233), (-107, 241), (27, 227), (28, 220)], inside)
turn("Dish", [(87, 100), (104, 100), (108, 104), (108, 141), (106, 149),
              (100, 156), (91, 159), (80, 153), (78, 123)], steel)
turn("Hub opening", [(78, 94), (102, 94), (110, 99), (110, 103),
                     (104, 106), (99, 102), (78, 102)], chrome)
# The photo shows a dark recessed bore. Terminate it inside the dish so
# rotating the display model does not expose a projecting dummy cylinder.
turn("Hub well", [(36, 0), (36, 78), (39, 84), (46, 90), (68, 96),
                  (82, 103), (103, 96), (103, 92), (58, 91), (51, 86), (51, 0)], inside)
turn("Return flange", [(62, 92), (69, 98), (83, 106), (92, 102),
                        (89, 97), (69, 92)], steel)
turn("Disc trim", [(93, 150), (100, 154), (98, 159), (94, 161), (88, 158)], chrome)
verts, faces = [], []
n = 32
for i in range(n):
    angle = i * tau/n
    x, y = sin(angle), cos(angle)
    scale = max(abs(x), abs(y))
    outer = (195 + 43*y/scale, x/scale*pi/10)
    hole = (195 + 30*y, .145*x)
    for t, depth in [(0, -7), (0, -1), (.05, 0), (.5, 0), (1, 0), (1, -7)]:
        r, a = [u+(v-u)*t for u,v in zip(hole, outer)]
        w = 27 + 66*((238-r)/86)**1.55
        verts.append(radial(w+depth, r, a))
    for j in range(6):
        if j != 4:  # no radial seam across adjacent disc sectors
            a, b = 6*i, 6*((i+1)%n)
            faces.append((a+j, b+j, b+(j+1)%6, a+(j+1)%6))
# Explicit winding on the open shell.
mesh("Vents", verts, faces, steel, repeat=10)
turn("Lug seats", [(106, 15), (109, 18), (113, 18), (115, 15), (115, 0),
                   (106, 0)], inside, 24, 10, 125)
turn("Hex nuts", [(111, 0), (111, 16), (130, 16), (132, 14), (132, 0)],
     chrome, 6, 10, 125, .8)
turn("Caps", [(126, 0), (126, 13.5), (133, 13.5), (138, 12), (141, 8),
              (142, 3), (142, 0)], chrome, 20, 10, 125)


def mould(obj, angle, stretch=1, radius=399):
    bpy.context.view_layer.update()
    data = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    name = obj.name
    bpy.data.objects.remove(obj, do_unlink=True)
    for v in data.vertices:
        x, y, z = v.co
        r = radius + y * stretch
        # Match the slopes on either side of the flat crown of the sidewall.
        w = W - 2.47 - max(391-r, 0)*2.03/24 - max(r-407, 0)*1.53/25
        v.co = Vector(radial(w + z, r, angle+x/radius)) * .001
    data.update()
    data.materials.append(raised)
    for rotation in (0, pi):
        copy = bpy.data.objects.new(name, data)
        copy.rotation_euler.z = rotation
        scene.collection.objects.link(copy)


def highway_badge(angle):
    # Trace the catalogue PNG (long-haul-m.png, 429 x 440). The older SVG
    # has different lanes and a different L. The dark backing is the rubber.
    c = bpy.data.curves.new("Long Haul die", "CURVE")
    c.dimensions, c.fill_mode = "2D", "BOTH"
    c.extrude, c.bevel_depth, c.bevel_resolution = 1.65, .34, 1
    def outline(points):
        spline = c.splines.new("POLY")
        spline.points.add(len(points)-1)
        for p, (x, y) in zip(spline.points, points):
            p.co = ((x-214)*.176, (221-y)*.176, 0, 1)
        spline.use_cyclic_u = True
    for rx, ry, sign in [(201, 207, 1), (184, 190, -1)]:
        outline([(214+rx*cos(i*tau/80), 221+sign*ry*sin(i*tau/80)) for i in range(80)])
    outline([(51,259),(158,69),(192,69),(116,259)])
    outline([(242,69),(276,69),(381,259),(318,259)])
    outline([(200,112),(234,112),(240,146),(194,146)])
    outline([(185,191),(249,191),(255,237),(179,237)])
    outline([(175,277),(212,277),(212,352),(263,352),(263,385),(175,385)])
    obj = bpy.data.objects.new("Long Haul badge", c)
    scene.collection.objects.link(obj)
    mould(obj, angle)


def lettering(text, angle, size, stretch, radius=399):
    curve = bpy.data.curves.new("Raised type", "FONT")
    curve.body, curve.align_x, curve.align_y = text, "CENTER", "CENTER"
    curve.size, curve.extrude, curve.bevel_depth = size, 1.5, .42
    curve.resolution_u, curve.bevel_resolution = 4, 0
    obj = bpy.data.objects.new(text, curve)
    scene.collection.objects.link(obj)
    mould(obj, angle, stretch, radius)


def brand():
    # Keep the curves and counters of the supplied vector wordmark, including
    # the bison symbol. Slice long strokes before bending them onto the wall.
    bpy.ops.import_curve.svg(filepath=str(Path(__file__).with_name("bizon.svg")))
    glyphs = [o for o in scene.objects if o.type == "CURVE"]
    assert len(glyphs) == 5
    for obj in glyphs:
        c = obj.data
        c.resolution_u, c.bevel_resolution = 5, 1
        c.extrude, c.bevel_depth = .00079, .00022
    bpy.context.view_layer.update()
    bm = bmesh.new()
    for obj in glyphs:
        data = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        data.transform(obj.matrix_world)
        bm.from_mesh(data)
        bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.meshes.remove(data)
    xs, ys, zs = zip(*(tuple(v.co) for v in bm.verts))
    mid_x, mid_y = (min(xs)+max(xs))/2, (min(ys)+max(ys))/2
    low, high = min(zs), max(zs)
    scale = 338 / (max(xs)-min(xs))
    for v in bm.verts:
        v.co.x = (v.co.x-mid_x)*scale
        v.co.y = (v.co.y-mid_y)*scale
        v.co.z = (v.co.z-low)/(high-low)*3.1
    for x in range(-160, 169, 12):
        bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces],
                               plane_co=(x, 0, 0), plane_no=(1, 0, 0), dist=.0001)
    for v in bm.verts:
        x, y, z = v.co
        w = W - 3.1 + z - .0027 * max(0, abs(y)-8)**2
        v.co = Vector(radial(w, 399+y, x/399)) * .001
    for face in bm.faces:
        face.material_index = 0
    data = bpy.data.meshes.new("BIZON relief")
    bm.to_mesh(data)
    bm.free()
    data.materials.append(raised)
    for angle in (0, pi):
        obj = bpy.data.objects.new("BIZON", data)
        obj.rotation_euler.z = angle
        scene.collection.objects.link(obj)


brand()
highway_badge(-.89)
lettering("LONG HAUL", -.89, 24, 1, 343)
lettering("DSR158", 1.43, 62, 1.14)
lettering("12.00R20", -1.61, 43, 1.16)
lettering("156 / 153 J   20 PR", pi, 23, 1)
bpy.context.view_layer.update()
apply_deboss()
bpy.ops.export_scene.gltf(filepath=str(PUBLIC/"truck-1200r20.glb"), export_format="GLB",
                          export_animations=False, export_yup=True, export_normals=True,
                          export_texcoords=True, export_vertex_color="ACTIVE",
                          export_materials="EXPORT", export_apply=False)

compound = compound_map(PUBLIC / "truck-rubber.png")
for metal in (steel, chrome, inside):
    nodes = metal.node_tree.nodes
    attr = nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Wear"
    tint = nodes.new("ShaderNodeMixRGB")
    tint.blend_type = "MULTIPLY"
    tint.inputs[0].default_value = 1
    tint.inputs[1].default_value = metal.diffuse_color
    metal.node_tree.links.new(attr.outputs[0], tint.inputs[2])
    metal.node_tree.links.new(tint.outputs[0], nodes["Principled BSDF"].inputs["Base Color"])
depth_color = tread.node_tree.nodes.new("ShaderNodeVertexColor")
depth_color.layer_name = "Depth"
mix = tread.node_tree.nodes.new("ShaderNodeMixRGB")
mix.blend_type = "MULTIPLY"
mix.inputs[0].default_value = 1
mix.inputs[1].default_value = tread.diffuse_color
tread.node_tree.links.new(depth_color.outputs[0], mix.inputs[2])
tread.node_tree.links.new(mix.outputs[0], tread.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
for mat, strength in ((tread, .42), (wall, .31), (body, .19)):
    add_surface(mat, compound, strength)
shade_floor()
winter_stage(PITCH, DEPTH, R, SOURCE / "powder.png", ROOT / "assets/hero-tire/snow-pbr")


def aim(obj, location):
    obj.location = location
    obj.rotation_euler = (-Vector(location)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(obj)
    return obj


scene.world = bpy.data.worlds.new("Studio")
scene.world.color = (.012, .016, .024)
scene.view_settings.look = "AgX - High Contrast"
scene.view_settings.exposure = -.32
for pos, energy, width, height in [((-1.8, -.95, 2.2), 155, 2.65, 1.05),
                                    ((1.3, .65, .95), 218, .29, 2.4),
                                    ((.85, -1.6, .75), 32, .42, 2.2),
                                    ((-.9, 1.15, .55), 107, .32, 1.9),
                                    ((-1.6, -1.2, -.35), 10, 1.8, .45),
                                    ((.15, -.5, 2.4), 65, 1.45, .35)]:
    light = bpy.data.lights.new("Softbox", "AREA")
    light.shape, light.size, light.size_y, light.energy = "RECTANGLE", width, height, energy
    light.color = (.82, .91, 1) if pos[1] > 0 else (1, .974, .936)
    aim(bpy.data.objects.new("Softbox", light), pos)
cam = bpy.data.cameras.new("Product")
cam.lens = 84
scene.camera = aim(bpy.data.objects.new("Product", cam), (0, -3.35, .35))
scene.camera.rotation_euler = (Vector((0, 0, -.04))-scene.camera.location).to_track_quat("-Z", "Y").to_euler()
macro = bpy.data.cameras.new("Tread detail")
macro.lens = 93
detail = aim(bpy.data.objects.new("Tread detail", macro), (-1.27, -.15, .38))
detail.rotation_euler.rotate_axis("Z", -.135)
scene.render.engine = "CYCLES"
scene.cycles.samples = 24
scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = 1200
scene.render.resolution_percentage = 100
bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE/"truck-1200r20.blend"), compress=True)
