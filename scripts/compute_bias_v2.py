#!/usr/bin/env python3
"""
Pakistan ThermoRail: Bias Correction v2 (Heat Season Inter-Annual Protocol)
Branch: bias-correction

Protocol 1: Fit on April-June 2025 (91 days), Test on April-June 2026 (91 days).
Protocol 2 (Intra-annual alternative): Fit on April-May 2026 (61 days), Test on June 2026 (30 days).

Strict Decision Rule (Directive 3):
- Only apply correction if:
  1) Most cells (>50% of 515) improve MAE.
  2) NO corridor point gets worse by more than 0.3 deg C.
- Otherwise: report results, apply to nothing. No cherry-picking.
"""

import sys
import os
import json
import time
import math
import datetime
import numpy as np
import pandas as pd
import requests

HIST_FORECAST_URL = "https://historical-forecast-api.open-meteo.com/v1/forecast"
BATCH_SIZE = 25

CORRIDOR_10_PTS = ["G009", "G068", "G172", "G203", "G253", "G304", "G353", "G398", "G430", "G499"]


def fetch_forecast_data(cells_df, start_date, end_date, cache_file):
    """
    Fetches daily mean and max temperature from Historical Forecast API with caching.
    """
    total = len(cells_df)
    results = {}

    if os.path.exists(cache_file):
        try:
            with open(cache_file, "r", encoding="utf-8") as f:
                results = json.load(f)
            missing = [cid for cid in cells_df["cell_id"] if cid not in results]
            if not missing:
                print(f"Loaded all {total} cells from {cache_file}.")
                return results
            else:
                print(f"Cache partially present ({len(results)}/{total}). Fetching remaining {len(missing)} cells...")
        except Exception as e:
            print(f"Error reading cache {cache_file}: {e}")

    total_batches = math.ceil(total / BATCH_SIZE)
    print(f"Fetching Historical Forecast API for {total} cells ({start_date} to {end_date})...")

    for b in range(total_batches):
        start_idx = b * BATCH_SIZE
        end_idx = min(start_idx + BATCH_SIZE, total)
        sub_df = cells_df.iloc[start_idx:end_idx]

        needed = sub_df[~sub_df["cell_id"].isin(results)]
        if needed.empty:
            continue

        lats = needed["api_lat"].tolist()
        lons = needed["api_lon"].tolist()
        cids = needed["cell_id"].tolist()

        params = {
            "latitude": lats,
            "longitude": lons,
            "start_date": start_date,
            "end_date": end_date,
            "daily": ["temperature_2m_mean", "temperature_2m_max"],
            "timezone": "auto"
        }

        success = False
        for attempt in range(6):
            try:
                resp = requests.get(HIST_FORECAST_URL, params=params, timeout=40)
                if resp.status_code == 200:
                    data = resp.json()
                    if isinstance(data, dict):
                        data = [data]
                    for i, loc in enumerate(data):
                        cid = cids[i]
                        d = loc.get("daily", {})
                        results[cid] = {
                            "dates": d.get("time", []),
                            "daily_mean_c": d.get("temperature_2m_mean", []),
                            "daily_max_c": d.get("temperature_2m_max", [])
                        }
                    success = True
                    break
                elif resp.status_code == 429:
                    wait_sec = 20.0 if attempt == 0 else (35.0 if attempt == 1 else 60.0)
                    print(f"Batch {b + 1} HTTP 429 (rate limit), backing off {wait_sec:.0f}s (attempt {attempt + 1}/6)...", flush=True)
                    time.sleep(wait_sec)
                else:
                    wait_sec = 5.0 * (attempt + 1)
                    print(f"Batch {b + 1} HTTP {resp.status_code}, retrying in {wait_sec:.0f}s...", flush=True)
                    time.sleep(wait_sec)
            except Exception as ex:
                wait_sec = 5.0 * (attempt + 1)
                print(f"Batch {b + 1} attempt {attempt + 1} error: {ex}, retrying in {wait_sec:.0f}s...", flush=True)
                time.sleep(wait_sec)

        if not success:
            raise RuntimeError(f"Failed to fetch batch {b + 1}/{total_batches} from Historical Forecast API.")

        with open(cache_file, "w", encoding="utf-8") as f:
            json.dump(results, f)
        print(f"Fetched batch {b + 1}/{total_batches} ({len(results)}/{total} cells cached).", flush=True)
        time.sleep(1.5)

    return results


def fetch_corridor_points_direct(pts_list, st_df, start_date, end_date):
    """
    Fetches direct grid point forecasts at exact coordinates.
    """
    results = {}
    for pt in pts_list:
        lat = float(st_df.loc[pt, "lat"])
        lon = float(st_df.loc[pt, "lon"])
        for attempt in range(5):
            try:
                resp = requests.get(HIST_FORECAST_URL, params={
                    "latitude": lat,
                    "longitude": lon,
                    "start_date": start_date,
                    "end_date": end_date,
                    "daily": ["temperature_2m_mean", "temperature_2m_max"],
                    "timezone": "auto"
                }, timeout=25)
                if resp.status_code == 200:
                    d = resp.json().get("daily", {})
                    results[pt] = {
                        "dates": d.get("time", []),
                        "daily_mean_c": d.get("temperature_2m_mean", [])
                    }
                    break
                elif resp.status_code == 429:
                    time.sleep(20.0)
                else:
                    time.sleep(3.0)
            except Exception as ex:
                time.sleep(3.0)
        time.sleep(0.3)
    return results


def evaluate_protocol(name, df_cells, f_train, f_test, era5_lookup, pts_direct_train, pts_direct_test, st_df):
    print("=" * 80)
    print(f"Evaluating: {name}")
    print("=" * 80)

    cell_results = []
    for _, r in df_cells.iterrows():
        cid = r["cell_id"]
        pt = r["nearest_grid_point_id"]

        # Train bias
        tr_entry = f_train.get(cid, {})
        tr_dates = tr_entry.get("dates", [])
        tr_means = tr_entry.get("daily_mean_c", [])

        tr_gaps = []
        for dt_str, m_val in zip(tr_dates, tr_means):
            if (pt, dt_str) in era5_lookup and m_val is not None:
                tr_gaps.append(m_val - era5_lookup[(pt, dt_str)])

        if not tr_gaps:
            continue
        cell_train_bias = float(np.mean(tr_gaps))

        # Test evaluation
        te_entry = f_test.get(cid, {})
        te_dates = te_entry.get("dates", [])
        te_means = te_entry.get("daily_mean_c", [])

        raw_res = []
        corr_res = []
        for dt_str, m_val in zip(te_dates, te_means):
            if (pt, dt_str) in era5_lookup and m_val is not None:
                e_val = era5_lookup[(pt, dt_str)]
                gap = m_val - e_val
                raw_res.append(gap)
                corr_res.append(gap - cell_train_bias)

        if not raw_res:
            continue

        raw_mae = float(np.mean(np.abs(raw_res)))
        corr_mae = float(np.mean(np.abs(corr_res)))
        delta_mae = corr_mae - raw_mae  # < 0 means improved
        raw_rmse = float(np.sqrt(np.mean(np.array(raw_res)**2)))
        corr_rmse = float(np.sqrt(np.mean(np.array(corr_res)**2)))
        raw_mean_b = float(np.mean(raw_res))
        corr_mean_b = float(np.mean(corr_res))

        cell_results.append({
            "cell_id": cid,
            "nearest_grid_point_id": pt,
            "train_bias": cell_train_bias,
            "raw_test_bias": raw_mean_b,
            "corr_test_bias": corr_mean_b,
            "raw_mae": raw_mae,
            "corr_mae": corr_mae,
            "delta_mae": delta_mae,
            "improved": corr_mae < raw_mae,
            "raw_rmse": raw_rmse,
            "corr_rmse": corr_rmse
        })

    df_res = pd.DataFrame(cell_results)
    n_cells = len(df_res)
    n_improved = int(df_res["improved"].sum())
    pct_improved = (n_improved / n_cells) * 100
    n_worse = n_cells - n_improved
    pct_worse = (n_worse / n_cells) * 100

    df_worse = df_res[~df_res["improved"]]
    avg_harm = float(df_worse["delta_mae"].mean()) if not df_worse.empty else 0.0
    med_harm = float(df_worse["delta_mae"].median()) if not df_worse.empty else 0.0
    max_harm = float(df_worse["delta_mae"].max()) if not df_worse.empty else 0.0

    overall_raw_mae = float(df_res["raw_mae"].mean())
    overall_corr_mae = float(df_res["corr_mae"].mean())
    overall_raw_rmse = float(df_res["raw_rmse"].mean())
    overall_corr_rmse = float(df_res["corr_rmse"].mean())
    overall_raw_bias = float(df_res["raw_test_bias"].mean())
    overall_corr_bias = float(df_res["corr_test_bias"].mean())

    print(f"\n--- 515 Cells Summary ({name}) ---")
    print(f"Total Evaluated Cells: {n_cells}")
    print(f"  * Cells where MAE Improved: {n_improved} / {n_cells} ({pct_improved:.1f}%)")
    print(f"  * Cells where MAE Got Worse: {n_worse} / {n_cells} ({pct_worse:.1f}%)")
    if not df_worse.empty:
        print(f"  * Size of Harm for Worse Cells: Mean = +{avg_harm:.3f} °C | Median = +{med_harm:.3f} °C | Max = +{max_harm:.3f} °C")
    print(f"Overall Test MAE:  Raw = {overall_raw_mae:.3f} °C --> Corrected = {overall_corr_mae:.3f} °C (Δ: {overall_corr_mae - overall_raw_mae:+.3f} °C, {((overall_raw_mae-overall_corr_mae)/overall_raw_mae)*100:+.1f}%)")
    print(f"Overall Test RMSE: Raw = {overall_raw_rmse:.3f} °C --> Corrected = {overall_corr_rmse:.3f} °C (Δ: {overall_corr_rmse - overall_raw_rmse:+.3f} °C, {((overall_raw_rmse-overall_corr_rmse)/overall_raw_rmse)*100:+.1f}%)")
    print(f"Overall Test Bias: Raw = {overall_raw_bias:+.3f} °C --> Corrected = {overall_corr_bias:+.3f} °C")

    # Evaluate 10 Corridor Points (Direct Point Coordinates)
    corridor_rows = []
    any_corridor_exceeds_03 = False
    worst_corridor_harm = -999.0
    worst_corridor_pt = None

    print("\n--- 10 Rail Corridor Grid Points Evaluation ---")
    print(f"{'Point':6} | {'Location Name':22} | {'Train Bias':10} | {'Raw Test B':10} | {'Corr Test B':11} | {'Raw MAE':8} | {'Corr MAE':8} | {'Δ MAE':8} | {'Exceeds +0.3C?'}")
    print("-" * 115)

    for pt in CORRIDOR_10_PTS:
        pt_name = st_df.loc[pt, "name"]
        tr_d = pts_direct_train.get(pt, {})
        te_d = pts_direct_test.get(pt, {})

        tr_dates = tr_d.get("dates", [])
        tr_means = tr_d.get("daily_mean_c", [])
        te_dates = te_d.get("dates", [])
        te_means = te_d.get("daily_mean_c", [])

        tr_gaps = [m - era5_lookup[(pt, dt)] for dt, m in zip(tr_dates, tr_means) if (pt, dt) in era5_lookup and m is not None]
        pt_train_b = float(np.mean(tr_gaps)) if tr_gaps else 0.0

        raw_r = []
        corr_r = []
        for dt, m in zip(te_dates, te_means):
            if (pt, dt) in era5_lookup and m is not None:
                gap = m - era5_lookup[(pt, dt)]
                raw_r.append(gap)
                corr_r.append(gap - pt_train_b)

        r_mae = float(np.mean(np.abs(raw_r))) if raw_r else 0.0
        c_mae = float(np.mean(np.abs(corr_r))) if corr_r else 0.0
        d_mae = c_mae - r_mae
        r_bias = float(np.mean(raw_r)) if raw_r else 0.0
        c_bias = float(np.mean(corr_r)) if corr_r else 0.0

        exceeds_03 = d_mae > 0.30
        if exceeds_03:
            any_corridor_exceeds_03 = True
        if d_mae > worst_corridor_harm:
            worst_corridor_harm = d_mae
            worst_corridor_pt = pt

        corridor_rows.append({
            "point": pt,
            "name": pt_name,
            "train_bias": pt_train_b,
            "raw_test_bias": r_bias,
            "corr_test_bias": c_bias,
            "raw_mae": r_mae,
            "corr_mae": c_mae,
            "delta_mae": d_mae,
            "exceeds_03": exceeds_03
        })
        exceeds_str = "YES (FAIL)" if exceeds_03 else ("BETTER" if d_mae < 0 else "OK (<=0.3C)")
        print(f"{pt:6} | {pt_name:22} | {pt_train_b:+9.2f}C | {r_bias:+9.2f}C | {c_bias:+10.2f}C | {r_mae:7.2f}C | {c_mae:7.2f}C | {d_mae:+7.2f}C | {exceeds_str}")

    # Decision Rule Check:
    most_cells_improve = pct_improved > 50.0
    no_corridor_worse_than_03 = not any_corridor_exceeds_03
    can_apply = most_cells_improve and no_corridor_worse_than_03

    print("\n--- Directive 3 Decision Rule Verification ---")
    print(f"  Condition 1: Most cells improve MAE (>50%)?      --> {'PASS' if most_cells_improve else 'FAIL'} ({pct_improved:.1f}%)")
    print(f"  Condition 2: No corridor point worsens by >0.3C? --> {'PASS' if no_corridor_worse_than_03 else 'FAIL'} (Worst corridor delta MAE: {worst_corridor_harm:+.3f} °C on {worst_corridor_pt})")
    print(f"  FINAL VERDICT: {'APPLY CORRECTION' if can_apply else 'DO NOT APPLY CORRECTION (Apply to Nothing)'}")

    return {
        "df_res": df_res,
        "n_cells": n_cells,
        "n_improved": n_improved,
        "pct_improved": pct_improved,
        "n_worse": n_worse,
        "pct_worse": pct_worse,
        "avg_harm": avg_harm,
        "med_harm": med_harm,
        "max_harm": max_harm,
        "overall_raw_mae": overall_raw_mae,
        "overall_corr_mae": overall_corr_mae,
        "overall_raw_rmse": overall_raw_rmse,
        "overall_corr_rmse": overall_corr_rmse,
        "overall_raw_bias": overall_raw_bias,
        "overall_corr_bias": overall_corr_bias,
        "corridor_rows": corridor_rows,
        "most_cells_improve": most_cells_improve,
        "no_corridor_worse_than_03": no_corridor_worse_than_03,
        "can_apply": can_apply,
        "worst_corridor_harm": worst_corridor_harm,
        "worst_corridor_pt": worst_corridor_pt
    }


def main():
    print("=" * 80)
    print("Pakistan ThermoRail: Bias Correction Protocol v2")
    print("=" * 80)

    # Load cell mapping
    df_cells = pd.read_csv("cell_grid_mapping.csv")
    punjab_cells = df_cells[df_cells["in_grid_coverage"] == True].copy()
    st_df = pd.read_csv("punjab_stations.csv").set_index("station_id")

    # Load ERA5 for 2025 and 2026
    print("Loading ERA5 parquet data for 2025 and 2026...")
    df_hist = pd.read_parquet("punjab_temperature_1940_2026.parquet")
    df_era5_sub = df_hist[
        (df_hist["timestamp"] >= "2025-04-01") & (df_hist["timestamp"] <= "2026-09-24")
    ].copy()
    df_era5_sub["date"] = df_era5_sub["timestamp"].dt.strftime("%Y-%m-%d")
    era5_lookup = {(r["station_id"], r["date"]): float(r["temperature"]) for _, r in df_era5_sub.iterrows()}
    print(f"Loaded {len(era5_lookup):,} ERA5 values.")

    # 1. Fetch / Load 2025 Historical Forecast (April 1 - June 30, 2025, 91 days)
    print("\n--- Fetching / Loading Historical Forecast Data for 2025 Heat Season ---")
    f_2025 = fetch_forecast_data(
        punjab_cells,
        start_date="2025-04-01",
        end_date="2025-06-30",
        cache_file="historical_forecast_2025_cache.json"
    )

    # 2. Fetch / Load 2026 Historical Forecast (April 1 - June 30, 2026, 91 days)
    print("\n--- Fetching / Loading Historical Forecast Data for 2026 Heat Season ---")
    f_2026 = fetch_forecast_data(
        punjab_cells,
        start_date="2026-04-01",
        end_date="2026-06-30",
        cache_file="historical_forecast_cache.json"
    )

    # 3. Direct Corridor 10 Points Fetches
    print("\nFetching direct corridor 10 grid points for 2025 and 2026...")
    pts_direct_2025 = fetch_corridor_points_direct(CORRIDOR_10_PTS, st_df, "2025-04-01", "2025-06-30")
    pts_direct_2026 = fetch_corridor_points_direct(CORRIDOR_10_PTS, st_df, "2026-04-01", "2026-06-30")

    # =========================================================================
    # PROTOCOL 1: Inter-Annual Heat Season (Fit Apr-Jun 2025, Test Apr-Jun 2026)
    # =========================================================================
    res_inter = evaluate_protocol(
        "Protocol 1 (Inter-Annual): Fit Apr-Jun 2025 (91 days) --> Test Apr-Jun 2026 (91 days)",
        punjab_cells,
        f_2025,
        f_2026,
        era5_lookup,
        pts_direct_2025,
        pts_direct_2026,
        st_df
    )

    # =========================================================================
    # PROTOCOL 2: Intra-Annual Heat Season (Fit Apr-May 2026, Test Jun 2026)
    # =========================================================================
    # Filter 2026 entries into Apr-May and Jun subsets
    f_2026_apr_may = {}
    f_2026_jun = {}
    for cid, entry in f_2026.items():
        dates = entry.get("dates", [])
        means = entry.get("daily_mean_c", [])
        f_2026_apr_may[cid] = {
            "dates": [d for d in dates if "2026-04-01" <= d <= "2026-05-31"],
            "daily_mean_c": [m for d, m in zip(dates, means) if "2026-04-01" <= d <= "2026-05-31"]
        }
        f_2026_jun[cid] = {
            "dates": [d for d in dates if "2026-06-01" <= d <= "2026-06-30"],
            "daily_mean_c": [m for d, m in zip(dates, means) if "2026-06-01" <= d <= "2026-06-30"]
        }

    pts_2026_apr_may = {}
    pts_2026_jun = {}
    for pt, entry in pts_direct_2026.items():
        dates = entry.get("dates", [])
        means = entry.get("daily_mean_c", [])
        pts_2026_apr_may[pt] = {
            "dates": [d for d in dates if "2026-04-01" <= d <= "2026-05-31"],
            "daily_mean_c": [m for d, m in zip(dates, means) if "2026-04-01" <= d <= "2026-05-31"]
        }
        pts_2026_jun[pt] = {
            "dates": [d for d in dates if "2026-06-01" <= d <= "2026-06-30"],
            "daily_mean_c": [m for d, m in zip(dates, means) if "2026-06-01" <= d <= "2026-06-30"]
        }

    res_intra = evaluate_protocol(
        "Protocol 2 (Intra-Annual): Fit Apr-May 2026 (61 days) --> Test June 2026 (30 days)",
        punjab_cells,
        f_2026_apr_may,
        f_2026_jun,
        era5_lookup,
        pts_2026_apr_may,
        pts_2026_jun,
        st_df
    )

    return res_inter, res_intra


if __name__ == "__main__":
    main()
