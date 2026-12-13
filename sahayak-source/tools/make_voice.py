"""Records Sahayak's lines with Kokoro (open-source, runs on your computer, no API key).

    pip install kokoro-onnx soundfile        # also needs ffmpeg
    Download kokoro-v1.0.onnx and voices-v1.0.bin from
    https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0
    python make_voice.py path/to/model-folder
"""
import json, pathlib, subprocess, sys, tempfile
import soundfile as sf
from kokoro_onnx import Kokoro

ROOT = pathlib.Path(__file__).resolve().parent.parent / "web" / "src"
models = pathlib.Path(sys.argv[1])
kokoro = Kokoro(str(models / "kokoro-v1.0.onnx"), str(models / "voices-v1.0.bin"))
VOICES = {"en": ("af_heart", "en-us", 0.95), "hi": ("hf_alpha", "hi", 0.95)}
out = ROOT / "assets" / "voice"
out.mkdir(parents=True, exist_ok=True)

for key, texts in json.loads((ROOT / "lib" / "phrases.json").read_text(encoding="utf-8")).items():
    for lang, (voice, code, speed) in VOICES.items():   # Hinglish plays the Hindi recording
        line = texts[lang].replace("108", "1 0 8" if lang == "en" else "एक शून्य आठ").replace("SOS", "S O S").replace("14416", "1 4 4 1 6" if lang == "en" else "एक चार चार एक छह")
        samples, rate = kokoro.create(line, voice=voice, speed=speed, lang=code)
        with tempfile.NamedTemporaryFile(suffix=".wav") as wav:
            sf.write(wav.name, samples, rate)
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav.name, "-ac", "1", "-b:a", "40k",
                            str(out / f"{lang}-{key}.mp3")], check=True)
        print(lang, key, f"{len(samples) / rate:.1f}s")
