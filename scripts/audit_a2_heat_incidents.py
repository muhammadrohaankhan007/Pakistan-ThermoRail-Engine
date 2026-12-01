#!/usr/bin/env python3
"""
Phase A2: Historical Heat-Related Rail Incident Audit & Grid Mapping
Pakistan-ThermoRail-Engine

Reads `a2_heat_incidents.csv`, validates schema and allowed `event_type` values,
maps each incident's (lat, lon) to the nearest `cell_id` in `cell_grid_mapping.csv`
and rail segment attributes in `web/public/data/pk_rail_heat_v2.geojson`, pulls
available 1991-2020 climatology baselines and ERA5 daily mean anomalies (where
covered), explicitly flags temporal/spatial coverage gaps (including the 7-day
snapshot limit of `web/public/data/forecast.json`), and outputs an enriched audit
CSV and Markdown summary report.
"""

import argparse
import datetime
import json
import math
import os
import sys

import pandas as pd

ALLOWED_EVENT_TYPES = {
    "sun_kink",
    "rail_buckling",
    "hot_weather_speed_restriction",
    "heat_delay",
    "excluded_derailment",
}

REQUIRED_COLUMNS = [
    "incident_id",
    "date",
    "corridor_or_section",
    "nearest_station_or_city",
    "lat",
    "lon",
    "matched_cell_id",
    "event_type",
    "heat_evidence_summary",
    "source_title_or_outlet",
]

HEAT_CONFIRMED_TYPES = {"sun_kink", "rail_buckling"}
HEAT_OPERATIONAL_TYPES = {"hot_weather_speed_restriction", "heat_delay"}
GATE_C = 3.0  # Matches repo documentation (not modifying fetch_hybrid_forecast.py)


def haversine_km(lat1, lon1, lat2, lon2):
    """Great-circle distance between two WGS84 points in kilometers."""
    r_km = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2.0) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2.0) ** 2
    return 2.0 * r_km * math.asin(math.sqrt(a))


def load_geojson_cell_summary(geojson_path):
    """Aggregates rail segment attributes by cell_id from pk_rail_heat_v2.geojson."""
    if not os.path.exists(geojson_path):
        return {}

    with open(geojson_path, "r", encoding="utf-8") as f:
        gj = json.load(f)

    cell_segs = {}
    for feat in gj.get("features", []):
        props = feat.get("properties", {})
        cid = props.get("cell_id")
        if not cid:
            continue
        entry = cell_segs.setdefault(
            cid,
            {
                "segment_count": 0,
                "names": set(),
                "soil_max_c": props.get("soil_max_c"),
                "soil_p95_c": props.get("soil_p95_c"),
                "tier_rank": props.get("tier_rank"),
            },
        )
        entry["segment_count"] += 1
        name = props.get("name")
        if name:
            entry["names"].add(str(name))
    return cell_segs


def load_forecast_snapshot_info(forecast_path):
    """Reads metadata and date coverage window from web/public/data/forecast.json."""
    if not os.path.exists(forecast_path):
        return {"exists": False, "generated_at": None, "min_peak_day": None, "max_peak_day": None}

    with open(forecast_path, "r", encoding="utf-8") as f:
        fc = json.load(f)

    meta = fc.get("metadata", {})
    cells = fc.get("cells", {})
    peak_days = sorted({v.get("peak_day") for v in cells.values() if v.get("peak_day")})
    return {
        "exists": True,
        "generated_at": meta.get("generated_at"),
        "min_peak_day": peak_days[0] if peak_days else None,
        "max_peak_day": peak_days[-1] if peak_days else None,
        "total_cells": len(cells),
    }


def load_era5_for_incidents(parquet_path, needed_pairs):
    """Loads ERA5 daily mean temperature only for required (station_id, date) pairs."""
    if not os.path.exists(parquet_path) or not needed_pairs:
        return {}, None, None

    df_h = pd.read_parquet(parquet_path, columns=["timestamp", "station_id", "temperature"])
    min_dt = df_h["timestamp"].min().strftime("%Y-%m-%d")
    max_dt = df_h["timestamp"].max().strftime("%Y-%m-%d")

    needed_stations = {pt for pt, _ in needed_pairs}
    needed_dates = {pd.Timestamp(dt) for _, dt in needed_pairs}
    sub = df_h[df_h["station_id"].isin(needed_stations) & df_h["timestamp"].isin(needed_dates)]

    lookup = {
        (row["station_id"], row["timestamp"].strftime("%Y-%m-%d")): float(row["temperature"])
        for _, row in sub.iterrows()
    }
    return lookup, min_dt, max_dt


def run_audit(
    incidents_csv="a2_heat_incidents.csv",
    cell_mapping_csv="cell_grid_mapping.csv",
    baselines_parquet="punjab_grid_point_baselines.parquet",
    gate_csv="punjab_grid_point_gate_p95.csv",
    era5_parquet="punjab_temperature_1940_2026.parquet",
    geojson_path=os.path.join("web", "public", "data", "pk_rail_heat_v2.geojson"),
    forecast_path=os.path.join("web", "public", "data", "forecast.json"),
    enriched_csv="a2_heat_incidents_enriched.csv",
    update_csv=False,
):
    df_inc = pd.read_csv(incidents_csv)
    missing_cols = [c for c in REQUIRED_COLUMNS if c not in df_inc.columns]
    if missing_cols:
        raise ValueError(f"{incidents_csv} is missing required columns: {missing_cols}")

    invalid_types = set(df_inc["event_type"].dropna()) - ALLOWED_EVENT_TYPES
    if invalid_types:
        raise ValueError(f"Invalid event_type values found: {invalid_types}")

    df_cells = pd.read_csv(cell_mapping_csv)
    df_base = pd.read_parquet(baselines_parquet)
    df_gate = pd.read_csv(gate_csv)

    col_mean = "mean_daily_mean_c" if "mean_daily_mean_c" in df_base.columns else "mean_daily_max_c"
    col_std = "std_daily_mean_c" if "std_daily_mean_c" in df_base.columns else "std_daily_max_c"
    base_lookup = {
        (r["grid_point_id"], int(r["day_of_year"])): (float(r[col_mean]), float(r[col_std]))
        for _, r in df_base.iterrows()
    }
    col_p95 = "may_june_p95_daily_mean_c" if "may_june_p95_daily_mean_c" in df_gate.columns else "may_june_p95_c"
    gate_lookup = dict(zip(df_gate["grid_point_id"], df_gate[col_p95].astype(float)))

    geojson_summary = load_geojson_cell_summary(geojson_path)
    fc_info = load_forecast_snapshot_info(forecast_path)

    # First pass: spatial match to nearest cell_id and collect ERA5 lookup pairs
    matched_rows = []
    needed_era5_pairs = set()

    for idx, row in df_inc.iterrows():
        lat = float(row["lat"])
        lon = float(row["lon"])
        dists = df_cells.apply(lambda r: haversine_km(lat, lon, float(r["api_lat"]), float(r["api_lon"])), axis=1)
        best_idx = dists.idxmin()
        cell = df_cells.loc[best_idx]
        dist_km = float(dists.loc[best_idx])

        cid = str(cell["cell_id"])
        in_cov = bool(cell["in_grid_coverage"])
        pt_id = str(cell["nearest_grid_point_id"]) if in_cov and pd.notnull(cell["nearest_grid_point_id"]) else None
        date_str = str(row["date"]).strip()

        if in_cov and pt_id and date_str not in {"PENDING_VERIFICATION", "UNKNOWN", ""}:
            needed_era5_pairs.add((pt_id, date_str))

        matched_rows.append((idx, cell, dist_km, cid, in_cov, pt_id, date_str))

    era5_lookup, era5_min_dt, era5_max_dt = load_era5_for_incidents(era5_parquet, needed_era5_pairs)

    enriched_records = []
    for idx, cell, dist_km, cid, in_cov, pt_id, date_str in matched_rows:
        row = df_inc.loc[idx]
        df_inc.at[idx, "matched_cell_id"] = cid

        # Parse date for DOY & snapshot checks
        doy = None
        parsed_dt = None
        try:
            parsed_dt = datetime.date.fromisoformat(date_str)
            doy = parsed_dt.timetuple().tm_yday
        except ValueError:
            pass

        # Baseline & gate lookup (Punjab grid coverage only)
        mu_c = None
        sigma_c = None
        gate_p95_c = None
        era5_t_c = None
        era5_z = None
        era5_gate_passed = None
        coverage_flags = []

        # Flag forecast.json 7-day snapshot limitation
        fc_gen = fc_info.get("generated_at")
        fc_min = fc_info.get("min_peak_day")
        fc_max = fc_info.get("max_peak_day")
        if parsed_dt is None:
            coverage_flags.append("UNVERIFIED_DATE")
        else:
            if not fc_min or not fc_max or not (fc_min <= date_str <= fc_max):
                coverage_flags.append(
                    f"OUTSIDE_FORECAST_JSON_7DAY_SNAPSHOT (generated_at={fc_gen})"
                )

        if in_cov and pt_id:
            if doy is not None and (pt_id, doy) in base_lookup:
                mu_c, sigma_c = base_lookup[(pt_id, doy)]
            if pt_id in gate_lookup:
                gate_p95_c = gate_lookup[pt_id]

            if era5_min_dt is None:
                coverage_flags.append("LOCAL_ERA5_PARQUET_NOT_PRESENT")
            elif parsed_dt is not None and not (era5_min_dt <= date_str <= era5_max_dt):
                coverage_flags.append(f"OUTSIDE_ERA5_DATE_RANGE ({era5_min_dt}..{era5_max_dt})")
            elif (pt_id, date_str) in era5_lookup:
                era5_t_c = era5_lookup[(pt_id, date_str)]
                if mu_c is not None and sigma_c and sigma_c > 0:
                    era5_z = round((era5_t_c - mu_c) / sigma_c, 2)
                if gate_p95_c is not None:
                    era5_gate_passed = bool(era5_t_c >= (gate_p95_c - GATE_C))
            else:
                coverage_flags.append("ERA5_STATION_DATE_MISSING")
        else:
            coverage_flags.append("OUTSIDE_PUNJAB_ERA5_GRID_COVERAGE (FALLBACK_REGION_NO_DAILY_HISTORICAL_SERIES)")

        gj_cell = geojson_summary.get(cid, {})
        enriched_records.append(
            {
                "incident_id": row["incident_id"],
                "date": date_str,
                "corridor_or_section": row["corridor_or_section"],
                "nearest_station_or_city": row["nearest_station_or_city"],
                "lat": float(row["lat"]),
                "lon": float(row["lon"]),
                "matched_cell_id": cid,
                "dist_to_cell_centroid_km": round(dist_km, 2),
                "geojson_segment_count": gj_cell.get("segment_count", 0),
                "in_grid_coverage": in_cov,
                "nearest_grid_point_id": pt_id if pt_id else "NONE_FALLBACK",
                "cell_air_max_c_summer2026": float(cell["air_max_c"]) if pd.notnull(cell["air_max_c"]) else None,
                "cell_air_p95_c_summer2026": float(cell["air_p95_c"]) if pd.notnull(cell["air_p95_c"]) else None,
                "geojson_soil_max_c": gj_cell.get("soil_max_c"),
                "geojson_tier_rank": gj_cell.get("tier_rank"),
                "baseline_doy_mean_c": round(mu_c, 2) if mu_c is not None else None,
                "baseline_doy_std_c": round(sigma_c, 2) if sigma_c is not None else None,
                "may_june_p95_gate_c": round(gate_p95_c, 2) if gate_p95_c is not None else None,
                "era5_daily_mean_c": round(era5_t_c, 2) if era5_t_c is not None else None,
                "era5_z_score": era5_z,
                "era5_gate_passed": era5_gate_passed,
                "event_type": row["event_type"],
                "coverage_flags": "; ".join(coverage_flags),
                "heat_evidence_summary": row["heat_evidence_summary"],
                "source_title_or_outlet": row["source_title_or_outlet"],
            }
        )

    if update_csv:
        df_inc.to_csv(incidents_csv, index=False)

    df_enriched = pd.DataFrame(enriched_records)
    df_enriched.to_csv(enriched_csv, index=False)

    # Console summary
    counts = df_enriched["event_type"].value_counts().to_dict()
    print("=" * 78)
    print("Phase A2: Historical Heat-Related Rail Incident Audit & Grid Mapping")
    print("=" * 78)
    print(f"Incidents audited: {len(df_enriched)}")
    print(f"  Confirmed thermal track events (sun_kink / rail_buckling): {sum(counts.get(k, 0) for k in HEAT_CONFIRMED_TYPES)}")
    print(f"  Hot-weather restrictions / heat delays:                    {sum(counts.get(k, 0) for k in HEAT_OPERATIONAL_TYPES)}")
    print(f"  Excluded non-heat derailments (excluded_derailment):       {counts.get('excluded_derailment', 0)}")
    print(f"Forecast snapshot (`{forecast_path}`): generated_at={fc_info.get('generated_at')} (7-day snapshot only)")
    print(f"Local ERA5 parquet (`{era5_parquet}`): {era5_min_dt} to {era5_max_dt}" if era5_min_dt else f"Local ERA5 parquet: not present")
    print("-" * 78)
    for _, r in df_enriched.iterrows():
        era5_str = (
            f"ERA5={r['era5_daily_mean_c']}C, mu={r['baseline_doy_mean_c']}C, Z={r['era5_z_score']:+.2f}, gate={r['era5_gate_passed']}"
            if pd.notnull(r["era5_daily_mean_c"])
            else "ERA5=OUT_OF_COVERAGE (fallback region)"
        )
        print(
            f"{r['incident_id']} | {r['date']} | {r['event_type']:20} | {r['nearest_station_or_city']:27} "
            f"-> cell={r['matched_cell_id']} ({r['dist_to_cell_centroid_km']:.2f} km, {r['geojson_segment_count']} segs) | {era5_str}"
        )
    print("-" * 78)
    print(f"Wrote enriched audit table to {enriched_csv}")
    return df_enriched


def main():
    parser = argparse.ArgumentParser(description="Phase A2 historical heat-related rail incident audit & grid mapping.")
    parser.add_argument("--incidents-csv", default="a2_heat_incidents.csv")
    parser.add_argument("--enriched-csv", default="a2_heat_incidents_enriched.csv")
    parser.add_argument("--update-csv", action="store_true", help="Write matched_cell_id back into a2_heat_incidents.csv")
    args = parser.parse_args()
    run_audit(incidents_csv=args.incidents_csv, enriched_csv=args.enriched_csv, update_csv=args.update_csv)


if __name__ == "__main__":
    main()
