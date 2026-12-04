"""RenderWare (GTA SA) DFF/TXD 解码器：把 .dff/.txd 解成中间 JSON + PNG 贴图。
用法：python dff_decode.py <dff> <txd> <out.json> <tex_out_dir>
供 scripts/convert-l3.js 调用；不做坐标变换，只按 librw 的 GTA SA(0x1803FFFF) 布局逐字节读取。
"""
import struct, sys, os, json
from PIL import Image
import numpy as np

def chunks(b, o, end):
    out = []
    while o + 12 <= end:
        t, sz, ver = struct.unpack_from('<III', b, o); out.append((o, t, sz, ver)); o += 12 + sz
    return out

def read_txd(fn):
    b = open(fn, 'rb').read()
    end = 12 + struct.unpack_from('<I', b, 4)[0]
    texs = {}
    for o, t, sz, ver in chunks(b, 12, end):
        if t != 0x15: continue
        subs = chunks(b, o + 12, o + 12 + sz)
        st = [s for s in subs if s[1] == 0x01][0]
        q = st[0] + 12 + 8
        name = b[q:q + 32].split(b'\0')[0].decode('latin1'); q += 64
        fmt, d3dfmt, w, h, depth, nlev, typ, flags = struct.unpack_from('<IIHHBBBB', b, q); q += 16
        levels = []
        for i in range(nlev):
            size = struct.unpack_from('<I', b, q)[0]; q += 4
            levels.append((q, size)); q += size
        texs[name.lower()] = {'cc': struct.pack('<I', d3dfmt), 'd3dfmt': d3dfmt, 'w': w, 'h': h, 'depth': depth, 'levels': levels, 'data': b, 'flags': flags}
    return texs

def _rgb565(v):
    r = (v >> 11) & 31; g = (v >> 5) & 63; b = v & 31
    return np.stack([r * 255 / 31, g * 255 / 63, b * 255 / 31], axis=-1)

def _dxt1_rgb(blk, bw, bh):
    c0 = blk[..., 0].astype(np.uint16) | (blk[..., 1].astype(np.uint16) << 8)
    c1 = blk[..., 2].astype(np.uint16) | (blk[..., 3].astype(np.uint16) << 8)
    bits = (blk[..., 4].astype(np.uint32) | (blk[..., 5].astype(np.uint32) << 8) | (blk[..., 6].astype(np.uint32) << 16) | (blk[..., 7].astype(np.uint32) << 24))
    p0 = _rgb565(c0); p1 = _rgb565(c1)
    four = c0 > c1
    pal = np.zeros((bh, bw, 4, 3))
    pal[..., 0, :] = p0; pal[..., 1, :] = p1
    pal[..., 2, :] = np.where(four[..., None], (2 * p0 + p1) / 3, (p0 + p1) / 2)
    pal[..., 3, :] = np.where(four[..., None], (p0 + 2 * p1) / 3, 0)
    pal = np.clip(pal, 0, 255).astype(np.uint8)
    rgb = np.zeros((bh * 4, bw * 4, 3), dtype=np.uint8)
    alpha = np.full((bh * 4, bw * 4), 255, dtype=np.uint8)
    I = np.arange(bh)[:, None]; J = np.arange(bw)[None, :]
    for py in range(4):
        for px in range(4):
            idx = (bits >> (2 * (py * 4 + px))) & 3
            rgb[py::4, px::4] = pal[I, J, idx]
            alpha[py::4, px::4] = np.where((idx == 3) & ~four, 0, 255).astype(np.uint8)
    return rgb, alpha

def decode_dxt1(d, w, h):
    bw, bh = (w + 3) // 4, (h + 3) // 4
    blk = np.frombuffer(d[:bw * bh * 8], dtype=np.uint8).reshape(bh, bw, 8)
    rgb, alpha = _dxt1_rgb(blk, bw, bh)
    return np.dstack([rgb, alpha])[:h, :w]

def decode_dxt3(d, w, h):
    bw, bh = (w + 3) // 4, (h + 3) // 4
    raw = np.frombuffer(d[:bw * bh * 16], dtype=np.uint8).reshape(bh, bw, 16)
    ab = raw[..., :8].astype(np.uint16)
    alpha = np.zeros((bh, bw, 16), dtype=np.uint8)
    for i in range(8):
        alpha[..., 2 * i] = (ab[..., i] & 15) * 17
        alpha[..., 2 * i + 1] = (ab[..., i] >> 4) * 17
    alpha = alpha.reshape(bh, bw, 4, 4)
    rgb, _ = _dxt1_rgb(raw[..., 8:16], bw, bh)
    out = np.dstack([rgb, np.zeros_like(rgb[..., 0])])
    for py in range(4):
        for px in range(4):
            out[py::4, px::4, 3] = alpha[:, :, py, px]
    return out[:h, :w]

def decode_dxt5(d, w, h):
    bw, bh = (w + 3) // 4, (h + 3) // 4
    out = np.zeros((bh * 4, bw * 4, 4), dtype=np.uint8)
    for by in range(bh):
        for bx in range(bw):
            o = (by * bw + bx) * 16
            a0, a1 = d[o], d[o + 1]
            bits = int.from_bytes(d[o + 2:o + 8], 'little')
            idx = np.array([(bits >> (3 * i)) & 7 for i in range(16)])
            if a0 > a1:
                pal = np.array([a0, a1, (6 * a0 + a1) / 7, (5 * a0 + 2 * a1) / 7, (4 * a0 + 3 * a1) / 7, (3 * a0 + 4 * a1) / 7, (2 * a0 + 5 * a1) / 7, (a0 + 6 * a1) / 7])
            else:
                pal = np.array([a0, a1, (4 * a0 + a1) / 5, (3 * a0 + 2 * a1) / 5, (2 * a0 + 3 * a1) / 5, (a0 + 4 * a1) / 5, 0, 255])
            a = pal[idx].astype(np.uint8).reshape(4, 4)
            blk = np.frombuffer(d[o + 8:o + 16], dtype=np.uint8).reshape(1, 1, 8)
            rgb, _ = _dxt1_rgb(blk, 1, 1)
            out[by * 4:(by + 1) * 4, bx * 4:(bx + 1) * 4, :3] = rgb
            out[by * 4:(by + 1) * 4, bx * 4:(bx + 1) * 4, 3] = a
    return out[:h, :w]

def decode_tex(tex):
    off, size = tex['levels'][0]
    w, h = tex['w'], tex['h']
    d = tex['data'][off:off + size]
    cc = tex['cc']; fmt = tex['d3dfmt']
    if cc == b'DXT1': return decode_dxt1(d, w, h)
    if cc == b'DXT3': return decode_dxt3(d, w, h)
    if cc == b'DXT5': return decode_dxt5(d, w, h)
    if fmt in (21, 22):
        a = np.frombuffer(d[:w * h * 4], dtype=np.uint8).reshape(h, w, 4).copy()
        out = a[..., [2, 1, 0, 3]].copy()
        if fmt == 22: out[..., 3] = 255
        return out
    if fmt in (23, 25):
        raw = np.frombuffer(d[:w * h * 2], dtype='<u2').reshape(h, w)
        img = np.zeros((h, w, 4), dtype=np.uint8)
        img[..., 0] = ((raw >> 11) & 31) * 255 / 31; img[..., 1] = ((raw >> 5) & 63) * 255 / 63; img[..., 2] = (raw & 31) * 255 / 31; img[..., 3] = 255
        return img
    raise RuntimeError('unsupported fmt %r depth %d' % (cc, tex['depth']))

def read_dff(fn):
    """返回 {'frames':[{name,parent,m(12f)}], 'atomics':[(frame, geom)], 'geoms':[{flags,tri,vert,uv:[sets],tris,mat,pos,nrm,col}]}"""
    b = open(fn, 'rb').read()
    end = 12 + struct.unpack_from('<I', b, 4)[0]
    tops = chunks(b, 12, end)
    fo = [c for c in tops if c[1] == 0x0E][0]
    fsubs = chunks(b, fo[0] + 12, fo[0] + 12 + fo[2])
    so = [c for c in fsubs if c[1] == 0x01][0]
    names = [b[c[0] + 12 + 12:c[0] + 12 + c[2]].split(b'\0')[0].decode('latin1').strip() for c in fsubs if c[1] == 0x03]
    p = so[0] + 12; n = struct.unpack_from('<I', b, p)[0]; p += 4
    frames = []
    for i in range(n):
        m = struct.unpack_from('<12f', b, p)
        par = struct.unpack_from('<i', b, p + 48)[0]
        frames.append({'name': names[i] if i < len(names) else '', 'parent': par, 'm': list(m)})
        p += 56
    atomics = []
    for c in tops:
        if c[1] == 0x14:
            subs = chunks(b, c[0] + 12, c[0] + 12 + c[2])
            st = [s for s in subs if s[1] == 0x01][0]
            frameIdx, geomIdx, flags, unused = struct.unpack_from('<4i', b, st[0] + 12)
            atomics.append((frameIdx, geomIdx))
    gl = [c for c in tops if c[1] == 0x1A][0]
    geoms = []
    for s in chunks(b, gl[0] + 12, gl[0] + 12 + gl[2]):
        if s[1] != 0x0F: continue
        geoms.append(read_geom(b, s[0]))
    return {'frames': frames, 'atomics': atomics, 'geoms': geoms}

def read_geom(b, g):
    t, sz, ver = struct.unpack_from('<III', b, g)
    subs = chunks(b, g + 12, g + 12 + sz)
    st = [s for s in subs if s[1] == 0x01][0]
    q = st[0] + 12
    flags, triN, vertN, morphN = struct.unpack_from('<4I', b, q)
    ntex = flags >> 16; prelit = bool(flags & 0x08)
    o = q + 16
    col = None
    if prelit:
        col = b[o:o + 4 * vertN]; o += 4 * vertN
    uv = []
    for k in range(ntex):
        arr = np.frombuffer(b[o:o + 8 * vertN], dtype='<f4').reshape(vertN, 2).astype(np.float32); o += 8 * vertN
        uv.append(arr)
    tri_raw = np.frombuffer(b[o:o + 8 * triN], dtype='<u4').reshape(triN, 2); o += 8 * triN
    tris = np.stack([tri_raw[:, 0] >> 16, tri_raw[:, 0] & 0xFFFF, tri_raw[:, 1] >> 16, tri_raw[:, 1] & 0xFFFF], axis=1).astype(np.int32)
    mats = []
    for s in subs:
        if s[1] != 0x08: continue
        for m in chunks(b, s[0] + 12, s[0] + 12 + s[2]):
            if m[1] != 0x07: continue
            msubs = chunks(b, m[0] + 12, m[0] + 12 + m[2])
            ms = [x for x in msubs if x[1] == 0x01][0]
            mflags, color, unused, isTex = struct.unpack_from('<4I', b, ms[0] + 12)
            tex = None; alpha = None
            for x in msubs:
                if x[1] == 0x06:
                    for ts in chunks(b, x[0] + 12, x[0] + 12 + x[2]):
                        if ts[1] == 0x02:
                            nm = b[ts[0] + 12:ts[0] + 12 + ts[2]].split(b'\0')[0].decode('latin1')
                            if nm: tex = nm
                if x[1] == 0x03:  # material extension: 0x5f (extra color) - read alpha from flag 0x5
                    data = b[x[0] + 12:x[0] + 12 + x[2]]
                    if len(data) >= 9 and data[4] == 0x05:
                        alpha = struct.unpack_from('<f', data, 5)[0]
            if not isTex: tex = None
            mats.append({'color': color, 'tex': tex, 'alpha': alpha, 'flags': mflags})
    pos = nrm = None
    for mi in range(morphN):
        o += 16
        hv, hn = struct.unpack_from('<2i', b, o); o += 8
        if hv:
            pos = np.frombuffer(b[o:o + 12 * vertN], dtype='<f4').reshape(vertN, 3).astype(np.float32); o += 12 * vertN
        if hn:
            nrm = np.frombuffer(b[o:o + 12 * vertN], dtype='<f4').reshape(vertN, 3).astype(np.float32); o += 12 * vertN
    return {'flags': flags, 'tri': triN, 'vert': vertN, 'uv': uv, 'tris': tris, 'mats': mats, 'pos': pos, 'nrm': nrm, 'col': col}

def world_mats(frames):
    W = []
    for i, f in enumerate(frames):
        m = f['m']; R = np.array([[m[0], m[1], m[2]], [m[3], m[4], m[5]], [m[6], m[7], m[8]]], dtype=np.float64); t = np.array([m[9], m[10], m[11]], dtype=np.float64)
        p = f['parent']
        if p < 0 or p == i or p >= len(frames): W.append((R, t)); continue
        Rp, tp = W[p]
        W.append((R.T @ Rp, t @ Rp + tp))   # 行向量约定：v' = v·R·Rp + t·Rp + tp
    return W

def export(dff, txd, out_json, tex_dir, max_tex):
    d = read_dff(dff)
    texs = read_txd(txd)
    W = world_mats(d['frames'])
    parts = []
    used_tex = set()
    for (fi, gi) in d['atomics']:
        g = d['geoms'][gi]
        if g['pos'] is None: continue
        R, t = W[fi]
        # 行向量： world = pos @ R + t ; normal = nrm @ R
        pos_w = (g['pos'].astype(np.float64) @ R + t)
        nrm_w = (g['nrm'].astype(np.float64) @ R) if g['nrm'] is not None else np.zeros_like(pos_w)
        mats = []
        for m in g['mats']:
            mats.append({'color': m['color'], 'tex': (m['tex'] or '').lower() if m['tex'] else None, 'alpha': m['alpha']})
            if m['tex']: used_tex.add(m['tex'].lower())
        parts.append({
            'frame': d['frames'][fi]['name'], 'tri': int(g['tri']), 'vert': int(g['vert']),
            'pos': [round(float(x), 4) for x in pos_w.reshape(-1)],
            'nrm': [round(float(x), 4) for x in nrm_w.reshape(-1)],
            'uv': [[round(float(x), 4) for x in u.reshape(-1)] for u in g['uv']],
            'tris': [int(x) for x in g['tris'].reshape(-1)],
            'mats': mats,
        })
    os.makedirs(tex_dir, exist_ok=True)
    tex_out = {}
    for name in sorted(used_tex):
        if name not in texs:
            print('WARN missing texture', name); continue
        img = decode_tex(texs[name])
        im = Image.fromarray(img, 'RGBA')
        if max(im.size) > max_tex:
            s = max_tex / max(im.size)
            im = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)
        dst = os.path.join(tex_dir, name + '.png')
        im.save(dst, optimize=True)
        tex_out[name] = dst
    json.dump({'parts': parts, 'textures': tex_out}, open(out_json, 'w'))
    print('parts', len(parts), 'tris', sum(p['tri'] for p in parts), 'textures', len(tex_out))

def write_objs(parts, obj_dir):
    os.makedirs(obj_dir, exist_ok=True)
    for i, p in enumerate(parts):
        name = '%02d_%s' % (i, ''.join(ch if ch.isalnum() else '_' for ch in p['frame'])[:24])
        with open(os.path.join(obj_dir, name + '.obj'), 'w', encoding='utf-8') as fh:
            fh.write('# %s\n' % p['frame'])
            for k in range(0, len(p['pos']), 3):
                fh.write('v %s %s %s\n' % (p['pos'][k], p['pos'][k + 1], p['pos'][k + 2]))
            if p['uv']:
                u = p['uv'][0]
                for k in range(0, len(u), 2):
                    fh.write('vt %s %s\n' % (u[k], u[k + 1]))
            for k in range(0, len(p['nrm']), 3):
                fh.write('vn %s %s %s\n' % (p['nrm'][k], p['nrm'][k + 1], p['nrm'][k + 2]))
            T = p['tris']
            for t in range(0, len(T), 4):
                a, b, c = T[t] + 1, T[t + 1] + 1, T[t + 2] + 1
                if p['uv']:
                    fh.write('f %d/%d/%d %d/%d/%d %d/%d/%d\n' % (a, a, a, b, b, b, c, c, c))
                else:
                    fh.write('f %d//%d %d//%d %d//%d\n' % (a, a, b, b, c, c))
        p['obj'] = name + '.obj'

if __name__ == '__main__':
    if sys.argv[1] == '--objs':
        d = read_dff(sys.argv[2]); texs = read_txd(sys.argv[3])
        W = world_mats(d['frames']); parts = []
        for (fi, gi) in d['atomics']:
            g = d['geoms'][gi]
            if g['pos'] is None: continue
            R, t = W[fi]
            mats = [{'color': m['color'], 'tex': (m['tex'] or '').lower() if m['tex'] else None, 'alpha': m['alpha']} for m in g['mats']]
            parts.append({'frame': d['frames'][fi]['name'], 'tri': int(g['tri']), 'vert': int(g['vert']),
                          'pos': [float(x) for x in ((g['pos'].astype(np.float64) @ R + t).reshape(-1))],
                          'nrm': [float(x) for x in ((g['nrm'].astype(np.float64) @ R).reshape(-1))] if g['nrm'] is not None else [0.0] * (3 * g['vert']),
                          'uv': [[float(x) for x in u.reshape(-1)] for u in g['uv']], 'tris': [int(x) for x in g['tris'].reshape(-1)], 'mats': mats})
        # 一个部件内若有多个材质，按材质拆成多个 OBJ（文件名后缀 #m<idx>）
        out_parts = []
        for pi, p in enumerate(parts):
            nmats = max(1, len(p['mats']))
            if nmats == 1:
                out_parts.append(p); continue
            for mi in range(nmats):
                T = p['tris']; sel = [k for k in range(0, len(T), 4) if T[k + 3] == mi]
                if not sel: continue
                q = dict(p); q['frame'] = p['frame'] + '#m%d' % mi; q['mats'] = [p['mats'][mi]]
                q['tris'] = []
                for k in sel: q['tris'] += T[k:k + 4]
                out_parts.append(q)
        write_objs(out_parts, sys.argv[4])
        json.dump([{'obj': p['obj'], 'frame': p['frame'], 'mats': p['mats']} for p in out_parts], open(os.path.join(sys.argv[4], 'index.json'), 'w'))
        print('objs', len(out_parts))
    else:
        if sys.argv[1].lower().endswith('.txd') and sys.argv[2].lower().endswith('.txd'):
            # 仅解码贴图
            texs = read_txd(sys.argv[1]); os.makedirs(sys.argv[4], exist_ok=True); out = {}
            for name, tex in texs.items():
                img = decode_tex(tex); im = Image.fromarray(img, 'RGBA'); mx = int(sys.argv[5]) if len(sys.argv) > 5 else 512
                if max(im.size) > mx:
                    s = mx / max(im.size); im = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)
                dst = os.path.join(sys.argv[4], name + '.png'); im.save(dst, optimize=True); out[name] = dst
            json.dump({'textures': out}, open(sys.argv[3], 'w')); print('textures', len(out))
        else:
            export(sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], int(sys.argv[5]) if len(sys.argv) > 5 else 512)
