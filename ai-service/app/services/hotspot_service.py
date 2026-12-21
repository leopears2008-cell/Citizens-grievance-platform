"""Spatial hotspot analysis using DBSCAN clustering (existing patterns, NOT future forecast)."""
from collections import Counter
from typing import Any, Dict, List
from ..models.hotspot_model import cluster_coordinates_dbscan
from ..utils.geo import haversine_km


def risk_level(score: float) -> str:
    if score >= 75:
        return "Critical"
    if score >= 55:
        return "High"
    if score >= 30:
        return "Moderate"
    return "Low"


def analyze_hotspots(points: List[Dict[str, Any]], eps_km: float = 1.0, min_samples: int = 2) -> Dict[str, Any]:
    if not points:
        return {"hotspots": [], "noise_count": 0, "engine": "sklearn-dbscan-haversine"}

    coords = [(float(p["lat"]), float(p["lng"])) for p in points]
    labels = cluster_coordinates_dbscan(coords, eps_km=eps_km, min_samples=min_samples)

    clusters: Dict[int, List[Dict[str, Any]]] = {}
    noise_count = 0
    for point, label in zip(points, labels):
        lbl = int(label)
        if lbl == -1:
            noise_count += 1
            continue
        clusters.setdefault(lbl, []).append(point)

    hotspots: List[Dict[str, Any]] = []
    for lbl, members in sorted(clusters.items()):
        c_lat = sum(float(m["lat"]) for m in members) / len(members)
        c_lng = sum(float(m["lng"]) for m in members) / len(members)
        max_radius = max((haversine_km(c_lat, c_lng, float(m["lat"]), float(m["lng"])) for m in members), default=eps_km)
        radius_km = round(max(0.25, max_radius), 2)

        districts = Counter(str(m.get("district") or "Unknown") for m in members)
        wards = Counter(str(m.get("ward") or "") for m in members if m.get("ward"))
        categories = Counter(str(m.get("category") or "Other") for m in members)
        top_district = districts.most_common(1)[0][0]
        top_ward = wards.most_common(1)[0][0] if wards else ""
        top_category = categories.most_common(1)[0][0]

        critical_count = sum(1 for m in members if m.get("priority") in {"Critical", "High"})
        open_count = sum(1 for m in members if m.get("status") not in {"Resolved", "Rejected"})

        # Explainable risk score (0..100)
        score = min(100.0, round(len(members) * 12.0 + critical_count * 16.0 + open_count * 5.0, 1))
        lvl = risk_level(score)

        hotspots.append({
            "cluster_label": f"DBSCAN Cluster #{lbl + 1} ({top_district})",
            "district": top_district,
            "ward_number": top_ward,
            "category": top_category,
            "center_lat": round(c_lat, 5),
            "center_lng": round(c_lng, 5),
            "radius_km": radius_km,
            "complaint_count": len(members),
            "critical_count": critical_count,
            "risk_score": score,
            "risk_level": lvl,
            "explanation": (
                f"{len(members)} nearby complaints clustered within {radius_km} km "
                f"({critical_count} high/critical, {open_count} unresolved); dominant category: {top_category}."
            ),
            "preventive_recommendation": (
                f"Conduct targeted preventive inspection of {top_category} infrastructure in {top_district}"
                f"{f' (Ward {top_ward})' if top_ward else ''}."
            ),
            "grievance_ids": [str(m.get("id")) for m in members],
        })

    hotspots.sort(key=lambda h: h["risk_score"], reverse=True)
    return {
        "hotspots": hotspots,
        "noise_count": noise_count,
        "engine": "sklearn-dbscan-haversine",
    }
