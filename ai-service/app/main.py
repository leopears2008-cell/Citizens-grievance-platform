"""THEERVU AI 2.0 — FastAPI AI Microservice entrypoint."""
import hmac
import json
import os
from fastapi import Depends, FastAPI, Header, HTTPException
from .config import settings
from .schemas.contracts import (
    DuplicateRequest,
    ForecastRequest,
    HotspotRequest,
    ModelMetricsResponse,
    NLPRequest,
    NLPResponse,
    VisionRequest,
    VoiceRequest,
)
from .services.duplicate_service import detect_duplicates
from .services.hotspot_service import analyze_hotspots
from .services.nlp_service import understand_complaint
from .services.prediction_service import forecast_complaint_volume
from .services.vision_service import analyze_evidence
from .services.voice_service import transcribe_audio

app = FastAPI(
    title=settings.app_name,
    version=settings.version,
    description="CPU-first multilingual NLP, duplicate detection, DBSCAN hotspot clustering, forecasting, computer vision, and optional Whisper transcription service.",
)


def verify_service_token(x_ai_service_token: str = Header(default="")) -> None:
    """Require shared secret when AI_SERVICE_TOKEN is configured."""
    if not settings.service_token:
        return
    if not x_ai_service_token or not hmac.compare_digest(x_ai_service_token, settings.service_token):
        raise HTTPException(status_code=401, detail="Invalid AI service token.")


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": settings.version,
        "optional_engines": {
            "sentence_transformers_enabled": settings.enable_sentence_transformers,
            "yolo_enabled": settings.enable_yolo,
            "whisper_enabled": settings.enable_whisper,
        },
    }


@app.post("/internal/nlp/understand", response_model=NLPResponse, dependencies=[Depends(verify_service_token)])
def nlp_understand(req: NLPRequest):
    return understand_complaint(req.text, req.language_hint)


@app.post("/internal/duplicates/detect", dependencies=[Depends(verify_service_token)])
def duplicates_detect(req: DuplicateRequest):
    return detect_duplicates(
        text=req.text,
        category=req.category,
        district=req.district,
        lat=req.lat,
        lng=req.lng,
        candidates=[c.model_dump() for c in req.candidates],
    )


@app.post("/internal/hotspots/cluster", dependencies=[Depends(verify_service_token)])
def hotspots_cluster(req: HotspotRequest):
    return analyze_hotspots(
        points=[p.model_dump() for p in req.points],
        eps_km=req.eps_km,
        min_samples=req.min_samples,
    )


@app.post("/internal/predictions/forecast", dependencies=[Depends(verify_service_token)])
def predictions_forecast(req: ForecastRequest):
    return forecast_complaint_volume(
        history=[h.model_dump() for h in req.history],
        horizon_days=req.horizon_days,
        scope_type=req.scope_type,
        scope_value=req.scope_value,
    )


@app.post("/internal/vision/analyze", dependencies=[Depends(verify_service_token)])
def vision_analyze(req: VisionRequest):
    return analyze_evidence(
        image_base64=req.image_base64,
        before_image_base64=req.before_image_base64,
        expected_category=req.expected_category,
    )


@app.post("/internal/voice/transcribe", dependencies=[Depends(verify_service_token)])
def voice_transcribe(req: VoiceRequest):
    return transcribe_audio(
        audio_base64=req.audio_base64,
        filename=req.filename,
        language_hint=req.language_hint,
    )


@app.get("/internal/models/metrics", response_model=ModelMetricsResponse, dependencies=[Depends(verify_service_token)])
def models_metrics():
    report_path = os.path.join(settings.model_cache_dir, "evaluation_report.json")
    runs = []
    if os.path.exists(report_path):
        try:
            with open(report_path, "r", encoding="utf-8") as f:
                data = json.load(f)
                runs = data if isinstance(data, list) else [data]
        except Exception:
            runs = []
    return {
        "runs": runs,
        "engine_status": {
            "sentence_transformers_enabled": settings.enable_sentence_transformers,
            "yolo_enabled": settings.enable_yolo,
            "whisper_enabled": settings.enable_whisper,
            "model_cache_present": os.path.exists(report_path),
        },
    }
