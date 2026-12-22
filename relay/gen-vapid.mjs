#!/usr/bin/env node
/**
 * Generate one-time VAPID ECDSA P-256 keys for Cloudflare Worker Web Push.
 * Usage:
 *   node relay/gen-vapid.mjs
 * Never commit the generated private JWK to git — store it via wrangler secret put.
 */
function bytesToBase64Url(bytes) {
  return Buffer.from(bytes)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

const pair = await crypto.subtle.generateKey(
  { name: 'ECDSA', namedCurve: 'P-256' },
  true,
  ['sign', 'verify']
);
const rawPub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
const pubB64Url = bytesToBase64Url(rawPub);
const privJwk = JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey));

console.log('# Run these commands inside relay/ to enable Web Push wake-ups:\n');
console.log(`printf '%s' '${pubB64Url}' | npx wrangler secret put VAPID_PUBLIC_KEY`);
console.log(`printf '%s' '${privJwk}' | npx wrangler secret put VAPID_PRIVATE_JWK`);
console.log('\nnpx wrangler deploy');
