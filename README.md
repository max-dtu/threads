# Threads

Local-first, end-to-end encrypted messaging, broadcast channels, and verifiable community trust — built with zero frameworks, zero dependencies, and full **English & Arabic (RTL)** support.

**Live App:** https://max-dtu.github.io/threads/
**Node Language Playground:** https://max-dtu.github.io/threads/node-lang/playground.html

## Highlights

- **Zero-Network First Boot & E2EE Messaging + Audio Calls** — Local-first normalized IndexedDB v3 storage with zero background network calls until you connect a contact or sync, optional AES-256-GCM vault lock, zero-knowledge relay sync, view-once & disappearing messages, and WebRTC audio calls.
- **Private Clusters & Monochrome Study Threads** — Group threads into private encrypted `<details>` clusters (drag-and-drop & safe multi-thread selection), each paired with a floating monochrome Study Thread (Cheatsheet, live-synced Highlights, SRS Flashcards, Cloze, custom `.md` tabs) and a single-row resizable 50/50 split on mobile.
- **Mobile Chapter Focus Mode & Reading Experience** — Full-width reading bubbles with desktop right-click / mobile long-touch menus, distraction-free full-screen Chapter Focus Mode with `‹ 1 / N ›` stepping, touch-selection highlighting, and scroll-position persistence across refreshes.
- **The Node Language (`node-lang/`, v1.3 Teacher Edition)** — Portable CommonMark/GFM + native MathML + interactive quizzes, checks, flashcards, steps, rubrics, callouts, Mermaid diagrams, sandboxed offline mini-apps, `.md`/`.zip`/HTML exports, and a standalone Playground.
- **Group Member Power, Broadcast Channels & Course Schedules** — Transparent `Owner > Editor > Member (Appender) > Viewer` roles, signed `SHA-256` + `ECDSA P-256` hash chains (polls, ledgers, OpenTimestamps), QR Share Cards, Discover, and optional course schedules with zero-knowledge push reminders.
- **Dual-Native AI (`ai/`) & Terminal CLI (`cli/`)** — Zero-dependency stdio MCP server (`ai/mcp-server.mjs`), `window.ThreadsAgent` / WebMCP, teacher skill (`ai/SKILL.md`), auto-generated docs (`llms.txt`, `workspace-schema.json`, `node-lang.md`), and shared Node CLI (`cli/threads.mjs`).

## Run Locally & Test

No build step or `npm install` required.

```bash
# Run the web app locally
python3 -m http.server 8765

# Optional: start the local zero-knowledge sync relay
node relay/dev-relay.mjs

# Run the terminal client
node cli/threads.mjs

# Run smoke and full real-browser E2E tests
node tests/smoke.mjs && node tests/e2e.mjs
```

## Security

Threads uses native browser **Web Crypto API** only (`AES-256-GCM`, `PBKDF2-HMAC-SHA256`, `ECDSA P-256`, `SHA-256`). Private threads never leave your device, and synced channels send only opaque ciphertext to the Cloudflare relay.

## License

Copyright © 2026 **Kal Adam Kalo** — **All Rights Reserved**.

The source code is viewable solely for personal inspection and security auditing. Copying, modifying, redistributing, or hosting derivative versions without written permission is prohibited. See [LICENSE](./LICENSE) for full terms.
