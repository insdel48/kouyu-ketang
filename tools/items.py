# data/book.json 里每一句要读的英文 -> 音频文件名。网页 js/data.js 里的 lineKey/wordKey 必须和这里一致。
import re

def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')

def audio_items(book):
    cast = book['cast']
    items = {}
    def add(key, text, who):
        c = cast.get(who) or cast['Teacher']
        items[key] = (text, c['voice'], c['style'])
    for u in book['units']:
        for les in u['lessons']:
            for i, ln in enumerate(les['lines']):
                add(f"{les['id']}-{i}", ln['en'], ln.get('who') or 'Teacher')
        for w in u.get('words', []):
            add('w-' + slug(w['en']), w['en'], 'Teacher')
            if w.get('ex'):
                add('x-' + slug(w['en']), w['ex'], 'Teacher')
    return items
