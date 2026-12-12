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
  var _writeEpoch = 0;
  var _sessionInvalidHandler = null;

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

  function getTokenUserId(tokenStr) {
    try {
      var t = String(tokenStr || getToken() || '');
      var b64 = (t.split('.')[0] || '').replace(/-/g, '+').replace(/_/g, '/');
      if (!b64) return '';
      while (b64.length % 4) b64 += '=';
      var bin = atob(b64);
      var raw = bin;
      if (typeof TextDecoder === 'function') {
        var bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        raw = new TextDecoder().decode(bytes);
      }
      var payload = JSON.parse(raw);
      return (payload && payload.u) ? String(payload.u) : '';
    } catch (e) {
      return '';
    }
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
      var prevUid = getTokenUserId(getToken());
      if (t) {
        var nextUid = getTokenUserId(t);
        if (prevUid && nextUid && prevUid !== nextUid) {
          _writeEpoch++;
          _inflight = {};
          setBootCache(null);
        }
        if (remember !== undefined) {
          localStorage.setItem(REMEMBER_MODE_KEY, remember ? '1' : '0');
        }
        var persist = (remember !== undefined) ? !!remember : isRememberActive();
        if (persist) {
          localStorage.setItem(TOKEN_KEY, t);
          sessionStorage.removeItem(TOKEN_KEY);
        } else {
          sessionStorage.setItem(TOKEN_KEY, t);
          localStorage.removeItem(TOKEN_KEY);
        }
      } else {
        _writeEpoch++;
        _inflight = {};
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
      var raw = sessionStorage.getItem(BOOT_CACHE_KEY) || localStorage.getItem(BOOT_CACHE_KEY);
      var parsed = raw ? JSON.parse(raw) : null;
      if (!parsed || !parsed.data || !parsed.data.user) return null;

      var tokUid = getTokenUserId(tok);
      var cacheUid = String(parsed.uid || parsed.data.user.id_user || '');
      if (tokUid && cacheUid && tokUid !== cacheUid) {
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
        var uid = (data.user && data.user.id_user) ? String(data.user.id_user) : getTokenUserId();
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
    try {
      var res = await fetch(url + '?action=publicConfig');
      var json = await res.json();
      return json.success ? json.data : null;
    } catch (e) {
      return null;
    }
  }

  async function rawPost(action, data) {
    var url = getGasUrl();
    if (!url) {
      return { success: false, message: 'Konfigurasi server belum diisi: periksa GAS_URL di js/config.js.', code: 'NO_CONFIG' };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { success: false, message: 'Koneksi internet terputus. Periksa jaringan Anda lalu coba lagi.', code: 'OFFLINE' };
    }
    var timeoutMs = /(upload|backup|import|migration)/i.test(String(action || '')) ? 45000 : 25000;
    var controller = (typeof AbortController === 'function') ? new AbortController() : null;
    var didTimeout = false;
    var timerId = controller ? setTimeout(function () {
      didTimeout = true;
      try { controller.abort(); } catch (e) {}
    }, timeoutMs) : null;

    try {
      var fetchOpts = {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // WAJIB anti-CORS preflight GAS
        body: JSON.stringify({
          action: action,
          token: getToken(),
          data: data || {}
        })
      };
      if (controller) fetchOpts.signal = controller.signal;

      var res = await fetch(url, fetchOpts);
      if (timerId) clearTimeout(timerId);
      if (!res.ok) {
        return { success: false, message: 'Server merespons dengan gangguan (HTTP ' + res.status + '). Coba beberapa saat lagi.', code: 'SERVER_ERROR' };
      }
      var json;
      try {
        json = await res.json();
      } catch (parseErr) {
        return { success: false, message: 'Respons server tidak dapat dibaca. Coba beberapa saat lagi.', code: 'SERVER_ERROR' };
      }

      var msgStr = String((json && json.message) || '');
      var isAuthEndpoint = (action === 'login' || action === 'publicConfig' || action === 'requestPasswordHelp');
      var isSessionInvalid = !isAuthEndpoint && json && !json.success && (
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
      if (didTimeout || (err && err.name === 'AbortError')) {
        return {
          success: false,
          message: 'Koneksi ke server habis waktu (timeout). Periksa jaringan Anda lalu coba lagi.',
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
   * Pemanggil API teroptimasi dengan deduplikasi in-flight untuk request baca.
   */
  async function call(action, data) {
    var isRead = /^(get|list|boot|public|ping)/i.test(action);
    if (!isRead) {
      _writeEpoch++;
      return rawPost(action, data);
    }
    var key = _writeEpoch + '|' + action + '|' + JSON.stringify(data || {});
    if (_inflight[key]) return _inflight[key];

    var p = rawPost(action, data);
    _inflight[key] = p;
    p.then(function () { delete _inflight[key]; }, function () { delete _inflight[key]; });
    return p;
  }

  return {
    getGasUrl: getGasUrl,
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
    call: call
  };
})();
