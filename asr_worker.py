import sys
import json
import os
from faster_whisper import WhisperModel

# Keep Whisper model warm in memory for accurate CN/EN bilingual speech recognition
MODEL_SIZE = os.environ.get("AETHER_WHISPER_MODEL", "small")
model = WhisperModel(MODEL_SIZE, device="cpu", compute_type="int8")
sys.stdout.write(json.dumps({"ready": True, "model": MODEL_SIZE}) + "\n")
sys.stdout.flush()

for raw in sys.stdin:
    line = raw.strip()
    if not line:
        continue
    try:
        req = json.loads(line)
        wav_path = req.get("path", "")
        if not wav_path or not os.path.exists(wav_path):
            resp = {"ok": False, "error": "audio file missing"}
        else:
            segments, info = model.transcribe(
                wav_path,
                language=None,
                vad_filter=True,
                vad_parameters={"min_silence_duration_ms": 500, "speech_pad_ms": 300},
                beam_size=5,
                hotwords="摩根 英语 英文 中文 语音 换装 看书 喝茶 咖啡 代码 电脑 Morgan Master English",
                condition_on_previous_text=False,
            )
            text = "".join(seg.text for seg in segments).strip()
            sys.stderr.write(f"[asr] lang={info.language} ({info.language_probability:.2f}) text={text}\n")
            sys.stderr.flush()
            resp = {"ok": True, "text": text, "language": info.language}
    except Exception as e:
        resp = {"ok": False, "error": str(e)}
    sys.stdout.write(json.dumps(resp, ensure_ascii=False) + "\n")
    sys.stdout.flush()
