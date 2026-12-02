# 按 data/book.json 生成全部英文读音（用 tools/voices/ 里各角色的参考声音克隆，音色一致），并用语音识别听写核对。
# 用法：~/.local/share/uv/tools/mlx-audio/bin/python tools/tts.py [只做这些 key,逗号分隔]
# 已存在且核对通过的跳过；核对不过的最多试 4 次，结果写到 tools/tts-report.json
import json, os, sys, subprocess, tempfile, glob, time, re, difflib
sys.path.insert(0, os.path.dirname(__file__))
from items import audio_items
from mlx_audio.tts.utils import load_model
from mlx_audio.tts.generate import generate_audio
from mlx_audio.stt.utils import load_model as load_stt

book = json.load(open('data/book.json'))
items = audio_items(book)            # key -> (text, voice)
REF_TEXT = json.load(open('tools/voices/ref.json'))['text']
only = set(sys.argv[1].split(',')) if len(sys.argv) > 1 else None
rep_path = 'tools/tts-report.json'
report = json.load(open(rep_path)) if os.path.exists(rep_path) else {}
out = 'audio'
todo = [k for k in items if (only is None or k in only) and (only is not None or not (
    os.path.exists(f'{out}/{k}.mp3') and report.get(k, {}).get('ok') and report[k].get('text') == items[k][0] and report[k].get('voice') == items[k][1]))]
print('todo', len(todo), 'of', len(items), flush=True)
if not todo: sys.exit(0)
model = load_model('mlx-community/Qwen3-TTS-12Hz-1.7B-Base-8bit')
stt = load_stt('mlx-community/Qwen3-ASR-1.7B-8bit')
NUM = 'zero one two three four five six seven eight nine ten'.split()
def norm(s):
    s = re.sub(r'\d+', lambda m: NUM[int(m.group())] if int(m.group()) <= 10 else m.group(), s.lower())
    return re.sub(r'[^a-z]', '', s)
AF = 'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.08,areverse,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.15,areverse'
tmp = tempfile.mkdtemp(); t0 = time.time()
for i, k in enumerate(todo):
    text, voice = items[k]
    best = None
    for attempt in range(4):
        for f in glob.glob(f'{tmp}/*.wav'): os.remove(f)
        try:
            generate_audio(text=text, model=model, ref_audio=f'tools/voices/{voice}.wav', ref_text=REF_TEXT, lang_code='english', output_path=tmp,
                           file_prefix='x', audio_format='wav', join_audio=True, verbose=False, max_tokens=500)
            wav = sorted(glob.glob(f'{tmp}/*.wav'), key=os.path.getmtime)[-1]
            mp3 = f'{tmp}/try{attempt}.mp3'
            subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-af', AF, '-ac', '1', '-ar', '24000', '-b:a', '48k', mp3], check=True)
            dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp3], capture_output=True, text=True).stdout)
            heard = stt.generate(mp3, language='English').text.strip()
            sc = difflib.SequenceMatcher(None, norm(text), norm(heard)).ratio()
            ok = sc >= 0.85 and 0.25 < dur <= 1.6 + len(text) * 0.12
            if best is None or (ok, sc) > (best[0], best[1]): best = (ok, sc, heard, dur, mp3)
            if ok: break
        except Exception as e:
            print('ERR', k, e, flush=True)
    if best:
        os.replace(best[4], f'{out}/{k}.mp3')
        report[k] = {'ok': best[0], 'score': round(best[1], 2), 'heard': best[2], 'dur': round(best[3], 2), 'text': text, 'voice': voice}
        if not best[0]: print('CHECK', k, text, '->', best[2], round(best[3], 1), flush=True)
    if i % 20 == 0:
        print(i, k, round(time.time() - t0), flush=True); json.dump(report, open(rep_path, 'w'), ensure_ascii=False, indent=0)
json.dump(report, open(rep_path, 'w'), ensure_ascii=False, indent=0)
print('done', round(time.time() - t0), 'bad', sum(1 for k in items if not report.get(k, {}).get('ok')), flush=True)
