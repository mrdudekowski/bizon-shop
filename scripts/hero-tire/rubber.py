"""Generate one seamless data texture, also packed into the Cycles scene."""
import bpy
import numpy as np


def compound_map(path):
    size = 512
    rng = np.random.default_rng(120020)
    y, x = np.indices((size, size), dtype=np.float32) / size

    def noise(cols, rows):
        lattice = rng.standard_normal((rows, cols))
        u, v = x * cols, y * rows
        i, j = u.astype(int), v.astype(int)
        u, v = u-i, v-j
        u *= u * (3 - 2*u)
        v *= v * (3 - 2*v)
        i1, j1 = (i+1) % cols, (j+1) % rows
        return ((1-v) * ((1-u)*lattice[j, i] + u*lattice[j, i1])
                + v * ((1-u)*lattice[j1, i] + u*lattice[j1, i1]))

    fine = noise(512, 512)
    pores = np.maximum(0, noise(224, 224) - 1.12)
    stipple = noise(192, 192)
    flow = noise(80, 8) * noise(5, 6)
    patches = noise(7, 7) + .43*noise(38, 38)
    coarse = .65*noise(49, 56) + .48*noise(89, 106)
    pits = np.maximum(0, noise(74, 73) - 1.04)
    # Red is height, green modulates roughness. The blue channel stays
    # empty for lossless PNG compression. All octaves wrap independently.
    grain = np.clip(.85 + .17*patches, .45, 1.2)
    height = .54 + grain*(.064*fine + .11*stipple - .24*pores) + .025*flow + .075*coarse - .19*pits
    rough = .91 + .038*patches + .021*flow + .036*stipple + .039*coarse + .065*pits
    rough = np.round(rough*63)/63
    pixels = np.stack((height, rough, np.zeros_like(x), np.ones_like(x)), axis=-1)
    image = bpy.data.images.new("Vulcanised rubber", width=size, height=size, alpha=False)
    image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(np.clip(pixels, 0, 1).astype("float32").ravel())
    image.filepath_raw = str(path)
    image.file_format = "PNG"
    image.save()
    image.pack()
    return image


def add_surface(mat, texture, bump_strength):
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes.get("Principled BSDF")
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = texture
    split = nodes.new("ShaderNodeSeparateColor")
    links.new(tex.outputs["Color"], split.inputs[0])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = .00022
    links.new(split.outputs["Red"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    roughness = nodes.new("ShaderNodeMath")
    roughness.operation = 'MULTIPLY'
    roughness.inputs[1].default_value = shader.inputs["Roughness"].default_value
    links.new(split.outputs["Green"], roughness.inputs[0])
    links.new(roughness.outputs[0], shader.inputs["Roughness"])
    tex.location, split.location = (-820, 180), (-480, 180)
    bump.location, roughness.location = (-240, -170), (-240, 160)
