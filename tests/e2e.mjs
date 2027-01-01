#!/usr/bin/env node
/**
 * Zero-dependency real-browser E2E test suite for Threads.
 * Uses Node's built-in WebSocket + Chrome DevTools Protocol (CDP) against
 * local headless Chromium/Brave/Chrome, an embedded static app server, and an
 * embedded in-memory zero-knowledge relay mock (never touches production!).
 *
 * Run:
 *   node tests/e2e.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

let passed = 0;
function ok(msg) {
  console.log(`✓ ${msg}`);
  passed += 1;
}
function fail(msg) {
  throw new Error(msg);
}

// ---------- Browser Discovery ----------
function findPlaywrightShell(baseDir) {
  if (!fs.existsSync(baseDir)) return '';
  for (const entry of fs.readdirSync(baseDir)) {
    if (!entry.startsWith('chromium_headless_shell')) continue;
    const sub = path.join(baseDir, entry);
    for (const plat of fs.readdirSync(sub)) {
      const bin = path.join(sub, plat, 'chrome-headless-shell');
      if (fs.existsSync(bin)) return bin;
    }
  }
  return '';
}

function discoverBrowser() {
  const candidates = [
    process.env.CHROME_PATH || '',
    findPlaywrightShell(path.join(os.homedir(), 'Library/Caches/ms-playwright')),
    findPlaywrightShell(path.join(os.homedir(), '.cache/ms-playwright')),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error('No headless Chromium/Chrome/Brave binary found. Set CHROME_PATH=/path/to/browser.');
}

// ---------- Embedded Mock Zero-Knowledge Relay ----------
function createMockRelay() {
  const pubkeys = new Map();
  const dms = new Map();
  const relays = new Map();
  const inboxes = new Map();
  const transfers = new Map();
  const boardItems = new Map();

  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Write-Token, X-Push-Token',
  };

  const send = (res, status, obj) => {
    res.writeHead(status, { 'Content-Type': 'application/json', ...cors });
    res.end(JSON.stringify(obj));
  };

  const readJson = (req) =>
    new Promise((resolve, reject) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
        } catch (err) {
          reject(err);
        }
      });
      req.on('error', reject);
    });

  let requestCount = 0;

  const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors);
      res.end();
      return;
    }
    requestCount += 1;
    const url = new URL(req.url, 'http://127.0.0.1');
    const p = url.pathname;

    try {
      if (p === '/health') return send(res, 200, { ok: true, service: 'mock-relay' });
      if (p === '/push/vapid-key') return send(res, 200, { configured: false });
      if (p === '/push/notify') return send(res, 200, { ok: true });
      if (p === '/call-inbox') return send(res, 200, { ring: null });

      const boardDelM = p.match(/^\/board\/(requests|circles|intros)\/delete$/);
      if (boardDelM && req.method === 'POST') {
        const body = await readJson(req);
        const key = boardDelM[1];
        const list = (boardItems.get(key) || []).filter((x) => x && x.id !== body.id);
        boardItems.set(key, list);
        return send(res, 200, { ok: true, deleted: true });
      }
      const boardM = p.match(/^\/board\/(requests|circles|intros)$/);
      if (boardM) {
        const key = boardM[1];
        if (req.method === 'GET') {
          return send(res, 200, { ok: true, items: boardItems.get(key) || [] });
        }
        if (req.method === 'POST') {
          const body = await readJson(req);
          const list = (boardItems.get(key) || []).filter((x) => x && x.id !== body.item.id);
          list.unshift(body.item);
          boardItems.set(key, list);
          return send(res, 200, { ok: true, item: body.item });
        }
      }

      const pubM = p.match(/^\/pubkey\/([a-f0-9-]+)$/i);
      if (pubM) {
        const fp = pubM[1].toLowerCase();
        if (req.method === 'POST') {
          const body = await readJson(req);
          pubkeys.set(fp, body.encPublicJwk);
          return send(res, 200, { ok: true });
        }
        const jwk = pubkeys.get(fp);
        return jwk ? send(res, 200, { exists: true, encPublicJwk: jwk }) : send(res, 404, { exists: false });
      }

      const dmM = p.match(/^\/dm\/([a-f0-9-]+)$/i);
      if (dmM) {
        const fp = dmM[1].toLowerCase();
        if (req.method === 'POST') {
          const body = await readJson(req);
          const list = dms.get(fp) || [];
          list.push({ id: `dm-${Date.now()}-${list.length}`, envelope: body.envelope });
          dms.set(fp, list);
          return send(res, 200, { ok: true });
        }
        return send(res, 200, { items: dms.get(fp) || [] });
      }

      const xferM = p.match(/^\/transfer\/([a-f0-9]{32})$/i);
      if (xferM) {
        const id = xferM[1].toLowerCase();
        if (req.method === 'POST') {
          const body = await readJson(req);
          transfers.set(id, { envelope: body.envelope, createdAt: Date.now() });
          return send(res, 200, { ok: true, expiresIn: 600 });
        }
        const rec = transfers.get(id);
        if (!rec) return send(res, 404, { exists: false, error: 'Transfer expired or already used.' });
        transfers.delete(id); // burn-after-read
        return send(res, 200, { exists: true, envelope: rec.envelope });
      }

      const inboxM = p.match(/^\/inbox\/([a-f0-9]{32,64})$/i);
      if (inboxM) {
        const id = inboxM[1].toLowerCase();
        if (req.method === 'POST') {
          const body = await readJson(req);
          const list = inboxes.get(id) || [];
          list.push({ id: `in-${Date.now()}-${list.length}`, envelope: body.envelope });
          inboxes.set(id, list);
          return send(res, 200, { ok: true });
        }
        return send(res, 200, { items: inboxes.get(id) || [] });
      }

      const relayM = p.match(/^\/relay\/([a-f0-9]{32,64})$/i);
      if (relayM) {
        const id = relayM[1].toLowerCase();
        if (req.method === 'POST') {
          const body = await readJson(req);
          const existing = relays.get(id);
          const incomingCount = Number(body.nodeCount) || 0;
          if (existing && incomingCount < (existing.nodeCount || 0)) {
            return send(res, 409, { conflict: true, existing });
          }
          const rec = {
            version: existing ? existing.version + 1 : 1,
            nodeCount: incomingCount,
            updatedAt: Date.now(),
            envelope: body.envelope,
          };
          relays.set(id, rec);
          return send(res, 200, { ok: true, version: rec.version, nodeCount: rec.nodeCount });
        }
        const rec = relays.get(id);
        if (!rec) return send(res, 404, { exists: false });
        const since = Number(url.searchParams.get('since') || '0');
        if (since && rec.version <= since) return send(res, 200, { unchanged: true, version: rec.version });
        return send(res, 200, { exists: true, ...rec });
      }

      if (p.startsWith('/board/')) return send(res, 200, { items: [] });
      return send(res, 404, { error: 'Not found' });
    } catch (err) {
      return send(res, 400, { error: err.message });
    }
  });

  return {
    server,
    getRequestCount: () => requestCount,
    hasTransfer: (id) => transfers.has(String(id || '').toLowerCase()),
    start: () =>
      new Promise((resolve) => {
        server.listen(0, '127.0.0.1', () => {
          const { port } = server.address();
          resolve(`http://127.0.0.1:${port}`);
        });
      }),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

// ---------- Embedded Static App Server ----------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function createStaticServer(mockRelayUrl) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    let relPath = decodeURIComponent(url.pathname);
    if (relPath === '/') relPath = '/index.html';
    if (relPath === '/core/config.js' || relPath === '/config.js') {
      res.writeHead(200, { 'Content-Type': MIME['.js'], 'Cache-Control': 'no-store' });
      res.end(`window.ThreadsConfig = { DEFAULT_RELAY_URL: ${JSON.stringify(mockRelayUrl)} };\n`);
      return;
    }
    const safePath = path.normalize(path.join(ROOT_DIR, relPath));
    if (!safePath.startsWith(ROOT_DIR) || !fs.existsSync(safePath) || fs.statSync(safePath).isDirectory()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(safePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(safePath).pipe(res);
  });

  return {
    server,
    start: () =>
      new Promise((resolve) => {
        server.listen(0, '127.0.0.1', () => {
          const { port } = server.address();
          resolve(`http://127.0.0.1:${port}`);
        });
      }),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

// ---------- Minimal CDP Client (Node 26 built-in WebSocket) ----------
async function launchBrowser(binPath) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'threads-e2e-'));
  const args = [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--disable-extensions',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ];
  // chrome-headless-shell does not take --headless=new
  if (path.basename(binPath).includes('headless-shell')) {
    args.shift();
  }
  const proc = spawn(binPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });

  const wsUrl = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for DevTools WebSocket URL')), 15000);
    let stderr = '';
    const onData = (chunk) => {
      stderr += chunk.toString();
      const m = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    };
    proc.stderr.on('data', onData);
    proc.stdout.on('data', onData);
    proc.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Browser exited early (code ${code}): ${stderr.slice(0, 400)}`));
    });
  });

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  const listeners = new Map();

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
      else resolve(msg.result);
      return;
    }
    if (msg.method) {
      const key = `${msg.sessionId || ''}:${msg.method}`;
      for (const fn of listeners.get(key) || []) fn(msg.params);
    }
  });

  const send = (method, params = {}, sessionId = undefined) => {
    const id = nextId++;
    const payload = { id, method, params, ...(sessionId ? { sessionId } : {}) };
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify(payload));
    });
  };

  const on = (sessionId, method, fn) => {
    const key = `${sessionId || ''}:${method}`;
    const arr = listeners.get(key) || [];
    arr.push(fn);
    listeners.set(key, arr);
  };

  const createContext = async (url) => {
    const { browserContextId } = await send('Target.createBrowserContext');

    const attachPage = async (targetUrl) => {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      const errors = [];

      await send('Page.enable', {}, sessionId);
      await send('Runtime.enable', {}, sessionId);

      on(sessionId, 'Page.javascriptDialogOpening', () => {
        send('Page.handleJavaScriptDialog', { accept: true }, sessionId).catch(() => {});
      });
      on(sessionId, 'Runtime.exceptionThrown', (params) => {
        const desc = params?.exceptionDetails?.exception?.description || params?.exceptionDetails?.text || 'JS error';
        errors.push(String(desc));
      });

      await send('Page.navigate', { url: targetUrl }, sessionId);

      const evalJs = async (expression) => {
        const res = await send(
          'Runtime.evaluate',
          { expression, returnByValue: true, awaitPromise: true },
          sessionId
        );
        if (res.exceptionDetails) {
          const msg = res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Eval error';
          throw new Error(msg);
        }
        return res.result ? res.result.value : undefined;
      };

      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

      const waitFor = async (expr, timeoutMs = 10000, label = expr) => {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
          const val = await evalJs(expr);
          if (val) return val;
          await sleep(120);
        }
        throw new Error(`Timed out waiting for: ${label}`);
      };

      const click = async (selector) => {
        await waitFor(`Boolean(document.querySelector(${JSON.stringify(selector)}))`, 10000, `element ${selector}`);
        await evalJs(`document.querySelector(${JSON.stringify(selector)}).click()`);
      };

      const fill = async (selector, value) => {
        await waitFor(`Boolean(document.querySelector(${JSON.stringify(selector)}))`, 10000, `input ${selector}`);
        await evalJs(`(() => {
          const el = document.querySelector(${JSON.stringify(selector)});
          el.value = ${JSON.stringify(String(value))};
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        })()`);
      };

      const setViewport = async (width, height) => {
        await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);
      };

      return {
        evalJs,
        waitFor,
        click,
        fill,
        sleep,
        setViewport,
        errors,
        closeTab: () => send('Target.closeTarget', { targetId }).catch(() => {}),
        close: async () => {
          await send('Target.closeTarget', { targetId }).catch(() => {});
          await send('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
        },
      };
    };

    const primary = await attachPage(url);
    return {
      ...primary,
      openTab: (tabUrl) => attachPage(tabUrl || url),
    };
  };

  return {
    createContext,
    close: async () => {
      try {
        ws.close();
      } catch {
        // ignore
      }
      try {
        proc.kill('SIGTERM');
      } catch {
        // ignore
      }
      await new Promise((r) => setTimeout(r, 200));
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    },
  };
}

// ---------- Main E2E Test Suite ----------
const browserBin = discoverBrowser();
const relay = createMockRelay();
const mockRelayUrl = await relay.start();
const staticSrv = createStaticServer(mockRelayUrl);
const appUrl = await staticSrv.start();
const browser = await launchBrowser(browserBin);

let alice;
let bob;
let charlie;
let device3;

try {
  // 1. Boot & Initial State (Alice)
  alice = await browser.createContext(appUrl);
  const aliceFp = await alice.waitFor(
    `(() => {
      const t = (document.getElementById('menu-public-id-label')?.textContent || '').trim();
      return /^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/i.test(t) ? t.toLowerCase() : '';
    })()`,
    12000,
    'Alice Public ID fingerprint'
  );
  const initCheck = await alice.evalJs(`({
    sandbox: document.body.innerText.includes('Sandbox'),
    badge: document.getElementById('backup-status-badge')?.textContent?.trim(),
    reminderHidden: Boolean(document.getElementById('backup-reminder-tip')?.hidden),
  })`);
  if (!initCheck.sandbox) fail('Sandbox thread did not seed on first boot');
  if (initCheck.badge !== 'Never') fail(`Expected backup badge "Never", got "${initCheck.badge}"`);
  if (!initCheck.reminderHidden) fail('Backup reminder should stay hidden when only Sandbox exists');
  // Monochrome Study Thread sits inside the Personal cluster in the vertical sidebar & works on Welcome screen
  const welcomeStudyBar = await alice.evalJs(`(() => {
    const noTopBar = !document.getElementById('header-study-bar');
    const btn = document.getElementById('study-notebook-btn');
    const inPersonalCluster = Boolean(btn && btn.classList.contains('cluster-study-item') && btn.closest('.thread-cluster[data-cluster-id="personal"]'));
    const namedPersonal = Boolean(btn && btn.querySelector('.thread-item-title')?.textContent?.trim() === 'Personal' && btn.querySelector('.cluster-study-avatar'));
    const tv = document.getElementById('thread-view');
    return Boolean(noTopBar && inPersonalCluster && namedPersonal && tv && tv.hidden && btn.getBoundingClientRect().height > 0 && btn.getBoundingClientRect().width > 0);
  })()`);
  if (!welcomeStudyBar) fail('Monochrome Study Thread should be inside Personal cluster in vertical bar on Welcome screen');
  await alice.click('#study-notebook-btn');
  await alice.waitFor(`!document.getElementById('study-sheet-modal').hidden`, 5000, 'Study Thread modal opened from Welcome screen with no thread selected');
  await alice.click('#study-notebook-btn');
  await alice.waitFor(`document.getElementById('study-sheet-modal').hidden`, 3000, 'Study Thread modal closed from Welcome screen');
  // First boot must be 100% zero-network (zero relay requests before user connects contact/sync)
  await alice.sleep(1000);
  if (relay.getRequestCount() !== 0) {
    fail(`Expected zero relay requests on first boot, got ${relay.getRequestCount()}`);
  }
  ok(`1. Boot & initial state OK (Alice ID: ${aliceFp}, zero-network boot verified)`);

  // 2. Verifiable Thread + Signed Vote Poll + Quorum
  await alice.click('#new-thread-btn');
  await alice.waitFor(`!document.getElementById('thread-view').hidden`, 8000, 'thread view open');
  await alice.click('#put-on-chain-btn');
  await alice.waitFor(`document.getElementById('identity-modal').open`, 8000, 'identity modal open');
  await alice.fill('#identity-name-input', 'Alice');
  await alice.evalJs(`document.getElementById('identity-form').requestSubmit()`);
  await alice.waitFor(`!document.getElementById('entry-type-bar').hidden`, 10000, 'verifiable entry bar');

  await alice.click('.entry-pill[data-kind="poll"]');
  await alice.fill('#poll-options-input', 'Friday, Saturday');
  await alice.fill('#poll-quorum-input', '1');
  await alice.fill('#message-input', 'When should we meet?');
  await alice.click('#send-btn');
  await alice.waitFor(`document.getElementById('messages-list').innerText.includes('When should we meet?')`, 8000, 'poll card rendered');
  await alice.evalJs(`(() => {
    const btn = Array.from(document.querySelectorAll('.vote-option-btn')).find((b) => b.textContent.includes('Friday'));
    if (!btn) throw new Error('Friday vote button not found');
    btn.click();
  })()`);
  await alice.waitFor(
    `(() => {
      const txt = document.getElementById('messages-list').innerText;
      return txt.includes('1 (100%)') && /quorum met/i.test(txt);
    })()`,
    8000,
    'signed vote tally & quorum met'
  );
  ok('2. Verifiable thread + signed Vote poll + quorum OK');

  // 3. Fund Tab + Ledger +/- + REF-xxxx Lookup
  await alice.click('.entry-pill[data-kind="ledger"]');
  await alice.click('#ledger-dir-in');
  await alice.fill('#ledger-amount', '250');
  await alice.fill('#ledger-currency', 'USD');
  await alice.click('#ledger-ref-gen');
  const genRef = await alice.evalJs(`document.getElementById('ledger-ref').value`);
  if (!/^REF-/i.test(genRef)) fail(`Expected generated REF code, got "${genRef}"`);
  await alice.fill('#message-input', 'Donor A contribution');
  await alice.click('#send-btn');
  await alice.waitFor(`document.getElementById('messages-list').innerText.includes('Donor A contribution')`, 8000, 'ledger in rendered');

  await alice.click('#ledger-dir-out');
  await alice.fill('#ledger-amount', '50');
  await alice.fill('#ledger-currency', 'USD');
  await alice.fill('#message-input', 'School supplies');
  await alice.click('#send-btn');
  await alice.waitFor(`document.getElementById('messages-list').innerText.includes('School supplies')`, 8000, 'ledger out rendered');

  await alice.click('#tab-ledger');
  const fundText = await alice.waitFor(
    `(() => {
      const t = document.getElementById('media-tab-content')?.innerText || '';
      return t.includes('250') && t.includes('50') && t.includes('200') ? t : '';
    })()`,
    8000,
    'Fund tab raised/spent/balance totals'
  );
  await alice.fill('.fund-lookup-input', genRef);
  await alice.evalJs(`(() => {
    const btn = Array.from(document.querySelectorAll('#media-tab-content button')).find((b) => b.textContent.trim() === 'Verify');
    if (btn) btn.click();
  })()`);
  await alice.waitFor(
    `document.querySelector('.fund-lookup-result')?.textContent?.includes('Found in signed ledger')`,
    8000,
    'REF code lookup verification'
  );
  if (!fundText.includes('200')) fail('Fund balance 200 missing');
  ok(`3. Fund tab + Ledger +/- + ${genRef} lookup OK`);

  // 4. 2-Browser E2EE DM + Block / Unblock
  bob = await browser.createContext(appUrl);
  const bobFp = await bob.waitFor(
    `(() => {
      const t = (document.getElementById('menu-public-id-label')?.textContent || '').trim();
      return /^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/i.test(t) ? t.toLowerCase() : '';
    })()`,
    12000,
    'Bob Public ID fingerprint'
  );
  // Bob shares his Public ID (activates zero-knowledge relay networking & registers pubkey)
  await bob.evalJs(`(() => {
    if (navigator.clipboard) navigator.clipboard.writeText = async () => {};
    document.getElementById('data-menu-btn').click();
  })()`);
  await bob.waitFor(`document.getElementById('data-menu').matches(':popover-open')`, 3000, 'Bob menu open for Public ID copy');
  await bob.click('button[data-action="copy-public-id"]');

  await alice.click('#contacts-tab-btn');
  await alice.fill('#contact-name-input', 'Bob');
  await alice.fill('#contact-id-input', bobFp);
  await alice.evalJs(`document.getElementById('add-contact-form').requestSubmit()`);
  await alice.waitFor(
    `document.getElementById('chat-title').textContent.includes('Bob') && !document.getElementById('add-contact-dialog').open`,
    8000,
    'Bob contact thread opened'
  );
  await alice.click('#tab-messages');
  await alice.waitFor(`!document.getElementById('composer-wrap').hidden`, 5000, 'Alice composer visible');
  await alice.fill('#message-input', 'Hello Bob E2EE!');
  await alice.waitFor(`!document.getElementById('send-btn').disabled`, 5000, 'Alice send button enabled');
  await alice.click('#send-btn');
  await alice.waitFor(
    `document.getElementById('messages-list').innerText.includes('Hello Bob E2EE!')`,
    8000,
    'Alice DM bubble rendered'
  );

  // Wait for Bob to receive decrypted DM
  await bob.waitFor(
    `document.getElementById('thread-list')?.innerText?.includes('Hello Bob E2EE!')`,
    15000,
    'Bob receives encrypted DM'
  );
  await bob.evalJs(`(() => {
    const items = Array.from(document.querySelectorAll('.thread-item'));
    const match = items.find((i) => i.innerText.includes('Hello Bob E2EE!')) || items[items.length - 1];
    match.click();
  })()`);
  await bob.waitFor(`document.getElementById('messages-list').innerText.includes('Hello Bob E2EE!')`, 8000, 'Bob opens DM thread');

  // Bob blocks Alice
  await bob.click('#block-contact-btn');
  await bob.waitFor(`!document.getElementById('blocked-banner').hidden`, 8000, 'blocked banner shown');
  const blockedState = await bob.evalJs(`({
    composerHidden: Boolean(document.getElementById('composer-wrap').hidden),
    badge: document.getElementById('blocked-count-badge')?.textContent?.trim(),
  })`);
  if (!blockedState.composerHidden) fail('Composer should be hidden when contact is blocked');
  if (blockedState.badge !== '1') fail(`Expected blocked badge "1", got "${blockedState.badge}"`);

  // Alice sends while blocked; Bob must NOT receive it
  await alice.fill('#message-input', 'Blocked message test');
  await alice.click('#send-btn');
  await bob.sleep(4500);
  const leaked = await bob.evalJs(`document.getElementById('messages-list').innerText.includes('Blocked message test')`);
  if (leaked) fail('Blocked contact message leaked into Bob UI!');

  // Bob unblocks Alice via More -> Blocked Contacts
  await bob.click('#blocked-contacts-btn');
  await bob.waitFor(`document.getElementById('blocked-contacts-dialog').open`, 5000, 'Blocked Contacts dialog');
  await bob.evalJs(`(() => {
    const btn = Array.from(document.querySelectorAll('#blocked-contacts-list button')).find((b) => b.textContent.trim() === 'Unblock');
    if (!btn) throw new Error('Unblock button not found');
    btn.click();
  })()`);
  await bob.click('#blocked-contacts-close-btn');
  await bob.waitFor(`document.getElementById('blocked-banner').hidden && !document.getElementById('composer-wrap').hidden`, 8000, 'contact unblocked UI restored');
  await bob.waitFor(
    `document.getElementById('messages-list').innerText.includes('Blocked message test')`,
    12000,
    'message syncs after unblock'
  );
  ok(`4. 2-Browser E2EE DM + Block / Unblock OK (Bob ID: ${bobFp})`);

  // 5. Backup Reminder + Single-Use Device Transfer + Burn-After-Read
  const reminderVisible = await alice.evalJs(`!document.getElementById('backup-reminder-tip').hidden`);
  if (!reminderVisible) fail('Backup reminder tip should be visible for Alice with real threads');

  await alice.click('#data-menu-btn');
  await alice.waitFor(`document.getElementById('data-menu').matches(':popover-open')`, 3000, 'More menu opened for Data & Backup');
  await alice.click('#manage-data-btn');
  await alice.waitFor(`document.getElementById('manage-data-dialog').open`, 5000, 'manage data dialog open');
  await alice.click('[data-data-tab="transfer"]');
  await alice.waitFor(`!document.getElementById('manage-data-panel-transfer').hidden`, 3000, 'transfer tab visible');
  await alice.click('#transfer-generate-btn');
  const transferCode = await alice.waitFor(
    `(() => {
      const code = document.getElementById('transfer-code-output')?.value || '';
      const hasSvg = Boolean(document.querySelector('#transfer-qr-box svg'));
      return hasSvg && /^[a-f0-9]{32}\\./.test(code) ? code : '';
    })()`,
    10000,
    'transfer QR SVG and code'
  );
  const transferId = transferCode.split('.')[0];

  // Opening #transfer= link must prefill WITHOUT burning the transfer
  device3 = await browser.createContext(`${appUrl}#transfer=${encodeURIComponent(transferCode)}`);
  await device3.waitFor(
    `document.getElementById('manage-data-dialog')?.open && !document.getElementById('manage-data-panel-transfer')?.hidden && document.getElementById('transfer-receive-input')?.value === ${JSON.stringify(transferCode)}`,
    12000,
    'Device 3 prefilled receive dialog'
  );
  if (!relay.hasTransfer(transferId)) fail('Transfer was prematurely burned before clicking Transfer & Restore!');

  await device3.click('#transfer-receive-btn');
  await device3.waitFor(
    `(document.getElementById('menu-public-id-label')?.textContent || '').trim().toLowerCase() === ${JSON.stringify(aliceFp)}`,
    12000,
    'Device 3 restored Alice identity key'
  );
  const d3Check = await device3.evalJs(`({
    hasBob: document.getElementById('thread-list')?.innerText?.includes('Bob'),
    badge: document.getElementById('backup-status-badge')?.textContent?.trim(),
    reminderHidden: Boolean(document.getElementById('backup-reminder-tip')?.hidden),
  })`);
  if (!d3Check.hasBob) fail('Device 3 did not restore Bob thread');
  if (d3Check.badge !== 'Just now') fail(`Expected Device 3 backup badge "Just now", got "${d3Check.badge}"`);
  if (!d3Check.reminderHidden) fail('Device 3 backup reminder should be hidden right after restore');

  const secondRead = await fetch(`${mockRelayUrl}/transfer/${transferId}`);
  if (secondRead.status !== 404) fail(`Expected HTTP 404 on second transfer read, got ${secondRead.status}`);
  ok('5. Backup reminder + Device-to-Device transfer + burn-after-read OK');

  // 6. Encrypted Backup Export + Passphrase Unlock (wrong then right passphrase)
  await device3.click('#data-menu-btn');
  await device3.waitFor(`document.getElementById('data-menu').matches(':popover-open')`, 3000, 'Device 3 More menu open');
  await device3.click('#manage-data-btn');
  await device3.waitFor(
    `document.getElementById('manage-data-dialog').open && !document.getElementById('manage-data-panel-backup').hidden`,
    5000,
    'manage data dialog opened on Backup tab'
  );
  await device3.click('[data-data-tab="restore"]');
  await device3.waitFor(
    `!document.getElementById('manage-data-panel-restore').hidden && Boolean(document.getElementById('manage-data-import-btn'))`,
    3000,
    'restore tab visible'
  );
  await device3.click('[data-data-tab="backup"]');
  await device3.waitFor(`!document.getElementById('manage-data-panel-backup').hidden`, 3000, 'backup tab visible again');
  await device3.fill('#backup-export-pass', 'secret123');
  await device3.fill('#backup-export-confirm', 'mismatch');
  await device3.evalJs(`document.getElementById('backup-export-form').requestSubmit()`);
  await device3.waitFor(
    `document.getElementById('backup-export-error')?.textContent?.includes('do not match')`,
    5000,
    'passphrase mismatch error'
  );

  // Intercept Blob download to capture encrypted backup JSON text
  await device3.evalJs(`(() => {
    window.__capturedBlobs = [];
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      blob.text().then((txt) => window.__capturedBlobs.push(txt));
      return orig(blob);
    };
  })()`);
  await device3.fill('#backup-export-confirm', 'secret123');
  await device3.evalJs(`document.getElementById('backup-export-form').requestSubmit()`);
  const encBackupText = await device3.waitFor(
    `window.__capturedBlobs.length > 0 && !document.getElementById('manage-data-dialog').open ? window.__capturedBlobs[window.__capturedBlobs.length - 1] : ''`,
    10000,
    'encrypted backup JSON captured'
  );
  const encMeta = JSON.parse(encBackupText);
  if (!encMeta.encrypted || encMeta.format !== 'threads-backup-encrypted-v1') {
    fail('Captured backup file is not encrypted format');
  }

  // Feed encrypted backup into #import-file-input
  await device3.evalJs(`(() => {
    const file = new File([${JSON.stringify(encBackupText)}], 'backup.encrypted.json', { type: 'application/json' });
    const dt = new DataTransfer();
    dt.items.add(file);
    const inp = document.getElementById('import-file-input');
    inp.files = dt.files;
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await device3.waitFor(`document.getElementById('backup-unlock-dialog').open`, 8000, 'unlock dialog open');
  await device3.fill('#backup-unlock-pass', 'wrongpass');
  await device3.evalJs(`document.getElementById('backup-unlock-form').requestSubmit()`);
  await device3.waitFor(
    `document.getElementById('backup-unlock-error')?.textContent?.includes('Wrong passphrase')`,
    8000,
    'wrong passphrase rejected'
  );
  await device3.fill('#backup-unlock-pass', 'secret123');
  await device3.evalJs(`document.getElementById('backup-unlock-form').requestSubmit()`);
  await device3.waitFor(
    `!document.getElementById('backup-unlock-dialog').open && (document.getElementById('menu-public-id-label')?.textContent || '').trim().toLowerCase() === ${JSON.stringify(aliceFp)}`,
    10000,
    'encrypted backup unlocked & restored'
  );
  ok('6. Encrypted backup export + passphrase mismatch/wrong/right unlock OK');

  // 7. Erase All Local Data Modal (Backup Key Only, Backup All, Erase, Key-Only Restore)
  await device3.evalJs(`window.__capturedBlobs = [];`);
  await device3.click('#data-menu-btn');
  await device3.waitFor(`document.getElementById('data-menu').matches(':popover-open')`, 3000, 'Device 3 More menu open for erase');
  await device3.click('#manage-data-btn');
  await device3.waitFor(`document.getElementById('manage-data-dialog').open`, 5000, 'manage data dialog open for erase');
  await device3.click('[data-data-tab="erase"]');
  await device3.waitFor(`!document.getElementById('manage-data-panel-erase').hidden`, 5000, 'erase tab visible');

  await device3.click('#erase-backup-key-btn');
  await device3.waitFor(
    `document.getElementById('erase-backup-status')?.textContent?.includes('Identity key backup saved') && window.__capturedBlobs.length >= 1`,
    8000,
    'key-only backup saved'
  );
  const keyOnlyText = await device3.evalJs(`window.__capturedBlobs[0]`);
  const keyOnlyObj = JSON.parse(keyOnlyText);
  if (!keyOnlyObj.identityOnly || String(keyOnlyObj.identity?.fingerprint || '').toLowerCase() !== aliceFp) {
    fail('Key-only backup payload invalid');
  }

  await device3.click('#erase-backup-all-btn');
  await device3.waitFor(
    `document.getElementById('erase-backup-status')?.textContent?.includes('Full backup saved') && window.__capturedBlobs.length >= 2`,
    8000,
    'full backup saved from erase modal'
  );

  await device3.click('#erase-confirm-btn');
  await device3.waitFor(
    `!document.getElementById('manage-data-dialog').open && document.getElementById('backup-status-badge')?.textContent?.trim() === 'Never' && !document.getElementById('thread-list')?.innerText?.includes('Bob')`,
    10000,
    'all local data erased'
  );

  // Create a fresh thread on erased Device 3, then restore Alice's key-only backup
  await device3.click('#new-thread-btn');
  await device3.waitFor(`!document.getElementById('thread-view').hidden`, 8000, 'fresh thread created after erase');
  await device3.fill('#message-input', 'Keep this thread after key restore');
  await device3.waitFor(`!document.getElementById('send-btn').disabled`, 5000, 'send enabled');
  await device3.click('#send-btn');
  await device3.waitFor(
    `document.getElementById('messages-list')?.innerText?.includes('Keep this thread after key restore')`,
    8000,
    'fresh message saved'
  );

  await device3.evalJs(`(() => {
    const file = new File([${JSON.stringify(keyOnlyText)}], 'threads-key.json', { type: 'application/json' });
    const dt = new DataTransfer();
    dt.items.add(file);
    const inp = document.getElementById('import-file-input');
    inp.files = dt.files;
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await device3.waitFor(
    `(document.getElementById('menu-public-id-label')?.textContent || '').trim().toLowerCase() === ${JSON.stringify(aliceFp)}`,
    10000,
    'key-only backup restored Alice fingerprint'
  );
  const keptThread = await device3.evalJs(`document.getElementById('messages-list')?.innerText?.includes('Keep this thread after key restore')`);
  if (!keptThread) fail('Key-only restore wiped existing local thread!');
  ok('7. Erase modal (Backup Key Only + Backup All + Erase) & non-destructive key restore OK');

  // 8. Remove Member from Group with E2EE Key Rotation (Alice = Owner, Bob = Stays, Charlie = Removed)
  charlie = await browser.createContext(appUrl);
  const charlieFp = await charlie.waitFor(
    `(() => {
      const t = (document.getElementById('menu-public-id-label')?.textContent || '').trim();
      return /^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/i.test(t) ? t.toLowerCase() : '';
    })()`,
    12000,
    'Charlie Public ID fingerprint'
  );
  // Charlie shares his Public ID (activates relay networking & registers pubkey)
  await charlie.evalJs(`(() => {
    if (navigator.clipboard) navigator.clipboard.writeText = async () => {};
    document.getElementById('data-menu-btn').click();
  })()`);
  await charlie.waitFor(`document.getElementById('data-menu').matches(':popover-open')`, 3000, 'Charlie menu open for Public ID copy');
  await charlie.click('button[data-action="copy-public-id"]');

  await alice.click('#contacts-tab-btn');
  await alice.click('#contact-add-more-btn');
  await alice.fill('#contact-name-input', 'Council');
  await alice.fill('#contact-extra-ids-input', `${bobFp}, ${charlieFp}`);
  await alice.evalJs(`document.getElementById('add-contact-form').requestSubmit()`);
  await alice.waitFor(
    `document.getElementById('chat-title')?.textContent?.includes('Council') && !document.getElementById('add-contact-dialog').open`,
    10000,
    'Alice Council group opened'
  );
  await alice.fill('#message-input', 'Welcome everyone');
  await alice.waitFor(`!document.getElementById('send-btn').disabled`, 5000, 'Alice group send enabled');
  await alice.click('#send-btn');

  // Wait for both Bob and Charlie to receive Council & welcome message
  await bob.waitFor(`document.getElementById('thread-list')?.innerText?.includes('Council')`, 15000, 'Bob receives Council group');
  await bob.evalJs(`Array.from(document.querySelectorAll('.thread-item')).find((i) => i.innerText.includes('Council'))?.click()`);
  await bob.waitFor(`document.getElementById('messages-list')?.innerText?.includes('Welcome everyone')`, 10000, 'Bob reads welcome');

  await charlie.waitFor(`document.getElementById('thread-list')?.innerText?.includes('Council')`, 15000, 'Charlie receives Council group');
  await charlie.evalJs(`Array.from(document.querySelectorAll('.thread-item')).find((i) => i.innerText.includes('Council'))?.click()`);
  await charlie.waitFor(`document.getElementById('messages-list')?.innerText?.includes('Welcome everyone')`, 10000, 'Charlie reads welcome');

  // Open People & Access via header 👥 badge -> verify role legend, demote Charlie to Viewer, promote Bob to Editor
  await alice.click('#thread-members-btn');
  await alice.waitFor(
    `document.getElementById('collab-dialog')?.open && document.getElementById('collab-role-legend')?.textContent?.includes('Owner > Editor > Member (Appender) > Viewer') && document.getElementById('collab-members-list')?.innerText?.includes(${JSON.stringify(charlieFp)})`,
    8000,
    'People & Access dialog opened with role legend and Charlie'
  );
  await alice.evalJs(`(() => {
    const sel = document.querySelector('#collab-members-list select.collab-role-select[data-member-fp="${charlieFp}"]');
    if (!sel) throw new Error('Role select for Charlie not found');
    sel.value = 'viewer';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await alice.waitFor(
    `document.getElementById('messages-list')?.innerText?.includes('→ Viewer')`,
    10000,
    'Alice signed Charlie demotion to Viewer'
  );
  await charlie.waitFor(
    `document.getElementById('messages-list')?.innerText?.includes('→ Viewer') && document.getElementById('composer-wrap').hidden && !document.getElementById('viewer-readonly-banner').hidden`,
    15000,
    'Charlie switched to Viewer read-only mode after signed role update'
  );
  await alice.evalJs(`(() => {
    const sel = document.querySelector('#collab-members-list select.collab-role-select[data-member-fp="${bobFp}"]');
    if (!sel) throw new Error('Role select for Bob not found');
    sel.value = 'editor';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await alice.waitFor(
    `document.getElementById('messages-list')?.innerText?.includes('→ Editor')`,
    10000,
    'Alice signed Bob promotion to Editor'
  );
  await bob.waitFor(
    `document.getElementById('messages-list')?.innerText?.includes('→ Editor') && !document.getElementById('composer-wrap').hidden`,
    15000,
    'Bob received Editor role and kept composer open'
  );
  const bobCanEditAlice = await bob.evalJs(`(() => {
    const rows = Array.from(document.querySelectorAll('#messages-list .message-row'));
    const welcomeRow = rows.find((r) => r.innerText.includes('Welcome everyone'));
    const moreItems = welcomeRow ? Array.from(welcomeRow.querySelectorAll('.msg-more-item, button')) : [];
    return moreItems.some((el) => /Edit \\(signed revision\\)/i.test(el.textContent || ''));
  })()`);
  if (!bobCanEditAlice) fail('Promoted Editor Bob should see Edit (signed revision) on Alice message');

  // Alice removes Charlie inside People & Access dialog (rotates E2EE channel key)
  await alice.evalJs(`(() => {
    const cards = Array.from(document.querySelectorAll('#collab-members-list .voucher-picker-card'));
    const charlieCard = cards.find((c) => c.innerText.toLowerCase().includes(${JSON.stringify(charlieFp)}));
    const rmBtn = charlieCard && Array.from(charlieCard.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Remove');
    if (!rmBtn) throw new Error('Remove button for Charlie not found');
    rmBtn.click();
  })()`);
  await alice.waitFor(
    `document.getElementById('messages-list')?.innerText?.includes('was removed and the group encryption key was rotated')`,
    10000,
    'Removal & key rotation audit node rendered'
  );
  await alice.evalJs(`document.getElementById('collab-dialog')?.close()`);

  // Alice sends a secret message after Charlie is removed
  await alice.fill('#message-input', 'Secret after Charlie removed');
  await alice.waitFor(`!document.getElementById('send-btn').disabled`, 5000, 'Alice post-rotation send enabled');
  await alice.click('#send-btn');

  // Bob receives the rotated key and the new message
  await bob.waitFor(
    `document.getElementById('messages-list')?.innerText?.includes('Secret after Charlie removed')`,
    15000,
    'Bob receives post-rotation message'
  );

  // Charlie MUST NOT receive the new message
  await charlie.sleep(4500);
  const charlieLeaked = await charlie.evalJs(
    `document.getElementById('messages-list')?.innerText?.includes('Secret after Charlie removed')`
  );
  if (charlieLeaked) fail('Removed member Charlie received post-rotation secret message!');
  ok(`8. Remove member + E2EE key rotation OK (Charlie ${charlieFp} locked out, Bob updated)`);

  // 9. Member Leaves Group (Bob leaves Council)
  const bobCanLeave = await bob.evalJs(`!document.getElementById('leave-thread-btn').hidden`);
  const aliceCanLeave = await alice.evalJs(`!document.getElementById('leave-thread-btn').hidden`);
  if (!bobCanLeave) fail('Leave group button should be visible for non-owner Bob');
  if (aliceCanLeave) fail('Leave group button should be hidden for owner Alice');

  await bob.click('#leave-thread-btn');
  await bob.waitFor(
    `!document.getElementById('thread-list')?.innerText?.includes('Council')`,
    8000,
    'Council removed from Bob thread list after leaving'
  );
  await alice.waitFor(
    `document.getElementById('messages-list')?.innerText?.includes('left the group.')`,
    15000,
    'Alice sees Bob left the group notice'
  );
  await alice.click('[data-action="add-collab"]');
  await alice.waitFor(`document.getElementById('collab-dialog')?.open`, 5000, 'Alice opens People & Access');
  const bobStillListed = await alice.evalJs(
    `document.getElementById('collab-members-list')?.innerText?.toLowerCase()?.includes(${JSON.stringify(bobFp)})`
  );
  if (bobStillListed) fail('Bob should no longer appear in active members after leaving!');
  await alice.evalJs(`document.getElementById('collab-dialog')?.close()`);
  ok(`9. Member Leave Group OK (Bob ${bobFp} left & removed from active roster)`);

  // 10. Mute / Unmute Thread Notifications (on Alice's active Council thread)
  const muteStartLabel = await alice.evalJs(`document.getElementById('mute-thread-label')?.textContent?.trim()`);
  if (muteStartLabel !== 'Mute notifications') fail(`Expected "Mute notifications", got "${muteStartLabel}"`);
  await alice.click('#mute-thread-btn');
  await alice.waitFor(
    `document.getElementById('mute-thread-label')?.textContent?.trim() === 'Unmute notifications' && Boolean(document.querySelector('#thread-list .mute-indicator'))`,
    5000,
    'thread muted state and icon'
  );
  await alice.click('#mute-thread-btn');
  await alice.waitFor(
    `document.getElementById('mute-thread-label')?.textContent?.trim() === 'Mute notifications' && !document.querySelector('#thread-list .mute-indicator')`,
    5000,
    'thread unmuted state and icon removed'
  );
  ok('10. Mute / Unmute thread notifications OK');

  // 11. Click-to-Load Website Embed & Sandboxed Offline Mini-App inside a Node
  const embedPayload = [
    'Interactive node test:',
    '```embed',
    'url: https://example.com',
    'title: Example Site',
    '```',
    '```app',
    '<!-- title: Counter Widget -->',
    '<button id="b">Count: 0</button><script>let n=0;b.onclick=()=>b.textContent="Count: "+(++n)</script>',
    '```',
  ].join('\n');
  await alice.fill('#message-input', embedPayload);
  await alice.click('#send-btn');
  await alice.waitFor(
    `Boolean(document.querySelector('.md-embed-card.is-web') && document.querySelector('.md-embed-card.is-app'))`,
    8000,
    'embed and mini-app cards rendered'
  );
  // Strict click-to-load/run: zero iframes before clicking
  const iframesBefore = await alice.evalJs(`document.querySelectorAll('iframe.md-embed-frame').length`);
  if (iframesBefore !== 0) fail(`Expected 0 iframes before clicking Run/Load, got ${iframesBefore}`);

  // Run Mini-App -> verify strict sandbox="allow-scripts" (no allow-same-origin)
  await alice.click('.md-embed-card.is-app .md-embed-run-btn');
  await alice.waitFor(`Boolean(document.querySelector('.md-embed-card.is-app iframe.md-embed-frame'))`, 5000, 'mini-app iframe mounted');
  const appFrameMeta = await alice.evalJs(`(() => {
    const f = document.querySelector('.md-embed-card.is-app iframe.md-embed-frame');
    return {
      sandbox: f.getAttribute('sandbox'),
      src: f.getAttribute('src') || '',
      ref: f.getAttribute('referrerpolicy') || '',
      title: f.getAttribute('title') || '',
    };
  })()`);
  if (appFrameMeta.sandbox !== 'allow-scripts') fail(`Expected sandbox="allow-scripts", got "${appFrameMeta.sandbox}"`);
  if (!appFrameMeta.src.includes('sandbox-frame.html') || appFrameMeta.ref !== 'no-referrer' || !appFrameMeta.title.includes('Counter Widget')) {
    fail(`Mini-app iframe missing expected isolated sandbox-frame attrs: ${JSON.stringify(appFrameMeta)}`);
  }
  // Stop Mini-App -> iframe unmounts
  await alice.click('.md-embed-card.is-app .md-embed-btn.is-primary');
  await alice.waitFor(`!document.querySelector('.md-embed-card.is-app iframe.md-embed-frame')`, 5000, 'mini-app iframe unmounted');

  // Load Website Embed -> verify referrerpolicy="no-referrer" & src
  await alice.click('.md-embed-card.is-web .md-embed-run-btn');
  await alice.waitFor(`Boolean(document.querySelector('.md-embed-card.is-web iframe.md-embed-frame'))`, 5000, 'web embed iframe mounted');
  const webFrameMeta = await alice.evalJs(`(() => {
    const f = document.querySelector('.md-embed-card.is-web iframe.md-embed-frame');
    return { src: f.getAttribute('src'), ref: f.getAttribute('referrerpolicy') };
  })()`);
  if (!String(webFrameMeta.src || '').startsWith('https://example.com')) fail(`Unexpected embed src: ${webFrameMeta.src}`);
  if (webFrameMeta.ref !== 'no-referrer') fail(`Expected referrerpolicy="no-referrer", got "${webFrameMeta.ref}"`);
  // Close Website Embed -> iframe unmounts
  await alice.click('.md-embed-card.is-web .md-embed-btn.is-primary');
  await alice.waitFor(`!document.querySelector('.md-embed-card.is-web iframe.md-embed-frame')`, 5000, 'web embed iframe unmounted');

  // Bare YouTube Short -> renders lazy iframe directly with strict-origin-when-cross-origin (fixes Error 153, no misleading Play gate)
  // Bare website link -> compact private link card (no broken iframe)
  await alice.fill('#message-input', 'https://youtube.com/shorts/rXM6_AiisB4\n\nhttps://tafsir.app');
  await alice.click('#send-btn');
  await alice.waitFor(`Boolean(document.querySelector('.md-embed-card.is-video iframe.md-embed-frame')) && Boolean(document.querySelector('a.md-link-card[href="https://tafsir.app/"]'))`, 5000, 'bare YouTube Short iframe & link card rendered directly');
  const ytMeta = await alice.evalJs(`(() => {
    const f = document.querySelector('.md-embed-card.is-video iframe.md-embed-frame');
    return {
      src: f.getAttribute('src'),
      ref: f.getAttribute('referrerpolicy'),
      loading: f.getAttribute('loading'),
      hasGate: Boolean(document.querySelector('.md-embed-card.is-video .md-embed-run-btn')),
    };
  })()`);
  if (ytMeta.src !== 'https://www.youtube-nocookie.com/embed/rXM6_AiisB4') fail(`Unexpected YT src: ${ytMeta.src}`);
  if (ytMeta.ref !== 'strict-origin-when-cross-origin') fail(`Expected strict-origin-when-cross-origin for YT, got "${ytMeta.ref}"`);
  if (ytMeta.loading !== 'lazy' || ytMeta.hasGate) fail(`Expected lazy direct video iframe without Play gate: ${JSON.stringify(ytMeta)}`);
  ok('11. Click-to-load Website Embed, Direct Video/Link Cards (YT Error 153 fix) & Mini-App OK');

  // 12. Seeded Sandbox Showcase Mini-Apps + Insert Drawing / Math Whiteboard Modal
  await alice.evalJs(`(() => {
    const row = Array.from(document.querySelectorAll('.thread-item')).find((el) => el.textContent.includes('Sandbox'));
    if (!row) throw new Error('Sandbox thread item not found');
    row.click();
  })()`);
  await alice.waitFor(
    `(() => {
      const txt = document.getElementById('messages-list').innerText;
      return txt.includes('Language by Examples') && txt.includes('Sketch & Math Whiteboard');
    })()`,
    8000,
    'Sandbox showcase mini-app cards rendered'
  );
  const sbIframesBefore = await alice.evalJs(`document.querySelectorAll('iframe.md-embed-frame').length`);
  if (sbIframesBefore !== 0) fail(`Expected 0 iframes in Sandbox before clicking Run, got ${sbIframesBefore}`);
  await alice.click('.md-embed-card.is-app .md-embed-run-btn');
  await alice.waitFor(`Boolean(document.querySelector('.md-embed-card.is-app iframe.md-embed-frame'))`, 5000, 'Sandbox flashcards iframe mounted');
  const sbSandbox = await alice.evalJs(`document.querySelector('.md-embed-card.is-app iframe.md-embed-frame').getAttribute('sandbox')`);
  if (sbSandbox !== 'allow-scripts') fail(`Expected Sandbox mini-app sandbox="allow-scripts", got "${sbSandbox}"`);
  // Expand to full-screen app overlay and verify it fills the viewport
  await alice.click('.md-embed-card.is-app .md-embed-expand-btn');
  const fullMeta = await alice.evalJs(`(() => {
    const card = document.querySelector('.md-embed-card.is-expanded');
    if (!card) return null;
    const r = card.getBoundingClientRect();
    return { w: r.width, h: r.height, iw: window.innerWidth, ih: window.innerHeight };
  })()`);
  if (!fullMeta || Math.abs(fullMeta.w - fullMeta.iw) > 2 || Math.abs(fullMeta.h - fullMeta.ih) > 2) {
    fail(`Expanded mini-app did not fill viewport: ${JSON.stringify(fullMeta)}`);
  }
  await alice.click('.md-embed-card.is-expanded .md-embed-expand-btn');
  await alice.waitFor(`!document.querySelector('.md-embed-card.is-expanded')`, 5000, 'mini-app exited full-screen');
  await alice.click('.md-embed-card.is-app .md-embed-btn.is-primary');

  // Insert Drawing modal -> toggle Math Grid -> draw stroke -> attach PNG
  await alice.click('#draw-btn');
  await alice.waitFor(`document.getElementById('drawing-modal').open`, 5000, 'drawing modal open');
  await alice.click('#drawing-grid-btn');
  await alice.evalJs(`(() => {
    const c = document.getElementById('drawing-canvas');
    const r = c.getBoundingClientRect();
    const x1 = r.left + r.width * 0.2, y1 = r.top + r.height * 0.3;
    const x2 = r.left + r.width * 0.7, y2 = r.top + r.height * 0.6;
    c.dispatchEvent(new PointerEvent('pointerdown', { clientX: x1, clientY: y1, button: 0, pointerId: 1, pointerType: 'mouse', bubbles: true }));
    c.dispatchEvent(new PointerEvent('pointermove', { clientX: x2, clientY: y2, button: 0, pointerId: 1, pointerType: 'mouse', bubbles: true }));
    c.dispatchEvent(new PointerEvent('pointerup', { clientX: x2, clientY: y2, button: 0, pointerId: 1, pointerType: 'mouse', bubbles: true }));
  })()`);
  await alice.click('#drawing-insert-btn');
  await alice.waitFor(`!document.getElementById('drawing-modal').open`, 5000, 'drawing modal closed');
  await alice.waitFor(
    `(() => {
      const txt = document.getElementById('pending-attachments').innerText;
      return txt.includes('drawing-') && txt.includes('.png') && !document.getElementById('send-btn').disabled;
    })()`,
    5000,
    'drawing PNG attachment chip'
  );
  ok('12. Seeded Sandbox Mini-Apps & Insert Drawing Whiteboard OK');

  // 13. Slash Menu + Upgraded Whiteboard (Arrow, Text, Re-edit) + Save as Template + Broadcast Channel
  // 13a. Clear Sandbox pending chip from Test 12, test "/" Slash Menu
  await alice.evalJs(`document.querySelector('.pending-chip-remove')?.click()`);
  await alice.fill('#message-input', '/tab');
  await alice.evalJs(`document.getElementById('message-input').dispatchEvent(new Event('input', { bubbles: true }))`);
  await alice.waitFor(`!document.getElementById('slash-menu').hidden && document.getElementById('slash-menu').innerText.includes('/table')`, 5000, 'slash menu /table');
  await alice.evalJs(`document.getElementById('message-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`);
  await alice.waitFor(`document.getElementById('slash-menu').hidden && document.getElementById('message-input').value.includes('| Column A |')`, 5000, 'slash menu inserted table');

  // /insert triggers file picker input
  await alice.evalJs(`(() => {
    window.__insertClicked = false;
    const inp = document.getElementById('attach-file-input');
    const handler = (ev) => { ev.preventDefault(); window.__insertClicked = true; inp.removeEventListener('click', handler); };
    inp.addEventListener('click', handler);
  })()`);
  await alice.fill('#message-input', '/ins');
  await alice.evalJs(`document.getElementById('message-input').dispatchEvent(new Event('input', { bubbles: true }))`);
  await alice.waitFor(`!document.getElementById('slash-menu').hidden && document.getElementById('slash-menu').innerText.includes('/insert')`, 5000, 'slash menu /insert');
  await alice.evalJs(`document.getElementById('message-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`);
  await alice.waitFor(`window.__insertClicked === true`, 5000, '/insert triggered attach-file-input click');

  // 13a-expanded. Slash Menu remains visible inside viewport when composer is expanded
  await alice.click('#composer-expand-btn');
  await alice.waitFor(`document.getElementById('thread-view').classList.contains('composer-expanded')`, 5000, 'composer expanded');
  await alice.fill('#message-input', '/check');
  await alice.evalJs(`document.getElementById('message-input').dispatchEvent(new Event('input', { bubbles: true }))`);
  await alice.waitFor(`(() => {
    const m = document.getElementById('slash-menu');
    if (!m || m.hidden || !m.innerText.includes('/checklist')) return false;
    const r = m.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= window.innerHeight && r.height > 20;
  })()`, 5000, 'expanded composer slash menu visible in viewport');
  await alice.evalJs(`document.getElementById('message-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`);
  await alice.waitFor(`document.getElementById('slash-menu').hidden && document.getElementById('message-input').value.includes('- [ ] First task')`, 5000, 'expanded composer slash menu inserted checklist');

  // Expanded composer /draw inserts inline media tag + shows contextual Edit/Blur bar + persists inline Edit button
  await alice.fill('#message-input', '/draw');
  await alice.evalJs(`document.getElementById('message-input').dispatchEvent(new Event('input', { bubbles: true }))`);
  await alice.waitFor(`!document.getElementById('slash-menu').hidden && document.getElementById('slash-menu').innerText.includes('/draw')`, 5000, 'expanded composer slash menu /draw');
  await alice.evalJs(`document.getElementById('message-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`);
  await alice.waitFor(`document.getElementById('drawing-modal').open`, 5000, 'drawing modal opened in expanded composer');
  await alice.evalJs(`(() => {
    const c = document.getElementById('drawing-canvas');
    const r = c.getBoundingClientRect();
    c.dispatchEvent(new PointerEvent('pointerdown', { clientX: r.left + r.width * 0.2, clientY: r.top + r.height * 0.3, button: 0, pointerId: 11, pointerType: 'mouse', bubbles: true }));
    c.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + r.width * 0.7, clientY: r.top + r.height * 0.6, button: 0, pointerId: 11, pointerType: 'mouse', bubbles: true }));
    c.dispatchEvent(new PointerEvent('pointerup', { clientX: r.left + r.width * 0.7, clientY: r.top + r.height * 0.6, button: 0, pointerId: 11, pointerType: 'mouse', bubbles: true }));
  })()`);
  await alice.click('#drawing-insert-btn');
  await alice.waitFor(`!document.getElementById('drawing-modal').open && document.getElementById('message-input').value.includes('](media:')`, 5000, 'expanded composer inserted inline media tag');
  await alice.waitFor(`!document.getElementById('composer-inline-media-bar').hidden && Boolean(document.querySelector('#composer-inline-media-bar .inline-media-edit-btn'))`, 5000, 'expanded composer inline media bar visible');
  await alice.click('#composer-inline-media-bar .inline-media-edit-btn');
  await alice.waitFor(`document.getElementById('drawing-modal').open && document.getElementById('drawing-modal-title').textContent.includes('Edit Drawing')`, 5000, 'Edit Drawing modal opened from expanded composer bar');
  await alice.click('#drawing-insert-btn');
  await alice.waitFor(`!document.getElementById('drawing-modal').open`, 5000, 'Edit Drawing modal saved');

  // Expanded composer pasting an image inserts inline Markdown with dimensions (no top chip)
  await alice.evalJs(`(async () => {
    const c = document.createElement('canvas');
    c.width = 240; c.height = 160;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#10b981'; ctx.fillRect(0, 0, 240, 160);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const f = new File([blob], 'pasted.png', { type: 'image/png' });
    const ta = document.getElementById('message-input');
    ta.value += '\\n';
    ta.setSelectionRange(ta.value.length, ta.value.length);
    const ev = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'clipboardData', {
      value: { items: [{ kind: 'file', type: 'image/png', getAsFile: () => f }], files: [f] },
    });
    ta.dispatchEvent(ev);
  })()`);
  await alice.waitFor(`document.getElementById('message-input').value.includes('![pasted.png|240x160 (1.50:1)](media:')`, 5000, 'expanded composer pasted image as inline markdown with dimensions');
  await alice.waitFor(`document.getElementById('pending-attachments').hidden`, 5000, 'no top chip clutter in expanded composer');
  await alice.waitFor(`!document.getElementById('composer-inline-media-bar').hidden && document.querySelector('#composer-inline-media-bar .inline-media-edit-btn').textContent.includes('Edit / Blur')`, 5000, 'expanded composer inline bar shows Edit / Blur for pasted photo');

  // Expanded composer inline drafts survive page reload (thumbnail + Edit Drawing vector data)
  await alice.evalJs(`new Promise((r) => setTimeout(r, 850))`);
  await alice.evalJs(`location.reload()`);
  await alice.waitFor(`Boolean(document.getElementById('message-input')) && document.getElementById('message-input').value.includes('![drawing-') && document.getElementById('message-input').value.includes('![pasted.png|240x160 (1.50:1)](media:')`, 8000, 'expanded composer draft text restored after reload');
  await alice.click('#composer-expand-btn');
  await alice.waitFor(`document.getElementById('thread-view').classList.contains('composer-expanded')`, 5000, 'composer re-expanded after reload');
  await alice.evalJs(`(() => {
    const ta = document.getElementById('message-input');
    const idx = ta.value.indexOf('![drawing-') + 2;
    ta.setSelectionRange(idx, idx);
    ta.dispatchEvent(new Event('click', { bubbles: true }));
  })()`);
  await alice.waitFor(`!document.getElementById('composer-inline-media-bar').hidden && Boolean(document.querySelector('#composer-inline-media-bar .inline-media-bar-thumb')?.getAttribute('src'))`, 5000, 'reloaded expanded draft inline media bar shows thumbnail');
  await alice.click('#composer-inline-media-bar .inline-media-edit-btn');
  await alice.waitFor(`document.getElementById('drawing-modal').open && document.getElementById('drawing-modal-title').textContent.includes('Edit Drawing')`, 5000, 'Edit Drawing vector data survived page reload');
  await alice.click('#drawing-close-btn');
  await alice.waitFor(`!document.getElementById('drawing-modal').open`, 5000, 'drawing modal closed after reload check');

  // Expanded composer attaching .txt and .pdf inserts inline between paragraphs (no top chip)
  await alice.evalJs(`(() => {
    const ta = document.getElementById('message-input');
    ta.value += '\\nParagraph before\\n';
    ta.setSelectionRange(ta.value.length, ta.value.length);
    const fTxt = new File(['Hello inline text 4242'], 'readme.txt', { type: 'text/plain' });
    const fPdf = new File(['%PDF-1.4 mock'], 'guide.pdf', { type: 'application/pdf' });
    const dt = new DataTransfer();
    dt.items.add(fTxt);
    dt.items.add(fPdf);
    const inp = document.getElementById('attach-file-input');
    inp.files = dt.files;
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await alice.waitFor(`document.getElementById('message-input').value.includes('[readme.txt](media:') && document.getElementById('message-input').value.includes('[guide.pdf](media:')`, 5000, 'expanded composer inserted txt and pdf inline');
  await alice.waitFor(`document.getElementById('pending-attachments').hidden`, 5000, 'no top chip clutter for inline txt/pdf');

  await alice.click('#send-btn');
  await alice.waitFor(`!document.getElementById('thread-view').classList.contains('composer-expanded')`, 5000, 'composer auto-collapsed after send');
  await alice.waitFor(`Boolean(document.querySelector('#messages-list .md-inline-media-wrap .attachment-edit-drawing-btn'))`, 5000, 'rendered inline drawing has Edit button');
  await alice.waitFor(`document.querySelectorAll('#messages-list .md-media-file-card').length >= 2 && Boolean(document.querySelector('#messages-list .md-media-txt-toggle'))`, 5000, 'rendered inline txt and pdf cards');
  await alice.click('#messages-list .md-media-txt-toggle');
  await alice.waitFor(`Boolean(document.querySelector('#messages-list .md-media-txt-preview:not([hidden])')) && document.querySelector('#messages-list .md-media-txt-preview').textContent.includes('4242')`, 5000, 'inline txt preview loads file contents');

  // /code slash command -> Jupyter-style runnable JS cell -> Run -> Clear
  await alice.fill('#message-input', '/code');
  await alice.evalJs(`document.getElementById('message-input').dispatchEvent(new Event('input', { bubbles: true }))`);
  await alice.waitFor(`!document.getElementById('slash-menu').hidden && document.getElementById('slash-menu').innerText.includes('/code')`, 5000, 'slash menu /code');
  await alice.evalJs(`document.getElementById('message-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`);
  await alice.waitFor(`document.getElementById('message-input').value.includes('\`\`\`js')`, 5000, '/code inserted js cell');
  await alice.click('#send-btn');
  await alice.waitFor(`Boolean(document.querySelector('#messages-list .md-code-run-btn'))`, 5000, 'rendered runnable JS code cell');
  await alice.click('#messages-list .md-code-run-btn');
  await alice.waitFor(`Boolean(document.querySelector('#messages-list .md-code-output:not([hidden])')) && document.querySelector('#messages-list .md-code-output').textContent.includes('Sum: 20') && document.querySelector('#messages-list .md-code-output').textContent.includes('Out: 5')`, 6000, 'JS code cell inline output');
  await alice.click('#messages-list .md-code-clear-btn');
  await alice.waitFor(`document.querySelector('#messages-list .md-code-output').hidden`, 3000, 'JS code cell output cleared');

  // Share (.html) standalone export bundles v1.1.x helpers, styles & attribution
  const htmlExportOk = await alice.evalJs(`(async () => {
    const html = await window.ThreadsPublish.generateOfflineHtml({
      id: 'exp-1', title: 'Test Export', color: '#10b981', verifiable: false,
      createdAt: Date.now(), updatedAt: Date.now(),
      messages: [{ id: 'm1', text: '\`\`\`js\\n1+1\\n\`\`\`\\n\\nhttps://tafsir.app', createdAt: Date.now(), attachments: [] }],
    }, { passphrase: null });
    return html.includes('buildCodeCellSrcdoc') &&
      html.includes('__threadsResolveMediaBlob') &&
      html.includes('.md-code-cell') &&
      html.includes('.md-link-card') &&
      html.includes('Made with Threads');
  })()`);
  if (!htmlExportOk) fail('generateOfflineHtml missing v1.1.x helpers/styles/attribution');

  // 13b. Open Whiteboard via /draw, use Arrow + Text tools, send, and re-edit posted drawing
  await alice.fill('#message-input', '/draw');
  await alice.evalJs(`document.getElementById('message-input').dispatchEvent(new Event('input', { bubbles: true }))`);
  await alice.waitFor(`!document.getElementById('slash-menu').hidden && document.getElementById('slash-menu').innerText.includes('/draw')`, 5000, 'slash menu /draw');
  await alice.evalJs(`document.getElementById('message-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`);
  await alice.waitFor(`document.getElementById('drawing-modal').open`, 5000, 'drawing modal opened via /draw');
  await alice.click('.drawing-tool-btn[data-tool="arrow"]');
  await alice.evalJs(`(() => {
    const c = document.getElementById('drawing-canvas');
    const r = c.getBoundingClientRect();
    c.dispatchEvent(new PointerEvent('pointerdown', { clientX: r.left + r.width * 0.15, clientY: r.top + r.height * 0.25, button: 0, pointerId: 2, pointerType: 'mouse', bubbles: true }));
    c.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + r.width * 0.65, clientY: r.top + r.height * 0.55, button: 0, pointerId: 2, pointerType: 'mouse', bubbles: true }));
    c.dispatchEvent(new PointerEvent('pointerup', { clientX: r.left + r.width * 0.65, clientY: r.top + r.height * 0.55, button: 0, pointerId: 2, pointerType: 'mouse', bubbles: true }));
  })()`);
  await alice.click('.drawing-tool-btn[data-tool="text"]');
  await alice.evalJs(`(() => {
    const c = document.getElementById('drawing-canvas');
    const r = c.getBoundingClientRect();
    c.dispatchEvent(new PointerEvent('pointerdown', { clientX: r.left + r.width * 0.3, clientY: r.top + r.height * 0.7, button: 0, pointerId: 3, pointerType: 'mouse', bubbles: true }));
  })()`);
  await alice.waitFor(`!document.getElementById('drawing-text-input').hidden`, 5000, 'canvas text input open');
  await alice.fill('#drawing-text-input', 'E=mc2');
  await alice.evalJs(`document.getElementById('drawing-text-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`);
  await alice.click('#drawing-insert-btn');
  await alice.waitFor(`!document.getElementById('drawing-modal').open && !document.getElementById('send-btn').disabled`, 5000, 'upgraded drawing attached');
  await alice.click('#send-btn');
  await alice.waitFor(`Boolean(document.querySelector('.attachment-edit-drawing-btn'))`, 8000, 'posted drawing Edit button rendered');
  await alice.click('.attachment-edit-drawing-btn');
  await alice.waitFor(`document.getElementById('drawing-modal').open && document.getElementById('drawing-modal-title').textContent.includes('Edit Drawing')`, 5000, 're-edit drawing modal open');
  await alice.click('#drawing-insert-btn');
  await alice.waitFor(`!document.getElementById('drawing-modal').open`, 5000, 're-edited drawing saved');

  // 13c. Verify empty Templates state first, then Save as Template -> appears & clones
  await alice.click('#data-menu-btn');
  await alice.waitFor(`document.getElementById('data-menu').matches(':popover-open')`, 5000, 'data menu open for empty templates');
  await alice.click('#my-templates-btn');
  await alice.waitFor(`document.getElementById('thread-modal').open && document.getElementById('template-grid').innerText.includes('No saved templates yet')`, 5000, 'empty templates state shown');
  await alice.click('#modal-close-btn');
  await alice.waitFor(`!document.getElementById('thread-modal').open`, 5000, 'templates modal closed');

  await alice.click('#thread-menu-btn');
  await alice.waitFor(`document.getElementById('thread-menu').matches(':popover-open')`, 5000, 'thread menu open');
  await alice.click('#save-template-btn');
  await alice.waitFor(`document.getElementById('save-template-modal').open`, 5000, 'save template modal open');
  await alice.fill('#save-template-name', 'My Study Pack');
  await alice.evalJs(`document.getElementById('save-template-form').requestSubmit()`);
  await alice.waitFor(`!document.getElementById('save-template-modal').open`, 5000, 'save template modal closed');
  await alice.click('#data-menu-btn');
  await alice.waitFor(`document.getElementById('data-menu').matches(':popover-open')`, 5000, 'data menu open');
  await alice.click('#my-templates-btn');
  await alice.waitFor(`document.getElementById('thread-modal').open && document.getElementById('template-grid').innerText.includes('My Study Pack')`, 5000, 'custom template listed');
  await alice.fill('#thread-name-input', 'Study Copy');
  await alice.evalJs(`document.getElementById('thread-modal-form').requestSubmit()`);
  await alice.waitFor(`document.getElementById('chat-title').textContent.includes('Study Copy') && document.getElementById('messages-list').innerText.includes('Welcome to your Sandbox')`, 8000, 'custom template cloned messages');

  // 13d. Broadcast Channel (Alice publishes read-only #live= link -> Bob subscribes read-only)
  await alice.click('#data-menu-btn');
  await alice.waitFor(`document.getElementById('data-menu').matches(':popover-open')`, 5000, 'data menu open for broadcast');
  await alice.click('#new-broadcast-btn');
  await alice.waitFor(`document.getElementById('thread-modal').open`, 5000, 'new broadcast modal open');
  await alice.fill('#thread-name-input', 'Village News');
  await alice.evalJs(`document.getElementById('thread-modal-form').requestSubmit()`);
  await alice.waitFor(`document.getElementById('chat-title').textContent.includes('Village News')`, 8000, 'broadcast channel created');
  await alice.fill('#message-input', 'First broadcast update');
  await alice.click('#send-btn');
  await alice.waitFor(`document.getElementById('messages-list').innerText.includes('First broadcast update')`, 8000, 'first broadcast posted');
  const bcLink = await alice.evalJs(`(async () => {
    let copied = '';
    const orig = navigator.clipboard?.writeText?.bind(navigator.clipboard);
    if (navigator.clipboard) navigator.clipboard.writeText = async (t) => { copied = t; };
    document.getElementById('readonly-action-btn').click();
    for (let i = 0; i < 40 && !copied; i++) await new Promise((r) => setTimeout(r, 100));
    if (orig && navigator.clipboard) navigator.clipboard.writeText = orig;
    return copied;
  })()`);
  if (!bcLink || !bcLink.includes('#live=')) fail(`Broadcast subscribe link not generated: "${bcLink}"`);
  const bcHash = '#' + bcLink.split('#')[1];
  await bob.evalJs(`window.location.hash = ${JSON.stringify(bcHash)}`);
  await bob.waitFor(
    `document.getElementById('chat-title').textContent.includes('Village News') && document.getElementById('messages-list').innerText.includes('First broadcast update')`,
    12000,
    'Bob subscribed to broadcast channel'
  );
  const bobBcState = await bob.evalJs(`({
    composerHidden: Boolean(document.getElementById('composer-wrap')?.hidden),
    banner: document.getElementById('readonly-banner-text')?.textContent || '',
  })`);
  if (!bobBcState.composerHidden) fail('Bob composer should be hidden in read-only Broadcast Channel');
  if (!/Broadcast Channel.*read-only/i.test(bobBcState.banner)) fail(`Unexpected Bob broadcast banner: "${bobBcState.banner}"`);
  await alice.fill('#message-input', 'Second broadcast update');
  await alice.click('#send-btn');
  await alice.waitFor(`document.getElementById('messages-list').innerText.includes('Second broadcast update')`, 8000, 'second broadcast posted');
  await bob.waitFor(
    `document.getElementById('messages-list').innerText.includes('Second broadcast update')`,
    15000,
    'Bob received second broadcast update'
  );
  ok('13. Slash Menu, Upgraded Whiteboard (Arrow/Text/Re-edit), Save as Template & Broadcast Channel OK');

  // 14. Snapchat Features: Photo Markup + QR Share Card PNG + View-Once & Disappearing Messages
  // 14a. QR Share Card PNG for Alice's Public ID and Broadcast Channel
  await alice.click('#data-menu-btn');
  await alice.waitFor(`document.getElementById('data-menu').matches(':popover-open')`, 5000, 'data menu open for QR card');
  await alice.click('#my-qr-card-btn');
  await alice.waitFor(`document.getElementById('qr-card-modal').open`, 5000, 'QR card modal open');
  const myQrMeta = await alice.evalJs(`(() => {
    const c = document.getElementById('qr-card-canvas');
    return { w: c.width, h: c.height, png: c.toDataURL('image/png').length };
  })()`);
  if (myQrMeta.w !== 720 || myQrMeta.h !== 900 || myQrMeta.png < 1000) {
    fail(`Invalid My QR card canvas: ${JSON.stringify(myQrMeta)}`);
  }
  await alice.click('#qr-card-close-btn');
  await alice.waitFor(`!document.getElementById('qr-card-modal').open`, 5000, 'QR card modal closed');

  // Broadcast Channel QR Card from owner banner
  await alice.click('#readonly-qr-btn');
  await alice.waitFor(`document.getElementById('qr-card-modal').open && document.getElementById('qr-card-modal-title').textContent.includes('Channel QR')`, 8000, 'Broadcast Channel QR card open');
  await alice.click('#qr-card-close-btn');

  // 14b. Switch to Sandbox -> Photo Markup -> View-Once -> Disappearing Timer
  await alice.evalJs(`(() => {
    const row = Array.from(document.querySelectorAll('.thread-item')).find((el) => el.textContent.includes('Sandbox'));
    if (!row) throw new Error('Sandbox not found for Test 14');
    row.click();
  })()`);
  await alice.waitFor(`document.getElementById('chat-title').textContent.includes('Sandbox')`, 5000, 'Sandbox selected');

  // Attach synthetic PNG via cameraFileInput -> Markup button -> draw stroke -> Apply Markup
  await alice.evalJs(`(async () => {
    const c = document.createElement('canvas');
    c.width = 240; c.height = 160;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0ea5e9'; ctx.fillRect(0, 0, 240, 160);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const f = new File([blob], 'photo.png', { type: 'image/png' });
    const dt = new DataTransfer(); dt.items.add(f);
    const inp = document.getElementById('camera-file-input');
    inp.files = dt.files;
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await alice.waitFor(`Boolean(document.querySelector('.pending-chip-open'))`, 5000, 'tappable thumbnail chip on photo');
  await alice.click('.pending-chip-open');
  await alice.waitFor(`document.getElementById('drawing-modal').open && !document.getElementById('lightbox').open && document.getElementById('drawing-modal-title').textContent.includes('Markup Photo') && Boolean(document.querySelector('.drawing-tool-btn[data-tool="blur"]'))`, 5000, 'thumbnail opens Markup Photo modal directly with Blur tool');
  await alice.click('.drawing-tool-btn[data-tool="blur"]');
  await alice.evalJs(`(() => {
    const c = document.getElementById('drawing-canvas');
    const r = c.getBoundingClientRect();
    c.dispatchEvent(new PointerEvent('pointerdown', { clientX: r.left + r.width * 0.25, clientY: r.top + r.height * 0.3, button: 0, pointerId: 14, pointerType: 'mouse', bubbles: true }));
    c.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + r.width * 0.65, clientY: r.top + r.height * 0.4, button: 0, pointerId: 14, pointerType: 'mouse', bubbles: true }));
    c.dispatchEvent(new PointerEvent('pointerup', { clientX: r.left + r.width * 0.65, clientY: r.top + r.height * 0.4, button: 0, pointerId: 14, pointerType: 'mouse', bubbles: true }));
  })()`);
  await alice.click('.drawing-tool-btn[data-tool="pen"]');
  await alice.evalJs(`(() => {
    const c = document.getElementById('drawing-canvas');
    const r = c.getBoundingClientRect();
    c.dispatchEvent(new PointerEvent('pointerdown', { clientX: r.left + r.width * 0.2, clientY: r.top + r.height * 0.2, button: 0, pointerId: 4, pointerType: 'mouse', bubbles: true }));
    c.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + r.width * 0.7, clientY: r.top + r.height * 0.7, button: 0, pointerId: 4, pointerType: 'mouse', bubbles: true }));
    c.dispatchEvent(new PointerEvent('pointerup', { clientX: r.left + r.width * 0.7, clientY: r.top + r.height * 0.7, button: 0, pointerId: 4, pointerType: 'mouse', bubbles: true }));
  })()`);
  await alice.click('#drawing-insert-btn');
  await alice.waitFor(`!document.getElementById('drawing-modal').open && document.getElementById('pending-attachments').innerText.includes('markup-')`, 5000, 'markup PNG applied');
  await alice.evalJs(`document.querySelector('.pending-chip-remove')?.click()`);

  // View-Once text message -> hidden until tapped -> opened -> cleared on close
  await alice.click('#view-once-btn');
  await alice.waitFor(`document.getElementById('view-once-btn').getAttribute('aria-pressed') === 'true'`, 3000, 'view-once active');
  await alice.fill('#message-input', 'Top secret code 9944');
  await alice.click('#send-btn');
  await alice.waitFor(`Boolean(document.querySelector('.view-once-pill.is-sealed'))`, 5000, 'view-once sealed pill rendered');
  const voLeaked = await alice.evalJs(`document.getElementById('messages-list').innerText.includes('9944')`);
  if (voLeaked) fail('View-once plaintext leaked into message list before opening');
  await alice.click('.view-once-pill.is-sealed');
  await alice.waitFor(`document.getElementById('view-once-modal').open && document.getElementById('view-once-body').innerText.includes('9944')`, 5000, 'view-once modal opened');
  await alice.click('#view-once-done-btn');
  await alice.waitFor(`!document.getElementById('view-once-modal').open && Boolean(document.querySelector('.view-once-pill.is-opened'))`, 5000, 'view-once cleared pill rendered');

  // Disappearing timer toggle -> 24h -> timer badge on new message
  await alice.click('#thread-menu-btn');
  await alice.waitFor(`document.getElementById('thread-menu').matches(':popover-open')`, 5000, 'thread menu open for timer');
  await alice.click('#disappear-timer-btn');
  await alice.waitFor(`document.getElementById('disappear-timer-label').textContent.includes('24h')`, 5000, 'disappearing timer set to 24h');
  await alice.fill('#message-input', 'Temp 24h note');
  await alice.click('#send-btn');
  await alice.waitFor(`document.getElementById('messages-list').innerText.includes('Temp 24h note') && Boolean(document.querySelector('.msg-timer-badge'))`, 5000, 'disappearing timer badge rendered');
  ok('14. Photo Markup, QR Share Card PNG, View-Once & Disappearing Messages OK');

  // 15. Social Growth Loop: Publish Channel to Browse -> Follow on Browse Channels tab -> Emoji Reactions -> Publish Private Thread as Course to Browse
  await alice.evalJs(`(() => {
    const row = Array.from(document.querySelectorAll('.thread-item')).find((el) => el.textContent.includes('Village News'));
    if (!row) throw new Error('Village News channel not found');
    row.click();
  })()`);
  await alice.waitFor(`document.getElementById('chat-title').textContent.includes('Village News')`, 5000, 'Village News open');
  await alice.click('#readonly-discover-btn');
  await alice.waitFor(`document.getElementById('publish-channel-modal').open`, 5000, 'publish channel modal open');
  await alice.fill('#publish-channel-desc', 'Direct village harvest & real prices');
  await alice.evalJs(`document.getElementById('publish-channel-form').requestSubmit()`);
  await alice.waitFor(`!document.getElementById('publish-channel-modal').open && document.getElementById('readonly-discover-btn').textContent.includes('On Browse')`, 8000, 'channel published to Browse');

  // Alice reacts 🔥 on First broadcast update
  await alice.evalJs(`(() => {
    const btn = document.querySelector('.msg-reaction-btn[data-emoji="🔥"]');
    if (!btn) throw new Error('Reaction button not found');
    btn.click();
  })()`);
  await alice.waitFor(`document.querySelector('.msg-reaction-btn[data-emoji="🔥"]')?.textContent.includes('1')`, 5000, 'Alice reaction count 1');

  // Verify Welcome CTA & menu link directly to Browse (no duplicate Discover modal)
  const navLinksCheck = await charlie.evalJs(`(() => {
    const emptyBtn = document.getElementById('empty-discover-btn');
    const menuBtn = document.getElementById('discover-channels-btn');
    const oldModal = document.getElementById('discover-modal');
    return {
      ok:
        Boolean(emptyBtn && emptyBtn.getAttribute('href') === './directory.html') &&
        Boolean(menuBtn && menuBtn.getAttribute('href') === './directory.html?tab=channels') &&
        !oldModal,
      emptyHref: emptyBtn && emptyBtn.getAttribute('href'),
      menuHref: menuBtn && menuBtn.getAttribute('href'),
      hasOldModal: Boolean(oldModal),
    };
  })()`);
  if (!navLinksCheck.ok) fail(`Expected Browse nav links & retired discover-modal: ${JSON.stringify(navLinksCheck)}`);

  // Charlie opens Browse → Channels tab -> clicks Follow -> lands in Village News read-only
  const charlieOrigin = await charlie.evalJs(`location.origin`);
  await charlie.evalJs(`location.href = ${JSON.stringify(`${charlieOrigin}/directory.html?tab=channels`)}`);
  await charlie.waitFor(
    `location.pathname.endsWith('/directory.html') && document.querySelector('.browse-tab.is-active')?.dataset.section === 'channels' && Boolean(document.getElementById('req-grid')) && document.getElementById('req-grid').innerText.includes('Village News')`,
    8000,
    'Browse Channels tab lists Village News'
  );
  const channelNotInAll = await charlie.evalJs(`(() => {
    document.querySelector('.browse-tab[data-section="all"]')?.click();
    const leaked = document.getElementById('req-grid').innerText.includes('Village News');
    document.querySelector('.browse-tab[data-section="channels"]')?.click();
    return !leaked;
  })()`);
  if (!channelNotInAll) fail('Expected Village News channel NOT to appear in All Requests tab');
  await charlie.evalJs(`(() => {
    const btn = Array.from(document.querySelectorAll('#req-grid a')).find((a) => a.textContent.includes('Follow'));
    if (!btn) throw new Error('Follow button not found on Browse Channels tab');
    btn.click();
  })()`);
  await charlie.waitFor(`document.getElementById('chat-title').textContent.includes('Village News') && document.getElementById('messages-list').innerText.includes('First broadcast update')`, 10000, 'Charlie followed Village News from Browse');
  const charlieFireText = await charlie.evalJs(`document.querySelector('.msg-reaction-btn[data-emoji="🔥"]')?.textContent || ''`);
  if (!charlieFireText.includes('1') || charlieFireText.includes('2')) {
    fail(`Expected Charlie to see 🔥 1 (not sender's local myReactions), got "${charlieFireText}"`);
  }
  await charlie.evalJs(`document.querySelector('.msg-reaction-btn[data-emoji="👍"]')?.click()`);
  await charlie.waitFor(`document.querySelector('.msg-reaction-btn[data-emoji="👍"]')?.classList.contains('is-reacted')`, 5000, 'Charlie reaction active');

  // Alice creates a normal private thread with 2 chapters and publishes it as a Course to Browse (default tab)
  await alice.click('#new-thread-btn');
  await alice.waitFor(
    `!document.getElementById('thread-view').hidden && !document.getElementById('chat-title').textContent.includes('Village News')`,
    6000,
    'new private thread active for course'
  );
  await alice.fill('#message-input', '# Chapter 1: Basics\nWelcome to Solar Energy 101.');
  await alice.waitFor(`!document.getElementById('send-btn').disabled`, 5000, 'send enabled for course chapter 1');
  await alice.click('#send-btn');
  await alice.waitFor(`document.getElementById('messages-list').innerText.includes('Solar Energy 101')`, 5000, 'course chapter 1 sent');
  await alice.fill('#message-input', '# Chapter 2: Panels\nHow photovoltaic cells work.');
  await alice.waitFor(`!document.getElementById('send-btn').disabled`, 5000, 'send enabled for course chapter 2');
  await alice.click('#send-btn');
  await alice.waitFor(`document.getElementById('messages-list').innerText.includes('photovoltaic cells')`, 5000, 'course chapter 2 sent');
  await alice.click('#publish-thread-btn');
  await alice.waitFor(`document.getElementById('publish-modal').open`, 5000, 'publish modal open for course');
  await alice.evalJs(`(() => {
    const sel = document.getElementById('publish-browse-category');
    sel.value = 'course';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await alice.waitFor(`!document.getElementById('publish-browse-listed').hidden && document.getElementById('publish-browse-open-link').getAttribute('href').includes('tab=courses')`, 8000, 'private thread published as Course to Browse');
  await alice.click('#publish-close-btn');

  // Charlie opens Browse (default tab MUST be Courses), sees the 2-chapter course, NOT in All Requests, and opens it read-only
  await charlie.evalJs(`location.href = ${JSON.stringify(`${charlieOrigin}/directory.html`)}`);
  await charlie.waitFor(
    `location.pathname.endsWith('/directory.html') && document.querySelector('.browse-tab.is-active')?.dataset.section === 'courses' && Boolean(document.getElementById('req-grid')) && document.getElementById('req-grid').innerText.includes('Solar Energy 101') && document.getElementById('req-grid').innerText.includes('2 chapters')`,
    8000,
    'Browse default Courses tab lists published 2-chapter course'
  );
  const courseNotInAll = await charlie.evalJs(`(() => {
    document.querySelector('.browse-tab[data-section="all"]')?.click();
    const leaked = document.getElementById('req-grid').innerText.includes('Solar Energy 101');
    document.querySelector('.browse-tab[data-section="courses"]')?.click();
    return !leaked;
  })()`);
  if (!courseNotInAll) fail('Expected published Course NOT to appear in All Requests tab');
  await charlie.evalJs(`(() => {
    const btn = Array.from(document.querySelectorAll('#req-grid a')).find((a) => a.textContent.includes('Open & Study'));
    if (!btn) throw new Error('Open & Study link not found on Browse Courses tab');
    btn.click();
  })()`);
  await charlie.waitFor(`Boolean(document.getElementById('messages-list')) && document.getElementById('messages-list').innerText.includes('Solar Energy 101') && document.getElementById('messages-list').innerText.includes('photovoltaic cells')`, 10000, 'Charlie opened published Course read-only from Browse');
  const courseViewCheck = await charlie.evalJs(`(() => {
    const title = document.getElementById('chat-title')?.textContent || '';
    const roBanner = document.getElementById('readonly-banner');
    const msgs = document.getElementById('messages-list')?.innerText || '';
    const rowCount = document.querySelectorAll('#messages-list .message-row').length;
    const splitPane = document.getElementById('split-editor-pane');
    const splitText = splitPane && !splitPane.hidden ? splitPane.innerText : '';
    return {
      ok:
        !title.toLowerCase().includes('donation') &&
        Boolean(roBanner && roBanner.hidden) &&
        !msgs.includes('Your course is live on Browse') &&
        rowCount === 2 &&
        (window.innerWidth < 1025 || splitText.includes('Solar Energy 101')),
      title,
      roHidden: roBanner ? roBanner.hidden : null,
      rowCount,
      splitStartsWithCh1: splitText.includes('Solar Energy 101'),
    };
  })()`);
  if (!courseViewCheck.ok) fail(`Course read-only view check failed: ${JSON.stringify(courseViewCheck)}`);
  // Verify Course Schedule Onboarding dialog auto-opens on Browse "Open & Study" with .ics + notifications + dedicated 🎓 cluster
  await charlie.waitFor(
    `document.getElementById('course-schedule-dialog')?.open && Boolean(document.getElementById('course-sched-ics-btn')) && Boolean(document.getElementById('course-sched-save-btn')) && Boolean(document.getElementById('course-sched-skip-btn'))`,
    5000,
    'Course schedule onboarding dialog opened automatically on Open & Study'
  );
  const courseClusterCheck = await charlie.evalJs(`(() => {
    const schoolCluster = Array.from(document.querySelectorAll('#thread-list .thread-cluster')).find((c) => c.dataset.clusterId !== 'personal' && c.textContent.includes('🎓'));
    return Boolean(schoolCluster);
  })()`);
  if (!courseClusterCheck) fail('Expected Browse Course to be placed in its own dedicated 🎓 cluster');
  await charlie.click('#course-sched-save-btn');
  await charlie.waitFor(
    `!document.getElementById('course-schedule-dialog').open && !document.getElementById('study-plan-banner').hidden`,
    5000,
    'Course schedule saved and Next Up banner shown'
  );
  ok('15. Unified Browse (Default Courses, Channels, 1-Tap Follow, Publish Private Course) & Emoji Reactions OK');

  // 16. Desktop Right-Pane Split Editor ("the big editor") "/" Slash Menu
  await alice.setViewport(1280, 800);
  await alice.click('#new-thread-btn');
  await alice.waitFor(`!document.getElementById('split-editor-pane').hidden && Boolean(document.querySelector('#split-editor-pane .docs-inline-editor'))`, 6000, 'desktop split editor open');
  await alice.fill('#split-editor-pane .docs-inline-editor', '/tab');
  await alice.waitFor(`Boolean(document.querySelector('#split-editor-pane .slash-menu:not([hidden])')) && document.querySelector('#split-editor-pane .slash-menu').innerText.includes('/table')`, 5000, 'split editor slash menu /table');
  await alice.evalJs(`document.querySelector('#split-editor-pane .docs-inline-editor').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`);
  await alice.waitFor(`document.querySelector('#split-editor-pane .docs-inline-editor').value.includes('| Column A |') && document.getElementById('messages-list').innerText.includes('Column A')`, 5000, 'split editor inserted table & live preview');
  await alice.evalJs(`(() => {
    const ta = document.querySelector('#split-editor-pane .docs-inline-editor');
    ta.value += '\\n/draw';
    ta.setSelectionRange(ta.value.length, ta.value.length);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await alice.waitFor(`Boolean(document.querySelector('#split-editor-pane .slash-menu:not([hidden])')) && document.querySelector('#split-editor-pane .slash-menu').innerText.includes('/draw')`, 5000, 'split editor slash menu /draw');
  await alice.evalJs(`document.querySelector('#split-editor-pane .docs-inline-editor').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`);
  await alice.waitFor(`document.getElementById('drawing-modal').open`, 5000, 'drawing modal opened from split editor /draw');
  await alice.evalJs(`(() => {
    const c = document.getElementById('drawing-canvas');
    const r = c.getBoundingClientRect();
    c.dispatchEvent(new PointerEvent('pointerdown', { clientX: r.left + r.width * 0.2, clientY: r.top + r.height * 0.2, button: 0, pointerId: 9, pointerType: 'mouse', bubbles: true }));
    c.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + r.width * 0.8, clientY: r.top + r.height * 0.7, button: 0, pointerId: 9, pointerType: 'mouse', bubbles: true }));
    c.dispatchEvent(new PointerEvent('pointerup', { clientX: r.left + r.width * 0.8, clientY: r.top + r.height * 0.7, button: 0, pointerId: 9, pointerType: 'mouse', bubbles: true }));
  })()`);
  await alice.click('#drawing-insert-btn');
  await alice.waitFor(`!document.getElementById('drawing-modal').open && document.querySelector('#split-editor-pane .docs-inline-editor').value.includes('![drawing-')`, 5000, 'drawing inserted inline into split editor');
  await alice.evalJs(`(() => {
    const ta = document.querySelector('#split-editor-pane .docs-inline-editor');
    const idx = ta.value.indexOf('media:');
    ta.setSelectionRange(idx, idx);
    ta.dispatchEvent(new Event('click', { bubbles: true }));
  })()`);
  await alice.waitFor(`Boolean(document.querySelector('#split-editor-pane .inline-media-bar:not([hidden])')) && Boolean(document.querySelector('#split-editor-pane .inline-media-edit-btn'))`, 5000, 'split editor inline media bar visible');
  await alice.click('#split-editor-pane .inline-media-edit-btn');
  await alice.waitFor(`document.getElementById('drawing-modal').open && document.getElementById('drawing-modal-title').textContent.includes('Edit Drawing')`, 5000, 'Edit Drawing modal opened from split editor bar');
  await alice.click('#drawing-close-btn');
  await alice.waitFor(`!document.getElementById('drawing-modal').open`, 5000, 'drawing modal closed');

  // /insert in Desktop Split Editor creates file input and inserts picked PNG inline
  await alice.evalJs(`(() => {
    const ta = document.querySelector('#split-editor-pane .docs-inline-editor');
    ta.value += '\\n/ins';
    ta.setSelectionRange(ta.value.length, ta.value.length);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await alice.waitFor(`Boolean(document.querySelector('#split-editor-pane .slash-menu:not([hidden])')) && document.querySelector('#split-editor-pane .slash-menu').innerText.includes('/insert')`, 5000, 'split editor slash menu /insert');
  await alice.evalJs(`(() => {
    const origClick = HTMLInputElement.prototype.click;
    window.__splitInsertInput = null;
    HTMLInputElement.prototype.click = function () {
      if (this.classList && this.classList.contains('split-insert-file-input')) {
        window.__splitInsertInput = this;
        HTMLInputElement.prototype.click = origClick;
        return;
      }
      return origClick.apply(this, arguments);
    };
    document.querySelector('#split-editor-pane .docs-inline-editor').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  })()`);
  await alice.waitFor(`Boolean(window.__splitInsertInput)`, 5000, 'split editor /insert created file input');
  await alice.evalJs(`(async () => {
    const c = document.createElement('canvas');
    c.width = 180; c.height = 120;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#3b82f6'; ctx.fillRect(0, 0, 180, 120);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const fImg = new File([blob], 'upload.png', { type: 'image/png' });
    const fTxt = new File(['Split inline doc'], 'notes.txt', { type: 'text/plain' });
    const dt = new DataTransfer(); dt.items.add(fImg); dt.items.add(fTxt);
    window.__splitInsertInput.files = dt.files;
    window.__splitInsertInput.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await alice.waitFor(`document.querySelector('#split-editor-pane .docs-inline-editor').value.includes('![upload.png|180x120 (1.50:1)](media:') && document.querySelector('#split-editor-pane .docs-inline-editor').value.includes('[notes.txt](media:')`, 5000, 'split editor /insert uploaded PNG and TXT inline');

  // Compact desktop rail sidebar, search flyout, wider default chat-col & split resizer
  const resizerCheck = await alice.evalJs(`(() => {
    const toggleBtn = document.getElementById('sidebar-toggle-btn');
    const sr = document.getElementById('sidebar-resizer');
    const sp = document.getElementById('split-resizer');
    const sidebar = document.querySelector('.sidebar');
    const sidebarHeader = document.querySelector('.sidebar-header');
    const railSearchBtn = document.getElementById('rail-search-btn');
    const searchWrap = document.getElementById('search-wrap');
    const threadSearch = document.getElementById('thread-search');
    const ws = document.getElementById('chat-workspace');
    const chatCol = ws && ws.querySelector('.chat-col');
    if (toggleBtn) return { ok: false, reason: 'sidebar-toggle-btn still exists' };
    if (sr) return { ok: false, reason: 'sidebar-resizer should be removed' };
    if (!sp || !sidebar || !sidebarHeader || !railSearchBtn || !searchWrap || !threadSearch || !ws || !chatCol) {
      return { ok: false, reason: 'missing layout elements' };
    }
    const sidebarW = Math.round(sidebar.getBoundingClientRect().width);
    const headerDir = getComputedStyle(sidebarHeader).flexDirection;
    if (sidebarW > 96) return { ok: false, reason: 'sidebar too wide: ' + sidebarW };
    if (headerDir !== 'column') return { ok: false, reason: 'sidebar header not column: ' + headerDir };

    // Filter pills stay hidden inside closed rail search flyout & appear when opened
    const folderTabs = document.getElementById('sidebar-folder-tabs');
    const pillsHiddenClosed = Boolean(folderTabs && folderTabs.getBoundingClientRect().width === 0);

    // Rail search flyout open & Escape close
    if (railSearchBtn.getBoundingClientRect().width <= 0) return { ok: false, reason: 'rail-search-btn not visible' };
    railSearchBtn.click();
    const searchOpened = searchWrap.classList.contains('is-open') && document.activeElement === threadSearch && Boolean(folderTabs && folderTabs.getBoundingClientRect().width > 0);
    threadSearch.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    const searchClosed = !searchWrap.classList.contains('is-open');
    if (!pillsHiddenClosed) return { ok: false, reason: 'filter pills should hide in closed rail' };

    // Rail avatar labels keep whole words readable (never split mid-word)
    const labelEl = document.querySelector('#thread-list .avatar-label-text');
    if (labelEl) {
      const ls = getComputedStyle(labelEl);
      if (ls.wordBreak !== 'normal' || parseFloat(ls.fontSize) < 11) {
        return { ok: false, reason: 'avatar label split or too small: ' + ls.wordBreak + ' / ' + ls.fontSize };
      }
    }

    // Wider default split chat-col on landing
    const defaultChatW = Math.round(chatCol.getBoundingClientRect().width);
    const spRect = sp.getBoundingClientRect();
    if (spRect.width <= 0) return { ok: false, reason: 'split-resizer not visible' };
    if (getComputedStyle(sp).cursor !== 'col-resize') return { ok: false, reason: 'cursor not col-resize' };

    // Study sidebar & resizer removed; unified My Notebook modal trigger present in header
    const studyBtn = document.getElementById('study-sidebar-btn');
    const studyCloseBtn = document.getElementById('study-sidebar-close-btn');
    const studySb = document.getElementById('study-sidebar');
    const studyResizer = document.getElementById('study-resizer');
    const nbBtn = document.getElementById('study-notebook-btn');
    if (studyBtn) return { ok: false, reason: 'study-sidebar-btn should be removed' };
    if (studyCloseBtn) return { ok: false, reason: 'study-sidebar-close-btn should be removed' };
    if (studySb) return { ok: false, reason: 'study-sidebar should be removed' };
    if (studyResizer) return { ok: false, reason: 'study-resizer should be removed' };
    if (!nbBtn || nbBtn.getBoundingClientRect().width <= 0) return { ok: false, reason: 'study-notebook-btn missing or hidden' };

    const wsRect = ws.getBoundingClientRect();
    sp.dispatchEvent(new PointerEvent('pointerdown', { clientX: spRect.left + spRect.width / 2, button: 0, pointerId: 42, pointerType: 'mouse', bubbles: true }));
    sp.dispatchEvent(new PointerEvent('pointermove', { clientX: wsRect.left + 560, button: 0, pointerId: 42, pointerType: 'mouse', bubbles: true }));
    sp.dispatchEvent(new PointerEvent('pointerup', { clientX: wsRect.left + 560, button: 0, pointerId: 42, pointerType: 'mouse', bubbles: true }));
    const cw = ws.style.getPropertyValue('--split-chat-width');
    const saved = JSON.parse(localStorage.getItem('threads_pane_widths_v2') || '{}');

    // Drag all the way left (collapse chat col)
    const dragTo = (x) => {
      const r = sp.getBoundingClientRect();
      sp.dispatchEvent(new PointerEvent('pointerdown', { clientX: r.left + r.width / 2, button: 0, pointerId: 43, pointerType: 'mouse', bubbles: true }));
      sp.dispatchEvent(new PointerEvent('pointermove', { clientX: x, button: 0, pointerId: 43, pointerType: 'mouse', bubbles: true }));
      sp.dispatchEvent(new PointerEvent('pointerup', { clientX: x, button: 0, pointerId: 43, pointerType: 'mouse', bubbles: true }));
    };
    const editorPane = document.getElementById('split-editor-pane');
    dragTo(wsRect.left + 8);
    const spLeftRect = sp.getBoundingClientRect();
    const leftCollapsed = ws.classList.contains('chat-col-collapsed') &&
      Math.round(chatCol.getBoundingClientRect().width) === 0 &&
      spLeftRect.width >= 12;

    // Drag all the way right (collapse editor pane)
    dragTo(wsRect.right - 8);
    const spRightRect = sp.getBoundingClientRect();
    const rightCollapsed = ws.classList.contains('split-editor-collapsed') &&
      Math.round(editorPane.getBoundingClientRect().width) === 0 &&
      spRightRect.width >= 12 &&
      spRightRect.right <= wsRect.right + 1;

    // Double-click resets to default 500px split
    sp.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    const resetOk = !ws.classList.contains('chat-col-collapsed') &&
      !ws.classList.contains('split-editor-collapsed') &&
      ws.style.getPropertyValue('--split-chat-width') === '500px';

    return {
      ok: searchOpened && searchClosed && defaultChatW >= 480 && cw === '560px' && saved.splitChatWidth === 560 && leftCollapsed && rightCollapsed && resetOk,
      sidebarW, headerDir, searchOpened, searchClosed, defaultChatW, cw, saved, leftCollapsed, rightCollapsed, resetOk,
      spRightEdge: Math.round(spRightRect.right), wsRightEdge: Math.round(wsRect.right),
    };
  })()`);
  if (!resizerCheck.ok) {
    fail(`Desktop rail & pane resizer check failed: ${JSON.stringify(resizerCheck)}`);
  }

  // Custom thread avatars: emoji + color, photo upload, and reset
  await alice.click('#chat-avatar');
  await alice.waitFor(`document.getElementById('thread-modal').open`, 5000, 'thread modal open from header avatar');
  await alice.evalJs(`(() => {
    const emojiBtn = Array.from(document.querySelectorAll('#avatar-emoji-presets .avatar-emoji-btn')).find((b) => b.textContent.trim() === '📚');
    if (!emojiBtn) throw new Error('📚 preset button not found');
    emojiBtn.click();
    const swatch = document.querySelector('#color-swatches .swatch');
    if (!swatch) throw new Error('color swatch not found');
    swatch.click();
  })()`);
  await alice.click('#modal-submit-btn');
  await alice.waitFor(
    `!document.getElementById('thread-modal').open && document.getElementById('chat-avatar').textContent.trim() === '📚' && document.querySelector('.thread-item.is-selected .avatar')?.textContent.trim() === '📚'`,
    5000,
    'emoji avatar saved and rendered in header and rail'
  );
  const avatarBgCheck = await alice.evalJs(`({
    headerBg: document.getElementById('chat-avatar').style.backgroundColor,
    railBg: document.querySelector('.thread-item.is-selected .avatar')?.style.backgroundColor,
  })`);
  if (!avatarBgCheck.headerBg || avatarBgCheck.headerBg !== avatarBgCheck.railBg) {
    fail(`Custom avatar color mismatch: ${JSON.stringify(avatarBgCheck)}`);
  }

  await alice.click('#chat-avatar');
  await alice.waitFor(`document.getElementById('thread-modal').open`, 5000, 'thread modal open for photo avatar');
  await alice.evalJs(`(async () => {
    const c = document.createElement('canvas');
    c.width = 200; c.height = 120;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0ea5e9'; ctx.fillRect(0, 0, 200, 120);
    ctx.fillStyle = '#facc15'; ctx.fillRect(60, 20, 80, 80);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const f = new File([blob], 'avatar.png', { type: 'image/png' });
    const dt = new DataTransfer(); dt.items.add(f);
    const input = document.getElementById('thread-avatar-file');
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await alice.waitFor(`Boolean(document.querySelector('#thread-avatar-preview img.avatar-img'))`, 5000, 'avatar photo preview rendered');
  await alice.click('#modal-submit-btn');
  await alice.waitFor(
    `!document.getElementById('thread-modal').open && (document.querySelector('#chat-avatar img.avatar-img')?.getAttribute('src') || '').startsWith('data:image/') && (document.querySelector('.thread-item.is-selected .avatar img.avatar-img')?.getAttribute('src') || '').startsWith('data:image/')`,
    5000,
    'photo avatar saved and rendered in header and rail'
  );
  const railScopeCheck = await alice.evalJs(`(() => {
    const b = document.querySelector('.thread-item.is-selected .rail-scope-badge');
    return b ? { w: b.getBoundingClientRect().width, text: b.textContent.trim() } : null;
  })()`);
  if (!railScopeCheck || railScopeCheck.w <= 0 || railScopeCheck.text !== '🔒') {
    fail(`Expected visible 🔒 rail scope badge on custom photo avatar, got ${JSON.stringify(railScopeCheck)}`);
  }

  // Click header thread name to rename inline (and restore original title)
  const origTitleBeforeInline = await alice.evalJs(`document.getElementById('chat-title').textContent.trim()`);
  await alice.click('#chat-title');
  await alice.waitFor(`Boolean(document.getElementById('chat-title-inline-input'))`, 4000, 'inline rename input opened');
  await alice.evalJs(`(() => {
    const inp = document.getElementById('chat-title-inline-input');
    inp.value = 'Renamed Inline';
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  })()`);
  await alice.waitFor(
    `!document.getElementById('chat-title-inline-input') && document.getElementById('chat-title').textContent.trim() === 'Renamed Inline'`,
    4000,
    'header thread title renamed inline with Enter'
  );
  await alice.click('#chat-title');
  await alice.waitFor(`Boolean(document.getElementById('chat-title-inline-input'))`, 4000, 'inline rename input reopened to restore');
  await alice.evalJs(`(() => {
    const inp = document.getElementById('chat-title-inline-input');
    inp.value = ${JSON.stringify(origTitleBeforeInline)};
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  })()`);
  await alice.waitFor(
    `!document.getElementById('chat-title-inline-input') && document.getElementById('chat-title').textContent.trim() === ${JSON.stringify(origTitleBeforeInline)}`,
    4000,
    'header thread title restored inline'
  );

  await alice.click('#chat-avatar');
  await alice.waitFor(`document.getElementById('thread-modal').open && !document.getElementById('thread-avatar-reset-btn').hidden`, 5000, 'reset button visible');
  await alice.click('#thread-avatar-reset-btn');
  await alice.fill('#thread-name-input', '📚 Course 101 — Lecture Notes');
  await alice.click('#modal-submit-btn');
  await alice.waitFor(
    `!document.getElementById('thread-modal').open && !document.querySelector('#chat-avatar img') && document.getElementById('chat-avatar').textContent.trim() === '📚 Course 101' && document.querySelector('.thread-item.is-selected .avatar')?.textContent.trim() === '📚 Course 101'`,
    5000,
    'avatar reset back to 2-word label ignoring icon'
  );

  // Bubbles start collapsed by default on landing & affect ONLY .chat-col, never #split-editor-pane preview
  await alice.click('#split-editor-pane .docs-inline-pill');
  await alice.waitFor(`Boolean(document.querySelector('#split-editor-pane .message-text'))`, 5000, 'split editor preview visible');
  const collapseDefaultCheck = await alice.evalJs(`({
    hasCompact: document.getElementById('chat-workspace').classList.contains('bubbles-compact'),
    pressed: document.getElementById('collapse-bubbles-btn').getAttribute('aria-pressed'),
    chatMaxH: getComputedStyle(document.querySelector('#messages-list .message-text')).maxHeight,
    chatOverflowY: getComputedStyle(document.querySelector('#messages-list .message-text')).overflowY,
    splitMaxH: getComputedStyle(document.querySelector('#split-editor-pane .message-text')).maxHeight,
  })`);
  if (
    !collapseDefaultCheck.hasCompact ||
    collapseDefaultCheck.pressed !== 'true' ||
    collapseDefaultCheck.chatMaxH === 'none' ||
    collapseDefaultCheck.chatOverflowY !== 'auto' ||
    collapseDefaultCheck.splitMaxH !== 'none'
  ) {
    fail(`Bubbles should start collapsed & scoped to chat col only: ${JSON.stringify(collapseDefaultCheck)}`);
  }
  await alice.click('#collapse-bubbles-btn');
  await alice.waitFor(`!document.getElementById('chat-workspace').classList.contains('bubbles-compact')`, 3000, 'bubbles expanded on toggle');
  await alice.click('#collapse-bubbles-btn');
  await alice.waitFor(`document.getElementById('chat-workspace').classList.contains('bubbles-compact')`, 3000, 'bubbles re-collapsed on toggle');

  ok('16. Desktop Rail Sidebar, Search Flyout, Split Editor "/" Slash Menu, Resizable Chat Col & Custom Avatars OK');

  // 17. WebRTC Unified Plan Bidirectional Audio SDP Check (sendrecv + Opus tuning on both sides)
  const sdpCheck = await alice.evalJs(`(async () => {
    const ac1 = new AudioContext();
    const ac2 = new AudioContext();
    const t1 = ac1.createMediaStreamDestination().stream.getAudioTracks()[0];
    const t2 = ac2.createMediaStreamDestination().stream.getAudioTracks()[0];
    const pc1 = new RTCPeerConnection();
    const pc2 = new RTCPeerConnection();
    pc1.addTrack(t1);
    const offer = await pc1.createOffer();
    const tunedOfferSdp = window.ThreadsDomain.optimizeAudioSdp(offer.sdp);
    await pc1.setLocalDescription({ type: offer.type, sdp: tunedOfferSdp });
    await pc2.setRemoteDescription({ type: offer.type, sdp: tunedOfferSdp });
    pc2.addTrack(t2);
    for (const tr of pc2.getTransceivers()) {
      if (tr.receiver?.track?.kind === 'audio') tr.direction = 'sendrecv';
    }
    const answer = await pc2.createAnswer();
    const tunedAnswerSdp = window.ThreadsDomain.optimizeAudioSdp(answer.sdp);
    await pc2.setLocalDescription({ type: answer.type, sdp: tunedAnswerSdp });
    await pc1.setRemoteDescription({ type: answer.type, sdp: tunedAnswerSdp });
    pc1.close(); pc2.close(); ac1.close(); ac2.close();
    return {
      offerSendRecv: tunedOfferSdp.includes('a=sendrecv'),
      answerSendRecv: tunedAnswerSdp.includes('a=sendrecv'),
      answerRecvOnly: tunedAnswerSdp.includes('a=recvonly'),
      opusFec: tunedAnswerSdp.includes('useinbandfec=1') && tunedAnswerSdp.includes('maxaveragebitrate=32000'),
      mAudioCount: (tunedAnswerSdp.match(/^m=audio /gm) || []).length,
    };
  })()`);
  if (!sdpCheck.offerSendRecv || !sdpCheck.answerSendRecv || sdpCheck.answerRecvOnly || !sdpCheck.opusFec || sdpCheck.mAudioCount !== 1) {
    fail(`WebRTC SDP not cleanly bidirectional/tuned: ${JSON.stringify(sdpCheck)}`);
  }
  ok('17. WebRTC Unified Plan Bidirectional Audio SDP (single sendrecv m=audio + Opus FEC/DTX) OK');

  // 18. Classroom / Course Pack + Slide-1 QR + Live Poll Projector Mode + CSV Export & /checkin
  await alice.click('#data-menu-btn');
  await alice.waitFor(`document.getElementById('data-menu').matches(':popover-open')`, 3000, 'data menu open for classroom pack');
  await alice.click('#new-classroom-btn');
  await alice.waitFor(`document.getElementById('thread-modal').open`, 5000, 'course pack modal open');
  await alice.fill('#thread-name-input', 'Algorithms 101');
  await alice.click('#modal-submit-btn');
  await alice.waitFor(
    `(() => {
      const txt = document.getElementById('thread-list').innerText;
      return txt.includes('Algorithms 101 — Announcements') && txt.includes('Algorithms 101 — Lectures & Labs') && txt.includes('Algorithms 101 — Q&A & Live Polls');
    })()`,
    8000,
    '3 merged course pack threads created'
  );
  await alice.waitFor(`document.getElementById('chat-title').textContent.includes('Algorithms 101 — Q&A & Live Polls')`, 5000, 'Q&A thread active');
  // Close Slide-1 QR modal if it opened (relay connected in E2E)
  await alice.evalJs(`if (window.ThreadsQrCard && window.ThreadsQrCard.isOpen()) window.ThreadsQrCard.close();`);
  await alice.waitFor(`Boolean(document.querySelector('#messages-list .vote-option-btn'))`, 5000, 'starter classroom poll visible');
  await alice.waitFor(
    `Boolean(document.querySelector('#split-editor-pane .bubble-kind-badge.is-poll')) && Boolean(document.querySelector('#split-editor-pane .vote-panel .vote-option-btn')) && !document.getElementById('split-editor-pane').innerText.includes('[vote-options:')`,
    5000,
    'right pane renders structured poll badge and voting panel without raw [vote-options:] tag'
  );
  await alice.click('#messages-list .vote-option-btn');
  await alice.waitFor(`Boolean(document.querySelector('#messages-list .vote-project-btn')) && Boolean(document.querySelector('#messages-list .vote-csv-btn'))`, 5000, 'Project and CSV buttons visible after vote');
  await alice.click('#messages-list .vote-project-btn');
  await alice.waitFor(
    `!document.getElementById('poll-projector-modal').hidden && document.getElementById('projector-title').textContent.includes('How is the pace so far?') && document.getElementById('projector-bars').innerText.includes('100%') && document.getElementById('projector-bars').innerText.includes('Got it!')`,
    6000,
    'live poll projector modal displays vote results'
  );
  await alice.waitFor(`!document.getElementById('projector-qr-canvas').hidden && document.getElementById('projector-qr-canvas').width > 0`, 6000, 'projector QR code rendered');
  await alice.click('#projector-close-btn');
  await alice.waitFor(`document.getElementById('poll-projector-modal').hidden`, 3000, 'projector modal closed');
  await alice.fill('#message-input', '/checkin');
  await alice.evalJs(`document.getElementById('message-input').dispatchEvent(new Event('input', { bubbles: true }))`);
  await alice.waitFor(`!document.getElementById('slash-menu').hidden && document.getElementById('slash-menu').innerText.includes('/checkin')`, 5000, 'slash menu /checkin');
  await alice.evalJs(`document.getElementById('message-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`);
  await alice.waitFor(`document.getElementById('poll-options-input').value.includes('Present, Late, Remote')`, 5000, '/checkin configured attendance poll');

  // Private Student Study Layer on merged Lectures & Labs broadcast thread
  await alice.evalJs(`(() => {
    const row = Array.from(document.querySelectorAll('.thread-item')).find((el) => el.textContent.includes('Lectures & Labs'));
    if (!row) throw new Error('Lectures & Labs thread item not found');
    row.click();
  })()`);
  await alice.waitFor(`document.getElementById('chat-title').textContent.includes('Lectures & Labs') && document.querySelectorAll('#messages-list .message-row').length === 2`, 5000, 'Lectures & Labs thread open with 2 starter nodes');
  const compactBoxCheck = await alice.evalJs(`(() => {
    const textEl = document.querySelector('#messages-list .message-row .message-text');
    if (!textEl) return { ok: false, reason: 'missing message-text' };
    const st = getComputedStyle(textEl);
    return {
      ok: !textEl.querySelector('.bubble-compact-body') && st.overflowY === 'auto' && textEl.clientHeight > 0 && textEl.clientHeight <= 95 && textEl.scrollHeight > textEl.clientHeight,
      overflowY: st.overflowY,
      clientH: textEl.clientHeight,
      scrollH: textEl.scrollHeight,
    };
  })()`);
  if (!compactBoxCheck.ok) {
    fail(`Collapsed bubble single 3-line scrollable check failed: ${JSON.stringify(compactBoxCheck)}`);
  }
  const broadcastFundHidden = await alice.evalJs(`document.getElementById('tab-ledger')?.hidden === true`);
  if (!broadcastFundHidden) fail('Fund tab should be hidden on broadcast lecture threads without ledger entries');

  // 1) Highlight selected text via floating #study-hl-bar
  await alice.evalJs(`(() => {
    const textEl = document.querySelector('#messages-list .message-row .message-text');
    const walker = document.createTreeWalker(textEl, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const idx = node.nodeValue.indexOf('lecture slides');
      if (idx !== -1 && !node.parentElement.closest('code, pre, button')) {
        const range = document.createRange();
        range.setStart(node, idx);
        range.setEnd(node, idx + 'lecture slides'.length);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        document.getElementById('messages-list').dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        return true;
      }
    }
    throw new Error('Could not find "lecture slides" text node');
  })()`);
  await alice.waitFor(`!document.getElementById('study-hl-bar').hidden`, 5000, 'floating highlight bar visible');
  await alice.click('#study-hl-bar .study-hl-color-btn[data-color="yellow"]');
  await alice.waitFor(`document.querySelector('#messages-list mark.study-hl.is-yellow')?.textContent === 'lecture slides'`, 5000, 'yellow highlight applied');
  const hlToast = await alice.evalJs(`document.getElementById('toast')?.textContent || ''`);
  if (hlToast.includes('Could not save locally')) {
    fail(`Highlight triggered local storage error toast: ${hlToast}`);
  }

  // 2) Open unified floating Study Thread modal -> Highlights tab & verify no sidebar or inline study boxes
  await alice.click('#study-notebook-btn');
  await alice.waitFor(`!document.getElementById('study-sheet-modal').hidden && document.getElementById('study-sheet-title').textContent.trim().startsWith('Study Thread')`, 5000, 'Floating Study Thread modal opened from header icon');
  await alice.click('#study-sheet-tabs .study-sheet-tab[data-tab-id="highlights"]');
  await alice.waitFor(
    `!document.getElementById('study-sheet-highlights').hidden && Boolean(document.querySelector('#study-sheet-highlights .study-hl-card.is-yellow'))`,
    5000,
    'Highlights tab shows yellow highlight card'
  );
  // Verify Highlights is projected into a real Study Thread Node (highlights.md) with Raw .md toggle & Share/PDF visible
  const hlNodeCheck = await alice.evalJs(`(() => {
    const stId = window.ThreadsStudyLayer && window.ThreadsStudyLayer.getOpenStudyThreadId ? window.ThreadsStudyLayer.getOpenStudyThreadId() : '';
    const th = stId && window.ThreadsAgent ? window.ThreadsAgent.getThread(stId) : null;
    const hlMsg = th && Array.isArray(th.messages) ? th.messages.find((m) => String(m.text || '').startsWith('# Highlights') && String(m.text || '').includes('==lecture slides==')) : null;
    const modeBtn = document.getElementById('study-sheet-mode-btn');
    const shareWrap = document.getElementById('study-sheet-share-wrap');
    const pdfBtn = document.getElementById('study-sheet-pdf-btn');
    return {
      hasNode: Boolean(hlMsg),
      controlsVisible: Boolean(modeBtn && !modeBtn.hidden && modeBtn.textContent.includes('Raw') && shareWrap && !shareWrap.hidden && pdfBtn && !pdfBtn.hidden),
    };
  })()`);
  if (!hlNodeCheck.hasNode || !hlNodeCheck.controlsVisible) {
    fail(`Highlights Node projection check failed: ${JSON.stringify(hlNodeCheck)}`);
  }
  await alice.click('#study-sheet-mode-btn');
  await alice.waitFor(
    `!document.getElementById('study-sheet-editor').hidden && document.getElementById('study-sheet-editor').readOnly && document.getElementById('study-sheet-editor').value.includes('==lecture slides==')`,
    4000,
    'Highlights Raw .md read-only view displays synced Markdown node'
  );
  await alice.click('#study-sheet-mode-btn');
  await alice.waitFor(
    `!document.getElementById('study-sheet-highlights').hidden && document.getElementById('study-sheet-editor').hidden`,
    4000,
    'Toggled back to Highlights cards view'
  );
  const inlineStudyLeak = await alice.evalJs(`Boolean(document.querySelector('#messages-list .study-layer-wrap, #split-editor-pane .study-layer-wrap, #study-sidebar'))`);
  if (inlineStudyLeak) fail('No study sidebar or inline study boxes should exist');

  // Verify vertical tabs (no slide tab) & clean Highlights tab (no Needs Review / Got it / Progress / Slide Picker)
  const tabLayoutCheck = await alice.evalJs(`(() => {
    const tabs = document.getElementById('study-sheet-tabs');
    const hl = document.getElementById('study-sheet-highlights');
    return {
      isVertical: getComputedStyle(tabs).flexDirection === 'column',
      noSlideTab: !tabs.querySelector('[data-tab-id="slide"]'),
      hasCheatsheet: Boolean(tabs.querySelector('[data-tab-id="cheatsheet"]')),
      hasHighlights: Boolean(tabs.querySelector('[data-tab-id="highlights"]')),
      noMasteryChips: !hl.querySelector('.study-chip-btn'),
      noProgressBar: !hl.querySelector('.study-progress-wrap'),
      noSlidePicker: !hl.querySelector('.study-sb-node-select'),
    };
  })()`);
  if (
    !tabLayoutCheck.isVertical || !tabLayoutCheck.noSlideTab || !tabLayoutCheck.hasCheatsheet ||
    !tabLayoutCheck.hasHighlights || !tabLayoutCheck.noMasteryChips || !tabLayoutCheck.noProgressBar ||
    !tabLayoutCheck.noSlidePicker
  ) {
    fail(`Vertical notebook / clean Highlights tab check failed: ${JSON.stringify(tabLayoutCheck)}`);
  }

  // 3) Remove highlight via Highlights tab & verify clean empty hint; mark Needs Review via node ⋮ menu
  await alice.waitFor(`Boolean(document.querySelector('#study-sheet-highlights .study-hl-card .study-hl-del-btn'))`, 5000, 'highlight delete button visible');
  await alice.click('#study-sheet-highlights .study-hl-card .study-hl-del-btn');
  await alice.waitFor(
    `!document.querySelector('#messages-list mark.study-hl') && document.getElementById('study-sheet-highlights').innerText.trim() === 'Select any text in the slide to highlight it in yellow, green, blue, or pink.'`,
    5000,
    'highlight removed cleanly and Highlights tab shows only hint text'
  );
  const hlNodeCleared = await alice.evalJs(`(() => {
    const stId = window.ThreadsStudyLayer && window.ThreadsStudyLayer.getOpenStudyThreadId ? window.ThreadsStudyLayer.getOpenStudyThreadId() : '';
    const th = stId && window.ThreadsAgent ? window.ThreadsAgent.getThread(stId) : null;
    return Boolean(th && !(th.messages || []).some((m) => String(m.text || '').startsWith('# Highlights')));
  })()`);
  if (!hlNodeCleared) fail('Expected Highlights node to be cleared after removing last highlight');
  await alice.click('#study-sheet-close-btn');

  // 4) Mark Lecture 1 Needs Review via right-click node menu (no ⋮ button, ignored on .message-text)
  const hasMsgMoreBtn = await alice.evalJs(`document.querySelectorAll('#messages-list .msg-action-btn').length > 0`);
  if (hasMsgMoreBtn) fail('Expected no .msg-action-btn More buttons in #messages-list');
  const textCtxIgnored = await alice.evalJs(`(() => {
    const textEl = document.querySelector('#messages-list .message-row .message-text');
    if (!textEl) throw new Error('Message text element missing');
    textEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 180 }));
    return !document.querySelector('#messages-list .message-row .docs-node-menu:popover-open');
  })()`);
  if (!textCtxIgnored) fail('Expected right-click inside .message-text NOT to open node context menu');
  await alice.evalJs(`(() => {
    const target =
      document.querySelector('#messages-list .message-row .message-meta') ||
      document.querySelector('#messages-list .message-row .message-bubble');
    if (!target) throw new Error('Message meta/bubble missing');
    target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 120, clientY: 180 }));
  })()`);
  await alice.waitFor(`Boolean(document.querySelector('#messages-list .message-row .docs-node-menu:popover-open'))`, 4000, 'message context menu opened via right-click');
  await alice.evalJs(`(() => {
    const item = Array.from(document.querySelectorAll('#messages-list .message-row .docs-node-menu:popover-open button')).find((b) => b.textContent.includes('Needs Review'));
    if (!item) throw new Error('Mark Needs Review item missing');
    item.click();
  })()`);
  await alice.waitFor(`!document.getElementById('study-filter-wrap').hidden`, 5000, 'study filter dropdown visible');
  await alice.evalJs(`(() => {
    const sel = document.getElementById('study-filter-select');
    sel.value = 'review';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await alice.waitFor(`document.getElementById('study-filter-select').value === 'review' && !document.getElementById('study-filter-clear').hidden && document.querySelectorAll('#messages-list .message-row').length === 1`, 5000, 'filtered to Needs Review node only');
  await alice.click('#study-filter-clear');
  await alice.waitFor(`document.getElementById('study-filter-select').value === 'all' && document.querySelectorAll('#messages-list .message-row').length === 2`, 5000, 'study filter reset to All');

  // 5) Highlight inside Desktop Right Reading Pane (#split-editor-pane Preview is default!) & see card in Highlights tab
  await alice.click('#messages-list .message-row .message-bubble');
  await alice.waitFor(
    `!document.getElementById('split-editor-pane').hidden && Boolean(document.querySelector('#split-editor-pane .docs-page-card .message-text')) && document.querySelector('#split-editor-pane .docs-inline-pill')?.textContent.trim() === 'Write'`,
    5000,
    'split editor opened Lecture 1 in Markdown Preview mode by default'
  );
  await alice.evalJs(`(() => {
    const textEl = document.querySelector('#split-editor-pane .docs-page-card .message-text');
    const walker = document.createTreeWalker(textEl, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const idx = node.nodeValue.indexOf('lecture slides');
      if (idx !== -1 && !node.parentElement.closest('code, pre, button')) {
        const range = document.createRange();
        range.setStart(node, idx);
        range.setEnd(node, idx + 'lecture slides'.length);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        document.getElementById('split-editor-pane').dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        return true;
      }
    }
    throw new Error('Could not find "lecture slides" in right reading pane');
  })()`);
  await alice.waitFor(`!document.getElementById('study-hl-bar').hidden`, 5000, 'highlight bar visible from right reading pane');
  await alice.click('#study-hl-bar .study-hl-color-btn[data-color="green"]');
  await alice.waitFor(`document.querySelector('#split-editor-pane mark.study-hl.is-green')?.textContent === 'lecture slides'`, 5000, 'green highlight applied in reading pane');
  // Click highlight mark -> 📝 Note -> inline note editor opens inside Highlights tab
  await alice.click('#split-editor-pane mark.study-hl.is-green');
  await alice.waitFor(`!document.getElementById('study-hl-bar').hidden && !document.querySelector('#study-hl-bar .study-hl-note-btn').hidden`, 5000, 'highlight bar Note button visible on existing mark');
  await alice.click('#study-hl-bar .study-hl-note-btn');
  await alice.waitFor(
    `!document.getElementById('study-sheet-modal').hidden && !document.getElementById('study-sheet-highlights').hidden && Boolean(document.querySelector('#study-sheet-highlights .study-hl-note-input'))`,
    5000,
    'Highlights tab opened with inline note editor for green highlight'
  );
  await alice.fill('#study-sheet-highlights .study-hl-note-input', 'Ask TA about this slide formula');
  await alice.click('#study-sheet-highlights .study-hl-note-save-btn');
  await alice.waitFor(
    `document.querySelector('#study-sheet-highlights .study-hl-card.is-green .study-hl-card-note')?.textContent.includes('Ask TA about this slide formula')`,
    5000,
    'highlight note saved and shown under green highlight in Highlights tab'
  );

  // 5b) Highlights color filter bar: add a second (yellow) highlight and filter by color
  await alice.evalJs(`(() => {
    const textEl = document.querySelector('#split-editor-pane .docs-page-card .message-text');
    const walker = document.createTreeWalker(textEl, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const idx = node.nodeValue.indexOf('Algorithms 101');
      if (idx !== -1 && !node.parentElement.closest('code, pre, button, mark')) {
        const range = document.createRange();
        range.setStart(node, idx);
        range.setEnd(node, idx + 'Algorithms 101'.length);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        document.getElementById('split-editor-pane').dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        return true;
      }
    }
    throw new Error('Could not find "Algorithms 101" in right reading pane');
  })()`);
  await alice.waitFor(`!document.getElementById('study-hl-bar').hidden`, 5000, 'highlight bar visible for yellow highlight');
  await alice.click('#study-hl-bar .study-hl-color-btn[data-color="yellow"]');
  await alice.waitFor(
    `document.querySelector('#study-sheet-highlights .study-hl-filter-chip[data-hl-filter="all"]')?.textContent.includes('2') && document.querySelector('#study-sheet-highlights .study-hl-filter-chip[data-hl-filter="green"]') && document.querySelector('#study-sheet-highlights .study-hl-filter-chip[data-hl-filter="yellow"]')`,
    5000,
    'Highlights color filter bar shows All (2), green, and yellow chips'
  );
  await alice.click('#study-sheet-highlights .study-hl-filter-chip[data-hl-filter="green"]');
  await alice.waitFor(
    `document.querySelectorAll('#study-sheet-highlights .study-hl-card').length === 1 && Boolean(document.querySelector('#study-sheet-highlights .study-hl-card.is-green'))`,
    5000,
    'green filter shows only green highlight card'
  );
  await alice.click('#study-sheet-highlights .study-hl-filter-chip[data-hl-filter="all"]');
  await alice.waitFor(
    `document.querySelectorAll('#study-sheet-highlights .study-hl-card').length === 2`,
    5000,
    'All filter restores both highlight cards'
  );
  // 5b2) Noted vs colored distinction: 📝 Notes (1) filter, .has-note styling & inline note preview on click
  await alice.waitFor(
    `Boolean(document.querySelector('#split-editor-pane mark.study-hl.is-green.has-note')) && Boolean(document.querySelector('#study-sheet-highlights .study-hl-card.is-green.has-note .study-hl-note-icon')) && Boolean(document.querySelector('#study-sheet-highlights .study-hl-filter-chip[data-hl-filter="noted"]')?.textContent.includes('1'))`,
    5000,
    'noted highlight shows distinct .has-note mark, note icon callout, and Notes (1) filter chip'
  );
  await alice.click('#split-editor-pane mark.study-hl.is-green.has-note');
  await alice.waitFor(
    `!document.getElementById('study-hl-bar').hidden && !document.getElementById('study-hl-bar-note').hidden && document.getElementById('study-hl-bar-note').textContent.includes('Ask TA about this slide formula')`,
    5000,
    'clicking noted highlight shows saved note right inside popover'
  );
  await alice.evalJs(`window.ThreadsStudyLayer.hideToolbar()`);
  await alice.click('#study-sheet-highlights .study-hl-filter-chip[data-hl-filter="noted"]');
  await alice.waitFor(
    `document.querySelectorAll('#study-sheet-highlights .study-hl-card').length === 1 && Boolean(document.querySelector('#study-sheet-highlights .study-hl-card.is-green.has-note'))`,
    5000,
    'Notes filter shows only noted highlights'
  );
  await alice.click('#study-sheet-highlights .study-hl-filter-chip[data-hl-filter="all"]');
  await alice.waitFor(
    `document.querySelectorAll('#study-sheet-highlights .study-hl-card').length === 2`,
    5000,
    'All filter restored after Notes filter'
  );
  // 5c) Default highlight color names & rename UX
  const defaultNamesOk = await alice.evalJs(`(() => {
    const g = document.querySelector('#study-sheet-highlights .study-hl-filter-chip[data-hl-filter="green"]')?.textContent || '';
    const y = document.querySelector('#study-sheet-highlights .study-hl-filter-chip[data-hl-filter="yellow"]')?.textContent || '';
    return g.includes('Definition') && y.includes('Key Idea');
  })()`);
  if (!defaultNamesOk) fail('Default highlight color names missing on filter chips');
  await alice.click('#study-hl-labels-btn');
  await alice.waitFor(`Boolean(document.querySelector('#study-sheet-highlights .study-hl-labels-editor'))`, 5000, 'highlight color rename editor opened');
  await alice.fill('#study-sheet-highlights .study-hl-label-input[data-color="green"]', 'Formula');
  await alice.fill('#study-sheet-highlights .study-hl-label-input[data-color="yellow"]', 'Theorem');
  await alice.click('#study-sheet-highlights .study-hl-labels-save-btn');
  await alice.waitFor(
    `(() => {
      const g = document.querySelector('#study-sheet-highlights .study-hl-filter-chip[data-hl-filter="green"]')?.textContent || '';
      const y = document.querySelector('#study-sheet-highlights .study-hl-filter-chip[data-hl-filter="yellow"]')?.textContent || '';
      const barBtn = document.querySelector('#study-hl-bar .study-hl-color-btn[data-color="green"]');
      return g.includes('Formula') && y.includes('Theorem') && Boolean(barBtn && barBtn.title.includes('Formula'));
    })()`,
    5000,
    'custom highlight color names updated on chips and floating toolbar tooltip'
  );

  // 6) Docs stats pill, floating nested Outline rail, Flashcards drill & Printable Cheatsheet PDF
  const docsSuiteCheck = await alice.evalJs(`(() => {
    const statsText = document.querySelector('#split-editor-pane .docs-stats-pill')?.textContent || '';
    const rail = document.querySelector('#split-editor-pane .doc-outline-rail');
    const h1Tick = rail && rail.querySelector('.doc-outline-tick.is-depth-1');
    const outlineText = rail?.querySelector('.doc-outline-popover .doc-outline-list')?.textContent || '';
    return {
      statsOk: /\\d+ words/.test(statsText) && statsText.includes('min'),
      railOk: Boolean(rail && !rail.hidden && h1Tick && outlineText.includes('Lecture 1 — Algorithms 101')),
      statsText, outlineText,
    };
  })()`);
  if (!docsSuiteCheck.statsOk || !docsSuiteCheck.railOk) {
    fail(`Docs stats / floating outline check failed: ${JSON.stringify(docsSuiteCheck)}`);
  }
  await alice.click('#study-sheet-highlights .study-flashcards-btn');
  await alice.waitFor(`document.getElementById('study-flashcards-modal').open && document.querySelector('#study-fc-body .flashcard-box')?.innerText.includes('lecture slides')`, 5000, 'flashcards modal opened');
  await alice.click('#study-fc-body .flashcard-box');
  await alice.waitFor(`document.querySelector('#study-fc-body .flashcard-box')?.innerText.includes('Ask TA about this slide formula')`, 5000, 'flashcard flipped to highlight note');
  await alice.click('#study-fc-body .study-fc-ok-btn');
  await alice.click('#study-fc-close-btn');
  await alice.waitFor(
    `!document.getElementById('study-flashcards-modal').open && !document.getElementById('study-sheet-modal').hidden && document.querySelector('#study-sheet-highlights .study-flashcards-btn')?.textContent.includes('1 due · 2')`,
    5000,
    'flashcards closed and SRS due count updated to 1 due · 2'
  );

  await alice.click('#study-sheet-tabs .study-sheet-tab[data-tab-id="cheatsheet"]');
  await alice.waitFor(
    `!document.getElementById('study-sheet-modal').hidden && document.getElementById('study-sheet-title').textContent.trim().startsWith('Study Thread') && Boolean(document.querySelector('#study-sheet-tabs .study-sheet-tab[data-tab-id="cheatsheet"].is-active')) && !document.getElementById('study-sheet-cheatsheet-bar').hidden && !document.getElementById('study-sheet-import-btn').hidden && Boolean(document.querySelector('#study-sheet-modal .study-sheet-main #study-sheet-import-btn')) && !document.querySelector('#study-sheet-drag-bar #study-sheet-import-btn') && document.getElementById('study-sheet-editor').value === ''`,
    5000,
    'Study Thread switched to built-in Cheatsheet tab blank with import button inside Cheatsheet row'
  );
  const sheetResizeCheck = await alice.evalJs(`(() => {
    const modal = document.getElementById('study-sheet-modal');
    const dialog = modal.querySelector('.study-sheet-modal');
    const dragBar = document.getElementById('study-sheet-drag-bar');
    const workspace = dialog.querySelector('.study-sheet-workspace');
    const tabsBar = document.getElementById('study-sheet-tabs');
    const ed = document.getElementById('study-sheet-editor');
    const copyGone = !document.getElementById('study-sheet-copy-btn');
    const isVertical = getComputedStyle(tabsBar).flexDirection === 'column';
    const modalStyle = getComputedStyle(modal);
    const noBlur = modalStyle.backdropFilter === 'none' || !modalStyle.backdropFilter;
    const passThrough = modalStyle.pointerEvents === 'none';
    const dialogResize = getComputedStyle(dialog).resize;
    const beforeEdH = Math.round(parseFloat(getComputedStyle(ed).height));
    const wideBarH = Math.round(parseFloat(getComputedStyle(dragBar).height));
    dialog.style.width = '880px';
    dialog.style.height = '560px';
    const tabsW = Math.round(parseFloat(getComputedStyle(tabsBar).width));
    const afterEdW = Math.round(parseFloat(getComputedStyle(ed).width));
    const prevEl = document.getElementById('study-sheet-preview');
    const afterPrevW = prevEl && !prevEl.hidden ? Math.round(parseFloat(getComputedStyle(prevEl).width)) : 0;
    const afterEdH = Math.round(parseFloat(getComputedStyle(ed).height));
    const afterBarW = Math.round(parseFloat(getComputedStyle(dragBar).width));
    const wsH = Math.round(parseFloat(getComputedStyle(workspace).height));
    // Narrowing wraps the top row cleanly without horizontal overflow
    dialog.style.width = '300px';
    const narrowBarH = Math.round(parseFloat(getComputedStyle(dragBar).height));
    const noOverflow = dragBar.scrollWidth <= dragBar.clientWidth + 2;
    dialog.style.width = '';
    dialog.style.height = '';
    // Drag window by header bar
    const startRect = dialog.getBoundingClientRect();
    const barRect = dragBar.getBoundingClientRect();
    const sx = barRect.left + 40;
    const sy = barRect.top + barRect.height / 2;
    dragBar.dispatchEvent(new PointerEvent('pointerdown', { clientX: sx, clientY: sy, button: 0, pointerId: 91, pointerType: 'mouse', bubbles: true }));
    dragBar.dispatchEvent(new PointerEvent('pointermove', { clientX: sx + 120, clientY: sy + 60, button: 0, pointerId: 91, pointerType: 'mouse', bubbles: true }));
    dragBar.dispatchEvent(new PointerEvent('pointerup', { clientX: sx + 120, clientY: sy + 60, button: 0, pointerId: 91, pointerType: 'mouse', bubbles: true }));
    const endRect = dialog.getBoundingClientRect();
    const movedOk = Math.round(endRect.left - startRect.left) >= 100 && Math.round(endRect.top - startRect.top) >= 40;
    const stayedOpen = !modal.hidden;
    return {
      ok: copyGone && isVertical && noBlur && passThrough && dialogResize === 'both'
        && afterEdW + afterPrevW + tabsW >= 868 && afterEdH > beforeEdH + 30 && afterBarW >= 870 && wsH >= afterEdH
        && narrowBarH >= wideBarH && noOverflow && movedOk && stayedOpen,
      copyGone, isVertical, noBlur, passThrough, dialogResize,
      tabsW, beforeEdH, afterEdW, afterPrevW, afterEdH, afterBarW, wsH, wideBarH, narrowBarH, noOverflow, movedOk, stayedOpen,
    };
  })()`);
  if (!sheetResizeCheck.ok) {
    fail(`Cheatsheet textarea resize check failed: ${JSON.stringify(sheetResizeCheck)}`);
  }
  await alice.fill('#study-sheet-editor', '# My Midterm Cheat Sheet\n\nKey bound: $O(n \\log n)$ · Recall: {{O(n log n)}}');
  await alice.waitFor(
    `document.querySelector('#study-sheet-tabs .study-sheet-tab-outline')?.textContent.includes('My Midterm Cheat Sheet')`,
    5000,
    'live nested outline rendered under active Cheatsheet tab'
  );
  await alice.click('#study-sheet-import-btn');
  await alice.waitFor(
    `document.getElementById('study-sheet-editor').value.includes('My Midterm Cheat Sheet') && document.getElementById('study-sheet-editor').value.includes('**[Formula]**') && document.getElementById('study-sheet-editor').value.includes('**[Theorem]**') && document.getElementById('study-sheet-editor').value.includes('lecture slides') && document.getElementById('study-sheet-editor').value.includes('Ask TA about this slide formula') && document.querySelector('#study-sheet-tabs .study-sheet-tab-outline')?.textContent.includes('Lecture 1 — Algorithms 101')`,
    5000,
    'study sheet imported highlights with custom color names and updated per-tab outline'
  );
  // Desktop opens directly in side-by-side Raw | Preview mode with no "Write only" toggle button
  await alice.waitFor(
    `document.getElementById('study-sheet-mode-btn').hidden && !document.getElementById('study-sheet-split-resizer').hidden && !document.getElementById('study-sheet-preview').hidden && document.getElementById('study-sheet-preview').innerText.includes('My Midterm Cheat Sheet') && document.getElementById('study-sheet-preview').innerText.includes('lecture slides') && Boolean(document.querySelector('#study-sheet-preview button.md-cloze[aria-expanded="false"]'))`,
    5000,
    'study sheet side-by-side preview rendered custom text, imported highlights, and blurred cloze blank without Write-only toggle'
  );
  await alice.click('#study-sheet-preview button.md-cloze');
  await alice.waitFor(
    `document.querySelector('#study-sheet-preview button.md-cloze')?.classList.contains('is-revealed') && document.querySelector('#study-sheet-preview button.md-cloze')?.getAttribute('aria-expanded') === 'true'`,
    5000,
    'clicking cloze blank revealed hidden answer'
  );
  await alice.evalJs(`(() => {
    window.__pdfPrinted = 0;
    const orig = HTMLIFrameElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(orig, 'contentWindow');
    const origGet = desc.get;
    Object.defineProperty(orig, 'contentWindow', {
      configurable: true,
      get() {
        const w = origGet.call(this);
        if (w && this.classList && this.classList.contains('pdf-print-frame')) {
          return new Proxy(w, {
            get(target, prop) {
              if (prop === 'print') return () => { window.__pdfPrinted += 1; };
              if (prop === 'focus') return () => {};
              if (prop === 'addEventListener') return () => {};
              const v = target[prop];
              return typeof v === 'function' ? v.bind(target) : v;
            },
          });
        }
        return w;
      },
    });
  })()`);
  await alice.click('#study-sheet-pdf-btn');
  await alice.waitFor(`window.__pdfPrinted === 1`, 5000, 'PDF print frame invoked cleanly');
  await alice.click('#study-sheet-close-btn');
  await alice.waitFor(`document.getElementById('study-sheet-modal').hidden`, 3000, 'study sheet modal closed');
  await alice.click('#study-notebook-btn');
  await alice.waitFor(
    `!document.getElementById('study-sheet-modal').hidden && document.getElementById('study-sheet-editor').value.includes('My Midterm Cheat Sheet') && !document.getElementById('study-sheet-preview').hidden`,
    5000,
    'custom study sheet & preview mode persisted on reopen'
  );
  // Switch back to Write mode if narrow Preview hid the editor before slash-command tests
  await alice.evalJs(`(() => {
    const ed = document.getElementById('study-sheet-editor');
    if (ed && ed.hidden) document.getElementById('study-sheet-mode-btn').click();
  })()`);
  await alice.waitFor(`!document.getElementById('study-sheet-editor').hidden`, 3000, 'returned to Write mode for slash command tests');
  // 6b) Slash command (/table), image paste + hydrated preview, live side-by-side Preview when wide & geometry/last-tab persistence
  await alice.evalJs(`(() => {
    const ed = document.getElementById('study-sheet-editor');
    ed.focus();
    ed.value = ed.value + '\\n\\n/table';
    ed.setSelectionRange(ed.value.length, ed.value.length);
    ed.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await alice.waitFor(
    `!document.getElementById('study-sheet-slash-menu').hidden && document.getElementById('study-sheet-slash-menu').textContent.includes('/table')`,
    5000,
    'slash command menu opened inside My Notebook'
  );
  await alice.evalJs(`(() => {
    const ed = document.getElementById('study-sheet-editor');
    ed.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  })()`);
  await alice.waitFor(
    `document.getElementById('study-sheet-editor').value.includes('| Column A | Column B |')`,
    5000,
    '/table inserted Markdown table into My Notebook'
  );
  // /audio slash command & voice memo insertion (stubbed MediaRecorder)
  await alice.evalJs(`(() => {
    window.__origGetUserMedia = navigator.mediaDevices && navigator.mediaDevices.getUserMedia;
    window.__origMediaRecorder = window.MediaRecorder;
    if (!navigator.mediaDevices) {
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: {} });
    }
    navigator.mediaDevices.getUserMedia = async () => ({ getTracks: () => [{ stop() {} }] });
    window.MediaRecorder = class {
      constructor() { this.state = 'inactive'; this.mimeType = 'audio/webm'; }
      start() { this.state = 'recording'; }
      stop() {
        this.state = 'inactive';
        if (this.ondataavailable) this.ondataavailable({ data: new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/webm' }) });
        if (this.onstop) this.onstop();
      }
      static isTypeSupported() { return true; }
    };
    const ed = document.getElementById('study-sheet-editor');
    ed.focus();
    ed.value = ed.value + '\\n\\n/aud';
    ed.setSelectionRange(ed.value.length, ed.value.length);
    ed.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await alice.waitFor(`!document.getElementById('study-sheet-slash-menu').hidden && document.getElementById('study-sheet-slash-menu').textContent.includes('/audio')`, 5000, '/audio slash command visible');
  await alice.evalJs(`document.getElementById('study-sheet-editor').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`);
  await alice.waitFor(`Boolean(document.querySelector('#study-sheet-modal .md-audio-rec-bar .md-audio-stop-btn'))`, 5000, 'inline audio recording bar appeared');
  await alice.click('#study-sheet-modal .md-audio-rec-bar .md-audio-stop-btn');
  await alice.waitFor(`document.getElementById('study-sheet-editor').value.includes('voice-memo-') && document.getElementById('study-sheet-editor').value.includes('](media:')`, 5000, 'voice memo saved and inserted as inline audio markdown');
  await alice.evalJs(`(() => {
    if (window.__origGetUserMedia !== undefined) navigator.mediaDevices.getUserMedia = window.__origGetUserMedia;
    if (window.__origMediaRecorder !== undefined) window.MediaRecorder = window.__origMediaRecorder;
  })()`);
  // Paste 1x1 PNG image on a new line after the table into #study-sheet-editor
  await alice.evalJs(`(() => {
    const b64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    const file = new File([bytes], 'paste-dot.png', { type: 'image/png' });
    const dt = new DataTransfer();
    dt.items.add(file);
    const ed = document.getElementById('study-sheet-editor');
    ed.focus();
    ed.value = ed.value + '\\n\\n';
    ed.setSelectionRange(ed.value.length, ed.value.length);
    const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    ed.dispatchEvent(ev);
  })()`);
  await alice.waitFor(
    `document.getElementById('study-sheet-editor').value.includes('](media:')`,
    5000,
    'pasted image saved offline and inserted as media: markdown tag'
  );
  // Resize wide and verify live side-by-side Preview with hydrated pasted image (no Write-only toggle needed)
  await alice.evalJs(`(() => {
    const dialog = document.querySelector('#study-sheet-modal .study-sheet-modal');
    dialog.style.width = '900px';
    dialog.style.height = '560px';
    window.dispatchEvent(new Event('resize'));
  })()`);
  await alice.waitFor(
    `(() => {
      const main = document.querySelector('#study-sheet-modal .study-sheet-main');
      const ed = document.getElementById('study-sheet-editor');
      const prev = document.getElementById('study-sheet-preview');
      const modeBtn = document.getElementById('study-sheet-mode-btn');
      const img = prev.querySelector('img.md-img[data-media-id]');
      return main.classList.contains('is-side-by-side') && modeBtn.hidden && !ed.hidden && !prev.hidden && Boolean(img && img.getAttribute('src'));
    })()`,
    5000,
    'wide My Notebook stays in live side-by-side Preview with hydrated pasted image and no Write-only toggle'
  );
  // Append text cleanly inside browser context to verify live update
  await alice.evalJs(`(() => {
    const ed = document.getElementById('study-sheet-editor');
    ed.value = ed.value + '\\n\\nLIVE_PREVIEW_SYNC_OK';
    ed.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await alice.waitFor(
    `document.getElementById('study-sheet-preview').innerText.includes('LIVE_PREVIEW_SYNC_OK')`,
    5000,
    'side-by-side preview live-updated while typing'
  );
  // Drag Raw/Preview divider all the way to both ends (0% Preview-only, 100% Write-only), dblclick reset, then ~35% persist across tabs
  const splitPersistCheck = await alice.evalJs(`(() => {
    const panes = document.querySelector('#study-sheet-modal .study-sheet-panes');
    const divider = document.getElementById('study-sheet-split-resizer');
    if (!panes || !divider || divider.hidden) return { ok: false, reason: 'divider missing or hidden' };
    const rect = panes.getBoundingClientRect();
    const dragTo = (x) => {
      divider.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: rect.left + rect.width * 0.5, pointerId: 2, button: 0 }));
      divider.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, pointerId: 2, button: 0 }));
      divider.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x, pointerId: 2, button: 0 }));
    };
    dragTo(rect.left + 2);
    const collapsedLeft = panes.classList.contains('is-editor-collapsed') && panes.style.getPropertyValue('--study-split-ratio') === '0%';
    dragTo(rect.right - 2);
    const collapsedRight = panes.classList.contains('is-preview-collapsed') && panes.style.getPropertyValue('--study-split-ratio') === '100%';
    divider.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    const resetMid = !panes.classList.contains('is-editor-collapsed') && !panes.classList.contains('is-preview-collapsed') && panes.style.getPropertyValue('--study-split-ratio') === '50%';
    dragTo(rect.left + rect.width * 0.35);
    const ratio = panes.style.getPropertyValue('--study-split-ratio');
    return {
      ok: Boolean(collapsedLeft && collapsedRight && resetMid && ratio && parseFloat(ratio) >= 30 && parseFloat(ratio) <= 40),
      collapsedLeft, collapsedRight, resetMid, ratio,
    };
  })()`);
  if (!splitPersistCheck.ok) fail(`Split divider resize failed: ${JSON.stringify(splitPersistCheck)}`);
  await alice.click('#study-sheet-tabs [data-tab-id="highlights"]');
  await alice.waitFor(`!document.getElementById('study-sheet-highlights').hidden && document.getElementById('study-sheet-split-resizer').hidden`, 3000, 'Highlights tab hid split divider');
  await alice.click('#study-sheet-tabs [data-tab-id="cheatsheet"]');
  await alice.waitFor(
    `(() => {
      const main = document.querySelector('#study-sheet-modal .study-sheet-main');
      const panes = document.querySelector('#study-sheet-modal .study-sheet-panes');
      const divider = document.getElementById('study-sheet-split-resizer');
      const ratio = parseFloat(panes.style.getPropertyValue('--study-split-ratio') || '0');
      return main.classList.contains('is-side-by-side') && !divider.hidden && ratio >= 30 && ratio <= 40;
    })()`,
    3000,
    'Switching tabs remembered side-by-side Preview mode and custom split ratio'
  );
  // Ensure redundant minimize button & pill were removed
  const noMinimizeCheck = await alice.evalJs(`!document.getElementById('study-sheet-minimize-btn') && !document.getElementById('study-sheet-minimized-pill')`);
  if (!noMinimizeCheck) fail('Redundant minimize button or pill still exists');
  // Resize, collapse, and double-click restore the tabs sidebar inside My Notebook
  const tabsResizeCheck = await alice.evalJs(`(() => {
    const ws = document.querySelector('#study-sheet-modal .study-sheet-workspace');
    const tabs = document.getElementById('study-sheet-tabs');
    const handle = document.getElementById('study-sheet-tabs-resizer');
    if (!ws || !tabs || !handle) return { ok: false, reason: 'missing handle' };
    const wsRect = ws.getBoundingClientRect();
    const hRect = handle.getBoundingClientRect();
    const beforeW = Math.round(tabs.getBoundingClientRect().width);
    const sx = hRect.left + hRect.width / 2;
    const sy = hRect.top + hRect.height / 2;
    handle.dispatchEvent(new PointerEvent('pointerdown', { clientX: sx, clientY: sy, button: 0, pointerId: 77, pointerType: 'mouse', bubbles: true }));
    handle.dispatchEvent(new PointerEvent('pointermove', { clientX: sx + 80, clientY: sy, button: 0, pointerId: 77, pointerType: 'mouse', bubbles: true }));
    handle.dispatchEvent(new PointerEvent('pointerup', { clientX: sx + 80, clientY: sy, button: 0, pointerId: 77, pointerType: 'mouse', bubbles: true }));
    const widerW = Math.round(tabs.getBoundingClientRect().width);
    const saved = JSON.parse(localStorage.getItem('threads_study_modal_v1') || '{}');
    // Drag near left edge to collapse
    const hRect2 = handle.getBoundingClientRect();
    handle.dispatchEvent(new PointerEvent('pointerdown', { clientX: hRect2.left + 2, clientY: sy, button: 0, pointerId: 78, pointerType: 'mouse', bubbles: true }));
    handle.dispatchEvent(new PointerEvent('pointermove', { clientX: wsRect.left + 12, clientY: sy, button: 0, pointerId: 78, pointerType: 'mouse', bubbles: true }));
    handle.dispatchEvent(new PointerEvent('pointerup', { clientX: wsRect.left + 12, clientY: sy, button: 0, pointerId: 78, pointerType: 'mouse', bubbles: true }));
    const collapsed = ws.classList.contains('tabs-collapsed');
    // Double-click restores, second double-click resets width to 192px
    handle.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    const restored = !ws.classList.contains('tabs-collapsed');
    handle.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    const resetW = Math.round(tabs.getBoundingClientRect().width);
    return { ok: widerW >= beforeW + 60 && saved.tabsWidth >= beforeW + 60 && collapsed && restored && Math.abs(resetW - 192) <= 2, beforeW, widerW, savedW: saved.tabsWidth, collapsed, restored, resetW };
  })()`);
  if (!tabsResizeCheck.ok) fail(`Study modal tabs sidebar resize check failed: ${JSON.stringify(tabsResizeCheck)}`);
  // Verify mobile CSS media query rules exist for full-screen sheet & horizontal tabs
  const mobileCssCheck = await alice.evalJs(`(() => {
    let hasFullScreen = false;
    let hasHorizontalTabs = false;
    for (const sheet of Array.from(document.styleSheets)) {
      let rules;
      try { rules = sheet.cssRules; } catch { continue; }
      for (const rule of Array.from(rules || [])) {
        if (rule.conditionText && rule.conditionText.includes('768px')) {
          const txt = rule.cssText || '';
          if (txt.includes('.study-sheet-modal') && txt.includes('100dvh')) hasFullScreen = true;
          if (txt.includes('.study-sheet-tabs') && txt.includes('row')) hasHorizontalTabs = true;
        }
      }
    }
    return { hasFullScreen, hasHorizontalTabs };
  })()`);
  if (!mobileCssCheck.hasFullScreen || !mobileCssCheck.hasHorizontalTabs) {
    fail(`Mobile study sheet CSS rules missing: ${JSON.stringify(mobileCssCheck)}`);
  }
  // Add a custom tab with +, type in it, close while active & verify last-tab + geometry persistence, then remove it
  await alice.click('#study-sheet-add-tab-btn');
  await alice.waitFor(
    `document.querySelector('#study-sheet-tabs .study-sheet-tab.is-active')?.textContent.includes('Note 1') && document.getElementById('study-sheet-cheatsheet-bar').hidden && document.getElementById('study-sheet-import-btn').hidden`,
    5000,
    'custom tab Note 1 created and active'
  );
  await alice.fill('#study-sheet-editor', '# Week 8\n\n## Sorting\n\nCustom scratchpad formulas');
  await alice.waitFor(
    `(() => {
      const out = document.querySelector('#study-sheet-tabs .study-sheet-tab-outline');
      return Boolean(out && out.querySelector('.is-depth-1')?.textContent.includes('Week 8') && out.querySelector('.is-depth-2')?.textContent.includes('Sorting'));
    })()`,
    5000,
    'custom tab live nested outline shows Week 8 and Sorting'
  );
  await alice.click('#study-sheet-close-btn');
  await alice.waitFor(`document.getElementById('study-sheet-modal').hidden`, 3000, 'modal closed on Note 1');
  const persistedPrefs = await alice.evalJs(`JSON.parse(localStorage.getItem('threads_study_modal_v1') || '{}')`);
  if (!Number.isFinite(persistedPrefs.width) || persistedPrefs.width < 880 || !Number.isFinite(persistedPrefs.height) || !Number.isFinite(persistedPrefs.left) || !Number.isFinite(persistedPrefs.top)) {
    fail(`Study modal geometry not persisted properly: ${JSON.stringify(persistedPrefs)}`);
  }
  await alice.click('#study-notebook-btn');
  await alice.waitFor(
    `document.querySelector('#study-sheet-tabs .study-sheet-tab.is-active')?.textContent.includes('Note 1') && document.getElementById('study-sheet-editor').value.includes('Custom scratchpad formulas')`,
    5000,
    'last active tab Note 1 and content automatically restored on reopen'
  );
  // Cross-tab & highlights search inside My Notebook
  await alice.click('#study-sheet-search-btn');
  await alice.waitFor(`Boolean(document.getElementById('study-sheet-search-input'))`, 5000, 'notebook search input opened');
  await alice.fill('#study-sheet-search-input', 'Ask TA');
  await alice.waitFor(`document.getElementById('study-sheet-search-results')?.textContent.includes('Ask TA') && Boolean(document.querySelector('#study-sheet-search-results .study-sheet-search-item[data-hit-kind="highlight"]'))`, 5000, 'notebook search found highlight note match');
  await alice.click('#study-sheet-search-results .study-sheet-search-item[data-hit-kind="highlight"]');
  await alice.waitFor(`!document.getElementById('study-sheet-highlights').hidden`, 5000, 'clicking highlight search result jumped to Highlights tab');
  await alice.click('#study-sheet-search-btn');
  await alice.fill('#study-sheet-search-input', 'Sorting');
  await alice.waitFor(`document.getElementById('study-sheet-search-results')?.textContent.includes('Note 1')`, 5000, 'notebook search found custom tab match');
  await alice.click('#study-sheet-search-results .study-sheet-search-item');
  await alice.waitFor(`document.querySelector('#study-sheet-tabs .study-sheet-tab.is-active')?.textContent.includes('Note 1')`, 5000, 'clicking tab search result jumped to Note 1');
  // Export .md & Share tab to thread
  await alice.click('#study-sheet-share-btn');
  await alice.waitFor(
    `!document.getElementById('study-sheet-share-menu').hidden && Boolean(document.getElementById('study-sheet-download-md-btn')) && Boolean(document.getElementById('study-sheet-copy-md-btn')) && Boolean(document.querySelector('#study-sheet-share-menu .study-sheet-share-thread-btn'))`,
    5000,
    'share menu opened with Download .md, Copy Markdown, and thread targets'
  );
  await alice.click('#study-sheet-share-menu .study-sheet-share-thread-btn');
  await alice.waitFor(`document.getElementById('study-sheet-share-menu').hidden`, 5000, 'share menu closed after sharing tab to thread');
  await alice.click('#study-sheet-tabs .study-sheet-tab[data-tab-id="cheatsheet"]');
  await alice.waitFor(`document.getElementById('study-sheet-editor').value.includes('My Midterm Cheat Sheet')`, 5000, 'switched back to Cheatsheet tab');
  // Cancel warning keeps tab, confirming deletes it
  await alice.evalJs(`(() => {
    window.__origConfirmTab = window.confirm;
    window.__tabDelWarn = '';
    window.confirm = (msg) => { window.__tabDelWarn = String(msg || ''); return false; };
    const tab = Array.from(document.querySelectorAll('#study-sheet-tabs .study-sheet-tab')).find((t) => t.textContent.includes('Note 1'));
    tab.querySelector('.study-sheet-tab-menu-btn').click();
  })()`);
  await alice.waitFor(`Boolean(document.querySelector('#study-sheet-tabs .study-sheet-tab-menu:not([hidden]) .study-sheet-tab-del-btn'))`, 5000, 'custom tab ⋮ menu opened');
  await alice.click('#study-sheet-tabs .study-sheet-tab-menu:not([hidden]) .study-sheet-tab-del-btn');
  await alice.waitFor(
    `window.__tabDelWarn.includes('Note 1') && window.__tabDelWarn.includes('word') && Array.from(document.querySelectorAll('#study-sheet-tabs .study-sheet-tab')).some((t) => t.textContent.includes('Note 1'))`,
    5000,
    'cancelling delete warning preserved Note 1 tab'
  );
  await alice.evalJs(`(() => {
    window.confirm = (msg) => { window.__tabDelWarn = String(msg || ''); return true; };
    const tab = Array.from(document.querySelectorAll('#study-sheet-tabs .study-sheet-tab')).find((t) => t.textContent.includes('Note 1'));
    tab.querySelector('.study-sheet-tab-menu-btn').click();
  })()`);
  await alice.waitFor(`Boolean(document.querySelector('#study-sheet-tabs .study-sheet-tab-menu:not([hidden]) .study-sheet-tab-del-btn'))`, 5000, 'custom tab ⋮ menu reopened for confirm');
  await alice.click('#study-sheet-tabs .study-sheet-tab-menu:not([hidden]) .study-sheet-tab-del-btn');
  await alice.waitFor(`!Array.from(document.querySelectorAll('#study-sheet-tabs .study-sheet-tab')).some((t) => t.textContent.includes('Note 1'))`, 5000, 'custom tab deleted cleanly after confirmation');
  await alice.evalJs(`if (window.__origConfirmTab) { window.confirm = window.__origConfirmTab; delete window.__origConfirmTab; }`);
  // Verify Floating Study Thread is 1-per-cluster, monochrome, backed by real private Thread Nodes, & hidden from regular .thread-item list
  const studyNodeCheck = await alice.evalJs(`(() => {
    const stId = window.ThreadsStudyLayer && window.ThreadsStudyLayer.getOpenStudyThreadId ? window.ThreadsStudyLayer.getOpenStudyThreadId() : '';
    const th = stId && window.ThreadsAgent ? window.ThreadsAgent.getThread(stId) : null;
    const inSidebar = Boolean(
      (stId && document.querySelector('#thread-list .thread-item[data-thread-id="' + stId + '"]')) ||
      Array.from(document.querySelectorAll('#thread-list .thread-item')).some((el) => /Study Thread/i.test(el.textContent || ''))
    );
    const titleEl = document.getElementById('study-sheet-title');
    const badge = document.getElementById('study-cluster-badge');
    const primaryBtn = document.getElementById('study-notebook-btn');
    const activeCluster = primaryBtn ? primaryBtn.closest('.thread-cluster') : null;
    const cItems = activeCluster ? Array.from(activeCluster.querySelectorAll('.cluster-study-item')) : [];
    const noMultiUi = !document.getElementById('header-study-bar')
      && !document.getElementById('study-thread-bar')
      && !document.getElementById('study-thread-new-btn')
      && !document.querySelector('#thread-list .cluster-study-new-btn');
    const isMono = (() => {
      const av = primaryBtn ? primaryBtn.querySelector('.cluster-study-avatar') : null;
      if (!av) return false;
      const m = getComputedStyle(av).backgroundColor.match(/\\d+/g);
      if (!m || m.length < 3) return false;
      const [r, g, b] = m.slice(0, 3).map(Number);
      return Math.max(r, g, b) - Math.min(r, g, b) <= 24;
    })();
    return {
      noMultiUi,
      singlePerCluster: cItems.length === 1 && primaryBtn?.classList.contains('is-active'),
      isMono,
      namedAfterCluster: Boolean(primaryBtn && th && primaryBtn.querySelector('.thread-item-title')?.textContent?.trim() === th.title && badge && badge.textContent.includes(th.title)),
      hasVisibleTitle: Boolean(titleEl && titleEl.textContent.trim() === 'Study Thread' && !titleEl.classList.contains('sr-only') && titleEl.getBoundingClientRect().width > 0),
      hasClusterBadge: Boolean(badge && badge.textContent.trim().length > 0 && badge.getBoundingClientRect().width > 0),
      clusterText: badge ? badge.textContent.trim() : '',
      hasRealThread: Boolean(th && Array.isArray(th.messages) && th.messages.some((m) => String(m.text || '').includes('My Midterm Cheat Sheet'))),
      hiddenFromSidebar: !inSidebar,
      title: th ? th.title : '',
    };
  })()`);
  if (!studyNodeCheck.noMultiUi || !studyNodeCheck.singlePerCluster || !studyNodeCheck.isMono || !studyNodeCheck.namedAfterCluster || !studyNodeCheck.hasVisibleTitle || !studyNodeCheck.hasClusterBadge || !studyNodeCheck.hasRealThread || !studyNodeCheck.hiddenFromSidebar) {
    fail(`Floating Study Thread 1-per-cluster / mono / node backing check failed: ${JSON.stringify(studyNodeCheck)}`);
  }
  // Clicking another cluster's mono Study Thread switches cluster context & badge cleanly
  await alice.evalJs(`(() => {
    const personalBtn = document.querySelector('#thread-list .thread-cluster[data-cluster-id="personal"] .cluster-study-item');
    if (!personalBtn) throw new Error('Personal cluster mono Study Thread missing from vertical sidebar');
    const pTitle = personalBtn.querySelector('.thread-item-title')?.textContent?.trim() || '';
    if (pTitle !== 'Personal') throw new Error('Expected Personal Study Thread to be named "Personal", got "' + pTitle + '"');
    personalBtn.click();
  })()`);
  await alice.waitFor(
    `!document.getElementById('study-sheet-modal').hidden && (document.getElementById('study-cluster-badge')?.textContent || '').includes('Personal') && !document.getElementById('study-notebook-btn')?.classList.contains('is-active')`,
    5000,
    'Switching to Personal cluster Study Thread from vertical sidebar updates cluster badge'
  );
  // Clicking active cluster's mono Study Thread switches back without closing, and second click closes modal
  await alice.click('#study-notebook-btn');
  await alice.waitFor(
    `!document.getElementById('study-sheet-modal').hidden && !(document.getElementById('study-cluster-badge')?.textContent || '').includes('Personal') && document.getElementById('study-notebook-btn')?.classList.contains('is-active')`,
    5000,
    'Clicking active cluster mono Study Thread switches open modal back without closing'
  );
  await alice.click('#study-notebook-btn');
  await alice.waitFor(`document.getElementById('study-sheet-modal').hidden && !document.getElementById('study-notebook-btn')?.classList.contains('is-active')`, 3000, 'Clicking active mono Study Thread button a second time closes floating modal');

  // Direct Edit Cluster dialog via desktop right-click & touch long-press (no ⋯ button)
  const noClusterEditBtn = await alice.evalJs(`!document.querySelector('#thread-list .cluster-edit-btn')`);
  if (!noClusterEditBtn) fail('Expected no ⋯ .cluster-edit-btn on cluster headers');
  await alice.evalJs(`(() => {
    const s = document.querySelector('#thread-list .thread-cluster[data-cluster-id="personal"] .thread-cluster-summary');
    if (!s) throw new Error('Personal cluster summary missing');
    s.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  })()`);
  await alice.waitFor(
    `document.getElementById('edit-cluster-dialog').open && document.getElementById('edit-cluster-name').value === 'Personal' && !document.getElementById('edit-cluster-delete-btn')`,
    4000,
    'Edit Cluster dialog opened via right-click for Personal with no Delete Cluster button'
  );
  await alice.click('#edit-cluster-cancel-btn');
  await alice.waitFor(`!document.getElementById('edit-cluster-dialog').open`, 3000, 'Closed Personal Edit Cluster dialog');
  // Touch long-press (450ms) opens Edit Cluster without toggling <details>
  await alice.evalJs(`(() => {
    const cl = document.getElementById('study-notebook-btn')?.closest('.thread-cluster');
    const s = cl?.querySelector('.thread-cluster-summary');
    if (!cl || !s) throw new Error('Course cluster summary missing');
    cl.open = true;
    window.__lpWasOpen = cl.open;
    s.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', pointerId: 33, clientX: 20, clientY: 20, bubbles: true, cancelable: true }));
  })()`);
  await alice.sleep(520);
  await alice.evalJs(`(() => {
    const s = document.getElementById('study-notebook-btn')?.closest('.thread-cluster')?.querySelector('.thread-cluster-summary');
    if (!s) return;
    s.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', pointerId: 33, clientX: 20, clientY: 20, bubbles: true, cancelable: true }));
    s.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  })()`);
  await alice.waitFor(
    `document.getElementById('edit-cluster-dialog').open && !document.getElementById('edit-cluster-delete-btn') && Boolean(document.getElementById('study-notebook-btn')?.closest('.thread-cluster')?.open) === window.__lpWasOpen`,
    4000,
    'Edit Cluster dialog opened via touch long-press without toggling cluster collapse or showing Delete Cluster'
  );
  await alice.click('#edit-cluster-icons .cluster-icon-opt[data-cluster-icon="🧪"]');
  await alice.fill('#edit-cluster-name', 'Algorithms Lab');
  await alice.click('#edit-cluster-save-btn');
  await alice.waitFor(
    `(() => {
      const btn = document.getElementById('study-notebook-btn');
      const cl = btn ? btn.closest('.thread-cluster') : null;
      return !document.getElementById('edit-cluster-dialog').open
        && cl?.querySelector('.cluster-icon')?.textContent?.trim() === '🧪'
        && btn?.querySelector('.thread-item-title')?.textContent?.trim() === 'Algorithms Lab';
    })()`,
    5000,
    'Updated cluster icon and name synced to cluster header and Study Thread tile'
  );
  await alice.click('#study-notebook-btn');
  await alice.waitFor(
    `!document.getElementById('study-sheet-modal').hidden && (document.getElementById('study-cluster-badge')?.textContent || '').includes('🧪 Algorithms Lab')`,
    4000,
    'Study Thread cluster badge shows updated icon and name'
  );
  await alice.click('#study-sheet-close-btn');
  await alice.waitFor(`document.getElementById('study-sheet-modal').hidden`, 3000, 'Closed Study Thread modal');
  // Restore course cluster icon/name via right-click for downstream assertions
  await alice.evalJs(`(() => {
    const s = document.getElementById('study-notebook-btn')?.closest('.thread-cluster')?.querySelector('.thread-cluster-summary');
    if (s) s.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  })()`);
  await alice.waitFor(`document.getElementById('edit-cluster-dialog').open`, 3000, 'Reopened Edit Cluster dialog via right-click');
  await alice.click('#edit-cluster-icons .cluster-icon-opt[data-cluster-icon="🎓"]');
  await alice.fill('#edit-cluster-name', 'Algorithms 101');
  await alice.click('#edit-cluster-save-btn');
  await alice.waitFor(
    `!document.getElementById('edit-cluster-dialog').open && document.getElementById('study-notebook-btn')?.querySelector('.thread-item-title')?.textContent?.trim() === 'Algorithms 101'`,
    4000,
    'Restored Algorithms 101 cluster icon and name'
  );

  // Thread sidebar context menu via desktop right-click & touch long-press (no thread switch)
  await alice.evalJs(`(() => {
    const item = document.querySelector('#thread-list .thread-item');
    if (!item) throw new Error('Sidebar thread item missing');
    item.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 60, clientY: 160 }));
  })()`);
  await alice.waitFor(
    `document.getElementById('thread-item-menu')?.matches(':popover-open') && Boolean(document.querySelector('#thread-item-menu [data-ctx-action="move-cluster"]')) && !document.querySelector('#thread-item-menu [data-ctx-action="delete"]')`,
    4000,
    'Thread context menu opened via right-click with Move to Cluster'
  );
  await alice.click('#thread-item-menu [data-ctx-action="move-cluster"]');
  await alice.waitFor(`document.getElementById('move-workspace-dialog').open`, 4000, 'Move to Cluster dialog opened from thread context menu');
  await alice.click('#move-workspace-cancel-btn');
  await alice.waitFor(`!document.getElementById('move-workspace-dialog').open`, 3000, 'Closed Move to Cluster dialog');
  // Touch long-press (450ms) on a non-active thread opens context menu without switching active thread
  const lpThreadCheck = await alice.evalJs(`(() => {
    const activeBefore = document.querySelector('#thread-list .thread-item.is-selected')?.dataset.threadId || '';
    const other = Array.from(document.querySelectorAll('#thread-list .thread-item')).find((el) => el.dataset.threadId && el.dataset.threadId !== activeBefore);
    if (!other) return { ok: false, reason: 'no non-active thread item' };
    window.__lpActiveBefore = activeBefore;
    window.__lpOtherId = other.dataset.threadId;
    other.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', pointerId: 44, clientX: 30, clientY: 200, bubbles: true, cancelable: true }));
    return { ok: true };
  })()`);
  if (!lpThreadCheck.ok) fail(`Thread touch long-press setup failed: ${JSON.stringify(lpThreadCheck)}`);
  await alice.sleep(520);
  await alice.evalJs(`(() => {
    const other = document.querySelector('#thread-list .thread-item[data-thread-id="' + window.__lpOtherId + '"]');
    if (!other) return;
    other.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', pointerId: 44, clientX: 30, clientY: 200, bubbles: true, cancelable: true }));
    other.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  })()`);
  await alice.waitFor(
    `document.getElementById('thread-item-menu')?.matches(':popover-open') && (document.querySelector('#thread-list .thread-item.is-selected')?.dataset.threadId || '') === window.__lpActiveBefore`,
    4000,
    'Thread touch long-press opened context menu without switching active thread'
  );
  await alice.evalJs(`const tm = document.getElementById('thread-item-menu'); if (tm && tm.matches(':popover-open')) tm.hidePopover();`);

  // Mobile viewport (390x844): monochrome header Study Thread button, resizable bottom-half split,
  // and touch selectionchange highlighting with Element-node range boundaries
  await alice.setViewport(390, 844);
  try {
    await alice.evalJs(`(() => {
      const app = document.getElementById('app');
      if (app) app.setAttribute('data-view', 'chat');
      if (document.getElementById('study-sheet-modal') && !document.getElementById('study-sheet-modal').hidden) {
        document.getElementById('study-sheet-close-btn')?.click();
      }
    })()`);
    await alice.waitFor(
      `(() => {
        const btn = document.getElementById('mobile-study-btn');
        return Boolean(btn && btn.getBoundingClientRect().width > 0 && document.querySelector('#messages-list .message-row .message-text'));
      })()`,
      4000,
      'Mobile Study Thread header button visible in chat view'
    );
    const mobileWidthCheck = await alice.evalJs(`(() => {
      const moreCount = document.querySelectorAll('#messages-list .msg-action-btn').length;
      const widths = Array.from(document.querySelectorAll('#messages-list .message-row .message-text')).map((el) => Math.round(el.getBoundingClientRect().width));
      const maxTextWidth = widths.length ? Math.max(...widths) : 0;
      return { ok: moreCount === 0 && maxTextWidth >= 325, moreCount, maxTextWidth, widths };
    })()`);
    if (!mobileWidthCheck.ok) fail(`Mobile wide bubble / no-More-button check failed: ${JSON.stringify(mobileWidthCheck)}`);

    // Touch long-press inside .message-text must NOT open node context menu (keeps native text selection)
    const lpTextIgnored = await alice.evalJs(`(() => {
      const textEl = document.querySelector('#messages-list .message-row .message-text');
      if (!textEl) return false;
      const rect = textEl.getBoundingClientRect();
      const x = Math.round(rect.left + rect.width / 2);
      const y = Math.round(rect.top + Math.min(20, rect.height / 2));
      textEl.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', pointerId: 76, clientX: x, clientY: y, bubbles: true, cancelable: true }));
      return true;
    })()`);
    if (!lpTextIgnored) fail('Mobile .message-text missing for long-press exclusion test');
    await alice.sleep(520);
    const lpTextOpenedMenu = await alice.evalJs(`(() => {
      const textEl = document.querySelector('#messages-list .message-row .message-text');
      if (textEl) {
        textEl.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', pointerId: 76, bubbles: true, cancelable: true }));
      }
      return Boolean(document.querySelector('#messages-list .message-row .docs-node-menu:popover-open'));
    })()`);
    if (lpTextOpenedMenu) fail('Expected touch long-press inside .message-text NOT to open node context menu');

    // Touch long-press on node bubble (non-interactive meta area) opens context menu without ⋮ button
    const lpNodeCheck = await alice.evalJs(`(() => {
      const row = document.querySelector('#messages-list .message-row');
      const target = (row && row.querySelector('.message-meta')) || (row && row.querySelector('.message-bubble'));
      if (!target) return { ok: false, reason: 'missing node bubble/meta target' };
      const rect = target.getBoundingClientRect();
      const x = Math.round(rect.left + rect.width / 2);
      const y = Math.round(rect.top + rect.height / 2);
      window.__lpNodeX = x;
      window.__lpNodeY = y;
      target.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', pointerId: 77, clientX: x, clientY: y, bubbles: true, cancelable: true }));
      return { ok: true };
    })()`);
    if (!lpNodeCheck.ok) fail(`Mobile node long-press setup failed: ${JSON.stringify(lpNodeCheck)}`);
    await alice.sleep(520);
    await alice.evalJs(`(() => {
      const row = document.querySelector('#messages-list .message-row');
      const target = (row && row.querySelector('.message-meta')) || (row && row.querySelector('.message-bubble'));
      if (!target) return;
      target.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'touch', pointerId: 77, clientX: window.__lpNodeX, clientY: window.__lpNodeY, bubbles: true, cancelable: true }));
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    })()`);
    await alice.waitFor(
      `Boolean(document.querySelector('#messages-list .message-row .docs-node-menu:popover-open')) && Array.from(document.querySelectorAll('#messages-list .message-row .docs-node-menu:popover-open button')).some((b) => b.textContent.includes('Chapter Mode') && getComputedStyle(b).display !== 'none')`,
      4000,
      'Node touch long-press opened context menu with mobile Chapter Mode item'
    );
    const lpGuardCheck = await alice.evalJs(`(() => {
      const pop = document.querySelector('#messages-list .message-row .docs-node-menu:popover-open');
      const txt = document.querySelector('#messages-list .message-row .message-text');
      const popUS = pop ? (getComputedStyle(pop).userSelect || getComputedStyle(pop).webkitUserSelect) : '';
      const txtUS = txt ? (getComputedStyle(txt).userSelect || getComputedStyle(txt).webkitUserSelect) : '';
      const focused = Boolean(document.querySelector('#thread-view.is-chapter-focus'));
      return {
        ok: Boolean(pop) && pop.getAttribute('popover') === 'manual' && popUS === 'none' && txtUS === 'text' && !focused,
        popover: pop ? pop.getAttribute('popover') : null,
        popUS,
        txtUS,
        focused,
      };
    })()`);
    if (!lpGuardCheck.ok) fail(`Node long-press menu guard check failed: ${JSON.stringify(lpGuardCheck)}`);
    await alice.evalJs(`document.body.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', pointerId: 78, clientX: 5, clientY: 5, bubbles: true, cancelable: true }))`);
    await alice.waitFor(
      `!document.querySelector('#messages-list .docs-node-menu:popover-open')`,
      3000,
      'Outside pointerdown dismissed manual node context menu'
    );

    await alice.click('#mobile-study-btn');
    await alice.waitFor(
      `!document.getElementById('study-sheet-modal').hidden && document.getElementById('mobile-study-btn').getAttribute('aria-pressed') === 'true'`,
      4000,
      'Bottom-half Study Thread opened from mobile header button'
    );
    await alice.sleep(80);
    const splitCheck = await alice.evalJs(`(() => {
      const appRect = document.getElementById('app').getBoundingClientRect();
      const backdrop = document.querySelector('.modal-backdrop.study-sheet-backdrop');
      const modalRect = document.querySelector('#study-sheet-modal .study-sheet-modal').getBoundingClientRect();
      const composer = document.querySelector('#app .composer-wrap');
      const composerDisplay = composer ? getComputedStyle(composer).display : 'none';
      const editorFocused = document.activeElement && document.activeElement.id === 'study-sheet-editor';
      return {
        ok:
          modalRect.top >= 350 &&
          modalRect.height < 520 &&
          appRect.height <= modalRect.top + 2 &&
          getComputedStyle(backdrop).pointerEvents === 'none' &&
          composerDisplay === 'none' &&
          !editorFocused,
        modalTop: Math.round(modalRect.top),
        modalHeight: Math.round(modalRect.height),
        appHeight: Math.round(appRect.height),
        backdropPE: getComputedStyle(backdrop).pointerEvents,
        composerDisplay,
        editorFocused: Boolean(editorFocused),
      };
    })()`);
    if (!splitCheck.ok) fail(`Mobile bottom-half split layout check failed: ${JSON.stringify(splitCheck)}`);

    // Verify Option A single-row mobile Study Thread bar + ⋯ overflow popover
    const oneRowCheck = await alice.evalJs(`(() => {
      const tabsRect = document.getElementById('study-sheet-tabs').getBoundingClientRect();
      const actionsRect = document.querySelector('#study-sheet-modal .study-sheet-head-actions').getBoundingClientRect();
      const titleGroup = document.querySelector('#study-sheet-modal .study-sheet-title-group');
      const cheatsheetBar = document.getElementById('study-sheet-cheatsheet-bar');
      const moreBtn = document.getElementById('study-sheet-mobile-more-btn');
      return {
        ok:
          Math.abs(tabsRect.top - actionsRect.top) <= 4 &&
          tabsRect.right <= actionsRect.left + 2 &&
          getComputedStyle(titleGroup).display === 'none' &&
          getComputedStyle(cheatsheetBar).display === 'none' &&
          Boolean(moreBtn && moreBtn.getBoundingClientRect().width > 0),
        tabsTop: Math.round(tabsRect.top),
        actionsTop: Math.round(actionsRect.top),
        tabsRight: Math.round(tabsRect.right),
        actionsLeft: Math.round(actionsRect.left),
        titleDisplay: getComputedStyle(titleGroup).display,
        cheatsheetBarDisplay: getComputedStyle(cheatsheetBar).display,
      };
    })()`);
    if (!oneRowCheck.ok) fail(`Mobile Study Thread single-row check failed: ${JSON.stringify(oneRowCheck)}`);
    await alice.click('#study-sheet-mobile-more-btn');
    await alice.waitFor(
      `(() => {
        const m = document.getElementById('study-sheet-mobile-menu');
        if (!m || !m.matches(':popover-open')) return false;
        const txt = m.textContent || '';
        const openStId = window.ThreadsStudyLayer && window.ThreadsStudyLayer.getOpenStudyThreadId
          ? window.ThreadsStudyLayer.getOpenStudyThreadId()
          : '';
        const selfTarget = openStId && m.querySelector('[data-thread-id="' + openStId + '"]');
        return txt.includes('Search') && txt.includes('Download .md') && txt.includes('Export PDF') && !selfTarget;
      })()`,
      3000,
      'Mobile Study Thread ⋯ menu opened without self-share target'
    );
    await alice.evalJs(`document.getElementById('study-sheet-mobile-menu')?.hidePopover?.()`);

    // Vertical drag on #study-sheet-mobile-handle AND on Row 2 (#study-sheet-tabs) resizes smoothly
    const dragResizeCheck = await alice.evalJs(`(() => {
      const dialog = document.querySelector('#study-sheet-modal .study-sheet-modal');
      const handle = document.getElementById('study-sheet-mobile-handle');
      const tabs = document.getElementById('study-sheet-tabs');
      const activeBefore = document.querySelector('#study-sheet-tabs .study-sheet-tab.is-active')?.dataset.tabId || '';
      const beforeH = Math.round(dialog.getBoundingClientRect().height);

      // Drag handle upward by 120px (mouse pointer)
      const hRect = handle.getBoundingClientRect();
      const hx = Math.round(hRect.left + hRect.width / 2);
      const hy = Math.round(hRect.top + hRect.height / 2);
      handle.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', pointerId: 91, button: 0, clientX: hx, clientY: hy, bubbles: true, cancelable: true }));
      handle.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', pointerId: 91, button: 0, clientX: hx, clientY: hy - 120, bubbles: true, cancelable: true }));
      handle.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'mouse', pointerId: 91, button: 0, clientX: hx, clientY: hy - 120, bubbles: true, cancelable: true }));
      const afterUpH = Math.round(dialog.getBoundingClientRect().height);

      // Drag tabs row (Row 2) downward by 120px (direction-locked, must not switch active tab)
      const tRect = tabs.getBoundingClientRect();
      const tx = Math.round(tRect.left + Math.min(40, tRect.width / 2));
      const ty = Math.round(tRect.top + tRect.height / 2);
      tabs.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', pointerId: 92, button: 0, clientX: tx, clientY: ty, bubbles: true, cancelable: true }));
      tabs.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', pointerId: 92, button: 0, clientX: tx, clientY: ty + 120, bubbles: true, cancelable: true }));
      tabs.dispatchEvent(new PointerEvent('pointerup', { pointerType: 'mouse', pointerId: 92, button: 0, clientX: tx, clientY: ty + 120, bubbles: true, cancelable: true }));
      // Immediate post-drag synthetic click must be swallowed
      tabs.querySelector('.study-sheet-tab[data-tab-id="highlights"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      const afterDownH = Math.round(dialog.getBoundingClientRect().height);
      const activeAfter = document.querySelector('#study-sheet-tabs .study-sheet-tab.is-active')?.dataset.tabId || '';

      // Double-click handle resets back to ~50dvh
      handle.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
      const resetH = Math.round(dialog.getBoundingClientRect().height);

      return {
        ok:
          afterUpH >= beforeH + 80 &&
          afterDownH <= afterUpH - 80 &&
          activeAfter === activeBefore &&
          Math.abs(resetH - beforeH) <= 12,
        beforeH,
        afterUpH,
        afterDownH,
        resetH,
        activeBefore,
        activeAfter,
      };
    })()`);
    if (!dragResizeCheck.ok) fail(`Mobile Study Thread vertical drag resize check failed: ${JSON.stringify(dragResizeCheck)}`);

    // Switch bottom sheet to Highlights tab so we verify live sync
    await alice.click('#study-sheet-tabs .study-sheet-tab[data-tab-id="highlights"]');
    await alice.waitFor(`!document.getElementById('study-sheet-highlights').hidden`, 3000, 'Highlights tab open in mobile split');

    // Trigger selectionchange using an Element-node range boundary inside the top chapter pane
    const selPrep = await alice.evalJs(`(() => {
      const excluded = 'script, style, code, pre, button, input, textarea, select, math, .md-code-cell, .md-embed-card, .md-miniapp-card, .md-link-card, mark.study-hl';
      const roots = Array.from(document.querySelectorAll('#messages-list .message-row .message-text'));
      for (const root of roots) {
        const candidates = Array.from(root.querySelectorAll('p, li, h1, h2, h3, strong, em, span'));
        for (const cand of candidates) {
          if (cand.closest(excluded) || cand.querySelector(excluded)) continue;
          const txt = (cand.textContent || '').trim();
          if (txt.length >= 4 && txt.length <= 120) {
            cand.scrollIntoView({ block: 'center' });
            const range = document.createRange();
            range.selectNodeContents(cand);
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
            document.dispatchEvent(new Event('selectionchange'));
            return { ok: true, text: txt, startNodeType: range.startContainer.nodeType };
          }
        }
      }
      return { ok: false, reason: 'no eligible element in message-text' };
    })()`);
    if (!selPrep.ok) fail(`Mobile Element-node selection setup failed: ${JSON.stringify(selPrep)}`);
    await alice.waitFor(`!document.getElementById('study-hl-bar').hidden`, 4000, 'selectionchange opened highlight bar on mobile split');
    const barPosCheck = await alice.evalJs(`(() => {
      const barRect = document.getElementById('study-hl-bar').getBoundingClientRect();
      const modalRect = document.querySelector('#study-sheet-modal .study-sheet-modal').getBoundingClientRect();
      return {
        ok: barRect.bottom <= modalRect.top + 1 && barRect.top >= 0,
        barTop: Math.round(barRect.top),
        barBottom: Math.round(barRect.bottom),
        modalTop: Math.round(modalRect.top),
      };
    })()`);
    if (!barPosCheck.ok) fail(`Mobile highlight bar overlapped bottom Study Thread: ${JSON.stringify(barPosCheck)}`);

    const beforeYellowCount = await alice.evalJs(`document.querySelectorAll('#messages-list mark.study-hl.is-yellow').length`);
    await alice.click('#study-hl-bar .study-hl-color-btn[data-color="yellow"]');
    await alice.waitFor(
      `(() => {
        const marks = Array.from(document.querySelectorAll('#messages-list mark.study-hl.is-yellow'));
        const cards = Array.from(document.querySelectorAll('#study-sheet-highlights .study-hl-card.is-yellow'));
        return marks.length === ${beforeYellowCount + 1} && cards.some((c) => c.textContent.includes(${JSON.stringify(selPrep.text)}));
      })()`,
      4000,
      'Mobile split highlight applied to chapter and synced live to bottom Highlights tab'
    );
    // Clean up only the mobile test highlight so downstream assertions stay clean
    await alice.evalJs(`(() => {
      const cards = Array.from(document.querySelectorAll('#study-sheet-highlights .study-hl-card.is-yellow'));
      const target = cards.find((c) => c.textContent.includes(${JSON.stringify(selPrep.text)}));
      target?.querySelector('.study-hl-del-btn')?.click();
    })()`);
    await alice.waitFor(
      `document.querySelectorAll('#messages-list mark.study-hl.is-yellow').length === ${beforeYellowCount}`,
      3000,
      'Cleaned up mobile test highlight'
    );

    // Closing via #mobile-study-btn restores full #app height and composer
    await alice.click('#mobile-study-btn');
    await alice.waitFor(`document.getElementById('study-sheet-modal').hidden`, 3000, 'Closed mobile split Study Thread via header button');
    const restoreCheck = await alice.evalJs(`(() => {
      const appRect = document.getElementById('app').getBoundingClientRect();
      const composer = document.querySelector('#app .composer-wrap');
      const composerDisplay = composer ? getComputedStyle(composer).display : 'none';
      return { ok: appRect.height >= 840 && composerDisplay !== 'none', appHeight: Math.round(appRect.height), composerDisplay };
    })()`);
    if (!restoreCheck.ok) fail(`Closing mobile split did not restore app/composer: ${JSON.stringify(restoreCheck)}`);

    // Mobile Chapter Focus Mode: animated circular touch beacon shows on mobile before first use, tapping .message-text MUST NOT trigger it; tapping .message-meta opens full-screen and hides the cue
    const tipVisibleBefore = await alice.evalJs(`(() => {
      const list = document.getElementById('messages-list');
      const meta = document.querySelector('#messages-list .message-row .message-bubble > .message-meta');
      const cs = meta ? getComputedStyle(meta, '::before') : null;
      return Boolean(
        list &&
        list.classList.contains('show-chapter-hint') &&
        cs &&
        cs.content === '""' &&
        cs.borderRadius === '50%' &&
        cs.animationName === 'chapterTouchBeacon'
      );
    })()`);
    if (!tipVisibleBefore) fail('Expected mobile .message-meta::before animated circular touch beacon to be visible before first Chapter Focus Mode open');
    await alice.click('#messages-list .message-row .message-text');
    await alice.sleep(80);
    const textOpenedFocus = await alice.evalJs(`Boolean(document.querySelector('#thread-view.is-chapter-focus'))`);
    if (textOpenedFocus) fail('Expected tapping inside .message-text NOT to open mobile Chapter Focus Mode');
    await alice.click('#messages-list .message-row .message-meta');
    await alice.waitFor(
      `Boolean(document.querySelector('#thread-view.is-chapter-focus') && document.getElementById('chapter-focus-back-btn') && document.getElementById('chapter-focus-study-btn'))`,
      4000,
      'Mobile Chapter Focus Mode opened on .message-meta tap'
    );
    const tipDismissedOnOpen = await alice.evalJs(`(() => {
      const list = document.getElementById('messages-list');
      return Boolean(list && !list.classList.contains('show-chapter-hint') && localStorage.getItem('threads_chapter_focus_tip_dismissed_v1') === '1');
    })()`);
    if (!tipDismissedOnOpen) fail('Expected Focus Mode cue to auto-dismiss and persist dismissal on entering Chapter Focus Mode');
    const focusFullCheck = await alice.evalJs(`(() => {
      const hdr = document.querySelector('#thread-view > .chat-header');
      const pane = document.getElementById('split-editor-pane');
      const paneRect = pane.getBoundingClientRect();
      const article = pane.querySelector('article.docs-page-card');
      const nestedText = article ? article.querySelector('.message-text') : null;
      const inlineBar = article ? article.querySelector('.docs-inline-bar') : null;
      const outlineRail = pane.querySelector('.doc-outline-rail');
      const borderRightW = article ? getComputedStyle(article).borderRightWidth : 'missing';
      const articleDisplay = article ? getComputedStyle(article).display : 'missing';
      return {
        ok:
          hdr &&
          getComputedStyle(hdr).display === 'none' &&
          paneRect.width >= 385 &&
          paneRect.height >= 835 &&
          Boolean(article && article.classList.contains('message-text')) &&
          !nestedText &&
          !inlineBar &&
          !outlineRail &&
          borderRightW === '0px' &&
          articleDisplay === 'block',
        hdrDisplay: hdr ? getComputedStyle(hdr).display : 'missing',
        paneWidth: Math.round(paneRect.width),
        paneHeight: Math.round(paneRect.height),
        articleClass: article ? article.className : 'missing',
        hasNestedText: Boolean(nestedText),
        hasInlineBar: Boolean(inlineBar),
        hasOutlineRail: Boolean(outlineRail),
        borderRightW,
        articleDisplay,
      };
    })()`);
    if (!focusFullCheck.ok) fail(`Mobile Chapter Focus Mode full-screen check failed: ${JSON.stringify(focusFullCheck)}`);

    await alice.click('#chapter-focus-study-btn');
    await alice.waitFor(
      `!document.getElementById('study-sheet-modal').hidden && document.getElementById('chapter-focus-study-btn').getAttribute('aria-pressed') === 'true'`,
      4000,
      'Opened Study Thread from Chapter Focus Mode'
    );
    await alice.sleep(80);
    const focusSplitCheck = await alice.evalJs(`(() => {
      const paneRect = document.getElementById('split-editor-pane').getBoundingClientRect();
      const modalRect = document.querySelector('#study-sheet-modal .study-sheet-modal').getBoundingClientRect();
      return {
        ok: paneRect.bottom <= modalRect.top + 2 && paneRect.height >= 300 && modalRect.height >= 300,
        paneBottom: Math.round(paneRect.bottom),
        paneHeight: Math.round(paneRect.height),
        modalTop: Math.round(modalRect.top),
        modalHeight: Math.round(modalRect.height),
      };
    })()`);
    if (!focusSplitCheck.ok) fail(`Chapter Focus Mode + Study Thread 50/50 split failed: ${JSON.stringify(focusSplitCheck)}`);

    await alice.click('#study-sheet-tabs .study-sheet-tab[data-tab-id="highlights"]');
    await alice.waitFor(`!document.getElementById('study-sheet-highlights').hidden`, 3000, 'Highlights tab open in Chapter Focus split');

    const focusSelPrep = await alice.evalJs(`(() => {
      const excluded = 'script, style, code, pre, button, input, textarea, select, math, .md-code-cell, .md-embed-card, .md-miniapp-card, .md-link-card, mark.study-hl';
      const root = document.querySelector('#split-editor-pane .message-text');
      if (!root) return { ok: false, reason: 'missing #split-editor-pane .message-text' };
      const candidates = Array.from(root.querySelectorAll('p, li, h1, h2, h3, strong, em, span'));
      for (const cand of candidates) {
        if (cand.closest(excluded) || cand.querySelector(excluded)) continue;
        const txt = (cand.textContent || '').trim();
        if (txt.length >= 4 && txt.length <= 120) {
          cand.scrollIntoView({ block: 'center' });
          const range = document.createRange();
          range.selectNodeContents(cand);
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
          document.dispatchEvent(new Event('selectionchange'));
          return { ok: true, text: txt };
        }
      }
      return { ok: false, reason: 'no eligible element in focused chapter' };
    })()`);
    if (!focusSelPrep.ok) fail(`Chapter Focus selection setup failed: ${JSON.stringify(focusSelPrep)}`);
    await alice.waitFor(`!document.getElementById('study-hl-bar').hidden`, 4000, 'Highlight bar visible inside Chapter Focus Mode');
    const focusBarCheck = await alice.evalJs(`(() => {
      const barRect = document.getElementById('study-hl-bar').getBoundingClientRect();
      const modalRect = document.querySelector('#study-sheet-modal .study-sheet-modal').getBoundingClientRect();
      return { ok: barRect.bottom <= modalRect.top + 1 && barRect.top >= 0, barBottom: Math.round(barRect.bottom), modalTop: Math.round(modalRect.top) };
    })()`);
    if (!focusBarCheck.ok) fail(`Chapter Focus highlight bar overlapped Study Thread: ${JSON.stringify(focusBarCheck)}`);

    const beforeFocusYellow = await alice.evalJs(`document.querySelectorAll('#split-editor-pane mark.study-hl.is-yellow').length`);
    await alice.click('#study-hl-bar .study-hl-color-btn[data-color="yellow"]');
    await alice.waitFor(
      `(() => {
        const marks = Array.from(document.querySelectorAll('#split-editor-pane mark.study-hl.is-yellow'));
        const cards = Array.from(document.querySelectorAll('#study-sheet-highlights .study-hl-card.is-yellow'));
        return marks.length === ${beforeFocusYellow + 1} && cards.some((c) => c.textContent.includes(${JSON.stringify(focusSelPrep.text)}));
      })()`,
      4000,
      'Chapter Focus highlight applied and synced live to bottom Highlights tab'
    );
    // Clean up test highlight
    await alice.evalJs(`(() => {
      const cards = Array.from(document.querySelectorAll('#study-sheet-highlights .study-hl-card.is-yellow'));
      const target = cards.find((c) => c.textContent.includes(${JSON.stringify(focusSelPrep.text)}));
      target?.querySelector('.study-hl-del-btn')?.click();
    })()`);
    await alice.waitFor(
      `document.querySelectorAll('#split-editor-pane mark.study-hl.is-yellow').length === ${beforeFocusYellow}`,
      3000,
      'Cleaned up Chapter Focus test highlight'
    );

    await alice.click('#chapter-focus-study-btn');
    await alice.waitFor(`document.getElementById('study-sheet-modal').hidden`, 3000, 'Closed Study Thread from Chapter Focus Mode');

    // Persist chapter scroll & reopen exact position on cold refresh/tab boot
    const scrollPersistInfo = await alice.evalJs(`(() => {
      const pane = document.getElementById('split-editor-pane');
      if (!pane) return { ok: false, reason: 'missing pane' };
      const maxScroll = Math.max(0, pane.scrollHeight - pane.clientHeight);
      if (maxScroll < 80) return { ok: true, skipped: true, maxScroll };
      const target = Math.min(220, Math.round(maxScroll * 0.6));
      pane.scrollTop = target;
      pane.dispatchEvent(new Event('scroll'));
      window.dispatchEvent(new Event('pagehide'));
      const saved = JSON.parse(localStorage.getItem('threads_reading_pos_v1') || 'null');
      return {
        ok: Boolean(saved && saved.activeChapter && saved.activeChapter.mobileFocus === true),
        skipped: false,
        target,
        actual: Math.round(pane.scrollTop),
        url: window.location.href,
        saved,
      };
    })()`);
    if (!scrollPersistInfo.ok) fail(`Failed to persist mobile chapter scroll: ${JSON.stringify(scrollPersistInfo)}`);
    if (!scrollPersistInfo.skipped) {
      const reloadTab = await alice.openTab(scrollPersistInfo.url);
      try {
        await reloadTab.setViewport(390, 844);
        await reloadTab.waitFor(
          `Boolean(document.querySelector('#thread-view.is-chapter-focus')) && Math.abs((document.getElementById('split-editor-pane')?.scrollTop || 0) - ${scrollPersistInfo.actual}) <= 24`,
          8000,
          'Cold refresh restored Mobile Chapter Focus Mode and scroll position'
        );
      } finally {
        await reloadTab.closeTab();
      }
      // Bare "/" cold relaunch (no #/thread/<id> hash) also lands back in Chapter Focus Mode & restores hash + scroll
      const bareUrl = scrollPersistInfo.url.split('#')[0];
      const bareTab = await alice.openTab(bareUrl);
      try {
        await bareTab.setViewport(390, 844);
        await bareTab.waitFor(
          `document.getElementById('app')?.getAttribute('data-view') === 'chat' && Boolean(document.querySelector('#thread-view.is-chapter-focus')) && location.hash.startsWith('#/thread/') && Math.abs((document.getElementById('split-editor-pane')?.scrollTop || 0) - ${scrollPersistInfo.actual}) <= 24`,
          8000,
          'Bare "/" refresh restored Mobile Chapter Focus Mode, URL hash, and scroll position'
        );
      } finally {
        await bareTab.closeTab();
      }
    }

    // Step to next chapter when multiple chapters exist
    const hasNextStep = await alice.evalJs(`(() => {
      const btn = document.getElementById('chapter-focus-next-btn');
      return Boolean(btn && !btn.disabled);
    })()`);
    if (hasNextStep) {
      const prevCounter = await alice.evalJs(`document.querySelector('.chapter-focus-counter')?.textContent || ''`);
      await alice.click('#chapter-focus-next-btn');
      await alice.waitFor(
        `(document.querySelector('.chapter-focus-counter')?.textContent || '') !== ${JSON.stringify(prevCounter)}`,
        3000,
        'Stepped to next chapter in Chapter Focus Mode'
      );
    }

    await alice.click('#chapter-focus-back-btn');
    await alice.waitFor(
      `!document.querySelector('#thread-view.is-chapter-focus') && document.getElementById('split-editor-pane').hidden`,
      3000,
      'Exited mobile Chapter Focus Mode back to chapter list'
    );
    const focusRestoreCheck = await alice.evalJs(`(() => {
      const hdr = document.querySelector('#thread-view > .chat-header');
      const list = document.getElementById('messages-list');
      const meta = document.querySelector('#messages-list .message-row .message-bubble > .message-meta');
      const beforeContent = meta ? getComputedStyle(meta, '::before').content : 'none';
      return Boolean(
        hdr &&
        getComputedStyle(hdr).display !== 'none' &&
        list &&
        list.getBoundingClientRect().height > 0 &&
        !list.classList.contains('show-chapter-hint') &&
        beforeContent === 'none'
      );
    })()`);
    if (!focusRestoreCheck) fail('Exiting mobile Chapter Focus Mode did not restore thread header, chapter list, or keep Focus Mode cue hidden');
  } finally {
    await alice.evalJs(`if (document.querySelector('#thread-view.is-chapter-focus')) document.getElementById('chapter-focus-back-btn')?.click();`);
    await alice.setViewport(1280, 800);
  }

  // Desktop (1280x860) remembers non-default chapter AND scroll position across page reload
  {
    const deskUrl = await alice.evalJs(`window.location.href`);
    const deskTab = await alice.openTab(deskUrl);
    try {
      await deskTab.setViewport(1280, 860);
      await deskTab.waitFor(
        `document.querySelectorAll('#messages-list .message-row[data-message-id]').length >= 1 && !document.getElementById('split-editor-pane').hidden`,
        8000,
        'Desktop split editor loaded for chapter reload check'
      );
      const deskPick = await deskTab.evalJs(`(() => {
        const rows = Array.from(document.querySelectorAll('#messages-list .message-row[data-message-id]'));
        if (rows.length < 2) return { ok: true, skipped: true, count: rows.length };
        const currentId = document.querySelector('#split-editor-pane .docs-page-card')?.dataset.messageId || '';
        const candidates = rows.filter((r) => r.dataset.messageId && r.dataset.messageId !== currentId);
        const chosen = candidates[0] || rows[0];
        const chosenId = chosen.dataset.messageId;
        const bubble = chosen.querySelector('.message-bubble') || chosen;
        bubble.click();
        return { ok: true, skipped: false, chosenId, currentId };
      })()`);
      if (!deskPick.skipped) {
        await deskTab.waitFor(
          `document.querySelector('#split-editor-pane .docs-page-card')?.dataset.messageId === ${JSON.stringify(deskPick.chosenId)}`,
          4000,
          'Desktop selected non-default chapter in split pane'
        );
        const deskScrollInfo = await deskTab.evalJs(`(() => {
          const pane = document.getElementById('split-editor-pane');
          const maxScroll = Math.max(0, pane.scrollHeight - pane.clientHeight);
          let target = 0;
          if (maxScroll >= 60) {
            target = Math.min(220, Math.round(maxScroll * 0.6));
            pane.scrollTop = target;
            pane.dispatchEvent(new Event('scroll'));
          }
          window.dispatchEvent(new Event('pagehide'));
          const saved = JSON.parse(localStorage.getItem('threads_reading_pos_v1') || 'null');
          return {
            target,
            actual: Math.round(pane.scrollTop),
            maxScroll,
            savedChapter: saved?.activeChapter?.msgId || null,
            lastByThread: saved?.lastChapterByThread || {},
          };
        })()`);
        if (deskScrollInfo.savedChapter !== deskPick.chosenId) {
          fail(`Desktop activeChapter was not saved: ${JSON.stringify({ expected: deskPick.chosenId, ...deskScrollInfo })}`);
        }
        await deskTab.evalJs(`location.reload()`);
        await deskTab.waitFor(
          `document.querySelector('#split-editor-pane .docs-page-card')?.dataset.messageId === ${JSON.stringify(deskPick.chosenId)}` +
          (deskScrollInfo.maxScroll >= 60
            ? ` && Math.abs((document.getElementById('split-editor-pane')?.scrollTop || 0) - ${deskScrollInfo.actual}) <= 24`
            : ''),
          8000,
          'Desktop reload restored selected non-default chapter and scroll position'
        );
      }
    } finally {
      await deskTab.closeTab();
    }
  }

  // Footnote jump/return + Find in Chapter / Across All Chapters (Desktop & Mobile Chapter Focus Mode)
  {
    const baseUrl = (await alice.evalJs(`window.location.href`)).split('#')[0];
    const findTab = await alice.openTab(baseUrl);
    try {
      await findTab.setViewport(1280, 860);
      await findTab.waitFor(
        `document.querySelectorAll('#thread-list .thread-item').length >= 1 && Boolean(document.getElementById('new-thread-btn'))`,
        8000,
        'findTab loaded'
      );
      await findTab.click('#new-thread-btn');
      await findTab.waitFor(
        `!document.getElementById('thread-view').hidden && location.hash.startsWith('#/thread/')`,
        8000,
        'Created fresh thread for Footnote & Find checks'
      );
      const sendChapter = async (text) => {
        const before = await findTab.evalJs(`document.querySelectorAll('#messages-list .message-row[data-message-id]').length`);
        await findTab.fill('#message-input', text);
        await findTab.waitFor(`!document.getElementById('send-btn').disabled`, 4000, 'send enabled for chapter');
        await findTab.click('#send-btn');
        await findTab.waitFor(
          `document.querySelectorAll('#messages-list .message-row[data-message-id]').length === ${before + 1}`,
          5000,
          'Sent chapter for Footnote & Find test'
        );
      };
      await sendChapter(
        '# Chapter 1\n' +
        'Intro with QUANTUMFIND one and QUANTUMFIND two.[^1]\n' +
        'Substring trap: PREQUANTUMFINDPOST and unrevealed {{QUANTUMFIND}} blank.\n\n' +
        ':::solution Hidden Check\nInside closed details QUANTUMFIND hidden.\n:::\n\n' +
        'Spacer line.\n\n'.repeat(18) +
        '[^1]: First chapter footnote explanation.'
      );
      await sendChapter('# Chapter 2\nSecond chapter has QUANTUMFIND three only here.\n\nMore reading text.');

      const ids = await findTab.evalJs(`Array.from(document.querySelectorAll('#messages-list .message-row[data-message-id]')).map(r => r.dataset.messageId)`);
      if (ids.length < 2) fail(`Expected 2 chapters for Find test, got ${ids.length}`);
      const ch1Id = ids[0];
      const ch2Id = ids[1];

      // Click Chapter 1 to view it in desktop split pane
      await findTab.evalJs(`document.querySelector('#messages-list .message-row[data-message-id="${ch1Id}"] .message-bubble')?.click()`);
      await findTab.waitFor(
        `document.querySelector('#split-editor-pane .docs-page-card')?.dataset.messageId === ${JSON.stringify(ch1Id)} && Boolean(document.querySelector('#split-editor-pane .md-fn-ref a'))`,
        5000,
        'Loaded Chapter 1 with footnote in desktop split pane'
      );

      // 1) Footnote click jumps within the same chapter & pulses .is-fn-target without touching location.hash
      const hashBeforeFn = await findTab.evalJs(`location.hash`);
      await findTab.click('#split-editor-pane .md-fn-ref a');
      const fnJumpOk = await findTab.evalJs(`(() => {
        const li = document.querySelector('#split-editor-pane .md-footnotes li[data-fn="1"]');
        return Boolean(li && li.classList.contains('is-fn-target') && location.hash === ${JSON.stringify(hashBeforeFn)});
      })()`);
      if (!fnJumpOk) fail('Clicking [^1] did not jump/pulse footnote within the same chapter or mutated location.hash');

      // Clicking ↩ jumps back to the reference without mutating location.hash
      await findTab.click('#split-editor-pane .md-fn-back');
      const fnBackOk = await findTab.evalJs(`(() => {
        const ref = document.querySelector('#split-editor-pane .md-fn-ref[data-fn-ref="1"]');
        return Boolean(ref && ref.classList.contains('is-fn-target') && location.hash === ${JSON.stringify(hashBeforeFn)});
      })()`);
      if (!fnBackOk) fail('Clicking ↩ did not jump/pulse back to [^1] reference or mutated location.hash');

      // 2) Desktop Find: header icon hidden on desktop; .docs-inline-bar #docs-find-btn opens Chapter | All bar
      const headerFindHidden = await findTab.evalJs(`getComputedStyle(document.getElementById('thread-find-btn')).display === 'none'`);
      if (!headerFindHidden) fail('Expected #thread-find-btn to be hidden on desktop');
      await findTab.click('#docs-find-btn');
      await findTab.waitFor(`!document.getElementById('thread-find-bar').hidden`, 3000, 'Opened desktop Find bar');
      await findTab.evalJs(`(() => {
        const inp = document.getElementById('thread-find-input');
        inp.value = ' QUANTUMFIND ';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      await findTab.waitFor(
        `(() => {
          const marks = Array.from(document.querySelectorAll('#split-editor-pane mark.find-match'));
          return marks.length === 2 && marks.every((m) => m.getClientRects().length > 0) && (document.getElementById('thread-find-count')?.textContent || '').includes('1 / 2');
        })()`,
        4000,
        'Chapter mode preserved spaces and skipped closed details/cloze matches'
      );
      await findTab.click('#thread-find-next');
      const stepOk = await findTab.evalJs(`(document.getElementById('thread-find-count')?.textContent || '').includes('2 / 2')`);
      if (!stepOk) fail('Find Next did not advance from 1 / 2 to 2 / 2');

      // Switch to All mode -> shows Ch 1 (2) and Ch 2 (1) pills & jumps to Chapter 2 on click
      await findTab.click('#thread-find-scope-all');
      await findTab.waitFor(
        `!document.getElementById('thread-find-chapters').hidden && document.querySelectorAll('#thread-find-chapters .thread-find-ch-pill').length === 2`,
        4000,
        'All mode showed chapter-hit pills for Ch 1 and Ch 2'
      );
      await findTab.click(`#thread-find-chapters .thread-find-ch-pill[data-message-id="${ch2Id}"]`);
      await findTab.waitFor(
        `document.querySelector('#split-editor-pane .docs-page-card')?.dataset.messageId === ${JSON.stringify(ch2Id)} && document.querySelectorAll('#split-editor-pane mark.find-match').length === 1`,
        4000,
        'Clicking Ch 2 pill switched chapter and highlighted its match'
      );

      // Closing Find unwraps all marks cleanly
      await findTab.click('#thread-find-close');
      await findTab.waitFor(
        `document.getElementById('thread-find-bar').hidden && document.querySelectorAll('mark.find-match').length === 0`,
        3000,
        'Closing Find hid bar and unwrapped all highlights'
      );

      // Thread menu "Search" opens Find bar directly in "All" mode (across all nodes)
      await findTab.click('#thread-menu-btn');
      await findTab.waitFor(`Boolean(document.querySelector('#thread-menu:popover-open #search-thread-btn'))`, 3000, 'Opened thread menu with Search item');
      await findTab.click('#search-thread-btn');
      await findTab.waitFor(
        `!document.getElementById('thread-find-bar').hidden && document.getElementById('thread-find-scope-all').getAttribute('aria-pressed') === 'true'`,
        3000,
        'Thread menu Search opened Find bar in All mode'
      );
      await findTab.click('#thread-find-close');
      await findTab.waitFor(`document.getElementById('thread-find-bar').hidden`, 3000, 'Closed Find bar opened from thread menu');

      // 3) Mobile Chapter Focus Mode Find button keeps Find bar visible & highlights matches
      await findTab.setViewport(390, 844);
      await findTab.evalJs(`document.querySelector('#messages-list .message-row[data-message-id="${ch1Id}"] .message-meta')?.click()`);
      await findTab.waitFor(
        `Boolean(document.querySelector('#thread-view.is-chapter-focus') && document.getElementById('chapter-focus-find-btn'))`,
        4000,
        'Opened mobile Chapter Focus Mode with Find button'
      );
      await findTab.click('#chapter-focus-find-btn');
      await findTab.waitFor(
        `!document.getElementById('thread-find-bar').hidden && getComputedStyle(document.getElementById('thread-find-bar')).display !== 'none'`,
        3000,
        'Mobile Chapter Focus Find bar remained visible'
      );
      await findTab.evalJs(`(() => {
        const inp = document.getElementById('thread-find-input');
        inp.value = 'QUANTUMFIND';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      await findTab.waitFor(
        `document.querySelectorAll('#split-editor-pane mark.find-match').length === 2`,
        4000,
        'Mobile Chapter Focus Find highlighted matches inside Chapter 1'
      );
      await findTab.click('#thread-find-close');
      await findTab.waitFor(`document.getElementById('thread-find-bar').hidden && document.querySelectorAll('mark.find-match').length === 0`, 3000, 'Closed mobile Find cleanly');
      await findTab.click('#chapter-focus-back-btn');
    } finally {
      await findTab.closeTab();
    }
  }

  // Moving the sole thread out of a custom cluster with an empty Study Thread auto-deletes that cluster
  const autoPruneCheck = await alice.evalJs(`(async () => {
    const ctrl = window.ThreadsWorkspaceController;
    const tempWs = await ctrl.createWorkspace({ name: 'Temp Empty', kind: 'custom', icon: '📦' });
    const anyThread = document.querySelector('#thread-list .thread-item');
    const tid = anyThread ? anyThread.dataset.threadId : '';
    if (!tempWs || !tid) return { ok: false, reason: 'missing temp cluster or thread' };
    const origWsId = anyThread.closest('.thread-cluster')?.dataset.clusterId || 'personal';
    await ctrl.moveThreadToWorkspace(tid, tempWs.id);
    const existed = Boolean(document.querySelector('#thread-list .thread-cluster[data-cluster-id="' + tempWs.id + '"]'));
    await ctrl.moveThreadToWorkspace(tid, origWsId);
    const gone = !document.querySelector('#thread-list .thread-cluster[data-cluster-id="' + tempWs.id + '"]');
    return { ok: existed && gone, existed, gone };
  })()`);
  if (!autoPruneCheck.ok) fail(`Empty custom cluster auto-delete check failed: ${JSON.stringify(autoPruneCheck)}`);

  // Multi-thread selection -> safe bulk Move to a New Cluster (no delete in bulk bar)
  const batchOrigins = await alice.evalJs(`(() => {
    const items = Array.from(document.querySelectorAll('#thread-list .thread-item'));
    if (items.length < 2) return null;
    const first = items[0];
    const second = items[1];
    return {
      id1: first.dataset.threadId,
      ws1: first.closest('.thread-cluster')?.dataset.clusterId || 'personal',
      id2: second.dataset.threadId,
      ws2: second.closest('.thread-cluster')?.dataset.clusterId || 'personal',
    };
  })()`);
  if (!batchOrigins) fail('Need at least 2 threads for multi-thread selection check');
  await alice.evalJs(`(() => {
    const el1 = document.querySelector('#thread-list .thread-item[data-thread-id="${batchOrigins.id1}"]');
    el1.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 60, clientY: 160 }));
  })()`);
  await alice.waitFor(`document.getElementById('thread-item-menu')?.matches(':popover-open')`, 3000, 'Opened thread context menu for multi-select');
  await alice.click('#thread-item-menu [data-ctx-action="select-threads"]');
  await alice.waitFor(
    `!document.getElementById('bulk-thread-bar').hidden && document.getElementById('bulk-thread-count').textContent.trim() === '1 selected' && !document.getElementById('bulk-thread-bar').textContent.toLowerCase().includes('delete') && !document.getElementById('pin-thread-btn') && !document.getElementById('thread-ctx-pin-btn') && !document.getElementById('bulk-pin-btn')`,
    3000,
    'Multi-select bar visible with 1 selected, no delete action, and no pinning UI'
  );
  await alice.click(`#thread-list .thread-item[data-thread-id="${batchOrigins.id2}"]`);
  await alice.waitFor(`document.getElementById('bulk-thread-count').textContent.trim() === '2 selected'`, 3000, 'Second thread added to multi-selection');
  await alice.click('#bulk-move-cluster-btn');
  await alice.waitFor(
    `document.getElementById('move-workspace-dialog').open && document.getElementById('move-workspace-desc').textContent.includes('2 selected threads')`,
    3000,
    'Move to Cluster dialog opened for 2 selected threads'
  );
  await alice.click('#move-ws-new-cluster-btn');
  await alice.waitFor(`document.getElementById('create-workspace-dialog').open`, 3000, 'New Cluster dialog opened from multi-move');
  await alice.fill('#ws-create-name', 'Batch Cluster');
  await alice.click('#ws-create-btn');
  await alice.waitFor(
    `(() => {
      const cl = Array.from(document.querySelectorAll('#thread-list details.thread-cluster')).find((d) => d.querySelector('summary')?.textContent.includes('Batch Cluster'));
      return Boolean(cl && document.getElementById('bulk-thread-bar').hidden && cl.querySelector('.thread-item[data-thread-id="${batchOrigins.id1}"]') && cl.querySelector('.thread-item[data-thread-id="${batchOrigins.id2}"]'));
    })()`,
    5000,
    'Both selected threads moved into newly created Batch Cluster and multi-select exited'
  );
  // Restore both threads to their original clusters & confirm Batch Cluster auto-deletes
  await alice.evalJs(`(async () => {
    const ctrl = window.ThreadsWorkspaceController;
    await ctrl.moveThreadToWorkspace('${batchOrigins.id1}', '${batchOrigins.ws1}');
    await ctrl.moveThreadToWorkspace('${batchOrigins.id2}', '${batchOrigins.ws2}');
  })()`);
  await alice.waitFor(
    `!Array.from(document.querySelectorAll('#thread-list details.thread-cluster summary')).some((s) => s.textContent.includes('Batch Cluster'))`,
    4000,
    'Batch Cluster auto-deleted after restoring both threads'
  );

  // Switch to Lab 1 (has # Lab 1 and ## Tasks) and verify Preview default + nested - ticks & popover reveal
  await alice.evalJs(`(() => {
    const rows = document.querySelectorAll('#messages-list .message-row');
    if (rows.length > 1) rows[1].querySelector('.message-bubble').click();
  })()`);
  await alice.waitFor(`Boolean(document.querySelector('#split-editor-pane .docs-page-card .message-text')) && Boolean(document.querySelector('#split-editor-pane .doc-outline-tick.is-depth-2'))`, 5000, 'Lab 1 opened in Preview default with nested subheading tick');
  const nestedTickCheck = await alice.evalJs(`(() => {
    const rail = document.querySelector('#split-editor-pane .doc-outline-rail');
    const ticks = rail.querySelector('.doc-outline-ticks');
    const t1 = rail.querySelector('.doc-outline-tick.is-depth-1');
    const t2 = rail.querySelector('.doc-outline-tick.is-depth-2');
    const pop = rail.querySelector('.doc-outline-popover');
    const t1Style = getComputedStyle(t1);
    const t2Style = getComputedStyle(t2);
    const w1 = parseFloat(t1Style.width);
    const w2 = parseFloat(t2Style.width);
    const ml1 = parseFloat(t1Style.marginLeft);
    const ml2 = parseFloat(t2Style.marginLeft);
    ticks.click();
    const isOpen = rail.classList.contains('is-open');
    const popBg = getComputedStyle(pop).backgroundColor;
    const isOpaqueBg = Boolean(popBg && popBg !== 'transparent' && popBg !== 'rgba(0, 0, 0, 0)');
    const itemWs = getComputedStyle(pop.querySelector('.doc-outline-item')).whiteSpace;
    const itemsText = pop.textContent || '';
    return {
      ok: w2 < w1 && ml2 > ml1 && isOpen && isOpaqueBg && itemWs === 'normal' && itemsText.includes('Lab 1') && itemsText.includes('Tasks'),
      w1, w2, ml1, ml2, isOpen, popBg, isOpaqueBg, itemWs, itemsText,
    };
  })()`);
  if (!nestedTickCheck.ok) {
    fail(`Nested outline tick check failed: ${JSON.stringify(nestedTickCheck)}`);
  }
  await alice.waitFor(`getComputedStyle(document.querySelector('#split-editor-pane .doc-outline-popover')).visibility === 'visible'`, 2000, 'outline popover visible after click');
  await alice.evalJs(`document.querySelector('#split-editor-pane .doc-outline-ticks').click()`);

  // Agent-First Dual-Native Kit: window.ThreadsAgent v2.0 + Build / Import with AI modal
  const agentCheck = await alice.evalJs(`(async () => {
    if (!window.ThreadsAgent) return { ok: false, reason: 'ThreadsAgent missing' };
    if (window.ThreadsAgent.deleteThread !== undefined || window.ThreadsAgent.eraseAll !== undefined) {
      return { ok: false, reason: 'Destructive methods must not be exposed unguarded' };
    }
    const desc = window.ThreadsAgent.describe();
    const caps = window.ThreadsAgent.getCapabilities();
    const schema = window.ThreadsAgent.getSchema('ML 101');
    // 1) Backwards-compatible threads-course-v1 importCourse / exportCourse
    const res = await window.ThreadsAgent.importCourse({
      format: 'threads-course-v1',
      title: 'AI ML 101',
      instructor: 'Grok Teacher',
      announcements: ['# Welcome AI ML 101'],
      lectures: [
        { title: 'Lecture 1 — Linear', markdown: '# Lecture 1 — Linear\\n\\nLoss: {{MSE}}', lab: { title: 'Lab 1 — MSE', markdown: '# Lab 1 — MSE\\n\\n- [ ] Code MSE' } },
        { title: 'Lecture 2 — Logistic', markdown: '# Lecture 2 — Logistic', lab: { title: 'Lab 2 — Sigmoid', markdown: '# Lab 2 — Sigmoid\\n\\n- [ ] Plot' } },
      ],
      notebook: {
        cheatsheet: '# AI ML Cheatsheet\\n\\n- {{Gradient descent}}',
        tabs: [{ title: 'Glossary', content: '# Terms\\n\\n- **Loss**: Error measure.' }],
      },
    });
    const exp = res && res.ok ? window.ThreadsAgent.exportCourse(res.threads.lectures) : null;
    // 2) Composable primitives (createThread -> updateThread -> addNode -> editNode -> getThread -> notebook)
    const ct = await window.ThreadsAgent.createThread({ title: 'Agent Scratch', color: '#0891b2', verifiable: true, messages: ['# Draft 1'] });
    const ut = ct.ok ? await window.ThreadsAgent.updateThread(ct.threadId, { title: 'Agent Edited', avatar: '🤖', pinned: true, color: '#ec4899' }) : null;
    const added = ut && ut.ok ? await window.ThreadsAgent.addNode(ct.threadId, { kind: 'message', text: '# Node 2' }) : null;
    const edited = added && added.ok ? await window.ThreadsAgent.editNode(ct.threadId, added.messageId, '# Node 2 (Revised)') : null;
    const snap = ct.ok ? window.ThreadsAgent.getThread(ct.threadId) : null;
    const nbTab = ct.ok ? await window.ThreadsAgent.setNotebookTab(ct.threadId, { title: 'Formulas', content: '$E=mc^2$' }) : null;
    const nbLabels = ct.ok ? await window.ThreadsAgent.setHighlightLabels(ct.threadId, { yellow: 'Theorem', pink: 'Midterm' }) : null;
    const nb = ct.ok ? window.ThreadsAgent.getNotebook(ct.threadId) : null;
    // 3) Arbitrary 4-thread threads-workspace-v1 importWorkspace -> exportWorkspace -> undoLastImport
    const wsRes = await window.ThreadsAgent.importWorkspace({
      format: 'threads-workspace-v1',
      title: '4-Thread Physics Hub',
      threads: [
        { title: 'Syllabus', avatar: '📋', pinned: true, isBroadcast: true, messages: ['# Syllabus'] },
        { title: 'Mechanics', avatar: '⚙️', isBroadcast: true, messages: ['# Kinematics'] },
        { title: 'Optics', avatar: '🔦', isBroadcast: true, messages: ['# Lenses'] },
        { title: 'Lab Q&A', avatar: '💬', collabMode: 'append', messages: ['# Questions', { kind: 'poll', text: '[vote-options:A|B]\\nDemo?' }] },
      ],
    });
    const wsExp = wsRes && wsRes.ok ? window.ThreadsAgent.exportWorkspace(wsRes.threadIds) : null;
    const countBeforeUndo = window.ThreadsAgent.listThreads().length;
    const undoRes = wsRes && wsRes.ok ? await window.ThreadsAgent.undoLastImport() : null;
    const countAfterUndo = window.ThreadsAgent.listThreads().length;
    return {
      ok: Boolean(
        desc && desc.version === '2.0' && desc.workspaceSchemaUrl.includes('workspace-schema.json') &&
        caps && caps.version === '2.0' && caps.format === 'threads-workspace-v1' && caps.legacyFormat === 'threads-course-v1' &&
        schema && schema.prompt.includes('threads-workspace-v1') && schema.prompt.includes('llms.txt') &&
        res && res.ok && res.stats.lectureCount === 2 && res.stats.labCount === 2 &&
        exp && exp.title === 'AI ML 101' && exp.lectures.length === 4 && exp.notebook && exp.notebook.tabs.length === 1 &&
        ct && ct.ok && ut && ut.ok && ut.thread.title === 'Agent Edited' && ut.thread.avatar && ut.thread.avatar.value === '🤖' && ut.thread.pinned === true &&
        added && added.ok && edited && edited.ok && edited.revisionId &&
        snap && snap.messages.length === 2 && snap.messages[1].text.includes('Revised') &&
        nbTab && nbTab.ok && nbLabels && nbLabels.ok && nb && nb.tabs.some((t) => t.title === 'Formulas') && nb.colorLabels.yellow === 'Theorem' && nb.colorLabels.pink === 'Midterm' &&
        wsRes && wsRes.ok && wsRes.stats.threadCount === 4 &&
        wsExp && wsExp.format === 'threads-workspace-v1' && wsExp.threads.length === 4 &&
        undoRes && undoRes.ok && undoRes.removedCount === 4 && countAfterUndo === countBeforeUndo - 4
      ),
      caps, res, ct, ut, added, edited, snap, nb, wsRes, undoRes, countBeforeUndo, countAfterUndo,
    };
  })()`);
  if (!agentCheck.ok) fail(`ThreadsAgent dual-native kit check failed: ${JSON.stringify(agentCheck)}`);
  await alice.evalJs(`(() => {
    const row = Array.from(document.querySelectorAll('.thread-item')).find((el) => el.textContent.includes('AI ML 101 — Lectures & Labs'));
    if (row) row.click();
  })()`);
  await alice.waitFor(
    `document.getElementById('chat-title').textContent.includes('AI ML 101') && document.querySelectorAll('#messages-list .message-row').length === 4`,
    5000,
    'ThreadsAgent.importCourse created & selected 4-node Lectures & Labs thread'
  );
  // Open AI Prompts modal and jump to Import Workspace modal from Workspace section
  await alice.click('#data-menu-btn');
  await alice.waitFor(`document.getElementById('data-menu').matches(':popover-open')`, 3000, 'More menu opened for AI Prompts');
  await alice.click('#ai-course-btn');
  await alice.waitFor(`document.getElementById('ai-course-modal').open`, 3000, 'AI Prompts modal opened');
  await alice.click('#ai-course-close-btn');
  await alice.waitFor(`!document.getElementById('ai-course-modal').open`, 3000, 'AI Prompts modal closed');

  const hasManageWsInMore = await alice.evalJs(`Boolean(document.getElementById('manage-workspace-btn'))`);
  if (hasManageWsInMore) fail('Expected Manage Workspace button to be removed from More menu');
  await alice.click('#data-menu-btn');
  await alice.waitFor(`document.getElementById('data-menu').matches(':popover-open')`, 3000, 'More menu opened for Import / Export Pack');
  await alice.click('#manage-packs-btn');
  await alice.waitFor(
    `document.getElementById('manage-workspace-modal').open && !document.getElementById('manage-ws-panel-import').hidden && document.getElementById('manage-ws-modal-title')?.textContent?.includes('Import / Export Pack')`,
    3000,
    'Import / Export Pack modal opened directly on Import tab'
  );
  await alice.fill('#ai-course-json-input', JSON.stringify({ title: 'Physics 101', lectures: [{ title: 'L1', markdown: 'F=ma', lab: { title: 'Lab 1', markdown: 'Measure g' } }] }));
  await alice.waitFor(`document.getElementById('ai-course-status').textContent.includes('1 lectures') && document.getElementById('ai-course-status').textContent.includes('1 labs')`, 3000, 'Import modal live JSON validator showed legacy course counts');
  await alice.fill('#ai-course-json-input', JSON.stringify({ format: 'threads-workspace-v1', title: 'Custom 2', threads: [{ title: 'A', messages: ['# 1'] }, { title: 'B', messages: ['# 2', '# 3'] }] }));
  await alice.waitFor(`document.getElementById('ai-course-status').textContent.includes('2 threads') && document.getElementById('ai-course-status').textContent.includes('3 nodes')`, 3000, 'Import modal live JSON validator showed workspace counts');
  await alice.click('[data-ws-tab="export"]');
  await alice.waitFor(
    `!document.getElementById('manage-ws-panel-export').hidden && document.getElementById('manage-ws-panel-import').hidden && document.querySelectorAll('#export-ws-list input[type="checkbox"]').length > 0`,
    3000,
    'Manage Workspace Export tab rendered thread checklist'
  );
  await alice.click('#manage-ws-close-btn');
  await alice.waitFor(`!document.getElementById('manage-workspace-modal').open`, 3000, 'Manage Workspace modal closed');

  // Share Workspace Link / QR (Alice Teacher -> Bob Student 1-scan join)
  const shareWsPrep = await alice.evalJs(`(async () => {
    const imp = await window.ThreadsAgent.importWorkspace({
      format: 'threads-workspace-v1',
      title: 'ML 101 Live',
      threads: [
        { title: 'ML101 Announcements', avatar: '📢', pinned: true, isBroadcast: true, messages: ['# Welcome to ML 101 Live'] },
        {
          title: 'ML101 Week 1',
          avatar: '📚',
          isBroadcast: true,
          messages: ['# Lecture 1 — Linear'],
          notebook: {
            cheatsheet: '# Week 1 Formulas\\n\\nMSE = {{loss}}',
            tabs: [{ title: 'Recap', content: '# Recap\\n\\nGradient descent' }],
            colorLabels: { yellow: 'Theorem', pink: 'Final Exam' },
          },
        },
        {
          title: 'ML101 Q&A',
          avatar: '💬',
          collabMode: 'append',
          messages: ['# Q&A', { kind: 'poll', text: '[vote-options:Good|Fast]\\nPace?' }],
        },
      ],
    });
    return imp;
  })()`);
  if (!shareWsPrep || !shareWsPrep.ok || shareWsPrep.threadIds.length !== 3) {
    fail(`Failed to prepare workspace for Share Link / QR test: ${JSON.stringify(shareWsPrep)}`);
  }
  await alice.click('#data-menu-btn');
  await alice.waitFor(`document.getElementById('data-menu').matches(':popover-open')`, 3000, 'More menu opened for Pack Share tab');
  await alice.click('#manage-packs-btn');
  await alice.waitFor(`document.getElementById('manage-workspace-modal').open`, 3000, 'Import / Export Pack modal opened');
  await alice.click('[data-ws-tab="share"]');
  await alice.waitFor(
    `!document.getElementById('manage-ws-panel-share').hidden && document.querySelectorAll('#share-ws-list input[type="checkbox"]:checked').length === 3`,
    4000,
    'Share tab opened with 3 imported threads pre-checked'
  );
  await alice.click('#manage-ws-close-btn');
  await alice.waitFor(`!document.getElementById('manage-workspace-modal').open`, 3000, 'Import / Export Pack modal closed');

  const shareRes = await alice.evalJs(`window.ThreadsAgent.shareWorkspace(${JSON.stringify(shareWsPrep.threadIds)}, { title: 'ML 101 Live', openQr: true })`);
  if (!shareRes || !shareRes.ok || !shareRes.url || !shareRes.url.includes('#workspace=') || shareRes.threadCount !== 3) {
    fail(`Share Workspace publish failed: ${JSON.stringify(shareRes)}`);
  }
  await alice.waitFor(
    `window.ThreadsQrCard && window.ThreadsQrCard.isOpen() && document.getElementById('qr-card-canvas').width > 0`,
    4000,
    'Branded Workspace QR card rendered cleanly'
  );
  await alice.evalJs(`window.ThreadsQrCard.close();`);

  // Private encrypted <details> Clusters in flat sidebar (no Workspace Switcher wall!)
  const hasSwitcher = await alice.evalJs(`Boolean(document.getElementById('workspace-switcher-btn'))`);
  if (hasSwitcher) fail('Expected #workspace-switcher-btn to be removed in Pass 1');
  const hasClusterLive = await alice.evalJs(`Array.from(document.querySelectorAll('#thread-list details.thread-cluster summary')).some((s) => s.textContent.includes('ML 101 Live'))`);
  if (!hasClusterLive) fail('Expected imported pack "ML 101 Live" to appear as a <details class="thread-cluster">');

  await alice.click('#data-menu-btn');
  await alice.waitFor(`document.getElementById('data-menu').matches(':popover-open')`, 3000, 'More menu opened for New Cluster');
  await alice.click('#new-cluster-btn');
  await alice.waitFor(
    `Boolean(document.getElementById('create-workspace-dialog')?.open)`,
    3000,
    'New Cluster dialog opened from More menu'
  );
  await alice.click('[data-ws-preset="school"]');
  await alice.fill('#ws-create-name', 'DTU School');
  await alice.click('#ws-create-btn');
  await alice.waitFor(
    `!document.getElementById('create-workspace-dialog')?.open && Array.from(document.querySelectorAll('#thread-list details.thread-cluster summary')).some((s) => s.textContent.includes('DTU School'))`,
    4000,
    'Created private DTU School cluster while keeping all threads visible'
  );
  // Collapse & verify <details> state persists in IndexedDB memory
  await alice.evalJs(`(() => {
    const det = Array.from(document.querySelectorAll('#thread-list details.thread-cluster')).find((d) => d.querySelector('summary')?.textContent.includes('DTU School'));
    if (!det) throw new Error('DTU School cluster details missing');
    det.querySelector('summary').click();
  })()`);
  await alice.waitFor(
    `(() => {
      const det = Array.from(document.querySelectorAll('#thread-list details.thread-cluster')).find((d) => d.querySelector('summary')?.textContent.includes('DTU School'));
      return Boolean(det && !det.open);
    })()`,
    3000,
    'DTU School <details> cluster collapsed'
  );

  // Verify pure cluster model: every thread inside a cluster; dragging out spins off a new cluster
  const dndCheck = await alice.evalJs(`(() => {
    const personal = document.querySelector('#thread-list details.thread-cluster[data-cluster-id="personal"]');
    const firstBtn = personal ? personal.querySelector('.thread-item') : null;
    const orphanCount = Array.from(document.querySelectorAll('#thread-list .thread-item')).filter((b) => !b.closest('details.thread-cluster')).length;
    if (!personal || !firstBtn || orphanCount !== 0) {
      return { ok: false, reason: 'missing personal cluster, thread, or found orphan threads: ' + orphanCount };
    }
    const tid = firstBtn.dataset.threadId;
    window.__origPromptCl = window.prompt;
    window.prompt = () => 'Spun Off';
    const dt = new DataTransfer();
    firstBtn.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    const dropzone = document.getElementById('thread-new-cluster-dropzone');
    if (!dropzone) return { ok: false, reason: 'missing new-cluster dropzone' };
    dropzone.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    dropzone.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    return { ok: true, tid };
  })()`);
  if (!dndCheck || !dndCheck.ok) fail(`Drag-and-drop spin-off cluster failed to dispatch: ${JSON.stringify(dndCheck)}`);
  await alice.waitFor(
    `(() => {
      const spun = Array.from(document.querySelectorAll('#thread-list details.thread-cluster')).find((d) => d.querySelector('summary')?.textContent.includes('Spun Off'));
      return Boolean(spun && spun.querySelector('.thread-item[data-thread-id="${dndCheck.tid}"]'));
    })()`,
    4000,
    'Thread dragged out of Personal into newly created "Spun Off" cluster'
  );
  await alice.evalJs(`if (window.__origPromptCl) { window.prompt = window.__origPromptCl; delete window.__origPromptCl; }`);
  await alice.evalJs(`(() => {
    const btn = document.querySelector('#thread-list .thread-item[data-thread-id="${dndCheck.tid}"]');
    const dtu = Array.from(document.querySelectorAll('#thread-list details.thread-cluster')).find((d) => d.querySelector('summary')?.textContent.includes('DTU School'));
    if (!btn || !dtu) throw new Error('missing dragged thread or DTU School cluster');
    const dt = new DataTransfer();
    btn.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    dtu.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    dtu.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  })()`);
  await alice.waitFor(
    `(() => {
      const dtu = Array.from(document.querySelectorAll('#thread-list details.thread-cluster')).find((d) => d.querySelector('summary')?.textContent.includes('DTU School'));
      const btn = dtu ? dtu.querySelector('.thread-item[data-thread-id="${dndCheck.tid}"]') : null;
      return Boolean(btn && dtu.open);
    })()`,
    4000,
    'Thread dragged into DTU School cluster'
  );
  await alice.evalJs(`(() => {
    const btn = document.querySelector('#thread-list .thread-item[data-thread-id="${dndCheck.tid}"]');
    const personal = document.querySelector('#thread-list details.thread-cluster[data-cluster-id="personal"]');
    if (!btn || !personal) throw new Error('missing dragged thread or Personal cluster');
    const dt = new DataTransfer();
    btn.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    personal.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    personal.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  })()`);
  await alice.waitFor(
    `Boolean(document.querySelector('#thread-list details.thread-cluster[data-cluster-id="personal"] .thread-item[data-thread-id="${dndCheck.tid}"]')) && !Array.from(document.querySelectorAll('#thread-list details.thread-cluster summary')).some((s) => s.textContent.includes('Spun Off') || s.textContent.includes('DTU School'))`,
    4000,
    'Thread dragged back into Personal cluster & emptied custom clusters auto-deleted'
  );

  // Verify 4 access filter pills exist (All, Private, Contacts, Groups, Public)
  const accessPills = await alice.evalJs(`Array.from(document.querySelectorAll('#sidebar-folder-tabs button')).map((b) => b.dataset.folder)`);
  if (JSON.stringify(accessPills) !== JSON.stringify(['all', 'private', 'contacts', 'groups', 'public'])) {
    fail(`Unexpected sidebar access filter pills: ${JSON.stringify(accessPills)}`);
  }

  const wsHash = `#workspace=${shareRes.url.split('#workspace=')[1]}`;
  await bob.evalJs(`window.location.hash = ${JSON.stringify(wsHash)}`);
  await bob.waitFor(
    `(() => {
      const list = window.ThreadsAgent.listThreads();
      return list.some((t) => t.title === 'ML101 Announcements') && list.some((t) => t.title === 'ML101 Week 1') && list.some((t) => t.title === 'ML101 Q&A');
    })()`,
    8000,
    'Bob joined all 3 workspace threads from a single #workspace= link'
  );
  const bobWsVerify = await bob.evalJs(`(() => {
    const list = window.ThreadsAgent.listThreads();
    const ann = list.find((t) => t.title === 'ML101 Announcements');
    const wk1 = list.find((t) => t.title === 'ML101 Week 1');
    const qa = list.find((t) => t.title === 'ML101 Q&A');
    const nb = wk1 ? window.ThreadsAgent.getNotebook(wk1.id) : null;
    const hasCluster = Array.from(document.querySelectorAll('#thread-list details.thread-cluster summary')).some((s) => s.textContent.includes('ML 101 Live'));
    return {
      ok: Boolean(
        hasCluster &&
        ann && ann.readOnly === true && ann.isBroadcast === true &&
        wk1 && wk1.readOnly === true && wk1.isBroadcast === true &&
        qa && qa.readOnly === false && qa.collabMode === 'append' &&
        nb && nb.cheatsheet.includes('MSE') && nb.tabs.some((t) => t.title === 'Recap') &&
        nb.colorLabels.yellow === 'Theorem' && nb.colorLabels.pink === 'Final Exam'
      ),
      hasCluster, ann, wk1, qa, nb,
    };
  })()`);
  if (!bobWsVerify.ok) fail(`Bob #workspace= join verification failed: ${JSON.stringify(bobWsVerify)}`);

  // AI /insert offline media parity: ThreadsAgent.addMedia + workspace media[] remap + undo cleanup
  const agentMediaCheck = await alice.evalJs(`(async () => {
    const svgReject = await window.ThreadsAgent.addMedia({ name: 'bad.svg', mime: 'image/svg+xml', base64: 'PHN2Zz4=' });
    const pngB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const vidB64 = btoa(String.fromCharCode(0, 0, 0, 24, 102, 116, 121, 112, 109, 112, 52, 50));
    const addedVid = await window.ThreadsAgent.addMedia({ name: 'short-demo.mp4', mime: 'video/mp4', base64: vidB64 });
    const target = await window.ThreadsAgent.createThread({ title: 'AI Media Host', type: 'local', messages: ['# Start'] });
    const vidNode = addedVid.ok ? await window.ThreadsAgent.addNode(target.threadId, '# Video Demo\\n\\n' + addedVid.markdown) : null;
    const wsImp = await window.ThreadsAgent.importWorkspace({
      format: 'threads-workspace-v1',
      title: 'Media Import Test',
      media: [{ id: 'clip1', name: 'dot.png', mime: 'image/png', base64: pngB64 }],
      threads: [{ title: 'Media Slide', type: 'local', messages: ['# Slide\\n\\n![dot.png](media:clip1)'] }],
    });
    const wsThread = wsImp.ok ? window.ThreadsAgent.getThread(wsImp.threadIds[0]) : null;
    const imgMatch = wsThread && wsThread.messages[0] ? wsThread.messages[0].text.match(/\\(media:([^\\s)]+)\\)/) : null;
    const remappedId = imgMatch ? imgMatch[1] : '';
    const blobBeforeUndo = remappedId ? Boolean(await window.ThreadsStorage.getMediaBlob(remappedId)) : false;
    const undoRes = wsImp.ok ? await window.ThreadsAgent.undoLastImport() : null;
    const blobAfterUndo = remappedId ? Boolean(await window.ThreadsStorage.getMediaBlob(remappedId)) : true;
    return {
      ok: Boolean(
        svgReject && svgReject.ok === false &&
        addedVid && addedVid.ok && addedVid.kind === 'video' && addedVid.markdown.includes('](media:') &&
        vidNode && vidNode.ok &&
        wsImp && wsImp.ok && wsImp.stats.mediaCount === 1 &&
        remappedId && remappedId !== 'clip1' && blobBeforeUndo &&
        undoRes && undoRes.ok && !blobAfterUndo
      ),
      svgReject, addedVid, vidNode, wsImp, remappedId, blobBeforeUndo, blobAfterUndo, undoRes,
    };
  })()`);
  if (!agentMediaCheck.ok) fail(`AI /insert media parity check failed: ${JSON.stringify(agentMediaCheck)}`);

  ok('18. Course Pack, Study Sidebar, Outline Rail, Dual-Native Agent API & Share Workspace Link/QR OK');

  // 19. Option C Normalized IndexedDB v2 + Multi-Tab BroadcastChannel Sync
  const idbCheck = await alice.evalJs(`(async () => {
    const stats = await window.ThreadsStorage.getStorageStats();
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('threads_local_db');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const stores = Array.from(db.objectStoreNames).sort();
    const tx = db.transaction(['threads', 'meta'], 'readonly');
    const threadIndexes = Array.from(tx.objectStore('threads').indexNames).sort();
    const legacyState = await new Promise((resolve) => {
      const r = tx.objectStore('meta').get('state');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve('err');
    });
    const cfg = await new Promise((resolve) => {
      const r = tx.objectStore('meta').get('config');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(null);
    });
    db.close();
    return { stats, stores, threadIndexes, legacyState, cfgSchema: cfg && cfg.schemaVersion };
  })()`);
  const expectedStores = ['drafts', 'media', 'meta', 'notebooks', 'threads', 'workspaces'];
  if (
    !idbCheck ||
    idbCheck.stats.dbVersion !== 2 ||
    idbCheck.stats.schemaVersion !== 3 ||
    JSON.stringify(idbCheck.stores) !== JSON.stringify(expectedStores) ||
    JSON.stringify(idbCheck.threadIndexes) !== JSON.stringify(['by_updated', 'by_workspace']) ||
    idbCheck.legacyState !== undefined ||
    idbCheck.cfgSchema !== 3 ||
    idbCheck.stats.workspaces < 2 ||
    idbCheck.stats.threads < 1
  ) {
    fail(`Option C IndexedDB schema check failed: ${JSON.stringify(idbCheck)}`);
  }

  // Open a second tab in Alice's context, verify ML 101 Live cluster hydrated & BroadcastChannel syncs new thread
  const aliceTab2 = await alice.openTab(appUrl);
  try {
    await aliceTab2.waitFor(`Boolean(window.ThreadsAgent && document.getElementById('sidebar-folder-tabs'))`, 8000, 'Alice Tab 2 booted');
    await aliceTab2.waitFor(
      `Boolean(window.ThreadsAgent && window.ThreadsAgent.describe().runtime.initialized && window.ThreadsAgent.listThreads().length > 0)`,
      8000,
      'Alice Tab 2 hydrated from IndexedDB'
    );
    await aliceTab2.waitFor(
      `Array.from(document.querySelectorAll('#thread-list details.thread-cluster summary')).some((s) => s.textContent.includes('ML 101 Live'))`,
      5000,
      'Tab 2 hydrated private ML 101 Live cluster from IndexedDB'
    );
    const createdInTab2 = await aliceTab2.evalJs(`window.ThreadsAgent.createThread({ title: 'Cross-Tab Work Note', type: 'local', messages: ['# Synced across tabs'] })`);
    if (!createdInTab2 || !createdInTab2.ok) fail(`Tab 2 createThread failed: ${JSON.stringify(createdInTab2)}`);
    await alice.waitFor(
      `window.ThreadsAgent.listThreads().some((t) => t.title === 'Cross-Tab Work Note')`,
      5000,
      'Tab 1 received Tab 2 thread via BroadcastChannel'
    );
    if (aliceTab2.errors.length > 0) {
      fail(`Alice Tab 2 uncaught errors: ${aliceTab2.errors.join(' | ')}`);
    }
  } finally {
    await aliceTab2.closeTab();
  }
  ok('19. Option C Normalized IndexedDB v2 + Multi-Tab BroadcastChannel Sync OK');

  // 20. Strict CSP + Sandboxed Code Cell & Mini-App + Orphaned Media GC & Storage Quota
  const cspCheck = await alice.evalJs(`(() => {
    const meta = document.querySelector('meta[http-equiv="Content-Security-Policy"]');
    const content = meta ? meta.getAttribute('content') || '' : '';
    const scriptDir = (content.match(/script-src[^;]+/i) || [''])[0];
    return {
      hasCsp: Boolean(content),
      scriptDir,
      noUnsafeInline: Boolean(scriptDir) && !scriptDir.includes("'unsafe-inline'"),
      noUnsafeEval: Boolean(scriptDir) && !scriptDir.includes("'unsafe-eval'"),
    };
  })()`);
  if (!cspCheck || !cspCheck.hasCsp || !cspCheck.noUnsafeInline || !cspCheck.noUnsafeEval) {
    fail(`Strict CSP meta check failed: ${JSON.stringify(cspCheck)}`);
  }

  // Create a node containing both a runnable JS code cell and an /app mini-app, then run both
  const sandboxCreate = await alice.evalJs(`window.ThreadsAgent.createThread({
    title: 'CSP Sandbox Test',
    type: 'local',
    messages: [
      '# Sandbox Check\\n\\n\`\`\`js\\nconsole.log(6 * 7);\\n\`\`\`\\n\\n\`\`\`app\\n<!-- title: Tiny Counter -->\\n<!-- height: 200 -->\\n<div id="mini">ok</div><script>document.getElementById("mini").textContent = "ran";<\\/script>\\n\`\`\`',
    ],
  })`);
  if (!sandboxCreate || !sandboxCreate.ok) fail(`Failed creating CSP sandbox thread: ${JSON.stringify(sandboxCreate)}`);
  await alice.evalJs(`(() => {
    const items = Array.from(document.querySelectorAll('#thread-list .thread-item'));
    const target = items.find((el) => el.textContent.includes('CSP Sandbox Test'));
    if (target) target.click();
  })()`);
  await alice.waitFor(
    `Boolean(document.querySelector('#doc-preview-body .md-code-run-btn')) || Boolean(document.querySelector('#messages-list .md-code-run-btn'))`,
    5000,
    'Sandbox code cell rendered'
  );
  await alice.evalJs(`(() => {
    const btn = document.querySelector('#doc-preview-body .md-code-run-btn') || document.querySelector('#messages-list .md-code-run-btn');
    if (btn) btn.click();
  })()`);
  await alice.waitFor(
    `(() => {
      const outs = Array.from(document.querySelectorAll('.md-code-out-line'));
      return outs.some((el) => el.textContent.trim() === '42');
    })()`,
    6000,
    'Sandboxed JS code cell executed via sandbox-frame.html and printed 42'
  );
  await alice.evalJs(`(() => {
    const btn = document.querySelector('#doc-preview-body .md-embed-run-btn') || document.querySelector('#messages-list .md-embed-run-btn');
    if (btn) btn.click();
  })()`);
  await alice.waitFor(
    `(() => {
      const f = document.querySelector('#doc-preview-body iframe.md-embed-frame') || document.querySelector('#messages-list iframe.md-embed-frame');
      return Boolean(f && f.getAttribute('sandbox') === 'allow-scripts' && (f.getAttribute('src') || '').includes('sandbox-frame.html'));
    })()`,
    5000,
    'Sandboxed /app mini-app mounted in isolated sandbox-frame.html iframe'
  );

  // Orphaned media GC via real Data & Backup UI button (#storage-gc-btn)
  await alice.evalJs(`(async () => {
    const refBlob = new Blob(['ref-data'], { type: 'text/plain' });
    const orphBlob = new Blob(['orphan-garbage-data'], { type: 'text/plain' });
    await window.ThreadsStorage.saveMedia({ id: 'e2e_ref_media', name: 'ref.txt', mime: 'text/plain', size: 8, kind: 'file' }, refBlob);
    await window.ThreadsStorage.saveMedia({ id: 'e2e_orphan_media', name: 'orphan.txt', mime: 'text/plain', size: 19, kind: 'file' }, orphBlob);
    await window.ThreadsAgent.createThread({
      title: 'Ref Media Holder',
      type: 'local',
      messages: ['[ref.txt](media:e2e_ref_media)'],
    });
  })()`);
  await alice.click('#data-menu-btn');
  await alice.waitFor(`document.getElementById('data-menu').matches(':popover-open')`, 3000, 'More menu opened for GC test');
  await alice.click('#manage-data-btn');
  await alice.waitFor(`document.getElementById('manage-data-dialog').open && Boolean(document.getElementById('storage-gc-btn'))`, 4000, 'Data & Backup dialog opened with storage health box');
  await alice.click('#storage-gc-btn');
  await alice.waitFor(
    `(async () => {
      const orph = await window.ThreadsStorage.getMediaBlob('e2e_orphan_media');
      const ref = await window.ThreadsStorage.getMediaBlob('e2e_ref_media');
      return !orph && Boolean(ref);
    })()`,
    5000,
    'Orphaned media deleted while referenced media remained intact'
  );
  await alice.click('#manage-data-close-btn');
  ok('20. Strict CSP + Sandboxed Code Cell & Mini-App + Orphaned Media GC OK');

  // 21. Legacy v1 meta['state'] -> Option C v2 IndexedDB Migration
  const migCtx = await browser.createContext(new URL('/icon.svg', appUrl).href);
  try {
    await migCtx.evalJs(`(async () => {
      await new Promise((resolve) => {
        const del = indexedDB.deleteDatabase('threads_local_db');
        del.onsuccess = () => resolve();
        del.onerror = () => resolve();
        del.onblocked = () => resolve();
      });
      await new Promise((resolve, reject) => {
        const req = indexedDB.open('threads_local_db', 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          db.createObjectStore('meta');
          db.createObjectStore('media', { keyPath: 'id' });
        };
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('meta', 'readwrite');
          tx.objectStore('meta').put({
            version: 1,
            activeThreadId: 'legacy-th-1',
            threads: [{
              id: 'legacy-th-1',
              title: 'Legacy V1 Note',
              color: '#10b981',
              createdAt: 1700000000000,
              updatedAt: 1700000000000,
              messages: [{ id: 'legacy-m1', text: 'Survived v1 to v2 upgrade', createdAt: 1700000000000, attachments: [] }],
            }],
            studyAnnotations: {
              'legacy-th-1': {
                __sheet__: { sheet: '# Legacy Cheatsheet\\nE = mc^2', tabs: [], updatedAt: 1700000000000 },
              },
            },
            drafts: {},
            draftMedia: {},
            blockedContacts: [],
          }, 'state');
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      });
    })()`);
    await migCtx.evalJs(`location.href = ${JSON.stringify(appUrl)}`);
    await migCtx.waitFor(`Boolean(window.ThreadsAgent && window.ThreadsStorage)`, 8000, 'Migrated app booted');
    const migResult = await migCtx.evalJs(`(async () => {
      const stats = await window.ThreadsStorage.getStorageStats();
      const threads = window.ThreadsAgent.listThreads();
      const legacyTh = threads.find((t) => t.title === 'Legacy V1 Note');
      const nb = legacyTh ? window.ThreadsAgent.getNotebook(legacyTh.id) : null;
      const legacyKey = await new Promise((resolve) => {
        const req = indexedDB.open('threads_local_db');
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('meta', 'readonly');
          const g = tx.objectStore('meta').get('state');
          g.onsuccess = () => { db.close(); resolve(g.result); };
          g.onerror = () => { db.close(); resolve('err'); };
        };
      });
      return {
        ok: Boolean(
          stats.dbVersion === 2 &&
          stats.schemaVersion === 3 &&
          legacyKey === undefined &&
          legacyTh &&
          nb &&
          String(nb.cheatsheet || '').includes('Legacy Cheatsheet')
        ),
        stats, legacyKey, hasLegacyTh: Boolean(legacyTh), nb,
      };
    })()`);
    if (!migResult || !migResult.ok) {
      fail(`Legacy v1 -> v2 migration failed: ${JSON.stringify(migResult)}`);
    }
    if (migCtx.errors.length > 0) {
      fail(`Migration context uncaught errors: ${migCtx.errors.join(' | ')}`);
    }
  } finally {
    await migCtx.close().catch(() => {});
  }
  ok('21. Legacy v1 meta[state] -> Option C v2 IndexedDB Migration OK');

  // 22. Password Lock / Per-Record AES-GCM Vault Round-Trip
  const vaultCtx = await browser.createContext(appUrl);
  try {
    await vaultCtx.waitFor(`Boolean(window.ThreadsAgent && window.ThreadsStorage)`, 8000, 'Vault context booted');
    await vaultCtx.evalJs(`(async () => {
      await window.ThreadsAgent.createThread({
        title: 'Secret Vault Note',
        type: 'local',
        messages: ['Top secret encrypted message'],
      });
      await window.ThreadsStorage.saveMedia(
        { id: 'vault_media_1', name: 'secret.txt', mime: 'text/plain', size: 11, kind: 'file' },
        new Blob(['secret-blob'], { type: 'text/plain' })
      );
    })()`);
    await vaultCtx.click('#data-menu-btn');
    await vaultCtx.waitFor(`document.getElementById('data-menu').matches(':popover-open')`, 3000, 'More menu opened in vault context');
    await vaultCtx.click('[data-action="security-settings"]');
    await vaultCtx.waitFor(`document.getElementById('security-modal').open`, 3000, 'Security modal opened');
    await vaultCtx.evalJs(`(() => {
      document.getElementById('passphrase-input').value = 'Passphrase123';
      document.getElementById('passphrase-confirm-input').value = 'Passphrase123';
      document.getElementById('security-enable-btn').click();
    })()`);
    await vaultCtx.waitFor(`!document.getElementById('security-modal').open && window.ThreadsStorage.isEncryptionEnabled()`, 8000, 'AES-256 vault enabled');

    const rawCheck = await vaultCtx.evalJs(`(async () => {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('threads_local_db');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const records = await new Promise((resolve) => {
        const tx = db.transaction('threads', 'readonly');
        const r = tx.objectStore('threads').getAll();
        r.onsuccess = () => { db.close(); resolve(r.result || []); };
      });
      const serialized = JSON.stringify(records);
      return {
        count: records.length,
        allEncrypted: records.length > 0 && records.every((rec) => Boolean(rec && rec.encryptedPayload)),
        plaintextAbsent: !serialized.includes('Secret Vault Note') && !serialized.includes('Top secret encrypted message'),
      };
    })()`);
    if (!rawCheck || !rawCheck.allEncrypted || !rawCheck.plaintextAbsent) {
      fail(`Vault raw IndexedDB encryption check failed: ${JSON.stringify(rawCheck)}`);
    }

    await vaultCtx.evalJs(`location.reload()`);
    await vaultCtx.waitFor(`!document.getElementById('lock-screen').hidden`, 8000, 'Lock screen displayed after reload');
    await vaultCtx.evalJs(`(() => {
      document.getElementById('unlock-input').value = 'wrongpass';
      document.getElementById('unlock-submit-btn').click();
    })()`);
    await vaultCtx.waitFor(`!document.getElementById('unlock-error').hidden`, 5000, 'Wrong passphrase rejected with error');
    await vaultCtx.evalJs(`(() => {
      document.getElementById('unlock-input').value = 'Passphrase123';
      document.getElementById('unlock-submit-btn').click();
    })()`);
    await vaultCtx.waitFor(`document.getElementById('lock-screen').hidden && window.ThreadsAgent.listThreads().some((t) => t.title === 'Secret Vault Note')`, 8000, 'Vault unlocked and restored thread');
    const restoredMedia = await vaultCtx.evalJs(`(async () => {
      const b = await window.ThreadsStorage.getMediaBlob('vault_media_1');
      return b ? await b.text() : '';
    })()`);
    if (restoredMedia !== 'secret-blob') {
      fail(`Vault media restore mismatch: got "${restoredMedia}"`);
    }
    if (vaultCtx.errors.length > 0) {
      fail(`Vault context uncaught errors: ${vaultCtx.errors.join(' | ')}`);
    }
  } finally {
    await vaultCtx.close().catch(() => {});
  }
  ok('22. Password Lock / Per-Record AES-GCM Vault Round-Trip OK');

  // 23. Self-Paced & University Course Schedule Onboarding, Banner Progression, .ics & Local Push Cache
  const spSharePrep = await alice.evalJs(`(async () => {
    const imp = await window.ThreadsAgent.importWorkspace({
      format: 'threads-workspace-v1',
      title: 'Self-Paced Python',
      threads: [
        { title: 'Python Lessons', isBroadcast: true, messages: ['# Lecture 1 — Variables', '# Lecture 2 — Loops'] },
      ],
    });
    if (!imp || !imp.ok) return imp;
    return window.ThreadsAgent.shareWorkspace(imp.threadIds, {
      title: 'Self-Paced Python',
      openQr: false,
      schedule: { mode: 'self_paced', suggestedDays: [1, 5], defaultTime: '18:00' },
    });
  })()`);
  if (!spSharePrep || !spSharePrep.ok || !spSharePrep.url || !spSharePrep.url.includes('#workspace=')) {
    fail(`Self-paced shareWorkspace failed: ${JSON.stringify(spSharePrep)}`);
  }
  const spHash = `#workspace=${spSharePrep.url.split('#workspace=')[1]}`;
  await bob.evalJs(`window.location.hash = ${JSON.stringify(spHash)}`);
  await bob.waitFor(
    `document.getElementById('course-schedule-dialog')?.open && document.getElementById('course-schedule-title')?.textContent?.includes('Self-Paced Python')`,
    8000,
    'Bob saw automatic Self-Paced study days onboarding modal on join'
  );
  await bob.click('#course-sched-save-btn');
  await bob.waitFor(
    `!document.getElementById('course-schedule-dialog').open && !document.getElementById('study-plan-banner').hidden && document.getElementById('study-plan-banner').textContent.includes('Lecture 1')`,
    5000,
    'Bob study plan banner showed Lecture 1 after saving study days'
  );
  await bob.click('#study-plan-done-btn');
  await bob.waitFor(
    `document.getElementById('study-plan-banner').textContent.includes('Lecture 2')`,
    5000,
    'Marking Lecture 1 Done immediately advanced banner to Lecture 2'
  );
  const bobCacheCheck = await bob.evalJs(`(async () => {
    const cache = await caches.open('threads-push-meta');
    const res = await cache.match('/__study_schedule_local__');
    const snap = res ? await res.json() : null;
    const entry = snap && snap.workspaces ? Object.values(snap.workspaces).find((w) => w.wsName === 'Self-Paced Python') : null;
    return { ok: Boolean(entry && entry.nextNode && String(entry.nextNode.title || '').includes('Lecture 2')), entry };
  })()`);
  if (!bobCacheCheck || !bobCacheCheck.ok) {
    fail(`Local push cache snapshot did not advance to Lecture 2: ${JSON.stringify(bobCacheCheck)}`);
  }

  // University / Scheduled course import -> onboarding shows weekly sessions & exam deadline -> save -> banner shows upcoming
  const uniImport = await alice.evalJs(`window.ThreadsAgent.importWorkspace({
    format: 'threads-workspace-v1',
    title: 'DTU Algorithms',
    schedule: {
      mode: 'scheduled',
      sessions: [{ id: 'lab1', kind: 'lab', title: 'TA Lab Help', days: [4], time: '13:00', durationMin: 120, location: 'Lab 210' }],
      deadlines: [{ id: 'exam1', kind: 'exam', title: 'Final Exam', dueAt: Date.now() + 14 * 86400000, location: 'Hall A' }],
    },
    threads: [{ title: 'Lectures', isBroadcast: true, messages: ['# Lecture 1 — Big-O'] }],
  })`);
  if (!uniImport || !uniImport.ok) fail(`University course import failed: ${JSON.stringify(uniImport)}`);
  await alice.waitFor(
    `document.getElementById('course-schedule-dialog')?.open && document.getElementById('course-schedule-body')?.textContent?.includes('TA Lab Help') && document.getElementById('course-schedule-body')?.textContent?.includes('Final Exam')`,
    5000,
    'University course onboarding modal displayed weekly TA Lab & Final Exam'
  );
  await alice.click('#course-sched-save-btn');
  await alice.waitFor(
    `!document.getElementById('course-schedule-dialog').open && !document.getElementById('study-plan-banner').hidden && document.getElementById('study-plan-banner').textContent.includes('TA Lab Help')`,
    5000,
    'University course banner showed upcoming TA Lab Help session'
  );
  ok('23. Self-Paced & University Course Schedule Onboarding, Banner Progression & Local Push Cache OK');

  // 24. Desktop OS/Browser Install & Shortcut Tip stacked cleanly without overlap
  await alice.setViewport(1280, 800);
  const desktopTipCheck = await alice.evalJs(`(() => {
    const tip = document.getElementById('home-shortcut-tip');
    const aiTip = document.getElementById('ai-contact-tip');
    if (!tip) return { ok: false, reason: 'missing home-shortcut-tip' };
    const tipStyle = getComputedStyle(tip);
    const tipRect = tip.getBoundingClientRect();
    const pills = Array.from(tip.querySelectorAll('a.quick-link-pill')).map((a) => a.textContent.trim());
    const tipText = (tip.textContent || '').trim();
    let overlap = false;
    if (aiTip && !aiTip.hidden && getComputedStyle(aiTip).display !== 'none') {
      const aiRect = aiTip.getBoundingClientRect();
      overlap = !(tipRect.bottom <= aiRect.top || aiRect.bottom <= tipRect.top || tipRect.right <= aiRect.left || aiRect.right <= tipRect.left);
    }
    return {
      ok: !tip.hidden && tipStyle.display !== 'none' && tipRect.width > 0 && tipRect.height > 0 && pills.includes('Quick Write') && /Install|Add to Dock|Bookmarks Bar/i.test(tipText) && !overlap,
      hidden: tip.hidden,
      display: tipStyle.display,
      pills,
      tipText,
      overlap,
      tipRect: { left: tipRect.left, top: tipRect.top, right: tipRect.right, bottom: tipRect.bottom },
    };
  })()`);
  if (!desktopTipCheck || !desktopTipCheck.ok) {
    fail(`Desktop install/shortcut tip check failed: ${JSON.stringify(desktopTipCheck)}`);
  }
  await alice.click('#home-shortcut-tip-close');
  await alice.waitFor(
    `document.getElementById('home-shortcut-tip').hidden && localStorage.getItem('threads_shortcut_tip_dismissed_v1') === '1'`,
    5000,
    'Dismissing desktop install/shortcut tip persisted in localStorage'
  );
  ok('24. Desktop OS/Browser Install & Shortcut Tip Visible, Non-Overlapping & Dismissible OK');

  // 25. The Node Language (dynamic ? help, Agent API, AI Prompts modal, quiet lint pill)
  const nodeLangCheck = await alice.evalJs(`(() => {
    const pop = document.getElementById('composer-help-pop');
    const aiCopyBtn = document.getElementById('ai-node-lang-copy-btn');
    const aiSpecLink = document.querySelector('#ai-course-modal a[href="node-lang.md"]');
    const api = window.ThreadsAgent && window.ThreadsAgent.getNodeLanguage ? window.ThreadsAgent.getNodeLanguage('SVD') : null;
    return {
      popOk: Boolean(
        pop &&
        pop.textContent.includes('The Node Language') &&
        pop.textContent.includes('{{hidden answer}}') &&
        pop.textContent.includes(':::details') &&
        document.getElementById('copy-node-lang-ai-btn') &&
        document.getElementById('insert-flashcards-app-btn')
      ),
      modalOk: Boolean(aiCopyBtn && aiSpecLink),
      apiOk: Boolean(
        api &&
        api.name === 'The Node Language' &&
        String(api.url || '').endsWith('node-lang.md') &&
        String(api.markdown || '').includes('# The Node Language') &&
        String(api.prompt || '').includes('SVD')
      ),
    };
  })()`);
  if (!nodeLangCheck || !nodeLangCheck.popOk || !nodeLangCheck.modalOk || !nodeLangCheck.apiOk) {
    fail(`The Node Language UI/API check failed: ${JSON.stringify(nodeLangCheck)}`);
  }

  // Test quiet lint pill in desktop split editor (local thread -> Write mode)
  await alice.setViewport(1280, 800);
  await alice.click('#new-thread-btn');
  await alice.waitFor(
    `!document.getElementById('split-editor-pane').hidden && Boolean(document.querySelector('#split-editor-pane .docs-inline-editor'))`,
    6000,
    'local thread split editor opened for lint pill check'
  );
  const initialLintHidden = await alice.evalJs(`Boolean(document.querySelector('#split-editor-pane .docs-lint-pill')?.hidden)`);
  if (!initialLintHidden) fail('Expected .docs-lint-pill hidden on empty/clean draft');
  await alice.fill('#split-editor-pane .docs-inline-editor', '# Demo\n\n$$\\newcommand{\\foo}{x}$$');
  await alice.waitFor(
    `Boolean(document.querySelector('#split-editor-pane .docs-lint-pill') && !document.querySelector('#split-editor-pane .docs-lint-pill').hidden)`,
    5000,
    'Lint pill appeared for unsupported \\newcommand macro'
  );
  await alice.fill(
    '#split-editor-pane .docs-inline-editor',
    '# Demo\n\n==Key term==\n\n$$\\boxed{\\underset{x}{\\min} \\|x\\|_2}$$\n\n- Parent\n  - Nested child\n- [ ] Check me\n\nQuiz: 1+1?\n- [x] 2\n- [ ] 3\nExplain: Basic arithmetic.\n\n```py\ndef hi():\n    return True\n```'
  );
  await alice.waitFor(
    `Boolean(document.querySelector('#split-editor-pane .docs-lint-pill')?.hidden)`,
    5000,
    'Lint pill hid again on valid v1.1 TeX (\\boxed, \\underset, \\|)'
  );
  // Switch split editor to Preview mode to verify interactive v1.1 rendering
  await alice.click('#split-editor-pane .docs-inline-pill[aria-pressed]');
  await alice.waitFor(
    `Boolean(document.querySelector('#split-editor-pane mark.md-inline-hl') && document.querySelector('#split-editor-pane li ul') && document.querySelector('#split-editor-pane .md-code-block .md-code-copy-btn') && document.querySelector('#split-editor-pane .md-code-block .tok-keyword'))`,
    5000,
    'v1.1 Preview rendered highlight, nested list, and highlighted Python block with Copy'
  );
  await alice.evalJs(`(() => {
    const cb = document.querySelector('#split-editor-pane li.md-task input[type="checkbox"]');
    if (!cb || cb.disabled) throw new Error('Checklist checkbox missing or disabled');
    cb.click();
  })()`);
  await alice.waitFor(
    `Boolean(document.querySelector('#split-editor-pane li.md-task > input[type="checkbox"]:checked'))`,
    5000,
    'Clicking checklist item checked it off'
  );
  await alice.evalJs(`document.querySelector('#split-editor-pane .md-quiz-opt')?.click()`);
  await alice.waitFor(
    `Boolean(document.querySelector('#split-editor-pane .md-quiz-explain') && !document.querySelector('#split-editor-pane .md-quiz-explain').hidden)`,
    5000,
    'Quiz Explain revealed after answering'
  );
  const mdFileChecks = await alice.evalJs(`(() => ({
    hasFindBtn: Boolean(document.querySelector('#split-editor-pane #docs-find-btn')),
    hasNodeMenuBtn: Boolean(document.querySelector('#split-editor-pane #docs-node-menu-btn')),
    hasOldPdfBtn: Boolean(document.querySelector('#split-editor-pane .docs-pdf-btn')),
    hasOldMdBtn: Boolean(document.querySelector('#split-editor-pane .docs-md-btn')),
    hasImportMenu: Boolean(document.querySelector('#thread-menu [data-action="import-md-nodes"]')),
  }))()`);
  if (
    !mdFileChecks.hasFindBtn ||
    !mdFileChecks.hasNodeMenuBtn ||
    mdFileChecks.hasOldPdfBtn ||
    mdFileChecks.hasOldMdBtn ||
    !mdFileChecks.hasImportMenu
  ) {
    fail(`Unexpected desktop chapter toolbar controls: ${JSON.stringify(mdFileChecks)}`);
  }
  await alice.click('#split-editor-pane #docs-node-menu-btn');
  await alice.waitFor(
    `(() => {
      const open = document.querySelector('.docs-node-menu:popover-open');
      if (!open) return false;
      const txt = open.textContent || '';
      return txt.includes('Download .md') && txt.includes('Export PDF');
    })()`,
    3000,
    '#docs-node-menu-btn opened node menu containing Download .md and Export PDF'
  );
  await alice.evalJs(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await alice.waitFor(`!document.querySelector('.docs-node-menu:popover-open')`, 3000, 'Node menu closed on Escape');
  await alice.evalJs(`(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(['# Dropped File Node\\n\\nLoaded directly as a node.'], '01-dropped.md', { type: 'text/markdown' }));
    document.getElementById('chat-pane').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  })()`);
  await alice.waitFor(
    `Boolean(window.ThreadsAgent && window.ThreadsAgent.listThreads().some((t) => {
      const th = window.ThreadsAgent.getThread ? window.ThreadsAgent.getThread(t.id) : null;
      return th && Array.isArray(th.messages) && th.messages.some((m) => String(m.text || '').includes('Dropped File Node'));
    }) || (document.getElementById('split-editor-pane')?.textContent || '').includes('Dropped File Node'))`,
    6000,
    'Dropped .md file imported directly as a node'
  );
  // 3x3 export/share verification: Thread Raw .zip drop, fixed Node/Thread HTML, Workspace Raw .zip & Offline HTML
  const export3x3Check = await alice.evalJs(`(async () => {
    const z = window.ThreadsZip.buildThreadRawZip({
      title: 'Zip Pack',
      messages: [
        { id: 'z1', text: '# Zip Node One\\n\\nFirst node from zip.' },
        { id: 'z2', text: '# Zip Node Two\\n\\nSecond node from zip.' },
      ],
    });
    const dt = new DataTransfer();
    dt.items.add(new File([z.bytes], z.filename, { type: 'application/zip' }));
    document.getElementById('chat-pane').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));

    const singleHtml = await window.ThreadsPublish.generateOfflineHtml({
      id: 't-html',
      title: 'HTML Check',
      color: '#2ea87e',
      verifiable: false,
      createdAt: Date.now(),
      messages: [{ id: 'm1', kind: 'message', text: '# Offline Title\\n\\n:::cards\\nA :: B\\n:::', createdAt: Date.now(), attachments: [] }],
    }, { passphrase: null });
    const wsHtml = await window.ThreadsPublish.generateWorkspaceOfflineHtml({
      title: 'Course HTML Viewer',
      threads: [
        { id: 'w1', title: 'Module 1', color: '#2ea87e', verifiable: false, createdAt: Date.now(), messages: [{ id: 'm1', kind: 'message', text: '# Intro', createdAt: Date.now(), attachments: [] }] },
        { id: 'w2', title: 'Module 2', color: '#2563eb', verifiable: false, createdAt: Date.now(), messages: [{ id: 'm2', kind: 'message', text: '# Deep Dive', createdAt: Date.now(), attachments: [] }] },
      ],
      notebookTabs: [{ title: 'Cheatsheet', content: '# Key Formula' }],
    });
    return {
      zipNames: z.entries.map((e) => e.name),
      singleHasRenderer: singleHtml.includes('ThreadsNodeLangRenderer'),
      wsHasRenderer: wsHtml.includes('ThreadsNodeLangRenderer'),
      wsHasBothThreads: wsHtml.includes('Module 1') && wsHtml.includes('Module 2') && wsHtml.includes('Cheatsheet'),
      hasWsZipBtn: Boolean(document.getElementById('export-ws-zip-btn')),
      hasWsHtmlBtn: Boolean(document.getElementById('export-ws-html-btn')),
      hasWsJsonBtn: Boolean(document.getElementById('export-ws-submit-btn')),
    };
  })()`);
  if (
    !export3x3Check ||
    export3x3Check.zipNames[0] !== '01-zip-node-one.md' ||
    !export3x3Check.singleHasRenderer ||
    !export3x3Check.wsHasRenderer ||
    !export3x3Check.wsHasBothThreads ||
    !export3x3Check.hasWsZipBtn ||
    !export3x3Check.hasWsHtmlBtn ||
    !export3x3Check.hasWsJsonBtn
  ) {
    fail(`3x3 export/share check failed: ${JSON.stringify(export3x3Check)}`);
  }
  await alice.waitFor(
    `Boolean(window.ThreadsAgent && window.ThreadsAgent.listThreads().some((t) => {
      const th = window.ThreadsAgent.getThread ? window.ThreadsAgent.getThread(t.id) : null;
      return th && Array.isArray(th.messages) && th.messages.some((m) => String(m.text || '').includes('Zip Node Two'));
    }))`,
    6000,
    'Dropped Thread Raw .zip imported its .md files as nodes'
  );
  // Drop a multi-folder Workspace Raw .zip and confirm it creates a new workspace
  await alice.evalJs(`(() => {
    const wsZip = window.ThreadsZip.buildWorkspaceRawZip({
      title: 'Zipped Course',
      threads: [
        { title: 'Week 1', messages: [{ text: '# W1 Hello' }] },
        { title: 'Week 2', messages: [{ text: '# W2 World' }] },
      ],
      notebookTabs: [{ title: 'Cheatsheet', content: '# Formula Sheet' }],
    });
    const dt = new DataTransfer();
    dt.items.add(new File([wsZip.bytes], wsZip.filename, { type: 'application/zip' }));
    document.getElementById('chat-pane').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  })()`);
  await alice.waitFor(
    `Array.from(document.querySelectorAll('#thread-list details.thread-cluster summary')).some((s) => s.textContent.toLowerCase().includes('zipped course'))`,
    8000,
    'Dropped multi-folder Workspace Raw .zip created a new <details> cluster'
  );
  ok('25. The Node Language v1.1 (Help Popover, AI Prompts, Agent API, Lint Pill, Checklists, Highlight, Nested Lists, Multi-Lang Code & Quiz Explain) OK');

  // 26. Standalone node-lang/playground.html live rendering, sandboxed execution & #doc= share link
  const pgUrl = new URL('node-lang/playground.html', appUrl).href;
  await device3.evalJs(`window.location.href = ${JSON.stringify(pgUrl)}`);
  await device3.waitFor(`window.location.pathname.endsWith('/node-lang/playground.html')`, 6000, 'navigated to node-lang/playground.html');
  await device3.setViewport(1280, 800);
  await device3.waitFor(
    `Boolean(!window.ThreadsUI && window.ThreadsNodeLangRenderer && document.getElementById('pg-editor')?.value.includes('Regularization') && document.getElementById('pg-lint-pill')?.textContent.includes('Valid') && document.querySelector('#pg-preview .md-callout.is-objectives') && document.querySelector('#pg-preview .md-cards') && document.querySelector('#pg-preview .md-steps') && document.querySelector('#pg-preview .md-solution') && document.querySelector('#pg-preview .md-rubric') && document.querySelector('#pg-preview .md-check') && document.querySelector('#pg-preview mark.md-inline-hl') && document.querySelector('#pg-preview section.md-footnotes') && document.querySelector('#pg-preview .md-code-cell .md-code-run-btn') && document.querySelector('#pg-preview .md-embed-card.is-app'))`,
    8000,
    'node-lang/playground.html loaded v1.3 Teacher Edition standalone with all blocks & Valid lint status'
  );
  // Test interactive v1.3 Teacher Edition blocks live in Chromium
  await device3.click('#pg-preview .md-cards-stage');
  await device3.waitFor(`Boolean(document.querySelector('#pg-preview .md-cards-stage.is-flipped'))`, 4000, 'Flashcard flipped');
  await device3.click('#pg-preview .md-steps-next-btn');
  await device3.waitFor(`Boolean(document.querySelector('#pg-preview .md-steps-progress')?.textContent.includes('Step 2'))`, 4000, 'Steps revealed Step 2');
  await device3.fill('#pg-preview .md-check-input', '2');
  await device3.click('#pg-preview .md-check-submit-btn');
  await device3.waitFor(`Boolean(document.querySelector('#pg-preview .md-check .md-quiz-fb.is-correct') && !document.querySelector('#pg-preview .md-check .md-quiz-explain').hidden)`, 4000, 'Check: graded 2 correct and revealed Explain');
  const rubricBefore = await device3.evalJs(`document.querySelector('#pg-preview .md-rubric-total')?.textContent || ''`);
  await device3.click('#pg-preview .md-rubric-item input[type="checkbox"]:not(:checked)');
  await device3.waitFor(`document.querySelector('#pg-preview .md-rubric-total')?.textContent !== ${JSON.stringify(rubricBefore)}`, 4000, 'Rubric total updated live');
  await device3.click('#pg-preview .md-code-cell .md-code-run-btn');
  await device3.waitFor(
    `Boolean(document.querySelector('#pg-preview .md-code-output:not([hidden])')?.textContent.includes('exact = 2.0000'))`,
    8000,
    'Playground JS cell executed cleanly inside node-lang/sandbox-frame.html'
  );
  await device3.click('#pg-preview .md-embed-card.is-app .md-embed-run-btn');
  await device3.waitFor(
    `Boolean(document.querySelector('#pg-preview .md-embed-card.is-app iframe[sandbox="allow-scripts"]'))`,
    6000,
    'Playground mini-app mounted inside sandboxed iframe'
  );
  // Test #doc= shareable link round-trip
  await device3.fill('#pg-editor', '# Shared Demo\n\n==It works== with {{magic}}!');
  await device3.click('#pg-share-btn');
  await device3.waitFor(`window.location.hash.startsWith('#doc=')`, 4000, '#doc= hash created by Share Link');
  const sharedHashUrl = await device3.evalJs(`window.location.href`);
  await device3.evalJs(`window.location.href = 'about:blank'`);
  await device3.evalJs(`window.location.href = ${JSON.stringify(sharedHashUrl)}`);
  await device3.waitFor(
    `Boolean(document.getElementById('pg-editor')?.value.includes('Shared Demo') && document.querySelector('#pg-preview mark.md-inline-hl')?.textContent.includes('It works'))`,
    8000,
    '#doc= shared playground link restored custom document cleanly'
  );
  // Test Open/Save .md controls & drag-and-drop .node.md file into Playground
  const pgFileBtns = await device3.evalJs(`(() => ({
    hasOpen: Boolean(document.getElementById('pg-open-md-btn')),
    hasSave: Boolean(document.getElementById('pg-save-md-btn')),
  }))()`);
  if (!pgFileBtns.hasOpen || !pgFileBtns.hasSave) {
    fail(`Missing Playground Open/Save .md buttons: ${JSON.stringify(pgFileBtns)}`);
  }
  await device3.evalJs(`(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(['# Local Lesson\\n\\nCheck: 2+2?\\nAnswer: 4'], 'local-lesson.node.md', { type: 'text/markdown' }));
    document.getElementById('pg-main').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  })()`);
  await device3.waitFor(
    `Boolean(document.getElementById('pg-editor')?.value.includes('Local Lesson') && document.querySelector('#pg-preview .md-check'))`,
    6000,
    'Dropped .node.md file opened cleanly in Playground'
  );
  ok('26. Standalone node-lang/playground.html (Zero ThreadsUI, Footnotes, Sandbox, #doc= Share Link) OK');

  // Verify zero uncaught page exceptions across all 4 browser contexts
  const allErrors = [
    ...alice.errors.map((e) => `Alice: ${e}`),
    ...bob.errors.map((e) => `Bob: ${e}`),
    ...charlie.errors.map((e) => `Charlie: ${e}`),
    ...device3.errors.map((e) => `Device3: ${e}`),
  ];
  if (allErrors.length > 0) {
    fail(`Uncaught browser exception(s):\n${allErrors.join('\n')}`);
  }
  ok('Zero uncaught page exceptions across all browser contexts');

  console.log(`\nAll ${passed} E2E checks passed!`);
} finally {
  if (device3) await device3.close().catch(() => {});
  if (charlie) await charlie.close().catch(() => {});
  if (bob) await bob.close().catch(() => {});
  if (alice) await alice.close().catch(() => {});
  await browser.close().catch(() => {});
  await staticSrv.close().catch(() => {});
  await relay.close().catch(() => {});
}
