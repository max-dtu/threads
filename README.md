# Threads — Open Source, Local-First Private Messaging & Verifiable Trust

**Threads** is a zero-framework, zero-dependency, offline-first web app (vanilla HTML, CSS, and JavaScript) built for **privacy, trust, and real-world human connection**—in **English and Arabic (full RTL)**.

Everything is stored **100% locally on your device** (IndexedDB with automatic Safari `localStorage` fallback), with optional **AES-256-GCM** local password encryption and optional **zero-knowledge end-to-end encrypted live sync**.

---

## Foundational Principles

1. **Orgs Are Accountable to the People (*Transparent Institutions, Protected Individuals*)**
   - Even large charities, schools, and intermediaries must answer to the people they serve. Every institutional request, pledge, ledger entry, and delivery receipt is an **immutable, append-only `SHA-256` + `ECDSA` chain** linked to public community witnesses (school social pages, village Facebook groups, and local vouchers).
   - **Completed deliveries are never deleted**: they move permanently to the **Met** list so donors, parents, and villagers can always inspect proof, verify delivery, or report/dispute any discrepancy.
2. **Dignity & Protection for Vulnerable Individuals**
   - While **institutions** are radically transparent, **vulnerable individuals** (such as single mothers in *Anonymous Family Essentials* or women in *Vouched Introductions*) are strictly protected: zero real names, zero face photos, voucher-mediated communication, and direct-to-vendor support to prevent exploitation.
3. **Zero Middlemen, Zero Platform Cut**
   - 100% of donations and tutoring/service earnings go directly to the recipients — no fees, no ads, no data harvesting.
4. **Open, Auditable Trust (No Black Boxes)**
   - Zero frameworks, zero external CDNs, native Web Crypto only, public git-audited `vouchers.json` and `developers.json` registries (so developer tests are always clearly flagged as `🛠 Demo / Test Item`), and automatic past-delivery track records for every voucher.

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

## Cryptography, Security & Transparency Architecture

Threads uses **100% native browser Web Crypto API (`crypto.subtle`)** with **zero third-party crypto libraries, zero external CDNs, and zero tracking/analytics**. Anyone (donors, universities, or security auditors) can inspect every line directly in the repository.

### Algorithms & Parameters

| Layer | Primitive / Standard | Parameters & Details | Source |
| --- | --- | --- | --- |
| **Local Vault Encryption** (Password Lock) | `PBKDF2-HMAC-SHA256` + `AES-256-GCM` | 256-bit AES key derived from user password with 16-byte random salt, **200,000 iterations**; unique 12-byte random IV per encrypted record/media blob | `crypto.js`, `storage.js` |
| **Digital Signatures & Identity** | `ECDSA` over NIST **`P-256`** (`secp256r1`) + `SHA-256` | Keypair generated locally in browser; private JWK never leaves the device. Public **12-char Verification ID** (`xxxx-xxxx-xxxx`) is the truncated `SHA-256` of the canonical public JWK | `crypto.js`, `chain.js` |
| **Append-Only Hash Chain** | `SHA-256` linked list | Genesis hash binds `id`, `title`, `createdAt`. Every node hashes `(index, prevHash, createdAt, authorFingerprint, kind, text, attachment SHA-256 hashes, ledger)` and signs `nodeHash` with `ECDSA P-256`. Any edit or deletion breaks verification immediately | `chain.js` |
| **Independent Timestamping** | **Bitcoin OpenTimestamps** | Submits the chain tip `SHA-256` hash to public OpenTimestamps calendars (`a.pool.opentimestamps.org` / `b.pool.opentimestamps.org`) to prove a record existed before a specific block | `chain.js` |
| **Zero-Knowledge Live Sync (`#live=`)** | `AES-256-GCM` (256-bit random key) | Random 32-byte per-thread `syncKey` stored strictly inside the URL `#live=` fragment (never sent in HTTP requests). Channel ID is `SHA-256("threads-zk-channel-v1:" + threadId + ":" + syncKey)`. Relay stores only opaque `{ iv, data }` ciphertext | `sync.js`, `relay/worker.js` |
| **Link + Password Protection** | `PBKDF2-HMAC-SHA256` + `AES-256-GCM` | For invite-only groups, the 256-bit `syncKey` inside `#live=` is itself encrypted with a password-derived key (16-byte salt, **150,000 iterations**, 12-byte IV). Even if the link leaks, nobody can decrypt without the password | `sync.js` |
| **Standalone Encrypted HTML** | `PBKDF2-HMAC-SHA256` + `AES-256-GCM` | Optional passphrase encryption for offline `.html` exports with built-in client-side Web Crypto decryption & chain verifier | `publish.js` |
| **Rate-Limit & Anti-Spam Privacy** | `SHA-256` salted IP hash | Public board rate limits (10 posts/hr, 20 flags/hr) and report deduplication use a truncated `SHA-256` hash of `CF-Connecting-IP` — raw IP addresses are never stored | `relay/worker.js` |

### What the Cloudflare Relay Sees vs. Never Sees

- **Private Threads (`🔒 Private`)**: Never touch the relay at all — 100% local to your device.
- **Invite-Only & Link + Password Threads (`👥 Invite-Only` / `🔐 Link + Password`)**:
  - **Relay sees**: Hashed `channelId`, opaque `AES-256-GCM` ciphertext (`iv` + `data`), `nodeCount`, `version`, and timestamp.
  - **Relay NEVER sees**: Thread titles, messages, photos/files, participant names, decryption keys, or group passwords.
- **Public Browse Listings (`🌐 Public`)**:
  - Listing summary metadata (title, city, category, voucher fingerprint, and public `#live=` link so donors/buyers can contact the requester) is stored on `/board/requests` and `/board/circles` with automatic 30-day expiry for open listings and 3-report community auto-hide.
  - **Anonymous Family Essentials** listings never include real names, street addresses, or face photos, and all donor communication is mediated through a Trusted Voucher.

### Open Trust & Developer Registries

- **`vouchers.json`**: Public, git-audited registry of verified partner NGOs, local mosques/churches, school offices, and regional coordinators (public 12-char Verification IDs only — zero private keys).
- **`developers.json`**: Public registry of developer Verification IDs so any test/demo listing created by a developer is automatically flagged as **`🛠 Demo / Test Item`** with their GitHub username and ID.
