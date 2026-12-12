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
  var _inflight = {};
  var _writeEpoch = 0;

  function getGasUrl() {
    var url = (window.APP_CONFIG && window.APP_CONFIG.GAS_URL) ? String(window.APP_CONFIG.GAS_URL).trim() : '';
    if (!url || url.indexOf('TEMPEL_URL') > -1 || !/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(url)) {
      return '';
    }
    return url;
  }

  function isRememberActive() {
    try { return localStorage.getItem(REMEMBER_MODE_KEY) !== '0'; } catch (e) { return true; }
  }

  function getToken() {
    try { return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
  }

  function setToken(t, remember) {
    try {
      if (remember !== undefined) {
        localStorage.setItem(REMEMBER_MODE_KEY, remember ? '1' : '0');
      }
      if (t) {
        if (isRememberActive()) {
          localStorage.setItem(TOKEN_KEY, t);
          sessionStorage.removeItem(TOKEN_KEY);
        } else {
          sessionStorage.setItem(TOKEN_KEY, t);
          localStorage.removeItem(TOKEN_KEY);
        }
      } else {
        localStorage.removeItem(TOKEN_KEY);
        sessionStorage.removeItem(TOKEN_KEY);
      }
    } catch (e) {}
  }

  function getSavedUsername() {
    try { return localStorage.getItem(REMEMBER_USER_KEY) || ''; } catch (e) { return ''; }
  }

  function setSavedUsername(u) {
    try {
      if (u) localStorage.setItem(REMEMBER_USER_KEY, String(u));
      else localStorage.removeItem(REMEMBER_USER_KEY);
    } catch (e) {}
  }

  function getBootCache() {
    try {
      var raw = sessionStorage.getItem(BOOT_CACHE_KEY) || localStorage.getItem(BOOT_CACHE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function setBootCache(data) {
    try {
      if (data) {
        var json = JSON.stringify({ ts: Date.now(), data: data });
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
      return { success: false, message: 'Konfigurasi belum lengkap: isi GAS_URL di js/config.js terlebih dahulu.', code: 'NO_CONFIG' };
    }
    try {
      var res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // WAJIB anti-CORS preflight GAS
        body: JSON.stringify({
          action: action,
          token: getToken(),
          data: data || {}
        })
      });
      var json = await res.json();
      if (!json.success && /Sesi berakhir|tidak valid/i.test(json.message || '')) {
        setToken('');
        setBootCache(null);
      }
      return json;
    } catch (err) {
      return { success: false, message: 'Gagal terhubung ke server GAS: ' + (err.message || err), code: 'NETWORK' };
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
    setToken: setToken,
    isRememberActive: isRememberActive,
    getSavedUsername: getSavedUsername,
    setSavedUsername: setSavedUsername,
    getBootCache: getBootCache,
    setBootCache: setBootCache,
    publicConfig: publicConfig,
    call: call
  };
})();
