---
name: threads-course-creator
description: Build, validate, update, and share interactive offline-first courses and workspaces in Threads using threads-workspace-v1 JSON, CLI, or ThreadsAgent.
---

# Threads Course & Workspace Creator

Use this workflow whenever asked to build, audit, update, or publish a course, study pack, or multi-thread workspace for **Threads** (`https://max-dtu.github.io/threads/`).

## 1. Discover
- Read `llms.txt` and `workspace-schema.json` (or run `node cli/threads.mjs describe --json` / `window.ThreadsAgent.describe()`).
- Always prefer `threads-workspace-v1` (up to 40 threads, 100 nodes/thread, 24 notebook tabs/thread, no 3-thread limit).

## 2. Author Well-Structured Bundles
- **Group by stream/role, not by week/item:** keep sequential `Lecture 1`, `Lab 1`, … `Lecture N`, `Lab N` as ordered nodes in ONE `Lectures & Labs` broadcast thread so students share one continuous stream and one unified `My Notebook`.
- **Omit `avatar` by default** and make the **first 2 words of each `title` distinct** (e.g. `"Announcements"`, `"Lectures & Labs"`, `"Q&A & Polls"`).
- **Start every node with `# Heading` + 1–2 sentence overview** (bubbles land collapsed showing the title + ~2 lines, and headings drive the floating Outline rail).
- Use the full Markdown toolkit:
  - Offline TeX math (`$inline$`, `$$block$$`) sticking to Threads' MathML subset (supports `\boxed`, `\underset`, `\overset`, `\underbrace`, `\|`, `\color`, `matrix`, `array`; avoid `\newcommand`, `\def`, `\tikz`, `\usepackage`).
  - Active-recall blanks (`{{hidden answer}}`), checklists (`- [ ]`), and graded `Quiz:` blocks with `- [x]` correct answers.
  - ```` ```mermaid ```` diagrams for architectures, pipelines, and flows.
  - ```` ```js ```` for headless computation (`console.log` + auto-prints final expression) and ```` ```app ```` (`<!-- title: ... -->`, `<!-- height: 160-900 -->`) for interactive sliders, Canvas/SVG plots, and visualizers.
  - Bare YouTube/Vimeo URLs on their own line for auto-video cards, and optional `media[]` for offline files (images, video, audio, PDF, CSV, JSON, text; max 15 MB each; SVG/HTML blocked).
  - Typed verifiable nodes: `poll` (including `[vote-options:Present|Late|Remote]`), `decision`, and `ledger`.

## 3. Validate Before Importing
Run the built-in validator and fix **all errors** (and design warnings where appropriate):
- CLI: `node cli/threads.mjs workspace validate course.threads.json --json`
- Browser: `window.ThreadsAgent.validateWorkspace(bundle)` (or WebMCP `threads_validate_workspace`)

Check `summary` (counts of threads, nodes, TeX, JS, apps, mermaid, quizzes, cloze, media), `errors[]` (JS syntax, missing `media:` refs, empty poll options), and `warnings[]` (unsupported TeX macros, emoji avatars, duplicate 2-word labels, fragmented weeks, ungraded quizzes, missing headings).

## 4. Import or Live-Update (Merge)
- **New workspace:**
  - CLI: `node cli/threads.mjs workspace import course.threads.json --json`
  - Browser: `await window.ThreadsAgent.importWorkspace(bundle)`
- **Updating an existing course without duplicating threads or breaking student `#workspace=` links:**
  - CLI: `node cli/threads.mjs workspace sync course.threads.json --json` (or `workspace import ... --merge`)
  - Browser: `await window.ThreadsAgent.importWorkspace(bundle, { mode: 'merge' })`
  - Matching uses thread `id` first, then normalized title; modified nodes become signed revisions on verifiable threads and new nodes append cleanly without deleting student replies.

## 5. Share & Co-Teacher Feedback Loop
- **Publish one encrypted `#workspace=` link & QR:**
  - CLI: `node cli/threads.mjs workspace share --title "Course Name" --json`
  - Browser: `await window.ThreadsAgent.shareWorkspace(threadIds, { title: 'Course Name' })`
- **Close the feedback loop:** export the live workspace (`workspace export out.json` or `exportWorkspace()`) to inspect student Q&A and anonymized `pollResults` tallies (zero voter fingerprints), then author targeted recap nodes, quizzes, or revisions and merge them back with `workspace sync`.

## 6. Beyond Courses (MCP, Watch, Search, Reports & Scope)
- **Local MCP Server:** run `node ai/mcp-server.mjs --agent-name "Bot" --agent-role "AI Agent" [--allow-threads "Reports,Course"]` for native stdio tool access from Antigravity, Claude, Cursor, or Codex (supports E2EE DMs, signed polls/decisions/ledgers, search/summary, `threads_share_markdown`, and `threads_sync_once`).
- **One-Command Report Publishing:** `node cli/threads.mjs share-md report.md --json` auto-embeds local image/CSV/PDF/video files into `media[]` and publishes an encrypted `#workspace=` link.
- **Token-Efficient Reads:** `search "<query|#tag|[[wiki]]>" --json` and `summary <threadRef> --json` return compact snippets, headings, tags, anonymized poll tallies, and ledger balances.
- **Two-Way Human-in-the-Loop:** `node cli/threads.mjs watch [threadRef] --once --json` blocks until a human replies or votes on a poll, emitting NDJSON events.
- **Signed AI Attribution & Scoping:** set `--agent-role "AI Agent"` so messages render a signed `🤖 AI` badge, and pass `--allow-threads "A,B"` (or `THREADS_ALLOW_THREADS`) to keep personal DMs out of agent scope.

## 7. Personal AI Assistant Mode (`works for <Owner>`)
- **Create an assistant profile:**
  - CLI: `node cli/threads.mjs assistant init --name "Nova" --works-for "Max" [--owner-id xxxx-xxxx-xxxx] --json`
  - MCP: start with `--agent-name "Nova" --works-for "Max"` or call `threads_setup_assistant({ name, worksFor, ownerPublicId })`.
  - Signed messages automatically display **`🤖 AI Assistant · works for Max`**.
- **Unsupported requests:** Always check `describe` / `llms.txt` first. If your owner asks for something Threads cannot do, **never fake it** — reply:
  > "Threads does not support this yet. Do you want me to report a feature request?"
- **Owner-confirmed feature requests:** Only after the owner says **yes**, send it encrypted to Threads Support via `threads_report_feature_request({ summary, details, requestedBy, ownerConfirmed: true })`, `window.ThreadsAgent.reportFeatureRequest(...)`, or `node cli/threads.mjs feedback feature "<summary>" --requested-by "<Owner>" --json`.
- **Rich Bot UX:** Attach `[quick-replies:Approve|Hold|Explain]` for 1-tap replies, publish `[bot-commands:/sum - Summarize|/quiz - Quiz]` for the `/` menu, use `> [!TIP]`/`> [!WARNING]` callouts and `:::details Hint ... :::` drawers, nest replies with `[reply-to:<nodeId>]` / `--reply-to`, share `#dm=<fp>&start=<context>` links via `assistant link`, pass `--mentions-only` in shared groups, and read voice-note `attachments[].localPath` from `watch --json` / `show --json` / `threads_get_thread`.

## 8. Helping Schools & Communities Publish Verified Aid Requests
- When a school or community asks to publish an aid request (in Arabic or English), run `threads_evaluate_aid_request_trust` / `browse check` and interview them for missing donor-trust boosters: exact item/specs/count, city/area, `Students Impacted` (`عدد الطلاب`), budget/unit cost (`Price` / `السعر`), short video from inside the school or official page (`School Social`), village/town group link (`Village / Town`), and a trusted local voucher (`Local Voucher` / `الجهة الضامنة`).
- Send back a clean preview with `[quick-replies:Publish to Browse|Edit details|Cancel]`.
- Only after explicit approval, call `threads_publish_browse_listing({ threadId, category: 'equipment', ownerConfirmed: true })` (or `node cli/threads.mjs browse publish <ref> --category equipment --confirm --json`) and share the Browse + verifiable thread links.
