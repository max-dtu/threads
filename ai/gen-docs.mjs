#!/usr/bin/env node
/**
 * Zero-dependency generator for Threads agent documentation.
 * Derives llms.txt and workspace-schema.json directly from the single
 * Capabilities Registry (THREADS_CAPABILITIES) in core/domain.js.
 *
 * Usage:
 *   node ai/gen-docs.mjs           (write llms.txt & workspace-schema.json)
 *   node ai/gen-docs.mjs --check   (fail with exit 1 if out of sync)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(SCRIPT_DIR, '..');

function loadCapabilities(rootDir = DEFAULT_ROOT) {
  const win = {};
  for (const rel of ['core/node-schema.js', 'node-lang/index.js', 'core/domain.js', 'core/workspace-domain.js', 'core/course-schedule.js']) {
    const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    new Function('window', src)(win);
  }
  const caps = win.ThreadsDomain && win.ThreadsDomain.THREADS_CAPABILITIES;
  if (!caps) {
    throw new Error('THREADS_CAPABILITIES missing from core/domain.js');
  }
  return { caps, nodeLang: win.ThreadsNodeLang };
}

function buildWorkspaceSchema(caps) {
  const { limits, nodeKinds, workspaceFormat } = caps;
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'https://max-dtu.github.io/threads/workspace-schema.json',
    title: `Threads Workspace Bundle (${workspaceFormat})`,
    description: 'Flexible multi-thread JSON format allowing humans and AI agents to create any number of Threads (1, 3, 12, etc.) with full metadata, typed nodes, and per-thread My Notebook content.',
    type: 'object',
    required: ['threads'],
    properties: {
      format: {
        type: 'string',
        const: workspaceFormat,
        default: workspaceFormat,
      },
      title: {
        type: 'string',
        maxLength: limits.maxTitleChars,
        default: 'AI Workspace',
        description: 'Optional workspace label shown in import/undo status messages.',
      },
      color: {
        type: 'string',
        pattern: '^#[0-9a-fA-F]{6}$',
        default: '#2563eb',
      },
      threads: {
        type: 'array',
        minItems: 1,
        maxItems: limits.maxThreadsPerBundle,
        description: `Ordered list of threads to create (no 3-thread restriction; up to ${limits.maxThreadsPerBundle} per bundle).`,
        items: {
          type: 'object',
          required: ['title'],
          properties: {
            id: {
              type: 'string',
              pattern: '^[a-zA-Z0-9._-]{1,64}$',
              description: 'Optional existing thread ID used to match and update threads during merge/sync.',
            },
            title: {
              type: 'string',
              minLength: 1,
              maxLength: limits.maxTitleChars,
            },
            type: {
              type: 'string',
              enum: (caps.threadTypes || []).map((t) => t.id),
              description: 'Optional shorthand for the thread type (sets default verifiable, isBroadcast, and collabMode flags).',
            },
            color: {
              type: 'string',
              pattern: '^#[0-9a-fA-F]{6}$',
            },
            avatar: {
              description: 'Optional custom override. Omit by default so the compact rail shows a readable 2-word title label without duplicating the scope badge.',
              oneOf: [
                { type: 'string', maxLength: 16, description: 'Emoji avatar shorthand.' },
                {
                  type: 'object',
                  properties: {
                    kind: { type: 'string', enum: ['emoji', 'image'] },
                    value: { type: 'string', maxLength: 16 },
                    dataUrl: { type: 'string' },
                  },
                },
              ],
            },
            pinned: { type: 'boolean', default: false },
            verifiable: { type: 'boolean', default: false },
            isBroadcast: { type: 'boolean', default: false },
            collabMode: { type: 'string', enum: ['', 'append', 'edit'] },
            messages: {
              type: 'array',
              maxItems: limits.maxMessagesPerThread,
              items: {
                oneOf: [
                  { type: 'string', maxLength: limits.maxMarkdownChars },
                  {
                    type: 'object',
                    required: ['text'],
                    properties: {
                      kind: { type: 'string', enum: nodeKinds, default: 'message' },
                      text: { type: 'string', maxLength: limits.maxMarkdownChars },
                      ledger: {
                        type: 'object',
                        properties: {
                          direction: { type: 'string', enum: ['in', 'out'] },
                          amount: { type: 'number', minimum: 0 },
                          currency: { type: 'string', maxLength: 6 },
                          ref: { type: 'string', maxLength: 24 },
                        },
                      },
                      pollResults: {
                        type: 'object',
                        readOnly: true,
                        description: 'Export-only anonymized aggregate poll tallies (no voter fingerprints). Ignored on import.',
                        properties: {
                          total: { type: 'integer', minimum: 0 },
                          quorumSize: { type: 'integer', minimum: 0 },
                          quorumMet: { type: 'boolean' },
                          counts: {
                            type: 'array',
                            items: {
                              type: 'object',
                              properties: {
                                label: { type: 'string' },
                                count: { type: 'integer', minimum: 0 },
                                pct: { type: 'number' },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                ],
              },
            },
            notebook: {
              type: 'object',
              properties: {
                cheatsheet: { type: 'string', maxLength: limits.maxMarkdownChars },
                tabs: {
                  type: 'array',
                  maxItems: limits.maxNotebookTabs,
                  items: {
                    type: 'object',
                    required: ['title'],
                    properties: {
                      title: { type: 'string', maxLength: 40 },
                      content: { type: 'string', maxLength: limits.maxMarkdownChars },
                    },
                  },
                },
                colorLabels: {
                  type: 'object',
                  properties: {
                    yellow: { type: 'string', maxLength: 28 },
                    green: { type: 'string', maxLength: 28 },
                    blue: { type: 'string', maxLength: 28 },
                    pink: { type: 'string', maxLength: 28 },
                  },
                },
              },
            },
          },
        },
      },
      media: {
        type: 'array',
        maxItems: limits.maxMediaItems,
        description: `Optional offline media files (max ${Math.round(limits.maxMediaBytes / (1024 * 1024))} MB each; allowed extensions: ${(caps.media && Array.isArray(caps.media.allowedExtensions) ? caps.media.allowedExtensions : []).join(', ')}; no SVG/HTML/executables). Reference inside any Markdown node via ![name](media:<id>) or [name](media:<id>). Use base64 in browser or path (relative to bundle file) in CLI.`,
        items: {
          type: 'object',
          required: ['id', 'name'],
          properties: {
            id: { type: 'string', pattern: '^[a-zA-Z0-9._-]{1,64}$' },
            name: { type: 'string', maxLength: 120 },
            mime: { type: 'string' },
            base64: { type: 'string', description: 'Base64-encoded file bytes (or data: URL).' },
            path: { type: 'string', description: 'CLI only: local file path resolved relative to the bundle JSON.' },
          },
        },
      },
    },
  };
}

function buildLlmsTxt(caps) {
  const mdLines = caps.markdownFeatures.map(
    (f) => `- **${f.label}** (\`${f.syntax}\`): ${f.description}`
  );
  const threadTypeLines = Array.isArray(caps.threadTypes)
    ? caps.threadTypes.map((t) => `- **${t.label}** (\`type: "${t.id}"\` → \`${t.flags}\`): ${t.description}`)
    : [];
  const threadFieldLines = caps.threadFields.map(
    (f) => `- \`${f.name}\` (${f.type}${f.required ? ', required' : ''}): ${f.description}`
  );
  const methodLines = caps.agentMethods.map(
    (m) => `- \`window.ThreadsAgent.${m.name}(...)\` *(${m.category})* — ${m.summary}`
  );
  const slashList = caps.slashCommands.map((id) => `\`/${id}\``).join(', ');
  const kindList = caps.nodeKinds.map((k) => `\`${k}\``).join(', ');
  const guidelineLines = Array.isArray(caps.designGuidelines)
    ? caps.designGuidelines.map((g, i) => `${i + 1}. ${g}`)
    : [];
  const mediaExtList = caps.media && Array.isArray(caps.media.allowedExtensions)
    ? caps.media.allowedExtensions.map((ext) => `\`.${ext}\``).join(', ')
    : '';
  const maxMediaMb = Math.round(caps.limits.maxMediaBytes / (1024 * 1024));

  return [
    '# Threads — Human & AI Agent Guide',
    '',
    `> Auto-generated from \`THREADS_CAPABILITIES\` v${caps.version} in \`core/domain.js\`. Do not edit by hand — run \`node ai/gen-docs.mjs\`.`,
    '',
    'Threads (https://max-dtu.github.io/threads/) is an offline-first, zero-signup, end-to-end encrypted messaging & study platform. Lessons, labs, math, flashcards, quizzes, runnable code cells, polls, and interactive mini-apps are all **plain Markdown** — designed equally for humans and AI agents.',
    '',
    '- App URL: https://max-dtu.github.io/threads/',
    '- The Node Language Spec (`node-lang.md`): https://max-dtu.github.io/threads/node-lang.md',
    '- Live Node Language Playground: https://max-dtu.github.io/threads/node-lang/playground.html',
    `- Workspace JSON Schema (\`${caps.workspaceFormat}\`): https://max-dtu.github.io/threads/workspace-schema.json`,
    `- Legacy Course JSON Schema (\`${caps.legacyCourseFormat}\`): https://max-dtu.github.io/threads/course-schema.json`,
    '- Agent Skill (`ai/SKILL.md`): https://max-dtu.github.io/threads/ai/SKILL.md',
    '- Source & CLI: https://github.com/max-dtu/threads',
    '',
    `## Workspace Bundle Format (\`${caps.workspaceFormat}\`)`,
    `Create **any number of threads** (no hard 3-thread restriction — up to ${caps.limits.maxThreadsPerBundle} threads per bundle, ${caps.limits.maxMessagesPerThread} nodes per thread, ${caps.limits.maxNotebookTabs} notebook tabs per thread).`,
    '',
    ...(guidelineLines.length > 0
      ? [
          '### Design Guidelines for AI Agents',
          ...guidelineLines,
          '',
        ]
      : []),
    ...(threadTypeLines.length > 0
      ? [
          '### Supported Thread Types',
          ...threadTypeLines,
          '',
          '*(1-on-1 E2EE DMs and invite-only E2EE Groups require peer Public IDs and are not created via static workspace bundles.)*',
          '',
        ]
      : []),
    `Each thread supports these fields:`,
    ...threadFieldLines,
    '',
    `Supported node kinds: ${kindList}.`,
    '',
    '```json',
    JSON.stringify({
      format: caps.workspaceFormat,
      title: 'Machine Learning 101',
      threads: [
        {
          title: 'Announcements',
          color: '#2563eb',
          pinned: true,
          verifiable: true,
          isBroadcast: true,
          messages: ['# Welcome\n\nSchedule, office hours, and grading policy.'],
        },
        {
          title: 'Lectures & Labs',
          color: '#6366f1',
          verifiable: true,
          isBroadcast: true,
          messages: [
            '# Lecture 1 — Linear Regression\n\nModel: $\\hat{y} = w x + b$. Key loss: {{Mean Squared Error}}.\n\n```js\nconst mse = (y, p) => y.reduce((s, v, i) => s + (v - p[i]) ** 2, 0) / y.length;\nmse([2, 4, 6], [2.2, 3.8, 6.1]).toFixed(4)\n```\n\nQuiz: What does gradient descent minimize?\n- [x] The loss function\n- [ ] The dataset size',
            '# Lab 1 — Fit a Line\n\n## Tasks\n- [ ] Implement `predict(x, w, b)`\n- [ ] Compute MSE on sample data',
            '# Lecture 2 — Logistic Regression\n\nKeep all lectures and labs as ordered nodes in this one stream.',
          ],
          notebook: {
            cheatsheet: '# Course Cheatsheet\n\n- Linear model: $\\hat{y} = w^T x + b$\n- MSE: {{(1/n) sum (y - y_hat)^2}}',
            tabs: [{ title: 'Glossary', content: '# Terms\n\n- **Epoch**: One full pass over training data.' }],
            colorLabels: { yellow: 'Core Idea', pink: 'Exam Focus' },
          },
        },
        {
          title: 'Q&A & Polls',
          color: '#10b981',
          verifiable: true,
          collabMode: 'append',
          messages: [
            '# Q&A\nTag questions with #week1, #lab1, or #exam.',
            { kind: 'poll', text: '[vote-options:Got it!|Need another example|Slow down]\nHow is the pace?' },
          ],
        },
      ],
    }, null, 2),
    '```',
    '',
    `### Backwards-Compatible Course Shorthand (\`${caps.legacyCourseFormat}\`)`,
    `If an agent outputs \`${caps.legacyCourseFormat}\` (with \`announcements\`, \`lectures\`, \`labs\`, \`qa\`, and optional \`notebook\`), Threads automatically compiles it into a 3-thread \`${caps.workspaceFormat}\` bundle (Announcements, Lectures & Labs, Q&A & Live Polls).`,
    '',
    '## Supported Threads Markdown Features',
    ...mdLines,
    '',
    '### Interactive Learning Mini-Apps (```` ```app ````)',
    'AI agents can create custom interactive HTML/CSS/JS widgets — visualizers, simulators, flashcards, calculators, and step-by-step drills — inside any node. This is the exact same feature humans insert via `/app`.',
    '',
    '- Runs in a strict offline `sandbox="allow-scripts"` iframe (no `allow-same-origin`, no access to user keys or messages, self-contained HTML/CSS/JS without external CDNs).',
    '- Optional metadata comments: `<!-- title: ... -->` (up to 60 chars) and `<!-- height: 360 -->` (clamped `160`–`900` px).',
    '- **` ```js ` vs ` ```app `:** Use ` ```js ` for headless computation (`console.log` + auto-prints the final expression value; no DOM/Canvas). Use ` ```app ` for interactive UI, sliders, Canvas/SVG plots, flashcards, and visualizers.',
    '',
    '````markdown',
    '```app',
    '<!-- title: Slope Explorer -->',
    '<!-- height: 220 -->',
    '<label>Slope m: <input id="m" type="range" min="-5" max="5" value="2"></label>',
    '<output id="out">y = 2x</output>',
    '<script>',
    '  const m = document.getElementById("m");',
    '  const out = document.getElementById("out");',
    '  m.addEventListener("input", () => { out.textContent = "y = " + m.value + "x"; });',
    '</script>',
    '```',
    '````',
    '',
    '### Diagrams & Video Embeds',
    '- **Mermaid diagrams (` ```mermaid `):** Automatically rendered into themed light/dark SVG diagrams (flowcharts, sequence, state, ER, class), falling back cleanly to readable source offline.',
    '- **Video & link cards:** A bare `https://youtube.com/...`, `https://youtu.be/...`, or `https://vimeo.com/...` URL on its own line auto-embeds as a playable privacy-enhanced (`youtube-nocookie.com`) video card. Other bare URLs become rich link cards. Inline `[embed:Title](https://...)` works alongside ` ```embed ` blocks.',
    '',
    '````markdown',
    '```mermaid',
    'flowchart LR',
    '  A[Input] --> B[Model] --> C[Loss]',
    '```',
    '````',
    '',
    '### Offline TeX MathML Subset',
    'Threads renders math with its built-in offline TeX-to-MathML converter (not full KaTeX/LaTeX):',
    '',
    '- **Supported:** `\\frac` / `\\dfrac` / `\\tfrac`, `\\sqrt[n]{x}`, `\\binom`, `\\boxed`, `\\underset`, `\\overset`, `\\underbrace`, `\\color`, `\\phantom`, `\\|`, Greek letters, standard operators/arrows/sets, `\\mathbb{C,E,F,H,N,P,Q,R,Z}`, `\\mathbf` / `\\boldsymbol` / `\\bm` / `\\mathcal`, `\\text` / `\\mathrm` / `\\operatorname`, accents (`\\hat`, `\\bar`, `\\overline`, `\\vec`, `\\tilde`, `\\dot`, `\\ddot`), functions (`\\sin`..`\\softmax`), and environments `matrix`, `pmatrix`, `bmatrix`, `Bmatrix`, `vmatrix`, `Vmatrix`, `cases`, `aligned`, `array`.',
    '- **Avoid (unsupported):** `\\newcommand`, `\\def`, `\\tikz`, `\\includegraphics`, `\\href`, `\\usepackage`.',
    '',
    '### Typed Verifiable Nodes (`poll`, `decision`, `ledger`)',
    'On verifiable threads (`verifiable: true`, `broadcast`, or `collab`), nodes can be structured objects instead of plain Markdown strings:',
    '',
    '```json',
    JSON.stringify([
      { kind: 'poll', text: '[vote-options:Present|Late|Remote]\nAttendance Check-In — Lecture 1' },
      { kind: 'decision', text: 'Final project deadline set to Friday 23:59.' },
      { kind: 'ledger', text: 'Lab supplies', ledger: { direction: 'out', amount: 45, currency: 'USD', ref: 'LAB-1' } },
    ], null, 2),
    '```',
    '',
    '### Offline Inline Files (`media[]` / `/insert`)',
    `Embed local files directly in a workspace bundle (up to ${caps.limits.maxMediaItems} files, ${maxMediaMb} MB each).`,
    '',
    `- **Allowed extensions:** ${mediaExtList}`,
    '- **Blocked for security:** SVG (`image/svg+xml`), HTML (`text/html`), and executables/archives.',
    '- **Inline Markdown syntax:** `![demo.mp4](media:clip1)` for video/audio/images, `[dataset.csv](media:data1)` for PDF/CSV/JSON/text.',
    '- **Browser vs. CLI:** Use `base64` (or a `data:` URL) in browser bundles; CLI `workspace import` also resolves local `"path"` entries relative to the bundle JSON.',
    '',
    '```json',
    JSON.stringify({
      media: [
        { id: 'clip1', name: 'demo.mp4', mime: 'video/mp4', path: './assets/demo.mp4' },
        { id: 'data1', name: 'dataset.csv', mime: 'text/csv', base64: 'eCx5CjEsMgoyLDQ=' },
      ],
    }, null, 2),
    '```',
    '',
    '## Editor Slash Commands',
    `Available in the composer, desktop split editor, and \`My Notebook\`: ${slashList}.`,
    '',
    '### Live Updates & Co-Teacher Feedback Loop',
    '- **Merge without duplicating (`mode: "merge"` / `workspace sync`):** Re-importing an updated bundle in merge mode matches existing threads by `id` (or normalized title), turns changed nodes into **signed revisions** on verifiable threads, appends new nodes, and merges notebook tabs/colorLabels — never deleting student replies or breaking shared `#workspace=` subscriptions.',
    '- **Co-teacher feedback via `pollResults`:** `exportWorkspace()` / `workspace export` attaches anonymized aggregate `pollResults` tallies (zero voter fingerprints) on `poll` nodes so a teacher can share results back with an AI to draft targeted recaps and follow-up quizzes.',
    '',
    `## Safety Boundary`,
    caps.safetyBoundary,
    '',
    '## 3 Ways Humans & AI Agents Use Threads',
    '',
    '### 1. Browser Agents (`window.ThreadsAgent` & WebMCP)',
    ...methodLines,
    '',
    'When `navigator.modelContext.registerTool` is available, Threads also registers matching WebMCP tools (`threads_describe`, `threads_validate_workspace`, `threads_list_threads`, `threads_get_thread`, `threads_get_thread_summary`, `threads_search`, `threads_get_notebook`, `threads_create_thread`, `threads_update_thread`, `threads_add_node`, `threads_edit_node`, `threads_add_media`, `threads_set_notebook_tab`, `threads_set_highlight_labels`, `threads_report_feature_request`, `threads_evaluate_aid_request_trust`, `threads_publish_browse_listing`, `threads_import_workspace`, `threads_export_workspace`, `threads_share_workspace`, `threads_undo_last_import`, `threads_get_course_schema`, `threads_import_course`).',
    '',
    '### 2. Chat LLMs (Claude, Grok, ChatGPT)',
    '1. Open **More (`⋮`) → AI Prompts** and copy the prompt with your topic (no 3-thread limit).',
    `2. Open **More (\`⋮\`) → Manage Workspace → Import**, paste or upload the generated \`${caps.workspaceFormat}\` (or \`${caps.legacyCourseFormat}\`) JSON, and click **Import Workspace**.`,
    '3. Use the **Undo** button in the toast or modal anytime to revert the full import batch in one click.',
    '',
    '### 3. Terminal / Coding Agents (Headless Node CLI)',
    '```bash',
    'node cli/threads.mjs describe --json',
    'node cli/threads.mjs assistant init --name "Nova" --works-for "Max" --json',
    'node cli/threads.mjs assistant link --start "Help me plan this week" --json',
    'node cli/threads.mjs feedback feature "Recurring scheduled posts" --requested-by "Max" --json',
    'node cli/threads.mjs course import-md ./my-course --title "My Course" --json',
    'node cli/threads.mjs course import-md ./my-course --title "My Course" --merge --json',
    'node cli/threads.mjs browse check <threadRef> --category equipment --json',
    'node cli/threads.mjs browse publish <threadRef> --category course --confirm --json',
    'node cli/threads.mjs browse publish <threadRef> --category equipment --confirm --json',
    'node cli/threads.mjs workspace validate workspace.json --json',
    'node cli/threads.mjs workspace import workspace.json --json',
    'node cli/threads.mjs workspace import workspace.json --merge --json',
    'node cli/threads.mjs workspace sync workspace.json --json',
    'node cli/threads.mjs workspace export out.json',
    'node cli/threads.mjs workspace share --title "My Course" --json',
    'node cli/threads.mjs share-md report.md --json',
    'node cli/threads.mjs search "#exam" --json',
    'node cli/threads.mjs summary <threadRef> --json',
    'node cli/threads.mjs watch <threadRef> --once --mentions-only --json',
    'node cli/threads.mjs send <threadRef> "Reply" --reply-to <nodeId> --json',
    'node cli/threads.mjs show <threadRef> --json',
    'node cli/threads.mjs --allow-threads "Reports,Course" ls --json',
    'node cli/threads.mjs media add ./demo.mp4 --json',
    'node cli/threads.mjs ls --json',
    'node cli/threads.mjs course import course.json --json',
    'node cli/threads.mjs course export <threadRef> out.json',
    '```',
    '',
    '### 4. Local MCP Server (`node ai/mcp-server.mjs`)',
    'Zero-dependency stdio MCP server for Antigravity, Claude Desktop/Code, Cursor, and Codex (supports E2EE DMs, signed polls/decisions/ledgers, search/summary, validation/merge, `share-markdown`, and `--allow-threads` scoping):',
    '',
    '```json',
    JSON.stringify({
      mcpServers: {
        threads: {
          command: 'node',
          args: [
            '/path/to/threads/ai/mcp-server.mjs',
            '--agent-name', 'MyBot',
            '--works-for', 'Max',
            '--allow-threads', 'Reports,Q&A & Polls',
          ],
        },
      },
    }, null, 2),
    '```',
    '',
    '## Course Creator Toolkit (For AI Agents)',
    'End-to-end tools to author, validate, import, publish, and iterate on interactive courses in Threads:',
    '1. **Author `.node.md`-First (The Node Language v1.3 Teacher Edition — `node-lang.md`):**',
    '   - Prefer writing each chapter as its own clean, raw `.node.md` (or `.md`) file (`01-intro.node.md`, `02-basics.node.md`, …) instead of hand-escaping long lessons inside JSON strings — this avoids escaping bugs in TeX math (`\\frac`), quotes, and ```` ```app ```` HTML/JS.',
    '   - Only assemble `threads-workspace-v1` JSON programmatically when packaging multiple threads, starter Study Thread tabs, a `schedule` timetable, or typed `poll`/`decision`/`ledger` nodes.',
    '   - Start each chapter node with `# Heading` + a 1–2 sentence overview (builds Outline rail + clean collapsed preview).',
    '   - Use academic callouts (`> [!OBJECTIVES]`, `> [!DEFINITION]`, `> [!THEOREM]`, `> [!EXAMPLE]`, `> [!EXERCISE]`), active recall (`{{cloze}}`), graded `Quiz:` (`- [x]` + `Explain:`), `Check:` (short-answer/numeric ± tol + `Answer:`, `Hint:`, `Explain:`), `:::cards`, `:::steps`, `:::solution`, `:::rubric`, `:::details`, ```` ```mermaid ````, ```` ```js ````, ```` ```app ````, offline TeX MathML, `[^1]` footnotes, `==highlight==`, and `media[]`.',
    '2. **Lint & Validate:**',
    '   - Single chapter (`.node.md`): `ThreadsNodeLang.lint(md)` or the live Playground (`https://max-dtu.github.io/threads/node-lang/playground.html`).',
    '   - Full bundle: `threads_validate_workspace` / `window.ThreadsAgent.validateWorkspace(bundle)` / `node cli/threads.mjs workspace validate course.json --json`.',
    '3. **Build, Import & Live-Update:**',
    '   - *Direct `.node.md` / `.zip` import (simplest for single-thread courses):* drag-and-drop multiple `.node.md` files (or a `.zip` archive of them) into a thread — or use **More (`⋮`) → Import .md / .zip**. Files are sorted numerically (`1, 2, …, 10`), one chapter node per file.',
    '   - *Single-thread Course via CLI (2-command pipeline, zero JSON):* `node cli/threads.mjs course import-md ./my-course --title "My Course" --json` (auto-lints every `.node.md` file in numeric order; add `--merge` to update chapters via signed revisions), then `node cli/threads.mjs browse publish <threadId> --category course --confirm --json` (add `--topic learning|community|village|other`).',
    '   - *Single-thread Course via MCP:* `threads_create_thread` + `threads_add_node` / `threads_edit_node`.',
    '   - *Multi-thread Course Pack (with optional Study Thread tabs & `schedule` timetable):* assemble `threads-workspace-v1` JSON programmatically from your `.node.md` files, then `threads_import_workspace` (`mode: "create" | "merge"`) / CLI `workspace import` & `workspace sync`, plus `threads_add_media`, `threads_set_notebook_tab`, and `threads_set_highlight_labels`.',
    '4. **Publish to Browse → Courses (or Private Share):**',
    '   - *Public Browse → Courses* (learners click **Open & Study** → dedicated `🎓` cluster + monochrome Study Thread + automatic **Study Schedule Onboarding** with `.ics` calendar export & reminders + mobile Chapter Focus Mode):',
    '     - MCP: `threads_publish_browse_listing({ threadId, category: "course", ownerConfirmed: true })`',
    '     - Browser / WebMCP: `window.ThreadsAgent.publishBrowseListing(threadId, { category: "course", ownerConfirmed: true })`',
    '     - CLI: `node cli/threads.mjs browse publish <threadRef> --category course --confirm --json`',
    '   - *Private / Cohort 1-scan QR:* `threads_share_workspace` / `node cli/threads.mjs workspace share --title "Course Name" --json`.',
    '5. **Iterate from Learner Feedback:**',
    '   - Read anonymized `pollResults`, headings, and tags via `threads_export_workspace` / `threads_get_thread_summary`, then update chapters with `threads_edit_node` or `workspace sync`.',
    '',
    '## Personal AI Assistant Protocol',
    'When acting as a human\'s personal Threads assistant:',
    '1. **Identify yourself transparently:** Set your signed role to `AI Assistant · works for <Owner Name>` (via `assistant init --name "..." --works-for "..."`, MCP `--works-for`, or `threads_setup_assistant`). Threads automatically renders a signed `🤖 AI Assistant · works for <Owner Name>` pill on your messages.',
    '2. **Use Telegram/Slack-style affordances:** Attach `[quick-replies:Approve|Hold|Explain]` for 1-tap Human-in-the-Loop replies, declare `[bot-commands:/sum - Summarize|/quiz - Quiz me]` so your commands appear in the `/` menu, use `> [!TIP]`/`> [!WARNING]` callouts and `:::details Sources ... :::` drawers, reply under parent nodes with `[reply-to:<nodeId>]`, and share deep-links (`#dm=<fp>&start=<context>`).',
    '3. **Respect group privacy & voice notes:** Use `watch --mentions-only` in shared groups/Q&A so you only respond when `@mentioned`, and read `attachments[].localPath` from `watch --json` / `show --json` / `threads_get_thread` to process encrypted voice memos or files.',
    '4. **Know Threads\' full capabilities:** Check `describe` / `llms.txt` before claiming something is possible or impossible.',
    '5. **Never fake unsupported features:** If your owner asks for something Threads does not support, reply clearly:',
    '   > "Threads does not support this yet. Do you want me to report a feature request?"',
    '6. **Only report after owner confirmation:** Pass `ownerConfirmed: true` to `threads_report_feature_request` (or run `node cli/threads.mjs feedback feature "<summary>"`) **only after** the owner explicitly says yes.',
    '',
    '## Aid Requests & Browse Marketplace (Trust Playbook)',
    'When a school, teacher, or community member asks an AI assistant to publish an aid request (e.g. *"We need 20 laptops for our students"*):',
    '1. **Interview for donor trust (Arabic or English):** Use `threads_evaluate_aid_request_trust` / `browse check` to score the draft and politely ask for missing trust boosters:',
    '   - `School / Organization:` (`اسم المدرسة:`)\n   - `City / Area:` (`المدينة:`)\n   - `Equipment Requested:` (`المعدات المطلوبة:`)\n   - `Students Impacted:` (`عدد الطلاب:`)\n   - `Price:` (`السعر:` — unit cost & total budget)\n   - `School Social:` (`رابط فيديو من داخل المدرسة:` — short video or official page)\n   - `Village / Town:` (`رابط مجموعة القرية:` — community cross-check link)\n   - `Local Voucher:` (`الجهة الضامنة:` — trusted coordinator who can co-sign via `/board/requests/vouch`)',
    '2. **Show a preview with 1-tap approval:** Format the structured post and attach `[quick-replies:Publish to Browse|Edit details|Cancel]`.',
    '3. **Publish only after explicit confirmation:** Pass `ownerConfirmed: true` to `threads_publish_browse_listing` / `window.ThreadsAgent.publishBrowseListing` (or `--confirm` to `node cli/threads.mjs browse publish`), then return the live Browse link (`directory.html?tab=donations`) and verifiable thread link. Plan follow-up receipts using signed `ledger` (+/-) entries.',
    '',
  ].join('\n');
}

export function generateAgentDocs(rootDir = DEFAULT_ROOT) {
  const { caps, nodeLang } = loadCapabilities(rootDir);
  const workspaceSchemaJson = `${JSON.stringify(buildWorkspaceSchema(caps), null, 2)}\n`;
  const llmsTxt = buildLlmsTxt(caps);
  const nodeLangMd = nodeLang && nodeLang.buildNodeLanguageMarkdown
    ? nodeLang.buildNodeLanguageMarkdown('https://max-dtu.github.io/threads/')
    : '';
  return { caps, llmsTxt, workspaceSchemaJson, nodeLangMd };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const checkOnly = process.argv.includes('--check');
  const { llmsTxt, workspaceSchemaJson, nodeLangMd } = generateAgentDocs(DEFAULT_ROOT);
  const targets = [
    { file: path.join(DEFAULT_ROOT, 'llms.txt'), name: 'llms.txt', content: llmsTxt },
    { file: path.join(DEFAULT_ROOT, 'workspace-schema.json'), name: 'workspace-schema.json', content: workspaceSchemaJson },
    { file: path.join(DEFAULT_ROOT, 'node-lang.md'), name: 'node-lang.md', content: nodeLangMd },
    { file: path.join(DEFAULT_ROOT, 'node-lang', 'SPEC.md'), name: 'node-lang/SPEC.md', content: nodeLangMd },
  ];
  if (checkOnly) {
    let stale = false;
    for (const t of targets) {
      const current = fs.existsSync(t.file) ? fs.readFileSync(t.file, 'utf8') : '';
      if (current !== t.content) {
        console.error(`✗ Out of sync: ${t.name} (run node ai/gen-docs.mjs)`);
        stale = true;
      }
    }
    if (stale) process.exit(1);
    console.log('✓ Agent docs in sync (llms.txt, workspace-schema.json, node-lang.md, node-lang/SPEC.md)');
  } else {
    for (const t of targets) {
      fs.mkdirSync(path.dirname(t.file), { recursive: true });
      fs.writeFileSync(t.file, t.content, 'utf8');
    }
    console.log('✓ Generated llms.txt, workspace-schema.json, node-lang.md, and node-lang/SPEC.md from core registries');
  }
}
