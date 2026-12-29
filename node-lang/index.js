(() => {
  'use strict';

  // Pure, DOM-free canonical specification & linter for The Node Language (v1.1).
  // Standalone open module — works in browsers (<script>), Node (require), and Threads CLI.
  // Single source of truth consumed by:
  //   - node-lang/playground.html (live split-pane browser playground)
  //   - ai/gen-docs.mjs (auto-generates node-lang.md & node-lang/SPEC.md)
  //   - web/md-editor.js (auto-renders #composer-help-pop + 1-click Copy for AI)
  //   - web/split-editor.js (quiet, non-blocking lint pill in node editor)
  //   - core/workspace-domain.js (validateWorkspaceBundle)
  //   - ai/agent-api.js (window.ThreadsAgent.getNodeLanguage & WebMCP)
  //   - cli/threads.mjs (`threads spec`)

  const SUPPORTED_TEX_MACROS = new Set([
    'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'varepsilon',
    'zeta', 'eta', 'theta', 'vartheta', 'iota', 'kappa',
    'lambda', 'mu', 'nu', 'xi', 'pi', 'rho', 'sigma',
    'tau', 'upsilon', 'phi', 'varphi', 'chi', 'psi', 'omega',
    'Gamma', 'Delta', 'Theta', 'Lambda', 'Xi', 'Pi',
    'Sigma', 'Phi', 'Psi', 'Omega', 'ell', 'hbar',
    'partial', 'nabla', 'infty', 'pm', 'mp', 'times',
    'cdot', 'div', 'circ', 'star', 'oplus', 'otimes',
    'leq', 'le', 'geq', 'ge', 'neq', 'ne',
    'approx', 'sim', 'simeq', 'cong', 'equiv', 'propto',
    'to', 'rightarrow', 'leftarrow', 'mapsto',
    'Rightarrow', 'Leftarrow', 'implies', 'iff',
    'uparrow', 'downarrow', 'updownarrow',
    'Uparrow', 'Downarrow', 'Updownarrow',
    'nearrow', 'searrow', 'swarrow', 'nwarrow',
    'leftrightarrow', 'Leftrightarrow',
    'longrightarrow', 'longleftarrow', 'longleftrightarrow',
    'Longrightarrow', 'Longleftarrow', 'Longleftrightarrow',
    'hookrightarrow', 'hookleftarrow', 'twoheadrightarrow',
    'in', 'notin', 'subset', 'subseteq', 'supset', 'supseteq',
    'cup', 'cap', 'setminus', 'emptyset', 'varnothing',
    'forall', 'exists', 'neg', 'land', 'lor',
    'top', 'bot', 'vdash', 'models',
    'perp', 'parallel', 'mid', 'angle', 'triangle',
    'therefore', 'because', 'sum', 'prod', 'int', 'iint', 'oint',
    'bullet', 'ast', 'diamond', 'prime', 'dagger', 'ddagger',
    'Re', 'Im', 'aleph', 'square', 'blacksquare',
    'checkmark', 'degree', 'colon',
    'dots', 'ldots', 'cdots', 'vdots', 'ddots',
    'langle', 'rangle', 'lceil', 'rceil', 'lfloor', 'rfloor',
    'thinspace', 'enspace', 'quad', 'qquad',
    'hat', 'widehat', 'bar', 'overline', 'vec', 'tilde', 'widetilde', 'dot', 'ddot',
    'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan',
    'sinh', 'cosh', 'tanh', 'log', 'ln', 'exp', 'lim', 'limsup', 'liminf',
    'sup', 'inf', 'max', 'min', 'arg', 'argmax', 'argmin', 'det', 'dim', 'Pr', 'deg', 'gcd', 'mod', 'softmax',
    'begin', 'end', 'frac', 'dfrac', 'tfrac', 'binom', 'sqrt',
    'text', 'mathrm', 'operatorname', 'mathbb', 'mathbf', 'boldsymbol', 'bm', 'mathcal',
    'left', 'right', 'big', 'Big', 'bigg',
    'boxed', 'underset', 'overset', 'stackrel', 'underbrace', 'color', 'phantom',
    'displaystyle', 'textstyle', 'limits', 'nolimits',
  ]);

  const UNSUPPORTED_TEX_MACROS = [
    'newcommand',
    'def',
    'tikz',
    'includegraphics',
    'href',
    'usepackage',
  ];

  const NODE_LANGUAGE_SPEC = {
    name: 'The Node Language',
    version: '1.3',
    specFile: 'node-lang.md',
    playgroundUrl: 'node-lang/playground.html',
    repoDir: 'node-lang/',
    designPrinciples: [
      '**Never break raw readability** — every lesson must stay clean, legible plain text in Notepad, Git, email, or an AI chat with zero cryptic syntax.',
      '**Progressive enhancement only** — you only need a place to write and a previewer/renderer that makes already-readable text even clearer and interactive.',
      '**Transparent reporter** — never silently swallow or guess around broken syntax; report exact `Line N:` diagnostics in plain English so humans and AI can fix issues fast.',
      '**Backwards-compatible** — documents written today must keep rendering cleanly in future versions; additions only extend and never break existing content.',
    ],
    authoringRules: [
      'Start every node with a `# Heading` and a 1–2 sentence summary (collapsed bubbles show the heading + first ~2 lines, and headings build the Outline rail).',
      'Output raw Markdown directly — do not wrap the entire response in an outer ```markdown fence.',
      'Never invent `media:<id>` links when generating text to paste (use ```mermaid, ```app, or public HTTPS URLs instead).',
      'Keep ```app mini-apps 100% self-contained offline (no external CDN `<script>` or `<link>` tags).',
      'Use 4-backtick fences (````) whenever wrapping an example that contains ``` code blocks or :::details.',
      'Stick to the offline TeX MathML subset (supports \\boxed, \\underset, \\overset, \\underbrace, \\|, \\color, matrix, array; avoid \\newcommand, \\tikz, \\usepackage).',
    ],
    sections: [
      {
        id: 'structure',
        tier: 'core',
        title: 'Structure & Formatting',
        items: [
          { syntax: '# Heading', desc: 'Heading (## / ### / #### build Outline rail)' },
          { syntax: '**bold** *italic*', desc: 'Bold, italic' },
          { syntax: '~~text~~', desc: 'Strikethrough' },
          { syntax: '==highlight==', desc: 'Inline author highlight' },
          { syntax: '- item / 1. item', desc: 'Bullet or numbered list (supports nested indentation)' },
          { syntax: '- [ ] task', desc: 'Clickable checklist (- [x] done; persisted locally)' },
          { syntax: '> quote', desc: 'Blockquote' },
          { syntax: '---', desc: 'Divider / next slide' },
          { syntax: '`code`', desc: 'Inline code (``` / ```` fenced blocks with Copy)' },
          { syntax: '| A | B |', desc: 'Table with :-- / :-: / --: alignment' },
          { syntax: '[^1] / [^1]: note', desc: 'Footnotes with automatic numbering & bottom section' },
          { syntax: '[[Thread name]]', desc: 'Wikilink with automatic backlinks' },
          { syntax: '#tag', desc: 'Tag (click to filter across nodes)' },
        ],
      },
      {
        id: 'study',
        tier: 'core',
        title: 'Study, Teaching & Interactive Blocks',
        items: [
          { syntax: '{{hidden answer}}', desc: 'Active-recall cloze blank (click to reveal)' },
          { syntax: 'Quiz:', desc: 'Single/multi-select (- [x]) + optional Explain: line' },
          { syntax: 'Check:', desc: 'Short-answer / numeric (± tol) + Answer:, Hint:, Explain:' },
          { syntax: ':::cards [Title]', desc: 'Interactive flashcard deck (Front :: Back per line)' },
          { syntax: ':::steps [Title]', desc: 'Step-by-step progressive reveal (Next Step →)' },
          { syntax: ':::solution [Title]', desc: 'Collapsible Worked Solution container' },
          { syntax: ':::rubric [Title]', desc: 'Grading rubric that auto-sums (N pts) live' },
          { syntax: '> [!OBJECTIVES] / [!TIP]', desc: 'Academic & dev callouts (OBJECTIVES, DEFINITION, THEOREM, EXAMPLE, EXERCISE, NOTE, TIP, IMPORTANT, WARNING, CAUTION)' },
          { syntax: ':::details Title', desc: 'Collapsible drawer for hints or notes (close with :::)' },
        ],
      },
      {
        id: 'compute',
        tier: 'core',
        title: 'Math, Code & Diagrams',
        items: [
          { syntax: '$x^2$ / $$ ... $$', desc: 'Offline TeX MathML (incl. \\boxed, \\underset, \\underbrace, \\|, matrix)' },
          { syntax: '```js', desc: 'Runnable headless JS cell (console.log + last expression)' },
          { syntax: '```py / sql / bash / html', desc: 'Syntax-highlighted code block with Copy button' },
          { syntax: '```mermaid', desc: 'Themed SVG diagram (flowchart, sequence, state, ER, class)' },
        ],
      },
      {
        id: 'media',
        tier: 'core',
        title: 'Embeds, Media & Mini-Apps',
        items: [
          {
            syntax: '```embed',
            desc: 'Click-to-load website or video embed',
            example: '```embed\nurl: https://example.com\ntitle: My Web App\nheight: 400\n```',
          },
          { syntax: '[embed:Title](https://...)', desc: 'Quick inline embed (bare YouTube/Vimeo auto-cards)' },
          {
            syntax: '```app',
            desc: 'Sandboxed offline HTML/CSS/JS widget (160–900 px)',
            example: '```app\n<!-- title: Counter -->\n<!-- height: 220 -->\n<button id="b">0</button>\n<script>b.onclick=()=>b.textContent++</script>\n```',
          },
          { syntax: '![image.png|1386x1090 (1.27:1)](media:id)', desc: 'Local media (resize first number to keep ratio)' },
        ],
      },
      {
        id: 'directives',
        tier: 'host',
        title: 'Host Extensions (Verifiable Streams & Publishing)',
        items: [
          { syntax: '[vote-options:A|B|C]', desc: 'Signed group poll (verifiable threads)' },
          { syntax: '[quick-replies:A|B|C]', desc: 'One-tap signed reply pills under a node' },
          { syntax: '[bot-commands:/cmd - Desc]', desc: 'Custom slash commands surfaced in / menu' },
          { syntax: '[reply-to:<nodeId>]', desc: 'Nested reply grouped under a parent node' },
          { syntax: 'Summary:', desc: 'Shown in Summary view for published pages' },
          { syntax: 'Slide:', desc: 'Teacher slide (hidden in Book view)' },
        ],
      },
    ],
    shortcuts: [
      { keys: 'Ctrl/⌘ + Enter', desc: 'Send' },
      { keys: 'Esc', desc: 'Cancel edit / collapse editor' },
      { keys: '/', desc: 'Open slash command menu' },
    ],
  };

  function normalizeBaseUrl(siteUrl) {
    const raw = String(siteUrl || 'https://max-dtu.github.io/threads/').trim();
    return raw.endsWith('/') ? raw : `${raw}/`;
  }

  function buildNodeLanguageMarkdown(siteUrl = 'https://max-dtu.github.io/threads/') {
    const base = normalizeBaseUrl(siteUrl);
    const lines = [
      `# ${NODE_LANGUAGE_SPEC.name} (v${NODE_LANGUAGE_SPEC.version})`,
      '',
      '> Auto-generated from `NODE_LANGUAGE_SPEC` in `node-lang/index.js`. Do not edit by hand — run `node ai/gen-docs.mjs`.',
      '',
      `**${NODE_LANGUAGE_SPEC.name}** is the plain-Markdown language understood by every Threads node editor, previewer, mobile app, CLI, and AI agent — and open for any app to adopt.`,
      '',
      `- App URL: ${base}`,
      `- Live Playground: ${base}${NODE_LANGUAGE_SPEC.playgroundUrl}`,
      `- Canonical Spec URL: ${base}${NODE_LANGUAGE_SPEC.specFile}`,
      `- Standalone Package Folder: ${base}${NODE_LANGUAGE_SPEC.repoDir}`,
      `- Full Workspace Guide (multi-thread JSON): ${base}llms.txt`,
    ];

    lines.push('', '## Design Principles');
    NODE_LANGUAGE_SPEC.designPrinciples.forEach((p) => {
      lines.push(`- ${p}`);
    });
    lines.push('', '## Authoring Rules (for Humans & AI)');

    NODE_LANGUAGE_SPEC.authoringRules.forEach((rule, idx) => {
      lines.push(`${idx + 1}. ${rule}`);
    });

    const coreSections = NODE_LANGUAGE_SPEC.sections.filter((s) => s.tier !== 'host');
    const hostSections = NODE_LANGUAGE_SPEC.sections.filter((s) => s.tier === 'host');
    lines.push('', '## Level 1 — Core Node Language (Portable Across Any Host)');
    for (const sec of coreSections) {
      lines.push('', `### ${sec.title}`);
      for (const item of sec.items) {
        lines.push(`- **\`${item.syntax}\`** — ${item.desc}`);
        if (item.example) {
          lines.push('', '````markdown', item.example, '````', '');
        }
      }
    }
    if (hostSections.length > 0) {
      lines.push('', '## Level 2 — Host Extensions (Optional, e.g. Threads Verifiable Streams)');
      for (const sec of hostSections) {
        for (const item of sec.items) {
          lines.push(`- **\`${item.syntax}\`** — ${item.desc}`);
        }
      }
    }

    lines.push(
      '',
      '## Examples',
      '',
      '### Active-Recall Quiz (Single, Multi-Select & Explain)',
      '```markdown',
      'Quiz: What does gradient descent minimize?',
      '- [x] The loss function',
      '- [ ] The dataset size',
      'Explain: Gradients point uphill, so stepping opposite lowers the loss.',
      '```',
      '',
      '### Short-Answer & Numeric Auto-Check (`Check:`)',
      '```markdown',
      'Check: What is $\\frac{d}{dx}(x^3)$ at $x = 2$?',
      'Answer: 12',
      'Hint: Use the power rule $3x^2$.',
      'Explain: $3(2)^2 = 12$.',
      '```',
      '',
      '### Flashcards (`:::cards`), Steps (`:::steps`), Solution (`:::solution`) & Rubric (`:::rubric`)',
      '```markdown',
      ':::cards Key Terms',
      'Overfitting :: Low training error, high test error.',
      'L2 Penalty :: $\\lambda \\|\\mathbf{w}\\|_2^2$',
      ':::',
      '',
      ':::steps Worked Derivation',
      '1. Start with $f(x) = x^2 + 2x$',
      '2. Differentiate: $f\'(x) = 2x + 2$',
      '3. Set $f\'(x) = 0 \\implies x = -1$',
      ':::',
      '',
      ':::solution Final Answer',
      'The global minimum is at $x = -1$ with $f(-1) = -1$.',
      ':::',
      '',
      ':::rubric Lab Grading',
      '- [ ] Correct objective formula (4 pts)',
      '- [ ] Working JS simulation (6 pts)',
      ':::',
      '```',
      '',
      '### Callout Card & Collapsible Hint',
      '```markdown',
      '> [!TIP] Key Intuition',
      '> Lowering the learning rate stabilizes updates when loss oscillates.',
      '',
      ':::details Show Worked Hint',
      'Compute the gradient first, then step opposite its sign.',
      ':::',
      '```',
      '',
      '### Runnable JS Cell (` ```js `) vs Interactive Mini-App (` ```app `)',
      '- Use **` ```js `** for headless math/logic (no DOM or Canvas; prints `console.log(...)` and auto-prints the final expression value).',
      '- Use **` ```app `** for interactive UI (sliders, Canvas/SVG plots, drills) inside a strict offline `sandbox="allow-scripts"` iframe with no external CDNs.',
      '',
      '### Mermaid Diagram',
      '````markdown',
      '```mermaid',
      'flowchart LR',
      '  A[Input] --> B[Model] --> C[Loss]',
      '```',
      '````',
      '',
      '## Offline TeX MathML Subset',
      'Threads renders math using its built-in offline TeX-to-MathML converter (not full KaTeX/LaTeX).',
      '',
      '- **Supported highlights:** `\\frac`, `\\dfrac`, `\\tfrac`, `\\sqrt[n]{x}`, `\\binom`, `\\boxed`, `\\underset`, `\\overset`, `\\underbrace`, `\\color`, `\\phantom`, `\\|`, Greek letters, operators/arrows/sets, `\\mathbb{C,E,F,H,N,P,Q,R,Z}`, `\\mathbf`, `\\boldsymbol`, `\\bm`, `\\mathcal`, `\\text`, `\\mathrm`, `\\operatorname`, accents (`\\hat`, `\\bar`, `\\overline`, `\\vec`, `\\tilde`, `\\dot`, `\\ddot`), functions (`\\sin`..`\\softmax`), and environments `matrix`, `pmatrix`, `bmatrix`, `Bmatrix`, `vmatrix`, `Vmatrix`, `cases`, `aligned`, `array`.',
      `- **Avoid (unsupported):** ${UNSUPPORTED_TEX_MACROS.map((m) => `\`\\${m}\``).join(', ')}.`,
      '',
      '## Editor Shortcuts',
      ...NODE_LANGUAGE_SPEC.shortcuts.map((s) => `- **\`${s.keys}\`** — ${s.desc}`),
      '',
      '## Verify Before Pasting / Importing',
      '- In the browser: open the desktop node editor and watch for the quiet amber lint pill (hidden when clean).',
      '- Via CLI: `node cli/threads.mjs spec` (prints this spec) or `node cli/threads.mjs spec --prompt "<topic>"`.',
      '- Via browser agent: `await window.ThreadsAgent.getNodeLanguage()`.',
      ''
    );

    return lines.join('\n').replace(/\n{3,}/g, '\n\n');
  }

  function buildNodeLanguagePrompt(topicHint = '', siteUrl = 'https://max-dtu.github.io/threads/') {
    const base = normalizeBaseUrl(siteUrl);
    const topic = String(topicHint || '').trim();
    const taskLine = topic
      ? `Write a complete, rich node about: **${topic}**.`
      : 'Write a complete, rich node for the topic I give you next.';
    return [
      `You are writing content in **${NODE_LANGUAGE_SPEC.name} v${NODE_LANGUAGE_SPEC.version}** so I can paste it directly into a Threads node editor.`,
      `Reference spec: ${base}${NODE_LANGUAGE_SPEC.specFile}`,
      '',
      taskLine,
      '',
      'Follow these exact rules:',
      ...NODE_LANGUAGE_SPEC.authoringRules.map((r, i) => `${i + 1}. ${r}`),
      '',
      'Available constructs you may use:',
      '- Headings `#`–`####`, **bold**, *italic*, ~~strike~~, ==highlight==, nested lists, clickable `- [ ]` checklists, aligned `| tables |`, `[^1]` footnotes, `---` dividers, `[[wikilinks]]`, `#tags`',
      '- Active-recall blanks: `{{hidden answer}}`',
      '- Interactive quizzes: `Quiz: Question`, `- [x]`/`- [ ]` (supports multi-select!), optional `Explain: ...`',
      '- Short-answer/numeric auto-check: `Check: Question`, `Answer: 12` (or `3.14 ± 0.01` or `a|b`), optional `Hint:` & `Explain:`',
      '- Flashcard deck: `:::cards Title` with `Front :: Back` lines, closed by `:::`',
      '- Step-by-step reveal: `:::steps Title` with numbered items, closed by `:::`',
      '- Worked solution & auto-summing rubric: `:::solution Title` ... `:::` and `:::rubric Title` with `- [ ] Criterion (N pts)` ... `:::`',
      '- Academic & dev callouts (full Markdown body): `> [!OBJECTIVES|DEFINITION|THEOREM|EXAMPLE|EXERCISE|NOTE|TIP|IMPORTANT|WARNING|CAUTION] Title`',
      '- Collapsible hints/solutions: `:::details Title` ... `:::`',
      '- Offline TeX math: `$inline$` and `$$block$$` (supports `\\frac`, `\\sqrt`, `\\binom`, `\\boxed`, `\\underset`, `\\overset`, `\\underbrace`, `\\|`, `\\color`, `\\mathbb`, `\\mathbf`, `\\mathcal`, `\\text`, `\\operatorname`, `matrix`/`pmatrix`/`bmatrix`/`cases`/`aligned`/`array`; avoid `' + UNSUPPORTED_TEX_MACROS.map((m) => `\\${m}`).join(', ') + '`)',
      '- Headless runnable JS cells: ```` ```js ```` (`console.log` + auto-prints final expression; no DOM/Canvas)',
      '- Highlighted code blocks with Copy: `py`, `sql`, `bash`, `json`, `ts`, `css`, `html`, `xml` (use 4-backtick outer fence to wrap nested ` ``` ` blocks)',
      '- Offline interactive mini-apps: ```` ```app ```` with `<!-- title: ... -->` and `<!-- height: 220-600 -->` (no external CDNs)',
      '- Diagrams: ```` ```mermaid ```` (`flowchart`, `sequenceDiagram`, `stateDiagram-v2`, `erDiagram`, `classDiagram`)',
      '- Embeds: bare YouTube/Vimeo URL on its own line, or ```` ```embed ```` (`url:`, `title:`, `height:`)',
      '- Verifiable directives *(only if writing for a verifiable/collab thread)*: `[vote-options:A|B|C]`, `[quick-replies:A|B|C]`',
    ].join('\n');
  }

  function extractMediaRefs(text) {
    const ids = [];
    const seen = new Set();
    const re = /\(media:([^\s)]+)\)/g;
    let m;
    while ((m = re.exec(String(text || ''))) !== null) {
      const id = m[1];
      if (id && !seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    }
    return ids;
  }

  function lintNodeMarkdown(markdown, { knownMediaIds = null, allowMediaRefs = true } = {}) {
    const str = String(markdown || '');
    const errors = [];
    const warnings = [];
    const stats = {
      texMath: 0,
      cloze: 0,
      quiz: 0,
      jsCells: 0,
      appWidgets: 0,
      mermaidDiagrams: 0,
      embeds: 0,
      checklists: 0,
      tables: 0,
      callouts: 0,
      details: 0,
      solutions: 0,
      cards: 0,
      steps: 0,
      rubrics: 0,
      checks: 0,
      footnotes: 0,
    };
    if (!str) {
      return { ok: true, errors, warnings, stats };
    }

    const mediaRefs = extractMediaRefs(str);
    if (!allowMediaRefs && mediaRefs.length > 0) {
      for (const refId of mediaRefs) {
        warnings.push({
          code: 'raw_media_ref_in_paste',
          message: `Local media reference media:${refId} cannot resolve from pasted text`,
        });
      }
    } else if (knownMediaIds !== null) {
      const knownSet = knownMediaIds instanceof Set
        ? knownMediaIds
        : new Set(Array.isArray(knownMediaIds) ? knownMediaIds : []);
      for (const refId of mediaRefs) {
        if (!knownSet.has(refId)) {
          errors.push({
            code: 'missing_media_ref',
            message: `Missing media reference: media:${refId}`,
          });
        }
      }
    }

    // Fence-length-aware line scanner (supports 3+ backticks like ```` wrapping ```)
    const rawLines = str.split('\n');
    const nonFenceLines = [];
    let openFenceLen = 0;
    let openFenceLang = '';
    let openFenceBody = [];
    let openFenceStartLine = 0;
    for (let rawIdx = 0; rawIdx < rawLines.length; rawIdx += 1) {
      const line = rawLines[rawIdx];
      if (openFenceLen === 0) {
        const fm = line.match(/^[ \t]*(`{3,})([^\n]*)$/);
        if (fm) {
          openFenceLen = fm[1].length;
          openFenceLang = String(fm[2] || '').trim().toLowerCase();
          openFenceBody = [];
          openFenceStartLine = rawIdx + 1;
          nonFenceLines.push('');
          continue;
        }
        nonFenceLines.push(line);
      } else {
        nonFenceLines.push('');
        const closeRe = new RegExp(`^\\s*\`{${openFenceLen},}\\s*$`);
        if (closeRe.test(line)) {
          const lang = openFenceLang;
          const body = openFenceBody.join('\n');
          if (lang === 'js' || lang === 'javascript' || lang === 'run') {
            stats.jsCells += 1;
            try {
              // Parse syntax only — never invoke the constructed function.
              // eslint-disable-next-line no-new-func
              new Function(body);
            } catch (err) {
              // Under strict browser CSP (no 'unsafe-eval'), new Function throws EvalError.
              // Skip syntax checking there instead of emitting a false-positive js_syntax_error.
              const isCspEvalBlock = Boolean(
                err && (err.name === 'EvalError' || /unsafe-eval|Content Security Policy/i.test(String(err.message || '')))
              );
              if (!isCspEvalBlock) {
                errors.push({
                  code: 'js_syntax_error',
                  line: openFenceStartLine,
                  message: `Line ${openFenceStartLine}: JS syntax error: ${err && err.message ? err.message : 'invalid syntax'}`,
                });
              }
            }
          } else if (lang === 'app' || lang === 'html-app') {
            stats.appWidgets += 1;
            if (/<script\b[^>]*\bsrc\s*=\s*["']https?:/i.test(body) || /<link\b[^>]*\bhref\s*=\s*["']https?:/i.test(body)) {
              warnings.push({
                code: 'app_external_cdn',
                line: openFenceStartLine,
                message: `Line ${openFenceStartLine}: Mini-app references an external CDN URL (keep \`\`\`app widgets self-contained offline)`,
              });
            }
          } else if (lang === 'mermaid') {
            stats.mermaidDiagrams += 1;
          } else if (lang === 'embed') {
            stats.embeds += 1;
          }
          openFenceLen = 0;
          openFenceLang = '';
          openFenceBody = [];
          openFenceStartLine = 0;
        } else {
          openFenceBody.push(line);
        }
      }
    }
    if (openFenceLen > 0) {
      errors.push({
        code: 'unclosed_code_fence',
        line: openFenceStartLine,
        message: `Line ${openFenceStartLine}: Unclosed code fence (missing closing \`\`\`)`,
      });
    }

    const noFences = nonFenceLines.join('\n');
    const noInlineCode = noFences.replace(/`[^`\n]+`/g, ' ');
    const lineAtOffset = (text, offset) => {
      let n = 1;
      for (let p = 0; p < offset && p < text.length; p += 1) {
        if (text.charCodeAt(p) === 10) n += 1;
      }
      return n;
    };
    const isCurrencySpan = (inner) =>
      /^\d+(?:,\d{3})*(?:\.\d+)?$/.test(inner.trim()) ||
      /^\d+(?:[.,]\d+)?\s+[a-zA-Z]{2,}/.test(inner.trim());

    const seenBadMacros = new Set();
    const checkTexExpr = (expr, lineNum) => {
      stats.texMath += 1;
      const macRe = /\\([a-zA-Z]+)/g;
      let mm;
      while ((mm = macRe.exec(expr)) !== null) {
        const macro = mm[1];
        if (!SUPPORTED_TEX_MACROS.has(macro) && !seenBadMacros.has(macro)) {
          seenBadMacros.add(macro);
          warnings.push({
            code: 'unsupported_tex_macro',
            line: lineNum,
            message: `Line ${lineNum}: Unsupported TeX macro \\${macro} (not in offline MathML renderer)`,
          });
        }
      }
    };

    const withoutDisplay = noInlineCode.replace(/\$\$([\s\S]+?)\$\$/g, (full, expr, offset) => {
      checkTexExpr(expr, lineAtOffset(noInlineCode, offset));
      return full.replace(/[^\n]/g, ' ');
    });
    withoutDisplay.replace(/(?<!\\)\$(?!\s)([^$\n]+?)(?<!\s)\$(?![0-9])/g, (full, expr, offset) => {
      if (isCurrencySpan(expr)) return full;
      checkTexExpr(expr, lineAtOffset(withoutDisplay, offset));
      return full;
    });

    const clozeMatches = noInlineCode.match(/\{\{[^}\n]+\}\}/g);
    if (clozeMatches) stats.cloze += clozeMatches.length;

    const embedLineMatches = noInlineCode.match(/^\[embed(?::[^\]]+)?\]\(https?:\/\/[^\s)]+\)$/gim);
    if (embedLineMatches) stats.embeds += embedLineMatches.length;

    const tableMatches = noInlineCode.match(/^\|?[\s:-]+\|[\s|:-]*$/gm);
    if (tableMatches) stats.tables += tableMatches.length;

    const lines = noFences.split('\n');
    const matchDir = (s, kw) =>
      String(s || '').match(new RegExp(`^(?:\\*\\*|__)?${kw}(?:\\*\\*|__)?\\s*:(?:\\*\\*|__)?\\s*(.+)$`, 'i'));
    let detailsOpenCount = 0;
    let otherBlockOpenCount = 0;
    let closeBlockCount = 0;
    let lastDetailsOpenLine = 0;
    let lastOtherBlockOpenLine = 0;
    for (let li = 0; li < lines.length; li += 1) {
      const trimmed = lines[li].trim();
      if (/^[-*]\s+\[[ xX]\]\s+/.test(trimmed)) {
        stats.checklists += 1;
      }
      if (/^>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION|OBJECTIVES|DEFINITION|THEOREM|EXAMPLE|EXERCISE)\]/i.test(trimmed)) {
        stats.callouts += 1;
      }
      const openM = trimmed.match(/^:::(details|solution|cards|steps|rubric)\b/i);
      if (openM) {
        const k = openM[1].toLowerCase();
        if (k === 'details') { detailsOpenCount += 1; lastDetailsOpenLine = li + 1; stats.details += 1; }
        else {
          otherBlockOpenCount += 1;
          lastOtherBlockOpenLine = li + 1;
          if (k === 'solution') stats.solutions += 1;
          else if (k === 'cards') stats.cards += 1;
          else if (k === 'steps') stats.steps += 1;
          else if (k === 'rubric') stats.rubrics += 1;
        }
      } else if (trimmed === ':::') {
        closeBlockCount += 1;
      }
      const nextNonEmpty = (arr, from) => {
        let p = from;
        while (p < arr.length && !arr[p].trim()) p += 1;
        return p;
      };
      if (matchDir(trimmed, 'check')) {
        const ansIdx = nextNonEmpty(lines, li + 1);
        if (ansIdx < lines.length && matchDir(lines[ansIdx].trim(), 'answer')) {
          stats.checks += 1;
        }
      }
      if (/^\[\^[a-zA-Z0-9_-]+\]:\s+/.test(trimmed)) {
        stats.footnotes += 1;
      }
      if (matchDir(trimmed, 'quiz')) {
        let hasOpt = false;
        let hasCorrect = false;
        const firstOptIdx = nextNonEmpty(lines, li + 1);
        for (let j = firstOptIdx; j < lines.length; j += 1) {
          const optLine = lines[j].trim();
          if (!optLine) {
            const peek = nextNonEmpty(lines, j + 1);
            if (peek < lines.length && /^[-*]\s+\[([ xX])\]\s+/.test(lines[peek].trim())) {
              j = peek - 1;
              continue;
            }
            break;
          }
          const optMatch = optLine.match(/^[-*]\s+\[([ xX])\]\s+/);
          if (!optMatch) break;
          hasOpt = true;
          if (optMatch[1].toLowerCase() === 'x') hasCorrect = true;
        }
        if (hasOpt) {
          stats.quiz += 1;
          if (!hasCorrect) {
            warnings.push({
              code: 'ungraded_quiz',
              line: li + 1,
              message: `Line ${li + 1}: Quiz block has no [x] correct answer marked`,
            });
          }
        }
      }
    }
    if (detailsOpenCount > closeBlockCount) {
      warnings.push({
        code: 'unclosed_details',
        line: lastDetailsOpenLine,
        message: `Line ${lastDetailsOpenLine}: Unclosed :::details block (missing closing :::)`,
      });
    } else if (detailsOpenCount + otherBlockOpenCount > closeBlockCount) {
      warnings.push({
        code: 'unclosed_block',
        line: lastOtherBlockOpenLine,
        message: `Line ${lastOtherBlockOpenLine}: Unclosed ::: container block (missing closing :::)`,
      });
    }

    return {
      ok: errors.length === 0,
      errors,
      warnings,
      stats,
    };
  }

  function deriveNodeFilename(markdown, fallback = 'node') {
    const src = String(markdown || '');
    const headingMatch = src.match(/^[ \t]*#{1,6}[ \t]+(.+?)[ \t]*#*$/m);
    let base = headingMatch ? headingMatch[1] : '';
    if (base) {
      base = base
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/\[\[([^\]]+)\]\]/g, '$1')
        .replace(/\{\{([^}]+)\}\}/g, '$1')
        .replace(/[`*~=$]/g, '');
    }
    const slugify = (s) =>
      String(s || '')
        .toLowerCase()
        .replace(/\.(node\.)?(md|markdown)$/i, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 64);
    const slug = slugify(base) || slugify(fallback) || 'node';
    return `${slug}.md`;
  }

  const api = {
    NODE_LANGUAGE_SPEC,
    SUPPORTED_TEX_MACROS,
    UNSUPPORTED_TEX_MACROS,
    buildNodeLanguageMarkdown,
    buildNodeLanguagePrompt,
    lintNodeMarkdown,
    deriveNodeFilename,
  };
  if (typeof window !== 'undefined') window.ThreadsNodeLang = api;
  if (typeof globalThis !== 'undefined') globalThis.ThreadsNodeLang = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
