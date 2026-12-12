"""Low-poly boats, ships, airplanes and airport buildings for the sprite atlas.

The Kenney packs have no watercraft or aircraft, so these meshes are built from
simple convex pieces. Axes match the game: x points forward (heading 0), y is
lateral and z is up. bake_kenney.py scales each mesh to its listed size.
"""

import math

import numpy as np

PALETTE = {
    'white': (238, 240, 244), 'offwhite': (214, 216, 220), 'grey': (152, 158, 168),
    'dark': (62, 66, 74), 'black': (34, 36, 40), 'glass': (84, 134, 186),
    'red': (204, 66, 60), 'blue': (50, 98, 176), 'navy': (36, 50, 88), 'orange': (236, 142, 58),
    'wood': (156, 110, 72), 'deck': (182, 156, 116), 'yellow': (238, 198, 62), 'green': (72, 146, 92),
    'teal': (58, 152, 152), 'concrete': (192, 188, 178), 'steel': (118, 134, 150),
}
NAMES = list(PALETTE)


class Mesh:
    def __init__(self):
        self.vertices = []
        self.triangles = []

    def solid(self, faces, color):
        """Add a convex solid given as polygons; faces are wound outward automatically."""
        points = np.array([point for face in faces for point in face], dtype=float)
        center = points.mean(axis=0)
        uv = NAMES.index(color)
        for face in faces:
            face = [np.array(point, dtype=float) for point in face]
            normal = np.zeros(3)
            for index in range(1, len(face) - 1):
                normal += np.cross(face[index] - face[0], face[index + 1] - face[0])
            if np.linalg.norm(normal) < 1e-9:
                continue
            if normal @ (np.mean(face, axis=0) - center) < 0:
                face = face[::-1]
            base = len(self.vertices)
            self.vertices.extend(face)
            for index in range(1, len(face) - 1):
                self.triangles.append([[base, uv], [base + index, uv], [base + index + 1, uv]])

    def loft(self, sections, color, caps=True):
        """Join same-sized convex cross sections into convex segments."""
        for first, second in zip(sections, sections[1:]):
            count = len(first)
            faces = [[first[i], first[(i + 1) % count], second[(i + 1) % count], second[i]] for i in range(count)]
            if caps:
                faces += [first, second]
            self.solid(faces, color)

    def box(self, x0, x1, y0, y1, z0, z1, color):
        self.loft([[(x0, y0, z0), (x0, y1, z0), (x0, y1, z1), (x0, y0, z1)],
                   [(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)]], color)

    def build(self):
        texture = np.array([[PALETTE[name] for name in NAMES for _ in range(4)]] * 4, dtype=np.uint8)
        uvs = np.array([[(index * 4 + 2) / (len(NAMES) * 4), .5] for index in range(len(NAMES))])
        return np.array(self.vertices), uvs, np.array(self.triangles), texture


def ring(x, radius_y, radius_z, center_z, sides=8, y=0):
    return [(x, y + radius_y * math.cos(math.tau * (i + .5) / sides),
             center_z + radius_z * math.sin(math.tau * (i + .5) / sides)) for i in range(sides)]


def disc(x, y, radius, z, sides=8):
    """A horizontal polygon, for upright cylinders and cones."""
    return [(x + radius * math.cos(math.tau * (i + .5) / sides), y + radius * math.sin(math.tau * (i + .5) / sides), z)
            for i in range(sides)]


def hull(mesh, length, beam, depth, color, deck_color, bow=.3):
    half = length / 2
    sections = [
        [(-half, -beam * .44, depth * .25), (-half, beam * .44, depth * .25), (-half, beam * .46, depth), (-half, -beam * .46, depth)],
        [(half * (1 - bow * 2), -beam * .5, 0), (half * (1 - bow * 2), beam * .5, 0),
         (half * (1 - bow * 2), beam * .5, depth), (half * (1 - bow * 2), -beam * .5, depth)],
        [(half, -beam * .05, depth * .55), (half, beam * .05, depth * .55), (half, beam * .06, depth * 1.08), (half, -beam * .06, depth * 1.08)],
    ]
    mesh.loft(sections, color)
    deck = [[(x, y * .92, z + .05) for x, y, z in section[2:]] for section in sections]
    mesh.solid([[deck[0][0], deck[0][1], deck[1][0], deck[1][1]]], deck_color)
    mesh.solid([[deck[1][0], deck[1][1], deck[2][0], deck[2][1]]], deck_color)


def speedboat():
    mesh = Mesh()
    hull(mesh, 30, 11, 5, 'white', 'deck')
    mesh.box(-14, 12, -5.6, 5.6, 1.2, 2.2, 'red')
    mesh.loft([[(1, -4, 5), (1, 4, 5), (1, 4, 6), (1, -4, 6)], [(4, -4, 5), (4, 4, 5), (3, 4, 8), (3, -4, 8)]], 'glass')
    mesh.box(-8, -2, -3.5, 3.5, 5, 6.6, 'offwhite')
    mesh.box(-15.6, -14.4, -1, 1, 1, 5.5, 'dark')
    return mesh


def sailboat():
    mesh = Mesh()
    hull(mesh, 30, 10, 4.5, 'white', 'wood')
    mesh.box(-12, -2, -3, 3, 4.5, 6.5, 'offwhite')
    mesh.box(1.5, 2.5, -.5, .5, 4.5, 36, 'grey')
    mesh.loft([[(1, -.3, 8), (1, -.3, 34), (-12, -.3, 8)], [(1, .3, 8), (1, .3, 34), (-12, .3, 8)]], 'white')
    mesh.loft([[(3, -.3, 31), (13, -.3, 7), (3, -.3, 7)], [(3, .3, 31), (13, .3, 7), (3, .3, 7)]], 'offwhite')
    return mesh


def tugboat():
    mesh = Mesh()
    hull(mesh, 32, 13, 5, 'red', 'dark', bow=.25)
    mesh.box(-16.5, 14, -6.7, 6.7, 3.5, 5, 'black')
    mesh.box(-6, 8, -4.5, 4.5, 5, 11, 'white')
    mesh.box(0, 7, -4, 4, 11, 16, 'white')
    mesh.box(6.9, 7.3, -3.5, 3.5, 12, 15, 'glass')
    mesh.box(-5, -1, -1.8, 1.8, 11, 20, 'orange')
    mesh.box(-5, -1, -1.8, 1.8, 18, 20, 'black')
    return mesh


def cargo_ship():
    mesh = Mesh()
    hull(mesh, 100, 24, 9, 'navy', 'red', bow=.18)
    mesh.box(-50.5, 40, -12.2, 12.2, 7, 9, 'red')
    colors = ['orange', 'blue', 'green', 'red', 'teal', 'yellow', 'grey']
    for column, x in enumerate(range(-26, 34, 12)):
        for row, y in enumerate((-10, -3.5, 3)):
            stack = 1 + (column + row) % 3
            for level in range(stack):
                mesh.box(x, x + 11, y, y + 6, 9 + level * 5, 13.8 + level * 5, colors[(column * 3 + row + level) % len(colors)])
    mesh.box(-46, -32, -11, 11, 9, 24, 'white')
    mesh.box(-40, -32, -12.5, 12.5, 24, 30, 'white')
    mesh.box(-32.2, -31.8, -11, 11, 25, 29, 'glass')
    mesh.box(-45, -40, -2.5, 2.5, 24, 34, 'red')
    mesh.box(-45, -40, -2.5, 2.5, 32, 34, 'black')
    return mesh


def fuselage(mesh, length, radius, center_z, color, tail_lift=.4):
    half = length / 2
    stations = [(-half, .25, radius * tail_lift), (-half * .62, 1, 0), (half * .78, 1, 0), (half * .93, .62, -radius * .12), (half, .18, -radius * .2)]
    mesh.loft([ring(x, radius * scale, radius * scale, center_z + lift) for x, scale, lift in stations], color)


def wing(mesh, root_y, tip_y, root, tip, z, thickness, color):
    """root/tip are (leading x, trailing x); tip is raised a little for dihedral."""
    lift = abs(tip_y - root_y) * .06
    mesh.loft([
        [(root[0], root_y, z), (root[1], root_y, z), (root[1], root_y, z + thickness), (root[0], root_y, z + thickness * 1.3)],
        [(tip[0], tip_y, z + lift), (tip[1], tip_y, z + lift), (tip[1], tip_y, z + lift + thickness * .5), (tip[0], tip_y, z + lift + thickness * .6)],
    ], color)


def airliner():
    mesh = Mesh()
    fuselage(mesh, 92, 5.5, 11, 'white')
    for side in (-1, 1):
        wing(mesh, side * 4, side * 45, (10, -12), (-12, -20), 8.5, 1.6, 'offwhite')
        wing(mesh, side * 2, side * 16, (-36, -45), (-43, -47), 14, .8, 'offwhite')
        mesh.loft([ring(x, 3, 3, 7, y=side * 15) for x in (-2, 12)], 'grey')
        mesh.loft([ring(x, 2.6, 2.6, 7, y=side * 15) for x in (11.9, 12.4)], 'dark')
    mesh.loft([[(-34, -.6, 15), (-46, -.6, 15), (-46, .6, 15), (-34, .6, 15)],
               [(-42, -.4, 30), (-47, -.4, 30), (-47, .4, 30), (-42, .4, 30)]], 'blue')
    mesh.box(-30, 36, -5.62, 5.62, 12.5, 13.6, 'glass')
    mesh.box(-30, 36, -5.6, 5.6, 8.4, 9.8, 'blue')
    mesh.box(38, 42, -3.4, 3.4, 12.6, 14.4, 'dark')
    return mesh


def small_plane():
    mesh = Mesh()
    fuselage(mesh, 34, 2.8, 6, 'white', tail_lift=.6)
    for side in (-1, 1):
        wing(mesh, side * 1, side * 20, (8, 2), (7, 3), 9, .9, 'red')
        wing(mesh, side * 1, side * 7, (-12, -16), (-14, -17), 7.5, .5, 'red')
    mesh.loft([[(-10, -.4, 8), (-17, -.4, 8), (-17, .4, 8), (-10, .4, 8)],
               [(-14, -.3, 15), (-17.5, -.3, 15), (-17.5, .3, 15), (-14, .3, 15)]], 'red')
    mesh.box(4, 9, -2.9, 2.9, 6.8, 8.6, 'glass')
    mesh.box(17, 17.6, -.6, .6, 1, 11, 'dark')
    mesh.box(17, 17.6, -5, 5, 5.4, 6.6, 'dark')
    mesh.box(4, 6, -4, 4, 0, 3, 'dark')
    return mesh


def control_tower():
    mesh = Mesh()
    mesh.box(-17, 17, -17, 17, 0, 12, 'concrete')
    mesh.box(-17.3, 17.3, -17.3, 17.3, 4, 8, 'glass')
    def cab(radius, z):
        return [(radius * math.cos(math.tau * (i + .5) / 8), radius * math.sin(math.tau * (i + .5) / 8), z) for i in range(8)]
    mesh.loft([cab(6, 12), cab(5, 78)], 'concrete')
    mesh.loft([cab(7, 78), cab(10, 82)], 'offwhite')
    mesh.loft([cab(10, 82), cab(12, 92)], 'glass')
    mesh.loft([cab(12.5, 92), cab(6, 96)], 'dark')
    mesh.box(-.6, .6, -.6, .6, 96, 110, 'red')
    return mesh


def hangar():
    mesh = Mesh()
    arch = [(-60, 0), (-60, 22), (-44, 34), (-18, 40), (18, 40), (44, 34), (60, 22), (60, 0)]
    mesh.loft([[(x, -40, z) for x, z in arch], [(x, 40, z) for x, z in arch]], 'steel')
    mesh.box(-48, 48, 40, 40.6, 0, 30, 'dark')
    mesh.box(-48, 48, 40.6, 41, 28, 30, 'yellow')
    for x in range(-40, 48, 16):
        mesh.box(x, x + .6, 40.6, 41, 0, 28, 'grey')
    return mesh


def terminal():
    mesh = Mesh()
    mesh.box(-115, 115, -28, 28, 0, 22, 'concrete')
    mesh.box(-115.4, 115.4, -28.4, 28.4, 5, 18, 'glass')
    for x in range(-110, 115, 12):
        mesh.box(x, x + 1, -28.8, 28.8, 5, 18, 'offwhite')
    mesh.box(-118, 118, -31, 31, 22, 25, 'white')
    mesh.box(-26, 26, -24, 24, 25, 36, 'glass')
    mesh.box(-28, 28, -26, 26, 36, 38, 'white')
    for x in (-80, -30, 30, 80):
        mesh.box(x - 3, x + 3, 28, 46, 9, 15, 'offwhite')
        mesh.box(x - 4, x + 4, 46, 52, 7, 16, 'grey')
    return mesh


def mall():
    """Downtown mall: a two-storey glass podium with an office tower, roof garden and skylight."""
    mesh = Mesh()
    # Podium with two glazed floors and mullions on every side.
    mesh.box(-91, 91, -66, 66, 0, 30, 'concrete')
    for z0, z1 in ((4, 13), (17, 27)):
        mesh.box(-91.4, 91.4, -66.4, 66.4, z0, z1, 'glass')
    for x in range(-88, 91, 9):
        mesh.box(x, x + .8, -66.8, 66.8, 4, 27, 'offwhite')
    for y in range(-63, 66, 9):
        mesh.box(-91.8, 91.8, y, y + .8, 4, 27, 'offwhite')
    mesh.box(-93, 93, -68, 68, 30, 32.5, 'grey')
    for x0, x1, y0, y1 in ((-93, 93, -68, -65.5), (-93, 93, 65.5, 68), (-93, -90.5, -68, 68), (90.5, 93, -68, 68)):
        mesh.box(x0, x1, y0, y1, 32.5, 34, 'white')
    # Entrance with canopy, doors and a sign band on the street side.
    mesh.box(-24, 24, 66, 66.6, 0, 11, 'dark')
    mesh.box(-26, 26, 62, 72, 11, 13, 'white')
    for x in (-24, 24):
        mesh.box(x - 1, x + 1, 69, 71, 0, 11, 'grey')
    mesh.box(-40, 40, 66.4, 67.2, 14, 16, 'teal')
    mesh.box(54, 80, 66.4, 67.2, 14, 16, 'red')
    # Office tower on the north-west corner.
    mesh.box(-84, -18, -62, 4, 32, 86, 'concrete')
    for z in range(35, 84, 6):
        mesh.box(-84.4, -17.6, -62.4, 4.4, z, z + 4.2, 'glass')
    for x in range(-81, -18, 7):
        mesh.box(x, x + .7, -62.8, 4.8, 35, 83, 'offwhite')
    mesh.box(-86, -16, -64, 6, 86, 88, 'white')
    mesh.box(-60, -40, -40, -20, 88, 89, 'dark')
    # Roof garden, pyramid skylight and rooftop plant.
    mesh.box(-10, 40, 22, 60, 32.5, 34, 'green')
    for x, y in ((-2, 30), (10, 50), (24, 32), (34, 52)):
        mesh.box(x - 1, x + 1, y - 1, y + 1, 34, 37, 'wood')
        mesh.loft([disc(x, y, 3.5, 37), disc(x, y, 5.5, 40), disc(x, y, 1.5, 47)], 'green')
    mesh.loft([[(48, -40, 32.5), (84, -40, 32.5), (84, 40, 32.5), (48, 40, 32.5)],
               [(60, -26, 44), (72, -26, 44), (72, 26, 44), (60, 26, 44)]], 'glass')
    for x, y in ((0, -50), (14, -50), (28, -50)):
        mesh.box(x, x + 10, y, y + 14, 32.5, 38, 'grey')
        mesh.box(x + 2, x + 8, y + 3, y + 11, 38, 39, 'dark')
    return mesh


MODELS = {
    'mall': mall,
    'speedboat': speedboat, 'sailboat': sailboat, 'tugboat': tugboat, 'cargo-ship': cargo_ship,
    'airliner': airliner, 'small-plane': small_plane, 'control-tower': control_tower,
    'hangar': hangar, 'terminal': terminal,
}


def load(name):
    return MODELS[name]().build()
