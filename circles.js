(() => {
  'use strict';

  const THEME_KEY = 'threads_theme_v1';
  const LANG_KEY = 'threads_lang_v1';
  const LOCAL_CIRCLES_KEY = 'threads_circles_local_v1';
  const FLAGGED_KEY = 'threads_flagged_ids_v1';
  const DEFAULT_RELAY_URL =
    (window.ThreadsConfig && window.ThreadsConfig.DEFAULT_RELAY_URL) ||
    'https://threads-zk-relay.xthreads.workers.dev';
  const REMOVED_DEMO_IDS = new Set([
    'aarhus-harbor-walk-2026',
    'aarhus-laptop-purpose-2026',
    'cph-womens-walk-2026',
    'malmo-silent-cowork-2026',
    'cph-language-swap-2026',
  ]);

  const COPY = {
    en: {
      backToApp: '← Open App',
      navTitle: 'Local Circles',
      heroTitle: 'Local Circles — Small 4–6 Person Mini-Crews',
      heroSub:
        'Real friendships grow from shared activities, small safe groups, and seeing the same 4–5 people three times—never awkward 1-on-1 random chat or crowded events.',
      hostBtn: 'Host a Circle',
      rules: [
        '✓ 4–6 seats max',
        '✓ Public venues only',
        '✓ Activity-first & respectful',
        '✓ 3-week mini-crews',
        '✓ Vouched hosts',
      ],
      demoBanner:
        'Showing sample Northern Europe circles. Click "Host a Circle" to start a real 4–6 seat mini-crew in your city.',
      searchPlaceholder: 'Search city, walk, coffee, language, library...',
      all: 'All',
      mixed: 'Mixed',
      women_only: 'Women-Only',
      walk: 'Walk & Coffee',
      purpose: 'Do Good Together',
      cowork: 'Co-Working',
      language: 'Language Swap',
      platonic: 'Activity-First',
      miniCrew: '3-Week Mini-Crew',
      when: 'When',
      where: 'Public Venue',
      host: 'Host',
      vouchedBy: 'Vouched by',
      icebreaker: 'Icebreaker',
      seatsFilled: 'seats filled',
      spotsLeft: 'spots left',
      spotLeft: 'spot left',
      full: 'Table Full',
      takeSeat: 'Take a Seat (Join Thread)',
      noResults: 'No matching circles in this filter yet.',
      reportBtn: 'Report',
      reportConfirm: 'Report this club as spam, misleading, or unsafe? It will be hidden for you immediately.',
      reportDone: '✓ Reported — thank you for keeping Local Circles safe.',
    },
    ar: {
      backToApp: '← فتح التطبيق',
      navTitle: 'دوائر محلية',
      heroTitle: 'دوائر محلية — مجموعات صغيرة من ٤–٦ أشخاص',
      heroSub:
        'الصداقات الحقيقية تنمو عبر أنشطة مشتركة، مجموعات صغيرة وآمنة، ولقاء نفس الأشخاص ٣ مرات—وليست عبر محادثات عشوائية محرجة أو تجمعات مزدحمة.',
      hostBtn: 'استضافة دائرة',
      rules: [
        '✓ ٤–٦ مقاعد كحد أقصى',
        '✓ أماكن عامة فقط',
        '✓ نشاط هادف ومحترم (ليس للمواعدة)',
        '✓ ٣ أسابيع متتالية',
        '✓ مضيفون معتمدون',
      ],
      demoBanner:
        'يتم عرض دوائر تجريبية في شمال أوروبا. اضغط "استضافة دائرة" لبدء مجموعة حقيقية من ٤–٦ أشخاص في مدينتك.',
      searchPlaceholder: 'ابحث بالمدينة أو المشي أو القهوة أو اللغات...',
      all: 'الكل',
      mixed: 'مختلط',
      women_only: 'للنساء فقط',
      walk: 'مشي وقهوة',
      purpose: 'عمل خيري مشترك',
      cowork: 'عمل هادئ مشترك',
      language: 'تبادل لغات',
      platonic: 'نشاط هادف',
      miniCrew: '٣ أسابيع',
      when: 'الموعد',
      where: 'المكان العام',
      host: 'المضيف',
      vouchedBy: 'معتمد من',
      icebreaker: 'سؤال التعارف',
      seatsFilled: 'مقاعد محجوزة',
      spotsLeft: 'مقاعد متبقية',
      spotLeft: 'مقعد متبقٍ',
      full: 'اكتملت المقاعد',
      takeSeat: 'احجز مقعداً (انضم للمحادثة)',
      noResults: 'لا توجد دوائر مطابقة حالياً.',
      reportBtn: 'إبلاغ',
      reportConfirm: 'هل تريد الإبلاغ عن هذه الدائرة كمزعجة أو غير آمنة؟ سيتم إخفاؤها لديك فوراً.',
      reportDone: '✓ تم الإبلاغ — شكراً لمساعدتك في حماية المجتمع.',
    },
  };

  let lang = detectLang();
  let audienceFilter = 'all';
  let activityFilter = 'all';
  let searchQuery = '';
  let dataset = { version: 1, isDemo: true, circles: [] };
  let developersMap = new Map();
  let toastTimer = null;

  function getActiveDevGithub() {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = (params.get('dev') || '').trim().replace(/^@/, '');
      if (fromUrl && /^[a-zA-Z0-9-]{1,39}$/.test(fromUrl)) {
        sessionStorage.setItem('threads_dev_github_v1', fromUrl);
        return fromUrl;
      }
      return sessionStorage.getItem('threads_dev_github_v1') || '';
    } catch {
      return '';
    }
  }

  function resolveDevInfo(item, fp) {
    const cleanFp = (fp || '').trim();
    if (cleanFp && developersMap.has(cleanFp)) return developersMap.get(cleanFp);
    if (item && item.isDevTest) return { github: item.devGithub || 'developer', name: '' };
    return null;
  }

  function createDevTestBadge(devInfo, fp) {
    const badge = document.createElement('span');
    badge.className = 'dev-test-badge';
    const label = lang === 'ar' ? '🛠 عنصر تجريبي من مطوّر · ' : '🛠 Demo / Test Item · ';
    badge.appendChild(document.createTextNode(label));
    if (devInfo.github && /^[a-zA-Z0-9-]{1,39}$/.test(devInfo.github)) {
      const link = document.createElement('a');
      link.href = `https://github.com/${devInfo.github}`;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = `@${devInfo.github}`;
      badge.appendChild(link);
    } else {
      badge.appendChild(document.createTextNode(devInfo.name || 'dev'));
    }
    if (fp) badge.appendChild(document.createTextNode(` (${fp})`));
    return badge;
  }

  const el = {
    openAppLink: document.getElementById('open-app-link'),
    navBrandTitle: document.getElementById('nav-brand-title'),
    langToggle: document.getElementById('circle-lang-toggle'),
    themeToggle: document.getElementById('circle-theme-toggle'),
    heroTitle: document.getElementById('hero-title'),
    heroSubtitle: document.getElementById('hero-subtitle'),
    hostCircleBtn: document.getElementById('host-circle-btn'),
    rulesStrip: document.getElementById('rules-strip'),
    demoBanner: document.getElementById('demo-banner'),
    demoBannerText: document.getElementById('demo-banner-text'),
    search: document.getElementById('circle-search'),
    audienceFilters: document.getElementById('audience-filters'),
    activityFilters: document.getElementById('activity-filters'),
    grid: document.getElementById('circle-grid'),

    hostModal: document.getElementById('host-modal'),
    hostCloseBtn: document.getElementById('host-close-btn'),
    hostCancelBtn: document.getElementById('host-cancel-btn'),
    hostForm: document.getElementById('host-form'),
    hTitle: document.getElementById('h-title'),
    hCity: document.getElementById('h-city'),
    hSeats: document.getElementById('h-seats'),
    hActivity: document.getElementById('h-activity'),
    hAudience: document.getElementById('h-audience'),
    hSchedule: document.getElementById('h-schedule'),
    hVenue: document.getElementById('h-venue'),
    hHost: document.getElementById('h-host'),
    hVoucher: document.getElementById('h-voucher'),
    hIcebreaker: document.getElementById('h-icebreaker'),
    hSummary: document.getElementById('h-summary'),
    hPlatonicCheck: document.getElementById('h-platonic-check'),
    hostSubmitBtn: document.getElementById('host-submit-btn'),
    toast: document.getElementById('circle-toast'),
  };

  function detectLang() {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      if (saved === 'en' || saved === 'ar') return saved;
    } catch {
      // ignore
    }
    return navigator.language && navigator.language.toLowerCase().startsWith('ar') ? 'ar' : 'en';
  }

  function c(key) {
    return (COPY[lang] && COPY[lang][key]) || COPY.en[key] || key;
  }

  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, 2600);
  }

  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem(THEME_KEY);
    } catch {
      saved = null;
    }
    const prefersDark =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.setAttribute('data-theme', saved || (prefersDark ? 'dark' : 'light'));
  }

  function toggleTheme() {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // ignore
    }
  }

  function applyLang() {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    el.langToggle.textContent = lang === 'ar' ? 'EN' : 'AR';
    el.openAppLink.textContent = c('backToApp');
    el.navBrandTitle.textContent = c('navTitle');
    el.heroTitle.textContent = c('heroTitle');
    el.heroSubtitle.textContent = c('heroSub');
    el.hostCircleBtn.textContent = c('hostBtn');
    el.demoBannerText.textContent = c('demoBanner');
    el.search.placeholder = c('searchPlaceholder');

    el.rulesStrip.innerHTML = '';
    for (const r of c('rules')) {
      const chip = document.createElement('span');
      chip.className = 'participant-chip';
      chip.textContent = r;
      el.rulesStrip.appendChild(chip);
    }
  }

  function renderFilters() {
    el.audienceFilters.innerHTML = '';
    for (const val of ['all', 'mixed', 'women_only']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `entry-pill${audienceFilter === val ? ' is-active' : ''}`;
      btn.textContent = c(val);
      btn.addEventListener('click', () => {
        audienceFilter = val;
        renderFilters();
        renderGrid();
      });
      el.audienceFilters.appendChild(btn);
    }

    el.activityFilters.innerHTML = '';
    for (const val of ['all', 'walk', 'purpose', 'cowork', 'language']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `entry-pill${activityFilter === val ? ' is-active' : ''}`;
      btn.textContent = c(val);
      btn.addEventListener('click', () => {
        activityFilter = val;
        renderFilters();
        renderGrid();
      });
      el.activityFilters.appendChild(btn);
    }
  }

  function getFlaggedSet() {
    try {
      const raw = localStorage.getItem(FLAGGED_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
  }

  async function flagCircle(circleId) {
    if (!window.confirm(c('reportConfirm'))) return;
    const set = getFlaggedSet();
    set.add(circleId);
    try {
      localStorage.setItem(FLAGGED_KEY, JSON.stringify(Array.from(set)));
    } catch {
      // ignore
    }
    try {
      await fetch(`${DEFAULT_RELAY_URL}/board/circles/flag`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: circleId }),
      });
    } catch {
      // hidden locally even if offline
    }
    renderGrid();
    showToast(c('reportDone'));
  }

  function renderGrid() {
    const flagged = getFlaggedSet();
    const q = searchQuery.trim().toLowerCase();
    const list = (dataset.circles || []).filter((item) => {
      if (flagged.has(item.id)) return false;
      if (audienceFilter !== 'all' && item.audience !== audienceFilter) return false;
      if (activityFilter !== 'all' && item.activity !== activityFilter) return false;
      if (!q) return true;
      const loc = item[lang] || item.en;
      const hay = `${loc.title} ${loc.city} ${loc.venue} ${loc.summary} ${item.vouchedBy || ''}`.toLowerCase();
      return hay.includes(q);
    });

    el.grid.innerHTML = '';
    if (list.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'media-empty';
      empty.textContent = c('noResults');
      el.grid.appendChild(empty);
      return;
    }

    for (const item of list) {
      const loc = item[lang] || item.en;
      const left = Math.max(0, (item.seatsMax || 5) - (item.seatsTaken || 0));
      const pct = Math.min(100, Math.round(((item.seatsTaken || 0) / (item.seatsMax || 5)) * 100));

      const card = document.createElement('article');
      card.className = 'circle-card';

      const top = document.createElement('div');
      top.className = 'circle-top';
      const head = document.createElement('div');
      const title = document.createElement('h2');
      title.className = 'circle-title';
      title.textContent = loc.title;
      const city = document.createElement('div');
      city.className = 'circle-city';
      city.textContent = loc.city;
      head.append(title, city);
      top.appendChild(head);

      const badges = document.createElement('div');
      badges.className = 'circle-badges';

      const plat = document.createElement('span');
      plat.className = 'privacy-badge';
      plat.textContent = c('platonic');
      badges.appendChild(plat);

      const crew = document.createElement('span');
      crew.className = 'participant-chip';
      crew.textContent = c('miniCrew');
      badges.appendChild(crew);

      if (item.audience === 'women_only') {
        const wb = document.createElement('span');
        wb.className = 'badge-women';
        wb.textContent = c('women_only');
        badges.appendChild(wb);
      }

      if (item.activity === 'purpose') {
        const pb = document.createElement('span');
        pb.className = 'badge-purpose';
        pb.textContent = c('purpose');
        badges.appendChild(pb);
      }

      const devInfo = resolveDevInfo(item, item.hostFingerprint);
      if (devInfo) {
        badges.appendChild(createDevTestBadge(devInfo, item.hostFingerprint));
      }
      if (item.id) {
        const idChip = document.createElement('button');
        idChip.type = 'button';
        idChip.className = 'public-id-chip';
        idChip.title = `ID: ${item.id}`;
        idChip.textContent = lang === 'ar' ? `نادٍ ${item.id}` : `club ${item.id}`;
        idChip.addEventListener('click', (e) => {
          e.stopPropagation();
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(item.id).then(() => showToast(`✓ Copied ID: ${item.id}`)).catch(() => {});
          }
        });
        badges.appendChild(idChip);
      }

      const details = document.createElement('div');
      details.className = 'circle-details';
      const row1 = document.createElement('div');
      row1.innerHTML = `<strong>${c('when')}:</strong> `;
      row1.appendChild(document.createTextNode(loc.schedule));
      const row2 = document.createElement('div');
      row2.innerHTML = `<strong>${c('where')}:</strong> `;
      row2.appendChild(document.createTextNode(loc.venue));
      const row3 = document.createElement('div');
      row3.innerHTML = `<strong>${c('host')}:</strong> `;
      row3.appendChild(document.createTextNode(`${item.hostName} · ✓ ${c('vouchedBy')}: ${item.vouchedBy}`));
      details.append(row1, row2, row3);

      const summary = document.createElement('p');
      summary.className = 'circle-summary';
      summary.textContent = loc.summary;

      const ice = document.createElement('div');
      ice.className = 'icebreaker-box';
      ice.innerHTML = `<strong>${c('icebreaker')}:</strong> `;
      ice.appendChild(document.createTextNode(loc.icebreaker));

      const seatWrap = document.createElement('div');
      seatWrap.className = 'seat-wrap';
      const seatRow = document.createElement('div');
      seatRow.className = 'seat-label-row';
      const sLeft = document.createElement('span');
      sLeft.textContent = `${item.seatsTaken} / ${item.seatsMax} ${c('seatsFilled')}`;
      const sRight = document.createElement('span');
      sRight.textContent =
        left === 0 ? c('full') : `${left} ${left === 1 ? c('spotLeft') : c('spotsLeft')}`;
      seatRow.append(sLeft, sRight);

      const track = document.createElement('div');
      track.className = 'seat-track';
      const fill = document.createElement('div');
      fill.className = 'seat-fill';
      fill.style.width = `${pct}%`;
      track.appendChild(fill);
      seatWrap.append(seatRow, track);

      const actions = document.createElement('div');
      actions.className = 'circle-actions';
      if (left > 0) {
        const joinLink = document.createElement('a');
        joinLink.className = 'btn btn-primary small-btn';
        joinLink.textContent = c('takeSeat');
        joinLink.href =
          item.liveLink && item.liveLink.includes('#live=')
            ? item.liveLink
            : `./index.html?circle=${encodeURIComponent(item.id)}`;
        actions.appendChild(joinLink);
      } else {
        const fullSpan = document.createElement('span');
        fullSpan.className = 'published-time';
        fullSpan.textContent = c('full');
        actions.appendChild(fullSpan);
      }

      const flagBtn = document.createElement('button');
      flagBtn.type = 'button';
      flagBtn.className = 'flag-link-btn';
      flagBtn.title = c('reportBtn');
      flagBtn.textContent = `⚑ ${c('reportBtn')}`;
      flagBtn.addEventListener('click', () => flagCircle(item.id));
      actions.appendChild(flagBtn);

      card.append(top, badges, details, summary, ice, seatWrap, actions);
      el.grid.appendChild(card);
    }
  }

  async function createAutoLiveGroupThread({ circleId, title, city, schedule, venue, hostName, vouchedBy, icebreaker, summary }) {
    const initRes = await window.ThreadsStorage.init();
    const state = initRes.state;
    let identity = await window.ThreadsStorage.getIdentity();
    if (!identity) {
      identity = await window.ThreadsCrypto.generateSigningIdentity(hostName, `Host · ${vouchedBy}`);
      identity.nameConfirmed = true;
      await window.ThreadsStorage.saveIdentity(identity);
    }

    const syncCfg = await window.ThreadsStorage.getSyncConfig();
    const relayUrl =
      (syncCfg && !syncCfg.disabled && syncCfg.relayUrl) || DEFAULT_RELAY_URL;

    const now = Date.now();
    const threadId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `club-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

    const thread = {
      id: threadId,
      title,
      color: '#10b981',
      pinned: false,
      verifiable: true,
      listingCategory: 'club',
      listingId: circleId || '',
      listedOnBoard: true,
      createdAt: now,
      updatedAt: now,
      messages: [],
      anchors: [],
    };
    thread.genesisHash = await window.ThreadsChain.computeGenesisHash(thread);

    const welcomeText =
      `${title} (${city})\n` +
      `Schedule: ${schedule}\n` +
      `Public Venue: ${venue}\n` +
      `Host: ${hostName} · Vouched by: ${vouchedBy}\n` +
      `Activity-First & Respectful · 3-Week Mini-Crew\n\n` +
      `${summary}\n\n` +
      `Icebreaker: ${icebreaker}`;

    const node1 = await window.ThreadsChain.createSignedNode({
      thread,
      identity,
      kind: 'decision',
      text: welcomeText,
      attachments: [],
      id: `m-${now.toString(36)}`,
    });
    thread.messages.push(node1);
    thread.updatedAt = node1.createdAt;

    await window.ThreadsSync.ensureThreadSyncMeta(thread, relayUrl);
    await window.ThreadsSync.pushThread(thread);

    if (!initRes.locked) {
      state.threads.unshift(thread);
      state.activeThreadId = thread.id;
      await window.ThreadsStorage.saveState(state);
    }

    const baseAppUrl = new URL('./index.html', window.location.href).href;
    return window.ThreadsSync.createLiveActionLink(baseAppUrl, thread);
  }

  async function handleHostSubmit(e) {
    e.preventDefault();
    if (!el.hPlatonicCheck.checked) return;
    const seatsMax = Math.min(6, Math.max(4, parseInt(el.hSeats.value, 10) || 5));

    const formVals = {
      title: el.hTitle.value.trim(),
      city: el.hCity.value.trim(),
      schedule: el.hSchedule.value.trim(),
      venue: el.hVenue.value.trim(),
      hostName: el.hHost.value.trim(),
      vouchedBy: el.hVoucher.value.trim(),
      icebreaker: el.hIcebreaker.value.trim(),
      summary: el.hSummary.value.trim(),
    };

    const circleId = `circle-${Date.now().toString(36)}`;
    el.hostSubmitBtn.disabled = true;
    el.hostSubmitBtn.textContent = 'Creating live group…';
    let liveLink = '';
    try {
      liveLink = await createAutoLiveGroupThread({ ...formVals, circleId });
    } catch {
      liveLink = '';
    } finally {
      el.hostSubmitBtn.disabled = false;
      el.hostSubmitBtn.textContent = 'Publish Circle';
    }

    const devGithub = getActiveDevGithub();
    let hostFp = '';
    try {
      const ident = await window.ThreadsStorage.getIdentity();
      if (ident && ident.fingerprint) hostFp = ident.fingerprint;
    } catch {
      // ignore
    }

    const entry = {
      id: circleId,
      activity: el.hActivity.value,
      audience: el.hAudience.value,
      seatsTaken: 1,
      seatsMax,
      weeks: 3,
      vouchedBy: formVals.vouchedBy,
      hostName: formVals.hostName,
      hostFingerprint: hostFp,
      ...(devGithub ? { isDevTest: true, devGithub } : {}),
      liveLink,
      en: {
        title: formVals.title,
        city: formVals.city,
        schedule: formVals.schedule,
        venue: formVals.venue,
        summary: formVals.summary,
        icebreaker: formVals.icebreaker,
      },
      ar: {
        title: formVals.title,
        city: formVals.city,
        schedule: formVals.schedule,
        venue: formVals.venue,
        summary: formVals.summary,
        icebreaker: formVals.icebreaker,
      },
    };

    // Publish club to shared Cloudflare board so everyone sees it across devices
    try {
      await fetch(`${DEFAULT_RELAY_URL}/board/circles`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item: entry }),
      });
    } catch {
      // localStorage fallback below
    }

    dataset.circles = [entry, ...(dataset.circles || [])];
    dataset.isDemo = false;
    el.demoBanner.hidden = true;
    try {
      localStorage.setItem(LOCAL_CIRCLES_KEY, JSON.stringify(dataset));
    } catch {
      // ignore
    }
    el.hostModal.hidden = true;
    el.hostForm.reset();
    renderGrid();
    showToast(
      liveLink
        ? '✓ Circle live! Encrypted group thread created & added to your app.'
        : 'Circle saved locally (relay offline).'
    );
  }

  async function init() {
    initTheme();
    applyLang();

    el.themeToggle.addEventListener('click', toggleTheme);
    el.langToggle.addEventListener('click', () => {
      lang = lang === 'ar' ? 'en' : 'ar';
      try {
        localStorage.setItem(LANG_KEY, lang);
      } catch {
        // ignore
      }
      applyLang();
      renderFilters();
      renderGrid();
    });

    el.search.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderGrid();
    });

    el.hostCircleBtn.addEventListener('click', () => (el.hostModal.hidden = false));
    el.hostCloseBtn.addEventListener('click', () => (el.hostModal.hidden = true));
    el.hostCancelBtn.addEventListener('click', () => (el.hostModal.hidden = true));
    el.hostModal.addEventListener('click', (e) => {
      if (e.target === el.hostModal) el.hostModal.hidden = true;
    });
    el.hostForm.addEventListener('submit', handleHostSubmit);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') el.hostModal.hidden = true;
    });

    try {
      const dRes = await fetch('./developers.json');
      if (dRes.ok) {
        const dData = await dRes.json();
        for (const dev of dData.developers || []) {
          if (!dev) continue;
          const fps = Array.isArray(dev.fingerprints)
            ? dev.fingerprints
            : dev.fingerprint
              ? [dev.fingerprint]
              : [];
          for (const f of fps) {
            if (f) developersMap.set(String(f).trim(), dev);
          }
        }
      }
    } catch {
      // ignore
    }

    let staticCircles = { version: 1, isDemo: false, circles: [] };
    try {
      const res = await fetch('./circles.json', { cache: 'no-store' });
      if (res.ok) staticCircles = await res.json();
    } catch {
      // ignore
    }

    let remoteCircles = null;
    try {
      const rRes = await fetch(`${DEFAULT_RELAY_URL}/board/circles`, { cache: 'no-store' });
      if (rRes.ok) {
        const rData = await rRes.json();
        if (Array.isArray(rData.items)) remoteCircles = rData.items;
      }
    } catch {
      remoteCircles = null;
    }

    let sourceLists;
    if (remoteCircles !== null) {
      sourceLists = [remoteCircles, staticCircles.circles || []];
    } else {
      // Offline fallback only when remote is unreachable
      let localCircles = [];
      try {
        const raw = localStorage.getItem(LOCAL_CIRCLES_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.circles)) {
            localCircles = parsed.circles.filter((x) => x && !REMOVED_DEMO_IDS.has(x.id));
          }
        }
      } catch {
        // ignore
      }
      sourceLists = [localCircles, staticCircles.circles || []];
    }

    const seen = new Set();
    const merged = [];
    for (const list of sourceLists) {
      for (const item of list) {
        if (!item || !item.id || seen.has(item.id)) continue;
        seen.add(item.id);
        merged.push(item);
      }
    }
    dataset = {
      version: 1,
      isDemo: false,
      circles: merged,
    };
    if (remoteCircles !== null) {
      try {
        localStorage.setItem(LOCAL_CIRCLES_KEY, JSON.stringify(dataset));
      } catch {
        // ignore
      }
    }

    el.demoBanner.hidden = !dataset.isDemo;
    renderFilters();
    renderGrid();

    if (new URLSearchParams(window.location.search).get('host') === '1') {
      el.hostModal.hidden = false;
      if (window.history && window.history.replaceState) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    }
  }

  init();
})();
