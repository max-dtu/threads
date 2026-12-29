(() => {
  'use strict';

  // Mobile PWA Install Banner, Home Shortcut Tip & Arabic Translate Tip controller.
  let triggerAddToHomeScreenFn = null;

  function triggerAddToHomeScreen() {
    if (typeof triggerAddToHomeScreenFn === 'function') {
      return triggerAddToHomeScreenFn();
    }
    return undefined;
  }

  function initPwaInstallBanner(el, showToast) {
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
    const ua = window.navigator.userAgent || '';
    const platform =
      (window.navigator.userAgentData && window.navigator.userAgentData.platform) ||
      window.navigator.platform ||
      '';
    const isIos =
      /iphone|ipad|ipod/i.test(ua) ||
      (/mac/i.test(platform) && window.navigator.maxTouchPoints > 1);
    const isAndroid = /android/i.test(ua);
    const isMobile = isIos || isAndroid;
    const isMac = !isIos && /mac/i.test(platform || ua);
    const isFirefox = /firefox|fxios/i.test(ua);
    const isSafari =
      !isIos &&
      /safari/i.test(ua) &&
      !/chrome|chromium|crios|edg|opr|brave/i.test(ua);
    const isChromiumDesktop = !isMobile && !isFirefox && !isSafari;

    const tipRow = document.getElementById('home-shortcut-tip');
    const tipText = document.getElementById('home-shortcut-tip-text');
    const tipClose = document.getElementById('home-shortcut-tip-close');
    const TIP_DISMISS_KEY = 'threads_shortcut_tip_dismissed_v1';
    let tipDismissed = false;
    try { tipDismissed = localStorage.getItem(TIP_DISMISS_KEY) === '1'; } catch { }
    let deferredPrompt = null;

    function renderHomeShortcutTip() {
      if (!tipRow || !tipText || tipDismissed || isStandalone) {
        if (tipRow) tipRow.hidden = true;
        return;
      }
      const { h } = window.ThreadsUI;
      tipText.replaceChildren();
      const homePill = () => h('a', { className: 'quick-link-pill', href: './index.html?action=home' }, 'Home');
      const writePill = () => h('a', { className: 'quick-link-pill', href: './index.html?action=write' }, 'Quick Write');

      if (isAndroid) {
        tipText.append('Install app → long-press its icon → drag Quick Write to Home Screen.');
      } else if (isIos) {
        tipText.append('Tap ', homePill(), ' or ', writePill(), ' → Share → Add to Home Screen.');
      } else if (deferredPrompt) {
        const installInlineBtn = h(
          'button',
          { id: 'home-shortcut-install-btn', className: 'home-shortcut-install-btn', type: 'button' },
          'Install App'
        );
        installInlineBtn.addEventListener('click', async () => {
          if (!deferredPrompt) return;
          deferredPrompt.prompt();
          try {
            const choice = await deferredPrompt.userChoice;
            if (choice && choice.outcome === 'accepted') {
              tipRow.hidden = true;
              banner.hidden = true;
              if (el && el.homeWidgetRow) el.homeWidgetRow.hidden = true;
              showToast('✓ Threads installed!');
            }
          } catch {
            // ignore
          }
          deferredPrompt = null;
          renderHomeShortcutTip();
        });
        tipText.append(installInlineBtn, ' or drag ', writePill(), ' to Bookmarks Bar.');
      } else if (isChromiumDesktop) {
        tipText.append(
          'Install via address-bar icon (⊕), or drag ',
          homePill(),
          ' / ',
          writePill(),
          ' to Bookmarks Bar.'
        );
      } else if (isMac && isSafari) {
        tipText.append(
          'File → Add to Dock, or drag ',
          homePill(),
          ' / ',
          writePill(),
          ' to Bookmarks Bar.'
        );
      } else {
        tipText.append('Drag ', homePill(), ' or ', writePill(), ' to your Bookmarks Bar.');
      }
      tipRow.hidden = false;
    }

    if (tipClose) {
      tipClose.addEventListener('click', () => {
        tipDismissed = true;
        if (tipRow) tipRow.hidden = true;
        try { localStorage.setItem(TIP_DISMISS_KEY, '1'); } catch { }
      });
    }
    renderHomeShortcutTip();

    const aiTipRow = document.getElementById('ai-contact-tip');
    const aiTipClose = document.getElementById('ai-contact-tip-close');
    const AI_TIP_DISMISS_KEY = 'threads_ai_contact_tip_dismissed_v1';
    let aiTipDismissed = false;
    try { aiTipDismissed = localStorage.getItem(AI_TIP_DISMISS_KEY) === '1'; } catch { }
    if (aiTipRow && !aiTipDismissed) {
      aiTipRow.hidden = false;
      if (aiTipClose) {
        aiTipClose.addEventListener('click', () => {
          aiTipRow.hidden = true;
          try { localStorage.setItem(AI_TIP_DISMISS_KEY, '1'); } catch { }
        });
      }
    }

    function updateHomeWidgetRow() {
      if (el && el.homeWidgetRow) {
        el.homeWidgetRow.hidden = isStandalone;
      }
    }

    triggerAddToHomeScreenFn = async () => {
      if (isStandalone) {
        showToast('✓ Already added to Home Screen');
        if (el && el.homeWidgetRow) el.homeWidgetRow.hidden = true;
        return;
      }
      if (deferredPrompt) {
        deferredPrompt.prompt();
        try {
          const choice = await deferredPrompt.userChoice;
          if (choice && choice.outcome === 'accepted') {
            if (el && el.homeWidgetRow) el.homeWidgetRow.hidden = true;
            if (tipRow) tipRow.hidden = true;
            banner.hidden = true;
            showToast('✓ Added to Home Screen! Long-press icon for quick shortcuts.');
          }
        } catch {
          // ignore
        }
        deferredPrompt = null;
        renderHomeShortcutTip();
        return;
      }
      if (isIos) {
        showToast('Tap Share (⎋) → "Add to Home Screen", then long-press the icon for shortcuts', 5000);
      } else if (isMac && isSafari) {
        showToast('In Safari, choose File → "Add to Dock"', 5000);
      } else if (!isMobile) {
        showToast('Click the install icon in the address bar or browser menu → "Install Threads"', 5000);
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
      renderHomeShortcutTip();
    });

    window.addEventListener('appinstalled', () => {
      deferredPrompt = null;
      banner.hidden = true;
      if (tipRow) tipRow.hidden = true;
      if (el && el.homeWidgetRow) el.homeWidgetRow.hidden = true;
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

  function init({ el, showToast }) {
    triggerAddToHomeScreenFn = () => {
      showToast('Use your browser menu → "Add to Home Screen"');
    };
    initPwaInstallBanner(el, showToast);
    if (window.ThreadsUI && window.ThreadsUI.initArabicTranslateTip) {
      window.ThreadsUI.initArabicTranslateTip();
    }
  }

  window.ThreadsPwaBanners = {
    init,
    triggerAddToHomeScreen,
  };
})();
