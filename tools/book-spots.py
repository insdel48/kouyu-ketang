# 自动生成课本每页的可点区域初稿：文字识别找到每行英文的位置 → 和课文句子、单词对上 → 输出 tools/spots-auto.json，
# 并画出核对图 tools/book-src/check/NN.png（框 + 对应的句子），供逐页人工核对后写进 tools/spots.json。
# 用法：python3 tools/book-spots.py [只做这些页,逗号分隔]
import json, os, re, subprocess, sys, difflib
from PIL import Image, ImageDraw, ImageFont

SRC = 'tools/book-src'
book = json.load(open('data/book.json'))
only = set(int(x) for x in sys.argv[1].split(',')) if len(sys.argv) > 1 else None

def slug(s): return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')
NUMW = 'zero one two three four five six seven eight nine ten'.split()
def norm(s):
    s = re.sub(r'\b(10|[0-9])\b', lambda m: NUMW[int(m.group())], s.lower().replace('’', "'"))
    return re.sub(r'[^a-z]', '', s)

# 电子书页码 → 单元（按目录：印刷页 = 电子书页 − 3）
RANGES = [('u1', 4, 11), ('u2', 12, 19), ('u3', 20, 27), ('r1', 28, 28), ('u4', 29, 36), ('u5', 37, 44), ('u6', 45, 53), ('r2', 54, 54)]
def unit_of(n):
    for u, a, b in RANGES:
        if a <= n <= b: return u
    return None

units = {u['id']: u for u in book['units']}
who = {f"{les['id']}-{i}": ln['who'] for u in book['units'] + [{'lessons': book.get('extra', [])}] for les in u['lessons'] for i, ln in enumerate(les['lines'])}
def candidates(n):
    u = unit_of(n)
    out = []
    pool = [units[u]] if u else book['units']
    for un in pool + [{'lessons': book.get('extra', [])}]:
        for les in un['lessons']:
            for i, ln in enumerate(les['lines']):
                out.append((f"{les['id']}-{i}", ln['en']))
    for un in (book['units'] if (n == 57 or u in ('r1', 'r2')) else pool):
        for w in un.get('words', []):
            out.append(('w-' + slug(w['en']), w['en']))
    seen = set()
    return [c for c in out if not (c[0] in seen or seen.add(c[0]))]

def ocr(paths):
    r = subprocess.run(['swift', 'tools/ocr.swift', *paths], capture_output=True, text=True, check=True)
    return {json.loads(l)['file']: json.loads(l) for l in r.stdout.splitlines() if l.strip()}

pages = [n for n in range(1, 58) if not only or n in only]
def img(n):
    p = f'{SRC}/patch/{n:02d}.webp'
    return p if os.path.exists(p) else f'{SRC}/web/{n:02d}.webp'
files = [img(n) for n in pages]
res = ocr(files)
fixes = json.load(open('tools/spots-fix.json')) if os.path.exists('tools/spots-fix.json') else {}
auto = json.load(open('tools/spots-auto.json')) if os.path.exists('tools/spots-auto.json') else {}
os.makedirs(f'{SRC}/check', exist_ok=True)
font = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf', 22)

def blocks_of(lines):
    # 把同一个气泡/同一段的几行并成一块：上下挨着、左右有重叠
    parent = list(range(len(lines)))
    def find(i):
        while parent[i] != i: parent[i] = parent[parent[i]]; i = parent[i]
        return i
    for i, a in enumerate(lines):
        for j, b in enumerate(lines):
            if j <= i: continue
            top, bot = (a, b) if a['y'] <= b['y'] else (b, a)
            gap = bot['y'] - (top['y'] + top['h'])
            ov = min(a['x'] + a['w'], b['x'] + b['w']) - max(a['x'], b['x'])
            if -top['h'] < gap < top['h'] * 1.3 and ov > -0.01: parent[find(i)] = find(j)
    groups = {}
    for i in range(len(lines)): groups.setdefault(find(i), []).append(i)
    return [sorted(g, key=lambda i: lines[i]['y']) for g in groups.values()]

for n, f in zip(pages, files):
    lines = [l for l in res[f]['lines'] if re.search('[A-Za-z]', l['text'])]
    # 所有可能的“连续几行”（同一块内）
    spans = []
    for g in blocks_of(lines):
        for i in range(len(g)):
            for j in range(i, min(i + 4, len(g))):
                idx = g[i:j + 1]
                spans.append({'idx': idx, 'text': ' '.join(lines[k]['text'] for k in idx),
                              'y': lines[idx[0]]['y'], 'x': min(lines[k]['x'] for k in idx)})
    spans.sort(key=lambda sp: (round(sp['y'] / 0.05), sp['x']))
    used = set(); spots = []
    def take(keys, sp, r):
        seg = [lines[k] for k in sp['idx']]
        x0 = min(l['x'] for l in seg); y0 = min(l['y'] for l in seg)
        x1 = max(l['x'] + l['w'] for l in seg); y1 = max(l['y'] + l['h'] for l in seg)
        used.update(sp['idx'])
        spots.append({'k': keys[0] if len(keys) == 1 else keys, 'b': [round(x0, 4), round(y0, 4), round(x1 - x0, 4), round(y1 - y0, 4)], 'ocr': sp['text'], 'r': round(r, 2)})
    cands = candidates(n)
    order = {k: i for i, (k, _) in enumerate(cands)}
    lesson = lambda k: k.rsplit('-', 1)[0] if not k.startswith('w-') else 'w'
    text_of = dict(cands)
    # 可对应的单位：一句，或同一段里同一个人连着说的 2–4 句（一个气泡里好几句）
    items = [[k] for k, _ in cands]
    keys = [k for k, _ in cands if not k.startswith('w-')]
    for i in range(len(keys)):
        for j in range(i + 1, min(i + 4, len(keys))):
            grp = keys[i:j + 1]
            if len({lesson(k) for k in grp}) == 1 and len({who.get(k) for k in grp}) == 1: items.append(grp)
    pairs = []
    for it in items:
        t = norm(' '.join(text_of[k] for k in it))
        for si, sp in enumerate(spans):
            r = difflib.SequenceMatcher(None, t, norm(sp['text'])).ratio()
            if r >= 0.84: pairs.append((r, it, si))
    # 同样的话在几段课文里都有（Yes, I do.）：看这一页主要是哪段课文
    votes = {}
    for r, it, si in pairs:
        same = [k for k in text_of if norm(text_of[k]) == norm(' '.join(text_of[x] for x in it))]
        if len(same) == 1 and r >= 0.9: votes[lesson(it[0])] = votes.get(lesson(it[0]), 0) + 1
    # 有歧义的话只留给这一页得票最多的那段课文
    def best_lesson(t):
        ls = sorted({lesson(k) for k in text_of if norm(text_of[k]) == t}, key=lambda l: (-votes.get(l, 0), min(order[k] for k in text_of if lesson(k) == l)))
        return ls[0]
    def allowed(it):
        if len(it) > 1: return True
        t = norm(text_of[it[0]])
        same = [k for k in text_of if norm(text_of[k]) == t]
        return len(same) == 1 or lesson(it[0]) == best_lesson(t)
    pairs = [p for p in pairs if allowed(p[1])]
    pairs.sort(key=lambda p: (-round(p[0], 2), len(p[1]), -votes.get(lesson(p[1][0]), 0), order[p[1][0]], p[2]))
    done = set()
    for r, it, si in pairs:
        sp = spans[si]
        if used & set(sp['idx']) or done & set(it): continue
        take(it, sp, r); done.update(it)
    # 重复出现的句子（儿歌里唱两遍）也能点
    for r, it, si in sorted(pairs, key=lambda p: p[2]):
        sp = spans[si]
        if r >= 0.92 and not used & set(sp['idx']) and done >= set(it): take(it, sp, r)
    # 人工修正（tools/spots-fix.json）：识别错的字指给某句（ocr 可以是几行），去掉错配的，或直接给框
    for fx in fixes.get(str(n), []):
        if 'drop' in fx:
            spots[:] = [sp for sp in spots if (sp['k'] if isinstance(sp['k'], str) else '+'.join(sp['k'])) != fx['drop']]
            continue
        if 'b' in fx:
            spots.append({'k': fx['k'], 'b': fx['b'], 'ocr': 'manual', 'r': 1}); continue
        want = fx['ocr'] if isinstance(fx['ocr'], list) else [fx['ocr']]
        idx = []
        for w in want:  # "文字#2" 表示同样的第 3 处（按识别顺序）
            w, _, nth = w.partition('#')
            c = [i for i, l in enumerate(lines) if l['text'].strip() == w]
            if len(c) <= int(nth or 0): print(f'!! 第 {n} 页这次没有识别出“{w}”，这条修正没用上'); idx = None; break
            idx.append(c[int(nth or 0)])
        if idx is None: continue
        for i in idx:  # 这几行原来配给别的句子的，先拿掉
            spots[:] = [sp for sp in spots if not (sp['b'][0] <= lines[i]['x'] + 1e-4 and lines[i]['x'] + lines[i]['w'] <= sp['b'][0] + sp['b'][2] + 1e-4 and sp['b'][1] <= lines[i]['y'] + 1e-4 and lines[i]['y'] + lines[i]['h'] <= sp['b'][1] + sp['b'][3] + 1e-4)]
        take([fx['k']] if isinstance(fx['k'], str) else fx['k'], {'idx': idx, 'text': ' '.join(lines[i]['text'] for i in idx)}, 1)
    left = [l['text'] for k, l in enumerate(lines) if k not in used]
    auto[str(n)] = {'spots': spots, 'unmatched': left}
    im = Image.open(f).convert('RGB'); d = ImageDraw.Draw(im); W, H = im.size
    for s in spots:
        x, y, w, h = s['b']
        d.rectangle([x * W - 6, y * H - 6, (x + w) * W + 6, (y + h) * H + 6], outline=(255, 0, 80), width=4)
        d.text((x * W, (y + h) * H + 6), s['k'] if isinstance(s['k'], str) else '+'.join(s['k']), fill=(255, 0, 80), font=font)
    for l in lines:
        if l['text'] in left:
            d.rectangle([l['x'] * W, l['y'] * H, (l['x'] + l['w']) * W, (l['y'] + l['h']) * H], outline=(0, 120, 255), width=2)
    im.thumbnail((900, 1300)); im.save(f'{SRC}/check/{n:02d}.png')
    print(n, unit_of(n), len(spots), 'spots; unmatched:', left, flush=True)
json.dump(auto, open('tools/spots-auto.json', 'w'), ensure_ascii=False, indent=1)

json.dump({p: [{'k': sp['k'], 'b': sp['b']} for sp in v['spots']] for p, v in auto.items()}, open('tools/spots.json', 'w'), ensure_ascii=False, indent=0)
