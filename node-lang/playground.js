(() => {
  'use strict';

  // Live zero-dependency browser playground for The Node Language.
  // Embeds starter presets so it works 100% offline (even cached or opened from disk).

  const THEME_KEY = 'threads_theme_v1';

  const PRESETS = {
    lecture: [
      '# Regularization & Gradient Descent',
      '',
      'A short interactive mini-lecture written in **The Node Language v1.3 (Teacher Edition)** — showcasing objectives, steps, flashcards, auto-checks, worked solutions, rubrics, runnable code, and an offline widget in one plain `.md` file.[^1]',
      '',
      '> [!OBJECTIVES] Learning Objectives',
      '> - Explain how ==L2 (Ridge) regularization== controls the bias–variance tradeoff',
      '> - Run gradient descent and verify convergence numerically',
      '> - Distinguish L2 shrinkage from L1 sparsity',
      '',
      '## 1. The Objective',
      '',
      '$$\\boxed{J(\\mathbf{w}) = \\underset{\\mathbf{w} \\in \\mathbb{R}^d}{\\min} \\; \\underbrace{\\frac{1}{n}\\sum_{i=1}^{n}(y_i - \\mathbf{w}^T \\mathbf{x}_i)^2}_{\\text{MSE loss}} + \\lambda \\|\\mathbf{w}\\|_2^2}$$',
      '',
      'The penalty parameter $\\lambda$ controls the {{bias–variance tradeoff}}: larger $\\lambda$ shrinks weights closer to zero.',
      '',
      ':::steps Worked Derivation',
      '1. Start with the regularized objective $J(\\mathbf{w}) = \\frac{1}{n}\\|X\\mathbf{w} - \\mathbf{y}\\|_2^2 + \\lambda\\|\\mathbf{w}\\|_2^2$.',
      '2. Differentiate with respect to $\\mathbf{w}$: $\\nabla_{\\mathbf{w}} J(\\mathbf{w}) = \\frac{2}{n} X^T(X\\mathbf{w} - \\mathbf{y}) + 2\\lambda \\mathbf{w}$.',
      '3. Set $\\nabla_{\\mathbf{w}} J(\\mathbf{w}) = 0$ and solve: $\\mathbf{w}^* = (X^T X + n\\lambda I)^{-1} X^T \\mathbf{y}$.',
      ':::',
      '',
      ':::solution Check When $\\lambda > 0$',
      'Because $n\\lambda I$ adds positive eigenvalues, $X^T X + n\\lambda I$ is always invertible!',
      ':::',
      '',
      '## 2. Run Gradient Descent Live',
      '',
      '```js',
      '// 1D minimization of f(w) = (w - 3)^2 + 0.5 * w^2',
      'let w = 0;',
      'const lr = 0.2;',
      'for (let step = 1; step <= 6; step++) {',
      '  const grad = 2 * (w - 3) + w;',
      '  w -= lr * grad;',
      '  console.log(`step ${step}: w = ${w.toFixed(4)}`);',
      '}',
      '`final w = ${w.toFixed(4)} (exact = 2.0000)`',
      '```',
      '',
      '## 3. Interactive Learning-Rate Explorer',
      '',
      '```app',
      '<!-- title: Learning Rate Slider -->',
      '<!-- height: 210 -->',
      '<style>',
      '  body { font-family: system-ui, sans-serif; padding: 14px; margin: 0; color: #0f172a; background: #f8fafc; }',
      '  label { display: flex; justify-content: space-between; font-weight: 600; font-size: 14px; }',
      '  input { width: 100%; margin: 10px 0; }',
      '  .bar { height: 14px; border-radius: 7px; background: #10b981; transition: width 0.15s; }',
      '  .track { width: 100%; background: #e2e8f0; border-radius: 7px; overflow: hidden; margin-top: 6px; }',
      '  small { color: #475569; display: block; margin-top: 8px; }',
      '</style>',
      '<label><span>Learning rate η</span><span id="val">0.20</span></label>',
      '<input id="lr" type="range" min="0.02" max="1.05" step="0.01" value="0.20">',
      '<div class="track"><div id="bar" class="bar" style="width:20%"></div></div>',
      '<small id="msg">Smooth convergence toward the minimum.</small>',
      '<script>',
      '  const lr = document.getElementById("lr");',
      '  const val = document.getElementById("val");',
      '  const bar = document.getElementById("bar");',
      '  const msg = document.getElementById("msg");',
      '  function update() {',
      '    const v = Number(lr.value);',
      '    val.textContent = v.toFixed(2);',
      '    const pct = Math.min(100, Math.round(Math.abs(1 - 2 * v) * 100));',
      '    bar.style.width = pct + "%";',
      '    bar.style.background = v > 0.95 ? "#ef4444" : v > 0.5 ? "#f59e0b" : "#10b981";',
      '    msg.textContent = v > 0.95 ? "Too large — updates overshoot and diverge!" : v > 0.5 ? "Oscillating around the minimum." : "Smooth convergence toward the minimum.";',
      '  }',
      '  lr.addEventListener("input", update);',
      '  update();',
      '</script>',
      '```',
      '',
      '## 4. Flashcards & Auto-Checks',
      '',
      ':::cards Key Terms',
      'Overfitting :: Low training error, high test error.',
      'L2 (Ridge) :: Adds $\\lambda \\|\\mathbf{w}\\|_2^2$ penalty to shrink weights smoothly.',
      'Learning rate $\\eta$ :: Step size used in each gradient descent update.',
      ':::',
      '',
      'Check: For $f(w) = (w - 3)^2 + 0.5w^2$, what is the exact minimizer $w^*$?',
      'Answer: 2',
      'Hint: Solve $2(w - 3) + w = 0$.',
      'Explain: $3w = 6 \\implies w^* = 2$.',
      '',
      'Quiz: Which statements are true about L2 regularization?',
      '- [x] Adds a penalty proportional to squared weights',
      '- [ ] Sets most weights to exact zero',
      '- [x] Reduces variance when features are correlated',
      'Explain: L2 shrinks weights smoothly toward zero without forcing exact sparsity (exact zeros come from L1 / Lasso).',
      '',
      '## 5. Lab Rubric',
      '',
      ':::rubric Assignment Rubric',
      '- [x] Standardized input features (3 pts)',
      '- [ ] Implemented Ridge closed-form solution (4 pts)',
      '- [ ] Compared $\\lambda$ values on validation set (3 pts)',
      ':::',
      '',
      '[^1]: Every construct above renders offline in `node-lang/renderer.js` with zero external libraries.',
    ].join('\n'),

    cheatsheet: [
      '# SQL & Shell Cheat Sheet',
      '',
      'A compact study sheet written in **The Node Language v1.1** with aligned tables, cloze blanks, diagrams, and copy-ready snippets.',
      '',
      '## Key Concepts',
      '',
      '| Pattern | When to Use | Time |',
      '| :--- | :---: | ---: |',
      '| `GROUP BY` | Aggregate rows per category | $O(n)$ |',
      '| `INNER JOIN` | Keep matching keys in both tables | $O(n \\log n)$ |',
      '| `LEFT JOIN` | Keep all left rows + matches | $O(n \\log n)$ |',
      '',
      'Use ==`EXPLAIN ANALYZE`== before optimizing, and remember that `WHERE` filters {{before}} aggregation while `HAVING` filters {{after}} aggregation.',
      '',
      '## Query Flow',
      '',
      '```mermaid',
      'flowchart LR',
      '  A[FROM / JOIN] --> B[WHERE]',
      '  B --> C[GROUP BY]',
      '  C --> D[HAVING]',
      '  D --> E[ORDER BY / LIMIT]',
      '```',
      '',
      '## Snippets',
      '',
      '```sql',
      '-- Top 5 departments by average score',
      'SELECT dept, ROUND(AVG(score), 2) AS avg_score',
      'FROM students',
      'WHERE active = TRUE',
      'GROUP BY dept',
      'HAVING COUNT(*) >= 10',
      'ORDER BY avg_score DESC',
      'LIMIT 5;',
      '```',
      '',
      '```bash',
      '# Quick log check',
      'grep -i "error" app.log | tail -n 20',
      '```',
      '',
      '- [ ] Practice writing a `LEFT JOIN` with `IS NULL`',
      '- [ ] Spot the difference between `WHERE` and `HAVING`',
    ].join('\n'),

    blank: '# My Node\n\nWrite here using **The Node Language**.\n',
  };

  function toggleChecklistLine(md, targetIdx, checked) {
    const lines = String(md || '').split('\n');
    let seen = 0;
    let fenceLen = 0;
    for (let i = 0; i < lines.length; i += 1) {
      const fm = lines[i].match(/^(`{3,})/);
      if (fm) {
        if (fenceLen === 0) fenceLen = fm[1].length;
        else if (fm[1].length >= fenceLen && /^\s*$/.test(lines[i].slice(fm[1].length))) fenceLen = 0;
        continue;
      }
      if (fenceLen > 0) continue;
      const tm = lines[i].match(/^([ \t]*[-*]\s+\[)([ xX])(\]\s+.*)$/);
      if (tm) {
        if (seen === targetIdx) {
          lines[i] = `${tm[1]}${checked ? 'x' : ' '}${tm[3]}`;
          break;
        }
        seen += 1;
      }
    }
    return lines.join('\n');
  }

  function encodeDocHash(str) {
    try {
      const bytes = new TextEncoder().encode(String(str || ''));
      let bin = '';
      for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
      return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    } catch {
      return '';
    }
  }

  function decodeDocHash(hashStr) {
    try {
      const raw = String(hashStr || '');
      if (!raw.startsWith('#doc=')) return null;
      const b64 = raw.slice(5).replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
      const bin = atob(padded);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder().decode(bytes);
    } catch {
      return null;
    }
  }

  function applyInitialTheme() {
    let saved = '';
    try { saved = localStorage.getItem(THEME_KEY) || ''; } catch { /* ignore */ }
    const theme = saved === 'light' || saved === 'dark'
      ? saved
      : (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', theme);
  }

  function init() {
    applyInitialTheme();
    const editor = document.getElementById('pg-editor');
    const preview = document.getElementById('pg-preview');
    const statsEl = document.getElementById('pg-stats');
    const lintPill = document.getElementById('pg-lint-pill');
    const presetSel = document.getElementById('pg-preset-select');
    const copyPromptBtn = document.getElementById('pg-copy-prompt-btn');
    const shareBtn = document.getElementById('pg-share-btn');
    const openFileInput = document.getElementById('pg-open-file-input');
    const openMdBtn = document.getElementById('pg-open-md-btn');
    const saveMdBtn = document.getElementById('pg-save-md-btn');
    const copyMdBtn = document.getElementById('pg-copy-md-btn');
    const themeBtn = document.getElementById('pg-theme-btn');
    const toastEl = document.getElementById('pg-toast');
    const verBadge = document.getElementById('pg-version-badge');
    const mainEl = document.getElementById('pg-main');
    const tabWrite = document.getElementById('pg-tab-write');
    const tabPreview = document.getElementById('pg-tab-preview');

    if (!editor || !preview) return;
    if (verBadge && window.ThreadsNodeLang && window.ThreadsNodeLang.NODE_LANGUAGE_SPEC) {
      verBadge.textContent = `v${window.ThreadsNodeLang.NODE_LANGUAGE_SPEC.version}`;
    }

    let toastTimer = null;
    const showToast = (msg, ms = 2600) => {
      if (!toastEl) return;
      toastEl.textContent = msg;
      toastEl.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { toastEl.hidden = true; }, ms);
    };

    let lastIssues = [];
    const renderAll = () => {
      const text = editor.value || '';
      preview.replaceChildren();
      const renderFn =
        (window.ThreadsNodeLangRenderer && window.ThreadsNodeLangRenderer.render) ||
        (window.ThreadsUI && window.ThreadsUI.renderMarkdown);
      if (renderFn) {
        renderFn(preview, text, {
          onToggleChecklist: (taskIdx, checked) => {
            editor.value = toggleChecklistLine(editor.value, taskIdx, checked);
            renderAll();
          },
        });
      }
      if (window.ThreadsNodeLang && window.ThreadsNodeLang.lintNodeMarkdown) {
        const res = window.ThreadsNodeLang.lintNodeMarkdown(text);
        const issues = [...(res.errors || []), ...(res.warnings || [])];
        lastIssues = issues;
        if (lintPill) {
          lintPill.classList.remove('is-ok', 'is-warn', 'is-error');
          if (issues.length === 0) {
            lintPill.classList.add('is-ok');
            lintPill.textContent = '✓ Valid';
            lintPill.title = 'No lint issues detected';
          } else if ((res.errors || []).length > 0) {
            lintPill.classList.add('is-error');
            lintPill.textContent = issues.length === 1 ? '⚠ 1 error' : `⚠ ${issues.length} issues`;
            lintPill.title = issues.map((i) => i.message).join('\n');
          } else {
            lintPill.classList.add('is-warn');
            lintPill.textContent = issues.length === 1 ? '⚠ 1 warning' : `⚠ ${issues.length} warnings`;
            lintPill.title = issues.map((i) => i.message).join('\n');
          }
        }
        if (statsEl) {
          const st = res.stats || {};
          const parts = [
            `TeX: ${st.texMath || 0}`,
            `Cloze: ${st.cloze || 0}`,
            `Quizzes: ${st.quiz || 0}`,
            ...(st.checks ? [`Checks: ${st.checks}`] : []),
            ...(st.cards ? [`Cards: ${st.cards}`] : []),
            ...(st.steps ? [`Steps: ${st.steps}`] : []),
            `JS Cells: ${st.jsCells || 0}`,
            `Apps: ${st.appWidgets || 0}`,
            ...(st.footnotes ? [`Footnotes: ${st.footnotes}`] : []),
          ];
          statsEl.textContent = parts.join(' · ');
        }
      }
    };

    let timer = null;
    editor.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(renderAll, 80);
    });

    if (lintPill) {
      lintPill.addEventListener('click', () => {
        if (lastIssues.length === 0) {
          showToast('✓ Clean Node Language Markdown!');
        } else {
          showToast(`⚠ ${lastIssues.slice(0, 2).map((i) => i.message).join(' · ')}`, 4800);
        }
      });
    }

    let currentFilename = '';
    if (presetSel) {
      presetSel.addEventListener('change', () => {
        const key = presetSel.value;
        currentFilename = '';
        editor.value = PRESETS[key] !== undefined ? PRESETS[key] : PRESETS.lecture;
        renderAll();
      });
    }

    const openLocalMarkdownFile = async (file) => {
      if (!file) return;
      let text = '';
      try {
        text = (await file.text()).replace(/^\uFEFF/, '');
      } catch {
        showToast('Could not read file');
        return;
      }
      currentFilename = file.name || '';
      editor.value = text;
      renderAll();
      showToast(`✓ Opened ${file.name || 'file'}`);
    };

    if (openMdBtn && openFileInput) {
      openMdBtn.addEventListener('click', () => openFileInput.click());
      openFileInput.addEventListener('change', () => {
        const file = openFileInput.files && openFileInput.files[0];
        openLocalMarkdownFile(file);
        openFileInput.value = '';
      });
    }

    if (saveMdBtn) {
      saveMdBtn.addEventListener('click', () => {
        const content = editor.value || '';
        const filename = currentFilename || (window.ThreadsNodeLang && window.ThreadsNodeLang.deriveNodeFilename
          ? window.ThreadsNodeLang.deriveNodeFilename(content, 'node')
          : 'node.md');
        const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showToast(`✓ Saved ${filename}`);
      });
    }

    if (mainEl) {
      mainEl.addEventListener('dragover', (e) => {
        e.preventDefault();
        mainEl.classList.add('is-dragover');
      });
      mainEl.addEventListener('dragleave', (e) => {
        if (e.target === mainEl || !mainEl.contains(e.relatedTarget)) {
          mainEl.classList.remove('is-dragover');
        }
      });
      mainEl.addEventListener('drop', (e) => {
        e.preventDefault();
        mainEl.classList.remove('is-dragover');
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) openLocalMarkdownFile(file);
      });
    }

    if (copyPromptBtn) {
      copyPromptBtn.addEventListener('click', async () => {
        const base = new URL('../', window.location.href).href;
        const prompt = window.ThreadsNodeLang && window.ThreadsNodeLang.buildNodeLanguagePrompt
          ? window.ThreadsNodeLang.buildNodeLanguagePrompt('', base)
          : '';
        if (!prompt) return;
        try {
          await navigator.clipboard.writeText(prompt);
          showToast('✓ Copied AI prompt — paste into Claude, Grok, or ChatGPT');
        } catch {
          window.prompt('Copy AI prompt:', prompt);
        }
      });
    }

    if (shareBtn) {
      shareBtn.addEventListener('click', async () => {
        const encoded = encodeDocHash(editor.value || '');
        if (!encoded) return;
        const shareUrl = `${window.location.origin}${window.location.pathname}#doc=${encoded}`;
        try {
          window.history.replaceState(null, '', `#doc=${encoded}`);
        } catch {
          // ignore
        }
        try {
          await navigator.clipboard.writeText(shareUrl);
          showToast('✓ Shareable playground link copied!');
        } catch {
          showToast('✓ URL updated — copy it from the address bar');
        }
      });
    }

    if (copyMdBtn) {
      copyMdBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(editor.value || '');
          showToast('✓ Copied Markdown');
        } catch {
          window.prompt('Copy Markdown:', editor.value || '');
        }
      });
    }

    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        try { localStorage.setItem(THEME_KEY, next); } catch { /* ignore */ }
      });
    }

    const setMobileMode = (mode) => {
      if (!mainEl || !tabWrite || !tabPreview) return;
      const showPreview = mode === 'preview';
      mainEl.classList.toggle('is-show-preview', showPreview);
      mainEl.classList.toggle('is-show-write', !showPreview);
      tabPreview.classList.toggle('is-active', showPreview);
      tabWrite.classList.toggle('is-active', !showPreview);
      tabPreview.setAttribute('aria-selected', showPreview ? 'true' : 'false');
      tabWrite.setAttribute('aria-selected', showPreview ? 'false' : 'true');
    };
    if (tabWrite) tabWrite.addEventListener('click', () => setMobileMode('write'));
    if (tabPreview) tabPreview.addEventListener('click', () => setMobileMode('preview'));

    const sharedDoc = decodeDocHash(window.location.hash);
    editor.value = sharedDoc !== null ? sharedDoc : PRESETS.lecture;
    renderAll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
