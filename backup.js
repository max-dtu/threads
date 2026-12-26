(() => {
  'use strict';

  // Backup Reminder, Status Badge, Encrypted JSON Export/Import,
  // Printable Emergency Key Card & Single-Use Device-to-Device Transfer.

  const BACKUP_LAST_AT_KEY = 'threads_last_backup_at_v1';
  const BACKUP_SNOOZE_UNTIL_KEY = 'threads_backup_snooze_until_v1';
  const BACKUP_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;
  const BACKUP_STALE_MS = 30 * 24 * 60 * 60 * 1000;

  let hooks = null;
  let els = {};
  let pendingEncryptedBackup = null;
  let transferCountdownTimer = null;
  let activeTransferUrl = '';

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    })[ch]);
  }

  function formatBackupAge(ts) {
    if (!ts || ts <= 0) return 'Never';
    const diff = Date.now() - ts;
    if (diff < 60 * 60 * 1000) return 'Just now';
    const days = Math.floor(diff / (24 * 60 * 60 * 1000));
    if (days <= 0) return 'Today';
    if (days === 1) return '1d ago';
    return `${days}d ago`;
  }

  function clearBackupMeta() {
    try {
      localStorage.removeItem(BACKUP_LAST_AT_KEY);
      localStorage.removeItem(BACKUP_SNOOZE_UNTIL_KEY);
    } catch {
      // ignore
    }
  }

  function markBackupSavedNow() {
    try {
      localStorage.setItem(BACKUP_LAST_AT_KEY, String(Date.now()));
      localStorage.removeItem(BACKUP_SNOOZE_UNTIL_KEY);
    } catch {
      // ignore
    }
    updateBackupReminder();
  }

  function snoozeBackupReminder() {
    try {
      localStorage.setItem(BACKUP_SNOOZE_UNTIL_KEY, String(Date.now() + BACKUP_SNOOZE_MS));
    } catch {
      // ignore
    }
    if (els.reminderTip) els.reminderTip.hidden = true;
    if (hooks && hooks.showToast) {
      hooks.showToast('Reminder snoozed for 7 days (available anytime in More → Export JSON backup)');
    }
  }

  function updateBackupReminder() {
    let lastBackupAt = 0;
    let snoozeUntil = 0;
    try {
      lastBackupAt = Number(localStorage.getItem(BACKUP_LAST_AT_KEY)) || 0;
      snoozeUntil = Number(localStorage.getItem(BACKUP_SNOOZE_UNTIL_KEY)) || 0;
    } catch {
      // ignore
    }

    if (els.statusBadge) {
      els.statusBadge.textContent = formatBackupAge(lastBackupAt);
      const isWarn = !lastBackupAt || Date.now() - lastBackupAt > BACKUP_STALE_MS;
      els.statusBadge.classList.toggle('is-warn', isWarn);
    }

    if (!els.reminderTip || !hooks) return;
    const state = hooks.getState();
    const realThreads = ((state && state.threads) || []).filter((th) => th && !th.isSandbox);
    const hasImportantActivity = realThreads.some(
      (th) =>
        (Array.isArray(th.messages) && th.messages.length > 0) ||
        th.isContact ||
        th.isGroup ||
        th.verifiable ||
        th.listedOnBoard
    );
    if (!hasImportantActivity) {
      els.reminderTip.hidden = true;
      return;
    }

    if (snoozeUntil > Date.now()) {
      els.reminderTip.hidden = true;
      return;
    }

    if (lastBackupAt > 0) {
      const latestActivity = realThreads.reduce(
        (max, th) => Math.max(max, Number(th.updatedAt) || 0),
        0
      );
      if (Date.now() - lastBackupAt <= BACKUP_STALE_MS || latestActivity <= lastBackupAt) {
        els.reminderTip.hidden = true;
        return;
      }
      if (els.reminderText) {
        els.reminderText.textContent =
          'It has been over 30 days since your last backup. Save a fresh copy.';
      }
    } else if (els.reminderText) {
      els.reminderText.textContent =
        'Save your backup key so you never lose your ID or chats.';
    }

    els.reminderTip.hidden = false;
  }

  async function buildBackupPayload({ includeMedia = true } = {}) {
    const state = hooks.getState();
    const identity = await hooks.ensureIdentity().catch(() => null);
    const media = includeMedia ? await window.ThreadsStorage.exportAllMediaBase64() : [];
    return {
      exportedAt: new Date().toISOString(),
      app: 'Threads',
      version: 3,
      identity: identity ? { ...identity } : null,
      threads: state.threads,
      blockedContacts: hooks.getBlockedContacts(),
      media,
    };
  }

  async function buildKeyOnlyPayload() {
    const identity = await hooks.ensureIdentity();
    return {
      exportedAt: new Date().toISOString(),
      app: 'Threads',
      version: 3,
      identityOnly: true,
      identity: { ...identity },
      threads: [],
      blockedContacts: [],
      media: [],
    };
  }

  async function downloadBackupWithOptionalPass({ keyOnly = false, passphrase = '' } = {}) {
    if (passphrase && passphrase.length < 4) {
      throw new Error('Passphrase must be at least 4 characters.');
    }
    const payload = keyOnly
      ? await buildKeyOnlyPayload()
      : await buildBackupPayload({ includeMedia: true });
    const dateStamp = new Date().toISOString().slice(0, 10);
    const prefix = keyOnly ? 'threads-key' : 'threads-backup';
    if (passphrase) {
      const encrypted = await window.ThreadsCrypto.encryptJSONWithPassphrase(passphrase, payload);
      hooks.downloadFile(
        `${prefix}-${dateStamp}.encrypted.json`,
        JSON.stringify(encrypted, null, 2),
        'application/json;charset=utf-8'
      );
    } else {
      hooks.downloadFile(
        `${prefix}-${dateStamp}.json`,
        JSON.stringify(payload, null, 2),
        'application/json;charset=utf-8'
      );
    }
    markBackupSavedNow();
    return { encrypted: Boolean(passphrase), keyOnly };
  }

  async function applyBackupPayload(parsed, { sourceLabel = 'backup' } = {}) {
    if (!parsed || !Array.isArray(parsed.threads)) {
      throw new Error('Invalid backup format.');
    }
    const hasIdentity = Boolean(
      parsed.identity &&
        typeof parsed.identity === 'object' &&
        typeof parsed.identity.fingerprint === 'string' &&
        parsed.identity.publicJwk &&
        parsed.identity.privateJwk
    );

    if (parsed.identityOnly === true && hasIdentity) {
      const ok = window.confirm(
        `Restore your identity key (${parsed.identity.fingerprint}) from ${sourceLabel}? Your existing local threads will be kept.`
      );
      if (!ok) return false;
      await window.ThreadsStorage.saveIdentity(parsed.identity);
      hooks.setIdentity(parsed.identity);
      markBackupSavedNow();
      hooks.render();
      hooks.showToast(`✓ Identity key restored (${parsed.identity.fingerprint})`);
      return true;
    }

    const state = hooks.getState();
    const colors = hooks.getColors();
    const sanitized = parsed.threads
      .filter((t) => t && typeof t.title === 'string' && Array.isArray(t.messages))
      .map((t) => ({
        ...t,
        id: typeof t.id === 'string' ? t.id : hooks.createId(),
        title: t.title.slice(0, 60),
        color: typeof t.color === 'string' ? t.color : colors[0],
        pinned: Boolean(t.pinned),
        createdAt: Number(t.createdAt) || Date.now(),
        updatedAt: Number(t.updatedAt) || Date.now(),
        messages: t.messages
          .filter((m) => m && (typeof m.text === 'string' || Array.isArray(m.attachments)))
          .map((m) => ({
            ...m,
            id: typeof m.id === 'string' ? m.id : hooks.createId(),
            text: typeof m.text === 'string' ? m.text : '',
            createdAt: Number(m.createdAt) || Date.now(),
            ...(m.editedAt ? { editedAt: Number(m.editedAt) } : {}),
            ...(Array.isArray(m.attachments) ? { attachments: m.attachments } : {}),
          })),
      }));

    if (state.threads.length > 0 || hasIdentity) {
      const replace = window.confirm(
        `Restore ${sanitized.length} thread(s)${hasIdentity ? ' and your identity key' : ''} from ${sourceLabel}? This will replace your current local data.`
      );
      if (!replace) return false;
    }

    let restoredIdentity = false;
    if (hasIdentity) {
      await window.ThreadsStorage.saveIdentity(parsed.identity);
      hooks.setIdentity(parsed.identity);
      restoredIdentity = true;
    }

    await window.ThreadsStorage.replaceAllMediaFromBase64(parsed.media || []);
    state.threads = sanitized;
    if (Array.isArray(parsed.blockedContacts)) {
      const seenFp = new Set();
      state.blockedContacts = parsed.blockedContacts
        .filter((b) => b && (typeof b === 'string' || b.fp))
        .map((b) => {
          const fp = hooks.normalizeFp(typeof b === 'string' ? b : b.fp);
          return {
            fp,
            name: typeof b === 'string' ? fp : String(b.name || fp).slice(0, 80),
            blockedAt: typeof b === 'string' ? Date.now() : Number(b.blockedAt) || Date.now(),
          };
        })
        .filter((b) => {
          if (!b.fp || seenFp.has(b.fp)) return false;
          seenFp.add(b.fp);
          return true;
        });
    }
    state.activeThreadId = sanitized[0] ? sanitized[0].id : null;
    hooks.cancelEdit();
    hooks.clearPendingAttachments();
    await hooks.persistState();
    markBackupSavedNow();
    hooks.restartSyncPolling();
    hooks.render();
    hooks.showToast(`✓ Restored ${sanitized.length} thread(s)${restoredIdentity ? ' & identity key' : ''}`);
    return true;
  }

  function openBackupExportDialog() {
    if (!els.exportDialog) return;
    if (els.exportPass) els.exportPass.value = '';
    if (els.exportConfirm) els.exportConfirm.value = '';
    if (els.exportError) {
      els.exportError.hidden = true;
      els.exportError.textContent = '';
    }
    els.exportDialog.showModal();
  }

  async function handleExportSubmit(e) {
    e.preventDefault();
    const pass = (els.exportPass && els.exportPass.value) || '';
    const confirmPass = (els.exportConfirm && els.exportConfirm.value) || '';
    if (els.exportError) els.exportError.hidden = true;

    if (pass || confirmPass) {
      if (pass.length < 4) {
        if (els.exportError) {
          els.exportError.textContent = 'Passphrase must be at least 4 characters.';
          els.exportError.hidden = false;
        }
        return;
      }
      if (pass !== confirmPass) {
        if (els.exportError) {
          els.exportError.textContent = 'Passphrases do not match.';
          els.exportError.hidden = false;
        }
        return;
      }
    }

    if (els.exportSubmitBtn) {
      els.exportSubmitBtn.disabled = true;
      els.exportSubmitBtn.textContent = pass ? 'Encrypting…' : 'Preparing…';
    }
    try {
      const payload = await buildBackupPayload({ includeMedia: true });
      const dateStamp = new Date().toISOString().slice(0, 10);
      if (pass) {
        const encrypted = await window.ThreadsCrypto.encryptJSONWithPassphrase(pass, payload);
        hooks.downloadFile(
          `threads-backup-${dateStamp}.encrypted.json`,
          JSON.stringify(encrypted, null, 2),
          'application/json;charset=utf-8'
        );
        hooks.showToast('✓ Encrypted backup saved (safe for email/cloud)');
      } else {
        hooks.downloadFile(
          `threads-backup-${dateStamp}.json`,
          JSON.stringify(payload, null, 2),
          'application/json;charset=utf-8'
        );
        hooks.showToast('✓ Backup saved (keep this file private)');
      }
      markBackupSavedNow();
      if (els.exportDialog) els.exportDialog.close();
    } catch {
      if (els.exportError) {
        els.exportError.textContent = 'Could not create backup file.';
        els.exportError.hidden = false;
      }
    } finally {
      if (els.exportSubmitBtn) {
        els.exportSubmitBtn.disabled = false;
        els.exportSubmitBtn.textContent = 'Download Backup';
      }
    }
  }

  async function handleUnlockSubmit(e) {
    e.preventDefault();
    if (!pendingEncryptedBackup) return;
    const pass = (els.unlockPass && els.unlockPass.value) || '';
    if (els.unlockError) els.unlockError.hidden = true;
    if (els.unlockSubmitBtn) {
      els.unlockSubmitBtn.disabled = true;
      els.unlockSubmitBtn.textContent = 'Decrypting…';
    }
    try {
      const decrypted = await window.ThreadsCrypto.decryptJSONWithPassphrase(pass, pendingEncryptedBackup);
      if (els.unlockDialog) els.unlockDialog.close();
      pendingEncryptedBackup = null;
      await applyBackupPayload(decrypted, { sourceLabel: 'encrypted backup' });
    } catch {
      if (els.unlockError) {
        els.unlockError.textContent = 'Wrong passphrase — please try again.';
        els.unlockError.hidden = false;
      }
    } finally {
      if (els.unlockSubmitBtn) {
        els.unlockSubmitBtn.disabled = false;
        els.unlockSubmitBtn.textContent = 'Unlock & Restore';
      }
    }
  }

  function importAllData(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (parsed && parsed.encrypted && parsed.format === 'threads-backup-encrypted-v1') {
          pendingEncryptedBackup = parsed;
          if (els.unlockPass) els.unlockPass.value = '';
          if (els.unlockError) {
            els.unlockError.hidden = true;
            els.unlockError.textContent = '';
          }
          if (els.unlockDialog) {
            els.unlockDialog.showModal();
            if (els.unlockPass) requestAnimationFrame(() => els.unlockPass.focus());
          }
          return;
        }
        await applyBackupPayload(parsed, { sourceLabel: 'backup' });
      } catch {
        if (hooks && hooks.showToast) hooks.showToast('Invalid backup file');
      }
    };
    reader.readAsText(file);
  }

  async function openEmergencyKeyCard() {
    try {
      const ident = await hooks.ensureIdentity();
      const baseAppUrl = `${window.location.origin}${window.location.pathname}`;
      const nameParam =
        ident.nameConfirmed && ident.displayName
          ? `&name=${encodeURIComponent(ident.displayName)}`
          : '';
      const contactUrl = `${baseAppUrl}#contact=${encodeURIComponent(ident.fingerprint)}${nameParam}`;
      const qrSvg =
        window.ThreadsQR && typeof window.ThreadsQR.toSvg === 'function'
          ? window.ThreadsQR.toSvg(contactUrl, { size: 176 })
          : '';
      let lastBackupAt = 0;
      try {
        lastBackupAt = Number(localStorage.getItem(BACKUP_LAST_AT_KEY)) || 0;
      } catch {
        // ignore
      }
      const backupLabel = lastBackupAt
        ? `${new Date(lastBackupAt).toLocaleDateString()} (${formatBackupAge(lastBackupAt)})`
        : 'Not backed up yet';
      const state = hooks.getState();
      const threadCount = ((state && state.threads) || []).filter((th) => th && !th.isSandbox).length;
      const issuedDate = new Date().toISOString().slice(0, 10);
      const displayName = ident.nameConfirmed && ident.displayName ? ident.displayName : '';
      const role = ident.role || '';

      const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Threads Emergency Key Card — ${escapeHtml(ident.fingerprint)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 28px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #f8fafc; }
  .card { max-width: 680px; margin: 0 auto; background: #ffffff; border: 2px solid #0f172a; border-radius: 16px; padding: 28px; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 1px solid #cbd5e1; padding-bottom: 16px; }
  .brand { font-size: 1.25rem; font-weight: 800; letter-spacing: -0.02em; }
  .sub { font-size: 0.85rem; color: #475569; margin-top: 2px; }
  .id-box { margin: 18px 0; padding: 14px 16px; background: #f1f5f9; border-radius: 10px; }
  .label { font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; }
  .fp { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 1.6rem; font-weight: 800; letter-spacing: 0.04em; margin-top: 4px; }
  .grid { display: flex; gap: 24px; align-items: center; flex-wrap: wrap; margin: 18px 0; }
  .qr { background: #ffffff; padding: 10px; border: 1px solid #cbd5e1; border-radius: 10px; line-height: 0; }
  .meta { flex: 1; min-width: 220px; font-size: 0.9rem; line-height: 1.6; }
  .meta p { margin: 4px 0; }
  .steps { margin: 18px 0 0; padding-left: 18px; font-size: 0.88rem; line-height: 1.65; color: #334155; }
  .notes { margin-top: 18px; border: 1.5px dashed #94a3b8; border-radius: 10px; padding: 12px 14px; min-height: 76px; }
  .actions { text-align: center; margin-top: 20px; }
  .print-btn { background: #10b981; color: #fff; border: none; border-radius: 999px; padding: 10px 22px; font-size: 0.92rem; font-weight: 700; cursor: pointer; }
  @media print {
    body { padding: 0; background: #fff; }
    .card { border: 2px solid #0f172a; box-shadow: none; }
    .actions { display: none; }
  }
</style>
</head>
<body>
  <div class="card">
    <div class="top">
      <div>
        <div class="brand">Threads — Emergency Key Card</div>
        <div class="sub">Keep this card offline in a safe place. It helps you recover your account &amp; share your Public ID.</div>
      </div>
      <div class="sub">Issued: ${escapeHtml(issuedDate)}</div>
    </div>

    <div class="id-box">
      <div class="label">Public ID (Fingerprint)</div>
      <div class="fp">${escapeHtml(ident.fingerprint)}</div>
      ${displayName ? `<div class="sub" style="margin-top:6px"><strong>${escapeHtml(displayName)}</strong>${role ? ` · ${escapeHtml(role)}` : ''}</div>` : ''}
    </div>

    <div class="grid">
      <div class="qr">${qrSvg}</div>
      <div class="meta">
        <p><strong>Scan to Contact:</strong> Opens a direct encrypted chat with this Public ID in Threads.</p>
        <p><strong>Active Threads:</strong> ${threadCount}</p>
        <p><strong>Last Backup File:</strong> ${escapeHtml(backupLabel)}</p>
        <p><strong>App URL:</strong> ${escapeHtml(baseAppUrl)}</p>
      </div>
    </div>

    <div class="label">Recovery Checklist</div>
    <ol class="steps">
      <li>Save your encrypted backup file (<code>More → Export JSON backup</code>) in a safe folder, email, or USB drive.</li>
      <li>On a new device, open Threads and choose <code>More → Import JSON backup</code> (or use <code>Transfer to Another Device</code>).</li>
      <li>Enter your backup passphrase below (write it by hand after printing — never leave it in plaintext online).</li>
    </ol>

    <div class="notes">
      <div class="label">Backup Passphrase (write by hand — keep offline)</div>
    </div>
  </div>
  <div class="actions">
    <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
  </div>
</body>
</html>`;

      const popup = window.open('', '_blank');
      if (popup && popup.document) {
        popup.document.open();
        popup.document.write(html);
        popup.document.close();
      } else {
        hooks.downloadFile(
          `threads-key-card-${ident.fingerprint}.html`,
          html,
          'text/html;charset=utf-8'
        );
        hooks.showToast('Key Card downloaded (popup blocked)');
      }
    } catch {
      if (hooks && hooks.showToast) hooks.showToast('Could not generate Emergency Key Card');
    }
  }

  function stopTransferCountdown() {
    if (transferCountdownTimer) {
      clearInterval(transferCountdownTimer);
      transferCountdownTimer = null;
    }
  }

  function startTransferCountdown(expiresInSeconds = 600) {
    stopTransferCountdown();
    const expiresAt = Date.now() + expiresInSeconds * 1000;
    const renderTick = () => {
      if (!els.transferCountdownText) return;
      const rem = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
      if (rem <= 0) {
        els.transferCountdownText.textContent = 'Expired — generate a new code';
        stopTransferCountdown();
        return;
      }
      const m = String(Math.floor(rem / 60)).padStart(2, '0');
      const s = String(rem % 60).padStart(2, '0');
      els.transferCountdownText.textContent = `Expires in ${m}:${s} (single-use)`;
    };
    renderTick();
    transferCountdownTimer = setInterval(renderTick, 1000);
  }

  function switchTransferTab(tab) {
    const isSend = tab !== 'receive';
    if (els.transferTabSend) {
      els.transferTabSend.classList.toggle('is-active', isSend);
      els.transferTabSend.setAttribute('aria-selected', String(isSend));
    }
    if (els.transferTabReceive) {
      els.transferTabReceive.classList.toggle('is-active', !isSend);
      els.transferTabReceive.setAttribute('aria-selected', String(!isSend));
    }
    if (els.transferPanelSend) els.transferPanelSend.hidden = !isSend;
    if (els.transferPanelReceive) els.transferPanelReceive.hidden = isSend;
  }

  function parseTransferCode(raw) {
    let text = String(raw || '').trim();
    if (!text) return null;
    const hashIdx = text.indexOf('#transfer=');
    if (hashIdx !== -1) {
      text = text.slice(hashIdx + '#transfer='.length).split('&')[0].trim();
    }
    const dotIdx = text.indexOf('.');
    if (dotIdx <= 0) return null;
    const transferId = text.slice(0, dotIdx).trim().toLowerCase();
    const transferKey = text.slice(dotIdx + 1).trim();
    if (!/^[a-f0-9]{32}$/.test(transferId) || transferKey.length < 20) return null;
    return { transferId, transferKey };
  }

  function openDeviceTransferDialog(initialTab = 'send', prefillCode = '') {
    if (!els.transferDialog) return;
    stopTransferCountdown();
    activeTransferUrl = '';
    if (els.transferSendError) {
      els.transferSendError.hidden = true;
      els.transferSendError.textContent = '';
    }
    if (els.transferReceiveError) {
      els.transferReceiveError.hidden = true;
      els.transferReceiveError.textContent = '';
    }
    if (els.transferResultBox) els.transferResultBox.hidden = true;
    if (els.transferReceiveInput) els.transferReceiveInput.value = prefillCode || '';
    switchTransferTab(initialTab);
    if (!els.transferDialog.open) {
      els.transferDialog.showModal();
    }
  }

  async function handleGenerateDeviceTransfer() {
    if (els.transferSendError) els.transferSendError.hidden = true;
    const relayUrl = hooks.getEffectiveRelayUrl();
    if (!relayUrl) {
      if (els.transferSendError) {
        els.transferSendError.textContent = 'Sync relay is disabled. Enable Live Sync or use Export JSON backup.';
        els.transferSendError.hidden = false;
      }
      return;
    }
    if (els.transferGenerateBtn) {
      els.transferGenerateBtn.disabled = true;
      els.transferGenerateBtn.textContent = 'Encrypting & uploading…';
    }
    try {
      const includeMedia = Boolean(els.transferIncludeMedia && els.transferIncludeMedia.checked);
      const payload = await buildBackupPayload({ includeMedia });
      const transferKey = window.ThreadsCrypto.generateSyncKeyB64Url();
      const randBytes = window.ThreadsCrypto.generateSyncKeyB64Url();
      const transferId = (await window.ThreadsCrypto.sha256Hex(`xfer:${Date.now()}:${randBytes}`)).slice(0, 32);
      const envelope = await window.ThreadsCrypto.encryptJSONWithRawKey(transferKey, payload);
      const bodyStr = JSON.stringify({ envelope });
      if (bodyStr.length > 9.5 * 1024 * 1024) {
        throw new Error('Transfer exceeds 9.5 MB. Uncheck "Include media attachments" or use Export JSON backup.');
      }

      const res = await fetch(`${relayUrl.replace(/\/+$/, '')}/transfer/${transferId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bodyStr,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Upload failed (${res.status})`);
      }

      const transferCode = `${transferId}.${transferKey}`;
      const baseAppUrl = `${window.location.origin}${window.location.pathname}`;
      activeTransferUrl = `${baseAppUrl}#transfer=${transferCode}`;

      if (els.transferCodeOutput) els.transferCodeOutput.value = transferCode;
      if (els.transferQrBox) {
        els.transferQrBox.innerHTML =
          window.ThreadsQR && typeof window.ThreadsQR.toSvg === 'function'
            ? window.ThreadsQR.toSvg(activeTransferUrl, { size: 192 })
            : '';
      }
      if (els.transferResultBox) els.transferResultBox.hidden = false;
      startTransferCountdown(Number(data.expiresIn) || 600);
      hooks.showToast('✓ One-time transfer ready (expires in 10 min)');
    } catch (err) {
      if (els.transferSendError) {
        els.transferSendError.textContent = (err && err.message) || 'Could not create transfer.';
        els.transferSendError.hidden = false;
      }
    } finally {
      if (els.transferGenerateBtn) {
        els.transferGenerateBtn.disabled = false;
        els.transferGenerateBtn.textContent = 'Generate Transfer QR & Code';
      }
    }
  }

  async function handleReceiveDeviceTransfer() {
    if (els.transferReceiveError) els.transferReceiveError.hidden = true;
    const raw = (els.transferReceiveInput && els.transferReceiveInput.value) || '';
    const parsedCode = parseTransferCode(raw);
    if (!parsedCode) {
      if (els.transferReceiveError) {
        els.transferReceiveError.textContent = 'Invalid transfer code or link.';
        els.transferReceiveError.hidden = false;
      }
      return;
    }
    const relayUrl = hooks.getEffectiveRelayUrl();
    if (!relayUrl) {
      if (els.transferReceiveError) {
        els.transferReceiveError.textContent = 'Sync relay is disabled.';
        els.transferReceiveError.hidden = false;
      }
      return;
    }
    if (els.transferReceiveBtn) {
      els.transferReceiveBtn.disabled = true;
      els.transferReceiveBtn.textContent = 'Downloading & decrypting…';
    }
    try {
      const res = await fetch(
        `${relayUrl.replace(/\/+$/, '')}/transfer/${encodeURIComponent(parsedCode.transferId)}?_=${Date.now()}`,
        { cache: 'no-store' }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.envelope) {
        throw new Error(data.error || 'Transfer code expired, invalid, or already used.');
      }
      const decrypted = await window.ThreadsCrypto.decryptJSONWithRawKey(
        parsedCode.transferKey,
        data.envelope
      );
      if (els.transferDialog) els.transferDialog.close();
      await applyBackupPayload(decrypted, { sourceLabel: 'device transfer' });
    } catch (err) {
      if (els.transferReceiveError) {
        els.transferReceiveError.textContent = (err && err.message) || 'Could not restore transfer.';
        els.transferReceiveError.hidden = false;
      }
    } finally {
      if (els.transferReceiveBtn) {
        els.transferReceiveBtn.disabled = false;
        els.transferReceiveBtn.textContent = 'Transfer & Restore';
      }
    }
  }

  function openEraseDataDialog() {
    if (!els.eraseDialog) return;
    if (els.eraseBackupPass) els.eraseBackupPass.value = '';
    if (els.eraseBackupStatus) {
      els.eraseBackupStatus.hidden = true;
      els.eraseBackupStatus.textContent = '';
      els.eraseBackupStatus.className = 'erase-backup-status';
    }
    if (els.eraseConfirmBtn) {
      els.eraseConfirmBtn.disabled = false;
      els.eraseConfirmBtn.textContent = 'Erase Everything';
    }
    els.eraseDialog.showModal();
  }

  async function handleEraseBackupClick(keyOnly) {
    const pass = (els.eraseBackupPass && els.eraseBackupPass.value) || '';
    const statusEl = els.eraseBackupStatus;
    if (statusEl) {
      statusEl.hidden = true;
      statusEl.className = 'erase-backup-status';
    }
    try {
      await downloadBackupWithOptionalPass({ keyOnly, passphrase: pass });
      if (statusEl) {
        statusEl.textContent = keyOnly
          ? '✓ Identity key backup saved (safe to erase)'
          : '✓ Full backup saved (safe to erase)';
        statusEl.classList.add('is-ok');
        statusEl.hidden = false;
      }
    } catch (err) {
      if (statusEl) {
        statusEl.textContent = (err && err.message) || 'Could not save backup.';
        statusEl.classList.add('is-err');
        statusEl.hidden = false;
      }
    }
  }

  function init(configHooks) {
    hooks = configHooks;
    els = {
      reminderTip: document.getElementById('backup-reminder-tip'),
      reminderText: document.getElementById('backup-reminder-text'),
      reminderSaveBtn: document.getElementById('backup-reminder-save-btn'),
      reminderCloseBtn: document.getElementById('backup-reminder-close-btn'),
      statusBadge: document.getElementById('backup-status-badge'),
      exportDialog: document.getElementById('backup-export-dialog'),
      exportForm: document.getElementById('backup-export-form'),
      exportPass: document.getElementById('backup-export-pass'),
      exportConfirm: document.getElementById('backup-export-confirm'),
      exportError: document.getElementById('backup-export-error'),
      exportCardBtn: document.getElementById('backup-export-card-btn'),
      exportCancelBtn: document.getElementById('backup-export-cancel-btn'),
      exportSubmitBtn: document.getElementById('backup-export-submit-btn'),
      unlockDialog: document.getElementById('backup-unlock-dialog'),
      unlockForm: document.getElementById('backup-unlock-form'),
      unlockPass: document.getElementById('backup-unlock-pass'),
      unlockError: document.getElementById('backup-unlock-error'),
      unlockCancelBtn: document.getElementById('backup-unlock-cancel-btn'),
      unlockSubmitBtn: document.getElementById('backup-unlock-submit-btn'),
      transferDialog: document.getElementById('device-transfer-dialog'),
      transferTabSend: document.getElementById('transfer-tab-send'),
      transferTabReceive: document.getElementById('transfer-tab-receive'),
      transferPanelSend: document.getElementById('transfer-panel-send'),
      transferPanelReceive: document.getElementById('transfer-panel-receive'),
      transferIncludeMedia: document.getElementById('transfer-include-media'),
      transferGenerateBtn: document.getElementById('transfer-generate-btn'),
      transferSendError: document.getElementById('transfer-send-error'),
      transferResultBox: document.getElementById('transfer-result-box'),
      transferQrBox: document.getElementById('transfer-qr-box'),
      transferCountdownText: document.getElementById('transfer-countdown-text'),
      transferCodeOutput: document.getElementById('transfer-code-output'),
      transferCopyLinkBtn: document.getElementById('transfer-copy-link-btn'),
      transferCopyCodeBtn: document.getElementById('transfer-copy-code-btn'),
      transferReceiveInput: document.getElementById('transfer-receive-input'),
      transferReceiveError: document.getElementById('transfer-receive-error'),
      transferReceiveBtn: document.getElementById('transfer-receive-btn'),
      transferCloseBtn: document.getElementById('device-transfer-close-btn'),
      eraseDialog: document.getElementById('erase-data-dialog'),
      eraseBackupPass: document.getElementById('erase-backup-pass'),
      eraseBackupKeyBtn: document.getElementById('erase-backup-key-btn'),
      eraseBackupAllBtn: document.getElementById('erase-backup-all-btn'),
      eraseBackupStatus: document.getElementById('erase-backup-status'),
      eraseCancelBtn: document.getElementById('erase-cancel-btn'),
      eraseConfirmBtn: document.getElementById('erase-confirm-btn'),
    };

    if (els.reminderSaveBtn) {
      els.reminderSaveBtn.addEventListener('click', () => openBackupExportDialog());
    }
    if (els.reminderCloseBtn) {
      els.reminderCloseBtn.addEventListener('click', () => snoozeBackupReminder());
    }
    if (els.exportForm) {
      els.exportForm.addEventListener('submit', handleExportSubmit);
    }
    if (els.exportCancelBtn && els.exportDialog) {
      els.exportCancelBtn.addEventListener('click', () => els.exportDialog.close());
    }
    if (els.exportCardBtn && els.exportDialog) {
      els.exportCardBtn.addEventListener('click', () => {
        els.exportDialog.close();
        openEmergencyKeyCard();
      });
    }
    if (els.unlockForm) {
      els.unlockForm.addEventListener('submit', handleUnlockSubmit);
    }
    if (els.unlockCancelBtn && els.unlockDialog) {
      els.unlockCancelBtn.addEventListener('click', () => {
        pendingEncryptedBackup = null;
        els.unlockDialog.close();
      });
    }
    if (els.transferTabSend) {
      els.transferTabSend.addEventListener('click', () => switchTransferTab('send'));
    }
    if (els.transferTabReceive) {
      els.transferTabReceive.addEventListener('click', () => switchTransferTab('receive'));
    }
    if (els.transferGenerateBtn) {
      els.transferGenerateBtn.addEventListener('click', handleGenerateDeviceTransfer);
    }
    if (els.transferCopyLinkBtn) {
      els.transferCopyLinkBtn.addEventListener('click', () => {
        if (!activeTransferUrl) return;
        hooks.copyMessage(activeTransferUrl);
        hooks.showToast('✓ Transfer link copied!');
      });
    }
    if (els.transferCopyCodeBtn) {
      els.transferCopyCodeBtn.addEventListener('click', () => {
        const code = (els.transferCodeOutput && els.transferCodeOutput.value) || '';
        if (!code) return;
        hooks.copyMessage(code);
        hooks.showToast('✓ Transfer code copied!');
      });
    }
    if (els.transferReceiveBtn) {
      els.transferReceiveBtn.addEventListener('click', handleReceiveDeviceTransfer);
    }
    if (els.transferCloseBtn && els.transferDialog) {
      els.transferCloseBtn.addEventListener('click', () => els.transferDialog.close());
    }
    if (els.transferDialog) {
      els.transferDialog.addEventListener('close', () => stopTransferCountdown());
    }
    if (els.eraseBackupKeyBtn) {
      els.eraseBackupKeyBtn.addEventListener('click', () => handleEraseBackupClick(true));
    }
    if (els.eraseBackupAllBtn) {
      els.eraseBackupAllBtn.addEventListener('click', () => handleEraseBackupClick(false));
    }
    if (els.eraseCancelBtn && els.eraseDialog) {
      els.eraseCancelBtn.addEventListener('click', () => els.eraseDialog.close());
    }
    if (els.eraseConfirmBtn && els.eraseDialog) {
      els.eraseConfirmBtn.addEventListener('click', async () => {
        els.eraseConfirmBtn.disabled = true;
        els.eraseConfirmBtn.textContent = 'Erasing…';
        els.eraseDialog.close();
        if (hooks && hooks.performEraseAllData) {
          await hooks.performEraseAllData();
        }
      });
    }
  }

  window.ThreadsBackup = {
    init,
    updateBackupReminder,
    markBackupSavedNow,
    clearBackupMeta,
    openBackupExportDialog,
    importAllData,
    openEmergencyKeyCard,
    openDeviceTransferDialog,
    openEraseDataDialog,
  };
})();
