import bpy
import hashlib
import json
import math
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'assets' / 'station-kit'
OUTPUT.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.context.preferences.filepaths.save_version = 0


def box(name, dimensions, location, bevel=0.02, segments=1):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0 and segments > 0:
        modifier = obj.modifiers.new('Manufactured edge', 'BEVEL')
        modifier.width = bevel
        modifier.segments = segments
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    return obj


def combine(name, objects):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = name
    bpy.context.scene.cursor.location = (0, 0, 0)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    return obj


# 1. Core 4 underground station-kit meshes (total kept well within 2200-tri budget; column Y stays [-0.5, 0.5])
column = box('column', (0.74, 0.74, 1.0), (0, 0, 0), 0.065, segments=2)

seats = []
frames = []
for seat_index in range(4):
    seat_x = (seat_index - 1.5) * 0.56
    seats.append(box('seat', (0.52, 0.48, 0.065), (seat_x, 0, 0.47), 0.022, segments=1))
    back = box('back', (0.52, 0.065, 0.37), (seat_x, 0.215, 0.67), 0.022, segments=1)
    back.rotation_euler.x = math.radians(-8)
    seats.append(back)
for leg_x in (-0.81, 0.81):
    frames.append(box('leg', (0.07, 0.10, 0.39), (leg_x, 0.02, 0.23), 0.015, segments=1))
    frames.append(box('foot', (0.18, 0.52, 0.055), (leg_x, 0.02, 0.0275), 0.018, segments=1))
frames.append(box('beam', (2.18, 0.08, 0.09), (0, 0.02, 0.395), 0.014, segments=1))
for arm_x in (-1.12, 1.12):
    frames.append(box('arm', (0.045, 0.43, 0.045), (arm_x, 0.01, 0.70), 0.010, segments=1))
    frames.append(box('arm_support', (0.045, 0.045, 0.23), (arm_x, 0.17, 0.57), 0.010, segments=1))
bench_seats = combine('bench_seats', seats)
bench_frame = combine('bench_frame', frames)
baffle = box('ceiling_baffle', (0.055, 2.8, 0.20), (0, 0, 0), 0.012, segments=1)

# 2. Architectural upgrade kit meshes: flared column capital, vaulted truss rib, PSD light pod, beveled platform curb
cap_parts = [
    box('cap_neck', (0.96, 0.96, 0.14), (0, 0, -0.10), 0.025, segments=1),
    box('cap_flare', (1.36, 1.36, 0.18), (0, 0, 0.06), 0.035, segments=1),
]
column_cap = combine('column_cap', cap_parts)

rib_segs = []
for idx in range(5):
    t = (idx - 2) / 2.5
    ang = t * 0.52
    rx = math.sin(ang) * 0.44
    rz = (math.cos(ang) - 1.0) * 0.35 + 0.12
    seg = box(f'rib_{idx}', (0.22, 0.24, 0.14), (rx, 0, rz), 0.015, segments=1)
    seg.rotation_euler.y = -ang
    rib_segs.append(seg)
arch_canopy_rib = combine('arch_canopy_rib', rib_segs)

psd_beacon = box('psd_beacon', (0.14, 0.54, 0.11), (0, 0, 0), 0.02, segments=1)
plat_curb = box('plat_curb', (0.36, 2.0, 0.08), (0, 0, 0), 0.015, segments=1)

# 3. Phase 6.1 architectural kit meshes (all <=1600 tris/mesh; Y_UP mapped from Blender (x, z, -y))
psd_post_parts = [
    box('psd_post_base', (0.18, 0.18, 0.12), (0, 0, 0.06), 0.02, segments=1),
    box('psd_post_col', (0.12, 0.10, 1.38), (0, 0, 0.75), 0.018, segments=1),
    box('psd_post_cap', (0.16, 0.16, 0.08), (0, 0, 1.46), 0.015, segments=1),
]
psd_half_post = combine('psd_half_post', psd_post_parts)

cat_parts = [
    box('cat_web', (0.04, 2.4, 0.12), (0, 0, 0), 0.008, segments=1),
    box('cat_flange', (0.14, 2.4, 0.03), (0, 0, 0.07), 0.006, segments=1),
    box('cat_wire', (0.025, 2.4, 0.025), (0, 0, -0.07), 0.005, segments=1),
]
rigid_catenary = combine('rigid_catenary', cat_parts)

gantry_parts = [
    box('gantry_mast', (0.16, 0.16, 3.6), (0, 0, 1.8), 0.02, segments=1),
    box('gantry_boom', (2.3, 0.10, 0.12), (1.05, 0, 3.45), 0.015, segments=1),
    box('gantry_brace', (1.2, 0.08, 0.08), (0.62, 0, 3.05), 0.012, segments=1),
]
gantry_arm = combine('gantry_arm', gantry_parts)

tvm_parts = [
    box('tvm_body', (0.76, 0.44, 1.72), (0, 0, 0.86), 0.025, segments=1),
    box('tvm_hood', (0.80, 0.52, 0.12), (0, 0.04, 1.68), 0.02, segments=1),
]
tvm_kiosk = combine('tvm_kiosk', tvm_parts)

objects = [
    column, bench_seats, bench_frame, baffle, column_cap, arch_canopy_rib,
    psd_beacon, plat_curb, psd_half_post, rigid_catenary, gantry_arm, tvm_kiosk,
]
palette = [
    (0.68, 0.70, 0.67, 1),
    (0.42, 0.48, 0.50, 1),
    (0.19, 0.24, 0.28, 1),
    (0.28, 0.31, 0.33, 1),
    (0.75, 0.78, 0.80, 1),
    (0.24, 0.28, 0.31, 1),
    (0.14, 0.18, 0.21, 1),
    (0.55, 0.58, 0.60, 1),
    (0.32, 0.36, 0.40, 1),
    (0.62, 0.54, 0.34, 1),
    (0.46, 0.50, 0.54, 1),
    (0.22, 0.27, 0.32, 1),
]
data = {'schema': 1, 'units': 'metres', 'axis': 'Y_UP', 'meshes': {}}
for obj, color in zip(objects, palette):
    material = bpy.data.materials.new(obj.name)
    material.diffuse_color = color
    obj.data.materials.append(material)
    mesh = obj.data
    mesh.calc_loop_triangles()
    positions = []
    normals = []
    for triangle in mesh.loop_triangles:
        for vertex_index in triangle.vertices:
            vertex = obj.matrix_world @ mesh.vertices[vertex_index].co
            positions.extend(round(value, 6) for value in (vertex.x, vertex.z, -vertex.y))
            normal = triangle.normal
            normals.extend(round(value, 6) for value in (normal.x, normal.z, -normal.y))
    data['meshes'][obj.name] = {'positions': positions, 'normals': normals, 'triangles': len(mesh.loop_triangles)}

bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT / 'station-kit.blend'))
bpy.ops.export_scene.gltf(filepath=str(OUTPUT / 'station-kit.glb'), export_format='GLB', export_yup=True)
(OUTPUT / 'station-kit.json').write_text(json.dumps(data, separators=(',', ':')), encoding='utf-8')
files = ['station-kit.blend', 'station-kit.glb', 'station-kit.json']
manifest = {
    'schema': 1,
    'blender': bpy.app.version_string,
    'generator': 'scripts/build-station-kit.py',
    'sha256': {name: hashlib.sha256((OUTPUT / name).read_bytes()).hexdigest() for name in files},
    'generatorSha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
    'triangles': {name: mesh['triangles'] for name, mesh in data['meshes'].items()},
}
(OUTPUT / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
print('STATION_KIT ' + json.dumps(manifest['triangles']))
