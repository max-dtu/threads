(() => {
  'use strict';

  // Workspace Switcher, CRUD, Notebook Key Scoping & Move-to-Workspace Dialog Controller.
  let deps = null;
  let createWsSelectedPreset = { kind: 'school', icon: '🎓' };
  let editingClusterId = null;
  let pendingMoveThreadIds = [];
  let pendingMoveOnDone = null;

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
    // Every new thread starts inside the default Personal cluster.
    if (!thread) return thread;
    delete thread.workspaceId;
    delete thread.unclustered;
    return thread;
  }

  async function toggleClusterCollapsed(clusterId, collapsed) {
    if (!clusterId) return false;
    const list = getWorkspaces();
    const ws = list.find((w) => w && w.id === clusterId);
    if (!ws) return false;
    const next = Boolean(collapsed);
    if (Boolean(ws.collapsed) === next) return true;
    ws.collapsed = next;
    await deps.persistState();
    return true;
  }

  function countThreadsInWorkspace(wsId) {
    const state = getState();
    const list = getWorkspaces();
    const regular = (state.threads || []).filter((th) => th && !th.isStudyThread);
    if (!D().filterThreadsByWorkspace) {
      return regular.length;
    }
    return D().filterThreadsByWorkspace(regular, wsId, list).length;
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
      collapsed: false,
    };
    list.push(ws);
    if (D().ensureWorkspacesState) {
      D().ensureWorkspacesState(state);
    }
    await deps.persistState();
    deps.renderThreadList();
    deps.showToast(`✓ Created private cluster "${ws.name}"`);
    return ws;
  }

  async function updateWorkspace(wsId, { name, icon } = {}) {
    const list = getWorkspaces();
    const ws = list.find((w) => w.id === wsId);
    if (!ws) return false;
    if (name !== undefined) {
      const cleanName = String(name || '').trim().slice(0, 32);
      if (!cleanName) return false;
      ws.name = cleanName;
    }
    if (icon !== undefined) {
      const cleanIcon = String(icon || '').trim().slice(0, 8);
      if (cleanIcon) ws.icon = cleanIcon;
    }
    const threads = (getState() && getState().threads) || [];
    for (const t of threads) {
      if (!t || !t.isStudyThread) continue;
      const tid = D().getThreadWorkspaceId
        ? D().getThreadWorkspaceId(t, list)
        : (t.workspaceId || 'personal');
      if (tid === wsId) t.title = ws.name;
    }
    await deps.persistState();
    renderWorkspaceSwitcher();
    deps.renderThreadList();
    if (window.ThreadsStudyLayer && window.ThreadsStudyLayer.refreshClusterBadge) {
      window.ThreadsStudyLayer.refreshClusterBadge();
    }
    deps.showToast(`✓ Updated cluster "${ws.name}"`);
    return true;
  }

  async function renameWorkspace(wsId, nextName) {
    return updateWorkspace(wsId, { name: nextName });
  }

  function openEditClusterDialog(wsId) {
    const list = getWorkspaces();
    const ws = list.find((w) => w && w.id === wsId);
    const dialog = document.getElementById('edit-cluster-dialog');
    if (!ws || !dialog) return;
    editingClusterId = ws.id;
    const nameInput = document.getElementById('edit-cluster-name');
    const iconInput = document.getElementById('edit-cluster-icon-input');
    const currentIcon = ws.icon || '📁';
    if (nameInput) nameInput.value = ws.name || '';
    if (iconInput) iconInput.value = currentIcon;
    dialog.querySelectorAll('[data-cluster-icon]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.clusterIcon === currentIcon);
    });
    if (window.ThreadsUI && window.ThreadsUI.openDialog) {
      window.ThreadsUI.openDialog(dialog);
    } else if (typeof dialog.showModal === 'function') {
      dialog.showModal();
    }
    if (nameInput) {
      requestAnimationFrame(() => {
        nameInput.focus();
        nameInput.select();
      });
    }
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

    // 1. If updating existing threads that live in a cluster, reuse that cluster.
    if (Array.isArray(existingThreadIds) && existingThreadIds.length > 0 && D().getThreadWorkspaceId) {
      const idSet = new Set(existingThreadIds.filter(Boolean));
      for (const th of state.threads || []) {
        if (!th || !idSet.has(th.id)) continue;
        const wsId = D().getThreadWorkspaceId(th, list);
        if (wsId && wsId !== 'personal') {
          const match = list.find((w) => w.id === wsId);
          if (match) {
            match.collapsed = false;
            return { workspace: match, created: false };
          }
        }
      }
    }

    // 2. When re-joining/merging, reuse an existing cluster with the same title.
    if (reuseByName) {
      const byName = list.find((w) => w && w.id !== 'personal' && String(w.name || '').trim().toLowerCase() === nameLower);
      if (byName) {
        byName.collapsed = false;
        return { workspace: byName, created: false };
      }
    }

    // 3. Otherwise create a fresh private cluster (flat list remains visible).
    const resolvedKind = kind === 'school' || kind === 'work' ? kind : 'custom';
    const resolvedIcon = icon || (resolvedKind === 'school' ? '🎓' : resolvedKind === 'work' ? '💼' : '📁');
    const ws = {
      id: `ws_${deps.createId().slice(0, 8)}`,
      name: cleanName,
      icon: resolvedIcon,
      kind: resolvedKind,
      createdAt: Date.now(),
      collapsed: false,
    };
    list.push(ws);
    if (D().ensureWorkspacesState) {
      D().ensureWorkspacesState(state);
    }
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
        delete th.unclustered;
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
    deps.showToast('Deleted cluster (threads moved to Personal)');
    return true;
  }

  async function pruneEmptyClusterIfUnused(wsId, { persist = true } = {}) {
    const state = getState();
    if (!wsId || wsId === 'personal') return false;
    if (!D().isClusterUnused || !D().isClusterUnused(state, wsId)) return false;
    const list = getWorkspaces();
    const removedStudyIds = new Set();
    const keptThreads = [];
    for (const t of state.threads || []) {
      if (t && t.isStudyThread && (D().getThreadWorkspaceId ? D().getThreadWorkspaceId(t, list) : (t.workspaceId || 'personal')) === wsId) {
        removedStudyIds.add(t.id);
      } else {
        keptThreads.push(t);
      }
    }
    state.threads = keptThreads;
    if (removedStudyIds.size > 0 && window.ThreadsStudyLayer && window.ThreadsStudyLayer.getOpenStudyThreadId && window.ThreadsStudyLayer.closeModals) {
      const openId = window.ThreadsStudyLayer.getOpenStudyThreadId();
      if (openId && removedStudyIds.has(openId)) window.ThreadsStudyLayer.closeModals();
    }
    if (D().getWorkspaceNotebookKey && state.studyAnnotations) {
      delete state.studyAnnotations[D().getWorkspaceNotebookKey(wsId)];
    }
    state.workspaces = list.filter((w) => w && w.id !== wsId);
    if (state.activeWorkspaceId === wsId) {
      state.activeWorkspaceId = 'personal';
    }
    if (persist) {
      await deps.persistState();
    }
    return true;
  }

  async function moveThreadsToWorkspace(threadIds, targetWsId) {
    const state = getState();
    const list = getWorkspaces();
    const target = list.find((w) => w && w.id === targetWsId) || list[0];
    if (!target) return false;
    const idSet = new Set((Array.isArray(threadIds) ? threadIds : [threadIds]).filter(Boolean));
    const targets = (state.threads || []).filter((t) => t && !t.isStudyThread && idSet.has(t.id));
    if (targets.length === 0) return false;
    const prevWsIds = new Set();
    for (const th of targets) {
      const prev = D().getThreadWorkspaceId ? D().getThreadWorkspaceId(th, list) : (th.workspaceId || 'personal');
      if (prev && prev !== target.id) prevWsIds.add(prev);
      delete th.unclustered;
      if (target.id === 'personal') delete th.workspaceId;
      else th.workspaceId = target.id;
    }
    target.collapsed = false;
    for (const prevWsId of prevWsIds) {
      await pruneEmptyClusterIfUnused(prevWsId, { persist: false });
    }
    await deps.persistState();
    if (window.ThreadsScheduleController && window.ThreadsScheduleController.renderBanner) {
      window.ThreadsScheduleController.renderBanner();
    }
    deps.renderThreadList();
    deps.renderActiveThread({ scrollToBottom: false });
    const countLabel = targets.length === 1 ? '1 thread' : `${targets.length} threads`;
    deps.showToast(`✓ Moved ${countLabel} to ${target.icon || '📁'} ${target.name}`);
    return true;
  }

  async function moveThreadToWorkspace(threadId, targetWsId) {
    return moveThreadsToWorkspace([threadId], targetWsId);
  }

  async function createClusterFromThread(threadId) {
    const state = getState();
    const th = (state.threads || []).find((t) => t && t.id === threadId);
    if (!th) return null;
    const defaultName = (
      (deps.getThreadDisplayTitle ? deps.getThreadDisplayTitle(th) : th.title) || 'New Cluster'
    ).trim().slice(0, 32);
    const raw = window.prompt('New cluster name:', defaultName);
    const cleanName = typeof raw === 'string' ? raw.trim().slice(0, 32) : '';
    if (!cleanName) return null;
    const list = getWorkspaces();
    const prevWsId = D().getThreadWorkspaceId ? D().getThreadWorkspaceId(th, list) : (th.workspaceId || 'personal');
    const ws = {
      id: `ws_${deps.createId().slice(0, 8)}`,
      name: cleanName,
      icon: '📁',
      kind: 'custom',
      createdAt: Date.now(),
      collapsed: false,
    };
    list.push(ws);
    if (D().ensureWorkspacesState) {
      D().ensureWorkspacesState(state);
    }
    th.workspaceId = ws.id;
    delete th.unclustered;
    if (prevWsId && prevWsId !== ws.id) {
      await pruneEmptyClusterIfUnused(prevWsId, { persist: false });
    }
    await deps.persistState();
    if (window.ThreadsScheduleController && window.ThreadsScheduleController.renderBanner) {
      window.ThreadsScheduleController.renderBanner();
    }
    deps.renderThreadList();
    deps.renderActiveThread({ scrollToBottom: false });
    deps.showToast(`✓ Created ${ws.icon} ${ws.name}`);
    return ws;
  }

  function openMoveWorkspaceDialog(threadOrThreads, { onMoved = null } = {}) {
    const el = deps.el;
    if (!threadOrThreads || !el.moveWorkspaceDialog || !el.moveWorkspaceList) return;
    const threads = (Array.isArray(threadOrThreads) ? threadOrThreads : [threadOrThreads]).filter((t) => t && t.id);
    if (threads.length === 0) return;
    pendingMoveThreadIds = threads.map((t) => t.id);
    pendingMoveOnDone = typeof onMoved === 'function' ? onMoved : null;
    const list = getWorkspaces();
    const wsIds = new Set(
      threads.map((t) => (D().getThreadWorkspaceId ? D().getThreadWorkspaceId(t, list) : (t.workspaceId || 'personal')))
    );
    const singleWsId = wsIds.size === 1 ? Array.from(wsIds)[0] : '';
    if (el.moveWorkspaceDesc) {
      el.moveWorkspaceDesc.textContent = threads.length === 1
        ? `Cluster for "${deps.getThreadDisplayTitle(threads[0]) || 'Thread'}":`
        : `Move ${threads.length} selected threads to cluster:`;
    }
    el.moveWorkspaceList.replaceChildren();
    for (const ws of list) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'ws-manager-row';
      row.style.width = '100%';
      row.style.cursor = ws.id === singleWsId ? 'default' : 'pointer';
      row.style.textAlign = 'left';
      if (ws.id === singleWsId) row.classList.add('is-active');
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
      if (ws.id === singleWsId) {
        const pill = document.createElement('span');
        pill.className = 'ws-active-pill';
        pill.textContent = 'Current';
        row.appendChild(pill);
      } else {
        row.addEventListener('click', async () => {
          const ids = pendingMoveThreadIds.slice();
          const cb = pendingMoveOnDone;
          pendingMoveThreadIds = [];
          pendingMoveOnDone = null;
          el.moveWorkspaceDialog.close();
          await moveThreadsToWorkspace(ids, ws.id);
          if (cb) cb();
        });
      }
      el.moveWorkspaceList.appendChild(row);
    }
    el.moveWorkspaceDialog.showModal();
  }

  function bindEvents() {
    const el = deps.el;
    if (el.workspaceSwitcherMenu) {
      el.workspaceSwitcherMenu.addEventListener('beforetoggle', (e) => {
        if (e.newState === 'open') renderWorkspaceSwitcherMenu();
      });
    }
    if (el.moveWorkspaceCancelBtn && el.moveWorkspaceDialog) {
      el.moveWorkspaceCancelBtn.addEventListener('click', () => {
        pendingMoveThreadIds = [];
        pendingMoveOnDone = null;
        el.moveWorkspaceDialog.close();
      });
    }
    const moveNewClusterBtn = document.getElementById('move-ws-new-cluster-btn');
    if (moveNewClusterBtn && el.moveWorkspaceDialog) {
      moveNewClusterBtn.addEventListener('click', () => {
        el.moveWorkspaceDialog.close();
        openCreateWorkspaceDialog();
      });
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
          if (pendingMoveThreadIds.length > 0) {
            const ids = pendingMoveThreadIds.slice();
            const cb = pendingMoveOnDone;
            pendingMoveThreadIds = [];
            pendingMoveOnDone = null;
            await moveThreadsToWorkspace(ids, created.id);
            if (cb) cb();
          }
        }
      };
      if (el.wsCreateBtn) el.wsCreateBtn.addEventListener('click', handleCreateWs);
      if (el.wsCreateCancelBtn) {
        el.wsCreateCancelBtn.addEventListener('click', () => {
          pendingMoveThreadIds = [];
          pendingMoveOnDone = null;
          el.createWorkspaceDialog.close();
        });
      }
      if (el.wsCreateName) {
        el.wsCreateName.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            handleCreateWs();
          }
        });
      }
    }
    const editDialog = document.getElementById('edit-cluster-dialog');
    if (editDialog && !editDialog.dataset.boundEditCluster) {
      editDialog.dataset.boundEditCluster = '1';
      const nameInput = document.getElementById('edit-cluster-name');
      const iconInput = document.getElementById('edit-cluster-icon-input');
      const saveBtn = document.getElementById('edit-cluster-save-btn');
      const cancelBtn = document.getElementById('edit-cluster-cancel-btn');
      const syncIconBtns = (val) => {
        const clean = String(val || '').trim();
        editDialog.querySelectorAll('[data-cluster-icon]').forEach((btn) => {
          btn.classList.toggle('is-active', btn.dataset.clusterIcon === clean);
        });
      };
      editDialog.querySelectorAll('[data-cluster-icon]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ic = btn.dataset.clusterIcon || '📁';
          if (iconInput) iconInput.value = ic;
          syncIconBtns(ic);
        });
      });
      if (iconInput) {
        iconInput.addEventListener('input', () => syncIconBtns(iconInput.value));
      }
      const handleSaveCluster = async () => {
        if (!editingClusterId) return;
        const nextName = nameInput ? nameInput.value.trim() : '';
        if (!nextName) {
          if (nameInput) nameInput.focus();
          return;
        }
        const nextIcon = iconInput ? iconInput.value.trim() : '';
        const ok = await updateWorkspace(editingClusterId, {
          name: nextName,
          ...(nextIcon ? { icon: nextIcon } : {}),
        });
        if (ok) {
          editingClusterId = null;
          editDialog.close();
        }
      };
      if (saveBtn) saveBtn.addEventListener('click', handleSaveCluster);
      if (cancelBtn) {
        cancelBtn.addEventListener('click', () => {
          editingClusterId = null;
          editDialog.close();
        });
      }
      if (nameInput) {
        nameInput.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            handleSaveCluster();
          }
        });
      }
      if (iconInput) {
        iconInput.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            handleSaveCluster();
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
    updateWorkspace,
    renameWorkspace,
    openEditClusterDialog,
    getNotebookStorageKeyForThread,
    deleteWorkspace,
    pruneEmptyClusterIfUnused,
    toggleClusterCollapsed,
    createClusterFromThread,
    moveThreadsToWorkspace,
    moveThreadToWorkspace,
    openMoveWorkspaceDialog,
  };
})();
