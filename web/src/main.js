import 'maplibre-gl/dist/maplibre-gl.css';
import { Map, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { TRANSLATIONS, applyDocumentDirection, getStoredLang, setStoredLang } from './i18n.js';
import { initOpsConsole, recordAuthorizedActivity } from './opsConsole.js';
import { initLiquidPillNav, setPillLabel } from './liquidNav.js';
import { initEditorialMotion, setRollButtonLabel } from './motion.js';
import {
  computeHistoricalTierLabels,
  formatForecastFreshness,
  getContinuousRailTempColor,
  getStoredDemo,
  getStoredMode,
  setStoredDemo,
  setStoredMode,
} from './sharedState.js';

setWorkerUrl(workerUrl);

let activeLang = getStoredLang();
let liquidNavCtrl = null;
let dynamicHistLabels = { en: {}, ur: {} };
function t(key) {
  return (TRANSLATIONS[activeLang] && TRANSLATIONS[activeLang][key]) || TRANSLATIONS.en[key] || key;
}
function tTier(tierKey, mode = activeProp) {
  const dyn = dynamicHistLabels[activeLang]?.[mode]?.[tierKey];
  if (dyn) return dyn;
  return (TRANSLATIONS[activeLang]?.tiers?.[tierKey]) || (TIER_META[tierKey]?.label) || tierKey;
}

// =============================================================================
// Operational Tiers & Color Schemes (Neutral to Warm Palette - NO GREEN)
// =============================================================================

const FORECAST_TIERS = ['strong_anomaly', 'elevated_anomaly', 'mild_anomaly', 'near_normal'];
const RAIL_STRESS_TIERS = ['critical_cwr_stress', 'high_cwr_stress', 'watch_cwr', 'normal_thermal'];
const HISTORICAL_TIERS = ['extreme', 'high', 'elevated', 'moderate'];

const CORRIDOR_BOUNDS = {
  all: [[61.0, 24.5], [75.5, 34.8]],
  ml1_south: [[66.8, 24.7], [69.2, 27.9]],
  ml1_central: [[68.6, 27.5], [71.9, 30.5]],
  ml1_punjab: [[71.2, 29.8], [74.6, 31.8]],
  ml1_north: [[71.3, 31.4], [74.6, 34.2]],
  quetta_sibi: [[66.5, 27.6], [69.2, 30.6]]
};

const TIER_META = {
  // Forecast Operational Tiers (1991-2020 ERA5 Z-Score, relative to local normal)
  // Monotonic luminance ramp: every adjacent pair >= 1.52:1; every tier >= 3.02:1 vs basemap #f3f5f8 & casing #ffffff
  strong_anomaly: {
    label: 'Well above normal',
    short: 'Well above normal',
    color: '#3d030a',
    cueClass: 'cue-heavy',
    code: 1
  },
  elevated_anomaly: {
    label: 'Above normal',
    short: 'Above normal',
    color: '#8c1e04',
    cueClass: 'cue-medium',
    code: 2
  },
  mild_anomaly: {
    label: 'Slightly above normal',
    short: 'Slightly above normal',
    color: '#9e6200',
    cueClass: 'cue-dashed',
    code: 3
  },
  near_normal: {
    label: 'Near normal',
    short: 'Near normal',
    color: '#818fa1',
    cueClass: 'cue-thin',
    code: 4
  },

  // Modeled Rail Steel Temp (T_rail) uses a continuous ramp (no unsourced cut-offs)
  critical_cwr_stress: {
    label: 'Modeled estimate',
    short: 'Modeled',
    color: '#3d030a',
    cueClass: 'cue-heavy',
    code: 1
  },
  high_cwr_stress: {
    label: 'Modeled estimate',
    short: 'Modeled',
    color: '#8c1e04',
    cueClass: 'cue-medium',
    code: 2
  },
  watch_cwr: {
    label: 'Modeled estimate',
    short: 'Modeled',
    color: '#9e6200',
    cueClass: 'cue-dashed',
    code: 3
  },
  normal_thermal: {
    label: 'Modeled estimate',
    short: 'Modeled',
    color: '#818fa1',
    cueClass: 'cue-thin',
    code: 4
  },

  // Historical Exposure Tiers (labels computed dynamically from track-km shares at load time)
  extreme: {
    label: 'Highest share',
    short: 'Highest share',
    color: '#3d030a',
    cueClass: 'cue-heavy',
    code: 1
  },
  high: {
    label: 'Next share',
    short: 'Next share',
    color: '#8c1e04',
    cueClass: 'cue-medium',
    code: 2
  },
  elevated: {
    label: 'Next share',
    short: 'Next share',
    color: '#9e6200',
    cueClass: 'cue-dashed',
    code: 3
  },
  moderate: {
    label: 'Lower share',
    short: 'Lower share',
    color: '#818fa1',
    cueClass: 'cue-thin',
    code: 4
  }
};

const TIER_COLORS = {
  strong_anomaly: '#3d030a',
  elevated_anomaly: '#8c1e04',
  mild_anomaly: '#9e6200',
  near_normal: '#818fa1',

  critical_cwr_stress: '#3d030a',
  high_cwr_stress: '#8c1e04',
  watch_cwr: '#9e6200',
  normal_thermal: '#818fa1',

  extreme: '#3d030a',
  high: '#8c1e04',
  elevated: '#9e6200',
  moderate: '#818fa1'
};

const MODE_NAMES = {
  forecast_tier: 'Forecast (7-Day vs 1991–2020 normal)',
  rail_stress_tier: 'Modeled Rail Steel Temp (T_rail)',
  tier_rank: 'Historical Exposure (Combined Rank)',
  tier_air: 'Historical Air (P95)',
  tier_soil: 'Historical Ground (P95)'
};

// Application state (synced with Dashboard via localStorage + URL query params)
let activeProp = getStoredMode();
let isDemoMode = getStoredDemo();
let rawGeojsonData = null;
let rawForecastData = null;
let dashboardRankLimit = 5;
let is3DFocusActive = false;
let preFocusCamera = null;
function announceLive(message) {
  const el = document.getElementById('a11y-live-region');
  if (!el) return;
  el.textContent = '';
  requestAnimationFrame(() => { el.textContent = message; });
}

function computeNetworkBounds(geojson) {
  let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;
  const scan = (coords) => {
    if (!Array.isArray(coords)) return;
    if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
      if (coords[0] < minLng) minLng = coords[0];
      if (coords[0] > maxLng) maxLng = coords[0];
      if (coords[1] < minLat) minLat = coords[1];
      if (coords[1] > maxLat) maxLat = coords[1];
    } else {
      for (const c of coords) scan(c);
    }
  };
  for (const f of geojson?.features || []) {
    if (f.geometry?.coordinates) scan(f.geometry.coordinates);
  }
  if (!Number.isFinite(minLng)) return CORRIDOR_BOUNDS.all;
  return [[minLng, minLat], [maxLng, maxLat]];
}

let networkBounds = CORRIDOR_BOUNDS.all;

/**
 * Computes midpoint [lng, lat] of a GeoJSON LineString / MultiLineString feature.
 */
function getFeatureMidpoint(feat) {
  if (!feat || !feat.geometry) return [69.34, 29.8];
  const { type, coordinates } = feat.geometry;
  if (type === 'LineString' && coordinates.length > 0) {
    const mid = coordinates[Math.floor(coordinates.length / 2)];
    return [Number(mid[0]), Number(mid[1])];
  }
  if (type === 'MultiLineString' && coordinates.length > 0 && coordinates[0].length > 0) {
    const seg = coordinates[0];
    const mid = seg[Math.floor(seg.length / 2)];
    return [Number(mid[0]), Number(mid[1])];
  }
  const p = feat.properties || {};
  return [Number(p.lon || p.cell_lon || 69.34), Number(p.lat || p.cell_lat || 29.8)];
}

/**
 * Builds a geodesic circular Polygon around [lng, lat] for 3D fill-extrusion highlighting.
 */
function buildCirclePolygon(lng, lat, radiusKm = 1.4, steps = 28) {
  const latRad = (lat * Math.PI) / 180;
  const degLat = radiusKm / 111.32;
  const degLon = radiusKm / (111.32 * Math.max(0.2, Math.cos(latRad)));
  const ring = [];
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * 2 * Math.PI;
    ring.push([lng + degLon * Math.cos(theta), lat + degLat * Math.sin(theta)]);
  }
  return { type: 'Polygon', coordinates: [ring] };
}

function get3DZoneHeightMeters(tier) {
  if (tier === 'strong_anomaly' || tier === 'critical_cwr_stress' || tier === 'extreme') return 1800;
  if (tier === 'elevated_anomaly' || tier === 'high_cwr_stress' || tier === 'high') return 1350;
  if (tier === 'mild_anomaly' || tier === 'watch_cwr' || tier === 'elevated') return 950;
  return 650;
}

function get3DZoneColor(tier) {
  if (tier === 'strong_anomaly' || tier === 'critical_cwr_stress' || tier === 'extreme') return '#ef4444';
  if (tier === 'elevated_anomaly' || tier === 'high_cwr_stress' || tier === 'high') return '#f97316';
  if (tier === 'mild_anomaly' || tier === 'watch_cwr' || tier === 'elevated') return '#eab308';
  return '#38bdf8';
}

const checkboxState = {
  strong_anomaly: true,
  elevated_anomaly: true,
  mild_anomaly: true,
  near_normal: true,

  critical_cwr_stress: true,
  high_cwr_stress: true,
  watch_cwr: true,
  normal_thermal: true,

  extreme: true,
  high: true,
  elevated: true,
  moderate: true
};

const totalsByMode = {
  forecast_tier: { strong_anomaly: 0, elevated_anomaly: 0, mild_anomaly: 0, near_normal: 0, total: 0 },
  rail_stress_tier: { critical_cwr_stress: 0, high_cwr_stress: 0, watch_cwr: 0, normal_thermal: 0, total: 0 },
  tier_rank: { extreme: 0, high: 0, elevated: 0, moderate: 0, total: 0 },
  tier_air: { extreme: 0, high: 0, elevated: 0, moderate: 0, total: 0 },
  tier_soil: { extreme: 0, high: 0, elevated: 0, moderate: 0, total: 0 }
};

/**
 * Escapes unsafe characters for HTML injection.
 */
function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Returns the active tier list for the current exposure mode.
 */
function getActiveTierList() {
  if (activeProp === 'forecast_tier') return FORECAST_TIERS;
  if (activeProp === 'rail_stress_tier') return RAIL_STRESS_TIERS;
  return HISTORICAL_TIERS;
}

/**
 * Computes the total km and tier distribution for each mode from the GeoJSON features.
 */
function computeTotals(geojson) {
  const allModes = ['forecast_tier', 'rail_stress_tier', 'tier_rank', 'tier_air', 'tier_soil'];
  for (const mode of allModes) {
    if (mode === 'forecast_tier') {
      totalsByMode[mode] = { strong_anomaly: 0, elevated_anomaly: 0, mild_anomaly: 0, near_normal: 0, total: 0 };
    } else if (mode === 'rail_stress_tier') {
      totalsByMode[mode] = { critical_cwr_stress: 0, high_cwr_stress: 0, watch_cwr: 0, normal_thermal: 0, total: 0 };
    } else {
      totalsByMode[mode] = { extreme: 0, high: 0, elevated: 0, moderate: 0, total: 0 };
    }
  }

  for (const feat of geojson.features) {
    const props = feat.properties;
    const km = Number(props.length_km) || 0;
    for (const mode of allModes) {
      const tier = props[mode];
      if (tier && totalsByMode[mode][tier] !== undefined) {
        totalsByMode[mode][tier] += km;
        totalsByMode[mode].total += km;
      }
    }
  }
}

/**
 * Renders the tier filter checkboxes with updated labels and color swatches.
 */
function renderFilterControls(onFilterChange) {
  const container = document.getElementById('tier-filter-list');
  const titleEl = document.getElementById('tier-section-title');
  if (!container) return;

  if (titleEl) {
    if (activeProp === 'rail_stress_tier') {
      titleEl.textContent = t('cwrTiers');
    } else if (activeProp === 'forecast_tier') {
      titleEl.textContent = t('anomalyTiers');
    } else {
      titleEl.textContent = t('histTiers');
    }
  }

  const subEl = document.querySelector('.section-subtitle');
  if (subEl) {
    subEl.style.display = activeProp === 'rail_stress_tier' ? 'none' : '';
  }
  const mapGateNote = document.getElementById('map-seasonal-gate-note');
  if (mapGateNote) {
    mapGateNote.style.display = activeProp === 'forecast_tier' ? 'block' : 'none';
  }

  container.innerHTML = '';

  if (activeProp === 'rail_stress_tier') {
    let minT = Infinity;
    let maxT = -Infinity;
    if (rawGeojsonData && Array.isArray(rawGeojsonData.features)) {
      for (const feat of rawGeojsonData.features) {
        const v = feat.properties?.peak_rail_temp_c;
        if (v != null && Number.isFinite(Number(v))) {
          const n = Number(v);
          if (n < minT) minT = n;
          if (n > maxT) maxT = n;
        }
      }
    }
    const rangeStr = Number.isFinite(minT) && Number.isFinite(maxT)
      ? `Current network range: ${minT.toFixed(1)}°C – ${maxT.toFixed(1)}°C`
      : 'Continuous modeled steel temperature scale';
    container.innerHTML = `
      <div class="continuous-legend-box">
        <div class="continuous-ramp-bar"></div>
        <div class="continuous-ramp-ticks" dir="ltr">
          <span>25°C</span><span>40°C</span><span>55°C</span><span>70°C</span>
        </div>
        <div class="continuous-ramp-range" dir="ltr">${escapeHtml(rangeStr)}</div>
        <div class="continuous-ramp-note"><strong>${escapeHtml(t('railTempScaleNote'))}</strong> ${escapeHtml(t('railTempExpTag'))}.</div>
      </div>
    `;
    return;
  }

  const currentTiers = getActiveTierList();

  for (const tier of currentTiers) {
    const meta = TIER_META[tier] || { label: tier, color: '#475569', cueClass: 'cue-thin' };
    const km = totalsByMode[activeProp][tier] || 0;
    const totalKm = totalsByMode[activeProp].total || 1;
    const pct = ((km / totalKm) * 100).toFixed(1);

    const item = document.createElement('label');
    item.className = 'filter-item';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = checkboxState[tier];
    checkbox.dataset.tier = tier;

    checkbox.addEventListener('change', (e) => {
      checkboxState[tier] = e.target.checked;
      onFilterChange();
      announceLive(`${tTier(tier, activeProp)}: ${e.target.checked ? 'shown' : 'hidden'}`);
    });

    const swatch = document.createElement('span');
    swatch.className = `line-cue-swatch ${meta.cueClass || 'cue-thin'}`;
    swatch.style.setProperty('--cue-color', meta.color);
    swatch.setAttribute('aria-hidden', 'true');

    const label = document.createElement('span');
    label.className = 'filter-label';
    label.textContent = tTier(tier, activeProp);

    const count = document.createElement('span');
    count.className = 'filter-count ltr-num';
    count.setAttribute('dir', 'ltr');
    count.textContent = `${km.toFixed(1)} km (${pct}%)`;

    item.appendChild(checkbox);
    item.appendChild(swatch);
    item.appendChild(label);
    item.appendChild(count);
    container.appendChild(item);
  }
}

/**
 * Renders the Network Summary table showing km and share percentage per tier.
 */
function renderSummary() {
  const container = document.getElementById('tier-summary');
  const labelEl = document.getElementById('active-mode-label');
  if (!container) return;

  if (labelEl) {
    labelEl.textContent = MODE_NAMES[activeProp] || activeProp;
  }

  if (activeProp === 'rail_stress_tier') {
    const vals = [];
    let totalKm = 0;
    if (rawGeojsonData && Array.isArray(rawGeojsonData.features)) {
      for (const feat of rawGeojsonData.features) {
        totalKm += Number(feat.properties?.length_km) || 0;
        const v = feat.properties?.peak_rail_temp_c;
        if (v != null && Number.isFinite(Number(v))) vals.push(Number(v));
      }
    }
    vals.sort((a, b) => a - b);
    const minT = vals.length ? `${vals[0].toFixed(1)}°C` : '—';
    const medT = vals.length ? `${vals[Math.floor(vals.length / 2)].toFixed(1)}°C` : '—';
    const maxT = vals.length ? `${vals[vals.length - 1].toFixed(1)}°C` : '—';
    container.innerHTML = `
      <table class="summary-table">
        <thead>
          <tr>
            <th>Modeled T<sub>rail</sub> Statistic</th>
            <th class="col-num">Value</th>
          </tr>
        </thead>
        <tbody>
          <tr><td>Min estimate</td><td class="col-num">${minT}</td></tr>
          <tr><td>Median estimate</td><td class="col-num">${medT}</td></tr>
          <tr><td>Max estimate</td><td class="col-num">${maxT}</td></tr>
        </tbody>
        <tfoot>
          <tr>
            <th>Total Track</th>
            <th class="col-num">${totalKm.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km</th>
          </tr>
        </tfoot>
      </table>
    `;
    return;
  }

  const currentTiers = getActiveTierList();
  const totals = totalsByMode[activeProp];
  const totalKm = totals.total || 0;

  let rowsHtml = '';
  for (const tier of currentTiers) {
    const meta = TIER_META[tier] || { label: tier, color: '#64748b' };
    const km = totals[tier] || 0;
    const pct = totalKm > 0 ? ((km / totalKm) * 100).toFixed(1) : '0.0';

    rowsHtml += `
      <tr>
        <td>
          <span class="color-swatch" style="background-color: ${meta.color}; display: inline-block; vertical-align: middle; margin-right: 6px;"></span>
          ${escapeHtml(tTier(tier, activeProp))}
        </td>
        <td class="col-num">${km.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km</td>
        <td class="col-num">${pct}%</td>
      </tr>
    `;
  }

  container.innerHTML = `
    <table class="summary-table">
      <thead>
        <tr>
          <th>Relative Band</th>
          <th class="col-num">Length</th>
          <th class="col-num">Share</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
      <tfoot>
        <tr>
          <th>Total</th>
          <th class="col-num">${totalKm.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km</th>
          <th class="col-num">100.0%</th>
        </tr>
      </tfoot>
    </table>
  `;
}

/**
 * Injects synthetic hot spell data into the GeoJSON features (?demo=hot).
 */
function applySyntheticHotSpell(geojson) {
  // Deterministic seed pattern based on piece index, showcasing both Z-score and T_rail CWR regimes
  geojson.features.forEach((feat, idx) => {
    const p = feat.properties;
    const mod = idx % 100;
    if (mod < 15) {
      p.forecast_tier = 'strong_anomaly';
      p.forecast_z = 3.25;
      p.forecast_margin = 1.4;
      p.forecast_mean_c = 41.3;
      p.forecast_max_c = 47.4;
      p.peak_day = '2026-06-25';
      p.peak_rail_temp_c = 66.8;
      p.rail_temp_uplift_c = 19.4;
      p.rail_delta_from_neutral_c = 26.8;
      p.peak_rail_day = '2026-06-25';
      p.rail_stress_tier = 'critical_cwr_stress';
    } else if (mod < 45) {
      p.forecast_tier = 'elevated_anomaly';
      p.forecast_z = 1.78;
      p.forecast_margin = -0.8;
      p.forecast_mean_c = 38.7;
      p.forecast_max_c = 44.5;
      p.peak_day = '2026-06-26';
      p.peak_rail_temp_c = 61.2;
      p.rail_temp_uplift_c = 16.7;
      p.rail_delta_from_neutral_c = 21.2;
      p.peak_rail_day = '2026-06-26';
      p.rail_stress_tier = 'high_cwr_stress';
    } else if (mod < 85) {
      p.forecast_tier = 'mild_anomaly';
      p.forecast_z = 0.88;
      p.forecast_margin = -3.2;
      p.forecast_mean_c = 36.0;
      p.forecast_max_c = 41.2;
      p.peak_day = '2026-06-27';
      p.peak_rail_temp_c = 54.6;
      p.rail_temp_uplift_c = 13.4;
      p.rail_delta_from_neutral_c = 14.6;
      p.peak_rail_day = '2026-06-27';
      p.rail_stress_tier = 'watch_cwr';
    } else {
      p.forecast_tier = 'near_normal';
      p.forecast_z = 0.21;
      p.forecast_margin = -7.5;
      p.forecast_mean_c = 31.5;
      p.forecast_max_c = 36.5;
      p.peak_day = '2026-06-28';
      p.peak_rail_temp_c = 46.8;
      p.rail_temp_uplift_c = 10.3;
      p.rail_delta_from_neutral_c = 6.8;
      p.peak_rail_day = '2026-06-28';
      p.rail_stress_tier = 'normal_thermal';
    }
  });
}

/**
 * Restores real forecast values from forecast.json into GeoJSON features.
 */
function restoreRealForecast(geojson, forecastData) {
  const cellsMap = forecastData.cells || {};
  geojson.features.forEach(feat => {
    const p = feat.properties;
    const cid = p.cell_id;
    const fc = cellsMap[cid];
    if (fc) {
      p.forecast_tier = fc.tier;
      p.forecast_engine = fc.engine;
      p.forecast_z = fc.z;
      p.forecast_margin = fc.margin;
      p.forecast_mean_c = fc.forecast_mean_c;
      p.forecast_max_c = fc.forecast_max_c;
      p.peak_day = fc.peak_day;
      p.grid_point_id = fc.grid_point_id;
      p.dist_to_grid_point_km = fc.dist_to_grid_point_km;
      p.gate_passed = fc.gate_passed;
      p.peak_rail_temp_c = fc.peak_rail_temp_c ?? null;
      p.rail_temp_uplift_c = fc.rail_temp_uplift_c ?? null;
      p.rail_delta_from_neutral_c = fc.rail_delta_from_neutral_c ?? null;
      p.peak_rail_day = fc.peak_rail_day ?? fc.peak_day ?? null;
      p.rail_stress_tier = fc.rail_stress_tier || 'normal_thermal';
    } else {
      p.forecast_tier = 'near_normal';
      p.forecast_engine = 'fallback';
      p.forecast_z = null;
      p.forecast_margin = null;
      p.forecast_mean_c = 24.0;
      p.forecast_max_c = 30.0;
      p.peak_day = null;
      p.grid_point_id = null;
      p.dist_to_grid_point_km = null;
      p.gate_passed = false;
      p.peak_rail_temp_c = null;
      p.rail_temp_uplift_c = null;
      p.rail_delta_from_neutral_c = null;
      p.peak_rail_day = null;
      p.rail_stress_tier = 'normal_thermal';
    }
  });
}

const BASEMAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const BROKEN_SHIELD_LAYERS = new Set([
  'highway-shield-non-us',
  'highway-shield-us-interstate',
  'road_shield_us',
]);
const BASEMAP_LABEL_LAYER_IDS = [
  'label_country_1',
  'label_country_2',
  'label_country_3',
  'label_state',
  'label_city_capital',
  'label_city',
  'label_town',
  'label_village',
  'label_other',
  'water_name_point_label',
  'water_name_line_label',
  'waterway_line_label',
  'airport',
  'highway-name-major',
  'highway-name-minor',
  'highway-name-path',
];

function getBasemapTextField(lang) {
  if (lang === 'ur') {
    return ['coalesce', ['get', 'name:ur'], ['get', 'name:nonlatin'], ['get', 'name']];
  }
  return ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']];
}

function applyBasemapLanguage(mapInstance, lang) {
  if (!mapInstance || !mapInstance.isStyleLoaded()) return;
  const expr = getBasemapTextField(lang);
  for (const id of BASEMAP_LABEL_LAYER_IDS) {
    if (mapInstance.getLayer(id)) {
      mapInstance.setLayoutProperty(id, 'text-field', expr);
    }
  }
}

/**
 * Fetches OpenFreeMap Positron style JSON, removes broken highway-shield layers,
 * desaturates basemap surfaces, enforces single-script labels per active language,
 * and raises minzoom on towns/villages/states so national zoom shows city-level labels only.
 */
async function loadSanitizedBasemapStyle(lang = 'en') {
  try {
    const resp = await fetch(BASEMAP_STYLE_URL);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const styleJson = await resp.json();
    const textFieldExpr = getBasemapTextField(lang);
    const labelSet = new Set(BASEMAP_LABEL_LAYER_IDS);

    if (Array.isArray(styleJson.layers)) {
      styleJson.layers = styleJson.layers
        .filter((layer) => !BROKEN_SHIELD_LAYERS.has(layer.id))
        .map((layer) => {
          const next = { ...layer };
          // Desaturate land/water/park backgrounds for crisp rail corridor contrast
          if (next.id === 'background' && next.paint) {
            next.paint = { ...next.paint, 'background-color': '#f3f5f8' };
          } else if (next.id === 'water' && next.paint) {
            next.paint = { ...next.paint, 'fill-color': '#dfe7ef' };
          } else if ((next.id === 'park' || next.id === 'landcover_wood' || next.id === 'landcover_grass') && next.paint) {
            next.paint = { ...next.paint, 'fill-color': '#eceff3', 'fill-opacity': 0.55 };
          }

          // Enforce single script per language mode + city-only labels at national zoom
          if (labelSet.has(next.id)) {
            next.layout = { ...(next.layout || {}), 'text-field': textFieldExpr };
            next.paint = {
              ...(next.paint || {}),
              'text-color': next.id.startsWith('label_country') ? '#334155' : '#475569',
              'text-halo-color': '#f8fafc',
              'text-halo-width': 1.5,
            };
            if (next.id === 'label_town') next.minzoom = 9;
            else if (next.id === 'label_village' || next.id === 'label_other') next.minzoom = 10;
            else if (next.id === 'label_state') next.minzoom = 7.5;
            else if (next.id === 'water_name_point_label' || next.id === 'water_name_line_label') next.minzoom = 8;
          }
          return next;
        });
    }
    return styleJson;
  } catch {
    return BASEMAP_STYLE_URL;
  }
}

/**
 * Initializes the MapLibre map and binds event handlers.
 */
async function initApp() {
  // Retry button for data-fetch error state
  document.getElementById('data-retry-btn')?.addEventListener('click', () => window.location.reload());

  let focusedFeature = null;

  // 1. Start fetches immediately in parallel (trimmed public GeoJSON + no-store forecast.json)
  const geojsonPromise = fetch(import.meta.env.BASE_URL + 'data/pk_rail_heat_v2_public.geojson').then(r => {
    if (!r.ok) throw new Error(`HTTP ${r.status} fetching GeoJSON: ${r.statusText}`);
    return r.json();
  });

  const forecastPromise = fetch(import.meta.env.BASE_URL + 'data/forecast.json', { cache: 'no-store' }).then(r => {
    if (!r.ok) throw new Error(`HTTP ${r.status} fetching Forecast: ${r.statusText}`);
    return r.json();
  });

  // Check URL query for ?demo=hot or ?mode=... or ?focus_cell=...
  const urlParams = new URLSearchParams(window.location.search);
  const focusCellParam = urlParams.get('focus_cell');
  if (urlParams.get('demo') === 'hot' || urlParams.get('demo') === '1') {
    isDemoMode = true;
    setStoredDemo(true);
  } else if (urlParams.get('demo') === '0') {
    isDemoMode = false;
    setStoredDemo(false);
  }
  setStoredMode(activeProp);

  // Sync active toggle button state with restored activeProp
  document.querySelectorAll('.toggle-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.prop === activeProp);
  });

  // OpenFreeMap Positron vector basemap (sanitized, desaturated, single-script labels)
  const basemapStyle = await loadSanitizedBasemapStyle(activeLang);
  const map = new Map({
    container: 'map',
    style: basemapStyle,
    center: [69.34, 29.8],
    zoom: 5.4
  });

  window.map = map;
  map.addControl(new NavigationControl({ showCompass: true }), 'top-right');

  // Register map.on('load') synchronously
  map.on('load', async () => {
    try {
      const [geojsonData, forecastData] = await Promise.all([geojsonPromise, forecastPromise]);
      rawGeojsonData = geojsonData;
      rawForecastData = forecastData;
      dynamicHistLabels = computeHistoricalTierLabels(geojsonData);
      networkBounds = computeNetworkBounds(geojsonData);

      // Hide loading skeleton once data is ready
      const skeletonEl = document.getElementById('loading-skeleton');
      if (skeletonEl) skeletonEl.style.display = 'none';

      // 2. Client-side memory join: join forecast.json by cell_id
      restoreRealForecast(geojsonData, forecastData);

      // Handle Simulation mode if active
      if (isDemoMode) {
        applySyntheticHotSpell(geojsonData);
        document.body.classList.add('sim-active');
        const demoBadge = document.getElementById('demo-badge');
        const demoBtn = document.getElementById('demo-toggle-btn');
        if (demoBadge) {
          demoBadge.textContent = t('simBannerText');
          demoBadge.style.display = 'flex';
        }
        if (demoBtn) {
          demoBtn.classList.add('active');
          setPillLabel(demoBtn, t('exitDemo'));
        }
      }

      // Build Map from osm_id to { km: sum of length_km, count: number of pieces }
      const waysMap = new globalThis.Map();
      for (const feat of geojsonData.features) {
        const p = feat.properties;
        const oid = p.osm_id;
        const km = Number(p.length_km) || 0;
        const existing = waysMap.get(oid);
        if (existing) {
          existing.km += km;
          existing.count += 1;
        } else {
          waysMap.set(oid, { km, count: 1 });
        }
      }

      // Compute summary totals from the joined object
      computeTotals(geojsonData);

      // 3. Check Staleness & Render Forecast Timestamp (reused on initial load and Sync Now)
      const timeEl = document.getElementById('forecast-time-line');
      const staleBanner = document.getElementById('staleness-banner');
      function updateForecastTimestampAndStaleness(rawTimestamp) {
        const parsed = formatForecastFreshness(rawTimestamp, activeLang);
        if (!parsed) return;
        if (timeEl) {
          timeEl.textContent = parsed.label;
        }
        const heroTimeEl = document.getElementById('hero-freshness-time');
        if (heroTimeEl) {
          heroTimeEl.textContent = parsed.label;
          heroTimeEl.title = `Raw UTC timestamp: ${rawTimestamp}`;
        }
        if (staleBanner) {
          if (parsed.hoursOld > 36) {
            staleBanner.textContent = `${t('staleBannerPrefix')} (${parsed.ageStr}).`;
            staleBanner.style.display = 'block';
          } else {
            staleBanner.textContent = '';
            staleBanner.style.display = 'none';
          }
        }
      }
      updateForecastTimestampAndStaleness(forecastData.metadata?.generated_at);

      // 4. Check Near-Normal / Continuous Modeled State
      function updateAllClearBanner() {
        const allClearBanner = document.getElementById('all-clear-banner');
        if (!allClearBanner) return;

        if (activeProp === 'forecast_tier') {
          const nonNormalKm = (totalsByMode.forecast_tier.strong_anomaly || 0) +
            (totalsByMode.forecast_tier.elevated_anomaly || 0) +
            (totalsByMode.forecast_tier.mild_anomaly || 0);

          if (nonNormalKm === 0) {
            allClearBanner.innerHTML = `<strong>No cells are above local normal for the next 7 days.</strong><br>Relative anomaly only — not a track-condition clearance or failure threshold.`;
            allClearBanner.style.display = 'block';
          } else {
            allClearBanner.style.display = 'none';
          }
        } else if (activeProp === 'rail_stress_tier') {
          let minT = Infinity;
          let maxT = -Infinity;
          if (rawGeojsonData && Array.isArray(rawGeojsonData.features)) {
            for (const f of rawGeojsonData.features) {
              const v = f.properties?.peak_rail_temp_c;
              if (v != null && Number.isFinite(Number(v))) {
                const n = Number(v);
                if (n < minT) minT = n;
                if (n > maxT) maxT = n;
              }
            }
          }
          const rangeText = Number.isFinite(minT) && Number.isFinite(maxT)
            ? `${minT.toFixed(1)}°C to ${maxT.toFixed(1)}°C`
            : 'available cells';
          allClearBanner.innerHTML = `<strong>Modeled peak rail steel estimates range from ${rangeText}.</strong><br>Continuous modeled estimate (formula not sourced); not an in-situ track thermometer.`;
          allClearBanner.style.display = 'block';
        } else {
          allClearBanner.style.display = 'none';
        }
      }

      function updateCoverageStatusLine() {
        const statusEl = document.getElementById('status-line');
        if (!statusEl || !rawForecastData) return;
        const totalCells = rawForecastData.metadata?.total_cells || Object.keys(rawForecastData.cells || {}).length || 787;
        const fallbackCount = rawForecastData.metadata?.engine_counts?.fallback ?? 0;
        const covered = totalCells - fallbackCount;
        statusEl.textContent = activeLang === 'ur'
          ? `${totalCells} میں سے ${covered} سیلز`
          : `${covered} of ${totalCells} cells`;
      }
      updateCoverageStatusLine();

      // 5. Layer Filter Updates
      function updateLayerFilter() {
        let filterExp = null;
        if (activeProp !== 'rail_stress_tier') {
          const currentTiers = getActiveTierList();
          const activeTiers = currentTiers.filter(tier => checkboxState[tier]);

          if (activeTiers.length === 0) {
            filterExp = ['==', ['literal', 1], 2];
          } else if (activeTiers.length === currentTiers.length) {
            filterExp = null;
          } else {
            filterExp = ['in', ['get', activeProp], ['literal', activeTiers]];
          }
        }

        if (map.getLayer('rail-lines-casing')) {
          map.setFilter('rail-lines-casing', filterExp);
        }
        if (map.getLayer('rail-lines-solid')) {
          map.setFilter('rail-lines-solid', filterExp);
        }
        if (map.getLayer('rail-lines-dashed')) {
          map.setFilter('rail-lines-dashed', filterExp);
        }
        if (map.getLayer('rail-lines-mild-dash')) {
          if (activeProp === 'rail_stress_tier') {
            map.setFilter('rail-lines-mild-dash', ['==', ['literal', 1], 2]);
          } else {
            const mildKey = activeProp === 'forecast_tier' ? 'mild_anomaly' : 'elevated';
            map.setFilter(
              'rail-lines-mild-dash',
              checkboxState[mildKey] ? ['==', ['get', activeProp], mildKey] : ['==', ['literal', 1], 2]
            );
          }
        }
      }

      // 6. Layer Color & Tier-Width Updates (Continuous ramp for modeled T_rail; colour + width hierarchy for forecast/historical)
      function buildTierColorExpression(propName) {
        if (propName === 'rail_stress_tier') {
          return [
            'case',
            ['has', 'peak_rail_temp_c'],
            [
              'interpolate',
              ['linear'],
              ['coalesce', ['to-number', ['get', 'peak_rail_temp_c']], 25],
              25, '#475569',
              40, '#d97706',
              55, '#c2410c',
              70, '#991b1b'
            ],
            '#475569'
          ];
        }
        return [
          'match',
          ['get', propName],
          'strong_anomaly', TIER_COLORS.strong_anomaly,
          'elevated_anomaly', TIER_COLORS.elevated_anomaly,
          'mild_anomaly', TIER_COLORS.mild_anomaly,
          'near_normal', TIER_COLORS.near_normal,

          'extreme', TIER_COLORS.extreme,
          'high', TIER_COLORS.high,
          'elevated', TIER_COLORS.elevated,
          'moderate', TIER_COLORS.moderate,
          '#475569'
        ];
      }

      function buildTierWidthExpression(propName, casingOffset = 0) {
        if (propName === 'rail_stress_tier') {
          return [
            'interpolate', ['linear'], ['zoom'],
            4, 1.8 + casingOffset,
            8, 3.2 + casingOffset,
            12, 5.4 + casingOffset
          ];
        }
        // Near normal / lower tier stays thinner so normal lines recede behind anomalies
        const tierBoost = [
          'match', ['get', propName],
          'strong_anomaly', 2.2,
          'extreme', 2.2,
          'elevated_anomaly', 1.3,
          'high', 1.3,
          'mild_anomaly', 0.7,
          'elevated', 0.7,
          0
        ];
        return [
          'interpolate', ['linear'], ['zoom'],
          4, ['+', 1.2 + casingOffset, tierBoost],
          8, ['+', 2.3 + casingOffset, tierBoost],
          12, ['+', 3.8 + casingOffset, tierBoost]
        ];
      }

      function updateLayerColor() {
        const colorExp = buildTierColorExpression(activeProp);
        const widthExp = buildTierWidthExpression(activeProp, 0);
        const casingWidthExp = buildTierWidthExpression(activeProp, 2.4);

        if (map.getLayer('rail-lines-casing')) {
          map.setPaintProperty('rail-lines-casing', 'line-width', casingWidthExp);
        }
        if (map.getLayer('rail-lines-solid')) {
          map.setPaintProperty('rail-lines-solid', 'line-color', colorExp);
          map.setPaintProperty('rail-lines-solid', 'line-width', widthExp);
        }
        if (map.getLayer('rail-lines-dashed')) {
          map.setPaintProperty('rail-lines-dashed', 'line-color', colorExp);
          map.setPaintProperty('rail-lines-dashed', 'line-width', widthExp);
        }
      }

      // Fit map to exact rail network bounds accounting for sidebar (desktop) or controls/top bars (mobile)
      function getResponsiveBoundsPadding() {
        const isNarrow = window.innerWidth <= 768;
        if (isNarrow) {
          return { top: 68, bottom: 42, left: 20, right: 20 };
        }
        const sidebarOpen = sidebarEl && !sidebarEl.classList.contains('collapsed');
        const isRtl = document.documentElement.dir === 'rtl';
        if (sidebarOpen) {
          return {
            top: 32,
            bottom: 32,
            left: isRtl ? 32 : 332,
            right: isRtl ? 332 : 32,
          };
        }
        return { top: 32, bottom: 32, left: 32, right: 32 };
      }

      function fitNetworkBounds(bounds = networkBounds, duration = 0) {
        map.fitBounds(bounds, {
          padding: getResponsiveBoundsPadding(),
          pitch: 0,
          bearing: 0,
          duration,
        });
      }

      // Sidebar Collapse / Expand Controls (collapsed by default on mobile <= 768px so map is visible on load)
      const sidebarEl = document.getElementById('sidebar');
      const collapseBtn = document.getElementById('sidebar-collapse-btn');
      const expandBtn = document.getElementById('sidebar-expand-btn');
      if (sidebarEl && collapseBtn && expandBtn) {
        if (window.innerWidth <= 768) {
          sidebarEl.classList.add('collapsed');
          expandBtn.style.display = 'inline-flex';
        }
        collapseBtn.addEventListener('click', () => {
          sidebarEl.classList.add('collapsed');
          expandBtn.style.display = 'inline-flex';
          expandBtn.focus();
          if (!is3DFocusActive && window.innerWidth > 768) fitNetworkBounds(networkBounds, 350);
        });
        expandBtn.addEventListener('click', () => {
          sidebarEl.classList.remove('collapsed');
          expandBtn.style.display = 'none';
          collapseBtn.focus();
          if (!is3DFocusActive && window.innerWidth > 768) fitNetworkBounds(networkBounds, 350);
        });
      }

      let resizeTimer = null;
      window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
          if (!is3DFocusActive) fitNetworkBounds(networkBounds, 0);
        }, 160);
      });

      // Mobile Topbar Secondary Controls Menu
      const mobileMenuBtn = document.getElementById('mobile-menu-btn');
      const topbarControls = document.getElementById('topbar-controls');
      if (mobileMenuBtn && topbarControls) {
        mobileMenuBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const isOpen = topbarControls.classList.toggle('open');
          mobileMenuBtn.setAttribute('aria-expanded', String(isOpen));
        });
        document.addEventListener('click', (e) => {
          if (topbarControls.classList.contains('open') && !topbarControls.contains(e.target) && e.target !== mobileMenuBtn) {
            topbarControls.classList.remove('open');
            mobileMenuBtn.setAttribute('aria-expanded', 'false');
          }
        });
        document.addEventListener('keydown', (e) => {
          if (e.key === 'Escape' && topbarControls.classList.contains('open')) {
            topbarControls.classList.remove('open');
            mobileMenuBtn.setAttribute('aria-expanded', 'false');
            mobileMenuBtn.focus();
          }
        });
      }

      // About the Method Dialog (with Esc key + focus return)
      const aboutBtn = document.getElementById('about-method-btn');
      const aboutModal = document.getElementById('about-method-modal');
      const aboutCloseBtn = document.getElementById('about-method-close-btn');
      if (aboutBtn && aboutModal) {
        const closeAboutModal = () => {
          if (aboutModal.style.display === 'none') return;
          aboutModal.style.display = 'none';
          aboutBtn.focus();
        };
        aboutBtn.addEventListener('click', () => {
          aboutModal.style.display = 'flex';
          aboutCloseBtn?.focus();
        });
        aboutCloseBtn?.addEventListener('click', closeAboutModal);
        aboutModal.addEventListener('click', (e) => {
          if (e.target === aboutModal) closeAboutModal();
        });
        document.addEventListener('keydown', (e) => {
          if (e.key === 'Escape' && aboutModal.style.display !== 'none') {
            closeAboutModal();
          }
        });
      }

      // Corridor Quick-Jump Selector
      const corridorSelect = document.getElementById('corridor-jump');
      if (corridorSelect) {
        corridorSelect.addEventListener('change', (e) => {
          const bounds = e.target.value === 'all' ? networkBounds : CORRIDOR_BOUNDS[e.target.value];
          if (!bounds) return;
          if (is3DFocusActive) {
            closeSegmentDetailPanel();
            clear3DZoneExtrusion();
            preFocusCamera = null;
          }
          fitNetworkBounds(bounds, 850);
        });
      }

      // Render controls and summary
      renderFilterControls(updateLayerFilter);
      renderSummary();
      updateAllClearBanner();

      // 7. Toggle Group Event Listeners
      const toggleButtons = document.querySelectorAll('.toggle-btn');
      toggleButtons.forEach(btn => {
        btn.addEventListener('click', () => {
          const newProp = btn.dataset.prop;
          if (newProp === activeProp) return;

          toggleButtons.forEach(b => b.classList.remove('active'));
          btn.classList.add('active');

          activeProp = newProp;
          setStoredMode(activeProp);

          updateLayerColor();
          updateLayerFilter();
          renderFilterControls(updateLayerFilter);
          renderSummary();
          updateAllClearBanner();
          renderDashboard();
          announceLive(`Switched map lens to ${MODE_NAMES[activeProp] || activeProp}`);
          recordAuthorizedActivity('MODE_SWITCH', activeProp, `Switched operational mode to ${activeProp}`);
          if (is3DFocusActive && focusedFeature) {
            update3DZoneExtrusion(focusedFeature);
            openSegmentPopup(focusedFeature);
          }
        });
      });

      // 8. Demo Toggle Event Listener
      const demoBtn = document.getElementById('demo-toggle-btn');
      const demoBadge = document.getElementById('demo-badge');
      if (demoBtn) {
        demoBtn.addEventListener('click', () => {
          isDemoMode = !isDemoMode;
          setStoredDemo(isDemoMode);
          if (isDemoMode) {
            applySyntheticHotSpell(geojsonData);
            document.body.classList.add('sim-active');
            if (demoBadge) {
              demoBadge.textContent = t('simBannerText');
              demoBadge.style.display = 'flex';
            }
            demoBtn.classList.add('active');
            setPillLabel(demoBtn, t('exitDemo'));
          } else {
            restoreRealForecast(geojsonData, rawForecastData);
            document.body.classList.remove('sim-active');
            if (demoBadge) demoBadge.style.display = 'none';
            demoBtn.classList.remove('active');
            setPillLabel(demoBtn, t('demoHot'));
          }
          if (liquidNavCtrl) liquidNavCtrl.sync(false);

          // Update map source
          const src = map.getSource('rail-source');
          if (src) src.setData(geojsonData);

          computeTotals(geojsonData);
          renderFilterControls(updateLayerFilter);
          renderSummary();
          updateLayerFilter();
          updateLayerColor();
          updateAllClearBanner();
          renderDashboard();
          recordAuthorizedActivity('DEMO_HOT_TOGGLE', isDemoMode ? 'DEMO_ON' : 'DEMO_OFF', `active_mode=${activeProp}`);
          if (is3DFocusActive && focusedFeature) {
            update3DZoneExtrusion(focusedFeature);
          }
        });
      }

      // 9. Add Map Sources & Layers (including 3D Zone Extrusion)
      map.addSource('rail-source', {
        type: 'geojson',
        data: geojsonData
      });

      map.addSource('focus-zone-3d-source', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] }
      });

      // 3D Extruded Zone Volume around focused rail segment/cell
      map.addLayer({
        id: 'focus-zone-3d-extrusion',
        type: 'fill-extrusion',
        source: 'focus-zone-3d-source',
        paint: {
          'fill-extrusion-color': ['get', 'color'],
          'fill-extrusion-height': ['get', 'height'],
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': 0.34
        }
      });

      // Crisp ground outline ring for the 3D focused zone
      map.addLayer({
        id: 'focus-zone-3d-outline',
        type: 'line',
        source: 'focus-zone-3d-source',
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 2.2,
          'line-opacity': 0.92
        }
      });

      // Thin light casing underneath rail lines for crisp contrast against basemap
      map.addLayer({
        id: 'rail-lines-casing',
        type: 'line',
        source: 'rail-source',
        layout: {
          'line-join': 'round',
          'line-cap': 'round'
        },
        paint: {
          'line-color': '#ffffff',
          'line-width': buildTierWidthExpression(activeProp, 2.4),
          'line-opacity': 0.92
        }
      });

      // Hover state halo layer (updated on mousemove over rail segments)
      map.addLayer({
        id: 'rail-lines-hover',
        type: 'line',
        source: 'rail-source',
        filter: ['==', ['get', 'osm_id'], -1],
        layout: {
          'line-join': 'round',
          'line-cap': 'round'
        },
        paint: {
          'line-color': '#0f172a',
          'line-width': [
            'interpolate', ['linear'], ['zoom'],
            4, 5.5,
            8, 8.0,
            12, 11.5
          ],
          'line-opacity': 0.85
        }
      });

      // Highlight layer for whole OSM way - underneath rail-lines
      map.addLayer({
        id: 'way-highlight',
        type: 'line',
        source: 'rail-source',
        filter: ['==', ['get', 'osm_id'], -1],
        layout: {
          'line-join': 'round',
          'line-cap': 'round'
        },
        paint: {
          'line-color': '#0284c7',
          'line-width': [
            'interpolate',
            ['linear'],
            ['zoom'],
            4, 5.2,
            8, 8.0,
            12, 11.5
          ],
          'line-opacity': 0.9
        }
      });

      // Solid Rail Lines: Tier-colored + tier-width hierarchy
      map.addLayer({
        id: 'rail-lines-solid',
        type: 'line',
        source: 'rail-source',
        filter: ['!=', ['get', 'forecast_engine'], 'fallback'],
        layout: {
          'line-join': 'round',
          'line-cap': 'round'
        },
        paint: {
          'line-color': buildTierColorExpression(activeProp),
          'line-width': buildTierWidthExpression(activeProp, 0),
          'line-opacity': [
            'case',
            ['all', ['==', ['get', 'confidence'], 'high'], ['==', ['get', 'usage'], 'main']],
            0.96,
            ['==', ['get', 'confidence'], 'low'],
            0.55,
            0.8
          ]
        }
      });

      // Dashed Rail Lines: Fallback Engine
      map.addLayer({
        id: 'rail-lines-dashed',
        type: 'line',
        source: 'rail-source',
        filter: ['==', ['get', 'forecast_engine'], 'fallback'],
        layout: {
          'line-join': 'round',
          'line-cap': 'round'
        },
        paint: {
          'line-dasharray': [4, 2],
          'line-color': buildTierColorExpression(activeProp),
          'line-width': buildTierWidthExpression(activeProp, 0),
          'line-opacity': [
            'case',
            ['all', ['==', ['get', 'confidence'], 'high'], ['==', ['get', 'usage'], 'main']],
            0.96,
            ['==', ['get', 'confidence'], 'low'],
            0.55,
            0.8
          ]
        }
      });

      // On-map dashed pattern second cue for "Slightly above normal" / "Next 31.9%"
      map.addLayer({
        id: 'rail-lines-mild-dash',
        type: 'line',
        source: 'rail-source',
        filter: ['==', ['get', activeProp], activeProp === 'forecast_tier' ? 'mild_anomaly' : 'elevated'],
        layout: {
          'line-join': 'round',
          'line-cap': 'butt'
        },
        paint: {
          'line-color': '#f8fafc',
          'line-dasharray': [1.6, 2.4],
          'line-width': [
            'interpolate', ['linear'], ['zoom'],
            4, 1.1,
            8, 1.8,
            12, 2.8
          ],
          'line-opacity': 0.88
        }
      });

      // Highlight layer for the single clicked piece
      map.addLayer({
        id: 'piece-highlight',
        type: 'line',
        source: 'rail-source',
        filter: ['==', ['get', 'osm_id'], -1],
        layout: {
          'line-join': 'round',
          'line-cap': 'round'
        },
        paint: {
          'line-color': '#ffffff',
          'line-width': [
            'interpolate',
            ['linear'],
            ['zoom'],
            4, 3.0,
            8, 5.0,
            12, 7.8
          ],
          'line-opacity': 1.0
        }
      });

      updateLayerFilter();

      // Clear Hover Cursor & Segment Hover Highlight
      ['rail-lines-solid', 'rail-lines-dashed'].forEach(layerId => {
        map.on('mousemove', layerId, (e) => {
          map.getCanvas().style.cursor = 'pointer';
          if (e.features && e.features.length) {
            const fp = e.features[0].properties;
            map.setFilter('rail-lines-hover', [
              'all',
              ['==', ['get', 'osm_id'], fp.osm_id],
              ['==', ['get', 'piece'], fp.piece]
            ]);
          }
        });
        map.on('mouseleave', layerId, () => {
          map.getCanvas().style.cursor = '';
          map.setFilter('rail-lines-hover', ['==', ['get', 'osm_id'], -1]);
        });
      });

      const segPanel = document.getElementById('segment-detail-panel');
      const segCloseBtn = document.getElementById('seg-panel-close-btn');

      function closeSegmentDetailPanel() {
        if (segPanel) segPanel.style.display = 'none';
        map.setFilter('way-highlight', ['==', ['get', 'osm_id'], -1]);
        map.setFilter('piece-highlight', ['==', ['get', 'osm_id'], -1]);
      }

      if (segCloseBtn) {
        segCloseBtn.addEventListener('click', closeSegmentDetailPanel);
      }
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && segPanel && segPanel.style.display !== 'none') {
          closeSegmentDetailPanel();
        }
      });

      function reset3DView() {
        closeSegmentDetailPanel();
        clear3DZoneExtrusion();
        preFocusCamera = null;
        fitNetworkBounds(networkBounds, 800);
      }

      function openSegmentPopup(feature) {
        const p = feature.properties;

        // Highlight whole way and single piece
        map.setFilter('way-highlight', ['==', ['get', 'osm_id'], p.osm_id]);
        map.setFilter('piece-highlight', [
          'all',
          ['==', ['get', 'osm_id'], p.osm_id],
          ['==', ['get', 'piece'], p.piece]
        ]);

        const lineName = p.name ? escapeHtml(p.name) : `Track Segment (OSM Way #${p.osm_id})`;
        const defaultTier = activeProp === 'rail_stress_tier' ? 'normal_thermal' : (activeProp === 'forecast_tier' ? 'near_normal' : 'moderate');
        const currentTier = p[activeProp] || defaultTier;
        const meta = TIER_META[currentTier] || { label: currentTier, color: '#475569' };
        const tierColor = activeProp === 'rail_stress_tier'
          ? getContinuousRailTempColor(p.peak_rail_temp_c)
          : meta.color;
        const tierLabel = activeProp === 'rail_stress_tier'
          ? (p.peak_rail_temp_c != null ? `${Number(p.peak_rail_temp_c).toFixed(1)}°C (modeled)` : 'Modeled estimate')
          : tTier(currentTier, activeProp);

        const isFallback = p.forecast_engine === 'fallback';
        const engineBadgeClass = isFallback ? 'badge-national' : 'badge-punjab';
        const engineBadgeText = isFallback ? 'Fallback' : '1991–2020 ERA5';

        const rows = [];
        if (activeProp === 'forecast_tier' || activeProp === 'rail_stress_tier') {
          const meanTempStr = p.forecast_mean_c != null ? `${Number(p.forecast_mean_c).toFixed(1)} °C` : '—';
          const maxTempStr = p.forecast_max_c != null ? `${Number(p.forecast_max_c).toFixed(1)} °C` : '—';
          const zScoreStr = p.forecast_z != null ? `${Number(p.forecast_z) >= 0 ? '+' : ''}${Number(p.forecast_z).toFixed(2)} σ` : '—';
          const peakDayStr = p.peak_day ? escapeHtml(p.peak_day) : '—';
          const railTempStr = p.peak_rail_temp_c != null ? `${Number(p.peak_rail_temp_c).toFixed(1)} °C` : '—';
          const upliftStr = p.rail_temp_uplift_c != null ? `+${Number(p.rail_temp_uplift_c).toFixed(1)} °C` : '—';
          const gpStr = p.grid_point_id ? `${escapeHtml(p.grid_point_id)} (${Number(p.dist_to_grid_point_km || 0).toFixed(1)} km)` : '—';

          const gpIdLabel = p.grid_point_id ? escapeHtml(p.grid_point_id) : '—';
          const elevPart = p.grid_point_elevation_m != null
            ? (activeLang === 'ur' ? `بلندی ${Number(p.grid_point_elevation_m).toFixed(0)} m` : `elevation ${Number(p.grid_point_elevation_m).toFixed(0)} m`)
            : t('segElevUnavailable');
          const forecastSourceText = t('segForecastSourceTpl')
            .replace('{gp}', gpIdLabel)
            .replace('{elev}', elevPart);

          rows.push(['Forecast Daily Mean', meanTempStr, `${forecastSourceText}; ${peakDayStr} (${t('segModeled')})`]);
          rows.push(['Forecast Daily Max', maxTempStr, `${forecastSourceText}; ${peakDayStr} (${t('segModeled')})`]);
          rows.push(['Daily Mean Z-Score (σ)', zScoreStr, `ERA5 baseline, 1991–2020 (${t('segModeled')})`]);
          rows.push(['Peak Rail Steel Temp (T_rail)', railTempStr, `Energy balance (formula not sourced), Next 7 d (${t('segModeled')})`]);
          rows.push(['Solar + Wind Uplift', upliftStr, `Energy balance (formula not sourced), Next 7 d (${t('segModeled')})`]);
          rows.push(['Nearest ERA5 Grid Point', gpStr, `ERA5 0.25° grid, 1991–2020 (Reference)`]);
          const gpNum = p.grid_point_id ? Number(String(p.grid_point_id).replace(/^G/i, '')) : NaN;
          if (Number.isFinite(gpNum) && gpNum >= 703) {
            rows.push([t('segBaselineMetric'), t('segBaselineUnvalidated'), t('segBaselineUnvalidatedProv')]);
          }
        } else {
          const airP95 = p.air_p95_c != null ? `${Number(p.air_p95_c).toFixed(1)} °C` : '—';
          const soilP95 = p.soil_p95_c != null ? `${Number(p.soil_p95_c).toFixed(1)} °C` : '—';
          const rankScore = p.heat_score != null ? `${Number(p.heat_score).toFixed(2)} / 1.00` : '—';
          rows.push(['Air P95', airP95, `ERA5 reanalysis, May–Jun 1991–2020 (${t('segModeled')})`]);
          rows.push(['Ground/Soil P95', soilP95, `ERA5 reanalysis, May–Jun 1991–2020 (${t('segModeled')})`]);
          rows.push(['Relative Rank Score', rankScore, `Network rank (not a probability), 1991–2020 (${t('segModeled')})`]);
        }

        const thisPieceKm = p.length_km != null ? `${Number(p.length_km).toFixed(2)} km` : '—';
        const wayInfo = waysMap.get(p.osm_id);
        const wayKm = wayInfo ? wayInfo.km : (Number(p.length_km) || 0);
        const wayKmFormatted = wayKm >= 100 ? wayKm.toFixed(1) : wayKm.toFixed(2);
        const pieceNum = (Number(p.piece) || 0) + 1;
        const totalPieces = wayInfo ? wayInfo.count : 1;
        rows.push(['Track Piece / Way', `${thisPieceKm} (${pieceNum}/${totalPieces}, ${wayKmFormatted} km)`, `OpenStreetMap, Static (${t('segMeasured')})`]);
        rows.push(['Cell ID', escapeHtml(p.cell_id || '—'), `0.1° rail grid, Static (Reference)`]);

        const titleEl = document.getElementById('seg-panel-title');
        const badgesEl = document.getElementById('seg-panel-badges');
        const bodyEl = document.getElementById('seg-panel-body');

        if (titleEl) titleEl.innerHTML = lineName;
        if (badgesEl) {
          badgesEl.innerHTML = `
            <span class="popup-engine-badge ${engineBadgeClass}">${escapeHtml(engineBadgeText)}</span>
            <span class="popup-tier-badge" style="background-color: ${tierColor};">${escapeHtml(tierLabel)}</span>
          `;
        }
        if (bodyEl) {
          bodyEl.innerHTML = `
            <table class="seg-prov-table">
              <thead>
                <tr>
                  <th>${escapeHtml(t('segMetric'))}</th>
                  <th class="col-num">${escapeHtml(t('segValue'))}</th>
                  <th>${escapeHtml(t('segProvenance'))}</th>
                </tr>
              </thead>
              <tbody>
                ${rows.map(([m, v, prov]) => `
                  <tr>
                    <td><strong>${escapeHtml(m)}</strong></td>
                    <td class="col-num ltr-num" dir="ltr">${escapeHtml(v)}</td>
                    <td class="seg-prov-cell">${escapeHtml(prov)}</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          `;
        }
        if (segPanel) {
          segPanel.style.display = 'flex';
        }
      }

      function update3DZoneExtrusion(feature) {
        const p = feature.properties || {};
        const defaultTier = activeProp === 'rail_stress_tier' ? 'normal_thermal' : (activeProp === 'forecast_tier' ? 'near_normal' : 'moderate');
        const currentTier = p[activeProp] || defaultTier;
        const [lng, lat] = getFeatureMidpoint(feature);
        const zoneColor = activeProp === 'rail_stress_tier'
          ? getContinuousRailTempColor(p.peak_rail_temp_c)
          : get3DZoneColor(currentTier);
        const zoneHeight = activeProp === 'rail_stress_tier'
          ? Math.round(650 + Math.max(0, Math.min(45, (Number(p.peak_rail_temp_c) || 25) - 25)) * 25)
          : get3DZoneHeightMeters(currentTier);

        const zoneSrc = map.getSource('focus-zone-3d-source');
        if (zoneSrc) {
          zoneSrc.setData({
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: {
                  cell_id: p.cell_id || '',
                  color: zoneColor,
                  height: zoneHeight
                },
                geometry: buildCirclePolygon(lng, lat, 1.45, 28)
              }
            ]
          });
        }

        const hudEl = document.getElementById('zone-focus-hud');
        const labelEl = document.getElementById('zone-focus-label');
        if (hudEl && labelEl) {
          const metricStr = activeProp === 'rail_stress_tier'
            ? (p.peak_rail_temp_c != null ? `${Number(p.peak_rail_temp_c).toFixed(1)}°C T_rail` : 'T_rail')
            : (p.forecast_z != null ? `${Number(p.forecast_z) >= 0 ? '+' : ''}${Number(p.forecast_z).toFixed(2)} σ` : 'ERA5');
          const zoneTitle = p.name ? `${p.name} (${p.cell_id || ''})` : `Cell ${p.cell_id || ''}`;
          labelEl.textContent = `${zoneTitle}, ${metricStr}`;
          hudEl.style.display = 'inline-flex';
        }
      }

      function clear3DZoneExtrusion() {
        const zoneSrc = map.getSource('focus-zone-3d-source');
        if (zoneSrc) {
          zoneSrc.setData({ type: 'FeatureCollection', features: [] });
        }
        map.setFilter('way-highlight', ['==', ['get', 'osm_id'], -1]);
        map.setFilter('piece-highlight', ['==', ['get', 'osm_id'], -1]);
        const hudEl = document.getElementById('zone-focus-hud');
        if (hudEl) hudEl.style.display = 'none';
        is3DFocusActive = false;
        focusedFeature = null;
      }

      function focusZone3D(feature, { openPopup = true, lngLat = null, flyZoom = 11.2, closeDashOnMobile = false } = {}) {
        if (!is3DFocusActive) {
          const c = map.getCenter();
          preFocusCamera = { center: [c.lng, c.lat], zoom: map.getZoom() };
        }
        is3DFocusActive = true;
        focusedFeature = feature;
        update3DZoneExtrusion(feature);

        const mid = getFeatureMidpoint(feature);
        const targetLngLat = lngLat || { lng: mid[0], lat: mid[1] };

        if (closeDashOnMobile && window.innerWidth <= 640) {
          const dashEl = document.getElementById('risk-dashboard');
          const dashBtn = document.getElementById('dashboard-toggle-btn');
          if (dashEl) dashEl.classList.add('collapsed');
          if (dashBtn) {
            dashBtn.classList.remove('active');
            dashBtn.setAttribute('aria-expanded', 'false');
          }
        }

        if (openPopup) {
          openSegmentPopup(feature, targetLngLat);
        } else {
          const p = feature.properties;
          map.setFilter('way-highlight', ['==', ['get', 'osm_id'], p.osm_id]);
          map.setFilter('piece-highlight', [
            'all',
            ['==', ['get', 'osm_id'], p.osm_id],
            ['==', ['get', 'piece'], p.piece]
          ]);
        }

        map.flyTo({
          center: [targetLngLat.lng, targetLngLat.lat],
          zoom: Math.max(map.getZoom(), flyZoom),
          pitch: 56,
          bearing: -18,
          duration: 900,
          essential: true
        });
        const fp = feature.properties || {};
        recordAuthorizedActivity('FOCUS_3D_ZONE', fp.cell_id || `way_${fp.osm_id}`, `corridor=${fp.name || 'unnamed'}, mode=${activeProp}`);
      }

      // Click Handler for Track Inspection (triggers 3D zone highlight + close-zoom pitch)
      function handleTrackClick(e) {
        if (!e.features || !e.features.length) return;
        const feature = e.features[0];
        focusZone3D(feature, {
          openPopup: true,
          lngLat: e.lngLat,
          flyZoom: Math.max(map.getZoom(), 9.8),
          closeDashOnMobile: false
        });
      }

      map.on('click', 'rail-lines-solid', handleTrackClick);
      map.on('click', 'rail-lines-dashed', handleTrackClick);

      // Reset 3D View button
      const reset3dBtn = document.getElementById('reset-3d-btn');
      if (reset3dBtn) {
        reset3dBtn.addEventListener('click', reset3DView);
      }

      // =========================================================================
      // 10. Live-Synced Operational Risk Dashboard & Top 5 / Top 10 Ranking
      // =========================================================================
      function renderDashboard() {
        const listEl = document.getElementById('dash-ranking-list');
        if (!listEl || !rawGeojsonData) return;

        // Aggregate by cell_id so each ranked row represents a distinct monitored rail zone
        const cellMap = new globalThis.Map();
        for (const feat of rawGeojsonData.features) {
          const p = feat.properties;
          const cid = p.cell_id || `way_${p.osm_id}`;
          const km = Number(p.length_km) || 0;
          const existing = cellMap.get(cid);
          if (!existing) {
            cellMap.set(cid, {
              cell_id: cid,
              feature: feat,
              corridor: p.name || `Rail Zone ${cid}`,
              hasNamedCorridor: Boolean(p.name),
              totalKm: km,
              segments: 1
            });
          } else {
            existing.totalKm += km;
            existing.segments += 1;
            if (!existing.hasNamedCorridor && p.name) {
              existing.corridor = p.name;
              existing.hasNamedCorridor = true;
              existing.feature = feat;
            }
          }
        }

        const cells = Array.from(cellMap.values());

        // Compute severity score, tier, and KPIs based on activeProp
        let criticalCells = 0;
        let criticalKm = 0;
        let highCells = 0;
        let highKm = 0;
        let peakVal = -Infinity;
        let peakDisplay = '—';
        let peakSub = `${cells.length} cells`;

        const criticalTiers = new Set(['strong_anomaly', 'critical_cwr_stress', 'extreme']);
        const highTiers = new Set(['elevated_anomaly', 'high_cwr_stress', 'high']);

        const scored = cells.map(item => {
          const p = item.feature.properties;
          const defaultTier = activeProp === 'rail_stress_tier' ? 'normal_thermal' : (activeProp === 'forecast_tier' ? 'near_normal' : 'moderate');
          const tier = p[activeProp] || defaultTier;
          const tierRankCode = (TIER_META[tier]?.code) ?? 4;

          let numericMetric = 0;
          let metricLabel = '—';
          if (activeProp === 'rail_stress_tier') {
            numericMetric = p.peak_rail_temp_c != null ? Number(p.peak_rail_temp_c) : -999;
            metricLabel = p.peak_rail_temp_c != null ? `${numericMetric.toFixed(1)}°C (modeled)` : '—';
          } else if (activeProp === 'forecast_tier') {
            numericMetric = p.forecast_z != null ? Number(p.forecast_z) : -999;
            metricLabel = p.forecast_z != null ? `${numericMetric >= 0 ? '+' : ''}${numericMetric.toFixed(2)} σ` : '—';
          } else if (activeProp === 'tier_air') {
            numericMetric = p.air_p95_c != null ? Number(p.air_p95_c) : -999;
            metricLabel = p.air_p95_c != null ? `${numericMetric.toFixed(1)}°C` : '—';
          } else if (activeProp === 'tier_soil') {
            numericMetric = p.soil_p95_c != null ? Number(p.soil_p95_c) : -999;
            metricLabel = p.soil_p95_c != null ? `${numericMetric.toFixed(1)}°C` : '—';
          } else {
            numericMetric = p.heat_score != null ? Number(p.heat_score) : (p.air_p95_c != null ? Number(p.air_p95_c) : -999);
            metricLabel = p.air_p95_c != null ? `${Number(p.air_p95_c).toFixed(1)}°C P95` : '—';
          }

          if (criticalTiers.has(tier)) {
            criticalCells += 1;
            criticalKm += item.totalKm;
          } else if (highTiers.has(tier)) {
            highCells += 1;
            highKm += item.totalKm;
          }

          if (numericMetric > peakVal) {
            peakVal = numericMetric;
            if (activeProp === 'rail_stress_tier') {
              peakDisplay = `${numericMetric.toFixed(1)}°C`;
            } else if (activeProp === 'forecast_tier') {
              peakDisplay = `${numericMetric >= 0 ? '+' : ''}${numericMetric.toFixed(2)} σ`;
            } else if (activeProp === 'tier_rank') {
              peakDisplay = `${numericMetric.toFixed(2)} / 1.00`;
            } else {
              peakDisplay = `${numericMetric.toFixed(1)}°C`;
            }
            peakSub = `Cell ${item.cell_id}`;
          }

          return { ...item, tier, tierRankCode, numericMetric, metricLabel };
        });

        // Sort by tier severity first (code 1 -> 4), then descending numeric metric
        scored.sort((a, b) => {
          if (a.tierRankCode !== b.tierRankCode) return a.tierRankCode - b.tierRankCode;
          return b.numericMetric - a.numericMetric;
        });

        // Update Sync & Context UI
        const syncBadge = document.getElementById('dash-sync-badge');
        const syncTime = document.getElementById('dash-sync-time');
        const modePill = document.getElementById('dash-mode-pill');
        const covPill = document.getElementById('dash-coverage-pill');
        const alertPill = document.getElementById('hud-alert-pill');

        if (syncBadge) {
          syncBadge.textContent = isDemoMode ? t('demoOverride') : t('liveSynced');
          syncBadge.classList.toggle('demo', isDemoMode);
        }
        if (syncTime) {
          const genAt = rawForecastData?.metadata?.generated_at;
          const f = formatForecastFreshness(genAt, activeLang);
          syncTime.textContent = f ? f.label : 'Local snapshot';
        }
        if (modePill) modePill.textContent = MODE_NAMES[activeProp] || activeProp;
        if (covPill) {
          const totalC = rawForecastData?.metadata?.total_cells || cells.length;
          covPill.textContent = `${totalC} cells, ${rawGeojsonData.features.length.toLocaleString()} segments`;
        }

        const severeTotal = criticalCells + highCells;
        if (alertPill) {
          if (severeTotal > 0) {
            alertPill.textContent = String(severeTotal);
            alertPill.style.display = 'inline-block';
          } else {
            alertPill.style.display = 'none';
          }
        }

        // Update KPI Cards
        const critLabelEl = document.getElementById('kpi-critical-label');
        const highLabelEl = document.getElementById('kpi-high-label');
        const peakLabelEl = document.getElementById('kpi-peak-label');
        if (critLabelEl) critLabelEl.textContent = activeProp === 'rail_stress_tier' ? tTier('critical_cwr_stress') : tTier(activeProp === 'forecast_tier' ? 'strong_anomaly' : 'extreme');
        if (highLabelEl) highLabelEl.textContent = activeProp === 'rail_stress_tier' ? tTier('high_cwr_stress') : tTier(activeProp === 'forecast_tier' ? 'elevated_anomaly' : 'high');
        if (peakLabelEl) peakLabelEl.textContent = activeProp === 'rail_stress_tier' ? 'Max T_rail (modeled)' : (activeProp === 'forecast_tier' ? 'Peak Z-score (modeled)' : 'Highest relative rank score');

        const setEl = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
        setEl('kpi-critical-val', String(criticalCells));
        setEl('kpi-critical-sub', `${criticalKm.toFixed(1)} km`);
        setEl('kpi-high-val', String(highCells));
        setEl('kpi-high-sub', `${highKm.toFixed(1)} km`);
        setEl('kpi-peak-val', peakDisplay);
        setEl('kpi-peak-sub', peakSub);

        const fallbackNoteEl = document.getElementById('dash-cool-fallback-note');
        if (fallbackNoteEl) {
          fallbackNoteEl.style.display = severeTotal === 0 ? 'block' : 'none';
        }

        // Render Top 5 / Top 10 Ranked Cards
        const topSlice = scored.slice(0, dashboardRankLimit);
        listEl.innerHTML = '';
        topSlice.forEach((entry, idx) => {
          const meta = TIER_META[entry.tier] || { short: entry.tier, color: '#64748b' };
          const p = entry.feature.properties;
          const gpStr = p.grid_point_id ? `, ${p.grid_point_id}` : '';

          const card = document.createElement('div');
          card.className = 'rank-card';
          card.innerHTML = `
            <div class="rank-card-left">
              <span class="rank-num">#${idx + 1}</span>
              <div class="rank-info">
                <span class="rank-corridor" title="${escapeHtml(entry.corridor)}">${escapeHtml(entry.corridor)}</span>
                <div class="rank-meta">
                  <span class="rank-tier-pill" style="background-color: ${meta.color};">${escapeHtml(meta.short)}</span>
                  <span>${escapeHtml(entry.cell_id)}${escapeHtml(gpStr)}</span>
                </div>
              </div>
            </div>
            <div class="rank-card-right">
              <span class="rank-metric">${escapeHtml(entry.metricLabel)}</span>
              <button type="button" class="focus-3d-btn">Focus 3D</button>
            </div>
          `;

          const focusBtn = card.querySelector('.focus-3d-btn');
          if (focusBtn) {
            focusBtn.addEventListener('click', () => {
              focusZone3D(entry.feature, {
                openPopup: true,
                flyZoom: 11.2,
                closeDashOnMobile: true
              });
            });
          }
          listEl.appendChild(card);
        });
      }

      // Dashboard Open / Close Listeners
      const dashEl = document.getElementById('risk-dashboard');
      const dashToggleBtn = document.getElementById('dashboard-toggle-btn');
      const dashCloseBtn = document.getElementById('dashboard-close-btn');
      if (dashEl && dashToggleBtn) {
        dashToggleBtn.addEventListener('click', () => {
          const willOpen = dashEl.classList.contains('collapsed');
          dashEl.classList.toggle('collapsed', !willOpen);
          dashToggleBtn.classList.toggle('active', willOpen);
          dashToggleBtn.setAttribute('aria-expanded', String(willOpen));
        });
      }
      if (dashEl && dashCloseBtn && dashToggleBtn) {
        dashCloseBtn.addEventListener('click', () => {
          dashEl.classList.add('collapsed');
          dashToggleBtn.classList.remove('active');
          dashToggleBtn.setAttribute('aria-expanded', 'false');
        });
      }

      // Top 5 / Top 10 Toggle Listeners
      const rankButtons = document.querySelectorAll('.rank-btn');
      rankButtons.forEach(btn => {
        btn.addEventListener('click', () => {
          const limit = Number(btn.dataset.limit) || 5;
          if (limit === dashboardRankLimit) return;
          dashboardRankLimit = limit;
          rankButtons.forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          renderDashboard();
        });
      });

      // Manual Live "Sync Now" Listener
      const syncNowBtn = document.getElementById('dashboard-sync-btn');
      if (syncNowBtn) {
        syncNowBtn.addEventListener('click', async () => {
          syncNowBtn.disabled = true;
          syncNowBtn.textContent = 'Syncing...';
          try {
            const resp = await fetch(`${import.meta.env.BASE_URL}data/forecast.json?t=${Date.now()}`, { cache: 'no-store' });
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            const freshForecast = await resp.json();
            rawForecastData = freshForecast;

            if (isDemoMode) {
              applySyntheticHotSpell(geojsonData);
            } else {
              restoreRealForecast(geojsonData, rawForecastData);
            }

            const src = map.getSource('rail-source');
            if (src) src.setData(geojsonData);

            const genAt = freshForecast.metadata?.generated_at;
            updateForecastTimestampAndStaleness(genAt);

            computeTotals(geojsonData);
            renderFilterControls(updateLayerFilter);
            renderSummary();
            updateLayerFilter();
            updateLayerColor();
            updateAllClearBanner();
            renderDashboard();
            recordAuthorizedActivity('FORECAST_SYNC', 'forecast.json', `generated_at=${genAt || 'unknown'}`);

            syncNowBtn.textContent = 'Synced ✓';
            setTimeout(() => {
              syncNowBtn.textContent = '↻ Sync Now';
              syncNowBtn.disabled = false;
            }, 1400);
          } catch (err) {
            console.error('Manual forecast sync failed:', err);
            syncNowBtn.textContent = 'Sync Failed';
            setTimeout(() => {
              syncNowBtn.textContent = '↻ Sync Now';
              syncNowBtn.disabled = false;
            }, 1800);
          }
        });
      }

      // Initial Dashboard Render
      renderDashboard();

      // =========================================================================
      // 11. Bilingual EN / Urdu (RTL) Switcher & Governance Ops Console
      // =========================================================================
      function applyLanguage(lang) {
        activeLang = lang === 'ur' ? 'ur' : 'en';
        setStoredLang(activeLang);
        applyDocumentDirection(activeLang);

        const langBtn = document.getElementById('lang-toggle-btn');
        if (langBtn) setPillLabel(langBtn, activeLang === 'ur' ? 'EN' : 'اردو');

        // Translate [data-i18n] elements
        document.querySelectorAll('[data-i18n]').forEach(el => {
          const key = el.getAttribute('data-i18n');
          if (key) el.textContent = t(key);
        });

        // Core sidebar headings, modes, corridors, and buttons
        const setTxt = (sel, key) => {
          const el = document.querySelector(sel);
          if (el) el.textContent = t(key);
        };
        setTxt('.panel-header h1', 'appTitle');
        setTxt('.panel-header .subtitle', 'appSubtitle');
        setTxt('.header-tag', 'headerTag');
        setTxt('#demo-badge', 'simBannerText');
        setTxt('#btn-forecast', 'modeForecast');
        setTxt('#btn-rail-temp-label', 'modeRailTemp');
        setTxt('#btn-combined', 'modeCombined');
        setTxt('#btn-air', 'modeAir');
        setTxt('#btn-soil', 'modeSoil');
        setTxt('label[for="corridor-jump"]', 'corridorQuickJump');
        setTxt('.section-subtitle', 'uncheckFilter');
        setTxt('#reset-3d-btn', 'reset3DView');
        setTxt('#risk-dashboard .dash-title', 'dashTitle');
        setTxt('#dashboard-sync-btn', 'syncNow');
        setTxt('#btn-top-5', 'top5');
        setTxt('#btn-top-10', 'top10');
        setTxt('#dash-cool-fallback-note', 'coolFallbackNote');

        const demoToggle = document.getElementById('demo-toggle-btn');
        if (demoToggle) setPillLabel(demoToggle, isDemoMode ? t('exitDemo') : t('demoHot'));
        const heroSimBtn = document.getElementById('hero-enter-sim-btn');
        if (heroSimBtn) setRollButtonLabel(heroSimBtn, isDemoMode ? t('exitDemo') : t('demoHot'));
        if (liquidNavCtrl) liquidNavCtrl.sync(false);

        const opsLabel = document.getElementById('ops-btn-user-label');
        if (opsLabel) {
          opsLabel.dataset.defaultLabel = t('adminOpsBtn');
          if (!document.getElementById('ops-console-toggle-btn')?.classList.contains('authenticated')) {
            opsLabel.textContent = t('adminOpsBtn');
          }
        }

        const corrMap = {
          all: 'corridorAll',
          ml1_south: 'corridorMl1South',
          ml1_central: 'corridorMl1Central',
          ml1_punjab: 'corridorMl1Punjab',
          ml1_north: 'corridorMl1North',
          quetta_sibi: 'corridorQuettaSibi',
        };
        const corrEl = document.getElementById('corridor-jump');
        if (corrEl) {
          Array.from(corrEl.options).forEach(opt => {
            if (corrMap[opt.value]) opt.textContent = t(corrMap[opt.value]);
          });
        }

        renderFilterControls(updateLayerFilter);
        renderSummary();
        renderDashboard();
        applyBasemapLanguage(map, activeLang);
        updateCoverageStatusLine();
        if (rawForecastData?.metadata?.generated_at) {
          updateForecastTimestampAndStaleness(rawForecastData.metadata.generated_at);
        }
      }

      const langToggleBtn = document.getElementById('lang-toggle-btn');
      if (langToggleBtn) {
        langToggleBtn.addEventListener('click', () => {
          applyLanguage(activeLang === 'en' ? 'ur' : 'en');
        });
      }

      applyLanguage(activeLang);
      initOpsConsole();
      initEditorialMotion(document);

      // Hero-First Entry View Flow: skip hero if arriving directly at map (?view=map or ?focus_cell=)
      const heroEntry = document.getElementById('hero-entry-view');
      const viewParam = urlParams.get('view');
      const showMapWorkspace = () => {
        if (heroEntry) heroEntry.classList.add('is-hidden');
        requestAnimationFrame(() => {
          map.resize();
          if (!focusCellParam) fitNetworkBounds(networkBounds, 0);
        });
      };
      if (focusCellParam || viewParam === 'map') {
        if (heroEntry) heroEntry.classList.add('is-hidden');
      }
      document.getElementById('hero-enter-map-btn')?.addEventListener('click', showMapWorkspace);
      document.getElementById('nav-map')?.addEventListener('click', (e) => {
        if (heroEntry && !heroEntry.classList.contains('is-hidden')) {
          e.preventDefault();
          showMapWorkspace();
        }
      });
      document.querySelector('.brand-mark')?.addEventListener('click', (e) => {
        if (heroEntry && heroEntry.classList.contains('is-hidden')) {
          e.preventDefault();
          heroEntry.classList.remove('is-hidden');
          heroEntry.scrollTop = 0;
        }
      });
      document.getElementById('hero-enter-sim-btn')?.addEventListener('click', () => {
        if (!isDemoMode) {
          document.getElementById('demo-toggle-btn')?.click();
        }
        showMapWorkspace();
      });
      document.getElementById('footer-hero-btn')?.addEventListener('click', () => {
        if (heroEntry) {
          heroEntry.classList.remove('is-hidden');
          heroEntry.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
      document.getElementById('footer-map-btn')?.addEventListener('click', showMapWorkspace);
      document.getElementById('footer-sim-btn')?.addEventListener('click', () => {
        document.getElementById('demo-toggle-btn')?.click();
      });
      document.getElementById('footer-lang-btn')?.addEventListener('click', () => {
        document.getElementById('lang-toggle-btn')?.click();
      });

      // Fit full network bounds cleanly with sidebar/mobile padding on initial load
      if (focusCellParam && geojsonData && Array.isArray(geojsonData.features)) {
        const candidates = geojsonData.features.filter(f => f.properties?.cell_id === focusCellParam);
        const targetFeat = candidates.find(f => f.properties?.name) || candidates[0];
        if (targetFeat) {
          setTimeout(() => {
            focusZone3D(targetFeat, { openPopup: true, flyZoom: 11.2 });
          }, 350);
        } else {
          fitNetworkBounds(networkBounds, 0);
        }
      } else {
        fitNetworkBounds(networkBounds, 0);
      }

    } catch (err) {
      console.error('Failed to load ThermoRail pipeline:', err);
      const skeletonEl = document.getElementById('loading-skeleton');
      if (skeletonEl) skeletonEl.style.display = 'none';
      const errBanner = document.getElementById('data-error-banner');
      const errDetail = document.getElementById('data-error-detail');
      if (errDetail) errDetail.textContent = err.message || 'Network or data error';
      if (errBanner) errBanner.style.display = 'flex';
    }
  });
}

// Boot application
liquidNavCtrl = initLiquidPillNav();
initApp();
