#!/usr/bin/env python3
"""
Phase 1: Build Unified All-Pakistan 1991-2020 ERA5 Daily Climatology & P95 Gates
Pakistan-ThermoRail-Engine

Extends the 1991-2020 WMO normal daily mean baselines and May-June P95 gate
thresholds from the 515 Punjab cells (G001-G702) to all 787 railway cells
nationwide (covering Sindh, Balochistan, KP, Islamabad, and Punjab).

Key Design:
1. Snaps the 272 non-Punjab cells in `cell_grid_mapping.csv` to their native
   0.25-degree ERA5 grid points (118 unique points -> G703-G820), matching the
   exact 0.25-degree resolution of G001-G702 and staying well within Open-Meteo's
   10,000 weighted calls/day free-tier limit (~9,236 weighted calls total).
2. Fetches 1991-01-01 to 2020-12-31 daily `temperature_2m_mean` (`models=era5`)
   from `https://archive-api.open-meteo.com/v1/archive` using small batches
   (6 grid points/batch, ~470 weighted calls < 600/min cap), proactive
   `X-RateLimit-Remaining` / `X-RateLimit-Reset` pacing, 3.0s minimum inter-batch
   delay, `Retry-After` + exponential jittered backoff, and atomic per-batch
   checkpointing to `era5_non_punjab_1991_2020_cache.json`.
3. Computes DOY 1-366 baselines using the exact Punjab methodology:
   - Centered +/-7 day circular moving window (15-day sample per DOY)
   - Sample mean and sample std (ddof=1) of 24-hour daily mean temperature
   - May-June 95th percentile of daily mean temperature for the heat risk gate
4. Writes:
   - `pakistan_grid_point_baselines.parquet` (820 grid points x 366 DOYs)
   - `pakistan_grid_point_gate_p95.csv` (820 grid points)
   - `pakistan_grid_points.csv` (820 grid points metadata)
   - Updates `cell_grid_mapping.csv` so all 787 cells have `in_grid_coverage=True`
"""

import json
import math
import os
import random
import sys
import time

import numpy as np
import pandas as pd
import requests

ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
START_DATE = "1991-01-01"
END_DATE = "2020-12-31"
BATCH_SIZE = 6  # 6 x ~78.27 = ~470 weighted calls/request (< 600/min cap)
ESTIMATED_COST_PER_LOC = 80.0
INTER_BATCH_DELAY_SEC = 3.0
MAX_RETRIES = 8
BACKOFF_BASE_SEC = 10.0
BACKOFF_MAX_SEC = 65.0
REQUEST_TIMEOUT_SEC = 90

CACHE_FILE = "era5_non_punjab_1991_2020_cache.json"
CELL_MAPPING_CSV = "cell_grid_mapping.csv"
PUNJAB_STATIONS_CSV = "punjab_stations.csv"
PUNJAB_BASELINES_PARQUET = "punjab_grid_point_baselines.parquet"
PUNJAB_GATE_CSV = "punjab_grid_point_gate_p95.csv"

OUT_BASELINES_PARQUET = "pakistan_grid_point_baselines.parquet"
OUT_GATE_CSV = "pakistan_grid_point_gate_p95.csv"
OUT_GRID_POINTS_CSV = "pakistan_grid_points.csv"


def haversine_km(lat1, lon1, lat2, lon2):
    """Great-circle distance in kilometers between two WGS84 coordinates."""
    r_km = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2.0) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2.0) ** 2
    return 2.0 * r_km * math.asin(math.sqrt(a))


def snap_to_era5_025(val):
    """Snaps a coordinate to the nearest 0.25-degree ERA5 grid point."""
    return round(round(float(val) * 4.0) / 4.0, 2)


def _compute_backoff_seconds(attempt, retry_after_header=None):
    """Computes exponential jittered backoff, honoring numeric Retry-After."""
    if retry_after_header is not None:
        try:
            ra = float(str(retry_after_header).strip())
            if ra > 0:
                return min(ra + 1.0, 120.0)
        except ValueError:
            pass
    base = min(BACKOFF_BASE_SEC * (2 ** attempt), BACKOFF_MAX_SEC)
    jitter = random.uniform(0.5, 3.0)
    return min(base + jitter, BACKOFF_MAX_SEC)


def _save_cache_atomic(cache_data, path=CACHE_FILE):
    tmp_path = f"{path}.tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(cache_data, f)
    os.replace(tmp_path, path)


def identify_new_grid_points(df_cells, df_punjab_stations):
    """
    Identifies unique 0.25-degree ERA5 grid points for cells not yet covered
    by G001-G702, assigns G703..G820, and returns:
      - new_grid_df: DataFrame(grid_point_id, lat, lon, source_region)
      - cell_to_new_pt: dict[cell_id -> (grid_point_id, lat, lon, dist_km)]
    """
    existing_coords = {
        (round(float(r["lat"]), 2), round(float(r["lon"]), 2)): str(r["station_id"])
        for _, r in df_punjab_stations.iterrows()
    }
    max_existing_num = max(int(str(sid).lstrip("G")) for sid in df_punjab_stations["station_id"])

    # Determine cells currently outside Punjab grid coverage (or already mapped to >= G703)
    punjab_ids = set(df_punjab_stations["station_id"].astype(str))
    non_punjab_mask = (~df_cells["in_grid_coverage"].astype(bool)) | (
        ~df_cells["nearest_grid_point_id"].astype(str).isin(punjab_ids)
    )
    df_missing = df_cells[non_punjab_mask].copy()

    # Snap each non-Punjab cell to nearest 0.25-degree ERA5 grid center
    coord_set = set()
    cell_snapped = {}
    for _, row in df_missing.iterrows():
        cid = str(row["cell_id"])
        s_lat = snap_to_era5_025(row["api_lat"])
        s_lon = snap_to_era5_025(row["api_lon"])
        cell_snapped[cid] = (s_lat, s_lon, float(row["api_lat"]), float(row["api_lon"]))
        if (s_lat, s_lon) not in existing_coords:
            coord_set.add((s_lat, s_lon))

    # Deterministic sort: North-to-South, West-to-East (matching G001..G702)
    sorted_new_coords = sorted(coord_set, key=lambda x: (-x[0], x[1]))
    coord_to_gid = dict(existing_coords)
    new_grid_rows = []
    for idx, (lat, lon) in enumerate(sorted_new_coords, start=max_existing_num + 1):
        gid = f"G{idx:03d}"
        coord_to_gid[(lat, lon)] = gid
        new_grid_rows.append(
            {
                "grid_point_id": gid,
                "lat": lat,
                "lon": lon,
                "source_region": "non_punjab_era5_extension",
            }
        )

    cell_to_new_pt = {}
    for cid, (s_lat, s_lon, api_lat, api_lon) in cell_snapped.items():
        gid = coord_to_gid[(s_lat, s_lon)]
        dist_km = round(haversine_km(api_lat, api_lon, s_lat, s_lon), 3)
        cell_to_new_pt[cid] = (gid, s_lat, s_lon, dist_km)

    return pd.DataFrame(new_grid_rows), cell_to_new_pt


def fetch_era5_1991_2020_checkpointed(new_grid_df):
    """
    Fetches 1991-2020 daily temperature_2m_mean (models=era5) for all new grid
    points with per-batch disk checkpointing and proactive rate-limit pacing.
    """
    cache = {}
    if os.path.exists(CACHE_FILE):
        with open(CACHE_FILE, "r", encoding="utf-8") as f:
            cache = json.load(f)
        print(f"Loaded checkpoint cache {CACHE_FILE}: {len(cache)}/{len(new_grid_df)} grid points already cached.", flush=True)

    pending_df = new_grid_df[~new_grid_df["grid_point_id"].isin(cache)].reset_index(drop=True)
    if pending_df.empty:
        print("All non-Punjab ERA5 grid points are already cached. Skipping API fetch.", flush=True)
        return cache, {"batches_fetched": 0, "total_cost": 0.0, "retries_429": 0}

    total_batches = math.ceil(len(pending_df) / BATCH_SIZE)
    print(
        f"Fetching 1991-2020 ERA5 daily mean for {len(pending_df)} grid points in {total_batches} batches "
        f"(batch_size={BATCH_SIZE}, delay>={INTER_BATCH_DELAY_SEC}s)...",
        flush=True,
    )

    stats = {"batches_fetched": 0, "total_cost": 0.0, "retries_429": 0}

    for b in range(total_batches):
        sub = pending_df.iloc[b * BATCH_SIZE : (b + 1) * BATCH_SIZE]
        gids = sub["grid_point_id"].tolist()
        lats = sub["lat"].tolist()
        lons = sub["lon"].tolist()

        params = {
            "latitude": lats,
            "longitude": lons,
            "start_date": START_DATE,
            "end_date": END_DATE,
            "daily": ["temperature_2m_mean"],
            "models": "era5",
            "timezone": "UTC",
        }

        success = False
        rate_remaining = None
        rate_reset = None

        for attempt in range(MAX_RETRIES):
            try:
                resp = requests.get(ARCHIVE_URL, params=params, timeout=REQUEST_TIMEOUT_SEC)
                if resp.status_code == 200:
                    payload = resp.json()
                    if isinstance(payload, dict):
                        payload = [payload]
                    if len(payload) != len(gids):
                        raise ValueError(f"Expected {len(gids)} locations in response, got {len(payload)}")

                    for gid, loc in zip(gids, payload):
                        daily = loc.get("daily", {})
                        dates = daily.get("time", [])
                        temps = daily.get("temperature_2m_mean", [])
                        if len(dates) != 10958 or any(v is None for v in temps):
                            n_null = sum(v is None for v in temps)
                            raise ValueError(f"{gid}: unexpected series length={len(dates)}, nulls={n_null}")
                        cache[gid] = {"dates": dates, "temperature_2m_mean": temps}

                    _save_cache_atomic(cache, CACHE_FILE)
                    stats["batches_fetched"] += 1

                    cost_hdr = resp.headers.get("X-RateLimit-Cost")
                    rem_hdr = resp.headers.get("X-RateLimit-Remaining")
                    rst_hdr = resp.headers.get("X-RateLimit-Reset")
                    if cost_hdr:
                        stats["total_cost"] += float(cost_hdr)
                    if rem_hdr:
                        rate_remaining = float(rem_hdr)
                    if rst_hdr:
                        rate_reset = float(rst_hdr)

                    print(
                        f"Batch {b + 1}/{total_batches} OK ({len(cache)}/{len(new_grid_df)} cached) "
                        f"| cost={cost_hdr} | remaining={rem_hdr}",
                        flush=True,
                    )
                    success = True
                    break

                elif resp.status_code == 429:
                    stats["retries_429"] += 1
                    ra_hdr = resp.headers.get("Retry-After")
                    win_hdr = resp.headers.get("X-RateLimit-Window")
                    if win_hdr and int(float(win_hdr)) >= 3600:
                        raise RuntimeError(
                            f"Open-Meteo hourly/daily quota exhausted (window={win_hdr}s, Retry-After={ra_hdr}s). "
                            f"Progress ({len(cache)}/{len(new_grid_df)}) is safely saved in {CACHE_FILE}; "
                            f"re-run after {ra_hdr}s to resume."
                        )
                    wait_sec = _compute_backoff_seconds(attempt, ra_hdr)
                    print(
                        f"Batch {b + 1}/{total_batches} HTTP 429 (attempt {attempt + 1}/{MAX_RETRIES}), "
                        f"backing off {wait_sec:.1f}s...",
                        flush=True,
                    )
                    if attempt < MAX_RETRIES - 1:
                        time.sleep(wait_sec)
                else:
                    wait_sec = _compute_backoff_seconds(attempt)
                    print(
                        f"Batch {b + 1}/{total_batches} HTTP {resp.status_code} (attempt {attempt + 1}/{MAX_RETRIES}): "
                        f"{resp.text[:160]} — retrying in {wait_sec:.1f}s...",
                        flush=True,
                    )
                    if attempt < MAX_RETRIES - 1:
                        time.sleep(wait_sec)
            except (requests.exceptions.Timeout, requests.exceptions.ConnectionError) as ex:
                wait_sec = _compute_backoff_seconds(attempt)
                print(
                    f"Batch {b + 1}/{total_batches} timeout/connection error (attempt {attempt + 1}/{MAX_RETRIES}): "
                    f"{ex} — backing off {wait_sec:.1f}s...",
                    flush=True,
                )
                if attempt < MAX_RETRIES - 1:
                    time.sleep(wait_sec)
            except Exception as ex:
                wait_sec = _compute_backoff_seconds(attempt)
                print(
                    f"Batch {b + 1}/{total_batches} error (attempt {attempt + 1}/{MAX_RETRIES}): "
                    f"{ex} — retrying in {wait_sec:.1f}s...",
                    flush=True,
                )
                if attempt < MAX_RETRIES - 1:
                    time.sleep(wait_sec)

        if not success:
            raise RuntimeError(
                f"CRITICAL: Archive batch {b + 1}/{total_batches} failed after {MAX_RETRIES} retries. "
                f"Progress ({len(cache)}/{len(new_grid_df)}) is saved in {CACHE_FILE}; re-run to resume."
            )

        # Proactive rate-limit window pacing before next batch
        if b < total_batches - 1:
            next_batch_size = min(BATCH_SIZE, len(pending_df) - (b + 1) * BATCH_SIZE)
            next_est_cost = next_batch_size * ESTIMATED_COST_PER_LOC
            sleep_sec = INTER_BATCH_DELAY_SEC
            if rate_remaining is not None and rate_remaining < next_est_cost:
                if rate_reset is not None:
                    until_reset = max(5.0, min(rate_reset - time.time() + 2.0, 65.0))
                else:
                    until_reset = 62.0
                sleep_sec = max(sleep_sec, until_reset)
                print(
                    f"  Proactive rate-limit pause: remaining={rate_remaining:.1f} < next_est={next_est_cost:.0f}; "
                    f"sleeping {sleep_sec:.1f}s...",
                    flush=True,
                )
            time.sleep(sleep_sec)

    return cache, stats


def compute_baselines_for_new_points(new_grid_df, cache):
    """
    Computes exact 1991-2020 DOY 1-366 baselines (+/-7 day circular window, ddof=1)
    and May-June 95th percentile gate thresholds matching `compute_punjab_baselines.py`.
    """
    gids = new_grid_df["grid_point_id"].tolist()
    sample_dates = pd.to_datetime(cache[gids[0]]["dates"])
    doys = sample_dates.dayofyear.values
    months = sample_dates.month.values
    mj_mask = np.isin(months, [5, 6])

    num_pts = len(gids)
    mat = np.column_stack([np.array(cache[g]["temperature_2m_mean"], dtype=np.float64) for g in gids])

    if np.isnan(mat).any():
        raise ValueError("GUARD RAIL FAILURE: NaN found in fetched ERA5 daily mean matrix!")

    means = np.zeros((366, num_pts), dtype=np.float64)
    stds = np.zeros((366, num_pts), dtype=np.float64)

    for d in range(1, 367):
        diff = np.abs(doys - d)
        diff = np.minimum(diff, 365 - diff)
        mask = diff <= 7
        sub = mat[mask, :]
        means[d - 1, :] = sub.mean(axis=0)
        stds[d - 1, :] = sub.std(axis=0, ddof=1)

    if np.isnan(means).any() or np.isnan(stds).any():
        raise ValueError("GUARD RAIL FAILURE: NaN found in computed DOY baselines!")
    if (stds <= 0).any():
        raise ValueError(f"GUARD RAIL FAILURE: Non-positive std found (min={stds.min()})!")

    # May-June 95th percentile gate
    mj_sub = mat[mj_mask, :]
    p95_vals = np.quantile(mj_sub, 0.95, axis=0)

    df_new_gate = pd.DataFrame(
        {
            "grid_point_id": gids,
            "may_june_p95_daily_mean_c": p95_vals,
            "may_june_p95_c": p95_vals,
        }
    )

    records = []
    for d in range(1, 367):
        for idx, gid in enumerate(gids):
            m_val = round(float(means[d - 1, idx]), 3)
            s_val = round(float(stds[d - 1, idx]), 3)
            records.append(
                {
                    "grid_point_id": gid,
                    "day_of_year": d,
                    "mean_daily_mean_c": m_val,
                    "std_daily_mean_c": s_val,
                    "mean_daily_max_c": m_val,
                    "std_daily_max_c": s_val,
                }
            )
    df_new_base = pd.DataFrame(records)
    return df_new_base, df_new_gate


def print_regional_sanity_checks(df_all_base, df_all_gate, df_all_pts):
    """Prints regional summer (DOY 165 / June 14) and winter (DOY 15 / Jan 15) sanity checks."""
    probes = [
        ("Jacobabad (Sindh)", 28.28, 68.44),
        ("Sukkur (Sindh)", 27.71, 68.86),
        ("Nawabshah (Sindh)", 26.24, 68.41),
        ("Karachi (Coastal Sindh)", 24.86, 67.01),
        ("Sibi (Balochistan)", 29.54, 67.88),
        ("Quetta (Highland Balochistan)", 30.18, 66.97),
        ("Peshawar (KP)", 34.01, 71.52),
        ("Lahore (Punjab)", 31.55, 74.34),
        ("Multan (Southern Punjab)", 30.16, 71.52),
    ]

    jun_map = df_all_base[df_all_base["day_of_year"] == 165].set_index("grid_point_id")["mean_daily_mean_c"].to_dict()
    jan_map = df_all_base[df_all_base["day_of_year"] == 15].set_index("grid_point_id")["mean_daily_mean_c"].to_dict()
    gate_map = df_all_gate.set_index("grid_point_id")["may_june_p95_daily_mean_c"].to_dict()

    print("\n--- Regional 1991-2020 Baseline Sanity Check ---")
    print(f"{'Region / City':30} | {'Grid ID':7} | {'Dist':6} | {'Jan 15 Mean':11} | {'Jun 14 Mean':11} | {'May-Jun P95'}")
    print("-" * 92)
    for label, lat, lon in probes:
        dists = df_all_pts.apply(lambda r: haversine_km(lat, lon, float(r["lat"]), float(r["lon"])), axis=1)
        idx = dists.idxmin()
        pt = df_all_pts.loc[idx]
        gid = pt["grid_point_id"]
        print(
            f"{label:30} | {gid:7} | {dists[idx]:4.1f}km | "
            f"{jan_map[gid]:9.2f} C | {jun_map[gid]:9.2f} C | {gate_map[gid]:9.2f} C"
        )


def main():
    t0 = time.time()
    print("=" * 76)
    print("Phase 1: Build Unified All-Pakistan 1991-2020 Climatology & P95 Gates")
    print("=" * 76)

    df_cells = pd.read_csv(CELL_MAPPING_CSV)
    df_punjab_stations = pd.read_csv(PUNJAB_STATIONS_CSV)
    df_punjab_base = pd.read_parquet(PUNJAB_BASELINES_PARQUET)
    df_punjab_gate = pd.read_csv(PUNJAB_GATE_CSV)

    new_grid_df, cell_to_new_pt = identify_new_grid_points(df_cells, df_punjab_stations)
    print(f"Existing Punjab grid points: {len(df_punjab_stations)} (G001-G{len(df_punjab_stations):03d})")
    print(f"Non-Punjab cells to map:     {len(cell_to_new_pt)}")
    print(f"New 0.25-deg ERA5 points:    {len(new_grid_df)} ({new_grid_df['grid_point_id'].min()}..{new_grid_df['grid_point_id'].max()})")

    cache, stats = fetch_era5_1991_2020_checkpointed(new_grid_df)
    print(f"\nAPI Fetch Summary: batches={stats['batches_fetched']}, weighted_cost={stats['total_cost']:.1f}, retries_429={stats['retries_429']}")

    print("\nComputing 1991-2020 DOY baselines (+/-7 day circular window) & May-June P95 gates...")
    df_new_base, df_new_gate = compute_baselines_for_new_points(new_grid_df, cache)

    # Combine Punjab + Non-Punjab into unified All-Pakistan tables
    df_all_base = pd.concat([df_punjab_base, df_new_base], ignore_index=True)
    df_all_gate = pd.concat([df_punjab_gate, df_new_gate], ignore_index=True)

    # Final guard rails across entire unified dataset
    assert not df_all_base.isna().any().any(), "NaN detected in unified baselines!"
    assert not df_all_gate.isna().any().any(), "NaN detected in unified P95 gates!"
    assert (df_all_base["std_daily_mean_c"] > 0).all(), "Non-positive std in unified baselines!"
    total_pts = df_all_gate["grid_point_id"].nunique()
    assert len(df_all_base) == total_pts * 366, f"Expected {total_pts * 366} baseline rows, got {len(df_all_base)}"

    df_all_base.to_parquet(OUT_BASELINES_PARQUET, index=False, engine="pyarrow")
    df_all_gate.to_csv(OUT_GATE_CSV, index=False)

    df_punjab_pts = df_punjab_stations[["station_id", "lat", "lon"]].rename(columns={"station_id": "grid_point_id"})
    df_punjab_pts["source_region"] = "punjab_era5_base"
    df_all_pts = pd.concat([df_punjab_pts, new_grid_df], ignore_index=True)
    df_all_pts.to_csv(OUT_GRID_POINTS_CSV, index=False)

    # Update cell_grid_mapping.csv so all 787 cells have in_grid_coverage = True
    for idx, row in df_cells.iterrows():
        cid = str(row["cell_id"])
        if cid in cell_to_new_pt:
            gid, _, _, dist_km = cell_to_new_pt[cid]
            df_cells.at[idx, "in_grid_coverage"] = True
            df_cells.at[idx, "nearest_grid_point_id"] = gid
            df_cells.at[idx, "raw_nearest_grid_point_id"] = gid
            df_cells.at[idx, "dist_to_grid_point_km"] = dist_km

    assert df_cells["in_grid_coverage"].all(), "Some cells still lack grid coverage!"
    assert df_cells["nearest_grid_point_id"].isin(set(df_all_gate["grid_point_id"])).all(), "Unmatched grid_point_id!"
    df_cells.to_csv(CELL_MAPPING_CSV, index=False)

    print(f"\nSaved unified baselines: {OUT_BASELINES_PARQUET} ({len(df_all_base):,} rows, {total_pts} grid points)")
    print(f"Saved unified P95 gates: {OUT_GATE_CSV} ({len(df_all_gate)} grid points)")
    print(f"Saved grid points index: {OUT_GRID_POINTS_CSV} ({len(df_all_pts)} grid points)")
    print(f"Updated cell mapping:    {CELL_MAPPING_CSV} (787/787 cells in_grid_coverage=True)")

    print_regional_sanity_checks(df_all_base, df_all_gate, df_all_pts)
    print(f"\nCompleted cleanly in {time.time() - t0:.1f}s.")


if __name__ == "__main__":
    main()
