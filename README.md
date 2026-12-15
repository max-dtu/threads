# Threads — Local-First Private Messaging & Verifiable Trust

**Threads** is a zero-framework, zero-dependency, offline-first web app (vanilla HTML, CSS, and JavaScript) built for **privacy, trust, and real-world human connection**—in **English and Arabic (full RTL)**.

Everything is stored **100% locally on your device** (IndexedDB with automatic Safari `localStorage` fallback), with optional **AES-256-GCM** local password encryption and optional **zero-knowledge end-to-end encrypted live sync**.

---

## Five Real-World Solutions in One Clean App

1. **Private Local Threads (`index.html`)**
   - WhatsApp-style threaded notes and messages stored exclusively on your device.
   - Instant **`+`** creation (auto-names from your first message), photos, files, voice notes, **Gallery / Documents / Audio** tabs, and a built-in **offline Photo Blur Brush** to permanently pixelate faces or sensitive IDs before sending.
   - **Tamper-Proof Records**: Lock any thread into an append-only `SHA-256` hash chain signed with your local `ECDSA P-256` key—supporting **Ledger (`+ In` / `- Out`)** running totals, **Decisions**, **Sign-Offs**, **Ask for Proof** (`CHECK-xxxx`), **Bitcoin OpenTimestamps**, and printable **PDF Audit Reports**.
   - **Zero-Account Sharing**: Share via **WhatsApp, Email, or Facebook** with ready-to-send text and clickable `#record=` / `#live=` Action Links, standalone `.html` webpages (plain or password-encrypted), or 1-click **GitHub Pages** website publishing.

2. **Transparent Donation Solution (`directory.html` — Equipment & Funds)**
   - Connects vetted **schools and community relief funds** (such as retired laptops from European universities to schools in Syria) directly with donors.
   - Full tamper-proof chain of custody: live **Ask for Proof** photo verification, independent local NGO voucher sign-off, serialized hardware manifests, anonymous donor receipt codes (`REF-xxxx`), and printable **PDF Audit Certificates**.

3. **Women's Employment & Skills Solution (`directory.html` — Skills & Tutoring)**
   - Connects **women-led tutoring circles and craft cooperatives** (e.g., online Arabic & math tutoring for diaspora children in Europe, translation, and handmade crafts) directly with families—100% of earnings go straight to the women with zero platform cut.

4. **Dignified Vouched Introductions (`intros.html`)**
   - Unindexed (`noindex,nofollow`), family-respectful marriage introductions with zero swiping and zero public exposure.
   - Supports **vouched men's profiles** and **strictly anonymous, zero-photo women's listings** (`Profile #W-101`, no real names or identifiable info), with family/guardian participation in end-to-end encrypted threads.

5. **Northern Europe Local Circles (`circles.html`)**
   - Solves adult loneliness with **4–6 seat micro-tables** (never 1-on-1, never crowded), **public venues only**, **fixed end times**, **strictly platonic** rules (Mixed & Women-Only), **3-week mini-crews**, and **Do Good Together** purpose tables.

---

## Quick Start (Local)

No build tools or `npm install` required.

```bash
# 1. Start the app locally
python3 -m http.server 8765
```

Open:
- Main app: `http://localhost:8765/`
- Verified Requests & Skills Board: `http://localhost:8765/directory.html`
- Vouched Introductions: `http://localhost:8765/intros.html`
- Local Circles: `http://localhost:8765/circles.html`

### Optional: Test Live 2-Browser E2EE Sync Locally

```bash
# 2. In a second terminal, start the zero-knowledge dev relay
node relay/dev-relay.mjs
```

Then open **`⋮ → Live Sync Relay`** in Threads, save `http://localhost:8787`, click **Publish** on a locked thread, and open the generated `#live=...` link in a second browser. Replies encrypt with `AES-256-GCM` in the browser and sync automatically with unread badges and browser notifications.

---

## Deploy Live in 2 Minutes (100% Free)

### 1. Host the App on GitHub Pages
1. Push this repository to GitHub.
2. Go to **Settings → Pages → Build and deployment** → select your `main` branch and `/ (root)`.
3. Your live PWA will be available at `https://<your-username>.github.io/<repo-name>/`.

### 2. Deploy the Zero-Knowledge Relay on Cloudflare Workers (Optional)
```bash
cd relay
npx wrangler kv namespace create THREADS_RELAY
# Paste the returned KV id into relay/wrangler.toml
npx wrangler deploy
```
Enter your deployed Worker URL (`https://threads-zk-relay.<you>.workers.dev`) in **`⋮ → Live Sync Relay`**. The relay stores only opaque `AES-256-GCM` ciphertext and never sees plaintext or decryption keys.

---

## Security & Privacy Model

- **Zero tracking, zero external CDNs, zero analytics.**
- **Local encryption**: `PBKDF2` (200,000 iterations, SHA-256) + `AES-256-GCM` via native Web Crypto API.
- **Tamper-evident integrity**: `SHA-256` hash chaining (including attachment hashes) + `ECDSA P-256` digital signatures + free **Bitcoin (OpenTimestamps)** anchoring.
- **Zero-knowledge sync**: Per-thread 256-bit `AES-256-GCM` keys live strictly inside URL `#live=` fragments, which browsers never send to servers.

---

## Project Structure

| File | Purpose |
| --- | --- |
| `index.html`, `styles.css`, `app.js` | Main Threads PWA (messaging, media tabs, photo blur, publishing, notifications) |
| `i18n.js` | English & Arabic (`dir="rtl"`) translations |
| `crypto.js` | Native Web Crypto (`AES-256-GCM`, `PBKDF2`, `SHA-256`, `ECDSA P-256`) |
| `storage.js` | IndexedDB storage with automatic `localStorage` fallback & vault encryption |
| `chain.js` | Append-only hash chain, verifier, Bitcoin OpenTimestamps, `#record=` links |
| `sync.js` | Zero-knowledge E2EE live sync client & `#live=` action links |
| `publish.js` | GitHub Pages publisher, standalone HTML generator, printable PDF Audit Certificate |
| `directory.html`, `directory.js`, `requests.json` | Verified Schools, Funds & Women's Skills Board + cryptographic vetting |
| `intros.html`, `intros.js`, `intros.json` | Private Vouched Introductions (Men & Anonymous Women) |
| `circles.html`, `circles.js`, `circles.json` | Northern Europe 4–6 Seat Local Circles |
| `relay/worker.js`, `relay/wrangler.toml`, `relay/dev-relay.mjs` | Zero-knowledge Cloudflare Worker & local Node dev relay |
| `manifest.json`, `sw.js`, `icon.svg` | Offline PWA support (Network-First with offline cache fallback) |
