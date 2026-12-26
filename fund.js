(() => {
  'use strict';

  // Native Fund / Ledger Tab module for verifiable threads
  let hooks = null;
  let fundTabFilter = 'all'; // 'all' | 'in' | 'out' | 'receipts'
  let fundTabHighlightRef = '';
  let fundGoalEditing = false;
  let fundClaimFormOpen = false;

  function formatNum(num) {
    const n = Number(num) || 0;
    return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }

  function resetState() {
    fundTabFilter = 'all';
    fundTabHighlightRef = '';
    fundGoalEditing = false;
    fundClaimFormOpen = false;
  }

  function renderTab(thread) {
    if (!hooks || !thread) return;
    const container = hooks.getContainer();
    if (!container) return;

    const summary = window.ThreadsChain.computeLedgerSummary(thread);
    const isWritable = !(thread.sync && thread.sync.readOnly) && !(thread.verifiable && thread.sealed);
    const ledgerEntries = (thread.messages || []).filter((m) => m && m.kind === 'ledger' && m.ledger);
    const goalCur = String(
      (thread.fundGoal && thread.fundGoal.currency) ||
        (summary[0] && summary[0].currency) ||
        'USD'
    ).toUpperCase();
    const goalAmt = Number(thread.fundGoal && thread.fundGoal.amount) || 0;
    const primary = summary.find((s) => s.currency === goalCur) || {
      currency: goalCur,
      totalIn: 0,
      totalOut: 0,
      balance: 0,
      count: 0,
    };
    const pct = goalAmt > 0 ? Math.min(100, Math.round((primary.totalIn / goalAmt) * 100)) : 0;

    const wrap = document.createElement('div');
    wrap.className = 'fund-tab-wrap';

    // Summary Card
    const sumCard = document.createElement('div');
    sumCard.className = 'fund-tab-summary';

    if (goalAmt > 0) {
      const pHead = document.createElement('div');
      pHead.className = 'fund-progress-head';
      const pLbl = document.createElement('span');
      pLbl.textContent = `Goal: ${formatNum(goalAmt)} ${goalCur} · ${ledgerEntries.length} ${ledgerEntries.length === 1 ? 'entry' : 'entries'}`;
      const pPct = document.createElement('span');
      pPct.className = 'fund-progress-pct';
      pPct.textContent = `${pct}%`;
      pHead.append(pLbl, pPct);

      const pTrack = document.createElement('div');
      pTrack.className = 'fund-progress-track';
      const pFill = document.createElement('div');
      pFill.className = 'fund-progress-fill';
      pFill.style.width = `${pct}%`;
      pTrack.appendChild(pFill);
      sumCard.append(pHead, pTrack);
    }

    const statsGrid = document.createElement('div');
    statsGrid.className = 'fund-stats-grid';
    const statDefs = [
      ['Raised', `+${formatNum(primary.totalIn)} ${goalCur}`, 'is-in'],
      ['Spent', `−${formatNum(primary.totalOut)} ${goalCur}`, 'is-out'],
      ['Balance in Hand', `${formatNum(primary.balance)} ${goalCur}`, ''],
    ];
    for (const [label, val, cls] of statDefs) {
      const box = document.createElement('div');
      box.className = 'fund-stat-box';
      const lblEl = document.createElement('div');
      lblEl.className = 'fund-stat-label';
      lblEl.textContent = label;
      const valEl = document.createElement('div');
      valEl.className = `fund-stat-value${cls ? ` ${cls}` : ''}`;
      valEl.setAttribute('translate', 'no');
      valEl.textContent = val;
      box.append(lblEl, valEl);
      statsGrid.appendChild(box);
    }
    sumCard.appendChild(statsGrid);

    if (summary.length > 1) {
      const curRow = document.createElement('div');
      curRow.className = 'fund-currency-pills';
      for (const s of summary) {
        const pill = document.createElement('span');
        pill.className = 'fund-currency-pill';
        pill.setAttribute('translate', 'no');
        pill.textContent = `${s.currency}: +${formatNum(s.totalIn)} / −${formatNum(s.totalOut)} (= ${formatNum(s.balance)})`;
        curRow.appendChild(pill);
      }
      sumCard.appendChild(curRow);
    }

    if (fundGoalEditing && isWritable) {
      const goalForm = document.createElement('form');
      goalForm.className = 'fund-goal-form';
      const amtInput = document.createElement('input');
      amtInput.type = 'number';
      amtInput.min = '0';
      amtInput.step = 'any';
      amtInput.className = 'fund-goal-input';
      amtInput.placeholder = 'Goal amount (e.g. 2500)';
      amtInput.value = goalAmt > 0 ? String(goalAmt) : '';

      const curSel = document.createElement('select');
      curSel.className = 'fund-goal-select';
      for (const code of ['USD', 'EUR', 'SYP', 'TRY', 'DKK']) {
        const opt = document.createElement('option');
        opt.value = code;
        opt.textContent = code;
        if (code === goalCur) opt.selected = true;
        curSel.appendChild(opt);
      }

      const saveBtn = document.createElement('button');
      saveBtn.type = 'submit';
      saveBtn.className = 'btn btn-primary small-btn';
      saveBtn.textContent = 'Save Goal';

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'btn btn-ghost small-btn';
      clearBtn.textContent = 'Clear';
      clearBtn.addEventListener('click', () => {
        delete thread.fundGoal;
        fundGoalEditing = false;
        hooks.persistState();
        if (thread.sync && !thread.sync.readOnly) hooks.syncPushThread(thread);
        hooks.onRerender(thread);
      });

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-ghost small-btn';
      cancelBtn.textContent = 'Cancel';
      cancelBtn.addEventListener('click', () => {
        fundGoalEditing = false;
        hooks.onRerender(thread);
      });

      goalForm.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const nextAmt = parseFloat(amtInput.value);
        if (Number.isFinite(nextAmt) && nextAmt > 0) {
          thread.fundGoal = { amount: nextAmt, currency: curSel.value };
        } else {
          delete thread.fundGoal;
        }
        fundGoalEditing = false;
        hooks.persistState();
        if (thread.sync && !thread.sync.readOnly) hooks.syncPushThread(thread);
        hooks.onRerender(thread);
      });
      goalForm.append(amtInput, curSel, saveBtn, clearBtn, cancelBtn);
      sumCard.appendChild(goalForm);
    }

    wrap.appendChild(sumCard);

    // Action Row
    const actionsRow = document.createElement('div');
    actionsRow.className = 'fund-tab-actions';

    if (isWritable) {
      const addInBtn = document.createElement('button');
      addInBtn.type = 'button';
      addInBtn.className = 'btn fund-btn-in small-btn';
      addInBtn.textContent = '+ Donation';
      addInBtn.addEventListener('click', () => hooks.onQuickLedger('in'));

      const addOutBtn = document.createElement('button');
      addOutBtn.type = 'button';
      addOutBtn.className = 'btn fund-btn-out small-btn';
      addOutBtn.textContent = '− Expense';
      addOutBtn.addEventListener('click', () => hooks.onQuickLedger('out'));

      const goalBtn = document.createElement('button');
      goalBtn.type = 'button';
      goalBtn.className = 'btn btn-ghost small-btn';
      goalBtn.textContent = goalAmt > 0 ? 'Edit Goal' : 'Set Goal';
      goalBtn.addEventListener('click', () => {
        fundGoalEditing = !fundGoalEditing;
        hooks.onRerender(thread);
      });

      actionsRow.append(addInBtn, addOutBtn, goalBtn);
    }

    const csvBtn = document.createElement('button');
    csvBtn.type = 'button';
    csvBtn.className = 'btn btn-ghost small-btn';
    csvBtn.textContent = 'Export CSV';
    csvBtn.addEventListener('click', () => {
      window.ThreadsUI.exportLedgerCsv(hooks.getThreadDisplayTitle(thread), thread.messages || []);
    });

    const certBtn = document.createElement('button');
    certBtn.type = 'button';
    certBtn.className = 'btn btn-ghost small-btn';
    certBtn.textContent = 'Audit Certificate';
    certBtn.addEventListener('click', () => hooks.handleOpenCertificate());

    const isReadOnlyFund = Boolean(thread.sync && thread.sync.readOnly && thread.sync.channelId && window.ThreadsSync);
    if (isReadOnlyFund) {
      const claimToggleBtn = document.createElement('button');
      claimToggleBtn.type = 'button';
      claimToggleBtn.className = 'btn fund-btn-in small-btn';
      claimToggleBtn.textContent = '+ I Donated';
      claimToggleBtn.addEventListener('click', () => {
        fundClaimFormOpen = !fundClaimFormOpen;
        hooks.onRerender(thread);
      });
      actionsRow.appendChild(claimToggleBtn);
    }

    actionsRow.append(csvBtn, certBtn);
    wrap.appendChild(actionsRow);

    if (isReadOnlyFund && fundClaimFormOpen) {
      const claimForm = document.createElement('form');
      claimForm.className = 'fund-claim-form';

      const grid = document.createElement('div');
      grid.className = 'fund-claim-grid';

      const amtInput = document.createElement('input');
      amtInput.type = 'number';
      amtInput.min = '0.01';
      amtInput.step = 'any';
      amtInput.required = true;
      amtInput.className = 'fund-goal-input';
      amtInput.placeholder = 'Amount sent (e.g. 200)';

      const curSel = document.createElement('select');
      curSel.className = 'fund-goal-select';
      for (const code of ['DKK', 'EUR', 'USD', 'SYP', 'TRY']) {
        const opt = document.createElement('option');
        opt.value = code;
        opt.textContent = code;
        if (code === goalCur) opt.selected = true;
        curSel.appendChild(opt);
      }

      const methodSel = document.createElement('select');
      methodSel.className = 'fund-goal-select';
      for (const m of ['MobilePay', 'Bank Transfer', 'Cash / Local Agent', 'PayPal', 'Other']) {
        const opt = document.createElement('option');
        opt.value = m;
        opt.textContent = m;
        methodSel.appendChild(opt);
      }

      const noteInput = document.createElement('input');
      noteInput.type = 'text';
      noteInput.maxLength = 240;
      noteInput.className = 'fund-goal-input';
      noteInput.placeholder = 'Optional note (e.g. Anonymous / receipt #)';

      grid.append(amtInput, curSel, methodSel, noteInput);

      const refRow = document.createElement('div');
      refRow.className = 'fund-claim-ref-row';
      const refInput = document.createElement('input');
      refInput.type = 'text';
      refInput.maxLength = 40;
      refInput.className = 'fund-goal-input';
      refInput.setAttribute('translate', 'no');
      refInput.value = window.ThreadsChain.generateRefCode();
      const copyRefBtn = document.createElement('button');
      copyRefBtn.type = 'button';
      copyRefBtn.className = 'btn btn-ghost small-btn';
      copyRefBtn.textContent = 'Copy Code';
      copyRefBtn.addEventListener('click', () => {
        hooks.copyMessage(refInput.value.trim());
        hooks.showToast(`✓ Copied ${refInput.value.trim()} — paste in your payment note`);
      });
      refRow.append(refInput, copyRefBtn);

      const claimActions = document.createElement('div');
      claimActions.className = 'fund-claim-actions';
      const cancelClaimBtn = document.createElement('button');
      cancelClaimBtn.type = 'button';
      cancelClaimBtn.className = 'btn btn-ghost small-btn';
      cancelClaimBtn.textContent = 'Cancel';
      cancelClaimBtn.addEventListener('click', () => {
        fundClaimFormOpen = false;
        hooks.onRerender(thread);
      });
      const submitClaimBtn = document.createElement('button');
      submitClaimBtn.type = 'submit';
      submitClaimBtn.className = 'btn btn-primary small-btn';
      submitClaimBtn.textContent = 'Submit Donation Claim';
      claimActions.append(cancelClaimBtn, submitClaimBtn);

      claimForm.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const amount = parseFloat(amtInput.value);
        if (!Number.isFinite(amount) || amount <= 0) {
          hooks.showToast('Enter a valid amount greater than 0.');
          return;
        }
        const ref = refInput.value.trim().toUpperCase() || window.ThreadsChain.generateRefCode();
        const currency = curSel.value || goalCur;
        const method = methodSel.value || 'MobilePay';
        const note = noteInput.value.trim();
        submitClaimBtn.disabled = true;
        try {
          const ident = await hooks.ensureIdentity();
          await window.ThreadsSync.sendInboxInquiry(thread, {
            kind: 'donation_claim',
            amount,
            currency,
            ref,
            method,
            note,
            text: `Donation claim: +${amount} ${currency} via ${method} (${ref})${note ? ` — ${note}` : ''}`,
            senderName: (ident && (ident.displayName || ident.fingerprint)) || 'Donor',
            senderFp: (ident && ident.fingerprint) || '',
            createdAt: Date.now(),
          });
          fundClaimFormOpen = false;
          fundTabHighlightRef = ref;
          hooks.showToast(`✓ Claim sent (${ref}) — once confirmed, verify ${ref} here!`, 4800);
          hooks.onRerender(thread);
        } catch (err) {
          hooks.showToast((err && err.message) || 'Could not send donation claim.');
        } finally {
          submitClaimBtn.disabled = false;
        }
      });

      claimForm.append(grid, refRow, claimActions);
      wrap.appendChild(claimForm);
    }

    // Anonymous Donor Code Lookup (REF-xxxx)
    const lookupBox = document.createElement('div');
    lookupBox.className = 'fund-lookup-box';
    const lookupRow = document.createElement('div');
    lookupRow.className = 'fund-lookup-row';
    const lookupInput = document.createElement('input');
    lookupInput.type = 'text';
    lookupInput.className = 'fund-lookup-input';
    lookupInput.placeholder = 'Verify donor code (e.g. REF-4821)';
    lookupInput.setAttribute('translate', 'no');
    lookupInput.value = fundTabHighlightRef;
    const lookupBtn = document.createElement('button');
    lookupBtn.type = 'button';
    lookupBtn.className = 'btn btn-ghost small-btn';
    lookupBtn.textContent = 'Verify';

    const lookupRes = document.createElement('div');
    lookupRes.className = 'fund-lookup-result';
    lookupRes.hidden = true;

    const updateLookupResult = (code) => {
      const clean = String(code || '').trim().toUpperCase();
      if (!clean) {
        lookupRes.hidden = true;
        return;
      }
      const match = ledgerEntries.find(
        (m) => String(m.ledger.ref || '').trim().toUpperCase() === clean
      );
      lookupRes.hidden = false;
      if (match) {
        const sign = match.ledger.direction === 'out' ? '−' : '+';
        lookupRes.className = 'fund-lookup-result is-found';
        lookupRes.textContent = `✓ Found in signed ledger: ${sign}${formatNum(match.ledger.amount)} ${String(match.ledger.currency || 'USD').toUpperCase()} (#${match.index} · ${hooks.formatDateLabel(match.createdAt)})`;
      } else {
        lookupRes.className = 'fund-lookup-result is-missing';
        lookupRes.textContent = `No ledger entry matching ${clean} was found in this thread.`;
      }
    };

    const runLookup = () => {
      fundTabHighlightRef = lookupInput.value.trim().toUpperCase();
      hooks.onRerender(thread);
    };
    lookupBtn.addEventListener('click', runLookup);
    lookupInput.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        runLookup();
      }
    });
    if (fundTabHighlightRef) updateLookupResult(fundTabHighlightRef);
    lookupRow.append(lookupInput, lookupBtn);
    lookupBox.append(lookupRow, lookupRes);
    wrap.appendChild(lookupBox);

    // Filter Pills
    const filterRow = document.createElement('div');
    filterRow.className = 'fund-filter-row';
    const filterDefs = [
      ['all', 'All'],
      ['in', 'Donations (+)'],
      ['out', 'Expenses (−)'],
      ['receipts', 'With Receipts'],
    ];
    for (const [key, label] of filterDefs) {
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = `fund-filter-pill${fundTabFilter === key ? ' is-active' : ''}`;
      pill.textContent = label;
      pill.addEventListener('click', () => {
        fundTabFilter = key;
        hooks.onRerender(thread);
      });
      filterRow.appendChild(pill);
    }
    wrap.appendChild(filterRow);

    // Ledger Entries List (newest first)
    const filtered = ledgerEntries
      .slice()
      .reverse()
      .filter((m) => {
        if (fundTabFilter === 'in') return m.ledger.direction !== 'out';
        if (fundTabFilter === 'out') return m.ledger.direction === 'out';
        if (fundTabFilter === 'receipts') {
          return Array.isArray(m.attachments) && m.attachments.some((a) => a && a.kind === 'image');
        }
        return true;
      });

    if (filtered.length === 0) {
      container.appendChild(wrap);
      const empty = document.createElement('div');
      empty.className = 'media-empty';
      const title = document.createElement('h4');
      title.textContent = 'No ledger entries yet';
      const sub = document.createElement('p');
      sub.textContent = isWritable
        ? 'Tap "+ Donation" or "− Expense" above to log a signed entry with an optional receipt photo.'
        : 'No signed donations or expenses have been recorded in this thread yet.';
      empty.append(title, sub);
      wrap.appendChild(empty);
      return;
    }

    const list = document.createElement('div');
    list.className = 'fund-entries-list';

    for (const msg of filtered) {
      const l = msg.ledger;
      const isOut = l.direction === 'out';
      const refCode = String(l.ref || '').trim();
      const isHl = fundTabHighlightRef && refCode && refCode.toUpperCase() === fundTabHighlightRef;
      const cur = String(l.currency || 'USD').toUpperCase();

      const card = document.createElement('article');
      card.className = `fund-entry-card${isOut ? ' is-out' : ''}${isHl ? ' is-highlight' : ''}`;

      const top = document.createElement('div');
      top.className = 'fund-entry-top';
      const amtEl = document.createElement('div');
      amtEl.className = `fund-entry-amount${isOut ? ' is-out' : ' is-in'}`;
      amtEl.setAttribute('translate', 'no');
      amtEl.textContent = `${isOut ? '−' : '+'}${formatNum(l.amount)} ${cur}`;
      const dateEl = document.createElement('span');
      dateEl.className = 'fund-entry-date';
      dateEl.textContent = `#${msg.index} · ${hooks.formatDateLabel(msg.createdAt)}, ${hooks.formatTime(msg.createdAt)}`;
      top.append(amtEl, dateEl);
      card.appendChild(top);

      if (msg.text) {
        const body = document.createElement('div');
        body.className = 'fund-entry-note';
        body.setAttribute('translate', 'no');
        body.textContent = msg.text;
        card.appendChild(body);
      }

      const imgAtts = (msg.attachments || []).filter((a) => a && a.kind === 'image');
      if (imgAtts.length > 0) {
        const thumbRow = document.createElement('div');
        thumbRow.className = 'fund-receipt-row';
        for (const att of imgAtts) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'fund-receipt-btn';
          btn.setAttribute('aria-label', `Preview ${att.name || 'receipt'}`);
          const img = document.createElement('img');
          img.className = 'fund-receipt-thumb';
          img.alt = att.name || 'Receipt';
          img.loading = 'lazy';
          btn.appendChild(img);
          thumbRow.appendChild(btn);

          window.ThreadsStorage.getMediaBlob(att.id)
            .then((blob) => {
              if (!blob) return;
              const url = URL.createObjectURL(blob);
              hooks.trackObjectUrl(url);
              img.src = url;
              btn.addEventListener('click', () => hooks.openLightbox(url, att.name || 'Receipt'));
            })
            .catch(() => {});
        }
        card.appendChild(thumbRow);
      }

      const meta = document.createElement('div');
      meta.className = 'fund-entry-meta';
      if (refCode) {
        const refChip = document.createElement('span');
        refChip.className = 'fund-ref-chip';
        refChip.setAttribute('translate', 'no');
        refChip.textContent = refCode;
        meta.appendChild(refChip);
      }
      if (msg.author && msg.author.name) {
        const authSpan = document.createElement('span');
        authSpan.setAttribute('translate', 'no');
        const fpShort = msg.author.fingerprint ? ` (${msg.author.fingerprint})` : '';
        authSpan.textContent = `${msg.author.name}${fpShort}`;
        meta.appendChild(authSpan);
      }
      if (msg.nodeHash) {
        const hashSpan = document.createElement('span');
        hashSpan.className = 'fund-hash-chip';
        hashSpan.setAttribute('translate', 'no');
        hashSpan.textContent = `${msg.nodeHash.slice(0, 10)}…`;
        meta.appendChild(hashSpan);
      }

      const metaBtns = document.createElement('div');
      metaBtns.className = 'fund-entry-meta-btns';
      if (!isOut && refCode) {
        const copyRecBtn = document.createElement('button');
        copyRecBtn.type = 'button';
        copyRecBtn.className = 'jump-pill-btn';
        copyRecBtn.textContent = 'Copy Receipt';
        copyRecBtn.addEventListener('click', () => {
          const shareMsg =
            `✓ Donation Recorded — ${hooks.getThreadDisplayTitle(thread)}\n` +
            `Amount: +${formatNum(l.amount)} ${cur}\n` +
            `Verification Code: ${refCode}\n` +
            (thread.publishedUrl ? `Check in ledger: ${thread.publishedUrl}` : '');
          hooks.copyMessage(shareMsg);
        });
        metaBtns.appendChild(copyRecBtn);
      }
      const jumpBtn = document.createElement('button');
      jumpBtn.type = 'button';
      jumpBtn.className = 'jump-pill-btn';
      jumpBtn.textContent = 'Jump';
      jumpBtn.addEventListener('click', () => hooks.jumpToMessage(msg.id));
      metaBtns.appendChild(jumpBtn);

      meta.appendChild(metaBtns);
      card.appendChild(meta);
      list.appendChild(card);
    }

    wrap.appendChild(list);
    container.appendChild(wrap);
  }

  function init(configHooks) {
    hooks = configHooks;
  }

  window.ThreadsFund = {
    init,
    resetState,
    formatNum,
    renderTab,
  };
})();
