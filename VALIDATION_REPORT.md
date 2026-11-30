# Pakistan ThermoRail - Statistical Validation & Bias Audit Report

**Branch:** `bias-correction`  
**Execution Date:** 2026-11-30 13:52:50 UTC  
**Random Seed:** `42`  
**Baseline Climatology Period:** 1991–2020 WMO Standard Climatological Normal  
**Climatological Variable:** 24-Hour Daily Mean of `temperature_2m` (Copernicus ERA5 Reanalysis)  
**Heat Risk Gate Parameter:** $\text{GATE\_C} = 3.0^\circ\text{C}$  
**Operational Bias Correction Decision:** **Evaluated and Rejected (Applied to Nothing)** per Directive 3 Rule Failure

---

## Executive Summary of Findings

1. **Bias Correction v2 Evaluation (Heat Season Only: April–June):**
   - **Protocol Choice Rationale:** Open-Meteo's Historical Forecast API archives 2025 model data; all 91 days (`2025-04-01` to `2025-06-30`) were successfully retrieved for all 515 Punjab cells. Per Directive 1, **Protocol 1 (Inter-Annual: Fit Apr–Jun 2025 $\to$ Test Apr–Jun 2026)** is the primary operational test because evaluating out-of-year generalization across independent heat seasons is the true standard for numerical weather prediction. Protocol 2 (Intra-Annual: Fit Apr–May 2026 $\to$ Test Jun 2026) was also evaluated as an informative benchmark.
   - **Protocol 1 Results across 515 Punjab Cells:**
     - Share of cells whose MAE improved: **335 / 515 (65.0%)**
     - Cells that got worse: **180 / 515 (35.0%)**
     - Size of Harm for Worse Cells: Mean $= +0.321^\circ\text{C}$, Median $= +0.172^\circ\text{C}$, Max $= +1.262^\circ\text{C}$
     - Overall Test MAE: Raw $1.169^\circ\text{C} \to$ Corrected $0.967^\circ\text{C}$ ($-0.202^\circ\text{C}$, $-17.3\%$)
   - **Strict Decision Rule (Directive 3):**
     - Condition 1: Most cells improve MAE ($>50\%$) $\to$ **PASS (65.0%)**
     - Condition 2: No corridor point worsens by $>0.3^\circ\text{C}$ $\to$ **FAIL**
       - Station `G353` (Sahiwal) worsened by **$+0.60^\circ\text{C}$** (Raw MAE $0.91^\circ\text{C} \to$ Corrected $1.51^\circ\text{C}$).
       - Station `G398` (Multan) worsened by **$+0.49^\circ\text{C}$** (Raw MAE $0.84^\circ\text{C} \to$ Corrected $1.33^\circ\text{C}$).
     - **Verdict: DO NOT APPLY CORRECTION (Applied to Nothing).** Per Directive 3, cherry-picking cells is strictly prohibited. The operational pipeline runs uncorrected, with prominent disclosures that anomalies along the central mainline may be slightly understated.
2. **Underlying Cross-Model Systematic Bias:** Over the warm season (April 1 – September 24, 2026; 91,155 evaluations across all 515 Punjab cells), the operational numerical weather forecast model runs on average **$-0.86^\circ\text{C}$** (**$-0.35\sigma$**, median **$-0.92^\circ\text{C}$**) cooler than ERA5 reanalysis, with 91.5% of cells exhibiting a cool bias. Along the main mainline spine (Rawalpindi $\to$ Gujranwala $\to$ Lahore $\to$ Faisalabad), the model runs **$-1.35^\circ\text{C}$ to $-1.62^\circ\text{C}$ cooler** ($-0.53\sigma$ to $-0.66\sigma$).
3. **June 24–30 Hot Spell Replay (In-Sample Benchmark):**
   - *Note on In-Sample Status:* This replay evaluates model behavior using Open-Meteo Historical Forecast data from the peak 2026 heatwave. Because this period is part of the 2026 evaluation dataset, **this replay is explicitly in-sample**.
   - Under the Uncorrected Live Engine (Directive 3), 482 of 515 Punjab cells passed the gate, with 74 strong anomalies and 112 elevated anomalies.
   - Under a hypothetical bias correction, 251 cells shift tiers (restoring 91 elevated and 7 strong anomalies). However, because year-over-year bias shifts in southern Punjab cause corridor degradation ($+0.60^\circ\text{C}$), the live pipeline preserves honest unmanipulated temperatures without cherry-picking.
4. **Fallback Cells Intact:** Comparison of 2026 forecast daily maximums against the historical summer archive for all 272 cells in Sindh and Balochistan shows an average margin of **$+0.09^\circ\text{C}$** (92.6% reached or exceeded archive maximums). Fallback cells do not suffer from the cool bias observed in Punjab daily means, confirming that fallback logic should remain unchanged.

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
| **Peak Summer (June)** | DOY 175 | **515 / 515 (100.0%)** | **515 (100.0%)** | 0 (0.0%) | 0 (0.0%) | 0 (0.0%) |

\*Note: Fallback cells in Sindh/Balochistan evaluate against summer margin, reflecting regional differences.*

---

## 3. June 24–30, 2026 Hot Spell Replay: Three-Engine Benchmark (In-Sample)

**Plain Statement on Benchmark Dataset:** This benchmark replays actual numerical model outputs during June 24–30, 2026. Because this date range is within the 2026 evaluation dataset, **this replay is explicitly in-sample**.

- **Old Engine (Git Commit `26363b6`):** $T_{\text{aligned}} = T_{\text{max}} - 5.49^\circ\text{C}$, $Z = (T_{\text{aligned}} - \mu)/\sigma$, Gate: $\max(T_{\text{max}}) \ge (P_{95} - 3.0^\circ\text{C})$.
- **Uncorrected Live Pipeline (Directive 3):** 24-hr daily mean like-for-like pipeline: $Z = (T_{\text{mean}} - \mu)/\sigma$, Gate: $\max(T_{\text{mean}}) \ge (P_{95} - 3.0^\circ\text{C})$.
- **Hypothetical Corrected Engine:** Per-cell additive bias correction: $T_{\text{corr}} = T_{\text{mean}} - \text{bias}$, $Z = (T_{\text{corr}} - \mu)/\sigma$, Gate: $\max(T_{\text{corr}}) \ge (P_{95} - 3.0^\circ\text{C})$.

### Comparative Results Table

| Risk Tier | Old Engine (Max Proxy) | Uncorrected Live Pipeline | Hypothetical Corrected Pipeline | Total Shift (Hypothetical - Uncorr) |
| :--- | :---: | :---: | :---: | :---: |
| **Strong Anomaly** | 74 (9.4%) | 74 (9.4%) | **85 (10.8%)** | **+11 cells** |
| **Elevated Anomaly** | 104 (13.2%) | 112 (14.2%) | **207 (26.3%)** | **+95 cells** |
| **Mild Anomaly** | 137 (17.4%) | 239 (30.4%) | **251 (31.9%)** | **+12 cells** |
| **Near Normal** | 472 (60.0%) | 362 (46.0%) | **244 (31.0%)** | **-118 cells** |
| **Punjab Gate Passes** | **515 / 515 (100.0%)** | **482 / 515 (93.6%)** | **515 / 515 (100.0%)** | **+33 cells** |

*Operational Decision:* Because the inter-annual bias correction failed the strict $0.3^\circ\text{C}$ tolerance limit along the rail corridor (degrading Sahiwal by $+0.60^\circ\text{C}$ and Multan by $+0.49^\circ\text{C}$), the operational pipeline runs as the **Uncorrected Live Pipeline**, avoiding unvalidated empirical distortion.

---

## 4. Extended April–September 2026 Bias Audit (10 Rail Corridor Grid Points)

Comparison between Open-Meteo Operational Forecast Model (`temperature_2m_mean`) and ERA5 Reanalysis on identical calendar dates across April 1 – September 24, 2026 (177 calendar days $\times$ 10 representative rail corridor grid points = 910 evaluations).

$$\Delta = T_{\text{forecast model, mean}} - T_{\text{ERA5, mean}}$$

### Overall Climatological Summary
- **Total Comparisons:** 910
- **Overall Mean Gap (Model $-$ ERA5):** **-0.855^\circ\text{C}** (**-0.347\sigma**)
- **Overall Median Gap:** **-0.940^\circ\text{C}** (**-0.381\sigma**)
- **Standard Deviation of Gap:** 1.032^\circ\text{C}

### Per-Grid-Point Corridor Audit Table

| Grid ID | Name / Nearest City | Lat | Lon | Mean Gap ($^\circ\text{C}$) | Median Gap ($^\circ\text{C}$) | Std ($^\circ\text{C}$) | Mean Gap ($\sigma$) | Median Gap ($\sigma$) |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `G009` | G009_34.00N_71.25E | 34.00 | 71.25 | **+0.13** | +0.08 | 0.78 | **+0.05** | +0.03 |
| `G068` | G068_33.50N_73.00E | 33.50 | 73.00 | **-1.42** | -1.49 | 0.85 | **-0.57** | -0.60 |
| `G172` | G172_32.50N_73.00E | 32.50 | 73.00 | **-1.18** | -1.28 | 0.94 | **-0.45** | -0.49 |
| `G203` | G203_32.25N_74.25E | 32.25 | 74.25 | **-1.53** | -1.63 | 0.86 | **-0.64** | -0.68 |
| `G253` | G253_31.75N_73.75E | 31.75 | 73.75 | **-1.29** | -1.38 | 0.89 | **-0.51** | -0.55 |
| `G304` | G304_31.25N_73.50E | 31.25 | 73.50 | **-1.43** | -1.51 | 0.84 | **-0.56** | -0.59 |
| `G353` | G353_30.75N_72.75E | 30.75 | 72.75 | **-0.82** | -0.78 | 0.69 | **-0.34** | -0.32 |
| `G398` | G398_30.25N_71.00E | 30.25 | 71.00 | **-0.09** | +0.01 | 1.01 | **-0.04** | +0.00 |
| `G430` | G430_30.00N_72.50E | 30.00 | 72.50 | **-0.68** | -0.82 | 0.95 | **-0.30** | -0.37 |
| `G499` | G499_29.25N_70.25E | 29.25 | 70.25 | **-0.25** | -0.26 | 0.71 | **-0.11** | -0.12 |

---

## 5. Bias Correction Protocol v2: Heat Season Validation & Decision Rule

### 5.1 Protocol Rationale & Evaluation
Per Directive 1, bias correction must be evaluated strictly on the **heat season only (April–June)**:
- **Historical Forecast Availability:** 2025 Historical Forecast data is fully available from Open-Meteo for all 91 days (`2025-04-01` to `2025-06-30`) across all 515 cells.
- **Protocol Evaluated:** **Protocol 1 (Inter-Annual: Fit Apr–Jun 2025 [91 days] $\to$ Test Apr–Jun 2026 [91 days])** was evaluated as the governing operational test, as it measures true out-of-year generalization across independent heatwave seasons. **Protocol 2 (Intra-Annual: Fit Apr–May 2026 [61 days] $\to$ Test June 2026 [30 days])** was evaluated as an intra-season sensitivity check.

### 5.2 Protocol 1 (Inter-Annual) 515 Punjab Cells Results:
- **Evaluated Cells:** 515
- **Cells where MAE Improved:** **335 / 515 (65.0%)**
- **Cells where MAE Got Worse:** **180 / 515 (35.0%)**
- **Size of Harm for Worse Cells:** Mean $= \mathbf{+0.321^\circ\text{C}}$, Median $= \mathbf{+0.172^\circ\text{C}}$, Max $= \mathbf{+1.262^\circ\text{C}}$
- **Overall Test MAE:** Raw $1.169^\circ\text{C} \to$ Corrected $0.967^\circ\text{C}$ ($-0.202^\circ\text{C}$, $-17.3\%$)
- **Overall Test RMSE:** Raw $1.362^\circ\text{C} \to$ Corrected $1.158^\circ\text{C}$ ($-0.205^\circ\text{C}$, $-15.0\%$)

### 5.3 Corridor 10 Grid Points Before & After Table (Protocol 1):

| Grid ID | Location / Rail Spine | Train Bias (2025) | Raw Test Bias (2026) | Corr Test Bias | Raw MAE | Corr MAE | $\Delta$ MAE | Status ($\le 0.3^\circ\text{C}$?) |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `G009` | G009_34.00N_71.25E | -0.55°C | +0.13°C | **+0.68°C** | 0.65°C | **0.85°C** | **+0.20°C** | OK (<=0.3°C) |
| `G068` | G068_33.50N_73.00E | -0.94°C | -1.42°C | **-0.48°C** | 1.49°C | **0.79°C** | **-0.69°C** | BETTER |
| `G172` | G172_32.50N_73.00E | -0.96°C | -1.18°C | **-0.22°C** | 1.26°C | **0.80°C** | **-0.46°C** | BETTER |
| `G203` | G203_32.25N_74.25E | -1.17°C | -1.53°C | **-0.36°C** | 1.61°C | **0.73°C** | **-0.88°C** | BETTER |
| `G253` | G253_31.75N_73.75E | -1.31°C | -1.29°C | **+0.02°C** | 1.40°C | **0.69°C** | **-0.71°C** | BETTER |
| `G304` | G304_31.25N_73.50E | -0.49°C | -1.43°C | **-0.94°C** | 1.48°C | **1.08°C** | **-0.40°C** | BETTER |
| `G353` | G353_30.75N_72.75E | +0.68°C | -0.82°C | **-1.50°C** | 0.91°C | **1.51°C** | **+0.60°C** | **FAIL (>0.3°C)** |
| `G398` | G398_30.25N_71.00E | +1.14°C | -0.09°C | **-1.23°C** | 0.84°C | **1.33°C** | **+0.49°C** | **FAIL (>0.3°C)** |
| `G430` | G430_30.00N_72.50E | +0.10°C | -0.68°C | **-0.78°C** | 0.98°C | **1.03°C** | **+0.05°C** | OK (<=0.3°C) |
| `G499` | G499_29.25N_70.25E | -0.51°C | -0.25°C | **+0.26°C** | 0.61°C | **0.59°C** | **-0.01°C** | BETTER |

### 5.4 Directive 3 Strict Decision Rule Evaluation
- **Condition 1:** Most cells improve MAE ($>50\%$ of 515)? $\to$ **PASS (65.0%)**
- **Condition 2:** No corridor point gets worse by more than $0.3^\circ\text{C}$? $\to$ **FAIL**
  - Point `G353` (Sahiwal) worsened by **$+0.60^\circ\text{C}$** ($0.91^\circ\text{C} \to 1.51^\circ\text{C}$)
  - Point `G398` (Multan) worsened by **$+0.49^\circ\text{C}$** ($0.84^\circ\text{C} \to 1.33^\circ\text{C}$)
- **DECISION: DO NOT APPLY CORRECTION (Applied to Nothing).**
  - Per Directive 3: *"Only apply the correction if most cells improve and no corridor point gets worse by more than 0.3 degC. Otherwise report the result and apply it to nothing. No cherry-picking cells."*
  - Because year-over-year meteorological shifts in southern Punjab (+0.7°C to +1.1°C warm bias in 2025 vs neutral/cool bias in 2026) cause static corrections to severely degrade key southern corridor segments, applying correction is mathematically unsound.
  - The live operational pipeline runs uncorrected (`APPLY_BIAS_CORRECTION = False`), preserving unmanipulated physics with full user disclosure.

### 5.5 Protocol 2 (Intra-Annual Sensitivity Check: Apr–May 2026 $\to$ June 2026):
- **Cells Improved:** 437 / 515 (84.9%) | Worse: 78 / 515 (15.1%, mean harm $+0.184^\circ\text{C}$)
- **MAE:** $1.209^\circ\text{C} \to 0.743^\circ\text{C}$ ($-38.5\%$)
- **Corridor Points:** 9 improved, 1 slightly degraded (`G398` at $+0.13^\circ\text{C}$, which passes the $0.3^\circ\text{C}$ limit).
- *Scientific Takeaway:* While intra-annual bias is coherent within a single year, inter-annual stability across independent heatwave seasons fails the strict safety criteria. Under Directive 3, the inter-annual failure governs.

---

## 6. Fallback Engine (272 Cells in Sindh & Balochistan) Summer Maximum Audit

Compares Open-Meteo's forecast daily maximum temperatures against the historical summer record archive (`air_max_c` from `cell_heat.csv`) across all 272 non-Punjab cells during the 2026 warm season:

- **Total Fallback Cells:** 272
- **Archive Summer Maximum (`air_max_c`):** Mean = **46.63^\circ\text{C}**, Max = **51.80^\circ\text{C}**
- **2026 Forecast Season Maximum:** Mean = **46.72^\circ\text{C}**, Max = **51.80^\circ\text{C}**
- **Mean Margin (Forecast $-$ Archive):** **+0.09^\circ\text{C}**
- **Cells Below Archive Maximum:** Only **7.4%** (20 / 272 cells).
- **Audit Conclusion:** Fallback cells exhibit negligible bias (+0.09°C margin on average; 92.6% matching or exceeding archive peaks). The cool bias identified in Punjab daily means does not afflict the fallback engine's daily maximums, confirming the decision to leave the fallback scoring logic unmodified.

---

## 7. Operational Live Run Verification (Fresh Fetch)

Execution log and output from the production `scripts/fetch_hybrid_forecast.py` script after deleting `live_forecast_cache.json`:

- **Generated Timestamp:** `2026-11-30T13:46:07Z`
- **Total Processed Cells:** 787
  - **Punjab Grid Z-Score Engine:** 515 cells (evaluated uncorrected per Directive 3 rule failure)
  - **National Fallback Engine:** 272 cells
- **Operational Status:** Exit Code `0` (Success)
- **Live Tier Distribution:**
  - **Strong Anomaly ($Z \ge 2.0$):** 0 cells (0.0%)
  - **Elevated Anomaly ($Z \ge 1.2$):** 0 cells (0.0%)
  - **Mild Anomaly ($Z \ge 0.5$):** 0 cells (0.0%)
  - **Near Normal ($Z < 0.5$ / Gate suppressed):** 787 cells (100.0%)
- **Performance:** Duration 78.39s | Peak Memory 210.2 MB (handled HTTP 429 rate limits with courteous backoff)
- **Artifacts Updated:** `forecast.json` (306.7 KB) and `web/public/data/forecast.json` (306.7 KB)
- **Metadata Documentation:** Records `bias_correction.applied = false`, `bias_correction.status = "evaluated_and_rejected"`, and full rationale documenting that `G353` (+0.60°C) and `G398` (+0.49°C) exceeded the 0.3°C corridor threshold.
