(() => {
  'use strict';

  const THEME_KEY = 'threads_theme_v1';
  const LANG_KEY = 'threads_lang_v1';
  const LOCAL_INTROS_KEY = 'threads_intros_local_v1';
  const DEFAULT_RELAY_URL = 'https://threads-zk-relay.xthreads.workers.dev';

  const COPY = {
    en: {
      backToApp: '← Open App',
      navTitle: 'Vouched Introductions',
      heroTitle: 'Private, Vouched Introductions',
      heroSub:
        'A dignified, women-first space. Women and families browse privately without ever posting a public profile—and initiate an end-to-end encrypted conversation only if values align.',
      addBtn: 'Add Profile',
      promises: [
        '✓ Open to browse · Everyone can see listed posts',
        '✓ Zero photos & zero identifiable info on women\'s listings',
        '✓ Mutual Family sign-off (Person ↔ Wali) required',
        '✓ Trusted Coordinator / Imam / Elder verification required',
      ],
      demoBanner:
        'Showing sample vouched profiles. Use "Vet & Add Profile" to verify a signed introduction (.vthread.json) with voucher sign-off.',
      searchPlaceholder: 'Search city, profession, or origin...',
      all: 'All',
      men: 'Men',
      women: 'Women (Anonymous)',
      europe: 'Europe',
      syria: 'Syria',
      yearsOld: 'yrs',
      vouchedBy: 'Vouched by',
      anonBadge: 'Anonymous · Family-Filtered',
      messageBtn: 'Start Private Message',
      requestFamilyBtn: 'Request Family Intro',
      noResults: 'No matching profiles found.',
    },
    ar: {
      backToApp: '← فتح التطبيق',
      navTitle: 'التعارف العائلي الموثّق',
      heroTitle: 'تعارف عائلي خاص وموثّق',
      heroSub:
        'مساحة محترمة تحمي خصوصية المرأة بالكامل. تتصفح المرأة أو أهلها الملفات الموثّقة بخصوصية تامة دون نشر أي ملف أو صورة، وتبدأ محادثة مشفّرة فقط عند التوافق.',
      addBtn: 'إضافة ملف تعارف',
      promises: [
        '✓ التصفّح مفتوح للجميع · يمكن للجميع رؤية المنشورات المُدرجة',
        '✓ بدون صور أو معلومات شخصية لملفات النساء',
        '✓ يتطلب توقيعاً متبادلاً للعائلة (الشخص ↔ الولي)',
        '✓ يتطلب توثيق منسّق / إمام / كبير عائلة موثّق',
      ],
      demoBanner:
        'يتم عرض ملفات تجريبية. استخدم "فحص وإضافة ملف" للتحقق من سجل تعارف موقّع (.vthread.json) ومعتمد من جهة ضامنة.',
      searchPlaceholder: 'ابحث بالمدينة أو المهنة أو الأصل...',
      all: 'الكل',
      men: 'رجال',
      women: 'نساء (مجهول الهوية)',
      europe: 'أوروبا',
      syria: 'سوريا',
      yearsOld: 'سنة',
      vouchedBy: 'معتمد من',
      anonBadge: 'مجهول الهوية · بإشراف الأهل',
      messageBtn: 'بدء محادثة خاصة ومشفّرة',
      requestFamilyBtn: 'طلب تعارف عبر الأهل',
      noResults: 'لا توجد ملفات مطابقة.',
    },
  };

  let lang = detectLang();
  let genderFilter = 'all';
  let regionFilter = 'all';
  let searchQuery = '';
  let dataset = { version: 1, isDemo: true, profiles: [] };
  let vettedCandidate = null;
  let toastTimer = null;

  const el = {
    openAppLink: document.getElementById('open-app-link'),
    navBrandTitle: document.getElementById('nav-brand-title'),
    langToggle: document.getElementById('intro-lang-toggle'),
    themeToggle: document.getElementById('intro-theme-toggle'),
    heroTitle: document.getElementById('hero-title'),
    heroSubtitle: document.getElementById('hero-subtitle'),
    addProfileBtn: document.getElementById('add-profile-btn'),
    privacyPromises: document.getElementById('privacy-promises'),
    demoBanner: document.getElementById('demo-banner'),
    demoBannerText: document.getElementById('demo-banner-text'),
    search: document.getElementById('intro-search'),
    genderFilters: document.getElementById('gender-filters'),
    regionFilters: document.getElementById('region-filters'),
    grid: document.getElementById('intro-grid'),

    vetModal: document.getElementById('vet-modal'),
    vetCloseBtn: document.getElementById('vet-close-btn'),
    vetCancelBtn: document.getElementById('vet-cancel-btn'),
    vetFormCancel: document.getElementById('vet-form-cancel'),
    vetDropzone: document.getElementById('vet-dropzone'),
    vetFileInput: document.getElementById('vet-file-input'),
    vetChecks: document.getElementById('vet-checks'),
    vetForm: document.getElementById('vet-form'),
    vetNofileFooter: document.getElementById('vet-nofile-footer'),
    vGender: document.getElementById('v-gender'),
    vName: document.getElementById('v-name'),
    vAge: document.getElementById('v-age'),
    vLocation: document.getElementById('v-location'),
    vRegion: document.getElementById('v-region'),
    vOrigin: document.getElementById('v-origin'),
    vProf: document.getElementById('v-prof'),
    vSummary: document.getElementById('v-summary'),
    vLiveLink: document.getElementById('v-livelink'),
    inquiryModal: document.getElementById('inquiry-modal'),
    inquiryCloseBtn: document.getElementById('inquiry-close-btn'),
    inquiryCancelBtn: document.getElementById('inquiry-cancel-btn'),
    inquiryForm: document.getElementById('inquiry-form'),
    inquiryTitle: document.getElementById('inquiry-modal-title'),
    inquirySub: document.getElementById('inquiry-modal-sub'),
    inqNameLabel: document.getElementById('inq-name-label'),
    inqTextLabel: document.getElementById('inq-text-label'),
    inqName: document.getElementById('inq-name'),
    inqText: document.getElementById('inq-text'),
    inquirySubmitBtn: document.getElementById('inquiry-submit-btn'),
    toast: document.getElementById('intro-toast'),
  };
  let activeInquiryProfile = null;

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
    el.addProfileBtn.textContent = c('addBtn');
    el.demoBannerText.textContent = c('demoBanner');
    el.search.placeholder = c('searchPlaceholder');

    el.privacyPromises.innerHTML = '';
    for (const p of c('promises')) {
      const chip = document.createElement('span');
      chip.className = 'participant-chip';
      chip.textContent = p;
      el.privacyPromises.appendChild(chip);
    }
  }

  function renderFilters() {
    el.genderFilters.innerHTML = '';
    for (const val of ['all', 'men', 'women']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `entry-pill${genderFilter === val ? ' is-active' : ''}`;
      btn.textContent = c(val);
      btn.addEventListener('click', () => {
        genderFilter = val;
        renderFilters();
        renderGrid();
      });
      el.genderFilters.appendChild(btn);
    }

    el.regionFilters.innerHTML = '';
    for (const val of ['all', 'europe', 'syria']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `entry-pill${regionFilter === val ? ' is-active' : ''}`;
      btn.textContent = c(val);
      btn.addEventListener('click', () => {
        regionFilter = val;
        renderFilters();
        renderGrid();
      });
      el.regionFilters.appendChild(btn);
    }
  }

  function renderGrid() {
    const q = searchQuery.trim().toLowerCase();
    const list = (dataset.profiles || []).filter((p) => {
      if (!p || !p.waliConfirmed || !p.waliFingerprint) return false;
      if (!p.coordinatorConfirmed || !p.coordinatorFingerprint) return false;
      if (genderFilter !== 'all' && (p.gender || 'men') !== genderFilter) return false;
      if (regionFilter !== 'all' && p.region !== regionFilter) return false;
      if (!q) return true;
      const loc = p[lang] || p.en;
      const hay = `${loc.name} ${loc.location} ${loc.origin} ${loc.profession} ${loc.summary} ${p.vouchedBy || ''}`.toLowerCase();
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

    for (const p of list) {
      const loc = p[lang] || p.en;
      const card = document.createElement('article');
      card.className = 'intro-card';

      const top = document.createElement('div');
      top.className = 'intro-top';
      const head = document.createElement('div');
      const name = document.createElement('h2');
      name.className = 'intro-name';
      name.textContent = `${loc.name} · ${p.age} ${c('yearsOld')}`;
      const meta = document.createElement('div');
      meta.className = 'intro-meta';
      meta.textContent = `${loc.location} · ${loc.origin}`;
      head.append(name, meta);
      top.appendChild(head);

      if (p.anonymous || p.gender === 'women') {
        const ab = document.createElement('span');
        ab.className = 'privacy-badge';
        ab.textContent = c('anonBadge');
        top.appendChild(ab);
      }

      const prof = document.createElement('div');
      prof.className = 'intro-prof';
      prof.textContent = loc.profession;

      const summary = document.createElement('p');
      summary.className = 'intro-summary';
      summary.textContent = loc.summary;

      const trust = document.createElement('div');
      trust.className = 'privacy-promises';
      trust.style.marginTop = '0';

      const coordChip = document.createElement('span');
      coordChip.className = 'participant-chip';
      coordChip.textContent =
        lang === 'ar'
          ? `المنسّق: ${p.coordinatorName || p.vouchedBy}`
          : `Coordinator: ${p.coordinatorName || p.vouchedBy}`;
      trust.appendChild(coordChip);

      const waliChip = document.createElement('span');
      waliChip.className = 'trust-tier-badge is-trusted';
      waliChip.textContent =
        lang === 'ar'
          ? `✓ الولي / العائلة: ${p.waliName || 'موقّع'}`
          : `✓ Wali / Family: ${p.waliName || 'Signed'}`;
      trust.appendChild(waliChip);

      const actions = document.createElement('div');
      actions.className = 'intro-actions';

      if (p.inquiryChannelId && p.inquiryKey) {
        const inqBtn = document.createElement('button');
        inqBtn.type = 'button';
        inqBtn.className = 'btn btn-primary small-btn';
        inqBtn.textContent = p.anonymous || p.gender === 'women' ? c('requestFamilyBtn') : c('messageBtn');
        inqBtn.addEventListener('click', () => openInquiryModal(p, loc));
        actions.appendChild(inqBtn);
      } else {
        const msgLink = document.createElement('a');
        msgLink.className = 'btn btn-primary small-btn';
        msgLink.textContent = p.anonymous || p.gender === 'women' ? c('requestFamilyBtn') : c('messageBtn');
        msgLink.href = `./index.html?intro=${encodeURIComponent(p.id)}`;
        actions.appendChild(msgLink);
      }

      card.append(top, prof, summary, trust, actions);
      el.grid.appendChild(card);
    }
  }

  function openInquiryModal(profile, loc) {
    activeInquiryProfile = profile;
    const isAr = lang === 'ar';
    if (el.inquiryTitle) {
      el.inquiryTitle.textContent = isAr
        ? `إرسال طلب تعارف خاص إلى ${loc.name}`
        : `Send Private Inquiry to ${loc.name}`;
    }
    if (el.inquirySub) {
      el.inquirySub.textContent = isAr
        ? 'رسالتك مشفّرة بالكامل وتصل بسرّية إلى العائلة والولي والمنسّق الموثّق فقط.'
        : 'Your message is end-to-end encrypted and delivered privately to the family, Wali, and Trusted Coordinator only.';
    }
    if (el.inqNameLabel) el.inqNameLabel.textContent = isAr ? 'الاسم والمدينة' : 'Your Name & City';
    if (el.inqTextLabel) {
      el.inqTextLabel.textContent = isAr
        ? 'نبذة مختصرة ووسيلة التواصل (واتساب / بريد / جهة عائلية)'
        : 'Introduction & Contact (WhatsApp / Email / Family Reference)';
    }
    if (el.inquiryCancelBtn) el.inquiryCancelBtn.textContent = isAr ? 'إلغاء' : 'Cancel';
    if (el.inquirySubmitBtn) {
      el.inquirySubmitBtn.textContent = isAr ? 'إرسال مشفّر' : 'Send Encrypted Inquiry';
      el.inquirySubmitBtn.disabled = false;
    }
    if (el.inqName) el.inqName.value = '';
    if (el.inqText) el.inqText.value = '';
    if (el.inquiryModal) {
      el.inquiryModal.hidden = false;
      requestAnimationFrame(() => el.inqName && el.inqName.focus());
    }
  }

  async function handleInquirySubmit(e) {
    e.preventDefault();
    if (!activeInquiryProfile || !activeInquiryProfile.inquiryChannelId || !activeInquiryProfile.inquiryKey) {
      return;
    }
    const senderName = (el.inqName && el.inqName.value.trim()) || '';
    const text = (el.inqText && el.inqText.value.trim()) || '';
    if (!senderName || !text) return;

    const isAr = lang === 'ar';
    if (el.inquirySubmitBtn) {
      el.inquirySubmitBtn.disabled = true;
      el.inquirySubmitBtn.textContent = isAr ? 'جارٍ التشفير والإرسال…' : 'Encrypting & Sending…';
    }
    try {
      const envelope = await window.ThreadsCrypto.encryptJSONWithRawKey(
        activeInquiryProfile.inquiryKey,
        {
          senderName,
          senderFp: '',
          text,
          createdAt: Date.now(),
        }
      );
      const res = await fetch(
        `${DEFAULT_RELAY_URL}/inbox/${encodeURIComponent(activeInquiryProfile.inquiryChannelId)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ envelope }),
        }
      );
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Request failed (${res.status})`);
      }
      el.inquiryModal.hidden = true;
      activeInquiryProfile = null;
      showToast(
        isAr
          ? '✓ تم إرسال طلبك بسرّية وتشفير إلى العائلة والولي والمنسّق!'
          : '✓ Encrypted inquiry delivered privately to the family, Wali & Coordinator!'
      );
    } catch (err) {
      showToast((err && err.message) || 'Could not send inquiry');
    } finally {
      if (el.inquirySubmitBtn) {
        el.inquirySubmitBtn.disabled = false;
        el.inquirySubmitBtn.textContent = isAr ? 'إرسال مشفّر' : 'Send Encrypted Inquiry';
      }
    }
  }

  function addCheck(cls, txt) {
    const d = document.createElement('div');
    d.className = `vet-check-item ${cls}`;
    d.textContent = txt;
    el.vetChecks.appendChild(d);
  }

  async function handleVetFile(file) {
    if (!file) return;
    el.vetChecks.innerHTML = '';
    el.vetChecks.hidden = false;
    try {
      const bundle = JSON.parse(await file.text());
      if (!bundle || bundle.format !== 'threads-verifiable-v1' || !bundle.thread) {
        throw new Error('Not a valid signed Threads record (.vthread.json).');
      }
      const ver = await window.ThreadsChain.verifyThreadChain(bundle.thread);
      if (!ver.valid) {
        addCheck('bad', `✗ Rejected — Tampering detected: ${ver.reason}`);
        el.vetForm.hidden = true;
        el.vetNofileFooter.hidden = false;
        vettedCandidate = null;
        return;
      }

      addCheck('ok', `✓ Signatures & hash chain verified (${ver.checkedNodes} signed entries)`);
      if (ver.participants.length >= 2) {
        const v = ver.participants[1];
        addCheck('ok', `✓ Vouched by independent reference: ${v.name}${v.role ? ` (${v.role})` : ''}`);
      } else {
        addCheck('warn', '⚠ Only 1 signer so far — strongly recommend an independent family/community voucher Sign-Off.');
      }

      vettedCandidate = { thread: bundle.thread, verification: ver };
      const firstText = (bundle.thread.messages && bundle.thread.messages[0] && bundle.thread.messages[0].text) || '';
      const p0 = ver.participants[0] || { name: '' };
      el.vName.value = p0.name || bundle.thread.title || '';
      el.vSummary.value = firstText.slice(0, 400);
      el.vetForm.hidden = false;
      el.vetNofileFooter.hidden = true;
    } catch (err) {
      addCheck('bad', `✗ ${err.message || 'Invalid file'}`);
      el.vetForm.hidden = true;
      el.vetNofileFooter.hidden = false;
      vettedCandidate = null;
    }
  }

  function handleVetSubmit(e) {
    e.preventDefault();
    if (!vettedCandidate) return;
    const { verification } = vettedCandidate;
    const p0 = verification.participants[0] || { name: el.vName.value.trim(), fingerprint: '' };
    const p1 = verification.participants[1] || { name: 'Community Curator', fingerprint: p0.fingerprint };

    const isWoman = el.vGender.value === 'women';
    const entry = {
      id: `intro-${Date.now().toString(36)}`,
      gender: isWoman ? 'women' : 'men',
      anonymous: isWoman,
      region: el.vRegion.value === 'syria' ? 'syria' : 'europe',
      age: el.vAge.value.trim() || '30',
      vouchedBy: p1.role ? `${p1.name} (${p1.role})` : p1.name,
      voucherFingerprint: p1.fingerprint,
      signerFingerprint: p0.fingerprint,
      timestamped: true,
      liveLink: el.vLiveLink.value.trim(),
      en: {
        name: el.vName.value.trim(),
        location: el.vLocation.value.trim(),
        origin: el.vOrigin.value.trim(),
        profession: el.vProf.value.trim(),
        summary: el.vSummary.value.trim(),
      },
      ar: {
        name: el.vName.value.trim(),
        location: el.vLocation.value.trim(),
        origin: el.vOrigin.value.trim(),
        profession: el.vProf.value.trim(),
        summary: el.vSummary.value.trim(),
      },
    };

    dataset.profiles = [entry, ...(dataset.profiles || [])];
    dataset.isDemo = false;
    el.demoBanner.hidden = true;
    try {
      localStorage.setItem(LOCAL_INTROS_KEY, JSON.stringify(dataset));
    } catch {
      // ignore
    }
    el.vetModal.hidden = true;
    renderGrid();
    showToast('Vouched profile added!');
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

    el.vetCloseBtn.addEventListener('click', () => (el.vetModal.hidden = true));
    el.vetCancelBtn.addEventListener('click', () => (el.vetModal.hidden = true));
    el.vetFormCancel.addEventListener('click', () => (el.vetModal.hidden = true));
    el.vetModal.addEventListener('click', (e) => {
      if (e.target === el.vetModal) el.vetModal.hidden = true;
    });
    el.vetDropzone.addEventListener('click', () => el.vetFileInput.click());
    el.vetFileInput.addEventListener('change', (e) => {
      handleVetFile(e.target.files && e.target.files[0]);
      e.target.value = '';
    });
    el.vetForm.addEventListener('submit', handleVetSubmit);

    if (el.inquiryCloseBtn) el.inquiryCloseBtn.addEventListener('click', () => (el.inquiryModal.hidden = true));
    if (el.inquiryCancelBtn) el.inquiryCancelBtn.addEventListener('click', () => (el.inquiryModal.hidden = true));
    if (el.inquiryModal) {
      el.inquiryModal.addEventListener('click', (e) => {
        if (e.target === el.inquiryModal) el.inquiryModal.hidden = true;
      });
    }
    if (el.inquiryForm) el.inquiryForm.addEventListener('submit', handleInquirySubmit);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        el.vetModal.hidden = true;
        if (el.inquiryModal) el.inquiryModal.hidden = true;
      }
    });

    let staticIntros = { version: 1, isDemo: false, profiles: [] };
    try {
      const res = await fetch('./intros.json', { cache: 'no-store' });
      if (res.ok) staticIntros = await res.json();
    } catch {
      // ignore
    }

    let remoteProfiles = null;
    try {
      const rRes = await fetch(`${DEFAULT_RELAY_URL}/board/intros`, { cache: 'no-store' });
      if (rRes.ok) {
        const rData = await rRes.json();
        if (Array.isArray(rData.items)) remoteProfiles = rData.items;
      }
    } catch {
      remoteProfiles = null;
    }

    if (remoteProfiles !== null) {
      const seen = new Set();
      const merged = [];
      for (const item of [...remoteProfiles, ...(staticIntros.profiles || [])]) {
        if (!item || !item.id || seen.has(item.id)) continue;
        seen.add(item.id);
        merged.push(item);
      }
      dataset = { version: 1, isDemo: false, profiles: merged };
      try {
        localStorage.setItem(LOCAL_INTROS_KEY, JSON.stringify(dataset));
      } catch {
        // ignore
      }
    } else {
      let loadedLocal = null;
      try {
        const raw = localStorage.getItem(LOCAL_INTROS_KEY);
        if (raw) loadedLocal = JSON.parse(raw);
      } catch {
        // ignore
      }
      dataset =
        loadedLocal && Array.isArray(loadedLocal.profiles)
          ? loadedLocal
          : { version: 1, isDemo: false, profiles: staticIntros.profiles || [] };
    }

    el.demoBanner.hidden = !dataset.isDemo;
    renderFilters();
    renderGrid();
  }

  init();
})();
