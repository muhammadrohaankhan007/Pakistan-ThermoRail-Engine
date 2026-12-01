# Pakistan-ThermoRail-Engine

A web map and live thermal risk monitoring engine for Pakistan's railway network, pairing **All-Pakistan 1991–2020 ERA5 climatological anomaly Z-scores** with a **Physical Rail Steel Temperature ($T_{\text{rail}}$) & CWR Thermal Stress Proxy**.

## What It Does
- Ingests Pakistan railway track alignments from OpenStreetMap, segmented into ~1 km pieces (**10,216 segments** across **4,158 continuous OSM ways**, mapped to **787 cells** nationwide).
- Computes live 7-day operational risk across **two complementary analytical layers**:
  1. **All-Pakistan 1991–2020 ERA5 Z-Score Engine (787 / 787 Cells, 0 Fallback):** Location-specific daily mean Z-scores ($Z = \frac{T_{\text{forecast, mean}} - \mu}{\sigma}$) calculated against 30-year day-of-year normal baselines ($\pm 7$-day circular moving window) across **820 0.25° ERA5 grid points** (`G001`–`G702` Punjab base + `G703`–`G820` Sindh, Balochistan, KP, and Islamabad extension). Gated by a seasonal **Heat Risk Gate** ($\text{GATE\_C} = 3.0^\circ\text{C}$): alerts require forecast daily mean to reach within $3.0^\circ\text{C}$ of the grid point's historical May–June 95th percentile daily mean.
  2. **Physical Rail Steel Temperature ($T_{\text{rail}}$) & CWR Thermal Stress Proxy:** Estimates daily peak rail head steel temperature using a steady-state solar + wind energy-balance uplift over forecast daily max air temperature ($\Delta T_{\text{solar,wind}}$ bounded to $0^\circ\text{C}\text{–}22^\circ\text{C}$, with an empirical fallback if radiation/wind is null) and evaluates compressive thermal uplift against a $40.0^\circ\text{C}$ hot-climate South Asian broad-gauge CWR neutral reference:
     - `normal_thermal`: $T_{\text{rail}} < 50^\circ\text{C}$ ($\Delta T < +10^\circ\text{C}$)
     - `watch_cwr`: $T_{\text{rail}} \ge 50^\circ\text{C}$ ($\Delta T \ge +10^\circ\text{C}$)
     - `high_cwr_stress`: $T_{\text{rail}} \ge 58^\circ\text{C}$ ($\Delta T \ge +18^\circ\text{C}$)
     - `critical_cwr_stress`: $T_{\text{rail}} \ge 65^\circ\text{C}$ ($\Delta T \ge +25^\circ\text{C}$)

## Statistical & Scientific Validation
- **Unified All-Pakistan 1991–2020 Baselines:** 820 0.25° ERA5 grid points (`pakistan_grid_point_baselines.parquet`, 300,120 rows; `pakistan_grid_point_gate_p95.csv`) built via `scripts/build_all_pakistan_baselines.py` with zero NaNs and physically consistent regional gradients (e.g., June 14 daily mean: Sibi $38.4^\circ\text{C}$, Jacobabad $36.9^\circ\text{C}$, Sukkur $36.5^\circ\text{C}$, Lahore $33.6^\circ\text{C}$, Peshawar $32.3^\circ\text{C}$, coastal Karachi $30.8^\circ\text{C}$, highland Quetta $28.0^\circ\text{C}$).
- **Cross-Model Bias Audit & Rejected Bias Correction (`APPLY_BIAS_CORRECTION = False`):** Open-Meteo's operational forecast model ran ~$-0.86^\circ\text{C}$ ($-0.35\sigma$) cooler than ERA5 in central Punjab (up to $-1.35^\circ\text{C}$ to $-1.62^\circ\text{C}$ along Rawalpindi–Lahore–Faisalabad). An inter-annual heat-season bias correction (fit Apr–Jun 2025 $\to$ test Apr–Jun 2026) was tested on the separate `bias-correction` branch and **rejected** because it degraded southern corridor points beyond the $0.3^\circ\text{C}$ tolerance (`G353` Sahiwal $+0.60^\circ\text{C}$, `G398` Multan $+0.49^\circ\text{C}$). `bias-correction` remains unmerged and the live pipeline runs uncorrected with explicit disclosure that central Punjab anomalies may be slightly understated.
- **Phase A2 Historical Rail Incident Audit ([A2_INCIDENT_AUDIT.md](A2_INCIDENT_AUDIT.md)):** Audited Pakistan Railways public records under strict causal attribution: **0** publicly verifiable dated thermal rail-buckling/sun-kink events found in open sources; **4** major May–August ML-1 derailments (Ghotki 2021, Kotri 2022, Nawabshah 2023, Lodhran 2025) transparently logged as `excluded_derailment` per official non-thermal inquiry findings.
- **Statistical Calibration (30 random historical days, 1991–2020):**
  - $Z \ge 2.0$ (Strong Anomaly): 1.75% (Theoretical normal: 2.28%)
  - $Z \ge 1.2$ (Elevated Anomaly): 13.35% (Theoretical normal: 11.51%)
  - $Z < 0.5$ (Near Normal): 63.17% (Theoretical normal: 69.15%)
- **Physics Unit Tests (`scripts/test_rail_temp_physics.py`):** 7/7 tests pass across December winter, moderate/intense summer, extreme June Jacobabad heatwave ($T_{\text{rail}} = 66.9^\circ\text{C}$ → `critical_cwr_stress`), wind cooling monotonicity, and null-input fallbacks.

## Operational Pipeline Architecture
- **Static Network:** `web/public/data/pk_rail_heat_v2.geojson` (~8.5 MB, 10,216 LineString features).
- **Live Forecast Payload:** `web/public/data/forecast.json` (~401 KB), updated daily via GitHub Actions (`.github/workflows/deploy.yml`) with hardened 8-retry exponential/jittered Open-Meteo backoff (`scripts/fetch_hybrid_forecast.py`).
- **Tracked Cron Input Files:**
  1. `pakistan_grid_point_baselines.parquet` (820 grid points × 366 DOY daily mean & std)
  2. `pakistan_grid_point_gate_p95.csv` (820 grid points May–June P95 daily mean)
  3. `pakistan_grid_points.csv` (820 0.25° ERA5 grid point coordinates)
  4. `cell_grid_mapping.csv` (787 cell centroids mapped to `G001`–`G820`, 100% covered)
  5. `requirements.txt` (Python runtime dependencies including `psutil`)
- **Front-End Map (`web/`):** MapLibre GL JS dark-glassmorphism interface with OpenFreeMap Positron basemap, dual operational modes (`Forecast (7-Day)` & `Rail Temp (T_rail)`), historical P95 layers, corridor quick-jump navigation, mobile sidebar collapse drawer, `DEMO HOT` summer simulation, and dual-layer track popups.

## Limits & Operational Disclaimers
- Statistical Z-scores denote climatological deviations relative to 1991–2020 normal, not deterministic track-failure thresholds.
- $T_{\text{rail}}$ is a modeled steel surface proxy assuming standard dark oxidized rail emissivity ($\alpha = 0.80$) on unshaded ballast against a $40^\circ\text{C}$ reference neutral temperature; it is **not** a substitute for in-situ trackside rail thermometers or local destressing records.
- Do not rely on this system as a deterministic safety-critical railway signaling system.

## Credits & Licensing
- **Railway Geometry:** &copy; OpenStreetMap contributors, licensed under the Open Database License (ODbL).
- **Copernicus Reanalysis:** Contains modified Copernicus Climate Change Service information 2026. Neither the European Commission nor ECMWF is responsible for any use that may be made of the Copernicus information or data it contains.
- **Weather API:** Weather forecasts and historical archives retrieved from [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0). Free tier usage is non-commercial; operational/commercial deployments require an appropriate Open-Meteo subscription.
- **Basemap:** [OpenFreeMap](https://openfreemap.org/) / [OpenMapTiles](https://openmaptiles.org/) / &copy; OpenStreetMap contributors.
