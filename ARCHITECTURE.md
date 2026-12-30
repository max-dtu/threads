# Threads Architecture

Threads is a **zero-framework, zero-build, offline-first** PWA + Terminal CLI + AI interface built on plain HTML, CSS, and vanilla JavaScript.

---

## 1. Core Data Primitives

```text
One core primitive:  Thread  →  Node  (every Node is a .md file)

Access states (by audience size):
  Private (1)  ·  Contact (2)  ·  Group (>2)  ·  Public (Everyone)

Local organization:
  Clusters (private <details> groups stored in encrypted local memory; every thread starts in the default Personal cluster, dragging out creates a new cluster, never sent to relay)

Group member power (verifiable threads, Owner-signed system nodes):
  Owner > Editor > Member (Appender) > Viewer

Study Threads:
  Floating window backed by real private Thread Nodes (isStudyThread: true); 1 pre-created + create more anytime
```

---

## 2. The 5 Layers

| Layer | Responsibility | Key Modules | Strict Rule |
| :--- | :--- | :--- | :--- |
| **1. Memory (Persistence)** | Durable storage adapters (no business rules, no DOM) | `web/storage.js` (IndexedDB v2: 6 normalized stores: `workspaces`, `threads`, `notebooks`, `drafts`, `media`, `meta`) · `cli/fs-storage.mjs` (disk v3 JSON) | Only controllers / `core/engine.js` call writes. |
| **2. Pure Logic & Engine** | Domain rules, crypto, hash chains, sync, schemas, ZIP, Node Language spec/linter | `core/engine.js`, `core/domain.js`, `core/workspace-domain.js`, `core/node-schema.js`, `core/course-schedule.js`, `core/crypto.js`, `core/chain.js`, `core/sync.js`, `core/qr.js`, `core/zip.js`, `core/board-logic.js`, `core/intros-logic.js`, `core/config.js`, `core/locations.js`, `node-lang/index.js` *(16 pure modules)* | **Zero DOM.** Must run identically in Browser, Node CLI, and tests. |
| **3. Controllers (Glue)** | Translate user/agent actions into `engine` mutations, persistence, sync & view refreshes | `web/app.js` (bootstrap & app glue), `web/classroom-controller.js`, `web/workspace-controller.js`, `web/sync-controller.js`, `web/security-controller.js`, `web/schedule-controller.js`, `web/publish-controller.js`, `web/broadcast-controller.js`, `web/ephemeral-controller.js`, `web/media-controller.js`, `web/study-layer.js` | Single place allowed to mutate state, call `persistState()`, and trigger sync. |
| **4. Pure Views** | Turn data into DOM and fire callbacks | `web/message-view.js` (chat bubbles), `web/split-editor.js` (desktop split editor), `web/chain-view.js` (verification UI), `node-lang/renderer.js` (standalone Node Language renderer) | **No writes, no sync, no cross-view DOM poking.** Read-only `ThreadsStorage.getMediaBlob()` is allowed for binary media rendering. |
| **5. Surfaces** | Entry points & hosts | `index.html` (PWA), `node-lang/playground.html` (standalone), `cli/threads.mjs` (Node CLI), `ai/agent-api.js` (Agent & WebMCP), `core/publish.js` (static HTML export) | Reuse layers 1–4; never fork business logic. |

---

## 3. Single Source of Truth (Bubble ↔ Split Editor)

Both the chat bubble (`web/message-view.js`) and the right-pane editor (`web/split-editor.js`) read from the **same `msg` object** inside `state.threads[i].messages[j]` (resolved via `ThreadsChain.resolveRevisions` for verifiable threads):

```text
User edits in split-editor.js
        │
        ▼ (callback: onUpdateLocalNodeText / onToggleLocalChecklist / onSaveVerifiableRevision)
Controller in web/app.js
        │
        ├──► core/engine.js  ──► updates in-memory msg (+ creates signed revision if verifiable)
        ├──► web/storage.js  ──► persists to IndexedDB v2 (debounced for typing, immediate for saves)
        ├──► core/sync.js    ──► pushes encrypted update if thread is synced
        └──► Views refresh   ──► ThreadsMessageView.updateBubbleText() / renderMessages()
```

---

## 4. Export & Share Model (3 × 3)

| Mode | Node | Thread | Workspace |
| :--- | :--- | :--- | :--- |
| **Raw (Source)** | `1 .md` file | `.zip` of prefixed `.md` files | `.zip` of prefixed thread folders + `_notebook/` |
| **HTML (No app)** | Standalone `.html` *(embedded `node-lang`)* | Standalone `.html` *(embedded `node-lang`)* | Single-file offline `.html` course viewer |
| **Open in Threads** | — | Live Link / QR / Publish / `.vthread.json` | Encrypted Link / QR / `.threads.json` |

---

## 5. Automated Guardrails

Run before every push:

```bash
node ai/gen-docs.mjs --check        # Spec/docs match source of truth
node scripts/bump-version.mjs --check  # Cache-bust & sw.js ASSETS in sync
node tests/smoke.mjs                # Logic-Purity (16 modules), View-Purity (4 views), TeX sync, CLI E2E
node tests/e2e.mjs                  # 27 multi-browser Chromium E2E checks
```

---

## 6. Contributor Rules

1. **Pure logic stays DOM-free** — enforced by `Logic-Purity Guardrail` in `tests/smoke.mjs`.
2. **Pure views never write or sync** — enforced by `View-Purity Guardrail` in `tests/smoke.mjs`.
3. **No runtime dependencies or build step** — keep every file readable and drop-in portable.
4. **Update the single source of truth** — edit `node-lang/index.js` or `THREADS_CAPABILITIES`, then run `node ai/gen-docs.mjs` and `node scripts/bump-version.mjs --bump`.
5. **HTML & CSS first for View** — Reach for native HTML (`<dialog>`, `<details>`, `popover`, `<math>`) and modern CSS (`:has()`, `@container`, `field-sizing`, CSS Anchor Positioning, CSS variables) before writing View JS. Use JS in Views only for safe dynamic DOM construction and genuine stateful interaction.
