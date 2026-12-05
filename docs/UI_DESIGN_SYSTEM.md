# Pakistan-ThermoRail-Engine — UI Design System & Data Honesty Rules

## 1. Design Tokens (`:root` in `web/src/style.css`)

### Colour Tokens
- **Neutral UI Surfaces (cool-grey):**
  - `--bg-canvas`: `#f1f5f9`
  - `--bg-surface`: `#ffffff`
  - `--bg-subtle`: `#f8fafc`
  - `--bg-header`: `#0f172a`
  - `--border-strong`: `#cbd5e1`
  - `--border-subtle`: `#e2e8f0`
- **Text Ink (all WCAG AA >= 4.5:1 on light surfaces):**
  - `--ink-primary`: `#0f172a` (17.85:1 on white)
  - `--ink-secondary`: `#334155` (10.3:1 on white)
  - `--ink-muted`: `#475569` (7.58:1 on white)
- **Single Institutional Accent:**
  - `--accent-blue`: `#075985` (7.56:1 on white)
  - `--accent-blue-hover`: `#0c4a6e`
- **Sequential Warm Tier Ramp (monotonic luminance, every adjacent pair >= 1.52:1, every tier >= 3.02:1 vs basemap `#f3f5f8` and casing `#ffffff`):**
  - Near normal / Lower share: `#818fa1` (receding cool slate-blue, thin solid `1.2px–3.8px`; `3.02:1` vs basemap, `3.29:1` vs casing)
  - Slightly above normal / Next ~32%: `#9e6200` (warm amber-ochre + on-map dashed tick overlay; `4.58:1` vs basemap, `1.52:1` vs Near normal)
  - Above normal / Next ~15%: `#8c1e04` (deep rust-orange, medium-heavy width; `8.35:1` vs basemap, `1.82:1` vs Slightly above)
  - Well above normal / Highest ~5%: `#3d030a` (deepest maroon-crimson, heaviest width; `15.81:1` vs basemap, `1.89:1` vs Above normal)
  - Rail line casing: `#ffffff` (`+2.4px` underneath rail lines) over desaturated `#f3f5f8` basemap.

### Typography & Spacing
- **UI Sans:** System sans-serif stack with `font-variant-numeric: tabular-nums` on all figures.
- **Urdu RTL:** `Noto Nastaliq Urdu` loaded lazily **only** when Urdu mode is active (`font-display: swap`), `line-height: 1.9`, and CSS logical properties (`inset-inline-*`, `padding-inline`, `margin-inline`). Numeric units (`km`, `%`, `°C`, `σ`) are isolated with `dir="ltr"` / `unicode-bidi: isolate`.
- **Modular Type Scale:** `--text-xs: 12px`, `--text-sm: 14px`, `--text-base: 16px`, `--text-lg: 20px`, `--text-xl: 28px`.
- **Spacing Grid:** 4/8-point tokens (`--space-1: 4px` through `--space-6: 24px`).

---

## 2. Tier Naming Rules

Internal data keys (`strong_anomaly`, `elevated_anomaly`, `mild_anomaly`, `near_normal`, `extreme`, `high`, `elevated`, `moderate`) are **never renamed** in data files. Only user-visible labels are mapped:

- **Forecast Lens (default, 7-day daily mean vs. 1991–2020 ERA5 local normal):**
  - `near_normal` -> `Near normal`
  - `mild_anomaly` -> `Slightly above normal`
  - `elevated_anomaly` -> `Above normal`
  - `strong_anomaly` -> `Well above normal`
- **Modeled Rail Steel Temp (`T_rail`, Experimental — formula not sourced):**
  - Rendered on a **continuous colour ramp** (`25°C` to `70°C`) with **no named or numeric cut-off thresholds**.
  - Legend always states: `Colour scale only, not thresholds. Experimental — formula not sourced.`
- **Historical Exposure Lenses (`tier_rank`, `tier_air`, `tier_soil`):**
  - Labels are **computed dynamically at load time** from actual GeoJSON track-km shares (`computeHistoricalTierLabels`), e.g. `Highest 4.9%`, `Next 14.7%`, `Next 31.9%`, `Lower 48.5%` for `tier_rank`, so labels never drift if the GeoJSON is regenerated.

---

## 3. Wording & Data Honesty Rules (Non-Negotiable)

1. **No danger or safety vocabulary on relative statistics:** Never use `critical`, `extreme`, `severe`, `warning`, `safe`, `danger`, or `all clear` in user-visible UI text.
2. **No invented thresholds or unsourced references:** Every displayed number comes from a real data field. Unsourced references (`40°C` neutral temp, `50/58/65°C` CWR cut-offs) are removed from the UI.
3. **Explicit modeled provenance:** Every value in the Segment Detail panel displays `Value | Source · Period · Modeled / Mapped geometry`. `T_rail` is explicitly marked `modeled estimate` and `formula not sourced`.
4. **No unmeasured uptime or live claims:** Replace `LIVE SYNCED` and `Uptime 100%` with `Forecast snapshot`, `787 of 787 cells`, and `Updated {date} PKT ({age})`. Show calm `Forecast is out of date` banner when forecast age exceeds `36 hours`.
5. **Simulation isolation:** Renamed `DEMO HOT` -> `Simulate heatwave`. While active, a persistent `SIMULATION - not a forecast` strip is visible on both Map and Dashboard.
6. **Calm static degradation:** On static hosting (e.g. GitHub Pages) where `backend/server.py` is unreachable, Admin/Ops calmly displays `Operations console is only available when the local backend is running` with zero console errors.
7. **Preserved disclaimers:** Relative anomaly only (not a track-failure threshold); modeled rail-steel estimate (not an in-situ track thermometer); advisory prototype.

---

## 4. Accessibility & Responsive Standards
- WCAG AA contrast (`>= 4.5:1` normal text, `>= 3:1` non-text rail lines and swatches against basemap/casing).
- Visible `:focus-visible` outlines (`2px solid #075985`), `aria-labels`, `aria-live="polite"` filter/sort announcements, `Esc` key + focus return on all dialogs/panels, `prefers-reduced-motion` respected.
- Mobile (`<= 768px`): secondary topbar controls collapse into `Menu`, sidebar is collapsed by default so the map is visible on load, segment detail opens as a bottom sheet, and primary mobile touch targets are `>= 44px`.
- Operations Dashboard provides a sortable tabular non-map alternative with `Focus on map →` deep links.
