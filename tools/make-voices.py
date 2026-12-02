# 按 data/book.json 的 voices 描述，为每个角色造一段参考声音（tools/voices/<名>.wav），之后所有句子都用它克隆，同一角色音色一致。
# 用法：~/.local/share/uv/tools/mlx-audio/bin/python tools/make-voices.py [只重做这些,逗号分隔]
import json, os, sys, glob, re, difflib, tempfile, shutil
from mlx_audio.tts.utils import load_model
from mlx_audio.tts.generate import generate_audio
from mlx_audio.stt.utils import load_model as load_stt
REF = 'Hello! My name is Sam. I like my new bag, and I can count from one to ten.'
book = json.load(open('data/book.json'))
only = set(sys.argv[1].split(',')) if len(sys.argv) > 1 else None
os.makedirs('tools/voices', exist_ok=True)
model = load_model('mlx-community/Qwen3-TTS-12Hz-1.7B-VoiceDesign-8bit')
stt = load_stt('mlx-community/Qwen3-ASR-1.7B-8bit')
norm = lambda s: re.sub(r'[^a-z]', '', s.lower())
tmp = tempfile.mkdtemp()
for k, desc in book['voices'].items():
    if only and k not in only: continue
    if not only and os.path.exists(f'tools/voices/{k}.wav'): continue
    for attempt in range(4):
        for f in glob.glob(f'{tmp}/*.wav'): os.remove(f)
        generate_audio(text=REF, model=model, instruct=desc, lang_code='english', output_path=tmp, file_prefix='v', audio_format='wav', join_audio=True, verbose=False, max_tokens=600)
        wav = glob.glob(f'{tmp}/*.wav')[0]
        heard = stt.generate(wav, language='English').text.strip()
        sc = difflib.SequenceMatcher(None, norm(REF), norm(heard)).ratio()
        print(k, attempt, round(sc, 2), heard, flush=True)
        if sc > 0.9: break
    shutil.copy(wav, f'tools/voices/{k}.wav')
json.dump({'text': REF}, open('tools/voices/ref.json', 'w'))
