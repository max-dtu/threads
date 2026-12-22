/**
 * Threads Zero-Knowledge Sync Relay (Cloudflare Worker)
 * Stores ONLY opaque AES-256-GCM encrypted envelopes keyed by a hashed channel ID.
 * The relay never sees thread titles, messages, media, or decryption keys.
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const MAX_BODY_BYTES = 10 * 1024 * 1024; // 10 MB per encrypted envelope
const MAX_BOARD_ITEM_BYTES = 32 * 1024; // 32 KB per public listing/club
const MAX_BOARD_ITEMS = 200;
const BOARD_EXPIRY_MS = 180 * 24 * 60 * 60 * 1000; // 6 months (180 days) auto-expiry for all listings
const INTROS_EXPIRY_MS = 180 * 24 * 60 * 60 * 1000; // 6 months (180 days) auto-expiry
const AUTO_HIDE_FLAG_THRESHOLD = 3; // Hide public item after 3 distinct reporters
const RATE_LIMIT_POSTS_PER_HOUR = 10;
const RATE_LIMIT_FLAGS_PER_HOUR = 20;
const RATE_LIMIT_RELAY_PER_HOUR = 60;
const RATE_LIMIT_INBOX_PER_HOUR = 8;
const MAX_INBOX_ITEM_BYTES = 64 * 1024;
const MAX_INBOX_ITEMS = 50;
const TTL_SECONDS = 60 * 60 * 24 * 185; // 185 days (> 6 months)
const INTROS_TTL_SECONDS = 60 * 60 * 24 * 185; // 185 days (> 6 months)
const VOUCHERS_REGISTRY_URL = 'https://max-dtu.github.io/threads/vouchers.json';
let cachedVouchers = { fetchedAt: 0, fps: new Set() };

async function isTrustedVoucherFingerprint(fp) {
  const norm = String(fp || '').trim().toUpperCase();
  if (!norm) return false;
  const now = Date.now();
  if (now - cachedVouchers.fetchedAt > 2 * 60 * 1000) {
    try {
      const res = await fetch(`${VOUCHERS_REGISTRY_URL}?_=${now}`);
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data && data.vouchers) ? data.vouchers : [];
        const fps = new Set(
          list
            .map((v) => String((v && v.fingerprint) || '').trim().toUpperCase())
            .filter(Boolean)
        );
        cachedVouchers = { fetchedAt: now, fps };
      }
    } catch {
      // keep previous cache on transient fetch error
    }
  }
  return cachedVouchers.fps.has(norm);
}

async function sha256Hex(str) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(str)));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashIpShort(request) {
  const ip =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For') ||
    'unknown';
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`threads-rl:${ip}`)
  );
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 16);
}

async function checkRateLimit(env, ipHash, bucket, maxPerHour) {
  const hourSlot = Math.floor(Date.now() / (60 * 60 * 1000));
  const key = `rl:${bucket}:${ipHash}:${hourSlot}`;
  const raw = await env.THREADS_RELAY.get(key);
  const count = raw ? Number(raw) || 0 : 0;
  if (count >= maxPerHour) {
    return false;
  }
  await env.THREADS_RELAY.put(key, String(count + 1), { expirationTtl: 3700 });
  return true;
}

function isPublicItemVisible(item, now) {
  if (!item || !item.id) return false;
  if ((Number(item.flagCount) || 0) >= AUTO_HIDE_FLAG_THRESHOLD) return false;
  // Delivered donation audit records remain visible; all other listings auto-expire after 6 months (180 days)
  if (item.status === 'delivered') return true;
  if (item.postedAt && now - Number(item.postedAt) > BOARD_EXPIRY_MS) return false;
  return true;
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return json({ ok: true, service: 'threads-zk-relay' });
    }

    // Zero-knowledge public encryption key directory (/pubkey/:fingerprint)
    const pubkeyMatch = url.pathname.match(/^\/pubkey\/([a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4})$/i);
    if (pubkeyMatch) {
      const fp = pubkeyMatch[1].toLowerCase();
      const key = `pubkey:${fp}`;
      if (request.method === 'GET') {
        const raw = await env.THREADS_RELAY.get(key);
        if (!raw) return json({ exists: false }, 404);
        const rec = JSON.parse(raw);
        return json({ ok: true, exists: true, ...rec });
      }
      if (request.method === 'POST') {
        const text = await request.text();
        if (text.length > 4096) return json({ error: 'Payload too large' }, 413);
        let body;
        try {
          body = JSON.parse(text);
        } catch {
          return json({ error: 'Invalid JSON' }, 400);
        }
        if (!body || !body.encPublicJwk || body.encPublicJwk.kty !== 'EC' || body.encPublicJwk.crv !== 'P-256') {
          return json({ error: 'Valid ECDH P-256 public JWK required' }, 400);
        }
        const rec = { encPublicJwk: body.encPublicJwk, updatedAt: Date.now() };
        await env.THREADS_RELAY.put(key, JSON.stringify(rec), { expirationTtl: TTL_SECONDS });
        return json({ ok: true });
      }
      return json({ error: 'Method not allowed' }, 405);
    }

    // Zero-knowledge E2EE DM handshake mailbox (/dm/:fingerprint)
    const dmMatch = url.pathname.match(/^\/dm\/([a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4})$/i);
    if (dmMatch) {
      const fp = dmMatch[1].toLowerCase();
      const dmKey = `dm:${fp}`;
      if (request.method === 'GET') {
        const raw = await env.THREADS_RELAY.get(dmKey);
        const items = raw ? JSON.parse(raw) : [];
        return json({ ok: true, items: Array.isArray(items) ? items : [] });
      }
      if (request.method === 'POST') {
        const ipHash = await hashIpShort(request);
        if (!(await checkRateLimit(env, ipHash, 'inbox', RATE_LIMIT_INBOX_PER_HOUR))) {
          return json({ error: 'Rate limit reached. Please try again later.' }, 429);
        }
        const text = await request.text();
        if (text.length > MAX_INBOX_ITEM_BYTES) return json({ error: 'Envelope too large' }, 413);
        let body;
        try {
          body = JSON.parse(text);
        } catch {
          return json({ error: 'Invalid JSON' }, 400);
        }
        const envObj = body && body.envelope;
        if (!envObj || !envObj.encrypted || !envObj.epk || !envObj.iv || !envObj.data) {
          return json({ error: 'Encrypted ECDH envelope required' }, 400);
        }
        const existingRaw = await env.THREADS_RELAY.get(dmKey);
        const existing = existingRaw ? JSON.parse(existingRaw) : [];
        const entry = {
          id: `${Date.now().toString(36)}-${ipHash.slice(0, 6)}`,
          receivedAt: Date.now(),
          envelope: {
            encrypted: true,
            epk: envObj.epk,
            iv: String(envObj.iv),
            data: String(envObj.data),
          },
        };
        const next = [entry, ...(Array.isArray(existing) ? existing : [])].slice(0, MAX_INBOX_ITEMS);
        await env.THREADS_RELAY.put(dmKey, JSON.stringify(next), { expirationTtl: 60 * 60 * 24 * 30 });
        return json({ ok: true, id: entry.id, count: next.length });
      }
      return json({ error: 'Method not allowed' }, 405);
    }

    // Cryptographic voucher sign-off upgrade for a public Browse listing
    if (url.pathname === '/board/requests/vouch' && request.method === 'POST') {
      const ipHash = await hashIpShort(request);
      if (!(await checkRateLimit(env, ipHash, 'post', RATE_LIMIT_POSTS_PER_HOUR))) {
        return json({ error: 'Too many requests. Please try again later.' }, 429);
      }
      const text = await request.text();
      if (text.length > MAX_BOARD_ITEM_BYTES) {
        return json({ error: 'Payload too large' }, 413);
      }
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        return json({ error: 'Invalid JSON' }, 400);
      }
      const { listingId, threadId, voucherName, voucherRole, voucherFingerprint, tipHash } = body || {};
      if (!voucherName || !voucherFingerprint || (!listingId && !threadId)) {
        return json({ error: 'Missing required vouch fields' }, 400);
      }

      const boardKey = 'board:requests';
      const existingRaw = await env.THREADS_RELAY.get(boardKey);
      const existing = existingRaw ? JSON.parse(existingRaw) : [];
      if (!Array.isArray(existing)) {
        return json({ ok: false, updated: false });
      }

      const prefix = threadId ? `${String(threadId).slice(0, 12)}-` : '';
      let updated = false;
      const today = new Date().toISOString().slice(0, 10);
      const label = voucherRole ? `${voucherName} (${voucherRole})` : String(voucherName);

      const next = existing.map((item) => {
        if (!item || !item.id) return item;
        const matches =
          (listingId && item.id === listingId) ||
          (prefix && item.id.startsWith(prefix));
        if (!matches) return item;
        updated = true;
        const milestones = Array.isArray(item.milestones) ? [...item.milestones] : [];
        milestones.push({
          date: today,
          labelEn: `Vouched & signed off by ${label} (${voucherFingerprint})`,
          labelAr: `تم الاعتماد والتوقيع من ${label} (${voucherFingerprint})`,
        });
        return {
          ...item,
          vouchedBy: label,
          voucherFingerprint: String(voucherFingerprint),
          vouchedAt: today,
          ...(tipHash ? { tipHash: String(tipHash) } : {}),
          milestones,
        };
      });

      if (updated) {
        await env.THREADS_RELAY.put(boardKey, JSON.stringify(next), {
          expirationTtl: TTL_SECONDS,
        });
      }
      return json({ ok: true, updated });
    }

    // Cryptographic Wali / Family Guardian confirmation on Family Introductions
    if (url.pathname === '/board/intros/wali' && request.method === 'POST') {
      const ipHash = await hashIpShort(request);
      if (!(await checkRateLimit(env, ipHash, 'post', RATE_LIMIT_POSTS_PER_HOUR))) {
        return json({ error: 'Too many requests. Please try again later.' }, 429);
      }
      let body;
      try {
        body = JSON.parse(await request.text());
      } catch {
        return json({ error: 'Invalid JSON' }, 400);
      }
      const { listingId, threadId, waliName, waliRole, waliFingerprint } = body || {};
      if (!waliName || !waliFingerprint || (!listingId && !threadId)) {
        return json({ error: 'Missing required wali fields' }, 400);
      }

      const boardKey = 'board:intros';
      const existingRaw = await env.THREADS_RELAY.get(boardKey);
      const existing = existingRaw ? JSON.parse(existingRaw) : [];
      if (!Array.isArray(existing)) return json({ ok: false, updated: false });

      const prefix = threadId ? `${String(threadId).slice(0, 8)}-` : '';
      const label = waliRole ? `${waliName} (${waliRole})` : String(waliName);
      let updated = false;
      const next = existing.map((item) => {
        if (!item || !item.id) return item;
        const matches =
          (listingId && item.id === listingId) ||
          (prefix && item.id.includes(prefix));
        if (!matches) return item;
        updated = true;
        return {
          ...item,
          waliConfirmed: true,
          waliName: label,
          waliFingerprint: String(waliFingerprint),
        };
      });

      if (updated) {
        await env.THREADS_RELAY.put(boardKey, JSON.stringify(next), {
          expirationTtl: TTL_SECONDS,
        });
      }
      return json({ ok: true, updated });
    }

    // Owner-authenticated Delete / Unlist endpoint for all shared boards (requests, circles, intros)
    const deleteMatch = url.pathname.match(/^\/board\/(requests|circles|intros)\/delete$/);
    if (deleteMatch && request.method === 'POST') {
      let body;
      try {
        body = JSON.parse(await request.text());
      } catch {
        return json({ error: 'Invalid JSON' }, 400);
      }
      const targetId = body && typeof body.id === 'string' ? body.id.trim() : '';
      const deleteToken = body && typeof body.deleteToken === 'string' ? body.deleteToken.trim() : '';
      if (!targetId || !deleteToken) {
        return json({ error: 'Missing id or deleteToken' }, 400);
      }
      const boardKind = deleteMatch[1];
      const boardKey = `board:${boardKind}`;
      const existingRaw = await env.THREADS_RELAY.get(boardKey);
      const existing = existingRaw ? JSON.parse(existingRaw) : [];
      if (!Array.isArray(existing)) return json({ ok: true, deleted: false });

      const target = existing.find((x) => x && x.id === targetId);
      if (!target) return json({ ok: true, deleted: false });
      const providedHash = await sha256Hex(deleteToken);
      if (!target.deleteTokenHash || providedHash !== target.deleteTokenHash) {
        return json({ error: 'Unauthorized: invalid delete token' }, 403);
      }

      // Transparency lock: once a donation is In Progress or Delivered, it cannot be erased from the public audit trail
      if (
        boardKind === 'requests' &&
        target.category !== 'skills' &&
        (target.status === 'in_progress' || target.status === 'delivered')
      ) {
        return json(
          {
            error:
              'Transparency lock: In-progress or delivered donation records cannot be deleted so donors and the community can audit where donations went.',
          },
          403
        );
      }

      const next = existing.filter((x) => x && x.id !== targetId);
      await env.THREADS_RELAY.put(boardKey, JSON.stringify(next), {
        expirationTtl: boardKind === 'intros' ? INTROS_TTL_SECONDS : TTL_SECONDS,
      });
      return json({ ok: true, deleted: true });
    }

    // One-tap Report / Flag endpoint for public boards (auto-hides after 3 distinct reporters)
    const flagMatch = url.pathname.match(/^\/board\/(requests|circles|intros)\/flag$/);
    if (flagMatch && request.method === 'POST') {
      const ipHash = await hashIpShort(request);
      if (!(await checkRateLimit(env, ipHash, 'flag', RATE_LIMIT_FLAGS_PER_HOUR))) {
        return json({ error: 'Too many reports. Please try again later.' }, 429);
      }
      let body;
      try {
        body = JSON.parse(await request.text());
      } catch {
        return json({ error: 'Invalid JSON' }, 400);
      }
      const targetId = body && typeof body.id === 'string' ? body.id.trim() : '';
      if (!targetId) return json({ error: 'Missing item id' }, 400);

      const boardKey = `board:${flagMatch[1]}`;
      const existingRaw = await env.THREADS_RELAY.get(boardKey);
      const existing = existingRaw ? JSON.parse(existingRaw) : [];
      if (!Array.isArray(existing)) return json({ ok: true, flagged: false });

      let flagged = false;
      let hidden = false;
      const next = existing.map((item) => {
        if (!item || item.id !== targetId) return item;
        const reporters = Array.isArray(item.flaggedBy) ? [...item.flaggedBy] : [];
        if (!reporters.includes(ipHash)) {
          reporters.push(ipHash);
        }
        flagged = true;
        hidden = reporters.length >= AUTO_HIDE_FLAG_THRESHOLD;
        return {
          ...item,
          flaggedBy: reporters,
          flagCount: reporters.length,
        };
      });

      if (flagged) {
        await env.THREADS_RELAY.put(boardKey, JSON.stringify(next), {
          expirationTtl: TTL_SECONDS,
        });
      }
      return json({ ok: true, flagged, hidden });
    }

    // Public Browse & Clubs shared board endpoints (private threads stay E2EE on /relay/:id)
    const boardMatch = url.pathname.match(/^\/board\/(requests|circles|intros)$/);
    if (boardMatch) {
      const boardKey = `board:${boardMatch[1]}`;

      if (request.method === 'GET') {
        const raw = await env.THREADS_RELAY.get(boardKey);
        const items = raw ? JSON.parse(raw) : [];
        const now = Date.now();
        const isIntros = boardMatch[1] === 'intros';
        const visible = (Array.isArray(items) ? items : [])
          .filter((item) => {
            if (!isPublicItemVisible(item, now, boardMatch[1])) return false;
            if (isIntros) {
              if (!item.waliConfirmed || !item.waliFingerprint) return false;
              if (!item.coordinatorConfirmed || !item.coordinatorFingerprint) return false;
            }
            return true;
          })
          .map((item) => {
            const { flaggedBy, deleteTokenHash, ...publicItem } = item;
            return publicItem;
          });
        return json({ ok: true, items: visible });
      }

      if (request.method === 'POST') {
        const ipHash = await hashIpShort(request);
        if (!(await checkRateLimit(env, ipHash, 'post', RATE_LIMIT_POSTS_PER_HOUR))) {
          return json({ error: 'Rate limit reached. Please try again in an hour.' }, 429);
        }
        const text = await request.text();
        if (text.length > MAX_BOARD_ITEM_BYTES) {
          return json({ error: 'Listing too large' }, 413);
        }
        let body;
        try {
          body = JSON.parse(text);
        } catch {
          return json({ error: 'Invalid JSON' }, 400);
        }
        const item = body && body.item;
        if (!item || typeof item !== 'object' || !item.id || typeof item.id !== 'string') {
          return json({ error: 'Missing valid item.id' }, 400);
        }
        if (boardMatch[1] === 'intros') {
          if (!item.waliConfirmed || !item.waliFingerprint) {
            return json(
              { error: 'Mutual Family (Person ↔ Wali) signature required before listing.' },
              400
            );
          }
          if (!item.coordinatorConfirmed || !item.coordinatorFingerprint) {
            return json(
              { error: 'Trusted Coordinator / Imam / Elder signature (vouchers.json) required before listing.' },
              400
            );
          }
          const verifiedCoord = await isTrustedVoucherFingerprint(item.coordinatorFingerprint);
          if (!verifiedCoord) {
            return json(
              { error: 'Coordinator fingerprint is not registered in trusted vouchers.json.' },
              403
            );
          }
        }

        const existingRaw = await env.THREADS_RELAY.get(boardKey);
        const existing = existingRaw ? JSON.parse(existingRaw) : [];
        const list = Array.isArray(existing) ? existing : [];
        const prevItem = list.find((x) => x && x.id === item.id);
        if (prevItem) {
          if (prevItem.status && prevItem.status !== 'open') {
            return json({ error: 'This listing is no longer open and cannot be edited.' }, 403);
          }
          if (prevItem.deleteTokenHash) {
            const providedToken = typeof body.deleteToken === 'string' ? body.deleteToken.trim() : '';
            const providedHash = providedToken ? await sha256Hex(providedToken) : '';
            if (!providedHash || providedHash !== prevItem.deleteTokenHash) {
              return json({ error: 'Unauthorized: invalid owner token for listing update' }, 403);
            }
          }
        }
        const stampedItem = {
          ...item,
          deleteTokenHash: (prevItem && prevItem.deleteTokenHash) || item.deleteTokenHash,
          vouched: (prevItem && prevItem.vouched) || Boolean(item.vouched),
          vouchedBy: prevItem && prevItem.vouched ? prevItem.vouchedBy : item.vouchedBy,
          postedAt: (prevItem && prevItem.postedAt) || item.postedAt || Date.now(),
          flagCount: (prevItem && prevItem.flagCount) || 0,
          flaggedBy: (prevItem && prevItem.flaggedBy) || [],
        };
        const filtered = list.filter((x) => x && x.id !== item.id);
        const next = [stampedItem, ...filtered].slice(0, MAX_BOARD_ITEMS);

        await env.THREADS_RELAY.put(boardKey, JSON.stringify(next), {
          expirationTtl: boardMatch[1] === 'intros' ? INTROS_TTL_SECONDS : TTL_SECONDS,
        });
        return json({ ok: true, count: next.length });
      }

      return json({ error: 'Method not allowed' }, 405);
    }

    // Private Donor Inquiry Inbox for Read-Only public threads (keeps public hash chain spam-free)
    const inboxMatch = url.pathname.match(/^\/inbox\/([a-f0-9]{32,64})$/);
    if (inboxMatch) {
      const channelId = inboxMatch[1];
      const inboxKey = `inbox:${channelId}`;

      if (request.method === 'GET') {
        const wt = (url.searchParams.get('wt') || '').trim();
        const chRaw = await env.THREADS_RELAY.get(channelId);
        const chRec = chRaw ? JSON.parse(chRaw) : null;
        if (chRec && chRec.writeTokenHash) {
          if (!wt || (await sha256Hex(wt)) !== chRec.writeTokenHash) {
            return json({ error: 'Unauthorized: valid writeToken required' }, 403);
          }
        }
        const raw = await env.THREADS_RELAY.get(inboxKey);
        const items = raw ? JSON.parse(raw) : [];
        return json({ ok: true, items: Array.isArray(items) ? items : [] });
      }

      if (request.method === 'POST') {
        const ipHash = await hashIpShort(request);
        if (!(await checkRateLimit(env, ipHash, 'inbox', RATE_LIMIT_INBOX_PER_HOUR))) {
          return json({ error: 'Rate limit reached. Please try again later.' }, 429);
        }
        const text = await request.text();
        if (text.length > MAX_INBOX_ITEM_BYTES) {
          return json({ error: 'Inquiry too large' }, 413);
        }
        let body;
        try {
          body = JSON.parse(text);
        } catch {
          return json({ error: 'Invalid JSON' }, 400);
        }
        if (!body || !body.envelope || !body.envelope.encrypted || !body.envelope.iv || !body.envelope.data) {
          return json({ error: 'Only encrypted envelopes are accepted' }, 400);
        }
        const existingRaw = await env.THREADS_RELAY.get(inboxKey);
        const existing = existingRaw ? JSON.parse(existingRaw) : [];
        const entry = {
          id: `${Date.now().toString(36)}-${ipHash.slice(0, 6)}`,
          receivedAt: Date.now(),
          envelope: {
            encrypted: true,
            iv: String(body.envelope.iv),
            data: String(body.envelope.data),
          },
        };
        const next = [entry, ...(Array.isArray(existing) ? existing : [])].slice(0, MAX_INBOX_ITEMS);
        await env.THREADS_RELAY.put(inboxKey, JSON.stringify(next), {
          expirationTtl: 60 * 60 * 24 * 30,
        });
        return json({ ok: true, id: entry.id, count: next.length });
      }

      return json({ error: 'Method not allowed' }, 405);
    }

    const match = url.pathname.match(/^\/relay\/([a-f0-9]{32,64})$/);
    if (!match) {
      return json({ error: 'Invalid channel' }, 400);
    }
    const channelId = match[1];

    if (request.method === 'GET') {
      const raw = await env.THREADS_RELAY.get(channelId);
      if (!raw) return json({ exists: false }, 404);
      const record = JSON.parse(raw);
      const since = Number(url.searchParams.get('since') || '0');
      if (since && record.version <= since) {
        return json({ unchanged: true, version: record.version });
      }
      return json({ exists: true, ...record });
    }

    if (request.method === 'POST') {
      const ipHash = await hashIpShort(request);
      if (!(await checkRateLimit(env, ipHash, 'relay', RATE_LIMIT_RELAY_PER_HOUR))) {
        return json({ error: 'Too many updates. Please slow down.' }, 429);
      }

      const text = await request.text();
      if (text.length > MAX_BODY_BYTES) {
        return json({ error: 'Envelope too large' }, 413);
      }

      let body;
      try {
        body = JSON.parse(text);
      } catch {
        return json({ error: 'Invalid JSON' }, 400);
      }

      if (!body || !body.envelope || !body.envelope.encrypted || !body.envelope.iv || !body.envelope.data) {
        return json({ error: 'Only encrypted envelopes are accepted' }, 400);
      }

      const existingRaw = await env.THREADS_RELAY.get(channelId);
      const existing = existingRaw ? JSON.parse(existingRaw) : null;

      // Enforce cryptographic writeToken so read-only viewers cannot append troll nodes
      if (existing && existing.writeTokenHash) {
        const providedToken = typeof body.writeToken === 'string' ? body.writeToken.trim() : '';
        if (!providedToken || (await sha256Hex(providedToken)) !== existing.writeTokenHash) {
          return json({ error: 'Read-only public thread — only creator or invited vouchers can append' }, 403);
        }
      }

      const incomingCount = Number(body.nodeCount) || 0;

      // Prevent stale client from overwriting a longer chain
      if (existing && incomingCount < (existing.nodeCount || 0)) {
        return json({ conflict: true, existing }, 409);
      }

      const nextVersion = existing ? existing.version + 1 : 1;
      const writeTokenHash =
        (existing && existing.writeTokenHash) ||
        (typeof body.writeTokenHash === 'string' && /^[a-f0-9]{64}$/.test(body.writeTokenHash)
          ? body.writeTokenHash
          : '');
      const record = {
        version: nextVersion,
        nodeCount: incomingCount,
        updatedAt: Date.now(),
        ...(writeTokenHash ? { writeTokenHash } : {}),
        envelope: {
          encrypted: true,
          iv: String(body.envelope.iv),
          data: String(body.envelope.data),
        },
      };

      await env.THREADS_RELAY.put(channelId, JSON.stringify(record), {
        expirationTtl: TTL_SECONDS,
      });

      return json({ ok: true, version: nextVersion, nodeCount: incomingCount });
    }

    return json({ error: 'Method not allowed' }, 405);
  },
};
