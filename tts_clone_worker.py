import sys
import os
import json
import re
import contextlib
import numpy as np
import soundfile as sf

# Redirect library prints to stderr so stdout stays strictly JSON IPC
REAL_STDOUT = sys.stdout
sys.stdout = sys.stderr

from mlx_audio.tts.utils import load_model

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODEL_ID = os.environ.get("AETHER_TTS_CLONE_MODEL", "mlx-community/Qwen3-TTS-12Hz-1.7B-Base-4bit")
REF_AUDIO = os.environ.get(
    "AETHER_TTS_REF_AUDIO",
    os.path.join(BASE_DIR, "assets", "morgan_voice", "morgan_ref_clean.wav"),
)
if not os.path.exists(REF_AUDIO):
    REF_AUDIO = os.path.join(BASE_DIR, "assets", "morgan_voice", "morgan_ref.wav")

REF_TEXT = os.environ.get(
    "AETHER_TTS_REF_TEXT",
    "たとえ臣下であれ、身内であれ、法を破る者は処断します。",
)


def send_json(obj):
    REAL_STDOUT.write(json.dumps(obj, ensure_ascii=False) + "\n")
    REAL_STDOUT.flush()


def clean_tts_text(text: str) -> str:
    # Remove emojis, markdown symbols, parenthetical stage directions
    s = re.sub(r"（[^）]{0,20}）|\([^)]{0,20}\)", "", text)
    s = re.sub(r"[『』「」【】\[\]*_`#~<>]", "", s)
    s = re.sub(r"[\U00010000-\U0010ffff]", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def detect_lang(text: str) -> str:
    if re.search(r"[\u3040-\u30ff]", text):
        return "Japanese"
    if re.search(r"[\u4e00-\u9fff]", text):
        return "Chinese"
    return "English"


def compress_pauses(audio: np.ndarray, sr: int) -> np.ndarray:
    """Trim leading/trailing silence and cap overly long internal pauses (>0.28s -> 0.16s)."""
    if len(audio) < sr * 0.2:
        return audio
    frame = int(sr * 0.02)  # 20ms frames
    n_frames = len(audio) // frame
    if n_frames == 0:
        return audio
    rms = np.sqrt(np.mean(audio[: n_frames * frame].reshape(n_frames, frame) ** 2, axis=1))
    voiced = rms > 0.012
    idx = np.where(voiced)[0]
    if len(idx) == 0:
        return audio
    start_f = max(0, idx[0] - 2)
    end_f = min(n_frames, idx[-1] + 3)
    out_chunks = []
    silent_run = 0
    max_silent = 8  # 8 * 20ms = 160ms max internal pause
    for i in range(start_f, end_f):
        if voiced[i]:
            silent_run = 0
            out_chunks.append(audio[i * frame : (i + 1) * frame])
        else:
            silent_run += 1
            if silent_run <= max_silent:
                out_chunks.append(audio[i * frame : (i + 1) * frame])
    return np.concatenate(out_chunks) if out_chunks else audio


with contextlib.redirect_stdout(sys.stderr):
    model = load_model(MODEL_ID)

send_json({"ready": True, "model": MODEL_ID, "ref": os.path.basename(REF_AUDIO)})

for raw in sys.stdin:
    line = raw.strip()
    if not line:
        continue
    try:
        req = json.loads(line)
        text = clean_tts_text(req.get("text") or "")
        out_path = req.get("out") or ""
        ref_audio = req.get("ref_audio") or REF_AUDIO
        ref_text = req.get("ref_text") or REF_TEXT
        if not text or not out_path:
            resp = {"ok": False, "error": "missing text or out path"}
        elif not os.path.exists(ref_audio):
            resp = {"ok": False, "error": f"ref audio missing: {ref_audio}"}
        else:
            lang = req.get("lang") or detect_lang(text)
            req_speed = float(req.get("speed") or 1.35)
            # CRITICAL: Use x-vector speaker-embedding mode (ref_text=None) for cross-lingual CN/EN
            # so Japanese reference text never leaks Japanese phonology into Chinese/English!
            effective_ref_text = ref_text if lang == "Japanese" else None
            with contextlib.redirect_stdout(sys.stderr):
                results = list(
                    model.generate(
                        text=text,
                        ref_audio=ref_audio,
                        ref_text=effective_ref_text,
                        lang_code=lang,
                        speed=req_speed,
                        temperature=0.6,
                        top_p=0.85,
                        repetition_penalty=1.08,
                        verbose=False,
                    )
                )
            if not results:
                resp = {"ok": False, "error": "empty generation"}
            else:
                audio = np.concatenate([np.array(r.audio, dtype=np.float32) for r in results])
                sr = int(getattr(results[0], "sample_rate", 24000) or 24000)
                audio = compress_pauses(audio, sr)
                sf.write(out_path, audio, sr)
                resp = {"ok": True, "path": out_path, "sr": sr, "lang": lang}
    except Exception as e:
        resp = {"ok": False, "error": str(e)}
    send_json(resp)
