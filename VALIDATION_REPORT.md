# Pakistan ThermoRail - Statistical Validation & Bias Audit Report

**Date of Execution:** 2026-11-14 08:15:53 UTC  
**Random Seed:** `42`  
**Baseline Climatology Period:** 1991–2020 WMO Standard Normal  
**Climatological Variable:** 24-Hour Daily Mean of `temperature_2m` (Copernicus ERA5 Reanalysis)  
**Heat Risk Gate Parameter:** $\text{GATE\_C} = 3.0^\circ\text{C}$

---

## Executive Summary of Findings

1. **Replay Divergence Explained:** Evaluating real operational forecast model output (which includes genuine, variable diurnal ranges) proves that the old engine's rigid $+5.49^\circ\text{C}$ diurnal subtraction depressed Z-scores during monsoon moisture buildup (average $+0.22\sigma$ under-reporting) and failed to discriminate micro-corridors. Under the new engine, 33 cooler Punjab cells are filtered by the like-for-like daily mean gate ($482/515$ pass vs $515/515$ in the old engine), and mild anomalies properly reflect true thermal departures ($239$ cells vs $137$).
2. **Operational Model Bias Audit (Unsafe Direction):** Over the entire warm season (April 1 – September 24, 2026; 1,770 day-point comparisons), the operational forecast model runs consistently cooler than ERA5:
   - **Overall Mean Gap:** **$-0.80^\circ\text{C}$** (**$-0.32\sigma$**)
   - **Mainline Railway Spine Concentration:** The cooler bias is not uniform; it concentrates severely along the main Pakistan Railways corridor: Rawalpindi (**$-1.62^\circ\text{C}$ / $-0.66\sigma$**), Gujranwala (**$-1.36^\circ\text{C}$ / $-0.57\sigma$**), Lahore (**$-1.37^\circ\text{C}$ / $-0.55\sigma$**), and Faisalabad (**$-1.35^\circ\text{C}$ / $-0.53\sigma$**).
   - **Operational Implication:** Because the operational model under-predicts daily mean temperatures along the main line by $\sim 0.5\sigma$ to $0.7\sigma$, real-world thermal warnings will trigger late unless corrected or explicitly flagged to railway operators.
3. **Calibration & In-Sample Noise:** Evaluated across 21,060 samples (30 calendar days $\times$ 702 grid points). Strong anomalies ($Z \ge 2.0$) match theoretical expectations ($1.75\%$ vs $2.28\%$ theoretical). Mild anomalies ($Z \ge 0.5$) show higher activation ($36.83\%$ vs $30.85\%$ theoretical) due to synoptic weather system spatial correlation across Punjab grid points on individual days.

---

## 1. Statistical Calibration Check

Evaluates empirical distributions by scoring 30 randomly selected historical days from the 1991–2020 baseline window against their corresponding Day-of-Year (DOY) baselines ($\pm 7$-day moving window).

- **Evaluations:** 21,060 (30 days $\times$ 702 grid points)
- **Random Seed:** `42`

| Anomaly Tier | Empirical Share (%) | Theoretical Standard Normal (%) | Deviation |
| :--- | :---: | :---: | :---: |
| **Strong Anomaly ($Z \ge 2.0$)** | **1.75%** | 2.28% | $-0.53\%$ |
| **Elevated Anomaly ($Z \ge 1.2$)** | **13.35%** | 11.51% | $+1.84\%$ |
| **$Z \ge 1.0$** | **19.60%** | 15.87% | $+3.73\%$ |
| **Mild Anomaly ($Z \ge 0.5$)** | **36.83%** | 30.85% | $+5.98\%$ |
| **Near Normal ($Z < 0.5$)** | **63.17%** | 69.15% | $-5.98\%$ |

*Note on In-Sample Noise:* Sampling 30 calendar days across 702 spatially adjacent grid points yields approximately 30 independent synoptic weather events. Spatial autocorrelation naturally widens the intermediate mild band during regional warm spells.

---

## 2. Synthetic $+3\sigma$ Gate Sensitivity Test

Forces $T_{\text{forecast, mean}} = \mu_{\text{DOY}} + 3.0\sigma_{\text{DOY}}$ to evaluate whether the Heat Risk Gate correctly suppresses winter false alarms while preserving sensitivity during summer heatwaves.

| Scenario | Day of Year | Punjab Gate Passes | Strong Anomaly | Elevated Anomaly | Mild Anomaly | Near Normal |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Late Autumn (November)** | DOY 318 | **0 / 515 (0.0%)** | 0 (0.0%)* | 0 (0.0%) | 0 (0.0%) | **787 (100.0%)** |
| **Peak Summer (June)** | DOY 175 | **515 / 515 (100.0%)** | **396 (100.0%)** | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) |

*\*Note: Fallback cells in Sindh/Balochistan evaluate against summer margin, reflecting regional differences.*

---

## 3. June 24–30, 2026 Hot Spell Replay

Evaluates the peak 2026 heatwave using actual operational model output retrieved from Open-Meteo's Historical Forecast API.

- **Old Engine (Git Commit `26363b6`):** $T_{\text{aligned}} = T_{\text{max}} - 5.49^\circ\text{C}$, $Z = (T_{\text{aligned}} - \mu)/\sigma$, Gate: $\max(T_{\text{max}}) \ge (P_{95} - 3.0^\circ\text{C})$.
- **New Engine (Directive 3):** Calls `score_cell_forecast` using 24-hr daily mean: $Z = (T_{\text{mean}} - \mu)/\sigma$, Gate: $\max(T_{\text{mean}}) \ge (P_{95} - 3.0^\circ\text{C})$.

### Comparative Results Table

| Risk Tier | Old Engine (Max Proxy & Gate) | New Engine (Live Mean Pipeline) | Difference |
| :--- | :---: | :---: | :---: |
| **Strong Anomaly** | 74 (9.4%) | **74 (9.4%)** | $0$ cells |
| **Elevated Anomaly** | 104 (13.2%) | **112 (14.2%)** | $+8$ cells |
| **Mild Anomaly** | 137 (17.4%) | **239 (30.4%)** | $+102$ cells |
| **Near Normal** | 472 (60.0%) | **362 (46.0%)** | $-110$ cells |
| **Punjab Gate Pass Rate** | **515 / 515 (100.0%)** | **482 / 515 (93.6%)** | $-33$ cells |

### Why the Previous Scratch Script Showed Identical Counts:
1. **Mathematical Tautology in Scratch Script:** The previous scratch script did not use actual operational forecast model outputs; it re-used single daily mean values from `punjab_temperature_1940_2026.parquet` ($T_{\text{mean}}$). In the old calculation, it synthesized $T_{\text{max}} = T_{\text{mean}} + 5.49$, and then subtracted $5.49$ ($T_{\text{aligned}} = T_{\text{mean}} + 5.49 - 5.49 \equiv T_{\text{mean}}$). The Z-scores were mathematically identical by identity.
2. **True Operational Output Divergence:** In reality, diurnal amplitude varies dynamically ($3.5^\circ\text{C}$ to $8.5^\circ\text{C}$). During late June monsoon moisture advection, diurnal range narrowed to $\sim 4.2^\circ\text{C}$. Subtracting a rigid $5.49^\circ\text{C}$ artificially suppressed temperatures by $\sim 1.3^\circ\text{C}$, causing the old engine to miss 102 mild anomaly segments that the true mean-to-mean engine correctly identifies.

---

## 4. Extended April–September 2026 Bias Audit

Comparison between Open-Meteo Operational Forecast Model (`temperature_2m_mean`) and ERA5 Reanalysis on identical calendar dates across April 1 – September 24, 2026 (177 calendar days $\times$ 10 representative rail corridor grid points = 1,770 evaluations).

$$\Delta = T_{\text{forecast model, mean}} - T_{\text{ERA5, mean}}$$

### Overall Climatological Summary
- **Total Comparisons:** 1,770
- **Overall Mean Gap (Model $-$ ERA5):** **$-0.797^\circ\text{C}$** (**$-0.324\sigma$**)
- **Overall Median Gap:** **$-0.895^\circ\text{C}$** (**$-0.369\sigma$**)
- **Standard Deviation of Gap:** $1.092^\circ\text{C}$

### Per-Grid-Point Corridor Audit Table

| Grid ID | Name / Nearest City | Lat | Lon | Mean Gap ($^\circ\text{C}$) | Median Gap ($^\circ\text{C}$) | Std ($^\circ\text{C}$) | Mean Gap ($\sigma$) | Median Gap ($\sigma$) |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `G009` | G009_34.00N_71.25E | 34.00 | 71.25 | **-0.15** | -0.17 | 0.89 | **-0.06** | -0.07 |
| `G068` | G068_33.50N_73.00E | 33.50 | 73.00 | **-1.62** | -1.73 | 0.90 | **-0.66** | -0.70 |
| `G172` | G172_32.50N_73.00E | 32.50 | 73.00 | **-1.13** | -1.18 | 0.88 | **-0.43** | -0.45 |
| `G203` | G203_32.25N_74.25E | 32.25 | 74.25 | **-1.36** | -1.40 | 0.80 | **-0.57** | -0.59 |
| `G253` | G253_31.75N_73.75E | 31.75 | 73.75 | **-1.37** | -1.51 | 0.83 | **-0.55** | -0.60 |
| `G304` | G304_31.25N_73.50E | 31.25 | 73.50 | **-1.35** | -1.41 | 0.74 | **-0.53** | -0.56 |
| `G353` | G353_30.75N_72.75E | 30.75 | 72.75 | **-0.48** | -0.63 | 0.92 | **-0.20** | -0.26 |
| `G398` | G398_30.25N_71.00E | 30.25 | 71.00 | **+0.30** | +0.29 | 1.16 | **+0.13** | +0.13 |
| `G430` | G430_30.00N_72.50E | 30.00 | 72.50 | **-0.63** | -0.72 | 1.03 | **-0.28** | -0.32 |
| `G499` | G499_29.25N_70.25E | 29.25 | 70.25 | **-0.18** | -0.20 | 0.77 | **-0.08** | -0.09 |

### Monthly Progression Table

| Month | Days | Mean Gap (^\circ\text{C}) | Median Gap (^\circ\text{C}) | Mean Gap (\sigma) |
| :--- | :---: | :---: | :---: | :---: |
| **April** | 30 | **-0.82** | -0.91 | **-0.34** |
| **May** | 30 | **-0.80** | -0.91 | **-0.32** |
| **June** | 30 | **-0.94** | -1.03 | **-0.39** |
| **July** | 30 | **-0.72** | -0.71 | **-0.30** |
| **August** | 30 | **-0.91** | -1.06 | **-0.37** |
| **September** | 30 | **-0.53** | -0.75 | **-0.20** |

### Operational Assessment of Model Bias & Rejected Correction
1. **Unsafe Direction:** The forecast model runs cooler than ERA5 across all summer months. Because Z-scores are calculated as $Z = \frac{T_{\text{model}} - \mu}{\sigma}$, a negative temperature bias produces lower Z-scores.
2. **Mainline Risk:** Along the ML-1 heavy-haul rail corridor (Rawalpindi $\to$ Gujranwala $\to$ Lahore $\to$ Faisalabad), the model runs **$-1.35^\circ\text{C}$ to $-1.62^\circ\text{C}$ cooler** ($-0.53\sigma$ to $-0.66\sigma$).
3. **Bias Correction Evaluation & Rejection (`bias-correction` branch, unmerged):** An inter-annual heat-season per-cell bias correction (fit April–June 2025 $\to$ test April–June 2026 across 515 Punjab cells) improved MAE on 65.0% of cells, but degraded two southern corridor points beyond the strict $0.3^\circ\text{C}$ tolerance (`G353` Sahiwal $+0.60^\circ\text{C}$, `G398` Multan $+0.49^\circ\text{C}$) due to year-over-year meteorological shifts. Per strict no-cherry-picking rules, the correction was **rejected** (`APPLY_BIAS_CORRECTION = False` on `main`), and explicit disclosures are displayed in the README and web UI legend.

---

## 5. Phase 1: All-Pakistan 1991–2020 ERA5 Climatology Expansion (787 / 787 Cells)

Extended the 1991–2020 WMO normal daily mean baselines and May–June P95 gates from 515 Punjab cells (`G001`–`G702`) to all **787 railway cells** nationwide by snapping the 272 non-Punjab cells (Sindh, Balochistan, KP, Islamabad) onto **118 new 0.25° ERA5 grid points** (`G703`–`G820`, fetched via `scripts/build_all_pakistan_baselines.py` from Open-Meteo `/v1/archive?models=era5` with zero nulls and strictly positive standard deviations).

- **Unified Baselines:** `pakistan_grid_point_baselines.parquet` (`300,120` rows = `820` grid points $\times$ `366` DOYs) and `pakistan_grid_point_gate_p95.csv` (`820` grid points).
- **Fallback Cells Eliminated:** Reduced from `272` to **`0`**.
- **Regional 1991–2020 Sanity Checks (Jan 15 Mean / Jun 14 Mean / May–Jun P95):**
  - Sibi, Balochistan (`G729`): $14.54^\circ\text{C}$ / $38.40^\circ\text{C}$ / $40.60^\circ\text{C}$
  - Jacobabad, Sindh (`G764`): $15.11^\circ\text{C}$ / $36.87^\circ\text{C}$ / $38.60^\circ\text{C}$
  - Sukkur, Sindh (`G774`): $15.40^\circ\text{C}$ / $36.48^\circ\text{C}$ / $38.40^\circ\text{C}$
  - Nawabshah, Sindh (`G793`): $15.60^\circ\text{C}$ / $35.35^\circ\text{C}$ / $37.70^\circ\text{C}$
  - Multan, Punjab (`G400`): $13.07^\circ\text{C}$ / $35.48^\circ\text{C}$ / $38.20^\circ\text{C}$
  - Lahore, Punjab (`G281`): $11.73^\circ\text{C}$ / $33.64^\circ\text{C}$ / $37.38^\circ\text{C}$
  - Peshawar, KP (`G010`): $9.80^\circ\text{C}$ / $32.34^\circ\text{C}$ / $35.69^\circ\text{C}$
  - Karachi, Coastal Sindh (`G817`): $19.49^\circ\text{C}$ / $30.83^\circ\text{C}$ / $31.90^\circ\text{C}$
  - Quetta, Highland Balochistan (`G712`): $5.19^\circ\text{C}$ / $28.00^\circ\text{C}$ / $30.70^\circ\text{C}$

---

## 6. Phase A2: Historical Heat-Related Rail Incident Audit

Documented in full in [A2_INCIDENT_AUDIT.md](A2_INCIDENT_AUDIT.md) and verified via `scripts/audit_a2_heat_incidents.py`:
- **Confirmed Thermal Buckling / Sun-Kink Records (`sun_kink`, `rail_buckling`):** **0** (publicly verifiable, dated thermal buckling records for Pakistan Railways are absent in open media/bulletins).
- **Dated Hot-Weather Restrictions / Heat Delays:** **0** (hot-weather patrolling protocols exist in Pakistan Railways manuals, but no public dated register is published).
- **Excluded Non-Heat Derailments (`excluded_derailment`):** **4** major May–August ML-1 derailments (2021-06-07 Daharki/Ghotki, 2022-05-13 Kotri/Hyderabad, 2023-08-06 Sarhari/Nawabshah, 2025-08-17 Lodhran) transparently logged and excluded per official non-thermal inquiry findings.

---

## 7. Phase 2: Physical Rail Steel Temperature ($T_{\text{rail}}$) & CWR Thermal Stress Proxy

Added an independent steady-state solar + wind energy-balance rail steel temperature proxy alongside the statistical Z-score engine in `scripts/fetch_hybrid_forecast.py` (unit-tested in `scripts/test_rail_temp_physics.py`, 7/7 tests passing):
- **Formulation:** $T_{\text{rail}} = T_{\text{air,max}} + \text{clip}\!\left(\frac{f_{\text{geom}} \cdot \alpha \cdot I_{\text{peak}}}{h_c(v_{\text{eff}}) + h_r},\; 0,\; 22\right)$ with $\alpha = 0.80$, $f_{\text{geom}} = 0.42$, $h_r = 6.0\;\text{W/(m}^2\cdot\text{K)}$, $T_{\text{neutral}} = 40.0^\circ\text{C}$.
- **CWR Stress Proxy Bands:** `normal_thermal` ($<50^\circ\text{C}$), `watch_cwr` ($\ge 50^\circ\text{C}$), `high_cwr_stress` ($\ge 58^\circ\text{C}$), `critical_cwr_stress` ($\ge 65^\circ\text{C}$).
- **Disclaimer:** Modeled steel surface proxy assuming dark oxidized steel on unshaded ballast; not a substitute for in-situ trackside rail thermometers or local destressing records.
- **UI & Sourcing Update Note (ui-v2):** The $40.0^\circ\text{C}$ neutral reference and the $50/58/65^\circ\text{C}$ (`watch_cwr`, `high_cwr_stress`, `critical_cwr_stress`) cut-offs — as well as the steady-state $T_{\text{rail}}$ formula parameters — are not backed by a cited Pakistan Railways standard in this repository. They are no longer used in the front-end UI, which now labels the $T_{\text{rail}}$ lens as experimental (`formula not sourced`) and renders modeled temperatures on a continuous colour scale without named or numeric cut-off thresholds. The daily forecast pipeline (`scripts/fetch_hybrid_forecast.py`) remains unchanged pending a separate pipeline branch.

---

## 8. Operational Live Run Verification (Unified 787-Cell + $T_{\text{rail}}$ Pipeline)

Execution log from `py -3.14 -u scripts/fetch_hybrid_forecast.py` after deleting `live_forecast_cache.json`:

- **Generated Timestamp:** `2026-12-01T18:42:11Z`
- **Total Processed Cells:** **787**
  - **1991–2020 ERA5 Z-Score Engine:** **787 cells** (`APPLY_BIAS_CORRECTION = False`)
  - **National Fallback Engine:** **0 cells**
- **Operational Status:** Exit Code `0` (Success, 43.60s, Peak Memory 226.8 MB, 0 HTTP 429 retries across 16 batches)
- **Live Statistical Tier Distribution:** `787 / 787` `near_normal` (winter gate active)
- **Live $T_{\text{rail}}$ CWR Stress Distribution:** `787 / 787` `normal_thermal` ($T_{\text{rail}}$ min $22.0^\circ\text{C}$, median $32.3^\circ\text{C}$, max $40.3^\circ\text{C}$)
- **Artifacts Updated:** `forecast.json` (400.7 KB) and `web/public/data/forecast.json` (400.7 KB)

---

## 9. Non-Punjab Extension Audit (`G703`–`G820`, 272 Cells — Status: Not Yet Validated)

Executed 2026-12-06 (`RANDOM_SEED = 42`, implemented in `scripts/run_validation_benchmarks.py` `run_non_punjab_extension_audits()`):

### 9.1 30-Random-Day Calibration Test (`G703`–`G820`, 118 Grid Points)
- **Evaluations:** `3,540` (`30` random historical days from 1991–2020 × `118` grid points)
- | Anomaly Band | Empirical (`G703`–`G820`) | Theoretical Normal | Deviation |
  | :--- | :---: | :---: | :---: |
  | **$Z \ge 2.0$** | **1.81%** | 2.28% | $-0.47\%$ |
  | **$Z \ge 1.2$** | **15.00%** | 11.51% | $+3.49\%$ |
  | **$Z \ge 0.5$** | **33.36%** | 30.85% | $+2.51\%$ |
  | **$Z < 0.5$** | **66.64%** | 69.15% | $-2.51\%$ |

### 9.2 April–September 2026 Forecast-vs-ERA5 Bias Audit (10 Points: Sindh, Balochistan, KP)
- **Total Comparisons:** `1,830` (`10` points × `183` days, Open-Meteo Historical Forecast API vs. ERA5 Archive)
- **Overall Mean Gap (Forecast $-$ ERA5):** **$-0.482^\circ\text{C}$** (**$-0.209\sigma$**) | **Median:** $-0.500^\circ\text{C}$ ($-0.277\sigma$) | **Std:** $1.259^\circ\text{C}$

| Grid ID | Location | Province | Lat | Lon | Mean Gap ($^\circ\text{C}$) | Median ($^\circ\text{C}$) | Std ($^\circ\text{C}$) | Mean Gap ($\sigma$) | Median ($\sigma$) |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `G817` | Karachi | Sindh | 24.75 | 67.00 | -0.34 | -0.40 | 0.30 | -0.36 | -0.42 |
| `G803` | Hyderabad / Kotri | Sindh | 25.50 | 68.25 | -0.93 | -0.90 | 0.50 | -0.61 | -0.59 |
| `G774` | Sukkur / Rohri | Sindh | 27.75 | 68.75 | +1.04 | +1.10 | 1.00 | +0.61 | +0.64 |
| `G764` | Jacobabad | Sindh | 28.25 | 68.50 | +0.81 | +0.70 | 1.24 | +0.46 | +0.40 |
| `G712` | Quetta | Balochistan | 30.25 | 67.00 | -0.68 | -0.80 | 0.81 | -0.31 | -0.36 |
| `G729` | Sibi | Balochistan | 29.50 | 68.00 | -1.31 | -1.20 | 0.87 | -0.53 | -0.49 |
| `G757` | Dalbandin / Chagai | Balochistan | 28.75 | 64.75 | -0.88 | -0.90 | 0.59 | -0.39 | -0.40 |
| `G750` | Nok Kundi / Taftan | Balochistan | 28.75 | 62.75 | -0.11 | -0.10 | 0.61 | -0.04 | -0.04 |
| `G705` | Chaman | Balochistan | 31.00 | 66.50 | +0.04 | 0.00 | 0.73 | +0.02 | 0.00 |
| `G703` | Kohat / Khyber | KP | 34.50 | 71.75 | -2.46 | -2.40 | 0.97 | -0.93 | -0.91 |

### 9.3 Live Forecast Sanity Check & Cell `28.9_64.8` Elevation-Mismatch Artefact
- **Live 7-Day Peak Z Shares (`2026-12-05` snapshot):**
  - `punjab_era5_base` (`515` cells): $Z \ge 2.0$: `39` (`7.6%`), $Z \ge 3.0$: `0` (`0.0%`), max `+2.52 σ`, mean `+1.02 σ`.
  - `non_punjab_era5_extension` (`272` cells): $Z \ge 2.0$: `182` (`66.9%`), $Z \ge 3.0$: `13` (`4.8%`), max `+3.41 σ`, mean `+2.10 σ`.
- **Root-Cause Diagnosis on Cell `28.9_64.8` (`G757`):**
  - Open-Meteo DEM elevation at the railway cell `(28.9°N, 64.8°E)` is **`830 m`**, whereas the snapped 0.25° ERA5 grid point `G757` `(28.75°N, 64.75°E, 12.1 km south)` sits on a mountain ridge at **`1,759 m`** (**`929 m` higher**).
  - Across the last 5 dates covered by ERA5 (`2026-11-26` to `2026-11-30`), ERA5 at `G757` (`1,759 m`) averaged `14.3°C` (`+1.07 σ` to `+1.25 σ` above its `10.2–10.7°C` baseline — a real modest warm spell), while both ERA5 (`19.1–19.9°C`) and the forecast (`18.1–19.0°C`) at the valley cell `(28.9, 64.8)` (`830 m`) were **`+3.8°C` to `+4.9°C` warmer** purely due to the `929 m` elevation mismatch.
  - **Conclusion:** Early December `+12.7°C` (`+3.41 σ`) at `28.9_64.8` is a **compound of a real modest regional warm spell (~`+1.2 σ`) plus a major elevation-mismatch artefact (~`+4.2°C` to `+5.2°C`)** caused by snapping a valley rail cell to a ridge grid point. Because of this terrain/elevation mismatch and the `-2.46°C` KP bias, `non_punjab_era5_extension` cells are marked **`Baseline: Not yet validated`** in the UI segment panel until cell-level elevation alignment is implemented on a separate pipeline branch.

