from pydantic import BaseModel, Field
from typing import Any, Dict, List, Optional


class NLPRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=10000)
    language_hint: Optional[str] = None


class NLPEntities(BaseModel):
    duration: Optional[str] = None
    affectedCount: Optional[str] = None
    equipment: Optional[str] = None
    urgencyMarkers: List[str] = Field(default_factory=list)


class NLPResponse(BaseModel):
    language: str
    category: str
    department: str
    departmentId: str
    priority: str
    priorityReason: str
    location: str = ""
    summary: str
    summaryTamil: str
    confidence: float
    entities: NLPEntities
    suggestedOfficerRole: str = "Assistant Engineer"
    estimatedDays: int = 3
    isLowConfidence: bool = False
    clarificationQuestions: List[str] = Field(default_factory=list)
    engine: str = "fastapi-multilingual-nlp"


class DuplicateCandidateInput(BaseModel):
    id: str
    track_id: Optional[str] = None
    text: str
    summary: str = ""
    category: str = ""
    district: str = ""
    address: str = ""
    status: str = "Submitted"
    lat: Optional[float] = None
    lng: Optional[float] = None
    created_at: str = ""


class DuplicateRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=10000)
    category: str = ""
    district: str = ""
    lat: Optional[float] = None
    lng: Optional[float] = None
    candidates: List[DuplicateCandidateInput] = Field(default_factory=list)


class GeoPointInput(BaseModel):
    id: str
    lat: float = Field(..., ge=-90, le=90)
    lng: float = Field(..., ge=-180, le=180)
    category: str = "Other"
    district: str = "Unknown"
    ward: str = ""
    priority: str = "Medium"
    status: str = "Submitted"


class HotspotRequest(BaseModel):
    points: List[GeoPointInput] = Field(default_factory=list)
    eps_km: float = Field(default=1.0, gt=0.05, le=25.0)
    min_samples: int = Field(default=2, ge=2, le=50)


class HistoryPoint(BaseModel):
    date: str
    count: float = Field(..., ge=0)


class ForecastRequest(BaseModel):
    history: List[HistoryPoint] = Field(default_factory=list)
    horizon_days: int = Field(default=7, ge=1, le=30)
    scope_type: str = "city"
    scope_value: str = "All"


class VisionRequest(BaseModel):
    image_base64: Optional[str] = None
    before_image_base64: Optional[str] = None
    expected_category: str = ""


class VoiceRequest(BaseModel):
    audio_base64: Optional[str] = None
    filename: str = "audio.webm"
    language_hint: str = "auto"


class ModelMetricsResponse(BaseModel):
    runs: List[Dict[str, Any]]
    engine_status: Dict[str, Any]
