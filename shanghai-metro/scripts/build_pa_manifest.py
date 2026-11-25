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

SRC_ROOT = r'E:\BaiduNetdiskDownload\上海地铁报站音频_切分整理'
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
DEST_AUDIO = os.path.join(REPO_ROOT, 'pa_audio')
OUT_JS = os.path.join(REPO_ROOT, 'shanghai-metro', 'parts', '61_pa_manifest.js')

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

def build_manifest():
    csv_path = os.path.join(SRC_ROOT, '全线报站切分清单.csv')
    rows = list(csv.DictReader(open(csv_path, encoding='utf-8-sig')))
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

    js = '''/* =====================================================================
   上海地铁全线真声报站音频清单（由 scripts/build_pa_manifest.py 从 CSV 自动生成）
   条目格式：[相对路径, 时长秒, 终点方向, 标志(T终到/D大站车/L左/R右/B双侧/2备用)]
   ===================================================================== */
const PA_LINE_ALIASES = {
  '2': { '浦东1号2号航站楼': '浦东国际机场', '浦东南路': '东昌路', '国家会展中心': '徐泾东' },
  '4': { '向城路': '浦电路' },
  '9': { '上海松江站': '松江南站' },
  '15': { '景洪路': '华泾西' }
};

function paNormStation(lineBadge, zh) {
  const s = String(zh || '').trim();
  const map = PA_LINE_ALIASES[String(lineBadge || '')];
  return (map && map[s]) ? map[s] : s;
}

const PA_DATA = ''' + json.dumps(manifest, ensure_ascii=False, separators=(',', ':')) + ''';

/**
 * 为指定站台、事件与开行终点匹配最合适的真实报站 MP3。
 * @param {string} lineBadge  线路编号（'1'..'18','3/4' 等）
 * @param {string} stationZh  站名
 * @param {'next'|'arr'} kind 类型：'next' 下一站预告 / 'arr' 到站广播
 * @param {object} [opts]     { destZh, isTerm, isLoop, isExpress, allowMismatch }
 * @returns {{ clip: {f,dur,dir,flags,door,needTermSuffix}|null, reason: string }}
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
    return { f: c[0], dur: c[1], dir: c[2], flags: fl, door, needTermSuffix: false };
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
    const fb = isTerm
      ? (pool.find(c => hasFlag(c, 'T') && !hasFlag(c, '2')) || pool.find(c => hasFlag(c, 'T')) || pool.find(c => !hasFlag(c, '2')) || pool[0])
      : (pool.find(c => !hasFlag(c, 'T') && !hasFlag(c, '2')) || pool.find(c => !hasFlag(c, 'T')) || pool.find(c => !hasFlag(c, '2')) || pool[0]);
    return { clip: toObj(fb), reason: 'station-next-match' };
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
    with open(OUT_JS, 'w', encoding='utf-8') as f:
        f.write(js + "\nif (typeof module !== 'undefined' && module.exports) module.exports = { PA_DATA, PA_LINE_ALIASES, paNormStation, paPickClip };\n")
    print(f'[pa-manifest] wrote {OUT_JS} ({round(os.path.getsize(OUT_JS)/1024, 1)} KB, clips={clip_count})')

if __name__ == '__main__':
    sync_mp3_files()
    build_manifest()
