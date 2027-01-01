(() => {
  'use strict';

  // Standalone zero-dependency renderer for The Node Language (v1.2).
  // Works anywhere: drop node-lang/styles.css + node-lang/renderer.js into any page.

  const SANDBOX_FRAME_URL = (() => {
    try {
      if (typeof document !== "undefined" && document.currentScript && document.currentScript.src) {
        return new URL("sandbox-frame.html", document.currentScript.src).href;
      }
    } catch {
      // fallback
    }
    return "./node-lang/sandbox-frame.html";
  })();

  // Hoisted so TeX symbol table is created once and exposed for linter sync guardrails.
  const TEX_SYMBOLS = {
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε',
    zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ',
    lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ',
    tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
    Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π',
    Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω', ell: 'ℓ', hbar: 'ℏ',
    partial: '∂', nabla: '∇', infty: '∞', pm: '±', mp: '∓', times: '×',
    cdot: '·', div: '÷', circ: '∘', star: '⋆', oplus: '⊕', otimes: '⊗',
    leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠',
    approx: '≈', sim: '∼', simeq: '≃', cong: '≅', equiv: '≡', propto: '∝',
    to: '→', rightarrow: '→', leftarrow: '←', mapsto: '↦',
    Rightarrow: '⇒', Leftarrow: '⇐', implies: '⟹', iff: '⟺',
    uparrow: '↑', downarrow: '↓', updownarrow: '↕',
    Uparrow: '⇑', Downarrow: '⇓', Updownarrow: '⇕',
    nearrow: '↗', searrow: '↘', swarrow: '↙', nwarrow: '↖',
    leftrightarrow: '↔', Leftrightarrow: '⇔',
    longrightarrow: '⟶', longleftarrow: '⟵', longleftrightarrow: '⟷',
    Longrightarrow: '⟹', Longleftarrow: '⟸', Longleftrightarrow: '⟺',
    hookrightarrow: '↪', hookleftarrow: '↩', twoheadrightarrow: '↠',
    in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇',
    cup: '∪', cap: '∩', setminus: '∖', emptyset: '∅', varnothing: '∅',
    forall: '∀', exists: '∃', neg: '¬', land: '∧', lor: '∨',
    top: '⊤', bot: '⊥', vdash: '⊢', models: '⊨',
    perp: '⊥', parallel: '∥', mid: '∣', angle: '∠', triangle: '△',
    therefore: '∴', because: '∵', sum: '∑', prod: '∏', int: '∫', iint: '∬', oint: '∮',
    bullet: '•', ast: '∗', diamond: '⋄', prime: '′', dagger: '†', ddagger: '‡',
    Re: 'ℜ', Im: 'ℑ', aleph: 'ℵ', square: '□', blacksquare: '■',
    checkmark: '✓', degree: '°', colon: ':',
    dots: '…', ldots: '…', cdots: '⋯', vdots: '⋮', ddots: '⋱',
    langle: '⟨', rangle: '⟩', lceil: '⌈', rceil: '⌉', lfloor: '⌊', rfloor: '⌋',
    thinspace: '\u2009', enspace: '\u2002', quad: '\u2001', qquad: '\u2001\u2001',
  };
  const TEX_OPS = new Set([
    '+', '-', '=', '<', '>', ',', ';', ':', '(', ')', '[', ']', '|', '/', '!',
    '∂', '∇', '±', '∓', '×', '·', '÷', '∘', '⋆', '⊕', '⊗',
    '≤', '≥', '≠', '≈', '∼', '≃', '≅', '≡', '∝',
    '→', '←', '↦', '⇒', '⇐', '⟹', '⟺',
    '↑', '↓', '↕', '⇑', '⇓', '⇕', '↗', '↘', '↙', '↖',
    '↔', '⇔', '⟶', '⟵', '⟷', '⟸', '↪', '↩', '↠',
    '∈', '∉', '⊂', '⊆', '⊃', '⊇', '∪', '∩', '∖',
    '∀', '∃', '¬', '∧', '∨', '⊥', '∥', '⊢', '⊨', '∗', '⋄',
    '∴', '∵', '∑', '∏', '∫', '∬', '∮', '⟨', '⟩', '⌈', '⌉', '⌊', '⌋',
  ]);

  function renderMarkdown(container, text, options = {}) {
    const MNS = 'http://www.w3.org/1998/Math/MathML';
    const renderOpts = options && typeof options === 'object' ? options : {};
    const renderState = renderOpts._state || {
      taskIndex: 0,
      footnotes: new Map(),
      footnoteOrder: [],
      footnoteSeen: new Map(),
      lastFnRef: new Map(),
      rootContainer: container,
    };
    if (!renderState.lastFnRef) renderState.lastFnRef = new Map();
    if (!renderState.rootContainer) renderState.rootContainer = container;
    const pulseFnTarget = (targetEl) => {
      if (!targetEl || !targetEl.classList) return;
      if (targetEl._fnPulseTimer) clearTimeout(targetEl._fnPulseTimer);
      targetEl.classList.remove('is-fn-target');
      if (typeof targetEl.offsetWidth === 'number') void targetEl.offsetWidth;
      targetEl.classList.add('is-fn-target');
      targetEl._fnPulseTimer = setTimeout(() => {
        targetEl.classList.remove('is-fn-target');
        targetEl._fnPulseTimer = null;
      }, 1400);
    };
    const CHECKLIST_STORAGE_KEY = 'threads_checklist_state_v1';
    const loadChecklistState = () => {
      try {
        if (typeof localStorage === 'undefined') return {};
        const raw = localStorage.getItem(CHECKLIST_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === 'object' ? parsed : {};
      } catch {
        return {};
      }
    };
    const saveChecklistOverride = (key, checked) => {
      try {
        if (typeof localStorage === 'undefined') return;
        const map = loadChecklistState();
        map[key] = Boolean(checked);
        const keys = Object.keys(map);
        if (keys.length > 500) {
          for (const oldKey of keys.slice(0, keys.length - 500)) delete map[oldKey];
        }
        localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(map));
      } catch {
        // ignore quota errors
      }
    };
    const SYM = TEX_SYMBOLS;
    const OPS = TEX_OPS;
    const ACCENTS = { hat: '^', widehat: '^', bar: '¯', overline: '¯', vec: '→', tilde: '~', widetilde: '~', dot: '˙', ddot: '¨' };
    const FUNCS = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'log', 'ln', 'exp', 'lim', 'limsup', 'liminf', 'sup', 'inf', 'max', 'min', 'arg', 'argmax', 'argmin', 'det', 'dim', 'Pr', 'deg', 'gcd', 'mod', 'softmax']);
    const BB = { C: 'ℂ', E: '𝔼', F: '𝔽', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' };
    const ENV_FENCE = {
      matrix: ['', ''],
      pmatrix: ['(', ')'],
      bmatrix: ['[', ']'],
      Bmatrix: ['{', '}'],
      vmatrix: ['|', '|'],
      Vmatrix: ['‖', '‖'],
      cases: ['{', ''],
    };

    function mEl(tag, ...kids) {
      const n = document.createElementNS(MNS, tag);
      for (const k of kids) n.appendChild(typeof k === 'string' ? document.createTextNode(k) : k);
      return n;
    }

    function renderTex(tex, display) {
      const s = String(tex || '').replace(/\\_/g, '_');
      let i = 0;
      const skip = () => { while (i < s.length && /\s/.test(s[i])) i++; };
      function readBraceText() {
        skip();
        let txt = '';
        if (s[i] === '{') {
          i++;
          let depth = 1;
          while (i < s.length && depth > 0) {
            if (s[i] === '{') depth++;
            else if (s[i] === '}') { depth--; if (depth === 0) { i++; break; } }
            txt += s[i++];
          }
        }
        return txt;
      }
      function readEnv(envName) {
        if (envName === 'array') {
          skip();
          if (s[i] === '{') readBraceText();
        }
        const endTok = '\\end{' + envName + '}';
        const endIdx = s.indexOf(endTok, i);
        const body = endIdx === -1 ? s.slice(i) : s.slice(i, endIdx);
        i = endIdx === -1 ? s.length : endIdx + endTok.length;
        const tbl = mEl('mtable');
        for (const rawRow of body.split(/\\\\/)) {
          if (!rawRow.trim()) continue;
          const tr = mEl('mtr');
          for (const cell of rawRow.split('&')) {
            tr.appendChild(mEl('mtd', renderTex(cell, false).firstChild || mEl('mrow')));
          }
          tbl.appendChild(tr);
        }
        const f = ENV_FENCE[envName];
        if (!f) return tbl;
        const parts = [];
        if (f[0]) parts.push(mEl('mo', f[0]));
        parts.push(tbl);
        if (f[1]) parts.push(mEl('mo', f[1]));
        return mEl('mrow', ...parts);
      }
      function readAtom() {
        skip();
        if (i >= s.length) return mEl('mrow');
        const ch = s[i];
        if (ch === '{') {
          i++;
          const row = readSeq('}');
          if (s[i] === '}') i++;
          return row;
        }
        if (ch === '\\') {
          i++;
          if (i < s.length && !/[a-zA-Z]/.test(s[i])) {
            const c = s[i++];
            if (c === '|') return mEl('mo', '‖');
            if (c === '!') return mEl('mrow');
            return mEl('mo', c === ',' ? '\u2009' : (c === ';' || c === ':') ? '\u2005' : c === ' ' ? '\u00a0' : c);
          }
          let cmd = '';
          while (i < s.length && /[a-zA-Z]/.test(s[i])) cmd += s[i++];
          if (cmd === 'begin') return readEnv(readBraceText());
          if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') return mEl('mfrac', readAtom(), readAtom());
          if (cmd === 'binom') {
            const f = mEl('mfrac', readAtom(), readAtom());
            f.setAttribute('linethickness', '0');
            return mEl('mrow', mEl('mo', '('), f, mEl('mo', ')'));
          }
          if (cmd === 'sqrt') {
            skip();
            if (s[i] === '[') {
              i++;
              const idx = readSeq(']');
              if (s[i] === ']') i++;
              return mEl('mroot', readAtom(), idx);
            }
            return mEl('msqrt', readAtom());
          }
          if (cmd === 'boxed') {
            const bx = mEl('mrow', readAtom());
            bx.setAttribute('class', 'tex-boxed');
            return bx;
          }
          if (cmd === 'underset') {
            const under = readAtom();
            const base = readAtom();
            return mEl('munder', base, under);
          }
          if (cmd === 'overset' || cmd === 'stackrel') {
            const over = readAtom();
            const base = readAtom();
            return mEl('mover', base, over);
          }
          if (cmd === 'underbrace') {
            const base = readAtom();
            const ub = mEl('munder', base, mEl('mo', '\u23DF'));
            skip();
            if (s[i] === '_') {
              i++;
              return mEl('munder', ub, readAtom());
            }
            return ub;
          }
          if (cmd === 'color') {
            const rawCol = readBraceText().trim();
            const body = readAtom();
            if (/^(#[0-9a-f]{3,6}|[a-z]{3,20})$/i.test(rawCol)) {
              body.setAttribute('style', `color:${rawCol}`);
            }
            return body;
          }
          if (cmd === 'phantom') {
            return mEl('mphantom', readAtom());
          }
          if (cmd === 'displaystyle' || cmd === 'textstyle' || cmd === 'limits' || cmd === 'nolimits') {
            skip();
            if (i >= s.length || s[i] === '}') return mEl('mrow');
            return readAtom();
          }
          if (ACCENTS[cmd]) {
            const ov = mEl('mover', readAtom(), mEl('mo', ACCENTS[cmd]));
            ov.setAttribute('accent', 'true');
            return ov;
          }
          if (cmd === 'text' || cmd === 'mathrm' || cmd === 'operatorname') return mEl('mtext', readBraceText());
          if (cmd === 'mathbb') {
            const raw = readBraceText();
            return mEl('mi', raw.split('').map((c) => BB[c] || c).join(''));
          }
          if (cmd === 'mathbf' || cmd === 'boldsymbol' || cmd === 'bm' || cmd === 'mathcal') {
            const node = readAtom();
            node.setAttribute('mathvariant', cmd === 'mathcal' ? 'script' : 'bold');
            return node;
          }
          if (FUNCS.has(cmd)) {
            const fn = mEl('mi', cmd);
            fn.setAttribute('mathvariant', 'normal');
            return fn;
          }
          if (cmd === 'left' || cmd === 'right' || cmd === 'big' || cmd === 'Big' || cmd === 'bigg') {
            skip();
            if (s[i] === '.') { i++; return mEl('mrow'); }
            return readAtom();
          }
          if (SYM[cmd]) return mEl(OPS.has(SYM[cmd]) ? 'mo' : 'mi', SYM[cmd]);
          return mEl('mi', cmd);
        }
        if (/[0-9]/.test(ch)) {
          let num = '';
          while (i < s.length && /[0-9.]/.test(s[i])) num += s[i++];
          return mEl('mn', num);
        }
        i++;
        return mEl(OPS.has(ch) ? 'mo' : 'mi', ch);
      }
      function readSeq(stopChar) {
        const nodes = [];
        while (i < s.length) {
          skip();
          if (i >= s.length || (stopChar && s[i] === stopChar)) break;
          let base = readAtom();
          let sub = null;
          let sup = null;
          for (let k = 0; k < 2; k++) {
            skip();
            if (s[i] === '_' && !sub) { i++; sub = readAtom(); }
            else if (s[i] === '^' && !sup) { i++; sup = readAtom(); }
            else break;
          }
          if (sub && sup) base = mEl('msubsup', base, sub, sup);
          else if (sub) base = mEl('msub', base, sub);
          else if (sup) base = mEl('msup', base, sup);
          nodes.push(base);
        }
        return nodes.length === 1 ? nodes[0] : mEl('mrow', ...nodes);
      }
      const math = mEl('math', readSeq(''));
      if (display) math.setAttribute('display', 'block');
      return math;
    }

    const resolveMediaKind = (rawLabel, isEmbed) => {
      if (typeof window !== 'undefined' && window.ThreadsDomain && window.ThreadsDomain.classifyMediaByNameOrMime) {
        return window.ThreadsDomain.classifyMediaByNameOrMime(rawLabel, '', { defaultEmbed: isEmbed });
      }
      const clean = String(rawLabel || '').replace(/\|\s*\d+(?:\s*x\s*\d+)?(?:\s*\([^)]*\))?\s*$/i, '').trim().toLowerCase();
      const dot = clean.lastIndexOf('.');
      const ext = dot >= 0 ? clean.slice(dot + 1) : '';
      if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'avif', 'bmp', 'ico'].includes(ext)) return 'image';
      if (['mp4', 'webm', 'mov', 'm4v', 'ogv', 'mkv'].includes(ext)) return 'video';
      if (['mp3', 'm4a', 'wav', 'ogg', 'oga', 'opus', 'aac', 'flac'].includes(ext)) return 'audio';
      if (ext === 'pdf') return 'pdf';
      if (['txt', 'md', 'csv', 'json', 'log', 'xml', 'yaml', 'yml'].includes(ext)) return 'text';
      return isEmbed ? 'image' : 'file';
    };

    const resolveMediaUrlAsync = (mediaId, apply) => {
      if (typeof window !== 'undefined' && typeof window.__threadsResolveMedia === 'function') {
        Promise.resolve(window.__threadsResolveMedia(mediaId))
          .then((resolved) => { if (resolved) apply(resolved); })
          .catch(() => {});
      } else if (typeof window !== 'undefined' && window.ThreadsStorage && window.ThreadsStorage.getMediaBlob) {
        window.ThreadsStorage.getMediaBlob(mediaId)
          .then((blob) => { if (blob) apply(URL.createObjectURL(blob)); })
          .catch(() => {});
      }
    };

    const resolveMediaBlobAsync = () => {
      if (typeof window !== 'undefined' && typeof window.__threadsResolveMediaBlob === 'function') {
        return (mediaId) => Promise.resolve(window.__threadsResolveMediaBlob(mediaId));
      }
      if (typeof window !== 'undefined' && window.ThreadsStorage && window.ThreadsStorage.getMediaBlob) {
        return (mediaId) => window.ThreadsStorage.getMediaBlob(mediaId);
      }
      return null;
    };

    const buildInlineMediaNode = (rawLabel, mediaId, isEmbed) => {
      const cleanName = String(rawLabel || '').replace(/\|\s*\d+(?:\s*x\s*\d+)?(?:\s*\([^)]*\))?\s*$/i, '').trim() || 'file';
      const kind = resolveMediaKind(rawLabel, isEmbed);
      if (kind === 'image') {
        const img = document.createElement('img');
        img.className = 'md-img';
        const dimMatch = String(rawLabel || '').match(/\|\s*(\d+)(?:\s*x\s*(\d+))?(?:\s*\([^)]*\))?\s*$/i);
        if (dimMatch && dimMatch[1]) {
          img.style.width = `${dimMatch[1]}px`;
          img.style.height = 'auto';
          img.style.maxHeight = 'none';
        }
        img.alt = cleanName;
        img.loading = 'lazy';
        img.dataset.mediaId = mediaId;
        resolveMediaUrlAsync(mediaId, (resolved) => { img.src = resolved; });
        return img;
      }
      if (kind === 'video') {
        const wrap = document.createElement('span');
        wrap.className = 'md-media-block md-media-video-wrap';
        const video = document.createElement('video');
        video.className = 'md-media-video';
        video.controls = true;
        video.playsInline = true;
        video.preload = 'metadata';
        video.dataset.mediaId = mediaId;
        resolveMediaUrlAsync(mediaId, (resolved) => { video.src = resolved; });
        wrap.appendChild(video);
        return wrap;
      }
      if (kind === 'audio') {
        const wrap = document.createElement('span');
        wrap.className = 'md-media-block md-media-audio-wrap';
        const lbl = document.createElement('span');
        lbl.className = 'md-media-audio-label';
        lbl.textContent = `🔊 ${cleanName}`;
        const audio = document.createElement('audio');
        audio.className = 'md-media-audio';
        audio.controls = true;
        audio.preload = 'metadata';
        audio.dataset.mediaId = mediaId;
        resolveMediaUrlAsync(mediaId, (resolved) => { audio.src = resolved; });
        wrap.append(lbl, audio);
        return wrap;
      }
      const card = document.createElement('span');
      card.className = 'md-media-block md-media-file-card';
      card.dataset.mediaId = mediaId;
      const top = document.createElement('span');
      top.className = 'md-media-file-row';
      const dot = cleanName.lastIndexOf('.');
      const extBadge = dot >= 0 ? cleanName.slice(dot + 1).toUpperCase().slice(0, 6) : '';
      const badge = document.createElement('span');
      badge.className = 'md-media-badge';
      badge.textContent = kind === 'pdf' ? 'PDF' : kind === 'text' ? (extBadge || 'TXT') : (extBadge || 'FILE');
      const nameEl = document.createElement('span');
      nameEl.className = 'md-media-file-name';
      nameEl.textContent = cleanName;
      const actions = document.createElement('span');
      actions.className = 'md-media-actions';

      const wireHref = (link) => {
        resolveMediaUrlAsync(mediaId, (resolved) => { link.href = resolved; });
      };
      if (kind === 'pdf') {
        const openA = document.createElement('a');
        openA.className = 'md-media-btn';
        openA.target = '_blank';
        openA.rel = 'noopener noreferrer';
        openA.textContent = 'Open ↗';
        wireHref(openA);
        const saveA = document.createElement('a');
        saveA.className = 'md-media-btn';
        saveA.download = cleanName;
        saveA.textContent = '↓ Save';
        wireHref(saveA);
        actions.append(openA, saveA);
        top.append(badge, nameEl, actions);
        card.appendChild(top);
        return card;
      }
      if (kind === 'text') {
        const previewPre = document.createElement('pre');
        previewPre.className = 'md-media-txt-preview';
        previewPre.hidden = true;
        let loaded = false;
        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'md-media-btn md-media-txt-toggle';
        toggleBtn.textContent = 'Preview';
        toggleBtn.addEventListener('click', () => {
          if (!previewPre.hidden) {
            previewPre.hidden = true;
            toggleBtn.textContent = 'Preview';
            return;
          }
          previewPre.hidden = false;
          toggleBtn.textContent = 'Hide';
          if (loaded) return;
          loaded = true;
          const getBlob = resolveMediaBlobAsync();
          if (!getBlob) {
            previewPre.textContent = '[Preview unavailable]';
            return;
          }
          previewPre.textContent = 'Loading…';
          getBlob(mediaId)
            .then((blob) => (blob && blob.text ? blob.text() : ''))
            .then((txt) => {
              const str = String(txt || '');
              previewPre.textContent = str.length > 50000 ? `${str.slice(0, 50000)}\n… [truncated]` : str;
            })
            .catch(() => {
              previewPre.textContent = '[Could not load file]';
            });
        });
        const saveA = document.createElement('a');
        saveA.className = 'md-media-btn';
        saveA.download = cleanName;
        saveA.textContent = '↓ Save';
        wireHref(saveA);
        actions.append(toggleBtn, saveA);
        top.append(badge, nameEl, actions);
        card.append(top, previewPre);
        return card;
      }
      const dlA = document.createElement('a');
      dlA.className = 'md-media-btn';
      dlA.download = cleanName;
      dlA.textContent = '↓ Download';
      wireHref(dlA);
      actions.appendChild(dlA);
      top.append(badge, nameEl, actions);
      card.appendChild(top);
      return card;
    };

    const isCurrencySpan = (inner) =>
      /^\d+(?:,\d{3})*(?:\.\d+)?$/.test(inner.trim()) ||
      /^\d+(?:[.,]\d+)?\s+[a-zA-Z]{2,}/.test(inner.trim());
    const inlineRe =
      /(\$\$[^$]+\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\\[\\*_`$~=#[\]]|(?<!\\)\$(?!\s)[^$\n]+?(?<!\s)\$(?![0-9])|\*\*\*(?!\s)[^*\n]+?(?<!\s)\*\*\*|\*\*(?!\s)(?:[^*\n]|\*(?!\*)(?!\s)[^*\n]+?(?<!\s)\*(?!\*))+?(?<!\s)\*\*|(?<![\p{L}\p{N}])___(?!\s)[^_\n]+?(?<!\s)___(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])__(?!\s)(?:[^_\n]|_(?!_)(?!\s)[^_\n]+?(?<!\s)_(?!_))+?(?<!\s)__(?![\p{L}\p{N}])|~~[^~\n]+~~|==[^=\n]+==|\*(?!\s)(?:\*\*[^*\n]+\*\*|[^*\n])+?(?<!\s)\*(?!\*)|(?<![\p{L}\p{N}])_(?!\s)(?:__[^_\n]+__|[^_\n])+?(?<!\s)_(?!_)(?![\p{L}\p{N}])|`[^`\n]+`|\{\{[^}\n]+\}\}|\[\[[^\]\n]+\]\]|\[\^[a-zA-Z0-9_-]+\]|!\[[^\]\n]*\]\((?:https?:\/\/|media:)(?:[^\s()]+|\([^\s()]*\))+\)|\[[^\]\n]+\]\((?:https?:\/\/|media:)(?:[^\s()]+|\([^\s()]*\))+\)|https?:\/\/[^\s<]+|(?<![\p{L}\p{N}_])#[\p{L}][\p{L}\p{N}_-]{1,30}(?![\p{L}\p{N}_-]))/gu;
    function appendInline(parent, str, inLink = false) {
      const re = new RegExp(inlineRe.source, 'gu');
      let last = 0;
      let m;
      while ((m = re.exec(str)) !== null) {
        if (m.index > last) parent.appendChild(document.createTextNode(str.slice(last, m.index)));
        const tok = m[0];
        if (tok.startsWith('$$') || tok.startsWith('\\[')) {
          parent.appendChild(renderTex(tok.slice(2, -2), true));
        } else if (tok.startsWith('\\(')) {
          parent.appendChild(renderTex(tok.slice(2, -2), false));
        } else if (tok.length === 2 && tok.startsWith('\\')) {
          parent.appendChild(document.createTextNode(tok[1]));
        } else if (tok.startsWith('$')) {
          const innerTex = tok.slice(1, -1);
          if (isCurrencySpan(innerTex)) {
            parent.appendChild(document.createTextNode(tok));
          } else {
            parent.appendChild(renderTex(innerTex, false));
          }
        } else if (tok.startsWith('***') && tok.endsWith('***') && tok.length > 6) {
          const strong = document.createElement('strong');
          const em = document.createElement('em');
          appendInline(em, tok.slice(3, -3), inLink);
          strong.appendChild(em);
          parent.appendChild(strong);
        } else if (tok.startsWith('___') && tok.endsWith('___') && tok.length > 6) {
          const strong = document.createElement('strong');
          const em = document.createElement('em');
          appendInline(em, tok.slice(3, -3), inLink);
          strong.appendChild(em);
          parent.appendChild(strong);
        } else if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
          const el = document.createElement('strong');
          appendInline(el, tok.slice(2, -2), inLink);
          parent.appendChild(el);
        } else if (tok.startsWith('__') && tok.endsWith('__') && tok.length > 4) {
          const el = document.createElement('strong');
          appendInline(el, tok.slice(2, -2), inLink);
          parent.appendChild(el);
        } else if (tok.startsWith('~~')) {
          const el = document.createElement('del');
          appendInline(el, tok.slice(2, -2), inLink);
          parent.appendChild(el);
        } else if (tok.startsWith('==')) {
          const el = document.createElement('mark');
          el.className = 'md-inline-hl';
          appendInline(el, tok.slice(2, -2), inLink);
          parent.appendChild(el);
        } else if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
          const el = document.createElement('em');
          appendInline(el, tok.slice(1, -1), inLink);
          parent.appendChild(el);
        } else if (tok.startsWith('_') && tok.endsWith('_') && tok.length > 2) {
          const el = document.createElement('em');
          appendInline(el, tok.slice(1, -1), inLink);
          parent.appendChild(el);
        } else if (tok.startsWith('`')) {
          const el = document.createElement('code');
          el.textContent = tok.slice(1, -1);
          parent.appendChild(el);
        } else if (tok.startsWith('{{')) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'md-cloze';
          btn.setAttribute('aria-expanded', 'false');
          btn.title = 'Click to reveal';
          const inner = document.createElement('span');
          inner.className = 'md-cloze-text';
          appendInline(inner, tok.slice(2, -2), inLink);
          btn.appendChild(inner);
          btn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            const revealed = btn.classList.toggle('is-revealed');
            btn.setAttribute('aria-expanded', revealed ? 'true' : 'false');
            btn.title = revealed ? 'Click to hide' : 'Click to reveal';
          });
          parent.appendChild(btn);
        } else if (tok.startsWith('[[')) {
          const target = tok.slice(2, -2).trim();
          if (inLink) {
            parent.appendChild(document.createTextNode(target));
          } else {
            const a = document.createElement('a');
            a.className = 'md-wikilink';
            a.href = '#';
            a.dataset.wiki = target;
            a.textContent = target;
            parent.appendChild(a);
          }
        } else if (tok.startsWith('[^')) {
          const fnId = tok.slice(2, -1);
          if (renderState.footnotes && renderState.footnotes.has(fnId)) {
            let num = renderState.footnoteSeen.get(fnId);
            if (!num) {
              num = renderState.footnoteOrder.length + 1;
              renderState.footnoteSeen.set(fnId, num);
              renderState.footnoteOrder.push(fnId);
            }
            const sup = document.createElement('sup');
            sup.className = 'md-fn-ref';
            sup.dataset.fnRef = fnId;
            const a = document.createElement('a');
            a.href = `#fn-${fnId}`;
            a.dataset.fn = fnId;
            a.textContent = `[${num}]`;
            a.addEventListener('click', (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              renderState.lastFnRef.set(fnId, sup);
              const root = renderState.rootContainer || container;
              if (!root || typeof root.querySelectorAll !== 'function') return;
              const items = Array.from(root.querySelectorAll('.md-footnotes li'));
              const target = items.find((li) => li.dataset && li.dataset.fn === fnId);
              if (target) {
                if (typeof target.scrollIntoView === 'function') {
                  target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
                pulseFnTarget(target);
              }
            });
            sup.appendChild(a);
            parent.appendChild(sup);
          } else {
            parent.appendChild(document.createTextNode(tok));
          }
        } else if (tok.startsWith('#')) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'md-tag';
          btn.dataset.tag = tok;
          btn.textContent = tok;
          parent.appendChild(btn);
        } else if (tok.startsWith('![')) {
          const sep = tok.indexOf('](');
          const rawAlt = tok.slice(2, sep);
          const url = tok.slice(sep + 2, -1);
          if (url.startsWith('media:')) {
            parent.appendChild(buildInlineMediaNode(rawAlt, url.slice(6), true));
          } else {
            const img = document.createElement('img');
            img.className = 'md-img';
            const dimMatch = rawAlt.match(/\|\s*(\d+)(?:\s*x\s*(\d+))?(?:\s*\([^)]*\))?\s*$/i);
            if (dimMatch && dimMatch[1]) {
              img.style.width = `${dimMatch[1]}px`;
              img.style.height = 'auto';
              img.style.maxHeight = 'none';
            }
            img.alt = rawAlt.replace(/\|\s*\d+(?:\s*x\s*\d+)?(?:\s*\([^)]*\))?\s*$/i, '').trim();
            img.loading = 'lazy';
            img.src = url;
            img.referrerPolicy = 'no-referrer';
            parent.appendChild(img);
          }
        } else if (tok.startsWith('[')) {
          const sep = tok.indexOf('](');
          const linkLabel = tok.slice(1, sep);
          const linkUrl = tok.slice(sep + 2, -1);
          if (inLink) {
            parent.appendChild(document.createTextNode(linkLabel));
          } else if (linkUrl.startsWith('media:')) {
            parent.appendChild(buildInlineMediaNode(linkLabel, linkUrl.slice(6), false));
          } else {
            const a = document.createElement('a');
            appendInline(a, linkLabel, true);
            a.href = linkUrl;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            parent.appendChild(a);
          }
        } else if (inLink) {
          parent.appendChild(document.createTextNode(tok));
        } else {
          let url = tok;
          let suffix = '';
          while (url.length > 0) {
            const lastChar = url[url.length - 1];
            if (/[.,;:!?]/.test(lastChar)) {
              suffix = lastChar + suffix;
              url = url.slice(0, -1);
              continue;
            }
            if (lastChar === ')') {
              const opens = (url.match(/\(/g) || []).length;
              const closes = (url.match(/\)/g) || []).length;
              if (closes > opens) {
                suffix = ')' + suffix;
                url = url.slice(0, -1);
                continue;
              }
            }
            break;
          }
          const a = document.createElement('a');
          a.href = url;
          a.textContent = url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          parent.appendChild(a);
          if (suffix) parent.appendChild(document.createTextNode(suffix));
        }
        last = re.lastIndex;
      }
      if (last < str.length) parent.appendChild(document.createTextNode(str.slice(last)));
    }

    const parseTableRow = (row) =>
      row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

    const buildEmbedFallback = (rawText, defaultTitle = '') => {
      const lines = String(rawText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const urlLine = lines.find((l) => /^url\s*:\s*https?:\/\//i.test(l) || /^https?:\/\//i.test(l));
      if (!urlLine) return null;
      const url = urlLine.replace(/^url\s*:\s*/i, '').trim();
      try {
        const u = new URL(url);
        if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
        const host = u.hostname.replace(/^www\./i, '');
        return { embedUrl: u.href, openUrl: u.href, host, title: defaultTitle || host, height: 380 };
      } catch {
        return null;
      }
    };

    const buildWebsiteEmbedCard = (parsed) => {
      const isYouTube =
        parsed.provider === 'youtube' ||
        /^https:\/\/(?:www\.)?youtube(?:-nocookie)?\.com\/embed\//i.test(String(parsed.embedUrl || ''));
      const isVideo =
        isYouTube ||
        parsed.provider === 'vimeo' ||
        /^https:\/\/player\.vimeo\.com\/video\//i.test(String(parsed.embedUrl || ''));

      const card = document.createElement('div');
      card.className = isVideo ? 'md-embed-card is-web is-video' : 'md-embed-card is-web';
      card.dataset.embedUrl = parsed.embedUrl;

      const head = document.createElement('div');
      head.className = 'md-embed-head';

      const meta = document.createElement('div');
      meta.className = 'md-embed-meta';
      const titleEl = document.createElement('div');
      titleEl.className = 'md-embed-title';
      titleEl.textContent = `${isVideo ? '▶' : '🌐'} ${parsed.title}`;
      const hostEl = document.createElement('div');
      hostEl.className = 'md-embed-host';
      hostEl.setAttribute('translate', 'no');
      hostEl.textContent = isVideo ? `${parsed.host} · Video` : `${parsed.host} · External site`;
      meta.append(titleEl, hostEl);

      const actions = document.createElement('div');
      actions.className = 'md-embed-actions';

      const expandBtn = document.createElement('button');
      expandBtn.type = 'button';
      expandBtn.className = 'md-embed-btn md-embed-expand-btn';
      expandBtn.hidden = !isVideo;
      expandBtn.setAttribute('aria-pressed', 'false');
      expandBtn.textContent = '⤢ Full Screen';
      const setExpanded = (on) => {
        card.classList.toggle('is-expanded', on);
        expandBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
        expandBtn.textContent = on ? '✕ Exit Full' : '⤢ Full Screen';
        if (document && document.body && document.body.classList && typeof document.querySelector === 'function') {
          document.body.classList.toggle('embed-fullscreen-open', Boolean(document.querySelector('.md-embed-card.is-expanded')));
        }
      };
      expandBtn.addEventListener('click', () => {
        setExpanded(!card.classList.contains('is-expanded'));
      });

      const openLink = document.createElement('a');
      openLink.className = 'md-embed-btn';
      openLink.href = parsed.openUrl;
      openLink.target = '_blank';
      openLink.rel = 'noopener noreferrer';
      openLink.textContent = 'Open ↗';

      const body = document.createElement('div');
      body.className = 'md-embed-body';
      body.hidden = !isVideo;

      const mountFrame = () => {
        const iframe = document.createElement('iframe');
        iframe.className = 'md-embed-frame';
        iframe.src = parsed.embedUrl;
        iframe.title = parsed.title;
        iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups');
        // YouTube rejects no-referrer embeds with Error 153; send origin only.
        iframe.setAttribute('referrerpolicy', isYouTube ? 'strict-origin-when-cross-origin' : 'no-referrer');
        if (isYouTube || isVideo) {
          iframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');
          iframe.setAttribute('allowfullscreen', '');
        }
        iframe.setAttribute('loading', 'lazy');
        iframe.style.height = `${parsed.height}px`;
        body.hidden = false;
        body.replaceChildren(iframe);
      };

      if (isVideo) {
        actions.append(expandBtn, openLink);
        head.append(meta, actions);
        mountFrame();
        card.append(head, body);
        return card;
      }

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'md-embed-btn is-primary md-embed-run-btn';
      toggleBtn.textContent = '▶ Load';
      toggleBtn.title = 'External site — clicking Load connects to this site';

      actions.append(expandBtn, openLink, toggleBtn);
      head.append(meta, actions);

      let loaded = false;
      const setLoaded = (on) => {
        loaded = on;
        if (on) {
          mountFrame();
          toggleBtn.textContent = 'Close';
          expandBtn.hidden = false;
        } else {
          setExpanded(false);
          expandBtn.hidden = true;
          toggleBtn.textContent = '▶ Load';
          body.hidden = true;
          body.replaceChildren();
        }
      };

      toggleBtn.addEventListener('click', () => setLoaded(!loaded));
      card.append(head, body);
      return card;
    };

    const classifyBareLinkFallback = (rawUrl) => {
      try {
        const u = new URL(rawUrl);
        if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
        const host = u.hostname.replace(/^www\./i, '');
        const ytMatch =
          /(?:^|\.)youtube\.com$/i.test(u.hostname)
            ? u.pathname === '/watch'
              ? u.searchParams.get('v')
              : (u.pathname.match(/^\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]{6,20})/) || [])[1]
            : /(?:^|\.)youtu\.be$/i.test(u.hostname)
              ? (u.pathname.match(/^\/([a-zA-Z0-9_-]{6,20})/) || [])[1]
              : null;
        if (ytMatch && /^[a-zA-Z0-9_-]{6,20}$/.test(ytMatch)) {
          const isShort = /(?:^|\.)youtube\.com$/i.test(u.hostname) && /^\/shorts\//i.test(u.pathname);
          return {
            kind: 'video',
            embedUrl: `https://www.youtube-nocookie.com/embed/${ytMatch}`,
            openUrl: u.href,
            host,
            provider: 'youtube',
            isShort,
            title: isShort ? 'YouTube Short' : 'YouTube Video',
            height: isShort ? 460 : 340,
          };
        }
        if (/^(?:www\.)?vimeo\.com$/i.test(u.hostname)) {
          const vm = u.pathname.match(/^\/(\d+)/);
          if (vm) {
            return {
              kind: 'video',
              embedUrl: `https://player.vimeo.com/video/${vm[1]}`,
              openUrl: u.href,
              host,
              provider: 'vimeo',
              isShort: false,
              title: 'Vimeo Video',
              height: 340,
            };
          }
        }
        const cleanPath = decodeURIComponent(u.pathname || '').replace(/\/+$/, '');
        const segs = cleanPath.split('/').filter(Boolean);
        const last = segs.length > 0 ? segs[segs.length - 1].replace(/[-_]+/g, ' ').trim() : '';
        return {
          kind: 'link',
          openUrl: u.href,
          host,
          title: last || host,
          subtitle: cleanPath && cleanPath !== '/' ? `${host}${cleanPath}` : host,
        };
      } catch {
        return null;
      }
    };

    const buildLinkCard = (info) => {
      const card = document.createElement('a');
      card.className = 'md-link-card';
      card.href = info.openUrl;
      card.target = '_blank';
      card.rel = 'noopener noreferrer';

      const icon = document.createElement('span');
      icon.className = 'md-link-card-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = '🌐';

      const body = document.createElement('span');
      body.className = 'md-link-card-body';
      const titleEl = document.createElement('span');
      titleEl.className = 'md-link-card-title';
      titleEl.textContent = info.title || info.host;
      const subEl = document.createElement('span');
      subEl.className = 'md-link-card-sub';
      subEl.setAttribute('translate', 'no');
      subEl.textContent = info.subtitle || info.host;
      body.append(titleEl, subEl);

      const openEl = document.createElement('span');
      openEl.className = 'md-link-card-open';
      openEl.textContent = 'Open ↗';

      card.append(icon, body, openEl);
      return card;
    };

    const buildMiniAppCard = (parsed) => {
      const card = document.createElement('div');
      card.className = 'md-embed-card is-app';

      const head = document.createElement('div');
      head.className = 'md-embed-head';

      const meta = document.createElement('div');
      meta.className = 'md-embed-meta';
      const titleEl = document.createElement('div');
      titleEl.className = 'md-embed-title';
      titleEl.textContent = `⚡ ${parsed.title}`;
      const hostEl = document.createElement('div');
      hostEl.className = 'md-embed-host';
      hostEl.textContent = 'Offline · Strict sandbox';
      meta.append(titleEl, hostEl);

      const actions = document.createElement('div');
      actions.className = 'md-embed-actions';

      const sourceWrap = document.createElement('div');
      sourceWrap.className = 'md-embed-source';
      sourceWrap.hidden = true;
      const srcPre = document.createElement('pre');
      const srcCode = document.createElement('code');
      srcCode.textContent = parsed.source;
      srcPre.appendChild(srcCode);
      sourceWrap.appendChild(srcPre);

      const codeBtn = document.createElement('button');
      codeBtn.type = 'button';
      codeBtn.className = 'md-embed-btn';
      codeBtn.textContent = '</> Code';
      codeBtn.addEventListener('click', () => {
        sourceWrap.hidden = !sourceWrap.hidden;
        codeBtn.textContent = sourceWrap.hidden ? '</> Code' : 'Hide Code';
      });

      const expandBtn = document.createElement('button');
      expandBtn.type = 'button';
      expandBtn.className = 'md-embed-btn md-embed-expand-btn';
      expandBtn.hidden = true;
      expandBtn.setAttribute('aria-pressed', 'false');
      expandBtn.textContent = '⤢ Full Screen';
      const setExpanded = (on) => {
        card.classList.toggle('is-expanded', on);
        expandBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
        expandBtn.textContent = on ? '✕ Exit Full' : '⤢ Full Screen';
        if (document && document.body && document.body.classList && typeof document.querySelector === 'function') {
          document.body.classList.toggle('embed-fullscreen-open', Boolean(document.querySelector('.md-embed-card.is-expanded')));
        }
      };
      expandBtn.addEventListener('click', () => {
        setExpanded(!card.classList.contains('is-expanded'));
      });

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'md-embed-btn is-primary md-embed-run-btn';
      toggleBtn.textContent = '▶ Run';
      toggleBtn.title = 'Runs in a strict sandbox (no access to keys or messages)';

      actions.append(codeBtn, expandBtn, toggleBtn);
      head.append(meta, actions);

      const body = document.createElement('div');
      body.className = 'md-embed-body';
      body.hidden = true;

      let running = false;
      const setRunning = (on) => {
        running = on;
        if (on) {
          const iframe = document.createElement('iframe');
          iframe.className = 'md-embed-frame';
          iframe.title = parsed.title;
          // STRICT sandbox: allow-scripts ONLY (never combine with allow-same-origin!)
          iframe.setAttribute('sandbox', 'allow-scripts');
          iframe.setAttribute('referrerpolicy', 'no-referrer');
          iframe.src = SANDBOX_FRAME_URL;
          iframe.style.height = `${parsed.height}px`;
          iframe.addEventListener('load', () => {
            try {
              if (iframe.contentWindow) {
                iframe.contentWindow.postMessage({ __threadsSandbox: 'render-app', html: parsed.srcdoc }, '*');
              }
            } catch {
              // ignore
            }
          });
          body.hidden = false;
          body.replaceChildren(iframe);
          toggleBtn.textContent = '■ Stop';
          expandBtn.hidden = false;
        } else {
          setExpanded(false);
          expandBtn.hidden = true;
          toggleBtn.textContent = '▶ Run';
          body.hidden = true;
          body.replaceChildren();
        }
      };

      toggleBtn.addEventListener('click', () => setRunning(!running));
      card.append(head, sourceWrap, body);
      return card;
    };

    const JS_HIGHLIGHT_LANGS = new Set(['js', 'javascript', 'run', 'mjs', 'cjs', 'ts', 'typescript', 'jsx', 'tsx', 'json']);
    const JS_KEYWORDS = new Set([
      'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'do',
      'switch', 'case', 'break', 'continue', 'default', 'try', 'catch', 'finally',
      'throw', 'new', 'class', 'extends', 'super', 'this', 'import', 'export', 'from',
      'as', 'async', 'await', 'of', 'in', 'typeof', 'instanceof', 'delete', 'void',
      'yield', 'static', 'get', 'set',
    ]);
    const JS_LITERALS = new Set(['true', 'false', 'null', 'undefined', 'NaN', 'Infinity']);
    const JS_BUILTINS = new Set([
      'Math', 'Array', 'Object', 'Number', 'String', 'Boolean', 'Map', 'Set', 'Promise',
      'Date', 'JSON', 'RegExp', 'Error', 'console', 'Symbol', 'BigInt',
      'Float64Array', 'Int32Array', 'Uint8Array',
    ]);
    const JS_MULTI_OPS = ['===', '!==', '=>', '<=', '>=', '&&', '||', '??', '**'];
    const JS_SINGLE_OPS = new Set(['+', '-', '*', '/', '%', '=', '<', '>', '!', '?', ':']);

    const LANG_PROFILES = {
      js: {
        comment: 'slash',
        keywords: JS_KEYWORDS,
        literals: JS_LITERALS,
        builtins: JS_BUILTINS,
      },
      py: {
        comment: 'hash',
        keywords: new Set([
          'def', 'class', 'return', 'if', 'elif', 'else', 'for', 'while', 'break', 'continue',
          'pass', 'import', 'from', 'as', 'try', 'except', 'finally', 'raise', 'with', 'yield',
          'lambda', 'and', 'or', 'not', 'in', 'is', 'async', 'await', 'global', 'nonlocal',
        ]),
        literals: new Set(['True', 'False', 'None']),
        builtins: new Set(['print', 'len', 'range', 'list', 'dict', 'set', 'tuple', 'int', 'float', 'str', 'bool', 'sum', 'min', 'max', 'abs', 'enumerate', 'zip', 'map', 'filter', 'sorted', 'np', 'pd', 'torch', 'self']),
      },
      sh: {
        comment: 'hash',
        keywords: new Set([
          'if', 'then', 'elif', 'else', 'fi', 'for', 'do', 'done', 'while', 'case', 'esac',
          'function', 'return', 'exit', 'export', 'local', 'source', 'in', 'echo', 'cd', 'ls',
          'cat', 'grep', 'sed', 'awk', 'curl', 'git', 'node', 'npm', 'python', 'python3', 'pip',
        ]),
        literals: new Set(['true', 'false']),
        builtins: new Set([]),
      },
      sql: {
        comment: 'dash',
        keywords: new Set([
          'SELECT', 'FROM', 'WHERE', 'JOIN', 'INNER', 'LEFT', 'RIGHT', 'FULL', 'OUTER', 'ON',
          'GROUP', 'BY', 'ORDER', 'HAVING', 'LIMIT', 'OFFSET', 'INSERT', 'INTO', 'VALUES',
          'UPDATE', 'SET', 'DELETE', 'CREATE', 'TABLE', 'ALTER', 'DROP', 'INDEX', 'AS', 'AND',
          'OR', 'NOT', 'IN', 'IS', 'DISTINCT', 'UNION', 'ALL', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END',
          'select', 'from', 'where', 'join', 'inner', 'left', 'right', 'full', 'outer', 'on',
          'group', 'by', 'order', 'having', 'limit', 'offset', 'insert', 'into', 'values',
          'update', 'set', 'delete', 'create', 'table', 'alter', 'drop', 'index', 'as', 'and',
          'or', 'not', 'in', 'is', 'distinct', 'union', 'all', 'case', 'when', 'then', 'else', 'end',
        ]),
        literals: new Set(['NULL', 'TRUE', 'FALSE', 'null', 'true', 'false']),
        builtins: new Set(['COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'COALESCE', 'count', 'sum', 'avg', 'min', 'max', 'coalesce']),
      },
    };

    const resolveHighlightProfile = (lang) => {
      const l = String(lang || '').toLowerCase();
      if (['js', 'javascript', 'run', 'mjs', 'cjs', 'ts', 'typescript', 'jsx', 'tsx', 'json', 'jsonc', 'css'].includes(l)) return LANG_PROFILES.js;
      if (['py', 'python'].includes(l)) return LANG_PROFILES.py;
      if (['sh', 'bash', 'zsh', 'shell'].includes(l)) return LANG_PROFILES.sh;
      if (l === 'sql') return LANG_PROFILES.sql;
      return null;
    };

    const renderHtmlHighlightedCode = (codeEl, source) => {
      const src = String(source || '');
      const len = src.length;
      let i = 0;
      let plainBuf = '';
      const flushPlain = () => {
        if (!plainBuf) return;
        codeEl.appendChild(document.createTextNode(plainBuf));
        plainBuf = '';
      };
      const pushTok = (cls, tok) => {
        flushPlain();
        const span = document.createElement('span');
        span.className = cls;
        span.textContent = tok;
        codeEl.appendChild(span);
      };
      while (i < len) {
        if (src.startsWith('<!--', i)) {
          const end = src.indexOf('-->', i + 4);
          const j = end === -1 ? len : end + 3;
          pushTok('tok-comment', src.slice(i, j));
          i = j;
          continue;
        }
        if (src[i] === '<' && i + 1 < len && /[a-zA-Z/!?]/.test(src[i + 1])) {
          let j = i + 1;
          if (src[j] === '/' || src[j] === '!' || src[j] === '?') j += 1;
          while (j < len && /[a-zA-Z0-9_:-]/.test(src[j])) j += 1;
          pushTok('tok-keyword', src.slice(i, j));
          i = j;
          while (i < len && src[i] !== '>') {
            if (/\s/.test(src[i])) {
              plainBuf += src[i++];
            } else if (src[i] === '/' && src[i + 1] === '>') {
              break;
            } else if (src[i] === '"' || src[i] === "'") {
              const q = src[i];
              let k = i + 1;
              while (k < len && src[k] !== q) k += 1;
              if (k < len) k += 1;
              pushTok('tok-string', src.slice(i, k));
              i = k;
            } else if (/[a-zA-Z_:@]/.test(src[i])) {
              let k = i + 1;
              while (k < len && /[a-zA-Z0-9_.:@-]/.test(src[k])) k += 1;
              pushTok('tok-prop', src.slice(i, k));
              i = k;
            } else {
              plainBuf += src[i++];
            }
          }
          if (src.startsWith('/>', i)) {
            pushTok('tok-keyword', '/>');
            i += 2;
          } else if (src[i] === '>') {
            pushTok('tok-keyword', '>');
            i += 1;
          }
          continue;
        }
        plainBuf += src[i++];
      }
      flushPlain();
    };

    const renderHighlightedCode = (codeEl, source, lang = 'js') => {
      const l = String(lang || '').toLowerCase();
      if (['html', 'htm', 'xml', 'svg'].includes(l)) {
        renderHtmlHighlightedCode(codeEl, source);
        return;
      }
      const profile = resolveHighlightProfile(lang);
      if (!profile) {
        codeEl.textContent = String(source || '');
        return;
      }
      const src = String(source || '');
      const len = src.length;
      let i = 0;
      let plainBuf = '';
      const flushPlain = () => {
        if (!plainBuf) return;
        codeEl.appendChild(document.createTextNode(plainBuf));
        plainBuf = '';
      };
      const pushTok = (cls, tok) => {
        flushPlain();
        const span = document.createElement('span');
        span.className = cls;
        span.textContent = tok;
        codeEl.appendChild(span);
      };
      const isIdentStart = (ch) => {
        const c = ch.charCodeAt(0);
        return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36;
      };
      const isIdentPart = (ch) => {
        const c = ch.charCodeAt(0);
        return isIdentStart(ch) || (c >= 48 && c <= 57);
      };
      const isDigit = (ch) => {
        const c = ch.charCodeAt(0);
        return c >= 48 && c <= 57;
      };

      let prevNonWs = '';
      while (i < len) {
        const ch = src[i];
        const next = i + 1 < len ? src[i + 1] : '';

        if (profile.comment === 'slash' && ch === '/' && next === '/') {
          let j = i + 2;
          while (j < len && src[j] !== '\n') j += 1;
          pushTok('tok-comment', src.slice(i, j));
          i = j;
          continue;
        }
        if (profile.comment === 'slash' && ch === '/' && next === '*') {
          let j = i + 2;
          while (j + 1 < len && !(src[j] === '*' && src[j + 1] === '/')) j += 1;
          j = j + 1 < len ? j + 2 : len;
          pushTok('tok-comment', src.slice(i, j));
          i = j;
          continue;
        }
        if (profile.comment === 'hash' && ch === '#') {
          let j = i + 1;
          while (j < len && src[j] !== '\n') j += 1;
          pushTok('tok-comment', src.slice(i, j));
          i = j;
          continue;
        }
        if (profile.comment === 'dash' && ch === '-' && next === '-') {
          let j = i + 2;
          while (j < len && src[j] !== '\n') j += 1;
          pushTok('tok-comment', src.slice(i, j));
          i = j;
          continue;
        }
        if (ch === "'" || ch === '"' || ch === '`') {
          const quote = ch;
          let j = i + 1;
          while (j < len) {
            if (src[j] === '\\' && j + 1 < len) {
              j += 2;
              continue;
            }
            if (src[j] === quote) {
              j += 1;
              break;
            }
            j += 1;
          }
          pushTok('tok-string', src.slice(i, j));
          prevNonWs = quote;
          i = j;
          continue;
        }
        if (isDigit(ch) || (ch === '.' && next && isDigit(next))) {
          let j = i;
          if (ch === '0' && (next === 'x' || next === 'X' || next === 'b' || next === 'B' || next === 'o' || next === 'O')) {
            j += 2;
            while (j < len && /[0-9a-fA-F_]/.test(src[j])) j += 1;
          } else {
            while (j < len && (isDigit(src[j]) || src[j] === '_')) j += 1;
            if (j < len && src[j] === '.' && j + 1 < len && isDigit(src[j + 1])) {
              j += 1;
              while (j < len && (isDigit(src[j]) || src[j] === '_')) j += 1;
            }
            if (j < len && (src[j] === 'e' || src[j] === 'E')) {
              let k = j + 1;
              if (k < len && (src[k] === '+' || src[k] === '-')) k += 1;
              if (k < len && isDigit(src[k])) {
                j = k;
                while (j < len && (isDigit(src[j]) || src[j] === '_')) j += 1;
              }
            }
          }
          if (j < len && src[j] === 'n') j += 1;
          pushTok('tok-number', src.slice(i, j));
          prevNonWs = '0';
          i = j;
          continue;
        }
        if (isIdentStart(ch)) {
          let j = i + 1;
          while (j < len && isIdentPart(src[j])) j += 1;
          const word = src.slice(i, j);
          let k = j;
          while (k < len && (src[k] === ' ' || src[k] === '\t')) k += 1;
          const followedByParen = k < len && src[k] === '(';
          const afterDot = prevNonWs === '.';
          if (afterDot && followedByParen) {
            pushTok('tok-fn', word);
          } else if (afterDot) {
            pushTok('tok-prop', word);
          } else if (profile.keywords.has(word)) {
            pushTok('tok-keyword', word);
          } else if (profile.literals.has(word)) {
            pushTok('tok-literal', word);
          } else if (profile.builtins.has(word)) {
            pushTok('tok-builtin', word);
          } else if (followedByParen) {
            pushTok('tok-fn', word);
          } else {
            plainBuf += word;
          }
          prevNonWs = word[word.length - 1];
          i = j;
          continue;
        }
        let matchedOp = '';
        for (const op of JS_MULTI_OPS) {
          if (src.startsWith(op, i)) {
            matchedOp = op;
            break;
          }
        }
        if (matchedOp) {
          pushTok('tok-op', matchedOp);
          prevNonWs = matchedOp[matchedOp.length - 1];
          i += matchedOp.length;
          continue;
        }
        if (JS_SINGLE_OPS.has(ch)) {
          pushTok('tok-op', ch);
          prevNonWs = ch;
          i += 1;
          continue;
        }
        plainBuf += ch;
        if (ch !== ' ' && ch !== '\t' && ch !== '\n' && ch !== '\r') prevNonWs = ch;
        i += 1;
      }
      flushPlain();
    };

    const renderJsHighlightedCode = (codeEl, source) => renderHighlightedCode(codeEl, source, 'js');

    const buildStaticCodeBlock = (codeText, lang) => {
      const wrap = document.createElement('div');
      wrap.className = 'md-code-cell md-code-block';

      const head = document.createElement('div');
      head.className = 'md-code-cell-head';

      const langBadge = document.createElement('span');
      langBadge.className = 'md-code-lang';
      langBadge.textContent = (lang || 'CODE').toUpperCase();

      const actions = document.createElement('div');
      actions.className = 'md-code-actions';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'md-code-btn md-code-copy-btn';
      copyBtn.textContent = 'Copy';
      copyBtn.addEventListener('click', () => {
        if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(codeText).then(() => {
            copyBtn.textContent = 'Copied';
            setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1400);
          }).catch(() => {});
        }
      });

      actions.appendChild(copyBtn);
      head.append(langBadge, actions);

      const code = document.createElement('code');
      renderHighlightedCode(code, codeText, lang);
      const pre = document.createElement('pre');
      pre.appendChild(code);

      wrap.append(head, pre);
      return wrap;
    };

    const buildCodeCell = (codeText, lang) => {
      const cell = document.createElement('div');
      cell.className = 'md-code-cell';

      const head = document.createElement('div');
      head.className = 'md-code-cell-head';

      const langBadge = document.createElement('span');
      langBadge.className = 'md-code-lang';
      langBadge.textContent = lang === 'javascript' ? 'JS' : (lang || 'JS').toUpperCase();

      const actions = document.createElement('div');
      actions.className = 'md-code-actions';

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'md-code-btn';
      copyBtn.textContent = 'Copy';
      copyBtn.addEventListener('click', () => {
        if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(codeText).then(() => {
            copyBtn.textContent = 'Copied';
            setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1400);
          }).catch(() => {});
        }
      });

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'md-code-btn md-code-clear-btn';
      clearBtn.textContent = 'Clear';
      clearBtn.hidden = true;

      const runBtn = document.createElement('button');
      runBtn.type = 'button';
      runBtn.className = 'md-code-btn is-primary md-code-run-btn';
      runBtn.textContent = '▶ Run';
      runBtn.title = 'Runs offline in a strict sandbox (no access to keys, messages, or network)';

      actions.append(copyBtn, clearBtn, runBtn);
      head.append(langBadge, actions);

      const code = document.createElement('code');
      renderJsHighlightedCode(code, codeText);
      const pre = document.createElement('pre');
      pre.appendChild(code);

      const outputEl = document.createElement('div');
      outputEl.className = 'md-code-output';
      outputEl.hidden = true;

      const runnerHost = document.createElement('div');
      runnerHost.className = 'md-code-runner-host';
      runnerHost.hidden = true;

      let activeCleanup = null;
      const stopRun = (stoppedMsg) => {
        if (activeCleanup) {
          const fn = activeCleanup;
          activeCleanup = null;
          fn();
        }
        runBtn.textContent = '▶ Run';
        if (stoppedMsg) {
          outputEl.replaceChildren();
          const line = document.createElement('div');
          line.className = 'md-code-out-err';
          line.textContent = stoppedMsg;
          outputEl.appendChild(line);
          outputEl.hidden = false;
          clearBtn.hidden = false;
        }
      };

      clearBtn.addEventListener('click', () => {
        stopRun('');
        outputEl.replaceChildren();
        outputEl.hidden = true;
        clearBtn.hidden = true;
      });

      runBtn.addEventListener('click', () => {
        if (activeCleanup) {
          stopRun('Stopped');
          return;
        }
        if (typeof window === 'undefined' || typeof document === 'undefined') return;
        const runId = `code-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const iframe = document.createElement('iframe');
        iframe.title = 'Code cell sandbox';
        // STRICT sandbox: allow-scripts ONLY (no allow-same-origin, dedicated sandbox-frame CSP blocks network!)
        iframe.setAttribute('sandbox', 'allow-scripts');
        iframe.setAttribute('referrerpolicy', 'no-referrer');
        iframe.src = SANDBOX_FRAME_URL;
        iframe.hidden = true;
        iframe.addEventListener('load', () => {
          try {
            if (iframe.contentWindow) {
              iframe.contentWindow.postMessage({ __threadsSandbox: 'run-code', runId, code: codeText }, '*');
            }
          } catch {
            // ignore
          }
        });

        const onMsg = (ev) => {
          if (ev.source !== iframe.contentWindow) return;
          const d = ev.data;
          if (!d || d.__threadsCodeRun !== runId) return;
          stopRun('');
          outputEl.replaceChildren();
          const logs = Array.isArray(d.logs) ? d.logs : [];
          for (const entry of logs) {
            const line = document.createElement('div');
            line.className =
              entry.level === 'error'
                ? 'md-code-out-line is-err'
                : entry.level === 'warn'
                  ? 'md-code-out-line is-warn'
                  : 'md-code-out-line';
            line.textContent = String(entry.text ?? '');
            outputEl.appendChild(line);
          }
          if (d.status === 'error') {
            const errEl = document.createElement('div');
            errEl.className = 'md-code-out-err';
            errEl.textContent = String(d.error || 'Runtime error');
            outputEl.appendChild(errEl);
          } else if (d.hasResult) {
            const resEl = document.createElement('div');
            resEl.className = 'md-code-out-result';
            resEl.textContent = `Out: ${String(d.result ?? '')}`;
            outputEl.appendChild(resEl);
          } else if (logs.length === 0) {
            const emptyEl = document.createElement('div');
            emptyEl.className = 'md-code-out-meta';
            emptyEl.textContent = '(no output)';
            outputEl.appendChild(emptyEl);
          }
          const metaEl = document.createElement('div');
          metaEl.className = 'md-code-out-meta';
          metaEl.textContent = `Done in ${Number(d.ms) || 0} ms`;
          outputEl.appendChild(metaEl);
          outputEl.hidden = false;
          clearBtn.hidden = false;
        };

        const timer = setTimeout(() => {
          stopRun('Error: Execution timed out (4s limit)');
        }, 4000);

        activeCleanup = () => {
          clearTimeout(timer);
          window.removeEventListener('message', onMsg);
          runnerHost.replaceChildren();
        };

        window.addEventListener('message', onMsg);
        runnerHost.replaceChildren(iframe);
        runBtn.textContent = '■ Stop';
      });

      cell.append(head, pre, outputEl, runnerHost);
      return cell;
    };

    const tokenizeBlocks = (src) => {
      const rawLines = src.split('\n');
      const tokens = [];
      let textBuf = [];
      const flushText = () => {
        if (textBuf.length > 0) {
          tokens.push({ type: 'text', text: textBuf.join('\n') });
          textBuf = [];
        }
      };
      for (let li = 0; li < rawLines.length; li += 1) {
        const line = rawLines[li];
        const fenceOpen = line.match(/^([ \t]*)(`{3,})([^\n]*)$/);
        if (fenceOpen) {
          flushText();
          const leadLen = fenceOpen[1].length;
          const marker = fenceOpen[2];
          const lang = String(fenceOpen[3] || '').trim().toLowerCase();
          const closeRe = new RegExp(`^\\s*\`{${marker.length},}\\s*$`);
          const stripLead = (l) => {
            if (leadLen === 0) return l;
            let k = 0;
            while (k < leadLen && k < l.length && (l[k] === ' ' || l[k] === '\t')) k += 1;
            return l.slice(k);
          };
          const bodyLines = [];
          li += 1;
          while (li < rawLines.length && !closeRe.test(rawLines[li])) {
            bodyLines.push(stripLead(rawLines[li]));
            li += 1;
          }
          tokens.push({ type: 'fence', lang, code: bodyLines.join('\n') });
          continue;
        }
        const containerOpen = line.match(/^:::(details|solution|cards|steps|rubric)(?:\s+(.*))?$/i);
        if (containerOpen) {
          flushText();
          const kind = containerOpen[1].toLowerCase();
          const title = String(containerOpen[2] || '').trim();
          const bodyLines = [];
          let innerFenceLen = 0;
          li += 1;
          while (li < rawLines.length) {
            const cur = rawLines[li];
            const fm = cur.match(/^\s*(`{3,})/);
            if (fm) {
              if (innerFenceLen === 0) innerFenceLen = fm[1].length;
              else if (fm[1].length >= innerFenceLen && /^\s*$/.test(cur.trimStart().slice(fm[1].length))) innerFenceLen = 0;
            }
            if (innerFenceLen === 0 && /^:::\s*$/.test(cur)) break;
            bodyLines.push(cur);
            li += 1;
          }
          tokens.push({ type: kind, title, body: bodyLines.join('\n') });
          continue;
        }
        const trimmedLine = line.trim();
        if (
          (trimmedLine.startsWith('$$') && trimmedLine.endsWith('$$') && trimmedLine.length > 4) ||
          (trimmedLine.startsWith('\\[') && trimmedLine.endsWith('\\]') && trimmedLine.length > 4)
        ) {
          flushText();
          tokens.push({ type: 'math', tex: trimmedLine.slice(2, -2) });
          continue;
        }
        if (trimmedLine === '$$' || trimmedLine === '\\[') {
          flushText();
          const endTok = trimmedLine === '$$' ? '$$' : '\\]';
          const mathLines = [];
          li += 1;
          while (li < rawLines.length && rawLines[li].trim() !== endTok) {
            mathLines.push(rawLines[li]);
            li += 1;
          }
          tokens.push({ type: 'math', tex: mathLines.join('\n') });
          continue;
        }
        textBuf.push(line);
      }
      flushText();
      return tokens;
    };

    const parseMiniAppFallback = (rawCode) => {
      const src = String(rawCode || '');
      const titleMatch = src.match(/<!--\s*title\s*:\s*([^>]{1,60}?)\s*-->/i);
      const heightMatch = src.match(/<!--\s*height\s*:\s*(\d{2,4})\s*-->/i);
      const rawH = heightMatch ? Number(heightMatch[1]) : 360;
      const height = Math.max(160, Math.min(900, Number.isFinite(rawH) ? rawH : 360));
      return {
        title: titleMatch ? titleMatch[1].trim() : 'Mini-App',
        height,
        srcdoc: src,
        source: src,
      };
    };

    const extractFootnotes = (src) => {
      const lines = src.split('\n');
      const kept = [];
      let fenceLen = 0;
      for (const line of lines) {
        const fm = line.match(/^(`{3,})/);
        if (fm) {
          if (fenceLen === 0) fenceLen = fm[1].length;
          else if (fm[1].length >= fenceLen && /^\s*$/.test(line.slice(fm[1].length))) fenceLen = 0;
          kept.push(line);
          continue;
        }
        if (fenceLen === 0) {
          const fnMatch = line.match(/^\[\^([a-zA-Z0-9_-]+)\]:\s*(.+)$/);
          if (fnMatch) {
            renderState.footnotes.set(fnMatch[1], fnMatch[2].trim());
            continue;
          }
        }
        kept.push(line);
      }
      return kept.join('\n');
    };

    let normalized = String(text || '')
      .replace(/\r\n?/g, '\n')
      .replace(/\\\\([\[\]()])/g, '\\$1');
    if (!renderOpts._nested) {
      normalized = extractFootnotes(normalized);
    }
    const blockTokens = tokenizeBlocks(normalized);
    let prevWasText = false;
    for (const blk of blockTokens) {
      if (blk.type === 'details' || blk.type === 'solution') {
        const isSolution = blk.type === 'solution';
        const detailsEl = document.createElement('details');
        detailsEl.className = isSolution ? 'md-details md-solution' : 'md-details';
        const sumEl = document.createElement('summary');
        sumEl.className = 'md-details-summary';
        sumEl.textContent = isSolution
          ? (blk.title ? `✓ Worked Solution — ${blk.title}` : '✓ Worked Solution')
          : (blk.title || 'Details');
        const bodyEl = document.createElement('div');
        bodyEl.className = 'md-details-body';
        renderMarkdown(bodyEl, blk.body, { ...renderOpts, _state: renderState, _nested: true });
        detailsEl.append(sumEl, bodyEl);
        container.appendChild(detailsEl);
        prevWasText = false;
        continue;
      }
      if (blk.type === 'cards') {
        const pairs = blk.body
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => l.includes('::'))
          .map((l) => {
            const idxSep = l.indexOf('::');
            return {
              front: l.slice(0, idxSep).trim(),
              back: l.slice(idxSep + 2).trim(),
            };
          })
          .filter((p) => p.front && p.back);
        if (pairs.length === 0) {
          renderMarkdown(container, blk.body, { ...renderOpts, _state: renderState, _nested: true });
          prevWasText = false;
          continue;
        }
        const deck = pairs.slice();
        let curIdx = 0;
        let flipped = false;

        const wrap = document.createElement('div');
        wrap.className = 'md-cards';

        const head = document.createElement('div');
        head.className = 'md-cards-head';
        const titleEl = document.createElement('span');
        titleEl.className = 'md-cards-title';
        titleEl.textContent = `⚡ ${blk.title || 'Flashcards'}`;
        const rightMeta = document.createElement('div');
        rightMeta.className = 'md-cards-meta';
        const counterEl = document.createElement('span');
        counterEl.className = 'md-cards-counter';
        const shuffleBtn = document.createElement('button');
        shuffleBtn.type = 'button';
        shuffleBtn.className = 'md-cards-btn md-cards-shuffle-btn';
        shuffleBtn.textContent = 'Shuffle';
        rightMeta.append(counterEl, shuffleBtn);
        head.append(titleEl, rightMeta);

        const stage = document.createElement('button');
        stage.type = 'button';
        stage.className = 'md-cards-stage';
        const sideLbl = document.createElement('span');
        sideLbl.className = 'md-cards-side-label';
        const contentEl = document.createElement('span');
        contentEl.className = 'md-cards-content';
        stage.append(sideLbl, contentEl);

        const controls = document.createElement('div');
        controls.className = 'md-cards-controls';
        const prevBtn = document.createElement('button');
        prevBtn.type = 'button';
        prevBtn.className = 'md-cards-btn md-cards-prev-btn';
        prevBtn.textContent = '← Prev';
        const flipBtn = document.createElement('button');
        flipBtn.type = 'button';
        flipBtn.className = 'md-cards-btn is-primary md-cards-flip-btn';
        flipBtn.textContent = 'Flip';
        const nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.className = 'md-cards-btn md-cards-next-btn';
        nextBtn.textContent = 'Next →';
        controls.append(prevBtn, flipBtn, nextBtn);

        const paintCard = () => {
          const card = deck[curIdx] || deck[0];
          counterEl.textContent = `${curIdx + 1} / ${deck.length}`;
          sideLbl.textContent = flipped ? 'Back' : 'Front';
          if (flipped) stage.classList.add('is-flipped');
          else stage.classList.remove('is-flipped');
          stage.setAttribute('aria-pressed', flipped ? 'true' : 'false');
          contentEl.replaceChildren();
          appendInline(contentEl, flipped ? card.back : card.front);
        };
        const doFlip = () => { flipped = !flipped; paintCard(); };
        stage.addEventListener('click', doFlip);
        flipBtn.addEventListener('click', doFlip);
        prevBtn.addEventListener('click', () => {
          curIdx = (curIdx - 1 + deck.length) % deck.length;
          flipped = false;
          paintCard();
        });
        nextBtn.addEventListener('click', () => {
          curIdx = (curIdx + 1) % deck.length;
          flipped = false;
          paintCard();
        });
        shuffleBtn.addEventListener('click', () => {
          for (let i = deck.length - 1; i > 0; i -= 1) {
            const j = Math.floor(Math.random() * (i + 1));
            const tmp = deck[i];
            deck[i] = deck[j];
            deck[j] = tmp;
          }
          curIdx = 0;
          flipped = false;
          paintCard();
        });

        paintCard();
        wrap.append(head, stage, controls);
        container.appendChild(wrap);
        prevWasText = false;
        continue;
      }
      if (blk.type === 'steps') {
        const stepLines = blk.body.split('\n');
        const hasMarkers = stepLines.some((l) => /^(?:\d+\.|[-*])\s+/.test(l.trim()));
        const steps = [];
        if (hasMarkers) {
          let cur = null;
          for (const sl of stepLines) {
            const m = sl.match(/^\s*(?:\d+\.|[-*])\s+(.*)$/);
            if (m) {
              if (cur && cur.length > 0) steps.push(cur.join('\n').trim());
              cur = [m[1]];
            } else if (cur) {
              cur.push(sl);
            }
          }
          if (cur && cur.length > 0) steps.push(cur.join('\n').trim());
        } else {
          for (const chunk of blk.body.split(/\n\s*\n/)) {
            if (chunk.trim()) steps.push(chunk.trim());
          }
        }
        const validSteps = steps.filter(Boolean);
        if (validSteps.length === 0) continue;

        let shownCount = 1;
        const wrap = document.createElement('div');
        wrap.className = 'md-steps';

        const head = document.createElement('div');
        head.className = 'md-steps-head';
        const titleEl = document.createElement('span');
        titleEl.className = 'md-steps-title';
        titleEl.textContent = `🧭 ${blk.title || 'Step-by-Step'}`;
        const progressEl = document.createElement('span');
        progressEl.className = 'md-steps-progress';
        head.append(titleEl, progressEl);

        const list = document.createElement('ol');
        list.className = 'md-steps-list';
        const stepEls = validSteps.map((stepMd) => {
          const li = document.createElement('li');
          li.className = 'md-steps-item';
          renderMarkdown(li, stepMd, { ...renderOpts, _state: renderState, _nested: true });
          list.appendChild(li);
          return li;
        });

        const controls = document.createElement('div');
        controls.className = 'md-steps-controls';
        const nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.className = 'md-cards-btn is-primary md-steps-next-btn';
        nextBtn.textContent = 'Next Step →';
        const allBtn = document.createElement('button');
        allBtn.type = 'button';
        allBtn.className = 'md-cards-btn md-steps-all-btn';
        allBtn.textContent = 'Show All';
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'md-cards-btn md-steps-reset-btn';
        resetBtn.textContent = 'Reset';
        controls.append(nextBtn, allBtn, resetBtn);

        const paintSteps = () => {
          stepEls.forEach((el, idx) => { el.hidden = idx >= shownCount; });
          progressEl.textContent = `Step ${Math.min(shownCount, stepEls.length)} of ${stepEls.length}`;
          nextBtn.disabled = shownCount >= stepEls.length;
          allBtn.hidden = shownCount >= stepEls.length;
        };
        nextBtn.addEventListener('click', () => {
          if (shownCount < stepEls.length) shownCount += 1;
          paintSteps();
        });
        allBtn.addEventListener('click', () => {
          shownCount = stepEls.length;
          paintSteps();
        });
        resetBtn.addEventListener('click', () => {
          shownCount = 1;
          paintSteps();
        });

        paintSteps();
        wrap.append(head, list, controls);
        container.appendChild(wrap);
        prevWasText = false;
        continue;
      }
      if (blk.type === 'rubric') {
        const items = [];
        for (const rawLine of blk.body.split('\n')) {
          const m = rawLine.trim().match(/^[-*]\s+(?:\[([ xX])\]\s+)?(.+)$/);
          if (!m) continue;
          const label = m[2].trim();
          const ptMatch = label.match(/\((\d+(?:\.\d+)?)\s*(?:pts?|points?)\)/i);
          items.push({
            checked: Boolean(m[1] && m[1].toLowerCase() === 'x'),
            label,
            points: ptMatch ? Number(ptMatch[1]) : 0,
          });
        }
        if (items.length === 0) continue;
        const maxPts = items.reduce((s, it) => s + it.points, 0);

        const wrap = document.createElement('div');
        wrap.className = 'md-rubric';
        const head = document.createElement('div');
        head.className = 'md-rubric-head';
        const titleEl = document.createElement('span');
        titleEl.className = 'md-rubric-title';
        titleEl.textContent = `📋 ${blk.title || 'Grading Rubric'}`;
        const totalEl = document.createElement('span');
        totalEl.className = 'md-rubric-total';
        head.append(titleEl, totalEl);

        const list = document.createElement('ul');
        list.className = 'md-rubric-list';
        const fmtPts = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
        const updateTotal = () => {
          const earned = items.reduce((s, it) => s + (it.checked ? it.points : 0), 0);
          totalEl.textContent = maxPts > 0
            ? `Earned: ${fmtPts(earned)} / ${fmtPts(maxPts)} pts`
            : `${items.filter((it) => it.checked).length} / ${items.length} checked`;
        };
        for (const it of items) {
          const li = document.createElement('li');
          li.className = 'md-rubric-item';
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.checked = it.checked;
          cb.addEventListener('change', (ev) => {
            if (ev && ev.stopPropagation) ev.stopPropagation();
            it.checked = cb.checked;
            updateTotal();
          });
          li.appendChild(cb);
          li.appendChild(document.createTextNode(' '));
          appendInline(li, it.label);
          list.appendChild(li);
        }
        updateTotal();
        wrap.append(head, list);
        container.appendChild(wrap);
        prevWasText = false;
        continue;
      }
      if (blk.type === 'fence') {
        const lang = blk.lang;
        const codeText = blk.code;
        if (lang === 'embed') {
          const parsedEmbed =
            typeof window !== 'undefined' && window.ThreadsDomain && window.ThreadsDomain.parseEmbedBlock
              ? window.ThreadsDomain.parseEmbedBlock(codeText)
              : buildEmbedFallback(codeText);
          if (parsedEmbed) {
            container.appendChild(buildWebsiteEmbedCard(parsedEmbed));
          } else {
            container.appendChild(buildStaticCodeBlock(codeText, lang));
          }
        } else if (lang === 'app' || lang === 'html-app') {
          const parsedApp =
            typeof window !== 'undefined' && window.ThreadsDomain && window.ThreadsDomain.parseMiniAppBlock
              ? window.ThreadsDomain.parseMiniAppBlock(codeText)
              : parseMiniAppFallback(codeText);
          container.appendChild(buildMiniAppCard(parsedApp));
        } else if (lang === 'js' || lang === 'javascript' || lang === 'run') {
          container.appendChild(buildCodeCell(codeText, lang));
        } else if (lang === 'mermaid') {
          const code = document.createElement('code');
          code.textContent = codeText;
          const pre = document.createElement('pre');
          pre.appendChild(code);
          const wrap = document.createElement('div');
          wrap.className = 'md-mermaid';
          wrap.appendChild(pre);
          container.appendChild(wrap);
          if (typeof window !== 'undefined' && typeof document !== 'undefined') {
            if (!window.__threadsMermaidLoad) {
              window.__threadsMermaidLoad = new Promise((resolve, reject) => {
                if (window.mermaid) return resolve(window.mermaid);
                const s = document.createElement('script');
                s.src = 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js';
                s.async = true;
                s.onload = () => (window.mermaid ? resolve(window.mermaid) : reject(new Error('mermaid missing')));
                s.onerror = () => {
                  window.__threadsMermaidLoad = null;
                  reject(new Error('mermaid load failed'));
                };
                document.head.appendChild(s);
              });
            }
            const renderQueued = () =>
              window.__threadsMermaidLoad
                .then((mmd) => {
                  const isDark =
                    document.documentElement.getAttribute('data-theme') === 'dark' ||
                    (!document.documentElement.getAttribute('data-theme') &&
                      window.matchMedia &&
                      window.matchMedia('(prefers-color-scheme: dark)').matches);
                  mmd.initialize({
                    startOnLoad: false,
                    securityLevel: 'strict',
                    theme: isDark ? 'dark' : 'default',
                    htmlLabels: false,
                    flowchart: { htmlLabels: false },
                  });
                  const id = 'mmd-' + Math.random().toString(36).slice(2, 10);
                  return mmd.render(id, codeText);
                })
                .then((res) => {
                  if (!res || !res.svg || typeof DOMParser === 'undefined') return;
                  const normalizedSvg = String(res.svg).replace(/<br\s*>/gi, '<br/>');
                  const parser = new DOMParser();
                  let svgEl = null;
                  const xmlDoc = parser.parseFromString(normalizedSvg, 'image/svg+xml');
                  if (!xmlDoc.querySelector('parsererror') && xmlDoc.documentElement && String(xmlDoc.documentElement.tagName).toLowerCase() === 'svg') {
                    svgEl = xmlDoc.documentElement;
                  } else {
                    const htmlDoc = parser.parseFromString(normalizedSvg, 'text/html');
                    const candidate = htmlDoc.querySelector('svg');
                    if (candidate) {
                      candidate.querySelectorAll('script').forEach((n) => n.remove());
                      candidate.querySelectorAll('*').forEach((el) => {
                        for (const attr of Array.from(el.attributes || [])) {
                          if (/^on/i.test(attr.name)) el.removeAttribute(attr.name);
                        }
                      });
                      svgEl = candidate;
                    }
                  }
                  if (!svgEl) return;
                  wrap.replaceChildren(document.importNode(svgEl, true));
                })
                .catch(() => {
                  // Keep readable Mermaid source fallback when offline or syntax invalid
                });
            window.__threadsMermaidQueue = (window.__threadsMermaidQueue || Promise.resolve())
              .then(renderQueued, renderQueued)
              .catch(() => {});
          }
        } else {
          container.appendChild(buildStaticCodeBlock(codeText, lang));
        }
        prevWasText = false;
        continue;
      }
      if (blk.type === 'math') {
        container.appendChild(renderTex(blk.tex, true));
        prevWasText = false;
        continue;
      }
      const lines = blk.text.split('\n');
      const nextNonEmptyIdx = (arr, from) => {
        let p = from;
        while (p < arr.length && !arr[p].trim()) p += 1;
        return p;
      };
      let listStack = [];
      let bqEl = null;
      let bqBodyStarted = false;
      for (let idx = 0; idx < lines.length; idx++) {
        const line = lines[idx];
        const trimmed = line.trim();
        if (
          trimmed.includes('|') &&
          idx + 1 < lines.length &&
          /^\|?[\s:-]+\|[\s|:-]*$/.test(lines[idx + 1].trim())
        ) {
          listStack = []; bqEl = null;
          const alignCells = parseTableRow(lines[idx + 1]).map((c) => {
            if (/^:-+:$/.test(c)) return 'center';
            if (/^-+:$/.test(c)) return 'right';
            if (/^:-+$/.test(c)) return 'left';
            return '';
          });
          const tbl = document.createElement('table');
          const thead = document.createElement('thead');
          const htr = document.createElement('tr');
          parseTableRow(line).forEach((cell, ci) => {
            const th = document.createElement('th');
            if (alignCells[ci]) th.style.textAlign = alignCells[ci];
            appendInline(th, cell);
            htr.appendChild(th);
          });
          thead.appendChild(htr);
          tbl.appendChild(thead);
          const tbody = document.createElement('tbody');
          idx += 2;
          while (idx < lines.length && lines[idx].trim().includes('|')) {
            const tr = document.createElement('tr');
            parseTableRow(lines[idx]).forEach((cell, ci) => {
              const td = document.createElement('td');
              if (alignCells[ci]) td.style.textAlign = alignCells[ci];
              appendInline(td, cell);
              tr.appendChild(td);
            });
            tbody.appendChild(tr);
            idx++;
          }
          idx--;
          tbl.appendChild(tbody);
          container.appendChild(tbl);
          prevWasText = false;
          continue;
        }
        const embedLineMatch = trimmed.match(/^\[embed(?::([^\]]+))?\]\((https?:\/\/[^\s)]+)\)$/i);
        if (embedLineMatch) {
          listStack = []; bqEl = null;
          const customTitle = (embedLineMatch[1] || '').trim();
          const url = embedLineMatch[2];
          const parsedEmbed =
            typeof window !== 'undefined' && window.ThreadsDomain && window.ThreadsDomain.parseEmbedBlock
              ? window.ThreadsDomain.parseEmbedBlock(url, customTitle)
              : buildEmbedFallback(url, customTitle);
          if (parsedEmbed) {
            container.appendChild(buildWebsiteEmbedCard(parsedEmbed));
            prevWasText = false;
            continue;
          }
        }
        const bareUrlMatch = trimmed.match(/^(https?:\/\/[^\s<>"']+)$/);
        if (bareUrlMatch) {
          listStack = []; bqEl = null;
          const url = bareUrlMatch[1];
          const info =
            typeof window !== 'undefined' && window.ThreadsDomain && window.ThreadsDomain.classifyBareLink
              ? window.ThreadsDomain.classifyBareLink(url)
              : classifyBareLinkFallback(url);
          if (info) {
            container.appendChild(info.kind === 'video' ? buildWebsiteEmbedCard(info) : buildLinkCard(info));
            prevWasText = false;
            continue;
          }
        }
        const matchDirective = (s, kw) =>
          String(s || '').match(new RegExp(`^(?:\\*\\*|__)?${kw}(?:\\*\\*|__)?\\s*:(?:\\*\\*|__)?\\s*(.+)$`, 'i'));
        const checkMatch = matchDirective(trimmed, 'check');
        const checkAnsIdx = checkMatch ? nextNonEmptyIdx(lines, idx + 1) : -1;
        const ansMatch = checkAnsIdx >= 0 && checkAnsIdx < lines.length ? matchDirective(lines[checkAnsIdx].trim(), 'answer') : null;
        if (checkMatch && ansMatch) {
          listStack = []; bqEl = null;
          const answerSpec = ansMatch[1].trim();
          let hintText = '';
          let explainText = '';
          let lastConsumed = checkAnsIdx;
          let probe = nextNonEmptyIdx(lines, checkAnsIdx + 1);
          while (probe < lines.length) {
            const tr = lines[probe].trim();
            const hm = !hintText && matchDirective(tr, 'hint');
            const em = !explainText && matchDirective(tr, 'explain');
            if (hm) { hintText = hm[1].trim(); lastConsumed = probe; probe = nextNonEmptyIdx(lines, probe + 1); }
            else if (em) { explainText = em[1].trim(); lastConsumed = probe; probe = nextNonEmptyIdx(lines, probe + 1); }
            else break;
          }
          idx = lastConsumed;

          const qBox = document.createElement('div');
          qBox.className = 'md-quiz md-check';
          const qHead = document.createElement('div');
          qHead.className = 'md-quiz-q';
          const qBadge = document.createElement('span');
          qBadge.className = 'md-quiz-badge is-check';
          qBadge.textContent = 'Check';
          qHead.appendChild(qBadge);
          qHead.appendChild(document.createTextNode(' '));
          appendInline(qHead, checkMatch[1]);
          qBox.appendChild(qHead);

          const row = document.createElement('div');
          row.className = 'md-check-row';
          const inp = document.createElement('input');
          inp.type = 'text';
          inp.className = 'md-check-input';
          inp.placeholder = 'Type your answer…';
          inp.setAttribute('aria-label', 'Answer');
          const submitBtn = document.createElement('button');
          submitBtn.type = 'button';
          submitBtn.className = 'md-quiz-check-btn md-check-submit-btn';
          submitBtn.textContent = 'Check';
          row.append(inp, submitBtn);

          let hintEl = null;
          if (hintText) {
            const hintBtn = document.createElement('button');
            hintBtn.type = 'button';
            hintBtn.className = 'md-check-hint-btn';
            hintBtn.textContent = 'Show Hint';
            hintEl = document.createElement('div');
            hintEl.className = 'md-check-hint';
            hintEl.hidden = true;
            hintEl.appendChild(document.createTextNode('💡 '));
            appendInline(hintEl, hintText);
            hintBtn.addEventListener('click', () => {
              hintEl.hidden = !hintEl.hidden;
              hintBtn.textContent = hintEl.hidden ? 'Show Hint' : 'Hide Hint';
            });
            row.appendChild(hintBtn);
          }

          const fb = document.createElement('div');
          fb.className = 'md-quiz-fb';
          let explainEl = null;
          if (explainText) {
            explainEl = document.createElement('div');
            explainEl.className = 'md-quiz-explain';
            explainEl.hidden = true;
            appendInline(explainEl, explainText);
          }

          const isCorrectAnswer = (rawUser, spec) => {
            const normUser = String(rawUser || '').trim().replace(/\s+/g, ' ');
            if (!normUser) return false;
            const numUser = Number(normUser.replace(/[,\s]/g, ''));
            const cands = String(spec || '').split('|').map((c) => c.trim()).filter(Boolean);
            for (const cand of cands) {
              const tolM = cand.match(/^([-+]?\d*\.?\d+)\s*(?:±|\+-)\s*(\d*\.?\d+)$/);
              if (tolM) {
                const target = Number(tolM[1]);
                const tol = Number(tolM[2]);
                if (Number.isFinite(numUser) && Math.abs(numUser - target) <= tol + 1e-12) return true;
              } else if (/^[-+]?\d*\.?\d+$/.test(cand)) {
                if (Number.isFinite(numUser) && Math.abs(numUser - Number(cand)) <= 1e-12) return true;
              } else if (normUser.toLowerCase() === cand.replace(/\s+/g, ' ').toLowerCase()) {
                return true;
              }
            }
            return false;
          };

          const grade = () => {
            const okAns = isCorrectAnswer(inp.value, answerSpec);
            fb.textContent = okAns ? '✓ Correct!' : '✕ Not quite — try again.';
            fb.className = 'md-quiz-fb ' + (okAns ? 'is-correct' : 'is-wrong');
            if (explainEl) explainEl.hidden = false;
          };
          submitBtn.addEventListener('click', grade);
          inp.addEventListener('keydown', (ev) => {
            if (ev && ev.key === 'Enter') {
              if (ev.preventDefault) ev.preventDefault();
              grade();
            }
          });

          qBox.appendChild(row);
          if (hintEl) qBox.appendChild(hintEl);
          qBox.appendChild(fb);
          if (explainEl) qBox.appendChild(explainEl);
          container.appendChild(qBox);
          prevWasText = false;
          continue;
        }
        const quizMatch = matchDirective(trimmed, 'quiz');
        const firstOptIdx = quizMatch ? nextNonEmptyIdx(lines, idx + 1) : -1;
        if (quizMatch && firstOptIdx < lines.length && /^[-*]\s+\[([ xX])\]\s+(.+)$/.test(lines[firstOptIdx].trim())) {
          listStack = []; bqEl = null;
          const qBox = document.createElement('div');
          qBox.className = 'md-quiz';
          const qHead = document.createElement('div');
          qHead.className = 'md-quiz-q';
          const qBadge = document.createElement('span');
          qBadge.className = 'md-quiz-badge';
          qBadge.textContent = 'Quiz';
          qHead.appendChild(qBadge);
          qHead.appendChild(document.createTextNode(' '));
          appendInline(qHead, quizMatch[1]);
          qBox.appendChild(qHead);
          const quizItems = [];
          idx = firstOptIdx;
          while (idx < lines.length) {
            const curTrim = lines[idx].trim();
            if (!curTrim) {
              const peekIdx = nextNonEmptyIdx(lines, idx + 1);
              if (peekIdx < lines.length && /^[-*]\s+\[([ xX])\]\s+(.+)$/.test(lines[peekIdx].trim())) {
                idx = peekIdx;
                continue;
              }
              break;
            }
            const om = curTrim.match(/^[-*]\s+\[([ xX])\]\s+(.+)$/);
            if (!om) break;
            quizItems.push({ isCorrect: om[1].toLowerCase() === 'x', label: om[2] });
            idx++;
          }
          let explainText = '';
          const exIdx = nextNonEmptyIdx(lines, idx);
          if (exIdx < lines.length) {
            const exMatch = matchDirective(lines[exIdx].trim(), 'explain');
            if (exMatch) {
              explainText = exMatch[1].trim();
              idx = exIdx + 1;
            }
          }
          idx--;
          const correctCount = quizItems.filter((it) => it.isCorrect).length;
          const isMulti = correctCount >= 2;
          const optsWrap = document.createElement('div');
          optsWrap.className = 'md-quiz-opts';
          const fb = document.createElement('div');
          fb.className = 'md-quiz-fb';
          const explainEl = explainText ? document.createElement('div') : null;
          if (explainEl) {
            explainEl.className = 'md-quiz-explain';
            explainEl.hidden = true;
            appendInline(explainEl, explainText);
          }

          if (isMulti) {
            const hint = document.createElement('div');
            hint.className = 'md-quiz-hint';
            hint.textContent = `Select all that apply (${correctCount})`;
            qBox.appendChild(hint);
            const selected = new Set();
            const btns = quizItems.map((it, oi) => {
              const btn = document.createElement('button');
              btn.type = 'button';
              btn.className = 'md-quiz-opt';
              appendInline(btn, it.label);
              btn.addEventListener('click', () => {
                if (selected.has(oi)) {
                  selected.delete(oi);
                  btn.classList.remove('is-selected');
                } else {
                  selected.add(oi);
                  btn.classList.add('is-selected');
                }
              });
              optsWrap.appendChild(btn);
              return btn;
            });
            const checkBtn = document.createElement('button');
            checkBtn.type = 'button';
            checkBtn.className = 'md-quiz-check-btn';
            checkBtn.textContent = 'Check Answer';
            checkBtn.addEventListener('click', () => {
              let exact = selected.size === correctCount;
              btns.forEach((b, oi) => {
                b.classList.remove('is-correct', 'is-wrong');
                const picked = selected.has(oi);
                const ok = quizItems[oi].isCorrect;
                if (picked && ok) b.classList.add('is-correct');
                else if (picked && !ok) { b.classList.add('is-wrong'); exact = false; }
                else if (!picked && ok) exact = false;
              });
              fb.textContent = exact ? '✓ All correct!' : '✕ Check your selections and try again.';
              fb.className = 'md-quiz-fb ' + (exact ? 'is-correct' : 'is-wrong');
              if (explainEl) explainEl.hidden = false;
            });
            qBox.append(optsWrap, checkBtn, fb);
          } else {
            for (const it of quizItems) {
              const btn = document.createElement('button');
              btn.type = 'button';
              btn.className = 'md-quiz-opt';
              appendInline(btn, it.label);
              btn.addEventListener('click', () => {
                btn.classList.remove('is-correct', 'is-wrong');
                btn.classList.add(it.isCorrect ? 'is-correct' : 'is-wrong');
                fb.textContent = it.isCorrect ? '✓ Correct!' : '✕ Not quite — try again.';
                fb.className = 'md-quiz-fb ' + (it.isCorrect ? 'is-correct' : 'is-wrong');
                if (explainEl) explainEl.hidden = false;
              });
              optsWrap.appendChild(btn);
            }
            qBox.append(optsWrap, fb);
          }
          if (explainEl) qBox.appendChild(explainEl);
          container.appendChild(qBox);
          prevWasText = false;
          continue;
        }
        const hMatch = line.match(/^(#{1,6})\s+(.+)$/);
        const hrMatch = !hMatch && /^(?:---+|\*\*\*+|___+)\s*$/.test(trimmed);
        const bqMatch = !hMatch && !hrMatch && line.match(/^>\s?(.*)$/);
        const taskMatch = !hMatch && !hrMatch && !bqMatch && line.match(/^([ \t]*)([-*])\s+\[([ xX])\]\s+(.+)$/);
        const ulMatch = !hMatch && !hrMatch && !bqMatch && !taskMatch && line.match(/^([ \t]*)([-*])\s+(.+)$/);
        const olMatch = !hMatch && !hrMatch && !bqMatch && !taskMatch && !ulMatch && line.match(/^([ \t]*)(\d+)\.\s+(.+)$/);
        if (hMatch) {
          listStack = []; bqEl = null;
          const hEl = document.createElement('h' + hMatch[1].length);
          appendInline(hEl, hMatch[2]);
          container.appendChild(hEl);
          prevWasText = false;
        } else if (hrMatch) {
          listStack = []; bqEl = null;
          container.appendChild(document.createElement('hr'));
          prevWasText = false;
        } else if (bqMatch) {
          listStack = [];
          const bqText = bqMatch[1];
          if (!bqEl) {
            const calloutMatch = bqText.trim().match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION|OBJECTIVES|DEFINITION|THEOREM|EXAMPLE|EXERCISE)\](?:\s+(.*))?$/i);
            if (calloutMatch) {
              const kind = calloutMatch[1].toLowerCase();
              const icons = {
                note: 'ℹ️',
                tip: '💡',
                important: '⚡',
                warning: '⚠️',
                caution: '🚨',
                objectives: '🎯',
                definition: '📖',
                theorem: '📐',
                example: '🧪',
                exercise: '✏️',
              };
              const labels = {
                note: 'Note',
                tip: 'Tip',
                important: 'Important',
                warning: 'Warning',
                caution: 'Caution',
                objectives: 'Learning Objectives',
                definition: 'Definition',
                theorem: 'Theorem',
                example: 'Example',
                exercise: 'Exercise',
              };
              const wrap = document.createElement('div');
              wrap.className = `md-callout is-${kind}`;
              const titleEl = document.createElement('div');
              titleEl.className = 'md-callout-title';
              titleEl.textContent = `${icons[kind]} ${calloutMatch[2] ? calloutMatch[2].trim() : labels[kind]}`;
              const bodyEl = document.createElement('div');
              bodyEl.className = 'md-callout-body';
              const bodyLines = [];
              let j = idx + 1;
              while (j < lines.length) {
                const nextBq = lines[j].match(/^>\s?(.*)$/);
                if (!nextBq) break;
                bodyLines.push(nextBq[1]);
                j += 1;
              }
              idx = j - 1;
              if (bodyLines.length > 0) {
                renderMarkdown(bodyEl, bodyLines.join('\n'), { ...renderOpts, _state: renderState, _nested: true });
              }
              wrap.append(titleEl, bodyEl);
              container.appendChild(wrap);
              prevWasText = false;
              continue;
            }
            bqEl = document.createElement('blockquote');
            container.appendChild(bqEl);
            bqBodyStarted = false;
          }
          if (bqBodyStarted) bqEl.appendChild(document.createElement('br'));
          appendInline(bqEl, bqText);
          bqBodyStarted = true;
          prevWasText = false;
        } else if (taskMatch || ulMatch || olMatch) {
          bqEl = null;
          const rawIndent = (taskMatch || ulMatch || olMatch)[1] || '';
          const level = Math.floor(rawIndent.replace(/\t/g, '  ').length / 2);
          const tag = olMatch ? 'ol' : 'ul';
          while (listStack.length > 0 && listStack[listStack.length - 1].level > level) {
            listStack.pop();
          }
          if (
            listStack.length > 0 &&
            listStack[listStack.length - 1].level === level &&
            listStack[listStack.length - 1].tag !== tag
          ) {
            listStack.pop();
          }
          if (listStack.length === 0 || level > listStack[listStack.length - 1].level) {
            const newList = document.createElement(tag);
            if (olMatch) {
              const startNum = Number(olMatch[2]);
              if (Number.isFinite(startNum) && startNum !== 1) {
                newList.start = startNum;
              }
            }
            const parentLi = listStack.length > 0 ? listStack[listStack.length - 1].lastLi : null;
            if (parentLi) parentLi.appendChild(newList);
            else container.appendChild(newList);
            listStack.push({ level, tag, el: newList, lastLi: null });
          }
          const topList = listStack[listStack.length - 1];
          const li = document.createElement('li');
          if (taskMatch) {
            const taskIdx = renderState.taskIndex++;
            const checkKey = renderOpts.checklistKey ? `${renderOpts.checklistKey}:${taskIdx}` : '';
            const persisted = !renderOpts.onToggleChecklist && checkKey ? loadChecklistState() : null;
            const isChecked =
              persisted && Object.prototype.hasOwnProperty.call(persisted, checkKey)
                ? Boolean(persisted[checkKey])
                : taskMatch[3].toLowerCase() === 'x';
            li.className = 'md-task';
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.disabled = false;
            cb.checked = isChecked;
            cb.dataset.taskIndex = String(taskIdx);
            cb.addEventListener('change', (ev) => {
              if (ev && ev.stopPropagation) ev.stopPropagation();
              if (typeof renderOpts.onToggleChecklist === 'function') {
                renderOpts.onToggleChecklist(taskIdx, cb.checked);
              } else if (checkKey) {
                saveChecklistOverride(checkKey, cb.checked);
              }
            });
            li.appendChild(cb);
            li.appendChild(document.createTextNode(' '));
            appendInline(li, taskMatch[4]);
          } else {
            appendInline(li, (ulMatch || olMatch)[3]);
          }
          topList.el.appendChild(li);
          topList.lastLi = li;
          prevWasText = false;
        } else if (listStack.length > 0 && line.trim().length > 0 && listStack[listStack.length - 1].lastLi) {
          const activeLi = listStack[listStack.length - 1].lastLi;
          activeLi.appendChild(document.createElement('br'));
          appendInline(activeLi, line.trim());
          prevWasText = false;
        } else {
          listStack = []; bqEl = null;
          if (prevWasText) container.appendChild(document.createElement('br'));
          if (line) {
            appendInline(container, line);
            prevWasText = true;
          } else if (prevWasText) {
            prevWasText = true;
          }
        }
      }
    }

    if (!renderOpts._nested && renderState.footnoteOrder && renderState.footnoteOrder.length > 0) {
      const fnSec = document.createElement('section');
      fnSec.className = 'md-footnotes';
      fnSec.setAttribute('aria-label', 'Footnotes');
      const fnList = document.createElement('ol');
      for (const fnId of renderState.footnoteOrder) {
        const li = document.createElement('li');
        li.id = `fn-${fnId}`;
        li.dataset.fn = fnId;
        appendInline(li, renderState.footnotes.get(fnId) || '');
        const back = document.createElement('a');
        back.className = 'md-fn-back';
        back.href = '#';
        back.dataset.fn = fnId;
        back.textContent = ' ↩';
        back.setAttribute('aria-label', 'Back to reference');
        back.addEventListener('click', (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          const root = renderState.rootContainer || container;
          const remembered = renderState.lastFnRef.get(fnId);
          let refEl = remembered && (!root || !root.contains || root.contains(remembered)) ? remembered : null;
          if (!refEl && root && typeof root.querySelectorAll === 'function') {
            refEl = Array.from(root.querySelectorAll('.md-fn-ref')).find((n) => n.dataset && n.dataset.fnRef === fnId) || null;
          }
          if (refEl) {
            if (typeof refEl.scrollIntoView === 'function') {
              refEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
            pulseFnTarget(refEl);
          }
        });
        li.appendChild(back);
        fnList.appendChild(li);
      }
      fnSec.appendChild(fnList);
      container.appendChild(fnSec);
    }
  }

  const api = { render: renderMarkdown, renderMarkdown, TEX_SYMBOLS };
  if (typeof window !== "undefined") window.ThreadsNodeLangRenderer = api;
  if (typeof globalThis !== "undefined") globalThis.ThreadsNodeLangRenderer = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
