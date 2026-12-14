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

  window.ThreadsCrypto = {
    isSupported,
    bytesToBase64,
    base64ToBytes,
    encryptJSON,
    decryptJSON,
    encryptBlob,
    decryptBlob,
    createVaultConfig,
    unlockVault,
  };
})();
