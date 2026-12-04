#!/usr/bin/env python3
"""
从全线报站切分清单生成 shanghai-metro/parts/61_pa_manifest.js，
并同步 MP3 音频文件到项目根目录 pa_audio/。
"""
import csv
import json
import os
import re
import shutil
import collections
import argparse
import hashlib
import subprocess
import math
import tempfile

SRC_ROOT = r'E:\BaiduNetdiskDownload\上海地铁报站音频_切分整理'
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
DEST_AUDIO = os.path.join(REPO_ROOT, 'pa_audio')
OUT_JS = os.path.join(REPO_ROOT, 'shanghai-metro', 'parts', '61_pa_manifest.js')
OVERRIDE_DIR = os.path.join(REPO_ROOT, 'shanghai-metro', 'assets', 'pa-overrides')

TERM_KW = ('终点站', '中点站', '全体乘客下车', '全部下车')

def sync_mp3_files():
    os.makedirs(DEST_AUDIO, exist_ok=True)
    copied = 0
    total = 0
    for name in sorted(os.listdir(SRC_ROOT)):
        src_dir = os.path.join(SRC_ROOT, name)
        if not os.path.isdir(src_dir):
            continue
        dst_dir = os.path.join(DEST_AUDIO, name)
        os.makedirs(dst_dir, exist_ok=True)
        for fn in sorted(os.listdir(src_dir)):
            if not fn.lower().endswith('.mp3'):
                continue
            total += 1
            sp = os.path.join(src_dir, fn)
            dp = os.path.join(dst_dir, fn)
            if not os.path.exists(dp) or os.path.getsize(dp) != os.path.getsize(sp):
                shutil.copy2(sp, dp)
                copied += 1
    print(f'[pa-sync] total={total} mp3, copied={copied} into {DEST_AUDIO}')

def line_badge_of(ln):
    m = re.match(r'^0?(\d+)号线$', ln.strip())
    return m.group(1) if m else ln.strip()

def infer_flags(row, resolved_dir, is_first_pair):
    flags = []
    txt = row['转写文本'] or ''
    rel = row['输出相对路径'].replace('\\', '/')
    st = row['站名'].strip()
    remark = row['方向/备注'].strip()
    kind = 'next' if row['类型'] == '下一站' else 'arr'

    if kind == 'arr':
        is_term = any(k in txt for k in TERM_KW) or (resolved_dir == st)
        if is_term:
            flags.append('T')
    else:
        if remark == '大站车预告':
            flags.append('D')
        if remark == '外圈·内圈终点站' or resolved_dir == st or '下一站终点站' in txt or '下一站，终点站' in txt or 'the terminal station' in txt.lower():
            flags.append('T')

    if '双侧' in txt or '兩側' in txt or '两侧' in txt or 'both sides' in txt.lower():
        flags.append('B')
    elif '右边门' in txt or 'on the right' in txt.lower():
        flags.append('R')
    elif '左边门' in txt or 'on the left' in txt.lower():
        flags.append('L')

    if '_第2遍' in rel or '屏蔽门提示版' in rel:
        flags.append('2')

    return ''.join(flags)

def file_sha256(filename):
    with open(filename, 'rb') as f:
        return hashlib.sha256(f.read()).hexdigest()


def read_manifest_data():
    # Only replace the JSON literal: aliases, direction splices and runtime fixes stay intact.
    with open(OUT_JS, encoding='utf-8', newline='') as f:
        source = f.read()
    match = re.search(r'^const PA_DATA = (\{[^\r\n]*\});', source, re.M)
    if not match:
        raise ValueError('Cannot find the existing PA_DATA JSON literal')
    return source, match, json.loads(match.group(1))


def load_overrides(base_manifest=None):
    overrides = {}
    if not os.path.isdir(OVERRIDE_DIR):
        return overrides
    for name in sorted(os.listdir(OVERRIDE_DIR)):
        if not name.endswith('.json'):
            continue
        with open(os.path.join(OVERRIDE_DIR, name), encoding='utf-8') as f:
            receipt = json.load(f)
        badge = str(receipt['line'])
        if not re.fullmatch(r'[1-9]\d*', badge) or name != badge + '.json':
            raise ValueError('Invalid PA override line: ' + name)
        scope = receipt.get('scope', 'line')
        if scope not in ('line', 'stations'):
            raise ValueError('Invalid PA override scope: ' + str(scope))
        stations = receipt['stations']
        seen = set()
        for station, kinds in stations.items():
            if set(kinds) != {'next', 'arr'}:
                raise ValueError('Missing next/arrival pair: ' + station)
            for clips in kinds.values():
                for clip in clips:
                    rel, duration, direction, flags = clip
                    if not rel.startswith(f'{int(badge):02d}号线/') or duration <= 0:
                        raise ValueError('Invalid PA override clip: ' + rel)
                    target = os.path.realpath(os.path.join(DEST_AUDIO, rel))
                    if os.path.commonpath([os.path.realpath(DEST_AUDIO), target]) != os.path.realpath(DEST_AUDIO):
                        raise ValueError('PA override escapes the audio root: ' + rel)
                    digest = file_sha256(target)
                    if receipt['sha256'].get(rel) != digest:
                        raise ValueError('PA override audio hash mismatch: ' + rel)
                    if rel in seen:
                        raise ValueError('Duplicate PA override clip: ' + rel)
                    seen.add(rel)
        if seen != set(receipt['sha256']):
            raise ValueError('PA override receipt contains unused files: ' + name)
        overrides[badge] = ({**(base_manifest or {}).get(badge, {}), **stations}
                            if scope == 'stations' else stations)
    return overrides


def apply_overrides():
    source, match, manifest = read_manifest_data()
    manifest.update(load_overrides(manifest))
    data = json.dumps(manifest, ensure_ascii=False, separators=(',', ':'))
    updated = source[:match.start(1)] + data + source[match.end(1):]
    updated = updated.replace('从 CSV 与 assets/pa-overrides 自动生成', '从 CSV 与 assets/pa-overrides 自动生成')
    if updated != source:
        with open(OUT_JS, 'w', encoding='utf-8', newline='') as f:
            f.write(updated)
    print('[pa-manifest] applied line overrides; other line data and runtime preserved')


def resolve_ffmpeg(explicit=None):
    if explicit:
        return explicit
    if os.environ.get('FFMPEG_PATH'):
        return os.environ['FFMPEG_PATH']
    executable = shutil.which('ffmpeg')
    if executable:
        return executable
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError as error:
        raise ValueError('Set FFMPEG_PATH / --ffmpeg or install imageio-ffmpeg') from error


def mp3_duration(filename, ffmpeg):
    result = subprocess.run([ffmpeg, '-nostdin', '-hide_banner', '-v', 'info',
                             '-xerror', '-i', filename, '-map', '0:a:0', '-f', 'null', '-'],
                            capture_output=True, text=True, encoding='utf-8', errors='replace')
    match = re.search(r'Duration: (\d+):(\d+):(\d+\.\d+)', result.stderr)
    if result.returncode or not match or 'Audio: mp3' not in result.stderr:
        raise ValueError('MP3 decode/duration check failed: ' + filename)
    hours, minutes, seconds = map(float, match.groups())
    duration = round(hours * 3600 + minutes * 60 + seconds, 2)
    if duration <= 0:
        raise ValueError('Empty MP3: ' + filename)
    return duration


def recut_station(badge, station, source_file, ffmpeg=None):
    """Rebuild an explicitly recorded station pair; never modify the original recording."""
    badge = str(badge)
    if not re.fullmatch(r'[1-9]\d*', badge):
        raise ValueError('Line badge must be a positive integer')
    receipt_path = os.path.join(OVERRIDE_DIR, badge + '.json')
    with open(receipt_path, encoding='utf-8') as f:
        receipt = json.load(f)
    recipe = receipt.get('recuts', {}).get(station)
    if not recipe:
        raise ValueError('Missing source recipe: ' + station)
    if file_sha256(source_file) != recipe['source']['sha256']:
        raise ValueError('PA recut source hash mismatch')
    ranges = recipe['ranges']
    if set(ranges) != {'next', 'arr'} or ranges['next'][1] != ranges['arr'][0]:
        raise ValueError('PA recut ranges must form a contiguous next/arrival pair')
    jobs = []
    for kind in ('next', 'arr'):
        start, end = ranges[kind]
        if not all(isinstance(v, (int, float)) and math.isfinite(v) for v in (start, end)) or not 0 <= start < end:
            raise ValueError('Invalid PA recut range: ' + kind)
        clips = receipt['stations'][station][kind]
        if len(clips) != 1:
            raise ValueError('PA recut requires one clip per kind')
        clip = clips[0]
        rel = clip[0]
        target = os.path.realpath(os.path.join(DEST_AUDIO, rel))
        if not rel.startswith(f'{int(badge):02d}号线/') or os.path.commonpath([os.path.realpath(DEST_AUDIO), target]) != os.path.realpath(DEST_AUDIO):
            raise ValueError('PA recut path escapes the audio root')
        jobs.append((kind, start, end, clip, target))
    executable = resolve_ffmpeg(ffmpeg)
    with tempfile.TemporaryDirectory(prefix='metro-pa-recut-') as temp:
        prepared = []
        for kind, start, end, clip, target in jobs:
            output = os.path.join(temp, kind + '.mp3')
            subprocess.run([executable, '-nostdin', '-v', 'error', '-y', '-i', source_file,
                            '-ss', str(start), '-t', str(round(end - start, 6)), '-map', '0:a:0',
                            '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '128k', output], check=True)
            duration = mp3_duration(output, executable)
            if abs(duration - (end - start)) > 0.12:
                raise ValueError('PA recut duration mismatch: ' + kind)
            prepared.append((output, clip, target, duration, file_sha256(output)))
        for output, clip, target, duration, digest in prepared:
            os.makedirs(os.path.dirname(target), exist_ok=True)
            shutil.copyfile(output, target)
            clip[1] = duration
            receipt['sha256'][clip[0]] = digest
    with open(receipt_path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(json.dumps(receipt, ensure_ascii=False, indent=2) + '\n')
    apply_overrides()
    print(f'[pa-recut] line={badge}, station={station}, clips=2; original recording and legacy clips retained')


def import_line_source(badge, source_dir, ffmpeg=None):
    if not re.fullmatch(r'[1-9]\d*', str(badge)):
        raise ValueError('Line badge must be a positive integer')
    badge = str(badge)
    source_dir = os.path.realpath(source_dir)
    _, _, manifest = read_manifest_data()
    previous = manifest.get(badge, {})
    executable = resolve_ffmpeg(ffmpeg)
    stations, hashes, copies, pairs = {}, {}, [], {}
    for folder, kind in [('下一站', 'next'), ('到站', 'arr')]:
        directory = os.path.join(source_dir, folder)
        for name in sorted(os.listdir(directory)):
            if not name.lower().endswith('.mp3'):
                continue
            match = re.fullmatch(r'\d+_([^_]+)_(下一站|到站)_往([^_]+?)(?:_终点站清客)?\.mp3', name)
            if not match or match[2] != folder:
                raise ValueError('Unrecognized station/kind/direction: ' + name)
            station = match[1]
            direction = re.sub(r'【小交路】$', '', match[3])
            pair = (station, direction)
            if kind in pairs.setdefault(pair, set()):
                raise ValueError('Duplicate station/kind/direction: ' + name)
            pairs[pair].add(kind)
            old = [c for c in previous.get(station, {}).get(kind, []) if c[2] == direction]
            # Keep verified door metadata; do not invent a door side for newly supplied stops.
            door = ''.join(c for c in (old[0][3] if old else '') if c in 'LRB')
            flags = ('T' if station == direction else '') + door
            if '终点站清客' in name and 'T' not in flags:
                raise ValueError('Terminal filename does not match destination: ' + name)
            source_file = os.path.join(directory, name)
            duration = mp3_duration(source_file, executable)
            rel = f'{int(badge):02d}号线/人声分离/{folder}/{name}'
            hashes[rel] = file_sha256(source_file)
            stations.setdefault(station, {}).setdefault(kind, []).append([rel, duration, direction, flags])
            copies.append((source_file, os.path.join(DEST_AUDIO, *rel.split('/'))))
    if not pairs or any(kinds != {'next', 'arr'} for kinds in pairs.values()):
        raise ValueError('Every station/direction must contain both next and arrival audio')
    previous_pairs = {(station, clip[2], kind) for station, kinds in previous.items()
                      for kind, clips in kinds.items() for clip in clips}
    supplied_pairs = {(station, direction, kind) for (station, direction), kinds in pairs.items()
                      for kind in kinds}
    missing = previous_pairs - supplied_pairs
    if missing:
        raise ValueError('The update would remove existing station/direction/kind entries: ' + repr(sorted(missing)))
    # Decode and validate the entire package before copying or changing any manifest data.
    for source_file, destination in copies:
        os.makedirs(os.path.dirname(destination), exist_ok=True)
        if not os.path.exists(destination) or file_sha256(destination) != file_sha256(source_file):
            shutil.copy2(source_file, destination)
    receipt = {'line': badge, 'stations': stations, 'sha256': hashes}
    os.makedirs(OVERRIDE_DIR, exist_ok=True)
    with open(os.path.join(OVERRIDE_DIR, badge + '.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(receipt, f, ensure_ascii=False, indent=2)
        f.write('\n')
    apply_overrides()
    print(f'[pa-import] line={badge}, stations={len(stations)}, clips={len(copies)}; legacy audio retained')


def build_manifest():
    csv_path = os.path.join(SRC_ROOT, '全线报站切分清单.csv')
    with open(csv_path, encoding='utf-8-sig', newline='') as f:
        rows = list(csv.DictReader(f))
    by_line = collections.defaultdict(list)
    for r in rows:
        by_line[r['线路'].strip()].append(r)

    manifest = {}
    clip_count = 0
    for ln, rs in sorted(by_line.items()):
        badge = line_badge_of(ln)
        lmap = manifest.setdefault(badge, {})
        last_dir = ''
        for i, r in enumerate(rs):
            st = r['站名'].strip()
            kind = 'next' if r['类型'] == '下一站' else 'arr'
            rem = r['方向/备注'].strip()
            txt = r['转写文本'] or ''
            if rem.startswith('往'):
                rdir = rem[1:]
            elif rem in ('大站车预告', '外圈·内圈终点站'):
                rdir = rem
            else:
                rdir = ''
                if '环线' in txt:
                    rdir = '环线'
                else:
                    for off in (-2, 2, -1, 1, -4, 4, -6, 6):
                        j = i + off
                        if 0 <= j < len(rs):
                            nd = rs[j]['方向/备注'].strip()
                            if nd.startswith('往') and nd[1:] != rs[j]['站名'].strip():
                                rdir = nd[1:]
                                break
                    if not rdir:
                        rdir = last_dir
            if i in (0, 1) and any(k in txt for k in TERM_KW):
                rdir = st
            last_dir = rdir or last_dir

            # 12号线漕宝路原声含金海路与桂林公园小交路提示，双方向均可匹配
            if badge == '12' and st == '漕宝路' and kind == 'next' and rdir == '桂林公园':
                rdir = '桂林公园|金海路'
            # 04号线外圈·内圈终点站宜山路也可匹配终点宜山路
            if badge == '4' and st == '宜山路' and rdir == '外圈·内圈终点站':
                rdir = '宜山路'

            flags = infer_flags(r, rdir, i in (0, 1))
            rel = r['输出相对路径'].replace('\\', '/')
            dur = round(float(r['时长(s)']), 2)
            st_obj = lmap.setdefault(st, {})
            arr_list = st_obj.setdefault(kind, [])
            arr_list.append([rel, dur, rdir, flags])
            clip_count += 1

    manifest.update(load_overrides(manifest))
    clip_count = sum(len(clips) for stations in manifest.values()
                     for kinds in stations.values() for clips in kinds.values())

    js = '''/* =====================================================================
   上海地铁全线真声报站音频清单（由 scripts/build_pa_manifest.py 从 CSV 与 assets/pa-overrides 自动生成）
   条目格式：[相对路径, 时长秒, 终点方向, 标志(T终到/D大站车/L左/R右/B双侧/2备用), 正文起点秒(可选,跳过前导终点播报)]
   ===================================================================== */
const PA_LINE_ALIASES = {
  '2': { '浦东1号2号航站楼': '浦东国际机场', '浦东南路': '东昌路' },
  '4': { '向城路': '浦电路' },
  '9': { '上海松江站': '松江南站' }
};

function paNormStation(lineBadge, zh) {
  const s = String(zh || '').trim();
  const map = PA_LINE_ALIASES[String(lineBadge || '')];
  return (map && map[s]) ? map[s] : s;
}

const PA_LINE_DIR_INTROS = {
  '15': {
    '顾村公园': { f: '15号线/001_顾村公园_下一站.mp3', startAt: 0, endAt: 5.82 },
    '*': { f: '15号线/001_顾村公园_下一站.mp3', startAt: 0, endAt: 1.75 }
  }
};

const PA_DATA = ''' + json.dumps(manifest, ensure_ascii=False, separators=(',', ':')) + ''';

/**
 * 为指定站台、事件与开行终点匹配最合适的真实报站 MP3。
 * @param {string} lineBadge  线路编号（'1'..'18','3/4' 等）
 * @param {string} stationZh  站名
 * @param {'next'|'arr'} kind 类型：'next' 下一站预告 / 'arr' 到站广播
 * @param {object} [opts]     { destZh, isTerm, isLoop, isExpress, allowMismatch }
 * @returns {{ clip: {f,dur,dir,flags,door,needTermSuffix,startAt,endAt,prefixClip}|null, reason: string }}
 */
function paPickClip(lineBadge, stationZh, kind, opts = {}) {
  const b = String(lineBadge || '');
  const tryBadges = b === '3/4' ? ['3', '4'] : [b];
  let table = null, useBadge = b;
  for (const k of tryBadges) {
    const raw = PA_DATA[k];
    if (raw && raw[paNormStation(k, stationZh)]) { table = raw; useBadge = k; break; }
  }
  if (!table) return { clip: null, reason: 'no-line-or-station' };

  const normSt = paNormStation(useBadge, stationZh);
  const stEntry = table[normSt];
  const list = stEntry && stEntry[kind];
  if (!list || !list.length) return { clip: null, reason: 'no-kind' };

  const normDest = paNormStation(useBadge, opts.destZh || '');
  const isTerm = !!opts.isTerm;
  const isLoop = !!opts.isLoop;
  const isExpress = !!opts.isExpress;

  const toObj = c => {
    const fl = c[3] || '';
    const door = fl.includes('B') ? '双侧' : fl.includes('R') ? '右' : fl.includes('L') ? '左' : '';
    return { f: c[0], dur: c[1], dir: c[2], flags: fl, door, needTermSuffix: false, startAt: 0, endAt: 0, prefixClip: null };
  };
  const hasFlag = (c, f) => (c[3] || '').includes(f);

  if (kind === 'next') {
    if (isExpress) {
      const exp = list.find(c => hasFlag(c, 'D'));
      if (exp) return { clip: toObj(exp), reason: 'express-match' };
    }
    const clean = list.filter(c => !hasFlag(c, 'D'));
    const pool = clean.length ? clean : list;

    if (isLoop) {
      const lc = pool.find(c => c[2] === '环线' && !hasFlag(c, '2')) || pool.find(c => c[2] === '环线');
      if (lc) return { clip: toObj(lc), reason: 'loop-match' };
    }

    const dirMatch = c => {
      const dirs = String(c[2] || '').split('|');
      if (normDest && dirs.includes(normDest)) return true;
      if (isTerm && dirs.includes(normSt)) return true;
      return false;
    };

    const matched = pool.filter(dirMatch);
    if (matched.length) {
      const pref = isTerm
        ? (matched.find(c => hasFlag(c, 'T') && !hasFlag(c, '2')) || matched.find(c => !hasFlag(c, '2')) || matched[0])
        : (matched.find(c => !hasFlag(c, 'T') && !hasFlag(c, '2')) || matched.find(c => !hasFlag(c, '2')) || matched[0]);
      return { clip: toObj(pref), reason: isTerm ? 'term-next-match' : 'dir-next-match' };
    }
    /* 全线绝大多数站点仅有单向真声录音；跨方向或大小交路时直接播放该站真声录音，若配置正文起点则拼接对应方向前导 */
    const fb = isTerm
      ? (pool.find(c => hasFlag(c, 'T') && !hasFlag(c, '2')) || pool.find(c => hasFlag(c, 'T')) || pool.find(c => !hasFlag(c, '2')) || pool[0])
      : (pool.find(c => !hasFlag(c, 'T') && !hasFlag(c, '2')) || pool.find(c => !hasFlag(c, 'T')) || pool.find(c => !hasFlag(c, '2')) || pool[0]);
    const clip = toObj(fb);
    const bodyStart = Number(fb[4]) || 0;
    if (bodyStart > 0 && normDest && !isLoop) {
      const introMap = PA_LINE_DIR_INTROS[useBadge];
      const exactIntro = introMap && introMap[normDest];
      const intro = exactIntro || (introMap && introMap['*']) || null;
      clip.startAt = bodyStart;
      if (intro && intro.f) {
        clip.prefixClip = { f: intro.f, startAt: Number(intro.startAt) || 0, endAt: Number(intro.endAt) || 0 };
        const introDur = Math.max(0, clip.prefixClip.endAt - clip.prefixClip.startAt);
        clip.dur = Number((introDur + Math.max(0.5, clip.dur - bodyStart)).toFixed(2));
      } else {
        clip.dur = Number(Math.max(0.5, clip.dur - bodyStart).toFixed(2));
      }
      return { clip, reason: exactIntro ? 'dir-intro-splice' : 'station-next-trimmed' };
    }
    return { clip, reason: 'station-next-match' };
  }

  /* 到站广播：优先按终点与非终到标识精确挑选；缺省方向/终到版本时回退到该站可用实声 */
  if (isTerm) {
    const termPref = list.find(c => hasFlag(c, 'T') && (!normDest || String(c[2] || '').split('|').includes(normDest) || c[2] === normSt) && !hasFlag(c, '2'))
      || list.find(c => hasFlag(c, 'T') && !hasFlag(c, '2'))
      || list.find(c => hasFlag(c, 'T'));
    if (termPref) return { clip: toObj(termPref), reason: 'term-arr-match' };
    const fb = list.find(c => !hasFlag(c, '2')) || list[0];
    return { clip: toObj(fb), reason: 'arr-fallback-match' };
  }

  const nonTerm = list.filter(c => !hasFlag(c, 'T'));
  if (nonTerm.length) {
    const byDir = nonTerm.find(c => normDest && String(c[2] || '').split('|').includes(normDest) && !hasFlag(c, '2'))
      || nonTerm.find(c => !hasFlag(c, '2'))
      || nonTerm[0];
    return { clip: toObj(byDir), reason: 'arr-match' };
  }
  const fb = list.find(c => !hasFlag(c, '2')) || list[0];
  return { clip: toObj(fb), reason: 'arr-fallback-match' };
}
'''
    with open(OUT_JS, 'w', encoding='utf-8', newline='\n') as f:
        f.write(js + "\nif (typeof module !== 'undefined' && module.exports) module.exports = { PA_DATA, PA_LINE_ALIASES, PA_LINE_DIR_INTROS, paNormStation, paPickClip };\n")
    print(f'[pa-manifest] wrote {OUT_JS} ({round(os.path.getsize(OUT_JS)/1024, 1)} KB, clips={clip_count})')

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--import-line', nargs=2, metavar=('LINE', 'SOURCE_DIR'),
                      help='Import paired 下一站/到站 folders, preserving all other lines and runtime code')
    mode.add_argument('--recut-station', nargs=3, metavar=('LINE', 'STATION', 'SOURCE_FILE'),
                      help='Rebuild a station pair from its checked source hash and recorded time ranges')
    mode.add_argument('--apply-overrides', action='store_true',
                      help='Validate local override receipts and update only existing PA_DATA')
    parser.add_argument('--source-root', default=SRC_ROOT, help='Original all-line CSV/MP3 source directory')
    parser.add_argument('--ffmpeg', help='MP3 decoder executable for --import-line')
    args = parser.parse_args()
    SRC_ROOT = args.source_root
    if args.import_line:
        import_line_source(*args.import_line, ffmpeg=args.ffmpeg)
    elif args.recut_station:
        recut_station(*args.recut_station, ffmpeg=args.ffmpeg)
    elif args.apply_overrides:
        apply_overrides()
    else:
        sync_mp3_files()
        build_manifest()
