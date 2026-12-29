(() => {
  'use strict';

  const GH_API = 'https://api.github.com';

  const WORD_LIST = [
    'amber', 'birch', 'cedar', 'cloud', 'coral', 'crest', 'dawn', 'ember',
    'fern', 'fjord', 'frost', 'glade', 'grove', 'harbor', 'hazel', 'ivory',
    'jade', 'larch', 'linen', 'lotus', 'maple', 'meadow', 'mist', 'moss',
    'olive', 'opal', 'orbit', 'pearl', 'pine', 'plume', 'prism', 'quartz',
    'reed', 'ridge', 'river', 'sage', 'shell', 'slate', 'solar', 'spark',
    'spruce', 'stone', 'storm', 'swift', 'terra', 'thyme', 'tide', 'timber',
    'vale', 'velvet', 'willow', 'zephyr',
  ];

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeEmbedJson(obj) {
    return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  }

  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    return window.ThreadsCrypto.bytesToBase64(bytes);
  }

  function slugify(title) {
    const base = String(title || 'thread')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    return base || 'thread';
  }

  function randomHex(byteLen) {
    const buf = new Uint8Array(byteLen);
    crypto.getRandomValues(buf);
    return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function generatePassphrase() {
    const buf = new Uint32Array(4);
    crypto.getRandomValues(buf);
    const w1 = WORD_LIST[buf[0] % WORD_LIST.length];
    const w2 = WORD_LIST[buf[1] % WORD_LIST.length];
    const w3 = WORD_LIST[buf[2] % WORD_LIST.length];
    const num = 100 + (buf[3] % 900);
    return `${w1}-${w2}-${w3}-${num}`;
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  // ---------- GitHub REST API ----------
  async function ghRequest(token, path, options = {}) {
    const res = await fetch(`${GH_API}${path}`, {
      cache: 'no-store',
      ...options,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
    });

    let data = null;
    const text = await res.text();
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = { message: text };
      }
    }
    return { ok: res.ok, status: res.status, data };
  }

  async function getFileSha(config, filePath) {
    const res = await ghRequest(
      config.token,
      `/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/contents/${filePath}?ref=${encodeURIComponent(config.branch)}&_=${Date.now()}`
    );
    if (res.ok && res.data && res.data.sha) return res.data.sha;
    return null;
  }

  async function putFile(config, filePath, utf8Content, commitMessage) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const sha = await getFileSha(config, filePath);
      const body = {
        message: commitMessage,
        content: utf8ToBase64(utf8Content),
        branch: config.branch,
        ...(sha ? { sha } : {}),
      };
      const res = await ghRequest(
        config.token,
        `/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/contents/${filePath}`,
        { method: 'PUT', body: JSON.stringify(body) }
      );
      if (res.ok) return res.data;
      if (res.status === 409 && attempt === 0) {
        await sleep(450);
        continue;
      }
      const msg = (res.data && res.data.message) || `GitHub upload failed (${res.status})`;
      throw new Error(msg);
    }
  }

  async function deleteFile(config, filePath, commitMessage) {
    const sha = await getFileSha(config, filePath);
    if (!sha) return;
    const res = await ghRequest(
      config.token,
      `/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/contents/${filePath}`,
      {
        method: 'DELETE',
        body: JSON.stringify({
          message: commitMessage,
          sha,
          branch: config.branch,
        }),
      }
    );
    if (!res.ok && res.status !== 404) {
      const msg = (res.data && res.data.message) || `GitHub delete failed (${res.status})`;
      throw new Error(msg);
    }
  }

  async function setupSite({ token, repo, siteTitle, contactInfo, supportUrl, existingPublished }) {
    const cleanToken = String(token || '').trim();
    const cleanRepo = String(repo || 'threads-site')
      .trim()
      .replace(/[^a-zA-Z0-9._-]/g, '-');
    const cleanTitle = String(siteTitle || 'My Threads').trim() || 'My Threads';
    const cleanContact = String(contactInfo || '').trim();
    const cleanSupport = String(supportUrl || '').trim();

    if (!cleanToken) throw new Error('Please enter a GitHub Personal Access Token.');
    if (!cleanRepo) throw new Error('Please enter a repository name.');

    // 1. Validate token & detect username
    const userRes = await ghRequest(cleanToken, '/user');
    if (!userRes.ok || !userRes.data || !userRes.data.login) {
      throw new Error(
        userRes.status === 401
          ? 'Invalid GitHub token. Please check it and try again.'
          : (userRes.data && userRes.data.message) || 'Could not authenticate with GitHub.'
      );
    }
    const owner = userRes.data.login;

    // 2. Check or create repository
    let branch = 'main';
    let createdNewRepo = false;
    const repoCheck = await ghRequest(
      cleanToken,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(cleanRepo)}`
    );

    if (repoCheck.status === 404) {
      const createRes = await ghRequest(cleanToken, '/user/repos', {
        method: 'POST',
        body: JSON.stringify({
          name: cleanRepo,
          description: 'Published threads from Threads (local-first notes)',
          private: false,
          auto_init: true,
        }),
      });
      if (!createRes.ok) {
        const msg = (createRes.data && createRes.data.message) || 'Could not create repository.';
        throw new Error(`${msg} (Make sure your token has "public_repo" scope.)`);
      }
      branch = (createRes.data && createRes.data.default_branch) || 'main';
      createdNewRepo = true;
      await sleep(1400);
    } else if (repoCheck.ok) {
      branch = (repoCheck.data && repoCheck.data.default_branch) || 'main';
    } else {
      throw new Error((repoCheck.data && repoCheck.data.message) || 'Could not access repository.');
    }

    const config = {
      token: cleanToken,
      owner,
      repo: cleanRepo,
      siteTitle: cleanTitle,
      branch,
      siteUrl: `https://${owner.toLowerCase()}.github.io/${cleanRepo}/`,
      ...(cleanContact ? { contactInfo: cleanContact } : {}),
      ...(cleanSupport ? { supportUrl: cleanSupport } : {}),
      published: existingPublished || {},
    };

    // 3. Push .nojekyll, initial index.html, and feed.xml
    await putFile(config, '.nojekyll', '', 'Configure GitHub Pages (.nojekyll)');
    await putFile(config, 'index.html', generateIndexHtml(config), 'Update Threads homepage');
    await putFile(config, 'feed.xml', generateRssXml(config), 'Update RSS feed');

    // 4. Enable GitHub Pages if not already enabled
    const pagesCheck = await ghRequest(
      cleanToken,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(cleanRepo)}/pages`
    );
    if (pagesCheck.status === 404) {
      const enableRes = await ghRequest(
        cleanToken,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(cleanRepo)}/pages`,
        {
          method: 'POST',
          body: JSON.stringify({
            source: { branch, path: '/' },
          }),
        }
      );
      if (enableRes.ok && enableRes.data && enableRes.data.html_url) {
        config.siteUrl = enableRes.data.html_url;
      }
    } else if (pagesCheck.ok && pagesCheck.data && pagesCheck.data.html_url) {
      config.siteUrl = pagesCheck.data.html_url;
    }

    if (!config.siteUrl.endsWith('/')) config.siteUrl += '/';
    return { config, createdNewRepo };
  }

  // ---------- Thread Bundle Builder ----------
  async function buildThreadBundle(thread) {
    const mediaMap = {};
    for (const msg of thread.messages) {
      for (const att of msg.attachments || []) {
        if (mediaMap[att.id]) continue;
        const blob = await window.ThreadsStorage.getMediaBlob(att.id);
        if (!blob) continue;
        const bytes = new Uint8Array(await blob.arrayBuffer());
        mediaMap[att.id] = {
          mime: att.mime || blob.type || 'application/octet-stream',
          base64: window.ThreadsCrypto.bytesToBase64(bytes),
        };
      }
    }

    return {
      id: thread.id,
      title: thread.title,
      color: thread.color || '#10b981',
      createdAt: thread.createdAt,
      updatedAt: thread.updatedAt,
      publishedAt: Date.now(),
      verifiable: Boolean(thread.verifiable),
      genesisHash: thread.genesisHash || null,
      anchors: thread.anchors || [],
      messages: thread.messages,
      media: mediaMap,
    };
  }

  // ---------- Standalone HTML Generators ----------
  const SHARED_VIEWER_CSS = `
:root{--bg:#f3f5f7;--surface:#fff;--bubble:#dcfce7;--text:#111827;--muted:#6b7280;--meta:#475569;--accent:#10b981;--border:#e5e7eb;--shadow:0 1px 3px rgba(15,23,42,.06)}
@media(prefers-color-scheme:dark){:root{--bg:#0b0f13;--surface:#11161b;--bubble:#123c2d;--text:#f1f5f9;--muted:#94a3b8;--meta:#a7f3d0;--accent:#10b981;--border:#1f2933;--shadow:0 1px 3px rgba(0,0,0,.3)}}
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Inter,Helvetica,Arial,sans-serif;background:var(--bg);color:var(--text);line-height:1.5;-webkit-font-smoothing:antialiased}
a{color:var(--accent)}button{font:inherit;cursor:pointer;border:none;background:none;color:inherit}
.wrap{max-width:760px;margin:0 auto;padding:24px 16px 56px}
.topbar{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:20px}
.back{display:inline-flex;align-items:center;gap:6px;font-size:.88rem;font-weight:600;color:var(--muted);text-decoration:none}
.back:hover{color:var(--text)}
.badge{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;background:rgba(16,185,129,.14);color:var(--accent);font-size:.74rem;font-weight:600}
.site-header{padding:6px 2px 18px;margin-bottom:18px;border-bottom:1px solid var(--border)}
.site-header h1{margin:0;font-size:1.6rem;font-weight:800;letter-spacing:-.03em}
.site-header p{margin:6px 0 0;font-size:.86rem;color:var(--muted)}
.site-contact{margin-top:8px;font-size:.84rem;color:var(--muted)}
.site-contact a,.site-contact-footer a{color:var(--accent);text-decoration:none;font-weight:600}
.site-contact a:hover,.site-contact-footer a:hover{text-decoration:underline}
.site-contact-footer{margin-top:24px;padding-top:14px;border-top:1px solid var(--border);font-size:.84rem;color:var(--muted);text-align:center;display:flex;flex-direction:column;align-items:center;gap:10px}
.support-btn{display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border-radius:999px;background:var(--accent);color:#fff!important;font-size:.82rem;font-weight:700;text-decoration:none!important;margin-top:10px}
.support-btn:hover{opacity:.92}
.sub-badge{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:999px;font-size:.7rem;font-weight:700;background:rgba(245,158,11,.16);color:#b45309;border:1px solid rgba(245,158,11,.45);margin-left:6px}
@media (prefers-color-scheme:dark){.sub-badge{color:#fcd34d}}
.copyright-note{margin-top:14px;font-size:.75rem;color:var(--muted);opacity:.85}
.hero{display:flex;align-items:center;gap:14px;padding:18px;border-radius:16px;background:var(--surface);border:1px solid var(--border);box-shadow:var(--shadow);margin-bottom:14px}
.avatar{width:44px;height:44px;border-radius:999px;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;flex-shrink:0}
.hero h1{margin:0;font-size:1.25rem;letter-spacing:-.02em}.hero p{margin:2px 0 0;font-size:.82rem;color:var(--muted)}
.tabs{display:flex;gap:4px;border-bottom:1px solid var(--border);margin-bottom:18px;overflow-x:auto}
.tab{position:relative;padding:10px 14px;font-size:.88rem;font-weight:600;color:var(--muted);white-space:nowrap}
.tab.active{color:var(--accent)}.tab.active::after{content:'';position:absolute;left:10px;right:10px;bottom:0;height:2px;background:var(--accent);border-radius:2px}
.count{margin-left:4px;padding:1px 6px;border-radius:999px;background:rgba(100,116,139,.14);font-size:.72rem}
.date-pill{margin:16px 0 10px}.date-pill span{padding:4px 12px;border-radius:999px;background:var(--surface);border:1px solid var(--border);font-size:.74rem;font-weight:600;color:var(--muted)}
.timeline-list{border-left:2px solid var(--border);margin-left:8px;padding-left:18px;display:flex;flex-direction:column;gap:12px}
.tl-item{position:relative;padding:13px 16px;border-radius:12px;background:var(--surface);border:1px solid var(--border);box-shadow:var(--shadow);overflow-wrap:anywhere}
.tl-item::before{content:'';position:absolute;left:-24px;top:18px;width:10px;height:10px;border-radius:50%;background:var(--accent);border:2px solid var(--bg)}
.tl-item.other{background:var(--bubble)}
.tl-item.other::before{background:#3b82f6}
.tl-head{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:.74rem;color:var(--muted);margin-bottom:6px;flex-wrap:wrap}
.toc{padding:14px 18px;border-radius:14px;background:var(--surface);border:1px solid var(--border);margin-bottom:16px}
.toc-title{font-size:.78rem;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);margin:0 0 8px}
.toc ol{margin:0;padding-left:20px;display:flex;flex-direction:column;gap:4px}
.toc a{color:var(--text);text-decoration:none;font-size:.9rem;font-weight:550}
.toc a:hover{color:var(--accent);text-decoration:underline}
.book-chapter{padding:22px 24px;border-radius:14px;background:var(--surface);border:1px solid var(--border);box-shadow:var(--shadow);margin-bottom:16px;scroll-margin-top:16px}
.book-chapter .msg-text{font-size:1rem;line-height:1.68}
.book-chapter .msg-text h1{font-size:1.45rem;margin-top:0}
.book-chapter .msg-text h2{font-size:1.22rem}
.book-chapter-bar{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:.75rem;color:var(--muted);margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid var(--border)}
.book-chapter .att-img{max-height:460px}
.slide-stage{padding:28px 30px;min-height:360px;border-radius:16px;background:var(--surface);border:1px solid var(--border);box-shadow:var(--shadow);display:flex;flex-direction:column;justify-content:center}
.slide-stage .msg-text{font-size:1.12rem;line-height:1.65}
.slide-stage .msg-text h1{font-size:1.85rem;margin-top:0}
.slide-stage .msg-text h2{font-size:1.45rem}
.slide-stage .att-img{max-height:420px;margin:0 auto}
.slide-nav{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:14px}
.slide-counter{font-size:.82rem;font-weight:650;color:var(--muted)}
.view-seg{display:inline-flex;border:1px solid var(--border);border-radius:999px;background:var(--surface);padding:2px;gap:2px}
.view-seg button{height:26px;padding:0 10px;border-radius:999px;font-size:.76rem;font-weight:600;color:var(--muted)}
.view-seg button.active{background:var(--accent);color:#fff}
.sum-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:14px;padding:10px 14px;border-radius:12px;background:var(--surface);border:1px solid var(--border);font-size:.82rem;color:var(--muted)}
.sum-tag{display:inline-block;font-size:.7rem;font-weight:700;padding:2px 8px;border-radius:999px;background:rgba(16,185,129,.12);color:var(--accent);margin-bottom:6px}
.sum-full{margin-top:10px;padding-top:8px;border-top:1px dashed var(--border)}
.sum-full summary{cursor:pointer;font-size:.8rem;font-weight:600;color:var(--accent);user-select:none}
.sum-full[open] summary{margin-bottom:8px}
.sum-note{font-size:.84rem;color:var(--muted);font-style:italic}
@media print{.toc{page-break-after:always}.book-chapter{box-shadow:none;break-inside:avoid}.slide-nav,.view-seg,.sum-bar{display:none!important}}
.bubble{max-width:min(82%,560px);padding:10px 14px 8px;border-radius:16px 16px 4px 16px;background:var(--bubble);box-shadow:var(--shadow);overflow-wrap:anywhere}
.msg-text{white-space:pre-wrap;font-size:.95rem}.msg-text h1,.msg-text h2,.msg-text h3{margin:8px 0 4px;line-height:1.25}.msg-text h1{font-size:1.25rem}.msg-text h2{font-size:1.1rem}.msg-text h3{font-size:1rem}.msg-text ul,.msg-text ol{margin:4px 0 6px;padding-left:20px}.msg-text li{margin:2px 0}.msg-text code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.86em;padding:1px 4px;border-radius:4px;background:rgba(128,128,128,.15)}.msg-text math[display="block"]{margin:8px 0;font-size:1.08em;overflow-x:auto}.msg-text pre{margin:6px 0;padding:8px 10px;border-radius:8px;background:rgba(128,128,128,.14);overflow-x:auto;font-size:.84rem}.msg-text pre code{padding:0;background:none}.msg-text blockquote{margin:6px 0;padding:4px 10px;border-left:3px solid #10b981;opacity:.9}.msg-text hr{border:0;border-top:1px solid var(--border);margin:8px 0}.msg-text table{border-collapse:collapse;margin:6px 0;font-size:.86rem;display:block;overflow-x:auto}.msg-text th,.msg-text td{border:1px solid var(--border);padding:4px 8px;text-align:left}.msg-text li.md-task{list-style:none;margin-left:-16px}.msg-text .md-mermaid{margin:8px 0;overflow-x:auto;text-align:center}.msg-text .md-mermaid svg{max-width:100%;height:auto}.msg-text .md-img{display:block;max-width:100%;max-height:460px;border-radius:10px;margin:8px 0;object-fit:contain}.msg-text .md-quiz{margin:10px 0;padding:12px 14px;border-radius:12px;border:1px solid var(--border);background:rgba(128,128,128,.07)}.msg-text .md-quiz-q{font-weight:650;margin-bottom:8px}.msg-text .md-quiz-badge{display:inline-block;font-size:.7rem;font-weight:700;padding:1px 7px;border-radius:999px;background:var(--accent);color:#fff;vertical-align:middle}.msg-text .md-quiz-opts{display:flex;flex-direction:column;gap:6px}.msg-text .md-quiz-opt{text-align:left;padding:8px 11px;border-radius:8px;border:1px solid var(--border);background:var(--surface);color:var(--text);font:inherit;font-size:.9rem;cursor:pointer}.msg-text .md-quiz-opt:hover{border-color:var(--accent)}.msg-text .md-quiz-opt.is-correct{border-color:#10b981;background:rgba(16,185,129,.16)}.msg-text .md-quiz-opt.is-wrong{border-color:#ef4444;background:rgba(239,68,68,.14)}.msg-text .md-quiz-fb{font-size:.82rem;font-weight:600;margin-top:6px}.msg-text .md-quiz-fb.is-correct{color:#10b981}.msg-text .md-quiz-fb.is-wrong{color:#ef4444}.msg-text .md-wikilink{color:var(--accent);font-weight:600;text-decoration:underline dotted}.msg-text .md-tag{display:inline-block;padding:0 6px;border-radius:999px;border:1px solid var(--border);background:rgba(16,185,129,.12);color:var(--accent);font:inherit;font-size:.84em;font-weight:600;cursor:pointer}.msg-meta{text-align:right;font-size:.72rem;color:var(--meta);margin-top:4px}
.att-list{display:flex;flex-direction:column;gap:8px;margin-bottom:6px}
.att-img{display:block;max-width:100%;max-height:300px;border-radius:10px;object-fit:cover;cursor:zoom-in}
.att-file{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border-radius:10px;background:rgba(15,23,42,.07);text-decoration:none;color:inherit;font-size:.86rem;font-weight:600}
audio{width:100%;min-width:220px;height:36px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}
.grid img{width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:12px;border:1px solid var(--border);cursor:zoom-in}
.card-list{display:flex;flex-direction:column;gap:10px}
.card{padding:14px;border-radius:14px;background:var(--surface);border:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;gap:12px;text-decoration:none;color:inherit;box-shadow:var(--shadow)}
.card.col{flex-direction:column;align-items:stretch}
.card-title{font-weight:650;font-size:.95rem}.card-sub{font-size:.8rem;color:var(--muted);margin-top:2px}
.empty{text-align:center;padding:44px 16px;color:var(--muted);font-size:.92rem}
.lock{max-width:380px;margin:14vh auto;padding:28px 24px;border-radius:18px;background:var(--surface);border:1px solid var(--border);box-shadow:var(--shadow);text-align:center}
.lock h1{margin:0 0 6px;font-size:1.2rem}.lock p{margin:0 0 18px;font-size:.88rem;color:var(--muted)}
.lock input{width:100%;height:42px;padding:0 12px;border-radius:10px;border:1px solid var(--border);background:var(--bg);color:var(--text);font:inherit;margin-bottom:10px}
.lock button{width:100%;height:40px;border-radius:10px;background:var(--accent);color:#fff;font-weight:600}
.err{color:#dc2626;font-size:.82rem;margin:0 0 10px}
.lb{position:fixed;inset:0;background:rgba(9,13,18,.92);display:flex;align-items:center;justify-content:center;padding:24px;z-index:50}
.lb img{max-width:100%;max-height:100%;border-radius:10px}[hidden]{display:none!important}
.vbar{padding:12px 14px;border-radius:14px;margin-bottom:14px;border:1px solid var(--border);background:var(--surface);font-size:.84rem;display:flex;flex-direction:column;gap:4px}
.vbar.ok{border-color:rgba(16,185,129,.45);background:rgba(16,185,129,.09);color:#047857}
.vbar.bad{border-color:rgba(220,38,38,.45);background:rgba(220,38,38,.09);color:#dc2626}
@media(prefers-color-scheme:dark){.vbar.ok{color:#34d399}.vbar.bad{color:#f87171}}
.vbar code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.76rem}
.msg-row.other{justify-content:flex-start}
.msg-row.other .bubble{background:var(--surface);border:1px solid var(--border);border-radius:16px 16px 16px 4px}
.author-line{font-size:.74rem;font-weight:650;margin-bottom:4px;opacity:.85;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.cosign-box{padding:8px 12px;border-radius:12px;border:1px dashed var(--accent);background:rgba(16,185,129,.08);font-size:.84rem;text-align:center;margin:10px auto;max-width:520px}
.challenge-box{padding:10px 14px;border-radius:12px;border:1.5px dashed #f59e0b;background:rgba(245,158,11,.1);font-size:.84rem;text-align:center;margin:10px auto;max-width:540px}
.challenge-box strong{display:block;color:#b45309;font-size:.9rem;margin-bottom:2px}
@media(prefers-color-scheme:dark){.challenge-box strong{color:#fbbf24}}
.ledger-bar{display:flex;flex-wrap:wrap;gap:10px;padding:12px 14px;border-radius:14px;background:var(--surface);border:1px solid var(--border);margin-bottom:12px;font-size:.84rem}
.ledger-stat{display:flex;gap:12px;flex-wrap:wrap;align-items:center}.ledger-in{color:#059669;font-weight:700}.ledger-out{color:#dc2626;font-weight:700}.ledger-bal{font-weight:700}
.p-strip{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
.p-chip{padding:4px 10px;border-radius:999px;background:var(--surface);border:1px solid var(--border);font-size:.75rem;color:var(--muted)}
.p-chip strong{color:var(--text)}.p-chip code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.72rem}
.search-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:14px}
.search-bar input{flex:1;min-width:180px;height:36px;padding:0 12px;border-radius:10px;border:1px solid var(--border);background:var(--surface);color:var(--text);font:inherit;font-size:.86rem}
.f-pill{height:30px;padding:0 10px;border-radius:999px;border:1px solid var(--border);background:var(--surface);font-size:.78rem;font-weight:600;color:var(--muted)}
.f-pill.active{border-color:var(--accent);color:var(--accent);background:rgba(16,185,129,.1)}
.entry-badge{display:inline-flex;align-items:center;gap:6px;padding:2px 8px;border-radius:999px;font-size:.74rem;font-weight:700;margin-bottom:5px}
.entry-badge.in{background:rgba(16,185,129,.18);color:#047857}.entry-badge.out{background:rgba(220,38,38,.14);color:#b91c1c}
.entry-badge.dec{background:rgba(99,102,241,.16);color:#4f46e5}
.bubble.decision{border:1.5px solid #6366f1}
@media(prefers-color-scheme:dark){.entry-badge.in{color:#34d399}.entry-badge.out{color:#f87171}.entry-badge.dec{color:#a5b4fc}}
.md-embed-card{margin:10px 0;border-radius:12px;border:1px solid var(--border);background:var(--bg);overflow:hidden}
.md-embed-card.is-expanded{position:fixed;inset:0;z-index:9999;margin:0;border-radius:0;display:flex;flex-direction:column;background:var(--surface)}
.md-embed-card.is-expanded .md-embed-body,.md-embed-card.is-expanded .md-embed-frame{flex:1;height:100%!important}
.md-embed-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;border-bottom:1px solid var(--border);background:var(--surface);flex-wrap:wrap}
.md-embed-meta{min-width:0;flex:1}.md-embed-title{font-size:.86rem;font-weight:700;color:var(--text)}.md-embed-host{font-size:.72rem;color:var(--muted)}
.md-embed-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.md-embed-btn{display:inline-flex;align-items:center;height:26px;padding:0 9px;border-radius:7px;border:1px solid var(--border);background:var(--surface);color:var(--text);font-size:.74rem;font-weight:600;text-decoration:none;cursor:pointer}
.md-embed-btn.is-primary{background:var(--accent);border-color:var(--accent);color:#fff}
.md-embed-frame{display:block;width:100%;border:0;background:#fff}
.md-embed-source{padding:8px 12px;border-bottom:1px solid var(--border);background:var(--bg);overflow:auto;max-height:240px}
.md-embed-source pre{margin:0;font-size:.76rem}
.md-code-cell{margin:10px 0;border-radius:10px;border:1px solid var(--border);background:var(--bg);overflow:hidden}
.md-code-cell-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 10px;border-bottom:1px solid var(--border);background:var(--surface)}
.md-code-lang{font-size:.68rem;font-weight:700;letter-spacing:.05em;color:var(--muted)}
.md-code-actions{display:flex;align-items:center;gap:5px}
.md-code-btn{display:inline-flex;align-items:center;height:24px;padding:0 8px;border-radius:6px;border:1px solid var(--border);background:transparent;color:var(--text);font-size:.72rem;font-weight:600;cursor:pointer}
.md-code-btn.is-primary{background:var(--accent);border-color:var(--accent);color:#fff}
.md-code-cell>pre{margin:0;border:0;border-radius:0;background:transparent;padding:10px 12px}
.md-code-output{border-top:1px solid var(--border);padding:8px 12px;background:var(--surface);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.78rem;line-height:1.45;display:flex;flex-direction:column;gap:3px}
.md-code-out-line{white-space:pre-wrap;word-break:break-word;color:var(--text)}.md-code-out-line.is-warn{color:#d97706}
.md-code-out-line.is-err,.md-code-out-err{white-space:pre-wrap;word-break:break-word;color:#dc2626}
.md-code-out-result{white-space:pre-wrap;word-break:break-word;color:var(--accent);font-weight:600}.md-code-out-meta{font-size:.68rem;color:var(--muted);margin-top:2px}
.md-media-block{display:block;margin:8px 0;max-width:100%}
.md-media-video{display:block;width:100%;max-width:560px;max-height:360px;border-radius:10px;background:#000}
.md-media-audio-wrap,.md-media-file-card{display:flex;flex-direction:column;gap:6px;padding:8px 10px;border-radius:10px;background:var(--bg);border:1px solid var(--border);max-width:520px}
.md-media-audio-label{font-size:.78rem;font-weight:600;color:var(--text)}.md-media-audio{width:100%;height:36px}
.md-media-file-row{display:flex;align-items:center;gap:8px;min-width:0}
.md-media-badge{display:inline-flex;align-items:center;padding:2px 6px;border-radius:6px;background:rgba(16,185,129,.14);color:var(--accent);font-size:.68rem;font-weight:700;flex-shrink:0}
.md-media-file-name{flex:1;min-width:0;font-size:.82rem;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.md-media-actions{display:flex;align-items:center;gap:6px;flex-shrink:0}
.md-media-btn{display:inline-flex;align-items:center;height:26px;padding:0 9px;border-radius:7px;border:1px solid var(--border);background:var(--surface);color:var(--text);font-size:.74rem;font-weight:600;text-decoration:none;cursor:pointer}
.md-media-txt-preview{margin:0;padding:8px 10px;max-height:240px;overflow:auto;border-radius:8px;background:var(--surface);border:1px solid var(--border);font-size:.76rem;white-space:pre-wrap;word-break:break-word;color:var(--text)}
.md-link-card{display:flex;align-items:center;gap:10px;margin:6px 0;padding:9px 12px;max-width:440px;border-radius:10px;border:1px solid var(--border);background:var(--bg);color:var(--text);text-decoration:none}
.md-link-card:hover{border-color:var(--accent)}.md-link-card-icon{font-size:1.05rem;flex-shrink:0}
.md-link-card-body{display:flex;flex-direction:column;min-width:0;flex:1;gap:2px}
.md-link-card-title{font-size:.84rem;font-weight:700;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.md-link-card-sub{font-size:.72rem;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.md-link-card-open{font-size:.74rem;font-weight:600;color:var(--accent);flex-shrink:0}
@media print{.topbar,.tabs,.search-bar,.lb,.md-code-actions,.md-embed-actions{display:none!important}body{background:#fff;color:#111}.wrap{max-width:100%;padding:0}.bubble,.hero,.vbar,.ledger-bar{box-shadow:none;break-inside:avoid}}
`;

  function formatContactHtml(contactInfo) {
    const raw = String(contactInfo || '').trim();
    if (!raw) return '';
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) {
      const safe = escapeHtml(raw);
      return `<a href="mailto:${safe}">${safe}</a>`;
    }
    if (/^https?:\/\/\S+$/i.test(raw)) {
      const safe = escapeHtml(raw);
      const label = escapeHtml(raw.replace(/^https?:\/\//i, '').replace(/\/+$/, ''));
      return `<a href="${safe}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    }
    return escapeHtml(raw);
  }

  function formatSupportButtonHtml(supportUrl) {
    const raw = String(supportUrl || '').trim();
    if (!raw) return '';
    const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(normalized)) return '';
    const lower = normalized.toLowerCase();
    let label = '♥ Support Creator';
    if (lower.includes('patreon.com')) label = '♥ Support on Patreon';
    else if (lower.includes('paypal.me') || lower.includes('paypal.com')) label = '♥ Tip via PayPal';
    else if (lower.includes('buymeacoffee.com')) label = '☕ Buy Me a Coffee';
    else if (lower.includes('ko-fi.com')) label = '☕ Support on Ko-fi';
    else if (lower.includes('github.com/sponsors')) label = '♥ Sponsor on GitHub';
    return `<a class="support-btn" href="${escapeHtml(normalized)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  }

  function generateRssXml(config) {
    const baseUrl = (config.siteUrl || '').replace(/\/+$/, '');
    const title = escapeHtml(config.siteTitle || 'My Threads');
    const items = Object.values(config.published || {})
      .filter((r) => r && r.mode === 'public' && r.slug)
      .sort((a, b) => (b.publishedAt || 0) - (a.publishedAt || 0));
    const itemsXml = items
      .map((r) => {
        const link = `${baseUrl}/${encodeURIComponent(r.slug)}/`;
        const pubDate = new Date(r.publishedAt || Date.now()).toUTCString();
        const desc = escapeHtml(`${r.messageCount || 0} entries published from Threads`);
        return `    <item>\n      <title>${escapeHtml(r.title || r.slug)}</title>\n      <link>${escapeHtml(link)}</link>\n      <guid>${escapeHtml(link)}</guid>\n      <pubDate>${pubDate}</pubDate>\n      <description>${desc}</description>\n    </item>`;
      })
      .join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0">\n  <channel>\n    <title>${title}</title>\n    <link>${escapeHtml(baseUrl + '/')}</link>\n    <description>Published from Threads</description>\n    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>\n${itemsXml}\n  </channel>\n</rss>\n`;
  }

  function generateIndexHtml(config) {
    const publicThreads = Object.values(config.published || {})
      .filter((item) => item && (item.mode === 'public' || item.mode === 'subscribers'))
      .sort((a, b) => (b.publishedAt || 0) - (a.publishedAt || 0));

    const year = new Date().getFullYear();
    const cardsHtml =
      publicThreads.length === 0
        ? '<div class="empty">No public threads published yet.</div>'
        : `<div class="card-list">${publicThreads
            .map((t) => {
              const isSub = t.mode === 'subscribers';
              const initials = escapeHtml(
                (t.title || '#')
                  .trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w) => w[0] || '')
                  .join('')
                  .toUpperCase() || '#'
              );
              const dateStr = new Date(t.publishedAt || Date.now()).toLocaleDateString([], {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              });
              const cleanHref = `./${escapeHtml((t.path || '').replace(/\/index\.html$/, '/'))}`;
              const subBadge = isSub ? '<span class="sub-badge">🔒 Subscribers</span>' : '';
              const previewText = isSub
                ? 'Members-only encrypted thread — enter subscriber passcode to read'
                : t.preview || `${t.messageCount || 0} messages`;
              return `<a class="card" href="${cleanHref}">
  <div style="display:flex;align-items:center;gap:12px;min-width:0">
    <div class="avatar" style="background:${escapeHtml(t.color || '#10b981')}">${initials}</div>
    <div style="min-width:0">
      <div class="card-title">${escapeHtml(t.title)}${subBadge}</div>
      <div class="card-sub">${escapeHtml(previewText)}</div>
    </div>
  </div>
  <div class="card-sub" style="flex-shrink:0">${escapeHtml(dateStr)}</div>
</a>`;
            })
            .join('\n')}</div>`;

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(config.siteTitle || 'My Threads')}</title>
<link rel="alternate" type="application/rss+xml" title="${escapeHtml(config.siteTitle || 'My Threads')} RSS" href="./feed.xml" />
<style>${SHARED_VIEWER_CSS}</style>
</head>
<body>
<div class="wrap">
  <header class="site-header">
    <h1>${escapeHtml(config.siteTitle || 'My Threads')}</h1>
    <p>Published from Threads · ${publicThreads.length} ${publicThreads.length === 1 ? 'thread' : 'threads'}</p>
    ${config.contactInfo ? `<p class="site-contact">Feedback / Contact: ${formatContactHtml(config.contactInfo)}</p>` : ''}
    ${config.supportUrl ? `<div>${formatSupportButtonHtml(config.supportUrl)}</div>` : ''}
  </header>
  ${cardsHtml}
  <footer class="site-contact-footer">
    <details style="max-width:520px;text-align:left;font-size:.8rem;background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:8px 12px">
      <summary style="cursor:pointer;font-weight:650;color:var(--accent)">Subscribe to updates (RSS)</summary>
      <p style="margin:8px 0 6px">Follow new posts without an account or algorithm using this feed link: <a href="./feed.xml" target="_blank" rel="noopener noreferrer">feed.xml</a></p>
      <ul style="margin:0;padding-left:18px;line-height:1.5">
        <li><strong>In an RSS app:</strong> Copy the <code>feed.xml</code> link and paste it into Feedly, NetNewsWire, Feeder, or Thunderbird.</li>
        <li><strong>By email:</strong> Paste the <code>feed.xml</code> link into a free RSS-to-email service like Follow.it or Blogtrottr.</li>
      </ul>
    </details>
    <span>© ${year} ${escapeHtml(config.siteTitle || 'My Threads')} · Free threads: <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a> · Subscriber threads: All rights reserved${
      config.owner && config.repo
        ? ` · <a href="https://github.com/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}" target="_blank" rel="noopener noreferrer">Source code</a>`
        : ''
    }</span>
  </footer>
</div>
</body>
</html>`;
  }

  let _nodeLangAssetsPromise = null;
  async function loadNodeLangStandaloneAssets() {
    if (_nodeLangAssetsPromise) return _nodeLangAssetsPromise;
    _nodeLangAssetsPromise = (async () => {
      let rendererJs = '';
      let stylesCss = '';
      try {
        if (typeof fetch === 'function') {
          const [rRes, cRes] = await Promise.all([
            fetch('./node-lang/renderer.js', { cache: 'force-cache' }).catch(() => null),
            fetch('./node-lang/styles.css', { cache: 'force-cache' }).catch(() => null),
          ]);
          if (rRes && rRes.ok) rendererJs = await rRes.text();
          if (cRes && cRes.ok) stylesCss = await cRes.text();
        }
      } catch {
        // Offline / non-HTTP fallback
      }
      return { rendererJs, stylesCss };
    })();
    return _nodeLangAssetsPromise;
  }

  async function generateThreadHtml(bundle, options = {}) {
    const { rendererJs, stylesCss } = options.nodeLangAssets || (await loadNodeLangStandaloneAssets());
    const safeStyles = String(stylesCss || '').replace(/<\/style>/gi, '<\\/style>');
    const safeRenderer = String(rendererJs || '').replace(/<\/script>/gi, '<\\/script>');
    const isEncrypted = Boolean(options.passphrase);
    const isSubscribers = Boolean(options.isSubscribers);
    const showBackLink = Boolean(options.showBackLink);
    const siteTitle = options.siteTitle || 'My Threads';
    const repoUrl = options.repoUrl || '';
    const wikiMap = options.wikiMap || {};
    const year = new Date().getFullYear();
    const contactHtml = (!isEncrypted || isSubscribers) && options.contactInfo ? formatContactHtml(options.contactInfo) : '';
    const supportBtnHtml = (!isEncrypted || isSubscribers) && options.supportUrl ? formatSupportButtonHtml(options.supportUrl) : '';
    let embeddedData;

    if (isEncrypted) {
      const { key, config } = await window.ThreadsCrypto.createVaultConfig(options.passphrase);
      const encryptedPayload = await window.ThreadsCrypto.encryptJSON(key, bundle);
      embeddedData = {
        encrypted: true,
        isSubscribers,
        salt: config.salt,
        verifier: config.verifier,
        payload: encryptedPayload,
      };
    } else {
      embeddedData = {
        encrypted: false,
        bundle,
      };
    }

    const pageTitle = isEncrypted && !isSubscribers ? 'Private Shared Thread' : bundle.title;

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="robots" content="${isEncrypted ? 'noindex,nofollow' : 'index,follow'}" />
<title>${escapeHtml(pageTitle)}</title>
${safeStyles ? `<style>${safeStyles}</style>\n` : ''}<style>${SHARED_VIEWER_CSS}</style>
</head>
<body>
<div id="lock-view" class="lock" ${isEncrypted ? '' : 'hidden'}>
  ${isSubscribers && showBackLink ? '<div style="margin-bottom:10px"><a class="back" href="../">← All Threads</a></div>' : ''}
  <h1>${isSubscribers ? `🔒 ${escapeHtml(bundle.title)}` : 'Private Thread'}</h1>
  <p>${
    isSubscribers
      ? 'This thread is encrypted for subscribers (AES-256-GCM). Enter the member passcode below to unlock.'
      : 'This thread is encrypted end-to-end with AES-256-GCM. Enter the passphrase shared with you to read it.'
  }</p>
  <form id="unlock-form">
    <input id="pass-input" type="password" placeholder="${isSubscribers ? 'Subscriber passcode' : 'Passphrase'}" required autocomplete="off" />
    <p id="err" class="err" hidden></p>
    <button type="submit">${isSubscribers ? 'Unlock Subscriber Thread' : 'Unlock Thread'}</button>
  </form>
  ${isSubscribers && supportBtnHtml ? `<div style="margin-top:16px;text-align:center"><p style="margin:0 0 4px;font-size:.82rem">Not a subscriber yet? Support the creator to get the passcode:</p>${supportBtnHtml}</div>` : ''}
  ${isSubscribers ? `<p class="copyright-note">© ${year} ${escapeHtml(siteTitle)} · Members-only — please do not redistribute.</p>` : ''}
</div>
<div id="reader" class="wrap" ${isEncrypted ? 'hidden' : ''}></div>
${
  !isEncrypted || isSubscribers
    ? `<div class="wrap" style="padding-top:0"><footer class="site-contact-footer">${supportBtnHtml}${
        contactHtml ? `<span>Enjoyed this thread? Send feedback: ${contactHtml}</span>` : ''
      }<span class="copyright-note" style="margin-top:0">${
        isSubscribers
          ? `© ${year} ${escapeHtml(siteTitle)} · All rights reserved · Members-only — do not redistribute`
          : `© ${year} ${escapeHtml(siteTitle)} · Licensed under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a> (free to share with attribution)`
      }${
        repoUrl
          ? ` · <a href="${escapeHtml(repoUrl)}" target="_blank" rel="noopener noreferrer">Source code</a>`
          : ''
      } · <a href="https://max-dtu.github.io/threads/" target="_blank" rel="noopener noreferrer">Made with Threads</a></span></footer></div>`
    : ''
}
<div id="lb" class="lb" hidden><img id="lb-img" alt="" /></div>
<script>
const DATA = ${safeEmbedJson(embeddedData)};
const SHOW_BACK = ${showBackLink ? 'true' : 'false'};
const WIKI_MAP = ${safeEmbedJson(wikiMap)};
${(() => {
  const safeFn = (fn) => (fn ? fn.toString().replace(/<\/script>/gi, '<\\/script>') : '');
  const D = (typeof window !== 'undefined' && window.ThreadsDomain) || {};
  const parts = [];
  if (D.normalizeEmbedUrl) parts.push(safeFn(D.normalizeEmbedUrl));
  if (D.parseEmbedBlock) parts.push(safeFn(D.parseEmbedBlock));
  if (D.classifyBareLink) parts.push(safeFn(D.classifyBareLink));
  if (D.parseMiniAppBlock) parts.push(safeFn(D.parseMiniAppBlock));
  if (D.buildCodeCellSrcdoc) parts.push(safeFn(D.buildCodeCellSrcdoc));
  if (D.classifyMediaByNameOrMime) parts.push(safeFn(D.classifyMediaByNameOrMime));
  const exportsList = [
    D.normalizeEmbedUrl && 'normalizeEmbedUrl',
    D.parseEmbedBlock && 'parseEmbedBlock',
    D.classifyBareLink && 'classifyBareLink',
    D.parseMiniAppBlock && 'parseMiniAppBlock',
    D.buildCodeCellSrcdoc && 'buildCodeCellSrcdoc',
    D.classifyMediaByNameOrMime && 'classifyMediaByNameOrMime',
  ].filter(Boolean);
  if (exportsList.length > 0) {
    parts.push(`window.ThreadsDomain={${exportsList.join(',')}};`);
  }
  return parts.join('\n');
})()}
${safeRenderer ? `${safeRenderer}\n` : ''}${window.ThreadsUI && window.ThreadsUI.renderMarkdown ? window.ThreadsUI.renderMarkdown.toString().replace(/<\/script>/gi, '<\\/script>') : 'function renderMarkdown(c,t){c.textContent=t;}'}
${window.ThreadsUI && window.ThreadsUI.exportLedgerCsv ? window.ThreadsUI.exportLedgerCsv.toString().replace(/<\/script>/gi, '<\\/script>') : 'function exportLedgerCsv(){}'}
function b64ToBytes(b){const s=atob(b),u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return u;}
async function decryptPayload(pass){
  const km=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),{name:'PBKDF2'},false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:b64ToBytes(DATA.salt),iterations:200000,hash:'SHA-256'},km,{name:'AES-GCM',length:256},false,['decrypt']);
  const dec=async(p)=>{const buf=await crypto.subtle.decrypt({name:'AES-GCM',iv:b64ToBytes(p.iv)},key,b64ToBytes(p.data));return JSON.parse(new TextDecoder().decode(buf));};
  const v=await dec(DATA.verifier);
  if(!v||v.check!=='threads-local-vault-v1') throw new Error('bad');
  return dec(DATA.payload);
}
function fmtBytes(n){if(!n||n<1024)return(n||0)+' B';if(n<1048576)return(n/1024).toFixed(1)+' KB';return(n/1048576).toFixed(1)+' MB';}
function fmtTime(t){return new Date(t).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});}
function fmtDate(t){return new Date(t).toLocaleDateString([],{weekday:'short',month:'short',day:'numeric',year:'numeric'});}
function dataUri(media,id){const m=media&&media[id];return m?'data:'+m.mime+';base64,'+m.base64:'';}
function openLb(src){const lb=document.getElementById('lb');document.getElementById('lb-img').src=src;lb.hidden=false;}
document.getElementById('lb').addEventListener('click',()=>{document.getElementById('lb').hidden=true;});
async function sha256Hex(str){const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(str));return Array.from(new Uint8Array(d),x=>x.toString(16).padStart(2,'0')).join('');}
async function verifyChainClient(b){
  const g=await sha256Hex(JSON.stringify({type:'threads-genesis-v1',id:b.id,title:b.title,createdAt:b.createdAt}));
  if(g!==b.genesisHash)return{ok:false,reason:'Genesis hash mismatch'};
  let prev=g;const authors=new Map();
  for(let i=0;i<(b.messages||[]).length;i++){
    const m=b.messages[i];
    if(m.index!==i+1||m.prevHash!==prev||!m.author||!m.author.publicJwk||!m.signature)return{ok:false,reason:'Broken chain at node #'+(i+1)};
    const fpHash=await sha256Hex(JSON.stringify({crv:m.author.publicJwk.crv,kty:m.author.publicJwk.kty,x:m.author.publicJwk.x,y:m.author.publicJwk.y}));
    const fp=fpHash.slice(0,4)+'-'+fpHash.slice(4,8)+'-'+fpHash.slice(8,12);
    if(fp!==m.author.fingerprint)return{ok:false,reason:'Author fingerprint mismatch at node #'+(i+1)};
    const atts=(m.attachments||[]).map(a=>({id:a.id,name:a.name||'',mime:a.mime||'',size:Number(a.size)||0,kind:a.kind||'file',sha256:a.sha256||''}));
    const payload={type:'threads-node-v1',index:m.index,prevHash:m.prevHash,createdAt:m.createdAt,authorFingerprint:m.author.fingerprint,kind:m.kind||'message',text:m.text||'',attachments:atts};
    if(m.ledger){payload.ledger={direction:m.ledger.direction==='out'?'out':'in',amount:Number(m.ledger.amount)||0,currency:String(m.ledger.currency||'USD').toUpperCase(),ref:String(m.ledger.ref||'').trim()};}
    if(m.revises){payload.revises=String(m.revises);}
    const nh=await sha256Hex(JSON.stringify(payload));
    if(nh!==m.nodeHash)return{ok:false,reason:'Content tampered at node #'+(i+1)};
    const key=await crypto.subtle.importKey('jwk',m.author.publicJwk,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
    const sigOk=await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,b64ToBytes(m.signature),new TextEncoder().encode(m.nodeHash));
    if(!sigOk)return{ok:false,reason:'Invalid signature at node #'+(i+1)};
    const ex=authors.get(fp);
    if(ex){ex.count+=1;ex.name=m.author.name;if(m.author.role)ex.role=m.author.role;}
    else{authors.set(fp,{name:m.author.name,role:m.author.role||'',fp,count:1});}
    prev=m.nodeHash;
  }
  return{ok:true,nodes:(b.messages||[]).length,authors:Array.from(authors.values()),tip:prev};
}

function renderBundle(b){
  window.__threadsResolveMedia=(id)=>dataUri(b.media,id);
  window.__threadsResolveMediaBlob=(id)=>{const m=b.media&&b.media[id];if(!m)return null;return new Blob([b64ToBytes(m.base64)],{type:m.mime||'application/octet-stream'});};
  document.title=b.title;
  const root=document.getElementById('reader');root.hidden=false;root.innerHTML='';
  let viewMode='book',slideIdx=0,sumMode='author',slideMode='author';
  const aiSumCache=new Map();
  const bar=document.createElement('div');bar.className='topbar';
  bar.innerHTML=(SHOW_BACK?'<a class="back" href="../">← All Threads</a>':'<span></span>')+'<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><div class="view-seg" role="group" aria-label="View mode"><button type="button" data-view="book" class="active">Book</button><button type="button" data-view="timeline">Timeline</button><button type="button" data-view="slides">Slides</button><button type="button" data-view="summary">Summary</button></div><button type="button" class="f-pill" onclick="window.print()">Print / PDF</button><span class="badge">Published</span></div>';
  root.appendChild(bar);
  const viewBtns=Array.from(bar.querySelectorAll('.view-seg button'));
  viewBtns.forEach(btn=>{btn.onclick=()=>{viewMode=btn.dataset.view;slideIdx=0;viewBtns.forEach(x=>x.classList.toggle('active',x===btn));drawPanel();};});
  function extractLabeledBlock(text,label){
    const re=new RegExp('^>?\\\\s*'+label+'\\\\s*:\\\\s*(.*)$','i');
    const lines=String(text||'').replace(/\\r\\n?/g,'\\n').split('\\n');
    const out=[];let active=false;
    for(const l of lines){
      const m=!active&&l.match(re);
      if(m){active=true;if(m[1].trim())out.push(m[1].trim());continue;}
      if(active){
        if(!l.trim()||/^#{1,6}\\s+/.test(l))break;
        out.push(l.replace(/^>\\s?/,''));
      }
    }
    return out.join('\\n').trim();
  }
  function stripSlideBlock(text){
    const lines=String(text||'').replace(/\\r\\n?/g,'\\n').split('\\n');
    const out=[];let skip=false;
    for(const l of lines){
      if(!skip&&/^>?\s*slide\s*:/i.test(l)){skip=true;continue;}
      if(skip){
        if(!l.trim()){skip=false;continue;}
        if(/^#{1,6}\\s+/.test(l)){skip=false;out.push(l);}
        continue;
      }
      out.push(l);
    }
    return out.join('\\n').replace(/\\n{3,}/g,'\\n\\n').trim();
  }
  function extractAuthorSummary(text){return extractLabeledBlock(text,'summary');}
  function extractAuthorSlides(text){
    const lines=String(text||'').replace(/\\r\\n?/g,'\\n').split('\\n');
    const blocks=[];let cur=null;
    for(const l of lines){
      const m=l.match(/^>?\\s*slide\\s*:\\s*(.*)$/i);
      if(m){
        if(cur&&cur.length)blocks.push(cur.join('\\n').trim());
        cur=[];
        if(m[1].trim())cur.push(m[1].trim());
        continue;
      }
      if(cur!==null){
        if(!l.trim()){
          if(cur.length)blocks.push(cur.join('\\n').trim());
          cur=null;continue;
        }
        cur.push(l.replace(/^>\\s?/,''));
      }
    }
    if(cur&&cur.length)blocks.push(cur.join('\\n').trim());
    return blocks
      .flatMap(bl=>bl.split(/^\\s*---+\\s*$/m))
      .map(s=>s.trim())
      .filter(Boolean);
  }
  function splitChapterSections(text){
    const lines=stripSlideBlock(text).split('\\n');
    const secs=[];let cur=[];let inCode=false;
    for(const l of lines){
      const t=l.trim();
      if(t.startsWith('\`\`\`')){inCode=!inCode;cur.push(l);continue;}
      if(!inCode&&/^(?:---+|\*\*\*+|___+)$/.test(t)){
        if(cur.join('\\n').trim())secs.push(cur.join('\\n').trim());
        cur=[];continue;
      }
      if(!inCode&&/^#{1,3}\\s+/.test(t)&&cur.join('\\n').trim()){
        secs.push(cur.join('\\n').trim());
        cur=[l];continue;
      }
      cur.push(l);
    }
    if(cur.join('\\n').trim())secs.push(cur.join('\\n').trim());
    return secs.length?secs:[stripSlideBlock(text)].filter(Boolean);
  }
  function extractLocalSummary(text){
    const norm=stripSlideBlock(text);
    const lines=norm.split('\\n');
    const kept=[];let inEq=false,inCode=false,inMermaid=false;
    for(const l of lines){
      const t=l.trim();
      if(t.startsWith('\`\`\`')){
        if(!inCode&&/^\`\`\`mermaid\\b/i.test(t)){inCode=true;inMermaid=true;kept.push(l);continue;}
        if(inMermaid){kept.push(l);inMermaid=false;inCode=false;continue;}
        inCode=!inCode;continue;
      }
      if(inMermaid){kept.push(l);continue;}
      if(inCode)continue;
      if(/^\\s*(?:\\$\\$|\\\\?\\[)/.test(t)){kept.push(l);if(!/(?:\\$\\$|\\\\?\\])\\s*$/.test(t))inEq=true;continue;}
      if(inEq){kept.push(l);if(/(?:\\$\\$|\\\\?\\])\\s*$/.test(t))inEq=false;continue;}
      if(/^#{1,6}\\s+/.test(t)||/\\*\\*[^*]+\\*\\*/.test(t)||/\\\\\\(.+?\\\\\\)|\\$(?!\\s)[^$\\n]+?(?<!\\s)\\$/.test(t)){
        kept.push(l);
      }
    }
    if(kept.length>=2)return kept.slice(0,24).join('\\n');
    const plain=lines.filter(l=>l.trim()&&!/^>?\\s*summary\\s*:/i.test(l.trim())).slice(0,3).join('\\n');
    return plain.length>260?plain.slice(0,260).trim()+'…':plain;
  }
  function extractSlideKeyPoints(text){
    const norm=stripSlideBlock(text);
    const lines=norm.split('\\n');
    const kept=[];let inEq=false,inCode=false,inMermaid=false,bullets=0;
    for(const l of lines){
      const t=l.trim();
      if(t.startsWith('\`\`\`')){
        if(!inCode&&/^\`\`\`mermaid\\b/i.test(t)){inCode=true;inMermaid=true;kept.push(l);continue;}
        if(inMermaid){kept.push(l);inMermaid=false;inCode=false;continue;}
        inCode=!inCode;continue;
      }
      if(inMermaid){kept.push(l);continue;}
      if(inCode)continue;
      if(/^\\s*(?:\\$\\$|\\\\?\\[)/.test(t)){kept.push(l);if(!/(?:\\$\\$|\\\\?\\])\\s*$/.test(t))inEq=true;continue;}
      if(inEq){kept.push(l);if(/(?:\\$\\$|\\\\?\\])\\s*$/.test(t))inEq=false;continue;}
      if(/^#{1,3}\\s+/.test(t)){kept.push(l);continue;}
      if((/^[-*]\\s+/.test(t)||/^\\d+\\.\\s+/.test(t))&&bullets<6){kept.push(l);bullets++;continue;}
      if(/\\*\\*[^*]+\\*\\*/.test(t)||/\\\\\\(.+?\\\\\\)|\\$(?!\\s)[^$\\n]+?(?<!\\s)\\$/.test(t)){kept.push(l);}
    }
    if(kept.length>=2)return kept.slice(0,24).join('\\n');
    return extractLocalSummary(norm);
  }
  async function runOnDeviceAiSummary(key,text,target,opts){
    const isSlide=Boolean(opts&&opts.forSlide);
    if(aiSumCache.has(key)){target.innerHTML='';renderMarkdown(target,aiSumCache.get(key));return;}
    const api=window.Summarizer||(window.ai&&window.ai.summarizer);
    if(!api||typeof api.create!=='function'){
      target.innerHTML='';
      const n=document.createElement('div');n.className='sum-note';
      n.textContent='On-device AI is not available in this browser yet (requires Chrome/Edge with Built-in AI). Switch to Author or Key Points above.';
      target.appendChild(n);
      return;
    }
    target.innerHTML='';
    const ld=document.createElement('div');ld.className='sum-note';
    ld.textContent=isSlide?'Generating teaching slide locally on your device…':'Summarizing locally on your device…';
    target.appendChild(ld);
    try{
      const avail=typeof api.availability==='function'?await api.availability():'available';
      if(avail==='unavailable')throw new Error('unavailable');
      const cfg={type:'key-points',format:'markdown',length:'short'};
      if(isSlide)cfg.sharedContext='Create a concise teaching slide with clear bullet points for a teacher explaining this concept to students.';
      const s=await api.create(cfg);
      const res=await s.summarize(stripSlideBlock(text));
      if(s.destroy)s.destroy();
      const out=String(res||'').trim()||(isSlide?extractSlideKeyPoints(text):extractLocalSummary(text));
      aiSumCache.set(key,out);
      target.innerHTML='';renderMarkdown(target,out);
    }catch{
      target.innerHTML='';
      const n=document.createElement('div');n.className='sum-note';
      n.textContent='On-device AI model is unavailable in this browser. Showing local Key Points instead:';
      target.appendChild(n);
      renderMarkdown(target,isSlide?extractSlideKeyPoints(text):extractLocalSummary(text));
    }
  }
  document.addEventListener('keydown',e=>{
    if(active!=='messages'||viewMode!=='slides'||(e.target&&/INPUT|TEXTAREA/.test(e.target.tagName)))return;
    if(e.key==='ArrowRight'||e.key===' '){e.preventDefault();slideIdx++;drawPanel();}
    else if(e.key==='ArrowLeft'){e.preventDefault();slideIdx=Math.max(0,slideIdx-1);drawPanel();}
  });
  const hero=document.createElement('div');hero.className='hero';
  const av=document.createElement('div');av.className='avatar';av.style.background=b.color||'#10b981';
  av.textContent=(b.title||'#').trim().split(/\\s+/).slice(0,2).map(w=>w[0]||'').join('').toUpperCase()||'#';
  const info=document.createElement('div');
  const h1=document.createElement('h1');h1.textContent=b.title;
  const sub=document.createElement('p');sub.textContent=(b.messages||[]).length+' messages · Published '+fmtDate(b.publishedAt||Date.now());
  info.append(h1,sub);hero.append(av,info);root.appendChild(hero);

  const pStrip=document.createElement('div');pStrip.className='p-strip';pStrip.hidden=true;
  if(b.verifiable){
    const vb=document.createElement('div');vb.className='vbar';vb.textContent='Verifying cryptographic hash chain & signatures…';
    root.appendChild(vb);
    root.appendChild(pStrip);
    verifyChainClient(b).then(res=>{
      vb.innerHTML='';
      vb.className='vbar '+(res.ok?'ok':'bad');
      const strong=document.createElement('strong');
      strong.textContent=res.ok?('✓ Verified — Nothing has been altered ('+res.nodes+' signed '+(res.nodes===1?'entry':'entries')+', '+res.authors.length+' '+(res.authors.length===1?'person':'people')+')'):('⚠ Warning — This record was altered: '+res.reason);
      vb.appendChild(strong);
      if(res.ok){
        const det=document.createElement('details');
        det.style.marginTop='4px';
        const anchors=b.anchors||[];
        const btcCount=anchors.filter(a=>a.status==='bitcoin_anchored').length;
        det.innerHTML='<summary style="cursor:pointer;font-size:.78rem;opacity:.85">Technical proof'+(btcCount?' · Permanently timestamped':'')+'</summary><div style="margin-top:4px;font-size:.76rem">SHA-256 Proof: <code>'+res.tip+'</code>'+(btcCount?'<br>Anchored to Bitcoin (OpenTimestamps)':'')+'</div>';
        vb.appendChild(det);
        if(res.authors.length){
          pStrip.hidden=false;pStrip.innerHTML='';
          for(const au of res.authors){
            const ch=document.createElement('span');ch.className='p-chip';
            ch.title='Verification ID: '+au.fp;
            const strong=document.createElement('strong');strong.textContent=au.name||'';
            ch.appendChild(strong);
            ch.appendChild(document.createTextNode(' '+(au.role?'('+au.role+') ':'')+'· '+au.count));
            pStrip.appendChild(ch);
          }
        }
      }
    }).catch(()=>{vb.className='vbar bad';vb.textContent='Verification unavailable in this browser context.';});
  }

  // Verified Ledger Summary Bar
  const ledgerMap=new Map();
  for(const m of (b.messages||[])){
    if(m.kind==='ledger'&&m.ledger){
      const c=String(m.ledger.currency||'USD').toUpperCase();
      if(!ledgerMap.has(c))ledgerMap.set(c,{c,inAmt:0,outAmt:0});
      const r=ledgerMap.get(c);
      if(m.ledger.direction==='out')r.outAmt+=Number(m.ledger.amount)||0;else r.inAmt+=Number(m.ledger.amount)||0;
    }
  }
  if(ledgerMap.size>0){
    const lb=document.createElement('div');lb.className='ledger-bar';
    for(const r of ledgerMap.values()){
      const bal=r.inAmt-r.outAmt;
      const st=document.createElement('div');st.className='ledger-stat';
      const sIn=document.createElement('span');sIn.className='ledger-in';sIn.textContent='In: +'+r.inAmt.toFixed(2)+' '+r.c;
      const sOut=document.createElement('span');sOut.className='ledger-out';sOut.textContent='Out: -'+r.outAmt.toFixed(2)+' '+r.c;
      const sBal=document.createElement('span');sBal.className='ledger-bal';sBal.textContent='Balance: '+bal.toFixed(2)+' '+r.c;
      st.append(sIn,sOut,sBal);
      lb.appendChild(st);
    }
    const csvBtn=document.createElement('button');csvBtn.type='button';csvBtn.className='f-pill';csvBtn.style.marginLeft='auto';csvBtn.textContent='Export CSV';
    csvBtn.onclick=()=>exportLedgerCsv(b.title,b.messages||[]);
    lb.appendChild(csvBtn);
    root.appendChild(lb);
  }

  const firstAuthorFp=b.verifiable&&b.messages&&b.messages[0]&&b.messages[0].author?b.messages[0].author.fingerprint:null;
  const imgs=[],docs=[],auds=[],lnks=[];
  const urlRe=/https?:\/\/[^\s<>"']+/gi;
  for(const m of (b.messages||[])){
    for(const a of (m.attachments||[])){const e={a,t:m.createdAt};if(a.kind==='image')imgs.push(e);else if(a.kind==='audio')auds.push(e);else docs.push(e);}
    if(m.text){for(const raw of (m.text.match(urlRe)||[])){const u=raw.replace(/[.,;:!?)\]]+$/,'');if(/^https?:\/\//i.test(u))lnks.push({u,t:m.createdAt});}}
  }
  const tabs=document.createElement('div');tabs.className='tabs';
  const defs=[['messages','Messages',0],['gallery','Gallery',imgs.length],['documents','Documents',docs.length],['audio','Audio',auds.length],['links','Links',lnks.length]];
  let active='messages',query='',filterKind='all';
  const panel=document.createElement('div');
  panel.addEventListener('click',e=>{
    const wk=e.target.closest('.md-wikilink');
    if(wk){
      e.preventDefault();
      const slug=WIKI_MAP[String(wk.dataset.wiki||'').trim().toLowerCase()];
      if(slug&&SHOW_BACK)window.location.href='../'+encodeURIComponent(slug)+'/';
      return;
    }
    const tg=e.target.closest('.md-tag');
    if(tg){
      const val=tg.dataset.tag||'';
      sInput.value=val;query=val.toLowerCase();drawPanel();
    }
  });
  const searchWrap=document.createElement('div');searchWrap.className='search-bar';
  const sInput=document.createElement('input');sInput.type='search';sInput.placeholder='Search messages, decisions, or ref codes (e.g. REF-4821)…';
  sInput.oninput=()=>{query=sInput.value.trim().toLowerCase();drawPanel();};
  searchWrap.appendChild(sInput);
  if(b.verifiable){
    for(const[fk,fl]of[['all','All'],['ledger','Ledger'],['decision','Decisions'],['cosign','Co-Signs']]){
      const fp=document.createElement('button');fp.type='button';fp.className='f-pill'+(fk==='all'?' active':'');fp.textContent=fl;
      fp.onclick=()=>{filterKind=fk;searchWrap.querySelectorAll('.f-pill').forEach(x=>x.classList.remove('active'));fp.classList.add('active');drawPanel();};
      searchWrap.appendChild(fp);
    }
  }
  function drawTabs(){
    tabs.innerHTML='';
    for(const[id,label,cnt]of defs){
      const btn=document.createElement('button');btn.type='button';btn.className='tab'+(active===id?' active':'');
      btn.textContent=label;
      if(cnt>0){const s=document.createElement('span');s.className='count';s.textContent=cnt;btn.appendChild(s);}
      btn.onclick=()=>{active=id;drawTabs();drawPanel();};
      tabs.appendChild(btn);
    }
  }
  function drawPanel(){
    panel.innerHTML='';
    searchWrap.hidden=(active!=='messages');
    if(active==='messages'){
      let lastDay='',shown=0,chapIdx=0;
      const resolvedMsgs=(()=>{const out=[],byId=new Map();for(const x of (b.messages||[])){if(!x)continue;if(x.revises&&byId.has(x.revises)){const t=byId.get(x.revises);t.text=x.text;t.editedAt=x.createdAt;t.editedBy=x.author?x.author.name:'';continue;}const c={...x};byId.set(c.id,c);out.push(c);}return out;})();
      const filtered=resolvedMsgs.filter(m=>{
        if(filterKind!=='all'&&(m.kind||'message')!==filterKind)return false;
        if(query){
          const hay=((m.text||'')+' '+(m.author?m.author.name:'')+' '+(m.ledger?m.ledger.ref+' '+m.ledger.amount+' '+m.ledger.currency:'')).toLowerCase();
          if(!hay.includes(query))return false;
        }
        return true;
      });
      const chapterTitle=(m,n)=>{
        const lines=String(m.text||'').split(/\\r?\\n/).map(s=>s.trim()).filter(Boolean);
        const h=lines.find(l=>/^#{1,6}\\s+/.test(l));
        const raw=(h?h.replace(/^#{1,6}\\s+/,''):(lines[0]||'')).replace(/[*_\`~]/g,'').trim();
        return raw?(raw.length>64?raw.slice(0,64)+'…':raw):('Chapter '+n);
      };
      if(viewMode==='summary'){
        const nodes=filtered.filter(m=>m.kind!=='cosign'&&m.kind!=='challenge');
        if(!nodes.length){panel.innerHTML='<div class="empty">No matching entries.</div>';return;}
        const LONG_LEN=350;
        const hasLong=nodes.some(m=>String(m.text||'').trim().length>LONG_LEN);
        if(hasLong){
          const sb=document.createElement('div');sb.className='sum-bar';
          const lbl=document.createElement('span');lbl.textContent='Summary mode (long entries only):';
          const seg=document.createElement('div');seg.className='view-seg';
          [['author','Author'],['local','Key Points'],['ai','AI (On-device)']].forEach(([k,t])=>{
            const bt=document.createElement('button');bt.type='button';bt.textContent=t;
            if(sumMode===k)bt.classList.add('active');
            bt.onclick=()=>{sumMode=k;drawPanel();};
            seg.appendChild(bt);
          });
          sb.append(lbl,seg);panel.appendChild(sb);
        }
        nodes.forEach((m,idx)=>{
          const card=document.createElement('article');card.className='book-chapter';
          const cb=document.createElement('div');cb.className='book-chapter-bar';
          const cl=document.createElement('span');cl.textContent='Chapter '+(idx+1)+(m.index?' · #'+m.index:'');
          const cr=document.createElement('span');cr.textContent=fmtDate(m.createdAt)+' · '+fmtTime(m.createdAt);
          cb.append(cl,cr);card.appendChild(cb);
          const visAtts=(m.attachments||[]).filter(a=>!a.inline&&!(m.text||'').includes('(media:'+a.id+')'));
          if(visAtts.length){
            const al=document.createElement('div');al.className='att-list';
            for(const a of visAtts){
              const src=dataUri(b.media,a.id);if(!src)continue;
              if(a.kind==='image'){const im=document.createElement('img');im.className='att-img';im.src=src;im.alt=a.name||'';im.onclick=()=>openLb(src);al.appendChild(im);}
              else if(a.kind==='audio'){const au=document.createElement('audio');au.controls=true;au.src=src;al.appendChild(au);}
              else{const lk=document.createElement('a');lk.className='att-file';lk.href=src;lk.download=a.name||'file';lk.textContent=a.name+' ('+fmtBytes(a.size)+')';al.appendChild(lk);}
            }
            card.appendChild(al);
          }
          const raw=stripSlideBlock(m.text||'');
          if(raw.trim().length<=LONG_LEN){
            if(raw){const tx=document.createElement('div');tx.className='msg-text';renderMarkdown(tx,raw);card.appendChild(tx);}
          } else {
            const tag=document.createElement('span');tag.className='sum-tag';
            const sumBox=document.createElement('div');sumBox.className='msg-text';
            if(sumMode==='ai'){
              tag.textContent='On-device AI summary';
              card.append(tag,sumBox);
              runOnDeviceAiSummary((m.id||idx)+':'+raw.length,raw,sumBox);
            } else if(sumMode==='author'){
              const aSum=extractAuthorSummary(raw);
              if(aSum){
                tag.textContent='Author summary';
                renderMarkdown(sumBox,aSum);
              } else {
                tag.textContent='Key points (no author summary)';
                renderMarkdown(sumBox,extractLocalSummary(raw));
              }
              card.append(tag,sumBox);
            } else {
              tag.textContent='Key points';
              renderMarkdown(sumBox,extractLocalSummary(raw));
              card.append(tag,sumBox);
            }
            const det=document.createElement('details');det.className='sum-full';
            const sm=document.createElement('summary');sm.textContent='Read full';
            const fullTx=document.createElement('div');fullTx.className='msg-text';
            renderMarkdown(fullTx,raw);
            det.append(sm,fullTx);
            card.appendChild(det);
          }
          panel.appendChild(card);
        });
        return;
      }
      if(viewMode==='slides'){
        const chapters=filtered.filter(m=>m.kind!=='cosign'&&m.kind!=='challenge');
        if(!chapters.length){panel.innerHTML='<div class="empty">No matching slides.</div>';return;}
        const LONG_LEN=350;
        const hasLong=chapters.some(m=>stripSlideBlock(m.text||'').length>LONG_LEN||extractAuthorSlides(m.text||'').length>0);
        if(hasLong){
          const sb=document.createElement('div');sb.className='sum-bar';
          const lbl=document.createElement('span');lbl.textContent='Slide mode (for teachers):';
          const seg=document.createElement('div');seg.className='view-seg';
          [['author','Author'],['local','Key Points'],['ai','AI (On-device)']].forEach(([k,t])=>{
            const bt=document.createElement('button');bt.type='button';bt.textContent=t;
            if(slideMode===k)bt.classList.add('active');
            bt.onclick=()=>{slideMode=k;slideIdx=0;drawPanel();};
            seg.appendChild(bt);
          });
          sb.append(lbl,seg);panel.appendChild(sb);
        }
        const deck=[];
        chapters.forEach((m,cIdx)=>{
          const chapNum=cIdx+1;
          const raw=String(m.text||'');
          const cleanBody=stripSlideBlock(raw);
          const authorSlides=extractAuthorSlides(raw);
          const isLong=cleanBody.length>LONG_LEN||authorSlides.length>0;
          if(!isLong){
            deck.push({m,chapNum,chapSlide:1,chapTotal:1,mode:'plain',content:cleanBody,tag:'',speakerNotes:''});
            return;
          }
          if(slideMode==='author'&&authorSlides.length){
            authorSlides.forEach((sl,si)=>{
              deck.push({m,chapNum,chapSlide:si+1,chapTotal:authorSlides.length,mode:'md',content:sl,tag:'Author slide',speakerNotes:cleanBody});
            });
            return;
          }
          const secs=splitChapterSections(cleanBody);
          const fallbackTag=slideMode==='author'?'Key points (no author slide)':'Key points';
          secs.forEach((sec,si)=>{
            if(slideMode==='ai'){
              deck.push({m,chapNum,chapSlide:si+1,chapTotal:secs.length,mode:'ai',rawSection:sec,cacheKey:'slide:'+(m.id||cIdx)+':'+si+':'+sec.length,tag:'On-device AI slide',speakerNotes:sec});
            } else {
              deck.push({m,chapNum,chapSlide:si+1,chapTotal:secs.length,mode:'md',content:extractSlideKeyPoints(sec),tag:fallbackTag,speakerNotes:sec});
            }
          });
        });
        if(!deck.length){panel.innerHTML='<div class="empty">No matching slides.</div>';return;}
        if(slideIdx>=deck.length)slideIdx=deck.length-1;
        if(slideIdx<0)slideIdx=0;
        const sl=deck[slideIdx];
        const m=sl.m;
        const stage=document.createElement('article');stage.className='slide-stage';
        const hdr=document.createElement('div');hdr.className='book-chapter-bar';
        const hl=document.createElement('span');hl.textContent='Chapter '+sl.chapNum+(sl.chapTotal>1?(' · Slide '+sl.chapSlide+' of '+sl.chapTotal):'');
        const hr=document.createElement('span');hr.textContent=fmtDate(m.createdAt);
        hdr.append(hl,hr);stage.appendChild(hdr);
        if(b.verifiable&&m.author){
          const aln=document.createElement('div');aln.className='author-line';
          aln.textContent=m.author.name+(m.author.role?' ('+m.author.role+')':'')+' · '+m.author.fingerprint;
          stage.appendChild(aln);
        }
        if(sl.chapSlide===1&&m.kind==='ledger'&&m.ledger){
          const eb=document.createElement('div');eb.className='entry-badge '+(m.ledger.direction==='out'?'out':'in');
          eb.textContent=(m.ledger.direction==='out'?'-':'+')+Number(m.ledger.amount).toFixed(2)+' '+m.ledger.currency+(m.ledger.ref?' · '+m.ledger.ref:'');
          stage.appendChild(eb);
        } else if(sl.chapSlide===1&&m.kind==='decision'){
          const eb=document.createElement('div');eb.className='entry-badge dec';eb.textContent='Agreement / Decision';
          stage.appendChild(eb);
        }
        const slAtts=(m.attachments||[]).filter(a=>!a.inline&&!(m.text||'').includes('(media:'+a.id+')'));
        if(sl.chapSlide===1&&slAtts.length){
          const al=document.createElement('div');al.className='att-list';
          for(const a of slAtts){
            const src=dataUri(b.media,a.id);if(!src)continue;
            if(a.kind==='image'){const im=document.createElement('img');im.className='att-img';im.src=src;im.alt=a.name||'';im.onclick=()=>openLb(src);al.appendChild(im);}
            else if(a.kind==='audio'){const au=document.createElement('audio');au.controls=true;au.src=src;al.appendChild(au);}
            else{const lk=document.createElement('a');lk.className='att-file';lk.href=src;lk.download=a.name||'file';lk.textContent=a.name+' ('+fmtBytes(a.size)+')';al.appendChild(lk);}
          }
          stage.appendChild(al);
        }
        if(sl.tag){
          const tag=document.createElement('span');tag.className='sum-tag';tag.textContent=sl.tag;
          stage.appendChild(tag);
        }
        const box=document.createElement('div');box.className='msg-text';
        stage.appendChild(box);
        if(sl.mode==='ai'){
          runOnDeviceAiSummary(sl.cacheKey,sl.rawSection,box,{forSlide:true});
        } else if(sl.content){
          renderMarkdown(box,sl.content);
        }
        if(sl.speakerNotes){
          const det=document.createElement('details');det.className='sum-full';
          const sm=document.createElement('summary');sm.textContent='Speaker notes (full text)';
          const fullTx=document.createElement('div');fullTx.className='msg-text';
          renderMarkdown(fullTx,sl.speakerNotes);
          det.append(sm,fullTx);
          stage.appendChild(det);
        }
        const nav=document.createElement('div');nav.className='slide-nav';
        const prevBtn=document.createElement('button');prevBtn.type='button';prevBtn.className='f-pill';prevBtn.textContent='← Previous';prevBtn.disabled=slideIdx===0;
        prevBtn.onclick=()=>{slideIdx=Math.max(0,slideIdx-1);drawPanel();};
        const cnt=document.createElement('span');cnt.className='slide-counter';cnt.textContent='Slide '+(slideIdx+1)+' of '+deck.length;
        const nextBtn=document.createElement('button');nextBtn.type='button';nextBtn.className='f-pill';nextBtn.textContent='Next →';nextBtn.disabled=slideIdx===deck.length-1;
        nextBtn.onclick=()=>{slideIdx=Math.min(deck.length-1,slideIdx+1);drawPanel();};
        nav.append(prevBtn,cnt,nextBtn);
        panel.append(stage,nav);
        return;
      }
      if(viewMode==='book'){
        const chapMsgs=filtered.filter(m=>m.kind!=='cosign'&&m.kind!=='challenge');
        if(chapMsgs.length>1){
          const toc=document.createElement('nav');toc.className='toc';
          const tt=document.createElement('div');tt.className='toc-title';tt.textContent='Contents ('+chapMsgs.length+' chapters)';
          const ol=document.createElement('ol');
          chapMsgs.forEach((m,idx)=>{
            const li=document.createElement('li');
            const a=document.createElement('a');a.href='#ch-'+(idx+1);a.textContent=chapterTitle(m,idx+1);
            li.appendChild(a);ol.appendChild(li);
          });
          toc.append(tt,ol);panel.appendChild(toc);
        }
      }
      let host=panel;
      if(viewMode==='timeline'&&filtered.length){
        host=document.createElement('div');host.className='timeline-list';panel.appendChild(host);
      }
      for(const m of filtered){
        shown++;
        const d=fmtDate(m.createdAt);
        if(viewMode==='timeline'&&d!==lastDay){const dp=document.createElement('div');dp.className='date-pill';const sp=document.createElement('span');sp.textContent=d;dp.appendChild(sp);host.appendChild(dp);lastDay=d;}
        if(m.kind==='cosign'&&m.author){
          const cs=document.createElement('div');cs.className='cosign-box';
          cs.textContent='✓ Co-signed by '+m.author.name+(m.author.role?' ('+m.author.role+')':'')+' · '+m.author.fingerprint+' · Node #'+m.index+' · '+fmtTime(m.createdAt);
          host.appendChild(cs);continue;
        }
        if(m.kind==='challenge'&&m.author){
          const ch=document.createElement('div');ch.className='challenge-box';
          const st=document.createElement('strong');st.textContent='Verification Challenge · Node #'+m.index;
          const sp=document.createElement('span');sp.textContent=(m.text||'')+' — requested by '+m.author.name+(m.author.role?' ('+m.author.role+')':'')+' · '+fmtTime(m.createdAt);
          ch.append(st,sp);host.appendChild(ch);continue;
        }
        chapIdx++;
        const isBook=viewMode==='book';
        const row=document.createElement('article');
        row.className=isBook?'book-chapter':('tl-item'+(m.kind==='decision'?' decision':''));
        if(isBook)row.id='ch-'+chapIdx;
        if(!isBook&&b.verifiable&&m.author&&firstAuthorFp&&m.author.fingerprint!==firstAuthorFp)row.classList.add('other');
        if(isBook){
          const cb=document.createElement('div');cb.className='book-chapter-bar';
          const cl=document.createElement('span');cl.textContent='Chapter '+chapIdx+(m.index?' · #'+m.index:'');
          const cr=document.createElement('span');cr.textContent=d+' · '+fmtTime(m.createdAt);
          cb.append(cl,cr);row.appendChild(cb);
        } else {
          const hd=document.createElement('div');hd.className='tl-head';
          const left=document.createElement('span');
          left.textContent=(b.verifiable&&m.author)?(m.author.name+(m.author.role?' ('+m.author.role+')':'')+' · '+m.author.fingerprint):(m.index?'#'+m.index:'Update');
          const right=document.createElement('span');right.textContent=(m.index&&b.verifiable?'#'+m.index+' · ':'')+fmtTime(m.createdAt);
          hd.append(left,right);row.appendChild(hd);
        }
        if(isBook&&b.verifiable&&m.author){
          const aln=document.createElement('div');aln.className='author-line';
          aln.textContent=m.author.name+(m.author.role?' ('+m.author.role+')':'')+' · '+m.author.fingerprint;
          row.appendChild(aln);
        }
        if(m.kind==='ledger'&&m.ledger){
          const eb=document.createElement('div');eb.className='entry-badge '+(m.ledger.direction==='out'?'out':'in');
          eb.textContent=(m.ledger.direction==='out'?'-':'+')+Number(m.ledger.amount).toFixed(2)+' '+m.ledger.currency+(m.ledger.ref?' · '+m.ledger.ref:'');
          row.appendChild(eb);
        } else if(m.kind==='decision'){
          const eb=document.createElement('div');eb.className='entry-badge dec';eb.textContent='Agreement / Decision';
          row.appendChild(eb);
        }
        const rowAtts=(m.attachments||[]).filter(a=>!a.inline&&!(m.text||'').includes('(media:'+a.id+')'));
        if(rowAtts.length){
          const al=document.createElement('div');al.className='att-list';
          for(const a of rowAtts){
            const src=dataUri(b.media,a.id);if(!src)continue;
            if(a.kind==='image'){const im=document.createElement('img');im.className='att-img';im.src=src;im.alt=a.name||'';im.onclick=()=>openLb(src);al.appendChild(im);}
            else if(a.kind==='audio'){const au=document.createElement('audio');au.controls=true;au.src=src;al.appendChild(au);}
            else{const lk=document.createElement('a');lk.className='att-file';lk.href=src;lk.download=a.name||'file';lk.textContent=a.name+' ('+fmtBytes(a.size)+')';al.appendChild(lk);}
          }
          row.appendChild(al);
        }
        if(m.text){
          const body=stripSlideBlock(m.text);
          if(body){
            const tx=document.createElement('div');tx.className='msg-text';
            renderMarkdown(tx,body);
            row.appendChild(tx);
          }
        }
        host.appendChild(row);
      }
      if(!shown){panel.innerHTML='<div class="empty">No matching messages.</div>';}
    } else if(active==='gallery'){
      if(!imgs.length){panel.innerHTML='<div class="empty">No photos in this thread.</div>';return;}
      const g=document.createElement('div');g.className='grid';
      for(const it of imgs.slice().reverse()){const src=dataUri(b.media,it.a.id);if(!src)continue;const im=document.createElement('img');im.src=src;im.alt=it.a.name||'';im.onclick=()=>openLb(src);g.appendChild(im);}
      panel.appendChild(g);
    } else if(active==='documents'){
      if(!docs.length){panel.innerHTML='<div class="empty">No documents in this thread.</div>';return;}
      const l=document.createElement('div');l.className='card-list';
      for(const it of docs.slice().reverse()){const src=dataUri(b.media,it.a.id);if(!src)continue;const a=document.createElement('a');a.className='card';a.href=src;a.download=it.a.name||'file';a.innerHTML='<div><div class="card-title"></div><div class="card-sub"></div></div><span class="card-sub">Download</span>';a.querySelector('.card-title').textContent=it.a.name||'File';a.querySelector('.card-sub').textContent=fmtBytes(it.a.size)+' · '+fmtDate(it.t);l.appendChild(a);}
      panel.appendChild(l);
    } else if(active==='audio'){
      if(!auds.length){panel.innerHTML='<div class="empty">No audio in this thread.</div>';return;}
      const l=document.createElement('div');l.className='card-list';
      for(const it of auds.slice().reverse()){const src=dataUri(b.media,it.a.id);if(!src)continue;const c=document.createElement('div');c.className='card col';const t=document.createElement('div');t.className='card-title';t.textContent=(it.a.name||'Voice note')+' · '+fmtDate(it.t);const au=document.createElement('audio');au.controls=true;au.src=src;c.append(t,au);l.appendChild(c);}
      panel.appendChild(l);
    } else if(active==='links'){
      if(!lnks.length){panel.innerHTML='<div class="empty">No links in this thread.</div>';return;}
      const l=document.createElement('div');l.className='card-list';
      for(const it of lnks.slice().reverse()){const a=document.createElement('a');a.className='card';a.href=it.u;a.target='_blank';a.rel='noopener noreferrer';let host=it.u;try{host=new URL(it.u).hostname.replace(/^www\./,'');}catch{}a.innerHTML='<div style="min-width:0"><div class="card-title"></div><div class="card-sub"></div></div><span class="card-sub" style="flex-shrink:0">Open ↗</span>';a.querySelector('.card-title').textContent=host;a.querySelector('.card-sub').textContent=it.u+' · '+fmtDate(it.t);l.appendChild(a);}
      panel.appendChild(l);
    }
  }
  drawTabs();drawPanel();root.append(tabs,searchWrap,panel);
}

if(DATA.encrypted){
  const SUB_KEY='threads_site_sub_code';
  async function tryUnlock(pass,silent){
    const err=document.getElementById('err');err.hidden=true;
    try{
      const b=await decryptPayload(pass);
      if(DATA.isSubscribers){try{localStorage.setItem(SUB_KEY,pass);}catch{}}
      document.getElementById('lock-view').hidden=true;
      renderBundle(b);
    }catch{
      if(!silent){err.textContent='Incorrect passcode. Please try again.';err.hidden=false;}
    }
  }
  if(DATA.isSubscribers){
    try{const saved=localStorage.getItem(SUB_KEY);if(saved)tryUnlock(saved,true);}catch{}
  }
  document.getElementById('unlock-form').addEventListener('submit',async(e)=>{
    e.preventDefault();
    await tryUnlock(document.getElementById('pass-input').value,false);
  });
}else{
  renderBundle(DATA.bundle);
}
</script>
</body>
</html>`;
  }

  // ---------- High-Level Publish & Unpublish ----------
  async function publishThread(config, thread, { mode, passphrase }) {
    const existing = (config.published && config.published[thread.id]) || null;
    const isPrivate = mode === 'private';
    const isSubscribers = mode === 'subscribers';
    const isEncrypted = isPrivate || isSubscribers;
    if (isEncrypted && (!passphrase || passphrase.length < 4)) {
      throw new Error('Please enter a passcode (at least 4 characters).');
    }

    const bundle = await buildThreadBundle(thread);
    const html = await generateThreadHtml(bundle, {
      passphrase: isEncrypted ? passphrase : null,
      isSubscribers,
      showBackLink: !isPrivate,
      siteTitle: config.siteTitle || 'My Threads',
      wikiMap: Object.values(config.published || {}).reduce((acc, rec) => {
        if (rec && rec.mode === 'public' && rec.title && rec.slug) {
          acc[String(rec.title).trim().toLowerCase()] = rec.slug;
        }
        return acc;
      }, {}),
      repoUrl:
        config.owner && config.repo
          ? `https://github.com/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}`
          : '',
      contactInfo: config.contactInfo || '',
      supportUrl: config.supportUrl || '',
    });

    let slug;
    let filePath;
    let liveUrl;
    if (isPrivate) {
      slug = existing && existing.mode === 'private' ? existing.slug : randomHex(10);
      filePath = `p/${slug}/index.html`;
      liveUrl = `${config.siteUrl}p/${slug}/`;
    } else {
      if (existing && (existing.mode === 'public' || existing.mode === 'subscribers') && existing.slug) {
        slug = existing.slug;
      } else {
        const rawSlug = slugify(thread.title) || `thread-${thread.id.slice(0, 6)}`;
        const baseSlug = rawSlug === 'p' ? `thread-${thread.id.slice(0, 6)}` : rawSlug;
        const usedSlugs = new Set(
          Object.values(config.published || {})
            .filter((r) => r && (r.mode === 'public' || r.mode === 'subscribers') && r.slug)
            .map((r) => r.slug)
        );
        slug = baseSlug;
        let suffix = 2;
        while (usedSlugs.has(slug)) {
          slug = `${baseSlug}-${suffix}`;
          suffix += 1;
        }
      }
      filePath = `${slug}/index.html`;
      liveUrl = `${config.siteUrl}${slug}/`;
    }

    // If switching between public <-> private, remove old file
    if (existing && existing.path && existing.path !== filePath) {
      await deleteFile(config, existing.path, `Move thread "${thread.title}"`);
    }

    await putFile(
      config,
      filePath,
      html,
      isPrivate ? 'Publish private encrypted thread' : `Publish thread: ${thread.title}`
    );

    const lastMsg = thread.messages[thread.messages.length - 1];
    const preview = lastMsg
      ? (lastMsg.text || '').replace(/\s+/g, ' ').slice(0, 110) ||
        `${(lastMsg.attachments || []).length} attachment(s)`
      : 'Empty thread';

    const record = {
      mode,
      slug,
      path: filePath,
      url: liveUrl,
      publishedAt: Date.now(),
      title: thread.title,
      color: thread.color || '#10b981',
      messageCount: thread.messages.length,
      preview,
    };

    const nextConfig = {
      ...config,
      published: {
        ...(config.published || {}),
        [thread.id]: record,
      },
    };

    // Always keep public homepage in sync
    await putFile(nextConfig, 'index.html', generateIndexHtml(nextConfig), 'Update Threads homepage');
    await putFile(nextConfig, 'feed.xml', generateRssXml(nextConfig), 'Update RSS feed');
    return { config: nextConfig, record };
  }

  async function unpublishThread(config, threadId) {
    const existing = config.published && config.published[threadId];
    if (!existing) return config;

    await deleteFile(config, existing.path, `Unpublish thread`);
    const nextPublished = { ...(config.published || {}) };
    delete nextPublished[threadId];

    const nextConfig = {
      ...config,
      published: nextPublished,
    };
    await putFile(nextConfig, 'index.html', generateIndexHtml(nextConfig), 'Update Threads homepage');
    await putFile(nextConfig, 'feed.xml', generateRssXml(nextConfig), 'Update RSS feed');
    return nextConfig;
  }

  async function generateOfflineHtml(thread, { passphrase }) {
    const bundle = await buildThreadBundle(thread);
    const nodeLangAssets = await loadNodeLangStandaloneAssets();
    return generateThreadHtml(bundle, {
      passphrase: passphrase || null,
      showBackLink: false,
      nodeLangAssets,
    });
  }

  async function generateWorkspaceOfflineHtml({ title = 'Threads Workspace', threads = [], notebookTabs = [] } = {}) {
    const { rendererJs, stylesCss } = await loadNodeLangStandaloneAssets();
    const safeStyles = String(stylesCss || '').replace(/<\/style>/gi, '<\\/style>');
    const safeRenderer = String(rendererJs || '').replace(/<\/script>/gi, '<\\/script>');
    const bundles = [];
    for (const th of Array.isArray(threads) ? threads : []) {
      if (!th) continue;
      bundles.push(await buildThreadBundle(th));
    }
    const cleanNotebook = (Array.isArray(notebookTabs) ? notebookTabs : [])
      .filter((t) => t && String(t.content !== undefined ? t.content : (t.md || '')).trim())
      .map((t) => ({
        title: String(t.title || t.label || 'Note').trim() || 'Note',
        content: String(t.content !== undefined ? t.content : (t.md || '')),
      }));
    const payload = {
      title: String(title || 'Threads Workspace').trim() || 'Threads Workspace',
      threads: bundles,
      notebook: cleanNotebook,
      exportedAt: Date.now(),
    };
    const wsViewerCss = `
      :root{--ws-bg:#0d131a;--ws-panel:#131b24;--ws-border:rgba(255,255,255,.1);--ws-fg:#eef3f8;--ws-muted:#98a8b8;--ws-accent:#2ea87e}
      [data-theme="light"]{--ws-bg:#f6f8fa;--ws-panel:#fff;--ws-border:rgba(15,23,42,.12);--ws-fg:#0f172a;--ws-muted:#475569;--ws-accent:#059669}
      *{box-sizing:border-box}
      html,body{height:100%;margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;background:var(--ws-bg);color:var(--ws-fg)}
      .ws-shell{display:grid;grid-template-columns:280px minmax(0,1fr);height:100vh;overflow:hidden}
      .ws-side{display:flex;flex-direction:column;background:var(--ws-panel);border-right:1px solid var(--ws-border);min-height:0}
      .ws-side-head{padding:14px 16px;border-bottom:1px solid var(--ws-border);display:flex;flex-direction:column;gap:8px}
      .ws-brand{font-weight:800;font-size:.98rem;line-height:1.25}
      .ws-search{width:100%;padding:7px 10px;border-radius:8px;border:1px solid var(--ws-border);background:var(--ws-bg);color:var(--ws-fg);font:inherit;font-size:.82rem}
      .ws-nav{flex:1;overflow-y:auto;padding:8px}
      .ws-sec-label{font-size:.68rem;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--ws-muted);padding:10px 8px 4px}
      .ws-nav-btn{width:100%;text-align:left;border:none;background:transparent;color:var(--ws-fg);padding:8px 10px;border-radius:8px;cursor:pointer;font:inherit;font-size:.86rem;display:flex;align-items:center;justify-content:space-between;gap:8px}
      .ws-nav-btn:hover{background:rgba(128,128,128,.12)}
      .ws-nav-btn.is-active{background:rgba(46,168,126,.16);color:var(--ws-accent);font-weight:700}
      .ws-nav-count{font-size:.7rem;color:var(--ws-muted);flex-shrink:0}
      .ws-main{display:flex;flex-direction:column;min-width:0;min-height:0}
      .ws-top{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 18px;border-bottom:1px solid var(--ws-border);background:var(--ws-panel)}
      .ws-top-left{display:flex;align-items:center;gap:10px;min-width:0}
      .ws-top-title{font-weight:700;font-size:.96rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .ws-btn{border:1px solid var(--ws-border);background:transparent;color:var(--ws-fg);border-radius:8px;padding:5px 10px;font:inherit;font-size:.78rem;font-weight:600;cursor:pointer}
      .ws-btn:hover{border-color:var(--ws-accent)}
      .ws-menu-btn{display:none}
      .ws-content{flex:1;overflow-y:auto;padding:24px 28px 80px}
      .ws-inner{max-width:820px;margin:0 auto;display:flex;flex-direction:column;gap:18px}
      .ws-node{background:var(--ws-panel);border:1px solid var(--ws-border);border-radius:14px;padding:18px 20px}
      .ws-node-meta{font-size:.72rem;color:var(--ws-muted);margin-bottom:8px}
      .ws-empty{color:var(--ws-muted);font-size:.9rem;padding:24px 0;text-align:center}
      .ws-foot{margin-top:24px;font-size:.74rem;color:var(--ws-muted);text-align:center}
      @media(max-width:820px){
        .ws-shell{grid-template-columns:1fr}
        .ws-side{position:fixed;inset:0 auto 0 0;width:270px;z-index:40;transform:translateX(-100%);transition:transform .2s ease}
        .ws-shell.is-nav-open .ws-side{transform:translateX(0)}
        .ws-menu-btn{display:inline-flex}
        .ws-content{padding:16px 14px 64px}
      }
      @media print{
        .ws-side,.ws-top,.ws-foot{display:none!important}
        .ws-shell{display:block;height:auto;overflow:visible}
        .ws-content{overflow:visible;padding:0}
        .ws-node{border:none;padding:0 0 16px;page-break-inside:avoid}
      }
    `;
    return `<!DOCTYPE html>
<html lang="en" data-theme="dark">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(payload.title)} — Offline Course Viewer</title>
${safeStyles ? `<style>${safeStyles}</style>\n` : ''}<style>${wsViewerCss}</style>
</head>
<body>
<div id="ws-shell" class="ws-shell">
  <aside class="ws-side" aria-label="Workspace navigation">
    <div class="ws-side-head">
      <div class="ws-brand">${escapeHtml(payload.title)}</div>
      <input id="ws-search" class="ws-search" type="search" placeholder="Filter threads..." aria-label="Filter threads" />
    </div>
    <nav id="ws-nav" class="ws-nav"></nav>
  </aside>
  <main class="ws-main">
    <header class="ws-top">
      <div class="ws-top-left">
        <button id="ws-menu-btn" class="ws-btn ws-menu-btn" type="button" aria-label="Toggle menu">☰</button>
        <div id="ws-top-title" class="ws-top-title">${escapeHtml(payload.title)}</div>
      </div>
      <div style="display:flex;gap:6px;align-items:center">
        <button id="ws-theme-btn" class="ws-btn" type="button" title="Toggle theme">🌓</button>
        <button class="ws-btn" type="button" onclick="window.print()">Print / PDF</button>
      </div>
    </header>
    <section class="ws-content">
      <div id="ws-inner" class="ws-inner"></div>
      <footer class="ws-foot">Offline standalone export · Made with Threads &amp; The Node Language</footer>
    </section>
  </main>
</div>
<script>
const WS_DATA = ${safeEmbedJson(payload)};
${safeRenderer}
(function(){
  const shell=document.getElementById('ws-shell');
  const nav=document.getElementById('ws-nav');
  const search=document.getElementById('ws-search');
  const topTitle=document.getElementById('ws-top-title');
  const inner=document.getElementById('ws-inner');
  const themeBtn=document.getElementById('ws-theme-btn');
  const menuBtn=document.getElementById('ws-menu-btn');
  let active={kind:WS_DATA.threads.length?'thread':'notebook',idx:0};
  function b64ToBytes(b){const s=atob(b),u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return u;}
  function renderMd(el,text){
    if(window.ThreadsNodeLangRenderer&&window.ThreadsNodeLangRenderer.render){
      window.ThreadsNodeLangRenderer.render(el,String(text||''));
    }else{
      el.textContent=String(text||'');
    }
  }
  function drawNav(){
    const q=(search.value||'').trim().toLowerCase();
    nav.replaceChildren();
    const ths=WS_DATA.threads||[];
    if(ths.length){
      const lbl=document.createElement('div');lbl.className='ws-sec-label';lbl.textContent='Threads';nav.appendChild(lbl);
      ths.forEach((th,idx)=>{
        const t=String(th.title||'Untitled');
        if(q&&!t.toLowerCase().includes(q))return;
        const btn=document.createElement('button');btn.type='button';
        btn.className='ws-nav-btn'+(active.kind==='thread'&&active.idx===idx?' is-active':'');
        const sp=document.createElement('span');sp.textContent=t;
        const ct=document.createElement('span');ct.className='ws-nav-count';ct.textContent=String((th.messages||[]).length);
        btn.append(sp,ct);
        btn.onclick=()=>{active={kind:'thread',idx};shell.classList.remove('is-nav-open');drawNav();drawMain();};
        nav.appendChild(btn);
      });
    }
    const nbs=WS_DATA.notebook||[];
    if(nbs.length){
      const lbl=document.createElement('div');lbl.className='ws-sec-label';lbl.textContent='My Notebook';nav.appendChild(lbl);
      nbs.forEach((tab,idx)=>{
        const t=String(tab.title||'Note');
        if(q&&!t.toLowerCase().includes(q))return;
        const btn=document.createElement('button');btn.type='button';
        btn.className='ws-nav-btn'+(active.kind==='notebook'&&active.idx===idx?' is-active':'');
        const sp=document.createElement('span');sp.textContent=t;
        btn.append(sp);
        btn.onclick=()=>{active={kind:'notebook',idx};shell.classList.remove('is-nav-open');drawNav();drawMain();};
        nav.appendChild(btn);
      });
    }
  }
  function drawMain(){
    inner.replaceChildren();
    if(active.kind==='notebook'){
      const tab=WS_DATA.notebook[active.idx];
      if(!tab){const e=document.createElement('div');e.className='ws-empty';e.textContent='No notebook tab selected.';inner.appendChild(e);return;}
      topTitle.textContent='Notebook — '+tab.title;
      window.__threadsResolveMedia=()=>'';
      const card=document.createElement('article');card.className='ws-node message-text';
      renderMd(card,tab.content);
      inner.appendChild(card);
      return;
    }
    const th=WS_DATA.threads[active.idx];
    if(!th){const e=document.createElement('div');e.className='ws-empty';e.textContent='No threads available.';inner.appendChild(e);return;}
    topTitle.textContent=th.title||'Untitled';
    window.__threadsResolveMedia=(id)=>{const m=th.media&&th.media[id];return m?'data:'+m.mime+';base64,'+m.base64:'';};
    window.__threadsResolveMediaBlob=(id)=>{const m=th.media&&th.media[id];if(!m)return null;return new Blob([b64ToBytes(m.base64)],{type:m.mime||'application/octet-stream'});};
    const msgs=(th.messages||[]).filter(m=>m&&m.kind!=='revision'&&String(m.text||'').trim());
    if(!msgs.length){const e=document.createElement('div');e.className='ws-empty';e.textContent='This thread has no text nodes.';inner.appendChild(e);return;}
    msgs.forEach((m)=>{
      const card=document.createElement('article');card.className='ws-node';
      if(m.createdAt){const meta=document.createElement('div');meta.className='ws-node-meta';meta.textContent=new Date(m.createdAt).toLocaleString();card.appendChild(meta);}
      const body=document.createElement('div');body.className='message-text';
      renderMd(body,m.text);
      card.appendChild(body);
      inner.appendChild(card);
    });
  }
  search.addEventListener('input',drawNav);
  themeBtn.addEventListener('click',()=>{
    const next=document.documentElement.getAttribute('data-theme')==='dark'?'light':'dark';
    document.documentElement.setAttribute('data-theme',next);
  });
  menuBtn.addEventListener('click',()=>shell.classList.toggle('is-nav-open'));
  drawNav();
  drawMain();
})();
</script>
</body>
</html>`;
  }

  function generateCertificateHtml(thread, verification) {
    const ledger = window.ThreadsChain.computeLedgerSummary(thread);
    const anchors = thread.anchors || [];
    const participants = (verification && verification.participants) || [];

    const ledgerRows = ledger
      .map(
        (l) =>
          `<tr><td>${escapeHtml(l.currency)}</td><td>+${l.totalIn.toFixed(2)}</td><td>-${l.totalOut.toFixed(2)}</td><td><strong>${l.balance.toFixed(2)}</strong></td><td>${l.count}</td></tr>`
      )
      .join('');

    const partRows = participants
      .map(
        (p) =>
          `<tr><td>${escapeHtml(p.name)}</td><td>${escapeHtml(p.role || '—')}</td><td><code>${escapeHtml(p.fingerprint)}</code></td><td>${p.count}</td></tr>`
      )
      .join('');

    const anchorRows = anchors
      .map(
        (a) =>
          `<tr><td>#${a.nodeIndex}</td><td>${escapeHtml(a.status === 'bitcoin_anchored' ? 'Bitcoin (OpenTimestamps)' : 'Local SHA-256 Checkpoint')}</td><td><code>${escapeHtml(a.tipHash)}</code></td><td>${escapeHtml(new Date(a.anchoredAt).toLocaleString())}</td></tr>`
      )
      .join('');

    const transcriptRows = (thread.messages || [])
      .map((m) => {
        const kindLabel =
          m.kind === 'ledger' && m.ledger
            ? `${m.ledger.direction === 'out' ? '-' : '+'}${Number(m.ledger.amount).toFixed(2)} ${m.ledger.currency}${m.ledger.ref ? ` (${m.ledger.ref})` : ''}`
            : m.kind === 'decision'
              ? 'DECISION'
              : m.kind === 'cosign'
                ? 'CO-SIGN'
                : m.kind === 'challenge'
                  ? 'CHALLENGE'
                  : 'NOTE';
        const attNotes = (m.attachments || [])
          .map((a) => `[File: ${a.name} · SHA-256: ${(a.sha256 || '').slice(0, 12)}…]`)
          .join(' ');
        return `<tr>
          <td>#${m.index || ''}</td>
          <td>${escapeHtml(new Date(m.createdAt).toLocaleString())}</td>
          <td>${escapeHtml(m.author ? `${m.author.name}${m.author.role ? ` (${m.author.role})` : ''}` : '—')}<br><code>${escapeHtml(m.author ? m.author.fingerprint : '')}</code></td>
          <td><strong>${escapeHtml(kindLabel)}</strong></td>
          <td>${escapeHtml(m.text || '')}${attNotes ? `<div class="att-note">${escapeHtml(attNotes)}</div>` : ''}</td>
          <td><code>${escapeHtml((m.nodeHash || '').slice(0, 12))}…</code></td>
        </tr>`;
      })
      .join('');

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Audit Certificate — ${escapeHtml(thread.title)}</title>
<style>
  body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#111827;margin:28px;line-height:1.45;font-size:13px}
  h1{margin:0 0 4px;font-size:22px}h2{margin:20px 0 8px;font-size:15px;border-bottom:1px solid #e5e7eb;padding-bottom:4px}
  .status{display:inline-block;padding:4px 10px;border-radius:999px;font-weight:700;font-size:12px;margin-bottom:12px}
  .status.ok{background:#dcfce7;color:#047857}.status.bad{background:#fee2e2;color:#b91c1c}
  .meta-grid{display:grid;grid-template-columns:160px 1fr;gap:4px 12px;margin-bottom:12px}
  code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;word-break:break-all}
  table{width:100%;border-collapse:collapse;margin-top:6px;font-size:12px}
  th,td{border:1px solid #e5e7eb;padding:6px 8px;text-align:left;vertical-align:top}
  th{background:#f8fafc;font-weight:700}
  .att-note{color:#475569;font-size:11px;margin-top:3px}
  .print-btn{float:right;padding:7px 14px;border-radius:8px;border:1px solid #10b981;background:#10b981;color:#fff;font-weight:600;cursor:pointer}
  @media print{.print-btn{display:none}body{margin:12px}}
</style>
</head>
<body>
  <button class="print-btn" onclick="window.print()">Print / Save PDF</button>
  <h1>Cryptographic Audit Certificate</h1>
  <div class="status ${verification && verification.valid ? 'ok' : 'bad'}">
    ${verification && verification.valid ? `VERIFIED TAMPER-PROOF CHAIN · ${verification.checkedNodes} SIGNED NODES` : `VERIFICATION FAILED: ${escapeHtml((verification && verification.reason) || 'Unknown')}`}
  </div>
  <div class="meta-grid">
    <strong>Thread Title:</strong><span>${escapeHtml(thread.title)}</span>
    <strong>Thread ID:</strong><code>${escapeHtml(thread.id)}</code>
    <strong>Created:</strong><span>${escapeHtml(new Date(thread.createdAt).toLocaleString())}</span>
    <strong>Generated:</strong><span>${escapeHtml(new Date().toLocaleString())}</span>
    <strong>Genesis SHA-256:</strong><code>${escapeHtml(thread.genesisHash || '')}</code>
    <strong>Tip SHA-256:</strong><code>${escapeHtml((verification && verification.tipHash) || '')}</code>
  </div>

  ${ledger.length ? `<h2>Verified Ledger Summary</h2><table><thead><tr><th>Currency</th><th>Total In</th><th>Total Out</th><th>Balance</th><th>Entries</th></tr></thead><tbody>${ledgerRows}</tbody></table>` : ''}

  <h2>Verified Participants &amp; Public Key Fingerprints</h2>
  <table><thead><tr><th>Name</th><th>Role</th><th>Public Key Fingerprint</th><th>Signed Nodes</th></tr></thead><tbody>${partRows || '<tr><td colspan="4">No signed nodes yet.</td></tr>'}</tbody></table>

  ${anchors.length ? `<h2>Blockchain &amp; Timestamp Checkpoints</h2><table><thead><tr><th>Node</th><th>Anchor Type</th><th>Anchored Tip SHA-256</th><th>Timestamp</th></tr></thead><tbody>${anchorRows}</tbody></table>` : ''}

  <h2>Signed Append-Only Transcript</h2>
  <table><thead><tr><th>Node</th><th>Timestamp</th><th>Author &amp; Key</th><th>Type</th><th>Content</th><th>Node Hash</th></tr></thead><tbody>${transcriptRows || '<tr><td colspan="6">Empty thread.</td></tr>'}</tbody></table>
</body>
</html>`;
  }

  async function pushRequestsJson({ token, owner, repo, branch = 'main', dataset, commitMessage }) {
    const cleanToken = String(token || '').trim();
    if (!cleanToken || !owner || !repo) {
      throw new Error('GitHub token, owner, and repository are required.');
    }
    const cfg = { token: cleanToken, owner, repo, branch };
    const content = JSON.stringify(dataset, null, 2) + '\n';
    await putFile(cfg, 'requests.json', content, commitMessage || 'Update vetted requests board');
    return true;
  }

  window.ThreadsPublish = {
    generatePassphrase,
    setupSite,
    publishThread,
    unpublishThread,
    generateOfflineHtml,
    generateWorkspaceOfflineHtml,
    generateCertificateHtml,
    pushRequestsJson,
  };
})();
