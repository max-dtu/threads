(() => {
  'use strict';

  const THEME_KEY = 'threads_theme_v1';

  /**
   * Tiny native DOM element builder:
   * h('button', { className: 'btn', type: 'button', onclick: fn }, 'Label')
   */
  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    if (props && typeof props === 'object') {
      for (const [k, v] of Object.entries(props)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === 'className') el.className = v;
        else if (k === 'textContent') el.textContent = v;
        else if (k === 'style' && typeof v === 'string') el.style.cssText = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k === 'dataset' && typeof v === 'object') Object.assign(el.dataset, v);
        else if (k.startsWith('on') && typeof v === 'function') {
          el.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (v === true) {
          el.setAttribute(k, '');
        } else {
          el.setAttribute(k, String(v));
        }
      }
    }
    for (const child of children.flat(Infinity)) {
      if (child === null || child === undefined || child === false) continue;
      el.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return el;
  }

  function initTheme(onChange) {
    let saved = null;
    try {
      saved = localStorage.getItem(THEME_KEY);
    } catch {
      saved = null;
    }
    const prefersDark =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = saved === 'dark' || saved === 'light' ? saved : prefersDark ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
    if (typeof onChange === 'function') onChange(theme);
    return theme;
  }

  function toggleTheme(onChange) {
    const cur = document.documentElement.getAttribute('data-theme');
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // ignore
    }
    if (typeof onChange === 'function') onChange(next);
    return next;
  }

  function createToaster(toastEl) {
    let timer = null;
    return function showToast(msg, durationMsOrOpts = 2600) {
      if (!toastEl) return;
      if (timer) clearTimeout(timer);
      let durationMs = 2600;
      const opts = durationMsOrOpts && typeof durationMsOrOpts === 'object' ? durationMsOrOpts : null;
      if (opts && opts.actionLabel && typeof opts.onAction === 'function') {
        durationMs = Number(opts.durationMs) > 0 ? Number(opts.durationMs) : 6000;
        const msgEl = document.createElement('span');
        msgEl.className = 'toast-msg';
        msgEl.textContent = msg;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'toast-action-btn';
        btn.textContent = String(opts.actionLabel);
        btn.addEventListener('click', () => {
          if (timer) clearTimeout(timer);
          toastEl.hidden = true;
          toastEl.classList.remove('has-action');
          opts.onAction();
        });
        toastEl.replaceChildren(msgEl, btn);
        toastEl.classList.add('has-action');
      } else {
        if (typeof durationMsOrOpts === 'number' && durationMsOrOpts > 0) {
          durationMs = durationMsOrOpts;
        }
        toastEl.classList.remove('has-action');
        toastEl.textContent = msg;
      }
      toastEl.hidden = false;
      timer = setTimeout(() => {
        toastEl.hidden = true;
        toastEl.classList.remove('has-action');
      }, durationMs);
    };
  }

  function formatTime(ts) {
    if (!ts) return '';
    try {
      return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  }

  let vouchersCache = null;
  async function loadTrustedVouchers() {
    if (vouchersCache) return vouchersCache;
    try {
      const res = await fetch('./vouchers.json', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        vouchersCache = Array.isArray(data && data.vouchers) ? data.vouchers : [];
        return vouchersCache;
      }
    } catch {
      // ignore offline
    }
    return [];
  }

  async function shareOrCopyUrl({ title, text, url, onCopied }) {
    if (navigator.share) {
      try {
        await navigator.share({ title, text, url });
        return 'shared';
      } catch (err) {
        if (err && err.name === 'AbortError') return 'cancelled';
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      if (typeof onCopied === 'function') onCopied();
      return 'copied';
    } catch {
      window.prompt('Copy link:', url);
      return 'prompted';
    }
  }

  function renderMarkdown(container, text) {
    const MNS = 'http://www.w3.org/1998/Math/MathML';
    const SYM = {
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
      in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇',
      cup: '∪', cap: '∩', emptyset: '∅', varnothing: '∅',
      forall: '∀', exists: '∃', neg: '¬', land: '∧', lor: '∨',
      perp: '⊥', parallel: '∥', mid: '∣', angle: '∠', triangle: '△',
      therefore: '∴', because: '∵', sum: '∑', prod: '∏', int: '∫', iint: '∬', oint: '∮',
      ldots: '…', cdots: '⋯', vdots: '⋮', ddots: '⋱',
      langle: '⟨', rangle: '⟩', lceil: '⌈', rceil: '⌉', lfloor: '⌊', rfloor: '⌋',
      quad: '\u2001', qquad: '\u2001\u2001',
    };
    const OPS = new Set(['+', '-', '=', '<', '>', ',', ';', ':', '(', ')', '[', ']', '|', '/', '!', '∂', '∇', '±', '∓', '×', '·', '÷', '∘', '⋆', '⊕', '⊗', '≤', '≥', '≠', '≈', '∼', '≃', '≅', '≡', '∝', '→', '←', '↦', '⇒', '⇐', '⟹', '⟺', '∈', '∉', '⊂', '⊆', '⊃', '⊇', '∪', '∩', '∀', '∃', '¬', '∧', '∨', '⊥', '∥', '∴', '∵', '∑', '∏', '∫', '∬', '∮', '⟨', '⟩', '⌈', '⌉', '⌊', '⌋']);
    const ACCENTS = { hat: '^', widehat: '^', bar: '¯', overline: '¯', vec: '→', tilde: '~', widetilde: '~', dot: '˙', ddot: '¨' };
    const FUNCS = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'sinh', 'cosh', 'tanh', 'log', 'ln', 'exp', 'lim', 'limsup', 'liminf', 'sup', 'inf', 'max', 'min', 'arg', 'argmax', 'argmin', 'det', 'dim', 'Pr', 'deg', 'gcd', 'mod', 'softmax']);
    const BB = { C: 'ℂ', E: '𝔼', F: '𝔽', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' };
    const ENV_FENCE = { pmatrix: ['(', ')'], bmatrix: ['[', ']'], Bmatrix: ['{', '}'], vmatrix: ['|', '|'], Vmatrix: ['‖', '‖'], cases: ['{', ''] };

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
            return mEl('mo', c === ',' ? '\u2009' : c === ';' ? '\u2005' : c === ' ' ? '\u00a0' : c);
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

    const inlineRe =
      /(\$\$[^$]+\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)[^$\n]+?(?<!\s)\$|\*\*[^*\n]+\*\*|~~[^~\n]+~~|\*[^*\n]+\*|`[^`\n]+`|\{\{[^}\n]+\}\}|\[\[[^\]\n]+\]\]|!\[[^\]\n]*\]\((?:https?:\/\/|media:)[^\s)]+\)|\[[^\]\n]+\]\((?:https?:\/\/|media:)[^\s)]+\)|https?:\/\/[^\s<]+|(?<![\p{L}\p{N}_])#[\p{L}][\p{L}\p{N}_-]{1,30}(?![\p{L}\p{N}_-]))/gu;
    function appendInline(parent, str) {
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
        } else if (tok.startsWith('$')) {
          parent.appendChild(renderTex(tok.slice(1, -1), false));
        } else if (tok.startsWith('**')) {
          const el = document.createElement('strong');
          appendInline(el, tok.slice(2, -2));
          parent.appendChild(el);
        } else if (tok.startsWith('~~')) {
          const el = document.createElement('del');
          appendInline(el, tok.slice(2, -2));
          parent.appendChild(el);
        } else if (tok.startsWith('*')) {
          const el = document.createElement('em');
          appendInline(el, tok.slice(1, -1));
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
          appendInline(inner, tok.slice(2, -2));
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
          const a = document.createElement('a');
          a.className = 'md-wikilink';
          a.href = '#';
          a.dataset.wiki = target;
          a.textContent = target;
          parent.appendChild(a);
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
          if (linkUrl.startsWith('media:')) {
            parent.appendChild(buildInlineMediaNode(linkLabel, linkUrl.slice(6), false));
          } else {
            const a = document.createElement('a');
            a.textContent = linkLabel;
            a.href = linkUrl;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            parent.appendChild(a);
          }
        } else {
          const a = document.createElement('a');
          a.href = tok;
          a.textContent = tok;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          parent.appendChild(a);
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
          iframe.src = './web/sandbox-frame.html';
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

    const renderJsHighlightedCode = (codeEl, source) => {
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

        // Line comment //
        if (ch === '/' && next === '/') {
          let j = i + 2;
          while (j < len && src[j] !== '\n') j += 1;
          pushTok('tok-comment', src.slice(i, j));
          i = j;
          continue;
        }
        // Block comment /* ... */
        if (ch === '/' && next === '*') {
          let j = i + 2;
          while (j + 1 < len && !(src[j] === '*' && src[j + 1] === '/')) j += 1;
          j = j + 1 < len ? j + 2 : len;
          pushTok('tok-comment', src.slice(i, j));
          i = j;
          continue;
        }
        // Strings: '...', "...", `...`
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
        // Numbers (hex/bin/oct/decimal/scientific/bigint/underscores)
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
        // Identifiers / keywords / literals / builtins / functions / properties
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
          } else if (JS_KEYWORDS.has(word)) {
            pushTok('tok-keyword', word);
          } else if (JS_LITERALS.has(word)) {
            pushTok('tok-literal', word);
          } else if (JS_BUILTINS.has(word)) {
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
        // Multi-char operators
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
        iframe.src = './web/sandbox-frame.html';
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

    const normalized = String(text || '')
      .replace(/\r\n?/g, '\n')
      .replace(/\\\\([\[\]()])/g, '\\$1');
    const blockParts = normalized.split(/(```[^\n]*\n[\s\S]*?```|:::details[^\n]*\n[\s\S]*?\n:::|\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\])/g);
    let prevWasText = false;
    for (const part of blockParts) {
      if (!part) continue;
      if (/^:::details[^\n]*\n[\s\S]*?\n:::$/.test(part)) {
        const nl = part.indexOf('\n');
        const headLine = part.slice(':::details'.length, nl).trim();
        const innerBody = part.slice(nl + 1, -3).replace(/\n$/, '');
        const detailsEl = document.createElement('details');
        detailsEl.className = 'md-details';
        const sumEl = document.createElement('summary');
        sumEl.className = 'md-details-summary';
        sumEl.textContent = headLine || 'Details';
        const bodyEl = document.createElement('div');
        bodyEl.className = 'md-details-body';
        renderMarkdown(bodyEl, innerBody);
        detailsEl.append(sumEl, bodyEl);
        container.appendChild(detailsEl);
        prevWasText = false;
        continue;
      }
      if (part.startsWith('```') && part.endsWith('```')) {
        const nl = part.indexOf('\n');
        const lang = part.slice(3, nl).trim().toLowerCase();
        const codeText = part.slice(nl + 1, -3).replace(/\n$/, '');
        const code = document.createElement('code');
        code.textContent = codeText;
        const pre = document.createElement('pre');
        pre.appendChild(code);
        if (lang === 'embed') {
          const parsedEmbed =
            typeof window !== 'undefined' && window.ThreadsDomain && window.ThreadsDomain.parseEmbedBlock
              ? window.ThreadsDomain.parseEmbedBlock(codeText)
              : buildEmbedFallback(codeText);
          if (parsedEmbed) {
            container.appendChild(buildWebsiteEmbedCard(parsedEmbed));
          } else {
            container.appendChild(pre);
          }
        } else if (lang === 'app' || lang === 'html-app') {
          const parsedApp =
            typeof window !== 'undefined' && window.ThreadsDomain && window.ThreadsDomain.parseMiniAppBlock
              ? window.ThreadsDomain.parseMiniAppBlock(codeText)
              : {
                  title: 'Mini-App',
                  height: 360,
                  srcdoc: codeText,
                  source: codeText,
                };
          container.appendChild(buildMiniAppCard(parsedApp));
        } else if (lang === 'js' || lang === 'javascript' || lang === 'run') {
          container.appendChild(buildCodeCell(codeText, lang));
        } else if (lang === 'mermaid') {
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
            window.__threadsMermaidLoad
              .then((mmd) => {
                const isDark =
                  document.documentElement.getAttribute('data-theme') === 'dark' ||
                  (!document.documentElement.getAttribute('data-theme') &&
                    window.matchMedia &&
                    window.matchMedia('(prefers-color-scheme: dark)').matches);
                mmd.initialize({ startOnLoad: false, securityLevel: 'strict', theme: isDark ? 'dark' : 'default' });
                const id = 'mmd-' + Math.random().toString(36).slice(2, 10);
                return mmd.render(id, codeText);
              })
              .then((res) => {
                if (!res || !res.svg || typeof DOMParser === 'undefined') return;
                const doc = new DOMParser().parseFromString(res.svg, 'image/svg+xml');
                if (doc.querySelector('parsererror')) return;
                wrap.replaceChildren(document.importNode(doc.documentElement, true));
              })
              .catch(() => {
                // Keep readable Mermaid source fallback when offline or syntax invalid
              });
          }
        } else {
          if (JS_HIGHLIGHT_LANGS.has(lang)) {
            code.replaceChildren();
            renderJsHighlightedCode(code, codeText);
          }
          container.appendChild(pre);
        }
        prevWasText = false;
        continue;
      }
      if ((part.startsWith('$$') && part.endsWith('$$')) || (part.startsWith('\\[') && part.endsWith('\\]'))) {
        container.appendChild(renderTex(part.slice(2, -2), true));
        prevWasText = false;
        continue;
      }
      const lines = part.split('\n');
      let listEl = null;
      let listTag = '';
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
          listEl = null; listTag = ''; bqEl = null;
          const tbl = document.createElement('table');
          const thead = document.createElement('thead');
          const htr = document.createElement('tr');
          for (const cell of parseTableRow(line)) {
            const th = document.createElement('th');
            appendInline(th, cell);
            htr.appendChild(th);
          }
          thead.appendChild(htr);
          tbl.appendChild(thead);
          const tbody = document.createElement('tbody');
          idx += 2;
          while (idx < lines.length && lines[idx].trim().includes('|')) {
            const tr = document.createElement('tr');
            for (const cell of parseTableRow(lines[idx])) {
              const td = document.createElement('td');
              appendInline(td, cell);
              tr.appendChild(td);
            }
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
          listEl = null; listTag = ''; bqEl = null;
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
          listEl = null; listTag = ''; bqEl = null;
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
        const quizMatch = trimmed.match(/^quiz\s*:\s*(.+)$/i);
        if (quizMatch && idx + 1 < lines.length && /^[-*]\s+\[([ xX])\]\s+(.+)$/.test(lines[idx + 1].trim())) {
          listEl = null; listTag = ''; bqEl = null;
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
          const optsWrap = document.createElement('div');
          optsWrap.className = 'md-quiz-opts';
          const fb = document.createElement('div');
          fb.className = 'md-quiz-fb';
          idx++;
          while (idx < lines.length) {
            const om = lines[idx].trim().match(/^[-*]\s+\[([ xX])\]\s+(.+)$/);
            if (!om) break;
            const isCorrect = om[1].toLowerCase() === 'x';
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'md-quiz-opt';
            appendInline(btn, om[2]);
            btn.addEventListener('click', () => {
              btn.classList.remove('is-correct', 'is-wrong');
              btn.classList.add(isCorrect ? 'is-correct' : 'is-wrong');
              fb.textContent = isCorrect ? '✓ Correct!' : '✕ Not quite — try again.';
              fb.className = 'md-quiz-fb ' + (isCorrect ? 'is-correct' : 'is-wrong');
            });
            optsWrap.appendChild(btn);
            idx++;
          }
          idx--;
          qBox.append(optsWrap, fb);
          container.appendChild(qBox);
          prevWasText = false;
          continue;
        }
        const hMatch = line.match(/^(#{1,6})\s+(.+)$/);
        const hrMatch = !hMatch && /^(?:---+|\*\*\*+|___+)\s*$/.test(trimmed);
        const bqMatch = !hMatch && !hrMatch && line.match(/^>\s?(.*)$/);
        const taskMatch = !hMatch && !hrMatch && !bqMatch && line.match(/^[-*]\s+\[([ xX])\]\s+(.+)$/);
        const ulMatch = !hMatch && !hrMatch && !bqMatch && !taskMatch && line.match(/^[-*]\s+(.+)$/);
        const olMatch = !hMatch && !hrMatch && !bqMatch && !taskMatch && !ulMatch && line.match(/^\d+\.\s+(.+)$/);
        if (hMatch) {
          listEl = null; listTag = ''; bqEl = null;
          const hEl = document.createElement('h' + hMatch[1].length);
          appendInline(hEl, hMatch[2]);
          container.appendChild(hEl);
          prevWasText = false;
        } else if (hrMatch) {
          listEl = null; listTag = ''; bqEl = null;
          container.appendChild(document.createElement('hr'));
          prevWasText = false;
        } else if (bqMatch) {
          listEl = null; listTag = '';
          const bqText = bqMatch[1];
          if (!bqEl) {
            const calloutMatch = bqText.trim().match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:\s+(.*))?$/i);
            if (calloutMatch) {
              const kind = calloutMatch[1].toLowerCase();
              const icons = { note: 'ℹ️', tip: '💡', important: '⚡', warning: '⚠️', caution: '🚨' };
              const labels = { note: 'Note', tip: 'Tip', important: 'Important', warning: 'Warning', caution: 'Caution' };
              const wrap = document.createElement('div');
              wrap.className = `md-callout is-${kind}`;
              const titleEl = document.createElement('div');
              titleEl.className = 'md-callout-title';
              titleEl.textContent = `${icons[kind]} ${calloutMatch[2] ? calloutMatch[2].trim() : labels[kind]}`;
              const bodyEl = document.createElement('div');
              bodyEl.className = 'md-callout-body';
              wrap.append(titleEl, bodyEl);
              container.appendChild(wrap);
              bqEl = bodyEl;
              bqBodyStarted = false;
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
          const tag = olMatch ? 'ol' : 'ul';
          if (!listEl || listTag !== tag) {
            listEl = document.createElement(tag);
            listTag = tag;
            container.appendChild(listEl);
          }
          const li = document.createElement('li');
          if (taskMatch) {
            li.className = 'md-task';
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.disabled = true;
            cb.checked = taskMatch[1].toLowerCase() === 'x';
            li.appendChild(cb);
            li.appendChild(document.createTextNode(' '));
            appendInline(li, taskMatch[2]);
          } else {
            appendInline(li, (ulMatch || olMatch)[1]);
          }
          listEl.appendChild(li);
          prevWasText = false;
        } else {
          listEl = null; listTag = ''; bqEl = null;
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
  }

  function exportLedgerCsv(title, messages) {
    const esc = (v) => '"' + String(v === null || v === undefined ? '' : v).replace(/"/g, '""') + '"';
    const rows = [['Index', 'Date', 'Direction', 'Amount', 'Currency', 'Ref', 'Author', 'Fingerprint', 'Note']];
    for (const m of messages || []) {
      if (!m || m.kind !== 'ledger' || !m.ledger) continue;
      rows.push([
        m.index || '',
        m.createdAt ? new Date(m.createdAt).toISOString() : '',
        m.ledger.direction === 'out' ? 'OUT' : 'IN',
        Number(m.ledger.amount || 0).toFixed(2),
        String(m.ledger.currency || 'USD').toUpperCase(),
        m.ledger.ref || '',
        (m.author && m.author.name) || '',
        (m.author && m.author.fingerprint) || '',
        String(m.text || '').replace(/\r?\n/g, ' '),
      ]);
    }
    const csv = rows.map((r) => r.map(esc).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = (String(title || 'ledger').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'ledger') + '-ledger.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function initArabicTranslateTip() {
    const tip = document.getElementById('ar-translate-tip');
    const tipText = document.getElementById('ar-translate-tip-text');
    const tipClose = document.getElementById('ar-translate-tip-close');
    if (!tip || !tipText) return;
    const DISMISS_KEY = 'threads_ar_translate_tip_dismissed_v1';
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      dismissed = false;
    }
    if (dismissed) return;
    const langParam = (new URLSearchParams(window.location.search).get('lang') || '').toLowerCase();
    const browserLangs = Array.isArray(navigator.languages) && navigator.languages.length
      ? navigator.languages
      : [navigator.language || ''];
    const isArabic = langParam === 'ar' || browserLangs.some((l) => String(l || '').toLowerCase().startsWith('ar'));
    if (!isArabic) return;
    const root = document.documentElement;
    const isAlreadyTranslated = () =>
      root.classList.contains('translated-rtl') ||
      root.classList.contains('translated-ltr') ||
      (root.lang && root.lang.toLowerCase() !== 'en');
    if (isAlreadyTranslated()) return;
    const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    tipText.textContent = isIos
      ? 'لتعريب الواجهة: اضغط أيقونة القائمة (aA أو ⋯) ← ترجمة إلى العربية'
      : 'لتعريب الواجهة: اضغط قائمة المتصفح (⋮) ← ترجمة';
    tip.hidden = false;
    if (tipClose) {
      tipClose.addEventListener('click', () => {
        tip.hidden = true;
        try {
          localStorage.setItem(DISMISS_KEY, '1');
        } catch {
          // ignore
        }
      });
    }
    if (typeof MutationObserver === 'function') {
      const obs = new MutationObserver(() => {
        if (isAlreadyTranslated()) {
          tip.hidden = true;
          obs.disconnect();
        }
      });
      obs.observe(root, { attributes: true, attributeFilter: ['class', 'lang'] });
    }
  }

  function attachPaneResizer(handle, { onMove, onEnd, onDblClick, onKeyStep } = {}) {
    if (!handle) return;
    const isRtl = () => document.documentElement.dir === 'rtl';
    let activeId = null;

    handle.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      ev.preventDefault();
      activeId = ev.pointerId;
      handle.classList.add('is-dragging');
      document.body.classList.add('is-resizing-panes');
      try {
        handle.setPointerCapture(ev.pointerId);
      } catch {
        // ignore synthetic pointers
      }
    });

    handle.addEventListener('pointermove', (ev) => {
      if (activeId === null || ev.pointerId !== activeId) return;
      if (typeof onMove === 'function') onMove(ev);
    });

    const finish = (ev) => {
      if (activeId === null) return;
      if (ev && ev.pointerId !== activeId) return;
      const pid = activeId;
      activeId = null;
      handle.classList.remove('is-dragging');
      document.body.classList.remove('is-resizing-panes');
      try {
        handle.releasePointerCapture(pid);
      } catch {
        // ignore
      }
      if (typeof onEnd === 'function') onEnd();
    };

    handle.addEventListener('pointerup', finish);
    handle.addEventListener('pointercancel', finish);
    handle.addEventListener('dblclick', (ev) => {
      ev.preventDefault();
      if (typeof onDblClick === 'function') onDblClick();
    });
    handle.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
        ev.preventDefault();
        const dir = ev.key === 'ArrowRight' ? 1 : -1;
        const step = ev.shiftKey ? 40 : 16;
        if (typeof onKeyStep === 'function') onKeyStep(isRtl() ? -dir * step : dir * step);
      }
    });
  }

  window.ThreadsUI = {
    h,
    renderMarkdown,
    exportLedgerCsv,
    initTheme,
    toggleTheme,
    initArabicTranslateTip,
    attachPaneResizer,
    createToaster,
    formatTime,
    loadTrustedVouchers,
    shareOrCopyUrl,
  };
})();
