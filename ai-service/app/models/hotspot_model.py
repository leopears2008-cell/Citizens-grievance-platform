"""DBSCAN spatial clustering model using Haversine great-circle distance."""
import math
from typing import List, Tuple
import numpy as np
from sklearn.cluster import DBSCAN

EARTH_RADIUS_KM = 6371.0088


def cluster_coordinates_dbscan(
    coords: List[Tuple[float, float]],
    eps_km: float = 1.0,
    min_samples: int = 2,
) -> np.ndarray:
    """Return cluster labels (-1 = noise) using sklearn DBSCAN with haversine metric."""
    if not coords:
        return np.array([], dtype=int)
    if len(coords) < min_samples:
        return np.full(len(coords), -1, dtype=int)
    radians = np.radians(np.asarray(coords, dtype=float))
    eps_rad = eps_km / EARTH_RADIUS_KM
    model = DBSCAN(eps=eps_rad, min_samples=min_samples, algorithm="ball_tree", metric="haversine")
    return model.fit_predict(radians)
