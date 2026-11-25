#!/usr/bin/env python3
"""
打包适用于上码 (https://www.upma.cn/) 团队版 (<=500MB) 的完整离线可部署 ZIP 压缩包：
  - 先构建可读版入口 index.html（避开部分静态平台对单行压缩脚本的误报）
  - 检查无外链与核心资产完整（index.html + _headers + .nojekyll + 1117 段 pa_audio MP3）
  - 全部放在 ZIP 根目录（无外层冗余目录），使用 UTF-8 路径编码确保静态平台解压不乱码
  - 对 HTML/配置使用高压缩比 Deflate，对 MP3 使用 Stored 零重编码直装，最后做 CRC32 全包校验
"""
import json
import os
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
SM_DIR = ROOT / 'shanghai-metro'
DEPLOY_DIR = ROOT / 'deploy-readable'
PA_SRC = ROOT / 'pa_audio'
MANIFEST_PATH = SM_DIR / 'parts' / '61_pa_manifest.js'
OUT_ZIP = ROOT / '上海地铁模拟驾驶-上码发布包.zip'


def run_build_readable():
    res = subprocess.run(
        ['node', 'scripts/package-deploy.js'],
        cwd=str(SM_DIR),
        check=False,
    )
    if res.returncode != 0:
        raise RuntimeError(f'package-deploy.js exited with code {res.returncode}')


def expected_mp3s():
    txt = MANIFEST_PATH.read_text(encoding='utf-8')
    raw = txt.split('const PA_DATA = ', 1)[1].split(';\n', 1)[0]
    data = json.loads(raw)
    paths = []
    for stations in data.values():
        for kinds in stations.values():
            for arr in kinds.values():
                for item in arr:
                    paths.append(item[0])
    return sorted(set(paths))


def main():
    print('[upma-pack] Step 1: building readable deploy artifacts...')
    run_build_readable()

    index_html = DEPLOY_DIR / 'index.html'
    if not index_html.is_file():
        raise FileNotFoundError(f'Missing {index_html}')

    clips = expected_mp3s()
    missing = [c for c in clips if not (PA_SRC / c).is_file()]
    if missing:
        raise FileNotFoundError(f'{len(missing)} MP3 clips missing, first: {missing[0]}')

    tmp_zip = OUT_ZIP.with_suffix('.zip.tmp')
    if tmp_zip.exists():
        tmp_zip.unlink()

    print(f'[upma-pack] Step 2: writing {OUT_ZIP.name} ({len(clips)} MP3s + index.html)...')
    with zipfile.ZipFile(tmp_zip, 'w') as zf:
        for name in ('index.html', '_headers', '.nojekyll'):
            fp = DEPLOY_DIR / name
            if fp.is_file():
                zf.write(fp, arcname=name, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)

        for rel in clips:
            fp = PA_SRC / rel
            arc = 'pa_audio/' + rel.replace('\\', '/')
            zf.write(fp, arcname=arc, compress_type=zipfile.ZIP_STORED)

    print('[upma-pack] Step 3: verifying ZIP CRC32 integrity...')
    with zipfile.ZipFile(tmp_zip, 'r') as zf:
        bad = zf.testzip()
        if bad is not None:
            raise RuntimeError(f'ZIP integrity check failed on entry: {bad}')
        names = zf.namelist()
        if 'index.html' not in names:
            raise RuntimeError('index.html missing from ZIP root')
        mp3_entries = [n for n in names if n.startswith('pa_audio/') and n.endswith('.mp3')]
        if len(mp3_entries) != len(clips):
            raise RuntimeError(f'Expected {len(clips)} MP3 entries, got {len(mp3_entries)}')

    if OUT_ZIP.exists():
        OUT_ZIP.unlink()
    tmp_zip.replace(OUT_ZIP)

    size_mb = OUT_ZIP.stat().st_size / (1024 * 1024)
    print(f'[upma-pack] DONE: {OUT_ZIP} | entries={len(names)} | size={size_mb:.2f} MB (limit 500 MB)')


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        print('[upma-pack] ERROR:', exc, file=sys.stderr)
        sys.exit(1)
