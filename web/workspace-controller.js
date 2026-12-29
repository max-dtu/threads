(() => {
  'use strict';

  // Workspace Switcher, CRUD, Notebook Key Scoping & Move-to-Workspace Dialog Controller.
  let deps = null;
  let createWsSelectedPreset = { kind: 'school', icon: '🎓' };

  function D() {
    return window.ThreadsDomain || {};
  }

  function getState() {
    return deps.getState();
  }

  function getWorkspaces() {
    const state = getState();
    if (D().ensureWorkspacesState) {
      return D().ensureWorkspacesState(state).workspaces;
    }
    return [{ id: 'personal', name: 'Personal', icon: '🏠', kind: 'personal', createdAt: 0 }];
  }

  function getActiveWorkspace() {
    const state = getState();
    const list = getWorkspaces();
    return list.find((w) => w.id === state.activeWorkspaceId) || list[0];
  }

  function tagActiveWorkspace(thread) {
    if (!thread) return thread;
    const state = getState();
    const activeId = state && state.activeWorkspaceId;
    if (activeId && activeId !== 'personal') {
      thread.workspaceId = activeId;
    } else {
      delete thread.workspaceId;
    }
    return thread;
  }

  function countThreadsInWorkspace(wsId) {
    const state = getState();
    const list = getWorkspaces();
    if (!D().filterThreadsByWorkspace) {
      return (state.threads || []).filter(Boolean).length;
    }
    return D().filterThreadsByWorkspace(state.threads, wsId, list).length;
  }

  function hasUnreadInOtherWorkspace() {
    const state = getState();
    const list = getWorkspaces();
    const activeId = (state && state.activeWorkspaceId) || 'personal';
    const getWs = D().getThreadWorkspaceId;
    return (state.threads || []).some((th) => {
      if (!th || th.muted || !(Number(th.unreadCount) > 0)) return false;
      const wsId = getWs ? getWs(th, list) : 'personal';
      return wsId !== activeId;
    });
  }

  function hasUnreadInWorkspace(wsId) {
    const state = getState();
    const list = getWorkspaces();
    const getWs = D().getThreadWorkspaceId;
    return (state.threads || []).some((th) => {
      if (!th || th.muted || !(Number(th.unreadCount) > 0)) return false;
      const tid = getWs ? getWs(th, list) : 'personal';
      return tid === wsId;
    });
  }

  function renderWorkspaceSwitcher() {
    const el = deps.el;
    if (!el.workspaceSwitcherBtn) return;
    const active = getActiveWorkspace();
    if (el.workspaceSwitcherIcon) el.workspaceSwitcherIcon.textContent = active.icon || '🏠';
    if (el.workspaceSwitcherLabel) el.workspaceSwitcherLabel.textContent = active.name || 'Personal';
    el.workspaceSwitcherBtn.title = `Workspace: ${active.name || 'Personal'}`;
    el.workspaceSwitcherBtn.setAttribute('aria-label', `Switch workspace (${active.name || 'Personal'})`);
    el.workspaceSwitcherBtn.classList.toggle('is-custom-ws', active.id !== 'personal');
    if (el.workspaceSwitcherDot) {
      el.workspaceSwitcherDot.hidden = !hasUnreadInOtherWorkspace();
    }
  }

  function renderWorkspaceSwitcherMenu() {
    const el = deps.el;
    const state = getState();
    if (!el.workspaceSwitcherMenu) return;
    el.workspaceSwitcherMenu.replaceChildren();
    const hdr = document.createElement('div');
    hdr.className = 'ws-menu-header';
    const lbl = document.createElement('span');
    lbl.className = 'menu-section-label';
    lbl.textContent = 'Workspaces';
    const addBtn = document.createElement('button');
    addBtn.id = 'ws-menu-add-btn';
    addBtn.type = 'button';
    addBtn.className = 'icon-btn small ws-menu-add-btn';
    addBtn.setAttribute('role', 'menuitem');
    addBtn.title = 'New workspace';
    addBtn.setAttribute('aria-label', 'New workspace');
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('width', '15');
    svg.setAttribute('height', '15');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const l1 = document.createElementNS(svgNS, 'line');
    l1.setAttribute('x1', '12');
    l1.setAttribute('y1', '5');
    l1.setAttribute('x2', '12');
    l1.setAttribute('y2', '19');
    const l2 = document.createElementNS(svgNS, 'line');
    l2.setAttribute('x1', '5');
    l2.setAttribute('y1', '12');
    l2.setAttribute('x2', '19');
    l2.setAttribute('y2', '12');
    svg.append(l1, l2);
    addBtn.appendChild(svg);
    addBtn.addEventListener('click', () => {
      deps.closeDropdowns();
      openCreateWorkspaceDialog();
    });
    hdr.append(lbl, addBtn);
    el.workspaceSwitcherMenu.appendChild(hdr);

    const list = getWorkspaces();
    const activeId = state.activeWorkspaceId || 'personal';
    for (const ws of list) {
      const row = document.createElement('div');
      row.className = 'ws-menu-row';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dropdown-item';
      btn.setAttribute('role', 'menuitem');
      const icon = document.createElement('span');
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = ws.icon || '📁';
      const name = document.createElement('span');
      name.textContent = ws.name;
      const count = document.createElement('span');
      count.className = 'ws-menu-count';
      count.textContent = String(countThreadsInWorkspace(ws.id));
      btn.append(icon, name, count);
      if (ws.id === activeId) {
        const chk = document.createElement('span');
        chk.className = 'ws-menu-check';
        chk.textContent = '✓';
        btn.appendChild(chk);
      } else if (hasUnreadInWorkspace(ws.id)) {
        const dot = document.createElement('span');
        dot.className = 'ws-menu-unread-dot';
        dot.setAttribute('aria-hidden', 'true');
        btn.appendChild(dot);
      }
      btn.addEventListener('click', () => {
        deps.closeDropdowns();
        switchWorkspace(ws.id);
      });
      row.appendChild(btn);
      if (ws.id !== 'personal') {
        const renBtn = document.createElement('button');
        renBtn.type = 'button';
        renBtn.className = 'icon-btn small ws-menu-inline-btn';
        renBtn.title = `Rename ${ws.name}`;
        renBtn.setAttribute('aria-label', `Rename ${ws.name}`);
        renBtn.textContent = '✎';
        renBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          deps.closeDropdowns();
          const next = window.prompt('Rename workspace:', ws.name);
          if (next === null || !next.trim()) return;
          renameWorkspace(ws.id, next);
        });
        row.appendChild(renBtn);
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'icon-btn small ws-menu-inline-btn';
        delBtn.title = `Delete ${ws.name}`;
        delBtn.setAttribute('aria-label', `Delete ${ws.name}`);
        delBtn.textContent = '✕';
        delBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          deps.closeDropdowns();
          const ok = window.confirm(`Delete "${ws.name}"? All threads and notes inside it will be moved safely to Personal.`);
          if (!ok) return;
          deleteWorkspace(ws.id);
        });
        row.appendChild(delBtn);
      }
      el.workspaceSwitcherMenu.appendChild(row);
    }

    const div = document.createElement('div');
    div.className = 'dropdown-divider';
    el.workspaceSwitcherMenu.appendChild(div);

    const schedBtn = document.createElement('button');
    schedBtn.id = 'ws-menu-schedule-btn';
    schedBtn.type = 'button';
    schedBtn.className = 'dropdown-item';
    schedBtn.setAttribute('role', 'menuitem');
    schedBtn.textContent = '📅 Study Plan / Schedule…';
    schedBtn.addEventListener('click', () => {
      deps.closeDropdowns();
      if (window.ThreadsScheduleController && window.ThreadsScheduleController.openScheduleModal) {
        window.ThreadsScheduleController.openScheduleModal(state.activeWorkspaceId || 'personal', { isOnboarding: false });
      }
    });
    el.workspaceSwitcherMenu.appendChild(schedBtn);

    const mgrBtn = document.createElement('button');
    mgrBtn.id = 'ws-menu-manage-btn';
    mgrBtn.type = 'button';
    mgrBtn.className = 'dropdown-item';
    mgrBtn.setAttribute('role', 'menuitem');
    mgrBtn.textContent = 'Manage Workspace…';
    mgrBtn.addEventListener('click', () => {
      deps.closeDropdowns();
      if (window.ThreadsClassroom && window.ThreadsClassroom.openManageWorkspaceModal) {
        window.ThreadsClassroom.openManageWorkspaceModal('import');
      }
    });
    el.workspaceSwitcherMenu.appendChild(mgrBtn);
  }

  function openCreateWorkspaceDialog() {
    const el = deps.el;
    if (!el.createWorkspaceDialog) return;
    createWsSelectedPreset = { kind: 'school', icon: '🎓' };
    const btns = Array.from(el.createWorkspaceDialog.querySelectorAll('[data-ws-preset]'));
    for (const b of btns) b.classList.toggle('is-active', b.dataset.wsPreset === 'school');
    if (el.wsCreateName) el.wsCreateName.value = '';
    if (!el.createWorkspaceDialog.open) el.createWorkspaceDialog.showModal();
    requestAnimationFrame(() => {
      if (el.wsCreateName) el.wsCreateName.focus();
    });
  }

  async function switchWorkspace(wsId) {
    const state = getState();
    if (window.ThreadsStudyLayer && window.ThreadsStudyLayer.resetForWorkspaceSwitch) {
      window.ThreadsStudyLayer.resetForWorkspaceSwitch();
    }
    const list = getWorkspaces();
    const target = list.find((w) => w.id === wsId) || list[0];
    state.activeWorkspaceId = target.id;
    const wsThreads = D().filterThreadsByWorkspace
      ? D().filterThreadsByWorkspace(state.threads, target.id, list)
      : state.threads;
    if (!wsThreads.some((t) => t.id === state.activeThreadId)) {
      state.activeThreadId = wsThreads[0] ? wsThreads[0].id : null;
      if (window.history && window.history.replaceState) {
        const nextHash = state.activeThreadId ? `#/thread/${encodeURIComponent(state.activeThreadId)}` : '';
        window.history.replaceState({}, '', window.location.pathname + window.location.search + nextHash);
      }
    }
    await deps.persistState();
    renderWorkspaceSwitcher();
    if (window.ThreadsScheduleController && window.ThreadsScheduleController.renderBanner) {
      window.ThreadsScheduleController.renderBanner();
    }
    deps.renderThreadList();
    deps.renderActiveThread({ scrollToBottom: false });
  }

  async function createWorkspace({ name = '', kind = 'custom', icon = '' } = {}) {
    const state = getState();
    const cleanName = String(name || '').trim().slice(0, 32);
    if (!cleanName) return null;
    const list = getWorkspaces();
    const resolvedKind = kind === 'school' || kind === 'work' ? kind : 'custom';
    const resolvedIcon = icon || (resolvedKind === 'school' ? '🎓' : resolvedKind === 'work' ? '💼' : '📁');
    const ws = {
      id: `ws_${deps.createId().slice(0, 8)}`,
      name: cleanName,
      icon: resolvedIcon,
      kind: resolvedKind,
      createdAt: Date.now(),
    };
    list.push(ws);
    if (D().ensureWorkspacesState) {
      D().ensureWorkspacesState(state);
    }
    await switchWorkspace(ws.id);
    deps.showToast(`✓ Created workspace "${ws.name}"`);
    return ws;
  }

  async function renameWorkspace(wsId, nextName) {
    const clean = String(nextName || '').trim().slice(0, 32);
    if (!clean) return false;
    const list = getWorkspaces();
    const ws = list.find((w) => w.id === wsId);
    if (!ws) return false;
    ws.name = clean;
    await deps.persistState();
    renderWorkspaceSwitcher();
    deps.renderThreadList();
    deps.showToast(`✓ Renamed to "${clean}"`);
    return true;
  }

  function getNotebookStorageKeyForThread(threadId) {
    const state = getState();
    const th = threadId ? (state.threads || []).find((t) => t && t.id === threadId) : null;
    const wsId = th
      ? (D().getThreadWorkspaceId
          ? D().getThreadWorkspaceId(th, getWorkspaces())
          : (th.workspaceId || state.activeWorkspaceId || 'personal'))
      : (state.activeWorkspaceId || 'personal');
    if (D().getWorkspaceNotebookKey) {
      return D().getWorkspaceNotebookKey(wsId);
    }
    return `ws_nb:${wsId || 'personal'}`;
  }

  function ensureWorkspaceForImport({ title = '', kind = 'custom', icon = '', existingThreadIds = [], reuseByName = false } = {}) {
    const state = getState();
    const list = getWorkspaces();
    const cleanName = String(title || '').trim().slice(0, 32) || 'Imported Workspace';
    const nameLower = cleanName.toLowerCase();

    // 1. If updating existing threads that live in a non-personal workspace, reuse that workspace.
    if (Array.isArray(existingThreadIds) && existingThreadIds.length > 0 && D().getThreadWorkspaceId) {
      const idSet = new Set(existingThreadIds.filter(Boolean));
      for (const th of state.threads || []) {
        if (!th || !idSet.has(th.id)) continue;
        const wsId = D().getThreadWorkspaceId(th, list);
        if (wsId && wsId !== 'personal') {
          const match = list.find((w) => w.id === wsId);
          if (match) {
            if (window.ThreadsStudyLayer && window.ThreadsStudyLayer.resetForWorkspaceSwitch && state.activeWorkspaceId !== match.id) {
              window.ThreadsStudyLayer.resetForWorkspaceSwitch();
            }
            state.activeWorkspaceId = match.id;
            return { workspace: match, created: false };
          }
        }
      }
    }

    // 2. When re-joining/merging, reuse an existing non-personal workspace with the same title.
    if (reuseByName) {
      const byName = list.find((w) => w && w.id !== 'personal' && String(w.name || '').trim().toLowerCase() === nameLower);
      if (byName) {
        if (window.ThreadsStudyLayer && window.ThreadsStudyLayer.resetForWorkspaceSwitch && state.activeWorkspaceId !== byName.id) {
          window.ThreadsStudyLayer.resetForWorkspaceSwitch();
        }
        state.activeWorkspaceId = byName.id;
        return { workspace: byName, created: false };
      }
    }

    // 3. Otherwise create a fresh dedicated workspace and switch into it.
    if (window.ThreadsStudyLayer && window.ThreadsStudyLayer.resetForWorkspaceSwitch) {
      window.ThreadsStudyLayer.resetForWorkspaceSwitch();
    }
    const resolvedKind = kind === 'school' || kind === 'work' ? kind : 'custom';
    const resolvedIcon = icon || (resolvedKind === 'school' ? '🎓' : resolvedKind === 'work' ? '💼' : '📁');
    const ws = {
      id: `ws_${deps.createId().slice(0, 8)}`,
      name: cleanName,
      icon: resolvedIcon,
      kind: resolvedKind,
      createdAt: Date.now(),
    };
    list.push(ws);
    if (D().ensureWorkspacesState) {
      D().ensureWorkspacesState(state);
    }
    state.activeWorkspaceId = ws.id;
    return { workspace: ws, created: true };
  }

  async function deleteWorkspace(wsId) {
    const state = getState();
    if (!wsId || wsId === 'personal') return false;
    const list = getWorkspaces();
    if (!list.some((w) => w.id === wsId)) return false;
    if (D().getWorkspaceNotebookKey && D().mergeNotebookPatch && state.studyAnnotations) {
      const srcKey = D().getWorkspaceNotebookKey(wsId);
      const dstKey = D().getWorkspaceNotebookKey('personal');
      const srcSheet = state.studyAnnotations[srcKey] && state.studyAnnotations[srcKey].__sheet__;
      if (srcSheet && typeof srcSheet === 'object') {
        if (!state.studyAnnotations[dstKey] || typeof state.studyAnnotations[dstKey] !== 'object') {
          state.studyAnnotations[dstKey] = {};
        }
        const prevDst = state.studyAnnotations[dstKey].__sheet__ || {};
        const prevText = typeof prevDst.sheet === 'string' ? prevDst.sheet.trim() : '';
        const incText = typeof srcSheet.sheet === 'string' ? srcSheet.sheet.trim() : '';
        const mergedText = !prevText
          ? (srcSheet.sheet || '')
          : !incText || prevText === incText || prevText.includes(incText)
            ? prevDst.sheet
            : `${prevDst.sheet.trimEnd()}\n\n---\n\n${incText}`.slice(0, 60000);
        state.studyAnnotations[dstKey].__sheet__ = D().mergeNotebookPatch(prevDst, {
          cheatsheet: mergedText,
          tabs: Array.isArray(srcSheet.tabs) ? srcSheet.tabs : [],
          colorLabels: srcSheet.colorLabels,
        });
      }
      delete state.studyAnnotations[srcKey];
    }
    for (const th of state.threads || []) {
      if (th && th.workspaceId === wsId) {
        delete th.workspaceId;
      }
    }
    state.workspaces = list.filter((w) => w.id !== wsId);
    if (state.activeWorkspaceId === wsId) {
      state.activeWorkspaceId = 'personal';
    }
    await deps.persistState();
    renderWorkspaceSwitcher();
    if (window.ThreadsScheduleController && window.ThreadsScheduleController.renderBanner) {
      window.ThreadsScheduleController.renderBanner();
    }
    deps.renderThreadList();
    deps.renderActiveThread({ scrollToBottom: false });
    deps.showToast('Deleted workspace (threads moved to Personal)');
    return true;
  }

  async function moveThreadToWorkspace(threadId, targetWsId) {
    const state = getState();
    const th = (state.threads || []).find((t) => t && t.id === threadId);
    if (!th) return false;
    const list = getWorkspaces();
    const target = list.find((w) => w.id === targetWsId) || list[0];
    if (target.id === 'personal') delete th.workspaceId;
    else th.workspaceId = target.id;
    const activeId = state.activeWorkspaceId || 'personal';
    if (state.activeThreadId === threadId && target.id !== activeId) {
      const remaining = D().filterThreadsByWorkspace
        ? D().filterThreadsByWorkspace(state.threads, activeId, list)
        : [];
      state.activeThreadId = remaining[0] ? remaining[0].id : null;
    }
    await deps.persistState();
    renderWorkspaceSwitcher();
    if (window.ThreadsScheduleController && window.ThreadsScheduleController.renderBanner) {
      window.ThreadsScheduleController.renderBanner();
    }
    deps.renderThreadList();
    deps.renderActiveThread({ scrollToBottom: false });
    deps.showToast(`✓ Moved to ${target.icon} ${target.name}`);
    return true;
  }

  function openMoveWorkspaceDialog(thread) {
    const el = deps.el;
    if (!thread || !el.moveWorkspaceDialog || !el.moveWorkspaceList) return;
    const list = getWorkspaces();
    const currentWsId = D().getThreadWorkspaceId
      ? D().getThreadWorkspaceId(thread, list)
      : 'personal';
    if (el.moveWorkspaceDesc) {
      el.moveWorkspaceDesc.textContent = `Move "${deps.getThreadDisplayTitle(thread) || 'Thread'}" to:`;
    }
    el.moveWorkspaceList.replaceChildren();
    for (const ws of list) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'ws-manager-row';
      row.style.width = '100%';
      row.style.cursor = ws.id === currentWsId ? 'default' : 'pointer';
      row.style.textAlign = 'left';
      if (ws.id === currentWsId) row.classList.add('is-active');
      const info = document.createElement('span');
      info.className = 'ws-manager-info';
      const icon = document.createElement('span');
      icon.className = 'ws-manager-icon';
      icon.textContent = ws.icon || '📁';
      const name = document.createElement('span');
      name.className = 'ws-manager-name';
      name.textContent = ws.name;
      info.append(icon, name);
      row.appendChild(info);
      if (ws.id === currentWsId) {
        const pill = document.createElement('span');
        pill.className = 'ws-active-pill';
        pill.textContent = 'Current';
        row.appendChild(pill);
      } else {
        row.addEventListener('click', () => {
          el.moveWorkspaceDialog.close();
          moveThreadToWorkspace(thread.id, ws.id);
        });
      }
      el.moveWorkspaceList.appendChild(row);
    }
    el.moveWorkspaceDialog.showModal();
  }

  function bindEvents() {
    const el = deps.el;
    if (el.workspaceSwitcherBtn && el.workspaceSwitcherMenu) {
      el.workspaceSwitcherBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = el.workspaceSwitcherMenu.hidden;
        if (willOpen) renderWorkspaceSwitcherMenu();
        deps.toggleDropdown(el.workspaceSwitcherMenu, el.workspaceSwitcherBtn);
      });
    }
    if (el.moveWorkspaceCancelBtn && el.moveWorkspaceDialog) {
      el.moveWorkspaceCancelBtn.addEventListener('click', () => el.moveWorkspaceDialog.close());
    }
    if (el.createWorkspaceDialog) {
      const presetBtns = Array.from(el.createWorkspaceDialog.querySelectorAll('[data-ws-preset]'));
      const PRESET_MAP = {
        school: { kind: 'school', icon: '🎓', defaultName: 'School' },
        work: { kind: 'work', icon: '💼', defaultName: 'Work' },
        custom: { kind: 'custom', icon: '📁', defaultName: '' },
      };
      for (const btn of presetBtns) {
        btn.addEventListener('click', () => {
          const preset = PRESET_MAP[btn.dataset.wsPreset] || PRESET_MAP.custom;
          createWsSelectedPreset = { kind: preset.kind, icon: preset.icon };
          for (const b of presetBtns) b.classList.toggle('is-active', b === btn);
          if (el.wsCreateName) {
            const cur = el.wsCreateName.value.trim();
            if (!cur || cur === 'School' || cur === 'Work') {
              el.wsCreateName.value = preset.defaultName;
            }
            el.wsCreateName.focus();
          }
        });
      }
      const handleCreateWs = async () => {
        if (!el.wsCreateName) return;
        const name = el.wsCreateName.value.trim() || (createWsSelectedPreset.kind === 'school' ? 'School' : createWsSelectedPreset.kind === 'work' ? 'Work' : '');
        if (!name) {
          el.wsCreateName.focus();
          return;
        }
        const created = await createWorkspace({
          name,
          kind: createWsSelectedPreset.kind,
          icon: createWsSelectedPreset.icon,
        });
        if (created) {
          el.wsCreateName.value = '';
          el.createWorkspaceDialog.close();
        }
      };
      if (el.wsCreateBtn) el.wsCreateBtn.addEventListener('click', handleCreateWs);
      if (el.wsCreateCancelBtn) el.wsCreateCancelBtn.addEventListener('click', () => el.createWorkspaceDialog.close());
      if (el.wsCreateName) {
        el.wsCreateName.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            handleCreateWs();
          }
        });
      }
    }
  }

  function init(config) {
    deps = config;
  }

  window.ThreadsWorkspaceController = {
    init,
    bindEvents,
    getWorkspaces,
    getActiveWorkspace,
    tagActiveWorkspace,
    countThreadsInWorkspace,
    hasUnreadInOtherWorkspace,
    hasUnreadInWorkspace,
    renderWorkspaceSwitcher,
    renderWorkspaceSwitcherMenu,
    openCreateWorkspaceDialog,
    switchWorkspace,
    createWorkspace,
    ensureWorkspaceForImport,
    renameWorkspace,
    getNotebookStorageKeyForThread,
    deleteWorkspace,
    moveThreadToWorkspace,
    openMoveWorkspaceDialog,
  };
})();
