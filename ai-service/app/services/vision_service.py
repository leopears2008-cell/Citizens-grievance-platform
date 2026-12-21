"""Computer vision evidence intelligence service (CPU-first, human-in-the-loop).

IMPORTANT:
- Automated object detection cannot verify authenticity or prove an image is genuine.
- Every analysis result sets requires_human_review = True.
- Heavy YOLO weights load lazily only when ENABLE_YOLO=true.
"""
import base64
import io
from typing import Any, Dict, List, Optional, Tuple
import numpy as np
from PIL import Image, ImageFilter
from ..config import settings

_yolo_model = None
_yolo_attempted = False
DISCLAIMER = (
    "Automated image checks and object detection cannot verify image authenticity "
    "or automatically approve complaint resolution. Authorized human review is required."
)


def _decode_image(data_url_or_b64: Optional[str]) -> Optional[Image.Image]:
    if not data_url_or_b64:
        return None
    raw = data_url_or_b64.split(",", 1)[1] if "," in data_url_or_b64 else data_url_or_b64
    try:
        binary = base64.b64decode(raw, validate=False)
        if len(binary) > 8 * 1024 * 1024:
            return None
        img = Image.open(io.BytesIO(binary)).convert("RGB")
        return img
    except Exception:
        return None


def _estimate_sharpness(img: Image.Image) -> float:
    """Fast CPU sharpness proxy using Pillow edge variance (no OpenCV required)."""
    small = img.convert("L").resize((256, 256))
    edges = np.asarray(small.filter(ImageFilter.FIND_EDGES), dtype=float)
    return round(float(np.var(edges)), 2)


def _compare_images(before: Image.Image, after: Image.Image) -> Tuple[float, bool, Optional[str]]:
    """Color-histogram cosine similarity comparing original vs resolution evidence."""
    b_arr = np.asarray(before.resize((128, 128)), dtype=float)
    a_arr = np.asarray(after.resize((128, 128)), dtype=float)
    h_b = np.concatenate([np.histogram(b_arr[:, :, c], bins=16, range=(0, 256))[0] for c in range(3)]).astype(float)
    h_a = np.concatenate([np.histogram(a_arr[:, :, c], bins=16, range=(0, 256))[0] for c in range(3)]).astype(float)
    denom = (np.linalg.norm(h_b) * np.linalg.norm(h_a)) or 1.0
    score = round(float(np.dot(h_b, h_a) / denom), 3)

    if score < 0.45:
        return score, True, "Low visual similarity between original and resolution photographs; confirm both show the same site."
    if score > 0.995:
        return score, True, "Images appear nearly identical; verify that resolution photo is not a re-upload of the original complaint photo."
    return score, False, None


def _load_yolo():
    global _yolo_model, _yolo_attempted
    if _yolo_attempted:
        return _yolo_model
    _yolo_attempted = True
    if not settings.enable_yolo:
        return None
    try:
        from ultralytics import YOLO
        _yolo_model = YOLO(settings.yolo_model_path)
    except Exception:
        _yolo_model = None
    return _yolo_model


def analyze_evidence(
    image_base64: Optional[str],
    before_image_base64: Optional[str] = None,
    expected_category: str = "",
) -> Dict[str, Any]:
    img = _decode_image(image_base64)
    if img is None:
        return {
            "detector_engine": "pillow-validation",
            "image_valid": False,
            "blur_score": None,
            "detections": [],
            "comparison_score": None,
            "mismatch_alert": True,
            "mismatch_reason": "Image payload could not be decoded or exceeded the 8 MB limit.",
            "requires_human_review": True,
            "disclaimer": DISCLAIMER,
        }

    sharpness = _estimate_sharpness(img)
    detections: List[Dict[str, Any]] = []
    engine = "pillow-quality-inspector"
    mismatch_alert = False
    mismatch_reason: Optional[str] = None

    if sharpness < 120.0:
        mismatch_alert = True
        mismatch_reason = f"Low sharpness score ({sharpness}) — image may be blurry or dark. Request clearer photo if needed."

    # Optional lazy YOLO detection when ENABLE_YOLO=true
    model = _load_yolo()
    if model is not None:
        try:
            results = model.predict(source=img, conf=0.25, verbose=False)
            w, h = img.size
            for r in results:
                for box in r.boxes:
                    x1, y1, x2, y2 = box.xyxy[0].tolist()
                    cls_id = int(box.cls[0].item())
                    label = r.names.get(cls_id, f"class_{cls_id}")
                    detections.append({
                        "label": str(label),
                        "confidence": round(float(box.conf[0].item()), 3),
                        "bbox": [
                            round(x1 / w, 4),
                            round(y1 / h, 4),
                            round((x2 - x1) / w, 4),
                            round((y2 - y1) / h, 4),
                        ],
                    })
            engine = f"yolo:{settings.yolo_model_path}"
        except Exception:
            engine = "pillow-quality-inspector (yolo-error-fallback)"
    else:
        # Transparent pixel-heuristic scene cue (NOT presented as certified object detection)
        arr = np.asarray(img.resize((128, 128)), dtype=float)
        mean_luma = float(np.mean(arr))
        if expected_category.lower().startswith("street light") and mean_luma > 180:
            mismatch_alert = True
            mismatch_reason = "Expected night-time streetlight issue, but image appears brightly lit."

    comparison_score: Optional[float] = None
    if before_image_base64:
        before_img = _decode_image(before_image_base64)
        if before_img is not None:
            comparison_score, comp_alert, comp_reason = _compare_images(before_img, img)
            if comp_alert:
                mismatch_alert = True
                mismatch_reason = comp_reason

    return {
        "detector_engine": engine,
        "image_valid": True,
        "blur_score": sharpness,
        "detections": detections[:15],
        "comparison_score": comparison_score,
        "mismatch_alert": mismatch_alert,
        "mismatch_reason": mismatch_reason,
        "requires_human_review": True,
        "disclaimer": DISCLAIMER,
    }
