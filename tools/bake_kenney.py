"""Bake the selected Kenney OBJ assets into the game's transparent sprite atlas.

Run from any directory with Python, NumPy and Pillow installed.
"""

from io import BytesIO
import json
import math
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from PIL import Image

import procedural_models


ROOT = Path(__file__).resolve().parents[1]
ARCHIVES = ROOT / 'dist' / 'objects'
OUTPUT = ROOT / 'dist' / 'assets'
# Dimensions are in game world units, followed by the number of headings to bake.
ASSETS = {
    'sedan': ('car-kit', 'sedan', (36, 17, 15), 24),
    'taxi': ('car-kit', 'taxi', (36, 17, 16), 24),
    'van': ('car-kit', 'van', (36, 17, 17), 24),
    'delivery': ('car-kit', 'delivery', (36, 17, 19), 24),
    'box': ('car-kit', 'box', (15, 14, 13), 1),
    'office': ('commercial', 'building-b', (69, 57, 75), 1),
    'shops': ('commercial', 'building-d', (62, 37, 46), 1),
    'tower': ('commercial', 'building-skyscraper-b', (94, 60, 123), 1),
    'hall': ('procedural', 'mall', (182, 140, 89), 1),
    'workshop': ('industrial', 'building-h', (69, 57, 37), 1),
    'factory': ('industrial', 'building-a', (94, 60, 48), 1),
    'depot': ('industrial', 'building-c', (172, 126, 65), 1),
    'container-a': ('industrial', 'shipping-container-a', (56, 19, 16), 1),
    'container-b': ('industrial', 'shipping-container-b', (49, 17, 13), 1),
    'cone': ('roads', 'construction-cone', (9, 9, 11), 1),
    'dumpster': ('roads', 'dumpster', (12, 12, 12), 1),
    'stop-sign': ('roads', 'road-sign-stop', (12, 12, 26), 1),
    'house-a': ('suburban', 'building-type-a', (69, 57, 45), 1),
    'house-c': ('suburban', 'building-type-c', (94, 60, 53), 1),
    'house-j': ('suburban', 'building-type-j', (62, 37, 39), 1),
    'tree-small': ('suburban', 'tree-small', (25, 25, 38), 1),
    'tree-large': ('suburban', 'tree-large', (25, 25, 48), 1),
    'streetlight': ('roads', 'light-square', (8, 8, 32), 1),
    'crossing-sign': ('roads', 'road-sign-warning', (12, 12, 24), 1),
    'engine': ('train-kit', 'train-diesel-a', (66, 22, 25), 2),
    'wagon': ('train-kit', 'train-carriage-container-blue', (62, 22, 23), 2),
    'wagon-red': ('train-kit', 'train-carriage-container-red', (62, 22, 23), 2),
    'wagon-tank': ('train-kit', 'train-carriage-tank', (60, 21, 22), 2),
    'wagon-coal': ('train-kit', 'train-carriage-coal', (60, 22, 18), 2),
    'wagon-lumber': ('train-kit', 'train-carriage-lumber', (60, 22, 20), 2),
    'metro-a': ('train-kit', 'train-electric-city-a', (66, 21, 26), 2),
    'metro-b': ('train-kit', 'train-electric-city-b', (62, 21, 26), 2),
    'metro-c': ('train-kit', 'train-electric-city-c', (66, 21, 26), 2),
    'service-truck': ('car-kit', 'truck', (38, 17, 19), 2),
    # Built by procedural_models.py: the Kenney packs have no watercraft or aircraft.
    'speedboat': ('procedural', 'speedboat', (30, 11, 9), 4),
    'sailboat': ('procedural', 'sailboat', (30, 10, 36), 4),
    'tugboat': ('procedural', 'tugboat', (32, 13, 20), 4),
    'cargo-ship': ('procedural', 'cargo-ship', (100, 25, 34), 4),
    'airliner': ('procedural', 'airliner', (93, 92, 30), 8),
    'small-plane': ('procedural', 'small-plane', (35, 40, 15), 8),
    'control-tower': ('procedural', 'control-tower', (35, 35, 110), 1),
    'hangar': ('procedural', 'hangar', (120, 82, 40), 1),
    'terminal': ('procedural', 'terminal', (236, 84, 38), 1),
}
PITCH = math.pi * .26
YAW = math.pi / 8
SIN_PITCH = math.sin(PITCH)
COS_PITCH = math.cos(PITCH)
SIN_YAW = math.sin(YAW)
COS_YAW = math.cos(YAW)
SPRITE_SCALE = 2.2
LIGHT = np.array([-.48, .42, .77])
VIEW = np.array([SIN_YAW * COS_PITCH, COS_YAW * COS_PITCH, SIN_PITCH])
TINT = np.array([1.00, .97, 1.04])


def load_obj(pack, model):
    archive = next(path for path in sorted(ARCHIVES.glob('kenney_*.zip')) if pack in path.name)
    folder = 'Models/OBJ format/'
    with ZipFile(archive) as source:
        obj = source.read(folder + model + '.obj').decode()
        palette = source.read(folder + 'Textures/colormap.png')
    texture = np.asarray(Image.open(BytesIO(palette)).convert('RGB'))
    vertices, uvs, triangles = [], [], []
    for line in obj.splitlines():
        fields = line.split()
        if not fields:
            continue
        if fields[0] == 'v':
            vertices.append([float(value) for value in fields[1:4]])
        elif fields[0] == 'vt':
            uvs.append([float(value) for value in fields[1:3]])
        elif fields[0] == 'f':
            indexes = [tuple(int(value) - 1 for value in field.split('/')[:2]) for field in fields[1:]]
            for index in range(1, len(indexes) - 1):
                triangles.append([indexes[0], indexes[index], indexes[index + 1]])
    return np.array(vertices), np.array(uvs), np.array(triangles), texture


def fit_procedural(vertices, dimensions):
    low, high = vertices.min(axis=0), vertices.max(axis=0)
    model = vertices - [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, low[2]]
    return model * (np.array(dimensions) / (high - low))


def orient(vertices, dimensions, lengthwise):
    # Convert OBJ's Y-up axes to the game plane, keeping the model on the ground.
    model = vertices[:, [2, 0, 1]].copy() if lengthwise else vertices[:, [0, 2, 1]].copy()
    if not lengthwise:
        model[:, 0] *= -1
    low, high = model.min(axis=0), model.max(axis=0)
    model -= [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, low[2]]
    return model * (np.array(dimensions) / (high - low))


def render_sprite(vertices, uvs, triangles, texture, angle):
    c, s = math.cos(angle), math.sin(angle)
    model = vertices @ np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]])
    across = model[:, 0] * COS_YAW - model[:, 1] * SIN_YAW
    forward = model[:, 0] * SIN_YAW + model[:, 1] * COS_YAW
    projected = np.column_stack((across, forward * SIN_PITCH - model[:, 2] * COS_PITCH)) * SPRITE_SCALE
    origin = np.floor(projected.min(axis=0)).astype(int) - 1
    dimensions = np.ceil(projected.max(axis=0)).astype(int) - origin + 2
    projected -= origin
    width, height = dimensions
    depth = model @ VIEW
    output = np.zeros((height, width, 4), dtype=np.uint8)
    depth_buffer = np.full((height, width), -np.inf)

    indexes = triangles[:, :, 0]
    faces = model[indexes]
    normals = np.cross(faces[:, 1] - faces[:, 0], faces[:, 2] - faces[:, 0])
    lengths = np.linalg.norm(normals, axis=1)
    visible = np.flatnonzero((lengths > 1e-9) & (normals @ VIEW > 0))
    texture_height, texture_width = texture.shape[:2]

    for face in visible:
        points = projected[indexes[face]]
        first, second, third = points
        dx, dy = second - first
        ex, ey = third - first
        determinant = dx * ey - dy * ex
        if abs(determinant) < 1e-9:
            continue
        left, top = np.floor(points.min(axis=0)).astype(int)
        right, bottom = np.ceil(points.max(axis=0)).astype(int)
        rows, columns = np.ogrid[top:bottom, left:right]
        x = columns + .5 - first[0]
        y = rows + .5 - first[1]
        b = (x * ey - y * ex) / determinant
        c = (dx * y - dy * x) / determinant
        a = 1 - b - c
        z = depth[indexes[face]]
        distances = a * z[0] + b * z[1] + c * z[2]
        depth_slice = depth_buffer[top:bottom, left:right]
        mask = (a >= -1e-8) & (b >= -1e-8) & (c >= -1e-8) & (distances > depth_slice)
        if not mask.any():
            continue
        uv = np.column_stack((a[mask], b[mask], c[mask])) @ uvs[triangles[face, :, 1]]
        u = (uv[:, 0] * texture_width).astype(int).clip(0, texture_width - 1)
        v = ((1 - uv[:, 1]) * texture_height).astype(int).clip(0, texture_height - 1)
        brightness = .65 + .35 * max(0, normals[face] @ LIGHT / lengths[face])
        rgba = output[top:bottom, left:right]
        rgba[mask, :3] = (texture[v, u] * brightness * TINT).clip(0, 255).astype(np.uint8)
        rgba[mask, 3] = 255
        depth_slice[mask] = distances[mask]

    # Downsample lightly to antialias geometry before the browser scales it.
    image = Image.fromarray(output)
    box = image.getbbox()
    if box is None:
        raise ValueError('Model produced an empty sprite')
    image = image.crop(box)
    offset = (origin + box[:2]) / SPRITE_SCALE
    size = np.array(image.size) / SPRITE_SCALE
    image = image.resize(tuple(np.maximum(1, np.round(np.array(image.size) * .77)).astype(int)), Image.Resampling.LANCZOS)
    return image, [round(float(value), 2) for value in [*offset, *size]]


def bake():
    frames = []
    metadata = {}
    for name, (pack, model, dimensions, count) in ASSETS.items():
        if pack == 'procedural':
            vertices, uvs, triangles, texture = procedural_models.load(model)
            vertices = fit_procedural(vertices, dimensions)
        else:
            vertices, uvs, triangles, texture = load_obj(pack, model)
            longitudinal = count > 1 or name.startswith('container-') or name in ('engine',) or name.startswith(('wagon', 'metro'))
            vertices = orient(vertices, dimensions, longitudinal)
        metadata[name] = {'size': dimensions, 'frames': [None] * count}
        for index in range(count):
            image, shape = render_sprite(vertices, uvs, triangles, texture, math.tau * index / count)
            frames.append((image, shape, name, index))

    width = 1536
    x, y, row_height = 2, 2, 0
    placement = []
    for image, shape, name, index in sorted(frames, key=lambda frame: frame[0].height, reverse=True):
        if x + image.width + 2 > width:
            x = 2
            y += row_height + 2
            row_height = 0
        placement.append((image, x, y))
        metadata[name]['frames'][index] = [x, y, image.width, image.height, *shape]
        row_height = max(row_height, image.height)
        x += image.width + 2
    atlas = Image.new('RGBA', (width, y + row_height + 2))
    for image, x, y in placement:
        atlas.paste(image, (x, y))
    OUTPUT.mkdir(parents=True, exist_ok=True)
    atlas.save(OUTPUT / 'kenney.webp', lossless=True, method=6)
    (OUTPUT / 'kenney-frames.js').write_text(
        '// Generated by tools/bake_kenney.py.\nconst kenneyProjection = '
        + json.dumps({'pitch': PITCH, 'yaw': YAW}, separators=(',', ':')) + ';\nconst kenneyFrames = '
        + json.dumps(metadata, separators=(',', ':')) + ';\n', encoding='utf-8')
    print(f'{len(ASSETS)} models, {len(frames)} frames, {atlas.width}×{atlas.height} atlas')


if __name__ == '__main__':
    bake()
