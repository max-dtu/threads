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
    let deferredPrompt = null;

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
