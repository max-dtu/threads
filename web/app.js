(() => {
  'use strict';

  const THEME_KEY = 'threads_theme_v1';
  const DEFAULT_RELAY_URL =
    (window.ThreadsConfig && window.ThreadsConfig.DEFAULT_RELAY_URL) ||
    'https://threads-zk-relay.xthreads.workers.dev';
  const DEV_FEEDBACK_FALLBACK_FP = 'f715-8b0d-5ca2';
  const DEV_FEEDBACK_NAME = 'Threads Support';
  const APP_BUILD_VERSION = 'v426';
  const tOr = (key, fallback) => {
    const v = t(key);
    return v && v !== key ? v : fallback;
  };
  const isFeature = (name) =>
    !(window.ThreadsConfig && typeof window.ThreadsConfig.isFeatureEnabled === 'function')
      ? true
      : window.ThreadsConfig.isFeatureEnabled(name);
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
      id: 'classroom_pack',
      name: '🎓 Classroom / Course Pack',
      subtitle: 'Announcements + Q&A/Polls + Lecture Notes + Slide-1 QR',
      defaultTitle: 'Course 101',
      color: '#2563eb',
      verifiable: true,
      isClassroomPack: true,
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
      id: 'other',
      name: 'Other',
      nameAr: 'أخرى',
      subtitle: 'Clubs, study groups, events & notices',
      subtitleAr: 'أندية ومجموعات دراسية وفعاليات وإعلانات',
      defaultTitle: 'Community Announcement',
      color: '#64748b',
      verifiable: true,
      starterKind: 'message',
      starterDraft:
        'Title / Topic: \nLocation (City / Online): \nDetails: \nHow to Reach / Next Steps: ',
      starterDraftAr:
        'العنوان / الموضوع: \nالموقع (المدينة / أونلاين): \nالتفاصيل: \nكيفية التواصل / الخطوات التالية: ',
    },
  ];

  // ---------- State ----------
  let state = window.ThreadsStorage.defaultState();
  let signingIdentity = null;
  let publishConfig = null;
  let syncConfig = null;
  let composerKind = 'message'; // 'message' | 'ledger' | 'decision'
  let ledgerDirection = 'in'; // 'in' | 'out'
  let searchQuery = '';
  let threadFindOpen = false;
  let threadFindQuery = '';
  let threadFindScope = 'chapter';
  let threadFindMarks = [];
  let threadFindIdx = -1;
  let threadFindChapterHits = [];
  let pendingFindJumpEdge = null;
  let threadFindInputTimer = null;
  let contactsMode = false;
  let activeThreadTab = 'messages'; // 'messages' | 'ledger' | 'gallery' | 'documents' | 'audio' | 'links'
  let editingMessageId = null;
  let filterStarredOnly = false;
  let activeTagFilter = '';
  let studyFilter = 'all'; // 'all' | 'review' | 'annotated'
  let draftThreadId = null;
  let draftSaveTimer = null;
  let composerPreviewOn = false;
  let previewRenderTimer = null;
  let modalMode = 'create'; // 'create' | 'rename'
  let modalSelectedColor = COLORS[0];
  let modalSelectedTemplate = 'blank';
  let modalAvatar = null;
  let modalAvatarColor = null;
  let modalAvatarScopeColor = '#10b981';
  const AVATAR_EMOJI_PRESETS = ['📚', '💼', '🏠', '💡', '❤️', '🎵', '🎓', '🌍', '⚡', '🛠️', '📝', '🎯'];
  let pendingAfterIdentity = null;
  let toastTimer = null;

  // Tracked object URLs for rendered media blobs so we can revoke them cleanly
  const renderedObjectUrls = new Set();

  // Drag counter for drop overlay
  let dragDepth = 0;

  // ---------- DOM Elements ----------
  const el = {
    app: document.getElementById('app'),
    privacyBadgeText: document.getElementById('privacy-badge-text'),
    pushNotifyBtn: document.getElementById('push-notify-btn'),
    pushStatusBadge: document.getElementById('push-status-badge'),
    audioCallBtn: document.getElementById('audio-call-btn'),
    menuPublicIdLabel: document.getElementById('menu-public-id-label'),
    themeMenuLabel: document.getElementById('theme-menu-label'),
    quickLockBtn: document.getElementById('quick-lock-btn'),
    dataMenuBtn: document.getElementById('data-menu-btn'),
    dataMenu: document.getElementById('data-menu'),
    moveThreadWsBtn: document.getElementById('move-thread-ws-btn'),
    moveWorkspaceDialog: document.getElementById('move-workspace-dialog'),
    moveWorkspaceDesc: document.getElementById('move-workspace-desc'),
    moveWorkspaceList: document.getElementById('move-workspace-list'),
    moveWorkspaceCancelBtn: document.getElementById('move-workspace-cancel-btn'),
    createWorkspaceDialog: document.getElementById('create-workspace-dialog'),
    wsCreateName: document.getElementById('ws-create-name'),
    wsCreateBtn: document.getElementById('ws-create-btn'),
    wsCreateCancelBtn: document.getElementById('ws-create-cancel-btn'),
    newThreadBtn: document.getElementById('new-thread-btn'),
    announceBtn: document.getElementById('announce-btn'),
    announceMenu: document.getElementById('announce-menu'),
    myRepoBtn: document.getElementById('my-repo-btn'),
    contactsTabBtn: document.getElementById('contacts-tab-btn'),
    addContactDialog: document.getElementById('add-contact-dialog'),
    collabDialog: document.getElementById('collab-dialog'),
    collabDialogTitle: document.getElementById('collab-dialog-title'),
    collabMembersWrap: document.getElementById('collab-members-wrap'),
    collabMembersList: document.getElementById('collab-members-list'),
    collabMembersHint: document.getElementById('collab-members-hint'),
    collabForm: document.getElementById('collab-form'),
    collabModeSelect: document.getElementById('collab-mode-select'),
    collabIdsInput: document.getElementById('collab-ids-input'),
    collabCopyLinkBtn: document.getElementById('collab-copy-link-btn'),
    collabCancelBtn: document.getElementById('collab-cancel-btn'),
    menuAddCollabBtn: document.getElementById('menu-add-collab-btn'),
    menuAddCollabLabel: document.getElementById('menu-add-collab-label'),
    muteThreadBtn: document.getElementById('mute-thread-btn'),
    muteThreadLabel: document.getElementById('mute-thread-label'),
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
    leaveThreadBtn: document.getElementById('leave-thread-btn'),
    blockedBanner: document.getElementById('blocked-banner'),
    blockedBannerText: document.getElementById('blocked-banner-text'),
    blockedUnblockBtn: document.getElementById('blocked-unblock-btn'),
    blockedContactsDialog: document.getElementById('blocked-contacts-dialog'),
    blockedContactsList: document.getElementById('blocked-contacts-list'),
    blockedContactsCloseBtn: document.getElementById('blocked-contacts-close-btn'),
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
    searchWrap: document.getElementById('search-wrap'),
    railSearchBtn: document.getElementById('rail-search-btn'),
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
    threadMembersBtn: document.getElementById('thread-members-btn'),
    threadMembersCount: document.getElementById('thread-members-count'),
    threadFindBtn: document.getElementById('thread-find-btn'),
    threadFindBar: document.getElementById('thread-find-bar'),
    threadFindInput: document.getElementById('thread-find-input'),
    threadFindScopeChapter: document.getElementById('thread-find-scope-chapter'),
    threadFindScopeAll: document.getElementById('thread-find-scope-all'),
    threadFindCount: document.getElementById('thread-find-count'),
    threadFindPrev: document.getElementById('thread-find-prev'),
    threadFindNext: document.getElementById('thread-find-next'),
    threadFindClose: document.getElementById('thread-find-close'),
    threadFindChapters: document.getElementById('thread-find-chapters'),
    mobileStudyBtn: document.getElementById('mobile-study-btn'),
    threadMenuBtn: document.getElementById('thread-menu-btn'),
    threadMenu: document.getElementById('thread-menu'),
    threadItemMenu: document.getElementById('thread-item-menu'),

    messagesContainer: document.getElementById('messages-container'),
    messagesList: document.getElementById('messages-list'),
    chatWorkspace: document.getElementById('chat-workspace'),
    splitEditorPane: document.getElementById('split-editor-pane'),
    chatColBar: document.getElementById('chat-col-bar'),
    activeTagFilterBtn: document.getElementById('active-tag-filter-btn'),
    studyFilterWrap: document.getElementById('study-filter-wrap'),
    studyFilterSelect: document.getElementById('study-filter-select'),
    studyFilterClear: document.getElementById('study-filter-clear'),
    filterStarredBtn: document.getElementById('filter-starred-btn'),
    newNodeBtn: document.getElementById('new-node-btn'),
    collapseBubblesBtn: document.getElementById('collapse-bubbles-btn'),
    mediaTabPanel: document.getElementById('media-tab-panel'),
    mediaTabContent: document.getElementById('media-tab-content'),
    composerWrap: document.getElementById('composer-wrap'),
    threadTabs: Array.from(document.querySelectorAll('.thread-tab')),
    tabCountGallery: document.getElementById('tab-count-gallery'),
    tabLedger: document.getElementById('tab-ledger'),
    tabCountLedger: document.getElementById('tab-count-ledger'),
    tabCountDocuments: document.getElementById('tab-count-documents'),
    tabCountAudio: document.getElementById('tab-count-audio'),
    tabCountLinks: document.getElementById('tab-count-links'),
    chainBar: document.getElementById('chain-bar'),
    threadChainMenuGroup: document.getElementById('thread-chain-menu-group'),
    chainStatusPill: document.getElementById('chain-status-pill'),
    techDetailsBox: document.getElementById('tech-details-box'),
    chainMetaText: document.getElementById('chain-meta-text'),
    cosignBtn: document.getElementById('cosign-btn'),
    inviteVoucherBtn: document.getElementById('invite-voucher-btn'),
    vouchBanner: document.getElementById('vouch-banner'),
    vouchBannerText: document.getElementById('vouch-banner-text'),
    vouchBannerBtn: document.getElementById('vouch-banner-btn'),
    readonlyBanner: document.getElementById('readonly-banner'),
    readonlyBannerText: document.getElementById('readonly-banner-text'),
    readonlyActionBtn: document.getElementById('readonly-action-btn'),
    readonlyQrBtn: document.getElementById('readonly-qr-btn'),
    readonlyDiscoverBtn: document.getElementById('readonly-discover-btn'),
    donorInboxBox: document.getElementById('donor-inbox-box'),
    donorInboxSummary: document.getElementById('donor-inbox-summary'),
    donorInboxList: document.getElementById('donor-inbox-list'),
    anchorBtcBtn: document.getElementById('anchor-btc-btn'),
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
    composerInlineMediaBar: document.getElementById('composer-inline-media-bar'),
    splitResizer: document.getElementById('split-resizer'),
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
    avatarPickerGroup: document.getElementById('avatar-picker-group'),
    threadAvatarPreview: document.getElementById('thread-avatar-preview'),
    threadAvatarFile: document.getElementById('thread-avatar-file'),
    threadAvatarUploadBtn: document.getElementById('thread-avatar-upload-btn'),
    threadAvatarResetBtn: document.getElementById('thread-avatar-reset-btn'),
    avatarEmojiPresets: document.getElementById('avatar-emoji-presets'),
    threadAvatarEmojiInput: document.getElementById('thread-avatar-emoji-input'),
    colorPickerGroup: document.getElementById('color-picker-group'),
    colorSwatches: document.getElementById('color-swatches'),
    verifiableToggleWrap: document.getElementById('verifiable-toggle-wrap'),
    verifiableCheckbox: document.getElementById('verifiable-checkbox'),
    broadcastToggleWrap: document.getElementById('broadcast-toggle-wrap'),
    broadcastCheckbox: document.getElementById('broadcast-checkbox'),
    shareChannelBtn: document.getElementById('share-channel-btn'),
    channelQrBtn: document.getElementById('channel-qr-btn'),
    channelDiscoverBtn: document.getElementById('channel-discover-btn'),
    channelDiscoverLabel: document.getElementById('channel-discover-label'),
    emptyDiscoverBtn: document.getElementById('empty-discover-btn'),
    publishChannelModal: document.getElementById('publish-channel-modal'),
    publishChannelForm: document.getElementById('publish-channel-form'),
    publishChannelTopic: document.getElementById('publish-channel-topic'),
    publishChannelDesc: document.getElementById('publish-channel-desc'),
    publishChannelCloseBtn: document.getElementById('publish-channel-close-btn'),
    publishChannelCancelBtn: document.getElementById('publish-channel-cancel-btn'),
    disappearTimerLabel: document.getElementById('disappear-timer-label'),
    viewOnceBtn: document.getElementById('view-once-btn'),
    viewOnceModal: document.getElementById('view-once-modal'),
    viewOnceBody: document.getElementById('view-once-body'),
    viewOnceDoneBtn: document.getElementById('view-once-done-btn'),
    saveTemplateModal: document.getElementById('save-template-modal'),
    saveTemplateForm: document.getElementById('save-template-form'),
    saveTemplateName: document.getElementById('save-template-name'),
    saveTemplateSub: document.getElementById('save-template-sub'),
    saveTemplateCloseBtn: document.getElementById('save-template-close-btn'),
    saveTemplateCancelBtn: document.getElementById('save-template-cancel-btn'),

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
    lightboxEditBtn: document.getElementById('lightbox-edit-btn'),
    lightboxBlurBtn: document.getElementById('lightbox-blur-btn'),
    lightboxDownload: document.getElementById('lightbox-download'),
    lightboxClose: document.getElementById('lightbox-close'),

    publishModal: document.getElementById('publish-modal'),
    publishCloseBtn: document.getElementById('publish-close-btn'),
    publishEasyPanel: document.getElementById('publish-easy-panel'),
    publishBrowseCard: document.getElementById('publish-browse-card'),
    publishBrowseForm: document.getElementById('publish-browse-form'),
    publishBrowseCategory: document.getElementById('publish-browse-category'),
    publishBrowseListed: document.getElementById('publish-browse-listed'),
    publishBrowseStatus: document.getElementById('publish-browse-status'),
    publishBrowseOpenLink: document.getElementById('publish-browse-open-link'),
    publishBrowseUnlistBtn: document.getElementById('publish-browse-unlist-btn'),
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
    importMdNodesInput: document.getElementById('import-md-nodes-input'),
    toast: document.getElementById('toast'),
  };

  // ---------- Helpers ----------
  const {
    createId,
    formatBytes,
    formatDuration,
    classifyFile,
    getInitials,
    getAvatarLabel,
    isSameDay,
    formatTime,
    formatDateLabel,
    formatListTime,
    getMessagePreviewText,
    normalizeFp,
    getThreadContactFp,
    getThreadScopeInfo,
    getThreadOwnerFp,
    formatThreadPublicIdLabel,
    getThreadDisplayTitle,
    collectThreadMedia,
    parseLabeledField,
    parseBrowseListingFields,
    isFirstAnnouncementNode,
    isFirstListingNode,
  } = window.ThreadsDomain;

  function persistState() {
    return engine.persistState();
  }

  function revokeRenderedUrls() {
    for (const url of renderedObjectUrls) {
      URL.revokeObjectURL(url);
    }
    renderedObjectUrls.clear();
  }

  function clearPendingAttachments() {
    window.ThreadsMediaController.clearPendingAttachments();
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
  const showToast = window.ThreadsUI.createToaster(el.toast);

  const engine = window.ThreadsEngine.createEngine({
    storage: window.ThreadsStorage,
    getState: () => state,
    setState: (next) => {
      state = next;
    },
    getIdentity: () => signingIdentity,
    setIdentity: (next) => {
      signingIdentity = next;
    },
    getRelayUrl: () =>
      window.ThreadsSyncController &&
      window.ThreadsSyncController.isRelayNetworkingActive &&
      window.ThreadsSyncController.isRelayNetworkingActive()
        ? getEffectiveRelayUrl()
        : '',
    getColors: () => COLORS,
    seenDmStore: {
      get: () => {
        try {
          const parsed = JSON.parse(localStorage.getItem('threads_dm_seen_v1') || '[]');
          return Array.isArray(parsed) ? parsed : [];
        } catch {
          return [];
        }
      },
      set: (ids) => {
        try {
          localStorage.setItem('threads_dm_seen_v1', JSON.stringify(ids));
        } catch {
          // ignore
        }
      },
    },
    isThreadVisible: (threadId) =>
      threadId === state.activeThreadId &&
      document.visibilityState === 'visible' &&
      el.app.getAttribute('data-view') === 'chat',
    onPeerMessage: (targetFp, thread) => {
      if (isFeature('push') && window.ThreadsPush && typeof window.ThreadsPush.notifyPeerMessage === 'function') {
        window.ThreadsPush.notifyPeerMessage(targetFp, thread);
      }
    },
    onPollCalls: () => {
      if (isFeature('calls') && window.ThreadsCall) window.ThreadsCall.pollIncomingCalls();
    },
    onEvent: (ev) => {
      if (!ev || !ev.type) return;
      if (ev.type === 'storageError') {
        showToast(ev.message);
      } else if (ev.type === 'rekeyUpdated') {
        if (ev.thread && state.activeThreadId === ev.thread.id) {
          renderActiveThread({ scrollToBottom: true });
        }
        showToast(`🔐 Group "${(ev.thread && ev.thread.title) || 'Group'}" encryption key updated`, 4000);
      } else if (ev.type === 'incomingDm' && ev.thread) {
        showToast(
          ev.isGroup
            ? `👥 Added to group "${ev.thread.title}"`
            : `💬 New message from ${(ev.thread.contactMeta && ev.thread.contactMeta.name) || 'Contact'}`,
          4500
        );
      } else if (ev.type === 'introListed') {
        showToast(`✓ Profile verified & listed by ${ev.coordinatorName}!`, 5000);
      } else if (ev.type === 'syncComplete') {
        if (ev.anyChanged) {
          updateDocumentTitleUnread();
          renderThreadList();
          if (ev.activeUpdated) {
            renderActiveThread({ scrollToBottom: true });
          }
        }
        for (const r of ev.replies || []) {
          if (!r.isOpenAndVisible) {
            notifyIncomingReply(r.thread, r.addedMsgs);
          } else {
            showToast(`New verified ${r.addedCount === 1 ? 'reply' : 'replies'} synced!`);
          }
        }
      } else if (ev.type === 'syncError' && !ev.silent) {
        showToast(ev.message || 'Live sync pull failed');
      }
    },
  });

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

  let activeSidebarFolder = 'all';
  let activeReplyTo = null; // { id, preview }

  function setReplyTo(msg) {
    if (!msg || !msg.id) return;
    const raw = String(msg.text || '').replace(/\[[^\]]*:[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
    const preview = raw.length > 72 ? `${raw.slice(0, 72).trim()}…` : (raw || 'message');
    activeReplyTo = { id: msg.id, preview };
    const bar = document.getElementById('composer-reply-bar');
    const lbl = document.getElementById('composer-reply-label');
    if (lbl) lbl.textContent = `↩ Replying to: ${preview}`;
    if (bar) bar.hidden = false;
    if (el.messageInput) el.messageInput.focus();
  }

  function clearReplyTo() {
    activeReplyTo = null;
    const bar = document.getElementById('composer-reply-bar');
    if (bar) bar.hidden = true;
  }

  function copyNodeContextForAi(thread, msg) {
    if (!thread || !msg || !window.ThreadsDomain || !window.ThreadsDomain.formatNodeContextForAi) return;
    const tMap = state.studyAnnotations && state.studyAnnotations[thread.id] ? state.studyAnnotations[thread.id] : null;
    const studyEntry = tMap && msg.id ? tMap[msg.id] : null;
    const colorLabels = tMap && tMap.__sheet__ ? tMap.__sheet__.colorLabels : null;
    const ctxText = window.ThreadsDomain.formatNodeContextForAi({ thread, message: msg, studyEntry, colorLabels });
    copyMessage(ctxText);
    showToast('✓ Context copied for AI');
  }

  // ---------- Workspaces (extracted to web/workspace-controller.js) ----------
  const wsCtrl = () => window.ThreadsWorkspaceController;
  function getWorkspaces() { return wsCtrl().getWorkspaces(); }
  function getActiveWorkspace() { return wsCtrl().getActiveWorkspace(); }
  function tagActiveWorkspace(thread) { return wsCtrl().tagActiveWorkspace(thread); }
  function countThreadsInWorkspace(wsId) { return wsCtrl().countThreadsInWorkspace(wsId); }
  function openCreateWorkspaceDialog() { return wsCtrl().openCreateWorkspaceDialog(); }
  function createWorkspace(opts) { return wsCtrl().createWorkspace(opts); }
  function ensureWorkspaceForImport(opts) { return wsCtrl().ensureWorkspaceForImport(opts); }
  function renameWorkspace(wsId, nextName) { return wsCtrl().renameWorkspace(wsId, nextName); }
  function openEditClusterDialog(wsId) { return wsCtrl().openEditClusterDialog(wsId); }
  function getNotebookStorageKeyForThread(threadId) { return wsCtrl().getNotebookStorageKeyForThread(threadId); }
  function pruneEmptyClusterIfUnused(wsId, opts) { return wsCtrl().pruneEmptyClusterIfUnused(wsId, opts); }
  function createClusterFromThread(threadId) { return wsCtrl().createClusterFromThread(threadId); }
  function moveThreadToWorkspace(threadId, targetWsId) { return wsCtrl().moveThreadToWorkspace(threadId, targetWsId); }
  function openMoveWorkspaceDialog(threadOrThreads, opts) { return wsCtrl().openMoveWorkspaceDialog(threadOrThreads, opts); }

  function getSortedFilteredThreads() {
    // Pure flat list: all threads live together, filtered only by search & audience access pill.
    const base = window.ThreadsDomain.getSortedFilteredThreads(state.threads, searchQuery)
      .filter((th) => th && !th.isStudyThread);
    if (!activeSidebarFolder || activeSidebarFolder === 'all' || !window.ThreadsDomain.matchesSidebarFolder) {
      return base;
    }
    return base.filter((th) =>
      window.ThreadsDomain.matchesSidebarFolder(th, activeSidebarFolder, state.studyAnnotations || {})
    );
  }

  // ---------- Blocked Contacts (extracted to web/security-controller.js) ----------
  const secCtrl = () => window.ThreadsSecurityController;
  function getBlockedContacts() { return secCtrl().getBlockedContacts(); }
  function isContactBlocked(fp) { return secCtrl().isContactBlocked(fp); }
  function isThreadBlocked(thread) { return secCtrl().isThreadBlocked(thread); }
  function updateBlockedContactsMenu() { return secCtrl().updateBlockedContactsMenu(); }
  function renderBlockedContactsDialog() { return secCtrl().renderBlockedContactsDialog(); }
  function openBlockedContactsDialog() { return secCtrl().openBlockedContactsDialog(); }
  function blockContact(fp, name) { return secCtrl().blockContact(fp, name); }
  function unblockContact(fp) { return secCtrl().unblockContact(fp); }
  function toggleBlockActiveContact() { return secCtrl().toggleBlockActiveContact(); }

  // ---------- Rendering ----------
  function render() {
    updatePrivacyIndicators();
    updateBlockedContactsMenu();
    if (window.ThreadsScheduleController && window.ThreadsScheduleController.renderBanner) {
      window.ThreadsScheduleController.renderBanner();
    }
    renderThreadList();
    renderActiveThread();
  }

  function hasParticipatedInThread(thread) {
    return window.ThreadsDomain.hasParticipatedInThread(
      thread,
      signingIdentity && signingIdentity.fingerprint
    );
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

  function resolveFriendlyNameForFp(thread, fp) {
    return window.ThreadsDomain.resolveFriendlyNameForFp(state.threads, thread, fp);
  }

  function collectThreadMembers(thread, myFp) {
    return window.ThreadsDomain.collectThreadMembers(state.threads, thread, myFp, signingIdentity);
  }

  async function renderCollabMembers(thread) {
    if (!el.collabMembersWrap || !el.collabMembersList) return;
    const ident = await ensureIdentity().catch(() => null);
    const myFp = normalizeFp(ident && ident.fingerprint);
    const ownerFp = getThreadOwnerFp(thread);
    const members = collectThreadMembers(thread, myFp);
    const showRoster = members.length > 1 || (thread.isGroup && members.length > 0);
    el.collabMembersWrap.hidden = !showRoster;
    if (el.collabDialogTitle) {
      el.collabDialogTitle.textContent = showRoster ? 'People & Access' : 'Add People';
    }
    if (!showRoster) return;

    const canManage = Boolean(myFp && (!ownerFp || myFp === ownerFp));
    el.collabMembersList.innerHTML = '';
    for (const member of members) {
      const card = document.createElement('div');
      card.className = 'voucher-picker-card';

      const info = document.createElement('div');
      info.className = 'voucher-picker-info';

      const nameEl = document.createElement('div');
      nameEl.className = 'voucher-picker-name';
      nameEl.textContent = `${member.name}${member.isMe ? ' (You)' : ''}`;

      const metaEl = document.createElement('div');
      metaEl.className = 'voucher-picker-meta';
      metaEl.setAttribute('translate', 'no');
      metaEl.style.fontFamily = 'ui-monospace,SFMono-Regular,Menlo,monospace';
      metaEl.textContent = member.fp;

      info.append(nameEl, metaEl);
      card.appendChild(info);

      const actions = document.createElement('div');
      actions.className = 'collab-member-actions';
      const roleMeta = member.roleMeta || { key: member.role || 'member', fullLabel: 'Member (Appender)', desc: '' };

      if (member.isOwner) {
        const pill = document.createElement('span');
        pill.className = 'collab-owner-pill';
        pill.title = roleMeta.desc || 'Full control';
        pill.textContent = 'Owner';
        actions.appendChild(pill);
      } else if (canManage && !member.isMe) {
        const sel = document.createElement('select');
        sel.className = 'collab-role-select';
        sel.dataset.memberFp = member.fp;
        sel.setAttribute('aria-label', `Role for ${member.name}`);
        sel.title = 'Change member power (signed into the thread)';
        const roleOpts = [
          { value: 'editor', text: 'Editor' },
          { value: 'member', text: 'Member (Appender)' },
          { value: 'viewer', text: 'Viewer' },
        ];
        for (const ro of roleOpts) {
          const opt = document.createElement('option');
          opt.value = ro.value;
          opt.textContent = ro.text;
          if (member.role === ro.value) opt.selected = true;
          sel.appendChild(opt);
        }
        sel.addEventListener('change', () => {
          setGroupMemberRole(thread, member.fp, sel.value, member.name);
        });
        actions.appendChild(sel);

        const rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'btn btn-danger-outline small-btn';
        rmBtn.textContent = 'Remove';
        rmBtn.addEventListener('click', () => removeGroupMember(thread, member.fp, member.name));
        actions.appendChild(rmBtn);
      } else {
        const rPill = document.createElement('span');
        rPill.className = `collab-role-pill is-${member.role || 'member'}`;
        rPill.title = roleMeta.desc || '';
        rPill.textContent = roleMeta.fullLabel || 'Member (Appender)';
        actions.appendChild(rPill);

        if (member.isMe) {
          const lvBtn = document.createElement('button');
          lvBtn.type = 'button';
          lvBtn.className = 'btn btn-danger-outline small-btn';
          lvBtn.textContent = 'Leave';
          lvBtn.addEventListener('click', () => leaveGroupThread(thread));
          actions.appendChild(lvBtn);
        }
      }

      card.appendChild(actions);
      el.collabMembersList.appendChild(card);
    }

    if (el.collabMembersHint) {
      if (canManage) {
        el.collabMembersHint.textContent =
          'Change any member’s power (signed into the thread) or remove them to rotate the group encryption key.';
        el.collabMembersHint.hidden = false;
      } else {
        el.collabMembersHint.textContent = 'Only the thread owner can change roles or remove members.';
        el.collabMembersHint.hidden = false;
      }
    }
  }

  async function setGroupMemberRole(thread, targetFp, nextRole, displayName) {
    if (!thread || !engine || !engine.setGroupMemberRole) return;
    const res = await engine.setGroupMemberRole(thread.id, targetFp, nextRole, displayName);
    if (!res || res.error) {
      showToast((res && res.error) || 'Could not update role');
      await renderCollabMembers(thread);
      return;
    }
    await renderCollabMembers(res.thread);
    renderThreadList();
    if (state.activeThreadId === res.thread.id) {
      renderActiveThread({ scrollToBottom: true });
    }
    showToast(`✓ ${res.label} is now ${res.roleLabel}`);
  }

  async function removeGroupMember(thread, targetFp, displayName) {
    const normTarget = normalizeFp(targetFp);
    if (!thread || !normTarget) return;
    const label = displayName || normTarget;
    const confirmed = window.confirm(
      `Remove ${label} (${normTarget}) from "${thread.title}"?\n\nThis rotates the group's encryption key so they can no longer read or send new messages.`
    );
    if (!confirmed) return;

    const res = await engine.removeGroupMember(thread.id, targetFp, displayName);
    if (!res) return;
    await renderCollabMembers(res.thread);
    renderThreadList();
    if (state.activeThreadId === res.thread.id) {
      renderActiveThread({ scrollToBottom: true });
    }
    showToast(`✓ Removed ${res.label} & rotated group encryption key`);
  }

  async function leaveGroupThread(thread) {
    if (!thread) return;
    const confirmed = window.confirm(
      `Leave "${thread.title}"?\n\nA signed notice will be posted to the group, you will stop syncing future messages, and this thread will be removed from your device.`
    );
    if (!confirmed) return;

    if (el.collabDialog && el.collabDialog.open) {
      el.collabDialog.close();
    }
    const prevWsId = window.ThreadsDomain && window.ThreadsDomain.getThreadWorkspaceId
      ? window.ThreadsDomain.getThreadWorkspaceId(thread, getWorkspaces())
      : (thread.workspaceId || 'personal');
    const res = await engine.leaveGroup(thread.id);
    if (!res) return;
    await pruneEmptyClusterIfUnused(prevWsId);
    cancelEdit();
    clearPendingAttachments();
    render();
    showToast(`✓ Left "${res.leftTitle}"`);
  }

  async function openCollabDialog() {
    const thread = getActiveThread();
    if (!thread || !el.collabDialog) return;
    if (el.collabModeSelect) el.collabModeSelect.value = thread.collabMode === 'append' ? 'append' : 'edit';
    if (el.collabIdsInput) el.collabIdsInput.value = '';
    await renderCollabMembers(thread);
    el.collabDialog.showModal();
  }

  async function prepareThreadForCollab(thread, mode) {
    if (!thread) return null;
    activateRelayNetworking();
    const updated = await engine.prepareThreadForCollab(thread.id, mode);
    restartSyncPolling();
    render();
    return updated;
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
    const thread = await engine.createGroup(name, memberFps);
    restartSyncPolling();
    return thread;
  }

  let draggedThreadId = null;

  function renderThreadList() {
    if (window.ThreadsBackup) window.ThreadsBackup.updateBackupReminder();
    const threads = getSortedFilteredThreads();
    const allClusters = getWorkspaces();
    const isFiltering = Boolean(searchQuery.trim()) || (activeSidebarFolder && activeSidebarFolder !== 'all');
    if (el.railSearchBtn) {
      el.railSearchBtn.classList.toggle(
        'is-active',
        Boolean(searchQuery.trim()) || Boolean(activeSidebarFolder && activeSidebarFolder !== 'all')
      );
    }
    el.threadList.innerHTML = '';

    if (threads.length === 0 && (isFiltering || allClusters.length <= 1)) {
      if (searchQuery.trim()) {
        const empty = document.createElement('div');
        empty.className = 'thread-list-empty is-no-matches';
        empty.textContent = t('noMatches');
        el.threadList.appendChild(empty);
        return;
      }

      if (activeSidebarFolder && activeSidebarFolder !== 'all') {
        const empty = document.createElement('div');
        empty.className = 'thread-list-empty is-no-matches';
        empty.textContent = `No ${activeSidebarFolder} threads yet.`;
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

    const appendSectionHeader = (label, count, parent = fragment) => {
      const hdr = document.createElement('div');
      hdr.className = 'thread-section-header';
      hdr.textContent = `${label} (${count})`;
      parent.appendChild(hdr);
    };

    const attachContextGesture = (targetEl, onTrigger) => {
      if (!targetEl || typeof onTrigger !== 'function') return;
      let lpTimer = null;
      let lpFired = false;
      let suppressClickUntil = 0;
      let lpX = 0;
      let lpY = 0;
      const clearLp = () => {
        if (lpTimer) {
          clearTimeout(lpTimer);
          lpTimer = null;
        }
      };
      targetEl.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        clearLp();
        if (Date.now() < suppressClickUntil) return;
        onTrigger({ clientX: ev.clientX, clientY: ev.clientY });
      });
      targetEl.addEventListener('pointerdown', (ev) => {
        if (ev.pointerType !== 'touch' && ev.pointerType !== 'pen') return;
        clearLp();
        lpFired = false;
        lpX = ev.clientX;
        lpY = ev.clientY;
        lpTimer = setTimeout(() => {
          lpTimer = null;
          lpFired = true;
          suppressClickUntil = Date.now() + 600;
          onTrigger({ clientX: lpX, clientY: lpY });
        }, 450);
      });
      targetEl.addEventListener('pointermove', (ev) => {
        if (!lpTimer) return;
        if (Math.hypot(ev.clientX - lpX, ev.clientY - lpY) > 10) clearLp();
      });
      targetEl.addEventListener('pointerup', clearLp);
      targetEl.addEventListener('pointercancel', clearLp);
      targetEl.addEventListener('pointerleave', clearLp);
      targetEl.addEventListener('click', (ev) => {
        if (lpFired || Date.now() < suppressClickUntil) {
          lpFired = false;
          suppressClickUntil = 0;
          ev.preventDefault();
          ev.stopPropagation();
          ev.stopImmediatePropagation();
        }
      }, true);
    };

    const appendThreadItem = (thread, parent = fragment) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'thread-item';
      btn.setAttribute('role', 'option');
      const isSelected = thread.id === state.activeThreadId;
      btn.setAttribute('aria-selected', String(isSelected));
      if (isSelected) btn.classList.add('is-selected');

      const scope = getThreadScopeInfo(thread);
      const contactFp = getThreadContactFp(thread);
      const blocked = Boolean(contactFp && isContactBlocked(contactFp));
      const avatar = document.createElement('div');
      avatar.className = 'avatar';
      const displayTitle = getThreadDisplayTitle(thread);
      btn.title = `${displayTitle} · ${blocked ? '🚫 Blocked' : scope.label}`;
      btn.setAttribute('aria-label', displayTitle);
      applyThreadAvatar(avatar, {
        avatar: thread.avatar,
        avatarColor: thread.avatarColor,
        scopeColor: scope.color,
        title: displayTitle,
      });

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

      if (thread.muted) {
        const muteEl = document.createElement('span');
        muteEl.className = 'mute-indicator';
        muteEl.title = 'Notifications muted';
        muteEl.setAttribute('aria-label', 'Notifications muted');
        muteEl.innerHTML =
          '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.73 21a2 2 0 0 1-3.46 0"/><path d="M18.63 13A17.89 17.89 0 0 1 18 8"/><path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="M18 8a6 6 0 0 0-9.33-5"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
        badges.appendChild(muteEl);
      }

      if (thread.unreadCount > 0) {
        const ub = document.createElement('span');
        ub.className = `unread-badge${thread.muted ? ' is-muted' : ''}`;
        ub.textContent = thread.unreadCount > 99 ? '99+' : String(thread.unreadCount);
        ub.setAttribute('aria-label', `${thread.unreadCount} unread`);
        badges.appendChild(ub);
      }

      if (badges.childNodes.length > 0) {
        bottom.appendChild(badges);
      }

      body.append(top, bottom);
      btn.append(avatar, body);
      if (thread.unreadCount > 0) {
        const rub = document.createElement('span');
        rub.className = `rail-unread-badge${thread.muted ? ' is-muted' : ''}`;
        rub.setAttribute('aria-hidden', 'true');
        rub.textContent = thread.unreadCount > 99 ? '99+' : String(thread.unreadCount);
        btn.appendChild(rub);
      }

      const rsb = document.createElement('span');
      rsb.className = `rail-scope-badge ${scope.cls}${blocked ? ' is-blocked' : ''}`;
      rsb.setAttribute('aria-hidden', 'true');
      rsb.textContent = blocked ? '🚫' : scope.icon;
      rsb.title = blocked ? 'Blocked contact' : scope.title;
      btn.appendChild(rsb);

      const multiCheck = document.createElement('span');
      multiCheck.className = 'thread-multi-check';
      multiCheck.setAttribute('aria-hidden', 'true');
      multiCheck.textContent = '✓';
      btn.appendChild(multiCheck);
      if (multiSelectMode && selectedThreadIds.has(thread.id)) {
        btn.classList.add('is-multi-selected');
      }

      attachContextGesture(btn, (pos) => openThreadItemContextMenu(thread, pos, btn));
      btn.addEventListener('click', (ev) => {
        if (ev.metaKey || ev.ctrlKey) {
          ev.preventDefault();
          if (!multiSelectMode) enterMultiSelect(thread.id);
          else toggleMultiSelectThread(thread.id);
          return;
        }
        if (multiSelectMode) {
          ev.preventDefault();
          toggleMultiSelectThread(thread.id);
          return;
        }
        selectThread(thread.id);
      });
      btn.draggable = true;
      btn.dataset.threadId = thread.id;
      btn.addEventListener('dragstart', (ev) => {
        draggedThreadId = thread.id;
        if (ev.dataTransfer) {
          ev.dataTransfer.effectAllowed = 'move';
          try {
            ev.dataTransfer.setData('application/x-threads-id', thread.id);
            ev.dataTransfer.setData('text/plain', thread.id);
          } catch {
            // ignore restricted dataTransfer
          }
        }
        btn.classList.add('is-dragging');
        el.threadList.classList.add('is-dragging-thread');
      });
      btn.addEventListener('dragend', () => {
        draggedThreadId = null;
        btn.classList.remove('is-dragging');
        el.threadList.classList.remove('is-dragging-thread');
        el.threadList.querySelectorAll('.is-drop-target').forEach((node) => node.classList.remove('is-drop-target'));
      });
      parent.appendChild(btn);
    };

    const isInternalThreadDrag = (ev) => {
      if (draggedThreadId) return true;
      const types = ev && ev.dataTransfer && ev.dataTransfer.types ? Array.from(ev.dataTransfer.types) : [];
      return types.includes('application/x-threads-id');
    };
    const clearThreadDragUi = () => {
      draggedThreadId = null;
      el.threadList.classList.remove('is-dragging-thread');
      el.threadList.querySelectorAll('.is-dragging, .is-drop-target').forEach((node) => {
        node.classList.remove('is-dragging', 'is-drop-target');
      });
    };

    const clusterById = new Map(allClusters.map((c) => [c.id, c]));
    const byCluster = new Map(allClusters.map((c) => [c.id, []]));
    for (const th of threads) {
      const cid = window.ThreadsDomain && window.ThreadsDomain.getThreadWorkspaceId
        ? window.ThreadsDomain.getThreadWorkspaceId(th, allClusters)
        : (th.workspaceId || 'personal');
      const targetKey = cid && clusterById.has(cid) ? cid : 'personal';
      byCluster.get(targetKey).push(th);
    }

    // 1. Render all <details> Clusters (default Personal cluster + custom clusters)
    for (const cluster of allClusters) {
      const list = byCluster.get(cluster.id) || [];
      if (isFiltering && list.length === 0) continue;
      const details = document.createElement('details');
      details.className = 'thread-cluster';
      details.dataset.clusterId = cluster.id;
      details.open = Boolean(searchQuery.trim()) || !cluster.collapsed;

      const summary = document.createElement('summary');
      summary.className = 'thread-cluster-summary';
      summary.title = `${cluster.name} (${list.length} ${list.length === 1 ? 'thread' : 'threads'}) — Right-click to edit`;
      attachContextGesture(summary, () => {
        const dlg = document.getElementById('edit-cluster-dialog');
        if (!dlg || !dlg.open) openEditClusterDialog(cluster.id);
      });

      const chev = document.createElement('span');
      chev.className = 'cluster-chevron';
      chev.setAttribute('aria-hidden', 'true');
      chev.textContent = '▸';

      const icon = document.createElement('span');
      icon.className = 'cluster-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = cluster.icon || '📁';

      const nameEl = document.createElement('span');
      nameEl.className = 'cluster-name';
      nameEl.textContent = cluster.name;

      const countEl = document.createElement('span');
      countEl.className = 'cluster-count';
      countEl.textContent = String(list.length);

      summary.append(chev, icon, nameEl, countEl);

      if (list.some((t) => t && !t.muted && Number(t.unreadCount) > 0)) {
        const dot = document.createElement('span');
        dot.className = 'cluster-unread-dot';
        dot.setAttribute('aria-label', 'Unread messages in cluster');
        summary.appendChild(dot);
      }

      const body = document.createElement('div');
      body.className = 'thread-cluster-body';

      // Single monochrome floating Study Thread per cluster
      const studyGroup = document.createElement('div');
      studyGroup.className = 'cluster-study-group';
      studyGroup.setAttribute('role', 'group');
      studyGroup.setAttribute('aria-label', `Study Thread in ${cluster.name}`);
      const st = getClusterStudyThreads(cluster.id)[0] || { id: '', title: cluster.name || 'Personal', workspaceId: cluster.id };
      const label = cluster.name || (st && st.title) || 'Personal';
      const stBtn = document.createElement('button');
      stBtn.type = 'button';
      stBtn.className = 'cluster-study-item';
      stBtn.dataset.workspaceId = cluster.id;
      if (st && st.id) stBtn.dataset.studyThreadId = st.id;
      stBtn.setAttribute('aria-label', `${label} — Study Thread`);
      stBtn.setAttribute('aria-pressed', 'false');
      stBtn.title = `${cluster.icon || '🏠'} ${label} — Floating Study Thread`;
      const stAvatar = document.createElement('div');
      stAvatar.className = 'avatar cluster-study-avatar';
      applyThreadAvatar(stAvatar, { title: label, scopeColor: '#525a66' });
      const stBody = document.createElement('div');
      stBody.className = 'thread-item-body';
      const stTop = document.createElement('div');
      stTop.className = 'thread-item-top';
      const stTitle = document.createElement('span');
      stTitle.className = 'thread-item-title';
      stTitle.textContent = label;
      const stMsgs = st && Array.isArray(st.messages) ? st.messages : [];
      const lastStudyMsg = stMsgs.length > 0 ? stMsgs[stMsgs.length - 1] : null;
      const stTime = document.createElement('span');
      stTime.className = 'thread-item-time';
      stTime.textContent = st && (lastStudyMsg || st.updatedAt)
        ? formatListTime(lastStudyMsg ? lastStudyMsg.createdAt : st.updatedAt)
        : '';
      stTop.append(stTitle, stTime);
      const stBottom = document.createElement('div');
      stBottom.className = 'thread-item-bottom';
      const stPreview = document.createElement('span');
      stPreview.className = 'thread-item-preview';
      stPreview.textContent = lastStudyMsg
        ? getMessagePreviewText(lastStudyMsg)
        : 'Cheatsheet, Highlights & Notes';
      const stBadges = document.createElement('span');
      stBadges.className = 'thread-item-badges';
      const stPill = document.createElement('span');
      stPill.className = 'scope-badge is-compact scope-study-mono';
      stPill.textContent = 'Study Thread';
      stPill.title = 'Private floating Study Thread';
      stBadges.appendChild(stPill);
      stBottom.append(stPreview, stBadges);
      stBody.append(stTop, stBottom);
      stBtn.append(stAvatar, stBody);
      stBtn.addEventListener('click', () => {
        let targetId = st && st.id ? st.id : '';
        if (!targetId) {
          const ensured = ensureClusterStudyThread(cluster.id, cluster.name);
          targetId = ensured ? ensured.id : '';
        }
        if (window.ThreadsStudyLayer && window.ThreadsStudyLayer.toggleNotebook) {
          window.ThreadsStudyLayer.toggleNotebook(
            getActiveThread(),
            targetId ? { studyThreadId: targetId } : {}
          );
        }
      });
      studyGroup.appendChild(stBtn);
      body.appendChild(studyGroup);

      if (list.length === 0) {
        const hint = document.createElement('div');
        hint.className = 'thread-cluster-empty';
        hint.textContent = 'Drag a thread here or use ⋮ → Add to Cluster';
        body.appendChild(hint);
      } else {
        for (const th of list) appendThreadItem(th, body);
      }

      details.append(summary, body);
      details.addEventListener('toggle', () => {
        if (!searchQuery.trim() && window.ThreadsWorkspaceController && window.ThreadsWorkspaceController.toggleClusterCollapsed) {
          window.ThreadsWorkspaceController.toggleClusterCollapsed(cluster.id, !details.open);
        }
      });
      details.addEventListener('dragover', (ev) => {
        if (!isInternalThreadDrag(ev)) return;
        ev.preventDefault();
        ev.stopPropagation();
        if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move';
        details.classList.add('is-drop-target');
      });
      details.addEventListener('dragleave', (ev) => {
        if (!details.contains(ev.relatedTarget)) details.classList.remove('is-drop-target');
      });
      details.addEventListener('drop', (ev) => {
        if (!isInternalThreadDrag(ev)) return;
        ev.preventDefault();
        ev.stopPropagation();
        const tid = (ev.dataTransfer && ev.dataTransfer.getData('application/x-threads-id')) || draggedThreadId;
        clearThreadDragUi();
        if (tid) moveThreadToWorkspace(tid, cluster.id);
      });
      fragment.appendChild(details);
    }

    // 2. Drop zone to drag a thread out into a brand-new cluster
    const newClusterZone = document.createElement('div');
    newClusterZone.id = 'thread-new-cluster-dropzone';
    newClusterZone.className = 'thread-new-cluster-dropzone';
    newClusterZone.textContent = '+ Drop here for new cluster';
    newClusterZone.addEventListener('dragover', (ev) => {
      if (!isInternalThreadDrag(ev)) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move';
      newClusterZone.classList.add('is-drop-target');
    });
    newClusterZone.addEventListener('dragleave', () => {
      newClusterZone.classList.remove('is-drop-target');
    });
    newClusterZone.addEventListener('drop', (ev) => {
      if (!isInternalThreadDrag(ev)) return;
      ev.preventDefault();
      ev.stopPropagation();
      const tid = (ev.dataTransfer && ev.dataTransfer.getData('application/x-threads-id')) || draggedThreadId;
      clearThreadDragUi();
      if (tid) createClusterFromThread(tid);
    });
    fragment.appendChild(newClusterZone);

    el.threadList.appendChild(fragment);
    syncClusterStudyActiveState(getActiveThread());
    updateBulkThreadBar();

    if (!el.threadList.dataset.dragBound) {
      el.threadList.dataset.dragBound = '1';
      el.threadList.addEventListener('dragover', (ev) => {
        if (!isInternalThreadDrag(ev)) return;
        if (ev.target && ev.target.closest && ev.target.closest('details.thread-cluster')) return;
        ev.preventDefault();
        if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'move';
      });
      el.threadList.addEventListener('drop', (ev) => {
        if (!isInternalThreadDrag(ev)) return;
        if (ev.target && ev.target.closest && ev.target.closest('details.thread-cluster')) return;
        ev.preventDefault();
        const tid = (ev.dataTransfer && ev.dataTransfer.getData('application/x-threads-id')) || draggedThreadId;
        clearThreadDragUi();
        if (tid) createClusterFromThread(tid);
      });
    }
  }

  function startInlineThreadRename() {
    const thread = getActiveThread();
    if (!thread || (thread.verifiable && !thread.isContact) || !el.chatTitle) return;
    if (document.getElementById('chat-title-inline-input')) return;
    const currentTitle = getThreadDisplayTitle(thread) || '';
    const input = document.createElement('input');
    input.id = 'chat-title-inline-input';
    input.className = 'chat-title-input';
    input.type = 'text';
    input.maxLength = 60;
    input.autocomplete = 'off';
    input.value = currentTitle;
    input.setAttribute('aria-label', 'Rename thread');
    el.chatTitle.hidden = true;
    el.chatTitle.parentNode.insertBefore(input, el.chatTitle);
    input.focus();
    input.select();

    let done = false;
    const finish = async (commit) => {
      if (done) return;
      done = true;
      const next = input.value.trim().slice(0, 60);
      input.remove();
      el.chatTitle.hidden = false;
      if (commit && next && next !== currentTitle) {
        await engine.renameThread(thread.id, { title: next });
        renderThreadList();
        renderActiveThread({ scrollToBottom: false });
        showToast('✓ Thread renamed');
      }
    };

    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        ev.stopPropagation();
        finish(true);
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        finish(false);
      }
    });
    input.addEventListener('blur', () => finish(true));
  }

  function getClusterStudyThreads(wsId = null) {
    const all = (state.threads || []).filter((t) => t && t.isStudyThread);
    if (!wsId) return all;
    const list = getWorkspaces();
    const target = list.some((w) => w && w.id === wsId) ? wsId : 'personal';
    return all.filter((t) => {
      const tid = window.ThreadsDomain && window.ThreadsDomain.getThreadWorkspaceId
        ? window.ThreadsDomain.getThreadWorkspaceId(t, list)
        : (t.workspaceId || 'personal');
      return tid === target;
    });
  }

  function ensureClusterStudyThread(wsId, wsName) {
    const cleanWs = wsId && wsId !== 'personal' ? wsId : '';
    const wsObj = getWorkspaces().find((w) => w && w.id === (cleanWs || 'personal')) || null;
    const resolvedTitle = String(wsName || (wsObj && wsObj.name) || 'Personal').trim() || 'Personal';
    let found = cleanWs
      ? (state.threads || []).find((t) => t && t.isStudyThread && t.workspaceId === cleanWs)
      : ((state.threads || []).find((t) => t && t.isStudyThread && (!t.workspaceId || t.workspaceId === 'personal') && t.isDefaultStudyThread)
        || (state.threads || []).find((t) => t && t.isStudyThread && (!t.workspaceId || t.workspaceId === 'personal')));
    if (!found) {
      found = createStudyThreadRecord({
        title: resolvedTitle,
        workspaceId: cleanWs || 'personal',
        isDefault: !cleanWs,
      });
      state.threads.push(found);
      persistState();
      renderThreadList();
    } else if (found.title !== resolvedTitle) {
      found.title = resolvedTitle;
      persistState();
    }
    return found;
  }

  function syncClusterStudyActiveState(thread = getActiveThread()) {
    if (!el.threadList) return;
    const listWorkspaces = getWorkspaces();
    const activeWsId = thread
      ? (window.ThreadsDomain && window.ThreadsDomain.getThreadWorkspaceId
        ? window.ThreadsDomain.getThreadWorkspaceId(thread, listWorkspaces)
        : (thread.workspaceId || 'personal'))
      : 'personal';
    const openId = window.ThreadsStudyLayer && window.ThreadsStudyLayer.getOpenStudyThreadId
      ? window.ThreadsStudyLayer.getOpenStudyThreadId()
      : null;
    const buttons = el.threadList.querySelectorAll('.cluster-study-item');
    buttons.forEach((btn) => {
      if (btn.id === 'study-notebook-btn') btn.removeAttribute('id');
      const isActive = Boolean(openId && btn.dataset.studyThreadId && btn.dataset.studyThreadId === openId);
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    });
    const activeClusterFirst = el.threadList.querySelector(
      `.thread-cluster[data-cluster-id="${activeWsId}"] .cluster-study-item`
    );
    const primaryBtn = activeClusterFirst || buttons[0] || null;
    if (primaryBtn) primaryBtn.id = 'study-notebook-btn';
    if (el.threadFindBtn) {
      el.threadFindBtn.addEventListener('click', () => {
        toggleThreadFind({ defaultScope: isSplitPaneVisible() ? 'chapter' : 'all' });
      });
    }
    if (el.threadFindInput) {
      el.threadFindInput.addEventListener('input', () => {
        threadFindQuery = el.threadFindInput.value || '';
        if (threadFindInputTimer) clearTimeout(threadFindInputTimer);
        threadFindInputTimer = setTimeout(() => {
          threadFindInputTimer = null;
          applyThreadFind({ jumpTo: 'auto' });
        }, 60);
      });
      el.threadFindInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          threadFindQuery = el.threadFindInput.value || '';
          if (threadFindInputTimer) {
            clearTimeout(threadFindInputTimer);
            threadFindInputTimer = null;
            applyThreadFind({ jumpTo: 'auto' });
          } else {
            stepThreadFind(e.shiftKey ? -1 : 1);
          }
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeThreadFind();
        }
      });
    }
    if (el.threadFindScopeChapter) {
      el.threadFindScopeChapter.addEventListener('click', () => {
        threadFindScope = 'chapter';
        applyThreadFind({ jumpTo: 'auto' });
      });
    }
    if (el.threadFindScopeAll) {
      el.threadFindScopeAll.addEventListener('click', () => {
        threadFindScope = 'all';
        applyThreadFind({ jumpTo: 'auto' });
      });
    }
    if (el.threadFindPrev) {
      el.threadFindPrev.addEventListener('click', () => stepThreadFind(-1));
    }
    if (el.threadFindNext) {
      el.threadFindNext.addEventListener('click', () => stepThreadFind(1));
    }
    if (el.threadFindClose) {
      el.threadFindClose.addEventListener('click', closeThreadFind);
    }
    if (el.mobileStudyBtn) {
      const isOpen = Boolean(openId);
      const activeWs = listWorkspaces.find((w) => w && w.id === activeWsId);
      const wsName = (activeWs && activeWs.name) || 'Personal';
      el.mobileStudyBtn.classList.toggle('is-active', isOpen);
      el.mobileStudyBtn.setAttribute('aria-pressed', String(isOpen));
      el.mobileStudyBtn.title = `Study Thread — ${wsName} (Split Notes & Highlights)`;
      el.mobileStudyBtn.setAttribute('aria-label', `Study Thread — ${wsName}`);
    }
    const focusStudyBtn = document.getElementById('chapter-focus-study-btn');
    if (focusStudyBtn) {
      const isOpen = Boolean(openId);
      const activeWs = listWorkspaces.find((w) => w && w.id === activeWsId);
      const wsName = (activeWs && activeWs.name) || 'Personal';
      focusStudyBtn.classList.toggle('is-active', isOpen);
      focusStudyBtn.setAttribute('aria-pressed', String(isOpen));
      focusStudyBtn.title = `Study Thread — ${wsName} (Split Notes & Highlights)`;
      focusStudyBtn.setAttribute('aria-label', `Study Thread — ${wsName}`);
    }
  }

  function renderActiveThread({ scrollToBottom = false } = {}) {
    const thread = getActiveThread();
    syncComposerDraft();

    if (!thread) {
      revokeRenderedUrls();
      if (window.ThreadsStudyLayer && window.ThreadsStudyLayer.closeModals) {
        window.ThreadsStudyLayer.closeModals();
      }
      renderThreadList();
      syncClusterStudyActiveState(null);
      el.emptyState.hidden = false;
      el.threadView.hidden = true;
      el.app.setAttribute('data-view', 'list');
      return;
    }

    el.emptyState.hidden = true;
    el.threadView.hidden = false;
    syncClusterStudyActiveState(thread);

    const scope = getThreadScopeInfo(thread);
    const displayTitle = getThreadDisplayTitle(thread);
    const contactFp = getThreadContactFp(thread);
    const blocked = Boolean(contactFp && isContactBlocked(contactFp));
    applyThreadAvatar(el.chatAvatar, {
      avatar: thread.avatar,
      avatarColor: thread.avatarColor,
      scopeColor: scope.color,
      title: displayTitle,
    });
    const prevInlineRename = document.getElementById('chat-title-inline-input');
    if (prevInlineRename) prevInlineRename.remove();
    el.chatTitle.hidden = false;
    el.chatTitle.textContent = displayTitle;
    const canRenameHeader = !Boolean(thread.verifiable && !thread.isContact);
    el.chatTitle.classList.toggle('is-renamable', canRenameHeader);
    if (canRenameHeader) {
      el.chatTitle.title = 'Click to rename thread';
      el.chatTitle.tabIndex = 0;
      el.chatTitle.setAttribute('role', 'button');
      el.chatTitle.setAttribute('aria-label', `${displayTitle} — click to rename`);
    } else {
      el.chatTitle.title = 'Title is cryptographically locked in the verifiable genesis hash';
      el.chatTitle.removeAttribute('tabindex');
      el.chatTitle.removeAttribute('role');
      el.chatTitle.removeAttribute('aria-label');
    }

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
      el.audioCallBtn.hidden = !isFeature('calls') || !(thread && thread.isContact && !thread.isGroup) || blocked;
    }
    if (el.chatColBar) {
      el.chatColBar.hidden = activeThreadTab !== 'messages' || (thread.messages || []).length === 0;
    }
    if (el.activeTagFilterBtn) {
      el.activeTagFilterBtn.hidden = !activeTagFilter;
      el.activeTagFilterBtn.textContent = activeTagFilter ? `${activeTagFilter} ✕` : '';
    }
    updateStudyFilterBar(thread);
    if (el.filterStarredBtn) {
      const starCount = Array.isArray(thread.starredIds) ? thread.starredIds.length : 0;
      el.filterStarredBtn.hidden = starCount === 0;
      el.filterStarredBtn.setAttribute('aria-pressed', filterStarredOnly ? 'true' : 'false');
    }
    const myFpRole = normalizeFp(signingIdentity && signingIdentity.fingerprint);
    const isViewerLocked = Boolean(
      thread.verifiable &&
      !thread.isContact &&
      !thread.isBroadcast &&
      window.ThreadsDomain &&
      window.ThreadsDomain.getMemberRole &&
      window.ThreadsDomain.getMemberRole(thread, myFpRole) === 'viewer'
    );
    if (el.newNodeBtn) {
      el.newNodeBtn.hidden = Boolean(
        blocked || isViewerLocked || (thread.sync && thread.sync.readOnly) || (thread.verifiable && thread.sealed)
      );
    }
    if (el.blockContactBtn) {
      el.blockContactBtn.hidden = !contactFp;
      el.blockContactBtn.classList.toggle('danger', !blocked);
      if (el.blockContactLabel) el.blockContactLabel.textContent = blocked ? 'Unblock' : 'Block';
    }
    if (el.leaveThreadBtn) {
      const myFpNow = normalizeFp(signingIdentity && signingIdentity.fingerprint);
      const ownerFpNow = getThreadOwnerFp(thread);
      el.leaveThreadBtn.hidden = !Boolean(
        thread.isGroup && !thread.isContact && myFpNow && ownerFpNow && myFpNow !== ownerFpNow
      );
    }
    if (el.threadView) {
      el.threadView.classList.remove('docs-mode', 'docs-inline-active');
    }
    const renameMenuItem = el.threadMenu.querySelector('[data-action="rename-thread"]');
    if (renameMenuItem) renameMenuItem.hidden = Boolean(thread.verifiable && !thread.isContact);
    if (el.menuAddCollabBtn) {
      el.menuAddCollabBtn.hidden = Boolean(thread.isContact || thread.isBroadcast || (thread.sync && thread.sync.readOnly));
      if (el.menuAddCollabLabel) {
        el.menuAddCollabLabel.textContent = thread.isGroup ? 'People & Access' : 'Add People';
      }
    }
    if (el.shareChannelBtn) {
      el.shareChannelBtn.hidden = !isFeature('broadcast') || !Boolean(thread.isBroadcast && !(thread.sync && thread.sync.readOnly));
    }
    if (el.channelQrBtn) {
      el.channelQrBtn.hidden = !isFeature('broadcast') || !isFeature('qrCards') || !Boolean(thread.isBroadcast && !(thread.sync && thread.sync.readOnly));
    }
    if (el.channelDiscoverBtn) {
      el.channelDiscoverBtn.hidden = !isFeature('discover') || !isFeature('broadcast') || !Boolean(thread.isBroadcast && !(thread.sync && thread.sync.readOnly));
      if (el.channelDiscoverLabel) {
        el.channelDiscoverLabel.textContent = thread.listedInDiscover ? 'Unlist from Browse' : 'Publish to Browse';
      }
    }
    if (el.moveThreadWsBtn) {
      el.moveThreadWsBtn.hidden = false;
    }
    if (el.disappearTimerLabel && window.ThreadsDomain && window.ThreadsDomain.formatDisappearLabel) {
      el.disappearTimerLabel.textContent = `Disappearing: ${window.ThreadsDomain.formatDisappearLabel(thread.disappearAfterMs)}`;
    }
    if (el.muteThreadLabel) {
      el.muteThreadLabel.textContent = thread.muted ? 'Unmute notifications' : 'Mute notifications';
    }
    const passMenuItem = el.threadMenu.querySelector('[data-action="pass-thread"]');
    if (passMenuItem) passMenuItem.hidden = !thread.verifiable;
    const pdfMenuItem = el.threadMenu.querySelector('[data-action="pdf-report"]');
    if (pdfMenuItem) pdfMenuItem.hidden = !thread.verifiable;

    if (el.threadMembersBtn && el.threadMembersCount) {
      const myFp = normalizeFp(signingIdentity && signingIdentity.fingerprint);
      const members = collectThreadMembers(thread, myFp);
      const showMembers = !thread.isBroadcast && (members.length > 1 || (thread.isGroup && members.length > 0));
      el.threadMembersBtn.hidden = !showMembers;
      if (showMembers) {
        el.threadMembersCount.textContent = String(members.length);
        const names = members.slice(0, 5).map((m) => (m.isMe ? 'You' : m.name)).join(', ');
        const extra = members.length > 5 ? ` +${members.length - 5}` : '';
        el.threadMembersBtn.title = `People & Access: ${names}${extra}`;
        el.threadMembersBtn.setAttribute('aria-label', `${members.length} people in this thread`);
      }
    }

    updatePutOnChainButton(thread);
    updatePublishButton(thread);
    updateThreadTabUI(thread);
    updateChainBar(thread);
    if (window.ThreadsScheduleController && window.ThreadsScheduleController.renderBanner) {
      window.ThreadsScheduleController.renderBanner();
    }
    restartSyncPolling();
    el.entryTypeBar.hidden = !thread.verifiable;
    if (!thread.verifiable) setComposerKind('message');

    const ledgerCount = thread.verifiable
      ? (thread.messages || []).filter((m) => m && m.kind === 'ledger' && m.ledger).length
      : 0;
    if (activeThreadTab === 'ledger' && !shouldShowFundTab(thread, ledgerCount)) {
      activeThreadTab = 'messages';
    }
    const viewerBanner = document.getElementById('viewer-readonly-banner');
    if (activeThreadTab === 'messages') {
      const isBroadcastSub = Boolean(thread.isBroadcast && thread.sync && thread.sync.readOnly);
      el.messagesContainer.hidden = false;
      el.composerWrap.hidden = blocked || isBroadcastSub || isViewerLocked;
      if (viewerBanner) viewerBanner.hidden = !isViewerLocked || isBroadcastSub || blocked;
      el.mediaTabPanel.hidden = true;
      updateChapterFocusTip(thread);
      renderMessages(thread, { scrollToBottom });
    } else {
      el.messagesContainer.hidden = true;
      el.composerWrap.hidden = true;
      if (viewerBanner) viewerBanner.hidden = true;
      el.mediaTabPanel.hidden = false;
      updateChapterFocusTip(thread);
      renderMediaTab(thread, activeThreadTab);
    }
  }

  function shouldShowFundTab(thread, ledgerCount) {
    if (!thread || !thread.verifiable) return false;
    if (ledgerCount > 0) return true;
    return thread.listingCategory === 'funds';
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
      el.tabLedger.hidden = !shouldShowFundTab(thread, ledgerCount);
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
    return window.ThreadsFund ? window.ThreadsFund.formatNum(num) : (Number(num) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
  }

  async function deleteGalleryAttachment(thread, item) {
    if (!window.confirm('Delete this photo from the gallery?')) return;
    window.ThreadsDomain.removeAttachmentFromMessage(thread, item.messageId, item.att.id);
    await window.ThreadsStorage.deleteMediaBatch([item.att.id]);
    await persistState();
    updateThreadTabUI(thread);
    renderThreadList();
    renderMediaTab(thread, 'gallery');
    showToast('Photo deleted');
  }

  function renderMediaTab(thread, tab) {
    revokeRenderedUrls();
    window.ThreadsMessageView.renderMediaTab({
      container: el.mediaTabContent,
      thread,
      tab,
      renderedObjectUrls,
      actions: {
        onJumpToMessage: jumpToMessage,
        onOpenLightbox: openLightbox,
        onDeleteGalleryAttachment: deleteGalleryAttachment,
      },
    });
  }

  function updateStudyFilterBar(thread) {
    if (!el.studyFilterWrap || !el.studyFilterSelect) return;
    if (!thread || !isFeature('studyLayer') || !window.ThreadsStudyLayer) {
      el.studyFilterWrap.hidden = true;
      return;
    }
    const stats = window.ThreadsStudyLayer.getThreadStudyStats(thread.id);
    if (stats.annotated === 0 && studyFilter === 'all') {
      el.studyFilterWrap.hidden = true;
      return;
    }
    el.studyFilterWrap.hidden = false;
    el.studyFilterWrap.classList.toggle('is-active', studyFilter !== 'all');
    if (el.studyFilterClear) el.studyFilterClear.hidden = studyFilter === 'all';
    const labels = {
      all: 'Filter: All',
      review: `Needs Review (${stats.review})`,
      annotated: `Highlights & Notes (${stats.annotated})`,
      mastered: `Understood (${stats.mastered})`,
    };
    for (const opt of el.studyFilterSelect.options) {
      if (labels[opt.value]) opt.textContent = labels[opt.value];
    }
    el.studyFilterSelect.value = studyFilter;
  }

  function renderMessages(thread, { scrollToBottom = false } = {}) {
    updateChapterFocusTip(thread);
    revokeRenderedUrls();
    const threadStudyMap =
      state.studyAnnotations && thread && state.studyAnnotations[thread.id]
        ? state.studyAnnotations[thread.id]
        : null;
    window.ThreadsMessageView.renderMessages({
      container: el.messagesList,
      thread,
      threads: state.threads,
      signingIdentity,
      activeTagFilter,
      filterStarredOnly,
      studyAnnotations: threadStudyMap,
      studyFilter,
      splitNodeId: window.ThreadsSplitEditor.getSplitNodeId(),
      renderedObjectUrls,
      actions: {
        onToggleStar: toggleStarMessage,
        onFocusChapter: (th, m) => {
          if (m && m.id && window.ThreadsSplitEditor && window.ThreadsSplitEditor.openMobileChapter) {
            window.ThreadsSplitEditor.openMobileChapter(m.id, th);
          }
        },
        onCopy: copyMessage,
        onCopyForAi: copyNodeContextForAi,
        onReplyTo: (_, m) => setReplyTo(m),
        onQuickReply: async (th, m, optionText) => {
          if (!th || !optionText) return;
          const replyText = window.ThreadsDomain.formatReplyDirective
            ? window.ThreadsDomain.formatReplyDirective(m && m.id, optionText)
            : optionText;
          await sendMessageWithAttachments(replyText, []);
        },
        onShareNode: shareSingleNode,
        onExportMarkdown: exportSingleNodeMarkdown,
        onExportPdf: (th, m) => exportMarkdownAsPdf({
          title: getThreadDisplayTitle(th),
          subtitle: m && m.createdAt ? new Date(m.createdAt).toLocaleString() : '',
          markdown: (m && m.text) || '',
          attachments: (m && Array.isArray(m.attachments)) ? m.attachments : [],
        }),
        onEdit: startEditMessage,
        onDelete: deleteMessage,
        onCastVote: castSignedVote,
        onSetQuorum: promptSetQuorum,
        onProjectPoll: (th, m) => window.ThreadsClassroom && window.ThreadsClassroom.openPollProjector(th, m),
        onExportPollCsv: (th, m) => window.ThreadsClassroom && window.ThreadsClassroom.exportPollCsv(th, m),
        onSelectThread: selectThread,
        onOpenLightbox: openLightbox,
        onEditDrawing: handleEditDrawingAttachment,
        onOpenViewOnce: handleOpenViewOnce,
        onReactMessage: handleReactMessage,
        onShareBroadcastPost: handleShareBroadcastPost,
        getStudyEntry: (tid, mid) =>
          (state.studyAnnotations && state.studyAnnotations[tid] && state.studyAnnotations[tid][mid]) || null,
        onOpenStudyNote:
          isFeature('studyLayer') && window.ThreadsStudyLayer
            ? (th, mid) => window.ThreadsStudyLayer.openNoteForMessage(th.id, mid)
            : null,
        onToggleStudyStatus:
          isFeature('studyLayer') && window.ThreadsStudyLayer
            ? (th, mid, status) => window.ThreadsStudyLayer.toggleStatus(th.id, mid, status)
            : null,
        onClearStudyFilter: () => {
          studyFilter = 'all';
          updateStudyFilterBar(thread);
          renderMessages(thread, { scrollToBottom: false });
        },
      },
    });
    if (isFeature('studyLayer') && window.ThreadsStudyLayer) {
      window.ThreadsStudyLayer.decorateThreadMessages(el.messagesList, thread);
    }
    updateStudyFilterBar(thread);
    if (window.ThreadsClassroom && window.ThreadsClassroom.refreshProjectorIfOpen) {
      window.ThreadsClassroom.refreshProjectorIfOpen(thread);
    }
    renderSplitEditorPane(thread);
    if (scrollToBottom) {
      requestAnimationFrame(() => {
        el.messagesContainer.scrollTop = el.messagesContainer.scrollHeight;
      });
    }
  }

  function createAttachmentElement(att) {
    return window.ThreadsMessageView.createAttachmentElement(att, {
      renderedObjectUrls,
      onOpenLightbox: openLightbox,
    });
  }

  // ---------- Pending Attachments & Recorders (extracted to web/media-controller.js) ----------
  function addPendingFiles(fileList) { return window.ThreadsMediaController.addPendingFiles(fileList); }
  function renderPendingAttachments() { return window.ThreadsMediaController.renderPendingAttachments(); }
  function startRecording() { return window.ThreadsMediaController.startRecording(); }
  function stopRecording(shouldSend) { return window.ThreadsMediaController.stopRecording(shouldSend); }
  function cleanupRecorderUI() { return window.ThreadsMediaController.cleanupRecorderUI(); }
  function startVideoRecording() { return window.ThreadsMediaController.startVideoRecording(); }
  function stopVideoRecording(shouldSend) { return window.ThreadsMediaController.stopVideoRecording(shouldSend); }
  function cleanupVideoRecorderUI() { return window.ThreadsMediaController.cleanupVideoRecorderUI(); }

  // ---------- Thread Actions ----------
  function pruneEmptyDraftThreads(keepThreadId = null) {
    const before = state.threads.length;
    state.threads = state.threads.filter((t) => {
      if (!t || t.id === keepThreadId || t.isContact || t.isGroup || t.isStudyThread) return true;
      if (state.drafts && state.drafts[t.id]) return true;
      const isEmpty = !Array.isArray(t.messages) || t.messages.length === 0;
      const isDraft = !t.listedOnBoard && !t.published && !t.sync && !t.joinedAsViewer;
      return !(isEmpty && isDraft);
    });
    return state.threads.length !== before;
  }

  function isComposerExpanded() {
    return Boolean(el.threadView && el.threadView.classList.contains('composer-expanded'));
  }

  async function persistDraftInlineItem(threadId, item) {
    if (!threadId || !item || !item.id || !item.file || !window.ThreadsStorage) return;
    const meta = {
      id: item.id,
      name: item.name || 'image.png',
      mime: item.mime || 'image/png',
      size: item.size || item.file.size || 0,
      kind: item.kind || 'image',
      inline: true,
      ...(item.drawingData ? { drawingData: item.drawingData } : {}),
    };
    await window.ThreadsStorage.saveMedia(meta, item.file);
    if (!state.draftMedia || typeof state.draftMedia !== 'object') state.draftMedia = {};
    const list = Array.isArray(state.draftMedia[threadId]) ? [...state.draftMedia[threadId]] : [];
    const idx = list.findIndex((m) => m && m.id === meta.id);
    if (idx >= 0) list[idx] = meta;
    else list.push(meta);
    state.draftMedia[threadId] = list;
    await persistState();
  }

  async function hydrateDraftMedia(threadId) {
    if (!threadId || !state.draftMedia || !Array.isArray(state.draftMedia[threadId])) return;
    const list = state.draftMedia[threadId];
    if (list.length === 0 || !window.ThreadsStorage || !window.ThreadsMediaController) return;
    let restoredAny = false;
    for (const meta of list) {
      if (!meta || !meta.id) continue;
      const blob = await window.ThreadsStorage.getMediaBlob(meta.id);
      if (blob) {
        window.ThreadsMediaController.restorePendingInlineItem(meta, blob);
        restoredAny = true;
      }
    }
    if (restoredAny && state.activeThreadId === threadId) {
      renderComposerPreview();
      updateComposerInlineMediaBar();
    }
  }

  function updateComposerInlineMediaBar() {
    if (!el.composerInlineMediaBar) return;
    if (!isComposerExpanded() || !el.messageInput || !window.ThreadsDomain.extractMediaIdAtCursor) {
      el.composerInlineMediaBar.hidden = true;
      el.composerInlineMediaBar.replaceChildren();
      return;
    }
    const mediaId = window.ThreadsDomain.extractMediaIdAtCursor(el.messageInput.value, el.messageInput.selectionStart);
    if (!mediaId) {
      el.composerInlineMediaBar.hidden = true;
      el.composerInlineMediaBar.replaceChildren();
      return;
    }
    const thread = getActiveThread();
    const pendingList = window.ThreadsMediaController ? window.ThreadsMediaController.getPendingAttachments() : [];
    const pendingItem = pendingList.find((p) => p && p.id === mediaId && p.kind === 'image') || null;
    let editMsg = null;
    let editAtt = null;
    let draftMeta = null;
    if (!pendingItem && editingMessageId) {
      editMsg = thread && thread.messages ? thread.messages.find((m) => m.id === editingMessageId) : null;
      editAtt = editMsg && Array.isArray(editMsg.attachments)
        ? editMsg.attachments.find((a) => a && a.id === mediaId && a.kind === 'image')
        : null;
    } else if (!pendingItem && thread && state.draftMedia && Array.isArray(state.draftMedia[thread.id])) {
      draftMeta = state.draftMedia[thread.id].find((m) => m && m.id === mediaId && (m.kind || 'image') === 'image') || null;
      if (draftMeta) hydrateDraftMedia(thread.id);
    }
    const target = pendingItem || editAtt || draftMeta;
    if (!target) {
      el.composerInlineMediaBar.hidden = true;
      el.composerInlineMediaBar.replaceChildren();
      return;
    }

    el.composerInlineMediaBar.replaceChildren();
    const reqId = `${Date.now()}-${Math.random()}`;
    el.composerInlineMediaBar.dataset.reqId = reqId;
    const info = document.createElement('div');
    info.className = 'inline-media-bar-info';
    const thumb = document.createElement('img');
    thumb.className = 'inline-media-bar-thumb';
    thumb.alt = target.name || 'Image';
    if (pendingItem && pendingItem.previewUrl) {
      thumb.src = pendingItem.previewUrl;
    } else {
      thumb.hidden = true;
      if (typeof window.__threadsResolveMedia === 'function') {
        Promise.resolve(window.__threadsResolveMedia(target.id))
          .then((resolved) => {
            if (!resolved || el.composerInlineMediaBar.dataset.reqId !== reqId) return;
            thumb.src = resolved;
            thumb.hidden = false;
          })
          .catch(() => {});
      }
    }
    info.appendChild(thumb);
    const label = document.createElement('span');
    label.className = 'inline-media-bar-label';
    label.textContent = target.name || 'Image';
    info.appendChild(label);

    const actions = document.createElement('div');
    actions.className = 'inline-media-bar-actions';

    if (window.ThreadsDrawing) {
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-primary small-btn inline-media-edit-btn';
      editBtn.textContent = target.drawingData ? '✎ Edit' : '✎ Edit / Blur';
      editBtn.addEventListener('click', async () => {
        if (pendingItem) {
          window.ThreadsMediaController.openPendingImageEditor(pendingItem);
        } else if (editMsg && editAtt) {
          if (editAtt.drawingData) {
            handleEditDrawingAttachment(editMsg, editAtt);
          } else {
            await window.ThreadsMdEditor.openPhotoMarkup(editAtt, {
              showToast,
              onSaved: async (nextFile) => {
                editAtt.drawingData = null;
                editAtt.size = nextFile.size;
                editAtt.mime = nextFile.type || 'image/png';
                editMsg.editedAt = Date.now();
                await persistState();
                renderComposerPreview();
                updateComposerInlineMediaBar();
              },
            });
          }
        }
      });
      actions.appendChild(editBtn);
    }

    el.composerInlineMediaBar.append(info, actions);
    el.composerInlineMediaBar.hidden = false;
  }

  async function insertInlineFilesIntoComposer(fileList, { toastText } = {}) {
    const thread = getActiveThread();
    if (!thread) {
      showToast('Select or create a thread first');
      return;
    }
    if (!el.messageInput || !window.ThreadsMediaController) return;
    const { classifyMediaByNameOrMime, formatInlineMediaMarkdown } = window.ThreadsDomain;
    const files = Array.from(fileList || []).filter(Boolean);
    if (files.length === 0) return;
    const mdTags = [];
    for (const file of files) {
      if (file.size > MAX_FILE_SIZE_BYTES) {
        showToast(`"${file.name}" exceeds 50 MB limit`);
        continue;
      }
      const item = window.ThreadsMediaController.addPendingInlineFile(file);
      if (!item) continue;
      if (!editingMessageId) await persistDraftInlineItem(thread.id, item);
      const mediaType = classifyMediaByNameOrMime(item.name, item.mime);
      const dimTag = mediaType === 'image' ? await window.ThreadsMdEditor.readImageDimTag(file) : '';
      mdTags.push(formatInlineMediaMarkdown(item.name, item.id, { mediaType, dimTag }));
    }
    if (mdTags.length === 0) return;
    window.ThreadsMdEditor.insertAtCursor(el.messageInput, mdTags.join('\n'));
    resizeComposer();
    updateSendButton();
    saveComposerDraft();
    renderComposerPreview();
    updateComposerInlineMediaBar();
    showToast(toastText || '✓ Inserted inline as Markdown');
    requestAnimationFrame(() => el.messageInput.focus());
  }

  async function handleComposerFiles(fileList, { toastText } = {}) {
    const files = Array.from(fileList || []).filter(Boolean);
    if (files.length === 0) return;
    if (!isComposerExpanded()) {
      addPendingFiles(files);
      return;
    }
    await insertInlineFilesIntoComposer(files, { toastText });
  }

  function openComposerDrawing() {
    if (!window.ThreadsDrawing) return;
    if (!isComposerExpanded() || !el.messageInput) {
      window.ThreadsDrawing.open();
      return;
    }
    window.ThreadsDrawing.open({
      onSave: async (file, drawingData) => {
        const item = window.ThreadsMediaController.addPendingInlineFile(file, drawingData);
        if (!item) return;
        const thread = getActiveThread();
        if (thread && !editingMessageId) await persistDraftInlineItem(thread.id, item);
        const mdTag = `![${item.name.replace(/[\[\]]/g, '')}](media:${item.id})`;
        window.ThreadsMdEditor.insertAtCursor(el.messageInput, mdTag);
        resizeComposer();
        updateSendButton();
        saveComposerDraft();
        renderComposerPreview();
        updateComposerInlineMediaBar();
        showToast('✓ Drawing inserted');
        requestAnimationFrame(() => el.messageInput.focus());
      },
    });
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
    updateComposerInlineMediaBar();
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
    if (window.ThreadsMessageView && window.ThreadsMessageView.enhanceInlineDrawings) {
      const pendingItems = window.ThreadsMediaController ? window.ThreadsMediaController.getPendingAttachments() : [];
      const thread = getActiveThread();
      const editMsg = editingMessageId && thread ? thread.messages.find((m) => m.id === editingMessageId) : null;
      const allAtts = editMsg && Array.isArray(editMsg.attachments) ? [...pendingItems, ...editMsg.attachments] : pendingItems;
      window.ThreadsMessageView.enhanceInlineDrawings(el.composerPreview, {
        attachments: allAtts,
        readOnly: false,
        onOpenLightbox: openLightbox,
        onEditDrawing: (att) => {
          const pend = pendingItems.find((p) => p.id === att.id);
          if (pend) window.ThreadsMediaController.openPendingImageEditor(pend);
          else if (editMsg) handleEditDrawingAttachment(editMsg, att);
        },
      });
    }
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
    if (id) hydrateDraftMedia(id);
  }

  function saveComposerDraft() {
    if (editingMessageId || !draftThreadId || draftThreadId !== state.activeThreadId) return;
    const val = el.messageInput.value || '';
    if (!state.drafts) state.drafts = {};
    const prev = state.drafts[draftThreadId] || '';
    let changed = false;
    if (val.trim()) {
      if (prev !== val) {
        state.drafts[draftThreadId] = val;
        changed = true;
      }
      if (state.draftMedia && Array.isArray(state.draftMedia[draftThreadId])) {
        const filtered = state.draftMedia[draftThreadId].filter((m) => m && val.includes(`(media:${m.id})`));
        if (filtered.length !== state.draftMedia[draftThreadId].length) {
          if (filtered.length > 0) state.draftMedia[draftThreadId] = filtered;
          else delete state.draftMedia[draftThreadId];
          changed = true;
        }
      }
    } else {
      if (prev) {
        delete state.drafts[draftThreadId];
        changed = true;
      }
      if (state.draftMedia && state.draftMedia[draftThreadId]) {
        delete state.draftMedia[draftThreadId];
        changed = true;
      }
    }
    if (!changed) return;
    clearTimeout(draftSaveTimer);
    draftSaveTimer = setTimeout(() => persistState(), 700);
  }

  function closeSplitEditorPane() { return window.ThreadsSplitEditor.closeSplitEditorPane(); }
  function handleSplitPaneImagePaste(ev, thread, targetMsg, taEl) { return window.ThreadsSplitEditor.handleSplitPaneImagePaste(ev, thread, targetMsg, taEl); }
  function renderSplitEditorPane(thread) { return window.ThreadsSplitEditor.renderSplitEditorPane(thread); }

  const READING_POS_KEY = 'threads_reading_pos_v1';
  const CHAPTER_TIP_DISMISS_KEY = 'threads_chapter_focus_tip_dismissed_v1';
  let chapterFocusTipDismissed = false;
  try {
    chapterFocusTipDismissed = localStorage.getItem(CHAPTER_TIP_DISMISS_KEY) === '1';
  } catch {
    // ignore
  }

  function dismissChapterFocusTip() {
    chapterFocusTipDismissed = true;
    if (el.messagesList) el.messagesList.classList.remove('show-chapter-hint');
    try {
      localStorage.setItem(CHAPTER_TIP_DISMISS_KEY, '1');
    } catch {
      // ignore
    }
  }

  function updateChapterFocusTip() {
    if (!el.messagesList) return;
    el.messagesList.classList.toggle('show-chapter-hint', !chapterFocusTipDismissed);
  }

  let readingScrollTimer = null;
  let suppressScrollSaveUntil = 0;
  const activeScrollRestores = new WeakMap();

  function syncThreadUrlHash(threadId, { replace = true } = {}) {
    if (!threadId) return;
    const targetHash = `#/thread/${encodeURIComponent(threadId)}`;
    if (window.location.hash === targetHash) return;
    if (replace && window.history && window.history.replaceState) {
      window.history.replaceState({}, '', `${window.location.pathname}${window.location.search}${targetHash}`);
    } else {
      window.location.hash = targetHash;
    }
  }

  function suppressReadingScrollSave(ms = 180) {
    suppressScrollSaveUntil = Math.max(suppressScrollSaveUntil, Date.now() + ms);
  }

  function getPendingScrollTarget(scroller) {
    const rec = scroller ? activeScrollRestores.get(scroller) : null;
    return rec && Number.isFinite(rec.targetTop) ? rec.targetTop : null;
  }

  function loadReadingPos() {
    const empty = { activeChapter: null, lastChapterByThread: {}, chapterScroll: {}, threadScroll: {} };
    try {
      const raw = localStorage.getItem(READING_POS_KEY);
      if (!raw) return empty;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return empty;
      const ac = parsed.activeChapter;
      const activeChapter =
        ac && typeof ac === 'object' && typeof ac.threadId === 'string' && typeof ac.msgId === 'string'
          ? { threadId: ac.threadId, msgId: ac.msgId, mobileFocus: Boolean(ac.mobileFocus) }
          : null;
      return {
        activeChapter,
        lastChapterByThread:
          parsed.lastChapterByThread && typeof parsed.lastChapterByThread === 'object'
            ? { ...parsed.lastChapterByThread }
            : {},
        chapterScroll: parsed.chapterScroll && typeof parsed.chapterScroll === 'object' ? { ...parsed.chapterScroll } : {},
        threadScroll: parsed.threadScroll && typeof parsed.threadScroll === 'object' ? { ...parsed.threadScroll } : {},
      };
    } catch {
      return empty;
    }
  }

  function saveReadingPos(mutator) {
    try {
      const data = loadReadingPos();
      mutator(data);
      const lcEntries = Object.entries(data.lastChapterByThread || {});
      if (lcEntries.length > 40) {
        data.lastChapterByThread = Object.fromEntries(lcEntries.slice(-40));
      }
      const chEntries = Object.entries(data.chapterScroll || {});
      if (chEntries.length > 60) {
        data.chapterScroll = Object.fromEntries(chEntries.slice(-60));
      }
      const thEntries = Object.entries(data.threadScroll || {});
      if (thEntries.length > 40) {
        data.threadScroll = Object.fromEntries(thEntries.slice(-40));
      }
      localStorage.setItem(READING_POS_KEY, JSON.stringify(data));
    } catch {
      // ignore storage errors
    }
  }

  function getSavedThreadChapter(threadId) {
    if (!threadId) return null;
    const val = loadReadingPos().lastChapterByThread[threadId];
    return typeof val === 'string' && val ? val : null;
  }

  function getSavedChapterScroll(threadId, msgId) {
    if (!threadId || !msgId) return null;
    const val = loadReadingPos().chapterScroll[`${threadId}:${msgId}`];
    return Number.isFinite(val) && val >= 0 ? Math.round(val) : null;
  }

  function saveChapterScroll(threadId, msgId, scrollTop) {
    if (!threadId || !msgId || !Number.isFinite(scrollTop)) return;
    const top = Math.max(0, Math.round(scrollTop));
    saveReadingPos((data) => {
      if (!data.chapterScroll || typeof data.chapterScroll !== 'object') data.chapterScroll = {};
      delete data.chapterScroll[`${threadId}:${msgId}`];
      data.chapterScroll[`${threadId}:${msgId}`] = top;
    });
  }

  function saveActiveChapterState(threadId, msgId, mobileFocus) {
    saveReadingPos((data) => {
      if (threadId && msgId) {
        data.activeChapter = { threadId, msgId, mobileFocus: Boolean(mobileFocus) };
        if (!data.lastChapterByThread || typeof data.lastChapterByThread !== 'object') {
          data.lastChapterByThread = {};
        }
        delete data.lastChapterByThread[threadId];
        data.lastChapterByThread[threadId] = msgId;
      } else {
        data.activeChapter = null;
      }
    });
  }

  function getSavedThreadScroll(threadId) {
    if (!threadId) return null;
    const val = loadReadingPos().threadScroll[threadId];
    return Number.isFinite(val) && val >= 0 ? Math.round(val) : null;
  }

  function saveThreadScroll(threadId, scrollTop) {
    if (!threadId || !Number.isFinite(scrollTop)) return;
    const top = Math.max(0, Math.round(scrollTop));
    saveReadingPos((data) => {
      if (!data.threadScroll || typeof data.threadScroll !== 'object') data.threadScroll = {};
      delete data.threadScroll[threadId];
      data.threadScroll[threadId] = top;
    });
  }

  function flushReadingPos() {
    if (readingScrollTimer) {
      clearTimeout(readingScrollTimer);
      readingScrollTimer = null;
    }
    if (Date.now() < suppressScrollSaveUntil) return;
    const thread = getActiveThread();
    if (!thread) return;
    const splitId = window.ThreadsSplitEditor && window.ThreadsSplitEditor.getSplitNodeId
      ? window.ThreadsSplitEditor.getSplitNodeId()
      : null;
    if (el.splitEditorPane && !el.splitEditorPane.hidden && splitId && !activeScrollRestores.has(el.splitEditorPane)) {
      saveChapterScroll(thread.id, splitId, el.splitEditorPane.scrollTop);
    }
    const inMobileFocus = Boolean(
      window.ThreadsSplitEditor &&
      window.ThreadsSplitEditor.isMobileChapterMode &&
      window.ThreadsSplitEditor.isMobileChapterMode()
    );
    if (el.messagesContainer && !inMobileFocus && !activeScrollRestores.has(el.messagesContainer)) {
      saveThreadScroll(thread.id, el.messagesContainer.scrollTop);
    }
  }

  function scheduleFlushReadingPos() {
    if (Date.now() < suppressScrollSaveUntil) return;
    const splitActive = Boolean(el.splitEditorPane && !el.splitEditorPane.hidden && !activeScrollRestores.has(el.splitEditorPane));
    const chatActive = Boolean(el.messagesContainer && !activeScrollRestores.has(el.messagesContainer));
    if (!splitActive && !chatActive) return;
    if (readingScrollTimer) clearTimeout(readingScrollTimer);
    readingScrollTimer = setTimeout(() => {
      readingScrollTimer = null;
      flushReadingPos();
    }, 120);
  }

  function restoreScrollElement(scroller, targetTop) {
    if (!scroller || !Number.isFinite(targetTop) || targetTop <= 0) return;
    const prev = activeScrollRestores.get(scroller);
    if (prev && prev.cancel) prev.cancel();
    let cancelled = false;
    let maxTimer = null;
    let stableTimer = null;
    let ro = null;
    const cancelKeys = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);
    const onKeyDown = (ev) => {
      if (cancelKeys.has(ev.key)) cancel();
    };
    const cancel = () => {
      if (cancelled) return;
      cancelled = true;
      if (maxTimer) {
        clearTimeout(maxTimer);
        maxTimer = null;
      }
      if (stableTimer) {
        clearTimeout(stableTimer);
        stableTimer = null;
      }
      if (ro) {
        ro.disconnect();
        ro = null;
      }
      scroller.removeEventListener('pointerdown', cancel);
      scroller.removeEventListener('touchstart', cancel);
      scroller.removeEventListener('wheel', cancel);
      scroller.removeEventListener('keydown', onKeyDown);
      if (activeScrollRestores.get(scroller) === rec) {
        activeScrollRestores.delete(scroller);
      }
    };
    const rec = { cancel, targetTop };
    activeScrollRestores.set(scroller, rec);
    scroller.addEventListener('pointerdown', cancel, { passive: true });
    scroller.addEventListener('touchstart', cancel, { passive: true });
    scroller.addEventListener('wheel', cancel, { passive: true });
    scroller.addEventListener('keydown', onKeyDown, { passive: true });
    const scheduleStableDone = () => {
      if (stableTimer) clearTimeout(stableTimer);
      if (
        scroller.scrollHeight - scroller.clientHeight >= targetTop &&
        Math.abs(scroller.scrollTop - targetTop) <= 2
      ) {
        stableTimer = setTimeout(cancel, 350);
      }
    };
    const apply = () => {
      if (cancelled) return;
      scroller.scrollTop = targetTop;
      scheduleStableDone();
    };
    apply();
    requestAnimationFrame(apply);
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(apply);
      ro.observe(scroller);
      if (scroller.firstElementChild) ro.observe(scroller.firstElementChild);
    }
    maxTimer = setTimeout(() => {
      apply();
      cancel();
    }, 1500);
  }

  // ---------- Find in Chapter / Across All Chapters ----------
  function isSplitPaneVisible() {
    return Boolean(el.splitEditorPane && !el.splitEditorPane.hidden);
  }

  function clearFindHighlights() {
    const roots = [el.splitEditorPane, el.messagesList].filter(Boolean);
    for (const root of roots) {
      const marks = root.querySelectorAll('mark.find-match');
      if (marks.length === 0) continue;
      const parents = new Set();
      marks.forEach((m) => {
        const parent = m.parentNode;
        if (!parent) return;
        parents.add(parent);
        parent.replaceChild(document.createTextNode(m.textContent || ''), m);
      });
      parents.forEach((p) => {
        if (typeof p.normalize === 'function') p.normalize();
      });
    }
    threadFindMarks = [];
    threadFindIdx = -1;
  }

  function shouldSkipFindTextNode(node) {
    let cur = node.parentElement;
    while (cur) {
      if (cur.hidden) return true;
      const tag = cur.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'SVG' || tag === 'TEXTAREA' || tag === 'INPUT') {
        return true;
      }
      if (
        cur.classList &&
        (cur.classList.contains('md-embed-source') ||
          cur.classList.contains('md-embed-head') ||
          cur.classList.contains('chapter-focus-bar') ||
          cur.classList.contains('docs-inline-bar') ||
          cur.classList.contains('doc-outline-rail') ||
          cur.classList.contains('md-embed-btn'))
      ) {
        return true;
      }
      if (cur.id === 'split-editor-pane' || cur.id === 'messages-list') break;
      cur = cur.parentElement;
    }
    return false;
  }

  function highlightMatchesInRoot(root, query) {
    const needle = String(query || '').trim().toLowerCase();
    if (!root || !needle) return [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const hits = [];
    let node;
    while ((node = walker.nextNode())) {
      const val = node.nodeValue || '';
      if (!val || shouldSkipFindTextNode(node)) continue;
      const lower = val.toLowerCase();
      let pos = lower.indexOf(needle);
      if (pos === -1) continue;
      const ranges = [];
      while (pos !== -1) {
        ranges.push([pos, pos + needle.length]);
        pos = lower.indexOf(needle, pos + needle.length);
      }
      hits.push({ node, ranges });
    }
    const created = [];
    for (const { node: textNode, ranges } of hits) {
      let curNode = textNode;
      // Split in reverse so earlier offsets remain exact
      const localMarks = [];
      for (let i = ranges.length - 1; i >= 0; i -= 1) {
        const [start, end] = ranges[i];
        const afterNode = curNode.splitText(end);
        const matchNode = curNode.splitText(start);
        const mark = document.createElement('mark');
        mark.className = 'find-match';
        mark.textContent = matchNode.nodeValue || '';
        matchNode.parentNode.replaceChild(mark, matchNode);
        localMarks.push(mark);
        void afterNode;
      }
      localMarks.reverse();
      created.push(...localMarks);
    }
    return created;
  }

  function extractSearchableChapterText(rawMd) {
    let txt = String(rawMd || '');
    // Ignore fenced app/embed source code so counts match visible reading text
    txt = txt.replace(/```(?:app|html-app|miniapp)[\s\S]*?```/gi, ' ');
    txt = txt.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target, label) => label || target);
    txt = txt.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
    txt = txt.replace(/\{\{([^}]+)\}\}/g, '$1');
    txt = txt.replace(/==([^=]+)==/g, '$1');
    txt = txt.replace(/[`*_~#>]/g, ' ');
    txt = txt.replace(/\s+/g, ' ').trim();
    return txt;
  }

  function countSubstringCI(haystack, needle) {
    if (!haystack || !needle) return 0;
    const h = haystack.toLowerCase();
    const n = needle.toLowerCase();
    let count = 0;
    let pos = h.indexOf(n);
    while (pos !== -1) {
      count += 1;
      pos = h.indexOf(n, pos + n.length);
    }
    return count;
  }

  function getResolvedChapters(thread) {
    if (!thread) return [];
    const msgs =
      thread.verifiable && window.ThreadsChain && window.ThreadsChain.resolveRevisions
        ? window.ThreadsChain.resolveRevisions(thread.messages || [])
        : (thread.messages || []);
    return msgs.filter((m) => m && m.kind !== 'system');
  }

  function syncFindToggleButtons() {
    if (el.threadFindBtn) {
      el.threadFindBtn.classList.toggle('is-active', threadFindOpen);
      el.threadFindBtn.setAttribute('aria-pressed', String(threadFindOpen));
    }
    const focusFindBtn = document.getElementById('chapter-focus-find-btn');
    if (focusFindBtn) {
      focusFindBtn.classList.toggle('is-active', threadFindOpen);
      focusFindBtn.setAttribute('aria-pressed', String(threadFindOpen));
    }
  }

  function syncFindScopeButtons() {
    const splitVisible = isSplitPaneVisible();
    const effective = splitVisible ? threadFindScope : 'all';
    if (el.threadFindScopeChapter) {
      el.threadFindScopeChapter.hidden = !splitVisible;
      el.threadFindScopeChapter.classList.toggle('is-active', effective === 'chapter');
      el.threadFindScopeChapter.setAttribute('aria-pressed', String(effective === 'chapter'));
    }
    if (el.threadFindScopeAll) {
      el.threadFindScopeAll.classList.toggle('is-active', effective === 'all');
      el.threadFindScopeAll.setAttribute('aria-pressed', String(effective === 'all'));
    }
    return effective;
  }

  function updateFindCountAndNav(effectiveScope, activeMsgId) {
    const totalInMarks = threadFindMarks.length;
    const totalAcross = threadFindChapterHits.reduce((acc, ch) => acc + ch.count, 0);
    if (el.threadFindCount) {
      if (!threadFindQuery.trim()) {
        el.threadFindCount.textContent = '';
      } else if (effectiveScope === 'all' && isSplitPaneVisible()) {
        if (totalInMarks > 0 && threadFindIdx >= 0) {
          el.threadFindCount.textContent = `${threadFindIdx + 1}/${totalInMarks} · ${totalAcross}`;
        } else {
          el.threadFindCount.textContent = totalAcross > 0 ? `0/${totalAcross}` : '0 / 0';
        }
      } else {
        el.threadFindCount.textContent = totalInMarks > 0 && threadFindIdx >= 0
          ? `${threadFindIdx + 1} / ${totalInMarks}`
          : '0 / 0';
      }
    }
    const canStep =
      totalInMarks > 0 ||
      (effectiveScope === 'all' && isSplitPaneVisible() && threadFindChapterHits.length > 0 && activeMsgId !== null);
    if (el.threadFindPrev) el.threadFindPrev.disabled = !canStep;
    if (el.threadFindNext) el.threadFindNext.disabled = !canStep;
  }

  function focusFindMarkAt(idx, { scroll = true } = {}) {
    if (threadFindMarks.length === 0) {
      threadFindIdx = -1;
      return;
    }
    threadFindMarks.forEach((m) => m.classList.remove('is-current'));
    const nextIdx = ((idx % threadFindMarks.length) + threadFindMarks.length) % threadFindMarks.length;
    threadFindIdx = nextIdx;
    const mark = threadFindMarks[nextIdx];
    mark.classList.add('is-current');
    if (scroll && typeof mark.scrollIntoView === 'function') {
      mark.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  function switchToChapterForFind(thread, msgId, jumpEdge = 'first') {
    if (!thread || !msgId) return;
    pendingFindJumpEdge = jumpEdge;
    if (window.innerWidth < 1025 && window.ThreadsSplitEditor && window.ThreadsSplitEditor.openMobileChapter) {
      window.ThreadsSplitEditor.openMobileChapter(msgId, thread);
    } else if (window.ThreadsSplitEditor && window.ThreadsSplitEditor.setSplitNode) {
      flushReadingPos();
      window.ThreadsSplitEditor.setSplitNode(msgId, { isNewDraft: false, preview: true });
      renderSplitEditorPane(thread);
    }
  }

  function renderFindChapterPills(thread, activeMsgId, splitVisible) {
    if (!el.threadFindChapters) return;
    el.threadFindChapters.replaceChildren();
    if (threadFindChapterHits.length === 0) {
      el.threadFindChapters.hidden = true;
      return;
    }
    for (const hit of threadFindChapterHits) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `thread-find-ch-pill${hit.msgId === activeMsgId ? ' is-active' : ''}`;
      btn.dataset.messageId = hit.msgId;
      btn.textContent = `Ch ${hit.chapterNum} (${hit.count})`;
      btn.title = hit.title ? `Chapter ${hit.chapterNum}: ${hit.title}` : `Chapter ${hit.chapterNum}`;
      btn.addEventListener('click', () => {
        if (splitVisible) {
          if (hit.msgId === activeMsgId) {
            focusFindMarkAt(0, { scroll: true });
            updateFindCountAndNav('all', activeMsgId);
          } else {
            switchToChapterForFind(thread, hit.msgId, 'first');
          }
        } else {
          const targetIdx = threadFindMarks.findIndex(
            (m) => m.closest('.message-row')?.dataset.messageId === hit.msgId
          );
          if (targetIdx >= 0) {
            focusFindMarkAt(targetIdx, { scroll: true });
            updateFindCountAndNav('all', hit.msgId);
            el.threadFindChapters.querySelectorAll('.thread-find-ch-pill').forEach((p) => {
              p.classList.toggle('is-active', p.dataset.messageId === hit.msgId);
            });
          }
        }
      });
      el.threadFindChapters.appendChild(btn);
    }
    el.threadFindChapters.hidden = false;
  }

  function applyThreadFind({ jumpTo = 'keep', preferredIdx = 0 } = {}) {
    clearFindHighlights();
    const effective = syncFindScopeButtons();
    const thread = getActiveThread();
    const needle = threadFindQuery.trim();
    if (!threadFindOpen || !thread || !needle) {
      threadFindChapterHits = [];
      if (el.threadFindChapters) {
        el.threadFindChapters.replaceChildren();
        el.threadFindChapters.hidden = true;
      }
      updateFindCountAndNav(effective, null);
      return;
    }

    const splitVisible = isSplitPaneVisible();
    const activeCard = splitVisible ? el.splitEditorPane.querySelector('.docs-page-card') : null;
    const activeMsgId = activeCard ? (activeCard.dataset.messageId || null) : null;

    if (effective === 'chapter' && activeCard) {
      threadFindChapterHits = [];
      if (el.threadFindChapters) {
        el.threadFindChapters.replaceChildren();
        el.threadFindChapters.hidden = true;
      }
      threadFindMarks = highlightMatchesInRoot(activeCard, needle);
      if (threadFindMarks.length > 0) {
        const idx = Math.max(0, Math.min(preferredIdx, threadFindMarks.length - 1));
        focusFindMarkAt(idx, { scroll: jumpTo !== 'none' });
      }
      updateFindCountAndNav('chapter', activeMsgId);
      return;
    }

    // Scope: 'all' (across all chapters/nodes in the thread)
    const chapters = getResolvedChapters(thread);
    threadFindChapterHits = [];
    if (splitVisible) {
      threadFindMarks = activeCard ? highlightMatchesInRoot(activeCard, needle) : [];
      chapters.forEach((m, i) => {
        const isCurrent = m.id === activeMsgId;
        const count = isCurrent
          ? threadFindMarks.length
          : countSubstringCI(extractSearchableChapterText(m.text || ''), needle);
        if (count > 0) {
          const titleLine = String(m.text || '').split(/\r?\n/).find((l) => l.trim()) || '';
          const cleanTitle = titleLine.replace(/^#+\s*/, '').trim().slice(0, 48);
          threadFindChapterHits.push({ msgId: m.id, chapterNum: i + 1, title: cleanTitle, count });
        }
      });
      if (threadFindMarks.length === 0 && jumpTo === 'auto' && threadFindChapterHits.length > 0) {
        switchToChapterForFind(thread, threadFindChapterHits[0].msgId, 'first');
        return;
      }
      if (threadFindMarks.length > 0) {
        const idx = preferredIdx === 'last'
          ? threadFindMarks.length - 1
          : Math.max(0, Math.min(Number(preferredIdx) || 0, threadFindMarks.length - 1));
        focusFindMarkAt(idx, { scroll: jumpTo !== 'none' });
      }
      renderFindChapterPills(thread, activeMsgId, true);
      updateFindCountAndNav('all', activeMsgId);
      return;
    }

    // Mobile chapter list view: highlight across all visible chapter rows in #messages-list
    const allMarks = [];
    const rows = el.messagesList ? Array.from(el.messagesList.querySelectorAll('.message-row[data-message-id]')) : [];
    const chapterNumMap = new Map(chapters.map((m, i) => [m.id, i + 1]));
    for (const row of rows) {
      const msgId = row.dataset.messageId;
      const msgTextEl = row.querySelector('.message-text');
      if (!msgTextEl) continue;
      const rowMarks = highlightMatchesInRoot(msgTextEl, needle);
      if (rowMarks.length > 0) {
        allMarks.push(...rowMarks);
        const chapterNum = chapterNumMap.get(msgId) || threadFindChapterHits.length + 1;
        const cleanTitle = (msgTextEl.textContent || '').trim().slice(0, 48);
        threadFindChapterHits.push({ msgId, chapterNum, title: cleanTitle, count: rowMarks.length });
      }
    }
    threadFindMarks = allMarks;
    if (threadFindMarks.length > 0) {
      const idx = Math.max(0, Math.min(Number(preferredIdx) || 0, threadFindMarks.length - 1));
      focusFindMarkAt(idx, { scroll: jumpTo !== 'none' });
    }
    const curRowId = threadFindIdx >= 0 ? (threadFindMarks[threadFindIdx].closest('.message-row')?.dataset.messageId || null) : null;
    renderFindChapterPills(thread, curRowId, false);
    updateFindCountAndNav('all', curRowId);
  }

  function stepThreadFind(delta) {
    if (!threadFindOpen || !threadFindQuery.trim()) return;
    const thread = getActiveThread();
    if (!thread) return;
    const splitVisible = isSplitPaneVisible();
    const effective = splitVisible ? threadFindScope : 'all';
    const activeCard = splitVisible ? el.splitEditorPane.querySelector('.docs-page-card') : null;
    const activeMsgId = activeCard ? (activeCard.dataset.messageId || null) : null;

    if (effective === 'all' && splitVisible && threadFindChapterHits.length > 0) {
      const nextIdx = threadFindIdx + delta;
      if (threadFindMarks.length > 0 && nextIdx >= 0 && nextIdx < threadFindMarks.length) {
        focusFindMarkAt(nextIdx, { scroll: true });
        updateFindCountAndNav('all', activeMsgId);
        return;
      }
      if (threadFindChapterHits.length > 1 || threadFindMarks.length === 0) {
        const curHitPos = threadFindChapterHits.findIndex((h) => h.msgId === activeMsgId);
        const nextHitPos =
          curHitPos === -1
            ? (delta > 0 ? 0 : threadFindChapterHits.length - 1)
            : (curHitPos + delta + threadFindChapterHits.length) % threadFindChapterHits.length;
        const targetHit = threadFindChapterHits[nextHitPos];
        if (targetHit && targetHit.msgId !== activeMsgId) {
          switchToChapterForFind(thread, targetHit.msgId, delta > 0 ? 'first' : 'last');
          return;
        }
      }
    }

    if (threadFindMarks.length > 0) {
      focusFindMarkAt(threadFindIdx + delta, { scroll: true });
      const curId = splitVisible
        ? activeMsgId
        : (threadFindMarks[threadFindIdx].closest('.message-row')?.dataset.messageId || null);
      if (effective === 'all' && !splitVisible && el.threadFindChapters) {
        el.threadFindChapters.querySelectorAll('.thread-find-ch-pill').forEach((p) => {
          p.classList.toggle('is-active', p.dataset.messageId === curId);
        });
      }
      updateFindCountAndNav(effective, curId);
    }
  }

  function openThreadFind({ defaultScope } = {}) {
    if (!el.threadFindBar || !el.threadFindInput || !getActiveThread()) return;
    if (defaultScope === 'chapter' || defaultScope === 'all') {
      threadFindScope = defaultScope;
    } else if (!isSplitPaneVisible()) {
      threadFindScope = 'all';
    }
    threadFindOpen = true;
    el.threadFindBar.hidden = false;
    syncFindToggleButtons();
    syncFindScopeButtons();
    applyThreadFind({ jumpTo: 'none' });
    requestAnimationFrame(() => {
      el.threadFindInput.focus();
      el.threadFindInput.select();
    });
  }

  function closeThreadFind() {
    threadFindOpen = false;
    pendingFindJumpEdge = null;
    if (threadFindInputTimer) {
      clearTimeout(threadFindInputTimer);
      threadFindInputTimer = null;
    }
    clearFindHighlights();
    threadFindChapterHits = [];
    if (el.threadFindChapters) {
      el.threadFindChapters.replaceChildren();
      el.threadFindChapters.hidden = true;
    }
    if (el.threadFindBar) el.threadFindBar.hidden = true;
    syncFindToggleButtons();
  }

  function toggleThreadFind(opts) {
    if (threadFindOpen) closeThreadFind();
    else openThreadFind(opts);
  }

  function selectThread(threadId) {
    flushReadingPos();
    closeThreadFind();
    filterStarredOnly = false;
    activeTagFilter = '';
    studyFilter = 'all';
    if (window.ThreadsStudyLayer && window.ThreadsStudyLayer.resetForThreadSwitch) {
      const nextThread = threadId ? (state.threads || []).find((t) => t && t.id === threadId) || null : null;
      window.ThreadsStudyLayer.resetForThreadSwitch(nextThread);
    }
    saveActiveChapterState(null, null, false);
    closeSplitEditorPane();
    setComposerExpanded(false);
    pruneEmptyDraftThreads(threadId);
    cancelEdit();
    clearPendingAttachments();
    if (window.ThreadsEphemeral) window.ThreadsEphemeral.resetViewOnce();
    if (engine && engine.pruneExpiredLocalMessages && threadId) {
      engine.pruneExpiredLocalMessages(threadId, Date.now()).catch(() => {});
    }
    if (window.ThreadsMediaController.isRecordingAudio()) stopRecording(false);
    activeThreadTab = 'messages';
    setComposerKind('message');
    if (window.ThreadsFund) window.ThreadsFund.resetState();
    state.activeThreadId = threadId;
    const chosen = getActiveThread();
    if (chosen && chosen.unreadCount) {
      chosen.unreadCount = 0;
      updateDocumentTitleUnread();
    }
    if (window.innerWidth >= 1025 && chosen && window.ThreadsSplitEditor && window.ThreadsSplitEditor.setSplitNode) {
      const savedMsgId = getSavedThreadChapter(chosen.id);
      if (savedMsgId) {
        const displayMsgs =
          chosen.verifiable && window.ThreadsChain && window.ThreadsChain.resolveRevisions
            ? window.ThreadsChain.resolveRevisions(chosen.messages || [])
            : (chosen.messages || []);
        if (displayMsgs.some((m) => m && m.id === savedMsgId)) {
          window.ThreadsSplitEditor.setSplitNode(savedMsgId, { isNewDraft: false, preview: true });
        }
      }
    }
    persistState();
    el.app.setAttribute('data-view', 'chat');
    syncThreadUrlHash(threadId, { replace: false });
    renderThreadList();
    renderActiveThread({ scrollToBottom: true });
    if (window.innerWidth > 768 && window.innerWidth < 1025) {
      el.messageInput.focus();
    }
  }

  async function createThread(title, color, verifiable = false, template = null, draftLang = '', opts = {}) {
    const isBroadcast = Boolean((opts && opts.isBroadcast) || (template && template.isBroadcast));
    const effectiveVerifiable = Boolean(verifiable || isBroadcast);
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

    const cleanInitAvatar =
      window.ThreadsDomain && window.ThreadsDomain.sanitizeThreadAvatar
        ? window.ThreadsDomain.sanitizeThreadAvatar(opts && opts.avatar)
        : null;
    const cleanInitAvatarColor =
      window.ThreadsDomain && window.ThreadsDomain.sanitizeAvatarColor
        ? window.ThreadsDomain.sanitizeAvatarColor(opts && opts.avatarColor)
        : null;

    const thread = {
      id: threadId,
      title: initialTitle,
      color: color || COLORS[0],
      ...(cleanInitAvatar ? { avatar: cleanInitAvatar } : {}),
      ...(cleanInitAvatarColor ? { avatarColor: cleanInitAvatarColor } : {}),
      ...(cleanInitAvatar || cleanInitAvatarColor ? { avatarUpdatedAt: now } : {}),
      pinned: false,
      verifiable: effectiveVerifiable,
      ...(isBroadcast ? { isBroadcast: true } : {}),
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
      const ident = await ensureIdentity();
      if (isBroadcast && ident && ident.fingerprint) {
        thread.ownerFp = normalizeFp(ident.fingerprint);
      }
      thread.genesisHash = await window.ThreadsChain.computeGenesisHash(thread);
      thread.anchors = [];
      if (isBroadcast) {
        const relayUrl = getEffectiveRelayUrl();
        if (relayUrl && window.ThreadsSync) {
          try {
            await window.ThreadsSync.ensureThreadSyncMeta(thread, relayUrl);
          } catch {
            // Relay optional until Share Subscribe Link is clicked
          }
        }
      }
    }
    if (template && template.custom && !thread.verifiable && Array.isArray(template.seedMessages) && template.seedMessages.length > 1) {
      template.seedMessages.forEach((txt, idx) => {
        thread.messages.push({
          id: createId(),
          text: String(txt),
          createdAt: now + idx,
          attachments: [],
        });
      });
      thread.updatedAt = now + template.seedMessages.length - 1;
    }
    tagActiveWorkspace(thread);
    state.threads.unshift(thread);
    state.activeThreadId = thread.id;
    activeThreadTab = 'messages';
    await persistState();
    if (isBroadcast && thread.sync) {
      activateRelayNetworking();
      syncPushThread(thread);
    }
    el.app.setAttribute('data-view', 'chat');
    const targetHash = `#/thread/${encodeURIComponent(thread.id)}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    renderThreadList();
    renderActiveThread({ scrollToBottom: true });

    const shouldPrefillStarter =
      template &&
      template.starterDraft &&
      !(template.custom && !thread.verifiable && Array.isArray(template.seedMessages) && template.seedMessages.length > 1);
    if (shouldPrefillStarter) {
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
      const tplLabel = (isAr && template.nameAr) || tOr(`tpl_${template.id}_name`, template.name);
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
    tagActiveWorkspace(thread);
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

  async function renameActiveThread(newTitle, newColor, { avatar, avatarColor } = {}) {
    const thread = getActiveThread();
    if (!thread) return;
    await engine.renameThread(thread.id, { title: newTitle, color: newColor, avatar, avatarColor });
    render();
    if (thread.sync && !thread.sync.readOnly && typeof syncPushThread === 'function') {
      syncPushThread(thread);
    }
    showToast('Thread updated');
  }

  async function openOrCreateContactThread(targetFp, targetName = 'Contact', { prefill = '' } = {}) {
    activateRelayNetworking();
    const res = await engine.openOrCreateContact(targetFp, targetName);
    if (res.error || !res.thread) {
      if (res.error) showToast(res.error);
      return null;
    }
    selectThread(res.thread.id);
    if (prefill && el.messageInput && !el.messageInput.value.trim()) {
      el.messageInput.value = prefill;
      resizeComposer();
      updateSendButton();
      requestAnimationFrame(() => el.messageInput.focus());
    }
    return res.thread;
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
        const fps = window.ThreadsDomain.extractVoucherFingerprints(v);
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
        const res = await fetch(`${relayUrl.replace(/\/+$/, '')}/board/requests`, {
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
    if (relayUrl) {
      try {
        const res = await fetch(`${relayUrl.replace(/\/+$/, '')}/board/requests/delete`, {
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

    const prevWsId = window.ThreadsDomain && window.ThreadsDomain.getThreadWorkspaceId
      ? window.ThreadsDomain.getThreadWorkspaceId(thread, getWorkspaces())
      : (thread.workspaceId || 'personal');
    await engine.deleteThread(thread.id);
    await pruneEmptyClusterIfUnused(prevWsId);
    cancelEdit();
    clearPendingAttachments();
    render();
    showToast('Thread deleted');
  }

  function exportActiveThreadMarkdown() {
    const thread = getActiveThread();
    if (!thread) return;
    if (!window.ThreadsZip || !window.ThreadsZip.buildThreadRawZip) {
      showToast('ZIP module unavailable');
      return;
    }
    const res = window.ThreadsZip.buildThreadRawZip(thread, {
      getNodeText: (msg, raw) =>
        window.ThreadsMessageView && window.ThreadsMessageView.getRenderedNodeText
          ? window.ThreadsMessageView.getRenderedNodeText(msg, raw)
          : raw,
    });
    if (!res || res.count === 0) {
      showToast('No text nodes to export');
      return;
    }
    const blob = new Blob([res.bytes], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = res.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    const mediaNote = res.hasLocalMedia ? ' (local media: stays in Threads — use Save Webpage .html to bundle images)' : '';
    showToast(`✓ Exported ${res.filename} (${res.count} .md file${res.count === 1 ? '' : 's'})${mediaNote}`, res.hasLocalMedia ? 4800 : 2800);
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
    const finalText = (activeReplyTo && activeReplyTo.id && !/^\s*\[reply-to:/i.test(String(text || '')) && window.ThreadsDomain.formatReplyDirective)
      ? window.ThreadsDomain.formatReplyDirective(activeReplyTo.id, text)
      : text;
    if (activeReplyTo) clearReplyTo();
    let res;
    try {
      res = await engine.sendMessage(thread.id, {
        text: finalText,
        attachmentEntries,
        kind: options.kind || 'message',
        ledger: options.ledger || null,
        viewOnce: Boolean(options.viewOnce),
      });
    } catch (err) {
      showToast((err && err.message) || 'Could not send inquiry');
      return;
    }
    if (!res) return;
    if (res.blocked) {
      showToast('Unblock this contact first to send messages.');
      return;
    }
    if (res.empty) return;
    if (res.routedToInbox) {
      renderThreadList();
      showToast('✓ Sent privately to the creator\'s Donor Inbox (public chain stays clean)!', 5000);
      return;
    }
    window.ThreadsSplitEditor.setSplitNode(res.message ? res.message.id : null, { isNewDraft: false });

    if (res.needsAutoList) {
      await autoListThreadOnBrowseBoard(thread, text);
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

  function loadTrustedVouchers() {
    return window.ThreadsUI.loadTrustedVouchers();
  }

  async function findTrustedVoucher(fingerprint) {
    const list = await loadTrustedVouchers();
    return window.ThreadsDomain.matchTrustedVoucher(list, fingerprint);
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

  async function castSignedVote(thread, motionId, choice) {
    if (!thread) return;
    try {
      const res = await engine.castVote(thread.id, motionId, choice);
      if (!res) return;
      renderMessages(res.thread, { scrollToBottom: false });
      showToast(`✓ Signed vote recorded: ${res.choice}`);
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
    const res = await engine.setQuorum(thread.id, parseInt(raw.trim(), 10));
    if (!res) return;
    renderMessages(res.thread, { scrollToBottom: false });
    showToast(res.quorumSize ? `Quorum set to ${res.quorumSize}` : 'Quorum cleared');
  }

  async function checkBrowseListingEditable(thread, nodeId) {
    if (!isFirstListingNode(thread, nodeId)) return { locked: false, existing: null };
    const relayUrl = getEffectiveRelayUrl();
    let existing = null;
    if (relayUrl) {
      try {
        const res = await fetch(`${relayUrl.replace(/\/+$/, '')}/board/requests?_=${Date.now()}`, {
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
    if (!existing) {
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
    if (thread && !thread.listedOnBoard && !thread.pendingIntroItem && isFirstAnnouncementNode(thread, revisedNodeId)) {
      const ok = await autoListThreadOnBrowseBoard(thread, newText);
      return { updated: ok, published: ok, failed: !ok, locked: false };
    }
    if (!isFirstListingNode(thread, revisedNodeId)) return { updated: false, locked: false };
    const check = prefetchedExisting ? { locked: Boolean(prefetchedExisting.status && prefetchedExisting.status !== 'open'), existing: prefetchedExisting } : await checkBrowseListingEditable(thread, revisedNodeId);
    if (check.locked) return { updated: false, locked: true };

    const relayUrl = getEffectiveRelayUrl();
    const BOARD_KEY = 'threads_board_local_v1';
    const existing = check.existing || {};
    const { nameVal } = parseBrowseListingFields(newText, thread.title);
    const identity = await ensureIdentity();
    const deleteTokenHash =
      existing.deleteTokenHash ||
      (thread.deleteToken ? await window.ThreadsCrypto.sha256Hex(thread.deleteToken) : '');

    let liveLink = existing.liveLink || '';
    if (!liveLink && relayUrl && window.ThreadsSync && thread.sync) {
      const baseAppUrl = `${window.location.origin}${window.location.pathname}`;
      liveLink = window.ThreadsSync.createLiveActionLink(baseAppUrl, thread, { includeWrite: false }) || '';
    }

    const updatedListing = window.ThreadsDomain.buildRevisedListingPayload({
      thread,
      existing,
      newText,
      identity,
      liveLink,
      deleteTokenHash,
    });

    if (relayUrl) {
      try {
        const res = await fetch(`${relayUrl.replace(/\/+$/, '')}/board/requests`, {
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
    return { updated: true, locked: false };
  }

  async function autoListThreadOnBrowseBoard(thread, firstText, { locationOverride = '' } = {}) {
    const cat = thread.listingCategory || 'equipment';
    const relayUrl = getEffectiveRelayUrl();

    // Family Introductions are now self-contained in intros.html + intros.js
    if (cat === 'intro') return false;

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
    const deleteToken = window.ThreadsCrypto.generateSyncKeyB64Url();
    const deleteTokenHash = await window.ThreadsCrypto.sha256Hex(deleteToken);
    thread.deleteToken = deleteToken;

    const listing = window.ThreadsDomain.buildBrowseListingPayload({
      thread,
      firstText,
      identity,
      locationOverride,
      devGithub,
      liveLink,
      deleteTokenHash,
    });

    // Minimum real content check (reject blank/unfilled templates before publishing)
    if (cat !== 'course' && !window.ThreadsDomain.hasMinimumListingContent(firstText, 15)) {
      showToast('Please fill in more details before posting to Browse.', 4000);
      return false;
    }

    // Publish to shared Cloudflare Browse board so other browsers/devices see it immediately
    if (relayUrl) {
      try {
        const pow =
          window.ThreadsCrypto && typeof window.ThreadsCrypto.solveListingPoW === 'function'
            ? await window.ThreadsCrypto.solveListingPoW(listing.id, 14)
            : null;
        const res = await fetch(`${relayUrl.replace(/\/+$/, '')}/board/requests`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ item: listing, ...(pow ? { pow } : {}) }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => null);
          showToast((errData && errData.error) || 'Could not post listing to Browse. Please try again.', 5000);
          return false;
        }
      } catch {
        // localStorage fallback already saved below
      }
    }

    board.requests = [listing, ...board.requests.filter((r) => r && r.id !== listing.id)];
    board.updatedAt = new Date().toISOString();
    try {
      localStorage.setItem(BOARD_KEY, JSON.stringify(board));
    } catch {
      // ignore
    }

    const isArabicPost = /[\u0600-\u06FF]/.test(firstText || '');
    const sectionName =
      cat === 'course'
        ? 'Courses'
        : cat === 'skills'
          ? 'Services & Goods'
          : cat === 'other'
            ? 'Other'
            : 'Donations';
    const sectionNameAr =
      cat === 'course'
        ? 'الدورات'
        : cat === 'skills'
          ? 'خدمات ومنتجات'
          : cat === 'other'
            ? 'أخرى'
            : 'التبرعات';
    const nowListed = Date.now();
    thread.listingId = listing.id;
    thread.listedOnBoard = true;
    thread.listedAt = nowListed;
    if (cat !== 'course') {
      const confirmText = isArabicPost
        ? `✓ تم نشر إعلانك الآن في صفحة التصفّح (${sectionNameAr}).\n\n• يطّلع الزوّار على هذا الموضوع للقراءة فقط (دون إزعاج) ويتواصلون معك عبر صفحة التصفّح.\n• يمكنك تعديل الرسالة #1 (⋮ ← Edit) في أي وقت ما دام الإعلان مفتوحاً لتحديث بطاقتك.\n• أي تحديثات أو صور أو إيصالات تضيفها هنا ستظهر مباشرةً لكل من يتابع إعلانك.`
        : `✓ Your listing is live on Browse (${sectionName}).\n\n• Visitors view this thread read-only (no spam) and reach you via Browse.\n• Edit Node #1 (⋮ → Edit) anytime while it is open to update your Browse card.\n• Post follow-up nodes here (photos, receipts, Ledger +/-) — they appear live for everyone viewing your listing.`;

      const noticeNode = thread.verifiable
        ? await window.ThreadsChain.createSignedNode({
            thread,
            identity,
            text: confirmText,
            attachments: [],
            kind: 'system',
            ledger: null,
            id: createId(),
          })
        : {
            id: createId(),
            kind: 'system',
            text: confirmText,
            attachments: [],
            createdAt: nowListed,
          };
      thread.messages.push(noticeNode);
      thread.updatedAt = noticeNode.createdAt;
      thread.listedAt = noticeNode.createdAt;
    }
    await persistState();
    if (thread.sync) {
      syncPushThread(thread);
    }
    // Auto-anchor Bitcoin OpenTimestamps proof in background for verifiable marketplace listings
    if (cat !== 'course' && thread.verifiable && window.ThreadsChain && window.ThreadsChain.anchorToBitcoin) {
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
    return true;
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
    if (!text && window.ThreadsMediaController.getPendingAttachments().length === 0 && !isLedger) return;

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
        if (thread.sync) syncPushThread(thread);
        const syncedBrowse = await updateBrowseListingFromRevision(thread, revisedTargetId, text, revCheck.existing);
        renderThreadList();
        renderActiveThread({ scrollToBottom: false });
        if (syncedBrowse.published) showToast('✓ Revision saved & published to Browse!');
        else if (syncedBrowse.updated) showToast('✓ Signed revision saved & Browse card updated');
        else if (!syncedBrowse.failed) showToast('✓ Signed revision saved');
        return;
      }
      const msg = thread.messages.find((m) => m.id === editingMessageId);
      if (msg) {
        const inlinePending = window.ThreadsMediaController
          ? window.ThreadsMediaController.getPendingAttachments().filter(
              (item) => item && item.inline && text.includes(`(media:${item.id})`)
            )
          : [];
        if (inlinePending.length > 0) {
          if (!Array.isArray(msg.attachments)) msg.attachments = [];
          for (const item of inlinePending) {
            const meta = {
              id: item.id,
              name: item.name,
              mime: item.mime,
              size: item.size,
              kind: item.kind,
              inline: true,
              ...(item.drawingData ? { drawingData: item.drawingData } : {}),
            };
            await window.ThreadsStorage.saveMedia(meta, item.file);
            msg.attachments.push(meta);
          }
          clearPendingAttachments();
        }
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

    const entries = window.ThreadsMediaController.getPendingAttachments()
      .filter((item) => !item.inline || text.includes(`(media:${item.id})`))
      .map((item) => ({
        meta: {
          id: item.id,
          name: item.name,
          mime: item.mime,
          size: item.size,
          kind: item.kind,
          ...(item.inline ? { inline: true } : {}),
          ...(item.drawingData ? { drawingData: item.drawingData } : {}),
        },
        blob: item.file,
      }));

    const isViewOnce = Boolean(window.ThreadsEphemeral && window.ThreadsEphemeral.getViewOnce());
    const sendOptions = thread.verifiable
      ? {
        kind: composerKind,
        viewOnce: isViewOnce,
        ledger: isLedger
          ? {
            direction: ledgerDirection,
            amount: amountNum,
            currency: (el.ledgerCurrency.value || 'USD').trim().toUpperCase() || 'USD',
            ref: el.ledgerRef.value.trim(),
          }
          : null,
      }
      : { viewOnce: isViewOnce };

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
    if (state.draftMedia) delete state.draftMedia[thread.id];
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
    if (window.ThreadsEphemeral) window.ThreadsEphemeral.resetViewOnce();
    resizeComposer();
    clearPendingAttachments();
    if (el.composerInlineMediaBar) {
      el.composerInlineMediaBar.hidden = true;
      el.composerInlineMediaBar.replaceChildren();
    }

    await sendMessageWithAttachments(outgoingText, entries, sendOptions);
    if (
      isFeature('push') &&
      window.ThreadsPush &&
      thread.isContact &&
      !thread.isGroup &&
      thread.contactMeta &&
      thread.contactMeta.publicId
    ) {
      window.ThreadsPush.notifyPeerMessage(thread.contactMeta.publicId, thread);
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
    if (draftThreadId) hydrateDraftMedia(draftThreadId);
  }

  async function deleteMessage(messageId) {
    const thread = getActiveThread();
    if (!thread) return;
    if (!window.confirm('Delete this message? This cannot be undone.')) return;
    if (editingMessageId === messageId) cancelEdit();

    const res = await engine.deleteMessage(thread.id, messageId);
    if (!res) return;
    if (res.emptyStars) filterStarredOnly = false;
    renderThreadList();
    renderActiveThread({ scrollToBottom: false });
    showToast('Message deleted');
  }

  async function toggleStarMessage(thread, msgId) {
    if (!thread || !msgId) return;
    const res = await engine.toggleStarMessage(thread.id, msgId);
    if (!res) return;
    if (res.count === 0) filterStarredOnly = false;
    if (el.filterStarredBtn) {
      el.filterStarredBtn.hidden = res.count === 0;
      el.filterStarredBtn.setAttribute('aria-pressed', filterStarredOnly ? 'true' : 'false');
    }
    renderMessages(res.thread, { scrollToBottom: false });
    showToast(res.starred ? '★ Node starred' : 'Star removed');
  }

  async function copyMessage(text) {
    try {
      await navigator.clipboard.writeText(text);
      showToast('Copied to clipboard');
    } catch {
      showToast('Could not copy text');
    }
  }

  async function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('Failed to read media'));
      reader.readAsDataURL(blob);
    });
  }

  async function exportMarkdownAsPdf({ title = 'Document', subtitle = '', markdown = '', attachments = [] } = {}) {
    try {
      const prevFrames = document.querySelectorAll('iframe.pdf-print-frame');
      prevFrames.forEach((f) => f.remove());

      const iframe = document.createElement('iframe');
      iframe.className = 'pdf-print-frame';
      iframe.setAttribute('aria-hidden', 'true');
      iframe.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none;';
      document.body.appendChild(iframe);

      const doc = iframe.contentDocument;
      doc.open();
      doc.write(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><title>${window.ThreadsDomain.escapeHtml(title)}</title><style>
        @page { margin: 18mm; }
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Georgia, sans-serif; color: #111827; background: #ffffff; line-height: 1.62; font-size: 11pt; margin: 0; padding: 0; }
        .pdf-head { border-bottom: 1.5px solid #e5e7eb; padding-bottom: 10px; margin-bottom: 18px; }
        .pdf-title { margin: 0; font-size: 18pt; font-weight: 700; color: #0f172a; }
        .pdf-sub { margin: 4px 0 0; font-size: 9.5pt; color: #64748b; }
        h1 { font-size: 16pt; margin: 18px 0 8px; }
        h2 { font-size: 13.5pt; margin: 16px 0 6px; }
        h3 { font-size: 11.5pt; margin: 14px 0 5px; }
        p { margin: 6px 0; }
        ul, ol { margin: 6px 0 6px 20px; padding: 0; }
        blockquote { margin: 8px 0; padding: 6px 12px; border-left: 3px solid #cbd5e1; color: #334155; background: #f8fafc; break-inside: avoid; }
        pre, code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 9.5pt; }
        pre { background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px; overflow-x: auto; white-space: pre-wrap; break-inside: avoid; }
        table { border-collapse: collapse; width: 100%; margin: 10px 0; break-inside: avoid; }
        th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; font-size: 10pt; }
        th { background: #f1f5f9; font-weight: 600; }
        img { max-width: 100%; height: auto; border-radius: 6px; margin: 8px 0; break-inside: avoid; }
        hr { border: none; border-top: 1px solid #e5e7eb; margin: 16px 0; }
        .pdf-foot { margin-top: 28px; padding-top: 8px; border-top: 1px solid #e5e7eb; font-size: 8.5pt; color: #94a3b8; display: flex; justify-content: space-between; }
        .md-code-run-btn, .md-code-cell-head button { display: none !important; }
        .md-cloze { border: none; border-bottom: 1px dashed #64748b; background: transparent; padding: 0 2px; font: inherit; color: inherit; }
        .md-cloze-text { filter: none !important; opacity: 1 !important; }
      </style></head><body>
        <header class="pdf-head"><h1 class="pdf-title"></h1>${subtitle ? '<p class="pdf-sub"></p>' : ''}</header>
        <main id="pdf-content"></main>
        <footer class="pdf-foot"><span>Exported from Threads</span><span>${window.ThreadsDomain.escapeHtml(new Date().toLocaleDateString())}</span></footer>
      </body></html>`);
      doc.close();

      doc.querySelector('.pdf-title').textContent = title;
      const subEl = doc.querySelector('.pdf-sub');
      if (subEl) subEl.textContent = subtitle;

      const contentEl = doc.getElementById('pdf-content');
      window.ThreadsUI.renderMarkdown(contentEl, markdown || '');

      // Resolve inline media images & drawings to data URLs for offline PDF fidelity
      const inlineImgs = Array.from(contentEl.querySelectorAll('img[data-media-id]'));
      for (const img of inlineImgs) {
        const mid = img.dataset.mediaId;
        if (!mid || !window.ThreadsStorage) continue;
        const blob = await window.ThreadsStorage.getMediaBlob(mid).catch(() => null);
        if (blob) {
          img.src = await blobToDataUrl(blob);
        }
      }
      // Append non-inline image attachments
      const nonInlineImages = (attachments || []).filter(
        (a) => a && a.kind === 'image' && !a.inline && !String(markdown || '').includes(`(media:${a.id})`)
      );
      for (const att of nonInlineImages) {
        const blob = await window.ThreadsStorage.getMediaBlob(att.id).catch(() => null);
        if (!blob) continue;
        const img = doc.createElement('img');
        img.src = await blobToDataUrl(blob);
        img.alt = att.name || 'Attachment';
        contentEl.appendChild(img);
      }

      const imgs = Array.from(doc.querySelectorAll('img'));
      if (imgs.length > 0) {
        await Promise.all(
          imgs.map((img) =>
            img.complete
              ? Promise.resolve()
              : new Promise((res) => {
                  img.onload = res;
                  img.onerror = res;
                })
          )
        );
      }

      const win = iframe.contentWindow;
      const cleanup = () => setTimeout(() => iframe.remove(), 400);
      if (win) {
        win.addEventListener('afterprint', cleanup, { once: true });
        win.focus();
        win.print();
      }
      setTimeout(() => {
        if (document.body.contains(iframe)) iframe.remove();
      }, 60000);
    } catch (err) {
      console.error('Export PDF failed:', err);
      showToast('Could not prepare PDF print view');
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

  function exportSingleNodeMarkdown(thread, msg) {
    const raw = (msg && msg.text) || '';
    const md = window.ThreadsMessageView && window.ThreadsMessageView.getRenderedNodeText
      ? window.ThreadsMessageView.getRenderedNodeText(msg, raw)
      : String(raw);
    const shortId = String((msg && msg.id) || '').slice(0, 6);
    const fallback = shortId ? `node-${shortId}` : 'node';
    const filename = window.ThreadsNodeLang && window.ThreadsNodeLang.deriveNodeFilename
      ? window.ThreadsNodeLang.deriveNodeFilename(md, fallback)
      : `${fallback}.md`;
    downloadFile(filename, md, 'text/markdown;charset=utf-8');
    if (/\(media:[^)]+\)/.test(md)) {
      showToast(`✓ Saved ${filename} (local media: links stay in Threads — use Share .html to bundle images)`, 4800);
    } else {
      showToast(`✓ Saved ${filename}`);
    }
  }

  function isMarkdownNodeFile(file) {
    return Boolean(file && /\.(md|markdown)$/i.test(String(file.name || '')));
  }

  function isZipFile(file) {
    return Boolean(file && /\.zip$/i.test(String(file.name || '')));
  }

  async function readEntryRecursively(entry, prefix = '') {
    if (!entry) return [];
    if (entry.isFile) {
      const file = await new Promise((resolve) => entry.file(resolve, () => resolve(null)));
      if (!file || !isMarkdownNodeFile(file)) return [];
      try {
        const text = String(await file.text()).replace(/^\uFEFF/, '');
        return text.trim() ? [{ name: `${prefix}${entry.name}`, text }] : [];
      } catch {
        return [];
      }
    }
    if (entry.isDirectory) {
      const reader = entry.createReader();
      const children = [];
      while (true) {
        const batch = await new Promise((resolve) => reader.readEntries(resolve, () => resolve([])));
        if (!batch || batch.length === 0) break;
        children.push(...batch);
      }
      const out = [];
      for (const child of children) {
        out.push(...await readEntryRecursively(child, `${prefix}${entry.name}/`));
      }
      return out;
    }
    return [];
  }

  async function importRawArchiveEntries(entries, { fallbackTitle = 'Imported Notes', fileName = '' } = {}) {
    if (!window.ThreadsZip || !window.ThreadsZip.parseRawMarkdownArchive) {
      showToast('ZIP/archive module unavailable');
      return;
    }
    const parsed = window.ThreadsZip.parseRawMarkdownArchive(entries, fallbackTitle);
    if (parsed.kind === 'empty') {
      showToast('No readable .md files found in archive');
      return;
    }
    if (parsed.kind === 'workspace') {
      if (window.ThreadsClassroom && window.ThreadsClassroom.importWorkspaceBundle) {
        const res = await window.ThreadsClassroom.importWorkspaceBundle(parsed.bundle, { openQr: false, mode: 'create' });
        if (res && res.ok) {
          showToast(`✓ Imported workspace "${parsed.bundle.title}" (${parsed.bundle.threads.length} threads)`);
        } else {
          showToast((res && res.error) || 'Could not import workspace archive');
        }
      }
      return;
    }
    // Single-folder archive → import nodes into active writable thread (or create one)
    let thread = getActiveThread();
    if (!thread) {
      await createThread(parsed.title || 'Imported Notes', '#2ea87e', false);
      thread = getActiveThread();
      if (!thread) return;
    }
    if ((thread.sync && thread.sync.readOnly) || (thread.isBroadcast && !thread.isOwner)) {
      showToast('This thread is read-only — switch to a writable thread to import .md files');
      return;
    }
    let count = 0;
    for (const node of parsed.nodes) {
      if (!node.text.trim()) continue;
      await sendMessageWithAttachments(node.text, []);
      count += 1;
    }
    if (count > 0) {
      showToast(`✓ Imported ${count} node${count === 1 ? '' : 's'} from ${fileName || parsed.title}`);
    }
  }

  async function importMarkdownFilesAsNodes(fileList) {
    const allFiles = Array.from(fileList || []).filter(Boolean);
    const zipFiles = allFiles.filter(isZipFile);
    for (const zf of zipFiles) {
      try {
        if (!window.ThreadsZip) {
          showToast('ZIP module unavailable');
          break;
        }
        const entries = await window.ThreadsZip.parseZip(await zf.arrayBuffer());
        await importRawArchiveEntries(entries, { fallbackTitle: zf.name, fileName: zf.name });
      } catch (err) {
        showToast((err && err.message) || `Could not read ${zf.name}`);
      }
    }
    const mdFiles = allFiles.filter(isMarkdownNodeFile);
    if (mdFiles.length === 0) return;
    mdFiles.sort((a, b) =>
      String(a.name || '').localeCompare(String(b.name || ''), undefined, { numeric: true, sensitivity: 'base' })
    );
    let thread = getActiveThread();
    if (!thread) {
      const firstTitle = String(mdFiles[0].name || '')
        .replace(/\.(node\.)?(md|markdown)$/i, '')
        .replace(/[-_]+/g, ' ')
        .trim() || 'Imported Notes';
      await createThread(firstTitle, '#2ea87e', false);
      thread = getActiveThread();
      if (!thread) return;
    }
    if ((thread.sync && thread.sync.readOnly) || (thread.isBroadcast && !thread.isOwner)) {
      showToast('This thread is read-only — switch to a writable thread to import .md files');
      return;
    }
    let imported = 0;
    let lastFileName = '';
    for (const file of mdFiles) {
      let raw = '';
      try {
        raw = await file.text();
      } catch {
        continue;
      }
      const text = String(raw || '').replace(/^\uFEFF/, '');
      if (!text.trim()) continue;
      await sendMessageWithAttachments(text, []);
      imported += 1;
      lastFileName = file.name || 'node.md';
    }
    if (imported === 0) {
      showToast('No readable Markdown content found');
    } else if (imported === 1) {
      showToast(`✓ Imported ${lastFileName} as a node`);
    } else {
      showToast(`✓ Imported ${imported} .md files as nodes`);
    }
  }

  const { getDeviceSummary } = window.ThreadsDomain;
  function buildDebugDiagnostics() { return window.ThreadsSupport.buildDebugDiagnostics(); }
  function openFeedbackDialog() { return window.ThreadsSupport.openFeedbackDialog(); }
  function applyToBecomeVoucher() { return window.ThreadsSupport.applyToBecomeVoucher(); }

  function createStudyThreadRecord({ title = 'Study Thread', workspaceId = 'personal', isDefault = false } = {}) {
    const now = Date.now();
    const cleanWs = workspaceId && workspaceId !== 'personal' ? String(workspaceId).trim().slice(0, 40) : '';
    return {
      id: createId(),
      title: String(title || 'Study Thread').trim().slice(0, 60) || 'Study Thread',
      color: '#2ea87e',
      avatar: { kind: 'emoji', value: '📓' },
      pinned: false,
      verifiable: false,
      isStudyThread: true,
      ...(isDefault ? { isDefaultStudyThread: true } : {}),
      ...(cleanWs ? { workspaceId: cleanWs } : {}),
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
  }

  function createSandboxThreadRecord() {
    const now = Date.now();
    const guideText = [
      '# Welcome to your Sandbox',
      '',
      'This is your **private, local-only playground**. Nothing here leaves your device unless you explicitly publish or share it.',
      '',
      '**What you can try here:**',
      '- Jot down drafts, voice notes, photos, or files.',
      '- Tap the **Drawing** pen button in the composer to sketch or use the **Math Grid** whiteboard.',
      '- Run the two offline mini-apps below — **Language by Examples** flashcards and the **Sketch & Math Whiteboard**.',
      '',
      'Feel free to edit or delete these messages anytime — this thread is all yours.',
    ].join('\n');
    const messages = [
      {
        id: createId(),
        text: guideText,
        createdAt: now,
        attachments: [],
      },
    ];
    if (window.ThreadsMiniApps) {
      if (typeof window.ThreadsMiniApps.getFlashcardsAppMarkdown === 'function') {
        messages.push({
          id: createId(),
          text: window.ThreadsMiniApps.getFlashcardsAppMarkdown(),
          createdAt: now + 1,
          attachments: [],
        });
      }
      if (typeof window.ThreadsMiniApps.getWhiteboardAppMarkdown === 'function') {
        messages.push({
          id: createId(),
          text: window.ThreadsMiniApps.getWhiteboardAppMarkdown(),
          createdAt: now + 2,
          attachments: [],
        });
      }
    }
    return {
      id: createId(),
      title: 'Sandbox',
      color: '#10b981',
      pinned: false,
      verifiable: false,
      isSandbox: true,
      createdAt: now,
      updatedAt: now + messages.length - 1,
      messages,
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
      window.ThreadsMediaController.getPendingAttachments().length === 0 &&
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
  function registerMyPubKey(ident) {
    return engine.registerMyPubKey(ident);
  }

  function ensureIdentity() {
    return engine.ensureIdentity();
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
    window.ThreadsUI.openDialog(el.identityModal);
    requestAnimationFrame(() => {
      el.identityNameInput.focus();
      el.identityNameInput.select();
    });
  }

  function closeIdentityModal() {
    window.ThreadsUI.closeDialog(el.identityModal);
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
      window.ThreadsUI.closeDialog(el.identityModal);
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
      window.ThreadsUI.closeDialog(el.identityModal);
      showToast(`Saved as "${name}" · ID: ${ident.fingerprint}`);
    }
  }

  function syncChainBarVisibility() {
    window.ThreadsChainView.syncChainBarVisibility(el);
  }

  async function confirmDonationClaim(thread, item, confirmBtn) {
    if (confirmBtn) confirmBtn.disabled = true;
    const claimRef = String(item.ref || '').trim().toUpperCase();
    const claimCur = String(item.currency || 'USD').toUpperCase();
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
      if (confirmBtn) confirmBtn.disabled = false;
      showToast((err && err.message) || 'Could not confirm donation.');
    }
  }

  function updateChainBar(thread) {
    const blocked = isThreadBlocked(thread);
    const isReadOnly = Boolean(thread && thread.sync && thread.sync.readOnly);
    const inbox =
      thread && thread.verifiable && !isReadOnly && Array.isArray(thread.donorInbox)
        ? thread.donorInbox.filter((item) => !(item && item.senderFp && isContactBlocked(item.senderFp)))
        : [];
    const ledger =
      thread && thread.verifiable ? window.ThreadsChain.computeLedgerSummary(thread) : [];

    window.ThreadsChainView.renderChainBar({
      els: el,
      thread,
      blocked,
      inbox,
      ledger,
      formatTime,
      formatFundNum,
      actions: {
        onConfirmDonationClaim: confirmDonationClaim,
        onReplyPrivately: (th, item) =>
          openOrCreateContactThread(item.senderFp, item.senderName || 'Donor', {
            prefill: `Re: ${getThreadDisplayTitle(th)}\n`,
          }),
        onExportCsv: (th) =>
          window.ThreadsUI.exportLedgerCsv(getThreadDisplayTitle(th), th.messages || []),
        onAdvanceListingStatus: advanceBrowseListingStatus,
        onOpenVouchersPicker: openVouchersPickerDialog,
        onUnlistBrowseListing: unlistBrowseListing,
        onInviteVoucher: handleInviteVoucher,
        onShareBroadcastLink: shareBroadcastLink,
        onOpenBroadcastQr: openBroadcastQrCard,
        onToggleDiscoverChannel: toggleDiscoverChannel,
      },
    });

    if (!thread || !thread.verifiable) return;

    const threadIdAtCall = thread.id;
    window.ThreadsChain.verifyThreadChain(thread)
      .then((res) => {
        const current = getActiveThread();
        if (!current || current.id !== threadIdAtCall) return;
        window.ThreadsChainView.renderChainVerificationResult({
          els: el,
          thread,
          res,
          waitingProofLabel: t('waitingProof'),
          verifiedOkLabel: t('verifiedOk'),
        });
      })
      .catch(() => {
        window.ThreadsChainView.renderChainVerificationResult({
          els: el,
          thread,
          error: true,
        });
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
          tagActiveWorkspace(res.thread);
          state.threads.unshift(res.thread);
          showToast(`Imported verified thread (${res.addedCount} signed nodes)`);
        }

        state.activeThreadId = res.thread.id;
        activeThreadTab = 'messages';
        await persistState();
        el.app.setAttribute('data-view', 'chat');
        syncThreadUrlHash(res.thread.id, { replace: true });
        render();
        renderActiveThread({ scrollToBottom: true });
      } catch (err) {
        showToast(err.message || 'Invalid or tampered signed thread file');
      }
    };
    reader.readAsText(file);
  }

  // ---------- Publish & Private Share (extracted to web/publish-controller.js) ----------
  function getPublishedRecord(threadId) { return window.ThreadsPublishController.getPublishedRecord(threadId); }
  function updatePublishButton(thread) { return window.ThreadsPublishController.updatePublishButton(thread); }
  function setPublishMode(mode) { return window.ThreadsPublishController.setPublishMode(mode); }
  function syncPublishBrowseCard(thread) { return window.ThreadsPublishController.syncPublishBrowseCard(thread); }
  function handlePublishToBrowse() { return window.ThreadsPublishController.handlePublishToBrowse(); }
  function openPublishModal(opts) { return window.ThreadsPublishController.openPublishModal(opts); }
  function closePublishModal() { return window.ThreadsPublishController.closePublishModal(); }

  // ---------- Zero-Knowledge Live Sync & Notifications (extracted to web/sync-controller.js) ----------
  const syncCtrl = () => window.ThreadsSyncController;
  function syncMutedChannelsToPushCache() { return syncCtrl().syncMutedChannelsToPushCache(); }
  function toggleMuteActiveThread() { return syncCtrl().toggleMuteActiveThread(); }
  function updateDocumentTitleUnread() { return syncCtrl().updateDocumentTitleUnread(); }
  function requestNotificationPermissionIfNeeded() { return syncCtrl().requestNotificationPermissionIfNeeded(); }
  function notifyIncomingReply(thread, addedMessages) { return syncCtrl().notifyIncomingReply(thread, addedMessages); }
  function stopSyncPolling() { return syncCtrl().stopSyncPolling(); }
  function isRelayNetworkingActive() { return syncCtrl().isRelayNetworkingActive(); }
  function activateRelayNetworking() { return syncCtrl().activateRelayNetworking(); }
  function deliverContactInvite(thread) { return engine.deliverContactInvite(thread); }
  function pollIncomingDms() { return engine.pollIncomingDms(); }
  function restartSyncPolling() { return syncCtrl().restartSyncPolling(); }
  function saveIncomingBundleMedia(mediaList) { return engine.saveIncomingBundleMedia(mediaList); }
  function syncPushThread(thread) { return engine.syncPushThread(thread); }
  function syncPullAllSyncedThreads(opts = { silent: true }) { return engine.syncPullAll(opts); }
  function getEffectiveRelayUrl() { return syncCtrl().getEffectiveRelayUrl(); }
  function openSyncModal() { return syncCtrl().openSyncModal(); }
  function closeSyncModal() { return syncCtrl().closeSyncModal(); }
  function handleSyncSave(e) { return syncCtrl().handleSyncSave(e); }
  function handleSyncClear() { return syncCtrl().handleSyncClear(); }
  function handleRecordHashParam() { return syncCtrl().handleRecordHashParam(); }

  // ---------- Lightbox (extracted to web/media-controller.js) ----------
  function openLightbox(url, caption, opts) { return window.ThreadsMediaController.openLightbox(url, caption, opts); }
  function closeLightbox() { return window.ThreadsMediaController.closeLightbox(); }

  // ---------- Security / Encryption & Lock Screen (extracted to web/security-controller.js) ----------
  function openSecurityModal() { return secCtrl().openSecurityModal(); }
  function closeSecurityModal() { return secCtrl().closeSecurityModal(); }
  function handleEnableEncryption(e) { return secCtrl().handleEnableEncryption(e); }
  function handleDisableEncryption() { return secCtrl().handleDisableEncryption(); }
  function lockAppNow() { return secCtrl().lockAppNow(); }
  function handleUnlockSubmit(e) { return secCtrl().handleUnlockSubmit(e); }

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

  async function performEraseAllData() {
    const listedThreads = (state.threads || []).filter((t) => t && t.listedOnBoard && t.listingId && t.deleteToken);
    for (const th of listedThreads) {
      await unlistBrowseListing(th, { skipConfirm: true });
    }
    try {
      localStorage.removeItem('threads_board_local_v1');
      localStorage.removeItem(READING_POS_KEY);
      closeThreadFind();
      localStorage.removeItem(CHAPTER_TIP_DISMISS_KEY);
      chapterFocusTipDismissed = false;
      updateChapterFocusTip();
      if (window.ThreadsBackup) window.ThreadsBackup.clearBackupMeta();
    } catch {
      // ignore
    }

    revokeRenderedUrls();
    await window.ThreadsStorage.clearAll();
    signingIdentity = null;
    engine.resetPubKeyRegistration();
    state = window.ThreadsStorage.defaultState();
    cancelEdit();
    clearPendingAttachments();
    el.lockScreen.hidden = true;
    el.app.setAttribute('data-view', 'list');
    if (window.location.hash.startsWith('#/thread/')) {
      window.history.replaceState({}, '', window.location.pathname + window.location.search);
    }
    render();
    syncMutedChannelsToPushCache();
    showToast('All local data erased');
  }

  async function clearAllData({ skipModal = false } = {}) {
    if (
      !skipModal &&
      window.ThreadsStorage.isUnlocked() &&
      window.ThreadsBackup &&
      window.ThreadsBackup.openEraseDataDialog
    ) {
      window.ThreadsBackup.openEraseDataDialog();
      return;
    }

    const confirmed = window.confirm(
      'Erase all local data? This cannot be undone.\n\n' +
      '• Deletes all local threads, contacts, files & your Public ID\n' +
      '• Unlists your open Browse listings\n' +
      '• In-progress / delivered donations stay public for transparency\n' +
      '• Copies synced to other devices remain on their devices'
    );
    if (!confirmed) return;
    await performEraseAllData();
  }

  // ---------- Custom Templates, Drawing Edit & Broadcast Channels ----------
  function getAllTemplates() {
    const custom = Array.isArray(state.customTemplates) ? state.customTemplates : [];
    return [...custom, ...THREAD_TEMPLATES];
  }

  function handleEditDrawingAttachment(msg, att) {
    const thread = getActiveThread();
    if (!thread || !msg || !att || !att.drawingData || !window.ThreadsDrawing) return;
    const isSigned = Boolean(thread.verifiable);
    window.ThreadsDrawing.open({
      initialData: att.drawingData,
      title: isSigned ? 'Edit Drawing (posts as new signed entry)' : 'Edit Drawing',
      submitLabel: isSigned ? 'Attach Updated Drawing' : 'Save Drawing',
      onSave: async (nextFile, nextData) => {
        if (isSigned) {
          addPendingFiles([nextFile]);
          showToast('Updated drawing attached — press Send to post signed copy');
          return;
        }
        await window.ThreadsStorage.saveMedia(
          {
            id: att.id,
            name: att.name,
            mime: nextFile.type || 'image/png',
            size: nextFile.size,
            kind: att.kind || 'image',
          },
          nextFile
        );
        att.drawingData = nextData;
        att.size = nextFile.size;
        att.mime = nextFile.type || 'image/png';
        msg.editedAt = Date.now();
        thread.updatedAt = msg.editedAt;
        await persistState();
        renderActiveThread({ scrollToBottom: false });
        showToast('✓ Drawing updated');
      },
    });
  }

  function openSaveTemplateModal() {
    const thread = getActiveThread();
    if (!thread || !el.saveTemplateModal) return;
    el.saveTemplateName.value = getThreadDisplayTitle(thread) || '';
    el.saveTemplateSub.value = '';
    window.ThreadsUI.openDialog(el.saveTemplateModal);
    requestAnimationFrame(() => {
      el.saveTemplateName.focus();
      el.saveTemplateName.select();
    });
  }

  function closeSaveTemplateModal() {
    if (el.saveTemplateModal) window.ThreadsUI.closeDialog(el.saveTemplateModal);
  }

  async function handleSaveTemplateSubmit(e) {
    e.preventDefault();
    const thread = getActiveThread();
    if (!thread) return;
    const name = (el.saveTemplateName.value || '').trim();
    if (!name) return;
    const sub = (el.saveTemplateSub.value || '').trim();
    const tpl = window.ThreadsDomain.buildCustomTemplateFromThread(
      thread,
      name,
      sub,
      `custom-${createId()}`,
      Date.now()
    );
    if (!Array.isArray(state.customTemplates)) state.customTemplates = [];
    state.customTemplates.unshift(tpl);
    await persistState();
    closeSaveTemplateModal();
    showToast(`✓ Saved template "${tpl.name}"`);
  }

  // Delegated to standalone feature controllers (web/broadcast-controller.js, web/ephemeral-controller.js)
  function shareBroadcastLink(th) { return window.ThreadsBroadcast ? window.ThreadsBroadcast.shareBroadcastLink(th) : ''; }
  function openBroadcastQrCard(th) { return window.ThreadsBroadcast ? window.ThreadsBroadcast.openBroadcastQrCard(th) : null; }
  function handleReactMessage(th, msg, emoji) { return window.ThreadsBroadcast ? window.ThreadsBroadcast.handleReactMessage(th, msg, emoji) : null; }
  function handleShareBroadcastPost(th, msg) { return window.ThreadsBroadcast ? window.ThreadsBroadcast.handleShareBroadcastPost(th, msg) : ''; }
  function toggleDiscoverChannel(th) { return window.ThreadsBroadcast ? window.ThreadsBroadcast.toggleDiscoverChannel(th) : null; }
  function closePublishChannelModal() { if (window.ThreadsBroadcast) window.ThreadsBroadcast.closePublishChannelModal(); }
  function launchStarterBroadcastChannel(wedge) { return window.ThreadsBroadcast ? window.ThreadsBroadcast.launchStarterBroadcastChannel(wedge) : null; }
  function followChannelFromLiveLink(link) { return window.ThreadsBroadcast ? window.ThreadsBroadcast.followChannelFromLiveLink(link) : null; }
  function cycleDisappearTimer() { return window.ThreadsEphemeral ? window.ThreadsEphemeral.cycleDisappearTimer() : null; }
  function handleOpenViewOnce(th, msg, eph) { return window.ThreadsEphemeral ? window.ThreadsEphemeral.openViewOnce(th, msg, eph) : null; }
  function closeAndClearViewOnce() { return window.ThreadsEphemeral ? window.ThreadsEphemeral.closeAndClearViewOnce() : null; }

  async function openMyQrCard() {
    if (!window.ThreadsQrCard) return;
    try {
      const ident = await ensureIdentity();
      const fp = (ident && ident.fingerprint) || '';
      if (!fp) {
        showToast('Identity not ready yet');
        return;
      }
      const name = (ident.displayName && ident.displayName !== 'Me') ? ident.displayName : 'Threads User';
      const baseAppUrl = `${window.location.origin}${window.location.pathname}`;
      const payloadUrl = `${baseAppUrl}#contact=${encodeURIComponent(fp)}&name=${encodeURIComponent(name)}`;
      window.ThreadsQrCard.open({
        modalTitle: 'My QR Share Card',
        badgeText: 'THREADS · PUBLIC ID',
        title: name,
        subtitle: 'Scan to connect on Threads',
        payloadUrl,
        footerHint: fp,
        filenameSlug: fp,
      });
    } catch (err) {
      showToast((err && err.message) || 'Could not generate QR card');
    }
  }

  // ---------- Thread Modal ----------
  function renderTemplateGrid() {
    el.templateGrid.innerHTML = '';
    const customList = Array.isArray(state.customTemplates) ? state.customTemplates : [];
    if (customList.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'template-empty-state';
      const title = document.createElement('strong');
      title.textContent = 'No saved templates yet';
      const hint = document.createElement('span');
      hint.textContent = 'Open any thread → ⋮ → Save as Template to reuse its layout anytime.';
      empty.append(title, hint);
      el.templateGrid.appendChild(empty);
      return;
    }
    for (const tpl of customList) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'template-card';
      const selected = tpl.id === modalSelectedTemplate;
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', String(selected));
      if (selected) btn.classList.add('is-selected');

      const title = document.createElement('strong');
      title.textContent = tpl.name;
      const sub = document.createElement('span');
      sub.textContent = tpl.subtitle || '';
      btn.append(title, sub);

      const delBtn = document.createElement('span');
      delBtn.className = 'template-card-del';
      delBtn.setAttribute('role', 'button');
      delBtn.setAttribute('tabindex', '0');
      delBtn.setAttribute('aria-label', `Delete template ${tpl.name}`);
      delBtn.textContent = '×';
      delBtn.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        state.customTemplates = (state.customTemplates || []).filter((x) => x.id !== tpl.id);
        if (modalSelectedTemplate === tpl.id) {
          const nextFirst = state.customTemplates[0];
          modalSelectedTemplate = nextFirst ? nextFirst.id : 'blank';
        }
        await persistState();
        renderTemplateGrid();
      });
      btn.appendChild(delBtn);

      btn.addEventListener('click', () => {
        const prevTpl = customList.find((t) => t.id === modalSelectedTemplate);
        const currentVal = el.threadNameInput.value.trim();
        modalSelectedTemplate = tpl.id;
        modalSelectedColor = tpl.color;
        el.verifiableCheckbox.checked = Boolean(tpl.verifiable || tpl.isBroadcast);
        if (el.broadcastCheckbox) el.broadcastCheckbox.checked = Boolean(tpl.isBroadcast);
        const tplDefault = tpl.defaultTitle || tpl.name || '';
        const prevDefault = prevTpl ? (prevTpl.defaultTitle || prevTpl.name || '') : '';
        if (!currentVal || (prevTpl && currentVal === prevDefault)) {
          el.threadNameInput.value = tplDefault;
        }
        renderTemplateGrid();
        renderColorSwatches();
      });

      el.templateGrid.appendChild(btn);
    }
  }

  function applyThreadAvatar(targetEl, { avatar, avatarColor, scopeColor, title } = {}) {
    if (!targetEl) return;
    targetEl.textContent = '';
    targetEl.classList.remove('has-avatar-img', 'has-avatar-emoji', 'has-avatar-label', 'is-short', 'is-medium', 'is-long');
    const bg =
      (window.ThreadsDomain && window.ThreadsDomain.sanitizeAvatarColor && window.ThreadsDomain.sanitizeAvatarColor(avatarColor)) ||
      scopeColor ||
      '#10b981';
    targetEl.style.backgroundColor = bg;
    const clean =
      window.ThreadsDomain && window.ThreadsDomain.sanitizeThreadAvatar
        ? window.ThreadsDomain.sanitizeThreadAvatar(avatar)
        : null;
    if (clean && clean.kind === 'image') {
      const img = document.createElement('img');
      img.className = 'avatar-img';
      img.alt = '';
      img.src = clean.dataUrl;
      targetEl.appendChild(img);
      targetEl.classList.add('has-avatar-img');
    } else if (clean && clean.kind === 'emoji') {
      targetEl.textContent = clean.value;
      targetEl.classList.add('has-avatar-emoji');
    } else {
      const label = getAvatarLabel(title || '');
      const span = document.createElement('span');
      span.className = 'avatar-label-text';
      span.textContent = label;
      targetEl.appendChild(span);
      const maxWordLen = label.split(/\s+/).reduce((m, w) => Math.max(m, w.length), 0);
      targetEl.classList.add(
        'has-avatar-label',
        maxWordLen <= 5 && label.length <= 8 ? 'is-short' : maxWordLen <= 8 && label.length <= 14 ? 'is-medium' : 'is-long'
      );
    }
  }

  function compressAvatarImageFile(file) {
    return new Promise((resolve, reject) => {
      if (!file || !String(file.type || '').startsWith('image/')) {
        reject(new Error('Please choose an image file.'));
        return;
      }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
          const sx = Math.max(0, ((img.naturalWidth || img.width) - side) / 2);
          const sy = Math.max(0, ((img.naturalHeight || img.height) - side) / 2);
          const canvas = document.createElement('canvas');
          canvas.width = 128;
          canvas.height = 128;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, sx, sy, side, side, 0, 0, 128, 128);
          let dataUrl = canvas.toDataURL('image/webp', 0.82);
          if (!dataUrl.startsWith('data:image/webp') || dataUrl.length > 70000) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          }
          if (dataUrl.length > 80000) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.62);
          }
          if (dataUrl.length > 80000) {
            throw new Error('Image is too large for an avatar. Try a simpler photo.');
          }
          resolve({ kind: 'image', dataUrl });
        } catch (err) {
          reject(err);
        } finally {
          URL.revokeObjectURL(url);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Could not read that image.'));
      };
      img.src = url;
    });
  }

  function renderAvatarPreview() {
    if (!el.threadAvatarPreview) return;
    applyThreadAvatar(el.threadAvatarPreview, {
      avatar: modalAvatar,
      avatarColor: modalAvatarColor,
      scopeColor: modalAvatarScopeColor,
      title: (el.threadNameInput && el.threadNameInput.value.trim()) || 'T',
    });
    if (el.threadAvatarResetBtn) {
      el.threadAvatarResetBtn.hidden = !modalAvatar && !modalAvatarColor;
    }
  }

  function renderAvatarPresets() {
    if (!el.avatarEmojiPresets) return;
    el.avatarEmojiPresets.innerHTML = '';
    const activeEmoji = modalAvatar && modalAvatar.kind === 'emoji' ? modalAvatar.value : '';
    for (const emoji of AVATAR_EMOJI_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'avatar-emoji-btn';
      btn.textContent = emoji;
      btn.setAttribute('aria-label', `Use icon ${emoji}`);
      const selected = emoji === activeEmoji;
      btn.setAttribute('aria-pressed', String(selected));
      if (selected) btn.classList.add('is-selected');
      btn.addEventListener('click', () => {
        if (modalAvatar && modalAvatar.kind === 'emoji' && modalAvatar.value === emoji) {
          modalAvatar = null;
          if (el.threadAvatarEmojiInput) el.threadAvatarEmojiInput.value = '';
        } else {
          modalAvatar = { kind: 'emoji', value: emoji };
          if (el.threadAvatarEmojiInput) el.threadAvatarEmojiInput.value = emoji;
        }
        renderAvatarPresets();
        renderAvatarPreview();
      });
      el.avatarEmojiPresets.appendChild(btn);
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
      const selected = color.toLowerCase() === (modalAvatarColor || '').toLowerCase();
      btn.setAttribute('aria-checked', String(selected));
      btn.setAttribute('aria-label', `Color ${color}`);
      if (selected) btn.classList.add('is-selected');
      btn.addEventListener('click', () => {
        if (selected) {
          modalAvatarColor = null;
        } else {
          modalAvatarColor = color;
          modalSelectedColor = color;
        }
        renderColorSwatches();
        renderAvatarPreview();
      });
      el.colorSwatches.appendChild(btn);
    }
  }

  function openModal(mode, { showTemplates = false, broadcast = false, classroom = false, donation = false } = {}) {
    closeDropdowns();
    modalMode = mode;
    if (el.threadAvatarFile) el.threadAvatarFile.value = '';
    if (mode === 'rename') {
      const thread = getActiveThread();
      if (!thread) return;
      el.modalTitle.textContent = t('modalRenameThread');
      el.modalSubmitBtn.textContent = t('save');
      el.threadNameInput.value = getThreadDisplayTitle(thread);
      modalSelectedColor = thread.color || COLORS[0];
      modalAvatar = thread.avatar ? { ...thread.avatar } : null;
      modalAvatarColor = thread.avatarColor || null;
      modalAvatarScopeColor = getThreadScopeInfo(thread).color;
      if (el.threadAvatarEmojiInput) {
        el.threadAvatarEmojiInput.value = modalAvatar && modalAvatar.kind === 'emoji' ? modalAvatar.value : '';
      }
      if (el.avatarPickerGroup) el.avatarPickerGroup.hidden = false;
      if (el.colorPickerGroup) el.colorPickerGroup.hidden = false;
      el.templatePickerGroup.hidden = true;
      el.verifiableToggleWrap.hidden = true;
      if (el.broadcastToggleWrap) el.broadcastToggleWrap.hidden = true;
    } else {
      el.modalTitle.textContent = classroom
        ? 'New Course Pack'
        : donation
          ? 'Start a Donation Fund'
          : broadcast
            ? 'New Broadcast Channel'
            : showTemplates
              ? 'My Templates'
              : t('modalNewThread');
      el.modalSubmitBtn.textContent = t('create');
      modalAvatar = null;
      modalAvatarColor = null;
      modalAvatarScopeColor = broadcast ? '#f59e0b' : '#10b981';
      if (el.threadAvatarEmojiInput) el.threadAvatarEmojiInput.value = '';
      if (el.avatarPickerGroup) el.avatarPickerGroup.hidden = Boolean(classroom);
      if (el.colorPickerGroup) el.colorPickerGroup.hidden = Boolean(classroom);
      if (classroom) {
        modalSelectedTemplate = 'classroom_pack';
        el.threadNameInput.value = 'Course 101';
        modalSelectedColor = '#2563eb';
        el.verifiableCheckbox.checked = true;
        if (el.broadcastCheckbox) el.broadcastCheckbox.checked = false;
      } else if (donation) {
        modalSelectedTemplate = 'donation';
        el.threadNameInput.value = 'Community Relief Fund';
        modalSelectedColor = '#10b981';
        el.verifiableCheckbox.checked = true;
        if (el.broadcastCheckbox) el.broadcastCheckbox.checked = false;
      } else if (showTemplates) {
        const firstCustom = Array.isArray(state.customTemplates) && state.customTemplates[0];
        modalSelectedTemplate = firstCustom ? firstCustom.id : 'blank';
        const defaultTpl = firstCustom || null;
        el.threadNameInput.value = defaultTpl ? (defaultTpl.defaultTitle || defaultTpl.name || '') : '';
        modalSelectedColor = (defaultTpl && defaultTpl.color) || COLORS[0];
        el.verifiableCheckbox.checked = Boolean(defaultTpl && (defaultTpl.verifiable || defaultTpl.isBroadcast));
        if (el.broadcastCheckbox) el.broadcastCheckbox.checked = Boolean(defaultTpl && defaultTpl.isBroadcast);
      } else {
        el.threadNameInput.value = '';
        modalSelectedTemplate = 'blank';
        modalSelectedColor = broadcast ? '#f59e0b' : COLORS[state.threads.length % COLORS.length];
        el.verifiableCheckbox.checked = Boolean(broadcast);
        if (el.broadcastCheckbox) el.broadcastCheckbox.checked = Boolean(broadcast);
      }
      el.templatePickerGroup.hidden = !showTemplates;
      el.verifiableToggleWrap.hidden = Boolean(classroom);
      if (el.broadcastToggleWrap) el.broadcastToggleWrap.hidden = Boolean(classroom || donation);
      if (showTemplates) renderTemplateGrid();
    }
    renderAvatarPresets();
    renderColorSwatches();
    renderAvatarPreview();
    window.ThreadsUI.openDialog(el.modalBackdrop);
    requestAnimationFrame(() => {
      el.threadNameInput.focus();
      el.threadNameInput.select();
    });
  }

  function closeModal() {
    window.ThreadsUI.closeDialog(el.modalBackdrop);
  }

  function handleModalSubmit(e) {
    e.preventDefault();
    const name = el.threadNameInput.value.trim();
    if (!name) return;

    if (modalMode === 'rename') {
      renameActiveThread(name, modalSelectedColor, {
        avatar: modalAvatar,
        avatarColor: modalAvatarColor,
      });
    } else {
      const tpl = getAllTemplates().find((t) => t.id === modalSelectedTemplate) || null;
      if (tpl && tpl.isClassroomPack && window.ThreadsClassroom) {
        closeModal();
        requireNamedIdentity(async () => {
          await window.ThreadsClassroom.createClassroomPack(name, modalSelectedColor);
        });
        return;
      }
      const isBroadcast = Boolean((el.broadcastCheckbox && el.broadcastCheckbox.checked) || (tpl && tpl.isBroadcast));
      const isVerifiable = Boolean(el.verifiableCheckbox.checked || isBroadcast);
      const chosenAvatar = modalAvatar;
      const chosenAvatarColor = modalAvatarColor;
      closeModal();
      if (isVerifiable) {
        requireNamedIdentity(async () => {
          await createThread(name, modalSelectedColor, true, tpl, '', {
            isBroadcast,
            avatar: chosenAvatar,
            avatarColor: chosenAvatarColor,
          });
        });
      } else {
        createThread(name, modalSelectedColor, false, tpl, '', {
          isBroadcast: false,
          avatar: chosenAvatar,
          avatarColor: chosenAvatarColor,
        });
      }
      return;
    }
    closeModal();
  }

  let activeContextThreadId = null;
  let multiSelectMode = false;
  const selectedThreadIds = new Set();

  function getSelectedThreads() {
    const valid = [];
    for (const id of Array.from(selectedThreadIds)) {
      const th = (state.threads || []).find((t) => t && !t.isStudyThread && t.id === id);
      if (th) valid.push(th);
      else selectedThreadIds.delete(id);
    }
    return valid;
  }

  function updateBulkThreadBar() {
    const bar = document.getElementById('bulk-thread-bar');
    const countEl = document.getElementById('bulk-thread-count');
    const muteBtn = document.getElementById('bulk-mute-btn');
    const selected = getSelectedThreads();
    if (!multiSelectMode || selected.length === 0) {
      multiSelectMode = false;
      selectedThreadIds.clear();
      if (el.threadList) {
        el.threadList.classList.remove('is-multi-select');
        el.threadList.querySelectorAll('.thread-item.is-multi-selected').forEach((n) => n.classList.remove('is-multi-selected'));
      }
      if (bar) bar.hidden = true;
      return;
    }
    if (el.threadList) {
      el.threadList.classList.add('is-multi-select');
      el.threadList.querySelectorAll('.thread-item').forEach((n) => {
        const isSel = selectedThreadIds.has(n.dataset.threadId);
        n.classList.toggle('is-multi-selected', isSel);
      });
    }
    if (countEl) countEl.textContent = `${selected.length} selected`;
    if (muteBtn) muteBtn.textContent = selected.every((t) => Boolean(t.muted)) ? '🔔 Unmute' : '🔕 Mute';
    if (bar) bar.hidden = false;
  }

  function enterMultiSelect(initialThreadId = null) {
    multiSelectMode = true;
    if (initialThreadId) selectedThreadIds.add(initialThreadId);
    updateBulkThreadBar();
  }

  function toggleMultiSelectThread(threadId) {
    if (!threadId) return;
    if (selectedThreadIds.has(threadId)) selectedThreadIds.delete(threadId);
    else selectedThreadIds.add(threadId);
    if (selectedThreadIds.size === 0) multiSelectMode = false;
    updateBulkThreadBar();
  }

  function exitMultiSelect() {
    multiSelectMode = false;
    selectedThreadIds.clear();
    updateBulkThreadBar();
  }

  function openThreadItemContextMenu(thread, pos = {}, anchorEl = null) {
    const menu = el.threadItemMenu || document.getElementById('thread-item-menu');
    if (!thread || !menu) return;
    closeDropdowns();
    activeContextThreadId = thread.id;
    const titleEl = document.getElementById('thread-item-menu-title');
    if (titleEl) titleEl.textContent = getThreadDisplayTitle(thread);
    const muteBtn = document.getElementById('thread-ctx-mute-btn');
    if (muteBtn) muteBtn.textContent = thread.muted ? '🔔 Unmute notifications' : '🔕 Mute notifications';
    const renBtn = document.getElementById('thread-ctx-rename-btn');
    if (renBtn) renBtn.hidden = Boolean(thread.verifiable && !thread.isContact);
    if (menu.showPopover && (!menu.matches || !menu.matches(':popover-open'))) {
      menu.showPopover();
    }
    const rect = anchorEl && anchorEl.getBoundingClientRect ? anchorEl.getBoundingClientRect() : null;
    const rawX = Number.isFinite(pos.clientX) && pos.clientX > 0 ? pos.clientX : (rect ? rect.right + 6 : 80);
    const rawY = Number.isFinite(pos.clientY) && pos.clientY > 0 ? pos.clientY : (rect ? rect.top : 80);
    const menuW = menu.offsetWidth || 210;
    const menuH = menu.offsetHeight || 220;
    const clampedX = Math.max(8, Math.min(rawX, window.innerWidth - menuW - 8));
    const clampedY = Math.max(8, Math.min(rawY, window.innerHeight - menuH - 8));
    menu.style.left = `${clampedX}px`;
    menu.style.top = `${clampedY}px`;
  }

  // ---------- Dropdowns (native Popover API) ----------
  function closeDropdowns() {
    for (const m of [el.dataMenu, el.threadMenu, el.threadItemMenu]) {
      if (m && m.matches && m.matches(':popover-open') && m.hidePopover) {
        m.hidePopover();
      }
    }
  }

  async function startFromTemplate(templateId, draftLang = '') {
    const tpl = THREAD_TEMPLATES.find((x) => x.id === templateId);
    if (!tpl) return;
    await createThread(tpl.defaultTitle || tOr(`tpl_${tpl.id}_name`, tpl.name), tpl.color, tpl.verifiable, tpl, draftLang);
  }

  // ---------- Events ----------
  function bindEvents() {
    el.newThreadBtn.addEventListener('click', createInstantPrivateThread);

    document.addEventListener('pointerdown', (ev) => {
      const menu = el.threadItemMenu || document.getElementById('thread-item-menu');
      if (menu && menu.matches && menu.matches(':popover-open') && !(ev.target && ev.target.closest && ev.target.closest('#thread-item-menu'))) {
        if (menu.hidePopover) menu.hidePopover();
      }
    }, true);
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        const menu = el.threadItemMenu || document.getElementById('thread-item-menu');
        if (menu && menu.matches && menu.matches(':popover-open') && menu.hidePopover) {
          menu.hidePopover();
        }
      }
    });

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
          if (Array.isArray(thread.removedMemberFps)) {
            const reInvited = new Set(fps);
            thread.removedMemberFps = thread.removedMemberFps.filter((fp) => !reInvited.has(normalizeFp(fp)));
          }
          if (Array.isArray(thread.deliveredMemberFps)) {
            const reInvited = new Set(fps);
            thread.deliveredMemberFps = thread.deliveredMemberFps.filter((fp) => !reInvited.has(normalizeFp(fp)));
          }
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
        activateRelayNetworking();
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
        tagActiveWorkspace(thread);
        state.threads.unshift(thread);
        if (el.addContactDialog) el.addContactDialog.close();
        await persistState();
        selectThread(thread.id);
        showToast(`✓ Contact "${name}" added`);
      });
    }
    const aiGuideDialog = document.getElementById('ai-contact-guide-dialog');
    const aiGuideCodeEl = document.getElementById('ai-guide-prompt-code');
    const aiGuideBtn = document.getElementById('ai-contact-guide-btn');
    const aiContactInlineLink = document.getElementById('contact-ai-guide-link');
    const aiGuideCopyBtn = document.getElementById('ai-guide-copy-prompt-btn');
    const aiGuideCloseBtn = document.getElementById('ai-guide-close-btn');
    const aiGuideOpenContactBtn = document.getElementById('ai-guide-open-contact-btn');
    let lastAiPairPrompt = '';
    const openAiContactGuide = async () => {
      if (!aiGuideDialog) return;
      const ident = await ensureIdentity().catch(() => null);
      const ownerName = ident && ident.nameConfirmed && ident.displayName ? ident.displayName : '';
      const ownerFp = ident && ident.fingerprint ? ident.fingerprint : '';
      const siteUrl = `${window.location.origin}${window.location.pathname}`;
      lastAiPairPrompt = window.ThreadsDomain && window.ThreadsDomain.buildAiAssistantPairPrompt
        ? window.ThreadsDomain.buildAiAssistantPairPrompt({ ownerName, ownerFp, siteUrl })
        : '';
      if (aiGuideCodeEl) aiGuideCodeEl.textContent = lastAiPairPrompt;
      aiGuideDialog.showModal();
    };
    if (aiGuideBtn) aiGuideBtn.addEventListener('click', openAiContactGuide);
    if (aiContactInlineLink) {
      aiContactInlineLink.addEventListener('click', () => {
        if (el.addContactDialog && el.addContactDialog.open) el.addContactDialog.close();
        openAiContactGuide();
      });
    }
    if (aiGuideCopyBtn) {
      aiGuideCopyBtn.addEventListener('click', () => {
        if (!lastAiPairPrompt) return;
        copyMessage(lastAiPairPrompt);
        showToast('✓ AI assistant setup prompt copied');
      });
    }
    if (aiGuideCloseBtn && aiGuideDialog) {
      aiGuideCloseBtn.addEventListener('click', () => aiGuideDialog.close());
    }
    if (aiGuideOpenContactBtn && aiGuideDialog) {
      aiGuideOpenContactBtn.addEventListener('click', () => {
        aiGuideDialog.close();
        openAddContactDialog();
      });
    }
    // Support / Feedback / Apply-to-Become-Voucher controller
    window.ThreadsSupport.init({
      el,
      getState: () => state,
      getActiveThreadTab: () => activeThreadTab,
      getAppBuildVersion: () => APP_BUILD_VERSION,
      getRecentJsErrors: () => recentJsErrors,
      maxCapturedJsErrors: MAX_CAPTURED_JS_ERRORS,
      devFeedbackFallbackFp: DEV_FEEDBACK_FALLBACK_FP,
      devFeedbackName: DEV_FEEDBACK_NAME,
      getEffectiveRelayUrl,
      ensureIdentity,
      persistState,
      selectThread,
      deliverContactInvite,
      showToast,
      copyMessage,
    });
    if (el.vouchersPickerCloseBtn && el.vouchersPickerDialog) {
      el.vouchersPickerCloseBtn.addEventListener('click', () => el.vouchersPickerDialog.close());
    }
    if (el.blockedContactsCloseBtn && el.blockedContactsDialog) {
      el.blockedContactsCloseBtn.addEventListener('click', () => el.blockedContactsDialog.close());
    }
    if (el.blockedUnblockBtn) {
      el.blockedUnblockBtn.addEventListener('click', () => toggleBlockActiveContact());
    }
    if (window.ThreadsFund) {
      window.ThreadsFund.init({
        getContainer: () => el.mediaTabContent,
        onQuickLedger: (dir) => {
          activeThreadTab = 'messages';
          renderActiveThread({ scrollToBottom: true });
          setComposerKind('ledger');
          setLedgerDirection(dir);
          if (el.ledgerRef) {
            el.ledgerRef.value = dir === 'in' ? window.ThreadsChain.generateRefCode() : '';
          }
          if (el.ledgerAmount) el.ledgerAmount.focus();
        },
        onRerender: (th) => renderMediaTab(th, 'ledger'),
        persistState,
        syncPushThread,
        ensureIdentity,
        getThreadDisplayTitle,
        handleOpenCertificate,
        copyMessage,
        jumpToMessage,
        formatDateLabel,
        formatTime,
        trackObjectUrl: (url) => renderedObjectUrls.add(url),
        openLightbox,
        showToast,
      });
    }
    if (window.ThreadsBackup) {
      window.ThreadsBackup.init({
        getState: () => state,
        getColors: () => COLORS,
        createId,
        normalizeFp,
        getBlockedContacts,
        ensureIdentity,
        setIdentity: (ident) => {
          signingIdentity = ident;
          engine.resetPubKeyRegistration();
          registerMyPubKey(ident);
          if (el.menuPublicIdLabel) {
            el.menuPublicIdLabel.textContent = ident.fingerprint;
          }
        },
        getEffectiveRelayUrl,
        downloadFile,
        copyMessage,
        cancelEdit,
        clearPendingAttachments,
        persistState,
        restartSyncPolling,
        render,
        showToast,
        performEraseAllData,
      });
    }
    if (el.vouchersCopyInviteBtn && el.vouchersPickerDialog) {
      el.vouchersCopyInviteBtn.addEventListener('click', () => {
        el.vouchersPickerDialog.close();
        handleInviteVoucher();
      });
    }

    const setRailSearchOpen = (open) => {
      if (!el.searchWrap || !el.railSearchBtn) return;
      el.searchWrap.classList.toggle('is-open', Boolean(open));
      el.railSearchBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open && el.threadSearch) {
        el.threadSearch.focus();
        el.threadSearch.select();
      }
    };

    if (el.railSearchBtn) {
      el.railSearchBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const next = !(el.searchWrap && el.searchWrap.classList.contains('is-open'));
        setRailSearchOpen(next);
      });
    }

    document.addEventListener('click', (e) => {
      if (el.searchWrap && el.searchWrap.classList.contains('is-open') && !el.searchWrap.contains(e.target)) {
        setRailSearchOpen(false);
      }
    });

    el.threadSearch.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderThreadList();
    });

    const folderTabs = document.getElementById('sidebar-folder-tabs');
    if (folderTabs) {
      folderTabs.addEventListener('click', (ev) => {
        const pill = ev.target.closest('.sidebar-folder-pill');
        if (!pill || !pill.dataset.folder) return;
        activeSidebarFolder = pill.dataset.folder;
        folderTabs.querySelectorAll('.sidebar-folder-pill').forEach((b) => {
          const active = b === pill;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        renderThreadList();
      });
    }
    const replyCancelBtn = document.getElementById('composer-reply-cancel');
    if (replyCancelBtn) {
      replyCancelBtn.addEventListener('click', clearReplyTo);
    }

    el.threadSearch.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (el.searchWrap && el.searchWrap.classList.contains('is-open')) {
          e.preventDefault();
          e.stopPropagation();
          setRailSearchOpen(false);
        }
      } else if (e.key === 'Enter' && searchQuery.trim()) {
        const first = getSortedFilteredThreads()[0];
        if (first) {
          e.preventDefault();
          selectThread(first.id);
          setRailSearchOpen(false);
        }
      }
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
      // Desktop: open node in right-side Docs pane; Mobile: open full-screen Chapter Focus Mode
      const hasSel = Boolean(window.getSelection && String(window.getSelection()).trim().length > 0);
      if (
        !hasSel &&
        !e.target.closest('a, button, audio, video, input, textarea, label, summary, .md-quiz, .md-miniapp-card, .md-embed-card, .md-code-cell, .study-layer-wrap, .study-hl, .study-note-panel, .study-hl-bar, .docs-node-menu')
      ) {
        const bubble = e.target.closest('.message-bubble');
        const row = bubble && bubble.closest('.message-row');
        const thread = getActiveThread();
        if (row && row.dataset.messageId && thread) {
          if (window.innerWidth >= 1025) {
            flushReadingPos();
            window.ThreadsSplitEditor.setSplitNode(row.dataset.messageId, { isNewDraft: false, preview: true });
            renderSplitEditorPane(thread);
          } else if (e.target.closest('.message-meta') && window.ThreadsSplitEditor.openMobileChapter) {
            window.ThreadsSplitEditor.openMobileChapter(row.dataset.messageId, thread);
          }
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
        window.ThreadsSplitEditor.setSplitNode(null, { isNewDraft: true, preview: false });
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

    if (el.studyFilterSelect) {
      el.studyFilterSelect.addEventListener('change', () => {
        const thread = getActiveThread();
        if (!thread || !window.ThreadsStudyLayer) return;
        studyFilter = el.studyFilterSelect.value || 'all';
        updateStudyFilterBar(thread);
        renderMessages(thread, { scrollToBottom: false });
      });
    }
    if (el.studyFilterClear) {
      el.studyFilterClear.addEventListener('click', () => {
        const thread = getActiveThread();
        if (!thread || !window.ThreadsStudyLayer) return;
        studyFilter = 'all';
        updateStudyFilterBar(thread);
        renderMessages(thread, { scrollToBottom: false });
      });
    }

    el.backBtn.addEventListener('click', () => {
      filterStarredOnly = false;
      activeTagFilter = '';
      studyFilter = 'all';
      if (window.ThreadsStudyLayer && window.ThreadsStudyLayer.hideToolbar) {
        window.ThreadsStudyLayer.hideToolbar();
      }
      closeThreadFind();
      saveActiveChapterState(null, null, false);
      closeSplitEditorPane();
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

    if (el.threadMembersBtn) {
      el.threadMembersBtn.addEventListener('click', openCollabDialog);
    }
    if (el.threadFindBtn) {
      el.threadFindBtn.addEventListener('click', () => {
        toggleThreadFind({ defaultScope: isSplitPaneVisible() ? 'chapter' : 'all' });
      });
    }
    if (el.threadFindInput) {
      el.threadFindInput.addEventListener('input', () => {
        threadFindQuery = el.threadFindInput.value || '';
        if (threadFindInputTimer) clearTimeout(threadFindInputTimer);
        threadFindInputTimer = setTimeout(() => {
          threadFindInputTimer = null;
          applyThreadFind({ jumpTo: 'auto' });
        }, 60);
      });
      el.threadFindInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          threadFindQuery = el.threadFindInput.value || '';
          if (threadFindInputTimer) {
            clearTimeout(threadFindInputTimer);
            threadFindInputTimer = null;
            applyThreadFind({ jumpTo: 'auto' });
          } else {
            stepThreadFind(e.shiftKey ? -1 : 1);
          }
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeThreadFind();
        }
      });
    }
    if (el.threadFindScopeChapter) {
      el.threadFindScopeChapter.addEventListener('click', () => {
        threadFindScope = 'chapter';
        applyThreadFind({ jumpTo: 'auto' });
      });
    }
    if (el.threadFindScopeAll) {
      el.threadFindScopeAll.addEventListener('click', () => {
        threadFindScope = 'all';
        applyThreadFind({ jumpTo: 'auto' });
      });
    }
    if (el.threadFindPrev) {
      el.threadFindPrev.addEventListener('click', () => stepThreadFind(-1));
    }
    if (el.threadFindNext) {
      el.threadFindNext.addEventListener('click', () => stepThreadFind(1));
    }
    if (el.threadFindClose) {
      el.threadFindClose.addEventListener('click', closeThreadFind);
    }
    if (el.mobileStudyBtn) {
      el.mobileStudyBtn.addEventListener('click', () => {
        if (window.ThreadsStudyLayer && window.ThreadsStudyLayer.toggleNotebook) {
          window.ThreadsStudyLayer.toggleNotebook(getActiveThread());
        }
      });
    }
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

    // Dropdown toggles (handled natively via popovertarget; refresh lazy labels on open)
    if (window.ThreadsWorkspaceController) window.ThreadsWorkspaceController.bindEvents();
    if (el.dataMenu) {
      el.dataMenu.addEventListener('beforetoggle', (e) => {
        if (e.newState !== 'open') return;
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
    }

    el.dataMenu.addEventListener('click', (e) => {
      const item = e.target.closest('[data-action]');
      if (!item) return;
      closeDropdowns();
      const action = item.dataset.action;
      if (action === 'make-announcement' && el.announceMenu && el.announceMenu.showPopover) {
        el.announceMenu.showPopover();
      }
      if (action === 'new-broadcast-channel') openModal('create', { broadcast: true });
      if (action === 'new-classroom-pack') openModal('create', { classroom: true });
      if (action === 'new-cluster') openCreateWorkspaceDialog();
      if (action === 'manage-packs' && window.ThreadsClassroom && window.ThreadsClassroom.openManageWorkspaceModal) {
        window.ThreadsClassroom.openManageWorkspaceModal('import');
      }
      if (action === 'new-donation-fund') openModal('create', { donation: true });
      if (action === 'open-templates') openModal('create', { showTemplates: true });
      if (action === 'open-my-qr-card') {
        activateRelayNetworking();
        openMyQrCard();
      }
      if (action === 'lock-now') lockAppNow();
      if (action === 'security-settings') openSecurityModal();
      if (action === 'toggle-push' && isFeature('push') && window.ThreadsPush) {
        window.ThreadsPush.getPushStatus().then(async (st) => {
          if (st.enabled) await window.ThreadsPush.disablePushNotifications();
          else {
            activateRelayNetworking();
            await window.ThreadsPush.enablePushNotifications();
          }
          const next = await window.ThreadsPush.getPushStatus();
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
        activateRelayNetworking();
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
        if (window.ThreadsUI.isDialogOpen(el.modalBackdrop)) renderTemplateGrid();
      }
      if (action === 'toggle-theme') toggleTheme();
      if (action === 'manage-data' && window.ThreadsBackup) window.ThreadsBackup.openManageDataDialog('backup');
    });

    el.chatTitle.addEventListener('click', startInlineThreadRename);
    el.chatTitle.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        startInlineThreadRename();
      }
    });

    el.threadMenu.addEventListener('click', (e) => {
      const item = e.target.closest('[data-action]');
      if (!item) return;
      closeDropdowns();
      const action = item.dataset.action;
      if (action === 'add-collab') openCollabDialog();
      if (action === 'toggle-mute-thread') toggleMuteActiveThread();
      if (action === 'cycle-disappear-timer') cycleDisappearTimer();
      if (action === 'rename-thread') openModal('rename');
      if (action === 'share-broadcast-link') shareBroadcastLink(getActiveThread());
      if (action === 'open-broadcast-qr') openBroadcastQrCard(getActiveThread());
      if (action === 'toggle-discover-channel') toggleDiscoverChannel(getActiveThread());
      if (action === 'move-thread-workspace') openMoveWorkspaceDialog(getActiveThread());
      if (action === 'open-study-schedule' && window.ThreadsScheduleController && window.ThreadsScheduleController.openScheduleModal) {
        const th = getActiveThread();
        if (th) {
          const wsId =
            window.ThreadsDomain && window.ThreadsDomain.getThreadWorkspaceId
              ? window.ThreadsDomain.getThreadWorkspaceId(th, getWorkspaces())
              : (th.workspaceId || state.activeWorkspaceId || 'personal');
          window.ThreadsScheduleController.openScheduleModal(wsId, { isOnboarding: false });
        }
      }
      if (action === 'save-template') openSaveTemplateModal();
      if (action === 'import-md-nodes' && el.importMdNodesInput) el.importMdNodesInput.click();
      if (action === 'export-thread') exportActiveThreadMarkdown();
      if (action === 'export-html') handleEasyShareHtml();
      if (action === 'pass-thread') handlePassSignedThread();
      if (action === 'pdf-report') handleOpenCertificate();
      if (action === 'toggle-block-contact') toggleBlockActiveContact();
      if (action === 'leave-thread') leaveGroupThread(getActiveThread());
      if (action === 'delete-thread') deleteActiveThread();
    });

    if (el.threadItemMenu) {
      el.threadItemMenu.addEventListener('click', async (e) => {
        const item = e.target.closest('[data-ctx-action]');
        if (!item) return;
        const action = item.dataset.ctxAction;
        const tid = activeContextThreadId;
        closeDropdowns();
        if (!tid) return;
        const target = (state.threads || []).find((t) => t && t.id === tid);
        if (!target) return;
        if (action === 'select-threads') {
          enterMultiSelect(target.id);
        } else if (action === 'move-cluster') {
          openMoveWorkspaceDialog(target);
        } else if (action === 'toggle-mute') {
          const res = await engine.toggleMuteThread(target.id);
          if (res) {
            syncMutedChannelsToPushCache();
            updateDocumentTitleUnread();
            renderThreadList();
            if (state.activeThreadId === target.id) renderActiveThread();
            showToast(res.muted ? '🔕 Notifications muted for this thread' : '🔔 Notifications unmuted for this thread');
          }
        } else if (action === 'rename') {
          const next = window.prompt('Rename thread:', getThreadDisplayTitle(target));
          if (next && next.trim() && next.trim() !== target.title) {
            await engine.renameThread(target.id, { title: next.trim() });
            render();
            showToast('✓ Thread renamed');
          }
        } else if (action === 'all-options') {
          selectThread(target.id);
          requestAnimationFrame(() => {
            if (el.threadMenu && el.threadMenu.showPopover) el.threadMenu.showPopover();
          });
        }
      });
    }

    const bulkMoveBtn = document.getElementById('bulk-move-cluster-btn');
    const bulkMuteBtn = document.getElementById('bulk-mute-btn');
    const bulkCancelBtn = document.getElementById('bulk-cancel-btn');
    if (bulkMoveBtn) {
      bulkMoveBtn.addEventListener('click', () => {
        const selected = getSelectedThreads();
        if (selected.length === 0) return;
        openMoveWorkspaceDialog(selected, { onMoved: () => exitMultiSelect() });
      });
    }
    if (bulkMuteBtn) {
      bulkMuteBtn.addEventListener('click', async () => {
        const selected = getSelectedThreads();
        if (selected.length === 0) return;
        const shouldMute = !selected.every((t) => Boolean(t.muted));
        for (const t of selected) {
          if (Boolean(t.muted) !== shouldMute) await engine.toggleMuteThread(t.id);
        }
        syncMutedChannelsToPushCache();
        updateDocumentTitleUnread();
        exitMultiSelect();
        render();
        showToast(shouldMute ? `🔕 Muted ${selected.length} threads` : `🔔 Unmuted ${selected.length} threads`);
      });
    }
    if (bulkCancelBtn) {
      bulkCancelBtn.addEventListener('click', exitMultiSelect);
    }
    document.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape') return;
      if (document.querySelector('dialog[open]')) return;
      if (multiSelectMode) {
        exitMultiSelect();
        return;
      }
      if (
        !document.querySelector(':popover-open') &&
        window.ThreadsSplitEditor &&
        window.ThreadsSplitEditor.isMobileChapterMode &&
        window.ThreadsSplitEditor.isMobileChapterMode()
      ) {
        window.ThreadsSplitEditor.exitMobileChapter(getActiveThread());
      }
    });

    el.importFileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (window.ThreadsBackup) window.ThreadsBackup.importAllData(file);
      e.target.value = '';
    });

    el.importVthreadInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      handleImportSignedThread(file);
      e.target.value = '';
    });

    if (el.importMdNodesInput) {
      el.importMdNodesInput.addEventListener('change', (e) => {
        importMarkdownFilesAsNodes(e.target.files);
        e.target.value = '';
      });
    }

    // Verifiable Chain Menu Items inside Thread More (⋮)
    el.chainStatusPill.addEventListener('click', () => {
      closeDropdowns();
      el.techDetailsBox.hidden = !el.techDetailsBox.hidden;
      syncChainBarVisibility();
    });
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
    el.anchorBtcBtn.addEventListener('click', handleAnchorBitcoin);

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

    // Attachments & Voice
    el.attachBtn.addEventListener('click', () => el.attachFileInput.click());
    el.attachFileInput.addEventListener('change', (e) => {
      handleComposerFiles(e.target.files);
      e.target.value = '';
    });
    if (el.cameraBtn && el.cameraFileInput) {
      el.cameraBtn.addEventListener('click', () => el.cameraFileInput.click());
      el.cameraFileInput.addEventListener('change', (e) => {
        handleComposerFiles(e.target.files);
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

    el.messageInput.addEventListener('paste', (e) => {
      const cd = e.clipboardData;
      if (!cd) return;
      const itemFiles = cd.items
        ? Array.from(cd.items)
            .filter((it) => it && it.kind === 'file')
            .map((it) => it.getAsFile())
            .filter(Boolean)
        : [];
      const pastedFiles = itemFiles.length > 0 ? itemFiles : (cd.files ? Array.from(cd.files).filter(Boolean) : []);
      if (pastedFiles.length > 0) {
        e.preventDefault();
        handleComposerFiles(pastedFiles, { toastText: '✓ Pasted as Markdown' });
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

    el.chatPane.addEventListener('drop', async (e) => {
      e.preventDefault();
      dragDepth = 0;
      el.dropOverlay.hidden = true;
      const dt = e.dataTransfer;
      if (!dt) return;
      // Check for dropped directories (webkitGetAsEntry) first
      const dirEntries = [];
      if (dt.items && dt.items.length > 0) {
        for (const item of Array.from(dt.items)) {
          const entry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;
          if (entry && entry.isDirectory) dirEntries.push(entry);
        }
      }
      if (dirEntries.length > 0) {
        const collected = [];
        for (const dir of dirEntries) {
          collected.push(...await readEntryRecursively(dir, ''));
        }
        if (collected.length > 0) {
          await importRawArchiveEntries(collected, {
            fallbackTitle: dirEntries.length === 1 ? dirEntries[0].name : 'Imported Folder',
            fileName: dirEntries.length === 1 ? dirEntries[0].name : 'dropped folders',
          });
        }
        return;
      }
      if (dt.files && dt.files.length > 0) {
        const droppedFiles = Array.from(dt.files);
        const importableFiles = droppedFiles.filter((f) => isMarkdownNodeFile(f) || isZipFile(f));
        const otherFiles = droppedFiles.filter((f) => !isMarkdownNodeFile(f) && !isZipFile(f));
        if (importableFiles.length > 0) importMarkdownFilesAsNodes(importableFiles);
        if (otherFiles.length > 0) handleComposerFiles(otherFiles);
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
        id: 'other',
        name: 'Other',
        nameAr: 'أخرى',
        sub: 'Clubs, study groups, events & notices',
        subAr: 'أندية ومجموعات دراسية وفعاليات وإعلانات',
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
      updateComposerInlineMediaBar();
      if (composerPreviewOn) {
        clearTimeout(previewRenderTimer);
        previewRenderTimer = setTimeout(renderComposerPreview, 250);
      }
    });
    el.messageInput.addEventListener('keyup', updateComposerInlineMediaBar);
    el.messageInput.addEventListener('click', updateComposerInlineMediaBar);
    el.messageInput.addEventListener('focus', updateComposerInlineMediaBar);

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
    if (el.chatAvatar) {
      el.chatAvatar.addEventListener('click', () => {
        if (getActiveThread()) openModal('rename');
      });
    }
    if (el.threadNameInput) {
      el.threadNameInput.addEventListener('input', () => {
        if (!modalAvatar) renderAvatarPreview();
      });
    }
    if (el.threadAvatarEmojiInput) {
      el.threadAvatarEmojiInput.addEventListener('input', (e) => {
        const val = String(e.target.value || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 8);
        modalAvatar = val ? { kind: 'emoji', value: val } : null;
        renderAvatarPresets();
        renderAvatarPreview();
      });
    }
    if (el.threadAvatarUploadBtn && el.threadAvatarFile) {
      el.threadAvatarUploadBtn.addEventListener('click', () => el.threadAvatarFile.click());
      el.threadAvatarFile.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        try {
          modalAvatar = await compressAvatarImageFile(file);
          if (el.threadAvatarEmojiInput) el.threadAvatarEmojiInput.value = '';
          renderAvatarPresets();
          renderAvatarPreview();
        } catch (err) {
          showToast((err && err.message) || 'Could not process avatar image.');
        } finally {
          e.target.value = '';
        }
      });
    }
    if (el.threadAvatarResetBtn) {
      el.threadAvatarResetBtn.addEventListener('click', () => {
        modalAvatar = null;
        modalAvatarColor = null;
        if (el.threadAvatarEmojiInput) el.threadAvatarEmojiInput.value = '';
        if (el.threadAvatarFile) el.threadAvatarFile.value = '';
        renderAvatarPresets();
        renderColorSwatches();
        renderAvatarPreview();
      });
    }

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
    el.lockResetBtn.addEventListener('click', () => clearAllData({ skipModal: true }));

    // Media / Recorders / Lightbox controller
    window.__threadsResolveMedia = async (mediaId) => {
      const pending = window.ThreadsMediaController ? window.ThreadsMediaController.getPendingAttachments() : [];
      const hit = pending.find((p) => p && p.id === mediaId);
      if (hit && hit.previewUrl) return hit.previewUrl;
      const blob = await window.ThreadsStorage.getMediaBlob(mediaId);
      if (!blob) return '';
      const url = URL.createObjectURL(blob);
      renderedObjectUrls.add(url);
      return url;
    };
    window.__threadsResolveMediaBlob = async (mediaId) => {
      const pending = window.ThreadsMediaController ? window.ThreadsMediaController.getPendingAttachments() : [];
      const hit = pending.find((p) => p && p.id === mediaId);
      if (hit && hit.file) return hit.file;
      return window.ThreadsStorage.getMediaBlob(mediaId);
    };

    window.ThreadsMediaController.init({
      el,
      t,
      maxFileSizeBytes: MAX_FILE_SIZE_BYTES,
      getActiveThread,
      getActiveThreadTab: () => activeThreadTab,
      setActiveThreadTab,
      updateSendButton,
      onPendingMediaUpdated: (item) => {
        if (item && item.inline && !editingMessageId && state.activeThreadId) {
          persistDraftInlineItem(state.activeThreadId, item).catch(() => {});
        }
        renderComposerPreview();
        updateComposerInlineMediaBar();
      },
      sendMessageWithAttachments,
      showToast,
    });

    // Split-Pane Markdown Editor (Pure View — mutations routed through engine + controller callbacks)
    let splitAutoSaveTimer = null;
    const onCreateLocalNode = (thread, { text, attachments = [], onCreated = null }) => {
      if (!thread || thread.verifiable) return null;
      const now = Date.now();
      const firstMsg = { id: createId(), text: String(text || ''), createdAt: now, attachments };
      thread.messages.push(firstMsg);
      thread.updatedAt = now;
      if (thread.autoTitle) {
        const firstLine = String(text || '').trim().split('\n')[0].replace(/^#+\s*/, '').trim();
        if (firstLine) {
          thread.title = firstLine.length > 42 ? `${firstLine.slice(0, 42).trim()}…` : firstLine;
          thread.autoTitle = false;
        }
      }
      if (typeof onCreated === 'function') onCreated(firstMsg.id);
      persistState();
      renderThreadList();
      renderMessages(thread, { scrollToBottom: true });
      return firstMsg.id;
    };
    const onInsertSplitMedia = async (thread, messageId, { text, metas = [], onCreated = null }) => {
      if (!thread) return null;
      let realMsg = messageId ? (thread.messages || []).find((x) => x && x.id === messageId) : null;
      if (!realMsg) {
        const now = Date.now();
        realMsg = { id: createId(), text: String(text || ''), createdAt: now, attachments: [] };
        thread.messages.push(realMsg);
        if (typeof onCreated === 'function') onCreated(realMsg.id);
      }
      if (!Array.isArray(realMsg.attachments)) realMsg.attachments = [];
      for (const meta of metas) realMsg.attachments.push(meta);
      await engine.editMessage(thread.id, realMsg.id, text, { persist: true, preserveWhitespace: true });
      renderThreadList();
      updateThreadTabUI(thread);
      renderMessages(thread, { scrollToBottom: false });
      return realMsg.id;
    };
    const onUpdateLocalNodeText = (thread, messageId, nextText) => {
      if (!thread || thread.verifiable) return;
      const realMsg = (thread.messages || []).find((x) => x && x.id === messageId);
      if (!realMsg) return;
      engine.editMessage(thread.id, messageId, nextText, { persist: false, preserveWhitespace: true });
      if (window.ThreadsMessageView && window.ThreadsMessageView.updateBubbleText) {
        window.ThreadsMessageView.updateBubbleText(el.messagesList, realMsg, nextText, {
          readOnly: Boolean(thread.sync && thread.sync.readOnly),
          openLightbox,
          onEditDrawing: handleEditDrawingAttachment,
        });
      }
      clearTimeout(splitAutoSaveTimer);
      splitAutoSaveTimer = setTimeout(() => {
        persistState();
        renderThreadList();
      }, 400);
    };
    const onToggleLocalChecklist = async (thread, messageId, nextText) => {
      if (!thread || thread.verifiable) return;
      await engine.editMessage(thread.id, messageId, nextText, { persist: true, preserveWhitespace: true });
      renderMessages(thread, { scrollToBottom: false });
      renderSplitEditorPane(thread);
    };
    const onSaveMarkupAttachment = async (thread, messageId, att, nextFile) => {
      if (!thread || !att || !nextFile) return;
      const realMsg = (thread.messages || []).find((x) => x && x.id === messageId);
      if (!realMsg) return;
      att.drawingData = null;
      att.size = nextFile.size;
      att.mime = nextFile.type || 'image/png';
      realMsg.editedAt = Date.now();
      thread.updatedAt = realMsg.editedAt;
      await persistState();
      renderMessages(thread, { scrollToBottom: false });
      renderSplitEditorPane(thread);
    };
    const onSaveVerifiableRevision = async (thread, messageId, nextText) => {
      if (!thread) return;
      const revCheck = await checkBrowseListingEditable(thread, messageId);
      if (revCheck.locked) {
        showToast('Announcement can only be edited while it is open');
        return;
      }
      const res = await engine.editMessage(thread.id, messageId, nextText, { persist: true, preserveWhitespace: true });
      if (res && res.error) {
        showToast(res.error);
        return;
      }
      const syncedBrowse = await updateBrowseListingFromRevision(thread, messageId, nextText, revCheck.existing);
      renderThreadList();
      renderMessages(thread, { scrollToBottom: false });
      renderSplitEditorPane(thread);
      if (syncedBrowse.published) showToast('✓ Revision saved & published to Browse!');
      else if (syncedBrowse.updated) showToast('✓ Signed revision saved & Browse card updated');
      else if (!syncedBrowse.failed) showToast('✓ Signed revision saved');
    };

    window.ThreadsSplitEditor.init({
      el,
      getActiveThreadTab: () => activeThreadTab,
      getSigningIdentity: () => signingIdentity,
      createAttachmentElement,
      addPendingFiles,
      onEditDrawing: handleEditDrawingAttachment,
      openLightbox,
      onCopyForAi: copyNodeContextForAi,
      onQuickReply: async (th, m, optionText) => {
        if (!th || !optionText) return;
        const replyText = window.ThreadsDomain.formatReplyDirective
          ? window.ThreadsDomain.formatReplyDirective(m && m.id, optionText)
          : optionText;
        await sendMessageWithAttachments(replyText, []);
      },
      onExportMarkdown: exportSingleNodeMarkdown,
      onExportPdf: (th, m) => exportMarkdownAsPdf({
        title: getThreadDisplayTitle(th),
        subtitle: m && m.createdAt ? new Date(m.createdAt).toLocaleString() : '',
        markdown: (m && m.text) || '',
        attachments: (m && Array.isArray(m.attachments)) ? m.attachments : [],
      }),
      onCreateLocalNode,
      onInsertSplitMedia,
      onUpdateLocalNodeText,
      onToggleLocalChecklist,
      onSaveMarkupAttachment,
      onSaveVerifiableRevision,
      getSavedChapterScroll,
      restoreScrollElement,
      flushReadingPos,
      getPendingScrollTarget,
      suppressReadingScrollSave,
      isThreadFindOpen: () => threadFindOpen,
      onToggleThreadFind: toggleThreadFind,
      onAfterSplitRender: () => {
        if (!threadFindOpen || !threadFindQuery.trim()) return;
        const edge = pendingFindJumpEdge;
        pendingFindJumpEdge = null;
        applyThreadFind({
          jumpTo: edge ? 'auto' : 'none',
          preferredIdx: edge === 'last' ? 'last' : 0,
        });
      },
      onActiveChapterChange: ({ threadId, msgId, mobileFocus }) => {
        if (mobileFocus) {
          dismissChapterFocusTip();
          const curHash = window.location.hash || '';
          const isSpecialHash = /^#(?:doc|live|record|workspace)=/.test(curHash);
          if (threadId && !isSpecialHash) {
            syncThreadUrlHash(threadId, { replace: true });
          }
        }
        saveActiveChapterState(threadId, msgId, mobileFocus);
      },
      renderThreadList,
      updateThreadTabUI,
      renderMessages,
      sendMessageWithAttachments,
      voteActions: {
        onCastVote: castSignedVote,
        onSetQuorum: promptSetQuorum,
        onProjectPoll: (th, m) => window.ThreadsClassroom && window.ThreadsClassroom.openPollProjector(th, m),
        onExportPollCsv: (th, m) => window.ThreadsClassroom && window.ThreadsClassroom.exportPollCsv(th, m),
      },
      showToast,
    });

    if (el.splitEditorPane) {
      el.splitEditorPane.addEventListener('scroll', scheduleFlushReadingPos, { passive: true });
    }
    if (el.messagesContainer) {
      el.messagesContainer.addEventListener('scroll', scheduleFlushReadingPos, { passive: true });
    }
    window.addEventListener('pagehide', flushReadingPos);
    window.addEventListener('beforeunload', flushReadingPos);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushReadingPos();
    });

    // Publish & Private Share Modal controller
    window.ThreadsPublishController.init({
      el,
      t,
      getActiveThread,
      getPublishConfig: () => publishConfig,
      setPublishConfig: (cfg) => { publishConfig = cfg; },
      closeDropdowns,
      requireNamedIdentity,
      cancelEdit,
      persistState,
      render,
      renderThreadList,
      renderActiveThread,
      handlePassSignedThread,
      shareOrDownloadFile,
      ensureIdentity,
      autoListThreadOnBrowseBoard,
      unlistBrowseListing,
      showToast,
      copyMessage,
    });

    // Photo Redaction Modal (extracted to redact.js)
    if (window.ThreadsRedact) {
      window.ThreadsRedact.init({
        getPendingAttachments: () => window.ThreadsMediaController.getPendingAttachments(),
        onSaved: () => {
          renderPendingAttachments();
          renderComposerPreview();
          updateComposerInlineMediaBar();
        },
        showToast,
      });
    }

    // Apply central feature flags from core/config.js
    const hideIfOff = (selector, feat) => {
      if (isFeature(feat)) return;
      const node = document.querySelector(selector);
      if (node) node.hidden = true;
    };
    hideIfOff('#audio-call-btn', 'calls');
    hideIfOff('#push-notify-btn', 'push');
    hideIfOff('#draw-btn', 'drawing');
    hideIfOff('#view-once-btn', 'ephemeral');
    hideIfOff('#disappear-timer-btn', 'ephemeral');
    hideIfOff('#my-qr-card-btn', 'qrCards');
    hideIfOff('#discover-channels-btn', 'discover');
    hideIfOff('#empty-discover-btn', 'discover');
    hideIfOff('#new-broadcast-btn', 'broadcast');
    hideIfOff('#new-classroom-btn', 'classroom');
    hideIfOff('#ai-course-btn', 'classroom');
    const aiCourseBtn = document.getElementById('ai-course-btn');
    if (aiCourseBtn) {
      aiCourseBtn.addEventListener('click', () => {
        closeDropdowns();
        if (window.ThreadsClassroom && window.ThreadsClassroom.openAiCourseModal) {
          window.ThreadsClassroom.openAiCourseModal();
        }
      });
    }
    hideIfOff('#broadcast-toggle-wrap', 'broadcast');
    hideIfOff('#save-template-btn', 'templates');
    hideIfOff('#my-templates-btn', 'templates');

    // Insert Drawing / Math Whiteboard Modal (extracted to drawing-modal.js)
    if (isFeature('drawing') && window.ThreadsDrawing) {
      window.ThreadsDrawing.init({
        addPendingFiles,
        getActiveThread,
        showToast,
      });
    }
    const drawBtn = document.getElementById('draw-btn');
    if (drawBtn && isFeature('drawing') && window.ThreadsDrawing) {
      drawBtn.addEventListener('click', openComposerDrawing);
    }
    const insertMiniAppIntoComposer = (markdown) => {
      if (!el.messageInput || !markdown) return;
      const cur = el.messageInput.value;
      const sep = cur.trim().length > 0 ? '\n\n' : '';
      el.messageInput.value = `${cur}${sep}${markdown}`;
      resizeComposer();
      updateSendButton();
      saveComposerDraft();
      const pop = document.getElementById('composer-help-pop');
      if (pop && typeof pop.hidePopover === 'function') {
        try { pop.hidePopover(); } catch { /* ignore */ }
      }
      el.messageInput.focus();
    };
    const copyNodeLanguageForAi = async () => {
      const siteUrl = `${window.location.origin}${window.location.pathname}`;
      const prompt = window.ThreadsNodeLang && window.ThreadsNodeLang.buildNodeLanguagePrompt
        ? window.ThreadsNodeLang.buildNodeLanguagePrompt('', siteUrl)
        : '';
      if (!prompt) return;
      try {
        await navigator.clipboard.writeText(prompt);
        showToast('✓ Copied The Node Language spec for AI');
      } catch {
        window.prompt('Copy The Node Language prompt:', prompt);
      }
    };
    const helpPopEl = document.getElementById('composer-help-pop');
    if (helpPopEl && window.ThreadsMdEditor && window.ThreadsMdEditor.renderNodeLanguageHelp) {
      window.ThreadsMdEditor.renderNodeLanguageHelp(helpPopEl, {
        onInsertFlashcards: () => {
          if (window.ThreadsMiniApps) {
            insertMiniAppIntoComposer(window.ThreadsMiniApps.getFlashcardsAppMarkdown());
          }
        },
        onInsertWhiteboard: () => {
          if (window.ThreadsMiniApps) {
            insertMiniAppIntoComposer(window.ThreadsMiniApps.getWhiteboardAppMarkdown());
          }
        },
        onCopySpec: copyNodeLanguageForAi,
      });
    }

    // Composer "/" Slash Command Menu
    if (isFeature('slashMenu') && window.ThreadsSlashMenu && el.messageInput) {
      window.ThreadsSlashMenu.init({
        textarea: el.messageInput,
        menuEl: document.getElementById('slash-menu'),
        isVerifiable: () => Boolean(getActiveThread() && getActiveThread().verifiable),
        getExtraCommands: () =>
          window.ThreadsDomain && window.ThreadsDomain.extractThreadCustomCommands
            ? window.ThreadsDomain.extractThreadCustomCommands(getActiveThread(), { resolveMessages: resolveThreadNodes })
            : [],
        onRunCommand: (cmd, helper) => {
          if (cmd.isCustomBotCmd) {
            helper.insertAtCursor(`${cmd.label} `);
          } else if (cmd.id === 'draw' && window.ThreadsDrawing) {
            openComposerDrawing();
          } else if (cmd.id === 'insert' && el.attachFileInput) {
            el.attachFileInput.click();
          } else if (cmd.id === 'flashcards' && window.ThreadsMiniApps) {
            insertMiniAppIntoComposer(window.ThreadsMiniApps.getFlashcardsAppMarkdown());
          } else if (cmd.id === 'whiteboard' && window.ThreadsMiniApps) {
            insertMiniAppIntoComposer(window.ThreadsMiniApps.getWhiteboardAppMarkdown());
          } else if (cmd.id === 'checkin') {
            setComposerKind('poll');
            if (el.pollOptionsInput) el.pollOptionsInput.value = 'Present, Late, Remote';
            helper.insertAtCursor('Attendance Check-In — ');
          } else if (cmd.id === 'poll' || cmd.id === 'ledger' || cmd.id === 'decision') {
            setComposerKind(cmd.id);
          } else {
            const snippet = window.ThreadsSlashMenu.buildDefaultSnippet(cmd.id);
            if (snippet) helper.insertAtCursor(snippet);
          }
          resizeComposer();
          updateSendButton();
          saveComposerDraft();
          if (cmd.id !== 'draw' && cmd.id !== 'insert') el.messageInput.focus();
        },
      });
    }

    // Broadcast toggle auto-checks Tamper-Proof Record
    if (el.broadcastCheckbox) {
      el.broadcastCheckbox.addEventListener('change', () => {
        if (el.broadcastCheckbox.checked && el.verifiableCheckbox) {
          el.verifiableCheckbox.checked = true;
        }
      });
    }

    // QR Share Card Modal (extracted to qr-card.js)
    if (isFeature('qrCards') && window.ThreadsQrCard) {
      window.ThreadsQrCard.init({ showToast });
    }

    // Classroom / Course Pack & Live Poll Projector Mode (extracted to classroom-controller.js)
    const agentMediaMeta = new Map();
    const buildAttachmentsForText = (text, extraMetaMap) => {
      if (!window.ThreadsDomain || !window.ThreadsDomain.extractReferencedMediaIds) return [];
      const ids = window.ThreadsDomain.extractReferencedMediaIds(text);
      const out = [];
      for (const id of ids) {
        const meta = (extraMetaMap && extraMetaMap.get(id)) || agentMediaMeta.get(id) || null;
        if (meta) out.push({ ...meta, inline: true });
      }
      return out;
    };

    const importWorkspaceMedia = async (mediaItems) => {
      const idMap = {};
      const mediaMetaById = new Map();
      const savedIds = [];
      const remapped = [];
      for (const item of Array.isArray(mediaItems) ? mediaItems : []) {
        if (!item || !item.id || !item.base64) continue;
        const newId = createId();
        idMap[item.id] = newId;
        const meta = {
          id: newId,
          name: item.name,
          mime: item.mime,
          size: item.size,
          kind: item.kind,
          inline: true,
        };
        mediaMetaById.set(newId, meta);
        agentMediaMeta.set(newId, meta);
        savedIds.push(newId);
        remapped.push({ ...meta, base64: item.base64 });
      }
      if (remapped.length > 0) {
        await saveIncomingBundleMedia(remapped);
      }
      return { idMap, mediaMetaById, savedIds };
    };

    const createClassroomThread = async (spec, color, mediaMetaById = null) => {
      const now = Date.now();
      const avatar = window.ThreadsDomain && window.ThreadsDomain.sanitizeThreadAvatar
        ? window.ThreadsDomain.sanitizeThreadAvatar(
            typeof spec.avatar === 'string' ? { kind: 'emoji', value: spec.avatar } : spec.avatar
          )
        : null;
      const thread = {
        id: createId(),
        title: spec.title,
        color: color || spec.color || '#2563eb',
        ...(avatar ? { avatar } : {}),
        pinned: Boolean(spec.pinned),
        verifiable: Boolean(spec.verifiable),
        ...(spec.isBroadcast ? { isBroadcast: true } : {}),
        ...(spec.collabMode ? { collabMode: spec.collabMode } : {}),
        createdAt: now,
        updatedAt: now,
        messages: [],
      };
      const starterList = spec.starterMessages || spec.messages || [];
      if (thread.verifiable) {
        const ident = await ensureIdentity();
        if (ident && ident.fingerprint) thread.ownerFp = normalizeFp(ident.fingerprint);
        thread.genesisHash = await window.ThreadsChain.computeGenesisHash(thread);
        thread.anchors = [];
        for (const m of starterList) {
          const text = typeof m === 'string' ? m : (m.text || m.markdown || '');
          const kind = (m && m.kind) || 'message';
          const attachments = buildAttachmentsForText(text, mediaMetaById);
          const node = await window.ThreadsChain.createSignedNode({
            thread,
            identity: ident,
            text,
            kind,
            attachments,
            ...(kind === 'ledger' && m && m.ledger ? { ledger: m.ledger } : {}),
            id: createId(),
          });
          thread.messages.push(node);
          thread.updatedAt = node.createdAt;
        }
      } else {
        starterList.forEach((m, idx) => {
          const text = typeof m === 'string' ? m : (m.text || m.markdown || '');
          const attachments = buildAttachmentsForText(text, mediaMetaById);
          thread.messages.push({
            id: createId(),
            text,
            createdAt: now + idx,
            attachments,
          });
        });
      }
      if (spec && spec.workspaceId && spec.workspaceId !== 'personal') {
        thread.workspaceId = spec.workspaceId;
      } else {
        tagActiveWorkspace(thread);
      }
      state.threads.unshift(thread);
      return thread;
    };

    const seedCourseNotebook = (threadId, notebook) => {
      if (!notebook) return;
      if (!state.studyAnnotations || typeof state.studyAnnotations !== 'object') {
        state.studyAnnotations = {};
      }
      const nbKey = getNotebookStorageKeyForThread(threadId);
      const now = Date.now();
      const tabs = (Array.isArray(notebook.tabs) ? notebook.tabs : []).map((t, i) => ({
        id: `tab-${createId().slice(0, 12)}`,
        title: String(t.title || `Note ${i + 1}`).slice(0, 40),
        content: String(t.content || '').slice(0, 60000),
        updatedAt: now,
      }));
      const colorLabels = window.ThreadsDomain && window.ThreadsDomain.sanitizeStudyHighlightLabels
        ? window.ThreadsDomain.sanitizeStudyHighlightLabels(notebook.colorLabels)
        : {};
      if (!state.studyAnnotations[nbKey] || typeof state.studyAnnotations[nbKey] !== 'object') {
        state.studyAnnotations[nbKey] = {};
      }
      const prevSheet = state.studyAnnotations[nbKey].__sheet__ && typeof state.studyAnnotations[nbKey].__sheet__ === 'object'
        ? state.studyAnnotations[nbKey].__sheet__
        : {};
      state.studyAnnotations[nbKey].__sheet__ = window.ThreadsDomain && window.ThreadsDomain.mergeNotebookPatch
        ? window.ThreadsDomain.mergeNotebookPatch(prevSheet, {
            cheatsheet: String(notebook.cheatsheet || '').slice(0, 60000),
            tabs,
            colorLabels,
          }, now)
        : {
            ...prevSheet,
            sheet: String(notebook.cheatsheet || '').slice(0, 60000),
            ...(tabs.length > 0 ? { tabs } : {}),
            ...(Object.keys(colorLabels).length > 0 ? { colorLabels } : {}),
            updatedAt: now,
          };
    };

    const resolveThreadNodes = (th) =>
      th && th.verifiable && window.ThreadsChain && window.ThreadsChain.resolveRevisions
        ? window.ThreadsChain.resolveRevisions(th.messages || [])
        : ((th && Array.isArray(th.messages)) ? th.messages : []);

    const exportWorkspaceBundle = (threadIds, customTitle = '') => {
      if (!window.ThreadsDomain || !window.ThreadsDomain.exportWorkspaceBundleFromThreads) return null;
      const all = (state.threads || []).filter(Boolean);
      const picked = Array.isArray(threadIds) && threadIds.length > 0
        ? all.filter((th) => threadIds.includes(th.id))
        : all;
      if (picked.length === 0) return null;
      return window.ThreadsDomain.exportWorkspaceBundleFromThreads(picked, state.studyAnnotations || {}, {
        title: String(customTitle || '').trim() || (picked.length === 1 ? picked[0].title : 'Threads Workspace'),
        resolveMessages: resolveThreadNodes,
        computeVoteSummary: (m, q) =>
          window.ThreadsChain && window.ThreadsChain.computeVoteSummary
            ? window.ThreadsChain.computeVoteSummary(m, q)
            : null,
      });
    };

    const mergeCourseNotebook = (threadId, notebook) => {
      if (!notebook || typeof notebook !== 'object' || !window.ThreadsDomain || !window.ThreadsDomain.mergeNotebookPatch) return;
      if (!state.studyAnnotations || typeof state.studyAnnotations !== 'object') {
        state.studyAnnotations = {};
      }
      const nbKey = getNotebookStorageKeyForThread(threadId);
      if (!state.studyAnnotations[nbKey] || typeof state.studyAnnotations[nbKey] !== 'object') {
        state.studyAnnotations[nbKey] = {};
      }
      state.studyAnnotations[nbKey].__sheet__ = window.ThreadsDomain.mergeNotebookPatch(
        state.studyAnnotations[nbKey].__sheet__,
        notebook
      );
    };

    const addNodeToThread = async (targetThreadId, nodeOrMarkdown) => {
      const target = (state.threads || []).find((t) => t && t.id === targetThreadId);
      if (!target || (target.sync && target.sync.readOnly)) {
        return { ok: false, error: 'Thread not found or read-only' };
      }
      const isObj = nodeOrMarkdown && typeof nodeOrMarkdown === 'object';
      const kind = isObj && ['message', 'poll', 'decision', 'ledger'].includes(nodeOrMarkdown.kind)
        ? nodeOrMarkdown.kind
        : 'message';
      const cleanMd = String(isObj ? (nodeOrMarkdown.text ?? nodeOrMarkdown.markdown ?? '') : (nodeOrMarkdown || '')).trim();
      if (!cleanMd) return { ok: false, error: 'Markdown cannot be empty' };
      if (kind !== 'message' && !target.verifiable) {
        return { ok: false, error: `Node kind "${kind}" requires a verifiable thread` };
      }
      const now = Date.now();
      let msgId = createId();
      const attachments = buildAttachmentsForText(cleanMd);
      if (target.verifiable) {
        const ident = await ensureIdentity();
        const node = await window.ThreadsChain.createSignedNode({
          thread: target,
          identity: ident,
          text: cleanMd,
          kind,
          attachments,
          ...(kind === 'ledger' && isObj && nodeOrMarkdown.ledger ? { ledger: nodeOrMarkdown.ledger } : {}),
          id: msgId,
        });
        target.messages.push(node);
        target.updatedAt = node.createdAt;
        msgId = node.id;
      } else {
        target.messages.push({ id: msgId, text: cleanMd, createdAt: now, attachments });
        target.updatedAt = now;
      }
      await persistState();
      if (target.sync) syncPushThread(target);
      renderThreadList();
      if (target.id === state.activeThreadId) {
        renderMessages(target, { scrollToBottom: true });
      }
      return { ok: true, threadId: target.id, messageId: msgId, kind };
    };

    const editNodeInThread = async (targetThreadId, nodeId, newText) => {
      const target = (state.threads || []).find((t) => t && t.id === targetThreadId);
      if (!target || target.sealed || (target.sync && target.sync.readOnly)) {
        return { ok: false, error: 'Thread not found, sealed, or read-only' };
      }
      const msg = (target.messages || []).find((m) => m && m.id === nodeId);
      if (!msg) return { ok: false, error: 'Node not found' };
      const text = String(newText ?? '').trim();
      if (!text) return { ok: false, error: 'Text cannot be empty' };
      let revisionId = null;
      if (target.verifiable) {
        const ident = await ensureIdentity();
        const revNode = await window.ThreadsChain.createSignedNode({
          thread: target,
          identity: ident,
          text,
          kind: 'revision',
          revises: nodeId,
          id: createId(),
        });
        target.messages.push(revNode);
        target.updatedAt = revNode.createdAt;
        revisionId = revNode.id;
      } else {
        msg.text = text;
        msg.editedAt = Date.now();
        target.updatedAt = msg.editedAt;
      }
      await persistState();
      if (target.sync) syncPushThread(target);
      renderThreadList();
      if (target.id === state.activeThreadId) {
        renderMessages(target, { scrollToBottom: false });
      }
      return { ok: true, threadId: target.id, messageId: nodeId, ...(revisionId ? { revisionId } : {}) };
    };

    const removeImportedThreads = async (threadIds, prevActiveThreadId, mediaIds = [], opts = {}) => {
      const idSet = new Set(Array.isArray(threadIds) ? threadIds : []);
      state.threads = (state.threads || []).filter((th) => th && !idSet.has(th.id));
      if (state.studyAnnotations && typeof state.studyAnnotations === 'object') {
        for (const id of idSet) delete state.studyAnnotations[id];
      }
      if (Array.isArray(mediaIds) && mediaIds.length > 0 && window.ThreadsStorage && window.ThreadsStorage.deleteMediaBatch) {
        for (const mid of mediaIds) agentMediaMeta.delete(mid);
        await window.ThreadsStorage.deleteMediaBatch(mediaIds).catch(() => {});
      }
      if (opts && opts.createdWorkspaceId && opts.createdWorkspaceId !== 'personal') {
        const wsKey = window.ThreadsDomain && window.ThreadsDomain.getWorkspaceNotebookKey
          ? window.ThreadsDomain.getWorkspaceNotebookKey(opts.createdWorkspaceId)
          : `ws_nb:${opts.createdWorkspaceId}`;
        if (state.studyAnnotations && typeof state.studyAnnotations === 'object') {
          delete state.studyAnnotations[wsKey];
        }
        state.workspaces = getWorkspaces().filter((w) => w && w.id !== opts.createdWorkspaceId);
        const fallbackWsId = opts.prevActiveWorkspaceId && state.workspaces.some((w) => w.id === opts.prevActiveWorkspaceId)
          ? opts.prevActiveWorkspaceId
          : 'personal';
        state.activeWorkspaceId = fallbackWsId;
        if (window.ThreadsStudyLayer && window.ThreadsStudyLayer.resetForWorkspaceSwitch) {
          window.ThreadsStudyLayer.resetForWorkspaceSwitch();
        }
      }
      let nextActive = null;
      if (prevActiveThreadId && state.threads.some((th) => th && th.id === prevActiveThreadId)) {
        nextActive = prevActiveThreadId;
      } else if (state.threads.length > 0) {
        nextActive = state.threads[0].id;
      }
      state.activeThreadId = nextActive;
      await persistState();
      renderThreadList();
      if (nextActive) {
        selectThread(nextActive);
      } else {
        renderActiveThread({ scrollToBottom: false });
      }
    };

    if (isFeature('classroom') && window.ThreadsClassroom) {
      window.ThreadsClassroom.init({
        getThreadById: (id) => (state.threads || []).find((th) => th && th.id === id) || null,
        getThreads: () => state.threads || [],
        resolveThreadNodes,
        getActiveThreadId: () => state.activeThreadId,
        getShareableThreads: (threadIds) => {
          const all = (state.threads || []).filter((th) => th && !th.contactMeta && !th.isStudyThread);
          if (Array.isArray(threadIds) && threadIds.length > 0) {
            const idSet = new Set(threadIds);
            return all.filter((th) => idSet.has(th.id));
          }
          return all;
        },
        getWorkspaces,
        getActiveWorkspace,
        createWorkspace,
        ensureWorkspaceForImport,
        renameWorkspace,
        countThreadsInWorkspace,
        onCourseScheduleImported: (wsId, schedule) => {
          if (window.ThreadsScheduleController && window.ThreadsScheduleController.openScheduleModal) {
            window.ThreadsScheduleController.openScheduleModal(wsId, { isOnboarding: true, schedule });
          }
        },
        getStudyAnnotations: () => state.studyAnnotations || {},
        getOwnerFp: () => (signingIdentity && signingIdentity.fingerprint) || '',
        getThreadDisplayTitle,
        getEffectiveRelayUrl,
        openSyncModal,
        ensureIdentity,
        prepareThreadForCollab,
        syncPullThread: async (th) => {
          if (window.ThreadsSync && window.ThreadsSync.pullThread && th && th.sync) {
            await window.ThreadsSync.pullThread(th);
            await persistState();
            renderActiveThread({ scrollToBottom: false });
          }
        },
        createClassroomThread,
        importWorkspaceMedia,
        seedCourseNotebook,
        mergeCourseNotebook,
        addNodeToThread,
        editNodeInThread,
        syncPushThread,
        removeImportedThreads,
        exportWorkspaceBundle,
        getThreadObjects: (threadIds) => {
          const all = (state.threads || []).filter(Boolean);
          return Array.isArray(threadIds) && threadIds.length > 0
            ? all.filter((th) => threadIds.includes(th.id))
            : all;
        },
        getActiveWorkspaceNotebookTabs: (threadIds) => {
          const all = (state.threads || []).filter(Boolean);
          const picked = Array.isArray(threadIds) && threadIds.length > 0
            ? all.filter((th) => threadIds.includes(th.id))
            : [];
          const firstTh = picked[0] || getActiveThread();
          let nbKey = '';
          if (firstTh && firstTh.id) {
            nbKey = getNotebookStorageKeyForThread(firstTh.id);
          } else {
            const ws = getActiveWorkspace ? getActiveWorkspace() : null;
            const wsId = ws && ws.id ? ws.id : 'personal';
            nbKey = window.ThreadsDomain && window.ThreadsDomain.getWorkspaceNotebookKey
              ? window.ThreadsDomain.getWorkspaceNotebookKey(wsId)
              : `ws_nb:${wsId}`;
          }
          const rec = state.studyAnnotations && state.studyAnnotations[nbKey] && state.studyAnnotations[nbKey].__sheet__;
          if (!rec || typeof rec !== 'object') return [];
          const out = [];
          if (typeof rec.sheet === 'string' && rec.sheet.trim()) {
            out.push({ title: 'Cheatsheet', content: rec.sheet });
          }
          if (Array.isArray(rec.tabs)) {
            for (const tab of rec.tabs) {
              if (tab && typeof tab.content === 'string' && tab.content.trim()) {
                out.push({ title: tab.title || 'Note', content: tab.content });
              }
            }
          }
          const wsIdForHl = nbKey.startsWith('ws_nb:') ? nbKey.slice('ws_nb:'.length) : 'personal';
          const studyForHl = (state.threads || []).find(
            (t) => t && t.isStudyThread && (t.workspaceId || 'personal') === (wsIdForHl || 'personal')
          );
          let hlMd = '';
          if (studyForHl && Array.isArray(studyForHl.messages)) {
            const hlNode = studyForHl.messages.find((m) => m && m.studyRole === 'highlights');
            if (hlNode && typeof hlNode.text === 'string') hlMd = hlNode.text;
          }
          if (!hlMd && window.ThreadsDomain && window.ThreadsDomain.buildClusterHighlightsMarkdown) {
            const wsThreads = window.ThreadsDomain.filterThreadsByWorkspace
              ? window.ThreadsDomain.filterThreadsByWorkspace(all, wsIdForHl, getWorkspaces())
              : all;
            hlMd = window.ThreadsDomain.buildClusterHighlightsMarkdown(
              wsThreads,
              state.studyAnnotations || {},
              rec.colorLabels || {},
              resolveThreadNodes
            );
          }
          if (hlMd && hlMd.trim()) {
            out.push({ title: 'Highlights', content: hlMd });
          }
          return out;
        },
        exportActiveCourse: (threadId) => {
          const th = threadId
            ? (state.threads || []).find((x) => x && x.id === threadId)
            : getActiveThread();
          if (!th) return null;
          const nbKey = getNotebookStorageKeyForThread(th.id);
          return window.ThreadsDomain.exportCourseBundleFromThreads({
            title: th.title,
            color: th.color,
            lecturesThread: th,
            studyMap: state.studyAnnotations ? (state.studyAnnotations[nbKey] || state.studyAnnotations[th.id]) : null,
          });
        },
        persistState,
        renderThreadList,
        selectThread,
        showToast,
      });
    }

    const toThreadSnapshot = (th) => {
      if (!th) return null;
      const msgs = resolveThreadNodes(th).filter((m) => m && m.kind !== 'revision').map((m) => ({
        id: m.id,
        kind: m.kind || 'message',
        text: m.text || '',
        createdAt: Number(m.createdAt) || 0,
        ...(m.editedAt ? { editedAt: Number(m.editedAt) } : {}),
        ...(m.ledger ? { ledger: m.ledger } : {}),
      }));
      return {
        id: th.id,
        title: th.title || 'Untitled Thread',
        color: th.color || null,
        avatar: th.avatar || null,
        pinned: Boolean(th.pinned),
        verifiable: Boolean(th.verifiable),
        isBroadcast: Boolean(th.isBroadcast),
        collabMode: th.collabMode || '',
        readOnly: Boolean(th.sync && th.sync.readOnly),
        createdAt: Number(th.createdAt) || 0,
        updatedAt: Number(th.updatedAt) || 0,
        messages: msgs,
      };
    };

    if (window.ThreadsAgent && window.ThreadsAgent.init) {
      window.ThreadsAgent.init({
        getState: () => state,
        getActiveThread,
        getSiteUrl: () => `${window.location.origin}${window.location.pathname}`,
        hasUndoableImport: () =>
          Boolean(window.ThreadsClassroom && window.ThreadsClassroom.hasUndoableImport && window.ThreadsClassroom.hasUndoableImport()),
        getThread: (threadId) => {
          const th = (state.threads || []).find((t) => t && t.id === threadId);
          return toThreadSnapshot(th);
        },
        getThreadSummary: (threadId) => {
          const th = (state.threads || []).find((t) => t && t.id === threadId);
          if (!th || !window.ThreadsDomain || !window.ThreadsDomain.buildThreadSummary) return null;
          return window.ThreadsDomain.buildThreadSummary(th, state.studyAnnotations || {}, {
            resolveMessages: resolveThreadNodes,
            computeVoteSummary: (m, q) =>
              window.ThreadsChain && window.ThreadsChain.computeVoteSummary
                ? window.ThreadsChain.computeVoteSummary(m, q)
                : null,
            computeLedgerSummary: (t) =>
              window.ThreadsChain && window.ThreadsChain.computeLedgerSummary
                ? window.ThreadsChain.computeLedgerSummary(t)
                : [],
          });
        },
        search: (query, opts) =>
          window.ThreadsDomain && window.ThreadsDomain.searchWorkspace
            ? window.ThreadsDomain.searchWorkspace(state.threads || [], query, {
                resolveMessages: resolveThreadNodes,
                ...(opts || {}),
              })
            : { query: String(query || '').trim(), totalMatches: 0, results: [] },
        getNotebook: (threadId) => {
          const th = (state.threads || []).find((t) => t && t.id === threadId);
          if (!th) return null;
          const nbKey = getNotebookStorageKeyForThread(threadId);
          const wsMap = state.studyAnnotations && state.studyAnnotations[nbKey] ? state.studyAnnotations[nbKey] : {};
          const tMap = state.studyAnnotations && state.studyAnnotations[threadId] ? state.studyAnnotations[threadId] : {};
          const sheetRec = (wsMap.__sheet__ && typeof wsMap.__sheet__ === 'object') ? wsMap.__sheet__
            : ((tMap.__sheet__ && typeof tMap.__sheet__ === 'object') ? tMap.__sheet__ : {});
          const tabs = Array.isArray(sheetRec.tabs)
            ? sheetRec.tabs.map((t) => ({ id: t.id, title: t.title || 'Note', content: t.content || '', updatedAt: Number(t.updatedAt) || 0 }))
            : [];
          const colorLabels = window.ThreadsDomain && window.ThreadsDomain.resolveStudyHighlightLabels
            ? window.ThreadsDomain.resolveStudyHighlightLabels(sheetRec.colorLabels)
            : {};
          let highlightsCount = 0;
          for (const [k, v] of Object.entries(tMap)) {
            if (k !== '__sheet__' && v && Array.isArray(v.highlights)) {
              highlightsCount += v.highlights.length;
            }
          }
          return {
            threadId,
            workspaceKey: nbKey,
            cheatsheet: typeof sheetRec.sheet === 'string' ? sheetRec.sheet : '',
            tabs,
            colorLabels,
            highlightsCount,
          };
        },
        createThread: async (spec) => {
          if (!spec || typeof spec !== 'object') {
            return { ok: false, error: 'Thread spec object is required' };
          }
          const sanitized = window.ThreadsDomain.sanitizeWorkspaceBundle({ threads: [spec] });
          if (!sanitized || !sanitized.threads.length) {
            return { ok: false, error: 'Invalid thread spec (title required)' };
          }
          const clean = sanitized.threads[0];
          const th = await createClassroomThread({ ...clean, starterMessages: clean.messages || [] }, clean.color);
          if (clean.notebook) seedCourseNotebook(th.id, clean.notebook);
          await persistState();
          renderThreadList();
          if (spec.select !== false) selectThread(th.id);
          return { ok: true, threadId: th.id, thread: toThreadSnapshot(th) };
        },
        updateThread: async (threadId, patch) => {
          const th = (state.threads || []).find((t) => t && t.id === threadId);
          if (!th || (th.sync && th.sync.readOnly)) {
            return { ok: false, error: 'Thread not found or read-only' };
          }
          if (!patch || typeof patch !== 'object') {
            return { ok: false, error: 'Patch object is required' };
          }
          if (patch.title !== undefined) {
            const cleanTitle = String(patch.title || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80);
            if (!cleanTitle) return { ok: false, error: 'Title cannot be empty' };
            th.title = cleanTitle;
          }
          if (patch.color !== undefined) {
            const col = window.ThreadsDomain.sanitizeAvatarColor(patch.color);
            if (!col) return { ok: false, error: 'Color must be #rrggbb hex' };
            th.color = col;
          }
          if (patch.avatar !== undefined) {
            if (patch.avatar === null || patch.avatar === '') {
              delete th.avatar;
            } else {
              const av = window.ThreadsDomain.sanitizeThreadAvatar(
                typeof patch.avatar === 'string' ? { kind: 'emoji', value: patch.avatar } : patch.avatar
              );
              if (!av) return { ok: false, error: 'Invalid avatar value' };
              th.avatar = av;
            }
          }
          if (patch.pinned !== undefined) {
            th.pinned = Boolean(patch.pinned);
          }
          th.updatedAt = Date.now();
          await persistState();
          if (th.sync) syncPushThread(th);
          renderThreadList();
          if (th.id === state.activeThreadId) {
            renderActiveThread({ scrollToBottom: false });
          }
          return { ok: true, threadId: th.id, thread: toThreadSnapshot(th) };
        },
        importWorkspaceBundle: (bundleOrJson, opts) =>
          window.ThreadsClassroom && window.ThreadsClassroom.importWorkspaceBundle
            ? window.ThreadsClassroom.importWorkspaceBundle(bundleOrJson, opts)
            : Promise.resolve({ ok: false, error: 'Classroom module unavailable' }),
        exportWorkspaceBundle,
        shareWorkspace: (threadIds, opts) =>
          window.ThreadsClassroom && window.ThreadsClassroom.shareWorkspace
            ? window.ThreadsClassroom.shareWorkspace(threadIds, opts)
            : Promise.resolve({ ok: false, error: 'Classroom module unavailable' }),
        undoLastImport: () =>
          window.ThreadsClassroom && window.ThreadsClassroom.undoLastImport
            ? window.ThreadsClassroom.undoLastImport()
            : Promise.resolve({ ok: false, error: 'Classroom module unavailable' }),
        importCourseBundle: (bundleOrJson, opts) =>
          window.ThreadsClassroom && window.ThreadsClassroom.importCourseBundle
            ? window.ThreadsClassroom.importCourseBundle(bundleOrJson, opts)
            : Promise.resolve({ ok: false, error: 'Classroom module unavailable' }),
        addNodeToThread,
        addMedia: async (spec) => {
          if (!spec || typeof spec !== 'object') {
            return { ok: false, error: 'Media spec object { name, mime?, base64|blob } is required' };
          }
          const rawName = String(spec.name || 'file').replace(/[\u0000-\u001f\u007f\[\]]/g, '').trim().slice(0, 120) || 'file';
          const rawMime = String(spec.mime || (spec.blob && spec.blob.type) || '').split(';')[0].trim().toLowerCase()
            || window.ThreadsDomain.inferMimeFromFilename(rawName);
          if (!window.ThreadsDomain.isAllowedWorkspaceMediaMime(rawMime)) {
            return { ok: false, error: `Disallowed or unknown media MIME type: "${rawMime || 'empty'}" (SVG/HTML blocked)` };
          }
          let fileBlob = null;
          if (spec.blob instanceof Blob) {
            fileBlob = spec.blob;
          } else if (typeof spec.base64 === 'string' && spec.base64.trim()) {
            const cleanB64 = window.ThreadsDomain.stripDataUrlBase64(spec.base64);
            if (!cleanB64 || !/^[A-Za-z0-9+/=]+$/.test(cleanB64)) {
              return { ok: false, error: 'Invalid base64 payload' };
            }
            const bytes = window.ThreadsCrypto.base64ToBytes(cleanB64);
            fileBlob = new Blob([bytes], { type: rawMime });
          } else {
            return { ok: false, error: 'Provide either base64 string or Blob' };
          }
          const maxBytes = window.ThreadsDomain.THREADS_CAPABILITIES.limits.maxMediaBytes;
          if (!fileBlob.size || fileBlob.size > maxBytes) {
            return { ok: false, error: `Media size must be between 1 byte and ${Math.round(maxBytes / (1024 * 1024))} MB` };
          }
          const mediaId = createId();
          const kind = window.ThreadsDomain.classifyMediaByNameOrMime(rawName, rawMime, { defaultEmbed: false });
          const meta = { id: mediaId, name: rawName, mime: rawMime, size: fileBlob.size, kind, inline: true };
          await window.ThreadsStorage.saveMedia(meta, fileBlob);
          agentMediaMeta.set(mediaId, meta);
          const markdown = window.ThreadsDomain.formatInlineMediaMarkdown(rawName, mediaId, { mediaType: kind });
          return { ok: true, mediaId, name: rawName, mime: rawMime, size: fileBlob.size, kind, markdown };
        },
        editNodeInThread,
        setNotebookTab: async (targetThreadId, spec) => {
          const target = (state.threads || []).find((t) => t && t.id === targetThreadId);
          if (!target) return { ok: false, error: 'Thread not found' };
          if (!spec || typeof spec !== 'object') return { ok: false, error: 'Tab spec object is required' };
          if (!state.studyAnnotations || typeof state.studyAnnotations !== 'object') {
            state.studyAnnotations = {};
          }
          const nbKey = getNotebookStorageKeyForThread(targetThreadId);
          if (!state.studyAnnotations[nbKey] || typeof state.studyAnnotations[nbKey] !== 'object') {
            state.studyAnnotations[nbKey] = {};
          }
          const prevSheet = state.studyAnnotations[nbKey].__sheet__ && typeof state.studyAnnotations[nbKey].__sheet__ === 'object'
            ? state.studyAnnotations[nbKey].__sheet__
            : {};
          const now = Date.now();
          const content = String(spec.content ?? '').slice(0, 60000);
          const cleanTitle = String(spec.title || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 40);
          if (spec.id === 'cheatsheet' || cleanTitle.toLowerCase() === 'cheatsheet') {
            state.studyAnnotations[nbKey].__sheet__ = {
              ...prevSheet,
              sheet: content,
              updatedAt: now,
            };
            await persistState();
            return { ok: true, threadId: targetThreadId, tabId: 'cheatsheet', title: 'Cheatsheet' };
          }
          const tabs = Array.isArray(prevSheet.tabs) ? prevSheet.tabs.slice() : [];
          let idx = -1;
          if (spec.id) idx = tabs.findIndex((t) => t && t.id === spec.id);
          if (idx === -1 && cleanTitle) idx = tabs.findIndex((t) => t && String(t.title || '').toLowerCase() === cleanTitle.toLowerCase());
          let tabId;
          let finalTitle;
          if (idx >= 0) {
            tabId = tabs[idx].id;
            finalTitle = cleanTitle || tabs[idx].title || `Note ${idx + 1}`;
            tabs[idx] = { ...tabs[idx], title: finalTitle, content, updatedAt: now };
          } else {
            if (tabs.length >= 24) return { ok: false, error: 'Maximum of 24 custom notebook tabs reached' };
            tabId = `tab-${createId().slice(0, 12)}`;
            finalTitle = cleanTitle || `Note ${tabs.length + 1}`;
            tabs.push({ id: tabId, title: finalTitle, content, updatedAt: now });
          }
          state.studyAnnotations[nbKey].__sheet__ = {
            ...prevSheet,
            tabs,
            updatedAt: now,
          };
          await persistState();
          return { ok: true, threadId: targetThreadId, tabId, title: finalTitle };
        },
        setHighlightLabels: async (targetThreadId, labels) => {
          const target = (state.threads || []).find((t) => t && t.id === targetThreadId);
          if (!target) return { ok: false, error: 'Thread not found' };
          if (!labels || typeof labels !== 'object') return { ok: false, error: 'Labels object is required' };
          if (!state.studyAnnotations || typeof state.studyAnnotations !== 'object') {
            state.studyAnnotations = {};
          }
          const nbKey = getNotebookStorageKeyForThread(targetThreadId);
          if (!state.studyAnnotations[nbKey] || typeof state.studyAnnotations[nbKey] !== 'object') {
            state.studyAnnotations[nbKey] = {};
          }
          const prevSheet = state.studyAnnotations[nbKey].__sheet__ && typeof state.studyAnnotations[nbKey].__sheet__ === 'object'
            ? state.studyAnnotations[nbKey].__sheet__
            : {};
          const mergedRaw = { ...(prevSheet.colorLabels || {}), ...labels };
          const clean = window.ThreadsDomain.sanitizeStudyHighlightLabels(mergedRaw);
          state.studyAnnotations[nbKey].__sheet__ = {
            ...prevSheet,
            colorLabels: clean,
            updatedAt: Date.now(),
          };
          await persistState();
          return {
            ok: true,
            threadId: targetThreadId,
            colorLabels: window.ThreadsDomain.resolveStudyHighlightLabels(clean),
          };
        },
        reportFeatureRequest: async (spec) => {
          const summary = String((spec && spec.summary) || '').trim();
          if (!summary) return { ok: false, error: 'Feature request summary is required' };
          if (!window.ThreadsSupport || !window.ThreadsSupport.sendToDeveloperSupport) {
            return { ok: false, error: 'Support delivery unavailable' };
          }
          const ident = await ensureIdentity();
          const aiMeta = window.ThreadsDomain.parseAiAssistantRole
            ? window.ThreadsDomain.parseAiAssistantRole(ident && ident.role)
            : { worksFor: '' };
          const payload = window.ThreadsDomain.formatAssistantFeatureRequest({
            summary,
            details: (spec && spec.details) || '',
            requestedBy: (spec && spec.requestedBy) || aiMeta.worksFor || '',
            assistantName: (ident && ident.displayName) || '',
            assistantFp: (ident && ident.fingerprint) || '',
          });
          const sent = await window.ThreadsSupport.sendToDeveloperSupport(payload, {
            successToast: '✓ Feature request sent to Threads Support',
          });
          return { ok: Boolean(sent), sent: Boolean(sent) };
        },
        publishBrowseListing: async (targetThreadId, opts = {}) => {
          const target = (state.threads || []).find((t) => t && t.id === targetThreadId);
          if (!target || (target.sync && target.sync.readOnly)) {
            return { ok: false, error: 'Thread not found or read-only' };
          }
          const firstMsg = (target.messages || []).find((m) => m && m.kind !== 'system' && m.kind !== 'revision' && String(m.text || '').trim());
          const firstText = firstMsg ? String(firstMsg.text).trim() : '';
          const cat = window.ThreadsDomain.BROWSE_LISTING_CATEGORIES.includes(opts.category)
            ? opts.category
            : (target.listingCategory || 'equipment');
          const trust = window.ThreadsDomain.evaluateAidRequestTrust(firstText, {
            category: cat,
            fallbackTitle: target.title,
            locationOverride: opts.locationOverride || '',
          });
          if (!firstText || !window.ThreadsDomain.hasMinimumListingContent(firstText, 15)) {
            return { ok: false, error: 'Add more details before publishing to Browse.', trust };
          }
          if (!target.verifiable) {
            const ident = await ensureIdentity();
            const existingMsgs = Array.isArray(target.messages) ? target.messages.slice() : [];
            target.verifiable = true;
            target.genesisHash = await window.ThreadsChain.computeGenesisHash(target);
            target.anchors = target.anchors || [];
            target.messages = [];
            for (const m of existingMsgs) {
              const signed = await window.ThreadsChain.createSignedNode({
                thread: target,
                identity: ident,
                text: m.text || '',
                attachments: m.attachments || [],
                kind: m.kind || 'message',
                ledger: m.ledger || null,
                id: m.id || createId(),
              });
              target.messages.push(signed);
            }
          }
          target.listingCategory = cat;
          const ok = await autoListThreadOnBrowseBoard(target, firstText, {
            locationOverride: opts.locationOverride || '',
          });
          if (!ok) {
            return { ok: false, error: 'Could not publish listing to Browse.', trust };
          }
          await persistState();
          renderThreadList();
          const tab = cat === 'course' ? 'courses' : cat === 'skills' ? 'teachers' : cat === 'other' ? 'other' : 'donations';
          const base = `${window.location.origin}${window.location.pathname}`.replace(/\/[^/]*$/, '/');
          return {
            ok: true,
            listingId: target.listingId,
            category: cat,
            browseUrl: `${base}directory.html?tab=${tab}`,
            trust,
          };
        },
        exportCourseForThread: (threadId) => {
          const th = threadId
            ? (state.threads || []).find((x) => x && x.id === threadId)
            : getActiveThread();
          if (!th) return null;
          const nbKey = getNotebookStorageKeyForThread(th.id);
          return window.ThreadsDomain.exportCourseBundleFromThreads({
            title: th.title,
            color: th.color,
            lecturesThread: th,
            studyMap: state.studyAnnotations ? (state.studyAnnotations[nbKey] || state.studyAnnotations[th.id]) : null,
          });
        },
      });
    }

    // Broadcast Channels & Reactions controller (extracted to broadcast-controller.js)
    if (isFeature('broadcast') && window.ThreadsBroadcast) {
      window.ThreadsBroadcast.init({
        el,
        engine,
        getActiveThread,
        getEffectiveRelayUrl,
        ensureIdentity,
        requireNamedIdentity,
        createThread,
        openSyncModal,
        persistState,
        renderThreadList,
        renderActiveThread,
        selectThread,
        syncPushThread,
        showToast,
      });
    }

    // View-Once & Disappearing Messages controller (extracted to ephemeral-controller.js)
    if (isFeature('ephemeral') && window.ThreadsEphemeral) {
      window.ThreadsEphemeral.init({
        el,
        getActiveThread,
        persistState,
        renderThreadList,
        renderActiveThread,
        showToast,
      });
    }

    // Save as Template Modal
    if (el.saveTemplateCloseBtn) el.saveTemplateCloseBtn.addEventListener('click', closeSaveTemplateModal);
    if (el.saveTemplateCancelBtn) el.saveTemplateCancelBtn.addEventListener('click', closeSaveTemplateModal);
    if (el.saveTemplateForm) el.saveTemplateForm.addEventListener('submit', handleSaveTemplateSubmit);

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
        if (isRelayNetworkingActive()) {
          syncPullAllSyncedThreads({ silent: true });
        }
      }
    });

    // Single delegated backdrop-click handler for all native <dialog> modals
    let backdropDownTarget = null;
    document.addEventListener('mousedown', (e) => {
      backdropDownTarget = e.target && e.target.tagName === 'DIALOG' ? e.target : null;
    });
    document.addEventListener('click', (e) => {
      const dlg = e.target;
      const wasDown = backdropDownTarget === dlg;
      backdropDownTarget = null;
      if (!wasDown || !dlg || dlg.tagName !== 'DIALOG' || !dlg.open || dlg.classList.contains('lightbox')) return;
      const r = dlg.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inside) window.ThreadsUI.closeDialog(dlg);
    });

    // Global keyboard shortcuts (native <dialog> & popover handle Escape automatically)
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const hasOpenDialog = Boolean(document.querySelector('dialog[open]'));
        if (hasOpenDialog) return;
        const expandedEmbed = document.querySelector('.md-embed-card.is-expanded .md-embed-expand-btn');
        if (expandedEmbed) {
          expandedEmbed.click();
        } else if (window.ThreadsClassroom && window.ThreadsClassroom.isProjectorOpen()) {
          window.ThreadsClassroom.closePollProjector();
        } else if (window.ThreadsStudyLayer && window.ThreadsStudyLayer.isModalOpen && window.ThreadsStudyLayer.isModalOpen()) {
          window.ThreadsStudyLayer.closeModals();
        } else if (window.ThreadsStudyLayer && window.ThreadsStudyLayer.isToolbarOpen && window.ThreadsStudyLayer.isToolbarOpen()) {
          window.ThreadsStudyLayer.hideToolbar();
        } else if (threadFindOpen) {
          closeThreadFind();
        } else if (el.searchWrap && el.searchWrap.classList.contains('is-open')) {
          setRailSearchOpen(false);
        } else if (editingMessageId) {
          cancelEdit();
        }
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'f' &&
        el.lockScreen.hidden &&
        state.activeThreadId &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault();
        openThreadFind({ defaultScope: isSplitPaneVisible() ? 'chapter' : 'all' });
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && el.lockScreen.hidden) {
        e.preventDefault();
        setRailSearchOpen(true);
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

  async function handleStarterParam() {
    const params = new URLSearchParams(window.location.search);
    const starter = (params.get('starter') || '').trim().toLowerCase();
    if (!starter || !['learning', 'community', 'village'].includes(starter)) return;
    if (window.history && window.history.replaceState) {
      window.history.replaceState({}, '', window.location.pathname + window.location.hash);
    }
    if (typeof launchStarterBroadcastChannel === 'function') {
      await launchStarterBroadcastChannel(starter);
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

  function triggerAddToHomeScreen() { return window.ThreadsPwaBanners.triggerAddToHomeScreen(); }

  function initPaneResizers() {
    const PANE_KEY = 'threads_pane_widths_v2';
    const SPLIT_DEFAULT = 500;
    const SNAP_EDGE_PX = 64;

    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const isRtl = () => document.documentElement.dir === 'rtl';

    let prefs = {
      splitChatWidth: SPLIT_DEFAULT,
      splitChatCollapsed: false,
      splitEditorCollapsed: false,
    };

    try {
      const saved = JSON.parse(localStorage.getItem(PANE_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        if (Number.isFinite(saved.splitChatWidth) && saved.splitChatWidth >= 0) {
          prefs.splitChatWidth = Math.round(saved.splitChatWidth);
        }
        prefs.splitChatCollapsed = Boolean(saved.splitChatCollapsed);
        prefs.splitEditorCollapsed = Boolean(saved.splitEditorCollapsed);
        if (prefs.splitChatCollapsed && prefs.splitEditorCollapsed) {
          prefs.splitEditorCollapsed = false;
        }
      }
    } catch {
      // ignore restricted storage
    }

    const savePrefs = () => {
      try {
        localStorage.setItem(PANE_KEY, JSON.stringify(prefs));
      } catch {
        // ignore restricted storage
      }
    };

    const applyPrefs = () => {
      if (el.chatWorkspace) {
        el.chatWorkspace.style.setProperty('--split-chat-width', `${prefs.splitChatWidth}px`);
        el.chatWorkspace.classList.toggle('chat-col-collapsed', Boolean(prefs.splitChatCollapsed));
        el.chatWorkspace.classList.toggle('split-editor-collapsed', Boolean(prefs.splitEditorCollapsed));
      }
      if (el.splitResizer) {
        if (prefs.splitChatCollapsed) {
          el.splitResizer.title = 'Drag right or double-click to reopen messages';
        } else if (prefs.splitEditorCollapsed) {
          el.splitResizer.title = 'Drag left or double-click to reopen editor';
        } else {
          el.splitResizer.title = 'Drag to resize · Double-click to reset';
        }
      }
    };

    applyPrefs();

    const attachDrag = (handle, handlers) => {
      if (window.ThreadsUI && window.ThreadsUI.attachPaneResizer) {
        window.ThreadsUI.attachPaneResizer(handle, handlers);
      }
    };

    attachDrag(el.splitResizer, {
      onMove(ev) {
        if (!el.chatWorkspace) return;
        const rect = el.chatWorkspace.getBoundingClientRect();
        const raw = isRtl() ? rect.right - ev.clientX : ev.clientX - rect.left;
        if (raw <= SNAP_EDGE_PX) {
          prefs.splitChatCollapsed = true;
          prefs.splitEditorCollapsed = false;
        } else if (raw >= rect.width - SNAP_EDGE_PX) {
          prefs.splitChatCollapsed = false;
          prefs.splitEditorCollapsed = true;
        } else {
          prefs.splitChatCollapsed = false;
          prefs.splitEditorCollapsed = false;
          prefs.splitChatWidth = Math.round(raw);
        }
        applyPrefs();
      },
      onEnd: savePrefs,
      onDblClick() {
        prefs.splitChatCollapsed = false;
        prefs.splitEditorCollapsed = false;
        prefs.splitChatWidth = SPLIT_DEFAULT;
        applyPrefs();
        savePrefs();
      },
      onKeyStep(delta) {
        const totalW = el.chatWorkspace
          ? Math.round(el.chatWorkspace.getBoundingClientRect().width)
          : 1200;
        const cur = prefs.splitChatCollapsed
          ? 0
          : prefs.splitEditorCollapsed
            ? totalW
            : prefs.splitChatWidth;
        const next = clamp(cur + delta, 0, totalW);
        if (next <= SNAP_EDGE_PX) {
          prefs.splitChatCollapsed = true;
          prefs.splitEditorCollapsed = false;
        } else if (next >= totalW - SNAP_EDGE_PX) {
          prefs.splitChatCollapsed = false;
          prefs.splitEditorCollapsed = true;
        } else {
          prefs.splitChatCollapsed = false;
          prefs.splitEditorCollapsed = false;
          prefs.splitChatWidth = Math.round(next);
        }
        applyPrefs();
        savePrefs();
      },
    });
  }

  function initStudyLayer() {
    state.studyAnnotations = window.ThreadsDomain.sanitizeStudyAnnotations(state.studyAnnotations);
    if (isFeature('studyLayer') && window.ThreadsStudyLayer) {
      window.ThreadsStudyLayer.init({
        getState: () => state,
        persistState,
        getActiveThread,
        getActiveWorkspaceId: () => state.activeWorkspaceId || 'personal',
        getActiveWorkspace,
        getWorkspaceById: (id) => getWorkspaces().find((w) => w && w.id === id) || null,
        getWorkspaceThreads: (wsId) =>
          window.ThreadsDomain && window.ThreadsDomain.filterThreadsByWorkspace
            ? window.ThreadsDomain.filterThreadsByWorkspace(state.threads, wsId || state.activeWorkspaceId, getWorkspaces())
            : (state.threads || []).filter(Boolean),
        getStudyThreads: (wsId = null) => getClusterStudyThreads(wsId),
        ensureStudyThreadForWorkspace: (wsId, wsName) => ensureClusterStudyThread(wsId, wsName),
        onStudyThreadMutated: () => {
          renderThreadList();
          const cur = getActiveThread();
          if (cur && cur.isStudyThread) renderMessages(cur, { scrollToBottom: false });
        },
        onStudyBarChanged: () => {
          const openId = window.ThreadsStudyLayer && window.ThreadsStudyLayer.getOpenStudyThreadId
            ? window.ThreadsStudyLayer.getOpenStudyThreadId()
            : null;
          if (openId && el.threadList && !el.threadList.querySelector(`.cluster-study-item[data-study-thread-id="${openId}"]`)) {
            renderThreadList();
          } else {
            syncClusterStudyActiveState(getActiveThread());
          }
        },
        onStudyModalClosed: async (wsId) => {
          if (wsId && wsId !== 'personal') {
            const pruned = await pruneEmptyClusterIfUnused(wsId);
            if (pruned) renderThreadList();
          }
        },
        onSelectThreadNode: (threadId, msgId) => {
          if (!threadId) return;
          selectThread(threadId);
          const th = getActiveThread();
          if (th && msgId && window.innerWidth >= 1025) {
            window.ThreadsSplitEditor.setSplitNode(msgId, { isNewDraft: false, preview: true });
            renderSplitEditorPane(th);
          } else if (
            th && msgId && window.innerWidth < 1025 &&
            window.ThreadsSplitEditor.isMobileChapterMode &&
            window.ThreadsSplitEditor.isMobileChapterMode()
          ) {
            window.ThreadsSplitEditor.openMobileChapter(msgId, th);
          }
        },
        getSplitNodeId: () => window.ThreadsSplitEditor.getSplitNodeId(),
        onSelectSplitNode: (msgId) => {
          const th = getActiveThread();
          if (!th || !msgId) return;
          window.ThreadsSplitEditor.setSplitNode(msgId, { isNewDraft: false, preview: true });
          renderSplitEditorPane(th);
        },
        renderMessages,
        exportMarkdownAsPdf,
        listShareableThreads: (excludeStudyThreadId = null) => {
          const myFp = (signingIdentity && signingIdentity.fingerprint ? signingIdentity.fingerprint : '').toLowerCase();
          return state.threads
            .filter((t) => {
              if (!t || t.archived || (t.sync && t.sync.readOnly) || isThreadBlocked(t)) return false;
              if (excludeStudyThreadId && t.id === excludeStudyThreadId) return false;
              if (
                t.verifiable &&
                window.ThreadsDomain &&
                window.ThreadsDomain.canMemberPost &&
                !window.ThreadsDomain.canMemberPost(t, myFp)
              ) {
                return false;
              }
              return true;
            })
            .map((t) => ({
              id: t.id,
              title: t.isStudyThread ? `${t.title || 'Study'} (Study Thread)` : (t.title || 'Untitled Thread'),
              isStudyThread: Boolean(t.isStudyThread),
            }));
        },
        shareMarkdownToThread: async (targetThreadId, markdown, tabTitle = '') => {
          const target = state.threads.find((t) => t && t.id === targetThreadId);
          if (!target || (target.sync && target.sync.readOnly)) {
            return { ok: false, error: 'Target thread is read-only or unavailable' };
          }
          const cleanMd = String(markdown || '').trim();
          if (!cleanMd) return { ok: false, error: 'Nothing to share' };
          const now = Date.now();
          if (target.isStudyThread) {
            if (!Array.isArray(target.messages)) target.messages = [];
            const cleanTitle = String(tabTitle || 'Shared Note').trim().slice(0, 40) || 'Shared Note';
            target.messages.push({
              id: createId(),
              kind: 'message',
              title: cleanTitle,
              text: cleanMd,
              createdAt: now,
              editedAt: now,
              attachments: [],
            });
            target.studySyncedAt = now;
            target.updatedAt = now;
          } else if (target.verifiable) {
            const ident = await ensureIdentity();
            const node = await window.ThreadsChain.createSignedNode({
              thread: target,
              identity: ident,
              text: cleanMd,
              kind: 'note',
              id: createId(),
            });
            target.messages.push(node);
            target.updatedAt = node.createdAt;
          } else {
            target.messages.push({ id: createId(), text: cleanMd, createdAt: now, attachments: [] });
            target.updatedAt = now;
          }
          await persistState();
          if (target.sync) syncPushThread(target);
          renderThreadList();
          if (target.id === state.activeThreadId) {
            renderMessages(target, { scrollToBottom: true });
          }
          return { ok: true, title: target.title || 'thread' };
        },
        showToast,
        createId,
        updateStudyFilterBar,
      });
    }
  }

  let multiTabSubscribed = false;

  function subscribeMultiTabChanges() {
    if (multiTabSubscribed || !window.ThreadsStorage || typeof window.ThreadsStorage.onExternalChange !== 'function') return;
    multiTabSubscribed = true;
    window.ThreadsStorage.onExternalChange((delta) => {
      if (!delta) return;
      if (delta.cleared) {
        state = window.ThreadsStorage.defaultState();
        if (window.ThreadsDomain && window.ThreadsDomain.ensureWorkspacesState) {
          window.ThreadsDomain.ensureWorkspacesState(state);
        }
        el.app.setAttribute('data-view', 'list');
        render();
        return;
      }
      if (delta.config) {
        if (Array.isArray(delta.config.blockedContacts)) state.blockedContacts = delta.config.blockedContacts;
        if (Array.isArray(delta.config.customTemplates)) {
          state.customTemplates = window.ThreadsDomain.sanitizeCustomTemplates(delta.config.customTemplates);
        }
      }
      let wsChanged = false;
      if (Array.isArray(delta.workspaces) && delta.workspaces.length > 0) {
        const wsList = getWorkspaces();
        for (const ws of delta.workspaces) {
          const idx = wsList.findIndex((w) => w && w.id === ws.id);
          if (idx >= 0) wsList[idx] = ws;
          else wsList.push(ws);
          wsChanged = true;
        }
        state.workspaces = wsList;
      }
      if (Array.isArray(delta.deletedWorkspaces) && delta.deletedWorkspaces.length > 0) {
        const delSet = new Set(delta.deletedWorkspaces);
        state.workspaces = getWorkspaces().filter((w) => !delSet.has(w.id));
        if (delSet.has(state.activeWorkspaceId)) state.activeWorkspaceId = 'personal';
        wsChanged = true;
      }
      if (wsChanged && window.ThreadsDomain && window.ThreadsDomain.ensureWorkspacesState) {
        window.ThreadsDomain.ensureWorkspacesState(state);
      }
      let activeThreadUpdated = false;
      if (Array.isArray(delta.deletedThreads) && delta.deletedThreads.length > 0) {
        const delSet = new Set(delta.deletedThreads);
        state.threads = (state.threads || []).filter((t) => t && !delSet.has(t.id));
        if (delSet.has(state.activeThreadId)) {
          state.activeThreadId = null;
          el.app.setAttribute('data-view', 'list');
        }
      }
      if (Array.isArray(delta.threads) && delta.threads.length > 0) {
        const nextThreads = Array.isArray(state.threads) ? state.threads.slice() : [];
        for (const th of delta.threads) {
          const idx = nextThreads.findIndex((t) => t && t.id === th.id);
          if (idx >= 0) nextThreads[idx] = th;
          else nextThreads.unshift(th);
          if (th.id === state.activeThreadId) activeThreadUpdated = true;
        }
        state.threads = nextThreads;
      }
      if (Array.isArray(delta.deletedNotebooks) && delta.deletedNotebooks.length > 0 && state.studyAnnotations) {
        for (const tid of delta.deletedNotebooks) delete state.studyAnnotations[tid];
      }
      if (Array.isArray(delta.notebooks) && delta.notebooks.length > 0) {
        if (!state.studyAnnotations || typeof state.studyAnnotations !== 'object') state.studyAnnotations = {};
        for (const rec of delta.notebooks) {
          if (rec && rec.threadId && rec.data) state.studyAnnotations[rec.threadId] = rec.data;
        }
      }
      if (Array.isArray(delta.deletedDrafts) && delta.deletedDrafts.length > 0) {
        for (const tid of delta.deletedDrafts) {
          if (state.drafts) delete state.drafts[tid];
          if (state.draftMedia) delete state.draftMedia[tid];
        }
      }
      if (Array.isArray(delta.drafts) && delta.drafts.length > 0) {
        if (!state.drafts) state.drafts = {};
        if (!state.draftMedia) state.draftMedia = {};
        for (const rec of delta.drafts) {
          if (!rec || !rec.threadId) continue;
          if (rec.text) state.drafts[rec.threadId] = rec.text;
          else delete state.drafts[rec.threadId];
          if (Array.isArray(rec.media) && rec.media.length > 0) state.draftMedia[rec.threadId] = rec.media;
          else delete state.draftMedia[rec.threadId];
        }
      }
      renderThreadList();
      if (activeThreadUpdated && state.activeThreadId) {
        renderActiveThread({ scrollToBottom: false });
      }
    });
  }

  // ---------- Init ----------
  function initCoreControllers() {
    if (window.ThreadsScheduleController) {
      window.ThreadsScheduleController.init({
        getState: () => state,
        getWorkspaces,
        persistState,
        selectThread,
        jumpToNode: (nodeId) => {
          const row = document.querySelector(`#messages-list .message-row[data-message-id="${nodeId}"]`);
          if (row && row.scrollIntoView) row.scrollIntoView({ behavior: 'smooth', block: 'center' });
        },
        showToast,
      });
    }
    if (window.ThreadsWorkspaceController) {
      window.ThreadsWorkspaceController.init({
        el,
        getState: () => state,
        persistState,
        renderThreadList,
        renderActiveThread,
        closeDropdowns,
        showToast,
        createId,
        getThreadDisplayTitle,
      });
    }
    if (window.ThreadsSyncController) {
      window.ThreadsSyncController.init({
        el,
        defaultRelayUrl: DEFAULT_RELAY_URL,
        getState: () => state,
        getSyncConfig: () => syncConfig,
        setSyncConfig: (cfg) => { syncConfig = cfg; },
        engine: () => engine,
        getActiveThread,
        getNotebookStorageKeyForThread,
        tagActiveWorkspace,
        ensureWorkspaceForImport,
        onCourseScheduleJoined: (wsId, schedule) => {
          if (window.ThreadsScheduleController && window.ThreadsScheduleController.openScheduleModal) {
            window.ThreadsScheduleController.openScheduleModal(wsId, { isOnboarding: true, schedule });
          }
        },
        openOrCreateContactThread,
        setActiveThreadTab: (tab) => { activeThreadTab = tab; },
        resizeComposer,
        updateSendButton,
        persistState,
        render,
        renderThreadList,
        renderActiveThread,
        selectThread,
        syncThreadUrlHash,
        closeDropdowns,
        getMessagePreviewText,
        showToast,
        createId,
        t,
      });
    }
    if (window.ThreadsSecurityController) {
      window.ThreadsSecurityController.init({
        el,
        getState: () => state,
        engine: () => engine,
        getActiveThread,
        getThreadContactFp,
        getThreadDisplayTitle,
        renderThreadList,
        renderActiveThread,
        closeDropdowns,
        updatePrivacyIndicators,
        showToast,
        onBeforeLock: () => {
          closeLightbox();
          cancelEdit();
          clearPendingAttachments();
          if (window.ThreadsMediaController.isRecordingAudio()) stopRecording(false);
          stopSyncPolling();
          clearTimeout(draftSaveTimer);
          draftThreadId = null;
          revokeRenderedUrls();
          state = window.ThreadsStorage.defaultState();
          signingIdentity = null;
          publishConfig = null;
          syncConfig = null;
        },
        onUnlocked: async (unlockedState) => {
          state = unlockedState;
          if (window.ThreadsDomain && window.ThreadsDomain.ensureWorkspacesState) {
            window.ThreadsDomain.ensureWorkspacesState(state);
          }
          if (window.ThreadsDomain && window.ThreadsDomain.migrateLegacyNotebooksToWorkspaces) {
            window.ThreadsDomain.migrateLegacyNotebooksToWorkspaces(state);
          }
          subscribeMultiTabChanges();
          state.customTemplates = window.ThreadsDomain.sanitizeCustomTemplates(state.customTemplates);
          initStudyLayer();
          const ident = await ensureIdentity().catch(() => null);
          if (el.menuPublicIdLabel && ident && ident.fingerprint) {
            el.menuPublicIdLabel.textContent = ident.fingerprint;
          }
          publishConfig = await window.ThreadsStorage.getPublishConfig();
          syncConfig = await window.ThreadsStorage.getSyncConfig();
          renderInitialActiveView(loadReadingPos());
        },
      });
    }
  }

  function renderInitialActiveView(savedPos) {
    updatePrivacyIndicators();
    updateBlockedContactsMenu();
    if (window.ThreadsScheduleController && window.ThreadsScheduleController.renderBanner) {
      window.ThreadsScheduleController.renderBanner();
    }
    renderThreadList();
    updateDocumentTitleUnread();
    syncMutedChannelsToPushCache();
    const activeThread = state.activeThreadId ? getActiveThread() : null;
    if (activeThread) {
      el.app.setAttribute('data-view', 'chat');
      const displayMsgs =
        activeThread.verifiable && window.ThreadsChain && window.ThreadsChain.resolveRevisions
          ? window.ThreadsChain.resolveRevisions(activeThread.messages || [])
          : (activeThread.messages || []);
      const rawAc = savedPos && savedPos.activeChapter;
      const ac =
        rawAc && rawAc.threadId === activeThread.id && displayMsgs.some((m) => m && m.id === rawAc.msgId)
          ? rawAc
          : null;
      const lastForThread =
        savedPos && savedPos.lastChapterByThread && savedPos.lastChapterByThread[activeThread.id];
      const savedChapterId =
        (ac && ac.msgId) ||
        (lastForThread && displayMsgs.some((m) => m && m.id === lastForThread) ? lastForThread : null);
      if (window.innerWidth < 1025 && ac && ac.mobileFocus) {
        renderActiveThread({ scrollToBottom: false });
        if (window.ThreadsSplitEditor && window.ThreadsSplitEditor.openMobileChapter) {
          window.ThreadsSplitEditor.openMobileChapter(ac.msgId, activeThread);
        }
      } else {
        if (window.innerWidth >= 1025 && savedChapterId && window.ThreadsSplitEditor && window.ThreadsSplitEditor.setSplitNode) {
          window.ThreadsSplitEditor.setSplitNode(savedChapterId, { isNewDraft: false, preview: true });
        }
        const savedChatTop = getSavedThreadScroll(activeThread.id);
        renderActiveThread({ scrollToBottom: savedChatTop === null });
        if (savedChatTop !== null) {
          restoreScrollElement(el.messagesContainer, savedChatTop);
        }
      }
    } else {
      el.app.setAttribute('data-view', 'list');
      renderActiveThread();
    }
    restartSyncPolling();
  }

  async function init() {
    initCoreControllers();
    initTheme();
    initPaneResizers();
    window.ThreadsPwaBanners.init({ el, showToast });
    if (window.ThreadsI18n) {
      window.ThreadsI18n.applyDomTranslations();
      updateLangButton();
      updateThemeLabel();
    }
    bindEvents();
    registerServiceWorker();
    const activeDev = getActiveDevGithub();
    if (activeDev) {
      showToast(`🛠 Developer Test Mode active (@${activeDev})`, 4000);
    }

    try {
      const result = await window.ThreadsStorage.init();
      if (window.ThreadsStorage.requestPersistentStorage) {
        window.ThreadsStorage.requestPersistentStorage().catch(() => {});
      }
      if (window.ThreadsStorage.getStorageQuota) {
        window.ThreadsStorage.getStorageQuota()
          .then((q) => {
            if (q && q.supported && q.percent >= 85) {
              showToast(`⚠ Local storage is ${q.percent}% full — clean unused media or save a backup.`, 5500);
            }
          })
          .catch(() => {});
      }
      if (result.locked) {
        updatePrivacyIndicators();
        el.lockScreen.hidden = false;
        requestAnimationFrame(() => el.unlockInput.focus());
        return;
      }

      state = result.state;
      if (window.ThreadsDomain && window.ThreadsDomain.ensureWorkspacesState) {
        window.ThreadsDomain.ensureWorkspacesState(state);
      }
      if (window.ThreadsDomain && window.ThreadsDomain.migrateLegacyNotebooksToWorkspaces) {
        if (window.ThreadsDomain.migrateLegacyNotebooksToWorkspaces(state)) {
          await persistState();
        }
      }
      subscribeMultiTabChanges();
      state.customTemplates = window.ThreadsDomain.sanitizeCustomTemplates(state.customTemplates);
      initStudyLayer();
      // Seed a single private Sandbox playground on first visit
      try {
        const SEEDED_KEY = 'threads_sandbox_seeded_v1';
        if (state.threads.length === 0 && !localStorage.getItem(SEEDED_KEY)) {
          state.threads.unshift(createSandboxThreadRecord());
          localStorage.setItem(SEEDED_KEY, '1');
          await persistState();
        }
        const STUDY_SEEDED_KEY = 'threads_study_thread_seeded_v1';
        if (!state.threads.some((t) => t && t.isStudyThread) && !localStorage.getItem(STUDY_SEEDED_KEY)) {
          state.threads.push(createStudyThreadRecord({ title: 'Personal', workspaceId: 'personal', isDefault: true }));
          localStorage.setItem(STUDY_SEEDED_KEY, '1');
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
      const startupReadingPos = loadReadingPos();
      const startupSearchParams = new URLSearchParams(window.location.search);
      const hasStartupActionParam = Boolean(
        startupSearchParams.get('template') ||
        startupSearchParams.get('starter') ||
        startupSearchParams.get('action') ||
        startupSearchParams.get('templates')
      );
      const hashThreadMatch = (window.location.hash || '').match(/^#\/thread\/([^/?#]+)$/);
      if (hashThreadMatch) {
        const hashThreadId = decodeURIComponent(hashThreadMatch[1]);
        const targetThread = state.threads.find((t) => t.id === hashThreadId) || null;
        if (targetThread && window.ThreadsDomain && window.ThreadsDomain.getThreadWorkspaceId) {
          state.activeWorkspaceId = window.ThreadsDomain.getThreadWorkspaceId(targetThread, getWorkspaces());
        }
        state.activeThreadId = targetThread ? targetThread.id : null;
      } else if (
        !window.location.hash &&
        !hasStartupActionParam &&
        startupReadingPos.activeChapter &&
        startupReadingPos.activeChapter.mobileFocus
      ) {
        const targetThread =
          state.threads.find((t) => t.id === startupReadingPos.activeChapter.threadId) || null;
        if (targetThread) {
          if (window.ThreadsDomain && window.ThreadsDomain.getThreadWorkspaceId) {
            state.activeWorkspaceId = window.ThreadsDomain.getThreadWorkspaceId(targetThread, getWorkspaces());
          }
          state.activeThreadId = targetThread.id;
          syncThreadUrlHash(targetThread.id, { replace: true });
        } else {
          state.activeThreadId = null;
        }
      } else {
        // Stay on Home when refreshing "/" without a #/thread/<id> hash
        state.activeThreadId = null;
      }
      if (pruneEmptyDraftThreads(state.activeThreadId)) {
        persistState();
      }
      if (isFeature('calls') && window.ThreadsCall) {
        window.ThreadsCall.init({
          getRelayUrl: () =>
      window.ThreadsSyncController &&
      window.ThreadsSyncController.isRelayNetworkingActive &&
      window.ThreadsSyncController.isRelayNetworkingActive()
        ? getEffectiveRelayUrl()
        : '',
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
      }
      if (isFeature('push') && window.ThreadsPush) {
        window.ThreadsPush.init({
          getRelayUrl: () =>
      window.ThreadsSyncController &&
      window.ThreadsSyncController.isRelayNetworkingActive &&
      window.ThreadsSyncController.isRelayNetworkingActive()
        ? getEffectiveRelayUrl()
        : '',
          getIdentity: () => ensureIdentity(),
          showToast,
        });
        window.ThreadsPush.getPushStatus()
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
            if (msg.kind === 'call' && msg.channelId && isFeature('calls') && window.ThreadsCall) {
              window.ThreadsCall.pollIncomingCalls({ channelId: msg.channelId });
            } else if (msg.kind === 'message') {
              if (isRelayNetworkingActive()) {
          syncPullAllSyncedThreads({ silent: true });
        }
            }
          });
        }
      }
      renderInitialActiveView(startupReadingPos);
      await handleRecordHashParam();
      await handleFulfillParam();
      await handleIntroParam();
      await handleStarterParam();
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
