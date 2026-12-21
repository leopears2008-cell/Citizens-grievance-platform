"""Chronological time-series complaint volume forecasting service.

Separates future forecasting from DBSCAN spatial clustering.
Always compares against a simple historical moving-average baseline using
a chronological train/test split (no data leakage).
"""
from datetime import datetime, timedelta
from typing import Any, Dict, List
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, root_mean_squared_error


def _build_lag_features(series: np.ndarray, lags: int = 7):
    X, y = [], []
    for i in range(lags, len(series)):
        window = series[i - lags : i]
        dow = i % 7
        feats = list(window) + [float(np.mean(window)), float(dow)]
        X.append(feats)
        y.append(float(series[i]))
    return np.asarray(X, dtype=float), np.asarray(y, dtype=float)


def forecast_complaint_volume(
    history: List[Dict[str, Any]],
    horizon_days: int = 7,
    scope_type: str = "city",
    scope_value: str = "All",
) -> Dict[str, Any]:
    if not history:
        today = datetime.utcnow().date()
        preds = [
            {
                "scope_type": scope_type,
                "scope_value": scope_value,
                "horizon_days": horizon_days,
                "forecast_date": (today + timedelta(days=i + 1)).isoformat(),
                "predicted_volume": 0.0,
                "baseline_volume": 0.0,
                "lower_bound": 0.0,
                "upper_bound": 0.0,
                "risk_score": 0.0,
                "model_name": "no-data-placeholder",
                "is_experimental": True,
                "caveat": "No historical complaint records are available yet. Submit real grievances before interpreting forecasts.",
            }
            for i in range(horizon_days)
        ]
        return {
            "predictions": preds,
            "metrics": {"history_days": 0, "mae": None, "rmse": None, "baseline_mae": None, "baseline_rmse": None},
            "model_name": "no-data-placeholder",
            "is_experimental": True,
            "caveat": "No historical complaint data exists yet.",
        }

    df = pd.DataFrame(history)
    df["date"] = pd.to_datetime(df["date"])
    df = df.groupby("date", as_index=False)["count"].sum().sort_values("date")
    full_range = pd.date_range(df["date"].min(), df["date"].max(), freq="D")
    df = df.set_index("date").reindex(full_range, fill_value=0.0).rename_axis("date").reset_index()

    values = df["count"].to_numpy(dtype=float)
    last_date = df["date"].iloc[-1].date()
    n_days = len(values)

    # Simple historical baseline (7-day rolling mean)
    recent_window = values[-min(7, n_days) :]
    baseline_val = float(np.mean(recent_window))

    # Insufficient data for reliable ML evaluation -> explicitly labeled experimental baseline
    if n_days < 21:
        caveat = (
            f"Only {n_days} day(s) of real historical data available (< 21 days required for reliable ML evaluation). "
            "Predictions are experimental and use a simple 7-day moving-average baseline."
        )
        spread = float(np.std(recent_window)) if len(recent_window) > 1 else max(0.5, baseline_val * 0.5)
        preds = []
        for i in range(horizon_days):
            val = round(max(0.0, baseline_val), 2)
            preds.append({
                "scope_type": scope_type,
                "scope_value": scope_value,
                "horizon_days": horizon_days,
                "forecast_date": (last_date + timedelta(days=i + 1)).isoformat(),
                "predicted_volume": val,
                "baseline_volume": val,
                "lower_bound": round(max(0.0, val - spread), 2),
                "upper_bound": round(val + spread, 2),
                "risk_score": round(min(100.0, val * 15.0), 1),
                "model_name": "7-day-moving-average-baseline",
                "is_experimental": True,
                "caveat": caveat,
            })
        return {
            "predictions": preds,
            "metrics": {"history_days": n_days, "mae": None, "rmse": None, "baseline_mae": None, "baseline_rmse": None},
            "model_name": "7-day-moving-average-baseline",
            "is_experimental": True,
            "caveat": caveat,
        }

    # Chronological train/test split (last 20% or at least 7 days reserved as test)
    lags = 7
    X, y = _build_lag_features(values, lags=lags)
    test_size = max(7, int(len(X) * 0.2))
    train_size = len(X) - test_size
    X_train, X_test = X[:train_size], X[train_size:]
    y_train, y_test = y[:train_size], y[train_size:]

    # Baseline on test split: mean of previous 7 days
    baseline_test_preds = np.mean(X_test[:, :lags], axis=1)
    baseline_mae = float(mean_absolute_error(y_test, baseline_test_preds))
    baseline_rmse = float(root_mean_squared_error(y_test, baseline_test_preds))

    candidates = [
        ("ridge-lag-7", Ridge(alpha=1.0)),
        ("hist-gbr-lag-7", HistGradientBoostingRegressor(max_depth=3, max_iter=80, random_state=42)),
    ]

    best_name = "7-day-moving-average-baseline"
    best_model = None
    best_mae = baseline_mae
    best_rmse = baseline_rmse

    for name, model in candidates:
        model.fit(X_train, y_train)
        pred_test = np.clip(model.predict(X_test), 0.0, None)
        mae = float(mean_absolute_error(y_test, pred_test))
        rmse = float(root_mean_squared_error(y_test, pred_test))
        if mae < best_mae:
            best_mae = mae
            best_rmse = rmse
            best_name = name
            best_model = model

    # Fit winning model on full history for recursive multi-step forecast
    spread = max(0.5, best_rmse)
    buffer = list(values[-lags:])
    preds = []
    if best_model is not None:
        best_model.fit(X, y)

    is_experimental = n_days < 60
    caveat = (
        f"Chronologically evaluated on {train_size} train / {test_size} test days. "
        f"Selected {best_name} (MAE={best_mae:.2f} vs baseline {baseline_mae:.2f}). "
        + ("Treat as experimental (<60 days history)." if is_experimental else "")
    ).strip()

    for i in range(horizon_days):
        window = np.asarray(buffer[-lags:], dtype=float)
        base_step = float(np.mean(window))
        if best_model is not None:
            feats = np.asarray([list(window) + [base_step, float((n_days + i) % 7)]], dtype=float)
            step_pred = float(np.clip(best_model.predict(feats)[0], 0.0, None))
        else:
            step_pred = base_step
        buffer.append(step_pred)
        val = round(step_pred, 2)
        preds.append({
            "scope_type": scope_type,
            "scope_value": scope_value,
            "horizon_days": horizon_days,
            "forecast_date": (last_date + timedelta(days=i + 1)).isoformat(),
            "predicted_volume": val,
            "baseline_volume": round(base_step, 2),
            "lower_bound": round(max(0.0, val - spread), 2),
            "upper_bound": round(val + spread, 2),
            "risk_score": round(min(100.0, val * 15.0), 1),
            "model_name": best_name,
            "is_experimental": is_experimental,
            "caveat": caveat,
        })

    return {
        "predictions": preds,
        "metrics": {
            "history_days": n_days,
            "train_samples": train_size,
            "test_samples": test_size,
            "mae": round(best_mae, 3),
            "rmse": round(best_rmse, 3),
            "baseline_mae": round(baseline_mae, 3),
            "baseline_rmse": round(baseline_rmse, 3),
            "beats_baseline": best_model is not None,
        },
        "model_name": best_name,
        "is_experimental": is_experimental,
        "caveat": caveat,
    }
