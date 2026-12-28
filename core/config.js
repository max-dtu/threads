(() => {
  'use strict';

  const FEATURES = {
    calls: true,
    push: true,
    drawing: true,
    discover: true,
    broadcast: true,
    ephemeral: true,
    qrCards: true,
    slashMenu: true,
    templates: true,
    classroom: true,
    studyLayer: true,
  };

  function isFeatureEnabled(name) {
    if (!name) return true;
    return FEATURES[name] !== false;
  }

  window.ThreadsConfig = {
    DEFAULT_RELAY_URL: 'https://threads-zk-relay.xthreads.workers.dev',
    FEATURES,
    isFeatureEnabled,
  };
})();
