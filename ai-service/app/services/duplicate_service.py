"""Semantic and geographical duplicate grievance detection service."""
from typing import Any, Dict, List, Optional
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from ..config import settings
from ..utils.geo import haversine_km

_embedder = None
_embedder_attempted = False


def _get_sentence_transformer():
    """Lazy-load SentenceTransformer ONLY when explicitly enabled (RAM-safe for 8 GB laptops)."""
    global _embedder, _embedder_attempted
    if _embedder_attempted:
        return _embedder
    _embedder_attempted = True
    if not settings.enable_sentence_transformers:
        return None
    try:
        from sentence_transformers import SentenceTransformer
        _embedder = SentenceTransformer(settings.embedding_model_name, device="cpu")
    except Exception:
        _embedder = None
    return _embedder


def _compute_text_similarities(query_text: str, candidate_texts: List[str]) -> tuple[np.ndarray, str]:
    embedder = _get_sentence_transformer()
    if embedder is not None:
        try:
            vectors = embedder.encode([query_text, *candidate_texts], normalize_embeddings=True)
            sims = np.clip(vectors[0] @ vectors[1:].T, 0.0, 1.0)
            return sims, f"sentence-transformers:{settings.embedding_model_name}"
        except Exception:
            pass

    # Lightweight CPU-friendly TF-IDF (word + character n-grams handles Tamil/Tanglish morphology well!)
    word_vec = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, max_features=4000)
    char_vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True, max_features=4000)
    corpus = [query_text, *candidate_texts]
    w_mat = word_vec.fit_transform(corpus)
    c_mat = char_vec.fit_transform(corpus)
    w_sim = cosine_similarity(w_mat[0:1], w_mat[1:])[0]
    c_sim = cosine_similarity(c_mat[0:1], c_mat[1:])[0]
    return np.clip(0.55 * w_sim + 0.45 * c_sim, 0.0, 1.0), "tfidf-word-char-cosine"


def detect_duplicates(
    text: str,
    category: str,
    district: str,
    lat: Optional[float],
    lng: Optional[float],
    candidates: List[Dict[str, Any]],
    threshold: float = 0.38,
    top_k: int = 5,
) -> Dict[str, Any]:
    if not candidates:
        return {"duplicates": [], "engine": "no-candidates"}

    cand_texts = [str(c.get("text") or c.get("summary") or "") for c in candidates]
    sims, engine = _compute_text_similarities(text, cand_texts)

    matches: List[Dict[str, Any]] = []
    for idx, cand in enumerate(candidates):
        text_sim = float(sims[idx])
        cat_match = bool(category and str(cand.get("category", "")).lower() == category.lower())

        geo_dist: Optional[float] = None
        geo_score = 0.0
        c_lat, c_lng = cand.get("lat"), cand.get("lng")
        if lat is not None and lng is not None and c_lat is not None and c_lng is not None:
            geo_dist = round(haversine_km(lat, lng, float(c_lat), float(c_lng)), 2)
            if geo_dist <= 0.5:
                geo_score = 1.0
            elif geo_dist <= 2.0:
                geo_score = 0.65
            elif geo_dist <= 5.0:
                geo_score = 0.3
        elif district and str(cand.get("district", "")).lower() == district.lower():
            geo_score = 0.35

        combined = round(min(1.0, text_sim * 0.55 + (0.25 if cat_match else 0.0) + geo_score * 0.2), 3)
        if combined < threshold:
            continue

        reasons: List[str] = []
        if text_sim >= 0.15:
            reasons.append(f"semantic similarity {text_sim * 100:.0f}%")
        if cat_match:
            reasons.append("matching category")
        if geo_dist is not None:
            reasons.append(f"{geo_dist:.2f} km apart")
        elif district and str(cand.get("district", "")).lower() == district.lower():
            reasons.append("same district")

        matches.append({
            "id": str(cand.get("id")),
            "track_id": cand.get("track_id"),
            "summary": str(cand.get("summary") or "")[:300],
            "category": str(cand.get("category") or ""),
            "location": f"{cand.get('address', '')}, {cand.get('district', '')}".strip(", "),
            "status": str(cand.get("status") or "Submitted"),
            "text_similarity": round(text_sim, 3),
            "geo_distance_km": geo_dist,
            "category_match": cat_match,
            "combined_score": combined,
            "explanation": f"Flagged for review based on {', '.join(reasons)}. Original grievance preserved.",
            "created_at": str(cand.get("created_at") or ""),
        })

    matches.sort(key=lambda m: m["combined_score"], reverse=True)
    return {"duplicates": matches[:top_k], "engine": engine}
