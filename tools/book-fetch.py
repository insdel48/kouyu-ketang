# 下载课本 57 页高清图到 tools/book-src/raw/NN.webp（不进仓库），再压成网页用的 tools/book-src/web/NN.webp。
# 地址清单 tools/book-src/pages.json 由 Codex 从翻页电子书里收集：[{page, file}]
# 用法：python3 tools/book-fetch.py
import json, os, subprocess
from PIL import Image
src = 'tools/book-src'
pages = json.load(open(f'{src}/pages.json'))
assert len(pages) == 57, len(pages)
os.makedirs(f'{src}/raw', exist_ok=True); os.makedirs(f'{src}/web', exist_ok=True)
for p in pages:
    n = p['page']; raw = f'{src}/raw/{n:02d}.webp'
    if not os.path.exists(raw) or os.path.getsize(raw) < 10000:
        url = f"https://img3.flbook.com.cn/upcreate/861630/{p['file']}/imageMogr2/thumbnail/x3000%3E/format/webp/b/2497993"
        subprocess.run(['curl', '-s', '-f', '--retry', '3', '-o', raw, url], check=True)
    im = Image.open(raw).convert('RGB')
    if im.height != 2000: print('size', n, im.size)
    im = im.resize((1414, 2000), Image.LANCZOS) if im.size != (1414, 2000) else im
    im.save(f'{src}/web/{n:02d}.webp', 'WEBP', quality=74, method=6)
    print(n, os.path.getsize(raw), os.path.getsize(f'{src}/web/{n:02d}.webp'), flush=True)
