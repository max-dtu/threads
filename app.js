(() => {
  'use strict';

  const THEME_KEY = 'threads_theme_v1';
  const DEFAULT_RELAY_URL =
    (window.ThreadsConfig && window.ThreadsConfig.DEFAULT_RELAY_URL) ||
    'https://threads-zk-relay.xthreads.workers.dev';
  const DEV_FEEDBACK_FALLBACK_FP = 'f715-8b0d-5ca2';
  const DEV_FEEDBACK_NAME = 'Threads Support';
  const APP_BUILD_VERSION = 'v333';
  const BACKUP_LAST_AT_KEY = 'threads_last_backup_at_v1';
  const BACKUP_SNOOZE_UNTIL_KEY = 'threads_backup_snooze_until_v1';
  const BACKUP_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;
  const BACKUP_STALE_MS = 30 * 24 * 60 * 60 * 1000;
  let pendingEncryptedBackup = null;
  let transferCountdownTimer = null;
  let activeTransferUrl = '';
  const MAX_CAPTURED_JS_ERRORS = 3;
  const recentJsErrors = [];

  function sanitizeDiagUrl(raw) {
    if (!raw) return '';
    try {
      const u = new URL(String(raw), window.location.href);
      return u.pathname.split('/').pop() || u.pathname;
    } catch {
      return String(raw).split('?')[0].split('#')[0].slice(0, 80);
    }
  }

  function recordJsError(entry) {
    recentJsErrors.push({
      time: new Date().toISOString().slice(11, 19) + 'Z',
      ...entry,
    });
    if (recentJsErrors.length > MAX_CAPTURED_JS_ERRORS) {
      recentJsErrors.splice(0, recentJsErrors.length - MAX_CAPTURED_JS_ERRORS);
    }
  }

  window.addEventListener('error', (ev) => {
    const msg = String((ev && ev.message) || 'Unknown error').replace(/https?:\/\/\S+/g, sanitizeDiagUrl).slice(0, 200);
    recordJsError({
      type: 'error',
      message: msg,
      source: sanitizeDiagUrl(ev && ev.filename),
      loc: `${(ev && ev.lineno) || 0}:${(ev && ev.colno) || 0}`,
    });
  });

  window.addEventListener('unhandledrejection', (ev) => {
    const reason = ev && ev.reason;
    const rawMsg =
      (reason && typeof reason === 'object' && reason.message) ||
      String(reason || 'Unhandled rejection');
    const stackLine =
      reason && typeof reason.stack === 'string'
        ? (reason.stack.split('\n')[1] || '').trim().replace(/https?:\/\/\S+/g, sanitizeDiagUrl).slice(0, 120)
        : '';
    recordJsError({
      type: 'rejection',
      message: String(rawMsg).replace(/https?:\/\/\S+/g, sanitizeDiagUrl).slice(0, 200),
      source: stackLine,
      loc: '',
    });
  });

  const COLORS = [
    '#10b981', // emerald
    '#0ea5e9', // sky
    '#6366f1', // indigo
    '#8b5cf6', // violet
    '#ec4899', // pink
    '#f59e0b', // amber
    '#ef4444', // rose/red
    '#64748b', // slate
  ];

  const URL_REGEX = /(https?:\/\/[^\s<]+)/g;
  const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB per attachment
  const t = (key) => (window.ThreadsI18n ? window.ThreadsI18n.t(key) : key);

  const THREAD_TEMPLATES = [
    {
      id: 'blank',
      name: 'Blank Thread',
      subtitle: 'Private notes & chat',
      defaultTitle: '',
      color: '#10b981',
      verifiable: false,
      starterKind: 'message',
      starterDraft: '',
    },
    {
      id: 'donation',
      name: 'Start a Donation Fund',
      nameAr: 'إنشاء صندوق تبرعات',
      subtitle: 'Track donations, expenses & receipts',
      subtitleAr: 'متابعة التبرعات والمصاريف والإيصالات',
      defaultTitle: 'Community Relief Fund',
      color: '#10b981',
      verifiable: true,
      starterKind: 'decision',
      starterDraft:
        'Fund Charter & Rules:\nGoal:\nHow funds will be spent:\nAudit / Co-Sign schedule:',
      starterDraftAr:
        'ميثاق وقواعد الصندوق:\nالهدف:\nكيفية صرف الأموال:\nجدول التدقيق والتوقيع المشترك:',
    },
    {
      id: 'family_essentials',
      name: 'Request Anonymous Family Support',
      nameAr: 'طلب دعم أسري بسرّية',
      subtitle: 'Via voucher · no real names or photos',
      subtitleAr: 'عبر جهة ضامنة · بدون أسماء حقيقية أو صور',
      defaultTitle: 'Family Essentials (Anonymous)',
      color: '#ec4899',
      verifiable: true,
      starterKind: 'decision',
      starterDraft:
        'Family Code (NO real name, e.g. Family #F-101): \nCity / Area (no street address): \nHousehold & Monthly Essentials (e.g. Mother of 3 · Rent & Groceries · $120/mo): \nTrusted Female Voucher / Cooperative / NGO: \nLocal Vendor (Grocery / Pharmacy / Landlord — optional): \nPrivacy Rule: Zero real names, zero face photos; all donor contact is mediated by the voucher.',
      starterDraftAr:
        'رمز الأسرة (بدون اسم حقيقي، مثلاً أسرة #F-101): \nالمدينة / المنطقة (بدون عنوان تفصيلي): \nالاحتياجات الشهرية الأساسية (مثلاً أم لـ ٣ أطفال · إيجار ومواد غذائية · $120/شهرياً): \nالجهة الضامنة / الجمعية النسائية الموثوقة: \nالمورّد المحلي (بقالة / صيدلية / مالك المنزل — اختياري): \nقاعدة الخصوصية: بدون أسماء حقيقية أو صور وجوه، وجميع تواصل المتبرعين يتم عبر الجهة الضامنة فقط.',
    },
    {
      id: 'agreement',
      name: 'Write a Contract / Agreement',
      nameAr: 'كتابة عقد / اتفاق',
      subtitle: 'Shared terms & signatures',
      subtitleAr: 'الشروط المشتركة والتوقيعات',
      defaultTitle: 'Contract / Agreement',
      color: '#6366f1',
      verifiable: true,
      starterKind: 'decision',
      starterDraft:
        'Contract / Agreement Title: \nParties & Witnesses: \nAgreed Terms: \nAmount / Payment Schedule: \nEffective Date & Deadline: ',
      starterDraftAr:
        'عنوان العقد / الاتفاق: \nالأطراف والشهود: \nالشروط المتفق عليها: \nالمبلغ / جدول الدفعات: \nتاريخ البدء والموعد النهائي: ',
    },
    {
      id: 'governance',
      name: 'Log Group Decisions',
      nameAr: 'توثيق قرارات المجموعة',
      subtitle: 'Meeting rules & member votes',
      subtitleAr: 'قواعد الاجتماعات وتصويت الأعضاء',
      defaultTitle: 'Group Decisions Log',
      color: '#0ea5e9',
      verifiable: true,
      starterKind: 'decision',
      starterDraft:
        'Charter / Quorum Rules:\nVoting Members:\nFirst Motion / Decision:',
      starterDraftAr:
        'الميثاق / قواعد النصاب:\nالأعضاء المصوّتون:\nالمقترح / القرار الأول:',
    },
    {
      id: 'care',
      name: 'Track Family Care',
      nameAr: 'متابعة الرعاية الأسرية',
      subtitle: 'Medications, schedule & notes',
      subtitleAr: 'الأدوية والمواعيد والملاحظات',
      defaultTitle: 'Family Care Log',
      color: '#ec4899',
      verifiable: true,
      starterKind: 'message',
      starterDraft:
        'Baseline Care Summary:\nMedications & Schedule:\nAllergies & Emergency Contacts:',
      starterDraftAr:
        'ملخص الرعاية الأساسي:\nالأدوية ومواعيدها:\nالحساسية وأرقام الطوارئ:',
    },
    {
      id: 'aid',
      name: 'Request Aid',
      nameAr: 'طلب مساعدة',
      subtitle: 'Request school equipment or supplies',
      subtitleAr: 'طلب أجهزة أو مستلزمات مدرسية',
      defaultTitle: 'School Laptop Donation',
      color: '#0ea5e9',
      verifiable: true,
      starterKind: 'decision',
      starterDraft:
        'School / Organization Name: \nLocation (City / Region): \nEquipment Requested (Qty & Specs): \nContact Person & Role: \n\n--- Proof Fields (the more the better) ---\nLocal Voucher / Reference (e.g. village mosque/church, NGO): \nSchool Social: \nVillage / Town Active Facebook Group Link: ',
      starterDraftAr:
        'اسم المدرسة / المؤسسة: \nالمدينة / المنطقة: \nالمعدات المطلوبة والعدد: \nالشخص المسؤول وصفته: \n\n--- حقول الإثبات (كلما زادت كان أفضل) ---\nالجهة الضامنة المحلية (مثلاً مسجد/كنيسة القرية أو جمعية): \nرابط صفحة المدرسة على وسائل التواصل: \nرابط مجموعة القرية أو الحي النشطة على فيسبوك: ',
    },
    {
      id: 'skills',
      name: 'Offer a Service or Sell',
      nameAr: 'عرض خدمة أو بيع منتج',
      subtitle: 'Teaching, skills & handmade goods',
      subtitleAr: 'تدريس ومهارات ومنتجات يدوية',
      defaultTitle: 'Service / Goods Listing',
      color: '#8b5cf6',
      verifiable: true,
      starterKind: 'decision',
      starterDraft:
        'Seller / Teacher / Cooperative Name:\nLocation & Timezone:\nService or Product Offered (e.g. Arabic tutoring, translation, handmade goods):\nPrice & Availability / Delivery:\nLocal Voucher / Community Reference:',
      starterDraftAr:
        'اسم البائع / المعلّم / الجمعية:\nالموقع والمنطقة الزمنية:\nالخدمة أو المنتج المعروض (مثلاً دروس عربية، ترجمة، أعمال يدوية):\nالسعر والتوفّر / التوصيل:\n',
    },
    {
      id: 'intro',
      name: 'Vouched Introduction',
      nameAr: 'تعارف عائلي موثّق',
      subtitle: 'Private, family-respectful intro',
      subtitleAr: 'تعارف خاص يحترم خصوصية الأسرة',
      defaultTitle: 'Private Vouched Introduction',
      color: '#ec4899',
      verifiable: true,
      starterKind: 'message',
      starterDraft:
        '⚠️ Guideline: ONLY this first message is copied to the public list once verified — everyone can see it. All messages after this stay 100% private between you, your Wali, and the Coordinator.\n\n--- Family Introduction (Message #1 = Public Card) ---\nPosted By (Person / Wali / Coordinator): \nListing Type (Man / Woman Anonymous): \nName / First Name (or anonymous code for women, e.g. #W-101): \nCity & Age Range: \nEducation & Profession: \nCore Values & Family Expectations: \nOpenness to Relocating (e.g. Europe / Local): \nWali / Father / Mother / Elder (REQUIRED for mutual sign-off): \nTrusted Village Coordinator / Imam / Elder (REQUIRED before listing): ',
      starterDraftAr:
        '⚠️ تنبيه: هذه الرسالة الأولى فقط هي التي تُنشر في القائمة العامة بعد توثيقها (ويمكن للجميع رؤيتها). أما جميع الرسائل التالية فتبقى سرّية 100% بينك وبين الولي والمنسّق.\n\n--- بطاقة تعارف عائلية (الرسالة #1 = البطاقة العامة) ---\nمُرسل البطاقة (الشخص نفسه / الولي / المنسّق): \nنوع الملف (رجل / امرأة بسرّية): \nالاسم الأول (أو رمز سري للنساء مثل #W-101): \nالمدينة والفئة العمرية: \nالتعليم والعمل: \nالقيم والتوقعات العائلية: \nالاستعداد للانتقال / السفر: \nالولي / الأب / الأم / كبير العائلة (إلزامي للتوقيع المتبادل): \nالمنسّق المجتمعي / الإمام / كبير العائلة الموثّق (إلزامي قبل النشر): ',
    },
    {
      id: 'club',
      name: 'Find a Club or Member',
      nameAr: 'نادٍ محلي أو البحث عن أعضاء',
      subtitle: 'Start a local club or find members',
      subtitleAr: 'إنشاء نادٍ محلي أو البحث عن أعضاء',
      defaultTitle: 'Local Club',
      color: '#14b8a6',
      verifiable: true,
      starterKind: 'decision',
      starterDraft:
        'Club / Group Name: \nLocation (City / Neighborhood): \nTopic / Activity (e.g. Reading, Coding, Football, Study Circle): \nSchedule & Seats (e.g. Saturdays 5pm · 4–6 members): \nWho Can Join / Notes: ',
      starterDraftAr:
        'اسم النادي / المجموعة: \nالمدينة / الحي: \nالمجال / النشاط (مثلاً قراءة، برمجة، رياضة، حلقة دراسية): \nالموعد وعدد الأعضاء (مثلاً السبت 5 مساءً · 4–6 أعضاء): \nشروط الانضمام / ملاحظات: ',
    },
    {
      id: 'other',
      name: 'Other',
      nameAr: 'إعلان آخر',
      subtitle: 'General community announcement',
      subtitleAr: 'إعلان مجتمعي عام',
      defaultTitle: 'Community Announcement',
      color: '#64748b',
      verifiable: true,
      starterKind: 'message',
      starterDraft:
        'Title / Topic: \nLocation (City / Online): \nDetails: \nHow to Reach / Next Steps: ',
      starterDraftAr:
        'العنوان / الموضوع: \nالموقع (المدينة / أونلاين): \nالتفاصيل: \nكيفية التواصل / الخطوات التالية: ',
    },
    {
      id: 'evidence',
      name: 'Record Evidence / Witness',
      nameAr: 'توثيق دليل / شهادة',
      subtitle: 'Timestamped proof & attachments',
      subtitleAr: 'إثبات مؤرّخ ومرفقات',
      defaultTitle: 'Witness Record',
      color: '#f59e0b',
      verifiable: true,
      starterKind: 'message',
      starterDraft:
        'Date & Location: \nObservation / Summary: \nLink to Google Drive Folder (optional — or attach key files directly): ',
      starterDraftAr:
        'التاريخ والموقع: \nالملاحظة / الملخّص: \nرابط مجلد Google Drive (اختياري — أو أرفق الملفات الأساسية مباشرة): ',
    },
  ];

  // ---------- State ----------
  let state = window.ThreadsStorage.defaultState();
  let signingIdentity = null;
  let publishConfig = null;
  let syncConfig = null;
  let syncPollTimer = null;
  let syncInFlight = false;
  let publishMode = 'public'; // 'public' | 'private'
  let composerKind = 'message'; // 'message' | 'ledger' | 'decision'
  let ledgerDirection = 'in'; // 'in' | 'out'
  let searchQuery = '';
  let contactsMode = false;
  let activeThreadTab = 'messages'; // 'messages' | 'ledger' | 'gallery' | 'documents' | 'audio' | 'links'
  let fundTabFilter = 'all'; // 'all' | 'in' | 'out' | 'receipts'
  let fundTabHighlightRef = '';
  let fundGoalEditing = false;
  let fundClaimFormOpen = false;
  let editingMessageId = null;
  let activeDocsNodeId = null;
  let docsInlinePreview = false;
  let splitNodeId = null;
  let splitPreview = false;
  let splitNewDraft = false;
  let filterStarredOnly = false;
  let activeTagFilter = '';
  let docsAutoSaveTimer = null;
  let draftThreadId = null;
  let draftSaveTimer = null;
  let composerPreviewOn = false;
  let previewRenderTimer = null;
  let modalMode = 'create'; // 'create' | 'rename'
  let modalSelectedColor = COLORS[0];
  let modalSelectedTemplate = 'blank';
  let pendingAfterIdentity = null;
  let toastTimer = null;

  // Pending attachments in composer: Array<{ id, file, name, mime, size, kind, previewUrl? }>
  let pendingAttachments = [];
  // Tracked object URLs for rendered media blobs so we can revoke them cleanly
  const renderedObjectUrls = new Set();

  // Voice recording state
  let mediaRecorder = null;
  let mediaStream = null;
  let audioChunks = [];
  let recordTimerInterval = null;
  let recordStartedAt = 0;
  let recordAction = 'cancel'; // 'send' | 'cancel'

  // Drag counter for drop overlay
  let dragDepth = 0;

  // Photo redaction canvas state
  let redactTargetId = null;
  let redactOriginalImg = null;
  let redactUndoStack = [];
  let isRedacting = false;

  // ---------- DOM Elements ----------
  const el = {
    app: document.getElementById('app'),
    privacyBadgeText: document.getElementById('privacy-badge-text'),
    pushNotifyBtn: document.getElementById('push-notify-btn'),
    pushStatusBadge: document.getElementById('push-status-badge'),
    audioCallBtn: document.getElementById('audio-call-btn'),
    menuPublicIdLabel: document.getElementById('menu-public-id-label'),
    langMenuLabel: document.getElementById('lang-menu-label'),
    themeMenuLabel: document.getElementById('theme-menu-label'),
    quickLockBtn: document.getElementById('quick-lock-btn'),
    quickOfferBtn: document.getElementById('quick-offer-btn'),
    quickDonationBtn: document.getElementById('quick-donation-btn'),
    dataMenuBtn: document.getElementById('data-menu-btn'),
    dataMenu: document.getElementById('data-menu'),
    newThreadBtn: document.getElementById('new-thread-btn'),
    announceBtn: document.getElementById('announce-btn'),
    announceMenu: document.getElementById('announce-menu'),
    myRepoBtn: document.getElementById('my-repo-btn'),
    contactsTabBtn: document.getElementById('contacts-tab-btn'),
    addContactDialog: document.getElementById('add-contact-dialog'),
    collabDialog: document.getElementById('collab-dialog'),
    collabForm: document.getElementById('collab-form'),
    collabModeSelect: document.getElementById('collab-mode-select'),
    collabIdsInput: document.getElementById('collab-ids-input'),
    collabCopyLinkBtn: document.getElementById('collab-copy-link-btn'),
    collabCancelBtn: document.getElementById('collab-cancel-btn'),
    menuAddCollabBtn: document.getElementById('menu-add-collab-btn'),
    addContactForm: document.getElementById('add-contact-form'),
    contactNameInput: document.getElementById('contact-name-input'),
    contactIdInput: document.getElementById('contact-id-input'),
    contactAddMoreBtn: document.getElementById('contact-add-more-btn'),
    contactMoreMembersBox: document.getElementById('contact-more-members-box'),
    contactPickerWrap: document.getElementById('contact-picker-wrap'),
    contactPickerList: document.getElementById('contact-picker-list'),
    contactExtraIdsInput: document.getElementById('contact-extra-ids-input'),
    contactCopyLinkBtn: document.getElementById('contact-copy-link-btn'),
    contactSubmitBtn: document.getElementById('contact-submit-btn'),
    contactCancelBtn: document.getElementById('contact-cancel-btn'),
    feedbackDialog: document.getElementById('feedback-dialog'),
    feedbackForm: document.getElementById('feedback-form'),
    feedbackKindSelect: document.getElementById('feedback-kind-select'),
    feedbackTextInput: document.getElementById('feedback-text-input'),
    feedbackIncludeDiag: document.getElementById('feedback-include-diag'),
    feedbackDiagPreview: document.getElementById('feedback-diag-preview'),
    feedbackCopyBtn: document.getElementById('feedback-copy-btn'),
    feedbackCancelBtn: document.getElementById('feedback-cancel-btn'),
    feedbackSubmitBtn: document.getElementById('feedback-submit-btn'),
    vouchersPickerDialog: document.getElementById('vouchers-picker-dialog'),
    vouchersPickerList: document.getElementById('vouchers-picker-list'),
    vouchersCopyInviteBtn: document.getElementById('vouchers-copy-invite-btn'),
    vouchersPickerCloseBtn: document.getElementById('vouchers-picker-close-btn'),
    blockedContactsBtn: document.getElementById('blocked-contacts-btn'),
    blockedCountBadge: document.getElementById('blocked-count-badge'),
    blockContactBtn: document.getElementById('block-contact-btn'),
    blockContactLabel: document.getElementById('block-contact-label'),
    blockedBanner: document.getElementById('blocked-banner'),
    blockedBannerText: document.getElementById('blocked-banner-text'),
    blockedUnblockBtn: document.getElementById('blocked-unblock-btn'),
    blockedContactsDialog: document.getElementById('blocked-contacts-dialog'),
    blockedContactsList: document.getElementById('blocked-contacts-list'),
    blockedContactsCloseBtn: document.getElementById('blocked-contacts-close-btn'),
    backupReminderTip: document.getElementById('backup-reminder-tip'),
    backupReminderText: document.getElementById('backup-reminder-text'),
    backupReminderSaveBtn: document.getElementById('backup-reminder-save-btn'),
    backupReminderCloseBtn: document.getElementById('backup-reminder-close-btn'),
    backupStatusBadge: document.getElementById('backup-status-badge'),
    backupExportDialog: document.getElementById('backup-export-dialog'),
    backupExportForm: document.getElementById('backup-export-form'),
    backupExportPass: document.getElementById('backup-export-pass'),
    backupExportConfirm: document.getElementById('backup-export-confirm'),
    backupExportError: document.getElementById('backup-export-error'),
    backupExportCardBtn: document.getElementById('backup-export-card-btn'),
    backupExportCancelBtn: document.getElementById('backup-export-cancel-btn'),
    backupExportSubmitBtn: document.getElementById('backup-export-submit-btn'),
    backupUnlockDialog: document.getElementById('backup-unlock-dialog'),
    backupUnlockForm: document.getElementById('backup-unlock-form'),
    backupUnlockPass: document.getElementById('backup-unlock-pass'),
    backupUnlockError: document.getElementById('backup-unlock-error'),
    backupUnlockCancelBtn: document.getElementById('backup-unlock-cancel-btn'),
    backupUnlockSubmitBtn: document.getElementById('backup-unlock-submit-btn'),
    deviceTransferDialog: document.getElementById('device-transfer-dialog'),
    transferTabSend: document.getElementById('transfer-tab-send'),
    transferTabReceive: document.getElementById('transfer-tab-receive'),
    transferPanelSend: document.getElementById('transfer-panel-send'),
    transferPanelReceive: document.getElementById('transfer-panel-receive'),
    transferIncludeMedia: document.getElementById('transfer-include-media'),
    transferGenerateBtn: document.getElementById('transfer-generate-btn'),
    transferSendError: document.getElementById('transfer-send-error'),
    transferResultBox: document.getElementById('transfer-result-box'),
    transferQrBox: document.getElementById('transfer-qr-box'),
    transferCountdownText: document.getElementById('transfer-countdown-text'),
    transferCodeOutput: document.getElementById('transfer-code-output'),
    transferCopyLinkBtn: document.getElementById('transfer-copy-link-btn'),
    transferCopyCodeBtn: document.getElementById('transfer-copy-code-btn'),
    transferReceiveInput: document.getElementById('transfer-receive-input'),
    transferReceiveError: document.getElementById('transfer-receive-error'),
    transferReceiveBtn: document.getElementById('transfer-receive-btn'),
    deviceTransferCloseBtn: document.getElementById('device-transfer-close-btn'),
    voucherApplyDialog: document.getElementById('voucher-apply-dialog'),
    voucherApplyForm: document.getElementById('voucher-apply-form'),
    vaName: document.getElementById('va-name'),
    vaRole: document.getElementById('va-role'),
    vaRegion: document.getElementById('va-region'),
    vaEmail: document.getElementById('va-email'),
    vaSocial: document.getElementById('va-social'),
    vaOrgReg: document.getElementById('va-orgreg'),
    vaNote: document.getElementById('va-note'),
    vaCopyBtn: document.getElementById('va-copy-btn'),
    vaCancelBtn: document.getElementById('va-cancel-btn'),
    vaSubmitBtn: document.getElementById('va-submit-btn'),
    emptyNewThreadBtn: document.getElementById('empty-new-thread-btn'),
    threadSearch: document.getElementById('thread-search'),
    threadList: document.getElementById('thread-list'),

    chatPane: document.getElementById('chat-pane'),
    dropOverlay: document.getElementById('drop-overlay'),
    emptyState: document.getElementById('empty-state'),
    threadView: document.getElementById('thread-view'),
    backBtn: document.getElementById('back-btn'),
    chatAvatar: document.getElementById('chat-avatar'),
    chatTitle: document.getElementById('chat-title'),
    chatScopeBadge: document.getElementById('chat-scope-badge'),
    chatSubtitle: document.getElementById('chat-subtitle'),
    putOnChainBtn: document.getElementById('put-on-chain-btn'),
    putOnChainLabel: document.getElementById('put-on-chain-label'),
    publishThreadBtn: document.getElementById('publish-thread-btn'),
    publishBtnLabel: document.getElementById('publish-btn-label'),
    pinThreadBtn: document.getElementById('pin-thread-btn'),
    threadMenuBtn: document.getElementById('thread-menu-btn'),
    threadMenu: document.getElementById('thread-menu'),

    messagesContainer: document.getElementById('messages-container'),
    messagesList: document.getElementById('messages-list'),
    chatWorkspace: document.getElementById('chat-workspace'),
    splitEditorPane: document.getElementById('split-editor-pane'),
    chatColBar: document.getElementById('chat-col-bar'),
    activeTagFilterBtn: document.getElementById('active-tag-filter-btn'),
    filterStarredBtn: document.getElementById('filter-starred-btn'),
    newNodeBtn: document.getElementById('new-node-btn'),
    collapseBubblesBtn: document.getElementById('collapse-bubbles-btn'),
    mediaTabPanel: document.getElementById('media-tab-panel'),
    mediaTabContent: document.getElementById('media-tab-content'),
    composerWrap: document.getElementById('composer-wrap'),
    threadTabs: Array.from(document.querySelectorAll('.thread-tab')),
    docsModeBtn: document.getElementById('docs-mode-btn'),
    tabCountGallery: document.getElementById('tab-count-gallery'),
    tabLedger: document.getElementById('tab-ledger'),
    tabCountLedger: document.getElementById('tab-count-ledger'),
    tabCountDocuments: document.getElementById('tab-count-documents'),
    tabCountAudio: document.getElementById('tab-count-audio'),
    tabCountLinks: document.getElementById('tab-count-links'),
    chainBar: document.getElementById('chain-bar'),
    threadChainMenuGroup: document.getElementById('thread-chain-menu-group'),
    chainStatusPill: document.getElementById('chain-status-pill'),
    techDetailsToggle: document.getElementById('tech-details-toggle'),
    techDetailsBox: document.getElementById('tech-details-box'),
    nextStepHint: document.getElementById('next-step-hint'),
    chainMetaText: document.getElementById('chain-meta-text'),
    cosignBtn: document.getElementById('cosign-btn'),
    inviteVoucherBtn: document.getElementById('invite-voucher-btn'),
    vouchBanner: document.getElementById('vouch-banner'),
    vouchBannerText: document.getElementById('vouch-banner-text'),
    vouchBannerBtn: document.getElementById('vouch-banner-btn'),
    readonlyBanner: document.getElementById('readonly-banner'),
    readonlyBannerText: document.getElementById('readonly-banner-text'),
    donorInboxBox: document.getElementById('donor-inbox-box'),
    donorInboxSummary: document.getElementById('donor-inbox-summary'),
    donorInboxList: document.getElementById('donor-inbox-list'),
    challengeBtn: document.getElementById('challenge-btn'),
    anchorBtcBtn: document.getElementById('anchor-btc-btn'),
    passThreadBtn: document.getElementById('pass-thread-btn'),
    certificateBtn: document.getElementById('certificate-btn'),
    chainDetailsRow: document.getElementById('chain-details-row'),
    ledgerSummaryBar: document.getElementById('ledger-summary-bar'),
    participantsStrip: document.getElementById('participants-strip'),

    entryTypeBar: document.getElementById('entry-type-bar'),
    entryPills: Array.from(document.querySelectorAll('.entry-pill')),
    ledgerFields: document.getElementById('ledger-fields'),
    ledgerDirIn: document.getElementById('ledger-dir-in'),
    ledgerDirOut: document.getElementById('ledger-dir-out'),
    ledgerAmount: document.getElementById('ledger-amount'),
    ledgerCurrency: document.getElementById('ledger-currency'),
    ledgerRef: document.getElementById('ledger-ref'),
    ledgerRefGen: document.getElementById('ledger-ref-gen'),
    pollFields: document.getElementById('poll-fields'),
    pollOptionsInput: document.getElementById('poll-options-input'),
    pollQuorumInput: document.getElementById('poll-quorum-input'),

    cancelEditBtn: document.getElementById('cancel-edit-btn'),
    pendingAttachments: document.getElementById('pending-attachments'),

    recordingBar: document.getElementById('recording-bar'),
    cancelRecordBtn: document.getElementById('cancel-record-btn'),
    recordingTimer: document.getElementById('recording-timer'),
    sendRecordBtn: document.getElementById('send-record-btn'),

    composerForm: document.getElementById('composer-form'),
    attachBtn: document.getElementById('attach-btn'),
    cameraBtn: document.getElementById('camera-btn'),
    videoBtn: document.getElementById('video-btn'),
    videoRecDialog: document.getElementById('video-rec-dialog'),
    videoRecPreview: document.getElementById('video-rec-preview'),
    videoRecTimer: document.getElementById('video-rec-timer'),
    videoRecCancelBtn: document.getElementById('video-rec-cancel-btn'),
    videoRecSendBtn: document.getElementById('video-rec-send-btn'),
    messageInput: document.getElementById('message-input'),
    recordBtn: document.getElementById('record-btn'),
    composerExpandBtn: document.getElementById('composer-expand-btn'),
    composerLongHints: document.getElementById('composer-long-hints'),
    composerPreview: document.getElementById('composer-preview'),
    composerPreviewBtn: document.getElementById('composer-preview-btn'),
    sidebarToggleBtn: document.getElementById('sidebar-toggle-btn'),
    composerSummaryHint: document.getElementById('composer-summary-hint'),
    composerSlideHint: document.getElementById('composer-slide-hint'),
    composerQuizHint: document.getElementById('composer-quiz-hint'),
    sendBtn: document.getElementById('send-btn'),

    modalBackdrop: document.getElementById('thread-modal'),
    modalTitle: document.getElementById('modal-title'),
    modalCloseBtn: document.getElementById('modal-close-btn'),
    modalCancelBtn: document.getElementById('modal-cancel-btn'),
    modalSubmitBtn: document.getElementById('modal-submit-btn'),
    modalForm: document.getElementById('thread-modal-form'),
    templatePickerGroup: document.getElementById('template-picker-group'),
    templateGrid: document.getElementById('template-grid'),
    threadNameInput: document.getElementById('thread-name-input'),
    colorSwatches: document.getElementById('color-swatches'),
    verifiableToggleWrap: document.getElementById('verifiable-toggle-wrap'),
    verifiableCheckbox: document.getElementById('verifiable-checkbox'),

    identityModal: document.getElementById('identity-modal'),
    identityCloseBtn: document.getElementById('identity-close-btn'),
    identityCancelBtn: document.getElementById('identity-cancel-btn'),
    identityForm: document.getElementById('identity-form'),
    identitySavedView: document.getElementById('identity-saved-view'),
    identitySavedSummary: document.getElementById('identity-saved-summary'),
    identitySavedHint: document.getElementById('identity-saved-hint'),
    identityEditBtn: document.getElementById('identity-edit-btn'),
    identityDoneBtn: document.getElementById('identity-done-btn'),
    identityNameInput: document.getElementById('identity-name-input'),
    identityRoleInput: document.getElementById('identity-role-input'),
    identityFingerprint: document.getElementById('identity-fingerprint'),
    copyFingerprintBtn: document.getElementById('copy-fingerprint-btn'),

    securityModal: document.getElementById('security-modal'),
    securityCloseBtn: document.getElementById('security-close-btn'),
    securityCancelBtn: document.getElementById('security-cancel-btn'),
    securityEnableForm: document.getElementById('security-enable-form'),
    securityEnableBtn: document.getElementById('security-enable-btn'),
    passphraseInput: document.getElementById('passphrase-input'),
    passphraseConfirmInput: document.getElementById('passphrase-confirm-input'),
    securityError: document.getElementById('security-error'),
    securityActivePanel: document.getElementById('security-active-panel'),
    securityLockNowBtn: document.getElementById('security-lock-now-btn'),
    securityDisableBtn: document.getElementById('security-disable-btn'),

    lockScreen: document.getElementById('lock-screen'),
    unlockForm: document.getElementById('unlock-form'),
    unlockInput: document.getElementById('unlock-input'),
    unlockError: document.getElementById('unlock-error'),
    unlockSubmitBtn: document.getElementById('unlock-submit-btn'),
    lockResetBtn: document.getElementById('lock-reset-btn'),

    lightbox: document.getElementById('lightbox'),
    lightboxImg: document.getElementById('lightbox-img'),
    lightboxCaption: document.getElementById('lightbox-caption'),
    lightboxDownload: document.getElementById('lightbox-download'),
    lightboxClose: document.getElementById('lightbox-close'),

    publishModal: document.getElementById('publish-modal'),
    publishCloseBtn: document.getElementById('publish-close-btn'),
    publishEasyPanel: document.getElementById('publish-easy-panel'),
    publishEasyDesc: document.getElementById('publish-easy-desc'),
    publishBrowseCard: document.getElementById('publish-browse-card'),
    publishBrowseTitle: document.getElementById('publish-browse-title'),
    publishBrowseHint: document.getElementById('publish-browse-hint'),
    publishBrowseForm: document.getElementById('publish-browse-form'),
    publishBrowseCategory: document.getElementById('publish-browse-category'),
    publishBrowseLocation: document.getElementById('publish-browse-location'),
    publishBrowseBtn: document.getElementById('publish-browse-btn'),
    publishBrowseListed: document.getElementById('publish-browse-listed'),
    publishBrowseStatus: document.getElementById('publish-browse-status'),
    publishBrowseOpenLink: document.getElementById('publish-browse-open-link'),
    publishBrowseUnlistBtn: document.getElementById('publish-browse-unlist-btn'),
    publishGithubTitle: document.getElementById('publish-github-title'),
    publishGithubHint: document.getElementById('publish-github-hint'),
    easyActionLinkCard: document.getElementById('easy-action-link-card'),
    easyHtmlCardTitle: document.getElementById('easy-html-card-title'),
    easyLinkHint: document.getElementById('easy-link-hint'),
    easyLinkPwCheckbox: document.getElementById('easy-link-pw-checkbox'),
    easyLinkPwRow: document.getElementById('easy-link-pw-row'),
    easyLinkPwInput: document.getElementById('easy-link-pw-input'),
    easyLinkPwGen: document.getElementById('easy-link-pw-gen'),
    easySharePreview: document.getElementById('easy-share-preview'),
    shareWhatsappBtn: document.getElementById('share-whatsapp-btn'),
    shareEmailBtn: document.getElementById('share-email-btn'),
    shareFacebookBtn: document.getElementById('share-facebook-btn'),
    shareCopyMsgBtn: document.getElementById('share-copy-msg-btn'),
    easySendVoucherBtn: document.getElementById('easy-send-voucher-btn'),
    easyPrivateCheckbox: document.getElementById('easy-private-checkbox'),
    easyPassRow: document.getElementById('easy-pass-row'),
    easyPassInput: document.getElementById('easy-pass-input'),
    easyPassGen: document.getElementById('easy-pass-gen'),
    easyShareHtmlBtn: document.getElementById('easy-share-html-btn'),
    publishEasyError: document.getElementById('publish-easy-error'),
    openGhSetupBtn: document.getElementById('open-gh-setup-btn'),
    publishSetupForm: document.getElementById('publish-setup-form'),
    ghSiteTitle: document.getElementById('gh-site-title'),
    ghRepoName: document.getElementById('gh-repo-name'),
    ghContactInput: document.getElementById('gh-contact-input'),
    ghSupportInput: document.getElementById('gh-support-input'),
    ghTokenInput: document.getElementById('gh-token-input'),
    publishSetupError: document.getElementById('publish-setup-error'),
    publishSetupCancel: document.getElementById('publish-setup-cancel'),
    publishSetupSubmit: document.getElementById('publish-setup-submit'),
    publishMainPanel: document.getElementById('publish-main-panel'),
    publishSiteUrl: document.getElementById('publish-site-url'),
    publishContactInput: document.getElementById('publish-contact-input'),
    publishSupportInput: document.getElementById('publish-support-input'),
    publishReconfigBtn: document.getElementById('publish-reconfig-btn'),
    publishThreadSection: document.getElementById('publish-thread-section'),
    modePublicBtn: document.getElementById('mode-public-btn'),
    modeSubscribersBtn: document.getElementById('mode-subscribers-btn'),
    modePrivateBtn: document.getElementById('mode-private-btn'),
    privatePassGroup: document.getElementById('private-pass-group'),
    sharePassphraseLabel: document.getElementById('share-passphrase-label'),
    sharePassphraseInput: document.getElementById('share-passphrase-input'),
    genPassphraseBtn: document.getElementById('gen-passphrase-btn'),
    publishedResultBox: document.getElementById('published-result-box'),
    publishedStatusTag: document.getElementById('published-status-tag'),
    publishedTimeLabel: document.getElementById('published-time-label'),
    publishedUrlInput: document.getElementById('published-url-input'),
    copyPublishedUrlBtn: document.getElementById('copy-published-url-btn'),
    openPublishedUrlBtn: document.getElementById('open-published-url-btn'),
    publishActionError: document.getElementById('publish-action-error'),
    downloadHtmlBtn: document.getElementById('download-html-btn'),
    unpublishBtn: document.getElementById('unpublish-btn'),
    publishNowBtn: document.getElementById('publish-now-btn'),

    redactModal: document.getElementById('redact-modal'),
    redactCloseBtn: document.getElementById('redact-close-btn'),
    redactCanvas: document.getElementById('redact-canvas'),
    redactBrushSize: document.getElementById('redact-brush-size'),
    redactUndoBtn: document.getElementById('redact-undo-btn'),
    redactResetBtn: document.getElementById('redact-reset-btn'),
    redactSaveBtn: document.getElementById('redact-save-btn'),

    syncModal: document.getElementById('sync-modal'),
    syncCloseBtn: document.getElementById('sync-close-btn'),
    syncCancelBtn: document.getElementById('sync-cancel-btn'),
    syncClearBtn: document.getElementById('sync-clear-btn'),
    syncForm: document.getElementById('sync-form'),
    syncRelayUrl: document.getElementById('sync-relay-url'),
    syncStatusMsg: document.getElementById('sync-status-msg'),
    syncSaveBtn: document.getElementById('sync-save-btn'),

    attachFileInput: document.getElementById('attach-file-input'),
    cameraFileInput: document.getElementById('camera-file-input'),
    videoFileInput: document.getElementById('video-file-input'),
    importFileInput: document.getElementById('import-file-input'),
    importVthreadInput: document.getElementById('import-vthread-input'),
    toast: document.getElementById('toast'),
  };

  // ---------- Helpers ----------
  function createId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  }

  async function persistState() {
    try {
      await window.ThreadsStorage.saveState(state);
    } catch {
      showToast('Could not save locally (storage restricted or locked).');
    }
  }

  function revokeRenderedUrls() {
    for (const url of renderedObjectUrls) {
      URL.revokeObjectURL(url);
    }
    renderedObjectUrls.clear();
  }

  function clearPendingAttachments() {
    for (const item of pendingAttachments) {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    }
    pendingAttachments = [];
    renderPendingAttachments();
    updateSendButton();
  }

  function formatBytes(bytes) {
    if (!bytes || bytes < 1024) return `${bytes || 0} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function formatDuration(sec) {
    const total = Math.max(0, Math.round(sec || 0));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function classifyFile(file) {
    if (file.type && file.type.startsWith('image/')) return 'image';
    if (file.type && file.type.startsWith('audio/')) return 'audio';
    return 'file';
  }

  // ---------- Theme ----------
  function updateThemeLabel() {
    if (!el.themeMenuLabel) return;
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    el.themeMenuLabel.textContent = isDark ? 'Light Mode' : 'Dark Mode';
  }

  const { h } = window.ThreadsUI;

  function initTheme() {
    window.ThreadsUI.initTheme(() => updateThemeLabel());
  }

  function toggleTheme() {
    window.ThreadsUI.toggleTheme(() => updateThemeLabel());
  }

  // ---------- Formatting Helpers ----------
  function getInitials(title) {
    const cleaned = (title || '').trim();
    if (!cleaned) return '#';
    const words = cleaned.split(/\s+/);
    if (words.length >= 2) {
      return (words[0][0] + words[1][0]).toUpperCase();
    }
    return cleaned.slice(0, 2).toUpperCase();
  }

  function isSameDay(a, b) {
    return (
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate()
    );
  }

  function formatTime(ts) {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function formatDateLabel(ts) {
    const date = new Date(ts);
    const now = new Date();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);

    if (isSameDay(date, now)) return 'Today';
    if (isSameDay(date, yesterday)) return 'Yesterday';

    const opts = { weekday: 'short', month: 'short', day: 'numeric' };
    if (date.getFullYear() !== now.getFullYear()) {
      opts.year = 'numeric';
    }
    return date.toLocaleDateString([], opts);
  }

  function formatListTime(ts) {
    if (!ts) return '';
    const date = new Date(ts);
    const now = new Date();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);

    if (isSameDay(date, now)) return formatTime(ts);
    if (isSameDay(date, yesterday)) return 'Yesterday';

    const opts = { month: 'short', day: 'numeric' };
    if (date.getFullYear() !== now.getFullYear()) {
      opts.year = '2-digit';
    }
    return date.toLocaleDateString([], opts);
  }

  function getMessagePreviewText(msg) {
    if (!msg) return 'No messages yet';
    if (msg.text && msg.text.trim()) {
      return msg.text.replace(/\s+/g, ' ');
    }
    const atts = msg.attachments || [];
    if (atts.length === 0) return 'Empty message';
    if (atts.length === 1) {
      const a = atts[0];
      if (a.kind === 'image') return 'Photo';
      if (a.kind === 'audio') return `Voice note (${formatDuration(a.duration)})`;
      return `File: ${a.name}`;
    }
    return `${atts.length} attachments`;
  }

  const showToast = window.ThreadsUI.createToaster(el.toast);

  function updatePrivacyIndicators() {
    const encrypted = window.ThreadsStorage.isEncryptionEnabled();
    el.privacyBadgeText.textContent = encrypted ? t('encrypted') : t('local');
    el.quickLockBtn.hidden = !encrypted;
    if (el.myRepoBtn) {
      if (publishConfig && publishConfig.owner && publishConfig.repo) {
        el.myRepoBtn.href = `https://github.com/${encodeURIComponent(publishConfig.owner)}/${encodeURIComponent(publishConfig.repo)}`;
        el.myRepoBtn.title = `Open my Threads site repo (${publishConfig.owner}/${publishConfig.repo})`;
        el.myRepoBtn.hidden = false;
      } else {
        el.myRepoBtn.hidden = true;
      }
    }
  }

  function updateLangButton() {
    // UI is English-only; users can use browser/Google Translate
  }

  // ---------- Queries ----------
  function getActiveThread() {
    if (!state.activeThreadId) return null;
    return state.threads.find((t) => t.id === state.activeThreadId) || null;
  }

  function getSortedFilteredThreads() {
    const q = searchQuery.trim().toLowerCase();
    const filtered = state.threads.filter((thread) => {
      if (!q) return true;
      if (thread.title.toLowerCase().includes(q)) return true;
      return thread.messages.some((m) => {
        if (m.text && m.text.toLowerCase().includes(q)) return true;
        return (m.attachments || []).some((a) => a.name && a.name.toLowerCase().includes(q));
      });
    });

    return filtered.sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) {
        return a.pinned ? -1 : 1;
      }
      return (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt);
    });
  }

  // ---------- Blocked Contacts ----------
  function normalizeFp(fp) {
    return String(fp || '').trim().toLowerCase();
  }

  function getBlockedContacts() {
    if (!Array.isArray(state.blockedContacts)) state.blockedContacts = [];
    return state.blockedContacts;
  }

  function isContactBlocked(fp) {
    const norm = normalizeFp(fp);
    if (!norm) return false;
    return getBlockedContacts().some((b) => b && normalizeFp(b.fp) === norm);
  }

  function getThreadContactFp(thread) {
    if (!thread || !thread.isContact || thread.isGroup || !thread.contactMeta) return '';
    return normalizeFp(thread.contactMeta.publicId);
  }

  function isThreadBlocked(thread) {
    const fp = getThreadContactFp(thread);
    return Boolean(fp && isContactBlocked(fp));
  }

  function updateBlockedContactsMenu() {
    const list = getBlockedContacts();
    if (el.blockedCountBadge) el.blockedCountBadge.textContent = String(list.length);
    if (el.blockedContactsBtn) el.blockedContactsBtn.hidden = list.length === 0;
  }

  function renderBlockedContactsDialog() {
    if (!el.blockedContactsList) return;
    const list = getBlockedContacts();
    el.blockedContactsList.innerHTML = '';
    if (list.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'modal-desc';
      empty.style.margin = '4px 0';
      empty.textContent = 'No blocked contacts.';
      el.blockedContactsList.appendChild(empty);
      return;
    }
    for (const entry of list) {
      const card = document.createElement('div');
      card.className = 'voucher-picker-card';

      const info = document.createElement('div');
      info.className = 'voucher-picker-info';

      const nameEl = document.createElement('div');
      nameEl.className = 'voucher-picker-name';
      nameEl.textContent = entry.name || entry.fp;

      const metaEl = document.createElement('div');
      metaEl.className = 'voucher-picker-meta';
      metaEl.setAttribute('translate', 'no');
      metaEl.style.fontFamily = 'ui-monospace,SFMono-Regular,Menlo,monospace';
      metaEl.textContent = entry.fp;

      info.append(nameEl, metaEl);

      const unblockBtn = document.createElement('button');
      unblockBtn.type = 'button';
      unblockBtn.className = 'btn btn-ghost small-btn';
      unblockBtn.textContent = 'Unblock';
      unblockBtn.addEventListener('click', async () => {
        await unblockContact(entry.fp);
        renderBlockedContactsDialog();
      });

      card.append(info, unblockBtn);
      el.blockedContactsList.appendChild(card);
    }
  }

  function openBlockedContactsDialog() {
    if (!el.blockedContactsDialog) return;
    renderBlockedContactsDialog();
    el.blockedContactsDialog.showModal();
  }

  async function blockContact(fp, name) {
    const norm = normalizeFp(fp);
    if (!norm) return;
    const list = getBlockedContacts();
    const label = String(name || norm).slice(0, 80);
    if (!list.some((b) => b && normalizeFp(b.fp) === norm)) {
      list.push({ fp: norm, name: label, blockedAt: Date.now() });
    }
    await persistState();
    updateBlockedContactsMenu();
    renderThreadList();
    const active = getActiveThread();
    if (active && getThreadContactFp(active) === norm) {
      renderActiveThread();
    }
    showToast(`🚫 Blocked ${label}`);
  }

  async function unblockContact(fp) {
    const norm = normalizeFp(fp);
    if (!norm) return;
    const list = getBlockedContacts();
    const existing = list.find((b) => b && normalizeFp(b.fp) === norm);
    const label = (existing && existing.name) || norm;
    state.blockedContacts = list.filter((b) => b && normalizeFp(b.fp) !== norm);
    await persistState();
    updateBlockedContactsMenu();
    renderThreadList();
    const active = getActiveThread();
    if (active && getThreadContactFp(active) === norm) {
      renderActiveThread();
    }
    syncPullAllSyncedThreads({ silent: true });
    showToast(`✓ Unblocked ${label}`);
  }

  async function toggleBlockActiveContact() {
    const thread = getActiveThread();
    const fp = getThreadContactFp(thread);
    if (!fp) return;
    if (isContactBlocked(fp)) {
      await unblockContact(fp);
      return;
    }
    const displayName = getThreadDisplayTitle(thread) || fp;
    const ok = window.confirm(
      `Block ${displayName}?\n\nYou will no longer receive messages, inquiries, or calls from this contact on this device. You can unblock them anytime in More → Blocked Contacts.`
    );
    if (!ok) return;
    await blockContact(fp, displayName);
  }

  // ---------- Backup Reminder ----------
  function markBackupSavedNow() {
    try {
      localStorage.setItem(BACKUP_LAST_AT_KEY, String(Date.now()));
      localStorage.removeItem(BACKUP_SNOOZE_UNTIL_KEY);
    } catch {
      // ignore
    }
    updateBackupReminder();
  }

  function snoozeBackupReminder() {
    try {
      localStorage.setItem(BACKUP_SNOOZE_UNTIL_KEY, String(Date.now() + BACKUP_SNOOZE_MS));
    } catch {
      // ignore
    }
    if (el.backupReminderTip) el.backupReminderTip.hidden = true;
    showToast('Reminder snoozed for 7 days (available anytime in More → Export JSON backup)');
  }

  function formatBackupAge(ts) {
    if (!ts || ts <= 0) return 'Never';
    const diff = Date.now() - ts;
    if (diff < 60 * 60 * 1000) return 'Just now';
    const days = Math.floor(diff / (24 * 60 * 60 * 1000));
    if (days <= 0) return 'Today';
    if (days === 1) return '1d ago';
    return `${days}d ago`;
  }

  function updateBackupReminder() {
    let lastBackupAt = 0;
    let snoozeUntil = 0;
    try {
      lastBackupAt = Number(localStorage.getItem(BACKUP_LAST_AT_KEY)) || 0;
      snoozeUntil = Number(localStorage.getItem(BACKUP_SNOOZE_UNTIL_KEY)) || 0;
    } catch {
      // ignore
    }

    if (el.backupStatusBadge) {
      el.backupStatusBadge.textContent = formatBackupAge(lastBackupAt);
      const isWarn = !lastBackupAt || Date.now() - lastBackupAt > BACKUP_STALE_MS;
      el.backupStatusBadge.classList.toggle('is-warn', isWarn);
    }

    if (!el.backupReminderTip) return;
    const realThreads = (state.threads || []).filter((th) => th && !th.isSandbox);
    const hasImportantActivity = realThreads.some(
      (th) =>
        (Array.isArray(th.messages) && th.messages.length > 0) ||
        th.isContact ||
        th.isGroup ||
        th.verifiable ||
        th.listedOnBoard
    );
    if (!hasImportantActivity) {
      el.backupReminderTip.hidden = true;
      return;
    }

    if (snoozeUntil > Date.now()) {
      el.backupReminderTip.hidden = true;
      return;
    }

    if (lastBackupAt > 0) {
      const latestActivity = realThreads.reduce(
        (max, th) => Math.max(max, Number(th.updatedAt) || 0),
        0
      );
      if (Date.now() - lastBackupAt <= BACKUP_STALE_MS || latestActivity <= lastBackupAt) {
        el.backupReminderTip.hidden = true;
        return;
      }
      if (el.backupReminderText) {
        el.backupReminderText.textContent =
          'It has been over 30 days since your last backup. Save a fresh copy.';
      }
    } else if (el.backupReminderText) {
      el.backupReminderText.textContent =
        'Save your backup key so you never lose your ID or chats.';
    }

    el.backupReminderTip.hidden = false;
  }

  // ---------- Rendering ----------
  function render() {
    updatePrivacyIndicators();
    updateBlockedContactsMenu();
    updateBackupReminder();
    renderThreadList();
    renderActiveThread();
  }

  function getThreadScopeInfo(thread) {
    if (thread.isContact) {
      return {
        cls: 'is-contact',
        color: '#6366f1',
        icon: '👤',
        label: '👤 Contact',
        title: 'Direct encrypted contact thread',
      };
    }
    if (thread.listedOnBoard || thread.listingCategory || thread.published) {
      return {
        cls: 'is-public',
        color: '#f59e0b',
        icon: '🌐',
        label: '🌐 Public',
        title: 'Publicly listed on Browse',
      };
    }
    if (thread.sync || thread.joinedAsViewer || thread.isGroup) {
      const hasPw = Boolean(thread.sync && thread.sync.passwordProtected);
      return {
        cls: 'is-invite',
        color: '#3b82f6',
        icon: hasPw ? '🔐' : '👥',
        label: hasPw ? '🔐 Link + Password' : '👥 Invite-Only',
        title: hasPw
          ? 'Encrypted invite-only group protected by Link + Password'
          : 'Encrypted invite-only group — optionally protect with Link + Password in Share',
      };
    }
    return {
      cls: 'is-private',
      color: '#10b981',
      icon: '🔒',
      label: '🔒 Private',
      title: thread.verifiable
        ? 'Private — your messages stay only on this device (only a proof hash is anchored on-chain)'
        : 'Private — stays only on this device',
    };
  }

  function hasParticipatedInThread(thread) {
    if (!thread) return true;
    if (!thread.joinedAsViewer || thread.participated) return true;
    if (signingIdentity && signingIdentity.fingerprint) {
      return (thread.messages || []).some(
        (m) => m && m.author && m.author.fingerprint === signingIdentity.fingerprint
      );
    }
    return false;
  }

  function renderExistingContactsPicker() {
    if (!el.contactPickerWrap || !el.contactPickerList) return;
    const seen = new Set();
    const contacts = [];
    for (const th of state.threads || []) {
      if (!th || !th.isContact || !th.contactMeta || !th.contactMeta.publicId) continue;
      const fp = String(th.contactMeta.publicId).trim().toLowerCase();
      if (!fp || seen.has(fp)) continue;
      seen.add(fp);
      contacts.push({ name: getThreadDisplayTitle(th), publicId: fp });
    }
    el.contactPickerList.innerHTML = '';
    if (contacts.length === 0) {
      el.contactPickerWrap.hidden = true;
      return;
    }
    el.contactPickerWrap.hidden = false;
    const { h } = window.ThreadsUI;
    for (const c of contacts) {
      el.contactPickerList.appendChild(
        h(
          'label',
          { className: 'contact-picker-item' },
          h('input', { type: 'checkbox', value: c.publicId }),
          h('span', { className: 'contact-picker-name' }, c.name),
          h('code', { className: 'contact-picker-id' }, c.publicId)
        )
      );
    }
  }

  function openCollabDialog() {
    const thread = getActiveThread();
    if (!thread || !el.collabDialog) return;
    if (el.collabModeSelect) el.collabModeSelect.value = thread.collabMode === 'append' ? 'append' : 'edit';
    if (el.collabIdsInput) el.collabIdsInput.value = '';
    el.collabDialog.showModal();
  }

  async function prepareThreadForCollab(thread, mode) {
    const ident = await ensureIdentity();
    if (!thread.verifiable) {
      await window.ThreadsChain.sealThreadToChain(thread, ident);
    }
    if (!thread.ownerFp) {
      const firstFp = thread.messages[0] && thread.messages[0].author && thread.messages[0].author.fingerprint;
      thread.ownerFp = String(firstFp || ident.fingerprint || '').toLowerCase();
    }
    thread.collabMode = mode === 'append' ? 'append' : 'edit';
    thread.isGroup = true;
    const relayUrl = getEffectiveRelayUrl();
    if (relayUrl && window.ThreadsSync) {
      await window.ThreadsSync.ensureThreadSyncMeta(thread, relayUrl);
      await window.ThreadsSync.pushThread(thread);
    }
    await persistState();
    restartSyncPolling();
    render();
    return thread;
  }

  function openAddContactDialog() {
    if (!el.addContactDialog) return;
    if (el.contactNameInput) el.contactNameInput.value = '';
    if (el.contactIdInput) {
      el.contactIdInput.value = '';
      el.contactIdInput.required = true;
    }
    if (el.contactExtraIdsInput) el.contactExtraIdsInput.value = '';
    if (el.contactMoreMembersBox) el.contactMoreMembersBox.hidden = true;
    if (el.contactAddMoreBtn) el.contactAddMoreBtn.hidden = false;
    if (el.contactSubmitBtn) el.contactSubmitBtn.textContent = 'Add Contact';
    renderExistingContactsPicker();
    el.addContactDialog.showModal();
    if (el.contactNameInput) requestAnimationFrame(() => el.contactNameInput.focus());
  }

  function parseContactMemberIds() {
    const picked = el.contactPickerList
      ? Array.from(el.contactPickerList.querySelectorAll('input[type="checkbox"]:checked')).map((cb) => cb.value)
      : [];
    const rawParts = [
      (el.contactIdInput && el.contactIdInput.value) || '',
      (el.contactExtraIdsInput && el.contactExtraIdsInput.value) || '',
      ...picked,
    ].join(',');
    const matches = rawParts.toLowerCase().match(/[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}/g) || [];
    return Array.from(new Set(matches));
  }

  async function createInviteGroupThread(name, memberFps) {
    const now = Date.now();
    await ensureIdentity();
    const thread = {
      id: createId(),
      title: name,
      color: COLORS[state.threads.length % COLORS.length],
      pinned: false,
      verifiable: true,
      isContact: false,
      isGroup: true,
      groupMemberFps: memberFps,
      deliveredMemberFps: [],
      contactInvitePending: memberFps.length > 0,
      createdAt: now,
      updatedAt: now,
      messages: [],
      anchors: [],
    };
    thread.genesisHash = await window.ThreadsChain.computeGenesisHash(thread);
    const relayUrl = getEffectiveRelayUrl();
    if (relayUrl && window.ThreadsSync) {
      await window.ThreadsSync.ensureThreadSyncMeta(thread, relayUrl);
      try {
        await window.ThreadsSync.pushThread(thread);
      } catch {
        // will retry on next sync
      }
    }
    state.threads.unshift(thread);
    await persistState();
    restartSyncPolling();
    if (memberFps.length > 0) {
      deliverContactInvite(thread).catch(() => { });
    }
    return thread;
  }

  function renderThreadList() {
    const threads = getSortedFilteredThreads();
    el.threadList.innerHTML = '';

    if (threads.length === 0) {
      if (searchQuery.trim()) {
        const empty = document.createElement('div');
        empty.className = 'thread-list-empty';
        empty.textContent = t('noMatches');
        el.threadList.appendChild(empty);
        return;
      }

      const esc = (s) => String(s || '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
      const empty = document.createElement('div');
      empty.className = 'thread-list-empty';
      empty.innerHTML =
        `<strong style="display:block;font-size:1.05rem;color:var(--text-primary);margin-bottom:6px">${esc(t('emptyHeading'))}</strong>` +
        `<span>${esc(t('emptyDescLead'))}</span><br />` +
        `<span>${esc(t('emptyDescClick'))} </span>` +
        `<strong>${esc(t('emptyBrowseLabel'))}</strong>` +
        `<svg class="inline-hint-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"></polygon></svg>, ` +
        `<strong>${esc(t('emptyNewLabel'))}</strong>` +
        `<svg class="inline-hint-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg> ` +
        `<span>${esc(t('emptyOrLabel'))} </span>` +
        `<strong>${esc(t('emptyMoreLabel'))}</strong>` +
        `<svg class="inline-hint-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="1"></circle><circle cx="12" cy="5" r="1"></circle><circle cx="12" cy="19" r="1"></circle></svg>.`;
      el.threadList.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    const participatedThreads = threads.filter((th) => hasParticipatedInThread(th));
    const viewedThreads = threads.filter((th) => !hasParticipatedInThread(th));
    const isAr = window.ThreadsI18n && window.ThreadsI18n.getLang() === 'ar';

    const appendSectionHeader = (label, count) => {
      const hdr = document.createElement('div');
      hdr.className = 'thread-section-header';
      hdr.textContent = `${label} (${count})`;
      fragment.appendChild(hdr);
    };

    const appendThreadItem = (thread) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'thread-item';
      btn.setAttribute('role', 'option');
      const isSelected = thread.id === state.activeThreadId;
      btn.setAttribute('aria-selected', String(isSelected));
      if (isSelected) btn.classList.add('is-selected');

      const scope = getThreadScopeInfo(thread);
      const avatar = document.createElement('div');
      avatar.className = 'avatar';
      avatar.style.backgroundColor = scope.color;
      const displayTitle = getThreadDisplayTitle(thread);
      avatar.textContent = getInitials(displayTitle);

      const body = document.createElement('div');
      body.className = 'thread-item-body';

      const top = document.createElement('div');
      top.className = 'thread-item-top';

      const title = document.createElement('span');
      title.className = 'thread-item-title';
      title.textContent = displayTitle;

      const lastMsg = thread.messages[thread.messages.length - 1];
      const time = document.createElement('span');
      time.className = 'thread-item-time';
      time.textContent = formatListTime(lastMsg ? lastMsg.createdAt : thread.createdAt);

      top.append(title, time);

      const bottom = document.createElement('div');
      bottom.className = 'thread-item-bottom';

      const preview = document.createElement('span');
      preview.className = 'thread-item-preview';
      preview.textContent = getMessagePreviewText(lastMsg);

      bottom.appendChild(preview);

      const badges = document.createElement('span');
      badges.className = 'thread-item-badges';

      const scopePill = document.createElement('span');
      scopePill.className = `scope-badge is-compact ${scope.cls}`;
      scopePill.textContent = scope.label;
      scopePill.title = scope.title;
      badges.appendChild(scopePill);

      if (thread.pinned) {
        const pin = document.createElement('span');
        pin.className = 'pin-indicator';
        pin.title = 'Pinned';
        pin.innerHTML =
          '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16 3a1 1 0 0 1 .117 1.993L16 5h-1v4.76l1.78.9A3 3 0 0 1 18.44 13.34V16a1 1 0 0 1-1 1h-4.4v4a1 1 0 0 1-2 0v-4H6.6a1 1 0 0 1-1-1v-2.66a3 3 0 0 1 1.66-2.68L9 9.76V5H8a1 1 0 0 1 0-2h8z"/></svg>';
        badges.appendChild(pin);
      }

      if (thread.unreadCount > 0) {
        const ub = document.createElement('span');
        ub.className = 'unread-badge';
        ub.textContent = thread.unreadCount > 99 ? '99+' : String(thread.unreadCount);
        ub.setAttribute('aria-label', `${thread.unreadCount} unread`);
        badges.appendChild(ub);
      }

      if (badges.childNodes.length > 0) {
        bottom.appendChild(badges);
      }

      body.append(top, bottom);
      btn.append(avatar, body);

      btn.addEventListener('click', () => selectThread(thread.id));
      fragment.appendChild(btn);
    };

    if (viewedThreads.length > 0) {
      if (participatedThreads.length > 0) {
        appendSectionHeader('Participated', participatedThreads.length);
        for (const th of participatedThreads) appendThreadItem(th);
      }
      appendSectionHeader('Viewed Public Threads', viewedThreads.length);
      for (const th of viewedThreads) appendThreadItem(th);
    } else {
      for (const th of participatedThreads) appendThreadItem(th);
    }

    el.threadList.appendChild(fragment);
  }

  function formatThreadPublicIdLabel(thread) {
    if (!thread) return '';
    const pubId = thread.listingId || (thread.listingCategory ? thread.id.slice(0, 8) : '');
    if (!pubId) return '';
    const cat = thread.listingCategory || '';
    if (cat === 'skills') return `service/sell ${pubId}`;
    if (cat === 'club' || String(pubId).startsWith('circle-')) return `club ${pubId}`;
    if (cat === 'intro') return `intro ${pubId}`;
    if (cat === 'other') return `other ${pubId}`;
    return `donation ${pubId}`;
  }

  function getThreadDisplayTitle(thread) {
    if (!thread) return '';
    if (thread.isContact && thread.contactMeta && thread.contactMeta.name) {
      return thread.contactMeta.name;
    }
    if (thread.listingCategory || thread.listingId) {
      return formatThreadPublicIdLabel(thread) || thread.title;
    }
    return thread.title;
  }

  function renderActiveThread({ scrollToBottom = false } = {}) {
    const thread = getActiveThread();
    syncComposerDraft();

    if (!thread) {
      revokeRenderedUrls();
      el.emptyState.hidden = false;
      el.threadView.hidden = true;
      el.app.setAttribute('data-view', 'list');
      return;
    }

    el.emptyState.hidden = true;
    el.threadView.hidden = false;

    const scope = getThreadScopeInfo(thread);
    const displayTitle = getThreadDisplayTitle(thread);
    const contactFp = getThreadContactFp(thread);
    const blocked = Boolean(contactFp && isContactBlocked(contactFp));
    el.chatAvatar.style.backgroundColor = scope.color;
    el.chatAvatar.textContent = getInitials(displayTitle);
    el.chatTitle.textContent = displayTitle;

    if (el.chatScopeBadge) {
      el.chatScopeBadge.className = `scope-badge ${scope.cls} is-icon-only`;
      if (blocked) {
        el.chatScopeBadge.textContent = '🚫';
        el.chatScopeBadge.title = 'Blocked contact — messages & calls are ignored';
        el.chatScopeBadge.setAttribute('aria-label', 'Blocked contact');
      } else {
        el.chatScopeBadge.textContent = scope.icon;
        el.chatScopeBadge.title = scope.title;
        el.chatScopeBadge.setAttribute(
          'aria-label',
          scope.label.replace(/^[^\p{L}\p{N}]+/u, '').trim() || scope.title
        );
      }
      el.chatScopeBadge.hidden = false;
    }

    if (el.chatSubtitle) {
      el.chatSubtitle.textContent = '';
      el.chatSubtitle.hidden = true;
    }

    if (el.audioCallBtn) {
      el.audioCallBtn.hidden = !(thread && thread.isContact && !thread.isGroup) || blocked;
    }
    if (el.chatColBar) {
      el.chatColBar.hidden = activeThreadTab !== 'messages' || (thread.messages || []).length === 0;
    }
    if (el.activeTagFilterBtn) {
      el.activeTagFilterBtn.hidden = !activeTagFilter;
      el.activeTagFilterBtn.textContent = activeTagFilter ? `${activeTagFilter} ✕` : '';
    }
    if (el.filterStarredBtn) {
      const starCount = Array.isArray(thread.starredIds) ? thread.starredIds.length : 0;
      el.filterStarredBtn.hidden = starCount === 0;
      el.filterStarredBtn.setAttribute('aria-pressed', filterStarredOnly ? 'true' : 'false');
    }
    if (el.newNodeBtn) {
      el.newNodeBtn.hidden = Boolean(
        blocked || (thread.sync && thread.sync.readOnly) || (thread.verifiable && thread.sealed)
      );
    }
    if (el.blockContactBtn) {
      el.blockContactBtn.hidden = !contactFp;
      el.blockContactBtn.classList.toggle('danger', !blocked);
      if (el.blockContactLabel) el.blockContactLabel.textContent = blocked ? 'Unblock' : 'Block';
    }
    if (el.threadView) {
      el.threadView.classList.remove('docs-mode', 'docs-inline-active');
    }
    const renameMenuItem = el.threadMenu.querySelector('[data-action="rename-thread"]');
    if (renameMenuItem) renameMenuItem.hidden = Boolean(thread.verifiable && !thread.isContact);
    if (el.menuAddCollabBtn) {
      el.menuAddCollabBtn.hidden = Boolean(thread.isContact || (thread.sync && thread.sync.readOnly));
    }
    const passMenuItem = el.threadMenu.querySelector('[data-action="pass-thread"]');
    if (passMenuItem) passMenuItem.hidden = !thread.verifiable;
    const pdfMenuItem = el.threadMenu.querySelector('[data-action="pdf-report"]');
    if (pdfMenuItem) pdfMenuItem.hidden = !thread.verifiable;

    el.pinThreadBtn.classList.toggle('is-active', Boolean(thread.pinned));
    el.pinThreadBtn.title = thread.pinned ? 'Unpin thread' : 'Pin thread';
    el.pinThreadBtn.setAttribute('aria-label', thread.pinned ? 'Unpin thread' : 'Pin thread');

    updatePutOnChainButton(thread);
    updatePublishButton(thread);
    updateThreadTabUI(thread);
    updateChainBar(thread);
    restartSyncPolling();
    el.entryTypeBar.hidden = !thread.verifiable;
    if (!thread.verifiable) setComposerKind('message');

    if (activeThreadTab === 'ledger' && !thread.verifiable) {
      activeThreadTab = 'messages';
    }
    if (activeThreadTab === 'messages') {
      el.messagesContainer.hidden = false;
      el.composerWrap.hidden = blocked;
      el.mediaTabPanel.hidden = true;
      renderMessages(thread, { scrollToBottom });
    } else {
      el.messagesContainer.hidden = true;
      el.composerWrap.hidden = true;
      el.mediaTabPanel.hidden = false;
      renderMediaTab(thread, activeThreadTab);
    }
  }

  function collectThreadMedia(thread) {
    const gallery = [];
    const documents = [];
    const audio = [];
    const links = [];
    const urlRegex = /https?:\/\/[^\s<>"']+/gi;
    for (let msgIdx = 0; msgIdx < thread.messages.length; msgIdx += 1) {
      const msg = thread.messages[msgIdx];
      for (const att of msg.attachments || []) {
        const entry = {
          att,
          messageId: msg.id,
          createdAt: msg.createdAt,
          caption: msg.text || '',
        };
        if (att.kind === 'image') gallery.push(entry);
        else if (att.kind === 'audio') audio.push(entry);
        else documents.push(entry);
      }
      if (msg.text) {
        const matches = msg.text.match(urlRegex) || [];
        for (const rawUrl of matches) {
          const cleanUrl = rawUrl.replace(/[.,;:!?)\]]+$/, '');
          if (!/^https?:\/\//i.test(cleanUrl)) continue;
          links.push({
            url: cleanUrl,
            messageId: msg.id,
            createdAt: msg.createdAt,
          });
        }
      }
    }
    // Newest first inside media tabs
    gallery.reverse();
    documents.reverse();
    audio.reverse();
    links.reverse();
    return { gallery, documents, audio, links };
  }

  function updateThreadTabUI(thread) {
    const { gallery, documents, audio, links } = collectThreadMedia(thread);
    const counts = {
      gallery: gallery.length,
      documents: documents.length,
      audio: audio.length,
      links: links.length,
    };

    const ledgerCount = thread.verifiable
      ? (thread.messages || []).filter((m) => m && m.kind === 'ledger' && m.ledger).length
      : 0;
    if (el.tabLedger) {
      el.tabLedger.hidden = !thread.verifiable;
    }
    if (el.tabCountLedger) {
      el.tabCountLedger.textContent = String(ledgerCount);
      el.tabCountLedger.hidden = ledgerCount === 0;
    }

    el.tabCountGallery.textContent = String(counts.gallery);
    el.tabCountGallery.hidden = counts.gallery === 0;
    el.tabCountDocuments.textContent = String(counts.documents);
    el.tabCountDocuments.hidden = counts.documents === 0;
    el.tabCountAudio.textContent = String(counts.audio);
    el.tabCountAudio.hidden = counts.audio === 0;
    if (el.tabCountLinks) {
      el.tabCountLinks.textContent = String(counts.links);
      el.tabCountLinks.hidden = counts.links === 0;
    }

    for (const tabBtn of el.threadTabs) {
      const isActive = tabBtn.dataset.tab === activeThreadTab;
      tabBtn.classList.toggle('is-active', isActive);
      tabBtn.setAttribute('aria-selected', String(isActive));
    }
  }

  function setActiveThreadTab(tab) {
    if (activeThreadTab === tab) return;
    activeThreadTab = tab;
    renderActiveThread({ scrollToBottom: false });
  }

  function jumpToMessage(messageId) {
    activeThreadTab = 'messages';
    renderActiveThread({ scrollToBottom: false });
    requestAnimationFrame(() => {
      const target = el.messagesList.querySelector(`[data-message-id="${CSS.escape(messageId)}"]`);
      if (!target) return;
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.classList.add('is-highlighted');
      setTimeout(() => target.classList.remove('is-highlighted'), 1600);
    });
  }

  function formatFundNum(num) {
    const n = Number(num) || 0;
    return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }

  function renderFundTab(thread) {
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
      pLbl.textContent = `Goal: ${formatFundNum(goalAmt)} ${goalCur} · ${ledgerEntries.length} ${ledgerEntries.length === 1 ? 'entry' : 'entries'}`;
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
      ['Raised', `+${formatFundNum(primary.totalIn)} ${goalCur}`, 'is-in'],
      ['Spent', `−${formatFundNum(primary.totalOut)} ${goalCur}`, 'is-out'],
      ['Balance in Hand', `${formatFundNum(primary.balance)} ${goalCur}`, ''],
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
        pill.textContent = `${s.currency}: +${formatFundNum(s.totalIn)} / −${formatFundNum(s.totalOut)} (= ${formatFundNum(s.balance)})`;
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
        persistState();
        if (thread.sync && !thread.sync.readOnly) syncPushThread(thread);
        renderMediaTab(thread, 'ledger');
      });

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-ghost small-btn';
      cancelBtn.textContent = 'Cancel';
      cancelBtn.addEventListener('click', () => {
        fundGoalEditing = false;
        renderMediaTab(thread, 'ledger');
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
        persistState();
        if (thread.sync && !thread.sync.readOnly) syncPushThread(thread);
        renderMediaTab(thread, 'ledger');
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
      addInBtn.addEventListener('click', () => {
        activeThreadTab = 'messages';
        renderActiveThread({ scrollToBottom: true });
        setComposerKind('ledger');
        setLedgerDirection('in');
        if (el.ledgerRef) el.ledgerRef.value = window.ThreadsChain.generateRefCode();
        if (el.ledgerAmount) el.ledgerAmount.focus();
      });

      const addOutBtn = document.createElement('button');
      addOutBtn.type = 'button';
      addOutBtn.className = 'btn fund-btn-out small-btn';
      addOutBtn.textContent = '− Expense';
      addOutBtn.addEventListener('click', () => {
        activeThreadTab = 'messages';
        renderActiveThread({ scrollToBottom: true });
        setComposerKind('ledger');
        setLedgerDirection('out');
        if (el.ledgerRef) el.ledgerRef.value = '';
        if (el.ledgerAmount) el.ledgerAmount.focus();
      });

      const goalBtn = document.createElement('button');
      goalBtn.type = 'button';
      goalBtn.className = 'btn btn-ghost small-btn';
      goalBtn.textContent = goalAmt > 0 ? 'Edit Goal' : 'Set Goal';
      goalBtn.addEventListener('click', () => {
        fundGoalEditing = !fundGoalEditing;
        renderMediaTab(thread, 'ledger');
      });

      actionsRow.append(addInBtn, addOutBtn, goalBtn);
    }

    const csvBtn = document.createElement('button');
    csvBtn.type = 'button';
    csvBtn.className = 'btn btn-ghost small-btn';
    csvBtn.textContent = 'Export CSV';
    csvBtn.addEventListener('click', () => {
      window.ThreadsUI.exportLedgerCsv(getThreadDisplayTitle(thread), thread.messages || []);
    });

    const certBtn = document.createElement('button');
    certBtn.type = 'button';
    certBtn.className = 'btn btn-ghost small-btn';
    certBtn.textContent = 'Audit Certificate';
    certBtn.addEventListener('click', () => handleOpenCertificate());

    const isReadOnlyFund = Boolean(thread.sync && thread.sync.readOnly && thread.sync.channelId && window.ThreadsSync);
    if (isReadOnlyFund) {
      const claimToggleBtn = document.createElement('button');
      claimToggleBtn.type = 'button';
      claimToggleBtn.className = 'btn fund-btn-in small-btn';
      claimToggleBtn.textContent = '+ I Donated';
      claimToggleBtn.addEventListener('click', () => {
        fundClaimFormOpen = !fundClaimFormOpen;
        renderMediaTab(thread, 'ledger');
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
        copyMessage(refInput.value.trim());
        showToast(`✓ Copied ${refInput.value.trim()} — paste in your payment note`);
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
        renderMediaTab(thread, 'ledger');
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
          showToast('Enter a valid amount greater than 0.');
          return;
        }
        const ref = refInput.value.trim().toUpperCase() || window.ThreadsChain.generateRefCode();
        const currency = curSel.value || goalCur;
        const method = methodSel.value || 'MobilePay';
        const note = noteInput.value.trim();
        submitClaimBtn.disabled = true;
        try {
          const ident = await ensureIdentity();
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
          showToast(`✓ Claim sent (${ref}) — once confirmed, verify ${ref} here!`, 4800);
          renderMediaTab(thread, 'ledger');
        } catch (err) {
          showToast((err && err.message) || 'Could not send donation claim.');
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
        lookupRes.textContent = `✓ Found in signed ledger: ${sign}${formatFundNum(match.ledger.amount)} ${String(match.ledger.currency || 'USD').toUpperCase()} (#${match.index} · ${formatDateLabel(match.createdAt)})`;
      } else {
        lookupRes.className = 'fund-lookup-result is-missing';
        lookupRes.textContent = `No ledger entry matching ${clean} was found in this thread.`;
      }
    };

    const runLookup = () => {
      fundTabHighlightRef = lookupInput.value.trim().toUpperCase();
      renderMediaTab(thread, 'ledger');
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
        renderMediaTab(thread, 'ledger');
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
      el.mediaTabContent.appendChild(wrap);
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
      amtEl.textContent = `${isOut ? '−' : '+'}${formatFundNum(l.amount)} ${cur}`;
      const dateEl = document.createElement('span');
      dateEl.className = 'fund-entry-date';
      dateEl.textContent = `#${msg.index} · ${formatDateLabel(msg.createdAt)}, ${formatTime(msg.createdAt)}`;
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
              renderedObjectUrls.add(url);
              img.src = url;
              btn.addEventListener('click', () => openLightbox(url, att.name || 'Receipt'));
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
            `✓ Donation Recorded — ${getThreadDisplayTitle(thread)}\n` +
            `Amount: +${formatFundNum(l.amount)} ${cur}\n` +
            `Verification Code: ${refCode}\n` +
            (thread.publishedUrl ? `Check in ledger: ${thread.publishedUrl}` : '');
          copyMessage(shareMsg);
        });
        metaBtns.appendChild(copyRecBtn);
      }
      const jumpBtn = document.createElement('button');
      jumpBtn.type = 'button';
      jumpBtn.className = 'jump-pill-btn';
      jumpBtn.textContent = 'Jump';
      jumpBtn.addEventListener('click', () => jumpToMessage(msg.id));
      metaBtns.appendChild(jumpBtn);

      meta.appendChild(metaBtns);
      card.appendChild(meta);
      list.appendChild(card);
    }

    wrap.appendChild(list);
    el.mediaTabContent.appendChild(wrap);
  }

  function renderMediaTab(thread, tab) {
    revokeRenderedUrls();
    el.mediaTabContent.innerHTML = '';
    if (tab === 'ledger') {
      renderFundTab(thread);
      return;
    }
    const media = collectThreadMedia(thread);

    if (tab === 'gallery') {
      if (media.gallery.length === 0) {
        renderMediaEmpty('No photos yet', 'Paste, drop, or attach images in Messages to see them here.');
        return;
      }
      const grid = document.createElement('div');
      grid.className = 'gallery-grid';

      for (const item of media.gallery) {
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
        const actions = document.createElement('div');
        actions.className = 'gallery-card-actions';
        const jumpBtn = document.createElement('button');
        jumpBtn.type = 'button';
        jumpBtn.className = 'gallery-jump-btn';
        jumpBtn.textContent = 'Jump';
        jumpBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          jumpToMessage(item.messageId);
        });
        actions.appendChild(jumpBtn);

        const canDeleteAtt = !thread.verifiable && !(thread.sync && thread.sync.readOnly);
        if (canDeleteAtt) {
          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'gallery-del-btn';
          delBtn.setAttribute('aria-label', `Delete ${item.att.name || 'photo'}`);
          delBtn.title = 'Delete photo';
          delBtn.innerHTML =
            '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path></svg>';
          delBtn.addEventListener('click', async (e) => {
            e.stopPropagation();
            if (!window.confirm('Delete this photo from the gallery?')) return;
            const ownerMsg = (thread.messages || []).find((m) => m.id === item.messageId);
            if (ownerMsg) {
              if (Array.isArray(ownerMsg.attachments)) {
                ownerMsg.attachments = ownerMsg.attachments.filter((a) => a.id !== item.att.id);
              }
              if (ownerMsg.text && ownerMsg.text.includes(`(media:${item.att.id})`)) {
                const escapedId = item.att.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                ownerMsg.text = ownerMsg.text
                  .replace(new RegExp(`!\\[[^\\]\\n]*\\]\\(media:${escapedId}\\)\\n?`, 'g'), '')
                  .trim();
                ownerMsg.editedAt = Date.now();
              }
              thread.updatedAt = Date.now();
            }
            await window.ThreadsStorage.deleteMediaBatch([item.att.id]);
            await persistState();
            updateThreadTabCounts(thread);
            renderThreadList();
            renderMediaTab(thread, 'gallery');
            showToast('Photo deleted');
          });
          actions.appendChild(delBtn);
        }

        footer.append(dateSpan, actions);

        card.append(thumbBtn, footer);
        grid.appendChild(card);

        window.ThreadsStorage.getMediaBlob(item.att.id)
          .then((blob) => {
            if (!blob) return;
            const url = URL.createObjectURL(blob);
            renderedObjectUrls.add(url);
            img.src = url;
            thumbBtn.addEventListener('click', () =>
              openLightbox(url, item.att.name || 'Photo')
            );
          })
          .catch(() => { });
      }

      el.mediaTabContent.appendChild(grid);
      return;
    }

    if (tab === 'documents') {
      if (media.documents.length === 0) {
        renderMediaEmpty('No documents yet', 'Attach PDFs, text files, or any document in Messages to see them here.');
        return;
      }
      const list = document.createElement('div');
      list.className = 'media-list';

      for (const item of media.documents) {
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

        const actions = document.createElement('div');
        actions.className = 'media-row-actions';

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
        jumpBtn.addEventListener('click', () => jumpToMessage(item.messageId));

        actions.append(downloadLink, jumpBtn);
        card.append(main, actions);
        list.appendChild(card);

        window.ThreadsStorage.getMediaBlob(item.att.id)
          .then((blob) => {
            if (!blob) return;
            const url = URL.createObjectURL(blob);
            renderedObjectUrls.add(url);
            downloadLink.href = url;
          })
          .catch(() => { });
      }

      el.mediaTabContent.appendChild(list);
      return;
    }

    if (tab === 'audio') {
      if (media.audio.length === 0) {
        renderMediaEmpty('No audio yet', 'Record a voice note or attach an audio file in Messages to see it here.');
        return;
      }
      const list = document.createElement('div');
      list.className = 'media-list';

      for (const item of media.audio) {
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

        const actions = document.createElement('div');
        actions.className = 'media-row-actions';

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
        jumpBtn.addEventListener('click', () => jumpToMessage(item.messageId));

        actions.append(downloadLink, jumpBtn);
        top.append(main, actions);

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
            renderedObjectUrls.add(url);
            audio.src = url;
            downloadLink.href = url;
          })
          .catch(() => { });
      }

      el.mediaTabContent.appendChild(list);
      return;
    }

    if (tab === 'links') {
      if (media.links.length === 0) {
        renderMediaEmpty('No links yet', 'Any web link you share in Messages will be collected here automatically.');
        return;
      }
      const list = document.createElement('div');
      list.className = 'media-list';

      for (const item of media.links) {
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

        const actions = document.createElement('div');
        actions.className = 'media-row-actions';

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
        jumpBtn.addEventListener('click', () => jumpToMessage(item.messageId));

        actions.append(openLink, jumpBtn);
        card.append(main, actions);
        list.appendChild(card);
      }

      el.mediaTabContent.appendChild(list);
    }
  }

  function renderMediaEmpty(title, subtitle) {
    const empty = document.createElement('div');
    empty.className = 'media-empty';
    const strong = document.createElement('strong');
    strong.textContent = title;
    const span = document.createElement('span');
    span.textContent = subtitle;
    empty.append(strong, span);
    el.mediaTabContent.appendChild(empty);
  }

  function renderMessages(thread, { scrollToBottom = false } = {}) {
    revokeRenderedUrls();
    el.messagesList.innerHTML = '';

    if (thread.messages.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'messages-empty';
      const strong = document.createElement('strong');
      strong.textContent = `Start "${thread.title}"`;
      const p = document.createElement('span');
      p.textContent = 'Send text, photos, files, or voice notes. Everything stays privately on this device.';
      empty.append(strong, p);
      el.messagesList.appendChild(empty);
      renderSplitEditorPane(thread);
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
    const renderList = displayMessages.filter((m) => {
      if (filterStarredOnly && starredSet.size > 0 && !starredSet.has(m.id)) return false;
      if (tagNeedle && !String(m.text || '').toLowerCase().includes(tagNeedle)) return false;
      return true;
    });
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

    // Google Docs vertical node tabs layout
    if (false && thread.docsMode && displayMessages.length > 0) {
      const nodeTabTitle = (m, idx) => {
        const lines = String(m.text || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        const h = lines.find((l) => /^#{1,6}\s+/.test(l));
        const raw = (h ? h.replace(/^#{1,6}\s+/, '') : lines[0] || '').replace(/[*_`~]/g, '').trim();
        return raw ? (raw.length > 28 ? `${raw.slice(0, 28)}…` : raw) : `Node ${idx + 1}`;
      };
      if (!activeDocsNodeId || !displayMessages.some((m) => m.id === activeDocsNodeId)) {
        activeDocsNodeId = displayMessages[displayMessages.length - 1].id;
      }
      const layout = document.createElement('div');
      layout.className = 'docs-layout';

      const tabsCol = document.createElement('nav');
      tabsCol.className = 'docs-tabs-col';
      tabsCol.setAttribute('aria-label', 'Document nodes');

      displayMessages.forEach((m, idx) => {
        const isTabActive = m.id === activeDocsNodeId;
        const tabRow = document.createElement('div');
        tabRow.className = `docs-node-tab-row${isTabActive ? ' is-active' : ''}`;

        const tabBtn = document.createElement('button');
        tabBtn.type = 'button';
        tabBtn.className = 'docs-node-tab';
        const numSpan = document.createElement('span');
        numSpan.className = 'docs-node-tab-num';
        numSpan.textContent = `${idx + 1}.`;
        const titleSpan = document.createElement('span');
        titleSpan.className = 'docs-node-tab-title';
        titleSpan.textContent = nodeTabTitle(m, idx);
        tabBtn.append(numSpan, titleSpan);
        tabBtn.addEventListener('click', () => {
          activeDocsNodeId = m.id;
          docsInlinePreview = false;
          renderMessages(thread, { scrollToBottom: false });
        });

        const popId = `docs-node-menu-${idx}`;
        const moreBtn = document.createElement('button');
        moreBtn.type = 'button';
        moreBtn.className = 'docs-node-more-btn';
        moreBtn.setAttribute('popovertarget', popId);
        moreBtn.setAttribute('aria-label', 'Node options');
        moreBtn.title = 'Node options';
        moreBtn.textContent = '⋮';

        const pop = document.createElement('div');
        pop.id = popId;
        pop.className = 'docs-node-menu';
        pop.setAttribute('popover', '');
        pop.setAttribute('role', 'menu');

        const metaDiv = document.createElement('div');
        metaDiv.className = 'docs-node-menu-meta';
        let metaText = `Node #${m.index || idx + 1} · ${formatDateLabel(m.createdAt)} ${formatTime(m.createdAt)}`;
        if (m.editedAt) metaText += m.editedBy ? ` · edited by ${m.editedBy}` : ' · edited';
        metaDiv.textContent = metaText;
        if (showCollabRoles && m.author) {
          const isOwn = String(m.author.fingerprint || '').toLowerCase() === ownerFpLower;
          const rp = document.createElement('span');
          rp.className = isOwn ? 'role-pill-owner' : 'role-pill-collab';
          rp.style.marginLeft = '6px';
          rp.textContent = isOwn ? 'Owner' : 'Collaborator';
          metaDiv.appendChild(rp);
        }
        pop.appendChild(metaDiv);

        const addMenuItem = (label, fn, isDanger = false) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = `dropdown-item${isDanger ? ' danger' : ''}`;
          b.setAttribute('role', 'menuitem');
          b.textContent = label;
          b.addEventListener('click', () => {
            if (pop.hidePopover) pop.hidePopover();
            fn();
          });
          pop.appendChild(b);
        };

        if (m.text) {
          if (!thread.verifiable || canEditVerifiable) {
            addMenuItem('Edit', () => {
              activeDocsNodeId = m.id;
              startEditMessage(m);
            });
          }
          addMenuItem('Copy', () => copyMessage(m.text));
          addMenuItem('Share (.html)', () => shareSingleNode(thread, m));
        }
        if (!thread.verifiable) {
          addMenuItem('Delete', () => deleteMessage(m.id), true);
        }

        tabRow.append(tabBtn, moreBtn, pop);
        tabsCol.appendChild(tabRow);
      });

      if (!isReadOnlyThread) {
        const newBtn = document.createElement('button');
        newBtn.type = 'button';
        newBtn.className = 'docs-new-node-btn';
        newBtn.textContent = '+ New Node';
        newBtn.addEventListener('click', async () => {
          if (!thread.verifiable) {
            const now = Date.now();
            const fresh = { id: createId(), text: '', createdAt: now, attachments: [] };
            thread.messages.push(fresh);
            thread.updatedAt = now;
            activeDocsNodeId = fresh.id;
            docsInlinePreview = false;
            await persistState();
            renderThreadList();
            renderMessages(thread, { scrollToBottom: false });
          } else {
            cancelEdit();
            el.messageInput.focus();
          }
        });
        tabsCol.appendChild(newBtn);
      }

      const activeMsg = displayMessages.find((m) => m.id === activeDocsNodeId) || displayMessages[0];
      const pageCol = document.createElement('div');
      pageCol.className = 'docs-page-col';
      const card = document.createElement('article');
      card.className = 'docs-page-card';
      if (showCollabRoles && activeMsg.author) {
        const fp = String(activeMsg.author.fingerprint || '').toLowerCase();
        if (fp) card.classList.add(fp === ownerFpLower ? 'is-owner' : 'is-collab');
      }

      if (Array.isArray(activeMsg.attachments) && activeMsg.attachments.length > 0) {
        const attWrap = document.createElement('div');
        attWrap.className = 'message-attachments';
        for (const att of activeMsg.attachments) {
          attWrap.appendChild(createAttachmentElement(att));
        }
        card.appendChild(attWrap);
      }

      const canInlineEdit = !thread.verifiable || canEditVerifiable;
      if (canInlineEdit) {
        const modeBar = document.createElement('div');
        modeBar.className = 'docs-inline-bar';

        const prevBtn = document.createElement('button');
        prevBtn.type = 'button';
        prevBtn.className = 'docs-inline-pill';
        prevBtn.setAttribute('aria-pressed', docsInlinePreview ? 'true' : 'false');
        prevBtn.textContent = docsInlinePreview ? 'Write' : 'Preview';
        prevBtn.addEventListener('click', () => {
          docsInlinePreview = !docsInlinePreview;
          renderMessages(thread, { scrollToBottom: false });
        });
        modeBar.appendChild(prevBtn);

        let saveRevBtn = null;
        if (thread.verifiable) {
          saveRevBtn = document.createElement('button');
          saveRevBtn.type = 'button';
          saveRevBtn.className = 'btn btn-primary small-btn';
          saveRevBtn.textContent = 'Save Revision';
          saveRevBtn.hidden = true;
          modeBar.appendChild(saveRevBtn);
        }

        card.appendChild(modeBar);

        if (docsInlinePreview) {
          const textEl = document.createElement('div');
          textEl.className = 'message-text';
          textEl.setAttribute('translate', 'no');
          window.ThreadsUI.renderMarkdown(textEl, activeMsg.text || '');
          card.appendChild(textEl);
        } else {
          const ta = document.createElement('textarea');
          ta.className = 'docs-inline-editor';
          ta.setAttribute('translate', 'no');
          ta.value = activeMsg.text || '';
          ta.placeholder = 'Start writing... (Markdown, $math$, ```mermaid, Quiz:)';
          ta.addEventListener('input', () => {
            if (!thread.verifiable) {
              const realMsg = thread.messages.find((x) => x.id === activeMsg.id);
              if (!realMsg) return;
              realMsg.text = ta.value;
              realMsg.editedAt = Date.now();
              thread.updatedAt = realMsg.editedAt;
              const activeTabTitle = tabsCol.querySelector('.docs-node-tab-row.is-active .docs-node-tab-title');
              if (activeTabTitle) {
                const idx = displayMessages.indexOf(activeMsg);
                activeTabTitle.textContent = nodeTabTitle(realMsg, idx >= 0 ? idx : 0);
              }
              clearTimeout(docsAutoSaveTimer);
              docsAutoSaveTimer = setTimeout(() => {
                persistState();
                renderThreadList();
              }, 400);
            } else if (saveRevBtn) {
              saveRevBtn.hidden = ta.value === (activeMsg.text || '');
            }
          });
          if (saveRevBtn) {
            saveRevBtn.addEventListener('click', async () => {
              const ident = await ensureIdentity();
              const revCheck = await checkBrowseListingEditable(thread, activeMsg.id);
              if (revCheck.locked) {
                showToast('Announcement can only be edited while it is open');
                return;
              }
              const revNode = await window.ThreadsChain.createSignedNode({
                thread,
                identity: ident,
                text: ta.value,
                kind: 'revision',
                revises: activeMsg.id,
                id: createId(),
              });
              thread.messages.push(revNode);
              thread.updatedAt = revNode.createdAt;
              await persistState();
              if (thread.sync) syncPushThread(thread);
              const syncedBrowse = await updateBrowseListingFromRevision(thread, activeMsg.id, ta.value, revCheck.existing);
              renderThreadList();
              renderMessages(thread, { scrollToBottom: false });
              showToast(syncedBrowse.updated ? '✓ Signed revision saved & Browse card updated' : '✓ Signed revision saved');
            });
          }
          card.appendChild(ta);
          requestAnimationFrame(() => ta.focus());
        }
      } else if (activeMsg.text) {
        const textEl = document.createElement('div');
        textEl.className = 'message-text';
        window.ThreadsUI.renderMarkdown(textEl, activeMsg.text);
        card.appendChild(textEl);
      }

      pageCol.appendChild(card);
      layout.append(tabsCol, pageCol);
      el.messagesList.appendChild(layout);
      return;
    }

    for (let msgIdx = 0; msgIdx < renderList.length; msgIdx += 1) {
      const msg = renderList[msgIdx];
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
        fragment.appendChild(csRow);
        continue;
      }

      if (thread.verifiable && msg.kind === 'challenge' && msg.author) {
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
        fragment.appendChild(chRow);
        continue;
      }

      if (thread.verifiable && msg.kind === 'system') {
        const isCallLog = typeof msg.text === 'string' && msg.text.trim().startsWith('📞');
        const isSkills = thread.listingCategory === 'skills';
        const isClub = thread.listingCategory === 'club';
        const isOther = thread.listingCategory === 'other';
        const isIntro = thread.listingCategory === 'intro';
        const browseHref = isIntro
          ? './intros.html'
          : isSkills
            ? './directory.html?tab=teachers'
            : isClub
              ? './directory.html?tab=clubs'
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
        fragment.appendChild(fbRow);
        continue;
      }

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

      // Single "…" (More) popover menu per node
      const isStarred = starredSet.has(msg.id);
      const actions = document.createElement('div');
      actions.className = 'message-actions';
      const hasAnyAction = true;
      if (hasAnyAction) {
        const popId = `msg-more-menu-${msgIdx}`;
        const moreBtn = document.createElement('button');
        moreBtn.type = 'button';
        moreBtn.className = 'msg-action-btn';
        moreBtn.setAttribute('popovertarget', popId);
        moreBtn.setAttribute('aria-label', 'Node options');
        moreBtn.title = 'More';
        moreBtn.textContent = '⋮';

        const pop = document.createElement('div');
        pop.id = popId;
        pop.className = 'docs-node-menu';
        pop.setAttribute('popover', '');
        pop.setAttribute('role', 'menu');

        const addItem = (label, fn, isDanger = false) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = `dropdown-item${isDanger ? ' danger' : ''}`;
          b.setAttribute('role', 'menuitem');
          b.textContent = label;
          b.addEventListener('click', (ev) => {
            ev.stopPropagation();
            if (pop.hidePopover) pop.hidePopover();
            fn();
          });
          pop.appendChild(b);
        };

        addItem(isStarred ? '☆ Unstar' : '★ Star', () => toggleStarMessage(thread, msg.id));
        if (msg.text) {
          addItem('Copy', () => copyMessage(msg.text));
          addItem('Share (.html)', () => shareSingleNode(thread, msg));
          if (!thread.verifiable || canEditVerifiable) {
            addItem(thread.verifiable ? 'Edit (signed revision)' : 'Edit', () => startEditMessage(msg));
          }
        }
        if (!thread.verifiable) {
          addItem('Delete', () => deleteMessage(msg.id), true);
        }

        actions.append(moreBtn, pop);
      }

      // Bubble
      const bubble = document.createElement('article');
      bubble.className = 'message-bubble';
      if (msg.kind === 'decision') bubble.classList.add('is-decision');
      if (msg.kind === 'poll') bubble.classList.add('is-decision');
      if (isStarred) bubble.classList.add('is-starred');
      if (actions.childElementCount > 0) bubble.appendChild(actions);

      if (thread.verifiable && msg.author) {
        const msgAuthorFp = String(msg.author.fingerprint || '').toLowerCase();
        const isMsgOwner = Boolean(showCollabRoles && msgAuthorFp && msgAuthorFp === ownerFpLower);
        if (showCollabRoles && msgAuthorFp) {
          bubble.classList.add(isMsgOwner ? 'is-owner' : 'is-collab');
        }
        const authorLine = document.createElement('div');
        authorLine.className = 'message-author';
        authorLine.title = `Verification ID: ${msg.author.fingerprint}`;
        const authorName = document.createElement('span');
        authorName.textContent = msg.author.role
          ? `${msg.author.name} · ${msg.author.role}`
          : msg.author.name;
        authorLine.appendChild(authorName);
        if (showCollabRoles && msgAuthorFp) {
          const rolePill = document.createElement('span');
          rolePill.className = isMsgOwner ? 'role-pill-owner' : 'role-pill-collab';
          rolePill.textContent = isMsgOwner ? 'Owner' : 'Collaborator';
          authorLine.appendChild(rolePill);
        }
        bubble.appendChild(authorLine);
      }

      if (msg.kind === 'ledger' && msg.ledger) {
        const badge = document.createElement('div');
        const isOut = msg.ledger.direction === 'out';
        badge.className = `bubble-kind-badge ${isOut ? 'is-out' : 'is-in'}`;
        const sign = isOut ? '-' : '+';
        const refPart = msg.ledger.ref ? ` · ${msg.ledger.ref}` : '';
        badge.textContent = `${sign}${Number(msg.ledger.amount).toFixed(2)} ${msg.ledger.currency}${refPart}`;
        bubble.appendChild(badge);
      } else if (msg.kind === 'decision') {
        const badge = document.createElement('div');
        badge.className = 'bubble-kind-badge is-decision';
        badge.textContent = 'Agreement / Decision';
        bubble.appendChild(badge);
      } else if (msg.kind === 'poll') {
        const badge = document.createElement('div');
        badge.className = 'bubble-kind-badge is-poll';
        badge.textContent = 'Vote / Poll';
        bubble.appendChild(badge);
      }

      if (Array.isArray(msg.attachments) && msg.attachments.length > 0) {
        const inlineText = String(msg.text || '');
        const nonInlineAtts = msg.attachments.filter(
          (att) => !att.inline && !inlineText.includes(`(media:${att.id})`)
        );
        if (nonInlineAtts.length > 0) {
          const attWrap = document.createElement('div');
          attWrap.className = 'message-attachments';
          for (const att of nonInlineAtts) {
            attWrap.appendChild(createAttachmentElement(att));
          }
          bubble.appendChild(attWrap);
        }
      }

      const renderedText =
        msg.kind === 'poll' && window.ThreadsChain && window.ThreadsChain.parsePollConfig
          ? window.ThreadsChain.parsePollConfig(msg.text || '').promptText
          : msg.text;
      if (renderedText) {
        const textEl = document.createElement('div');
        textEl.className = 'message-text';
        window.ThreadsUI.renderMarkdown(textEl, renderedText);
        bubble.appendChild(textEl);
      }

      if (
        thread.verifiable &&
        msg.kind === 'poll' &&
        window.ThreadsChain &&
        window.ThreadsChain.computeVoteSummary
      ) {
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
            vBtn.addEventListener('click', () => castSignedVote(thread, msg.id, choice));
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
            optBtn.addEventListener('click', () => castSignedVote(thread, msg.id, opt.label));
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
          qBtn.addEventListener('click', () => promptSetQuorum(thread));
          metaRow.appendChild(qBtn);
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

        bubble.appendChild(votePanel);
      }

      const meta = document.createElement('div');
      meta.className = 'message-meta';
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
      fragment.appendChild(row);
    }

    el.messagesList.appendChild(fragment);
    renderSplitEditorPane(thread);

    // Automatic backlinks ("Mentioned in: ...") for [[Wiki-links]]
    const curTitleLower = getThreadDisplayTitle(thread).trim().toLowerCase();
    const rawTitleLower = String(thread.title || '').trim().toLowerCase();
    if (curTitleLower || rawTitleLower) {
      const backlinks = (state.threads || []).filter((other) => {
        if (!other || other.id === thread.id) return false;
        return (other.messages || []).some((m) => {
          if (!m || !m.text || !m.text.includes('[[')) return false;
          const matches = m.text.match(/\[\[[^\]\n]+\]\]/g) || [];
          return matches.some((tok) => {
            const inner = tok.slice(2, -2).trim().toLowerCase();
            return inner && (inner === curTitleLower || inner === rawTitleLower);
          });
        });
      });
      if (backlinks.length > 0) {
        const { h } = window.ThreadsUI;
        el.messagesList.appendChild(
          h(
            'div',
            { className: 'backlinks-bar' },
            h('span', { className: 'backlinks-label' }, 'Mentioned in:'),
            ...backlinks.map((b) =>
              h(
                'button',
                {
                  type: 'button',
                  className: 'backlink-chip',
                  onclick: () => selectThread(b.id),
                },
                getThreadDisplayTitle(b)
              )
            )
          )
        );
      }
    }

    if (scrollToBottom) {
      requestAnimationFrame(() => {
        el.messagesContainer.scrollTop = el.messagesContainer.scrollHeight;
      });
    }
  }

  function createAttachmentElement(att) {
    const holder = document.createElement('div');
    holder.className = 'attachment-item';

    window.ThreadsStorage.getMediaBlob(att.id)
      .then((blob) => {
        if (!blob) {
          holder.textContent = `[Missing attachment: ${att.name}]`;
          return;
        }
        const url = URL.createObjectURL(blob);
        renderedObjectUrls.add(url);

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
          btn.addEventListener('click', () => openLightbox(url, att.name || 'Image'));
          holder.appendChild(btn);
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

  function createActionBtn(label, svgMarkup, onClick, isDanger = false) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `msg-action-btn${isDanger ? ' danger' : ''}`;
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.innerHTML = svgMarkup;
    btn.addEventListener('click', onClick);
    return btn;
  }

  // ---------- Pending Attachments in Composer ----------
  function addPendingFiles(fileList) {
    const thread = getActiveThread();
    if (!thread) {
      showToast('Select or create a thread first');
      return;
    }
    const files = Array.from(fileList || []);
    for (const file of files) {
      if (file.size > MAX_FILE_SIZE_BYTES) {
        showToast(`"${file.name}" exceeds 50 MB limit`);
        continue;
      }
      const kind = classifyFile(file);
      const item = {
        id: createId(),
        file,
        name: file.name || `attachment-${Date.now()}`,
        mime: file.type || 'application/octet-stream',
        size: file.size,
        kind,
        previewUrl: kind === 'image' ? URL.createObjectURL(file) : null,
      };
      pendingAttachments.push(item);
    }
    renderPendingAttachments();
    updateSendButton();
    if (pendingAttachments.length > 0 && activeThreadTab !== 'messages') {
      setActiveThreadTab('messages');
    }
  }

  function renderPendingAttachments() {
    el.pendingAttachments.innerHTML = '';
    if (pendingAttachments.length === 0) {
      el.pendingAttachments.hidden = true;
      return;
    }
    el.pendingAttachments.hidden = false;

    for (const item of pendingAttachments) {
      const chip = document.createElement('div');
      chip.className = 'pending-chip';

      if (item.previewUrl) {
        const img = document.createElement('img');
        img.className = 'pending-chip-thumb';
        img.src = item.previewUrl;
        img.alt = item.name;
        chip.appendChild(img);
      } else {
        const icon = document.createElement('div');
        icon.className = 'pending-chip-icon';
        icon.innerHTML =
          '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>';
        chip.appendChild(icon);
      }

      const info = document.createElement('div');
      info.className = 'pending-chip-info';
      const name = document.createElement('span');
      name.className = 'pending-chip-name';
      name.textContent = item.name;
      const size = document.createElement('span');
      size.className = 'pending-chip-size';
      size.textContent = formatBytes(item.size);
      info.append(name, size);

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'pending-chip-remove';
      removeBtn.setAttribute('aria-label', `Remove ${item.name}`);
      removeBtn.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
      removeBtn.addEventListener('click', () => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
        pendingAttachments = pendingAttachments.filter((p) => p.id !== item.id);
        renderPendingAttachments();
        updateSendButton();
      });

      if (item.kind === 'image') {
        const blurBtn = document.createElement('button');
        blurBtn.type = 'button';
        blurBtn.className = 'pending-chip-blur';
        blurBtn.textContent = t('blurBtn');
        blurBtn.title = t('redactTitle');
        blurBtn.addEventListener('click', () => openRedactModal(item.id));
        chip.append(info, blurBtn, removeBtn);
      } else {
        chip.append(info, removeBtn);
      }
      el.pendingAttachments.appendChild(chip);
    }
  }

  // ---------- Voice Note Recording ----------
  async function startRecording() {
    const thread = getActiveThread();
    if (!thread) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      showToast('Voice recording is not supported in this browser.');
      return;
    }

    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      showToast('Microphone permission denied or unavailable.');
      return;
    }

    const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
    const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

    audioChunks = [];
    recordAction = 'cancel';
    recordStartedAt = Date.now();

    mediaRecorder = chosenMime
      ? new MediaRecorder(mediaStream, { mimeType: chosenMime })
      : new MediaRecorder(mediaStream);

    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) audioChunks.push(e.data);
    };

    mediaRecorder.onstop = async () => {
      const durationSec = Math.max(1, Math.round((Date.now() - recordStartedAt) / 1000));
      const action = recordAction;
      const mime = mediaRecorder.mimeType || chosenMime || 'audio/webm';
      const chunks = audioChunks.slice();

      cleanupRecorderUI();

      if (action === 'send' && chunks.length > 0) {
        const blob = new Blob(chunks, { type: mime });
        const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
        const attMeta = {
          id: createId(),
          name: `voice-note-${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.${ext}`,
          mime,
          size: blob.size,
          kind: 'audio',
          duration: durationSec,
        };
        await sendMessageWithAttachments('', [{ meta: attMeta, blob }]);
      }
    };

    el.composerForm.hidden = true;
    el.recordingBar.hidden = false;
    el.recordingTimer.textContent = '0:00';

    recordTimerInterval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - recordStartedAt) / 1000);
      el.recordingTimer.textContent = formatDuration(elapsed);
    }, 250);

    mediaRecorder.start();
  }

  let videoMediaRecorder = null;
  let videoMediaStream = null;
  let videoChunks = [];
  let videoRecAction = 'cancel';
  let videoRecStartTime = 0;
  let videoRecTimerInterval = null;

  function cleanupVideoRecorderUI() {
    clearInterval(videoRecTimerInterval);
    videoRecTimerInterval = null;
    if (videoMediaStream) {
      videoMediaStream.getTracks().forEach((t) => t.stop());
      videoMediaStream = null;
    }
    if (el.videoRecPreview) el.videoRecPreview.srcObject = null;
    videoMediaRecorder = null;
    videoChunks = [];
    if (el.videoRecDialog && el.videoRecDialog.open) el.videoRecDialog.close();
  }

  function stopVideoRecording(shouldSend) {
    videoRecAction = shouldSend ? 'send' : 'cancel';
    if (videoMediaRecorder && videoMediaRecorder.state !== 'inactive') {
      videoMediaRecorder.stop();
    } else {
      cleanupVideoRecorderUI();
    }
  }

  async function startVideoRecording() {
    if (videoMediaRecorder) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      if (el.videoFileInput) el.videoFileInput.click();
      return;
    }
    try {
      try {
        videoMediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { exact: 'environment' } },
          audio: true,
        });
      } catch {
        videoMediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: true,
        });
      }
      if (el.videoRecPreview) el.videoRecPreview.srcObject = videoMediaStream;
      const mimeTypes = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/mp4', 'video/webm'];
      const chosenMime = mimeTypes.find((m) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) || '';
      videoChunks = [];
      videoRecAction = 'cancel';
      videoMediaRecorder = chosenMime ? new MediaRecorder(videoMediaStream, { mimeType: chosenMime }) : new MediaRecorder(videoMediaStream);
      videoMediaRecorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) videoChunks.push(ev.data);
      };
      videoMediaRecorder.onstop = async () => {
        const action = videoRecAction;
        const mime = (videoMediaRecorder && videoMediaRecorder.mimeType) || chosenMime || 'video/webm';
        const chunks = videoChunks.slice();
        cleanupVideoRecorderUI();
        if (action !== 'send' || chunks.length === 0) return;
        const blob = new Blob(chunks, { type: mime });
        const ext = mime.includes('mp4') ? 'mp4' : 'webm';
        const file = new File([blob], `video-${Date.now()}.${ext}`, { type: mime });
        await sendMessageWithAttachments('', [{
          meta: {
            id: createId(),
            name: file.name,
            mime: file.type,
            size: file.size,
            kind: 'video',
          },
          blob: file,
        }]);
      };
      videoMediaRecorder.start();
      videoRecStartTime = Date.now();
      if (el.videoRecTimer) el.videoRecTimer.textContent = '00:00';
      videoRecTimerInterval = setInterval(() => {
        const secs = Math.floor((Date.now() - videoRecStartTime) / 1000);
        if (el.videoRecTimer) el.videoRecTimer.textContent = formatDuration(secs);
      }, 250);
      if (el.videoRecDialog) el.videoRecDialog.showModal();
    } catch {
      cleanupVideoRecorderUI();
      if (el.videoFileInput) el.videoFileInput.click();
    }
  }

  function stopRecording(shouldSend) {
    recordAction = shouldSend ? 'send' : 'cancel';
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      mediaRecorder.stop();
    } else {
      cleanupRecorderUI();
    }
  }

  function cleanupRecorderUI() {
    clearInterval(recordTimerInterval);
    recordTimerInterval = null;
    if (mediaStream) {
      mediaStream.getTracks().forEach((t) => t.stop());
      mediaStream = null;
    }
    mediaRecorder = null;
    audioChunks = [];
    el.recordingBar.hidden = true;
    el.composerForm.hidden = false;
  }

  // ---------- Thread Actions ----------
  function pruneEmptyDraftThreads(keepThreadId = null) {
    const before = state.threads.length;
    state.threads = state.threads.filter((t) => {
      if (!t || t.id === keepThreadId || t.isContact || t.isGroup) return true;
      if (state.drafts && state.drafts[t.id]) return true;
      const isEmpty = !Array.isArray(t.messages) || t.messages.length === 0;
      const isDraft = !t.listedOnBoard && !t.published && !t.sync && !t.joinedAsViewer;
      return !(isEmpty && isDraft);
    });
    return state.threads.length !== before;
  }

  function setComposerExpanded(expanded) {
    if (!el.threadView) return;
    el.threadView.classList.toggle('composer-expanded', Boolean(expanded));
    if (el.composerExpandBtn) {
      el.composerExpandBtn.setAttribute('aria-pressed', expanded ? 'true' : 'false');
      el.composerExpandBtn.title = expanded ? 'Collapse editor' : 'Expand editor';
      el.composerExpandBtn.setAttribute('aria-label', expanded ? 'Collapse editor' : 'Expand editor');
    }
    if (!expanded) setComposerPreview(false);
    if (expanded && el.messageInput) el.messageInput.focus();
    updateSendButton();
  }

  function setComposerPreview(on) {
    composerPreviewOn = Boolean(on);
    if (el.threadView) el.threadView.classList.toggle('composer-preview-on', composerPreviewOn);
    if (el.composerPreviewBtn) {
      el.composerPreviewBtn.setAttribute('aria-pressed', composerPreviewOn ? 'true' : 'false');
      el.composerPreviewBtn.title = composerPreviewOn ? 'Back to writing' : 'Preview';
    }
    if (el.composerPreview) el.composerPreview.hidden = !composerPreviewOn;
    renderComposerPreview();
  }

  function renderComposerPreview() {
    if (!composerPreviewOn || !el.composerPreview) return;
    const text = el.messageInput.value || '';
    el.composerPreview.replaceChildren();
    if (!text.trim()) {
      const empty = document.createElement('span');
      empty.className = 'composer-preview-empty';
      empty.textContent = 'Nothing to preview yet.';
      el.composerPreview.appendChild(empty);
      return;
    }
    window.ThreadsUI.renderMarkdown(el.composerPreview, text);
  }

  // Per-thread draft autosave (stored inside the local state, so Password Lock encrypts it too)
  function syncComposerDraft() {
    if (editingMessageId) return;
    const id = state.activeThreadId || null;
    if (id === draftThreadId) return;
    draftThreadId = id;
    el.messageInput.value = (id && state.drafts && state.drafts[id]) || '';
    resizeComposer();
    updateSendButton();
    renderComposerPreview();
  }

  function saveComposerDraft() {
    if (editingMessageId || !draftThreadId || draftThreadId !== state.activeThreadId) return;
    const val = el.messageInput.value || '';
    if (!state.drafts) state.drafts = {};
    const prev = state.drafts[draftThreadId] || '';
    if (val.trim()) {
      if (prev === val) return;
      state.drafts[draftThreadId] = val;
    } else {
      if (!prev) return;
      delete state.drafts[draftThreadId];
    }
    clearTimeout(draftSaveTimer);
    draftSaveTimer = setTimeout(() => persistState(), 700);
  }

  function closeSplitEditorPane() {
    splitNodeId = null;
    splitPreview = false;
    splitNewDraft = false;
    if (el.chatWorkspace) el.chatWorkspace.classList.remove('is-split');
    if (el.splitEditorPane) {
      el.splitEditorPane.hidden = true;
      el.splitEditorPane.replaceChildren();
    }
    el.messagesList.querySelectorAll('.message-row.is-split-active').forEach((r) => r.classList.remove('is-split-active'));
  }

  async function handleSplitPaneImagePaste(ev, thread, targetMsg, taEl) {
    const items = ev.clipboardData && ev.clipboardData.items ? Array.from(ev.clipboardData.items) : [];
    const imageFiles = items
      .filter((it) => it.kind === 'file' && it.type && it.type.startsWith('image/'))
      .map((it) => it.getAsFile())
      .filter(Boolean);
    if (imageFiles.length === 0) return;
    ev.preventDefault();
    if (thread.verifiable) {
      addPendingFiles(imageFiles);
      showToast('Image attached to composer — send to add a signed node');
      return;
    }
    const now = Date.now();
    let realMsg = targetMsg ? thread.messages.find((x) => x.id === targetMsg.id) : null;
    const startVal = taEl ? taEl.value : (realMsg && realMsg.text) || '';
    const selStart = taEl && typeof taEl.selectionStart === 'number' ? taEl.selectionStart : startVal.length;
    const selEnd = taEl && typeof taEl.selectionEnd === 'number' ? taEl.selectionEnd : startVal.length;
    if (!realMsg) {
      realMsg = { id: createId(), text: startVal, createdAt: now, attachments: [] };
      thread.messages.push(realMsg);
      splitNewDraft = false;
      splitNodeId = realMsg.id;
    }
    if (!Array.isArray(realMsg.attachments)) realMsg.attachments = [];
    const mdTags = [];
    for (const file of imageFiles) {
      const attId = createId();
      const ext = (file.type.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '');
      const name = file.name || `image-${Date.now()}.${ext}`;
      const meta = {
        id: attId,
        name,
        mime: file.type || 'image/png',
        size: file.size || 0,
        kind: 'image',
        inline: true,
      };
      await window.ThreadsStorage.saveMedia(meta, file);
      realMsg.attachments.push(meta);
      let dimTag = '';
      try {
        const bmp = typeof createImageBitmap === 'function' ? await createImageBitmap(file) : null;
        if (bmp && bmp.width && bmp.height) {
          const w = bmp.width;
          const h = bmp.height;
          if (bmp.close) bmp.close();
          const ratio = (w / h).toFixed(2).replace(/\.00$/, '');
          dimTag = `|${w}x${h} (${ratio}:1)`;
        }
      } catch {
        // ignore if image dimensions cannot be read
      }
      mdTags.push(`![${name.replace(/[\[\]]/g, '')}${dimTag}](media:${attId})`);
    }
    const insertText = mdTags.join('\n');
    const updatedText = `${startVal.slice(0, selStart)}${insertText}${startVal.slice(selEnd)}`;
    realMsg.text = updatedText;
    realMsg.editedAt = now;
    thread.updatedAt = now;
    if (taEl) {
      taEl.value = updatedText;
      const newPos = selStart + insertText.length;
      taEl.setSelectionRange(newPos, newPos);
    }
    await persistState();
    renderThreadList();
    updateThreadTabCounts(thread);
    renderMessages(thread, { scrollToBottom: false });
    showToast(`✓ Pasted as Markdown & added to Gallery`);
  }

  function renderSplitEditorPane(thread) {
    if (!el.chatWorkspace || !el.splitEditorPane) return;
    const isBigScreen = window.innerWidth >= 1025;
    if (!isBigScreen || !thread || activeThreadTab !== 'messages') {
      el.chatWorkspace.classList.remove('is-split');
      el.splitEditorPane.hidden = true;
      el.splitEditorPane.replaceChildren();
      return;
    }
    const displayMessages =
      thread.verifiable && window.ThreadsChain && window.ThreadsChain.resolveRevisions
        ? window.ThreadsChain.resolveRevisions(thread.messages)
        : thread.messages;
    if (!splitNewDraft && !splitNodeId && displayMessages.length > 0) {
      splitNodeId = displayMessages[displayMessages.length - 1].id;
    }
    const activeMsg = !splitNewDraft && splitNodeId ? displayMessages.find((m) => m.id === splitNodeId) : null;
    if (!activeMsg) {
      // Empty thread or "+ New Node" draft on big screen: show ready-to-write Editor pane immediately
      const isReadOnlyThread = Boolean(thread.sync && thread.sync.readOnly);
      el.chatWorkspace.classList.add('is-split');
      el.splitEditorPane.hidden = false;
      el.splitEditorPane.replaceChildren();
      el.messagesList.querySelectorAll('.message-row.is-split-active').forEach((r) => r.classList.remove('is-split-active'));
      const card = document.createElement('article');
      card.className = 'docs-page-card';
      if (!isReadOnlyThread) {
        const bar = document.createElement('div');
        bar.className = 'docs-inline-bar';
        const helpBtn = document.createElement('button');
        helpBtn.type = 'button';
        helpBtn.className = 'composer-tool-btn';
        helpBtn.setAttribute('popovertarget', 'composer-help-pop');
        helpBtn.setAttribute('aria-label', 'Formatting help');
        helpBtn.title = 'Formatting help';
        helpBtn.innerHTML =
          '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>';
        bar.appendChild(helpBtn);

        const ta = document.createElement('textarea');
        ta.className = 'docs-inline-editor';
        ta.setAttribute('translate', 'no');
        ta.placeholder = displayMessages.length > 0
          ? 'Start writing a new node, or paste an image... (Markdown, $math$, ```mermaid, Quiz:)'
          : 'Start writing your first node... (Markdown, $math$, ```mermaid, Quiz:)';
        if (!thread.verifiable) {
          ta.addEventListener('paste', (ev) => handleSplitPaneImagePaste(ev, thread, null, ta));
          ta.addEventListener('input', () => {
            if (!ta.value) return;
            const now = Date.now();
            const firstMsg = { id: createId(), text: ta.value, createdAt: now, attachments: [] };
            thread.messages.push(firstMsg);
            thread.updatedAt = now;
            if (thread.autoTitle) {
              const firstLine = ta.value.trim().split('\n')[0].replace(/^#+\s*/, '').trim();
              if (firstLine) {
                thread.title = firstLine.length > 42 ? `${firstLine.slice(0, 42).trim()}…` : firstLine;
                thread.autoTitle = false;
              }
            }
            splitNewDraft = false;
            splitNodeId = firstMsg.id;
            persistState();
            renderThreadList();
            renderMessages(thread, { scrollToBottom: true });
          });
        } else {
          ta.addEventListener('paste', (ev) => handleSplitPaneImagePaste(ev, thread, null, ta));
          const saveBtn = document.createElement('button');
          saveBtn.type = 'button';
          saveBtn.className = 'btn btn-primary small-btn';
          saveBtn.textContent = 'Save Node';
          saveBtn.hidden = true;
          ta.addEventListener('input', () => { saveBtn.hidden = !ta.value.trim(); });
          saveBtn.addEventListener('click', async () => {
            const val = ta.value.trim();
            if (!val) return;
            splitNewDraft = false;
            await sendMessageWithAttachments(val, []);
          });
          bar.appendChild(saveBtn);
        }
        card.appendChild(bar);
        card.appendChild(ta);
        requestAnimationFrame(() => ta.focus());
      }
      el.splitEditorPane.appendChild(card);
      return;
    }
    const myFpLower = (signingIdentity && signingIdentity.fingerprint ? signingIdentity.fingerprint : '').toLowerCase();
    const ownerFpLower = (
      thread.ownerFp ||
      (displayMessages[0] && displayMessages[0].author && displayMessages[0].author.fingerprint) ||
      ''
    ).toLowerCase();
    const isReadOnlyThread = Boolean(thread.sync && thread.sync.readOnly);
    const canEdit =
      !thread.verifiable ||
      (!isReadOnlyThread && (thread.collabMode === 'edit' || (myFpLower && ownerFpLower && myFpLower === ownerFpLower)));

    el.chatWorkspace.classList.add('is-split');
    el.splitEditorPane.hidden = false;
    el.splitEditorPane.replaceChildren();
    el.messagesList.querySelectorAll('.message-row').forEach((r) => {
      r.classList.toggle('is-split-active', r.dataset.messageId === splitNodeId);
    });

    const card = document.createElement('article');
    card.className = 'docs-page-card';

    const bar = document.createElement('div');
    bar.className = 'docs-inline-bar';

    let saveRevBtn = null;
    if (canEdit) {
      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'docs-inline-pill';
      prevBtn.setAttribute('aria-pressed', splitPreview ? 'true' : 'false');
      prevBtn.textContent = splitPreview ? 'Write' : 'Preview';
      prevBtn.addEventListener('click', () => {
        splitPreview = !splitPreview;
        renderSplitEditorPane(thread);
      });
      bar.appendChild(prevBtn);

      const helpBtn = document.createElement('button');
      helpBtn.type = 'button';
      helpBtn.className = 'composer-tool-btn';
      helpBtn.setAttribute('popovertarget', 'composer-help-pop');
      helpBtn.setAttribute('aria-label', 'Formatting help');
      helpBtn.title = 'Formatting help';
      helpBtn.innerHTML =
        '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>';
      bar.appendChild(helpBtn);

      if (thread.verifiable) {
        saveRevBtn = document.createElement('button');
        saveRevBtn.type = 'button';
        saveRevBtn.className = 'btn btn-primary small-btn';
        saveRevBtn.textContent = 'Save Revision';
        saveRevBtn.hidden = true;
        bar.appendChild(saveRevBtn);
      }
    }

    if (bar.childElementCount > 0) card.appendChild(bar);

    if (Array.isArray(activeMsg.attachments) && activeMsg.attachments.length > 0) {
      const inlineText = String(activeMsg.text || '');
      const nonInlineAtts = activeMsg.attachments.filter(
        (att) => !att.inline && !inlineText.includes(`(media:${att.id})`)
      );
      if (nonInlineAtts.length > 0) {
        const attWrap = document.createElement('div');
        attWrap.className = 'message-attachments';
        for (const att of nonInlineAtts) {
          attWrap.appendChild(createAttachmentElement(att));
        }
        card.appendChild(attWrap);
      }
    }

    if (canEdit && !splitPreview) {
      const ta = document.createElement('textarea');
      ta.className = 'docs-inline-editor';
      ta.setAttribute('translate', 'no');
      ta.value = activeMsg.text || '';
      ta.placeholder = 'Write here, or paste an image... (Markdown, $math$, ```mermaid, Quiz:)';
      ta.addEventListener('paste', (ev) => handleSplitPaneImagePaste(ev, thread, activeMsg, ta));
      ta.addEventListener('input', () => {
        if (!thread.verifiable) {
          const realMsg = thread.messages.find((x) => x.id === activeMsg.id);
          if (!realMsg) return;
          realMsg.text = ta.value;
          realMsg.editedAt = Date.now();
          thread.updatedAt = realMsg.editedAt;
          const bubbleText = el.messagesList.querySelector(
            `.message-row[data-message-id="${CSS.escape(activeMsg.id)}"] .message-text`
          );
          if (bubbleText) {
            bubbleText.replaceChildren();
            window.ThreadsUI.renderMarkdown(bubbleText, ta.value);
          }
          clearTimeout(docsAutoSaveTimer);
          docsAutoSaveTimer = setTimeout(() => {
            persistState();
            renderThreadList();
          }, 400);
        } else if (saveRevBtn) {
          saveRevBtn.hidden = ta.value === (activeMsg.text || '');
        }
      });
      if (saveRevBtn) {
        saveRevBtn.addEventListener('click', async () => {
          const revCheck = await checkBrowseListingEditable(thread, activeMsg.id);
          if (revCheck.locked) {
            showToast('Announcement can only be edited while it is open');
            return;
          }
          const ident = await ensureIdentity();
          const revNode = await window.ThreadsChain.createSignedNode({
            thread,
            identity: ident,
            text: ta.value,
            kind: 'revision',
            revises: activeMsg.id,
            id: createId(),
          });
          thread.messages.push(revNode);
          thread.updatedAt = revNode.createdAt;
          await persistState();
          if (thread.sync) syncPushThread(thread);
          const syncedBrowse = await updateBrowseListingFromRevision(thread, activeMsg.id, ta.value, revCheck.existing);
          renderThreadList();
          renderMessages(thread, { scrollToBottom: false });
          renderSplitEditorPane(thread);
          showToast(syncedBrowse.updated ? '✓ Signed revision saved & Browse card updated' : '✓ Signed revision saved');
        });
      }
      card.appendChild(ta);
      requestAnimationFrame(() => ta.focus());
    } else if (activeMsg.text) {
      const textEl = document.createElement('div');
      textEl.className = 'message-text';
      textEl.setAttribute('translate', 'no');
      window.ThreadsUI.renderMarkdown(textEl, activeMsg.text);
      card.appendChild(textEl);
    }

    el.splitEditorPane.appendChild(card);
  }

  function selectThread(threadId) {
    filterStarredOnly = false;
    activeTagFilter = '';
    closeSplitEditorPane();
    setComposerExpanded(false);
    pruneEmptyDraftThreads(threadId);
    cancelEdit();
    clearPendingAttachments();
    if (mediaRecorder) stopRecording(false);
    activeThreadTab = 'messages';
    fundTabFilter = 'all';
    fundTabHighlightRef = '';
    fundGoalEditing = false;
    fundClaimFormOpen = false;
    state.activeThreadId = threadId;
    const chosen = getActiveThread();
    if (chosen && chosen.unreadCount) {
      chosen.unreadCount = 0;
      updateDocumentTitleUnread();
    }
    persistState();
    el.app.setAttribute('data-view', 'chat');
    const targetHash = `#/thread/${encodeURIComponent(threadId)}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    renderThreadList();
    renderActiveThread({ scrollToBottom: true });
    if (window.innerWidth > 768 && window.innerWidth < 1025) {
      el.messageInput.focus();
    }
  }

  async function createThread(title, color, verifiable = false, template = null, draftLang = '') {
    const now = Date.now();
    const threadId = createId();
    const isListingTpl = Boolean(
      template &&
      (template.id === 'skills' ||
        template.id === 'aid' ||
        template.id === 'donation' ||
        template.id === 'family_essentials' ||
        template.id === 'club' ||
        template.id === 'other' ||
        template.id === 'intro')
    );
    const listingCat = isListingTpl
      ? template.id === 'skills'
        ? 'skills'
        : template.id === 'intro'
          ? 'intro'
          : template.id === 'family_essentials'
            ? 'family_essentials'
            : template.id === 'donation'
              ? 'funds'
              : template.id === 'club'
                ? 'club'
                : template.id === 'other'
                  ? 'other'
                  : 'equipment'
      : '';
    const preListingId = isListingTpl ? `${threadId.slice(0, 8)}-${now.toString(36).slice(-4)}` : '';
    const initialTitle = isListingTpl
      ? listingCat === 'skills'
        ? `service/sell ${preListingId}`
        : listingCat === 'intro'
          ? `intro ${preListingId}`
          : listingCat === 'club'
            ? `club ${preListingId}`
            : listingCat === 'other'
              ? `other ${preListingId}`
              : `donation ${preListingId}`
      : title.trim();

    const thread = {
      id: threadId,
      title: initialTitle,
      color: color || COLORS[0],
      pinned: false,
      verifiable: Boolean(verifiable),
      ...(isListingTpl
        ? {
          listingCategory: listingCat,
          listingId: preListingId,
          listedOnBoard: false,
        }
        : {}),
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    if (thread.verifiable) {
      await ensureIdentity();
      thread.genesisHash = await window.ThreadsChain.computeGenesisHash(thread);
      thread.anchors = [];
    }
    state.threads.unshift(thread);
    state.activeThreadId = thread.id;
    activeThreadTab = 'messages';
    await persistState();
    el.app.setAttribute('data-view', 'chat');
    const targetHash = `#/thread/${encodeURIComponent(thread.id)}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    renderThreadList();
    renderActiveThread({ scrollToBottom: true });

    if (template && template.starterDraft) {
      if (thread.verifiable && template.starterKind) {
        setComposerKind(template.starterKind);
      }
      const isAr =
        draftLang === 'ar' ||
        (draftLang !== 'en' && window.ThreadsI18n && window.ThreadsI18n.getLang() === 'ar');
      el.messageInput.value = (isAr && template.starterDraftAr) || template.starterDraft;
      el.messageInput.dir = isAr ? 'rtl' : 'auto';
      resizeComposer();
      updateSendButton();
      const tplLabel = (isAr && template.nameAr) || t(`tpl_${template.id}_name`) || template.name;
      showToast(isAr ? `تم تجهيز "${tplLabel}" — املأ الحقول واضغط إرسال` : `"${tplLabel}" initialized — edit & send`);
    }
    el.messageInput.focus();
  }

  async function createInstantPrivateThread() {
    closeDropdowns();
    const color = COLORS[state.threads.length % COLORS.length];
    const now = Date.now();
    const threadId = createId();
    const thread = {
      id: threadId,
      title: `Thread ${threadId.slice(0, 6)}`,
      autoTitle: false,
      color,
      pinned: false,
      verifiable: false,
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    state.threads.unshift(thread);
    state.activeThreadId = thread.id;
    closeSplitEditorPane();
    activeThreadTab = 'messages';
    await persistState();
    el.app.setAttribute('data-view', 'chat');
    const targetHash = `#/thread/${encodeURIComponent(thread.id)}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    renderThreadList();
    renderActiveThread({ scrollToBottom: true });
    if (window.innerWidth < 1025) {
      el.messageInput.focus();
    }
  }

  function renameActiveThread(newTitle, newColor) {
    const thread = getActiveThread();
    if (!thread) return;
    if (thread.isContact) {
      thread.contactMeta = { ...(thread.contactMeta || {}), name: newTitle.trim() };
    } else {
      thread.title = newTitle.trim();
      thread.autoTitle = false;
    }
    thread.color = newColor || thread.color;
    persistState();
    render();
    showToast('Thread updated');
  }

  function togglePinActiveThread() {
    const thread = getActiveThread();
    if (!thread) return;
    thread.pinned = !thread.pinned;
    persistState();
    render();
    showToast(thread.pinned ? 'Thread pinned' : 'Thread unpinned');
  }

  async function openOrCreateContactThread(targetFp, targetName = 'Contact', { prefill = '' } = {}) {
    const normFp = String(targetFp || '').trim().toLowerCase();
    if (!/^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/.test(normFp)) {
      showToast('Invalid Public ID.');
      return null;
    }
    const ident = await ensureIdentity();
    if (ident && String(ident.fingerprint || '').toLowerCase() === normFp) {
      showToast('That is your own device Public ID.');
      return null;
    }
    let contactThread = (state.threads || []).find(
      (th) =>
        th &&
        th.isContact &&
        !th.isGroup &&
        th.contactMeta &&
        String(th.contactMeta.publicId || '').trim().toLowerCase() === normFp
    );
    if (!contactThread) {
      const now = Date.now();
      const safeName = String(targetName || normFp).trim().slice(0, 60) || normFp;
      contactThread = {
        id: createId(),
        title: safeName,
        color: COLORS[state.threads.length % COLORS.length],
        pinned: false,
        verifiable: true,
        isContact: true,
        contactInvitePending: true,
        contactMeta: { name: safeName, publicId: normFp },
        createdAt: now,
        updatedAt: now,
        messages: [],
        anchors: [],
      };
      contactThread.genesisHash = await window.ThreadsChain.computeGenesisHash(contactThread);
      state.threads.unshift(contactThread);
      await persistState();
    }
    selectThread(contactThread.id);
    if (prefill && el.messageInput && !el.messageInput.value.trim()) {
      el.messageInput.value = prefill;
      resizeComposer();
      updateSendButton();
      requestAnimationFrame(() => el.messageInput.focus());
    }
    return contactThread;
  }

  async function openVouchersPickerDialog(thread) {
    if (!el.vouchersPickerDialog || !el.vouchersPickerList) return;
    el.vouchersPickerList.textContent = 'Loading trusted vouchers…';
    el.vouchersPickerDialog.showModal();
    try {
      const res = await fetch(`./vouchers.json?_=${Date.now()}`, { cache: 'no-store' });
      const data = res.ok ? await res.json() : { vouchers: [] };
      const vouchers = Array.isArray(data && data.vouchers) ? data.vouchers : [];
      el.vouchersPickerList.innerHTML = '';
      if (vouchers.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'modal-desc';
        empty.textContent = 'No registered vouchers found yet. Share your Vouch Invite Link directly with a trusted local coordinator or NGO.';
        el.vouchersPickerList.appendChild(empty);
        return;
      }
      for (const v of vouchers) {
        if (!v) continue;
        const fps = Array.isArray(v.devices)
          ? v.devices.map((d) => d && d.fingerprint).filter(Boolean)
          : Array.isArray(v.fingerprints)
            ? v.fingerprints
            : v.fingerprint
              ? [v.fingerprint]
              : [];
        const firstFp = String(fps[0] || '').trim().toLowerCase();
        if (!firstFp) continue;
        const name = String(v.knownAs || v.legalName || firstFp);
        const card = document.createElement('div');
        card.className = 'voucher-picker-card';
        const info = document.createElement('div');
        info.className = 'voucher-picker-info';
        const nameEl = document.createElement('div');
        nameEl.className = 'voucher-picker-name';
        nameEl.textContent = name;
        const metaEl = document.createElement('div');
        metaEl.className = 'voucher-picker-meta';
        metaEl.textContent = [v.role, v.region, firstFp].filter(Boolean).join(' · ');
        info.append(nameEl, metaEl);
        const msgBtn = document.createElement('button');
        msgBtn.type = 'button';
        msgBtn.className = 'btn btn-primary small-btn';
        msgBtn.textContent = 'Message Voucher';
        msgBtn.addEventListener('click', async () => {
          const relayUrl = getEffectiveRelayUrl();
          let inviteLink = '';
          if (relayUrl && window.ThreadsSync && thread.verifiable) {
            try {
              await window.ThreadsSync.ensureThreadSyncMeta(thread, relayUrl);
              await window.ThreadsSync.pushThread(thread);
              const baseAppUrl = `${window.location.origin}${window.location.pathname}`;
              const rawLink = window.ThreadsSync.createLiveActionLink(baseAppUrl, thread, { includeWrite: true });
              if (rawLink) inviteLink = `${rawLink}&vouch=1`;
            } catch {
              inviteLink = '';
            }
          }
          const prefill =
            `Assalamu Alaikum ${name}, could you please verify and vouch for our request "${getThreadDisplayTitle(thread)}"?` +
            (inviteLink ? `\n\nReview & Vouch Link:\n${inviteLink}` : '');
          el.vouchersPickerDialog.close();
          await openOrCreateContactThread(firstFp, name, { prefill });
        });
        card.append(info, msgBtn);
        el.vouchersPickerList.appendChild(card);
      }
    } catch {
      el.vouchersPickerList.textContent = 'Could not load vouchers.json right now.';
    }
  }

  async function advanceBrowseListingStatus(thread, nextStatus) {
    if (!thread || !thread.listedOnBoard || !thread.listingId || !thread.deleteToken) return false;
    if (thread.sync && thread.sync.readOnly) return false;
    const isClub = thread.listingCategory === 'club';
    const boardKind = isClub ? 'circles' : 'requests';
    let claimedBy = thread.claimedBy || '';

    if (nextStatus === 'in_progress') {
      const donorInput = window.prompt('Donor or coordinator name (optional):', claimedBy);
      if (donorInput === null) return false;
      claimedBy = donorInput.trim();
      const ok = window.confirm(
        'Mark this listing as In Progress? Node #1 will be locked and the listing will stay public for audit transparency.'
      );
      if (!ok) return false;
    } else if (nextStatus === 'delivered') {
      const ok = window.confirm(
        'Mark this listing as Delivered? Make sure handover photos or receipts are posted. This is permanent.'
      );
      if (!ok) return false;
    }

    const relayUrl = getEffectiveRelayUrl();
    const today = new Date().toISOString().slice(0, 10);
    const labelText =
      nextStatus === 'delivered'
        ? 'Marked Delivered — handover complete'
        : `Claimed & In Progress${claimedBy ? ` (${claimedBy})` : ''}`;

    try {
      const existingCheck = await checkBrowseListingEditable(thread, (thread.messages[0] && thread.messages[0].id) || '');
      const baseItem = existingCheck.existing || { id: thread.listingId, category: thread.listingCategory };
      const ident = await ensureIdentity();
      const nodeText =
        nextStatus === 'delivered'
          ? `✅ Listing marked Delivered — handover complete.`
          : `📦 Listing marked In Progress${claimedBy ? ` (Donor/Coordinator: ${claimedBy})` : ''}.`;
      const node = await window.ThreadsChain.createSignedNode({
        thread,
        identity: ident,
        text: nodeText,
        attachments: [],
        kind: 'decision',
        ledger: null,
        id: createId(),
      });
      const updatedMilestones = [
        ...(Array.isArray(baseItem.milestones) ? baseItem.milestones : []),
        { date: today, labelEn: labelText },
      ];
      const updatedItem = {
        ...baseItem,
        id: thread.listingId,
        status: nextStatus,
        ...(claimedBy ? { claimedBy } : {}),
        milestones: updatedMilestones,
        tipHash: node.nodeHash,
        ...(nextStatus === 'delivered' ? { deliveredAt: Date.now() } : {}),
      };

      if (relayUrl) {
        const res = await fetch(`${relayUrl.replace(/\/+$/, '')}/board/${boardKind}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ item: updatedItem, deleteToken: thread.deleteToken }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          showToast(err.error || `Could not update status (${res.status})`, 4500);
          return false;
        }
      }

      thread.messages.push(node);
      thread.updatedAt = node.createdAt;
      thread.listingStatus = nextStatus;
      if (claimedBy) thread.claimedBy = claimedBy;
      await persistState();

      if (!isClub) {
        try {
          const BOARD_KEY = 'threads_board_local_v1';
          const raw = localStorage.getItem(BOARD_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && Array.isArray(parsed.requests)) {
              parsed.requests = parsed.requests.map((r) => (r && r.id === thread.listingId ? updatedItem : r));
              localStorage.setItem(BOARD_KEY, JSON.stringify(parsed));
            }
          }
        } catch {
          // ignore
        }
      }

      if (thread.sync && !thread.sync.readOnly) syncPushThread(thread);
      renderActiveThread({ scrollToBottom: true });
      showToast(nextStatus === 'delivered' ? '✓ Marked Delivered!' : '✓ Status updated to In Progress');
      return true;
    } catch (err) {
      showToast((err && err.message) || 'Could not update listing status.');
      return false;
    }
  }

  async function unlistBrowseListing(thread, { skipConfirm = false } = {}) {
    if (!thread || !thread.listingId || !thread.deleteToken) return false;
    if (!skipConfirm) {
      const ok = window.confirm(`Unlist "${thread.title}" from the public Browse page?`);
      if (!ok) return false;
    }
    const relayUrl = getEffectiveRelayUrl();
    const boardKind = thread.listingCategory === 'club' ? 'circles' : 'requests';
    if (relayUrl) {
      try {
        const res = await fetch(`${relayUrl.replace(/\/+$/, '')}/board/${boardKind}/delete`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: thread.listingId, deleteToken: thread.deleteToken }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || `Unlist failed (${res.status})`);
        }
      } catch (err) {
        if (!skipConfirm) {
          showToast((err && err.message) || 'Could not unlist from Browse');
          return false;
        }
      }
    }
    try {
      const BOARD_KEY = 'threads_board_local_v1';
      const raw = localStorage.getItem(BOARD_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.requests)) {
          parsed.requests = parsed.requests.filter((r) => r && r.id !== thread.listingId);
          localStorage.setItem(BOARD_KEY, JSON.stringify(parsed));
        }
      }
    } catch {
      // ignore
    }
    thread.listedOnBoard = false;
    await persistState();
    render();
    if (!skipConfirm) {
      showToast('✓ Listing removed from Browse.');
    }
    return true;
  }

  async function deleteActiveThread() {
    const thread = getActiveThread();
    if (!thread) return;
    const extraWarn =
      thread.listedOnBoard && thread.deleteToken
        ? ' This will also remove the public listing from Browse.'
        : '';
    const confirmed = window.confirm(
      `Delete "${thread.title}" and its ${thread.messages.length} message(s)?${extraWarn} This cannot be undone.`
    );
    if (!confirmed) return;

    if (thread.listedOnBoard && thread.deleteToken) {
      await unlistBrowseListing(thread, { skipConfirm: true });
    }

    const mediaIds = [];
    for (const m of thread.messages) {
      for (const a of m.attachments || []) {
        mediaIds.push(a.id);
      }
    }
    await window.ThreadsStorage.deleteMediaBatch(mediaIds);

    state.threads = state.threads.filter((t) => t.id !== thread.id);
    const next = getSortedFilteredThreads()[0];
    state.activeThreadId = next ? next.id : null;
    cancelEdit();
    clearPendingAttachments();
    await persistState();
    render();
    showToast('Thread deleted');
  }

  function exportActiveThreadMarkdown() {
    const thread = getActiveThread();
    if (!thread) return;
    const lines = [`# ${thread.title}`, ''];
    for (let msgIdx = 0; msgIdx < thread.messages.length; msgIdx += 1) {
      const msg = thread.messages[msgIdx];
      const stamp = new Date(msg.createdAt).toLocaleString();
      lines.push(`**${stamp}**${msg.editedAt ? ' *(edited)*' : ''}`);
      if (msg.text) lines.push(msg.text);
      for (const a of msg.attachments || []) {
        lines.push(`- [Attachment: ${a.name} (${formatBytes(a.size)})]`);
      }
      lines.push('');
    }
    const slug = thread.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'thread';
    downloadFile(`${slug}.md`, lines.join('\n'), 'text/markdown;charset=utf-8');
    showToast('Exported as Markdown');
  }

  // ---------- Message Actions ----------
  function setComposerKind(kind) {
    composerKind = kind === 'ledger' || kind === 'decision' || kind === 'poll' ? kind : 'message';
    for (const pill of el.entryPills) {
      const isAct = pill.dataset.kind === composerKind;
      pill.classList.toggle('is-active', isAct);
      pill.setAttribute('aria-checked', String(isAct));
    }
    el.ledgerFields.hidden = composerKind !== 'ledger';
    if (el.pollFields) el.pollFields.hidden = composerKind !== 'poll';
    if (composerKind === 'decision') {
      el.messageInput.placeholder = t('composerDecisionPlaceholder');
    } else if (composerKind === 'ledger') {
      el.messageInput.placeholder = t('composerLedgerPlaceholder');
    } else if (composerKind === 'poll') {
      el.messageInput.placeholder = 'Write the motion or question to vote on...';
    } else {
      el.messageInput.placeholder = t('composerPlaceholder');
    }
    updateSendButton();
  }

  function setLedgerDirection(dir) {
    ledgerDirection = dir === 'out' ? 'out' : 'in';
    el.ledgerDirIn.classList.toggle('is-active', ledgerDirection === 'in');
    el.ledgerDirOut.classList.toggle('is-active', ledgerDirection === 'out');
  }

  async function sendMessageWithAttachments(text, attachmentEntries, options = {}) {
    const thread = getActiveThread();
    if (!thread) return;
    if (isThreadBlocked(thread)) {
      showToast('Unblock this contact first to send messages.');
      return;
    }

    // Read-only public thread viewers route messages to the creator's private Donor Inbox
    // so trolls can never bloat the immutable public hash chain!
    if (thread.verifiable && thread.sync && thread.sync.readOnly) {
      const cleanText = String(text || '').trim();
      if (!cleanText) return;
      const identity = await ensureIdentity();
      try {
        await window.ThreadsSync.sendInboxInquiry(thread, {
          senderName: identity.displayName || 'Donor',
          senderFp: identity.fingerprint || '',
          text: cleanText,
          createdAt: Date.now(),
        });
        thread.participated = true;
        thread.joinedAsViewer = false;
        await persistState();
        renderThreadList();
        showToast('✓ Sent privately to the creator\'s Donor Inbox (public chain stays clean)!', 5000);
      } catch (err) {
        showToast((err && err.message) || 'Could not send inquiry');
      }
      return;
    }

    const savedMeta = [];
    for (const entry of attachmentEntries) {
      if (thread.verifiable) {
        entry.meta.sha256 = await window.ThreadsCrypto.sha256BlobHex(entry.blob);
      }
      await window.ThreadsStorage.saveMedia(entry.meta, entry.blob);
      savedMeta.push(entry.meta);
    }

    if (thread.verifiable) {
      const identity = await ensureIdentity();
      if (!identity.nameConfirmed && (!identity.displayName || identity.displayName === 'Me')) {
        const extractedName = parseLabeledField(text, [
          /^School\s*\/\s*Organization[^:]*:\s*(.+)$/i,
          /^Seller\s*\/\s*Teacher[^:]*:\s*(.+)$/i,
          /^Circle\s*\/\s*Cooperative[^:]*:\s*(.+)$/i,
          /^(?:Your\s+)?Name[^:]*:\s*(.+)$/i,
        ]);
        if (extractedName) {
          identity.displayName = extractedName.slice(0, 40);
          identity.nameConfirmed = true;
          signingIdentity = identity;
          await window.ThreadsStorage.saveIdentity(signingIdentity);
        }
      }
      const node = await window.ThreadsChain.createSignedNode({
        thread,
        identity,
        text,
        attachments: savedMeta,
        kind: options.kind || 'message',
        ledger: options.ledger || null,
        id: createId(),
      });
      thread.messages.push(node);
      splitNewDraft = false;
      splitNodeId = node.id;
      thread.updatedAt = node.createdAt;
      thread.participated = true;
      thread.joinedAsViewer = false;
    } else {
      const now = Date.now();
      const newMsg = {
        id: createId(),
        text,
        createdAt: now,
        ...(savedMeta.length > 0 ? { attachments: savedMeta } : {}),
      };
      thread.messages.push(newMsg);
      splitNewDraft = false;
      splitNodeId = newMsg.id;
      if (thread.autoTitle) {
        const firstLine = (text || '').split(/\r?\n/)[0].trim();
        if (firstLine) {
          thread.title = firstLine.length > 42 ? `${firstLine.slice(0, 42).trim()}…` : firstLine;
          thread.autoTitle = false;
        }
      }
      thread.updatedAt = now;
    }
    await persistState();
    if (thread.verifiable && thread.listingCategory && !thread.listedOnBoard && !thread.pendingIntroItem) {
      await autoListThreadOnBrowseBoard(thread, text);
    } else if ((thread.isContact || thread.isGroup) && thread.contactInvitePending) {
      await deliverContactInvite(thread);
    } else if (thread.verifiable && thread.sync) {
      syncPushThread(thread);
    }

    // Auto-update the thread's live GitHub Pages webpage whenever a new node is appended
    if (thread.published && publishConfig && publishConfig.token && window.ThreadsPublish) {
      const rec = getPublishedRecord(thread.id);
      if (rec && rec.mode === 'public') {
        window.ThreadsPublish.publishThread(publishConfig, thread, { mode: 'public', passphrase: null })
          .then(async ({ config }) => {
            publishConfig = config;
            await window.ThreadsStorage.savePublishConfig(publishConfig);
          })
          .catch(() => { });
      }
    }

    renderThreadList();
    renderActiveThread({ scrollToBottom: true });
  }

  function parseLabeledField(text, patterns) {
    const lines = String(text || '').split(/\r?\n/);
    for (const line of lines) {
      for (const re of patterns) {
        const m = line.match(re);
        if (m && m[1] && m[1].trim()) return m[1].trim();
      }
    }
    return '';
  }

  function loadTrustedVouchers() {
    return window.ThreadsUI.loadTrustedVouchers();
  }

  async function findTrustedVoucher(fingerprint) {
    const norm = String(fingerprint || '').trim().toUpperCase();
    if (!norm) return null;
    const list = await loadTrustedVouchers();
    return (
      list.find((v) => {
        if (!v) return false;
        const fps = Array.isArray(v.devices)
          ? v.devices.map((d) => d && d.fingerprint).filter(Boolean)
          : Array.isArray(v.fingerprints)
            ? v.fingerprints
            : v.fingerprint
              ? [v.fingerprint]
              : [];
        return fps.some((f) => String(f || '').trim().toUpperCase() === norm);
      }) || null
    );
  }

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

  function parseBrowseListingFields(text, fallbackTitle, locationOverride = '') {
    const nameVal =
      parseLabeledField(text, [
        /^Family Code[^:]*:\s*(.+)$/i,
        /^رمز الأسرة[^:]*:\s*(.+)$/i,
        /^Seller\s*\/\s*Teacher[^:]*:\s*(.+)$/i,
        /^اسم البائع[^:]*:\s*(.+)$/i,
        /^School\s*\/\s*Organization[^:]*:\s*(.+)$/i,
        /^اسم المدرسة[^:]*:\s*(.+)$/i,
        /^Club\s*\/\s*Group[^:]*:\s*(.+)$/i,
        /^اسم النادي[^:]*:\s*(.+)$/i,
        /^Title\s*\/\s*Topic[^:]*:\s*(.+)$/i,
        /^العنوان[^:]*:\s*(.+)$/i,
        /^Circle\s*\/\s*Cooperative[^:]*:\s*(.+)$/i,
      ]) || fallbackTitle;
    const locVal =
      (locationOverride || '').trim() ||
      parseLabeledField(text, [/^City\s*\/\s*Area[^:]*:\s*(.+)$/i, /^المدينة[^:]*:\s*(.+)$/i, /^الموقع[^:]*:\s*(.+)$/i, /^Location[^:]*:\s*(.+)$/i]) ||
      'Local / Online';
    const needVal =
      parseLabeledField(text, [
        /^Household[^:]*:\s*(.+)$/i,
        /^الاحتياجات الشهرية[^:]*:\s*(.+)$/i,
        /^Service or Product[^:]*:\s*(.+)$/i,
        /^الخدمة أو المنتج[^:]*:\s*(.+)$/i,
        /^Equipment Requested[^:]*:\s*(.+)$/i,
        /^المعدات المطلوبة[^:]*:\s*(.+)$/i,
        /^Topic\s*\/\s*Activity[^:]*:\s*(.+)$/i,
        /^المجال[^:]*:\s*(.+)$/i,
        /^Details[^:]*:\s*(.+)$/i,
        /^التفاصيل[^:]*:\s*(.+)$/i,
        /^Goal[^:]*:\s*(.+)$/i,
        /^الهدف[^:]*:\s*(.+)$/i,
      ]) || nameVal;
    const priceVal = parseLabeledField(text, [/^Price[^:]*:\s*(.+)$/i, /^السعر[^:]*:\s*(.+)$/i]);
    const voucherVal =
      parseLabeledField(text, [
        /^Trusted Female Voucher[^:]*:\s*(.+)$/i,
        /^الجهة الضامنة[^:]*:\s*(.+)$/i,
        /^Local Voucher[^:]*:\s*(.+)$/i,
      ]) ||
      'Pending local voucher sign-off';
    const rawSocialUrl = parseLabeledField(text, [
      /^School Social[^:]*:\s*(.+)$/i,
      /^رابط صفحة المدرسة[^:]*:\s*(.+)$/i,
      /^رابط فيديو من داخل المدرسة[^:]*:\s*(.+)$/i,
    ]);
    const rawVillageUrl = parseLabeledField(text, [
      /^Village\s*\/\s*Town[^:]*:\s*(.+)$/i,
      /^رابط مجموعة القرية[^:]*:\s*(.+)$/i,
    ]);
    const socialVideoUrl = /^https?:\/\/\S+$/i.test(rawSocialUrl) ? rawSocialUrl : '';
    const villageGroupUrl = /^https?:\/\/\S+$/i.test(rawVillageUrl) ? rawVillageUrl : '';
    return { nameVal, locVal, needVal, priceVal, voucherVal, socialVideoUrl, villageGroupUrl };
  }

  async function castSignedVote(thread, motionId, choice) {
    if (!thread || !thread.verifiable || thread.sealed || (thread.sync && thread.sync.readOnly)) return;
    const cleanChoice = String(choice || '').trim().slice(0, 60);
    if (!cleanChoice) return;
    try {
      const ident = await ensureIdentity();
      const node = await window.ThreadsChain.createSignedNode({
        thread,
        identity: ident,
        kind: 'vote',
        text: `VOTE:${cleanChoice}`,
        revises: motionId,
        attachments: [],
        ledger: null,
        id: createId(),
      });
      thread.messages.push(node);
      thread.updatedAt = node.createdAt;
      await persistState();
      if (thread.sync && !thread.sync.readOnly) syncPushThread(thread);
      renderMessages(thread, { scrollToBottom: false });
      showToast(`✓ Signed vote recorded: ${cleanChoice}`);
    } catch (err) {
      showToast((err && err.message) || 'Could not record vote.');
    }
  }

  async function promptSetQuorum(thread) {
    if (!thread || !thread.verifiable || thread.sealed || (thread.sync && thread.sync.readOnly)) return;
    const raw = window.prompt(
      'Minimum verified votes required for quorum (0 to clear):',
      thread.quorumSize ? String(thread.quorumSize) : ''
    );
    if (raw === null) return;
    const n = parseInt(raw.trim(), 10);
    if (Number.isFinite(n) && n > 0) {
      thread.quorumSize = n;
    } else {
      delete thread.quorumSize;
    }
    await persistState();
    if (thread.sync && !thread.sync.readOnly) syncPushThread(thread);
    renderMessages(thread, { scrollToBottom: false });
    showToast(thread.quorumSize ? `Quorum set to ${thread.quorumSize}` : 'Quorum cleared');
  }

  function isFirstListingNode(thread, nodeId) {
    if (!thread || !nodeId || !thread.listedOnBoard || !thread.listingId || !thread.listingCategory) return false;
    if (thread.listingCategory === 'intro') return false;
    const firstNode = (thread.messages || []).find(
      (m) => m && m.kind !== 'revision' && m.kind !== 'system' && m.kind !== 'vote'
    );
    return Boolean(firstNode && firstNode.id === nodeId);
  }

  async function checkBrowseListingEditable(thread, nodeId) {
    if (!isFirstListingNode(thread, nodeId)) return { locked: false, existing: null };
    const isClub = thread.listingCategory === 'club';
    const boardKind = isClub ? 'circles' : 'requests';
    const relayUrl = getEffectiveRelayUrl();
    let existing = null;
    if (relayUrl) {
      try {
        const res = await fetch(`${relayUrl.replace(/\/+$/, '')}/board/${boardKind}?_=${Date.now()}`, {
          cache: 'no-store',
        });
        if (res.ok) {
          const data = await res.json();
          const items = Array.isArray(data && data.items) ? data.items : [];
          existing = items.find((x) => x && x.id === thread.listingId) || null;
        }
      } catch {
        // fallback to localStorage below
      }
    }
    if (!existing && !isClub) {
      try {
        const raw = localStorage.getItem('threads_board_local_v1');
        const parsed = raw ? JSON.parse(raw) : null;
        if (parsed && Array.isArray(parsed.requests)) {
          existing = parsed.requests.find((x) => x && x.id === thread.listingId) || null;
        }
      } catch {
        // ignore
      }
    }
    const locked = Boolean(existing && existing.status && existing.status !== 'open');
    return { locked, existing };
  }

  async function updateBrowseListingFromRevision(thread, revisedNodeId, newText, prefetchedExisting = null) {
    if (!isFirstListingNode(thread, revisedNodeId)) return { updated: false, locked: false };
    const check = prefetchedExisting ? { locked: Boolean(prefetchedExisting.status && prefetchedExisting.status !== 'open'), existing: prefetchedExisting } : await checkBrowseListingEditable(thread, revisedNodeId);
    if (check.locked) return { updated: false, locked: true };

    const cat = thread.listingCategory;
    const isClub = cat === 'club';
    const boardKind = isClub ? 'circles' : 'requests';
    const relayUrl = getEffectiveRelayUrl();
    const BOARD_KEY = 'threads_board_local_v1';
    const existing = check.existing || {};
    const { nameVal, locVal, needVal, priceVal, voucherVal, socialVideoUrl, villageGroupUrl } =
      parseBrowseListingFields(newText, thread.title);
    const needLine = priceVal ? `${needVal} · ${priceVal}` : needVal;
    const identity = await ensureIdentity();
    const today = new Date().toISOString().slice(0, 10);
    const deleteTokenHash =
      existing.deleteTokenHash ||
      (thread.deleteToken ? await window.ThreadsCrypto.sha256Hex(thread.deleteToken) : '');

    let liveLink = existing.liveLink || '';
    if (!liveLink && relayUrl && window.ThreadsSync && thread.sync) {
      const baseAppUrl = `${window.location.origin}${window.location.pathname}`;
      liveLink = window.ThreadsSync.createLiveActionLink(baseAppUrl, thread, { includeWrite: false }) || '';
    }

    const updatedListing = isClub
      ? {
        ...existing,
        id: thread.listingId,
        status: 'open',
        category: 'club',
        seatsTaken: existing.seatsTaken || 1,
        seatsMax: existing.seatsMax || 6,
        hostName: existing.hostName || identity.displayName || nameVal,
        hostFingerprint: existing.hostFingerprint || identity.fingerprint || '',
        ...(deleteTokenHash ? { deleteTokenHash } : {}),
        ...(liveLink ? { liveLink } : {}),
        createdAt: existing.createdAt || today,
        en: { title: nameVal, location: locVal, summary: newText.slice(0, 380) },
        ar: { title: nameVal, location: locVal, summary: newText.slice(0, 380) },
      }
      : {
        ...existing,
        id: thread.listingId,
        status: 'open',
        category: cat,
        vouched: Boolean(existing.vouched),
        vouchedBy: existing.vouched ? existing.vouchedBy : voucherVal,
        requesterName: existing.requesterName || identity.displayName || nameVal,
        requesterFingerprint: existing.requesterFingerprint || identity.fingerprint || '',
        ...(deleteTokenHash ? { deleteTokenHash } : {}),
        ...(socialVideoUrl ? { socialVideoUrl } : {}),
        ...(villageGroupUrl ? { villageGroupUrl } : {}),
        tipHash:
          (thread.messages[thread.messages.length - 1] && thread.messages[thread.messages.length - 1].nodeHash) ||
          existing.tipHash ||
          '',
        ...(liveLink ? { liveLink } : {}),
        createdAt: existing.createdAt || today,
        en: { title: nameVal, location: locVal, need: needLine, summary: newText.slice(0, 380) },
        ar: { title: nameVal, location: locVal, need: needLine, summary: newText.slice(0, 380) },
      };

    if (relayUrl) {
      try {
        const res = await fetch(`${relayUrl.replace(/\/+$/, '')}/board/${boardKind}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            item: updatedListing,
            ...(thread.deleteToken ? { deleteToken: thread.deleteToken } : {}),
          }),
        });
        if (res.status === 403) return { updated: false, locked: true };
      } catch {
        // localStorage fallback updated below
      }
    }

    if (!isClub) {
      try {
        const raw = localStorage.getItem(BOARD_KEY);
        const board = raw ? JSON.parse(raw) : { version: 1, isDemo: false, requests: [] };
        if (board && Array.isArray(board.requests)) {
          board.requests = [updatedListing, ...board.requests.filter((r) => r && r.id !== thread.listingId)];
          board.updatedAt = new Date().toISOString();
          localStorage.setItem(BOARD_KEY, JSON.stringify(board));
        }
      } catch {
        // ignore
      }
    }
    return { updated: true, locked: false };
  }

  async function autoListThreadOnBrowseBoard(thread, firstText, { locationOverride = '' } = {}) {
    const cat = thread.listingCategory || 'equipment';
    const relayUrl = getEffectiveRelayUrl();

    // Family Introductions are now self-contained in intros.html + intros.js
    if (cat === 'intro') return;

    const BOARD_KEY = 'threads_board_local_v1';

    const { nameVal, locVal, needVal, priceVal, voucherVal, socialVideoUrl, villageGroupUrl } =
      parseBrowseListingFields(firstText, thread.title, locationOverride);

    // Update thread title to the user's real name/service if still default
    if (nameVal && nameVal !== thread.title && !thread.messages.length <= 1) {
      // keep genesisHash intact (verifiable threads never mutate title after genesis)
    }

    // Auto-enable live E2EE sync so anyone clicking Connect/Fulfill lands directly in this thread
    let liveLink = '';
    if (relayUrl && window.ThreadsSync) {
      try {
        await window.ThreadsSync.ensureThreadSyncMeta(thread, relayUrl);
        await window.ThreadsSync.pushThread(thread);
        const baseAppUrl = `${window.location.origin}${window.location.pathname}`;
        // Public Browse link is Read-Only (no writeToken) so trolls cannot append spam nodes
        liveLink = window.ThreadsSync.createLiveActionLink(baseAppUrl, thread, { includeWrite: false }) || '';
      } catch {
        liveLink = '';
      }
    }

    // Load existing board (localStorage or fallback to requests.json)
    let board = null;
    try {
      const raw = localStorage.getItem(BOARD_KEY);
      if (raw) board = JSON.parse(raw);
    } catch {
      board = null;
    }
    if (!board || !Array.isArray(board.requests)) {
      try {
        const res = await fetch('./requests.json');
        if (res.ok) board = await res.json();
      } catch {
        // ignore
      }
    }
    if (!board || !Array.isArray(board.requests)) {
      board = { version: 1, isDemo: false, requests: [] };
    }

    const identity = await ensureIdentity();
    const devGithub = getActiveDevGithub();
    const today = new Date().toISOString().slice(0, 10);
    const needLine = priceVal ? `${needVal} · ${priceVal}` : needVal;
    const deleteToken = window.ThreadsCrypto.generateSyncKeyB64Url();
    const deleteTokenHash = await window.ThreadsCrypto.sha256Hex(deleteToken);
    thread.deleteToken = deleteToken;

    const isClub = cat === 'club';
    const listing = isClub
      ? {
        id: thread.listingId || `${thread.id.slice(0, 8)}-${Date.now().toString(36).slice(-4)}`,
        status: 'open',
        category: 'club',
        seatsTaken: 1,
        seatsMax: 6,
        hostName: identity.displayName || nameVal,
        hostFingerprint: identity.fingerprint || '',
        deleteTokenHash,
        ...(devGithub ? { isDevTest: true, devGithub } : {}),
        ...(liveLink ? { liveLink } : {}),
        createdAt: today,
        en: {
          title: nameVal,
          location: locVal,
          summary: firstText.slice(0, 380),
        },
        ar: {
          title: nameVal,
          location: locVal,
          summary: firstText.slice(0, 380),
        },
      }
      : {
        id: thread.listingId || `${thread.id.slice(0, 8)}-${Date.now().toString(36).slice(-4)}`,
        status: 'open',
        category: cat,
        studentsImpacted: 1,
        timestamped: (thread.anchors || []).length > 0,
        vouchedBy: voucherVal,
        voucherFingerprint: '',
        requesterName: identity.displayName || nameVal,
        requesterFingerprint: identity.fingerprint || '',
        deleteTokenHash,
        ...(socialVideoUrl ? { socialVideoUrl } : {}),
        ...(villageGroupUrl ? { villageGroupUrl } : {}),
        ...(cat === 'family_essentials' ? { anonymousFamily: true } : {}),
        ...(devGithub ? { isDevTest: true, devGithub } : {}),
        tipHash: (thread.messages[thread.messages.length - 1] && thread.messages[thread.messages.length - 1].nodeHash) || '',
        ...(liveLink ? { liveLink } : {}),
        createdAt: today,
        en: {
          title: nameVal,
          location: locVal,
          need: needLine,
          summary: firstText.slice(0, 380),
        },
        ar: {
          title: nameVal,
          location: locVal,
          need: needLine,
          summary: firstText.slice(0, 380),
        },
        milestones: [
          {
            date: today,
            labelEn: `Signed by ${identity.displayName || nameVal} & added to Browse`,
          },
        ],
      };

    // Minimum real content check (reject blank/unfilled templates before publishing)
    const strippedContent = String(firstText || '')
      .split('\n')
      .map((line) => {
        const tr = line.trim();
        if (!tr || /^---.*---$/.test(tr)) return '';
        const ci = tr.indexOf(':');
        return ci > 0 && ci < 70 ? tr.slice(ci + 1).trim() : tr;
      })
      .filter(Boolean)
      .join(' ')
      .trim();
    if (strippedContent.length < 15) {
      showToast('Please fill in more details before posting to Browse.', 4000);
      return;
    }

    // Publish to shared Cloudflare board so other browsers/devices see it immediately
    if (relayUrl) {
      try {
        const pow =
          window.ThreadsCrypto && typeof window.ThreadsCrypto.solveListingPoW === 'function'
            ? await window.ThreadsCrypto.solveListingPoW(listing.id, 14)
            : null;
        const res = await fetch(`${relayUrl.replace(/\/+$/, '')}/board/${isClub ? 'circles' : 'requests'}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ item: listing, ...(pow ? { pow } : {}) }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => null);
          showToast((errData && errData.error) || 'Could not post listing to Browse. Please try again.', 5000);
          return;
        }
      } catch {
        // localStorage fallback already saved below
      }
    }

    if (!isClub) {
      board.requests = [listing, ...board.requests];
      board.updatedAt = new Date().toISOString();
      try {
        localStorage.setItem(BOARD_KEY, JSON.stringify(board));
      } catch {
        // ignore
      }
    }

    const isArabicPost = /[\u0600-\u06FF]/.test(firstText || '');
    const sectionName =
      cat === 'club'
        ? 'Find a Club or Member'
        : cat === 'skills'
          ? 'Services & Goods'
          : cat === 'other'
            ? 'Other'
            : 'Donations';
    const sectionNameAr =
      cat === 'club'
        ? 'نادٍ محلي أو البحث عن أعضاء'
        : cat === 'skills'
          ? 'خدمات ومنتجات'
          : cat === 'other'
            ? 'أخرى'
            : 'التبرعات';
    const confirmText = isArabicPost
      ? `✓ تم نشر إعلانك الآن في صفحة التصفّح (${sectionNameAr}).\n\n• يطّلع الزوّار على هذا الموضوع للقراءة فقط (دون إزعاج) ويتواصلون معك عبر صفحة التصفّح.\n• يمكنك تعديل الرسالة #1 (⋮ ← Edit) في أي وقت ما دام الإعلان مفتوحاً لتحديث بطاقتك.\n• أي تحديثات أو صور أو إيصالات تضيفها هنا ستظهر مباشرةً لكل من يتابع إعلانك.`
      : `✓ Your listing is live on Browse (${sectionName}).\n\n• Visitors view this thread read-only (no spam) and reach you via Browse.\n• Edit Node #1 (⋮ → Edit) anytime while it is open to update your Browse card.\n• Post follow-up nodes here (photos, receipts, Ledger +/-) — they appear live for everyone viewing your listing.`;

    const noticeNode = await window.ThreadsChain.createSignedNode({
      thread,
      identity,
      text: confirmText,
      attachments: [],
      kind: 'system',
      ledger: null,
      id: createId(),
    });
    thread.messages.push(noticeNode);
    thread.updatedAt = noticeNode.createdAt;
    thread.listingId = listing.id;
    thread.listedOnBoard = true;
    thread.listedAt = noticeNode.createdAt;
    await persistState();
    if (thread.sync) {
      syncPushThread(thread);
    }
    // Auto-anchor Bitcoin OpenTimestamps proof in background for public listings
    if (window.ThreadsChain && window.ThreadsChain.anchorToBitcoin) {
      window.ThreadsChain.anchorToBitcoin(thread)
        .then(async (res) => {
          if (res && res.anchor) {
            thread.anchors = thread.anchors || [];
            thread.anchors.push(res.anchor);
            await persistState();
            if (thread.sync) syncPushThread(thread);
          }
        })
        .catch(() => { });
    }

    restartSyncPolling();
  }

  async function handleComposerSubmit(e) {
    e.preventDefault();
    const thread = getActiveThread();
    if (!thread) return;

    const text = el.messageInput.value.trim();
    const isLedger = thread.verifiable && composerKind === 'ledger';
    const amountNum = isLedger ? parseFloat(el.ledgerAmount.value) : NaN;
    if (isLedger && (!Number.isFinite(amountNum) || amountNum <= 0)) {
      showToast('Enter a valid amount greater than 0.');
      el.ledgerAmount.focus();
      return;
    }
    if (!text && pendingAttachments.length === 0 && !isLedger) return;

    if (editingMessageId) {
      if (thread.verifiable) {
        const revCheck = await checkBrowseListingEditable(thread, editingMessageId);
        if (revCheck.locked) {
          cancelEdit();
          showToast('Announcement can only be edited while it is open');
          return;
        }
        const ident = await ensureIdentity();
        const revNode = await window.ThreadsChain.createSignedNode({
          thread,
          identity: ident,
          text,
          kind: 'revision',
          revises: editingMessageId,
          id: createId(),
        });
        thread.messages.push(revNode);
        thread.updatedAt = revNode.createdAt;
        await persistState();
        const revisedTargetId = editingMessageId;
        cancelEdit();
        renderThreadList();
        renderActiveThread({ scrollToBottom: false });
        if (thread.sync) syncPushThread(thread);
        const syncedBrowse = await updateBrowseListingFromRevision(thread, revisedTargetId, text, revCheck.existing);
        showToast(syncedBrowse.updated ? '✓ Signed revision saved & Browse card updated' : '✓ Signed revision saved');
        return;
      }
      const msg = thread.messages.find((m) => m.id === editingMessageId);
      if (msg) {
        msg.text = text;
        msg.editedAt = Date.now();
        await persistState();
        cancelEdit();
        renderThreadList();
        renderActiveThread({ scrollToBottom: false });
        showToast('Message updated');
      }
      return;
    }

    const entries = pendingAttachments.map((item) => ({
      meta: {
        id: item.id,
        name: item.name,
        mime: item.mime,
        size: item.size,
        kind: item.kind,
      },
      blob: item.file,
    }));

    const sendOptions = thread.verifiable
      ? {
        kind: composerKind,
        ledger: isLedger
          ? {
            direction: ledgerDirection,
            amount: amountNum,
            currency: (el.ledgerCurrency.value || 'USD').trim().toUpperCase() || 'USD',
            ref: el.ledgerRef.value.trim(),
          }
          : null,
      }
      : {};

    const isPoll = thread.verifiable && composerKind === 'poll';
    let outgoingText = text;
    if (isPoll && !editingMessageId) {
      if (!text) {
        showToast('Write the question or motion to vote on.');
        el.messageInput.focus();
        return;
      }
      const rawOpts = ((el.pollOptionsInput && el.pollOptionsInput.value) || '').trim();
      const metaLines = [];
      if (rawOpts) {
        const seen = new Set();
        const opts = [];
        for (const p of rawOpts.split(/[,|]/)) {
          const clean = p.replace(/[\]\r\n]/g, '').trim().slice(0, 60);
          if (!clean) continue;
          const k = clean.toLowerCase();
          if (seen.has(k)) continue;
          seen.add(k);
          opts.push(clean);
          if (opts.length >= 10) break;
        }
        if (opts.length < 2) {
          showToast('Enter at least 2 options separated by commas, or leave blank for Yes / No / Abstain.', 4200);
          if (el.pollOptionsInput) el.pollOptionsInput.focus();
          return;
        }
        metaLines.push(`[vote-options:${opts.join('|')}]`);
      }
      const qVal = parseInt(((el.pollQuorumInput && el.pollQuorumInput.value) || '').trim(), 10);
      if (Number.isFinite(qVal) && qVal > 0) {
        metaLines.push(`[vote-quorum:${qVal}]`);
      }
      if (metaLines.length > 0) {
        outgoingText = `${metaLines.join('\n')}\n${text}`;
      }
    }

    el.messageInput.value = '';
    if (state.drafts) delete state.drafts[thread.id];
    if (isLedger) {
      el.ledgerAmount.value = '';
      el.ledgerRef.value = '';
    }
    if (isPoll) {
      if (el.pollOptionsInput) el.pollOptionsInput.value = '';
      if (el.pollQuorumInput) el.pollQuorumInput.value = '';
    }
    if (composerKind === 'decision' || composerKind === 'poll') {
      setComposerKind('message');
    }
    resizeComposer();
    clearPendingAttachments();

    await sendMessageWithAttachments(outgoingText, entries, sendOptions);
    if (
      window.ThreadsCall &&
      thread.isContact &&
      !thread.isGroup &&
      thread.contactMeta &&
      thread.contactMeta.publicId
    ) {
      window.ThreadsCall.notifyPeerMessage(thread.contactMeta.publicId, thread);
    }
    el.messageInput.focus();
  }

  function startEditMessage(msg) {
    editingMessageId = msg.id;
    if (el.cancelEditBtn) el.cancelEditBtn.hidden = false;
    el.messageInput.value = msg.text;
    resizeComposer();
    updateSendButton();
    el.messageInput.focus();
    el.messageInput.setSelectionRange(msg.text.length, msg.text.length);
  }

  function cancelEdit() {
    if (!editingMessageId) return;
    editingMessageId = null;
    if (el.cancelEditBtn) el.cancelEditBtn.hidden = true;
    el.messageInput.value = (draftThreadId && state.drafts && state.drafts[draftThreadId]) || '';
    resizeComposer();
    updateSendButton();
    renderComposerPreview();
  }

  async function deleteMessage(messageId) {
    const thread = getActiveThread();
    if (!thread) return;
    if (!window.confirm('Delete this message? This cannot be undone.')) return;
    if (editingMessageId === messageId) cancelEdit();

    const target = thread.messages.find((m) => m.id === messageId);
    if (target && Array.isArray(target.attachments)) {
      await window.ThreadsStorage.deleteMediaBatch(target.attachments.map((a) => a.id));
    }

    thread.messages = thread.messages.filter((m) => m.id !== messageId);
    if (Array.isArray(thread.starredIds)) {
      thread.starredIds = thread.starredIds.filter((id) => id !== messageId);
      if (thread.starredIds.length === 0) filterStarredOnly = false;
    }
    const last = thread.messages[thread.messages.length - 1];
    thread.updatedAt = last ? last.createdAt : thread.createdAt;
    await persistState();
    renderThreadList();
    renderActiveThread({ scrollToBottom: false });
    showToast('Message deleted');
  }

  async function toggleStarMessage(thread, msgId) {
    if (!thread || !msgId) return;
    const list = Array.isArray(thread.starredIds) ? thread.starredIds : [];
    const idx = list.indexOf(msgId);
    let starred = false;
    if (idx === -1) {
      list.push(msgId);
      starred = true;
    } else {
      list.splice(idx, 1);
    }
    thread.starredIds = list;
    if (list.length === 0) filterStarredOnly = false;
    await persistState();
    if (el.filterStarredBtn) {
      el.filterStarredBtn.hidden = list.length === 0;
      el.filterStarredBtn.setAttribute('aria-pressed', filterStarredOnly ? 'true' : 'false');
    }
    renderMessages(thread, { scrollToBottom: false });
    showToast(starred ? '★ Node starred' : 'Star removed');
  }

  async function copyMessage(text) {
    try {
      await navigator.clipboard.writeText(text);
      showToast('Copied to clipboard');
    } catch {
      showToast('Could not copy text');
    }
  }

  async function shareSingleNode(thread, msg) {
    if (!window.ThreadsPublish || !window.ThreadsPublish.generateOfflineHtml) {
      showToast('Export module unavailable');
      return;
    }
    try {
      const nodeThread = {
        id: `${thread.id}-${msg.id}`,
        title: getThreadDisplayTitle(thread),
        color: thread.color,
        verifiable: false,
        createdAt: msg.createdAt || thread.createdAt,
        updatedAt: msg.editedAt || msg.createdAt || Date.now(),
        messages: [msg],
      };
      const html = await window.ThreadsPublish.generateOfflineHtml(nodeThread, { passphrase: null });
      const slug = (getThreadDisplayTitle(thread).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'node');
      const filename = `${slug}-node.html`;
      const file = new File([html], filename, { type: 'text/html' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ title: nodeThread.title, files: [file] });
        return;
      }
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('✓ View-only node webpage saved (.html)');
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      showToast('Could not share node');
    }
  }

  async function getDeviceSummary() {
    const ua = navigator.userAgent || '';
    const browser = /SamsungBrowser/i.test(ua)
      ? 'Samsung Internet'
      : /OPR|Opera/i.test(ua)
        ? 'Opera'
        : /DuckDuckGo/i.test(ua)
          ? 'DuckDuckGo'
          : /EdgA?|EdgiOS|Edge/i.test(ua)
            ? 'Edge'
            : /Firefox|FxiOS/i.test(ua)
              ? 'Firefox'
              : navigator.brave && typeof navigator.brave.isBrave === 'function'
                ? 'Brave'
                : /Chrome|CriOS/i.test(ua)
                  ? 'Chrome'
                  : /Safari/i.test(ua)
                    ? 'Safari'
                    : 'Browser';

    let model = '';
    let platform = '';
    let osVersion = '';
    if (navigator.userAgentData && typeof navigator.userAgentData.getHighEntropyValues === 'function') {
      try {
        const hints = await navigator.userAgentData.getHighEntropyValues(['model', 'platform', 'platformVersion']);
        if (hints && hints.model) model = String(hints.model).trim();
        if (hints && hints.platform) platform = String(hints.platform).trim();
        if (hints && hints.platformVersion) osVersion = String(hints.platformVersion).trim().replace(/\.0+$/, '');
      } catch {
        // ignore
      }
    }
    if (!model) {
      const androidMatch = ua.match(/Android[^;]*;\s*([^;)]+?)(?:\s+Build\/|\))/i);
      if (androidMatch && androidMatch[1] && androidMatch[1].trim() !== 'K') {
        model = androidMatch[1].trim();
      } else if (/iPhone/i.test(ua)) {
        model = 'iPhone';
      } else if (/iPad/i.test(ua)) {
        model = 'iPad';
      } else if (/Macintosh/i.test(ua)) {
        model = 'Mac';
      } else if (/Windows/i.test(ua)) {
        model = 'Windows PC';
      } else if (/Android/i.test(ua)) {
        model = 'Android Phone';
      } else {
        model = 'Unknown Device';
      }
    }
    if (!platform) {
      platform = /Android/i.test(ua)
        ? 'Android'
        : /iPhone|iPad|iPod/i.test(ua)
          ? 'iOS'
          : /Macintosh/i.test(ua)
            ? 'macOS'
            : /Windows/i.test(ua)
              ? 'Windows'
              : 'Web';
    }
    if (!osVersion) {
      const aVer = ua.match(/Android\s+([0-9.]+)/i);
      const iVer = ua.match(/OS\s+([0-9_]+)\s+like Mac OS X/i);
      const mVer = ua.match(/Mac OS X\s+([0-9_]+)/i);
      const wVer = ua.match(/Windows NT\s+([0-9.]+)/i);
      if (aVer) osVersion = aVer[1];
      else if (iVer) osVersion = iVer[1].replace(/_/g, '.');
      else if (mVer) osVersion = mVer[1].replace(/_/g, '.');
      else if (wVer) osVersion = wVer[1];
    }
    const osLabel = osVersion ? `${platform} ${osVersion}` : platform;
    return { model, os: osLabel, browser };
  }

  async function buildDebugDiagnostics() {
    const dev = await getDeviceSummary().catch(() => ({ model: 'Unknown', os: 'Unknown', browser: 'Unknown' }));
    const isStandalone = Boolean(
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
        window.navigator.standalone === true
    );
    const theme = document.documentElement.getAttribute('data-theme') || 'light';
    const lang = window.ThreadsI18n ? window.ThreadsI18n.getLang() : 'en';
    const view = el.app ? el.app.getAttribute('data-view') || 'unknown' : 'unknown';

    let swStatus = 'unsupported';
    if ('serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        swStatus = reg ? (reg.active ? 'active' : reg.installing ? 'installing' : 'registered') : 'none';
      } catch {
        swStatus = 'error';
      }
    }

    let pushStatus = 'unknown';
    if (window.ThreadsCall && typeof window.ThreadsCall.getPushStatus === 'function') {
      try {
        const st = await window.ThreadsCall.getPushStatus();
        pushStatus = st && st.enabled ? 'on' : 'off';
      } catch {
        pushStatus = 'error';
      }
    }

    const notifPerm = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
    let relayHost = 'none';
    try {
      const rUrl = getEffectiveRelayUrl();
      if (rUrl) relayHost = new URL(rUrl).host;
    } catch {
      relayHost = 'invalid';
    }
    const vaultLabel =
      window.ThreadsStorage && window.ThreadsStorage.isVaultEnabled && window.ThreadsStorage.isVaultEnabled()
        ? 'encrypted'
        : 'local';
    let myFp = 'unknown';
    try {
      const ident = await ensureIdentity();
      if (ident && ident.fingerprint) myFp = ident.fingerprint;
    } catch {
      myFp = 'error';
    }

    const lines = [
      `App: Threads ${APP_BUILD_VERSION}`,
      `Time: ${new Date().toISOString()}`,
      `Device: ${dev.model} · ${dev.os} · ${dev.browser} (${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio || 1}x)`,
      `Mode: ${isStandalone ? 'Installed PWA' : 'Browser'} · ${navigator.onLine ? 'Online' : 'Offline'}`,
      `UI: lang=${lang} · theme=${theme} · view=${view} · tab=${activeThreadTab} · threads=${(state.threads || []).length}`,
      `SW: ${swStatus} · Push: ${pushStatus} · Notifications: ${notifPerm}`,
      `Vault: ${vaultLabel} · Relay: ${relayHost}`,
      `Sender ID: ${myFp}`,
      `Recent JS Errors (${recentJsErrors.length}/${MAX_CAPTURED_JS_ERRORS}):`,
    ];

    if (recentJsErrors.length === 0) {
      lines.push('  None');
    } else {
      for (const err of recentJsErrors) {
        const where = [err.source, err.loc].filter(Boolean).join(':');
        lines.push(`  - [${err.time} ${err.type}] ${err.message}${where ? ` (${where})` : ''}`);
      }
    }
    return lines.join('\n');
  }

  function formatFeedbackPayload(diagText) {
    const kind = el.feedbackKindSelect && el.feedbackKindSelect.value === 'feature' ? 'Feature Request' : 'Bug Report';
    const userText = ((el.feedbackTextInput && el.feedbackTextInput.value) || '').trim();
    const includeDiag = el.feedbackIncludeDiag ? el.feedbackIncludeDiag.checked : true;
    return `[${kind}]\n${userText}${includeDiag && diagText ? `\n\n--- Technical Debug Info ---\n${diagText}` : ''}`;
  }

  async function openFeedbackDialog() {
    if (!el.feedbackDialog) return;
    if (el.feedbackKindSelect) el.feedbackKindSelect.value = 'bug';
    if (el.feedbackTextInput) el.feedbackTextInput.value = '';
    if (el.feedbackIncludeDiag) el.feedbackIncludeDiag.checked = true;
    if (el.feedbackDiagPreview) el.feedbackDiagPreview.textContent = 'Collecting…';
    el.feedbackDialog.showModal();
    if (el.feedbackTextInput) requestAnimationFrame(() => el.feedbackTextInput.focus());
    const diag = await buildDebugDiagnostics();
    if (el.feedbackDiagPreview) el.feedbackDiagPreview.textContent = diag;
  }

  async function resolveDeveloperSupportFps() {
    try {
      const res = await fetch(`./vouchers.json?_=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        const first = Array.isArray(data && data.vouchers) ? data.vouchers[0] : null;
        if (first) {
          const rawList = Array.isArray(first.devices)
            ? first.devices.map((d) => d && d.fingerprint).filter(Boolean)
            : Array.isArray(first.fingerprints)
              ? first.fingerprints
              : first.fingerprint
                ? [first.fingerprint]
                : [];
          const valid = Array.from(
            new Set(
              rawList
                .map((fp) => String(fp || '').trim().toLowerCase())
                .filter((fp) => /^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/.test(fp))
            )
          );
          if (valid.length > 0) return valid;
        }
      }
    } catch {
      // fall through to fallback fingerprint
    }
    return [DEV_FEEDBACK_FALLBACK_FP];
  }

  async function sendToDeveloperSupport(payloadText, { dialogEl, successToast } = {}) {
    const ident = await ensureIdentity();
    const myFp = String((ident && ident.fingerprint) || '').toLowerCase();
    const allDevFps = await resolveDeveloperSupportFps();
    const targetFps = allDevFps.filter((fp) => fp !== myFp);
    if (targetFps.length === 0) {
      showToast(
        `You're on the developer device — use Email or Copy instead, or test from another browser.`,
        5000
      );
      return false;
    }

    let thread = (state.threads || []).find((th) => {
      if (!th || !th.isContact || th.isGroup) return false;
      const pid = String((th.contactMeta && th.contactMeta.publicId) || '').trim().toLowerCase();
      return th.title === DEV_FEEDBACK_NAME || allDevFps.includes(pid) || pid === '9717-f195-2ae4';
    });
    if (!thread) {
      const now = Date.now();
      thread = {
        id: createId(),
        title: DEV_FEEDBACK_NAME,
        color: '#10b981',
        pinned: false,
        verifiable: true,
        isContact: true,
        contactInvitePending: true,
        contactMeta: { name: DEV_FEEDBACK_NAME, publicId: targetFps[0] },
        supportDeviceFps: targetFps,
        deliveredMemberFps: [],
        createdAt: now,
        updatedAt: now,
        messages: [],
        anchors: [],
      };
      thread.genesisHash = await window.ThreadsChain.computeGenesisHash(thread);
      state.threads.unshift(thread);
    } else {
      thread.contactMeta = { ...(thread.contactMeta || {}), name: DEV_FEEDBACK_NAME, publicId: targetFps[0] };
      thread.supportDeviceFps = targetFps;
      const delivered = new Set(Array.isArray(thread.deliveredMemberFps) ? thread.deliveredMemberFps : []);
      if (targetFps.some((fp) => !delivered.has(fp))) {
        thread.contactInvitePending = true;
      }
    }

    const node = await window.ThreadsChain.createSignedNode({
      thread,
      identity: ident,
      text: payloadText,
      attachments: [],
      kind: 'message',
      ledger: null,
      id: createId(),
    });
    thread.messages.push(node);
    thread.updatedAt = node.createdAt;
    await persistState();

    if (dialogEl) dialogEl.close();
    selectThread(thread.id);

    const relayUrl = getEffectiveRelayUrl();
    if (relayUrl && window.ThreadsSync) {
      try {
        await window.ThreadsSync.ensureThreadSyncMeta(thread, relayUrl);
        await window.ThreadsSync.pushThread(thread);
        await persistState();
      } catch {
        // retry on next sync poll
      }
      if (thread.contactInvitePending) {
        deliverContactInvite(thread).catch(() => {});
      }
      if (window.ThreadsCall && typeof window.ThreadsCall.notifyPeerMessage === 'function') {
        for (const fp of targetFps) {
          window.ThreadsCall.notifyPeerMessage(fp, thread);
        }
      }
    }

    if (successToast) showToast(successToast, 4800);
    return true;
  }

  async function handleSendFeedbackInThreads(ev) {
    ev.preventDefault();
    const userText = ((el.feedbackTextInput && el.feedbackTextInput.value) || '').trim();
    if (!userText) {
      if (el.feedbackTextInput) el.feedbackTextInput.focus();
      return;
    }
    if (el.feedbackSubmitBtn) el.feedbackSubmitBtn.disabled = true;
    try {
      const diag = await buildDebugDiagnostics();
      const payloadText = formatFeedbackPayload(diag);
      await sendToDeveloperSupport(payloadText, {
        dialogEl: el.feedbackDialog,
        successToast: '✓ Feedback sent to Threads Support — you can continue chatting here!',
      });
    } catch (err) {
      showToast((err && err.message) || 'Could not send feedback right now.');
    } finally {
      if (el.feedbackSubmitBtn) el.feedbackSubmitBtn.disabled = false;
    }
  }

  async function buildVoucherApplicationData() {
    const ident = await ensureIdentity();
    const fp = (ident && ident.fingerprint) || '';
    const dev = await getDeviceSummary().catch(() => ({ model: 'Unknown', os: 'Unknown', browser: 'Unknown' }));
    const legalName = ((el.vaName && el.vaName.value) || '').trim();
    const role = ((el.vaRole && el.vaRole.value) || (ident && ident.role) || '').trim();
    const region = ((el.vaRegion && el.vaRegion.value) || '').trim();
    const email = ((el.vaEmail && el.vaEmail.value) || '').trim();
    const social = ((el.vaSocial && el.vaSocial.value) || '').trim();
    const orgReg = ((el.vaOrgReg && el.vaOrgReg.value) || '').trim();
    const note = ((el.vaNote && el.vaNote.value) || '').trim();

    let linkedin = '';
    let facebook = '';
    let x = '';
    let website = '';
    let publicProofUrl = '';
    if (/^https?:\/\//i.test(social)) {
      publicProofUrl = social;
      if (/linkedin\.com/i.test(social)) linkedin = social;
      else if (/facebook\.com|fb\.com/i.test(social)) facebook = social;
      else if (/x\.com|twitter\.com/i.test(social)) x = social;
      else website = social;
    }

    const voucherObj = {
      legalName,
      knownAs: '',
      role,
      region,
      email,
      cvr: /^cvr/i.test(orgReg) ? orgReg : '',
      orgReg: /^cvr/i.test(orgReg) ? '' : orgReg,
      linkedin,
      facebook,
      x,
      website,
      verifiedBy: '',
      publicProofUrl,
      verifiedAt: new Date().toISOString().slice(0, 10),
      devices: [
        {
          fingerprint: fp.toLowerCase(),
          device: dev.model,
          os: dev.os,
          browser: dev.browser,
        },
      ],
    };
    const json = JSON.stringify(voucherObj, null, 2);
    const lines = [
      '[Voucher Application]',
      `Name / Org: ${legalName || '—'}`,
      `Role: ${role || '—'}`,
      `Region: ${region || '—'}`,
    ];
    if (email) lines.push(`Email: ${email}`);
    if (social) lines.push(`Proof / Social: ${social}`);
    if (orgReg) lines.push(`Org Reg / CVR: ${orgReg}`);
    if (note) lines.push(`Note: ${note}`);
    lines.push('', '```json', json, '```');
    return { voucherObj, json, fullMessage: lines.join('\n') };
  }

  async function applyToBecomeVoucher() {
    if (!el.voucherApplyDialog) return;
    const ident = await ensureIdentity().catch(() => null);
    if (el.vaName) {
      const dn = (ident && ident.displayName) || '';
      const isAutoFp =
        !ident ||
        !ident.nameConfirmed ||
        !dn ||
        dn === 'Me' ||
        dn.toLowerCase() === String(ident.fingerprint || '').toLowerCase();
      el.vaName.value = isAutoFp ? '' : dn;
    }
    if (el.vaRole) el.vaRole.value = (ident && ident.role) || '';
    if (el.vaRegion) el.vaRegion.value = '';
    if (el.vaEmail) el.vaEmail.value = '';
    if (el.vaSocial) el.vaSocial.value = '';
    if (el.vaOrgReg) el.vaOrgReg.value = '';
    if (el.vaNote) el.vaNote.value = '';
    el.voucherApplyDialog.showModal();
    if (el.vaName) requestAnimationFrame(() => el.vaName.focus());
  }

  async function handleSendVoucherApplication(ev) {
    ev.preventDefault();
    const legalName = ((el.vaName && el.vaName.value) || '').trim();
    const role = ((el.vaRole && el.vaRole.value) || '').trim();
    const region = ((el.vaRegion && el.vaRegion.value) || '').trim();
    if (!legalName || !role || !region) {
      if (!legalName && el.vaName) el.vaName.focus();
      else if (!role && el.vaRole) el.vaRole.focus();
      else if (el.vaRegion) el.vaRegion.focus();
      return;
    }
    if (el.vaSubmitBtn) el.vaSubmitBtn.disabled = true;
    try {
      const { fullMessage } = await buildVoucherApplicationData();
      await sendToDeveloperSupport(fullMessage, {
        dialogEl: el.voucherApplyDialog,
        successToast: '✓ Voucher application sent! We can now verify & chat right here.',
      });
    } catch (err) {
      showToast((err && err.message) || 'Could not send application right now.');
    } finally {
      if (el.vaSubmitBtn) el.vaSubmitBtn.disabled = false;
    }
  }

  function createSandboxThreadRecord() {
    const now = Date.now();
    const guideText = [
      '# Welcome to your Sandbox',
      '',
      'This is your **private, local-only playground**. Nothing here leaves your device unless you explicitly publish or share it.',
      '',
      '**What this thread is for:**',
      '- Jot down quick thoughts, drafts, voice notes, photos, or files.',
      '',
      'Feel free to edit or delete this message anytime — this thread is all yours.',
    ].join('\n');
    return {
      id: createId(),
      title: 'Sandbox',
      color: '#10b981',
      pinned: true,
      verifiable: false,
      isSandbox: true,
      createdAt: now,
      updatedAt: now,
      messages: [
        {
          id: createId(),
          text: guideText,
          createdAt: now,
          attachments: [],
        },
      ],
    };
  }

  async function openOrCreateSandboxThread() {
    let sb = (state.threads || []).find((th) => th && (th.isSandbox || String(th.title || '').toLowerCase() === 'sandbox'));
    if (!sb) {
      sb = createSandboxThreadRecord();
      state.threads.unshift(sb);
      await persistState();
    }
    selectThread(sb.id);
    return sb;
  }

  async function handleStartupShortcutAction() {
    const params = new URLSearchParams(window.location.search || '');
    const action = (params.get('action') || '').toLowerCase();
    if (!action) return false;
    if (action === 'home') {
      state.activeThreadId = null;
      el.app.setAttribute('data-view', 'list');
      render();
      return true;
    }
    if (action === 'sandbox') {
      await openOrCreateSandboxThread();
      return true;
    }
    if (action === 'last') {
      const sorted = (state.threads || []).slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      if (sorted[0]) selectThread(sorted[0].id);
      return true;
    }
    if (action === 'write') {
      const sb = await openOrCreateSandboxThread();
      if (sb && sb.docsMode) {
        sb.docsMode = false;
        await persistState();
        renderActiveThread({ scrollToBottom: true });
      }
      if (el.messageInput) requestAnimationFrame(() => el.messageInput.focus());
      return true;
    }
    if (action === 'call') {
      const ch = (params.get('channel') || '').trim().toLowerCase();
      if (ch) {
        const matchThread = (state.threads || []).find(
          (th) => th && th.sync && String(th.sync.channelId || '').toLowerCase() === ch
        );
        if (matchThread) selectThread(matchThread.id);
        if (window.ThreadsCall) {
          window.ThreadsCall.pollIncomingCalls({ channelId: ch });
        }
      }
      return true;
    }
    return false;
  }

  function resizeComposer() {
    // Native CSS `field-sizing: content` + `resize: vertical` handles sizing without JS;
    // only reset any manual height override when the input is cleared after sending.
    if (!el.messageInput.value) {
      el.messageInput.style.height = '';
    }
  }

  function updateSendButton() {
    const thread = getActiveThread();
    const hasText = el.messageInput.value.trim().length > 0;
    const hasLedgerAmt =
      thread &&
      thread.verifiable &&
      composerKind === 'ledger' &&
      parseFloat(el.ledgerAmount.value) > 0;
    el.sendBtn.disabled =
      !hasText &&
      pendingAttachments.length === 0 &&
      !hasLedgerAmt;
    if (el.composerLongHints) {
      const val = el.messageInput.value || '';
      const isExpanded = Boolean(el.threadView && el.threadView.classList.contains('composer-expanded'));
      const showHints = isExpanded || val.trim().length > 400;
      const needSum = showHints && !/^(?:>\s*)?summary\s*:/im.test(val);
      const needSlide = showHints && !/^(?:>\s*)?slide\s*:/im.test(val);
      const needQuiz = showHints && !/^quiz\s*:/im.test(val);
      if (el.composerSummaryHint) el.composerSummaryHint.hidden = !needSum;
      if (el.composerSlideHint) el.composerSlideHint.hidden = !needSlide;
      if (el.composerQuizHint) el.composerQuizHint.hidden = !needQuiz;
      el.composerLongHints.hidden = !(needSum || needSlide || needQuiz);
    }
    saveComposerDraft();
  }

  // ---------- Signing Identity & Verifiable Chain ----------
  let pubKeyRegisteredFp = '';

  function registerMyPubKey(ident) {
    if (!ident || !ident.fingerprint || !ident.encPublicJwk) return;
    const fp = ident.fingerprint.toLowerCase();
    if (pubKeyRegisteredFp === fp) return;
    const relayUrl = getEffectiveRelayUrl();
    if (!relayUrl) return;
    pubKeyRegisteredFp = fp;
    fetch(`${relayUrl.replace(/\/+$/, '')}/pubkey/${encodeURIComponent(fp)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ encPublicJwk: ident.encPublicJwk }),
    }).catch(() => {
      pubKeyRegisteredFp = '';
    });
  }

  async function ensureIdentity() {
    let changed = false;
    if (!signingIdentity) {
      const saved = await window.ThreadsStorage.getIdentity();
      if (saved) {
        signingIdentity = saved;
      } else {
        signingIdentity = await window.ThreadsCrypto.generateSigningIdentity('');
        signingIdentity.displayName = signingIdentity.fingerprint;
        changed = true;
      }
    }
    if (!signingIdentity.nameConfirmed && (!signingIdentity.displayName || signingIdentity.displayName === 'Me')) {
      signingIdentity = { ...signingIdentity, displayName: signingIdentity.fingerprint };
      changed = true;
    }
    if (!signingIdentity.encPublicJwk || !signingIdentity.encPrivateJwk) {
      const kp = await window.ThreadsCrypto.generateEncryptionKeyPair();
      signingIdentity = { ...signingIdentity, ...kp };
      changed = true;
    }
    if (changed) {
      await window.ThreadsStorage.saveIdentity(signingIdentity);
    }
    registerMyPubKey(signingIdentity);
    return signingIdentity;
  }

  async function requireNamedIdentity(onReady) {
    const ident = await ensureIdentity();
    if (
      !ident.nameConfirmed &&
      (!ident.displayName || ident.displayName === 'Me' || ident.displayName === ident.fingerprint)
    ) {
      pendingAfterIdentity = onReady;
      await openIdentityModal();
      return false;
    }
    await onReady(ident);
    return true;
  }

  async function openIdentityModal() {
    closeDropdowns();
    const ident = await ensureIdentity();
    el.identityNameInput.value = ident.nameConfirmed ? ident.displayName : '';
    el.identityRoleInput.value = ident.role || '';
    el.identityFingerprint.textContent = ident.fingerprint;
    el.identityForm.hidden = false;
    if (el.identitySavedView) el.identitySavedView.hidden = true;
    el.identityModal.hidden = false;
    requestAnimationFrame(() => {
      el.identityNameInput.focus();
      el.identityNameInput.select();
    });
  }

  function closeIdentityModal() {
    el.identityModal.hidden = true;
    pendingAfterIdentity = null;
  }

  async function handleIdentitySubmit(e) {
    e.preventDefault();
    const name = el.identityNameInput.value.trim();
    if (!name) return;
    const role = el.identityRoleInput.value.trim();
    const ident = await ensureIdentity();
    ident.displayName = name;
    ident.role = role;
    ident.nameConfirmed = true;
    signingIdentity = ident;
    await window.ThreadsStorage.saveIdentity(signingIdentity);
    const nextAction = pendingAfterIdentity;
    pendingAfterIdentity = null;

    if (nextAction) {
      el.identityModal.hidden = true;
      showToast(`Saved as "${name}" · ID: ${ident.fingerprint}`);
      await nextAction(signingIdentity);
      return;
    }

    el.identityFingerprint.textContent = ident.fingerprint;
    el.identityForm.hidden = true;
    if (el.identitySavedView) {
      const rolePart = role ? ` · ${role}` : '';
      el.identitySavedSummary.textContent = `✓ Saved as ${name}${rolePart}`;
      el.identitySavedHint.textContent =
        'Share this public ID with a trusted regional coordinator or post it once on your public Facebook page/website to get verified without joining closed groups. Your private key never leaves this device.';
      el.identityEditBtn.textContent = 'Edit';
      el.identityDoneBtn.textContent = 'Done';
      el.identitySavedView.hidden = false;
    } else {
      el.identityModal.hidden = true;
      showToast(`Saved as "${name}" · ID: ${ident.fingerprint}`);
    }
  }

  function syncChainBarVisibility() {
    if (!el.chainBar) return;
    const hasVisible =
      (el.vouchBanner && !el.vouchBanner.hidden) ||
      (el.readonlyBanner && !el.readonlyBanner.hidden) ||
      (el.blockedBanner && !el.blockedBanner.hidden) ||
      (el.donorInboxBox && !el.donorInboxBox.hidden) ||
      (el.ledgerSummaryBar && !el.ledgerSummaryBar.hidden) ||
      (el.techDetailsBox && !el.techDetailsBox.hidden);
    el.chainBar.hidden = !hasVisible;
  }

  function updateChainBar(thread) {
    const blocked = isThreadBlocked(thread);
    if (el.blockedBanner) el.blockedBanner.hidden = !blocked;
    if (!thread || !thread.verifiable) {
      if (el.vouchBanner) el.vouchBanner.hidden = true;
      if (el.readonlyBanner) el.readonlyBanner.hidden = true;
      if (el.donorInboxBox) el.donorInboxBox.hidden = true;
      if (el.ledgerSummaryBar) el.ledgerSummaryBar.hidden = true;
      if (el.techDetailsBox) el.techDetailsBox.hidden = true;
      if (el.threadChainMenuGroup) el.threadChainMenuGroup.hidden = true;
      syncChainBarVisibility();
      return;
    }
    if (el.threadChainMenuGroup) el.threadChainMenuGroup.hidden = false;
    el.chainStatusPill.classList.remove('is-broken');
    el.chainStatusPill.textContent = 'Verifying…';
    el.chainMetaText.textContent = '';

    if (el.vouchBanner) {
      if (thread.waliInvited && !thread.waliConfirmedByMe) {
        el.vouchBanner.hidden = false;
        el.vouchBannerText.textContent =
          '👨‍👩‍👧 You were invited for mutual family sign-off (Person ↔ Wali / Parent). Review this profile and tap "Confirm & Sign".';
        el.vouchBannerBtn.textContent = '✓ Confirm & Sign';
      } else if (thread.vouchInvited && !thread.vouchedByMe) {
        el.vouchBanner.hidden = false;
        const isIntroVouch = thread.listingCategory === 'intro';
        el.vouchBannerText.textContent = isIntroVouch
          ? '🛡️ Coordinator Verification Snapshot — Only Profile Card #1 & Family sign-off are shown (private messages between the 2 parties are never shared with you). Tap "Verify & List Profile" to approve.'
          : 'You were invited to vouch for this listing. Review the thread and tap "Vouch & Sign Off" to verify it on Browse.';
        el.vouchBannerBtn.textContent = isIntroVouch ? '✓ Verify & List Profile' : '✓ Vouch & Sign Off';
      } else if (thread.signInvited && !thread.signedByMe) {
        el.vouchBanner.hidden = false;
        el.vouchBannerText.textContent =
          '📝 You were invited to review & sign this contract. Review the terms and tap "Sign Agreement" to add your signature.';
        el.vouchBannerBtn.textContent = '✓ Sign Agreement';
      } else {
        el.vouchBanner.hidden = true;
      }
    }

    const isReadOnly = Boolean(thread.sync && thread.sync.readOnly);
    const isPublicListing = Boolean(thread.listedOnBoard || thread.listingCategory);
    const isIntroListing = thread.listingCategory === 'intro';
    if (el.inviteVoucherBtn) {
      const introNeedsCoordinator =
        isIntroListing &&
        thread.introMeta &&
        thread.introMeta.waliConfirmed &&
        !thread.introMeta.coordinatorConfirmed;
      el.inviteVoucherBtn.textContent = isIntroListing
        ? introNeedsCoordinator
          ? 'Invite Coordinator to Vouch'
          : 'Invite Wali / Family'
        : isPublicListing
          ? 'Invite Voucher'
          : 'Invite to Sign';
      el.inviteVoucherBtn.hidden = isReadOnly;
    }

    if (el.cosignBtn) el.cosignBtn.hidden = false;
    if (el.challengeBtn) el.challengeBtn.hidden = isReadOnly;
    if (el.readonlyBanner) {
      el.readonlyBanner.hidden = !isReadOnly;
      if (isReadOnly && el.readonlyBannerText) {
        el.readonlyBannerText.textContent =
          '🔒 Read-only public record — messages you send here go privately to the creator\'s Donor Inbox (keeping the public chain clean & spam-free).';
      }
    }

    if (el.donorInboxBox && el.donorInboxList && el.donorInboxSummary) {
      const inbox = !isReadOnly && Array.isArray(thread.donorInbox)
        ? thread.donorInbox.filter((item) => !(item && item.senderFp && isContactBlocked(item.senderFp)))
        : [];
      if (inbox.length > 0) {
        el.donorInboxBox.hidden = false;
        el.donorInboxSummary.textContent = isIntroListing
          ? `📥 Incoming Family Inquiries (${inbox.length})`
          : `📥 Incoming Donor Inquiries (${inbox.length})`;
        el.donorInboxList.innerHTML = '';
        for (const item of inbox) {
          const row = document.createElement('div');
          row.className = 'donor-inbox-item';
          const hdr = document.createElement('div');
          hdr.className = 'donor-inbox-meta';
          hdr.textContent = `${item.senderName || 'Donor'}${item.senderFp ? ` (${item.senderFp})` : ''} · ${formatTime(item.receivedAt || item.createdAt)}`;
          const body = document.createElement('div');
          body.className = 'donor-inbox-text';
          body.textContent = item.text;
          row.append(hdr, body);

          const isClaim = item.kind === 'donation_claim' && Number(item.amount) > 0;
          const claimRef = isClaim ? String(item.ref || '').trim().toUpperCase() : '';
          const claimCur = isClaim ? String(item.currency || 'USD').toUpperCase() : 'USD';
          if (isClaim) {
            const pill = document.createElement('div');
            pill.className = 'donor-claim-pill';
            pill.setAttribute('translate', 'no');
            pill.textContent = `💰 Claimed: +${formatFundNum(item.amount)} ${claimCur}${claimRef ? ` · ${claimRef}` : ''} (${item.method || 'Transfer'})`;
            row.appendChild(pill);
          }

          const actionsDiv = document.createElement('div');
          actionsDiv.className = 'donor-inbox-actions';

          if (isClaim) {
            const alreadyLogged = claimRef
              ? (thread.messages || []).some(
                  (m) => m && m.kind === 'ledger' && m.ledger && String(m.ledger.ref || '').trim().toUpperCase() === claimRef
                )
              : false;
            if (alreadyLogged) {
              const badge = document.createElement('span');
              badge.className = 'donor-claim-confirmed';
              badge.textContent = '✓ Logged in Ledger';
              actionsDiv.appendChild(badge);
            } else {
              const confirmBtn = document.createElement('button');
              confirmBtn.type = 'button';
              confirmBtn.className = 'btn btn-primary small-btn';
              confirmBtn.textContent = '✓ Confirm & Sign into Ledger';
              confirmBtn.addEventListener('click', async () => {
                confirmBtn.disabled = true;
                try {
                  const ident = await ensureIdentity();
                  const entryText = `Confirmed donation from ${item.senderName || 'Donor'} via ${item.method || 'Transfer'}${item.note ? `\n${item.note}` : ''}`;
                  const node = await window.ThreadsChain.createSignedNode({
                    thread,
                    identity: ident,
                    text: entryText,
                    attachments: [],
                    kind: 'ledger',
                    ledger: {
                      direction: 'in',
                      amount: Number(item.amount),
                      currency: claimCur,
                      ref: claimRef || window.ThreadsChain.generateRefCode(),
                    },
                    id: createId(),
                  });
                  thread.messages.push(node);
                  thread.updatedAt = node.createdAt;
                  await persistState();
                  if (thread.sync && !thread.sync.readOnly) syncPushThread(thread);
                  renderActiveThread({ scrollToBottom: true });
                  showToast(`✓ Confirmed +${formatFundNum(item.amount)} ${claimCur} (${claimRef})`);
                } catch (err) {
                  confirmBtn.disabled = false;
                  showToast((err && err.message) || 'Could not confirm donation.');
                }
              });
              actionsDiv.appendChild(confirmBtn);
            }
          }

          if (item.senderFp && /^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/i.test(String(item.senderFp).trim())) {
            const replyBtn = document.createElement('button');
            replyBtn.type = 'button';
            replyBtn.className = 'btn btn-ghost small-btn';
            replyBtn.textContent = 'Reply Privately';
            replyBtn.addEventListener('click', () => {
              openOrCreateContactThread(item.senderFp, item.senderName || 'Donor', {
                prefill: `Re: ${getThreadDisplayTitle(thread)}\n`,
              });
            });
            actionsDiv.appendChild(replyBtn);
          }

          if (actionsDiv.childNodes.length > 0) row.appendChild(actionsDiv);
          el.donorInboxList.appendChild(row);
        }
      } else {
        el.donorInboxBox.hidden = true;
      }
    }

    // Render Ledger Summary Bar
    const ledger = window.ThreadsChain.computeLedgerSummary(thread);
    el.ledgerSummaryBar.innerHTML = '';
    if (ledger.length > 0) {
      el.ledgerSummaryBar.hidden = false;
      for (const l of ledger) {
        const item = document.createElement('span');
        item.className = 'ledger-sum-item';
        const inEl = document.createElement('span');
        inEl.className = 'ledger-in-text';
        inEl.textContent = `In: +${l.totalIn.toFixed(2)} ${l.currency}`;
        const outEl = document.createElement('span');
        outEl.className = 'ledger-out-text';
        outEl.textContent = `Out: -${l.totalOut.toFixed(2)} ${l.currency}`;
        const balEl = document.createElement('span');
        balEl.textContent = `Bal: ${l.balance.toFixed(2)} ${l.currency}`;
        item.append(inEl, outEl, balEl);
        el.ledgerSummaryBar.appendChild(item);
      }
      const csvBtn = document.createElement('button');
      csvBtn.type = 'button';
      csvBtn.className = 'btn btn-ghost small-btn';
      csvBtn.textContent = 'Export CSV';
      csvBtn.title = 'Download verified ledger entries as CSV';
      csvBtn.addEventListener('click', () => {
        window.ThreadsUI.exportLedgerCsv(getThreadDisplayTitle(thread), thread.messages || []);
      });
      el.ledgerSummaryBar.appendChild(csvBtn);
    } else {
      el.ledgerSummaryBar.hidden = true;
    }

    // Show Status progression + Voucher finder + Unlist controls for the creator of a live Browse listing
    if (thread.listedOnBoard && thread.deleteToken && !isReadOnly && thread.listingCategory !== 'intro') {
      el.ledgerSummaryBar.hidden = false;
      const st = thread.listingStatus || 'open';
      const hasCosign = (thread.messages || []).some((m) => m && m.kind === 'cosign');

      const stPill = document.createElement('span');
      stPill.className = `listing-status-pill is-${st}`;
      stPill.textContent = st === 'delivered' ? '✓ Delivered' : st === 'in_progress' ? '◐ In Progress' : '● Open';
      el.ledgerSummaryBar.appendChild(stPill);

      if (st === 'open') {
        const inProgBtn = document.createElement('button');
        inProgBtn.type = 'button';
        inProgBtn.className = 'btn btn-ghost small-btn';
        inProgBtn.textContent = 'Mark In Progress';
        inProgBtn.addEventListener('click', () => advanceBrowseListingStatus(thread, 'in_progress'));
        el.ledgerSummaryBar.appendChild(inProgBtn);

        if (!hasCosign) {
          const findVoucherBtn = document.createElement('button');
          findVoucherBtn.type = 'button';
          findVoucherBtn.className = 'btn btn-ghost small-btn';
          findVoucherBtn.textContent = 'Find a Voucher';
          findVoucherBtn.addEventListener('click', () => openVouchersPickerDialog(thread));
          el.ledgerSummaryBar.appendChild(findVoucherBtn);
        }

        const unlistBtn = document.createElement('button');
        unlistBtn.type = 'button';
        unlistBtn.className = 'btn btn-ghost small-btn';
        unlistBtn.style.color = 'var(--danger)';
        unlistBtn.textContent = 'Unlist from Browse';
        unlistBtn.title =
          'Only open listings can be unlisted — In Progress or Delivered donations stay public for audit transparency';
        unlistBtn.addEventListener('click', () => unlistBrowseListing(thread));
        el.ledgerSummaryBar.appendChild(unlistBtn);
      } else if (st === 'in_progress') {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-primary small-btn';
        delBtn.textContent = '✓ Mark Delivered';
        delBtn.addEventListener('click', () => advanceBrowseListingStatus(thread, 'delivered'));
        el.ledgerSummaryBar.appendChild(delBtn);
      }
    }

    syncChainBarVisibility();

    // Simple, non-tech 2-button bar for Family Introductions: Send to Wali to Sign + Send to Voucher to Sign
    if (thread.listingCategory === 'intro' && thread.introMeta && !thread.coordinatorSnapshotOnly) {
      el.ledgerSummaryBar.hidden = false;

      if (thread.introMeta.waliConfirmed) {
        const waliChip = document.createElement('span');
        waliChip.className = 'trust-tier-badge is-trusted';
        waliChip.textContent = `✓ Wali signed: ${thread.introMeta.waliName}`;
        el.ledgerSummaryBar.appendChild(waliChip);
      } else {
        const waliBtn = document.createElement('button');
        waliBtn.type = 'button';
        waliBtn.className = 'intro-step-btn';
        waliBtn.textContent = 'Send to Wali to Sign';
        waliBtn.addEventListener('click', () => handleInviteVoucher('wali'));
        el.ledgerSummaryBar.appendChild(waliBtn);
      }

      if (thread.introMeta.coordinatorConfirmed) {
        const coordChip = document.createElement('span');
        coordChip.className = 'trust-tier-badge is-trusted';
        coordChip.textContent = `✓ Voucher signed: ${thread.introMeta.coordinatorName}`;
        el.ledgerSummaryBar.appendChild(coordChip);
      } else {
        const vouchBtn = document.createElement('button');
        vouchBtn.type = 'button';
        vouchBtn.className = 'intro-step-btn';
        vouchBtn.textContent = 'Send to Voucher to Sign';
        vouchBtn.addEventListener('click', () => handleInviteVoucher('voucher'));
        el.ledgerSummaryBar.appendChild(vouchBtn);
      }
    }

    const threadIdAtCall = thread.id;
    window.ThreadsChain.verifyThreadChain(thread)
      .then((res) => {
        const current = getActiveThread();
        if (!current || current.id !== threadIdAtCall) return;
        if (res.valid) {
          const lastMsg = thread.messages[thread.messages.length - 1];
          const waitingForProof = lastMsg && lastMsg.kind === 'challenge';
          el.chainStatusPill.classList.remove('is-broken', 'is-waiting');
          if (waitingForProof) {
            el.chainStatusPill.classList.add('is-waiting');
            el.chainStatusPill.textContent = t('waitingProof');
          } else {
            el.chainStatusPill.textContent = t('verifiedOk');
          }

          const introsPill = document.getElementById('intros-verified-pill');
          if (introsPill) {
            introsPill.hidden = false;
            introsPill.classList.remove('is-broken');
            introsPill.textContent = el.chainStatusPill.textContent;
          }

          const anchors = thread.anchors || [];
          const btcAnchors = anchors.filter((a) => a.status === 'bitcoin_anchored');
          const anchorNote = btcAnchors.length
            ? ` · Bitcoin (${btcAnchors.length})`
            : anchors.length
              ? ` · Local timestamp`
              : '';
          const liveNote = thread.sync ? ' · Live E2EE Sync' : '';
          el.chainMetaText.textContent = `SHA-256: ${res.tipHash.slice(0, 14)}… · ${res.checkedNodes}${anchorNote}${liveNote}`;

          // Render Participants strip inside Technical Details (toggled by clicking ✓ Verified)
          el.participantsStrip.innerHTML = '';
          if (res.participants.length > 0) {
            el.participantsStrip.hidden = false;
            for (const p of res.participants) {
              const chip = document.createElement('span');
              chip.className = 'participant-chip';
              chip.title = `Verification ID: ${p.fingerprint}`;
              const strong = document.createElement('strong');
              strong.textContent = p.role ? `${p.name} (${p.role})` : p.name;
              const cnt = document.createTextNode(` · ${p.count}`);
              chip.append(strong, cnt);
              el.participantsStrip.appendChild(chip);
            }
          } else {
            el.participantsStrip.hidden = true;
          }
        } else {
          el.chainStatusPill.classList.remove('is-waiting');
          el.chainStatusPill.classList.add('is-broken');
          el.chainStatusPill.textContent = '⚠ Warning — Record was altered';
          const introsPill = document.getElementById('intros-verified-pill');
          if (introsPill) {
            introsPill.hidden = false;
            introsPill.classList.add('is-broken');
            introsPill.textContent = el.chainStatusPill.textContent;
          }
          el.chainMetaText.textContent = res.reason || 'Integrity check failed';
          el.participantsStrip.hidden = true;
        }
        el.chainDetailsRow.hidden = el.ledgerSummaryBar.hidden;
      })
      .catch(() => {
        el.chainStatusPill.classList.add('is-broken');
        el.chainStatusPill.textContent = 'Verification Error';
      });
  }

  async function handleOpenCertificate() {
    const thread = getActiveThread();
    if (!thread || !thread.verifiable) return;
    const verification = await window.ThreadsChain.verifyThreadChain(thread);
    const certHtml = window.ThreadsPublish.generateCertificateHtml(thread, verification);
    const win = window.open('', '_blank');
    if (win) {
      win.document.open();
      win.document.write(certHtml);
      win.document.close();
    } else {
      const slug = thread.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'thread';
      downloadFile(`${slug}-certificate.html`, certHtml, 'text/html;charset=utf-8');
      showToast('Audit Certificate downloaded (popup blocked)');
    }
  }

  async function handleChallengeThread() {
    const thread = getActiveThread();
    if (!thread || !thread.verifiable) return;
    await requireNamedIdentity(async (identity) => {
      const code = window.ThreadsChain.generateChallengeCode();
      const note = window.prompt(
        `Ask for fresh physical proof using code "${code}".\nWhat should they show in the photo or video?`,
        'Photo holding this code next to the school sign or labeled equipment'
      );
      if (note === null) return;

      const text = note.trim() ? `${code} — ${note.trim()}` : code;
      const node = await window.ThreadsChain.createSignedNode({
        thread,
        identity,
        text,
        attachments: [],
        kind: 'challenge',
        id: createId(),
      });
      thread.messages.push(node);
      thread.updatedAt = node.createdAt;
      await persistState();
      if (thread.sync) syncPushThread(thread);
      renderThreadList();
      renderActiveThread({ scrollToBottom: true });
      showToast(`Proof request ${code} added`);
    });
  }

  async function upgradeBoardListingWithVouch(thread, identity, tipHash) {
    const relayUrl = getEffectiveRelayUrl();
    const label = identity.role
      ? `${identity.displayName} (${identity.role})`
      : identity.displayName;
    const today = new Date().toISOString().slice(0, 10);

    // Update localStorage board if present on this device
    try {
      const BOARD_KEY = 'threads_board_local_v1';
      const raw = localStorage.getItem(BOARD_KEY);
      if (raw) {
        const board = JSON.parse(raw);
        if (board && Array.isArray(board.requests)) {
          const prefix = `${thread.id.slice(0, 12)}-`;
          board.requests = board.requests.map((item) => {
            if (!item || !item.id) return item;
            const matches =
              (thread.listingId && item.id === thread.listingId) ||
              item.id.startsWith(prefix);
            if (!matches) return item;
            const milestones = Array.isArray(item.milestones) ? [...item.milestones] : [];
            milestones.push({
              date: today,
              labelEn: `Vouched & signed off by ${label} (${identity.fingerprint})`,
            });
            return {
              ...item,
              vouchedBy: label,
              voucherFingerprint: identity.fingerprint,
              vouchedAt: today,
              ...(tipHash ? { tipHash } : {}),
              milestones,
            };
          });
          localStorage.setItem(BOARD_KEY, JSON.stringify(board));
        }
      }
    } catch {
      // ignore
    }

    // Upgrade shared Cloudflare board globally
    if (!relayUrl) return false;
    try {
      const res = await fetch(`${relayUrl.replace(/\/+$/, '')}/board/requests/vouch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listingId: thread.listingId || '',
          threadId: thread.id,
          voucherName: identity.displayName,
          voucherRole: identity.role || '',
          voucherFingerprint: identity.fingerprint,
          tipHash: tipHash || '',
        }),
      });
      if (!res.ok) return false;
      const data = await res.json();
      return Boolean(data && data.updated);
    } catch {
      return false;
    }
  }

  async function handleInviteVoucher(forcedRole = '') {
    const thread = getActiveThread();
    if (!thread || !thread.verifiable) return;
    const isAr = window.ThreadsI18n && window.ThreadsI18n.getLang() === 'ar';
    const isPublicListing = Boolean(thread.listedOnBoard || thread.listingCategory);
    const isIntroListing = thread.listingCategory === 'intro';
    const roleMode = typeof forcedRole === 'string' ? forcedRole : '';

    const introNeedsCoordinator =
      isIntroListing &&
      (roleMode === 'voucher' ||
        (!roleMode &&
          thread.introMeta &&
          thread.introMeta.waliConfirmed &&
          !thread.introMeta.coordinatorConfirmed));

    const relayUrl = getEffectiveRelayUrl();
    const baseAppUrl = isIntroListing
      ? `${window.location.origin}${window.location.pathname}?app=intros`
      : `${window.location.origin}${window.location.pathname}`;
    let inviteLink = '';

    // For Family Introductions Coordinator approval: send a SNAPSHOT of Node #1 + Family metadata ONLY.
    // Never share thread.sync (syncKey / writeToken) with the Coordinator so they can NEVER read
    // private messages between the two parties or incoming family inquiries!
    if (isIntroListing && introNeedsCoordinator && window.ThreadsChain && window.ThreadsChain.encodeThreadForLink) {
      try {
        const snapshotThread = {
          id: thread.id,
          title: thread.title,
          color: thread.color,
          verifiable: true,
          genesisHash: thread.genesisHash,
          createdAt: thread.createdAt,
          updatedAt: thread.messages[0] ? thread.messages[0].createdAt : thread.createdAt,
          listingCategory: thread.listingCategory,
          listingId: thread.listingId,
          listedOnBoard: false,
          introMeta: thread.introMeta,
          pendingIntroItem: thread.pendingIntroItem,
          coordinatorSnapshotOnly: true,
          anchors: [],
          messages: thread.messages.slice(0, 1),
        };
        const enc = await window.ThreadsChain.encodeThreadForLink(snapshotThread);
        if (enc && enc.fitsInUrl && enc.encoded) {
          inviteLink = `${baseAppUrl}#record=${enc.encoded}&vouch=1`;
        }
      } catch {
        inviteLink = '';
      }
    } else if (relayUrl && window.ThreadsSync) {
      try {
        await window.ThreadsSync.ensureThreadSyncMeta(thread, relayUrl);
        await window.ThreadsSync.pushThread(thread);
        await persistState();
        restartSyncPolling();
        const liveUrl = window.ThreadsSync.createLiveActionLink(baseAppUrl, thread, { includeWrite: true });
        if (liveUrl) {
          const param = isIntroListing
            ? 'wali=1'
            : isPublicListing
              ? 'vouch=1'
              : 'sign=1';
          inviteLink = `${liveUrl}&${param}`;
        }
      } catch {
        inviteLink = '';
      }
    }

    if (!inviteLink) {
      showToast('Could not create invite link — check connection.');
      return;
    }

    const shareMsg = isIntroListing
      ? introNeedsCoordinator
        ? `Hi, could you please verify & vouch for this family introduction "${thread.title}" as a Trusted Coordinator on Threads so it can be listed? Open this encrypted link and tap "Verify & List Profile":\n${inviteLink}`
        : `Hi, you are invited for mutual family sign-off (Person ↔ Wali) on "${thread.title}" on Threads. Open this encrypted link and tap "Confirm & Sign":\n${inviteLink}`
      : isPublicListing
        ? `Hi, could you please vouch & sign off for "${thread.title}" on Threads so donors can verify it? Open this encrypted link and tap "Vouch & Sign Off":\n${inviteLink}`
        : `Hi, please review and sign our contract/agreement "${thread.title}" on Threads. Open this encrypted link and tap "Sign Agreement":\n${inviteLink}`;

    if (navigator.share) {
      try {
        await navigator.share({ title: thread.title, text: shareMsg, url: inviteLink });
        return;
      } catch {
        // fall back to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(shareMsg);
      showToast(
        isPublicListing
          ? '✓ Voucher invite message & link copied — paste into WhatsApp for the school principal or NGO!'
          : '✓ Contract signing invite copied — send to any party or witness to review & sign!',
        5000
      );
    } catch {
      window.prompt('Copy invite link:', shareMsg);
    }
  }

  async function handleCosignThread() {
    const thread = getActiveThread();
    if (!thread || !thread.verifiable) return;
    await requireNamedIdentity(async (identity) => {
      const node = await window.ThreadsChain.createSignedNode({
        thread,
        identity,
        text: `Signed off on this record up to entry #${thread.messages.length}`,
        attachments: [],
        kind: 'cosign',
        id: createId(),
      });
      thread.messages.push(node);
      thread.updatedAt = node.createdAt;
      thread.participated = true;
      thread.joinedAsViewer = false;
      if (thread.vouchInvited) {
        thread.vouchedByMe = true;
      }
      if (thread.signInvited) {
        thread.signedByMe = true;
      }
      const firstAuthorFp =
        thread.messages[0] && thread.messages[0].author
          ? thread.messages[0].author.fingerprint
          : '';
      let newlyListedIntro = false;
      let introToastOverride = '';

      if (thread.listingCategory === 'intro') {
        const signerLabel = identity.role
          ? `${identity.displayName} (${identity.role})`
          : identity.displayName;
        const trustedVoucher = await findTrustedVoucher(identity.fingerprint);
        thread.introMeta = { ...(thread.introMeta || {}) };

        // 1. If signer is a registered Trusted Coordinator (in vouchers.json), record coordinator approval
        if (trustedVoucher) {
          thread.introMeta.coordinatorConfirmed = true;
          thread.introMeta.coordinatorName = trustedVoucher.legalName || trustedVoucher.name || signerLabel;
          thread.introMeta.coordinatorFingerprint = identity.fingerprint;
        } else if (thread.vouchInvited && !thread.introMeta.coordinatorConfirmed) {
          introToastOverride = `⚠ Signature saved, but your ID (${identity.fingerprint}) is not registered in trusted vouchers.json yet — only a registered coordinator can publish.`;
        }

        // 2. If invited as Wali/Family (or independent family signer before Wali confirmed), record mutual family sign-off
        const isFamilyCounterSigner =
          Boolean(thread.waliInvited) ||
          (!trustedVoucher && !thread.vouchInvited && firstAuthorFp && firstAuthorFp !== identity.fingerprint);
        if (isFamilyCounterSigner && !thread.introMeta.waliConfirmed) {
          thread.waliConfirmedByMe = true;
          thread.introMeta.waliConfirmed = true;
          thread.introMeta.waliName = signerLabel;
          thread.introMeta.waliFingerprint = identity.fingerprint;
        }

        // 3. Publish ONLY when BOTH Family mutual sign-off AND Trusted Coordinator (vouchers.json) are confirmed!
        const readyToPublish =
          Boolean(thread.introMeta.waliConfirmed) &&
          Boolean(thread.introMeta.waliFingerprint) &&
          Boolean(thread.introMeta.coordinatorConfirmed) &&
          Boolean(thread.introMeta.coordinatorFingerprint);

        const relayUrl = getEffectiveRelayUrl();
        if (readyToPublish && thread.pendingIntroItem && !thread.listedOnBoard) {
          const finalItem = {
            ...thread.pendingIntroItem,
            waliConfirmed: true,
            waliName: thread.introMeta.waliName,
            waliFingerprint: thread.introMeta.waliFingerprint,
            coordinatorConfirmed: true,
            coordinatorName: thread.introMeta.coordinatorName,
            coordinatorFingerprint: thread.introMeta.coordinatorFingerprint,
            vouchedBy: thread.introMeta.coordinatorName,
            voucherFingerprint: thread.introMeta.coordinatorFingerprint,
          };
          let serverAccepted = false;
          if (relayUrl) {
            try {
              const pRes = await fetch(`${relayUrl.replace(/\/+$/, '')}/board/intros`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ item: finalItem }),
              });
              serverAccepted = pRes.ok;
            } catch {
              serverAccepted = false;
            }
          }
          if (serverAccepted) {
            try {
              const INTROS_KEY = 'threads_intros_local_v1';
              const raw = localStorage.getItem(INTROS_KEY);
              const parsed = raw ? JSON.parse(raw) : { version: 1, isDemo: false, profiles: [] };
              const prev = Array.isArray(parsed.profiles)
                ? parsed.profiles.filter((p) => p && p.id !== finalItem.id)
                : [];
              localStorage.setItem(
                INTROS_KEY,
                JSON.stringify({ version: 1, isDemo: false, profiles: [finalItem, ...prev] })
              );
            } catch {
              // ignore
            }
            thread.listedOnBoard = true;
            thread.listedAt = Date.now();
            delete thread.pendingIntroItem;
            newlyListedIntro = true;

            const listedNotice = await window.ThreadsChain.createSignedNode({
              thread,
              identity,
              text: `✓ Fully verified (Family: ${thread.introMeta.waliName} + Trusted Coordinator: ${thread.introMeta.coordinatorName}) — Profile is now live in Family Introductions!`,
              attachments: [],
              kind: 'system',
              ledger: null,
              id: createId(),
            });
            thread.messages.push(listedNotice);
            thread.updatedAt = listedNotice.createdAt;
          } else {
            introToastOverride = '⚠ Server rejected listing — verify the Coordinator ID is registered in vouchers.json.';
          }
        } else if (!thread.listedOnBoard && thread.introMeta.waliConfirmed && !thread.introMeta.coordinatorConfirmed && isFamilyCounterSigner) {
          const nextNotice = await window.ThreadsChain.createSignedNode({
            thread,
            identity,
            text: `⏳ Family mutual signature recorded (${signerLabel}). Final step before listing: Tap "Invite Coordinator to Vouch" above so a Trusted Coordinator / Imam / Elder (in vouchers.json) can verify and publish.`,
            attachments: [],
            kind: 'system',
            ledger: null,
            id: createId(),
          });
          thread.messages.push(nextNotice);
          thread.updatedAt = nextNotice.createdAt;
        }
      }
      await persistState();
      if (thread.sync) syncPushThread(thread);

      // Auto-anchor Bitcoin OpenTimestamps proof in background on Sign Off (non-blocking, works offline too)
      if (window.ThreadsChain && window.ThreadsChain.anchorToBitcoin) {
        window.ThreadsChain.anchorToBitcoin(thread)
          .then(async (res) => {
            if (res && res.anchor) {
              thread.anchors = thread.anchors || [];
              thread.anchors.push(res.anchor);
              await persistState();
              if (thread.sync) syncPushThread(thread);
              if (state.activeThreadId === thread.id) updatePutOnChainButton(thread);
            }
          })
          .catch(() => { });
      }

      // If co-signing a listed Browse thread (not intro), upgrade Browse listing live
      const isIndependentVoucher =
        thread.listingCategory !== 'intro' &&
        (Boolean(thread.vouchInvited) ||
          (firstAuthorFp && firstAuthorFp !== identity.fingerprint));
      let upgradedBoard = false;
      if (isIndependentVoucher) {
        upgradedBoard = await upgradeBoardListingWithVouch(thread, identity, node.nodeHash);
      }

      renderThreadList();
      renderActiveThread({ scrollToBottom: true });
      showToast(
        introToastOverride
          ? introToastOverride
          : newlyListedIntro
            ? `✓ Verified as ${identity.displayName} — Profile is now live in Family Introductions!`
            : upgradedBoard
              ? `✓ Vouched & signed off as ${identity.displayName} — Browse badge upgraded!`
              : `Signed off as ${identity.displayName}`,
        5000
      );
    });
  }

  function updatePutOnChainButton(thread) {
    if (!thread) return;
    const isPublicThread = Boolean(thread.listedOnBoard || thread.listingCategory || thread.published);
    el.putOnChainBtn.hidden = isPublicThread;
    if (isPublicThread) return;
    if (!thread.verifiable) {
      el.putOnChainBtn.classList.remove('is-published');
      el.putOnChainLabel.textContent = t('lockAndTimestamp');
      el.putOnChainBtn.title = 'Anchor only a private SHA-256 proof hash on Bitcoin — your messages stay private on this device';
      return;
    }
    const anchors = thread.anchors || [];
    const latestAnchor = anchors[anchors.length - 1];
    const isUpToDate =
      latestAnchor &&
      latestAnchor.nodeIndex === (thread.messages || []).length &&
      (thread.messages || []).length > 0;
    el.putOnChainBtn.classList.toggle('is-published', Boolean(isUpToDate));
    el.putOnChainLabel.textContent = isUpToDate ? t('timestamped') : t('lockAndTimestamp');
    el.putOnChainBtn.title = isUpToDate
      ? 'Timestamped at latest entry (click to create a fresh timestamp)'
      : 'Permanently timestamp the latest entries';
  }

  async function handlePutOnChainClick() {
    const thread = getActiveThread();
    if (!thread) return;

    if (!thread.verifiable) {
      const confirmed = window.confirm(
        'Anchor proof on Bitcoin (OpenTimestamps)?\n\n' +
        '• Locks this thread so messages cannot be edited or deleted\n' +
        '• Anchors only a 32-byte SHA-256 hash on Bitcoin (never your text or files)\n' +
        '• It is mathematically impossible to reverse a SHA-256 hash back into a message — nobody looking at Bitcoin can tell what it is or even that it came from Threads.\n' +
        '• Proves these messages existed at this exact time (free & permanent)'
      );
      if (!confirmed) return;

      await requireNamedIdentity(async (identity) => {
        el.putOnChainBtn.disabled = true;
        el.putOnChainLabel.textContent = 'Locking…';
        try {
          cancelEdit();
          await window.ThreadsChain.sealThreadToChain(thread, identity);
          const res = await window.ThreadsChain.anchorToBitcoin(thread);
          thread.anchors.push(res.anchor);
          await persistState();
          renderThreadList();
          renderActiveThread({ scrollToBottom: false });
          showToast(
            res.ok
              ? 'Locked & permanently timestamped!'
              : 'Locked & local timestamp proof saved!'
          );
        } catch (err) {
          showToast(err.message || 'Could not lock record');
        } finally {
          el.putOnChainBtn.disabled = false;
          updatePutOnChainButton(thread);
        }
      });
      return;
    }

    const confirmed = window.confirm(
      'Anchor proof on Bitcoin (OpenTimestamps)?\n\n' +
      '• Anchors only a 32-byte SHA-256 hash on Bitcoin (never your text or files)\n' +
      '• It is mathematically impossible to reverse a SHA-256 hash back into a message — nobody looking at Bitcoin can tell what it is or even that it came from Threads.\n' +
      '• Proves all messages up to now existed at this exact time (free & permanent)'
    );
    if (!confirmed) return;

    await handleAnchorBitcoin();
    updatePutOnChainButton(thread);
  }

  async function handleAnchorBitcoin() {
    const thread = getActiveThread();
    if (!thread || !thread.verifiable) return;

    el.anchorBtcBtn.disabled = true;
    el.anchorBtcBtn.textContent = 'Anchoring…';
    try {
      const res = await window.ThreadsChain.anchorToBitcoin(thread);
      thread.anchors = thread.anchors || [];
      thread.anchors.push(res.anchor);
      await persistState();
      updateChainBar(thread);
      if (res.ok) {
        showToast('Anchored to Bitcoin via OpenTimestamps!');
      } else {
        showToast('Saved local SHA-256 checkpoint (OpenTimestamps unreachable)');
      }
    } catch (err) {
      showToast(err.message || 'Could not anchor thread');
    } finally {
      el.anchorBtcBtn.disabled = false;
      el.anchorBtcBtn.textContent = 'Re-timestamp now';
    }
  }

  async function shareOrDownloadFile(filename, content, mimeType, shareTitle, shareText) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
    if (typeof File !== 'undefined' && navigator.share && navigator.canShare) {
      try {
        const file = new File([blob], filename, { type: mimeType });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: shareTitle || filename,
            text: shareText || '',
            files: [file],
          });
          return 'shared';
        }
      } catch (err) {
        if (err && err.name === 'AbortError') return 'cancelled';
        // Fallback to download
      }
    }
    downloadFile(filename, content, mimeType);
    return 'downloaded';
  }

  async function handlePassSignedThread() {
    const thread = getActiveThread();
    if (!thread || !thread.verifiable) return;
    try {
      const bundle = await window.ThreadsChain.exportSignedThreadBundle(thread);
      const slug = thread.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'thread';
      const outcome = await shareOrDownloadFile(
        `${slug}.vthread.json`,
        JSON.stringify(bundle, null, 2),
        'application/json',
        thread.title,
        `Open this shared record in Threads to verify and sign off.`
      );
      if (outcome === 'shared') showToast('Shared via device share sheet');
      else if (outcome === 'downloaded') showToast('File saved — send it via WhatsApp or Email');
    } catch {
      showToast('Could not export signed thread');
    }
  }

  // ---------- Photo Redaction / Privacy Pixelation Brush ----------
  function openRedactModal(pendingId) {
    const item = pendingAttachments.find((p) => p.id === pendingId);
    if (!item || !item.previewUrl) return;
    redactTargetId = pendingId;
    redactUndoStack = [];

    const img = new Image();
    img.onload = () => {
      redactOriginalImg = img;
      const maxDim = 1400;
      let w = img.naturalWidth || img.width;
      let h = img.naturalHeight || img.height;
      if (w > maxDim || h > maxDim) {
        const scale = maxDim / Math.max(w, h);
        w = Math.round(w * scale);
        h = Math.round(h * scale);
      }
      el.redactCanvas.width = w;
      el.redactCanvas.height = h;
      const ctx = el.redactCanvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, w, h);
      el.redactModal.hidden = false;
    };
    img.src = item.previewUrl;
  }

  function closeRedactModal() {
    el.redactModal.hidden = true;
    redactTargetId = null;
    redactOriginalImg = null;
    redactUndoStack = [];
    isRedacting = false;
  }

  function pushRedactSnapshot() {
    const ctx = el.redactCanvas.getContext('2d', { willReadFrequently: true });
    const snap = ctx.getImageData(0, 0, el.redactCanvas.width, el.redactCanvas.height);
    redactUndoStack.push(snap);
    if (redactUndoStack.length > 20) redactUndoStack.shift();
  }

  function pixelateAtCanvasPoint(cx, cy) {
    const ctx = el.redactCanvas.getContext('2d', { willReadFrequently: true });
    const w = el.redactCanvas.width;
    const h = el.redactCanvas.height;
    const brushDisplay = Number(el.redactBrushSize.value) || 38;
    const rect = el.redactCanvas.getBoundingClientRect();
    const scale = rect.width ? w / rect.width : 1;
    const radius = Math.max(12, Math.round((brushDisplay * scale) / 2));
    const blockSize = Math.max(8, Math.round(radius / 2.2));

    const x0 = Math.max(0, Math.floor((cx - radius) / blockSize) * blockSize);
    const y0 = Math.max(0, Math.floor((cy - radius) / blockSize) * blockSize);
    const x1 = Math.min(w, Math.ceil((cx + radius) / blockSize) * blockSize);
    const y1 = Math.min(h, Math.ceil((cy + radius) / blockSize) * blockSize);

    const imgData = ctx.getImageData(x0, y0, x1 - x0, y1 - y0);
    const data = imgData.data;
    const rw = x1 - x0;
    const rh = y1 - y0;

    for (let by = 0; by < rh; by += blockSize) {
      for (let bx = 0; bx < rw; bx += blockSize) {
        const centerX = x0 + bx + blockSize / 2;
        const centerY = y0 + by + blockSize / 2;
        if (Math.hypot(centerX - cx, centerY - cy) > radius) continue;

        let r = 0, g = 0, b = 0, count = 0;
        const maxY = Math.min(rh, by + blockSize);
        const maxX = Math.min(rw, bx + blockSize);
        for (let py = by; py < maxY; py++) {
          for (let px = bx; px < maxX; px++) {
            const idx = (py * rw + px) * 4;
            r += data[idx];
            g += data[idx + 1];
            b += data[idx + 2];
            count++;
          }
        }
        if (count === 0) continue;
        r = Math.round(r / count);
        g = Math.round(g / count);
        b = Math.round(b / count);

        for (let py = by; py < maxY; py++) {
          for (let px = bx; px < maxX; px++) {
            const idx = (py * rw + px) * 4;
            data[idx] = r;
            data[idx + 1] = g;
            data[idx + 2] = b;
          }
        }
      }
    }
    ctx.putImageData(imgData, x0, y0);
  }

  function getCanvasCoords(e) {
    const rect = el.redactCanvas.getBoundingClientRect();
    const scaleX = el.redactCanvas.width / rect.width;
    const scaleY = el.redactCanvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  function handleRedactUndo() {
    if (redactUndoStack.length === 0) return;
    const snap = redactUndoStack.pop();
    const ctx = el.redactCanvas.getContext('2d', { willReadFrequently: true });
    ctx.putImageData(snap, 0, 0);
  }

  function handleRedactReset() {
    if (!redactOriginalImg) return;
    pushRedactSnapshot();
    const ctx = el.redactCanvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(redactOriginalImg, 0, 0, el.redactCanvas.width, el.redactCanvas.height);
  }

  function handleRedactSave() {
    const item = pendingAttachments.find((p) => p.id === redactTargetId);
    if (!item) {
      closeRedactModal();
      return;
    }
    const outMime = item.mime === 'image/png' ? 'image/png' : 'image/jpeg';
    el.redactCanvas.toBlob(
      (blob) => {
        if (!blob) {
          closeRedactModal();
          return;
        }
        const newFile =
          typeof File !== 'undefined'
            ? new File([blob], item.name, { type: outMime })
            : blob;
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
        item.file = newFile;
        item.mime = outMime;
        item.size = blob.size;
        item.previewUrl = URL.createObjectURL(blob);
        renderPendingAttachments();
        closeRedactModal();
        showToast('Privacy blur applied');
      },
      outMime,
      0.92
    );
  }

  function handleImportSignedThread(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const bundle = JSON.parse(String(reader.result));
        const res = await window.ThreadsChain.validateIncomingSignedThread(bundle, state.threads);

        // Save any embedded media blobs into IndexedDB
        for (const item of bundle.media || []) {
          if (!item || !item.id || !item.base64) continue;
          const existingBlob = await window.ThreadsStorage.getMediaBlob(item.id);
          if (existingBlob) continue;
          const bytes = window.ThreadsCrypto.base64ToBytes(item.base64);
          const blob = new Blob([bytes], { type: item.mime || 'application/octet-stream' });
          await window.ThreadsStorage.saveMedia(item, blob);
        }

        if (res.action === 'merge') {
          state.threads = state.threads.map((t) => (t.id === res.thread.id ? res.thread : t));
          showToast(
            res.addedCount > 0
              ? `Verified & merged ${res.addedCount} new signed node(s)`
              : 'Verified thread is already up to date'
          );
        } else {
          state.threads.unshift(res.thread);
          showToast(`Imported verified thread (${res.addedCount} signed nodes)`);
        }

        state.activeThreadId = res.thread.id;
        activeThreadTab = 'messages';
        await persistState();
        el.app.setAttribute('data-view', 'chat');
        render();
        renderActiveThread({ scrollToBottom: true });
      } catch (err) {
        showToast(err.message || 'Invalid or tampered signed thread file');
      }
    };
    reader.readAsText(file);
  }

  // ---------- Publish & Private Share ----------
  function getPublishedRecord(threadId) {
    if (!publishConfig || !publishConfig.published || !threadId) return null;
    return publishConfig.published[threadId] || null;
  }

  function updatePublishButton(thread) {
    if (thread && thread.isContact) {
      el.publishThreadBtn.hidden = true;
      return;
    }
    el.publishThreadBtn.hidden = false;
    const rec = thread ? getPublishedRecord(thread.id) : null;
    const isPublicOrSynced = Boolean(
      thread && (thread.listedOnBoard || thread.listingCategory || thread.sync)
    );
    el.publishThreadBtn.classList.toggle('is-published', Boolean(rec));
    if (isPublicOrSynced) {
      el.publishBtnLabel.textContent = 'Share';
    } else if (!rec) {
      el.publishBtnLabel.textContent = t('publish');
    } else {
      el.publishBtnLabel.textContent = rec.mode === 'private' ? t('shared') : t('published');
    }
  }

  function setPublishMode(mode) {
    publishMode = mode === 'private' || mode === 'subscribers' ? mode : 'public';
    const isPrivate = publishMode === 'private';
    const isSubscribers = publishMode === 'subscribers';
    const needsPass = isPrivate || isSubscribers;
    el.modePublicBtn.classList.toggle('is-active', publishMode === 'public');
    el.modePublicBtn.setAttribute('aria-checked', String(publishMode === 'public'));
    if (el.modeSubscribersBtn) {
      el.modeSubscribersBtn.classList.toggle('is-active', isSubscribers);
      el.modeSubscribersBtn.setAttribute('aria-checked', String(isSubscribers));
    }
    el.modePrivateBtn.classList.toggle('is-active', isPrivate);
    el.modePrivateBtn.setAttribute('aria-checked', String(isPrivate));
    el.privatePassGroup.hidden = !needsPass;
    if (el.sharePassphraseLabel) {
      el.sharePassphraseLabel.textContent = isSubscribers
        ? 'Subscriber passcode (share with Patreon / PayPal members)'
        : 'Sharing passphrase (tell your family member)';
    }
    if (isSubscribers && publishConfig && publishConfig.subscriberPassphrase && !el.sharePassphraseInput.value.trim()) {
      el.sharePassphraseInput.value = publishConfig.subscriberPassphrase;
    } else if (needsPass && !el.sharePassphraseInput.value.trim()) {
      el.sharePassphraseInput.value = window.ThreadsPublish.generatePassphrase();
    }
    const thread = getActiveThread();
    const rec = thread ? getPublishedRecord(thread.id) : null;
    if (!isPublishingNow) el.publishNowBtn.disabled = false;
    el.publishNowBtn.textContent = rec
      ? isPrivate
        ? 'Update Private Share'
        : isSubscribers
          ? 'Update Subscriber Post'
          : 'Update Published Page'
      : isPrivate
        ? 'Create Private Link'
        : isSubscribers
          ? 'Publish for Subscribers'
          : 'Publish Thread';
  }

  function syncPublishBrowseCard(thread) {
    if (!el.publishBrowseCard) return;
    if (el.publishEasyDesc) {
      el.publishEasyDesc.textContent = 'Choose how you want to publish this thread.';
    }
    if (el.publishBrowseTitle) {
      el.publishBrowseTitle.textContent = '1. Publish Listing on Browse';
    }
    if (el.publishBrowseHint) {
      el.publishBrowseHint.textContent =
        'List this thread publicly on the Browse marketplace (auto-expires after 6 months).';
    }
    if (el.publishGithubTitle) {
      el.publishGithubTitle.textContent = '2. Publish to GitHub Pages';
    }
    if (el.publishGithubHint) {
      el.publishGithubHint.textContent = 'Host this thread on your own free static website on GitHub Pages.';
    }
    const hasGithub = Boolean(publishConfig && publishConfig.token);
    if (el.openGhSetupBtn) {
      el.openGhSetupBtn.textContent = 'Publish';
    }
    if (el.publishBrowseCategory) {
      el.publishBrowseCategory.disabled = false;
      el.publishBrowseCategory.value = '';
    }
    if (el.publishBrowseStatus) {
      el.publishBrowseStatus.textContent = '✓ Listed on Browse';
    }
    if (el.publishBrowseOpenLink) {
      el.publishBrowseOpenLink.textContent = 'Open Browse ↗';
      const tab =
        thread && thread.listingCategory === 'club'
          ? 'clubs'
          : thread && thread.listingCategory === 'skills'
            ? 'teachers'
            : thread && thread.listingCategory === 'other'
              ? 'other'
              : 'donations';
      el.publishBrowseOpenLink.href = `./directory.html?tab=${tab}`;
    }
    if (el.publishBrowseUnlistBtn) {
      el.publishBrowseUnlistBtn.textContent = 'Unlist';
    }
    const isListed = Boolean(thread && thread.listedOnBoard);
    if (el.publishBrowseForm) el.publishBrowseForm.hidden = isListed;
    if (el.publishBrowseListed) el.publishBrowseListed.hidden = !isListed;
  }

  async function handlePublishToBrowse() {
    const thread = getActiveThread();
    if (!thread) return;
    const cat = el.publishBrowseCategory && el.publishBrowseCategory.value;
    if (!cat) return;
    el.publishEasyError.hidden = true;

    const firstMsg = (thread.messages || []).find((m) => m && m.kind !== 'system' && String(m.text || '').trim());
    const firstText = firstMsg ? String(firstMsg.text).trim() : '';
    if (!firstText) {
      el.publishEasyError.textContent =
        'Write at least one message in this thread first so people know what your listing is about.';
      el.publishEasyError.hidden = false;
      if (el.publishBrowseCategory) el.publishBrowseCategory.value = '';
      return;
    }

    if (el.publishBrowseCategory) {
      el.publishBrowseCategory.disabled = true;
    }

    try {
      if (!thread.verifiable) {
        const identity = await ensureIdentity();
        const existingMsgs = Array.isArray(thread.messages) ? thread.messages.slice() : [];
        thread.verifiable = true;
        thread.genesisHash = await window.ThreadsChain.computeGenesisHash(thread);
        thread.anchors = thread.anchors || [];
        thread.messages = [];
        for (const m of existingMsgs) {
          const signed = await window.ThreadsChain.createSignedNode({
            thread,
            identity,
            text: m.text || '',
            attachments: m.attachments || [],
            kind: m.kind || 'message',
            ledger: m.ledger || null,
            id: m.id || createId(),
          });
          thread.messages.push(signed);
        }
      }
      thread.listingCategory = cat;
      await autoListThreadOnBrowseBoard(thread, firstText);
      render();
      syncPublishBrowseCard(thread);
      showToast('✓ Published to Browse!');
    } catch (err) {
      el.publishEasyError.textContent = (err && err.message) || 'Could not publish to Browse.';
      el.publishEasyError.hidden = false;
      syncPublishBrowseCard(thread);
    }
  }

  function openPublishModal({ forceSetup = false, forceGithub = false } = {}) {
    closeDropdowns();
    el.publishSetupError.hidden = true;
    el.publishActionError.hidden = true;
    el.publishEasyError.hidden = true;

    const hasGithub = Boolean(publishConfig && publishConfig.token);
    const thread = getActiveThread();

    // Always open the unified Publish & Share hub first (Browse + GitHub Pages + Action Link + HTML),
    // unless the user explicitly clicked GitHub Pages setup or management.
    if (!forceSetup && !forceGithub) {
      el.publishEasyPanel.hidden = false;
      el.publishSetupForm.hidden = true;
      el.publishMainPanel.hidden = true;
      if (el.easyPrivateCheckbox) el.easyPrivateCheckbox.checked = false;
      if (el.easyPassRow) el.easyPassRow.hidden = true;
      if (el.easyPassInput) el.easyPassInput.value = '';
      syncPublishBrowseCard(thread);
      el.publishModal.hidden = false;
      return;
    }

    const needsSetup = forceSetup || !hasGithub;
    el.publishEasyPanel.hidden = true;
    el.publishSetupForm.hidden = !needsSetup;
    el.publishMainPanel.hidden = needsSetup;

    if (needsSetup) {
      el.ghSiteTitle.value = (publishConfig && publishConfig.siteTitle) || 'My Threads';
      el.ghRepoName.value = (publishConfig && publishConfig.repo) || 'threads-site';
      if (el.ghContactInput) el.ghContactInput.value = (publishConfig && publishConfig.contactInfo) || '';
      if (el.ghSupportInput) el.ghSupportInput.value = (publishConfig && publishConfig.supportUrl) || '';
      el.ghTokenInput.value = (publishConfig && publishConfig.token) || '';
      el.publishSetupSubmit.textContent = publishConfig ? 'Save & Sync Website' : 'Create My Website';
      el.publishModal.hidden = false;
      requestAnimationFrame(() => el.ghTokenInput.focus());
      return;
    }

    el.publishSiteUrl.href = publishConfig.siteUrl;
    el.publishSiteUrl.textContent = publishConfig.siteUrl.replace(/^https?:\/\//, '');
    if (el.publishContactInput) {
      el.publishContactInput.value = publishConfig.contactInfo || '';
    }
    if (el.publishSupportInput) {
      el.publishSupportInput.value = publishConfig.supportUrl || '';
    }

    el.publishThreadSection.hidden = !thread;

    if (thread) {
      const rec = getPublishedRecord(thread.id);
      setPublishMode(rec ? rec.mode : 'public');
      if (rec) {
        el.publishedResultBox.hidden = false;
        el.publishedStatusTag.textContent =
          rec.mode === 'private'
            ? 'Private · Encrypted'
            : rec.mode === 'subscribers'
              ? '🔒 Subscribers · Encrypted'
              : 'Public · Live';
        el.publishedTimeLabel.textContent = `Updated ${formatListTime(rec.publishedAt)}`;
        el.publishedUrlInput.value = rec.url;
        el.openPublishedUrlBtn.href = rec.url;
        el.unpublishBtn.hidden = false;
      } else {
        el.publishedResultBox.hidden = true;
        el.unpublishBtn.hidden = true;
      }
    }

    el.publishModal.hidden = false;
  }

  // ---------- Zero-Knowledge Live Sync & Notifications ----------
  function updateDocumentTitleUnread() {
    const totalUnread = (state.threads || []).reduce(
      (sum, th) => sum + (Number(th.unreadCount) || 0),
      0
    );
    const baseTitle = `${t('appTitle')} — Local Private Notes`;
    document.title = totalUnread > 0 ? `(${totalUnread}) ${baseTitle}` : baseTitle;
  }

  function requestNotificationPermissionIfNeeded() {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => { });
    }
  }

  function notifyIncomingReply(thread, addedMessages) {
    const last = addedMessages[addedMessages.length - 1];
    const sender = last && last.author ? last.author.name : thread.title;
    const body = last ? getMessagePreviewText(last) : 'New verified message';

    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        const n = new Notification(thread.title, {
          body: `${sender}: ${body}`,
          icon: './icon.svg',
          tag: `threads-${thread.id}`,
        });
        n.onclick = () => {
          window.focus();
          selectThread(thread.id);
          n.close();
        };
      } catch {
        // ignore if OS blocks notification
      }
    }
  }

  function stopSyncPolling() {
    if (syncPollTimer) {
      clearInterval(syncPollTimer);
      syncPollTimer = null;
    }
  }

  async function deliverContactInvite(thread) {
    if (!thread) return false;
    const rawTargets =
      Array.isArray(thread.supportDeviceFps) && thread.supportDeviceFps.length > 0
        ? thread.supportDeviceFps
        : thread.isGroup
          ? (Array.isArray(thread.groupMemberFps) ? thread.groupMemberFps : [])
          : (thread.isContact && thread.contactMeta && thread.contactMeta.publicId ? [thread.contactMeta.publicId] : []);
    const delivered = new Set(Array.isArray(thread.deliveredMemberFps) ? thread.deliveredMemberFps : []);
    const validAll = Array.from(
      new Set(
        rawTargets
          .join(',')
          .toLowerCase()
          .match(/[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}/g) || []
      )
    );
    const targets = validAll.filter((fp) => !delivered.has(fp));
    if (targets.length === 0) {
      thread.contactInvitePending = false;
      return false;
    }
    const relayUrl = getEffectiveRelayUrl();
    if (!relayUrl || !window.ThreadsSync || !window.ThreadsCrypto.encryptForPublicKey) return false;

    try {
      const ident = await ensureIdentity();
      if (!thread.verifiable) {
        thread.verifiable = true;
        if (!thread.genesisHash) thread.genesisHash = await window.ThreadsChain.computeGenesisHash(thread);
        thread.anchors = thread.anchors || [];
      }
      await window.ThreadsSync.ensureThreadSyncMeta(thread, relayUrl);
      if (!thread.sync.lastVersion) {
        try {
          await window.ThreadsSync.pushThread(thread);
        } catch {
          // Do not block /pubkey + /dm delivery if initial push hits a transient error/429
        }
        await persistState();
      }

      let sentCount = 0;
      for (const targetFp of targets) {
        try {
          const pkRes = await fetch(`${relayUrl.replace(/\/+$/, '')}/pubkey/${encodeURIComponent(targetFp)}`, {
            cache: 'no-store',
          });
          if (!pkRes.ok) continue;
          const pkData = await pkRes.json();
          if (!pkData || !pkData.encPublicJwk) continue;

          if (!thread.sync.lastVersion) {
            try {
              await window.ThreadsSync.pushThread(thread);
            } catch {
              // continue sending invite envelope so peer gets the channel details
            }
          }

          const envelope = await window.ThreadsCrypto.encryptForPublicKey(pkData.encPublicJwk, {
            relayUrl: thread.sync.relayUrl,
            channelId: thread.sync.channelId,
            syncKey: thread.sync.syncKey,
            writeToken: thread.sync.writeToken,
            senderName: ident.displayName || ident.fingerprint || 'Contact',
            senderFp: ident.fingerprint,
            threadId: thread.id,
            isGroup: Boolean(thread.isGroup),
            ...(thread.collabMode ? { collabMode: thread.collabMode } : {}),
            ...(thread.ownerFp ? { ownerFp: thread.ownerFp } : {}),
          });
          const dmRes = await fetch(`${relayUrl.replace(/\/+$/, '')}/dm/${encodeURIComponent(targetFp)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ envelope }),
          });
          if (dmRes.ok) {
            delivered.add(targetFp);
            sentCount += 1;
            if (window.ThreadsCall && typeof window.ThreadsCall.notifyPeerMessage === 'function') {
              window.ThreadsCall.notifyPeerMessage(targetFp, thread);
            }
          }
        } catch {
          // retry remaining targets on next poll
        }
      }
      thread.deliveredMemberFps = Array.from(delivered);
      thread.contactInvitePending = validAll.some((fp) => !delivered.has(fp));
      await persistState();
      return sentCount > 0;
    } catch {
      return false;
    }
  }

  async function pollIncomingDms() {
    const relayUrl = getEffectiveRelayUrl();
    if (!relayUrl || !window.ThreadsSync || !window.ThreadsCrypto.decryptWithPrivateKey) return false;
    let ident;
    try {
      ident = await ensureIdentity();
    } catch {
      return false;
    }
    if (!ident || !ident.fingerprint || !ident.encPrivateJwk) return false;

    const myFp = ident.fingerprint.toLowerCase();
    const SEEN_KEY = 'threads_dm_seen_v1';
    let seen = [];
    try {
      seen = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]');
      if (!Array.isArray(seen)) seen = [];
    } catch {
      seen = [];
    }
    const seenSet = new Set(seen);

    let items = [];
    try {
      const res = await fetch(`${relayUrl.replace(/\/+$/, '')}/dm/${encodeURIComponent(myFp)}?_=${Date.now()}`, {
        cache: 'no-store',
      });
      if (!res.ok) return false;
      const data = await res.json();
      items = Array.isArray(data && data.items) ? data.items : [];
    } catch {
      return false;
    }

    let addedAny = false;
    for (const item of items) {
      if (!item || !item.id || seenSet.has(item.id) || !item.envelope) continue;
      seenSet.add(item.id);
      try {
        const payload = await window.ThreadsCrypto.decryptWithPrivateKey(ident.encPrivateJwk, item.envelope);
        if (!payload || !payload.channelId || !payload.syncKey) continue;
        const senderFp = normalizeFp(payload.senderFp);
        if (senderFp && isContactBlocked(senderFp)) continue;
        const already = state.threads.find(
          (th) => th && (th.id === payload.threadId || (th.sync && th.sync.channelId === payload.channelId))
        );
        if (already) continue;

        const pullRes = await window.ThreadsSync.pullThread({
          verifiable: true,
          sync: {
            relayUrl: payload.relayUrl || relayUrl,
            channelId: payload.channelId,
            syncKey: payload.syncKey,
            writeToken: payload.writeToken || '',
            lastVersion: 0,
          },
        });
        if (!pullRes || !pullRes.bundle || !pullRes.bundle.thread) continue;
        const validated = await window.ThreadsChain.validateIncomingSignedThread(pullRes.bundle, state.threads);
        await saveIncomingBundleMedia(pullRes.bundle.media || []);
        const incoming = validated.thread;
        if (payload.isGroup) {
          incoming.isGroup = true;
          incoming.isContact = false;
        } else {
          incoming.isContact = true;
          incoming.contactMeta = {
            name: senderFp || 'Unknown Contact',
            publicId: senderFp,
          };
        }
        if (payload.collabMode === 'append' || payload.collabMode === 'edit') {
          incoming.collabMode = payload.collabMode;
        }
        if (payload.ownerFp) {
          incoming.ownerFp = String(payload.ownerFp).toLowerCase();
        }
        incoming.sync = {
          relayUrl: payload.relayUrl || relayUrl,
          channelId: payload.channelId,
          syncKey: payload.syncKey,
          writeToken: payload.writeToken || '',
          readOnly: false,
          lastVersion: pullRes.version || 0,
        };
        incoming.unreadCount = (incoming.messages || []).length || 1;
        if (!payload.isGroup && senderFp) {
          const stubIdx = state.threads.findIndex(
            (th) =>
              th &&
              th.isContact &&
              !th.sync &&
              (!th.messages || th.messages.length === 0) &&
              th.contactMeta &&
              String(th.contactMeta.publicId || '').toLowerCase() === senderFp
          );
          if (stubIdx !== -1) {
            const stub = state.threads[stubIdx];
            if (stub.contactMeta && stub.contactMeta.name) {
              incoming.contactMeta.name = stub.contactMeta.name;
            }
            if (state.activeThreadId === stub.id) {
              state.activeThreadId = incoming.id;
            }
            state.threads.splice(stubIdx, 1);
          }
        }
        state.threads.unshift(incoming);
        addedAny = true;
        showToast(
          payload.isGroup
            ? `👥 Added to group "${incoming.title}"`
            : `💬 New message from ${incoming.contactMeta.name}`,
          4500
        );
      } catch {
        // ignore undecryptable envelopes
      }
    }

    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify(Array.from(seenSet).slice(-100)));
    } catch {
      // ignore
    }
    return addedAny;
  }

  function restartSyncPolling() {
    stopSyncPolling();
    if (!window.ThreadsSync) return;
    syncPullAllSyncedThreads({ silent: true });
    syncPollTimer = setInterval(() => {
      syncPullAllSyncedThreads({ silent: true });
    }, 3500);
  }

  async function saveIncomingBundleMedia(mediaList) {
    for (const item of mediaList || []) {
      if (!item || !item.id || !item.base64) continue;
      const exists = await window.ThreadsStorage.getMediaBlob(item.id);
      if (exists) continue;
      const bytes = window.ThreadsCrypto.base64ToBytes(item.base64);
      const blob = new Blob([bytes], { type: item.mime || 'application/octet-stream' });
      await window.ThreadsStorage.saveMedia(item, blob);
    }
  }

  async function syncPushThread(thread) {
    if (!thread || !thread.verifiable || !thread.sync || !window.ThreadsSync) return;
    try {
      const res = await window.ThreadsSync.pushThread(thread);
      if (res && res.conflict) {
        await syncPullAllSyncedThreads({ silent: false });
      } else if (res && res.ok) {
        await persistState();
      }
    } catch {
      // Non-fatal if offline; local copy is always safely persisted in IndexedDB
    }
  }

  async function syncPullAllSyncedThreads({ silent = true } = {}) {
    if (syncInFlight || !window.ThreadsSync) return;
    const syncedThreads = (state.threads || [])
      .filter((th) => th.verifiable && th.sync && !isThreadBlocked(th))
      .sort((a, b) => (a.id === state.activeThreadId ? -1 : b.id === state.activeThreadId ? 1 : 0));
    const pendingContacts = (state.threads || []).filter(
      (th) =>
        (th.isContact || th.isGroup) &&
        th.contactInvitePending &&
        !isThreadBlocked(th) &&
        (th.isGroup || (th.messages || []).length > 0)
    );

    syncInFlight = true;
    try {
      let anyChanged = false;
      let activeUpdated = false;

      for (const pc of pendingContacts) {
        const ok = await deliverContactInvite(pc);
        if (ok) anyChanged = true;
      }

      if (await pollIncomingDms()) {
        anyChanged = true;
      }

      if (window.ThreadsCall) {
        window.ThreadsCall.pollIncomingCalls();
      }

      for (const thread of syncedThreads) {
        try {
          // Check if an awaiting intro profile was approved & published by the Trusted Coordinator
          // (Coordinator only received a one-shot snapshot, never the private thread's syncKey)
          if (
            thread.listingCategory === 'intro' &&
            thread.pendingIntroItem &&
            !thread.listedOnBoard &&
            thread.listingId &&
            thread.sync &&
            thread.sync.relayUrl
          ) {
            try {
              const bRes = await fetch(
                `${thread.sync.relayUrl.replace(/\/+$/, '')}/board/intros?_=${Date.now()}`,
                { cache: 'no-store' }
              );
              if (bRes.ok) {
                const bData = await bRes.json();
                const match = Array.isArray(bData.items)
                  ? bData.items.find((it) => it && it.id === thread.listingId && it.coordinatorConfirmed)
                  : null;
                if (match) {
                  thread.introMeta = {
                    ...(thread.introMeta || {}),
                    coordinatorConfirmed: true,
                    coordinatorName: match.coordinatorName || 'Trusted Coordinator',
                    coordinatorFingerprint: match.coordinatorFingerprint || '',
                  };
                  thread.listedOnBoard = true;
                  thread.listedAt = match.postedAt || Date.now();
                  delete thread.pendingIntroItem;
                  anyChanged = true;
                  if (thread.id === state.activeThreadId) activeUpdated = true;
                  showToast(`✓ Profile verified & listed by ${thread.introMeta.coordinatorName}!`, 5000);
                }
              }
            } catch {
              // ignore offline
            }
          }

          // Creator pulls private encrypted donor inquiries (separate from public chain)
          if (!thread.sync.readOnly && thread.sync.writeToken && window.ThreadsSync.pullInboxInquiries) {
            try {
              const rawInboxItems = await window.ThreadsSync.pullInboxInquiries(thread);
              const inboxItems = rawInboxItems.filter(
                (item) => !(item && item.senderFp && isContactBlocked(item.senderFp))
              );
              const prevLen = Array.isArray(thread.donorInbox) ? thread.donorInbox.length : 0;
              if (inboxItems.length !== prevLen) {
                thread.donorInbox = inboxItems;
                anyChanged = true;
                if (thread.id === state.activeThreadId) activeUpdated = true;
                if (inboxItems.length > prevLen && thread.id !== state.activeThreadId) {
                  thread.unreadCount = (Number(thread.unreadCount) || 0) + (inboxItems.length - prevLen);
                }
              }
            } catch {
              // ignore inbox poll error
            }
          }

          const res = await window.ThreadsSync.pullThread(thread);
          if (!res || !res.changed || !res.bundle) continue;

          const mergedCheck = await window.ThreadsChain.validateIncomingSignedThread(
            res.bundle,
            state.threads
          );
          await saveIncomingBundleMedia(res.bundle.media || []);

          if (mergedCheck.action === 'merge') {
            const isOpenAndVisible =
              thread.id === state.activeThreadId &&
              document.visibilityState === 'visible' &&
              el.app.getAttribute('data-view') === 'chat';

            const prevUnread = Number(thread.unreadCount) || 0;
            const nextUnread =
              isOpenAndVisible || mergedCheck.addedCount <= 0
                ? prevUnread
                : prevUnread + mergedCheck.addedCount;

            mergedCheck.thread.unreadCount = nextUnread;
            if (res.bundle.thread && res.bundle.thread.introMeta) {
              mergedCheck.thread.introMeta = {
                ...(mergedCheck.thread.introMeta || {}),
                ...res.bundle.thread.introMeta,
              };
              if (res.bundle.thread.listedOnBoard) {
                mergedCheck.thread.listedOnBoard = true;
                delete mergedCheck.thread.pendingIntroItem;
              }
            }
            mergedCheck.thread.sync = {
              ...thread.sync,
              lastVersion: res.version || thread.sync.lastVersion,
            };

            state.threads = state.threads.map((t) =>
              t.id === mergedCheck.thread.id ? mergedCheck.thread : t
            );
            anyChanged = true;
            if (thread.id === state.activeThreadId) activeUpdated = true;

            if (mergedCheck.addedCount > 0) {
              const addedMsgs = mergedCheck.thread.messages.slice(-mergedCheck.addedCount);
              if (!isOpenAndVisible) {
                notifyIncomingReply(mergedCheck.thread, addedMsgs);
              } else {
                showToast(
                  `New verified ${mergedCheck.addedCount === 1 ? 'reply' : 'replies'} synced!`
                );
              }
            }
          }
        } catch {
          // Isolate per-thread sync errors so one stale thread never blocks live chats
        }
      }

      if (anyChanged) {
        await persistState();
        updateDocumentTitleUnread();
        renderThreadList();
        if (activeUpdated) {
          renderActiveThread({ scrollToBottom: true });
        }
      }
    } catch (err) {
      if (!silent) showToast(err.message || 'Live sync pull failed');
    } finally {
      syncInFlight = false;
    }
  }

  function getEffectiveRelayUrl() {
    if (syncConfig && syncConfig.disabled) return '';
    if (syncConfig && syncConfig.relayUrl) return syncConfig.relayUrl;
    return DEFAULT_RELAY_URL;
  }

  function openSyncModal() {
    closeDropdowns();
    el.syncRelayUrl.value = getEffectiveRelayUrl() || DEFAULT_RELAY_URL;
    el.syncStatusMsg.textContent = syncConfig && syncConfig.disabled
      ? 'Live Sync is currently disabled (local-only mode).'
      : 'Connected to zero-knowledge E2EE relay. Only encrypted ciphertext ever leaves your device.';
    el.syncModal.hidden = false;
    requestAnimationFrame(() => el.syncRelayUrl.focus());
  }

  function closeSyncModal() {
    el.syncModal.hidden = true;
  }

  async function handleSyncSave(e) {
    e.preventDefault();
    const url = window.ThreadsSync.cleanRelayUrl(el.syncRelayUrl.value);
    if (!url) return;
    el.syncSaveBtn.disabled = true;
    el.syncSaveBtn.textContent = 'Testing…';
    try {
      const ok = await window.ThreadsSync.checkRelayHealth(url);
      if (!ok) {
        el.syncStatusMsg.textContent =
          'Could not reach relay /health endpoint. Make sure the relay server is running.';
        return;
      }
      syncConfig = { relayUrl: url };
      await window.ThreadsStorage.saveSyncConfig(syncConfig);
      requestNotificationPermissionIfNeeded();
      closeSyncModal();
      showToast('Zero-knowledge Live Sync connected!');
    } finally {
      el.syncSaveBtn.disabled = false;
      el.syncSaveBtn.textContent = 'Test & Save';
    }
  }

  async function handleSyncClear() {
    syncConfig = { disabled: true, relayUrl: '' };
    await window.ThreadsStorage.saveSyncConfig(syncConfig);
    closeSyncModal();
    showToast('Live Sync disabled (local-only mode)');
  }

  async function handleRecordHashParam() {
    const hash = window.location.hash || '';
    if (hash.startsWith('#transfer=')) {
      const code = hash.slice('#transfer='.length).split('&')[0].trim();
      if (window.history && window.history.replaceState) {
        window.history.replaceState({}, '', window.location.pathname + window.location.search);
      }
      if (code) openDeviceTransferDialog('receive', decodeURIComponent(code));
      return;
    }
    if (hash.startsWith('#contact=')) {
      const qs = new URLSearchParams(hash.slice(1));
      const fp = normalizeFp(qs.get('contact'));
      const name = String(qs.get('name') || '').trim();
      if (window.history && window.history.replaceState) {
        window.history.replaceState({}, '', window.location.pathname + window.location.search);
      }
      if (fp && /^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/.test(fp)) {
        await openOrCreateContactThread(fp, name || fp);
      }
      return;
    }
    const isLive = hash.startsWith('#live=');
    const isRecord = hash.startsWith('#record=');
    if (!isLive && !isRecord) return;

    const rawAfter = hash.slice(isLive ? '#live='.length : '#record='.length).trim();
    const isVouchInvite = /(?:^|&)vouch=1(?:&|$)/.test(rawAfter);
    const isSignInvite = /(?:^|&)sign=1(?:&|$)/.test(rawAfter);
    const isWaliInvite = /(?:^|&)wali=1(?:&|$)/.test(rawAfter);
    const actionMatch = rawAfter.match(/(?:^|&)action=([a-z_]+)(?:&|$)/);
    const quickAction = actionMatch ? actionMatch[1] : '';
    const encoded = rawAfter.split('&')[0].trim();
    if (!encoded) return;

    if (window.history && window.history.replaceState) {
      window.history.replaceState({}, '', window.location.pathname + window.location.search);
    }

    try {
      const bundle = isLive
        ? await window.ThreadsSync.joinFromLiveLink(encoded)
        : await window.ThreadsChain.decodeThreadFromLink(encoded);
      const res = await window.ThreadsChain.validateIncomingSignedThread(bundle, state.threads);
      await saveIncomingBundleMedia(bundle.media || []);

      if (isLive && bundle.thread && bundle.thread.sync) {
        res.thread.sync = bundle.thread.sync;
      }
      if (bundle.thread && bundle.thread.listingId) {
        res.thread.listingId = bundle.thread.listingId;
      }
      if (bundle.thread && bundle.thread.listingCategory) {
        res.thread.listingCategory = bundle.thread.listingCategory;
      }
      if (bundle.thread && bundle.thread.introMeta) {
        res.thread.introMeta = bundle.thread.introMeta;
      }
      if (bundle.thread && bundle.thread.pendingIntroItem) {
        res.thread.pendingIntroItem = bundle.thread.pendingIntroItem;
      }
      if (bundle.thread && bundle.thread.listedOnBoard !== undefined) {
        res.thread.listedOnBoard = bundle.thread.listedOnBoard;
      }
      if (bundle.thread && bundle.thread.coordinatorSnapshotOnly) {
        res.thread.coordinatorSnapshotOnly = true;
      }
      if (res.thread.listingCategory === 'intro') {
        document.documentElement.setAttribute('data-app-mode', 'intros');
        document.title = 'Family Introductions — Verify';
      }
      if (isVouchInvite) {
        res.thread.vouchInvited = true;
      }
      if (isSignInvite) {
        res.thread.signInvited = true;
      }
      if (isWaliInvite) {
        res.thread.waliInvited = true;
      }

      if (res.action === 'merge') {
        const prev = state.threads.find((t) => t.id === res.thread.id);
        if (prev) {
          res.thread.joinedAsViewer = prev.joinedAsViewer;
          res.thread.participated = prev.participated;
        }
        state.threads = state.threads.map((t) => (t.id === res.thread.id ? res.thread : t));
      } else {
        res.thread.joinedAsViewer = true;
        res.thread.participated = false;
        state.threads.unshift(res.thread);
      }
      state.activeThreadId = res.thread.id;
      activeThreadTab = 'messages';
      await persistState();
      el.app.setAttribute('data-view', 'chat');
      render();
      renderActiveThread({ scrollToBottom: true });
      showToast(
        isLive
          ? '✓ Live encrypted thread joined — your replies will sync automatically!'
          : '✓ Verified record opened — ready to review or Sign Off!'
      );
      if (quickAction === 'proof' || quickAction === 'ask_social') {
        const code = window.ThreadsChain.generateChallengeCode();
        el.messageInput.value = `Hi! To verify the school before donating, could you please share:\n1. A fresh photo or short video holding today's code (${code}) by the school sign or classroom.\n2. A link to a short video from inside the school posted on the school's Facebook or Instagram.\n3. A link to your village or town's active Facebook group.\nThank you!`;
        resizeComposer();
        updateSendButton();
        el.messageInput.focus();
      } else if (quickAction === 'ask_voucher') {
        el.messageInput.value =
          'Hi! Before we proceed, could you please tap "Invite Voucher" above and ask a trusted local reference (e.g. village mosque/church, school principal, or regional coordinator) to vouch & sign off? If they have a public Facebook page, posting their 12-char ID publicly once makes verification instant. Thank you!';
        resizeComposer();
        updateSendButton();
        el.messageInput.focus();
      } else if (quickAction === 'send_sample') {
        el.messageInput.value =
          'Hi! We would like to start by sending a small first sample batch (e.g., 3–5 items). Once you receive it and post a signed delivery photo here, we will ship the rest. Does that work for you?';
        resizeComposer();
        updateSendButton();
        el.messageInput.focus();
      } else if (quickAction === 'third_party') {
        el.messageInput.value =
          'Hi! We prefer to send the donation or payment through a trusted third party (a verified local shop, NGO, or partner) who can hand it over and co-sign the receipt here. Could you share a trusted third party we can coordinate with?';
        resizeComposer();
        updateSendButton();
        el.messageInput.focus();
      } else if (quickAction === 'verify_voucher') {
        el.messageInput.value =
          'Hi! I completely respect the family\'s privacy (no real names or face photos needed). As the trusted voucher, could you please confirm how essentials are delivered and co-signed in this thread? Thank you!';
        resizeComposer();
        updateSendButton();
        el.messageInput.focus();
      } else if (quickAction === 'monthly_circle') {
        el.messageInput.value =
          'Hi! I would like to join a monthly sponsorship circle for this family (e.g. $25/month via the local vendor or trusted voucher), tracked transparently in this thread\'s ledger.';
        resizeComposer();
        updateSendButton();
        el.messageInput.focus();
      } else if (quickAction === 'send_direct') {
        el.messageInput.value =
          'Hi! We would like to fulfill this request and send it to you directly. Please share the delivery details, and we can confirm receipt together right here in this thread.';
        resizeComposer();
        updateSendButton();
        el.messageInput.focus();
      }
    } catch (err) {
      showToast(err.message || 'Could not verify shared link');
    }
  }

  async function handleEasySendVoucher() {
    const thread = getActiveThread();
    if (!thread) return;
    el.publishEasyError.hidden = true;

    if (!thread.verifiable) {
      closePublishModal();
      await requireNamedIdentity(async (identity) => {
        try {
          cancelEdit();
          await window.ThreadsChain.sealThreadToChain(thread, identity);
          const res = await window.ThreadsChain.anchorToBitcoin(thread);
          thread.anchors.push(res.anchor);
          await persistState();
          renderThreadList();
          renderActiveThread({ scrollToBottom: false });
          await handlePassSignedThread();
        } catch (err) {
          showToast(err.message || 'Could not prepare signed record');
        }
      });
      return;
    }

    closePublishModal();
    await handlePassSignedThread();
  }

  async function handleEasyShareHtml() {
    const thread = getActiveThread();
    if (!thread) return;
    el.publishEasyError.hidden = true;
    const isPriv = Boolean(el.easyPrivateCheckbox && el.easyPrivateCheckbox.checked);
    const passphrase = isPriv && el.easyPassInput ? el.easyPassInput.value.trim() : null;
    if (isPriv && (!passphrase || passphrase.length < 4)) {
      el.publishEasyError.textContent = 'Enter a password (at least 4 characters) or click Generate.';
      el.publishEasyError.hidden = false;
      return;
    }
    try {
      const html = await window.ThreadsPublish.generateOfflineHtml(thread, { passphrase });
      const slug = thread.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'thread';
      const suffix = passphrase ? '-private' : '';
      const outcome = await shareOrDownloadFile(
        `${slug}${suffix}.html`,
        html,
        'text/html',
        thread.title,
        passphrase ? 'Open this password-protected webpage in any browser.' : 'Open this webpage in any browser.'
      );
      closePublishModal();
      if (outcome === 'shared') showToast('Webpage shared!');
      else if (outcome === 'downloaded') showToast('Webpage (.html) saved — send via WhatsApp or Email');
    } catch (err) {
      el.publishEasyError.textContent = err.message || 'Could not generate webpage.';
      el.publishEasyError.hidden = false;
    }
  }

  let isPublishingNow = false;

  function setPublishModalBusy(busy) {
    isPublishingNow = busy;
    const controls = [
      el.publishCloseBtn,
      el.publishReconfigBtn,
      el.publishContactInput,
      el.publishSupportInput,
      el.modePublicBtn,
      el.modeSubscribersBtn,
      el.modePrivateBtn,
      el.sharePassphraseInput,
      el.genPassphraseBtn,
      el.downloadHtmlBtn,
      el.unpublishBtn,
      el.publishNowBtn,
    ];
    for (const ctrl of controls) {
      if (ctrl) ctrl.disabled = busy;
    }
  }

  function closePublishModal() {
    if (isPublishingNow) return;
    el.publishModal.hidden = true;
  }

  async function handlePublishSetupSubmit(e) {
    e.preventDefault();
    el.publishSetupError.hidden = true;
    el.publishSetupSubmit.disabled = true;
    el.publishSetupSubmit.textContent = 'Setting up GitHub Pages…';
    try {
      const { config, createdNewRepo } = await window.ThreadsPublish.setupSite({
        token: el.ghTokenInput.value,
        repo: el.ghRepoName.value,
        siteTitle: el.ghSiteTitle.value,
        contactInfo: el.ghContactInput ? el.ghContactInput.value.trim() : '',
        supportUrl: el.ghSupportInput ? el.ghSupportInput.value.trim() : '',
        existingPublished: publishConfig ? publishConfig.published : {},
      });
      publishConfig = config;
      await window.ThreadsStorage.savePublishConfig(publishConfig);
      showToast(
        createdNewRepo
          ? 'Website created! GitHub Pages may take ~1 min to go live.'
          : 'Website connected!'
      );
      openPublishModal({ forceSetup: false });
    } catch (err) {
      el.publishSetupError.textContent = err.message || 'Could not set up GitHub Pages.';
      el.publishSetupError.hidden = false;
    } finally {
      el.publishSetupSubmit.disabled = false;
      el.publishSetupSubmit.textContent = publishConfig ? 'Save & Sync Website' : 'Create My Website';
    }
  }

  async function handlePublishNow() {
    const thread = getActiveThread();
    if (!thread || !publishConfig) return;
    el.publishActionError.hidden = true;

    const needsPass = publishMode === 'private' || publishMode === 'subscribers';
    const passphrase = needsPass ? el.sharePassphraseInput.value.trim() : null;
    if (needsPass && (!passphrase || passphrase.length < 4)) {
      el.publishActionError.textContent = 'Enter a passcode (at least 4 characters).';
      el.publishActionError.hidden = false;
      return;
    }

    if (publishMode === 'public' || publishMode === 'subscribers') {
      const confirmed = window.confirm(
        publishMode === 'subscribers'
          ? `Publish "${thread.title}" as a 🔒 Subscribers-Only encrypted page on your website?`
          : `Publish "${thread.title}" publicly to your GitHub Pages website?\n\nThis thread will be marked Public and new messages you send will automatically update its live webpage.`
      );
      if (!confirmed) return;
    }

    if (el.publishContactInput || el.publishSupportInput || publishMode === 'subscribers') {
      publishConfig = {
        ...publishConfig,
        ...(el.publishContactInput ? { contactInfo: el.publishContactInput.value.trim() } : {}),
        ...(el.publishSupportInput ? { supportUrl: el.publishSupportInput.value.trim() } : {}),
        ...(publishMode === 'subscribers' && passphrase ? { subscriberPassphrase: passphrase } : {}),
      };
      await window.ThreadsStorage.savePublishConfig(publishConfig);
    }

    setPublishModalBusy(true);
    el.publishNowBtn.textContent = needsPass ? 'Encrypting & Uploading…' : 'Publishing…';
    let publishedOk = false;
    try {
      const { config, record } = await window.ThreadsPublish.publishThread(publishConfig, thread, {
        mode: publishMode,
        passphrase,
      });
      publishConfig = config;
      await window.ThreadsStorage.savePublishConfig(publishConfig);
      if (publishMode === 'public' || publishMode === 'subscribers') {
        thread.published = true;
        if (record && record.url) thread.publishedUrl = record.url;
        await persistState();
        renderThreadList();
        renderActiveThread();
      } else {
        updatePublishButton(thread);
      }
      publishedOk = true;
      openPublishModal({ forceSetup: false });
      showToast(
        publishMode === 'private'
          ? '✓ Private encrypted link ready!'
          : publishMode === 'subscribers'
            ? '✓ Published! Listed on your homepage with 🔒 Subscribers lock.'
            : '✓ Published! Thread is now Public and new messages will auto-update its live page.',
        4500
      );
    } catch (err) {
      el.publishActionError.textContent = err.message || 'Publish failed.';
      el.publishActionError.hidden = false;
    } finally {
      setPublishModalBusy(false);
      if (publishedOk) {
        el.publishNowBtn.disabled = true;
        el.publishNowBtn.textContent = publishMode === 'private' ? '✓ Shared' : '✓ Published';
      } else {
        setPublishMode(publishMode);
      }
    }
  }

  async function handleUnpublish() {
    const thread = getActiveThread();
    if (!thread || !publishConfig) return;
    const confirmed = window.confirm(
      `Remove "${thread.title}" from your published website?`
    );
    if (!confirmed) return;

    el.unpublishBtn.disabled = true;
    try {
      publishConfig = await window.ThreadsPublish.unpublishThread(publishConfig, thread.id);
      await window.ThreadsStorage.savePublishConfig(publishConfig);
      thread.published = false;
      delete thread.publishedUrl;
      await persistState();
      renderThreadList();
      renderActiveThread();
      updatePublishButton(thread);
      openPublishModal({ forceSetup: false });
      showToast('Thread unpublished');
    } catch (err) {
      el.publishActionError.textContent = err.message || 'Could not unpublish.';
      el.publishActionError.hidden = false;
    } finally {
      el.unpublishBtn.disabled = false;
    }
  }

  async function handleDownloadOfflineHtml() {
    const thread = getActiveThread();
    if (!thread) return;
    el.publishActionError.hidden = true;
    const passphrase = publishMode === 'private' ? el.sharePassphraseInput.value.trim() : null;
    if (publishMode === 'private' && (!passphrase || passphrase.length < 4)) {
      el.publishActionError.textContent = 'Enter a passphrase (at least 4 characters) to encrypt the HTML file.';
      el.publishActionError.hidden = false;
      return;
    }
    try {
      const html = await window.ThreadsPublish.generateOfflineHtml(thread, { passphrase });
      const slug = thread.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'thread';
      const suffix = passphrase ? '-encrypted' : '';
      const outcome = await shareOrDownloadFile(
        `${slug}${suffix}.html`,
        html,
        'text/html',
        thread.title,
        passphrase ? 'Open this encrypted thread in any browser.' : 'Open this thread in any browser.'
      );
      if (outcome === 'shared') showToast('Shared via device share sheet');
      else if (outcome === 'downloaded') showToast(passphrase ? 'Encrypted HTML downloaded' : 'Standalone HTML downloaded');
    } catch (err) {
      el.publishActionError.textContent = err.message || 'Could not generate HTML file.';
      el.publishActionError.hidden = false;
    }
  }

  // ---------- Lightbox ----------
  function openLightbox(url, caption) {
    el.lightboxImg.src = url;
    el.lightboxImg.alt = caption;
    el.lightboxCaption.textContent = caption;
    el.lightboxDownload.href = url;
    el.lightboxDownload.download = caption;
    el.lightbox.hidden = false;
  }

  function closeLightbox() {
    el.lightbox.hidden = true;
    el.lightboxImg.src = '';
  }

  // ---------- Security / Encryption & Lock Screen ----------
  function openSecurityModal() {
    closeDropdowns();
    el.securityError.hidden = true;
    el.passphraseInput.value = '';
    el.passphraseConfirmInput.value = '';

    const enabled = window.ThreadsStorage.isEncryptionEnabled();
    el.securityEnableForm.hidden = enabled;
    el.securityActivePanel.hidden = !enabled;
    el.securityModal.hidden = false;

    if (!enabled) {
      requestAnimationFrame(() => el.passphraseInput.focus());
    }
  }

  function closeSecurityModal() {
    el.securityModal.hidden = true;
  }

  async function handleEnableEncryption(e) {
    e.preventDefault();
    el.securityError.hidden = true;

    const pass = el.passphraseInput.value;
    const confirm = el.passphraseConfirmInput.value;
    if (pass.length < 4) {
      el.securityError.textContent = 'Passphrase must be at least 4 characters.';
      el.securityError.hidden = false;
      return;
    }
    if (pass !== confirm) {
      el.securityError.textContent = 'Passphrases do not match.';
      el.securityError.hidden = false;
      return;
    }

    el.securityEnableBtn.disabled = true;
    el.securityEnableBtn.textContent = 'Encrypting…';
    try {
      await window.ThreadsStorage.enableEncryption(pass, state);
      closeSecurityModal();
      updatePrivacyIndicators();
      showToast('Local AES-256 encryption enabled');
    } catch (err) {
      el.securityError.textContent = err.message || 'Could not enable encryption.';
      el.securityError.hidden = false;
    } finally {
      el.securityEnableBtn.disabled = false;
      el.securityEnableBtn.textContent = 'Enable Encryption';
    }
  }

  async function handleDisableEncryption() {
    const confirmed = window.confirm(
      'Decrypt all threads and disable the local passphrase lock?'
    );
    if (!confirmed) return;

    el.securityDisableBtn.disabled = true;
    try {
      await window.ThreadsStorage.disableEncryption(state);
      closeSecurityModal();
      updatePrivacyIndicators();
      showToast('Local encryption disabled');
    } catch {
      showToast('Could not disable encryption');
    } finally {
      el.securityDisableBtn.disabled = false;
    }
  }

  function lockAppNow() {
    if (!window.ThreadsStorage.isEncryptionEnabled()) return;
    closeSecurityModal();
    closeLightbox();
    cancelEdit();
    clearPendingAttachments();
    if (mediaRecorder) stopRecording(false);

    stopSyncPolling();
    clearTimeout(draftSaveTimer);
    draftThreadId = null;
    revokeRenderedUrls();
    state = window.ThreadsStorage.defaultState();
    signingIdentity = null;
    publishConfig = null;
    syncConfig = null;
    window.ThreadsStorage.lock();

    el.threadList.innerHTML = '';
    el.messagesList.innerHTML = '';
    el.unlockInput.value = '';
    el.unlockError.hidden = true;
    el.lockScreen.hidden = false;
    requestAnimationFrame(() => el.unlockInput.focus());
  }

  async function handleUnlockSubmit(e) {
    e.preventDefault();
    el.unlockError.hidden = true;
    const pass = el.unlockInput.value;
    if (!pass) return;

    el.unlockSubmitBtn.disabled = true;
    el.unlockSubmitBtn.textContent = 'Decrypting…';
    try {
      const res = await window.ThreadsStorage.unlock(pass);
      if (!res.ok) {
        el.unlockError.textContent = 'Incorrect passphrase. Please try again.';
        el.unlockError.hidden = false;
        el.unlockInput.select();
        return;
      }
      state = res.state;
      const ident = await ensureIdentity().catch(() => null);
      if (el.menuPublicIdLabel && ident && ident.fingerprint) {
        el.menuPublicIdLabel.textContent = ident.fingerprint;
      }
      publishConfig = await window.ThreadsStorage.getPublishConfig();
      syncConfig = await window.ThreadsStorage.getSyncConfig();
      el.lockScreen.hidden = true;
      el.unlockInput.value = '';
      render();
      updateDocumentTitleUnread();
      restartSyncPolling();
      if (state.activeThreadId && getActiveThread()) {
        el.app.setAttribute('data-view', 'chat');
        renderActiveThread({ scrollToBottom: true });
      }
    } finally {
      el.unlockSubmitBtn.disabled = false;
      el.unlockSubmitBtn.textContent = 'Unlock';
    }
  }

  // ---------- Backup / Privacy Data Controls ----------
  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    })[ch]);
  }

  async function buildBackupPayload({ includeMedia = true } = {}) {
    const identity = await ensureIdentity().catch(() => null);
    const media = includeMedia ? await window.ThreadsStorage.exportAllMediaBase64() : [];
    return {
      exportedAt: new Date().toISOString(),
      app: 'Threads',
      version: 3,
      identity: identity ? { ...identity } : null,
      threads: state.threads,
      blockedContacts: getBlockedContacts(),
      media,
    };
  }

  async function applyBackupPayload(parsed, { sourceLabel = 'backup' } = {}) {
    if (!parsed || !Array.isArray(parsed.threads)) {
      throw new Error('Invalid backup format.');
    }
    const sanitized = parsed.threads
      .filter((t) => t && typeof t.title === 'string' && Array.isArray(t.messages))
      .map((t) => ({
        ...t,
        id: typeof t.id === 'string' ? t.id : createId(),
        title: t.title.slice(0, 60),
        color: typeof t.color === 'string' ? t.color : COLORS[0],
        pinned: Boolean(t.pinned),
        createdAt: Number(t.createdAt) || Date.now(),
        updatedAt: Number(t.updatedAt) || Date.now(),
        messages: t.messages
          .filter((m) => m && (typeof m.text === 'string' || Array.isArray(m.attachments)))
          .map((m) => ({
            ...m,
            id: typeof m.id === 'string' ? m.id : createId(),
            text: typeof m.text === 'string' ? m.text : '',
            createdAt: Number(m.createdAt) || Date.now(),
            ...(m.editedAt ? { editedAt: Number(m.editedAt) } : {}),
            ...(Array.isArray(m.attachments) ? { attachments: m.attachments } : {}),
          })),
      }));

    const hasIdentity = Boolean(
      parsed.identity &&
        typeof parsed.identity === 'object' &&
        typeof parsed.identity.fingerprint === 'string' &&
        parsed.identity.publicJwk &&
        parsed.identity.privateJwk
    );

    if (state.threads.length > 0 || hasIdentity) {
      const replace = window.confirm(
        `Restore ${sanitized.length} thread(s)${hasIdentity ? ' and your identity key' : ''} from ${sourceLabel}? This will replace your current local data.`
      );
      if (!replace) return false;
    }

    let restoredIdentity = false;
    if (hasIdentity) {
      await window.ThreadsStorage.saveIdentity(parsed.identity);
      signingIdentity = parsed.identity;
      pubKeyRegisteredFp = '';
      registerMyPubKey(signingIdentity);
      if (el.menuPublicIdLabel) {
        el.menuPublicIdLabel.textContent = signingIdentity.fingerprint;
      }
      restoredIdentity = true;
    }

    await window.ThreadsStorage.replaceAllMediaFromBase64(parsed.media || []);
    state.threads = sanitized;
    if (Array.isArray(parsed.blockedContacts)) {
      const seenFp = new Set();
      state.blockedContacts = parsed.blockedContacts
        .filter((b) => b && (typeof b === 'string' || b.fp))
        .map((b) => {
          const fp = normalizeFp(typeof b === 'string' ? b : b.fp);
          return {
            fp,
            name: typeof b === 'string' ? fp : String(b.name || fp).slice(0, 80),
            blockedAt: typeof b === 'string' ? Date.now() : Number(b.blockedAt) || Date.now(),
          };
        })
        .filter((b) => {
          if (!b.fp || seenFp.has(b.fp)) return false;
          seenFp.add(b.fp);
          return true;
        });
    }
    state.activeThreadId = sanitized[0] ? sanitized[0].id : null;
    cancelEdit();
    clearPendingAttachments();
    await persistState();
    markBackupSavedNow();
    restartSyncPolling();
    render();
    showToast(`✓ Restored ${sanitized.length} thread(s)${restoredIdentity ? ' & identity key' : ''}`);
    return true;
  }

  function openBackupExportDialog() {
    if (!el.backupExportDialog) {
      exportAllData();
      return;
    }
    if (el.backupExportPass) el.backupExportPass.value = '';
    if (el.backupExportConfirm) el.backupExportConfirm.value = '';
    if (el.backupExportError) {
      el.backupExportError.hidden = true;
      el.backupExportError.textContent = '';
    }
    el.backupExportDialog.showModal();
  }

  async function handleBackupExportSubmit(e) {
    e.preventDefault();
    const pass = (el.backupExportPass && el.backupExportPass.value) || '';
    const confirmPass = (el.backupExportConfirm && el.backupExportConfirm.value) || '';
    if (el.backupExportError) el.backupExportError.hidden = true;

    if (pass || confirmPass) {
      if (pass.length < 4) {
        if (el.backupExportError) {
          el.backupExportError.textContent = 'Passphrase must be at least 4 characters.';
          el.backupExportError.hidden = false;
        }
        return;
      }
      if (pass !== confirmPass) {
        if (el.backupExportError) {
          el.backupExportError.textContent = 'Passphrases do not match.';
          el.backupExportError.hidden = false;
        }
        return;
      }
    }

    if (el.backupExportSubmitBtn) {
      el.backupExportSubmitBtn.disabled = true;
      el.backupExportSubmitBtn.textContent = pass ? 'Encrypting…' : 'Preparing…';
    }
    try {
      const payload = await buildBackupPayload({ includeMedia: true });
      const dateStamp = new Date().toISOString().slice(0, 10);
      if (pass) {
        const encrypted = await window.ThreadsCrypto.encryptJSONWithPassphrase(pass, payload);
        downloadFile(
          `threads-backup-${dateStamp}.encrypted.json`,
          JSON.stringify(encrypted, null, 2),
          'application/json;charset=utf-8'
        );
        showToast('✓ Encrypted backup saved (safe for email/cloud)');
      } else {
        downloadFile(
          `threads-backup-${dateStamp}.json`,
          JSON.stringify(payload, null, 2),
          'application/json;charset=utf-8'
        );
        showToast('✓ Backup saved (keep this file private)');
      }
      markBackupSavedNow();
      if (el.backupExportDialog) el.backupExportDialog.close();
    } catch {
      if (el.backupExportError) {
        el.backupExportError.textContent = 'Could not create backup file.';
        el.backupExportError.hidden = false;
      }
    } finally {
      if (el.backupExportSubmitBtn) {
        el.backupExportSubmitBtn.disabled = false;
        el.backupExportSubmitBtn.textContent = 'Download Backup';
      }
    }
  }

  async function handleBackupUnlockSubmit(e) {
    e.preventDefault();
    if (!pendingEncryptedBackup) return;
    const pass = (el.backupUnlockPass && el.backupUnlockPass.value) || '';
    if (el.backupUnlockError) el.backupUnlockError.hidden = true;
    if (el.backupUnlockSubmitBtn) {
      el.backupUnlockSubmitBtn.disabled = true;
      el.backupUnlockSubmitBtn.textContent = 'Decrypting…';
    }
    try {
      const decrypted = await window.ThreadsCrypto.decryptJSONWithPassphrase(pass, pendingEncryptedBackup);
      if (el.backupUnlockDialog) el.backupUnlockDialog.close();
      pendingEncryptedBackup = null;
      await applyBackupPayload(decrypted, { sourceLabel: 'encrypted backup' });
    } catch {
      if (el.backupUnlockError) {
        el.backupUnlockError.textContent = 'Wrong passphrase — please try again.';
        el.backupUnlockError.hidden = false;
      }
    } finally {
      if (el.backupUnlockSubmitBtn) {
        el.backupUnlockSubmitBtn.disabled = false;
        el.backupUnlockSubmitBtn.textContent = 'Unlock & Restore';
      }
    }
  }

  async function exportAllData() {
    openBackupExportDialog();
  }

  function importAllData(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (parsed && parsed.encrypted && parsed.format === 'threads-backup-encrypted-v1') {
          pendingEncryptedBackup = parsed;
          if (el.backupUnlockPass) el.backupUnlockPass.value = '';
          if (el.backupUnlockError) {
            el.backupUnlockError.hidden = true;
            el.backupUnlockError.textContent = '';
          }
          if (el.backupUnlockDialog) {
            el.backupUnlockDialog.showModal();
            if (el.backupUnlockPass) requestAnimationFrame(() => el.backupUnlockPass.focus());
          }
          return;
        }
        await applyBackupPayload(parsed, { sourceLabel: 'backup' });
      } catch {
        showToast('Invalid backup file');
      }
    };
    reader.readAsText(file);
  }

  async function openEmergencyKeyCard() {
    try {
      const ident = await ensureIdentity();
      const baseAppUrl = `${window.location.origin}${window.location.pathname}`;
      const nameParam =
        ident.nameConfirmed && ident.displayName
          ? `&name=${encodeURIComponent(ident.displayName)}`
          : '';
      const contactUrl = `${baseAppUrl}#contact=${encodeURIComponent(ident.fingerprint)}${nameParam}`;
      const qrSvg =
        window.ThreadsQR && typeof window.ThreadsQR.toSvg === 'function'
          ? window.ThreadsQR.toSvg(contactUrl, { size: 176 })
          : '';
      let lastBackupAt = 0;
      try {
        lastBackupAt = Number(localStorage.getItem(BACKUP_LAST_AT_KEY)) || 0;
      } catch {
        // ignore
      }
      const backupLabel = lastBackupAt
        ? `${new Date(lastBackupAt).toLocaleDateString()} (${formatBackupAge(lastBackupAt)})`
        : 'Not backed up yet';
      const threadCount = (state.threads || []).filter((th) => th && !th.isSandbox).length;
      const issuedDate = new Date().toISOString().slice(0, 10);
      const displayName = ident.nameConfirmed && ident.displayName ? ident.displayName : '';
      const role = ident.role || '';

      const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Threads Emergency Key Card — ${escapeHtml(ident.fingerprint)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 28px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #f8fafc; }
  .card { max-width: 680px; margin: 0 auto; background: #ffffff; border: 2px solid #0f172a; border-radius: 16px; padding: 28px; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; border-bottom: 1px solid #cbd5e1; padding-bottom: 16px; }
  .brand { font-size: 1.25rem; font-weight: 800; letter-spacing: -0.02em; }
  .sub { font-size: 0.85rem; color: #475569; margin-top: 2px; }
  .id-box { margin: 18px 0; padding: 14px 16px; background: #f1f5f9; border-radius: 10px; }
  .label { font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; }
  .fp { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 1.6rem; font-weight: 800; letter-spacing: 0.04em; margin-top: 4px; }
  .grid { display: flex; gap: 24px; align-items: center; flex-wrap: wrap; margin: 18px 0; }
  .qr { background: #ffffff; padding: 10px; border: 1px solid #cbd5e1; border-radius: 10px; line-height: 0; }
  .meta { flex: 1; min-width: 220px; font-size: 0.9rem; line-height: 1.6; }
  .meta p { margin: 4px 0; }
  .steps { margin: 18px 0 0; padding-left: 18px; font-size: 0.88rem; line-height: 1.65; color: #334155; }
  .notes { margin-top: 18px; border: 1.5px dashed #94a3b8; border-radius: 10px; padding: 12px 14px; min-height: 76px; }
  .actions { text-align: center; margin-top: 20px; }
  .print-btn { background: #10b981; color: #fff; border: none; border-radius: 999px; padding: 10px 22px; font-size: 0.92rem; font-weight: 700; cursor: pointer; }
  @media print {
    body { padding: 0; background: #fff; }
    .card { border: 2px solid #0f172a; box-shadow: none; }
    .actions { display: none; }
  }
</style>
</head>
<body>
  <div class="card">
    <div class="top">
      <div>
        <div class="brand">Threads — Emergency Key Card</div>
        <div class="sub">Keep this card offline in a safe place. It helps you recover your account &amp; share your Public ID.</div>
      </div>
      <div class="sub">Issued: ${escapeHtml(issuedDate)}</div>
    </div>

    <div class="id-box">
      <div class="label">Public ID (Fingerprint)</div>
      <div class="fp">${escapeHtml(ident.fingerprint)}</div>
      ${displayName ? `<div class="sub" style="margin-top:6px"><strong>${escapeHtml(displayName)}</strong>${role ? ` · ${escapeHtml(role)}` : ''}</div>` : ''}
    </div>

    <div class="grid">
      <div class="qr">${qrSvg}</div>
      <div class="meta">
        <p><strong>Scan to Contact:</strong> Opens a direct encrypted chat with this Public ID in Threads.</p>
        <p><strong>Active Threads:</strong> ${threadCount}</p>
        <p><strong>Last Backup File:</strong> ${escapeHtml(backupLabel)}</p>
        <p><strong>App URL:</strong> ${escapeHtml(baseAppUrl)}</p>
      </div>
    </div>

    <div class="label">Recovery Checklist</div>
    <ol class="steps">
      <li>Save your encrypted backup file (<code>More → Export JSON backup</code>) in a safe folder, email, or USB drive.</li>
      <li>On a new device, open Threads and choose <code>More → Import JSON backup</code> (or use <code>Transfer to Another Device</code>).</li>
      <li>Enter your backup passphrase below (write it by hand after printing — never leave it in plaintext online).</li>
    </ol>

    <div class="notes">
      <div class="label">Backup Passphrase (write by hand — keep offline)</div>
    </div>
  </div>
  <div class="actions">
    <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
  </div>
</body>
</html>`;

      const popup = window.open('', '_blank');
      if (popup && popup.document) {
        popup.document.open();
        popup.document.write(html);
        popup.document.close();
      } else {
        downloadFile(
          `threads-key-card-${ident.fingerprint}.html`,
          html,
          'text/html;charset=utf-8'
        );
        showToast('Key Card downloaded (popup blocked)');
      }
    } catch {
      showToast('Could not generate Emergency Key Card');
    }
  }

  function stopTransferCountdown() {
    if (transferCountdownTimer) {
      clearInterval(transferCountdownTimer);
      transferCountdownTimer = null;
    }
  }

  function startTransferCountdown(expiresInSeconds = 600) {
    stopTransferCountdown();
    const expiresAt = Date.now() + expiresInSeconds * 1000;
    const renderTick = () => {
      if (!el.transferCountdownText) return;
      const rem = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
      if (rem <= 0) {
        el.transferCountdownText.textContent = 'Expired — generate a new code';
        stopTransferCountdown();
        return;
      }
      const m = String(Math.floor(rem / 60)).padStart(2, '0');
      const s = String(rem % 60).padStart(2, '0');
      el.transferCountdownText.textContent = `Expires in ${m}:${s} (single-use)`;
    };
    renderTick();
    transferCountdownTimer = setInterval(renderTick, 1000);
  }

  function switchTransferTab(tab) {
    const isSend = tab !== 'receive';
    if (el.transferTabSend) {
      el.transferTabSend.classList.toggle('is-active', isSend);
      el.transferTabSend.setAttribute('aria-selected', String(isSend));
    }
    if (el.transferTabReceive) {
      el.transferTabReceive.classList.toggle('is-active', !isSend);
      el.transferTabReceive.setAttribute('aria-selected', String(!isSend));
    }
    if (el.transferPanelSend) el.transferPanelSend.hidden = !isSend;
    if (el.transferPanelReceive) el.transferPanelReceive.hidden = isSend;
  }

  function parseTransferCode(raw) {
    let text = String(raw || '').trim();
    if (!text) return null;
    const hashIdx = text.indexOf('#transfer=');
    if (hashIdx !== -1) {
      text = text.slice(hashIdx + '#transfer='.length).split('&')[0].trim();
    }
    const dotIdx = text.indexOf('.');
    if (dotIdx <= 0) return null;
    const transferId = text.slice(0, dotIdx).trim().toLowerCase();
    const transferKey = text.slice(dotIdx + 1).trim();
    if (!/^[a-f0-9]{32}$/.test(transferId) || transferKey.length < 20) return null;
    return { transferId, transferKey };
  }

  function openDeviceTransferDialog(initialTab = 'send', prefillCode = '') {
    if (!el.deviceTransferDialog) return;
    stopTransferCountdown();
    activeTransferUrl = '';
    if (el.transferSendError) {
      el.transferSendError.hidden = true;
      el.transferSendError.textContent = '';
    }
    if (el.transferReceiveError) {
      el.transferReceiveError.hidden = true;
      el.transferReceiveError.textContent = '';
    }
    if (el.transferResultBox) el.transferResultBox.hidden = true;
    if (el.transferReceiveInput) el.transferReceiveInput.value = prefillCode || '';
    switchTransferTab(initialTab);
    if (!el.deviceTransferDialog.open) {
      el.deviceTransferDialog.showModal();
    }
  }

  async function handleGenerateDeviceTransfer() {
    if (el.transferSendError) el.transferSendError.hidden = true;
    const relayUrl = getEffectiveRelayUrl();
    if (!relayUrl) {
      if (el.transferSendError) {
        el.transferSendError.textContent = 'Sync relay is disabled. Enable Live Sync or use Export JSON backup.';
        el.transferSendError.hidden = false;
      }
      return;
    }
    if (el.transferGenerateBtn) {
      el.transferGenerateBtn.disabled = true;
      el.transferGenerateBtn.textContent = 'Encrypting & uploading…';
    }
    try {
      const includeMedia = Boolean(el.transferIncludeMedia && el.transferIncludeMedia.checked);
      const payload = await buildBackupPayload({ includeMedia });
      const transferKey = window.ThreadsCrypto.generateSyncKeyB64Url();
      const randBytes = window.ThreadsCrypto.generateSyncKeyB64Url();
      const transferId = (await window.ThreadsCrypto.sha256Hex(`xfer:${Date.now()}:${randBytes}`)).slice(0, 32);
      const envelope = await window.ThreadsCrypto.encryptJSONWithRawKey(transferKey, payload);
      const bodyStr = JSON.stringify({ envelope });
      if (bodyStr.length > 9.5 * 1024 * 1024) {
        throw new Error('Transfer exceeds 9.5 MB. Uncheck "Include media attachments" or use Export JSON backup.');
      }

      const res = await fetch(`${relayUrl.replace(/\/+$/, '')}/transfer/${transferId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bodyStr,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Upload failed (${res.status})`);
      }

      const transferCode = `${transferId}.${transferKey}`;
      const baseAppUrl = `${window.location.origin}${window.location.pathname}`;
      activeTransferUrl = `${baseAppUrl}#transfer=${transferCode}`;

      if (el.transferCodeOutput) el.transferCodeOutput.value = transferCode;
      if (el.transferQrBox) {
        el.transferQrBox.innerHTML =
          window.ThreadsQR && typeof window.ThreadsQR.toSvg === 'function'
            ? window.ThreadsQR.toSvg(activeTransferUrl, { size: 192 })
            : '';
      }
      if (el.transferResultBox) el.transferResultBox.hidden = false;
      startTransferCountdown(Number(data.expiresIn) || 600);
      showToast('✓ One-time transfer ready (expires in 10 min)');
    } catch (err) {
      if (el.transferSendError) {
        el.transferSendError.textContent = (err && err.message) || 'Could not create transfer.';
        el.transferSendError.hidden = false;
      }
    } finally {
      if (el.transferGenerateBtn) {
        el.transferGenerateBtn.disabled = false;
        el.transferGenerateBtn.textContent = 'Generate Transfer QR & Code';
      }
    }
  }

  async function handleReceiveDeviceTransfer() {
    if (el.transferReceiveError) el.transferReceiveError.hidden = true;
    const raw = (el.transferReceiveInput && el.transferReceiveInput.value) || '';
    const parsedCode = parseTransferCode(raw);
    if (!parsedCode) {
      if (el.transferReceiveError) {
        el.transferReceiveError.textContent = 'Invalid transfer code or link.';
        el.transferReceiveError.hidden = false;
      }
      return;
    }
    const relayUrl = getEffectiveRelayUrl();
    if (!relayUrl) {
      if (el.transferReceiveError) {
        el.transferReceiveError.textContent = 'Sync relay is disabled.';
        el.transferReceiveError.hidden = false;
      }
      return;
    }
    if (el.transferReceiveBtn) {
      el.transferReceiveBtn.disabled = true;
      el.transferReceiveBtn.textContent = 'Downloading & decrypting…';
    }
    try {
      const res = await fetch(
        `${relayUrl.replace(/\/+$/, '')}/transfer/${encodeURIComponent(parsedCode.transferId)}?_=${Date.now()}`,
        { cache: 'no-store' }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.envelope) {
        throw new Error(data.error || 'Transfer code expired, invalid, or already used.');
      }
      const decrypted = await window.ThreadsCrypto.decryptJSONWithRawKey(
        parsedCode.transferKey,
        data.envelope
      );
      if (el.deviceTransferDialog) el.deviceTransferDialog.close();
      await applyBackupPayload(decrypted, { sourceLabel: 'device transfer' });
    } catch (err) {
      if (el.transferReceiveError) {
        el.transferReceiveError.textContent = (err && err.message) || 'Could not restore transfer.';
        el.transferReceiveError.hidden = false;
      }
    } finally {
      if (el.transferReceiveBtn) {
        el.transferReceiveBtn.disabled = false;
        el.transferReceiveBtn.textContent = 'Transfer & Restore';
      }
    }
  }

  async function clearAllData() {
    const listedThreads = (state.threads || []).filter((t) => t && t.listedOnBoard && t.listingId && t.deleteToken);
    const confirmed = window.confirm(
      'Erase all local data? This cannot be undone.\n\n' +
      '• Deletes all local threads, contacts, files & your Public ID\n' +
      '• Unlists your open Browse listings\n' +
      '• In-progress / delivered donations stay public for transparency\n' +
      '• Copies synced to other devices remain on their devices'
    );
    if (!confirmed) return;

    for (const th of listedThreads) {
      await unlistBrowseListing(th, { skipConfirm: true });
    }
    try {
      localStorage.removeItem('threads_board_local_v1');
      localStorage.removeItem(BACKUP_LAST_AT_KEY);
      localStorage.removeItem(BACKUP_SNOOZE_UNTIL_KEY);
    } catch {
      // ignore
    }

    revokeRenderedUrls();
    await window.ThreadsStorage.clearAll();
    signingIdentity = null;
    pubKeyRegisteredFp = '';
    state = window.ThreadsStorage.defaultState();
    cancelEdit();
    clearPendingAttachments();
    el.lockScreen.hidden = true;
    el.app.setAttribute('data-view', 'list');
    if (window.location.hash.startsWith('#/thread/')) {
      window.history.replaceState({}, '', window.location.pathname + window.location.search);
    }
    render();
    showToast('All local data erased');
  }

  // ---------- Thread Modal ----------
  function renderTemplateGrid() {
    el.templateGrid.innerHTML = '';
    const TOP_BAR_TPL_IDS = new Set(['blank', 'aid', 'skills', 'intro']);
    for (const tpl of THREAD_TEMPLATES) {
      if (TOP_BAR_TPL_IDS.has(tpl.id)) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'template-card';
      const selected = tpl.id === modalSelectedTemplate;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(selected));
      if (selected) btn.classList.add('is-selected');

      const title = document.createElement('strong');
      title.textContent = t(`tpl_${tpl.id}_name`) || tpl.name;
      const sub = document.createElement('span');
      sub.textContent = t(`tpl_${tpl.id}_sub`) || tpl.subtitle;
      btn.append(title, sub);

      btn.addEventListener('click', () => {
        const prevTpl = THREAD_TEMPLATES.find((t) => t.id === modalSelectedTemplate);
        const currentVal = el.threadNameInput.value.trim();
        modalSelectedTemplate = tpl.id;
        modalSelectedColor = tpl.color;
        el.verifiableCheckbox.checked = tpl.verifiable;
        if (!currentVal || (prevTpl && currentVal === prevTpl.defaultTitle)) {
          el.threadNameInput.value = tpl.defaultTitle;
        }
        renderTemplateGrid();
        renderColorSwatches();
      });

      el.templateGrid.appendChild(btn);
    }
  }

  function renderColorSwatches() {
    el.colorSwatches.innerHTML = '';
    for (const color of COLORS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'swatch';
      btn.style.backgroundColor = color;
      btn.setAttribute('role', 'radio');
      const selected = color === modalSelectedColor;
      btn.setAttribute('aria-checked', String(selected));
      btn.setAttribute('aria-label', `Color ${color}`);
      if (selected) btn.classList.add('is-selected');
      btn.addEventListener('click', () => {
        modalSelectedColor = color;
        renderColorSwatches();
      });
      el.colorSwatches.appendChild(btn);
    }
  }

  function openModal(mode, { showTemplates = false } = {}) {
    closeDropdowns();
    modalMode = mode;
    if (mode === 'rename') {
      const thread = getActiveThread();
      if (!thread) return;
      el.modalTitle.textContent = t('modalRenameThread');
      el.modalSubmitBtn.textContent = t('save');
      el.threadNameInput.value = thread.title;
      modalSelectedColor = thread.color || COLORS[0];
      el.templatePickerGroup.hidden = true;
      el.verifiableToggleWrap.hidden = true;
    } else {
      el.modalTitle.textContent = showTemplates ? t('starterTemplate') : t('modalNewThread');
      el.modalSubmitBtn.textContent = t('create');
      if (showTemplates) {
        modalSelectedTemplate = 'family_essentials';
        const defaultTpl = THREAD_TEMPLATES.find((x) => x.id === modalSelectedTemplate);
        el.threadNameInput.value = (defaultTpl && defaultTpl.defaultTitle) || '';
        modalSelectedColor = (defaultTpl && defaultTpl.color) || COLORS[0];
        el.verifiableCheckbox.checked = Boolean(defaultTpl && defaultTpl.verifiable);
      } else {
        el.threadNameInput.value = '';
        modalSelectedTemplate = 'blank';
        modalSelectedColor = COLORS[state.threads.length % COLORS.length];
        el.verifiableCheckbox.checked = false;
      }
      el.templatePickerGroup.hidden = !showTemplates;
      el.verifiableToggleWrap.hidden = false;
      if (showTemplates) renderTemplateGrid();
    }
    renderColorSwatches();
    el.modalBackdrop.hidden = false;
    requestAnimationFrame(() => {
      el.threadNameInput.focus();
      el.threadNameInput.select();
    });
  }

  function closeModal() {
    el.modalBackdrop.hidden = true;
  }

  function handleModalSubmit(e) {
    e.preventDefault();
    const name = el.threadNameInput.value.trim();
    if (!name) return;

    if (modalMode === 'rename') {
      renameActiveThread(name, modalSelectedColor);
    } else {
      const tpl = THREAD_TEMPLATES.find((t) => t.id === modalSelectedTemplate) || null;
      const isVerifiable = el.verifiableCheckbox.checked;
      closeModal();
      if (isVerifiable) {
        requireNamedIdentity(async () => {
          await createThread(name, modalSelectedColor, true, tpl);
        });
      } else {
        createThread(name, modalSelectedColor, false, tpl);
      }
      return;
    }
    closeModal();
  }

  // ---------- Dropdowns ----------
  function closeDropdowns() {
    el.dataMenu.hidden = true;
    el.dataMenuBtn.setAttribute('aria-expanded', 'false');
    el.threadMenu.hidden = true;
    el.threadMenuBtn.setAttribute('aria-expanded', 'false');
  }

  function toggleDropdown(menu, btn) {
    const isHidden = menu.hidden;
    closeDropdowns();
    if (isHidden) {
      menu.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
    }
  }

  async function startFromTemplate(templateId, draftLang = '') {
    const tpl = THREAD_TEMPLATES.find((x) => x.id === templateId);
    if (!tpl) return;
    await createThread(tpl.defaultTitle || t(`tpl_${tpl.id}_name`), tpl.color, tpl.verifiable, tpl, draftLang);
  }

  // ---------- Events ----------
  function bindEvents() {
    el.newThreadBtn.addEventListener('click', createInstantPrivateThread);

    if (el.contactsTabBtn) {
      el.contactsTabBtn.addEventListener('click', openAddContactDialog);
    }

    if (el.contactCancelBtn && el.addContactDialog) {
      el.contactCancelBtn.addEventListener('click', () => el.addContactDialog.close());
    }
    if (el.collabCancelBtn && el.collabDialog) {
      el.collabCancelBtn.addEventListener('click', () => el.collabDialog.close());
    }
    if (el.collabDialog) {
      el.collabDialog.addEventListener('click', (e) => {
        if (e.target === el.collabDialog) el.collabDialog.close();
      });
    }
    if (el.collabCopyLinkBtn) {
      el.collabCopyLinkBtn.addEventListener('click', async () => {
        const thread = getActiveThread();
        if (!thread) return;
        const mode = (el.collabModeSelect && el.collabModeSelect.value) || 'edit';
        try {
          await prepareThreadForCollab(thread, mode);
          const baseAppUrl = `${window.location.origin}${window.location.pathname}`;
          const link = window.ThreadsSync.createLiveActionLink(baseAppUrl, thread, {
            includeWrite: true,
            collabMode: mode,
            ownerFp: thread.ownerFp,
          });
          if (el.collabDialog) el.collabDialog.close();
          if (link && navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(link);
            showToast(`✓ Invite link copied (${mode === 'edit' ? 'Append & Edit' : 'Append only'})`);
          } else if (link) {
            window.prompt('Copy collaborator invite link:', link);
          }
        } catch (err) {
          showToast((err && err.message) || 'Could not create collaborator link');
        }
      });
    }
    if (el.collabForm) {
      el.collabForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const thread = getActiveThread();
        if (!thread) return;
        const mode = (el.collabModeSelect && el.collabModeSelect.value) || 'edit';
        const raw = (el.collabIdsInput && el.collabIdsInput.value) || '';
        const fps = Array.from(
          new Set(raw.toLowerCase().match(/[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}/g) || [])
        );
        if (fps.length === 0) {
          showToast('Enter at least one valid Public ID, or click Copy Invite Link');
          return;
        }
        try {
          await prepareThreadForCollab(thread, mode);
          const existing = new Set(Array.isArray(thread.groupMemberFps) ? thread.groupMemberFps : []);
          fps.forEach((fp) => existing.add(fp));
          thread.groupMemberFps = Array.from(existing);
          thread.contactInvitePending = true;
          await persistState();
          deliverContactInvite(thread).catch(() => { });
          if (el.collabDialog) el.collabDialog.close();
          showToast(`✓ Invited ${fps.length} collaborator${fps.length === 1 ? '' : 's'} (${mode === 'edit' ? 'Append & Edit' : 'Append only'})`);
        } catch (err) {
          showToast((err && err.message) || 'Could not invite collaborator');
        }
      });
    }
    if (el.addContactDialog) {
      el.addContactDialog.addEventListener('click', (e) => {
        if (e.target === el.addContactDialog) el.addContactDialog.close();
      });
    }
    if (el.contactAddMoreBtn && el.contactMoreMembersBox) {
      el.contactAddMoreBtn.addEventListener('click', () => {
        el.contactMoreMembersBox.hidden = false;
        el.contactAddMoreBtn.hidden = true;
        if (el.contactIdInput) el.contactIdInput.required = false;
        if (el.contactSubmitBtn) el.contactSubmitBtn.textContent = 'Create Group';
        if (el.contactExtraIdsInput) el.contactExtraIdsInput.focus();
      });
    }
    if (el.contactCopyLinkBtn) {
      el.contactCopyLinkBtn.addEventListener('click', async () => {
        const name = (el.contactNameInput && el.contactNameInput.value.trim()) || '';
        if (!name) {
          showToast('Enter a group name first');
          if (el.contactNameInput) el.contactNameInput.focus();
          return;
        }
        const memberFps = parseContactMemberIds();
        const thread = await createInviteGroupThread(name, memberFps);
        const baseAppUrl = `${window.location.origin}${window.location.pathname}`;
        const joinLink = window.ThreadsSync
          ? window.ThreadsSync.createLiveActionLink(baseAppUrl, thread, { includeWrite: true })
          : '';
        if (el.addContactDialog) el.addContactDialog.close();
        selectThread(thread.id);
        if (joinLink && navigator.clipboard && navigator.clipboard.writeText) {
          try {
            await navigator.clipboard.writeText(joinLink);
            showToast('✓ Join link copied!');
            return;
          } catch {
            // fallback below
          }
        }
        if (joinLink) {
          prompt('Copy this join link:', joinLink);
        }
      });
    }
    if (el.addContactForm) {
      el.addContactForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = (el.contactNameInput && el.contactNameInput.value.trim()) || '';
        if (!name) return;
        const groupMode = Boolean(el.contactMoreMembersBox && !el.contactMoreMembersBox.hidden);
        const memberFps = parseContactMemberIds();

        if (groupMode || memberFps.length > 1) {
          const thread = await createInviteGroupThread(name, memberFps);
          if (el.addContactDialog) el.addContactDialog.close();
          selectThread(thread.id);
          showToast(`✓ Group "${name}" created`);
          return;
        }

        const normFp = memberFps[0] || '';
        if (!normFp) {
          showToast('Enter a valid Public ID (e.g. 9717-f195-2ae4)');
          return;
        }
        const existingContact = state.threads.find(
          (t) => t && t.isContact && t.contactMeta && String(t.contactMeta.publicId || '').toLowerCase() === normFp
        );
        if (existingContact) {
          existingContact.contactMeta.name = name;
          if (el.addContactDialog) el.addContactDialog.close();
          await persistState();
          selectThread(existingContact.id);
          showToast(`Opened existing contact "${name}"`);
          return;
        }
        const now = Date.now();
        await ensureIdentity();
        const thread = {
          id: createId(),
          title: name,
          color: COLORS[state.threads.length % COLORS.length],
          pinned: false,
          verifiable: true,
          isContact: true,
          contactInvitePending: true,
          contactMeta: { name, publicId: normFp },
          createdAt: now,
          updatedAt: now,
          messages: [],
          anchors: [],
        };
        thread.genesisHash = await window.ThreadsChain.computeGenesisHash(thread);
        state.threads.unshift(thread);
        if (el.addContactDialog) el.addContactDialog.close();
        await persistState();
        selectThread(thread.id);
        showToast(`✓ Contact "${name}" added`);
      });
    }
    if (el.vaCancelBtn && el.voucherApplyDialog) {
      el.vaCancelBtn.addEventListener('click', () => el.voucherApplyDialog.close());
    }
    if (el.voucherApplyForm) {
      el.voucherApplyForm.addEventListener('submit', handleSendVoucherApplication);
    }
    if (el.vaCopyBtn) {
      el.vaCopyBtn.addEventListener('click', async () => {
        const { json } = await buildVoucherApplicationData();
        copyMessage(json);
        showToast('✓ vouchers.json entry copied!');
      });
    }
    if (el.vouchersPickerCloseBtn && el.vouchersPickerDialog) {
      el.vouchersPickerCloseBtn.addEventListener('click', () => el.vouchersPickerDialog.close());
    }
    if (el.blockedContactsCloseBtn && el.blockedContactsDialog) {
      el.blockedContactsCloseBtn.addEventListener('click', () => el.blockedContactsDialog.close());
    }
    if (el.blockedUnblockBtn) {
      el.blockedUnblockBtn.addEventListener('click', () => toggleBlockActiveContact());
    }
    if (el.backupReminderSaveBtn) {
      el.backupReminderSaveBtn.addEventListener('click', () => openBackupExportDialog());
    }
    if (el.backupReminderCloseBtn) {
      el.backupReminderCloseBtn.addEventListener('click', () => snoozeBackupReminder());
    }
    if (el.backupExportForm) {
      el.backupExportForm.addEventListener('submit', handleBackupExportSubmit);
    }
    if (el.backupExportCancelBtn && el.backupExportDialog) {
      el.backupExportCancelBtn.addEventListener('click', () => el.backupExportDialog.close());
    }
    if (el.backupExportCardBtn && el.backupExportDialog) {
      el.backupExportCardBtn.addEventListener('click', () => {
        el.backupExportDialog.close();
        openEmergencyKeyCard();
      });
    }
    if (el.backupUnlockForm) {
      el.backupUnlockForm.addEventListener('submit', handleBackupUnlockSubmit);
    }
    if (el.backupUnlockCancelBtn && el.backupUnlockDialog) {
      el.backupUnlockCancelBtn.addEventListener('click', () => {
        pendingEncryptedBackup = null;
        el.backupUnlockDialog.close();
      });
    }
    if (el.transferTabSend) {
      el.transferTabSend.addEventListener('click', () => switchTransferTab('send'));
    }
    if (el.transferTabReceive) {
      el.transferTabReceive.addEventListener('click', () => switchTransferTab('receive'));
    }
    if (el.transferGenerateBtn) {
      el.transferGenerateBtn.addEventListener('click', handleGenerateDeviceTransfer);
    }
    if (el.transferCopyLinkBtn) {
      el.transferCopyLinkBtn.addEventListener('click', () => {
        if (!activeTransferUrl) return;
        copyMessage(activeTransferUrl);
        showToast('✓ Transfer link copied!');
      });
    }
    if (el.transferCopyCodeBtn) {
      el.transferCopyCodeBtn.addEventListener('click', () => {
        const code = (el.transferCodeOutput && el.transferCodeOutput.value) || '';
        if (!code) return;
        copyMessage(code);
        showToast('✓ Transfer code copied!');
      });
    }
    if (el.transferReceiveBtn) {
      el.transferReceiveBtn.addEventListener('click', handleReceiveDeviceTransfer);
    }
    if (el.deviceTransferCloseBtn && el.deviceTransferDialog) {
      el.deviceTransferCloseBtn.addEventListener('click', () => el.deviceTransferDialog.close());
    }
    if (el.deviceTransferDialog) {
      el.deviceTransferDialog.addEventListener('close', () => stopTransferCountdown());
    }
    if (el.vouchersCopyInviteBtn && el.vouchersPickerDialog) {
      el.vouchersCopyInviteBtn.addEventListener('click', () => {
        el.vouchersPickerDialog.close();
        handleInviteVoucher();
      });
    }
    if (el.feedbackCancelBtn && el.feedbackDialog) {
      el.feedbackCancelBtn.addEventListener('click', () => el.feedbackDialog.close());
    }
    if (el.feedbackForm) {
      el.feedbackForm.addEventListener('submit', handleSendFeedbackInThreads);
    }
    if (el.feedbackCopyBtn) {
      el.feedbackCopyBtn.addEventListener('click', async () => {
        const diag = (el.feedbackDiagPreview && el.feedbackDiagPreview.textContent) || (await buildDebugDiagnostics());
        copyMessage(formatFeedbackPayload(diag));
        showToast('✓ Report copied');
      });
    }
    if (el.emptyNewThreadBtn) {
      el.emptyNewThreadBtn.addEventListener('click', createInstantPrivateThread);
    }
    if (el.quickOfferBtn) {
      el.quickOfferBtn.addEventListener('click', () => startFromTemplate('skills'));
    }
    if (el.quickDonationBtn) {
      el.quickDonationBtn.addEventListener('click', () => startFromTemplate('aid'));
    }

    el.threadSearch.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderThreadList();
    });

    el.messagesList.addEventListener('click', (e) => {
      const wiki = e.target.closest('.md-wikilink');
      if (wiki) {
        e.preventDefault();
        const target = String(wiki.dataset.wiki || '').trim().toLowerCase();
        const found = (state.threads || []).find(
          (th) => th && (getThreadDisplayTitle(th).toLowerCase() === target || String(th.title || '').toLowerCase() === target)
        );
        if (found) {
          selectThread(found.id);
        } else {
          showToast(`No thread named "${wiki.dataset.wiki}" yet`);
        }
        return;
      }
      const tagBtn = e.target.closest('.md-tag');
      if (tagBtn) {
        const tag = tagBtn.dataset.tag || '';
        activeTagFilter = activeTagFilter.toLowerCase() === tag.toLowerCase() ? '' : tag;
        if (el.activeTagFilterBtn) {
          el.activeTagFilterBtn.hidden = !activeTagFilter;
          el.activeTagFilterBtn.textContent = activeTagFilter ? `${activeTagFilter} ✕` : '';
        }
        el.threadSearch.value = activeTagFilter;
        searchQuery = activeTagFilter;
        renderThreadList();
        const curThread = getActiveThread();
        if (curThread) renderMessages(curThread, { scrollToBottom: false });
        showToast(activeTagFilter ? `Filtered by ${activeTagFilter}` : 'Tag filter cleared');
        return;
      }
      // On big screens, clicking a message bubble opens it in the right-side Docs editor pane
      if (window.innerWidth >= 1025 && !e.target.closest('a, button, audio, video, input, .md-quiz')) {
        const bubble = e.target.closest('.message-bubble');
        const row = bubble && bubble.closest('.message-row');
        const thread = getActiveThread();
        if (row && row.dataset.messageId && thread) {
          splitNewDraft = false;
          splitNodeId = row.dataset.messageId;
          splitPreview = false;
          renderSplitEditorPane(thread);
        }
      }
    });

    if (el.filterStarredBtn) {
      el.filterStarredBtn.addEventListener('click', () => {
        const thread = getActiveThread();
        if (!thread) return;
        filterStarredOnly = !filterStarredOnly;
        el.filterStarredBtn.setAttribute('aria-pressed', filterStarredOnly ? 'true' : 'false');
        renderMessages(thread, { scrollToBottom: false });
      });
    }

    if (el.activeTagFilterBtn) {
      el.activeTagFilterBtn.addEventListener('click', () => {
        activeTagFilter = '';
        el.activeTagFilterBtn.hidden = true;
        el.activeTagFilterBtn.textContent = '';
        el.threadSearch.value = '';
        searchQuery = '';
        renderThreadList();
        const curThread = getActiveThread();
        if (curThread) renderMessages(curThread, { scrollToBottom: false });
      });
    }

    if (el.newNodeBtn) {
      el.newNodeBtn.addEventListener('click', () => {
        const thread = getActiveThread();
        if (!thread) return;
        splitNewDraft = true;
        splitNodeId = null;
        splitPreview = false;
        renderSplitEditorPane(thread);
      });
    }

    if (el.collapseBubblesBtn && el.chatWorkspace) {
      el.collapseBubblesBtn.addEventListener('click', () => {
        const next = el.chatWorkspace.classList.toggle('bubbles-compact');
        const label = next ? 'Expand bubbles' : 'Compact bubbles';
        el.collapseBubblesBtn.setAttribute('aria-pressed', next ? 'true' : 'false');
        el.collapseBubblesBtn.setAttribute('aria-label', label);
        el.collapseBubblesBtn.title = label;
      });
    }

    if (el.sidebarToggleBtn) {
      el.sidebarToggleBtn.addEventListener('click', () => {
        el.app.classList.toggle('sidebar-collapsed');
      });
    }
    el.backBtn.addEventListener('click', () => {
      filterStarredOnly = false;
      activeTagFilter = '';
      state.activeThreadId = null;
      pruneEmptyDraftThreads(null);
      el.app.setAttribute('data-view', 'list');
      if (window.location.hash.startsWith('#/thread/')) {
        window.history.replaceState({}, '', window.location.pathname + window.location.search);
      }
      persistState();
      render();
    });

    window.addEventListener('hashchange', () => {
      const m = (window.location.hash || '').match(/^#\/thread\/([^/?#]+)$/);
      if (m) {
        const id = decodeURIComponent(m[1]);
        if (state.threads.some((t) => t.id === id) && state.activeThreadId !== id) {
          selectThread(id);
        }
      } else if (!window.location.hash || window.location.hash === '#' || window.location.hash === '#/') {
        if (state.activeThreadId || el.app.getAttribute('data-view') === 'chat') {
          state.activeThreadId = null;
          pruneEmptyDraftThreads(null);
          el.app.setAttribute('data-view', 'list');
          persistState();
          render();
        }
      }
    });

    el.pinThreadBtn.addEventListener('click', togglePinActiveThread);
    if (el.audioCallBtn) {
      el.audioCallBtn.addEventListener('click', () => {
        if (window.ThreadsCall) window.ThreadsCall.startCall(getActiveThread());
      });
    }
    el.putOnChainBtn.addEventListener('click', () => {
      closeDropdowns();
      handlePutOnChainClick();
    });
    el.publishThreadBtn.addEventListener('click', () => {
      closeDropdowns();
      openPublishModal();
    });

    for (const tabBtn of el.threadTabs) {
      tabBtn.addEventListener('click', () => setActiveThreadTab(tabBtn.dataset.tab));
    }

    // Dropdown toggles
    el.dataMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleDropdown(el.dataMenu, el.dataMenuBtn);
      if (el.menuPublicIdLabel && (!el.menuPublicIdLabel.textContent || el.menuPublicIdLabel.textContent === '…')) {
        ensureIdentity()
          .then((ident) => {
            if (ident && ident.fingerprint && el.menuPublicIdLabel) {
              el.menuPublicIdLabel.textContent = ident.fingerprint;
            }
          })
          .catch(() => { });
      }
    });

    el.threadMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleDropdown(el.threadMenu, el.threadMenuBtn);
    });

    el.dataMenu.addEventListener('click', (e) => {
      const item = e.target.closest('[data-action]');
      if (!item) return;
      closeDropdowns();
      const action = item.dataset.action;
      if (action === 'make-announcement' && el.announceMenu && el.announceMenu.showPopover) {
        el.announceMenu.showPopover();
      }
      if (action === 'lock-now') lockAppNow();
      if (action === 'security-settings') openSecurityModal();
      if (action === 'toggle-push' && window.ThreadsCall) {
        window.ThreadsCall.getPushStatus().then(async (st) => {
          if (st.enabled) await window.ThreadsCall.disablePushNotifications();
          else await window.ThreadsCall.enablePushNotifications();
          const next = await window.ThreadsCall.getPushStatus();
          if (el.pushStatusBadge) el.pushStatusBadge.textContent = next.enabled ? 'On' : 'Off';
        });
      }
      if (action === 'manage-blocked') openBlockedContactsDialog();
      if (action === 'publish-settings') openPublishModal({ forceSetup: !(publishConfig && publishConfig.token) });
      if (action === 'identity-settings') openIdentityModal();
      if (action === 'apply-voucher') applyToBecomeVoucher();
      if (action === 'send-feedback') openFeedbackDialog();
      if (action === 'add-home-widget') triggerAddToHomeScreen();
      if (action === 'copy-public-id') {
        ensureIdentity()
          .then(async (ident) => {
            const fp = (ident && ident.fingerprint) || '';
            if (!fp) return;
            const dev = await getDeviceSummary();
            const payload = JSON.stringify(
              {
                fingerprint: fp.toLowerCase(),
                device: dev.model,
                os: dev.os,
                browser: dev.browser,
              },
              null,
              2
            );
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard
                .writeText(payload)
                .then(() => showToast(`✓ Device ID copied: ${fp}`))
                .catch(() => window.prompt('Your Device ID:', payload));
            } else {
              window.prompt('Your Device ID:', payload);
            }
          })
          .catch(() => showToast('Could not read Public ID'));
      }
      if (action === 'import-vthread') el.importVthreadInput.click();
      if (action === 'open-templates') openModal('create', { showTemplates: true });
      if (action === 'sync-settings') openSyncModal();
      if (action === 'toggle-lang' && window.ThreadsI18n) {
        window.ThreadsI18n.toggleLang();
        updateLangButton();
        updateThemeLabel();
        render();
        setComposerKind(composerKind);
        if (!el.modalBackdrop.hidden) renderTemplateGrid();
      }
      if (action === 'toggle-theme') toggleTheme();
      if (action === 'export-all') openBackupExportDialog();
      if (action === 'import-all') el.importFileInput.click();
      if (action === 'print-key-card') openEmergencyKeyCard();
      if (action === 'device-transfer') openDeviceTransferDialog('send');
      if (action === 'clear-all') clearAllData();
    });

    el.threadMenu.addEventListener('click', (e) => {
      const item = e.target.closest('[data-action]');
      if (!item) return;
      closeDropdowns();
      const action = item.dataset.action;
      if (action === 'add-collab') openCollabDialog();
      if (action === 'rename-thread') openModal('rename');
      if (action === 'export-thread') exportActiveThreadMarkdown();
      if (action === 'export-html') handleEasyShareHtml();
      if (action === 'pass-thread') handlePassSignedThread();
      if (action === 'pdf-report') handleOpenCertificate();
      if (action === 'toggle-block-contact') toggleBlockActiveContact();
      if (action === 'delete-thread') deleteActiveThread();
    });

    el.importFileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      importAllData(file);
      e.target.value = '';
    });

    el.importVthreadInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      handleImportSignedThread(file);
      e.target.value = '';
    });

    // Verifiable Chain Menu Items inside Thread More (⋮)
    el.chainStatusPill.addEventListener('click', () => {
      closeDropdowns();
      el.techDetailsBox.hidden = !el.techDetailsBox.hidden;
      syncChainBarVisibility();
    });
    if (el.techDetailsToggle) {
      el.techDetailsToggle.addEventListener('click', () => {
        el.techDetailsBox.hidden = !el.techDetailsBox.hidden;
        syncChainBarVisibility();
      });
    }
    el.cosignBtn.addEventListener('click', () => {
      closeDropdowns();
      handleCosignThread();
    });
    if (el.inviteVoucherBtn) {
      el.inviteVoucherBtn.addEventListener('click', () => {
        closeDropdowns();
        handleInviteVoucher();
      });
    }
    if (el.vouchBannerBtn) el.vouchBannerBtn.addEventListener('click', handleCosignThread);
    if (el.challengeBtn) el.challengeBtn.addEventListener('click', handleChallengeThread);
    el.anchorBtcBtn.addEventListener('click', handleAnchorBitcoin);
    if (el.passThreadBtn) el.passThreadBtn.addEventListener('click', handlePassSignedThread);
    if (el.certificateBtn) el.certificateBtn.addEventListener('click', handleOpenCertificate);

    for (const pill of el.entryPills) {
      pill.addEventListener('click', () => setComposerKind(pill.dataset.kind));
    }
    el.ledgerDirIn.addEventListener('click', () => setLedgerDirection('in'));
    el.ledgerDirOut.addEventListener('click', () => setLedgerDirection('out'));
    el.ledgerAmount.addEventListener('input', updateSendButton);
    el.ledgerRefGen.addEventListener('click', () => {
      el.ledgerRef.value = window.ThreadsChain.generateRefCode();
    });
    el.identityCloseBtn.addEventListener('click', closeIdentityModal);
    el.identityCancelBtn.addEventListener('click', closeIdentityModal);
    if (el.identityDoneBtn) el.identityDoneBtn.addEventListener('click', closeIdentityModal);
    if (el.identityEditBtn) {
      el.identityEditBtn.addEventListener('click', () => {
        if (el.identitySavedView) el.identitySavedView.hidden = true;
        el.identityForm.hidden = false;
        el.identityNameInput.focus();
      });
    }
    el.identityForm.addEventListener('submit', handleIdentitySubmit);
    el.copyFingerprintBtn.addEventListener('click', () => {
      if (signingIdentity && signingIdentity.fingerprint) {
        copyMessage(signingIdentity.fingerprint);
      }
    });
    el.identityModal.addEventListener('click', (e) => {
      if (e.target === el.identityModal) closeIdentityModal();
    });

    // Attachments & Voice
    el.attachBtn.addEventListener('click', () => el.attachFileInput.click());
    el.attachFileInput.addEventListener('change', (e) => {
      addPendingFiles(e.target.files);
      e.target.value = '';
    });
    if (el.cameraBtn && el.cameraFileInput) {
      el.cameraBtn.addEventListener('click', () => el.cameraFileInput.click());
      el.cameraFileInput.addEventListener('change', (e) => {
        addPendingFiles(e.target.files);
        e.target.value = '';
      });
    }
    if (el.videoBtn) {
      el.videoBtn.addEventListener('click', () => startVideoRecording());
    }
    if (el.videoFileInput) {
      el.videoFileInput.addEventListener('change', (e) => {
        addPendingFiles(e.target.files);
        e.target.value = '';
      });
    }
    if (el.videoRecCancelBtn) {
      el.videoRecCancelBtn.addEventListener('click', () => stopVideoRecording(false));
    }
    if (el.videoRecSendBtn) {
      el.videoRecSendBtn.addEventListener('click', () => stopVideoRecording(true));
    }
    if (el.videoRecDialog) {
      el.videoRecDialog.addEventListener('cancel', (e) => {
        e.preventDefault();
        stopVideoRecording(false);
      });
    }

    el.messageInput.addEventListener('paste', (e) => {
      const items = e.clipboardData && e.clipboardData.files;
      if (items && items.length > 0) {
        e.preventDefault();
        addPendingFiles(items);
      }
    });

    // Drag & Drop onto chat pane
    el.chatPane.addEventListener('dragenter', (e) => {
      if (!getActiveThread()) return;
      if (e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) {
        e.preventDefault();
        dragDepth += 1;
        el.dropOverlay.hidden = false;
      }
    });

    el.chatPane.addEventListener('dragover', (e) => {
      if (!getActiveThread()) return;
      if (e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) {
        e.preventDefault();
      }
    });

    el.chatPane.addEventListener('dragleave', () => {
      if (dragDepth > 0) dragDepth -= 1;
      if (dragDepth === 0) el.dropOverlay.hidden = true;
    });

    el.chatPane.addEventListener('drop', (e) => {
      e.preventDefault();
      dragDepth = 0;
      el.dropOverlay.hidden = true;
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        addPendingFiles(e.dataTransfer.files);
      }
    });

    // Voice Recording
    el.recordBtn.addEventListener('click', startRecording);

    let announceLang = 'en';
    const ANNOUNCE_ITEMS = [
      {
        id: 'aid',
        name: 'Donations',
        nameAr: 'التبرعات',
        sub: 'Request equipment, laptops, or aid',
        subAr: 'طلب معدات أو أجهزة لابتوب أو مساعدات',
      },
      {
        id: 'skills',
        name: 'Services & Goods',
        nameAr: 'خدمات ومنتجات',
        sub: 'Teaching, skills & handmade goods',
        subAr: 'تدريس ومهارات ومنتجات يدوية',
      },
      {
        id: 'club',
        name: 'Find a Club or Member',
        nameAr: 'نادٍ محلي أو البحث عن أعضاء',
        sub: 'Start a local club or find members',
        subAr: 'إنشاء نادٍ محلي أو البحث عن أعضاء',
      },
      {
        id: 'other',
        name: 'Other',
        nameAr: 'أخرى',
        sub: 'General community announcement',
        subAr: 'إعلان مجتمعي عام',
      },
    ];
    function renderAnnounceMenu() {
      if (!el.announceMenu) return;
      el.announceMenu.replaceChildren();
      const mkBtn = (code, label) =>
        h(
          'button',
          {
            type: 'button',
            className: announceLang === code ? 'btn-primary small' : 'btn-secondary small',
            style: 'flex:1;padding:4px 8px;font-size:.76rem',
            onclick: (ev) => {
              ev.stopPropagation();
              announceLang = code;
              renderAnnounceMenu();
            },
          },
          label
        );
      el.announceMenu.appendChild(
        h(
          'div',
          { style: 'padding:4px 8px 6px;font-size:.76rem;font-weight:700;color:var(--text-secondary)' },
          announceLang === 'ar' ? 'نشر إعلان في التصفّح' : 'Make Announcement'
        )
      );
      el.announceMenu.appendChild(
        h(
          'div',
          { style: 'display:flex;gap:4px;padding:2px 4px 6px;border-bottom:1px solid var(--border);margin-bottom:4px' },
          mkBtn('en', 'English'),
          mkBtn('ar', 'العربية')
        )
      );
      const isAr = announceLang === 'ar';
      for (const item of ANNOUNCE_ITEMS) {
        el.announceMenu.appendChild(
          h(
            'button',
            {
              type: 'button',
              className: 'composer-template-item',
              role: 'menuitem',
              dir: isAr ? 'rtl' : 'ltr',
              style: isAr ? 'text-align:right' : '',
              onclick: async () => {
                if (el.announceMenu.hidePopover) el.announceMenu.hidePopover();
                await startFromTemplate(item.id, announceLang);
              },
            },
            h('strong', null, isAr ? item.nameAr : item.name),
            h('span', null, isAr ? item.subAr : item.sub)
          )
        );
      }
    }
    if (el.announceMenu) {
      el.announceMenu.addEventListener('beforetoggle', (e) => {
        if (e.newState === 'open') renderAnnounceMenu();
      });
    }
    el.cancelRecordBtn.addEventListener('click', () => stopRecording(false));
    el.sendRecordBtn.addEventListener('click', () => stopRecording(true));

    // Composer
    el.composerForm.addEventListener('submit', (e) => {
      setComposerExpanded(false);
      handleComposerSubmit(e);
    });
    if (el.composerExpandBtn) {
      el.composerExpandBtn.addEventListener('click', () => {
        const next = !(el.threadView && el.threadView.classList.contains('composer-expanded'));
        setComposerExpanded(next);
      });
    }
    if (el.composerSummaryHint) {
      el.composerSummaryHint.addEventListener('click', () => {
        const cur = el.messageInput.value || '';
        el.messageInput.value = `Summary: \n\n${cur}`;
        el.messageInput.focus();
        el.messageInput.setSelectionRange(9, 9);
        updateSendButton();
      });
    }
    if (el.composerSlideHint) {
      el.composerSlideHint.addEventListener('click', () => {
        const cur = el.messageInput.value || '';
        el.messageInput.value = `${cur}\n\nSlide:\n- `;
        el.messageInput.focus();
        const pos = el.messageInput.value.length;
        el.messageInput.setSelectionRange(pos, pos);
        updateSendButton();
      });
    }
    if (el.composerQuizHint) {
      el.composerQuizHint.addEventListener('click', () => {
        const cur = el.messageInput.value || '';
        const prefix = `${cur}\n\nQuiz: `;
        el.messageInput.value = `${prefix}\n- [ ] Option A\n- [x] Correct option\n- [ ] Option C`;
        el.messageInput.focus();
        el.messageInput.setSelectionRange(prefix.length, prefix.length);
        updateSendButton();
      });
    }
    el.cancelEditBtn.addEventListener('click', cancelEdit);

    el.messageInput.addEventListener('input', () => {
      resizeComposer();
      updateSendButton();
      if (composerPreviewOn) {
        clearTimeout(previewRenderTimer);
        previewRenderTimer = setTimeout(renderComposerPreview, 250);
      }
    });

    el.messageInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        if (!el.sendBtn.disabled) el.composerForm.requestSubmit();
        return;
      }
      if (e.key === 'Escape') {
        if (editingMessageId) {
          e.preventDefault();
          cancelEdit();
        } else if (el.threadView && el.threadView.classList.contains('composer-expanded')) {
          e.preventDefault();
          setComposerExpanded(false);
        }
      }
    });

    if (el.composerPreviewBtn) {
      el.composerPreviewBtn.addEventListener('click', () => setComposerPreview(!composerPreviewOn));
    }
    if (el.composerPreview) {
      el.composerPreview.addEventListener('click', (e) => {
        if (e.target.closest('.md-wikilink')) e.preventDefault();
      });
    }

    // Thread Modal
    el.modalForm.addEventListener('submit', handleModalSubmit);
    el.modalCloseBtn.addEventListener('click', closeModal);
    el.modalCancelBtn.addEventListener('click', closeModal);
    el.modalBackdrop.addEventListener('click', (e) => {
      if (e.target === el.modalBackdrop) closeModal();
    });

    // Security Modal & Lock Screen
    el.securityEnableForm.addEventListener('submit', handleEnableEncryption);
    el.securityCloseBtn.addEventListener('click', closeSecurityModal);
    el.securityCancelBtn.addEventListener('click', closeSecurityModal);
    el.securityLockNowBtn.addEventListener('click', lockAppNow);
    el.securityDisableBtn.addEventListener('click', handleDisableEncryption);
    el.securityModal.addEventListener('click', (e) => {
      if (e.target === el.securityModal) closeSecurityModal();
    });

    el.unlockForm.addEventListener('submit', handleUnlockSubmit);
    el.lockResetBtn.addEventListener('click', clearAllData);

    // Publish & Share Modal
    el.publishCloseBtn.addEventListener('click', closePublishModal);
    if (el.shareCopyMsgBtn) {
      el.shareCopyMsgBtn.addEventListener('click', () => {
        if (el.easySharePreview && el.easySharePreview.value) copyMessage(el.easySharePreview.value);
      });
    }
    if (el.easySendVoucherBtn) {
      el.easySendVoucherBtn.addEventListener('click', handleEasySendVoucher);
    }
    if (el.easyLinkPwCheckbox) {
      el.easyLinkPwCheckbox.addEventListener('change', () => {
        el.easyLinkPwRow.hidden = !el.easyLinkPwCheckbox.checked;
        if (el.easyLinkPwCheckbox.checked && !el.easyLinkPwInput.value.trim()) {
          el.easyLinkPwInput.value = window.ThreadsPublish.generatePassphrase();
        }
        const th = getActiveThread();
        if (th) populateEasyShareLinks(th);
      });
    }
    if (el.easyLinkPwInput) {
      el.easyLinkPwInput.addEventListener('input', () => {
        const th = getActiveThread();
        if (th) populateEasyShareLinks(th);
      });
    }
    if (el.easyLinkPwGen) {
      el.easyLinkPwGen.addEventListener('click', () => {
        el.easyLinkPwInput.value = window.ThreadsPublish.generatePassphrase();
        const th = getActiveThread();
        if (th) populateEasyShareLinks(th);
      });
    }
    if (el.easyPrivateCheckbox) {
      el.easyPrivateCheckbox.addEventListener('change', () => {
        const on = el.easyPrivateCheckbox.checked;
        el.easyPassRow.hidden = !on;
        if (on && !el.easyPassInput.value.trim()) {
          el.easyPassInput.value = window.ThreadsPublish.generatePassphrase();
        }
      });
    }
    if (el.easyPassGen) {
      el.easyPassGen.addEventListener('click', () => {
        el.easyPassInput.value = window.ThreadsPublish.generatePassphrase();
      });
    }
    if (el.easyShareHtmlBtn) {
      el.easyShareHtmlBtn.addEventListener('click', handleEasyShareHtml);
    }
    if (el.publishBrowseCategory) {
      el.publishBrowseCategory.addEventListener('change', handlePublishToBrowse);
    }
    if (el.publishBrowseUnlistBtn) {
      el.publishBrowseUnlistBtn.addEventListener('click', async () => {
        const thread = getActiveThread();
        if (!thread) return;
        const ok = await unlistBrowseListing(thread);
        if (ok) syncPublishBrowseCard(thread);
      });
    }
    el.openGhSetupBtn.addEventListener('click', () => {
      const hasGithub = Boolean(publishConfig && publishConfig.token);
      openPublishModal(hasGithub ? { forceGithub: true } : { forceSetup: true });
    });
    el.publishSetupCancel.addEventListener('click', closePublishModal);
    el.publishSetupForm.addEventListener('submit', handlePublishSetupSubmit);
    if (el.publishContactInput) {
      el.publishContactInput.addEventListener('input', () => {
        if (!isPublishingNow && el.publishNowBtn) {
          el.publishNowBtn.disabled = false;
          setPublishMode(publishMode);
        }
      });
    }
    if (el.publishSupportInput) {
      el.publishSupportInput.addEventListener('input', () => {
        if (!isPublishingNow && el.publishNowBtn) {
          el.publishNowBtn.disabled = false;
          setPublishMode(publishMode);
        }
      });
    }
    el.publishReconfigBtn.addEventListener('click', () => openPublishModal({ forceSetup: true }));
    el.modePublicBtn.addEventListener('click', () => setPublishMode('public'));
    if (el.modeSubscribersBtn) el.modeSubscribersBtn.addEventListener('click', () => setPublishMode('subscribers'));
    el.modePrivateBtn.addEventListener('click', () => setPublishMode('private'));
    el.genPassphraseBtn.addEventListener('click', () => {
      el.sharePassphraseInput.value = window.ThreadsPublish.generatePassphrase();
    });
    el.publishNowBtn.addEventListener('click', handlePublishNow);
    el.unpublishBtn.addEventListener('click', handleUnpublish);
    el.downloadHtmlBtn.addEventListener('click', handleDownloadOfflineHtml);
    el.copyPublishedUrlBtn.addEventListener('click', () => {
      if (el.publishedUrlInput.value) copyMessage(el.publishedUrlInput.value);
    });
    el.publishModal.addEventListener('click', (e) => {
      if (e.target === el.publishModal) closePublishModal();
    });

    // Photo Redaction Modal
    el.redactCloseBtn.addEventListener('click', closeRedactModal);
    el.redactUndoBtn.addEventListener('click', handleRedactUndo);
    el.redactResetBtn.addEventListener('click', handleRedactReset);
    el.redactSaveBtn.addEventListener('click', handleRedactSave);
    el.redactModal.addEventListener('click', (e) => {
      if (e.target === el.redactModal) closeRedactModal();
    });
    el.redactCanvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.redactCanvas.setPointerCapture(e.pointerId);
      pushRedactSnapshot();
      isRedacting = true;
      const pt = getCanvasCoords(e);
      pixelateAtCanvasPoint(pt.x, pt.y);
    });
    el.redactCanvas.addEventListener('pointermove', (e) => {
      if (!isRedacting) return;
      e.preventDefault();
      const pt = getCanvasCoords(e);
      pixelateAtCanvasPoint(pt.x, pt.y);
    });
    el.redactCanvas.addEventListener('pointerup', () => {
      isRedacting = false;
    });
    el.redactCanvas.addEventListener('pointercancel', () => {
      isRedacting = false;
    });

    // Sync Relay Modal
    el.syncCloseBtn.addEventListener('click', closeSyncModal);
    el.syncCancelBtn.addEventListener('click', closeSyncModal);
    el.syncClearBtn.addEventListener('click', handleSyncClear);
    el.syncForm.addEventListener('submit', handleSyncSave);
    el.syncModal.addEventListener('click', (e) => {
      if (e.target === el.syncModal) closeSyncModal();
    });
    window.addEventListener('hashchange', handleRecordHashParam);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        const cur = getActiveThread();
        if (cur && cur.unreadCount) {
          cur.unreadCount = 0;
          persistState();
          updateDocumentTitleUnread();
          renderThreadList();
        }
        syncPullAllSyncedThreads({ silent: true });
      }
    });

    // Lightbox
    el.lightboxClose.addEventListener('click', closeLightbox);
    el.lightbox.addEventListener('click', (e) => {
      if (e.target === el.lightbox) closeLightbox();
    });

    // Global clicks & keyboard shortcuts
    document.addEventListener('click', closeDropdowns);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!el.lightbox.hidden) {
          closeLightbox();
        } else if (!el.modalBackdrop.hidden) {
          closeModal();
        } else if (!el.securityModal.hidden) {
          closeSecurityModal();
        } else if (!el.publishModal.hidden) {
          closePublishModal();
        } else if (!el.syncModal.hidden) {
          closeSyncModal();
        } else if (!el.redactModal.hidden) {
          closeRedactModal();
        } else if (!el.identityModal.hidden) {
          closeIdentityModal();
        } else if (!el.dataMenu.hidden || !el.threadMenu.hidden) {
          closeDropdowns();
        } else if (editingMessageId) {
          cancelEdit();
        }
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && el.lockScreen.hidden) {
        e.preventDefault();
        el.threadSearch.focus();
        el.threadSearch.select();
      }
    });
  }

  // ---------- PWA Service Worker ----------
  function registerServiceWorker() {
    if (
      'serviceWorker' in navigator &&
      (location.protocol === 'https:' || location.protocol === 'http:')
    ) {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Non-fatal if offline or unsupported origin
      });
    }
  }

  async function handleCircleParam() {
    const params = new URLSearchParams(window.location.search);
    const circleId = params.get('circle');
    if (!circleId) return;

    if (window.history && window.history.replaceState) {
      window.history.replaceState({}, '', window.location.pathname);
    }

    try {
      const res = await fetch('./circles.json');
      if (!res.ok) return;
      const data = await res.json();
      const item = (data.circles || []).find((x) => x.id === circleId);
      if (!item) return;

      const loc = item.en;
      const draft = `Taking a seat in: ${loc.title} (${loc.city})\nSchedule: ${loc.schedule}\nPublic Venue: ${loc.venue}\nIcebreaker (${loc.icebreaker}):\n`;

      await requireNamedIdentity(async () => {
        await createThread(loc.title, '#10b981', true, {
          name: loc.title,
          starterKind: 'decision',
          starterDraft: draft,
        });
      });
    } catch {
      // ignore if offline
    }
  }

  async function handleIntroParam() {
    const params = new URLSearchParams(window.location.search);
    const introId = params.get('intro');
    if (!introId) return;

    if (window.history && window.history.replaceState) {
      window.history.replaceState({}, '', window.location.pathname);
    }

    try {
      const res = await fetch('./intros.json');
      if (!res.ok) return;
      const data = await res.json();
      const prof = (data.profiles || []).find((p) => p.id === introId);
      if (!prof) return;

      const loc = prof.en;
      const isAnon = Boolean(prof.anonymous || prof.gender === 'women');
      const draft = isAnon
        ? `Assalamu Alaikum (regarding ${loc.name} — vouched by: ${prof.vouchedBy}):\nMy Name:\nCity & Profession:\nMy Family / Community Voucher:\nI would like to respectfully request a family introduction:`
        : `Assalamu Alaikum ${loc.name},\nI saw your vouched introduction (vouched by: ${prof.vouchedBy}).\nI would like to start a respectful, family-open introduction:`;

      await requireNamedIdentity(async () => {
        await createThread(loc.name, '#ec4899', true, {
          name: loc.name,
          starterKind: 'message',
          starterDraft: draft,
        });
      });
    } catch {
      // ignore if offline
    }
  }

  async function handleFulfillParam() {
    const params = new URLSearchParams(window.location.search);
    const reqId = params.get('fulfill');
    if (!reqId) return;

    // Clean the URL so refresh doesn't duplicate
    if (window.history && window.history.replaceState) {
      window.history.replaceState({}, '', window.location.pathname);
    }

    try {
      const res = await fetch('./requests.json');
      if (!res.ok) return;
      const data = await res.json();
      const req = (data.requests || []).find((r) => r.id === reqId);
      if (!req) return;

      const lang = window.ThreadsI18n ? window.ThreadsI18n.getLang() : 'en';
      const loc = req[lang] || req.en;
      const draft =
        req.category === 'skills'
          ? `Connecting with Verified Circle: ${loc.title} (${loc.location})\n` +
          `Service / Lessons: ${loc.need}\n` +
          `Vouched by: ${req.vouchedBy} (${req.voucherFingerprint})\n` +
          `Preferred Schedule & Details:\n`
          : `Fulfilling Verified Request: ${loc.title} (${loc.location})\n` +
          `Need: ${loc.need}\n` +
          `Vouched by: ${req.vouchedBy} (${req.voucherFingerprint})\n` +
          `Equipment Serial Numbers / Manifest:\n` +
          `1. \n2. `;

      await requireNamedIdentity(async () => {
        await createThread(loc.title, '#0ea5e9', true, {
          name: loc.title,
          starterKind: 'decision',
          starterDraft: draft,
        });
      });
    } catch {
      // ignore if offline
    }
  }

  let triggerAddToHomeScreen = () => {
    showToast('Use your browser menu → "Add to Home Screen"');
  };

  // ---------- Mobile PWA Install Banner ----------
  function initPwaInstallBanner() {
    const banner = document.getElementById('pwa-install-banner');
    if (!banner) return;
    const titleEl = document.getElementById('pwa-banner-title');
    const subEl = document.getElementById('pwa-banner-sub');
    const installBtn = document.getElementById('pwa-install-btn');
    const dismissBtn = document.getElementById('pwa-dismiss-btn');

    const DISMISS_KEY = 'threads_pwa_banner_dismissed_v1';
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean(window.navigator.standalone);
    const isIos = /iphone|ipad|ipod/i.test(window.navigator.userAgent || '');
    const isAndroid = /android/i.test(window.navigator.userAgent || '');
    const isMobile = isIos || isAndroid;

    const tipRow = document.getElementById('home-shortcut-tip');
    const tipText = document.getElementById('home-shortcut-tip-text');
    const tipClose = document.getElementById('home-shortcut-tip-close');
    const TIP_DISMISS_KEY = 'threads_shortcut_tip_dismissed_v1';
    let tipDismissed = false;
    try { tipDismissed = localStorage.getItem(TIP_DISMISS_KEY) === '1'; } catch { }
    if (tipRow && tipText && !tipDismissed) {
      const { h } = window.ThreadsUI;
      tipText.replaceChildren();
      if (isAndroid) {
        tipText.append('Install app → long-press its icon → drag Quick Write to Home Screen.');
      } else if (isIos) {
        tipText.append(
          'Tap ',
          h('a', { className: 'quick-link-pill', href: './index.html?action=home' }, 'Home'),
          ' or ',
          h('a', { className: 'quick-link-pill', href: './index.html?action=write' }, 'Quick Write'),
          ' → Share → Add to Home Screen.'
        );
      } else {
        tipText.append(
          'Drag ',
          h('a', { className: 'quick-link-pill', href: './index.html?action=home' }, 'Home'),
          ' or ',
          h('a', { className: 'quick-link-pill', href: './index.html?action=write' }, 'Quick Write'),
          ' to your Bookmarks Bar.'
        );
      }
      tipRow.hidden = false;
      if (tipClose) {
        tipClose.addEventListener('click', () => {
          tipRow.hidden = true;
          try { localStorage.setItem(TIP_DISMISS_KEY, '1'); } catch { }
        });
      }
    }
    let deferredPrompt = null;

    function updateHomeWidgetRow() {
      if (el.homeWidgetRow) {
        el.homeWidgetRow.hidden = isStandalone;
      }
    }

    triggerAddToHomeScreen = async () => {
      if (isStandalone) {
        showToast('✓ Already added to Home Screen');
        if (el.homeWidgetRow) el.homeWidgetRow.hidden = true;
        return;
      }
      if (deferredPrompt) {
        deferredPrompt.prompt();
        try {
          const choice = await deferredPrompt.userChoice;
          if (choice && choice.outcome === 'accepted') {
            if (el.homeWidgetRow) el.homeWidgetRow.hidden = true;
            banner.hidden = true;
            showToast('✓ Added to Home Screen! Long-press icon for quick shortcuts.');
          }
        } catch {
          // ignore
        }
        deferredPrompt = null;
        return;
      }
      if (isIos) {
        showToast('Tap Share (⎋) → "Add to Home Screen", then long-press the icon for shortcuts', 5000);
      } else {
        showToast('Open browser menu (⋮) → "Add to Home screen" / "Install app"', 5000);
      }
    };
    updateHomeWidgetRow();

    function isDismissedRecently() {
      try {
        const ts = Number(localStorage.getItem(DISMISS_KEY) || '0');
        return ts > 0 && Date.now() - ts < 14 * 24 * 60 * 60 * 1000;
      } catch {
        return false;
      }
    }

    function updateBannerCopy() {
      if (deferredPrompt) {
        titleEl.textContent = 'Install Threads App';
        subEl.textContent = 'Add to your Home Screen for fast offline access.';
        installBtn.textContent = 'Install';
        installBtn.hidden = false;
      } else if (isIos && !isStandalone) {
        titleEl.textContent = 'Install Threads on iPhone';
        subEl.textContent = 'Tap Share (⎋) then "Add to Home Screen".';
        installBtn.hidden = true;
      }
    }

    function maybeShowBanner() {
      if (isDismissedRecently() || isStandalone || !isMobile) return;
      if (deferredPrompt || isIos) {
        updateBannerCopy();
        banner.hidden = false;
      }
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      maybeShowBanner();
    });

    window.addEventListener('appinstalled', () => {
      deferredPrompt = null;
      banner.hidden = true;
      if (el.homeWidgetRow) el.homeWidgetRow.hidden = true;
    });

    if (installBtn) {
      installBtn.addEventListener('click', async () => {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        try {
          await deferredPrompt.userChoice;
        } catch {
          // ignore
        }
        deferredPrompt = null;
        banner.hidden = true;
      });
    }

    if (dismissBtn) {
      dismissBtn.addEventListener('click', () => {
        banner.hidden = true;
        try {
          localStorage.setItem(DISMISS_KEY, String(Date.now()));
        } catch {
          // ignore
        }
      });
    }

    maybeShowBanner();
  }

  function initArabicTranslateTip() {
    const tip = document.getElementById('ar-translate-tip');
    const tipText = document.getElementById('ar-translate-tip-text');
    const tipClose = document.getElementById('ar-translate-tip-close');
    if (!tip || !tipText) return;
    const DISMISS_KEY = 'threads_ar_translate_tip_dismissed_v1';
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      dismissed = false;
    }
    if (dismissed) return;
    const langParam = (new URLSearchParams(window.location.search).get('lang') || '').toLowerCase();
    const browserLangs = Array.isArray(navigator.languages) && navigator.languages.length
      ? navigator.languages
      : [navigator.language || ''];
    const isArabic = langParam === 'ar' || browserLangs.some((l) => String(l || '').toLowerCase().startsWith('ar'));
    if (!isArabic) return;
    const root = document.documentElement;
    const isAlreadyTranslated = () =>
      root.classList.contains('translated-rtl') ||
      root.classList.contains('translated-ltr') ||
      (root.lang && root.lang.toLowerCase() !== 'en');
    if (isAlreadyTranslated()) return;
    const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    tipText.textContent = isIos
      ? 'لتعريب الواجهة: اضغط أيقونة القائمة (aA أو ⋯) ← ترجمة إلى العربية'
      : 'لتعريب الواجهة: اضغط قائمة المتصفح (⋮) ← ترجمة';
    tip.hidden = false;
    if (tipClose) {
      tipClose.addEventListener('click', () => {
        tip.hidden = true;
        try {
          localStorage.setItem(DISMISS_KEY, '1');
        } catch {
          // ignore
        }
      });
    }
    if (typeof MutationObserver === 'function') {
      const obs = new MutationObserver(() => {
        if (isAlreadyTranslated()) {
          tip.hidden = true;
          obs.disconnect();
        }
      });
      obs.observe(root, { attributes: true, attributeFilter: ['class', 'lang'] });
    }
  }

  // ---------- Init ----------
  async function init() {
    initTheme();
    initArabicTranslateTip();
    if (window.ThreadsI18n) {
      window.ThreadsI18n.applyDomTranslations();
      updateLangButton();
      updateThemeLabel();
    }
    bindEvents();
    registerServiceWorker();
    initPwaInstallBanner();
    const activeDev = getActiveDevGithub();
    if (activeDev) {
      showToast(`🛠 Developer Test Mode active (@${activeDev})`, 4000);
    }

    try {
      const result = await window.ThreadsStorage.init();
      if (result.locked) {
        updatePrivacyIndicators();
        el.lockScreen.hidden = false;
        requestAnimationFrame(() => el.unlockInput.focus());
        return;
      }

      state = result.state;
      // Seed a single private Sandbox playground on first visit
      try {
        const SEEDED_KEY = 'threads_sandbox_seeded_v1';
        if (state.threads.length === 0 && !localStorage.getItem(SEEDED_KEY)) {
          state.threads.unshift(createSandboxThreadRecord());
          localStorage.setItem(SEEDED_KEY, '1');
          await persistState();
        }
      } catch {
        // ignore if localStorage is restricted
      }
      const ident = await ensureIdentity().catch(() => null);
      if (el.menuPublicIdLabel && ident && ident.fingerprint) {
        el.menuPublicIdLabel.textContent = ident.fingerprint;
      }
      publishConfig = await window.ThreadsStorage.getPublishConfig();
      syncConfig =
        typeof window.ThreadsStorage.getSyncConfig === 'function'
          ? await window.ThreadsStorage.getSyncConfig()
          : null;
      const hashThreadMatch = (window.location.hash || '').match(/^#\/thread\/([^/?#]+)$/);
      if (hashThreadMatch) {
        const hashThreadId = decodeURIComponent(hashThreadMatch[1]);
        state.activeThreadId = state.threads.some((t) => t.id === hashThreadId) ? hashThreadId : null;
      } else {
        // Stay on Home when refreshing "/" without a #/thread/<id> hash
        state.activeThreadId = null;
      }
      if (pruneEmptyDraftThreads(state.activeThreadId)) {
        persistState();
      }
      if (window.ThreadsCall) {
        window.ThreadsCall.init({
          getRelayUrl: () => getEffectiveRelayUrl(),
          getIdentity: () => ensureIdentity(),
          getThreads: () => state.threads || [],
          isBlocked: (fp) => isContactBlocked(fp),
          openThreadById: (tid) => {
            if (state.threads.some((t) => t.id === tid)) selectThread(tid);
          },
          ensureContactSync: async (th) => {
            if (th.sync && th.sync.channelId && th.sync.syncKey && !th.contactInvitePending) {
              return;
            }
            const relayUrl = getEffectiveRelayUrl();
            if (!relayUrl || !window.ThreadsSync) throw new Error('Sync relay unavailable.');
            if (!th.verifiable) {
              th.verifiable = true;
              if (!th.genesisHash) th.genesisHash = await window.ThreadsChain.computeGenesisHash(th);
              th.anchors = th.anchors || [];
            }
            await window.ThreadsSync.ensureThreadSyncMeta(th, relayUrl);
            await window.ThreadsSync.pushThread(th);
            await persistState();
            if (th.contactInvitePending) await deliverContactInvite(th);
          },
          logCallMessage: async (th, text) => {
            const me = await ensureIdentity();
            const node = await window.ThreadsChain.createSignedNode({
              thread: th,
              identity: me,
              text,
              attachments: [],
              kind: 'system',
              ledger: null,
              id: createId(),
            });
            th.messages.push(node);
            th.updatedAt = node.createdAt;
            await persistState();
            renderThreadList();
            if (state.activeThreadId === th.id) renderActiveThread({ scrollToBottom: true });
            if (th.sync) syncPushThread(th);
          },
          showToast,
        });
        window.ThreadsCall.getPushStatus()
          .then((st) => {
            if (el.pushStatusBadge) el.pushStatusBadge.textContent = st.enabled ? 'On' : 'Off';
          })
          .catch(() => {});
        if ('serviceWorker' in navigator) {
          navigator.serviceWorker.addEventListener('message', (ev) => {
            const msg = ev && ev.data;
            if (!msg || msg.type !== 'threads-push-open') return;
            if (msg.channelId) {
              const matchThread = (state.threads || []).find(
                (t) => t && t.sync && String(t.sync.channelId || '').toLowerCase() === String(msg.channelId).toLowerCase()
              );
              if (matchThread) selectThread(matchThread.id);
            }
            if (msg.kind === 'call' && msg.channelId) {
              window.ThreadsCall.pollIncomingCalls({ channelId: msg.channelId });
            } else if (msg.kind === 'message') {
              syncPullAllSyncedThreads({ silent: true });
            }
          });
        }
      }
      render();
      updateDocumentTitleUnread();
      restartSyncPolling();
      if (state.activeThreadId && getActiveThread()) {
        el.app.setAttribute('data-view', 'chat');
        renderActiveThread({ scrollToBottom: true });
      } else {
        el.app.setAttribute('data-view', 'list');
      }
      await handleRecordHashParam();
      await handleFulfillParam();
      await handleIntroParam();
      await handleCircleParam();
      await handleStartupShortcutAction();
      const initParams = new URLSearchParams(window.location.search);
      const tplParam = initParams.get('template');
      const langParam = (initParams.get('lang') || '').toLowerCase();
      const openTemplatesParam = initParams.get('templates') === '1';
      if (tplParam) {
        if (window.history && window.history.replaceState) {
          window.history.replaceState({}, '', window.location.pathname + window.location.hash);
        }
        await startFromTemplate(tplParam, langParam);
      } else if (openTemplatesParam) {
        if (window.history && window.history.replaceState) {
          window.history.replaceState({}, '', window.location.pathname + window.location.hash);
        }
        openThreadModal('create');
      }
    } catch (err) {
      console.error('Threads init error:', err);
      showToast((err && err.message) || 'Could not initialize local storage.');
      render();
    }
  }

  init();
})();
