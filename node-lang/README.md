# The Node Language (`v1.3` — Teacher Edition)

**The plain-text language built for teachers, students, and AI course creators.**

Write an entire lecture — learning objectives, definitions, step-by-step derivations, worked solutions, flashcards, auto-graded numeric & short-answer checks, quizzes, grading rubrics, runnable labs, and interactive visualizers — in **one plain `.md` file**.

Readable by humans. Effortless for AI. Runs offline with **zero LMS lock-in**.

- **Try it live:** [Interactive Playground](https://max-dtu.github.io/threads/node-lang/playground.html) *(share any lesson with `#doc=` links)*
- **Full specification:** [SPEC.md](./SPEC.md)
- **Examples:** [examples/lecture.md](./examples/lecture.md) · [examples/cheat-sheet.md](./examples/cheat-sheet.md)
- **License:** [MIT](./LICENSE) · **Reference host app:** [Threads](https://max-dtu.github.io/threads/)

---

## Design Principles
- **Never break raw readability** — every lesson stays clean, legible plain text in Notepad, Git, email, or an AI chat with zero cryptic syntax.
- **Progressive enhancement only** — you only need somewhere to write and a previewer/renderer that makes already-readable text even clearer and interactive.
- **Transparent reporter** — never silently swallow or guess around broken syntax; report exact `Line N:` diagnostics in plain English so humans and AI can fix issues fast.
- **Backwards-compatible** — documents written today must keep rendering cleanly in future versions; additions only extend and never break existing content.

## Why Teachers & AI Course Creators Love It

```markdown
> [!OBJECTIVES] By the end of this lesson
> - Compute Ridge regression gradients
> - Explain how $\lambda$ controls variance

:::steps Worked Derivation
1. Start with $f(x) = x^2 + 2x$
2. Differentiate: $f'(x) = 2x + 2$
3. Set $f'(x) = 0 \implies x = -1$
:::

:::cards Key Terms
Overfitting :: Low training error, high test error.
L2 Penalty :: $\lambda \|\mathbf{w}\|_2^2$
:::

Check: What is $\frac{d}{dx}(x^3)$ at $x = 2$?
Answer: 12
Hint: Use the power rule $3x^2$.
Explain: $3(2)^2 = 12$.
```

Everything above stays **100% readable as plain text** in GitHub, VS Code, or Obsidian — and turns into an interactive, offline lesson inside the Playground, Threads, or any app that loads `node-lang/`.

## Tiny, Memorable Grammar
- **Inline:** `==highlight==`, `{{cloze}}`, `$math$`, `[^1]` footnotes
- **Boxes:** `> [!OBJECTIVES|DEFINITION|THEOREM|EXAMPLE|EXERCISE|NOTE|TIP|WARNING]`
- **Blocks:** `:::cards`, `:::steps`, `:::solution`, `:::rubric`, `:::details`
- **Micro-checks:** `Quiz:` (single/multi-select + `Explain:`) and `Check:` (text or numeric `± tol` + `Hint:` + `Explain:`)
- **Compute:** ```` ```js ```` (runnable headless cell), ```` ```app ```` (sandboxed offline mini-app), ```` ```mermaid ```` (diagrams)

## Quick Start

### 1. Ask Any AI to Write a Lesson
Paste this into Claude, Grok, ChatGPT, or Antigravity:

```text
Follow https://max-dtu.github.io/threads/node-lang/SPEC.md and write a complete interactive lecture on Gradient Descent.
```

Then paste the output straight into the [Playground](https://max-dtu.github.io/threads/node-lang/playground.html), click **Share Link** to send students a `#doc=` URL, or import a full course into [Threads](https://max-dtu.github.io/threads/).

### 2. For EdTech Builders — Drop Into Any Website (Zero Dependencies)
```html
<link rel="stylesheet" href="node-lang/styles.css" />
<div id="lesson" class="message-text"></div>

<script src="node-lang/renderer.js"></script>
<script>
  window.ThreadsNodeLangRenderer.render(
    document.getElementById('lesson'),
    '# Hello\n\n:::cards\nSlope :: $\\frac{\\Delta y}{\\Delta x}$\n:::'
  );
</script>
```

### 3. Validate or Generate Prompts in Node.js
```js
const { buildNodeLanguagePrompt, lintNodeMarkdown } = require('./node-lang');

const prompt = buildNodeLanguagePrompt('Linear Algebra');
const check = lintNodeMarkdown('# Intro\n\nCheck: 2+2?\nAnswer: 4');
console.log(check.ok, check.stats);
```

## Compliance Tiers
- **Level 1 — Core Node Language:** 100% portable plain Markdown, pedagogical blocks, math, code, diagrams, embeds, mini-apps, and footnotes.
- **Level 2 — Host Extensions *(optional)*:** `[vote-options:]`, `[quick-replies:]`, `[bot-commands:]`, `[reply-to:]`, `Summary:`, and `Slide:` for verifiable/chat hosts like Threads.
