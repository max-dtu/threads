#!/usr/bin/env node
/**
 * Zero-dependency cache-busting & Service Worker asset sync tool.
 * Keeps sw.js CACHE_NAME and all local .js/.css ?v=NNN query strings in
 * index.html, directory.html, and intros.html aligned.
 *
 * Usage:
 *   node scripts/bump-version.mjs --check       (exit 1 on any drift)
 *   node scripts/bump-version.mjs --set <NNN>   (align everything to vNNN)
 *   node scripts/bump-version.mjs --bump        (increment current CACHE_NAME by 1)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..');
const HTML_FILES = ['index.html', 'directory.html', 'intros.html', 'node-lang/playground.html'];
const SW_PATH = path.join(ROOT_DIR, 'sw.js');

function readSwInfo() {
  const swSrc = fs.readFileSync(SW_PATH, 'utf8');
  const cacheMatch = swSrc.match(/const\s+CACHE_NAME\s*=\s*'threads-pwa-v(\d+)';/);
  if (!cacheMatch) {
    throw new Error("Could not find CACHE_NAME = 'threads-pwa-vNNN' in sw.js");
  }
  const version = Number(cacheMatch[1]);
  const assetsMatch = swSrc.match(/const\s+ASSETS\s*=\s*\[([\s\S]*?)\];/);
  const assets = new Set();
  if (assetsMatch) {
    for (const m of assetsMatch[1].matchAll(/'(\.\/[^']+)'/g)) {
      assets.add(m[1].replace(/^\.\//, ''));
    }
  }
  return { swSrc, version, assets };
}

function isLocalAsset(url) {
  if (!url) return false;
  if (/^(https?:|data:|blob:|\/\/)/i.test(url)) return false;
  return true;
}

function stripQuery(url) {
  return String(url || '').split('?')[0].split('#')[0].replace(/^\.\//, '');
}

const ASSET_TAG_RE = /(<(?:script\b[^>]*?\bsrc|link\b[^>]*?\bstylesheet[^>]*?\bhref)=")([^"]+)(")/gi;
const LINK_TAG_RE = /(<link\b[^>]*\bhref=")([^"]+\.css(?:\?[^"]*)?)(")/gi;
const SCRIPT_TAG_RE = /(<script\b[^>]*\bsrc=")([^"]+\.js(?:\?[^"]*)?)(")/gi;

function findLocalAssetRefs(html) {
  const refs = [];
  for (const re of [SCRIPT_TAG_RE, LINK_TAG_RE]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(html)) !== null) {
      const fullUrl = m[2];
      if (!isLocalAsset(fullUrl)) continue;
      refs.push({ url: fullUrl, relPath: stripQuery(fullUrl) });
    }
  }
  return refs;
}

export function checkVersions() {
  const { version, assets } = readSwInfo();
  const expectedTag = `?v=${version}`;
  const errors = [];

  for (const htmlFile of HTML_FILES) {
    const abs = path.join(ROOT_DIR, htmlFile);
    if (!fs.existsSync(abs)) continue;
    const html = fs.readFileSync(abs, 'utf8');
    const refs = findLocalAssetRefs(html);
    for (const ref of refs) {
      const diskPath = path.resolve(path.dirname(abs), ref.relPath);
      if (!fs.existsSync(diskPath)) {
        errors.push(`${htmlFile}: missing file on disk "${ref.relPath}"`);
      }
      if (!ref.url.endsWith(expectedTag)) {
        errors.push(`${htmlFile}: "${ref.url}" expected ${expectedTag}`);
      }
      if (htmlFile === 'index.html' && !assets.has(ref.relPath)) {
        errors.push(`sw.js ASSETS missing "${ref.relPath}" referenced by index.html`);
      }
    }
  }

  for (const assetPath of assets) {
    if (assetPath === '') continue;
    const diskPath = path.join(ROOT_DIR, assetPath);
    if (!fs.existsSync(diskPath)) {
      errors.push(`sw.js ASSETS references missing file "${assetPath}"`);
    }
  }

  return { ok: errors.length === 0, version, errors };
}

function setVersion(targetVersion) {
  if (!Number.isInteger(targetVersion) || targetVersion <= 0) {
    throw new Error(`Invalid target version: ${targetVersion}`);
  }
  const { swSrc } = readSwInfo();
  const nextSw = swSrc.replace(
    /const\s+CACHE_NAME\s*=\s*'threads-pwa-v\d+';/,
    `const CACHE_NAME = 'threads-pwa-v${targetVersion}';`
  );
  fs.writeFileSync(SW_PATH, nextSw, 'utf8');

  let updatedTags = 0;
  for (const htmlFile of HTML_FILES) {
    const abs = path.join(ROOT_DIR, htmlFile);
    if (!fs.existsSync(abs)) continue;
    let html = fs.readFileSync(abs, 'utf8');
    for (const re of [SCRIPT_TAG_RE, LINK_TAG_RE]) {
      html = html.replace(re, (full, pre, url, post) => {
        if (!isLocalAsset(url)) return full;
        const clean = stripQuery(url);
        const nextUrl = `${clean}?v=${targetVersion}`;
        if (nextUrl !== url) updatedTags += 1;
        return `${pre}${nextUrl}${post}`;
      });
    }
    fs.writeFileSync(abs, html, 'utf8');
  }
  return { version: targetVersion, updatedTags };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  if (args.includes('--check')) {
    const res = checkVersions();
    if (!res.ok) {
      console.error(`✗ Cache-bust version drift detected (sw.js is v${res.version}):`);
      for (const err of res.errors) console.error(`  - ${err}`);
      process.exit(1);
    }
    console.log(`✓ Cache-bust versions & sw.js ASSETS in sync (v${res.version})`);
  } else if (args.includes('--set')) {
    const idx = args.indexOf('--set');
    const n = Number(args[idx + 1]);
    const res = setVersion(n);
    console.log(`✓ Set sw.js & HTML asset versions to v${res.version} (${res.updatedTags} tag(s) updated)`);
  } else if (args.includes('--bump')) {
    const { version } = readSwInfo();
    const res = setVersion(version + 1);
    console.log(`✓ Bumped sw.js & HTML asset versions to v${res.version} (${res.updatedTags} tag(s) updated)`);
  } else {
    console.error('Usage: node scripts/bump-version.mjs --check | --set <NNN> | --bump');
    process.exit(1);
  }
}
