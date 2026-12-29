# The Node Language (v1.3)

> Auto-generated from `NODE_LANGUAGE_SPEC` in `node-lang/index.js`. Do not edit by hand — run `node ai/gen-docs.mjs`.

**The Node Language** is the plain-Markdown language understood by every Threads node editor, previewer, mobile app, CLI, and AI agent — and open for any app to adopt.

- App URL: https://max-dtu.github.io/threads/
- Live Playground: https://max-dtu.github.io/threads/node-lang/playground.html
- Canonical Spec URL: https://max-dtu.github.io/threads/node-lang.md
- Standalone Package Folder: https://max-dtu.github.io/threads/node-lang/
- Full Workspace Guide (multi-thread JSON): https://max-dtu.github.io/threads/llms.txt

## Design Principles
- **Never break raw readability** — every lesson must stay clean, legible plain text in Notepad, Git, email, or an AI chat with zero cryptic syntax.
- **Progressive enhancement only** — you only need a place to write and a previewer/renderer that makes already-readable text even clearer and interactive.
- **Transparent reporter** — never silently swallow or guess around broken syntax; report exact `Line N:` diagnostics in plain English so humans and AI can fix issues fast.
- **Backwards-compatible** — documents written today must keep rendering cleanly in future versions; additions only extend and never break existing content.

## Authoring Rules (for Humans & AI)
1. Start every node with a `# Heading` and a 1–2 sentence summary (collapsed bubbles show the heading + first ~2 lines, and headings build the Outline rail).
2. Output raw Markdown directly — do not wrap the entire response in an outer ```markdown fence.
3. Never invent `media:<id>` links when generating text to paste (use ```mermaid, ```app, or public HTTPS URLs instead).
4. Keep ```app mini-apps 100% self-contained offline (no external CDN `<script>` or `<link>` tags).
5. Use 4-backtick fences (````) whenever wrapping an example that contains ``` code blocks or :::details.
6. Stick to the offline TeX MathML subset (supports \boxed, \underset, \overset, \underbrace, \|, \color, matrix, array; avoid \newcommand, \tikz, \usepackage).

## Level 1 — Core Node Language (Portable Across Any Host)

### Structure & Formatting
- **`# Heading`** — Heading (## / ### / #### build Outline rail)
- **`**bold** *italic*`** — Bold, italic
- **`~~text~~`** — Strikethrough
- **`==highlight==`** — Inline author highlight
- **`- item / 1. item`** — Bullet or numbered list (supports nested indentation)
- **`- [ ] task`** — Clickable checklist (- [x] done; persisted locally)
- **`> quote`** — Blockquote
- **`---`** — Divider / next slide
- **``code``** — Inline code (``` / ```` fenced blocks with Copy)
- **`| A | B |`** — Table with :-- / :-: / --: alignment
- **`[^1] / [^1]: note`** — Footnotes with automatic numbering & bottom section
- **`[[Thread name]]`** — Wikilink with automatic backlinks
- **`#tag`** — Tag (click to filter across nodes)

### Study, Teaching & Interactive Blocks
- **`{{hidden answer}}`** — Active-recall cloze blank (click to reveal)
- **`Quiz:`** — Single/multi-select (- [x]) + optional Explain: line
- **`Check:`** — Short-answer / numeric (± tol) + Answer:, Hint:, Explain:
- **`:::cards [Title]`** — Interactive flashcard deck (Front :: Back per line)
- **`:::steps [Title]`** — Step-by-step progressive reveal (Next Step →)
- **`:::solution [Title]`** — Collapsible Worked Solution container
- **`:::rubric [Title]`** — Grading rubric that auto-sums (N pts) live
- **`> [!OBJECTIVES] / [!TIP]`** — Academic & dev callouts (OBJECTIVES, DEFINITION, THEOREM, EXAMPLE, EXERCISE, NOTE, TIP, IMPORTANT, WARNING, CAUTION)
- **`:::details Title`** — Collapsible drawer for hints or notes (close with :::)

### Math, Code & Diagrams
- **`$x^2$ / $$ ... $$`** — Offline TeX MathML (incl. \boxed, \underset, \underbrace, \|, matrix)
- **````js`** — Runnable headless JS cell (console.log + last expression)
- **````py / sql / bash / html`** — Syntax-highlighted code block with Copy button
- **````mermaid`** — Themed SVG diagram (flowchart, sequence, state, ER, class)

### Embeds, Media & Mini-Apps
- **````embed`** — Click-to-load website or video embed

````markdown
```embed
url: https://example.com
title: My Web App
height: 400
```
````

- **`[embed:Title](https://...)`** — Quick inline embed (bare YouTube/Vimeo auto-cards)
- **````app`** — Sandboxed offline HTML/CSS/JS widget (160–900 px)

````markdown
```app
<!-- title: Counter -->
<!-- height: 220 -->
<button id="b">0</button>
<script>b.onclick=()=>b.textContent++</script>
```
````

- **`![image.png|1386x1090 (1.27:1)](media:id)`** — Local media (resize first number to keep ratio)

## Level 2 — Host Extensions (Optional, e.g. Threads Verifiable Streams)
- **`[vote-options:A|B|C]`** — Signed group poll (verifiable threads)
- **`[quick-replies:A|B|C]`** — One-tap signed reply pills under a node
- **`[bot-commands:/cmd - Desc]`** — Custom slash commands surfaced in / menu
- **`[reply-to:<nodeId>]`** — Nested reply grouped under a parent node
- **`Summary:`** — Shown in Summary view for published pages
- **`Slide:`** — Teacher slide (hidden in Book view)

## Examples

### Active-Recall Quiz (Single, Multi-Select & Explain)
```markdown
Quiz: What does gradient descent minimize?
- [x] The loss function
- [ ] The dataset size
Explain: Gradients point uphill, so stepping opposite lowers the loss.
```

### Short-Answer & Numeric Auto-Check (`Check:`)
```markdown
Check: What is $\frac{d}{dx}(x^3)$ at $x = 2$?
Answer: 12
Hint: Use the power rule $3x^2$.
Explain: $3(2)^2 = 12$.
```

### Flashcards (`:::cards`), Steps (`:::steps`), Solution (`:::solution`) & Rubric (`:::rubric`)
```markdown
:::cards Key Terms
Overfitting :: Low training error, high test error.
L2 Penalty :: $\lambda \|\mathbf{w}\|_2^2$
:::

:::steps Worked Derivation
1. Start with $f(x) = x^2 + 2x$
2. Differentiate: $f'(x) = 2x + 2$
3. Set $f'(x) = 0 \implies x = -1$
:::

:::solution Final Answer
The global minimum is at $x = -1$ with $f(-1) = -1$.
:::

:::rubric Lab Grading
- [ ] Correct objective formula (4 pts)
- [ ] Working JS simulation (6 pts)
:::
```

### Callout Card & Collapsible Hint
```markdown
> [!TIP] Key Intuition
> Lowering the learning rate stabilizes updates when loss oscillates.

:::details Show Worked Hint
Compute the gradient first, then step opposite its sign.
:::
```

### Runnable JS Cell (` ```js `) vs Interactive Mini-App (` ```app `)
- Use **` ```js `** for headless math/logic (no DOM or Canvas; prints `console.log(...)` and auto-prints the final expression value).
- Use **` ```app `** for interactive UI (sliders, Canvas/SVG plots, drills) inside a strict offline `sandbox="allow-scripts"` iframe with no external CDNs.

### Mermaid Diagram
````markdown
```mermaid
flowchart LR
  A[Input] --> B[Model] --> C[Loss]
```
````

## Offline TeX MathML Subset
Threads renders math using its built-in offline TeX-to-MathML converter (not full KaTeX/LaTeX).

- **Supported highlights:** `\frac`, `\dfrac`, `\tfrac`, `\sqrt[n]{x}`, `\binom`, `\boxed`, `\underset`, `\overset`, `\underbrace`, `\color`, `\phantom`, `\|`, Greek letters, operators/arrows/sets, `\mathbb{C,E,F,H,N,P,Q,R,Z}`, `\mathbf`, `\boldsymbol`, `\bm`, `\mathcal`, `\text`, `\mathrm`, `\operatorname`, accents (`\hat`, `\bar`, `\overline`, `\vec`, `\tilde`, `\dot`, `\ddot`), functions (`\sin`..`\softmax`), and environments `matrix`, `pmatrix`, `bmatrix`, `Bmatrix`, `vmatrix`, `Vmatrix`, `cases`, `aligned`, `array`.
- **Avoid (unsupported):** `\newcommand`, `\def`, `\tikz`, `\includegraphics`, `\href`, `\usepackage`.

## Editor Shortcuts
- **`Ctrl/⌘ + Enter`** — Send
- **`Esc`** — Cancel edit / collapse editor
- **`/`** — Open slash command menu

## Verify Before Pasting / Importing
- In the browser: open the desktop node editor and watch for the quiet amber lint pill (hidden when clean).
- Via CLI: `node cli/threads.mjs spec` (prints this spec) or `node cli/threads.mjs spec --prompt "<topic>"`.
- Via browser agent: `await window.ThreadsAgent.getNodeLanguage()`.
