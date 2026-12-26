(() => {
  'use strict';

  const DEFAULT_ICE_SERVERS = [
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.nextcloud.com:443' },
  ];
  const PUSH_META_CACHE = 'threads-push-meta';
  const RING_TIMEOUT_MS = 40000;
  const STALE_RING_MS = 55000;
  const ICE_WAIT_MS = 4500;
  const CONNECTING_TIMEOUT_MS = 18000;
  const DISCONNECT_GRACE_MS = 8000;

  function getIceServers() {
    const custom =
      typeof window !== 'undefined' &&
      window.ThreadsConfig &&
      Array.isArray(window.ThreadsConfig.ICE_SERVERS)
        ? window.ThreadsConfig.ICE_SERVERS
        : [];
    return custom.length > 0 ? [...DEFAULT_ICE_SERVERS, ...custom] : DEFAULT_ICE_SERVERS;
  }

  let hooks = null;
  let overlayEl = null;
  let peerNameEl = null;
  let statusEl = null;
  let acceptBtn = null;
  let declineBtn = null;
  let unblockAudioBtn = null;
  let muteBtn = null;
  let hangupBtn = null;
  let remoteAudioEl = null;
  let audioPlayBlocked = false;

  const SILENT_WAV_DATA_URI =
    'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

  let callState = 'idle'; // idle | outgoing | incoming | connecting | active
  let currentThread = null;
  let currentCallId = '';
  let currentChannelId = '';
  let currentWriteToken = '';
  let currentRole = ''; // caller | callee
  let cachedInboxAuth = null;
  let pendingOfferSdp = '';
  let peerConnection = null;
  let localStream = null;
  let remoteStream = null;
  let isMuted = false;
  let connectedAt = 0;
  let isReconnecting = false;
  let qualityLabel = '';
  let noAudioHint = false;
  let wakeLock = null;

  let pollTimer = null;
  let durationTimer = null;
  let statsTimer = null;
  let timeoutTimer = null;
  let connectingTimer = null;
  let disconnectTimer = null;
  let nudgeTimers = [];
  let ringCtx = null;
  let ringInterval = null;
  let ringStepTimers = [];
  let activeOscs = [];
  const handledCallIds = new Set();

  function b64UrlToUint8Array(str) {
    const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  }

  function cleanUrl(url) {
    return String(url || '').trim().replace(/\/+$/, '');
  }

  function formatDuration(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function createCallId() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return `call-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function ensureAudioContext() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ringCtx || ringCtx.state === 'closed') {
      ringCtx = new AudioCtx();
    }
    return ringCtx;
  }

  function unlockAudioContext() {
    try {
      const ctx = ensureAudioContext();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      // Play a silent 1-sample buffer to unlock audio output on Safari/Chrome
      const buf = ctx.createBuffer(1, 1, ctx.sampleRate || 22050);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // ignore if blocked
    }
  }

  function playRingPulse(freqs, durationSec, peakGain, waveType = 'sine') {
    try {
      const ctx = ensureAudioContext();
      if (!ctx) return;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const now = ctx.currentTime;
      const gain = ctx.createGain();
      const sustainEnd = Math.max(now + 0.03, now + durationSec - 0.05);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.02);
      gain.gain.setValueAtTime(peakGain, sustainEnd);
      gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
      gain.connect(ctx.destination);
      for (const f of freqs) {
        const osc = ctx.createOscillator();
        osc.type = waveType;
        osc.frequency.setValueAtTime(f, now);
        osc.connect(gain);
        activeOscs.push(osc);
        osc.onended = () => {
          activeOscs = activeOscs.filter((o) => o !== osc);
        };
        osc.start(now);
        osc.stop(now + durationSec + 0.02);
      }
    } catch {
      // autoplay blocked or Web Audio unavailable
    }
  }

  function playIncomingBurst() {
    playRingPulse([880, 1108.7], 0.28, 0.42, 'triangle');
    const t = setTimeout(() => {
      playRingPulse([880, 1108.7], 0.28, 0.42, 'triangle');
    }, 400);
    ringStepTimers.push(t);
    try {
      if (navigator.vibrate) navigator.vibrate([300, 150, 300]);
    } catch {
      // ignore if vibrate unsupported
    }
  }

  function startRingtone(mode) {
    stopRingtone();
    if (mode === 'incoming') {
      playIncomingBurst();
      ringInterval = setInterval(playIncomingBurst, 2000);
    } else if (mode === 'outgoing') {
      playRingPulse([440, 480], 0.7, 0.22, 'sine');
      ringInterval = setInterval(() => playRingPulse([440, 480], 0.7, 0.22, 'sine'), 2800);
    }
  }

  function stopRingtone() {
    if (ringInterval) {
      clearInterval(ringInterval);
      ringInterval = null;
    }
    for (const t of ringStepTimers) clearTimeout(t);
    ringStepTimers = [];
    for (const osc of activeOscs) {
      try {
        osc.stop();
      } catch {
        // already stopped
      }
    }
    activeOscs = [];
    try {
      if (navigator.vibrate) navigator.vibrate(0);
    } catch {
      // ignore
    }
  }

  async function acquireWakeLock() {
    try {
      if (wakeLock || !navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') return;
      wakeLock = await navigator.wakeLock.request('screen');
      if (wakeLock && typeof wakeLock.addEventListener === 'function') {
        wakeLock.addEventListener('release', () => {
          wakeLock = null;
        });
      }
    } catch {
      // Wake Lock unsupported or denied
    }
  }

  function releaseWakeLock() {
    if (!wakeLock) return;
    const wl = wakeLock;
    wakeLock = null;
    try {
      wl.release().catch(() => {});
    } catch {
      // ignore
    }
  }

  function clearTimers() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (durationTimer) {
      clearInterval(durationTimer);
      durationTimer = null;
    }
    if (statsTimer) {
      clearInterval(statsTimer);
      statsTimer = null;
    }
    if (timeoutTimer) {
      clearTimeout(timeoutTimer);
      timeoutTimer = null;
    }
    if (connectingTimer) {
      clearTimeout(connectingTimer);
      connectingTimer = null;
    }
    if (disconnectTimer) {
      clearTimeout(disconnectTimer);
      disconnectTimer = null;
    }
    for (const t of nudgeTimers) clearTimeout(t);
    nudgeTimers = [];
  }

  function primeRemoteAudio() {
    if (!remoteAudioEl) return;
    try {
      remoteAudioEl.muted = false;
      remoteAudioEl.volume = 1;
      remoteAudioEl.playsInline = true;
      if (!remoteAudioEl.srcObject) {
        remoteAudioEl.src = SILENT_WAV_DATA_URI;
        const p = remoteAudioEl.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            if (!remoteAudioEl.srcObject) {
              remoteAudioEl.pause();
              remoteAudioEl.removeAttribute('src');
            }
          }).catch(() => {});
        }
      }
    } catch {
      // ignore if blocked
    }
  }

  function attemptPlayRemoteAudio() {
    if (!remoteAudioEl) return;
    if (!remoteAudioEl.srcObject && remoteStream) {
      remoteAudioEl.removeAttribute('src');
      remoteAudioEl.srcObject = remoteStream;
    }
    if (!remoteAudioEl.srcObject) return;
    try {
      remoteAudioEl.muted = false;
      remoteAudioEl.volume = 1;
      remoteAudioEl.playsInline = true;
      const p = remoteAudioEl.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (audioPlayBlocked) {
            audioPlayBlocked = false;
            updateOverlay();
          }
        }).catch(() => {
          if (callState === 'connecting' || callState === 'active') {
            audioPlayBlocked = true;
            updateOverlay();
          }
        });
      }
    } catch {
      audioPlayBlocked = true;
      updateOverlay();
    }
  }

  function getCallViewState() {
    if (callState === 'idle') {
      return {
        visible: false,
        callState: 'idle',
        peerLabel: '',
        statusText: '',
        showAccept: false,
        showDecline: false,
        showUnblockAudio: false,
        showMute: false,
        isMuted,
        showHangup: false,
      };
    }
    const peerLabel =
      (currentThread && currentThread.contactMeta && currentThread.contactMeta.name) ||
      (currentThread && currentThread.title) ||
      'Contact';
    let statusText = '';
    if (callState === 'outgoing') statusText = 'Ringing…';
    else if (callState === 'incoming') statusText = 'Incoming audio call';
    else if (callState === 'connecting') statusText = 'Connecting…';
    else if (callState === 'active') {
      if (isReconnecting) statusText = 'Reconnecting…';
      else if (noAudioHint) statusText = `${formatDuration(Date.now() - connectedAt)} · No audio received`;
      else if (qualityLabel) statusText = `${formatDuration(Date.now() - connectedAt)} · ${qualityLabel}`;
      else statusText = formatDuration(Date.now() - connectedAt);
    }

    return {
      visible: true,
      callState,
      peerLabel,
      statusText,
      showAccept: callState === 'incoming',
      showDecline: callState === 'incoming',
      showUnblockAudio: Boolean(audioPlayBlocked && (callState === 'connecting' || callState === 'active')),
      showMute: callState === 'outgoing' || callState === 'connecting' || callState === 'active',
      isMuted,
      showHangup: callState !== 'incoming',
    };
  }

  function updateOverlay() {
    if (!overlayEl) return;
    const vs = getCallViewState();
    if (!vs.visible) {
      overlayEl.hidden = true;
      overlayEl.removeAttribute('data-state');
      return;
    }
    overlayEl.hidden = false;
    overlayEl.setAttribute('data-state', vs.callState);

    if (peerNameEl) peerNameEl.textContent = vs.peerLabel;
    if (statusEl) statusEl.textContent = vs.statusText;
    if (acceptBtn) acceptBtn.hidden = !vs.showAccept;
    if (declineBtn) declineBtn.hidden = !vs.showDecline;
    if (unblockAudioBtn) unblockAudioBtn.hidden = !vs.showUnblockAudio;
    if (muteBtn) {
      muteBtn.hidden = !vs.showMute;
      muteBtn.setAttribute('aria-pressed', vs.isMuted ? 'true' : 'false');
      muteBtn.textContent = vs.isMuted ? 'Unmute' : 'Mute';
    }
    if (hangupBtn) hangupBtn.hidden = !vs.showHangup;
  }

  function waitForIceGathering(pc, timeoutMs = ICE_WAIT_MS) {
    if (pc.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise((resolve) => {
      let done = false;
      let srflxTimer = null;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (srflxTimer) clearTimeout(srflxTimer);
        pc.removeEventListener('icegatheringstatechange', onChange);
        pc.removeEventListener('icecandidate', onCandidate);
        resolve();
      };
      const onChange = () => {
        if (pc.iceGatheringState === 'complete') finish();
      };
      const onCandidate = (ev) => {
        if (!ev || !ev.candidate) {
          finish();
          return;
        }
        const candStr = String(ev.candidate.candidate || '');
        if (!srflxTimer && (candStr.includes('typ srflx') || candStr.includes('typ relay'))) {
          srflxTimer = setTimeout(finish, 700);
        }
      };
      const timer = setTimeout(finish, timeoutMs);
      pc.addEventListener('icegatheringstatechange', onChange);
      pc.addEventListener('icecandidate', onCandidate);
    });
  }

  function startConnectingTimer() {
    if (connectingTimer) clearTimeout(connectingTimer);
    connectingTimer = setTimeout(() => {
      if (callState === 'connecting') {
        hangupCall({
          silent: false,
          reason: 'Could not connect peer-to-peer (network or firewall blocked)',
        });
      }
    }, CONNECTING_TIMEOUT_MS);
  }

  function applyOpusSdp(sdp) {
    if (window.ThreadsDomain && typeof window.ThreadsDomain.optimizeAudioSdp === 'function') {
      return window.ThreadsDomain.optimizeAudioSdp(sdp);
    }
    return sdp;
  }

  async function requestMic() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (!window.isSecureContext) {
        throw new Error('Microphone requires HTTPS or localhost — check browser microphone permissions.');
      }
      throw new Error('Microphone access is not available in this browser.');
    }
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
        video: false,
      });
    } catch (err) {
      if (err && (err.name === 'OverconstrainedError' || err.name === 'TypeError')) {
        return navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      }
      if (err && err.name === 'NotAllowedError' && !window.isSecureContext) {
        throw new Error('Microphone requires HTTPS or localhost — check browser microphone permissions.');
      }
      throw err;
    }
  }

  function handlePeerState(pc, state) {
    if (peerConnection !== pc || callState === 'idle') return;
    if (state === 'connected' || state === 'completed') {
      if (disconnectTimer) {
        clearTimeout(disconnectTimer);
        disconnectTimer = null;
      }
      if (isReconnecting) {
        isReconnecting = false;
        updateOverlay();
      }
      attemptPlayRemoteAudio();
      if (callState !== 'active') enterActiveState();
    } else if (state === 'disconnected') {
      if (callState === 'active' && !disconnectTimer) {
        isReconnecting = true;
        updateOverlay();
        disconnectTimer = setTimeout(() => {
          disconnectTimer = null;
          if (peerConnection === pc && (pc.connectionState === 'disconnected' || pc.iceConnectionState === 'disconnected')) {
            hangupCall({ silent: true, reason: 'Call disconnected' });
          }
        }, DISCONNECT_GRACE_MS);
      }
    } else if (state === 'failed' || state === 'closed') {
      if (callState !== 'idle') {
        hangupCall({
          silent: true,
          reason: state === 'failed' ? 'Connection failed (network or firewall blocked)' : 'Call ended',
        });
      }
    }
  }

  function createPeer() {
    const pc = new RTCPeerConnection({ iceServers: getIceServers() });
    pc.ontrack = (ev) => {
      const stream =
        (ev.streams && ev.streams[0]) ||
        (ev.track ? new MediaStream([ev.track]) : null);
      if (stream) remoteStream = stream;
      if (remoteAudioEl && stream) {
        remoteAudioEl.removeAttribute('src');
        remoteAudioEl.srcObject = stream;
        attemptPlayRemoteAudio();
      }
      if (ev.track && typeof ev.track.addEventListener === 'function') {
        ev.track.addEventListener('unmute', attemptPlayRemoteAudio);
      }
      if (callState === 'connecting' || callState === 'outgoing') {
        enterActiveState();
      }
    };
    pc.onconnectionstatechange = () => handlePeerState(pc, pc.connectionState);
    pc.oniceconnectionstatechange = () => {
      const s = pc.iceConnectionState;
      if (s === 'completed' || s === 'connected' || s === 'disconnected' || s === 'failed') {
        handlePeerState(pc, s);
      }
    };
    return pc;
  }

  function enterActiveState() {
    if (callState === 'active') return;
    stopRingtone();
    if (ringCtx && ringCtx.state === 'running') {
      ringCtx.suspend().catch(() => {});
    }
    if (timeoutTimer) {
      clearTimeout(timeoutTimer);
      timeoutTimer = null;
    }
    if (connectingTimer) {
      clearTimeout(connectingTimer);
      connectingTimer = null;
    }
    for (const t of nudgeTimers) clearTimeout(t);
    nudgeTimers = [];
    callState = 'active';
    connectedAt = Date.now();
    isReconnecting = false;
    qualityLabel = '';
    noAudioHint = false;
    acquireWakeLock();
    updateOverlay();
    if (durationTimer) clearInterval(durationTimer);
    durationTimer = setInterval(() => {
      if (callState === 'active') updateOverlay();
    }, 1000);
    if (statsTimer) clearInterval(statsTimer);
    statsTimer = setInterval(async () => {
      if (callState !== 'active' || !peerConnection || typeof peerConnection.getStats !== 'function') return;
      try {
        const stats = await peerConnection.getStats();
        let rtt = null;
        let bytesReceived = 0;
        let packetsLost = 0;
        let packetsReceived = 0;
        stats.forEach((rep) => {
          if (rep.type === 'candidate-pair' && rep.nominated && rep.state === 'succeeded') {
            if (typeof rep.currentRoundTripTime === 'number') rtt = rep.currentRoundTripTime;
          } else if (rep.type === 'inbound-rtp' && (rep.kind === 'audio' || rep.mediaType === 'audio')) {
            bytesReceived += Number(rep.bytesReceived) || 0;
            packetsLost += Number(rep.packetsLost) || 0;
            packetsReceived += Number(rep.packetsReceived) || 0;
          }
        });
        const totalPkts = packetsLost + packetsReceived;
        const lossRate = totalPkts > 10 ? packetsLost / totalPkts : 0;
        if (rtt !== null) {
          if (rtt < 0.25 && lossRate < 0.05) qualityLabel = 'Good';
          else if (rtt < 0.5 && lossRate < 0.12) qualityLabel = 'Fair';
          else qualityLabel = 'Weak';
        }
        const elapsed = Date.now() - connectedAt;
        if (elapsed > 6000 && bytesReceived === 0) {
          noAudioHint = true;
        } else if (bytesReceived > 0) {
          noAudioHint = false;
        }
        if (remoteAudioEl && remoteAudioEl.paused && remoteAudioEl.srcObject) {
          audioPlayBlocked = true;
        }
        updateOverlay();
      } catch {
        // ignore stats error
      }
    }, 2000);
  }

  async function postSignal(relayUrl, channelId, writeToken, body) {
    const res = await fetch(`${cleanUrl(relayUrl)}/call/${encodeURIComponent(channelId)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(writeToken ? { 'X-Write-Token': writeToken } : {}),
      },
      body: JSON.stringify({ ...body, ...(writeToken ? { writeToken } : {}) }),
    });
    return res;
  }

  async function fetchSignal(relayUrl, channelId, writeToken) {
    const res = await fetch(`${cleanUrl(relayUrl)}/call/${encodeURIComponent(channelId)}?_=${Date.now()}`, {
      cache: 'no-store',
      headers: writeToken ? { 'X-Write-Token': writeToken } : {},
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    return data && data.signal ? data.signal : null;
  }

  async function signOwnerAction(ident, purpose) {
    const fp = ident.fingerprint.toLowerCase();
    const ts = Date.now();
    const payload = `${purpose}:${fp}:${ts}`;
    const signature = await window.ThreadsCrypto.signHash(ident.privateJwk, payload);
    return { fingerprint: fp, publicJwk: ident.publicJwk, ts, signature };
  }

  async function getSignedInboxAuth(ident) {
    const fp = ident.fingerprint.toLowerCase();
    if (cachedInboxAuth && cachedInboxAuth.fingerprint === fp && Date.now() - cachedInboxAuth.ts < 60000) {
      return cachedInboxAuth;
    }
    cachedInboxAuth = await signOwnerAction(ident, 'threads-call-inbox-v1');
    return cachedInboxAuth;
  }

  function cleanupCallResources() {
    stopRingtone();
    clearTimers();
    releaseWakeLock();
    if (peerConnection) {
      try {
        peerConnection.onconnectionstatechange = null;
        peerConnection.oniceconnectionstatechange = null;
        peerConnection.ontrack = null;
        peerConnection.close();
      } catch {
        // ignore
      }
      peerConnection = null;
    }
    if (localStream) {
      for (const track of localStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      localStream = null;
    }
    remoteStream = null;
    if (remoteAudioEl) {
      try {
        remoteAudioEl.pause();
      } catch {
        // ignore
      }
      remoteAudioEl.srcObject = null;
      remoteAudioEl.removeAttribute('src');
    }
    audioPlayBlocked = false;
    isReconnecting = false;
    qualityLabel = '';
    noAudioHint = false;
    isMuted = false;
    pendingOfferSdp = '';
    connectedAt = 0;
  }

  async function hangupCall({ silent = false, reason = '' } = {}) {
    if (callState === 'idle') return;
    const prevState = callState;
    const thread = currentThread;
    const role = currentRole;
    const callId = currentCallId;
    const chId = currentChannelId;
    const writeTok = currentWriteToken;
    const wasConnected = connectedAt > 0;
    const durationMs = wasConnected ? Date.now() - connectedAt : 0;
    const relayUrl = hooks && hooks.getRelayUrl ? cleanUrl(hooks.getRelayUrl()) : '';

    if (callId) handledCallIds.add(callId);
    callState = 'idle';
    currentThread = null;
    currentCallId = '';
    currentChannelId = '';
    currentWriteToken = '';
    currentRole = '';
    cleanupCallResources();
    updateOverlay();

    if (!silent && relayUrl && chId && callId) {
      postSignal(relayUrl, chId, writeTok, { callId, state: 'ended' }).catch(() => {});
    }

    if (thread && role === 'caller' && hooks && hooks.logCallMessage) {
      let summary = '';
      if (wasConnected) {
        summary = `📞 Audio call · ${formatDuration(durationMs)}`;
      } else if (reason === 'declined') {
        summary = '📞 Audio call declined';
      } else if (reason === 'missed') {
        summary = '📞 Missed audio call';
      } else if (prevState === 'outgoing') {
        summary = '📞 Cancelled audio call';
      }
      if (summary) {
        hooks.logCallMessage(thread, summary).catch(() => {});
      }
    } else if (reason && hooks && hooks.showToast) {
      hooks.showToast(reason);
    }
  }

  async function startCall(thread) {
    if (!hooks) return;
    if (callState !== 'idle') {
      hooks.showToast('Already in a call.');
      return;
    }
    if (!thread || !thread.isContact || thread.isGroup) {
      hooks.showToast('Audio calls are available for 1-on-1 contacts.');
      return;
    }
    const relayUrl = cleanUrl(hooks.getRelayUrl());
    if (!relayUrl) {
      hooks.showToast('Sync relay is not configured.');
      return;
    }
    const calleeFp = String((thread.contactMeta && thread.contactMeta.publicId) || '')
      .trim()
      .toLowerCase();
    if (calleeFp && typeof hooks.isBlocked === 'function' && hooks.isBlocked(calleeFp)) {
      if (hooks.showToast) hooks.showToast('Unblock this contact first to call them.');
      return;
    }
    if (!/^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/.test(calleeFp)) {
      hooks.showToast('Contact Public ID is missing.');
      return;
    }

    // Request mic and prime remote audio synchronously inside the click handler
    // before any await so Safari/WebKit keeps the user-gesture token alive.
    unlockAudioContext();
    primeRemoteAudio();
    const micPromise = requestMic();

    let ident;
    try {
      ident = await hooks.getIdentity();
    } catch {
      micPromise.then((s) => s.getTracks().forEach((t) => t.stop())).catch(() => {});
      hooks.showToast('Could not read your identity.');
      return;
    }
    if (!ident || !ident.fingerprint) {
      micPromise.then((s) => s.getTracks().forEach((t) => t.stop())).catch(() => {});
      return;
    }

    try {
      await hooks.ensureContactSync(thread);
    } catch (err) {
      micPromise.then((s) => s.getTracks().forEach((t) => t.stop())).catch(() => {});
      hooks.showToast((err && err.message) || 'Could not initialize encrypted call channel.');
      return;
    }
    if (!thread.sync || !thread.sync.channelId || !thread.sync.syncKey) {
      micPromise.then((s) => s.getTracks().forEach((t) => t.stop())).catch(() => {});
      hooks.showToast('Send a message first to set up encrypted sync with this contact.');
      return;
    }

    try {
      localStream = await micPromise;
    } catch (err) {
      cleanupCallResources();
      hooks.showToast((err && err.message) || 'Microphone permission denied.');
      return;
    }

    const callId = createCallId();
    handledCallIds.add(callId);
    currentThread = thread;
    currentCallId = callId;
    currentChannelId = thread.sync.channelId;
    currentWriteToken = thread.sync.writeToken || '';
    currentRole = 'caller';
    callState = 'outgoing';
    isMuted = false;
    updateOverlay();

    try {
      peerConnection = createPeer();
      for (const track of localStream.getTracks()) {
        peerConnection.addTrack(track, localStream);
      }
      if (typeof peerConnection.getTransceivers === 'function') {
        for (const tr of peerConnection.getTransceivers()) {
          if (tr.receiver && tr.receiver.track && tr.receiver.track.kind === 'audio') {
            tr.direction = 'sendrecv';
          }
        }
      }
      const offer = await peerConnection.createOffer();
      const tunedOffer = { type: offer.type, sdp: applyOpusSdp(offer.sdp) };
      try {
        await peerConnection.setLocalDescription(tunedOffer);
      } catch {
        await peerConnection.setLocalDescription(offer);
      }
      await waitForIceGathering(peerConnection, ICE_WAIT_MS);
      acquireWakeLock();

      const callerFp = ident.fingerprint.toLowerCase();
      const offerEnvelope = await window.ThreadsCrypto.encryptJSONWithRawKey(thread.sync.syncKey, {
        type: 'offer',
        callId,
        sdp: peerConnection.localDescription.sdp,
        callerFp,
        callerName: ident.displayName || callerFp,
        ts: Date.now(),
      });

      const res = await postSignal(relayUrl, currentChannelId, currentWriteToken, {
        callId,
        state: 'ringing',
        offerEnvelope,
        calleeFp,
        callerFp,
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error((errData && errData.error) || 'Could not place call.');
      }

      startRingtone('outgoing');

      // Send 2 push nudges while waiting so locked phones buzz multiple times
      for (const delayMs of [6000, 12000]) {
        const ch = currentChannelId;
        const cId = callId;
        const wTok = currentWriteToken;
        const t = setTimeout(() => {
          if (callState === 'outgoing' && currentCallId === cId) {
            fetch(`${relayUrl}/call/${encodeURIComponent(ch)}/nudge`, {
              method: 'POST',
              headers: wTok ? { 'X-Write-Token': wTok } : {},
            }).catch(() => {});
          }
        }, delayMs);
        nudgeTimers.push(t);
      }

      timeoutTimer = setTimeout(() => {
        if (callState === 'outgoing' && currentCallId === callId) {
          hangupCall({ reason: 'missed' });
        }
      }, RING_TIMEOUT_MS);

      pollTimer = setInterval(async () => {
        if (callState !== 'outgoing' && callState !== 'active' && callState !== 'connecting') return;
        const sig = await fetchSignal(relayUrl, currentChannelId, currentWriteToken).catch(() => null);
        if (!sig || sig.callId !== callId) return;
        if (sig.state === 'declined') {
          await hangupCall({ silent: true, reason: 'declined' });
          if (hooks.showToast) hooks.showToast('Call declined');
          return;
        }
        if (sig.state === 'ended') {
          await hangupCall({ silent: true, reason: 'Call ended' });
          return;
        }
        if (sig.state === 'answered' && sig.answerEnvelope && callState === 'outgoing') {
          try {
            const ans = await window.ThreadsCrypto.decryptJSONWithRawKey(
              thread.sync.syncKey,
              sig.answerEnvelope
            );
            if (ans && ans.sdp && peerConnection && peerConnection.signalingState === 'have-local-offer') {
              callState = 'connecting';
              stopRingtone();
              startConnectingTimer();
              updateOverlay();
              await peerConnection.setRemoteDescription({ type: 'answer', sdp: ans.sdp });
            }
          } catch {
            await hangupCall({ reason: 'Could not decrypt call answer' });
          }
        }
      }, 1200);
    } catch (err) {
      cleanupCallResources();
      callState = 'idle';
      currentThread = null;
      currentCallId = '';
      currentChannelId = '';
      currentWriteToken = '';
      currentRole = '';
      updateOverlay();
      hooks.showToast((err && err.message) || 'Could not start audio call.');
    }
  }

  async function acceptIncomingCall() {
    if (callState !== 'incoming' || !currentThread || !pendingOfferSdp) return;
    const relayUrl = cleanUrl(hooks.getRelayUrl());
    const thread = currentThread;
    const callId = currentCallId;
    const chId = currentChannelId;
    const writeTok = currentWriteToken;

    // Request mic and prime remote audio synchronously before stopping ringtone/updating UI
    // so Safari/WebKit preserves the user-gesture token.
    unlockAudioContext();
    primeRemoteAudio();
    const micPromise = requestMic();

    stopRingtone();
    callState = 'connecting';
    updateOverlay();

    try {
      localStream = await micPromise;
      peerConnection = createPeer();
      // Unified Plan WebRTC: setRemoteDescription(offer) MUST run BEFORE addTrack()
      // so the local mic attaches to the offered m=audio transceiver (sendrecv),
      // instead of creating a second unnegotiated transceiver.
      await peerConnection.setRemoteDescription({ type: 'offer', sdp: pendingOfferSdp });
      for (const track of localStream.getTracks()) {
        peerConnection.addTrack(track, localStream);
      }
      if (typeof peerConnection.getTransceivers === 'function') {
        for (const tr of peerConnection.getTransceivers()) {
          if (tr.receiver && tr.receiver.track && tr.receiver.track.kind === 'audio') {
            tr.direction = 'sendrecv';
          }
        }
      }
      const answer = await peerConnection.createAnswer();
      const tunedAnswer = { type: answer.type, sdp: applyOpusSdp(answer.sdp) };
      try {
        await peerConnection.setLocalDescription(tunedAnswer);
      } catch {
        await peerConnection.setLocalDescription(answer);
      }
      await waitForIceGathering(peerConnection, ICE_WAIT_MS);
      startConnectingTimer();
      acquireWakeLock();

      const answerEnvelope = await window.ThreadsCrypto.encryptJSONWithRawKey(thread.sync.syncKey, {
        type: 'answer',
        callId,
        sdp: peerConnection.localDescription.sdp,
        ts: Date.now(),
      });
      const res = await postSignal(relayUrl, chId, writeTok, {
        callId,
        state: 'answered',
        answerEnvelope,
      });
      if (!res.ok) throw new Error('Call is no longer active.');
      if (hooks.openThreadById) hooks.openThreadById(thread.id);
    } catch (err) {
      hooks.showToast((err && err.message) || 'Could not answer call.');
      await hangupCall({ silent: false });
    }
  }

  async function declineIncomingCall() {
    if (callState !== 'incoming') return;
    const relayUrl = cleanUrl(hooks.getRelayUrl());
    const callId = currentCallId;
    const chId = currentChannelId;
    const writeTok = currentWriteToken;
    if (callId) handledCallIds.add(callId);
    if (relayUrl && chId && callId) {
      postSignal(relayUrl, chId, writeTok, { callId, state: 'declined' }).catch(() => {});
    }
    callState = 'idle';
    currentThread = null;
    currentCallId = '';
    currentChannelId = '';
    currentWriteToken = '';
    currentRole = '';
    cleanupCallResources();
    updateOverlay();
  }

  function toggleMute() {
    if (!localStream) return;
    isMuted = !isMuted;
    for (const track of localStream.getAudioTracks()) {
      track.enabled = !isMuted;
    }
    updateOverlay();
  }

  async function pollIncomingCalls({ channelId = '' } = {}) {
    if (!hooks || callState !== 'idle') return;
    const relayUrl = cleanUrl(hooks.getRelayUrl());
    if (!relayUrl) return;
    let ident;
    try {
      ident = await hooks.getIdentity();
    } catch {
      return;
    }
    if (!ident || !ident.fingerprint) return;
    const myFp = ident.fingerprint.toLowerCase();

    let targetCh = String(channelId || '').trim().toLowerCase();
    if (!targetCh) {
      if (!ident.privateJwk || !ident.publicJwk) return;
      try {
        const auth = await getSignedInboxAuth(ident);
        const res = await fetch(`${relayUrl}/call-inbox`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(auth),
        });
        if (!res.ok) return;
        const data = await res.json();
        const ring = data && data.ring;
        if (!ring || !ring.channelId || (ring.callId && handledCallIds.has(ring.callId))) return;
        if (ring.ts && Date.now() - Number(ring.ts) > STALE_RING_MS) return;
        targetCh = String(ring.channelId).toLowerCase();
      } catch {
        return;
      }
    }

    const threads = hooks.getThreads ? hooks.getThreads() : [];
    const thread = threads.find((t) => t && t.sync && String(t.sync.channelId || '').toLowerCase() === targetCh);
    if (!thread || !thread.sync || !thread.sync.syncKey || !thread.sync.writeToken) return;
    if (
      thread.isContact &&
      !thread.isGroup &&
      thread.contactMeta &&
      thread.contactMeta.publicId &&
      typeof hooks.isBlocked === 'function' &&
      hooks.isBlocked(thread.contactMeta.publicId)
    ) {
      return;
    }

    const writeTok = thread.sync.writeToken;
    const sig = await fetchSignal(relayUrl, targetCh, writeTok).catch(() => null);
    if (!sig || sig.state !== 'ringing' || !sig.offerEnvelope || !sig.callId) return;
    if (handledCallIds.has(sig.callId)) return;
    if (sig.updatedAt && Date.now() - Number(sig.updatedAt) > STALE_RING_MS) return;
    if (sig.callerFp && String(sig.callerFp).toLowerCase() === myFp) return;
    if (sig.callerFp && typeof hooks.isBlocked === 'function' && hooks.isBlocked(sig.callerFp)) {
      handledCallIds.add(sig.callId);
      return;
    }

    try {
      const offer = await window.ThreadsCrypto.decryptJSONWithRawKey(thread.sync.syncKey, sig.offerEnvelope);
      if (!offer || !offer.sdp) return;

      handledCallIds.add(sig.callId);
      currentThread = thread;
      currentCallId = sig.callId;
      currentChannelId = targetCh;
      currentWriteToken = writeTok;
      currentRole = 'callee';
      pendingOfferSdp = offer.sdp;
      callState = 'incoming';
      updateOverlay();
      if (!thread.muted) startRingtone('incoming');

      pollTimer = setInterval(async () => {
        if (callState !== 'incoming' && callState !== 'connecting' && callState !== 'active') return;
        const cur = await fetchSignal(relayUrl, targetCh, writeTok).catch(() => null);
        // Once active, Cloudflare KV may expire the 90s signaling key — NEVER drop an active call on null!
        if (cur && cur.callId === sig.callId && (cur.state === 'ended' || cur.state === 'declined')) {
          await hangupCall({ silent: true, reason: callState === 'incoming' ? 'Missed call' : 'Call ended' });
          return;
        }
        if (!cur && callState === 'incoming') {
          await hangupCall({ silent: true, reason: 'Missed call' });
        }
      }, 2000);
    } catch {
      // ignore undecryptable signal
    }
  }

  // ---------- Web Push Subscription Management ----------
  function isPushSupported() {
    return (
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window
    );
  }

  async function savePushMeta(fp, relayUrl, hintToken) {
    if (!('caches' in window)) return;
    try {
      const cache = await caches.open(PUSH_META_CACHE);
      await cache.put(
        '/__push_meta__',
        new Response(
          JSON.stringify({ fp: String(fp).toLowerCase(), relayUrl: cleanUrl(relayUrl), hintToken }),
          {
            headers: { 'Content-Type': 'application/json' },
          }
        )
      );
    } catch {
      // ignore
    }
  }

  async function getPushStatus() {
    const supported = isPushSupported();
    const permission = supported ? Notification.permission : 'denied';
    let enabled = false;
    if (supported) {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        enabled = Boolean(sub) && permission === 'granted';
      } catch {
        enabled = false;
      }
    }
    return { supported, enabled, permission };
  }

  async function enablePushNotifications() {
    if (!hooks) return { ok: false };
    if (!isPushSupported()) {
      const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
      hooks.showToast(
        isIos
          ? 'On iPhone, tap Share → Add to Home Screen first to enable lock-screen alerts.'
          : 'Push notifications are not supported in this browser.',
        5000
      );
      return { ok: false, unsupported: true };
    }
    const relayUrl = cleanUrl(hooks.getRelayUrl());
    if (!relayUrl) {
      hooks.showToast('Sync relay is not configured.');
      return { ok: false };
    }
    let ident;
    try {
      ident = await hooks.getIdentity();
    } catch {
      return { ok: false };
    }
    if (!ident || !ident.fingerprint) return { ok: false };

    let vapidKey = '';
    try {
      const res = await fetch(`${relayUrl}/push/vapid-key`, { cache: 'no-store' });
      const data = res.ok ? await res.json() : null;
      if (!data || !data.configured || !data.publicKey) {
        hooks.showToast('Push alerts need VAPID keys set on your Cloudflare Worker first.', 5000);
        return { ok: false, unconfigured: true };
      }
      vapidKey = String(data.publicKey);
    } catch {
      hooks.showToast('Could not reach relay server.');
      return { ok: false };
    }

    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      hooks.showToast('Notification permission denied.');
      return { ok: false, denied: true };
    }

    try {
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: b64UrlToUint8Array(vapidKey),
        });
      }
      const fp = ident.fingerprint.toLowerCase();
      const hintToken = window.ThreadsCrypto.generateSyncKeyB64Url();
      const hintTokenHash = await window.ThreadsCrypto.sha256Hex(hintToken);
      const auth = await signOwnerAction(ident, 'threads-push-sub-v1');
      await savePushMeta(fp, relayUrl, hintToken);
      const sRes = await fetch(`${relayUrl}/push/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...auth,
          hintTokenHash,
          subscription: sub.toJSON(),
        }),
      });
      if (!sRes.ok) throw new Error('Relay rejected push subscription.');
      hooks.showToast('✓ Notifications enabled');
      return { ok: true };
    } catch (err) {
      hooks.showToast((err && err.message) || 'Could not enable push alerts.');
      return { ok: false };
    }
  }

  async function disablePushNotifications() {
    if (!hooks) return { ok: false };
    const relayUrl = cleanUrl(hooks.getRelayUrl());
    try {
      const reg = isPushSupported() ? await navigator.serviceWorker.getRegistration() : null;
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) await sub.unsubscribe();
      const ident = await hooks.getIdentity().catch(() => null);
      if (relayUrl && ident && ident.fingerprint && ident.privateJwk && ident.publicJwk) {
        const auth = await signOwnerAction(ident, 'threads-push-unsub-v1');
        await fetch(`${relayUrl}/push/unsubscribe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(auth),
        }).catch(() => {});
      }
      hooks.showToast('Notifications turned off');
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }

  function notifyPeerMessage(peerFp, thread) {
    if (!hooks || !peerFp || !thread || !thread.sync || !thread.sync.channelId || !thread.sync.writeToken) return;
    const relayUrl = cleanUrl(hooks.getRelayUrl());
    const cleanFp = String(peerFp).trim().toLowerCase();
    if (!relayUrl || !/^[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}$/.test(cleanFp)) return;
    fetch(`${relayUrl}/push/notify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Write-Token': thread.sync.writeToken,
      },
      body: JSON.stringify({
        toFp: cleanFp,
        channelId: thread.sync.channelId,
        writeToken: thread.sync.writeToken,
        kind: 'message',
      }),
    }).catch(() => {});
  }

  function init(configHooks) {
    hooks = configHooks;
    overlayEl = document.getElementById('call-overlay');
    peerNameEl = document.getElementById('call-peer-name');
    statusEl = document.getElementById('call-status-text');
    acceptBtn = document.getElementById('call-accept-btn');
    declineBtn = document.getElementById('call-decline-btn');
    unblockAudioBtn = document.getElementById('call-unblock-audio-btn');
    muteBtn = document.getElementById('call-mute-btn');
    hangupBtn = document.getElementById('call-hangup-btn');
    remoteAudioEl = document.getElementById('call-remote-audio');

    if (acceptBtn) acceptBtn.addEventListener('click', acceptIncomingCall);
    if (declineBtn) declineBtn.addEventListener('click', declineIncomingCall);
    if (unblockAudioBtn) unblockAudioBtn.addEventListener('click', attemptPlayRemoteAudio);
    if (muteBtn) muteBtn.addEventListener('click', toggleMute);
    if (hangupBtn) hangupBtn.addEventListener('click', () => hangupCall());

    const onFirstInteract = () => {
      unlockAudioContext();
      if (ringCtx && ringCtx.state === 'running') {
        document.removeEventListener('pointerdown', onFirstInteract);
        document.removeEventListener('keydown', onFirstInteract);
      }
    };
    document.addEventListener('pointerdown', onFirstInteract, { passive: true });
    document.addEventListener('keydown', onFirstInteract, { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && (callState === 'outgoing' || callState === 'connecting' || callState === 'active')) {
        acquireWakeLock();
        attemptPlayRemoteAudio();
      }
    });
  }

  window.ThreadsCall = {
    init,
    getCallViewState,
    startCall,
    pollIncomingCalls,
    acceptIncomingCall,
    declineIncomingCall,
    hangupCall,
    toggleMute,
    isPushSupported,
    getPushStatus,
    enablePushNotifications,
    disablePushNotifications,
    notifyPeerMessage,
  };
})();
