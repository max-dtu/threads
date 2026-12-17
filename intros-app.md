# Family Introductions App (`intros.html`) — Coordinator & Admin Guide

Live App: https://max-dtu.github.io/threads/intros.html  
1-Tap Install Link: https://max-dtu.github.io/threads/intros.html?install=1

---

## 1. What to do once a Coordinator / Voucher sends you their 12-char Public ID

When a trusted village coordinator, imam, or community elder sends you their 12-character Public ID (e.g. `A1B2-C3D4-E5F6`), follow these 3 steps:

### Step 1 — Add them to `vouchers.json`
Open `vouchers.json` in the repo root and add an entry inside the `"vouchers"` array:

```json
{
  "version": 1,
  "updatedAt": "2026-12-16",
  "description": "Curated registry of known community organizations, NGOs, and education coordinators whose Threads signing key fingerprints have been independently verified.",
  "vouchers": [
    {
      "fingerprint": "A1B2-C3D4-E5F6",
      "legalName": "Full Legal Name",
      "name": "Sheikh Ahmad — Al-Noor Mosque",
      "cvr": "",
      "linkedin": "",
      "facebook": "",
      "x": "",
      "website": "",
      "device": "moto g24 power (Android · Chrome)",
      "role": "Village Imam / Family Coordinator",
      "region": "Aleppo, Syria",
      "verifiedBy": "Founder / Regional Coordinator",
      "publicProofUrl": "",
      "verifiedAt": "2026-12-16"
    }
  ]
}
```

- **`fingerprint`** *(required)*: Exact 12-char Public ID they copied (`XXXX-XXXX-XXXX`). Technically, `{ "fingerprint": "XXXX-XXXX-XXXX" }` alone works — the Worker only checks `fingerprint`, and the app falls back to the name the coordinator entered on their own phone if `name` is omitted.
- **`name`** *(recommended)*: Public name shown on the `✓ Voucher:` badge on verified listings.
- **`role`**, **`region`**, **`verifiedBy`**, **`publicProofUrl`** *(optional)*: Helpful transparency metadata.

#### Should you include `name` / `region` anyway?
- **Yes — add `"name"` yourself** (you don't even need to ask them if you already know who they are on WhatsApp), e.g.:
  ```json
  { "fingerprint": "XXXX-XXXX-XXXX", "name": "Abu Ahmad — Aleppo" }
  ```
- **Why it helps**:
  1. **Accountability**: Months later, you'll immediately know who owns each ID in `vouchers.json` if you ever need to revoke one.
  2. **Consistent public badge**: Families always see the trusted name/village you verified (rather than a nickname or typo from their phone).
  3. **`role` and `region` are completely optional** — include them only if useful for your own records.

### Step 2 — Commit & push to `main`
```bash
git add vouchers.json
git commit -m "Add trusted coordinator <Name> to vouchers.json"
git push origin main
```

### Step 3 — Automatic activation (no Worker redeploy needed!)
- GitHub Pages publishes the updated `vouchers.json` in ~30–60 seconds.
- The Cloudflare Worker (`threads-zk-relay`) automatically refreshes `vouchers.json` every 2 minutes.
- From that moment on, whenever this coordinator opens a **Send to Voucher to Sign** snapshot link and taps **✓ Verify & List Profile**, the server accepts their signature and publishes the profile live!

### How to revoke a coordinator later
Remove their entry from `vouchers.json`, commit, and push to `main`. Within ~2 minutes, their signatures can no longer publish new profiles.

---

## 2. How the Privacy & Trust Architecture Works

- **Open to browse**: Anyone can view verified listings on `intros.html` (kept `noindex, nofollow` so search engines don't index it).
- **Card #1 only is public**: Only the structured fields in Card #1 are posted to the public list. All follow-up messages stay 100% E2EE private between the Person and their Wali.
- **Mutual Family Sign-off**: Both men's and women's profiles require **Person ↔ Wali / Father / Mother / Elder** mutual cryptographic sign-off.
- **Coordinator Snapshot Isolation**: Tapping **Send to Voucher to Sign** sends a one-shot `#record=...&vouch=1` snapshot of **Card #1 only** — the coordinator never receives `syncKey`, `writeToken`, private family messages, or incoming inquiries.
- **One-way Encrypted Inquiries**: Visitors tap **Send Private Inquiry** on a card; their message is AES-256-GCM encrypted with a separate one-way `inquiryKey` and delivered straight to the family's private thread inbox.
- **6-Month Auto-Delete & Self-Delete**: Listings automatically expire after **6 months (180 days)**, and the Person or Wali can delete their profile from the public list anytime using their private `deleteToken`.

---

## 3. Quick Message to Request a Coordinator's Public ID

### Arabic (WhatsApp)
> السلام عليكم، لاعتمادك كموثّق في تطبيق **التعارف العائلي**:
> 1. افتح الرابط: https://max-dtu.github.io/threads/intros.html?install=1
> 2. اضغط **«هويّتي»** بالأعلى ثم **«نسخ المفتاح العام ومعلومات الجهاز»** وأرسلها لي هنا.

### English
> Hi, to register you as a Trusted Voucher in **Family Introductions**:
> 1. Open: https://max-dtu.github.io/threads/intros.html?install=1
> 2. Tap **My ID** at the top, then **Copy Public ID & Device Info**, and send it to me here.
