(() => {
  'use strict';

  const ITERATIONS = 200000;
  const VERIFIER_TEXT = 'threads-local-vault-v1';

  function bytesToBase64(bytes) {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function base64ToBytes(b64) {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  function randomBytes(length) {
    const buf = new Uint8Array(length);
    crypto.getRandomValues(buf);
    return buf;
  }

  function isSupported() {
    return typeof crypto !== 'undefined' && Boolean(crypto.subtle);
  }

  async function deriveKey(passphrase, saltBytes) {
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      enc.encode(passphrase),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: saltBytes,
        iterations: ITERATIONS,
        hash: 'SHA-256',
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function encryptBytes(key, plainBytes) {
    const iv = randomBytes(12);
    const cipherBuf = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      plainBytes
    );
    return {
      encrypted: true,
      iv: bytesToBase64(iv),
      data: new Uint8Array(cipherBuf),
    };
  }

  async function decryptBytes(key, payload) {
    const iv = base64ToBytes(payload.iv);
    const cipherBytes =
      payload.data instanceof Uint8Array
        ? payload.data
        : new Uint8Array(payload.data);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      cipherBytes
    );
    return new Uint8Array(plainBuf);
  }

  async function encryptJSON(key, obj) {
    const enc = new TextEncoder();
    const bytes = enc.encode(JSON.stringify(obj));
    const res = await encryptBytes(key, bytes);
    return {
      encrypted: true,
      iv: res.iv,
      data: bytesToBase64(res.data),
    };
  }

  async function decryptJSON(key, payload) {
    const plainBytes = await decryptBytes(key, {
      iv: payload.iv,
      data: base64ToBytes(payload.data),
    });
    const dec = new TextDecoder();
    return JSON.parse(dec.decode(plainBytes));
  }

  async function encryptBlob(key, blob) {
    const buf = await blob.arrayBuffer();
    const res = await encryptBytes(key, new Uint8Array(buf));
    return {
      encrypted: true,
      iv: res.iv,
      data: res.data.buffer,
    };
  }

  async function decryptBlob(key, payload, mimeType) {
    const plainBytes = await decryptBytes(key, payload);
    return new Blob([plainBytes], { type: mimeType || 'application/octet-stream' });
  }

  async function createVaultConfig(passphrase) {
    const salt = randomBytes(16);
    const key = await deriveKey(passphrase, salt);
    const verifier = await encryptJSON(key, { check: VERIFIER_TEXT });
    return {
      key,
      config: {
        enabled: true,
        salt: bytesToBase64(salt),
        verifier,
      },
    };
  }

  async function unlockVault(passphrase, config) {
    const salt = base64ToBytes(config.salt);
    const key = await deriveKey(passphrase, salt);
    try {
      const result = await decryptJSON(key, config.verifier);
      if (!result || result.check !== VERIFIER_TEXT) {
        return null;
      }
      return key;
    } catch {
      return null;
    }
  }

  function hexToBytes(hex) {
    const clean = hex.replace(/[^0-9a-f]/gi, '');
    const out = new Uint8Array(clean.length / 2);
    for (let i = 0; i < out.length; i++) {
      out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    }
    return out;
  }

  function bytesToHex(bytes) {
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  async function sha256Hex(input) {
    const bytes =
      input instanceof Uint8Array
        ? input
        : typeof input === 'string'
          ? new TextEncoder().encode(input)
          : new Uint8Array(input);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return bytesToHex(new Uint8Array(digest));
  }

  async function sha256BlobHex(blob) {
    const buf = await blob.arrayBuffer();
    return sha256Hex(new Uint8Array(buf));
  }

  async function computePublicKeyFingerprint(publicJwk) {
    const canonical = JSON.stringify({
      crv: publicJwk.crv,
      kty: publicJwk.kty,
      x: publicJwk.x,
      y: publicJwk.y,
    });
    const hash = await sha256Hex(canonical);
    return `${hash.slice(0, 4)}-${hash.slice(4, 8)}-${hash.slice(8, 12)}`;
  }

  async function generateSigningIdentity(displayName, role = '') {
    const pair = await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify']
    );
    const publicJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
    const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
    const fingerprint = await computePublicKeyFingerprint(publicJwk);
    return {
      displayName: String(displayName || 'Me').trim() || 'Me',
      role: String(role || '').trim(),
      fingerprint,
      publicJwk,
      privateJwk,
      createdAt: Date.now(),
    };
  }

  async function signHash(privateJwk, hashHex) {
    const key = await crypto.subtle.importKey(
      'jwk',
      privateJwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign']
    );
    const sigBuf = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      new TextEncoder().encode(hashHex)
    );
    return bytesToBase64(new Uint8Array(sigBuf));
  }

  async function verifyHashSignature(publicJwk, hashHex, signatureB64) {
    try {
      const key = await crypto.subtle.importKey(
        'jwk',
        publicJwk,
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify']
      );
      return await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        key,
        base64ToBytes(signatureB64),
        new TextEncoder().encode(hashHex)
      );
    } catch {
      return false;
    }
  }

  function generateSyncKeyB64Url() {
    const raw = randomBytes(32);
    return bytesToBase64(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  async function importRawAesKey(b64Url) {
    const pad = b64Url.length % 4 === 0 ? '' : '='.repeat(4 - (b64Url.length % 4));
    const b64 = b64Url.replace(/-/g, '+').replace(/_/g, '/') + pad;
    const raw = base64ToBytes(b64);
    return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
  }

  async function encryptJSONWithRawKey(syncKeyB64Url, obj) {
    const key = await importRawAesKey(syncKeyB64Url);
    return encryptJSON(key, obj);
  }

  async function decryptJSONWithRawKey(syncKeyB64Url, payload) {
    const key = await importRawAesKey(syncKeyB64Url);
    return decryptJSON(key, payload);
  }

  async function encryptJSONWithPassphrase(passphrase, obj) {
    const salt = randomBytes(16);
    const key = await deriveKey(String(passphrase || ''), salt);
    const enc = await encryptJSON(key, obj);
    return {
      encrypted: true,
      format: 'threads-backup-encrypted-v1',
      kdf: 'PBKDF2-SHA256',
      iterations: ITERATIONS,
      salt: bytesToBase64(salt),
      iv: enc.iv,
      data: enc.data,
    };
  }

  async function decryptJSONWithPassphrase(passphrase, payload) {
    if (!payload || !payload.encrypted || !payload.salt || !payload.iv || !payload.data) {
      throw new Error('Invalid encrypted backup payload.');
    }
    const key = await deriveKey(String(passphrase || ''), base64ToBytes(payload.salt));
    return decryptJSON(key, { iv: payload.iv, data: payload.data });
  }

  async function generateEncryptionKeyPair() {
    const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
    const encPublicJwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
    const encPrivateJwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
    return { encPublicJwk, encPrivateJwk };
  }

  async function encryptForPublicKey(recipientPublicJwk, obj) {
    const eph = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
    const recipientPub = await crypto.subtle.importKey(
      'jwk',
      recipientPublicJwk,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      []
    );
    const aesKey = await crypto.subtle.deriveKey(
      { name: 'ECDH', public: recipientPub },
      eph.privateKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt']
    );
    const enc = await encryptJSON(aesKey, obj);
    const epk = await crypto.subtle.exportKey('jwk', eph.publicKey);
    return { encrypted: true, epk, iv: enc.iv, data: enc.data };
  }

  async function decryptWithPrivateKey(privateJwk, envelope) {
    const priv = await crypto.subtle.importKey(
      'jwk',
      privateJwk,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      ['deriveKey']
    );
    const ephPub = await crypto.subtle.importKey(
      'jwk',
      envelope.epk,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      []
    );
    const aesKey = await crypto.subtle.deriveKey(
      { name: 'ECDH', public: ephPub },
      priv,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );
    return decryptJSON(aesKey, { iv: envelope.iv, data: envelope.data });
  }

  async function solveListingPoW(itemId, difficultyBits = 14) {
    const ts = Date.now();
    const prefix = `threads-pow-v1:${itemId}:${ts}:`;
    const fullHexZeros = Math.floor(difficultyBits / 4);
    const remBits = difficultyBits % 4;
    const maxNibble = remBits ? 1 << (4 - remBits) : 16;
    const zeroPrefix = '0'.repeat(fullHexZeros);
    for (let nonce = 0; nonce < 2000000; nonce += 1) {
      const hash = await sha256Hex(`${prefix}${nonce}`);
      if (hash.startsWith(zeroPrefix) && (!remBits || parseInt(hash[fullHexZeros], 16) < maxNibble)) {
        return { ts, nonce };
      }
      if ((nonce & 511) === 511) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    return { ts, nonce: 0 };
  }

  async function signOwnerAction(ident, purpose) {
    const fp = String(ident && ident.fingerprint ? ident.fingerprint : '').toLowerCase();
    const ts = Date.now();
    const payload = `${purpose}:${fp}:${ts}`;
    const signature = await signHash(ident.privateJwk, payload);
    return { fingerprint: fp, publicJwk: ident.publicJwk, ts, signature };
  }

  window.ThreadsCrypto = {
    isSupported,
    bytesToBase64,
    base64ToBytes,
    bytesToHex,
    hexToBytes,
    sha256Hex,
    sha256BlobHex,
    computePublicKeyFingerprint,
    generateSigningIdentity,
    signHash,
    signOwnerAction,
    verifyHashSignature,
    generateSyncKeyB64Url,
    encryptJSONWithRawKey,
    decryptJSONWithRawKey,
    encryptJSONWithPassphrase,
    decryptJSONWithPassphrase,
    generateEncryptionKeyPair,
    encryptForPublicKey,
    decryptWithPrivateKey,
    encryptJSON,
    decryptJSON,
    encryptBlob,
    decryptBlob,
    createVaultConfig,
    unlockVault,
    solveListingPoW,
  };
})();
