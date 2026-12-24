"""Offline Sestid X narrator. One TTS context per semantic group, never per slide."""
import hashlib
import json
import os
import random
import re
import sys
import time
from pathlib import Path

os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1",
                  TOKENIZERS_PARALLELISM="false")
import numpy as np
import soundfile as sf
import mlx.core as mx
from mlx_audio.tts.utils import load_model
from mlx_audio.stt import load as load_aligner

SCRIPTS = Path(__file__).resolve().parent
MODELS = SCRIPTS.parent / ".local/qwen"
RATE = 24000


def sha(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def save(path, obj):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n")
    tmp.replace(path)


def load_checked(name, loader):
    folder = MODELS / name
    info = json.loads((SCRIPTS / (name + ".json")).read_text())
    for row in info["siblings"]:
        f = folder / row["rfilename"]
        if not f.is_file() or f.stat().st_size != row["size"]:
            raise ValueError("模型文件缺失，重新执行安装 " + str(f))
    return loader(str(folder))


def run(config):
    if "realign" in config:
        aligner = load_checked("align-weights", load_aligner)
        words = aligner.generate(audio=config["realign"], text=config["text"], language="Chinese")
        save(Path(config["out"]),[dict(text=w.text,startMs=round(w.start_time*1000),
                                      endMs=round(w.end_time*1000)) for w in words])
        return
    cache = Path(config["cache"])
    cache.mkdir(parents=True, exist_ok=True)
    dest = Path(config["dir"])
    dest.mkdir(parents=True, exist_ok=True)
    tts = aligner = None

    def checked_reference(ref):
        name = ref["id"]
        if not re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,39}", name):
            raise ValueError("Invalid reference ID")
        folder = MODELS.parent / "voices" / name
        path = folder / "reference.wav"
        transcript = json.loads((folder / "profile.json").read_text())["text"]
        if sha(path) != ref["sha256"] or hashlib.sha256(transcript.encode()).hexdigest() != ref["textHash"]:
            raise ValueError("参考音色已变化，请重新生成")
        return path, transcript

    groups = []
    for index, prompt in enumerate(config["groups"]):
        ref = prompt.get("reference", config.get("reference"))
        if bool(ref) != bool(config.get("reference")):
            raise ValueError("不允许混合预设与克隆模型")
        if ref:
            path, transcript = checked_reference(ref)
        start = time.monotonic()
        key = prompt["key"]
        if len(key) != 64 or not key.isalnum():
            raise ValueError("Invalid cache key")
        wav = cache / (key + ".wav")
        meta = cache / (key + ".json")
        record = json.loads(meta.read_text()) if meta.is_file() else {}
        reuse = wav.exists() and record.get("digest") == sha(wav)
        if not reuse:
            if tts is None:
                tts = load_checked("base-weights" if ref else "tts-weights", load_model)
            seed = config["seed"]
            random.seed(seed)
            np.random.seed(seed)
            mx.random.seed(seed)
            text = prompt["text"]
            parts = []
            options = dict(text=text, temperature=0.72,
                           max_tokens=min(1200, max(128, len(text)*7+64)))
            if ref:
                generated = tts.generate(**options, lang_code="chinese",
                                         ref_audio=str(path), ref_text=transcript)
            else:
                generated = tts.generate_custom_voice(**options, speaker=config["speaker"],
                                                       language="Chinese", instruct=config["instruct"])
            for r in generated:
                if r.sample_rate != RATE:
                    raise ValueError("Unexpected sample rate")
                parts.append(np.asarray(r.audio, dtype=np.float32).reshape(-1))
            data = np.concatenate(parts)
            peak = float(np.max(np.abs(data)))
            if not np.isfinite(peak) or peak < 0.005 or len(data) < RATE * 0.25:
                raise ValueError("合成信号无效")
            data /= max(1.0, peak / 0.97)
            part = wav.with_suffix(".partial.wav")
            sf.write(part, data, RATE, subtype="PCM_16")
            if aligner is None:
                aligner = load_checked("align-weights", load_aligner)
            words = aligner.generate(audio=str(part), text=text, language="Chinese")
            stamps = [dict(text=w.text, startMs=round(w.start_time*1000),
                           endMs=round(w.end_time*1000)) for w in words]
            if not stamps:
                raise ValueError("未得到字级对齐结果")
            part.replace(wav)
            record = dict(digest=sha(wav), words=stamps, durationMs=round(len(data)/24))
            save(meta,record)
        groups.append(dict(**prompt, **record, reuse=reuse))
        print(ref["id"] if ref else config["speaker"],index+1,record["durationMs"],"ms",
              "cache" if reuse else f"{time.monotonic()-start:.1f}s",flush=True)
    save(dest / "groups.json", groups)


if __name__ == "__main__":
    for task in sys.argv[1:]:
        run(json.loads(Path(task).read_text()))
