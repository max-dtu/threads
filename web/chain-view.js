(() => {
  'use strict';

  // Pure UI view layer for verifiable chain status bar, banners, donor inbox, and ledger bar.
  // Only builds/updates DOM and invokes injected action callbacks.
  // Never calls persistState(), syncPushThread(), ensureIdentity(), showToast(), or window.confirm().

  function syncChainBarVisibility(els) {
    if (!els || !els.chainBar) return;
    const hasVisible =
      (els.vouchBanner && !els.vouchBanner.hidden) ||
      (els.readonlyBanner && !els.readonlyBanner.hidden) ||
      (els.blockedBanner && !els.blockedBanner.hidden) ||
      (els.donorInboxBox && !els.donorInboxBox.hidden) ||
      (els.ledgerSummaryBar && !els.ledgerSummaryBar.hidden) ||
      (els.techDetailsBox && !els.techDetailsBox.hidden);
    els.chainBar.hidden = !hasVisible;
  }

  function renderChainBar({
    els,
    thread,
    blocked = false,
    inbox = [],
    ledger = [],
    formatTime = (ts) => String(ts),
    formatFundNum = (n) => String(n),
    actions = {},
  }) {
    if (!els) return;
    if (els.blockedBanner) els.blockedBanner.hidden = !blocked;
    if (!thread || !thread.verifiable) {
      if (els.vouchBanner) els.vouchBanner.hidden = true;
      if (els.readonlyBanner) els.readonlyBanner.hidden = true;
      if (els.donorInboxBox) els.donorInboxBox.hidden = true;
      if (els.ledgerSummaryBar) els.ledgerSummaryBar.hidden = true;
      if (els.techDetailsBox) els.techDetailsBox.hidden = true;
      if (els.threadChainMenuGroup) els.threadChainMenuGroup.hidden = true;
      syncChainBarVisibility(els);
      return;
    }

    if (els.threadChainMenuGroup) els.threadChainMenuGroup.hidden = false;
    if (els.chainStatusPill) {
      els.chainStatusPill.classList.remove('is-broken');
      els.chainStatusPill.textContent = 'Verifying…';
    }
    if (els.chainMetaText) els.chainMetaText.textContent = '';

    if (els.vouchBanner) {
      if (thread.waliInvited && !thread.waliConfirmedByMe) {
        els.vouchBanner.hidden = false;
        els.vouchBannerText.textContent =
          '👨‍👩‍👧 You were invited for mutual family sign-off (Person ↔ Wali / Parent). Review this profile and tap "Confirm & Sign".';
        els.vouchBannerBtn.textContent = '✓ Confirm & Sign';
      } else if (thread.vouchInvited && !thread.vouchedByMe) {
        els.vouchBanner.hidden = false;
        const isIntroVouch = thread.listingCategory === 'intro';
        els.vouchBannerText.textContent = isIntroVouch
          ? '🛡️ Coordinator Verification Snapshot — Only Profile Card #1 & Family sign-off are shown (private messages between the 2 parties are never shared with you). Tap "Verify & List Profile" to approve.'
          : 'You were invited to vouch for this listing. Review the thread and tap "Vouch & Sign Off" to verify it on Browse.';
        els.vouchBannerBtn.textContent = isIntroVouch ? '✓ Verify & List Profile' : '✓ Vouch & Sign Off';
      } else if (thread.signInvited && !thread.signedByMe) {
        els.vouchBanner.hidden = false;
        els.vouchBannerText.textContent =
          '📝 You were invited to review & sign this contract. Review the terms and tap "Sign Agreement" to add your signature.';
        els.vouchBannerBtn.textContent = '✓ Sign Agreement';
      } else {
        els.vouchBanner.hidden = true;
      }
    }

    const isReadOnly = Boolean(thread.sync && thread.sync.readOnly);
    const isPublicListing = Boolean(thread.listedOnBoard || thread.listingCategory);
    const isIntroListing = thread.listingCategory === 'intro';
    if (els.inviteVoucherBtn) {
      const introNeedsCoordinator =
        isIntroListing &&
        thread.introMeta &&
        thread.introMeta.waliConfirmed &&
        !thread.introMeta.coordinatorConfirmed;
      els.inviteVoucherBtn.textContent = isIntroListing
        ? introNeedsCoordinator
          ? 'Invite Coordinator to Vouch'
          : 'Invite Wali / Family'
        : isPublicListing
          ? 'Invite Voucher'
          : 'Invite to Sign';
      els.inviteVoucherBtn.hidden = isReadOnly;
    }

    if (els.cosignBtn) els.cosignBtn.hidden = false;
    if (els.readonlyBanner) {
      const isBroadcastOwner = Boolean(thread.isBroadcast && !isReadOnly);
      const isBroadcastSub = Boolean(thread.isBroadcast && isReadOnly);
      const isCourse = Boolean(thread.listingCategory === 'course' || String(thread.listingId || '').startsWith('course-'));
      els.readonlyBanner.hidden = isCourse || (!isReadOnly && !isBroadcastOwner);
      if (els.readonlyBannerText) {
        if (isBroadcastSub) {
          els.readonlyBannerText.textContent =
            '📢 Broadcast Channel — read-only feed. Only the channel creator can post.';
        } else if (isBroadcastOwner) {
          els.readonlyBannerText.textContent =
            '📢 Broadcast Channel — only you can post here.';
        } else if (isReadOnly) {
          els.readonlyBannerText.textContent =
            '🔒 Read-only public record — messages you send here go privately to the creator\'s Donor Inbox (keeping the public chain clean & spam-free).';
        }
      }
      if (els.readonlyActionBtn) {
        if (isBroadcastOwner && actions.onShareBroadcastLink) {
          els.readonlyActionBtn.textContent = 'Copy Subscribe Link';
          els.readonlyActionBtn.hidden = false;
          els.readonlyActionBtn.onclick = () => actions.onShareBroadcastLink(thread);
        } else {
          els.readonlyActionBtn.hidden = true;
          els.readonlyActionBtn.onclick = null;
        }
      }
      if (els.readonlyQrBtn) {
        if (isBroadcastOwner && actions.onOpenBroadcastQr) {
          els.readonlyQrBtn.hidden = false;
          els.readonlyQrBtn.onclick = () => actions.onOpenBroadcastQr(thread);
        } else {
          els.readonlyQrBtn.hidden = true;
          els.readonlyQrBtn.onclick = null;
        }
      }
      if (els.readonlyDiscoverBtn) {
        if (isBroadcastOwner && actions.onToggleDiscoverChannel) {
          els.readonlyDiscoverBtn.textContent = thread.listedInDiscover ? '✓ On Browse (Unlist)' : 'Publish to Browse';
          els.readonlyDiscoverBtn.hidden = false;
          els.readonlyDiscoverBtn.onclick = () => actions.onToggleDiscoverChannel(thread);
        } else {
          els.readonlyDiscoverBtn.hidden = true;
          els.readonlyDiscoverBtn.onclick = null;
        }
      }
    }

    // Donor / Family Inbox (exclude silent reaction telemetry)
    const visibleInbox = Array.isArray(inbox) ? inbox.filter((x) => x && x.kind !== 'reaction') : [];
    if (els.donorInboxBox && els.donorInboxList && els.donorInboxSummary) {
      if (visibleInbox.length > 0) {
        els.donorInboxBox.hidden = false;
        els.donorInboxSummary.textContent = isIntroListing
          ? `📥 Incoming Family Inquiries (${visibleInbox.length})`
          : `📥 Incoming Donor Inquiries (${visibleInbox.length})`;
        els.donorInboxList.innerHTML = '';
        for (const item of visibleInbox) {
          const row = document.createElement('div');
          row.className = 'donor-inbox-item';
          const hdr = document.createElement('div');
          hdr.className = 'donor-inbox-meta';
          hdr.textContent = `${item.senderName || 'Donor'}${item.senderFp ? ` (${item.senderFp})` : ''} · ${formatTime(item.receivedAt || item.createdAt)}`;
          const body = document.createElement('div');
          body.className = 'donor-inbox-text';
          body.textContent = item.text;
          row.append(hdr, body);

          const isClaim = item.kind === 'donation_claim' && Number(item.amount) > 0;
          const claimRef = isClaim ? String(item.ref || '').trim().toUpperCase() : '';
          const claimCur = isClaim ? String(item.currency || 'USD').toUpperCase() : 'USD';
          if (isClaim) {
            const pill = document.createElement('div');
            pill.className = 'donor-claim-pill';
            pill.setAttribute('translate', 'no');
            pill.textContent = `💰 Claimed: +${formatFundNum(item.amount)} ${claimCur}${claimRef ? ` · ${claimRef}` : ''} (${item.method || 'Transfer'})`;
            row.appendChild(pill);
          }

          const actionsDiv = document.createElement('div');
          actionsDiv.className = 'donor-inbox-actions';

          if (isClaim) {
            const alreadyLogged = claimRef
              ? (thread.messages || []).some(
                  (m) =>
                    m &&
                    m.kind === 'ledger' &&
                    m.ledger &&
                    String(m.ledger.ref || '').trim().toUpperCase() === claimRef
                )
              : false;
            if (alreadyLogged) {
              const badge = document.createElement('span');
              badge.className = 'donor-claim-confirmed';
              badge.textContent = '✓ Logged in Ledger';
              actionsDiv.appendChild(badge);
            } else {
              const confirmBtn = document.createElement('button');
              confirmBtn.type = 'button';
              confirmBtn.className = 'btn btn-primary small-btn';
              confirmBtn.textContent = '✓ Confirm & Sign into Ledger';
              confirmBtn.addEventListener('click', () => {
                if (actions.onConfirmDonationClaim) {
                  actions.onConfirmDonationClaim(thread, item, confirmBtn);
                }
              });
              actionsDiv.appendChild(confirmBtn);
            }
          }

          if (item.senderFp && /^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/i.test(String(item.senderFp).trim())) {
            const replyBtn = document.createElement('button');
            replyBtn.type = 'button';
            replyBtn.className = 'btn btn-ghost small-btn';
            replyBtn.textContent = 'Reply Privately';
            replyBtn.addEventListener('click', () => {
              if (actions.onReplyPrivately) actions.onReplyPrivately(thread, item);
            });
            actionsDiv.appendChild(replyBtn);
          }

          if (actionsDiv.childNodes.length > 0) row.appendChild(actionsDiv);
          els.donorInboxList.appendChild(row);
        }
      } else {
        els.donorInboxBox.hidden = true;
      }
    }

    // Ledger Summary Bar
    if (els.ledgerSummaryBar) {
      els.ledgerSummaryBar.innerHTML = '';
      if (Array.isArray(ledger) && ledger.length > 0) {
        els.ledgerSummaryBar.hidden = false;
        for (const l of ledger) {
          const item = document.createElement('span');
          item.className = 'ledger-sum-item';
          const inEl = document.createElement('span');
          inEl.className = 'ledger-in-text';
          inEl.textContent = `In: +${l.totalIn.toFixed(2)} ${l.currency}`;
          const outEl = document.createElement('span');
          outEl.className = 'ledger-out-text';
          outEl.textContent = `Out: -${l.totalOut.toFixed(2)} ${l.currency}`;
          const balEl = document.createElement('span');
          balEl.textContent = `Bal: ${l.balance.toFixed(2)} ${l.currency}`;
          item.append(inEl, outEl, balEl);
          els.ledgerSummaryBar.appendChild(item);
        }
        const csvBtn = document.createElement('button');
        csvBtn.type = 'button';
        csvBtn.className = 'btn btn-ghost small-btn';
        csvBtn.textContent = 'Export CSV';
        csvBtn.title = 'Download verified ledger entries as CSV';
        csvBtn.addEventListener('click', () => {
          if (actions.onExportCsv) actions.onExportCsv(thread);
        });
        els.ledgerSummaryBar.appendChild(csvBtn);
      } else {
        els.ledgerSummaryBar.hidden = true;
      }

      // Status progression + Voucher finder + Unlist controls for live Browse listings
      if (thread.listedOnBoard && thread.deleteToken && !isReadOnly && thread.listingCategory !== 'intro') {
        els.ledgerSummaryBar.hidden = false;
        const st = thread.listingStatus || 'open';
        const hasCosign = (thread.messages || []).some((m) => m && m.kind === 'cosign');

        const stPill = document.createElement('span');
        stPill.className = `listing-status-pill is-${st}`;
        stPill.textContent = st === 'delivered' ? '✓ Delivered' : st === 'in_progress' ? '◐ In Progress' : '● Open';
        els.ledgerSummaryBar.appendChild(stPill);

        if (st === 'open') {
          const inProgBtn = document.createElement('button');
          inProgBtn.type = 'button';
          inProgBtn.className = 'btn btn-ghost small-btn';
          inProgBtn.textContent = 'Mark In Progress';
          inProgBtn.addEventListener('click', () => {
            if (actions.onAdvanceListingStatus) actions.onAdvanceListingStatus(thread, 'in_progress');
          });
          els.ledgerSummaryBar.appendChild(inProgBtn);

          if (!hasCosign) {
            const findVoucherBtn = document.createElement('button');
            findVoucherBtn.type = 'button';
            findVoucherBtn.className = 'btn btn-ghost small-btn';
            findVoucherBtn.textContent = 'Find a Voucher';
            findVoucherBtn.addEventListener('click', () => {
              if (actions.onOpenVouchersPicker) actions.onOpenVouchersPicker(thread);
            });
            els.ledgerSummaryBar.appendChild(findVoucherBtn);
          }

          const unlistBtn = document.createElement('button');
          unlistBtn.type = 'button';
          unlistBtn.className = 'btn btn-ghost small-btn';
          unlistBtn.style.color = 'var(--danger)';
          unlistBtn.textContent = 'Unlist from Browse';
          unlistBtn.title =
            'Only open listings can be unlisted — In Progress or Delivered donations stay public for audit transparency';
          unlistBtn.addEventListener('click', () => {
            if (actions.onUnlistBrowseListing) actions.onUnlistBrowseListing(thread);
          });
          els.ledgerSummaryBar.appendChild(unlistBtn);
        } else if (st === 'in_progress') {
          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'btn btn-primary small-btn';
          delBtn.textContent = '✓ Mark Delivered';
          delBtn.addEventListener('click', () => {
            if (actions.onAdvanceListingStatus) actions.onAdvanceListingStatus(thread, 'delivered');
          });
          els.ledgerSummaryBar.appendChild(delBtn);
        }
      }

      syncChainBarVisibility(els);

      // Family Introductions 2-step signing bar
      if (thread.listingCategory === 'intro' && thread.introMeta && !thread.coordinatorSnapshotOnly) {
        els.ledgerSummaryBar.hidden = false;

        if (thread.introMeta.waliConfirmed) {
          const waliChip = document.createElement('span');
          waliChip.className = 'trust-tier-badge is-trusted';
          waliChip.textContent = `✓ Wali signed: ${thread.introMeta.waliName}`;
          els.ledgerSummaryBar.appendChild(waliChip);
        } else {
          const waliBtn = document.createElement('button');
          waliBtn.type = 'button';
          waliBtn.className = 'intro-step-btn';
          waliBtn.textContent = 'Send to Wali to Sign';
          waliBtn.addEventListener('click', () => {
            if (actions.onInviteVoucher) actions.onInviteVoucher('wali');
          });
          els.ledgerSummaryBar.appendChild(waliBtn);
        }

        if (thread.introMeta.coordinatorConfirmed) {
          const coordChip = document.createElement('span');
          coordChip.className = 'trust-tier-badge is-trusted';
          coordChip.textContent = `✓ Voucher signed: ${thread.introMeta.coordinatorName}`;
          els.ledgerSummaryBar.appendChild(coordChip);
        } else {
          const vouchBtn = document.createElement('button');
          vouchBtn.type = 'button';
          vouchBtn.className = 'intro-step-btn';
          vouchBtn.textContent = 'Send to Voucher to Sign';
          vouchBtn.addEventListener('click', () => {
            if (actions.onInviteVoucher) actions.onInviteVoucher('voucher');
          });
          els.ledgerSummaryBar.appendChild(vouchBtn);
        }
      }
    } else {
      syncChainBarVisibility(els);
    }
  }

  function renderChainVerificationResult({
    els,
    thread,
    res,
    waitingProofLabel = 'Waiting for proof',
    verifiedOkLabel = '✓ Verified',
    error = false,
  }) {
    if (!els) return;
    if (error) {
      if (els.chainStatusPill) {
        els.chainStatusPill.classList.add('is-broken');
        els.chainStatusPill.textContent = 'Verification Error';
      }
      return;
    }

    const introsPill = els.introsVerifiedPill || document.getElementById('intros-verified-pill');
    if (res && res.valid) {
      const lastMsg = thread.messages[thread.messages.length - 1];
      const waitingForProof = lastMsg && lastMsg.kind === 'challenge';
      if (els.chainStatusPill) {
        els.chainStatusPill.classList.remove('is-broken', 'is-waiting');
        if (waitingForProof) {
          els.chainStatusPill.classList.add('is-waiting');
          els.chainStatusPill.textContent = waitingProofLabel;
        } else {
          els.chainStatusPill.textContent = verifiedOkLabel;
        }
      }
      if (introsPill && els.chainStatusPill) {
        introsPill.hidden = false;
        introsPill.classList.remove('is-broken');
        introsPill.textContent = els.chainStatusPill.textContent;
      }

      const anchors = thread.anchors || [];
      const btcAnchors = anchors.filter((a) => a.status === 'bitcoin_anchored');
      const anchorNote = btcAnchors.length
        ? ` · Bitcoin (${btcAnchors.length})`
        : anchors.length
          ? ' · Local timestamp'
          : '';
      const liveNote = thread.sync ? ' · Live E2EE Sync' : '';
      if (els.chainMetaText) {
        els.chainMetaText.textContent = `SHA-256: ${res.tipHash.slice(0, 14)}… · ${res.checkedNodes}${anchorNote}${liveNote}`;
      }

      if (els.participantsStrip) {
        els.participantsStrip.innerHTML = '';
        if (res.participants.length > 0) {
          els.participantsStrip.hidden = false;
          for (const p of res.participants) {
            const chip = document.createElement('span');
            chip.className = 'participant-chip';
            chip.title = `Verification ID: ${p.fingerprint}`;
            const strong = document.createElement('strong');
            strong.textContent = p.role ? `${p.name} (${p.role})` : p.name;
            const cnt = document.createTextNode(` · ${p.count}`);
            chip.append(strong, cnt);
            els.participantsStrip.appendChild(chip);
          }
        } else {
          els.participantsStrip.hidden = true;
        }
      }
    } else {
      if (els.chainStatusPill) {
        els.chainStatusPill.classList.remove('is-waiting');
        els.chainStatusPill.classList.add('is-broken');
        els.chainStatusPill.textContent = '⚠ Warning — Record was altered';
      }
      if (introsPill && els.chainStatusPill) {
        introsPill.hidden = false;
        introsPill.classList.add('is-broken');
        introsPill.textContent = els.chainStatusPill.textContent;
      }
      if (els.chainMetaText) {
        els.chainMetaText.textContent = (res && res.reason) || 'Integrity check failed';
      }
      if (els.participantsStrip) els.participantsStrip.hidden = true;
    }

    if (els.chainDetailsRow && els.ledgerSummaryBar) {
      els.chainDetailsRow.hidden = els.ledgerSummaryBar.hidden;
    }
  }

  window.ThreadsChainView = {
    syncChainBarVisibility,
    renderChainBar,
    renderChainVerificationResult,
  };
})();
