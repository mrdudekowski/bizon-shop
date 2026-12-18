"""Rebuild the lettering band of the DSR158 wall from the actual projected dies."""
import sys
from pathlib import Path
from math import hypot, sin, cos, pi, tau

import bpy
import bmesh
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "assets/hero-tire/renders/dsr158-catalog"
sys.path.insert(0, str(OUT / "py313"))
import shapely as geo

MARKS = ("BIZON", "DSR158", "12.00R20", "156 / 153 J   20 PR", "LONG HAUL", "Long Haul badge")
DEPTH = 1.05
PITCH = tau * 562.5 / 48


def silhouette(obj):
    mesh = obj.data
    xy = [(round(v.co.x*1000, 3), round(v.co.z*1000, 3)) for v in mesh.vertices]
    tris = [geo.Polygon([xy[i] for i in tri.vertices]) for tri in mesh.loop_triangles]
    # Union of the triangles removes every internal logo diagonal. Heal sub-pixel
    # gaps from the cut SVG, retaining counters and the original badge outline.
    filled = geo.union_all([t for t in tris if t.area > 1e-7], grid_size=.001)
    return filled.buffer(.055).buffer(-.055).simplify(.085)


def width(r):
    # The 315 mm envelope used to be set by the tops of the letters. Carry
    # this width in the smooth rubber crown, joining the original guard rings.
    d = r - 399
    return 157.5 - d*d*(.00154 if d < 0 else .00143)


def build_wall():
    dies = [silhouette(bpy.data.objects[name]) for name in MARKS]
    ink = geo.union_all(dies)
    lip = ink.buffer(.45, quad_segs=2).simplify(.065).segmentize(6)
    bed = ink.buffer(-.55, quad_segs=2).simplify(.065).segmentize(6)
    if not lip.contains(bed):
        raise ValueError("Invalid die offsets")
    points, faces, index, weights, kinds = [], [], {}, [], []
    def vertex(x, z, w, shade=1):
        key = (round(x, 5), round(z, 5), round(w, 5))
        if key not in index:
            index[key] = len(points)
            points.append((x*.001, -w*.001, z*.001))
            weights.append(shade)
        return index[key]

    def ring(r):
        return [(r*sin(i*tau/160), r*cos(i*tau/160)) for i in range(160)]

    # Constrain the triangulation in radial bands, so long letter strokes
    # cannot flatten the curved sidewall. Every boundary is welded by position.
    rings = [geo.Polygon(ring(r)) for r in (*range(316, 461, 10), 461)]
    bevel = lip.difference(bed)
    for inner, outer in zip(rings, rings[1:]):
        band = outer.difference(inner)
        top = band.difference(lip)
        floor = band.intersection(bed)
        for part, kind in [(top, 'skin'), (floor, 'floor'), (band.intersection(bevel), 'edge')]:
            for tri in geo.constrained_delaunay_triangles(part).geoms:
                face = []
                for x, z in list(tri.exterior.coords)[:3]:
                    low = kind == 'floor' or (kind == 'edge' and bed.distance(geo.Point(x, z)) < .00001)
                    w = width(hypot(x, z)) - (DEPTH if low else 0)
                    face.append(vertex(x, z, w, .58 if low else 1))
                faces.append(face)
                kinds.append(kind)

    # Close the shell on the unmodified shoulder, liner and bead profile.
    profile = [(width(461),461),(147,484),(142,504),(141,510),(132,505),
               (117,465),(111,322),(103.95,254),(117,254),(124,267),(128,284),
               (133,298),(width(316),316)]
    loops = [[vertex(x, z, w) for x,z in ring(r)] for w,r in profile]
    for a,b in zip(loops,loops[1:]):
        for i in range(160):
            faces.append([a[i-1],a[i],b[i],b[i-1]])
            kinds.append('shell')

    data = bpy.data.meshes.new("DSR158 moulded sidewall")
    data.from_pydata(points, [], faces)
    bm = bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bad = [e for e in bm.edges if not e.is_manifold]
    if bad:
        raise ValueError(f"{len(bad)} unsealed edges, first {bad[0].verts[0].co}")
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        e.smooth = e.calc_face_angle(0) < .99
    bm.to_mesh(data)
    bm.free()
    data.update()
    uv = data.uv_layers.new(name="Rubber")
    shade = data.color_attributes.new(name="Imprint", type="BYTE_COLOR", domain="POINT")
    for v in data.vertices:
        shade.data[v.index].color = (weights[v.index],)*3 + (1,)
    data.color_attributes.render_color_index = 0
    # Keep smooth analytic normals on the rubber and inside the letters.
    # Split the sloped rim from them, rounding only the rim shading.
    normals = [n.vector.copy() for n in data.corner_normals]
    for f in data.polygons:
        kind = kinds[f.index]
        for j in f.loop_indices:
            x,y,z = data.vertices[data.loops[j].vertex_index].co * 1000
            uv.data[j].uv = (x/PITCH, z/PITCH)
            r = hypot(x,z)
            if kind == 'shell' and (y > -140 or min(abs(r-316),abs(r-461)) > .01):
                continue
            slope = (width(r+.01) - width(r-.01)) / .02
            normal = Vector((-slope*x/r, -1, -slope*z/r)).normalized()
            normals[j] = normal.lerp(f.normal,.84).normalized() if kind == 'edge' else normal
    data.normals_split_custom_set(normals)
    data.materials.append(bpy.data.materials["Sidewall"])
    return data


def apply_deboss():
    data = build_wall()
    for name in MARKS:
        for suffix in ("", ".001"):
            bpy.data.objects.remove(bpy.data.objects[name+suffix], do_unlink=True)
    for name in ("Sidewall", "Sidewall.001"):
        obj = bpy.data.objects[name]
        rear = obj.data.vertices[0].co.y > 0
        obj.data = data
        obj.rotation_euler.z = pi if rear else 0
    bpy.context.view_layer.update()
    print("Moulded sidewall", len(data.vertices), len(data.polygons))
    return data


def shade_floor():
    tree = bpy.data.materials["Sidewall"].node_tree
    socket = tree.nodes["Principled BSDF"].inputs["Base Color"]
    color = tree.nodes.new("ShaderNodeVertexColor")
    color.layer_name = "Imprint"
    color.location = (-460, 460)
    mix = tree.nodes.new("ShaderNodeMixRGB")
    mix.location = (-220, 460)
    mix.blend_type = "MULTIPLY"
    mix.inputs[0].default_value = 1
    if socket.is_linked:
        tree.links.new(socket.links[0].from_socket, mix.inputs[1])
    else:
        mix.inputs[1].default_value = socket.default_value
    tree.links.new(color.outputs[0], mix.inputs[2])
    tree.links.new(mix.outputs[0], socket)
