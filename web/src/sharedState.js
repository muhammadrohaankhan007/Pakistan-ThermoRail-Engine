/**
 * Shared Domain Constants, State Persistence & Forecast Join Utilities
 * Used by both Map View (`main.js`) and Dedicated Operations Dashboard (`dashboard.js`).
 */

export const FORECAST_TIERS = ['strong_anomaly', 'elevated_anomaly', 'mild_anomaly', 'near_normal'];
export const RAIL_STRESS_TIERS = ['critical_cwr_stress', 'high_cwr_stress', 'watch_cwr', 'normal_thermal'];
export const HISTORICAL_TIERS = ['extreme', 'high', 'elevated', 'moderate'];

// Restrained NASA / UN Technical Status Palette (High-contrast on light surfaces)
// User-visible tier labels are relative (forecast vs local 1991-2020 normal, modeled T_rail bands, historical network rank shares)
export const TIER_META = {
  strong_anomaly: { label: 'Well above normal', short: 'Well above normal', color: '#991b1b', code: 1 },
  elevated_anomaly: { label: 'Above normal', short: 'Above normal', color: '#c2410c', code: 2 },
  mild_anomaly: { label: 'Slightly above normal', short: 'Slightly above normal', color: '#b45309', code: 3 },
  near_normal: { label: 'Near normal', short: 'Near normal', color: '#475569', code: 4 },

  // Modeled T_rail uses a continuous ramp (no unsourced cut-offs); keys retained only for backward data compatibility
  critical_cwr_stress: { label: 'Modeled estimate', short: 'Modeled', color: '#991b1b', code: 1 },
  high_cwr_stress: { label: 'Modeled estimate', short: 'Modeled', color: '#c2410c', code: 2 },
  watch_cwr: { label: 'Modeled estimate', short: 'Modeled', color: '#b45309', code: 3 },
  normal_thermal: { label: 'Modeled estimate', short: 'Modeled', color: '#475569', code: 4 },

  // Historical exposure labels are dynamically computed from GeoJSON track-km shares at load time
  extreme: { label: 'Highest share', short: 'Highest share', color: '#991b1b', code: 1 },
  high: { label: 'Next share', short: 'Next share', color: '#c2410c', code: 2 },
  elevated: { label: 'Next share', short: 'Next share', color: '#b45309', code: 3 },
  moderate: { label: 'Lower share', short: 'Lower share', color: '#475569', code: 4 },
};

export const RAIL_TEMP_RAMP_STOPS = [
  { temp: 25, color: '#64748b' },
  { temp: 40, color: '#d97706' },
  { temp: 55, color: '#ea580c' },
  { temp: 70, color: '#991b1b' },
];

export function getContinuousRailTempColor(tempC) {
  if (tempC == null || !Number.isFinite(Number(tempC))) return '#64748b';
  const v = Number(tempC);
  const stops = RAIL_TEMP_RAMP_STOPS;
  if (v <= stops[0].temp) return stops[0].color;
  if (v >= stops[stops.length - 1].temp) return stops[stops.length - 1].color;
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (v >= a.temp && v <= b.temp) {
      const f = (v - a.temp) / (b.temp - a.temp);
      const parse = (hex) => [
        parseInt(hex.slice(1, 3), 16),
        parseInt(hex.slice(3, 5), 16),
        parseInt(hex.slice(5, 7), 16),
      ];
      const ca = parse(a.color);
      const cb = parse(b.color);
      const rgb = ca.map((c, idx) => Math.round(c + (cb[idx] - c) * f));
      return `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
    }
  }
  return '#64748b';
}

/**
 * Computes exact track-km share labels for historical lenses (`tier_rank`, `tier_air`, `tier_soil`)
 * directly from GeoJSON features at load time so labels never drift from the underlying data.
 */
export function computeHistoricalTierLabels(geojson) {
  const result = { en: {}, ur: {} };
  if (!geojson || !Array.isArray(geojson.features)) return result;
  const histModes = ['tier_rank', 'tier_air', 'tier_soil'];
  for (const mode of histModes) {
    const kmByTier = { extreme: 0, high: 0, elevated: 0, moderate: 0 };
    let totalKm = 0;
    for (const feat of geojson.features) {
      const p = feat.properties || {};
      const km = Number(p.length_km) || 0;
      const t = p[mode];
      if (t && kmByTier[t] !== undefined) {
        kmByTier[t] += km;
        totalKm += km;
      }
    }
    const pct = (k) => (totalKm > 0 ? ((kmByTier[k] / totalKm) * 100).toFixed(1) : '0.0');
    result.en[mode] = {
      extreme: `Highest ${pct('extreme')}%`,
      high: `Next ${pct('high')}%`,
      elevated: `Next ${pct('elevated')}%`,
      moderate: `Lower ${pct('moderate')}%`,
    };
    result.ur[mode] = {
      extreme: `سب سے اوپری ${pct('extreme')}%`,
      high: `اگلے ${pct('high')}%`,
      elevated: `اگلے ${pct('elevated')}%`,
      moderate: `نچلا ${pct('moderate')}%`,
    };
  }
  return result;
}

export const TIER_COLORS = Object.fromEntries(
  Object.entries(TIER_META).map(([k, v]) => [k, v.color])
);

export const MODE_NAMES = {
  forecast_tier: 'Forecast (7-Day vs 1991–2020 normal)',
  rail_stress_tier: 'Modeled Rail Steel Temp (T_rail)',
  tier_rank: 'Historical Exposure (Combined Rank)',
  tier_air: 'Historical Air (P95)',
  tier_soil: 'Historical Ground (P95)',
};

export function escapeHtml(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function getStoredMode() {
  try {
    const params = new URLSearchParams(window.location.search);
    const urlMode = params.get('mode');
    if (urlMode && MODE_NAMES[urlMode]) return urlMode;
    const saved = localStorage.getItem('thermorail_mode');
    return saved && MODE_NAMES[saved] ? saved : 'forecast_tier';
  } catch {
    return 'forecast_tier';
  }
}

export function setStoredMode(mode) {
  try {
    localStorage.setItem('thermorail_mode', mode);
  } catch {
    // ignore
  }
}

export function getStoredDemo() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('demo') === 'hot' || params.get('demo') === '1') return true;
    if (params.get('demo') === '0') return false;
    return localStorage.getItem('thermorail_demo') === '1';
  } catch {
    return false;
  }
}

export function setStoredDemo(isDemo) {
  try {
    localStorage.setItem('thermorail_demo', isDemo ? '1' : '0');
  } catch {
    // ignore
  }
}

export function parseForecastTimestamp(rawTimestamp) {
  if (!rawTimestamp) return null;
  const s = String(rawTimestamp).trim();
  const normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(s) ? s : `${s}Z`;
  const ms = Date.parse(normalized);
  if (!Number.isFinite(ms)) return null;
  const hoursOld = Math.max(0, (Date.now() - ms) / (1000 * 3600));
  return {
    ms,
    iso: new Date(ms).toISOString().replace('.000', ''),
    hoursOld,
  };
}

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_UR = ['جنوری', 'فروری', 'مارچ', 'اپریل', 'مئی', 'جون', 'جولائی', 'اگست', 'ستمبر', 'اکتوبر', 'نومبر', 'دسمبر'];

export function formatForecastFreshness(rawTimestamp, lang = 'en') {
  const parsed = parseForecastTimestamp(rawTimestamp);
  if (!parsed) return null;
  // Convert to Pakistan Standard Time (UTC+5, fixed offset)
  const pkt = new Date(parsed.ms + 5 * 3600 * 1000);
  const day = pkt.getUTCDate();
  const mon = lang === 'ur' ? MONTHS_UR[pkt.getUTCMonth()] : MONTHS_EN[pkt.getUTCMonth()];
  const year = pkt.getUTCFullYear();
  const hh = String(pkt.getUTCHours()).padStart(2, '0');
  const mm = String(pkt.getUTCMinutes()).padStart(2, '0');

  const minsOld = Math.max(0, Math.round((Date.now() - parsed.ms) / 60000));
  let ageStr;
  if (minsOld < 60) {
    ageStr = lang === 'ur' ? `${minsOld} منٹ پہلے` : `${minsOld} min ago`;
  } else if (parsed.hoursOld < 48) {
    const h = Math.round(parsed.hoursOld);
    ageStr = lang === 'ur' ? `${h} گھنٹے پہلے` : `${h} h ago`;
  } else {
    const d = Math.round(parsed.hoursOld / 24);
    ageStr = lang === 'ur' ? `${d} دن پہلے` : `${d} d ago`;
  }

  const label = lang === 'ur'
    ? `اپ ڈیٹ: ${day} ${mon} ${year}، ${hh}:${mm} PKT (${ageStr})`
    : `Updated ${day} ${mon} ${year}, ${hh}:${mm} PKT (${ageStr})`;

  return { ...parsed, label, ageStr };
}

export function applySyntheticHotSpell(geojson) {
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

export function restoreRealForecast(geojson, forecastData) {
  const cellsMap = forecastData.cells || {};
  geojson.features.forEach((feat) => {
    const p = feat.properties;
    const fc = cellsMap[p.cell_id];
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
