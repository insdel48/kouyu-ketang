# 扫描本是较早的印次，有几处字和 2026 版不同。按 tools/patches.json 在原图上贴补丁：
# 找到那一行字（文字识别），用周围底色盖住，写上 2026 版的字。输出 tools/book-src/patch/NN.webp，加密时优先用它。
# patches.json：{"页码": [{"line": "识别出的那一行原文", "nth": 同样的行有几处时取第几处（从上往下，0 起）, "text": "新版文字", "grow": 允许变宽的倍数}]}
# 可选：text 里用 \n 分行；px 指定字号；bubble 画新白气泡（cover 多盖住旧气泡边）；down 从原位置往下排
# 用法：python3 tools/book-patch.py
import json, os, subprocess, statistics
from PIL import Image, ImageDraw, ImageFont
SRC = 'tools/book-src'
patches = json.load(open('tools/patches.json'))
os.makedirs(f'{SRC}/patch', exist_ok=True)
for f in os.listdir(f'{SRC}/patch'):
    if f[:2].isdigit() and str(int(f[:2])) not in patches: os.remove(f'{SRC}/patch/{f}')
FONT = '/System/Library/Fonts/Supplemental/Comic Sans MS.ttf'
pages = sorted(int(p) for p in patches)
r = subprocess.run(['swift', 'tools/ocr.swift', *[f'{SRC}/web/{n:02d}.webp' for n in pages]], capture_output=True, text=True, check=True)
ocr = {json.loads(l)['file']: json.loads(l) for l in r.stdout.splitlines() if l.strip()}
for n in pages:
    f = f'{SRC}/web/{n:02d}.webp'
    im = Image.open(f).convert('RGB'); W, H = im.size; d = ImageDraw.Draw(im)
    lines = ocr[f]['lines']
    for p in patches[str(n)]:
        hits = sorted([l for l in lines if l['text'].strip() == p['line'].strip()], key=lambda l: (l['y'], l['x']))
        if 'nth' in p: hits = hits[p['nth']:p['nth'] + 1]
        if len(hits) != 1: raise SystemExit(f'第 {n} 页找不到唯一的一行“{p["line"]}”：{[l["text"] for l in lines]}')
        l = hits[0]
        x0, y0 = int(l['x'] * W) - 4, int(l['y'] * H) - 3
        x1, y1 = int((l['x'] + l['w']) * W) + 4, int((l['y'] + l['h']) * H) + 3
        # 底色：取框外一圈像素的中位数
        ring = [im.getpixel((x, y)) for x in range(max(0, x0 - 3), min(W, x1 + 3), 3) for y in (max(0, y0 - 3), min(H - 1, y1 + 3))]
        bg = tuple(int(statistics.median(c[i] for c in ring)) for i in range(3))
        # 字色：框内最暗的一批像素
        inside = sorted((im.getpixel((x, y)) for x in range(x0, x1, 2) for y in range(y0, y1, 2)), key=sum)
        ink = tuple(int(statistics.median(c[i] for c in inside[:max(5, len(inside) // 12)])) for i in range(3))
        txt = p['text'].split('\n')
        size = p.get('px') or int((y1 - y0) * 0.92)
        font = ImageFont.truetype(FONT, size)
        maxw = (x1 - x0) * p.get('grow', 1.25)
        while max(d.textlength(t, font=font) for t in txt) > maxw and size > 10:
            size -= 1; font = ImageFont.truetype(FONT, size)
        tw = max(d.textlength(t, font=font) for t in txt); lh = size * 1.2; th = lh * len(txt)
        cx = (x0 + x1) / 2 if p.get('align') == 'center' else x0 + max(tw, x1 - x0) / 2
        cy = (y0 + y1) / 2 if not p.get('down') else y0 + th / 2
        nx0, nx1 = min(x0, cx - tw / 2 - 4), max(x1, cx + tw / 2 + 4)
        ny0, ny1 = min(y0, cy - th / 2 - 2), max(y1, cy + th / 2 + 2)
        if p.get('bubble'):  # 原来的气泡装不下：画一个新的白气泡盖住旧的
            ex = p.get('cover', [0, 0, 0, 0])  # 再多盖住旧气泡的边：左、上、右、下（像素）
            d.rectangle([x0 - ex[0], y0 - ex[1], x1 + ex[2], y1 + ex[3]], fill=bg)
            d.rounded_rectangle([nx0 - 10, ny0 - 8, nx1 + 10, ny1 + 8], radius=22, fill=(255, 255, 255), outline=(40, 40, 40), width=3)
        else:
            ex = p.get('cover', [0, 0, 0, 0])
            d.rectangle([min(nx0, x0 - ex[0]), min(ny0, y0 - ex[1]), max(nx1, x1 + ex[2]), max(ny1, y1 + ex[3])], fill=bg)
        for i, t in enumerate(txt):
            d.text((cx, cy - th / 2 + lh * (i + 0.5)), t, font=font, fill=ink, anchor='mm')
    im.save(f'{SRC}/patch/{n:02d}.webp', 'WEBP', quality=80, method=6)
    print('补丁', n, [p['text'] for p in patches[str(n)]])
