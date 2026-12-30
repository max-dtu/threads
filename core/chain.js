(() => {
  'use strict';

  const OTS_CALENDARS = [
    'https://a.pool.opentimestamps.org/digest',
    'https://b.pool.opentimestamps.org/digest',
    'https://alice.btc.calendar.opentimestamps.org/digest',
  ];

  async function computeGenesisHash(thread) {
    const canonical = JSON.stringify({
      type: 'threads-genesis-v1',
      id: thread.id,
      title: thread.title,
      createdAt: thread.createdAt,
    });
    return window.ThreadsCrypto.sha256Hex(canonical);
  }

  async function computeNodeHash({ index, prevHash, createdAt, authorFingerprint, kind, text, attachments, ledger, revises }) {
    const normalizedAtts = (attachments || []).map((a) => ({
      id: a.id,
      name: a.name || '',
      mime: a.mime || '',
      size: Number(a.size) || 0,
      kind: a.kind || 'file',
      sha256: a.sha256 || '',
    }));

    const payload = {
      type: 'threads-node-v1',
      index,
      prevHash,
      createdAt,
      authorFingerprint,
      kind: kind || 'message',
      text: text || '',
      attachments: normalizedAtts,
    };

    if (ledger) {
      payload.ledger = {
        direction: ledger.direction === 'out' ? 'out' : 'in',
        amount: Number(ledger.amount) || 0,
        currency: String(ledger.currency || 'USD').toUpperCase(),
        ref: String(ledger.ref || '').trim(),
      };
    }

    if (revises) {
      payload.revises = String(revises);
    }

    return window.ThreadsCrypto.sha256Hex(JSON.stringify(payload));
  }

  async function createSignedNode({ thread, identity, text, attachments = [], kind = 'message', ledger = null, revises = null, id, createdAt: explicitCreatedAt = null }) {
    if (!thread.verifiable || !thread.genesisHash) {
      throw new Error('Thread is not a verifiable chain.');
    }
    if (!identity || !identity.privateJwk) {
      throw new Error('Signing identity is required.');
    }

    const index = thread.messages.length + 1;
    const prevHash =
      thread.messages.length === 0
        ? thread.genesisHash
        : thread.messages[thread.messages.length - 1].nodeHash;

    const normalizedLedger = ledger
      ? {
          direction: ledger.direction === 'out' ? 'out' : 'in',
          amount: Number(ledger.amount) || 0,
          currency: String(ledger.currency || 'USD').trim().toUpperCase() || 'USD',
          ref: String(ledger.ref || '').trim(),
        }
      : null;

    const createdAt = Number.isFinite(Number(explicitCreatedAt)) && Number(explicitCreatedAt) > 0
      ? Number(explicitCreatedAt)
      : Date.now();
    const nodeHash = await computeNodeHash({
      index,
      prevHash,
      createdAt,
      authorFingerprint: identity.fingerprint,
      kind,
      text: text || '',
      attachments,
      ledger: normalizedLedger,
      revises: revises || null,
    });

    const signature = await window.ThreadsCrypto.signHash(identity.privateJwk, nodeHash);

    return {
      id,
      index,
      kind,
      text: text || '',
      createdAt,
      ...(revises ? { revises: String(revises) } : {}),
      ...(normalizedLedger ? { ledger: normalizedLedger } : {}),
      ...(attachments.length > 0 ? { attachments } : {}),
      prevHash,
      nodeHash,
      author: {
        name: identity.displayName,
        ...(identity.role ? { role: identity.role } : {}),
        fingerprint: identity.fingerprint,
        publicJwk: identity.publicJwk,
      },
      signature,
    };
  }

  function computeLedgerSummary(thread) {
    const byCurrency = new Map();
    for (const msg of (thread && thread.messages) || []) {
      if (msg.kind !== 'ledger' || !msg.ledger) continue;
      const cur = String(msg.ledger.currency || 'USD').toUpperCase();
      const amt = Number(msg.ledger.amount) || 0;
      if (!byCurrency.has(cur)) {
        byCurrency.set(cur, { currency: cur, totalIn: 0, totalOut: 0, balance: 0, count: 0 });
      }
      const entry = byCurrency.get(cur);
      if (msg.ledger.direction === 'out') {
        entry.totalOut += amt;
        entry.balance -= amt;
      } else {
        entry.totalIn += amt;
        entry.balance += amt;
      }
      entry.count += 1;
    }
    return Array.from(byCurrency.values());
  }

  function generateRefCode() {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const num = 1000 + (buf[0] % 9000);
    return `REF-${num}`;
  }

  function generateChallengeCode() {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const num = 1000 + (buf[0] % 9000);
    return `CHECK-${num}`;
  }

  async function verifyThreadChain(thread) {
    if (!thread || !thread.verifiable) {
      return { valid: false, checkedNodes: 0, brokenIndex: 0, reason: 'Not a verifiable thread.', participants: [], tipHash: '' };
    }

    const expectedGenesis = await computeGenesisHash(thread);
    if (thread.genesisHash !== expectedGenesis) {
      return {
        valid: false,
        checkedNodes: 0,
        brokenIndex: 0,
        reason: 'Genesis hash mismatch (thread title or metadata was altered).',
        participants: [],
        tipHash: expectedGenesis,
      };
    }

    const participantMap = new Map();
    let expectedPrevHash = thread.genesisHash;

    for (let i = 0; i < thread.messages.length; i++) {
      const msg = thread.messages[i];
      const expectedIndex = i + 1;

      if (msg.index !== expectedIndex) {
        return {
          valid: false,
          checkedNodes: i,
          brokenIndex: expectedIndex,
          reason: `Node #${expectedIndex} sequence index mismatch.`,
          participants: Array.from(participantMap.values()),
          tipHash: expectedPrevHash,
        };
      }

      if (msg.prevHash !== expectedPrevHash) {
        return {
          valid: false,
          checkedNodes: i,
          brokenIndex: expectedIndex,
          reason: `Node #${expectedIndex} previous hash link is broken.`,
          participants: Array.from(participantMap.values()),
          tipHash: expectedPrevHash,
        };
      }

      if (!msg.author || !msg.author.publicJwk || !msg.signature) {
        return {
          valid: false,
          checkedNodes: i,
          brokenIndex: expectedIndex,
          reason: `Node #${expectedIndex} is missing author key or signature.`,
          participants: Array.from(participantMap.values()),
          tipHash: expectedPrevHash,
        };
      }

      const recomputedFp = await window.ThreadsCrypto.computePublicKeyFingerprint(msg.author.publicJwk);
      if (recomputedFp !== msg.author.fingerprint) {
        return {
          valid: false,
          checkedNodes: i,
          brokenIndex: expectedIndex,
          reason: `Node #${expectedIndex} author fingerprint does not match public key.`,
          participants: Array.from(participantMap.values()),
          tipHash: expectedPrevHash,
        };
      }

      const expectedNodeHash = await computeNodeHash({
        index: msg.index,
        prevHash: msg.prevHash,
        createdAt: msg.createdAt,
        authorFingerprint: msg.author.fingerprint,
        kind: msg.kind || 'message',
        text: msg.text || '',
        attachments: msg.attachments || [],
        ledger: msg.ledger || null,
        revises: msg.revises || null,
      });

      if (msg.nodeHash !== expectedNodeHash) {
        return {
          valid: false,
          checkedNodes: i,
          brokenIndex: expectedIndex,
          reason: `Node #${expectedIndex} content hash mismatch (message was tampered with).`,
          participants: Array.from(participantMap.values()),
          tipHash: expectedPrevHash,
        };
      }

      const sigValid = await window.ThreadsCrypto.verifyHashSignature(
        msg.author.publicJwk,
        msg.nodeHash,
        msg.signature
      );
      if (!sigValid) {
        return {
          valid: false,
          checkedNodes: i,
          brokenIndex: expectedIndex,
          reason: `Node #${expectedIndex} digital signature is invalid.`,
          participants: Array.from(participantMap.values()),
          tipHash: expectedPrevHash,
        };
      }

      const existingP = participantMap.get(msg.author.fingerprint);
      if (existingP) {
        existingP.count += 1;
        existingP.name = msg.author.name;
        if (msg.author.role) existingP.role = msg.author.role;
      } else {
        participantMap.set(msg.author.fingerprint, {
          name: msg.author.name,
          role: msg.author.role || '',
          fingerprint: msg.author.fingerprint,
          count: 1,
        });
      }

      expectedPrevHash = msg.nodeHash;
    }

    return {
      valid: true,
      checkedNodes: thread.messages.length,
      brokenIndex: null,
      reason: null,
      participants: Array.from(participantMap.values()),
      tipHash: expectedPrevHash,
    };
  }

  // ---------- Bitcoin Anchoring via OpenTimestamps ----------
  async function anchorToBitcoin(thread) {
    const verification = await verifyThreadChain(thread);
    if (!verification.valid) {
      throw new Error(`Cannot anchor tampered chain: ${verification.reason}`);
    }

    const tipHash = verification.tipHash;
    const nodeIndex = thread.messages.length;
    const digestBytes = window.ThreadsCrypto.hexToBytes(tipHash);
    const anchoredAt = Date.now();

    for (const calendar of OTS_CALENDARS) {
      try {
        const res = await fetch(calendar, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/vnd.opentimestamps.v1',
          },
          body: digestBytes,
        });
        if (res.ok) {
          const proofBuf = new Uint8Array(await res.arrayBuffer());
          return {
            ok: true,
            anchor: {
              id: `${nodeIndex}-${anchoredAt}`,
              nodeIndex,
              tipHash,
              anchoredAt,
              calendar,
              otsProofBase64: window.ThreadsCrypto.bytesToBase64(proofBuf),
              status: 'bitcoin_anchored',
            },
          };
        }
      } catch {
        // Try next calendar
      }
    }

    // Fallback: deterministic cryptographic checkpoint receipt if offline/CORS-blocked
    return {
      ok: false,
      anchor: {
        id: `${nodeIndex}-${anchoredAt}`,
        nodeIndex,
        tipHash,
        anchoredAt,
        calendar: null,
        otsProofBase64: null,
        status: 'local_checkpoint',
      },
    };
  }

  // ---------- Portable Signed Thread Exchange (.vthread.json) ----------
  async function exportSignedThreadBundle(thread) {
    const media = [];
    const seen = new Set();
    for (const msg of thread.messages) {
      for (const att of msg.attachments || []) {
        if (seen.has(att.id)) continue;
        seen.add(att.id);
        const blob = await window.ThreadsStorage.getMediaBlob(att.id);
        if (!blob) continue;
        const bytes = new Uint8Array(await blob.arrayBuffer());
        media.push({
          id: att.id,
          name: att.name,
          mime: att.mime || blob.type || 'application/octet-stream',
          size: att.size || blob.size,
          kind: att.kind || 'file',
          ...(att.duration !== undefined ? { duration: att.duration } : {}),
          ...(att.sha256 ? { sha256: att.sha256 } : {}),
          base64: window.ThreadsCrypto.bytesToBase64(bytes),
        });
      }
    }

    return {
      format: 'threads-verifiable-v1',
      exportedAt: Date.now(),
      thread,
      media,
    };
  }

  async function validateIncomingSignedThread(bundle, existingThreads) {
    if (!bundle || bundle.format !== 'threads-verifiable-v1' || !bundle.thread) {
      throw new Error('Not a valid signed thread file (.vthread.json).');
    }

    const incoming = bundle.thread;
    const verification = await verifyThreadChain(incoming);
    if (!verification.valid) {
      throw new Error(`Rejected tampered thread: ${verification.reason}`);
    }

    const existing = existingThreads.find((t) => t.id === incoming.id);
    if (!existing) {
      return { action: 'import', thread: incoming, verification, addedCount: incoming.messages.length };
    }

    if (existing.genesisHash !== incoming.genesisHash) {
      throw new Error('Incoming thread has a conflicting genesis hash.');
    }

    if (incoming.messages.length < existing.messages.length) {
      throw new Error('Incoming thread is older (shorter) than your local copy.');
    }

    // Verify every existing node matches identically (no rewritten history!)
    for (let i = 0; i < existing.messages.length; i++) {
      if (existing.messages[i].nodeHash !== incoming.messages[i].nodeHash) {
        throw new Error(`History conflict at Node #${i + 1}: incoming thread diverged from your local chain.`);
      }
    }

    const addedCount = incoming.messages.length - existing.messages.length;
    // Merge anchors cleanly without duplicates
    const anchorMap = new Map();
    for (const a of existing.anchors || []) anchorMap.set(a.id, a);
    for (const a of incoming.anchors || []) anchorMap.set(a.id, a);

    const merged = {
      ...existing,
      messages: incoming.messages,
      updatedAt: Math.max(existing.updatedAt || 0, incoming.updatedAt || 0),
      anchors: Array.from(anchorMap.values()),
    };

    const incomingAvatarTs = Number(incoming.avatarUpdatedAt) || 0;
    const existingAvatarTs = Number(existing.avatarUpdatedAt) || 0;
    if (incomingAvatarTs > existingAvatarTs) {
      merged.avatarUpdatedAt = incomingAvatarTs;
      if (incoming.avatar) merged.avatar = incoming.avatar;
      else delete merged.avatar;
      if (incoming.avatarColor) merged.avatarColor = incoming.avatarColor;
      else delete merged.avatarColor;
    }

    return { action: 'merge', thread: merged, verification, addedCount };
  }

  async function sealThreadToChain(thread, identity) {
    if (!identity || !identity.privateJwk) {
      throw new Error('Signing identity is required.');
    }
    const genesisHash = await computeGenesisHash(thread);
    let prevHash = genesisHash;
    const sealedMessages = [];

    for (let i = 0; i < (thread.messages || []).length; i++) {
      const orig = thread.messages[i];
      const index = i + 1;
      const atts = [];
      for (const a of orig.attachments || []) {
        let sha256 = a.sha256 || '';
        if (!sha256 && window.ThreadsStorage && window.ThreadsStorage.getMediaBlob) {
          const blob = await window.ThreadsStorage.getMediaBlob(a.id);
          if (blob) sha256 = await window.ThreadsCrypto.sha256BlobHex(blob);
        }
        atts.push({ ...a, ...(sha256 ? { sha256 } : {}) });
      }

      const kind = orig.kind || 'message';
      const ledger = orig.ledger || null;
      const nodeHash = await computeNodeHash({
        index,
        prevHash,
        createdAt: orig.createdAt,
        authorFingerprint: identity.fingerprint,
        kind,
        text: orig.text || '',
        attachments: atts,
        ledger,
      });
      const signature = await window.ThreadsCrypto.signHash(identity.privateJwk, nodeHash);

      sealedMessages.push({
        id: orig.id,
        index,
        kind,
        text: orig.text || '',
        createdAt: orig.createdAt,
        ...(ledger ? { ledger } : {}),
        ...(atts.length > 0 ? { attachments: atts } : {}),
        prevHash,
        nodeHash,
        author: {
          name: identity.displayName,
          ...(identity.role ? { role: identity.role } : {}),
          fingerprint: identity.fingerprint,
          publicJwk: identity.publicJwk,
        },
        signature,
      });
      prevHash = nodeHash;
    }

    thread.verifiable = true;
    thread.genesisHash = genesisHash;
    thread.messages = sealedMessages;
    thread.anchors = thread.anchors || [];
    return thread;
  }

  function bytesToBase64Url(bytes) {
    return window.ThreadsCrypto.bytesToBase64(bytes)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
  }

  function base64UrlToBytes(str) {
    const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
    return window.ThreadsCrypto.base64ToBytes(b64);
  }

  async function encodeThreadForLink(thread) {
    // Strip heavy binary media from URL-encoded link; keep full signed thread structure
    const payload = {
      format: 'threads-verifiable-v1',
      exportedAt: Date.now(),
      thread,
      media: [],
    };
    const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));

    let encoded;
    if (typeof CompressionStream !== 'undefined') {
      try {
        const cs = new CompressionStream('gzip');
        const writer = cs.writable.getWriter();
        writer.write(jsonBytes);
        writer.close();
        const compressed = new Uint8Array(await new Response(cs.readable).arrayBuffer());
        encoded = 'z.' + bytesToBase64Url(compressed);
      } catch {
        encoded = 'p.' + bytesToBase64Url(jsonBytes);
      }
    } else {
      encoded = 'p.' + bytesToBase64Url(jsonBytes);
    }

    // Keep URLs safely within WhatsApp/Facebook/browser limits
    const hasMedia = (thread.messages || []).some((m) => (m.attachments || []).length > 0);
    if (hasMedia || encoded.length > 6500) {
      return { fitsInUrl: false, encoded: null };
    }
    return { fitsInUrl: true, encoded };
  }

  async function decodeThreadFromLink(encoded) {
    if (!encoded || typeof encoded !== 'string') {
      throw new Error('Invalid action link.');
    }
    let jsonBytes;
    if (encoded.startsWith('z.')) {
      if (typeof DecompressionStream === 'undefined') {
        throw new Error('Browser does not support compressed links.');
      }
      const compressed = base64UrlToBytes(encoded.slice(2));
      const ds = new DecompressionStream('gzip');
      const writer = ds.writable.getWriter();
      writer.write(compressed);
      writer.close();
      jsonBytes = new Uint8Array(await new Response(ds.readable).arrayBuffer());
    } else if (encoded.startsWith('p.')) {
      jsonBytes = base64UrlToBytes(encoded.slice(2));
    } else {
      throw new Error('Unsupported link format.');
    }
    return JSON.parse(new TextDecoder().decode(jsonBytes));
  }

  function parsePollConfig(rawText) {
    const lines = String(rawText || '').split('\n');
    let rawOpts = '';
    let quorum = 0;
    const promptLines = [];
    for (const line of lines) {
      const optMatch = line.match(/^\s*\[vote-options:([^\]]+)\]\s*$/i);
      if (optMatch) {
        rawOpts = optMatch[1];
        continue;
      }
      const qMatch = line.match(/^\s*\[vote-quorum:(\d+)\]\s*$/i);
      if (qMatch) {
        quorum = Math.max(0, parseInt(qMatch[1], 10) || 0);
        continue;
      }
      promptLines.push(line);
    }
    const seen = new Set();
    const parsedOpts = [];
    if (rawOpts) {
      for (const part of rawOpts.split('|')) {
        const clean = part.trim().slice(0, 60);
        if (!clean) continue;
        const key = clean.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        parsedOpts.push(clean);
        if (parsedOpts.length >= 10) break;
      }
    }
    const options = parsedOpts.length >= 2 ? parsedOpts : ['Yes', 'No', 'Abstain'];
    const isYesNoAbstain =
      options.length === 3 &&
      options[0].toLowerCase() === 'yes' &&
      options[1].toLowerCase() === 'no' &&
      options[2].toLowerCase() === 'abstain';
    return {
      promptText: promptLines.join('\n').trim(),
      options,
      quorum,
      isYesNoAbstain,
    };
  }

  function parseVoteChoice(text) {
    const m = String(text || '').trim().match(/^VOTE:(.+)$/i);
    return m ? m[1].trim() : '';
  }

  function resolveRevisions(messages) {
    const out = [];
    const byId = new Map();
    for (const m of messages || []) {
      if (!m) continue;
      if (m.kind === 'vote') {
        if (m.revises && byId.has(m.revises)) {
          const choice = parseVoteChoice(m.text);
          const fp = m.author && m.author.fingerprint ? String(m.author.fingerprint) : '';
          if (choice && fp) {
            const target = byId.get(m.revises);
            if (!target._voteMap) target._voteMap = new Map();
            target._voteMap.set(fp.toLowerCase(), {
              choice,
              name: (m.author && m.author.name) || fp,
              fingerprint: fp,
              createdAt: m.createdAt,
              index: m.index,
              nodeHash: m.nodeHash || '',
            });
          }
        }
        continue;
      }
      if (m.revises && byId.has(m.revises)) {
        const target = byId.get(m.revises);
        target.text = m.text;
        target.editedAt = m.createdAt;
        target.editedBy = m.author ? m.author.name : '';
        target.editedByFp = m.author ? m.author.fingerprint : '';
        target.revisionCount = (target.revisionCount || 0) + 1;
        continue;
      }
      const clone = { ...m };
      byId.set(clone.id, clone);
      out.push(clone);
    }
    for (const item of out) {
      if (item._voteMap) {
        item.votes = Array.from(item._voteMap.values());
        delete item._voteMap;
      }
    }
    return out;
  }

  function computeVoteSummary(msg, fallbackQuorum = 0) {
    const cfg = parsePollConfig(msg && msg.text);
    const optByLower = new Map();
    for (const opt of cfg.options) optByLower.set(opt.toLowerCase(), opt);
    const tally = new Map();
    for (const opt of cfg.options) tally.set(opt, 0);

    const rawVoters = Array.isArray(msg && msg.votes) ? msg.votes : [];
    const voters = [];
    for (const v of rawVoters) {
      if (!v || !v.choice) continue;
      const canonical = optByLower.get(String(v.choice).trim().toLowerCase());
      if (!canonical) continue;
      tally.set(canonical, (tally.get(canonical) || 0) + 1);
      voters.push({ ...v, choice: canonical });
    }

    const total = voters.length;
    const yes = cfg.isYesNoAbstain ? tally.get(cfg.options[0]) || 0 : 0;
    const no = cfg.isYesNoAbstain ? tally.get(cfg.options[1]) || 0 : 0;
    const abstain = cfg.isYesNoAbstain ? tally.get(cfg.options[2]) || 0 : 0;
    const counts = cfg.options.map((label) => {
      const count = tally.get(label) || 0;
      return {
        label,
        count,
        pct: total > 0 ? Math.round((count / total) * 100) : 0,
      };
    });
    const q = cfg.quorum > 0 ? cfg.quorum : Math.max(0, Math.floor(Number(fallbackQuorum) || 0));
    return {
      yes,
      no,
      abstain,
      total,
      counts,
      options: cfg.options,
      isYesNoAbstain: cfg.isYesNoAbstain,
      promptText: cfg.promptText,
      quorumSize: q,
      quorumMet: q > 0 ? total >= q : false,
      voters,
    };
  }

  async function reconcileDivergedThread(localThread, remoteThread, identity) {
    if (!localThread || !remoteThread || !remoteThread.verifiable) {
      throw new Error('Both local and remote threads must be verifiable.');
    }
    const ver = await verifyThreadChain(remoteThread);
    if (!ver.valid) {
      throw new Error(`Rejected tampered remote thread during reconcile: ${ver.reason}`);
    }
    if (localThread.genesisHash !== remoteThread.genesisHash) {
      throw new Error('Cannot reconcile threads with different genesis hashes.');
    }

    const localMsgs = Array.isArray(localThread.messages) ? localThread.messages : [];
    const remoteMsgs = Array.isArray(remoteThread.messages) ? remoteThread.messages : [];
    let commonLen = 0;
    const maxCommon = Math.min(localMsgs.length, remoteMsgs.length);
    while (commonLen < maxCommon && localMsgs[commonLen].nodeHash === remoteMsgs[commonLen].nodeHash) {
      commonLen += 1;
    }

    const anchorMap = new Map();
    for (const a of localThread.anchors || []) if (a && a.id) anchorMap.set(a.id, a);
    for (const a of remoteThread.anchors || []) if (a && a.id) anchorMap.set(a.id, a);

    const merged = {
      ...remoteThread,
      // Preserve local-only state flags
      ...(localThread.workspaceId ? { workspaceId: localThread.workspaceId } : {}),
      ...(localThread.muted !== undefined ? { muted: localThread.muted } : {}),
      ...(localThread.pinned !== undefined ? { pinned: localThread.pinned } : {}),
      ...(localThread.sync ? { sync: { ...localThread.sync } } : {}),
      ...(localThread.joinedAsViewer !== undefined ? { joinedAsViewer: localThread.joinedAsViewer } : {}),
      ...(localThread.participated !== undefined ? { participated: localThread.participated } : {}),
      ...(localThread.collabMode ? { collabMode: localThread.collabMode } : {}),
      ...(localThread.ownerFp ? { ownerFp: localThread.ownerFp } : {}),
      ...(remoteThread.memberRoles || localThread.memberRoles
        ? { memberRoles: { ...(localThread.memberRoles || {}), ...(remoteThread.memberRoles || {}) } }
        : {}),
      ...(localThread.isBroadcast !== undefined ? { isBroadcast: localThread.isBroadcast } : {}),
      messages: [...remoteMsgs],
      anchors: Array.from(anchorMap.values()),
      updatedAt: Math.max(Number(localThread.updatedAt) || 0, Number(remoteThread.updatedAt) || 0),
    };

    const localAvatarTs = Number(localThread.avatarUpdatedAt) || 0;
    const remoteAvatarTs = Number(remoteThread.avatarUpdatedAt) || 0;
    if (localAvatarTs > remoteAvatarTs) {
      merged.avatarUpdatedAt = localAvatarTs;
      if (localThread.avatar) merged.avatar = localThread.avatar;
      else delete merged.avatar;
      if (localThread.avatarColor) merged.avatarColor = localThread.avatarColor;
      else delete merged.avatarColor;
    }

    const remoteIds = new Set(remoteMsgs.map((m) => m && m.id).filter(Boolean));
    const myFp = identity && identity.fingerprint ? String(identity.fingerprint).trim().toLowerCase() : '';
    const canSign = Boolean(identity && identity.privateJwk && myFp);
    let replayedCount = 0;
    let unmergedForeignNodes = 0;

    for (const m of localMsgs.slice(commonLen)) {
      if (!m || (m.id && remoteIds.has(m.id))) continue;
      const authorFp = m.author && m.author.fingerprint ? String(m.author.fingerprint).trim().toLowerCase() : '';
      if (canSign && authorFp === myFp) {
        const replayed = await createSignedNode({
          thread: merged,
          identity,
          id: m.id,
          kind: m.kind || 'message',
          text: m.text || '',
          attachments: Array.isArray(m.attachments) ? m.attachments : [],
          ledger: m.ledger || null,
          revises: m.revises || null,
          createdAt: m.createdAt,
        });
        if (m.replyTo) replayed.replyTo = m.replyTo;
        if (m.ephemeral) replayed.ephemeral = m.ephemeral;
        if (m.aiGenerated) replayed.aiGenerated = m.aiGenerated;
        merged.messages.push(replayed);
        if (replayed.id) remoteIds.add(replayed.id);
        merged.updatedAt = Math.max(merged.updatedAt || 0, Number(replayed.createdAt) || 0);
        replayedCount += 1;
      } else {
        unmergedForeignNodes += 1;
      }
    }

    return {
      thread: merged,
      commonPrefixLength: commonLen,
      replayedCount,
      unmergedForeignNodes,
      verification: ver,
    };
  }

  window.ThreadsChain = {
    computeGenesisHash,
    computeNodeHash,
    createSignedNode,
    sealThreadToChain,
    resolveRevisions,
    parsePollConfig,
    parseVoteChoice,
    computeVoteSummary,
    computeLedgerSummary,
    generateRefCode,
    generateChallengeCode,
    verifyThreadChain,
    anchorToBitcoin,
    exportSignedThreadBundle,
    validateIncomingSignedThread,
    reconcileDivergedThread,
    encodeThreadForLink,
    decodeThreadFromLink,
  };
})();
