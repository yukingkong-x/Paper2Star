"""
构建期：把内置星卡的故事与题目预先合成为 mp3。

为什么需要这一步：
  浏览器 speechSynthesis 走 Windows 系统语音（SAPI）输出，常被路由到「默认通信设备」，
  与网页音效（WebAudio / HTMLAudioElement → 默认播放设备）不是同一条路，
  于是出现「音效听得到、讲故事听不到」。预置 mp3 走 new Audio()，与音效同路，
  不依赖系统语音输出设备，也不需要后端 / 云端 TTS / 真人录音。

运行： python scripts/build_voice.py
产物： public/assets/audio/voice/<cardId>-s<n>.mp3 / <cardId>-q<n>.mp3
       src/content/voiceManifest.json（前端只播清单里存在的文件，避免 404 失败请求）
真人录音（segment.audio）优先级仍高于这里生成的预置语音，志愿者录音可逐张替换。
"""
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / 'src/content/starcards.json'
OUT = ROOT / 'public/assets/audio/voice'
MANIFEST = ROOT / 'src/content/voiceManifest.json'

NUM = ['一', '二', '三', '四']


def quiz_text(q: dict) -> str:
    """与 src/interaction/storyActions.ts 的 readQuiz() 拼法保持一致"""
    parts = []
    for i, o in enumerate(q.get('options', [])):
        n = NUM[i] if i < len(NUM) else i + 1
        parts.append(f"第{n}个，{o['label']}。")
    return q['question'] + ''.join(parts)


def entries():
    cards = json.loads(SRC.read_text(encoding='utf-8'))['cards']
    for c in cards:
        cid = c['id']
        for i, s in enumerate(c.get('segments', []), 1):
            yield f'{cid}-s{i}.mp3', s['speech']
        for i, q in enumerate(c.get('quiz', []), 1):
            yield f'{cid}-q{i}.mp3', quiz_text(q)


def main():
    import comtypes.client
    from comtypes.gen import SpeechLib
    import imageio_ffmpeg

    ff = imageio_ffmpeg.get_ffmpeg_exe()
    OUT.mkdir(parents=True, exist_ok=True)

    voice = comtypes.client.CreateObject('SAPI.SpVoice')
    # 慢一点、音量给满（前端 a.volume=0.9 再统一收），像睡前故事
    voice.Rate = -2
    voice.Volume = 100
    vs = voice.GetVoices()
    picked = None
    for i in range(vs.Count):
        v = vs.Item(i)
        desc = v.GetDescription()
        if 'ZH-CN' in str(v.Id).upper() or 'CHINESE' in desc.upper():
            voice.Voice = v
            picked = desc
            break
    if not picked:
        raise RuntimeError('系统里没有中文语音音色，无法生成预置语音')
    print(f'voice: {picked} | rate={voice.Rate} | format=16kHz 16bit mono')

    files = []
    for name, text in entries():
        wav = OUT / (name[:-4] + '.wav')
        stream = comtypes.client.CreateObject('SAPI.SpFileStream')
        stream.Format.Type = SpeechLib.SAFT16kHz16BitMono
        stream.Open(str(wav), SpeechLib.SSFMCreateForWrite)
        voice.AudioOutputStream = stream
        try:
            voice.Speak(text)
        finally:
            voice.AudioOutputStream = None
            stream.Close()
        mp3 = OUT / name
        subprocess.run(
            [ff, '-y', '-loglevel', 'error', '-i', str(wav),
             '-codec:a', 'libmp3lame', '-b:a', '48k', '-ac', '1', str(mp3)],
            check=True,
        )
        wav.unlink(missing_ok=True)
        files.append(name)
        print(f'  {name}  {mp3.stat().st_size // 1024} KB  <- {len(text)} 字')

    MANIFEST.write_text(json.dumps({
        'generatedBy': 'scripts/build_voice.py',
        'voice': picked,
        'files': files,
    }, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

    total = sum((OUT / f).stat().st_size for f in files)
    print(f'done: {len(files)} files, {total / 1024 / 1024:.2f} MB -> {MANIFEST}')


if __name__ == '__main__':
    main()
