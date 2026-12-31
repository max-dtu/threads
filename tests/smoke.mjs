#!/usr/bin/env node
/**
 * Zero-dependency smoke test for Threads & Family Introductions.
 * Run:
 *   node tests/smoke.mjs          (local syntax + JSON + vouchers + locations checks)
 *   node tests/smoke.mjs --live   (also checks live Cloudflare Worker gates)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const JS_FILES = [
  'core/config.js',
  'web/ui.js',
  'core/locations.js',
  'web/i18n.js',
  'core/node-schema.js',
  'node-lang/index.js',
  'core/zip.js',
  'node-lang/renderer.js',
  'node-lang/playground.js',
  'core/domain.js',
  'core/workspace-domain.js',
  'core/course-schedule.js',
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
  'web/ephemeral-controller.js',
  'web/broadcast-controller.js',
  'web/classroom-controller.js',
  'ai/agent-api.js',
  'ai/mcp-server.mjs',
  'web/study-layer.js',
  'web/schedule-controller.js',
  'web/workspace-controller.js',
  'web/sync-controller.js',
  'web/security-controller.js',
  'web/app.js',
  'web/directory.js',
  'web/intros.js',
  'sw.js',
  'relay/worker.js',
  'relay/gen-vapid.mjs',
  'ai/gen-docs.mjs',
  'cli/fs-storage.mjs',
  'cli/core-loader.mjs',
  'cli/threads.mjs',
  'scripts/bump-version.mjs',
];

const JSON_FILES = [
  'manifest.json',
  'workspace-schema.json',
  'course-schema.json',
  'intros-manifest.webmanifest',
  'vouchers.json',
  'developers.json',
  'requests.json',
  'intros.json',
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
  const rendererFn = new Function('window', 'document', fs.readFileSync('node-lang/renderer.js', 'utf8'));
  rendererFn(fakeWin, fakeDoc);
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

  // Ordered lists interrupted by blank lines + paragraphs preserve source start number (<ol start="N">)
  const olRoot = mkNode('div');
  renderMarkdown(olRoot, '1. First\n\nBreak\n\n2. Second\n\nBreak\n\n3. Third');
  const olNodes = olRoot.children.filter((c) => c.tag === 'ol');
  if (olNodes.length !== 3 || olNodes[1].start !== 2 || olNodes[2].start !== 3) {
    throw new Error(`Expected ordered list start numbers [undefined, 2, 3], got ${JSON.stringify(olNodes.map((n) => n.start))}`);
  }

  // CommonMark lazy (0-indent) & indented continuation lines stay inside the active <li>
  const olContRoot = mkNode('div');
  renderMarkdown(olContRoot, '1. **A:** Hi\n**B:** Hello\n2. **A:** Bye\n   **B:** See ya');
  const olContLists = olContRoot.children.filter((c) => c.tag === 'ol');
  const olContHtml = olContRoot.toString();
  if (
    olContLists.length !== 1 ||
    olContLists[0].children.length !== 2 ||
    !olContHtml.includes('<li><strong>A:</strong> Hi<br></br><strong>B:</strong> Hello</li>') ||
    !olContHtml.includes('<li><strong>A:</strong> Bye<br></br><strong>B:</strong> See ya</li>')
  ) {
    throw new Error(`List continuation failed: ${olContHtml}`);
  }

  // Nested bold/italic inline emphasis renders cleanly with zero stray asterisks
  const emphRoot = mkNode('div');
  renderMarkdown(
    emphRoot,
    [
      '*"Could I get **a tea**, please?"*',
      '*da-**DA**-da, **DA***',
      '***a**-gain* and ***a***',
      '**bold with *italic* inside**',
    ].join('\n')
  );
  const emphHtml = emphRoot.toString();
  if (!emphHtml.includes('<em>"Could I get <strong>a tea</strong>, please?"</em>')) {
    throw new Error(`Nested bold-in-italic failed: ${emphHtml}`);
  }
  if (!emphHtml.includes('<em>da-<strong>DA</strong>-da, <strong>DA</strong></em>')) {
    throw new Error(`Trailing bold-in-italic failed: ${emphHtml}`);
  }
  if (!emphHtml.includes('<em><strong>a</strong>-gain</em>') || !emphHtml.includes('<strong><em>a</em></strong>')) {
    throw new Error(`Leading bold-in-italic / triple-star failed: ${emphHtml}`);
  }
  if (!emphHtml.includes('<strong>bold with <em>italic</em> inside</strong>')) {
    throw new Error(`Nested italic-in-bold failed: ${emphHtml}`);
  }

  // Underscore emphasis (intraword-safe), backslash escapes, balanced URL parens & formatted links
  const polishRoot = mkNode('div');
  renderMarkdown(
    polishRoot,
    [
      '_italic_ __bold__ ___both___ _"nested __bold__"_',
      'Keep my_var_name and _____ _____ untouched',
      'Escapes: \\*literal\\* \\_literal\\_ \\$50 and \\$60',
      '[Stress](https://en.wikipedia.org/wiki/Stress_(linguistics))',
      '[**Bold** `code`](https://example.com)',
      '(https://en.wikipedia.org/wiki/Stress_(linguistics)).',
    ].join('\n')
  );
  const polishHtml = polishRoot.toString();
  if (
    !polishHtml.includes('<em>italic</em>') ||
    !polishHtml.includes('<strong>bold</strong>') ||
    !polishHtml.includes('<strong><em>both</em></strong>') ||
    !polishHtml.includes('<em>"nested <strong>bold</strong>"</em>')
  ) {
    throw new Error(`Underscore emphasis failed: ${polishHtml}`);
  }
  if (!polishHtml.includes('my_var_name') || !polishHtml.includes('_____ _____')) {
    throw new Error(`Intraword/blank underscores were mangled: ${polishHtml}`);
  }
  if (!polishHtml.includes('*literal*') || !polishHtml.includes('_literal_') || !polishHtml.includes('$50 and $60')) {
    throw new Error(`Backslash escapes failed: ${polishHtml}`);
  }
  if (!polishHtml.includes('<a><strong>Bold</strong> <code>code</code></a>')) {
    throw new Error(`Formatted link label failed: ${polishHtml}`);
  }
  const allLinks = [];
  const collectLinks = (n) => {
    if (n && n.tag === 'a') allLinks.push(n);
    for (const c of (n && n.children) || []) collectLinks(c);
  };
  collectLinks(polishRoot);
  const wikiLinks = allLinks.filter((a) => a.href === 'https://en.wikipedia.org/wiki/Stress_(linguistics)');
  if (wikiLinks.length !== 2) {
    throw new Error(`Balanced parens URL check failed: ${JSON.stringify(allLinks.map((a) => a.href))}`);
  }
  if (!polishHtml.includes('</a>).')) {
    throw new Error(`Trailing punctuation/unmatched paren not left outside <a>: ${polishHtml}`);
  }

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

  // Test offline JS syntax highlighting & XSS safety in ```js code cell
  const jsRoot = mkNode('div');
  renderMarkdown(jsRoot, '```js\n// sample comment\nconst msg = "<script>alert(1)</script>";\nconsole.log(msg, 42);\n```');
  const jsNodes = walkNodes(jsRoot);
  if (jsNodes.some((n) => n.tag === 'script')) {
    throw new Error('XSS script node created from JS code string');
  }
  const tokClasses = new Set(jsNodes.filter((n) => n.tag === 'span' && n.className).map((n) => n.className));
  for (const reqTok of ['tok-comment', 'tok-keyword', 'tok-string', 'tok-builtin', 'tok-fn', 'tok-number']) {
    if (!tokClasses.has(reqTok)) {
      throw new Error(`Missing JS syntax highlight token class: ${reqTok}`);
    }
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

  // Callout cards (> [!TIP]) & collapsible details (:::details Hint ... :::)
  const calloutHost = mkNode('div');
  renderMarkdown(calloutHost, '> [!TIP] Key Idea\n> Read the **summary** first.\n> - Step A\n> - Step B\n\n:::details Show Hint\nCheck derivative = 0.\n:::\n\n:::details XSS\n<script>alert(1)</script>\n:::');
  const coNodes = walkNodes(calloutHost);
  if (!coNodes.some((n) => String(n.className || '').includes('md-callout is-tip'))) {
    throw new Error('Callout > [!TIP] did not render .md-callout.is-tip');
  }
  if (!coNodes.some((n) => n.tag === 'ul') || !calloutHost.toString().includes('<li>Step A</li>')) {
    throw new Error('Rich callout body did not render nested list');
  }
  if (!coNodes.some((n) => n.tag === 'details' && String(n.className || '').includes('md-details'))) {
    throw new Error(':::details did not render <details class="md-details">');
  }
  if (coNodes.some((n) => n.tag === 'script')) {
    throw new Error('XSS <script> tag escaped inside :::details');
  }

  // v1.1 Upgrades: nested lists, clickable checklists, ==highlight==, table alignment,
  // Quiz Explain + multi-select, expanded TeX, 4-backtick fence, Python highlighting + Copy
  const v11Host = mkNode('div');
  const v11Sample = [
    'Use ==key idea== with $$\\boxed{\\underset{x}{\\min} \\|x\\|_2 + \\underbrace{a+b}_{sum}}$$',
    '',
    '| Name | Count | Grade |',
    '| :--- | :---: | ---: |',
    '| Alice | 3 | A |',
    '',
    '- Parent',
    '  - Child item',
    '- [ ] Lab step 1',
    '',
    'Quiz: Which are even?',
    '- [x] 2',
    '- [ ] 3',
    '- [x] 4',
    'Explain: Divisible by 2.',
    '',
    '````markdown',
    '```js',
    'console.log("nested");',
    '```',
    ':::details Inside fence',
    'Not a real drawer',
    ':::',
    '````',
    '',
    '```py',
    '# py comment',
    'def fit(x):',
    '    return True',
    '```',
  ].join('\n');
  let toggledTask = null;
  renderMarkdown(v11Host, v11Sample, { onToggleChecklist: (idx, checked) => { toggledTask = { idx, checked }; } });
  const v11Nodes = walkNodes(v11Host);
  if (!v11Nodes.some((n) => n.tag === 'mark' && n.className === 'md-inline-hl' && n.toString().includes('key idea'))) {
    throw new Error('Inline ==highlight== failed');
  }
  const v11Html = v11Host.toString();
  if (!v11Html.includes('<munder>') || !v11Html.includes('‖')) {
    throw new Error('Expanded TeX (\\underset, \\underbrace, \\|) failed');
  }
  if (!v11Nodes.some((n) => n.tag === 'mrow' && n.attrs.class === 'tex-boxed')) {
    throw new Error('TeX \\boxed failed');
  }
  const ths = v11Nodes.filter((n) => n.tag === 'th');
  if (ths.length !== 3 || ths[1].style.textAlign !== 'center' || ths[2].style.textAlign !== 'right') {
    throw new Error('Table alignment failed');
  }
  const nestedUl = v11Nodes.find((n) => n.tag === 'li' && n.children.some((c) => c.tag === 'ul'));
  if (!nestedUl) throw new Error('Nested list did not render <ul> inside <li>');
  const taskCb = v11Nodes.find((n) => n.tag === 'input' && n.type === 'checkbox');
  if (!taskCb || taskCb.disabled) throw new Error('Checklist checkbox must be enabled/clickable');
  taskCb.checked = true;
  taskCb.listeners.change({ stopPropagation() {} });
  if (!toggledTask || toggledTask.idx !== 0 || toggledTask.checked !== true) {
    throw new Error(`Checklist toggle callback failed: ${JSON.stringify(toggledTask)}`);
  }
  const multiQuiz = v11Nodes.find((n) => n.className === 'md-quiz');
  if (!multiQuiz) throw new Error('Multi-select quiz missing');
  const multiCheckBtn = walkNodes(multiQuiz).find((n) => n.className === 'md-quiz-check-btn');
  const multiExplain = walkNodes(multiQuiz).find((n) => n.className === 'md-quiz-explain');
  if (!multiCheckBtn || !multiExplain || !multiExplain.hidden) throw new Error('Multi-select quiz check button or hidden Explain missing');
  const multiOpts = walkNodes(multiQuiz).filter((n) => n.tag === 'button' && String(n.className || '').includes('md-quiz-opt'));
  multiOpts[0].listeners.click();
  multiOpts[2].listeners.click();
  multiCheckBtn.listeners.click();
  if (multiExplain.hidden || !multiOpts[0].classList.contains('is-correct')) {
    throw new Error('Multi-select quiz grading or Explain reveal failed');
  }
  if (v11Nodes.some((n) => n.tag === 'details')) {
    throw new Error('4-backtick outer fence leaked inner :::details');
  }
  const pyBlock = v11Nodes.find((n) => String(n.className || '').includes('md-code-block') && n.toString().includes('PY'));
  if (!pyBlock) throw new Error('Static fenced code block wrapper (.md-code-block) missing');
  if (!walkNodes(pyBlock).some((n) => n.className === 'tok-keyword' && n.toString().includes('def'))) {
    throw new Error('Python syntax highlighting missing');
  }
  if (!walkNodes(pyBlock).some((n) => String(n.className || '').includes('md-code-copy-btn'))) {
    throw new Error('Static code block Copy button missing');
  }

  // v1.2 Standalone renderer (no web/ui.js, no ThreadsDomain), footnotes & HTML highlighting
  const saWin = {};
  new Function('window', 'document', fs.readFileSync('node-lang/renderer.js', 'utf8'))(saWin, fakeDoc);
  const saHost = mkNode('div');
  saWin.ThreadsNodeLangRenderer.render(
    saHost,
    'See note[^1].\n\n```html\n<!-- hi -->\n<button id="b" onclick="alert(1)">Go</button>\n```\n\n```app\n<!-- title: Solo Widget -->\n<!-- height: 240 -->\n<p>ok</p>\n```\n\n[^1]: Standalone footnote text.'
  );
  const saNodes = walkNodes(saHost);
  if (!saNodes.some((n) => n.tag === 'sup' && n.className === 'md-fn-ref')) {
    throw new Error('Footnote reference <sup> missing');
  }
  if (!saNodes.some((n) => n.tag === 'section' && n.className === 'md-footnotes') || !saHost.toString().includes('Standalone footnote text.')) {
    throw new Error('Footnotes bottom section missing');
  }
  if (saNodes.some((n) => n.tag === 'script' || n.tag === 'button' && n.attrs.onclick)) {
    throw new Error('XSS element leaked from HTML code block');
  }
  const htmlBlock = saNodes.find((n) => String(n.className || '').includes('md-code-block') && n.toString().includes('HTML'));
  if (!htmlBlock) throw new Error('HTML code block missing');
  const htmlToks = new Set(walkNodes(htmlBlock).filter((n) => n.tag === 'span' && n.className).map((n) => n.className));
  for (const t of ['tok-comment', 'tok-keyword', 'tok-prop', 'tok-string']) {
    if (!htmlToks.has(t)) throw new Error(`Missing HTML highlight token: ${t}`);
  }
  if (!saHost.toString().includes('Solo Widget')) {
    throw new Error('Standalone mini-app title fallback parser failed');
  }

  // v1.3 Teacher Edition: Academic Callouts, :::cards, :::steps, :::solution, :::rubric, Check:
  const tHost = mkNode('div');
  saWin.ThreadsNodeLangRenderer.render(
    tHost,
    [
      '> [!OBJECTIVES] Goals',
      '> - Learn Ridge',
      '',
      '> [!DEFINITION] Loss',
      '> Error metric',
      '',
      '> [!THEOREM] Convexity',
      '> Unique min',
      '',
      ':::cards Key Terms',
      'Q1 :: A1',
      'Q2 :: $x^2$',
      ':::',
      '',
      ':::steps Proof',
      '1. First',
      '2. Second',
      ':::',
      '',
      ':::solution Final',
      'Done.',
      ':::',
      '',
      ':::rubric Grading',
      '- [ ] Formula (4 pts)',
      '- [x] Code (6 pts)',
      ':::',
      '',
      'Check: Pi approx?',
      'Answer: 3.14 ± 0.01',
      'Hint: Close to 22/7',
      'Explain: About 3.14159.',
    ].join('\n')
  );
  const tNodes = walkNodes(tHost);
  for (const cls of ['md-callout is-objectives', 'md-callout is-definition', 'md-callout is-theorem', 'md-details md-solution']) {
    if (!tNodes.some((n) => String(n.className || '').includes(cls))) {
      throw new Error(`Missing v1.3 block class: ${cls}`);
    }
  }
  const cardsStage = tNodes.find((n) => n.className === 'md-cards-stage');
  const cardsNext = tNodes.find((n) => String(n.className || '').includes('md-cards-next-btn'));
  if (!cardsStage || !cardsNext) throw new Error(':::cards controls missing');
  cardsStage.listeners.click();
  if (!cardsStage.classList.contains('is-flipped') || !cardsStage.toString().includes('A1')) {
    throw new Error(':::cards flip failed');
  }
  cardsNext.listeners.click();
  if (cardsStage.classList.contains('is-flipped') || !cardsStage.toString().includes('Q2')) {
    throw new Error(':::cards next failed');
  }
  const stepItems = tNodes.filter((n) => n.className === 'md-steps-item');
  const stepNext = tNodes.find((n) => String(n.className || '').includes('md-steps-next-btn'));
  if (stepItems.length !== 2 || stepItems[0].hidden || !stepItems[1].hidden || !stepNext) {
    throw new Error(':::steps initial visibility failed');
  }
  stepNext.listeners.click();
  if (stepItems[1].hidden) throw new Error(':::steps Next Step did not reveal step 2');
  const rubricTotal = tNodes.find((n) => n.className === 'md-rubric-total');
  const rubricCbs = tNodes.filter((n) => n.tag === 'input' && n.type === 'checkbox');
  if (!rubricTotal || !rubricTotal.textContent.includes('6 / 10 pts')) {
    throw new Error(`:::rubric initial total wrong: ${rubricTotal && rubricTotal.textContent}`);
  }
  rubricCbs[0].checked = true;
  rubricCbs[0].listeners.change({ stopPropagation() {} });
  if (!rubricTotal.textContent.includes('10 / 10 pts')) {
    throw new Error(`:::rubric live sum wrong: ${rubricTotal.textContent}`);
  }
  const checkInp = tNodes.find((n) => n.className === 'md-check-input');
  const checkSub = tNodes.find((n) => String(n.className || '').includes('md-check-submit-btn'));
  const checkHintBtn = tNodes.find((n) => n.className === 'md-check-hint-btn');
  const checkHint = tNodes.find((n) => n.className === 'md-check-hint');
  const checkFb = tNodes.find((n) => String(n.className || '').includes('md-quiz-fb'));
  const checkExplain = tNodes.find((n) => n.className === 'md-quiz-explain');
  if (!checkInp || !checkSub || !checkHintBtn || !checkHint || !checkHint.hidden || !checkExplain || !checkExplain.hidden) {
    throw new Error('Check: block elements missing');
  }
  checkHintBtn.listeners.click();
  if (checkHint.hidden) throw new Error('Check: Hint button did not reveal hint');
  checkInp.value = '3.145';
  checkSub.listeners.click();
  if (!String(checkFb.className || '').includes('is-correct') || checkExplain.hidden) {
    throw new Error('Check: tolerance grading or Explain reveal failed');
  }

  // Mermaid v11 regression check: htmlLabels:false passed + <br> normalized safely before XML parse
  let mmdInitOpts = null;
  const mmdWin = {
    mermaid: {
      initialize(opts) { mmdInitOpts = opts; },
      async render() { return { svg: '<svg><foreignObject><p>A<br>B</p></foreignObject></svg>' }; },
    },
    matchMedia: () => ({ matches: false }),
  };
  let parsedSvgInput = '';
  const origDOMParser = globalThis.DOMParser;
  globalThis.DOMParser = class {
    parseFromString(str) {
      parsedSvgInput = str;
      return {
        documentElement: { tagName: 'svg', _imported: true },
        querySelector: () => null,
      };
    }
  };
  try {
    const mmdDoc = {
      documentElement: { getAttribute: () => 'dark' },
      createElement: (t) => mkNode(t),
      createElementNS: (_, t) => mkNode(t),
      createTextNode: (s) => mkNode('#text', String(s)),
      importNode: (n) => n,
    };
    new Function('window', 'document', fs.readFileSync('node-lang/renderer.js', 'utf8'))(mmdWin, mmdDoc);
    const mmdHost = mkNode('div');
    mmdWin.ThreadsNodeLangRenderer.render(mmdHost, '```mermaid\nflowchart LR\n  A["X<br/>Y"] --> B\n```');
    await mmdWin.__threadsMermaidQueue;
    if (!mmdInitOpts || mmdInitOpts.htmlLabels !== false || !mmdInitOpts.flowchart || mmdInitOpts.flowchart.htmlLabels !== false) {
      throw new Error(`Mermaid init missing htmlLabels:false: ${JSON.stringify(mmdInitOpts)}`);
    }
    if (!parsedSvgInput.includes('<br/>') || /<br\s*>/.test(parsedSvgInput)) {
      throw new Error(`Mermaid SVG <br> not normalized before XML parse: ${parsedSvgInput}`);
    }
    const mmdWrap = walkNodes(mmdHost).find((n) => n.className === 'md-mermaid');
    if (!mmdWrap || !mmdWrap.children[0] || !mmdWrap.children[0]._imported) {
      throw new Error('Mermaid SVG did not replace <pre> fallback');
    }
  } finally {
    if (origDOMParser === undefined) delete globalThis.DOMParser;
    else globalThis.DOMParser = origDOMParser;
  }

  ok('ThreadsUI.renderMarkdown & standalone node-lang/renderer.js (v1.3 Teacher Edition: Objectives, Cards, Steps, Solution, Rubric, Check, Footnotes, HTML, TeX, Mermaid, XSS) OK');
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
  new Function('window', fs.readFileSync('core/node-schema.js', 'utf8'))(dWin);
  new Function('window', fs.readFileSync('node-lang/index.js', 'utf8'))(dWin);
  new Function('window', fs.readFileSync('core/domain.js', 'utf8'))(dWin);
  new Function('window', fs.readFileSync('core/workspace-domain.js', 'utf8'))(dWin);
  new Function('window', fs.readFileSync('core/course-schedule.js', 'utf8'))(dWin);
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
  if (sorted.map((x) => x.id).join(',') !== 't3,t1,t2') throw new Error('getSortedFilteredThreads sort order wrong');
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
  const fencedCourse = 'Here is your course:\n```json\n' + JSON.stringify({
    format: 'threads-course-v1',
    title: 'ML 101',
    instructor: 'AI Prof',
    lectures: [
      { title: 'Lecture 1', markdown: 'Linear models $\\hat{y}=wx+b$' },
      { title: 'Lecture 2', markdown: '# Lecture 2\n\nTrees', lab: { title: 'Lab 2', markdown: '- [ ] Build tree' } },
    ],
    labs: [{ title: 'Lab 1', markdown: '- [ ] Fit line' }],
    notebook: { cheatsheet: '# CS\n\n{{MSE}}', tabs: [{ title: 'Glossary', content: 'Epoch' }] },
  }) + '\n```';
  const parsedCourse = D.parseCourseBundleJson(fencedCourse);
  if (!parsedCourse.ok || parsedCourse.stats.lectureCount !== 2 || parsedCourse.stats.labCount !== 2 || parsedCourse.stats.notebookTabCount !== 2) {
    throw new Error(`parseCourseBundleJson failed: ${JSON.stringify(parsedCourse)}`);
  }
  const cSpecs = D.buildCoursePackSpecsFromBundle(parsedCourse.bundle, '', 'abcd-1234-ef56');
  if (cSpecs.length !== 3 || cSpecs[1].starterMessages.length !== 4 || !cSpecs[1].starterMessages[0].text.startsWith('# Lecture 1')) {
    throw new Error(`buildCoursePackSpecsFromBundle failed: ${JSON.stringify(cSpecs)}`);
  }
  const roundTripCourse = D.exportCourseBundleFromThreads({
    title: cSpecs[1].title,
    lecturesThread: { title: cSpecs[1].title, messages: cSpecs[1].starterMessages },
    studyMap: { __sheet__: { sheet: '# CS', tabs: [{ title: 'Glossary', content: 'Epoch' }] } },
  });
  if (roundTripCourse.title !== 'ML 101' || roundTripCourse.lectures.length !== 4 || !roundTripCourse.notebook) {
    throw new Error(`exportCourseBundleFromThreads failed: ${JSON.stringify(roundTripCourse)}`);
  }
  const teacherPrompt = D.buildAiTeacherPrompt('ML (10 lectures)', 'https://max-dtu.github.io/threads/');
  if (
    !teacherPrompt.includes('threads-workspace-v1') ||
    !teacherPrompt.includes('workspace-schema.json') ||
    !teacherPrompt.includes('llms.txt') ||
    !teacherPrompt.includes('ML (10 lectures)') ||
    !teacherPrompt.includes('```app') ||
    !teacherPrompt.includes('```mermaid') ||
    !teacherPrompt.includes('media[]')
  ) {
    throw new Error(`buildAiTeacherPrompt failed: ${teacherPrompt}`);
  }
  // Dual-Native threads-workspace-v1 checks (arbitrary N threads, avatar, pinned, poll, colorLabels)
  if (!D.THREADS_CAPABILITIES || D.THREADS_CAPABILITIES.workspaceFormat !== 'threads-workspace-v1') {
    throw new Error('THREADS_CAPABILITIES missing or invalid');
  }
  const allowedExts = (D.THREADS_CAPABILITIES.media && D.THREADS_CAPABILITIES.media.allowedExtensions) || [];
  for (const requiredExt of ['csv', 'pdf', 'mp4', 'png', 'json']) {
    if (!allowedExts.includes(requiredExt)) {
      throw new Error(`THREADS_CAPABILITIES.media.allowedExtensions missing .${requiredExt}`);
    }
  }
  for (const blockedExt of ['svg', 'html']) {
    if (allowedExts.includes(blockedExt)) {
      throw new Error(`THREADS_CAPABILITIES.media.allowedExtensions should exclude .${blockedExt}`);
    }
  }
  const declaredTypes = (D.THREADS_CAPABILITIES.threadTypes || []).map((t) => t.id).join(',');
  if (declaredTypes !== 'local,verifiable,broadcast,collab') {
    throw new Error(`Unexpected THREADS_CAPABILITIES.threadTypes: ${declaredTypes}`);
  }
  const typedWs = D.parseWorkspaceBundleJson({
    format: 'threads-workspace-v1',
    threads: [
      { title: 'Scratch', type: 'local', messages: ['Hi'] },
      { title: 'Log', type: 'verifiable', messages: ['Entry'] },
      { title: 'News', type: 'broadcast', messages: ['Post'] },
      { title: 'Board', type: 'collab', messages: ['Q'] },
      { title: 'Wiki', collabMode: 'open', messages: ['Legacy open -> edit'] },
    ],
  });
  if (
    !typedWs.ok ||
    typedWs.bundle.threads[0].verifiable !== false ||
    typedWs.bundle.threads[1].verifiable !== true ||
    typedWs.bundle.threads[2].isBroadcast !== true ||
    typedWs.bundle.threads[2].verifiable !== true ||
    typedWs.bundle.threads[3].collabMode !== 'append' ||
    typedWs.bundle.threads[3].verifiable !== true ||
    typedWs.bundle.threads[4].collabMode !== 'edit'
  ) {
    throw new Error(`threadTypes shorthand or collabMode edit normalization failed: ${JSON.stringify(typedWs)}`);
  }
  const wsInput = {
    format: 'threads-workspace-v1',
    title: 'Custom 4-Thread AI Course',
    threads: [
      { title: 'Syllabus', color: '#2563eb', avatar: '📢', pinned: true, isBroadcast: true, messages: ['# Welcome'] },
      { title: 'Week 1', color: '#6366f1', avatar: '📚', isBroadcast: true, messages: ['# L1'], notebook: { cheatsheet: '# CS1', tabs: [{ title: 'Notes', content: 'A' }], colorLabels: { yellow: 'Theorem', pink: 'Exam' } } },
      { title: 'Week 2', color: '#0891b2', messages: ['# L2'] },
      { title: 'Q&A', color: '#10b981', collabMode: 'append', messages: ['# Q&A', { kind: 'poll', text: '[vote-options:A|B]\nPace?' }] },
    ],
  };
  const parsedWs = D.parseWorkspaceBundleJson(wsInput);
  if (
    !parsedWs.ok ||
    parsedWs.sourceFormat !== 'threads-workspace-v1' ||
    parsedWs.stats.threadCount !== 4 ||
    parsedWs.stats.messageCount !== 5 ||
    parsedWs.stats.notebookCount !== 1 ||
    parsedWs.stats.notebookTabCount !== 2 ||
    parsedWs.bundle.threads[0].avatar?.value !== '📢' ||
    parsedWs.bundle.threads[0].pinned !== true ||
    parsedWs.bundle.threads[1].notebook?.colorLabels?.yellow !== 'Theorem' ||
    parsedWs.bundle.threads[3].messages[1].kind !== 'poll'
  ) {
    throw new Error(`parseWorkspaceBundleJson 4-thread failed: ${JSON.stringify(parsedWs)}`);
  }
  const parsedLegacyViaWs = D.parseWorkspaceBundleJson(fencedCourse);
  if (!parsedLegacyViaWs.ok || parsedLegacyViaWs.sourceFormat !== 'threads-course-v1' || parsedLegacyViaWs.stats.threadCount !== 3 || parsedLegacyViaWs.stats.lectureCount !== 2) {
    throw new Error(`parseWorkspaceBundleJson legacy compile failed: ${JSON.stringify(parsedLegacyViaWs)}`);
  }
  // Regression test for AGY's stripJsonCodeFences fix: raw JSON & outer-fenced JSON containing inner ```js blocks
  const rawWithInnerJs = JSON.stringify({
    format: 'threads-workspace-v1',
    title: 'JS Fence Test',
    threads: [{ title: 'Week 1', messages: ['# Code\n\n```js\nconsole.log(1);\n```'] }],
  });
  const pRawJs = D.parseWorkspaceBundleJson(rawWithInnerJs);
  if (!pRawJs.ok || pRawJs.bundle.title !== 'JS Fence Test' || !pRawJs.bundle.threads[0].messages[0].text.includes('console.log(1)')) {
    throw new Error(`stripJsonCodeFences broke raw JSON with inner js fence: ${JSON.stringify(pRawJs)}`);
  }
  const outerFencedWithInnerJs = 'Here is your workspace:\n```json\n' + rawWithInnerJs + '\n```';
  const pOuterJs = D.parseWorkspaceBundleJson(outerFencedWithInnerJs);
  if (!pOuterJs.ok || pOuterJs.bundle.title !== 'JS Fence Test' || !pOuterJs.bundle.threads[0].messages[0].text.includes('console.log(1)')) {
    throw new Error(`stripJsonCodeFences broke outer-fenced JSON with inner js fence: ${JSON.stringify(pOuterJs)}`);
  }
  const exportedWs = D.exportWorkspaceBundleFromThreads(
    [
      { id: 't1', title: 'Week 1', color: '#6366f1', avatar: { kind: 'emoji', value: '📚' }, pinned: true, verifiable: true, isBroadcast: true, messages: [{ id: 'm1', kind: 'message', text: '# L1' }] },
      { id: 't2', title: 'Notes', color: '#10b981', pinned: false, verifiable: false, messages: [{ id: 'm2', text: 'Hi' }] },
      { id: 't3', title: 'Polls', color: '#2563eb', verifiable: true, collabMode: 'append', quorumSize: 2, messages: [{ id: 'p1', kind: 'poll', text: '[vote-options:Yes|No]\nClear?', votes: [{ fp: 'aaaa-bbbb-cccc', choice: 0 }] }] },
    ],
    { t1: { __sheet__: { sheet: '# CS1', tabs: [{ title: 'T1', content: 'C1' }], colorLabels: { pink: 'Midterm' } } } },
    {
      title: 'Exported WS',
      computeVoteSummary: (m, q) => ({ total: 3, quorumSize: q, quorumMet: true, counts: [{ label: 'Yes', count: 2, pct: 67 }, { label: 'No', count: 1, pct: 33 }] }),
    }
  );
  if (exportedWs.format !== 'threads-workspace-v1' || exportedWs.threads.length !== 3 || exportedWs.threads[0].id !== 't1' || exportedWs.threads[0].notebook?.colorLabels?.pink !== 'Midterm') {
    throw new Error(`exportWorkspaceBundleFromThreads failed: ${JSON.stringify(exportedWs)}`);
  }
  const exportedPollResults = exportedWs.threads[2].messages[0].pollResults;
  if (!exportedPollResults || exportedPollResults.total !== 3 || JSON.stringify(exportedPollResults).includes('aaaa-bbbb-cccc')) {
    throw new Error(`pollResults anonymization failed: ${JSON.stringify(exportedPollResults)}`);
  }
  const reimportedExport = D.parseWorkspaceBundleJson(exportedWs);
  if (!reimportedExport.ok || reimportedExport.bundle.threads[0].id !== 't1') {
    throw new Error('Exported bundle with id/pollResults failed re-import');
  }

  // validateWorkspaceBundle: rich summary + errors + warnings
  const valBad = D.validateWorkspaceBundle({
    format: 'threads-workspace-v1',
    title: 'Lint Test',
    threads: [
      { title: 'Week 1 — Intro', avatar: '📚', messages: [
        '# Intro\n\nMath: $\\frac{a}{b} + \\newcommand{\\foo}{x}$ and {{blank}}.\n\n```js\nconst broken = ;\n```\n\n```app\n<!-- title: Demo -->\n<p>hi</p>\n```\n\n```mermaid\nflowchart LR\n  A-->B\n```\n\n![missing](media:nope)\n\nQuiz: Unmarked?\n- [ ] Opt A\n- [ ] Opt B',
        'x'.repeat(260),
        { kind: 'poll', text: '[vote-options:OnlyOne]\nBad poll?' },
      ] },
      { title: 'Week 1 — Dup', messages: [] },
      { title: 'Week 2', messages: ['# W2'] },
      { title: 'Week 3', messages: ['# W3'] },
      { title: 'Week 4', messages: ['# W4'] },
      { title: 'Week 5', messages: ['# W5'] },
    ],
  });
  const errCodes = new Set(valBad.errors.map((e) => e.code));
  const warnCodes = new Set(valBad.warnings.map((w) => w.code));
  for (const c of ['js_syntax_error', 'missing_media_ref', 'empty_poll_options']) {
    if (!errCodes.has(c)) throw new Error(`validateWorkspaceBundle missing error ${c}: ${JSON.stringify(valBad.errors)}`);
  }
  for (const c of ['unsupported_tex_macro', 'emoji_avatar', 'duplicate_rail_label', 'fragmented_weeks', 'ungraded_quiz', 'missing_heading', 'empty_thread']) {
    if (!warnCodes.has(c)) throw new Error(`validateWorkspaceBundle missing warning ${c}: ${JSON.stringify(valBad.warnings)}`);
  }
  if (valBad.valid !== false || valBad.summary.features.appWidgets !== 1 || valBad.summary.features.mermaidDiagrams !== 1 || valBad.summary.features.cloze !== 1 || valBad.summary.features.quiz !== 1) {
    throw new Error(`validateWorkspaceBundle summary mismatch: ${JSON.stringify(valBad.summary)}`);
  }

  // planWorkspaceMerge & mergeNotebookPatch
  const mergePlan = D.planWorkspaceMerge(
    [
      { id: 'th-lec', title: 'Lectures & Labs', verifiable: true, isBroadcast: true, messages: [{ id: 'n1', kind: 'message', text: '# L1 old' }, { id: 'n2', kind: 'message', text: '# L2 same' }] },
      { id: 'th-ro', title: 'Subscribed Feed', verifiable: true, sync: { readOnly: true }, messages: [{ id: 'r1', kind: 'message', text: 'RO' }] },
    ],
    {
      format: 'threads-workspace-v1',
      title: 'Update',
      threads: [
        { id: 'th-lec', title: 'Lectures & Labs Renamed', messages: [{ kind: 'message', text: '# L1 revised' }, { kind: 'message', text: '# L2 same' }, { kind: 'message', text: '# L3 new' }] },
        { title: 'Subscribed Feed', messages: [{ kind: 'message', text: 'Changed' }] },
        { title: 'Exam Prep', messages: [{ kind: 'message', text: '# Review' }] },
      ],
    }
  );
  if (
    mergePlan.counts.updatedThreads !== 1 ||
    mergePlan.counts.revisedNodes !== 1 ||
    mergePlan.counts.unchangedNodes !== 1 ||
    mergePlan.counts.appendedNodes !== 1 ||
    mergePlan.counts.skippedReadOnly !== 1 ||
    mergePlan.counts.createdThreads !== 1
  ) {
    throw new Error(`planWorkspaceMerge counts mismatch: ${JSON.stringify(mergePlan.counts)}`);
  }
  const mergedNb = D.mergeNotebookPatch(
    { sheet: '# Old CS', tabs: [{ id: 't-g', title: 'Glossary', content: 'Old' }, { id: 't-keep', title: 'My Notes', content: 'Keep' }], colorLabels: { yellow: 'Old', blue: 'KeepBlue' } },
    { cheatsheet: '', tabs: [{ title: 'glossary', content: 'New' }, { title: 'Formulas', content: 'F=ma' }], colorLabels: { yellow: 'Core' } },
    12345
  );
  if (mergedNb.sheet !== '# Old CS' || mergedNb.tabs.length !== 3 || mergedNb.tabs[0].content !== 'New' || mergedNb.tabs[1].content !== 'Keep' || mergedNb.colorLabels.yellow !== 'Core' || mergedNb.colorLabels.blue !== 'KeepBlue') {
    throw new Error(`mergeNotebookPatch failed: ${JSON.stringify(mergedNb)}`);
  }

  // General-purpose AI agent helpers: role badge, scope, search, summary, share-md
  if (!D.isAiAgentRole('AI') || !D.isAiAgentRole('AI Agent') || !D.isAiAgentRole('bot') || !D.isAiAgentRole('AI: Gemini') || D.isAiAgentRole('Teacher')) {
    throw new Error('isAiAgentRole check failed');
  }
  const asstRole = D.formatAiAssistantRole('Max');
  const parsedAsst = D.parseAiAssistantRole(asstRole);
  if (asstRole !== 'AI Assistant · works for Max' || !parsedAsst.isAi || parsedAsst.worksFor !== 'Max' || !parsedAsst.badgeText.includes('works for Max')) {
    throw new Error(`format/parseAiAssistantRole failed: ${asstRole} / ${JSON.stringify(parsedAsst)}`);
  }
  const featPayload = D.formatAssistantFeatureRequest({ summary: 'Recurring posts', requestedBy: 'Max', assistantName: 'Nova', assistantFp: '1111-2222-3333' });
  if (!featPayload.includes('[Feature Request]') || !featPayload.includes('Recurring posts') || !featPayload.includes('Requested by: Max') || !featPayload.includes('Nova')) {
    throw new Error(`formatAssistantFeatureRequest failed: ${featPayload}`);
  }
  // Slack / Telegram / Grok Bot pure helpers
  const qr = D.parseQuickReplies('Deploy now?\n[quick-replies:Approve|Hold|Explain more]');
  if (qr.options.join('|') !== 'Approve|Hold|Explain more' || qr.cleanText !== 'Deploy now?') {
    throw new Error(`parseQuickReplies failed: ${JSON.stringify(qr)}`);
  }
  const botCmds = D.extractThreadCustomCommands({
    messages: [{ text: 'Hello\n[bot-commands:/sum - Summarize|/quiz - Quiz me]\n```commands\n/status — Health check\n```' }],
  });
  if (botCmds.length !== 3 || !botCmds.some((c) => c.id === 'sum' && c.label === '/sum') || !botCmds.some((c) => c.id === 'status')) {
    throw new Error(`extractThreadCustomCommands failed: ${JSON.stringify(botCmds)}`);
  }
  const deepUrl = D.buildDmDeepLink('https://max-dtu.github.io/threads/', { fp: 'aaaa-bbbb-cccc', name: 'Nova', start: 'Plan my week' });
  const deepParsed = D.parseDmDeepLinkHash(deepUrl.slice(deepUrl.indexOf('#')));
  if (!deepParsed || deepParsed.fp !== 'aaaa-bbbb-cccc' || deepParsed.start !== 'Plan my week') {
    throw new Error(`DM deep-link round-trip failed: ${deepUrl} -> ${JSON.stringify(deepParsed)}`);
  }
  if (
    !D.matchesSidebarFolder({ isContact: true }, 'dms') ||
    !D.matchesSidebarFolder({ title: 'ML Course' }, 'courses') ||
    !D.matchesSidebarFolder({ isBroadcast: true }, 'channels') ||
    !D.matchesSidebarFolder({ title: 'Daily', messages: [{ author: { role: 'AI Assistant · works for Max' } }] }, 'ai') ||
    D.matchesSidebarFolder({ title: 'Groceries' }, 'ai')
  ) {
    throw new Error('matchesSidebarFolder checks failed');
  }
  if (!D.matchesMention('Hey @Nova can you check?', ['Nova']) || D.matchesMention('email a@nova.com', ['Nova']) || D.matchesMention('Hello world', ['Nova'])) {
    throw new Error('matchesMention check failed');
  }
  const repText = D.formatReplyDirective('p-1', 'Thanks!');
  const repParsed = D.parseReplyDirective(repText);
  const grouped = D.groupThreadReplies([{ id: 'p-1', text: 'Parent' }, { id: 'c-1', text: repText }, { id: 'o-1', text: '[reply-to:missing]\nOrphan' }]);
  if (repParsed.replyToId !== 'p-1' || grouped.topLevel.length !== 2 || (grouped.repliesByParentId.get('p-1') || []).length !== 1) {
    throw new Error(`Reply directive/grouping failed: ${JSON.stringify({ repParsed, top: grouped.topLevel.length })}`);
  }
  const ctxAi = D.formatNodeContextForAi({
    thread: { title: 'ML Course' },
    message: { text: '# Loss\n[quick-replies:Ok]\nMSE formula' },
    studyEntry: { highlights: [{ color: 'yellow', quote: 'MSE formula', note: 'Exam!' }], note: 'Review' },
  });
  if (!ctxAi.includes('# Context from Threads — ML Course') || ctxAi.includes('quick-replies') || !ctxAi.includes('Exam!')) {
    throw new Error(`formatNodeContextForAi failed: ${ctxAi}`);
  }

  // Aid Request donor-trust scoring & bilingual formatting
  const bareTrust = D.evaluateAidRequestTrust('Equipment Requested: 20 laptops for students', { category: 'equipment' });
  const arMd = D.formatAidRequestMarkdown({
    schoolName: 'مدرسة الأمل',
    cityArea: 'إدلب',
    equipment: '20 حاسوب محمول للطلاب',
    studentsImpacted: 180,
    budget: '5000 USD ($250/laptop)',
    socialVideoUrl: 'https://youtube.com/watch?v=abc123',
    villageGroupUrl: 'https://facebook.com/groups/idlib',
    voucher: 'منسق التعليم المحلي',
    lang: 'ar',
  });
  const parsedAidAr = D.parseBrowseListingFields(arMd, 'Fallback');
  const fullTrust = D.evaluateAidRequestTrust(arMd, { category: 'equipment' });
  if (parsedAidAr.studentsImpacted !== 180 || fullTrust.trustScore !== 100 || bareTrust.trustScore >= fullTrust.trustScore || bareTrust.missingTrustBoosters.length < 4) {
    throw new Error(`Aid request trust check failed: bare=${bareTrust.trustScore} full=${fullTrust.trustScore} students=${parsedAidAr.studentsImpacted}`);
  }
  const arDigits = D.parseBrowseListingFields('عدد الطلاب: ١٨٠\nالمعدات المطلوبة: حواسيب', 'School');
  if (arDigits.studentsImpacted !== 180) {
    throw new Error(`Arabic-Indic digit parsing failed: ${arDigits.studentsImpacted}`);
  }
  const pairPrompt = D.buildAiAssistantPairPrompt({ ownerName: 'Max', ownerFp: 'aaaa-bbbb-cccc', siteUrl: 'https://max-dtu.github.io/threads/' });
  if (!pairPrompt.includes('Max') || !pairPrompt.includes('aaaa-bbbb-cccc') || !pairPrompt.includes('assistant init') || !pairPrompt.includes('llms.txt')) {
    throw new Error(`buildAiAssistantPairPrompt failed: ${pairPrompt}`);
  }
  const allowList = D.parseAllowThreadsList('t-1, Reports');
  if (!D.isThreadAllowedForScope({ id: 't-1', title: 'Other' }, allowList) || !D.isThreadAllowedForScope({ id: 't-2', title: 'reports' }, allowList) || D.isThreadAllowedForScope({ id: 't-3', title: 'Private DM' }, allowList)) {
    throw new Error('isThreadAllowedForScope check failed');
  }
  const sRes = D.searchWorkspace(
    [
      { id: 't-1', title: 'Reports', messages: [{ id: 'm1', kind: 'message', text: '# Audit\nFound issue in [[Auth Flow]] #security' }] },
      { id: 't-secret', title: 'Private DM', messages: [{ id: 'm2', kind: 'message', text: 'Secret #security token' }] },
    ],
    '#security',
    { allowThreads: allowList }
  );
  if (sRes.totalMatches !== 1 || sRes.results[0].threadId !== 't-1') {
    throw new Error(`searchWorkspace scope/tag failed: ${JSON.stringify(sRes)}`);
  }
  const wRes = D.searchWorkspace([{ id: 't-1', title: 'Reports', messages: [{ id: 'm1', text: 'See [[Auth Flow]]' }] }], '[[auth flow]]');
  if (wRes.totalMatches !== 1) throw new Error(`searchWorkspace wikilink failed: ${JSON.stringify(wRes)}`);
  const sumRes = D.buildThreadSummary(
    {
      id: 't-ops',
      title: 'Ops Log',
      verifiable: true,
      collabMode: 'append',
      quorumSize: 2,
      messages: [
        { id: 'n1', kind: 'message', text: '# Deploy v2.4\nStatus ok #release' },
        { id: 'n2', kind: 'poll', text: '[vote-options:Approve|Hold]\nShip?' },
        { id: 'n3', kind: 'decision', text: 'Ship Friday.' },
      ],
    },
    { 't-ops': { __sheet__: { sheet: '# Notes', tabs: [{ title: 'Runbook' }] } } },
    {
      computeVoteSummary: (m, q) => ({ promptText: 'Ship?', total: 2, quorumSize: q, quorumMet: true, counts: [{ label: 'Approve', count: 2, pct: 100 }, { label: 'Hold', count: 0, pct: 0 }] }),
      computeLedgerSummary: () => [{ currency: 'USD', totalIn: 100, totalOut: 20, balance: 80 }],
    }
  );
  if (sumRes.type !== 'collab' || sumRes.polls.length !== 1 || sumRes.decisions.length !== 1 || sumRes.ledger[0].balance !== 80 || sumRes.notebook.tabCount !== 1 || !sumRes.tags.includes('#release')) {
    throw new Error(`buildThreadSummary failed: ${JSON.stringify(sumRes)}`);
  }
  const mdWs = D.buildWorkspaceFromMarkdown('# Q4 Report\n\nSummary text.', { fileName: '/tmp/q4.md' });
  if (mdWs.format !== 'threads-workspace-v1' || mdWs.title !== 'Q4 Report' || mdWs.threads[0].isBroadcast !== true) {
    throw new Error(`buildWorkspaceFromMarkdown failed: ${JSON.stringify(mdWs)}`);
  }
  // AI /insert offline media helpers & workspace media[] checks
  if (
    !D.isAllowedWorkspaceMediaMime('video/mp4') ||
    !D.isAllowedWorkspaceMediaMime('image/png') ||
    !D.isAllowedWorkspaceMediaMime('audio/webm;codecs=opus') ||
    !D.isAllowedWorkspaceMediaMime('application/pdf') ||
    D.isAllowedWorkspaceMediaMime('image/svg+xml') ||
    D.isAllowedWorkspaceMediaMime('text/html')
  ) {
    throw new Error('isAllowedWorkspaceMediaMime allowlist check failed');
  }
  const refIds = D.extractReferencedMediaIds('Watch ![demo.mp4](media:clip1) and [spec.pdf](media:doc-2) and ![demo.mp4](media:clip1)');
  if (refIds.join(',') !== 'clip1,doc-2') {
    throw new Error(`extractReferencedMediaIds failed: ${JSON.stringify(refIds)}`);
  }
  const rewritten = D.rewriteMediaReferences('![demo.mp4](media:clip1) [spec.pdf](media:doc-2)', { clip1: 'real-1' });
  if (!rewritten.includes('(media:real-1)') || !rewritten.includes('(media:doc-2)')) {
    throw new Error(`rewriteMediaReferences failed: ${rewritten}`);
  }
  const mediaWs = D.parseWorkspaceBundleJson({
    format: 'threads-workspace-v1',
    title: 'Media WS',
    media: [
      { id: 'clip1', name: 'demo.mp4', mime: 'video/mp4', base64: 'AAAA' },
      { id: 'badsvg', name: 'x.svg', mime: 'image/svg+xml', base64: 'PHN2Zz4=' },
    ],
    threads: [{ title: 'Lessons', messages: ['![demo.mp4](media:clip1)'] }],
  });
  if (!mediaWs.ok || mediaWs.stats.mediaCount !== 1 || mediaWs.bundle.media.length !== 1 || mediaWs.bundle.media[0].kind !== 'video') {
    throw new Error(`parseWorkspaceBundleJson media[] sanitization failed: ${JSON.stringify(mediaWs)}`);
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
  const reqsWithContent = [
    ...reqs,
    { id: 'ch1', category: 'channel', channelTopic: 'community', status: 'open', en: { title: 'Daily English', location: 'Alice', summary: 'deck' } },
    { id: 'c1', category: 'course', courseTopic: 'learning', status: 'open', chapterCount: 2, en: { title: 'Learn English', location: 'Alice', summary: 'course' } },
  ];
  if (B.filterSectionRequests(reqsWithContent, 'donations').some((r) => r.id === 'ch1' || r.id === 'c1')) {
    throw new Error('channel/course leaked into donations section');
  }
  if (B.filterSectionRequests(reqsWithContent, 'other').some((r) => r.id === 'ch1' || r.id === 'c1')) {
    throw new Error('channel/course leaked into other section');
  }
  if (B.filterSectionRequests(reqsWithContent, 'all').some((r) => r.id === 'ch1' || r.id === 'c1')) {
    throw new Error('channel/course leaked into all marketplace requests section');
  }
  if (B.filterSectionRequests(reqsWithContent, 'channels').map((x) => x.id).join(',') !== 'ch1') {
    throw new Error('filterSectionRequests channels failed');
  }
  if (B.filterSectionRequests(reqsWithContent, 'courses').map((x) => x.id).join(',') !== 'c1') {
    throw new Error('filterSectionRequests courses failed');
  }
  if (B.filterBoardRequests(reqsWithContent, { activeSection: 'courses', categoryFilter: 'learning' }).map((x) => x.id).join(',') !== 'c1') {
    throw new Error('filterBoardRequests courses topic filter failed');
  }
  if (B.filterBoardRequests(reqsWithContent, { activeSection: 'courses', categoryFilter: 'village' }).length !== 0) {
    throw new Error('filterBoardRequests courses topic exclusion failed');
  }
  if (B.filterBoardRequests(reqsWithContent, { activeSection: 'channels', categoryFilter: 'community' }).map((x) => x.id).join(',') !== 'ch1') {
    throw new Error('filterBoardRequests channels topic filter failed');
  }
  // Course listing payload check (pure ThreadsDomain)
  const dWin = {};
  new Function('window', fs.readFileSync('core/domain.js', 'utf8'))(dWin);
  const courseItem = dWin.ThreadsDomain.buildBrowseListingPayload({
    thread: {
      id: 'course-thread-1234',
      title: 'Intro Physics',
      listingCategory: 'course',
      messages: [
        { id: 'm1', kind: 'message', text: '# Lesson 1\nMotion basics' },
        { id: 'm2', kind: 'message', text: '# Lesson 2\nEnergy' },
        { id: 'm3', kind: 'system', text: 'ignore me' },
      ],
    },
    firstText: '# Lesson 1\nMotion basics',
    identity: { displayName: 'Prof. Ali', fingerprint: 'aaaa-bbbb-cccc' },
    liveLink: 'https://example.com/#live=abc',
    deleteTokenHash: 'hash1',
    courseTopic: 'learning',
  });
  if (courseItem.category !== 'course' || courseItem.chapterCount !== 2 || courseItem.courseTopic !== 'learning' || courseItem.liveLink !== 'https://example.com/#live=abc') {
    throw new Error(`buildBrowseListingPayload course failed: ${JSON.stringify(courseItem)}`);
  }
  const longCourseText =
    '# Lecture 1: Sounds\nStart speaking real English on Day 1 with ==stress rhythm== and see [[Course Hub|Hub]] and [notes](https://example.com). ' +
    'This extra sentence keeps going past two hundred and twenty characters so our word boundary trimming kicks in cleanly without cutting words awkwardly.';
  const longCourseItem = dWin.ThreadsDomain.buildBrowseListingPayload({
    thread: { id: 'course-long-1234', title: 'Learn English', listingCategory: 'course', messages: [{ id: 'm1', kind: 'message', text: longCourseText }] },
    firstText: longCourseText,
    identity: { displayName: 'Teacher', fingerprint: 'aaaa-bbbb-cccc' },
    liveLink: 'https://example.com/#live=xyz',
    deleteTokenHash: 'hash2',
  });
  const longSum = longCourseItem.en.summary;
  if (longSum.includes('==') || longSum.includes('[[') || longSum.includes('https://example.com') || !longSum.endsWith('…') || longSum.length > 225) {
    throw new Error(`course summary sanitize/trim failed: ${longSum}`);
  }
  const courseDisplayTitle = dWin.ThreadsDomain.getThreadDisplayTitle({
    id: 't1',
    title: 'Learn English',
    listingCategory: 'course',
    listingId: 'course-1234',
  });
  if (courseDisplayTitle !== 'Learn English') {
    throw new Error(`expected course display title "Learn English", got "${courseDisplayTitle}"`);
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

// 5f-bis. Multi-Workspace pure domain checks
try {
  const domWin = {};
  new Function('window', fs.readFileSync('core/node-schema.js', 'utf8'))(domWin);
  new Function('window', fs.readFileSync('node-lang/index.js', 'utf8'))(domWin);
  new Function('window', fs.readFileSync('core/domain.js', 'utf8'))(domWin);
  new Function('window', fs.readFileSync('core/workspace-domain.js', 'utf8'))(domWin);
  new Function('window', fs.readFileSync('core/course-schedule.js', 'utf8'))(domWin);
  const D = domWin.ThreadsDomain;
  const fresh = D.ensureWorkspacesState({});
  if (fresh.workspaces.length !== 1 || fresh.workspaces[0].id !== 'personal') {
    throw new Error(`Fresh state should only pre-create Personal: ${JSON.stringify(fresh.workspaces)}`);
  }
  const st = { workspaces: [{ id: 'ws_school', name: 'DTU School', kind: 'school' }, { id: 'personal', name: 'Dup' }], activeWorkspaceId: 'ws_missing' };
  const ensured = D.ensureWorkspacesState(st);
  if (ensured.workspaces.length !== 2 || ensured.workspaces[0].id !== 'personal' || ensured.workspaces[1].id !== 'ws_school' || ensured.workspaces[1].icon !== '🎓') {
    throw new Error(`Unexpected sanitized workspaces: ${JSON.stringify(ensured.workspaces)}`);
  }
  const legacyWork = D.sanitizeWorkspaces([{ id: 'work_school', name: 'DTU CS', kind: 'school' }]);
  if (legacyWork.length !== 2 || legacyWork[1].id !== 'work_school' || legacyWork[1].name !== 'DTU CS' || legacyWork[1].icon !== '🎓') {
    throw new Error(`Expected existing work_school entry to be preserved: ${JSON.stringify(legacyWork)}`);
  }
  if (ensured.activeWorkspaceId !== 'personal') {
    throw new Error('Missing activeWorkspaceId should fall back to personal');
  }
  const sampleThreads = [
    { id: 't1', title: 'Home', messages: [] },
    { id: 't2', title: 'ML', workspaceId: 'ws_school', messages: [] },
    { id: 't3', title: 'Orphan', workspaceId: 'ws_deleted', messages: [] },
  ];
  if (D.getThreadWorkspaceId(sampleThreads[1], ensured.workspaces) !== 'ws_school') throw new Error('getThreadWorkspaceId school failed');
  if (D.getThreadWorkspaceId(sampleThreads[2], ensured.workspaces) !== 'personal') throw new Error('Orphan workspace thread should map to personal');
  const personalOnly = D.filterThreadsByWorkspace(sampleThreads, 'personal', ensured.workspaces);
  const schoolOnly = D.filterThreadsByWorkspace(sampleThreads, 'ws_school', ensured.workspaces);
  if (personalOnly.length !== 2 || schoolOnly.length !== 1 || schoolOnly[0].id !== 't2') {
    throw new Error('filterThreadsByWorkspace failed');
  }
  const backed = D.sanitizeBackupThreads([
    { id: 'b1', title: 'P', workspaceId: 'personal', messages: [] },
    { id: 'b2', title: 'S', workspaceId: 'ws_school', messages: [] },
  ]);
  if ('workspaceId' in backed[0] || backed[1].workspaceId !== 'ws_school') {
    throw new Error('sanitizeBackupThreads workspaceId preservation failed');
  }
  const migState = {
    workspaces: [{ id: 'ws_school', name: 'ML 101', kind: 'school' }],
    threads: [
      { id: 'c1', title: 'Lectures', workspaceId: 'ws_school', messages: [] },
      { id: 'c2', title: 'Labs', workspaceId: 'ws_school', messages: [] },
    ],
    studyAnnotations: {
      c1: {
        __sheet__: { sheet: '# Week 1 Formulas', tabs: [{ id: 't1', title: 'Recap', content: 'OLS', updatedAt: 1 }], colorLabels: { yellow: 'Theorem' } },
        m1: { highlights: [{ id: 'h1', quote: 'MSE', color: 'yellow' }], note: '', status: '' },
      },
      c2: {
        __sheet__: { sheet: '# Lab Notes', tabs: [{ id: 't2', title: 'Code', content: 'GD', updatedAt: 2 }], colorLabels: { pink: 'Midterm' } },
      },
    },
  };
  const didMigrate = D.migrateLegacyNotebooksToWorkspaces(migState);
  const wsNbKey = D.getWorkspaceNotebookKey('ws_school');
  const merged = migState.studyAnnotations[wsNbKey] && migState.studyAnnotations[wsNbKey].__sheet__;
  if (!didMigrate || !merged || !merged.sheet.includes('Week 1 Formulas') || !merged.sheet.includes('Lab Notes') || merged.tabs.length !== 2 || merged.colorLabels.yellow !== 'Theorem' || merged.colorLabels.pink !== 'Midterm') {
    throw new Error(`migrateLegacyNotebooksToWorkspaces failed: ${JSON.stringify(merged)}`);
  }
  if (migState.studyAnnotations.c1.__sheet__ || migState.studyAnnotations.c2 || !migState.studyAnnotations.c1.m1) {
    throw new Error('migrateLegacyNotebooksToWorkspaces should remove legacy __sheet__ and keep per-slide highlights');
  }
  // Access kind (Private / Contact / Group / Public) + encrypted cluster collapsed state
  if (
    D.getThreadAccessKind({ title: 'Note' }) !== 'private' ||
    D.getThreadAccessKind({ isContact: true }) !== 'contact' ||
    D.getThreadAccessKind({ isGroup: true }) !== 'group' ||
    D.getThreadAccessKind({ collabMode: 'append' }) !== 'group' ||
    D.getThreadAccessKind({ isBroadcast: true }) !== 'public'
  ) {
    throw new Error('getThreadAccessKind classification failed');
  }
  // Group Member Power hierarchy: Owner > Editor > Member (Appender) > Viewer
  {
    const ownerFp = 'aaaa-aaaa-aaaa';
    const editorFp = 'bbbb-bbbb-bbbb';
    const memberFp = 'cccc-cccc-cccc';
    const viewerFp = 'dddd-dddd-dddd';
    const roleThread = {
      id: 'rt1',
      title: 'Role Test',
      verifiable: true,
      isGroup: true,
      ownerFp,
      collabMode: 'append',
      groupMemberFps: [editorFp, memberFp, viewerFp],
      messages: [
        { id: 'm1', kind: 'message', text: 'Owner msg', author: { fingerprint: ownerFp, name: 'Alice' } },
        { id: 'm2', kind: 'message', text: 'Member msg', author: { fingerprint: memberFp, name: 'Cara' } },
        // Owner promotes Bob -> Editor and demotes Dan -> Viewer
        { id: 's1', kind: 'system', text: `🛡️ Role updated: Bob (${editorFp}) → Editor`, author: { fingerprint: ownerFp, name: 'Alice' } },
        { id: 's2', kind: 'system', text: `🛡️ Role updated: Dan (${viewerFp}) → Viewer`, author: { fingerprint: ownerFp, name: 'Alice' } },
        // Non-owner tries to forge promotion to Editor -> MUST be ignored!
        { id: 's3', kind: 'system', text: `🛡️ Role updated: Dan (${viewerFp}) → Editor`, author: { fingerprint: viewerFp, name: 'Dan' } },
      ],
    };
    if (D.getMemberRole(roleThread, ownerFp) !== 'owner') throw new Error('Role owner mismatch');
    if (D.getMemberRole(roleThread, editorFp) !== 'editor') throw new Error('Role editor promotion failed');
    if (D.getMemberRole(roleThread, memberFp) !== 'member') throw new Error('Role member default failed');
    if (D.getMemberRole(roleThread, viewerFp) !== 'viewer') throw new Error('Role viewer demotion failed or forged!');
    if (!D.canMemberPost(roleThread, ownerFp) || !D.canMemberPost(roleThread, editorFp) || !D.canMemberPost(roleThread, memberFp)) {
      throw new Error('Owner/Editor/Member should be able to post');
    }
    if (D.canMemberPost(roleThread, viewerFp)) throw new Error('Viewer must NOT be able to post');
    if (!D.canMemberEditNode(roleThread, editorFp, roleThread.messages[0])) throw new Error('Editor should edit others’ nodes');
    if (!D.canMemberEditNode(roleThread, memberFp, roleThread.messages[1])) throw new Error('Member should edit own node');
    if (D.canMemberEditNode(roleThread, memberFp, roleThread.messages[0])) throw new Error('Member must NOT edit owner node');
    if (D.canMemberEditNode(roleThread, viewerFp, roleThread.messages[1])) throw new Error('Viewer must NOT edit any node');
    const roster = D.collectThreadMembers([], roleThread, ownerFp, null);
    if (roster.map((m) => m.role).join(',') !== 'owner,editor,member,viewer') {
      throw new Error(`Expected roster sorted Owner>Editor>Member>Viewer, got ${roster.map((m) => m.role).join(',')}`);
    }
    // Untouched seeded Study Thread must not trigger backup reminder
    const idleStudyReminder = D.computeBackupReminderState({
      threads: [{ id: 'st1', title: 'My Study Thread', isStudyThread: true, messages: [] }],
      lastBackupAt: 0,
    });
    if (idleStudyReminder.showReminder) throw new Error('Empty seeded Study Thread should not trigger backup reminder');

    // Pure cluster highlights Markdown node projection
    const hlMdEmpty = D.buildClusterHighlightsMarkdown(
      [{ id: 't1', title: 'Empty', messages: [{ id: 'm1', text: '# Slide 1' }] }],
      {}
    );
    if (hlMdEmpty !== '') throw new Error('Expected empty highlights markdown when no highlights exist');
    const hlMd = D.buildClusterHighlightsMarkdown(
      [{ id: 't1', title: 'Week 1', messages: [{ id: 'm1', text: '# Linear Regression\n\nNever touch test set.' }] }],
      { t1: { m1: { highlights: [{ id: 'h1', color: 'yellow', quote: 'Never touch test set', note: 'Exam!' }], note: 'Review formula' } } },
      { yellow: 'Key Idea' }
    );
    if (
      !hlMd.startsWith('# Highlights') ||
      !hlMd.includes('## Week 1') ||
      !hlMd.includes('> ==Never touch test set== *(Key Idea)*') ||
      !hlMd.includes('> Note: Exam!') ||
      !hlMd.includes('> Note: Review formula')
    ) {
      throw new Error(`Unexpected buildClusterHighlightsMarkdown output: ${hlMd}`);
    }
  }
  if (
    !D.matchesSidebarFolder({ title: 'Note' }, 'private') ||
    !D.matchesSidebarFolder({ isContact: true }, 'contacts') ||
    !D.matchesSidebarFolder({ isGroup: true }, 'groups') ||
    !D.matchesSidebarFolder({ isBroadcast: true }, 'public') ||
    D.matchesSidebarFolder({ isBroadcast: true }, 'private')
  ) {
    throw new Error('matchesSidebarFolder 4-access filter check failed');
  }
  const sanClusters = D.sanitizeWorkspaces([{ id: 'ws_c1', name: 'ML 101', kind: 'school', collapsed: true }]);
  if (!sanClusters.some((c) => c.id === 'ws_c1' && c.collapsed === true)) {
    throw new Error(`sanitizeWorkspaces dropped collapsed flag: ${JSON.stringify(sanClusters)}`);
  }
  const baseWsState = {
    workspaces: [{ id: 'personal', name: 'Personal', icon: '🏠', kind: 'personal' }, { id: 'ws_tmp', name: 'Temp', icon: '📁', kind: 'custom' }],
    threads: [{ id: 'st_tmp', isStudyThread: true, workspaceId: 'ws_tmp', messages: [] }],
    studyAnnotations: {},
  };
  if (D.isClusterUnused(baseWsState, 'personal')) throw new Error('personal cluster must never be considered unused');
  if (!D.isClusterUnused(baseWsState, 'ws_tmp')) throw new Error('empty custom cluster with empty study thread should be unused');
  if (D.isClusterUnused({ ...baseWsState, threads: [...baseWsState.threads, { id: 't1', workspaceId: 'ws_tmp', messages: [] }] }, 'ws_tmp')) {
    throw new Error('cluster with regular thread must not be unused');
  }
  if (D.isClusterUnused({ ...baseWsState, threads: [{ id: 'st_tmp', isStudyThread: true, workspaceId: 'ws_tmp', messages: [{ id: 'm1', text: 'notes' }] }] }, 'ws_tmp')) {
    throw new Error('cluster with non-empty study thread message must not be unused');
  }
  if (D.isClusterUnused({ ...baseWsState, studyAnnotations: { 'ws_nb:ws_tmp': { __sheet__: { sheet: '# Cheat', tabs: [] } } } }, 'ws_tmp')) {
    throw new Error('cluster with non-empty study sheet must not be unused');
  }
  ok('ThreadsDomain multi-workspace helpers OK');
} catch (err) {
  fail(`Multi-workspace domain check failed: ${err.message}`);
}

// 5f-ter. Option C normalized CLI fs-storage migration & incremental write checks
try {
  const { createFsStorage } = await import('../cli/fs-storage.mjs');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'threads-fs-v3-'));
  try {
    // Seed legacy single-blob state.json
    const legacy = {
      threads: [
        { id: 't_a', title: 'Alpha', messages: [{ id: 'm1', text: 'hi', createdAt: 1 }], updatedAt: 1 },
        { id: 't_b', title: 'Beta', workspaceId: 'work_school', messages: [{ id: 'm2', text: 'yo', createdAt: 2 }], updatedAt: 2 },
      ],
      activeThreadId: 't_a',
      workspaces: [{ id: 'work_school', name: 'Work / School', icon: '💼', kind: 'work', createdAt: 0 }],
      activeWorkspaceId: 'personal',
      studyAnnotations: { t_a: { __sheet__: { sheet: '# Notes' } } },
      blockedContacts: [],
    };
    fs.writeFileSync(path.join(tmpDir, 'state.json'), JSON.stringify(legacy), 'utf8');
    const store = createFsStorage(tmpDir);
    const loaded = store.loadState();
    if (loaded.version !== 3 || loaded.threads.length !== 2 || loaded.studyAnnotations.t_a.__sheet__.sheet !== '# Notes') {
      throw new Error('Legacy state.json migration failed');
    }
    if (!fs.existsSync(path.join(tmpDir, 'config.json')) || !fs.existsSync(path.join(tmpDir, 'workspaces.json')) || !fs.existsSync(path.join(tmpDir, 'threads', 't_a.json')) || !fs.existsSync(path.join(tmpDir, 'notebooks', 't_a.json')) || !fs.existsSync(path.join(tmpDir, 'state.v2.bak.json'))) {
      throw new Error('Normalized v3 files missing after migration');
    }
    // Incremental save: mutate only t_a, remove t_b
    loaded.threads = [{ ...loaded.threads[0], title: 'Alpha 2', updatedAt: 3 }];
    await store.saveState(loaded);
    if (!fs.existsSync(path.join(tmpDir, 'threads', 't_a.json')) || fs.existsSync(path.join(tmpDir, 'threads', 't_b.json'))) {
      throw new Error('Incremental delete of t_b failed');
    }
    const reloaded = createFsStorage(tmpDir).loadState();
    if (reloaded.threads.length !== 1 || reloaded.threads[0].title !== 'Alpha 2') {
      throw new Error('Reload from normalized v3 store failed');
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  ok('Option C fs-storage v3 migration & incremental write OK');
} catch (err) {
  fail(`Option C fs-storage check failed: ${err.message}`);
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
    'core/node-schema.js',
  'node-lang/index.js',
  'core/zip.js',
  'core/domain.js',
  'core/workspace-domain.js',
  'core/course-schedule.js',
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

// 5g-view. View-Purity Guardrail (pure views never persist, sync, or write storage directly)
{
  const PURE_VIEW_FILES = [
    'web/message-view.js',
    'web/split-editor.js',
    'web/chain-view.js',
    'node-lang/renderer.js',
  ];
  const FORBIDDEN_VIEW_RE = /\bpersistState\s*\(|\bsaveState\s*\(|\bsaveThread\s*\(|\bsyncPushThread\s*\(|\bThreadsStorage\.(?!getMediaBlob\b)/g;
  const viewLeaks = [];
  for (const file of PURE_VIEW_FILES) {
    const raw = fs.readFileSync(file, 'utf8');
    const stripped = raw
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
    const hits = stripped.match(FORBIDDEN_VIEW_RE);
    if (hits && hits.length > 0) {
      viewLeaks.push(`${file} (${hits.join(', ')})`);
    }
  }
  if (viewLeaks.length > 0) {
    fail(`Storage/sync leak detected in pure view module(s): ${viewLeaks.join('; ')}`);
  } else {
    ok(`View-Purity Guardrail OK (${PURE_VIEW_FILES.length} pure view modules, 0 storage/sync leaks)`);
  }
}

// 5g-bis. Agent-Sync Guardrail (single THREADS_CAPABILITIES registry <-> slash menu <-> ThreadsAgent <-> generated docs)
try {
  const domWin = {};
  new Function('window', fs.readFileSync('core/node-schema.js', 'utf8'))(domWin);
  new Function('window', fs.readFileSync('node-lang/index.js', 'utf8'))(domWin);
  new Function('window', fs.readFileSync('core/domain.js', 'utf8'))(domWin);
  new Function('window', fs.readFileSync('core/workspace-domain.js', 'utf8'))(domWin);
  new Function('window', fs.readFileSync('core/course-schedule.js', 'utf8'))(domWin);
  const caps = domWin.ThreadsDomain && domWin.ThreadsDomain.THREADS_CAPABILITIES;
  if (!caps) throw new Error('THREADS_CAPABILITIES missing');

  const slashWin = {};
  new Function('window', fs.readFileSync('web/slash-menu.js', 'utf8'))(slashWin);
  const slashIds = (slashWin.ThreadsSlashMenu && Array.isArray(slashWin.ThreadsSlashMenu.COMMANDS)
    ? slashWin.ThreadsSlashMenu.COMMANDS.map((c) => c.id)
    : []);
  if (JSON.stringify(slashIds) !== JSON.stringify(caps.slashCommands)) {
    throw new Error(`slash-menu.js COMMANDS (${slashIds.join(',')}) drifted from THREADS_CAPABILITIES.slashCommands (${caps.slashCommands.join(',')})`);
  }

  const agentWin = {};
  new Function('window', fs.readFileSync('ai/agent-api.js', 'utf8'))(agentWin);
  const agent = agentWin.ThreadsAgent;
  if (!agent) throw new Error('window.ThreadsAgent missing');
  const declaredMethods = caps.agentMethods.map((m) => m.name);
  const actualMethods = Object.keys(agent).filter((k) => typeof agent[k] === 'function' && k !== 'init');
  const missingOnAgent = declaredMethods.filter((m) => typeof agent[m] !== 'function');
  const undeclaredOnAgent = actualMethods.filter((m) => !declaredMethods.includes(m));
  if (missingOnAgent.length > 0 || undeclaredOnAgent.length > 0) {
    throw new Error(`ThreadsAgent drift — missing: [${missingOnAgent.join(',')}], undeclared: [${undeclaredOnAgent.join(',')}]`);
  }

  const { generateAgentDocs } = await import('../ai/gen-docs.mjs');
  const { llmsTxt, workspaceSchemaJson, nodeLangMd } = generateAgentDocs(process.cwd());
  const diskLlms = fs.readFileSync('llms.txt', 'utf8');
  const diskSchema = fs.readFileSync('workspace-schema.json', 'utf8');
  const diskNodeLang = fs.readFileSync('node-lang.md', 'utf8');
  const diskNodeLangSpec = fs.readFileSync('node-lang/SPEC.md', 'utf8');
  if (diskLlms !== llmsTxt) throw new Error('llms.txt is out of sync with THREADS_CAPABILITIES (run node ai/gen-docs.mjs)');
  if (diskSchema !== workspaceSchemaJson) throw new Error('workspace-schema.json is out of sync with THREADS_CAPABILITIES (run node ai/gen-docs.mjs)');
  if (diskNodeLang !== nodeLangMd) throw new Error('node-lang.md is out of sync with node-lang/index.js (run node ai/gen-docs.mjs)');
  if (diskNodeLangSpec !== nodeLangMd) throw new Error('node-lang/SPEC.md is out of sync with node-lang/index.js (run node ai/gen-docs.mjs)');
  if (!diskLlms.includes('node-lang.md')) throw new Error('llms.txt missing node-lang.md reference');
  if (!fs.existsSync('ai/SKILL.md') || !fs.readFileSync('ai/SKILL.md', 'utf8').includes('name: threads-course-creator')) {
    throw new Error('ai/SKILL.md missing or missing expected frontmatter');
  }
  for (const token of ['<!-- title:', '<!-- height:', 'sandbox="allow-scripts"', 'csv', '"media":', '```mermaid', 'youtube-nocookie.com', 'pmatrix', 'Present|Late|Remote', '"kind": "ledger"', 'workspace validate', 'workspace sync', 'workspace share', 'pollResults', 'ai/SKILL.md', 'mcp-server.mjs', 'share-md', 'watch', '--allow-threads', 'works for', 'Do you want me to report a feature request?', 'assistant init', 'feedback feature', 'Aid Requests & Browse Marketplace', 'browse check', 'browse publish', 'Equipment Requested', 'ownerConfirmed']) {
    if (!diskLlms.includes(token)) {
      throw new Error(`llms.txt missing expected agent documentation token: ${token}`);
    }
  }

  ok(`Agent-Sync Guardrail OK (${slashIds.length} slash cmds, ${declaredMethods.length} agent methods, llms.txt & workspace-schema.json in sync)`);
} catch (err) {
  fail(`Agent-Sync Guardrail failed: ${err.message}`);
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
    new Function('window', fs.readFileSync('core/node-schema.js', 'utf8'))(win);
    new Function('window', fs.readFileSync('node-lang/index.js', 'utf8'))(win);
    new Function('window', fs.readFileSync('core/domain.js', 'utf8'))(win);
    new Function('window', fs.readFileSync('core/workspace-domain.js', 'utf8'))(win);
    new Function('window', fs.readFileSync('core/course-schedule.js', 'utf8'))(win);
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

// 5h-bis. Cache-bust version guardrail, NodeSchema validation, Offline Outbox & 409 Conflict Reconcile
try {
  const { checkVersions } = await import('../scripts/bump-version.mjs');
  const vCheck = checkVersions();
  if (!vCheck.ok) {
    throw new Error(`Cache-bust drift detected: ${vCheck.errors.join('; ')}`);
  }
  ok(`Cache-bust version & sw.js ASSETS guardrail OK (v${vCheck.version})`);
} catch (err) {
  fail(`Cache-bust guardrail failed: ${err.message}`);
}

try {
  const nsWin = {};
  new Function('window', fs.readFileSync('core/node-schema.js', 'utf8'))(nsWin);
  const NS = nsWin.ThreadsNodeSchema;
  if (!NS || NS.NODE_SCHEMA_VERSION !== 1 || !Array.isArray(NS.NODE_KINDS)) {
    throw new Error('ThreadsNodeSchema missing version/kinds');
  }
  const normalized = NS.normalizeNode({ text: 'Hello', kind: 'bogus' }, { createId: () => 'n1', nowMs: 1234 });
  if (normalized.id !== 'n1' || normalized.kind !== 'message' || normalized.createdAt !== 1234 || !Array.isArray(normalized.attachments)) {
    throw new Error(`Unexpected normalizeNode result: ${JSON.stringify(normalized)}`);
  }
  if (!NS.validateNode(normalized).valid) {
    throw new Error('Valid normalized node failed validateNode');
  }
  if (NS.validateNode({ id: '', kind: 'unknown', text: 42, createdAt: -1 }).valid) {
    throw new Error('Invalid node unexpectedly passed validateNode');
  }
  // Signed node preserves fields verbatim and flags missing author/signature
  const signedBroken = NS.normalizeNode({ id: 's1', nodeHash: 'abc', text: 'tampered', createdAt: 100 });
  if (signedBroken.nodeHash !== 'abc' || NS.validateNode(signedBroken).valid) {
    throw new Error('Signed node preservation/validation failed');
  }
  const tv = NS.validateThreadNodes({
    id: 't1',
    messages: [normalized, { ...normalized, id: 'n1' }],
  });
  if (tv.valid || !tv.errors.some((e) => e.includes('Duplicate node id'))) {
    throw new Error(`Expected duplicate node id error, got: ${JSON.stringify(tv)}`);
  }
  ok('ThreadsNodeSchema validation & normalization checks OK');
} catch (err) {
  fail(`ThreadsNodeSchema check failed: ${err.message}`);
}

// 5j. The Node Language (node-lang/index.js) spec, prompt & linter checks
try {
  const nlWin = {};
  new Function('window', fs.readFileSync('node-lang/index.js', 'utf8'))(nlWin);
  const NL = nlWin.ThreadsNodeLang;
  if (!NL || !NL.NODE_LANGUAGE_SPEC || NL.NODE_LANGUAGE_SPEC.name !== 'The Node Language') {
    throw new Error('NODE_LANGUAGE_SPEC missing or wrong name');
  }
  const md = NL.buildNodeLanguageMarkdown('https://max-dtu.github.io/threads/');
  const prompt = NL.buildNodeLanguagePrompt('Gradient Descent', 'https://max-dtu.github.io/threads/');
  if (!md.includes('# The Node Language') || !md.includes(':::details') || !prompt.includes('Gradient Descent')) {
    throw new Error('buildNodeLanguageMarkdown/Prompt missing expected sections');
  }
  const cleanRes = NL.lintNodeMarkdown('# Intro\n\nLoss: $$\\boxed{\\underset{x}{\\min} \\|x\\|_2 + \\underbrace{a+b}_{s}}$$\n\n{{gradient}}\n\n:::details Hint\nStep opposite the gradient.\n:::\n\n> [!TIP] Note\n> Keep learning rate small.\n\n````markdown\n```js\nconst ok = 1;\n```\n:::\n````\n');
  if (!cleanRes.ok || cleanRes.warnings.length > 0 || cleanRes.stats.cloze !== 1 || cleanRes.stats.callouts !== 1 || cleanRes.stats.details !== 1) {
    throw new Error(`Clean markdown lint failed: ${JSON.stringify(cleanRes)}`);
  }
  const badRes = NL.lintNodeMarkdown('$$\\newcommand{\\bad}{x}$$\n\n:::details Open\nMissing closer\n\n```app\n<script src="https://cdn.example.com/lib.js"></script>\n```\n\n```js\nfunction broken( {\n```\n');
  const errCodes = new Set(badRes.errors.map((e) => e.code));
  const warnCodes = new Set(badRes.warnings.map((w) => w.code));
  if (!errCodes.has('js_syntax_error')) throw new Error(`Expected js_syntax_error: ${JSON.stringify(badRes)}`);
  for (const w of ['unsupported_tex_macro', 'unclosed_details', 'app_external_cdn']) {
    if (!warnCodes.has(w)) throw new Error(`Expected warning ${w}: ${JSON.stringify(badRes)}`);
  }
  const teacherLint = NL.lintNodeMarkdown('> [!OBJECTIVES] G\n> - A\n\n:::cards\nA :: B\n:::\n\n:::steps\n1. S\n:::\n\n:::solution\nD\n:::\n\n:::rubric\n- [ ] X (5 pts)\n:::\n\nCheck: 1+1?\nAnswer: 2\n');
  if (!teacherLint.ok || teacherLint.warnings.length > 0 || teacherLint.stats.cards !== 1 || teacherLint.stats.steps !== 1 || teacherLint.stats.solutions !== 1 || teacherLint.stats.rubrics !== 1 || teacherLint.stats.checks !== 1) {
    throw new Error(`Teacher v1.3 lint stats failed: ${JSON.stringify(teacherLint)}`);
  }
  const unclosedCards = NL.lintNodeMarkdown(':::cards\nA :: B\n');
  if (!unclosedCards.warnings.some((w) => w.code === 'unclosed_block')) {
    throw new Error(`Expected unclosed_block warning for unclosed :::cards: ${JSON.stringify(unclosedCards)}`);
  }

  // TeX symbol sync guardrail: every key in renderer TEX_SYMBOLS must be in SUPPORTED_TEX_MACROS
  const rendWin = {};
  const tinyDoc = {
    createElement: (t) => ({ tag: t, children: [], attrs: {}, style: {}, dataset: {}, setAttribute() {}, appendChild() {}, append() {}, replaceChildren() {}, addEventListener() {}, classList: { add() {}, remove() {}, contains: () => false } }),
    createElementNS: (_, t) => ({ tag: t, children: [], attrs: {}, style: {}, dataset: {}, setAttribute() {}, appendChild() {}, append() {}, replaceChildren() {}, addEventListener() {}, classList: { add() {}, remove() {}, contains: () => false } }),
    createTextNode: (s) => ({ tag: '#text', text: String(s) }),
  };
  new Function('window', 'document', fs.readFileSync('node-lang/renderer.js', 'utf8'))(rendWin, tinyDoc);
  const missingSymbols = Object.keys(rendWin.ThreadsNodeLangRenderer.TEX_SYMBOLS || {}).filter((k) => !NL.SUPPORTED_TEX_MACROS.has(k));
  if (missingSymbols.length > 0) {
    throw new Error(`Renderer TEX_SYMBOLS missing from SUPPORTED_TEX_MACROS: ${missingSymbols.join(', ')}`);
  }
  const arrowLint = NL.lintNodeMarkdown('Pitch rises $\\nearrow$ and falls $\\searrow$ with $a_n \\uparrow L \\iff x \\in \\mathbb{R} \\setminus \\{0\\}$');
  if (!arrowLint.ok || arrowLint.warnings.length > 0) {
    throw new Error(`Expected 0 warnings for expanded arrows/symbols: ${JSON.stringify(arrowLint)}`);
  }

  // Blank-line tolerance regression for Quiz: & Check: (AI often inserts blank line before * [ ] options)
  const spacedQuizMd = [
    'Quiz: You walk into a café and want a tea. Which sounds **polite and natural**?',
    '',
    '* [ ] Give me a tea.',
    '* [ ] I want buy a tea.',
    '* [x] Could I get a tea, please?',
    '* [ ] Tea, now.',
    '',
    'Explain: "Could I get [item], please?" is polite and versatile.',
    '',
    'Quiz: Which words are **stressed content words**? (Select all that apply)',
    '',
    '* [x] where',
    '* [ ] is',
    '* [ ] the',
    '* [x] station',
    'Explain: Content words carry the stress.',
    '',
    'Check: What is 2 + 2?',
    '',
    'Answer: 4',
    '',
    'Hint: Even number.',
    '',
    'Explain: 2 + 2 = 4.',
  ].join('\n');
  const mkMiniNode = (tag, text = '') => ({
    tag, text, className: '', children: [], attrs: {}, style: {}, dataset: {},
    setAttribute(k, v) { this.attrs[k] = String(v); },
    appendChild(c) { this.children.push(c); return c; },
    append(...xs) { xs.forEach((x) => this.appendChild(x)); },
    replaceChildren(...xs) { this.children = []; this.append(...xs); },
    addEventListener() {},
    classList: { add() {}, remove() {}, contains: () => false },
  });
  const walkMini = (n, out = []) => { out.push(n); for (const c of (n.children || [])) walkMini(c, out); return out; };
  const spacedWin = {};
  const spacedDoc = {
    createElement: (t) => mkMiniNode(t),
    createElementNS: (_, t) => mkMiniNode(t),
    createTextNode: (s) => mkMiniNode('#text', String(s)),
  };
  new Function('window', 'document', fs.readFileSync('node-lang/renderer.js', 'utf8'))(spacedWin, spacedDoc);
  const spacedHost = mkMiniNode('div');
  spacedWin.ThreadsNodeLangRenderer.render(spacedHost, spacedQuizMd);
  const spacedNodes = walkMini(spacedHost);
  const spacedQuizBoxes = spacedNodes.filter((n) => n.className === 'md-quiz');
  const spacedCheckBoxes = spacedNodes.filter((n) => n.className === 'md-quiz md-check');
  const leakedTasks = spacedNodes.filter((n) => String(n.className || '').includes('md-task'));
  if (spacedQuizBoxes.length !== 2 || spacedCheckBoxes.length !== 1 || leakedTasks.length !== 0) {
    throw new Error(`Blank-line Quiz/Check regression: quizzes=${spacedQuizBoxes.length}, checks=${spacedCheckBoxes.length}, leakedTasks=${leakedTasks.length}`);
  }
  if (!spacedNodes.some((n) => n.className === 'md-quiz-check-btn')) {
    throw new Error('Spaced multi-select Quiz missing Check Answer button');
  }
  const spacedExplains = spacedNodes.filter((n) => n.className === 'md-quiz-explain');
  if (spacedExplains.length !== 3 || spacedExplains.some((el) => !el.hidden)) {
    throw new Error(`Expected 3 hidden Explain blocks, got ${spacedExplains.length}`);
  }
  const spacedLint = NL.lintNodeMarkdown(spacedQuizMd);
  if (!spacedLint.ok || spacedLint.warnings.length > 0 || spacedLint.stats.quiz !== 2 || spacedLint.stats.checks !== 1) {
    throw new Error(`Spaced Quiz/Check lint mismatch: ${JSON.stringify(spacedLint)}`);
  }

  // 4 Surgical Robustness Fixes: currency $, bolded directives + spaced options, indented fences, exact line numbers
  const robustMd = [
    'Coffee is $5 and tea is $3 (save $5-$10). Real math: $x^2 + 2x$.',
    '',
    '**Quiz:** Which is prime?',
    '',
    '* [ ] 4',
    '',
    '* [x] 5',
    '',
    '**Explain:** Only divisible by 1 and 5.',
    '',
    '**Check:** 2 + 2?',
    '**Answer:** 4',
    '**Hint:** Even.',
    '**Explain:** 2+2=4.',
    '',
    ':::steps Indented code',
    '1. Look:',
    '  ```py',
    '  def f():',
    '      return 1',
    '  ```',
    ':::',
  ].join('\n');
  const robustHost = mkMiniNode('div');
  spacedWin.ThreadsNodeLangRenderer.render(robustHost, robustMd);
  const robustNodes = walkMini(robustHost);
  const mathNodes = robustNodes.filter((n) => n.tag === 'math');
  if (mathNodes.length !== 1) {
    throw new Error(`Expected exactly 1 <math> node (not currency $5/$3), got ${mathNodes.length}`);
  }
  if (robustNodes.filter((n) => n.className === 'md-quiz').length !== 1) {
    throw new Error('Bolded **Quiz:** with spaced options did not render .md-quiz');
  }
  if (robustNodes.filter((n) => n.className === 'md-quiz md-check').length !== 1) {
    throw new Error('Bolded **Check:** / **Answer:** did not render .md-check');
  }
  if (robustNodes.filter((n) => String(n.className || '').includes('md-task')).length !== 0) {
    throw new Error('Bolded Quiz leaked plain .md-task checklist');
  }
  if (!robustNodes.some((n) => String(n.className || '').includes('md-code-block') && n.className.includes('md-code-cell')) && !robustNodes.some((n) => String(n.className || '').includes('md-code-block'))) {
    throw new Error('Indented ```py fence inside :::steps did not render .md-code-block');
  }
  const robustLint = NL.lintNodeMarkdown(robustMd);
  if (!robustLint.ok || robustLint.warnings.length > 0 || robustLint.stats.quiz !== 1 || robustLint.stats.checks !== 1) {
    throw new Error(`Robust lint mismatch: ${JSON.stringify(robustLint)}`);
  }

  // Exact 1-based line numbers in lintNodeMarkdown reporter
  const lineCheck = NL.lintNodeMarkdown([
    '# Title',
    'Line 2 ok',
    '$$\\newcommand{\\a}{b}$$',
    '```js',
    'const bad = ;',
    '```',
    'Quiz: No answer?',
    '- [ ] A',
    ':::details Unclosed',
    'body',
  ].join('\n'));
  const byCode = (code) => [...lineCheck.errors, ...lineCheck.warnings].find((x) => x.code === code);
  if (byCode('unsupported_tex_macro')?.line !== 3 || !byCode('unsupported_tex_macro').message.startsWith('Line 3:')) {
    throw new Error(`Wrong line for unsupported_tex_macro: ${JSON.stringify(byCode('unsupported_tex_macro'))}`);
  }
  if (byCode('js_syntax_error')?.line !== 4 || !byCode('js_syntax_error').message.startsWith('Line 4:')) {
    throw new Error(`Wrong line for js_syntax_error: ${JSON.stringify(byCode('js_syntax_error'))}`);
  }
  if (byCode('ungraded_quiz')?.line !== 7 || !byCode('ungraded_quiz').message.startsWith('Line 7:')) {
    throw new Error(`Wrong line for ungraded_quiz: ${JSON.stringify(byCode('ungraded_quiz'))}`);
  }
  if (byCode('unclosed_details')?.line !== 9 || !byCode('unclosed_details').message.startsWith('Line 9:')) {
    throw new Error(`Wrong line for unclosed_details: ${JSON.stringify(byCode('unclosed_details'))}`);
  }

  // deriveNodeFilename helper
  const fn1 = NL.deriveNodeFilename('# **Lecture 1:** *Ridge* & $L_2$ ==Penalty==!\n\nBody text.');
  if (fn1 !== 'lecture-1-ridge-l-2-penalty.md') {
    throw new Error(`Unexpected derived filename: ${fn1}`);
  }
  const fn2 = NL.deriveNodeFilename('No heading here, just prose.');
  if (fn2 !== 'node.md') {
    throw new Error(`Unexpected fallback filename: ${fn2}`);
  }

  ok('The Node Language (node-lang/index.js) v1.3 spec, prompt & linter checks OK');
} catch (err) {
  fail(`ThreadsNodeLang check failed: ${err.message}`);
}

// 5k. Pure ZIP & Raw Markdown Archive round-trip checks (core/zip.js)
try {
  const zlib = await import('node:zlib');
  const zWin = {};
  new Function('window', 'globalThis', fs.readFileSync('node-lang/index.js', 'utf8'))(zWin, zWin);
  new Function('window', 'globalThis', fs.readFileSync('core/zip.js', 'utf8'))(zWin, zWin);
  const Z = zWin.ThreadsZip;
  if (!Z || typeof Z.buildZip !== 'function' || typeof Z.parseZip !== 'function') {
    throw new Error('ThreadsZip exports missing');
  }
  // 1) Store ZIP round-trip (UTF-8 path & content)
  const stored = Z.buildZip([
    { name: '01-intro/01-hello.md', data: '# Hello 🌍\n\nCafé & $5.' },
    { name: '__MACOSX/._junk.md', data: 'ignore' },
  ]);
  const parsedStored = await Z.parseZip(stored);
  if (parsedStored.length !== 1 || parsedStored[0].name !== '01-intro/01-hello.md' || !parsedStored[0].text.includes('🌍')) {
    throw new Error(`Store ZIP round-trip failed: ${JSON.stringify(parsedStored)}`);
  }
  // 2) Deflate (method 8) ZIP reader check
  const rawPayload = Buffer.from('# Deflated Lesson\n\nWorks with zlib deflate!', 'utf8');
  const deflated = zlib.deflateRawSync(rawPayload);
  const nameBuf = Buffer.from('01-deflated.md', 'utf8');
  const crcVal = Z.crc32(new Uint8Array(rawPayload));
  const localH = Buffer.alloc(30 + nameBuf.length);
  localH.writeUInt32LE(0x04034b50, 0);
  localH.writeUInt16LE(20, 4);
  localH.writeUInt16LE(0x0800, 6);
  localH.writeUInt16LE(8, 8);
  localH.writeUInt32LE(crcVal, 14);
  localH.writeUInt32LE(deflated.length, 18);
  localH.writeUInt32LE(rawPayload.length, 22);
  localH.writeUInt16LE(nameBuf.length, 26);
  nameBuf.copy(localH, 30);
  const cdH = Buffer.alloc(46 + nameBuf.length);
  cdH.writeUInt32LE(0x02014b50, 0);
  cdH.writeUInt16LE(20, 4);
  cdH.writeUInt16LE(20, 6);
  cdH.writeUInt16LE(0x0800, 8);
  cdH.writeUInt16LE(8, 10);
  cdH.writeUInt32LE(crcVal, 16);
  cdH.writeUInt32LE(deflated.length, 20);
  cdH.writeUInt32LE(rawPayload.length, 24);
  cdH.writeUInt16LE(nameBuf.length, 28);
  cdH.writeUInt32LE(0, 42);
  nameBuf.copy(cdH, 46);
  const eocdH = Buffer.alloc(22);
  eocdH.writeUInt32LE(0x06054b50, 0);
  eocdH.writeUInt16LE(1, 8);
  eocdH.writeUInt16LE(1, 10);
  eocdH.writeUInt32LE(cdH.length, 12);
  eocdH.writeUInt32LE(localH.length + deflated.length, 16);
  const deflateZip = new Uint8Array(Buffer.concat([localH, deflated, cdH, eocdH]));
  const parsedDeflate = await Z.parseZip(deflateZip);
  if (parsedDeflate.length !== 1 || !parsedDeflate[0].text.includes('zlib deflate!')) {
    throw new Error(`Deflate ZIP parse failed: ${JSON.stringify(parsedDeflate)}`);
  }
  // 3) Thread Raw ZIP -> archive parse (single-folder -> kind: 'thread')
  const thZip = Z.buildThreadRawZip({
    title: 'Week 1: Intro',
    messages: [
      { id: '1', text: '# First Node\n\nAlpha.' },
      { id: '2', text: '# Second Node\n\nBeta ![img](media:abc)' },
    ],
  });
  if (thZip.count !== 2 || !thZip.hasLocalMedia || !thZip.entries[0].name.startsWith('01-') || !thZip.entries[1].name.startsWith('02-')) {
    throw new Error(`Thread raw zip mismatch: ${JSON.stringify({ count: thZip.count, hasLocalMedia: thZip.hasLocalMedia, names: thZip.entries.map((e) => e.name) })}`);
  }
  const thArchive = Z.parseRawMarkdownArchive(await Z.parseZip(thZip.bytes), thZip.filename);
  if (thArchive.kind !== 'thread' || thArchive.nodes.length !== 2 || !thArchive.nodes[0].text.includes('Alpha')) {
    throw new Error(`Thread archive parse failed: ${JSON.stringify(thArchive)}`);
  }
  // 4) Workspace Raw ZIP -> wrapper folder + __MACOSX -> round-trip parse
  const wsZip = Z.buildWorkspaceRawZip({
    title: 'ML 101 Course',
    threads: [
      { title: 'Week 1', messages: [{ text: '# Linear Regression\n\nMSE.' }] },
      { title: 'Week 2', messages: [{ text: '# Logistic Regression\n\nSigmoid.' }] },
    ],
    notebookTabs: [
      { title: 'Cheatsheet', content: '# Formulas\n\n$y = mx + b$' },
      { title: 'Glossary', content: 'Bias vs Variance' },
    ],
  });
  if (wsZip.threadCount !== 2 || wsZip.nodeCount !== 2 || wsZip.notebookCount !== 2) {
    throw new Error(`Workspace raw zip counts mismatch: ${JSON.stringify(wsZip)}`);
  }
  const wrappedEntries = [
    ...(await Z.parseZip(wsZip.bytes)).map((e) => ({ name: `ml-101-course/${e.name}`, text: e.text })),
    { name: '__MACOSX/._ds.md', text: 'junk' },
  ];
  const wsArchive = Z.parseRawMarkdownArchive(wrappedEntries, 'fallback.zip');
  if (
    wsArchive.kind !== 'workspace' ||
    wsArchive.bundle.format !== 'threads-workspace-v1' ||
    wsArchive.bundle.threads.length !== 2 ||
    !wsArchive.bundle.threads[0].notebook ||
    !wsArchive.bundle.threads[0].notebook.cheatsheet.includes('Formulas') ||
    wsArchive.bundle.threads[0].notebook.tabs.length !== 1
  ) {
    throw new Error(`Workspace archive round-trip failed: ${JSON.stringify(wsArchive)}`);
  }
  ok('Pure ZIP & Raw Markdown Archive (core/zip.js) Store/Deflate & 2-way round-trip OK');
} catch (err) {
  fail(`ThreadsZip check failed: ${err.message}`);
}

try {
  const RELAY = 'https://mock-conflict.local';
  const storeChannels = new Map();
  let forceOffline = false;
  const conflictFetch = async (urlStr, opts = {}) => {
    if (forceOffline) throw new Error('Network offline');
    const u = new URL(urlStr);
    const method = (opts.method || 'GET').toUpperCase();
    const body = opts.body ? JSON.parse(opts.body) : null;
    if (u.pathname.startsWith('/pubkey/')) {
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    }
    if (u.pathname.startsWith('/relay/')) {
      const ch = decodeURIComponent(u.pathname.slice('/relay/'.length));
      if (method === 'POST') {
        const cur = storeChannels.get(ch);
        const incomingCount = Number(body.nodeCount) || 0;
        if (cur && incomingCount <= cur.nodeCount) {
          return { ok: false, status: 409, json: async () => ({ conflict: true, existing: cur }) };
        }
        const rec = {
          version: cur ? cur.version + 1 : 1,
          nodeCount: incomingCount,
          envelope: body.envelope,
        };
        storeChannels.set(ch, rec);
        return { ok: true, status: 200, json: async () => ({ ok: true, version: rec.version, nodeCount: rec.nodeCount }) };
      }
      const cur = storeChannels.get(ch);
      if (!cur) return { ok: false, status: 404, json: async () => ({ exists: false }) };
      return { ok: true, status: 200, json: async () => ({ exists: true, ...cur }) };
    }
    return { ok: false, status: 404, json: async () => ({ error: 'Not found' }) };
  };

  function makeSyncClient(sharedIdentity) {
    const win = {};
    let savedOutbox = [];
    let savedIdentity = sharedIdentity || null;
    const storage = {
      saveState: async () => {},
      getIdentity: async () => savedIdentity,
      saveIdentity: async (id) => { savedIdentity = id; },
      saveMedia: async () => {},
      getMediaBlob: async () => null,
      deleteMediaBatch: async () => {},
      getSyncOutbox: async () => JSON.parse(JSON.stringify(savedOutbox)),
      saveSyncOutbox: async (list) => { savedOutbox = JSON.parse(JSON.stringify(list)); },
    };
    win.ThreadsStorage = storage;
    new Function('window', fs.readFileSync('core/crypto.js', 'utf8'))(win);
    new Function('window', fs.readFileSync('core/chain.js', 'utf8'))(win);
    new Function('window', 'fetch', fs.readFileSync('core/sync.js', 'utf8'))(win, conflictFetch);
    new Function('window', fs.readFileSync('core/node-schema.js', 'utf8'))(win);
    new Function('window', fs.readFileSync('node-lang/index.js', 'utf8'))(win);
    new Function('window', fs.readFileSync('core/domain.js', 'utf8'))(win);
    new Function('window', fs.readFileSync('core/workspace-domain.js', 'utf8'))(win);
    new Function('window', fs.readFileSync('core/course-schedule.js', 'utf8'))(win);
    new Function('window', 'fetch', fs.readFileSync('core/engine.js', 'utf8'))(win, conflictFetch);
    const engine = win.ThreadsEngine.createEngine({
      storage,
      relayUrl: RELAY,
      fetchFn: conflictFetch,
    });
    return { win, engine, getOutbox: () => savedOutbox };
  }

  const clientA = makeSyncClient();
  const idA = await clientA.engine.ensureIdentity();
  const clientB = makeSyncClient();
  const idB = await clientB.engine.ensureIdentity();

  const thA = await clientA.engine.createThread({ title: 'Shared Log', color: '#10b981', verifiable: true });
  await clientA.win.ThreadsSync.ensureThreadSyncMeta(thA, RELAY);
  const okInit = await clientA.engine.syncPushThread(thA);
  if (!okInit) throw new Error('Initial push failed');

  // Share initial state to B
  const initBundle = await clientA.win.ThreadsChain.exportSignedThreadBundle(thA);
  initBundle.thread.sync = { ...thA.sync };
  clientB.engine.getState().threads = [JSON.parse(JSON.stringify(initBundle.thread))];

  // Offline outbox test: B fails push while offline, flushes cleanly when back online
  forceOffline = true;
  await clientB.engine.sendMessage(thA.id, { text: 'B offline node' });
  await new Promise((r) => setTimeout(r, 25));
  if (clientB.engine.getSyncOutboxCount() !== 1 || clientB.getOutbox().length !== 1) {
    throw new Error(`Expected outbox count 1 while offline, got ${clientB.engine.getSyncOutboxCount()} / persisted ${clientB.getOutbox().length}`);
  }

  // Meanwhile A comes online and appends its own node first (creates divergence!)
  forceOffline = false;
  await clientA.engine.sendMessage(thA.id, { text: 'A concurrent node' });
  await new Promise((r) => setTimeout(r, 30));

  // Now B flushes outbox -> hits 409 -> pulls A -> reconciles & re-signs B's node onto A's tip -> re-pushes
  const flushRes = await clientB.engine.flushSyncOutbox();
  if (flushRes.remaining !== 0 || clientB.engine.getSyncOutboxCount() !== 0) {
    throw new Error(`Outbox did not flush cleanly: ${JSON.stringify(flushRes)}`);
  }

  const mergedB = clientB.engine.getThread(thA.id);
  const verMerged = await clientB.win.ThreadsChain.verifyThreadChain(mergedB);
  if (!verMerged.valid) {
    throw new Error(`Reconciled chain failed verification: ${verMerged.reason}`);
  }
  const texts = mergedB.messages.map((m) => m.text);
  if (!texts.includes('A concurrent node') || !texts.includes('B offline node')) {
    throw new Error(`Reconciled thread missing concurrent nodes: ${JSON.stringify(texts)}`);
  }
  if (mergedB.messages[0].author.fingerprint !== idA.fingerprint || mergedB.messages[1].author.fingerprint !== idB.fingerprint) {
    throw new Error('Unexpected authorship after 409 reconcile');
  }
  ok('Offline persistent outbox & automatic 409 conflict reconcile OK');
} catch (err) {
  fail(`Outbox / 409 conflict reconcile test failed: ${err.message}`);
}

// 5h-ter. Course Schedule pure domain checks (self-paced, scheduled, .ics, zero-knowledge push payload)
try {
  const csWin = {};
  new Function('window', fs.readFileSync('core/node-schema.js', 'utf8'))(csWin);
  new Function('window', fs.readFileSync('node-lang/index.js', 'utf8'))(csWin);
  new Function('window', fs.readFileSync('core/domain.js', 'utf8'))(csWin);
  new Function('window', fs.readFileSync('core/workspace-domain.js', 'utf8'))(csWin);
  new Function('window', fs.readFileSync('core/course-schedule.js', 'utf8'))(csWin);
  const CS = csWin.ThreadsCourseSchedule;
  if (!CS) throw new Error('ThreadsCourseSchedule missing');

  // Self-paced progression: Lecture 1 -> mark mastered -> Lecture 2 -> all mastered
  const spThreads = [
    { id: 't_ann', title: 'Announcements', isBroadcast: true, messages: [{ id: 'a1', text: '# Welcome' }] },
    { id: 't_lec', title: 'Lectures', isBroadcast: true, messages: [{ id: 'l1', text: '# Lecture 1 — Intro' }, { id: 'l2', text: '# Lecture 2 — OLS' }] },
  ];
  const p0 = CS.computeNextSelfPacedNode(spThreads, {});
  if (p0.total !== 2 || p0.done !== 0 || !p0.next || p0.next.nodeId !== 'l1' || p0.completed) {
    throw new Error(`Unexpected initial self-paced progress: ${JSON.stringify(p0)}`);
  }
  const p1 = CS.computeNextSelfPacedNode(spThreads, { t_lec: { l1: { status: 'mastered' } } });
  if (p1.done !== 1 || !p1.next || p1.next.nodeId !== 'l2' || p1.completed) {
    throw new Error(`Expected Lecture 2 next after mastering Lecture 1: ${JSON.stringify(p1)}`);
  }
  const p2 = CS.computeNextSelfPacedNode(spThreads, { t_lec: { l1: { status: 'mastered' }, l2: { status: 'mastered' } } });
  if (!p2.completed || p2.percent !== 100 || p2.next !== null) {
    throw new Error(`Expected course completed: ${JSON.stringify(p2)}`);
  }

  // Scheduled university timetable + deadlines
  const futureDue = Date.now() + 3 * 86400000;
  const uniSched = CS.sanitizeCourseSchedule({
    mode: 'scheduled',
    sessions: [{ id: 's1', kind: 'lab', title: 'TA Lab', days: [4], time: '13:00', durationMin: 120, location: 'Room 210' }],
    deadlines: [{ id: 'd1', kind: 'assignment', title: 'Lab 1 Due', dueAt: futureDue, location: 'Portal' }],
  });
  const uniPlan = CS.sanitizeStudentStudyPlan({
    enabled: true,
    mode: 'scheduled',
    sessionLeadMin: 30,
    deadlineLeadHours: [24, 2],
    completedDeadlineIds: [],
    schedule: uniSched,
  });
  const upcoming = CS.computeUpcomingScheduledEvents(uniPlan, [], {});
  if (upcoming.length !== 2 || !upcoming.some((e) => e.entryType === 'session' && e.location === 'Room 210')) {
    throw new Error(`Unexpected upcoming scheduled events: ${JSON.stringify(upcoming)}`);
  }

  // Completed deadline excluded from zero-knowledge push oneShotUtcMs
  const zkCompleted = CS.buildZeroKnowledgePushSchedulePayload([
    { id: 'ws_uni', name: 'SECRET UNI COURSE', studyPlan: { ...uniPlan, completedDeadlineIds: ['d1'] } },
  ]);
  if (zkCompleted.oneShotUtcMs.length !== 0) {
    throw new Error('Completed deadline should not emit oneShotUtcMs push trigger');
  }

  // Zero-knowledge push payload MUST contain zero titles, rooms, or workspace names
  const spPlan = CS.sanitizeStudentStudyPlan({ enabled: true, mode: 'self_paced', days: [1, 5], time: '18:00' });
  const zkPayload = CS.buildZeroKnowledgePushSchedulePayload([
    { id: 'ws_ml', name: 'Machine Learning Secret', studyPlan: spPlan },
    { id: 'ws_uni', name: 'DTU Secret Course', studyPlan: uniPlan },
  ]);
  const zkJson = JSON.stringify(zkPayload);
  if (/Machine|Learning|Secret|DTU|Room|210|TA Lab|Lab 1/i.test(zkJson)) {
    throw new Error(`Zero-knowledge leak detected in push payload: ${zkJson}`);
  }
  if (zkPayload.weeklySlots.length !== 3 || zkPayload.oneShotUtcMs.length !== 2) {
    throw new Error(`Unexpected ZK slot counts: ${zkJson}`);
  }

  // RFC 5545 .ics export
  const icsSp = CS.buildCourseScheduleIcs({ workspaceName: 'Self-Paced ML', plan: spPlan });
  const icsUni = CS.buildCourseScheduleIcs({ workspaceName: 'DTU Algorithms', plan: uniPlan });
  if (!icsSp.includes('BEGIN:VCALENDAR') || !icsSp.includes('RRULE:FREQ=WEEKLY;BYDAY=MO,FR') || !icsSp.includes('BEGIN:VALARM')) {
    throw new Error(`Invalid self-paced .ics output: ${icsSp}`);
  }
  if (!icsUni.includes('LOCATION:Room 210') || !icsUni.includes('Lab 1 Due') || !icsUni.includes('BEGIN:VALARM')) {
    throw new Error(`Invalid scheduled .ics output: ${icsUni}`);
  }

  ok('Course schedule domain checks OK (self-paced, scheduled, .ics, zero-knowledge push payload)');
} catch (err) {
  fail(`Course schedule domain check failed: ${err.message}`);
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

    // CLI course import --json & course export
    const tmpCourseFile = path.join(tmpDir, 'ml.threads-course.json');
    fs.writeFileSync(tmpCourseFile, JSON.stringify({
      format: 'threads-course-v1',
      title: 'CLI ML 101',
      instructor: 'Agent Bot',
      lectures: [{ title: 'Lecture 1', markdown: '# L1\n\nLoss: {{MSE}}', lab: { title: 'Lab 1', markdown: '# Lab 1\n- [ ] Task' } }],
      notebook: { cheatsheet: '# CS' },
    }), 'utf8');
    const courseImpOut = JSON.parse(runCli('course', 'import', tmpCourseFile, '--json'));
    if (!courseImpOut.ok || courseImpOut.stats.lectureCount !== 1 || courseImpOut.stats.labCount !== 1 || !courseImpOut.threads.lectures) {
      throw new Error(`CLI course import --json failed: ${JSON.stringify(courseImpOut)}`);
    }
    const courseExpOut = JSON.parse(runCli('course', 'export', courseImpOut.threads.lectures));
    if (courseExpOut.title !== 'CLI ML 101' || courseExpOut.lectures.length !== 2 || !courseExpOut.notebook) {
      throw new Error(`CLI course export failed: ${JSON.stringify(courseExpOut)}`);
    }

    // CLI describe --json, workspace import (4 threads), ls --json & workspace export
    const descOut = JSON.parse(runCli('describe', '--json'));
    if (descOut.workspaceFormat !== 'threads-workspace-v1') {
      throw new Error(`CLI describe --json failed: ${JSON.stringify(descOut)}`);
    }
    const tmpWsFile = path.join(tmpDir, 'ws.json');
    fs.writeFileSync(tmpWsFile, JSON.stringify({
      format: 'threads-workspace-v1',
      title: 'CLI 4-Thread WS',
      threads: [
        { title: 'Hub', avatar: '🧭', pinned: true, messages: ['# Hub'] },
        { title: 'Week 1', isBroadcast: true, messages: ['# W1'], notebook: { cheatsheet: '# CS', colorLabels: { yellow: 'Core' } } },
        { title: 'Week 2', messages: ['# W2'] },
        { title: 'Polls', collabMode: 'append', messages: [{ kind: 'poll', text: '[vote-options:Yes|No]\nReady?' }] },
      ],
    }), 'utf8');
    const wsImpOut = JSON.parse(runCli('workspace', 'import', tmpWsFile, '--json'));
    if (!wsImpOut.ok || wsImpOut.stats.threadCount !== 4 || wsImpOut.threadIds.length !== 4 || !wsImpOut.summary) {
      throw new Error(`CLI workspace import --json failed: ${JSON.stringify(wsImpOut)}`);
    }
    const wsValOk = JSON.parse(runCli('workspace', 'validate', tmpWsFile, '--json'));
    if (!wsValOk.ok || !wsValOk.valid || !wsValOk.summary || wsValOk.summary.threadCount !== 4) {
      throw new Error(`CLI workspace validate (valid) failed: ${JSON.stringify(wsValOk)}`);
    }
    const tmpBadWs = path.join(tmpDir, 'bad-ws.json');
    fs.writeFileSync(tmpBadWs, JSON.stringify({
      format: 'threads-workspace-v1',
      title: 'Bad WS',
      threads: [{ title: 'Bad', messages: ['```js\nconst x = ;\n```'] }],
    }), 'utf8');
    let badValExit = 0;
    try {
      runCli('workspace', 'validate', tmpBadWs, '--json');
    } catch (e) {
      badValExit = e.status || 1;
      const parsedBad = JSON.parse(String(e.stdout || '{}'));
      if (parsedBad.valid !== false || !parsedBad.errors.some((x) => x.code === 'js_syntax_error')) {
        throw new Error(`CLI workspace validate (invalid) unexpected output: ${e.stdout}`);
      }
    }
    if (badValExit !== 1) throw new Error(`Expected exit 1 on invalid workspace validate, got ${badValExit}`);

    const tmpSyncWs = path.join(tmpDir, 'sync-ws.json');
    fs.writeFileSync(tmpSyncWs, JSON.stringify({
      format: 'threads-workspace-v1',
      title: 'CLI 4-Thread WS',
      threads: [{ title: 'Week 1', isBroadcast: true, messages: ['# W1 revised', '# W1 lab'] }],
    }), 'utf8');
    const wsSyncOut = JSON.parse(runCli('workspace', 'sync', tmpSyncWs, '--json'));
    if (!wsSyncOut.ok || wsSyncOut.mode !== 'merge' || wsSyncOut.merge.updatedThreads !== 1 || wsSyncOut.merge.revisedNodes !== 1 || wsSyncOut.merge.appendedNodes !== 1) {
      throw new Error(`CLI workspace sync --json failed: ${JSON.stringify(wsSyncOut)}`);
    }
    const syncVerifyOut = runCli('verify', wsSyncOut.threadIds[0]);
    if (!/valid|verified|OK/i.test(syncVerifyOut)) {
      throw new Error(`CLI verify after workspace sync failed: ${syncVerifyOut}`);
    }
    let shareOfflineExit = 0;
    try {
      runCli('workspace', 'share', '--offline', '--json');
    } catch (e) {
      shareOfflineExit = e.status || 1;
      const parsedShare = JSON.parse(String(e.stdout || '{}'));
      if (parsedShare.ok !== false) throw new Error(`CLI workspace share --offline unexpected output: ${e.stdout}`);
    }
    if (shareOfflineExit !== 1) throw new Error(`Expected exit 1 on workspace share --offline, got ${shareOfflineExit}`);

    // CLI search, summary, share-md (with relative local PNG auto-hydration), --allow-threads scope, and watch --offline
    const cliSearch = JSON.parse(runCli('search', '#exam', '--json'));
    if (!cliSearch.ok || typeof cliSearch.totalMatches !== 'number') {
      throw new Error(`CLI search --json failed: ${JSON.stringify(cliSearch)}`);
    }
    const cliSum = JSON.parse(runCli('summary', wsSyncOut.threadIds[0], '--json'));
    if (!cliSum.ok || !cliSum.summary || cliSum.summary.id !== wsSyncOut.threadIds[0]) {
      throw new Error(`CLI summary --json failed: ${JSON.stringify(cliSum)}`);
    }
    const tmpReportPng = path.join(tmpDir, 'report-dot.png');
    fs.writeFileSync(tmpReportPng, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'));
    const tmpReportMd = path.join(tmpDir, 'report.md');
    fs.writeFileSync(tmpReportMd, '# Weekly Report\n\n![dot](./report-dot.png)\n\n#ops tag check', 'utf8');
    const shareMdOut = JSON.parse(runCli('share-md', tmpReportMd, '--offline', '--json'));
    if (!shareMdOut.ok || shareMdOut.offline !== true || shareMdOut.mediaCount !== 1 || shareMdOut.title !== 'Weekly Report') {
      throw new Error(`CLI share-md --offline --json failed: ${JSON.stringify(shareMdOut)}`);
    }
    const scopedLs = JSON.parse(runCli('--allow-threads', 'Weekly Report', 'ls', '--json'));
    if (!scopedLs.threads || scopedLs.threads.length !== 1 || scopedLs.threads[0].title !== 'Weekly Report') {
      throw new Error(`CLI --allow-threads scoping failed: ${JSON.stringify(scopedLs)}`);
    }
    let watchOfflineExit = 0;
    try {
      runCli('watch', '--offline', '--json');
    } catch (e) {
      watchOfflineExit = e.status || 1;
    }
    if (watchOfflineExit !== 1) throw new Error(`Expected exit 1 on watch --offline, got ${watchOfflineExit}`);

    // CLI assistant init & feedback feature
    const asstInitOut = JSON.parse(runCli('assistant', 'init', '--name', 'Nova', '--works-for', 'Max', '--start', 'Help me study', '--json'));
    if (!asstInitOut.ok || asstInitOut.displayName !== 'Nova' || asstInitOut.role !== 'AI Assistant · works for Max' || !String(asstInitOut.startLink || '').includes('#dm=')) {
      throw new Error(`CLI assistant init --json failed: ${JSON.stringify(asstInitOut)}`);
    }
    const asstLinkOut = JSON.parse(runCli('assistant', 'link', '--start', 'Hi Nova', '--json'));
    if (!asstLinkOut.ok || !String(asstLinkOut.startLink || '').includes('Hi+Nova')) {
      throw new Error(`CLI assistant link --json failed: ${JSON.stringify(asstLinkOut)}`);
    }
    const showJsonOut = JSON.parse(runCli('show', shareMdOut.threadId, '--json'));
    if (!showJsonOut.ok || !Array.isArray(showJsonOut.messages) || !showJsonOut.messages[0]?.attachments?.[0]?.localPath) {
      throw new Error(`CLI show --json attachment localPath failed: ${JSON.stringify(showJsonOut)}`);
    }
    const replySendOut = JSON.parse(runCli('send', shareMdOut.threadId, 'Nested reply', '--reply-to', showJsonOut.messages[0].id, '--json'));
    if (!replySendOut.ok || !replySendOut.messageId) {
      throw new Error(`CLI send --reply-to failed: ${JSON.stringify(replySendOut)}`);
    }
    const fbOut = JSON.parse(runCli('feedback', 'feature', 'Scheduled recurring posts', '--requested-by', 'Max', '--json'));
    if (!fbOut.ok || fbOut.kind !== 'feature' || !fbOut.targetFp || !fbOut.threadId) {
      throw new Error(`CLI feedback feature --json failed: ${JSON.stringify(fbOut)}`);
    }

    // CLI browse check & browse publish (confirmation gate + confirmed offline publish)
    const tmpAidWs = path.join(tmpDir, 'aid-ws.json');
    fs.writeFileSync(tmpAidWs, JSON.stringify({
      format: 'threads-workspace-v1',
      title: 'Aid Draft',
      threads: [{
        title: 'Al-Amal School',
        verifiable: true,
        messages: [
          'School / Organization: Al-Amal School\nCity / Area: Idlib, Syria\nEquipment Requested: 20 laptops for students\nStudents Impacted: 180\nPrice: $5000 ($250/laptop)\nSchool Social: https://youtube.com/watch?v=demo\nVillage / Town: https://facebook.com/groups/idlib\nLocal Voucher: Local Education Coordinator',
        ],
      }],
    }), 'utf8');
    const aidImp = JSON.parse(runCli('workspace', 'import', tmpAidWs, '--json'));
    const aidTid = aidImp.threadIds[0];
    const checkOut = JSON.parse(runCli('browse', 'check', aidTid, '--category', 'equipment', '--json'));
    if (!checkOut.ok || checkOut.trustScore !== 100) {
      throw new Error(`CLI browse check failed: ${JSON.stringify(checkOut)}`);
    }
    let unconfirmedBrowseExit = 0;
    try {
      runCli('browse', 'publish', aidTid, '--category', 'equipment', '--json');
    } catch (e) {
      unconfirmedBrowseExit = e.status || 1;
      const p = JSON.parse(String(e.stdout || '{}'));
      if (p.needsConfirmation !== true) throw new Error(`Expected needsConfirmation on browse publish, got ${e.stdout}`);
    }
    if (unconfirmedBrowseExit !== 1) throw new Error(`Expected exit 1 on unconfirmed browse publish, got ${unconfirmedBrowseExit}`);
    const pubOut = JSON.parse(runCli('browse', 'publish', aidTid, '--category', 'equipment', '--confirm', '--offline', '--json'));
    if (!pubOut.ok || pubOut.listing?.studentsImpacted !== 180 || !String(pubOut.browseUrl || '').includes('directory.html?tab=donations')) {
      throw new Error(`CLI browse publish --confirm failed: ${JSON.stringify(pubOut)}`);
    }

    // Stdio MCP Server subprocess E2E (newline-delimited JSON-RPC + --allow-threads)
    const mcpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'threads-mcp-smoke-'));
    try {
      const mcpInput = [
        JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } }),
        JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
        JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
        JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'threads_describe', arguments: {} } }),
        JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'threads_create_thread', arguments: { title: 'MCP Ops', type: 'verifiable' } } }),
        JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'threads_send_message', arguments: { threadId: 'MCP Ops', text: '# Deploy Check\nStatus green #deploy' } } }),
        JSON.stringify({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'threads_search', arguments: { query: '#deploy' } } }),
        JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'threads_get_thread_summary', arguments: { threadId: 'MCP Ops' } } }),
        JSON.stringify({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'threads_share_markdown', arguments: { markdown: '# Brief\n\nAll good.' } } }),
        JSON.stringify({ jsonrpc: '2.0', id: 10, method: 'tools/call', params: { name: 'threads_setup_assistant', arguments: { name: 'Nova', worksFor: 'Max', startContext: 'Hello Nova' } } }),
        JSON.stringify({ jsonrpc: '2.0', id: 11, method: 'tools/call', params: { name: 'threads_report_feature_request', arguments: { summary: 'Cron posts', ownerConfirmed: false } } }),
        JSON.stringify({ jsonrpc: '2.0', id: 12, method: 'tools/call', params: { name: 'threads_report_feature_request', arguments: { summary: 'Cron posts', requestedBy: 'Max', ownerConfirmed: true } } }),
        JSON.stringify({ jsonrpc: '2.0', id: 13, method: 'tools/call', params: { name: 'threads_evaluate_aid_request_trust', arguments: { text: 'Equipment Requested: 20 laptops for students' } } }),
        JSON.stringify({ jsonrpc: '2.0', id: 14, method: 'tools/call', params: { name: 'threads_publish_browse_listing', arguments: { threadId: 'MCP Ops', ownerConfirmed: false } } }),
        JSON.stringify({ jsonrpc: '2.0', id: 15, method: 'tools/call', params: { name: 'threads_publish_browse_listing', arguments: { threadId: 'MCP Ops', category: 'equipment', ownerConfirmed: true } } }),
      ].join('\n') + '\n';
      const mcpRaw = execFileSync(
        process.execPath,
        [path.resolve('ai/mcp-server.mjs'), '--data', mcpDir, '--offline', '--agent-name', 'TestBot', '--agent-role', 'AI Agent'],
        { input: mcpInput, encoding: 'utf8', timeout: 15000 }
      );
      const mcpMsgs = mcpRaw.trim().split('\n').map((l) => JSON.parse(l));
      const byId = new Map(mcpMsgs.map((m) => [m.id, m]));
      const initRes = byId.get(1)?.result;
      const listRes = byId.get(2)?.result;
      const descTool = JSON.parse(byId.get(3)?.result?.content?.[0]?.text || '{}');
      const sendTool = JSON.parse(byId.get(5)?.result?.content?.[0]?.text || '{}');
      const searchTool = JSON.parse(byId.get(6)?.result?.content?.[0]?.text || '{}');
      const sumTool = JSON.parse(byId.get(7)?.result?.content?.[0]?.text || '{}');
      const mdTool = JSON.parse(byId.get(8)?.result?.content?.[0]?.text || '{}');
      const setupTool = JSON.parse(byId.get(10)?.result?.content?.[0]?.text || '{}');
      const fbUnconfirmed = JSON.parse(byId.get(11)?.result?.content?.[0]?.text || '{}');
      const fbConfirmed = JSON.parse(byId.get(12)?.result?.content?.[0]?.text || '{}');
      const trustTool = JSON.parse(byId.get(13)?.result?.content?.[0]?.text || '{}');
      const pubUnconf = JSON.parse(byId.get(14)?.result?.content?.[0]?.text || '{}');
      const pubConf = JSON.parse(byId.get(15)?.result?.content?.[0]?.text || '{}');
      if (
        initRes?.serverInfo?.name !== 'threads-mcp' ||
        !Array.isArray(listRes?.tools) || listRes.tools.length < 19 ||
        descTool?.identity?.role !== 'AI Agent' ||
        !sendTool?.ok ||
        searchTool?.totalMatches !== 1 ||
        sumTool?.summary?.title !== 'MCP Ops' ||
        !mdTool?.ok || mdTool?.offline !== true ||
        setupTool?.role !== 'AI Assistant · works for Max' || !String(setupTool?.startLink || '').includes('#dm=') ||
        fbUnconfirmed?.needsConfirmation !== true || !String(fbUnconfirmed?.prompt || '').includes('Do you want me to report a feature request?') ||
        !fbConfirmed?.ok || fbConfirmed?.kind !== 'feature' ||
        !trustTool?.ok || !Array.isArray(trustTool?.missingTrustBoosters) ||
        pubUnconf?.needsConfirmation !== true ||
        !pubConf?.ok || !String(pubConf?.browseUrl || '').includes('directory.html?tab=donations')
      ) {
        throw new Error(`MCP server E2E assertion failed: ${mcpRaw}`);
      }
      // Verify --allow-threads denies access to out-of-scope threads
      const denyRaw = execFileSync(
        process.execPath,
        [path.resolve('ai/mcp-server.mjs'), '--data', mcpDir, '--offline', '--allow-threads', 'Brief'],
        { input: JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'threads_get_thread', arguments: { threadId: 'MCP Ops' } } }) + '\n', encoding: 'utf8', timeout: 15000 }
      );
      const denyMsg = JSON.parse(denyRaw.trim());
      if (denyMsg?.result?.isError !== true) {
        throw new Error(`MCP --allow-threads did not deny out-of-scope read: ${denyRaw}`);
      }
    } finally {
      fs.rmSync(mcpDir, { recursive: true, force: true });
    }
    const lsJson = JSON.parse(runCli('ls', '--json'));
    if (!Array.isArray(lsJson.threads) || lsJson.threads.length < 4) {
      throw new Error(`CLI ls --json failed: ${JSON.stringify(lsJson)}`);
    }
    const wsExpOut = JSON.parse(runCli('workspace', 'export'));
    if (wsExpOut.format !== 'threads-workspace-v1' || wsExpOut.threads.length < 4) {
      throw new Error(`CLI workspace export failed: ${JSON.stringify(wsExpOut)}`);
    }

    // CLI media add & workspace import with local "path" media item
    const tmpPng = path.join(tmpDir, 'dot.png');
    fs.writeFileSync(tmpPng, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'));
    const mediaAddOut = JSON.parse(runCli('media', 'add', tmpPng, '--json'));
    if (!mediaAddOut.ok || mediaAddOut.kind !== 'image' || !mediaAddOut.markdown.includes(`(media:${mediaAddOut.mediaId})`)) {
      throw new Error(`CLI media add --json failed: ${JSON.stringify(mediaAddOut)}`);
    }
    const tmpMediaWs = path.join(tmpDir, 'media-ws.json');
    fs.writeFileSync(tmpMediaWs, JSON.stringify({
      format: 'threads-workspace-v1',
      title: 'CLI Media WS',
      media: [{ id: 'localdot', name: 'dot.png', path: './dot.png' }],
      threads: [{ title: 'Media Lesson', messages: ['# Demo\n\n![dot.png](media:localdot)'] }],
    }), 'utf8');
    const mediaWsOut = JSON.parse(runCli('workspace', 'import', tmpMediaWs, '--json'));
    if (!mediaWsOut.ok || mediaWsOut.stats.mediaCount !== 1) {
      throw new Error(`CLI workspace import with local path media failed: ${JSON.stringify(mediaWsOut)}`);
    }

    // Test editMessage (signed revision) & joinLiveLink (#record= export/import) via createHeadlessApp
    const { createHeadlessApp } = await import('../cli/core-loader.mjs');
    const hApp = await createHeadlessApp({ dataDir: tmpDir, offline: true });
    const th = hApp.engine.getState().threads.find((t) => t && t.title === 'Terminal Notes') || hApp.engine.getState().threads[0];
    const msgId = th.messages[0].id;
    const editRes = await hApp.engine.editMessage(th.id, msgId, 'Revised signed terminal note');
    if (editRes.error || !editRes.revision) throw new Error('editMessage signed revision failed');
    const localTh = await hApp.engine.createThread({ title: 'Whitespace Check', verifiable: false });
    const localSent = await hApp.engine.sendMessage(localTh.id, { text: 'initial' });
    const wsRes = await hApp.engine.editMessage(localTh.id, localSent.message.id, '  keep spaces  ', { persist: false, preserveWhitespace: true });
    if (wsRes.error || wsRes.message.text !== '  keep spaces  ') {
      throw new Error(`editMessage preserveWhitespace failed: ${JSON.stringify(wsRes)}`);
    }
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

    // Test course import-md (create -> merge -> browse publish --category course)
    const courseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'threads-md-course-'));
    try {
      fs.writeFileSync(path.join(courseDir, '01-intro.node.md'), '# Lesson 1\nWelcome to CLI MD Course!\n');
      fs.writeFileSync(path.join(courseDir, '02-next.node.md'), '# Lesson 2\nGoing deeper.\n');
      const impCreate = JSON.parse(runCli('course', 'import-md', courseDir, '--title', 'CLI MD Course', '--json'));
      if (!impCreate.ok || impCreate.mode !== 'create' || impCreate.chapterCount !== 2 || !impCreate.threadId) {
        throw new Error(`course import-md create failed: ${JSON.stringify(impCreate)}`);
      }
      fs.writeFileSync(path.join(courseDir, '01-intro.node.md'), '# Lesson 1 (Updated)\nWelcome to CLI MD Course v2!\n');
      fs.writeFileSync(path.join(courseDir, '03-final.node.md'), '# Lesson 3\nWrap up.\n');
      const impMerge = JSON.parse(runCli('course', 'import-md', courseDir, '--title', 'CLI MD Course', '--merge', '--json'));
      if (!impMerge.ok || impMerge.mode !== 'merge' || impMerge.chapterCount !== 3 || impMerge.revisedNodes !== 1 || impMerge.appendedNodes !== 1) {
        throw new Error(`course import-md merge failed: ${JSON.stringify(impMerge)}`);
      }
      const pubCourse = JSON.parse(runCli('browse', 'publish', impCreate.threadId, '--category', 'course', '--topic', 'learning', '--confirm', '--json'));
      if (!pubCourse.ok || pubCourse.category !== 'course' || !String(pubCourse.browseUrl || '').includes('directory.html?tab=courses') || pubCourse.listing?.chapterCount !== 3) {
        throw new Error(`browse publish course failed: ${JSON.stringify(pubCourse)}`);
      }
      runCli('name', 'Prof. Smoke');
      const repub = JSON.parse(runCli('browse', 'publish', impCreate.threadId, '--category', 'course', '--topic', 'learning', '--confirm', '--json'));
      if (
        !repub.ok ||
        repub.updated !== true ||
        repub.listingId !== pubCourse.listingId ||
        repub.listing?.creatorName !== 'Prof. Smoke' ||
        repub.listing?.deleteTokenHash !== pubCourse.listing?.deleteTokenHash ||
        !String(repub.listing?.en?.summary || '').includes('Lesson 1 (Updated)')
      ) {
        throw new Error(`browse republish course failed: ${JSON.stringify(repub)}`);
      }
    } finally {
      fs.rmSync(courseDir, { recursive: true, force: true });
    }

    // In-process mock relay check verifying deleteToken ownership gate on re-publish
    {
      const http = await import('node:http');
      const nodeCrypto = await import('node:crypto');
      const { createHeadlessApp, publishThreadToBrowse } = await import('../cli/core-loader.mjs');
      const listings = new Map();
      const postBodies = [];
      const mockDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'threads-repub-mock-'));
      const server = http.createServer((req, res) => {
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          const sendJson = (code, obj) => {
            res.writeHead(code, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(obj));
          };
          if (req.url === '/board/requests' && req.method === 'POST') {
            const body = JSON.parse(raw || '{}');
            postBodies.push(body);
            const item = body && body.item;
            if (!item || !item.id) return sendJson(400, { error: 'Missing item.id' });
            const prev = listings.get(item.id);
            if (prev && prev.deleteTokenHash) {
              const tok = typeof body.deleteToken === 'string' ? body.deleteToken.trim() : '';
              const tokHash = tok ? nodeCrypto.createHash('sha256').update(tok).digest('hex') : '';
              if (!tokHash || tokHash !== prev.deleteTokenHash) {
                return sendJson(403, { error: 'Unauthorized: invalid owner token for listing update' });
              }
            }
            listings.set(item.id, item);
            return sendJson(200, { ok: true, count: listings.size });
          }
          if (req.url && req.url.startsWith('/relay/')) {
            return sendJson(200, { ok: true });
          }
          return sendJson(404, { error: 'Not found' });
        });
      });
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const { port } = server.address();
      try {
        const app = await createHeadlessApp({
          dataDir: mockDataDir,
          relayUrl: `http://127.0.0.1:${port}`,
        });
        const ident = await app.engine.ensureIdentity();
        ident.displayName = 'Author v1';
        await app.engine.persistState();
        const th = await app.engine.createThread('Mock Course');
        await app.engine.sendMessage(th.id, { text: '# Chapter 1\nLearning how re-publish preserves ownership token.' });
        const first = await publishThreadToBrowse(app, th, {
          category: 'course',
          courseTopic: 'learning',
          ownerConfirmed: true,
        });
        if (!first.ok || first.updated !== false || 'deleteToken' in postBodies[0]) {
          throw new Error(`mock initial publish failed: ok=${first.ok} updated=${first.updated} hasTok=${'deleteToken' in (postBodies[0] || {})}`);
        }
        ident.displayName = 'Author v2';
        await app.engine.persistState();
        const second = await publishThreadToBrowse(app, th, {
          category: 'course',
          courseTopic: 'learning',
          ownerConfirmed: true,
        });
        const sentTok = postBodies[1] && postBodies[1].deleteToken;
        const sentTokHash = sentTok ? nodeCrypto.createHash('sha256').update(sentTok).digest('hex') : '';
        if (
          !second.ok ||
          second.updated !== true ||
          second.listingId !== first.listingId ||
          second.listing?.creatorName !== 'Author v2' ||
          sentTokHash !== first.listing?.deleteTokenHash
        ) {
          throw new Error(`mock republish failed: ${JSON.stringify(second)}`);
        }
      } finally {
        await new Promise((resolve) => server.close(resolve));
        fs.rmSync(mockDataDir, { recursive: true, force: true });
      }
    }

    ok(`Terminal CLI subprocess E2E OK (ID: ${fpMatch[0]}, edit/verify/joinLiveLink/import-md verified)`);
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
