#!/usr/bin/env node
/**
 * Zero-dependency local Zero-Knowledge Relay for testing live 2-browser sync.
 * Usage: node relay/dev-relay.mjs
 * Runs on http://localhost:8787 (same API as relay/worker.js).
 */

import http from 'node:http';

const PORT = Number(process.env.PORT || 8787);
const store = new Map();

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...CORS });
  res.end(JSON.stringify(obj));
}

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS);
    res.end();
    return;
  }

  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (url.pathname === '/health') {
    return sendJson(res, 200, { ok: true, service: 'threads-zk-dev-relay' });
  }

  const match = url.pathname.match(/^\/relay\/([a-f0-9]{32,64})$/);
  if (!match) return sendJson(res, 400, { error: 'Invalid channel' });
  const channelId = match[1];

  if (req.method === 'GET') {
    const record = store.get(channelId);
    if (!record) return sendJson(res, 404, { exists: false });
    const since = Number(url.searchParams.get('since') || '0');
    if (since && record.version <= since) {
      return sendJson(res, 200, { unchanged: true, version: record.version });
    }
    return sendJson(res, 200, { exists: true, ...record });
  }

  if (req.method === 'POST') {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON' });
      }
      if (!body || !body.envelope || !body.envelope.encrypted || !body.envelope.iv || !body.envelope.data) {
        return sendJson(res, 400, { error: 'Only encrypted envelopes are accepted' });
      }

      const existing = store.get(channelId) || null;
      const incomingCount = Number(body.nodeCount) || 0;
      if (existing && incomingCount < (existing.nodeCount || 0)) {
        return sendJson(res, 409, { conflict: true, existing });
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
      store.set(channelId, record);
      return sendJson(res, 200, { ok: true, version: nextVersion, nodeCount: incomingCount });
    });
    return;
  }

  return sendJson(res, 405, { error: 'Method not allowed' });
});

server.listen(PORT, () => {
  console.log(`Threads Zero-Knowledge Dev Relay listening on http://localhost:${PORT}`);
});
