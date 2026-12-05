#!/usr/bin/env node
/**
 * Reusable End-to-End Playwright QA Script for Pakistan-ThermoRail-Engine
 *
 * Usage:
 *   node scripts/qa_web_e2e.mjs [TARGET_URL]
 *   Default TARGET_URL: https://muhammadrohaankhan007.github.io/Pakistan-ThermoRail-Engine/
 *
 * Requires Playwright (`npm i -D playwright` or global playwright).
 */

import { createRequire } from 'module';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('playwright-core'));
}

const TARGET_URL =
  process.argv[2] || 'https://muhammadrohaankhan007.github.io/Pakistan-ThermoRail-Engine/';

const CORRIDORS = [
  { value: 'ml1_south', label: 'Karachi – Rohri (ML-1 South)' },
  { value: 'ml1_central', label: 'Rohri – Multan (ML-1 Central)' },
  { value: 'ml1_punjab', label: 'Multan – Lahore (ML-1 Punjab)' },
  { value: 'ml1_north', label: 'Lahore – Peshawar (ML-1 North)' },
  { value: 'quetta_sibi', label: 'Quetta – Sibi / Rohri' },
];

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function main() {
  const browser = await chromium.launch({
    headless: true,
    channel: 'chrome',
    args: ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const dataStatuses = {};

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('response', (res) => {
    const url = res.url();
    if (url.includes('forecast.json')) dataStatuses.forecast = res.status();
    if (url.includes('pk_rail_heat_v2.geojson')) dataStatuses.geojson = res.status();
  });

  console.log(`=== QA E2E Audit: ${TARGET_URL} ===`);
  await page.goto(TARGET_URL, { waitUntil: 'networkidle', timeout: 45000 });
  await page.waitForFunction(
    () => {
      const s = document.getElementById('status-line')?.textContent || '';
      return s.includes('787/787') && s.includes('segments');
    },
    { timeout: 30000 }
  );

  // 1. Console, Network & Header Verification
  assert(consoleErrors.length === 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert(pageErrors.length === 0, `Page errors: ${pageErrors.join('; ')}`);
  assert(dataStatuses.forecast === 200, `forecast.json HTTP ${dataStatuses.forecast}`);
  assert(dataStatuses.geojson === 200, `pk_rail_heat_v2.geojson HTTP ${dataStatuses.geojson}`);

  const headerTag = (await page.locator('.header-tag').textContent())?.trim();
  assert(headerTag === 'ALL-PAKISTAN ERA5 (787/787)', `Unexpected header tag: ${headerTag}`);
  console.log('[PASS] 1. Console (0 errors), Network (200), Header (787/787)');

  // 2. Dual-Mode & Tier Filter Interactions (Normal + DEMO HOT)
  const checkSummarySum = async () => {
    const pcts = await page.locator('#tier-summary tbody tr td:last-child').allTextContents();
    const sum = pcts.reduce((acc, s) => acc + parseFloat(s.replace('%', '')), 0);
    assert(sum >= 99.5 && sum <= 100.5, `Summary share sum out of bounds: ${sum}%`);
    return sum;
  };

  await checkSummarySum();
  const fcLabels = await page.locator('#tier-filter-list .filter-label').allTextContents();
  assert(fcLabels.includes('Strong Anomaly') && fcLabels.includes('Near Normal'), `Forecast labels: ${fcLabels}`);

  await page.click('#btn-rail-temp');
  await checkSummarySum();
  const railLabels = await page.locator('#tier-filter-list .filter-label').allTextContents();
  assert(
    railLabels.some((l) => l.includes('Critical CWR Stress')) &&
      railLabels.some((l) => l.includes('Normal Thermal')),
    `Rail temp labels: ${railLabels}`
  );

  // Uncheck / recheck tier checkboxes in both modes
  await page.locator('#tier-filter-list input[type="checkbox"]').last().uncheck();
  await page.click('#btn-forecast');
  await page.locator('#tier-filter-list input[type="checkbox"]').last().uncheck();
  await page.locator('#tier-filter-list input[type="checkbox"]').last().check();
  await page.click('#btn-rail-temp');
  await page.locator('#tier-filter-list input[type="checkbox"]').last().check();
  await page.click('#btn-forecast');

  // DEMO HOT mode transitions
  await page.click('#demo-toggle-btn');
  const demoBadgeVisible = await page.locator('#demo-badge').isVisible();
  assert(demoBadgeVisible, 'DEMO badge should be visible');
  await page.click('#btn-rail-temp');
  const demoRailPcts = await page.locator('#tier-summary tbody tr td:last-child').allTextContents();
  assert(parseFloat(demoRailPcts[0]) > 0, `Expected non-zero Critical CWR in DEMO HOT, got ${demoRailPcts}`);
  await page.click('#btn-forecast');
  await page.click('#demo-toggle-btn'); // EXIT DEMO
  assert(!(await page.locator('#demo-badge').isVisible()), 'DEMO badge should hide after EXIT DEMO');
  await page.waitForTimeout(800);
  console.log('[PASS] 2. Dual-Mode, Tier Checkboxes & DEMO HOT transitions');

  // 3. Corridor Quick-Jump & Multi-Region Segment Popups
  for (const corr of CORRIDORS) {
    await page.selectOption('#corridor-jump', corr.value);
    await page.waitForTimeout(1100);
    await page.waitForFunction(() => window.map && !window.map.isMoving(), { timeout: 10000 });
    await page.waitForTimeout(450);
    const clicked = await page.evaluate(() => {
      const m = window.map;
      if (!m) return null;
      const center = m.getCenter();
      const canvas = m.getCanvas();
      const rect = canvas.getBoundingClientRect();
      // Query features inside the clear central map area (away from sidebar & HUD)
      const feats = m.queryRenderedFeatures(
        [[410, 85], [rect.width - 60, rect.height - 110]],
        { layers: ['rail-lines-solid'] }
      );
      if (!feats.length) return null;
      let best = null;
      let bestDist = Infinity;
      for (const f of feats) {
        const coords = f.geometry.type === 'LineString' ? f.geometry.coordinates : f.geometry.coordinates[0];
        if (!coords || coords.length === 0) continue;
        const i = Math.floor((coords.length - 1) / 2);
        const a = coords[i];
        const b = coords[Math.min(i + 1, coords.length - 1)];
        const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const pt = m.project(mid);
        // Verify point actually hits rail-lines-solid at this screen pixel
        if (pt.x < 410 || pt.x > rect.width - 60 || pt.y < 85 || pt.y > rect.height - 110) continue;
        const hits = m.queryRenderedFeatures([pt.x, pt.y], { layers: ['rail-lines-solid'] });
        if (!hits.length) continue;
        const d = Math.hypot(mid[0] - center.lng, mid[1] - center.lat);
        if (d < bestDist) {
          bestDist = d;
          best = { f: hits[0], pt };
        }
      }
      if (!best) return null;
      return {
        x: rect.left + best.pt.x,
        y: rect.top + best.pt.y,
        cell_id: best.f.properties.cell_id,
        center: [Number(center.lat.toFixed(2)), Number(center.lng.toFixed(2))],
      };
    });
    assert(clicked, `No rendered rail feature found in ${corr.label}`);
    await page.mouse.click(clicked.x, clicked.y);
    await page.waitForSelector('.maplibregl-popup-content', { timeout: 5000 });
    await page.waitForTimeout(950);
    await page.waitForFunction(() => window.map && !window.map.isMoving(), { timeout: 10000 });
    const text = await page.locator('.maplibregl-popup-content').textContent();
    assert(text.includes('1991–2020 ERA5 Climatology'), `Missing ERA5 badge in ${corr.label}`);
    assert(!text.includes('Fallback'), `Unexpected Fallback badge in ${corr.label}`);
    assert(!text.includes('Daily Mean Z-Score:N/A'), `N/A Z-score in ${corr.label}`);
    assert(text.includes('Peak Rail Steel Temp:'), `Missing Peak Rail Steel Temp in ${corr.label}`);
    assert(text.includes('CWR Neutral Margin (vs 40°C):'), `Missing CWR Neutral Margin in ${corr.label}`);
    assert(
      text.includes('Statistical anomaly relative to 1991–2020 normal') &&
        text.includes('Modeled rail steel proxy'),
      `Missing disclaimers in ${corr.label}`
    );
    const zMatch = text.match(/Daily Mean Z-Score:\s*([+-]?\d+\.\d+\s*σ)/);
    const trMatch = text.match(/Peak Rail Steel Temp:\s*(\d+\.\d+\s*°C)/);
    const nmMatch = text.match(/CWR Neutral Margin \(vs 40°C\):\s*([+-]?\d+\.\d+\s*°C)/);
    await page.click('.maplibregl-popup-close-button');
    console.log(
      `  [PASS] ${corr.label} | center=${JSON.stringify(clicked.center)} | cell=${clicked.cell_id} | ` +
        `Z=${zMatch?.[1] || '?'} | T_rail=${trMatch?.[1] || '?'} | Margin=${nmMatch?.[1] || '?'}`
    );
  }

  // 4. Mobile 390x844 Responsiveness
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  await page.click('#sidebar-collapse-btn');
  assert(await page.locator('#sidebar-expand-btn').isVisible(), 'Expand button should be visible');
  await page.click('#sidebar-expand-btn');
  assert(await page.locator('#sidebar').isVisible(), 'Sidebar should re-expand');

  const selectBox = await page.locator('#corridor-jump').boundingBox();
  assert(selectBox && selectBox.x >= 0 && selectBox.x + selectBox.width <= 390, 'Corridor dropdown overflows 390px');

  await page.click('#sidebar-collapse-btn');
  await page.waitForTimeout(400);
  const mobClick = await page.evaluate(() => {
    const m = window.map;
    const rect = m.getCanvas().getBoundingClientRect();
    const feats = m.queryRenderedFeatures([[30, 80], [360, 680]], { layers: ['rail-lines-solid'] });
    for (const f of feats) {
      const coords = f.geometry.type === 'LineString' ? f.geometry.coordinates : f.geometry.coordinates[0];
      if (!coords || coords.length === 0) continue;
      const i = Math.floor((coords.length - 1) / 2);
      const a = coords[i];
      const b = coords[Math.min(i + 1, coords.length - 1)];
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const pt = m.project(mid);
      if (pt.x < 30 || pt.x > 360 || pt.y < 80 || pt.y > 680) continue;
      const hits = m.queryRenderedFeatures([pt.x, pt.y], { layers: ['rail-lines-solid'] });
      if (hits.length) return { x: rect.left + pt.x, y: rect.top + pt.y };
    }
    return null;
  });
  if (mobClick) {
    await page.mouse.click(mobClick.x, mobClick.y);
    await page.waitForSelector('.maplibregl-popup-content', { timeout: 5000 });
    await page.waitForTimeout(950);
    await page.waitForFunction(() => window.map && !window.map.isMoving(), { timeout: 10000 });
    const popBox = await page.locator('.maplibregl-popup').boundingBox();
    assert(popBox && popBox.x >= 0 && popBox.x + popBox.width <= 390, `Popup overflows 390px: ${JSON.stringify(popBox)}`);
  }
  console.log('[PASS] 4. Mobile (390x844) drawer collapse/expand & popup fit');

  // 5. Dedicated Operations Dashboard Page (Top 5/10, Sync Now, DEMO HOT) -> Map 3D Zone Focus Handoff
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(300);
  await page.click('#nav-dashboard');
  await page.waitForURL('**/dashboard.html*', { timeout: 10000 });
  await page.waitForSelector('#dash-ranking-tbody tr', { timeout: 15000 });
  assert((await page.locator('#dash-ranking-tbody tr').count()) === 5, 'Default Top 5 should render 5 rows');

  await page.click('#btn-top-10');
  assert((await page.locator('#dash-ranking-tbody tr').count()) === 10, 'Top 10 should render 10 rows');
  await page.click('#btn-top-5');

  // Test manual Sync Now re-fetch on Dashboard page
  const syncRespPromise = page.waitForResponse((r) => r.url().includes('forecast.json?t=') && r.status() === 200);
  await page.click('#dashboard-sync-btn');
  await syncRespPromise;

  // Test DEMO HOT + Rail Temp (T_rail) sync on Dashboard page
  await page.click('#demo-toggle-btn');
  await page.click('#btn-rail-temp');
  const critCountDemo = parseInt((await page.locator('#kpi-critical-val').textContent()) || '0', 10);
  assert(critCountDemo > 0, `Expected non-zero Critical CWR cells in DEMO HOT, got ${critCountDemo}`);

  // Test Focus 3D -> Map page deep-link handoff + 3D extrusion + pitch + HUD + Reset 3D View
  await page.locator('#dash-ranking-tbody .focus-3d-btn').first().click();
  await page.waitForURL('**/?focus_cell=*', { timeout: 10000 });
  await page.waitForSelector('#zone-focus-hud', { state: 'visible', timeout: 15000 });
  await page.waitForTimeout(1300);
  await page.waitForFunction(() => window.map && !window.map.isMoving(), { timeout: 10000 });
  const state3D = await page.evaluate(() => {
    const m = window.map;
    const srcFeats = m.querySourceFeatures('focus-zone-3d-source').length;
    const renderedOutline = m.queryRenderedFeatures({ layers: ['focus-zone-3d-outline'] }).length;
    const hasExtrusionLayer = Boolean(m.getLayer('focus-zone-3d-extrusion'));
    return { pitch: m.getPitch(), zoom: m.getZoom(), srcFeats, renderedOutline, hasExtrusionLayer };
  });
  assert(state3D.pitch > 40, `Expected pitched 3D camera (>40 deg), got ${state3D.pitch}`);
  assert(state3D.hasExtrusionLayer && (state3D.srcFeats > 0 || state3D.renderedOutline > 0), `Expected 3D zone features, got ${JSON.stringify(state3D)}`);

  await page.click('#reset-3d-btn');
  await page.waitForTimeout(1100);
  await page.waitForFunction(() => window.map && !window.map.isMoving(), { timeout: 10000 });
  const resetState = await page.evaluate(() => {
    const m = window.map;
    const srcFeats = m.querySourceFeatures('focus-zone-3d-source').length;
    const renderedOutline = m.queryRenderedFeatures({ layers: ['focus-zone-3d-outline'] }).length;
    return { pitch: m.getPitch(), srcFeats, renderedOutline };
  });
  assert(resetState.pitch < 5, `Expected pitch reset near 0, got ${resetState.pitch}`);
  assert(resetState.srcFeats === 0 && resetState.renderedOutline === 0, `Expected 3D zone cleared, got ${JSON.stringify(resetState)}`);
  assert(!(await page.locator('#zone-focus-hud').isVisible()), '3D Zone Focus HUD should hide after reset');

  await page.click('#demo-toggle-btn'); // EXIT DEMO
  console.log(
    `[PASS] 5. Dedicated Dashboard Page (Top 5/10, Sync Now, DEMO CWR=${critCountDemo} crit) -> ` +
      `Map 3D Focus Handoff (pitch=${state3D.pitch.toFixed(1)}°, reset=${resetState.pitch.toFixed(1)}°)`
  );

  await browser.close();
  console.log('=== ALL QA E2E CHECKS PASSED ===');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
