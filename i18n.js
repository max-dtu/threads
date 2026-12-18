(() => {
  'use strict';

  const LANG_KEY = 'threads_lang_v1';

  const DICT = {
    en: {
      appTitle: 'Threads',
      browseBtn: 'Browse',
      local: 'Local',
      encrypted: 'Encrypted',
      searchPlaceholder: 'Search threads or messages...',
      emptyHeading: 'Welcome to Threads',
      emptyDesc:
        'Privacy-first, local-only messaging and verifiable community trust. Click Browse, + or More.',
      emptyDescLead: 'Privacy-first, local-only messaging and verifiable community trust.',
      emptyDescClick: 'Click',
      emptyBrowseLabel: 'Browse',
      emptyNewLabel: 'New Private Thread',
      emptyOrLabel: 'or',
      emptyMoreLabel: 'More',
      pillar1Title: 'Private Local Threads',
      pillar1Sub: 'Instant private notes & chat stored only on your device',
      pillar2Title: 'Transparent Donations',
      pillar2Sub: 'Vetted school laptop requests & community relief funds',
      pillar3Title: 'Services & Goods',
      pillar3Sub: 'Direct online tutoring, skills & handmade goods (0% platform cut)',
      pillar4Title: 'Vouched Introductions',
      pillar4Sub: 'Private, family-respectful intros (anonymous option)',
      pillar5Title: 'Local Circles (4–6 Seats)',
      pillar5Sub: 'Respectful, activity-first 3-week city mini-crews in Northern Europe',
      newThread: 'New Thread',
      noThreads: 'No threads yet. Tap + to start one.',
      noMatches: 'No matching threads or messages.',
      noMessagesYet: 'No messages yet',
      emptyThread: 'Empty thread',
      menuPasswordLock: 'Password Lock',
      menuMyWebsite: 'My Website',
      menuYourName: 'Your Name & Role',
      menuOpenShared: 'Open Shared Record',
      menuRequestsBoard: 'Browse Marketplace',
      menuIntrosBoard: 'Family Introductions (Private)',
      menuTemplates: 'Starter Templates',
      browseRequests: 'Browse Verified Requests',
      menuExportBackup: 'Export JSON backup',
      menuImportBackup: 'Import JSON backup',
      menuEraseAll: 'Erase all local data',
      menuRenameThread: 'Rename thread',
      menuExportMd: 'Export as Markdown',
      menuDeleteThread: 'Delete thread',
      lockAndTimestamp: 'Chain',
      timestamped: '✓ On Chain',
      publish: 'Publish',
      published: 'Published',
      shared: 'Shared',
      tabMessages: 'Messages',
      tabGallery: 'Gallery',
      tabDocuments: 'Documents',
      tabAudio: 'Audio',
      tabLinks: 'Links',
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
      stepTimestampHint: 'Next step: Click "Save Proof to Chain" above to anchor a private proof hash on Bitcoin (your messages stay private).',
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
      tpl_donation_name: 'Start a Donation Fund',
      tpl_donation_sub: 'Track donations, expenses & receipts',
      tpl_family_essentials_name: 'Request Anonymous Family Support',
      tpl_family_essentials_sub: 'Via voucher · no real names or photos',
      tpl_agreement_name: 'Write a Contract / Agreement',
      tpl_agreement_sub: 'Shared terms & signatures',
      tpl_governance_name: 'Log Group Decisions',
      tpl_governance_sub: 'Meeting rules & member votes',
      tpl_care_name: 'Track Family Care',
      tpl_care_sub: 'Medications, schedule & notes',
      tpl_aid_name: 'Request Aid',
      tpl_aid_sub: 'Request school equipment or supplies',
      tpl_skills_name: 'Offer a Service or Sell',
      tpl_skills_sub: 'Teaching, skills & handmade goods',
      tpl_intro_name: 'Vouched Introduction',
      tpl_intro_sub: 'Private, family-respectful intro',
      tpl_evidence_name: 'Record Evidence / Witness',
      tpl_evidence_sub: 'Timestamped proof & attachments',
    },
  };

  function getLang() {
    return 'en';
  }

  function t(key) {
    return DICT.en[key] || key;
  }

  function applyDomTranslations() {
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';

    document.querySelectorAll('[data-i18n]').forEach((node) => {
      const key = node.getAttribute('data-i18n');
      if (key) node.textContent = t(key);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((node) => {
      const key = node.getAttribute('data-i18n-placeholder');
      if (key) node.setAttribute('placeholder', t(key));
    });
  }

  function setLang() {
    applyDomTranslations();
    return 'en';
  }

  function toggleLang() {
    return setLang();
  }

  window.ThreadsI18n = {
    getLang,
    setLang,
    toggleLang,
    t,
    applyDomTranslations,
  };
})();
