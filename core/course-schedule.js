(() => {
  'use strict';

  // Pure headless Course Schedule domain (Self-Paced & University / Scheduled).
  // Supports:
  //   1. In-app "Next Up" progress tracking & open-tab reminders
  //   2. Offline RFC 5545 .ics calendar export
  //   3. Zero-knowledge closed-app Web Push trigger payloads (numeric times only)
  // Strictly DOM-free (Logic-Purity Guardrail).

  const COURSE_SCHEDULE_MODES = Object.freeze(['none', 'self_paced', 'scheduled']);
  const COURSE_SESSION_KINDS = Object.freeze(['lecture', 'lab', 'ta_hours', 'seminar']);
  const COURSE_DEADLINE_KINDS = Object.freeze(['assignment', 'project', 'exam', 'quiz']);
  const ICS_DAY_CODES = Object.freeze(['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']);
  const DAY_LABELS_SHORT = Object.freeze(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);

  function cleanStr(val, maxLen = 80) {
    return String(val || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLen);
  }

  function cleanTimeHHMM(raw, fallback = '18:00') {
    const m = String(raw || '').trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return fallback;
    const h = Math.max(0, Math.min(23, parseInt(m[1], 10)));
    const min = Math.max(0, Math.min(59, parseInt(m[2], 10)));
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }

  function parseTimeHHMM(hhmm) {
    const clean = cleanTimeHHMM(hhmm, '18:00');
    const [h, m] = clean.split(':').map((n) => parseInt(n, 10) || 0);
    return { hours: h, minutes: m, minuteOfDay: h * 60 + m };
  }

  function cleanDays(rawDays, fallback = [1, 5]) {
    if (!Array.isArray(rawDays)) return fallback.slice();
    const out = Array.from(
      new Set(
        rawDays
          .map((d) => Number(d))
          .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      )
    ).sort((a, b) => a - b);
    return out;
  }

  function makeSafeId(raw, prefix, idx) {
    const s = String(raw || '').replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 32);
    return s || `${prefix}_${idx + 1}`;
  }

  function sanitizeCourseSchedule(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const rawMode = String(raw.mode || 'none').trim().toLowerCase();
    if (!COURSE_SCHEDULE_MODES.includes(rawMode) || rawMode === 'none') return null;

    if (rawMode === 'self_paced') {
      const days = cleanDays(raw.suggestedDays, [1, 5]);
      return {
        mode: 'self_paced',
        suggestedDays: days.length > 0 ? days : [1, 5],
        defaultTime: cleanTimeHHMM(raw.defaultTime, '18:00'),
      };
    }

    const sessions = [];
    const seenSessionIds = new Set();
    for (const item of Array.isArray(raw.sessions) ? raw.sessions : []) {
      if (sessions.length >= 16) break;
      if (!item || typeof item !== 'object') continue;
      const title = cleanStr(item.title, 80);
      if (!title) continue;
      const kind = COURSE_SESSION_KINDS.includes(item.kind) ? item.kind : 'lecture';
      const days = cleanDays(item.days, []);
      if (days.length === 0) continue;
      let id = makeSafeId(item.id, 'ses', sessions.length);
      if (seenSessionIds.has(id)) id = `ses_${sessions.length + 1}`;
      seenSessionIds.add(id);
      const durationMin = Math.max(15, Math.min(480, Math.round(Number(item.durationMin) || 90)));
      const location = cleanStr(item.location, 80);
      sessions.push({
        id,
        kind,
        title,
        days,
        time: cleanTimeHHMM(item.time, '10:00'),
        durationMin,
        ...(location ? { location } : {}),
      });
    }

    const deadlines = [];
    const seenDeadlineIds = new Set();
    for (const item of Array.isArray(raw.deadlines) ? raw.deadlines : []) {
      if (deadlines.length >= 40) break;
      if (!item || typeof item !== 'object') continue;
      const title = cleanStr(item.title, 80);
      if (!title) continue;
      const dueRaw = item.dueAt;
      const dueAt = typeof dueRaw === 'number' && Number.isFinite(dueRaw)
        ? Math.round(dueRaw)
        : Date.parse(String(dueRaw || ''));
      if (!Number.isFinite(dueAt) || dueAt <= 0) continue;
      const kind = COURSE_DEADLINE_KINDS.includes(item.kind) ? item.kind : 'assignment';
      let id = makeSafeId(item.id, 'due', deadlines.length);
      if (seenDeadlineIds.has(id)) id = `due_${deadlines.length + 1}`;
      seenDeadlineIds.add(id);
      const location = cleanStr(item.location, 80);
      const threadTitle = cleanStr(item.threadTitle, 80);
      const nodeTitle = cleanStr(item.nodeTitle, 80);
      deadlines.push({
        id,
        kind,
        title,
        dueAt,
        ...(location ? { location } : {}),
        ...(threadTitle ? { threadTitle } : {}),
        ...(nodeTitle ? { nodeTitle } : {}),
      });
    }
    deadlines.sort((a, b) => a.dueAt - b.dueAt);

    return {
      mode: 'scheduled',
      sessions,
      deadlines,
    };
  }

  function sanitizeStudentStudyPlan(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const rawMode = String(raw.mode || (raw.schedule && raw.schedule.mode) || 'none').trim().toLowerCase();
    const mode = rawMode === 'self_paced' || rawMode === 'scheduled' ? rawMode : 'none';
    if (mode === 'none') return null;

    const schedule = sanitizeCourseSchedule(raw.schedule || (mode === 'self_paced' ? { mode: 'self_paced', suggestedDays: raw.days, defaultTime: raw.time } : null));
    const days = cleanDays(raw.days, schedule && schedule.suggestedDays ? schedule.suggestedDays : [1, 5]);
    const time = cleanTimeHHMM(raw.time, (schedule && schedule.defaultTime) || '18:00');
    const tzFallback = typeof Date === 'function' ? new Date().getTimezoneOffset() : 0;
    const tzOffsetMin = Number.isFinite(Number(raw.tzOffsetMin))
      ? Math.max(-840, Math.min(840, Math.round(Number(raw.tzOffsetMin))))
      : tzFallback;
    const sessionLeadMin = Number.isFinite(Number(raw.sessionLeadMin))
      ? Math.max(0, Math.min(240, Math.round(Number(raw.sessionLeadMin))))
      : 30;
    const deadlineLeadHours = Array.isArray(raw.deadlineLeadHours)
      ? Array.from(
          new Set(
            raw.deadlineLeadHours
              .map((h) => Math.round(Number(h)))
              .filter((h) => Number.isFinite(h) && h > 0 && h <= 168)
          )
        ).sort((a, b) => b - a)
      : [24, 2];
    const lastNotifiedKeys = Array.isArray(raw.lastNotifiedKeys)
      ? raw.lastNotifiedKeys.map((k) => cleanStr(k, 80)).filter(Boolean).slice(-60)
      : [];
    const completedDeadlineIds = Array.isArray(raw.completedDeadlineIds)
      ? Array.from(new Set(raw.completedDeadlineIds.map((k) => cleanStr(k, 40)).filter(Boolean))).slice(0, 60)
      : [];

    return {
      enabled: Boolean(raw.enabled),
      mode,
      days,
      time,
      tzOffsetMin,
      sessionLeadMin,
      deadlineLeadHours,
      lastNotifiedKeys,
      completedDeadlineIds,
      ...(schedule ? { schedule } : {}),
    };
  }

  function extractNodeHeading(msg, fallbackIndex) {
    const rawText = String((msg && msg.text) || '');
    const lines = rawText.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (/^\[(?:reply-to|vote-options|vote-quorum|quick-replies|bot-commands):/i.test(trimmed)) continue;
      const heading = trimmed.match(/^#{1,4}\s+(.+?)\s*$/);
      const label = heading ? heading[1] : trimmed;
      const clean = label.replace(/[`*_~]+/g, '').replace(/\s+#+\s*$/, '').trim();
      if (clean) return clean.length > 72 ? `${clean.slice(0, 72).trim()}…` : clean;
    }
    return `Lesson ${fallbackIndex + 1}`;
  }

  function getOrderedStudyThreads(threads) {
    const valid = (Array.isArray(threads) ? threads : []).filter(
      (th) => th && !th.isContact && !th.contactMeta && Array.isArray(th.messages) && th.messages.length > 0
    );
    const nonQa = valid.filter((th) => {
      if (th.collabMode === 'append' || th.collabMode === 'edit') return false;
      return !/^(?:📢\s*)?(?:announcements?|syllabus|q\s*&\s*a)\b/i.test(String(th.title || '').trim());
    });
    return nonQa.length > 0 ? nonQa : valid;
  }

  function computeNextSelfPacedNode(threads, studyAnnotations = {}) {
    const targetThreads = getOrderedStudyThreads(threads);
    const ann = studyAnnotations && typeof studyAnnotations === 'object' ? studyAnnotations : {};
    let total = 0;
    let done = 0;
    let next = null;

    for (const th of targetThreads) {
      const rawMsgs = Array.isArray(th.messages) ? th.messages : [];
      const resolved = typeof window !== 'undefined' && window.ThreadsChain && typeof window.ThreadsChain.resolveRevisions === 'function'
        ? window.ThreadsChain.resolveRevisions(rawMsgs)
        : rawMsgs.filter((m) => m && m.kind !== 'revision');
      const thAnn = ann[th.id] && typeof ann[th.id] === 'object' ? ann[th.id] : {};
      for (let i = 0; i < resolved.length; i += 1) {
        const msg = resolved[i];
        if (!msg || !msg.id) continue;
        if (msg.kind === 'vote' || msg.kind === 'poll' || msg.kind === 'revision' || msg.kind === 'system') continue;
        total += 1;
        const entry = thAnn[msg.id];
        const isMastered = Boolean(entry && entry.status === 'mastered');
        if (isMastered) {
          done += 1;
        } else if (!next) {
          next = {
            threadId: th.id,
            threadTitle: String(th.title || 'Course').slice(0, 80),
            nodeId: msg.id,
            nodeIndex: i + 1,
            nodeTitle: extractNodeHeading(msg, i),
          };
        }
      }
    }

    const percent = total > 0 ? Math.round((done / total) * 100) : 0;
    return {
      total,
      done,
      percent,
      completed: total > 0 && done >= total,
      next,
    };
  }

  function findLinkedNodeInThreads(threads, threadTitle, nodeTitle, studyAnnotations = {}) {
    if (!nodeTitle && !threadTitle) return { threadId: '', nodeId: '', mastered: false };
    const wantThread = String(threadTitle || '').trim().toLowerCase();
    const wantNode = String(nodeTitle || '').trim().toLowerCase();
    const ann = studyAnnotations && typeof studyAnnotations === 'object' ? studyAnnotations : {};
    for (const th of Array.isArray(threads) ? threads : []) {
      if (!th || !Array.isArray(th.messages)) continue;
      if (wantThread && !String(th.title || '').toLowerCase().includes(wantThread)) continue;
      const thAnn = ann[th.id] && typeof ann[th.id] === 'object' ? ann[th.id] : {};
      for (let i = 0; i < th.messages.length; i += 1) {
        const msg = th.messages[i];
        if (!msg || !msg.id || msg.kind === 'revision') continue;
        const heading = extractNodeHeading(msg, i).toLowerCase();
        if (wantNode && heading.includes(wantNode)) {
          return {
            threadId: th.id,
            nodeId: msg.id,
            mastered: Boolean(thAnn[msg.id] && thAnn[msg.id].status === 'mastered'),
          };
        }
      }
    }
    return { threadId: '', nodeId: '', mastered: false };
  }

  function nextWeeklyOccurrenceMs(dayOfWeek, hhmm, nowMs = Date.now()) {
    const { hours, minutes } = parseTimeHHMM(hhmm);
    const now = new Date(nowMs);
    const candidate = new Date(now);
    candidate.setSeconds(0, 0);
    candidate.setHours(hours, minutes, 0, 0);
    let diff = (dayOfWeek - now.getDay() + 7) % 7;
    if (diff === 0 && candidate.getTime() <= nowMs - 15 * 60 * 1000) {
      diff = 7;
    }
    candidate.setDate(candidate.getDate() + diff);
    return candidate.getTime();
  }

  function computeUpcomingScheduledEvents(plan, threads = [], studyAnnotations = {}, nowMs = Date.now()) {
    if (!plan || plan.mode !== 'scheduled' || !plan.schedule) return [];
    const doneIds = new Set(Array.isArray(plan.completedDeadlineIds) ? plan.completedDeadlineIds : []);
    const events = [];

    for (const ses of plan.schedule.sessions || []) {
      let earliest = Infinity;
      for (const day of ses.days || []) {
        const ts = nextWeeklyOccurrenceMs(day, ses.time, nowMs);
        if (ts < earliest) earliest = ts;
      }
      if (Number.isFinite(earliest)) {
        events.push({
          id: ses.id,
          entryType: 'session',
          kind: ses.kind || 'lecture',
          title: ses.title,
          location: ses.location || '',
          startAt: earliest,
          durationMin: ses.durationMin || 90,
          completed: false,
          threadId: '',
          nodeId: '',
        });
      }
    }

    for (const dl of plan.schedule.deadlines || []) {
      const linked = findLinkedNodeInThreads(threads, dl.threadTitle, dl.nodeTitle, studyAnnotations);
      const completed = doneIds.has(dl.id) || linked.mastered;
      events.push({
        id: dl.id,
        entryType: 'deadline',
        kind: dl.kind || 'assignment',
        title: dl.title,
        location: dl.location || '',
        startAt: dl.dueAt,
        durationMin: 0,
        completed,
        threadId: linked.threadId,
        nodeId: linked.nodeId,
      });
    }

    events.sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      return a.startAt - b.startAt;
    });
    return events;
  }

  function icsEscape(str) {
    return String(str || '')
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\r?\n/g, '\\n');
  }

  function formatIcsUtc(ms) {
    const d = new Date(ms);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
  }

  function buildCourseScheduleIcs({ workspaceName = 'Course', plan, appUrl = 'https://max-dtu.github.io/threads/', nowMs = Date.now() } = {}) {
    if (!plan || (plan.mode !== 'self_paced' && plan.mode !== 'scheduled')) return '';
    const cleanWs = cleanStr(workspaceName, 60) || 'Course';
    const dtStamp = formatIcsUtc(nowMs);
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Threads//Course Schedule//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      `X-WR-CALNAME:${icsEscape(cleanWs)}`,
    ];

    const pushAlarm = (minutesBefore, desc) => {
      const mins = Math.max(0, Math.round(Number(minutesBefore) || 15));
      const trigger = mins === 0 ? 'PT0M' : `-PT${mins}M`;
      lines.push(
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${icsEscape(desc)}`,
        `TRIGGER:${trigger}`,
        'END:VALARM'
      );
    };

    if (plan.mode === 'self_paced') {
      const days = cleanDays(plan.days, [1, 5]);
      if (days.length > 0) {
        const byDay = days.map((d) => ICS_DAY_CODES[d]).join(',');
        let firstMs = Infinity;
        for (const d of days) {
          const ts = nextWeeklyOccurrenceMs(d, plan.time || '18:00', nowMs);
          if (ts < firstMs) firstMs = ts;
        }
        const endMs = firstMs + 60 * 60 * 1000;
        lines.push(
          'BEGIN:VEVENT',
          `UID:threads-self-${icsEscape(cleanWs.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}@threads`,
          `DTSTAMP:${dtStamp}`,
          `DTSTART:${formatIcsUtc(firstMs)}`,
          `DTEND:${formatIcsUtc(endMs)}`,
          `RRULE:FREQ=WEEKLY;BYDAY=${byDay}`,
          `SUMMARY:${icsEscape(`Study: ${cleanWs}`)}`,
          `DESCRIPTION:${icsEscape(`Open ${cleanWs} in Threads to continue your next lesson: ${appUrl}`)}`,
          `URL:${icsEscape(appUrl)}`
        );
        pushAlarm(15, `Your next ${cleanWs} lesson is waiting!`);
        lines.push('END:VEVENT');
      }
    } else if (plan.mode === 'scheduled' && plan.schedule) {
      const leadMin = Number.isFinite(Number(plan.sessionLeadMin)) ? plan.sessionLeadMin : 30;
      for (const ses of plan.schedule.sessions || []) {
        const days = cleanDays(ses.days, []);
        if (days.length === 0) continue;
        const byDay = days.map((d) => ICS_DAY_CODES[d]).join(',');
        let firstMs = Infinity;
        for (const d of days) {
          const ts = nextWeeklyOccurrenceMs(d, ses.time || '10:00', nowMs);
          if (ts < firstMs) firstMs = ts;
        }
        const endMs = firstMs + (ses.durationMin || 90) * 60 * 1000;
        lines.push(
          'BEGIN:VEVENT',
          `UID:threads-ses-${icsEscape(ses.id)}@threads`,
          `DTSTAMP:${dtStamp}`,
          `DTSTART:${formatIcsUtc(firstMs)}`,
          `DTEND:${formatIcsUtc(endMs)}`,
          `RRULE:FREQ=WEEKLY;BYDAY=${byDay}`,
          `SUMMARY:${icsEscape(`${cleanWs} — ${ses.title}`)}`,
          ...(ses.location ? [`LOCATION:${icsEscape(ses.location)}`] : []),
          `DESCRIPTION:${icsEscape(`Open in Threads: ${appUrl}`)}`,
          `URL:${icsEscape(appUrl)}`
        );
        if (leadMin > 0) {
          pushAlarm(leadMin, `${ses.title}${ses.location ? ` (${ses.location})` : ''} starts soon`);
        }
        lines.push('END:VEVENT');
      }

      const leadHours = Array.isArray(plan.deadlineLeadHours) && plan.deadlineLeadHours.length > 0
        ? plan.deadlineLeadHours
        : [24, 2];
      for (const dl of plan.schedule.deadlines || []) {
        const endMs = dl.dueAt + (dl.kind === 'exam' ? 2 * 60 : 30) * 60 * 1000;
        lines.push(
          'BEGIN:VEVENT',
          `UID:threads-due-${icsEscape(dl.id)}@threads`,
          `DTSTAMP:${dtStamp}`,
          `DTSTART:${formatIcsUtc(dl.dueAt)}`,
          `DTEND:${formatIcsUtc(endMs)}`,
          `SUMMARY:${icsEscape(`${cleanWs} — ${dl.title}`)}`,
          ...(dl.location ? [`LOCATION:${icsEscape(dl.location)}`] : []),
          `DESCRIPTION:${icsEscape(`Open in Threads: ${appUrl}`)}`,
          `URL:${icsEscape(appUrl)}`
        );
        for (const h of leadHours) {
          pushAlarm(h * 60, `${dl.title} due in ${h}h`);
        }
        lines.push('END:VEVENT');
      }
    }

    lines.push('END:VCALENDAR');
    return lines.join('\r\n') + '\r\n';
  }

  /**
   * Builds a strictly zero-knowledge push schedule payload containing ONLY
   * numeric trigger times and opaque workspace IDs (never names, rooms, or titles).
   */
  function buildZeroKnowledgePushSchedulePayload(workspaces, nowMs = Date.now()) {
    const weeklySlots = [];
    const oneShotUtcMs = [];
    let tzOffsetMin = typeof Date === 'function' ? new Date(nowMs).getTimezoneOffset() : 0;

    for (const ws of Array.isArray(workspaces) ? workspaces : []) {
      const plan = ws && ws.studyPlan;
      if (!ws || !ws.id || !plan || !plan.enabled) continue;
      if (Number.isFinite(Number(plan.tzOffsetMin))) {
        tzOffsetMin = Math.round(Number(plan.tzOffsetMin));
      }
      const wsId = String(ws.id).replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 40);
      if (!wsId) continue;

      if (plan.mode === 'self_paced') {
        const { minuteOfDay } = parseTimeHHMM(plan.time || '18:00');
        for (const day of cleanDays(plan.days, [])) {
          if (weeklySlots.length >= 32) break;
          weeklySlots.push({ wsId, day, minuteOfDay });
        }
      } else if (plan.mode === 'scheduled' && plan.schedule) {
        const leadMin = Number.isFinite(Number(plan.sessionLeadMin)) ? plan.sessionLeadMin : 30;
        for (const ses of plan.schedule.sessions || []) {
          const { minuteOfDay } = parseTimeHHMM(ses.time || '10:00');
          for (const day of cleanDays(ses.days, [])) {
            if (weeklySlots.length >= 32) break;
            let trigMin = minuteOfDay - leadMin;
            let trigDay = day;
            if (trigMin < 0) {
              trigMin += 1440;
              trigDay = (trigDay + 6) % 7;
            }
            weeklySlots.push({ wsId, day: trigDay, minuteOfDay: trigMin });
          }
        }
        const doneIds = new Set(Array.isArray(plan.completedDeadlineIds) ? plan.completedDeadlineIds : []);
        const leadHours = Array.isArray(plan.deadlineLeadHours) ? plan.deadlineLeadHours : [24, 2];
        for (const dl of plan.schedule.deadlines || []) {
          if (doneIds.has(dl.id)) continue;
          for (const h of leadHours) {
            const triggerAtMs = Math.round(dl.dueAt - h * 3600000);
            if (triggerAtMs > nowMs && oneShotUtcMs.length < 60) {
              oneShotUtcMs.push({ wsId, triggerAtMs });
            }
          }
        }
      }
    }

    oneShotUtcMs.sort((a, b) => a.triggerAtMs - b.triggerAtMs);
    return {
      tzOffsetMin,
      weeklySlots: weeklySlots.slice(0, 32),
      oneShotUtcMs: oneShotUtcMs.slice(0, 60),
    };
  }

  function buildLocalPushCacheSnapshot(workspaces, threads = [], studyAnnotations = {}, nowMs = Date.now()) {
    const map = {};
    for (const ws of Array.isArray(workspaces) ? workspaces : []) {
      const plan = ws && ws.studyPlan;
      if (!ws || !ws.id || !plan || !plan.enabled) continue;
      const wsThreads = (Array.isArray(threads) ? threads : []).filter((t) => {
        if (!t) return false;
        const tid = typeof t.workspaceId === 'string' && t.workspaceId.trim() ? t.workspaceId.trim() : 'personal';
        return tid === ws.id;
      });
      if (plan.mode === 'self_paced') {
        const prog = computeNextSelfPacedNode(wsThreads, studyAnnotations);
        map[ws.id] = {
          wsId: ws.id,
          wsName: cleanStr(ws.name, 48) || 'Course',
          mode: 'self_paced',
          nextNode: prog.next ? { threadId: prog.next.threadId, nodeId: prog.next.nodeId, title: prog.next.nodeTitle } : null,
          completed: prog.completed,
        };
      } else if (plan.mode === 'scheduled') {
        const upcoming = computeUpcomingScheduledEvents(plan, wsThreads, studyAnnotations, nowMs)
          .filter((ev) => !ev.completed && ev.startAt >= nowMs - 15 * 60 * 1000)
          .slice(0, 5)
          .map((ev) => ({
            entryType: ev.entryType,
            kind: ev.kind,
            title: ev.title,
            location: ev.location || '',
            startAt: ev.startAt,
            threadId: ev.threadId || '',
          }));
        map[ws.id] = {
          wsId: ws.id,
          wsName: cleanStr(ws.name, 48) || 'Course',
          mode: 'scheduled',
          upcoming,
        };
      }
    }
    return { updatedAt: nowMs, workspaces: map };
  }

  function findDueInAppReminders(workspaces, threads = [], studyAnnotations = {}, nowMs = Date.now()) {
    const due = [];
    const now = new Date(nowMs);
    const localDay = now.getDay();
    const localMin = now.getHours() * 60 + now.getMinutes();
    const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    for (const ws of Array.isArray(workspaces) ? workspaces : []) {
      const plan = ws && ws.studyPlan;
      if (!ws || !ws.id || !plan || !plan.enabled) continue;
      const seen = new Set(Array.isArray(plan.lastNotifiedKeys) ? plan.lastNotifiedKeys : []);
      const wsThreads = (Array.isArray(threads) ? threads : []).filter((t) => {
        if (!t) return false;
        const tid = typeof t.workspaceId === 'string' && t.workspaceId.trim() ? t.workspaceId.trim() : 'personal';
        return tid === ws.id;
      });

      if (plan.mode === 'self_paced') {
        const prog = computeNextSelfPacedNode(wsThreads, studyAnnotations);
        if (prog.completed || !prog.next) continue;
        const { minuteOfDay } = parseTimeHHMM(plan.time || '18:00');
        const dedupeKey = `sp:${ws.id}:${dateKey}:${prog.next.nodeId}`;
        if (cleanDays(plan.days, []).includes(localDay) && localMin >= minuteOfDay && localMin <= minuteOfDay + 59 && !seen.has(dedupeKey)) {
          due.push({
            wsId: ws.id,
            dedupeKey,
            title: `📚 ${ws.name}`,
            body: `Your ${prog.next.nodeTitle} is waiting!`,
            threadId: prog.next.threadId,
            nodeId: prog.next.nodeId,
          });
        }
      } else if (plan.mode === 'scheduled' && plan.schedule) {
        const leadMin = Number.isFinite(Number(plan.sessionLeadMin)) ? plan.sessionLeadMin : 30;
        for (const ses of plan.schedule.sessions || []) {
          if (!cleanDays(ses.days, []).includes(localDay)) continue;
          const { minuteOfDay } = parseTimeHHMM(ses.time || '10:00');
          const trigMin = minuteOfDay - leadMin;
          const dedupeKey = `ses:${ws.id}:${ses.id}:${dateKey}`;
          if (localMin >= trigMin && localMin <= minuteOfDay + 15 && !seen.has(dedupeKey)) {
            due.push({
              wsId: ws.id,
              dedupeKey,
              title: `📅 ${ws.name}`,
              body: `${ses.title} at ${ses.time}${ses.location ? ` · ${ses.location}` : ''}`,
              threadId: '',
              nodeId: '',
            });
          }
        }
        const events = computeUpcomingScheduledEvents(plan, wsThreads, studyAnnotations, nowMs);
        const leadHours = Array.isArray(plan.deadlineLeadHours) ? plan.deadlineLeadHours : [24, 2];
        for (const ev of events) {
          if (ev.entryType !== 'deadline' || ev.completed) continue;
          for (const h of leadHours) {
            const triggerAt = ev.startAt - h * 3600000;
            const dedupeKey = `due:${ws.id}:${ev.id}:${h}h`;
            if (nowMs >= triggerAt && nowMs <= triggerAt + 60 * 60 * 1000 && !seen.has(dedupeKey)) {
              due.push({
                wsId: ws.id,
                dedupeKey,
                title: `⏰ ${ws.name}`,
                body: `${ev.title} due in ~${h}h${ev.location ? ` · ${ev.location}` : ''}`,
                threadId: ev.threadId || '',
                nodeId: ev.nodeId || '',
              });
            }
          }
        }
      }
    }
    return due;
  }

  const api = {
    COURSE_SCHEDULE_MODES,
    COURSE_SESSION_KINDS,
    COURSE_DEADLINE_KINDS,
    ICS_DAY_CODES,
    DAY_LABELS_SHORT,
    sanitizeCourseSchedule,
    sanitizeStudentStudyPlan,
    computeNextSelfPacedNode,
    computeUpcomingScheduledEvents,
    buildCourseScheduleIcs,
    buildZeroKnowledgePushSchedulePayload,
    buildLocalPushCacheSnapshot,
    findDueInAppReminders,
  };

  window.ThreadsCourseSchedule = api;
  if (window.ThreadsDomain) {
    Object.assign(window.ThreadsDomain, api);
  }
})();
