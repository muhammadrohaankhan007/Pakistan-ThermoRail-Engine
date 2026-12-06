#!/usr/bin/env python3
"""
Step 4: Hybrid Risk & Live Daily Forecast Engine (Revised Directive 1 & 2)
Pakistan ThermoRail - Live Operational Anomaly Pipeline

Produces a lightweight daily forecast.json keyed by cell_id:
1. Baselines from 24-HOUR DAILY MEAN temperature (1991-2020 WMO normal period):
   - Requests hourly temperature_2m and daily temperature_2m_max from Open-Meteo.
   - Computes each local day's 24-hour mean temperature.
   - Compares each forecast day's daily mean to that day's DOY baseline (+/-7 day window).
   - Computes daily Z-scores: Z = (T_forecast_mean - mu) / sigma with NO empirical offset.
   - Cell score = max Z over the 7-day forecast window; stores peak_day, forecast_mean_c, and forecast_max_c.
2. Heat Risk Gate (documented parameter: GATE_C = 3.0 deg C):
   - A cell is ONLY flagged if Z >= threshold AND forecast daily mean >= (grid_point_may_june_p95_daily_mean - GATE_C).
   - If below this threshold, the cell is classified as 'near_normal' to suppress mild/winter false alarms.
3. Fallback Engine (outside Punjab grid point coverage):
   - margin = forecast daily max minus cell's May-June maximum (air_max_c from cell_heat.csv).
   - Tiered by margin relative to summer records (arbitrary stopgap cutoffs: 0 C, -2 C, -5 C); marked engine = 'fallback'.
4. Terminology:
   - Uses 'grid point' (never 'station').
   - Tier labels: strong_anomaly, elevated_anomaly, mild_anomaly, near_normal (no 'critical' or 'safe').
5. Output:
   - Writes web/public/data/forecast.json (and forecast.json at root), ~65 KB, keyed by cell_id.
   - Retains forecast daily max as a secondary physical display value for popups.
"""

import sys
import os
import time
import json
import math
import random
import psutil
import datetime
import requests
import pandas as pd
import numpy as np

OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
BATCH_SIZE = 50
MAX_RETRIES = 8
INTER_BATCH_DELAY_SEC = 2.0
BACKOFF_BASE_SEC = 5.0
BACKOFF_MAX_SEC = 60.0
REQUEST_TIMEOUT_SEC = 45
GATE_C = 3.0  # Documented parameter: forecast daily mean must come within GATE_C of May-June P95 daily mean
APPLY_BIAS_CORRECTION = False  # Bias correction remains disabled on main (evaluated & rejected on bias-correction branch)

# Physical Rail Steel Temperature (T_rail) & CWR Thermal Stress Proxy Constants
RAIL_NEUTRAL_TEMP_C = 40.0       # Hot-climate South Asian broad-gauge CWR reference neutral temperature (38-40 C band)
RAIL_SOLAR_ABSORPTIVITY = 0.80   # Dark oxidized steel rail absorptivity (alpha)
RAIL_GEOM_EXPOSURE_FACTOR = 0.42 # Sunlit projected area to total convective/radiative perimeter ratio
RAIL_RADIATIVE_H = 6.0           # Linearized radiative heat transfer coefficient [W/(m^2*K)]
RAIL_UPLIFT_MIN_C = 0.0
RAIL_UPLIFT_MAX_C = 22.0         # Physical upper bound on rail-air differential under high insolation & calm wind
RAIL_STRESS_THRESHOLDS_C = {
    "critical_cwr_stress": 65.0,  # >= +25 C above T_neutral
    "high_cwr_stress": 58.0,      # >= +18 C above T_neutral
    "watch_cwr": 50.0,            # >= +10 C above T_neutral
}
RAIL_TEMP_DISCLAIMER = (
    "Modeled steel surface proxy assuming standard dark oxidized rail emissivity (alpha=0.80) "
    "and unshaded ballast exposure against a 40.0 C hot-climate CWR neutral reference; "
    "not a substitute for in-situ trackside rail thermometers or local destressing records."
)


def estimate_rail_temp_c(air_max_c, shortwave_rad_mj_m2=None, wind_10m_kmh=None):
    """
    Estimates daily peak rail head steel temperature T_rail [deg C] from daily max air
    temperature, daily shortwave radiation sum [MJ/m^2], and 10m wind speed [km/h].

    Uses a steady-state railway energy-balance uplift bounded to [0.0, 22.0] deg C:
      I_peak = clip(36.3 * R_sum, 0, 1100) [W/m^2]
      v_eff  = max(0.5, 0.55 * (wind_10m_kmh / 3.6)) [m/s] (track-level boundary attenuation)
      h_c    = 8.0 + 4.5 * (v_eff ** 0.8) [W/(m^2*K)]
      dT     = clip((f_geom * alpha * I_peak) / (h_c + h_r), 0.0, 22.0)

    Falls back to a documented empirical daytime uplift when solar radiation is null.
    Returns (rail_temp_c, uplift_c, used_fallback_bool).
    """
    t_air = float(air_max_c)
    if shortwave_rad_mj_m2 is None or (isinstance(shortwave_rad_mj_m2, float) and math.isnan(shortwave_rad_mj_m2)):
        uplift = max(RAIL_UPLIFT_MIN_C, min(0.35 * t_air - 1.0, 18.0))
        return round(t_air + uplift, 1), round(uplift, 1), True

    r_sum = max(0.0, float(shortwave_rad_mj_m2))
    i_peak = min(36.3 * r_sum, 1100.0)

    if wind_10m_kmh is None or (isinstance(wind_10m_kmh, float) and math.isnan(wind_10m_kmh)):
        v_10m_ms = 3.0  # Moderate reference 10m wind speed when wind forecast is null
    else:
        v_10m_ms = max(0.0, float(wind_10m_kmh) / 3.6)

    v_eff = max(0.5, 0.55 * v_10m_ms)
    h_c = 8.0 + 4.5 * (v_eff ** 0.8)
    raw_uplift = (RAIL_GEOM_EXPOSURE_FACTOR * RAIL_SOLAR_ABSORPTIVITY * i_peak) / (h_c + RAIL_RADIATIVE_H)
    uplift = max(RAIL_UPLIFT_MIN_C, min(raw_uplift, RAIL_UPLIFT_MAX_C))
    return round(t_air + uplift, 1), round(uplift, 1), False


def classify_rail_stress_tier(rail_temp_c):
    """Classifies estimated peak rail temperature into CWR thermal stress proxy bands."""
    if rail_temp_c >= RAIL_STRESS_THRESHOLDS_C["critical_cwr_stress"]:
        return "critical_cwr_stress"
    if rail_temp_c >= RAIL_STRESS_THRESHOLDS_C["high_cwr_stress"]:
        return "high_cwr_stress"
    if rail_temp_c >= RAIL_STRESS_THRESHOLDS_C["watch_cwr"]:
        return "watch_cwr"
    return "normal_thermal"


def _compute_backoff_seconds(attempt, retry_after_header=None):
    """Computes exponential jittered backoff (capped at BACKOFF_MAX_SEC), honoring numeric Retry-After."""
    if retry_after_header is not None:
        try:
            retry_after = float(str(retry_after_header).strip())
            if retry_after > 0:
                return min(retry_after, 120.0)
        except ValueError:
            pass
    base = min(BACKOFF_BASE_SEC * (2 ** attempt), BACKOFF_MAX_SEC)
    jitter = random.uniform(0.0, min(2.0, base * 0.25))
    return min(base + jitter, BACKOFF_MAX_SEC)


def get_memory_usage_mb():
    """Returns current process RSS memory in MB."""
    process = psutil.Process(os.getpid())
    return process.memory_info().rss / (1024 * 1024)


def fetch_live_daily_forecasts(cells_df, grid_points_lookup=None, cache_file="live_forecast_cache.json"):
    """
    Fetches 7-day hourly and daily temperature forecasts from Open-Meteo.
    Queries at each cell's snapped ERA5 grid point (gp_lat, gp_lon) when available so
    the forecast and 1991-2020 ERA5 baseline share the exact same location and elevation,
    eliminating terrain/elevation mismatch artefacts and deduplicating API calls across
    cells that share a grid point.
    """
    total_cells = len(cells_df)
    results = {}

    # Check cache if valid (< 6 hours old)
    if os.path.exists(cache_file):
        file_age_hours = (time.time() - os.path.getmtime(cache_file)) / 3600.0
        if file_age_hours < 6.0:
            print(f"Loading cached live forecast from {cache_file} (age: {file_age_hours:.1f} hours)...")
            try:
                with open(cache_file, "r", encoding="utf-8") as f:
                    cached_data = json.load(f)
                # Verify schema has daily_mean_c and shortwave_radiation_sum
                sample_val = next(iter(cached_data.values())) if cached_data else {}
                if len(cached_data) == total_cells and "daily_mean_c" in sample_val and "shortwave_radiation_sum" in sample_val:
                    return cached_data
            except Exception as e:
                print(f"Cache load failed: {e}. Fetching fresh data...")

    # Build deduplicated query list: unique snapped ERA5 grid points (or cell centroid if unmapped)
    query_targets = []  # list of (key, lat, lon, [cell_ids], fallback_air_max)
    target_index = {}
    for _, row in cells_df.iterrows():
        c_id = row["cell_id"]
        in_cov = bool(row.get("in_grid_coverage", False))
        gp_id = row.get("nearest_grid_point_id") if in_cov else None
        if grid_points_lookup and gp_id and gp_id in grid_points_lookup:
            q_key = gp_id
            q_lat, q_lon = grid_points_lookup[gp_id]
        else:
            q_key = f"cell:{c_id}"
            q_lat, q_lon = float(row["api_lat"]), float(row["api_lon"])

        if q_key not in target_index:
            target_index[q_key] = len(query_targets)
            query_targets.append({
                "key": q_key,
                "lat": q_lat,
                "lon": q_lon,
                "cell_ids": [c_id],
                "fallback_air_max": float(row.get("air_max_c", 35.0)) if pd.notnull(row.get("air_max_c")) else 35.0,
            })
        else:
            query_targets[target_index[q_key]]["cell_ids"].append(c_id)

    total_targets = len(query_targets)
    print(f"Fetching fresh 7-day hourly & daily forecast from Open-Meteo for {total_targets} unique grid points (covering {total_cells} cells)...")
    total_batches = math.ceil(total_targets / BATCH_SIZE)

    for b in range(total_batches):
        start_idx = b * BATCH_SIZE
        end_idx = min(start_idx + BATCH_SIZE, total_targets)
        batch_targets = query_targets[start_idx:end_idx]

        lats = [t["lat"] for t in batch_targets]
        lons = [t["lon"] for t in batch_targets]

        params = {
            "latitude": lats,
            "longitude": lons,
            "daily": [
                "temperature_2m_max",
                "temperature_2m_mean",
                "shortwave_radiation_sum",
                "wind_speed_10m_max",
            ],
            "hourly": ["temperature_2m"],
            "timezone": "auto",
            "forecast_days": 7
        }

        success = False
        for attempt in range(MAX_RETRIES):
            try:
                resp = requests.get(OPEN_METEO_URL, params=params, timeout=REQUEST_TIMEOUT_SEC)
                if resp.status_code == 200:
                    data = resp.json()
                    if isinstance(data, dict):
                        data = [data]

                    for i, loc in enumerate(data):
                        target = batch_targets[i]
                        d = loc.get("daily", {})
                        dates = d.get("time", [])
                        max_temps = [v for v in d.get("temperature_2m_max", []) if v is not None]
                        api_daily_means = [v for v in d.get("temperature_2m_mean", []) if v is not None]
                        rad_sums = d.get("shortwave_radiation_sum", [])
                        wind_maxes = d.get("wind_speed_10m_max", [])

                        h = loc.get("hourly", {})
                        h_times = h.get("time", [])
                        h_temps = h.get("temperature_2m", [])

                        # Group hourly temperatures by date to compute precise 24-hr local means
                        day_hourly = {}
                        for t_str, temp in zip(h_times, h_temps):
                            if temp is not None:
                                day_key = t_str[:10]
                                day_hourly.setdefault(day_key, []).append(temp)

                        mean_temps = []
                        for dt_str in dates:
                            h_vals = day_hourly.get(dt_str, [])
                            if h_vals:
                                mean_temps.append(round(float(np.mean(h_vals)), 2))
                            else:
                                idx = len(mean_temps)
                                if idx < len(api_daily_means):
                                    mean_temps.append(float(api_daily_means[idx]))
                                elif idx < len(max_temps):
                                    mean_temps.append(float(max_temps[idx]) - 5.0)
                                else:
                                    mean_temps.append(25.0)

                        if dates and max_temps:
                            entry = {
                                "dates": dates,
                                "daily_max_c": max_temps,
                                "daily_mean_c": mean_temps,
                                "shortwave_radiation_sum": rad_sums,
                                "wind_speed_10m_max": wind_maxes,
                            }
                        else:
                            fb_max = target["fallback_air_max"]
                            entry = {
                                "dates": [datetime.date.today().isoformat()],
                                "daily_max_c": [fb_max],
                                "daily_mean_c": [fb_max - 6.0],
                                "shortwave_radiation_sum": [None],
                                "wind_speed_10m_max": [None],
                            }
                        for c_id in target["cell_ids"]:
                            results[c_id] = entry
                    success = True
                    break
                elif resp.status_code == 429:
                    wait_sec = _compute_backoff_seconds(attempt, resp.headers.get("Retry-After"))
                    print(
                        f"Batch {b + 1}/{total_batches} HTTP 429 (rate limit), "
                        f"attempt {attempt + 1}/{MAX_RETRIES}, backing off {wait_sec:.1f}s...",
                        flush=True,
                    )
                    if attempt < MAX_RETRIES - 1:
                        time.sleep(wait_sec)
                else:
                    wait_sec = min(3.0 * (2 ** attempt), 30.0) + random.uniform(0.0, 1.0)
                    print(
                        f"Batch {b + 1}/{total_batches} HTTP {resp.status_code}, "
                        f"attempt {attempt + 1}/{MAX_RETRIES}, retrying in {wait_sec:.1f}s...",
                        flush=True,
                    )
                    if attempt < MAX_RETRIES - 1:
                        time.sleep(wait_sec)
            except (requests.exceptions.Timeout, requests.exceptions.ConnectionError) as ex:
                wait_sec = _compute_backoff_seconds(attempt)
                print(
                    f"Batch {b + 1}/{total_batches} timeout/connection error "
                    f"(attempt {attempt + 1}/{MAX_RETRIES}): {ex}, backing off {wait_sec:.1f}s...",
                    flush=True,
                )
                if attempt < MAX_RETRIES - 1:
                    time.sleep(wait_sec)
            except Exception as ex:
                wait_sec = min(3.0 * (2 ** attempt), 30.0) + random.uniform(0.0, 1.0)
                print(
                    f"Batch {b + 1}/{total_batches} attempt {attempt + 1}/{MAX_RETRIES} "
                    f"error: {ex}, retrying in {wait_sec:.1f}s...",
                    flush=True,
                )
                if attempt < MAX_RETRIES - 1:
                    time.sleep(wait_sec)

        if not success:
            error_msg = f"CRITICAL: Open-Meteo batch {b + 1}/{total_batches} failed after {MAX_RETRIES} retries. Aborting pipeline to prevent stale/corrupt deployment."
            print(error_msg, file=sys.stderr)
            raise RuntimeError(error_msg)

        if b < total_batches - 1:
            time.sleep(INTER_BATCH_DELAY_SEC)  # Polite rate-limit delay between batches

    print(f"Successfully retrieved forecasts for {len(results)} cells.")
    try:
        with open(cache_file, "w", encoding="utf-8") as f:
            json.dump(results, f)
        print(f"Cached forecast responses to {cache_file}")
    except Exception as e:
        print(f"Failed to write cache: {e}")

    return results


def score_cell_forecast(cell_row, f_entry, base_lookup, gate_lookup, gate_c=GATE_C):
    """
    Evaluates a single cell's 7-day forecast against the baseline and heat risk gate.
    Used by both the live operational pipeline and the validation benchmark suite.
    """
    c_id = cell_row["cell_id"]
    in_cov = bool(cell_row["in_grid_coverage"])
    pt_id = cell_row["nearest_grid_point_id"] if in_cov else None
    dist_km = float(cell_row["dist_to_grid_point_km"]) if pd.notnull(cell_row["dist_to_grid_point_km"]) else None
    cell_hist_max = float(cell_row["air_max_c"]) if pd.notnull(cell_row["air_max_c"]) else 42.0

    dates = f_entry.get("dates", [])
    daily_maxes = f_entry.get("daily_max_c", [])
    daily_means = f_entry.get("daily_mean_c", [])
    rad_sums = f_entry.get("shortwave_radiation_sum", [])
    wind_maxes = f_entry.get("wind_speed_10m_max", [])

    if not dates or not daily_maxes or not daily_means:
        dates = [datetime.date.today().isoformat()]
        daily_maxes = [cell_hist_max]
        daily_means = [cell_hist_max - 6.0]

    # Compute 7-day peak physical rail steel temperature (T_rail) & CWR stress proxy
    daily_rail_estimates = []
    for idx_d, (d_str, t_max) in enumerate(zip(dates, daily_maxes)):
        r_val = rad_sums[idx_d] if idx_d < len(rad_sums) else None
        w_val = wind_maxes[idx_d] if idx_d < len(wind_maxes) else None
        t_rail, uplift, _ = estimate_rail_temp_c(t_max, r_val, w_val)
        daily_rail_estimates.append((t_rail, uplift, d_str))
    daily_rail_estimates.sort(key=lambda x: x[0], reverse=True)
    peak_rail_temp_c, rail_temp_uplift_c, peak_rail_day = daily_rail_estimates[0]
    rail_delta_from_neutral_c = round(peak_rail_temp_c - RAIL_NEUTRAL_TEMP_C, 1)
    rail_stress_tier = classify_rail_stress_tier(peak_rail_temp_c)

    if in_cov and pt_id and pt_id in gate_lookup:
        daily_z_scores = []
        for d_str, t_mean, t_max in zip(dates, daily_means, daily_maxes):
            try:
                dt = datetime.date.fromisoformat(d_str)
                doy = dt.timetuple().tm_yday
            except Exception:
                doy = 1
            mu, sigma = base_lookup.get((pt_id, doy), (t_mean, 2.0))
            z_day = (t_mean - mu) / sigma if sigma > 0 else 0.0
            daily_z_scores.append((z_day, d_str, t_mean, t_max))

        daily_z_scores.sort(key=lambda x: x[0], reverse=True)
        peak_z, peak_day, peak_mean, peak_max = daily_z_scores[0]
        max_forecast_max_c = max(daily_maxes)
        max_forecast_mean_c = max(daily_means)

        mj_p95_ref = gate_lookup[pt_id]
        gate_threshold = mj_p95_ref - gate_c
        gate_passed = max_forecast_mean_c >= gate_threshold

        if gate_passed:
            if peak_z >= 2.0:
                tier = "strong_anomaly"
            elif peak_z >= 1.2:
                tier = "elevated_anomaly"
            elif peak_z >= 0.5:
                tier = "mild_anomaly"
            else:
                tier = "near_normal"
        else:
            tier = "near_normal"

        return {
            "engine": "punjab_zscore",
            "grid_point_id": pt_id,
            "dist_to_grid_point_km": round(dist_km, 1) if dist_km is not None else None,
            "peak_day": peak_day,
            "forecast_mean_c": round(float(peak_mean), 1),
            "forecast_max_c": round(float(max_forecast_max_c), 1),
            "z": round(float(peak_z), 2),
            "margin": None,
            "gate_passed": bool(gate_passed),
            "tier": tier,
            "peak_rail_temp_c": peak_rail_temp_c,
            "rail_temp_uplift_c": rail_temp_uplift_c,
            "rail_delta_from_neutral_c": rail_delta_from_neutral_c,
            "peak_rail_day": peak_rail_day,
            "rail_stress_tier": rail_stress_tier,
        }, tier, "punjab_zscore"

    else:
        max_idx = int(np.argmax(daily_maxes))
        peak_day = dates[max_idx] if max_idx < len(dates) else dates[0]
        max_forecast_max_c = max(daily_maxes)
        peak_mean = daily_means[max_idx] if max_idx < len(daily_means) else (max_forecast_max_c - 5.0)
        margin = max_forecast_max_c - cell_hist_max

        if margin >= 0.0:
            tier = "strong_anomaly"
        elif margin >= -2.0:
            tier = "elevated_anomaly"
        elif margin >= -5.0:
            tier = "mild_anomaly"
        else:
            tier = "near_normal"

        return {
            "engine": "fallback",
            "grid_point_id": None,
            "dist_to_grid_point_km": round(dist_km, 1) if dist_km is not None else None,
            "peak_day": peak_day,
            "forecast_mean_c": round(float(peak_mean), 1),
            "forecast_max_c": round(float(max_forecast_max_c), 1),
            "z": None,
            "margin": round(float(margin), 1),
            "gate_passed": False,
            "tier": tier,
            "peak_rail_temp_c": peak_rail_temp_c,
            "rail_temp_uplift_c": rail_temp_uplift_c,
            "rail_delta_from_neutral_c": rail_delta_from_neutral_c,
            "peak_rail_day": peak_rail_day,
            "rail_stress_tier": rail_stress_tier,
        }, tier, "fallback"


def evaluate_forecast_dataset(df_cells, forecast_data, base_lookup, gate_lookup, gate_c=GATE_C):
    """
    Evaluates all cells in a dataset using score_cell_forecast.
    """
    cells_output = {}
    tier_counts = {
        "strong_anomaly": 0,
        "elevated_anomaly": 0,
        "mild_anomaly": 0,
        "near_normal": 0
    }
    engine_counts = {
        "punjab_zscore": 0,
        "fallback": 0
    }

    for _, cell_row in df_cells.iterrows():
        c_id = cell_row["cell_id"]
        f_entry = forecast_data.get(c_id, {})
        cell_dict, tier, engine = score_cell_forecast(cell_row, f_entry, base_lookup, gate_lookup, gate_c=gate_c)
        cells_output[c_id] = cell_dict
        tier_counts[tier] += 1
        engine_counts[engine] += 1

    return cells_output, tier_counts, engine_counts


def run_pipeline():
    start_time = time.time()
    print("=" * 70)
    print("ThermoRail: Step 4 - Hybrid Risk & Forecast Engine (Daily Mean / 1991-2020)")
    print("=" * 70)
    print(f"Initial Memory: {get_memory_usage_mb():.1f} MB")

    unified_baselines_parquet = "pakistan_grid_point_baselines.parquet"
    unified_gate_csv = "pakistan_grid_point_gate_p95.csv"
    baselines_parquet = unified_baselines_parquet if os.path.exists(unified_baselines_parquet) else "punjab_grid_point_baselines.parquet"
    baselines_csv = "punjab_grid_point_baselines.csv"
    gate_csv = unified_gate_csv if os.path.exists(unified_gate_csv) else "punjab_grid_point_gate_p95.csv"
    cell_mapping_csv = "cell_grid_mapping.csv"
    output_forecast_json = "forecast.json"
    web_forecast_json = os.path.join("web", "public", "data", "forecast.json")

    # 1. Load baselines, gate thresholds, and cell mapping
    if os.path.exists(baselines_parquet):
        print(f"Loading 1991-2020 daily mean baselines from {baselines_parquet}...")
        df_base = pd.read_parquet(baselines_parquet)
    elif os.path.exists(baselines_csv):
        print(f"Loading 1991-2020 daily mean baselines from {baselines_csv}...")
        df_base = pd.read_csv(baselines_csv)
    else:
        raise FileNotFoundError(f"Missing baselines table ({baselines_parquet} or {baselines_csv}). Run Step 1 first.")

    if not os.path.exists(gate_csv):
        raise FileNotFoundError(f"Missing {gate_csv}. Run Step 1 first.")
    if not os.path.exists(cell_mapping_csv):
        raise FileNotFoundError(f"Missing {cell_mapping_csv}. Run Step 2 first.")

    # Determine column names for mean and std
    col_mean = "mean_daily_mean_c" if "mean_daily_mean_c" in df_base.columns else "mean_daily_max_c"
    col_std = "std_daily_mean_c" if "std_daily_mean_c" in df_base.columns else "std_daily_max_c"

    # Fast baseline lookup: (grid_point_id, day_of_year) -> (mean, std)
    base_lookup = {
        (gid, int(doy)): (float(m), float(s))
        for gid, doy, m, s in zip(
            df_base["grid_point_id"],
            df_base["day_of_year"],
            df_base[col_mean],
            df_base[col_std],
        )
    }

    print(f"Loading May-June daily mean P95 gate thresholds from {gate_csv}...")
    df_gate = pd.read_csv(gate_csv)
    col_p95 = "may_june_p95_daily_mean_c" if "may_june_p95_daily_mean_c" in df_gate.columns else ("may_june_p95_c" if "may_june_p95_c" in df_gate.columns else df_gate.columns[1])
    gate_lookup = dict(zip(df_gate["grid_point_id"], df_gate[col_p95]))

    print(f"Loading cell-to-grid mapping from {cell_mapping_csv}...")
    df_cells = pd.read_csv(cell_mapping_csv)
    total_cells = len(df_cells)
    print(f"Loaded {total_cells} cells.")

    grid_points_csv = "pakistan_grid_points.csv"
    grid_points_lookup = {}
    if os.path.exists(grid_points_csv):
        df_gp = pd.read_csv(grid_points_csv)
        grid_points_lookup = {
            r["grid_point_id"]: (float(r["lat"]), float(r["lon"]))
            for _, r in df_gp.iterrows()
        }
        print(f"Loaded {len(grid_points_lookup)} ERA5 grid point coordinates from {grid_points_csv} for elevation-matched forecasting.")

    # 2. Fetch live 7-day hourly & daily forecasts (at snapped ERA5 grid points)
    forecast_data = fetch_live_daily_forecasts(df_cells, grid_points_lookup=grid_points_lookup)

    # 3. Evaluate each cell with hybrid scoring and heat gate
    print("\nEvaluating hybrid risk tiers and heat risk gate across all cells...")
    cells_output, tier_counts, engine_counts = evaluate_forecast_dataset(
        df_cells, forecast_data, base_lookup, gate_lookup, gate_c=GATE_C
    )

    # 4. Assemble final lightweight forecast payload
    rail_stress_summary = {
        "critical_cwr_stress": 0,
        "high_cwr_stress": 0,
        "watch_cwr": 0,
        "normal_thermal": 0,
    }
    for c_val in cells_output.values():
        rail_stress_summary[c_val["rail_stress_tier"]] += 1

    now_utc = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    forecast_payload = {
        "metadata": {
            "title": "Pakistan ThermoRail - 7-Day Live Rail Heat Anomaly Forecast",
            "generated_at": now_utc,
            "climatological_variable": "24-hour daily mean temperature (temperature_2m)",
            "baseline_period": "1991-2020 WMO Standard Climatological Normal",
            "statistical_metric": "Daily mean Z-score relative to DOY baseline (+/-7 day window)",
            "heat_gate_parameter_c": GATE_C,
            "gate_rule": f"Flagged anomaly requires forecast daily mean >= (grid point May-June P95 daily mean - {GATE_C} deg C)",
            "gate_rationale": "Suppresses mild seasonal or winter alerts; piece must experience near-summer peak thermal conditions to trigger risk tiers",
            "fallback_note": (
                "All 787 railway cells nationwide use 1991-2020 ERA5 daily mean Z-score baselines and May-June P95 gates (0 fallback cells)."
                if engine_counts["fallback"] == 0
                else "Non-Punjab corridors use arbitrary stopgap cutoffs (-2.0 C, -5.0 C) against 2026 summer maximum until 1991-2020 baselines are extended nationwide"
            ),
            "apply_bias_correction": APPLY_BIAS_CORRECTION,
            "baseline_dataset": baselines_parquet,
            "gate_dataset": gate_csv,
            "rail_temp_model": {
                "formulation": "T_rail = T_air_max + clip((f_geom * alpha * I_peak) / (h_c(v_eff) + h_r), 0, 22)",
                "neutral_temp_c": RAIL_NEUTRAL_TEMP_C,
                "alpha": RAIL_SOLAR_ABSORPTIVITY,
                "f_geom": RAIL_GEOM_EXPOSURE_FACTOR,
                "h_r_w_m2k": RAIL_RADIATIVE_H,
                "uplift_bounds_c": [RAIL_UPLIFT_MIN_C, RAIL_UPLIFT_MAX_C],
                "stress_thresholds_c": RAIL_STRESS_THRESHOLDS_C,
                "rail_temp_disclaimer": RAIL_TEMP_DISCLAIMER,
            },
            "total_cells": total_cells,
            "engine_counts": engine_counts,
            "tier_summary": tier_counts,
            "rail_stress_summary": rail_stress_summary,
        },
        "cells": cells_output
    }

    # 5. Export lightweight JSON files
    os.makedirs(os.path.dirname(web_forecast_json), exist_ok=True)
    for p in [output_forecast_json, web_forecast_json]:
        with open(p, "w", encoding="utf-8") as f:
            json.dump(forecast_payload, f, indent=2)
        print(f"Exported lightweight forecast to {p} ({os.path.getsize(p) / 1024:.1f} KB)")

    total_time = time.time() - start_time
    print("\n" + "=" * 70)
    print("ThermoRail: Pipeline Execution Summary")
    print("=" * 70)
    print(f"Total Processed Cells: {total_cells}")
    print(f"  * Punjab Grid Z-Score Engine: {engine_counts['punjab_zscore']} cells")
    print(f"  * National Fallback Engine:   {engine_counts['fallback']} cells")
    print("\nTier Distribution:")
    for tier_name, count in tier_counts.items():
        pct = (count / total_cells) * 100
        print(f"  * {tier_name:18}: {count:4d} cells ({pct:5.1f}%)")
    print(f"\nExecution Duration: {total_time:.2f}s | Peak Memory: {get_memory_usage_mb():.1f} MB")
    print("=" * 70)

    return forecast_payload


if __name__ == "__main__":
    run_pipeline()
