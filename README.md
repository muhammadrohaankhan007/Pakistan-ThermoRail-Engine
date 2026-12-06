# Pakistan-ThermoRail-Engine

A web map and heat-exposure monitoring prototype for Pakistan's railway network, pairing **All-Pakistan 1991–2020 ERA5 climatological anomaly Z-scores** with an experimental **Modeled Rail Steel Temperature ($T_{\text{rail}}$) Estimate**.

## What It Does
- Ingests Pakistan railway track alignments from OpenStreetMap, segmented into ~1 km pieces (**10,216 segments** across **4,158 continuous OSM ways**, mapped to **787 cells** nationwide).
- Computes live 7-day operational risk across **two complementary analytical layers**:
  1. **All-Pakistan 1991–2020 ERA5 Z-Score Engine (787 / 787 Cells, 0 Fallback):** Location-specific daily mean Z-scores ($Z = \frac{T_{\text{forecast, mean}} - \mu}{\sigma}$) calculated against 30-year day-of-year normal baselines ($\pm 7$-day circular moving window) across **820 0.25° ERA5 grid points** (`G001`–`G702` Punjab base + `G703`–`G820` Sindh, Balochistan, KP, and Islamabad extension). Gated by a seasonal **Heat Risk Gate** ($\text{GATE\_C} = 3.0^\circ\text{C}$): alerts require forecast daily mean to reach within $3.0^\circ\text{C}$ of the grid point's historical May–June 95th percentile daily mean.
  2. **Modeled Rail Steel Temperature ($T_{\text{rail}}$) Estimate (formula not sourced):** Estimates daily peak rail head steel temperature using a steady-state solar + wind energy-balance uplift over forecast daily max air temperature ($\Delta T_{\text{solar,wind}}$ bounded to $0^\circ\text{C}\text{–}22^\circ\text{C}$, with an empirical fallback if radiation/wind is null). The front-end displays $T_{\text{rail}}$ on a **continuous temperature ramp** without named or numeric cut-off thresholds, because no citable Pakistan Railways standard is available in this repository for rail-temperature thresholds or neutral temperature.

## Statistical & Scientific Validation
- **Unified All-Pakistan 1991–2020 Baselines:** 820 0.25° ERA5 grid points (`pakistan_grid_point_baselines.parquet`, 300,120 rows; `pakistan_grid_point_gate_p95.csv`) built via `scripts/build_all_pakistan_baselines.py` with zero NaNs and physically consistent regional gradients (e.g., June 14 daily mean: Sibi $38.4^\circ\text{C}$, Jacobabad $36.9^\circ\text{C}$, Sukkur $36.5^\circ\text{C}$, Lahore $33.6^\circ\text{C}$, Peshawar $32.3^\circ\text{C}$, coastal Karachi $30.8^\circ\text{C}$, highland Quetta $28.0^\circ\text{C}$).
- **Cross-Model Bias Audit & Rejected Bias Correction (`APPLY_BIAS_CORRECTION = False`):** Open-Meteo's operational forecast model ran ~$-0.86^\circ\text{C}$ ($-0.35\sigma$) cooler than ERA5 in central Punjab (up to $-1.35^\circ\text{C}$ to $-1.62^\circ\text{C}$ along Rawalpindi–Lahore–Faisalabad). An inter-annual heat-season bias correction (fit Apr–Jun 2025 $\to$ test Apr–Jun 2026) was tested on the separate `bias-correction` branch and **rejected** because it degraded southern corridor points beyond the $0.3^\circ\text{C}$ tolerance (`G353` Sahiwal $+0.60^\circ\text{C}$, `G398` Multan $+0.49^\circ\text{C}$). `bias-correction` remains unmerged and the live pipeline runs uncorrected with explicit disclosure that central Punjab anomalies may be slightly understated.
- **Phase A2 Historical Rail Incident Audit ([A2_INCIDENT_AUDIT.md](A2_INCIDENT_AUDIT.md)):** Audited Pakistan Railways public records under strict causal attribution: **0** publicly verifiable dated thermal rail-buckling/sun-kink events found in open sources; **4** major May–August ML-1 derailments (Ghotki 2021, Kotri 2022, Nawabshah 2023, Lodhran 2025) transparently logged as `excluded_derailment` per official non-thermal inquiry findings.
- **Statistical Calibration (30 random historical days, 1991–2020):**
  - $Z \ge 2.0$ (Strong Anomaly): 1.75% (Theoretical normal: 2.28%)
  - $Z \ge 1.2$ (Elevated Anomaly): 13.35% (Theoretical normal: 11.51%)
  - $Z < 0.5$ (Near Normal): 63.17% (Theoretical normal: 69.15%)
- **Physics Unit Tests (`scripts/test_rail_temp_physics.py`):** 7/7 tests pass across December winter, moderate/intense summer, June Jacobabad heatwave ($T_{\text{rail}} = 66.9^\circ\text{C}$ modeled estimate), wind cooling monotonicity, and null-input fallbacks.

## Operational Pipeline Architecture
- **Static Network:** `web/public/data/pk_rail_heat_v2.geojson` (~8.5 MB, 10,216 LineString features).
- **Live Forecast Payload:** `web/public/data/forecast.json` (~401 KB), updated daily via GitHub Actions (`.github/workflows/deploy.yml`) with hardened 8-retry exponential/jittered Open-Meteo backoff (`scripts/fetch_hybrid_forecast.py`).
- **Tracked Cron Input Files:**
  1. `pakistan_grid_point_baselines.parquet` (820 grid points × 366 DOY daily mean & std)
  2. `pakistan_grid_point_gate_p95.csv` (820 grid points May–June P95 daily mean)
  3. `pakistan_grid_points.csv` (820 0.25° ERA5 grid point coordinates)
  4. `cell_grid_mapping.csv` (787 cell centroids mapped to `G001`–`G820`, 100% covered)
  5. `requirements.txt` (Python runtime dependencies including `psutil`)
- **Front-End Map & Dashboard (`web/`):** MapLibre GL JS interface with OpenFreeMap Positron basemap, forecast anomaly and continuous modeled rail-temp ($T_{\text{rail}}$) lenses, historical P95 layers, corridor quick-jump navigation, synthetic heatwave simulation mode, and track popups.

## Known Limitations
- **Relative tiers, not danger thresholds:** Forecast tiers measure departures from the local 1991–2020 ERA5 daily mean normal (gated by the May–June P95 − 3°C threshold), and historical tiers represent relative network rank shares. Neither is a deterministic track-failure or safety threshold.
- **Unsourced experimental $T_{\text{rail}}$ formula:** The rail-head steel temperature model (`T_rail`) is an experimental energy-balance estimate whose parameters are not sourced from a cited railway standard. The UI renders it on a continuous colour scale without named cut-offs; it is not a substitute for in-situ trackside rail thermometers or local destressing records.
- **Forecast-model bias is not corrected:** Open-Meteo's operational forecast model shows regional bias against ERA5 (`-0.80°C` mean across 10 Punjab/KP points; `-0.48°C` mean across 10 Sindh/Balochistan/KP points, ranging from `-2.46°C` in KP to `+1.04°C` in Sukkur). Inter-annual bias correction was tested on `bias-correction` and rejected after degrading southern corridor points beyond `0.3°C`, so the live pipeline runs uncorrected (`APPLY_BIAS_CORRECTION = False`).
- **Grid-point elevation offset on absolute temperatures:** Forecast temperatures are queried at each cell's snapped ERA5 grid point so Z-scores and the seasonal gate compare like-for-like elevation; consequently, absolute forecast temperatures and `T_rail` estimates can be several °C off for about `6%` of cells (`50` cells differ from their grid point by more than `100 m`; `22` by more than `300 m`), while Z-scores are unaffected.
- **Unexplained December non-Punjab high-Z share:** In early December 2026, `54.0%` of non-Punjab cells reached 7-day peak `Z >= 2` versus `6.6%` in Punjab; the cause has not yet been isolated and should be checked before the heat season.
- **No validation against real thermal rail incidents:** Per [A2_INCIDENT_AUDIT.md](A2_INCIDENT_AUDIT.md), `0` publicly verifiable, dated thermal rail-buckling or sun-kink incidents were found in open Pakistan Railways sources; `4` major May–August ML-1 derailments (2021–2025) were transparently logged and excluded per official non-thermal inquiry findings.
- **Machine-translated Urdu strings:** Urdu UI translations in `web/src/i18n.js` are machine-translated and require review by a native Urdu speaker before operational use.
- **Non-commercial weather API:** Open-Meteo free tier usage is non-commercial; operational or commercial deployments require an Open-Meteo subscription.
- **Simulated demo mode:** The `Simulate heatwave` toggle injects synthetic hot-spell values for demonstration and is not a real forecast.

## Limits & Operational Disclaimers
- Statistical Z-scores denote climatological deviations relative to 1991–2020 normal, not deterministic track-failure thresholds.
- $T_{\text{rail}}$ is a modeled steel surface estimate (formula not sourced from a cited railway standard) assuming dark oxidized steel ($\alpha = 0.80$) on unshaded ballast; it is **not** a substitute for in-situ trackside rail thermometers or local destressing records.
- Do not rely on this system as a deterministic safety-critical railway signaling system.

## Credits & Licensing
- **Railway Geometry:** &copy; OpenStreetMap contributors, licensed under the Open Database License (ODbL).
- **Copernicus Reanalysis:** Contains modified Copernicus Climate Change Service information 2026. Neither the European Commission nor ECMWF is responsible for any use that may be made of the Copernicus information or data it contains.
- **Weather API:** Weather forecasts and historical archives retrieved from [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0). Free tier usage is non-commercial; operational/commercial deployments require an appropriate Open-Meteo subscription.
- **Basemap:** [OpenFreeMap](https://openfreemap.org/) / [OpenMapTiles](https://openmaptiles.org/) / &copy; OpenStreetMap contributors.
