/**
 * Threads Zero-Knowledge Sync Relay (Cloudflare Worker)
 * Stores ONLY opaque AES-256-GCM encrypted envelopes keyed by a hashed channel ID.
 * The relay never sees thread titles, messages, media, or decryption keys.
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Write-Token, X-Push-Token',
};

const MAX_BODY_BYTES = 10 * 1024 * 1024; // 10 MB per encrypted envelope
const MAX_BOARD_ITEM_BYTES = 32 * 1024; // 32 KB per public listing/club
const MAX_BOARD_ITEMS = 200;
const BOARD_EXPIRY_MS = 180 * 24 * 60 * 60 * 1000; // 6 months (180 days) auto-expiry for all listings
const INTROS_EXPIRY_MS = 180 * 24 * 60 * 60 * 1000; // 6 months (180 days) auto-expiry
const AUTO_HIDE_FLAG_THRESHOLD = 3; // Hide public item after 3 distinct reporters
const RATE_LIMIT_POSTS_PER_HOUR = 10;
const RATE_LIMIT_NEW_LISTINGS_PER_DAY = 3; // Max 3 new Browse listings per IP per 24h
const RATE_LIMIT_FLAGS_PER_HOUR = 20;
const RATE_LIMIT_RELAY_PER_HOUR = 240;
const RATE_LIMIT_INBOX_PER_HOUR = 8;
const RATE_LIMIT_CALLS_PER_HOUR = 30;
const TRANSFER_TTL_SECONDS = 600; // 10 minutes
const RATE_LIMIT_TRANSFERS_PER_HOUR = 12;
const CALL_TTL_SECONDS = 90;
const CALL_RING_TTL_SECONDS = 60;
const PUSH_SUB_TTL_SECONDS = 60 * 60 * 24 * 90; // 90 days
const MAX_CALL_BODY_BYTES = 64 * 1024;
const POW_DIFFICULTY_BITS = 14; // ~0.5-1.5s silent SHA-256 PoW for new Browse listings
const POW_WINDOW_MS = 10 * 60 * 1000;
const MIN_LISTING_CONTENT_CHARS = 15;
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
        const fps = new Set();
        for (const v of list) {
          if (!v) continue;
          const vFps = Array.isArray(v.devices)
            ? v.devices.map((d) => d && d.fingerprint).filter(Boolean)
            : Array.isArray(v.fingerprints)
              ? v.fingerprints
              : v.fingerprint
                ? [v.fingerprint]
                : [];
          for (const f of vFps) {
            const normFp = String(f || '').trim().toUpperCase();
            if (normFp) fps.add(normFp);
          }
        }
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

function bytesToBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function sendWebPush(env, subscription, { urgency = 'high', ttl = 60 } = {}) {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_JWK || !subscription || !subscription.endpoint) {
    return { sent: false, configured: false };
  }
  try {
    const endpointOrigin = new URL(subscription.endpoint).origin;
    const enc = new TextEncoder();
    const header = bytesToBase64Url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
    const payload = bytesToBase64Url(
      enc.encode(
        JSON.stringify({
          aud: endpointOrigin,
          exp: Math.floor(Date.now() / 1000) + 43200,
          sub: 'mailto:threads@xthreads.app',
        })
      )
    );
    const unsigned = `${header}.${payload}`;
    const privJwk = typeof env.VAPID_PRIVATE_JWK === 'string'
      ? JSON.parse(env.VAPID_PRIVATE_JWK)
      : env.VAPID_PRIVATE_JWK;
    const key = await crypto.subtle.importKey(
      'jwk',
      privJwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign']
    );
    const sigBuf = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      enc.encode(unsigned)
    );
    const jwt = `${unsigned}.${bytesToBase64Url(new Uint8Array(sigBuf))}`;
    const res = await fetch(subscription.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `vapid t=${jwt}, k=${env.VAPID_PUBLIC_KEY}`,
        TTL: String(ttl),
        Urgency: urgency,
        'Content-Length': '0',
      },
    });
    return {
      sent: res.ok,
      configured: true,
      status: res.status,
      gone: res.status === 404 || res.status === 410,
    };
  } catch {
    return { sent: false, configured: true, status: 0, gone: false };
  }
}

async function triggerPushForFingerprint(env, fp, hint) {
  const normFp = String(fp || '').trim().toLowerCase();
  if (!/^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/.test(normFp)) {
    return { sent: false };
  }
  const subKey = `pushsub:${normFp}`;
  const raw = await env.THREADS_RELAY.get(subKey);
  if (!raw) return { sent: false, subscribed: false };
  let sub;
  try {
    sub = JSON.parse(raw);
  } catch {
    return { sent: false };
  }
  const cleanHint = {
    kind: hint && hint.kind === 'call' ? 'call' : 'message',
    channelId: hint && typeof hint.channelId === 'string' ? hint.channelId : '',
    ts: Date.now(),
  };
  await env.THREADS_RELAY.put(`pushhint:${normFp}`, JSON.stringify(cleanHint), {
    expirationTtl: 60,
  });
  const res = await sendWebPush(env, sub, {
    urgency: cleanHint.kind === 'call' ? 'high' : 'normal',
    ttl: cleanHint.kind === 'call' ? 60 : 3600,
  });
  if (res.gone) {
    await env.THREADS_RELAY.delete(subKey);
  }
  return res;
}

async function computePublicKeyFingerprint(publicJwk) {
  if (!publicJwk || publicJwk.kty !== 'EC' || publicJwk.crv !== 'P-256' || !publicJwk.x || !publicJwk.y) {
    return '';
  }
  const canonical = JSON.stringify({
    crv: publicJwk.crv,
    kty: publicJwk.kty,
    x: publicJwk.x,
    y: publicJwk.y,
  });
  const hash = await sha256Hex(canonical);
  return `${hash.slice(0, 4)}-${hash.slice(4, 8)}-${hash.slice(8, 12)}`;
}

async function verifyEcdsaSignature(publicJwk, payload, signatureB64) {
  try {
    const key = await crypto.subtle.importKey(
      'jwk',
      publicJwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    const bin = atob(String(signatureB64 || ''));
    const sigBytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) sigBytes[i] = bin.charCodeAt(i);
    return await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      sigBytes,
      new TextEncoder().encode(String(payload))
    );
  } catch {
    return false;
  }
}

async function verifyChannelWriteToken(env, channelId, writeToken) {
  const chId = String(channelId || '').trim().toLowerCase();
  const tok = String(writeToken || '').trim();
  if (!/^[a-f0-9]{32,64}$/.test(chId) || !tok) return false;
  const raw = await env.THREADS_RELAY.get(chId);
  if (!raw) return false;
  try {
    const rec = JSON.parse(raw);
    if (!rec || !rec.writeTokenHash) return false;
    return (await sha256Hex(tok)) === rec.writeTokenHash;
  } catch {
    return false;
  }
}

async function verifyOwnerAuth(fp, publicJwk, ts, signature, purpose) {
  const normFp = String(fp || '').trim().toLowerCase();
  if (!/^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/.test(normFp)) return false;
  const tsNum = Number(ts);
  if (!Number.isFinite(tsNum) || Math.abs(Date.now() - tsNum) > 5 * 60 * 1000) return false;
  if (!publicJwk || !signature) return false;
  const derived = await computePublicKeyFingerprint(publicJwk);
  if (!derived || derived.toLowerCase() !== normFp) return false;
  return verifyEcdsaSignature(publicJwk, `${purpose}:${normFp}:${tsNum}`, signature);
}

async function verifyListingPoW(itemId, pow, difficultyBits = POW_DIFFICULTY_BITS) {
  if (!pow || typeof pow !== 'object') return false;
  const ts = Number(pow.ts);
  const nonce = Number(pow.nonce);
  if (!Number.isFinite(ts) || !Number.isInteger(nonce) || nonce < 0) return false;
  if (Math.abs(Date.now() - ts) > POW_WINDOW_MS) return false;
  const hash = await sha256Hex(`threads-pow-v1:${itemId}:${ts}:${nonce}`);
  const fullHexZeros = Math.floor(difficultyBits / 4);
  const remBits = difficultyBits % 4;
  const maxNibble = remBits ? 1 << (4 - remBits) : 16;
  return hash.startsWith('0'.repeat(fullHexZeros)) && (!remBits || parseInt(hash[fullHexZeros], 16) < maxNibble);
}

function stripTemplateLabels(text) {
  return String(text || '')
    .split('\n')
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed || /^---.*---$/.test(trimmed)) return '';
      const idx = trimmed.indexOf(':');
      return idx > 0 && idx < 70 ? trimmed.slice(idx + 1).trim() : trimmed;
    })
    .filter(Boolean)
    .join(' ')
    .trim();
}

async function checkDailyRateLimit(env, ipHash, bucket, maxPerDay) {
  const daySlot = Math.floor(Date.now() / (24 * 60 * 60 * 1000));
  const key = `rl:d:${bucket}:${ipHash}:${daySlot}`;
  const raw = await env.THREADS_RELAY.get(key);
  const count = raw ? Number(raw) || 0 : 0;
  if (count >= maxPerDay) {
    return false;
  }
  await env.THREADS_RELAY.put(key, String(count + 1), { expirationTtl: 86500 });
  return true;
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

const MEM_RATE_LIMITS = new Map();
const MAX_MEM_RATE_LIMITS = 2000;

async function checkRateLimit(env, ipHash, bucket, maxPerHour) {
  const hourSlot = Math.floor(Date.now() / (60 * 60 * 1000));
  const key = `rl:${bucket}:${ipHash}:${hourSlot}`;
  const raw = await env.THREADS_RELAY.get(key);
  const kvCount = raw ? Number(raw) || 0 : 0;
  const memCount = MEM_RATE_LIMITS.get(key) || 0;
  const count = Math.max(kvCount, memCount);
  if (count >= maxPerHour) {
    return false;
  }
  const nextCount = count + 1;
  if (MEM_RATE_LIMITS.size >= MAX_MEM_RATE_LIMITS) {
    MEM_RATE_LIMITS.clear();
  }
  MEM_RATE_LIMITS.set(key, nextCount);
  try {
    await env.THREADS_RELAY.put(key, String(nextCount), { expirationTtl: 3700 });
  } catch {
    // KV enforces 1 write/sec per key; in-memory count still guards bursts.
  }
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

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS, ...SECURITY_HEADERS },
  });
}

export default {
  async fetch(request, env) {
    try {
      return await handleRequest(request, env);
    } catch {
      return json({ error: 'Relay temporarily unavailable. Please retry.' }, 503);
    }
  },
  async scheduled(event, env) {
    try {
      await runStudyPushCron(env, event && event.scheduledTime ? Number(event.scheduledTime) : Date.now());
    } catch {
      // non-fatal
    }
  },
};

function sanitizeZkPushSchedule(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const tzOffsetMin = Number.isFinite(Number(raw.tzOffsetMin))
    ? Math.max(-840, Math.min(840, Math.round(Number(raw.tzOffsetMin))))
    : 0;
  const weeklySlots = [];
  for (const s of Array.isArray(raw.weeklySlots) ? raw.weeklySlots : []) {
    if (weeklySlots.length >= 32) break;
    if (!s || typeof s !== 'object') continue;
    const wsId = typeof s.wsId === 'string' ? s.wsId.trim() : '';
    const day = Number(s.day);
    const minuteOfDay = Number(s.minuteOfDay);
    if (!/^[a-zA-Z0-9._-]{1,40}$/.test(wsId)) continue;
    if (!Number.isInteger(day) || day < 0 || day > 6) continue;
    if (!Number.isFinite(minuteOfDay) || minuteOfDay < 0 || minuteOfDay >= 1440) continue;
    weeklySlots.push({ wsId, day, minuteOfDay: Math.round(minuteOfDay) });
  }
  const oneShotUtcMs = [];
  for (const o of Array.isArray(raw.oneShotUtcMs) ? raw.oneShotUtcMs : []) {
    if (oneShotUtcMs.length >= 60) break;
    if (!o || typeof o !== 'object') continue;
    const wsId = typeof o.wsId === 'string' ? o.wsId.trim() : '';
    const triggerAtMs = Number(o.triggerAtMs);
    if (!/^[a-zA-Z0-9._-]{1,40}$/.test(wsId)) continue;
    if (!Number.isFinite(triggerAtMs) || triggerAtMs <= 0) continue;
    oneShotUtcMs.push({ wsId, triggerAtMs: Math.round(triggerAtMs) });
  }
  return { tzOffsetMin, weeklySlots, oneShotUtcMs };
}

async function runStudyPushCron(env, nowMs) {
  const indexRaw = await env.THREADS_RELAY.get('pushsched_index');
  if (!indexRaw) return;
  let fps;
  try {
    fps = JSON.parse(indexRaw);
  } catch {
    return;
  }
  if (!Array.isArray(fps) || fps.length === 0) return;

  const WINDOW_MS = 15 * 60 * 1000;
  for (const fp of fps.slice(0, 500)) {
    const raw = await env.THREADS_RELAY.get(`pushsched:${fp}`);
    if (!raw) continue;
    let rec;
    try {
      rec = JSON.parse(raw);
    } catch {
      continue;
    }
    if (!rec) continue;
    const tzOffsetMin = Number(rec.tzOffsetMin) || 0;
    const localNow = new Date(nowMs - tzOffsetMin * 60 * 1000);
    const localDay = localNow.getUTCDay();
    const localMin = localNow.getUTCHours() * 60 + localNow.getUTCMinutes();
    const dateKey = `${localNow.getUTCFullYear()}-${localNow.getUTCMonth() + 1}-${localNow.getUTCDate()}`;
    const lastSent = new Set(Array.isArray(rec.lastSentKeys) ? rec.lastSentKeys : []);
    let dirty = false;

    for (const slot of Array.isArray(rec.weeklySlots) ? rec.weeklySlots : []) {
      if (slot.day !== localDay) continue;
      if (localMin >= slot.minuteOfDay && localMin < slot.minuteOfDay + 15) {
        const key = `w:${slot.wsId}:${dateKey}:${slot.minuteOfDay}`;
        if (!lastSent.has(key)) {
          await triggerPushForFingerprint(env, fp, { kind: 'study', wsId: slot.wsId, ts: nowMs });
          lastSent.add(key);
          dirty = true;
        }
      }
    }

    const remainingOneShots = [];
    for (const o of Array.isArray(rec.oneShotUtcMs) ? rec.oneShotUtcMs : []) {
      if (o.triggerAtMs <= nowMs && o.triggerAtMs > nowMs - WINDOW_MS) {
        const key = `o:${o.wsId}:${o.triggerAtMs}`;
        if (!lastSent.has(key)) {
          await triggerPushForFingerprint(env, fp, { kind: 'study', wsId: o.wsId, ts: nowMs });
          lastSent.add(key);
          dirty = true;
        }
      } else if (o.triggerAtMs > nowMs) {
        remainingOneShots.push(o);
      } else {
        dirty = true;
      }
    }

    if (dirty) {
      rec.oneShotUtcMs = remainingOneShots;
      rec.lastSentKeys = Array.from(lastSent).slice(-40);
      await env.THREADS_RELAY.put(`pushsched:${fp}`, JSON.stringify(rec), {
        expirationTtl: PUSH_SUB_TTL_SECONDS,
      });
    }
  }
}

async function handleRequest(request, env) {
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

      const boardKind = flagMatch[1];
      const boardKey = `board:${boardKind}`;
      const existingRaw = await env.THREADS_RELAY.get(boardKey);
      const existing = existingRaw ? JSON.parse(existingRaw) : [];
      if (!Array.isArray(existing)) return json({ ok: true, flagged: false });

      // Optional cryptographic Trusted Voucher moderation (1-tap instant hide)
      let verifiedVoucherFp = '';
      if (body && body.voucher && typeof body.voucher === 'object') {
        const v = body.voucher;
        const ts = Number(v.ts);
        if (Number.isFinite(ts) && Math.abs(Date.now() - ts) <= 5 * 60 * 1000 && v.publicJwk && v.signature) {
          const derivedFp = await computePublicKeyFingerprint(v.publicJwk);
          if (derivedFp && (await isTrustedVoucherFingerprint(derivedFp))) {
            const payload = `threads-flag-v1:${boardKind}:${targetId}:${ts}`;
            if (await verifyEcdsaSignature(v.publicJwk, payload, v.signature)) {
              verifiedVoucherFp = derivedFp;
            }
          }
        }
      }

      let flagged = false;
      let hidden = false;
      let voucherMod = false;
      const next = existing.map((item) => {
        if (!item || item.id !== targetId) return item;
        const reporters = Array.isArray(item.flaggedBy) ? [...item.flaggedBy] : [];
        if (!reporters.includes(ipHash)) {
          reporters.push(ipHash);
        }
        flagged = true;
        const canVoucherHide = Boolean(verifiedVoucherFp && item.status !== 'delivered');
        const nextFlagCount = canVoucherHide
          ? Math.max(AUTO_HIDE_FLAG_THRESHOLD, reporters.length)
          : reporters.length;
        if (canVoucherHide) voucherMod = true;
        hidden = nextFlagCount >= AUTO_HIDE_FLAG_THRESHOLD;
        return {
          ...item,
          flaggedBy: reporters,
          flagCount: nextFlagCount,
          ...(canVoucherHide ? { hiddenByVoucher: verifiedVoucherFp } : {}),
        };
      });

      if (flagged) {
        await env.THREADS_RELAY.put(boardKey, JSON.stringify(next), {
          expirationTtl: TTL_SECONDS,
        });
      }
      return json({ ok: true, flagged, hidden, voucherMod });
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

        const STATUS_RANK = { open: 0, in_progress: 1, delivered: 2 };
        const existingRaw = await env.THREADS_RELAY.get(boardKey);
        const existing = existingRaw ? JSON.parse(existingRaw) : [];
        const list = Array.isArray(existing) ? existing : [];
        const prevItem = list.find((x) => x && x.id === item.id);
        let statusTransitionOnly = false;
        let nextStatus = 'open';
        if (prevItem) {
          if (prevItem.deleteTokenHash) {
            const providedToken = typeof body.deleteToken === 'string' ? body.deleteToken.trim() : '';
            const providedHash = providedToken ? await sha256Hex(providedToken) : '';
            if (!providedHash || providedHash !== prevItem.deleteTokenHash) {
              return json({ error: 'Unauthorized: invalid owner token for listing update' }, 403);
            }
          }
          const prevStatus = STATUS_RANK[prevItem.status] !== undefined ? prevItem.status : 'open';
          nextStatus = item.status || prevStatus;
          if (STATUS_RANK[nextStatus] === undefined || STATUS_RANK[nextStatus] < STATUS_RANK[prevStatus]) {
            return json({ error: 'Invalid status transition — listings cannot move backwards.' }, 403);
          }
          if (prevStatus !== 'open') {
            if (nextStatus === prevStatus) {
              return json({ error: 'This listing is no longer open and cannot be edited.' }, 403);
            }
            statusTransitionOnly = true;
          }
        } else if (boardMatch[1] !== 'intros') {
          // Anti-spam protections for NEW public Browse / Club listings:
          // 1) Silent SHA-256 Proof-of-Work verification
          if (!(await verifyListingPoW(item.id, body.pow, POW_DIFFICULTY_BITS))) {
            return json({ error: 'Verification check failed. Please refresh and try again.' }, 400);
          }
          // 2) Stricter daily new-listing cap per IP (3/day)
          if (!(await checkDailyRateLimit(env, ipHash, 'new_listing', RATE_LIMIT_NEW_LISTINGS_PER_DAY))) {
            return json({ error: 'Daily limit reached (max 3 new announcements per day). Please try again tomorrow.' }, 429);
          }
          // 3) Minimum real content check (reject blank/unfilled templates)
          const locObj = item.en || item.ar || {};
          const realContent = stripTemplateLabels(locObj.summary || locObj.need || '');
          if (realContent.length < MIN_LISTING_CONTENT_CHARS) {
            return json({ error: 'Please fill in more details before posting to Browse.' }, 400);
          }
          // 4) Duplicate content check within last 7 days
          const normKey = `${String(locObj.title || '').trim()}|${realContent}`.toLowerCase().replace(/\s+/g, ' ');
          const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
          const isDup = list.some((x) => {
            if (!x || !isPublicItemVisible(x, Date.now())) return false;
            if (x.postedAt && Number(x.postedAt) < sevenDaysAgo) return false;
            const xl = x.en || x.ar || {};
            const xKey = `${String(xl.title || '').trim()}|${stripTemplateLabels(xl.summary || xl.need || '')}`
              .toLowerCase()
              .replace(/\s+/g, ' ');
            return xKey === normKey;
          });
          if (isDup) {
            return json({ error: 'This announcement was already posted on Browse.' }, 409);
          }
        }
        const stampedItem = statusTransitionOnly
          ? {
              ...prevItem,
              status: nextStatus,
              ...(item.claimedBy ? { claimedBy: String(item.claimedBy).slice(0, 120) } : {}),
              ...(Array.isArray(item.milestones) ? { milestones: item.milestones.slice(-20) } : {}),
              ...(item.tipHash ? { tipHash: String(item.tipHash).slice(0, 128) } : {}),
              ...(nextStatus === 'delivered' ? { deliveredAt: prevItem.deliveredAt || Date.now() } : {}),
              deleteTokenHash: prevItem.deleteTokenHash,
              vouched: Boolean(prevItem.vouched),
              vouchedBy: prevItem.vouchedBy,
              postedAt: prevItem.postedAt || Date.now(),
              flagCount: prevItem.flagCount || 0,
              flaggedBy: prevItem.flaggedBy || [],
            }
          : {
              ...item,
              status: prevItem ? nextStatus : item.status || 'open',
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
        try {
          const chRaw = await env.THREADS_RELAY.get(channelId);
          const chRec = chRaw ? JSON.parse(chRaw) : null;
          if (chRec && chRec.ownerFp) {
            await triggerPushForFingerprint(env, chRec.ownerFp, { kind: 'message', channelId });
          }
        } catch {
          // Non-fatal: inquiry is already safely stored
        }
        return json({ ok: true, id: entry.id, count: next.length });
      }

      return json({ error: 'Method not allowed' }, 405);
    }

    // Zero-knowledge Web Push (VAPID) endpoints for locked-phone wake-ups
    if (url.pathname === '/push/vapid-key' && request.method === 'GET') {
      const configured = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_JWK);
      return json({
        ok: true,
        configured,
        publicKey: configured ? String(env.VAPID_PUBLIC_KEY) : '',
      });
    }

    if (url.pathname === '/push/subscribe' && request.method === 'POST') {
      const ipHash = await hashIpShort(request);
      if (!(await checkRateLimit(env, ipHash, 'pushsub', RATE_LIMIT_RELAY_PER_HOUR))) {
        return json({ error: 'Rate limit reached. Please try again later.' }, 429);
      }
      let body;
      try {
        body = JSON.parse(await request.text());
      } catch {
        return json({ error: 'Invalid JSON' }, 400);
      }
      const fp = body && typeof body.fingerprint === 'string' ? body.fingerprint.trim().toLowerCase() : '';
      const endpoint =
        body && body.subscription && typeof body.subscription.endpoint === 'string'
          ? body.subscription.endpoint.trim()
          : '';
      const hintTokenHash =
        body && typeof body.hintTokenHash === 'string' ? body.hintTokenHash.trim().toLowerCase() : '';
      if (
        !/^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/.test(fp) ||
        !endpoint.startsWith('https://') ||
        endpoint.length > 2048 ||
        !/^[a-f0-9]{64}$/.test(hintTokenHash)
      ) {
        return json({ error: 'Valid fingerprint, hintTokenHash, and HTTPS push endpoint required' }, 400);
      }
      const authed = await verifyOwnerAuth(fp, body.publicJwk, body.ts, body.signature, 'threads-push-sub-v1');
      if (!authed) {
        return json({ error: 'Unauthorized: valid device signature required' }, 403);
      }
      await env.THREADS_RELAY.put(`pushsub:${fp}`, JSON.stringify({ endpoint, hintTokenHash }), {
        expirationTtl: PUSH_SUB_TTL_SECONDS,
      });
      return json({ ok: true });
    }

    if (url.pathname === '/push/unsubscribe' && request.method === 'POST') {
      let body;
      try {
        body = JSON.parse(await request.text());
      } catch {
        return json({ error: 'Invalid JSON' }, 400);
      }
      const fp = body && typeof body.fingerprint === 'string' ? body.fingerprint.trim().toLowerCase() : '';
      if (!/^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/.test(fp)) {
        return json({ error: 'Valid fingerprint required' }, 400);
      }
      const authed = await verifyOwnerAuth(fp, body.publicJwk, body.ts, body.signature, 'threads-push-unsub-v1');
      if (!authed) {
        return json({ error: 'Unauthorized: valid device signature required' }, 403);
      }
      await env.THREADS_RELAY.delete(`pushsub:${fp}`);
      await env.THREADS_RELAY.delete(`pushhint:${fp}`);
      await env.THREADS_RELAY.delete(`pushsched:${fp}`);
      return json({ ok: true });
    }

    if (url.pathname === '/push/schedule' && request.method === 'POST') {
      const ipHash = await hashIpShort(request);
      if (!(await checkRateLimit(env, ipHash, 'pushsched', RATE_LIMIT_RELAY_PER_HOUR))) {
        return json({ error: 'Rate limit reached. Please try again later.' }, 429);
      }
      let body;
      try {
        body = JSON.parse(await request.text());
      } catch {
        return json({ error: 'Invalid JSON' }, 400);
      }
      const fp = body && typeof body.fingerprint === 'string' ? body.fingerprint.trim().toLowerCase() : '';
      if (!/^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/.test(fp)) {
        return json({ error: 'Valid fingerprint required' }, 400);
      }
      const authed = await verifyOwnerAuth(fp, body.publicJwk, body.ts, body.signature, 'threads-push-sched-v1');
      if (!authed) {
        return json({ error: 'Unauthorized: valid device signature required' }, 403);
      }
      const sched = sanitizeZkPushSchedule(body.schedule);
      if (!sched) {
        return json({ error: 'Valid numeric schedule payload required' }, 400);
      }
      const indexRaw = await env.THREADS_RELAY.get('pushsched_index');
      let indexList = [];
      if (indexRaw) {
        try {
          const parsed = JSON.parse(indexRaw);
          if (Array.isArray(parsed)) indexList = parsed.filter((x) => typeof x === 'string');
        } catch {
          indexList = [];
        }
      }
      if (sched.weeklySlots.length === 0 && sched.oneShotUtcMs.length === 0) {
        await env.THREADS_RELAY.delete(`pushsched:${fp}`);
        const nextIdx = indexList.filter((x) => x !== fp);
        if (nextIdx.length !== indexList.length) {
          await env.THREADS_RELAY.put('pushsched_index', JSON.stringify(nextIdx));
        }
        return json({ ok: true, cleared: true });
      }
      await env.THREADS_RELAY.put(
        `pushsched:${fp}`,
        JSON.stringify({ ...sched, lastSentKeys: [] }),
        { expirationTtl: PUSH_SUB_TTL_SECONDS }
      );
      if (!indexList.includes(fp)) {
        indexList.push(fp);
        await env.THREADS_RELAY.put('pushsched_index', JSON.stringify(indexList.slice(-500)));
      }
      return json({
        ok: true,
        weeklyCount: sched.weeklySlots.length,
        oneShotCount: sched.oneShotUtcMs.length,
      });
    }

    const pushHintMatch = url.pathname.match(/^\/push\/hint\/([a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4})$/i);
    if (pushHintMatch && request.method === 'GET') {
      const fp = pushHintMatch[1].toLowerCase();
      const token = (request.headers.get('X-Push-Token') || '').trim();
      if (!token) return json({ error: 'Unauthorized' }, 403);
      const subRaw = await env.THREADS_RELAY.get(`pushsub:${fp}`);
      let sub = null;
      if (subRaw) {
        try {
          sub = JSON.parse(subRaw);
        } catch {
          sub = null;
        }
      }
      if (!sub || !sub.hintTokenHash || (await sha256Hex(token)) !== sub.hintTokenHash) {
        return json({ error: 'Unauthorized' }, 403);
      }
      const raw = await env.THREADS_RELAY.get(`pushhint:${fp}`);
      let hint = null;
      if (raw) {
        try {
          hint = JSON.parse(raw);
        } catch {
          hint = null;
        }
      }
      return json({ ok: true, hint });
    }

    if (url.pathname === '/push/notify' && request.method === 'POST') {
      const ipHash = await hashIpShort(request);
      if (!(await checkRateLimit(env, ipHash, 'pushnotify', RATE_LIMIT_RELAY_PER_HOUR))) {
        return json({ error: 'Rate limit reached. Please try again later.' }, 429);
      }
      let body;
      try {
        body = JSON.parse(await request.text());
      } catch {
        return json({ error: 'Invalid JSON' }, 400);
      }
      const toFp = body && typeof body.toFp === 'string' ? body.toFp.trim().toLowerCase() : '';
      const kind = body && body.kind === 'call' ? 'call' : 'message';
      const channelId = body && typeof body.channelId === 'string' ? body.channelId.trim().toLowerCase() : '';
      const writeToken = (body && typeof body.writeToken === 'string' ? body.writeToken : request.headers.get('X-Write-Token') || '').trim();
      if (!/^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/.test(toFp)) {
        return json({ error: 'Valid recipient fingerprint required' }, 400);
      }
      if (!(await verifyChannelWriteToken(env, channelId, writeToken))) {
        return json({ error: 'Unauthorized: valid contact channel token required' }, 403);
      }
      const res = await triggerPushForFingerprint(env, toFp, { kind, channelId });
      return json({ ok: true, ...res });
    }

    // Zero-knowledge 1-on-1 WebRTC audio call signaling endpoints
    if (url.pathname === '/call-inbox' && request.method === 'POST') {
      let body;
      try {
        body = JSON.parse(await request.text());
      } catch {
        return json({ error: 'Invalid JSON' }, 400);
      }
      const fp = body && typeof body.fingerprint === 'string' ? body.fingerprint.trim().toLowerCase() : '';
      if (!/^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/.test(fp)) {
        return json({ error: 'Valid fingerprint required' }, 400);
      }
      const authed = await verifyOwnerAuth(fp, body.publicJwk, body.ts, body.signature, 'threads-call-inbox-v1');
      if (!authed) {
        return json({ error: 'Unauthorized: valid device signature required' }, 403);
      }
      const raw = await env.THREADS_RELAY.get(`callring:${fp}`);
      let ring = null;
      if (raw) {
        try {
          ring = JSON.parse(raw);
        } catch {
          ring = null;
        }
      }
      return json({ ok: true, ring });
    }

    const callNudgeMatch = url.pathname.match(/^\/call\/([a-f0-9]{32,64})\/nudge$/i);
    if (callNudgeMatch && request.method === 'POST') {
      const ipHash = await hashIpShort(request);
      if (!(await checkRateLimit(env, ipHash, 'call', RATE_LIMIT_CALLS_PER_HOUR))) {
        return json({ error: 'Too many call attempts. Please slow down.' }, 429);
      }
      const chId = callNudgeMatch[1].toLowerCase();
      let body = null;
      try {
        const text = await request.text();
        if (text) body = JSON.parse(text);
      } catch {
        body = null;
      }
      const writeToken = ((body && typeof body.writeToken === 'string' ? body.writeToken : '') || request.headers.get('X-Write-Token') || '').trim();
      if (!(await verifyChannelWriteToken(env, chId, writeToken))) {
        return json({ error: 'Unauthorized' }, 403);
      }
      const raw = await env.THREADS_RELAY.get(`call:${chId}`);
      if (raw) {
        try {
          const sig = JSON.parse(raw);
          if (sig && sig.state === 'ringing' && sig.calleeFp) {
            await triggerPushForFingerprint(env, sig.calleeFp, { kind: 'call', channelId: chId });
          }
        } catch {
          // ignore
        }
      }
      return json({ ok: true });
    }

    const callMatch = url.pathname.match(/^\/call\/([a-f0-9]{32,64})$/i);
    if (callMatch) {
      const chId = callMatch[1].toLowerCase();
      const callKey = `call:${chId}`;
      if (request.method === 'GET') {
        const writeToken = (request.headers.get('X-Write-Token') || '').trim();
        if (!(await verifyChannelWriteToken(env, chId, writeToken))) {
          return json({ error: 'Unauthorized' }, 403);
        }
        const raw = await env.THREADS_RELAY.get(callKey);
        let signal = null;
        if (raw) {
          try {
            signal = JSON.parse(raw);
          } catch {
            signal = null;
          }
        }
        return json({ ok: true, signal });
      }
      if (request.method === 'POST') {
        const ipHash = await hashIpShort(request);
        if (!(await checkRateLimit(env, ipHash, 'call', RATE_LIMIT_CALLS_PER_HOUR))) {
          return json({ error: 'Too many call attempts. Please slow down.' }, 429);
        }
        const text = await request.text();
        if (text.length > MAX_CALL_BODY_BYTES) {
          return json({ error: 'Call signal too large' }, 413);
        }
        let body;
        try {
          body = JSON.parse(text);
        } catch {
          return json({ error: 'Invalid JSON' }, 400);
        }
        const writeToken = ((body && typeof body.writeToken === 'string' ? body.writeToken : '') || request.headers.get('X-Write-Token') || '').trim();
        if (!(await verifyChannelWriteToken(env, chId, writeToken))) {
          return json({ error: 'Unauthorized' }, 403);
        }
        const callId = body && typeof body.callId === 'string' ? body.callId.trim() : '';
        const stateVal = body && typeof body.state === 'string' ? body.state.trim() : '';
        if (!callId || !['ringing', 'answered', 'ended', 'declined'].includes(stateVal)) {
          return json({ error: 'Valid callId and state required' }, 400);
        }
        const existingRaw = await env.THREADS_RELAY.get(callKey);
        let existing = null;
        if (existingRaw) {
          try {
            existing = JSON.parse(existingRaw);
          } catch {
            existing = null;
          }
        }
        const now = Date.now();
        if (stateVal === 'ringing') {
          const calleeFp = typeof body.calleeFp === 'string' ? body.calleeFp.trim().toLowerCase() : '';
          const callerFp = typeof body.callerFp === 'string' ? body.callerFp.trim().toLowerCase() : '';
          if (!body.offerEnvelope || !body.offerEnvelope.encrypted || !/^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/.test(calleeFp)) {
            return json({ error: 'Encrypted offerEnvelope and valid calleeFp required' }, 400);
          }
          const rec = {
            callId,
            state: 'ringing',
            offerEnvelope: {
              encrypted: true,
              iv: String(body.offerEnvelope.iv),
              data: String(body.offerEnvelope.data),
            },
            calleeFp,
            callerFp,
            updatedAt: now,
          };
          await env.THREADS_RELAY.put(callKey, JSON.stringify(rec), { expirationTtl: CALL_TTL_SECONDS });
          await env.THREADS_RELAY.put(
            `callring:${calleeFp}`,
            JSON.stringify({ channelId: chId, callId, callerFp, ts: now }),
            { expirationTtl: CALL_RING_TTL_SECONDS }
          );
          await triggerPushForFingerprint(env, calleeFp, { kind: 'call', channelId: chId });
          return json({ ok: true, state: 'ringing' });
        }
        if (stateVal === 'answered') {
          if (!existing || existing.callId !== callId) {
            return json({ error: 'Call no longer active' }, 404);
          }
          if (!body.answerEnvelope || !body.answerEnvelope.encrypted) {
            return json({ error: 'Encrypted answerEnvelope required' }, 400);
          }
          const rec = {
            ...existing,
            state: 'answered',
            answerEnvelope: {
              encrypted: true,
              iv: String(body.answerEnvelope.iv),
              data: String(body.answerEnvelope.data),
            },
            updatedAt: now,
          };
          await env.THREADS_RELAY.put(callKey, JSON.stringify(rec), { expirationTtl: CALL_TTL_SECONDS });
          if (existing.calleeFp) {
            await env.THREADS_RELAY.delete(`callring:${existing.calleeFp}`);
          }
          return json({ ok: true, state: 'answered' });
        }
        // ended | declined
        const rec = {
          ...(existing && existing.callId === callId ? existing : { callId }),
          state: stateVal,
          updatedAt: now,
        };
        await env.THREADS_RELAY.put(callKey, JSON.stringify(rec), { expirationTtl: 60 });
        if (existing && existing.calleeFp) {
          await env.THREADS_RELAY.delete(`callring:${existing.calleeFp}`);
        }
        return json({ ok: true, state: stateVal });
      }
      return json({ error: 'Method not allowed' }, 405);
    }

    const transferMatch = url.pathname.match(/^\/transfer\/([a-f0-9]{32})$/i);
    if (transferMatch) {
      const transferId = transferMatch[1].toLowerCase();
      const xferKey = `xfer:${transferId}`;

      if (request.method === 'POST') {
        const ipHash = await hashIpShort(request);
        if (!(await checkRateLimit(env, ipHash, 'transfer', RATE_LIMIT_TRANSFERS_PER_HOUR))) {
          return json({ error: 'Too many transfers. Please try again later.' }, 429);
        }
        const text = await request.text();
        if (text.length > MAX_BODY_BYTES) {
          return json({ error: 'Transfer payload too large' }, 413);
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
        const record = {
          createdAt: Date.now(),
          envelope: {
            encrypted: true,
            iv: String(body.envelope.iv),
            data: String(body.envelope.data),
          },
        };
        await env.THREADS_RELAY.put(xferKey, JSON.stringify(record), {
          expirationTtl: TRANSFER_TTL_SECONDS,
        });
        return json({ ok: true, expiresIn: TRANSFER_TTL_SECONDS });
      }

      if (request.method === 'GET') {
        const raw = await env.THREADS_RELAY.get(xferKey);
        if (!raw) {
          return json({ exists: false, error: 'Transfer expired or already used.' }, 404);
        }
        await env.THREADS_RELAY.delete(xferKey);
        let record;
        try {
          record = JSON.parse(raw);
        } catch {
          return json({ exists: false, error: 'Corrupt transfer record.' }, 404);
        }
        return json({ exists: true, envelope: record.envelope });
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
      const { ownerFp: _omitFp, ...publicRecord } = record;
      return json({ exists: true, ...publicRecord });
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
      const rawBodyFp = typeof body.ownerFp === 'string' ? body.ownerFp.trim().toLowerCase() : '';
      const validBodyFp = /^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/.test(rawBodyFp) ? rawBodyFp : '';
      const ownerFp = (existing && existing.ownerFp) || validBodyFp;
      const record = {
        version: nextVersion,
        nodeCount: incomingCount,
        updatedAt: Date.now(),
        ...(writeTokenHash ? { writeTokenHash } : {}),
        ...(ownerFp ? { ownerFp } : {}),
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
}
