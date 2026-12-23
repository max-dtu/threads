(() => {
  'use strict';

  const THEME_KEY = 'threads_theme_v1';
  const LANG_KEY = 'threads_lang_v1';
  const FUND_DB_NAME = 'threads_funds_db';
  const FUND_DB_VERSION = 1;
  const FUND_FB_KEY = 'threads_funds_fb_v1';
  const FUND_IDENTITY_KEY = 'threads_fund_identity_v1';
  const MAIN_DB_NAME = 'threads_local_db';
  const DEFAULT_RELAY_URL =
    (window.ThreadsConfig && window.ThreadsConfig.DEFAULT_RELAY_URL) ||
    'https://threads-zk-relay.xthreads.workers.dev';

  const COPY = {
    en: {
      backApp: '← Open App',
      navTitle: 'Transparent Fund',
      langSwitch: 'العربية',
      heroTitle: 'Village & School Fund',
      heroSub:
        'Track shared donations and expenses in a tamper-proof ledger backed by receipt photos, anonymous donor verification codes, and live read-only links.',
      createFund: '+ Create Fund',
      chips: [
        '✓ Tamper-proof ledger',
        '✓ Anonymous REF-xxxx codes',
        '✓ Signed receipt photos',
        '✓ Offline-first',
      ],
      myFunds: 'My Funds',
      watchedFunds: 'Watched Funds',
      emptyTitle: 'No funds yet',
      emptySub:
        'Create a transparent fund for a school, solar project, well, or village relief effort — or open a shared fund link from someone you trust.',
      ownerBadge: 'Treasurer (Owner)',
      viewerBadge: 'Read-only Viewer',
      back: '← Back',
      verifiedOk: '✓ Verified — Nothing altered',
      verifiedBad: '⚠ Altered — Check record',
      raised: 'Raised',
      spent: 'Spent',
      balance: 'Balance in Hand',
      goalOf: 'Goal',
      noGoal: 'No fixed goal',
      entriesCount: (n) => `${n} ${n === 1 ? 'entry' : 'entries'}`,
      addIn: '+ Donation',
      addOut: '− Expense',
      shareLink: 'Share Link',
      listBrowse: 'List on Browse',
      unlistBrowse: 'Unlist from Browse',
      viewBrowse: 'View on Browse →',
      exportHtml: 'Export .html',
      edit: 'Edit',
      del: 'Delete',
      refresh: 'Refresh',
      msgTreasurer: 'Message Treasurer',
      saveWatch: 'Save to Watched',
      watching: 'Watching ✓',
      lookupLabel: 'Verify Anonymous Donor Code (REF-xxxx)',
      lookupBtn: 'Verify',
      lookupFound: (amt, cur, date) => `✓ Found in signed ledger: +${amt} ${cur} recorded on ${date}.`,
      lookupMissing: (code) => `No donation matching ${code} was found in this fund.`,
      filterAll: 'All',
      filterIn: 'Donations (+)',
      filterOut: 'Expenses (−)',
      filterReceipts: 'Receipts',
      noEntries: 'No entries match this filter yet.',
      witness: 'Witness',
      copyReceipt: 'Copy Receipt',
      receiptCopied: (code) => `✓ Copied receipt message for ${code}`,
      modalCreateTitle: 'Create Transparent Fund',
      modalEditTitle: 'Edit Fund Details',
      saveChanges: 'Save Changes',
      titleLockHint: 'Title is locked after the first signed entry because it anchors the cryptographic genesis hash.',
      cancel: 'Cancel',
      lblTitle: 'Fund Title',
      lblCategory: 'Category',
      lblLocation: 'Location (Village / City)',
      lblGoal: 'Goal Amount',
      lblCurrency: 'Goal Currency',
      lblTreasurer: 'Treasurer Name',
      lblVoucher: 'Local Voucher / Witness (optional)',
      lblDesc: 'Purpose & Spending Plan',
      cats: {
        school: 'School & Education',
        water_power: 'Water / Solar / Power',
        medical: 'Medical & Health',
        community: 'Village Infrastructure',
        relief: 'Family Relief',
      },
      entryInTitle: 'Log Donation (+)',
      entryOutTitle: 'Log Expense (−)',
      lblAmount: 'Amount',
      lblEntryCur: 'Currency',
      lblDonor: 'Donor Name (or Anonymous)',
      lblVendor: 'Paid To / Item Purchased',
      lblRef: 'Receipt Code (REF-xxxx)',
      lblWitness: 'Witness / Co-Signer (optional)',
      lblNote: 'Notes',
      lblPhoto: 'Receipt Photo (optional, SHA-256 signed)',
      removePhoto: 'Remove Photo',
      signRecord: 'Sign & Record',
      anonymous: 'Anonymous',
      shareTitle: 'Share Live Read-Only Link',
      shareDesc:
        'Anyone with this link can view the live balance, entries, and receipts in read-only mode. Only your device can sign new entries.',
      copyLink: 'Copy Link',
      copyWa: 'Copy WhatsApp Summary',
      done: 'Done',
      syncLive: '✓ Live link synced with relay.',
      syncPending: 'Push to relay failed — check connection and try again.',
      browseListed: '✓ Listed on Browse (Donations → Funds).',
      browseUnlisted: 'Removed from Browse.',
      browseConfirmUnlist: 'Remove this fund from the public Browse directory?',
      deleteConfirm: 'Delete this fund from this device? (Unlist from Browse first if listed.)',
      deleted: 'Fund deleted.',
      refreshed: '✓ Updated from relay',
      upToDate: 'Already up to date',
      refreshFail: 'Could not reach relay right now.',
      copied: '✓ Copied',
      invalidAmt: 'Enter a valid amount greater than 0.',
      needTitle: 'Please enter a fund title.',
      sharedBad: 'Could not load shared fund link.',
      tamperedWarn: 'Rejected tampered remote fund data.',
      savedWatched: '✓ Saved to Watched Funds',
      printBtn: 'Print / Save PDF',
      donationSaved: (code) => `✓ Signed donation recorded · Code: ${code}`,
      expenseSaved: '✓ Signed expense recorded',
      defaultVoucherPrefix: 'Voucher',
      createdAt: 'Created',
      genHash: 'Genesis',
      tipHash: 'Latest Hash',
      treasurer: 'Treasurer',
    },
    ar: {
      backApp: 'العودة للتطبيق ←',
      navTitle: 'صندوق شفاف',
      langSwitch: 'English',
      heroTitle: 'صندوق القرية / المدرسة',
      heroSub:
        'وثّق التبرعات والمصاريف في سجل رقمي مقاوم للتلاعب مدعوم بصور الفواتير، وأكواد تحقق سرّية للمتبرعين، ورابط مباشر للقراءة فقط.',
      createFund: '+ إنشاء صندوق',
      chips: [
        '✓ سجل مقاوم للتلاعب',
        '✓ أكواد سرّية REF-xxxx',
        '✓ صور فواتير موقّعة',
        '✓ يعمل دون إنترنت',
      ],
      myFunds: 'صناديقي',
      watchedFunds: 'صناديق أتابعها',
      emptyTitle: 'لا توجد صناديق بعد',
      emptySub:
        'أنشئ صندوقاً شفافاً لمدرسة أو طاقة شمسية أو بئر أو دعم مجتمعي — أو افتح رابط صندوق مشترك من جهة موثوقة.',
      ownerBadge: 'أمين الصندوق (المالك)',
      viewerBadge: 'مشاهدة فقط',
      back: '→ رجوع',
      verifiedOk: '✓ موثّق — لم يتم التعديل',
      verifiedBad: '⚠ تحذير — تم تعديل السجل',
      raised: 'إجمالي الوارد',
      spent: 'إجمالي المصروف',
      balance: 'الرصيد المتبقي',
      goalOf: 'الهدف',
      noGoal: 'بدون هدف محدد',
      entriesCount: (n) => `${n} عملية`,
      addIn: '+ تبرع',
      addOut: '− مصروف',
      shareLink: 'مشاركة الرابط',
      listBrowse: 'نشر في التصفح',
      unlistBrowse: 'إزالة من التصفح',
      viewBrowse: 'عرض في التصفح ←',
      exportHtml: 'تصدير .html',
      edit: 'تعديل',
      del: 'حذف',
      refresh: 'تحديث',
      msgTreasurer: 'مراسلة أمين الصندوق',
      saveWatch: 'حفظ للمتابعة',
      watching: 'تتم المتابعة ✓',
      lookupLabel: 'تحقّق من كود المتبرع السري (REF-xxxx)',
      lookupBtn: 'تحقّق',
      lookupFound: (amt, cur, date) => `✓ موجود في السجل الموقّع: +${amt} ${cur} بتاريخ ${date}.`,
      lookupMissing: (code) => `لم يُعثر على تبرع بالكود ${code} في هذا الصندوق.`,
      filterAll: 'الكل',
      filterIn: 'التبرعات (+)',
      filterOut: 'المصاريف (−)',
      filterReceipts: 'الفواتير',
      noEntries: 'لا توجد عمليات ضمن هذا التصنيف بعد.',
      witness: 'الشاهد',
      copyReceipt: 'نسخ الإيصال',
      receiptCopied: (code) => `✓ تم نسخ رسالة الإيصال للكود ${code}`,
      modalCreateTitle: 'إنشاء صندوق شفاف',
      modalEditTitle: 'تعديل بيانات الصندوق',
      saveChanges: 'حفظ التغييرات',
      titleLockHint: 'يُقفل العنوان بعد أول عملية موقّعة لأنه مرتبط ببصمة التأسيس الرقمية.',
      cancel: 'إلغاء',
      lblTitle: 'اسم الصندوق',
      lblCategory: 'التصنيف',
      lblLocation: 'الموقع (القرية / المدينة)',
      lblGoal: 'المبلغ المستهدف',
      lblCurrency: 'عملة الهدف',
      lblTreasurer: 'اسم أمين الصندوق',
      lblVoucher: 'الجهة الضامنة / الشاهد (اختياري)',
      lblDesc: 'الهدف وخطة الصرف',
      cats: {
        school: 'مدرسة وتعليم',
        water_power: 'مياه / طاقة شمسية / كهرباء',
        medical: 'طب وصحة',
        community: 'بنية تحتية للقرية',
        relief: 'إغاثة عائلية',
      },
      entryInTitle: 'تسجيل تبرع (+)',
      entryOutTitle: 'تسجيل مصروف (−)',
      lblAmount: 'المبلغ',
      lblEntryCur: 'العملة',
      lblDonor: 'اسم المتبرع (أو مجهول)',
      lblVendor: 'المستفيد / البند المدفوع',
      lblRef: 'كود الإيصال (REF-xxxx)',
      lblWitness: 'الشاهد / الموقّع المشارك (اختياري)',
      lblNote: 'ملاحظات',
      lblPhoto: 'صورة الفاتورة (اختياري، موقّعة بـ SHA-256)',
      removePhoto: 'إزالة الصورة',
      signRecord: 'توقيع وتسجيل',
      anonymous: 'متبرع فاعل خير',
      shareTitle: 'مشاركة رابط مباشر للقراءة فقط',
      shareDesc:
        'يمكن لأي شخص لديه هذا الرابط متابعة الرصيد والعمليات والفواتير مباشرة للقراءة فقط. جهازك فقط يمكنه توقيع عمليات جديدة.',
      copyLink: 'نسخ الرابط',
      copyWa: 'نسخ ملخص واتساب',
      done: 'تم',
      syncLive: '✓ تم رفع أحدث نسخة إلى الخادم.',
      syncPending: 'تعذّر الرفع الآن — تحقّق من الاتصال وحاول مجدداً.',
      browseListed: '✓ تم نشر الصندوق في التصفح (التبرعات ← الصناديق).',
      browseUnlisted: 'تمت إزالة الصندوق من التصفح.',
      browseConfirmUnlist: 'إزالة هذا الصندوق من صفحة التصفح العامة؟',
      deleteConfirm: 'حذف هذا الصندوق من هذا الجهاز؟ (أزله من التصفح أولاً إن كان منشوراً.)',
      deleted: 'تم حذف الصندوق.',
      refreshed: '✓ تم التحديث من الخادم',
      upToDate: 'الصندوق محدّث بالفعل',
      refreshFail: 'تعذّر الوصول للخادم حالياً.',
      copied: '✓ تم النسخ',
      invalidAmt: 'أدخل مبلغاً صحيحاً أكبر من 0.',
      needTitle: 'يرجى إدخال اسم الصندوق.',
      sharedBad: 'تعذّر فتح رابط الصندوق المشارك.',
      tamperedWarn: 'تم رفض بيانات معدّلة أو غير موثوقة.',
      savedWatched: '✓ تم الحفظ في الصناديق المتابَعة',
      printBtn: 'طباعة / حفظ PDF',
      donationSaved: (code) => `✓ تم تسجيل التبرع · الكود: ${code}`,
      expenseSaved: '✓ تم تسجيل المصروف الموقّع',
      defaultVoucherPrefix: 'ضامن',
      createdAt: 'تاريخ الإنشاء',
      genHash: 'بصمة التأسيس',
      tipHash: 'آخر بصمة',
      treasurer: 'أمين الصندوق',
    },
  };

  let lang = 'en';
  let funds = [];
  let activeFundId = null;
  let activeFilter = 'all';
  let highlightRef = '';
  let verificationCache = new Map();
  let editingFundId = null;
  let entryDirection = 'in';
  let pendingPhoto = null;
  let toastTimer = null;
  let fundDbPromise = null;
  let useFb = false;
  let cachedIdentity = null;

  const $ = (id) => document.getElementById(id);

  const el = {
    navHomeLink: $('nav-home-link'),
    navBrandLink: $('nav-brand-link'),
    langToggle: $('fund-lang-toggle'),
    themeToggle: $('fund-theme-toggle'),
    viewHome: $('view-home'),
    viewFund: $('view-fund'),
    heroTitle: $('hero-title'),
    heroSubtitle: $('hero-subtitle'),
    heroChips: $('hero-chips'),
    createFundBtn: $('create-fund-btn'),
    myFundsHeading: $('my-funds-heading'),
    myFundsGrid: $('my-funds-grid'),
    watchedSection: $('watched-section'),
    watchedFundsHeading: $('watched-funds-heading'),
    watchedFundsGrid: $('watched-funds-grid'),
    fundBackBtn: $('fund-back-btn'),
    fundVerifyPill: $('fund-verify-pill'),
    dashCategory: $('dash-category'),
    dashRoleBadge: $('dash-role-badge'),
    dashTitle: $('dash-title'),
    dashDesc: $('dash-desc'),
    dashMetaChips: $('dash-meta-chips'),
    dashGoalLabel: $('dash-goal-label'),
    dashProgressPct: $('dash-progress-pct'),
    dashProgressFill: $('dash-progress-fill'),
    statRaisedLabel: $('stat-raised-label'),
    statRaisedVal: $('stat-raised-val'),
    statSpentLabel: $('stat-spent-label'),
    statSpentVal: $('stat-spent-val'),
    statBalanceLabel: $('stat-balance-label'),
    statBalanceVal: $('stat-balance-val'),
    currencyPills: $('currency-pills'),
    dashActionBar: $('dash-action-bar'),
    lookupLabel: $('lookup-label'),
    refLookupInput: $('ref-lookup-input'),
    refLookupBtn: $('ref-lookup-btn'),
    refLookupResult: $('ref-lookup-result'),
    ledgerFilters: $('ledger-filters'),
    ledgerList: $('ledger-list'),
    createFundModal: $('create-fund-modal'),
    createFundTitle: $('create-fund-title'),
    createFundClose: $('create-fund-close'),
    createFundCancel: $('create-fund-cancel'),
    createFundSubmit: $('create-fund-submit'),
    createFundForm: $('create-fund-form'),
    fTitle: $('f-title'),
    fTitleLockHint: $('f-title-lock-hint'),
    fCategory: $('f-category'),
    fLocation: $('f-location'),
    fGoal: $('f-goal'),
    fCurrency: $('f-currency'),
    fTreasurer: $('f-treasurer'),
    fVoucher: $('f-voucher'),
    fDesc: $('f-desc'),
    entryModal: $('entry-modal'),
    entryModalTitle: $('entry-modal-title'),
    entryClose: $('entry-close'),
    entryCancel: $('entry-cancel'),
    entrySubmit: $('entry-submit'),
    entryForm: $('entry-form'),
    eAmount: $('e-amount'),
    eCurrency: $('e-currency'),
    eParty: $('e-party'),
    eRef: $('e-ref'),
    eWitness: $('e-witness'),
    eNote: $('e-note'),
    ePhoto: $('e-photo'),
    ePhotoPreviewWrap: $('e-photo-preview-wrap'),
    ePhotoPreview: $('e-photo-preview'),
    ePhotoClear: $('e-photo-clear'),
    shareModal: $('share-modal'),
    shareModalTitle: $('share-modal-title'),
    shareClose: $('share-close'),
    shareDoneBtn: $('share-done-btn'),
    shareDesc: $('share-desc'),
    shareUrlInput: $('share-url-input'),
    shareCopyBtn: $('share-copy-btn'),
    shareWaBtn: $('share-wa-btn'),
    shareStatusNote: $('share-status-note'),
    lightbox: $('receipt-lightbox'),
    lightboxImg: $('lightbox-img'),
    lightboxClose: $('lightbox-close'),
    toast: $('toast'),
  };

  function c() {
    return COPY[lang] || COPY.en;
  }

  function h(tag, attrs, ...children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === 'className') node.className = v;
        else if (k === 'textContent') node.textContent = v;
        else if (k.startsWith('on') && typeof v === 'function') {
          node.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (k === 'style' && typeof v === 'string') {
          node.setAttribute('style', v);
        } else if (v === true) {
          node.setAttribute(k, '');
        } else {
          node.setAttribute(k, String(v));
        }
      }
    }
    for (const child of children.flat()) {
      if (child === null || child === undefined || child === false) continue;
      node.appendChild(
        child instanceof Node ? child : document.createTextNode(String(child))
      );
    }
    return node;
  }

  function showToast(msg, ms = 3200) {
    if (!el.toast) return;
    el.toast.textContent = msg;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, ms);
  }

  async function copyText(str) {
    try {
      await navigator.clipboard.writeText(str);
      return true;
    } catch {
      const ta = document.createElement('textarea');
      ta.value = str;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      ta.remove();
      return ok;
    }
  }

  function randomHex(byteLen) {
    const buf = new Uint8Array(byteLen);
    crypto.getRandomValues(buf);
    return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  function encodeB64UrlJson(obj) {
    const bytes = new TextEncoder().encode(JSON.stringify(obj));
    return window.ThreadsCrypto.bytesToBase64(bytes)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
  }

  function decodeB64UrlJson(str) {
    const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
    const bytes = window.ThreadsCrypto.base64ToBytes(b64);
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  function formatNum(num) {
    const n = Number(num) || 0;
    return n.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US', {
      maximumFractionDigits: 2,
    });
  }

  function formatDate(ts) {
    if (!ts) return '';
    try {
      return new Date(ts).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return new Date(ts).toISOString().slice(0, 10);
    }
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function slugify(str) {
    return (
      String(str || 'fund')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'transparent-fund'
    );
  }

  // ---------- Theme & Language ----------
  function applyTheme(mode) {
    document.documentElement.setAttribute('data-theme', mode === 'dark' ? 'dark' : 'light');
  }

  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem(THEME_KEY);
    } catch {
      saved = null;
    }
    const prefersDark =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(saved === 'dark' || saved === 'light' ? saved : prefersDark ? 'dark' : 'light');
  }

  function toggleTheme() {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // ignore
    }
  }

  function initLang() {
    try {
      const params = new URLSearchParams(window.location.search);
      const q = (params.get('lang') || '').toLowerCase();
      if (q === 'ar' || q === 'en') {
        lang = q;
        return;
      }
      const saved = localStorage.getItem(LANG_KEY);
      if (saved === 'ar' || saved === 'en') lang = saved;
    } catch {
      lang = 'en';
    }
  }

  function applyLang() {
    const t = c();
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    el.navHomeLink.setAttribute('aria-label', t.backApp);
    el.navHomeLink.setAttribute('title', t.backApp);
    if (el.navBrandLink) {
      el.navBrandLink.setAttribute('aria-label', t.navTitle);
      el.navBrandLink.setAttribute('title', t.navTitle);
    }
    el.langToggle.textContent = t.langSwitch;
    el.heroTitle.textContent = t.heroTitle;
    el.heroSubtitle.textContent = t.heroSub;
    el.createFundBtn.textContent = t.createFund;
    el.heroChips.replaceChildren(...t.chips.map((ch) => h('span', { className: 'trust-chip' }, ch)));
    el.myFundsHeading.textContent = t.myFunds;
    el.watchedFundsHeading.textContent = t.watchedFunds;
    el.fundBackBtn.textContent = t.back;
    el.statRaisedLabel.textContent = t.raised;
    el.statSpentLabel.textContent = t.spent;
    el.statBalanceLabel.textContent = t.balance;
    el.lookupLabel.textContent = t.lookupLabel;
    el.refLookupBtn.textContent = t.lookupBtn;
    $('lbl-f-title').textContent = t.lblTitle;
    $('lbl-f-category').textContent = t.lblCategory;
    $('lbl-f-location').textContent = t.lblLocation;
    $('lbl-f-goal').textContent = t.lblGoal;
    $('lbl-f-currency').textContent = t.lblCurrency;
    $('lbl-f-treasurer').textContent = t.lblTreasurer;
    $('lbl-f-voucher').textContent = t.lblVoucher;
    $('lbl-f-desc').textContent = t.lblDesc;
    el.createFundCancel.textContent = t.cancel;
    $('lbl-e-amount').textContent = t.lblAmount;
    $('lbl-e-currency').textContent = t.lblEntryCur;
    $('lbl-e-ref').textContent = t.lblRef;
    $('lbl-e-witness').textContent = t.lblWitness;
    $('lbl-e-note').textContent = t.lblNote;
    $('lbl-e-photo').textContent = t.lblPhoto;
    el.ePhotoClear.textContent = t.removePhoto;
    el.entryCancel.textContent = t.cancel;
    el.entrySubmit.textContent = t.signRecord;
    el.shareModalTitle.textContent = t.shareTitle;
    el.shareDesc.textContent = t.shareDesc;
    el.shareCopyBtn.textContent = t.copyLink;
    el.shareWaBtn.textContent = t.copyWa;
    el.shareDoneBtn.textContent = t.done;

    for (const opt of el.fCategory.options) {
      if (t.cats[opt.value]) opt.textContent = t.cats[opt.value];
    }

    renderHome();
    if (activeFundId) renderDashboard();
  }

  // ---------- Storage (IndexedDB + localStorage fallback) ----------
  function openFundDb() {
    if (useFb) return Promise.resolve(null);
    if (fundDbPromise) return fundDbPromise;
    fundDbPromise = new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        useFb = true;
        resolve(null);
        return;
      }
      try {
        const req = indexedDB.open(FUND_DB_NAME, FUND_DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('funds')) {
            db.createObjectStore('funds', { keyPath: 'id' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          useFb = true;
          resolve(null);
        };
      } catch {
        useFb = true;
        resolve(null);
      }
    });
    return fundDbPromise;
  }

  function loadFundsFallback() {
    try {
      const raw = localStorage.getItem(FUND_FB_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveFundsFallback(list) {
    try {
      localStorage.setItem(FUND_FB_KEY, JSON.stringify(list));
    } catch {
      // ignore quota errors
    }
  }

  async function loadAllFunds() {
    const db = await openFundDb();
    if (!db) return loadFundsFallback();
    return new Promise((resolve) => {
      try {
        const tx = db.transaction('funds', 'readonly');
        const req = tx.objectStore('funds').getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => resolve(loadFundsFallback());
      } catch {
        resolve(loadFundsFallback());
      }
    });
  }

  async function saveFund(fund) {
    const idx = funds.findIndex((f) => f.id === fund.id);
    if (idx >= 0) funds[idx] = fund;
    else funds.unshift(fund);
    const db = await openFundDb();
    if (!db) {
      saveFundsFallback(funds);
      return;
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction('funds', 'readwrite');
        tx.objectStore('funds').put(fund);
        tx.oncomplete = () => resolve();
        tx.onerror = () => {
          saveFundsFallback(funds);
          resolve();
        };
      } catch {
        saveFundsFallback(funds);
        resolve();
      }
    });
  }

  async function deleteFundLocal(fundId) {
    funds = funds.filter((f) => f.id !== fundId);
    const db = await openFundDb();
    if (!db) {
      saveFundsFallback(funds);
      return;
    }
    return new Promise((resolve) => {
      try {
        const tx = db.transaction('funds', 'readwrite');
        tx.objectStore('funds').delete(fundId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  // ---------- Identity (reuse Threads main identity if unencrypted & available) ----------
  function readMainThreadsIdentity() {
    return new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') return resolve(null);
      try {
        let aborted = false;
        const req = indexedDB.open(MAIN_DB_NAME);
        req.onupgradeneeded = () => {
          aborted = true;
          try {
            req.transaction.abort();
          } catch {
            // ignore
          }
          resolve(null);
        };
        req.onsuccess = () => {
          if (aborted) return;
          const db = req.result;
          if (!db.objectStoreNames.contains('meta')) {
            db.close();
            return resolve(null);
          }
          try {
            const tx = db.transaction('meta', 'readonly');
            const getReq = tx.objectStore('meta').get('identity');
            getReq.onsuccess = () => {
              db.close();
              const val = getReq.result;
              if (val && !val.encrypted && val.fingerprint && val.privateJwk && val.publicJwk) {
                resolve(val);
              } else {
                resolve(null);
              }
            };
            getReq.onerror = () => {
              db.close();
              resolve(null);
            };
          } catch {
            db.close();
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async function ensureIdentity(preferredName = '') {
    if (cachedIdentity) {
      if (preferredName && preferredName.trim() && cachedIdentity.displayName !== preferredName.trim()) {
        return { ...cachedIdentity, displayName: preferredName.trim() };
      }
      return cachedIdentity;
    }
    const mainIdent = await readMainThreadsIdentity();
    if (mainIdent) {
      cachedIdentity = mainIdent;
      if (preferredName && preferredName.trim()) {
        return { ...mainIdent, displayName: preferredName.trim() };
      }
      return mainIdent;
    }
    try {
      const raw = localStorage.getItem(FUND_IDENTITY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.fingerprint && parsed.privateJwk && parsed.publicJwk) {
          cachedIdentity = parsed;
          if (preferredName && preferredName.trim()) {
            return { ...parsed, displayName: preferredName.trim() };
          }
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    const created = await window.ThreadsCrypto.generateSigningIdentity(
      preferredName || 'Treasurer',
      'Treasurer'
    );
    cachedIdentity = created;
    try {
      localStorage.setItem(FUND_IDENTITY_KEY, JSON.stringify(created));
    } catch {
      // ignore
    }
    return created;
  }

  // ---------- Receipt Image Compression + SHA-256 ----------
  function dataUrlToBytes(dataUrl) {
    const comma = dataUrl.indexOf(',');
    if (comma < 0) return new Uint8Array(0);
    return window.ThreadsCrypto.base64ToBytes(dataUrl.slice(comma + 1));
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ''));
      fr.onerror = () => reject(new Error('Could not read file'));
      fr.readAsDataURL(file);
    });
  }

  async function compressReceiptImage(file) {
    const origDataUrl = await readFileAsDataUrl(file);
    let finalDataUrl = origDataUrl;
    let finalMime = file.type || 'image/jpeg';

    try {
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = reject;
        i.src = origDataUrl;
      });
      const maxW = 960;
      const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const hPx = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = hPx;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, w, hPx);
        finalDataUrl = canvas.toDataURL('image/jpeg', 0.72);
        finalMime = 'image/jpeg';
      }
    } catch {
      // fall back to original image bytes
    }

    const bytes = dataUrlToBytes(finalDataUrl);
    const sha256 = await window.ThreadsCrypto.sha256Hex(bytes);
    return {
      id: `rcpt-${randomHex(6)}`,
      name: (file.name || 'receipt.jpg').slice(0, 80),
      mime: finalMime,
      size: bytes.length,
      kind: 'image',
      sha256,
      dataUrl: finalDataUrl,
    };
  }

  // ---------- Cryptographic Verification ----------
  async function verifyFundFull(fund) {
    const base = await window.ThreadsChain.verifyThreadChain(fund);
    if (!base.valid) return base;
    for (const msg of fund.messages || []) {
      for (const att of msg.attachments || []) {
        if (att && att.dataUrl && att.sha256) {
          if (!String(att.dataUrl).startsWith('data:image/')) {
            return {
              valid: false,
              checkedNodes: base.checkedNodes,
              reason: `Node #${msg.index} contains an invalid receipt attachment.`,
              tipHash: base.tipHash,
            };
          }
          const digest = await window.ThreadsCrypto.sha256Hex(dataUrlToBytes(att.dataUrl));
          if (digest !== att.sha256) {
            return {
              valid: false,
              checkedNodes: base.checkedNodes,
              reason: `Receipt photo on entry #${msg.index} does not match signed hash.`,
              tipHash: base.tipHash,
            };
          }
        }
      }
    }
    return base;
  }

  // ---------- Entry Text Encoding / Parsing ----------
  function buildEntryText({ direction, party, note, witness }) {
    const lines = [];
    if (party) lines.push(`${direction === 'out' ? 'Paid To' : 'Donor'}: ${party}`);
    if (witness) lines.push(`Witness: ${witness}`);
    if (note) lines.push(note);
    return lines.join('\n');
  }

  function parseEntryText(rawText) {
    const lines = String(rawText || '').split('\n');
    let party = '';
    let witness = '';
    const noteLines = [];
    for (const line of lines) {
      if (!party && /^(Donor|Paid To):\s*/i.test(line)) {
        party = line.replace(/^(Donor|Paid To):\s*/i, '').trim();
      } else if (!witness && /^Witness:\s*/i.test(line)) {
        witness = line.replace(/^Witness:\s*/i, '').trim();
      } else {
        noteLines.push(line);
      }
    }
    return { party, witness, note: noteLines.join('\n').trim() };
  }

  function isOwner(fund) {
    return Boolean(fund && !(fund.sync && fund.sync.readOnly));
  }

  function getActiveFund() {
    return funds.find((f) => f.id === activeFundId) || null;
  }

  function computeFundGoalStats(fund) {
    const summary = window.ThreadsChain.computeLedgerSummary(fund);
    const goalCur = String(fund.goalCurrency || 'USD').toUpperCase();
    const goalAmt = Number(fund.goalAmount) || 0;
    const primary = summary.find((s) => s.currency === goalCur) || {
      currency: goalCur,
      totalIn: 0,
      totalOut: 0,
      balance: 0,
      count: 0,
    };
    const pct = goalAmt > 0 ? Math.min(100, Math.round((primary.totalIn / goalAmt) * 100)) : 0;
    return { summary, primary, goalCur, goalAmt, pct };
  }

  // ---------- Relay Sharing (Zero-Knowledge Read-Only Link) ----------
  function buildShareUrl(relayUrl, channelId, syncKey) {
    const token = encodeB64UrlJson({ r: relayUrl, c: channelId, k: syncKey });
    return `${window.location.origin}${window.location.pathname}#fund=${token}`;
  }

  async function ensureFundSyncMeta(fund) {
    const base = String(DEFAULT_RELAY_URL || '').replace(/\/+$/, '');
    if (!fund.sync || !fund.sync.syncKey || !fund.sync.channelId) {
      const syncKey = window.ThreadsCrypto.generateSyncKeyB64Url();
      const writeToken = window.ThreadsCrypto.generateSyncKeyB64Url();
      const channelId = await window.ThreadsCrypto.sha256Hex(`threads-fund-v1:${fund.id}:${syncKey}`);
      fund.sync = {
        relayUrl: base,
        channelId,
        syncKey,
        writeToken,
        readOnly: false,
        lastVersion: 0,
      };
    } else if (!fund.sync.readOnly && !fund.sync.writeToken) {
      fund.sync.writeToken = window.ThreadsCrypto.generateSyncKeyB64Url();
    }
    return fund.sync;
  }

  async function pushFundToRelay(fund) {
    if (!isOwner(fund)) return { ok: false };
    const sync = await ensureFundSyncMeta(fund);
    // Strip secrets (writeToken and Browse deleteToken) before encrypting
    const { writeToken, ...safeSync } = sync;
    const { browseListing: _omitListing, ...publicFund } = fund;
    const payload = { ...publicFund, sync: safeSync };
    const envelope = await window.ThreadsCrypto.encryptJSONWithRawKey(sync.syncKey, payload);
    const writeTokenHash = await window.ThreadsCrypto.sha256Hex(writeToken);
    const res = await fetch(`${sync.relayUrl}/relay/${encodeURIComponent(sync.channelId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        envelope,
        nodeCount: (fund.messages || []).length,
        writeToken,
        writeTokenHash,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Relay error (${res.status})`);
    fund.sync.lastVersion = Number(data.version) || fund.sync.lastVersion;
    await saveFund(fund);
    return {
      ok: true,
      url: buildShareUrl(sync.relayUrl, sync.channelId, sync.syncKey),
      version: fund.sync.lastVersion,
    };
  }

  async function pullFundFromRelay(relayUrl, channelId, syncKey, since = 0) {
    const base = String(relayUrl || '').replace(/\/+$/, '');
    const res = await fetch(
      `${base}/relay/${encodeURIComponent(channelId)}?since=${encodeURIComponent(since)}`
    );
    if (!res.ok) throw new Error(`Relay ${res.status}`);
    const data = await res.json();
    if (data.unchanged) return { unchanged: true, version: Number(data.version) || since };
    if (!data.envelope) throw new Error('Missing encrypted envelope');
    const remote = await window.ThreadsCrypto.decryptJSONWithRawKey(syncKey, data.envelope);
    if (!remote || !remote.id || !remote.verifiable) throw new Error('Invalid fund payload');
    const ver = await verifyFundFull(remote);
    if (!ver.valid) throw new Error(ver.reason || c().tamperedWarn);
    remote.sync = {
      relayUrl: base,
      channelId,
      syncKey,
      readOnly: true,
      lastVersion: Number(data.version) || 1,
    };
    delete remote.browseListing;
    return { unchanged: false, fund: remote, verification: ver, version: remote.sync.lastVersion };
  }

  async function checkVoucherMatch(fp) {
    try {
      const res = await fetch('./vouchers.json', { cache: 'no-store' });
      if (!res.ok) return null;
      const data = await res.json();
      const norm = String(fp || '').trim().toUpperCase();
      for (const v of data.vouchers || []) {
        if (!v) continue;
        const fps = Array.isArray(v.devices)
          ? v.devices.map((d) => d && d.fingerprint).filter(Boolean)
          : Array.isArray(v.fingerprints)
            ? v.fingerprints
            : v.fingerprint
              ? [v.fingerprint]
              : [];
        if (fps.some((x) => String(x || '').trim().toUpperCase() === norm)) {
          return v.name || v.organization || norm;
        }
      }
    } catch {
      // ignore offline
    }
    return null;
  }

  // ---------- Optional Publish / Unlist on Browse ----------
  async function publishFundToBrowse(fund) {
    if (!isOwner(fund)) return;
    const t = c();
    const pushRes = await pushFundToRelay(fund);
    if (!pushRes.ok) throw new Error(t.syncPending);

    const existing = fund.browseListing || null;
    const itemId = (existing && existing.id) || fund.id;
    const deleteToken = (existing && existing.deleteToken) || window.ThreadsCrypto.generateSyncKeyB64Url();
    const deleteTokenHash = await window.ThreadsCrypto.sha256Hex(deleteToken);
    const pow = existing ? undefined : await window.ThreadsCrypto.solveListingPoW(itemId, 14);
    const voucherName = await checkVoucherMatch(fund.treasurerFingerprint);
    const stats = computeFundGoalStats(fund);
    const goalText = stats.goalAmt > 0 ? `${formatNum(stats.goalAmt)} ${stats.goalCur}` : 'Open goal';
    const desc = (fund.description || '').trim();
    const summaryText = `Transparent Fund (${goalText}). ${desc || `${fund.title} — verified receipt-backed community fund.`}`;

    const item = {
      id: itemId,
      category: 'funds',
      status: 'open',
      liveLink: pushRes.url,
      vouched: Boolean(voucherName),
      ...(voucherName ? { vouchedBy: voucherName } : {}),
      ...(fund.treasurerFingerprint ? { posterFingerprint: fund.treasurerFingerprint } : {}),
      deleteTokenHash,
      en: {
        title: fund.title,
        location: fund.location || 'Community',
        need: `Goal: ${goalText} · Raised: ${formatNum(stats.primary.totalIn)} ${stats.goalCur}`,
        summary: summaryText,
      },
      ar: {
        title: fund.title,
        location: fund.location || 'مجتمع محلي',
        need: `الهدف: ${goalText} · تم جمع: ${formatNum(stats.primary.totalIn)} ${stats.goalCur}`,
        summary: summaryText,
      },
    };

    const res = await fetch(`${String(DEFAULT_RELAY_URL).replace(/\/+$/, '')}/board/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        item,
        ...(pow ? { pow } : {}),
        ...(existing ? { deleteToken } : {}),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Browse publish failed (${res.status})`);
    fund.browseListing = { id: itemId, deleteToken, postedAt: Date.now() };
    await saveFund(fund);
    showToast(t.browseListed);
    renderDashboard();
  }

  async function unlistFundFromBrowse(fund) {
    if (!fund.browseListing) return;
    const t = c();
    if (!window.confirm(t.browseConfirmUnlist)) return;
    const res = await fetch(`${String(DEFAULT_RELAY_URL).replace(/\/+$/, '')}/board/requests/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: fund.browseListing.id,
        deleteToken: fund.browseListing.deleteToken,
      }),
    });
    if (!res.ok && res.status !== 404) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `Unlist failed (${res.status})`);
    }
    delete fund.browseListing;
    await saveFund(fund);
    showToast(t.browseUnlisted);
    renderDashboard();
  }

  // ---------- Standalone .html Audit Report Export ----------
  function exportFundHtml(fund) {
    const t = c();
    const stats = computeFundGoalStats(fund);
    const ver = verificationCache.get(fund.id) || { valid: true, tipHash: '' };
    const isRtl = lang === 'ar';
    const summaryRows = stats.summary
      .map(
        (s) =>
          `<tr><td>${escapeHtml(s.currency)}</td><td>+${escapeHtml(formatNum(s.totalIn))}</td><td>−${escapeHtml(formatNum(s.totalOut))}</td><td><strong>${escapeHtml(formatNum(s.balance))}</strong></td><td>${s.count}</td></tr>`
      )
      .join('');

    const entryRows = (fund.messages || [])
      .map((msg) => {
        const l = msg.ledger || {};
        const parsed = parseEntryText(msg.text);
        const sign = l.direction === 'out' ? '−' : '+';
        const rcpts = (msg.attachments || [])
          .filter((a) => a && a.dataUrl && String(a.dataUrl).startsWith('data:image/'))
          .map(
            (a) =>
              `<div class="rcpt"><img src="${escapeHtml(a.dataUrl)}" alt="Receipt" /><div class="hash">SHA-256: ${escapeHtml((a.sha256 || '').slice(0, 16))}…</div></div>`
          )
          .join('');
        return `<tr>
          <td>#${msg.index}</td>
          <td>${escapeHtml(formatDate(msg.createdAt))}</td>
          <td class="${l.direction === 'out' ? 'out' : 'in'}">${sign}${escapeHtml(formatNum(l.amount))} ${escapeHtml(l.currency || 'USD')}</td>
          <td><code>${escapeHtml(l.ref || '—')}</code></td>
          <td>${escapeHtml(parsed.party || '—')}${parsed.witness ? `<br><small>${escapeHtml(t.witness)}: ${escapeHtml(parsed.witness)}</small>` : ''}</td>
          <td>${escapeHtml(parsed.note || '')}${rcpts}</td>
          <td><code>${escapeHtml((msg.nodeHash || '').slice(0, 12))}…</code></td>
        </tr>`;
      })
      .join('');

    const html = `<!DOCTYPE html>
<html lang="${lang}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(fund.title)} — Audit Report</title>
<style>
  body{font-family:system-ui,-apple-system,sans-serif;max-width:960px;margin:0 auto;padding:24px;color:#0f172a;background:#fff;line-height:1.5}
  .top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;border-bottom:2px solid #10b981;padding-bottom:14px;margin-bottom:18px;flex-wrap:wrap}
  h1{margin:0 0 4px;font-size:1.5rem}
  .badge{display:inline-block;padding:4px 10px;border-radius:999px;font-size:.82rem;font-weight:700;background:${ver.valid ? '#d1fae5' : '#fee2e2'};color:${ver.valid ? '#065f46' : '#991b1b'}}
  .meta{font-size:.84rem;color:#475569;margin-top:6px}
  .stats{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:16px 0}
  .stat{border:1px solid #cbd5e1;border-radius:10px;padding:12px;background:#f8fafc}
  .stat small{color:#64748b;font-weight:700;text-transform:uppercase;font-size:.72rem}
  .stat strong{display:block;font-size:1.25rem;margin-top:2px}
  table{width:100%;border-collapse:collapse;margin-top:12px;font-size:.86rem}
  th,td{border:1px solid #cbd5e1;padding:8px 10px;text-align:start;vertical-align:top}
  th{background:#f1f5f9}
  .in{color:#059669;font-weight:700}.out{color:#b45309;font-weight:700}
  code{font-family:ui-monospace,monospace;font-size:.78rem;background:#f1f5f9;padding:2px 4px;border-radius:4px}
  .rcpt{margin-top:6px}.rcpt img{max-width:160px;max-height:120px;border:1px solid #cbd5e1;border-radius:6px;display:block}
  .hash{font-size:.7rem;color:#64748b;font-family:ui-monospace,monospace}
  .print-btn{background:#10b981;color:#fff;border:0;border-radius:8px;padding:8px 14px;font-weight:700;cursor:pointer}
  @media print{.print-btn{display:none}}
</style>
</head>
<body>
  <div class="top">
    <div>
      <h1>${escapeHtml(fund.title)}</h1>
      <span class="badge">${escapeHtml(ver.valid ? t.verifiedOk : t.verifiedBad)}</span>
      <div class="meta">
        ${escapeHtml(t.cats[fund.category] || fund.category)} · ${escapeHtml(fund.location || '')}<br>
        ${escapeHtml(t.treasurer)}: ${escapeHtml(fund.treasurerName || 'Treasurer')} (<code>${escapeHtml(fund.treasurerFingerprint || '')}</code>)
        ${fund.voucherName ? ` · ${escapeHtml(t.defaultVoucherPrefix)}: ${escapeHtml(fund.voucherName)}` : ''}<br>
        ${escapeHtml(t.genHash)}: <code>${escapeHtml((fund.genesisHash || '').slice(0, 20))}…</code> · ${escapeHtml(t.tipHash)}: <code>${escapeHtml((ver.tipHash || '').slice(0, 20))}…</code>
      </div>
    </div>
    <button class="print-btn" onclick="window.print()">${escapeHtml(t.printBtn)}</button>
  </div>
  ${fund.description ? `<p>${escapeHtml(fund.description)}</p>` : ''}
  <div class="stats">
    <div class="stat"><small>${escapeHtml(t.raised)} (${escapeHtml(stats.goalCur)})</small><strong>+${escapeHtml(formatNum(stats.primary.totalIn))}</strong></div>
    <div class="stat"><small>${escapeHtml(t.spent)} (${escapeHtml(stats.goalCur)})</small><strong>−${escapeHtml(formatNum(stats.primary.totalOut))}</strong></div>
    <div class="stat"><small>${escapeHtml(t.balance)} (${escapeHtml(stats.goalCur)})</small><strong>${escapeHtml(formatNum(stats.primary.balance))}</strong></div>
  </div>
  ${summaryRows ? `<h2>Summary by Currency</h2><table><thead><tr><th>Currency</th><th>Total In</th><th>Total Out</th><th>Balance</th><th>Entries</th></tr></thead><tbody>${summaryRows}</tbody></table>` : ''}
  <h2>Signed Ledger (${(fund.messages || []).length})</h2>
  <table><thead><tr><th>#</th><th>Date</th><th>Amount</th><th>Code</th><th>Party</th><th>Notes &amp; Receipts</th><th>Hash</th></tr></thead><tbody>${entryRows}</tbody></table>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slugify(fund.title)}-audit.html`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---------- Rendering ----------
  function createFundCard(fund) {
    const t = c();
    const stats = computeFundGoalStats(fund);
    const owned = isOwner(fund);
    return h(
      'button',
      {
        type: 'button',
        className: 'fund-card',
        onclick: () => openFund(fund.id),
      },
      h(
        'div',
        { className: 'fund-card-top' },
        h('span', { className: 'cat-badge' }, t.cats[fund.category] || fund.category || t.cats.community),
        h('span', { className: `role-badge${owned ? '' : ' is-viewer'}` }, owned ? t.ownerBadge : t.viewerBadge)
      ),
      h('h3', { className: 'fund-card-title', translate: 'no' }, fund.title),
      h(
        'div',
        { className: 'fund-card-meta' },
        [fund.location, t.entriesCount((fund.messages || []).length)].filter(Boolean).join(' · ')
      ),
      h(
        'div',
        { className: 'fund-card-stats', translate: 'no' },
        h('span', null, `${formatNum(stats.primary.totalIn)} ${stats.goalCur}`),
        h('span', null, stats.goalAmt > 0 ? `/ ${formatNum(stats.goalAmt)} ${stats.goalCur} (${stats.pct}%)` : t.noGoal)
      ),
      h(
        'div',
        { className: 'progress-track' },
        h('div', { className: 'progress-fill', style: `width:${stats.goalAmt > 0 ? stats.pct : stats.primary.totalIn > 0 ? 100 : 0}%` })
      )
    );
  }

  function renderHome() {
    const t = c();
    const owned = funds.filter((f) => isOwner(f));
    const watched = funds.filter((f) => !isOwner(f));

    if (owned.length === 0) {
      el.myFundsGrid.replaceChildren(
        h(
          'div',
          { className: 'empty-state', style: 'grid-column:1 / -1' },
          h('h3', null, t.emptyTitle),
          h('p', null, t.emptySub),
          h(
            'button',
            { type: 'button', className: 'btn btn-primary', onclick: () => openCreateFundModal() },
            t.createFund
          )
        )
      );
    } else {
      el.myFundsGrid.replaceChildren(...owned.map(createFundCard));
    }

    if (watched.length > 0) {
      el.watchedSection.hidden = false;
      el.watchedFundsGrid.replaceChildren(...watched.map(createFundCard));
    } else {
      el.watchedSection.hidden = true;
      el.watchedFundsGrid.replaceChildren();
    }
  }

  async function renderDashboard() {
    const fund = getActiveFund();
    if (!fund) {
      el.viewHome.hidden = false;
      el.viewFund.hidden = true;
      return;
    }
    const t = c();
    const owned = isOwner(fund);
    el.viewHome.hidden = true;
    el.viewFund.hidden = false;

    const ver = await verifyFundFull(fund);
    verificationCache.set(fund.id, ver);
    el.fundVerifyPill.className = `verify-pill ${ver.valid ? 'is-ok' : 'is-bad'}`;
    el.fundVerifyPill.textContent = ver.valid ? t.verifiedOk : `${t.verifiedBad}`;
    el.fundVerifyPill.title = ver.reason || '';

    el.dashCategory.textContent = t.cats[fund.category] || fund.category || t.cats.community;
    el.dashRoleBadge.className = `role-badge${owned ? '' : ' is-viewer'}`;
    el.dashRoleBadge.textContent = owned ? t.ownerBadge : t.viewerBadge;
    el.dashTitle.textContent = fund.title;
    if (fund.description) {
      el.dashDesc.textContent = fund.description;
      el.dashDesc.hidden = false;
    } else {
      el.dashDesc.hidden = true;
    }

    const chips = [];
    if (fund.location) chips.push(h('span', { className: 'meta-chip' }, `📍 ${fund.location}`));
    chips.push(
      h(
        'span',
        { className: 'meta-chip' },
        `${t.treasurer}: ${fund.treasurerName || 'Treasurer'} `,
        fund.treasurerFingerprint ? h('code', { translate: 'no' }, fund.treasurerFingerprint) : null
      )
    );
    if (fund.voucherName) {
      chips.push(h('span', { className: 'meta-chip' }, `✓ ${t.defaultVoucherPrefix}: ${fund.voucherName}`));
    }
    if (fund.genesisHash) {
      chips.push(
        h('span', { className: 'meta-chip' }, `${t.genHash}: `, h('code', { translate: 'no' }, `${fund.genesisHash.slice(0, 10)}…`))
      );
    }
    el.dashMetaChips.replaceChildren(...chips);

    const stats = computeFundGoalStats(fund);
    el.dashGoalLabel.textContent =
      stats.goalAmt > 0
        ? `${t.goalOf}: ${formatNum(stats.goalAmt)} ${stats.goalCur} · ${t.entriesCount((fund.messages || []).length)}`
        : `${t.noGoal} · ${t.entriesCount((fund.messages || []).length)}`;
    el.dashProgressPct.textContent = stats.goalAmt > 0 ? `${stats.pct}%` : '—';
    el.dashProgressFill.style.width = `${stats.goalAmt > 0 ? stats.pct : stats.primary.totalIn > 0 ? 100 : 0}%`;

    el.statRaisedVal.textContent = `+${formatNum(stats.primary.totalIn)} ${stats.goalCur}`;
    el.statSpentVal.textContent = `−${formatNum(stats.primary.totalOut)} ${stats.goalCur}`;
    el.statBalanceVal.textContent = `${formatNum(stats.primary.balance)} ${stats.goalCur}`;

    if (stats.summary.length > 1) {
      el.currencyPills.hidden = false;
      el.currencyPills.replaceChildren(
        ...stats.summary.map((s) =>
          h(
            'span',
            { className: 'currency-pill', translate: 'no' },
            `${s.currency}: +${formatNum(s.totalIn)} / −${formatNum(s.totalOut)} (= ${formatNum(s.balance)})`
          )
        )
      );
    } else {
      el.currencyPills.hidden = true;
    }

    // Action Bar
    const actions = [];
    if (owned) {
      actions.push(
        h('button', { type: 'button', className: 'btn btn-in small-btn', onclick: () => openEntryModal('in') }, t.addIn),
        h('button', { type: 'button', className: 'btn btn-out small-btn', onclick: () => openEntryModal('out') }, t.addOut),
        h('button', { type: 'button', className: 'btn btn-primary small-btn', onclick: () => openShareModal(fund) }, t.shareLink)
      );
      if (fund.browseListing) {
        actions.push(
          h(
            'button',
            {
              type: 'button',
              className: 'btn btn-ghost small-btn',
              onclick: async () => {
                try {
                  await unlistFundFromBrowse(fund);
                } catch (err) {
                  showToast((err && err.message) || t.refreshFail);
                }
              },
            },
            t.unlistBrowse
          ),
          h('a', { className: 'browse-status-link', href: './directory.html?tab=donations' }, t.viewBrowse)
        );
      } else {
        actions.push(
          h(
            'button',
            {
              type: 'button',
              className: 'btn btn-ghost small-btn',
              onclick: async (ev) => {
                const btn = ev.currentTarget;
                btn.disabled = true;
                try {
                  await publishFundToBrowse(fund);
                } catch (err) {
                  showToast((err && err.message) || t.syncPending, 4500);
                } finally {
                  btn.disabled = false;
                }
              },
            },
            t.listBrowse
          )
        );
      }
      actions.push(
        h('button', { type: 'button', className: 'btn btn-ghost small-btn', onclick: () => exportFundHtml(fund) }, t.exportHtml),
        h('button', { type: 'button', className: 'btn btn-ghost small-btn', onclick: () => openCreateFundModal(fund) }, t.edit),
        h(
          'button',
          {
            type: 'button',
            className: 'btn btn-ghost btn-danger-ghost small-btn',
            onclick: async () => {
              if (!window.confirm(t.deleteConfirm)) return;
              await deleteFundLocal(fund.id);
              activeFundId = null;
              showToast(t.deleted);
              renderHome();
              el.viewFund.hidden = true;
              el.viewHome.hidden = false;
            },
          },
          t.del
        )
      );
    } else {
      actions.push(
        h(
          'button',
          {
            type: 'button',
            className: 'btn btn-primary small-btn',
            onclick: () => refreshWatchedFund(fund),
          },
          t.refresh
        )
      );
      if (fund.treasurerFingerprint) {
        const contactHref = `./index.html?contact=${encodeURIComponent(fund.treasurerFingerprint)}&name=${encodeURIComponent(fund.treasurerName || fund.title)}`;
        actions.push(h('a', { className: 'btn btn-ghost small-btn', href: contactHref }, t.msgTreasurer));
      }
      actions.push(
        h('button', { type: 'button', className: 'btn btn-ghost small-btn', onclick: () => exportFundHtml(fund) }, t.exportHtml)
      );
    }
    el.dashActionBar.replaceChildren(...actions);

    // Filter Pills
    el.ledgerFilters.replaceChildren(
      ...[
        ['all', t.filterAll],
        ['in', t.filterIn],
        ['out', t.filterOut],
        ['receipts', t.filterReceipts],
      ].map(([key, label]) =>
        h(
          'button',
          {
            type: 'button',
            className: `filter-pill${activeFilter === key ? ' is-active' : ''}`,
            onclick: () => {
              activeFilter = key;
              renderDashboard();
            },
          },
          label
        )
      )
    );

    // Entries Timeline (newest first)
    const filtered = (fund.messages || [])
      .slice()
      .reverse()
      .filter((msg) => {
        if (!msg || !msg.ledger) return false;
        if (activeFilter === 'in') return msg.ledger.direction !== 'out';
        if (activeFilter === 'out') return msg.ledger.direction === 'out';
        if (activeFilter === 'receipts') {
          return Array.isArray(msg.attachments) && msg.attachments.some((a) => a && a.dataUrl);
        }
        return true;
      });

    if (filtered.length === 0) {
      el.ledgerList.replaceChildren(h('div', { className: 'empty-state' }, h('p', null, t.noEntries)));
      return;
    }

    el.ledgerList.replaceChildren(
      ...filtered.map((msg) => {
        const l = msg.ledger;
        const isOut = l.direction === 'out';
        const parsed = parseEntryText(msg.text);
        const refCode = String(l.ref || '').trim();
        const isHl = highlightRef && refCode && refCode.toUpperCase() === highlightRef.toUpperCase();
        const thumbs = (msg.attachments || [])
          .filter((a) => a && a.dataUrl && String(a.dataUrl).startsWith('data:image/'))
          .map((a) =>
            h('img', {
              className: 'receipt-thumb',
              src: a.dataUrl,
              alt: a.name || 'Receipt',
              loading: 'lazy',
              onclick: () => openLightbox(a.dataUrl),
            })
          );

        return h(
          'article',
          { className: `entry-card${isOut ? ' is-out' : ''}${isHl ? ' is-highlight' : ''}` },
          h(
            'div',
            { className: 'entry-top' },
            h(
              'div',
              null,
              h('div', { className: 'entry-party', translate: 'no' }, parsed.party || (isOut ? '—' : t.anonymous)),
              parsed.witness
                ? h('div', { style: 'font-size:0.78rem;color:var(--text-muted)' }, `${t.witness}: ${parsed.witness}`)
                : null
            ),
            h(
              'div',
              { className: `entry-amount${isOut ? ' is-out' : ' is-in'}`, translate: 'no' },
              `${isOut ? '−' : '+'}${formatNum(l.amount)} ${l.currency || 'USD'}`
            )
          ),
          parsed.note ? h('div', { className: 'entry-note', translate: 'no' }, parsed.note) : null,
          thumbs.length ? h('div', { style: 'display:flex;flex-wrap:wrap;gap:8px' }, ...thumbs) : null,
          h(
            'div',
            { className: 'entry-meta-row' },
            h('span', null, `#${msg.index}`),
            refCode ? h('span', { className: 'ref-chip', translate: 'no' }, refCode) : null,
            h('span', null, formatDate(msg.createdAt)),
            h('span', { className: 'hash-chip', translate: 'no' }, `${(msg.nodeHash || '').slice(0, 10)}…`),
            owned && !isOut && refCode
              ? h(
                  'button',
                  {
                    type: 'button',
                    className: 'btn btn-ghost small-btn',
                    style: 'margin-inline-start:auto;padding:3px 9px;font-size:0.74rem',
                    onclick: async () => {
                      const shareUrl =
                        fund.sync && fund.sync.channelId && fund.sync.syncKey
                          ? buildShareUrl(fund.sync.relayUrl, fund.sync.channelId, fund.sync.syncKey)
                          : '';
                      const receiptMsg =
                        `✓ Donation Recorded — ${fund.title}\n` +
                        `Amount: +${formatNum(l.amount)} ${l.currency || 'USD'}\n` +
                        `Verification Code: ${refCode}\n` +
                        (shareUrl ? `Check in ledger: ${shareUrl}` : '');
                      await copyText(receiptMsg);
                      showToast(t.receiptCopied(refCode));
                    },
                  },
                  t.copyReceipt
                )
              : null
          )
        );
      })
    );
  }

  function openFund(fundId) {
    activeFundId = fundId;
    activeFilter = 'all';
    highlightRef = '';
    el.refLookupInput.value = '';
    el.refLookupResult.hidden = true;
    renderDashboard();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function refreshWatchedFund(fund) {
    const t = c();
    if (!fund.sync || !fund.sync.channelId || !fund.sync.syncKey) return;
    try {
      const res = await pullFundFromRelay(
        fund.sync.relayUrl,
        fund.sync.channelId,
        fund.sync.syncKey,
        fund.sync.lastVersion || 0
      );
      if (res.unchanged) {
        showToast(t.upToDate);
      } else {
        await saveFund(res.fund);
        showToast(t.refreshed);
        renderDashboard();
      }
    } catch (err) {
      showToast((err && err.message) || t.refreshFail, 4000);
    }
  }

  // ---------- Modals ----------
  async function openCreateFundModal(fundToEdit = null) {
    const t = c();
    editingFundId = fundToEdit ? fundToEdit.id : null;
    const hasEntries = Boolean(fundToEdit && (fundToEdit.messages || []).length > 0);
    el.createFundTitle.textContent = fundToEdit ? t.modalEditTitle : t.modalCreateTitle;
    el.createFundSubmit.textContent = fundToEdit ? t.saveChanges : t.createFund.replace(/^\+\s*/, '');

    const ident = await ensureIdentity().catch(() => null);
    el.fTitle.value = fundToEdit ? fundToEdit.title : '';
    el.fTitle.disabled = hasEntries;
    el.fTitleLockHint.hidden = !hasEntries;
    el.fTitleLockHint.textContent = hasEntries ? t.titleLockHint : '';
    el.fCategory.value = fundToEdit ? fundToEdit.category || 'school' : 'school';
    el.fLocation.value = fundToEdit ? fundToEdit.location || '' : '';
    el.fGoal.value = fundToEdit && fundToEdit.goalAmount ? String(fundToEdit.goalAmount) : '';
    el.fCurrency.value = fundToEdit ? fundToEdit.goalCurrency || 'USD' : 'USD';
    el.fTreasurer.value = fundToEdit
      ? fundToEdit.treasurerName || ''
      : (ident && ident.displayName) || '';
    el.fVoucher.value = fundToEdit ? fundToEdit.voucherName || '' : '';
    el.fDesc.value = fundToEdit ? fundToEdit.description || '' : '';
    el.createFundModal.hidden = false;
    setTimeout(() => (hasEntries ? el.fLocation : el.fTitle).focus(), 40);
  }

  function closeCreateFundModal() {
    el.createFundModal.hidden = true;
    editingFundId = null;
  }

  async function handleSaveFund(ev) {
    ev.preventDefault();
    const t = c();
    const existing = editingFundId ? funds.find((f) => f.id === editingFundId) : null;
    const title = existing && (existing.messages || []).length > 0 ? existing.title : el.fTitle.value.trim();
    if (!title) {
      showToast(t.needTitle);
      return;
    }
    const treasurerName = el.fTreasurer.value.trim() || 'Treasurer';
    const ident = await ensureIdentity(treasurerName);

    let fund;
    if (existing) {
      const titleChanged = existing.title !== title;
      fund = {
        ...existing,
        title,
        category: el.fCategory.value,
        location: el.fLocation.value.trim(),
        goalAmount: Number(el.fGoal.value) || 0,
        goalCurrency: el.fCurrency.value,
        treasurerName,
        voucherName: el.fVoucher.value.trim(),
        description: el.fDesc.value.trim(),
        updatedAt: Date.now(),
      };
      if (titleChanged && (fund.messages || []).length === 0) {
        fund.genesisHash = await window.ThreadsChain.computeGenesisHash(fund);
      }
    } else {
      const id = `fund-${randomHex(6)}`;
      const createdAt = Date.now();
      fund = {
        id,
        title,
        category: el.fCategory.value,
        location: el.fLocation.value.trim(),
        goalAmount: Number(el.fGoal.value) || 0,
        goalCurrency: el.fCurrency.value,
        treasurerName,
        treasurerFingerprint: ident.fingerprint,
        voucherName: el.fVoucher.value.trim(),
        description: el.fDesc.value.trim(),
        createdAt,
        updatedAt: createdAt,
        verifiable: true,
        messages: [],
      };
      fund.genesisHash = await window.ThreadsChain.computeGenesisHash(fund);
    }

    await saveFund(fund);
    closeCreateFundModal();
    activeFundId = fund.id;
    renderHome();
    renderDashboard();
    if (fund.sync && isOwner(fund)) {
      pushFundToRelay(fund).catch(() => {});
    }
  }

  function openEntryModal(dir) {
    const fund = getActiveFund();
    if (!fund || !isOwner(fund)) return;
    const t = c();
    entryDirection = dir === 'out' ? 'out' : 'in';
    pendingPhoto = null;
    el.entryForm.reset();
    el.ePhotoPreviewWrap.hidden = true;
    el.ePhotoPreview.src = '';
    el.entryModalTitle.textContent = entryDirection === 'out' ? t.entryOutTitle : t.entryInTitle;
    $('lbl-e-party').textContent = entryDirection === 'out' ? t.lblVendor : t.lblDonor;
    el.eParty.placeholder = entryDirection === 'out' ? 'e.g. Local Solar Shop' : t.anonymous;
    el.eCurrency.value = fund.goalCurrency || 'USD';
    el.eRef.value = entryDirection === 'in' ? window.ThreadsChain.generateRefCode() : '';
    el.entryModal.hidden = false;
    setTimeout(() => el.eAmount.focus(), 40);
  }

  function closeEntryModal() {
    el.entryModal.hidden = true;
    pendingPhoto = null;
  }

  async function handleSaveEntry(ev) {
    ev.preventDefault();
    const fund = getActiveFund();
    if (!fund || !isOwner(fund)) return;
    const t = c();
    const amount = parseFloat(el.eAmount.value);
    if (!Number.isFinite(amount) || amount <= 0) {
      showToast(t.invalidAmt);
      return;
    }
    const party = el.eParty.value.trim() || (entryDirection === 'in' ? t.anonymous : '');
    const ref =
      el.eRef.value.trim() || (entryDirection === 'in' ? window.ThreadsChain.generateRefCode() : '');
    const witness = el.eWitness.value.trim();
    const note = el.eNote.value.trim();
    const currency = el.eCurrency.value || fund.goalCurrency || 'USD';

    el.entrySubmit.disabled = true;
    try {
      const ident = await ensureIdentity(fund.treasurerName || 'Treasurer');
      const text = buildEntryText({ direction: entryDirection, party, note, witness });
      const attachments = pendingPhoto ? [pendingPhoto] : [];
      const node = await window.ThreadsChain.createSignedNode({
        thread: fund,
        identity: ident,
        text,
        attachments,
        kind: 'ledger',
        ledger: { direction: entryDirection, amount, currency, ref },
        id: `entry-${randomHex(6)}`,
      });
      fund.messages.push(node);
      fund.updatedAt = node.createdAt;
      if (!fund.treasurerFingerprint) fund.treasurerFingerprint = ident.fingerprint;
      await saveFund(fund);
      closeEntryModal();
      showToast(entryDirection === 'in' ? t.donationSaved(ref) : t.expenseSaved, 4200);
      renderHome();
      renderDashboard();
      if (fund.sync && isOwner(fund)) {
        pushFundToRelay(fund).catch(() => {});
      }
    } finally {
      el.entrySubmit.disabled = false;
    }
  }

  async function openShareModal(fund) {
    const t = c();
    el.shareModal.hidden = false;
    el.shareUrlInput.value = '';
    el.shareStatusNote.textContent = '…';
    try {
      const res = await pushFundToRelay(fund);
      el.shareUrlInput.value = res.url;
      el.shareStatusNote.textContent = t.syncLive;
    } catch (err) {
      el.shareStatusNote.textContent = (err && err.message) || t.syncPending;
    }
  }

  function closeShareModal() {
    el.shareModal.hidden = true;
  }

  function openLightbox(src) {
    if (!src || !String(src).startsWith('data:image/')) return;
    el.lightboxImg.src = src;
    el.lightbox.hidden = false;
  }

  function closeLightbox() {
    el.lightbox.hidden = true;
    el.lightboxImg.src = '';
  }

  function runRefLookup() {
    const fund = getActiveFund();
    if (!fund) return;
    const t = c();
    const code = el.refLookupInput.value.trim().toUpperCase();
    if (!code) {
      highlightRef = '';
      el.refLookupResult.hidden = true;
      renderDashboard();
      return;
    }
    const found = (fund.messages || []).find(
      (m) => m && m.ledger && String(m.ledger.ref || '').trim().toUpperCase() === code
    );
    el.refLookupResult.hidden = false;
    if (found) {
      highlightRef = code;
      el.refLookupResult.className = 'lookup-result is-found';
      el.refLookupResult.textContent = t.lookupFound(
        formatNum(found.ledger.amount),
        found.ledger.currency || 'USD',
        formatDate(found.createdAt)
      );
    } else {
      highlightRef = '';
      el.refLookupResult.className = 'lookup-result is-missing';
      el.refLookupResult.textContent = t.lookupMissing(code);
    }
    renderDashboard();
  }

  // ---------- Hash Link Loader (#fund=...) ----------
  async function handleFundHash() {
    const hash = window.location.hash || '';
    const match = hash.match(/^#fund=([A-Za-z0-9\-_]+)$/);
    if (!match) return;
    const t = c();
    try {
      const payload = decodeB64UrlJson(match[1]);
      if (!payload || !payload.r || !payload.c || !payload.k) {
        showToast(t.sharedBad);
        return;
      }
      // If user already owns a fund on this exact channel, open their local editable copy
      const ownedMatch = funds.find(
        (f) => isOwner(f) && f.sync && f.sync.channelId === payload.c
      );
      if (ownedMatch) {
        openFund(ownedMatch.id);
        return;
      }
      const res = await pullFundFromRelay(payload.r, payload.c, payload.k, 0);
      if (res.fund) {
        await saveFund(res.fund);
        renderHome();
        openFund(res.fund.id);
      }
    } catch (err) {
      showToast((err && err.message) || t.sharedBad, 4500);
    }
  }

  // ---------- Event Binding ----------
  function bindEvents() {
    el.langToggle.addEventListener('click', () => {
      lang = lang === 'ar' ? 'en' : 'ar';
      try {
        localStorage.setItem(LANG_KEY, lang);
      } catch {
        // ignore
      }
      applyLang();
    });
    el.themeToggle.addEventListener('click', toggleTheme);
    el.createFundBtn.addEventListener('click', () => openCreateFundModal());
    el.fundBackBtn.addEventListener('click', () => {
      activeFundId = null;
      if (window.location.hash && window.location.hash.startsWith('#fund=')) {
        history.replaceState({}, '', window.location.pathname + window.location.search);
      }
      renderHome();
      el.viewFund.hidden = true;
      el.viewHome.hidden = false;
    });

    el.createFundClose.addEventListener('click', closeCreateFundModal);
    el.createFundCancel.addEventListener('click', closeCreateFundModal);
    el.createFundForm.addEventListener('submit', handleSaveFund);
    el.createFundModal.addEventListener('click', (e) => {
      if (e.target === el.createFundModal) closeCreateFundModal();
    });

    el.entryClose.addEventListener('click', closeEntryModal);
    el.entryCancel.addEventListener('click', closeEntryModal);
    el.entryForm.addEventListener('submit', handleSaveEntry);
    el.entryModal.addEventListener('click', (e) => {
      if (e.target === el.entryModal) closeEntryModal();
    });

    el.ePhoto.addEventListener('change', async () => {
      const file = el.ePhoto.files && el.ePhoto.files[0];
      if (!file) return;
      try {
        pendingPhoto = await compressReceiptImage(file);
        el.ePhotoPreview.src = pendingPhoto.dataUrl;
        el.ePhotoPreviewWrap.hidden = false;
      } catch {
        pendingPhoto = null;
        el.ePhotoPreviewWrap.hidden = true;
      }
    });
    el.ePhotoClear.addEventListener('click', () => {
      pendingPhoto = null;
      el.ePhoto.value = '';
      el.ePhotoPreview.src = '';
      el.ePhotoPreviewWrap.hidden = true;
    });

    el.shareClose.addEventListener('click', closeShareModal);
    el.shareDoneBtn.addEventListener('click', closeShareModal);
    el.shareModal.addEventListener('click', (e) => {
      if (e.target === el.shareModal) closeShareModal();
    });
    el.shareCopyBtn.addEventListener('click', async () => {
      if (!el.shareUrlInput.value) return;
      await copyText(el.shareUrlInput.value);
      showToast(c().copied);
    });
    el.shareWaBtn.addEventListener('click', async () => {
      const fund = getActiveFund();
      if (!fund || !el.shareUrlInput.value) return;
      const stats = computeFundGoalStats(fund);
      const t = c();
      const summary =
        `${fund.title}\n` +
        `${t.raised}: +${formatNum(stats.primary.totalIn)} ${stats.goalCur} | ` +
        `${t.spent}: −${formatNum(stats.primary.totalOut)} ${stats.goalCur} | ` +
        `${t.balance}: ${formatNum(stats.primary.balance)} ${stats.goalCur}\n` +
        `${el.shareUrlInput.value}`;
      await copyText(summary);
      showToast(t.copied);
    });

    el.refLookupBtn.addEventListener('click', runRefLookup);
    el.refLookupInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        runRefLookup();
      }
    });

    el.lightboxClose.addEventListener('click', closeLightbox);
    el.lightbox.addEventListener('click', (e) => {
      if (e.target === el.lightbox) closeLightbox();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!el.lightbox.hidden) closeLightbox();
      else if (!el.shareModal.hidden) closeShareModal();
      else if (!el.entryModal.hidden) closeEntryModal();
      else if (!el.createFundModal.hidden) closeCreateFundModal();
    });

    window.addEventListener('hashchange', handleFundHash);
  }

  async function init() {
    initTheme();
    initLang();
    bindEvents();
    funds = await loadAllFunds();
    applyLang();
    await handleFundHash();
  }

  init();
})();
