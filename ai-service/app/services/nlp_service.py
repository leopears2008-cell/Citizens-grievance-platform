"""Multilingual NLP service supporting Tamil, English, and Tanglish."""
import os
import re
from typing import Any, Dict, List, Optional, Tuple
from ..config import settings

DEPARTMENT_MAP: Dict[str, Tuple[str, str, str, int]] = {
    "Water Supply": ("dept-water", "Water Supply & Drainage", "குடிநீர் & கழிவுநீர்", 2),
    "Electricity & Power": ("dept-electric", "Electricity & Power Safety", "மின்சாரம் & பாதுகாப்பு", 1),
    "Roads & Potholes": ("dept-roads", "Roads & Public Works", "சாலைகள் & பொதுப்பணி", 5),
    "Sanitation & Drainage": ("dept-sanitation", "Sanitation & Solid Waste", "தூய்மை & திடக்கழிவு", 2),
    "Street Light": ("dept-streetlight", "Street Lighting Infrastructure", "தெருவிளக்கு பராமரிப்பு", 3),
    "Public Health & Fogging": ("dept-health", "Public Health & Vector Control", "பொது சுகாதாரம்", 2),
    "Transport & Traffic": ("dept-transport", "Transport & Traffic Signals", "போக்குவரத்து & சிக்னல்கள்", 3),
    "Encroachment & Parks": ("dept-parks", "Parks & Encroachment", "பூங்காக்கள் & ஆக்கிரமிப்பு", 7),
    "Other": ("dept-sanitation", "General Civic Services", "பொது சேவைகள்", 3),
}

TANGLISH_MARKERS = {
    "enga", "namma", "iruku", "irukku", "aaguthu", "aguthu", "illai", "illa",
    "theru", "saalai", "salai", "tanni", "thanni", "thanneer", "kuppai",
    "vilakku", "naal", "naala", "varala", "pochu", "udanju", "odanju",
    "vazhi", "romba", "pakkathula", "kitta", "kudineer", "kuzhai", "kozha",
    "veedu", "odai", "naatram", "kosu", "la", "ah", "days ah",
}

CATEGORY_RULES: List[Tuple[str, List[str], str]] = [
    ("Electricity & Power", ["wire", "spark", "transformer", "shock", "current", "blackout", "power cut", "voltage", "மின்சாரம்", "மின்மாற்றி", "தீப்பொறி"], "Electrical line / transformer"),
    ("Water Supply", ["water", "pipe", "leak", "leakage", "sewage", "drainage", "drinking", "தண்ணீர்", "குடிநீர்", "குழாய்", "கழிவுநீர்", "thanni", "tanni", "kuzhai", "kozha"], "Water pipeline / drainage"),
    ("Street Light", ["street light", "streetlight", "lamp", "light", "dark", "pole", "விளக்கு", "தெருவிளக்கு", "இருட்டு", "vilakku"], "Streetlight luminaire"),
    ("Roads & Potholes", ["road", "pothole", "tar", "footpath", "cave-in", "cavein", "speed breaker", "சாலை", "பள்ளம்", "saalai"], "Road surface / pothole"),
    ("Public Health & Fogging", ["mosquito", "dengue", "malaria", "fever", "fogging", "stagnant", "கொசு", "டெங்கு", "மருந்து", "kosu"], "Vector control / fogging"),
    ("Sanitation & Drainage", ["garbage", "waste", "bin", "smell", "sanitation", "trash", "toilet", "குப்பை", "நாற்றம்", "kuppai", "naatram"], "Waste collection / bin"),
    ("Transport & Traffic", ["traffic", "signal", "bus", "shelter", "parking", "சிக்னல்", "போக்குவரத்து"], "Traffic signal / bus stop"),
    ("Encroachment & Parks", ["park", "encroach", "bench", "playground", "பூங்கா", "ஆக்கிரமிப்பு"], "Park / public land"),
]

_lazy_classifier = None
_lazy_vectorizer = None
_classifier_loaded = False


def _load_trained_classifier():
    """Lazy-load optional scikit-learn classifier artifact produced by training/train_models.py."""
    global _lazy_classifier, _lazy_vectorizer, _classifier_loaded
    if _classifier_loaded:
        return _lazy_vectorizer, _lazy_classifier
    _classifier_loaded = True
    try:
        import joblib
        vec_path = os.path.join(settings.model_cache_dir, "category_vectorizer.joblib")
        clf_path = os.path.join(settings.model_cache_dir, "category_classifier.joblib")
        if os.path.exists(vec_path) and os.path.exists(clf_path):
            _lazy_vectorizer = joblib.load(vec_path)
            _lazy_classifier = joblib.load(clf_path)
    except Exception:
        _lazy_vectorizer, _lazy_classifier = None, None
    return _lazy_vectorizer, _lazy_classifier


def detect_language(text: str, hint: Optional[str] = None) -> str:
    if re.search(r"[\u0B80-\u0BFF]", text):
        return "Tamil"
    lower = text.lower()
    words = set(re.findall(r"[a-z]+", lower))
    hits = sum(1 for m in TANGLISH_MARKERS if " " not in m and m in words)
    if "days ah" in lower or hits >= 2 or (hits == 1 and re.search(r"\b(la|ah|nu)\b", lower)):
        return "Tanglish"
    if re.search(r"[a-zA-Z]", text):
        return "English"
    if hint in {"Tamil", "English", "Tanglish", "Other"}:
        return hint
    return "Other"


def extract_duration(text: str) -> Optional[str]:
    patterns = [
        (r"(\d+)\s*(?:day|days|naal|naatkal|நாள்|நாட்கள்)", "day(s)"),
        (r"(\d+)\s*(?:week|weeks|vaaram|வாரம்|வாரங்கள்)", "week(s)"),
        (r"(\d+)\s*(?:month|months|maasam|மாதம்|மாதங்கள்)", "month(s)"),
        (r"(\d+)\s*(?:hour|hours|mani|மணி)", "hour(s)"),
    ]
    for pattern, unit in patterns:
        match = re.search(pattern, text, re.IGNORECASE)
        if match:
            return f"{match.group(1)} {unit}"
    if re.search(r"\b(yesterday|நேற்று)\b", text, re.IGNORECASE):
        return "Since yesterday"
    if re.search(r"\b(today|இன்று)\b", text, re.IGNORECASE):
        return "Since today"
    return None


def understand_complaint(text: str, language_hint: Optional[str] = None) -> Dict[str, Any]:
    cleaned = text.strip()
    lower = cleaned.lower()
    language = detect_language(cleaned, language_hint)

    # Rule-based scoring
    best_cat = "Other"
    best_score = 0
    equipment: Optional[str] = None
    for cat, keywords, eq in CATEGORY_RULES:
        score = sum(1 for kw in keywords if kw in lower)
        if score > best_score:
            best_score = score
            best_cat = cat
            equipment = eq

    engine = "fastapi-multilingual-rules"
    confidence = 0.4 if best_cat == "Other" else min(0.88, 0.56 + best_score * 0.1)

    # Optional trained scikit-learn classifier augmentation
    vec, clf = _load_trained_classifier()
    if vec is not None and clf is not None:
        try:
            X = vec.transform([cleaned])
            probs = clf.predict_proba(X)[0]
            top_idx = int(probs.argmax())
            ml_cat = str(clf.classes_[top_idx])
            ml_conf = float(probs[top_idx])
            if best_cat == "Other" or ml_conf >= 0.65:
                best_cat = ml_cat
                confidence = round(max(confidence, ml_conf) if best_score > 0 else ml_conf, 3)
                engine = "fastapi-tfidf-logreg+rules"
        except Exception:
            pass

    dept_id, dept_name, dept_ta, base_sla = DEPARTMENT_MAP.get(best_cat, DEPARTMENT_MAP["Other"])
    duration = extract_duration(cleaned)
    urgency_markers: List[str] = []

    priority = "Medium"
    priority_reason = "Standard civic maintenance request pending officer verification."
    if best_cat == "Electricity & Power" and any(k in lower for k in ["spark", "wire", "shock", "தீப்பொறி", "fire", "exposed"]):
        priority = "Critical"
        priority_reason = "Potential electrical shock or fire hazard requiring immediate inspection."
        urgency_markers.append("life_safety_hazard")
    elif best_cat == "Water Supply" and any(k in lower for k in ["burst", "flood", "contaminated", "உடைந்து"]):
        priority = "Critical"
        priority_reason = "Major water main burst or contamination risk affecting drinking water safety."
        urgency_markers.append("water_emergency")
    elif any(k in lower for k in ["dengue", "malaria", "accident", "school", "hospital", "sewage", "overflow", "leak", "leakage"]):
        priority = "High"
        priority_reason = "Safety, health, or essential utility disruption affecting residents."
        urgency_markers.append("elevated_impact")
    elif best_cat == "Encroachment & Parks":
        priority = "Low"
        priority_reason = "Non-emergency public space maintenance request."

    if duration:
        urgency_markers.append(f"duration:{duration}")

    estimated_days = 1 if priority == "Critical" else max(1, min(base_sla, 2)) if priority == "High" else base_sla

    clarifications: List[str] = []
    if not re.search(r"\b(street|road|nagar|ward|theru|salai|near|opposite|pakkathula)\b|தெரு|நகர்|வார்டு|அருகில்", cleaned, re.IGNORECASE):
        clarifications.append("Please specify the street name, ward number, or nearest landmark.")
    if best_cat == "Other":
        clarifications.append("Please describe the civic service category (water, road, electricity, streetlight, sanitation).")

    summary = cleaned if len(cleaned) <= 160 else f"{cleaned[:157]}..."
    summary_ta = (
        summary
        if language == "Tamil"
        else f"{dept_ta} தொடர்பான குடிமக்கள் புகார் — அதிகாரி சரிபார்ப்பு தேவை."
    )

    return {
        "language": language,
        "category": best_cat,
        "department": dept_name,
        "departmentId": dept_id,
        "priority": priority,
        "priorityReason": priority_reason,
        "location": "",  # Strictly never invent locations
        "summary": summary,
        "summaryTamil": summary_ta,
        "confidence": round(confidence, 3),
        "entities": {
            "duration": duration,
            "affectedCount": None,
            "equipment": equipment,
            "urgencyMarkers": urgency_markers,
        },
        "suggestedOfficerRole": "Executive Engineer (Urgent)" if priority == "Critical" else "Assistant Engineer",
        "estimatedDays": estimated_days,
        "isLowConfidence": confidence < 0.5,
        "clarificationQuestions": clarifications,
        "engine": engine,
    }
