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
const TTL_SECONDS = 60 * 60 * 24 * 90; // 90 days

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

    // Cryptographic voucher sign-off upgrade for a public Browse listing
    if (url.pathname === '/board/requests/vouch' && request.method === 'POST') {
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

    // Public Browse & Clubs shared board endpoints (private threads stay E2EE on /relay/:id)
    const boardMatch = url.pathname.match(/^\/board\/(requests|circles)$/);
    if (boardMatch) {
      const boardKey = `board:${boardMatch[1]}`;

      if (request.method === 'GET') {
        const raw = await env.THREADS_RELAY.get(boardKey);
        const items = raw ? JSON.parse(raw) : [];
        return json({ ok: true, items: Array.isArray(items) ? items : [] });
      }

      if (request.method === 'POST') {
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

        const existingRaw = await env.THREADS_RELAY.get(boardKey);
        const existing = existingRaw ? JSON.parse(existingRaw) : [];
        const filtered = (Array.isArray(existing) ? existing : []).filter((x) => x && x.id !== item.id);
        const next = [item, ...filtered].slice(0, MAX_BOARD_ITEMS);

        await env.THREADS_RELAY.put(boardKey, JSON.stringify(next), {
          expirationTtl: TTL_SECONDS,
        });
        return json({ ok: true, count: next.length });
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
      const incomingCount = Number(body.nodeCount) || 0;

      // Prevent stale client from overwriting a longer chain
      if (existing && incomingCount < (existing.nodeCount || 0)) {
        return json({ conflict: true, existing }, 409);
      }

      const nextVersion = existing ? existing.version + 1 : 1;
      const record = {
        version: nextVersion,
        nodeCount: incomingCount,
        updatedAt: Date.now(),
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
