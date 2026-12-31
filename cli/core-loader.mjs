import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFsStorage } from './fs-storage.mjs';

const CLI_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(CLI_DIR, '..');

function loadScript(win, relPath, extraFetch) {
  const src = fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
  if (extraFetch !== undefined) {
    new Function('window', 'fetch', src)(win, extraFetch);
  } else {
    new Function('window', src)(win);
  }
}

function loadCoreScript(win, fileName, extraFetch) {
  loadScript(win, path.join('core', fileName), extraFetch);
}

/**
 * Loads the EXACT shared Threads headless core modules (config, crypto, chain,
 * sync, domain, engine) into Node with zero browser/DOM dependency.
 */
export async function createHeadlessApp({
  dataDir,
  relayUrl,
  offline = false,
  fetchFn,
  onEvent,
} = {}) {
  const storage = createFsStorage(dataDir);
  let state = storage.loadState();

  const win = {};
  win.ThreadsStorage = storage;

  const effectiveFetch =
    offline
      ? null
      : typeof fetchFn === 'function'
        ? fetchFn
        : typeof fetch === 'function'
          ? fetch.bind(globalThis)
          : null;

  loadCoreScript(win, 'config.js');
  loadCoreScript(win, 'crypto.js');
  loadCoreScript(win, 'chain.js');
  loadCoreScript(win, 'sync.js', effectiveFetch || undefined);
  loadCoreScript(win, 'node-schema.js');
  loadScript(win, 'node-lang/index.js');
  loadCoreScript(win, 'domain.js');
  loadCoreScript(win, 'workspace-domain.js');
  loadCoreScript(win, 'course-schedule.js');
  loadCoreScript(win, 'engine.js', effectiveFetch || undefined);

  const effectiveRelayUrl = offline
    ? ''
    : String(relayUrl || (win.ThreadsConfig && win.ThreadsConfig.DEFAULT_RELAY_URL) || '').trim();

  const engine = win.ThreadsEngine.createEngine({
    storage,
    getState: () => state,
    setState: (next) => {
      state = next;
    },
    getRelayUrl: () => effectiveRelayUrl,
    seenDmStore: {
      get: () => storage.getSeenDms(),
      set: (ids) => storage.saveSeenDms(ids),
    },
    fetchFn: effectiveFetch,
    onEvent,
  });

  const identity = await engine.ensureIdentity();

  return {
    win,
    engine,
    storage,
    identity,
    relayUrl: effectiveRelayUrl,
    domain: win.ThreadsDomain,
    nodeLang: win.ThreadsNodeLang,
    chain: win.ThreadsChain,
    crypto: win.ThreadsCrypto,
    sync: win.ThreadsSync,
  };
}

export function resolveSupportFingerprints(domain) {
  try {
    const raw = fs.readFileSync(path.join(ROOT_DIR, 'vouchers.json'), 'utf8');
    const data = JSON.parse(raw);
    const first = Array.isArray(data && data.vouchers) ? data.vouchers[0] : null;
    if (first && domain && domain.extractVoucherFingerprints) {
      const valid = domain.extractVoucherFingerprints(first);
      if (valid.length > 0) return valid;
    }
  } catch {
    // fall through to developers.json
  }
  try {
    const raw = fs.readFileSync(path.join(ROOT_DIR, 'developers.json'), 'utf8');
    const data = JSON.parse(raw);
    const first = Array.isArray(data && data.developers) ? data.developers[0] : null;
    if (first && Array.isArray(first.fingerprints) && first.fingerprints.length > 0) {
      return first.fingerprints.map((fp) => String(fp || '').trim().toLowerCase()).filter(Boolean);
    }
  } catch {
    // fall through to default fallback
  }
  return ['f715-8b0d-5ca2'];
}

export async function submitSupportFeedback(app, { kind = 'feature', summary, details = '', requestedBy = '' } = {}) {
  const cleanSummary = String(summary || '').trim();
  if (!cleanSummary) {
    return { ok: false, error: 'Feedback summary is required.' };
  }
  const cleanKind = kind === 'bug' ? 'bug' : 'feature';
  const ident = await app.engine.ensureIdentity();
  const myFp = String((ident && ident.fingerprint) || '').toLowerCase();
  const allSupportFps = resolveSupportFingerprints(app.domain);
  const targetFp = allSupportFps.find((fp) => fp !== myFp) || allSupportFps[0];
  const aiMeta = app.domain.parseAiAssistantRole
    ? app.domain.parseAiAssistantRole(ident && ident.role)
    : { worksFor: '' };
  const payload = cleanKind === 'feature' && app.domain.formatAssistantFeatureRequest
    ? app.domain.formatAssistantFeatureRequest({
        summary: cleanSummary,
        details,
        requestedBy: requestedBy || aiMeta.worksFor || '',
        assistantName: (ident && ident.displayName) || '',
        assistantFp: (ident && ident.fingerprint) || '',
      })
    : app.domain.formatFeedbackText({
        kind: cleanKind,
        userText: details ? `${cleanSummary}\n\n${details}` : cleanSummary,
        includeDiag: true,
        diagText: `Sender ID: ${(ident && ident.fingerprint) || 'unknown'}\nTime: ${new Date().toISOString()}`,
      });
  const openRes = await app.engine.openOrCreateContact(targetFp, 'Threads Support');
  if (!openRes || !openRes.thread) {
    return { ok: false, error: (openRes && openRes.error) || 'Could not open Threads Support contact.' };
  }
  const th = openRes.thread;
  const sendRes = await app.engine.sendMessage(th.id, { text: payload });
  return {
    ok: true,
    kind: cleanKind,
    targetFp,
    threadId: th.id,
    messageId: sendRes && sendRes.message ? sendRes.message.id : null,
    offline: !app.relayUrl,
  };
}

export async function publishThreadToBrowse(
  app,
  thread,
  {
    category = 'equipment',
    courseTopic = 'learning',
    locationOverride = '',
    baseAppUrl = 'https://max-dtu.github.io/threads/',
    ownerConfirmed = false,
  } = {}
) {
  if (!thread) return { ok: false, error: 'Thread not found.' };
  const effectiveMessages =
    thread.verifiable && app.chain && typeof app.chain.resolveRevisions === 'function'
      ? app.chain.resolveRevisions(thread.messages || [])
      : (thread.messages || []);
  const firstMsg = effectiveMessages.find(
    (m) => m && m.kind !== 'system' && m.kind !== 'revision' && String(m.text || '').trim()
  );
  const firstText = firstMsg ? String(firstMsg.text).trim() : '';
  const cat = app.domain.BROWSE_LISTING_CATEGORIES && app.domain.BROWSE_LISTING_CATEGORIES.includes(category)
    ? category
    : (thread.listingCategory || 'equipment');
  const trust = app.domain.evaluateAidRequestTrust(firstText, {
    category: cat,
    fallbackTitle: thread.title,
    locationOverride,
  });
  if (ownerConfirmed !== true) {
    return {
      ok: false,
      needsConfirmation: true,
      prompt: 'Please confirm with the requester before publishing this listing publicly to Browse.',
      trust,
    };
  }
  if (!firstText || !app.domain.hasMinimumListingContent(firstText, 15)) {
    return {
      ok: false,
      error: 'Listing needs more details (at least 15 chars of real content) before publishing to Browse.',
      trust,
    };
  }

  const ident = await app.engine.ensureIdentity();
  if (!thread.verifiable) {
    const existingMsgs = Array.isArray(thread.messages) ? thread.messages.slice() : [];
    thread.verifiable = true;
    thread.genesisHash = await app.chain.computeGenesisHash(thread);
    thread.anchors = thread.anchors || [];
    thread.messages = [];
    for (const m of existingMsgs) {
      const signed = await app.chain.createSignedNode({
        thread,
        identity: ident,
        text: m.text || '',
        attachments: m.attachments || [],
        kind: m.kind || 'message',
        ledger: m.ledger || null,
        id: m.id || app.domain.createId(),
      });
      thread.messages.push(signed);
    }
  }
  thread.listingCategory = cat;

  const hadExistingListing = Boolean(thread.listingId && thread.deleteToken);
  const prevListed = Boolean(thread.listedOnBoard);
  const deleteToken = thread.deleteToken || app.crypto.generateSyncKeyB64Url();
  const deleteTokenHash = await app.crypto.sha256Hex(deleteToken);
  const listing = app.domain.buildBrowseListingPayload({
    thread,
    firstText,
    identity: ident,
    locationOverride,
    liveLink: '',
    deleteTokenHash,
    courseTopic,
  });

  thread.listingId = listing.id;
  thread.listedOnBoard = true;
  thread.deleteToken = deleteToken;

  let liveLink = '';
  const relayUrl = String(app.relayUrl || '').trim().replace(/\/+$/, '');
  if (relayUrl && app.sync) {
    try {
      await app.sync.ensureThreadSyncMeta(thread, relayUrl);
      await app.sync.pushThread(thread);
      liveLink = app.sync.createLiveActionLink(baseAppUrl, thread, { includeWrite: false }) || '';
    } catch {
      liveLink = '';
    }
  }
  listing.liveLink = liveLink;

  if (relayUrl && typeof fetch === 'function') {
    const pow = typeof app.crypto.solveListingPoW === 'function'
      ? await app.crypto.solveListingPoW(listing.id, 14)
      : null;
    const postBody = {
      item: listing,
      ...(pow ? { pow } : {}),
      ...(hadExistingListing ? { deleteToken } : {}),
    };
    const res = await fetch(`${relayUrl}/board/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(postBody),
    });
    if (!res.ok) {
      thread.listedOnBoard = prevListed;
      const errData = await res.json().catch(() => null);
      return {
        ok: false,
        error: (errData && errData.error) || `Could not publish listing to Browse (${res.status}).`,
        trust,
      };
    }
  }

  await app.engine.persistState();

  const tab = cat === 'course' ? 'courses' : cat === 'skills' ? 'teachers' : cat === 'other' ? 'other' : 'donations';
  const cleanBase = String(baseAppUrl || 'https://max-dtu.github.io/threads/').replace(/\/[^/]*$/, '/');
  return {
    ok: true,
    updated: hadExistingListing,
    listingId: listing.id,
    category: cat,
    browseUrl: `${cleanBase}directory.html?tab=${tab}`,
    liveLink,
    offline: !relayUrl,
    trust,
    listing,
  };
}
