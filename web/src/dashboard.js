/**
 * Dedicated Operational Risk Dashboard Page Controller (`dashboard.html`)
 * Shares active mode, DEMO HOT state, EN/Urdu RTL preference, and auth session with Map View (`index.html`).
 */

import { TRANSLATIONS, applyDocumentDirection, getStoredLang, setStoredLang } from './i18n.js';
import { initOpsConsole, recordAuthorizedActivity } from './opsConsole.js';
import {
  FORECAST_TIERS,
  HISTORICAL_TIERS,
  MODE_NAMES,
  RAIL_STRESS_TIERS,
  TIER_META,
  applySyntheticHotSpell,
  escapeHtml,
  formatForecastFreshness,
  getStoredDemo,
  getStoredMode,
  restoreRealForecast,
  setStoredDemo,
  setStoredMode,
} from './sharedState.js';

let activeProp = getStoredMode();
let isDemoMode = getStoredDemo();
let activeLang = getStoredLang();
let rankLimit = 5;
let rawGeojsonData = null;
let rawForecastData = null;

function t(key) {
  return (TRANSLATIONS[activeLang] && TRANSLATIONS[activeLang][key]) || TRANSLATIONS.en[key] || key;
}

function tTier(tierKey) {
  return TRANSLATIONS[activeLang]?.tiers?.[tierKey] || TIER_META[tierKey]?.label || tierKey;
}

function getActiveTierList() {
  if (activeProp === 'forecast_tier') return FORECAST_TIERS;
  if (activeProp === 'rail_stress_tier') return RAIL_STRESS_TIERS;
  return HISTORICAL_TIERS;
}

function updateTimestampAndStaleness(rawTs) {
  const timeEl = document.getElementById('dash-sync-time');
  const staleBanner = document.getElementById('staleness-banner');
  const parsed = formatForecastFreshness(rawTs, activeLang);
  if (!parsed) return;
  if (timeEl) timeEl.textContent = parsed.label;
  if (staleBanner) {
    if (parsed.hoursOld > 48) {
      staleBanner.textContent = `Forecast data may be out of date (updated ${Math.round(parsed.hoursOld)} h ago).`;
      staleBanner.style.display = 'block';
    } else {
      staleBanner.textContent = '';
      staleBanner.style.display = 'none';
    }
  }
}

function renderDashboardPage() {
  if (!rawGeojsonData || !rawForecastData) return;

  // Aggregate features by cell_id
  const cellMap = new globalThis.Map();
  const tierKm = {};
  let totalKm = 0;

  for (const feat of rawGeojsonData.features) {
    const p = feat.properties;
    const km = Number(p.length_km) || 0;
    const defaultTier = activeProp === 'rail_stress_tier' ? 'normal_thermal' : (activeProp === 'forecast_tier' ? 'near_normal' : 'moderate');
    const tier = p[activeProp] || defaultTier;
    tierKm[tier] = (tierKm[tier] || 0) + km;
    totalKm += km;

    const cid = p.cell_id || `way_${p.osm_id}`;
    const existing = cellMap.get(cid);
    if (!existing) {
      cellMap.set(cid, {
        cell_id: cid,
        feature: feat,
        corridor: p.name || `Rail Zone ${cid}`,
        hasNamed: Boolean(p.name),
        totalKm: km,
      });
    } else {
      existing.totalKm += km;
      if (!existing.hasNamed && p.name) {
        existing.corridor = p.name;
        existing.hasNamed = true;
        existing.feature = feat;
      }
    }
  }

  const cells = Array.from(cellMap.values());
  const criticalTiers = new Set(['strong_anomaly', 'critical_cwr_stress', 'extreme']);
  const highTiers = new Set(['elevated_anomaly', 'high_cwr_stress', 'high']);

  let critCells = 0;
  let critKm = 0;
  let highCells = 0;
  let highKm = 0;
  let peakVal = -Infinity;
  let peakDisplay = '—';
  let peakSub = `${cells.length} cells`;

  const scored = cells.map((item) => {
    const p = item.feature.properties;
    const defaultTier = activeProp === 'rail_stress_tier' ? 'normal_thermal' : (activeProp === 'forecast_tier' ? 'near_normal' : 'moderate');
    const tier = p[activeProp] || defaultTier;
    const tierCode = TIER_META[tier]?.code ?? 4;

    let numericMetric = -999;
    if (activeProp === 'rail_stress_tier') {
      numericMetric = p.peak_rail_temp_c != null ? Number(p.peak_rail_temp_c) : -999;
    } else if (activeProp === 'forecast_tier') {
      numericMetric = p.forecast_z != null ? Number(p.forecast_z) : -999;
    } else if (activeProp === 'tier_air') {
      numericMetric = p.air_p95_c != null ? Number(p.air_p95_c) : -999;
    } else if (activeProp === 'tier_soil') {
      numericMetric = p.soil_p95_c != null ? Number(p.soil_p95_c) : -999;
    } else {
      numericMetric = p.heat_score != null ? Number(p.heat_score) : (p.air_p95_c != null ? Number(p.air_p95_c) : -999);
    }

    if (criticalTiers.has(tier)) {
      critCells += 1;
      critKm += item.totalKm;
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

    return { ...item, tier, tierCode, numericMetric };
  });

  scored.sort((a, b) => (a.tierCode !== b.tierCode ? a.tierCode - b.tierCode : b.numericMetric - a.numericMetric));

  // Snapshot / simulation badge & KPIs
  const syncBadge = document.getElementById('dash-sync-badge');
  if (syncBadge) {
    syncBadge.textContent = isDemoMode ? t('demoOverride') : t('liveSynced');
    syncBadge.classList.toggle('demo', isDemoMode);
  }
  const simBanner = document.getElementById('demo-badge');
  if (simBanner) {
    simBanner.textContent = t('simBannerText');
    simBanner.style.display = isDemoMode ? 'block' : 'none';
  }
  const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
  const totalCellsCount = rawForecastData.metadata?.total_cells || cells.length;
  const fallbackCellsCount = rawForecastData.metadata?.engine_counts?.fallback ?? 0;
  setTxt('dash-coverage-pill', `${totalCellsCount - fallbackCellsCount} of ${totalCellsCount} cells • ${rawGeojsonData.features.length.toLocaleString()} segments`);
  setTxt('kpi-uptime-val', `${totalCellsCount - fallbackCellsCount} of ${totalCellsCount}`);
  setTxt('kpi-uptime-sub', `cells have ERA5 baseline (${fallbackCellsCount} fallback)`);

  if (activeProp === 'rail_stress_tier') {
    setTxt('kpi-critical-label', tTier('critical_cwr_stress'));
    setTxt('kpi-high-label', tTier('high_cwr_stress'));
    setTxt('kpi-peak-label', 'Peak T_rail (modeled)');
  } else if (activeProp === 'forecast_tier') {
    setTxt('kpi-critical-label', tTier('strong_anomaly'));
    setTxt('kpi-high-label', tTier('elevated_anomaly'));
    setTxt('kpi-peak-label', 'Peak Z-score (modeled)');
  } else {
    setTxt('kpi-critical-label', tTier('extreme'));
    setTxt('kpi-high-label', tTier('high'));
    setTxt('kpi-peak-label', activeProp === 'tier_air' ? 'Peak Air P95' : (activeProp === 'tier_soil' ? 'Peak Ground P95' : 'Peak Combined Score (0–1)'));
  }
  setTxt('kpi-critical-val', String(critCells));
  setTxt('kpi-critical-sub', `${critKm.toFixed(1)} km`);
  setTxt('kpi-high-val', String(highCells));
  setTxt('kpi-high-sub', `${highKm.toFixed(1)} km`);
  setTxt('kpi-peak-val', peakDisplay);
  setTxt('kpi-peak-sub', peakSub);
  setTxt('active-mode-label', MODE_NAMES[activeProp] || activeProp);

  const fallbackNote = document.getElementById('dash-cool-fallback-note');
  if (fallbackNote) fallbackNote.style.display = critCells + highCells === 0 ? 'block' : 'none';

  // Render Top 5 / Top 10 Table
  const tbody = document.getElementById('dash-ranking-tbody');
  if (tbody) {
    const slice = scored.slice(0, rankLimit);
    tbody.innerHTML = slice
      .map((entry, idx) => {
        const p = entry.feature.properties;
        const meta = TIER_META[entry.tier] || { short: entry.tier, color: '#475569' };
        const meanStr = p.forecast_mean_c != null ? `${Number(p.forecast_mean_c).toFixed(1)}°C` : '—';
        const maxStr = p.forecast_max_c != null ? `${Number(p.forecast_max_c).toFixed(1)}°C` : '—';
        const zStr = p.forecast_z != null ? `${Number(p.forecast_z) >= 0 ? '+' : ''}${Number(p.forecast_z).toFixed(2)} σ` : '—';
        const trStr = p.peak_rail_temp_c != null ? `${Number(p.peak_rail_temp_c).toFixed(1)}°C` : '—';
        const focusUrl = `./?focus_cell=${encodeURIComponent(entry.cell_id)}&mode=${encodeURIComponent(activeProp)}&demo=${isDemoMode ? '1' : '0'}`;
        return `
          <tr>
            <td class="ops-mono"><strong>#${idx + 1}</strong></td>
            <td><strong>${escapeHtml(entry.corridor)}</strong></td>
            <td class="ops-mono">${escapeHtml(entry.cell_id)}${p.grid_point_id ? ` <span class="ops-sub">(${escapeHtml(p.grid_point_id)})</span>` : ''}</td>
            <td><span class="rank-tier-pill" style="background-color: ${meta.color};">${escapeHtml(tTier(entry.tier))}</span></td>
            <td class="col-num">${meanStr} / ${maxStr}</td>
            <td class="col-num"><strong>${zStr}</strong></td>
            <td class="col-num" title="Modeled estimate of peak rail-head steel temperature">${trStr}</td>
            <td class="col-num">${entry.totalKm.toFixed(1)} km</td>
            <td><a class="focus-3d-btn" href="${focusUrl}">${escapeHtml(t('focus3D'))} →</a></td>
          </tr>
        `;
      })
      .join('');
  }

  // Render Network Exposure Summary Table
  const summaryEl = document.getElementById('tier-summary');
  if (summaryEl) {
    const tiers = getActiveTierList();
    const rows = tiers
      .map((tk) => {
        const meta = TIER_META[tk] || { color: '#475569' };
        const km = tierKm[tk] || 0;
        const pct = totalKm > 0 ? ((km / totalKm) * 100).toFixed(1) : '0.0';
        return `
          <tr>
            <td><span class="color-swatch" style="background-color:${meta.color};display:inline-block;vertical-align:middle;margin-right:6px;"></span>${escapeHtml(tTier(tk))}</td>
            <td class="col-num">${km.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km</td>
            <td class="col-num">${pct}%</td>
          </tr>`;
      })
      .join('');
    summaryEl.innerHTML = `
      <table class="data-table">
        <thead><tr><th>Relative Band</th><th class="col-num">Track Length</th><th class="col-num">Network Share</th></tr></thead>
        <tbody>${rows}</tbody>
        <tfoot><tr><th>Total</th><th class="col-num">${totalKm.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km</th><th class="col-num">100.0%</th></tr></tfoot>
      </table>`;
  }
}

function applyLanguage(lang) {
  activeLang = lang === 'ur' ? 'ur' : 'en';
  setStoredLang(activeLang);
  applyDocumentDirection(activeLang);
  const langBtn = document.getElementById('lang-toggle-btn');
  if (langBtn) langBtn.textContent = activeLang === 'ur' ? 'EN' : 'اردو';
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (key) el.textContent = t(key);
  });
  const demoBtn = document.getElementById('demo-toggle-btn');
  if (demoBtn) demoBtn.textContent = isDemoMode ? t('exitDemo') : t('demoHot');
  const syncBtn = document.getElementById('dashboard-sync-btn');
  if (syncBtn && !syncBtn.disabled) syncBtn.textContent = t('syncNow');
  if (rawForecastData?.metadata?.generated_at) {
    updateTimestampAndStaleness(rawForecastData.metadata.generated_at);
  }
  renderDashboardPage();
}

async function checkOpsHealth() {
  const mini = document.getElementById('dash-ops-mini-status');
  const apiBase = (import.meta.env.VITE_OPS_API_URL || 'http://127.0.0.1:8787').replace(/\/$/, '');
  try {
    const r = await fetch(`${apiBase}/api/health`);
    if (!r.ok) throw new Error('offline');
    await r.json();
    if (mini) {
      mini.textContent = 'Local SQLite Connected';
      mini.className = 'ops-status-pill online';
    }
  } catch {
    if (mini) {
      mini.textContent = 'Static Mode (Local DB Offline)';
      mini.className = 'ops-status-pill offline';
    }
  }
}

async function bootDashboard() {
  // Sync initial UI button active states
  document.querySelectorAll('.dash-mode-tabs .toggle-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.prop === activeProp);
  });
  const demoBtn = document.getElementById('demo-toggle-btn');
  if (demoBtn && isDemoMode) {
    demoBtn.classList.add('active');
    demoBtn.textContent = t('exitDemo');
  }

  const [gjResp, fcResp] = await Promise.all([
    fetch(`${import.meta.env.BASE_URL}data/pk_rail_heat_v2.geojson`),
    fetch(`${import.meta.env.BASE_URL}data/forecast.json`, { cache: 'no-store' }),
  ]);
  rawGeojsonData = await gjResp.json();
  rawForecastData = await fcResp.json();

  if (isDemoMode) applySyntheticHotSpell(rawGeojsonData);
  else restoreRealForecast(rawGeojsonData, rawForecastData);

  updateTimestampAndStaleness(rawForecastData.metadata?.generated_at);
  applyLanguage(activeLang);
  initOpsConsole();
  checkOpsHealth();

  // Mode toggle listeners
  document.querySelectorAll('.dash-mode-tabs .toggle-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.prop;
      if (!next || next === activeProp) return;
      activeProp = next;
      setStoredMode(activeProp);
      document.querySelectorAll('.dash-mode-tabs .toggle-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      renderDashboardPage();
      recordAuthorizedActivity('MODE_SWITCH', activeProp, 'Dashboard mode switch');
    });
  });

  // Top 5 / Top 10 listeners
  document.querySelectorAll('.rank-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      rankLimit = Number(btn.dataset.limit) || 5;
      document.querySelectorAll('.rank-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      renderDashboardPage();
    });
  });

  // DEMO HOT listener
  if (demoBtn) {
    demoBtn.addEventListener('click', () => {
      isDemoMode = !isDemoMode;
      setStoredDemo(isDemoMode);
      if (isDemoMode) {
        applySyntheticHotSpell(rawGeojsonData);
        demoBtn.classList.add('active');
        demoBtn.textContent = t('exitDemo');
      } else {
        restoreRealForecast(rawGeojsonData, rawForecastData);
        demoBtn.classList.remove('active');
        demoBtn.textContent = t('demoHot');
      }
      renderDashboardPage();
      recordAuthorizedActivity('DEMO_HOT_TOGGLE', isDemoMode ? 'DEMO_ON' : 'DEMO_OFF', 'Dashboard toggle');
    });
  }

  // Sync Now listener
  const syncBtn = document.getElementById('dashboard-sync-btn');
  if (syncBtn) {
    syncBtn.addEventListener('click', async () => {
      syncBtn.disabled = true;
      syncBtn.textContent = 'Syncing...';
      try {
        const resp = await fetch(`${import.meta.env.BASE_URL}data/forecast.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        rawForecastData = await resp.json();
        if (isDemoMode) applySyntheticHotSpell(rawGeojsonData);
        else restoreRealForecast(rawGeojsonData, rawForecastData);
        updateTimestampAndStaleness(rawForecastData.metadata?.generated_at);
        renderDashboardPage();
        recordAuthorizedActivity('FORECAST_SYNC', 'forecast.json', `Dashboard sync: ${rawForecastData.metadata?.generated_at || ''}`);
        syncBtn.textContent = 'Synced ✓';
      } catch {
        syncBtn.textContent = 'Sync Failed';
      } finally {
        setTimeout(() => {
          syncBtn.textContent = t('syncNow');
          syncBtn.disabled = false;
        }, 1200);
      }
    });
  }

  // Language switcher
  document.getElementById('lang-toggle-btn')?.addEventListener('click', () => {
    applyLanguage(activeLang === 'en' ? 'ur' : 'en');
  });

  // Quick-open Governance Console tabs
  const openOpsTab = (tab) => {
    document.getElementById('ops-console-toggle-btn')?.click();
    setTimeout(() => document.querySelector(`.ops-tab-btn[data-tab="${tab}"]`)?.click(), 80);
  };
  document.getElementById('quick-open-audit')?.addEventListener('click', () => openOpsTab('audit'));
  document.getElementById('quick-open-activity')?.addEventListener('click', () => openOpsTab('activity'));
  document.getElementById('quick-open-uptime')?.addEventListener('click', () => openOpsTab('uptime'));
}

bootDashboard();
