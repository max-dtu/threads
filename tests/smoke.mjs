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
  'core/config.js',
  'web/ui.js',
  'core/locations.js',
  'web/i18n.js',
  'core/domain.js',
  'core/mini-apps.js',
  'core/crypto.js',
  'web/storage.js',
  'core/chain.js',
  'core/sync.js',
  'core/publish.js',
  'web/call.js',
  'web/push.js',
  'core/qr.js',
  'web/qr-card.js',
  'web/redact.js',
  'web/drawing-modal.js',
  'web/backup.js',
  'web/fund.js',
  'web/message-view.js',
  'web/chain-view.js',
  'web/pwa-banners.js',
  'web/support-controller.js',
  'web/media-controller.js',
  'web/md-editor.js',
  'web/split-editor.js',
  'web/publish-controller.js',
  'core/board-logic.js',
  'core/intros-logic.js',
  'core/engine.js',
  'web/slash-menu.js',
  'web/discover-modal.js',
  'web/ephemeral-controller.js',
  'web/broadcast-controller.js',
  'web/classroom-controller.js',
  'web/study-layer.js',
  'web/app.js',
  'web/directory.js',
  'web/intros.js',
  'sw.js',
  'relay/worker.js',
  'relay/gen-vapid.mjs',
  'cli/fs-storage.mjs',
  'cli/core-loader.mjs',
  'cli/threads.mjs',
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
    const fps = Array.isArray(v.devices)
      ? v.devices.map((d) => d && d.fingerprint).filter(Boolean)
      : Array.isArray(v.fingerprints)
        ? v.fingerprints
        : v.fingerprint
          ? [v.fingerprint]
          : [];
    if (fps.length === 0) {
      fail(`Voucher entry missing devices/fingerprints in vouchers.json: "${v.legalName || v.name || 'unknown'}"`);
    }
    for (const rawFp of fps) {
      const fp = String(rawFp || '').trim().toLowerCase();
      if (!/^[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}$/.test(fp)) {
        fail(`Invalid fingerprint format in vouchers.json: "${rawFp}"`);
      }
      if (seen.has(fp)) {
        fail(`Duplicate fingerprint in vouchers.json: "${fp}"`);
      }
      seen.add(fp);
    }
  }
  ok(`vouchers.json verified (${(vData.vouchers || []).length} voucher(s), ${seen.size} unique fingerprint(s))`);
} catch (err) {
  fail(`vouchers.json check failed: ${err.message}`);
}

// 4. locations.js completeness (100% of ISO_COUNTRIES have cities)
try {
  const src = fs.readFileSync('core/locations.js', 'utf8');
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

// 5. Core Web Crypto checks (AES-256-GCM + ECDSA P-256 + hash-chain tamper detection)
try {
  const { webcrypto } = await import('node:crypto');
  const subtle = webcrypto.subtle;
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  // AES-256-GCM round-trip + wrong-key rejection
  const key = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const wrongKey = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const pt = JSON.stringify({ msg: 'private-family-test' });
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(pt));
  const out = dec.decode(await subtle.decrypt({ name: 'AES-GCM', iv }, key, ct));
  if (out !== pt) throw new Error('AES-GCM round-trip mismatch');
  let wrongFailed = false;
  try {
    await subtle.decrypt({ name: 'AES-GCM', iv }, wrongKey, ct);
  } catch {
    wrongFailed = true;
  }
  if (!wrongFailed) throw new Error('AES-GCM accepted wrong key');
  ok('Web Crypto AES-256-GCM round-trip & wrong-key rejection OK');

  // ECDSA P-256 sign/verify + tamper detection
  const kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const nodeBytes = enc.encode('node-1|genesis|hello');
  const sig = await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kp.privateKey, nodeBytes);
  const validOrig = await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, kp.publicKey, sig, nodeBytes);
  const validTampered = await subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    kp.publicKey,
    sig,
    enc.encode('node-1|genesis|TAMPERED')
  );
  if (!validOrig || validTampered) throw new Error('ECDSA tamper check failed');
  ok('Web Crypto ECDSA P-256 signing & tamper detection OK');
} catch (err) {
  fail(`Crypto unit check failed: ${err.message}`);
}

// 5b. Shared Markdown, TeX MathML, Mermaid, Quiz, Wiki-links, #tags, XSS & CSV unit checks
try {
  const mkNode = (tag, text = '') => {
    const node = {
      tag,
      text,
      className: '',
      href: '',
      type: '',
      checked: false,
      disabled: false,
      dataset: {},
      style: {},
      attrs: {},
      children: [],
      listeners: {},
      get firstChild() { return this.children[0] || null; },
      set textContent(v) { this.children = [{ tag: '#text', text: String(v), toString() { return this.text; } }]; },
      get textContent() { return this.children.map((c) => c.textContent ?? c.text ?? '').join(''); },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      appendChild(c) { this.children.push(c); return c; },
      append(...xs) { xs.forEach((x) => this.appendChild(x)); },
      replaceChildren(...xs) { this.children = []; this.append(...xs); },
      addEventListener(ev, fn) { this.listeners[ev] = fn; },
      classList: {
        _set: new Set(),
        add(...xs) { xs.forEach((x) => this._set.add(x)); },
        remove(...xs) { xs.forEach((x) => this._set.delete(x)); },
        contains(x) { return this._set.has(x); },
      },
      toString() {
        if (this.tag === '#text') return this.text;
        return `<${this.tag}>${this.children.map((c) => c.toString()).join('')}</${this.tag}>`;
      },
    };
    return node;
  };
  const fakeWin = {};
  const fakeDoc = {
    createElement: (t) => mkNode(t),
    createElementNS: (_, t) => mkNode(t),
    createTextNode: (s) => mkNode('#text', String(s)),
  };
  const fn = new Function('window', 'document', fs.readFileSync('web/ui.js', 'utf8'));
  fn(fakeWin, fakeDoc);
  const { renderMarkdown } = fakeWin.ThreadsUI;

  const root = mkNode('div');
  const sample = [
    '# Heading',
    'See [[Linear Algebra]] and #ml ![|1094x984](https://example.com/img.png) <script>alert(1)</script>',
    '\\[ w_{\\text{new}} = w_{\\text{old}} - \\eta \\frac{\\partial L}{\\partial w} \\]',
    '| A | B |',
    '| --- | --- |',
    '| 1 | 2 |',
    '* **$p(\\mathbf{x} \\mid y = k) \\cdot p(y = k)$:** Joint density',
    'Quiz: 2 + 2?',
    '- [ ] 3',
    '- [x] 4',
    'Tags: #إيصال #رياضيات',
  ].join('\n');
  renderMarkdown(root, sample);
  const html = root.toString();
  if (!html.includes('<h1>Heading</h1>')) throw new Error('Heading render failed');
  if (!html.includes('<math><mrow><msub><mi>w</mi><mtext>new</mtext></msub>')) throw new Error('TeX MathML render failed');
  if (!html.includes('<table><thead><tr><th>A</th><th>B</th></tr></thead>')) throw new Error('Table render failed');
  if (!html.includes('<a>Linear Algebra</a>')) throw new Error('Wiki-link render failed');
  if (!html.includes('<button>#ml</button>')) throw new Error('#tag render failed');
  if (!html.includes('<button>#إيصال</button>') || !html.includes('<button>#رياضيات</button>')) throw new Error('Arabic #tag render failed');
  if (!html.includes('<img></img>')) throw new Error('Remote Markdown image render failed');
  if (!html.includes('<strong><math>')) throw new Error('Nested math inside bold render failed');
  if (root.children.some((c) => c.tag === 'script')) throw new Error('XSS script node created');
  const quizBox = root.children.find((c) => c.className === 'md-quiz');
  if (!quizBox) throw new Error('Quiz box missing');
  const opts = quizBox.children[1].children;
  opts[1].listeners.click();
  if (!opts[1].classList.contains('is-correct')) throw new Error('Quiz click feedback failed');

  // Test sandboxed website embeds & offline mini-apps
  const embedRoot = mkNode('div');
  const embedSample = [
    '```embed',
    'url: https://example.com',
    'title: Example App',
    '```',
    '',
    '```embed',
    'javascript:alert(1)',
    '```',
    '',
    '```app',
    '<!-- title: Counter Widget -->',
    '<button id="c">0</button><script>c.onclick=()=>c.textContent++</script>',
    '```',
    '',
    '[embed:Inline Site](https://example.org/demo)',
  ].join('\n');
  renderMarkdown(embedRoot, embedSample);
  const webCards = embedRoot.children.filter((c) => c.className === 'md-embed-card is-web');
  const appCards = embedRoot.children.filter((c) => c.className === 'md-embed-card is-app');
  if (webCards.length !== 2) throw new Error(`Expected 2 valid web embed cards (rejecting javascript:), got ${webCards.length}`);
  if (appCards.length !== 1) throw new Error(`Expected 1 offline mini-app card, got ${appCards.length}`);
  // Click-to-load/run: zero <iframe> and hidden body before user clicks
  if (embedRoot.toString().includes('<iframe>')) throw new Error('Embed iframe loaded automatically before user click');
  // Click single header Run button on mini-app -> strict sandbox="allow-scripts" ONLY (NO allow-same-origin!)
  const appHeadActions = appCards[0].children[0].children[1];
  const appRunBtn = appHeadActions.children.find((b) => String(b.className || '').includes('md-embed-run-btn'));
  const appBody = appCards[0].children[2];
  if (!appRunBtn || !appBody.hidden) throw new Error('Mini-app header Run button missing or body not collapsed initially');
  appRunBtn.listeners.click();
  const appIframe = appBody.children[0];
  if (appBody.hidden || !appIframe || appIframe.tag !== 'iframe') throw new Error('Mini-app iframe did not mount on Run click');
  if (appIframe.attrs.sandbox !== 'allow-scripts' || appIframe.attrs.sandbox.includes('allow-same-origin')) {
    throw new Error(`Unsafe mini-app sandbox: ${appIframe.attrs.sandbox}`);
  }
  // Click single header Load button on web embed -> referrerpolicy="no-referrer"
  const webHeadActions = webCards[0].children[0].children[1];
  const webLoadBtn = webHeadActions.children.find((b) => String(b.className || '').includes('md-embed-run-btn'));
  const webBody = webCards[0].children[1];
  if (!webLoadBtn || !webBody.hidden) throw new Error('Web embed header Load button missing or body not collapsed initially');
  webLoadBtn.listeners.click();
  const webIframe = webBody.children[0];
  if (webBody.hidden || !webIframe || webIframe.tag !== 'iframe' || webIframe.attrs.referrerpolicy !== 'no-referrer') {
    throw new Error('Website embed iframe missing no-referrer or failed to mount');
  }

  // Test inline media: video, audio, PDF, TXT
  const mediaRoot = mkNode('div');
  renderMarkdown(mediaRoot, '![clip.mp4](media:v1)\n\n![voice.mp3](media:a1)\n\n[spec.pdf](media:p1)\n\n[notes.txt](media:t1)');
  const walkNodes = (n, out = []) => {
    out.push(n);
    for (const c of (n.children || [])) walkNodes(c, out);
    return out;
  };
  const allMediaNodes = walkNodes(mediaRoot);
  if (!allMediaNodes.some((n) => n.tag === 'video' && String(n.className || '').includes('md-media-video'))) {
    throw new Error('Inline video failed to render');
  }
  if (!allMediaNodes.some((n) => n.tag === 'audio' && String(n.className || '').includes('md-media-audio'))) {
    throw new Error('Inline audio failed to render');
  }
  if (!allMediaNodes.some((n) => n.tag === 'a' && n.textContent === 'Open ↗') || !allMediaNodes.some((n) => n.textContent === 'PDF')) {
    throw new Error('Inline PDF card missing Open/PDF');
  }
  if (!allMediaNodes.some((n) => n.tag === 'button' && String(n.className || '').includes('md-media-txt-toggle') && n.textContent === 'Preview')) {
    throw new Error('Inline TXT preview toggle missing');
  }

  // Test Jupyter-style runnable JS code cell (no auto-run iframe)
  const codeRoot = mkNode('div');
  renderMarkdown(codeRoot, '```js\n2 + 3\n```');
  const codeNodes = walkNodes(codeRoot);
  if (!codeNodes.some((n) => String(n.className || '').includes('md-code-cell'))) throw new Error('Code cell missing');
  if (!codeNodes.some((n) => String(n.className || '').includes('md-code-run-btn'))) throw new Error('Code cell Run button missing');
  const codeOut = codeNodes.find((n) => String(n.className || '').includes('md-code-output'));
  if (!codeOut || !codeOut.hidden) throw new Error('Code cell output should start hidden');
  if (codeNodes.some((n) => n.tag === 'iframe')) throw new Error('Code cell must not auto-mount iframe before Run click');

  // Test bare YouTube Short video card (Error 153 fix: strict-origin-when-cross-origin) & bare link card
  const linkRoot = mkNode('div');
  renderMarkdown(linkRoot, 'https://youtube.com/shorts/rXM6_AiisB4\n\nhttps://tafsir.app');
  const linkNodes = walkNodes(linkRoot);
  const ytCard = linkNodes.find((n) => String(n.className || '').includes('md-embed-card is-web is-video'));
  if (!ytCard) throw new Error('Bare YouTube Short did not render video embed card');
  const ytIframe = walkNodes(ytCard).find((n) => n.tag === 'iframe');
  if (!ytIframe || ytIframe.attrs.loading !== 'lazy' || ytIframe.attrs.referrerpolicy !== 'strict-origin-when-cross-origin') {
    throw new Error(`YouTube iframe must render directly (lazy) with strict-origin-when-cross-origin, got ${ytIframe && ytIframe.attrs.referrerpolicy}`);
  }
  if (walkNodes(ytCard).some((n) => String(n.className || '').includes('md-embed-run-btn'))) {
    throw new Error('Video embed should not show misleading Play gate button');
  }
  const siteCard = linkNodes.find((n) => n.tag === 'a' && String(n.className || '').includes('md-link-card'));
  if (!siteCard) throw new Error('Bare URL did not render compact link card');

  ok('ThreadsUI.renderMarkdown (MD, TeX MathML, Quiz, Embeds, Mini-Apps, Inline Media, Code Cells, XSS) OK');
} catch (err) {
  fail(`renderMarkdown unit check failed: ${err.message}`);
}

// 5c. Signed Member Voting & Quorum unit check (ThreadsCrypto + ThreadsChain)
try {
  const cWin = {};
  new Function('window', fs.readFileSync('core/crypto.js', 'utf8'))(cWin);
  new Function('window', fs.readFileSync('core/chain.js', 'utf8'))(cWin);
  const { ThreadsCrypto, ThreadsChain } = cWin;
  const idA = await ThreadsCrypto.generateSigningIdentity('Alice', 'Member');
  const idB = await ThreadsCrypto.generateSigningIdentity('Bob', 'Member');
  const thread = {
    id: 'vote-test-thread',
    title: 'Governance Test',
    createdAt: 1700000000000,
    verifiable: true,
    messages: [],
  };
  thread.genesisHash = await ThreadsChain.computeGenesisHash(thread);
  const motion = await ThreadsChain.createSignedNode({
    thread,
    identity: idA,
    kind: 'poll',
    text: 'Motion: Adopt revised community budget',
    id: 'motion-1',
  });
  thread.messages.push(motion);
  const v1 = await ThreadsChain.createSignedNode({
    thread,
    identity: idA,
    kind: 'vote',
    text: 'VOTE:YES',
    revises: 'motion-1',
    id: 'vote-1',
  });
  thread.messages.push(v1);
  const v2 = await ThreadsChain.createSignedNode({
    thread,
    identity: idB,
    kind: 'vote',
    text: 'VOTE:ABSTAIN',
    revises: 'motion-1',
    id: 'vote-2',
  });
  thread.messages.push(v2);
  // Alice changes her vote to NO -> latest vote per fingerprint wins
  const v3 = await ThreadsChain.createSignedNode({
    thread,
    identity: idA,
    kind: 'vote',
    text: 'VOTE:NO',
    revises: 'motion-1',
    id: 'vote-3',
  });
  thread.messages.push(v3);

  const customPoll = await ThreadsChain.createSignedNode({
    thread,
    identity: idA,
    kind: 'poll',
    text: '[vote-options:Friday|Saturday|Sunday]\n[vote-quorum:2]\nWhen should we meet?',
    id: 'poll-2',
  });
  thread.messages.push(customPoll);
  const cv1 = await ThreadsChain.createSignedNode({
    thread,
    identity: idA,
    kind: 'vote',
    text: 'VOTE:Saturday',
    revises: 'poll-2',
    id: 'vote-4',
  });
  thread.messages.push(cv1);
  const cv2 = await ThreadsChain.createSignedNode({
    thread,
    identity: idB,
    kind: 'vote',
    text: 'VOTE:Friday',
    revises: 'poll-2',
    id: 'vote-5',
  });
  thread.messages.push(cv2);

  const ver = await ThreadsChain.verifyThreadChain(thread);
  if (!ver.valid) throw new Error(`Chain invalid: ${ver.reason}`);
  const resolved = ThreadsChain.resolveRevisions(thread.messages);
  if (resolved.length !== 2) throw new Error(`Expected 2 resolved polls, got ${resolved.length}`);
  if (resolved[0].text !== 'Motion: Adopt revised community budget') throw new Error('Vote overwrote motion text');
  const vs = ThreadsChain.computeVoteSummary(resolved[0], 2);
  if (vs.yes !== 0 || vs.no !== 1 || vs.abstain !== 1 || vs.total !== 2 || !vs.quorumMet) {
    throw new Error(`Unexpected vote summary: ${JSON.stringify(vs)}`);
  }
  const cvs = ThreadsChain.computeVoteSummary(resolved[1]);
  if (cvs.isYesNoAbstain || cvs.promptText !== 'When should we meet?' || cvs.total !== 2 || !cvs.quorumMet) {
    throw new Error(`Unexpected custom poll summary: ${JSON.stringify(cvs)}`);
  }
  if (cvs.counts[0].count !== 1 || cvs.counts[1].count !== 1 || cvs.counts[2].count !== 0) {
    throw new Error(`Unexpected custom poll counts: ${JSON.stringify(cvs.counts)}`);
  }
  ok('ThreadsChain signed voting & custom polls OK');
} catch (err) {
  fail(`Signed voting unit check failed: ${err.message}`);
}

// 5d. Passphrase-encrypted backup & zero-dependency QR generator checks
try {
  const bWin = {};
  new Function('window', fs.readFileSync('core/crypto.js', 'utf8'))(bWin);
  new Function('window', fs.readFileSync('core/qr.js', 'utf8'))(bWin);
  const { ThreadsCrypto, ThreadsQR } = bWin;

  const secret = { version: 3, identity: { fingerprint: 'abcd-1234-5678' }, threads: [{ title: 'Backup Test' }] };
  const encPayload = await ThreadsCrypto.encryptJSONWithPassphrase('strong-test-pass', secret);
  if (!encPayload.encrypted || encPayload.format !== 'threads-backup-encrypted-v1') {
    throw new Error('Encrypted backup format mismatch');
  }
  const decPayload = await ThreadsCrypto.decryptJSONWithPassphrase('strong-test-pass', encPayload);
  if (decPayload.identity.fingerprint !== 'abcd-1234-5678' || decPayload.threads[0].title !== 'Backup Test') {
    throw new Error('Encrypted backup round-trip mismatch');
  }
  let wrongRejected = false;
  try {
    await ThreadsCrypto.decryptJSONWithPassphrase('wrong-pass', encPayload);
  } catch {
    wrongRejected = true;
  }
  if (!wrongRejected) throw new Error('Encrypted backup accepted wrong passphrase');
  ok('ThreadsCrypto passphrase backup round-trip & wrong-passphrase rejection OK');

  const contactUrl = 'https://max-dtu.github.io/threads/#contact=abcd-1234-5678&name=Alice';
  const transferUrl =
    'https://max-dtu.github.io/threads/#transfer=0123456789abcdef0123456789abcdef.abcdefghijklmnopqrstuvwxyz0123456789-_ABCD';
  const longBroadcastUrl = `https://max-dtu.github.io/threads/#live=${'A'.repeat(275)}`;
  for (const [label, url] of [['contact URL', contactUrl], ['transfer URL', transferUrl], ['long broadcast URL (V11-V14)', longBroadcastUrl]]) {
    const m = ThreadsQR.encodeMatrix(url);
    if (m.modules.length !== m.size || m.modules[0].length !== m.size) {
      throw new Error(`QR matrix not square for ${label}`);
    }
    // Check finder corners (0,0), (0,size-1), (size-1,0) are dark
    if (m.modules[0][0] !== 1 || m.modules[0][m.size - 1] !== 1 || m.modules[m.size - 1][0] !== 1) {
      throw new Error(`QR finder corners missing for ${label}`);
    }
    if (m.modules[1][1] !== 0 || m.modules[3][3] !== 1) {
      throw new Error(`QR top-left finder pattern invalid for ${label}`);
    }
    const svg = ThreadsQR.toSvg(url, { size: 180 });
    if (!svg.startsWith('<svg ') || !svg.endsWith('</svg>') || !svg.includes('<path d="M')) {
      throw new Error(`QR SVG output invalid for ${label}`);
    }
  }
  ok('ThreadsQR ISO matrix & SVG generation OK (contact + transfer URLs)');
} catch (err) {
  fail(`Backup/QR unit check failed: ${err.message}`);
}

// 5e. Pure headless ThreadsDomain checks (zero DOM / document required)
try {
  const dWin = {};
  new Function('window', fs.readFileSync('core/domain.js', 'utf8'))(dWin);
  const D = dWin.ThreadsDomain;
  if (!D) throw new Error('window.ThreadsDomain missing');

  // Blocking & fingerprint helpers
  if (D.normalizeFp('  ABCD-1234-EF56 ') !== 'abcd-1234-ef56') throw new Error('normalizeFp failed');
  const contactThread = {
    id: 'c1',
    title: 'Raw Title',
    isContact: true,
    contactMeta: { name: 'Alice', publicId: 'AAAA-BBBB-CCCC' },
    messages: [],
    createdAt: 100,
    updatedAt: 200,
  };
  if (D.getThreadContactFp(contactThread) !== 'aaaa-bbbb-cccc') throw new Error('getThreadContactFp failed');
  if (!D.isContactBlocked([{ fp: 'aaaa-bbbb-cccc' }], 'AAAA-BBBB-CCCC')) throw new Error('isContactBlocked failed');
  if (!D.isThreadBlocked([{ fp: 'aaaa-bbbb-cccc' }], contactThread)) throw new Error('isThreadBlocked failed');
  if (D.isThreadBlocked([], contactThread)) throw new Error('isThreadBlocked false positive');

  // Sorting & filtering
  const list = [
    { id: 't1', title: 'Alpha', pinned: false, createdAt: 10, updatedAt: 500, messages: [{ text: 'hello world' }] },
    { id: 't2', title: 'Beta', pinned: true, createdAt: 10, updatedAt: 100, messages: [{ text: 'secret', attachments: [{ name: 'receipt.pdf' }] }] },
    { id: 't3', title: 'Gamma', pinned: false, createdAt: 10, updatedAt: 900, messages: [{ text: 'notes' }] },
  ];
  const sorted = D.getSortedFilteredThreads(list, '');
  if (sorted.map((x) => x.id).join(',') !== 't2,t3,t1') throw new Error('getSortedFilteredThreads sort order wrong');
  if (D.getSortedFilteredThreads(list, 'receipt.pdf').map((x) => x.id).join(',') !== 't2') {
    throw new Error('getSortedFilteredThreads attachment filter failed');
  }
  if (D.getSortedFilteredThreads(list, 'ALPHA').map((x) => x.id).join(',') !== 't1') {
    throw new Error('getSortedFilteredThreads title filter failed');
  }
  if (D.getSortedFilteredThreads(list, 'hello').map((x) => x.id).join(',') !== 't1') {
    throw new Error('getSortedFilteredThreads message text filter failed');
  }

  // Scope, display title & public ID label
  if (D.getThreadScopeInfo(contactThread).cls !== 'is-contact') throw new Error('scope is-contact failed');
  if (D.getThreadScopeInfo({ listedOnBoard: true }).cls !== 'is-public') throw new Error('scope is-public failed');
  if (D.getThreadScopeInfo({ isGroup: true, sync: { passwordProtected: true } }).cls !== 'is-invite') {
    throw new Error('scope is-invite failed');
  }
  if (D.getThreadScopeInfo({}).cls !== 'is-private') throw new Error('scope is-private failed');
  if (D.getThreadDisplayTitle(contactThread) !== 'Alice') throw new Error('getThreadDisplayTitle contact failed');
  if (D.formatThreadPublicIdLabel({ id: '12345678-x', listingCategory: 'skills' }) !== 'service/sell 12345678') {
    throw new Error('formatThreadPublicIdLabel skills failed');
  }

  // Group member collection: owner first, removed excluded, verified leave excluded, forged leave ignored
  const ownerFp = '1111-1111-1111';
  const bobFp = '2222-2222-2222';
  const charlieFp = '3333-3333-3333';
  const daveFp = '4444-4444-4444';
  const groupThread = {
    id: 'g1',
    isGroup: true,
    ownerFp,
    groupMemberFps: [ownerFp, bobFp, charlieFp, daveFp],
    removedMemberFps: [charlieFp],
    messages: [
      { kind: 'message', author: { fingerprint: ownerFp, name: 'Owner' } },
      { kind: 'system', text: `👋 Bob (${bobFp}) left the group.`, author: { fingerprint: bobFp, name: 'Bob' } },
      { kind: 'system', text: `👋 Dave (${daveFp}) left the group.`, author: { fingerprint: bobFp, name: 'Bob' } },
    ],
  };
  const members = D.collectThreadMembers([], groupThread, ownerFp, { nameConfirmed: true, displayName: 'Owner' });
  const memberFps = members.map((m) => m.fp);
  if (!members[0] || members[0].fp !== ownerFp || !members[0].isOwner) {
    throw new Error('collectThreadMembers owner not first');
  }
  if (memberFps.includes(charlieFp)) throw new Error('collectThreadMembers included removed member');
  if (memberFps.includes(bobFp)) throw new Error('collectThreadMembers included self-departed member');
  if (!memberFps.includes(daveFp)) throw new Error('collectThreadMembers excluded member on forged leave notice');

  // Browse listing field parser (EN + AR + URL validation)
  const parsedEn = D.parseBrowseListingFields(
    'School / Organization: Al-Noor\nCity / Area: Aleppo\nEquipment Requested: Heaters\nPrice: $100\nSchool Social: javascript:alert(1)\nVillage / Town: https://example.com/village',
    'Fallback'
  );
  if (parsedEn.nameVal !== 'Al-Noor' || parsedEn.locVal !== 'Aleppo' || parsedEn.needVal !== 'Heaters' || parsedEn.priceVal !== '$100') {
    throw new Error('parseBrowseListingFields EN failed');
  }
  if (parsedEn.socialVideoUrl !== '') throw new Error('parseBrowseListingFields accepted non-http URL');
  if (parsedEn.villageGroupUrl !== 'https://example.com/village') throw new Error('parseBrowseListingFields rejected valid URL');
  const parsedAr = D.parseBrowseListingFields('اسم المدرسة: مدرسة النور\nالمدينة: إدلب\nالمعدات المطلوبة: مدافئ', 'Fallback');
  if (parsedAr.nameVal !== 'مدرسة النور' || parsedAr.locVal !== 'إدلب' || parsedAr.needVal !== 'مدافئ') {
    throw new Error('parseBrowseListingFields AR failed');
  }

  // First announcement/listing node checks
  const listingThread = {
    id: 'l1',
    listedOnBoard: true,
    listingId: 'req-1',
    listingCategory: 'donations',
    messages: [
      { id: 'sys-0', kind: 'system', text: 'notice' },
      { id: 'v-0', kind: 'vote', text: 'VOTE:Yes' },
      { id: 'rev-0', kind: 'revision', text: 'rev' },
      { id: 'm-1', kind: 'message', text: 'first real' },
      { id: 'm-2', kind: 'message', text: 'second real' },
    ],
  };
  if (!D.isFirstAnnouncementNode(listingThread, 'm-1') || D.isFirstAnnouncementNode(listingThread, 'm-2')) {
    throw new Error('isFirstAnnouncementNode failed');
  }
  if (!D.isFirstListingNode(listingThread, 'm-1') || D.isFirstListingNode(listingThread, 'sys-0')) {
    throw new Error('isFirstListingNode failed');
  }

  // Media extraction & wiki backlinks
  const mediaThread = {
    id: 'm1',
    title: 'Design Doc',
    messages: [
      {
        id: 'msg-1',
        createdAt: 1000,
        text: 'See https://example.com/page! and ![pic](media:img-1)',
        attachments: [
          { id: 'img-1', kind: 'image', name: 'pic.png' },
          { id: 'doc-1', kind: 'file', name: 'spec.pdf' },
          { id: 'aud-1', kind: 'audio', name: 'note.webm' },
        ],
      },
    ],
  };
  const media = D.collectThreadMedia(mediaThread);
  if (media.gallery.length !== 1 || media.documents.length !== 1 || media.audio.length !== 1 || media.links[0].url !== 'https://example.com/page') {
    throw new Error('collectThreadMedia failed');
  }
  const backlinkOther = { id: 'b1', title: 'Index', messages: [{ text: 'Check [[design doc]] later' }] };
  const selfLink = { id: 'm1', title: 'Design Doc', messages: [{ text: '[[Design Doc]]' }] };
  const backlinks = D.findBacklinks([selfLink, backlinkOther], mediaThread);
  if (backlinks.length !== 1 || backlinks[0].id !== 'b1') throw new Error('findBacklinks failed');

  // Attachment removal helper
  const removed = D.removeAttachmentFromMessage(mediaThread, 'msg-1', 'img-1');
  if (!removed || mediaThread.messages[0].attachments.length !== 2 || mediaThread.messages[0].text.includes('(media:img-1)')) {
    throw new Error('removeAttachmentFromMessage failed');
  }

  // Trusted voucher matcher (devices[], fingerprints[], legacy fingerprint)
  const vouchers = [
    { legalName: 'V1', devices: [{ fingerprint: 'aa11-bb22-cc33' }] },
    { legalName: 'V2', fingerprints: ['dd44-ee55-ff66'] },
    { legalName: 'V3', fingerprint: '7788-99aa-bbcc' },
  ];
  if (D.matchTrustedVoucher(vouchers, 'AA11-BB22-CC33')?.legalName !== 'V1') throw new Error('matchTrustedVoucher devices[] failed');
  if (D.matchTrustedVoucher(vouchers, 'dd44-ee55-ff66')?.legalName !== 'V2') throw new Error('matchTrustedVoucher fingerprints[] failed');
  if (D.matchTrustedVoucher(vouchers, '7788-99AA-BBCC')?.legalName !== 'V3') throw new Error('matchTrustedVoucher legacy fingerprint failed');
  if (D.matchTrustedVoucher(vouchers, '0000-0000-0000') !== null) throw new Error('matchTrustedVoucher false positive');

  // Fund / Ledger view model
  const fundThread = {
    verifiable: true,
    fundGoal: { amount: 1000, currency: 'USD' },
    messages: [
      { id: 'l1', index: 1, kind: 'ledger', ledger: { direction: 'in', amount: 400, currency: 'USD', ref: 'REF-1111' }, attachments: [] },
      { id: 'l2', index: 2, kind: 'ledger', ledger: { direction: 'out', amount: 100, currency: 'USD', ref: '' }, attachments: [{ kind: 'image', id: 'r1' }] },
    ],
  };
  const fvm = D.computeFundViewModel(fundThread, [{ currency: 'USD', totalIn: 400, totalOut: 100, balance: 300, count: 2 }], { filter: 'receipts', highlightRef: 'ref-1111' });
  if (fvm.pct !== 40 || !fvm.lookupMatch || fvm.lookupMatch.id !== 'l1' || fvm.filtered.length !== 1 || fvm.filtered[0].id !== 'l2') {
    throw new Error('computeFundViewModel failed');
  }

  // Backup & Transfer logic
  const nowMs = 100 * 24 * 60 * 60 * 1000;
  if (D.formatBackupAge(0, nowMs) !== 'Never') throw new Error('formatBackupAge Never failed');
  if (D.formatBackupAge(nowMs - 5 * 60 * 1000, nowMs) !== 'Just now') throw new Error('formatBackupAge Just now failed');
  if (D.formatBackupAge(nowMs - 2 * 24 * 60 * 60 * 1000, nowMs) !== '2d ago') throw new Error('formatBackupAge 2d ago failed');
  const rem = D.computeBackupReminderState({ threads: [{ id: 'x', messages: [{ text: 'hi' }], updatedAt: nowMs }], lastBackupAt: 0, nowMs });
  if (!rem.showReminder || !rem.isWarn) throw new Error('computeBackupReminderState failed');
  const remSandbox = D.computeBackupReminderState({ threads: [{ id: 'sb', isSandbox: true, messages: [{ text: 'hi' }] }], lastBackupAt: 0, nowMs });
  if (remSandbox.showReminder) throw new Error('computeBackupReminderState showed for sandbox only');
  const tc = D.parseTransferCode('https://example.com/#transfer=0123456789abcdef0123456789abcdef.abcdefghijklmnopqrstuvwxyz');
  if (!tc || tc.transferId !== '0123456789abcdef0123456789abcdef') throw new Error('parseTransferCode failed');
  if (D.parseTransferCode('bad-code') !== null) throw new Error('parseTransferCode false positive');
  const sanThreads = D.sanitizeBackupThreads([{ title: 'T', messages: [{ text: 'ok' }, null] }], '#000', () => 'gen-1', 123);
  if (sanThreads.length !== 1 || sanThreads[0].messages.length !== 1 || sanThreads[0].id !== 'gen-1') throw new Error('sanitizeBackupThreads failed');
  const sanBlk = D.sanitizeBlockedContacts(['AAAA-BBBB-CCCC', { fp: 'aaaa-bbbb-cccc', name: 'Dup' }, { fp: '1111-2222-3333', name: 'Two' }], 999);
  if (sanBlk.length !== 2 || sanBlk[0].fp !== 'aaaa-bbbb-cccc') throw new Error('sanitizeBlockedContacts failed');

  // Device UA parser & support helpers
  const uaParsed = D.parseUserAgentSummary('Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) Safari/604.1');
  if (uaParsed.model !== 'iPhone' || uaParsed.os !== 'iOS 18.2' || uaParsed.browser !== 'Safari') {
    throw new Error('parseUserAgentSummary failed');
  }
  const vFpsDevices = D.extractVoucherFingerprints({ devices: [{ fingerprint: 'AABB-1122-3344' }, { fingerprint: 'bad' }, { fingerprint: 'aabb-1122-3344' }] });
  const vFpsLegacy = D.extractVoucherFingerprints({ fingerprints: ['1111-2222-3333', 'AABB-1122-3344', 'bad'] });
  const vFpsSingle = D.extractVoucherFingerprints({ fingerprint: 'CCDD-5566-7788' });
  if (vFpsDevices.join(',') !== 'aabb-1122-3344' || vFpsLegacy.join(',') !== '1111-2222-3333,aabb-1122-3344' || vFpsSingle.join(',') !== 'ccdd-5566-7788') {
    throw new Error('extractVoucherFingerprints failed');
  }
  const fbTxt = D.formatFeedbackText({ kind: 'feature', userText: 'Darker mode', includeDiag: true, diagText: 'v344' });
  if (!fbTxt.startsWith('[Feature Request]') || !fbTxt.includes('v344')) throw new Error('formatFeedbackText failed');

  // Browse listing content check & payload builders
  if (D.hasMinimumListingContent('Title: \nDetails: short', 15)) throw new Error('hasMinimumListingContent accepted too short');
  if (!D.hasMinimumListingContent('Title: School Heaters\nDetails: Need 10 heaters in Aleppo', 15)) throw new Error('hasMinimumListingContent rejected valid');
  const builtPayload = D.buildBrowseListingPayload({
    thread: { id: 'abcd1234-xyz', title: 'Heaters', listingCategory: 'equipment', messages: [{ nodeHash: 'h1' }], anchors: [] },
    firstText: 'School / Organization: Al-Noor\nCity / Area: Aleppo\nEquipment Requested: 10 Heaters',
    identity: { displayName: 'Ahmad', fingerprint: '1111-2222-3333' },
    today: '2026-12-26',
  });
  if (builtPayload.en.title !== 'Al-Noor' || builtPayload.en.location !== 'Aleppo' || builtPayload.tipHash !== 'h1') {
    throw new Error('buildBrowseListingPayload failed');
  }
  const revPayload = D.buildRevisedListingPayload({
    thread: { id: 'abcd1234-xyz', listingId: 'L1', title: 'Heaters', listingCategory: 'equipment', messages: [{ nodeHash: 'h2' }] },
    existing: { vouched: true, vouchedBy: 'Imam', createdAt: '2026-12-01' },
    newText: 'School / Organization: Al-Noor Updated\nCity / Area: Idlib',
    identity: { displayName: 'Ahmad', fingerprint: '1111-2222-3333' },
    today: '2026-12-26',
  });
  if (!revPayload.vouched || revPayload.vouchedBy !== 'Imam' || revPayload.en.title !== 'Al-Noor Updated' || revPayload.tipHash !== 'h2') {
    throw new Error('buildRevisedListingPayload failed');
  }

  // Sandboxed website embeds & offline mini-apps parsers
  const yt = D.normalizeEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  if (!yt || yt.embedUrl !== 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ' || yt.provider !== 'youtube' || yt.isShort !== false) {
    throw new Error('YouTube embed normalize failed');
  }
  const ytShort = D.normalizeEmbedUrl('https://youtube.com/shorts/rXM6_AiisB4');
  if (!ytShort || ytShort.embedUrl !== 'https://www.youtube-nocookie.com/embed/rXM6_AiisB4' || !ytShort.isShort || ytShort.provider !== 'youtube') {
    throw new Error('YouTube Short normalize failed');
  }
  const bareYt = D.classifyBareLink('https://youtube.com/shorts/rXM6_AiisB4');
  if (!bareYt || bareYt.kind !== 'video' || bareYt.title !== 'YouTube Short' || bareYt.height !== 460) {
    throw new Error('classifyBareLink YouTube Short failed');
  }
  const bareSite = D.classifyBareLink('https://tafsir.app/al-fatiha/1');
  if (!bareSite || bareSite.kind !== 'link' || bareSite.host !== 'tafsir.app' || !bareSite.subtitle.includes('tafsir.app/al-fatiha/1')) {
    throw new Error('classifyBareLink site failed');
  }
  const vm = D.normalizeEmbedUrl('https://vimeo.com/12345678');
  if (!vm || vm.embedUrl !== 'https://player.vimeo.com/video/12345678') throw new Error('Vimeo embed normalize failed');
  if (D.normalizeEmbedUrl('javascript:alert(1)') !== null || D.normalizeEmbedUrl('data:text/html,<script>') !== null) {
    throw new Error('normalizeEmbedUrl accepted unsafe protocol');
  }
  const parsedEmbed = D.parseEmbedBlock('url: https://example.com/app\ntitle: Demo\nheight: 9999');
  if (!parsedEmbed || parsedEmbed.title !== 'Demo' || parsedEmbed.height !== 900) throw new Error('parseEmbedBlock failed');
  const parsedApp = D.parseMiniAppBlock('<!-- title: Calc -->\n<!-- height: 250 -->\n<button>Hi</button>');
  if (parsedApp.title !== 'Calc' || parsedApp.height !== 250 || !parsedApp.srcdoc.includes('<!doctype html>')) {
    throw new Error('parseMiniAppBlock failed');
  }

  // Built-in showcase mini-apps catalog (headless, zero DOM globals)
  new Function('window', fs.readFileSync('core/mini-apps.js', 'utf8'))(dWin);
  const MA = dWin.ThreadsMiniApps;
  if (!MA || !Array.isArray(MA.LIST) || MA.LIST.length < 2) {
    throw new Error('ThreadsMiniApps catalog missing');
  }
  for (const item of MA.LIST) {
    const md = item.getMarkdown();
    if (!md.startsWith('```app\n') || !md.endsWith('\n```')) {
      throw new Error(`Mini-app "${item.id}" did not return fenced app block`);
    }
    const inner = md.replace(/^```app\n/, '').replace(/\n```$/, '');
    const parsed = D.parseMiniAppBlock(inner);
    if (!parsed || !parsed.title || !parsed.srcdoc.includes('<!doctype html>')) {
      throw new Error(`Mini-app "${item.id}" failed parseMiniAppBlock`);
    }
  }

  // Broadcast Channel scope & Custom Template pure helpers
  const bcOwnerScope = D.getThreadScopeInfo({ isBroadcast: true, color: '#f59e0b' });
  const bcSubScope = D.getThreadScopeInfo({ isBroadcast: true, sync: { readOnly: true } });
  if (bcOwnerScope.cls !== 'scope-broadcast' || !bcOwnerScope.label.includes('Broadcast')) {
    throw new Error('getThreadScopeInfo broadcast owner failed');
  }
  if (!bcSubScope.label.includes('Read-only')) {
    throw new Error('getThreadScopeInfo broadcast subscriber failed');
  }
  const builtTpl = D.buildCustomTemplateFromThread(
    {
      title: 'Weekly Study',
      color: '#10b981',
      verifiable: false,
      messages: [
        { kind: 'message', text: '# Week 1 Agenda' },
        { kind: 'system', text: 'ignore me' },
        { kind: 'message', text: '- [ ] Read chapter 2' },
      ],
    },
    'My Study Pack',
    'Reusable study thread',
    'custom-1',
    12345
  );
  if (
    builtTpl.id !== 'custom-1' ||
    builtTpl.name !== 'My Study Pack' ||
    builtTpl.seedMessages.length !== 2 ||
    !builtTpl.custom
  ) {
    throw new Error('buildCustomTemplateFromThread failed');
  }
  const sanTpls = D.sanitizeCustomTemplates([
    builtTpl,
    builtTpl, // duplicate id dropped
    { id: '', name: 'Bad' },
  ]);
  if (sanTpls.length !== 1 || sanTpls[0].seedMessages.length !== 2) {
    throw new Error('sanitizeCustomTemplates failed');
  }

  // Ephemeral View-Once & Disappearing helpers
  const voMeta = D.parseEphemeralMeta({ text: '[view-once]\nSecret 1234' });
  if (!voMeta.viewOnce || voMeta.cleanText !== 'Secret 1234') {
    throw new Error('parseEphemeralMeta view-once failed');
  }
  const expMeta = D.parseEphemeralMeta({ text: '[expires:5000]\nTemp note' });
  if (expMeta.expiresAt !== 5000 || expMeta.cleanText !== 'Temp note') {
    throw new Error('parseEphemeralMeta expires failed');
  }
  if (!D.isMessageExpired({ kind: 'message', text: '[expires:100]\nhi', createdAt: 50 }, {}, 200)) {
    throw new Error('isMessageExpired failed for explicit expiresAt');
  }
  if (!D.isMessageExpired({ kind: 'message', text: 'hi', createdAt: 100 }, { disappearAfterMs: 500 }, 700)) {
    throw new Error('isMessageExpired failed for thread disappearAfterMs');
  }
  if (D.isMessageExpired({ kind: 'message', text: 'hi', createdAt: 100 }, { disappearAfterMs: 500 }, 400)) {
    throw new Error('isMessageExpired false positive');
  }
  if (D.formatDisappearLabel(0) !== 'Off' || D.formatDisappearLabel(86400000) !== '24h' || D.formatDisappearLabel(604800000) !== '7d') {
    throw new Error('formatDisappearLabel failed');
  }
  if (!D.getMessagePreviewText({ text: '[view-once]\nTop secret' }).includes('View-once')) {
    throw new Error('getMessagePreviewText leaked view-once plaintext');
  }

  // Social growth helpers (Discover Channels + Reactions + Share Post)
  const { item: chItem } = D.buildDiscoverChannelListing({
    thread: { id: 'bc-12345678', title: 'Daily English' },
    liveLink: 'https://max-dtu.github.io/threads/#live=abc',
    topic: 'learning',
    description: '1 deck a day',
    creatorName: 'Alice',
    creatorFp: 'AAAA-BBBB-CCCC',
    today: '2026-12-26',
  });
  if (chItem.category !== 'channel' || chItem.channelTopic !== 'learning' || chItem.en.title !== 'Daily English') {
    throw new Error('buildDiscoverChannelListing failed');
  }
  const r1 = D.mergeReactionIntoCounts({}, {}, { msgId: 'm1', emoji: '🔥', senderFp: 'AAAA-BBBB-CCCC', toggle: true });
  const r2 = D.mergeReactionIntoCounts(r1.reactionCounts, r1.reactionSenders, { msgId: 'm1', emoji: '🔥', senderFp: 'aaaa-bbbb-cccc', toggle: false });
  const r3 = D.mergeReactionIntoCounts(r2.reactionCounts, r2.reactionSenders, { msgId: 'm1', emoji: '🔥', senderFp: '1111-2222-3333', toggle: false });
  const r4 = D.mergeReactionIntoCounts(r3.reactionCounts, r3.reactionSenders, { msgId: 'm1', emoji: '🔥', senderFp: '1111-2222-3333', toggle: true });
  if (r1.reactionCounts.m1['🔥'] !== 1 || r2.reactionCounts.m1['🔥'] !== 1 || r3.reactionCounts.m1['🔥'] !== 2 || r4.reactionCounts.m1['🔥'] !== 1) {
    throw new Error('mergeReactionIntoCounts dedupe/toggle failed');
  }
  const teaser = D.buildBroadcastPostShareText({
    channelTitle: 'Daily English',
    postText: '[expires:99999]\nToday phrase: Sounds like a plan!',
    liveLink: 'https://max-dtu.github.io/threads/#live=xyz',
  });
  if (!teaser.includes('Daily English') || !teaser.includes('#live=xyz') || teaser.includes('expires:')) {
    throw new Error('buildBroadcastPostShareText failed');
  }

  // Opus SDP voice quality tuner
  const rawSdp = [
    'v=0',
    'm=audio 9 UDP/TLS/RTP/SAVPF 111',
    'a=rtpmap:111 opus/48000/2',
    'a=fmtp:111 minptime=10;useinbandfec=1',
  ].join('\r\n');
  const tunedSdp = D.optimizeAudioSdp(rawSdp);
  const tunedAgain = D.optimizeAudioSdp(tunedSdp);
  for (const param of ['minptime=10', 'useinbandfec=1', 'usedtx=1', 'stereo=0', 'sprop-stereo=0', 'maxaveragebitrate=32000']) {
    if (!tunedSdp.includes(param)) throw new Error(`optimizeAudioSdp missing ${param}`);
  }
  if (tunedSdp !== tunedAgain) throw new Error('optimizeAudioSdp is not idempotent');
  const pcmuSdp = 'v=0\r\nm=audio 9 RTP/AVP 0\r\na=rtpmap:0 PCMU/8000';
  if (D.optimizeAudioSdp(pcmuSdp) !== pcmuSdp) throw new Error('optimizeAudioSdp mutated non-Opus SDP');
  const termOut = D.formatMessageForTerminal('Check:\n```embed\nhttps://example.com\n```\n```app\n<!-- title: Calc -->\n<p>1</p>\n```');
  if (!termOut.includes('[Embed: example.com') || !termOut.includes('[Mini-App: Calc')) {
    throw new Error(`formatMessageForTerminal failed: ${termOut}`);
  }
  const mdSample = 'Intro\n![d.png](media:abc-123) and ![e.png](media:def-456)\nPlain line';
  if (D.extractMediaIdAtCursor(mdSample, 2) !== null) throw new Error('extractMediaIdAtCursor should return null on plain line');
  if (D.extractMediaIdAtCursor(mdSample, mdSample.indexOf('abc-123')) !== 'abc-123') throw new Error('extractMediaIdAtCursor failed on first inline image');
  if (D.extractMediaIdAtCursor(mdSample, mdSample.indexOf('def-456')) !== 'def-456') throw new Error('extractMediaIdAtCursor failed on second inline image');
  if (D.extractMediaIdAtCursor(mdSample, mdSample.indexOf(' and ')) !== 'abc-123') throw new Error('extractMediaIdAtCursor failed line fallback');
  if (D.extractMediaIdAtCursor(mdSample, mdSample.indexOf('Plain line')) !== null) throw new Error('extractMediaIdAtCursor should return null on last plain line');
  if (D.classifyMediaByNameOrMime('photo.PNG', '') !== 'image') throw new Error('classifyMedia png failed');
  if (D.classifyMediaByNameOrMime('clip.mp4', '') !== 'video') throw new Error('classifyMedia mp4 failed');
  if (D.classifyMediaByNameOrMime('note.mp3', '') !== 'audio') throw new Error('classifyMedia mp3 failed');
  if (D.classifyMediaByNameOrMime('spec.pdf', '') !== 'pdf') throw new Error('classifyMedia pdf failed');
  if (D.classifyMediaByNameOrMime('readme.txt', '') !== 'text') throw new Error('classifyMedia txt failed');
  if (D.classifyMediaByNameOrMime('archive.zip', '') !== 'file') throw new Error('classifyMedia zip failed');
  if (D.formatInlineMediaMarkdown('photo.png', 'id1', { mediaType: 'image', dimTag: '|100x50 (2:1)' }) !== '![photo.png|100x50 (2:1)](media:id1)') throw new Error('formatInlineMediaMarkdown image failed');
  if (D.formatInlineMediaMarkdown('clip.mp4', 'id2', { mediaType: 'video' }) !== '![clip.mp4](media:id2)') throw new Error('formatInlineMediaMarkdown video failed');
  if (D.formatInlineMediaMarkdown('spec.pdf', 'id3', { mediaType: 'pdf' }) !== '[spec.pdf](media:id3)') throw new Error('formatInlineMediaMarkdown pdf failed');
  const codeSrc = D.buildCodeCellSrcdoc('console.log("</script>")', 'run-1');
  if (!codeSrc.includes("default-src 'none'") || !codeSrc.includes('\\u003c/script') || !codeSrc.includes('run-1')) {
    throw new Error('buildCodeCellSrcdoc CSP or escaping failed');
  }
  const csvOut = D.buildPollResultsCsv('CS 101, Fall', 'Are you "here"?', {
    voters: [{ name: 'Alice, A', fingerprint: 'aaaa-bbbb-cccc', choice: 'Present', votedAt: 1700000000000, nodeHash: 'hash1' }],
    counts: [{ label: 'Present', count: 1, pct: 100 }],
  });
  if (!csvOut.includes('"CS 101, Fall"') || !csvOut.includes('"Are you ""here""?"') || !csvOut.includes('Present,1,100%')) {
    throw new Error(`buildPollResultsCsv escaping/format failed: ${csvOut}`);
  }
  const pack = D.buildClassroomPackSpec('Math 201', 'Prof. Ada', '1111-2222-3333');
  const lecturesSpec = Array.isArray(pack) ? pack.find((p) => p.role === 'lectures') : null;
  const qaSpec = Array.isArray(pack) ? pack.find((p) => p.role === 'qa') : null;
  if (
    !Array.isArray(pack) ||
    pack.length !== 3 ||
    !pack[0].isBroadcast ||
    !lecturesSpec ||
    !lecturesSpec.isBroadcast ||
    !lecturesSpec.verifiable ||
    !Array.isArray(lecturesSpec.starterMessages) ||
    lecturesSpec.starterMessages.length !== 2 ||
    !String(lecturesSpec.starterMessages[1].text || '').includes('1111-2222-3333') ||
    !qaSpec ||
    qaSpec.collabMode !== 'append'
  ) {
    throw new Error('buildClassroomPackSpec returned unexpected structure');
  }
  const cleanStudy = D.sanitizeStudyAnnotations({
    t1: {
      m1: {
        highlights: [
          { id: 'h1', quote: 'important formula', occurrence: 0, color: 'yellow', note: 'Check edge case', createdAt: 10 },
          { id: 'h2', quote: '   ', color: 'pink' },
          { id: 'h3', quote: 'bad color', occurrence: -2, color: 'neon' },
        ],
        note: 'Ask TA about step 3',
        status: 'review',
        updatedAt: 20,
      },
      emptyMsg: { highlights: [], note: '   ', status: 'bogus' },
      __sheet__: {
        sheet: '# My Exam Sheet\n\nO(n log n)',
        tabs: [
          { id: 'tab1', title: 'Formulas', content: '$E = mc^2$', updatedAt: 31 },
          { id: 'cheatsheet', title: 'Reserved', content: 'skip', updatedAt: 32 },
        ],
        updatedAt: 30,
      },
    },
    emptyThread: { __sheet__: { sheet: '   ', updatedAt: 10 } },
    tabsOnlyThread: {
      __sheet__: {
        sheet: '',
        tabs: [{ id: 'tA', title: 'Scratch', content: 'hello', updatedAt: 11 }],
        updatedAt: 11,
      },
    },
  });
  if (
    !cleanStudy.t1 ||
    !cleanStudy.t1.m1 ||
    !cleanStudy.t1.__sheet__ ||
    !cleanStudy.t1.__sheet__.sheet.includes('My Exam Sheet') ||
    !Array.isArray(cleanStudy.t1.__sheet__.tabs) ||
    cleanStudy.t1.__sheet__.tabs.length !== 1 ||
    cleanStudy.t1.__sheet__.tabs[0].id !== 'tab1' ||
    !cleanStudy.tabsOnlyThread ||
    !cleanStudy.tabsOnlyThread.__sheet__ ||
    cleanStudy.tabsOnlyThread.__sheet__.tabs.length !== 1 ||
    cleanStudy.t1.emptyMsg ||
    cleanStudy.emptyThread ||
    cleanStudy.t1.m1.highlights.length !== 2 ||
    cleanStudy.t1.m1.highlights[0].note !== 'Check edge case' ||
    cleanStudy.t1.m1.highlights[1].color !== 'yellow' ||
    cleanStudy.t1.m1.highlights[1].occurrence !== 0 ||
    !D.hasStudyAnnotation(cleanStudy.t1.m1) ||
    !D.matchesStudyFilter(cleanStudy.t1.m1, 'review') ||
    !D.matchesStudyFilter(cleanStudy.t1.m1, 'annotated') ||
    !D.matchesStudyFilter({ highlights: [], note: '', status: 'mastered' }, 'mastered') ||
    D.matchesStudyFilter({ highlights: [], note: '', status: 'mastered' }, 'review')
  ) {
    throw new Error(`Study annotation domain helpers failed: ${JSON.stringify(cleanStudy)}`);
  }
  const outlineSample = '# Title\n```js\n# not a heading\n```\n## Sub **Heading**\n### Details';
  const outline = D.extractDocOutline(outlineSample);
  if (outline.length !== 3 || outline[0].text !== 'Title' || outline[1].level !== 2 || outline[1].text !== 'Sub Heading') {
    throw new Error(`extractDocOutline failed: ${JSON.stringify(outline)}`);
  }
  const docStats = D.computeDocStats('Hello world\n```js\nconst x = 1;\n```\n![img](media:abc)\nAnother **sentence** here.');
  if (docStats.words !== 5 || docStats.readingMinutes !== 1 || docStats.chars < 20) {
    throw new Error(`computeDocStats failed: ${JSON.stringify(docStats)}`);
  }
  const sheetMd = D.buildStudySheetMarkdown('CS 101', [
    { id: 'm1', text: '# Lecture 1\nBody' },
    { id: 'm2', text: '# Lecture 2\nBody' },
  ], {
    __sheet__: { sheet: '', colorLabels: { yellow: 'Theorem', pink: '  Midterm  ' } },
    m1: { highlights: [{ id: 'h1', quote: 'Big-O rule', color: 'yellow' }, { id: 'h2', quote: 'Proof sketch', color: 'note', note: 'Double check step 2' }], note: 'Check theorem', status: 'mastered' },
    m2: { highlights: [], note: 'Review proof', status: 'review' },
  });
  if (!sheetMd.includes('1 / 2 Understood') || !sheetMd.includes('Big-O rule') || !sheetMd.includes('**[Theorem]**') || !sheetMd.includes('**[Note]** Proof sketch') || sheetMd.indexOf('Lecture 2') > sheetMd.indexOf('Lecture 1')) {
    throw new Error(`buildStudySheetMarkdown failed: ${sheetMd}`);
  }
  const cleanLabels = D.sanitizeStudyHighlightLabels({ yellow: 'Key Idea', green: 'Formula', blue: 'x'.repeat(40), pink: '' });
  if (cleanLabels.yellow || cleanLabels.green !== 'Formula' || cleanLabels.blue.length !== 28 || cleanLabels.pink) {
    throw new Error(`sanitizeStudyHighlightLabels failed: ${JSON.stringify(cleanLabels)}`);
  }
  const resolvedLabels = D.resolveStudyHighlightLabels(cleanLabels);
  if (resolvedLabels.yellow !== D.DEFAULT_STUDY_HIGHLIGHT_LABELS.yellow || resolvedLabels.green !== 'Formula' || resolvedLabels.pink !== D.DEFAULT_STUDY_HIGHLIGHT_LABELS.pink) {
    throw new Error(`resolveStudyHighlightLabels failed: ${JSON.stringify(resolvedLabels)}`);
  }
  const sanitizedStudy = D.sanitizeStudyAnnotations({
    th1: {
      __sheet__: { sheet: '', colorLabels: { green: 'Formula' } },
      m1: { highlights: [{ id: 'n1', quote: 'Check later', color: 'note', note: 'Watch video' }] },
    },
  });
  if (
    !sanitizedStudy.th1 ||
    !sanitizedStudy.th1.__sheet__ ||
    sanitizedStudy.th1.__sheet__.colorLabels.green !== 'Formula' ||
    sanitizedStudy.th1.m1.highlights[0].color !== 'note'
  ) {
    throw new Error(`sanitizeStudyAnnotations failed to preserve colorLabels/note color: ${JSON.stringify(sanitizedStudy)}`);
  }
  const srs1 = D.computeNextSrsState(null, 'good', 1000);
  const srs2 = D.computeNextSrsState(srs1, 'good', 2000);
  const srs3 = D.computeNextSrsState(srs2, 'again', 3000);
  if (srs1.box !== 1 || srs2.box !== 2 || srs3.box !== 1 || srs3.nextDue !== 3000 + 600000) {
    throw new Error(`computeNextSrsState failed: ${JSON.stringify({ srs1, srs2, srs3 })}`);
  }
  const srsSan = D.sanitizeStudyAnnotations({ th1: { __sheet__: { sheet: '', srs: { 'm1:h1': srs2 } } } });
  if (!srsSan.th1 || !srsSan.th1.__sheet__ || srsSan.th1.__sheet__.srs['m1:h1'].box !== 2) {
    throw new Error(`sanitizeStudyAnnotations failed to preserve srs: ${JSON.stringify(srsSan)}`);
  }
  const srsOrder = D.orderStudyFlashcardsBySrs(
    [{ id: 'c1' }, { id: 'c2' }],
    { c1: { box: 2, nextDue: 100000, reps: 2 } },
    50000
  );
  if (srsOrder.dueCount !== 1 || srsOrder.dueCards[0].id !== 'c2') {
    throw new Error(`orderStudyFlashcardsBySrs failed: ${JSON.stringify(srsOrder)}`);
  }
  const nbHits = D.searchStudyNotebook(
    [{ id: 'm1', text: '# Lec 1' }],
    {
      __sheet__: { sheet: 'Merge sort O(n log n)', tabs: [{ id: 't1', title: 'Week 8', content: 'Sorting recap' }] },
      m1: { highlights: [{ id: 'h1', quote: 'Divide and conquer', color: 'yellow', note: 'Exam proof' }] },
    },
    'sort'
  );
  const hlHits = D.searchStudyNotebook(
    [{ id: 'm1', text: '# Lec 1' }],
    { m1: { highlights: [{ id: 'h1', quote: 'Divide and conquer', color: 'yellow', note: 'Exam proof' }] } },
    'proof'
  );
  if (nbHits.length !== 2 || hlHits.length !== 1 || hlHits[0].kind !== 'highlight') {
    throw new Error(`searchStudyNotebook failed: ${JSON.stringify({ nbHits, hlHits })}`);
  }
  const fc = D.buildStudyFlashcards([
    { id: 'm1', text: '# Lecture 1' },
    { id: 'm2', text: '# Lecture 2' },
  ], {
    m1: { highlights: [{ id: 'h1', quote: 'Big-O rule', color: 'yellow', note: 'O(n log n) merge sort' }], note: 'Check theorem', status: 'mastered' },
    m2: { highlights: [], note: 'Review proof', status: 'review' },
  });
  if (fc.length !== 2 || fc[0].front !== 'Lecture 2' || fc[1].front !== 'Big-O rule' || fc[1].back !== 'O(n log n) merge sort') {
    throw new Error(`buildStudyFlashcards failed: ${JSON.stringify(fc)}`);
  }
  if (D.sanitizeAvatarColor('#10B981') !== '#10b981' || D.sanitizeAvatarColor('url(x)') !== null || D.sanitizeAvatarColor('#123') !== null) {
    throw new Error('sanitizeAvatarColor validation failed');
  }
  if (D.sanitizeThreadAvatar({ kind: 'emoji', value: ' 📚 ' })?.value !== '📚') {
    throw new Error('sanitizeThreadAvatar emoji failed');
  }
  if (!D.sanitizeThreadAvatar({ kind: 'image', dataUrl: 'data:image/png;base64,iVBORw0KGgo=' })) {
    throw new Error('sanitizeThreadAvatar valid PNG failed');
  }
  if (D.sanitizeThreadAvatar({ kind: 'image', dataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }) !== null) {
    throw new Error('sanitizeThreadAvatar must reject SVG');
  }
  if (D.sanitizeThreadAvatar({ kind: 'image', dataUrl: 'javascript:alert(1)' }) !== null) {
    throw new Error('sanitizeThreadAvatar must reject javascript URL');
  }
  if (D.sanitizeThreadAvatar({ kind: 'image', dataUrl: 'data:image/jpeg;base64,' + 'A'.repeat(80001) }) !== null) {
    throw new Error('sanitizeThreadAvatar must reject oversized image');
  }
  const avatarCases = [
    ['📚 Course 101', '📚 Course 101'],
    ['📚 Course 101 — Lecture Notes', '📚 Course 101'],
    ['💬 CS — Q&A & Live Polls', '💬 CS Q&A'],
    ['Community Relief Fund', 'Community Relief'],
    ['Sandbox', 'Sandbox'],
    ['📚', '📚'],
    ['', '#'],
  ];
  for (const [inp, exp] of avatarCases) {
    const got = D.getAvatarLabel(inp);
    if (got !== exp) throw new Error(`getAvatarLabel(${JSON.stringify(inp)}) => ${JSON.stringify(got)}, expected ${JSON.stringify(exp)}`);
  }

  ok('ThreadsDomain headless logic checks OK (zero DOM required)');
} catch (err) {
  fail(`ThreadsDomain unit check failed: ${err.message}`);
}

// 5f. Pure headless ThreadsBoardLogic & ThreadsIntrosLogic checks (zero DOM required)
try {
  const bWin = {};
  new Function('window', fs.readFileSync('core/board-logic.js', 'utf8'))(bWin);
  const B = bWin.ThreadsBoardLogic;
  if (!B) throw new Error('window.ThreadsBoardLogic missing');

  const merged = B.mergeById([{ id: 'a' }, { id: 'b' }], [{ id: 'b' }, { id: 'c' }]);
  if (merged.map((x) => x.id).join(',') !== 'a,b,c') throw new Error('mergeById failed');
  const reqs = [
    { id: 'r1', category: 'equipment', status: 'open', voucherFingerprint: 'fp-1', en: { title: 'Books', location: 'Aleppo', need: 'Books', summary: 's' } },
    { id: 'r2', category: 'skills', status: 'delivered', voucherFingerprint: 'fp-1', en: { title: 'Tutor', location: 'Homs', need: 'Arabic', summary: 'online' } },
    { id: 'r3', category: 'other', status: 'in_progress', voucherFingerprint: 'fp-2', en: { title: 'Club', location: 'Idlib', need: 'Meetup', summary: 'sat' } },
  ];
  const reqsWithChannel = [
    ...reqs,
    { id: 'ch1', category: 'channel', status: 'open', en: { title: 'Daily English', location: 'Alice', summary: 'deck' } },
  ];
  if (B.filterSectionRequests(reqsWithChannel, 'donations').some((r) => r.id === 'ch1')) {
    throw new Error('channel leaked into donations section');
  }
  if (B.filterSectionRequests(reqsWithChannel, 'other').some((r) => r.id === 'ch1')) {
    throw new Error('channel leaked into other section');
  }
  if (B.filterSectionRequests(reqsWithChannel, 'channels').length !== 1) {
    throw new Error('filterSectionRequests channels failed');
  }
  const st = B.computeBoardStats(reqs);
  if (st.open !== 1 || st.in_progress !== 1 || st.delivered !== 1) throw new Error('computeBoardStats failed');
  if (B.filterBoardRequests(reqs, { activeSection: 'teachers' }).map((x) => x.id).join(',') !== 'r2') throw new Error('filterBoardRequests teachers failed');
  if (B.filterBoardRequests(reqs, { activeSection: 'other' }).map((x) => x.id).join(',') !== 'r3') throw new Error('filterBoardRequests other failed');
  if (B.filterBoardRequests(reqs, { activeSection: 'donations' }).map((x) => x.id).join(',') !== 'r1') throw new Error('filterBoardRequests donations failed');
  if (B.getVoucherDeliveredCount(reqs, 'fp-1') !== 1) throw new Error('getVoucherDeliveredCount failed');
  const cleaned = B.cleanCardSummary('Title / Topic: Books Location: Aleppo Details: 20 math books', { title: 'Books', location: 'Aleppo', need: '' });
  if (cleaned !== 'Details: 20 math books') throw new Error(`cleanCardSummary unexpected: ${cleaned}`);
  const devMap = new Map([['fp-dev', { github: 'alice', name: 'Alice' }]]);
  if (B.resolveDevInfo(devMap, {}, 'fp-dev')?.github !== 'alice') throw new Error('resolveDevInfo failed');
  if (B.buildStatusMilestone('delivered', '', '2026-12-26').date !== '2026-12-26') throw new Error('buildStatusMilestone failed');

  const iWin = {};
  new Function('window', fs.readFileSync('core/intros-logic.js', 'utf8'))(iWin);
  const I = iWin.ThreadsIntrosLogic;
  if (!I) throw new Error('window.ThreadsIntrosLogic missing');

  const profiles = [
    { id: 'p1', gender: 'men', countryCode: 'SY', city: 'Aleppo', waliConfirmed: true, waliFingerprint: 'w1', coordinatorConfirmed: true, coordinatorFingerprint: 'c1', en: { name: 'Karim', location: 'Aleppo, SY' } },
    { id: 'p2', gender: 'women', countryCode: 'DE', city: 'Berlin', waliConfirmed: true, waliFingerprint: 'w2', coordinatorConfirmed: false, coordinatorFingerprint: '', en: { name: 'Unverified', location: 'Berlin, DE' } },
    { id: 'p3', gender: 'women', countryCode: 'SY', city: 'Damascus', waliConfirmed: true, waliFingerprint: 'w3', coordinatorConfirmed: true, coordinatorFingerprint: 'c3', en: { name: 'Sara', location: 'Damascus, SY' } },
  ];
  if (!I.isVerifiedIntroProfile(profiles[0]) || I.isVerifiedIntroProfile(profiles[1])) throw new Error('isVerifiedIntroProfile failed');
  const countries = I.getAvailableCountries(profiles, 'en', (code) => code);
  if (countries.length !== 1 || countries[0].code !== 'SY') throw new Error('getAvailableCountries failed');
  const cities = I.getAvailableCities(profiles, 'SY', 'en');
  if (cities.join(',') !== 'Aleppo,Damascus') throw new Error('getAvailableCities failed');
  const filteredIntros = I.filterIntroProfiles(profiles, { genderFilter: 'women', countryFilter: 'SY', cityFilter: 'damascus', lang: 'en', getCountryNameFn: (c) => c });
  if (filteredIntros.length !== 1 || filteredIntros[0].id !== 'p3') throw new Error('filterIntroProfiles failed');

  ok('ThreadsBoardLogic & ThreadsIntrosLogic headless checks OK (zero DOM required)');
} catch (err) {
  fail(`Board/Intros logic check failed: ${err.message}`);
}

// 5g. Codebase-Wide Logic-Purity Guardrail (0 DOM / UI calls in pure logic modules)
{
  const PURE_LOGIC_FILES = [
    'core/config.js',
    'core/locations.js',
    'core/crypto.js',
    'web/storage.js',
    'core/chain.js',
    'core/sync.js',
    'core/qr.js',
    'core/domain.js',
    'core/board-logic.js',
    'core/intros-logic.js',
    'core/engine.js',
  ];
  const FORBIDDEN_UI_RE = /\bdocument\.|\.innerHTML\b|\bcreateElement\b|\bshowModal\b|\bwindow\.confirm\b|\bwindow\.prompt\b/g;
  const leaks = [];
  for (const file of PURE_LOGIC_FILES) {
    const src = fs.readFileSync(file, 'utf8');
    const hits = src.match(FORBIDDEN_UI_RE);
    if (hits && hits.length > 0) {
      leaks.push(`${file} (${hits.join(', ')})`);
    }
  }
  if (leaks.length > 0) {
    fail(`DOM/UI leak detected in pure logic module(s): ${leaks.join('; ')}`);
  } else {
    ok(`Logic-Purity Guardrail OK (${PURE_LOGIC_FILES.length} pure logic modules, 0 DOM leaks)`);
  }
}

// 5h. Headless 2-Party Node ThreadsEngine E2E (zero DOM, zero browser, in-memory relay)
try {
  const pubkeys = new Map();
  const dms = new Map();
  const channels = new Map();
  const relayGetLog = [];
  const RELAY = 'https://mock-relay.local';

  const mockJsonRes = (data, status = 200) => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => JSON.parse(JSON.stringify(data)),
  });

  const mockFetch = async (urlStr, opts = {}) => {
    const u = new URL(urlStr);
    const method = (opts.method || 'GET').toUpperCase();
    const body = opts.body ? JSON.parse(opts.body) : null;

    if (u.pathname.startsWith('/pubkey/')) {
      const fp = decodeURIComponent(u.pathname.slice('/pubkey/'.length)).toLowerCase();
      if (method === 'POST') {
        pubkeys.set(fp, { encPublicJwk: body.encPublicJwk });
        return mockJsonRes({ ok: true });
      }
      if (!pubkeys.has(fp)) return mockJsonRes({ error: 'Not found' }, 404);
      return mockJsonRes(pubkeys.get(fp));
    }

    if (u.pathname.startsWith('/dm/')) {
      const fp = decodeURIComponent(u.pathname.slice('/dm/'.length)).toLowerCase();
      if (method === 'POST') {
        const list = dms.get(fp) || [];
        list.push({ id: `dm-${list.length + 1}`, envelope: body.envelope });
        dms.set(fp, list);
        return mockJsonRes({ ok: true });
      }
      return mockJsonRes({ items: dms.get(fp) || [] });
    }

    if (u.pathname.startsWith('/relay/')) {
      const ch = decodeURIComponent(u.pathname.slice('/relay/'.length));
      if (method === 'GET') relayGetLog.push(ch);
      if (method === 'POST') {
        const cur = channels.get(ch);
        const version = cur ? cur.version + 1 : 1;
        channels.set(ch, { version, envelope: body.envelope, writeTokenHash: body.writeTokenHash });
        return mockJsonRes({ ok: true, version });
      }
      if (!channels.has(ch)) return mockJsonRes({ error: 'Not found' }, 404);
      const cur = channels.get(ch);
      const since = Number(u.searchParams.get('since') || 0);
      if (since >= cur.version) return mockJsonRes({ unchanged: true, version: cur.version });
      return mockJsonRes({ version: cur.version, envelope: cur.envelope });
    }

    return mockJsonRes({ error: `Unhandled route ${u.pathname}` }, 404);
  };

  function createHeadlessClient() {
    const win = {};
    const media = new Map();
    let savedIdentity = null;
    const storage = {
      saveState: async () => {},
      getIdentity: async () => savedIdentity,
      saveIdentity: async (id) => { savedIdentity = id; },
      saveMedia: async (meta, blob) => { media.set(meta.id, blob); },
      getMediaBlob: async (id) => media.get(id) || null,
      deleteMediaBatch: async (ids) => { (ids || []).forEach((id) => media.delete(id)); },
    };
    win.ThreadsStorage = storage;

    new Function('window', fs.readFileSync('core/crypto.js', 'utf8'))(win);
    new Function('window', fs.readFileSync('core/chain.js', 'utf8'))(win);
    new Function('window', 'fetch', fs.readFileSync('core/sync.js', 'utf8'))(win, mockFetch);
    new Function('window', fs.readFileSync('core/domain.js', 'utf8'))(win);
    new Function('window', 'fetch', fs.readFileSync('core/engine.js', 'utf8'))(win, mockFetch);

    const events = [];
    const engine = win.ThreadsEngine.createEngine({
      storage,
      relayUrl: RELAY,
      fetchFn: mockFetch,
      onEvent: (ev) => events.push(ev),
    });
    return { win, engine, events };
  }

  const alice = createHeadlessClient();
  const bob = createHeadlessClient();

  const aliceId = await alice.engine.ensureIdentity();
  const bobId = await bob.engine.ensureIdentity();
  // Wait one microtask tick for fire-and-forget /pubkey POSTs
  await new Promise((r) => setTimeout(r, 15));
  if (aliceId.fingerprint === bobId.fingerprint) throw new Error('Duplicate generated fingerprints');
  if (!pubkeys.has(aliceId.fingerprint.toLowerCase()) || !pubkeys.has(bobId.fingerprint.toLowerCase())) {
    throw new Error('Pubkeys were not registered on mock relay');
  }

  // 1-on-1 E2EE DM: Alice -> Bob
  const dmRes = await alice.engine.openOrCreateContact(bobId.fingerprint, 'Bob');
  if (!dmRes.thread) throw new Error(`openOrCreateContact failed: ${dmRes.error}`);
  await alice.engine.sendMessage(dmRes.thread.id, { text: 'Hello headless terminal!' });
  await bob.engine.syncPullAll();
  const bobDm = bob.engine.getState().threads.find((t) => t.isContact);
  if (!bobDm || !bobDm.messages.some((m) => m.text === 'Hello headless terminal!')) {
    throw new Error('Bob did not receive headless E2EE DM');
  }

  // Block / Unblock enforcement
  await bob.engine.blockContact(aliceId.fingerprint, 'Alice');
  await alice.engine.sendMessage(dmRes.thread.id, { text: 'Blocked in terminal' });
  await bob.engine.syncPullAll();
  const bobDmBlocked = bob.engine.getThread(bobDm.id);
  if (bobDmBlocked.messages.some((m) => m.text === 'Blocked in terminal')) {
    throw new Error('Blocked message leaked in headless engine');
  }
  await bob.engine.unblockContact(aliceId.fingerprint);
  await new Promise((r) => setTimeout(r, 40));
  await bob.engine.syncPullAll();
  const bobDmUnblocked = bob.engine.getThread(bobDm.id);
  if (!bobDmUnblocked.messages.some((m) => m.text === 'Blocked in terminal')) {
    throw new Error('Message did not sync after headless unblock');
  }

  // Group + Signed Vote Poll + Leave Group
  const grp = await alice.engine.createGroup('CLI Council', [bobId.fingerprint]);
  await new Promise((r) => setTimeout(r, 30));
  const pollMsg = await alice.engine.sendMessage(grp.id, { kind: 'poll', text: 'Adopt terminal mode?' });
  await alice.engine.castVote(grp.id, pollMsg.message.id, 'Yes');
  await bob.engine.syncPullAll();
  const bobGrp = bob.engine.getState().threads.find((t) => t.id === grp.id);
  if (!bobGrp || !bobGrp.messages.some((m) => m.kind === 'poll' && m.text === 'Adopt terminal mode?')) {
    throw new Error('Bob did not receive headless group poll');
  }
  await bob.engine.leaveGroup(bobGrp.id);
  if (bob.engine.getThread(bobGrp.id)) throw new Error('Bob still has group locally after leaveGroup');
  await alice.engine.syncPullAll();
  const aliceGrpAfter = alice.engine.getThread(grp.id);
  const aliceMembers = alice.win.ThreadsDomain.collectThreadMembers(
    alice.engine.getState().threads,
    aliceGrpAfter,
    aliceId.fingerprint,
    aliceId
  );
  if (aliceMembers.some((m) => m.fp === bobId.fingerprint.toLowerCase())) {
    throw new Error('Bob still in Alice group roster after headless leaveGroup');
  }

  // Unpushed local threads & owned Broadcast Channels must NOT spam GET /relay/:id (saves KV reads & 404s)
  alice.engine.getState().threads.push(
    {
      id: 'local-unpushed-1',
      title: 'Unpushed Local',
      verifiable: true,
      messages: [],
      sync: { relayUrl: RELAY, channelId: '0'.repeat(64), syncKey: 'k1', writeToken: 'w1', readOnly: false, lastVersion: 0 },
    },
    {
      id: 'owned-broadcast-1',
      title: 'My Broadcast',
      verifiable: true,
      isBroadcast: true,
      messages: [],
      sync: { relayUrl: RELAY, channelId: '1'.repeat(64), syncKey: 'k2', writeToken: 'w2', readOnly: false, lastVersion: 0 },
    }
  );
  relayGetLog.length = 0;
  await alice.engine.syncPullAll();
  if (relayGetLog.includes('0'.repeat(64)) || relayGetLog.includes('1'.repeat(64))) {
    throw new Error(`Unexpected GET /relay for unpushed/owned-broadcast channel: ${relayGetLog.join(', ')}`);
  }

  ok('ThreadsEngine headless 2-party Node E2E OK (DM, block/unblock, group poll/vote, leave)');
} catch (err) {
  fail(`ThreadsEngine headless E2E failed: ${err.message}`);
}

// 5i. Terminal CLI subprocess E2E + editMessage / joinLiveLink checks
try {
  const os = await import('node:os');
  const path = await import('node:path');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'threads-cli-smoke-'));
  try {
    const runCli = (...cliArgs) =>
      execFileSync(process.execPath, ['cli/threads.mjs', '--offline', '--data', tmpDir, ...cliArgs], {
        encoding: 'utf8',
      });

    const idOut = runCli('id');
    const fpMatch = idOut.match(/[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}/i);
    if (!fpMatch) throw new Error(`CLI id missing fingerprint: ${idOut}`);
    if (!fs.existsSync(path.join(tmpDir, 'identity.json'))) throw new Error('identity.json not created');

    const nameOut = runCli('name', 'Alice', 'Coordinator');
    if (!nameOut.includes('Alice')) throw new Error(`CLI name failed: ${nameOut}`);

    const newOut = runCli('new', 'Terminal Notes', '--verifiable');
    if (!newOut.includes('Terminal Notes')) throw new Error(`CLI new failed: ${newOut}`);

    const sendOut = runCli('send', '1', 'First signed terminal note');
    if (!sendOut.includes('Sent to')) throw new Error(`CLI send failed: ${sendOut}`);

    const showOut = runCli('show', '1');
    if (!showOut.includes('First signed terminal note')) throw new Error(`CLI show failed: ${showOut}`);

    const verifyOut = runCli('verify', '1');
    if (!verifyOut.includes('Chain verified')) throw new Error(`CLI verify failed: ${verifyOut}`);

    const lsOut = runCli('ls');
    if (!lsOut.includes('Terminal Notes')) throw new Error(`CLI ls failed: ${lsOut}`);

    // Test editMessage (signed revision) & joinLiveLink (#record= export/import) via createHeadlessApp
    const { createHeadlessApp } = await import('../cli/core-loader.mjs');
    const hApp = await createHeadlessApp({ dataDir: tmpDir, offline: true });
    const th = hApp.engine.getState().threads[0];
    const msgId = th.messages[0].id;
    const editRes = await hApp.engine.editMessage(th.id, msgId, 'Revised signed terminal note');
    if (editRes.error || !editRes.revision) throw new Error('editMessage signed revision failed');
    const encRes = await hApp.chain.encodeThreadForLink(hApp.engine.getThread(th.id));
    if (!encRes || !encRes.fitsInUrl || !encRes.encoded) throw new Error('encodeThreadForLink failed');
    const recLink = `https://max-dtu.github.io/threads/#record=${encRes.encoded}`;
    const tmpDir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'threads-cli-smoke2-'));
    try {
      const hApp2 = await createHeadlessApp({ dataDir: tmpDir2, offline: true });
      const joinRes = await hApp2.engine.joinLiveLink(recLink);
      if (!joinRes.thread || joinRes.thread.id !== th.id) throw new Error('joinLiveLink record import failed');
    } finally {
      fs.rmSync(tmpDir2, { recursive: true, force: true });
    }

    ok(`Terminal CLI subprocess E2E OK (ID: ${fpMatch[0]}, edit/verify/joinLiveLink verified)`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
} catch (err) {
  fail(`Terminal CLI smoke check failed: ${err.message}`);
}

// 6. Optional live Cloudflare Worker checks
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
  try {
    const r = await fetch(`${relay}/board/requests/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: '', deleteToken: '' }),
    });
    if (r.status === 400) {
      ok('Live POST /board/requests/delete validates required token (HTTP 400)');
    } else {
      fail(`Expected HTTP 400 on missing deleteToken, got HTTP ${r.status}`);
    }
  } catch (err) {
    fail(`Live delete gate check failed: ${err.message}`);
  }
}

if (failures > 0) {
  console.error(`\nSmoke test failed with ${failures} error(s).`);
  process.exit(1);
}
console.log('\nAll smoke checks passed!');
