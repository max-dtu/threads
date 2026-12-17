(() => {
  'use strict';

  const THEME_KEY = 'threads_theme_v1';
  const LANG_KEY = 'threads_lang_v1';
  const CURATOR_KEY = 'threads_curator_v1';
  const LOCAL_BOARD_KEY = 'threads_board_local_v1';
  const LOCAL_CIRCLES_KEY = 'threads_circles_local_v1';
  const FLAGGED_KEY = 'threads_flagged_ids_v1';
  const DEFAULT_RELAY_URL =
    (window.ThreadsConfig && window.ThreadsConfig.DEFAULT_RELAY_URL) ||
    'https://threads-zk-relay.xthreads.workers.dev';
  const REMOVED_DEMO_IDS = new Set([
    'al-noor-aleppo-2026',
    'al-amal-idlib-2026',
    'damascus-youth-lib-2026',
    'al-salam-homs-2026',
    'nour-women-tutoring-2026',
    'yasmin-craft-coop-2026',
    'aarhus-harbor-walk-2026',
    'aarhus-laptop-purpose-2026',
    'cph-womens-walk-2026',
    'malmo-silent-cowork-2026',
    'cph-language-swap-2026',
  ]);

  const COPY = {
    en: {
      backToApp: '← Open App',
      navTitle: 'Browse',
      vouchersBtn: 'Trusted Vouchers',
      vouchersModalTitle: 'Trusted Vouchers Registry',
      vouchersModalDesc: 'Organizations, local mosques/churches, school offices, and regional coordinators whose public Verification IDs have been confirmed.',
      vouchersEmpty: 'No trusted vouchers listed yet. Verified partner NGOs, local coordinators, and community references will appear here.',
      viewRawRegistry: 'Inspect raw public list (vouchers.json) ↗',
      curatorBtn: 'Curator',
      tabDonations: 'Donations',
      tabTeachers: 'Services & Goods',
      tabClubs: 'Find a Club',
      heroTitle: 'Browse Verified Community Marketplace',
      heroSub:
        'Support vetted schools & relief funds, book direct online teachers & skill circles, or join a 4–6 person local club—100% transparent.',
      submitBtn: 'Vet & Add Listing',
      hostClubBtn: 'Host a Club',
      mixed: 'Mixed',
      women_only: 'Women-Only',
      walk: 'Walk & Coffee',
      purpose: 'Do Good Together',
      cowork: 'Co-Working',
      language: 'Language Swap',
      platonic: 'Activity-First',
      miniCrew: '3-Week Mini-Crew',
      icebreaker: 'Icebreaker',
      seatsFilled: 'seats filled',
      spotsLeft: 'spots left',
      spotLeft: 'spot left',
      full: 'Table Full',
      takeSeat: 'Take a Seat',
      demoBanner:
        'Showing sample pilot requests. Use "Vet & Add Request" to verify a .vthread.json and publish it to the board.',
      searchPlaceholder: 'Search schools, cities, or equipment...',
      all: 'All',
      open: 'Open',
      in_progress: 'In Progress',
      delivered: 'Met',
      equipment: 'Equipment',
      funds: 'Funds',
      family_essentials: 'Family Essentials',
      skills: 'Skills & Tutoring',
      students: 'students',
      families: 'family (anonymous)',
      members: 'members',
      vouchedBy: 'Vouched by',
      anonymousShield: '🔒 Anonymous · Voucher-Mediated (No Direct Contact)',
      tierTrusted: '✓ Trusted Partner Verified',
      tierCommunity: '✓ Community Vouched',
      tierUnvouched: '⚠ Not yet vouched',
      pastDeliveryOne: '★ 1 past delivery vouched',
      pastDeliveriesMany: '★ {n} past deliveries vouched',
      verifyBtnLabel: 'Verify',
      viewThreadBtn: 'View Thread',
      verifyGroupLabel: 'Verify first',
      sendGroupLabel: 'Send donation',
      sponsorGroupLabel: 'Sponsor safely (via voucher / vendor)',
      verifyChecklistTitle: 'Verify & Donate Safely',
      askProofQuickBtn: 'Ask for Live Proof (photo / video + social links)',
      askSocialQuickBtn: 'Ask for Social / Village Links',
      askVoucherQuickBtn: 'Ask for Voucher (e.g. village mosque / church / NGO)',
      verifyWithVoucherBtn: 'Verify with Voucher (e.g. mosque / church / cooperative)',
      payLocalVendorBtn: 'Pay Local Vendor / Landlord (grocery / pharmacy / rent)',
      joinMonthlyCircleBtn: 'Join Monthly Circle (e.g. $25/mo)',
      sendSampleBtn: 'Send Them a Sample (e.g. 3–5 items first)',
      sendThirdPartyBtn: 'Send to a Trusted Third Party (e.g. local shop / NGO)',
      sendDirectlyBtn: 'Send Directly (if you know them)',
      checkMapsBtn: 'Check on Maps ↗',
      schoolSocialBtn: 'School Video / Page ↗',
      villageGroupBtn: 'Village FB Group ↗',
      publicProofBtn: 'Public ID Post ↗',
      auditGroupLabel: 'Community Audit & Accountability',
      openRecordThreadBtn: 'Open Signed Record / Thread',
      disputeDeliveryBtn: '⚑ Report / Dispute Record',
      regionalChainPrefix: 'Confirmed via Regional Coordinator',
      timestamped: '✓ Timestamped',
      claimedBy: 'Donor',
      inspectProof: 'Inspect Proof',
      openProofPage: 'Open Proof Page ↗',
      fulfillBtn: 'Fulfill Request',
      connectSkillBtn: 'Connect / Book',
      viewDelivered: 'Verified Delivered',
      inTransit: 'Claimed & In Progress',
      noResults: 'No matching requests found.',
      proofTitle: 'Verification & Chain of Custody',
      requester: 'Signed by',
      voucher: 'Independent voucher',
      tipHash: 'SHA-256 Proof',
      listingIdLabel: 'Public Item ID',
      copiedIdToast: '✓ Copied ID',
      milestones: 'Verified Timeline',
      submitTitle: 'Vet & Add Request to Board',
      dropTitle: 'Select signed record (.vthread.json)',
      dropSub: 'Automatically verifies signatures, independent voucher sign-off, and timestamps.',
      close: 'Close',
      startInApp: 'Create Request in Threads',
      approveBtn: 'Approve & Add to Board',
      reportBtn: 'Report',
      reportConfirm: 'Report this listing as spam, misleading, or unsafe? It will be hidden for you immediately.',
      reportDone: '✓ Reported — thank you for keeping Browse safe.',
    },
    ar: {
      backToApp: '← فتح التطبيق',
      navTitle: 'تصفّح',
      vouchersBtn: 'الضامنون الموثوقون',
      vouchersModalTitle: 'سجل الضامنين الموثوقين',
      vouchersModalDesc: 'الجمعيات، المساجد والكنائس، المكاتب التعليمية، والمنسّقون الإقليميون الذين تم التحقق من معرّفاتهم العامة.',
      vouchersEmpty: 'لا يوجد ضامنون موثوقون مضافون بعد. ستظهر هنا الجمعيات والمنسّقون والجهات المحلية الموثّقة.',
      viewRawRegistry: 'فحص السجل العام الخام (vouchers.json) ↗',
      curatorBtn: 'إدارة القائمة',
      tabDonations: 'تبرعات',
      tabTeachers: 'خدمات ومنتجات',
      tabClubs: 'ابحث عن نادٍ / مجموعة',
      heroTitle: 'تصفّح السوق المجتمعي الموثّق',
      heroSub:
        'ادعم المدارس وصناديق الإغاثة الموثّقة، تواصل مباشرة مع معلمات عن بُعد، أو انضم إلى مجموعة محلية صغيرة من ٤–٦ أشخاص—بشفافية كاملة وبدون عمولات.',
      submitBtn: 'فحص وإضافة طلب',
      hostClubBtn: 'استضافة مجموعة',
      mixed: 'مختلط',
      women_only: 'للنساء فقط',
      walk: 'مشي وقهوة',
      purpose: 'عمل خيري مشترك',
      cowork: 'عمل هادئ',
      language: 'تبادل لغات',
      platonic: 'نشاط هادف',
      miniCrew: '٣ أسابيع',
      icebreaker: 'سؤال التعارف',
      seatsFilled: 'مقاعد محجوزة',
      spotsLeft: 'مقاعد متبقية',
      spotLeft: 'مقعد متبقٍ',
      full: 'اكتملت المقاعد',
      takeSeat: 'احجز مقعداً',
      demoBanner:
        'يتم عرض طلبات تجريبية. استخدم "فحص وإضافة طلب" للتحقق من ملف .vthread.json وإضافته تلقائياً إلى القائمة.',
      searchPlaceholder: 'ابحث عن مدرسة أو مدينة أو معدات...',
      all: 'الكل',
      open: 'مفتوح',
      in_progress: 'قيد التنفيذ',
      delivered: 'تمت التلبية',
      equipment: 'معدات',
      funds: 'تبرعات مالية',
      family_essentials: 'احتياجات أسر (سري)',
      skills: 'مهارات وتعليم',
      students: 'طالب وطالبة',
      families: 'أسرة (بسرّية)',
      members: 'عضوات',
      vouchedBy: 'معتمد من',
      anonymousShield: '🔒 سرّي · عبر جهة ضامنة فقط (بلا تواصل مباشر)',
      tierTrusted: '✓ معتمد من شريك موثوق',
      tierCommunity: '✓ اعتماد مجتمعي موقّع',
      tierUnvouched: '⚠ غير معتمد بعد',
      pastDeliveryOne: '★ وثّق تسليماً سابقاً (١)',
      pastDeliveriesMany: '★ وثّق {n} تسليمات سابقة',
      verifyBtnLabel: 'تحقّق',
      viewThreadBtn: 'عرض المحادثة',
      verifyGroupLabel: 'تحقّق أولاً',
      sendGroupLabel: 'إرسال التبرع',
      sponsorGroupLabel: 'كفالة آمنة (عبر الضامن أو المورّد)',
      verifyChecklistTitle: 'تحقّق وتبرّع بأمان',
      askProofQuickBtn: 'اطلب إثباتاً مباشراً (صورة/فيديو + روابط)',
      askSocialQuickBtn: 'اطلب روابط فيسبوك والقرية',
      askVoucherQuickBtn: 'اطلب جهة ضامنة (مثلاً مسجد/كنيسة القرية أو جمعية)',
      verifyWithVoucherBtn: 'تحقّق مع الجهة الضامنة (مسجد/كنيسة/جمعية)',
      payLocalVendorBtn: 'ادفع للمورّد المحلي (بقالة / صيدلية / إيجار)',
      joinMonthlyCircleBtn: 'انضم لكفالة شهرية (مثلاً $25/شهرياً)',
      sendSampleBtn: 'أرسل عيّنة أولاً (مثلاً ٣–٥ قطع)',
      sendThirdPartyBtn: 'أرسل عبر طرف ثالث موثوق (مثلاً محل محلي أو جمعية)',
      sendDirectlyBtn: 'أرسل مباشرة (إن كنت تعرفهم)',
      checkMapsBtn: 'تحقق على الخريطة ↗',
      schoolSocialBtn: 'فيديو / صفحة المدرسة ↗',
      villageGroupBtn: 'مجموعة القرية على فيسبوك ↗',
      publicProofBtn: 'منشور التحقق العام ↗',
      auditGroupLabel: 'الرقابة المجتمعية والمساءلة',
      openRecordThreadBtn: 'فتح السجل الموقّع / المحادثة',
      disputeDeliveryBtn: '⚑ إبلاغ أو اعتراض على التسليم',
      regionalChainPrefix: 'معتمد عبر منسّق إقليمي',
      timestamped: '✓ موثّق زمنياً',
      claimedBy: 'المتبرع',
      inspectProof: 'فحص الإثبات',
      openProofPage: 'فتح صفحة الإثبات ↗',
      fulfillBtn: 'تلبية هذا الطلب',
      connectSkillBtn: 'تواصل وحجز',
      viewDelivered: 'تم التسليم والتحقق',
      inTransit: 'تم التبنّي وقيد الشحن',
      noResults: 'لا توجد طلبات مطابقة.',
      proofTitle: 'سجل التحقق وسلسلة التسليم',
      requester: 'موقّع من قِبل',
      voucher: 'الجهة الضامنة المستقلة',
      tipHash: 'بصمة التحقق SHA-256',
      listingIdLabel: 'معرّف العنصر العام',
      copiedIdToast: '✓ تم نسخ المعرّف',
      milestones: 'التسلسل الزمني الموثّق',
      submitTitle: 'فحص وإضافة طلب إلى القائمة',
      dropTitle: 'اختر ملف السجل الموقّع (.vthread.json)',
      dropSub: 'يتحقق التطبيق تلقائياً من التوقيعات والجهة الضامنة والختم الزمني.',
      close: 'إغلاق',
      startInApp: 'إنشاء طلب في خيوط',
      approveBtn: 'اعتماد وإضافة إلى القائمة',
      reportBtn: 'إبلاغ',
      reportConfirm: 'هل تريد الإبلاغ عن هذا الإعلان كمزعج أو غير آمن؟ سيتم إخفاؤه لديك فوراً.',
      reportDone: '✓ تم الإبلاغ — شكراً لمساعدتك في حماية المجتمع.',
    },
  };

  let lang = detectLang();
  let activeSection = 'donations'; // 'donations' | 'teachers' | 'clubs'
  let statusFilter = 'open';
  let categoryFilter = 'all';
  let clubAudienceFilter = 'all';
  let clubActivityFilter = 'all';
  let searchQuery = '';
  let dataset = { version: 1, isDemo: false, requests: [] };
  let circlesData = { version: 1, isDemo: true, circles: [] };
  let trustedVouchersMap = new Map();
  let developersMap = new Map();
  let curatorCfg = loadCuratorConfig();
  let vettedCandidate = null; // { thread, verification }
  let toastTimer = null;

  const el = {
    openAppLink: document.getElementById('open-app-link'),
    myListingsBtn: document.getElementById('my-listings-btn'),
    myListingsModal: document.getElementById('my-listings-modal'),
    myListingsClose: document.getElementById('my-listings-close'),
    myListingsTitle: document.getElementById('my-listings-title'),
    myListingsBody: document.getElementById('my-listings-body'),
    navBrandTitle: document.getElementById('nav-brand-title'),
    vouchersBtn: document.getElementById('vouchers-btn'),
    curatorBtn: document.getElementById('curator-btn'),
    langToggle: document.getElementById('dir-lang-toggle'),
    themeToggle: document.getElementById('dir-theme-toggle'),
    heroTitle: document.getElementById('hero-title'),
    heroSubtitle: document.getElementById('hero-subtitle'),
    submitReqBtn: document.getElementById('submit-req-btn'),
    createListingBtn: document.getElementById('create-listing-btn'),
    createListingModal: document.getElementById('create-listing-modal'),
    createListingClose: document.getElementById('create-listing-close'),
    createListingTitle: document.getElementById('create-listing-title'),
    clAid: document.getElementById('cl-aid'),
    clSkills: document.getElementById('cl-skills'),
    clClub: document.getElementById('cl-club'),
    clTemplates: document.getElementById('cl-templates'),
    dirStats: document.getElementById('dir-stats'),
    demoBanner: document.getElementById('demo-banner'),
    demoBannerText: document.getElementById('demo-banner-text'),
    dirSearch: document.getElementById('dir-search'),
    browseTabs: Array.from(document.querySelectorAll('.browse-tab')),
    statusFilters: document.getElementById('status-filters'),
    categoryFilters: document.getElementById('category-filters'),
    reqGrid: document.getElementById('req-grid'),

    proofModal: document.getElementById('proof-modal'),
    proofModalTitle: document.getElementById('proof-modal-title'),
    proofModalBody: document.getElementById('proof-modal-body'),
    vouchersModal: document.getElementById('vouchers-modal'),
    vouchersCloseBtn: document.getElementById('vouchers-close-btn'),
    vouchersModalTitle: document.getElementById('vouchers-modal-title'),
    vouchersModalBody: document.getElementById('vouchers-modal-body'),
    proofCloseBtn: document.getElementById('proof-close-btn'),

    submitModal: document.getElementById('submit-modal'),
    submitModalTitle: document.getElementById('submit-modal-title'),
    submitCloseBtn: document.getElementById('submit-close-btn'),
    submitDoneBtn: document.getElementById('submit-done-btn'),
    vetCancelBtn: document.getElementById('vet-cancel-btn'),
    submitOpenAppBtn: document.getElementById('submit-open-app-btn'),
    vetDropzone: document.getElementById('vet-dropzone'),
    vetDropTitle: document.getElementById('vet-drop-title'),
    vetDropSub: document.getElementById('vet-drop-sub'),
    vetFileInput: document.getElementById('vet-file-input'),
    vetChecks: document.getElementById('vet-checks'),
    vetForm: document.getElementById('vet-form'),
    vetNofileFooter: document.getElementById('vet-nofile-footer'),
    vetTitle: document.getElementById('vet-title'),
    vetLocation: document.getElementById('vet-location'),
    vetCategory: document.getElementById('vet-category'),
    vetStudents: document.getElementById('vet-students'),
    vetNeed: document.getElementById('vet-need'),
    vetSummary: document.getElementById('vet-summary'),
    vetProofUrl: document.getElementById('vet-proof-url'),
    vetError: document.getElementById('vet-error'),
    vetApproveBtn: document.getElementById('vet-approve-btn'),

    curatorModal: document.getElementById('curator-modal'),
    curatorCloseBtn: document.getElementById('curator-close-btn'),
    curatorCancelBtn: document.getElementById('curator-cancel-btn'),
    curatorForm: document.getElementById('curator-form'),
    curOwner: document.getElementById('cur-owner'),
    curRepo: document.getElementById('cur-repo'),
    curToken: document.getElementById('cur-token'),
    curModeCheckbox: document.getElementById('cur-mode-checkbox'),

    toast: document.getElementById('dir-toast'),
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

  function loadCuratorConfig() {
    try {
      const raw = localStorage.getItem(CURATOR_KEY);
      return raw ? JSON.parse(raw) : { owner: '', repo: '', token: '', curatorMode: false };
    } catch {
      return { owner: '', repo: '', token: '', curatorMode: false };
    }
  }

  function saveCuratorConfig() {
    try {
      localStorage.setItem(CURATOR_KEY, JSON.stringify(curatorCfg));
    } catch {
      // ignore
    }
  }

  function saveLocalBoard() {
    try {
      localStorage.setItem(LOCAL_BOARD_KEY, JSON.stringify(dataset));
    } catch {
      // ignore
    }
  }

  function loadLocalBoard() {
    try {
      const raw = localStorage.getItem(LOCAL_BOARD_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, 2800);
  }

  function c(key) {
    return (COPY[lang] && COPY[lang][key]) || COPY.en[key] || key;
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
    if (el.openAppLink) el.openAppLink.textContent = c('backToApp');
    if (el.myListingsBtn) el.myListingsBtn.textContent = lang === 'ar' ? 'إعلاناتي' : 'My Listings';
    if (el.myListingsTitle) el.myListingsTitle.textContent = lang === 'ar' ? 'إعلاناتي' : 'My Listings';
    el.navBrandTitle.textContent = c('navTitle');
    if (el.vouchersBtn) el.vouchersBtn.textContent = c('vouchersBtn');
    if (el.curatorBtn) el.curatorBtn.textContent = c('curatorBtn');
    el.heroTitle.textContent = c('heroTitle');
    el.heroSubtitle.textContent = c('heroSub');
    if (el.submitReqBtn) {
      el.submitReqBtn.textContent = activeSection === 'clubs' ? c('hostClubBtn') : c('submitBtn');
    }
    if (el.createListingBtn) {
      el.createListingBtn.textContent = lang === 'ar' ? '+ إنشاء إعلان' : '+ Create a Listing';
    }
    if (el.createListingTitle) {
      el.createListingTitle.textContent = lang === 'ar' ? 'إنشاء إعلان جديد' : 'Create a Listing';
    }
    if (el.clAid) el.clAid.textContent = lang === 'ar' ? '❤️ طلب تبرّع' : '❤️ Request Donation';
    if (el.clSkills) el.clSkills.textContent = lang === 'ar' ? '🛍️ تقديم خدمة / بيع' : '🛍️ Offer Service / Sell';
    if (el.clClub) el.clClub.textContent = lang === 'ar' ? '👥 إنشاء نادٍ محلي (4–6 مقاعد)' : '👥 Create Club (4–6 Seats)';
    if (el.clTemplates) el.clTemplates.textContent = lang === 'ar' ? '⊞ قوالب جاهزة' : '⊞ Starter Templates';
    el.browseTabs.forEach((tab) => {
      const sec = tab.dataset.section;
      if (sec === 'donations') tab.textContent = c('tabDonations');
      if (sec === 'teachers') tab.textContent = c('tabTeachers');
      if (sec === 'clubs') tab.textContent = c('tabClubs');
      const isAct = sec === activeSection;
      tab.classList.toggle('is-active', isAct);
      tab.setAttribute('aria-selected', String(isAct));
    });
    el.demoBannerText.textContent = c('demoBanner');
    el.dirSearch.placeholder = c('searchPlaceholder');
    if (el.proofModalTitle) el.proofModalTitle.textContent = c('proofTitle');
    if (el.submitModalTitle) el.submitModalTitle.textContent = c('submitTitle');
    if (el.vetDropTitle) el.vetDropTitle.textContent = c('dropTitle');
    if (el.vetDropSub) el.vetDropSub.textContent = c('dropSub');
    if (el.vetCancelBtn) el.vetCancelBtn.textContent = c('close');
    if (el.submitOpenAppBtn) el.submitOpenAppBtn.textContent = c('startInApp');
    if (el.vetApproveBtn) el.vetApproveBtn.textContent = c('approveBtn');
  }

  function renderStats() {
    if (!el.dirStats) return;
    const list = dataset.requests || [];
    const openCount = list.filter((r) => r.status === 'open').length;
    const progCount = list.filter((r) => r.status === 'in_progress').length;
    const delCount = list.filter((r) => r.status === 'delivered').length;
    el.dirStats.innerHTML = '';
    for (const [label, num] of [
      [c('open'), openCount],
      [c('in_progress'), progCount],
      [c('delivered'), delCount],
    ]) {
      const pill = document.createElement('span');
      pill.className = 'stat-pill';
      const strong = document.createElement('strong');
      strong.textContent = String(num);
      pill.append(strong, document.createTextNode(` ${label}`));
      el.dirStats.appendChild(pill);
    }
  }

  function renderFilters() {
    el.statusFilters.innerHTML = '';
    el.categoryFilters.innerHTML = '';

    if (activeSection === 'clubs') {
      for (const val of ['all', 'mixed', 'women_only']) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `entry-pill${clubAudienceFilter === val ? ' is-active' : ''}`;
        btn.textContent = c(val);
        btn.addEventListener('click', () => {
          clubAudienceFilter = val;
          renderFilters();
          renderGrid();
        });
        el.statusFilters.appendChild(btn);
      }
      for (const val of ['all', 'walk', 'purpose', 'cowork', 'language']) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `entry-pill${clubActivityFilter === val ? ' is-active' : ''}`;
        btn.textContent = c(val);
        btn.addEventListener('click', () => {
          clubActivityFilter = val;
          renderFilters();
          renderGrid();
        });
        el.categoryFilters.appendChild(btn);
      }
      return;
    }

    const flagged = getFlaggedSet();
    const sectionItems = (dataset.requests || []).filter((r) => {
      if (flagged.has(r.id)) return false;
      if (activeSection === 'teachers') return r.category === 'skills';
      return r.category !== 'skills';
    });
    const counts = {
      open: sectionItems.filter((r) => r.status === 'open').length,
      in_progress: sectionItems.filter((r) => r.status === 'in_progress').length,
      delivered: sectionItems.filter((r) => r.status === 'delivered').length,
      all: sectionItems.length,
    };

    for (const val of ['open', 'in_progress', 'delivered', 'all']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `entry-pill${statusFilter === val ? ' is-active' : ''}`;
      btn.textContent = `${c(val)} (${counts[val]})`;
      btn.addEventListener('click', () => {
        statusFilter = val;
        renderFilters();
        renderGrid();
      });
      el.statusFilters.appendChild(btn);
    }

    if (activeSection === 'donations') {
      for (const val of ['all', 'equipment', 'funds', 'family_essentials']) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `entry-pill${categoryFilter === val ? ' is-active' : ''}`;
        btn.textContent = c(val);
        btn.addEventListener('click', () => {
          categoryFilter = val;
          renderFilters();
          renderGrid();
        });
        el.categoryFilters.appendChild(btn);
      }
    }
  }

  function mergeById(...lists) {
    const seen = new Set();
    const merged = [];
    for (const list of lists) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (!item || !item.id || seen.has(item.id)) continue;
        seen.add(item.id);
        merged.push(item);
      }
    }
    return merged;
  }

  async function publishBoardItemRemote(item) {
    if (!item || !item.id) return false;
    try {
      const res = await fetch(`${DEFAULT_RELAY_URL}/board/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ item }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async function persistBoard(commitMessage, changedItem = null) {
    dataset.updatedAt = new Date().toISOString();
    saveLocalBoard();
    renderStats();
    renderFilters();
    renderGrid();

    const itemToSync = changedItem || (dataset.requests && dataset.requests[0]) || null;
    const syncedRemote = itemToSync ? await publishBoardItemRemote(itemToSync) : false;

    if (curatorCfg.token && curatorCfg.owner && curatorCfg.repo) {
      try {
        await window.ThreadsPublish.pushRequestsJson({
          token: curatorCfg.token,
          owner: curatorCfg.owner,
          repo: curatorCfg.repo,
          dataset,
          commitMessage,
        });
        showToast('Published live to GitHub & Browse!');
      } catch (err) {
        showToast(syncedRemote ? 'Published live to Browse!' : `Saved locally (GitHub sync failed: ${err.message})`);
      }
    } else if (syncedRemote) {
      showToast('Published live to Browse!');
    } else {
      showToast('Board updated locally (offline)');
    }
  }

  async function updateRequestStatus(req, nextStatus) {
    req.status = nextStatus;
    if (nextStatus === 'in_progress' && !req.claimedBy) {
      const donor = window.prompt('Donor / University name (optional):', '');
      if (donor && donor.trim()) req.claimedBy = donor.trim();
    }
    const today = new Date().toISOString().slice(0, 10);
    req.milestones = req.milestones || [];
    req.milestones.push({
      date: today,
      labelEn:
        nextStatus === 'delivered'
          ? 'Marked Delivered & Verified by curator'
          : nextStatus === 'in_progress'
            ? `Claimed & In Progress${req.claimedBy ? ` (${req.claimedBy})` : ''}`
            : 'Re-opened on board',
      labelAr:
        nextStatus === 'delivered'
          ? 'تم تأكيد التسليم والتحقق'
          : nextStatus === 'in_progress'
            ? `قيد التنفيذ${req.claimedBy ? ` (${req.claimedBy})` : ''}`
            : 'أُعيد فتح الطلب',
    });
    await persistBoard(`Update status for ${req.id} -> ${nextStatus}`);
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

  async function flagBoardItem(kind, itemId) {
    if (!window.confirm(c('reportConfirm'))) return;
    const set = getFlaggedSet();
    set.add(itemId);
    try {
      localStorage.setItem(FLAGGED_KEY, JSON.stringify(Array.from(set)));
    } catch {
      // ignore
    }
    try {
      await fetch(`${DEFAULT_RELAY_URL}/board/${kind}/flag`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: itemId }),
      });
    } catch {
      // hidden locally even if offline
    }
    renderStats();
    renderFilters();
    renderGrid();
    showToast(c('reportDone'));
  }

  function resolveDevInfo(item, fp) {
    const cleanFp = (fp || '').trim();
    if (cleanFp && developersMap.has(cleanFp)) {
      return developersMap.get(cleanFp);
    }
    if (item && item.isDevTest) {
      return { github: item.devGithub || 'developer', name: '' };
    }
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
    if (fp) {
      badge.appendChild(document.createTextNode(` (${fp})`));
    }
    return badge;
  }

  function getVoucherDeliveredCount(fp) {
    const clean = (fp || '').trim();
    if (!clean) return 0;
    let count = 0;
    for (const r of dataset.requests || []) {
      if (r && r.status === 'delivered' && (r.voucherFingerprint || '').trim() === clean) {
        count += 1;
      }
    }
    return count;
  }

  function formatTrackRecord(count) {
    if (count === 1) return c('pastDeliveryOne');
    return c('pastDeliveriesMany').replace('{n}', String(count));
  }

  function createPublicIdChip(itemId, kind = 'donation') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'public-id-chip';
    const prefix =
      kind === 'skills'
        ? lang === 'ar'
          ? 'خدمة/بيع'
          : 'service/sell'
        : kind === 'club'
          ? lang === 'ar'
            ? 'نادٍ'
            : 'club'
          : lang === 'ar'
            ? 'تبرّع'
            : 'donation';
    btn.title = `${c('listingIdLabel')}: ${itemId}`;
    btn.textContent = `${prefix} ${itemId}`;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(itemId).then(() => showToast(`${c('copiedIdToast')}: ${itemId}`)).catch(() => { });
      }
    });
    return btn;
  }

  function renderClubsGrid() {
    const flagged = getFlaggedSet();
    const q = searchQuery.trim().toLowerCase();
    const list = (circlesData.circles || []).filter((item) => {
      if (flagged.has(item.id)) return false;
      if (clubAudienceFilter !== 'all' && item.audience !== clubAudienceFilter) return false;
      if (clubActivityFilter !== 'all' && item.activity !== clubActivityFilter) return false;
      if (!q) return true;
      const loc = item[lang] || item.en;
      const hay = `${loc.title} ${loc.city} ${loc.venue} ${loc.summary} ${item.vouchedBy || ''}`.toLowerCase();
      return hay.includes(q);
    });

    el.reqGrid.innerHTML = '';
    if (list.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'media-empty';
      empty.textContent = c('noResults');
      el.reqGrid.appendChild(empty);
      return;
    }

    for (const item of list) {
      const loc = item[lang] || item.en;
      const left = Math.max(0, (item.seatsMax || 5) - (item.seatsTaken || 0));
      const pct = Math.min(100, Math.round(((item.seatsTaken || 0) / (item.seatsMax || 5)) * 100));

      const card = document.createElement('article');
      card.className = 'req-card';

      const top = document.createElement('div');
      top.className = 'req-card-top';
      const head = document.createElement('div');
      const title = document.createElement('h2');
      title.className = 'req-title';
      title.textContent = loc.title;
      const city = document.createElement('div');
      city.className = 'req-location';
      city.textContent = `${loc.city} · ${loc.schedule}`;
      head.append(title, city);
      const badge = document.createElement('span');
      badge.className = 'status-badge open';
      badge.textContent = c('platonic');
      top.append(head, badge);

      const venueBox = document.createElement('div');
      venueBox.className = 'req-need-box';
      venueBox.textContent = loc.venue;

      const summary = document.createElement('p');
      summary.className = 'req-summary';
      summary.textContent = loc.summary;

      const ice = document.createElement('div');
      ice.className = 'icebreaker-box';
      ice.textContent = `${c('icebreaker')}: ${loc.icebreaker}`;

      const trust = document.createElement('div');
      trust.className = 'req-trust-strip';
      const vChip = document.createElement('span');
      vChip.className = 'participant-chip';
      vChip.textContent = `✓ ${c('vouchedBy')}: ${item.vouchedBy}`;
      trust.appendChild(vChip);
      const crewChip = document.createElement('span');
      crewChip.className = 'participant-chip';
      crewChip.textContent = c('miniCrew');
      trust.appendChild(crewChip);
      if (item.audience === 'women_only') {
        const wb = document.createElement('span');
        wb.className = 'badge-women';
        wb.textContent = c('women_only');
        trust.appendChild(wb);
      }

      const clubDev = resolveDevInfo(item, item.hostFingerprint);
      if (clubDev) {
        trust.appendChild(createDevTestBadge(clubDev, item.hostFingerprint));
      }
      if (item.id) {
        trust.appendChild(createPublicIdChip(item.id, 'club'));
      }

      const seatWrap = document.createElement('div');
      seatWrap.className = 'seat-wrap';
      const seatRow = document.createElement('div');
      seatRow.className = 'seat-label-row';
      const sL = document.createElement('span');
      sL.textContent = `${item.seatsTaken} / ${item.seatsMax} ${c('seatsFilled')}`;
      const sR = document.createElement('span');
      sR.textContent = left === 0 ? c('full') : `${left} ${left === 1 ? c('spotLeft') : c('spotsLeft')}`;
      seatRow.append(sL, sR);
      const track = document.createElement('div');
      track.className = 'seat-track';
      const fill = document.createElement('div');
      fill.className = 'seat-fill';
      fill.style.width = `${pct}%`;
      track.appendChild(fill);
      seatWrap.append(seatRow, track);

      const actions = document.createElement('div');
      actions.className = 'req-actions';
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
        const fullNote = document.createElement('span');
        fullNote.className = 'published-time';
        fullNote.textContent = c('full');
        actions.appendChild(fullNote);
      }

      const flagBtn = document.createElement('button');
      flagBtn.type = 'button';
      flagBtn.className = 'flag-link-btn';
      flagBtn.title = c('reportBtn');
      flagBtn.textContent = `⚑ ${c('reportBtn')}`;
      flagBtn.addEventListener('click', () => flagBoardItem('circles', item.id));
      actions.appendChild(flagBtn);

      card.append(top, venueBox, summary, ice, trust, seatWrap, actions);
      el.reqGrid.appendChild(card);
    }
  }

  function renderGrid() {
    if (activeSection === 'clubs') {
      renderClubsGrid();
      return;
    }

    const flagged = getFlaggedSet();
    const q = searchQuery.trim().toLowerCase();
    const filtered = (dataset.requests || []).filter((req) => {
      if (flagged.has(req.id)) return false;
      if (activeSection === 'teachers' && req.category !== 'skills') return false;
      if (activeSection === 'donations' && req.category === 'skills') return false;
      if (statusFilter !== 'all' && req.status !== statusFilter) return false;
      if (activeSection === 'donations' && categoryFilter !== 'all' && req.category !== categoryFilter) return false;
      if (!q) return true;
      const loc = req[lang] || req.en;
      const hay = `${loc.title} ${loc.location} ${loc.need} ${loc.summary} ${req.vouchedBy || ''}`.toLowerCase();
      return hay.includes(q);
    });

    el.reqGrid.innerHTML = '';
    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'media-empty';
      empty.textContent = c('noResults');
      el.reqGrid.appendChild(empty);
      return;
    }

    for (const req of filtered) {
      const loc = req[lang] || req.en;
      const card = document.createElement('article');
      card.className = 'req-card';

      const top = document.createElement('div');
      top.className = 'req-card-top';

      const headLeft = document.createElement('div');
      const title = document.createElement('h2');
      title.className = 'req-title';
      title.textContent = loc.title;
      const locLine = document.createElement('div');
      locLine.className = 'req-location';
      const unitLabel =
        req.category === 'skills'
          ? c('members')
          : req.category === 'family_essentials'
            ? c('families')
            : c('students');
      locLine.textContent = `${loc.location} · ${req.studentsImpacted} ${unitLabel}`;
      headLeft.append(title, locLine);

      const badge = document.createElement('span');
      badge.className = `status-badge ${req.status}`;
      badge.textContent = c(req.status);
      top.append(headLeft, badge);

      const needBox = document.createElement('div');
      needBox.className = 'req-need-box';
      needBox.textContent = loc.need;

      const summary = document.createElement('p');
      summary.className = 'req-summary';
      summary.textContent = loc.summary;

      const trust = document.createElement('div');
      trust.className = 'req-trust-strip';

      const reqDev = resolveDevInfo(req, req.requesterFingerprint);
      if (reqDev) {
        trust.appendChild(createDevTestBadge(reqDev, req.requesterFingerprint));
      }

      if (req.category === 'family_essentials' || req.anonymousFamily) {
        const shield = document.createElement('span');
        shield.className = 'privacy-shield-badge';
        shield.textContent = c('anonymousShield');
        trust.appendChild(shield);
      }

      const fp = (req.voucherFingerprint || '').trim();
      const trustedMatch = fp ? trustedVouchersMap.get(fp) : null;
      const tierBadge = document.createElement('span');
      if (trustedMatch) {
        tierBadge.className = 'trust-tier-badge is-trusted';
        tierBadge.textContent = `${c('tierTrusted')}: ${trustedMatch.name}`;
      } else if (fp) {
        tierBadge.className = 'trust-tier-badge is-community';
        tierBadge.textContent = `${c('tierCommunity')}: ${req.vouchedBy}`;
      } else {
        tierBadge.className = 'trust-tier-badge is-unvouched';
        tierBadge.textContent = c('tierUnvouched');
      }
      trust.appendChild(tierBadge);

      const pastCount = fp ? getVoucherDeliveredCount(fp) : 0;
      if (pastCount > 0) {
        const trBadge = document.createElement('span');
        trBadge.className = 'track-record-badge';
        trBadge.textContent = formatTrackRecord(pastCount);
        trust.appendChild(trBadge);
      }

      if (req.timestamped) {
        const tChip = document.createElement('span');
        tChip.className = 'participant-chip';
        tChip.textContent = c('timestamped');
        trust.appendChild(tChip);
      }

      if (req.claimedBy) {
        const cChip = document.createElement('span');
        cChip.className = 'participant-chip';
        cChip.textContent = `${c('claimedBy')}: ${req.claimedBy}`;
        trust.appendChild(cChip);
      }

      if (req.id) {
        trust.appendChild(createPublicIdChip(req.id, req.category === 'skills' ? 'skills' : 'donation'));
      }

      const actions = document.createElement('div');
      actions.className = 'req-actions';

      if (req.status === 'open' && req.category !== 'skills') {
        const verifyBtn = document.createElement('button');
        verifyBtn.type = 'button';
        verifyBtn.className = 'btn btn-primary small-btn';
        verifyBtn.textContent = c('verifyBtnLabel');
        verifyBtn.addEventListener('click', () => openProofModal(req));
        actions.appendChild(verifyBtn);

        const viewThreadLink = document.createElement('a');
        viewThreadLink.className = 'btn btn-primary small-btn';
        viewThreadLink.href =
          req.liveLink && req.liveLink.includes('#live=')
            ? req.liveLink
            : `./index.html?fulfill=${encodeURIComponent(req.id)}`;
        viewThreadLink.textContent = c('viewThreadBtn');
        actions.appendChild(viewThreadLink);
      } else {
        const inspectBtn = document.createElement('button');
        inspectBtn.type = 'button';
        inspectBtn.className = 'btn btn-primary small-btn';
        inspectBtn.textContent = c('inspectProof');
        inspectBtn.addEventListener('click', () => openProofModal(req));
        actions.appendChild(inspectBtn);

        if (req.status === 'open') {
          const fulfillLink = document.createElement('a');
          fulfillLink.className = 'btn btn-primary small-btn';
          fulfillLink.href =
            req.liveLink && req.liveLink.includes('#live=')
              ? req.liveLink
              : `./index.html?fulfill=${encodeURIComponent(req.id)}`;
          fulfillLink.textContent = c('connectSkillBtn');
          actions.appendChild(fulfillLink);
        } else {
          if (req.liveLink && req.liveLink.includes('#live=')) {
            const viewThreadLink = document.createElement('a');
            viewThreadLink.className = 'btn btn-primary small-btn';
            viewThreadLink.href = req.liveLink;
            viewThreadLink.textContent = c('viewThreadBtn');
            actions.appendChild(viewThreadLink);
          }
          const statusNote = document.createElement('span');
          statusNote.className = 'published-time';
          statusNote.textContent = req.status === 'delivered' ? c('viewDelivered') : c('inTransit');
          actions.appendChild(statusNote);
        }
      }

      const flagBtn = document.createElement('button');
      flagBtn.type = 'button';
      flagBtn.className = 'flag-link-btn';
      flagBtn.title = c('reportBtn');
      flagBtn.textContent = `⚑ ${c('reportBtn')}`;
      flagBtn.addEventListener('click', () => flagBoardItem('requests', req.id));
      actions.appendChild(flagBtn);

      card.append(top, needBox, summary, trust, actions);

      if (curatorCfg.curatorMode) {
        const cBar = document.createElement('div');
        cBar.className = 'curator-bar';
        for (const st of ['open', 'in_progress', 'delivered']) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = `entry-pill${req.status === st ? ' is-active' : ''}`;
          b.textContent = c(st);
          b.addEventListener('click', () => updateRequestStatus(req, st));
          cBar.appendChild(b);
        }
        card.appendChild(cBar);
      }

      el.reqGrid.appendChild(card);
    }
  }

  function openProofModal(req) {
    const loc = req[lang] || req.en;
    el.proofModalBody.innerHTML = '';

    const statusBox = document.createElement('div');
    statusBox.className = 'security-status-box';
    const boxDiv = document.createElement('div');
    const st = document.createElement('strong');
    st.textContent = loc.title;
    const sp = document.createElement('span');
    const fp = (req.voucherFingerprint || '').trim();
    const trustedMatch = fp ? trustedVouchersMap.get(fp) : null;
    const voucherSummary = trustedMatch
      ? `${c('tierTrusted')}: ${trustedMatch.name} (${fp})${trustedMatch.confirmedBy ? ` · ${c('regionalChainPrefix')}: ${trustedMatch.confirmedBy}` : ''}`
      : fp
        ? `${c('tierCommunity')}: ${req.vouchedBy} (${fp})`
        : c('tierUnvouched');
    sp.textContent = `${c('requester')}: ${req.requesterName}${req.requesterFingerprint ? ` (${req.requesterFingerprint})` : ''} · ${voucherSummary}`;
    boxDiv.append(st, sp);
    statusBox.appendChild(boxDiv);
    el.proofModalBody.appendChild(statusBox);

    const modalDev = resolveDevInfo(req, req.requesterFingerprint);
    const modalPastCount = fp ? getVoucherDeliveredCount(fp) : 0;
    if (modalDev || modalPastCount > 0) {
      const badgeRow = document.createElement('div');
      badgeRow.style.display = 'flex';
      badgeRow.style.flexWrap = 'wrap';
      badgeRow.style.gap = '6px';
      badgeRow.style.marginTop = '10px';
      if (modalDev) {
        badgeRow.appendChild(createDevTestBadge(modalDev, req.requesterFingerprint));
      }
      if (modalPastCount > 0) {
        const trBadge = document.createElement('span');
        trBadge.className = 'track-record-badge';
        trBadge.textContent = formatTrackRecord(modalPastCount);
        badgeRow.appendChild(trBadge);
      }
      el.proofModalBody.appendChild(badgeRow);
    }

    if (req.status === 'open') {
      const checklist = document.createElement('div');
      checklist.className = 'verify-checklist-box';

      const baseThreadHref =
        req.liveLink && req.liveLink.includes('#live=')
          ? req.liveLink
          : `./index.html?fulfill=${encodeURIComponent(req.id)}`;

      const isAnonFamily = req.category === 'family_essentials' || req.anonymousFamily;

      const verifyLabel = document.createElement('strong');
      verifyLabel.textContent = c('verifyGroupLabel');
      const verifyBar = document.createElement('div');
      verifyBar.className = 'verify-quick-actions';

      const addVerifyAction = (actionParam, label) => {
        const a = document.createElement('a');
        a.className = 'action-verify';
        a.href = `${baseThreadHref}&action=${actionParam}`;
        a.textContent = label;
        verifyBar.appendChild(a);
      };

      if (isAnonFamily) {
        addVerifyAction('verify_voucher', c('verifyWithVoucherBtn'));
        if (!fp) {
          addVerifyAction('ask_voucher', c('askVoucherQuickBtn'));
        }
      } else {
        addVerifyAction('proof', c('askProofQuickBtn'));
        if (!fp) {
          addVerifyAction('ask_voucher', c('askVoucherQuickBtn'));
        }
        if (req.socialVideoUrl && /^https?:\/\//i.test(req.socialVideoUrl)) {
          const svLink = document.createElement('a');
          svLink.className = 'action-verify';
          svLink.target = '_blank';
          svLink.rel = 'noopener noreferrer';
          svLink.href = req.socialVideoUrl;
          svLink.textContent = c('schoolSocialBtn');
          verifyBar.appendChild(svLink);
        }
        if (req.villageGroupUrl && /^https?:\/\//i.test(req.villageGroupUrl)) {
          const vgLink = document.createElement('a');
          vgLink.className = 'action-verify';
          vgLink.target = '_blank';
          vgLink.rel = 'noopener noreferrer';
          vgLink.href = req.villageGroupUrl;
          vgLink.textContent = c('villageGroupBtn');
          verifyBar.appendChild(vgLink);
        }
        if (loc.location && loc.location !== 'Local / Online') {
          const mapsLink = document.createElement('a');
          mapsLink.className = 'action-verify';
          mapsLink.target = '_blank';
          mapsLink.rel = 'noopener noreferrer';
          mapsLink.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${loc.title} ${loc.location}`)}`;
          mapsLink.textContent = c('checkMapsBtn');
          verifyBar.appendChild(mapsLink);
        }
      }

      if (trustedMatch && trustedMatch.publicProofUrl && /^https?:\/\//i.test(trustedMatch.publicProofUrl)) {
        const pubProof = document.createElement('a');
        pubProof.className = 'action-verify';
        pubProof.target = '_blank';
        pubProof.rel = 'noopener noreferrer';
        pubProof.href = trustedMatch.publicProofUrl;
        pubProof.textContent = c('publicProofBtn');
        verifyBar.appendChild(pubProof);
      }

      const sendLabel = document.createElement('strong');
      sendLabel.className = 'action-group-gap';
      sendLabel.textContent = isAnonFamily ? c('sponsorGroupLabel') : c('sendGroupLabel');
      const sendBar = document.createElement('div');
      sendBar.className = 'verify-quick-actions';

      const addSendAction = (actionParam, label) => {
        const a = document.createElement('a');
        a.className = 'action-send';
        a.href = `${baseThreadHref}&action=${actionParam}`;
        a.textContent = label;
        sendBar.appendChild(a);
      };

      if (isAnonFamily) {
        addSendAction('third_party', c('payLocalVendorBtn'));
        addSendAction('monthly_circle', c('joinMonthlyCircleBtn'));
      } else {
        addSendAction('send_sample', c('sendSampleBtn'));
        addSendAction('third_party', c('sendThirdPartyBtn'));
        addSendAction('send_direct', c('sendDirectlyBtn'));
      }

      checklist.append(verifyLabel, verifyBar, sendLabel, sendBar);
      el.proofModalBody.appendChild(checklist);
    } else {
      // Built-in Community Audit & Accountability for In Progress and Met (Delivered) records
      const auditBox = document.createElement('div');
      auditBox.className = 'verify-checklist-box';
      const auditLabel = document.createElement('strong');
      auditLabel.textContent = c('auditGroupLabel');
      const auditBar = document.createElement('div');
      auditBar.className = 'verify-quick-actions';

      if (req.liveLink && req.liveLink.includes('#live=')) {
        const openRec = document.createElement('a');
        openRec.className = 'action-verify';
        openRec.href = req.liveLink;
        openRec.textContent = c('openRecordThreadBtn');
        auditBar.appendChild(openRec);
      }
      if (req.socialVideoUrl && /^https?:\/\//i.test(req.socialVideoUrl)) {
        const sv = document.createElement('a');
        sv.className = 'action-verify';
        sv.target = '_blank';
        sv.rel = 'noopener noreferrer';
        sv.href = req.socialVideoUrl;
        sv.textContent = c('schoolSocialBtn');
        auditBar.appendChild(sv);
      }
      if (req.villageGroupUrl && /^https?:\/\//i.test(req.villageGroupUrl)) {
        const vg = document.createElement('a');
        vg.className = 'action-verify';
        vg.target = '_blank';
        vg.rel = 'noopener noreferrer';
        vg.href = req.villageGroupUrl;
        vg.textContent = c('villageGroupBtn');
        auditBar.appendChild(vg);
      }
      if (trustedMatch && trustedMatch.publicProofUrl && /^https?:\/\//i.test(trustedMatch.publicProofUrl)) {
        const pub = document.createElement('a');
        pub.className = 'action-verify';
        pub.target = '_blank';
        pub.rel = 'noopener noreferrer';
        pub.href = trustedMatch.publicProofUrl;
        pub.textContent = c('publicProofBtn');
        auditBar.appendChild(pub);
      }
      const disputeBtn = document.createElement('button');
      disputeBtn.type = 'button';
      disputeBtn.className = 'flag-link-btn';
      disputeBtn.style.marginInlineStart = '0';
      disputeBtn.textContent = c('disputeDeliveryBtn');
      disputeBtn.addEventListener('click', () => {
        el.proofModal.hidden = true;
        flagBoardItem('requests', req.id);
      });
      auditBar.appendChild(disputeBtn);

      auditBox.append(auditLabel, auditBar);
      el.proofModalBody.appendChild(auditBox);
    }

    if (req.id) {
      const idLine = document.createElement('div');
      idLine.className = 'fingerprint-box';
      const inner = document.createElement('div');
      const lbl = document.createElement('span');
      lbl.className = 'site-banner-label';
      lbl.textContent = c('listingIdLabel');
      const code = document.createElement('code');
      code.className = 'fingerprint-code';
      code.textContent = req.id;
      inner.append(lbl, code);
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'jump-pill-btn';
      copyBtn.textContent = lang === 'ar' ? 'نسخ' : 'Copy';
      copyBtn.addEventListener('click', () => {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(req.id).then(() => showToast(`${c('copiedIdToast')}: ${req.id}`)).catch(() => { });
        }
      });
      idLine.append(inner, copyBtn);
      el.proofModalBody.appendChild(idLine);
    }

    if (req.tipHash) {
      const hashLine = document.createElement('div');
      hashLine.className = 'fingerprint-box';
      const inner = document.createElement('div');
      const lbl = document.createElement('span');
      lbl.className = 'site-banner-label';
      lbl.textContent = c('tipHash');
      const code = document.createElement('code');
      code.className = 'fingerprint-code';
      code.textContent = `${req.tipHash.slice(0, 28)}…`;
      inner.append(lbl, code);
      hashLine.appendChild(inner);
      el.proofModalBody.appendChild(hashLine);
    }

    const mlTitle = document.createElement('div');
    mlTitle.className = 'field-label field-gap';
    mlTitle.textContent = c('milestones');
    el.proofModalBody.appendChild(mlTitle);

    const ul = document.createElement('ul');
    ul.className = 'milestone-list';
    for (const m of req.milestones || []) {
      const li = document.createElement('li');
      li.className = 'milestone-item';
      const dt = document.createElement('span');
      dt.className = 'milestone-date';
      dt.textContent = m.date;
      const txt = document.createElement('span');
      txt.textContent = lang === 'ar' ? m.labelAr : m.labelEn;
      li.append(dt, txt);
      ul.appendChild(li);
    }
    el.proofModalBody.appendChild(ul);
    el.proofModal.hidden = false;
  }

  function openVouchersModal() {
    if (!el.vouchersModal || !el.vouchersModalBody) return;
    el.vouchersModalTitle.textContent = c('vouchersModalTitle');
    el.vouchersModalBody.innerHTML = '';

    const desc = document.createElement('p');
    desc.className = 'modal-desc';
    desc.textContent = c('vouchersModalDesc');
    el.vouchersModalBody.appendChild(desc);

    const entries = Array.from(trustedVouchersMap.values());
    if (entries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'security-status-box';
      empty.textContent = c('vouchersEmpty');
      el.vouchersModalBody.appendChild(empty);
    } else {
      const list = document.createElement('div');
      list.style.display = 'flex';
      list.style.flexDirection = 'column';
      list.style.gap = '10px';

      for (const v of entries) {
        const card = document.createElement('div');
        card.className = 'security-status-box';
        card.style.flexDirection = 'column';
        card.style.alignItems = 'flex-start';
        card.style.gap = '6px';

        const top = document.createElement('div');
        top.style.display = 'flex';
        top.style.flexWrap = 'wrap';
        top.style.alignItems = 'center';
        top.style.gap = '8px';

        const nameEl = document.createElement('strong');
        const baseName = v.legalName || v.name || v.fingerprint;
        const aka = v.knownAs ? String(v.knownAs).trim() : '';
        const displayTitle = aka
          ? lang === 'ar'
            ? `${baseName} (يُعرف بـ: ${aka})`
            : `${baseName} (known as: ${aka})`
          : baseName;
        nameEl.textContent = `✓ ${displayTitle}`;
        const fpCode = document.createElement('code');
        fpCode.className = 'fingerprint-code';
        fpCode.dir = 'ltr';
        fpCode.style.unicodeBidi = 'isolate';
        fpCode.textContent = v.fingerprint;
        top.append(nameEl, fpCode);
        card.appendChild(top);

        const metaParts = [];
        if (v.role) metaParts.push(v.role);
        if (v.region) metaParts.push(v.region);
        if (v.confirmedBy) metaParts.push(`${c('regionalChainPrefix')}: ${v.confirmedBy}`);
        if (v.verifiedBy && !v.confirmedBy) metaParts.push(v.verifiedBy);
        if (metaParts.length > 0) {
          const meta = document.createElement('span');
          meta.textContent = metaParts.join(' · ');
          card.appendChild(meta);
        }

        const badgeBar = document.createElement('div');
        badgeBar.className = 'verify-quick-actions';
        badgeBar.style.marginTop = '4px';

        const pastCount = getVoucherDeliveredCount(v.fingerprint);
        if (pastCount > 0) {
          const tr = document.createElement('span');
          tr.className = 'track-record-badge';
          tr.textContent = formatTrackRecord(pastCount);
          badgeBar.appendChild(tr);
        }

        if (v.cvr) {
          const cleanCvr = String(v.cvr).replace(/\D/g, '');
          const cvrLink = document.createElement('a');
          cvrLink.className = 'action-verify';
          cvrLink.href = cleanCvr
            ? `https://datacvr.virk.dk/enhed/virksomhed/${encodeURIComponent(cleanCvr)}`
            : 'https://datacvr.virk.dk/';
          cvrLink.target = '_blank';
          cvrLink.rel = 'noopener noreferrer';
          cvrLink.dir = 'ltr';
          cvrLink.textContent = `CVR: ${cleanCvr || v.cvr} ↗`;
          badgeBar.appendChild(cvrLink);
        } else if (v.orgReg) {
          const regEl = document.createElement(v.orgRegUrl && /^https?:\/\//i.test(v.orgRegUrl) ? 'a' : 'span');
          regEl.className = 'action-verify';
          if (regEl.tagName === 'A') {
            regEl.href = v.orgRegUrl;
            regEl.target = '_blank';
            regEl.rel = 'noopener noreferrer';
          }
          regEl.textContent = `${v.orgReg}${regEl.tagName === 'A' ? ' ↗' : ''}`;
          badgeBar.appendChild(regEl);
        }

        const socialDefs = [
          ['linkedin', 'LinkedIn'],
          ['github', 'GitHub'],
          ['facebook', 'Facebook'],
          ['x', 'X'],
          ['website', lang === 'ar' ? 'الموقع الرسمي' : 'Website'],
        ];
        for (const [key, label] of socialDefs) {
          const url = v[key];
          if (url && /^https?:\/\//i.test(url)) {
            const sLink = document.createElement('a');
            sLink.className = 'action-verify';
            sLink.href = url;
            sLink.target = '_blank';
            sLink.rel = 'noopener noreferrer';
            sLink.textContent = `${label} ↗`;
            badgeBar.appendChild(sLink);
          }
        }

        if (v.publicProofUrl && /^https?:\/\//i.test(v.publicProofUrl)) {
          const pubLink = document.createElement('a');
          pubLink.className = 'action-verify';
          pubLink.href = v.publicProofUrl;
          pubLink.target = '_blank';
          pubLink.rel = 'noopener noreferrer';
          pubLink.textContent = c('publicProofBtn');
          badgeBar.appendChild(pubLink);
        }

        if (badgeBar.childElementCount > 0) {
          card.appendChild(badgeBar);
        }
        list.appendChild(card);
      }
      el.vouchersModalBody.appendChild(list);
    }

    const footer = document.createElement('div');
    footer.style.marginTop = '14px';
    footer.style.fontSize = '0.82rem';
    const rawLink = document.createElement('a');
    rawLink.href = './vouchers.json';
    rawLink.target = '_blank';
    rawLink.rel = 'noopener noreferrer';
    rawLink.style.color = 'var(--accent)';
    rawLink.style.fontWeight = '600';
    rawLink.textContent = c('viewRawRegistry');
    footer.appendChild(rawLink);
    el.vouchersModalBody.appendChild(footer);

    el.vouchersModal.hidden = false;
  }

  // ---------- Interactive Vetting & Approval Flow ----------
  function openSubmitModal() {
    vettedCandidate = null;
    el.vetChecks.hidden = true;
    el.vetChecks.innerHTML = '';
    el.vetForm.hidden = true;
    el.vetNofileFooter.hidden = false;
    el.vetError.hidden = true;
    el.vetFileInput.value = '';
    el.submitModal.hidden = false;
  }

  function addVetCheck(statusClass, text) {
    const div = document.createElement('div');
    div.className = `vet-check-item ${statusClass}`;
    div.textContent = text;
    el.vetChecks.appendChild(div);
  }

  async function handleVetFile(file) {
    if (!file) return;
    el.vetChecks.innerHTML = '';
    el.vetChecks.hidden = false;
    el.vetError.hidden = true;

    try {
      const raw = await file.text();
      const bundle = JSON.parse(raw);
      if (!bundle || bundle.format !== 'threads-verifiable-v1' || !bundle.thread) {
        throw new Error('Not a valid Threads signed record (.vthread.json).');
      }

      const thread = bundle.thread;
      const ver = await window.ThreadsChain.verifyThreadChain(thread);
      if (!ver.valid) {
        addVetCheck('bad', `✗ Rejected — Tampering detected: ${ver.reason}`);
        el.vetForm.hidden = true;
        el.vetNofileFooter.hidden = false;
        vettedCandidate = null;
        return;
      }

      addVetCheck('ok', `✓ Signatures & hash chain verified (${ver.checkedNodes} signed entries)`);

      if (ver.participants.length >= 2) {
        const voucher = ver.participants[1];
        addVetCheck(
          'ok',
          `✓ Independent voucher signed off: ${voucher.name}${voucher.role ? ` (${voucher.role})` : ''} · ${voucher.fingerprint}`
        );
      } else {
        addVetCheck(
          'warn',
          '⚠ Only 1 signer so far — recommended to get an independent local voucher Sign-Off before listing.'
        );
      }

      const anchors = thread.anchors || [];
      if (anchors.length > 0) {
        addVetCheck('ok', `✓ Permanently timestamped (${anchors.length} checkpoint${anchors.length === 1 ? '' : 's'})`);
      } else {
        addVetCheck('warn', '⚠ Not timestamped yet — requester can click "Lock & Timestamp" first.');
      }

      vettedCandidate = { thread, verification: ver };

      // Auto-populate form from thread metadata & first message
      const firstText = (thread.messages && thread.messages[0] && thread.messages[0].text) || '';
      const hasLedger = (thread.messages || []).some((m) => m.kind === 'ledger');
      el.vetTitle.value = thread.title || '';
      el.vetLocation.value = '';
      el.vetCategory.value = hasLedger ? 'funds' : 'equipment';
      el.vetStudents.value = '100';
      el.vetNeed.value = thread.title || '';
      el.vetSummary.value = firstText.slice(0, 380);
      el.vetProofUrl.value = '';

      el.vetForm.hidden = false;
      el.vetNofileFooter.hidden = true;
    } catch (err) {
      addVetCheck('bad', `✗ ${err.message || 'Could not read signed file'}`);
      el.vetForm.hidden = true;
      el.vetNofileFooter.hidden = false;
      vettedCandidate = null;
    }
  }

  async function handleVetApprove(e) {
    e.preventDefault();
    if (!vettedCandidate) return;
    el.vetError.hidden = true;

    const { thread, verification } = vettedCandidate;
    const reqPart = verification.participants[0] || { name: 'Requester', fingerprint: '' };
    const voucherPart = verification.participants[1] || {
      name: curatorCfg.owner ? `Curator (${curatorCfg.owner})` : 'Board Curator',
      fingerprint: reqPart.fingerprint,
    };

    const titleVal = el.vetTitle.value.trim();
    const locVal = el.vetLocation.value.trim();
    const needVal = el.vetNeed.value.trim();
    const sumVal = el.vetSummary.value.trim();
    const studentsVal = Math.max(1, parseInt(el.vetStudents.value, 10) || 100);
    const proofUrl = el.vetProofUrl.value.trim();
    const today = new Date().toISOString().slice(0, 10);

    const newReq = {
      id: `${thread.id.slice(0, 12)}-${Date.now().toString(36)}`,
      status: 'open',
      category:
        el.vetCategory.value === 'funds'
          ? 'funds'
          : el.vetCategory.value === 'skills'
            ? 'skills'
            : 'equipment',
      studentsImpacted: studentsVal,
      timestamped: (thread.anchors || []).length > 0,
      vouchedBy: voucherPart.role ? `${voucherPart.name} (${voucherPart.role})` : voucherPart.name,
      voucherFingerprint: voucherPart.fingerprint,
      requesterName: reqPart.role ? `${reqPart.name} (${reqPart.role})` : reqPart.name,
      requesterFingerprint: reqPart.fingerprint,
      tipHash: verification.tipHash,
      ...(proofUrl ? { proofUrl } : {}),
      createdAt: today,
      en: {
        title: titleVal,
        location: locVal,
        need: needVal,
        summary: sumVal,
      },
      ar: {
        title: titleVal,
        location: locVal,
        need: needVal,
        summary: sumVal,
      },
      milestones: [
        {
          date: today,
          labelEn: `Cryptographically verified (${verification.checkedNodes} signed entries) & approved to board`,
          labelAr: `تم التحقق التشفيري (${verification.checkedNodes} إدخالات موقّعة) والاعتماد في القائمة`,
        },
      ],
    };

    el.vetApproveBtn.disabled = true;
    try {
      dataset.requests = [newReq, ...(dataset.requests || [])];
      dataset.isDemo = false;
      el.demoBanner.hidden = true;
      await persistBoard(`Approve vetted request: ${titleVal}`);
      el.submitModal.hidden = true;
    } finally {
      el.vetApproveBtn.disabled = false;
    }
  }

  // ---------- Curator Modal ----------
  function openCuratorModal() {
    el.curOwner.value = curatorCfg.owner || '';
    el.curRepo.value = curatorCfg.repo || '';
    el.curToken.value = curatorCfg.token || '';
    el.curModeCheckbox.checked = Boolean(curatorCfg.curatorMode);
    el.curatorModal.hidden = false;
  }

  function handleCuratorSave(e) {
    e.preventDefault();
    curatorCfg = {
      owner: el.curOwner.value.trim(),
      repo: el.curRepo.value.trim(),
      token: el.curToken.value.trim(),
      curatorMode: el.curModeCheckbox.checked,
    };
    saveCuratorConfig();
    el.curatorModal.hidden = true;
    renderGrid();
    showToast('Curator settings saved');
  }

  async function openMyListingsModal() {
    if (!el.myListingsModal || !el.myListingsBody) return;
    const isAr = lang === 'ar';
    el.myListingsBody.innerHTML = '';
    el.myListingsModal.hidden = false;

    try {
      const res = window.ThreadsStorage && window.ThreadsStorage.init
        ? await window.ThreadsStorage.init()
        : { locked: false, state: { threads: [] } };
      if (res && res.locked) {
        const p = document.createElement('p');
        p.className = 'muted-note';
        p.textContent = isAr
          ? 'التطبيق مقفل بكلمة مرور — افتح Threads لفك القفل وعرض إعلاناتك.'
          : 'Your Threads vault is password-locked — open Threads to unlock and view your listings.';
        const a = document.createElement('a');
        a.className = 'btn btn-primary';
        a.href = './index.html';
        a.textContent = isAr ? 'فتح Threads' : 'Open Threads';
        el.myListingsBody.append(p, a);
        return;
      }

      const threads = (res && res.state && Array.isArray(res.state.threads)) ? res.state.threads : [];
      const listings = threads
        .filter((th) => th && th.listingCategory && th.listingCategory !== 'intro')
        .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));

      if (listings.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'muted-note';
        empty.style.margin = '4px 0';
        empty.textContent = isAr
          ? 'لم تنشئ أي إعلان بعد. اضغط «+ إنشاء إعلان» للبدء.'
          : 'You have not created any listings yet. Tap "+ Create a Listing" to start.';
        el.myListingsBody.appendChild(empty);
        return;
      }

      for (const th of listings) {
        const card = document.createElement('a');
        card.href = `./index.html#/thread/${encodeURIComponent(th.id)}`;
        card.style.cssText =
          'display:flex;flex-direction:column;gap:4px;padding:12px 14px;border-radius:12px;background:var(--bg-input);border:1px solid var(--border);text-decoration:none;color:var(--text-primary)';
        const top = document.createElement('div');
        top.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px';
        const title = document.createElement('strong');
        title.textContent = th.title || th.listingId || 'Listing';
        const badge = document.createElement('span');
        badge.className = `trust-tier-badge ${th.listedOnBoard ? 'is-trusted' : 'is-unvouched'}`;
        badge.textContent = th.listedOnBoard
          ? isAr ? '✓ منشور' : '✓ Live'
          : isAr ? 'مسودة' : 'Unlisted';
        top.append(title, badge);

        const sub = document.createElement('div');
        sub.style.cssText = 'font-size:0.8rem;color:var(--text-muted)';
        const msgCount = Array.isArray(th.messages) ? th.messages.length : 0;
        const inqCount = Array.isArray(th.donorInbox) ? th.donorInbox.length : 0;
        sub.textContent = isAr
          ? `${msgCount} رسائل${inqCount > 0 ? ` · 📥 ${inqCount} استفسارات` : ''}`
          : `${msgCount} entries${inqCount > 0 ? ` · 📥 ${inqCount} inquiries` : ''}`;

        card.append(top, sub);
        el.myListingsBody.appendChild(card);
      }
    } catch {
      const err = document.createElement('p');
      err.className = 'muted-note';
      err.textContent = isAr ? 'تعذّر تحميل إعلاناتك.' : 'Could not load your local listings.';
      el.myListingsBody.appendChild(err);
    }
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
      renderStats();
      renderFilters();
      renderGrid();
    });

    el.dirSearch.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderGrid();
    });

    if (el.myListingsBtn && el.myListingsModal) {
      el.myListingsBtn.addEventListener('click', openMyListingsModal);
    }
    if (el.myListingsClose && el.myListingsModal) {
      el.myListingsClose.addEventListener('click', () => (el.myListingsModal.hidden = true));
    }
    if (el.myListingsModal) {
      el.myListingsModal.addEventListener('click', (e) => {
        if (e.target === el.myListingsModal) el.myListingsModal.hidden = true;
      });
    }
    if (el.createListingBtn && el.createListingModal) {
      el.createListingBtn.addEventListener('click', () => (el.createListingModal.hidden = false));
    }
    if (el.createListingClose && el.createListingModal) {
      el.createListingClose.addEventListener('click', () => (el.createListingModal.hidden = true));
    }
    if (el.createListingModal) {
      el.createListingModal.addEventListener('click', (e) => {
        if (e.target === el.createListingModal) el.createListingModal.hidden = true;
      });
    }
    if (el.submitReqBtn) el.submitReqBtn.addEventListener('click', () => {
      if (activeSection === 'clubs') {
        window.location.href = './circles.html';
        return;
      }
      openSubmitModal();
    });

    el.browseTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        activeSection = tab.dataset.section || 'donations';
        applyLang();
        renderFilters();
        renderGrid();
      });
    });
    if (el.submitCloseBtn && el.submitModal) el.submitCloseBtn.addEventListener('click', () => (el.submitModal.hidden = true));
    if (el.submitDoneBtn && el.submitModal) el.submitDoneBtn.addEventListener('click', () => (el.submitModal.hidden = true));
    if (el.vetCancelBtn && el.submitModal) el.vetCancelBtn.addEventListener('click', () => (el.submitModal.hidden = true));
    if (el.submitModal) {
      el.submitModal.addEventListener('click', (e) => {
        if (e.target === el.submitModal) el.submitModal.hidden = true;
      });
    }

    if (el.vetDropzone && el.vetFileInput) {
      el.vetDropzone.addEventListener('click', () => el.vetFileInput.click());
      el.vetDropzone.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          el.vetFileInput.click();
        }
      });
    }
    if (el.vetFileInput) {
      el.vetFileInput.addEventListener('change', (e) => {
        const f = e.target.files && e.target.files[0];
        handleVetFile(f);
        e.target.value = '';
      });
    }
    if (el.vetForm) el.vetForm.addEventListener('submit', handleVetApprove);

    if (el.curatorBtn) el.curatorBtn.addEventListener('click', openCuratorModal);
    if (el.curatorCloseBtn && el.curatorModal) el.curatorCloseBtn.addEventListener('click', () => (el.curatorModal.hidden = true));
    if (el.curatorCancelBtn && el.curatorModal) el.curatorCancelBtn.addEventListener('click', () => (el.curatorModal.hidden = true));
    if (el.curatorForm) el.curatorForm.addEventListener('submit', handleCuratorSave);
    if (el.curatorModal) {
      el.curatorModal.addEventListener('click', (e) => {
        if (e.target === el.curatorModal) el.curatorModal.hidden = true;
      });
    }

    if (el.vouchersBtn) {
      el.vouchersBtn.addEventListener('click', openVouchersModal);
    }
    if (el.vouchersCloseBtn) {
      el.vouchersCloseBtn.addEventListener('click', () => (el.vouchersModal.hidden = true));
    }
    if (el.vouchersModal) {
      el.vouchersModal.addEventListener('click', (e) => {
        if (e.target === el.vouchersModal) el.vouchersModal.hidden = true;
      });
    }
    el.proofCloseBtn.addEventListener('click', () => (el.proofModal.hidden = true));
    el.proofModal.addEventListener('click', (e) => {
      if (e.target === el.proofModal) el.proofModal.hidden = true;
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        el.proofModal.hidden = true;
        if (el.vouchersModal) el.vouchersModal.hidden = true;
        if (el.submitModal) el.submitModal.hidden = true;
        if (el.curatorModal) el.curatorModal.hidden = true;
        if (el.createListingModal) el.createListingModal.hidden = true;
        if (el.myListingsModal) el.myListingsModal.hidden = true;
      }
    });

    let staticBoard = { version: 1, isDemo: true, requests: [] };
    try {
      const vRes = await fetch('./vouchers.json');
      if (vRes.ok) {
        const vData = await vRes.json();
        for (const v of vData.vouchers || []) {
          if (v && v.fingerprint) trustedVouchersMap.set(v.fingerprint.trim(), v);
        }
      }
    } catch {
      // ignore
    }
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
    try {
      const res = await fetch('./requests.json');
      if (res.ok) staticBoard = await res.json();
    } catch {
      // ignore
    }

    let remoteRequests = null;
    try {
      const rRes = await fetch(`${DEFAULT_RELAY_URL}/board/requests`, { cache: 'no-store' });
      if (rRes.ok) {
        const rData = await rRes.json();
        if (Array.isArray(rData.items)) remoteRequests = rData.items;
      }
    } catch {
      remoteRequests = null;
    }

    if (remoteRequests !== null) {
      dataset = {
        version: 1,
        isDemo: false,
        requests: mergeById(remoteRequests, staticBoard.requests || []),
      };
      saveLocalBoard();
    } else {
      // Offline fallback only when remote is unreachable
      const localSaved = loadLocalBoard();
      const localRequests = (localSaved && Array.isArray(localSaved.requests) ? localSaved.requests : []).filter(
        (x) => x && !REMOVED_DEMO_IDS.has(x.id)
      );
      dataset = {
        version: 1,
        isDemo: false,
        requests: mergeById(localRequests, staticBoard.requests || []),
      };
    }

    let staticCircles = { version: 1, isDemo: false, circles: [] };
    try {
      const cRes = await fetch('./circles.json', { cache: 'no-store' });
      if (cRes.ok) staticCircles = await cRes.json();
    } catch {
      // ignore
    }

    let remoteCircles = null;
    try {
      const rcRes = await fetch(`${DEFAULT_RELAY_URL}/board/circles`, { cache: 'no-store' });
      if (rcRes.ok) {
        const rcData = await rcRes.json();
        if (Array.isArray(rcData.items)) remoteCircles = rcData.items;
      }
    } catch {
      remoteCircles = null;
    }

    if (remoteCircles !== null) {
      circlesData = {
        version: 1,
        isDemo: false,
        circles: mergeById(remoteCircles, staticCircles.circles || []),
      };
      try {
        localStorage.setItem(LOCAL_CIRCLES_KEY, JSON.stringify(circlesData));
      } catch {
        // ignore
      }
    } else {
      let localCircles = [];
      try {
        const rawC = localStorage.getItem(LOCAL_CIRCLES_KEY);
        if (rawC) {
          const parsedC = JSON.parse(rawC);
          if (parsedC && Array.isArray(parsedC.circles)) {
            localCircles = parsedC.circles.filter((x) => x && !REMOVED_DEMO_IDS.has(x.id));
          }
        }
      } catch {
        // ignore
      }
      circlesData = {
        version: 1,
        isDemo: false,
        circles: mergeById(localCircles, staticCircles.circles || []),
      };
    }

    const params = new URLSearchParams(window.location.search);
    const urlTab = params.get('tab');
    const urlCat = params.get('cat');
    if (urlTab === 'donations' || urlTab === 'teachers' || urlTab === 'clubs') {
      activeSection = urlTab;
    } else if (urlCat === 'skills') {
      activeSection = 'teachers';
    } else if (urlCat === 'equipment' || urlCat === 'funds') {
      activeSection = 'donations';
      categoryFilter = urlCat;
    }

    applyLang();
    el.demoBanner.hidden = !dataset.isDemo;
    renderStats();
    renderFilters();
    renderGrid();
  }

  init();
})();
