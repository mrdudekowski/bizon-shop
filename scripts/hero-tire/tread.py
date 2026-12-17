"""Parametric five-row tread, one shared arc in unrolled millimetres."""
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt


def offset(points, distance, closed=True):
    """Mitred parallel line. Positive distance offsets to the left."""
    points = [Vector(v) for v in points]
    result = []
    for i, p in enumerate(points):
        before = (p - points[i-1]).normalized()
        after = (points[(i+1) % len(points)] - p).normalized()
        if not closed and i == 0:
            before = after
        if not closed and i == len(points)-1:
            after = before
        tangent = (before + after) / max(.45, 1 + before.dot(after))
        result.append(p + distance * Vector((-tangent.y, tangent.x)))
    return result


def outline(points):
    ring = [Vector(p) for p in points]
    area = sum(p.cross(ring[(i+1) % len(ring)]) for i, p in enumerate(ring))
    return ring if area > 0 else ring[::-1]


def slot(path, width):
    return outline(offset(path, width/2, False) + offset(path, -width/2, False)[::-1])


def drive_pitch(pitch, depth):
    vertices, faces = [], []

    def strip(first, z1, second, z2):
        i = len(vertices)
        n = len(first)
        vertices.extend((*p, z1) for p in first)
        vertices.extend((*p, z2) for p in second)
        for k in range(n):
            a, b = i+k, i+(k+1) % n
            faces.append((a, b, b+n, a+n))

    def lid(rings, height, samples=()):
        # CDT preserves every recess, including a blind-ended cut inside a lug.
        xy, polygons = [], []
        for ring in rings:
            polygons.append(list(range(len(xy), len(xy)+len(ring))))
            xy.extend(ring)
        xy.extend(Vector(p) for p in samples)
        points, _, triangles, _, _, owners = delaunay_2d_cdt(xy, [], polygons, 1, .00001)
        assert len(points) == len(xy), "Pitch outline intersects a sipe"
        start = len(vertices)
        vertices.extend((*p, height) for p in points)
        faces.extend(tuple(start+i for i in tri) for tri, owner in zip(triangles, owners)
                     if list(owner) == [0])

    def lug(border, cuts, samples):
        edge = outline(border)
        foot = offset(edge, -1.05)
        top = offset(edge, 1.05)
        # Sloped draft, a round-over and a second fine break on the top edge.
        shoulder = offset(edge, .38)
        strip(foot, -depth-.9, edge, -1.45)
        strip(edge, -1.45, shoulder, -.49)
        strip(shoulder, -.49, top, 0)
        lid([foot], -depth-.9)
        rings = [top]
        for path, width, drop in cuts:
            inner = slot(path, width)
            mouth = offset(inner, -.32)
            rings.append(mouth)
            strip(mouth, 0, inner, -.45)
            strip(inner, -.45, inner, -drop)
            lid([inner], -drop)
        lid(rings, 0, samples)

    # Central interlocking keys. The thin lightning cut terminates on the face.
    h = pitch/2
    flank = [(18, -h+1.5), (21, -h+2.5), (34, -18), (34, -9),
             (24, -9), (24, 19), (20, h-2.5), (18, h-1.5)]
    lug(flank + [(-x, -y) for x, y in flank],
        [([(-2, -17), (-4, -2), (4, 2), (2, 17)], 1.65, 7)],
        [(0, -24), (0, 24), (-13, -3), (14, 4)])

    # Both neighbouring ribs follow the step of the centre lug with phase
    # shifted lateral channels. Their two short slots face opposite edges.
    for sign in (-1, 1):
        def side(point):
            x, y = point
            return (sign*x, sign*y)

        def shaped(border, cuts, samples):
            lug(list(map(side, border)),
                [(list(map(side, curve)), width, drop) for curve, width, drop in cuts],
                list(map(side, samples)))

        shaped([(30, -2), (43, -2), (58, 7), (75, 7), (82, 11),
                (82, 63), (65, 63), (52, 56), (40, 56), (26, 36), (30, 20)],
               [([(47, 5), (50, 16), (58, 25)], 1.26, 6),
                ([(48, 52), (53, 42), (60, 36)], 1.24, 6),
                ([(74, 11), (74, 59)], 1.8, 3.5)],
               [(39, 20), (43, 35), (65, 23), (65, 47)])
        shaped([(86, 11), (96, 11), (111, 4), (132, 11), (141, 11),
                (144, 14), (144, 67), (140, 70), (131, 70), (111, 62),
                (96, 68), (86, 65)],
               [([(89, 39), (110, 30), (129, 37), (140, 37)], 1.8, 8)],
               [(100, 19), (114, 19), (127, 24), (137, 23),
                (99, 54), (114, 51), (127, 56), (137, 54)])
    return vertices, faces
