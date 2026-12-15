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
