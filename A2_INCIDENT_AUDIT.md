# Phase A2: Historical Heat-Related Rail Incident Audit & Grid Mapping

**Repository:** `Pakistan-ThermoRail-Engine`  
**Audit Date:** 2026-12-01  
**Primary Incident Table:** [a2_heat_incidents.csv](a2_heat_incidents.csv)  
**Enriched Grid-Mapped Output:** [a2_heat_incidents_enriched.csv](a2_heat_incidents_enriched.csv)  
**Verification Script:** [scripts/audit_a2_heat_incidents.py](scripts/audit_a2_heat_incidents.py)

---

## 1. Executive Summary & Honest Assessment of Public Evidence

Under strict causal attribution (requiring explicit thermal rail buckling, sun-kink, or hot-weather speed-restriction evidence rather than mere summer co-occurrence):

| Category (`event_type`) | Audited Count | Summary |
| :--- | :---: | :--- |
| Confirmed Thermal Track Deformation (`sun_kink`, `rail_buckling`) | **0** | No publicly verifiable, dated, geolocated Pakistan Railways rail-buckling or sun-kink incidents were found in open English-language media or public safety bulletins. |
| Hot-Weather Operational Restrictions / Delays (`hot_weather_speed_restriction`, `heat_delay`) | **0** | Pakistan Railways' *Way & Works Manual* / LWR rules prescribe hot-weather patrolling (e.g., when rail temperature crosses $t_d + 25^\circ\text{C}$) and local caution orders, and NDMA/PDMA issue seasonal heatwave advisories, but no open-access register of dated section-level heat speed restrictions is publicly published. |
| Excluded Non-Heat Derailments (`excluded_derailment`) | **4** | Four major May–August ML-1 derailments were audited and explicitly excluded because official FGIR / Ministry of Railways inquiries attributed them to mechanical, track-maintenance, or joint failures rather than confirmed thermal buckling. |

### Key Takeaway on Data Scarcity
Publicly verifiable, dated thermal rail-buckling records for Pakistan Railways are **sparse to absent in open sources**. Rather than stretching unrelated summer derailments into false positives, this audit logs the four high-profile summer derailments transparently as `excluded_derailment` and leaves confirmed thermal incident counts at **0** until internal Pakistan Railways Permanent-Way (P-Way) caution-order logs, rail-temperature patrol sheets, or FGIR buckling reports can be ingested into `a2_heat_incidents.csv`.

---

## 2. Repo Dataset Audit & Coverage Boundaries

Before mapping incidents, all repository datasets were inspected for spatial and temporal coverage:

1. **`cell_grid_mapping.csv`:** 787 railway cells nationwide (`515` inside the 0.25° Punjab ERA5 grid coverage; `272` in non-Punjab fallback regions across Sindh, Balochistan, and KPK).
2. **`web/public/data/pk_rail_heat_v2.geojson`:** 10,216 ~1 km rail segments keyed by `cell_id`, carrying static May–June 2026 air/soil maxima, P95s, and `tier_rank`.
3. **`punjab_grid_point_baselines.parquet` & `punjab_grid_point_gate_p95.csv`:** 1991–2020 WMO normal day-of-year (DOY) daily mean baselines ($\mu, \sigma$) and May–June $P_{95}$ gate thresholds for 702 Punjab grid points.
4. **`punjab_temperature_1940_2026.parquet` (local, gitignored):** Daily ERA5 reanalysis daily mean temperatures from `1940-01-01` through `2026-09-24` across the 702 Punjab grid points only.
5. **`web/public/data/forecast.json`:** Current 7-day operational forecast snapshot only (`generated_at = 2026-11-14T10:15:53Z` on `main`). **All historical incidents (2021–2025) fall outside `forecast.json`'s 7-day window** and are explicitly flagged as `OUTSIDE_FORECAST_JSON_7DAY_SNAPSHOT`.

---

## 3. Spatial Matching Methodology

`scripts/audit_a2_heat_incidents.py` performs the following deterministic audit:
1. Validates that `a2_heat_incidents.csv` contains all 10 required columns and that every `event_type` is within `{sun_kink, rail_buckling, hot_weather_speed_restriction, heat_delay, excluded_derailment}`.
2. Matches each incident's WGS84 `(lat, lon)` to the nearest `cell_id` centroid `(api_lat, api_lon)` in `cell_grid_mapping.csv` using great-circle Haversine distance (km).
3. Joins segment counts and static heat metrics from `web/public/data/pk_rail_heat_v2.geojson` by `matched_cell_id`.
4. For incidents inside Punjab grid coverage (`in_grid_coverage == True`), extracts the 1991–2020 DOY baseline $(\mu, \sigma)$, May–June $P_{95}$ gate threshold, and—when local `punjab_temperature_1940_2026.parquet` is present—computes the exact incident-date ERA5 daily mean, Z-score $Z = (T_{\text{ERA5}} - \mu) / \sigma$, and heat-gate status ($T_{\text{ERA5}} \ge P_{95} - 3.0^\circ\text{C}$).
5. Explicitly flags every temporal or spatial coverage gap in `coverage_flags`.

---

## 4. Audited Incident Mapping Table

| ID | Date | Section / Location | Matched Cell (Dist / Segs) | Grid Engine | 2026 Static Air Max / P95 | Incident-Date ERA5 Daily Mean / DOY $\mu$ / $Z$ (Gate) | `event_type` | Coverage Flags |
| :--- | :--- | :--- | :--- | :--- | :---: | :---: | :--- | :--- |
| `A2-001` | `2021-06-07` | ML-1 Reti–Daharki / Daharki (Ghotki, Sindh) | `28.0_69.7` (3.89 km / 12) | Punjab (`G627`) | 47.4°C / 43.7°C | 36.28°C / 36.38°C / **$-0.05\sigma$** (Gate: True) | `excluded_derailment` | Outside 7-day `forecast.json` snapshot |
| `A2-002` | `2022-05-13` | ML-1 Hyderabad–Kotri / Kotri (Sindh) | `25.4_68.4` (6.93 km / 51) | Fallback | 46.6°C / 41.4°C | *Out of ERA5 coverage* | `excluded_derailment` | Outside 7-day `forecast.json`; outside Punjab ERA5 grid |
| `A2-003` | `2023-08-06` | ML-1 Shahdadpur–Nawabshah / Sarhari (Sindh) | `26.1_68.5` (10.49 km / 14) | Fallback | 48.3°C / 44.4°C | *Out of ERA5 coverage* | `excluded_derailment` | Outside 7-day `forecast.json`; outside Punjab ERA5 grid |
| `A2-004` | `2025-08-17` | ML-1 Lodhran / Lodhran (Southern Punjab) | `29.6_71.7` (4.45 km / 14) | Punjab (`G479`) | 45.1°C / 41.6°C | 35.97°C / 33.26°C / **$+1.84\sigma$** (Gate: True) | `excluded_derailment` | Outside 7-day `forecast.json` snapshot |

### Analytical Observations
- **`A2-001` (2021-06-07, Daharki):** Despite occurring in peak June heat, the matched grid point (`G627`) had a near-normal ERA5 daily mean ($36.28^\circ\text{C}$ vs. $36.38^\circ\text{C}$ normal, $Z = -0.05$). This aligns with the official FGIR inquiry attributing the Millat Express derailment to a broken welding joint and maintenance failure rather than anomalous thermal stress.
- **`A2-004` (2025-08-17, Lodhran):** Matched grid point `G479` recorded an elevated thermal anomaly ($35.97^\circ\text{C}$ vs. $33.26^\circ\text{C}$ normal, $Z = +1.84$, heat gate passed). However, initial Ministry of Railways findings attributed the Awam Express derailment to brake/mechanical malfunction. This illustrates why **climatological heat anomalies must not be conflated with physical rail-buckling causality** without track-level engineering confirmation.
- **`A2-002` & `A2-003` (Kotri & Sarhari, Sindh):** Both lie in the high-heat Sindh ML-1 corridor (`cell_air_max_c` up to 48.3°C, `geojson_tier_rank` = `elevated`/`high`), but outside the repository's 515-cell Punjab ERA5 coverage, underscoring the known limitation that extending 1991–2020 daily baselines to Sindh and Balochistan remains a high-value future upgrade.

---

## 5. Limitations & Caveats
1. **No Public Thermal-Buckling Registry:** Pakistan Railways does not publish a dated, geolocated public database of sun kinks, rail-neutral-temperature exceedances, or hot-weather caution orders.
2. **Strict Exclusion of Non-Heat Derailments:** All four `excluded_derailment` rows are logged strictly for audit transparency and are **not** treated as confirmed thermal rail buckling or sun kinks.
3. **Forward Forecast Snapshot Only:** `web/public/data/forecast.json` is a current 7-day forward forecast snapshot (not a historical incident archive); all 2021–2025 incidents are explicitly flagged `OUTSIDE_FORECAST_JSON_7DAY_SNAPSHOT`.
4. **Ambient Model Air Temperature vs. Rail Steel Temperature:** ERA5 daily mean 2m air temperature is a climatological proxy; actual rail steel temperatures can exceed ambient air temperatures by 15–25°C under direct solar insolation and depend on ballast shoulder integrity, sleeper condition, and rail stressing.
5. **Regional Historical Gap:** Historical daily ERA5 series in this repository are scoped to the 515 Punjab grid cells; the remaining 272 non-Punjab fallback cells (interior Sindh, Balochistan, and KPK, including `A2-002` and `A2-003`) have May–June 2026 static maxima/P95s but no local 1940–2026 daily ERA5 series.

---

## 6. How to Run Verification

```powershell
py -3.14 scripts/audit_a2_heat_incidents.py --update-csv
```

To add newly verified incidents (e.g., from FGIR reports or Pakistan Railways P-Way logs), append rows to `a2_heat_incidents.csv` with `matched_cell_id=PENDING_MATCH` and re-run the command above.
