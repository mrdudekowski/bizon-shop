"""A shallow bed of powder in unrolled tyre coordinates. One texel = 1 mm."""
import bpy
import numpy as np
from math import tau, cos, sin
from tread import drive_pitch


def contact_tile(pitch, depth):
    """Rasterise the actual contact triangles once. Leave the slots unpressed."""
    verts, faces = drive_pitch(pitch, depth)
    tile = np.zeros((640, 160), np.float32)
    for face in faces:
        if len(face) != 3 or any(verts[i][2] != 0 for i in face):
            continue
        # At the bottom of the wheel positive pitch points towards -X.
        pts = np.array([(-verts[i][1]*160/pitch, 320-2*verts[i][0]) for i in face])
        (x0, y0), (x1, y1) = np.floor(pts.min(0)).astype(int), np.ceil(pts.max(0)).astype(int)
        y, x = np.mgrid[y0:y1, x0:x1]
        a, b, c = pts
        def side(p, q):
            return (x+.5-p[0])*(q[1]-p[1]) - (y+.5-p[1])*(q[0]-p[0])
        edges = np.stack([side(a,b), side(b,c), side(c,a)])
        inside = (edges.min(0) >= 0) | (edges.max(0) <= 0)
        tile[y[inside], x[inside] % 160] = 1
    assert .53 < tile.mean() < .9, tile.mean()
    return tile


def smooth(t):
    t = np.clip(t, 0, 1)
    return t*t*(3-2*t)


def powder(pitch, depth, path):
    rng = np.random.default_rng(3120)
    width, height = 1728, 1440
    y, x = np.indices((height, width), dtype=np.float32)
    x -= 767.5
    y -= 719.5

    def noise(scale):
        # Bilinear expansion of a different crystal field at each scale.
        grids = rng.standard_normal((height//scale+2, width//scale+2), dtype=np.float32)
        def expand(arr, n):
            u = np.arange(n, dtype=np.float32)/scale
            i = u.astype(np.int32)
            f = smooth(u-i)
            return (arr[i]*(1-f[:, None]) + arr[i+1]*f[:, None]).astype(np.float32)
        return expand(expand(grids, height).T, width).T

    drift, crust, clumps, grit = noise(86), noise(23), noise(6), noise(2)
    grains = rng.standard_normal(x.shape, dtype=np.float32)
    tile = contact_tile(pitch, depth)
    ix = np.floor((x+.85*clumps+.4*grit)*160/pitch).astype(int) % 160
    iy = np.clip(320+2*(y+clumps+.45*grit), 0, 639).astype(int)
    impression = tile[iy, ix]
    for _ in range(3):
        for axis in (0, 1):
            impression = .5*impression + .25*(np.roll(impression, 1, axis)+np.roll(impression, -1, axis))
    run = smooth((x+120)/65)*smooth((812-x+11*crust)/132)
    track = run*smooth((158-abs(y)+1.4*clumps)/17)
    pressed = impression*run
    bank = np.exp(-((abs(y)-155+3*crust)/15)**2)*run
    z = ((3*drift+1.6*crust+.93*clumps+.49*grit)*(1-.84*track)
         + (10+2*crust+2*clumps)*bank - 4*track - 12*pressed)
    dy, dx = np.gradient(z)
    slope = np.clip((.83*dx+.46*dy+.72)/np.sqrt(1+dx*dx+dy*dy), -.65, 1)
    light = (.735+.24*slope+.032*crust+.025*drift-.13*track-.16*pressed
             + .057*grains+.036*grit+.18*np.maximum(0, grains-1.6))
    # Broad cast shadow, tight contact and a narrow bank of displaced powder.
    shadow = np.exp(-((x-172)/346)**2-((y-81)/185)**2)
    contact = np.exp(-(x/169)**2-(y/162)**4)
    light *= (1-.55*shadow)*(1-.94*contact)
    radius = np.hypot((x-90)/815, y/680) + .038*drift+.019*crust+.009*clumps
    light *= 1 - .32*smooth((radius-.32)/.62)
    alpha = smooth((1-radius)/.64)*smooth((785-abs(x-96))/60)*smooth((715-abs(y))/60)
    light = np.clip(light, .03, 1)
    rgb = np.stack((light**1.23*.95, light**1.08*.99, light**.87), axis=-1)
    rgb[alpha == 0] = 0
    image = bpy.data.images.new("Powder • contact print", width=width, height=height, alpha=True)
    pixels = np.dstack((rgb**2.2, alpha)).astype(np.float32)
    image.pixels.foreach_set(pixels.ravel())
    image.filepath_raw = str(path)
    image.file_format = "PNG"
    image.save()
    image.pack()
    return image, z


def winter_stage(pitch, depth, radius, path, detail_dir):
    image, z = powder(pitch, depth, path)
    # Real relief for Cycles, baked colour and coverage for the web plane.
    h, w = z.shape
    step = 5
    rows, cols = range(0, h, step), range(0, w, step)
    verts = [((i-767.5)/1000, (j-719.5)/1000, (16+z[j,i]-radius)/1000)
             for j in rows for i in cols]
    n = len(cols)
    faces = [(a,a+1,a+n+1,a+n) for a in range(len(verts)-n) if (a+1) % n]
    mesh = bpy.data.meshes.new("Snow surface")
    mesh.from_pydata(verts, [], faces)
    uv = mesh.uv_layers.new()
    for loop in mesh.loops:
        j, i = divmod(loop.vertex_index, n)
        uv.data[loop.index].uv = ((i*step+.5)/w, (j*step+.5)/h)
    scene = bpy.context.scene
    scene.collection.objects.link(bpy.data.objects.new("Powder and tyre print", mesh))
    mat = bpy.data.materials.new("Snow • baked skylight")
    mesh.materials.append(mat)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    tex = nodes.new("ShaderNodeTexImage")
    tex.location = (-460, 120)
    tex.image = image
    links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = .12
    bsdf.inputs["Roughness"].default_value = .91

    normal_image = bpy.data.images.load(str(detail_dir / "snow_02_nor_gl_1k.png"), check_existing=True)
    normal_image.colorspace_settings.name = "Non-Color"
    normal_image.pack()
    normal_tex = nodes.new("ShaderNodeTexImage")
    normal_tex.image = normal_image
    normal_tex.extension = "REPEAT"
    normal_tex.location = (-680, -180)
    normal_node = nodes.new("ShaderNodeNormalMap")
    normal_node.inputs["Strength"].default_value = .22
    normal_node.location = (-210, -160)
    links.new(normal_tex.outputs["Color"], normal_node.inputs["Color"])
    links.new(normal_node.outputs["Normal"], bsdf.inputs["Normal"])

    rough_image = bpy.data.images.load(str(detail_dir / "snow_02_rough_1k.png"), check_existing=True)
    rough_image.colorspace_settings.name = "Non-Color"
    rough_image.pack()
    rough_tex = nodes.new("ShaderNodeTexImage")
    rough_tex.image = rough_image
    rough_tex.extension = "REPEAT"
    rough_tex.location = (-680, -400)
    links.new(rough_tex.outputs["Color"], bsdf.inputs["Roughness"])

    flakes = bpy.data.collections.new("Snowfall")
    scene.collection.children.link(flakes)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1)
    seed = bpy.context.object
    crystal = seed.data
    crystal.name = "Crystal"
    ice = bpy.data.materials.new("Ice")
    ice.use_nodes = True
    ice.node_tree.nodes.get("Principled BSDF").inputs["Emission Color"].default_value = (.32,.39,.5,1)
    ice.node_tree.nodes.get("Principled BSDF").inputs["Emission Strength"].default_value = 1
    crystal.materials.append(ice)
    rng = np.random.default_rng(123)
    for i in range(220):
        obj = bpy.data.objects.new("Flake", crystal)
        flakes.objects.link(obj)
        r, a = rng.uniform(.61, 1.24), rng.uniform(0,tau)
        size = rng.uniform(.001, .0045)
        obj.scale = (size, size*.71, size*.83)
        obj.rotation_euler = (a, r, a+r)
        start = 1-int(rng.uniform(0, 320))
        for t in (0, 80, 160, 240, 320):
            obj.location = (r*cos(a)+.045*sin(t*tau/320), r*sin(a), 1.24-1.81*t/320)
            obj.keyframe_insert(data_path="location", frame=start+t)
        for curve in obj.animation_data.action.layers[0].strips[0].channelbags[0].fcurves:
            curve.modifiers.new("CYCLES")
            for key in curve.keyframe_points:
                key.interpolation = 'LINEAR'
    bpy.data.objects.remove(seed, do_unlink=True)
    scene.frame_set(1)
