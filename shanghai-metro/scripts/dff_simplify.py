"""Blender 后台：把 dff_decode.py 导出的逐部件 OBJ 做合并减面（Decimate COLLAPSE），输出紧凑 JSON。
用法：blender -b -P dff_simplify.py -- <in_dir> <out.json> <budget_total_tris>
每个 OBJ 的三角预算 = 总预算 × (该部件三角数 / 全部三角数)，下限 24 三角；贴图坐标与法线保留。
"""
import bpy, sys, os, json, math
argv = sys.argv[sys.argv.index('--') + 1:]
in_dir, out_json, budget = argv[0], argv[1], int(argv[2])
objs = sorted(f for f in os.listdir(in_dir) if f.lower().endswith('.obj'))
counts = {}
for f in objs:
    n = 0
    with open(os.path.join(in_dir, f)) as fh:
        for line in fh:
            if line.startswith('f '): n += 1
    counts[f] = n
total = sum(counts.values()) or 1
out = {}
for f in objs:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.wm.obj_import(filepath=os.path.join(in_dir, f), forward_axis='Y', up_axis='Z')
    obj = bpy.context.selected_objects[0] if bpy.context.selected_objects else bpy.context.scene.objects[0]
    before = len(obj.data.polygons)
    target = max(24, int(round(budget * counts[f] / total)))
    ratio = min(1.0, target / max(1, before))
    if ratio < 0.999:
        mod = obj.modifiers.new('dec', 'DECIMATE')
        mod.decimate_type = 'COLLAPSE'
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier='dec')
    me = obj.data
    me.calc_loop_triangles()
    # 按材质分组输出（每个 OBJ 只有一个材质，但 OBJ 导入后仍保留 uv/法线）
    pos = []; nrm = []; uv = []; idx = []
    vmap = {}
    for tri in me.loop_triangles:
        tri_idx = []
        for li in tri.loops:
            vi = me.loops[li].vertex_index
            key = vi
            if key not in vmap:
                v = me.vertices[vi].co
                n = me.loops[li].normal
                u = me.uv_layers.active.data[li].uv if me.uv_layers.active else (0, 0)
                vmap[key] = len(pos) // 3
                pos += [round(v.x, 4), round(v.y, 4), round(v.z, 4)]
                nrm += [round(n.x, 4), round(n.y, 4), round(n.z, 4)]
                uv += [round(u[0], 4), round(u[1], 4)]
            tri_idx.append(vmap[key])
        idx += tri_idx
    out[f[:-4]] = {'pos': pos, 'nrm': nrm, 'uv': uv, 'idx': idx, 'before': before, 'after': len(me.loop_triangles)}
json.dump(out, open(out_json, 'w'))
print('SIMPLIFY_DONE', json.dumps({k: (v['before'], v['after']) for k, v in out.items()}))
