(() => {
  'use strict';

  // Course Schedule & 3-Layer Reminder Controller:
  //   1. In-app "Next Up" banner + open-tab due reminder notifications
  //   2. Offline RFC 5545 .ics calendar export
  //   3. Zero-knowledge closed-app Web Push schedule sync + local PUSH_META_CACHE snapshot
  // Handles both Self-Paced and University / Scheduled course modes.
  // Strictly XSS-safe (createElement / textContent only).

  let deps = null;
  let reminderTimer = null;
  let modalWsId = null;

  function D() {
    return window.ThreadsCourseSchedule || window.ThreadsDomain || {};
  }

  function getState() {
    return deps.getState();
  }

  function getWorkspaces() {
    return deps.getWorkspaces();
  }

  function getWorkspaceById(wsId) {
    const list = getWorkspaces();
    return list.find((w) => w && w.id === wsId) || null;
  }

  function getWorkspaceThreads(wsId) {
    const state = getState();
    const list = getWorkspaces();
    if (window.ThreadsDomain && window.ThreadsDomain.filterThreadsByWorkspace) {
      return window.ThreadsDomain.filterThreadsByWorkspace(state.threads || [], wsId, list);
    }
    return (state.threads || []).filter(Boolean);
  }

  function formatShortDate(ms) {
    try {
      return new Date(ms).toLocaleString([], {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  }

  function formatDaysList(days) {
    const labels = D().DAY_LABELS_SHORT || ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return (Array.isArray(days) ? days : [])
      .map((d) => labels[d] || '')
      .filter(Boolean)
      .join(', ');
  }

  function iconForKind(kind, entryType) {
    if (entryType === 'deadline') {
      if (kind === 'exam') return '🎓';
      if (kind === 'project') return '🚀';
      return '⏰';
    }
    if (kind === 'lab') return '🧪';
    if (kind === 'ta_hours') return '🙋';
    if (kind === 'seminar') return '🗣️';
    return '📖';
  }

  function downloadIcsForWorkspace(ws) {
    if (!ws || !ws.studyPlan || !D().buildCourseScheduleIcs) return;
    const baseAppUrl = window.location.origin + window.location.pathname;
    const ics = D().buildCourseScheduleIcs({
      workspaceName: ws.name || 'Course',
      plan: ws.studyPlan,
      appUrl: baseAppUrl,
    });
    if (!ics) return;
    const slug = String(ws.name || 'course').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'course';
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}-schedule.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    deps.showToast('✓ Calendar (.ics) exported');
  }

  async function syncPushCaches() {
    if (!window.ThreadsPush || !D().buildLocalPushCacheSnapshot || !D().buildZeroKnowledgePushSchedulePayload) {
      return;
    }
    const state = getState();
    const list = getWorkspaces();
    try {
      const localSnap = D().buildLocalPushCacheSnapshot(list, state.threads || [], state.studyAnnotations || {});
      if (window.ThreadsPush.saveLocalStudyPushCache) {
        await window.ThreadsPush.saveLocalStudyPushCache(localSnap);
      }
      if (window.ThreadsPush.syncStudyPushSchedule) {
        const zkPayload = D().buildZeroKnowledgePushSchedulePayload(list);
        await window.ThreadsPush.syncStudyPushSchedule(zkPayload);
      }
    } catch {
      // non-fatal when offline
    }
  }

  async function markSelfPacedNodeDone(wsId, threadId, nodeId) {
    const state = getState();
    if (!threadId || !nodeId) return;
    if (!state.studyAnnotations || typeof state.studyAnnotations !== 'object') {
      state.studyAnnotations = {};
    }
    if (!state.studyAnnotations[threadId] || typeof state.studyAnnotations[threadId] !== 'object') {
      state.studyAnnotations[threadId] = {};
    }
    const prev = state.studyAnnotations[threadId][nodeId] || {};
    state.studyAnnotations[threadId][nodeId] = {
      highlights: Array.isArray(prev.highlights) ? prev.highlights : [],
      note: typeof prev.note === 'string' ? prev.note : '',
      status: 'mastered',
      updatedAt: Date.now(),
    };
    await deps.persistState();
    if (window.ThreadsStudyLayer && window.ThreadsStudyLayer.refresh) {
      window.ThreadsStudyLayer.refresh();
    }
    renderBanner(wsId);
    syncPushCaches();
    const prog = D().computeNextSelfPacedNode(getWorkspaceThreads(wsId), state.studyAnnotations);
    if (prog.completed) {
      deps.showToast('🎓 Course complete! Great work!');
    } else if (prog.next) {
      deps.showToast(`✓ Done! Up next: ${prog.next.nodeTitle}`);
    }
  }

  function renderBanner(preferredWsId = null) {
    const banner = document.getElementById('study-plan-banner');
    if (!banner || !deps) return;
    const state = getState();
    const list = getWorkspaces();
    const preferredWs = preferredWsId ? getWorkspaceById(preferredWsId) : null;
    const activeTh = state.activeThreadId
      ? (state.threads || []).find((t) => t && t.id === state.activeThreadId)
      : null;
    const thWs = activeTh && activeTh.workspaceId ? getWorkspaceById(activeTh.workspaceId) : null;
    const activeWs =
      (preferredWs && preferredWs.studyPlan && preferredWs.studyPlan.enabled ? preferredWs : null) ||
      (thWs && thWs.studyPlan && thWs.studyPlan.enabled ? thWs : null) ||
      (() => {
        const w = getWorkspaceById(state.activeWorkspaceId || 'personal');
        return w && w.studyPlan && w.studyPlan.enabled ? w : null;
      })() ||
      list.find((w) => w && w.studyPlan && w.studyPlan.enabled) ||
      null;
    const plan = activeWs && activeWs.studyPlan;
    if (!activeWs || !plan || !plan.enabled) {
      banner.hidden = true;
      banner.replaceChildren();
      return;
    }

    const wsThreads = getWorkspaceThreads(activeWs.id);
    const ann = state.studyAnnotations || {};
    const main = document.createElement('div');
    main.className = 'study-plan-banner-main';
    const actions = document.createElement('div');
    actions.className = 'study-plan-banner-actions';

    if (plan.mode === 'self_paced') {
      const prog = D().computeNextSelfPacedNode(wsThreads, ann);
      const text = document.createElement('span');
      text.className = 'study-plan-banner-text';
      if (prog.completed) {
        text.textContent = `🎓 Course complete! (${prog.done}/${prog.total})`;
        main.appendChild(text);
      } else if (prog.next) {
        text.textContent = `📚 Up next: ${prog.next.nodeTitle} (${prog.done}/${prog.total})`;
        main.appendChild(text);
        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.id = 'study-plan-open-btn';
        openBtn.className = 'btn btn-ghost small-btn';
        openBtn.textContent = 'Open';
        openBtn.addEventListener('click', () => {
          deps.selectThread(prog.next.threadId);
          if (prog.next.nodeId && deps.jumpToNode) deps.jumpToNode(prog.next.nodeId);
        });
        const doneBtn = document.createElement('button');
        doneBtn.type = 'button';
        doneBtn.id = 'study-plan-done-btn';
        doneBtn.className = 'btn btn-primary small-btn';
        doneBtn.textContent = '✓ Mark Done';
        doneBtn.addEventListener('click', () => {
          markSelfPacedNodeDone(activeWs.id, prog.next.threadId, prog.next.nodeId);
        });
        actions.append(openBtn, doneBtn);
      } else {
        text.textContent = `📚 Study plan active (${formatDaysList(plan.days)} · ${plan.time})`;
        main.appendChild(text);
      }
    } else if (plan.mode === 'scheduled') {
      const upcoming = D().computeUpcomingScheduledEvents(plan, wsThreads, ann).filter((ev) => !ev.completed);
      const nextEv = upcoming[0] || null;
      const text = document.createElement('span');
      text.className = 'study-plan-banner-text';
      if (nextEv) {
        const ico = iconForKind(nextEv.kind, nextEv.entryType);
        text.textContent = `${ico} Next: ${nextEv.title} · ${formatShortDate(nextEv.startAt)}${nextEv.location ? ` · ${nextEv.location}` : ''}`;
      } else {
        text.textContent = `📅 Course schedule active`;
      }
      main.appendChild(text);
      const icsBtn = document.createElement('button');
      icsBtn.type = 'button';
      icsBtn.className = 'btn btn-ghost small-btn';
      icsBtn.textContent = '.ics';
      icsBtn.title = 'Add schedule to Calendar (.ics)';
      icsBtn.addEventListener('click', () => downloadIcsForWorkspace(activeWs));
      actions.appendChild(icsBtn);
    }

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.id = 'study-plan-edit-btn';
    editBtn.className = 'icon-btn small';
    editBtn.title = 'Study Plan / Schedule';
    editBtn.setAttribute('aria-label', 'Study Plan / Schedule');
    editBtn.textContent = '📅';
    editBtn.addEventListener('click', () => openScheduleModal(activeWs.id, { isOnboarding: false }));
    actions.appendChild(editBtn);

    banner.replaceChildren(main, actions);
    banner.hidden = false;
  }

  function openScheduleModal(wsId, { isOnboarding = false, schedule = null } = {}) {
    const dialog = document.getElementById('course-schedule-dialog');
    const titleEl = document.getElementById('course-schedule-title');
    const bodyEl = document.getElementById('course-schedule-body');
    if (!dialog || !bodyEl) return;

    const ws = getWorkspaceById(wsId || getState().activeWorkspaceId || 'personal');
    if (!ws) return;
    modalWsId = ws.id;

    const existingPlan = ws.studyPlan || null;
    const effectiveSchedule = D().sanitizeCourseSchedule(schedule || (existingPlan && existingPlan.schedule)) || null;
    const mode = (existingPlan && existingPlan.mode) || (effectiveSchedule && effectiveSchedule.mode) || 'self_paced';

    if (titleEl) {
      titleEl.textContent = isOnboarding
        ? `🎉 You joined "${ws.name}"`
        : `📅 Study Plan — ${ws.name}`;
    }

    bodyEl.replaceChildren();

    const desc = document.createElement('p');
    desc.className = 'modal-desc';
    desc.textContent = mode === 'scheduled'
      ? 'Course timetable & deadlines. Turn on reminders so you never miss a lecture, TA lab, assignment, or exam.'
      : isOnboarding
        ? 'Which days do you want to study? Threads will remind you when your next lesson is waiting and advance automatically when you mark Done.'
        : 'Pick your study days and reminder time. Progress tracks your Understood / Done lessons automatically.';
    bodyEl.appendChild(desc);

    let selectedDays = new Set(
      (existingPlan && Array.isArray(existingPlan.days) && existingPlan.days.length > 0
        ? existingPlan.days
        : effectiveSchedule && Array.isArray(effectiveSchedule.suggestedDays)
          ? effectiveSchedule.suggestedDays
          : [1, 5])
    );
    let selectedTime = (existingPlan && existingPlan.time) || (effectiveSchedule && effectiveSchedule.defaultTime) || '18:00';
    let sessionLeadMin = existingPlan && Number.isFinite(Number(existingPlan.sessionLeadMin)) ? existingPlan.sessionLeadMin : 30;
    let deadlineRemindOn = !existingPlan || (Array.isArray(existingPlan.deadlineLeadHours) && existingPlan.deadlineLeadHours.length > 0);
    const completedSet = new Set(existingPlan && Array.isArray(existingPlan.completedDeadlineIds) ? existingPlan.completedDeadlineIds : []);

    let timeInput = null;
    let leadSelect = null;
    let dlCb = null;

    if (mode === 'self_paced') {
      const wsThreads = getWorkspaceThreads(ws.id);
      const prog = D().computeNextSelfPacedNode(wsThreads, getState().studyAnnotations || {});
      if (prog.total > 0) {
        const pLine = document.createElement('div');
        pLine.className = 'sched-progress-line';
        pLine.textContent = `Progress: ${prog.done} / ${prog.total} lessons done (${prog.percent}%)`;
        bodyEl.appendChild(pLine);
      }

      const daysLabel = document.createElement('label');
      daysLabel.className = 'field-label';
      daysLabel.textContent = 'Study days';
      bodyEl.appendChild(daysLabel);

      const dayRow = document.createElement('div');
      dayRow.className = 'sched-days-row';
      const labels = D().DAY_LABELS_SHORT || ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      for (const dayIdx of [1, 2, 3, 4, 5, 6, 0]) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `sched-day-btn${selectedDays.has(dayIdx) ? ' is-active' : ''}`;
        btn.dataset.schedDay = String(dayIdx);
        btn.textContent = labels[dayIdx];
        btn.setAttribute('aria-pressed', selectedDays.has(dayIdx) ? 'true' : 'false');
        btn.addEventListener('click', () => {
          if (selectedDays.has(dayIdx)) {
            if (selectedDays.size > 1) selectedDays.delete(dayIdx);
          } else {
            selectedDays.add(dayIdx);
          }
          const active = selectedDays.has(dayIdx);
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        dayRow.appendChild(btn);
      }
      bodyEl.appendChild(dayRow);

      const timeWrap = document.createElement('div');
      timeWrap.className = 'sched-time-row';
      const tLbl = document.createElement('label');
      tLbl.className = 'field-label';
      tLbl.setAttribute('for', 'course-sched-time');
      tLbl.textContent = 'Reminder time';
      timeInput = document.createElement('input');
      timeInput.id = 'course-sched-time';
      timeInput.type = 'time';
      timeInput.className = 'text-input';
      timeInput.style.width = '140px';
      timeInput.value = selectedTime;
      timeWrap.append(tLbl, timeInput);
      bodyEl.appendChild(timeWrap);
    } else if (mode === 'scheduled' && effectiveSchedule) {
      if ((effectiveSchedule.sessions || []).length > 0) {
        const sHead = document.createElement('div');
        sHead.className = 'field-label';
        sHead.textContent = 'Weekly Classes & Labs (TA Help)';
        bodyEl.appendChild(sHead);
        const sList = document.createElement('div');
        sList.className = 'sched-list';
        for (const ses of effectiveSchedule.sessions) {
          const row = document.createElement('div');
          row.className = 'sched-item-row';
          const left = document.createElement('span');
          left.textContent = `${iconForKind(ses.kind, 'session')} ${ses.title}`;
          const right = document.createElement('span');
          right.className = 'sched-item-meta';
          right.textContent = `${formatDaysList(ses.days)} · ${ses.time}${ses.location ? ` · ${ses.location}` : ''}`;
          row.append(left, right);
          sList.appendChild(row);
        }
        bodyEl.appendChild(sList);
      }

      if ((effectiveSchedule.deadlines || []).length > 0) {
        const dHead = document.createElement('div');
        dHead.className = 'field-label field-gap';
        dHead.textContent = 'Assignments, Project & Exam Dates';
        bodyEl.appendChild(dHead);
        const dList = document.createElement('div');
        dList.className = 'sched-list';
        for (const dl of effectiveSchedule.deadlines) {
          const row = document.createElement('label');
          row.className = 'sched-item-row sched-check-row';
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.checked = completedSet.has(dl.id);
          cb.addEventListener('change', () => {
            if (cb.checked) completedSet.add(dl.id);
            else completedSet.delete(dl.id);
          });
          const left = document.createElement('span');
          left.textContent = `${iconForKind(dl.kind, 'deadline')} ${dl.title}`;
          const right = document.createElement('span');
          right.className = 'sched-item-meta';
          right.textContent = `${formatShortDate(dl.dueAt)}${dl.location ? ` · ${dl.location}` : ''}`;
          row.append(cb, left, right);
          dList.appendChild(row);
        }
        bodyEl.appendChild(dList);
      }

      const optsRow = document.createElement('div');
      optsRow.className = 'sched-opts-row';
      const leadLbl = document.createElement('label');
      leadLbl.className = 'field-label';
      leadLbl.setAttribute('for', 'course-sched-lead');
      leadLbl.textContent = 'Remind before class/lab:';
      leadSelect = document.createElement('select');
      leadSelect.id = 'course-sched-lead';
      leadSelect.className = 'text-input';
      leadSelect.style.width = '140px';
      for (const [val, text] of [['0', 'Off'], ['15', '15 min before'], ['30', '30 min before'], ['60', '1 hour before']]) {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = text;
        if (Number(val) === Number(sessionLeadMin)) opt.selected = true;
        leadSelect.appendChild(opt);
      }
      optsRow.append(leadLbl, leadSelect);
      bodyEl.appendChild(optsRow);

      const dlToggle = document.createElement('label');
      dlToggle.className = 'ai-course-merge-row';
      dlCb = document.createElement('input');
      dlCb.type = 'checkbox';
      dlCb.checked = deadlineRemindOn;
      const dlText = document.createElement('span');
      dlText.textContent = 'Remind 24h & 2h before assignments, project & exam deadlines';
      dlToggle.append(dlCb, dlText);
      bodyEl.appendChild(dlToggle);
    }

    const privacyNote = document.createElement('p');
    privacyNote.className = 'field-hint';
    privacyNote.textContent = '🔒 Zero-knowledge: only numeric reminder times reach the relay. Course & lecture titles stay strictly on your device.';
    bodyEl.appendChild(privacyNote);

    const actions = document.createElement('div');
    actions.className = 'modal-actions feedback-actions';
    const leftActs = document.createElement('div');
    leftActs.className = 'feedback-actions-left';
    const icsBtn = document.createElement('button');
    icsBtn.type = 'button';
    icsBtn.id = 'course-sched-ics-btn';
    icsBtn.className = 'btn btn-ghost small-btn';
    icsBtn.textContent = '📅 Add to Calendar (.ics)';
    icsBtn.addEventListener('click', () => {
      const draftPlan = buildDraftPlan(true);
      downloadIcsForWorkspace({ ...ws, studyPlan: draftPlan });
    });
    leftActs.appendChild(icsBtn);
    if (existingPlan && existingPlan.enabled && !isOnboarding) {
      const offBtn = document.createElement('button');
      offBtn.type = 'button';
      offBtn.className = 'btn btn-ghost small-btn';
      offBtn.textContent = 'Turn Off';
      offBtn.addEventListener('click', async () => {
        const state = getState();
        const nextPlan = { ...existingPlan, enabled: false };
        state.workspaces = getWorkspaces().map((w) => (w && w.id === ws.id ? { ...w, studyPlan: nextPlan } : w));
        await deps.persistState();
        renderBanner();
        syncPushCaches();
        dialog.close();
        deps.showToast('Study reminders turned off');
      });
      leftActs.appendChild(offBtn);
    }

    const rightActs = document.createElement('div');
    rightActs.className = 'feedback-actions-right';
    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.id = 'course-sched-skip-btn';
    skipBtn.className = 'btn btn-ghost';
    skipBtn.textContent = isOnboarding ? 'Skip' : 'Cancel';
    skipBtn.addEventListener('click', () => dialog.close());

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.id = 'course-sched-save-btn';
    saveBtn.className = 'btn btn-primary';
    saveBtn.textContent = 'Save & Enable Reminders';

    const buildDraftPlan = (enabled) => D().sanitizeStudentStudyPlan({
      enabled,
      mode,
      days: Array.from(selectedDays).sort((a, b) => a - b),
      time: timeInput ? timeInput.value : selectedTime,
      tzOffsetMin: new Date().getTimezoneOffset(),
      sessionLeadMin: leadSelect ? Number(leadSelect.value) : sessionLeadMin,
      deadlineLeadHours: dlCb ? (dlCb.checked ? [24, 2] : []) : (deadlineRemindOn ? [24, 2] : []),
      lastNotifiedKeys: (existingPlan && existingPlan.lastNotifiedKeys) || [],
      completedDeadlineIds: Array.from(completedSet),
      schedule: effectiveSchedule,
    });

    saveBtn.addEventListener('click', async () => {
      const state = getState();
      const nextPlan = buildDraftPlan(true);
      state.workspaces = getWorkspaces().map((w) => (w && w.id === ws.id ? { ...w, studyPlan: nextPlan } : w));
      await deps.persistState();
      renderBanner(ws.id);
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
      }
      syncPushCaches();
      dialog.close();
      deps.showToast(
        mode === 'scheduled'
          ? '✓ Course schedule reminders enabled!'
          : `✓ Study plan saved (${formatDaysList(nextPlan.days)} · ${nextPlan.time})`
      );
    });

    rightActs.append(skipBtn, saveBtn);
    actions.append(leftActs, rightActs);
    bodyEl.appendChild(actions);

    if (!dialog.open) dialog.showModal();
  }

  async function checkDueReminders() {
    if (!deps || !D().findDueInAppReminders) return;
    const state = getState();
    const list = getWorkspaces();
    const due = D().findDueInAppReminders(list, state.threads || [], state.studyAnnotations || {});
    if (due.length === 0) return;

    for (const item of due) {
      const ws = list.find((w) => w && w.id === item.wsId);
      if (ws && ws.studyPlan) {
        const nextKeys = Array.isArray(ws.studyPlan.lastNotifiedKeys) ? ws.studyPlan.lastNotifiedKeys.slice(-59) : [];
        nextKeys.push(item.dedupeKey);
        ws.studyPlan.lastNotifiedKeys = nextKeys;
      }
      deps.showToast(`${item.title}: ${item.body}`, 6000);
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          const n = new Notification(item.title, {
            body: item.body,
            icon: './icon.svg',
            tag: `threads-study-${item.wsId}`,
          });
          n.onclick = () => {
            window.focus();
            if (item.threadId) deps.selectThread(item.threadId);
            n.close();
          };
        } catch {
          // ignore OS notification error
        }
      }
    }
    await deps.persistState();
  }

  function refresh() {
    renderBanner();
    syncPushCaches();
  }

  // ---------- Teacher Schedule Builder (inside Share Workspace tab) ----------
  function renderTeacherScheduleEditor(containerEl, initialSchedule = null) {
    if (!containerEl) return;
    containerEl.replaceChildren();
    const initSched = D().sanitizeCourseSchedule(initialSchedule);
    let mode = initSched ? initSched.mode : 'none';
    const selfDays = new Set(initSched && Array.isArray(initSched.suggestedDays) ? initSched.suggestedDays : [1, 5]);
    const selfTimeVal = (initSched && initSched.defaultTime) || '18:00';
    const sessions = initSched && Array.isArray(initSched.sessions) ? initSched.sessions.map((s) => ({ ...s })) : [];
    const deadlines = initSched && Array.isArray(initSched.deadlines) ? initSched.deadlines.map((d) => ({ ...d })) : [];

    const headRow = document.createElement('div');
    headRow.className = 'sched-teacher-head';
    const lbl = document.createElement('label');
    lbl.className = 'field-label';
    lbl.setAttribute('for', 'share-ws-schedule-mode');
    lbl.textContent = 'Course schedule & reminders (optional)';
    const modeSel = document.createElement('select');
    modeSel.id = 'share-ws-schedule-mode';
    modeSel.className = 'text-input';
    for (const [val, txt] of [
      ['none', 'None (regular workspace)'],
      ['self_paced', 'Self-Paced (students pick study days)'],
      ['scheduled', 'University / Scheduled (timetable & deadlines)'],
    ]) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = txt;
      if (val === mode) opt.selected = true;
      modeSel.appendChild(opt);
    }
    headRow.append(lbl, modeSel);
    containerEl.appendChild(headRow);

    const detailWrap = document.createElement('div');
    detailWrap.className = 'sched-teacher-details';
    containerEl.appendChild(detailWrap);

    const drawDetails = () => {
      detailWrap.replaceChildren();
      detailWrap.hidden = mode === 'none';
      if (mode === 'self_paced') {
        const row = document.createElement('div');
        row.className = 'sched-days-row';
        const labels = D().DAY_LABELS_SHORT || ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        for (const dayIdx of [1, 2, 3, 4, 5, 6, 0]) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `sched-day-btn${selfDays.has(dayIdx) ? ' is-active' : ''}`;
          btn.dataset.teacherDay = String(dayIdx);
          btn.textContent = labels[dayIdx];
          btn.addEventListener('click', () => {
            if (selfDays.has(dayIdx)) {
              if (selfDays.size > 1) selfDays.delete(dayIdx);
            } else {
              selfDays.add(dayIdx);
            }
            btn.classList.toggle('is-active', selfDays.has(dayIdx));
          });
          row.appendChild(btn);
        }
        const tInp = document.createElement('input');
        tInp.id = 'share-ws-self-time';
        tInp.type = 'time';
        tInp.className = 'text-input';
        tInp.style.width = '115px';
        tInp.value = selfTimeVal;
        detailWrap.append(row, tInp);
      } else if (mode === 'scheduled') {
        const sesList = document.createElement('div');
        sesList.className = 'sched-builder-list';
        const renderSessions = () => {
          sesList.replaceChildren();
          sessions.forEach((s, idx) => {
            const r = document.createElement('div');
            r.className = 'sched-builder-row';
            const kSel = document.createElement('select');
            kSel.className = 'text-input';
            for (const k of ['lecture', 'lab', 'ta_hours', 'seminar']) {
              const o = document.createElement('option');
              o.value = k;
              o.textContent = k.replace('_', ' ');
              if (s.kind === k) o.selected = true;
              kSel.appendChild(o);
            }
            kSel.addEventListener('change', () => { s.kind = kSel.value; });
            const titleInp = document.createElement('input');
            titleInp.className = 'text-input';
            titleInp.placeholder = 'e.g. Lecture';
            titleInp.value = s.title || '';
            titleInp.addEventListener('input', () => { s.title = titleInp.value; });
            const daySel = document.createElement('select');
            daySel.className = 'text-input';
            const dLabels = D().DAY_LABELS_SHORT || ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
            for (const d of [1, 2, 3, 4, 5, 6, 0]) {
              const o = document.createElement('option');
              o.value = String(d);
              o.textContent = dLabels[d];
              if ((s.days && s.days[0]) === d) o.selected = true;
              daySel.appendChild(o);
            }
            daySel.addEventListener('change', () => { s.days = [Number(daySel.value)]; });
            const tInp = document.createElement('input');
            tInp.type = 'time';
            tInp.className = 'text-input';
            tInp.value = s.time || '10:00';
            tInp.addEventListener('input', () => { s.time = tInp.value; });
            const locInp = document.createElement('input');
            locInp.className = 'text-input';
            locInp.placeholder = 'Room / TA';
            locInp.value = s.location || '';
            locInp.addEventListener('input', () => { s.location = locInp.value; });
            const rm = document.createElement('button');
            rm.type = 'button';
            rm.className = 'icon-btn small';
            rm.textContent = '✕';
            rm.addEventListener('click', () => { sessions.splice(idx, 1); renderSessions(); });
            r.append(kSel, titleInp, daySel, tInp, locInp, rm);
            sesList.appendChild(r);
          });
        };
        const addSesBtn = document.createElement('button');
        addSesBtn.type = 'button';
        addSesBtn.className = 'btn btn-ghost small-btn';
        addSesBtn.textContent = '+ Weekly Class / Lab';
        addSesBtn.addEventListener('click', () => {
          sessions.push({ id: `ses_${Date.now().toString(36)}_${sessions.length}`, kind: 'lecture', title: '', days: [1], time: '10:00', durationMin: 90, location: '' });
          renderSessions();
        });
        renderSessions();

        const dlList = document.createElement('div');
        dlList.className = 'sched-builder-list';
        const renderDeadlines = () => {
          dlList.replaceChildren();
          deadlines.forEach((d, idx) => {
            const r = document.createElement('div');
            r.className = 'sched-builder-row';
            const kSel = document.createElement('select');
            kSel.className = 'text-input';
            for (const k of ['assignment', 'project', 'exam', 'quiz']) {
              const o = document.createElement('option');
              o.value = k;
              o.textContent = k;
              if (d.kind === k) o.selected = true;
              kSel.appendChild(o);
            }
            kSel.addEventListener('change', () => { d.kind = kSel.value; });
            const titleInp = document.createElement('input');
            titleInp.className = 'text-input';
            titleInp.placeholder = 'e.g. Lab 1 Due / Exam';
            titleInp.value = d.title || '';
            titleInp.addEventListener('input', () => { d.title = titleInp.value; });
            const dtInp = document.createElement('input');
            dtInp.type = 'datetime-local';
            dtInp.className = 'text-input';
            if (d.dueAt) {
              const dt = new Date(d.dueAt);
              const pad = (n) => String(n).padStart(2, '0');
              dtInp.value = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
            }
            dtInp.addEventListener('input', () => { d.dueAt = dtInp.value ? Date.parse(dtInp.value) : 0; });
            const rm = document.createElement('button');
            rm.type = 'button';
            rm.className = 'icon-btn small';
            rm.textContent = '✕';
            rm.addEventListener('click', () => { deadlines.splice(idx, 1); renderDeadlines(); });
            r.append(kSel, titleInp, dtInp, rm);
            dlList.appendChild(r);
          });
        };
        const addDlBtn = document.createElement('button');
        addDlBtn.type = 'button';
        addDlBtn.className = 'btn btn-ghost small-btn';
        addDlBtn.textContent = '+ Deadline / Exam';
        addDlBtn.addEventListener('click', () => {
          deadlines.push({ id: `due_${Date.now().toString(36)}_${deadlines.length}`, kind: 'assignment', title: '', dueAt: Date.now() + 7 * 86400000 });
          renderDeadlines();
        });
        renderDeadlines();

        const btnRow = document.createElement('div');
        btnRow.className = 'sched-builder-actions';
        btnRow.append(addSesBtn, addDlBtn);
        detailWrap.append(sesList, dlList, btnRow);
      }
    };

    modeSel.addEventListener('change', () => {
      mode = modeSel.value;
      drawDetails();
    });
    drawDetails();

    containerEl._readSchedule = () => {
      if (mode === 'none') return null;
      if (mode === 'self_paced') {
        const tEl = containerEl.querySelector('#share-ws-self-time');
        return D().sanitizeCourseSchedule({
          mode: 'self_paced',
          suggestedDays: Array.from(selfDays).sort((a, b) => a - b),
          defaultTime: (tEl && tEl.value) || selfTimeVal,
        });
      }
      return D().sanitizeCourseSchedule({
        mode: 'scheduled',
        sessions,
        deadlines,
      });
    };
  }

  function readTeacherScheduleEditor(containerEl) {
    if (!containerEl || typeof containerEl._readSchedule !== 'function') return null;
    return containerEl._readSchedule();
  }

  function init(config) {
    deps = config;
    if (reminderTimer) clearInterval(reminderTimer);
    setTimeout(() => { checkDueReminders().catch(() => {}); }, 2500);
    reminderTimer = setInterval(() => { checkDueReminders().catch(() => {}); }, 60000);
  }

  window.ThreadsScheduleController = {
    init,
    refresh,
    renderBanner,
    openScheduleModal,
    downloadIcsForWorkspace,
    syncPushCaches,
    checkDueReminders,
    renderTeacherScheduleEditor,
    readTeacherScheduleEditor,
  };
})();
