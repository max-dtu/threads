(() => {
  'use strict';

  // Pure UI view layer for Messages and Media Tabs.
  // Only builds DOM and invokes injected action callbacks.
  // Never calls persistState(), syncPushThread(), showToast(), or window.confirm().

  let nodeMenuDismissBound = false;
  let suppressNextOutsideClickUntil = 0;
  let suppressOutsideTarget = null;

  function hideAllOpenNodeMenus(except = null) {
    document.querySelectorAll('.docs-node-menu:popover-open').forEach((openMenu) => {
      if (openMenu !== except && openMenu.hidePopover) {
        try { openMenu.hidePopover(); } catch { /* ignore */ }
      }
    });
  }

  function ensureNodeMenuDismissListeners() {
    if (nodeMenuDismissBound) return;
    nodeMenuDismissBound = true;
    document.addEventListener('pointerdown', (ev) => {
      const openMenus = document.querySelectorAll('.docs-node-menu:popover-open');
      if (!openMenus.length) {
        suppressNextOutsideClickUntil = 0;
        suppressOutsideTarget = null;
        return;
      }
      if (ev.target && ev.target.closest && ev.target.closest('.docs-node-menu')) return;
      openMenus.forEach((m) => {
        if (m.hidePopover) {
          try { m.hidePopover(); } catch { /* ignore */ }
        }
      });
      suppressOutsideTarget = ev.target || null;
      suppressNextOutsideClickUntil = Date.now() + 350;
    }, true);
    document.addEventListener('click', (ev) => {
      if (Date.now() < suppressNextOutsideClickUntil && suppressOutsideTarget) {
        if (ev.target && ev.target.closest && ev.target.closest('.docs-node-menu')) return;
        const matchesTarget =
          ev.target === suppressOutsideTarget ||
          (ev.target &&
            typeof ev.target.contains === 'function' &&
            suppressOutsideTarget !== document.body &&
            suppressOutsideTarget !== document.documentElement &&
            ev.target.contains(suppressOutsideTarget));
        if (!matchesTarget) return;
        suppressNextOutsideClickUntil = 0;
        suppressOutsideTarget = null;
        ev.preventDefault();
        ev.stopPropagation();
        ev.stopImmediatePropagation();
      }
    }, true);
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') hideAllOpenNodeMenus();
    });
  }

  function openNodeMenuAt(pop, pos = {}) {
    if (!pop) return;
    ensureNodeMenuDismissListeners();
    hideAllOpenNodeMenus(pop);
    if (pos && pos.fromTouch) {
      const sel = window.getSelection ? window.getSelection() : null;
      if (sel && sel.rangeCount) {
        try { sel.removeAllRanges(); } catch { /* ignore */ }
      }
    }
    if (pop.showPopover && (!pop.matches || !pop.matches(':popover-open'))) {
      pop.showPopover();
    }
    const hasCoords = pos && Number.isFinite(pos.clientX) && Number.isFinite(pos.clientY) && (pos.clientX > 0 || pos.clientY > 0);
    if (hasCoords) {
      pop.style.position = 'fixed';
      pop.style.margin = '0';
      const menuW = pop.offsetWidth || 210;
      const menuH = pop.offsetHeight || 220;
      const maxLeft = Math.max(8, window.innerWidth - menuW - 8);
      const maxTop = Math.max(8, window.innerHeight - menuH - 8);
      let left;
      let top;
      if (pos.fromTouch) {
        left = Math.max(8, Math.min(maxLeft, Math.round(pos.clientX - menuW / 2)));
        const aboveTop = Math.round(pos.clientY - menuH - 16);
        const belowTop = Math.round(pos.clientY + 16);
        top = aboveTop >= 8 ? aboveTop : Math.max(8, Math.min(maxTop, belowTop));
      } else {
        left = Math.max(8, Math.min(maxLeft, Math.round(pos.clientX)));
        top = Math.max(8, Math.min(maxTop, Math.round(pos.clientY)));
      }
      pop.style.left = `${left}px`;
      pop.style.top = `${top}px`;
    } else {
      pop.style.position = '';
      pop.style.margin = '';
      pop.style.left = '';
      pop.style.top = '';
    }
  }

  function openNodeMenuForMessage(msgId, anchorEl) {
    if (!msgId) return;
    const row = document.querySelector(`.message-row[data-message-id="${CSS.escape(msgId)}"]`);
    const pop =
      (row && row.querySelector('.docs-node-menu')) ||
      document.querySelector(`.docs-node-menu[data-message-id="${CSS.escape(msgId)}"]`);
    if (!pop) return;
    if (pop.matches && pop.matches(':popover-open')) {
      if (pop.hidePopover) pop.hidePopover();
      return;
    }
    let origParent = null;
    let origNext = null;
    let anc = pop.parentElement;
    let insideHidden = false;
    while (anc && anc !== document.body) {
      if (getComputedStyle(anc).display === 'none') {
        insideHidden = true;
        break;
      }
      anc = anc.parentElement;
    }
    if (insideHidden && pop.parentNode) {
      origParent = pop.parentNode;
      origNext = pop.nextSibling;
      document.body.appendChild(pop);
      const restore = (ev) => {
        if (ev && ev.newState !== 'closed') return;
        pop.removeEventListener('toggle', restore);
        if (origParent && origParent.isConnected) {
          if (origNext && origNext.parentNode === origParent) {
            origParent.insertBefore(pop, origNext);
          } else {
            origParent.appendChild(pop);
          }
        }
      };
      pop.addEventListener('toggle', restore);
    }
    const rect = anchorEl && anchorEl.getBoundingClientRect ? anchorEl.getBoundingClientRect() : null;
    if (rect && (rect.width > 0 || rect.height > 0)) {
      openNodeMenuAt(pop, { clientX: Math.max(8, rect.right - 210), clientY: rect.bottom + 6, fromTouch: false });
      const menuW = pop.offsetWidth || 210;
      const maxLeft = Math.max(8, window.innerWidth - menuW - 8);
      pop.style.left = `${Math.max(8, Math.min(maxLeft, Math.round(rect.right - menuW)))}px`;
    } else {
      openNodeMenuAt(pop, {});
    }
  }

  function attachNodeContextGesture(bubble, pop) {
    if (!bubble || !pop) return;
    const interactiveSelector = '.message-text, .docs-node-menu, button, a, input, textarea, select, audio, video, mark.study-hl';
    let lpTimer = null;
    let lpFired = false;
    let suppressClickUntil = 0;
    let lpX = 0;
    let lpY = 0;
    const clearLp = () => {
      if (lpTimer) {
        clearTimeout(lpTimer);
        lpTimer = null;
      }
    };
    bubble.addEventListener('contextmenu', (ev) => {
      if (ev.target && ev.target.closest && ev.target.closest('.message-text, .docs-node-menu, input, textarea')) return;
      ev.preventDefault();
      ev.stopPropagation();
      clearLp();
      if (Date.now() < suppressClickUntil) return;
      openNodeMenuAt(pop, { clientX: ev.clientX, clientY: ev.clientY, fromTouch: false });
    });
    bubble.addEventListener('pointerdown', (ev) => {
      if (ev.pointerType !== 'touch' && ev.pointerType !== 'pen') return;
      if (ev.target && ev.target.closest && ev.target.closest(interactiveSelector)) return;
      clearLp();
      lpFired = false;
      lpX = ev.clientX;
      lpY = ev.clientY;
      lpTimer = setTimeout(() => {
        lpTimer = null;
        const sel = window.getSelection ? window.getSelection() : null;
        const hasSel = Boolean(sel && !sel.isCollapsed && String(sel).trim().length > 0);
        if (hasSel) return;
        lpFired = true;
        suppressClickUntil = Date.now() + 600;
        openNodeMenuAt(pop, { clientX: lpX, clientY: lpY, fromTouch: true });
      }, 480);
    });
    bubble.addEventListener('pointermove', (ev) => {
      if (!lpTimer) return;
      if (Math.hypot(ev.clientX - lpX, ev.clientY - lpY) > 10) clearLp();
    });
    bubble.addEventListener('pointerup', clearLp);
    bubble.addEventListener('pointercancel', clearLp);
    bubble.addEventListener('pointerleave', clearLp);
    bubble.addEventListener('click', (ev) => {
      if (lpFired || Date.now() < suppressClickUntil) {
        lpFired = false;
        suppressClickUntil = 0;
        ev.preventDefault();
        ev.stopPropagation();
        ev.stopImmediatePropagation();
      }
    }, true);
  }

  function createAttachmentElement(att, { renderedObjectUrls, onOpenLightbox, onEditDrawing } = {}) {
    const { formatBytes, formatDuration } = window.ThreadsDomain;
    const holder = document.createElement('div');
    holder.className = 'attachment-item';

    window.ThreadsStorage.getMediaBlob(att.id)
      .then((blob) => {
        if (!blob) {
          holder.textContent = `[Missing attachment: ${att.name}]`;
          return;
        }
        const url = URL.createObjectURL(blob);
        if (renderedObjectUrls) renderedObjectUrls.add(url);

        if (att.kind === 'image') {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'attachment-image-btn';
          btn.setAttribute('aria-label', `Preview ${att.name}`);
          const img = document.createElement('img');
          img.className = 'attachment-image';
          img.src = url;
          img.alt = att.name || 'Attached image';
          img.loading = 'lazy';
          btn.appendChild(img);
          btn.addEventListener('click', () => {
            if (onOpenLightbox) onOpenLightbox(url, att.name || 'Image');
          });
          if (att.drawingData && onEditDrawing) {
            const imgWrap = document.createElement('div');
            imgWrap.className = 'attachment-image-wrap';
            const editBtn = document.createElement('button');
            editBtn.type = 'button';
            editBtn.className = 'attachment-edit-drawing-btn';
            editBtn.textContent = '✎ Edit';
            editBtn.title = 'Edit drawing';
            editBtn.setAttribute('aria-label', 'Edit drawing');
            editBtn.addEventListener('click', (ev) => {
              ev.stopPropagation();
              onEditDrawing(att);
            });
            imgWrap.append(btn, editBtn);
            holder.appendChild(imgWrap);
          } else {
            holder.appendChild(btn);
          }
        } else if (att.kind === 'audio') {
          const wrap = document.createElement('div');
          wrap.className = 'attachment-audio-wrap';

          const label = document.createElement('div');
          label.className = 'attachment-audio-label';
          label.innerHTML =
            '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path></svg>';
          const titleSpan = document.createElement('span');
          titleSpan.textContent =
            att.duration !== undefined
              ? `Voice note · ${formatDuration(att.duration)}`
              : att.name || 'Audio';
          label.appendChild(titleSpan);

          const audio = document.createElement('audio');
          audio.className = 'attachment-audio';
          audio.controls = true;
          audio.preload = 'metadata';
          audio.src = url;

          wrap.append(label, audio);
          holder.appendChild(wrap);
        } else if (att.kind === 'video' || (att.mime && att.mime.startsWith('video/'))) {
          const video = document.createElement('video');
          video.className = 'attachment-video';
          video.controls = true;
          video.playsInline = true;
          video.preload = 'metadata';
          video.src = url;
          holder.appendChild(video);
        } else {
          const link = document.createElement('a');
          link.className = 'attachment-file';
          link.href = url;
          link.download = att.name || 'attachment';

          const icon = document.createElement('div');
          icon.className = 'attachment-file-icon';
          icon.innerHTML =
            '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>';

    const meta = document.createElement('div');
          meta.className = 'attachment-file-meta';
          const name = document.createElement('span');
          name.className = 'attachment-file-name';
          name.textContent = att.name || 'File';
          const size = document.createElement('span');
          size.className = 'attachment-file-size';
          size.textContent = formatBytes(att.size);
          meta.append(name, size);

          link.append(icon, meta);
          holder.appendChild(link);
        }
      })
      .catch(() => {
        holder.textContent = `[Could not load ${att.name}]`;
      });

    return holder;
  }

  // ---------- Message View Builders ----------
  function buildCosignRow(msg) {
    const { formatTime } = window.ThreadsDomain;
    const csRow = document.createElement('div');
    csRow.className = 'cosign-row';
    csRow.dataset.messageId = msg.id;
    const card = document.createElement('div');
    card.className = 'cosign-card';
    const rolePart = msg.author.role ? ` (${msg.author.role})` : '';
    const upToMatch = String(msg.text || '').match(/#(\d+)/);
    const upTo = upToMatch ? Number(upToMatch[1]) : Math.max(0, (msg.index || 1) - 1);
    const coversPart = upTo > 0 ? ` (covers up to #${upTo})` : '';
    card.title = `Verification ID: ${msg.author.fingerprint}`;
    card.textContent = `✓ Signed by ${msg.author.name}${rolePart}${coversPart} · ${formatTime(msg.createdAt)}`;
    csRow.appendChild(card);
    return csRow;
  }

  function buildChallengeRow(msg) {
    const { formatTime } = window.ThreadsDomain;
    const chRow = document.createElement('div');
    chRow.className = 'cosign-row';
    chRow.dataset.messageId = msg.id;
    const card = document.createElement('div');
    card.className = 'challenge-card';
    const strong = document.createElement('strong');
    strong.textContent = `Proof Requested · Entry #${msg.index}`;
    const span = document.createElement('span');
    const rolePart = msg.author.role ? ` (${msg.author.role})` : '';
    span.textContent = `${msg.text} — asked by ${msg.author.name}${rolePart} · ${formatTime(msg.createdAt)}`;
    card.append(strong, span);
    chRow.appendChild(card);
    return chRow;
  }

  function buildSystemMessageRow(thread, msg) {
    const { formatTime } = window.ThreadsDomain;
    const isCallLog = typeof msg.text === 'string' && msg.text.trim().startsWith('📞');
    const isCourse = thread.listingCategory === 'course';
    const isSkills = thread.listingCategory === 'skills';
    const isOther = thread.listingCategory === 'other' || thread.listingCategory === 'club';
    const isIntro = thread.listingCategory === 'intro';
    const browseHref = isIntro
      ? './intros.html'
      : isCourse
        ? './directory.html?tab=courses'
        : isSkills
          ? './directory.html?tab=teachers'
          : isOther
            ? './directory.html?tab=other'
            : './directory.html?tab=donations';

    const fbRow = document.createElement('div');
    fbRow.className = 'message-row is-other is-system-feedback';
    fbRow.dataset.messageId = msg.id;

    const fbBubble = document.createElement('div');
    fbBubble.className = 'message-bubble is-system-feedback';

    const fbAuthor = document.createElement('div');
    fbAuthor.className = 'message-author';
    fbAuthor.textContent = isCallLog
      ? 'Threads · Call'
      : isIntro
        ? 'Threads · Family Introductions'
        : 'Threads · Browse';

    const fbText = document.createElement('div');
    fbText.className = 'message-text';
    fbText.dir = /[\u0600-\u06FF]/.test(msg.text || '') ? 'rtl' : 'auto';
    fbText.textContent = msg.text;

    const fbActionWrap = document.createElement('div');
    fbActionWrap.className = 'system-feedback-actions';
    const fbLink = document.createElement('a');
    fbLink.className = 'system-feedback-link';
    fbLink.href = browseHref;
    fbLink.textContent = isIntro ? 'View in Family Introductions →' : 'View on Browse →';
    fbActionWrap.appendChild(fbLink);

    const fbMeta = document.createElement('div');
    fbMeta.className = 'message-meta';
    if (msg.index) {
      const nodeTag = document.createElement('span');
      nodeTag.textContent = `#${msg.index}`;
      nodeTag.title = `Entry hash: ${msg.nodeHash || ''}`;
      fbMeta.appendChild(nodeTag);
    }
    const fbTime = document.createElement('span');
    fbTime.textContent = formatTime(msg.createdAt);
    fbMeta.appendChild(fbTime);

    const isPendingNotice = typeof msg.text === 'string' && msg.text.trim().startsWith('⏳');
    const showBoardLink = !isCallLog && !isPendingNotice && (!isIntro || Boolean(thread.listedOnBoard));
    if (showBoardLink) {
      fbBubble.append(fbAuthor, fbText, fbActionWrap, fbMeta);
    } else {
      fbBubble.append(fbAuthor, fbText, fbMeta);
    }
    fbRow.appendChild(fbBubble);
    return fbRow;
  }

  function buildVotePanel(thread, msg, myFpLower, actions) {
    const vs = window.ThreadsChain.computeVoteSummary(msg, thread.quorumSize || 0);
    const myVote = vs.voters.find((v) => String(v.fingerprint || '').toLowerCase() === myFpLower);
    const myChoiceLower = myVote ? String(myVote.choice || '').toLowerCase() : '';
    const canVote = !(thread.sync && thread.sync.readOnly) && !thread.sealed;

    const votePanel = document.createElement('div');
    votePanel.className = 'vote-panel';

    if (vs.isYesNoAbstain) {
      const btnRow = document.createElement('div');
      btnRow.className = 'vote-btn-row';
      const defs = [
        ['Yes', `✓ Yes (${vs.yes})`, 'is-yes'],
        ['No', `✕ No (${vs.no})`, 'is-no'],
        ['Abstain', `○ Abstain (${vs.abstain})`, 'is-abstain'],
      ];
      for (const [choice, label, cls] of defs) {
        const isChosen = myChoiceLower === choice.toLowerCase();
        const vBtn = document.createElement('button');
        vBtn.type = 'button';
        vBtn.className = `vote-btn ${cls}${isChosen ? ' is-chosen' : ''}`;
        vBtn.disabled = !canVote;
        vBtn.setAttribute('aria-pressed', isChosen ? 'true' : 'false');
        vBtn.textContent = label;
        vBtn.addEventListener('click', () => {
          if (actions.onCastVote) actions.onCastVote(thread, msg.id, choice);
        });
        btnRow.appendChild(vBtn);
      }
      votePanel.appendChild(btnRow);

      if (vs.total > 0) {
        const bar = document.createElement('div');
        bar.className = 'vote-bar';
        if (vs.yes > 0) {
          const s = document.createElement('div');
          s.className = 'vote-bar-yes';
          s.style.width = `${(vs.yes / vs.total) * 100}%`;
          bar.appendChild(s);
        }
        if (vs.no > 0) {
          const s = document.createElement('div');
          s.className = 'vote-bar-no';
          s.style.width = `${(vs.no / vs.total) * 100}%`;
          bar.appendChild(s);
        }
        if (vs.abstain > 0) {
          const s = document.createElement('div');
          s.className = 'vote-bar-abstain';
          s.style.width = `${(vs.abstain / vs.total) * 100}%`;
          bar.appendChild(s);
        }
        votePanel.appendChild(bar);
      }
    } else {
      const customList = document.createElement('div');
      customList.className = 'vote-custom-list';
      for (const opt of vs.counts) {
        const isChosen = myChoiceLower === opt.label.toLowerCase();
        const optBtn = document.createElement('button');
        optBtn.type = 'button';
        optBtn.className = `vote-option-btn${isChosen ? ' is-chosen' : ''}`;
        optBtn.disabled = !canVote;
        optBtn.setAttribute('aria-pressed', isChosen ? 'true' : 'false');

        const fill = document.createElement('span');
        fill.className = 'vote-option-fill';
        fill.style.width = `${opt.pct}%`;
        fill.setAttribute('aria-hidden', 'true');

        const lbl = document.createElement('span');
        lbl.className = 'vote-option-label';
        lbl.setAttribute('translate', 'no');
        lbl.textContent = `${isChosen ? '✓ ' : ''}${opt.label}`;

        const stat = document.createElement('span');
        stat.className = 'vote-option-stat';
        stat.setAttribute('translate', 'no');
        stat.textContent = vs.total > 0 ? `${opt.count} (${opt.pct}%)` : '0';

        optBtn.append(fill, lbl, stat);
        optBtn.addEventListener('click', () => {
          if (actions.onCastVote) actions.onCastVote(thread, msg.id, opt.label);
        });
        customList.appendChild(optBtn);
      }
      votePanel.appendChild(customList);
    }

    const metaRow = document.createElement('div');
    metaRow.className = 'vote-meta-row';
    if (vs.quorumSize > 0) {
      const qBadge = document.createElement('span');
      qBadge.className = `vote-quorum-badge ${vs.quorumMet ? 'is-met' : 'is-pending'}`;
      qBadge.textContent = vs.quorumMet
        ? `✓ Quorum met (${vs.total}/${vs.quorumSize})`
        : `Quorum: ${vs.total}/${vs.quorumSize}`;
      metaRow.appendChild(qBadge);
    }
    if (canVote && !vs.quorumSize) {
      const qBtn = document.createElement('button');
      qBtn.type = 'button';
      qBtn.className = 'vote-quorum-btn';
      qBtn.textContent = 'Set Quorum';
      qBtn.addEventListener('click', () => {
        if (actions.onSetQuorum) actions.onSetQuorum(thread);
      });
      metaRow.appendChild(qBtn);
    }
    if (actions.onProjectPoll) {
      const projBtn = document.createElement('button');
      projBtn.type = 'button';
      projBtn.className = 'vote-quorum-btn vote-project-btn';
      projBtn.textContent = '📺 Project';
      projBtn.title = 'Open full-screen lecture hall poll view with QR code';
      projBtn.addEventListener('click', () => actions.onProjectPoll(thread, msg));
      metaRow.appendChild(projBtn);
    }
    if (actions.onExportPollCsv && vs.total > 0) {
      const csvBtn = document.createElement('button');
      csvBtn.type = 'button';
      csvBtn.className = 'vote-quorum-btn vote-csv-btn';
      csvBtn.textContent = '↓ CSV';
      csvBtn.title = 'Export votes / attendance as CSV';
      csvBtn.addEventListener('click', () => actions.onExportPollCsv(thread, msg));
      metaRow.appendChild(csvBtn);
    }
    if (metaRow.childNodes.length > 0) votePanel.appendChild(metaRow);

    if (vs.total > 0) {
      const roll = document.createElement('details');
      roll.className = 'vote-roll';
      const sum = document.createElement('summary');
      sum.textContent = `${vs.total} verified ${vs.total === 1 ? 'vote' : 'votes'}`;
      roll.appendChild(sum);
      for (const v of vs.voters) {
        const vr = document.createElement('div');
        vr.className = 'vote-roll-row';
        const who = document.createElement('span');
        who.setAttribute('translate', 'no');
        who.textContent = `${v.name} (${v.fingerprint})`;
        const tag = document.createElement('span');
        const lc = String(v.choice || '').toLowerCase();
        const pillCls =
          vs.isYesNoAbstain && (lc === 'yes' || lc === 'no' || lc === 'abstain')
            ? `is-${lc}`
            : 'is-custom';
        tag.className = `vote-choice-pill ${pillCls}`;
        tag.setAttribute('translate', 'no');
        tag.textContent = v.choice;
        const hashSpan = document.createElement('span');
        hashSpan.className = 'vote-hash-chip';
        hashSpan.setAttribute('translate', 'no');
        hashSpan.textContent = v.nodeHash ? `${v.nodeHash.slice(0, 8)}…` : '';
        vr.append(who, tag, hashSpan);
        roll.appendChild(vr);
      }
      votePanel.appendChild(roll);
    }

    return votePanel;
  }

  function buildKindBadge(msg) {
    if (!msg) return null;
    if (msg.kind === 'ledger' && msg.ledger) {
      const badge = document.createElement('div');
      const isOut = msg.ledger.direction === 'out';
      badge.className = `bubble-kind-badge ${isOut ? 'is-out' : 'is-in'}`;
      const sign = isOut ? '-' : '+';
      const refPart = msg.ledger.ref ? ` · ${msg.ledger.ref}` : '';
      badge.textContent = `💰 ${sign}${Number(msg.ledger.amount).toFixed(2)} ${msg.ledger.currency}${refPart}`;
      return badge;
    }
    if (msg.kind === 'decision') {
      const badge = document.createElement('div');
      badge.className = 'bubble-kind-badge is-decision';
      badge.textContent = '✓ Decision';
      return badge;
    }
    if (msg.kind === 'poll') {
      const badge = document.createElement('div');
      badge.className = 'bubble-kind-badge is-poll';
      badge.textContent = '🗳 Poll';
      return badge;
    }
    return null;
  }

  function getRenderedNodeText(msg, rawText) {
    let text = String(rawText || '');
    if (window.ThreadsDomain) {
      if (window.ThreadsDomain.parseReplyDirective) {
        text = window.ThreadsDomain.parseReplyDirective(text).cleanText;
      }
      if (window.ThreadsDomain.parseQuickReplies) {
        text = window.ThreadsDomain.parseQuickReplies(text).cleanText;
      }
      if (window.ThreadsDomain.stripBotCommandsDirective) {
        text = window.ThreadsDomain.stripBotCommandsDirective(text);
      }
    }
    if (msg && msg.kind === 'poll' && window.ThreadsChain && window.ThreadsChain.parsePollConfig) {
      return window.ThreadsChain.parsePollConfig(text).promptText;
    }
    return text;
  }

  function buildQuickReplyRow(thread, msg, actions = {}) {
    if (!thread || !msg || !window.ThreadsDomain || !window.ThreadsDomain.parseQuickReplies) return null;
    if ((thread.sync && thread.sync.readOnly) || thread.isBroadcast || typeof actions.onQuickReply !== 'function') {
      return null;
    }
    const { options } = window.ThreadsDomain.parseQuickReplies(msg.text || '');
    if (!options || options.length === 0) return null;
    const row = document.createElement('div');
    row.className = 'quick-reply-row';
    for (const opt of options) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quick-reply-btn';
      btn.setAttribute('translate', 'no');
      btn.textContent = opt;
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        actions.onQuickReply(thread, msg, opt);
      });
      row.appendChild(btn);
    }
    return row;
  }

  function buildMessageRow(thread, msg, msgIdx, ctx, actions) {
    const { formatTime } = window.ThreadsDomain;
    const {
      isGrouped,
      starredSet,
      signingIdentity,
      myFpLower,
      ownerFpLower,
      canEditVerifiable,
      showCollabRoles,
      splitNodeId,
      renderedObjectUrls,
    } = ctx;

    const row = document.createElement('div');
    row.className = 'message-row';
    if (isGrouped) row.classList.add('is-grouped');
    if (
      thread.verifiable &&
      msg.author &&
      signingIdentity &&
      msg.author.fingerprint !== signingIdentity.fingerprint
    ) {
      row.classList.add('is-other');
    }
    row.dataset.messageId = msg.id;

    // Single "⋮" (More) popover menu per node
    const eph =
      window.ThreadsDomain && window.ThreadsDomain.parseEphemeralMeta
        ? window.ThreadsDomain.parseEphemeralMeta(msg)
        : { viewOnce: false, expiresAt: 0, cleanText: msg.text || '' };
    const voCleared = Boolean(
      msg.viewOnceCleared ||
      (Array.isArray(thread.openedViewOnceIds) && thread.openedViewOnceIds.includes(msg.id))
    );
    const isStarred = starredSet.has(msg.id);
    const popId = `msg-more-menu-${msgIdx}`;
    const pop = document.createElement('div');
    pop.id = popId;
    pop.className = 'docs-node-menu';
    pop.dataset.messageId = msg.id;
    pop.setAttribute('popover', 'manual');
    pop.setAttribute('role', 'menu');

    const addItem = (label, fn, isDanger = false, extraClass = '') => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `dropdown-item${isDanger ? ' danger' : ''}${extraClass ? ` ${extraClass}` : ''}`;
      b.setAttribute('role', 'menuitem');
      b.textContent = label;
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (pop.hidePopover) pop.hidePopover();
        fn();
      });
      pop.appendChild(b);
    };

    if (!eph.viewOnce && actions.onFocusChapter) {
      addItem('📖 Chapter Mode', () => {
        actions.onFocusChapter(thread, msg);
      }, false, 'mobile-only-menu-item');
    }
    addItem(isStarred ? '☆ Unstar' : '★ Star', () => {
      if (actions.onToggleStar) actions.onToggleStar(thread, msg.id);
    });
    if (!eph.viewOnce && actions.onOpenStudyNote) {
      const studyEntry = actions.getStudyEntry ? actions.getStudyEntry(thread.id, msg.id) : null;
      const isRev = Boolean(studyEntry && studyEntry.status === 'review');
      const isMas = Boolean(studyEntry && studyEntry.status === 'mastered');
      addItem('📝 My Notebook', () => {
        actions.onOpenStudyNote(thread, msg.id);
      });
      if (actions.onToggleStudyStatus) {
        addItem(isRev ? '✓ Clear Review' : '🔖 Mark Needs Review', () => {
          actions.onToggleStudyStatus(thread, msg.id, 'review');
        });
        addItem(isMas ? '↩ Unmark Understood' : '✓ Mark Understood', () => {
          actions.onToggleStudyStatus(thread, msg.id, 'mastered');
        });
      }
    }
    if (!eph.viewOnce && msg.text) {
      if (actions.onReplyTo && !(thread.sync && thread.sync.readOnly) && !thread.isBroadcast) {
        addItem('↩ Reply', () => {
          actions.onReplyTo(thread, msg);
        });
      }
      addItem('Copy', () => {
        if (actions.onCopy) actions.onCopy(eph.cleanText || msg.text);
      });
      if (actions.onCopyForAi) {
        addItem('🤖 Copy for AI', () => {
          actions.onCopyForAi(thread, msg);
        });
      }
      if (thread.isBroadcast && actions.onShareBroadcastPost) {
        addItem('Share Post', () => {
          actions.onShareBroadcastPost(thread, msg);
        });
      }
      addItem('Share (.html)', () => {
        if (actions.onShareNode) actions.onShareNode(thread, msg);
      });
      if (actions.onExportMarkdown) {
        addItem('⬇ Download .md', () => {
          actions.onExportMarkdown(thread, msg);
        });
      }
      if (actions.onExportPdf) {
        addItem('🖨 Export PDF', () => {
          actions.onExportPdf(thread, msg);
        });
      }
      const canEditThisMsg =
        !thread.verifiable ||
        (window.ThreadsDomain && window.ThreadsDomain.canMemberEditNode
          ? window.ThreadsDomain.canMemberEditNode(thread, myFpLower, msg)
          : canEditVerifiable);
      if (canEditThisMsg) {
        addItem(thread.verifiable ? 'Edit (signed revision)' : 'Edit', () => {
          if (actions.onEdit) actions.onEdit(msg);
        });
      }
    }
    if (!thread.verifiable) {
      addItem('Delete', () => {
        if (actions.onDelete) actions.onDelete(msg.id);
      }, true);
    }

    // Bubble
    const bubble = document.createElement('article');
    bubble.className = 'message-bubble';
    if (pop.childElementCount > 0) {
      bubble.appendChild(pop);
      attachNodeContextGesture(bubble, pop);
    }

    const metaHeader = document.createElement('div');
    metaHeader.className = 'node-meta-header';

    const kindBadge = buildKindBadge(msg);
    if (kindBadge) metaHeader.appendChild(kindBadge);

    if (thread.verifiable && msg.author) {
      const msgAuthorFp = String(msg.author.fingerprint || '').toLowerCase();
      const authorNameStr = String(msg.author.name || '').trim();
      const isRawFp = /^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/i.test(authorNameStr);
      const aiMeta = window.ThreadsDomain && window.ThreadsDomain.parseAiAssistantRole
        ? window.ThreadsDomain.parseAiAssistantRole(msg.author.role)
        : { isAi: false, worksFor: '', badgeText: '' };
      const isAiAuthor = Boolean(aiMeta.isAi);
      const isMsgOwner = Boolean(showCollabRoles && msgAuthorFp && msgAuthorFp === ownerFpLower);
      const skipSoloRawFp = !showCollabRoles && isRawFp && !isAiAuthor;
      const skipGroupedRepeat = isGrouped && !kindBadge && !isAiAuthor;
      if (!skipSoloRawFp && !skipGroupedRepeat) {
        const authorRole = window.ThreadsDomain && window.ThreadsDomain.getMemberRole
          ? window.ThreadsDomain.getMemberRole(thread, msgAuthorFp)
          : (isMsgOwner ? 'owner' : 'member');
        const roleMeta = window.ThreadsDomain && window.ThreadsDomain.THREAD_ROLE_META
          ? window.ThreadsDomain.THREAD_ROLE_META[authorRole]
          : null;
        const roleLabelShort = roleMeta ? roleMeta.label : (isMsgOwner ? 'Owner' : 'Member');
        const roleTitleText = roleMeta
          ? `${roleMeta.fullLabel} — ${roleMeta.desc} (ID: ${msg.author.fingerprint})`
          : `Verification ID: ${msg.author.fingerprint}`;
        const rolePillClass = authorRole === 'owner'
          ? 'role-pill-owner'
          : `role-pill-collab is-${authorRole}`;
        if (showCollabRoles && msgAuthorFp && isRawFp) {
          const rolePill = document.createElement('span');
          rolePill.className = rolePillClass;
          rolePill.title = roleTitleText;
          rolePill.textContent = roleLabelShort;
          metaHeader.appendChild(rolePill);
          if (isAiAuthor) {
            const aiPill = document.createElement('span');
            aiPill.className = 'role-pill-ai';
            aiPill.title = `Signed AI agent role: ${msg.author.role}`;
            aiPill.textContent = aiMeta.badgeText || '🤖 AI';
            metaHeader.appendChild(aiPill);
          }
        } else {
          const authorLine = document.createElement('span');
          authorLine.className = 'message-author';
          authorLine.title = `Verification ID: ${msg.author.fingerprint}`;
          const authorName = document.createElement('span');
          const rawRole = String(msg.author.role || '').trim();
          const showRoleText = Boolean(
            rawRole &&
            !aiMeta.worksFor &&
            !(isAiAuthor && /^(?:ai|ai[-_\s]?agent|agent|bot|llm|assistant)$/i.test(rawRole))
          );
          authorName.textContent = showRoleText
            ? `${msg.author.name} · ${rawRole}`
            : msg.author.name;
          authorLine.appendChild(authorName);
          if (isAiAuthor) {
            const aiPill = document.createElement('span');
            aiPill.className = 'role-pill-ai';
            aiPill.title = `Signed AI agent role: ${rawRole}`;
            aiPill.textContent = aiMeta.badgeText || '🤖 AI';
            authorLine.appendChild(aiPill);
          }
          if (showCollabRoles && msgAuthorFp) {
            const rolePill = document.createElement('span');
            rolePill.className = rolePillClass;
            rolePill.title = roleTitleText;
            rolePill.textContent = roleLabelShort;
            authorLine.appendChild(rolePill);
          }
          metaHeader.appendChild(authorLine);
        }
      }
    }

    if (metaHeader.childElementCount > 0) bubble.appendChild(metaHeader);

    if (eph.viewOnce) {
      const voBtn = document.createElement(voCleared ? 'div' : 'button');
      if (!voCleared) voBtn.type = 'button';
      voBtn.className = voCleared ? 'view-once-pill is-opened' : 'view-once-pill is-sealed';
      const hasAtt = Array.isArray(msg.attachments) && msg.attachments.length > 0;
      voBtn.textContent = voCleared
        ? '👁 Opened · View-once message cleared'
        : hasAtt
          ? '👁 View-once photo · Tap to open'
          : '👁 View once · Tap to open';
      if (!voCleared) {
        voBtn.addEventListener('click', () => {
          if (actions.onOpenViewOnce) actions.onOpenViewOnce(thread, msg, eph);
        });
      }
      bubble.appendChild(voBtn);
    } else {
      if (Array.isArray(msg.attachments) && msg.attachments.length > 0) {
        const inlineText = String(eph.cleanText || msg.text || '');
        const nonInlineAtts = msg.attachments.filter(
          (att) => !att.inline && !inlineText.includes(`(media:${att.id})`)
        );
        if (nonInlineAtts.length > 0) {
          const attWrap = document.createElement('div');
          attWrap.className = 'message-attachments';
          for (const att of nonInlineAtts) {
            attWrap.appendChild(
              createAttachmentElement(att, {
                renderedObjectUrls,
                onOpenLightbox: actions.onOpenLightbox,
                onEditDrawing:
                  actions.onEditDrawing && !(thread.sync && thread.sync.readOnly)
                    ? (targetAtt) => actions.onEditDrawing(msg, targetAtt)
                    : null,
              })
            );
          }
          bubble.appendChild(attWrap);
        }
      }

      const renderedText = getRenderedNodeText(msg, eph.cleanText || '');
      if (renderedText) {
        const textEl = document.createElement('div');
        textEl.className = 'message-text';
        window.ThreadsUI.renderMarkdown(textEl, renderedText, { checklistKey: `${thread.id}:${msg.id}` });
        enhanceInlineDrawings(textEl, {
          attachments: Array.isArray(msg.attachments) ? msg.attachments : [],
          readOnly: Boolean(thread.sync && thread.sync.readOnly),
          onOpenLightbox: actions.onOpenLightbox,
          onEditDrawing: actions.onEditDrawing ? (targetAtt) => actions.onEditDrawing(msg, targetAtt) : null,
        });
        bubble.appendChild(textEl);
      }
    }

    if (
      thread.verifiable &&
      msg.kind === 'poll' &&
      window.ThreadsChain &&
      window.ThreadsChain.computeVoteSummary
    ) {
      bubble.appendChild(buildVotePanel(thread, msg, myFpLower, actions));
    }

    const qrRow = buildQuickReplyRow(thread, msg, actions);
    if (qrRow) bubble.appendChild(qrRow);

    const replies = Array.isArray(ctx && ctx.replies) ? ctx.replies : [];
    if (replies.length > 0) {
      const wrap = document.createElement('details');
      wrap.className = 'node-replies-wrap';
      wrap.addEventListener('click', (ev) => ev.stopPropagation());
      const toggle = document.createElement('summary');
      toggle.className = 'node-replies-toggle';
      toggle.textContent = `💬 ${replies.length} ${replies.length === 1 ? 'reply' : 'replies'}`;
      const drawer = document.createElement('div');
      drawer.className = 'node-replies-drawer';
      for (const rep of replies) {
        const item = document.createElement('div');
        item.className = 'node-reply-item';
        const head = document.createElement('div');
        head.className = 'node-reply-head';
        const who = document.createElement('strong');
        who.textContent = (rep.author && rep.author.name) || 'Reply';
        const when = document.createElement('span');
        when.textContent = formatTime(rep.createdAt);
        head.append(who, when);
        const body = document.createElement('div');
        body.className = 'node-reply-body message-text';
        window.ThreadsUI.renderMarkdown(body, getRenderedNodeText(rep, rep.text || ''));
        item.append(head, body);
        drawer.appendChild(item);
      }
      if (actions.onReplyTo && !(thread.sync && thread.sync.readOnly) && !thread.isBroadcast) {
        const replyBtn = document.createElement('button');
        replyBtn.type = 'button';
        replyBtn.className = 'node-reply-action';
        replyBtn.textContent = '↩ Reply in thread';
        replyBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          actions.onReplyTo(thread, msg);
        });
        drawer.appendChild(replyBtn);
      }
      wrap.append(toggle, drawer);
      bubble.appendChild(wrap);
    }

    if (
      (thread.isBroadcast || thread.isGroup) &&
      !eph.viewOnce &&
      actions.onReactMessage &&
      (msg.kind || 'message') === 'message'
    ) {
      const emojis = (window.ThreadsDomain && window.ThreadsDomain.REACTION_EMOJIS) || ['👍', '❤️', '🔥'];
      const counts = (thread.reactionCounts && thread.reactionCounts[msg.id]) || {};
      const myList = (thread.myReactions && Array.isArray(thread.myReactions[msg.id])) ? thread.myReactions[msg.id] : [];
      const senderMap = (thread.reactionSenders && thread.reactionSenders[msg.id]) || {};
      const reactRow = document.createElement('div');
      reactRow.className = 'msg-reactions-row';
      for (const emoji of emojis) {
        const isReacted = myList.includes(emoji);
        const rawCount = Number(counts[emoji]) || 0;
        const knownMe = Boolean(
          myFpLower && Array.isArray(senderMap[emoji]) && senderMap[emoji].includes(myFpLower)
        );
        const displayCount = rawCount + (isReacted && !knownMe ? 1 : 0);
        const rBtn = document.createElement('button');
        rBtn.type = 'button';
        rBtn.className = isReacted ? 'msg-reaction-btn is-reacted' : 'msg-reaction-btn';
        rBtn.setAttribute('aria-pressed', isReacted ? 'true' : 'false');
        rBtn.dataset.emoji = emoji;
        rBtn.textContent = displayCount > 0 ? `${emoji} ${displayCount}` : emoji;
        rBtn.addEventListener('click', () => actions.onReactMessage(thread, msg, emoji));
        reactRow.appendChild(rBtn);
      }
      bubble.appendChild(reactRow);
    }

    const meta = document.createElement('div');
    meta.className = 'message-meta';
    if (eph.expiresAt > 0 || Number(thread.disappearAfterMs) > 0) {
      const timerBadge = document.createElement('span');
      timerBadge.className = 'msg-timer-badge';
      timerBadge.title = eph.expiresAt > 0
        ? `Expires ${formatTime(eph.expiresAt)}`
        : 'Disappearing message';
      timerBadge.textContent = '⏱';
      meta.appendChild(timerBadge);
    }
    if (isStarred) {
      const starBadge = document.createElement('span');
      starBadge.className = 'msg-star-badge';
      starBadge.title = 'Starred';
      starBadge.textContent = '★';
      meta.appendChild(starBadge);
    }
    if (thread.verifiable && msg.index) {
      const nodeTag = document.createElement('span');
      nodeTag.textContent = `#${msg.index}`;
      nodeTag.title = `Entry hash: ${msg.nodeHash || ''}`;
      meta.appendChild(nodeTag);
    }
    if (msg.editedAt) {
      const edited = document.createElement('span');
      edited.textContent = msg.editedBy ? `edited by ${msg.editedBy}` : 'edited';
      if (msg.revisionCount) {
        edited.title = `${msg.revisionCount} signed ${msg.revisionCount === 1 ? 'revision' : 'revisions'} · ${formatTime(msg.editedAt)}`;
      }
      meta.appendChild(edited);
    }
    const timeEl = document.createElement('span');
    timeEl.textContent = formatTime(msg.createdAt);
    meta.appendChild(timeEl);

    if (msg.id === splitNodeId) row.classList.add('is-split-active');
    bubble.appendChild(meta);
    row.appendChild(bubble);
    return row;
  }

  function buildBacklinksBar(backlinks, onSelectThread) {
    const { getThreadDisplayTitle } = window.ThreadsDomain;
    const { h } = window.ThreadsUI;
    return h(
      'div',
      { className: 'backlinks-bar' },
      h('span', { className: 'backlinks-label' }, 'Mentioned in:'),
      ...backlinks.map((b) =>
        h(
          'button',
          {
            type: 'button',
            className: 'backlink-chip',
            onclick: () => {
              if (onSelectThread) onSelectThread(b.id);
            },
          },
          getThreadDisplayTitle(b)
        )
      )
    );
  }

  function renderMessages({
    container,
    thread,
    threads,
    signingIdentity,
    activeTagFilter = '',
    filterStarredOnly = false,
    studyAnnotations = null,
    studyFilter = 'all',
    splitNodeId = null,
    renderedObjectUrls,
    actions = {},
  }) {
    if (!container || !thread) return;
    const { formatDateLabel, findBacklinks } = window.ThreadsDomain;
    container.innerHTML = '';

    if (thread.messages.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'messages-empty';
      const strong = document.createElement('strong');
      strong.textContent = `Start "${thread.title}"`;
      const p = document.createElement('span');
      p.textContent = 'Send text, photos, files, or voice notes. Everything stays privately on this device.';
      empty.append(strong, p);
      container.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    let lastDateKey = null;
    let prevTs = 0;
    const displayMessages =
      thread.verifiable && window.ThreadsChain && window.ThreadsChain.resolveRevisions
        ? window.ThreadsChain.resolveRevisions(thread.messages)
        : thread.messages;
    const starredSet = new Set(Array.isArray(thread.starredIds) ? thread.starredIds : []);
    const tagNeedle = activeTagFilter ? activeTagFilter.toLowerCase() : '';
    const nowMs = Date.now();
    const isExpiredFn =
      window.ThreadsDomain && window.ThreadsDomain.isMessageExpired
        ? window.ThreadsDomain.isMessageExpired
        : () => false;
    const renderList = displayMessages.filter((m) => {
      if (isExpiredFn(m, thread, nowMs)) return false;
      if (filterStarredOnly && starredSet.size > 0 && !starredSet.has(m.id)) return false;
      if (tagNeedle && !String(m.text || '').toLowerCase().includes(tagNeedle)) return false;
      if (
        studyFilter &&
        studyFilter !== 'all' &&
        window.ThreadsDomain &&
        window.ThreadsDomain.matchesStudyFilter &&
        !window.ThreadsDomain.matchesStudyFilter(studyAnnotations && studyAnnotations[m.id], studyFilter)
      ) {
        return false;
      }
      return true;
    });
    if (renderList.length === 0 && displayMessages.length > 0 && studyFilter && studyFilter !== 'all') {
      const empty = document.createElement('div');
      empty.className = 'messages-empty';
      const strong = document.createElement('strong');
      strong.textContent =
        studyFilter === 'review'
          ? 'No slides marked Needs Review yet.'
          : studyFilter === 'mastered'
            ? 'No slides marked Understood yet.'
            : 'No highlighted or noted slides yet.';
      const p = document.createElement('span');
      p.textContent = 'Select text to highlight or add a private study note on any slide.';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-secondary small-btn';
      btn.style.marginTop = '8px';
      btn.textContent = 'Show all';
      btn.addEventListener('click', () => {
        if (actions.onClearStudyFilter) actions.onClearStudyFilter();
      });
      empty.append(strong, p, btn);
      container.appendChild(empty);
      return;
    }
    const myFpLower = (signingIdentity && signingIdentity.fingerprint ? signingIdentity.fingerprint : '').toLowerCase();
    const ownerFpLower = (
      thread.ownerFp ||
      (displayMessages[0] && displayMessages[0].author && displayMessages[0].author.fingerprint) ||
      ''
    ).toLowerCase();
    const isReadOnlyThread = Boolean(thread.sync && thread.sync.readOnly);
    const canEditVerifiable =
      thread.verifiable &&
      !isReadOnlyThread &&
      (thread.collabMode === 'edit' || (myFpLower && ownerFpLower && myFpLower === ownerFpLower));
    const showCollabRoles = Boolean(thread.verifiable && ownerFpLower && (thread.sync || thread.collabMode || thread.ownerFp));
    const grouped = window.ThreadsDomain && window.ThreadsDomain.groupThreadReplies
      ? window.ThreadsDomain.groupThreadReplies(renderList)
      : { topLevel: renderList, repliesByParentId: new Map() };
    const topLevelList = grouped.topLevel;
    const repliesByParentId = grouped.repliesByParentId;

    for (let msgIdx = 0; msgIdx < topLevelList.length; msgIdx += 1) {
      const msg = topLevelList[msgIdx];
      const dateObj = new Date(msg.createdAt);
      const dateKey = `${dateObj.getFullYear()}-${dateObj.getMonth()}-${dateObj.getDate()}`;

      if (dateKey !== lastDateKey) {
        const divider = document.createElement('div');
        divider.className = 'date-divider';
        const pill = document.createElement('span');
        pill.textContent = formatDateLabel(msg.createdAt);
        divider.appendChild(pill);
        fragment.appendChild(divider);
        lastDateKey = dateKey;
        prevTs = 0;
      }

      const isGrouped = prevTs > 0 && msg.createdAt - prevTs < 3 * 60 * 1000 && !thread.verifiable;
      prevTs = msg.createdAt;

      if (thread.verifiable && msg.kind === 'cosign' && msg.author) {
        fragment.appendChild(buildCosignRow(msg));
        continue;
      }

      if (thread.verifiable && msg.kind === 'challenge' && msg.author) {
        fragment.appendChild(buildChallengeRow(msg));
        continue;
      }

      if (thread.verifiable && msg.kind === 'system') {
        fragment.appendChild(buildSystemMessageRow(thread, msg));
        continue;
      }

      fragment.appendChild(
        buildMessageRow(
          thread,
          msg,
          msgIdx,
          {
            isGrouped,
            replies: repliesByParentId.get(msg.id) || [],
            starredSet,
            signingIdentity,
            myFpLower,
            ownerFpLower,
            canEditVerifiable,
            showCollabRoles,
            splitNodeId,
            renderedObjectUrls,
          },
          actions
        )
      );
    }

    container.appendChild(fragment);

    const backlinks = findBacklinks(threads, thread);
    if (backlinks.length > 0) {
      container.appendChild(buildBacklinksBar(backlinks, actions.onSelectThread));
    }
  }

  // ---------- Media Tab View Builders ----------
  function renderMediaEmpty(container, title, subtitle) {
    const empty = document.createElement('div');
    empty.className = 'media-empty';
    const strong = document.createElement('strong');
    strong.textContent = title;
    const span = document.createElement('span');
    span.textContent = subtitle;
    empty.append(strong, span);
    container.appendChild(empty);
  }

  function renderGalleryTab(container, thread, items, renderedObjectUrls, actions) {
    const { formatListTime } = window.ThreadsDomain;
    if (items.length === 0) {
      renderMediaEmpty(container, 'No photos yet', 'Paste, drop, or attach images in Messages to see them here.');
      return;
    }
    const grid = document.createElement('div');
    grid.className = 'gallery-grid';

    for (const item of items) {
      const card = document.createElement('div');
      card.className = 'gallery-card';

      const thumbBtn = document.createElement('button');
      thumbBtn.type = 'button';
      thumbBtn.className = 'gallery-thumb-btn';
      thumbBtn.setAttribute('aria-label', `Preview ${item.att.name}`);

      const img = document.createElement('img');
      img.className = 'gallery-thumb';
      img.alt = item.att.name || 'Photo';
      img.loading = 'lazy';
      thumbBtn.appendChild(img);

      const footer = document.createElement('div');
      footer.className = 'gallery-card-footer';
      const dateSpan = document.createElement('span');
      dateSpan.textContent = formatListTime(item.createdAt);
      const actionsWrap = document.createElement('div');
      actionsWrap.className = 'gallery-card-actions';
      const jumpBtn = document.createElement('button');
      jumpBtn.type = 'button';
      jumpBtn.className = 'gallery-jump-btn';
      jumpBtn.textContent = 'Jump';
      jumpBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (actions.onJumpToMessage) actions.onJumpToMessage(item.messageId);
      });
      actionsWrap.appendChild(jumpBtn);

      const canDeleteAtt = !thread.verifiable && !(thread.sync && thread.sync.readOnly);
      if (canDeleteAtt) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'gallery-del-btn';
        delBtn.setAttribute('aria-label', `Delete ${item.att.name || 'photo'}`);
        delBtn.title = 'Delete photo';
        delBtn.innerHTML =
          '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path></svg>';
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (actions.onDeleteGalleryAttachment) actions.onDeleteGalleryAttachment(thread, item);
        });
        actionsWrap.appendChild(delBtn);
      }

      footer.append(dateSpan, actionsWrap);
      card.append(thumbBtn, footer);
      grid.appendChild(card);

      window.ThreadsStorage.getMediaBlob(item.att.id)
        .then((blob) => {
          if (!blob) return;
          const url = URL.createObjectURL(blob);
          if (renderedObjectUrls) renderedObjectUrls.add(url);
          img.src = url;
          thumbBtn.addEventListener('click', () => {
            if (actions.onOpenLightbox) actions.onOpenLightbox(url, item.att.name || 'Photo');
          });
        })
        .catch(() => {});
    }

    container.appendChild(grid);
  }

  function renderDocumentsTab(container, items, renderedObjectUrls, actions) {
    const { formatBytes, formatDateLabel, formatTime } = window.ThreadsDomain;
    if (items.length === 0) {
      renderMediaEmpty(container, 'No documents yet', 'Attach PDFs, text files, or any document in Messages to see them here.');
      return;
    }
    const list = document.createElement('div');
    list.className = 'media-list';

    for (const item of items) {
      const card = document.createElement('div');
      card.className = 'media-row-card';

      const main = document.createElement('div');
      main.className = 'media-row-main';

      const icon = document.createElement('div');
      icon.className = 'media-row-icon';
      icon.innerHTML =
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>';

      const info = document.createElement('div');
      info.className = 'media-row-info';
      const name = document.createElement('div');
      name.className = 'media-row-name';
      name.textContent = item.att.name || 'Document';
    const meta = document.createElement('div');
      meta.className = 'media-row-meta';
      meta.textContent = `${formatBytes(item.att.size)} · ${formatDateLabel(item.createdAt)}, ${formatTime(item.createdAt)}`;
      info.append(name, meta);
      main.append(icon, info);

      const actionsWrap = document.createElement('div');
      actionsWrap.className = 'media-row-actions';

      const downloadLink = document.createElement('a');
      downloadLink.className = 'icon-btn';
      downloadLink.title = 'Download';
      downloadLink.setAttribute('aria-label', `Download ${item.att.name}`);
      downloadLink.download = item.att.name || 'document';
      downloadLink.innerHTML =
        '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>';

      const jumpBtn = document.createElement('button');
      jumpBtn.type = 'button';
      jumpBtn.className = 'jump-pill-btn';
      jumpBtn.textContent = 'Jump';
      jumpBtn.addEventListener('click', () => {
        if (actions.onJumpToMessage) actions.onJumpToMessage(item.messageId);
      });

      actionsWrap.append(downloadLink, jumpBtn);
      card.append(main, actionsWrap);
      list.appendChild(card);

      window.ThreadsStorage.getMediaBlob(item.att.id)
        .then((blob) => {
          if (!blob) return;
          const url = URL.createObjectURL(blob);
          if (renderedObjectUrls) renderedObjectUrls.add(url);
          downloadLink.href = url;
        })
        .catch(() => {});
    }

    container.appendChild(list);
  }

  function renderAudioTab(container, items, renderedObjectUrls, actions) {
    const { formatBytes, formatDuration, formatDateLabel, formatTime } = window.ThreadsDomain;
    if (items.length === 0) {
      renderMediaEmpty(container, 'No audio yet', 'Record a voice note or attach an audio file in Messages to see it here.');
      return;
    }
    const list = document.createElement('div');
    list.className = 'media-list';

    for (const item of items) {
      const card = document.createElement('div');
      card.className = 'media-row-card audio-card';

      const top = document.createElement('div');
      top.className = 'media-row-top';

      const main = document.createElement('div');
      main.className = 'media-row-main';

      const icon = document.createElement('div');
      icon.className = 'media-row-icon';
      icon.innerHTML =
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" y1="19" x2="12" y2="23"></line></svg>';

      const info = document.createElement('div');
      info.className = 'media-row-info';
      const name = document.createElement('div');
      name.className = 'media-row-name';
      name.textContent =
        item.att.duration !== undefined
          ? `Voice note (${formatDuration(item.att.duration)})`
          : item.att.name || 'Audio';
    const meta = document.createElement('div');
      meta.className = 'media-row-meta';
      meta.textContent = `${formatBytes(item.att.size)} · ${formatDateLabel(item.createdAt)}, ${formatTime(item.createdAt)}`;
      info.append(name, meta);
      main.append(icon, info);

      const actionsWrap = document.createElement('div');
      actionsWrap.className = 'media-row-actions';

      const downloadLink = document.createElement('a');
      downloadLink.className = 'icon-btn';
      downloadLink.title = 'Download audio';
      downloadLink.setAttribute('aria-label', `Download ${item.att.name}`);
      downloadLink.download = item.att.name || 'audio.webm';
      downloadLink.innerHTML =
        '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>';

      const jumpBtn = document.createElement('button');
      jumpBtn.type = 'button';
      jumpBtn.className = 'jump-pill-btn';
      jumpBtn.textContent = 'Jump';
      jumpBtn.addEventListener('click', () => {
        if (actions.onJumpToMessage) actions.onJumpToMessage(item.messageId);
      });

      actionsWrap.append(downloadLink, jumpBtn);
      top.append(main, actionsWrap);

      const audio = document.createElement('audio');
      audio.className = 'attachment-audio';
      audio.controls = true;
      audio.preload = 'metadata';

      card.append(top, audio);
      list.appendChild(card);

      window.ThreadsStorage.getMediaBlob(item.att.id)
        .then((blob) => {
          if (!blob) return;
          const url = URL.createObjectURL(blob);
          if (renderedObjectUrls) renderedObjectUrls.add(url);
          audio.src = url;
          downloadLink.href = url;
        })
        .catch(() => {});
    }

    container.appendChild(list);
  }

  function renderLinksTab(container, items, actions) {
    const { formatDateLabel, formatTime } = window.ThreadsDomain;
    if (items.length === 0) {
      renderMediaEmpty(container, 'No links yet', 'Any web link you share in Messages will be collected here automatically.');
      return;
    }
    const list = document.createElement('div');
    list.className = 'media-list';

    for (const item of items) {
      const card = document.createElement('div');
      card.className = 'media-row-card';

      const main = document.createElement('div');
      main.className = 'media-row-main';

      const icon = document.createElement('div');
      icon.className = 'media-row-icon';
      icon.innerHTML =
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>';

      const info = document.createElement('div');
      info.className = 'media-row-info';
      const link = document.createElement('a');
      link.className = 'media-row-name';
      link.href = item.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.style.color = 'var(--accent)';
      link.style.textDecoration = 'none';
      let hostLabel = item.url;
      try {
        hostLabel = new URL(item.url).hostname.replace(/^www\./, '');
      } catch {
        // keep full url
      }
      link.textContent = hostLabel;

    const meta = document.createElement('div');
      meta.className = 'media-row-meta';
      meta.textContent = `${item.url} · ${formatDateLabel(item.createdAt)}, ${formatTime(item.createdAt)}`;
      info.append(link, meta);
      main.append(icon, info);

      const actionsWrap = document.createElement('div');
      actionsWrap.className = 'media-row-actions';

      const openLink = document.createElement('a');
      openLink.className = 'jump-pill-btn';
      openLink.style.textDecoration = 'none';
      openLink.href = item.url;
      openLink.target = '_blank';
      openLink.rel = 'noopener noreferrer';
      openLink.textContent = 'Open ↗';

      const jumpBtn = document.createElement('button');
      jumpBtn.type = 'button';
      jumpBtn.className = 'jump-pill-btn';
      jumpBtn.textContent = 'Jump';
      jumpBtn.addEventListener('click', () => {
        if (actions.onJumpToMessage) actions.onJumpToMessage(item.messageId);
      });

      actionsWrap.append(openLink, jumpBtn);
      card.append(main, actionsWrap);
      list.appendChild(card);
    }

    container.appendChild(list);
  }

  function renderMediaTab({ container, thread, tab, renderedObjectUrls, actions = {} }) {
    if (!container || !thread) return;
    container.innerHTML = '';
    if (tab === 'ledger') {
      if (window.ThreadsFund) window.ThreadsFund.renderTab(thread);
      return;
    }
    const media = window.ThreadsDomain.collectThreadMedia(thread);
    if (tab === 'gallery') {
      renderGalleryTab(container, thread, media.gallery, renderedObjectUrls, actions);
    } else if (tab === 'documents') {
      renderDocumentsTab(container, media.documents, renderedObjectUrls, actions);
    } else if (tab === 'audio') {
      renderAudioTab(container, media.audio, renderedObjectUrls, actions);
    } else if (tab === 'links') {
      renderLinksTab(container, media.links, actions);
    }
  }

  function enhanceInlineDrawings(
    container,
    { attachments = [], readOnly = false, onEditDrawing = null, onOpenLightbox = null } = {}
  ) {
    if (!container || typeof container.querySelectorAll !== 'function') return;
    const imgs = container.querySelectorAll('img.md-img[data-media-id]');
    for (const img of imgs) {
      if (img.closest('.md-inline-media-wrap')) continue;
      const mediaId = img.dataset.mediaId;
      const att = Array.isArray(attachments)
        ? attachments.find((a) => a && a.id === mediaId)
        : null;
      const wrap = document.createElement('span');
      wrap.className = 'attachment-image-wrap md-inline-media-wrap';
      img.parentNode.insertBefore(wrap, img);
      wrap.appendChild(img);

      const canEdit = Boolean(!readOnly && att && att.drawingData && onEditDrawing);
      img.addEventListener('click', (ev) => {
        if (!onOpenLightbox || !img.src) return;
        ev.stopPropagation();
        onOpenLightbox(img.src, (att && att.name) || img.alt || 'Image', {
          editLabel: '✎ Edit',
          onEdit: canEdit ? () => onEditDrawing(att) : null,
        });
      });

      if (canEdit) {
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'attachment-edit-drawing-btn';
        editBtn.textContent = '✎ Edit';
        editBtn.title = 'Edit drawing';
        editBtn.setAttribute('aria-label', 'Edit drawing');
        editBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          onEditDrawing(att);
        });
        wrap.appendChild(editBtn);
      }
    }
  }

  function updateBubbleText(messagesListEl, msg, text, { readOnly = false, openLightbox = null, onEditDrawing = null } = {}) {
    if (!messagesListEl || !msg || !msg.id) return false;
    const bubbleText = messagesListEl.querySelector(
      `.message-row[data-message-id="${CSS.escape(msg.id)}"] .message-text`
    );
    if (!bubbleText) return false;
    bubbleText.replaceChildren();
    window.ThreadsUI.renderMarkdown(bubbleText, text);
    enhanceInlineDrawings(bubbleText, {
      attachments: Array.isArray(msg.attachments) ? msg.attachments : [],
      readOnly,
      onOpenLightbox: openLightbox,
      onEditDrawing: onEditDrawing ? (att) => onEditDrawing(msg, att) : null,
    });
    return true;
  }

  window.ThreadsMessageView = {
    createAttachmentElement,
    enhanceInlineDrawings,
    updateBubbleText,
    openNodeMenuForMessage,
    buildKindBadge,
    getRenderedNodeText,
    buildVotePanel,
    buildQuickReplyRow,
    renderMessages,
    renderMediaTab,
  };
})();
