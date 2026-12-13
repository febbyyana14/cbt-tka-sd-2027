/**
 * api.js — Klien REST API GAS-PRO-API + GAS Scale Turbo:
 * - Anti-CORS POST menggunakan Content-Type: text/plain;charset=utf-8
 * - Deduplikasi request kembar in-flight + _writeEpoch invalidation
 * - SWR Cache lokal agar perpindahan menu & data terasa instan tanpa delay
 */
window.ApiClient = (function () {
  var TOKEN_KEY = 'cbt_tka_2027_token';
  var BOOT_CACHE_KEY = 'cbt_tka_2027_boot_cache';
  var REMEMBER_USER_KEY = 'cbt_tka_2027_saved_user';
  var REMEMBER_MODE_KEY = 'cbt_tka_2027_remember_mode';
  var PUBLIC_BRAND_CACHE_KEY = 'cbt_tka_2027_public_branding';
  var _inflight = {};
  var _inflightWrites = {};
  var _pendingWriteReqIds = {};
  var _recentTimedOutWrites = {};
  var _writeEpoch = 0;
  var _sessionEpoch = 0;
  var _clientReqSeq = 0;
  var _sessionInvalidHandler = null;

  var ENDPOINT_TIMEOUT_MS = {
    // Sangat cepat / best-effort
    logout: 6000,
    ping: 8000,
    publicConfig: 10000,
    // Auth & aksi ringan
    login: 15000,
    loginDemo: 15000,
    registerGuruWithCode: 20000,
    requestPasswordHelp: 15000,
    changeOwnPassword: 15000,
    updateOwnProfileAvatar: 20000,
    rotateExamToken: 15000,
    terminateUserSession: 15000,
    toggleUserStatus: 15000,
    deleteUser: 15000,
    resetUserPassword: 18000,
    saveGlobalRegistrationConfig: 15000,
    saveDemoConfig: 15000,
    listActivationCodes: 18000,
    createActivationCodes: 22000,
    updateActivationCodeStatus: 15000,
    getSystemHealth: 15000,
    listAccountLogs: 18000,
    getProktorMonitoring: 18000,
    // Operasi submit & boot agak padat
    boot: 28000,
    submitExam: 32000,
    submitSurvei: 32000,
    gradeSimulasiExam: 28000,
    gradeSimulasiSurvei: 25000,
    // Operasi berat (batch import, Drive media, backup/restore/reset, migrasi, mass reset)
    importUsersBatch: 50000,
    importSoalBatch: 50000,
    uploadMediaSoal: 50000,
    uploadBrandingAsset: 50000,
    saveSurveiQuestionsBatch: 50000,
    createBackup: 55000,
    downloadBackupData: 45000,
    restoreBackup: 55000,
    resetModuleData: 50000,
    runMigration: 55000,
    resetPasswordByClass: 50000
  };

  function getActionTimeoutMs(action) {
    var act = String(action || '').trim();
    if (ENDPOINT_TIMEOUT_MS[act]) return ENDPOINT_TIMEOUT_MS[act];
    if (/(upload|backup|restore|import|migration)/i.test(act)) return 50000;
    return 25000;
  }

  function makeClientRequestId(action) {
    _clientReqSeq++;
    var actSlug = String(action || 'op').replace(/[^a-zA-Z0-9]/g, '').slice(0, 12) || 'op';
    return actSlug + '_' + Date.now().toString(36) + '_' + _clientReqSeq + '_' + Math.random().toString(36).slice(2, 6);
  }

  function buildPayloadSig(data) {
    try {
      return JSON.stringify(data || {}, function (key, val) {
        if (typeof val === 'string' && val.length > 2000) {
          return '[len:' + val.length + ':' + val.slice(0, 48) + ':' + val.slice(-32) + ']';
        }
        return val;
      });
    } catch (e) {
      return String(Date.now());
    }
  }

  function isUncertainWriteOnTimeout(action, data) {
    var act = String(action || '').trim();
    var d = data || {};
    if (act === 'saveSoal') return !d.id_soal;
    if (act === 'savePaketUjian') return !d.id_paket;
    if (act === 'saveUser') return !d.id_user;
    if (act === 'saveSurvei') return !d.id_survei;
    return [
      'createBackup',
      'restoreBackup',
      'resetModuleData',
      'runMigration',
      'importSoalBatch',
      'importUsersBatch',
      'uploadMediaSoal',
      'uploadBrandingAsset',
      'savePengumuman',
      'saveAkademikRombel',
      'saveSurveiQuestionsBatch',
      'resetUserPassword',
      'resetPasswordByClass',
      'createActivationCodes',
      'rotateExamToken',
      'submitSurvei'
    ].indexOf(act) > -1;
  }

  function clearWriteSafetyCaches() {
    _inflightWrites = {};
    _pendingWriteReqIds = {};
    _recentTimedOutWrites = {};
  }

  function getSessionEpoch() {
    return _sessionEpoch;
  }

  function setSessionInvalidHandler(fn) {
    _sessionInvalidHandler = (typeof fn === 'function') ? fn : null;
  }

  function getGasUrl() {
    var url = (window.APP_CONFIG && window.APP_CONFIG.GAS_URL) ? String(window.APP_CONFIG.GAS_URL).trim() : '';
    if (!url || url.indexOf('TEMPEL_URL') > -1 || !/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(url)) {
      return '';
    }
    return url;
  }

  function parseTokenMeta(tokenStr) {
    var invalid = {
      validShape: false,
      malformed: true,
      u: '',
      x: 0,
      hasValidExpiry: false,
      isExpired: true
    };
    try {
      var t = String(tokenStr !== undefined && tokenStr !== null ? tokenStr : (getToken() || '')).trim();
      if (!t) return invalid;
      var parts = t.split('.');
      if (parts.length !== 2 || !parts[0] || !parts[1]) return invalid;

      var b64 = parts[0].replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      var bin = atob(b64);
      var raw = bin;
      if (typeof TextDecoder === 'function') {
        var bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        raw = new TextDecoder().decode(bytes);
      }
      var payload = JSON.parse(raw);
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return invalid;

      var u = (typeof payload.u === 'string' || typeof payload.u === 'number') ? String(payload.u).trim() : '';
      var rawX = payload.x;
      var xNum = Number(rawX);
      var hasValidExpiry = (typeof rawX === 'number' || (typeof rawX === 'string' && rawX.trim() !== '')) && isFinite(xNum) && xNum > 0;
      var isExpired = !hasValidExpiry || xNum < Date.now();

      return {
        validShape: true,
        malformed: false,
        u: u,
        x: hasValidExpiry ? xNum : 0,
        hasValidExpiry: hasValidExpiry,
        isExpired: isExpired
      };
    } catch (e) {
      return invalid;
    }
  }

  function getTokenUserId(tokenStr) {
    var meta = parseTokenMeta(tokenStr);
    return (meta.validShape && meta.u) ? meta.u : '';
  }

  function hasPersistentToken() {
    try { return !!localStorage.getItem(TOKEN_KEY); } catch (e) { return false; }
  }

  function isRememberActive() {
    try {
      var mode = localStorage.getItem(REMEMBER_MODE_KEY);
      if (mode === '1') return true;
      if (mode === '0') return false;
      // Pertahankan kompatibilitas sesi persisten lama yang sudah memiliki token valid di localStorage
      return hasPersistentToken();
    } catch (e) { return false; }
  }

  function getToken() {
    try { return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
  }

  function setToken(t, remember) {
    try {
      var prevToken = getToken();
      var prevUid = getTokenUserId(prevToken);
      var nextStr = (t !== undefined && t !== null) ? String(t) : '';
      if (nextStr) {
        var nextUid = getTokenUserId(nextStr);
        if (nextStr !== prevToken) {
          _sessionEpoch++;
          _inflight = {};
          clearWriteSafetyCaches();
        }
        if ((prevUid && nextUid && prevUid !== nextUid) || (prevToken && nextStr !== prevToken && (!prevUid || !nextUid))) {
          _writeEpoch++;
          setBootCache(null);
        }
        if (remember !== undefined) {
          localStorage.setItem(REMEMBER_MODE_KEY, remember ? '1' : '0');
        }
        var persist = (remember !== undefined) ? !!remember : isRememberActive();
        if (persist) {
          localStorage.setItem(TOKEN_KEY, nextStr);
          sessionStorage.removeItem(TOKEN_KEY);
        } else {
          sessionStorage.setItem(TOKEN_KEY, nextStr);
          localStorage.removeItem(TOKEN_KEY);
        }
      } else {
        _sessionEpoch++;
        _writeEpoch++;
        _inflight = {};
        clearWriteSafetyCaches();
        localStorage.removeItem(TOKEN_KEY);
        sessionStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(REMEMBER_MODE_KEY);
        localStorage.removeItem(REMEMBER_USER_KEY);
      }
    } catch (e) {}
  }

  function getSavedUsername() {
    return '';
  }

  function setSavedUsername() {
    try { localStorage.removeItem(REMEMBER_USER_KEY); } catch (e) {}
  }

  function getPublicBrandingCache() {
    try {
      var raw = localStorage.getItem(PUBLIC_BRAND_CACHE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function setPublicBrandingCache(brandingObj) {
    try {
      if (brandingObj && typeof brandingObj === 'object') {
        localStorage.setItem(PUBLIC_BRAND_CACHE_KEY, JSON.stringify(brandingObj));
      }
    } catch (e) {}
  }

  function getBootCache() {
    try {
      var tok = getToken();
      if (!tok) {
        setBootCache(null);
        return null;
      }
      var meta = parseTokenMeta(tok);
      if (!meta.validShape || !meta.u || !meta.hasValidExpiry) {
        setBootCache(null);
        return null;
      }
      if (meta.isExpired) {
        // Cegah dashboard cache tampil sesaat saat token lokal sudah melewati waktu expiry
        return null;
      }
      var raw = sessionStorage.getItem(BOOT_CACHE_KEY) || localStorage.getItem(BOOT_CACHE_KEY);
      var parsed = raw ? JSON.parse(raw) : null;
      if (!parsed || !parsed.data || !parsed.data.user) return null;

      var cacheUid = String(parsed.uid || parsed.data.user.id_user || '').trim();
      if (!cacheUid || meta.u !== cacheUid) {
        // Isolasi ketat: cegah cache akun sebelumnya tampil pada sesi akun berbeda
        setBootCache(null);
        return null;
      }
      return parsed;
    } catch (e) { return null; }
  }

  function setBootCache(data) {
    try {
      if (data) {
        var tok = getToken();
        if (!tok) return;
        var tokUid = getTokenUserId(tok);
        var dataUid = (data.user && data.user.id_user) ? String(data.user.id_user).trim() : '';
        var uid = dataUid || tokUid;
        if (!tokUid || !uid || tokUid !== uid) {
          return;
        }
        var json = JSON.stringify({ ts: Date.now(), uid: uid, data: data });
        if (isRememberActive()) {
          localStorage.setItem(BOOT_CACHE_KEY, json);
          sessionStorage.removeItem(BOOT_CACHE_KEY);
        } else {
          sessionStorage.setItem(BOOT_CACHE_KEY, json);
          localStorage.removeItem(BOOT_CACHE_KEY);
        }
      } else {
        localStorage.removeItem(BOOT_CACHE_KEY);
        sessionStorage.removeItem(BOOT_CACHE_KEY);
      }
    } catch (e) {}
  }

  function clearSession() {
    setToken('');
    setBootCache(null);
  }

  async function publicConfig() {
    var url = getGasUrl();
    if (!url) return null;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
    var timeoutMs = getActionTimeoutMs('publicConfig');
    var controller = (typeof AbortController === 'function') ? new AbortController() : null;
    var timerId = controller ? setTimeout(function () {
      try { controller.abort(); } catch (e) {}
    }, timeoutMs) : null;
    try {
      var opts = controller ? { signal: controller.signal } : {};
      var res = await fetch(url + '?action=publicConfig', opts);
      if (timerId) clearTimeout(timerId);
      if (!res || !res.ok) return null;
      var json = await res.json();
      return (json && json.success) ? json.data : null;
    } catch (e) {
      if (timerId) clearTimeout(timerId);
      return null;
    }
  }

  async function rawPost(action, data, reqMeta) {
    var reqEpoch = _sessionEpoch;
    var reqToken = getToken();
    var meta = reqMeta || {};
    var isReadOnly = !!meta.isRead;
    var clientRequestId = meta.clientRequestId || makeClientRequestId(action);
    var isAuthEndpoint = (action === 'login' || action === 'loginDemo' || action === 'registerGuruWithCode' || action === 'publicConfig' || action === 'requestPasswordHelp');
    var isLoginAction = (action === 'login' || action === 'loginDemo' || action === 'registerGuruWithCode');
    var isLogoutAction = (action === 'logout');

    function isStaleRequest() {
      if (isLoginAction) {
        return reqEpoch !== _sessionEpoch || !!getToken();
      }
      if (!isAuthEndpoint) {
        return reqEpoch !== _sessionEpoch || reqToken !== getToken();
      }
      return false;
    }

    var url = getGasUrl();
    if (!url) {
      return { success: false, message: 'Konfigurasi server belum diisi: periksa GAS_URL di js/config.js.', code: 'NO_CONFIG' };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { success: false, message: 'Koneksi internet terputus. Periksa jaringan Anda lalu coba lagi.', code: 'OFFLINE' };
    }
    var timeoutMs = getActionTimeoutMs(action);
    var controller = (typeof AbortController === 'function') ? new AbortController() : null;
    var didTimeout = false;
    // Catatan teknis: AbortController menghentikan tunggu di browser, bukan membatalkan eksekusi yang terlanjur diterima server GAS.
    var timerId = controller ? setTimeout(function () {
      didTimeout = true;
      try { controller.abort(); } catch (e) {}
    }, timeoutMs) : null;

    try {
      var bodyObj = {
        action: action,
        token: reqToken,
        data: data || {}
      };
      if (!isReadOnly) {
        bodyObj.client_request_id = clientRequestId;
      }
      var fetchOpts = {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // WAJIB anti-CORS preflight GAS
        body: JSON.stringify(bodyObj)
      };
      if (controller) fetchOpts.signal = controller.signal;

      var res = await fetch(url, fetchOpts);
      if (timerId) clearTimeout(timerId);
      if (isStaleRequest()) {
        return { success: false, stale: true, code: 'STALE_SESSION', message: '' };
      }
      if (!res.ok) {
        return { success: false, message: 'Server merespons dengan gangguan (HTTP ' + res.status + '). Coba beberapa saat lagi.', code: 'SERVER_ERROR' };
      }
      var json;
      try {
        json = await res.json();
      } catch (parseErr) {
        if (isStaleRequest()) {
          return { success: false, stale: true, code: 'STALE_SESSION', message: '' };
        }
        return { success: false, message: 'Respons server tidak dapat dibaca. Coba beberapa saat lagi.', code: 'SERVER_ERROR' };
      }
      if (isStaleRequest()) {
        return { success: false, stale: true, code: 'STALE_SESSION', message: '' };
      }

      var msgStr = String((json && json.message) || '');
      var isSessionInvalid = !isAuthEndpoint && !isLogoutAction && json && !json.success && (
        json.code === 'UNAUTHORIZED' ||
        /^Sesi\s+(pengguna\s+|Anda\s+telah\s+)?(berakhir|tidak valid)/i.test(msgStr) ||
        /Silakan login kembali/i.test(msgStr)
      );
      if (isSessionInvalid) {
        json.code = 'UNAUTHORIZED';
        clearSession();
        if (_sessionInvalidHandler) {
          try { _sessionInvalidHandler(msgStr); } catch (cbErr) {}
        }
      }
      return json;
    } catch (err) {
      if (timerId) clearTimeout(timerId);
      if (isStaleRequest()) {
        return { success: false, stale: true, code: 'STALE_SESSION', message: '' };
      }
      if (didTimeout || (err && err.name === 'AbortError')) {
        return {
          success: false,
          maybeProcessed: !isReadOnly,
          abortedLocallyOnly: true,
          clientRequestId: clientRequestId,
          message: isReadOnly
            ? 'Koneksi ke server habis waktu (timeout). Periksa jaringan Anda lalu coba lagi.'
            : 'Koneksi ke server habis waktu (timeout). Menghentikan tunggu di browser tidak membatalkan proses yang mungkin sudah diterima server — periksa atau muat ulang data sebelum mencoba ulang.',
          code: 'TIMEOUT'
        };
      }
      var offlineNow = (typeof navigator !== 'undefined' && navigator.onLine === false);
      return {
        success: false,
        message: offlineNow
          ? 'Koneksi internet terputus saat menghubungi server. Periksa jaringan Anda.'
          : 'Tidak dapat terhubung ke server aplikasi. Periksa koneksi internet atau coba beberapa saat lagi.',
        code: offlineNow ? 'OFFLINE' : 'NETWORK'
      };
    }
  }

  /**
   * Pemanggil API teroptimasi dengan deduplikasi in-flight (baca & tulis) dan proteksi retry timeout.
   */
  async function call(action, data, opts) {
    var cfg = opts || {};
    var act = String(action || '').trim();
    var isRead = /^(get|list|boot|public|ping|download|gradeSimulasi)/i.test(act);
    if (isRead) {
      var key = _sessionEpoch + '|' + _writeEpoch + '|' + act + '|' + buildPayloadSig(data);
      if (_inflight[key]) return _inflight[key];

      var pRead = rawPost(act, data, { isRead: true });
      _inflight[key] = pRead;
      pRead.then(function (r) {
        if (_inflight[key] === pRead) {
          delete _inflight[key];
        }
        if (act === 'boot' && r && r.success && !r.stale) {
          _recentTimedOutWrites = {};
          _pendingWriteReqIds = {};
        }
      }, function () {
        if (_inflight[key] === pRead) {
          delete _inflight[key];
        }
      });
      return pRead;
    }

    _writeEpoch++;
    var writeSig = cfg.dedupKey ? String(cfg.dedupKey) : buildPayloadSig(data);
    var wKey = _sessionEpoch + '|' + act + '|' + writeSig;

    if (!cfg.allowParallel && _inflightWrites[wKey]) {
      return _inflightWrites[wKey];
    }

    var uncertainRisk = isUncertainWriteOnTimeout(act, data);
    var prevTimeout = _recentTimedOutWrites[wKey];
    if (uncertainRisk && prevTimeout && !cfg.forceRetry && (Date.now() - prevTimeout.ts < 120000)) {
      return {
        success: false,
        code: 'RETRY_BLOCKED_UNCERTAIN',
        maybeProcessed: true,
        clientRequestId: prevTimeout.requestId,
        message: 'Permintaan sebelumnya habis waktu (timeout) dan proses di server mungkin telah berhasil. Muat ulang / periksa data terlebih dahulu untuk menghindari transaksi ganda.'
      };
    }

    var clientRequestId = _pendingWriteReqIds[wKey] || makeClientRequestId(act);
    _pendingWriteReqIds[wKey] = clientRequestId;

    var pWrite = rawPost(act, data, { isRead: false, clientRequestId: clientRequestId });
    if (!cfg.allowParallel) {
      _inflightWrites[wKey] = pWrite;
    }

    var cleanupWrite = function (res) {
      if (_inflightWrites[wKey] === pWrite) {
        delete _inflightWrites[wKey];
      }
      if (res && res.code === 'TIMEOUT') {
        if (uncertainRisk) {
          _recentTimedOutWrites[wKey] = { ts: Date.now(), requestId: clientRequestId };
        }
      } else {
        if (_pendingWriteReqIds[wKey] === clientRequestId) {
          delete _pendingWriteReqIds[wKey];
        }
        delete _recentTimedOutWrites[wKey];
      }
    };
    pWrite.then(cleanupWrite, function () {
      if (_inflightWrites[wKey] === pWrite) {
        delete _inflightWrites[wKey];
      }
    });
    return pWrite;
  }

  function clearWriteGuard(action, data, dedupKey) {
    var act = String(action || '').trim();
    var writeSig = dedupKey ? String(dedupKey) : buildPayloadSig(data);
    var wKey = _sessionEpoch + '|' + act + '|' + writeSig;
    delete _pendingWriteReqIds[wKey];
    delete _recentTimedOutWrites[wKey];
  }

  return {
    getGasUrl: getGasUrl,
    getSessionEpoch: getSessionEpoch,
    parseTokenMeta: parseTokenMeta,
    getToken: getToken,
    getTokenUserId: getTokenUserId,
    setToken: setToken,
    clearSession: clearSession,
    setSessionInvalidHandler: setSessionInvalidHandler,
    isRememberActive: isRememberActive,
    getSavedUsername: getSavedUsername,
    setSavedUsername: setSavedUsername,
    getPublicBrandingCache: getPublicBrandingCache,
    setPublicBrandingCache: setPublicBrandingCache,
    getBootCache: getBootCache,
    setBootCache: setBootCache,
    publicConfig: publicConfig,
    clearWriteGuard: clearWriteSafetyCaches,
    clearWriteGuardFor: clearWriteGuard,
    getActionTimeoutMs: getActionTimeoutMs,
    call: call
  };
})();
