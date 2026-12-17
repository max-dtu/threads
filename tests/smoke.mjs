#!/usr/bin/env node
/**
 * Zero-dependency smoke test for Threads & Family Introductions.
 * Run:
 *   node tests/smoke.mjs          (local syntax + JSON + vouchers + locations checks)
 *   node tests/smoke.mjs --live   (also checks live Cloudflare Worker gates)
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const JS_FILES = [
  'config.js',
  'locations.js',
  'i18n.js',
  'crypto.js',
  'storage.js',
  'chain.js',
  'sync.js',
  'publish.js',
  'app.js',
  'directory.js',
  'intros.js',
  'circles.js',
  'sw.js',
  'relay/worker.js',
];

const JSON_FILES = [
  'manifest.json',
  'intros-manifest.webmanifest',
  'vouchers.json',
  'developers.json',
  'requests.json',
  'intros.json',
  'circles.json',
];

let failures = 0;
function ok(msg) {
  console.log(`✓ ${msg}`);
}
function fail(msg) {
  console.error(`✗ ${msg}`);
  failures += 1;
}

// 1. JS syntax checks
for (const file of JS_FILES) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    ok(`JS syntax OK: ${file}`);
  } catch (err) {
    fail(`JS syntax error in ${file}: ${err.stderr?.toString() || err.message}`);
  }
}

// 2. JSON & manifest validation
for (const file of JSON_FILES) {
  try {
    JSON.parse(fs.readFileSync(file, 'utf8'));
    ok(`JSON valid: ${file}`);
  } catch (err) {
    fail(`Invalid JSON in ${file}: ${err.message}`);
  }
}

// 3. vouchers.json integrity (no duplicate fingerprints, valid format)
try {
  const vData = JSON.parse(fs.readFileSync('vouchers.json', 'utf8'));
  const seen = new Set();
  for (const v of vData.vouchers || []) {
    const fp = String(v.fingerprint || '').trim().toLowerCase();
    if (!/^[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}$/.test(fp)) {
      fail(`Invalid fingerprint format in vouchers.json: "${v.fingerprint}"`);
    }
    if (seen.has(fp)) {
      fail(`Duplicate fingerprint in vouchers.json: "${fp}"`);
    }
    seen.add(fp);
  }
  ok(`vouchers.json verified (${seen.size} unique voucher(s))`);
} catch (err) {
  fail(`vouchers.json check failed: ${err.message}`);
}

// 4. locations.js completeness (100% of ISO_COUNTRIES have cities)
try {
  const src = fs.readFileSync('locations.js', 'utf8');
  const iso = eval(src.match(/const ISO_COUNTRIES = (\[[\s\S]*?\]);/)[1]);
  const cities = eval('(' + src.match(/const CITIES_BY_COUNTRY = (\{[\s\S]*?\n  \});/)[1] + ')');
  const missing = iso.filter((c) => !cities[c] || cities[c].length === 0);
  if (missing.length > 0) {
    fail(`locations.js missing cities for: ${missing.join(', ')}`);
  } else {
    ok(`locations.js complete (${iso.length} ISO countries, 0 missing cities)`);
  }
} catch (err) {
  fail(`locations.js check failed: ${err.message}`);
}

// 5. Optional live Cloudflare Worker checks
if (process.argv.includes('--live')) {
  const relay = 'https://threads-zk-relay.xthreads.workers.dev';
  for (const board of ['requests', 'circles', 'intros']) {
    try {
      const r = await fetch(`${relay}/board/${board}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = await r.json();
      if (!Array.isArray(d.items)) throw new Error('Missing items[]');
      ok(`Live GET /board/${board} (${d.items.length} items)`);
    } catch (err) {
      fail(`Live GET /board/${board} failed: ${err.message}`);
    }
  }
  try {
    const r = await fetch(`${relay}/board/intros`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        item: {
          id: 'smoke-test-fake',
          waliConfirmed: true,
          waliFingerprint: 'AAAA-BBBB-CCCC',
          coordinatorConfirmed: true,
          coordinatorFingerprint: 'FAKE-1111-2222',
        },
      }),
    });
    if (r.status === 403) {
      ok('Live POST /board/intros rejects unregistered voucher (HTTP 403)');
    } else {
      fail(`Expected HTTP 403 on fake voucher, got HTTP ${r.status}`);
    }
  } catch (err) {
    fail(`Live voucher gate check failed: ${err.message}`);
  }
}

if (failures > 0) {
  console.error(`\nSmoke test failed with ${failures} error(s).`);
  process.exit(1);
}
console.log('\nAll smoke checks passed!');
