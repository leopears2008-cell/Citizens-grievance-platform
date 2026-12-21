"""Unit tests for THEERVU AI 2.0 Python AI services."""
import base64
import io
import os
import sys
from datetime import datetime, timedelta
from PIL import Image

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.services.nlp_service import understand_complaint
from app.services.duplicate_service import detect_duplicates
from app.services.hotspot_service import analyze_hotspots
from app.services.prediction_service import forecast_complaint_volume
from app.services.vision_service import analyze_evidence
from app.services.voice_service import transcribe_audio


def test_tanglish_water_pipe_understanding():
    res = understand_complaint("Enga street la 3 days ah water pipe leak aaguthu.")
    assert res["language"] == "Tanglish"
    assert res["category"] == "Water Supply"
    assert res["departmentId"] == "dept-water"
    assert res["entities"]["duration"] == "3 day(s)"
    assert res["location"] == ""  # Never invents a location


def test_tamil_electricity_hazard_critical():
    res = understand_complaint("மின்மாற்றி அருகே தீப்பொறி வருகிறது, மிகவும் ஆபத்தான நிலை.")
    assert res["language"] == "Tamil"
    assert res["category"] == "Electricity & Power"
    assert res["priority"] == "Critical"


def test_duplicate_detection_combines_text_geo_category():
    candidates = [
        {
            "id": "g-1",
            "track_id": "GRV-2026-AAA",
            "text": "Water pipe leakage on Anna Nagar 4th street for 3 days",
            "summary": "Water pipe leak on Anna Nagar 4th street",
            "category": "Water Supply",
            "district": "Chennai",
            "address": "Anna Nagar 4th St",
            "lat": 13.085,
            "lng": 80.210,
            "status": "Submitted",
        },
        {
            "id": "g-2",
            "track_id": "GRV-2026-BBB",
            "text": "Broken park bench in Madurai",
            "summary": "Park bench broken",
            "category": "Encroachment & Parks",
            "district": "Madurai",
            "address": "KK Nagar",
            "lat": 9.925,
            "lng": 78.119,
            "status": "Submitted",
        },
    ]
    res = detect_duplicates(
        text="Water pipe leak in Anna Nagar 4th street since 3 days",
        category="Water Supply",
        district="Chennai",
        lat=13.0855,
        lng=80.2102,
        candidates=candidates,
    )
    assert len(res["duplicates"]) >= 1
    assert res["duplicates"][0]["id"] == "g-1"
    assert res["duplicates"][0]["geo_distance_km"] < 0.2
    assert res["duplicates"][0]["category_match"] is True


def test_dbscan_hotspot_clustering():
    points = [
        {"id": "1", "lat": 13.0850, "lng": 80.2100, "category": "Water Supply", "district": "Chennai", "ward": "W1", "priority": "High", "status": "Submitted"},
        {"id": "2", "lat": 13.0854, "lng": 80.2105, "category": "Water Supply", "district": "Chennai", "ward": "W1", "priority": "Critical", "status": "Assigned"},
        {"id": "3", "lat": 13.0858, "lng": 80.2109, "category": "Water Supply", "district": "Chennai", "ward": "W1", "priority": "Medium", "status": "Submitted"},
        {"id": "4", "lat": 9.9252, "lng": 78.1198, "category": "Street Light", "district": "Madurai", "ward": "W5", "priority": "Low", "status": "Submitted"},
    ]
    res = analyze_hotspots(points, eps_km=1.0, min_samples=2)
    assert len(res["hotspots"]) == 1
    assert res["hotspots"][0]["complaint_count"] == 3
    assert res["noise_count"] == 1


def test_forecast_marks_short_history_experimental():
    base = datetime(2026, 12, 1).date()
    history = [{"date": (base + timedelta(days=i)).isoformat(), "count": 2 + (i % 3)} for i in range(7)]
    res = forecast_complaint_volume(history, horizon_days=5)
    assert len(res["predictions"]) == 5
    assert res["is_experimental"] is True
    assert "experimental" in res["caveat"].lower()


def test_forecast_chronological_ml_comparison():
    base = datetime(2026, 9, 1).date()
    history = [{"date": (base + timedelta(days=i)).isoformat(), "count": 4 + (i % 7)} for i in range(45)]
    res = forecast_complaint_volume(history, horizon_days=7)
    assert len(res["predictions"]) == 7
    assert res["metrics"]["mae"] is not None
    assert res["metrics"]["baseline_mae"] is not None


def _img_to_b64(color, size=(200, 200)):
    buf = io.BytesIO()
    Image.new("RGB", size, color=color).save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def test_vision_requires_human_review_and_detects_mismatch():
    before = _img_to_b64((20, 40, 200))
    same = _img_to_b64((20, 40, 200))
    res = analyze_evidence(same, before_image_base64=before, expected_category="Water Supply")
    assert res["image_valid"] is True
    assert res["requires_human_review"] is True
    assert res["mismatch_alert"] is True  # nearly identical flagged for re-upload check


def test_voice_defaults_safely_when_whisper_disabled():
    res = transcribe_audio(None)
    assert res["available"] is False
