"""Reproducible ML training & evaluation pipeline for THEERVU AI 2.0.

Trains and evaluates:
1. Multilingual complaint category classifier (TF-IDF + LogisticRegression)
   NOTE: Uses a small illustrative benchmark dataset ONLY for verifying the
   pipeline; clearly marked dataset_version="synthetic-benchmark-v1" and
   is_experimental=True. NEVER deploy as production government intelligence
   without retraining on authorized, anonymized real records.
2. Chronological forecasting benchmark comparing Ridge/HistGBR against a
   7-day moving-average baseline (no data leakage).

Outputs:
  - ai-service/model_artifacts/category_vectorizer.joblib
  - ai-service/model_artifacts/category_classifier.joblib
  - ai-service/model_artifacts/evaluation_report.json
"""
import json
import os
from datetime import datetime, timedelta
import joblib
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, f1_score, precision_score, recall_score
from sklearn.model_selection import train_test_split
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from app.services.prediction_service import forecast_complaint_volume

BENCHMARK_SAMPLES = [
    ("Enga street la 3 days ah water pipe leak aaguthu", "Water Supply"),
    ("Drinking water pipeline burst flooding main road", "Water Supply"),
    ("குடிநீர் குழாய் உடைந்து தண்ணீர் வீணாகிறது", "Water Supply"),
    ("Low water pressure and sewage overflow near tank", "Water Supply"),
    ("No drinking water supply in ward 12 for 2 days", "Water Supply"),
    ("Street light is not working near the bus stand", "Street Light"),
    ("Dark road at night because lamp pole is broken", "Street Light"),
    ("எங்கள் தெருவில் தெருவிளக்கு எரியவில்லை", "Street Light"),
    ("Three streetlights blinking and dead on 4th cross", "Street Light"),
    ("Street lamp timer malfunction entire lane is dark", "Street Light"),
    ("Deep pothole on Anna Salai causing bike accidents", "Roads & Potholes"),
    ("Broken tar road and damaged footpath near school", "Roads & Potholes"),
    ("சாலை முழுவதும் பெரிய பள்ளங்கள் உள்ளன", "Roads & Potholes"),
    ("Road cave in after rain vehicles cannot pass", "Roads & Potholes"),
    ("Speed breaker damaged creating traffic danger", "Roads & Potholes"),
    ("Live electrical wire hanging dangerously on street", "Electricity & Power"),
    ("Transformer spark near market urgent hazard", "Electricity & Power"),
    ("மின்மாற்றி அருகே தீப்பொறி வருகிறது", "Electricity & Power"),
    ("Frequent power cut and voltage fluctuation", "Electricity & Power"),
    ("Exposed current cable posing shock risk", "Electricity & Power"),
    ("Garbage not collected for 5 days foul smell", "Sanitation & Drainage"),
    ("Overflowing dustbin near community hall", "Sanitation & Drainage"),
    ("குப்பை வண்டி வரவில்லை துர்நாற்றம் வீசுகிறது", "Sanitation & Drainage"),
    ("Uncollected solid waste blocking drainage lane", "Sanitation & Drainage"),
    ("Public toilet sanitation is very poor", "Sanitation & Drainage"),
    ("Severe mosquito breeding need fogging immediately", "Public Health & Fogging"),
    ("Stagnant water causing dengue risk near playground", "Public Health & Fogging"),
    ("கொசு தொல்லை அதிகமாக உள்ளது மருந்து அடிக்கவும்", "Public Health & Fogging"),
    ("Dengue cases rising request vector control spray", "Public Health & Fogging"),
    ("Fever outbreak risk from dirty stagnant pond", "Public Health & Fogging"),
    ("Traffic signal not working at main junction", "Transport & Traffic"),
    ("Damaged bus stop shelter roof falling down", "Transport & Traffic"),
    ("சிக்னல் வேலை செய்யவில்லை போக்குவரத்து நெரிசல்", "Transport & Traffic"),
    ("Illegal parking blocking ambulance route", "Transport & Traffic"),
    ("Broken zebra crossing sign near highway", "Transport & Traffic"),
    ("Park benches broken and grass overgrown", "Encroachment & Parks"),
    ("Illegal encroachment on public park footpath", "Encroachment & Parks"),
    ("பூங்காவில் ஆக்கிரமிப்பு அகற்ற வேண்டும்", "Encroachment & Parks"),
    ("Children playground equipment rusted and unsafe", "Encroachment & Parks"),
    ("Unauthorized shop occupying public park gate", "Encroachment & Parks"),
]


def train_and_evaluate():
    out_dir = os.path.join(os.path.dirname(__file__), "..", "model_artifacts")
    os.makedirs(out_dir, exist_ok=True)

    texts = [t for t, _ in BENCHMARK_SAMPLES]
    labels = [y for _, y in BENCHMARK_SAMPLES]

    X_train_t, X_test_t, y_train, y_test = train_test_split(
        texts, labels, test_size=0.25, random_state=42, stratify=labels
    )

    vectorizer = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), sublinear_tf=True, max_features=5000)
    X_train = vectorizer.fit_transform(X_train_t)
    X_test = vectorizer.transform(X_test_t)

    clf = LogisticRegression(max_iter=1000, C=4.0, random_state=42)
    clf.fit(X_train, y_train)
    y_pred = clf.predict(X_test)

    nlp_report = {
        "model_name": "tfidf-char-logreg",
        "model_version": "1.0.0",
        "task_type": "nlp_classifier",
        "dataset_version": "synthetic-benchmark-v1 (pipeline verification only)",
        "train_size": len(X_train_t),
        "test_size": len(X_test_t),
        "is_experimental": True,
        "metrics": {
            "accuracy": round(float(accuracy_score(y_test, y_pred)), 4),
            "macro_precision": round(float(precision_score(y_test, y_pred, average="macro", zero_division=0)), 4),
            "macro_recall": round(float(recall_score(y_test, y_pred, average="macro", zero_division=0)), 4),
            "macro_f1": round(float(f1_score(y_test, y_pred, average="macro", zero_division=0)), 4),
            "per_class": classification_report(y_test, y_pred, output_dict=True, zero_division=0),
        },
        "baseline_metrics": {"majority_class_accuracy": round(1.0 / len(set(labels)), 4)},
        "notes": "Small multilingual benchmark (Tamil/English/Tanglish) for pipeline verification only. Retrain on authorized anonymized historical grievances for production.",
        "created_at": datetime.utcnow().isoformat() + "Z",
    }

    joblib.dump(vectorizer, os.path.join(out_dir, "category_vectorizer.joblib"))
    joblib.dump(clf, os.path.join(out_dir, "category_classifier.joblib"))

    # Forecasting evaluation on a deterministic synthetic seasonal series (explicitly marked benchmark-only)
    rng = np.random.default_rng(42)
    start = datetime(2026, 10, 1).date()
    history = []
    for i in range(60):
        weekly = 2.0 * np.sin(2 * np.pi * i / 7)
        val = max(0.0, round(6.0 + weekly + float(rng.normal(0, 0.8)), 1))
        history.append({"date": (start + timedelta(days=i)).isoformat(), "count": val})

    forecast_eval = forecast_complaint_volume(history, horizon_days=7, scope_type="city", scope_value="Benchmark")
    forecast_report = {
        "model_name": forecast_eval["model_name"],
        "model_version": "1.0.0",
        "task_type": "volume_forecast",
        "dataset_version": "synthetic-seasonal-60d-benchmark-v1",
        "train_size": forecast_eval["metrics"].get("train_samples", 0),
        "test_size": forecast_eval["metrics"].get("test_samples", 0),
        "is_experimental": True,
        "metrics": forecast_eval["metrics"],
        "baseline_metrics": {
            "baseline_mae": forecast_eval["metrics"].get("baseline_mae"),
            "baseline_rmse": forecast_eval["metrics"].get("baseline_rmse"),
        },
        "notes": "Synthetic seasonal benchmark verifying chronological split and baseline comparison. Never presented as live city data.",
        "created_at": datetime.utcnow().isoformat() + "Z",
    }

    reports = [nlp_report, forecast_report]
    report_path = os.path.join(out_dir, "evaluation_report.json")
    with open(report_path, "w", encoding="utf-8") as f:
        json.dump(reports, f, indent=2)

    print(f"Saved artifacts to {out_dir}")
    print(f"NLP Benchmark: accuracy={nlp_report['metrics']['accuracy']}, macro_f1={nlp_report['metrics']['macro_f1']}")
    print(f"Forecast Benchmark: model={forecast_report['model_name']}, mae={forecast_report['metrics']['mae']}, baseline_mae={forecast_report['metrics']['baseline_mae']}")


if __name__ == "__main__":
    train_and_evaluate()
