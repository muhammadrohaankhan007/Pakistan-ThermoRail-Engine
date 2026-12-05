/**
 * Build-time GeoJSON trimmer for public web delivery.
 * Reads `web/public/data/pk_rail_heat_v2.geojson` (untouched source) and writes
 * `web/public/data/pk_rail_heat_v2_public.geojson` with:
 *   - Coordinates rounded to 5 decimal places (~1.1 m precision)
 *   - Only properties actually read by the front-end UI
 *   - Exact verification that segment count, total track km, and tier shares are unchanged.
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_CODE_DIR = path.resolve(__dirname, '../src');
const DATA_DIR = path.resolve(__dirname, '../public/data');
const SRC_PATH = path.join(DATA_DIR, 'pk_rail_heat_v2.geojson');
const OUT_PATH = path.join(DATA_DIR, 'pk_rail_heat_v2_public.geojson');

const KEEP_PROPS = [
  'osm_id',
  'name',
  'usage',
  'confidence',
  'piece',
  'length_km',
  'lat',
  'lon',
  'cell_lat',
  'cell_lon',
  'cell_id',
  'air_p95_c',
  'soil_p95_c',
  'heat_score',
  'tier_air',
  'tier_soil',
  'tier_rank',
];

function collectUiReferencedFields(srcDir) {
  const fields = new Set(['tier_rank', 'tier_air', 'tier_soil']);
  for (const entry of fs.readdirSync(srcDir)) {
    if (!entry.endsWith('.js')) continue;
    const text = fs.readFileSync(path.join(srcDir, entry), 'utf8');
    for (const m of text.matchAll(/\b(?:p|props|fp|properties)\.([a-zA-Z0-9_]+)\b/g)) {
      fields.add(m[1]);
    }
    for (const m of text.matchAll(/['"]get['"],\s*['"]([a-zA-Z0-9_]+)['"]/g)) {
      fields.add(m[1]);
    }
  }
  return fields;
}

function roundCoords(coords) {
  if (!Array.isArray(coords)) return coords;
  if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
    return [Math.round(coords[0] * 1e5) / 1e5, Math.round(coords[1] * 1e5) / 1e5];
  }
  return coords.map(roundCoords);
}

function summarize(geojson) {
  let totalKm = 0;
  const rankKm = { extreme: 0, high: 0, elevated: 0, moderate: 0 };
  for (const f of geojson.features) {
    const km = Number(f.properties.length_km) || 0;
    totalKm += km;
    const t = f.properties.tier_rank;
    if (t && rankKm[t] !== undefined) rankKm[t] += km;
  }
  return {
    count: geojson.features.length,
    totalKm: Number(totalKm.toFixed(1)),
    shares: Object.fromEntries(
      Object.entries(rankKm).map(([k, v]) => [k, Number(((v / totalKm) * 100).toFixed(1))])
    ),
  };
}

const rawBuf = fs.readFileSync(SRC_PATH);
const src = JSON.parse(rawBuf.toString('utf8'));
const beforeSummary = summarize(src);

// Scan web/src/*.js for every p.<field> / properties.<field> / ['get', '<field>'] and activeProp
const srcKeys = new Set();
for (const f of src.features) {
  for (const k of Object.keys(f.properties || {})) srcKeys.add(k);
}
const uiReferenced = collectUiReferencedFields(SRC_CODE_DIR);
const requiredFromSource = [...uiReferenced].filter((k) => srcKeys.has(k)).sort();
const keepSet = new Set(KEEP_PROPS);
const missingRequired = requiredFromSource.filter((k) => !keepSet.has(k));
if (missingRequired.length > 0) {
  throw new Error(
    `Prebuild failed: UI reads source GeoJSON properties missing from KEEP_PROPS: ${missingRequired.join(', ')}`
  );
}

const trimmed = {
  type: 'FeatureCollection',
  features: src.features.map((feat) => {
    const p = feat.properties || {};
    const outProps = {};
    for (const k of KEEP_PROPS) {
      if (p[k] !== undefined && p[k] !== null) {
        if (k === 'lat' || k === 'lon') {
          outProps[k] = Math.round(Number(p[k]) * 1e5) / 1e5;
        } else {
          outProps[k] = p[k];
        }
      }
    }
    return {
      type: 'Feature',
      properties: outProps,
      geometry: {
        type: feat.geometry.type,
        coordinates: roundCoords(feat.geometry.coordinates),
      },
    };
  }),
};

const outStr = JSON.stringify(trimmed);
fs.writeFileSync(OUT_PATH, outStr, 'utf8');

const afterSummary = summarize(trimmed);
if (
  beforeSummary.count !== afterSummary.count ||
  beforeSummary.totalKm !== afterSummary.totalKm ||
  JSON.stringify(beforeSummary.shares) !== JSON.stringify(afterSummary.shares)
) {
  throw new Error(`Trim verification mismatch! Before=${JSON.stringify(beforeSummary)} After=${JSON.stringify(afterSummary)}`);
}

const outBuf = Buffer.from(outStr, 'utf8');
const srcGz = zlib.gzipSync(rawBuf, { level: 9 }).length;
const outGz = zlib.gzipSync(outBuf, { level: 9 }).length;

console.log(JSON.stringify({
  verified: true,
  checkedUiSourceFields: requiredFromSource,
  missingRequiredFields: missingRequired,
  segments: afterSummary.count,
  totalKm: afterSummary.totalKm,
  tierRankSharesPct: afterSummary.shares,
  sourceRawBytes: rawBuf.length,
  sourceGzip9Bytes: srcGz,
  trimmedRawBytes: outBuf.length,
  trimmedGzip9Bytes: outGz,
  rawReductionPct: Number((((rawBuf.length - outBuf.length) / rawBuf.length) * 100).toFixed(1)),
  gzip9ReductionPct: Number((((srcGz - outGz) / srcGz) * 100).toFixed(1)),
}, null, 2));
