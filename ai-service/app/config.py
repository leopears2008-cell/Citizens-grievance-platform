"""Configuration for THEERVU AI 2.0 FastAPI microservice (CPU-first, lazy-loading)."""
import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    app_name: str = "THEERVU AI Microservice"
    version: str = "2.0.0"
    service_token: str = os.getenv("AI_SERVICE_TOKEN", "").strip()
    enable_sentence_transformers: bool = os.getenv("ENABLE_SENTENCE_TRANSFORMERS", "false").lower() == "true"
    embedding_model_name: str = os.getenv("EMBEDDING_MODEL_NAME", "sentence-transformers/all-MiniLM-L6-v2")
    enable_yolo: bool = os.getenv("ENABLE_YOLO", "false").lower() == "true"
    yolo_model_path: str = os.getenv("YOLO_MODEL_PATH", "yolov8n.pt")
    enable_whisper: bool = os.getenv("ENABLE_WHISPER", "false").lower() == "true"
    whisper_model_size: str = os.getenv("WHISPER_MODEL_SIZE", "tiny")
    model_cache_dir: str = os.getenv("MODEL_CACHE_DIR", os.path.join(os.path.dirname(__file__), "..", "model_artifacts"))


settings = Settings()
