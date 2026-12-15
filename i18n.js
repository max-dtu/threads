(() => {
  'use strict';

  const LANG_KEY = 'threads_lang_v1';

  const DICT = {
    en: {
      appTitle: 'Threads',
      local: 'Local',
      encrypted: 'Encrypted',
      searchPlaceholder: 'Search threads or messages...',
      emptyHeading: 'Your private threads',
      emptyDesc:
        'Capture thoughts, photos, files, and voice notes in clean chat threads. Stored 100% locally on your device with optional password encryption.',
      newThread: 'New Thread',
      noThreads: 'No threads yet. Tap + to start one.',
      noMatches: 'No matching threads or messages.',
      noMessagesYet: 'No messages yet',
      emptyThread: 'Empty thread',
      menuPasswordLock: 'Password Lock',
      menuMyWebsite: 'My Website',
      menuYourName: 'Your Name & Role',
      menuOpenShared: 'Open Shared Record',
      menuRequestsBoard: 'Verified Requests Board',
      menuIntrosBoard: 'Vouched Introductions',
      menuCirclesBoard: 'Local Circles (4–6 Seats)',
      menuTemplates: 'Starter Templates',
      browseRequests: 'Browse Verified Requests',
      menuExportBackup: 'Export JSON backup',
      menuImportBackup: 'Import JSON backup',
      menuEraseAll: 'Erase all local data',
      menuRenameThread: 'Rename thread',
      menuExportMd: 'Export as Markdown',
      menuDeleteThread: 'Delete thread',
      lockAndTimestamp: 'Lock & Timestamp',
      timestamped: '✓ Timestamped',
      publish: 'Publish',
      published: 'Published',
      shared: 'Shared',
      tabMessages: 'Messages',
      tabGallery: 'Gallery',
      tabDocuments: 'Documents',
      tabAudio: 'Audio',
      signOff: 'Sign Off',
      askForProof: 'Ask for Proof',
      sendForReply: 'Send for Reply',
      pdfReport: 'PDF Report',
      techDetails: 'Technical details',
      hideTechDetails: 'Hide technical details',
      reTimestamp: 'Re-timestamp now',
      checking: 'Checking…',
      verifiedOk: '✓ Verified — Nothing altered',
      waitingProof: 'Waiting for photo proof',
      tamperedWarn: '⚠ Warning — Record was altered',
      step1Hint: 'Step 1: Fill in and send your first entry below to start this record.',
      stepWaitingHint: 'Waiting for reply: Click "Send for Reply" to share this file so the other person can attach their photo proof.',
      stepTimestampHint: 'Next step: Click "Lock & Timestamp" above to permanently prove today\'s date.',
      stepShareHint: 'Next step: Click "Send for Reply" to have a partner or witness sign off, or click "Publish" to share online.',
      kindNote: 'Note',
      kindLedger: 'Ledger +/-',
      kindDecision: 'Decision',
      dirIn: '+ In',
      dirOut: '- Out',
      amountPlaceholder: 'Amount',
      refPlaceholder: 'Ref (e.g. REF-4821)',
      autoBtn: 'Auto',
      composerPlaceholder: 'Write a message, or paste/drop files...',
      composerDecisionPlaceholder: 'Write the agreement or decision to sign...',
      composerLedgerPlaceholder: 'Optional note (e.g. invoice, donor note)...',
      editingMessage: 'Editing message',
      recordingHint: 'Recording voice note…',
      dropFilesHint: 'Drop files to attach locally',
      modalNewThread: 'New thread',
      modalRenameThread: 'Rename thread',
      starterTemplate: 'Starter template',
      threadNameLabel: 'Thread name',
      threadNamePlaceholder: 'e.g. Ideas, Groceries, School Request',
      accentLabel: 'Accent',
      tamperProofTitle: 'Tamper-Proof Record',
      tamperProofDesc: 'Messages are signed with your name and cannot be edited or deleted once sent.',
      cancel: 'Cancel',
      create: 'Create',
      save: 'Save',
      saveContinue: 'Save & Continue',
      whoSigningTitle: 'Who is signing this?',
      whoSigningDesc: 'Your name and role appear on every message you send in a Tamper-Proof Record so others know it truly came from you.',
      yourNameLabel: 'Your name',
      yourNamePlaceholder: 'e.g. Principal Ahmad',
      yourRoleLabel: 'Your role or organization (optional)',
      yourRolePlaceholder: 'e.g. Al-Noor School, Treasurer, Witness',
      showVerificationCode: 'Show verification code (for auditors)',
      uniqueVerId: 'Unique verification ID',
      copy: 'Copy',
      open: 'Open',
      settings: 'Settings',
      blurBtn: 'Blur',
      redactTitle: 'Blur Faces or Sensitive Info',
      redactDesc: 'Drag over faces, names, or ID numbers to permanently pixelate them before sending.',
      brushSize: 'Brush',
      undo: 'Undo',
      reset: 'Reset',
      saveRedacted: 'Apply Blur',
      noPhotosTitle: 'No photos yet',
      noPhotosSub: 'Paste, drop, or attach images in Messages to see them here.',
      noDocsTitle: 'No documents yet',
      noDocsSub: 'Attach PDFs, text files, or any document in Messages to see them here.',
      noAudioTitle: 'No audio yet',
      noAudioSub: 'Record a voice note or attach an audio file in Messages to see it here.',
      jump: 'Jump',
      today: 'Today',
      yesterday: 'Yesterday',
      photoLabel: 'Photo',
      voiceNoteLabel: 'Voice note',
      agreementBadge: 'Agreement / Decision',
      proofRequested: 'Proof Requested',
      signedOffBy: 'Signed off by',
      tpl_blank_name: 'Blank Thread',
      tpl_blank_sub: 'Private notes & chat',
      tpl_donation_name: 'Donation Fund',
      tpl_donation_sub: 'Public ledger & receipts',
      tpl_agreement_name: '2-Party Agreement',
      tpl_agreement_sub: 'Terms & mutual sign-off',
      tpl_governance_name: 'Group Governance',
      tpl_governance_sub: 'Decisions & member votes',
      tpl_care_name: 'Family Care Log',
      tpl_care_sub: 'Private handoff & meds',
      tpl_aid_name: 'Aid / Equipment',
      tpl_aid_sub: 'School & donation delivery',
      tpl_skills_name: 'Skill / Tutoring Circle',
      tpl_skills_sub: 'Women-led tutoring & crafts',
      tpl_intro_name: 'Vouched Introduction',
      tpl_intro_sub: 'Private, family-respectful intro',
      tpl_evidence_name: 'Evidence / Witness',
      tpl_evidence_sub: 'Timestamped proof log',
    },
    ar: {
      appTitle: 'خيوط',
      local: 'محلي',
      encrypted: 'مشفّر',
      searchPlaceholder: 'ابحث في المحادثات أو الرسائل...',
      emptyHeading: 'محادثاتك الخاصة',
      emptyDesc:
        'سجّل أفكارك وصورك وملفاتك وملاحظاتك الصوتية في محادثات منظمة. تُحفظ جميع البيانات محلياً على جهازك فقط مع خيار التشفير بكلمة مرور.',
      newThread: 'محادثة جديدة',
      noThreads: 'لا توجد محادثات بعد. اضغط + لبدء محادثة.',
      noMatches: 'لا توجد نتائج مطابقة.',
      noMessagesYet: 'لا توجد رسائل بعد',
      emptyThread: 'محادثة فارغة',
      menuPasswordLock: 'قفل بكلمة مرور',
      menuMyWebsite: 'موقعي الإلكتروني',
      menuYourName: 'اسمك وصفتك',
      menuOpenShared: 'فتح سجل مشترك',
      menuRequestsBoard: 'قائمة الطلبات الموثّقة',
      menuIntrosBoard: 'التعارف العائلي الموثّق',
      menuCirclesBoard: 'دوائر محلية (٤–٦ مقاعد)',
      menuTemplates: 'قوالب جاهزة',
      browseRequests: 'تصفّح الطلبات الموثّقة',
      menuExportBackup: 'تصدير نسخة احتياطية JSON',
      menuImportBackup: 'استيراد نسخة احتياطية JSON',
      menuEraseAll: 'مسح جميع البيانات المحلية',
      menuRenameThread: 'إعادة تسمية المحادثة',
      menuExportMd: 'تصدير كملف Markdown',
      menuDeleteThread: 'حذف المحادثة',
      lockAndTimestamp: 'توثيق وختم زمني',
      timestamped: '✓ موثّق زمنياً',
      publish: 'نشر',
      published: 'منشور',
      shared: 'مشارك',
      tabMessages: 'الرسائل',
      tabGallery: 'المعرض',
      tabDocuments: 'المستندات',
      tabAudio: 'الصوتيات',
      signOff: 'اعتماد وتوقيع',
      askForProof: 'طلب إثبات',
      sendForReply: 'إرسال للرد',
      pdfReport: 'تقرير PDF',
      techDetails: 'تفاصيل تقنية',
      hideTechDetails: 'إخفاء التفاصيل التقنية',
      reTimestamp: 'تحديث الختم الزمني',
      checking: 'جارٍ التحقق…',
      verifiedOk: '✓ موثّق — لم يتم التعديل',
      waitingProof: 'بانتظار إثبات مصوّر',
      tamperedWarn: '⚠ تحذير — تم التلاعب بالسجل',
      step1Hint: 'الخطوة ١: اكتب وأرسل أول رسالة بالأسفل لبدء هذا السجل الموثّق.',
      stepWaitingHint: 'بانتظار الرد: اضغط "إرسال للرد" لإرسال الملف حتى يرفق الطرف الآخر صورة الإثبات.',
      stepTimestampHint: 'الخطوة التالية: اضغط "توثيق وختم زمني" بالأعلى لإثبات تاريخ اليوم بشكل دائم.',
      stepShareHint: 'الخطوة التالية: اضغط "إرسال للرد" ليوقّع الشريك أو الشاهد، أو اضغط "نشر" للمشاركة عبر الإنترنت.',
      kindNote: 'ملاحظة',
      kindLedger: 'حسابات +/-',
      kindDecision: 'قرار / اتفاق',
      dirIn: '+ وارد',
      dirOut: '- منصرف',
      amountPlaceholder: 'المبلغ',
      refPlaceholder: 'المرجع (مثال: REF-4821)',
      autoBtn: 'تلقائي',
      composerPlaceholder: 'اكتب رسالة، أو الصق/اسحب ملفات...',
      composerDecisionPlaceholder: 'اكتب الاتفاق أو القرار المراد توقيعه...',
      composerLedgerPlaceholder: 'ملاحظة اختيارية (مثال: فاتورة، متبرع)...',
      editingMessage: 'تعديل الرسالة',
      recordingHint: 'جارٍ تسجيل رسالة صوتية…',
      dropFilesHint: 'أفلت الملفات لإرفاقها محلياً',
      modalNewThread: 'محادثة جديدة',
      modalRenameThread: 'إعادة تسمية المحادثة',
      starterTemplate: 'قالب جاهز',
      threadNameLabel: 'اسم المحادثة',
      threadNamePlaceholder: 'مثال: طلب حواسيب للمدرسة، صندوق تبرعات',
      accentLabel: 'اللون',
      tamperProofTitle: 'سجل موثّق ضد التلاعب',
      tamperProofDesc: 'تُوقّع كل رسالة باسمك ولا يمكن تعديلها أو حذفها بعد إرسالها.',
      cancel: 'إلغاء',
      create: 'إنشاء',
      save: 'حفظ',
      saveContinue: 'حفظ ومتابعة',
      whoSigningTitle: 'من يقوم بالتوقيع؟',
      whoSigningDesc: 'سيظهر اسمك وصفتك على كل رسالة ترسلها في السجلات الموثّقة حتى يعرف الآخرون أنها صادرة منك فعلاً.',
      yourNameLabel: 'اسمك الكامل',
      yourNamePlaceholder: 'مثال: المدير أحمد',
      yourRoleLabel: 'صفتك أو الجهة (اختياري)',
      yourRolePlaceholder: 'مثال: مدرسة النور، أمين الصندوق، شاهد',
      showVerificationCode: 'عرض رمز التحقق (للمدققين)',
      uniqueVerId: 'معرّف التحقق الفريد',
      copy: 'نسخ',
      open: 'فتح',
      settings: 'إعدادات',
      blurBtn: 'طمس',
      redactTitle: 'طمس الوجوه أو البيانات الحساسة',
      redactDesc: 'اسحب إصبعك أو الفأرة فوق الوجوه أو أرقام الهوية لطمسها نهائياً قبل الإرسال.',
      brushSize: 'الحجم',
      undo: 'تراجع',
      reset: 'إعادة ضبط',
      saveRedacted: 'تطبيق الطمس',
      noPhotosTitle: 'لا توجد صور بعد',
      noPhotosSub: 'أرفق أو اسحب صوراً في الرسائل لتظهر هنا.',
      noDocsTitle: 'لا توجد مستندات بعد',
      noDocsSub: 'أرفق ملفات PDF أو مستندات في الرسائل لتظهر هنا.',
      noAudioTitle: 'لا توجد صوتيات بعد',
      noAudioSub: 'سجّل رسالة صوتية أو أرفق ملفاً صوتياً لتظهر هنا.',
      jump: 'انتقال',
      today: 'اليوم',
      yesterday: 'أمس',
      photoLabel: 'صورة',
      voiceNoteLabel: 'رسالة صوتية',
      agreementBadge: 'اتفاق / قرار',
      proofRequested: 'طلب إثبات',
      signedOffBy: 'تم الاعتماد والتوقيع من قِبل',
      tpl_blank_name: 'محادثة فارغة',
      tpl_blank_sub: 'ملاحظات ومحادثة خاصة',
      tpl_donation_name: 'صندوق تبرعات',
      tpl_donation_sub: 'حسابات عامة وإيصالات',
      tpl_agreement_name: 'اتفاق بين طرفين',
      tpl_agreement_sub: 'شروط وتوقيع متبادل',
      tpl_governance_name: 'قرارات جماعية',
      tpl_governance_sub: 'محاضر وتصويت الأعضاء',
      tpl_care_name: 'سجل رعاية عائلية',
      tpl_care_sub: 'متابعة الأدوية والرعاية',
      tpl_aid_name: 'تبرع معدات / مدارس',
      tpl_aid_sub: 'توثيق الطلب والتسليم',
      tpl_skills_name: 'حلقة مهارات وتعليم',
      tpl_skills_sub: 'تعليم عن بُعد وحرف نسائية',
      tpl_intro_name: 'تعارف عائلي موثّق',
      tpl_intro_sub: 'تعارف خاص ومشفّر بإشراف الأهل',
      tpl_evidence_name: 'توثيق شهادة / دليل',
      tpl_evidence_sub: 'سجل مؤرّخ بالصور والصوت',
    },
  };

  let currentLang = detectInitialLang();

  function detectInitialLang() {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      if (saved === 'en' || saved === 'ar') return saved;
    } catch {
      // ignore
    }
    if (typeof navigator !== 'undefined' && navigator.language && navigator.language.toLowerCase().startsWith('ar')) {
      return 'ar';
    }
    return 'en';
  }

  function getLang() {
    return currentLang;
  }

  function t(key) {
    return (DICT[currentLang] && DICT[currentLang][key]) || DICT.en[key] || key;
  }

  function applyDomTranslations() {
    document.documentElement.lang = currentLang;
    document.documentElement.dir = currentLang === 'ar' ? 'rtl' : 'ltr';

    document.querySelectorAll('[data-i18n]').forEach((node) => {
      const key = node.getAttribute('data-i18n');
      if (key) node.textContent = t(key);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((node) => {
      const key = node.getAttribute('data-i18n-placeholder');
      if (key) node.setAttribute('placeholder', t(key));
    });
  }

  function setLang(lang) {
    currentLang = lang === 'ar' ? 'ar' : 'en';
    try {
      localStorage.setItem(LANG_KEY, currentLang);
    } catch {
      // ignore
    }
    applyDomTranslations();
    return currentLang;
  }

  function toggleLang() {
    return setLang(currentLang === 'ar' ? 'en' : 'ar');
  }

  window.ThreadsI18n = {
    getLang,
    setLang,
    toggleLang,
    t,
    applyDomTranslations,
  };
})();
