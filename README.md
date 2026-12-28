# Threads

Local-first, end-to-end encrypted messaging, broadcast channels, and verifiable community trust — built with zero frameworks, zero dependencies, and full **English & Arabic (RTL)** support.

**Live App:** https://max-dtu.github.io/threads/

## Highlights

- **Private & E2EE Messaging + Audio Calls** — Stored locally on your device with optional AES-256-GCM vault lock, zero-knowledge relay sync, view-once & disappearing messages, and WebRTC audio calls.
- **Broadcast Channels & Discover** — 1-to-many read-only channels with emoji reactions, downloadable QR Share Cards, and one-tap channel discovery.
- **Verifiable Records & Community Trust** — Append-only `SHA-256` + `ECDSA P-256` hash chains for signed polls, ledgers (`+ In / - Out`), OpenTimestamps proofs, and public Browse / Introductions boards.
- **Creative & Learning Tools** — Built-in Whiteboard (with arrow, text, Math Grid, and re-editable drawings), photo markup & blur brush, `/` slash command menu, reusable templates, and sandboxed offline mini-apps.
- **Headless Terminal CLI (`cli/`)** — Pure core logic shared with a zero-dependency Node CLI (`cli/threads.mjs`).
- **AI Interface (`ai/`)** — Zero-dependency stdio MCP server (`ai/mcp-server.mjs`), browser agent API (`ai/agent-api.js`, `window.ThreadsAgent`, WebMCP), teacher skill (`ai/SKILL.md`), and auto-generated docs (`ai/gen-docs.mjs` → `llms.txt`, `workspace-schema.json`) derived from `core/domain.js`.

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
