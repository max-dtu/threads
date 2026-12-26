(() => {
  'use strict';

  // Pure headless logic for Family Introductions (zero DOM references).

  function isVerifiedIntroProfile(p) {
    return Boolean(
      p && p.waliConfirmed && p.waliFingerprint && p.coordinatorConfirmed && p.coordinatorFingerprint
    );
  }

  function getProfileCountryCode(p, lang = 'en') {
    if (p && p.countryCode) return String(p.countryCode).trim().toUpperCase();
    if (p && p.country) return String(p.country).trim().toUpperCase();
    const loc = (p && (p[lang] || p.en) && (p[lang] || p.en).location) || '';
    const parts = loc.split(/[,،-]/).map((s) => s.trim()).filter(Boolean);
    return (parts.length > 1 ? parts[parts.length - 1] : parts[0] || '').toUpperCase();
  }

  function getAvailableCountries(profiles, lang = 'en', getCountryNameFn = (code) => code) {
    const codes = new Set();
    for (const p of Array.isArray(profiles) ? profiles : []) {
      if (!isVerifiedIntroProfile(p)) continue;
      const code = getProfileCountryCode(p, lang);
      if (code) codes.add(code);
    }
    return Array.from(codes)
      .map((code) => ({ code, label: getCountryNameFn(code, lang) }))
      .sort((a, b) => a.label.localeCompare(b.label, lang === 'ar' ? 'ar' : 'en'));
  }

  function getAvailableCities(profiles, countryCode, lang = 'en') {
    const target = String(countryCode || '').trim().toUpperCase();
    if (!target || target === 'ALL') return [];
    const cities = new Set();
    for (const p of Array.isArray(profiles) ? profiles : []) {
      if (!isVerifiedIntroProfile(p)) continue;
      if (getProfileCountryCode(p, lang) !== target) continue;
      if (p.city) cities.add(String(p.city).trim());
    }
    return Array.from(cities).sort((a, b) => a.localeCompare(b));
  }

  function filterIntroProfiles(
    profiles,
    {
      genderFilter = 'all',
      countryFilter = 'all',
      cityFilter = 'all',
      searchQuery = '',
      lang = 'en',
      getCountryNameFn = (code) => code,
    } = {}
  ) {
    const q = String(searchQuery || '').trim().toLowerCase();
    const cityNeedle = String(cityFilter || 'all').trim().toLowerCase();
    return (Array.isArray(profiles) ? profiles : []).filter((p) => {
      if (!isVerifiedIntroProfile(p)) return false;
      if (genderFilter !== 'all' && (p.gender || 'men') !== genderFilter) return false;
      const pCode = getProfileCountryCode(p, lang);
      if (countryFilter !== 'all' && pCode !== countryFilter) return false;
      if (cityNeedle !== 'all' && String(p.city || '').trim().toLowerCase() !== cityNeedle) return false;
      if (!q) return true;
      const loc = p[lang] || p.en || {};
      const cnEn = getCountryNameFn(pCode, 'en');
      const cnAr = getCountryNameFn(pCode, 'ar');
      const hay = `${loc.name || ''} ${p.city || ''} ${p.country || ''} ${cnEn} ${cnAr} ${loc.location || ''} ${loc.origin || ''} ${loc.profession || ''} ${loc.summary || ''} ${p.vouchedBy || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }

  async function fetchRemoteProfiles(relayUrl) {
    if (!relayUrl) return null;
    try {
      const res = await fetch(`${String(relayUrl).replace(/\/+$/, '')}/board/intros`, { cache: 'no-store' });
      if (!res.ok) return null;
      const data = await res.json();
      return Array.isArray(data && data.items) ? data.items : null;
    } catch {
      return null;
    }
  }

  function loadMyThreadsFromStorage(storage, key) {
    try {
      const raw = storage ? storage.getItem(key) : null;
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveMyThreadsToStorage(storage, key, threads) {
    try {
      if (storage) storage.setItem(key, JSON.stringify(threads));
    } catch {
      // ignore quota errors
    }
  }

  window.ThreadsIntrosLogic = {
    isVerifiedIntroProfile,
    getProfileCountryCode,
    getAvailableCountries,
    getAvailableCities,
    filterIntroProfiles,
    fetchRemoteProfiles,
    loadMyThreadsFromStorage,
    saveMyThreadsToStorage,
  };
})();
