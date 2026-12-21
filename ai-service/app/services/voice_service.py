"""Multilingual voice transcription adapter (Whisper lazy-loading + browser fallback)."""
import base64
import os
import tempfile
from typing import Any, Dict, Optional
from ..config import settings
from .nlp_service import detect_language

_whisper_model = None
_whisper_attempted = False


def _load_whisper():
    global _whisper_model, _whisper_attempted
    if _whisper_attempted:
        return _whisper_model
    _whisper_attempted = True
    if not settings.enable_whisper:
        return None
    try:
        import whisper
        _whisper_model = whisper.load_model(settings.whisper_model_size, device="cpu")
    except Exception:
        _whisper_model = None
    return _whisper_model


def transcribe_audio(
    audio_base64: Optional[str],
    filename: str = "audio.webm",
    language_hint: str = "auto",
) -> Dict[str, Any]:
    if not audio_base64:
        return {
            "available": False,
            "engine": "browser-speech-recommended",
            "transcript": "",
            "detected_language": None,
            "message": "No audio payload provided. Citizens can use browser Web Speech API or type directly.",
        }

    model = _load_whisper()
    if model is None:
        return {
            "available": False,
            "engine": "whisper-disabled",
            "transcript": "",
            "detected_language": None,
            "message": (
                "Server-side Whisper transcription is disabled to conserve memory on CPU-first hosts. "
                "Set ENABLE_WHISPER=true after installing openai-whisper, or continue using browser Web Speech API."
            ),
        }

    raw = audio_base64.split(",", 1)[1] if "," in audio_base64 else audio_base64
    suffix = os.path.splitext(filename)[1] or ".webm"
    if suffix not in {".webm", ".wav", ".mp3", ".m4a", ".ogg"}:
        suffix = ".webm"

    tmp_path = None
    try:
        audio_bytes = base64.b64decode(raw)
        if len(audio_bytes) > 10 * 1024 * 1024:
            return {"available": False, "engine": "whisper", "transcript": "", "message": "Audio exceeds 10 MB limit."}
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as f:
            f.write(audio_bytes)
            tmp_path = f.name
        lang_arg = "ta" if language_hint.lower().startswith("ta") else "en" if language_hint.lower().startswith("en") else None
        result = model.transcribe(tmp_path, language=lang_arg, fp16=False)
        transcript = str(result.get("text") or "").strip()
        detected = detect_language(transcript, result.get("language"))
        return {
            "available": True,
            "engine": f"whisper-{settings.whisper_model_size}",
            "transcript": transcript,
            "detected_language": detected,
            "message": "Transcription complete. Please review and edit before submitting.",
        }
    except Exception as exc:
        return {
            "available": False,
            "engine": "whisper-error",
            "transcript": "",
            "detected_language": None,
            "message": f"Transcription failed ({type(exc).__name__}). Use browser voice input or manual text entry.",
        }
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.unlink(tmp_path)
            except OSError:
                pass
