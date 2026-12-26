/**
 * app.js — Aplikasi Web SPA CBT TKA SD 2027 (Pure REST API + GAS Scale Turbo)
 * Fitur: Instan tab-switching dari cache boot, Optimistic UI, Exam Runner + Offline Fallback,
 * Survei Lingkungan Belajar Terisolasi, & Pusat Pengaturan Sistem/Branding 7-Modul.
 */
(function () {
  'use strict';

  var root = document.getElementById('app');
  var modalRoot = document.getElementById('modalRoot');
  var toastRoot = document.getElementById('toastRoot');

  var state = {
    boot: null,
    publicBranding: null,
    activeRoute: 'dashboard',
    sidebarCollapsed: (function () { try { return localStorage.getItem('cbt_sidebar_collapsed') === '1'; } catch (e) { return false; } })(),
    subTab: {
      survei: 'kelola',
      surveiAdminCat: 'all',
      survei_lingkungan: 'daftar',
      survei_karakter: 'daftar',
      pengaturan: 'branding',
      laporan: 'nilai',
      guruSiswa: 'users',
      akunTab: 'users',
      dashChart: 'paket'
    },
    proktorFilterSekolah: '',
    lapSort: 'terbaru',
    proktorFilter: {
      q: '',
      kelas: '',
      status: ''
    },
    paketUI: {
      mapelTab: 'Bahasa Indonesia',
      selectedId: '',
      rightTab: 'soal',
      justSavedBanner: '',
      previewDevice: 'desktop'
    },
    brandDraft: null,
    userLogsCache: null,
    userFilter: {
      sek: '',
      role: '',
      status: '',
      q: ''
    },
    exam: null,          // State ujian aktif siswa
    surveyRun: null,     // State pengisian survei aktif
    chartInstances: {},
    proktorTimer: null,
    examTimer: null,
    surveyTimer: null,
    autosaveTimer: null,
    lastActivityTs: Date.now(),
    networkErrorMsg: '',
    isRetryingBoot: false,
    isLoggingOut: false
  };
  var loginRequestSeq = 0;
  var activeLoginReqId = 0;
  var activeLightboxCleanup = null;
  var activeExamVisCleanup = null;
  var activeOnlineCleanup = null;
  var sbResizeTimer = null;
  var proktorReqSeq = 0;
  var svMonReqSeq = 0;
  var svAnaReqSeq = 0;

  function isStaleCall(res, reqEpoch, reqToken) {
    if (res && res.stale) return true;
    if (reqEpoch !== undefined && reqEpoch !== ApiClient.getSessionEpoch()) return true;
    if (reqToken !== undefined && reqToken !== ApiClient.getToken()) return true;
    return false;
  }

  var activeUsrMenuCleanup = null;
  function closeActiveUsrMenu() {
    if (typeof activeUsrMenuCleanup === 'function') {
      try { activeUsrMenuCleanup(); } catch (e) {}
      activeUsrMenuCleanup = null;
    }
    var staleMenu = document.getElementById('usrFloatingMenu');
    if (staleMenu && staleMenu.parentNode) staleMenu.parentNode.removeChild(staleMenu);
  }

  function closeImageLightbox() {
    if (typeof activeLightboxCleanup === 'function') {
      try { activeLightboxCleanup(); } catch (e) {}
      activeLightboxCleanup = null;
    }
    var lb = document.getElementById('lightboxRoot');
    if (lb) {
      lb.innerHTML = '';
      if (lb.parentNode) lb.parentNode.removeChild(lb);
    }
  }

  function detachExamVisListener() {
    if (typeof activeExamVisCleanup === 'function') {
      try { activeExamVisCleanup(); } catch (e) {}
      activeExamVisCleanup = null;
    }
  }

  function detachOnlineSyncListeners() {
    if (typeof activeOnlineCleanup === 'function') {
      try { activeOnlineCleanup(); } catch (e) {}
      activeOnlineCleanup = null;
    }
  }

  function removeSbFloatingTip() {
    var tip = document.getElementById('sbFloatingTip');
    if (tip && tip.parentNode) tip.parentNode.removeChild(tip);
  }

  // ============================================
  // UTILITAS UI, TOAST, MODAL, ESCAPE HTML & BRANDING
  // ============================================
  function esc(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function fmtShortTime(iso) {
    if (!iso) return '-';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function fmtDurSec(sec) {
    var s = Number(sec || 0);
    if (!s || s < 0) return '-';
    var m = Math.floor(s / 60);
    var rem = s % 60;
    if (m <= 0) return rem + ' dtk';
    return m + ' mnt' + (rem ? ' ' + rem + ' dtk' : '');
  }

  function buildAvatarSvg(bg, fg, kind) {
    var inner = '';
    if (kind === 'star') {
      inner = '<polygon points="32,12 38,25 52,27 42,37 44,51 32,44 20,51 22,37 12,27 26,25" fill="' + fg + '"/>';
    } else if (kind === 'book') {
      inner = '<path d="M16 20c5-3 11-2 16 2 5-4 11-5 16-2v25c-5-3-11-2-16 2-5-4-11-5-16-2V20z" fill="' + fg + '"/><line x1="32" y1="22" x2="32" y2="47" stroke="' + bg + '" stroke-width="2.5"/>';
    } else if (kind === 'grad') {
      inner = '<polygon points="32,16 52,25 32,34 12,25" fill="' + fg + '"/><path d="M20 30v10c0 4 5 7 12 7s12-3 12-7V30l-12 5-12-5z" fill="' + fg + '" opacity="0.9"/><rect x="49" y="25" width="3" height="14" rx="1.5" fill="' + fg + '"/>';
    } else if (kind === 'hijab') {
      inner = '<path d="M15 49c1-13 6-26 17-26s16 13 17 26H15z" fill="' + fg + '"/><circle cx="32" cy="27" r="10" fill="#FDE68A"/><path d="M22 26c3-7 17-7 20 0-3-2-17-2-20 0z" fill="' + fg + '"/>';
    } else if (kind === 'girl') {
      inner = '<circle cx="20" cy="24" r="6" fill="' + fg + '"/><circle cx="44" cy="24" r="6" fill="' + fg + '"/><circle cx="32" cy="25" r="11" fill="#FDE68A"/><path d="M21 23c2-8 20-8 22 0-4-4-18-4-22 0z" fill="' + fg + '"/><path d="M17 52c2-10 8-14 15-14s13 4 15 14H17z" fill="' + fg + '"/>';
    } else if (kind === 'glasses') {
      inner = '<circle cx="32" cy="25" r="11" fill="#FDE68A"/><path d="M21 22c2-7 20-7 22 0-5-3-17-3-22 0z" fill="' + fg + '"/><circle cx="27" cy="26" r="4" fill="none" stroke="#1E293B" stroke-width="2"/><circle cx="37" cy="26" r="4" fill="none" stroke="#1E293B" stroke-width="2"/><line x1="31" y1="26" x2="33" y2="26" stroke="#1E293B" stroke-width="2"/><path d="M17 52c2-10 8-14 15-14s13 4 15 14H17z" fill="' + fg + '"/>';
    } else {
      inner = '<circle cx="32" cy="25" r="11" fill="#FDE68A"/><path d="M21 22c2-8 20-8 22 0-4-4-18-4-22 0z" fill="' + fg + '"/><path d="M17 52c2-10 8-14 15-14s13 4 15 14H17z" fill="' + fg + '"/>';
    }
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="' + bg + '"/>' + inner + '</svg>';
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }

  var AVATAR_PRESETS = [
    { id: 'avatar:siswa-putra', label: 'Putra', src: buildAvatarSvg('#DBEAFE', '#1D4ED8', 'boy') },
    { id: 'avatar:siswa-putri', label: 'Putri', src: buildAvatarSvg('#FCE7F3', '#BE185D', 'girl') },
    { id: 'avatar:siswi-hijab', label: 'Hijab', src: buildAvatarSvg('#D1FAE5', '#047857', 'hijab') },
    { id: 'avatar:siswa-pintar', label: 'Cerdas', src: buildAvatarSvg('#FEF3C7', '#B45309', 'glasses') },
    { id: 'avatar:guru-pria', label: 'Pak Guru', src: buildAvatarSvg('#E0E7FF', '#3730A3', 'glasses') },
    { id: 'avatar:guru-wanita', label: 'Bu Guru', src: buildAvatarSvg('#EDE9FE', '#6D28D9', 'girl') },
    { id: 'avatar:guru-hijab', label: 'Bu Hijab', src: buildAvatarSvg('#CCFBF1', '#0F766E', 'hijab') },
    { id: 'avatar:juara-toga', label: 'Juara', src: buildAvatarSvg('#FEF9C3', '#CA8A04', 'grad') },
    { id: 'avatar:bintang', label: 'Bintang', src: buildAvatarSvg('#FFE4E6', '#E11D48', 'star') },
    { id: 'avatar:buku', label: 'Literasi', src: buildAvatarSvg('#E0F2FE', '#0284C7', 'book') }
  ];

  function resolveAvatarSrc(val) {
    var s = String(val || '').trim();
    if (!s) return '';
    if (s.indexOf('avatar:') === 0) {
      var found = AVATAR_PRESETS.find(function (a) { return a.id === s; });
      return found ? found.src : '';
    }
    return s;
  }

  function renderAvatarHtml(user, fallbackInitials) {
    var src = resolveAvatarSrc(user && user.foto_profil_url);
    if (src) return '<img src="' + esc(src) + '" alt="Avatar">';
    return esc(fallbackInitials || 'U');
  }

  function normalizeWaDigits(raw) {
    var digits = String(raw || '').replace(/[^\d]/g, '');
    if (!digits) return '';
    if (digits.indexOf('0') === 0) digits = '62' + digits.slice(1);
    else if (digits.indexOf('8') === 0) digits = '62' + digits;
    return digits;
  }

  function buildAdminWaLink(msgText, overrideNum) {
    var s = getSettings();
    var rawNum = overrideNum !== undefined ? overrideNum : s.whatsapp_admin;
    var num = normalizeWaDigits(rawNum);
    if (!num || num.length < 9) return '';
    var appNm = (typeof getLoginBranding === 'function' ? getLoginBranding(s).nama_aplikasi : s.nama_aplikasi) || 'RUANG ADYNA';
    var txt = msgText || ('Halo Admin ' + appNm + ', saya ingin mendapatkan Kode Aktivasi Akun Guru untuk sekolah kami.');
    return 'https://wa.me/' + num + '?text=' + encodeURIComponent(txt);
  }

  function resizePhotoForUpload(fileOrBlob, maxDim, squareCrop) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('Gagal membaca file gambar.')); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('Format gambar tidak valid.')); };
        img.onload = function () {
          var canvas = document.createElement('canvas');
          var w = img.width;
          var h = img.height;
          if (squareCrop) {
            var side = Math.min(w, h);
            var sx = Math.floor((w - side) / 2);
            var sy = Math.floor((h - side) / 2);
            canvas.width = maxDim;
            canvas.height = maxDim;
            canvas.getContext('2d').drawImage(img, sx, sy, side, side, 0, 0, maxDim, maxDim);
          } else {
            var maxW = maxDim;
            var maxH = Math.round(maxDim * 1.85);
            var scale = Math.min(1, maxW / w, maxH / h);
            canvas.width = Math.max(1, Math.round(w * scale));
            canvas.height = Math.max(1, Math.round(h * scale));
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          }
          var outType = squareCrop ? 'image/jpeg' : ((fileOrBlob.type === 'image/png' && reader.result.length < 850000) ? 'image/png' : 'image/jpeg');
          resolve({
            base64: canvas.toDataURL(outType, 0.86),
            mimeType: outType,
            filename: (fileOrBlob.name || ('img_' + Date.now() + (outType === 'image/png' ? '.png' : '.jpg')))
          });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(fileOrBlob);
    });
  }

  function formatSoalText(raw) {
    var s = String(raw === undefined || raw === null ? '' : raw)
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .trim();
    if (!s) return '';
    if (!/<(br|p|div|ul|ol|li)\b/i.test(s)) {
      s = s.replace(/\r?\n/g, '<br>');
    }
    return s;
  }

  function toast(msg, type) {
    if (!toastRoot) return;
    var text = String(msg === undefined || msg === null ? '' : msg).trim();
    if (!text) return;
    var cls = type === 'err' ? 'toast-err' : (type === 'warn' ? 'toast-warn' : (type === 'info' ? 'toast-info' : 'toast-ok'));
    var el = document.createElement('div');
    el.className = 'toast ' + cls;
    el.textContent = text;
    toastRoot.appendChild(el);
    setTimeout(function () {
      try {
        if (el && el.parentNode) el.parentNode.removeChild(el);
      } catch (e) {}
    }, 3500);
  }

  function openModal(title, bodyHtml, footHtml, large) {
    if (!modalRoot) return;
    modalRoot.innerHTML =
      '<div class="modal-backdrop" id="modalBackdrop">' +
        '<div class="modal-box ' + (large ? 'modal-lg' : '') + '" role="dialog" aria-modal="true">' +
          '<div class="modal-head"><h3>' + esc(title) + '</h3>' +
            '<button class="icon-btn" id="modalCloseBtn" type="button" title="Tutup"><i data-lucide="x"></i></button>' +
          '</div>' +
          '<div class="modal-body" id="modalBody">' + bodyHtml + '</div>' +
          (footHtml ? '<div class="modal-foot" id="modalFoot">' + footHtml + '</div>' : '') +
        '</div>' +
      '</div>';
    refreshIcons();
    bindPasswordToggles(modalRoot);
    var closeBtn = document.getElementById('modalCloseBtn');
    if (closeBtn) closeBtn.onclick = closeModal;
  }

  function renderPasswordField(id, label, placeholder, extraAttrs) {
    return '<div class="field">' +
      '<label for="' + esc(id) + '">' + esc(label) + '</label>' +
      '<div class="pw-wrap">' +
        '<input class="input" id="' + esc(id) + '" type="password" placeholder="' + esc(placeholder || '') + '" ' + (extraAttrs || '') + '>' +
        '<button type="button" class="pw-toggle" data-pw-for="' + esc(id) + '" aria-label="Tampilkan kata sandi" title="Tampilkan / sembunyikan kata sandi">' +
          '<i data-lucide="eye"></i>' +
        '</button>' +
      '</div>' +
    '</div>';
  }

  function bindPasswordToggles(container) {
    (container || document).querySelectorAll('.pw-toggle[data-pw-for]').forEach(function (btn) {
      if (btn.getAttribute('data-pw-bound') === '1') return;
      btn.setAttribute('data-pw-bound', '1');
      btn.onclick = function () {
        var inp = document.getElementById(btn.getAttribute('data-pw-for'));
        if (!inp) return;
        var show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        btn.setAttribute('aria-label', show ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi');
        btn.innerHTML = '<i data-lucide="' + (show ? 'eye-off' : 'eye') + '"></i>';
        refreshIcons();
      };
    });
    refreshIcons();
  }

  function closeModal() {
    closeActiveUsrMenu();
    if (modalRoot) modalRoot.innerHTML = '';
  }

  async function runWithBtnLock(btn, busyText, asyncFn) {
    if (btn && btn.getAttribute('data-busy') === '1') return null;
    var prevDisabled = false;
    var prevHtml = '';
    if (btn) {
      prevDisabled = !!btn.disabled;
      prevHtml = btn.innerHTML;
      btn.setAttribute('data-busy', '1');
      btn.disabled = true;
      if (busyText) btn.textContent = busyText;
    }
    try {
      return await asyncFn();
    } finally {
      if (btn) {
        btn.removeAttribute('data-busy');
        if (document.body.contains(btn)) {
          btn.disabled = prevDisabled;
          btn.innerHTML = prevHtml;
          refreshIcons();
        }
      }
    }
  }

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      try { window.lucide.createIcons(); } catch (e) {}
    }
  }

  var DEFAULT_FAVICON_HREF = (function () {
    var fav = document.getElementById('pageFavicon');
    return fav ? (fav.getAttribute('href') || '') : '';
  })();

  function getSettings() {
    var base = {
      nama_aplikasi: 'CBT TKA SD 2027',
      nama_website: 'Portal Evaluasi & Survei SD',
      deskripsi_aplikasi: 'Computer Based Test Tes Kemampuan Akademik & Survei Lingkungan Belajar Sekolah Dasar',
      identitas_sekolah: 'SD Negeri Nusantara 01',
      logo_aplikasi_url: '',
      logo_sekolah_url: '',
      favicon_url: '',
      warna_utama: '#0F275C',
      warna_aksen: '#2563EB',
      mode_tampilan: 'light',
      teks_footer: '© 2027 CBT TKA SD • Sistem Evaluasi Digital Sekolah Dasar',
      tahun_ajaran_aktif: '2026/2027'
    };
    var cachedPub = (typeof ApiClient !== 'undefined' && ApiClient.getPublicBrandingCache) ? ApiClient.getPublicBrandingCache() : null;
    if (state.boot && state.boot.settings) return Object.assign({}, base, state.boot.settings);
    if (state.publicBranding && state.publicBranding.branding) return Object.assign({}, base, state.publicBranding.branding);
    if (cachedPub) return Object.assign({}, base, cachedPub);
    return base;
  }

  function applyBranding() {
    var s = getSettings();
    if (typeof ApiClient !== 'undefined' && ApiClient.setPublicBrandingCache) {
      if ((state.boot && state.boot.settings) || (state.publicBranding && state.publicBranding.branding)) {
        ApiClient.setPublicBrandingCache({
          nama_aplikasi: s.nama_aplikasi || '',
          nama_website: s.nama_website || '',
          deskripsi_aplikasi: s.deskripsi_aplikasi || '',
          identitas_sekolah: s.identitas_sekolah || '',
          logo_aplikasi_url: s.logo_aplikasi_url || '',
          logo_sekolah_url: s.logo_sekolah_url || '',
          favicon_url: s.favicon_url || '',
          warna_utama: s.warna_utama || '#0F275C',
          warna_aksen: s.warna_aksen || '#2563EB',
          mode_tampilan: s.mode_tampilan || 'light',
          teks_footer: s.teks_footer || '',
          tahun_ajaran_aktif: s.tahun_ajaran_aktif || '2026/2027'
        });
      }
    }
    var doc = document.documentElement;
    if (s.warna_utama) doc.style.setProperty('--brand-primary', s.warna_utama);
    if (s.warna_aksen) doc.style.setProperty('--brand-accent', s.warna_aksen);

    var localTheme = '';
    try { localTheme = localStorage.getItem('cbt_tka_theme_override') || ''; } catch (e) {}
    var theme = localTheme || s.mode_tampilan || 'light';
    doc.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');

    var titleEl = document.getElementById('pageTitle');
    if (titleEl) titleEl.textContent = (s.nama_aplikasi || 'CBT TKA SD 2027') + (s.identitas_sekolah ? (' — ' + s.identitas_sekolah) : '');
    var descEl = document.getElementById('pageDesc');
    if (descEl && s.deskripsi_aplikasi) descEl.setAttribute('content', s.deskripsi_aplikasi);
    var favEl = document.getElementById('pageFavicon');
    if (favEl) {
      if (s.favicon_url) favEl.setAttribute('href', s.favicon_url);
      else if (DEFAULT_FAVICON_HREF) favEl.setAttribute('href', DEFAULT_FAVICON_HREF);
    }
  }

  function toggleThemeMode() {
    var cur = document.documentElement.getAttribute('data-theme') || 'light';
    var next = cur === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('cbt_tka_theme_override', next); } catch (e) {}
    document.documentElement.setAttribute('data-theme', next);
    toast('Mode ' + (next === 'dark' ? 'Gelap' : 'Terang') + ' diaktifkan.', 'info');
    if (state.boot && !state.exam && !state.surveyRun) {
      renderRoutePage();
    }
  }

  function destroyCharts() {
    Object.keys(state.chartInstances).forEach(function (k) {
      try { state.chartInstances[k].destroy(); } catch (e) {}
    });
    state.chartInstances = {};
  }

  function stopBackgroundTimers() {
    if (state.proktorTimer) { clearInterval(state.proktorTimer); state.proktorTimer = null; }
    if (state.examTimer) { clearInterval(state.examTimer); state.examTimer = null; }
    if (state.surveyTimer) { clearInterval(state.surveyTimer); state.surveyTimer = null; }
    if (state.autosaveTimer) { clearInterval(state.autosaveTimer); state.autosaveTimer = null; }
    if (sbResizeTimer) { clearTimeout(sbResizeTimer); sbResizeTimer = null; }
  }

  function cleanupUiOverlaysAndListeners() {
    stopBackgroundTimers();
    destroyCharts();
    closeModal();
    closeImageLightbox();
    closeActiveUsrMenu();
    removeSbFloatingTip();
    detachExamVisListener();
    detachOnlineSyncListeners();
  }

  function hasUnsavedBrandChanges() {
    return !!(state.activeRoute === 'pengaturan' &&
      state.subTab.pengaturan === 'branding' &&
      state.brandDraft &&
      (state.brandDraft.dirty || state.brandDraft.isSaving || (state.brandDraft.failedItems && state.brandDraft.failedItems.length > 0)));
  }

  function confirmLeaveUnsaved() {
    if (!hasUnsavedBrandChanges()) return true;
    var ok = confirm('Anda memiliki perubahan Identitas & Branding yang belum tersimpan atau masih tertunda.\nTinggalkan halaman tanpa menyimpannya?');
    if (ok) {
      state.brandDraft = null;
    }
    return ok;
  }

  function resetClientSessionState() {
    activeLoginReqId = 0;
    cleanupUiOverlaysAndListeners();
    if (toastRoot) toastRoot.innerHTML = '';
    state.boot = null;
    state.brandDraft = null;
    state.userLogsCache = null;
    state.userFilter = { sek: '', role: '', status: '', q: '' };
    state.proktorFilterSekolah = '';
    state.lapSort = 'terbaru';
    state.proktorFilter = { q: '', kelas: '', status: '' };
    state.paketUI = {
      mapelTab: 'Bahasa Indonesia',
      selectedId: '',
      rightTab: 'soal',
      justSavedBanner: '',
      previewDevice: 'desktop'
    };
    state.subTab = {
      survei: 'kelola',
      surveiAdminCat: 'all',
      survei_lingkungan: 'daftar',
      survei_karakter: 'daftar',
      pengaturan: 'branding',
      laporan: 'nilai',
      guruSiswa: 'users',
      akunTab: 'users',
      dashChart: 'paket'
    };
    state.guideUI = null;
    state.activeRoute = 'dashboard';
    state.exam = null;
    state.surveyRun = null;
    state.networkErrorMsg = '';
    state.isRetryingBoot = false;
  }

  function isSessionRejectedFailure(res) {
    if (!res || res.success) return false;
    var msg = String(res.message || '');
    return res.code === 'UNAUTHORIZED' ||
      /^Sesi\s+(pengguna\s+|Anda\s+telah\s+)?(berakhir|tidak valid)/i.test(msg) ||
      /Silakan login kembali/i.test(msg);
  }

  function isNetworkBootFailure(res) {
    if (!res || res.success) return false;
    return res.code === 'OFFLINE' ||
      res.code === 'NETWORK' ||
      res.code === 'TIMEOUT' ||
      res.code === 'SERVER_ERROR' ||
      res.code === 'NO_CONFIG';
  }

  function forceExpireToLogin(rawMsg) {
    if (state.isLoggingOut) return;
    if (!state.boot && !ApiClient.getToken() && !document.getElementById('bootRetryCard') && document.getElementById('loginForm')) {
      return;
    }
    var lastSettings = (state.boot && state.boot.settings) ? Object.assign({}, state.boot.settings) : null;
    var lastDemoAktif = !!(state.boot && state.boot.demo_aktif) || !!(state.publicBranding && state.publicBranding.demo_aktif);
    ApiClient.clearSession();
    resetClientSessionState();
    if (lastSettings || lastDemoAktif) {
      state.publicBranding = { branding: lastSettings || {}, demo_aktif: lastDemoAktif };
    }
    applyBranding();
    var msg = 'Sesi Anda telah berakhir atau diakhiri. Silakan login kembali.';
    if (rawMsg && !/Sesi berakhir atau tidak valid/i.test(String(rawMsg))) {
      msg = String(rawMsg);
    }
    renderLoginScreen(msg);
  }

  async function performSafeLogout() {
    if (state.isLoggingOut) return;
    if (!confirmLeaveUnsaved()) return;
    state.isLoggingOut = true;

    // Segera kunci UI interaktif & bersihkan listener/timer sebelum panggilan jaringan keluar
    var logoutBtnEl = document.getElementById('logoutBtn');
    if (logoutBtnEl) {
      logoutBtnEl.disabled = true;
      logoutBtnEl.setAttribute('aria-busy', 'true');
      logoutBtnEl.innerHTML = '<span class="login-btn-spin" aria-hidden="true"></span><span>Keluar...</span>';
    }
    ['helpBtn', 'themeToggleBtn', 'notifBtn', 'btnBootRetry', 'btnBootBackLogin', 'btnProfileLogout'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.disabled = true;
    });
    var shellEl = document.getElementById('appShell');
    if (shellEl) {
      shellEl.style.pointerEvents = 'none';
      shellEl.style.opacity = '0.7';
      shellEl.setAttribute('aria-busy', 'true');
    }

    var lastSettings = (state.boot && state.boot.settings) ? Object.assign({}, state.boot.settings) : null;
    var lastDemoAktif = !!(state.boot && state.boot.demo_aktif) || !!(state.publicBranding && state.publicBranding.demo_aktif);
    cleanupUiOverlaysAndListeners();

    // Kirim notifikasi logout ke server secara best-effort, lalu segera bersihkan sesi lokal
    var logoutReq = ApiClient.call('logout', {}).catch(function () { return null; });
    ApiClient.clearSession();
    resetClientSessionState();
    state.isLoggingOut = true;

    await Promise.race([
      logoutReq,
      new Promise(function (resolve) { setTimeout(resolve, 450); })
    ]);

    state.isLoggingOut = false;
    if (lastSettings || lastDemoAktif) {
      state.publicBranding = { branding: lastSettings || {}, demo_aktif: lastDemoAktif };
    }
    applyBranding();
    renderLoginScreen();
    toast('Anda telah keluar dari akun.', 'info');
  }

  function renderAppNetworkBanner() {
    var el = document.getElementById('appNetworkBanner');
    if (!el) return;
    if (!state.networkErrorMsg) {
      el.innerHTML = '';
      return;
    }
    el.innerHTML =
      '<div class="app-net-banner" role="status" aria-live="polite">' +
        '<div class="app-net-banner-info">' +
          '<i data-lucide="wifi-off" aria-hidden="true"></i>' +
          '<span><b>Gangguan Koneksi:</b> ' + esc(state.networkErrorMsg) + ' Sesi Anda tetap tersimpan.</span>' +
        '</div>' +
        '<button type="button" class="btn btn-sm" id="btnRetryAppSync"' + (state.isRetryingBoot ? ' disabled' : '') + '>' +
          '<i data-lucide="refresh-cw" aria-hidden="true"></i> ' + (state.isRetryingBoot ? 'Memeriksa...' : 'Coba Lagi') +
        '</button>' +
      '</div>';
    refreshIcons();
    var retryBtn = document.getElementById('btnRetryAppSync');
    if (retryBtn) {
      retryBtn.onclick = async function () {
        if (state.isRetryingBoot) return;
        var reqEpoch = ApiClient.getSessionEpoch();
        var reqToken = ApiClient.getToken();
        state.isRetryingBoot = true;
        renderAppNetworkBanner();
        var ok = await refreshBoot(true);
        if (isStaleCall(null, reqEpoch, reqToken)) return;
        state.isRetryingBoot = false;
        if (!ok && document.getElementById('appNetworkBanner')) {
          renderAppNetworkBanner();
        } else if (ok) {
          toast('Koneksi pulih & data disinkronkan.');
        }
      };
    }
  }

  function renderBootNetworkRetryScreen(errMsg) {
    if (!root) return;
    cleanupUiOverlaysAndListeners();
    var s = getSettings();
    root.innerHTML =
      '<div class="boot-splash">' +
        '<div class="boot-card" id="bootRetryCard" style="max-width:440px">' +
          '<div class="empty-icon" style="margin-bottom:14px"><i data-lucide="wifi-off" style="width:26px;height:26px"></i></div>' +
          '<h2 style="font-size:19px;margin-bottom:8px">' + esc(s.nama_aplikasi || 'CBT TKA SD 2027') + '</h2>' +
          '<p class="text-sm text-muted" style="margin:0 0 14px">' + esc(errMsg || 'Tidak dapat terhubung ke server saat memuat sesi Anda.') + '</p>' +
          '<div class="login-alert is-network mb-16" style="text-align:left"><i data-lucide="shield-check" aria-hidden="true"></i><div>Sesi login Anda <b>masih tersimpan aman</b>. Periksa koneksi internet lalu tekan <b>Coba Muat Ulang</b>.</div></div>' +
          '<div class="stack">' +
            '<button type="button" class="btn btn-primary" id="btnBootRetry"><i data-lucide="refresh-cw"></i> Coba Muat Ulang</button>' +
            '<button type="button" class="btn" id="btnBootBackLogin"><i data-lucide="log-out"></i> Keluar / Ganti Akun</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    refreshIcons();

    var retryBtn = document.getElementById('btnBootRetry');
    if (retryBtn) {
      retryBtn.onclick = async function () {
        retryBtn.disabled = true;
        retryBtn.innerHTML = '<span class="login-btn-spin" aria-hidden="true"></span><span>Menghubungkan Ulang...</span>';
        await refreshBoot(false);
      };
    }
    var backBtn = document.getElementById('btnBootBackLogin');
    if (backBtn) {
      backBtn.onclick = function () {
        performSafeLogout();
      };
    }
  }

  // ============================================
  // INITIALISASI APLIKASI (INSTANT BOOT + SWR)
  // ============================================
  async function initApp() {
    if (!root) return;
    window.addEventListener('mousemove', function () {
      if (!state.isLoggingOut) state.lastActivityTs = Date.now();
    }, { passive: true });
    window.addEventListener('keydown', function () {
      if (!state.isLoggingOut) state.lastActivityTs = Date.now();
    }, { passive: true });
    window.addEventListener('beforeunload', function (e) {
      if (hasUnsavedBrandChanges()) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    if (ApiClient && ApiClient.setSessionInvalidHandler) {
      ApiClient.setSessionInvalidHandler(function () {
        forceExpireToLogin('Sesi Anda telah berakhir atau diakhiri. Silakan login kembali.');
      });
    }

    var token = ApiClient.getToken();
    if (!token) {
      ApiClient.setBootCache(null);
      applyBranding();
      renderLoginScreen();
      var pubEpoch = ApiClient.getSessionEpoch();
      ApiClient.publicConfig().then(function (pub) {
        if (pub && pubEpoch === ApiClient.getSessionEpoch() && !ApiClient.getToken()) {
          state.publicBranding = pub;
          applyBranding();
          updateLoginBrandingDom();
        }
      });
      return;
    }

    // SWR: Hanya gunakan cache boot lokal yang tervalidasi milik akun token saat ini
    var cached = ApiClient.getBootCache();
    if (cached && cached.data && cached.data.user) {
      state.boot = cached.data;
      applyBranding();
      renderAppShell();
      // Validasi sesi & segarkan data dengan server di latar belakang
      refreshBoot(true);
    } else {
      await refreshBoot(false);
    }
  }

  async function refreshBoot(silent) {
    if (state.isLoggingOut) return false;
    var reqEpoch = ApiClient.getSessionEpoch();
    var reqToken = ApiClient.getToken();
    var reqUid = ApiClient.getTokenUserId(reqToken);
    var res = await ApiClient.call('boot', {});
    if (isStaleCall(res, reqEpoch, reqToken)) {
      return false;
    }
    if (!res || !res.success) {
      if (isSessionRejectedFailure(res) || !ApiClient.getToken()) {
        forceExpireToLogin('Sesi Anda telah berakhir atau diakhiri. Silakan login kembali.');
        return false;
      }
      var netMsg = (res && res.message) ? res.message : 'Gagal terhubung ke server aplikasi. Sesi Anda tetap tersimpan.';
      if (isNetworkBootFailure(res) || state.boot) {
        state.networkErrorMsg = netMsg;
        if (state.boot) {
          renderAppNetworkBanner();
          if (!silent) toast(netMsg, 'warn');
        } else {
          renderBootNetworkRetryScreen(netMsg);
        }
        return false;
      }
      renderBootNetworkRetryScreen(netMsg);
      return false;
    }

    var prevUid = (state.boot && state.boot.user && state.boot.user.id_user) ? String(state.boot.user.id_user) : '';
    var nextUid = (res.data && res.data.user && res.data.user.id_user) ? String(res.data.user.id_user) : '';
    if (reqUid && nextUid && reqUid !== nextUid) {
      return false;
    }
    if (prevUid && nextUid && prevUid !== nextUid) {
      resetClientSessionState();
    }

    state.networkErrorMsg = '';
    state.boot = res.data;
    ApiClient.setBootCache(res.data);
    applyBranding();
    if (!state.exam && !state.surveyRun && !(silent && hasUnsavedBrandChanges())) {
      renderAppShell();
    } else {
      renderAppNetworkBanner();
    }
    return true;
  }

  // ============================================
  // HALAMAN 1: LOGIN & PAKSA GANTI SANDI SEMENTARA
  // ============================================
  function isPublicDemoActive() {
    return !!(state.boot && state.boot.demo_aktif) || !!(state.publicBranding && state.publicBranding.demo_aktif);
  }

  function getLoginBranding(rawSettings) {
    var s = rawSettings || getSettings();
    var hasStoredConfig = !!(
      (state.boot && state.boot.settings) ||
      (state.publicBranding && state.publicBranding.branding) ||
      (typeof ApiClient !== 'undefined' && ApiClient.getPublicBrandingCache && ApiClient.getPublicBrandingCache())
    );
    var appName = String(s.nama_aplikasi || '').trim();
    var tagline = String(s.nama_website || '').trim();
    if (!hasStoredConfig || !appName) appName = 'RUANG ADYNA';
    if (!hasStoredConfig || !tagline) tagline = 'RUANGNYA UNTUK BERTUMBUH';
    return Object.assign({}, s, {
      nama_aplikasi: appName,
      nama_website: tagline
    });
  }

  function setLoginLogoElement(boxEl, appName, logoUrl) {
    if (!boxEl) return;
    var url = String(logoUrl || '').trim();
    var words = String(appName || '').trim().split(/\s+/).filter(Boolean);
    var letters = words.map(function (w) { return w.replace(/[^A-Za-z0-9]/g, '').charAt(0); }).join('').toUpperCase().slice(0, 3) || 'RA';

    if (!url) {
      boxEl.innerHTML = '';
      boxEl.textContent = letters;
      boxEl.classList.remove('is-image');
      boxEl.classList.add('is-fallback');
      return;
    }

    var curImg = boxEl.querySelector('img');
    if (curImg && curImg.getAttribute('src') === url) {
      curImg.alt = 'Logo ' + (appName || 'Aplikasi');
      boxEl.classList.remove('is-fallback');
      boxEl.classList.add('is-image');
      return;
    }

    boxEl.innerHTML = '';
    boxEl.classList.remove('is-fallback');
    boxEl.classList.add('is-image');
    var img = document.createElement('img');
    img.src = url;
    img.alt = 'Logo ' + (appName || 'Aplikasi');
    img.onerror = function () {
      if (!document.body.contains(boxEl)) return;
      boxEl.innerHTML = '';
      boxEl.textContent = letters;
      boxEl.classList.remove('is-image');
      boxEl.classList.add('is-fallback');
    };
    boxEl.appendChild(img);
  }

  function updateLoginBrandingDom() {
    var s = getLoginBranding();
    setLoginLogoElement(document.getElementById('loginLogoBox'), s.nama_aplikasi, s.logo_aplikasi_url);

    var elSch = document.getElementById('loginSchoolName');
    if (elSch) elSch.textContent = s.identitas_sekolah || '';
    var elApp = document.getElementById('loginAppName');
    if (elApp) elApp.textContent = s.nama_aplikasi || '';
    var elTag = document.getElementById('loginWebsiteTag');
    if (elTag) {
      var tagTxt = String(s.nama_website || '').trim();
      elTag.textContent = tagTxt;
      elTag.style.display = tagTxt ? '' : 'none';
    }
    var elDesc = document.getElementById('loginAppDesc');
    if (elDesc) elDesc.textContent = s.deskripsi_aplikasi || '';
    var elYear = document.getElementById('loginYearMeta');
    if (elYear) {
      var parts = [];
      if (s.nama_website) parts.push(s.nama_website);
      if (s.tahun_ajaran_aktif) parts.push('Tahun Ajaran ' + s.tahun_ajaran_aktif);
      elYear.textContent = parts.join(' • ');
    }
    var elFoot = document.getElementById('loginFooterText');
    if (elFoot) elFoot.textContent = s.teks_footer || '';
    var elRegCta = document.getElementById('loginRegisterCta');
    if (elRegCta) {
      var isRegOn = String(s.reg_guru_aktif || 'true').toLowerCase() !== 'false';
      elRegCta.style.display = isRegOn ? '' : 'none';
    }
    var elDemoBox = document.getElementById('loginDemoBox');
    if (elDemoBox) {
      elDemoBox.style.display = isPublicDemoActive() ? '' : 'none';
    }
    var regWaWrap = document.getElementById('regWaActionWrap');
    if (regWaWrap) {
      var waHref = buildAdminWaLink();
      regWaWrap.innerHTML = waHref
        ? '<a class="btn btn-success btn-sm" href="' + esc(waHref) + '" target="_blank" rel="noopener noreferrer"><i data-lucide="message-circle" aria-hidden="true"></i> Hubungi Admin via WA</a>'
        : '<span class="badge badge-info">Hubungi Admin / Penjual</span>';
      refreshIcons();
    }
  }

  function renderLoginScreen(bannerErr) {
    if (!root) return;
    activeLoginReqId = 0;
    cleanupUiOverlaysAndListeners();
    var s = getLoginBranding();
    var hasConfig = !!ApiClient.getGasUrl();

    root.innerHTML =
      '<div class="login-shell">' +
        '<div class="login-grid">' +
          '<section class="login-hero" aria-label="Informasi Aplikasi">' +
            '<div class="login-hero-decor" aria-hidden="true"></div>' +
            '<div class="login-hero-head">' +
              '<div class="login-brand-row">' +
                '<div class="login-brand-logo" id="loginLogoBox"></div>' +
                '<div class="login-brand-meta">' +
                  '<div class="login-school-lbl" id="loginSchoolName">' + esc(s.identitas_sekolah || '') + '</div>' +
                  '<h2 class="login-app-title" id="loginAppName">' + esc(s.nama_aplikasi || '') + '</h2>' +
                  '<div class="login-web-tag" id="loginWebsiteTag" style="' + (s.nama_website ? '' : 'display:none') + '">' + esc(s.nama_website || '') + '</div>' +
                '</div>' +
              '</div>' +
              '<p class="login-hero-desc" id="loginAppDesc">' + esc(s.deskripsi_aplikasi || '') + '</p>' +
            '</div>' +
            '<div class="login-hero-info">' +
              '<div class="login-ann-list">' +
                '<div class="login-ann-item">' +
                  '<div class="login-ann-ico"><i data-lucide="book-open" aria-hidden="true"></i></div>' +
                  '<div class="login-ann-body"><strong>Evaluasi TKA SD</strong><span>Latihan &amp; simulasi Bahasa Indonesia dan Matematika dengan timer otomatis serta koreksi instan.</span></div>' +
                '</div>' +
                '<div class="login-ann-item">' +
                  '<div class="login-ann-ico"><i data-lucide="shield-check" aria-hidden="true"></i></div>' +
                  '<div class="login-ann-body"><strong>Survei Lingkungan &amp; Karakter</strong><span>Modul survei digital terpisah dengan penyimpanan aman dan jaminan kerahasiaan responden.</span></div>' +
                '</div>' +
                '<div class="login-ann-item">' +
                  '<div class="login-ann-ico"><i data-lucide="key-round" aria-hidden="true"></i></div>' +
                  '<div class="login-ann-body"><strong>Panduan &amp; Token Ujian</strong><span>Masuk dengan Username/NISN, lalu masukkan Token Ujian dari Guru/Pengawas setelah login untuk memulai ujian.</span></div>' +
                '</div>' +
              '</div>' +
              '<div class="login-hero-foot" id="loginYearMeta"></div>' +
            '</div>' +
          '</section>' +
          '<section class="login-form-pane" aria-label="Formulir Masuk">' +
            '<div class="login-form-head">' +
              '<div class="login-pane-eyebrow"><i data-lucide="graduation-cap" aria-hidden="true"></i><span>Portal Ujian &amp; Survei Digital</span></div>' +
              '<h1>Masuk ke Portal</h1>' +
              '<p class="text-muted">Silakan masuk menggunakan Username / NISN siswa atau akun Guru Anda.</p>' +
            '</div>' +
            (!hasConfig ? '<div class="login-alert is-network mb-16" role="alert"><i data-lucide="wifi-off" aria-hidden="true"></i><div><b>Konfigurasi Belum Lengkap:</b> Isi <code>GAS_URL</code> di <code>js/config.js</code> terlebih dahulu.</div></div>' : '') +
            (bannerErr ? '<div class="login-alert is-auth mb-16" role="alert"><i data-lucide="alert-circle" aria-hidden="true"></i><div>' + esc(bannerErr) + '</div></div>' : '') +
            '<form id="loginForm" novalidate>' +
              '<div class="field login-field">' +
                '<label for="loginUser">Username / NISN</label>' +
                '<div class="login-input-wrap">' +
                  '<span class="login-input-ico" aria-hidden="true"><i data-lucide="user"></i></span>' +
                  '<input class="input" id="loginUser" value="" placeholder="Masukkan NISN siswa atau username guru" required autocomplete="username">' +
                '</div>' +
              '</div>' +
              '<div class="field login-field">' +
                '<label for="loginPass">Kata Sandi</label>' +
                '<div class="pw-wrap login-input-wrap">' +
                  '<span class="login-input-ico" aria-hidden="true"><i data-lucide="lock"></i></span>' +
                  '<input class="input" id="loginPass" type="password" placeholder="Masukkan kata sandi akun Anda" required autocomplete="current-password">' +
                  '<button type="button" class="pw-toggle" data-pw-for="loginPass" aria-label="Tampilkan kata sandi" title="Tampilkan / sembunyikan kata sandi">' +
                    '<i data-lucide="eye"></i>' +
                  '</button>' +
                '</div>' +
              '</div>' +
              '<div id="loginCapsWarn" class="login-caps-hint hidden" role="status" aria-live="polite">' +
                '<i data-lucide="arrow-big-up" aria-hidden="true"></i>' +
                '<span>Caps Lock aktif — perhatikan huruf besar dan kecil pada kata sandi.</span>' +
              '</div>' +
              '<div class="login-options-row">' +
                '<label class="login-remember-wrap" for="loginRemember">' +
                  '<input type="checkbox" id="loginRemember">' +
                  '<span class="login-remember-txt">' +
                    '<strong>Tetap masuk di perangkat ini</strong>' +
                    '<small>Gunakan hanya untuk perangkat pribadi</small>' +
                  '</span>' +
                '</label>' +
                '<button type="button" id="btnForgotPw" class="login-forgot-btn">Lupa Kata Sandi?</button>' +
              '</div>' +
              '<div id="loginErr" class="login-alert hidden" role="alert" aria-live="assertive"></div>' +
              '<button class="btn btn-primary btn-lg login-submit-btn" id="loginBtn" type="submit" aria-busy="false">' +
                '<i data-lucide="log-in" aria-hidden="true"></i><span>Masuk Sekarang</span>' +
              '</button>' +
            '</form>' +
            '<div class="login-register-cta" id="loginRegisterCta">' +
              '<span>Belum punya akun sekolah?</span>' +
              '<button type="button" class="login-register-link" id="btnOpenGuruRegister">' +
                '<i data-lucide="key-round" aria-hidden="true"></i><span>Daftar Akun Guru</span>' +
              '</button>' +
            '</div>' +
            '<div class="login-demo-box" id="loginDemoBox" style="' + (isPublicDemoActive() ? '' : 'display:none') + '">' +
              '<div class="login-demo-head">' +
                '<span class="badge badge-info">Mode Demo Sampel</span>' +
                '<small>Coba paket TKA &amp; Survei tanpa masuk database</small>' +
              '</div>' +
              '<div class="login-demo-actions">' +
                '<button type="button" class="btn btn-sm btn-primary" id="btnDemoLoginGuru">' +
                  '<i data-lucide="user-check" aria-hidden="true"></i><span>Mulai Uji Coba (Guru)</span>' +
                '</button>' +
                '<button type="button" class="btn btn-sm" id="btnDemoLoginSiswa">' +
                  '<i data-lucide="graduation-cap" aria-hidden="true"></i><span>Mulai Uji Coba (Siswa)</span>' +
                '</button>' +
              '</div>' +
            '</div>' +
          '</section>' +
        '</div>' +
        '<div class="login-footer" id="loginFooterText">' + esc(s.teks_footer || '') + '</div>' +
      '</div>';

    updateLoginBrandingDom();
    bindPasswordToggles(root);
    refreshIcons();

    var userInp = document.getElementById('loginUser');
    var passInp = document.getElementById('loginPass');
    var remChk = document.getElementById('loginRemember');
    var capsEl = document.getElementById('loginCapsWarn');
    var errEl = document.getElementById('loginErr');
    var btn = document.getElementById('loginBtn');
    var isSubmitting = false;

    if (userInp) userInp.value = '';
    if (passInp) passInp.value = '';
    if (remChk) remChk.checked = false;

    function showLoginAlert(msg, kind) {
      if (!errEl) return;
      if (!msg) {
        errEl.className = 'login-alert hidden';
        errEl.innerHTML = '';
        return;
      }
      var isNet = (kind === 'network');
      errEl.className = 'login-alert ' + (isNet ? 'is-network' : 'is-auth');
      errEl.innerHTML = '<i data-lucide="' + (isNet ? 'wifi-off' : 'alert-circle') + '" aria-hidden="true"></i><div>' + esc(msg) + '</div>';
      refreshIcons();
    }

    function updateCapsIndicator(ev) {
      if (!capsEl) return;
      var active = !!(ev && typeof ev.getModifierState === 'function' && ev.getModifierState('CapsLock'));
      capsEl.classList.toggle('hidden', !active);
    }

    if (passInp) {
      passInp.addEventListener('keydown', updateCapsIndicator);
      passInp.addEventListener('keyup', updateCapsIndicator);
      passInp.addEventListener('focus', updateCapsIndicator);
      passInp.addEventListener('blur', function () {
        if (capsEl) capsEl.classList.add('hidden');
      });
    }

    function resetLoginBtnIdle() {
      if (!btn) return;
      btn.disabled = false;
      btn.setAttribute('aria-busy', 'false');
      btn.innerHTML = '<i data-lucide="log-in" aria-hidden="true"></i><span>Masuk Sekarang</span>';
      refreshIcons();
    }

    var forgotBtnEl = document.getElementById('btnForgotPw');
    if (forgotBtnEl) forgotBtnEl.onclick = openForgotPasswordModal;
    var regBtnEl = document.getElementById('btnOpenGuruRegister');
    if (regBtnEl) regBtnEl.onclick = openRegisterGuruModal;

    async function performDemoLogin(demoRole, triggerBtn) {
      if (isSubmitting) return;
      isSubmitting = true;
      var myLoginReqId = ++loginRequestSeq;
      activeLoginReqId = myLoginReqId;
      var startEpoch = ApiClient.getSessionEpoch();
      var loginFormEl = document.getElementById('loginForm');
      var demoGuruBtn = document.getElementById('btnDemoLoginGuru');
      var demoSiswaBtn = document.getElementById('btnDemoLoginSiswa');
      var origHtml = triggerBtn ? triggerBtn.innerHTML : '';
      showLoginAlert('');
      if (btn) btn.disabled = true;
      if (demoGuruBtn) demoGuruBtn.disabled = true;
      if (demoSiswaBtn) demoSiswaBtn.disabled = true;
      if (triggerBtn) {
        triggerBtn.innerHTML = '<span class="login-btn-spin" aria-hidden="true"></span><span>Memuat Demo...</span>';
      }

      var res;
      try {
        res = await ApiClient.call('loginDemo', { role: demoRole });
      } catch (callErr) {
        res = { success: false, code: 'NETWORK', message: 'Tidak dapat terhubung ke server aplikasi. Periksa koneksi internet Anda.' };
      }

      if (myLoginReqId !== activeLoginReqId || startEpoch !== ApiClient.getSessionEpoch() || ApiClient.getToken() || !document.body.contains(loginFormEl) || (res && res.stale)) {
        if (document.body.contains(loginFormEl)) {
          isSubmitting = false;
          resetLoginBtnIdle();
          if (demoGuruBtn) demoGuruBtn.disabled = false;
          if (demoSiswaBtn) demoSiswaBtn.disabled = false;
          if (triggerBtn && document.body.contains(triggerBtn)) triggerBtn.innerHTML = origHtml;
          refreshIcons();
        }
        return;
      }

      if (!res || !res.success) {
        if (activeLoginReqId === myLoginReqId) activeLoginReqId = 0;
        isSubmitting = false;
        resetLoginBtnIdle();
        if (demoGuruBtn) demoGuruBtn.disabled = false;
        if (demoSiswaBtn) demoSiswaBtn.disabled = false;
        if (triggerBtn && document.body.contains(triggerBtn)) triggerBtn.innerHTML = origHtml;
        refreshIcons();
        var code = res && res.code;
        var isNetErr = (code === 'OFFLINE' || code === 'NETWORK' || code === 'SERVER_ERROR' || code === 'NO_CONFIG');
        showLoginAlert(
          (res && res.message) ? res.message : 'Mode Uji Coba Demo belum tersedia saat ini.',
          isNetErr ? 'network' : 'auth'
        );
        return;
      }

      activeLoginReqId = 0;
      if (passInp) passInp.value = '';
      var prevSettings = getSettings();
      var prevPubDemo = isPublicDemoActive();
      resetClientSessionState();
      state.publicBranding = { branding: prevSettings, demo_aktif: prevPubDemo };
      ApiClient.setSavedUsername('');
      ApiClient.setToken(res.data.token, false);
      toast('Masuk Mode Uji Coba (' + res.data.user.role + ')!');
      var okBoot = await refreshBoot(false);
      if (!okBoot && !document.getElementById('bootRetryCard') && !document.getElementById('loginForm')) {
        isSubmitting = false;
      }
    }

    var demoGuruBtnEl = document.getElementById('btnDemoLoginGuru');
    if (demoGuruBtnEl) demoGuruBtnEl.onclick = function () { performDemoLogin('Guru', demoGuruBtnEl); };
    var demoSiswaBtnEl = document.getElementById('btnDemoLoginSiswa');
    if (demoSiswaBtnEl) demoSiswaBtnEl.onclick = function () { performDemoLogin('Siswa', demoSiswaBtnEl); };

    var loginFormElRef = document.getElementById('loginForm');
    if (!loginFormElRef) return;
    loginFormElRef.onsubmit = async function (e) {
      e.preventDefault();
      if (isSubmitting) return;

      var uname = userInp ? userInp.value.trim() : '';
      var pwd = passInp ? passInp.value : '';
      var remember = !!(remChk && remChk.checked);

      if (!uname || !pwd) {
        showLoginAlert('Masukkan Username / NISN dan kata sandi Anda.', 'auth');
        if (!uname && userInp) userInp.focus();
        else if (!pwd && passInp) passInp.focus();
        return;
      }

      isSubmitting = true;
      var myLoginReqId = ++loginRequestSeq;
      activeLoginReqId = myLoginReqId;
      var startEpoch = ApiClient.getSessionEpoch();
      var loginFormEl = this;
      showLoginAlert('');
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
      btn.innerHTML = '<span class="login-btn-spin" aria-hidden="true"></span><span>Memverifikasi Akun...</span>';

      var res;
      try {
        res = await ApiClient.call('login', {
          username: uname,
          password: pwd,
          rememberMe: remember
        });
      } catch (callErr) {
        res = { success: false, code: 'NETWORK', message: 'Tidak dapat terhubung ke server aplikasi. Periksa koneksi internet Anda.' };
      }

      if (myLoginReqId !== activeLoginReqId || startEpoch !== ApiClient.getSessionEpoch() || ApiClient.getToken() || !document.body.contains(loginFormEl) || (res && res.stale)) {
        if (document.body.contains(loginFormEl)) {
          isSubmitting = false;
          resetLoginBtnIdle();
        }
        return;
      }

      if (!res || !res.success) {
        if (activeLoginReqId === myLoginReqId) activeLoginReqId = 0;
        isSubmitting = false;
        resetLoginBtnIdle();

        var code = res && res.code;
        var isNetErr = (code === 'OFFLINE' || code === 'NETWORK' || code === 'SERVER_ERROR' || code === 'NO_CONFIG');
        showLoginAlert(
          (res && res.message) ? res.message : 'Autentikasi gagal. Periksa kembali Username/NISN dan kata sandi Anda.',
          isNetErr ? 'network' : 'auth'
        );
        return;
      }

      activeLoginReqId = 0;
      if (passInp) passInp.value = '';
      var prevSettings = getSettings();
      var prevPubDemo = isPublicDemoActive();
      resetClientSessionState();
      state.publicBranding = { branding: prevSettings, demo_aktif: prevPubDemo };
      ApiClient.setSavedUsername('');
      ApiClient.setToken(res.data.token, remember);
      toast('Selamat datang, ' + res.data.user.nama + '!');
      var okBoot = await refreshBoot(false);
      if (!okBoot && !document.getElementById('bootRetryCard') && !document.getElementById('loginForm')) {
        isSubmitting = false;
      }
    };
  }

  function openForgotPasswordModal() {
    var typedUser = ((document.getElementById('loginUser') || {}).value || '').trim();
    openModal(
      'Bantuan Lupa Kata Sandi',
      '<div class="badge badge-info mb-16" style="padding:10px 14px;border-radius:10px;white-space:normal;display:flex">' +
        'Demi keamanan akun ujian, kata sandi hanya di-reset oleh Guru sekolah Anda (untuk Siswa) atau Admin Pusat (untuk Guru). Kirim permintaan di bawah agar muncul notifikasi reset di dashboard Guru/Admin.' +
      '</div>' +
      '<form id="forgotPwForm" novalidate>' +
        '<div class="field"><label for="fpUser">Username / NISN Akun</label><input class="input" id="fpUser" value="' + esc(typedUser) + '" placeholder="Contoh: 20270001 atau guru_sd01" required></div>' +
        '<div class="grid-2">' +
          '<div class="field"><label for="fpNama">Nama Lengkap</label><input class="input" id="fpNama" placeholder="Nama lengkap Anda" required></div>' +
          '<div class="field"><label for="fpPeran">Peran Akun</label><select class="select" id="fpPeran"><option value="Siswa">Siswa</option><option value="Guru">Guru</option></select></div>' +
        '</div>' +
        '<div class="field"><label for="fpCat">Keterangan / Nama Sekolah / Kelas (Opsional)</label><input class="input" id="fpCat" placeholder="Contoh: Kelas 6A SD Nusantara, lupa sandi"></div>' +
        '<div id="fpResult" class="mb-12" role="status" aria-live="polite"></div>' +
        '<button class="btn btn-primary" id="fpSubmitBtn" type="submit" style="width:100%">Kirim Permintaan Reset Sandi</button>' +
      '</form>',
      null,
      false
    );

    var fpBusy = false;
    document.getElementById('forgotPwForm').onsubmit = async function (e) {
      e.preventDefault();
      if (fpBusy) return;
      var uname = document.getElementById('fpUser').value.trim();
      var nama = document.getElementById('fpNama').value.trim();
      var btn = document.getElementById('fpSubmitBtn');
      var out = document.getElementById('fpResult');
      if (!uname || !nama) {
        out.innerHTML = '<div class="login-alert is-auth" style="margin-bottom:0"><i data-lucide="alert-circle" aria-hidden="true"></i><div>Username/NISN dan Nama Lengkap wajib diisi.</div></div>';
        refreshIcons();
        return;
      }

      fpBusy = true;
      var fpEpoch = ApiClient.getSessionEpoch();
      btn.disabled = true;
      btn.innerHTML = '<span class="login-btn-spin" aria-hidden="true"></span><span>Mengirim Permintaan...</span>';
      out.innerHTML = '';

      var res;
      try {
        res = await ApiClient.call('requestPasswordHelp', {
          username_nisn: uname,
          nama_lengkap: nama,
          peran: document.getElementById('fpPeran').value,
          catatan: document.getElementById('fpCat').value.trim()
        });
      } catch (err) {
        res = { success: false, code: 'NETWORK', message: 'Tidak dapat terhubung ke server aplikasi.' };
      }

      if (fpEpoch !== ApiClient.getSessionEpoch() || ApiClient.getToken() || !document.body.contains(out)) {
        return;
      }

      fpBusy = false;
      btn.disabled = false;
      btn.textContent = 'Kirim Permintaan Reset Sandi';

      if (res && res.success) {
        out.innerHTML = '<div class="badge badge-ok" style="padding:10px 14px;border-radius:10px;white-space:normal;display:flex">' + esc(res.message) + '</div>';
      } else {
        var isNet = res && (res.code === 'OFFLINE' || res.code === 'NETWORK' || res.code === 'SERVER_ERROR' || res.code === 'NO_CONFIG');
        out.innerHTML = '<div class="login-alert ' + (isNet ? 'is-network' : 'is-auth') + '" style="margin-bottom:0"><i data-lucide="' + (isNet ? 'wifi-off' : 'alert-circle') + '" aria-hidden="true"></i><div>' + esc((res && res.message) || 'Gagal mengirim permintaan.') + '</div></div>';
        refreshIcons();
      }
    };
  }

  function openRegisterGuruModal() {
    var waHref = buildAdminWaLink();
    var b = getLoginBranding();
    var isRegAktif = String((b && b.reg_guru_aktif) || 'true').toLowerCase() !== 'false';
    if (!isRegAktif) {
      openModal(
        'Pendaftaran Akun Guru Ditutup Sementara',
        '<div class="badge badge-warn mb-16" style="padding:12px 14px;border-radius:10px;white-space:normal;display:flex">' +
          'Pendaftaran akun guru mandiri saat ini sedang dinonaktifkan oleh Admin Pusat. Silakan hubungi Admin melalui WhatsApp untuk mendapatkan akses akun sekolah.' +
        '</div>' +
        '<div id="regWaActionWrap">' +
          (waHref
            ? '<a class="btn btn-success" href="' + esc(waHref) + '" target="_blank" rel="noopener noreferrer" style="width:100%"><i data-lucide="message-circle" aria-hidden="true"></i> Hubungi Admin via WA</a>'
            : '<div class="badge badge-info" style="padding:10px;width:100%;justify-content:center">Hubungi Admin ' + esc(b.nama_aplikasi) + '</div>') +
        '</div>',
        null,
        false
      );
      refreshIcons();
      return;
    }
    openModal(
      'Pendaftaran Akun Guru / Sekolah',
      '<div class="reg-wa-banner">' +
        '<div class="reg-wa-banner-copy">' +
          '<strong>Belum punya Kode Registrasi sekolah?</strong>' +
          '<div class="text-xs text-muted">Cukup 1 kode registrasi dari Admin untuk mengaktifkan ruang sekolah Anda, dan akun berlaku selamanya.</div>' +
        '</div>' +
        '<div id="regWaActionWrap">' +
          (waHref
            ? '<a class="btn btn-success btn-sm" href="' + esc(waHref) + '" target="_blank" rel="noopener noreferrer"><i data-lucide="message-circle" aria-hidden="true"></i> Hubungi Admin via WA</a>'
            : '<span class="badge badge-info">Hubungi Admin ' + esc(b.nama_aplikasi) + '</span>') +
        '</div>' +
      '</div>' +
      '<form id="regGuruForm" novalidate>' +
        '<div class="field">' +
          '<label for="rgKode">Kode Registrasi Resmi</label>' +
          '<input class="input reg-code-input" id="rgKode" placeholder="Masukkan kode registrasi dari Admin" autocomplete="off" required>' +
        '</div>' +
        '<div class="grid-2">' +
          '<div class="field"><label for="rgSekolah">Nama Sekolah</label><input class="input" id="rgSekolah" placeholder="Mis. SD Negeri 02 Merdeka" required></div>' +
          '<div class="field"><label for="rgNpsn">NPSN Sekolah (Opsional)</label><input class="input" id="rgNpsn" placeholder="8 digit NPSN" inputmode="numeric" maxlength="12"></div>' +
        '</div>' +
        '<div class="field"><label for="rgNama">Nama Lengkap Guru / Operator</label><input class="input" id="rgNama" placeholder="Nama lengkap beserta gelar" required></div>' +
        '<div class="grid-2">' +
          '<div class="field"><label for="rgEmail">Email Aktif</label><input class="input" id="rgEmail" type="email" placeholder="Mis. guru@sekolah.sch.id" autocomplete="email" required></div>' +
          '<div class="field"><label for="rgWa">No. WhatsApp Aktif</label><input class="input" id="rgWa" type="tel" placeholder="Mis. 081234567890" autocomplete="tel" required></div>' +
        '</div>' +
        '<div class="field"><label for="rgUser">Username Login</label><input class="input" id="rgUser" placeholder="Mis. budi.sdn02 (min. 3 karakter, tanpa spasi)" autocomplete="username" required></div>' +
        '<div class="grid-2">' +
          renderPasswordField('rgPass1', 'Kata Sandi (min. 6 karakter)', 'Buat kata sandi akun Anda', 'minlength="6" autocomplete="new-password" required') +
          renderPasswordField('rgPass2', 'Ulangi Kata Sandi', 'Ketik ulang kata sandi', 'minlength="6" autocomplete="new-password" required') +
        '</div>' +
        '<div id="rgErr" class="login-alert hidden" role="alert" aria-live="assertive"></div>' +
        '<button class="btn btn-primary btn-lg login-submit-btn" id="rgSubmitBtn" type="submit" aria-busy="false">' +
          '<i data-lucide="user-plus" aria-hidden="true"></i><span>Aktifkan Akun &amp; Masuk Dashboard</span>' +
        '</button>' +
      '</form>',
      null,
      true
    );

    var kodeEl = document.getElementById('rgKode');
    if (kodeEl) {
      kodeEl.oninput = function () {
        var pos = kodeEl.selectionStart;
        kodeEl.value = kodeEl.value.toUpperCase().replace(/\s+/g, '');
        try { kodeEl.setSelectionRange(pos, pos); } catch (e) {}
      };
    }

    var errEl = document.getElementById('rgErr');
    var btn = document.getElementById('rgSubmitBtn');
    var rgForm = document.getElementById('regGuruForm');
    var isRegBusy = false;

    function showRegErr(msg, isNet) {
      if (!errEl) return;
      if (!msg) {
        errEl.className = 'login-alert hidden';
        errEl.innerHTML = '';
        return;
      }
      errEl.className = 'login-alert ' + (isNet ? 'is-network' : 'is-auth');
      errEl.innerHTML = '<i data-lucide="' + (isNet ? 'wifi-off' : 'alert-circle') + '" aria-hidden="true"></i><div>' + esc(msg) + '</div>';
      refreshIcons();
    }

    function resetRegBtn() {
      if (!btn) return;
      btn.disabled = false;
      btn.setAttribute('aria-busy', 'false');
      btn.innerHTML = '<i data-lucide="user-plus" aria-hidden="true"></i><span>Aktifkan Akun &amp; Masuk Dashboard</span>';
      refreshIcons();
    }

    if (!rgForm) return;
    rgForm.onsubmit = async function (e) {
      e.preventDefault();
      if (isRegBusy) return;

      var kode = (document.getElementById('rgKode').value || '').trim().toUpperCase();
      var namaSekolah = (document.getElementById('rgSekolah').value || '').trim();
      var npsn = (document.getElementById('rgNpsn').value || '').trim();
      var namaLengkap = (document.getElementById('rgNama').value || '').trim();
      var email = (document.getElementById('rgEmail').value || '').trim().toLowerCase();
      var noWaRaw = (document.getElementById('rgWa').value || '').trim();
      var waDigits = normalizeWaDigits(noWaRaw);
      var username = (document.getElementById('rgUser').value || '').trim();
      var p1 = document.getElementById('rgPass1').value || '';
      var p2 = document.getElementById('rgPass2').value || '';

      showRegErr('');
      if (!kode) { showRegErr('Masukkan Kode Registrasi resmi dari Admin.'); return; }
      if (!namaSekolah) { showRegErr('Nama sekolah wajib diisi.'); return; }
      if (!namaLengkap) { showRegErr('Nama lengkap guru wajib diisi.'); return; }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { showRegErr('Masukkan alamat email yang valid.'); return; }
      if (!waDigits || waDigits.length < 9 || waDigits.length > 16) { showRegErr('Masukkan nomor WhatsApp aktif yang valid (9–15 digit).'); return; }
      if (!username || !/^[a-zA-Z0-9._-]{3,32}$/.test(username)) { showRegErr('Username harus 3–32 karakter (huruf, angka, titik, garis bawah, atau tanda hubung, tanpa spasi).'); return; }
      if (p1.length < 6) { showRegErr('Kata sandi minimal 6 karakter.'); return; }
      if (p1 !== p2) { showRegErr('Konfirmasi kata sandi tidak cocok.'); return; }

      isRegBusy = true;
      var myRegReqId = ++loginRequestSeq;
      activeLoginReqId = myRegReqId;
      var startEpoch = ApiClient.getSessionEpoch();
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
      btn.innerHTML = '<span class="login-btn-spin" aria-hidden="true"></span><span>Mengaktifkan Akun...</span>';

      var res;
      try {
        res = await ApiClient.call('registerGuruWithCode', {
          kode: kode,
          nama_sekolah: namaSekolah,
          npsn: npsn,
          nama_lengkap: namaLengkap,
          email: email,
          no_wa: noWaRaw,
          username: username,
          password: p1
        });
      } catch (callErr) {
        res = { success: false, code: 'NETWORK', message: 'Tidak dapat terhubung ke server aplikasi. Periksa koneksi internet Anda.' };
      }

      if (myRegReqId !== activeLoginReqId || startEpoch !== ApiClient.getSessionEpoch() || ApiClient.getToken() || !document.body.contains(rgForm) || (res && res.stale)) {
        if (document.body.contains(rgForm)) {
          isRegBusy = false;
          resetRegBtn();
        }
        return;
      }

      if (!res || !res.success || !res.data || !res.data.token) {
        if (activeLoginReqId === myRegReqId) activeLoginReqId = 0;
        isRegBusy = false;
        resetRegBtn();
        var code = res && res.code;
        var isNet = (code === 'OFFLINE' || code === 'NETWORK' || code === 'SERVER_ERROR' || code === 'NO_CONFIG');
        showRegErr((res && res.message) ? res.message : 'Pendaftaran gagal. Periksa kembali kode registrasi dan data Anda.', isNet);
        return;
      }

      activeLoginReqId = 0;
      document.getElementById('rgPass1').value = '';
      document.getElementById('rgPass2').value = '';
      var prevSettings = getSettings();
      var prevPubDemo = isPublicDemoActive();
      resetClientSessionState();
      state.publicBranding = { branding: prevSettings, demo_aktif: prevPubDemo };
      ApiClient.setSavedUsername('');
      ApiClient.setToken(res.data.token, false);
      closeModal();
      toast(res.message || ('Selamat datang, ' + res.data.user.nama + '!'));
      var okBoot = await refreshBoot(false);
      if (!okBoot && !document.getElementById('bootRetryCard') && !document.getElementById('loginForm')) {
        isRegBusy = false;
      }
    };
  }

  function showForcedPasswordModal() {
    openModal(
      'Wajib Ganti Kata Sandi Sementara',
      '<div class="badge badge-warn mb-16" style="padding:10px 14px;border-radius:10px;white-space:normal;display:flex">' +
        'Demi keamanan akun Anda, kata sandi sementara harus segera diganti sebelum mengakses menu aplikasi.' +
      '</div>' +
      '<form id="forcePassForm">' +
        renderPasswordField('fpNew1', 'Kata Sandi Baru (min. 6 karakter)', 'Minimal 6 karakter', 'minlength="6" required') +
        renderPasswordField('fpNew2', 'Ulangi Kata Sandi Baru', 'Ketik ulang kata sandi baru', 'minlength="6" required') +
        '<div id="fpErr" class="field-err mb-12"></div>' +
        '<button class="btn btn-primary" type="submit" style="width:100%">Simpan Sandi Baru &amp; Lanjutkan</button>' +
      '</form>',
      null,
      false
    );
    var closeBtn = document.getElementById('modalCloseBtn');
    if (closeBtn) closeBtn.style.display = 'none';

    var forceForm = document.getElementById('forcePassForm');
    if (!forceForm) return;
    var fpLock = false;
    forceForm.onsubmit = async function (e) {
      e.preventDefault();
      if (fpLock) return;
      var p1El = document.getElementById('fpNew1');
      var p2El = document.getElementById('fpNew2');
      var err = document.getElementById('fpErr');
      var p1 = p1El ? p1El.value : '';
      var p2 = p2El ? p2El.value : '';
      if (p1.length < 6) { if (err) err.textContent = 'Minimal 6 karakter.'; return; }
      if (p1 !== p2) { if (err) err.textContent = 'Konfirmasi kata sandi tidak cocok.'; return; }

      fpLock = true;
      var subBtn = forceForm.querySelector('button[type="submit"]');
      if (subBtn) { subBtn.disabled = true; subBtn.textContent = 'Menyimpan...'; }
      var reqEpoch = ApiClient.getSessionEpoch();
      var reqToken = ApiClient.getToken();
      var res = await ApiClient.call('changeOwnPassword', { newPassword: p1 });
      if (isStaleCall(res, reqEpoch, reqToken)) return;
      fpLock = false;
      if (subBtn && document.body.contains(subBtn)) { subBtn.disabled = false; subBtn.textContent = 'Simpan Sandi Baru & Lanjutkan'; }
      if (!res.success) { if (err && document.body.contains(err)) err.textContent = res.message; return; }
      if (res.data && res.data.token) ApiClient.setToken(res.data.token);
      closeModal();
      toast('Kata sandi baru berhasil disimpan!');
      await refreshBoot(false);
    };
  }

  // ============================================
  // SHELL APLIKASI & NAVIGASI SIDEBAR / MOBILE
  // ============================================
  function isKarakterSurvei(sv) {
    return /karakter/i.test(String((sv && sv.id_survei) || '') + ' ' + String((sv && sv.judul_survei) || ''));
  }

  function surveiRouteOf(sv) {
    return isKarakterSurvei(sv) ? 'survei_karakter' : 'survei_lingkungan';
  }

  function getMenuItems(role) {
    var items = [{ id: 'dashboard', label: 'Dashboard', icon: 'layout-dashboard', group: 'Utama' }];
    if (role === 'Super Admin') {
      items.push({ id: 'paket_ujian', label: 'Paket & Soal Ujian', icon: 'clipboard-list', group: 'Ujian & Evaluasi' });
    } else if (role === 'Guru') {
      items.push({ id: 'paket_ujian', label: 'Paket & Simulasi Ujian', icon: 'clipboard-list', group: 'Ujian & Evaluasi' });
    }
    if (role === 'Guru') {
      items.push({ id: 'kelola_siswa', label: 'Siswa Sekolah', icon: 'users', group: 'Ujian & Evaluasi' });
      items.push({ id: 'pengumuman_guru', label: 'Pengumuman Sekolah', icon: 'megaphone', group: 'Ujian & Evaluasi' });
    }
    if (role === 'Super Admin' || role === 'Guru') {
      items.push({ id: 'proktor', label: 'Monitoring Ujian', icon: 'monitor-check', group: 'Ujian & Evaluasi' });
    }
    if (role === 'Siswa') {
      items.push({ id: 'ujian_siswa', label: 'Ujian TKA', icon: 'file-edit', group: 'Ujian & Evaluasi' });
    }
    items.push({ id: 'survei_lingkungan', label: 'Survei Lingkungan Belajar', shortLabel: 'Lingkungan', icon: 'school', group: 'Ujian & Evaluasi' });
    items.push({ id: 'survei_karakter', label: 'Survei Karakter', shortLabel: 'Karakter', icon: 'heart-handshake', group: 'Ujian & Evaluasi' });
    if (role === 'Super Admin' || role === 'Guru' || role === 'Siswa') {
      items.push({ id: 'laporan', label: role === 'Siswa' ? 'Hasil Nilai' : 'Rekap & Grafik', icon: 'bar-chart-3', group: 'Ujian & Evaluasi' });
    }
    if (role === 'Super Admin') {
      items.push({ id: 'pengaturan', label: 'Pengaturan & Branding', icon: 'settings', group: 'Sistem & Akun' });
    }
    items.push({ id: 'panduan', label: 'Panduan Penggunaan', icon: 'help-circle', group: 'Sistem & Akun' });
    items.push({
      id: 'profil',
      label: role === 'Siswa' ? 'Profil Saya' : 'Profil & Sandi',
      icon: role === 'Siswa' ? 'user' : 'user-cog',
      group: 'Sistem & Akun'
    });
    return items;
  }

  function schoolOptionsHtml(selectedId) {
    var list = (state.boot && state.boot.schoolsSummary) || [];
    return '<option value="">Semua Sekolah (Nasional)</option>' +
      list.map(function (sk) {
        return '<option value="' + esc(sk.id_sekolah) + '" ' + (selectedId === sk.id_sekolah ? 'selected' : '') + '>' + esc(sk.nama_sekolah) + ' (' + esc(sk.id_sekolah) + ')</option>';
      }).join('');
  }

  function renderAppShell() {
    if (!root || !state.boot || !state.boot.user || state.isLoggingOut) return;
    closeActiveUsrMenu();
    var staleSbTip = document.getElementById('sbFloatingTip');
    if (staleSbTip) staleSbTip.remove();
    stopBackgroundTimers();
    destroyCharts();

    var user = state.boot.user;
    var s = getSettings();
    var menus = getMenuItems(user.role);
    if (!menus.some(function (m) { return m.id === state.activeRoute; })) {
      state.activeRoute = 'dashboard';
    }
    var activeMenu = menus.find(function (m) { return m.id === state.activeRoute; }) || menus[0];

    var annCount = (state.boot.announcements || []).length;
    var resetReqCount = (user.role !== 'Siswa' && state.boot.resetRequests) ? state.boot.resetRequests.length : 0;
    var bellCount = annCount + resetReqCount;
    var initials = String(user.nama || 'U').split(' ').map(function (w) { return w[0]; }).slice(0, 2).join('').toUpperCase();

    var prevNavGroup = '';
    var colTipText = state.sidebarCollapsed ? 'Perluas Sidebar' : 'Ringkaskan Sidebar';
    var sidebarHtml =
      '<aside class="sidebar" id="sidebarNav" role="navigation" aria-label="Navigasi Utama">' +
        '<div class="sidebar-brand">' +
          '<div class="sidebar-brand-main">' +
            '<div class="sidebar-logo">' + (s.logo_aplikasi_url ? '<img src="' + esc(s.logo_aplikasi_url) + '" alt="Logo">' : 'TKA') + '</div>' +
            '<div class="sidebar-brand-txt" title="' + esc((s.nama_aplikasi || 'CBT TKA SD') + (s.identitas_sekolah ? ' — ' + s.identitas_sekolah : '')) + '"><strong>' + esc(s.nama_aplikasi || 'CBT TKA SD') + '</strong><small>' + esc(s.identitas_sekolah || s.nama_website || '') + '</small></div>' +
          '</div>' +
          '<button type="button" class="sidebar-collapse-btn" id="btnSidebarCollapse" data-tip="' + colTipText + '" aria-label="' + colTipText + '" aria-expanded="' + (!state.sidebarCollapsed ? 'true' : 'false') + '">' +
            '<i data-lucide="' + (state.sidebarCollapsed ? 'chevrons-right' : 'chevrons-left') + '"></i>' +
          '</button>' +
        '</div>' +
        '<div class="sidebar-nav" id="sidebarNavList">' +
          menus.map(function (m) {
            var grpHtml = '';
            if (m.group && m.group !== prevNavGroup) {
              prevNavGroup = m.group;
              grpHtml = '<div class="nav-group-label" aria-hidden="true">' + esc(m.group) + '</div>';
            }
            var isActMenu = state.activeRoute === m.id;
            return grpHtml + '<button type="button" class="nav-item ' + (isActMenu ? 'active' : '') + '" data-route="' + m.id + '" data-tip="' + esc(m.label) + '" aria-label="' + esc(m.label) + '"' + (isActMenu ? ' aria-current="page"' : '') + '>' +
              '<i data-lucide="' + m.icon + '" aria-hidden="true"></i><span>' + esc(m.label) + '</span>' +
            '</button>';
          }).join('') +
        '</div>' +
        '<div class="sidebar-foot">' +
          '<button type="button" class="nav-item nav-logout" id="logoutBtn" data-tip="Keluar" aria-label="Keluar dari akun"><i data-lucide="log-out" aria-hidden="true"></i><span>Keluar</span></button>' +
        '</div>' +
      '</aside>';

    var bnavItems = menus.slice(0, 4);
    var bottomNavHtml =
      '<nav class="bottom-nav">' +
        bnavItems.map(function (m) {
          return '<button class="bnav-btn ' + (state.activeRoute === m.id ? 'active' : '') + '" data-route="' + m.id + '">' +
            '<i data-lucide="' + m.icon + '" style="width:18px;height:18px"></i><span>' + esc(m.shortLabel || m.label.split(' ')[0]) + '</span>' +
          '</button>';
        }).join('') +
      '</nav>';

    var appBrandName = s.nama_aplikasi || 'RUANG ADYNA';
    var breadcrumbHtml =
      '<div class="topbar-breadcrumb">' +
        (state.activeRoute !== 'dashboard'
          ? '<button type="button" class="topbar-bc-link" data-route="dashboard"><i data-lucide="home" aria-hidden="true"></i><span>' + esc(appBrandName) + '</span></button><span>/</span><span class="topbar-bc-current">' + esc(activeMenu.label) + '</span>'
          : '<span class="topbar-bc-root"><i data-lucide="home" aria-hidden="true"></i><span>' + esc(appBrandName) + '</span></span><span>/</span><span class="topbar-bc-current">' + esc(activeMenu.label) + '</span>') +
      '</div>';

    var roleSubtitle = esc(user.role) +
      (user.nama_sekolah ? ' • ' + esc(user.nama_sekolah) : (user.id_sekolah === 'PUSAT' ? ' • Pusat Administrasi' : '')) +
      (user.kelas_rombel ? ' • Kelas ' + esc(user.kelas_rombel) : '');
    var academicMetaHtml = '<span class="topbar-ta-pill">TA ' + esc(s.tahun_ajaran_aktif || '2026/2027') + (s.semester_aktif ? ' • ' + esc(s.semester_aktif) : '') + '</span>';

    root.innerHTML =
      '<div class="app-shell ' + (state.sidebarCollapsed ? 'sidebar-is-collapsed' : '') + '" id="appShell">' +
        sidebarHtml +
        '<div class="sidebar-backdrop" id="sidebarBackdrop"></div>' +
        '<div class="main-wrap">' +
          '<header class="topbar">' +
            '<div class="topbar-left">' +
              '<button class="icon-btn mobile-toggle" id="menuToggleBtn" type="button" title="Menu Navigasi" aria-label="Buka atau tutup menu navigasi" aria-expanded="false"><i data-lucide="menu"></i></button>' +
              '<div class="topbar-greeting">' +
                breadcrumbHtml +
                '<div class="topbar-title-row"><h2>Selamat Datang, ' + esc(user.nama) + '</h2>' + (user.role === 'Super Admin' ? '<span class="topbar-role-badge">Administrator</span>' : (user.is_demo ? '<span class="badge badge-warn">Mode Demo • Non-DB</span>' : '')) + '</div>' +
                '<p class="topbar-meta-line"><span>' + roleSubtitle + '</span>' + academicMetaHtml + '</p>' +
              '</div>' +
            '</div>' +
            '<div class="topbar-right">' +
              '<button class="icon-btn" id="helpBtn" type="button" title="Panduan Penggunaan" aria-label="Panduan Penggunaan"><i data-lucide="help-circle"></i></button>' +
              '<button class="icon-btn" id="themeToggleBtn" type="button" title="Ubah Mode Terang/Gelap" aria-label="Ubah Mode Terang atau Gelap"><i data-lucide="sun-moon"></i></button>' +
              '<button class="icon-btn" id="notifBtn" type="button" title="Pengumuman &amp; Notifikasi" aria-label="Pengumuman dan Notifikasi">' +
                '<i data-lucide="bell"></i>' +
                (bellCount > 0 ? '<span class="notif-dot">' + bellCount + '</span>' : '') +
              '</button>' +
              '<div class="user-pill" data-route="profil" tabindex="0" role="button" title="' + (user.role === 'Siswa' ? 'Profil Saya' : 'Profil &amp; Sandi') + '" aria-label="' + (user.role === 'Siswa' ? 'Buka Profil Saya' : 'Buka Profil dan Kata Sandi') + '">' +
                '<div class="user-avatar" id="topbarUserAvatar">' + renderAvatarHtml(user, initials) + '</div>' +
                '<div class="user-meta"><strong>' + esc(user.username) + '</strong><small>' + esc(user.role) + '</small></div>' +
              '</div>' +
            '</div>' +
          '</header>' +
          '<div id="appNetworkBanner"></div>' +
          '<main class="page-content" id="pageContent"></main>' +
          '<footer class="app-footer">' +
            '<span>' + esc(s.teks_footer || '') + '</span>' +
            '<span>v' + esc(state.boot.version || '1.0.0') + ' • ' + esc(s.semester_aktif || 'Genap') + '</span>' +
          '</footer>' +
        '</div>' +
        bottomNavHtml +
      '</div>';

    var sbLastTouchTs = 0;
    var sbElRef = document.getElementById('sidebarNav');
    if (sbElRef) {
      sbElRef.addEventListener('touchstart', function () { sbLastTouchTs = Date.now(); }, { passive: true });
      sbElRef.addEventListener('pointerdown', function (ev) {
        if (ev.pointerType === 'touch') sbLastTouchTs = Date.now();
      }, { passive: true });
    }
    var sbNavListEl = document.getElementById('sidebarNavList');
    if (sbNavListEl) {
      sbNavListEl.addEventListener('scroll', hideSbTooltip, { passive: true });
    }

    function hideSbTooltip() {
      var tipEl = document.getElementById('sbFloatingTip');
      if (tipEl) tipEl.remove();
    }
    function showSbTooltip(targetEl) {
      if (!targetEl || window.innerWidth <= 768) return;
      if (Date.now() - sbLastTouchTs < 700) return;
      var sh = document.getElementById('appShell');
      var isCollapsed = !!(sh && sh.classList.contains('sidebar-is-collapsed'));
      var lblSpan = targetEl.querySelector('span');
      var isTruncated = !!(lblSpan && lblSpan.scrollWidth > lblSpan.clientWidth + 1);
      var isCollapseBtn = targetEl.id === 'btnSidebarCollapse';
      if (!isCollapsed && !isTruncated && !isCollapseBtn) return;

      var txt = targetEl.getAttribute('data-tip');
      if (!txt) return;
      hideSbTooltip();
      var tipEl = document.createElement('div');
      tipEl.id = 'sbFloatingTip';
      tipEl.className = 'sb-floating-tip';
      tipEl.setAttribute('role', 'tooltip');
      tipEl.textContent = txt;
      document.body.appendChild(tipEl);
      var r = targetEl.getBoundingClientRect();
      var topPos = Math.round(r.top + (r.height / 2) - (tipEl.offsetHeight / 2));
      topPos = Math.max(8, Math.min(topPos, window.innerHeight - tipEl.offsetHeight - 8));
      tipEl.style.left = Math.round(r.right + 10) + 'px';
      tipEl.style.top = topPos + 'px';
    }

    root.querySelectorAll('#sidebarNav [data-tip]').forEach(function (el) {
      el.onmouseenter = function () { showSbTooltip(el); };
      el.onfocus = function () {
        // Tampilkan tooltip keyboard focus bila memakai desktop (bukan touch-tap)
        if (Date.now() - sbLastTouchTs >= 700) showSbTooltip(el);
      };
      el.onmouseleave = hideSbTooltip;
      el.onblur = hideSbTooltip;
    });

    var colBtn = document.getElementById('btnSidebarCollapse');
    if (colBtn) {
      colBtn.onclick = function () {
        hideSbTooltip();
        state.sidebarCollapsed = !state.sidebarCollapsed;
        try { localStorage.setItem('cbt_sidebar_collapsed', state.sidebarCollapsed ? '1' : '0'); } catch (e) {}
        var sh = document.getElementById('appShell');
        if (sh) sh.classList.toggle('sidebar-is-collapsed', state.sidebarCollapsed);
        var nextTip = state.sidebarCollapsed ? 'Perluas Sidebar' : 'Ringkaskan Sidebar';
        colBtn.setAttribute('data-tip', nextTip);
        colBtn.setAttribute('aria-label', nextTip);
        colBtn.setAttribute('aria-expanded', !state.sidebarCollapsed ? 'true' : 'false');
        colBtn.innerHTML = '<i data-lucide="' + (state.sidebarCollapsed ? 'chevrons-right' : 'chevrons-left') + '"></i>';
        refreshIcons();
        if (sbResizeTimer) clearTimeout(sbResizeTimer);
        sbResizeTimer = setTimeout(function () {
          sbResizeTimer = null;
          try { window.dispatchEvent(new Event('resize')); } catch (err) {}
        }, 240);
      };
    }

    function closeMobileDrawer() {
      var sb = document.getElementById('sidebarNav');
      var bd = document.getElementById('sidebarBackdrop');
      var mt = document.getElementById('menuToggleBtn');
      if (sb) sb.classList.remove('open');
      if (bd) bd.classList.remove('open');
      if (mt) mt.setAttribute('aria-expanded', 'false');
    }

    // Binding Navigasi Instan (0 ms) + Guard Perubahan Belum Disimpan
    root.querySelectorAll('[data-route]').forEach(function (btn) {
      var triggerNav = function () {
        var nextRoute = btn.getAttribute('data-route');
        if (nextRoute === state.activeRoute && hasUnsavedBrandChanges()) {
          closeMobileDrawer();
          return;
        }
        if (nextRoute !== state.activeRoute && !confirmLeaveUnsaved()) return;
        hideSbTooltip();
        state.activeRoute = nextRoute;
        closeMobileDrawer();
        renderAppShell();
      };
      btn.onclick = triggerNav;
      if (btn.tagName !== 'BUTTON') {
        btn.onkeydown = function (ev) {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            triggerNav();
          }
        };
      }
    });

    var bdEl = document.getElementById('sidebarBackdrop');
    if (bdEl) bdEl.onclick = closeMobileDrawer;
    var menuToggleEl = document.getElementById('menuToggleBtn');
    if (menuToggleEl) {
      menuToggleEl.onclick = function () {
        var sb = document.getElementById('sidebarNav');
        var bd = document.getElementById('sidebarBackdrop');
        var isOpen = !!(sb && sb.classList.toggle('open'));
        if (bd) bd.classList.toggle('open', isOpen);
        this.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      };
    }
    var helpBtnEl = document.getElementById('helpBtn');
    if (helpBtnEl) {
      helpBtnEl.onclick = function () {
        if (state.isLoggingOut) return;
        if (state.activeRoute !== 'panduan' && !confirmLeaveUnsaved()) return;
        hideSbTooltip();
        state.activeRoute = 'panduan';
        renderAppShell();
      };
    }
    var themeBtnEl = document.getElementById('themeToggleBtn');
    if (themeBtnEl) themeBtnEl.onclick = toggleThemeMode;
    var notifBtnEl = document.getElementById('notifBtn');
    if (notifBtnEl) notifBtnEl.onclick = showNotificationsModal;
    var logoutBtnEl = document.getElementById('logoutBtn');
    if (logoutBtnEl) {
      logoutBtnEl.onclick = performSafeLogout;
    }

    renderAppNetworkBanner();
    renderRoutePage();
    refreshIcons();

    if (user.wajib_ganti_sandi && user.role !== 'Siswa') {
      showForcedPasswordModal();
    }
  }

  function showNotificationsModal() {
    var user = (state.boot && state.boot.user) || {};
    var resetReqs = (user.role !== 'Siswa' && state.boot.resetRequests) ? state.boot.resetRequests : [];
    var list = state.boot.announcements || [];
    var resetHtml = resetReqs.length
      ? '<div class="card mb-12" style="border-left:4px solid #F59E0B;background:var(--kpi-amber-bg)">' +
          '<div class="row between mb-12" style="margin-bottom:6px"><strong>🔑 ' + resetReqs.length + ' Permohonan Lupa Kata Sandi</strong><button type="button" class="btn btn-primary btn-sm" id="btnNotifGoReset">Proses Sekarang</button></div>' +
          '<div class="text-sm text-muted">' + resetReqs.slice(0, 4).map(function (r) {
            return '• <b>' + esc(r.username_nisn) + '</b>' + (r.nama_lengkap ? ' (' + esc(r.nama_lengkap) + ')' : '');
          }).join('<br>') + '</div>' +
        '</div>'
      : '';
    var annHtml = !list.length
      ? (!resetHtml ? '<div class="empty-state"><p>Tidak ada pengumuman atau notifikasi aktif saat ini.</p></div>' : '')
      : list.map(function (a) {
          var badgeCls = a.jenis === 'Jadwal_Ujian' ? 'badge-ok' : (a.jenis === 'Pengingat_Survei' ? 'badge-purple' : 'badge-info');
          return '<div class="card mb-12">' +
            '<div class="row between mb-12"><strong>' + esc(a.judul) + '</strong><span class="badge ' + badgeCls + '">' + esc(a.jenis) + '</span></div>' +
            '<p style="margin:0">' + esc(a.isi_pesan) + '</p>' +
          '</div>';
        }).join('');
    openModal('Pengumuman & Notifikasi', resetHtml + annHtml, null, false);
    var goResetBtn = document.getElementById('btnNotifGoReset');
    if (goResetBtn) {
      goResetBtn.onclick = function () {
        if (!confirmLeaveUnsaved()) return;
        closeModal();
        if (user.role === 'Guru') {
          state.activeRoute = 'kelola_siswa';
        } else {
          state.subTab.pengaturan = 'akun';
          state.activeRoute = 'pengaturan';
        }
        renderAppShell();
      };
    }
  }

  function renderRoutePage() {
    var c = document.getElementById('pageContent');
    if (!c) return;
    destroyCharts();

    switch (state.activeRoute) {
      case 'dashboard': renderDashboard(c); break;
      case 'bank_soal':
      case 'paket_ujian': renderPaketUjian(c); break;
      case 'kelola_siswa': renderGuruSiswaPage(c); break;
      case 'pengumuman_guru': renderGuruPengumumanPage(c); break;
      case 'proktor': renderProktorRoom(c); break;
      case 'ujian_siswa': renderStudentExamList(c); break;
      case 'survei_lingkungan': renderSurveiModule(c, 'lingkungan'); break;
      case 'survei_karakter': renderSurveiModule(c, 'karakter'); break;
      case 'survei': renderSurveiModule(c, 'all'); break;
      case 'laporan': renderLaporanModule(c); break;
      case 'pengaturan': renderPengaturanModule(c); break;
      case 'panduan': renderPanduanPage(c); break;
      case 'profil': renderProfilPage(c); break;
      default: renderDashboard(c);
    }
  }

  // ============================================
  // HALAMAN 2: DASHBOARD & STATISTIK
  // ============================================
  function renderDashboard(c) {
    var b = state.boot;
    var user = b.user;
    var pakets = b.pakets || [];
    var surveis = b.surveis || [];
    var hasil = b.hasil || [];
    var anns = b.announcements || [];

    if (user.role === 'Siswa') {
      var doneExams = pakets.filter(function (p) { return p.status_sesi_siswa === 'Selesai'; }).length;
      var doneSurveys = surveis.filter(function (s) { return s.status_respon_saya === 'Selesai'; }).length;
      var scores = hasil.filter(function (h) { return h.tampilkan_nilai && h.skor_akhir !== null; }).map(function (h) { return Number(h.skor_akhir); });
      var avgScore = scores.length ? (scores.reduce(function (a, x) { return a + x; }, 0) / scores.length).toFixed(1) : '-';

      var pendingSv = surveis.find(function (s) { return s.status_respon_saya !== 'Selesai'; }) || surveis[0];
      var svKpiRoute = pendingSv ? surveiRouteOf(pendingSv) : 'survei_lingkungan';

      var sortedStuAnns = sortAnnouncementsNewest(anns);
      var topAnn = sortedStuAnns[0] || null;
      var topAnnSpotlightHtml = '';
      if (topAnn) {
        var topPub = parseAnnPubInfo(topAnn);
        var topKindCls = topAnn.jenis === 'Pengingat_Survei' ? 'badge-purple' : (topAnn.jenis === 'Jadwal_Ujian' ? 'badge-ok' : 'badge-info');
        topAnnSpotlightHtml =
          '<div class="student-ann-spotlight" role="region" aria-label="Pengumuman Sekolah Terbaru">' +
            '<div class="student-ann-ico" aria-hidden="true"><i data-lucide="megaphone"></i></div>' +
            '<div class="student-ann-body">' +
              '<div class="student-ann-meta">' +
                '<span class="badge ' + topKindCls + '">' + esc(String(topAnn.jenis || 'Pengumuman').replace(/_/g, ' ')) + '</span>' +
                (topPub.isRecent ? '<span class="badge badge-warn">Terbaru</span>' : '') +
                (topPub.label ? '<span class="text-xs text-muted">' + esc(topPub.label) + '</span>' : '') +
                (sortedStuAnns.length > 1 ? '<span class="text-xs text-muted">• ' + sortedStuAnns.length + ' pengumuman aktif</span>' : '') +
              '</div>' +
              '<strong class="student-ann-title">' + esc(topAnn.judul) + '</strong>' +
              '<p class="student-ann-text">' + esc(topAnn.isi_pesan) + '</p>' +
            '</div>' +
            '<div class="student-ann-actions">' +
              '<button type="button" class="btn btn-primary btn-sm" data-ann-open="' + esc(topAnn.id_notif || topAnn.judul) + '">Baca Selengkapnya</button>' +
              (sortedStuAnns.length > 1 ? '<button type="button" class="btn btn-sm" id="btnStuAllAnn">Lihat Semua (' + sortedStuAnns.length + ')</button>' : '') +
            '</div>' +
          '</div>';
      }

      c.innerHTML =
        '<div class="student-hero">' +
          '<div>' +
            '<h2 style="font-size:20px;font-weight:800;margin-bottom:4px">Semangat Belajar &amp; Ujian CBT TKA 2027! 🚀</h2>' +
            '<p style="margin:0;color:var(--text-secondary)">1) Pilih Paket Try Out / Prediksi • 2) Kerjakan dengan tenang (boleh kerjakan ulang jika diizinkan guru) • 3) Cek Hasil Nilai &amp; Survei.</p>' +
          '</div>' +
          '<div class="row" style="gap:8px">' +
            '<button class="btn" id="btnGoGuide"><i data-lucide="help-circle"></i> Panduan</button>' +
            '<button class="btn btn-primary" id="btnGoUjian"><i data-lucide="play-circle"></i> ' + ((state.boot && state.boot.user && state.boot.user.is_demo) ? 'Mulai Uji Coba' : 'Mulai Ujian') + '</button>' +
          '</div>' +
        '</div>' +
        topAnnSpotlightHtml +
        '<div class="kpi-grid">' +
          '<div class="kpi-card kpi-blue kpi-clickable" data-kpi-go="ujian_siswa" tabindex="0" role="button"><div class="kpi-icon"><i data-lucide="book-open"></i></div><div class="kpi-body"><div class="kpi-val">' + pakets.length + '</div><div class="kpi-lbl">Paket Ujian TKA</div><div class="kpi-sub">' + doneExams + ' paket selesai</div></div><span class="kpi-go-arrow"><i data-lucide="chevron-right"></i></span></div>' +
          '<div class="kpi-card kpi-green kpi-clickable" data-kpi-go="ujian_siswa" tabindex="0" role="button"><div class="kpi-icon"><i data-lucide="check-circle-2"></i></div><div class="kpi-body"><div class="kpi-val">' + doneExams + '</div><div class="kpi-lbl">Ujian Selesai</div><div class="kpi-sub">Jawaban tersimpan otomatis</div></div><span class="kpi-go-arrow"><i data-lucide="chevron-right"></i></span></div>' +
          '<div class="kpi-card kpi-purple kpi-clickable" data-kpi-go="' + svKpiRoute + '" tabindex="0" role="button"><div class="kpi-icon"><i data-lucide="clipboard-check"></i></div><div class="kpi-body"><div class="kpi-val">' + doneSurveys + '/' + surveis.length + '</div><div class="kpi-lbl">Survei Lingkungan &amp; Karakter</div><div class="kpi-sub">Rahasia &amp; tanpa token</div></div><span class="kpi-go-arrow"><i data-lucide="chevron-right"></i></span></div>' +
          '<div class="kpi-card kpi-amber kpi-clickable" data-kpi-go="laporan" tabindex="0" role="button"><div class="kpi-icon"><i data-lucide="award"></i></div><div class="kpi-body"><div class="kpi-val">' + esc(avgScore) + '</div><div class="kpi-lbl">Rata-rata Nilai</div><div class="kpi-sub">Sesuai kebijakan sekolah</div></div><span class="kpi-go-arrow"><i data-lucide="chevron-right"></i></span></div>' +
        '</div>' +
        '<div class="grid-dash">' +
          '<div class="card">' +
            '<div class="card-head"><h3>Daftar Ujian &amp; Survei Anda</h3></div>' +
            renderQuickStudentCards(pakets, surveis) +
          '</div>' +
          '<div class="card">' +
            '<div class="card-head"><h3>Pengumuman Sekolah</h3>' + (sortedStuAnns.length > 3 ? '<button type="button" class="btn btn-sm" id="btnStuAllAnnCard">Lihat Semua (' + sortedStuAnns.length + ')</button>' : '') + '</div>' +
            renderAnnCards(anns) +
          '</div>' +
        '</div>';

      document.getElementById('btnGoUjian').onclick = function () { state.activeRoute = 'ujian_siswa'; renderAppShell(); };
      document.getElementById('btnGoGuide').onclick = function () { state.activeRoute = 'panduan'; renderAppShell(); };
      var stuAllAnn1 = document.getElementById('btnStuAllAnn');
      if (stuAllAnn1) stuAllAnn1.onclick = showNotificationsModal;
      var stuAllAnn2 = document.getElementById('btnStuAllAnnCard');
      if (stuAllAnn2) stuAllAnn2.onclick = showNotificationsModal;
      c.querySelectorAll('[data-kpi-go]').forEach(function (el) {
        var goKpi = function () { state.activeRoute = el.getAttribute('data-kpi-go'); renderAppShell(); };
        el.onclick = goKpi;
        el.onkeydown = function (ev) {
          if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); goKpi(); }
        };
      });
      bindAnnCardClicks(c, anns);
      bindStudentQuickActions(c);
      refreshIcons();
      return;
    }

    // Dashboard Admin / Guru (Pro Dashboard)
    var isSuper = user.role === 'Super Admin';
    var isGuru = user.role === 'Guru';
    var allSoal = b.soalList || [];
    var totalSoal = b.soalCount !== undefined ? b.soalCount : allSoal.length;
    var biSoalCount = allSoal.filter(function (s) { return s.mapel === 'Bahasa Indonesia'; }).length;
    var mtkSoalCount = allSoal.filter(function (s) { return s.mapel === 'Matematika'; }).length;
    var biPaketCount = pakets.filter(function (p) { return p.mapel === 'Bahasa Indonesia'; }).length;
    var mtkPaketCount = pakets.filter(function (p) { return p.mapel === 'Matematika'; }).length;

    var activePakets = pakets.filter(function (p) { return (p.effective_status || p.status_paket) === 'Aktif'; }).length;
    var activeSurveis = surveis.filter(function (sv) { return sv.status_survei === 'Aktif'; }).length;

    var numericScores = hasil.map(function (h) { return Number(h.skor_akhir || 0); });
    var avg = numericScores.length ? (numericScores.reduce(function (a, x) { return a + x; }, 0) / numericScores.length).toFixed(1) : '0.0';
    var maxScore = numericScores.length ? Math.max.apply(null, numericScores).toFixed(1) : '-';
    var biHasil = hasil.filter(function (r) { return r.mapel === 'Bahasa Indonesia'; }).map(function (r) { return Number(r.skor_akhir || 0); });
    var mtkHasil = hasil.filter(function (r) { return r.mapel === 'Matematika'; }).map(function (r) { return Number(r.skor_akhir || 0); });
    var avgBiTxt = biHasil.length ? (biHasil.reduce(function (a, x) { return a + x; }, 0) / biHasil.length).toFixed(1) : '-';
    var avgMtkTxt = mtkHasil.length ? (mtkHasil.reduce(function (a, x) { return a + x; }, 0) / mtkHasil.length).toFixed(1) : '-';

    var schools = b.schoolsSummary || [];
    var allUsers = b.users || [];
    var guruCount = allUsers.filter(function (u) { return u.peran === 'Guru'; }).length;
    var siswaArr = allUsers.filter(function (u) { return u.peran === 'Siswa'; });
    var siswaSekCount = siswaArr.length;
    var siswaAktifCount = siswaArr.filter(function (u) { return u.status_aktif !== false; }).length;
    var monPeserta = (b.proktorMonitor && b.proktorMonitor.peserta) || [];
    var onlineCount = monPeserta.filter(function (m) { return m.status_sesi === 'Sedang_Mengerjakan'; }).length;
    var resetReqs = b.resetRequests || [];

    var resetBannerHtml = resetReqs.length
      ? '<div class="card dash-alert-banner mb-16">' +
          '<div class="dash-alert-main">' +
            '<div class="dash-alert-ico" aria-hidden="true"><i data-lucide="bell-ring"></i></div>' +
            '<div><strong>Ada ' + resetReqs.length + ' Permintaan Bantuan Lupa Kata Sandi</strong><div class="text-sm text-muted">Pemohon: ' + resetReqs.slice(0, 3).map(function (r) { return esc(r.username_nisn + (r.nama_lengkap ? ' (' + r.nama_lengkap + ')' : '')); }).join(', ') + '</div></div>' +
          '</div>' +
          '<button class="btn btn-primary btn-sm" id="btnDashResetGo" type="button">' + (isGuru ? 'Proses di Siswa Sekolah' : 'Proses di Manajemen Akun') + '</button>' +
        '</div>'
      : '';

    var quickActionsHtml =
      '<div class="quick-actions-bar dash-qa-bar">' +
        '<div class="quick-actions-list">' +
          '<span class="dash-qa-title quick-actions-label"><i data-lucide="zap" aria-hidden="true"></i>Aksi Cepat</span>' +
          (isSuper
            ? '<button class="btn btn-primary btn-sm" id="qaNewPaket" type="button"><i data-lucide="plus"></i> Buat Paket</button>' +
              '<button class="btn btn-sm dash-qa-btn" id="qaImportSoal" type="button"><i data-lucide="upload"></i> Import Soal</button>' +
              '<button class="btn btn-sm dash-qa-btn" id="qaAddSchool" type="button"><i data-lucide="building-2"></i> Tambah Sekolah / Guru</button>' +
              '<button class="btn btn-sm dash-qa-btn" id="qaAddAnn" type="button"><i data-lucide="megaphone"></i> Buat Pengumuman</button>'
            : '<button class="btn btn-primary btn-sm" data-goto="paket_ujian" type="button"><i data-lucide="play-circle"></i> Simulasi &amp; Token</button>' +
              '<button class="btn btn-sm dash-qa-btn" data-goto="kelola_siswa" type="button"><i data-lucide="user-plus"></i> Kelola Siswa</button>' +
              '<button class="btn btn-sm dash-qa-btn" data-goto="proktor" type="button"><i data-lucide="monitor-check"></i> Monitoring Live</button>' +
              '<button class="btn btn-sm dash-qa-btn" data-goto="laporan" type="button"><i data-lucide="bar-chart-3"></i> Rekap Nilai</button>') +
        '</div>' +
        '<div class="dash-qa-status">' +
          (isGuru
            ? '<span class="badge ' + (onlineCount > 0 ? 'badge-ok' : 'badge-draft') + '">' + onlineCount + ' sedang ujian</span>'
            : '<span class="badge ' + (resetReqs.length > 0 ? 'badge-warn' : 'badge-info') + '">' + (resetReqs.length > 0 ? (resetReqs.length + ' permohonan sandi') : (activeSurveis + ' survei aktif')) + '</span>') +
        '</div>' +
      '</div>';

    var sortedPakets = pakets.slice().sort(function (a, x) {
      var rank = function (p) {
        var st = p.effective_status || p.status_paket || 'Draft';
        return st === 'Aktif' ? 0 : (st === 'Terjadwal' ? 1 : 2);
      };
      return rank(a) - rank(x);
    });

    var sortedSurveis = surveis.slice().sort(function (a, x) {
      return (a.status_survei === 'Aktif' ? 0 : 1) - (x.status_survei === 'Aktif' ? 0 : 1);
    });

    var jadwalCardItemsHtml =
      '<div class="dash-section-box dash-section-exam">' +
        '<div class="dash-section-head"><span class="dash-section-title">Paket Ujian TKA</span><span class="badge badge-info" style="font-size:10.5px">' + activePakets + ' Aktif / ' + sortedPakets.length + ' Total</span></div>' +
        (sortedPakets.length
          ? sortedPakets.slice(0, 3).map(function (p) {
              var effSt = p.effective_status || p.status_paket || 'Draft';
              var stBadgeCls = effSt === 'Aktif' ? 'badge-ok' : (effSt === 'Terjadwal' ? 'badge-info' : 'badge-draft');
              var isDraft = (effSt === 'Draft');
              var qCount = p.jumlah_soal !== undefined ? Number(p.jumlah_soal || 0) : parsePaketIds(p).length;
              var durMnt = Number((p.jadwal_sekolah && p.jadwal_sekolah.durasi_menit) || p.durasi_menit || 60);
              var jMulai = (p.jadwal_sekolah && p.jadwal_sekolah.jadwal_mulai) || p.jadwal_mulai || '';
              var jSelesai = (p.jadwal_sekolah && p.jadwal_sekolah.jadwal_selesai) || p.jadwal_selesai || '';
              var schedTxt = (jMulai || jSelesai)
                ? ((jMulai ? fmtShortTime(jMulai) : 'Sekarang') + ' – ' + (jSelesai ? fmtShortTime(jSelesai) : 'Selesai'))
                : 'Tanpa batas jam';
              var tokTxt = p.wajib_token === false ? 'Tanpa Token' : (p.token_ujian || (p.jadwal_sekolah && p.jadwal_sekolah.token_ujian) || 'Belum aktif');
              var tokHtml = isDraft
                ? '<span class="text-muted">Belum dipublikasikan</span>'
                : '<span>' + (p.wajib_token === false ? 'Tanpa Token' : ('Token: <code>' + esc(tokTxt) + '</code>')) + '</span>';

              return '<div class="dash-list-row">' +
                '<div style="min-width:0;flex:1">' +
                  '<div class="row" style="gap:6px;margin-bottom:5px;flex-wrap:wrap">' +
                    '<strong style="font-size:13.5px">' + esc(p.nama_paket) + '</strong>' +
                    '<span class="badge ' + stBadgeCls + '" style="font-size:10.5px">' + esc(effSt.replace('_', ' ')) + '</span>' +
                  '</div>' +
                  '<div class="dash-item-meta">' +
                    '<span class="badge badge-draft" style="font-size:10.5px">' + esc(p.mapel) + '</span>' +
                    '<span class="dash-meta-chip"><i data-lucide="file-text" aria-hidden="true"></i>' + qCount + ' soal</span>' +
                    '<span class="dash-meta-chip"><i data-lucide="clock" aria-hidden="true"></i>' + durMnt + ' mnt</span>' +
                    '<span class="dash-meta-chip"><i data-lucide="calendar" aria-hidden="true"></i>' + esc(schedTxt) + '</span>' +
                  '</div>' +
                  '<div class="dash-token-line"><i data-lucide="key-round" aria-hidden="true"></i>' + tokHtml + '</div>' +
                '</div>' +
                (isDraft
                  ? '<button class="btn btn-sm" type="button" data-open-pkt="' + esc(p.id_paket) + '" data-open-mapel="' + esc(p.mapel) + '">Kelola</button>'
                  : '<button class="btn btn-sm btn-primary" type="button" data-goto="proktor">Pantau</button>') +
              '</div>';
            }).join('')
          : '<div class="dash-empty-inline"><i data-lucide="clipboard-list" aria-hidden="true"></i><span>Belum ada paket ujian.</span></div>') +
      '</div>';

    var surveiDashHtml =
      '<div class="dash-section-box dash-section-survei">' +
        '<div class="dash-section-head">' +
          '<span class="dash-section-title">Survei Lingkungan &amp; Karakter</span>' +
          '<div class="dash-section-actions">' +
            '<span class="badge badge-purple" style="font-size:10.5px">' + activeSurveis + ' Aktif / ' + sortedSurveis.length + ' Total</span>' +
            '<button class="btn btn-sm dash-mini-btn" type="button" data-goto="survei_lingkungan">Lingkungan</button>' +
            '<button class="btn btn-sm dash-mini-btn" type="button" data-goto="survei_karakter">Karakter</button>' +
          '</div>' +
        '</div>' +
        (sortedSurveis.length
          ? sortedSurveis.slice(0, 2).map(function (sv) {
              var svSt = sv.status_survei || 'Draft';
              var svCls = svSt === 'Aktif' ? 'badge-ok' : (svSt === 'Tutup' ? 'badge-warn' : 'badge-draft');
              var isKar = isKarakterSurvei(sv);
              var targetRt = surveiRouteOf(sv, user.role);
              return '<div class="dash-list-row">' +
                '<div style="min-width:0;flex:1">' +
                  '<div class="row" style="gap:6px;margin-bottom:5px;flex-wrap:wrap">' +
                    '<strong style="font-size:13px">' + esc(sv.judul_survei) + '</strong>' +
                    '<span class="badge ' + svCls + '" style="font-size:10.5px">' + esc(svSt) + '</span>' +
                  '</div>' +
                  '<div class="dash-item-meta">' +
                    '<span class="badge badge-draft" style="font-size:10.5px">' + (isKar ? 'Survei Karakter' : 'Lingkungan Belajar') + '</span>' +
                    '<span class="dash-meta-chip"><i data-lucide="list-checks" aria-hidden="true"></i>' + (sv.jumlah_pertanyaan || 0) + ' butir</span>' +
                    '<span class="dash-meta-chip"><i data-lucide="clock" aria-hidden="true"></i>' + (sv.durasi_menit || 45) + ' mnt</span>' +
                    '<span class="dash-meta-chip"><i data-lucide="shield" aria-hidden="true"></i>' + esc(sv.mode_rahasia || 'Anonim') + '</span>' +
                  '</div>' +
                '</div>' +
                '<button class="btn btn-sm' + (svSt === 'Aktif' ? ' btn-primary' : '') + '" type="button" data-goto="' + targetRt + '">' + (svSt === 'Aktif' ? (isGuru ? 'Mulai Uji Coba' : 'Pantau') : 'Kelola') + '</button>' +
              '</div>';
            }).join('')
          : '<div class="dash-empty-inline"><i data-lucide="clipboard-check" aria-hidden="true"></i><span>Belum ada survei aktif.</span></div>') +
      '</div>';

    var schoolsMonitorHtml = isSuper
      ? '<div class="card dash-card dash-monitor-card mt-16">' +
          '<div class="card-head dash-card-head">' +
            '<div><h3>Monitoring Sekolah &amp; Pengguna Se-Indonesia</h3><p class="text-xs text-muted" style="margin:2px 0 0">' + schools.length + ' sekolah terdaftar • status akun aktif dan pemantauan sesi ujian</p></div>' +
            '<button class="btn btn-sm btn-primary" data-goto="pengaturan">Kelola Pembeli / Guru</button>' +
          '</div>' +
          (schools.length
            ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Nama Sekolah</th><th>Kode Sekolah</th><th>Guru</th><th>Siswa</th><th>Akun Aktif</th><th>Aksi</th></tr></thead><tbody>' +
              schools.map(function (sk) {
                return '<tr>' +
                  '<td><b>' + esc(sk.nama_sekolah) + '</b></td>' +
                  '<td><code>' + esc(sk.id_sekolah) + '</code></td>' +
                  '<td>' + sk.jumlah_guru + '</td>' +
                  '<td><b>' + sk.jumlah_siswa + '</b></td>' +
                  '<td><span class="badge badge-ok">' + sk.akun_aktif + '/' + sk.total_akun + '</span></td>' +
                  '<td><button class="btn btn-sm" data-prok-sek="' + esc(sk.id_sekolah) + '">Pantau Sesi</button></td>' +
                '</tr>';
              }).join('') +
              '</tbody></table></div>'
            : '<div class="dash-empty-inline"><i data-lucide="building-2" aria-hidden="true"></i><span>Belum ada sekolah terdaftar. Tambahkan akun Guru di Pengaturan &rarr; Akun &amp; Keamanan.</span></div>') +
        '</div>'
      : '<div class="card dash-card dash-monitor-card mt-16">' +
          '<div class="card-head dash-card-head">' +
            '<div><h3>Aktivitas Ujian Siswa Sekolah Anda</h3><p class="text-xs text-muted" style="margin:2px 0 0">Daftar status pengerjaan siswa terbaru di sekolah Anda</p></div>' +
            '<button class="btn btn-sm btn-primary" data-goto="proktor">Buka Monitoring Penuh</button>' +
          '</div>' +
          (monPeserta.length
            ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Nama Siswa</th><th>Kelas</th><th>Paket</th><th>Status</th><th>Login Terakhir</th></tr></thead><tbody>' +
              monPeserta.slice(0, 6).map(function (m) {
                var stCls = m.status_sesi === 'Selesai' ? 'badge-ok' : (m.status_sesi === 'Sedang_Mengerjakan' ? 'badge-warn' : 'badge-draft');
                return '<tr><td><b>' + esc(m.nama_lengkap) + '</b></td><td>' + esc(m.kelas_rombel || '-') + '</td><td>' + esc(m.nama_paket || '-') + '</td><td><span class="badge ' + stCls + '">' + esc((m.status_sesi || '-').replace('_', ' ')) + '</span></td><td>' + esc(fmtShortTime(m.last_login || m.waktu_mulai)) + '</td></tr>';
              }).join('') +
              '</tbody></table></div>'
            : '<div class="dash-empty-inline"><i data-lucide="monitor" aria-hidden="true"></i><span>Belum ada sesi ujian siswa yang berjalan di sekolah Anda.</span></div>') +
        '</div>';

    var chartMode = state.subTab.dashChart || 'paket';
    if (!isSuper && chartMode === 'sekolah') chartMode = 'paket';

    var kpiGridHtml =
      '<div class="kpi-grid dash-kpi-grid">' +
        (isGuru
          ? '<div class="kpi-card kpi-blue kpi-clickable" data-kpi-go="paket_ujian" tabindex="0" role="button"><div class="kpi-icon"><i data-lucide="book-open"></i></div><div class="kpi-body"><div class="kpi-val">' + pakets.length + '</div><div class="kpi-lbl">Paket Ujian TKA</div><div class="kpi-sub">' + biPaketCount + ' B. Indonesia • ' + mtkPaketCount + ' Matematika</div></div><span class="kpi-go-arrow"><i data-lucide="chevron-right"></i></span></div>'
          : '<div class="kpi-card kpi-blue kpi-clickable" data-kpi-go="paket_ujian" tabindex="0" role="button"><div class="kpi-icon"><i data-lucide="book-open"></i></div><div class="kpi-body"><div class="kpi-val">' + esc(totalSoal) + '</div><div class="kpi-lbl">Soal Bank TKA</div><div class="kpi-sub">' + biSoalCount + ' B. Indonesia • ' + mtkSoalCount + ' Matematika</div></div><span class="kpi-go-arrow"><i data-lucide="chevron-right"></i></span></div>') +
        '<div class="kpi-card kpi-green kpi-clickable" data-kpi-go="paket_ujian" tabindex="0" role="button"><div class="kpi-icon"><i data-lucide="clipboard-list"></i></div><div class="kpi-body"><div class="kpi-val">' + activePakets + '</div><div class="kpi-lbl">' + (isGuru ? 'Paket Aktif Sekolah' : 'Paket Ujian Aktif') + '</div><div class="kpi-sub">Total ' + pakets.length + ' paket • ' + activeSurveis + ' survei aktif</div></div><span class="kpi-go-arrow"><i data-lucide="chevron-right"></i></span></div>' +
        (isSuper
          ? '<div class="kpi-card kpi-amber kpi-clickable" data-kpi-go="pengaturan" data-kpi-tab="akun" tabindex="0" role="button"><div class="kpi-icon"><i data-lucide="building-2"></i></div><div class="kpi-body"><div class="kpi-val">' + schools.length + '</div><div class="kpi-lbl">Sekolah Pembeli</div><div class="kpi-sub">' + guruCount + ' Guru • ' + siswaAktifCount + ' Siswa aktif</div></div><span class="kpi-go-arrow"><i data-lucide="chevron-right"></i></span></div>'
          : '<div class="kpi-card kpi-amber kpi-clickable" data-kpi-go="kelola_siswa" tabindex="0" role="button"><div class="kpi-icon"><i data-lucide="users"></i></div><div class="kpi-body"><div class="kpi-val">' + siswaSekCount + '</div><div class="kpi-lbl">Siswa Sekolah Anda</div><div class="kpi-sub">' + onlineCount + ' sedang ujian • ' + siswaAktifCount + ' aktif</div></div><span class="kpi-go-arrow"><i data-lucide="chevron-right"></i></span></div>') +
        '<div class="kpi-card kpi-purple kpi-clickable" data-kpi-go="laporan" tabindex="0" role="button"><div class="kpi-icon"><i data-lucide="award"></i></div><div class="kpi-body"><div class="kpi-val">' + esc(avg) + '</div><div class="kpi-lbl">Rata-rata Skor TKA</div><div class="kpi-sub">' + (hasil.length ? ('B. Indo: ' + avgBiTxt + ' • Mtk: ' + avgMtkTxt + ' (' + hasil.length + ' submit)') : 'Belum ada pengerjaan selesai') + '</div></div><span class="kpi-go-arrow"><i data-lucide="chevron-right"></i></span></div>' +
      '</div>';

    var chartCardHtml =
      '<div class="card dash-card">' +
        '<div class="card-head dash-card-head">' +
          '<div><h3>Progres &amp; Statistik TKA</h3><p class="text-xs text-muted" style="margin:2px 0 0">Ringkasan rata-rata skor dan jumlah pengumpulan ujian</p></div>' +
          '<div class="seg-pills">' +
            '<button type="button" class="seg-pill ' + (chartMode === 'paket' ? 'active' : '') + '" data-dash-cmode="paket">Per Paket</button>' +
            '<button type="button" class="seg-pill ' + (chartMode === 'mapel' ? 'active' : '') + '" data-dash-cmode="mapel">Per Mapel</button>' +
            (isSuper ? '<button type="button" class="seg-pill ' + (chartMode === 'sekolah' ? 'active' : '') + '" data-dash-cmode="sekolah">Per Sekolah</button>' : '') +
          '</div>' +
        '</div>' +
        '<div class="dash-stat-strip">' +
          '<div class="dash-stat-cell"><span>Total Submit</span><strong>' + hasil.length + '</strong></div>' +
          '<div class="dash-stat-cell"><span>Rata-rata</span><strong>' + esc(avg) + '</strong></div>' +
          '<div class="dash-stat-cell is-ok"><span>Tertinggi</span><strong>' + esc(maxScore) + '</strong></div>' +
          '<div class="dash-stat-cell"><span>B. Indo</span><strong>' + esc(avgBiTxt) + ' <small>(' + biHasil.length + ')</small></strong></div>' +
          '<div class="dash-stat-cell"><span>Matematika</span><strong>' + esc(avgMtkTxt) + ' <small>(' + mtkHasil.length + ')</small></strong></div>' +
        '</div>' +
        '<div class="dash-chart-stage">' +
          '<canvas id="dashChart"></canvas>' +
          (!hasil.length
            ? '<div class="chart-empty-overlay">' +
                '<div class="chart-empty-ico"><i data-lucide="bar-chart-3" style="width:24px;height:24px"></i></div>' +
                '<strong style="font-size:14.5px">Belum Ada Pengerjaan Ujian Selesai</strong>' +
                '<p class="text-sm text-muted" style="max-width:340px;margin:6px 0 14px">Grafik capaian rata-rata skor dan jumlah peserta per paket, per mapel, maupun per sekolah akan otomatis terbentuk setelah ada siswa mengumpulkan ujian.</p>' +
                '<div class="row" style="gap:8px;justify-content:center;flex-wrap:wrap">' +
                  '<button type="button" class="btn btn-sm btn-primary" data-goto="' + (isGuru ? 'paket_ujian' : 'proktor') + '">' + (isGuru ? 'Coba Simulasi Soal' : 'Pantau Ujian') + '</button>' +
                  '<button type="button" class="btn btn-sm" data-goto="laporan">Lihat Rekap Nilai</button>' +
                '</div>' +
              '</div>'
            : '') +
        '</div>' +
      '</div>';

    var scheduleCardHtml =
      '<div class="card dash-card">' +
        '<div class="card-head dash-card-head"><h3>' + (isGuru ? 'Jadwal, Token &amp; Survei' : 'Jadwal Ujian &amp; Survei Aktif') + '</h3>' +
          (isGuru
            ? '<div class="row" style="gap:6px"><button class="btn btn-sm btn-primary" data-goto="paket_ujian">Simulasi &amp; Token</button><button class="btn btn-sm" data-goto="kelola_siswa">Siswa</button></div>'
            : '<button class="btn btn-sm" data-goto="paket_ujian">Kelola Paket</button>') +
        '</div>' +
        jadwalCardItemsHtml +
        surveiDashHtml +
      '</div>';

    var annSummaryCardHtml =
      '<div class="card dash-card">' +
        '<div class="card-head dash-card-head"><h3>Pengumuman Sekolah</h3>' + (isSuper ? '<button class="btn btn-sm" id="btnDashManageAnn" type="button">+ Kelola</button>' : '') + '</div>' +
        '<div class="dash-ann-list">' + renderAnnCards(anns) + '</div>' +
      '</div>';

    c.innerHTML =
      '<div class="dash-pro">' +
        resetBannerHtml +
        quickActionsHtml +
        kpiGridHtml +
        '<div class="grid-dash dash-main-grid">' +
          chartCardHtml +
          '<div class="dash-col-stack">' + scheduleCardHtml + annSummaryCardHtml + '</div>' +
        '</div>' +
        schoolsMonitorHtml +
      '</div>';

    var rstBtn = document.getElementById('btnDashResetGo');
    if (rstBtn) {
      rstBtn.onclick = function () {
        if (isGuru) {
          state.activeRoute = 'kelola_siswa';
        } else {
          state.subTab.pengaturan = 'akun';
          state.activeRoute = 'pengaturan';
        }
        renderAppShell();
      };
    }

    var qaNewP = document.getElementById('qaNewPaket');
    if (qaNewP) qaNewP.onclick = function () {
      state.activeRoute = 'paket_ujian';
      renderAppShell();
      openCreatePaketModal(state.paketUI.mapelTab || 'Bahasa Indonesia');
    };
    var qaImpS = document.getElementById('qaImportSoal');
    if (qaImpS) qaImpS.onclick = function () {
      if (pakets.length) {
        var targetP = pakets.find(function (p) { return p.id_paket === state.paketUI.selectedId; }) || pakets[0];
        state.paketUI.mapelTab = targetP.mapel || 'Bahasa Indonesia';
        state.paketUI.selectedId = targetP.id_paket;
        state.paketUI.rightTab = 'soal';
        state.activeRoute = 'paket_ujian';
        renderAppShell();
        openBulkImportSoalModal(targetP);
      } else {
        state.activeRoute = 'paket_ujian';
        renderAppShell();
        toast('Buat paket ujian terlebih dahulu lalu klik Import Soal.', 'info');
        openCreatePaketModal('Bahasa Indonesia');
      }
    };
    var qaAddS = document.getElementById('qaAddSchool');
    if (qaAddS) qaAddS.onclick = function () {
      state.subTab.pengaturan = 'akun';
      state.activeRoute = 'pengaturan';
      renderAppShell();
    };
    var qaAnn = document.getElementById('qaAddAnn');
    if (qaAnn) qaAnn.onclick = function () {
      state.subTab.pengaturan = 'pengumuman';
      state.activeRoute = 'pengaturan';
      renderAppShell();
    };
    var mngAnnBtn = document.getElementById('btnDashManageAnn');
    if (mngAnnBtn) mngAnnBtn.onclick = function () {
      state.subTab.pengaturan = 'pengumuman';
      state.activeRoute = 'pengaturan';
      renderAppShell();
    };

    c.querySelectorAll('[data-kpi-go]').forEach(function (el) {
      var goKpi = function () {
        var route = el.getAttribute('data-kpi-go');
        var tab = el.getAttribute('data-kpi-tab');
        if (route === 'pengaturan' && tab) state.subTab.pengaturan = tab;
        state.activeRoute = route;
        renderAppShell();
      };
      el.onclick = goKpi;
      el.onkeydown = function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); goKpi(); }
      };
    });
    c.querySelectorAll('[data-open-pkt]').forEach(function (el) {
      el.onclick = function () {
        state.paketUI.mapelTab = el.getAttribute('data-open-mapel') || 'Bahasa Indonesia';
        state.paketUI.selectedId = el.getAttribute('data-open-pkt');
        state.paketUI.rightTab = 'soal';
        state.activeRoute = 'paket_ujian';
        renderAppShell();
      };
    });
    c.querySelectorAll('[data-dash-cmode]').forEach(function (btn) {
      btn.onclick = function () {
        state.subTab.dashChart = btn.getAttribute('data-dash-cmode');
        renderDashboard(c);
      };
    });
    c.querySelectorAll('[data-goto]').forEach(function (el) {
      el.onclick = function () { state.activeRoute = el.getAttribute('data-goto'); renderAppShell(); };
    });
    c.querySelectorAll('[data-prok-sek]').forEach(function (el) {
      el.onclick = function () {
        state.proktorFilterSekolah = el.getAttribute('data-prok-sek');
        state.activeRoute = 'proktor';
        renderAppShell();
      };
    });
    bindAnnCardClicks(c, anns);

    if (hasil.length) {
      renderDashboardChart(hasil, pakets, chartMode);
    }
    refreshIcons();
  }

  function wrapChartLabel(str, maxChars) {
    var words = String(str || '').trim().split(/\s+/);
    var lines = [];
    var cur = '';
    var limit = maxChars || 15;
    words.forEach(function (w) {
      if (!cur) { cur = w; }
      else if ((cur + ' ' + w).length <= limit) { cur += ' ' + w; }
      else { lines.push(cur); cur = w; }
    });
    if (cur) lines.push(cur);
    return lines.length > 1 ? lines : (lines[0] || '');
  }

  function renderDashboardChart(hasil, pakets, mode) {
    var canvas = document.getElementById('dashChart');
    if (!canvas || !window.Chart) return;
    if (state.chartInstances.dash) state.chartInstances.dash.destroy();

    var labels = [];
    var fullLabels = [];
    var avgData = [];
    var countData = [];
    var barColors = [];

    if (mode === 'sekolah') {
      var sekMap = {};
      hasil.forEach(function (r) {
        var name = String(r.nama_sekolah || r.id_sekolah || 'Pusat');
        if (!sekMap[name]) sekMap[name] = { sum: 0, cnt: 0 };
        sekMap[name].sum += Number(r.skor_akhir || 0);
        sekMap[name].cnt++;
      });
      Object.keys(sekMap).slice(0, 8).forEach(function (k, idx) {
        fullLabels.push(k);
        labels.push(wrapChartLabel(k, 16));
        avgData.push(Number((sekMap[k].sum / sekMap[k].cnt).toFixed(1)));
        countData.push(sekMap[k].cnt);
        barColors.push(idx % 2 === 0 ? '#2563EB' : '#10B981');
      });
    } else if (mode === 'paket') {
      var pktMap = {};
      hasil.forEach(function (r) {
        var key = String(r.id_paket || r.nama_paket || 'Paket');
        if (!pktMap[key]) pktMap[key] = { label: r.nama_paket || key, mapel: r.mapel, sum: 0, cnt: 0 };
        pktMap[key].sum += Number(r.skor_akhir || 0);
        pktMap[key].cnt++;
      });
      var pktList = (pakets || []).filter(function (p) { return pktMap[p.id_paket]; });
      if (!pktList.length) {
        Object.keys(pktMap).forEach(function (k) { pktList.push({ id_paket: k, nama_paket: pktMap[k].label, mapel: pktMap[k].mapel }); });
      }
      pktList.slice(0, 6).forEach(function (p) {
        var st = pktMap[p.id_paket] || { sum: 0, cnt: 0 };
        var nm = String(p.nama_paket || 'Paket');
        fullLabels.push(nm);
        labels.push(wrapChartLabel(nm, 16));
        avgData.push(st.cnt ? Number((st.sum / st.cnt).toFixed(1)) : 0);
        countData.push(st.cnt);
        barColors.push(p.mapel === 'Matematika' ? '#10B981' : '#2563EB');
      });
    } else {
      var bi = hasil.filter(function (r) { return r.mapel === 'Bahasa Indonesia'; }).map(function (r) { return Number(r.skor_akhir || 0); });
      var mtk = hasil.filter(function (r) { return r.mapel === 'Matematika'; }).map(function (r) { return Number(r.skor_akhir || 0); });
      fullLabels = ['Bahasa Indonesia', 'Matematika'];
      labels = ['Bahasa Indonesia', 'Matematika'];
      avgData = [
        bi.length ? Number((bi.reduce(function (a, b) { return a + b; }, 0) / bi.length).toFixed(1)) : 0,
        mtk.length ? Number((mtk.reduce(function (a, b) { return a + b; }, 0) / mtk.length).toFixed(1)) : 0
      ];
      countData = [bi.length, mtk.length];
      barColors = ['#2563EB', '#10B981'];
    }

    var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    var tickColor = isDark ? '#CBD5E1' : '#475569';
    var gridColor = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(148, 163, 184, 0.16)';
    var maxParticipants = Math.max.apply(null, [5].concat(countData));

    state.chartInstances.dash = new window.Chart(canvas, {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [
          {
            label: 'Rata-rata Skor (0–100)',
            data: avgData,
            yAxisID: 'y',
            backgroundColor: barColors,
            borderRadius: 8,
            maxBarThickness: 38
          },
          {
            label: 'Jumlah Peserta Submit',
            data: countData,
            yAxisID: 'y1',
            backgroundColor: isDark ? 'rgba(147, 197, 253, 0.72)' : '#93C5FD',
            borderRadius: 8,
            maxBarThickness: 38
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            position: 'top',
            labels: {
              color: tickColor,
              usePointStyle: true,
              pointStyle: 'rectRounded',
              padding: 12,
              font: { family: 'Inter, system-ui, sans-serif', size: 12, weight: '600' }
            }
          },
          tooltip: {
            padding: 10,
            cornerRadius: 10,
            callbacks: {
              title: function (items) {
                var i = items && items.length ? items[0].dataIndex : -1;
                return (i >= 0 && fullLabels[i]) ? fullLabels[i] : '';
              }
            }
          }
        },
        scales: {
          x: {
            ticks: {
              color: tickColor,
              maxRotation: 0,
              autoSkip: false,
              font: { family: 'Inter, system-ui, sans-serif', size: 11.5, weight: '600' }
            },
            grid: { display: false },
            border: { display: false }
          },
          y: {
            type: 'linear',
            position: 'left',
            beginAtZero: true,
            max: 100,
            ticks: { color: tickColor, font: { family: 'Inter, system-ui, sans-serif', size: 11 } },
            grid: { color: gridColor },
            border: { display: false },
            title: { display: true, text: 'Skor', color: tickColor, font: { family: 'Inter, system-ui, sans-serif', size: 11.5, weight: '600' } }
          },
          y1: {
            type: 'linear',
            position: 'right',
            beginAtZero: true,
            suggestedMax: Math.max(5, Math.ceil(maxParticipants * 1.25)),
            ticks: { color: tickColor, precision: 0, font: { family: 'Inter, system-ui, sans-serif', size: 11 } },
            grid: { drawOnChartArea: false },
            border: { display: false },
            title: { display: true, text: 'Peserta', color: tickColor, font: { family: 'Inter, system-ui, sans-serif', size: 11.5, weight: '600' } }
          }
        }
      }
    });
  }

  function parseAnnPubInfo(a) {
    var rawDate = a && a.tanggal_mulai ? String(a.tanggal_mulai).trim() : '';
    var mOnly = rawDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    var dt = mOnly
      ? new Date(Number(mOnly[1]), Number(mOnly[2]) - 1, Number(mOnly[3]), 0, 0, 0)
      : (rawDate ? new Date(rawDate) : null);
    if (dt && !isNaN(dt.getTime())) {
      var ageMs = Date.now() - dt.getTime();
      var recent = ageMs >= 0 && ageMs <= (7 * 86400000);
      var lbl = '';
      try {
        lbl = dt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
      } catch (e) {
        lbl = rawDate.slice(0, 10);
      }
      return { ts: dt.getTime(), label: lbl, isRecent: recent };
    }
    return { ts: 0, label: '', isRecent: false };
  }

  function sortAnnouncementsNewest(anns) {
    return (anns || []).map(function (item, idx) {
      return { item: item, idx: idx, ts: parseAnnPubInfo(item).ts };
    }).sort(function (a, b) {
      if (b.ts !== a.ts) return b.ts - a.ts;
      return b.idx - a.idx;
    }).map(function (x) { return x.item; });
  }

  function renderAnnCards(anns) {
    if (!anns.length) return '<p class="text-muted text-sm" style="margin:0">Belum ada pengumuman aktif.</p>';
    var sorted = sortAnnouncementsNewest(anns);
    return sorted.slice(0, 3).map(function (a) {
      var pub = parseAnnPubInfo(a);
      var cls = a.jenis === 'Pengingat_Survei' ? 'badge-purple' : (a.jenis === 'Jadwal_Ujian' ? 'badge-ok' : 'badge-info');
      return '<div class="ann-card ' + (pub.isRecent ? 'is-latest' : '') + '" data-ann-open="' + esc(a.id_notif || a.judul) + '" tabindex="0" role="button">' +
        '<div class="row between" style="gap:6px;margin-bottom:4px;flex-wrap:wrap">' +
          '<strong style="font-size:13.5px">' + esc(a.judul) + '</strong>' +
          '<div class="row" style="gap:4px">' +
            (pub.isRecent ? '<span class="badge badge-info" style="font-size:10.5px">Terbaru</span>' : '') +
            '<span class="badge ' + cls + '" style="font-size:10.5px">' + esc(String(a.jenis || 'Pengumuman').replace(/_/g, ' ')) + '</span>' +
          '</div>' +
        '</div>' +
        (pub.label ? '<div class="ann-meta-date" style="margin-bottom:5px"><i data-lucide="calendar" style="width:12px;height:12px"></i><span>' + esc(pub.label) + '</span></div>' : '') +
        '<div class="ann-excerpt">' + esc(a.isi_pesan) + '</div>' +
      '</div>';
    }).join('');
  }

  function bindAnnCardClicks(container, anns) {
    if (!container) return;
    container.querySelectorAll('[data-ann-open]').forEach(function (card) {
      var openAnn = function () {
        var key = card.getAttribute('data-ann-open');
        var item = (anns || []).find(function (x) { return String(x.id_notif || x.judul) === key; });
        if (!item) return;
        var pub = parseAnnPubInfo(item);
        var cls = item.jenis === 'Pengingat_Survei' ? 'badge-purple' : (item.jenis === 'Jadwal_Ujian' ? 'badge-ok' : 'badge-info');
        openModal(
          item.judul || 'Detail Pengumuman',
          '<div class="row mb-12" style="gap:8px;flex-wrap:wrap">' +
            '<span class="badge ' + cls + '">' + esc(String(item.jenis || 'Pengumuman').replace(/_/g, ' ')) + '</span>' +
            (pub.isRecent ? '<span class="badge badge-info">Terbaru</span>' : '') +
            (pub.label ? '<span class="text-sm text-muted">Dipublikasikan: ' + esc(pub.label) + '</span>' : '') +
          '</div>' +
          '<div style="line-height:1.65;white-space:pre-line">' + esc(item.isi_pesan) + '</div>',
          '<button type="button" class="btn" onclick="document.getElementById(\'modalCloseBtn\').click()">Tutup</button>',
          false
        );
      };
      card.onclick = openAnn;
      card.onkeydown = function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openAnn(); }
      };
    });
  }

  function renderQuickStudentCards(pakets, surveis) {
    var isDemoStu = !!(state.boot && state.boot.user && state.boot.user.is_demo);
    var eligibleSurveys = (surveis || []).filter(function (sv) { return isDemoStu || sv.boleh_mengisi !== false; });
    if (!pakets.length && !eligibleSurveys.length) {
      return '<div class="empty-state"><p>' + (isDemoStu ? 'Belum ada paket sampel demo yang diaktifkan untuk diuji coba.' : 'Belum ada ujian atau survei aktif untuk Anda.') + '</p></div>';
    }
    var examRows = pakets.map(function (p) {
      var st = p.status_sesi_siswa || 'Belum_Mulai';
      var tries = Number(p.jumlah_percobaan || 0);
      var btnHtml = '';
      if (isDemoStu) {
        btnHtml = '<button class="btn btn-primary btn-sm" data-start-exam="' + esc(p.id_paket) + '">Mulai Uji Coba</button>';
      } else if (st === 'Sedang_Mengerjakan') {
        btnHtml = '<button class="btn btn-primary btn-sm" data-start-exam="' + esc(p.id_paket) + '">Lanjutkan</button>';
      } else if (st === 'Selesai' && p.izinkan_ulang !== false) {
        btnHtml = '<div class="row" style="gap:6px"><span class="badge badge-ok">Selesai' + (tries ? ' (' + tries + 'x)' : '') + '</span><button class="btn btn-sm" data-start-exam="' + esc(p.id_paket) + '">Kerjakan Ulang</button></div>';
      } else if (st === 'Selesai') {
        btnHtml = '<span class="badge badge-ok">Selesai' + (tries ? ' (' + tries + 'x)' : '') + '</span>';
      } else {
        btnHtml = '<button class="btn btn-primary btn-sm" data-start-exam="' + esc(p.id_paket) + '">Kerjakan</button>';
      }
      return '<div class="dash-list-row">' +
        '<div style="min-width:0;flex:1"><strong>' + esc(p.nama_paket) + '</strong><div class="text-sm text-muted">' + esc(p.mapel) + ' • ' + p.jumlah_soal + ' soal • ' + p.durasi_menit + ' mnt' + (isDemoStu ? ' • Mode Demo (Non-DB)' : (p.wajib_token === false ? ' • Tanpa Token' : '')) + '</div></div>' +
        btnHtml +
      '</div>';
    }).join('');
    var surveyRows = eligibleSurveys.map(function (sv) {
      var isDone = !isDemoStu && sv.status_respon_saya === 'Selesai';
      var qCnt = Number(sv.jumlah_pertanyaan || 0);
      var svKind = /karakter/i.test(sv.judul_survei) ? 'Survei Karakter CBT' : 'Sulingjar CBT';
      var svActionHtml = isDemoStu
        ? '<button type="button" class="btn btn-primary btn-sm" data-sv-trial-run="' + esc(sv.id_survei) + '"' + (qCnt ? '' : ' disabled') + '>' + (qCnt ? 'Mulai Uji Coba' : 'Belum Ada Butir') + '</button>'
        : (isDone ? '<span class="badge badge-ok">Selesai</span>' : '<button class="btn btn-primary btn-sm" data-start-survey="' + esc(sv.id_survei) + '">' + (sv.progres_saya > 0 ? 'Lanjutkan' : 'Mulai Survei') + '</button>');
      return '<div class="dash-list-row">' +
        '<div style="min-width:0;flex:1"><strong>' + esc(sv.judul_survei) + '</strong><div class="text-sm text-muted">' + svKind + ' • ' + qCnt + ' butir • ' + (sv.durasi_menit || 45) + ' mnt • ' + (isDemoStu ? 'Mode Demo (Non-DB)' : ('Progres ' + sv.progres_saya + '%')) + '</div></div>' +
        svActionHtml +
      '</div>';
    }).join('');
    return (pakets.length
      ? '<div class="dash-section-box dash-section-exam"><div class="dash-section-head"><span class="text-sm" style="font-weight:700">Paket Ujian TKA</span><span class="badge ' + (isDemoStu ? 'badge-warn' : 'badge-info') + '" style="font-size:10.5px">' + pakets.length + ' Paket' + (isDemoStu ? ' • Demo' : '') + '</span></div>' + examRows + '</div>'
      : '') +
      (eligibleSurveys.length
        ? '<div class="dash-section-box dash-section-survei"><div class="dash-section-head"><span class="text-sm" style="font-weight:700">Survei Lingkungan &amp; Karakter</span><span class="badge ' + (isDemoStu ? 'badge-warn' : 'badge-purple') + '" style="font-size:10.5px">' + eligibleSurveys.length + ' Survei' + (isDemoStu ? ' • Demo' : '') + '</span></div>' + surveyRows + '</div>'
        : '');
  }

  function bindStudentQuickActions(c) {
    if (!c) return;
    c.querySelectorAll('[data-start-exam]').forEach(function (btn) {
      btn.onclick = function () { promptStartExam(btn.getAttribute('data-start-exam'), btn); };
    });
    c.querySelectorAll('[data-start-survey]').forEach(function (btn) {
      btn.onclick = function () { promptStartSurvey(btn.getAttribute('data-start-survey')); };
    });
    c.querySelectorAll('[data-sv-trial-run]').forEach(function (btn) {
      btn.onclick = function () {
        startSurveyTrialById((state.boot && state.boot.surveis) || [], btn.getAttribute('data-sv-trial-run'), btn, 'Menyiapkan uji coba...');
      };
    });
  }

  // ============================================
  // HALAMAN 3: PAKET & SOAL UJIAN TERPADU (OPSI 3 — GAYA GOOGLE FORM / QUIZIZZ)
  // ============================================
  function renderZoomableImg(src, imgCls, label, wrapMarginCls) {
    if (!src) return '';
    return '<div class="' + (wrapMarginCls || 'mb-12') + '">' +
      '<div class="soal-img-frame">' +
        '<img src="' + esc(src) + '" class="' + esc(imgCls || 'soal-img-admin') + '" loading="lazy" data-zoom-s="' + esc(src) + '" data-zoom-lbl="' + esc(label || 'Gambar Soal') + '" alt="' + esc(label || 'Gambar Soal') + '">' +
        '<div class="soal-img-actions">' +
          '<button type="button" class="btn btn-sm" style="height:26px;font-size:11px;padding:0 10px" data-zoom-s="' + esc(src) + '" data-zoom-lbl="' + esc(label || 'Gambar Soal') + '">🔍 Perbesar</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function bindZoomImgs(containerEl) {
    if (!containerEl) return;
    containerEl.querySelectorAll('[data-zoom-s]').forEach(function (el) {
      el.onclick = function (ev) {
        if (ev && ev.stopPropagation) ev.stopPropagation();
        openImageLightbox(el.getAttribute('data-zoom-s'), el.getAttribute('data-zoom-lbl') || 'Gambar Soal');
      };
    });
  }

  function openImageLightbox(src, title) {
    if (!src) return;
    closeImageLightbox();
    var lbRoot = document.getElementById('lightboxRoot');
    if (!lbRoot) {
      lbRoot = document.createElement('div');
      lbRoot.id = 'lightboxRoot';
      document.body.appendChild(lbRoot);
    }
    var zoomMode = 'fit';

    function onLbKey(ev) {
      if (ev.key === 'Escape') closeImageLightbox();
    }
    activeLightboxCleanup = function () {
      document.removeEventListener('keydown', onLbKey);
      if (lbRoot) lbRoot.innerHTML = '';
    };
    function closeLb() {
      closeImageLightbox();
    }

    lbRoot.innerHTML =
      '<div class="lightbox-backdrop" id="lbBackdrop">' +
        '<div class="lightbox-box" role="dialog" aria-modal="true">' +
          '<div class="modal-head">' +
            '<h3>' + esc(title || 'Pratinjau Gambar Soal') + '</h3>' +
            '<div class="row" style="gap:8px">' +
              '<div class="seg-pills">' +
                '<button type="button" class="seg-pill active" data-lb-zoom="fit">Fit Layar</button>' +
                '<button type="button" class="seg-pill" data-lb-zoom="150">150%</button>' +
                '<button type="button" class="seg-pill" data-lb-zoom="200">200%</button>' +
              '</div>' +
              '<button class="icon-btn" id="lbCloseBtn" type="button" title="Tutup"><i data-lucide="x"></i></button>' +
            '</div>' +
          '</div>' +
          '<div class="modal-body">' +
            '<div class="lightbox-stage">' +
              '<img id="lbZoomImg" src="' + esc(src) + '" class="zoom-fit" alt="Gambar Soal">' +
              '<div id="lbImgErr" class="hidden text-sm text-muted mt-12">Gambar tidak dapat dimuat otomatis. Pastikan akses gambar Google Drive bersifat publik atau coba muat ulang.</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    var imgEl = document.getElementById('lbZoomImg');
    if (imgEl) {
      imgEl.onerror = function () {
        var er = document.getElementById('lbImgErr');
        if (er) er.classList.remove('hidden');
      };
    }
    lbRoot.querySelectorAll('[data-lb-zoom]').forEach(function (btn) {
      btn.onclick = function () {
        zoomMode = btn.getAttribute('data-lb-zoom');
        if (imgEl) imgEl.className = 'zoom-' + zoomMode;
        lbRoot.querySelectorAll('[data-lb-zoom]').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
      };
    });
    var lbClose = document.getElementById('lbCloseBtn');
    if (lbClose) lbClose.onclick = closeLb;
    var lbBackdrop = document.getElementById('lbBackdrop');
    if (lbBackdrop) {
      lbBackdrop.onclick = function (ev) {
        if (ev.target && ev.target.id === 'lbBackdrop') closeLb();
      };
    }
    document.addEventListener('keydown', onLbKey);
    refreshIcons();
  }

  function openDownloadPaketSoalModal(paket, soalList) {
    if (!soalList || !soalList.length) {
      toast('Paket ini belum memiliki soal untuk diunduh.', 'warn');
      return;
    }
    var user = (state.boot && state.boot.user) || {};
    var schoolLabel = (user.nama_sekolah && user.id_sekolah !== 'PUSAT') ? user.nama_sekolah : (getSettings().identitas_sekolah || 'Sekolah Dasar');
    openModal(
      'Unduh Soal — ' + paket.nama_paket,
      '<div class="badge badge-info mb-16" style="padding:10px 14px;border-radius:10px;white-space:normal;display:flex">' +
        'Unduh naskah <b>' + esc(paket.nama_paket) + '</b> (' + soalList.length + ' butir • ' + esc(paket.mapel) + ') untuk latihan maupun pembahasan di kelas.' +
      '</div>' +
      '<label class="mb-16" style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13.5px;font-weight:600">' +
        '<input type="checkbox" id="dlSoalIncludeKey" checked> Sertakan Kunci Jawaban &amp; Pembahasan (halaman terpisah)' +
      '</label>' +
      '<div class="stack" style="gap:10px">' +
        '<button type="button" class="btn btn-primary" id="btnPrintPaketPdfNow" style="justify-content:flex-start;padding:14px 16px;height:auto;text-align:left">' +
          '<i data-lucide="printer"></i>' +
          '<div><div><b>Cetak / Simpan PDF Naskah Soal (Disarankan untuk Soal Bergambar)</b></div><div class="text-xs" style="opacity:0.9;font-weight:400">Menampilkan seluruh gambar soal &amp; opsi A–D secara utuh, siap cetak atau Save as PDF.</div></div>' +
        '</button>' +
        '<button type="button" class="btn" id="btnDlPaketDocxNow" style="justify-content:flex-start;padding:14px 16px;height:auto;text-align:left">' +
          '<i data-lucide="file-text"></i>' +
          '<div><div><b>Unduh File Word (.docx) Siap Edit</b></div><div class="text-xs text-muted" style="font-weight:400">Cocok bila ingin mengedit font, menambah kop sekolah, atau memilih soal pembahasan.</div></div>' +
        '</button>' +
      '</div>',
      '<button type="button" class="btn" onclick="document.getElementById(\'modalCloseBtn\').click()">Tutup</button>',
      false
    );

    document.getElementById('btnPrintPaketPdfNow').onclick = function () {
      var inc = !!document.getElementById('dlSoalIncludeKey').checked;
      var opened = ReportExporter.openPrintPaketSoal(paket, soalList, { includeKey: inc, schoolName: schoolLabel });
      if (!opened) toast('Pop-up diblokir browser. Izinkan pop-up untuk cetak/PDF, atau gunakan Unduh Word (.docx).', 'warn');
    };
    document.getElementById('btnDlPaketDocxNow').onclick = async function () {
      var inc = !!document.getElementById('dlSoalIncludeKey').checked;
      var btn = document.getElementById('btnDlPaketDocxNow');
      btn.disabled = true;
      try {
        await ReportExporter.exportPaketSoalDocx(paket, soalList, { includeKey: inc, schoolName: schoolLabel });
        toast('File Word (.docx) naskah soal berhasil diunduh.');
      } catch (err) {
        toast((err && err.message) || 'Gagal membuat file Word.', 'err');
      }
      btn.disabled = false;
    };
  }

  function parseTkaKategoriMeta(qOrKunci, explicitPair) {
    if (Array.isArray(explicitPair) && explicitPair.length >= 2) {
      var l1 = String(explicitPair[0] || 'Benar');
      var l2 = String(explicitPair[1] || 'Salah');
      var isS = /sesuai/i.test(l1);
      return {
        label1: l1,
        label2: l2,
        val1: isS ? 'Sesuai' : 'B',
        val2: isS ? 'Tidak Sesuai' : 'S',
        useSesuai: isS
      };
    }
    var rawK = (qOrKunci && typeof qOrKunci === 'object') ? (qOrKunci.kunci_jawaban || '') : String(qOrKunci || '');
    var useSesuai = /(SESUAI|TIDAK|\bTS\b)/i.test(String(rawK));
    return {
      label1: useSesuai ? 'Sesuai' : 'Benar',
      label2: useSesuai ? 'Tidak Sesuai' : 'Salah',
      val1: useSesuai ? 'Sesuai' : 'B',
      val2: useSesuai ? 'Tidak Sesuai' : 'S',
      useSesuai: useSesuai
    };
  }

  function normalizeTkaKategoriPick(rawVal, useSesuai) {
    var up = String(rawVal || '').trim().toUpperCase().replace(/\s+/g, ' ');
    if (!up) return '';
    if (useSesuai) {
      if (up.indexOf('TIDAK') > -1 || up === 'TS' || up === 'T' || up === '0') return 'Tidak Sesuai';
      if (up.indexOf('SESUAI') > -1 || up === 'S' || up === '1' || up === 'YA') return 'Sesuai';
      return String(rawVal).trim();
    }
    if (up === 'B' || up === 'BENAR' || up === 'TRUE' || up === '1' || up === 'YA') return 'B';
    if (up === 'S' || up === 'SALAH' || up === 'FALSE' || up === '0' || up === 'TIDAK') return 'S';
    return up;
  }

  function getTkaTypeMeta(tipe, qObj) {
    var t = String(tipe || 'PG');
    if (t === 'PGK_Kategori') {
      var km = parseTkaKategoriMeta(qObj, qObj && qObj.kategori_opsi);
      return {
        badge: 'PGK Kategori',
        hint: 'Tentukan "' + km.label1 + '" atau "' + km.label2 + '" untuk setiap pernyataan di bawah ini.'
      };
    }
    if (t === 'PG_Kompleks') {
      return {
        badge: 'PG Kompleks (MCMA)',
        hint: 'Pilih lebih dari 1 jawaban yang benar (dapat mencentang beberapa pilihan).'
      };
    }
    if (t === 'Benar_Salah') {
      return {
        badge: 'Benar / Salah',
        hint: 'Pilih Benar atau Salah untuk pernyataan berikut.'
      };
    }
    if (t === 'Isian_Singkat') {
      return {
        badge: 'Isian Singkat',
        hint: 'Ketik jawaban singkat Anda pada kolom di bawah.'
      };
    }
    return {
      badge: 'Pilihan Ganda',
      hint: 'Pilih 1 jawaban yang paling tepat.'
    };
  }

  function splitStimulusAndQuestion(q) {
    var imgUrl = String((q && q.url_gambar_drive) || '').trim();
    var rawTxt = String((q && q.pertanyaan_html) || '').trim();
    var normTxt = rawTxt.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    var paras = normTxt.split(/\n{2,}/).map(function (p) { return p.trim(); }).filter(Boolean);
    if (paras.length < 2 && normTxt.length >= 220) {
      var lineParas = normTxt.split(/\n/).map(function (p) { return p.trim(); }).filter(Boolean);
      if (lineParas.length >= 2) paras = lineParas;
    }
    if (imgUrl) {
      if (paras.length >= 2 && normTxt.length >= 180) {
        return {
          useSplit: true,
          imgUrl: imgUrl,
          stimulusHtml: paras.slice(0, -1).join('\n\n'),
          questionHtml: paras[paras.length - 1]
        };
      }
      return {
        useSplit: true,
        imgUrl: imgUrl,
        stimulusHtml: '',
        questionHtml: normTxt
      };
    }
    if (paras.length >= 2 && normTxt.length >= 220) {
      return {
        useSplit: true,
        imgUrl: '',
        stimulusHtml: paras.slice(0, -1).join('\n\n'),
        questionHtml: paras[paras.length - 1]
      };
    }
    return {
      useSplit: false,
      imgUrl: '',
      stimulusHtml: '',
      questionHtml: normTxt
    };
  }

  function getTkaStatementsList(q) {
    if (Array.isArray(q && q.opsi)) {
      return q.opsi.map(function (o) {
        return { k: o.kode, v: o.teks || '', img: o.gambar || '' };
      });
    }
    return [
      { k: 'A', v: (q && q.opsi_a) || '', img: (q && q.gambar_opsi_a) || '' },
      { k: 'B', v: (q && q.opsi_b) || '', img: (q && q.gambar_opsi_b) || '' },
      { k: 'C', v: (q && q.opsi_c) || '', img: (q && q.gambar_opsi_c) || '' },
      { k: 'D', v: (q && q.opsi_d) || '', img: (q && q.gambar_opsi_d) || '' }
    ].filter(function (o) { return String(o.v || '').trim() !== '' || String(o.img || '').trim() !== ''; });
  }

  function renderPgkKategoriTableHtml(q, opts) {
    var o = opts || {};
    var km = parseTkaKategoriMeta(q, q && q.kategori_opsi);
    var stmts = getTkaStatementsList(q);
    var kTokens = o.showKey
      ? String((q && q.kunci_jawaban) || '').split(/[,;|]+/).map(function (x) { return normalizeTkaKategoriPick(x, km.useSesuai); })
      : [];
    var curMap = (o.curAns && typeof o.curAns === 'object' && !Array.isArray(o.curAns)) ? o.curAns : {};
    var fontSt = o.fontSize ? ('font-size:' + Math.max(13, o.fontSize - 1) + 'px') : '';

    return '<div class="pgk-kat-wrap">' +
      '<table class="pgk-kat-table" style="' + fontSt + '">' +
        '<thead><tr>' +
          '<th style="width:42px;text-align:center">No</th>' +
          '<th>Pernyataan</th>' +
          '<th class="is-col-choice">' + esc(km.label1) + '</th>' +
          '<th class="is-col-choice">' + esc(km.label2) + '</th>' +
        '</tr></thead>' +
        '<tbody>' +
          stmts.map(function (st, si) {
            var selVal = o.interactive
              ? normalizeTkaKategoriPick(curMap[st.k], km.useSesuai)
              : (o.showKey ? (kTokens[si] || '') : '');
            var is1 = (selVal === km.val1);
            var is2 = (selVal === km.val2);
            var disAttr = (!o.interactive || o.disabled) ? ' disabled' : '';
            var dAttr1 = o.interactive ? (' data-kat-row="' + esc(st.k) + '" data-kat-val="' + esc(km.val1) + '"') : '';
            var dAttr2 = o.interactive ? (' data-kat-row="' + esc(st.k) + '" data-kat-val="' + esc(km.val2) + '"') : '';
            return '<tr>' +
              '<td style="text-align:center;font-weight:700">' + (si + 1) + '</td>' +
              '<td>' +
                (st.v ? '<div>' + esc(st.v) + '</div>' : '') +
                (st.img ? '<div style="margin-top:6px"><img src="' + esc(st.img) + '" class="opsi-mini-img" alt="Pernyataan ' + (si + 1) + '"></div>' : '') +
              '</td>' +
              '<td class="pgk-kat-cell-choice">' +
                '<button type="button" class="pgk-kat-btn ' + (is1 ? 'selected' : '') + '"' + dAttr1 + disAttr + '>' +
                  (is1 ? '✓ ' : '') + esc(km.label1) +
                '</button>' +
              '</td>' +
              '<td class="pgk-kat-cell-choice">' +
                '<button type="button" class="pgk-kat-btn ' + (is2 ? 'selected' : '') + '"' + dAttr2 + disAttr + '>' +
                  (is2 ? '✓ ' : '') + esc(km.label2) +
                '</button>' +
              '</td>' +
            '</tr>';
          }).join('') +
        '</tbody>' +
      '</table>' +
    '</div>';
  }

  function renderPgOrMcmaOptionsHtml(q, opts) {
    var o = opts || {};
    var isMcma = (q && q.tipe_soal === 'PG_Kompleks');
    var ops = getTkaStatementsList(q);
    var kunciArr = o.showKey ? String((q && q.kunci_jawaban) || '').toUpperCase().split(/[,;\s]+/).filter(Boolean) : [];
    var fontSz = o.fontSize || 15;
    var qNo = o.qNo || 1;
    var zoomAttr = o.isExam ? 'data-zoom-examimg' : 'data-zoom-s';

    return ops.map(function (op) {
      var selected = false;
      if (o.interactive) {
        selected = isMcma
          ? (Array.isArray(o.curAns) && o.curAns.indexOf(op.k) > -1)
          : (String(o.curAns || '') === op.k);
      } else if (o.showKey) {
        selected = kunciArr.indexOf(op.k) > -1;
      }
      var clickAttr = o.interactive ? (' data-opt="' + esc(op.k) + '"') : '';
      var cursSt = o.interactive ? '' : 'cursor:default';
      return '<div class="option-card ' + (isMcma ? 'is-mcma ' : '') + (selected ? 'selected' : '') + '"' + clickAttr + ' style="' + cursSt + '">' +
        '<div class="opt-shape" aria-hidden="true">' +
          (isMcma ? '<i data-lucide="check"></i>' : '<span class="opt-shape-dot"></span>') +
        '</div>' +
        '<div class="option-key">' + esc(op.k) + '</div>' +
        '<div style="flex:1;min-width:0">' +
          (op.v ? '<div style="font-size:' + fontSz + 'px">' + esc(op.v) + (!o.interactive && selected ? ' <span class="badge badge-ok" style="margin-left:6px">Kunci ✓</span>' : '') + '</div>' : (!o.interactive && selected ? '<span class="badge badge-ok mb-12">Kunci ✓</span>' : '')) +
          (op.img ? '<div style="' + (op.v ? 'margin-top:8px' : '') + '"><img src="' + esc(op.img) + '" class="option-img" loading="lazy" ' + zoomAttr + '="' + esc(op.img) + '" data-zoom-lbl="Opsi ' + esc(op.k) + ' (Soal No. ' + qNo + ')" alt="Opsi ' + esc(op.k) + '"><button type="button" class="btn btn-sm" ' + zoomAttr + '="' + esc(op.img) + '" data-zoom-lbl="Opsi ' + esc(op.k) + ' (Soal No. ' + qNo + ')" style="margin-top:6px;height:26px;font-size:11px">🔍 Perbesar</button></div>' : '') +
        '</div>' +
      '</div>';
    }).join('');
  }

  function openPaketPreviewModal(paket, pktSoal) {
    if (!pktSoal || !pktSoal.length) {
      toast('Paket ini belum memiliki soal untuk dipratinjau.', 'info');
      return;
    }
    var pvIdx = 0;
    var showKey = true;

    function drawPvBody() {
      var q = pktSoal[pvIdx];
      var dev = state.paketUI.previewDevice || 'desktop';
      var tMeta = getTkaTypeMeta(q.tipe_soal, q);
      var split = splitStimulusAndQuestion(q);

      var navNumsHtml =
        '<div class="row mb-12" style="gap:5px;flex-wrap:wrap">' +
          pktSoal.map(function (item, i) {
            return '<button type="button" class="btn btn-sm ' + (i === pvIdx ? 'btn-primary' : '') + '" data-pv-idx="' + i + '" style="min-width:34px;height:30px;padding:0 8px">' + (i + 1) + '</button>';
          }).join('') +
        '</div>';

      var opsHtml = '';
      if (q.tipe_soal === 'Isian_Singkat') {
        opsHtml = showKey
          ? '<div class="mt-12"><span class="badge badge-ok">Kunci Isian: ' + esc(q.kunci_jawaban) + '</span></div>'
          : '<div class="field mt-12"><label>Kolom Jawaban Siswa:</label><input class="input" disabled placeholder="Ketik jawaban singkat..."></div>';
      } else if (q.tipe_soal === 'PGK_Kategori') {
        opsHtml = renderPgkKategoriTableHtml(q, { interactive: false, showKey: showKey, fontSize: 14 });
      } else {
        opsHtml = renderPgOrMcmaOptionsHtml(q, { interactive: false, showKey: showKey, fontSize: 15, qNo: pvIdx + 1 });
      }

      var cardMainHtml = split.useSplit
        ? '<div class="exam-split-grid">' +
            '<div class="exam-stim-pane">' +
              '<div class="exam-stim-head"><i data-lucide="book-open-text"></i> Stimulus / Bacaan Soal</div>' +
              renderZoomableImg(split.imgUrl, 'soal-img-exam', 'Gambar Soal No. ' + (pvIdx + 1), split.stimulusHtml ? 'mb-12' : '') +
              (split.stimulusHtml ? '<div class="soal-text-body" style="font-size:14.5px">' + formatSoalText(split.stimulusHtml) + '</div>' : '') +
            '</div>' +
            '<div class="exam-q-pane">' +
              '<div class="tka-type-hint"><i data-lucide="info"></i><span>' + esc(tMeta.hint) + '</span></div>' +
              (split.questionHtml ? '<div class="soal-text-body" style="font-size:15px;margin-bottom:14px">' + formatSoalText(split.questionHtml) + '</div>' : '') +
              '<div>' + opsHtml + '</div>' +
            '</div>' +
          '</div>'
        : renderZoomableImg(q.url_gambar_drive, 'soal-img-exam', 'Gambar Soal No. ' + (pvIdx + 1), 'mb-16') +
          '<div class="tka-type-hint"><i data-lucide="info"></i><span>' + esc(tMeta.hint) + '</span></div>' +
          '<div class="soal-text-body" style="font-size:15px;margin-bottom:16px">' + formatSoalText(q.pertanyaan_html) + '</div>' +
          '<div>' + opsHtml + '</div>';

      var bodyEl = document.getElementById('modalBody');
      if (!bodyEl) return;
      bodyEl.innerHTML =
        '<div class="row between mb-12" style="gap:8px;flex-wrap:wrap">' +
          '<div class="row" style="gap:8px;flex-wrap:wrap">' +
            '<div class="seg-pills">' +
              '<button type="button" class="seg-pill ' + (dev === 'desktop' ? 'active' : '') + '" data-pv-dev="desktop">🖥️ Desktop</button>' +
              '<button type="button" class="seg-pill ' + (dev === 'phone' ? 'active' : '') + '" data-pv-dev="phone">📱 Simulasi HP</button>' +
            '</div>' +
            '<label class="text-sm" style="display:inline-flex;align-items:center;gap:5px;cursor:pointer"><input type="checkbox" id="pvShowKeyChk" ' + (showKey ? 'checked' : '') + '> Kunci &amp; Pembahasan</label>' +
          '</div>' +
          '<button type="button" class="btn btn-sm btn-navy" id="pvEditCurBtn"><i data-lucide="pencil"></i> Edit Soal Ini</button>' +
        '</div>' +
        navNumsHtml +
        '<div id="pvViewport" class="' + (dev === 'phone' ? 'preview-phone-shell' : '') + '">' +
          '<div class="card">' +
            '<div class="row between mb-12">' +
              '<strong>Soal No. ' + (pvIdx + 1) + ' <span class="text-sm text-muted">dari ' + pktSoal.length + '</span></strong>' +
              '<span class="badge badge-info">' + esc(tMeta.badge) + '</span>' +
            '</div>' +
            cardMainHtml +
            (showKey && q.pembahasan ? '<div class="text-sm text-muted mt-12" style="padding:10px 12px;border-radius:10px;background:var(--bg-subtle)"><b>Pembahasan:</b> ' + esc(q.pembahasan) + '</div>' : '') +
            '<div class="row between mt-12" style="padding-top:14px;border-top:1px solid var(--border-color)">' +
              '<button type="button" class="btn btn-sm" id="pvPrevBtn" ' + (pvIdx === 0 ? 'disabled' : '') + '>← Sebelumnya</button>' +
              '<button type="button" class="btn btn-sm btn-primary" id="pvNextBtn" ' + (pvIdx >= pktSoal.length - 1 ? 'disabled' : '') + '>Selanjutnya →</button>' +
            '</div>' +
          '</div>' +
        '</div>';

      bindZoomImgs(bodyEl);
      bodyEl.querySelectorAll('[data-pv-dev]').forEach(function (btn) {
        btn.onclick = function () {
          state.paketUI.previewDevice = btn.getAttribute('data-pv-dev');
          drawPvBody();
        };
      });
      bodyEl.querySelectorAll('[data-pv-idx]').forEach(function (btn) {
        btn.onclick = function () {
          pvIdx = Number(btn.getAttribute('data-pv-idx'));
          drawPvBody();
        };
      });
      var keyChk = document.getElementById('pvShowKeyChk');
      if (keyChk) keyChk.onchange = function () { showKey = keyChk.checked; drawPvBody(); };
      var pBtn = document.getElementById('pvPrevBtn');
      if (pBtn) pBtn.onclick = function () { if (pvIdx > 0) { pvIdx--; drawPvBody(); } };
      var nBtn = document.getElementById('pvNextBtn');
      if (nBtn) nBtn.onclick = function () { if (pvIdx < pktSoal.length - 1) { pvIdx++; drawPvBody(); } };
      var edBtn = document.getElementById('pvEditCurBtn');
      if (edBtn) edBtn.onclick = function () { openSoalEditorModal(q, paket); };
      refreshIcons();
    }

    openModal('Pratinjau Layar Siswa — ' + paket.nama_paket, '<div></div>', '<button class="btn" onclick="document.getElementById(\'modalCloseBtn\').click()">Tutup Pratinjau</button>', true);
    drawPvBody();
  }

  function parsePaketIds(p) {
    try {
      if (Array.isArray(p.daftar_id_soal_json)) return p.daftar_id_soal_json.slice();
      var parsed = JSON.parse(p.daftar_id_soal_json || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) { return []; }
  }

  function renderPaketUjian(c) {
    var user = (state.boot && state.boot.user) || {};
    var isSuperAdmin = user.role === 'Super Admin';
    var pakets = state.boot.pakets || [];
    var allSoal = state.boot.soalList || [];
    var soalMap = {};
    allSoal.forEach(function (s) { soalMap[String(s.id_soal)] = s; });

    var mapelTab = state.paketUI.mapelTab || 'Bahasa Indonesia';
    var biCount = pakets.filter(function (p) { return p.mapel === 'Bahasa Indonesia'; }).length;
    var mtkCount = pakets.filter(function (p) { return p.mapel === 'Matematika'; }).length;
    var filteredPakets = pakets.filter(function (p) { return p.mapel === mapelTab; });

    // Pastikan paket terpilih valid di tab mapel aktif
    var curP = filteredPakets.find(function (p) { return p.id_paket === state.paketUI.selectedId; });
    if (!curP && filteredPakets.length) {
      curP = filteredPakets[0];
      state.paketUI.selectedId = curP.id_paket;
    }

    c.innerHTML =
      '<div class="card mb-20">' +
        '<div class="row between">' +
          '<div>' +
            '<h3 style="font-size:18px">' + (isSuperAdmin ? 'Paket &amp; Soal Ujian TKA SD 2027' : 'Paket &amp; Simulasi Ujian TKA SD 2027') + '</h3>' +
            '<p class="text-sm text-muted" style="margin:2px 0 0">' + (isSuperAdmin
              ? 'Buat atau pilih paket (Try Out 1–3, Prediksi TKA 1–5), lalu langsung tambah atau impor soal di dalamnya.'
              : 'Bank soal dikelola terpusat oleh Admin. Pilih paket untuk mencoba soal (Simulasi Guru) atau mengatur jadwal &amp; token sekolah Anda.') + '</p>' +
          '</div>' +
          (isSuperAdmin ? '<button class="btn btn-primary" id="btnNewPaket"><i data-lucide="plus"></i> Buat Paket Baru</button>' : '') +
        '</div>' +
      '</div>' +
      '<div class="paket-workspace">' +
        '<div class="card" style="padding:14px">' +
          '<div class="tabs" style="margin-bottom:12px">' +
            '<button type="button" class="tab-btn ' + (mapelTab === 'Bahasa Indonesia' ? 'active' : '') + '" data-pmapel="Bahasa Indonesia" style="flex:1">B. Indonesia (' + biCount + ')</button>' +
            '<button type="button" class="tab-btn ' + (mapelTab === 'Matematika' ? 'active' : '') + '" data-pmapel="Matematika" style="flex:1">Matematika (' + mtkCount + ')</button>' +
          '</div>' +
          '<div class="paket-list" id="paketSidebarList">' +
            (filteredPakets.length
              ? filteredPakets.map(function (p) {
                  var cnt = p.jumlah_soal !== undefined ? Number(p.jumlah_soal || 0) : parsePaketIds(p).length;
                  var activeCls = (curP && curP.id_paket === p.id_paket) ? 'active' : '';
                  var effSt = p.effective_status || p.status_paket || 'Draft';
                  var stBadge = effSt === 'Aktif' ? 'badge-ok' : (effSt === 'Terjadwal' ? 'badge-info' : 'badge-draft');
                  var srcBadge = p.is_master
                    ? '<span class="badge badge-info" style="font-size:10px">Pusat</span>'
                    : '<span class="badge badge-purple" style="font-size:10px">Sekolah</span>';
                  return '<button type="button" class="paket-item ' + activeCls + '" data-sel-pkt="' + esc(p.id_paket) + '">' +
                    '<div class="paket-item-title">' + esc(p.nama_paket) + '</div>' +
                    '<div class="row between" style="gap:6px;flex-wrap:wrap">' +
                      '<span class="text-sm text-muted">' + cnt + ' soal • ' + ((p.jadwal_sekolah && p.jadwal_sekolah.durasi_menit) || p.durasi_menit) + ' mnt' + (p.jumlah_sekolah_aktif ? (' • ' + p.jumlah_sekolah_aktif + ' sklh') : '') + '</span>' +
                      '<span class="row" style="gap:4px">' + srcBadge + '<span class="badge ' + stBadge + '">' + esc(effSt.replace('_', ' ')) + '</span></span>' +
                    '</div>' +
                  '</button>';
                }).join('')
              : '<div class="empty-state" style="padding:24px 10px"><p class="text-sm">Belum ada paket ' + esc(mapelTab) + '.</p>' + (isSuperAdmin ? '<button type="button" class="btn btn-primary btn-sm" id="btnNewPaketEmpty">+ Buat Paket ' + esc(mapelTab) + '</button>' : '') + '</div>') +
          '</div>' +
        '</div>' +
        '<div id="paketRightPane"></div>' +
      '</div>';

    c.querySelectorAll('[data-pmapel]').forEach(function (btn) {
      btn.onclick = function () {
        state.paketUI.mapelTab = btn.getAttribute('data-pmapel');
        state.paketUI.selectedId = '';
        renderPaketUjian(c);
      };
    });
    c.querySelectorAll('[data-sel-pkt]').forEach(function (btn) {
      btn.onclick = function () {
        state.paketUI.selectedId = btn.getAttribute('data-sel-pkt');
        renderPaketUjian(c);
      };
    });
    var newBtn = document.getElementById('btnNewPaket');
    if (newBtn) newBtn.onclick = function () { openCreatePaketModal(mapelTab); };
    var empBtn = document.getElementById('btnNewPaketEmpty');
    if (empBtn) empBtn.onclick = function () { openCreatePaketModal(mapelTab); };

    drawRightPane(curP, soalMap, allSoal, c);
    refreshIcons();
  }

  function drawRightPane(curP, soalMap, allSoal, parentContainer) {
    var pane = document.getElementById('paketRightPane');
    if (!pane) return;
    var user = state.boot.user;
    var isGuruRole = (user.role === 'Guru');

    if (!curP) {
      pane.innerHTML =
        '<div class="card empty-state">' +
          '<div class="empty-icon"><i data-lucide="clipboard-list"></i></div>' +
          '<h3>' + (isGuruRole ? 'Pilih Paket Ujian' : 'Pilih atau Buat Paket Ujian') + '</h3>' +
          '<p>' + (isGuruRole
            ? 'Klik salah satu paket di sebelah kiri untuk mencoba Simulasi Guru atau mengaktifkan jadwal &amp; token siswa sekolah.'
            : 'Klik salah satu paket di sebelah kiri, atau klik <b>+ Buat Paket Baru</b> untuk membuat Try Out 1–3 atau Prediksi TKA 1–5.') + '</p>' +
        '</div>';
      return;
    }

    var jSek = curP.jadwal_sekolah || null;
    var pktSoalIds = parsePaketIds(curP);
    var pktSoal = pktSoalIds.map(function (id) { return soalMap[String(id)]; }).filter(Boolean);
    var totalSoalCount = curP.jumlah_soal !== undefined ? Number(curP.jumlah_soal || 0) : pktSoal.length;
    var rTab = state.paketUI.rightTab || 'soal';
    var effSt = curP.effective_status || curP.status_paket || 'Draft';
    var stBadge = effSt === 'Aktif' ? 'badge-ok' : (effSt === 'Terjadwal' ? 'badge-info' : 'badge-draft');
    var wajibTok = jSek ? jSek.wajib_token !== false : (curP.wajib_token !== false);
    var izinUlang = jSek ? jSek.izinkan_ulang !== false : (curP.izinkan_ulang !== false);
    var shownToken = !wajibTok ? 'Tanpa Token' : (jSek ? (jSek.token_ujian || 'Belum Diaktifkan') : (isGuruRole ? 'Belum Diaktifkan' : (curP.token_ujian || '-')));

    pane.innerHTML =
      '<div class="card mb-16">' +
        '<div class="row between mb-12">' +
          '<div>' +
            '<div class="row" style="gap:8px;margin-bottom:4px;flex-wrap:wrap">' +
              '<span class="badge ' + (curP.mapel === 'Matematika' ? 'badge-ok' : 'badge-info') + '">' + esc(curP.mapel) + '</span>' +
              '<span class="badge ' + (curP.is_master ? 'badge-info' : 'badge-purple') + '">' + (curP.is_master ? 'Master Pusat' : 'Lokal Sekolah') + '</span>' +
              '<span class="badge ' + stBadge + '">' + esc(effSt.replace('_', ' ')) + '</span>' +
              '<span class="text-sm text-muted">Token Sekolah: <code>' + esc(shownToken) + '</code></span>' +
            '</div>' +
            '<h2 style="font-size:19px">' + esc(curP.nama_paket) + '</h2>' +
          '</div>' +
          (isGuruRole
            ? '<span class="badge badge-info">Bank Soal Pusat</span>'
            : '<button class="btn btn-danger btn-sm" id="btnDeleteActivePaket"><i data-lucide="trash-2"></i> Hapus Paket</button>') +
        '</div>' +
        '<div class="tabs" style="margin-bottom:0">' +
          '<button type="button" class="tab-btn ' + (rTab === 'soal' ? 'active' : '') + '" data-rtab="soal">' + (isGuruRole ? '1. Simulasi Guru &amp; Ringkasan' : ('1. Daftar Soal (' + pktSoal.length + ')')) + '</button>' +
          '<button type="button" class="tab-btn ' + (rTab === 'pengaturan' ? 'active' : '') + '" data-rtab="pengaturan">' + (isGuruRole ? '2. Jadwal, Token &amp; Aturan Sekolah' : '2. Pengaturan Ujian') + '</button>' +
        '</div>' +
      '</div>' +
      '<div id="paketRightBody"></div>';

    pane.querySelectorAll('[data-rtab]').forEach(function (b) {
      b.onclick = function () {
        state.paketUI.rightTab = b.getAttribute('data-rtab');
        drawRightPane(curP, soalMap, allSoal, parentContainer);
        refreshIcons();
      };
    });

    var delPktBtn = document.getElementById('btnDeleteActivePaket');
    if (delPktBtn) {
      delPktBtn.onclick = async function () {
        if (!confirm('Hapus paket "' + curP.nama_paket + '"?')) return;
        var reqEpoch = ApiClient.getSessionEpoch();
        var reqToken = ApiClient.getToken();
        var res = await ApiClient.call('deletePaketUjian', { id_paket: curP.id_paket });
        if (isStaleCall(res, reqEpoch, reqToken)) return;
        if (res.success) {
          toast('Paket dihapus.');
          state.paketUI.selectedId = '';
          await refreshBoot(true);
          if (!isStaleCall(null, reqEpoch, reqToken)) renderPaketUjian(parentContainer);
        } else toast(res.message, 'err');
      };
    }

    async function startNonDbExamSimulasi(btnEl, idleHtml) {
      var reqEpoch = ApiClient.getSessionEpoch();
      var reqToken = ApiClient.getToken();
      btnEl.disabled = true;
      btnEl.textContent = 'Memuat soal uji coba...';
      var res = await ApiClient.call('startExamSession', { id_paket: curP.id_paket, token_ujian: '' });
      if (isStaleCall(res, reqEpoch, reqToken)) return;
      if (!res || !res.success) {
        toast((res && res.message) || 'Gagal memulai uji coba soal.', 'err');
        btnEl.disabled = false;
        btnEl.innerHTML = idleHtml;
        refreshIcons();
        return;
      }
      launchExamRunner(res.data);
    }

    var body = document.getElementById('paketRightBody');
    var isDemoUser = !!(user && user.is_demo);
    if (rTab === 'soal' && isGuruRole) {
      body.innerHTML =
        '<div class="card mb-16">' +
          '<h3 style="margin-bottom:8px">' + (isDemoUser ? 'Mode Demo — Uji Coba Soal TKA (Non-DB)' : 'Mode Simulasi Guru (Uji Coba Non-DB)') + '</h3>' +
          '<p class="text-sm text-muted mb-16">Soal dibuat oleh Admin Pusat agar terstandar dan rahasia. Anda dapat mencoba langsung mengerjakan paket ini untuk meninjau kualitas soal, timer, serta melihat skor akhir, kunci &amp; pembahasan secara instan—<b>tanpa masuk ke database</b> dan tidak memengaruhi rekap nilai siswa.</p>' +
          '<div class="grid-3 mb-16">' +
            '<div style="padding:12px;border-radius:12px;background:var(--bg-subtle)"><div class="text-sm text-muted">Jumlah Soal</div><strong>' + totalSoalCount + ' Butir Soal</strong></div>' +
            '<div style="padding:12px;border-radius:12px;background:var(--bg-subtle)"><div class="text-sm text-muted">Durasi Ujian</div><strong>' + ((jSek && jSek.durasi_menit) || curP.durasi_menit || 60) + ' Menit</strong></div>' +
            '<div style="padding:12px;border-radius:12px;background:var(--bg-subtle)"><div class="text-sm text-muted">Aturan Sekolah</div><strong>' + (wajibTok ? 'Wajib Token' : 'Tanpa Token') + ' • ' + (izinUlang ? 'Boleh Ulang' : '1x Saja') + '</strong></div>' +
          '</div>' +
          '<div class="row" style="gap:10px;flex-wrap:wrap">' +
            '<button class="btn btn-primary btn-lg" id="btnStartGuruSim" type="button"' + (totalSoalCount ? '' : ' disabled') + '><i data-lucide="play-circle"></i> ' + (totalSoalCount ? 'Mulai Uji Coba' : 'Soal Belum Tersedia') + '</button>' +
            (!isDemoUser ? '<button class="btn" id="btnDownloadPaketGuru" type="button"' + (totalSoalCount ? '' : ' disabled') + '><i data-lucide="download"></i> Unduh Soal</button>' : '') +
            '<button class="btn" id="btnGoActivateSchool" type="button"><i data-lucide="settings"></i> Atur Jadwal &amp; Token Sekolah</button>' +
          '</div>' +
        '</div>' +
        '<div class="card" style="border-left:4px solid var(--kpi-amber-border);background:var(--kpi-amber-bg)">' +
          '<div class="row between" style="gap:8px;flex-wrap:wrap">' +
            '<div>' +
              '<h3 style="margin:0 0 4px;font-size:15.5px">Simulasi Aman Tanpa Mengisi Database</h3>' +
              '<p class="text-sm text-muted" style="margin:0">Jawaban dan skor uji coba tidak dicatat ke database. Skor akhir, jumlah benar/salah, kunci jawaban, dan pembahasan langsung tampil saat Anda klik <b>Selesai &amp; Kumpulkan</b>.</p>' +
            '</div>' +
            '<span class="badge badge-warn">Aman • Non-DB</span>' +
          '</div>' +
        '</div>';

      var simBtn = document.getElementById('btnStartGuruSim');
      if (simBtn) {
        var simBtnOrig = simBtn.innerHTML;
        simBtn.onclick = function () { startNonDbExamSimulasi(simBtn, simBtnOrig); };
      }
      var goActBtnGuru = document.getElementById('btnGoActivateSchool');
      if (goActBtnGuru) {
        goActBtnGuru.onclick = function () {
          state.paketUI.rightTab = 'pengaturan';
          drawRightPane(curP, soalMap, allSoal, parentContainer);
          refreshIcons();
        };
      }
      var dlGuruBtn = document.getElementById('btnDownloadPaketGuru');
      if (dlGuruBtn) {
        dlGuruBtn.onclick = async function () {
          var reqEpoch = ApiClient.getSessionEpoch();
          var reqToken = ApiClient.getToken();
          dlGuruBtn.disabled = true;
          var origHtml = dlGuruBtn.innerHTML;
          dlGuruBtn.textContent = 'Memuat soal...';
          var res = await ApiClient.call('getPaketSoalOffline', { id_paket: curP.id_paket });
          if (isStaleCall(res, reqEpoch, reqToken)) return;
          dlGuruBtn.disabled = false;
          dlGuruBtn.innerHTML = origHtml;
          refreshIcons();
          if (!res.success || !res.data) {
            toast((res && res.message) || 'Gagal memuat naskah soal paket.', 'err');
            return;
          }
          openDownloadPaketSoalModal(res.data.paket || curP, res.data.soal || []);
        };
      }
      return;
    }

    if (rTab === 'soal') {
      body.innerHTML =
        '<div class="card">' +
          '<div class="row between mb-16">' +
            '<div class="row">' +
              '<button class="btn btn-primary" id="btnAddSoalPaket"><i data-lucide="plus"></i> Tambah Soal</button>' +
              '<button class="btn btn-navy" id="btnImportSoalPaket"><i data-lucide="upload"></i> Import Soal</button>' +
              '<button class="btn" id="btnDlTplPaket"><i data-lucide="download"></i> Unduh Template Soal</button>' +
              '<button class="btn" id="btnPreviewPaket"><i data-lucide="eye"></i> Pratinjau Layar Siswa</button>' +
              '<button class="btn btn-primary" id="btnStartAdminSim" type="button"' + (pktSoal.length ? '' : ' disabled') + ' title="Coba kerjakan paket &amp; lihat skor tanpa masuk database"><i data-lucide="play-circle"></i> Mulai Uji Coba</button>' +
              '<button class="btn" id="btnDownloadPaketAdmin"><i data-lucide="file-down"></i> Unduh Soal</button>' +
            '</div>' +
            (pktSoal.length > 3 ? '<input class="input" id="searchPktSoal" placeholder="Cari soal di paket ini..." style="max-width:220px;height:36px">' : '') +
          '</div>' +
          '<div id="paketJustSavedArea"></div>' +
          '<div id="paketSoalCardsWrap"></div>' +
        '</div>';

      function drawJustSavedBanner() {
        var area = document.getElementById('paketJustSavedArea');
        if (!area) return;
        if (state.paketUI.justSavedBanner === curP.id_paket && pktSoal.length) {
          area.innerHTML =
            '<div class="card mb-16" style="padding:12px 14px;border-left:4px solid var(--brand-accent);background:var(--kpi-blue-bg)">' +
              '<div class="row between" style="gap:8px;flex-wrap:wrap">' +
                '<div class="text-sm"><b>✨ Soal berhasil masuk ke paket!</b> Cek keterbacaan gambar &amp; posisi pilihan di tampilan siswa:</div>' +
                '<div class="row" style="gap:6px">' +
                  '<button type="button" class="btn btn-primary btn-sm" id="btnBannerPreviewNow"><i data-lucide="eye"></i> Pratinjau (Desktop / HP)</button>' +
                  '<button type="button" class="btn btn-sm" id="btnBannerDismiss">Tutup</button>' +
                '</div>' +
              '</div>' +
            '</div>';
          var bPrev = document.getElementById('btnBannerPreviewNow');
          if (bPrev) bPrev.onclick = function () { openPaketPreviewModal(curP, pktSoal); };
          var bDis = document.getElementById('btnBannerDismiss');
          if (bDis) bDis.onclick = function () { state.paketUI.justSavedBanner = ''; area.innerHTML = ''; };
        } else {
          area.innerHTML = '';
        }
      }

      function drawSoalCards() {
        var qEl = document.getElementById('searchPktSoal');
        var q = qEl ? qEl.value.toLowerCase() : '';
        var shown = pktSoal.filter(function (s) {
          return !q || (String(s.pertanyaan_html) + ' ' + String(s.topik_kd)).toLowerCase().indexOf(q) > -1;
        });
        var wrap = document.getElementById('paketSoalCardsWrap');
        if (!shown.length) {
          wrap.innerHTML =
            '<div class="empty-state" style="padding:32px 16px">' +
              '<div class="empty-icon"><i data-lucide="book-open"></i></div>' +
              '<h3>Paket Ini Belum Memiliki Soal</h3>' +
              '<p>Klik <b>+ Tambah Soal</b> untuk menulis soal satu per satu, atau klik <b>Import Soal</b> untuk mengunggah file Word (<code>.docx</code>) atau Excel (<code>.xlsx</code>) soal lengkap dengan gambar pertanyaan &amp; opsi A–D.</p>' +
            '</div>';
          refreshIcons();
          return;
        }

        wrap.innerHTML = shown.map(function (s, idx) {
          var kunci = String(s.kunci_jawaban || '').toUpperCase().split(/[,;\s]+/);
          var tBadge = getTkaTypeMeta(s.tipe_soal, s).badge;
          var opsiHtml = '';
          if (s.tipe_soal === 'Isian_Singkat') {
            opsiHtml = '<div class="text-sm mt-12"><span class="badge badge-ok">Kunci Isian: ' + esc(s.kunci_jawaban) + '</span></div>';
          } else if (s.tipe_soal === 'PGK_Kategori') {
            opsiHtml = '<div class="mt-12">' + renderPgkKategoriTableHtml(s, { interactive: false, showKey: true, fontSize: 13 }) + '</div>';
          } else {
            var ops = [
              { k: 'A', v: s.opsi_a, img: s.gambar_opsi_a },
              { k: 'B', v: s.opsi_b, img: s.gambar_opsi_b },
              { k: 'C', v: s.opsi_c, img: s.gambar_opsi_c },
              { k: 'D', v: s.opsi_d, img: s.gambar_opsi_d }
            ].filter(function (o) { return String(o.v || '').trim() !== '' || String(o.img || '').trim() !== ''; });
            opsiHtml = '<div class="opsi-grid-mini">' + ops.map(function (o) {
              var isK = kunci.indexOf(o.k) > -1;
              return '<div class="opsi-mini ' + (isK ? 'is-key' : '') + '">' +
                '<div><b>' + (s.tipe_soal === 'PG_Kompleks' ? '☐ ' : '') + o.k + '.</b> ' + esc(o.v || '') + (isK ? ' ✓' : '') + '</div>' +
                (o.img ? '<img src="' + esc(o.img) + '" class="opsi-mini-img" loading="lazy" data-zoom-s="' + esc(o.img) + '" data-zoom-lbl="Opsi ' + o.k + ' (Soal No. ' + (idx + 1) + ')" alt="Opsi ' + o.k + '">' : '') +
              '</div>';
            }).join('') + '</div>';
          }

          var actBtnsHtml =
            '<div class="row">' +
              '<button class="btn btn-sm" data-edit-s="' + esc(s.id_soal) + '">Edit</button>' +
              '<button class="btn btn-sm" data-rem-s="' + esc(s.id_soal) + '" title="Keluarkan dari paket ini saja">Keluarkan</button>' +
              '<button class="btn btn-danger btn-sm" data-del-s="' + esc(s.id_soal) + '" title="Hapus permanen">Hapus</button>' +
            '</div>';

          return '<div class="soal-card-item">' +
            '<div class="row between mb-12">' +
              '<div class="row" style="gap:6px">' +
                '<span class="badge badge-info">No. ' + (idx + 1) + '</span>' +
                '<span class="badge badge-draft">' + esc(tBadge) + '</span>' +
                (s.topik_kd && s.topik_kd !== 'Umum' ? '<span class="text-sm text-muted">• ' + esc(s.topik_kd) + '</span>' : '') +
              '</div>' +
              actBtnsHtml +
            '</div>' +
            renderZoomableImg(s.url_gambar_drive, 'soal-img-admin', 'Gambar Soal No. ' + (idx + 1), 'mb-12') +
            '<div class="soal-text-body">' + formatSoalText(s.pertanyaan_html) + '</div>' +
            opsiHtml +
            (s.pembahasan ? '<div class="text-sm text-muted mt-12" style="padding-top:8px;border-top:1px dashed var(--border-color)"><b>Pembahasan:</b> ' + esc(s.pembahasan) + '</div>' : '') +
          '</div>';
        }).join('');

        bindZoomImgs(wrap);
        wrap.querySelectorAll('[data-edit-s]').forEach(function (b) {
          b.onclick = function () { openSoalEditorModal(soalMap[b.getAttribute('data-edit-s')], curP); };
        });
        wrap.querySelectorAll('[data-rem-s]').forEach(function (b) {
          b.onclick = function () {
            runWithBtnLock(b, 'Mengeluarkan...', async function () {
              var reqEpoch = ApiClient.getSessionEpoch();
              var reqToken = ApiClient.getToken();
              var sid = b.getAttribute('data-rem-s');
              var nextIds = pktSoalIds.filter(function (x) { return String(x) !== String(sid); });
              var res = await ApiClient.call('savePaketUjian', {
                id_paket: curP.id_paket, nama_paket: curP.nama_paket, mapel: curP.mapel,
                durasi_menit: curP.durasi_menit, status_paket: curP.status_paket,
                jadwal_mulai: curP.jadwal_mulai, jadwal_selesai: curP.jadwal_selesai,
                token_ujian: curP.token_ujian, acak_soal: curP.acak_soal, acak_opsi: curP.acak_opsi,
                tampilkan_nilai: curP.tampilkan_nilai, tampilkan_pembahasan: curP.tampilkan_pembahasan,
                izinkan_ulang: curP.izinkan_ulang !== false,
                daftar_id_soal: nextIds
              });
              if (isStaleCall(res, reqEpoch, reqToken)) return;
              if (res && res.success) {
                toast('Soal dikeluarkan dari paket.');
                await refreshBoot(true);
                if (!isStaleCall(null, reqEpoch, reqToken) && document.body.contains(parentContainer)) renderPaketUjian(parentContainer);
              } else toast((res && res.message) || 'Gagal mengeluarkan soal.', 'err');
            });
          };
        });
        wrap.querySelectorAll('[data-del-s]').forEach(function (b) {
          b.onclick = function () {
            if (!confirm('Hapus soal ini secara permanen?')) return;
            runWithBtnLock(b, 'Menghapus...', async function () {
              var reqEpoch = ApiClient.getSessionEpoch();
              var reqToken = ApiClient.getToken();
              var res = await ApiClient.call('deleteSoal', { id_soal: b.getAttribute('data-del-s') });
              if (isStaleCall(res, reqEpoch, reqToken)) return;
              if (res && res.success) {
                toast('Soal dihapus permanen.');
                await refreshBoot(true);
                if (!isStaleCall(null, reqEpoch, reqToken) && document.body.contains(parentContainer)) renderPaketUjian(parentContainer);
              } else toast((res && res.message) || 'Gagal menghapus soal.', 'err');
            });
          };
        });
        refreshIcons();
      }

      if (document.getElementById('searchPktSoal')) {
        document.getElementById('searchPktSoal').oninput = drawSoalCards;
      }
      var addSoalBtn = document.getElementById('btnAddSoalPaket');
      if (addSoalBtn) addSoalBtn.onclick = function () { openSoalEditorModal(null, curP); };
      var impSoalBtn = document.getElementById('btnImportSoalPaket');
      if (impSoalBtn) impSoalBtn.onclick = function () { openBulkImportSoalModal(curP); };
      var dlTplPktBtn = document.getElementById('btnDlTplPaket');
      if (dlTplPktBtn) dlTplPktBtn.onclick = function () {
        openModal(
          'Unduh Template Soal — ' + curP.nama_paket,
          '<div class="text-sm text-muted mb-16">Pilih format template yang paling nyaman untuk menyusun soal paket <b>' + esc(curP.nama_paket) + '</b> (' + esc(curP.mapel) + '):</div>' +
          '<div class="stack" style="gap:10px">' +
            '<button class="btn btn-primary" id="btnChooseTplDocx" type="button" style="justify-content:flex-start;padding:14px 16px;height:auto;text-align:left">' +
              '<i data-lucide="file-text"></i>' +
              '<div><div><b>Template Word (.docx) — Disarankan untuk Soal Bergambar</b></div><div class="text-xs" style="opacity:0.9;font-weight:400">Copy-paste gambar langsung ke sel Pertanyaan maupun Opsi A–D, dijamin terbaca 100%.</div></div>' +
            '</button>' +
            '<button class="btn" id="btnChooseTplXlsx" type="button" style="justify-content:flex-start;padding:14px 16px;height:auto;text-align:left">' +
              '<i data-lucide="file-spreadsheet"></i>' +
              '<div><div><b>Template Excel (.xlsx)</b></div><div class="text-xs text-muted" style="font-weight:400">Cocok untuk soal teks atau gambar lewat Insert &rarr; Pictures / Place in Cell / WPS DISPIMG.</div></div>' +
            '</button>' +
          '</div>',
          '<button class="btn" onclick="document.getElementById(\'modalCloseBtn\').click()">Tutup</button>',
          false
        );
        refreshIcons();
        var btnD = document.getElementById('btnChooseTplDocx');
        var btnX = document.getElementById('btnChooseTplXlsx');
        if (btnD) btnD.onclick = function () {
          document.getElementById('modalCloseBtn').click();
          Promise.resolve(FileImporter.downloadTemplateSoalDocx(curP.mapel, curP.nama_paket)).catch(function (err) {
            toast((err && err.message) || 'Gagal membuat template Word (.docx).', 'err');
          });
        };
        if (btnX) btnX.onclick = function () {
          document.getElementById('modalCloseBtn').click();
          FileImporter.downloadTemplateSoal(curP.mapel, curP.nama_paket);
        };
      };
      var prevPktBtn = document.getElementById('btnPreviewPaket');
      if (prevPktBtn) prevPktBtn.onclick = function () { openPaketPreviewModal(curP, pktSoal); };
      var adminSimBtn = document.getElementById('btnStartAdminSim');
      if (adminSimBtn) {
        var adminSimOrig = adminSimBtn.innerHTML;
        adminSimBtn.onclick = function () { startNonDbExamSimulasi(adminSimBtn, adminSimOrig); };
      }
      var dlAdminPktBtn = document.getElementById('btnDownloadPaketAdmin');
      if (dlAdminPktBtn) dlAdminPktBtn.onclick = function () { openDownloadPaketSoalModal(curP, pktSoal); };
      drawJustSavedBanner();
      drawSoalCards();
    } else if (isGuruRole) {
      // Tab 2 khusus Guru: Jadwal, Token & Aturan Sekolah
      var stVal = (jSek && jSek.status_jadwal) || 'Nonaktif';
      var durVal = (jSek && jSek.durasi_menit) || curP.durasi_menit || 60;
      var tokVal = (jSek && jSek.token_ujian) || '';
      var mulVal = (jSek && jSek.jadwal_mulai) || '';
      var selVal = (jSek && jSek.jadwal_selesai) || '';
      var tnVal = jSek ? jSek.tampilkan_nilai : curP.tampilkan_nilai;
      var tbVal = jSek ? jSek.tampilkan_pembahasan : curP.tampilkan_pembahasan;

      body.innerHTML =
        '<div class="card">' +
          (isDemoUser ? '<div class="badge badge-warn mb-16" style="padding:10px 14px;border-radius:10px;white-space:normal;display:flex"><b>Mode Demo Baca-Saja:</b> Perubahan jadwal &amp; token sekolah dinonaktifkan untuk melindungi paket sampel.</div>' : '') +
          '<div class="badge badge-info mb-16" style="padding:10px 14px;border-radius:10px;white-space:normal;display:flex">Pengaturan ini berlaku khusus untuk siswa <b>' + esc(user.nama_sekolah || user.id_sekolah) + '</b>. Token sekolah lain berbeda dan siswa di luar sekolah Anda tidak dapat memakai token ini.</div>' +
          '<form id="pktSchoolActForm">' +
            '<div class="grid-2">' +
              '<div class="field"><label>Status di Sekolah Anda</label><select class="select" id="skStatus"' + (isDemoUser ? ' disabled' : '') + '><option value="Aktif" ' + (stVal === 'Aktif' ? 'selected' : '') + '>Aktif (Siswa Bisa Mengerjakan)</option><option value="Terjadwal" ' + (stVal === 'Terjadwal' ? 'selected' : '') + '>Terjadwal</option><option value="Nonaktif" ' + (stVal === 'Nonaktif' ? 'selected' : '') + '>Nonaktif (Disembunyikan)</option></select></div>' +
              '<div class="field"><label>Durasi Ujian Sekolah (Menit)</label><input class="input" id="skDur" type="number" min="5" value="' + esc(durVal) + '"' + (isDemoUser ? ' disabled' : '') + '></div>' +
              '<div class="field"><label>Jadwal Mulai (Opsional)</label><input class="input" id="skMulai" type="datetime-local" value="' + esc(mulVal) + '"' + (isDemoUser ? ' disabled' : '') + '></div>' +
              '<div class="field"><label>Jadwal Selesai (Opsional)</label><input class="input" id="skSelesai" type="datetime-local" value="' + esc(selVal) + '"' + (isDemoUser ? ' disabled' : '') + '></div>' +
            '</div>' +
            '<div class="field"><label>Token Ujian Sekolah Ini</label><div class="row"><input class="input" id="skToken" value="' + esc(tokVal) + '" placeholder="Kosong = buat otomatis 6 huruf" style="max-width:240px;text-transform:uppercase;font-weight:700"' + (isDemoUser ? ' disabled' : '') + '><button type="button" class="btn btn-sm" id="btnGenTokenSekolah"' + (isDemoUser ? ' disabled' : '') + '>Acak Token Baru</button></div></div>' +
            '<div class="row mb-16" style="gap:16px;flex-wrap:wrap">' +
              '<label><input type="checkbox" id="skTampilNilai" ' + (tnVal ? 'checked' : '') + (isDemoUser ? ' disabled' : '') + '> Tampilkan Nilai ke Siswa</label>' +
              '<label><input type="checkbox" id="skTampilBahas" ' + (tbVal ? 'checked' : '') + (isDemoUser ? ' disabled' : '') + '> Tampilkan Pembahasan</label>' +
              '<label><input type="checkbox" id="skIzinkanUlang" ' + (izinUlang ? 'checked' : '') + (isDemoUser ? ' disabled' : '') + '> Izinkan Kerjakan Ulang</label>' +
              '<label><input type="checkbox" id="skWajibToken" ' + (wajibTok ? 'checked' : '') + (isDemoUser ? ' disabled' : '') + '> Wajib Masukkan Token</label>' +
            '</div>' +
            '<button class="btn btn-primary" type="submit"' + (isDemoUser ? ' disabled' : '') + '>' + (isDemoUser ? 'Mode Demo Baca-Saja' : 'Simpan &amp; Terapkan untuk Sekolah Saya') + '</button>' +
          '</form>' +
        '</div>';

      document.getElementById('btnGenTokenSekolah').onclick = function () {
        var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        var tok = '';
        for (var i = 0; i < 6; i++) tok += chars[Math.floor(Math.random() * chars.length)];
        document.getElementById('skToken').value = tok;
      };

      var pktSekForm = document.getElementById('pktSchoolActForm');
      if (pktSekForm) pktSekForm.onsubmit = function (e) {
        e.preventDefault();
        var subBtn = pktSekForm.querySelector('button[type="submit"]');
        runWithBtnLock(subBtn, 'Menyimpan...', async function () {
          var reqEpoch = ApiClient.getSessionEpoch();
          var reqToken = ApiClient.getToken();
          var res = await ApiClient.call('activateSchoolPaket', {
            id_paket: curP.id_paket,
            status_jadwal: document.getElementById('skStatus').value,
            durasi_menit: Number(document.getElementById('skDur').value || 60),
            jadwal_mulai: document.getElementById('skMulai').value,
            jadwal_selesai: document.getElementById('skSelesai').value,
            token_ujian: document.getElementById('skToken').value.trim().toUpperCase(),
            tampilkan_nilai: document.getElementById('skTampilNilai').checked,
            tampilkan_pembahasan: document.getElementById('skTampilBahas').checked,
            izinkan_ulang: document.getElementById('skIzinkanUlang').checked,
            wajib_token: document.getElementById('skWajibToken').checked
          });
          if (isStaleCall(res, reqEpoch, reqToken)) return;
          if (!res || !res.success) { toast((res && res.message) || 'Gagal menyimpan pengaturan sekolah.', 'err'); return; }
          toast(res.message + (res.data && res.data.wajib_token ? (' Token: ' + res.data.token_ujian) : ''));
          await refreshBoot(true);
          if (!isStaleCall(null, reqEpoch, reqToken) && document.body.contains(parentContainer)) renderPaketUjian(parentContainer);
        });
      };
    } else {
      // Tab 2: Pengaturan Ujian Inline (Super Admin)
      body.innerHTML =
        '<div class="card">' +
          '<form id="pktInlineForm">' +
            '<div class="grid-2">' +
              '<div class="field"><label>Nama Paket Ujian</label><input class="input" id="pkNama" value="' + esc(curP.nama_paket) + '" required></div>' +
              '<div class="field"><label>Mata Pelajaran</label><select class="select" id="pkMapel"><option ' + (curP.mapel === 'Bahasa Indonesia' ? 'selected' : '') + '>Bahasa Indonesia</option><option ' + (curP.mapel === 'Matematika' ? 'selected' : '') + '>Matematika</option></select></div>' +
              '<div class="field"><label>Durasi (Menit)</label><input class="input" id="pkDur" type="number" min="5" value="' + esc(curP.durasi_menit) + '"></div>' +
              '<div class="field"><label>Status Paket</label><select class="select" id="pkStatus"><option ' + (curP.status_paket === 'Aktif' ? 'selected' : '') + '>Aktif</option><option ' + (curP.status_paket === 'Terjadwal' ? 'selected' : '') + '>Terjadwal</option><option ' + (curP.status_paket === 'Draft' ? 'selected' : '') + '>Draft</option><option ' + (curP.status_paket === 'Selesai' ? 'selected' : '') + '>Selesai</option></select></div>' +
              '<div class="field"><label>Jadwal Mulai (Opsional)</label><input class="input" id="pkMulai" type="datetime-local" value="' + esc(curP.jadwal_mulai) + '"></div>' +
              '<div class="field"><label>Jadwal Selesai (Opsional)</label><input class="input" id="pkSelesai" type="datetime-local" value="' + esc(curP.jadwal_selesai) + '"></div>' +
            '</div>' +
            '<div class="field"><label>Token Ujian</label><div class="row"><input class="input" id="pkToken" value="' + esc(curP.token_ujian) + '" style="max-width:200px;text-transform:uppercase;font-weight:700"><button type="button" class="btn btn-sm" id="btnGenTokenInline">Acak Token</button></div></div>' +
            '<div class="row mb-16" style="gap:16px;flex-wrap:wrap">' +
              '<label><input type="checkbox" id="pkAcakSoal" ' + (curP.acak_soal ? 'checked' : '') + '> Acak Urutan Soal</label>' +
              '<label><input type="checkbox" id="pkAcakOpsi" ' + (curP.acak_opsi ? 'checked' : '') + '> Acak Opsi Jawaban</label>' +
              '<label><input type="checkbox" id="pkTampilNilai" ' + (curP.tampilkan_nilai ? 'checked' : '') + '> Tampilkan Nilai ke Siswa</label>' +
              '<label><input type="checkbox" id="pkTampilBahas" ' + (curP.tampilkan_pembahasan ? 'checked' : '') + '> Tampilkan Pembahasan</label>' +
              '<label><input type="checkbox" id="pkIzinkanUlang" ' + (curP.izinkan_ulang !== false ? 'checked' : '') + '> Izinkan Kerjakan Ulang</label>' +
            '</div>' +
            '<button class="btn btn-primary" type="submit">Simpan Pengaturan Ujian</button>' +
          '</form>' +
        '</div>';

      document.getElementById('btnGenTokenInline').onclick = function () {
        var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        var tok = '';
        for (var i = 0; i < 6; i++) tok += chars[Math.floor(Math.random() * chars.length)];
        document.getElementById('pkToken').value = tok;
      };

      var pktInForm = document.getElementById('pktInlineForm');
      if (pktInForm) pktInForm.onsubmit = function (e) {
        e.preventDefault();
        var subBtn = pktInForm.querySelector('button[type="submit"]');
        runWithBtnLock(subBtn, 'Menyimpan...', async function () {
          var reqEpoch = ApiClient.getSessionEpoch();
          var reqToken = ApiClient.getToken();
          var nextMapel = document.getElementById('pkMapel').value;
          var res = await ApiClient.call('savePaketUjian', {
            id_paket: curP.id_paket,
            nama_paket: document.getElementById('pkNama').value.trim(),
            mapel: nextMapel,
            durasi_menit: Number(document.getElementById('pkDur').value || 60),
            status_paket: document.getElementById('pkStatus').value,
            jadwal_mulai: document.getElementById('pkMulai').value,
            jadwal_selesai: document.getElementById('pkSelesai').value,
            token_ujian: document.getElementById('pkToken').value.trim().toUpperCase(),
            acak_soal: document.getElementById('pkAcakSoal').checked,
            acak_opsi: document.getElementById('pkAcakOpsi').checked,
            tampilkan_nilai: document.getElementById('pkTampilNilai').checked,
            tampilkan_pembahasan: document.getElementById('pkTampilBahas').checked,
            izinkan_ulang: document.getElementById('pkIzinkanUlang').checked,
            daftar_id_soal: pktSoalIds
          });
          if (isStaleCall(res, reqEpoch, reqToken)) return;
          if (!res || !res.success) { toast((res && res.message) || 'Gagal menyimpan pengaturan paket.', 'err'); return; }
          state.paketUI.mapelTab = nextMapel;
          toast('Pengaturan ujian disimpan!');
          await refreshBoot(true);
          if (!isStaleCall(null, reqEpoch, reqToken) && document.body.contains(parentContainer)) renderPaketUjian(parentContainer);
        });
      };
    }
  }

  function openCreatePaketModal(defaultMapel) {
    var defDur = (getSettings().durasi_default_menit) || 60;
    var mapel = defaultMapel || 'Bahasa Indonesia';
    openModal(
      'Buat Paket Ujian Baru',
      '<form id="newPktForm">' +
        '<div class="grid-2">' +
          '<div class="field"><label>Mata Pelajaran</label><select class="select" id="npMapel"><option ' + (mapel === 'Bahasa Indonesia' ? 'selected' : '') + '>Bahasa Indonesia</option><option ' + (mapel === 'Matematika' ? 'selected' : '') + '>Matematika</option></select></div>' +
          '<div class="field"><label>Pilih Template Cepat</label><select class="select" id="npPreset">' +
            '<option value="Try Out 1">Try Out 1</option>' +
            '<option value="Try Out 2">Try Out 2</option>' +
            '<option value="Try Out 3">Try Out 3</option>' +
            '<option value="Prediksi TKA 1">Prediksi TKA 1</option>' +
            '<option value="Prediksi TKA 2">Prediksi TKA 2</option>' +
            '<option value="Prediksi TKA 3">Prediksi TKA 3</option>' +
            '<option value="Prediksi TKA 4">Prediksi TKA 4</option>' +
            '<option value="Prediksi TKA 5">Prediksi TKA 5</option>' +
            '<option value="Latihan">Latihan Soal</option>' +
            '<option value="KUSTOM">Nama Sendiri...</option>' +
          '</select></div>' +
        '</div>' +
        '<div class="field"><label>Nama Paket Ujian</label><input class="input" id="npNama" value="Try Out ' + esc(mapel) + ' 1" required></div>' +
        '<div class="grid-2">' +
          '<div class="field"><label>Durasi (Menit)</label><input class="input" id="npDur" type="number" min="5" value="' + esc(defDur) + '"></div>' +
          '<div class="field"><label>Status Awal</label><select class="select" id="npStatus"><option value="Draft">Draft (Isi Soal Dulu)</option><option value="Aktif">Aktif</option></select></div>' +
        '</div>' +
        '<button class="btn btn-primary" type="submit" style="width:100%">Buat Paket &amp; Mulai Isi Soal</button>' +
      '</form>',
      null,
      false
    );

    function syncName() {
      var p = document.getElementById('npPreset').value;
      var m = document.getElementById('npMapel').value;
      if (p === 'KUSTOM') return;
      document.getElementById('npNama').value = p.replace(/^(Try Out|Prediksi TKA|Latihan)\s*(\d*)$/, function (_, j, n) {
        return j + ' ' + m + (n ? ' ' + n : '');
      });
    }
    document.getElementById('npMapel').onchange = syncName;
    document.getElementById('npPreset').onchange = syncName;

    var newPktFormEl = document.getElementById('newPktForm');
    if (newPktFormEl) newPktFormEl.onsubmit = function (e) {
      e.preventDefault();
      var subBtn = newPktFormEl.querySelector('button[type="submit"]');
      runWithBtnLock(subBtn, 'Membuat paket...', async function () {
        var reqEpoch = ApiClient.getSessionEpoch();
        var reqToken = ApiClient.getToken();
        var chosenMapel = document.getElementById('npMapel').value;
        var res = await ApiClient.call('savePaketUjian', {
          nama_paket: document.getElementById('npNama').value.trim(),
          mapel: chosenMapel,
          durasi_menit: Number(document.getElementById('npDur').value || 60),
          status_paket: document.getElementById('npStatus').value,
          acak_soal: true,
          acak_opsi: false,
          tampilkan_nilai: true,
          izinkan_ulang: true,
          daftar_id_soal: []
        });
        if (isStaleCall(res, reqEpoch, reqToken)) return;
        if (!res || !res.success) { toast((res && res.message) || 'Gagal membuat paket.', 'err'); return; }
        closeModal();
        state.paketUI.mapelTab = chosenMapel;
        state.paketUI.selectedId = res.data.id_paket;
        state.paketUI.rightTab = 'soal';
        toast('Paket baru dibuat! Silakan tambah atau impor soalnya.');
        await refreshBoot(true);
        if (!isStaleCall(null, reqEpoch, reqToken)) renderRoutePage();
      });
    };
  }

  function openSoalEditorModal(soal, targetPaket) {
    var s = soal || {
      id_soal: '',
      mapel: targetPaket ? targetPaket.mapel : 'Bahasa Indonesia',
      kategori_paket: targetPaket ? targetPaket.nama_paket : 'Umum',
      topik_kd: '', tingkat_kesulitan: 'Sedang',
      tipe_soal: 'PG', pertanyaan_html: '', url_gambar_drive: '',
      opsi_a: '', opsi_b: '', opsi_c: '', opsi_d: '',
      gambar_opsi_a: '', gambar_opsi_b: '', gambar_opsi_c: '', gambar_opsi_d: '',
      kunci_jawaban: 'A', bobot_skor: 1, pembahasan: ''
    };
    var pasteTargetSlot = 'soal';

    function optInputCard(ltr, idxNum) {
      var lo = ltr.toLowerCase();
      var txtVal = s['opsi_' + lo] || '';
      var imgVal = s['gambar_opsi_' + lo] || '';
      var isKatInit = (s.tipe_soal === 'PGK_Kategori');
      var lblTxt = isKatInit
        ? ('Pernyataan ' + idxNum + (idxNum <= 2 ? ' (Wajib)' : ' (Opsional)'))
        : ('Opsi ' + ltr + ' (teks opsional jika pakai gambar)');
      return '<div class="card" style="padding:10px;background:var(--bg-subtle)" id="sfOptCard' + ltr + '">' +
        '<div class="field" style="margin-bottom:6px"><label id="sfOptLbl' + ltr + '">' + lblTxt + '</label><input class="input" id="sf' + ltr + '" value="' + esc(txtVal) + '" placeholder="' + (isKatInit ? ('Tulis pernyataan ' + idxNum + '...') : ('Teks pilihan ' + ltr)) + '"></div>' +
        '<div class="row" style="gap:6px;flex-wrap:wrap">' +
          '<label class="btn btn-sm" style="height:26px;font-size:11px;padding:0 8px;cursor:pointer">+ Gambar ' + ltr + '<input type="file" accept="image/*" hidden data-sf-optfile="' + ltr + '"></label>' +
          '<button type="button" class="btn btn-sm" style="height:26px;font-size:11px;padding:0 8px" data-sf-pastetgt="' + ltr + '">Ctrl+V ke ' + ltr + '</button>' +
          '<button type="button" class="btn btn-danger btn-sm ' + (imgVal ? '' : 'hidden') + '" style="height:26px;font-size:11px;padding:0 8px" id="sfDelOptImg' + ltr + '">Hapus</button>' +
        '</div>' +
        '<input type="hidden" id="sfOptImgUrl' + ltr + '" value="' + esc(imgVal) + '">' +
        '<div id="sfOptImgPrev' + ltr + '" class="mt-12" style="margin-top:6px">' + (imgVal ? '<img src="' + esc(imgVal) + '" class="opsi-mini-img" data-zoom-s="' + esc(imgVal) + '" data-zoom-lbl="Gambar Opsi ' + ltr + '" alt="Opsi ' + ltr + '">' : '') + '</div>' +
      '</div>';
    }

    var initKatMeta = parseTkaKategoriMeta(s);
    var curSoalMapel = targetPaket ? targetPaket.mapel : (s.mapel || '');
    var kisiOptions = getPusmendikSuggestionsForMapel(curSoalMapel);

    openModal(
      soal ? 'Edit Soal' : ('Tambah Soal ke: ' + (targetPaket ? targetPaket.nama_paket : 'Paket')),
      (targetPaket && !soal ? '<div class="badge badge-info mb-12" style="padding:8px 12px;border-radius:10px">Soal otomatis masuk ke paket: <b>' + esc(targetPaket.nama_paket) + '</b> (' + esc(targetPaket.mapel) + ')</div>' : '') +
      '<form id="soalForm">' +
        '<div class="grid-3">' +
          '<div class="field"><label>Tipe Soal</label><select class="select" id="sfTipe">' +
            '<option value="PG" ' + (s.tipe_soal === 'PG' ? 'selected' : '') + '>PG (Pilihan Ganda)</option>' +
            '<option value="PG_Kompleks" ' + (s.tipe_soal === 'PG_Kompleks' ? 'selected' : '') + '>PG Kompleks (MCMA &gt;1)</option>' +
            '<option value="PGK_Kategori" ' + (s.tipe_soal === 'PGK_Kategori' ? 'selected' : '') + '>PGK Kategori (Tabel Pernyataan)</option>' +
            '<option value="Benar_Salah" ' + (s.tipe_soal === 'Benar_Salah' ? 'selected' : '') + '>Benar / Salah (1 Pernyataan)</option>' +
            '<option value="Isian_Singkat" ' + (s.tipe_soal === 'Isian_Singkat' ? 'selected' : '') + '>Isian Singkat</option>' +
          '</select></div>' +
          '<div class="field"><label for="sfTopik">Indikator Kisi-Kisi Pusmendik</label><input class="input" id="sfTopik" list="sfTopikDatalist" value="' + esc(s.topik_kd) + '" placeholder="Pilih atau ketik indikator resmi TKA SD">' +
            '<datalist id="sfTopikDatalist">' + kisiOptions.map(function (opt) { return '<option value="' + esc(opt) + '"></option>'; }).join('') + '</datalist>' +
          '</div>' +
          '<div class="field"><label>Bobot Skor</label><input class="input" id="sfBobot" type="number" min="1" value="' + esc(s.bobot_skor || 1) + '"></div>' +
        '</div>' +
        '<div class="field"><label>Pertanyaan / Stimulus (Pakai baris kosong Enter 2x antara bacaan &amp; pertanyaan agar tampil Split-Screen di desktop)</label><textarea class="textarea" id="sfTanya" rows="4" placeholder="Ketik wacana dan/atau pertanyaan di sini...">' + esc(s.pertanyaan_html) + '</textarea></div>' +
        '<div class="card mb-16 paste-slot-active" id="sfSoalImgCard" style="padding:12px;background:var(--bg-subtle)">' +
          '<div class="row between" style="gap:8px;flex-wrap:wrap">' +
            '<b>Gambar Badan Soal (Opsional)</b>' +
            '<span class="text-sm text-muted" id="sfPasteHint">Target Ctrl+V aktif: <b>Badan Soal</b></span>' +
          '</div>' +
          '<div class="row mt-12" style="gap:8px;flex-wrap:wrap">' +
            '<label class="btn btn-sm" style="cursor:pointer"><i data-lucide="image-plus"></i> Unggah Gambar Soal<input type="file" id="sfGambarFile" accept="image/*" hidden></label>' +
            '<button type="button" class="btn btn-sm" data-sf-pastetgt="soal">Ctrl+V ke Soal</button>' +
            '<button type="button" class="btn btn-danger btn-sm ' + (s.url_gambar_drive ? '' : 'hidden') + '" id="sfDelImg">Hapus Gambar</button>' +
          '</div>' +
          '<input type="hidden" id="sfGambarUrl" value="' + esc(s.url_gambar_drive) + '">' +
          '<div id="sfGambarPrev" class="mt-12">' + renderZoomableImg(s.url_gambar_drive, 'soal-img-admin', 'Gambar Badan Soal', '') + '</div>' +
        '</div>' +
        '<div class="grid-2 mb-16" id="sfOptsGrid">' +
          optInputCard('A', 1) + optInputCard('B', 2) + optInputCard('C', 3) + optInputCard('D', 4) +
        '</div>' +
        '<div id="sfKatKeyWrap" class="card mb-16 ' + (s.tipe_soal === 'PGK_Kategori' ? '' : 'hidden') + '" style="padding:14px;background:var(--bg-subtle)">' +
          '<div class="row between mb-12" style="gap:8px;flex-wrap:wrap">' +
            '<div><b>Pengaturan Kunci PGK Kategori (Tabel Pernyataan)</b><div class="text-xs text-muted">Pilih pasangan label kategori lalu klik jawaban benar untuk tiap pernyataan terisi.</div></div>' +
            '<select class="select" id="sfKatModeSel" style="max-width:220px;height:34px;font-size:12.5px">' +
              '<option value="BS"' + (!initKatMeta.useSesuai ? ' selected' : '') + '>Benar / Salah</option>' +
              '<option value="STS"' + (initKatMeta.useSesuai ? ' selected' : '') + '>Sesuai / Tidak Sesuai</option>' +
            '</select>' +
          '</div>' +
          '<div id="sfKatKeyRows"></div>' +
        '</div>' +
        '<div class="grid-2">' +
          '<div class="field"><label id="sfKunciLbl">Kunci Jawaban (Mis. B, atau A,C untuk PG Kompleks)</label><input class="input" id="sfKunci" value="' + esc(s.kunci_jawaban) + '" required></div>' +
          '<div class="field"><label>Pembahasan (Opsional)</label><input class="input" id="sfBahas" value="' + esc(s.pembahasan) + '"></div>' +
        '</div>' +
        '<div class="row between mb-12" style="gap:8px">' +
          '<button type="button" class="btn btn-sm" id="btnPrevSingleSoal"><i data-lucide="eye"></i> Cek Tampilan Rapi</button>' +
          '<button class="btn btn-primary" type="submit" style="flex:1">Simpan Soal</button>' +
        '</div>' +
        '<div id="sfLivePreview"></div>' +
      '</form>',
      null,
      true
    );

    function setActivePasteTarget(slot) {
      pasteTargetSlot = slot;
      document.getElementById('sfSoalImgCard').classList.toggle('paste-slot-active', slot === 'soal');
      ['A', 'B', 'C', 'D'].forEach(function (ltr) {
        var el = document.getElementById('sfOptCard' + ltr);
        if (el) el.classList.toggle('paste-slot-active', slot === ltr);
      });
      var hint = document.getElementById('sfPasteHint');
      if (hint) hint.innerHTML = 'Target Ctrl+V aktif: <b>' + (slot === 'soal' ? 'Badan Soal' : ('Opsi ' + slot)) + '</b>';
    }

    async function uploadSoalImageTarget(fileOrBlob, slot) {
      var reqEpoch = ApiClient.getSessionEpoch();
      var reqToken = ApiClient.getToken();
      var formEl = document.getElementById('soalForm');
      toast('Memproses & mengunggah gambar ke Google Drive...', 'info');
      try {
        var compressed = await resizePhotoForUpload(fileOrBlob, 1200, false);
        if (isStaleCall(null, reqEpoch, reqToken) || !document.body.contains(formEl)) return;
        var res = await ApiClient.call('uploadMediaSoal', {
          filename: compressed.filename,
          mimeType: compressed.mimeType,
          base64: compressed.base64
        });
        if (isStaleCall(res, reqEpoch, reqToken) || !document.body.contains(formEl)) return;
        if (!res.success || !res.data || !res.data.url) {
          toast(res.message || 'Gagal mengunggah gambar.', 'err');
          return;
        }
        if (slot === 'soal') {
          document.getElementById('sfGambarUrl').value = res.data.url;
          document.getElementById('sfGambarPrev').innerHTML = renderZoomableImg(res.data.url, 'soal-img-admin', 'Gambar Badan Soal', '');
          bindZoomImgs(document.getElementById('sfGambarPrev'));
          document.getElementById('sfDelImg').classList.remove('hidden');
        } else {
          document.getElementById('sfOptImgUrl' + slot).value = res.data.url;
          document.getElementById('sfOptImgPrev' + slot).innerHTML = '<img src="' + esc(res.data.url) + '" class="opsi-mini-img" data-zoom-s="' + esc(res.data.url) + '" data-zoom-lbl="Gambar Opsi ' + slot + '" alt="Opsi ' + slot + '">';
          bindZoomImgs(document.getElementById('sfOptImgPrev' + slot));
          document.getElementById('sfDelOptImg' + slot).classList.remove('hidden');
        }
        toast('Gambar berhasil diunggah!');
        if (typeof syncSoalEditorMode === 'function') syncSoalEditorMode();
      } catch (err) {
        toast(err.message, 'err');
      }
    }

    bindZoomImgs(document.getElementById('soalForm'));

    document.getElementById('sfGambarFile').onchange = function (ev) {
      var file = ev.target.files[0];
      if (file) uploadSoalImageTarget(file, 'soal');
    };
    document.getElementById('sfDelImg').onclick = function () {
      document.getElementById('sfGambarUrl').value = '';
      document.getElementById('sfGambarPrev').innerHTML = '';
      document.getElementById('sfDelImg').classList.add('hidden');
    };
    document.querySelectorAll('[data-sf-optfile]').forEach(function (inp) {
      inp.onchange = function (ev) {
        var f = ev.target.files[0];
        if (f) uploadSoalImageTarget(f, inp.getAttribute('data-sf-optfile'));
      };
    });
    document.querySelectorAll('[data-sf-pastetgt]').forEach(function (btn) {
      btn.onclick = function () {
        setActivePasteTarget(btn.getAttribute('data-sf-pastetgt'));
        toast('Silakan tekan Ctrl+V untuk menempel gambar ke ' + (pasteTargetSlot === 'soal' ? 'Badan Soal' : ('Opsi ' + pasteTargetSlot)), 'info');
      };
    });
    function syncSoalEditorMode() {
      var tipeEl = document.getElementById('sfTipe');
      var katWrap = document.getElementById('sfKatKeyWrap');
      var katRowsEl = document.getElementById('sfKatKeyRows');
      var katModeSel = document.getElementById('sfKatModeSel');
      var kunciLbl = document.getElementById('sfKunciLbl');
      var kunciInp = document.getElementById('sfKunci');
      if (!tipeEl || !katWrap || !katRowsEl || !katModeSel || !kunciInp) return;

      var tp = tipeEl.value;
      var isKat = (tp === 'PGK_Kategori');
      ['A', 'B', 'C', 'D'].forEach(function (ltr, idx) {
        var lblEl = document.getElementById('sfOptLbl' + ltr);
        var inpEl = document.getElementById('sf' + ltr);
        if (lblEl) {
          lblEl.textContent = isKat
            ? ('Pernyataan ' + (idx + 1) + (idx < 2 ? ' (Wajib)' : ' (Opsional)'))
            : ('Opsi ' + ltr + ' (teks opsional jika pakai gambar)');
        }
        if (inpEl) {
          inpEl.placeholder = isKat ? ('Tulis pernyataan ' + (idx + 1) + '...') : ('Teks pilihan ' + ltr);
        }
      });

      katWrap.classList.toggle('hidden', !isKat);
      if (kunciLbl) {
        kunciLbl.textContent = isKat
          ? 'Kunci Kategori (otomatis terisi dari pilihan di atas)'
          : (tp === 'PG_Kompleks'
            ? 'Kunci PG Kompleks (pisahkan dengan koma, mis. A,C)'
            : (tp === 'Isian_Singkat' ? 'Kunci Jawaban Singkat' : 'Kunci Jawaban (A / B / C / D)'));
      }
      if (!isKat) return;

      var useSesuai = (katModeSel.value === 'STS');
      var lbl1 = useSesuai ? 'Sesuai' : 'Benar';
      var lbl2 = useSesuai ? 'Tidak Sesuai' : 'Salah';
      var val1 = useSesuai ? 'Sesuai' : 'B';
      var val2 = useSesuai ? 'Tidak Sesuai' : 'S';

      var activeStmts = ['A', 'B', 'C', 'D'].map(function (ltr, idx) {
        var txt = (document.getElementById('sf' + ltr) || {}).value || '';
        var img = (document.getElementById('sfOptImgUrl' + ltr) || {}).value || '';
        return { k: ltr, num: idx + 1, txt: txt.trim(), img: img.trim() };
      }).filter(function (st) { return st.txt !== '' || st.img !== ''; });

      if (!activeStmts.length) {
        activeStmts = [
          { k: 'A', num: 1, txt: '(Isi Pernyataan 1)', img: '' },
          { k: 'B', num: 2, txt: '(Isi Pernyataan 2)', img: '' }
        ];
      }

      var rawVals = String(kunciInp.value || '').split(/[,;|]+/).map(function (tok) {
        var n = normalizeTkaKategoriPick(tok, useSesuai);
        return (n === val1 || n === val2) ? n : '';
      });
      var curVals = activeStmts.map(function (_, idx) {
        return rawVals[idx] || val1;
      });
      kunciInp.value = curVals.join(',');

      katRowsEl.innerHTML = activeStmts.map(function (st, ri) {
        var cVal = curVals[ri] || val1;
        return '<div class="row between" style="gap:8px;padding:7px 10px;border-radius:9px;background:var(--bg-surface);border:1px solid var(--border-color);margin-bottom:6px">' +
          '<div style="flex:1;min-width:140px;font-size:12.5px"><b>' + (ri + 1) + '.</b> ' + esc(st.txt || ('Gambar Pernyataan ' + st.num)) + '</div>' +
          '<div class="row" style="gap:6px;flex-shrink:0">' +
            '<button type="button" class="btn btn-sm ' + (cVal === val1 ? 'btn-primary' : '') + '" data-sf-katpick="' + ri + '" data-val="' + esc(val1) + '">' + esc(lbl1) + '</button>' +
            '<button type="button" class="btn btn-sm ' + (cVal === val2 ? 'btn-primary' : '') + '" data-sf-katpick="' + ri + '" data-val="' + esc(val2) + '">' + esc(lbl2) + '</button>' +
          '</div>' +
        '</div>';
      }).join('');

      katRowsEl.querySelectorAll('[data-sf-katpick]').forEach(function (b) {
        b.onclick = function () {
          var idxPick = Number(b.getAttribute('data-sf-katpick'));
          var nextV = b.getAttribute('data-val');
          curVals[idxPick] = nextV;
          kunciInp.value = curVals.join(',');
          syncSoalEditorMode();
        };
      });
    }

    ['A', 'B', 'C', 'D'].forEach(function (ltr) {
      var delBtn = document.getElementById('sfDelOptImg' + ltr);
      if (delBtn) {
        delBtn.onclick = function () {
          document.getElementById('sfOptImgUrl' + ltr).value = '';
          document.getElementById('sfOptImgPrev' + ltr).innerHTML = '';
          delBtn.classList.add('hidden');
          syncSoalEditorMode();
        };
      }
      var txtInp = document.getElementById('sf' + ltr);
      if (txtInp) {
        txtInp.onfocus = function () { setActivePasteTarget(ltr); };
        txtInp.oninput = function () {
          if (document.getElementById('sfTipe').value === 'PGK_Kategori') syncSoalEditorMode();
        };
      }
    });
    document.getElementById('sfTanya').onfocus = function () { setActivePasteTarget('soal'); };

    document.getElementById('sfTipe').onchange = function () {
      if (this.value === 'Benar_Salah') {
        if (!document.getElementById('sfA').value.trim()) document.getElementById('sfA').value = 'Benar';
        if (!document.getElementById('sfB').value.trim()) document.getElementById('sfB').value = 'Salah';
      }
      syncSoalEditorMode();
    };
    var sfKatModeEl = document.getElementById('sfKatModeSel');
    if (sfKatModeEl) {
      sfKatModeEl.onchange = function () {
        var useS = (sfKatModeEl.value === 'STS');
        var curTokens = String(document.getElementById('sfKunci').value || '').split(/[,;|]+/).filter(Boolean);
        document.getElementById('sfKunci').value = curTokens.map(function (tk) {
          var up = tk.trim().toUpperCase();
          var isTrueSide = (up === 'B' || up === 'BENAR' || up === 'SESUAI' || up === 'TRUE' || up === '1');
          return useS ? (isTrueSide ? 'Sesuai' : 'Tidak Sesuai') : (isTrueSide ? 'B' : 'S');
        }).join(',');
        syncSoalEditorMode();
      };
    }
    syncSoalEditorMode();

    document.getElementById('btnPrevSingleSoal').onclick = function () {
      var tp = document.getElementById('sfTipe').value;
      var qTxt = document.getElementById('sfTanya').value;
      var gUrl = document.getElementById('sfGambarUrl').value;
      var kVal = document.getElementById('sfKunci').value;
      var fakeQ = {
        tipe_soal: tp,
        pertanyaan_html: qTxt,
        url_gambar_drive: gUrl,
        opsi_a: FileImporter.cleanOptionText(document.getElementById('sfA').value, 'A'),
        opsi_b: FileImporter.cleanOptionText(document.getElementById('sfB').value, 'B'),
        opsi_c: FileImporter.cleanOptionText(document.getElementById('sfC').value, 'C'),
        opsi_d: FileImporter.cleanOptionText(document.getElementById('sfD').value, 'D'),
        gambar_opsi_a: document.getElementById('sfOptImgUrlA').value,
        gambar_opsi_b: document.getElementById('sfOptImgUrlB').value,
        gambar_opsi_c: document.getElementById('sfOptImgUrlC').value,
        gambar_opsi_d: document.getElementById('sfOptImgUrlD').value,
        kunci_jawaban: kVal
      };
      var tMeta = getTkaTypeMeta(tp, fakeQ);
      var splitPv = splitStimulusAndQuestion(fakeQ);
      var previewOptsHtml = tp === 'Isian_Singkat'
        ? '<div class="mt-12"><span class="badge badge-ok">Kunci Isian: ' + esc(kVal) + '</span></div>'
        : (tp === 'PGK_Kategori'
          ? renderPgkKategoriTableHtml(fakeQ, { interactive: false, showKey: true, fontSize: 13.5 })
          : renderPgOrMcmaOptionsHtml(fakeQ, { interactive: false, showKey: true, fontSize: 14.5, qNo: 1 }));
      var pvEl = document.getElementById('sfLivePreview');
      pvEl.innerHTML =
        '<div class="soal-card-item mt-12">' +
          '<div class="row between mb-12"><span class="text-sm text-muted"><b>Pratinjau Tampilan di Layar Siswa:</b></span><span class="badge badge-info">' + esc(tMeta.badge) + '</span></div>' +
          (splitPv.useSplit
            ? '<div class="exam-split-grid">' +
                '<div class="exam-stim-pane">' +
                  '<div class="exam-stim-head"><i data-lucide="book-open-text"></i> Stimulus / Bacaan</div>' +
                  renderZoomableImg(splitPv.imgUrl, 'soal-img-exam', 'Pratinjau Gambar Soal', splitPv.stimulusHtml ? 'mb-12' : '') +
                  (splitPv.stimulusHtml ? '<div class="soal-text-body" style="font-size:14px">' + formatSoalText(splitPv.stimulusHtml) + '</div>' : '') +
                '</div>' +
                '<div class="exam-q-pane">' +
                  '<div class="tka-type-hint"><i data-lucide="info"></i><span>' + esc(tMeta.hint) + '</span></div>' +
                  (splitPv.questionHtml ? '<div class="soal-text-body mb-12">' + formatSoalText(splitPv.questionHtml) + '</div>' : '') +
                  previewOptsHtml +
                '</div>' +
              '</div>'
            : renderZoomableImg(gUrl, 'soal-img-exam', 'Pratinjau Gambar Soal', 'mb-12') +
              '<div class="tka-type-hint"><i data-lucide="info"></i><span>' + esc(tMeta.hint) + '</span></div>' +
              '<div class="soal-text-body mb-12">' + formatSoalText(qTxt) + '</div>' +
              previewOptsHtml) +
        '</div>';
      bindZoomImgs(pvEl);
      refreshIcons();
    };

    var mb = document.getElementById('modalBody');
    if (mb) {
      mb.onpaste = function (ev) {
        var items = (ev.clipboardData && ev.clipboardData.items) || [];
        for (var i = 0; i < items.length; i++) {
          if (items[i].type && items[i].type.indexOf('image/') === 0) {
            ev.preventDefault();
            var blob = items[i].getAsFile();
            if (blob) uploadSoalImageTarget(blob, pasteTargetSlot);
            return;
          }
        }
      };
    }

    var soalFormEl = document.getElementById('soalForm');
    if (soalFormEl) soalFormEl.onsubmit = function (e) {
      e.preventDefault();
      var tipe = document.getElementById('sfTipe').value;
      var payload = {
        id_soal: s.id_soal,
        targetPaketId: (!s.id_soal && targetPaket) ? targetPaket.id_paket : '',
        mapel: targetPaket ? targetPaket.mapel : s.mapel,
        kategori_paket: targetPaket ? targetPaket.nama_paket : (s.kategori_paket || 'Umum'),
        tipe_soal: tipe,
        topik_kd: document.getElementById('sfTopik').value.trim() || 'Umum',
        bobot_skor: Math.max(1, Number(document.getElementById('sfBobot').value || 1)),
        pertanyaan_html: FileImporter.cleanMultilineText(document.getElementById('sfTanya').value),
        url_gambar_drive: document.getElementById('sfGambarUrl').value,
        opsi_a: FileImporter.cleanOptionText(document.getElementById('sfA').value, 'A'),
        opsi_b: FileImporter.cleanOptionText(document.getElementById('sfB').value, 'B'),
        opsi_c: FileImporter.cleanOptionText(document.getElementById('sfC').value, 'C'),
        opsi_d: FileImporter.cleanOptionText(document.getElementById('sfD').value, 'D'),
        gambar_opsi_a: document.getElementById('sfOptImgUrlA').value,
        gambar_opsi_b: document.getElementById('sfOptImgUrlB').value,
        gambar_opsi_c: document.getElementById('sfOptImgUrlC').value,
        gambar_opsi_d: document.getElementById('sfOptImgUrlD').value,
        kunci_jawaban: FileImporter.normalizeKunciSoal(document.getElementById('sfKunci').value, tipe),
        pembahasan: FileImporter.cleanMultilineText(document.getElementById('sfBahas').value)
      };
      var hasEditorOpt = function (ltr) {
        var lo = ltr.toLowerCase();
        return !!(String(payload['opsi_' + lo] || '').trim() || String(payload['gambar_opsi_' + lo] || '').trim());
      };
      if (tipe === 'PGK_Kategori') {
        var filledStmts = ['A', 'B', 'C', 'D'].filter(hasEditorOpt);
        if (filledStmts.length < 2) {
          toast('Soal PGK Kategori minimal memiliki 2 pernyataan (Pernyataan 1 dan 2).', 'err');
          return;
        }
        var katKeys = String(payload.kunci_jawaban || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
        var invalidKatTok = katKeys.some(function (tok) { return ['B', 'S', 'Sesuai', 'Tidak Sesuai'].indexOf(tok) === -1; });
        if (invalidKatTok || katKeys.length !== filledStmts.length) {
          toast('Kunci PGK Kategori harus lengkap untuk ' + filledStmts.length + ' pernyataan yang terisi.', 'err');
          return;
        }
      } else if (tipe === 'PG' || tipe === 'PG_Kompleks') {
        if (!hasEditorOpt('A') || !hasEditorOpt('B')) {
          toast('Minimal Opsi A dan Opsi B (teks atau gambar) harus terisi.', 'err');
          return;
        }
        if (!payload.kunci_jawaban) {
          toast('Kunci jawaban ' + (tipe === 'PG_Kompleks' ? 'PG Kompleks (mis. A,C)' : 'PG (A–D)') + ' belum valid.', 'err');
          return;
        }
        var missOpt = payload.kunci_jawaban.split(',').filter(Boolean).find(function (ltr) { return !hasEditorOpt(ltr); });
        if (missOpt) {
          toast('Opsi ' + missOpt + ' masih kosong tetapi dipilih sebagai kunci jawaban.', 'err');
          return;
        }
      } else if (!payload.kunci_jawaban) {
        toast('Kunci jawaban wajib diisi.', 'err');
        return;
      }

      var subBtn = soalFormEl.querySelector('button[type="submit"]');
      runWithBtnLock(subBtn, 'Menyimpan soal...', async function () {
        var reqEpoch = ApiClient.getSessionEpoch();
        var reqToken = ApiClient.getToken();
        var res = await ApiClient.call('saveSoal', payload);
        if (isStaleCall(res, reqEpoch, reqToken)) return;
        if (!res || !res.success) { toast((res && res.message) || 'Gagal menyimpan soal.', 'err'); return; }
        closeModal();
        state.paketUI.justSavedBanner = targetPaket ? targetPaket.id_paket : '';
        toast('Soal berhasil disimpan!');
        await refreshBoot(true);
        if (!isStaleCall(null, reqEpoch, reqToken)) renderRoutePage();
      });
    };
  }

  function openBulkImportSoalModal(targetPaket) {
    var parsedRows = [];
    var activePaste = { idx: -1, slot: 'soal' };
    var expandedCards = {};
    var expandAllCards = false;
    var defMapel = targetPaket ? targetPaket.mapel : 'Bahasa Indonesia';
    var defKat = targetPaket ? targetPaket.nama_paket : 'Umum';

    openModal(
      'Import Soal (Word .docx / Excel) → ' + defKat,
      '<div class="row between mb-12" style="gap:8px;flex-wrap:wrap">' +
        '<span class="badge badge-info" style="padding:8px 12px;border-radius:10px">Paket Tujuan: <b>' + esc(defKat) + '</b> (' + esc(defMapel) + ')</span>' +
        '<div class="row" style="gap:6px;flex-wrap:wrap">' +
          '<button class="btn btn-primary btn-sm" id="btnDlTplDocx" type="button"><i data-lucide="download"></i> Template Word (.docx)</button>' +
          '<button class="btn btn-sm" id="btnDlTplSoal" type="button"><i data-lucide="download"></i> Template Excel (.xlsx)</button>' +
        '</div>' +
      '</div>' +
      '<div class="text-sm text-muted mb-12" style="padding:10px 12px;border-radius:10px;background:var(--bg-subtle);line-height:1.55">' +
        '<b>Mendukung Word (.docx) &amp; Excel (.xlsx) Bergambar!</b><br>' +
        '&bull; <b>Word (.docx):</b> Gunakan <i>Template Word (.docx)</i> berbentuk tabel <b>atau</b> format naskah bernomor (<code>1. ... A. ... B. ... Kunci: ...</code>). Gambar yang ditempel di pertanyaan maupun opsi A–D otomatis masuk ke pratinjau! (File <code>.doc</code> lama simpan dulu sebagai <code>.docx</code>).<br>' +
        '&bull; <b>Excel (.xlsx):</b> Sisipkan gambar (<code>Insert &rarr; Pictures</code> / <i>Place in Cell</i> / WPS <code>DISPIMG</code>) tepat di kolom <code>Gambar_Soal</code> atau <code>Gambar_Opsi_A..D</code> pada baris soalnya.' +
      '</div>' +
      '<div class="dropzone mb-16" style="padding:16px">' +
        '<p style="margin:0 0 6px"><b>Pilih File Word (<code>.docx</code>) atau Excel (<code>.xlsx</code>, <code>.xls</code>, <code>.csv</code>)</b></p>' +
        '<input type="file" id="impSoalFile" accept=".docx,.xlsx,.xls,.csv" style="max-width:100%">' +
      '</div>' +
      '<div id="impPreviewArea"></div>',
      '<button class="btn" onclick="document.getElementById(\'modalCloseBtn\').click()">Tutup</button>' +
      '<button class="btn btn-primary" id="btnSaveBatchSoal" disabled>Simpan &amp; Masukkan ke Paket Ini</button>',
      true
    );

    document.getElementById('btnDlTplDocx').onclick = function () {
      Promise.resolve(FileImporter.downloadTemplateSoalDocx(defMapel, defKat)).catch(function (err) {
        toast((err && err.message) || 'Gagal membuat template Word (.docx).', 'err');
      });
    };
    document.getElementById('btnDlTplSoal').onclick = function () {
      FileImporter.downloadTemplateSoal(defMapel, defKat);
    };

    document.getElementById('impSoalFile').onchange = async function (ev) {
      var file = ev.target.files[0];
      if (!file) return;
      var area = document.getElementById('impPreviewArea');
      area.innerHTML = '<div class="skeleton" style="height:120px"></div>';
      try {
        parsedRows = await FileImporter.parseSoalFile(file, defMapel, defKat);
        parsedRows.forEach(function (r, i) {
          r.data.mapel = defMapel;
          r.data.kategori_paket = defKat;
          parsedRows[i] = FileImporter.validateSoalRow(r.data, i);
        });
        activePaste = { idx: parsedRows.length ? 0 : -1, slot: 'soal' };
        expandedCards = {};
        expandAllCards = false;
        drawPreview();
      } catch (err) {
        area.innerHTML = '<div class="badge badge-bad">' + esc(err.message) + '</div>';
      }
    };

    var mb = document.getElementById('modalBody');
    if (mb) {
      mb.onpaste = async function (ev) {
        if (activePaste.idx < 0 || !parsedRows[activePaste.idx]) return;
        var items = (ev.clipboardData && ev.clipboardData.items) || [];
        for (var i = 0; i < items.length; i++) {
          if (items[i].type && items[i].type.indexOf('image/') === 0) {
            ev.preventDefault();
            var blob = items[i].getAsFile();
            if (blob) {
              var pEpoch = ApiClient.getSessionEpoch();
              var pToken = ApiClient.getToken();
              var comp = await resizePhotoForUpload(blob, 1200, false);
              if (isStaleCall(null, pEpoch, pToken) || !document.body.contains(mb) || !parsedRows[activePaste.idx]) return;
              var rowD = parsedRows[activePaste.idx].data;
              if (activePaste.slot === 'soal') {
                rowD._imageBase64 = comp.base64;
                rowD._imageMime = comp.mimeType;
                rowD._imageName = comp.filename;
              } else {
                var sl = activePaste.slot;
                rowD['_imgOpt' + sl] = comp.base64;
                rowD['_imgOpt' + sl + 'Mime'] = comp.mimeType;
                rowD['_imgOpt' + sl + 'Name'] = comp.filename;
              }
              if (!rowD.pertanyaan_html) rowD.pertanyaan_html = 'Perhatikan gambar berikut!';
              revalidate(activePaste.idx);
              toast('Gambar ditempel ke #' + (activePaste.idx + 1) + ' (' + (activePaste.slot === 'soal' ? 'Badan Soal' : ('Opsi ' + activePaste.slot)) + ')!');
            }
            return;
          }
        }
      };
    }

    function drawPreview() {
      var area = document.getElementById('impPreviewArea');
      if (!parsedRows.length) { area.innerHTML = ''; return; }
      var validCount = parsedRows.filter(function (r) { return r.valid; }).length;
      document.getElementById('btnSaveBatchSoal').disabled = validCount === 0;

      area.innerHTML =
        '<div class="row between mb-12" style="gap:8px;flex-wrap:wrap">' +
          '<div class="row" style="gap:8px"><span class="badge badge-ok">Siap Disimpan: ' + validCount + '</span><span class="badge badge-bad">Perlu Perbaikan: ' + (parsedRows.length - validCount) + '</span></div>' +
          '<div class="row" style="gap:8px;flex-wrap:wrap">' +
            '<span class="text-sm text-muted">Klik kolom/opsi lalu <code>Ctrl + V</code> untuk tempel gambar</span>' +
            '<button type="button" class="btn btn-sm" id="btnToggleAllImpCards"><i data-lucide="eye"></i> ' + (expandAllCards ? 'Tutup Semua Kartu' : 'Buka Semua Kartu Pratinjau') + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="tbl-wrap" style="max-height:420px"><table class="tbl"><thead><tr><th>#</th><th>Status</th><th>Gambar Soal</th><th>Pertanyaan &amp; Opsi (Teks + Gambar)</th><th>Tipe &amp; Kunci</th><th>Kartu</th></tr></thead><tbody>' +
        parsedRows.map(function (r, idx) {
          var d = r.data;
          var imgSrc = d._imageBase64 || d.url_gambar_drive;
          var isMulti = d.tipe_soal === 'PG_Kompleks';
          var isKatImp = d.tipe_soal === 'PGK_Kategori';
          var kunciArr = String(d.kunci_jawaban || '').toUpperCase().split(/[,;\s]+/).filter(Boolean);
          var keyHtml = '';
          if (d.tipe_soal === 'Isian_Singkat') {
            keyHtml = '<input class="input" style="height:30px;width:105px" data-imp-k="' + idx + '" value="' + esc(d.kunci_jawaban) + '" placeholder="Jawaban">';
          } else if (isKatImp) {
            var kmImp = parseTkaKategoriMeta(d);
            var katStmts = ['A', 'B', 'C', 'D'].filter(function (ltr) {
              var lo = ltr.toLowerCase();
              return !!(String(d['opsi_' + lo] || '').trim() || d['_imgOpt' + ltr] || d['gambar_opsi_' + lo]);
            });
            var kPartsImp = String(d.kunci_jawaban || '').split(',').map(function (x) {
              return normalizeTkaKategoriPick(x, kmImp.useSesuai);
            });
            keyHtml =
              '<div style="display:grid;gap:4px">' +
                katStmts.map(function (ltr, ri) {
                  var kv = kPartsImp[ri] || '';
                  return '<div class="row" style="gap:4px;align-items:center">' +
                    '<span class="text-xs text-muted" style="min-width:18px">P' + (ri + 1) + ':</span>' +
                    '<button type="button" class="btn btn-sm ' + (kv === kmImp.val1 ? 'btn-primary' : '') + '" style="height:24px;font-size:10.5px;padding:0 7px" data-imp-katpick="' + idx + '" data-krow="' + ri + '" data-kval="' + esc(kmImp.val1) + '">' + esc(kmImp.useSesuai ? 'Sesuai' : 'B') + '</button>' +
                    '<button type="button" class="btn btn-sm ' + (kv === kmImp.val2 ? 'btn-primary' : '') + '" style="height:24px;font-size:10.5px;padding:0 7px" data-imp-katpick="' + idx + '" data-krow="' + ri + '" data-kval="' + esc(kmImp.val2) + '">' + esc(kmImp.useSesuai ? 'T.Sesuai' : 'S') + '</button>' +
                  '</div>';
                }).join('') +
                '<button type="button" class="btn btn-sm" style="height:22px;font-size:10px;padding:0 6px;margin-top:2px" data-imp-katmode="' + idx + '">' + (kmImp.useSesuai ? 'Ubah ke Benar/Salah' : 'Ubah ke Sesuai/T.Sesuai') + '</button>' +
              '</div>';
          } else {
            var letters = d.tipe_soal === 'Benar_Salah' ? ['A', 'B'] : ['A', 'B', 'C', 'D'];
            keyHtml = '<div class="key-pill-group">' + letters.map(function (k) {
              var on = isMulti ? (kunciArr.indexOf(k) > -1) : (d.kunci_jawaban === k);
              return '<button type="button" class="key-pill ' + (on ? 'selected' : '') + '" data-imp-kpill="' + idx + '" data-kval="' + k + '">' + k + '</button>';
            }).join('') + '</div>';
          }

          var opsEditHtml = d.tipe_soal === 'Isian_Singkat' ? '' : (
            '<div class="grid-2" style="gap:6px;margin-top:6px">' +
              ['A', 'B', 'C', 'D'].slice(0, d.tipe_soal === 'Benar_Salah' ? 2 : 4).map(function (ltr, ltrIdx) {
                var lo = ltr.toLowerCase();
                var val = d['opsi_' + lo] || '';
                var optImg = d['_imgOpt' + ltr] || d['gambar_opsi_' + lo] || '';
                var isActSlot = (activePaste.idx === idx && activePaste.slot === ltr);
                return '<div style="padding:6px;border-radius:8px;border:1px solid var(--border-color);background:var(--bg-surface)" class="' + (isActSlot ? 'paste-slot-active' : '') + '">' +
                  '<input class="input" style="height:26px;font-size:12px;margin-bottom:4px" data-imp-opt="' + idx + '" data-opt-ltr="' + ltr + '" value="' + esc(val) + '" placeholder="' + (isKatImp ? ('Pernyataan ' + (ltrIdx + 1)) : ('Opsi ' + ltr + ' (opsional jika gbr)')) + '">' +
                  (optImg ? '<div style="margin-bottom:4px"><img src="' + esc(optImg) + '" class="img-thumb-preview" style="height:44px" data-zoom-optimg="' + idx + '" data-opt-ltr="' + ltr + '"></div>' : '') +
                  '<div class="row" style="gap:3px">' +
                    '<label class="btn btn-sm" style="height:22px;font-size:10.5px;padding:0 6px">' + (optImg ? 'Ganti' : '+ Gbr ' + ltr) + '<input type="file" accept="image/*" hidden data-imp-optimg="' + idx + '" data-opt-ltr="' + ltr + '"></label>' +
                    '<button type="button" class="btn btn-sm" style="height:22px;font-size:10.5px;padding:0 6px" data-imp-slot="' + idx + '" data-slot="' + ltr + '">Ctrl+V</button>' +
                    (optImg ? '<button type="button" class="btn btn-danger btn-sm" style="height:22px;font-size:10.5px;padding:0 5px" data-imp-deloptimg="' + idx + '" data-opt-ltr="' + ltr + '">×</button>' : '') +
                  '</div>' +
                '</div>';
              }).join('') +
            '</div>'
          );

          var rowCls = (idx === activePaste.idx ? 'imp-row-active ' : '');
          var isCardOpen = expandAllCards || !!expandedCards[idx];
          var cardPreviewHtml = isCardOpen
            ? '<tr><td colspan="6" style="background:var(--bg-surface)"><div class="soal-card-item">' +
                '<div class="row between mb-12"><span class="badge badge-info">Pratinjau Siswa — Soal #' + r.rowNum + ' (' + esc(getTkaTypeMeta(d.tipe_soal, d).badge) + ')</span><button type="button" class="btn btn-sm" data-imp-prev="' + idx + '">Tutup Pratinjau</button></div>' +
                renderZoomableImg(imgSrc, 'soal-img-admin', 'Pratinjau Gambar Soal #' + r.rowNum, 'mb-12') +
                '<div class="soal-text-body">' + formatSoalText(d.pertanyaan_html) + '</div>' +
                (d.tipe_soal === 'Isian_Singkat'
                  ? '<div class="mt-12"><span class="badge badge-ok">Kunci Isian: ' + esc(d.kunci_jawaban) + '</span></div>'
                  : (isKatImp
                    ? '<div class="mt-12">' + renderPgkKategoriTableHtml(d, { interactive: false, showKey: true, fontSize: 13 }) + '</div>'
                    : '<div class="opsi-grid-mini">' + ['A', 'B', 'C', 'D'].map(function (ltr) {
                        var lo = ltr.toLowerCase();
                        var ov = d['opsi_' + lo];
                        var oImg = d['_imgOpt' + ltr] || d['gambar_opsi_' + lo];
                        if (!ov && !oImg) return '';
                        var isK = kunciArr.indexOf(ltr) > -1;
                        return '<div class="opsi-mini ' + (isK ? 'is-key' : '') + '"><div><b>' + (isMulti ? '☐ ' : '') + ltr + '.</b> ' + esc(ov || '') + (isK ? ' ✓' : '') + '</div>' +
                          (oImg ? '<img src="' + esc(oImg) + '" class="opsi-mini-img" data-zoom-s="' + esc(oImg) + '" data-zoom-lbl="Opsi ' + ltr + ' (Soal #' + r.rowNum + ')" alt="Opsi">' : '') +
                        '</div>';
                      }).join('') + '</div>')) +
                (d.pembahasan ? '<div class="text-sm text-muted mt-12"><b>Pembahasan:</b> ' + esc(d.pembahasan) + '</div>' : '') +
              '</div></td></tr>'
            : '';

          return '<tr class="' + rowCls + '" data-imp-row="' + idx + '" style="background:' + (r.valid ? '' : 'var(--bad-bg)') + '">' +
            '<td><b>' + r.rowNum + '</b></td>' +
            '<td style="min-width:120px">' + (r.valid ? '<span class="badge badge-ok">Rapi &amp; Valid</span>' : '<span class="badge badge-bad" style="white-space:normal">' + esc(r.errors.join('; ')) + '</span>') + '</td>' +
            '<td style="min-width:105px">' +
              (imgSrc ? '<div><img src="' + esc(imgSrc) + '" class="img-thumb-preview" style="margin-bottom:4px" data-zoom-imp="' + idx + '"></div>' : '') +
              '<div class="row" style="gap:4px">' +
                '<label class="btn btn-sm" style="height:26px;font-size:11px;padding:0 8px">' + (imgSrc ? 'Ganti' : '+ Gambar') + '<input type="file" accept="image/*" hidden data-imp-img="' + idx + '"></label>' +
                (imgSrc ? '<button type="button" class="btn btn-danger btn-sm" style="height:26px;font-size:11px;padding:0 6px" data-imp-delimg="' + idx + '">×</button>' : '') +
              '</div>' +
            '</td>' +
            '<td style="min-width:300px">' +
              '<textarea class="textarea" rows="2" style="min-height:54px;font-size:12.5px" data-imp-q="' + idx + '">' + esc(d.pertanyaan_html) + '</textarea>' +
              opsEditHtml +
              '<input class="input" style="height:26px;font-size:11.5px;margin-top:4px" data-imp-bh="' + idx + '" value="' + esc(d.pembahasan) + '" placeholder="Pembahasan (opsional)">' +
            '</td>' +
            '<td style="min-width:130px">' +
              '<select class="select mb-12" style="height:30px;font-size:12px" data-imp-t="' + idx + '">' +
                ['PG', 'PG_Kompleks', 'PGK_Kategori', 'Benar_Salah', 'Isian_Singkat'].map(function (tp) {
                  return '<option value="' + tp + '" ' + (d.tipe_soal === tp ? 'selected' : '') + '>' + tp + '</option>';
                }).join('') +
              '</select>' +
              keyHtml +
            '</td>' +
            '<td><button type="button" class="btn btn-sm" data-imp-prev="' + idx + '">Kartu</button></td>' +
          '</tr>' + cardPreviewHtml;
        }).join('') +
        '</tbody></table></div>';

      area.querySelectorAll('[data-imp-row]').forEach(function (tr) {
        tr.onclick = function () {
          var nextIdx = Number(tr.getAttribute('data-imp-row'));
          if (activePaste.idx !== nextIdx || activePaste.slot !== 'soal') {
            activePaste = { idx: nextIdx, slot: 'soal' };
            area.querySelectorAll('[data-imp-row]').forEach(function (el) { el.classList.remove('imp-row-active'); });
            tr.classList.add('imp-row-active');
          }
        };
      });
      area.querySelectorAll('[data-imp-slot]').forEach(function (btn) {
        btn.onclick = function (ev) {
          ev.stopPropagation();
          activePaste = { idx: Number(btn.getAttribute('data-imp-slot')), slot: btn.getAttribute('data-slot') };
          drawPreview();
          toast('Tekan Ctrl+V untuk menempel gambar ke Soal #' + (activePaste.idx + 1) + ' Opsi ' + activePaste.slot, 'info');
        };
      });
      var toggleAllBtn = document.getElementById('btnToggleAllImpCards');
      if (toggleAllBtn) {
        toggleAllBtn.onclick = function () {
          expandAllCards = !expandAllCards;
          if (!expandAllCards) expandedCards = {};
          drawPreview();
        };
      }
      area.querySelectorAll('[data-imp-prev]').forEach(function (btn) {
        btn.onclick = function (ev) {
          ev.stopPropagation();
          var i = Number(btn.getAttribute('data-imp-prev'));
          if (expandAllCards) {
            expandAllCards = false;
            parsedRows.forEach(function (_, idx2) { expandedCards[idx2] = (idx2 !== i); });
          } else {
            expandedCards[i] = !expandedCards[i];
          }
          drawPreview();
        };
      });
      bindZoomImgs(area);
      area.querySelectorAll('[data-zoom-imp]').forEach(function (img) {
        img.onclick = function (ev) {
          ev.stopPropagation();
          var row = parsedRows[Number(img.getAttribute('data-zoom-imp'))].data;
          openImageLightbox(row._imageBase64 || row.url_gambar_drive, 'Pratinjau Gambar Soal #' + (Number(img.getAttribute('data-zoom-imp')) + 1));
        };
      });
      area.querySelectorAll('[data-zoom-optimg]').forEach(function (img) {
        img.onclick = function (ev) {
          ev.stopPropagation();
          var idx = Number(img.getAttribute('data-zoom-optimg'));
          var ltr = img.getAttribute('data-opt-ltr');
          var row = parsedRows[idx].data;
          openImageLightbox(row['_imgOpt' + ltr] || row['gambar_opsi_' + ltr.toLowerCase()], 'Pratinjau Gambar Opsi ' + ltr + ' (Soal #' + (idx + 1) + ')');
        };
      });
      area.querySelectorAll('[data-imp-img]').forEach(function (inp) {
        inp.onchange = async function (ev) {
          var f = ev.target.files[0]; if (!f) return;
          var i = Number(inp.getAttribute('data-imp-img'));
          var comp = await resizePhotoForUpload(f, 1200, false);
          parsedRows[i].data._imageBase64 = comp.base64;
          parsedRows[i].data._imageMime = comp.mimeType;
          parsedRows[i].data._imageName = comp.filename;
          if (!parsedRows[i].data.pertanyaan_html) parsedRows[i].data.pertanyaan_html = 'Perhatikan gambar soal berikut!';
          revalidate(i);
        };
      });
      area.querySelectorAll('[data-imp-delimg]').forEach(function (btn) {
        btn.onclick = function (ev) {
          ev.stopPropagation();
          var i = Number(btn.getAttribute('data-imp-delimg'));
          parsedRows[i].data._imageBase64 = '';
          parsedRows[i].data.url_gambar_drive = '';
          revalidate(i);
        };
      });
      area.querySelectorAll('[data-imp-optimg]').forEach(function (inp) {
        inp.onchange = async function (ev) {
          var f = ev.target.files[0]; if (!f) return;
          var i = Number(inp.getAttribute('data-imp-optimg'));
          var ltr = inp.getAttribute('data-opt-ltr');
          var comp = await resizePhotoForUpload(f, 1200, false);
          parsedRows[i].data['_imgOpt' + ltr] = comp.base64;
          parsedRows[i].data['_imgOpt' + ltr + 'Mime'] = comp.mimeType;
          parsedRows[i].data['_imgOpt' + ltr + 'Name'] = comp.filename;
          revalidate(i);
        };
      });
      area.querySelectorAll('[data-imp-deloptimg]').forEach(function (btn) {
        btn.onclick = function (ev) {
          ev.stopPropagation();
          var i = Number(btn.getAttribute('data-imp-deloptimg'));
          var ltr = btn.getAttribute('data-opt-ltr');
          parsedRows[i].data['_imgOpt' + ltr] = '';
          parsedRows[i].data['gambar_opsi_' + ltr.toLowerCase()] = '';
          revalidate(i);
        };
      });
      area.querySelectorAll('[data-imp-q]').forEach(function (inp) {
        inp.onchange = function () {
          var i = Number(inp.getAttribute('data-imp-q'));
          parsedRows[i].data.pertanyaan_html = FileImporter.cleanMultilineText(inp.value);
          revalidate(i);
        };
      });
      area.querySelectorAll('[data-imp-opt]').forEach(function (inp) {
        inp.onfocus = function () {
          activePaste = { idx: Number(inp.getAttribute('data-imp-opt')), slot: inp.getAttribute('data-opt-ltr') };
        };
        inp.onchange = function () {
          var i = Number(inp.getAttribute('data-imp-opt'));
          var ltr = inp.getAttribute('data-opt-ltr');
          parsedRows[i].data['opsi_' + ltr.toLowerCase()] = FileImporter.cleanOptionText(inp.value, ltr);
          revalidate(i);
        };
      });
      area.querySelectorAll('[data-imp-bh]').forEach(function (inp) {
        inp.onchange = function () {
          var i = Number(inp.getAttribute('data-imp-bh'));
          parsedRows[i].data.pembahasan = FileImporter.cleanMultilineText(inp.value);
        };
      });
      area.querySelectorAll('[data-imp-t]').forEach(function (sel) {
        sel.onchange = function () {
          var i = Number(sel.getAttribute('data-imp-t'));
          var rowD = parsedRows[i].data;
          rowD.tipe_soal = sel.value;
          if (sel.value === 'PGK_Kategori') {
            var stCnt = ['A', 'B', 'C', 'D'].filter(function (ltr) {
              var lo = ltr.toLowerCase();
              return !!(String(rowD['opsi_' + lo] || '').trim() || rowD['_imgOpt' + ltr] || rowD['gambar_opsi_' + lo]);
            }).length || 2;
            var curKs = String(rowD.kunci_jawaban || '').split(',').filter(Boolean);
            var validAlready = curKs.length === stCnt && curKs.every(function (tk) {
              return ['B', 'S', 'Sesuai', 'Tidak Sesuai'].indexOf(tk) > -1;
            });
            if (!validAlready) {
              var defs = [];
              for (var sIdx = 0; sIdx < stCnt; sIdx++) defs.push(sIdx % 2 === 0 ? 'B' : 'S');
              rowD.kunci_jawaban = defs.join(',');
            }
          }
          revalidate(i);
        };
      });
      area.querySelectorAll('[data-imp-k]').forEach(function (inp) {
        inp.onchange = function () {
          var i = Number(inp.getAttribute('data-imp-k'));
          parsedRows[i].data.kunci_jawaban = inp.value.trim();
          revalidate(i);
        };
      });
      area.querySelectorAll('[data-imp-katpick]').forEach(function (btn) {
        btn.onclick = function (ev) {
          ev.stopPropagation();
          var i = Number(btn.getAttribute('data-imp-katpick'));
          var rIdx = Number(btn.getAttribute('data-krow'));
          var nextV = btn.getAttribute('data-kval');
          var rowD = parsedRows[i].data;
          var km = parseTkaKategoriMeta(rowD);
          var stCnt = ['A', 'B', 'C', 'D'].filter(function (ltr) {
            var lo = ltr.toLowerCase();
            return !!(String(rowD['opsi_' + lo] || '').trim() || rowD['_imgOpt' + ltr] || rowD['gambar_opsi_' + lo]);
          }).length || 2;
          var cur = String(rowD.kunci_jawaban || '').split(',').map(function (x) {
            return normalizeTkaKategoriPick(x, km.useSesuai);
          });
          while (cur.length < stCnt) cur.push(km.val1);
          cur = cur.slice(0, stCnt);
          cur[rIdx] = nextV;
          rowD.kunci_jawaban = cur.join(',');
          revalidate(i);
        };
      });
      area.querySelectorAll('[data-imp-katmode]').forEach(function (btn) {
        btn.onclick = function (ev) {
          ev.stopPropagation();
          var i = Number(btn.getAttribute('data-imp-katmode'));
          var rowD = parsedRows[i].data;
          var wasSesuai = parseTkaKategoriMeta(rowD).useSesuai;
          var nextSesuai = !wasSesuai;
          var cur = String(rowD.kunci_jawaban || '').split(',').filter(Boolean);
          rowD.kunci_jawaban = cur.map(function (tk) {
            var up = String(tk || '').trim().toUpperCase();
            var isT = (up === 'B' || up === 'BENAR' || up === 'SESUAI' || up === 'TRUE' || up === '1');
            return nextSesuai ? (isT ? 'Sesuai' : 'Tidak Sesuai') : (isT ? 'B' : 'S');
          }).join(',');
          revalidate(i);
        };
      });
      area.querySelectorAll('[data-imp-kpill]').forEach(function (btn) {
        btn.onclick = function (ev) {
          ev.stopPropagation();
          var i = Number(btn.getAttribute('data-imp-kpill'));
          var k = btn.getAttribute('data-kval');
          if (parsedRows[i].data.tipe_soal === 'PG_Kompleks') {
            var cur = String(parsedRows[i].data.kunci_jawaban || '').split(',').filter(Boolean);
            var pos = cur.indexOf(k);
            if (pos > -1) cur.splice(pos, 1); else cur.push(k);
            parsedRows[i].data.kunci_jawaban = cur.sort().join(',');
          } else {
            parsedRows[i].data.kunci_jawaban = k;
          }
          revalidate(i);
        };
      });
      refreshIcons();
    }

    function revalidate(i) {
      parsedRows[i] = FileImporter.validateSoalRow(parsedRows[i].data, i);
      drawPreview();
    }

    document.getElementById('btnSaveBatchSoal').onclick = async function () {
      var reqEpoch = ApiClient.getSessionEpoch();
      var reqToken = ApiClient.getToken();
      var validItems = parsedRows.filter(function (r) { return r.valid; }).map(function (r) { return Object.assign({}, r.data); });
      if (!validItems.length) return;
      var btn = document.getElementById('btnSaveBatchSoal');
      btn.disabled = true;

      var uploadTasks = [];
      validItems.forEach(function (it) {
        if (it._imageBase64 && !it.url_gambar_drive) {
          uploadTasks.push({ item: it, field: 'url_gambar_drive', b64: it._imageBase64, mime: it._imageMime, name: it._imageName });
        }
        ['A', 'B', 'C', 'D'].forEach(function (ltr) {
          var lo = ltr.toLowerCase();
          if (it['_imgOpt' + ltr] && !it['gambar_opsi_' + lo]) {
            uploadTasks.push({
              item: it, field: 'gambar_opsi_' + lo,
              b64: it['_imgOpt' + ltr], mime: it['_imgOpt' + ltr + 'Mime'], name: it['_imgOpt' + ltr + 'Name']
            });
          }
        });
      });

      if (uploadTasks.length) {
        var doneUp = 0;
        for (var i = 0; i < uploadTasks.length; i += 3) {
          if (isStaleCall(null, reqEpoch, reqToken)) return;
          var batch = uploadTasks.slice(i, i + 3);
          btn.textContent = 'Mengunggah gambar ' + Math.min(doneUp + batch.length, uploadTasks.length) + '/' + uploadTasks.length + '...';
          await Promise.all(batch.map(async function (t) {
            var up = await ApiClient.call('uploadMediaSoal', {
              filename: t.name || ('soal_' + Date.now() + '.png'),
              mimeType: t.mime || 'image/png',
              base64: t.b64
            });
            if (!isStaleCall(up, reqEpoch, reqToken) && up.success && up.data && up.data.url) {
              t.item[t.field] = up.data.url;
            }
          }));
          if (isStaleCall(null, reqEpoch, reqToken)) return;
          doneUp += batch.length;
        }
      }

      var cleanList = validItems.map(function (it) {
        delete it._imageBase64;
        delete it._imageMime;
        delete it._imageName;
        ['A', 'B', 'C', 'D'].forEach(function (ltr) {
          delete it['_imgOpt' + ltr];
          delete it['_imgOpt' + ltr + 'Mime'];
          delete it['_imgOpt' + ltr + 'Name'];
        });
        return it;
      });

      btn.textContent = 'Menyimpan soal...';
      var res = await ApiClient.call('importSoalBatch', {
        soalList: cleanList,
        targetPaketId: targetPaket ? targetPaket.id_paket : '',
        defaultMapel: defMapel,
        kategori_paket: defKat
      });
      if (isStaleCall(res, reqEpoch, reqToken)) return;
      if (!res.success) { toast(res.message, 'err'); btn.disabled = false; btn.textContent = 'Simpan & Masukkan ke Paket Ini'; return; }
      closeModal();
      state.paketUI.justSavedBanner = targetPaket ? targetPaket.id_paket : '';
      toast(res.message);
      await refreshBoot(true);
      if (!isStaleCall(null, reqEpoch, reqToken)) renderRoutePage();
    };
  }

  // ============================================
  // HALAMAN 5: MONITORING UJIAN, TOKEN & RIWAYAT PESERTA
  // ============================================
  function renderProktorRoom(c) {
    var user = state.boot.user;
    var isSuper = user.role === 'Super Admin';
    var pakets = state.boot.pakets || [];
    var mon = (!isSuper || !state.proktorFilterSekolah) ? (state.boot.proktorMonitor || null) : null;
    c.innerHTML =
      '<div class="card mb-16">' +
        '<div class="row between" style="gap:12px;flex-wrap:wrap">' +
          '<div>' +
            '<h3 style="font-size:18px">Monitoring Ujian, Token &amp; Riwayat Peserta</h3>' +
            '<p class="text-sm text-muted" style="margin:2px 0 0">' + (isSuper
              ? 'Pantau jam login, waktu mulai-selesai, durasi, dan riwayat pengerjaan peserta se-Indonesia.'
              : 'Pantau siswa ' + esc(user.nama_sekolah || 'sekolah Anda') + ': jam login, waktu mulai-selesai, token sesi, serta bantu reset sandi/login.') + '</p>' +
          '</div>' +
          '<div class="row" style="gap:8px;flex-wrap:wrap">' +
            (isSuper ? '<select class="select" id="prokSekSel" style="max-width:240px">' + schoolOptionsHtml(state.proktorFilterSekolah) + '</select>' : '') +
            '<select class="select" id="prokPaketSel" style="max-width:270px">' +
              pakets.map(function (p) { return '<option value="' + esc(p.id_paket) + '">' + esc(p.nama_paket) + '</option>'; }).join('') +
            '</select>' +
            '<button class="btn btn-sm" id="btnRefreshProk" type="button"><i data-lucide="refresh-cw"></i> Segarkan</button>' +
          '</div>' +
        '</div>' +
        '<div class="text-sm text-muted mt-12" style="padding:10px 12px;border-radius:10px;background:var(--bg-subtle)">' +
          '<b>Langkah Cepat:</b> 1) Pilih paket ujian • 2) Terbitkan token &amp; klik <b>Mode Proyektor</b> untuk ditampilkan di kelas • 3) Cek <b>Login Terakhir</b> &amp; <b>Riwayat</b> untuk memantau siswa jika mengakses dari rumah • 4) Gunakan <b>Reset Sandi</b> / <b>Reset Login</b> jika siswa terkendala.' +
        '</div>' +
      '</div>' +
      '<div id="proktorBody"><div class="skeleton" style="height:220px"></div></div>';

    async function loadMonitor() {
      var reqEpoch = ApiClient.getSessionEpoch();
      var reqToken = ApiClient.getToken();
      var reqSeq = ++proktorReqSeq;
      var idP = document.getElementById('prokPaketSel') ? document.getElementById('prokPaketSel').value : '';
      var idSek = document.getElementById('prokSekSel') ? document.getElementById('prokSekSel').value : '';
      if (isSuper) state.proktorFilterSekolah = idSek;
      var res = await ApiClient.call('getProktorMonitoring', { id_paket: idP, id_sekolah: idSek });
      if (isStaleCall(res, reqEpoch, reqToken) || reqSeq !== proktorReqSeq || !document.getElementById('proktorBody')) return;
      if (!res.success) return;
      mon = res.data;
      drawMonitor();
    }

    function openRiwayatModal(u) {
      var list = u.riwayat_sesi || [];
      var rowsHtml = !list.length
        ? '<p class="text-muted">Siswa ini belum pernah membuka paket ujian ini.</p>'
        : '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Percobaan</th><th>Status</th><th>Waktu Mulai</th><th>Waktu Selesai</th><th>Durasi</th><th>Terjawab</th><th>Pindah Tab</th><th>Skor</th></tr></thead><tbody>' +
          list.map(function (rw) {
            var stCls = rw.status_sesi === 'Selesai' ? 'badge-ok' : 'badge-warn';
            return '<tr>' +
              '<td><span class="badge badge-info">#' + esc(rw.percobaan_ke || 1) + '</span></td>' +
              '<td><span class="badge ' + stCls + '">' + esc(String(rw.status_sesi || '').replace('_', ' ')) + '</span></td>' +
              '<td>' + esc(fmtShortTime(rw.waktu_mulai)) + '</td>' +
              '<td>' + esc(fmtShortTime(rw.waktu_selesai)) + '</td>' +
              '<td>' + esc(fmtDurSec(rw.durasi_detik)) + '</td>' +
              '<td>' + esc(rw.terjawab) + '/' + esc(rw.total_soal) + '</td>' +
              '<td>' + (rw.jumlah_pelanggaran > 0 ? '<span class="badge badge-bad">' + rw.jumlah_pelanggaran + 'x</span>' : '-') + '</td>' +
              '<td><b>' + (rw.skor_akhir !== null ? esc(rw.skor_akhir) : '-') + '</b></td>' +
            '</tr>';
          }).join('') +
          '</tbody></table></div>';

      openModal(
        'Riwayat Pengerjaan: ' + u.nama_lengkap,
        '<div class="row between mb-16" style="padding:10px 12px;border-radius:10px;background:var(--bg-subtle);flex-wrap:wrap;gap:8px">' +
          '<div><b>NISN:</b> <code>' + esc(u.username_nisn) + '</code> • <b>Kelas:</b> ' + esc(u.kelas_rombel || '-') + '</div>' +
          '<div><b>Login Terakhir Akun:</b> ' + esc(fmtShortTime(u.last_login)) + '</div>' +
        '</div>' +
        rowsHtml,
        null,
        true
      );
    }

    function drawMonitor() {
      var body = document.getElementById('proktorBody');
      if (!body) return;
      if (!mon || !mon.paket) {
        body.innerHTML = '<div class="card empty-state"><p>Belum ada paket ujian untuk dipantau.</p></div>';
        return;
      }
      var p = mon.paket;
      var pktSelEl = document.getElementById('prokPaketSel');
      if (pktSelEl && p.id_paket && pktSelEl.value !== p.id_paket) {
        pktSelEl.value = p.id_paket;
      }
      var peserta = mon.peserta || [];
      var permReqs = mon.permintaan_reset || [];
      var cntDone = peserta.filter(function (x) { return x.status_sesi === 'Selesai'; }).length;
      var cntRun = peserta.filter(function (x) { return x.status_sesi === 'Sedang_Mengerjakan'; }).length;
      var cntWait = peserta.length - cntDone - cntRun;
      var idSek = document.getElementById('prokSekSel') ? document.getElementById('prokSekSel').value : '';
      var showSekCol = isSuper && !idSek;

      // Daftar kelas unik untuk filter lokal
      var kelasMap = {};
      peserta.forEach(function (u) { if (u.kelas_rombel) kelasMap[u.kelas_rombel] = true; });
      var kelasList = Object.keys(kelasMap).sort();

      var pf = state.proktorFilter || { q: '', kelas: '', status: '' };
      var qLow = String(pf.q || '').toLowerCase();
      var shownPeserta = peserta.filter(function (u) {
        if (pf.kelas && String(u.kelas_rombel || '') !== pf.kelas) return false;
        if (pf.status && String(u.status_sesi || '') !== pf.status) return false;
        if (qLow && (String(u.nama_lengkap) + ' ' + String(u.username_nisn) + ' ' + String(u.kelas_rombel || '') + ' ' + String(u.nama_sekolah || '')).toLowerCase().indexOf(qLow) === -1) return false;
        return true;
      });

      var permHtml = permReqs.length
        ? '<div class="card mb-16" style="border-left:4px solid #F59E0B;background:var(--kpi-amber-bg)">' +
            '<div class="card-head" style="margin-bottom:8px"><h3>🔔 Permintaan Lupa Kata Sandi (' + permReqs.length + ')</h3><span class="badge badge-warn">Otomatis hilang setelah direset</span></div>' +
            '<div style="display:grid;gap:8px">' +
              permReqs.map(function (rq) {
                return '<div class="row between" style="padding:8px 10px;border-radius:10px;background:var(--bg-surface);gap:8px;flex-wrap:wrap">' +
                  '<div><b>' + esc(rq.nama_lengkap) + '</b> (<code>' + esc(rq.username_nisn) + '</code>' + (rq.kelas_rombel ? ' • Kelas ' + esc(rq.kelas_rombel) : '') + ')' +
                    '<div class="text-sm text-muted">' + esc(fmtShortTime(rq.waktu)) + (rq.catatan ? ' • "' + esc(rq.catatan) + '"' : '') + '</div></div>' +
                  (rq.id_user
                    ? '<button class="btn btn-primary btn-sm" data-rst-pw="' + esc(rq.id_user) + '">Buat Sandi Sementara</button>'
                    : '<span class="badge badge-draft">Belum terdaftar</span>') +
                '</div>';
              }).join('') +
            '</div>' +
          '</div>'
        : '';

      var canToggleSek = (!isSuper || !!idSek);
      var isSekAktif = p.status_paket === 'Aktif';
      var tokenMainTxt = p.wajib_token === false ? 'BEBAS TOKEN' : (p.token_ujian || 'BELUM AKTIF');

      var isDemoProk = !!(state.boot && state.boot.user && state.boot.user.is_demo);
      body.innerHTML =
        permHtml +
        (isDemoProk ? '<div class="badge badge-warn mb-16" style="padding:10px 14px;border-radius:10px;white-space:normal;display:flex"><b>Mode Demo Baca-Saja:</b> Pengubahan token, buka/tutup sesi, dan reset akun dinonaktifkan pada akun demo.</div>' : '') +
        (p.needs_activation ? '<div class="card mb-16" style="border-left:4px solid #F59E0B"><div class="row between" style="gap:8px;flex-wrap:wrap"><span><b>Paket ini belum diaktifkan untuk sekolah Anda.</b> Klik tombol di samping untuk menerbitkan token &amp; membuka akses siswa.</span><button class="btn btn-primary btn-sm" id="btnQuickActivateProk"' + (isDemoProk ? ' disabled' : '') + '>Aktifkan &amp; Buat Token</button></div></div>' : '') +
        '<div class="grid-2 mb-20">' +
          '<div class="card" style="background:var(--brand-primary);color:#FFFFFF">' +
            '<div class="row between" style="gap:10px;flex-wrap:wrap;align-items:flex-start">' +
              '<div>' +
                '<div class="row" style="gap:6px;margin-bottom:4px;flex-wrap:wrap">' +
                  '<span style="font-size:12px;opacity:.85">TOKEN SESI UJIAN</span>' +
                  '<span class="badge" style="background:rgba(255,255,255,.18);color:#fff">' + (p.wajib_token === false ? 'Tanpa Token' : 'Wajib Token') + '</span>' +
                  '<span class="badge" style="background:rgba(255,255,255,.18);color:#fff">' + (p.izinkan_ulang !== false ? 'Boleh Ulang' : '1x Saja') + '</span>' +
                '</div>' +
                '<div style="font-size:30px;font-weight:800;letter-spacing:.12em">' + esc(tokenMainTxt) + '</div>' +
              '</div>' +
              '<div class="row" style="gap:6px;flex-wrap:wrap">' +
                '<button class="btn btn-primary btn-sm" id="btnRotateToken"' + (isDemoProk ? ' disabled' : '') + '><i data-lucide="refresh-cw"></i> ' + (p.needs_activation ? 'Terbitkan' : 'Acak Token') + '</button>' +
                '<button class="btn btn-sm" id="btnProyektorToken" style="background:rgba(255,255,255,.18);color:#fff;border-color:rgba(255,255,255,.3)">Mode Proyektor</button>' +
                (canToggleSek ? '<button class="btn btn-sm" id="btnToggleSekSesi"' + (isDemoProk ? ' disabled' : '') + ' style="background:rgba(255,255,255,.18);color:#fff;border-color:rgba(255,255,255,.3)">' + (isSekAktif ? 'Tutup Sesi' : 'Buka Sesi') + '</button>' : '') +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="card">' +
            '<div class="row between" style="gap:12px;flex-wrap:wrap">' +
              '<div><div class="text-sm text-muted">Sedang Mengerjakan</div><div style="font-size:26px;font-weight:800;color:var(--brand-accent)">' + cntRun + '</div></div>' +
              '<div><div class="text-sm text-muted">Selesai</div><div style="font-size:26px;font-weight:800;color:#10B981">' + cntDone + '</div></div>' +
              '<div><div class="text-sm text-muted">Belum Mulai</div><div style="font-size:26px;font-weight:800;color:var(--text-secondary)">' + cntWait + '</div></div>' +
              '<div><div class="text-sm text-muted">Total Siswa</div><div style="font-size:26px;font-weight:800">' + peserta.length + '</div></div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="card">' +
          '<div class="row mb-16" style="gap:8px;flex-wrap:wrap">' +
            '<input class="input" id="prokSearchInp" value="' + esc(pf.q) + '" placeholder="Cari nama / NISN siswa..." style="max-width:240px">' +
            '<select class="select" id="prokKelasSel" style="max-width:160px"><option value="">Semua Kelas</option>' + kelasList.map(function (kl) { return '<option value="' + esc(kl) + '" ' + (pf.kelas === kl ? 'selected' : '') + '>Kelas ' + esc(kl) + '</option>'; }).join('') + '</select>' +
            '<select class="select" id="prokStatusSel" style="max-width:190px"><option value="">Semua Status</option><option value="Belum_Mulai" ' + (pf.status === 'Belum_Mulai' ? 'selected' : '') + '>Belum Mulai</option><option value="Sedang_Mengerjakan" ' + (pf.status === 'Sedang_Mengerjakan' ? 'selected' : '') + '>Sedang Mengerjakan</option><option value="Selesai" ' + (pf.status === 'Selesai' ? 'selected' : '') + '>Selesai</option></select>' +
          '</div>' +
          '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>NISN</th><th>Nama Siswa</th>' + (showSekCol ? '<th>Sekolah</th>' : '') + '<th>Kelas</th><th>Login Terakhir</th><th>Status &amp; Progres</th><th>Riwayat &amp; Durasi</th><th>Aksi</th></tr></thead><tbody>' +
          (shownPeserta.length ? shownPeserta.map(function (u) {
            var badge = u.status_sesi === 'Selesai' ? 'badge-ok' : (u.status_sesi === 'Sedang_Mengerjakan' ? 'badge-info' : 'badge-draft');
            var pct = u.total_soal ? Math.round((u.terjawab / u.total_soal) * 100) : 0;
            var tryInfo = u.jumlah_percobaan > 0
              ? '<div class="text-sm"><b>Perc. #' + esc(u.percobaan_ke || 1) + '</b> • ' + esc(fmtShortTime(u.waktu_mulai)) + ' &rarr; ' + esc(u.status_sesi === 'Selesai' ? fmtShortTime(u.waktu_selesai) : 'Aktif') + '</div>' +
                '<div class="text-sm text-muted">Durasi: ' + esc(fmtDurSec(u.durasi_detik)) +
                  (u.skor_terakhir !== null ? ' • Skor: <b>' + esc(u.skor_terakhir) + '</b>' : '') +
                  (u.jumlah_pelanggaran > 0 ? ' • <span class="badge badge-bad">' + u.jumlah_pelanggaran + 'x pindah tab</span>' : '') +
                '</div>'
              : '<span class="text-sm text-muted">Belum pernah mencoba</span>';

            return '<tr>' +
              '<td><code>' + esc(u.username_nisn) + '</code></td>' +
              '<td><b>' + esc(u.nama_lengkap) + '</b></td>' +
              (showSekCol ? '<td><span class="badge badge-draft">' + esc(u.nama_sekolah || '-') + '</span></td>' : '') +
              '<td>' + esc(u.kelas_rombel || '-') + '</td>' +
              '<td class="text-sm">' + esc(fmtShortTime(u.last_login)) + '</td>' +
              '<td style="min-width:155px"><span class="badge ' + badge + '" style="margin-bottom:4px">' + esc(u.status_sesi.replace('_', ' ')) + '</span><div class="text-sm">' + u.terjawab + '/' + u.total_soal + ' (' + pct + '%)</div><div class="prog-track"><div class="prog-fill" style="width:' + pct + '%"></div></div></td>' +
              '<td style="min-width:210px">' + tryInfo +
                (u.riwayat_sesi && u.riwayat_sesi.length
                  ? '<div style="margin-top:4px"><button type="button" class="btn btn-sm" data-hist-usr="' + esc(u.id_siswa) + '">Detail Riwayat (' + u.riwayat_sesi.length + 'x)</button></div>'
                  : '') +
              '</td>' +
              '<td><div class="row" style="gap:4px;flex-wrap:wrap">' +
                (isDemoProk
                  ? '<span class="badge badge-draft">Mode Demo</span>'
                  : (u.status_sesi === 'Sedang_Mengerjakan' ? '<button class="btn btn-sm" data-rst-ses="' + esc(u.id_siswa) + '">Reset Login</button><button class="btn btn-danger btn-sm" data-end-ses="' + esc(u.id_siswa) + '">Akhiri</button>' : '') +
                    '<button class="btn btn-sm" data-rst-pw="' + esc(u.id_siswa) + '">Reset Sandi</button>') +
              '</div></td>' +
            '</tr>';
          }).join('') : '<tr><td colspan="' + (showSekCol ? 8 : 7) + '"><div class="empty-state" style="padding:24px"><p>Tidak ada peserta yang cocok dengan filter.</p></div></td></tr>') +
          '</tbody></table></div>' +
        '</div>';

      document.getElementById('prokSearchInp').oninput = function () {
        var posStart = this.selectionStart;
        var posEnd = this.selectionEnd;
        state.proktorFilter.q = this.value;
        drawMonitor();
        var nextInp = document.getElementById('prokSearchInp');
        if (nextInp) {
          nextInp.focus();
          try { nextInp.setSelectionRange(posStart, posEnd); } catch (e) {}
        }
      };
      document.getElementById('prokKelasSel').onchange = function () {
        state.proktorFilter.kelas = this.value;
        drawMonitor();
      };
      document.getElementById('prokStatusSel').onchange = function () {
        state.proktorFilter.status = this.value;
        drawMonitor();
      };

      function doRotate(btnEl) {
        runWithBtnLock(btnEl, 'Mengacak...', async function () {
          var reqEpoch = ApiClient.getSessionEpoch();
          var reqToken = ApiClient.getToken();
          var curSek = document.getElementById('prokSekSel') ? document.getElementById('prokSekSel').value : '';
          var r = await ApiClient.call('rotateExamToken', { id_paket: p.id_paket, id_sekolah: curSek });
          if (isStaleCall(r, reqEpoch, reqToken)) return;
          if (r && r.success) {
            toast('Token baru: ' + r.data.token_ujian);
            await refreshBoot(true);
          }
          else toast((r && r.message) || 'Gagal mengacak token.', 'err');
        });
      }
      var rotBtn = document.getElementById('btnRotateToken');
      if (rotBtn) rotBtn.onclick = function () { doRotate(rotBtn); };
      var qAct = document.getElementById('btnQuickActivateProk');
      if (qAct) qAct.onclick = function () { doRotate(qAct); };

      document.getElementById('btnProyektorToken').onclick = function () {
        openModal(
          'Mode Proyektor — Token Ujian',
          '<div style="text-align:center;padding:24px 12px">' +
            '<div class="text-muted mb-12">' + esc(p.nama_paket) + ' • ' + esc(p.mapel) + '</div>' +
            '<div style="font-size:52px;font-weight:900;letter-spacing:.18em;color:var(--brand-accent);padding:18px;border-radius:16px;background:var(--bg-subtle);margin-bottom:16px">' + esc(tokenMainTxt) + '</div>' +
            '<p class="text-sm text-muted">Status Sesi: <b>' + esc(String(p.status_paket || '').replace('_', ' ')) + '</b> • Durasi: <b>' + esc(p.durasi_menit) + ' menit</b></p>' +
            (p.token_ujian ? '<button type="button" class="btn btn-primary" id="btnCopyProjTok">Salin Token</button>' : '') +
          '</div>',
          null,
          false
        );
        var cpBtn = document.getElementById('btnCopyProjTok');
        if (cpBtn) {
          cpBtn.onclick = function () {
            try { navigator.clipboard.writeText(p.token_ujian); toast('Token disalin: ' + p.token_ujian); } catch (e) {}
          };
        }
      };

      var togSekBtn = document.getElementById('btnToggleSekSesi');
      if (togSekBtn) {
        togSekBtn.onclick = function () {
          runWithBtnLock(togSekBtn, 'Memproses...', async function () {
            var reqEpoch = ApiClient.getSessionEpoch();
            var reqToken = ApiClient.getToken();
            var nextSt = isSekAktif ? 'Nonaktif' : 'Aktif';
            var curSek = document.getElementById('prokSekSel') ? document.getElementById('prokSekSel').value : '';
            var r = await ApiClient.call('activateSchoolPaket', {
              id_paket: p.id_paket,
              id_sekolah: curSek,
              status_jadwal: nextSt,
              durasi_menit: p.durasi_menit || 60,
              jadwal_mulai: p.jadwal_mulai || '',
              jadwal_selesai: p.jadwal_selesai || '',
              token_ujian: p.token_ujian || '',
              izinkan_ulang: p.izinkan_ulang !== false,
              wajib_token: p.wajib_token !== false
            });
            if (isStaleCall(r, reqEpoch, reqToken)) return;
            if (r && r.success) {
              toast('Status sesi sekolah diubah menjadi ' + nextSt + '.');
              await refreshBoot(true);
              if (!isStaleCall(null, reqEpoch, reqToken) && document.getElementById('proktorBody')) loadMonitor();
            } else toast((r && r.message) || 'Gagal mengubah status sesi sekolah.', 'err');
          });
        };
      }

      body.querySelectorAll('[data-hist-usr]').forEach(function (b) {
        b.onclick = function () {
          var sid = b.getAttribute('data-hist-usr');
          var found = peserta.find(function (x) { return x.id_siswa === sid; });
          if (found) openRiwayatModal(found);
        };
      });
      body.querySelectorAll('[data-rst-pw]').forEach(function (b) {
        b.onclick = function () {
          if (!confirm('Buat kata sandi baru (acak 8 karakter) untuk siswa ini? Siswa langsung dapat login tanpa diminta mengganti sandi.')) return;
          runWithBtnLock(b, 'Memproses...', async function () {
            var reqEpoch = ApiClient.getSessionEpoch();
            var reqToken = ApiClient.getToken();
            var r = await ApiClient.call('resetUserPassword', { id_user: b.getAttribute('data-rst-pw') });
            if (isStaleCall(r, reqEpoch, reqToken)) return;
            if (r && r.success) {
              var noForceProk = !!(r.data && r.data.wajib_ganti_sandi === false);
              showOneTimeSlipsModal([r.data], noForceProk ? 'Kartu Login Siswa (Sandi Baru)' : 'Kata Sandi Sementara (Sekali Tampil)', { noForceChange: noForceProk });
              await refreshBoot(true);
              if (!isStaleCall(null, reqEpoch, reqToken) && document.getElementById('proktorBody')) loadMonitor();
            } else toast((r && r.message) || 'Gagal mereset kata sandi.', 'err');
          });
        };
      });
      body.querySelectorAll('[data-rst-ses]').forEach(function (b) {
        b.onclick = function () {
          runWithBtnLock(b, 'Memproses...', async function () {
            var reqEpoch = ApiClient.getSessionEpoch();
            var reqToken = ApiClient.getToken();
            var r = await ApiClient.call('resetStudentSession', { id_paket: p.id_paket, id_siswa: b.getAttribute('data-rst-ses') });
            if (isStaleCall(r, reqEpoch, reqToken)) return;
            if (r && r.success) { toast(r.message); loadMonitor(); } else toast((r && r.message) || 'Gagal mereset sesi siswa.', 'err');
          });
        };
      });
      body.querySelectorAll('[data-end-ses]').forEach(function (b) {
        b.onclick = function () {
          if (!confirm('Akhiri paksa ujian siswa ini dan hitung skor sekarang?')) return;
          runWithBtnLock(b, 'Memproses...', async function () {
            var reqEpoch = ApiClient.getSessionEpoch();
            var reqToken = ApiClient.getToken();
            var r = await ApiClient.call('forceFinishSession', { id_paket: p.id_paket, id_siswa: b.getAttribute('data-end-ses') });
            if (isStaleCall(r, reqEpoch, reqToken)) return;
            if (r && r.success) { toast('Sesi diakhiri.'); loadMonitor(); } else toast((r && r.message) || 'Gagal mengakhiri sesi.', 'err');
          });
        };
      });
      refreshIcons();
    }

    document.getElementById('btnRefreshProk').onclick = loadMonitor;
    document.getElementById('prokPaketSel').onchange = loadMonitor;
    if (document.getElementById('prokSekSel')) {
      document.getElementById('prokSekSel').onchange = loadMonitor;
    }
    if (mon) drawMonitor();
    else loadMonitor();

    // Adaptive Visibility Polling (GAS Scale Turbo): 15s aktif, 60s diam, berhenti saat tab hidden
    state.proktorTimer = setInterval(function () {
      if (document.visibilityState !== 'visible') return;
      var idleMs = Date.now() - state.lastActivityTs;
      if (idleMs > 60000 && (Math.floor(Date.now() / 15000) % 4 !== 0)) return;
      loadMonitor();
    }, 15000);
  }

  // ============================================
  // HALAMAN 6: PORTAL UJIAN SISWA & EXAM RUNNER (TIMER + AUTOSAVE + OFFLINE FALLBACK)
  // ============================================
  function renderStudentExamList(c) {
    var pakets = state.boot.pakets || [];
    var isDemoStu = !!(state.boot && state.boot.user && state.boot.user.is_demo);
    c.innerHTML =
      '<div class="card mb-20">' +
        '<div class="row between" style="gap:8px;flex-wrap:wrap">' +
          '<div>' +
            '<h3 style="font-size:18px">Daftar Ujian CBT TKA SD 2027</h3>' +
            '<p class="text-sm text-muted" style="margin:4px 0 0">' +
              (isDemoStu
                ? 'Mode Uji Coba Demo — pilih paket sampel di bawah untuk langsung mencoba soal, timer, serta melihat skor &amp; pembahasan instan tanpa menyimpan ke database.'
                : 'Pilih paket ujian (Try Out / Prediksi TKA). Paket yang sudah selesai tetap dapat dikerjakan ulang bila diizinkan oleh Guru Anda.') +
            '</p>' +
          '</div>' +
          (isDemoStu ? '<span class="badge badge-warn">Mode Demo • Non-DB</span>' : '') +
        '</div>' +
      '</div>' +
      '<div class="grid-2">' +
        (pakets.length ? pakets.map(function (p) {
          var st = p.status_sesi_siswa || 'Belum_Mulai';
          var isDone = st === 'Selesai';
          var isRun = st === 'Sedang_Mengerjakan';
          var tries = Number(p.jumlah_percobaan || 0);
          var btnHtml = '';
          if (isDemoStu) {
            btnHtml = '<button class="btn btn-primary" data-start-exam="' + esc(p.id_paket) + '"><i data-lucide="play-circle"></i> Mulai Uji Coba</button>';
          } else if (isRun) {
            btnHtml = '<button class="btn btn-primary" data-start-exam="' + esc(p.id_paket) + '">Lanjutkan Ujian</button>';
          } else if (isDone && p.izinkan_ulang !== false) {
            btnHtml = '<button class="btn btn-navy" data-start-exam="' + esc(p.id_paket) + '"><i data-lucide="rotate-ccw"></i> Kerjakan Ulang</button>';
          } else if (isDone) {
            btnHtml = '<button class="btn btn-sm" disabled>Sudah Diselesaikan</button>';
          } else {
            btnHtml = '<button class="btn btn-primary" data-start-exam="' + esc(p.id_paket) + '">Mulai Ujian</button>';
          }
          return '<div class="card card-hover">' +
            '<div class="row between mb-12">' +
              '<div class="row" style="gap:6px"><span class="badge ' + (p.mapel === 'Matematika' ? 'badge-ok' : 'badge-info') + '">' + esc(p.mapel) + '</span>' +
                (tries > 0 ? '<span class="badge badge-draft">Dicoba ' + tries + 'x</span>' : '') +
              '</div>' +
              '<span class="badge ' + (isDemoStu ? 'badge-warn' : (isDone ? 'badge-ok' : (isRun ? 'badge-warn' : 'badge-draft'))) + '">' + (isDemoStu ? 'Uji Coba • Non-DB' : esc(st.replace('_', ' '))) + '</span>' +
            '</div>' +
            '<h3 style="margin-bottom:6px">' + esc(p.nama_paket) + '</h3>' +
            '<p class="text-sm text-muted mb-16">' + p.jumlah_soal + ' soal • Durasi ' + p.durasi_menit + ' menit • ' + (p.wajib_token === false ? 'Tanpa Token' : 'Wajib Token') + '</p>' +
            btnHtml +
          '</div>';
        }).join('') : '<div class="card empty-state"><p>' + (isDemoStu ? 'Belum ada paket sampel demo yang dipilih oleh Administrator.' : 'Belum ada jadwal ujian aktif.') + '</p></div>') +
      '</div>';

    c.querySelectorAll('[data-start-exam]').forEach(function (b) {
      b.onclick = function () { promptStartExam(b.getAttribute('data-start-exam'), b); };
    });
    refreshIcons();
  }

  async function promptStartExam(idPaket, triggerBtn) {
    var pkt = (state.boot && state.boot.pakets || []).find(function (x) { return x.id_paket === idPaket; });
    if (pkt && pkt.wajib_token === false) {
      runWithBtnLock(triggerBtn, 'Memuat...', async function () {
        var reqEpochDirect = ApiClient.getSessionEpoch();
        var reqTokenDirect = ApiClient.getToken();
        toast('Memuat soal ujian...', 'info');
        var directRes = await ApiClient.call('startExamSession', { id_paket: idPaket, token_ujian: '' });
        if (isStaleCall(directRes, reqEpochDirect, reqTokenDirect)) return;
        if (!directRes || !directRes.success) {
          toast((directRes && directRes.message) || 'Gagal memulai ujian.', 'err');
          return;
        }
        launchExamRunner(directRes.data);
      });
      return;
    }

    openModal(
      'Masukkan Token Ujian',
      '<p class="text-muted">Minta 6 digit Token Ujian dari Guru Anda di kelas.</p>' +
      '<form id="tokenExamForm">' +
        '<div class="field"><label>Token Ujian</label><input class="input" id="examTokenInp" placeholder="Contoh: TKABI1" style="text-transform:uppercase;font-weight:700;letter-spacing:.1em" required></div>' +
        '<div id="examTokenErr" class="field-err mb-12"></div>' +
        '<button class="btn btn-primary" id="btnEnterExam" type="submit" style="width:100%">Verifikasi &amp; Masuk Ruang Ujian</button>' +
      '</form>',
      null,
      false
    );
    document.getElementById('tokenExamForm').onsubmit = async function (e) {
      e.preventDefault();
      var reqEpoch = ApiClient.getSessionEpoch();
      var reqToken = ApiClient.getToken();
      var btn = document.getElementById('btnEnterExam');
      btn.disabled = true; btn.textContent = 'Memuat soal...';
      var res = await ApiClient.call('startExamSession', {
        id_paket: idPaket,
        token_ujian: document.getElementById('examTokenInp').value.trim().toUpperCase()
      });
      if (isStaleCall(res, reqEpoch, reqToken)) return;
      if (!res.success) {
        var errBox = document.getElementById('examTokenErr');
        if (errBox) errBox.textContent = res.message;
        btn.disabled = false; btn.textContent = 'Verifikasi & Masuk Ruang Ujian';
        return;
      }
      closeModal();
      launchExamRunner(res.data);
    };
  }

  function cloneAnswerMap(obj) {
    var out = {};
    if (!obj || typeof obj !== 'object') return out;
    Object.keys(obj).forEach(function (k) {
      var v = obj[k];
      if (Array.isArray(v)) out[k] = v.slice();
      else if (v && typeof v === 'object') out[k] = Object.assign({}, v);
      else out[k] = v;
    });
    return out;
  }

  function hasNonEmptyAnswer(val) {
    if (Array.isArray(val)) return val.length > 0;
    if (val && typeof val === 'object') {
      return Object.keys(val).some(function (k) { return String(val[k] || '').trim() !== ''; });
    }
    return String(val !== undefined && val !== null ? val : '').trim() !== '';
  }

  function isExamItemComplete(item, val) {
    if (item && item.tipe_soal === 'PGK_Kategori') {
      if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
      var ops = Array.isArray(item.opsi) ? item.opsi : [];
      return ops.length > 0 && ops.every(function (op) { return String(val[op.kode] || '').trim() !== ''; });
    }
    return hasNonEmptyAnswer(val);
  }

  function serializeAnswerVal(v) {
    if (Array.isArray(v)) return JSON.stringify(v.slice().sort());
    if (v && typeof v === 'object') {
      var norm = {};
      Object.keys(v).sort().forEach(function (k) { norm[k] = v[k]; });
      return JSON.stringify(norm);
    }
    return String(v !== undefined && v !== null ? v : '');
  }

  function answersDiffer(a, b) {
    return serializeAnswerVal(a) !== serializeAnswerVal(b);
  }

  function hasAnswerMapChanges(baseMap, candMap) {
    if (!candMap || typeof candMap !== 'object') return false;
    var base = baseMap || {};
    var keys = Object.keys(candMap);
    for (var i = 0; i < keys.length; i++) {
      if (answersDiffer(base[keys[i]], candMap[keys[i]])) return true;
    }
    return false;
  }

  function launchExamRunner(data) {
    stopBackgroundTimers();
    destroyCharts();
    detachExamVisListener();
    detachOnlineSyncListeners();

    var isSimMode = !!(data && data.sesi && (data.sesi.mode_simulasi || data.sesi.non_db));
    var examUid = (state.boot && state.boot.user && state.boot.user.id_user)
      ? String(state.boot.user.id_user).trim()
      : ApiClient.getTokenUserId();
    var sesiId = (data && data.sesi && data.sesi.id_sesi) ? String(data.sesi.id_sesi).trim() : '';
    var localKey = (!isSimMode && sesiId) ? ('cbt_exam_backup_' + sesiId) : '';
    var savedLocal = null;
    if (!isSimMode && localKey) {
      try {
        var parsedEx = JSON.parse(localStorage.getItem(localKey) || 'null');
        if (
          parsedEx && typeof parsedEx === 'object' &&
          (!parsedEx.uid || !examUid || String(parsedEx.uid) === examUid) &&
          (!parsedEx.id_sesi || String(parsedEx.id_sesi) === sesiId)
        ) {
          savedLocal = parsedEx;
        }
      } catch (e) {}
    }

    var srvJawaban = cloneAnswerMap((data && data.sesi && data.sesi.jawaban) || {});
    var srvRagu = Object.assign({}, (data && data.sesi && data.sesi.ragu_ragu) || {});
    var srvSisa = Number((data && data.sesi && data.sesi.sisa_waktu_detik) || 0);
    var srvSyncTs = (data && data.sesi && data.sesi.last_sync) ? new Date(data.sesi.last_sync).getTime() : 0;
    if (isNaN(srvSyncTs)) srvSyncTs = 0;

    var useLocalJawaban = false;
    var initMutRev = 0;
    var initSyncedRev = 0;
    if (savedLocal) {
      var localTs = Number(savedLocal.updatedAt || 0);
      if (isNaN(localTs)) localTs = 0;
      if (typeof savedLocal.mutRev === 'number') {
        var hasUnsyncedEx = (Number(savedLocal.mutRev || 0) > Number(savedLocal.syncedRev || 0)) || !!savedLocal.unsynced;
        initMutRev = Math.max(0, Number(savedLocal.mutRev || 0));
        initSyncedRev = Math.max(0, Number(savedLocal.syncedRev || 0));
        if (hasUnsyncedEx && (!srvSyncTs || !localTs || localTs >= srvSyncTs)) {
          useLocalJawaban = true;
        }
      } else if (hasAnswerMapChanges(srvJawaban, savedLocal.jawaban)) {
        if (!srvSyncTs || !localTs || localTs >= srvSyncTs) {
          useLocalJawaban = true;
          initMutRev = 1;
          initSyncedRev = 0;
        }
      }
    }

    var mergedJawaban = useLocalJawaban
      ? Object.assign({}, srvJawaban, cloneAnswerMap((savedLocal && savedLocal.jawaban) || {}))
      : srvJawaban;
    var mergedRagu = useLocalJawaban
      ? Object.assign({}, srvRagu, (savedLocal && savedLocal.ragu) || {})
      : srvRagu;
    var initSisa = (useLocalJawaban && savedLocal && typeof savedLocal.sisaDetik === 'number' && !isNaN(savedLocal.sisaDetik))
      ? Math.min(srvSisa, savedLocal.sisaDetik)
      : srvSisa;
    var initDirty = useLocalJawaban && (initMutRev > initSyncedRev);

    state.exam = {
      uid: examUid,
      id_sesi: sesiId,
      modeSimulasi: isSimMode,
      startedAtMs: Date.now(),
      percobaanKe: Number((data && data.sesi && data.sesi.percobaan_ke) || 1),
      paket: data.paket,
      soal: data.soal || [],
      idx: 0,
      fontSize: 16,
      sisaDetik: initSisa,
      jawaban: mergedJawaban,
      ragu: mergedRagu,
      pelanggaran: (data && data.sesi && data.sesi.jumlah_pelanggaran) || 0,
      mutRev: initMutRev,
      syncedRev: initSyncedRev,
      dirty: initDirty,
      isSyncing: false,
      syncQueued: false,
      isSubmitting: false,
      timeExpired: initSisa <= 0,
      lastSyncAt: (savedLocal && Number(savedLocal.syncedAt)) || srvSyncTs || 0,
      syncStatus: isSimMode ? 'simulasi' : (initDirty ? (navigator.onLine === false ? 'offline' : 'pending') : 'synced')
    };

    function getExamSyncBadgeInfo() {
      var ex = state.exam;
      if (!ex) return { cls: 'badge-ok', text: 'Tersimpan otomatis' };
      if (ex.modeSimulasi) {
        return ex.isSubmitting
          ? { cls: 'badge-info', text: 'Menghitung skor uji coba...' }
          : { cls: 'badge-warn', text: 'Uji Coba (Tanpa DB)' };
      }
      if (ex.isSubmitting) return { cls: 'badge-info', text: 'Mengirim ujian...' };
      if (ex.isSyncing) return { cls: 'badge-info', text: 'Menyimpan ke server...' };
      if (ex.syncStatus === 'error') return { cls: 'badge-bad', text: 'Gagal kirim • Tersimpan lokal' };
      if (ex.syncStatus === 'offline' || (ex.dirty && navigator.onLine === false)) return { cls: 'badge-warn', text: 'Offline • Disimpan lokal' };
      if (ex.dirty) return { cls: 'badge-warn', text: 'Belum sinkron • Disimpan lokal' };
      return { cls: 'badge-ok', text: 'Tersimpan otomatis' };
    }

    function refreshExamSyncPill() {
      var pill = document.getElementById('examSyncPill');
      if (pill && document.body.contains(pill)) {
        var info = getExamSyncBadgeInfo();
        pill.className = 'badge ' + info.cls;
        pill.textContent = info.text;
      }
      var ex = state.exam;
      var lockBtns = !!(ex && ex.isSubmitting);
      var bq = document.getElementById('btnFinishQ');
      var bs = document.getElementById('btnFinishSide');
      if (bq) {
        bq.disabled = lockBtns;
        if (lockBtns) bq.textContent = (ex && ex.modeSimulasi) ? 'Menghitung Skor...' : 'Mengumpulkan...';
        else bq.textContent = (ex && ex.modeSimulasi) ? 'Selesai & Lihat Skor' : 'Selesai & Kumpulkan';
      }
      if (bs) {
        bs.disabled = lockBtns;
        if (lockBtns) bs.textContent = (ex && ex.modeSimulasi) ? 'Menghitung Skor...' : 'Mengumpulkan...';
        else bs.textContent = (ex && ex.modeSimulasi) ? 'Selesai & Lihat Skor' : 'Kumpulkan Ujian';
      }
    }

    function persistLocal() {
      var ex = state.exam;
      if (isSimMode || !localKey || !ex || ex.id_sesi !== sesiId) return;
      try {
        localStorage.setItem(localKey, JSON.stringify({
          uid: examUid,
          id_sesi: sesiId,
          mutRev: ex.mutRev,
          syncedRev: ex.syncedRev,
          unsynced: !!ex.dirty,
          updatedAt: Date.now(),
          syncedAt: ex.lastSyncAt || 0,
          sisaDetik: ex.sisaDetik,
          jawaban: cloneAnswerMap(ex.jawaban),
          ragu: Object.assign({}, ex.ragu)
        }));
      } catch (e) {}
    }

    function markExamMutated() {
      var ex = state.exam;
      if (!ex || ex.id_sesi !== sesiId) return;
      if (ex.modeSimulasi) return;
      ex.mutRev = (ex.mutRev || 0) + 1;
      ex.dirty = true;
      ex.syncStatus = (navigator.onLine === false) ? 'offline' : 'pending';
      persistLocal();
      refreshExamSyncPill();
    }

    async function handleExamAlreadyFinishedOnServer(reqEpoch, reqToken, msg) {
      if (isStaleCall(null, reqEpoch, reqToken) || !state.exam || state.exam.id_sesi !== sesiId) return;
      var isSimulasi = !!(state.exam && state.exam.modeSimulasi);
      detachExamVisListener();
      detachOnlineSyncListeners();
      stopBackgroundTimers();
      closeModal();
      if (localKey) {
        try { localStorage.removeItem(localKey); } catch (e) {}
      }
      state.exam = null;
      await refreshBoot(true);
      if (isStaleCall(null, reqEpoch, reqToken)) return;
      state.activeRoute = isSimulasi ? 'paket_ujian' : 'dashboard';
      renderAppShell();
      openModal(
        'Ujian Sudah Tercatat Selesai',
        '<div class="badge badge-info mb-12" style="padding:10px 14px;border-radius:10px;white-space:normal;display:flex">' +
          esc(msg || 'Sesi ujian Anda sudah tercatat selesai dan tersimpan di server. Silakan periksa riwayat atau hasil nilai bila sudah dipublikasikan oleh Guru.') +
        '</div>' +
        '<button type="button" class="btn btn-primary" onclick="document.getElementById(\'modalCloseBtn\').click()" style="width:100%">Mengerti</button>',
        null,
        false
      );
    }

    async function syncServer(force) {
      var ex = state.exam;
      if (!ex || ex.id_sesi !== sesiId || ex.modeSimulasi || ex.isSubmitting) return false;
      if (!force && !ex.dirty && ex.mutRev <= ex.syncedRev) return true;
      if (ex.isSyncing) {
        ex.syncQueued = true;
        return false;
      }

      ex.isSyncing = true;
      ex.syncQueued = false;
      ex.syncStatus = 'syncing';
      refreshExamSyncPill();

      var sentRev = ex.mutRev;
      var snapshotJawaban = cloneAnswerMap(ex.jawaban);
      var snapshotRagu = Object.assign({}, ex.ragu);
      var snapshotSisa = ex.sisaDetik;
      var snapshotPelanggaran = ex.pelanggaran;
      var reqEpoch = ApiClient.getSessionEpoch();
      var reqToken = ApiClient.getToken();

      var res;
      try {
        res = await ApiClient.call('autosaveExam', {
          id_sesi: sesiId,
          sisa_waktu_detik: snapshotSisa,
          jawaban: snapshotJawaban,
          ragu_ragu: snapshotRagu,
          jumlah_pelanggaran: snapshotPelanggaran
        });
      } catch (err) {
        res = { success: false, code: 'NETWORK_ERROR', message: 'Koneksi ke server gagal.' };
      }

      if (isStaleCall(res, reqEpoch, reqToken) || !state.exam || state.exam.id_sesi !== sesiId) {
        return false;
      }

      ex = state.exam;
      ex.isSyncing = false;
      if (ex.isSubmitting) {
        return false;
      }

      if (res && res.success) {
        ex.syncedRev = Math.max(ex.syncedRev || 0, sentRev);
        ex.lastSyncAt = Date.now();
        if (ex.mutRev === sentRev) {
          ex.dirty = false;
          ex.syncStatus = 'synced';
        } else {
          ex.dirty = true;
          ex.syncQueued = true;
          ex.syncStatus = 'pending';
        }
        persistLocal();
        refreshExamSyncPill();
        if (ex.syncQueued && !ex.isSubmitting) {
          ex.syncQueued = false;
          return await syncServer(true);
        }
        return true;
      }

      if (res && res.code === 'ALREADY_FINISHED') {
        ex.syncQueued = false;
        ex.syncStatus = 'error';
        refreshExamSyncPill();
        await handleExamAlreadyFinishedOnServer(reqEpoch, reqToken, res.message);
        return false;
      }

      ex.dirty = true;
      ex.syncStatus = 'offline';
      ex.syncQueued = false;
      persistLocal();
      refreshExamSyncPill();
      return false;
    }

    function fmtTime(sec) {
      var m = Math.floor(sec / 60);
      var s = sec % 60;
      return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    }

    function drawRunner() {
      var ex = state.exam;
      if (!ex || !ex.soal.length) return;
      var q = ex.soal[ex.idx];
      var curAns = ex.jawaban[q.id_soal];
      var isDoubt = !!ex.ragu[q.id_soal];
      var pillInfo = getExamSyncBadgeInfo();

      var tMeta = getTkaTypeMeta(q.tipe_soal, q);
      var split = splitStimulusAndQuestion(q);

      var optionsHtml = '';
      if (q.tipe_soal === 'Isian_Singkat') {
        optionsHtml = '<div class="field"><label>Jawaban Singkat Anda:</label><input class="input" id="isianInput" value="' + esc(curAns || '') + '" placeholder="Ketik jawaban singkat..." ' + (ex.timeExpired ? 'disabled' : '') + '></div>';
      } else if (q.tipe_soal === 'PGK_Kategori') {
        var filledKatCnt = (curAns && typeof curAns === 'object' && !Array.isArray(curAns))
          ? (q.opsi || []).filter(function (op) { return String(curAns[op.kode] || '').trim() !== ''; }).length
          : 0;
        var totalKatCnt = (q.opsi || []).length;
        optionsHtml = renderPgkKategoriTableHtml(q, {
          interactive: true,
          disabled: ex.timeExpired,
          curAns: curAns || {},
          fontSize: ex.fontSize
        }) + (filledKatCnt > 0 && filledKatCnt < totalKatCnt
          ? '<div class="text-xs text-muted mt-12">Terisi <b>' + filledKatCnt + '/' + totalKatCnt + '</b> pernyataan — lengkapi semua baris pernyataan.</div>'
          : '');
      } else {
        optionsHtml = renderPgOrMcmaOptionsHtml(q, {
          interactive: true,
          curAns: curAns,
          fontSize: ex.fontSize,
          qNo: ex.idx + 1,
          isExam: true
        });
      }

      var mainQuestionHtml = split.useSplit
        ? '<div class="exam-split-grid">' +
            '<div class="exam-stim-pane">' +
              '<div class="exam-stim-head"><i data-lucide="book-open-text"></i> Stimulus / Bacaan Soal</div>' +
              renderZoomableImg(split.imgUrl, 'soal-img-exam', 'Gambar Soal No. ' + (ex.idx + 1), split.stimulusHtml ? 'mb-12' : '') +
              (split.stimulusHtml ? '<div class="soal-text-body" style="font-size:' + ex.fontSize + 'px">' + formatSoalText(split.stimulusHtml) + '</div>' : '') +
            '</div>' +
            '<div class="exam-q-pane">' +
              '<div class="tka-type-hint"><i data-lucide="info"></i><span>' + esc(tMeta.hint) + '</span></div>' +
              (split.questionHtml ? '<div class="soal-text-body" style="font-size:' + ex.fontSize + 'px;margin-bottom:16px">' + formatSoalText(split.questionHtml) + '</div>' : '') +
              '<div>' + optionsHtml + '</div>' +
            '</div>' +
          '</div>'
        : renderZoomableImg(q.url_gambar_drive, 'soal-img-exam', 'Gambar Soal No. ' + (ex.idx + 1), 'mb-16') +
          '<div class="tka-type-hint"><i data-lucide="info"></i><span>' + esc(tMeta.hint) + '</span></div>' +
          '<div class="soal-text-body" style="font-size:' + ex.fontSize + 'px;margin-bottom:20px">' + formatSoalText(q.pertanyaan_html) + '</div>' +
          '<div>' + optionsHtml + '</div>';

      var isSuperSim = !!(state.boot && state.boot.user && state.boot.user.role === 'Super Admin');
      var isDemoSim = !!(state.boot && state.boot.user && state.boot.user.is_demo);
      var simBadgeLbl = isDemoSim ? 'MODE DEMO (NON-DB)' : (isSuperSim ? 'UJI COBA ADMIN (NON-DB)' : 'UJI COBA GURU (NON-DB)');
      root.innerHTML =
        '<div class="exam-bar">' +
          '<div><strong>' + esc(ex.paket.nama_paket) + '</strong>' +
            '<div style="font-size:12px;opacity:.85">' +
              (ex.modeSimulasi ? '<span class="badge badge-warn" style="margin-right:6px">' + simBadgeLbl + '</span>' : '') +
              esc(ex.paket.mapel) + (ex.modeSimulasi ? ' • Simulasi Skor Instan' : (' • Percobaan #' + ex.percobaanKe)) +
            '</div>' +
          '</div>' +
          '<div class="row">' +
            '<span class="badge ' + pillInfo.cls + '" id="examSyncPill">' + esc(pillInfo.text) + '</span>' +
            '<button class="btn btn-sm" id="btnFontMinus">A-</button><button class="btn btn-sm" id="btnFontPlus">A+</button>' +
            '<div class="exam-timer" id="examTimerTxt">' + fmtTime(ex.sisaDetik) + '</div>' +
            (ex.modeSimulasi ? '<button type="button" class="btn btn-sm" id="btnExitExamSim">Keluar</button>' : '') +
          '</div>' +
        '</div>' +
        '<div class="exam-layout' + (split.useSplit ? ' has-split' : '') + '">' +
          '<div class="card">' +
            '<div class="row between mb-16">' +
              '<h2 style="font-size:18px">Soal No. ' + (ex.idx + 1) + ' <span class="text-sm text-muted">dari ' + ex.soal.length + '</span></h2>' +
              '<span class="badge badge-info">' + esc(tMeta.badge) + '</span>' +
            '</div>' +
            mainQuestionHtml +
            '<div class="row between mt-12" style="padding-top:16px;border-top:1px solid var(--border-color)">' +
              '<button class="btn" id="btnPrevQ" ' + (ex.idx === 0 ? 'disabled' : '') + '>← Sebelumnya</button>' +
              '<button class="btn btn-amber" id="btnDoubtQ" ' + (ex.timeExpired ? 'disabled' : '') + '>' + (isDoubt ? 'Batal Ragu-Ragu' : 'Tandai Ragu-Ragu') + '</button>' +
              (ex.idx < ex.soal.length - 1
                ? '<button class="btn btn-primary" id="btnNextQ">Selanjutnya →</button>'
                : '<button class="btn btn-success" id="btnFinishQ" ' + (ex.isSubmitting ? 'disabled' : '') + '>' + (ex.isSubmitting ? (ex.modeSimulasi ? 'Menghitung Skor...' : 'Mengumpulkan...') : (ex.modeSimulasi ? 'Selesai &amp; Lihat Skor' : 'Selesai &amp; Kumpulkan')) + '</button>') +
            '</div>' +
          '</div>' +
          '<div class="card" style="height:fit-content">' +
            '<h3 style="margin-bottom:12px">Navigasi Nomor Soal</h3>' +
            '<div class="q-map-grid mb-16">' +
              ex.soal.map(function (item, idx) {
                var a = ex.jawaban[item.id_soal];
                var hasAny = hasNonEmptyAnswer(a);
                var isFull = isExamItemComplete(item, a);
                var cls = idx === ex.idx ? 'current ' : '';
                if (ex.ragu[item.id_soal]) cls += 'doubt';
                else if (isFull) cls += 'answered';
                else if (hasAny) cls += 'partial';
                return '<button class="q-tile ' + cls + '" data-jump-q="' + idx + '">' + (idx + 1) + '</button>';
              }).join('') +
            '</div>' +
            '<button class="btn btn-success" id="btnFinishSide" style="width:100%" ' + (ex.isSubmitting ? 'disabled' : '') + '>' + (ex.isSubmitting ? (ex.modeSimulasi ? 'Menghitung Skor...' : 'Mengumpulkan...') : (ex.modeSimulasi ? 'Selesai &amp; Lihat Skor' : 'Kumpulkan Ujian')) + '</button>' +
            (ex.modeSimulasi ? '<button type="button" class="btn btn-sm mt-12" id="btnExitExamSimSide" style="width:100%">Keluar Tanpa Simpan</button>' : '') +
          '</div>' +
        '</div>';

      // Bindings
      root.querySelectorAll('[data-opt]').forEach(function (card) {
        card.onclick = function () {
          if (!state.exam || state.exam.isSubmitting || state.exam.timeExpired) return;
          var code = card.getAttribute('data-opt');
          if (q.tipe_soal === 'PG_Kompleks') {
            var arr = Array.isArray(ex.jawaban[q.id_soal]) ? ex.jawaban[q.id_soal].slice() : [];
            var pos = arr.indexOf(code);
            if (pos > -1) arr.splice(pos, 1); else arr.push(code);
            ex.jawaban[q.id_soal] = arr;
          } else {
            ex.jawaban[q.id_soal] = code;
          }
          markExamMutated();
          drawRunner();
        };
      });
      root.querySelectorAll('[data-kat-row]').forEach(function (btn) {
        btn.onclick = function () {
          if (!state.exam || state.exam.isSubmitting || state.exam.timeExpired) return;
          var code = btn.getAttribute('data-kat-row');
          var val = btn.getAttribute('data-kat-val');
          var curObj = (ex.jawaban[q.id_soal] && typeof ex.jawaban[q.id_soal] === 'object' && !Array.isArray(ex.jawaban[q.id_soal]))
            ? Object.assign({}, ex.jawaban[q.id_soal])
            : {};
          curObj[code] = val;
          ex.jawaban[q.id_soal] = curObj;
          markExamMutated();
          drawRunner();
        };
      });
      refreshIcons();

      bindZoomImgs(root);
      root.querySelectorAll('[data-zoom-examimg]').forEach(function (btn) {
        btn.onclick = function (ev) {
          ev.stopPropagation();
          openImageLightbox(btn.getAttribute('data-zoom-examimg'), 'Gambar ' + (btn.getAttribute('data-zoom-lbl') || 'Opsi'));
        };
      });

      var isianInp = document.getElementById('isianInput');
      if (isianInp) {
        isianInp.oninput = function () {
          if (!state.exam || state.exam.isSubmitting || state.exam.timeExpired) return;
          ex.jawaban[q.id_soal] = isianInp.value;
          markExamMutated();
        };
      }

      document.getElementById('btnFontMinus').onclick = function () { ex.fontSize = Math.max(13, ex.fontSize - 1); drawRunner(); };
      document.getElementById('btnFontPlus').onclick = function () { ex.fontSize = Math.min(22, ex.fontSize + 1); drawRunner(); };
      document.getElementById('btnDoubtQ').onclick = function () {
        if (!state.exam || state.exam.isSubmitting || state.exam.timeExpired) return;
        ex.ragu[q.id_soal] = !ex.ragu[q.id_soal];
        markExamMutated();
        drawRunner();
      };
      if (document.getElementById('btnPrevQ')) document.getElementById('btnPrevQ').onclick = function () {
        if (ex.idx <= 0) return;
        ex.idx--;
        drawRunner();
        if (ex.dirty) syncServer();
      };
      if (document.getElementById('btnNextQ')) document.getElementById('btnNextQ').onclick = function () {
        if (ex.idx >= ex.soal.length - 1) return;
        ex.idx++;
        drawRunner();
        if (ex.dirty) syncServer();
      };
      root.querySelectorAll('[data-jump-q]').forEach(function (b) {
        b.onclick = function () {
          ex.idx = Number(b.getAttribute('data-jump-q'));
          drawRunner();
          if (ex.dirty) syncServer();
        };
      });
      var finFn = function () { confirmSubmitExam(false); };
      if (document.getElementById('btnFinishQ')) document.getElementById('btnFinishQ').onclick = finFn;
      document.getElementById('btnFinishSide').onclick = finFn;
      var exitExamSimFn = function () {
        if (!state.exam || !state.exam.modeSimulasi || state.exam.isSubmitting) return;
        detachExamVisListener();
        detachOnlineSyncListeners();
        stopBackgroundTimers();
        state.exam = null;
        state.activeRoute = 'paket_ujian';
        renderAppShell();
      };
      var exExit1 = document.getElementById('btnExitExamSim');
      var exExit2 = document.getElementById('btnExitExamSimSide');
      if (exExit1) exExit1.onclick = exitExamSimFn;
      if (exExit2) exExit2.onclick = exitExamSimFn;
    }

    function onExamVisChange() {
      if (state.exam && state.exam.id_sesi === sesiId && !state.exam.modeSimulasi && !state.exam.isSubmitting && !state.exam.timeExpired && document.visibilityState === 'hidden') {
        state.exam.pelanggaran = (state.exam.pelanggaran || 0) + 1;
        markExamMutated();
      }
    }
    document.addEventListener('visibilitychange', onExamVisChange);
    activeExamVisCleanup = function () {
      document.removeEventListener('visibilitychange', onExamVisChange);
    };

    function onExamOnline() {
      if (state.exam && state.exam.id_sesi === sesiId && state.exam.dirty && !state.exam.isSubmitting) {
        syncServer(true);
      }
    }
    window.addEventListener('online', onExamOnline);
    activeOnlineCleanup = function () {
      window.removeEventListener('online', onExamOnline);
    };

    function openExamSubmitRecoveryModal(errRes) {
      var ex = state.exam;
      if (!ex || ex.id_sesi !== sesiId) return;
      var isTimeout = !!(errRes && errRes.code === 'TIMEOUT');
      var errDetail = (errRes && errRes.message) ? errRes.message : 'Gagal menghubungi server saat mengumpulkan ujian.';
      openModal(
        'Pengumpulan Ujian Belum Terkonfirmasi',
        '<div class="badge badge-bad mb-12" style="padding:10px 14px;border-radius:10px;white-space:normal;display:flex">' +
          esc(errDetail) +
        '</div>' +
        '<div class="card mb-16" style="background:var(--bg-subtle);padding:12px 14px">' +
          '<p class="text-sm" style="margin:0 0 8px"><b>Jawaban Anda masih tersimpan aman secara lokal</b> di perangkat ini dan belum dihapus.</p>' +
          (isTimeout
            ? '<p class="text-sm text-muted" style="margin:0">Permintaan timeout: proses di server mungkin masih berjalan atau sudah selesai. Gunakan <b>Periksa Status di Server</b> atau <b>Kirim Ulang Sekarang</b> saat koneksi stabil.</p>'
            : '<p class="text-sm text-muted" style="margin:0">Pastikan koneksi internet aktif lalu klik <b>Kirim Ulang Sekarang</b>.</p>') +
        '</div>' +
        '<div id="examRecovStatus" class="text-sm mb-12" style="display:none"></div>' +
        '<div class="row" style="gap:8px;flex-wrap:wrap">' +
          '<button type="button" class="btn btn-primary" id="btnRetrySubmitExam" style="flex:1;min-width:150px">Kirim Ulang Sekarang</button>' +
          '<button type="button" class="btn" id="btnCheckExamServer" style="flex:1;min-width:150px">Periksa Status di Server</button>' +
          (!ex.timeExpired ? '<button type="button" class="btn" id="btnBackToExam" style="width:100%">Kembali ke Soal</button>' : '') +
        '</div>',
        null,
        false
      );

      var retryBtn = document.getElementById('btnRetrySubmitExam');
      var chkBtn = document.getElementById('btnCheckExamServer');
      var backBtn = document.getElementById('btnBackToExam');
      var stEl = document.getElementById('examRecovStatus');

      if (retryBtn) {
        retryBtn.onclick = function () {
          closeModal();
          confirmSubmitExam(true, true);
        };
      }
      if (chkBtn) {
        chkBtn.onclick = async function () {
          if (!state.exam || state.exam.id_sesi !== sesiId) return;
          var reqEpoch = ApiClient.getSessionEpoch();
          var reqToken = ApiClient.getToken();
          chkBtn.disabled = true;
          if (retryBtn) retryBtn.disabled = true;
          if (stEl) {
            stEl.style.display = 'block';
            stEl.innerHTML = '<span class="badge badge-info">Memeriksa status sesi di server...</span>';
          }
          var probeSentRev = state.exam.mutRev;
          var probeRes = await ApiClient.call('autosaveExam', {
            id_sesi: sesiId,
            sisa_waktu_detik: state.exam.sisaDetik,
            jawaban: cloneAnswerMap(state.exam.jawaban),
            ragu_ragu: Object.assign({}, state.exam.ragu),
            jumlah_pelanggaran: state.exam.pelanggaran
          });
          if (isStaleCall(probeRes, reqEpoch, reqToken) || !state.exam || state.exam.id_sesi !== sesiId || state.exam.isSubmitting) return;
          if (probeRes && probeRes.code === 'ALREADY_FINISHED') {
            await handleExamAlreadyFinishedOnServer(reqEpoch, reqToken, probeRes.message);
            return;
          }
          chkBtn.disabled = false;
          if (retryBtn) retryBtn.disabled = false;
          if (probeRes && probeRes.success) {
            state.exam.syncedRev = Math.max(state.exam.syncedRev || 0, probeSentRev);
            state.exam.dirty = state.exam.mutRev !== probeSentRev;
            state.exam.lastSyncAt = Date.now();
            state.exam.syncStatus = state.exam.dirty ? 'pending' : 'synced';
            persistLocal();
            refreshExamSyncPill();
            if (stEl) {
              stEl.innerHTML = '<span class="badge badge-ok">Sesi masih aktif di server &amp; jawaban terbaru sudah tersimpan. Klik Kirim Ulang Sekarang untuk menyelesaikan ujian.</span>';
            }
          } else {
            if (stEl) {
              stEl.innerHTML = '<span class="badge badge-warn">' + esc((probeRes && probeRes.message) || 'Belum dapat terhubung ke server.') + '</span>';
            }
          }
        };
      }
      if (backBtn) {
        backBtn.onclick = function () {
          closeModal();
        };
      }
    }

    async function confirmSubmitExam(autoByTimer, skipPrompt) {
      var ex = state.exam;
      if (!ex || ex.id_sesi !== sesiId) return;
      if (ex.isSubmitting) return;
      var isSimulasi = !!ex.modeSimulasi;
      if (!autoByTimer && !skipPrompt && !confirm(isSimulasi
        ? 'Akhiri uji coba TKA dan tampilkan penskoran nilai sekarang? (Jawaban tidak disimpan ke database)'
        : 'Apakah Anda yakin ingin mengumpulkan seluruh jawaban sekarang?')) return;
      ex = state.exam;
      if (!ex || ex.id_sesi !== sesiId || ex.isSubmitting) return;

      ex.isSubmitting = true;
      if (autoByTimer && ex.sisaDetik <= 0) {
        ex.timeExpired = true;
        if (state.examTimer) {
          clearInterval(state.examTimer);
          state.examTimer = null;
        }
      }
      persistLocal();
      refreshExamSyncPill();

      var reqEpoch = ApiClient.getSessionEpoch();
      var reqToken = ApiClient.getToken();
      var res;

      if (isSimulasi) {
        var simDurSec = Math.max(0, Math.round((Date.now() - (ex.startedAtMs || Date.now())) / 1000));
        try {
          res = await ApiClient.call('gradeSimulasiExam', {
            id_paket: ex.paket.id_paket,
            jawaban: cloneAnswerMap(ex.jawaban),
            durasi_detik: simDurSec
          });
        } catch (errSim) {
          res = { success: false, code: 'NETWORK_ERROR', message: 'Koneksi gagal saat menghitung skor uji coba.' };
        }
        if (isStaleCall(res, reqEpoch, reqToken) || !state.exam || state.exam.id_sesi !== sesiId) return;
        if (!res || !res.success) {
          state.exam.isSubmitting = false;
          drawRunner();
          refreshExamSyncPill();
          toast((res && res.message) || 'Gagal menghitung skor uji coba. Periksa koneksi lalu coba klik Selesai & Lihat Skor lagi.', 'err');
          return;
        }
      } else {
        var payload = {
          id_sesi: sesiId,
          sisa_waktu_detik: ex.sisaDetik,
          jawaban: cloneAnswerMap(ex.jawaban),
          ragu_ragu: Object.assign({}, ex.ragu)
        };
        try {
          res = await ApiClient.call('submitExam', payload);
        } catch (err) {
          res = { success: false, code: 'NETWORK_ERROR', message: 'Koneksi gagal saat mengirim ujian.' };
        }
        if (isStaleCall(res, reqEpoch, reqToken) || !state.exam || state.exam.id_sesi !== sesiId) return;
        if (!res || !res.success) {
          state.exam.isSubmitting = false;
          state.exam.dirty = true;
          state.exam.syncStatus = 'error';
          persistLocal();
          drawRunner();
          refreshExamSyncPill();
          toast((res && res.message) || 'Gagal mengumpulkan ujian. Jawaban tetap tersimpan aman secara lokal.', 'err');
          openExamSubmitRecoveryModal(res);
          return;
        }
      }

      detachExamVisListener();
      detachOnlineSyncListeners();
      stopBackgroundTimers();
      closeModal();
      if (localKey) {
        try { localStorage.removeItem(localKey); } catch (e) {}
      }
      var resultData = res.data || {};
      state.exam = null;
      if (!isSimulasi) {
        await refreshBoot(true);
        if (isStaleCall(null, reqEpoch, reqToken)) return;
      }
      state.activeRoute = isSimulasi ? 'paket_ujian' : 'dashboard';
      renderAppShell();

      if (resultData.alreadyFinished) {
        openModal(
          'Ujian Sudah Tercatat Selesai',
          '<div class="badge badge-info mb-12" style="padding:10px 14px;border-radius:10px;white-space:normal;display:flex">' +
            esc(res.message || 'Ujian Anda sudah tercatat selesai sebelumnya di server.') +
          '</div>' +
          '<button type="button" class="btn btn-primary" onclick="document.getElementById(\'modalCloseBtn\').click()" style="width:100%">Tutup</button>',
          null,
          false
        );
      } else if (resultData.tampilkan_nilai) {
        var bahasList = resultData.pembahasan_list || [];
        var bahasHtml = bahasList.length
          ? '<h4 class="mb-12" style="text-align:left">Kunci Jawaban &amp; Pembahasan</h4>' +
            '<div class="tbl-wrap" style="max-height:340px;overflow-y:auto"><table class="tbl"><thead><tr><th>No</th><th>Status</th><th>Jawaban Anda</th><th>Kunci</th><th>Pembahasan</th></tr></thead><tbody>' +
            bahasList.map(function (b) {
              var ansTxt = Array.isArray(b.jawaban) ? b.jawaban.join(', ') : String(b.jawaban || '-');
              return '<tr>' +
                '<td><b>' + b.no + '</b></td>' +
                '<td><span class="badge ' + (b.benar ? 'badge-ok' : 'badge-bad') + '">' + (b.benar ? 'Benar' : 'Salah') + '</span></td>' +
                '<td><code>' + esc(ansTxt || '-') + '</code></td>' +
                '<td><span class="badge badge-info">' + esc(b.kunci || '-') + '</span></td>' +
                '<td style="text-align:left">' + (b.pembahasan ? esc(b.pembahasan) : '<span class="text-muted">-</span>') + '</td>' +
              '</tr>';
            }).join('') +
            '</tbody></table></div>'
          : '';

        openModal(
          resultData.mode_simulasi ? 'Hasil Uji Coba TKA (Non-DB)' : 'Ujian Selesai!',
          (resultData.mode_simulasi ? '<div class="badge badge-warn mb-12" style="display:flex;justify-content:center;padding:8px">Mode Uji Coba Non-DB — Skor &amp; jawaban ini tidak disimpan ke database.</div>' : '') +
          '<div style="text-align:center;padding:8px 16px 16px">' +
            '<h2>Skor Akhir</h2>' +
            '<div style="font-size:48px;font-weight:800;color:var(--brand-accent);margin:6px 0">' + esc(resultData.skor_akhir) + '</div>' +
            '<p>Benar: <b>' + resultData.jumlah_benar + '</b> • Salah: <b>' + resultData.jumlah_salah + '</b>' + (resultData.mode_simulasi ? ' • Non-DB' : (' • Percobaan #' + esc(resultData.percobaan_ke || 1))) + ' • Durasi: <b>' + esc(fmtDurSec(resultData.durasi_detik)) + '</b></p>' +
          '</div>' +
          bahasHtml,
          null,
          bahasList.length > 0
        );
      } else {
        toast('Jawaban ujian berhasil dikumpulkan!');
      }
    }

    drawRunner();
    if (initDirty && navigator.onLine !== false) {
      syncServer(true);
    }

    state.examTimer = setInterval(function () {
      if (!state.exam || state.exam.id_sesi !== sesiId || state.exam.isSubmitting) return;
      state.exam.sisaDetik = Math.max(0, state.exam.sisaDetik - 1);
      var el = document.getElementById('examTimerTxt');
      if (el) el.textContent = fmtTime(state.exam.sisaDetik);
      if (state.exam.sisaDetik <= 0) {
        state.exam.timeExpired = true;
        clearInterval(state.examTimer);
        state.examTimer = null;
        confirmSubmitExam(true, true);
      }
    }, 1000);

    state.autosaveTimer = setInterval(function () {
      if (state.exam && state.exam.id_sesi === sesiId && state.exam.dirty && !state.exam.isSubmitting) {
        syncServer();
      }
    }, 25000);
  }

  // ============================================
  // HALAMAN 7: MODUL SURVEI KARAKTER & LINGKUNGAN BELAJAR (CBT & RAPOR PENDIDIKAN)
  // ============================================
  var RAPOR_INDIKATOR_LIST = [
    'K.1 Beriman & Berakhlak Mulia',
    'K.2 Berkebinekaan Global',
    'K.3 Gotong Royong',
    'K.4 Mandiri',
    'K.5 Bernalar Kritis',
    'K.6 Kreatif',
    'D.1 Kualitas Pembelajaran',
    'D.2 Refleksi Pembelajaran',
    'D.3 Dukungan Sekolah',
    'D.4 Iklim Keamanan Sekolah',
    'D.6 Iklim Kesetaraan Gender',
    'D.8 Iklim Kebinekaan',
    'D.10 Iklim Inklusivitas',
    'Kesiapan & Kebiasaan TKA',
    'Saran & Masukan'
  ];

  async function startSurveyTrialById(surveis, idSv, triggerBtn, loadingLabel) {
    var reqEpoch = ApiClient.getSessionEpoch();
    var reqToken = ApiClient.getToken();
    var svObj = (surveis || []).find(function (x) { return x.id_survei === idSv; });
    var origHtml = triggerBtn ? triggerBtn.innerHTML : '';
    if (triggerBtn) {
      triggerBtn.disabled = true;
      triggerBtn.textContent = loadingLabel || 'Menyiapkan uji coba...';
    }
    var r = await ApiClient.call('getSurveiQuestions', { id_survei: idSv });
    if (isStaleCall(r, reqEpoch, reqToken)) return;
    if (triggerBtn) {
      triggerBtn.disabled = false;
      triggerBtn.innerHTML = origHtml;
      refreshIcons();
    }
    if (!r || !r.success || !r.data || !r.data.length) {
      toast((r && r.message) || 'Survei ini belum memiliki pertanyaan untuk diuji coba.', 'warn');
      return;
    }
    launchSurveyRunner({ survei: svObj, pertanyaan: r.data, jawaban: {}, progres_persen: 0 }, true);
  }

  function renderSurveiModule(c, kind) {
    var role = state.boot.user.role;
    var isDemoUser = !!(state.boot && state.boot.user && state.boot.user.is_demo);
    var isAdmin = role === 'Super Admin';
    var isGuru = role === 'Guru';
    var isUnifiedAdmin = (kind === 'all') || (isAdmin && !kind);
    var svKind = isUnifiedAdmin ? 'all' : ((kind === 'karakter') ? 'karakter' : 'lingkungan');
    var adminCat = isUnifiedAdmin ? (state.subTab.surveiAdminCat || 'all') : svKind;
    var effKind = isUnifiedAdmin ? adminCat : svKind;
    var isKarakter = effKind === 'karakter';
    var routeKey = isUnifiedAdmin ? 'survei' : (isKarakter ? 'survei_karakter' : 'survei_lingkungan');
    var allSurveis = state.boot.surveis || [];
    var karAllCnt = allSurveis.filter(isKarakterSurvei).length;
    var lingAllCnt = allSurveis.length - karAllCnt;
    var surveis = effKind === 'all'
      ? allSurveis
      : allSurveis.filter(function (sv) { return isKarakter ? isKarakterSurvei(sv) : !isKarakterSurvei(sv); });
    var fillableSurveis = isDemoUser
      ? []
      : surveis.filter(function (sv) { return sv.boleh_mengisi !== undefined ? sv.boleh_mengisi : true; });
    var trialSurveis = isGuru
      ? (isDemoUser ? surveis : surveis.filter(function (sv) { return sv.boleh_mengisi !== true; }))
      : [];

    var tabs = [];
    if (role === 'Siswa' || isDemoUser || (isGuru && (fillableSurveis.length || trialSurveis.length))) {
      tabs.push({ id: 'daftar', label: (isGuru || isDemoUser) ? 'Uji Coba Survei' : 'Daftar & Isi Survei' });
    }
    if (isAdmin) {
      tabs.push({
        id: 'kelola',
        label: effKind === 'all' ? 'Kelola & Impor Survei' : (isKarakter ? 'Kelola & Impor Karakter' : 'Kelola & Impor Lingkungan')
      });
    }
    if (isAdmin || (isGuru && !isDemoUser)) {
      tabs.push({ id: 'monitoring', label: 'Monitoring Responden' });
    }
    if (!isDemoUser) {
      tabs.push({
        id: 'analisis',
        label: effKind === 'all' ? 'Analisis & Rapor Survei' : (isKarakter ? 'Analisis Profil Karakter' : 'Analisis Rapor Lingkungan')
      });
    }

    if (!tabs.some(function (t) { return t.id === state.subTab[routeKey]; })) {
      state.subTab[routeKey] = isAdmin ? 'kelola' : ((isGuru && !isDemoUser && !fillableSurveis.length && !trialSurveis.length) ? 'monitoring' : (tabs[0] ? tabs[0].id : 'daftar'));
    }

    var bannerTitle = effKind === 'all'
      ? 'Survei Lingkungan &amp; Karakter'
      : (isKarakter ? 'Survei Karakter (Simulasi CBT TKA SD)' : 'Survei Lingkungan Belajar (Simulasi CBT TKA SD)');
    var bannerSub = effKind === 'all'
      ? 'Kelola paket <b>Survei Lingkungan Belajar (D.1–D.10)</b> &amp; <b>Survei Karakter (K.1–K.6)</b> dalam satu ruang terpadu. Pada akun Guru &amp; Siswa, keduanya tampil sebagai dua menu terpisah.'
      : (isKarakter
        ? 'Simulasi Survei Karakter berbasis 6 Dimensi Profil Pelajar (K.1–K.6) menyerupai pelaksanaan TKA sesungguhnya, tanpa token, dan terisolasi.'
        : 'Simulasi Survei Lingkungan Belajar berbasis Indikator Rapor Pendidikan (D.1–D.10) menyerupai Sulingjar TKA, tanpa token, dan terisolasi.');
    var bannerBadge = effKind === 'all' ? 'Lingkungan &amp; Karakter' : (isKarakter ? 'Survei Karakter • K.1–K.6' : 'Sulingjar CBT • D.1–D.10');

    var adminFilterHtml = isUnifiedAdmin
      ? '<div class="cat-pills" style="margin-bottom:14px">' +
          '<button type="button" class="cat-chip ' + (adminCat === 'all' ? 'active' : '') + '" data-sv-cat="all">Semua Survei <span class="cnt">' + allSurveis.length + '</span></button>' +
          '<button type="button" class="cat-chip ' + (adminCat === 'lingkungan' ? 'active' : '') + '" data-sv-cat="lingkungan">Lingkungan Belajar (D.1–D.10) <span class="cnt">' + lingAllCnt + '</span></button>' +
          '<button type="button" class="cat-chip ' + (adminCat === 'karakter' ? 'active' : '') + '" data-sv-cat="karakter">Survei Karakter (K.1–K.6) <span class="cnt">' + karAllCnt + '</span></button>' +
        '</div>'
      : '';

    c.innerHTML =
      '<div class="card mb-20" style="border-left:4px solid var(--brand-accent)">' +
        '<div class="row between" style="gap:10px;flex-wrap:wrap">' +
          '<div><h3 style="font-size:18px">' + bannerTitle + '</h3><p class="text-sm text-muted" style="margin:2px 0 0">' + bannerSub + '</p></div>' +
          '<span class="badge badge-info">' + bannerBadge + ' • Terisolasi</span>' +
        '</div>' +
      '</div>' +
      adminFilterHtml +
      '<div class="tabs">' +
        tabs.map(function (t) {
          return '<button class="tab-btn ' + (state.subTab[routeKey] === t.id ? 'active' : '') + '" data-stab="' + t.id + '">' + esc(t.label) + '</button>';
        }).join('') +
      '</div>' +
      '<div id="surveiTabBody"></div>';

    c.querySelectorAll('[data-sv-cat]').forEach(function (b) {
      b.onclick = function () {
        state.subTab.surveiAdminCat = b.getAttribute('data-sv-cat');
        renderSurveiModule(c, svKind);
      };
    });
    c.querySelectorAll('[data-stab]').forEach(function (b) {
      b.onclick = function () { state.subTab[routeKey] = b.getAttribute('data-stab'); renderSurveiModule(c, svKind); };
    });

    var body = document.getElementById('surveiTabBody');
    var activeTab = state.subTab[routeKey];

    if (activeTab === 'daftar') {
      if (isGuru) {
        var guruOfficialHtml = fillableSurveis.length
          ? '<div class="mb-20">' +
              '<div class="row between mb-12" style="gap:8px;flex-wrap:wrap">' +
                '<h3 style="margin:0;font-size:16px">Survei Resmi untuk Guru (Tersimpan ke Database)</h3>' +
                '<span class="badge badge-ok">Respon Resmi</span>' +
              '</div>' +
              '<div class="grid-2">' +
                fillableSurveis.map(function (sv) {
                  var isDone = sv.status_respon_saya === 'Selesai';
                  return '<div class="card card-hover">' +
                    '<div class="row between mb-12">' +
                      '<span class="badge badge-info">' + esc(sv.mode_rahasia || 'Anonim') + '</span>' +
                      '<span class="badge ' + (isDone ? 'badge-ok' : 'badge-warn') + '">' + esc((sv.status_respon_saya || 'Belum_Mulai').replace('_', ' ')) + '</span>' +
                    '</div>' +
                    '<h3 style="margin-bottom:6px">' + esc(sv.judul_survei) + '</h3>' +
                    '<p class="text-sm text-muted mb-12">' + esc(sv.deskripsi) + '</p>' +
                    '<div class="text-sm mb-12"><b>' + (sv.jumlah_pertanyaan || 0) + '</b> butir • Waktu <b>' + (sv.durasi_menit || 45) + ' menit</b> • Progres: <b>' + (sv.progres_saya || 0) + '%</b></div>' +
                    '<div class="prog-track mb-16"><div class="prog-fill" style="width:' + (sv.progres_saya || 0) + '%"></div></div>' +
                    '<div class="row" style="gap:8px;flex-wrap:wrap">' +
                      (isDone
                        ? '<button class="btn btn-sm" disabled>Sudah Diselesaikan</button>'
                        : '<button class="btn btn-primary btn-sm" data-start-survey="' + esc(sv.id_survei) + '">' + (sv.progres_saya > 0 ? 'Lanjutkan Survei Resmi' : 'Isi Survei Resmi') + '</button>') +
                      '<button class="btn btn-sm" data-sv-trial-run="' + esc(sv.id_survei) + '"' + (!sv.jumlah_pertanyaan ? ' disabled' : '') + ' title="Coba kerjakan &amp; lihat penskoran tanpa masuk ke database"><i data-lucide="play-circle"></i> Mulai Uji Coba</button>' +
                      '<button class="btn btn-sm" data-sv-trial-pv="' + esc(sv.id_survei) + '"' + (!sv.jumlah_pertanyaan ? ' disabled' : '') + '><i data-lucide="smartphone"></i> Pratinjau</button>' +
                    '</div>' +
                  '</div>';
                }).join('') +
              '</div>' +
            '</div>'
          : '';

        var guruTrialHtml =
          '<div class="card mb-16" style="border-left:4px solid var(--kpi-amber-border);background:var(--kpi-amber-bg)">' +
            '<div class="row between" style="gap:10px;flex-wrap:wrap">' +
              '<div>' +
                '<h3 style="margin:0 0 4px;font-size:15.5px">Mode Uji Coba Guru (Simulasi Tanpa Masuk Database)</h3>' +
                '<p class="text-sm text-muted" style="margin:0">Guru dapat meninjau tampilan layar siswa maupun mencoba mengerjakan paket ' + (isKarakter ? 'Survei Karakter' : 'Survei Lingkungan Belajar') + ' secara langsung. Jawaban uji coba <b>tidak disimpan</b> ke database dan tidak memengaruhi Rapor Pendidikan sekolah.</p>' +
              '</div>' +
              '<span class="badge badge-warn">Aman • Non-DB</span>' +
            '</div>' +
          '</div>' +
          '<div class="grid-2">' +
            (trialSurveis.length
              ? trialSurveis.map(function (sv) {
                  var qCnt = Number(sv.jumlah_pertanyaan || 0);
                  return '<div class="card card-hover">' +
                    '<div class="row between mb-12" style="gap:6px;flex-wrap:wrap">' +
                      '<div class="row" style="gap:6px;flex-wrap:wrap">' +
                        '<span class="badge badge-warn">Uji Coba • Tidak Disimpan</span>' +
                        '<span class="badge badge-draft">' + esc(sv.kelompok_responden || 'Siswa') + '</span>' +
                      '</div>' +
                      '<span class="badge badge-info">' + esc(sv.mode_rahasia || 'Anonim') + '</span>' +
                    '</div>' +
                    '<h3 style="margin-bottom:6px">' + esc(sv.judul_survei) + '</h3>' +
                    '<p class="text-sm text-muted mb-12">' + esc(sv.deskripsi) + '</p>' +
                    '<div class="text-sm mb-16"><b>' + qCnt + '</b> butir pertanyaan • Durasi <b>' + (sv.durasi_menit || 45) + ' menit</b> • Tanpa Token</div>' +
                    '<div class="row" style="gap:8px;flex-wrap:wrap">' +
                      '<button type="button" class="btn btn-sm" data-sv-trial-pv="' + esc(sv.id_survei) + '"' + (qCnt ? '' : ' disabled') + '><i data-lucide="smartphone"></i> Pratinjau (Desktop / HP)</button>' +
                      '<button type="button" class="btn btn-primary btn-sm" data-sv-trial-run="' + esc(sv.id_survei) + '"' + (qCnt ? '' : ' disabled') + '><i data-lucide="play-circle"></i> ' + (qCnt ? 'Mulai Uji Coba' : 'Belum Ada Butir') + '</button>' +
                    '</div>' +
                  '</div>';
                }).join('')
              : '<div class="card empty-state"><p>Belum ada paket ' + (isKarakter ? 'Survei Karakter' : 'Survei Lingkungan Belajar') + ' siswa yang aktif untuk diuji coba.</p></div>') +
          '</div>';

        body.innerHTML = guruOfficialHtml + guruTrialHtml;
      } else if (isDemoUser) {
        body.innerHTML =
          '<div class="card mb-16" style="border-left:4px solid var(--kpi-amber-border);background:var(--kpi-amber-bg)">' +
            '<div class="row between" style="gap:10px;flex-wrap:wrap">' +
              '<div>' +
                '<h3 style="margin:0 0 4px;font-size:15.5px">Mode Uji Coba Demo — ' + (isKarakter ? 'Survei Karakter' : 'Survei Lingkungan Belajar') + '</h3>' +
                '<p class="text-sm text-muted" style="margin:0">Anda dapat mencoba mengerjakan paket sampel berikut dan melihat hasil skor per dimensi secara instan tanpa masuk ke database.</p>' +
              '</div>' +
              '<span class="badge badge-warn">Aman • Non-DB</span>' +
            '</div>' +
          '</div>' +
          '<div class="grid-2">' +
            (surveis.length ? surveis.map(function (sv) {
              var qCnt = Number(sv.jumlah_pertanyaan || 0);
              return '<div class="card card-hover">' +
                '<div class="row between mb-12" style="gap:6px;flex-wrap:wrap">' +
                  '<span class="badge badge-info">' + esc(sv.mode_rahasia || 'Anonim') + '</span>' +
                  '<span class="badge badge-warn">Uji Coba • Non-DB</span>' +
                '</div>' +
                '<h3 style="margin-bottom:6px">' + esc(sv.judul_survei) + '</h3>' +
                '<p class="text-sm text-muted mb-12">' + esc(sv.deskripsi) + '</p>' +
                '<div class="text-sm mb-16"><b>' + qCnt + '</b> butir • Waktu <b>' + (sv.durasi_menit || 45) + ' menit</b> • Tanpa Token</div>' +
                '<button type="button" class="btn btn-primary" data-sv-trial-run="' + esc(sv.id_survei) + '"' + (qCnt ? '' : ' disabled') + '><i data-lucide="play-circle"></i> ' + (qCnt ? 'Mulai Uji Coba' : 'Belum Ada Butir') + '</button>' +
              '</div>';
            }).join('') : '<div class="card empty-state"><p>Belum ada paket sampel ' + (isKarakter ? 'Survei Karakter' : 'Survei Lingkungan Belajar') + ' yang diaktifkan untuk Mode Demo.</p></div>') +
          '</div>';
      } else {
        body.innerHTML = '<div class="grid-2">' +
          (fillableSurveis.length ? fillableSurveis.map(function (sv) {
            var isDone = sv.status_respon_saya === 'Selesai';
            return '<div class="card card-hover">' +
              '<div class="row between mb-12">' +
                '<span class="badge badge-info">' + esc(sv.mode_rahasia || 'Anonim') + '</span>' +
                '<span class="badge ' + (isDone ? 'badge-ok' : 'badge-warn') + '">' + esc((sv.status_respon_saya || 'Belum_Mulai').replace('_', ' ')) + '</span>' +
              '</div>' +
              '<h3 style="margin-bottom:6px">' + esc(sv.judul_survei) + '</h3>' +
              '<p class="text-sm text-muted mb-12">' + esc(sv.deskripsi) + '</p>' +
              '<div class="text-sm mb-12"><b>' + (sv.jumlah_pertanyaan || 0) + '</b> butir • Waktu <b>' + (sv.durasi_menit || 45) + ' menit</b> • Progres: <b>' + (sv.progres_saya || 0) + '%</b></div>' +
              '<div class="prog-track mb-16"><div class="prog-fill" style="width:' + (sv.progres_saya || 0) + '%"></div></div>' +
              (isDone
                ? '<button class="btn btn-sm" disabled>Sudah Diselesaikan</button>'
                : '<button class="btn btn-primary" data-start-survey="' + esc(sv.id_survei) + '">' + (sv.progres_saya > 0 ? 'Lanjutkan Survei CBT' : 'Mulai Survei CBT') + '</button>') +
            '</div>';
          }).join('') : '<div class="card empty-state"><p>Belum ada paket ' + (isKarakter ? 'Survei Karakter' : 'Survei Lingkungan Belajar') + ' aktif untuk kelompok responden Anda.</p></div>') +
        '</div>';
      }

      body.querySelectorAll('[data-start-survey]').forEach(function (b) {
        b.onclick = function () { promptStartSurvey(b.getAttribute('data-start-survey')); };
      });
      body.querySelectorAll('[data-sv-trial-pv]').forEach(function (b) {
        b.onclick = async function () {
          var reqEpoch = ApiClient.getSessionEpoch();
          var reqToken = ApiClient.getToken();
          var idSv = b.getAttribute('data-sv-trial-pv');
          var svObj = surveis.find(function (x) { return x.id_survei === idSv; });
          var origHtml = b.innerHTML;
          b.disabled = true;
          b.textContent = 'Memuat...';
          var r = await ApiClient.call('getSurveiQuestions', { id_survei: idSv });
          if (isStaleCall(r, reqEpoch, reqToken)) return;
          b.disabled = false;
          b.innerHTML = origHtml;
          refreshIcons();
          if (!r.success || !r.data || !r.data.length) {
            toast((r && r.message) || 'Survei ini belum memiliki pertanyaan untuk dipratinjau.', 'warn');
            return;
          }
          openSurveiPreviewModal(svObj, r.data, {
            titlePrefix: 'Pratinjau Layar Siswa',
            launchLabel: (isGuru || isDemoUser) ? 'Mulai Uji Coba' : 'Buka Mode CBT Penuh',
            onLaunchFullscreen: function () {
              launchSurveyRunner({ survei: svObj, pertanyaan: r.data, jawaban: {}, progres_persen: 0 }, true);
            }
          });
        };
      });
      body.querySelectorAll('[data-sv-trial-run]').forEach(function (b) {
        b.onclick = function () {
          startSurveyTrialById(surveis, b.getAttribute('data-sv-trial-run'), b, 'Menyiapkan uji coba...');
        };
      });
    } else if (activeTab === 'kelola') {
      renderSurveiAdminManage(body, surveis, effKind);
    } else if (activeTab === 'monitoring') {
      renderSurveiMonitoringTab(body, surveis, effKind);
    } else if (activeTab === 'analisis') {
      renderSurveiAnalyticsTab(body, surveis, effKind);
    }
    refreshIcons();
  }

  function promptStartSurvey(idSurvei) {
    var sv = (state.boot.surveis || []).find(function (x) { return x.id_survei === idSurvei; });
    var user = (state.boot && state.boot.user) || {};
    if (!sv) return;
    if (!sv.jumlah_pertanyaan) {
      toast('Survei ini belum memiliki daftar pertanyaan.', 'warn');
      return;
    }

    var svLabelJenis = isKarakterSurvei(sv) ? 'Survei Karakter' : 'Survei Lingkungan Belajar';
    openModal(
      'Konfirmasi Data Peserta — Simulasi Survei CBT',
      '<div class="badge badge-info mb-16" style="padding:10px 14px;border-radius:10px;white-space:normal;display:flex">' +
        'Tampilan pengerjaan dibuat menyerupai pelaksanaan <b>Survei Karakter &amp; Sulingjar TKA sesungguhnya</b>. Tidak ada jawaban benar atau salah; identitas Anda dijaga sesuai mode kerahasiaan.' +
      '</div>' +
      '<div class="card mb-16" style="background:var(--bg-subtle);padding:14px">' +
        '<div class="grid-2" style="gap:10px;font-size:13.5px">' +
          '<div><span class="text-muted">Nama Peserta</span><div><b>' + esc(user.nama) + '</b></div></div>' +
          '<div><span class="text-muted">Username / NISN</span><div><code>' + esc(user.username) + '</code></div></div>' +
          '<div><span class="text-muted">Kelas / Peran</span><div><b>' + esc(user.kelas_rombel || user.role) + '</b></div></div>' +
          '<div><span class="text-muted">Sekolah</span><div><b>' + esc(user.nama_sekolah || 'Pusat') + '</b></div></div>' +
          '<div><span class="text-muted">Paket Survei</span><div><b>' + esc(sv.judul_survei) + '</b></div></div>' +
          '<div><span class="text-muted">Jumlah &amp; Waktu</span><div><b>' + (sv.jumlah_pertanyaan || 0) + ' butir • ' + (sv.durasi_menit || 45) + ' menit</b></div></div>' +
        '</div>' +
      '</div>' +
      '<form id="svConfirmForm">' +
        (sv.wajib_token ? '<div class="field"><label>Token Survei (Minta kepada Guru/Pengawas)</label><input class="input" id="svTokInp" placeholder="Masukkan token survei..." style="text-transform:uppercase;font-weight:700" required></div>' : '') +
        '<label class="mb-16" style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;font-size:13.5px">' +
          '<input type="checkbox" id="svReadyChk" required style="margin-top:3px">' +
          '<span>Data peserta di atas sudah benar dan saya siap mengisi ' + esc(svLabelJenis) + ' secara jujur.</span>' +
        '</label>' +
        '<div id="svTokErr" class="field-err mb-12"></div>' +
        '<button class="btn btn-primary" id="svStartConfirmBtn" type="submit" style="width:100%">Mulai Mengerjakan</button>' +
      '</form>',
      null,
      false
    );

    document.getElementById('svConfirmForm').onsubmit = async function (e) {
      e.preventDefault();
      var reqEpoch = ApiClient.getSessionEpoch();
      var reqToken = ApiClient.getToken();
      var btn = document.getElementById('svStartConfirmBtn');
      var errEl = document.getElementById('svTokErr');
      var tokEl = document.getElementById('svTokInp');
      errEl.textContent = '';
      btn.disabled = true;
      btn.textContent = 'Menyiapkan ruang survei...';
      var r = await ApiClient.call('startSurvei', {
        id_survei: idSurvei,
        token_survei: tokEl ? tokEl.value.trim().toUpperCase() : ''
      });
      if (isStaleCall(r, reqEpoch, reqToken)) return;
      if (!r.success) {
        btn.disabled = false;
        btn.textContent = 'Mulai Mengerjakan';
        if (errEl) errEl.textContent = r.message;
        return;
      }
      closeModal();
      launchSurveyRunner(r.data, false);
    };
  }

  function launchSurveyRunner(data, isPreview) {
    stopBackgroundTimers();
    destroyCharts();
    detachExamVisListener();
    detachOnlineSyncListeners();

    var previewFlag = !!isPreview;
    var durMenit = Math.max(5, Number((data.survei && data.survei.durasi_menit) || 45) || 45);
    var totalSec = durMenit * 60;
    var elapsedSec = data.waktu_mulai ? Math.max(0, Math.floor((Date.now() - new Date(data.waktu_mulai).getTime()) / 1000)) : 0;
    var initialLeft = previewFlag ? totalSec : Math.max(300, totalSec - elapsedSec);

    var svUid = (state.boot && state.boot.user && state.boot.user.id_user)
      ? String(state.boot.user.id_user).trim()
      : ApiClient.getTokenUserId();
    var svId = (data.survei && data.survei.id_survei) ? String(data.survei.id_survei).trim() : '';
    var svRespId = (!previewFlag && data.id_respon && data.id_respon !== 'PREVIEW') ? String(data.id_respon).trim() : '';
    var localKey = (!previewFlag && svUid && svId && svRespId)
      ? ('cbt_sv_local_' + svUid + '_' + svId + '_' + svRespId)
      : '';
    var savedLocal = null;
    if (!previewFlag && localKey) {
      try {
        var parsedSv = JSON.parse(localStorage.getItem(localKey) || 'null');
        if (
          parsedSv && typeof parsedSv === 'object' &&
          (!parsedSv.uid || String(parsedSv.uid) === svUid) &&
          (!parsedSv.id_respon || String(parsedSv.id_respon) === svRespId)
        ) {
          savedLocal = parsedSv;
        }
      } catch (e) {}
    }

    var srvSvJawaban = cloneAnswerMap((data && data.jawaban) || {});
    var srvSvStartTs = (data && data.waktu_mulai) ? new Date(data.waktu_mulai).getTime() : 0;
    if (isNaN(srvSvStartTs)) srvSvStartTs = 0;

    var useSvLocalJawaban = false;
    var initSvMutRev = 0;
    var initSvSyncedRev = 0;
    if (!previewFlag && savedLocal) {
      var localSvTs = Number(savedLocal.updatedAt || 0);
      if (isNaN(localSvTs)) localSvTs = 0;
      if (typeof savedLocal.mutRev === 'number') {
        var hasUnsyncedSv = (Number(savedLocal.mutRev || 0) > Number(savedLocal.syncedRev || 0)) || !!savedLocal.unsynced;
        initSvMutRev = Math.max(0, Number(savedLocal.mutRev || 0));
        initSvSyncedRev = Math.max(0, Number(savedLocal.syncedRev || 0));
        if (hasUnsyncedSv && (!srvSvStartTs || !localSvTs || localSvTs >= srvSvStartTs)) {
          useSvLocalJawaban = true;
        }
      } else if (hasAnswerMapChanges(srvSvJawaban, savedLocal.jawaban)) {
        if (!srvSvStartTs || !localSvTs || localSvTs >= srvSvStartTs) {
          useSvLocalJawaban = true;
          initSvMutRev = 1;
          initSvSyncedRev = 0;
        }
      }
    }

    var mergedSvJawaban = useSvLocalJawaban
      ? Object.assign({}, srvSvJawaban, cloneAnswerMap((savedLocal && savedLocal.jawaban) || {}))
      : srvSvJawaban;
    var initSvDirty = !previewFlag && useSvLocalJawaban && (initSvMutRev > initSvSyncedRev);
    var totalQCount = (data.pertanyaan || []).length;

    state.surveyRun = {
      uid: svUid,
      id_respon: svRespId || (previewFlag ? 'PREVIEW' : ''),
      survei: data.survei,
      pertanyaan: data.pertanyaan || [],
      jawaban: mergedSvJawaban,
      ragu: Object.assign({}, (!previewFlag && savedLocal && savedLocal.ragu) || {}),
      idx: (!previewFlag && savedLocal && Number(savedLocal.idx)) ? Math.min(Number(savedLocal.idx), Math.max(0, totalQCount - 1)) : 0,
      fontSize: 15,
      sisaDetik: initialLeft,
      progres: data.progres_persen || 0,
      mutRev: initSvMutRev,
      syncedRev: initSvSyncedRev,
      dirty: initSvDirty,
      dirtyChanges: initSvDirty ? 1 : 0,
      isSyncing: false,
      syncQueued: false,
      isSubmitting: false,
      timeExpired: !previewFlag && initialLeft <= 0,
      lastSyncAt: (savedLocal && Number(savedLocal.syncedAt)) || 0,
      syncStatus: previewFlag ? 'preview' : (initSvDirty ? (navigator.onLine === false ? 'offline' : 'pending') : 'synced'),
      isPreview: previewFlag
    };

    function isAnswered(val) {
      return hasNonEmptyAnswer(val);
    }

    function calcProg() {
      var tot = state.surveyRun.pertanyaan.length;
      if (!tot) return 0;
      var ans = state.surveyRun.pertanyaan.filter(function (q) {
        return isAnswered(state.surveyRun.jawaban[q.id_tanya]);
      }).length;
      return Math.round((ans / tot) * 100);
    }

    function getSvSyncBadgeInfo() {
      var sr = state.surveyRun;
      if (!sr) return { cls: 'badge-ok', text: 'Tersimpan' };
      if (sr.isPreview) return { cls: 'badge-warn', text: sr.isSubmitting ? 'Menghitung skor...' : 'Uji Coba (Tanpa DB)' };
      if (sr.isSubmitting) return { cls: 'badge-info', text: 'Mengirim survei...' };
      if (sr.isSyncing) return { cls: 'badge-info', text: 'Menyimpan ke server...' };
      if (sr.syncStatus === 'error') return { cls: 'badge-bad', text: 'Gagal kirim • Tersimpan lokal' };
      if (sr.syncStatus === 'offline' || (sr.dirty && navigator.onLine === false)) return { cls: 'badge-warn', text: 'Offline • Disimpan lokal' };
      if (sr.dirty) return { cls: 'badge-warn', text: 'Belum sinkron • Disimpan lokal' };
      return { cls: 'badge-ok', text: 'Tersimpan otomatis (' + sr.progres + '%)' };
    }

    function refreshSvSavePill() {
      var sr = state.surveyRun;
      var pill = document.getElementById('svSaveStatus');
      if (pill && document.body.contains(pill)) {
        var info = getSvSyncBadgeInfo();
        pill.className = 'badge ' + info.cls;
        pill.textContent = info.text;
      }
      if (!sr || sr.isPreview) return;
      var lockBtns = !!sr.isSubmitting;
      var bf = document.getElementById('btnSvFinish');
      var bfs = document.getElementById('btnSvFinishSide');
      var bex = document.getElementById('svExitBtn');
      if (bf) {
        bf.disabled = lockBtns;
        bf.textContent = lockBtns ? 'Mengumpulkan...' : 'Selesai & Kumpulkan';
      }
      if (bfs) {
        bfs.disabled = lockBtns;
        bfs.textContent = lockBtns ? 'Mengumpulkan...' : 'Kumpulkan Survei';
      }
      if (bex) {
        bex.disabled = lockBtns;
      }
    }

    function persistSvLocal() {
      var sr = state.surveyRun;
      if (previewFlag || !sr || !localKey || sr.id_respon !== svRespId) return;
      try {
        localStorage.setItem(localKey, JSON.stringify({
          uid: svUid,
          id_respon: svRespId,
          mutRev: sr.mutRev,
          syncedRev: sr.syncedRev,
          unsynced: !!sr.dirty,
          updatedAt: Date.now(),
          syncedAt: sr.lastSyncAt || 0,
          idx: sr.idx,
          jawaban: cloneAnswerMap(sr.jawaban),
          ragu: Object.assign({}, sr.ragu)
        }));
      } catch (e) {}
    }

    function markSvMutated(countForThreshold) {
      var sr = state.surveyRun;
      if (!sr) return;
      if (previewFlag) return;
      if (sr.id_respon !== svRespId) return;
      sr.mutRev = (sr.mutRev || 0) + 1;
      sr.dirty = true;
      if (countForThreshold !== false) {
        sr.dirtyChanges = (sr.dirtyChanges || 0) + 1;
      }
      sr.syncStatus = (navigator.onLine === false) ? 'offline' : 'pending';
      sr.progres = calcProg();
      persistSvLocal();
      refreshSvSavePill();
    }

    async function handleSurveyAlreadySentOnServer(reqEpoch, reqToken, msg) {
      if (isStaleCall(null, reqEpoch, reqToken) || !state.surveyRun || state.surveyRun.id_respon !== svRespId) return;
      detachOnlineSyncListeners();
      stopBackgroundTimers();
      closeModal();
      if (localKey) {
        try { localStorage.removeItem(localKey); } catch (e) {}
      }
      state.surveyRun = null;
      await refreshBoot(true);
      if (isStaleCall(null, reqEpoch, reqToken)) return;
      renderAppShell();
      openModal(
        'Survei Sudah Tercatat Terkumpul',
        '<div class="badge badge-info mb-12" style="padding:10px 14px;border-radius:10px;white-space:normal;display:flex">' +
          esc(msg || 'Pengisian survei Anda sudah tercatat selesai dan tersimpan di server.') +
        '</div>' +
        '<button type="button" class="btn btn-primary" onclick="document.getElementById(\'modalCloseBtn\').click()" style="width:100%">Mengerti</button>',
        null,
        false
      );
    }

    async function saveSurveyAuto(force) {
      var sr = state.surveyRun;
      if (previewFlag || !sr || !sr.id_respon || sr.id_respon !== svRespId || sr.isSubmitting) return false;
      if (!force && !sr.dirty && sr.mutRev <= sr.syncedRev) return true;
      if (sr.isSyncing) {
        sr.syncQueued = true;
        return false;
      }

      sr.isSyncing = true;
      sr.syncQueued = false;
      sr.syncStatus = 'syncing';
      refreshSvSavePill();

      var sentRev = sr.mutRev;
      var snapshotJawaban = cloneAnswerMap(sr.jawaban);
      var reqEpoch = ApiClient.getSessionEpoch();
      var reqToken = ApiClient.getToken();

      var res;
      try {
        res = await ApiClient.call('autosaveSurvei', {
          id_respon: svRespId,
          jawaban: snapshotJawaban
        });
      } catch (err) {
        res = { success: false, code: 'NETWORK_ERROR', message: 'Koneksi ke server gagal.' };
      }

      if (isStaleCall(res, reqEpoch, reqToken) || !state.surveyRun || state.surveyRun.id_respon !== svRespId) {
        return false;
      }

      sr = state.surveyRun;
      sr.isSyncing = false;
      if (sr.isSubmitting) {
        return false;
      }

      if (res && res.success) {
        sr.syncedRev = Math.max(sr.syncedRev || 0, sentRev);
        sr.lastSyncAt = Date.now();
        if (res.data && typeof res.data.progres_persen !== 'undefined') {
          sr.progres = res.data.progres_persen;
        }
        if (sr.mutRev === sentRev) {
          sr.dirty = false;
          sr.dirtyChanges = 0;
          sr.syncStatus = 'synced';
        } else {
          sr.dirty = true;
          sr.syncQueued = true;
          sr.syncStatus = 'pending';
        }
        persistSvLocal();
        refreshSvSavePill();
        if (sr.syncQueued && !sr.isSubmitting) {
          sr.syncQueued = false;
          return await saveSurveyAuto(true);
        }
        return true;
      }

      var errLow = String((res && res.message) || '').toLowerCase();
      if ((res && res.code === 'ALREADY_FINISHED') || errLow.indexOf('sudah dikirim') > -1) {
        sr.syncQueued = false;
        sr.syncStatus = 'error';
        refreshSvSavePill();
        await handleSurveyAlreadySentOnServer(reqEpoch, reqToken, res && res.message);
        return false;
      }

      sr.dirty = true;
      sr.syncStatus = 'offline';
      sr.syncQueued = false;
      persistSvLocal();
      refreshSvSavePill();
      return false;
    }

    function fmtSvTime(sec) {
      var m = Math.floor(sec / 60);
      var s = sec % 60;
      return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    }

    function openSurveySubmitRecoveryModal(errRes) {
      var sr = state.surveyRun;
      if (!sr || sr.id_respon !== svRespId) return;
      var isTimeout = !!(errRes && (errRes.code === 'TIMEOUT' || errRes.code === 'RETRY_BLOCKED_UNCERTAIN' || errRes.maybeProcessed));
      var errDetail = (errRes && errRes.message) ? errRes.message : 'Gagal menghubungi server saat mengirim survei.';
      openModal(
        'Pengumpulan Survei Belum Terkonfirmasi',
        '<div class="badge badge-bad mb-12" style="padding:10px 14px;border-radius:10px;white-space:normal;display:flex">' +
          esc(errDetail) +
        '</div>' +
        '<div class="card mb-16" style="background:var(--bg-subtle);padding:12px 14px">' +
          '<p class="text-sm" style="margin:0 0 8px"><b>Seluruh jawaban survei Anda masih tersimpan aman secara lokal</b> di perangkat ini dan tidak dihapus.</p>' +
          (isTimeout
            ? '<p class="text-sm text-muted" style="margin:0">Permintaan timeout: penghentian tunggu di browser tidak membatalkan proses di server. Klik <b>Periksa Status di Server</b> terlebih dahulu untuk memastikan survei belum tercatat terkumpul sebelum menekan <b>Kirim Ulang Survei</b>.</p>'
            : '<p class="text-sm text-muted" style="margin:0">Periksa koneksi internet Anda lalu klik <b>Kirim Ulang Survei</b>.</p>') +
        '</div>' +
        '<div id="svRecovStatus" class="text-sm mb-12" style="display:none"></div>' +
        '<div class="row" style="gap:8px;flex-wrap:wrap">' +
          '<button type="button" class="btn btn-primary" id="btnRetrySubmitSv" style="flex:1;min-width:150px">Kirim Ulang Survei</button>' +
          '<button type="button" class="btn" id="btnCheckSvServer" style="flex:1;min-width:150px">Periksa Status di Server</button>' +
          (!sr.timeExpired ? '<button type="button" class="btn" id="btnBackToSv" style="width:100%">Kembali ke Survei</button>' : '') +
        '</div>',
        null,
        false
      );

      var retryBtn = document.getElementById('btnRetrySubmitSv');
      var chkBtn = document.getElementById('btnCheckSvServer');
      var backBtn = document.getElementById('btnBackToSv');
      var stEl = document.getElementById('svRecovStatus');

      if (retryBtn) {
        retryBtn.onclick = function () {
          closeModal();
          executeSubmitSurvey(true);
        };
      }
      if (chkBtn) {
        chkBtn.onclick = async function () {
          if (!state.surveyRun || state.surveyRun.id_respon !== svRespId) return;
          var reqEpoch = ApiClient.getSessionEpoch();
          var reqToken = ApiClient.getToken();
          chkBtn.disabled = true;
          if (retryBtn) retryBtn.disabled = true;
          if (stEl) {
            stEl.style.display = 'block';
            stEl.innerHTML = '<span class="badge badge-info">Memeriksa status survei di server...</span>';
          }
          var probeSvSentRev = state.surveyRun.mutRev;
          var probeRes = await ApiClient.call('autosaveSurvei', {
            id_respon: svRespId,
            jawaban: cloneAnswerMap(state.surveyRun.jawaban)
          });
          if (isStaleCall(probeRes, reqEpoch, reqToken) || !state.surveyRun || state.surveyRun.id_respon !== svRespId || state.surveyRun.isSubmitting) return;
          var errLow = String((probeRes && probeRes.message) || '').toLowerCase();
          if ((probeRes && probeRes.code === 'ALREADY_FINISHED') || errLow.indexOf('sudah dikirim') > -1) {
            await handleSurveyAlreadySentOnServer(reqEpoch, reqToken, probeRes && probeRes.message);
            return;
          }
          chkBtn.disabled = false;
          if (retryBtn) retryBtn.disabled = false;
          if (probeRes && probeRes.success) {
            state.surveyRun.syncedRev = Math.max(state.surveyRun.syncedRev || 0, probeSvSentRev);
            state.surveyRun.dirty = state.surveyRun.mutRev !== probeSvSentRev;
            if (!state.surveyRun.dirty) state.surveyRun.dirtyChanges = 0;
            state.surveyRun.lastSyncAt = Date.now();
            if (probeRes.data && typeof probeRes.data.progres_persen !== 'undefined') {
              state.surveyRun.progres = probeRes.data.progres_persen;
            }
            state.surveyRun.syncStatus = state.surveyRun.dirty ? 'pending' : 'synced';
            persistSvLocal();
            refreshSvSavePill();
            if (stEl) {
              stEl.innerHTML = '<span class="badge badge-ok">Survei masih berstatus aktif &amp; seluruh jawaban terbaru sudah tersimpan. Klik Kirim Ulang Survei untuk menyelesaikan.</span>';
            }
          } else {
            if (stEl) {
              stEl.innerHTML = '<span class="badge badge-warn">' + esc((probeRes && probeRes.message) || 'Belum dapat terhubung ke server.') + '</span>';
            }
          }
        };
      }
      if (backBtn) {
        backBtn.onclick = function () {
          closeModal();
        };
      }
    }

    async function openSurveyTrialScoreModal() {
      var sr = state.surveyRun;
      if (!sr || !sr.isPreview || sr.isSubmitting) return;
      sr.isSubmitting = true;
      refreshSvSavePill();
      var bf = document.getElementById('btnSvFinish');
      var bfs = document.getElementById('btnSvFinishSide');
      var bex = document.getElementById('svExitBtn');
      if (bf) { bf.disabled = true; bf.textContent = 'Menghitung Skor...'; }
      if (bfs) { bfs.disabled = true; bfs.textContent = 'Menghitung Skor...'; }
      if (bex) bex.disabled = true;

      var reqEpoch = ApiClient.getSessionEpoch();
      var reqToken = ApiClient.getToken();
      var res;
      try {
        res = await ApiClient.call('gradeSimulasiSurvei', {
          id_survei: sr.survei && sr.survei.id_survei,
          jawaban: cloneAnswerMap(sr.jawaban)
        });
      } catch (err) {
        res = { success: false, code: 'NETWORK_ERROR', message: 'Koneksi gagal saat menghitung skor uji coba survei.' };
      }

      if (isStaleCall(res, reqEpoch, reqToken) || !state.surveyRun || !state.surveyRun.isPreview) return;
      sr.isSubmitting = false;
      refreshSvSavePill();
      if (bf) { bf.disabled = false; bf.textContent = 'Selesai & Lihat Skor'; }
      if (bfs) { bfs.disabled = false; bfs.textContent = 'Selesai & Lihat Skor'; }
      if (bex) bex.disabled = false;

      if (!res || !res.success || !res.data) {
        toast((res && res.message) || 'Gagal menghitung skor uji coba survei.', 'err');
        return;
      }

      var sd = res.data;
      var dims = sd.dimensiSummary || [];
      var qItems = sd.pertanyaan || [];
      var curRoleLbl = (state.boot && state.boot.user && state.boot.user.role) || 'Guru';
      var isSvKarScore = isKarakterSurvei(sr.survei);
      var hasOverall = (sd.indeks_rata_rata !== null && sd.indeks_rata_rata !== undefined);
      var ovKat = sd.kategori_umum || '';
      var ovBadgeCls = ovKat === 'Baik' ? 'badge-ok' : (ovKat === 'Sedang' ? 'badge-warn' : 'badge-bad');

      var dimCardsHtml = dims.length
        ? '<div class="rapor-grid mb-16">' +
            dims.map(function (d) {
              var idxVal = d.indeks !== undefined ? Number(d.indeks) : 0;
              var kat = d.kategori || (idxVal >= 70 ? 'Baik' : (idxVal >= 50 ? 'Sedang' : 'Kurang'));
              var cls = kat === 'Baik' ? 'rapor-baik' : (kat === 'Sedang' ? 'rapor-sedang' : 'rapor-kurang');
              var bCls = kat === 'Baik' ? 'badge-ok' : (kat === 'Sedang' ? 'badge-warn' : 'badge-bad');
              return '<div class="rapor-card ' + cls + '">' +
                '<div class="row between mb-12" style="gap:6px"><strong style="font-size:13.5px">' + esc(d.dimensi) + '</strong><span class="badge ' + bCls + '">' + esc(kat) + '</span></div>' +
                '<div class="row between mb-12" style="align-items:baseline"><span style="font-size:24px;font-weight:800">' + idxVal + '<small style="font-size:12.5px;font-weight:500;color:var(--text-muted)">/100</small></span><span class="text-sm text-muted">Skala ' + esc(d.rata_rata) + '/4 (' + (d.jumlah_butir || '-') + ' butir)</span></div>' +
                '<div class="text-sm text-muted" style="line-height:1.45"><b>Saran Pembenahan:</b> ' + esc(d.rekomendasi || '-') + '</div>' +
              '</div>';
            }).join('') +
          '</div>'
        : '<div class="card mb-16 text-sm text-muted" style="background:var(--bg-subtle);padding:12px 14px">Belum ada butir <b>Skala Penilaian</b> yang diisi untuk menghitung indeks dimensi (0–100).</div>';

      var nonScaleAnswered = qItems.filter(function (q) {
        if (q.tipe_pertanyaan === 'Skala_Penilaian') return false;
        if (q.tipe_pertanyaan === 'Isian') return Array.isArray(q.isian) && q.isian.length > 0;
        return q.distribusi && Object.keys(q.distribusi).length > 0;
      });
      var nonScaleHtml = nonScaleAnswered.length
        ? '<div class="card mb-16" style="padding:12px 14px">' +
            '<h4 style="margin:0 0 8px">Ringkasan Jawaban Non-Skala (PG / Isian)</h4>' +
            nonScaleAnswered.map(function (q) {
              var ansTxt = q.tipe_pertanyaan === 'Isian'
                ? q.isian.map(function (it) { return it.jawaban; }).join(', ')
                : Object.keys(q.distribusi || {}).join(', ');
              return '<div class="text-sm" style="padding:6px 0;border-bottom:1px solid var(--border-color)"><b>' + q.nomor_urut + '.</b> ' + esc(q.teks_pertanyaan) + '<div class="text-muted">Jawaban Anda: <code>' + esc(ansTxt) + '</code></div></div>';
            }).join('') +
          '</div>'
        : '';

      openModal(
        'Hasil Penskoran Uji Coba ' + (isSvKarScore ? 'Survei Karakter' : 'Survei Lingkungan') + ' (Non-DB)',
        '<div class="badge badge-warn mb-16" style="padding:10px 14px;border-radius:10px;white-space:normal;display:flex">' +
          '<b>Mode Uji Coba Non-DB (' + esc(curRoleLbl) + '):</b> Skor di bawah dihitung untuk pratinjau simulasi dan <b>TIDAK disimpan ke database</b> maupun memengaruhi Rapor Pendidikan sekolah.' +
        '</div>' +
        '<div class="card mb-16" style="background:var(--bg-subtle);padding:14px">' +
          '<div class="grid-3" style="text-align:center;gap:10px">' +
            '<div><div class="text-sm text-muted">Butir Terjawab</div><strong style="font-size:22px">' + esc(sd.total_terjawab) + '/' + esc(sd.total_butir) + '</strong></div>' +
            '<div><div class="text-sm text-muted">Indeks Rata-rata</div><strong style="font-size:24px;color:var(--brand-accent)">' + (hasOverall ? (esc(sd.indeks_rata_rata) + '/100') : '-') + '</strong></div>' +
            '<div><div class="text-sm text-muted">Predikat Simulasi</div><div style="margin-top:4px">' + (hasOverall ? '<span class="badge ' + ovBadgeCls + '">' + esc(ovKat) + '</span>' : '<span class="badge badge-draft">Belum Dinilai</span>') + '</div></div>' +
          '</div>' +
        '</div>' +
        dimCardsHtml +
        nonScaleHtml +
        '<div class="row" style="gap:10px;flex-wrap:wrap">' +
          '<button type="button" class="btn" id="btnBackSvTrialEdit" style="flex:1;min-width:160px">Kembali Ubah Jawaban</button>' +
          '<button type="button" class="btn btn-primary" id="btnExitSvPrevModal" style="flex:1;min-width:160px">Selesai &amp; Keluar Uji Coba</button>' +
        '</div>',
        null,
        true
      );

      var backEditBtn = document.getElementById('btnBackSvTrialEdit');
      if (backEditBtn) {
        backEditBtn.onclick = function () { closeModal(); };
      }
      var exitSvBtn = document.getElementById('btnExitSvPrevModal');
      if (exitSvBtn) {
        exitSvBtn.onclick = function () {
          closeModal();
          toast('Uji coba survei selesai (tidak masuk ke database).', 'info');
          detachOnlineSyncListeners();
          stopBackgroundTimers();
          state.surveyRun = null;
          renderAppShell();
        };
      }
    }

    function openFinalSubmitDialog(autoExpired) {
      var sr = state.surveyRun;
      if (!sr || sr.isSubmitting) return;
      if (sr.isPreview) {
        openSurveyTrialScoreModal();
        return;
      }

      var missingIdx = [];
      var raguCount = 0;
      var ansCount = 0;
      sr.pertanyaan.forEach(function (q, i) {
        if (sr.ragu[q.id_tanya]) raguCount++;
        if (isAnswered(sr.jawaban[q.id_tanya])) ansCount++;
        else if (q.wajib_isi) missingIdx.push(i + 1);
      });

      if (!autoExpired && missingIdx.length) {
        openModal(
          'Periksa Kembali Jawaban Anda',
          '<div class="badge badge-warn mb-12" style="padding:10px 14px;border-radius:10px;white-space:normal;display:flex">' +
            'Masih ada <b>' + missingIdx.length + '</b> pertanyaan wajib yang belum diisi (Nomor: ' + missingIdx.slice(0, 12).join(', ') + (missingIdx.length > 12 ? ', ...' : '') + '). Silakan lengkapi sebelum mengumpulkan.' +
          '</div>' +
          '<button type="button" class="btn btn-primary" id="btnJumpMissingSv" style="width:100%">Menuju Pertanyaan Kosong Pertama (No. ' + missingIdx[0] + ')</button>',
          null, false
        );
        document.getElementById('btnJumpMissingSv').onclick = function () {
          sr.idx = missingIdx[0] - 1;
          closeModal();
          drawRunner();
        };
        return;
      }

      if (autoExpired) {
        executeSubmitSurvey();
        return;
      }

      var svEndJenis = isKarakterSurvei(sr.survei) ? 'Survei Karakter' : 'Survei Lingkungan Belajar';
      openModal(
        'Konfirmasi Pengumpulan Survei',
        '<div class="card mb-16" style="background:var(--bg-subtle);padding:14px">' +
          '<div class="grid-3" style="text-align:center">' +
            '<div><div class="text-sm text-muted">Terjawab</div><strong style="font-size:20px;color:#10B981">' + ansCount + '/' + sr.pertanyaan.length + '</strong></div>' +
            '<div><div class="text-sm text-muted">Ragu-ragu</div><strong style="font-size:20px;color:#F59E0B">' + raguCount + '</strong></div>' +
            '<div><div class="text-sm text-muted">Belum Diisi</div><strong style="font-size:20px;color:#64748B">' + (sr.pertanyaan.length - ansCount) + '</strong></div>' +
          '</div>' +
        '</div>' +
        '<form id="svFinalChkForm">' +
          '<label class="mb-16" style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;font-size:13.5px">' +
            '<input type="checkbox" id="svConfirmEndChk" required style="margin-top:3px">' +
            '<span>Saya telah memeriksa seluruh jawaban dan yakin untuk mengakhiri ' + esc(svEndJenis) + ' ini.</span>' +
          '</label>' +
          '<div class="row" style="gap:10px">' +
            '<button type="button" class="btn" onclick="document.getElementById(\'modalCloseBtn\').click()" style="flex:1">Kembali Cek</button>' +
            '<button type="submit" class="btn btn-success" id="btnSvFinalYes" style="flex:1">Selesai &amp; Kumpulkan</button>' +
          '</div>' +
        '</form>',
        null, false
      );

      document.getElementById('svFinalChkForm').onsubmit = function (ev) {
        ev.preventDefault();
        if (!state.surveyRun || state.surveyRun.isSubmitting) return;
        closeModal();
        executeSubmitSurvey();
      };
    }

    async function executeSubmitSurvey(forceRetry) {
      var sr = state.surveyRun;
      if (!sr || sr.isPreview || sr.isSubmitting || sr.id_respon !== svRespId) return;
      sr.isSubmitting = true;
      persistSvLocal();
      refreshSvSavePill();

      var reqEpoch = ApiClient.getSessionEpoch();
      var reqToken = ApiClient.getToken();
      var res;
      try {
        res = await ApiClient.call('submitSurvei', {
          id_respon: svRespId,
          jawaban: cloneAnswerMap(sr.jawaban)
        }, { forceRetry: !!forceRetry });
      } catch (err) {
        res = { success: false, code: 'NETWORK_ERROR', message: 'Koneksi gagal saat mengirim survei.' };
      }

      if (isStaleCall(res, reqEpoch, reqToken) || !state.surveyRun || state.surveyRun.id_respon !== svRespId) return;

      if (!res || !res.success) {
        var errLow = String((res && res.message) || '').toLowerCase();
        if ((res && res.code === 'ALREADY_FINISHED') || errLow.indexOf('sudah dikirim') > -1) {
          await handleSurveyAlreadySentOnServer(reqEpoch, reqToken, res && res.message);
          return;
        }
        state.surveyRun.isSubmitting = false;
        state.surveyRun.dirty = true;
        state.surveyRun.syncStatus = 'error';
        persistSvLocal();
        drawRunner();
        refreshSvSavePill();
        toast((res && res.message) || 'Gagal mengumpulkan survei. Jawaban tetap tersimpan aman secara lokal.', 'err');
        openSurveySubmitRecoveryModal(res);
        return;
      }

      detachOnlineSyncListeners();
      stopBackgroundTimers();
      closeModal();
      if (localKey) {
        try { localStorage.removeItem(localKey); } catch (e) {}
      }
      state.surveyRun = null;
      toast(res.message || 'Survei berhasil dikirim!');
      await refreshBoot(true);
      if (!isStaleCall(null, reqEpoch, reqToken)) renderAppShell();
    }

    function drawRunner() {
      var sr = state.surveyRun;
      if (!sr || !sr.pertanyaan.length) return;
      sr.progres = calcProg();
      var q = sr.pertanyaan[sr.idx];
      var cur = sr.jawaban[q.id_tanya];
      var isDoubt = !!sr.ragu[q.id_tanya];
      var answeredCount = sr.pertanyaan.filter(function (it) { return isAnswered(sr.jawaban[it.id_tanya]); }).length;
      var pillInfo = getSvSyncBadgeInfo();

      var bodyOptsHtml = '';
      if (q.tipe_pertanyaan === 'Skala_Penilaian') {
        var labels = (q.opsi_atau_skala && q.opsi_atau_skala.labels) || ['Sangat Tidak Setuju', 'Tidak Setuju', 'Setuju', 'Sangat Setuju'];
        var keys = ['A', 'B', 'C', 'D', 'E'];
        bodyOptsHtml = labels.map(function (lbl, li) {
          var val = String(li + 1);
          var sel = (String(cur) === val);
          return '<div class="option-card ' + (sel ? 'selected' : '') + '" data-sv-q="' + esc(q.id_tanya) + '" data-sv-val="' + val + '" data-sv-multi="0">' +
            '<div class="option-key">' + esc(keys[li] || val) + '</div>' +
            '<div style="font-size:' + sr.fontSize + 'px;flex:1">' + esc(lbl) + '</div>' +
          '</div>';
        }).join('');
      } else if (q.tipe_pertanyaan === 'PG' || q.tipe_pertanyaan === 'PG_Kompleks') {
        var opts = (q.opsi_atau_skala && q.opsi_atau_skala.options) || [];
        var isMulti = q.tipe_pertanyaan === 'PG_Kompleks';
        var letters = ['A', 'B', 'C', 'D', 'E', 'F'];
        bodyOptsHtml = (isMulti ? '<div class="text-sm text-muted mb-12"><i>Pilih boleh lebih dari satu jawaban yang paling sesuai:</i></div>' : '') +
          opts.map(function (op, oi) {
            var sel = isMulti ? (Array.isArray(cur) && cur.indexOf(op) > -1) : (String(cur) === op);
            return '<div class="option-card ' + (sel ? 'selected' : '') + '" data-sv-q="' + esc(q.id_tanya) + '" data-sv-val="' + esc(op) + '" data-sv-multi="' + (isMulti ? '1' : '0') + '">' +
              '<div class="option-key">' + (isMulti ? (sel ? '✓' : '☐') : (letters[oi] || (oi + 1))) + '</div>' +
              '<div style="font-size:' + sr.fontSize + 'px;flex:1">' + esc(op) + '</div>' +
            '</div>';
          }).join('');
      } else {
        var ph = (q.opsi_atau_skala && q.opsi_atau_skala.placeholder) || 'Tuliskan jawaban Anda di sini...';
        bodyOptsHtml = '<div class="field"><label>Jawaban Uraian Anda:</label><textarea class="textarea" id="svTextArea" rows="5" placeholder="' + esc(ph) + '" style="font-size:' + sr.fontSize + 'px" ' + (sr.timeExpired ? 'disabled' : '') + '>' + esc(cur || '') + '</textarea></div>';
      }

      var isGuruRoleRun = (state.boot && state.boot.user && state.boot.user.role === 'Guru');
      var isDemoRun = !!(state.boot && state.boot.user && state.boot.user.is_demo);
      var isSvKarRun = isKarakterSurvei(sr.survei);
      root.innerHTML =
        '<div class="exam-bar">' +
          '<div><strong>' + esc(sr.survei.judul_survei) + '</strong>' +
            '<div style="font-size:12px;opacity:.85">' +
              (sr.isPreview
                ? ('<span class="badge badge-warn" style="margin-right:6px">' + (isDemoRun ? 'MODE DEMO (TIDAK DISIMPAN KE DB)' : (isGuruRoleRun ? 'UJI COBA GURU (TIDAK DISIMPAN KE DB)' : 'UJI COBA ADMIN (TIDAK DISIMPAN KE DB)')) + '</span>')
                : ('<span class="badge badge-info" style="margin-right:6px">' + (isSvKarRun ? 'SURVEI KARAKTER' : 'SULINGJAR CBT') + '</span>')) +
              'Mode: ' + esc(sr.survei.mode_rahasia || 'Anonim') + ' • ' + sr.pertanyaan.length + ' Butir' +
            '</div>' +
          '</div>' +
          '<div class="row">' +
            '<span class="badge ' + pillInfo.cls + '" id="svSaveStatus">' + esc(pillInfo.text) + '</span>' +
            '<button class="btn btn-sm" id="btnSvFontMinus">A-</button><button class="btn btn-sm" id="btnSvFontPlus">A+</button>' +
            '<div class="exam-timer" id="svTimerTxt">' + fmtSvTime(sr.sisaDetik) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="exam-layout">' +
          '<div class="card">' +
            '<div class="row between mb-16" style="gap:8px;flex-wrap:wrap">' +
              '<h2 style="font-size:18px">Butir No. ' + (sr.idx + 1) + ' <span class="text-sm text-muted">dari ' + sr.pertanyaan.length + '</span></h2>' +
              '<div class="row" style="gap:6px">' +
                '<span class="badge badge-info">' + esc(q.dimensi_aspek) + '</span>' +
                (q.wajib_isi ? '<span class="badge badge-draft">Wajib</span>' : '<span class="badge badge-draft">Opsional</span>') +
              '</div>' +
            '</div>' +
            '<div class="soal-text-body" style="font-size:' + sr.fontSize + 'px;margin-bottom:20px">' + formatSoalText(q.teks_pertanyaan) + '</div>' +
            '<div>' + bodyOptsHtml + '</div>' +
            '<div class="row between mt-12" style="padding-top:16px;border-top:1px solid var(--border-color);gap:8px;flex-wrap:wrap">' +
              '<button class="btn" id="btnSvPrev" ' + (sr.idx === 0 ? 'disabled' : '') + '>← Sebelumnya</button>' +
              '<button class="btn btn-amber" id="btnSvDoubt" ' + (sr.timeExpired ? 'disabled' : '') + '>' + (isDoubt ? 'Batal Ragu-Ragu' : 'Tandai Ragu-Ragu') + '</button>' +
              (sr.idx < sr.pertanyaan.length - 1
                ? '<button class="btn btn-primary" id="btnSvNext">Selanjutnya →</button>'
                : '<button class="btn btn-success" id="btnSvFinish" ' + (sr.isSubmitting ? 'disabled' : '') + '>' + (sr.isSubmitting ? (sr.isPreview ? 'Menghitung Skor...' : 'Mengumpulkan...') : (sr.isPreview ? 'Selesai &amp; Lihat Skor' : 'Selesai &amp; Kumpulkan')) + '</button>') +
            '</div>' +
          '</div>' +
          '<div class="card" style="height:fit-content">' +
            '<div class="row between mb-12"><h3 style="margin:0">Daftar Nomor</h3><span class="text-sm text-muted"><b>' + answeredCount + '</b>/' + sr.pertanyaan.length + '</span></div>' +
            '<div class="q-map-grid mb-12">' +
              sr.pertanyaan.map(function (item, idx) {
                var hasAns = isAnswered(sr.jawaban[item.id_tanya]);
                var cls = idx === sr.idx ? 'current ' : '';
                if (sr.ragu[item.id_tanya]) cls += 'doubt';
                else if (hasAns) cls += 'answered';
                return '<button type="button" class="q-tile ' + cls + '" data-sv-jump="' + idx + '">' + (idx + 1) + '</button>';
              }).join('') +
            '</div>' +
            '<div class="text-sm text-muted mb-16" style="font-size:11.5px;display:flex;gap:10px;flex-wrap:wrap">' +
              '<span>🟩 Terjawab</span><span>🟨 Ragu</span><span>⬜ Kosong</span>' +
            '</div>' +
            '<button type="button" class="btn btn-success mb-12" id="btnSvFinishSide" style="width:100%" ' + (sr.isSubmitting ? 'disabled' : '') + '>' + (sr.isSubmitting ? (sr.isPreview ? 'Menghitung Skor...' : 'Mengumpulkan...') : (sr.isPreview ? 'Selesai &amp; Lihat Skor' : 'Kumpulkan Survei')) + '</button>' +
            '<button type="button" class="btn btn-sm" id="svExitBtn" style="width:100%" ' + (sr.isSubmitting ? 'disabled' : '') + '>' + (sr.isPreview ? 'Kembali ke Menu Survei' : 'Simpan &amp; Lanjutkan Nanti') + '</button>' +
          '</div>' +
        '</div>';

      root.querySelectorAll('[data-sv-q]').forEach(function (btn) {
        btn.onclick = function () {
          if (!state.surveyRun || state.surveyRun.isSubmitting || state.surveyRun.timeExpired) return;
          var qid = btn.getAttribute('data-sv-q');
          var val = btn.getAttribute('data-sv-val');
          var multi = btn.getAttribute('data-sv-multi') === '1';
          if (multi) {
            var arr = Array.isArray(sr.jawaban[qid]) ? sr.jawaban[qid].slice() : [];
            var pos = arr.indexOf(val);
            if (pos > -1) arr.splice(pos, 1); else arr.push(val);
            sr.jawaban[qid] = arr;
          } else {
            sr.jawaban[qid] = val;
          }
          markSvMutated(true);
          drawRunner();
          if (!sr.isPreview && sr.dirtyChanges >= 5) saveSurveyAuto(true);
        };
      });

      var ta = document.getElementById('svTextArea');
      if (ta) {
        ta.oninput = function () {
          if (!state.surveyRun || state.surveyRun.isSubmitting || state.surveyRun.timeExpired) return;
          sr.jawaban[q.id_tanya] = ta.value;
          markSvMutated(true);
        };
      }

      document.getElementById('btnSvFontMinus').onclick = function () { sr.fontSize = Math.max(13, sr.fontSize - 1); drawRunner(); };
      document.getElementById('btnSvFontPlus').onclick = function () { sr.fontSize = Math.min(22, sr.fontSize + 1); drawRunner(); };
      document.getElementById('btnSvDoubt').onclick = function () {
        if (!state.surveyRun || state.surveyRun.isSubmitting || state.surveyRun.timeExpired) return;
        sr.ragu[q.id_tanya] = !sr.ragu[q.id_tanya];
        markSvMutated(false);
        drawRunner();
      };
      var pBtn = document.getElementById('btnSvPrev');
      if (pBtn) pBtn.onclick = function () {
        if (sr.idx <= 0) return;
        sr.idx--;
        persistSvLocal();
        drawRunner();
        if (!sr.isPreview && sr.dirty) saveSurveyAuto(true);
      };
      var nBtn = document.getElementById('btnSvNext');
      if (nBtn) nBtn.onclick = function () {
        if (sr.idx >= sr.pertanyaan.length - 1) return;
        sr.idx++;
        persistSvLocal();
        drawRunner();
        if (!sr.isPreview && sr.dirty) saveSurveyAuto(true);
      };
      root.querySelectorAll('[data-sv-jump]').forEach(function (b) {
        b.onclick = function () {
          sr.idx = Number(b.getAttribute('data-sv-jump'));
          persistSvLocal();
          drawRunner();
          if (!sr.isPreview && sr.dirty) saveSurveyAuto(true);
        };
      });
      var fin1 = document.getElementById('btnSvFinish');
      if (fin1) fin1.onclick = function () { openFinalSubmitDialog(false); };
      document.getElementById('btnSvFinishSide').onclick = function () { openFinalSubmitDialog(false); };
      document.getElementById('svExitBtn').onclick = async function () {
        if (!state.surveyRun || state.surveyRun.isSubmitting) return;
        var reqEpoch = ApiClient.getSessionEpoch();
        var reqToken = ApiClient.getToken();
        if (!sr.isPreview && sr.dirty) {
          var savedOk = await saveSurveyAuto(true);
          if (isStaleCall(null, reqEpoch, reqToken)) return;
          if (!savedOk) {
            toast('Koneksi belum tersambung: progres terakhir tetap tersimpan aman secara lokal.', 'warn');
          }
        }
        detachOnlineSyncListeners();
        stopBackgroundTimers();
        state.surveyRun = null;
        if (!sr.isPreview) await refreshBoot(true);
        if (!isStaleCall(null, reqEpoch, reqToken)) renderAppShell();
      };
    }

    if (!previewFlag) {
      var onSvOnline = function () {
        if (state.surveyRun && !state.surveyRun.isPreview && state.surveyRun.id_respon === svRespId && state.surveyRun.dirty && !state.surveyRun.isSubmitting) {
          saveSurveyAuto(true);
        }
      };
      window.addEventListener('online', onSvOnline);
      activeOnlineCleanup = function () {
        window.removeEventListener('online', onSvOnline);
      };
    }

    drawRunner();
    if (!previewFlag && initSvDirty && navigator.onLine !== false) {
      saveSurveyAuto(true);
    }

    state.surveyTimer = setInterval(function () {
      var expectedSvId = svRespId || (previewFlag ? 'PREVIEW' : '');
      if (!state.surveyRun || state.surveyRun.id_respon !== expectedSvId || state.surveyRun.isSubmitting) return;
      state.surveyRun.sisaDetik = Math.max(0, state.surveyRun.sisaDetik - 1);
      var el = document.getElementById('svTimerTxt');
      if (el) el.textContent = fmtSvTime(state.surveyRun.sisaDetik);
      if (state.surveyRun.sisaDetik <= 0 && !state.surveyRun.isPreview) {
        state.surveyRun.timeExpired = true;
        clearInterval(state.surveyTimer);
        state.surveyTimer = null;
        openFinalSubmitDialog(true);
      }
    }, 1000);

    if (!previewFlag) {
      state.autosaveTimer = setInterval(function () {
        if (state.surveyRun && state.surveyRun.id_respon === svRespId && state.surveyRun.dirty && !state.surveyRun.isSubmitting) {
          saveSurveyAuto(true);
        }
      }, 20000);
    }
  }

  function renderSurveiPreviewStage(wrapEl, svObj, qList, opts) {
    if (!wrapEl) return;
    if (!qList || !qList.length) {
      wrapEl.innerHTML = '<div class="empty-state" style="padding:28px"><p>Belum ada butir pertanyaan untuk dipratinjau.</p></div>';
      return;
    }
    var cfg = opts || {};
    var pvIdx = Math.max(0, Math.min(Number(cfg.startIdx || 0), qList.length - 1));
    var showMeta = true;

    function drawStage() {
      if (pvIdx >= qList.length) pvIdx = qList.length - 1;
      if (pvIdx < 0) pvIdx = 0;
      var q = qList[pvIdx];
      var dev = state.paketUI.previewDevice || 'desktop';
      var tipe = q.tipe_pertanyaan || 'Skala_Penilaian';
      var arahVal = q.arah_skor || (q.opsi_atau_skala && q.opsi_atau_skala.arah_skor) || 'Positif';
      var wajib = q.wajib_isi !== false;

      var navNumsHtml =
        '<div class="row mb-12" style="gap:5px;flex-wrap:wrap">' +
          qList.map(function (_, i) {
            return '<button type="button" class="btn btn-sm ' + (i === pvIdx ? 'btn-primary' : '') + '" data-svpv-idx="' + i + '" style="min-width:34px;height:30px;padding:0 8px">' + (i + 1) + '</button>';
          }).join('') +
        '</div>';

      var optsHtml = '';
      if (tipe === 'Skala_Penilaian') {
        var labels = (q.opsi_atau_skala && q.opsi_atau_skala.labels) || ['Sangat Tidak Setuju', 'Tidak Setuju', 'Setuju', 'Sangat Setuju'];
        var keys = ['A', 'B', 'C', 'D', 'E'];
        optsHtml = labels.map(function (lbl, li) {
          return '<div class="option-card" style="cursor:default">' +
            '<div class="option-key">' + esc(keys[li] || String(li + 1)) + '</div>' +
            '<div style="flex:1;min-width:0;font-size:15px">' + esc(lbl) + '</div>' +
          '</div>';
        }).join('');
      } else if (tipe === 'PG' || tipe === 'PG_Kompleks') {
        var arrOpts = (q.opsi_atau_skala && q.opsi_atau_skala.options) || ['Pilihan 1', 'Pilihan 2'];
        var isMulti = tipe === 'PG_Kompleks';
        var letters = ['A', 'B', 'C', 'D', 'E', 'F'];
        optsHtml = (isMulti ? '<div class="text-sm text-muted mb-12"><i>Siswa dapat memilih lebih dari satu jawaban:</i></div>' : '') +
          arrOpts.map(function (op, oi) {
            return '<div class="option-card" style="cursor:default">' +
              '<div class="option-key">' + (isMulti ? '☐' : (letters[oi] || String(oi + 1))) + '</div>' +
              '<div style="flex:1;min-width:0;font-size:15px">' + esc(op) + '</div>' +
            '</div>';
          }).join('');
      } else {
        var ph = (q.opsi_atau_skala && q.opsi_atau_skala.placeholder) || 'Tuliskan jawaban Anda di sini...';
        optsHtml = '<div class="field"><label>Kolom Jawaban Siswa:</label><textarea class="textarea" rows="3" disabled placeholder="' + esc(ph) + '"></textarea></div>';
      }

      wrapEl.innerHTML =
        '<div class="row between mb-12" style="gap:8px;flex-wrap:wrap">' +
          '<div class="row" style="gap:8px;flex-wrap:wrap">' +
            '<div class="seg-pills">' +
              '<button type="button" class="seg-pill ' + (dev === 'desktop' ? 'active' : '') + '" data-svpv-dev="desktop">🖥️ Desktop</button>' +
              '<button type="button" class="seg-pill ' + (dev === 'phone' ? 'active' : '') + '" data-svpv-dev="phone">📱 Simulasi HP</button>' +
            '</div>' +
            '<label class="text-sm" style="display:inline-flex;align-items:center;gap:5px;cursor:pointer"><input type="checkbox" id="svPvMetaChk" ' + (showMeta ? 'checked' : '') + '> Info Indikator &amp; Arah Skor</label>' +
          '</div>' +
          '<div class="row" style="gap:6px;flex-wrap:wrap">' +
            (typeof cfg.onEditIdx === 'function' ? '<button type="button" class="btn btn-sm btn-navy" id="svPvEditCurBtn"><i data-lucide="pencil"></i> Edit Butir Ini</button>' : '') +
            (typeof cfg.onLaunchFullscreen === 'function' ? '<button type="button" class="btn btn-sm btn-primary" id="svPvFullBtn"><i data-lucide="maximize-2"></i> ' + esc(cfg.launchLabel || 'Mode CBT Penuh') + '</button>' : '') +
          '</div>' +
        '</div>' +
        navNumsHtml +
        '<div id="svPvViewport" class="' + (dev === 'phone' ? 'preview-phone-shell' : '') + '">' +
          '<div class="card">' +
            '<div class="row between mb-12" style="gap:8px;flex-wrap:wrap">' +
              '<strong>Butir No. ' + (pvIdx + 1) + ' <span class="text-sm text-muted">dari ' + qList.length + '</span></strong>' +
              (showMeta
                ? '<div class="row" style="gap:5px;flex-wrap:wrap">' +
                    '<span class="badge badge-info">' + esc(q.dimensi_aspek || 'Umum') + '</span>' +
                    '<span class="badge ' + (arahVal === 'Negatif' ? 'badge-warn' : 'badge-ok') + '">' + (tipe === 'Skala_Penilaian' ? ('Arah ' + esc(arahVal)) : esc(tipe.replace('_', ' '))) + '</span>' +
                    '<span class="badge badge-draft">' + (wajib ? 'Wajib' : 'Opsional') + '</span>' +
                  '</div>'
                : '<span class="badge badge-info">' + esc(tipe.replace('_', ' ')) + '</span>') +
            '</div>' +
            '<div class="soal-text-body" style="font-size:15px;margin-bottom:16px">' +
              (String(q.teks_pertanyaan || '').trim() ? formatSoalText(q.teks_pertanyaan) : '<span class="text-muted"><i>(Teks pertanyaan butir ini masih kosong)</i></span>') +
            '</div>' +
            '<div>' + optsHtml + '</div>' +
            '<div class="row between mt-12" style="padding-top:14px;border-top:1px solid var(--border-color)">' +
              '<button type="button" class="btn btn-sm" id="svPvPrevBtn" ' + (pvIdx === 0 ? 'disabled' : '') + '>← Sebelumnya</button>' +
              '<button type="button" class="btn btn-sm btn-primary" id="svPvNextBtn" ' + (pvIdx >= qList.length - 1 ? 'disabled' : '') + '>Selanjutnya →</button>' +
            '</div>' +
          '</div>' +
        '</div>';

      wrapEl.querySelectorAll('[data-svpv-dev]').forEach(function (btn) {
        btn.onclick = function () {
          state.paketUI.previewDevice = btn.getAttribute('data-svpv-dev');
          drawStage();
        };
      });
      wrapEl.querySelectorAll('[data-svpv-idx]').forEach(function (btn) {
        btn.onclick = function () {
          pvIdx = Number(btn.getAttribute('data-svpv-idx'));
          drawStage();
        };
      });
      var mChk = document.getElementById('svPvMetaChk');
      if (mChk) mChk.onchange = function () { showMeta = mChk.checked; drawStage(); };
      var pBtn = document.getElementById('svPvPrevBtn');
      if (pBtn) pBtn.onclick = function () { if (pvIdx > 0) { pvIdx--; drawStage(); } };
      var nBtn = document.getElementById('svPvNextBtn');
      if (nBtn) nBtn.onclick = function () { if (pvIdx < qList.length - 1) { pvIdx++; drawStage(); } };
      var edBtn = document.getElementById('svPvEditCurBtn');
      if (edBtn && typeof cfg.onEditIdx === 'function') edBtn.onclick = function () { cfg.onEditIdx(pvIdx); };
      var flBtn = document.getElementById('svPvFullBtn');
      if (flBtn && typeof cfg.onLaunchFullscreen === 'function') flBtn.onclick = function () { closeModal(); cfg.onLaunchFullscreen(); };
      refreshIcons();
    }

    drawStage();
  }

  function openSurveiPreviewModal(svObj, qList, opts) {
    if (!qList || !qList.length) {
      toast('Survei ini belum memiliki pertanyaan untuk dipratinjau.', 'warn');
      return;
    }
    var prefix = (opts && opts.titlePrefix) || 'Pratinjau Layar Siswa';
    openModal(
      prefix + ' — ' + ((svObj && svObj.judul_survei) || 'Survei CBT'),
      '<div id="svPreviewModalStage"></div>',
      '<button type="button" class="btn" onclick="document.getElementById(\'modalCloseBtn\').click()">Tutup Pratinjau</button>',
      true
    );
    renderSurveiPreviewStage(document.getElementById('svPreviewModalStage'), svObj, qList, opts);
  }

  function renderSurveiAdminManage(body, surveis, kind) {
    var isAll = (kind === 'all' || !kind);
    var isKarakter = (kind === 'karakter');
    var tplKarakterBtn = '<button class="btn ' + (isKarakter ? 'btn-primary' : '') + ' btn-sm" id="btnSurveiTopTplKarakter" type="button"><i data-lucide="download"></i> Template Survei Karakter</button>';
    var tplLingBtn = '<button class="btn ' + (!isAll && !isKarakter ? 'btn-primary' : '') + ' btn-sm" id="btnSurveiTopTpl" type="button"><i data-lucide="download"></i> Template Survei Lingkungan</button>';
    var manageTitle = isAll
      ? 'Kelola Paket Survei Lingkungan &amp; Karakter'
      : (isKarakter ? 'Kelola Paket Survei Karakter' : 'Kelola Paket Survei Lingkungan Belajar');
    var manageSub = isAll
      ? 'Susun dan impor butir <b>Survei Lingkungan Belajar (D.1–D.10)</b> maupun <b>Survei Karakter (K.1–K.6)</b> dalam satu tabel—tanpa token.'
      : (isKarakter
        ? 'Susun dan impor butir <b>Survei Karakter (K.1–K.6)</b> sesuai jumlah yang dibutuhkan—tanpa token.'
        : 'Susun dan impor butir <b>Survei Lingkungan Belajar (D.1–D.10)</b> sesuai jumlah yang dibutuhkan—tanpa token.');
    var newBtnLabel = isAll ? 'Buat Survei Baru' : (isKarakter ? 'Buat Survei Karakter' : 'Buat Survei Lingkungan');

    body.innerHTML =
      '<div class="card mb-16">' +
        '<div class="row between" style="gap:12px;flex-wrap:wrap">' +
          '<div>' +
            '<h3 style="margin:0">' + manageTitle + '</h3>' +
            '<p class="text-sm text-muted" style="margin:3px 0 0">' + manageSub + '</p>' +
          '</div>' +
          '<div class="row" style="gap:8px;flex-wrap:wrap">' +
            (surveis.length > 1
              ? '<select class="select" id="svImpTargetSel" style="max-width:230px;height:32px;font-size:12.5px" title="Paket survei tujuan impor">' +
                  surveis.map(function (sv) { return '<option value="' + esc(sv.id_survei) + '">Tujuan: ' + esc(sv.judul_survei) + '</option>'; }).join('') +
                '</select>'
              : '') +
            (isKarakter ? (tplKarakterBtn + tplLingBtn) : (tplLingBtn + tplKarakterBtn)) +
            (surveis.length
              ? '<label class="btn btn-navy btn-sm" style="cursor:pointer"><i data-lucide="upload"></i> Impor Soal Excel<input type="file" id="svTopImpFile" accept=".xlsx,.xls,.csv" hidden></label>'
              : '<button class="btn btn-navy btn-sm" id="btnSurveiTopImpWarn" type="button"><i data-lucide="upload"></i> Impor Soal Excel</button>') +
            '<button class="btn btn-primary btn-sm" id="btnNewSurvei" type="button"><i data-lucide="plus"></i> ' + newBtnLabel + '</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="card"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Judul Survei</th><th>Responden</th><th>Durasi</th><th>Akses &amp; Kerahasiaan</th><th>Status</th><th>Aksi</th></tr></thead><tbody>' +
      (surveis.length ? surveis.map(function (sv) {
        var rowKar = isKarakterSurvei(sv);
        return '<tr>' +
          '<td>' +
            '<div class="row" style="gap:6px;margin-bottom:3px;flex-wrap:wrap"><b>' + esc(sv.judul_survei) + '</b><span class="badge ' + (rowKar ? 'badge-purple' : 'badge-info') + '" style="font-size:10px">' + (rowKar ? 'Karakter' : 'Lingkungan') + '</span></div>' +
            '<div class="text-sm text-muted">' + (sv.jumlah_pertanyaan || 0) + ' butir pertanyaan</div>' +
          '</td>' +
          '<td>' + esc(sv.kelompok_responden) + '</td>' +
          '<td>' + (sv.durasi_menit || 45) + ' mnt</td>' +
          '<td><div class="row" style="gap:4px;flex-wrap:wrap"><span class="badge badge-info">' + esc(sv.mode_rahasia || 'Anonim') + '</span><span class="badge badge-draft">Tanpa Token</span></div></td>' +
          '<td><span class="badge ' + (sv.status_survei === 'Aktif' ? 'badge-ok' : 'badge-draft') + '">' + esc(sv.status_survei) + '</span></td>' +
          '<td><div class="row" style="gap:6px;flex-wrap:wrap">' +
            '<button class="btn btn-sm" data-sv-edit="' + esc(sv.id_survei) + '">Pengaturan</button>' +
            '<button class="btn btn-navy btn-sm" data-sv-qs="' + esc(sv.id_survei) + '">Kelola / Impor Soal</button>' +
            '<button class="btn btn-sm" data-sv-pv="' + esc(sv.id_survei) + '" title="Pratinjau Tampilan Siswa (Desktop / HP)">Pratinjau</button>' +
            '<button class="btn btn-primary btn-sm" data-sv-trial-run="' + esc(sv.id_survei) + '"' + (!sv.jumlah_pertanyaan ? ' disabled' : '') + ' title="Coba kerjakan survei &amp; lihat skor tanpa masuk database">Mulai Uji Coba</button>' +
            '<button class="btn btn-danger btn-sm" data-sv-del="' + esc(sv.id_survei) + '">Hapus</button>' +
          '</div></td>' +
        '</tr>';
      }).join('') : '<tr><td colspan="6"><div class="empty-state" style="padding:24px"><p>Belum ada paket ' + (isKarakter ? 'Survei Karakter' : 'Survei Lingkungan Belajar') + '. Klik <b>+ Buat Survei</b> terlebih dahulu sebelum mengimpor soal.</p></div></td></tr>') +
      '</tbody></table></div></div>';

    document.getElementById('btnSurveiTopTplKarakter').onclick = FileImporter.downloadTemplateSurveiKarakter;
    document.getElementById('btnSurveiTopTpl').onclick = FileImporter.downloadTemplateSurvei;
    document.getElementById('btnNewSurvei').onclick = function () { openSurveiConfigModal(null, kind); };
    var warnImpBtn = document.getElementById('btnSurveiTopImpWarn');
    if (warnImpBtn) {
      warnImpBtn.onclick = function () {
        toast('Buat paket survei terlebih dahulu sebelum mengimpor pertanyaan Excel.', 'info');
        openSurveiConfigModal(null, kind);
      };
    }
    var topImpEl = document.getElementById('svTopImpFile');
    if (topImpEl) {
      topImpEl.onchange = async function (ev) {
        var f = ev.target.files[0];
        ev.target.value = '';
        if (!f) return;
        try {
          var imp = await readValidSurveiImport(f);
          var selEl = document.getElementById('svImpTargetSel');
          var targetId = selEl ? selEl.value : surveis[0].id_survei;
          openSurveiQuestionsModal(targetId, imp, kind);
        } catch (err) {
          toast(err.message, 'err');
        }
      };
    }
    body.querySelectorAll('[data-sv-edit]').forEach(function (b) {
      b.onclick = function () {
        var found = surveis.find(function (x) { return x.id_survei === b.getAttribute('data-sv-edit'); });
        openSurveiConfigModal(found, kind);
      };
    });
    body.querySelectorAll('[data-sv-qs]').forEach(function (b) {
      b.onclick = function () { openSurveiQuestionsModal(b.getAttribute('data-sv-qs'), null, kind); };
    });
    body.querySelectorAll('[data-sv-pv]').forEach(function (b) {
      b.onclick = async function () {
        var reqEpoch = ApiClient.getSessionEpoch();
        var reqToken = ApiClient.getToken();
        var idSv = b.getAttribute('data-sv-pv');
        var svObj = surveis.find(function (x) { return x.id_survei === idSv; });
        var origTxt = b.textContent;
        b.disabled = true;
        b.textContent = 'Memuat...';
        var r = await ApiClient.call('getSurveiQuestions', { id_survei: idSv });
        if (isStaleCall(r, reqEpoch, reqToken)) return;
        b.disabled = false;
        b.textContent = origTxt;
        if (!r.success || !r.data || !r.data.length) {
          toast('Survei ini belum memiliki pertanyaan untuk dipratinjau.', 'warn');
          return;
        }
        openSurveiPreviewModal(svObj, r.data, {
          titlePrefix: 'Pratinjau Layar Siswa',
          launchLabel: 'Mulai Uji Coba',
          onLaunchFullscreen: function () {
            launchSurveyRunner({ survei: svObj, pertanyaan: r.data, jawaban: {}, progres_persen: 0 }, true);
          }
        });
      };
    });
    body.querySelectorAll('[data-sv-trial-run]').forEach(function (b) {
      b.onclick = function () {
        startSurveyTrialById(surveis, b.getAttribute('data-sv-trial-run'), b, 'Menyiapkan...');
      };
    });
    body.querySelectorAll('[data-sv-del]').forEach(function (b) {
      b.onclick = function () {
        var idSv = b.getAttribute('data-sv-del');
        var svObj = surveis.find(function (x) { return x.id_survei === idSv; });
        if (!confirm('Hapus survei "' + ((svObj && svObj.judul_survei) || idSv) + '" beserta seluruh pertanyaannya?')) return;
        runWithBtnLock(b, 'Menghapus...', async function () {
          var reqEpoch = ApiClient.getSessionEpoch();
          var reqToken = ApiClient.getToken();
          var res = await ApiClient.call('deleteSurvei', { id_survei: idSv });
          if (isStaleCall(res, reqEpoch, reqToken)) return;
          if (res && res.success) {
            toast(res.message);
            await refreshBoot(true);
            if (!isStaleCall(null, reqEpoch, reqToken)) renderRoutePage();
          }
          else toast((res && res.message) || 'Gagal menghapus survei.', 'err');
        });
      };
    });
    refreshIcons();
  }

  function openSurveiConfigModal(sv, kind) {
    var isAllMode = (!sv && (kind === 'all' || !kind));
    var isKarakter = (kind === 'karakter') || (sv && isKarakterSurvei(sv));
    var s = sv || {
      id_survei: '',
      judul_survei: isKarakter ? 'Survei Karakter Siswa Kelas 6' : '',
      deskripsi: '',
      kelompok_responden: 'Siswa_Kelas_6',
      periode_mulai: '', periode_selesai: '', durasi_menit: 45, token_survei: '', wajib_token: false,
      acak_pertanyaan: false, status_survei: 'Aktif', mode_rahasia: 'Anonim', akses_hasil_roles: ['Super Admin', 'Guru']
    };
    var rolesArr = s.akses_hasil_roles || ['Super Admin'];
    openModal(
      sv ? 'Pengaturan Survei' : (isAllMode ? 'Buat Paket Survei Baru' : (isKarakter ? 'Buat Survei Karakter Baru' : 'Buat Survei Lingkungan Baru')),
      '<form id="svCfgForm">' +
        (isAllMode
          ? '<div class="field"><label>Kategori Menu Siswa &amp; Guru</label><select class="select" id="svCatModeSel"><option value="lingkungan">Survei Lingkungan Belajar (D.1–D.10)</option><option value="karakter">Survei Karakter (K.1–K.6)</option></select></div>'
          : '') +
        '<div class="field"><label>Judul Survei</label><input class="input" id="svJudul" value="' + esc(s.judul_survei) + '" placeholder="' + (isKarakter ? 'Misal: Survei Karakter TKA SD 2027' : 'Misal: Survei Lingkungan Belajar Siswa') + '" required></div>' +
        '<div class="field"><label>Deskripsi</label><textarea class="textarea" id="svDesc">' + esc(s.deskripsi) + '</textarea></div>' +
        '<div class="grid-2">' +
          '<div class="field"><label>Kelompok Responden</label><select class="select" id="svKel"><option value="Siswa_Kelas_6">Siswa Kelas 6</option><option value="Semua_Siswa">Semua Siswa</option><option value="Guru">Guru</option><option value="Semua_Pengguna">Semua Pengguna</option></select></div>' +
          '<div class="field"><label>Status Survei</label><select class="select" id="svStatus"><option ' + (s.status_survei === 'Aktif' ? 'selected' : '') + '>Aktif</option><option ' + (s.status_survei === 'Draft' ? 'selected' : '') + '>Draft</option><option ' + (s.status_survei === 'Tutup' ? 'selected' : '') + '>Tutup</option></select></div>' +
          '<div class="field"><label>Alokasi Waktu CBT (Menit)</label><input class="input" id="svDur" type="number" min="5" value="' + esc(s.durasi_menit || 45) + '"></div>' +
          '<div class="field"><label>Mode Kerahasiaan</label><select class="select" id="svRahasia"><option value="Anonim" ' + (s.mode_rahasia === 'Anonim' ? 'selected' : '') + '>Anonim (Identitas Disamarkan)</option><option value="Teridentifikasi" ' + (s.mode_rahasia === 'Teridentifikasi' ? 'selected' : '') + '>Teridentifikasi</option></select></div>' +
          '<div class="field"><label>Periode Mulai</label><input class="input" id="svMulai" type="datetime-local" value="' + esc(s.periode_mulai) + '"></div>' +
          '<div class="field"><label>Periode Selesai</label><input class="input" id="svSelesai" type="datetime-local" value="' + esc(s.periode_selesai) + '"></div>' +
        '</div>' +
        '<div class="badge badge-info mb-12" style="padding:8px 12px;border-radius:10px;white-space:normal;display:flex">Survei Karakter &amp; Lingkungan berjalan <b>Tanpa Token</b> agar mudah diisi sekolah. Pembukaan akses diatur melalui <b>Status Survei</b> dan <b>Periode</b>.</div>' +
        '<div class="row mb-12" style="gap:14px;flex-wrap:wrap">' +
          '<label><input type="checkbox" id="svAcakQ" ' + (s.acak_pertanyaan ? 'checked' : '') + '> Acak Urutan Butir</label>' +
        '</div>' +
        '<div class="field"><label>Hak Akses Melihat Hasil Analisis &amp; Rapor Pendidikan (Selain Super Admin)</label>' +
          '<div class="row"><label><input type="checkbox" class="sv-role-chk" value="Guru" ' + (rolesArr.indexOf('Guru') > -1 ? 'checked' : '') + '> Guru / Kepala Sekolah</label></div>' +
        '</div>' +
        '<button class="btn btn-primary" type="submit" style="width:100%">Simpan Pengaturan Survei</button>' +
      '</form>',
      null, true
    );
    document.getElementById('svKel').value = s.kelompok_responden || 'Siswa_Kelas_6';
    var catModeEl = document.getElementById('svCatModeSel');
    var svCfgFormEl = document.getElementById('svCfgForm');
    if (svCfgFormEl) svCfgFormEl.onsubmit = function (e) {
      e.preventDefault();
      var subBtn = svCfgFormEl.querySelector('button[type="submit"]');
      runWithBtnLock(subBtn, 'Menyimpan...', async function () {
        var reqEpoch = ApiClient.getSessionEpoch();
        var reqToken = ApiClient.getToken();
        var judulVal = document.getElementById('svJudul').value.trim();
        var chosenKarakter = (kind === 'karakter') || (catModeEl && catModeEl.value === 'karakter');
        if (chosenKarakter && judulVal && !/karakter/i.test(judulVal)) {
          judulVal = 'Survei Karakter — ' + judulVal;
        }
        var roles = ['Super Admin'].concat(Array.from(document.querySelectorAll('.sv-role-chk:checked')).map(function (x) { return x.value; }));
        var res = await ApiClient.call('saveSurvei', {
          id_survei: s.id_survei,
          judul_survei: judulVal,
          deskripsi: document.getElementById('svDesc').value,
          kelompok_responden: document.getElementById('svKel').value,
          status_survei: document.getElementById('svStatus').value,
          durasi_menit: Number(document.getElementById('svDur').value || 45),
          periode_mulai: document.getElementById('svMulai').value,
          periode_selesai: document.getElementById('svSelesai').value,
          mode_rahasia: document.getElementById('svRahasia').value,
          token_survei: '',
          wajib_token: false,
          acak_pertanyaan: document.getElementById('svAcakQ').checked,
          akses_hasil_roles: roles
        });
        if (isStaleCall(res, reqEpoch, reqToken)) return;
        if (!res || !res.success) { toast((res && res.message) || 'Gagal menyimpan survei.', 'err'); return; }
        closeModal(); toast(res.message); await refreshBoot(true);
        if (!isStaleCall(null, reqEpoch, reqToken)) renderRoutePage();
      });
    };
  }

  async function readValidSurveiImport(file) {
    var parsed = await FileImporter.parseSurveiFile(file);
    var validRows = parsed.filter(function (x) { return x.valid; }).map(function (x) { return x.data; });
    var invalidCount = parsed.length - validRows.length;
    if (!validRows.length) {
      throw new Error('Tidak ada baris pertanyaan survei yang valid pada file tersebut.');
    }
    return { validRows: validRows, invalidCount: invalidCount };
  }

  async function openSurveiQuestionsModal(idSurvei, preloadedImport, kind) {
    var reqEpoch = ApiClient.getSessionEpoch();
    var reqToken = ApiClient.getToken();
    var svObj = (state.boot && state.boot.surveis || []).find(function (x) { return x.id_survei === idSurvei; }) || { id_survei: idSurvei, judul_survei: 'Paket Survei' };
    var isKarakter = (kind === 'karakter') || isKarakterSurvei(svObj);
    openModal('Kelola & Impor Butir — ' + (svObj.judul_survei || 'Survei'), '<div class="skeleton" style="height:180px"></div>', null, true);
    var res = await ApiClient.call('getSurveiQuestions', { id_survei: idSurvei });
    if (isStaleCall(res, reqEpoch, reqToken) || !document.getElementById('modalBody')) return;
    var qs = res.success ? res.data : [];
    var modalMode = 'edit';
    var pvStartIdx = 0;

    function mergeParsedSurveiRows(validRows, invalidCount) {
      if (!validRows || !validRows.length) return;
      if (qs.length > 0 && confirm('Survei sudah berisi ' + qs.length + ' pertanyaan.\nKlik OK untuk MENGGANTI seluruh isi dengan ' + validRows.length + ' pertanyaan dari Excel, atau klik Cancel untuk MENAMBAHKAN di bawahnya.')) {
        qs = validRows;
      } else {
        validRows.forEach(function (item) { qs.push(item); });
      }
      qs.forEach(function (item, idx2) { item.nomor_urut = idx2 + 1; });
      toast('Berhasil memuat ' + validRows.length + ' pertanyaan Excel.' + (invalidCount ? ' (' + invalidCount + ' baris tidak valid dilewati)' : ''));
    }

    if (preloadedImport && preloadedImport.validRows && preloadedImport.validRows.length) {
      mergeParsedSurveiRows(preloadedImport.validRows, preloadedImport.invalidCount || 0);
    }

    function opsiToText(q) {
      var m = q.opsi_atau_skala || {};
      if (Array.isArray(m.labels) && m.labels.length) return m.labels.join('|');
      if (Array.isArray(m.options) && m.options.length) return m.options.join('|');
      return m.placeholder || '';
    }

    function textToMeta(tipe, raw, arah) {
      var arr = String(raw || '').split('|').map(function (x) { return x.trim(); }).filter(Boolean);
      var polar = (arah === 'Negatif') ? 'Negatif' : 'Positif';
      if (tipe === 'Skala_Penilaian') {
        return { min: 1, max: arr.length || 4, labels: arr.length ? arr : ['Sangat Tidak Setuju', 'Tidak Setuju', 'Setuju', 'Sangat Setuju'], arah_skor: polar };
      }
      if (tipe === 'Isian') {
        return { placeholder: String(raw || 'Tulis jawaban Anda...').trim(), arah_skor: 'Positif' };
      }
      return { options: arr.length ? arr : ['Pilihan 1', 'Pilihan 2'], arah_skor: 'Positif' };
    }

    function renderQBody() {
      var mb = document.getElementById('modalBody');
      if (!mb) return;
      var modeBar =
        '<div class="row between mb-12" style="gap:8px;flex-wrap:wrap">' +
          '<div class="seg-pills">' +
            '<button type="button" class="seg-pill ' + (modalMode === 'edit' ? 'active' : '') + '" data-svq-mode="edit">📝 Editor &amp; Impor (' + qs.length + ')</button>' +
            '<button type="button" class="seg-pill ' + (modalMode === 'preview' ? 'active' : '') + '" data-svq-mode="preview">📱 Pratinjau Layar Siswa</button>' +
          '</div>' +
          '<span class="badge badge-info">' + (isKarakter ? 'Survei Karakter (K.1–K.6)' : 'Lingkungan Belajar (D.1–D.10)') + '</span>' +
        '</div>';

      if (modalMode === 'preview') {
        mb.innerHTML =
          modeBar +
          '<div id="svQInlinePreviewStage"></div>' +
          '<button class="btn btn-primary mt-12" id="btnSaveAllSvQ" style="width:100%" type="button">Simpan Semua (' + qs.length + ' Pertanyaan Survei)</button>';

        renderSurveiPreviewStage(document.getElementById('svQInlinePreviewStage'), svObj, qs, {
          startIdx: pvStartIdx,
          onEditIdx: function (iEdit) {
            pvStartIdx = iEdit;
            modalMode = 'edit';
            renderQBody();
          }
        });
        mb.querySelectorAll('[data-svq-mode]').forEach(function (b) {
          b.onclick = function () { modalMode = b.getAttribute('data-svq-mode'); renderQBody(); };
        });
        document.getElementById('btnSaveAllSvQ').onclick = saveAllSurveyQuestions;
        refreshIcons();
        return;
      }

      var indCount = {};
      qs.forEach(function (q) {
        var key = String(q.dimensi_aspek || 'Lainnya').split(' ')[0];
        indCount[key] = (indCount[key] || 0) + 1;
      });
      var distPills = Object.keys(indCount).map(function (k) {
        return '<span class="badge badge-draft">' + esc(k) + ': ' + indCount[k] + '</span>';
      }).join('');

      var tplBtnKar = '<button class="btn ' + (isKarakter ? 'btn-primary' : '') + ' btn-sm" id="btnDlTplSvKarakter" type="button"><i data-lucide="download"></i> Template Karakter (.xlsx)</button>';
      var tplBtnLng = '<button class="btn ' + (!isKarakter ? 'btn-primary' : '') + ' btn-sm" id="btnDlTplSv" type="button"><i data-lucide="download"></i> Template Lingkungan (.xlsx)</button>';

      mb.innerHTML =
        modeBar +
        '<div class="row between mb-12" style="gap:8px;flex-wrap:wrap">' +
          '<div class="row" style="gap:6px;flex-wrap:wrap">' +
            (isKarakter ? (tplBtnKar + tplBtnLng) : (tplBtnLng + tplBtnKar)) +
          '</div>' +
          '<div class="row" style="gap:8px">' +
            '<label class="btn btn-sm" style="cursor:pointer"><i data-lucide="upload"></i> Impor File Excel<input type="file" id="svImpFile" accept=".xlsx,.xls,.csv" hidden></label>' +
            '<button class="btn btn-navy btn-sm" id="btnAddSvQ" type="button">+ Tambah Butir</button>' +
          '</div>' +
        '</div>' +
        '<div class="text-sm text-muted mb-12" style="padding:10px 12px;border-radius:10px;background:var(--bg-subtle)">' +
          '<b>Panduan Impor Excel (Jumlah Butir Fleksibel):</b> Kolom <code>No</code> | <code>Indikator_Rapor</code> (isi <code>K.1–K.6</code> untuk Karakter atau <code>D.1–D.10</code> untuk Lingkungan Belajar) | <code>Tipe_Pertanyaan</code> | <code>Arah_Skor</code> (<code>Positif</code>/<code>Negatif</code>) | <code>Pertanyaan</code> | <code>Opsi_Pilihan</code> (boleh kosong / ketik <code>SETUJU</code> / <code>FREKUENSI</code> untuk Skala 1–4) | <code>Wajib_Isi</code>.' +
        '</div>' +
        '<div class="row mb-12" style="gap:6px;flex-wrap:wrap">' +
          '<span class="badge badge-info">Total: ' + qs.length + ' Butir</span>' + distPills +
        '</div>' +
        '<datalist id="raporIndList">' + RAPOR_INDIKATOR_LIST.map(function (ind) { return '<option value="' + esc(ind) + '">'; }).join('') + '</datalist>' +
        '<div id="svQList" style="max-height:360px;overflow:auto">' +
          (qs.length ? qs.map(function (q, idx) {
            var arahVal = q.arah_skor || (q.opsi_atau_skala && q.opsi_atau_skala.arah_skor) || 'Positif';
            return '<div class="card mb-12" style="padding:12px">' +
              '<div class="row between mb-12"><div><b style="font-size:13px">Butir #' + (idx + 1) + '</b> <span class="badge ' + (arahVal === 'Negatif' ? 'badge-warn' : 'badge-ok') + '" style="font-size:10.5px">' + esc(arahVal) + '</span></div><button class="btn btn-danger btn-sm" data-svq-del="' + idx + '" type="button">Hapus</button></div>' +
              '<div class="grid-3 mb-12">' +
                '<div class="field" style="margin-bottom:0"><label>Dimensi Karakter / Indikator Rapor</label><input class="input" list="raporIndList" data-svq-dim="' + idx + '" value="' + esc(q.dimensi_aspek) + '"></div>' +
                '<div class="field" style="margin-bottom:0"><label>Tipe Pertanyaan</label><select class="select" data-svq-tp="' + idx + '">' +
                  ['Skala_Penilaian', 'PG', 'PG_Kompleks', 'Isian'].map(function (tp) { return '<option ' + (q.tipe_pertanyaan === tp ? 'selected' : '') + '>' + tp + '</option>'; }).join('') +
                '</select></div>' +
                '<div class="field" style="margin-bottom:0"><label>Arah Skor (Skala)</label><select class="select" data-svq-arah="' + idx + '"' + (q.tipe_pertanyaan !== 'Skala_Penilaian' ? ' disabled' : '') + '><option value="Positif" ' + (arahVal !== 'Negatif' ? 'selected' : '') + '>Positif (Normal)</option><option value="Negatif" ' + (arahVal === 'Negatif' ? 'selected' : '') + '>Negatif (Terbalik)</option></select></div>' +
              '</div>' +
              '<div class="field" style="margin-bottom:8px"><label>Pertanyaan / Stimulus Kasus</label><textarea class="textarea" rows="2" style="min-height:52px" data-svq-txt="' + idx + '">' + esc(q.teks_pertanyaan) + '</textarea></div>' +
              '<div class="field" style="margin-bottom:0"><label>' + (q.tipe_pertanyaan === 'Isian' ? 'Petunjuk Isian (Placeholder)' : 'Opsi / Label Skala (Pisahkan dengan tanda |)') + '</label><input class="input" data-svq-opt="' + idx + '" value="' + esc(opsiToText(q)) + '"></div>' +
            '</div>';
          }).join('') : '<div class="empty-state" style="padding:24px"><p>Belum ada pertanyaan. Pilih <b>Template Karakter</b> / <b>Template Lingkungan</b>, lalu impor atau klik <b>+ Tambah Butir</b>.</p></div>') +
        '</div>' +
        '<button class="btn btn-primary mt-12" id="btnSaveAllSvQ" style="width:100%" type="button">Simpan Semua (' + qs.length + ' Pertanyaan Survei)</button>';

      mb.querySelectorAll('[data-svq-mode]').forEach(function (b) {
        b.onclick = function () { modalMode = b.getAttribute('data-svq-mode'); renderQBody(); };
      });
      document.getElementById('btnDlTplSvKarakter').onclick = FileImporter.downloadTemplateSurveiKarakter;
      document.getElementById('btnDlTplSv').onclick = FileImporter.downloadTemplateSurvei;
      document.getElementById('btnAddSvQ').onclick = function () {
        qs.push({
          nomor_urut: qs.length + 1,
          dimensi_aspek: isKarakter ? 'K.1 Beriman & Berakhlak Mulia' : 'D.1 Kualitas Pembelajaran',
          tipe_pertanyaan: 'Skala_Penilaian',
          arah_skor: 'Positif',
          teks_pertanyaan: '',
          opsi_atau_skala: { min: 1, max: 4, labels: ['Sangat Tidak Setuju', 'Tidak Setuju', 'Setuju', 'Sangat Setuju'], arah_skor: 'Positif' },
          wajib_isi: true
        });
        renderQBody();
      };
      document.getElementById('svImpFile').onchange = async function (ev) {
        var f = ev.target.files[0];
        ev.target.value = '';
        if (!f) return;
        try {
          var imp = await readValidSurveiImport(f);
          mergeParsedSurveiRows(imp.validRows, imp.invalidCount);
          renderQBody();
        } catch (err) {
          toast(err.message, 'err');
        }
      };
      mb.querySelectorAll('[data-svq-dim]').forEach(function (inp) {
        inp.oninput = inp.onchange = function () { qs[Number(inp.getAttribute('data-svq-dim'))].dimensi_aspek = inp.value; };
      });
      mb.querySelectorAll('[data-svq-txt]').forEach(function (inp) {
        inp.oninput = function () { qs[Number(inp.getAttribute('data-svq-txt'))].teks_pertanyaan = inp.value; };
      });
      mb.querySelectorAll('[data-svq-tp]').forEach(function (sel) {
        sel.onchange = function () {
          var i = Number(sel.getAttribute('data-svq-tp'));
          qs[i].tipe_pertanyaan = sel.value;
          qs[i].opsi_atau_skala = textToMeta(sel.value, opsiToText(qs[i]), qs[i].arah_skor);
          renderQBody();
        };
      });
      mb.querySelectorAll('[data-svq-arah]').forEach(function (sel) {
        sel.onchange = function () {
          var i = Number(sel.getAttribute('data-svq-arah'));
          qs[i].arah_skor = sel.value;
          qs[i].opsi_atau_skala = textToMeta(qs[i].tipe_pertanyaan, opsiToText(qs[i]), sel.value);
          renderQBody();
        };
      });
      mb.querySelectorAll('[data-svq-opt]').forEach(function (inp) {
        inp.oninput = inp.onchange = function () {
          var i = Number(inp.getAttribute('data-svq-opt'));
          qs[i].opsi_atau_skala = textToMeta(qs[i].tipe_pertanyaan, inp.value, qs[i].arah_skor);
        };
      });
      mb.querySelectorAll('[data-svq-del]').forEach(function (b) {
        b.onclick = function () {
          qs.splice(Number(b.getAttribute('data-svq-del')), 1);
          qs.forEach(function (x, i2) { x.nomor_urut = i2 + 1; });
          renderQBody();
        };
      });
      document.getElementById('btnSaveAllSvQ').onclick = saveAllSurveyQuestions;
      refreshIcons();
    }

    function saveAllSurveyQuestions() {
      var cleanQs = qs.filter(function (q) { return String(q.teks_pertanyaan || '').trim() !== ''; });
      if (!cleanQs.length) { toast('Minimal 1 pertanyaan terisi sebelum menyimpan.', 'err'); return; }
      var svSaveBtn = document.getElementById('btnSaveAllSvQ');
      runWithBtnLock(svSaveBtn, 'Menyimpan pertanyaan...', async function () {
        var saveEpoch = ApiClient.getSessionEpoch();
        var saveToken = ApiClient.getToken();
        var r = await ApiClient.call('saveSurveiQuestionsBatch', { id_survei: idSurvei, questions: cleanQs, replaceAll: true });
        if (isStaleCall(r, saveEpoch, saveToken)) return;
        if (r && r.success) {
          closeModal(); toast(r.message); await refreshBoot(true);
          if (!isStaleCall(null, saveEpoch, saveToken)) renderRoutePage();
        }
        else toast((r && r.message) || 'Gagal menyimpan pertanyaan survei.', 'err');
      });
    }

    renderQBody();
  }

  async function renderSurveiMonitoringTab(body, surveis, kind) {
    var emptyLabel = kind === 'all' ? 'Belum ada paket survei.' : ((kind === 'karakter') ? 'Belum ada paket Survei Karakter.' : 'Belum ada paket Survei Lingkungan Belajar.');
    if (!surveis.length) { body.innerHTML = '<div class="card empty-state"><p>' + emptyLabel + '</p></div>'; return; }
    var isSuper = state.boot.user.role === 'Super Admin';
    body.innerHTML =
      '<div class="card mb-16"><div class="row between" style="gap:8px;flex-wrap:wrap">' +
        '<div class="row" style="gap:8px;flex-wrap:wrap">' +
          '<select class="select" id="svMonSel" style="max-width:320px">' +
            surveis.map(function (s) { return '<option value="' + esc(s.id_survei) + '">' + esc(s.judul_survei) + '</option>'; }).join('') +
          '</select>' +
          (isSuper ? '<select class="select" id="svMonSekSel" style="max-width:220px">' + schoolOptionsHtml('') + '</select>' : '') +
          '<select class="select" id="svMonKelasSel" style="max-width:160px"><option value="">Semua Kelas</option></select>' +
        '</div>' +
        '<button type="button" class="btn btn-primary btn-sm" id="btnSvRemind1Click"><i data-lucide="bell-ring"></i> Kirim Pengingat Survei</button>' +
      '</div></div><div id="svMonData"><div class="skeleton" style="height:180px"></div></div>';

    var lastMonData = null;

    function drawMonTable() {
      var out = document.getElementById('svMonData');
      if (!lastMonData || !out) return;
      var kFilter = (document.getElementById('svMonKelasSel') || {}).value || '';
      var idSek = document.getElementById('svMonSekSel') ? document.getElementById('svMonSekSel').value : '';
      var showSek = isSuper && !idSek;

      var rows = (lastMonData.daftar || []).filter(function (u) {
        return !kFilter || String(u.kelas_rombel || '') === kFilter;
      });
      var cntSelesai = rows.filter(function (u) { return u.status_pengisian === 'Selesai'; }).length;
      var cntDraft = rows.filter(function (u) { return u.status_pengisian === 'Draft'; }).length;
      var cntBelum = rows.filter(function (u) { return u.status_pengisian !== 'Selesai' && u.status_pengisian !== 'Draft'; }).length;

      out.innerHTML =
        '<div class="grid-3 mb-16">' +
          '<div class="card"><b>Selesai</b><div style="font-size:26px;font-weight:800;color:#10B981">' + cntSelesai + '</div></div>' +
          '<div class="card"><b>Sedang Mengisi</b><div style="font-size:26px;font-weight:800;color:#F59E0B">' + cntDraft + '</div></div>' +
          '<div class="card"><b>Belum Mengisi</b><div style="font-size:26px;font-weight:800;color:#64748B">' + cntBelum + '</div></div>' +
        '</div>' +
        '<div class="card"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Nama</th>' + (showSek ? '<th>Sekolah</th>' : '') + '<th>Peran / Kelas</th><th>Status</th><th>Progres</th></tr></thead><tbody>' +
        (rows.length ? rows.map(function (u) {
          var badge = u.status_pengisian === 'Selesai' ? 'badge-ok' : (u.status_pengisian === 'Draft' ? 'badge-warn' : 'badge-draft');
          return '<tr><td><b>' + esc(u.nama_lengkap) + '</b></td>' + (showSek ? '<td><span class="badge badge-draft">' + esc(u.nama_sekolah || '-') + '</span></td>' : '') + '<td>' + esc(u.peran + (u.kelas_rombel ? ' • ' + u.kelas_rombel : '')) + '</td><td><span class="badge ' + badge + '">' + esc(u.status_pengisian.replace('_', ' ')) + '</span></td><td>' + u.progres_persen + '%</td></tr>';
        }).join('') : '<tr><td colspan="' + (showSek ? 5 : 4) + '" class="text-muted">Tidak ada responden sesuai filter.</td></tr>') +
        '</tbody></table></div></div>';
    }

    async function load() {
      var reqEpoch = ApiClient.getSessionEpoch();
      var reqToken = ApiClient.getToken();
      var reqSeq = ++svMonReqSeq;
      var idSek = document.getElementById('svMonSekSel') ? document.getElementById('svMonSekSel').value : '';
      var res = await ApiClient.call('getSurveiMonitoring', { id_survei: document.getElementById('svMonSel').value, id_sekolah: idSek });
      var out = document.getElementById('svMonData');
      if (isStaleCall(res, reqEpoch, reqToken) || reqSeq !== svMonReqSeq || !out || !document.body.contains(out)) return;
      if (!res.success) return;
      lastMonData = res.data;

      var kelasSet = {};
      (lastMonData.daftar || []).forEach(function (u) {
        if (u.kelas_rombel) kelasSet[u.kelas_rombel] = true;
      });
      var kSel = document.getElementById('svMonKelasSel');
      if (kSel) {
        var prev = kSel.value;
        kSel.innerHTML = '<option value="">Semua Kelas</option>' +
          Object.keys(kelasSet).sort().map(function (k) { return '<option value="' + esc(k) + '">' + esc(k) + '</option>'; }).join('');
        kSel.value = kelasSet[prev] ? prev : '';
      }
      drawMonTable();
    }

    document.getElementById('svMonSel').onchange = load;
    if (document.getElementById('svMonSekSel')) document.getElementById('svMonSekSel').onchange = load;
    document.getElementById('svMonKelasSel').onchange = drawMonTable;
    var svRemBtn = document.getElementById('btnSvRemind1Click');
    if (svRemBtn) svRemBtn.onclick = function () {
      runWithBtnLock(svRemBtn, 'Mengirim...', async function () {
        var reqEpoch = ApiClient.getSessionEpoch();
        var reqToken = ApiClient.getToken();
        var svSelEl = document.getElementById('svMonSel');
        var svTitle = svSelEl.options[svSelEl.selectedIndex] ? svSelEl.options[svSelEl.selectedIndex].text : (kind === 'karakter' ? 'Survei Karakter' : 'Survei Lingkungan Belajar');
        var menuText = kind === 'all' ? 'Survei Karakter atau Survei Lingkungan Belajar' : (kind === 'karakter' ? 'Survei Karakter' : 'Survei Lingkungan Belajar');
        var res = await ApiClient.call('savePengumuman', {
          judul: 'Pengingat Pengisian: ' + svTitle,
          isi_pesan: 'Bagi siswa/responden yang belum menyelesaikan "' + svTitle + '", mohon segera masuk ke menu ' + menuText + ' sebelum batas periode berakhir.',
          jenis: 'Pengingat_Survei',
          target_peran: 'Siswa',
          tanggal_mulai: new Date(Date.now() - 60000).toISOString(),
          status_aktif: true
        });
        if (isStaleCall(res, reqEpoch, reqToken)) return;
        if (res && res.success) {
          toast('Pengingat survei berhasil dikirim ke papan pengumuman!');
          await refreshBoot(true);
        } else toast((res && res.message) || 'Gagal mengirim pengingat.', 'err');
      });
    };
    refreshIcons();
    load();
  }

  async function renderSurveiAnalyticsTab(body, surveis, kind) {
    var viewable = surveis.filter(function (s) { return s.boleh_lihat_hasil; });
    if (!surveis.length) {
      body.innerHTML = '<div class="card empty-state"><p>' + (kind === 'all' ? 'Belum ada paket survei yang tersedia.' : (kind === 'karakter' ? 'Belum ada paket Survei Karakter yang tersedia.' : 'Belum ada paket Survei Lingkungan Belajar yang tersedia.')) + '</p></div>';
      return;
    }
    if (!viewable.length) {
      body.innerHTML = '<div class="card empty-state"><p>Hasil ' + (kind === 'all' ? 'Survei Lingkungan &amp; Karakter' : (kind === 'karakter' ? 'Survei Karakter' : 'Survei Lingkungan Belajar')) + ' bersifat rahasia dan tidak dibuka untuk peran Anda.</p></div>';
      return;
    }
    var user = state.boot.user;
    var isSuper = user.role === 'Super Admin';
    var pdfSchoolLabel = (user.nama_sekolah && user.id_sekolah !== 'PUSAT') ? user.nama_sekolah : getSettings().identitas_sekolah;
    body.innerHTML =
      '<div class="card mb-16"><div class="row between" style="gap:8px;flex-wrap:wrap">' +
        '<div class="row" style="gap:8px;flex-wrap:wrap">' +
          '<select class="select" id="svAnaSel" style="max-width:300px">' + viewable.map(function (s) { return '<option value="' + esc(s.id_survei) + '">' + esc(s.judul_survei) + '</option>'; }).join('') + '</select>' +
          (isSuper ? '<select class="select" id="svAnaSekSel" style="max-width:250px">' + schoolOptionsHtml('') + '</select>' : '') +
        '</div>' +
        '<div class="row"><button class="btn btn-success btn-sm" id="btnExpSvXls">Unduh Excel Rapor</button><button class="btn btn-navy btn-sm" id="btnExpSvPdf">Unduh PDF Rapor</button></div>' +
      '</div></div><div id="svAnaData"><div class="skeleton" style="height:240px"></div></div>';

    var currentAnalytics = null;
    function renderDistHtml(q) {
      if (q.tipe_pertanyaan === 'Isian') {
        var isianArr = q.isian || [];
        if (!isianArr.length) return '<div class="text-sm text-muted">Belum ada tanggapan teks tertulis.</div>';
        return '<div style="display:grid;gap:6px;margin-top:8px">' + isianArr.slice(0, 12).map(function (it) {
          return '<div style="padding:8px 10px;border-radius:8px;background:var(--bg-subtle);border:1px solid var(--border-color);font-size:13px">' +
            '“' + esc(it.jawaban) + '” <span class="text-muted" style="font-size:11.5px">— ' + esc(it.responden) + (it.kelompok ? (' (' + esc(it.kelompok) + ')') : '') + '</span>' +
          '</div>';
        }).join('') + (isianArr.length > 12 ? '<div class="text-sm text-muted">+ ' + (isianArr.length - 12) + ' tanggapan lainnya (unduh Excel untuk lihat semua).</div>' : '') + '</div>';
      }
      var dist = q.distribusi || {};
      var keys = Object.keys(dist);
      if (!keys.length) return '<div class="text-sm text-muted">Belum ada respon masuk.</div>';
      var labels = (q.opsi_atau_skala && q.opsi_atau_skala.labels) || [];
      var totalHits = keys.reduce(function (a, k) { return a + Number(dist[k] || 0); }, 0) || 1;
      var denom = Math.max(1, Number(q.total_respon || totalHits));
      return keys.map(function (k) {
        var cnt = Number(dist[k] || 0);
        var pct = Math.round((cnt / denom) * 100);
        var dispLabel = (q.tipe_pertanyaan === 'Skala_Penilaian' && labels[Number(k) - 1]) ? (k + '. ' + labels[Number(k) - 1]) : k;
        return '<div class="dist-row">' +
          '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="' + esc(dispLabel) + '">' + esc(dispLabel) + '</span>' +
          '<div class="dist-track"><div class="dist-fill" style="width:' + Math.min(100, pct) + '%"></div></div>' +
          '<span><b>' + cnt + '</b> (' + pct + '%)</span>' +
        '</div>';
      }).join('');
    }

    async function load() {
      var reqEpoch = ApiClient.getSessionEpoch();
      var reqToken = ApiClient.getToken();
      var reqSeq = ++svAnaReqSeq;
      var idSek = document.getElementById('svAnaSekSel') ? document.getElementById('svAnaSekSel').value : '';
      var res = await ApiClient.call('getSurveiAnalytics', { id_survei: document.getElementById('svAnaSel').value, id_sekolah: idSek });
      var out = document.getElementById('svAnaData');
      if (isStaleCall(res, reqEpoch, reqToken) || reqSeq !== svAnaReqSeq || !out || !document.body.contains(out)) return;
      if (!res.success) { out.innerHTML = '<div class="card badge-bad">' + esc(res.message) + '</div>'; return; }
      currentAnalytics = res.data;
      var dims = currentAnalytics.dimensiSummary || [];

      var raporCardsHtml = dims.length
        ? '<div class="card mb-16">' +
            '<div class="card-head"><h3>Ringkasan Capaian ' + (kind === 'all' ? 'Survei Lingkungan &amp; Karakter Sekolah' : (kind === 'karakter' ? 'Survei Karakter (K.1–K.6)' : 'Rapor Lingkungan Belajar (D.1–D.10)')) + '</h3><span class="badge badge-info">Responden Selesai: ' + currentAnalytics.survei.total_responden_selesai + '</span></div>' +
            '<div class="rapor-grid">' +
              dims.map(function (d) {
                var idxVal = d.indeks !== undefined ? Number(d.indeks) : Math.round((Number(d.rata_rata || 0) / 4) * 100);
                var kat = d.kategori || (idxVal >= 70 ? 'Baik' : (idxVal >= 50 ? 'Sedang' : 'Kurang'));
                var cls = kat === 'Baik' ? 'rapor-baik' : (kat === 'Sedang' ? 'rapor-sedang' : 'rapor-kurang');
                var bCls = kat === 'Baik' ? 'badge-ok' : (kat === 'Sedang' ? 'badge-warn' : 'badge-bad');
                return '<div class="rapor-card ' + cls + '">' +
                  '<div class="row between mb-12" style="gap:6px"><strong style="font-size:14px">' + esc(d.dimensi) + '</strong><span class="badge ' + bCls + '">' + esc(kat) + '</span></div>' +
                  '<div class="row between mb-12" style="align-items:baseline"><span style="font-size:26px;font-weight:800">' + idxVal + '<small style="font-size:13px;font-weight:500;color:var(--text-muted)">/100</small></span><span class="text-sm text-muted">Skala ' + esc(d.rata_rata) + '/4 (' + (d.jumlah_butir || '-') + ' butir)</span></div>' +
                  '<div class="text-sm text-muted" style="line-height:1.45"><b>Saran Pembenahan:</b> ' + esc(d.rekomendasi || '-') + '</div>' +
                '</div>';
              }).join('') +
            '</div>' +
          '</div>'
        : '';

      var indOpts = dims.map(function (d) { return '<option value="' + esc(d.dimensi) + '">' + esc(d.dimensi) + '</option>'; }).join('');

      out.innerHTML =
        raporCardsHtml +
        '<div class="card mb-16"><div class="card-head"><h3>Grafik Indeks Capaian Dimensi / Indikator (0–100)</h3><span class="text-sm text-muted">🟢 ≥70 Baik • 🟡 50–69 Sedang • 🔴 &lt;50 Kurang</span></div><div style="height:240px;position:relative"><canvas id="svChart"></canvas></div></div>' +
        '<div class="card">' +
          '<div class="row between mb-12" style="gap:8px;flex-wrap:wrap">' +
            '<h3 style="margin:0">Rincian Jawaban per Butir (' + currentAnalytics.pertanyaan.length + ' Pertanyaan)</h3>' +
            '<select class="select" id="svAnaDimFilter" style="max-width:250px;height:34px"><option value="">Semua Indikator</option>' + indOpts + '</select>' +
          '</div>' +
          '<div id="svAnaQList"></div>' +
        '</div>';

      function drawQuestionsList() {
        var dimF = (document.getElementById('svAnaDimFilter') || {}).value || '';
        var qWrap = document.getElementById('svAnaQList');
        if (!qWrap) return;
        var listQ = currentAnalytics.pertanyaan.filter(function (q) {
          return !dimF || q.dimensi_aspek === dimF;
        });
        qWrap.innerHTML = listQ.map(function (q) {
          var metaScore = q.rata_rata_skala !== null
            ? '<span class="badge badge-info" style="font-size:11px">Skala ' + q.rata_rata_skala + '/4' + (q.indeks_rapor !== null ? (' • Indeks ' + q.indeks_rapor + '/100') : '') + '</span>' +
              (q.arah_skor === 'Negatif' ? ' <span class="badge badge-warn" style="font-size:11px">Skor Terbalik (Negatif)</span>' : '')
            : '';
          return '<div style="padding:12px 0;border-bottom:1px solid var(--border-color)">' +
            '<div class="row between" style="gap:6px;flex-wrap:wrap"><div><b>' + q.nomor_urut + '. [' + esc(q.dimensi_aspek) + ']</b> ' + esc(q.teks_pertanyaan) + '</div><div>' + metaScore + '</div></div>' +
            renderDistHtml(q) +
          '</div>';
        }).join('');
      }

      if (document.getElementById('svAnaDimFilter')) document.getElementById('svAnaDimFilter').onchange = drawQuestionsList;
      drawQuestionsList();

      var svChartCanvas = document.getElementById('svChart');
      if (window.Chart && dims.length && svChartCanvas) {
        if (state.chartInstances.sv) state.chartInstances.sv.destroy();
        var isDarkSv = document.documentElement.getAttribute('data-theme') === 'dark';
        var tickColSv = isDarkSv ? '#CBD5E1' : '#334155';
        var gridColSv = isDarkSv ? 'rgba(148,163,184,0.16)' : 'rgba(148,163,184,0.24)';
        var barColors = dims.map(function (d) {
          var idxVal = d.indeks !== undefined ? Number(d.indeks) : Math.round((Number(d.rata_rata || 0) / 4) * 100);
          return idxVal >= 70 ? '#16A34A' : (idxVal >= 50 ? '#D97706' : '#DC2626');
        });
        state.chartInstances.sv = new window.Chart(svChartCanvas, {
          type: 'bar',
          data: {
            labels: dims.map(function (d) { return d.dimensi; }),
            datasets: [{
              label: 'Indeks Rapor Pendidikan (0–100)',
              data: dims.map(function (d) { return d.indeks !== undefined ? d.indeks : Math.round((Number(d.rata_rata || 0) / 4) * 100); }),
              backgroundColor: barColors,
              borderRadius: 8
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { labels: { color: tickColSv } } },
            scales: {
              x: { ticks: { color: tickColSv }, grid: { display: false } },
              y: { beginAtZero: true, max: 100, ticks: { color: tickColSv }, grid: { color: gridColSv } }
            }
          }
        });
      }
    }

    document.getElementById('svAnaSel').onchange = load;
    if (document.getElementById('svAnaSekSel')) document.getElementById('svAnaSekSel').onchange = load;
    document.getElementById('btnExpSvXls').onclick = function () { if (currentAnalytics) ReportExporter.exportSurveyAnalyticsExcel(currentAnalytics); };
    document.getElementById('btnExpSvPdf').onclick = function () { if (currentAnalytics) ReportExporter.exportSurveyAnalyticsPdf(currentAnalytics, pdfSchoolLabel); };
    load();
  }

  // ============================================
  // HALAMAN 8: PUSAT LAPORAN, ANALISIS & EKSPOR EXCEL/PDF
  // Kisi-Kisi Resmi TKA SD/MI Pusmendik Kemendikdasmen (Perka BSKAP No. 047/H/AN/2025)
  // ============================================
  var PUSMENDIK_TKA_SD_2025 = {
    'Bahasa Indonesia': [
      {
        elemen: 'Pemahaman Tekstual',
        subTitle: 'Informasi tersurat, kosakata, objek/latar & ikhtisar teks',
        suggestions: [
          'Pemahaman Tekstual — Kosakata Umum & Khusus',
          'Pemahaman Tekstual — Identifikasi Objek & Latar Teks',
          'Pemahaman Tekstual — Menyusun Ikhtisar / Bagan Teks',
          'Pemahaman Tekstual — Informasi Tersurat dalam Teks'
        ]
      },
      {
        elemen: 'Pemahaman Inferensial',
        subTitle: 'Ide pokok, amanat, tokoh, perubahan karakter & makna ungkapan',
        suggestions: [
          'Pemahaman Inferensial — Ide Pokok, Gagasan Pendukung, Amanat, Tokoh & Nilai',
          'Pemahaman Inferensial — Perubahan Objek, Karakter & Latar',
          'Pemahaman Inferensial — Makna Ungkapan dalam Teks'
        ]
      },
      {
        elemen: 'Evaluasi dan Apresiasi',
        subTitle: 'Relevansi kehidupan, kesesuaian antarinformasi & respons emosional',
        suggestions: [
          'Evaluasi dan Apresiasi — Relevansi Peristiwa dengan Kehidupan Sehari-hari',
          'Evaluasi dan Apresiasi — Kesesuaian Antarunsur / Antarinformasi Teks',
          'Evaluasi dan Apresiasi — Respons Emosional terhadap Unsur Teks Fiksi'
        ]
      }
    ],
    'Matematika': [
      {
        elemen: 'Bilangan',
        subTitle: 'Bilangan Rasional: pecahan, desimal, persen, operasi cacah/pecahan, KPK & FPB',
        suggestions: [
          'Bilangan — Pecahan Senilai (Gambar & Simbol)',
          'Bilangan — Perbandingan & Pengurutan Pecahan',
          'Bilangan — Relasi Pecahan, Desimal & Persen',
          'Bilangan — Operasi Hitung Bilangan Cacah',
          'Bilangan — Operasi Hitung Pecahan & Bilangan Asli',
          'Bilangan — Kelipatan, Faktor, KPK & FPB'
        ]
      },
      {
        elemen: 'Geometri dan Pengukuran',
        subTitle: 'Objek Geometri & Pengukuran: bangun datar/ruang, satuan baku, keliling, luas, volume & sudut',
        suggestions: [
          'Geometri & Pengukuran — Karakteristik & Sifat Bangun Datar',
          'Geometri & Pengukuran — Bangun Ruang (Kubus, Balok & Gabungan)',
          'Geometri & Pengukuran — Satuan Panjang, Berat, Volume, Waktu & Kecepatan',
          'Geometri & Pengukuran — Keliling & Luas Bangun Datar',
          'Geometri & Pengukuran — Volume Bangun Ruang',
          'Geometri & Pengukuran — Pengukuran & Penaksiran Besar Sudut'
        ]
      },
      {
        elemen: 'Data',
        subTitle: 'Penyajian & Interpretasi Data: piktogram, diagram batang & tabel frekuensi',
        suggestions: [
          'Data — Penyajian Data (Piktogram, Diagram Batang & Tabel Frekuensi)',
          'Data — Membaca & Menginterpretasi Informasi Data'
        ]
      }
    ]
  };

  function normalizeTkaMapelKey(mapelRaw) {
    var m = String(mapelRaw || '').trim().toLowerCase();
    if (m.indexOf('matematika') > -1 || m === 'mtk') return 'Matematika';
    if (m.indexOf('bahasa') > -1 || m === 'bi' || m === 'b. indonesia') return 'Bahasa Indonesia';
    return String(mapelRaw || 'TKA').trim();
  }

  function getPusmendikSuggestionsForMapel(mapelRaw) {
    var mKey = normalizeTkaMapelKey(mapelRaw);
    var out = [];
    var groups = PUSMENDIK_TKA_SD_2025[mKey]
      ? PUSMENDIK_TKA_SD_2025[mKey]
      : PUSMENDIK_TKA_SD_2025['Bahasa Indonesia'].concat(PUSMENDIK_TKA_SD_2025['Matematika']);
    groups.forEach(function (g) {
      (g.suggestions || []).forEach(function (s) { out.push(s); });
    });
    return out;
  }

  function mapTopikToPusmendikElement(mapelRaw, topikRaw) {
    var mKey = normalizeTkaMapelKey(mapelRaw);
    var raw = String(topikRaw || '').trim();
    var low = raw.toLowerCase();
    if (!low || low === 'umum' || low === '-') {
      return { mapel: mKey, elemen: 'Belum Dipetakan ke Kisi-Kisi', isMapped: false };
    }
    if (mKey === 'Bahasa Indonesia') {
      if (/^pemahaman tekstual\b/.test(low)) return { mapel: mKey, elemen: 'Pemahaman Tekstual', isMapped: true };
      if (/^pemahaman inferensial\b/.test(low)) return { mapel: mKey, elemen: 'Pemahaman Inferensial', isMapped: true };
      if (/^evaluasi\b/.test(low)) return { mapel: mKey, elemen: 'Evaluasi dan Apresiasi', isMapped: true };
      if (/(evaluasi|apresiasi|relevansi|kesesuaian|antarunsur|antarinformasi|respons emosional|menilai|tanggapan|pendapat|pantun|puisi|estetis|refleksi)/.test(low)) {
        return { mapel: mKey, elemen: 'Evaluasi dan Apresiasi', isMapped: true };
      }
      if (/(inferensial|ide pokok|gagasan|amanat|tokoh|watak|peristiwa|nilai|tersirat|simpulan|kesimpulan|menyimpulkan|perubahan|karakter|ungkapan|makna kata|sinonim|antonim|majas|peribahasa|pesan)/.test(low)) {
        return { mapel: mKey, elemen: 'Pemahaman Inferensial', isMapped: true };
      }
      if (/(tekstual|kosakata|kosa kata|tersurat|eksplisit|objek|latar|ikhtisar|bagan|ringkasan|informasi|kalimat efektif|ejaan|baku|paragraf|fakta|teks)/.test(low)) {
        return { mapel: mKey, elemen: 'Pemahaman Tekstual', isMapped: true };
      }
      return { mapel: mKey, elemen: 'Belum Dipetakan ke Kisi-Kisi', isMapped: false };
    }
    if (mKey === 'Matematika') {
      if (/^bilangan\b/.test(low)) return { mapel: mKey, elemen: 'Bilangan', isMapped: true };
      if (/^geometri\b/.test(low)) return { mapel: mKey, elemen: 'Geometri dan Pengukuran', isMapped: true };
      if (/^data\b/.test(low)) return { mapel: mKey, elemen: 'Data', isMapped: true };
      if (/(\bdata\b|diagram|piktogram|tabel|frekuensi|grafik|rata-rata|rata rata|\bmean\b|\bmedian\b|\bmodus\b|statistik|pengolahan|interpretasi)/.test(low)) {
        return { mapel: mKey, elemen: 'Data', isMapped: true };
      }
      if (/(geometri|pengukuran|bangun|datar|ruang|segitiga|segiempat|segi banyak|persegi|lingkaran|kubus|balok|prisma|tabung|limas|keliling|luas|volume|sudut|panjang|berat|massa|waktu|kecepatan|jarak|debit|satuan|skala|koordinat|simetri|pencerminan)/.test(low)) {
        return { mapel: mKey, elemen: 'Geometri dan Pengukuran', isMapped: true };
      }
      if (/(bilangan|rasional|cacah|bulat|asli|pecahan|desimal|persen|senilai|banding|pengurutan|urut|operasi|hitung|penjumlahan|pengurangan|perkalian|pembagian|kelipatan|faktor|\bkpk\b|\bfpb\b|pangkat|akar|perbandingan|rasio)/.test(low)) {
        return { mapel: mKey, elemen: 'Bilangan', isMapped: true };
      }
      return { mapel: mKey, elemen: 'Belum Dipetakan ke Kisi-Kisi', isMapped: false };
    }
    return { mapel: mKey, elemen: 'Belum Dipetakan ke Kisi-Kisi', isMapped: false };
  }

  function classifyMasteryPct(pct, total) {
    if (!total) {
      return { status: 'Belum Diujikan', cls: 'draft', saran: 'Belum ada butir soal pada elemen kisi-kisi ini yang dikerjakan siswa.' };
    }
    if (pct < 60) {
      return { status: 'Perlu Penguatan', cls: 'bad', saran: 'Prioritas remedial: ulangi konsep inti & beri latihan terbimbing.' };
    }
    if (pct < 80) {
      return { status: 'Perlu Latihan', cls: 'warn', saran: 'Beri latihan variasi soal & bahas kekeliruan yang sering muncul.' };
    }
    return { status: 'Tuntas / Baik', cls: 'ok', saran: 'Sudah dikuasai dengan baik; lanjutkan pengayaan atau soal penalaran.' };
  }

  function buildTkaDiagnosticAnalysis(rows) {
    var indMap = {};
    var elemenMap = {};
    var butirMap = {};
    var mapelsSeen = {};
    var submissionsWithDetail = 0;

    (rows || []).forEach(function (r) {
      var details = Array.isArray(r.detail_butir) ? r.detail_butir : [];
      if (!details.length) return;
      submissionsWithDetail++;
      var mapel = normalizeTkaMapelKey(r.mapel || 'TKA');
      mapelsSeen[mapel] = true;
      var paketId = String(r.id_paket || r.nama_paket || 'PKT').trim();
      var paketName = String(r.nama_paket || r.id_paket || '-').trim();
      var stuName = String(r.nama_siswa || '').trim();

      details.forEach(function (d, idxB) {
        if (!d || typeof d !== 'object') return;
        var noUrut = idxB + 1;
        var topikRaw = String(d.topik_kd || '').trim();
        var topik = topikRaw || ('Belum Diberi Label Indikator (' + mapel + ')');
        var mapped = mapTopikToPusmendikElement(mapel, topikRaw);
        var isOk = (d.benar === true || String(d.benar).toUpperCase() === 'TRUE');
        var soalId = String(d.id_soal || ('NO_' + noUrut)).trim();
        var ansTxt = String(d.jawaban || '').trim();

        var elKey = mapel + '||' + mapped.elemen;
        if (!elemenMap[elKey]) {
          elemenMap[elKey] = {
            mapel: mapel,
            elemen: mapped.elemen,
            isMapped: mapped.isMapped,
            subTitle: '',
            soalSet: {},
            benar: 0,
            salah: 0,
            total: 0
          };
        }
        var elObj = elemenMap[elKey];
        elObj.soalSet[soalId] = true;
        elObj.total++;
        if (isOk) elObj.benar++; else elObj.salah++;

        var indKey = mapel + '||' + topik;
        if (!indMap[indKey]) {
          indMap[indKey] = {
            topik: topik,
            mapel: mapel,
            elemen: mapped.elemen,
            isMapped: mapped.isMapped,
            soalSet: {},
            benar: 0,
            salah: 0,
            total: 0,
            salahSiswaSet: {}
          };
        }
        var ind = indMap[indKey];
        ind.soalSet[soalId] = true;
        ind.total++;
        if (isOk) {
          ind.benar++;
        } else {
          ind.salah++;
          if (stuName) ind.salahSiswaSet[stuName] = true;
        }

        var bKey = paketId + '||' + soalId;
        if (!butirMap[bKey]) {
          butirMap[bKey] = {
            id_soal: soalId,
            no_soal: noUrut,
            topik_kd: topik,
            elemen: mapped.elemen,
            nama_paket: paketName,
            mapel: mapel,
            kunci: String(d.kunci || '-'),
            benar: 0,
            salah: 0,
            total: 0,
            wrongCounts: {}
          };
        }
        var b = butirMap[bKey];
        b.total++;
        if (isOk) {
          b.benar++;
        } else {
          b.salah++;
          var wKey = ansTxt || 'Tidak dijawab';
          b.wrongCounts[wKey] = (b.wrongCounts[wKey] || 0) + 1;
        }
      });
    });

    // Pastikan seluruh elemen resmi Pusmendik untuk mapel yang muncul ikut tampil (termasuk yang belum diujikan)
    Object.keys(mapelsSeen).forEach(function (mKey) {
      var specs = PUSMENDIK_TKA_SD_2025[mKey];
      if (!specs) return;
      specs.forEach(function (sp) {
        var elKey = mKey + '||' + sp.elemen;
        if (!elemenMap[elKey]) {
          elemenMap[elKey] = {
            mapel: mKey,
            elemen: sp.elemen,
            isMapped: true,
            subTitle: sp.subTitle,
            soalSet: {},
            benar: 0,
            salah: 0,
            total: 0
          };
        } else {
          elemenMap[elKey].subTitle = sp.subTitle;
        }
      });
    });

    var elemenList = Object.keys(elemenMap).map(function (k) {
      var x = elemenMap[k];
      var pct = x.total > 0 ? Math.round((x.benar / x.total) * 1000) / 10 : 0;
      var metaC = classifyMasteryPct(pct, x.total);
      return {
        mapel: x.mapel,
        elemen: x.elemen,
        subTitle: x.subTitle || (x.isMapped ? '' : 'Lengkapi kolom Indikator Kisi-Kisi pada Bank Soal agar otomatis terpetakan'),
        isMapped: x.isMapped,
        soalCount: Object.keys(x.soalSet).length,
        benar: x.benar,
        salah: x.salah,
        total: x.total,
        pct: pct,
        status: metaC.status,
        cls: metaC.cls,
        saran: metaC.saran
      };
    }).sort(function (a, b) {
      var rankA = a.isMapped ? (a.total > 0 ? 0 : 1) : 2;
      var rankB = b.isMapped ? (b.total > 0 ? 0 : 1) : 2;
      if (rankA !== rankB) return rankA - rankB;
      if (a.pct !== b.pct) return a.pct - b.pct;
      return b.salah - a.salah;
    });

    var indikatorList = Object.keys(indMap).map(function (k) {
      var x = indMap[k];
      var pct = x.total > 0 ? Math.round((x.benar / x.total) * 1000) / 10 : 0;
      var metaC = classifyMasteryPct(pct, x.total);
      return {
        topik: x.topik,
        mapel: x.mapel,
        elemen: x.elemen,
        isMapped: x.isMapped,
        soalCount: Object.keys(x.soalSet).length,
        benar: x.benar,
        salah: x.salah,
        total: x.total,
        pct: pct,
        status: metaC.status,
        cls: metaC.cls,
        saran: metaC.saran,
        salahSiswaCount: Object.keys(x.salahSiswaSet).length
      };
    }).sort(function (a, b) {
      if (a.pct !== b.pct) return a.pct - b.pct;
      return b.salah - a.salah;
    });

    var butirList = Object.keys(butirMap).map(function (k) {
      var b = butirMap[k];
      var pct = b.total > 0 ? Math.round((b.benar / b.total) * 1000) / 10 : 0;
      var level, cls;
      if (pct < 35) {
        level = 'Sangat Sukar';
        cls = 'bad';
      } else if (pct < 70) {
        level = 'Sedang';
        cls = 'warn';
      } else {
        level = 'Mudah';
        cls = 'ok';
      }
      var topW = '';
      var topCnt = 0;
      Object.keys(b.wrongCounts).forEach(function (wk) {
        if (b.wrongCounts[wk] > topCnt) {
          topCnt = b.wrongCounts[wk];
          topW = wk;
        }
      });
      var topDistractor = topCnt > 0
        ? (topW.length > 26 ? (topW.slice(0, 25) + '…') : topW) + ' (' + topCnt + 'x)'
        : '-';
      return {
        id_soal: b.id_soal,
        no_soal: b.no_soal,
        topik_kd: b.topik_kd,
        elemen: b.elemen,
        nama_paket: b.nama_paket,
        mapel: b.mapel,
        kunci: b.kunci,
        benar: b.benar,
        salah: b.salah,
        total: b.total,
        pct: pct,
        level: level,
        cls: cls,
        topDistractor: topDistractor
      };
    }).sort(function (a, b) {
      if (a.pct !== b.pct) return a.pct - b.pct;
      return b.salah - a.salah;
    });

    var weakCount = 0;
    var warnCount = 0;
    var goodCount = 0;
    indikatorList.forEach(function (it) {
      if (it.cls === 'bad') weakCount++;
      else if (it.cls === 'warn') warnCount++;
      else if (it.cls === 'ok') goodCount++;
    });

    var testedElemen = elemenList.filter(function (e) { return e.isMapped && e.total > 0; });
    var weakElemenCount = testedElemen.filter(function (e) { return e.cls === 'bad'; }).length;

    return {
      totalSubmissions: (rows || []).length,
      submissionsWithDetail: submissionsWithDetail,
      elemenList: elemenList,
      weakElemenCount: weakElemenCount,
      indikatorList: indikatorList,
      butirList: butirList,
      weakCount: weakCount,
      warnCount: warnCount,
      goodCount: goodCount,
      weakest: indikatorList.length ? indikatorList[0] : null,
      strongest: indikatorList.length ? indikatorList[indikatorList.length - 1] : null,
      weakestElemen: testedElemen.length ? testedElemen[0] : null
    };
  }

  function openStudentWorkDetailModal(row) {
    if (!row) return;
    var details = Array.isArray(row.detail_butir) ? row.detail_butir : [];
    var stuAna = buildTkaDiagnosticAnalysis([row]);
    var indChipsHtml = stuAna.indikatorList.length
      ? '<div class="lap-stu-ind-grid mb-16">' +
          stuAna.indikatorList.map(function (it) {
            return '<div class="lap-stu-ind-card is-' + it.cls + '">' +
              '<div class="lap-stu-ind-head"><strong>' + esc(it.topik) + '</strong><span class="badge badge-' + it.cls + '">' + it.pct + '%</span></div>' +
              '<div class="text-xs text-muted">Elemen Pusmendik: <b>' + esc(it.elemen) + '</b></div>' +
              '<div class="lap-prog-track"><div class="lap-prog-fill is-' + it.cls + '" style="width:' + Math.min(100, Math.max(0, it.pct)) + '%"></div></div>' +
              '<div class="text-xs text-muted">Benar ' + it.benar + ' dari ' + it.total + ' soal • ' + esc(it.status) + '</div>' +
            '</div>';
          }).join('') +
        '</div>'
      : '';

    var bodyHtml =
      '<div class="lap-stu-meta mb-16">' +
        '<div><strong>' + esc(row.nama_siswa) + '</strong> <span class="badge badge-draft">' + esc(row.kelas_rombel || '-') + '</span></div>' +
        '<div class="text-sm text-muted">' + esc(row.nama_paket) + ' • ' + esc(row.mapel) + ' • Percobaan #' + esc(row.percobaan_ke || 1) + ' • Durasi ' + esc(fmtDurSec(row.durasi_detik)) + '</div>' +
        '<div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap">' +
          '<span class="badge badge-info">Skor: ' + esc(row.skor_akhir) + '</span>' +
          '<span class="badge badge-ok">Benar: ' + esc(row.jumlah_benar) + '</span>' +
          '<span class="badge badge-bad">Salah: ' + esc(row.jumlah_salah) + '</span>' +
        '</div>' +
      '</div>' +
      (details.length
        ? '<h4 style="margin:0 0 8px;font-size:13.5px">Ringkasan Indikator Kisi-Kisi Pusmendik Siswa (Terlemah &rarr; Terkuat)</h4>' +
          indChipsHtml +
          '<h4 style="margin:0 0 8px;font-size:13.5px">Rincian Jawaban per Butir Soal (' + details.length + ' Butir)</h4>' +
          '<div class="tbl-wrap"><table class="tbl"><thead><tr><th style="width:46px">No</th><th>Indikator / Elemen Pusmendik</th><th>Jawaban Siswa</th><th>Kunci</th><th style="width:82px">Status</th></tr></thead><tbody>' +
          details.map(function (d, idx) {
            var isOk = (d.benar === true || String(d.benar).toUpperCase() === 'TRUE');
            var ansTxt = String(d.jawaban || '').trim() || 'Tidak dijawab';
            var mp = mapTopikToPusmendikElement(row.mapel, d.topik_kd);
            return '<tr>' +
              '<td>' + (idx + 1) + '</td>' +
              '<td><div><b>' + esc(d.topik_kd || 'Umum') + '</b></div><div class="text-xs text-muted">' + esc(mp.elemen) + '</div></td>' +
              '<td><code>' + esc(ansTxt) + '</code></td>' +
              '<td><code>' + esc(d.kunci || '-') + '</code></td>' +
              '<td><span class="badge ' + (isOk ? 'badge-ok' : 'badge-bad') + '">' + (isOk ? 'Benar' : 'Salah') + '</span></td>' +
            '</tr>';
          }).join('') +
          '</tbody></table></div>'
        : '<div class="empty-state"><p>Rincian jawaban per butir belum tersedia untuk sesi ujian ini.</p></div>');

    openModal(
      'Rincian Pekerjaan Siswa — ' + (row.nama_siswa || 'Peserta'),
      bodyHtml,
      '<button type="button" class="btn" onclick="document.getElementById(\'modalCloseBtn\').click()">Tutup</button>',
      true
    );
  }

  function renderLaporanModule(c) {
    var hasil = state.boot.hasil || [];
    var user = state.boot.user;
    if (user.role === 'Siswa') {
      c.innerHTML =
        '<div class="card"><div class="card-head"><h3>Riwayat Hasil Ujian TKA Anda</h3></div>' +
        (hasil.length ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Paket Ujian</th><th>Mapel</th><th>Percobaan</th><th>Skor</th><th>Benar / Salah</th><th>Mulai – Selesai</th><th>Durasi</th></tr></thead><tbody>' +
        hasil.map(function (r) {
          return '<tr><td><b>' + esc(r.nama_paket) + '</b></td><td>' + esc(r.mapel) + '</td><td><span class="badge badge-info">#' + esc(r.percobaan_ke || 1) + '</span></td><td><b>' + (r.tampilkan_nilai ? esc(r.skor_akhir) : 'Disembunyikan') + '</b></td><td>' + (r.tampilkan_nilai ? (r.jumlah_benar + ' / ' + r.jumlah_salah) : '-') + '</td><td>' + esc(fmtShortTime(r.waktu_mulai)) + ' &rarr; ' + esc(fmtShortTime(r.waktu_submit)) + '</td><td>' + esc(fmtDurSec(r.durasi_detik)) + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="empty-state"><p>Belum ada hasil ujian.</p></div>') +
        '</div>';
      return;
    }

    var pakets = state.boot.pakets || [];
    var isSuper = user.role === 'Super Admin';
    var pdfSchoolLabel = (user.nama_sekolah && user.id_sekolah !== 'PUSAT') ? user.nama_sekolah : getSettings().identitas_sekolah;
    var initSort = state.lapSort || 'terbaru';
    var curTab = (state.subTab && state.subTab.laporan) || 'nilai';
    if (['nilai', 'indikator', 'butir'].indexOf(curTab) === -1) curTab = 'nilai';

    c.innerHTML =
      '<div class="card mb-20"><div class="row between" style="gap:12px;flex-wrap:wrap">' +
        '<div><h3 style="font-size:18px">Rekapitulasi, Analisis Indikator &amp; Ekspor Nilai TKA</h3><p class="text-sm text-muted" style="margin:2px 0 0">' + (isSuper ? 'Pantau capaian nilai, indikator yang lemah, dan butir soal tersulit di seluruh sekolah.' : 'Rekap nilai resmi &amp; analisis indikator kelemahan siswa ' + esc(user.nama_sekolah || 'sekolah Anda') + ' (uji coba simulasi Guru/Admin Non-DB tidak masuk ke rekap).') + '</p></div>' +
        '<div class="row" style="gap:8px;flex-wrap:wrap">' +
          '<button class="btn btn-success btn-sm" id="btnLapXls"><i data-lucide="file-spreadsheet"></i> Unduh Excel (+ Analisis)</button>' +
          '<button class="btn btn-navy btn-sm" id="btnLapPdf"><i data-lucide="file-text"></i> PDF Rekap Nilai</button>' +
          '<button class="btn btn-primary btn-sm" id="btnLapAnaPdf"><i data-lucide="bar-chart-2"></i> PDF Analisis Indikator</button>' +
        '</div>' +
      '</div></div>' +
      '<div class="card mb-20">' +
        '<div class="row mb-16" style="gap:8px;flex-wrap:wrap">' +
          (isSuper ? '<select class="select" id="lapSekSel" style="max-width:240px">' + schoolOptionsHtml('') + '</select>' : '') +
          '<select class="select" id="lapPaketSel" style="max-width:260px"><option value="">Semua Paket Ujian</option>' + pakets.map(function (p) { return '<option value="' + esc(p.id_paket) + '">' + esc(p.nama_paket) + '</option>'; }).join('') + '</select>' +
          '<select class="select" id="lapSortSel" aria-label="Urutkan hasil nilai" style="max-width:260px">' +
            '<option value="terbaru" ' + (initSort === 'terbaru' ? 'selected' : '') + '>Urutkan: Terbaru Selesai</option>' +
            '<option value="nilai_desc" ' + (initSort === 'nilai_desc' ? 'selected' : '') + '>Urutkan: Nilai Tertinggi &rarr; Terendah</option>' +
            '<option value="nilai_asc" ' + (initSort === 'nilai_asc' ? 'selected' : '') + '>Urutkan: Nilai Terendah &rarr; Tertinggi</option>' +
            '<option value="nama_asc" ' + (initSort === 'nama_asc' ? 'selected' : '') + '>Urutkan: Nama Siswa (A &rarr; Z)</option>' +
          '</select>' +
          '<input class="input" id="lapSearch" placeholder="Cari nama siswa / kelas..." style="max-width:230px">' +
        '</div>' +
        '<div class="seg-pills lap-subtabs mb-16" role="tablist" aria-label="Mode Rekap dan Analisis TKA">' +
          '<button type="button" role="tab" class="seg-pill ' + (curTab === 'nilai' ? 'active' : '') + '" data-lap-tab="nilai"><i data-lucide="table-2"></i> 1. Rekap &amp; Grafik Nilai</button>' +
          '<button type="button" role="tab" class="seg-pill ' + (curTab === 'indikator' ? 'active' : '') + '" data-lap-tab="indikator"><i data-lucide="target"></i> 2. Analisis Indikator Lemah <span class="lap-tab-badge" id="lapWeakBadge" style="display:none">0</span></button>' +
          '<button type="button" role="tab" class="seg-pill ' + (curTab === 'butir' ? 'active' : '') + '" data-lap-tab="butir"><i data-lucide="list-ordered"></i> 3. Butir Soal Tersulit</button>' +
        '</div>' +
        '<div id="lapPanelNilai" style="display:' + (curTab === 'nilai' ? 'block' : 'none') + '">' +
          '<div id="lapChartWrap" style="height:220px;position:relative" class="mb-16"><canvas id="lapChart"></canvas></div>' +
          '<div id="lapTableWrap"></div>' +
        '</div>' +
        '<div id="lapPanelIndikator" style="display:' + (curTab === 'indikator' ? 'block' : 'none') + '"></div>' +
        '<div id="lapPanelButir" style="display:' + (curTab === 'butir' ? 'block' : 'none') + '"></div>' +
      '</div>';

    var filtered = [];
    var currentAnalysis = buildTkaDiagnosticAnalysis([]);

    function parseSubTs(iso) {
      if (!iso) return 0;
      var t = new Date(iso).getTime();
      return isNaN(t) ? 0 : t;
    }

    function destroyLapCharts() {
      if (state.chartInstances.lap) { try { state.chartInstances.lap.destroy(); } catch (e) {} delete state.chartInstances.lap; }
      if (state.chartInstances.lapInd) { try { state.chartInstances.lapInd.destroy(); } catch (e) {} delete state.chartInstances.lapInd; }
    }

    function renderIndikatorPanel(ana) {
      var host = document.getElementById('lapPanelIndikator');
      if (!host) return;
      if (!ana.indikatorList.length) {
        host.innerHTML = '<div class="empty-state"><p>Belum ada data rincian butir soal untuk dianalisis sesuai filter saat ini. Setelah siswa menyelesaikan ujian TKA, analisis indikator lemah akan otomatis tampil di sini.</p></div>';
        return;
      }

      var weakTop = ana.weakest;
      var strongTop = ana.strongest;
      var chartH = Math.max(220, Math.min(520, ana.indikatorList.length * 36 + 52));

      var pusmendikSectionHtml = ana.elemenList && ana.elemenList.length
        ? '<div class="lap-pusmendik-box mb-16">' +
            '<div class="lap-pusmendik-head">' +
              '<div>' +
                '<h4 style="margin:0;font-size:14.5px">Peta Capaian Kisi-Kisi Resmi Pusmendik Kemendikdasmen</h4>' +
                '<p class="text-xs text-muted" style="margin:2px 0 0">Kerangka Asesmen TKA SD/MI (Perka BSKAP No. 047/H/AN/2025) — Bahasa Indonesia (Tekstual, Inferensial, Evaluasi &amp; Apresiasi) &amp; Matematika (Bilangan, Geometri &amp; Pengukuran, Data).</p>' +
              '</div>' +
              '<span class="badge badge-info">BSKAP 047/2025</span>' +
            '</div>' +
            '<div class="lap-el-grid">' +
              ana.elemenList.map(function (el) {
                return '<div class="lap-el-card is-' + el.cls + '">' +
                  '<div class="row between" style="gap:6px;margin-bottom:4px">' +
                    '<span class="badge badge-draft" style="font-size:10.5px">' + esc(el.mapel) + '</span>' +
                    '<span class="badge badge-' + el.cls + '" style="font-size:10.5px">' + (el.total ? (el.pct + '% • ' + esc(el.status)) : esc(el.status)) + '</span>' +
                  '</div>' +
                  '<strong class="lap-el-title">' + esc(el.elemen) + '</strong>' +
                  (el.subTitle ? '<div class="text-xs text-muted" style="line-height:1.35;margin:2px 0 6px">' + esc(el.subTitle) + '</div>' : '') +
                  '<div class="lap-prog-track" style="margin-bottom:6px"><div class="lap-prog-fill is-' + el.cls + '" style="width:' + (el.total ? Math.min(100, Math.max(0, el.pct)) : 0) + '%"></div></div>' +
                  '<div class="text-xs text-muted">' + (el.total ? ('Benar <b>' + el.benar + ' / ' + el.total + '</b> (' + el.soalCount + ' butir soal)') : 'Belum ada soal elemen ini yang dikerjakan') + '</div>' +
                '</div>';
              }).join('') +
            '</div>' +
          '</div>'
        : '';

      host.innerHTML =
        '<div class="lap-diag-kpi-grid mb-16">' +
          '<div class="lap-diag-kpi is-bad">' +
            '<div class="lap-diag-kpi-lbl">Perlu Penguatan (&lt;60%)</div>' +
            '<div class="lap-diag-kpi-val">' + ana.weakCount + ' <small>indikator</small></div>' +
            '<div class="lap-diag-kpi-sub">Cukup: ' + ana.warnCount + ' • Tuntas (&ge;80%): ' + ana.goodCount + ' • ' + ana.submissionsWithDetail + ' sesi</div>' +
          '</div>' +
          '<div class="lap-diag-kpi is-warn">' +
            '<div class="lap-diag-kpi-lbl">Indikator Terlemah (Prioritas)</div>' +
            '<div class="lap-diag-kpi-title">' + esc(weakTop ? weakTop.topik : '-') + '</div>' +
            '<div class="lap-diag-kpi-sub">' + (weakTop ? ('Ketuntasan <b>' + weakTop.pct + '%</b> (' + weakTop.benar + '/' + weakTop.total + ' benar) • ' + esc(weakTop.elemen)) : '-') + '</div>' +
          '</div>' +
          '<div class="lap-diag-kpi is-ok">' +
            '<div class="lap-diag-kpi-lbl">Indikator Terkuat</div>' +
            '<div class="lap-diag-kpi-title">' + esc(strongTop ? strongTop.topik : '-') + '</div>' +
            '<div class="lap-diag-kpi-sub">' + (strongTop ? ('Ketuntasan <b>' + strongTop.pct + '%</b> (' + strongTop.benar + '/' + strongTop.total + ' benar) • ' + esc(strongTop.elemen)) : '-') + '</div>' +
          '</div>' +
        '</div>' +
        pusmendikSectionHtml +
        '<div class="lap-legend-strip mb-12">' +
          '<span><i class="lap-dot is-bad"></i> &lt;60% Perlu Penguatan / Remedial</span>' +
          '<span><i class="lap-dot is-warn"></i> 60–79% Perlu Latihan Tambahan</span>' +
          '<span><i class="lap-dot is-ok"></i> &ge;80% Sudah Tuntas / Baik</span>' +
        '</div>' +
        '<div class="lap-ind-chart-wrap mb-16" style="height:' + chartH + 'px"><canvas id="lapIndChart"></canvas></div>' +
        '<div class="tbl-wrap"><table class="tbl"><thead><tr><th style="width:44px">No</th><th>Indikator / Subkompetensi</th><th>Elemen Pusmendik</th><th>Mapel</th><th style="width:70px">Butir</th><th style="width:88px">Benar/Total</th><th style="min-width:145px">Ketuntasan</th><th>Status</th><th>Saran Tindak Lanjut</th></tr></thead><tbody>' +
          ana.indikatorList.map(function (it, idx) {
            return '<tr>' +
              '<td>' + (idx + 1) + '</td>' +
              '<td><b>' + esc(it.topik) + '</b></td>' +
              '<td><span class="badge ' + (it.isMapped ? 'badge-info' : 'badge-draft') + '">' + esc(it.elemen) + '</span></td>' +
              '<td><span class="badge badge-draft">' + esc(it.mapel) + '</span></td>' +
              '<td>' + it.soalCount + ' soal</td>' +
              '<td>' + it.benar + ' / ' + it.total + '</td>' +
              '<td>' +
                '<div class="lap-prog-cell">' +
                  '<div class="lap-prog-track"><div class="lap-prog-fill is-' + it.cls + '" style="width:' + Math.min(100, Math.max(0, it.pct)) + '%"></div></div>' +
                  '<strong class="lap-prog-pct is-' + it.cls + '">' + it.pct + '%</strong>' +
                '</div>' +
              '</td>' +
              '<td><span class="badge badge-' + it.cls + '">' + esc(it.status) + '</span></td>' +
              '<td class="text-sm">' + esc(it.saran) + '</td>' +
            '</tr>';
          }).join('') +
        '</tbody></table></div>';

      var indCanvas = document.getElementById('lapIndChart');
      if (window.Chart && indCanvas) {
        var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        var tickCol = isDark ? '#CBD5E1' : '#334155';
        var gridCol = isDark ? 'rgba(148,163,184,0.16)' : 'rgba(148,163,184,0.24)';
        var fullLabels = ana.indikatorList.map(function (x) { return x.topik + ' (' + x.mapel + ')'; });
        var shortLabels = ana.indikatorList.map(function (x) {
          return x.topik.length > 36 ? (x.topik.slice(0, 35) + '…') : x.topik;
        });
        var barColors = ana.indikatorList.map(function (x) {
          return x.cls === 'bad' ? '#DC2626' : (x.cls === 'warn' ? '#D97706' : '#16A34A');
        });
        state.chartInstances.lapInd = new window.Chart(indCanvas, {
          type: 'bar',
          data: {
            labels: shortLabels,
            datasets: [{
              label: 'Persentase Jawaban Benar (%)',
              data: ana.indikatorList.map(function (x) { return x.pct; }),
              backgroundColor: barColors,
              borderRadius: 6,
              maxBarThickness: 24
            }]
          },
          options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { display: false },
              tooltip: {
                callbacks: {
                  title: function (items) {
                    var i = items && items.length ? items[0].dataIndex : -1;
                    return (i >= 0 && fullLabels[i]) ? fullLabels[i] : '';
                  },
                  label: function (ctx) {
                    var it = ana.indikatorList[ctx.dataIndex];
                    return it ? ('Ketuntasan: ' + it.pct + '% (' + it.benar + '/' + it.total + ' benar) — ' + it.status) : '';
                  }
                }
              }
            },
            scales: {
              x: {
                beginAtZero: true,
                max: 100,
                ticks: { color: tickCol, callback: function (v) { return v + '%'; } },
                grid: { color: gridCol }
              },
              y: {
                ticks: { color: tickCol, font: { size: 11.5, weight: '600' } },
                grid: { display: false }
              }
            }
          }
        });
      }
    }

    function renderButirPanel(ana) {
      var host = document.getElementById('lapPanelButir');
      if (!host) return;
      if (!ana.butirList.length) {
        host.innerHTML = '<div class="empty-state"><p>Belum ada data butir soal untuk dianalisis sesuai filter saat ini.</p></div>';
        return;
      }
      host.innerHTML =
        '<div class="text-sm text-muted mb-12">Diurutkan dari <b>butir soal yang paling banyak dijawab salah</b> di posisi teratas. Gunakan kolom <b>Kesalahan Terbanyak</b> untuk membahas jebakan jawaban bersama siswa di kelas.</div>' +
        '<div class="tbl-wrap"><table class="tbl"><thead><tr><th style="width:44px">No</th><th style="width:86px">Butir</th><th>Indikator &amp; Elemen Pusmendik</th><th>Paket Ujian</th><th style="width:82px">Benar/Salah</th><th style="min-width:140px">% Benar</th><th>Kesukaran</th><th>Kunci</th><th>Kesalahan Terbanyak</th></tr></thead><tbody>' +
          ana.butirList.map(function (b, idx) {
            return '<tr>' +
              '<td>' + (idx + 1) + '</td>' +
              '<td><b>No. ' + esc(b.no_soal || '-') + '</b><div class="text-xs text-muted"><code>' + esc(b.id_soal) + '</code></div></td>' +
              '<td><div><b>' + esc(b.topik_kd) + '</b></div><div class="text-xs text-muted">' + esc(b.elemen || '-') + '</div></td>' +
              '<td class="text-sm">' + esc(b.nama_paket) + '</td>' +
              '<td>' + b.benar + ' / ' + b.salah + '</td>' +
              '<td>' +
                '<div class="lap-prog-cell">' +
                  '<div class="lap-prog-track"><div class="lap-prog-fill is-' + b.cls + '" style="width:' + Math.min(100, Math.max(0, b.pct)) + '%"></div></div>' +
                  '<strong class="lap-prog-pct is-' + b.cls + '">' + b.pct + '%</strong>' +
                '</div>' +
              '</td>' +
              '<td><span class="badge badge-' + b.cls + '">' + esc(b.level) + '</span></td>' +
              '<td><code>' + esc(b.kunci) + '</code></td>' +
              '<td class="text-sm">' + esc(b.topDistractor) + '</td>' +
            '</tr>';
          }).join('') +
        '</tbody></table></div>';
    }

    function drawLap() {
      destroyLapCharts();
      var idSek = document.getElementById('lapSekSel') ? document.getElementById('lapSekSel').value : '';
      var idP = document.getElementById('lapPaketSel').value;
      var sortMode = (document.getElementById('lapSortSel') || {}).value || 'terbaru';
      state.lapSort = sortMode;
      var q = document.getElementById('lapSearch').value.toLowerCase();
      filtered = hasil.filter(function (r) {
        if (idSek && String(r.id_sekolah || '') !== idSek) return false;
        if (idP && r.id_paket !== idP) return false;
        if (q && (String(r.nama_siswa) + ' ' + String(r.kelas_rombel) + ' ' + String(r.nama_sekolah || '')).toLowerCase().indexOf(q) === -1) return false;
        return true;
      }).slice();

      filtered.sort(function (a, b) {
        var sa = Number(a.skor_akhir || 0);
        var sb = Number(b.skor_akhir || 0);
        if (sortMode === 'nilai_desc') {
          if (sb !== sa) return sb - sa;
          var da = Number(a.durasi_detik || 0) || 999999;
          var db = Number(b.durasi_detik || 0) || 999999;
          if (da !== db) return da - db;
          return String(a.nama_siswa || '').localeCompare(String(b.nama_siswa || ''), 'id');
        }
        if (sortMode === 'nilai_asc') {
          if (sa !== sb) return sa - sb;
          return String(a.nama_siswa || '').localeCompare(String(b.nama_siswa || ''), 'id');
        }
        if (sortMode === 'nama_asc') {
          var cmpN = String(a.nama_siswa || '').localeCompare(String(b.nama_siswa || ''), 'id');
          return cmpN !== 0 ? cmpN : (sb - sa);
        }
        return parseSubTs(b.waktu_submit) - parseSubTs(a.waktu_submit);
      });

      currentAnalysis = buildTkaDiagnosticAnalysis(filtered);

      var weakBadge = document.getElementById('lapWeakBadge');
      if (weakBadge) {
        if (currentAnalysis.weakCount > 0) {
          weakBadge.textContent = String(currentAnalysis.weakCount);
          weakBadge.style.display = 'inline-flex';
        } else {
          weakBadge.style.display = 'none';
        }
      }

      var activeTab = (state.subTab && state.subTab.laporan) || 'nilai';
      var pNilai = document.getElementById('lapPanelNilai');
      var pInd = document.getElementById('lapPanelIndikator');
      var pButir = document.getElementById('lapPanelButir');
      if (pNilai) pNilai.style.display = activeTab === 'nilai' ? 'block' : 'none';
      if (pInd) pInd.style.display = activeTab === 'indikator' ? 'block' : 'none';
      if (pButir) pButir.style.display = activeTab === 'butir' ? 'block' : 'none';

      var sortEl = document.getElementById('lapSortSel');
      if (sortEl) sortEl.style.display = activeTab === 'nilai' ? '' : 'none';

      if (activeTab === 'nilai') {
        var isRankDesc = sortMode === 'nilai_desc';
        var showSekCol = isSuper && !idSek;
        var tblWrap = document.getElementById('lapTableWrap');
        tblWrap.innerHTML = filtered.length
          ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th style="width:52px">' + (isRankDesc ? 'Rank' : 'No') + '</th><th>Nama Siswa</th>' + (showSekCol ? '<th>Sekolah</th>' : '') + '<th>Kelas</th><th>Paket Ujian</th><th>Mapel</th><th>Percobaan</th><th>Skor</th><th>Benar/Salah</th><th>Mulai – Selesai</th><th>Durasi</th><th style="width:82px">Rincian</th></tr></thead><tbody>' +
            filtered.map(function (r, idx) {
              var noCell = isRankDesc
                ? '<span class="badge ' + (idx === 0 ? 'badge-ok' : (idx < 3 ? 'badge-info' : 'badge-draft')) + '">#' + (idx + 1) + '</span>'
                : String(idx + 1);
              var hasDet = Array.isArray(r.detail_butir) && r.detail_butir.length > 0;
              return '<tr><td>' + noCell + '</td><td><b>' + esc(r.nama_siswa) + '</b></td>' + (showSekCol ? '<td><span class="badge badge-draft">' + esc(r.nama_sekolah || '-') + '</span></td>' : '') + '<td>' + esc(r.kelas_rombel || '-') + '</td><td>' + esc(r.nama_paket) + '</td><td>' + esc(r.mapel) + '</td><td><span class="badge badge-info">#' + esc(r.percobaan_ke || 1) + '</span></td><td><b>' + esc(r.skor_akhir) + '</b></td><td>' + r.jumlah_benar + ' / ' + r.jumlah_salah + '</td><td>' + esc(fmtShortTime(r.waktu_mulai)) + ' &rarr; ' + esc(fmtShortTime(r.waktu_submit)) + '</td><td>' + esc(fmtDurSec(r.durasi_detik)) + '</td>' +
                '<td><button type="button" class="btn btn-sm" data-lap-detail="' + idx + '"' + (hasDet ? '' : ' disabled title="Rincian butir belum tersedia"') + '>Detail</button></td></tr>';
            }).join('') + '</tbody></table></div>'
          : '<div class="empty-state"><p>Belum ada hasil ujian sesuai filter.</p></div>';

        tblWrap.querySelectorAll('[data-lap-detail]').forEach(function (btn) {
          btn.onclick = function () {
            var rIdx = Number(btn.getAttribute('data-lap-detail'));
            if (!isNaN(rIdx) && filtered[rIdx]) openStudentWorkDetailModal(filtered[rIdx]);
          };
        });

        var lapChartWrap = document.getElementById('lapChartWrap');
        if (lapChartWrap) lapChartWrap.style.display = filtered.length ? 'block' : 'none';
        if (window.Chart && filtered.length) {
          var isDarkLap = document.documentElement.getAttribute('data-theme') === 'dark';
          var tickColLap = isDarkLap ? '#CBD5E1' : '#334155';
          var gridColLap = isDarkLap ? 'rgba(148,163,184,0.16)' : 'rgba(148,163,184,0.24)';
          var chartLbl = sortMode === 'nilai_desc'
            ? 'Skor TKA (Tertinggi → Terendah)'
            : (sortMode === 'nilai_asc'
              ? 'Skor TKA (Terendah → Tertinggi)'
              : (sortMode === 'nama_asc' ? 'Skor TKA (Nama A → Z)' : 'Skor TKA (Terbaru Selesai)'));
          state.chartInstances.lap = new window.Chart(document.getElementById('lapChart'), {
            type: 'bar',
            data: {
              labels: filtered.slice(0, 15).map(function (x) { return x.nama_siswa; }),
              datasets: [{ label: chartLbl, data: filtered.slice(0, 15).map(function (x) { return x.skor_akhir; }), backgroundColor: sortMode === 'nilai_asc' ? '#F59E0B' : '#2563EB', borderRadius: 6 }]
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { labels: { color: tickColLap } } },
              scales: {
                x: { ticks: { color: tickColLap }, grid: { display: false } },
                y: { beginAtZero: true, max: 100, ticks: { color: tickColLap }, grid: { color: gridColLap } }
              }
            }
          });
        }
      } else if (activeTab === 'indikator') {
        renderIndikatorPanel(currentAnalysis);
      } else {
        renderButirPanel(currentAnalysis);
      }
      refreshIcons();
    }

    c.querySelectorAll('[data-lap-tab]').forEach(function (tabBtn) {
      tabBtn.onclick = function () {
        var nextTab = tabBtn.getAttribute('data-lap-tab') || 'nilai';
        state.subTab.laporan = nextTab;
        c.querySelectorAll('[data-lap-tab]').forEach(function (b) {
          b.classList.toggle('active', b === tabBtn);
        });
        drawLap();
      };
    });

    if (document.getElementById('lapSekSel')) document.getElementById('lapSekSel').onchange = drawLap;
    document.getElementById('lapPaketSel').onchange = drawLap;
    document.getElementById('lapSortSel').onchange = drawLap;
    document.getElementById('lapSearch').oninput = drawLap;
    document.getElementById('btnLapXls').onclick = function () { ReportExporter.exportTkaResultsExcel(filtered, pdfSchoolLabel, currentAnalysis); };
    document.getElementById('btnLapPdf').onclick = function () { ReportExporter.exportTkaResultsPdf(filtered, pdfSchoolLabel); };
    document.getElementById('btnLapAnaPdf').onclick = function () {
      if (!currentAnalysis.indikatorList.length) {
        toast('Belum ada data rincian butir soal untuk diekspor.', 'warn');
        return;
      }
      var selPkt = document.getElementById('lapPaketSel');
      var pktLbl = (selPkt && selPkt.value && selPkt.selectedOptions && selPkt.selectedOptions[0])
        ? selPkt.selectedOptions[0].textContent
        : '';
      ReportExporter.exportTkaAnalysisPdf(currentAnalysis, {
        schoolName: pdfSchoolLabel,
        paketLabel: pktLbl
      });
    };
    drawLap();
  }

  // ============================================
  // HALAMAN 9: PENGATURAN SISTEM & BRANDING (A–G + MIGRASI)
  // ============================================
  var BRAND_DEFAULTS = {
    nama_aplikasi: 'CBT TKA SD 2027',
    nama_website: 'Portal Evaluasi & Survei SD',
    deskripsi_aplikasi: 'Computer Based Test Tes Kemampuan Akademik & Survei Lingkungan Belajar Sekolah Dasar',
    identitas_sekolah: 'SD Negeri Nusantara 01',
    warna_utama: '#0F275C',
    warna_aksen: '#2563EB',
    mode_tampilan: 'light',
    teks_footer: '© 2027 CBT TKA SD • Sistem Evaluasi Digital Sekolah Dasar'
  };

  var BRAND_PRESETS = [
    { id: 'ruang-adyna', label: 'RUANG ADYNA', primary: '#0F275C', accent: '#2563EB' },
    { id: 'indigo-edu', label: 'Indigo Akademik', primary: '#1E1B4B', accent: '#4F46E5' },
    { id: 'emerald-sch', label: 'Emerald Hijau', primary: '#064E3B', accent: '#059669' },
    { id: 'slate-pro', label: 'Slate Modern', primary: '#0F172A', accent: '#0284C7' },
    { id: 'crimson-bold', label: 'Crimson Tegas', primary: '#7F1D1D', accent: '#DC2626' },
    { id: 'teal-calm', label: 'Teal Tenang', primary: '#134E4A', accent: '#0D9488' }
  ];

  var BRAND_ASSET_KEYS = ['logo_aplikasi_url', 'logo_sekolah_url', 'favicon_url'];

  var BRAND_ASSET_SPECS = {
    logo_aplikasi_url: {
      label: 'Logo Aplikasi',
      hint: 'Muncul di sidebar kiri & halaman login.',
      accept: '.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp',
      mimes: ['image/png', 'image/jpeg', 'image/webp'],
      exts: ['.png', '.jpg', '.jpeg', '.webp'],
      maxBytes: 2 * 1024 * 1024,
      maxLabel: '2 MB',
      formatLabel: 'PNG, JPG, WEBP',
      recLabel: 'Rekomendasi 1:1 / transparan'
    },
    logo_sekolah_url: {
      label: 'Logo Sekolah',
      hint: 'Muncul pada kop laporan & pratinjau sekolah.',
      accept: '.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp',
      mimes: ['image/png', 'image/jpeg', 'image/webp'],
      exts: ['.png', '.jpg', '.jpeg', '.webp'],
      maxBytes: 2 * 1024 * 1024,
      maxLabel: '2 MB',
      formatLabel: 'PNG, JPG, WEBP',
      recLabel: 'Rekomendasi PNG transparan'
    },
    favicon_url: {
      label: 'Favicon Browser',
      hint: 'Ikon tab browser saat portal dibuka.',
      accept: '.png,.ico,.webp,image/png,image/x-icon,image/vnd.microsoft.icon,image/webp',
      mimes: ['image/png', 'image/x-icon', 'image/vnd.microsoft.icon', 'image/webp'],
      exts: ['.png', '.ico', '.webp'],
      maxBytes: 512 * 1024,
      maxLabel: '512 KB',
      formatLabel: 'PNG, ICO, WEBP',
      recLabel: 'Rekomendasi PNG 64×64 / 128×128 px'
    }
  };

  function normalizeHexStrict(val) {
    var raw = String(val === undefined || val === null ? '' : val).trim();
    if (!raw) return '';
    if (raw.charAt(0) !== '#') raw = '#' + raw;
    if (/^#[0-9A-Fa-f]{6}$/.test(raw)) return raw.toUpperCase();
    return '';
  }

  function expandHexOnBlur(val) {
    var raw = String(val === undefined || val === null ? '' : val).trim();
    if (!raw) return '';
    if (raw.charAt(0) !== '#') raw = '#' + raw;
    if (/^#[0-9A-Fa-f]{3}$/.test(raw)) {
      return ('#' + raw[1] + raw[1] + raw[2] + raw[2] + raw[3] + raw[3]).toUpperCase();
    }
    return /^#[0-9A-Fa-f]{6}$/.test(raw) ? raw.toUpperCase() : '';
  }

  function fmtAssetBytes(bytes) {
    var b = Number(bytes || 0);
    if (b < 1024) return b + ' B';
    if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
    return (b / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function readAndValidateBrandingFile(key, file) {
    var spec = BRAND_ASSET_SPECS[key];
    return new Promise(function (resolve, reject) {
      if (!spec || !file) { reject(new Error('Berkas tidak ditemukan.')); return; }
      var nameLow = String(file.name || '').toLowerCase();
      var extOk = spec.exts.some(function (ext) { return nameLow.slice(-ext.length) === ext; });
      var mimeOk = file.type ? spec.mimes.indexOf(file.type.toLowerCase()) > -1 : false;
      if (!extOk && !mimeOk) {
        reject(new Error('Format tidak didukung. Gunakan file ' + spec.formatLabel + '.'));
        return;
      }
      if (file.size <= 0) {
        reject(new Error('File kosong atau rusak.'));
        return;
      }
      if (file.size > spec.maxBytes) {
        reject(new Error('Ukuran file ' + fmtAssetBytes(file.size) + ' melebihi batas maksimal ' + spec.maxLabel + '.'));
        return;
      }
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('Gagal membaca file dari perangkat.')); };
      reader.onload = function () {
        var dataUrl = String(reader.result || '');
        var img = new Image();
        img.onerror = function () { reject(new Error('File gambar tidak dapat dirender atau rusak.')); };
        img.onload = function () {
          if (!img.width || !img.height) {
            reject(new Error('Dimensi gambar tidak valid (0 px).'));
            return;
          }
          resolve({
            dataUrl: dataUrl,
            fileName: file.name,
            fileSize: file.size,
            mimeType: file.type || (nameLow.slice(-4) === '.ico' ? 'image/x-icon' : 'image/png'),
            width: img.width,
            height: img.height
          });
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  function createBrandDraftFromSaved() {
    var s = getSettings();
    var form = {
      nama_aplikasi: s.nama_aplikasi !== undefined ? String(s.nama_aplikasi) : BRAND_DEFAULTS.nama_aplikasi,
      nama_website: s.nama_website !== undefined ? String(s.nama_website) : BRAND_DEFAULTS.nama_website,
      identitas_sekolah: s.identitas_sekolah !== undefined ? String(s.identitas_sekolah) : BRAND_DEFAULTS.identitas_sekolah,
      teks_footer: s.teks_footer !== undefined ? String(s.teks_footer) : BRAND_DEFAULTS.teks_footer,
      deskripsi_aplikasi: s.deskripsi_aplikasi !== undefined ? String(s.deskripsi_aplikasi) : BRAND_DEFAULTS.deskripsi_aplikasi,
      warna_utama: normalizeHexStrict(s.warna_utama) || BRAND_DEFAULTS.warna_utama,
      warna_aksen: normalizeHexStrict(s.warna_aksen) || BRAND_DEFAULTS.warna_aksen,
      mode_tampilan: s.mode_tampilan === 'dark' ? 'dark' : 'light'
    };
    var assets = {};
    var baselineAssets = {};
    BRAND_ASSET_KEYS.forEach(function (k) {
      var u = String(s[k] || '').trim();
      baselineAssets[k] = u;
      assets[k] = {
        action: 'keep',
        savedUrl: u,
        previewUrl: u,
        fileName: '',
        fileSize: 0,
        width: 0,
        height: 0,
        mimeType: '',
        base64: '',
        error: '',
        uploadError: ''
      };
    });
    return {
      baseline: {
        form: Object.assign({}, form),
        assets: baselineAssets
      },
      form: Object.assign({}, form),
      assets: assets,
      previewTheme: form.mode_tampilan,
      hexInvalid: { warna_utama: false, warna_aksen: false },
      saveSteps: [],
      failedItems: [],
      isSaving: false,
      dirty: false
    };
  }

  function computeBrandDraftDirty(d) {
    if (!d) return false;
    var textChanged = Object.keys(d.baseline.form).some(function (k) {
      return String(d.form[k] || '') !== String(d.baseline.form[k] || '');
    });
    var assetChanged = BRAND_ASSET_KEYS.some(function (k) {
      return d.assets[k] && (d.assets[k].action === 'upload' || d.assets[k].action === 'delete');
    });
    d.dirty = textChanged || assetChanged;
    return d.dirty;
  }

  function renderPengaturanModule(c) {
    closeActiveUsrMenu();
    var tabs = [
      { id: 'branding', label: 'A. Identitas & Branding', icon: 'palette' },
      { id: 'akun', label: 'B. Akun & Keamanan', icon: 'shield-check' },
      { id: 'akademik', label: 'C. Data Akademik', icon: 'graduation-cap' },
      { id: 'defaults', label: 'D. Default Ujian & Survei', icon: 'sliders-horizontal' },
      { id: 'pengumuman', label: 'E. Pengumuman', icon: 'megaphone' },
      { id: 'backup', label: 'F. Backup & Pemulihan', icon: 'database-backup' },
      { id: 'sistem', label: 'G. Info Sistem & Migrasi', icon: 'activity' }
    ];
    c.innerHTML =
      '<div class="settings-shell">' +
        '<div class="settings-header-card">' +
          '<div class="settings-header-main">' +
            '<div class="settings-header-ico"><i data-lucide="sliders-horizontal"></i></div>' +
            '<div>' +
              '<h2>Pengaturan Sistem &amp; Branding</h2>' +
              '<p>Kelola identitas visual portal, hak akses akun, data akademik, pengumuman, pencadangan, serta pemeliharaan sistem.</p>' +
            '</div>' +
          '</div>' +
          '<span class="badge badge-info">Administrasi Terpusat</span>' +
        '</div>' +
        '<div class="tabs settings-tabs" role="tablist" aria-label="Kategori Pengaturan">' +
          tabs.map(function (t) {
            var isAct = state.subTab.pengaturan === t.id;
            return '<button type="button" role="tab" aria-selected="' + (isAct ? 'true' : 'false') + '" class="tab-btn ' + (isAct ? 'active' : '') + '" data-ptab="' + t.id + '">' +
              '<i data-lucide="' + t.icon + '" aria-hidden="true"></i>' +
              '<span>' + esc(t.label) + '</span>' +
            '</button>';
          }).join('') +
        '</div>' +
        '<div id="pengaturanBody"></div>' +
      '</div>';

    var tabsWrap = c.querySelector('.settings-tabs');
    var activeTabEl = tabsWrap && tabsWrap.querySelector('.tab-btn.active');
    if (tabsWrap && activeTabEl && tabsWrap.scrollWidth > tabsWrap.clientWidth) {
      tabsWrap.scrollLeft = Math.max(0, activeTabEl.offsetLeft - 16);
    }

    c.querySelectorAll('[data-ptab]').forEach(function (b) {
      b.onclick = function () {
        var nextTab = b.getAttribute('data-ptab');
        if (nextTab === state.subTab.pengaturan) return;
        if (state.subTab.pengaturan === 'branding' && !confirmLeaveUnsaved()) return;
        state.subTab.pengaturan = nextTab;
        renderPengaturanModule(c);
        refreshIcons();
      };
    });

    var body = document.getElementById('pengaturanBody');
    var cur = state.subTab.pengaturan;
    if (cur === 'branding') renderSetBranding(body);
    else if (cur === 'akun') renderSetAkun(body);
    else if (cur === 'akademik') renderSetAkademik(body);
    else if (cur === 'defaults') renderSetDefaults(body);
    else if (cur === 'pengumuman') renderSetPengumuman(body);
    else if (cur === 'backup') renderSetBackup(body);
    else if (cur === 'sistem') renderSetSistem(body);
    refreshIcons();
  }

  function renderSetBranding(body) {
    if (!state.brandDraft) {
      state.brandDraft = createBrandDraftFromSaved();
    }
    var d = state.brandDraft;
    computeBrandDraftDirty(d);

    function renderAssetCardHtml(key) {
      var spec = BRAND_ASSET_SPECS[key];
      var a = d.assets[key];
      var statusBadge = a.action === 'upload'
        ? '<span class="badge badge-info">Baru (Draft)</span>'
        : (a.action === 'delete'
          ? '<span class="badge badge-warn">Akan Dihapus</span>'
          : (a.savedUrl ? '<span class="badge badge-ok">Tersimpan</span>' : '<span class="badge badge-draft">Kosong</span>'));

      var imgUrl = (a.action === 'delete') ? '' : a.previewUrl;
      var boxCls = 'asset-drop-card' +
        (imgUrl ? ' has-file' : '') +
        (a.action === 'delete' ? ' is-delete-pending' : '');

      var metaHtml = a.action === 'upload'
        ? '<div class="asset-meta-line" title="' + esc(a.fileName) + '">📄 ' + esc(a.fileName) + ' • ' + fmtAssetBytes(a.fileSize) + (a.width ? (' • ' + a.width + '×' + a.height + 'px') : '') + '</div>'
        : (a.action === 'delete'
          ? '<div class="asset-meta-line">Menunggu simpan untuk menghapus aset lama.</div>'
          : (a.savedUrl
            ? '<div class="asset-meta-line">✓ Aktif tersimpan di Google Drive</div>'
            : '<div class="asset-spec-note">Format: <b>' + esc(spec.formatLabel) + '</b> • Maks. <b>' + esc(spec.maxLabel) + '</b><br>' + esc(spec.recLabel) + '</div>'));

      var errMsg = a.error || a.uploadError || '';

      return '<div class="' + boxCls + '" data-asset-card="' + key + '">' +
        '<div class="asset-card-top">' +
          '<div><strong>' + esc(spec.label) + '</strong><div class="field-hint">' + esc(spec.hint) + '</div></div>' +
          statusBadge +
        '</div>' +
        '<div class="asset-preview-box ' + (key === 'favicon_url' ? 'is-favicon' : '') + '">' +
          (imgUrl
            ? '<img src="' + esc(imgUrl) + '" alt="Pratinjau ' + esc(spec.label) + '">'
            : '<div class="asset-empty-ph"><i data-lucide="' + (key === 'favicon_url' ? 'globe' : 'image') + '"></i><span>' + (a.action === 'delete' ? 'Aset ditandai untuk dihapus' : 'Belum diunggah') + '</span></div>') +
        '</div>' +
        metaHtml +
        (errMsg ? '<div class="field-err" role="alert">⚠ ' + esc(errMsg) + '</div>' : '') +
        (a.savedUrl && a.action !== 'upload' && a.action !== 'delete'
          ? '<div class="asset-spec-note">Format: ' + esc(spec.formatLabel) + ' • Maks. ' + esc(spec.maxLabel) + '</div>'
          : '') +
        '<div class="asset-actions">' +
          '<input type="file" accept="' + esc(spec.accept) + '" data-up-asset="' + key + '" id="inpAsset_' + key + '" hidden>' +
          '<button type="button" class="btn btn-sm ' + (imgUrl ? '' : 'btn-navy') + '" data-pick-asset="' + key + '"' + (d.isSaving ? ' disabled' : '') + '>' +
            '<i data-lucide="upload"></i> ' + (imgUrl || a.action === 'delete' ? 'Ganti' : 'Pilih File') +
          '</button>' +
          (a.action === 'delete'
            ? '<button type="button" class="btn btn-sm" data-undo-del-asset="' + key + '"' + (d.isSaving ? ' disabled' : '') + '>Batal Hapus</button>'
            : ((a.action === 'upload' || a.savedUrl)
              ? '<button type="button" class="btn btn-danger btn-sm" data-del-asset="' + key + '"' + (d.isSaving ? ' disabled' : '') + '>Hapus</button>'
              : '')) +
        '</div>' +
      '</div>';
    }

    function bindAssetCardEvents() {
      var gridEl = document.getElementById('brandAssetGrid');
      if (!gridEl) return;

      gridEl.querySelectorAll('[data-pick-asset]').forEach(function (btn) {
        btn.onclick = function () {
          var k = btn.getAttribute('data-pick-asset');
          var inp = document.getElementById('inpAsset_' + k);
          if (inp) inp.click();
        };
      });

      gridEl.querySelectorAll('[data-up-asset]').forEach(function (inp) {
        inp.onchange = function (ev) {
          var file = ev.target.files && ev.target.files[0];
          inp.value = '';
          if (file) handlePickedAssetFile(inp.getAttribute('data-up-asset'), file);
        };
      });

      gridEl.querySelectorAll('[data-del-asset]').forEach(function (btn) {
        btn.onclick = function () {
          var k = btn.getAttribute('data-del-asset');
          var a = d.assets[k];
          if (!a) return;
          a.error = '';
          a.uploadError = '';
          if (a.action === 'upload' && !a.savedUrl) {
            a.action = 'keep';
            a.previewUrl = '';
            a.fileName = '';
            a.fileSize = 0;
            a.width = 0;
            a.height = 0;
            a.mimeType = '';
            a.base64 = '';
          } else if (a.action === 'upload' && a.savedUrl) {
            // Mengganti draft baru -> kembalikan dulu ke URL tersimpan atau tandai hapus jika ingin menghapus logo lama
            a.action = 'delete';
            a.previewUrl = '';
            a.fileName = '';
            a.fileSize = 0;
            a.width = 0;
            a.height = 0;
            a.mimeType = '';
            a.base64 = '';
          } else {
            a.action = 'delete';
            a.previewUrl = '';
          }
          computeBrandDraftDirty(d);
          renderAssetCardsDom();
          updateLivePreviewDom();
          updateStickySaveBarDom();
        };
      });

      gridEl.querySelectorAll('[data-undo-del-asset]').forEach(function (btn) {
        btn.onclick = function () {
          var k = btn.getAttribute('data-undo-del-asset');
          var a = d.assets[k];
          if (!a) return;
          a.action = 'keep';
          a.previewUrl = a.savedUrl;
          a.error = '';
          a.uploadError = '';
          computeBrandDraftDirty(d);
          renderAssetCardsDom();
          updateLivePreviewDom();
          updateStickySaveBarDom();
        };
      });

      gridEl.querySelectorAll('[data-asset-card]').forEach(function (cardEl) {
        var key = cardEl.getAttribute('data-asset-card');
        cardEl.ondragover = function (ev) {
          ev.preventDefault();
          cardEl.classList.add('is-dragover');
        };
        cardEl.ondragleave = function () { cardEl.classList.remove('is-dragover'); };
        cardEl.ondrop = function (ev) {
          ev.preventDefault();
          cardEl.classList.remove('is-dragover');
          var f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
          if (f) handlePickedAssetFile(key, f);
        };
      });
    }

    async function handlePickedAssetFile(key, file) {
      var a = d.assets[key];
      if (!a || d.isSaving) return;
      a.error = '';
      a.uploadError = '';
      try {
        var parsed = await readAndValidateBrandingFile(key, file);
        a.action = 'upload';
        a.previewUrl = parsed.dataUrl;
        a.base64 = parsed.dataUrl;
        a.fileName = parsed.fileName;
        a.fileSize = parsed.fileSize;
        a.mimeType = parsed.mimeType;
        a.width = parsed.width;
        a.height = parsed.height;
        toast(BRAND_ASSET_SPECS[key].label + ' dimuat ke Live Preview (klik Simpan Perubahan untuk mengunggah).', 'info');
      } catch (err) {
        a.error = (err && err.message) || 'File tidak valid.';
        toast(a.error, 'err');
      }
      computeBrandDraftDirty(d);
      renderAssetCardsDom();
      updateLivePreviewDom();
      updateStickySaveBarDom();
    }

    function renderAssetCardsDom() {
      var gridEl = document.getElementById('brandAssetGrid');
      if (!gridEl) return;
      gridEl.innerHTML = BRAND_ASSET_KEYS.map(renderAssetCardHtml).join('');
      bindAssetCardEvents();
      refreshIcons();
    }

    function updatePresetActiveDom() {
      var pHex = normalizeHexStrict(d.form.warna_utama);
      var aHex = normalizeHexStrict(d.form.warna_aksen);
      body.querySelectorAll('[data-brand-preset]').forEach(function (btn) {
        var isMatch = (btn.getAttribute('data-p-pri') === pHex && btn.getAttribute('data-p-acc') === aHex);
        btn.classList.toggle('active', isMatch);
      });
    }

    function updateLivePreviewDom() {
      var stage = document.getElementById('brandPreviewStage');
      if (!stage) return;
      var pri = normalizeHexStrict(d.form.warna_utama) || BRAND_DEFAULTS.warna_utama;
      var acc = normalizeHexStrict(d.form.warna_aksen) || BRAND_DEFAULTS.warna_aksen;
      stage.style.setProperty('--pv-primary', pri);
      stage.style.setProperty('--pv-accent', acc);
      stage.setAttribute('data-pv-theme', d.previewTheme === 'dark' ? 'dark' : 'light');

      var appName = String(d.form.nama_aplikasi || '').trim() || BRAND_DEFAULTS.nama_aplikasi;
      var webName = String(d.form.nama_website || '').trim() || BRAND_DEFAULTS.nama_website;
      var schName = String(d.form.identitas_sekolah || '').trim() || BRAND_DEFAULTS.identitas_sekolah;
      var descTxt = String(d.form.deskripsi_aplikasi || '').trim() || BRAND_DEFAULTS.deskripsi_aplikasi;
      var footTxt = String(d.form.teks_footer || '').trim() || BRAND_DEFAULTS.teks_footer;

      var appLogo = (d.assets.logo_aplikasi_url && d.assets.logo_aplikasi_url.action !== 'delete') ? d.assets.logo_aplikasi_url.previewUrl : '';
      var schLogo = (d.assets.logo_sekolah_url && d.assets.logo_sekolah_url.action !== 'delete') ? d.assets.logo_sekolah_url.previewUrl : '';
      var favLogo = (d.assets.favicon_url && d.assets.favicon_url.action !== 'delete') ? d.assets.favicon_url.previewUrl : '';

      var elTabTitle = document.getElementById('pvTabTitle');
      if (elTabTitle) {
        elTabTitle.textContent = appName + ' — ' + webName;
        elTabTitle.title = appName + ' — ' + webName;
      }
      var elTabFav = document.getElementById('pvTabFav');
      if (elTabFav) elTabFav.innerHTML = favLogo ? '<img src="' + esc(favLogo) + '" alt="Favicon">' : esc(appName.charAt(0).toUpperCase() || 'T');

      var elSbLogo = document.getElementById('pvSbLogo');
      if (elSbLogo) elSbLogo.innerHTML = appLogo ? '<img src="' + esc(appLogo) + '" alt="Logo Aplikasi">' : 'TKA';
      var elSbApp = document.getElementById('pvSbApp');
      if (elSbApp) elSbApp.textContent = appName;
      var elSbSch = document.getElementById('pvSbSch');
      if (elSbSch) elSbSch.textContent = schName;

      var elTbCrumb = document.getElementById('pvTbCrumb');
      if (elTbCrumb) elTbCrumb.textContent = webName + ' • ' + schName;
      var elTbSch = document.getElementById('pvTbSch');
      if (elTbSch) {
        elTbSch.textContent = schName;
        elTbSch.title = schName;
      }
      var elSchBadge = document.getElementById('pvSchBadge');
      if (elSchBadge) elSchBadge.innerHTML = schLogo ? '<img src="' + esc(schLogo) + '" alt="Logo Sekolah">' : 'SD';

      var elPortalTag = document.getElementById('pvPortalTag');
      if (elPortalTag) elPortalTag.textContent = webName;
      var elCardTitle = document.getElementById('pvCardTitle');
      if (elCardTitle) elCardTitle.textContent = appName;
      var elCardDesc = document.getElementById('pvCardDesc');
      if (elCardDesc) elCardDesc.textContent = descTxt;
      var elFoot = document.getElementById('pvFootTxt');
      if (elFoot) {
        elFoot.textContent = footTxt;
        elFoot.title = footTxt;
      }

      var isDirtyNow = computeBrandDraftDirty(d);
      var noticeBox = document.getElementById('pvTempNotice');
      var stateBadge = document.getElementById('pvStateBadge');
      var tempText = document.getElementById('pvTempText');
      if (noticeBox) noticeBox.classList.toggle('is-dirty', isDirtyNow);
      if (stateBadge) {
        stateBadge.className = 'badge ' + (isDirtyNow ? 'badge-warn' : 'badge-info');
        stateBadge.textContent = isDirtyNow ? 'Pratinjau Sementara (Belum Disimpan)' : 'Pratinjau Sementara';
      }
      if (tempText) {
        tempText.innerHTML = isDirtyNow
          ? 'Perubahan ini masih sementara dan <b>belum diterapkan permanen</b> sebelum menekan <b>Simpan Perubahan</b>.'
          : 'Panel ini hanya pratinjau sementara dan tidak mengubah aplikasi secara permanen sebelum Anda menekan <b>Simpan Perubahan</b>.';
      }

      body.querySelectorAll('[data-pv-mode-btn]').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-pv-mode-btn') === d.previewTheme);
      });
    }

    function renderSaveProgressDom() {
      var box = document.getElementById('brandSaveStatusPanel');
      if (!box) return;
      var steps = d.saveSteps || [];
      if (!steps.length && !(d.failedItems && d.failedItems.length)) {
        box.innerHTML = '';
        return;
      }
      var hasFail = d.failedItems && d.failedItems.length > 0;
      box.innerHTML =
        '<div class="save-steps-box">' +
          '<div class="row between" style="gap:8px;flex-wrap:wrap">' +
            '<strong style="font-size:13px">' + (d.isSaving ? 'Sedang Menyimpan Perubahan...' : (hasFail ? 'Sebagian Proses Memerlukan Perhatian' : 'Status Penyimpanan')) + '</strong>' +
            (hasFail && !d.isSaving ? '<button type="button" class="btn btn-primary btn-sm" id="btnRetryFailedBrand"><i data-lucide="rotate-ccw"></i> Coba Ulang Bagian Gagal</button>' : '') +
          '</div>' +
          steps.map(function (st) {
            var badgeCls = st.status === 'success' ? 'badge-ok' : (st.status === 'error' ? 'badge-bad' : (st.status === 'running' ? 'badge-info' : 'badge-draft'));
            var badgeTxt = st.status === 'success' ? 'Berhasil' : (st.status === 'error' ? 'Gagal' : (st.status === 'running' ? 'Memproses...' : 'Menunggu'));
            return '<div class="save-step-row">' +
              '<span>' + esc(st.label) + (st.message && st.status === 'error' ? (' — <span class="field-err">' + esc(st.message) + '</span>') : '') + '</span>' +
              '<span class="badge ' + badgeCls + '">' + badgeTxt + '</span>' +
            '</div>';
          }).join('') +
        '</div>';

      var retryBtn = document.getElementById('btnRetryFailedBrand');
      if (retryBtn) {
        retryBtn.onclick = function () { executeBrandSave(true); };
      }
      refreshIcons();
    }

    function updateStickySaveBarDom() {
      computeBrandDraftDirty(d);
      updatePresetActiveDom();
      var bar = document.getElementById('brandStickyBarWrap');
      if (!bar) return;

      var hasFail = d.failedItems && d.failedItems.length > 0;
      var changedCount = Object.keys(d.baseline.form).filter(function (k) {
        return String(d.form[k] || '') !== String(d.baseline.form[k] || '');
      }).length + BRAND_ASSET_KEYS.filter(function (k) {
        return d.assets[k] && (d.assets[k].action === 'upload' || d.assets[k].action === 'delete');
      }).length;

      var shouldShow = d.dirty || d.isSaving || hasFail;
      if (!shouldShow) {
        bar.innerHTML = '';
        return;
      }

      var statusBadge = d.isSaving
        ? '<span class="badge badge-info">Menyimpan...</span>'
        : (hasFail
          ? '<span class="badge badge-bad">' + d.failedItems.length + ' Bagian Gagal</span>'
          : '<span class="badge badge-warn">Belum Disimpan (' + changedCount + ' perubahan)</span>');

      var statusDesc = d.isSaving
        ? 'Mohon tunggu, sedang mengirim pembaruan secara berurutan ke server...'
        : (hasFail
          ? 'Draft & antrean yang gagal tetap disimpan aman di halaman ini.'
          : 'Live Preview belum aktif secara permanen sebelum Anda menekan Simpan Perubahan.');

      bar.innerHTML =
        '<div class="sticky-save-bar ' + (d.isSaving ? 'is-saving' : (hasFail ? 'is-error' : '')) + '" role="region" aria-label="Status penyimpanan branding">' +
          '<div class="sticky-save-info">' +
            statusBadge +
            '<span class="text-sm text-muted">' + esc(statusDesc) + '</span>' +
          '</div>' +
          '<div class="sticky-save-actions">' +
            '<button type="button" class="btn btn-sm" id="btnStickyCancel"' + (d.isSaving ? ' disabled' : '') + '>Batalkan</button>' +
            (hasFail && !d.isSaving
              ? '<button type="button" class="btn btn-primary btn-sm" id="btnStickyRetry"><i data-lucide="rotate-ccw"></i> Coba Ulang Bagian Gagal</button>'
              : '<button type="button" class="btn btn-primary btn-sm" id="btnStickySave"' + (d.isSaving ? ' disabled' : '') + '><i data-lucide="save"></i> ' + (d.isSaving ? 'Menyimpan...' : 'Simpan Perubahan') + '</button>') +
          '</div>' +
        '</div>';

      var btnC = document.getElementById('btnStickyCancel');
      if (btnC) btnC.onclick = handleCancelBranding;
      var btnS = document.getElementById('btnStickySave');
      if (btnS) btnS.onclick = function () { executeBrandSave(false); };
      var btnR = document.getElementById('btnStickyRetry');
      if (btnR) btnR.onclick = function () { executeBrandSave(true); };
      refreshIcons();
    }

    function handleCancelBranding() {
      if (d.isSaving) return;
      state.brandDraft = createBrandDraftFromSaved();
      toast('Perubahan dibatalkan dan dikembalikan ke kondisi terakhir yang tersimpan.', 'info');
      renderSetBranding(body);
      refreshIcons();
    }

    function openRestoreDefaultModal() {
      if (d.isSaving) return;
      openModal(
        'Kembalikan Pengaturan Branding ke Default?',
        '<div class="badge badge-warn mb-16" style="padding:10px 14px;border-radius:10px;white-space:normal;display:flex">' +
          'Tindakan ini akan memuat nilai identitas dan warna bawaan <b>RUANG ADYNA / CBT TKA SD 2027</b> ke formulir &amp; Live Preview. Perubahan baru menjadi permanen setelah Anda menekan <b>Simpan Perubahan</b>.' +
        '</div>' +
        '<div class="card mb-16" style="background:var(--bg-subtle);padding:12px 14px;font-size:13px">' +
          '<div><b>Nama Aplikasi:</b> ' + esc(BRAND_DEFAULTS.nama_aplikasi) + '</div>' +
          '<div><b>Warna Utama / Aksen:</b> <code>' + esc(BRAND_DEFAULTS.warna_utama) + '</code> &amp; <code>' + esc(BRAND_DEFAULTS.warna_aksen) + '</code></div>' +
          '<div><b>Mode Tampilan Default:</b> Mode Terang (Light)</div>' +
        '</div>' +
        '<label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px">' +
          '<input type="checkbox" id="chkResetDefaultLogos">' +
          '<span>Tandai juga Logo Aplikasi, Logo Sekolah, &amp; Favicon untuk dikosongkan saat disimpan</span>' +
        '</label>',
        '<button type="button" class="btn" onclick="document.getElementById(\'modalCloseBtn\').click()">Batal</button>' +
        '<button type="button" class="btn btn-amber" id="btnConfirmRestoreDefault">Ya, Muat Nilai Default</button>',
        false
      );

      document.getElementById('btnConfirmRestoreDefault').onclick = function () {
        var clearLogos = !!(document.getElementById('chkResetDefaultLogos') && document.getElementById('chkResetDefaultLogos').checked);
        Object.keys(BRAND_DEFAULTS).forEach(function (k) {
          d.form[k] = BRAND_DEFAULTS[k];
        });
        d.previewTheme = BRAND_DEFAULTS.mode_tampilan;
        d.hexInvalid = { warna_utama: false, warna_aksen: false };
        if (clearLogos) {
          BRAND_ASSET_KEYS.forEach(function (k) {
            var a = d.assets[k];
            a.error = '';
            a.uploadError = '';
            if (a.savedUrl) {
              a.action = 'delete';
              a.previewUrl = '';
              a.base64 = '';
            } else {
              a.action = 'keep';
              a.previewUrl = '';
              a.base64 = '';
            }
          });
        }
        closeModal();
        computeBrandDraftDirty(d);
        toast('Nilai default dimuat ke Live Preview. Periksa lalu klik Simpan Perubahan untuk menerapkan.', 'info');
        renderSetBranding(body);
        refreshIcons();
      };
    }

    async function executeBrandSave(onlyFailed) {
      if (d.isSaving) return;

      // Validasi Nama Aplikasi & kode HEX sebelum memanggil API
      if (!String(d.form.nama_aplikasi || '').trim()) {
        toast('Nama Aplikasi wajib diisi.', 'err');
        var appInp = document.getElementById('brApp');
        if (appInp) appInp.focus();
        return;
      }
      if (d.hexInvalid.warna_utama || !normalizeHexStrict(d.form.warna_utama)) {
        toast('Kode HEX Warna Sidebar tidak valid. Gunakan format #RRGGBB, mis. #0F275C.', 'err');
        var priHex = document.getElementById('brPrimaryHex');
        if (priHex) priHex.focus();
        return;
      }
      if (d.hexInvalid.warna_aksen || !normalizeHexStrict(d.form.warna_aksen)) {
        toast('Kode HEX Warna Aksen tidak valid. Gunakan format #RRGGBB, mis. #2563EB.', 'err');
        var accHex = document.getElementById('brAccentHex');
        if (accHex) accHex.focus();
        return;
      }

      var tasks = [];
      var failedMap = {};
      (d.failedItems || []).forEach(function (f) { failedMap[f.id] = true; });

      var textChanged = Object.keys(d.baseline.form).some(function (k) {
        return String(d.form[k] || '') !== String(d.baseline.form[k] || '');
      });
      if (textChanged && (!onlyFailed || failedMap.settings)) {
        tasks.push({ id: 'settings', type: 'settings', label: 'Simpan Identitas, Warna & Mode Default' });
      }

      BRAND_ASSET_KEYS.forEach(function (k) {
        var a = d.assets[k];
        var spec = BRAND_ASSET_SPECS[k];
        if (!a || (onlyFailed && !failedMap[k])) return;
        if (a.action === 'upload' && a.base64) {
          tasks.push({ id: k, type: 'upload', key: k, label: 'Unggah ' + spec.label + ' (' + a.fileName + ')' });
        } else if (a.action === 'delete') {
          tasks.push({ id: k, type: 'delete', key: k, label: 'Hapus ' + spec.label });
        }
      });

      if (!tasks.length) {
        if (onlyFailed && d.dirty) {
          // Jika retry diminta namun masih ada item draft lain
          return executeBrandSave(false);
        }
        toast('Tidak ada perubahan yang perlu disimpan.', 'info');
        updateStickySaveBarDom();
        return;
      }

      var reqEpoch = ApiClient.getSessionEpoch();
      var reqToken = ApiClient.getToken();
      d.isSaving = true;
      d.failedItems = [];
      d.saveSteps = tasks.map(function (t) {
        return { id: t.id, label: t.label, status: 'pending', message: '' };
      });
      updateStickySaveBarDom();
      renderSaveProgressDom();
      renderAssetCardsDom();

      var failures = [];
      for (var ti = 0; ti < tasks.length; ti++) {
        if (isStaleCall(null, reqEpoch, reqToken)) {
          d.isSaving = false;
          return;
        }
        var task = tasks[ti];
        d.saveSteps[ti].status = 'running';
        renderSaveProgressDom();

        var res = null;
        if (task.type === 'settings') {
          var payload = Object.assign({}, d.form);
          res = await ApiClient.call('saveBrandingSettings', { settings: payload });
          if (isStaleCall(res, reqEpoch, reqToken)) { d.isSaving = false; return; }
          if (res && res.success) {
            d.saveSteps[ti].status = 'success';
            d.baseline.form = Object.assign({}, payload);
            try { localStorage.removeItem('cbt_tka_theme_override'); } catch (e) {}
            if (state.boot && state.boot.settings) {
              Object.assign(state.boot.settings, payload);
            }
            applyBranding();
          } else {
            var errS = (res && res.message) || 'Gagal menyimpan pengaturan branding.';
            d.saveSteps[ti].status = 'error';
            d.saveSteps[ti].message = errS;
            failures.push({ id: task.id, label: task.label, message: errS });
          }
        } else if (task.type === 'upload') {
          var aUp = d.assets[task.key];
          res = await ApiClient.call('uploadBrandingAsset', {
            key: task.key,
            filename: aUp.fileName,
            mimeType: aUp.mimeType,
            base64: aUp.base64
          });
          if (isStaleCall(res, reqEpoch, reqToken)) { d.isSaving = false; return; }
          if (res && res.success) {
            var newUrl = (res.data && res.data.url) || '';
            d.saveSteps[ti].status = 'success';
            d.baseline.assets[task.key] = newUrl;
            d.assets[task.key] = {
              action: 'keep', savedUrl: newUrl, previewUrl: newUrl,
              fileName: '', fileSize: 0, width: 0, height: 0, mimeType: '', base64: '', error: '', uploadError: ''
            };
            if (state.boot && state.boot.settings) {
              state.boot.settings[task.key] = newUrl;
            }
            applyBranding();
            renderAssetCardsDom();
          } else {
            var errU = (res && res.message) || 'Gagal mengunggah berkas ke Google Drive.';
            aUp.uploadError = errU;
            d.saveSteps[ti].status = 'error';
            d.saveSteps[ti].message = errU;
            failures.push({ id: task.id, label: task.label, message: errU });
            renderAssetCardsDom();
          }
        } else if (task.type === 'delete') {
          var aDel = d.assets[task.key];
          res = await ApiClient.call('deleteBrandingAsset', { key: task.key });
          if (isStaleCall(res, reqEpoch, reqToken)) { d.isSaving = false; return; }
          if (res && res.success) {
            d.saveSteps[ti].status = 'success';
            d.baseline.assets[task.key] = '';
            d.assets[task.key] = {
              action: 'keep', savedUrl: '', previewUrl: '',
              fileName: '', fileSize: 0, width: 0, height: 0, mimeType: '', base64: '', error: '', uploadError: ''
            };
            if (state.boot && state.boot.settings) {
              state.boot.settings[task.key] = '';
            }
            applyBranding();
            renderAssetCardsDom();
          } else {
            var errD = (res && res.message) || 'Gagal menghapus aset dari server.';
            aDel.uploadError = errD;
            d.saveSteps[ti].status = 'error';
            d.saveSteps[ti].message = errD;
            failures.push({ id: task.id, label: task.label, message: errD });
            renderAssetCardsDom();
          }
        }
        renderSaveProgressDom();
      }

      if (isStaleCall(null, reqEpoch, reqToken)) { d.isSaving = false; return; }
      d.isSaving = false;
      d.failedItems = failures;
      computeBrandDraftDirty(d);
      if (state.boot) ApiClient.setBootCache(state.boot);

      if (!failures.length) {
        state.brandDraft = null;
        toast('Semua perubahan Identitas & Branding berhasil disimpan!');
        renderAppShell();
        if (ApiClient.getGasUrl()) {
          refreshBoot(true);
        }
      } else {
        updateStickySaveBarDom();
        renderSaveProgressDom();
        renderAssetCardsDom();
        toast('Gagal pada ' + failures.length + ' proses: ' + failures.map(function (f) { return f.label; }).join(', ') + '. Draft dipertahankan untuk dicoba ulang.', 'err');
      }
    }

    body.innerHTML =
      '<div class="brand-workspace">' +
        '<form id="brandForm" class="brand-form-col" novalidate>' +
          '<div class="card brand-section-card">' +
            '<div class="brand-section-head">' +
              '<div class="brand-section-title-wrap">' +
                '<div class="brand-section-ico"><i data-lucide="building-2"></i></div>' +
                '<div><h3>1. Identitas Portal &amp; Sekolah</h3><p>Identitas utama portal, sekolah penyelenggara, dan teks footer.</p></div>' +
              '</div>' +
            '</div>' +
            '<div class="grid-2">' +
              '<div class="field"><label for="brApp">Nama Aplikasi <span style="color:var(--danger)">*</span></label><input class="input" id="brApp" value="' + esc(d.form.nama_aplikasi) + '" required><span class="field-hint">Judul di sidebar, login &amp; tab browser.</span></div>' +
              '<div class="field"><label for="brWeb">Tagline / Subjudul Portal</label><input class="input" id="brWeb" value="' + esc(d.form.nama_website) + '"><span class="field-hint">Subjudul singkat di bawah nama aplikasi &amp; halaman masuk.</span></div>' +
              '<div class="field"><label for="brSekolah">Identitas Sekolah</label><input class="input" id="brSekolah" value="' + esc(d.form.identitas_sekolah) + '"><span class="field-hint">Nama sekolah di header &amp; laporan PDF.</span></div>' +
              '<div class="field"><label for="brFooter">Teks Footer</label><input class="input" id="brFooter" value="' + esc(d.form.teks_footer) + '"><span class="field-hint">Hak cipta di bagian bawah aplikasi.</span></div>' +
            '</div>' +
            '<div class="field" style="margin-bottom:0"><label for="brDesc">Deskripsi Aplikasi</label><textarea class="textarea" id="brDesc" rows="2" style="min-height:74px">' + esc(d.form.deskripsi_aplikasi) + '</textarea><span class="field-hint">Ringkasan singkat portal di layar masuk.</span></div>' +
          '</div>' +

          '<div class="card brand-section-card">' +
            '<div class="brand-section-head">' +
              '<div class="brand-section-title-wrap">' +
                '<div class="brand-section-ico"><i data-lucide="palette"></i></div>' +
                '<div><h3>2. Warna Tema &amp; Mode Tampilan</h3><p>Atur warna sidebar, warna aksen tombol, dan tema bawaan.</p></div>' +
              '</div>' +
            '</div>' +
            '<div class="grid-2 mb-12">' +
              '<div class="color-field-card">' +
                '<div class="field" style="margin-bottom:0">' +
                  '<label for="brPrimaryHex">Warna Sidebar (Tema Utama)</label>' +
                  '<div class="color-control-row">' +
                    '<input type="color" class="color-swatch-input" id="brPrimary" value="' + esc(d.form.warna_utama) + '" aria-label="Pilih warna sidebar">' +
                    '<input type="text" class="input hex-code-input" id="brPrimaryHex" value="' + esc(d.form.warna_utama) + '" maxlength="7" placeholder="#0F275C" spellcheck="false">' +
                  '</div>' +
                  '<div class="field-err" id="brPrimaryErr"></div>' +
                  '<span class="field-hint">Warna sidebar navigasi &amp; panel masuk.</span>' +
                '</div>' +
              '</div>' +
              '<div class="color-field-card">' +
                '<div class="field" style="margin-bottom:0">' +
                  '<label for="brAccentHex">Warna Aksen (Tombol &amp; Sorotan)</label>' +
                  '<div class="color-control-row">' +
                    '<input type="color" class="color-swatch-input" id="brAccent" value="' + esc(d.form.warna_aksen) + '" aria-label="Pilih warna aksen">' +
                    '<input type="text" class="input hex-code-input" id="brAccentHex" value="' + esc(d.form.warna_aksen) + '" maxlength="7" placeholder="#2563EB" spellcheck="false">' +
                  '</div>' +
                  '<div class="field-err" id="brAccentErr"></div>' +
                  '<span class="field-hint">Warna tombol utama, menu aktif &amp; tautan.</span>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="field" style="max-width:340px">' +
              '<label for="brMode">Mode Tampilan Default</label>' +
              '<select class="select" id="brMode">' +
                '<option value="light" ' + (d.form.mode_tampilan === 'light' ? 'selected' : '') + '>Mode Terang (Light)</option>' +
                '<option value="dark" ' + (d.form.mode_tampilan === 'dark' ? 'selected' : '') + '>Mode Gelap (Dark)</option>' +
              '</select>' +
              '<span class="field-hint">Tema awal saat portal pertama kali dibuka.</span>' +
            '</div>' +
            '<div class="brand-preset-block">' +
              '<div class="text-sm" style="font-weight:700">Pilihan Palet Preset Cepat</div>' +
              '<div class="brand-preset-grid">' +
                BRAND_PRESETS.map(function (p) {
                  return '<button type="button" class="brand-preset-btn" data-brand-preset="' + esc(p.id) + '" data-p-pri="' + esc(p.primary) + '" data-p-acc="' + esc(p.accent) + '">' +
                    '<span class="preset-dots"><span class="preset-dot" style="background:' + esc(p.primary) + '"></span><span class="preset-dot" style="background:' + esc(p.accent) + '"></span></span>' +
                    '<span>' + esc(p.label) + '</span>' +
                  '</button>';
                }).join('') +
              '</div>' +
            '</div>' +
          '</div>' +

          '<div class="card brand-section-card">' +
            '<div class="brand-section-head">' +
              '<div class="brand-section-title-wrap">' +
                '<div class="brand-section-ico"><i data-lucide="image"></i></div>' +
                '<div><h3>3. Aset Visual (Logo &amp; Favicon)</h3><p>Logo lama tetap aman hingga unggahan baru berhasil disimpan.</p></div>' +
              '</div>' +
            '</div>' +
            '<div class="asset-grid" id="brandAssetGrid"></div>' +
            '<div id="brandSaveStatusPanel"></div>' +
            '<div class="row between mt-12" style="padding-top:14px;border-top:1px solid var(--border-color);gap:10px;flex-wrap:wrap">' +
              '<button type="button" class="btn btn-sm" id="btnRestoreBrandDefault"><i data-lucide="rotate-ccw"></i> Kembalikan ke Default</button>' +
              '<div class="row" style="gap:8px;flex-wrap:wrap">' +
                '<button type="submit" class="btn btn-primary" id="btnBrandSubmitMain"><i data-lucide="save"></i> Simpan Identitas &amp; Branding</button>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</form>' +

        '<aside class="brand-preview-col" aria-label="Live Branding Preview">' +
          '<div class="card brand-preview-card">' +
            '<div class="pv-card-head">' +
              '<div>' +
                '<h3 style="font-size:15px">Live Branding Preview</h3>' +
                '<div class="pv-card-sub">Simulasi tampilan antarmuka RUANG ADYNA</div>' +
              '</div>' +
              '<div class="seg-pills" role="group" aria-label="Mode pratinjau">' +
                '<button type="button" class="seg-pill" data-pv-mode-btn="light">Terang</button>' +
                '<button type="button" class="seg-pill" data-pv-mode-btn="dark">Gelap</button>' +
              '</div>' +
            '</div>' +
            '<div class="pv-temp-notice" id="pvTempNotice" role="status">' +
              '<i data-lucide="eye"></i>' +
              '<div class="pv-temp-copy">' +
                '<span class="badge badge-info" id="pvStateBadge">Pratinjau Sementara</span>' +
                '<span id="pvTempText">Panel ini hanya pratinjau sementara dan tidak mengubah aplikasi secara permanen sebelum Anda menekan <b>Simpan Perubahan</b>.</span>' +
              '</div>' +
            '</div>' +
            '<div class="brand-preview-stage" id="brandPreviewStage" data-pv-theme="' + esc(d.previewTheme) + '">' +
              '<div class="pv-browser-bar">' +
                '<div class="pv-dots"><span></span><span></span><span></span></div>' +
                '<div class="pv-tab-pill"><div class="pv-tab-fav" id="pvTabFav">T</div><span id="pvTabTitle"></span></div>' +
              '</div>' +
              '<div class="pv-shell">' +
                '<div class="pv-sidebar">' +
                  '<div>' +
                    '<div class="pv-sb-brand">' +
                      '<div class="pv-sb-logo" id="pvSbLogo">TKA</div>' +
                      '<div class="pv-sb-txt"><strong id="pvSbApp"></strong><small id="pvSbSch"></small></div>' +
                    '</div>' +
                    '<div class="pv-nav-group">MENU UTAMA</div>' +
                    '<div class="pv-nav-list">' +
                      '<div class="pv-nav-item active"><span class="pv-nav-dot"></span><span>Dashboard</span></div>' +
                      '<div class="pv-nav-item"><span class="pv-nav-dot"></span><span>Paket &amp; Soal</span></div>' +
                      '<div class="pv-nav-item"><span class="pv-nav-dot"></span><span>Monitoring</span></div>' +
                      '<div class="pv-nav-item"><span class="pv-nav-dot"></span><span>Survei CBT</span></div>' +
                      '<div class="pv-nav-item"><span class="pv-nav-dot"></span><span>Pengaturan</span></div>' +
                    '</div>' +
                  '</div>' +
                  '<div class="pv-sb-exit"><span class="pv-nav-dot"></span><span>Keluar</span></div>' +
                '</div>' +
                '<div class="pv-main">' +
                  '<div class="pv-topbar">' +
                    '<div class="pv-tb-title"><strong>Selamat Datang, Admin</strong><div id="pvTbCrumb"></div></div>' +
                    '<div class="pv-tb-right">' +
                      '<span class="pv-tb-icon" aria-hidden="true"></span>' +
                      '<span class="pv-tb-icon" aria-hidden="true"></span>' +
                      '<div class="pv-school-chip" title="Identitas &amp; Logo Sekolah">' +
                        '<div class="pv-school-badge" id="pvSchBadge">SD</div>' +
                        '<span id="pvTbSch"></span>' +
                      '</div>' +
                    '</div>' +
                  '</div>' +
                  '<div class="pv-body">' +
                    '<div class="pv-kpi-mini">' +
                      '<div class="pv-kpi-box is-accent"><span>Bank Soal</span><strong>120</strong></div>' +
                      '<div class="pv-kpi-box is-mint"><span>Paket Aktif</span><strong>4</strong></div>' +
                      '<div class="pv-kpi-box is-amber"><span>Sekolah</span><strong>18</strong></div>' +
                    '</div>' +
                    '<div class="pv-card">' +
                      '<div class="pv-card-top">' +
                        '<span class="pv-portal-pill" id="pvPortalTag"></span>' +
                        '<span class="pv-status-dot">Aktif</span>' +
                      '</div>' +
                      '<h4 id="pvCardTitle"></h4>' +
                      '<p id="pvCardDesc"></p>' +
                      '<div class="pv-btn-row">' +
                        '<button type="button" class="pv-btn-primary" tabindex="-1">Mulai Ujian</button>' +
                        '<button type="button" class="pv-btn-ghost" tabindex="-1">Panduan</button>' +
                      '</div>' +
                    '</div>' +
                  '</div>' +
                  '<div class="pv-footer" id="pvFootTxt"></div>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</aside>' +
      '</div>' +
      '<div id="brandStickyBarWrap"></div>';

    // Binding input teks & mode
    [
      { id: 'brApp', key: 'nama_aplikasi' },
      { id: 'brWeb', key: 'nama_website' },
      { id: 'brSekolah', key: 'identitas_sekolah' },
      { id: 'brFooter', key: 'teks_footer' },
      { id: 'brDesc', key: 'deskripsi_aplikasi' }
    ].forEach(function (fld) {
      var el = document.getElementById(fld.id);
      if (!el) return;
      el.oninput = function () {
        d.form[fld.key] = el.value;
        updateLivePreviewDom();
        updateStickySaveBarDom();
      };
    });

    var modeSel = document.getElementById('brMode');
    if (modeSel) {
      modeSel.onchange = function () {
        d.form.mode_tampilan = modeSel.value === 'dark' ? 'dark' : 'light';
        d.previewTheme = d.form.mode_tampilan;
        updateLivePreviewDom();
        updateStickySaveBarDom();
      };
    }

    // Sinkronisasi 2 arah Color Picker <-> Input HEX
    function bindColorPair(pickerId, hexId, errId, key) {
      var pk = document.getElementById(pickerId);
      var hx = document.getElementById(hexId);
      var errEl = document.getElementById(errId);
      if (!pk || !hx) return;

      pk.oninput = pk.onchange = function () {
        var norm = normalizeHexStrict(pk.value);
        if (!norm) return;
        d.form[key] = norm;
        d.hexInvalid[key] = false;
        hx.value = norm;
        hx.classList.remove('is-invalid');
        if (errEl) errEl.textContent = '';
        updateLivePreviewDom();
        updateStickySaveBarDom();
      };

      hx.oninput = function () {
        var norm = normalizeHexStrict(hx.value);
        if (norm) {
          d.form[key] = norm;
          d.hexInvalid[key] = false;
          pk.value = norm;
          hx.classList.remove('is-invalid');
          if (errEl) errEl.textContent = '';
        } else {
          d.hexInvalid[key] = true;
          hx.classList.add('is-invalid');
          if (errEl) errEl.textContent = 'Gunakan format HEX 6 digit, mis. #0F275C';
        }
        updateLivePreviewDom();
        updateStickySaveBarDom();
      };

      hx.onblur = function () {
        var exp = expandHexOnBlur(hx.value);
        if (exp) {
          hx.value = exp;
          pk.value = exp;
          d.form[key] = exp;
          d.hexInvalid[key] = false;
          hx.classList.remove('is-invalid');
          if (errEl) errEl.textContent = '';
          updateLivePreviewDom();
          updateStickySaveBarDom();
        }
      };
    }

    bindColorPair('brPrimary', 'brPrimaryHex', 'brPrimaryErr', 'warna_utama');
    bindColorPair('brAccent', 'brAccentHex', 'brAccentErr', 'warna_aksen');

    body.querySelectorAll('[data-brand-preset]').forEach(function (btn) {
      btn.onclick = function () {
        var pri = btn.getAttribute('data-p-pri');
        var acc = btn.getAttribute('data-p-acc');
        d.form.warna_utama = pri;
        d.form.warna_aksen = acc;
        d.hexInvalid = { warna_utama: false, warna_aksen: false };
        var pk1 = document.getElementById('brPrimary');
        var hx1 = document.getElementById('brPrimaryHex');
        var er1 = document.getElementById('brPrimaryErr');
        var pk2 = document.getElementById('brAccent');
        var hx2 = document.getElementById('brAccentHex');
        var er2 = document.getElementById('brAccentErr');
        if (pk1) pk1.value = pri;
        if (hx1) { hx1.value = pri; hx1.classList.remove('is-invalid'); }
        if (er1) er1.textContent = '';
        if (pk2) pk2.value = acc;
        if (hx2) { hx2.value = acc; hx2.classList.remove('is-invalid'); }
        if (er2) er2.textContent = '';
        updateLivePreviewDom();
        updateStickySaveBarDom();
      };
    });

    body.querySelectorAll('[data-pv-mode-btn]').forEach(function (btn) {
      btn.onclick = function () {
        d.previewTheme = btn.getAttribute('data-pv-mode-btn') === 'dark' ? 'dark' : 'light';
        updateLivePreviewDom();
      };
    });

    document.getElementById('btnRestoreBrandDefault').onclick = openRestoreDefaultModal;
    document.getElementById('brandForm').onsubmit = function (e) {
      e.preventDefault();
      executeBrandSave(false);
    };

    renderAssetCardsDom();
    updateLivePreviewDom();
    renderSaveProgressDom();
    updateStickySaveBarDom();
    refreshIcons();
  }

  function renderGuruSiswaPage(c) {
    var user = state.boot.user;
    c.innerHTML =
      '<div class="card mb-16" style="border-left:4px solid var(--brand-accent)">' +
        '<div class="row between" style="gap:10px;flex-wrap:wrap">' +
          '<div><h3 style="font-size:18px">Siswa Sekolah: ' + esc(user.nama_sekolah || user.id_sekolah) + '</h3><p class="text-sm text-muted" style="margin:2px 0 0">Kelola akun siswa, lihat kata sandi siswa terdaftar, cetak kartu peserta ujian massal, dan atur sandi khusus sekolah Anda secara terisolasi.</p></div>' +
          '<span class="badge badge-info">Kode Sekolah: ' + esc(user.id_sekolah) + '</span>' +
        '</div>' +
      '</div>' +
      '<div id="guruSiswaBody"></div>';

    var body = document.getElementById('guruSiswaBody');
    renderManajemenUser(body, { isGuruMode: true });
    refreshIcons();
  }

  function renderGuruPengumumanPage(c) {
    var user = state.boot.user;
    c.innerHTML =
      '<div class="card mb-16" style="border-left:4px solid var(--brand-accent)">' +
        '<div class="row between" style="gap:10px;flex-wrap:wrap">' +
          '<div><h3 style="font-size:18px">Pengumuman Sekolah: ' + esc(user.nama_sekolah || user.id_sekolah) + '</h3><p class="text-sm text-muted" style="margin:2px 0 0">Terbitkan informasi jadwal ujian, pengingat survei, atau pengumuman resmi yang langsung tampil di bagian atas Dashboard Siswa sekolah Anda.</p></div>' +
          '<span class="badge badge-info">Kode Sekolah: ' + esc(user.id_sekolah) + '</span>' +
        '</div>' +
      '</div>' +
      '<div id="guruPengumumanBody"></div>';

    var body = document.getElementById('guruPengumumanBody');
    renderSetPengumuman(body);
    refreshIcons();
  }

  function renderSetAkun(body) {
    renderManajemenUser(body, { isGuruMode: false });
  }

  function renderActivationCodesSubtab(body, subTabBarHtml, opts) {
    var settings = getSettings() || {};
    var curWa = String(settings.whatsapp_admin || '').trim();
    var regCfg = (state.boot && state.boot.regConfig) ? state.boot.regConfig : {
      kode: '',
      aktif: String(settings.reg_guru_aktif || 'true').toLowerCase() !== 'false'
    };
    var curUid = String((state.boot && state.boot.user && state.boot.user.id_user) || '');
    if (state._regGuruOwnerUid !== curUid) {
      state._regGuruOwnerUid = curUid;
      state._regGuruSearch = '';
    }
    var searchQuery = String(state._regGuruSearch || '');
    var allUsers = (state.boot && state.boot.users) || [];
    var guruList = allUsers.filter(function (u) {
      return String(u.peran || '') === 'Guru' && String(u.id_sekolah || 'PUSAT') !== 'PUSAT';
    }).sort(function (a, b) {
      return String(b.created_at || '').localeCompare(String(a.created_at || ''));
    });

    var sekMap = {};
    guruList.forEach(function (g) {
      if (g.id_sekolah) sekMap[String(g.id_sekolah)] = true;
    });
    var totalSekolah = Object.keys(sekMap).length;

    function fmtRegDate(iso) {
      if (!iso) return '-';
      try {
        var dt = new Date(iso);
        if (isNaN(dt.getTime())) return String(iso);
        return dt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
      } catch (e) {
        return String(iso);
      }
    }

    function copyTextSafe(txt, msg) {
      var val = String(txt || '').trim();
      if (!val) return;
      function fallbackCopy() {
        try {
          var ta = document.createElement('textarea');
          ta.value = val;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
          toast(msg || ('Disalin: ' + val), 'ok');
        } catch (err) {
          toast('Gagal menyalin otomatis. Salin kode secara manual.', 'err');
        }
      }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(val).then(function () {
          toast(msg || ('Disalin: ' + val), 'ok');
        }).catch(fallbackCopy);
      } else {
        fallbackCopy();
      }
    }

    var demoCfg = (state.boot && state.boot.demoConfig) || { aktif: isPublicDemoActive(), paket_ids: [], survei_ids: [] };
    var isDemoOn = !!demoCfg.aktif;
    var demoPktIds = Array.isArray(demoCfg.paket_ids) ? demoCfg.paket_ids.map(String) : [];
    var demoSvIds = Array.isArray(demoCfg.survei_ids) ? demoCfg.survei_ids.map(String) : [];
    var allMasterPakets = ((state.boot && state.boot.pakets) || []).filter(function (p) {
      var sek = String(p.id_sekolah || 'PUSAT').trim() || 'PUSAT';
      return sek === 'PUSAT' || sek === 'SEK-DEMO';
    });
    var allMasterSurveis = ((state.boot && state.boot.surveis) || []).filter(function (sv) {
      var sek = String(sv.id_sekolah || 'PUSAT').trim() || 'PUSAT';
      return sek === 'PUSAT' || sek === 'SEK-DEMO';
    });

    var kodeTrim = String(regCfg.kode || '').trim().toUpperCase();
    var isRegAktif = regCfg.aktif !== false;
    var previewWaHref = buildAdminWaLink('', curWa);
    var statusBadgeTxt = !isRegAktif ? 'Ditutup' : (kodeTrim ? 'Aktif (Lifetime)' : 'Belum Diatur');
    var statusCardBg = (!isRegAktif || !kodeTrim) ? '' : 'background:var(--kpi-green-bg);border-color:var(--kpi-green-border)';

    body.innerHTML =
      '<div class="usr-shell">' +
        subTabBarHtml +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:12px">' +
          '<div class="card" style="padding:14px 16px;' + statusCardBg + '">' +
            '<div class="text-xs text-muted">Status Pendaftaran Guru</div>' +
            '<div style="font-size:20px;font-weight:800;margin-top:4px">' + esc(statusBadgeTxt) + '</div>' +
            '<div class="text-xs text-muted">' + (kodeTrim ? ('Kode aktif: <code>' + esc(kodeTrim) + '</code>') : 'Atur 1 kode di form di bawah') + '</div>' +
          '</div>' +
          '<div class="card" style="padding:14px 16px;background:var(--kpi-blue-bg);border-color:var(--kpi-blue-border)">' +
            '<div class="text-xs text-muted">Sekolah Pembeli Terdaftar</div>' +
            '<div style="font-size:22px;font-weight:800;margin-top:4px">' + totalSekolah + '</div>' +
            '<div class="text-xs text-muted">Ruang sekolah terisolasi</div>' +
          '</div>' +
          '<div class="card" style="padding:14px 16px">' +
            '<div class="text-xs text-muted">Total Akun Guru</div>' +
            '<div style="font-size:22px;font-weight:800;margin-top:4px">' + guruList.length + '</div>' +
            '<div class="text-xs text-muted">Aktif selamanya (1x daftar)</div>' +
          '</div>' +
          '<div class="card" style="padding:14px 16px;' + (isDemoOn ? 'background:var(--kpi-green-bg);border-color:var(--kpi-green-border)' : '') + '">' +
            '<div class="text-xs text-muted">Mode Uji Coba Demo</div>' +
            '<div style="font-size:20px;font-weight:800;margin-top:4px">' + (isDemoOn ? 'Aktif (Login)' : 'Nonaktif') + '</div>' +
            '<div class="text-xs text-muted">Guru Demo &amp; Siswa Demo (Non-DB)</div>' +
          '</div>' +
        '</div>' +

        '<div class="grid-2">' +
          '<div class="card">' +
            '<div class="usr-head-row" style="margin-bottom:12px">' +
              '<div class="usr-head-title">' +
                '<h3>Kontak WhatsApp Admin / Pembelian</h3>' +
                '<p>Ditampilkan pada tombol <strong>Hubungi Admin via WA</strong> di formulir pendaftaran guru.</p>' +
              '</div>' +
            '</div>' +
            '<form id="waAdminForm">' +
              '<div class="field">' +
                '<label for="waAdminInp">Nomor WhatsApp Admin Penjual</label>' +
                '<input class="input" id="waAdminInp" value="' + esc(curWa) + '" placeholder="Mis. 081234567890 atau 6281234567890" autocomplete="off">' +
                '<div id="waAdminPreview" class="text-xs text-muted" style="margin-top:6px">' +
                  (previewWaHref
                    ? 'Tautan aktif: <a class="usr-contact-wa" href="' + esc(previewWaHref) + '" target="_blank" rel="noopener noreferrer">' + esc(previewWaHref.split('?')[0]) + '</a>'
                    : 'Belum diisi. Jika kosong, modal daftar menampilkan petunjuk menghubungi Admin.') +
                '</div>' +
              '</div>' +
              '<button type="submit" class="btn btn-success btn-sm" id="btnSaveWaAdmin"><i data-lucide="save"></i> Simpan No. WA Admin</button>' +
            '</form>' +
          '</div>' +

          '<div class="card">' +
            '<div class="usr-head-row" style="margin-bottom:12px">' +
              '<div class="usr-head-title">' +
                '<h3>1 Kode Registrasi Global (Lifetime)</h3>' +
                '<p>Cukup atur 1 kode untuk seluruh pembeli. Jika suatu hari bocor, tinggal ganti kode baru dan akun lama tetap aktif.</p>' +
              '</div>' +
            '</div>' +
            '<form id="regGlobalForm">' +
              '<div class="field">' +
                '<label class="row" style="gap:8px;cursor:pointer;font-weight:600">' +
                  '<input type="checkbox" id="rgCfgAktif"' + (isRegAktif ? ' checked' : '') + '>' +
                  '<span>Aktifkan pendaftaran akun guru mandiri di halaman Login</span>' +
                '</label>' +
              '</div>' +
              '<div class="field">' +
                '<label for="rgCfgKode">Kode Registrasi Global (4–40 karakter, tanpa spasi)</label>' +
                '<div class="row" style="gap:8px">' +
                  '<input class="input reg-code-input" id="rgCfgKode" value="' + esc(kodeTrim) + '" maxlength="40" placeholder="Mis. ADYNA2027 atau RA-TKA-2027" autocomplete="off" style="flex:1;min-width:160px">' +
                  '<button type="button" class="btn btn-sm" id="btnGenRandomGlobalCode" title="Buat kode acak"><i data-lucide="sparkles"></i> Acak</button>' +
                  '<button type="button" class="btn btn-sm" id="btnCopyGlobalCode" title="Salin kode"><i data-lucide="copy"></i> Salin</button>' +
                '</div>' +
                '<div class="text-xs text-muted" style="margin-top:6px">Setiap pendaftar otomatis dibuatkan ruang sekolah baru (<code>SEK-...</code>) dan langsung masuk Dashboard Guru.</div>' +
              '</div>' +
              '<button type="submit" class="btn btn-primary btn-sm" id="btnSaveGlobalReg"><i data-lucide="save"></i> Simpan Kode Registrasi</button>' +
            '</form>' +
          '</div>' +
        '</div>' +

        '<div class="card usr-toolbar-card" style="margin-bottom:14px">' +
          '<div class="usr-head-row" style="margin-bottom:12px">' +
            '<div class="usr-head-title">' +
              '<h3>Mode Demo Sampel di Halaman Login (Guru &amp; Siswa)</h3>' +
              '<p>Calon pengguna dapat menekan tombol <strong>Mulai Uji Coba</strong> di halaman Login tanpa password, terisolasi di <code>SEK-DEMO</code>, tidak menyimpan ke database, dan tidak bisa mengunduh naskah soal.</p>' +
            '</div>' +
            '<span class="badge ' + (isDemoOn ? 'badge-ok' : 'badge-draft') + '">' + (isDemoOn ? 'Aktif • Terlihat di Login' : 'Nonaktif') + '</span>' +
          '</div>' +
          '<form id="demoConfigForm">' +
            '<div class="field">' +
              '<label class="row" style="gap:8px;cursor:pointer;font-weight:600">' +
                '<input type="checkbox" id="demoCfgAktif"' + (isDemoOn ? ' checked' : '') + '>' +
                '<span>Aktifkan tombol Mulai Uji Coba (Guru Demo &amp; Siswa Demo) di halaman Login</span>' +
              '</label>' +
            '</div>' +
            '<div class="grid-2 mb-16">' +
              '<div class="field" style="margin-bottom:0">' +
                '<label>Paket Soal TKA Sampel (Centang yang boleh dicoba)</label>' +
                '<div class="demo-picker-list">' +
                  (allMasterPakets.length
                    ? allMasterPakets.map(function (p) {
                        var chk = demoPktIds.indexOf(String(p.id_paket)) > -1;
                        return '<label class="demo-picker-item">' +
                          '<input type="checkbox" class="demo-pkt-chk" value="' + esc(p.id_paket) + '"' + (chk ? ' checked' : '') + '>' +
                          '<span><b>' + esc(p.nama_paket) + '</b> <small class="text-muted">(' + esc(p.mapel) + ' • ' + esc(p.status_paket || 'Draft') + ')</small></span>' +
                        '</label>';
                      }).join('')
                    : '<div class="text-xs text-muted">Belum ada paket soal TKA.</div>') +
                '</div>' +
              '</div>' +
              '<div class="field" style="margin-bottom:0">' +
                '<label>Paket Survei Sampel (Centang yang boleh dicoba)</label>' +
                '<div class="demo-picker-list">' +
                  (allMasterSurveis.length
                    ? allMasterSurveis.map(function (sv) {
                        var chk = demoSvIds.indexOf(String(sv.id_survei)) > -1;
                        return '<label class="demo-picker-item">' +
                          '<input type="checkbox" class="demo-sv-chk" value="' + esc(sv.id_survei) + '"' + (chk ? ' checked' : '') + '>' +
                          '<span><b>' + esc(sv.judul_survei) + '</b> <small class="text-muted">(' + (isKarakterSurvei(sv) ? 'Karakter' : 'Lingkungan') + ')</small></span>' +
                        '</label>';
                      }).join('')
                    : '<div class="text-xs text-muted">Belum ada paket survei.</div>') +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="row between" style="gap:10px;flex-wrap:wrap">' +
              '<span class="text-xs text-muted">Kosongkan centang bila ingin memakai sampel otomatis (maks. 1 B.Indo, 1 MTK, 1 Sulingjar, 1 Karakter).</span>' +
              '<button type="submit" class="btn btn-primary btn-sm" id="btnSaveDemoCfg"><i data-lucide="save"></i> Simpan Pengaturan Demo</button>' +
            '</div>' +
          '</form>' +
        '</div>' +

        '<div class="card usr-toolbar-card">' +
          '<div class="usr-head-row">' +
            '<div class="usr-head-title">' +
              '<h3>Daftar Sekolah &amp; Guru Terdaftar</h3>' +
              '<p>Rekap pendaftar sekolah pembeli lengkap dengan kontak WhatsApp dan alamat email guru.</p>' +
            '</div>' +
            '<div class="usr-actions-group">' +
              '<button type="button" class="btn btn-navy btn-sm" id="btnExportGuruRegXls"><i data-lucide="download"></i> Unduh Excel</button>' +
              '<button type="button" class="btn btn-sm" id="btnRefreshGlobalReg"><i data-lucide="refresh-cw"></i> Segarkan</button>' +
            '</div>' +
          '</div>' +
          '<div class="field" style="margin-bottom:14px">' +
            '<label for="rgGuruSearchInp">Cari Sekolah / NPSN / Nama Guru / Username / WA / Email</label>' +
            '<input class="input" id="rgGuruSearchInp" value="' + esc(searchQuery) + '" placeholder="Ketik nama sekolah, NPSN, nama guru, email, atau nomor WA...">' +
          '</div>' +
          '<div class="tbl-wrap" id="rgGuruTableWrap"></div>' +
        '</div>' +
      '</div>';

    body.querySelectorAll('[data-usr-subtab]').forEach(function (tabBtn) {
      tabBtn.onclick = function () {
        var nextSub = tabBtn.getAttribute('data-usr-subtab') || 'users';
        if (state.subTab.akunTab === nextSub) return;
        state.subTab.akunTab = nextSub;
        renderManajemenUser(body, opts);
      };
    });

    function getFilteredGurus() {
      var qF = String(state._regGuruSearch || '').trim().toLowerCase();
      if (!qF) return guruList;
      return guruList.filter(function (g) {
        var hay = [g.nama_sekolah || '', g.id_sekolah || '', g.npsn || '', g.nama_lengkap || '', g.username_nisn || '', g.email || '', g.no_wa || ''].join(' ').toLowerCase();
        return hay.indexOf(qF) !== -1;
      });
    }

    function drawGuruRegTable() {
      var wrap = document.getElementById('rgGuruTableWrap');
      if (!wrap) return;
      var rows = getFilteredGurus();
      if (!rows.length) {
        wrap.innerHTML = '<div class="empty-state" style="padding:28px 16px"><i data-lucide="building-2"></i><p style="margin-top:8px">Belum ada sekolah atau guru terdaftar yang cocok dengan pencarian saat ini.</p></div>';
        refreshIcons();
        return;
      }
      wrap.innerHTML =
        '<table class="tbl">' +
          '<thead><tr>' +
            '<th>Sekolah &amp; NPSN</th>' +
            '<th>Guru / Operator</th>' +
            '<th>Kontak WA &amp; Email</th>' +
            '<th>Status</th>' +
            '<th>Terdaftar</th>' +
          '</tr></thead>' +
          '<tbody>' +
            rows.map(function (g) {
              var waDigits = g.no_wa ? normalizeWaDigits(g.no_wa) : '';
              return '<tr>' +
                '<td>' +
                  '<strong>' + esc(g.nama_sekolah || g.id_sekolah || '-') + '</strong>' +
                  '<div class="usr-contact-line">ID: <code>' + esc(g.id_sekolah || '-') + '</code>' + (g.npsn ? (' • NPSN: ' + esc(g.npsn)) : '') + '</div>' +
                '</td>' +
                '<td>' +
                  '<strong>' + esc(g.nama_lengkap || '-') + '</strong>' +
                  '<div class="usr-contact-line"><code>' + esc(g.username_nisn || '-') + '</code></div>' +
                '</td>' +
                '<td>' +
                  (waDigits
                    ? '<div><a class="usr-contact-wa" href="https://wa.me/' + esc(waDigits) + '" target="_blank" rel="noopener noreferrer">' + esc(g.no_wa || waDigits) + '</a></div>'
                    : '<span class="text-xs text-muted">-</span>') +
                  (g.email ? '<div class="usr-contact-line">' + esc(g.email) + '</div>' : '') +
                '</td>' +
                '<td><span class="badge ' + (g.status_aktif ? 'badge-ok' : 'badge-bad') + '">' + (g.status_aktif ? 'Aktif' : 'Nonaktif') + '</span></td>' +
                '<td>' + esc(fmtRegDate(g.created_at)) + '</td>' +
              '</tr>';
            }).join('') +
          '</tbody>' +
        '</table>';
      refreshIcons();
    }

    drawGuruRegTable();

    var waInp = document.getElementById('waAdminInp');
    var waPrev = document.getElementById('waAdminPreview');
    if (waInp && waPrev) {
      waInp.oninput = function () {
        var lnk = buildAdminWaLink('', waInp.value);
        waPrev.innerHTML = lnk
          ? 'Tautan aktif: <a class="usr-contact-wa" href="' + esc(lnk) + '" target="_blank" rel="noopener noreferrer">' + esc(lnk.split('?')[0]) + '</a>'
          : 'Belum diisi. Jika kosong, modal daftar menampilkan petunjuk menghubungi Admin.';
      };
    }

    var waForm = document.getElementById('waAdminForm');
    if (waForm) {
      waForm.onsubmit = function (e) {
        e.preventDefault();
        var raw = waInp ? waInp.value.trim() : '';
        var digits = raw ? normalizeWaDigits(raw) : '';
        if (raw && (digits.length < 9 || digits.length > 16)) {
          toast('Nomor WhatsApp harus berisi 9–15 digit angka yang valid.', 'err');
          return;
        }
        var btn = document.getElementById('btnSaveWaAdmin');
        runWithBtnLock(btn, 'Menyimpan...', async function () {
          var reqEpoch = ApiClient.getSessionEpoch();
          var reqToken = ApiClient.getToken();
          var r = await ApiClient.call('saveBrandingSettings', { settings: { whatsapp_admin: digits } });
          if (isStaleCall(r, reqEpoch, reqToken)) return;
          if (!r || !r.success) {
            toast((r && r.message) || 'Gagal menyimpan nomor WhatsApp Admin.', 'err');
            return;
          }
          if (state.boot && state.boot.settings) state.boot.settings.whatsapp_admin = digits;
          if (state.publicBranding && state.publicBranding.branding) state.publicBranding.branding.whatsapp_admin = digits;
          if (waInp) waInp.value = digits;
          updateLoginBrandingDom();
          toast('Nomor WhatsApp Admin berhasil disimpan.', 'ok');
          refreshBoot(true).catch(function () {});
        });
      };
    }

    var cfgKodeInp = document.getElementById('rgCfgKode');
    if (cfgKodeInp) {
      cfgKodeInp.oninput = function () {
        var pos = cfgKodeInp.selectionStart;
        cfgKodeInp.value = cfgKodeInp.value.toUpperCase().replace(/\s+/g, '');
        try { cfgKodeInp.setSelectionRange(pos, pos); } catch (err) {}
      };
    }

    var genRandBtn = document.getElementById('btnGenRandomGlobalCode');
    if (genRandBtn && cfgKodeInp) {
      genRandBtn.onclick = function () {
        var chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
        function pick(n) {
          var s = '';
          for (var i = 0; i < n; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
          return s;
        }
        cfgKodeInp.value = 'RA-' + pick(4) + '-' + pick(4);
        toast('Kode baru dibuat — klik "Simpan Kode Registrasi" untuk menerapkan.', 'info');
      };
    }

    var copyGlobalBtn = document.getElementById('btnCopyGlobalCode');
    if (copyGlobalBtn && cfgKodeInp) {
      copyGlobalBtn.onclick = function () {
        var v = (cfgKodeInp.value || '').trim();
        if (!v) { toast('Belum ada kode untuk disalin.', 'warn'); return; }
        copyTextSafe(v, 'Kode registrasi disalin: ' + v);
      };
    }

    var regGlobalForm = document.getElementById('regGlobalForm');
    if (regGlobalForm) {
      regGlobalForm.onsubmit = function (e) {
        e.preventDefault();
        var aktifEl = document.getElementById('rgCfgAktif');
        var aktif = !!(aktifEl && aktifEl.checked);
        var kodeVal = cfgKodeInp ? cfgKodeInp.value.trim().toUpperCase().replace(/\s+/g, '') : '';
        if (aktif && !kodeVal) {
          toast('Isi Kode Registrasi Global terlebih dahulu sebelum mengaktifkan pendaftaran.', 'err');
          if (cfgKodeInp) cfgKodeInp.focus();
          return;
        }
        if (kodeVal && !/^[A-Z0-9._-]{4,40}$/.test(kodeVal)) {
          toast('Kode harus 4–40 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).', 'err');
          if (cfgKodeInp) cfgKodeInp.focus();
          return;
        }
        var btn = document.getElementById('btnSaveGlobalReg');
        runWithBtnLock(btn, 'Menyimpan...', async function () {
          var reqEpoch = ApiClient.getSessionEpoch();
          var reqToken = ApiClient.getToken();
          var r = await ApiClient.call('saveGlobalRegistrationConfig', { kode: kodeVal, aktif: aktif });
          if (isStaleCall(r, reqEpoch, reqToken)) return;
          if (!r || !r.success) {
            toast((r && r.message) || 'Gagal menyimpan pengaturan kode registrasi.', 'err');
            return;
          }
          state.boot.regConfig = r.data || { kode: kodeVal, aktif: aktif };
          if (state.boot && state.boot.settings) state.boot.settings.reg_guru_aktif = aktif ? 'true' : 'false';
          if (state.publicBranding && state.publicBranding.branding) state.publicBranding.branding.reg_guru_aktif = aktif ? 'true' : 'false';
          updateLoginBrandingDom();
          toast(r.message || 'Kode registrasi global berhasil disimpan.', 'ok');
          if (document.body.contains(body)) renderManajemenUser(body, opts);
          refreshBoot(true).catch(function () {});
        });
      };
    }

    var demoCfgForm = document.getElementById('demoConfigForm');
    if (demoCfgForm) {
      demoCfgForm.onsubmit = function (e) {
        e.preventDefault();
        var demoAktifEl = document.getElementById('demoCfgAktif');
        var demoOn = !!(demoAktifEl && demoAktifEl.checked);
        var selPakets = Array.prototype.slice.call(demoCfgForm.querySelectorAll('.demo-pkt-chk:checked')).map(function (el) { return el.value; });
        var selSurveis = Array.prototype.slice.call(demoCfgForm.querySelectorAll('.demo-sv-chk:checked')).map(function (el) { return el.value; });
        var btn = document.getElementById('btnSaveDemoCfg');
        runWithBtnLock(btn, 'Menyimpan...', async function () {
          var reqEpoch = ApiClient.getSessionEpoch();
          var reqToken = ApiClient.getToken();
          var r = await ApiClient.call('saveDemoConfig', {
            aktif: demoOn,
            paket_ids: selPakets,
            survei_ids: selSurveis
          });
          if (isStaleCall(r, reqEpoch, reqToken)) return;
          if (!r || !r.success) {
            toast((r && r.message) || 'Gagal menyimpan pengaturan Mode Demo.', 'err');
            return;
          }
          var savedDemo = r.data || { aktif: demoOn, paket_ids: selPakets, survei_ids: selSurveis };
          state.boot.demoConfig = savedDemo;
          state.boot.demo_aktif = !!savedDemo.aktif;
          if (!state.publicBranding) state.publicBranding = { branding: getSettings() };
          state.publicBranding.demo_aktif = !!savedDemo.aktif;
          toast(r.message || 'Pengaturan Mode Demo berhasil disimpan.', 'ok');
          await refreshBoot(true);
          if (!isStaleCall(null, reqEpoch, reqToken) && document.body.contains(body)) renderManajemenUser(body, opts);
        });
      };
    }

    var srEl = document.getElementById('rgGuruSearchInp');
    if (srEl) {
      srEl.oninput = function () {
        state._regGuruSearch = srEl.value;
        drawGuruRegTable();
      };
    }

    var refBtn = document.getElementById('btnRefreshGlobalReg');
    if (refBtn) {
      refBtn.onclick = function () {
        runWithBtnLock(refBtn, 'Memuat...', async function () {
          var reqEpoch = ApiClient.getSessionEpoch();
          var reqToken = ApiClient.getToken();
          await refreshBoot(true);
          if (isStaleCall(null, reqEpoch, reqToken)) return;
          toast('Data sekolah & kode diperbarui.', 'ok');
          if (document.body.contains(body)) renderManajemenUser(body, opts);
        });
      };
    }

    var expBtn = document.getElementById('btnExportGuruRegXls');
    if (expBtn) {
      expBtn.onclick = function () {
        if (typeof XLSX === 'undefined') {
          toast('Library Excel belum dimuat. Coba muat ulang halaman.', 'err');
          return;
        }
        var rows = getFilteredGurus();
        if (!rows.length) {
          toast('Tidak ada data sekolah/guru untuk diekspor.', 'err');
          return;
        }
        var sheetRows = rows.map(function (g, i) {
          return {
            'No': i + 1,
            'Nama Sekolah': g.nama_sekolah || '',
            'ID Sekolah': g.id_sekolah || '',
            'NPSN': g.npsn || '',
            'Nama Guru': g.nama_lengkap || '',
            'Username': g.username_nisn || '',
            'Email': g.email || '',
            'No. WhatsApp': g.no_wa || '',
            'Status': g.status_aktif ? 'Aktif' : 'Nonaktif',
            'Terdaftar Pada': g.created_at || ''
          };
        });
        var wb = XLSX.utils.book_new();
        var ws = XLSX.utils.json_to_sheet(sheetRows);
        XLSX.utils.book_append_sheet(wb, ws, 'Sekolah_Terdaftar');
        XLSX.writeFile(wb, 'Daftar_Sekolah_Guru_Ruang_Adyna.xlsx');
        toast('File Excel daftar sekolah & guru diunduh.', 'ok');
      };
    }

    refreshIcons();
  }

  function renderManajemenUser(body, opts) {
    closeActiveUsrMenu();
    var isGuruMode = !!(opts && opts.isGuruMode);
    var curUser = state.boot.user;
    var users = state.boot.users || [];
    var rombels = state.boot.rombels || [];
    var resetReqs = state.boot.resetRequests || [];
    var activeAkunTab = (!isGuruMode && state.subTab && state.subTab.akunTab === 'codes') ? 'codes' : 'users';
    var subTabBarHtml = !isGuruMode
      ? '<div class="seg-pills usr-subtab-bar" role="tablist" aria-label="Submenu Akun dan Keamanan">' +
          '<button type="button" class="seg-pill ' + (activeAkunTab === 'users' ? 'active' : '') + '" data-usr-subtab="users"><i data-lucide="users"></i> 1. Daftar Pengguna (' + users.length + ')</button>' +
          '<button type="button" class="seg-pill ' + (activeAkunTab === 'codes' ? 'active' : '') + '" data-usr-subtab="codes"><i data-lucide="key-round"></i> 2. Kode Registrasi, Demo &amp; WA</button>' +
        '</div>'
      : '';
    if (!isGuruMode && activeAkunTab === 'codes') {
      renderActivationCodesSubtab(body, subTabBarHtml, opts);
      return;
    }

    // Kumpulkan daftar kelas unik dari rombel + data pengguna saat ini
    var kelasSet = {};
    rombels.forEach(function (r) { if (r.nama_rombel) kelasSet[r.nama_rombel] = true; });
    users.forEach(function (u) { if (u.kelas_rombel) kelasSet[u.kelas_rombel] = true; });
    var kelasOpts = Object.keys(kelasSet).sort();

    // Hitung KPI dari dataset pengguna lengkap (tidak terpengaruh filter/pencarian)
    var totalUsersAll = users.length;
    var guruCountAll = 0;
    var proktorCountAll = 0;
    var adminCountAll = 0;
    var siswaCountAll = 0;
    var nonaktifCountAll = 0;
    var wajibGantiCountAll = 0;
    var kelasSiswaSet = {};

    users.forEach(function (u) {
      var roleStr = String(u.peran || '').trim();
      if (roleStr === 'Guru') guruCountAll++;
      else if (/proktor/i.test(roleStr)) proktorCountAll++;
      else if (roleStr === 'Super Admin') adminCountAll++;
      else if (roleStr === 'Siswa') {
        siswaCountAll++;
        if (u.kelas_rombel) kelasSiswaSet[String(u.kelas_rombel).trim()] = true;
      }
      if (!u.status_aktif) nonaktifCountAll++;
      if (u.wajib_ganti_sandi) wajibGantiCountAll++;
    });

    var schoolsCountAll = ((state.boot && state.boot.schoolsSummary) || []).length;
    var guruProktorAll = guruCountAll + proktorCountAll;

    // Peta permintaan lupa kata sandi aktif per id_user (data aktual backend)
    var pendingResetMap = {};
    resetReqs.forEach(function (rq) {
      if (rq && rq.id_user) pendingResetMap[String(rq.id_user)] = rq;
    });

    // Peta login terakhir aktual hanya jika log aktivitas sudah dimuat (khusus Super Admin)
    function buildLastLoginMap() {
      var map = {};
      if (isGuruMode || !Array.isArray(state.userLogsCache)) return { loaded: false, map: map };
      state.userLogsCache.forEach(function (l) {
        if (l && (l.aksi === 'LOGIN' || l.aksi === 'LOGIN_DEMO') && l.aktor_id) {
          var uid = String(l.aktor_id);
          var ts = String(l.timestamp || '');
          if (!map[uid] || ts > map[uid]) map[uid] = ts;
        }
      });
      return { loaded: true, map: map };
    }

    var uf = state.userFilter || { sek: '', role: '', status: '', q: '' };
    if (isGuruMode) {
      uf.sek = '';
      if (uf.role && uf.role !== 'Siswa') uf.role = '';
    }

    var reqCardHtml = resetReqs.length
      ? '<div class="card usr-req-card">' +
          '<div class="card-head" style="margin-bottom:8px"><h3>🔔 Permintaan Lupa Kata Sandi (' + resetReqs.length + ')</h3><span class="badge badge-warn">Otomatis hilang setelah direset</span></div>' +
          '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Username / NISN</th><th>Nama</th>' + (!isGuruMode ? '<th>Sekolah</th>' : '') + '<th>Waktu &amp; Catatan</th><th>Aksi</th></tr></thead><tbody>' +
          resetReqs.map(function (rq) {
            return '<tr>' +
              '<td><code>' + esc(rq.username_nisn) + '</code></td>' +
              '<td><b>' + esc(rq.nama_lengkap) + '</b> <span class="badge badge-draft">' + esc(rq.peran) + '</span>' + (rq.kelas_rombel ? ' (' + esc(rq.kelas_rombel) + ')' : '') + '</td>' +
              (!isGuruMode ? '<td>' + esc(rq.nama_sekolah || '-') + '</td>' : '') +
              '<td class="text-sm">' + esc(fmtShortTime(rq.waktu)) + (rq.catatan ? ' • ' + esc(rq.catatan) : '') + '</td>' +
              '<td>' + (rq.id_user ? '<button type="button" class="btn btn-primary btn-sm" data-req-rst="' + esc(rq.id_user) + '">Buat Sandi Sementara</button>' : '<span class="badge badge-draft">Belum terdaftar</span>') + '</td>' +
            '</tr>';
          }).join('') +
          '</tbody></table></div>' +
        '</div>'
      : '';

    var kpiHtml =
      '<div class="usr-kpi-grid" aria-label="Ringkasan Akun Pengguna">' +
        '<div class="usr-kpi-card is-blue">' +
          '<div class="usr-kpi-ico"><i data-lucide="users"></i></div>' +
          '<div class="usr-kpi-body">' +
            '<div class="usr-kpi-val">' + totalUsersAll + '</div>' +
            '<div class="usr-kpi-lbl">Total Pengguna</div>' +
            '<div class="usr-kpi-sub">' + (isGuruMode ? (resetReqs.length + ' permohonan reset aktif') : (adminCountAll + ' Super Admin • ' + schoolsCountAll + ' sekolah')) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="usr-kpi-card is-purple">' +
          '<div class="usr-kpi-ico"><i data-lucide="user-check"></i></div>' +
          '<div class="usr-kpi-body">' +
            '<div class="usr-kpi-val">' + guruProktorAll + '</div>' +
            '<div class="usr-kpi-lbl">Guru &amp; Proktor</div>' +
            '<div class="usr-kpi-sub">' + guruCountAll + ' Guru • ' + proktorCountAll + ' Proktor</div>' +
          '</div>' +
        '</div>' +
        '<div class="usr-kpi-card is-green">' +
          '<div class="usr-kpi-ico"><i data-lucide="graduation-cap"></i></div>' +
          '<div class="usr-kpi-body">' +
            '<div class="usr-kpi-val">' + siswaCountAll + '</div>' +
            '<div class="usr-kpi-lbl">Total Siswa</div>' +
            '<div class="usr-kpi-sub">' + Object.keys(kelasSiswaSet).length + ' kelas siswa terdaftar</div>' +
          '</div>' +
        '</div>' +
        '<div class="usr-kpi-card is-rose">' +
          '<div class="usr-kpi-ico"><i data-lucide="user-x"></i></div>' +
          '<div class="usr-kpi-body">' +
            '<div class="usr-kpi-val">' + nonaktifCountAll + '</div>' +
            '<div class="usr-kpi-lbl">Akun Nonaktif</div>' +
            '<div class="usr-kpi-sub">' + wajibGantiCountAll + ' wajib ganti sandi</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    var isDemoUsrMgmt = !!(curUser && curUser.is_demo);
    body.innerHTML =
      '<div class="usr-shell">' +
        subTabBarHtml +
        (isDemoUsrMgmt ? '<div class="badge badge-warn" style="padding:10px 14px;border-radius:10px;white-space:normal;display:flex"><b>Mode Demo Baca-Saja:</b> Tambah, impor massal, edit, reset sandi, dan hapus akun dinonaktifkan untuk melindungi data sampel.</div>' : '') +
        reqCardHtml +
        kpiHtml +
        '<div class="card usr-toolbar-card">' +
          '<div class="usr-head-row">' +
            '<div class="usr-head-title">' +
              '<h3>' + (isGuruMode ? 'Daftar Siswa Sekolah' : 'B. Manajemen Akun &amp; Keamanan') + '</h3>' +
              '<p>' + (isGuruMode ? 'Kelola data siswa, impor massal, dan keamanan sandi khusus sekolah Anda.' : 'Kelola seluruh pengguna, hak akses peran, status akun, serta kontrol keamanan sesi.') + '</p>' +
            '</div>' +
            '<div class="usr-actions-group">' +
              '<button type="button" class="btn btn-sm" id="btnCetakKartuPeserta"' + (siswaCountAll ? '' : ' disabled') + ' title="Unduh atau cetak kartu peserta ujian seluruh siswa / per kelas"><i data-lucide="id-card"></i> Cetak Kartu Peserta</button>' +
              '<button type="button" class="btn btn-amber btn-sm" id="btnResetMassalKelas"' + (isDemoUsrMgmt ? ' disabled' : '') + '><i data-lucide="key-round"></i> Reset Sandi Massal per Kelas</button>' +
              '<button type="button" class="btn btn-navy btn-sm" id="btnImporUserXls"' + (isDemoUsrMgmt ? ' disabled' : '') + '><i data-lucide="file-spreadsheet"></i> Impor Excel ' + (isGuruMode ? 'Siswa' : 'Pengguna') + '</button>' +
              '<button type="button" class="btn btn-primary btn-sm" id="btnAddUser"' + (isDemoUsrMgmt ? ' disabled' : '') + '>+ Tambah ' + (isGuruMode ? 'Siswa' : 'Akun / Pengguna') + '</button>' +
            '</div>' +
          '</div>' +
          '<div class="usr-filter-bar">' +
            (!isGuruMode
              ? '<div class="usr-filter-field"><label for="usrFilterSek">Sekolah</label><select class="select" id="usrFilterSek">' + schoolOptionsHtml(uf.sek) + '</select></div>'
              : '') +
            '<div class="usr-filter-field"><label for="usrFilterRole">Peran</label><select class="select" id="usrFilterRole">' +
              '<option value="">Semua Peran</option>' +
              (isGuruMode
                ? '<option value="Siswa" ' + (uf.role === 'Siswa' ? 'selected' : '') + '>Siswa</option>'
                : '<option value="Super Admin" ' + (uf.role === 'Super Admin' ? 'selected' : '') + '>Super Admin</option><option value="Guru" ' + (uf.role === 'Guru' ? 'selected' : '') + '>Guru</option><option value="Siswa" ' + (uf.role === 'Siswa' ? 'selected' : '') + '>Siswa</option>') +
            '</select></div>' +
            '<div class="usr-filter-field"><label for="usrFilterStatus">Status Akun</label><select class="select" id="usrFilterStatus">' +
              '<option value="">Semua Status</option>' +
              '<option value="active" ' + (uf.status === 'active' ? 'selected' : '') + '>Aktif</option>' +
              '<option value="inactive" ' + (uf.status === 'inactive' ? 'selected' : '') + '>Nonaktif</option>' +
              '<option value="force_pw" ' + (uf.status === 'force_pw' ? 'selected' : '') + '>Wajib Ganti Sandi</option>' +
            '</select></div>' +
            '<div class="usr-filter-field"><label for="usrSearchBox">Pencarian</label><input class="input" id="usrSearchBox" value="' + esc(uf.q) + '" placeholder="Cari nama, username, NISN, atau kelas..."></div>' +
          '</div>' +
          '<div class="usr-filter-meta">' +
            '<span id="usrResultMeta">Memuat data pengguna...</span>' +
            '<button type="button" class="btn btn-sm" id="btnResetUsrFilter" style="display:none"><i data-lucide="rotate-ccw"></i> Reset Filter</button>' +
          '</div>' +
        '</div>' +
        '<div class="card usr-tbl-card"><div id="usrTblWrap"></div></div>' +
        (!isGuruMode
          ? '<div class="card usr-logs-card"><div class="card-head"><div><h3>Riwayat Reset Sandi &amp; Aktivitas Akun</h3><p class="text-sm text-muted" style="margin:2px 0 0">Data audit aktual dari Log_Aktivitas_Akun (sekaligus memperbarui kolom Login terakhir pada tabel di atas).</p></div><button type="button" class="btn btn-sm" id="btnLoadLogs"><i data-lucide="history"></i> ' + (Array.isArray(state.userLogsCache) ? 'Muat Ulang Riwayat' : 'Muat Riwayat Terbaru') + '</button></div><div id="logsArea" class="text-muted text-sm"></div></div>'
          : '') +
      '</div>';

    function openAccountActionConfirmModal(cfg) {
      var u = cfg.user;
      var sekName = u.nama_sekolah || (u.id_sekolah === 'PUSAT' ? 'Pusat' : (u.id_sekolah || '-'));
      openModal(
        cfg.title,
        '<div class="usr-conf-warn ' + (cfg.danger ? 'is-danger' : '') + '">' +
          '<i data-lucide="alert-triangle"></i>' +
          '<div>' + cfg.warningHtml + '</div>' +
        '</div>' +
        '<div class="usr-conf-summary">' +
          '<div class="usr-conf-row"><span>Nama Lengkap</span><strong>' + esc(u.nama_lengkap) + '</strong></div>' +
          '<div class="usr-conf-row"><span>Username / NISN</span><code>' + esc(u.username_nisn) + '</code></div>' +
          '<div class="usr-conf-row"><span>Peran &amp; Kelas</span><strong>' + esc(u.peran) + (u.kelas_rombel ? (' • ' + esc(u.kelas_rombel)) : '') + '</strong></div>' +
          (!isGuruMode ? '<div class="usr-conf-row"><span>Sekolah</span><strong>' + esc(sekName) + '</strong></div>' : '') +
        '</div>' +
        (cfg.extraHtml || '') +
        (cfg.requireCheckLabel
          ? '<label class="usr-conf-check"><input type="checkbox" id="usrActAckChk"><span>' + esc(cfg.requireCheckLabel) + '</span></label>'
          : '') +
        '<div id="usrActConfErr" class="field-err mb-12"></div>' +
        '<div class="row" style="justify-content:flex-end;gap:8px;flex-wrap:wrap">' +
          '<button type="button" class="btn" id="usrActCancelBtn">Batal</button>' +
          '<button type="button" class="btn ' + (cfg.danger ? 'btn-danger' : 'btn-primary') + '" id="usrActConfirmBtn"' + (cfg.requireCheckLabel ? ' disabled' : '') + '>' + esc(cfg.confirmLabel) + '</button>' +
        '</div>',
        null,
        false
      );
      document.getElementById('usrActCancelBtn').onclick = closeModal;
      var confBtn = document.getElementById('usrActConfirmBtn');
      var ackEl = document.getElementById('usrActAckChk');
      if (ackEl && confBtn) {
        ackEl.onchange = function () {
          confBtn.disabled = !ackEl.checked;
        };
      }
      var errEl = document.getElementById('usrActConfErr');
      confBtn.onclick = async function () {
        if (cfg.requireCheckLabel && ackEl && !ackEl.checked) return;
        errEl.textContent = '';
        if (typeof cfg.onValidate === 'function') {
          var vErr = cfg.onValidate();
          if (vErr) {
            errEl.textContent = vErr;
            return;
          }
        }
        var reqEpoch = ApiClient.getSessionEpoch();
        var reqToken = ApiClient.getToken();
        confBtn.disabled = true;
        var origText = confBtn.textContent;
        confBtn.textContent = 'Memproses...';
        var r = await cfg.onConfirm();
        if (isStaleCall(r, reqEpoch, reqToken)) return;
        confBtn.disabled = cfg.requireCheckLabel ? !(ackEl && ackEl.checked) : false;
        confBtn.textContent = origText;
        if (!r || !r.success) {
          var msg = (r && r.message) ? r.message : 'Gagal memproses permintaan.';
          if (document.body.contains(errEl)) errEl.textContent = msg;
          toast(msg, 'err');
          return;
        }
        closeModal();
        if (typeof cfg.onSuccess === 'function') await cfg.onSuccess(r);
      };
    }

    function executeIndividualReset(u) {
      var isTargetSiswa = (String(u.peran || '') === 'Siswa');
      openAccountActionConfirmModal({
        title: isTargetSiswa ? 'Reset / Atur Kata Sandi Siswa' : 'Konfirmasi Reset Kata Sandi',
        user: u,
        danger: false,
        confirmLabel: 'Simpan & Reset Sandi',
        warningHtml: isTargetSiswa
          ? 'Anda dapat <b>menentukan sendiri kata sandi baru</b> untuk siswa ini atau mengosongkannya agar dibuat otomatis (8 karakter acak). Siswa langsung login tanpa diminta ganti sandi.'
          : 'Sistem akan membuat <b>kata sandi sementara baru (8 karakter)</b> jika dikosongkan, mewajibkan pengguna mengganti sandi saat login berikutnya, dan mencabut sesi token yang aktif.',
        extraHtml: renderPasswordField(
          'rstCustomPassInp',
          isTargetSiswa ? 'Kata Sandi Baru untuk Siswa (Opsional, min. 6 karakter)' : 'Kata Sandi Baru (Opsional, min. 6 karakter)',
          'Ketik sandi pilihan Anda atau kosongkan untuk acak otomatis',
          'autocomplete="new-password"'
        ),
        onValidate: function () {
          var v = String((document.getElementById('rstCustomPassInp') || {}).value || '').trim();
          if (v && v.length < 6) return 'Kata sandi baru minimal 6 karakter (atau kosongkan untuk acak otomatis).';
          return '';
        },
        onConfirm: function () {
          var v = String((document.getElementById('rstCustomPassInp') || {}).value || '').trim();
          return ApiClient.call('resetUserPassword', { id_user: u.id_user, newPassword: v });
        },
        onSuccess: async function (r) {
          var noForce = !!(r.data && r.data.wajib_ganti_sandi === false);
          showOneTimeSlipsModal(
            [r.data],
            noForce ? 'Kartu Login Siswa (Sandi Baru)' : 'Kata Sandi Sementara (Sekali Tampil)',
            { noForceChange: noForce }
          );
          await refreshBoot(true);
          renderRoutePage();
        }
      });
    }

    function executeToggleStatus(u) {
      var nextActive = !u.status_aktif;
      openAccountActionConfirmModal({
        title: nextActive ? 'Konfirmasi Aktifkan Akun' : 'Konfirmasi Nonaktifkan Akun',
        user: u,
        danger: !nextActive,
        confirmLabel: nextActive ? 'Ya, Aktifkan Akun' : 'Ya, Nonaktifkan Akun',
        warningHtml: nextActive
          ? 'Akun ini akan diaktifkan kembali sehingga pengguna dapat masuk ke portal menggunakan kredensialnya.'
          : 'Menonaktifkan akun akan <b>memblokir akses login</b> pengguna dan mencabut token sesi aktifnya.',
        onConfirm: function () {
          return ApiClient.call('toggleUserStatus', { id_user: u.id_user, status_aktif: nextActive });
        },
        onSuccess: async function (r) {
          toast(r.message || 'Status akun diperbarui.');
          await refreshBoot(true);
          renderRoutePage();
        }
      });
    }

    function executeTerminateSession(u) {
      openAccountActionConfirmModal({
        title: 'Konfirmasi Akhiri Sesi Login',
        user: u,
        danger: true,
        confirmLabel: 'Ya, Akhiri Sesi',
        warningHtml: 'Versi token sesi pengguna akan dinaikkan sehingga <b>seluruh token login saat ini langsung kedaluwarsa</b>. Pengguna harus masuk ulang.',
        onConfirm: function () {
          return ApiClient.call('terminateUserSession', { id_user: u.id_user });
        },
        onSuccess: async function (r) {
          toast(r.message || 'Sesi pengguna diakhiri.');
          await refreshBoot(true);
          renderRoutePage();
        }
      });
    }

    function executeDeleteUser(u) {
      if (!u) return;
      if (isGuruMode && (String(u.peran || '') !== 'Siswa' || String(u.id_sekolah || '') !== String(curUser.id_sekolah || ''))) {
        toast('Guru hanya dapat menghapus akun Siswa sekolah Anda sendiri.', 'warn');
        return;
      }
      if (String(u.id_user) === String(curUser.id_user) || String(u.id_user) === 'DARURAT') {
        toast('Akun yang sedang aktif digunakan atau akses darurat tidak dapat dihapus.', 'warn');
        return;
      }
      var superAllCount = users.filter(function (x) { return String(x.peran || '') === 'Super Admin'; }).length;
      var superActiveCount = users.filter(function (x) { return String(x.peran || '') === 'Super Admin' && !!x.status_aktif; }).length;
      if (String(u.peran || '') === 'Super Admin' && (superAllCount <= 1 || (!!u.status_aktif && superActiveCount <= 1))) {
        toast('Tidak dapat menghapus satu-satunya Super Admin aktif agar pengelolaan pusat tidak terkunci.', 'warn');
        return;
      }
      openAccountActionConfirmModal({
        title: 'Konfirmasi Hapus Pengguna Permanen',
        user: u,
        danger: true,
        confirmLabel: 'Ya, Hapus Akun',
        requireCheckLabel: 'Saya memahami akun ini dihapus permanen dan tidak bisa login lagi (riwayat nilai yang ada tetap disimpan).',
        warningHtml: 'Akun akan <b>dihapus permanen dari daftar pengguna</b> dan seluruh sesi loginnya langsung dicabut. Jika hanya ingin memblokir login sementara tanpa menghapus akun, pilih <b>Nonaktifkan Akun</b>.',
        onConfirm: function () {
          return ApiClient.call('deleteUser', { id_user: u.id_user });
        },
        onSuccess: async function (r) {
          toast(r.message || 'Akun pengguna berhasil dihapus.');
          await refreshBoot(true);
          renderRoutePage();
        }
      });
    }

    function openUserFloatingMenu(triggerBtn, targetUser) {
      var existingForUser = document.getElementById('usrFloatingMenu');
      var wasSameTrigger = !!(existingForUser && existingForUser.getAttribute('data-owner-btn') === targetUser.id_user);
      closeActiveUsrMenu();
      if (wasSameTrigger) return;

      var canDeleteTarget =
        String(targetUser.id_user) !== String(curUser.id_user) &&
        String(targetUser.id_user) !== 'DARURAT' &&
        (!isGuruMode || (String(targetUser.peran || '') === 'Siswa' && String(targetUser.id_sekolah || '') === String(curUser.id_sekolah || '')));

      triggerBtn.setAttribute('aria-expanded', 'true');
      var menu = document.createElement('div');
      menu.id = 'usrFloatingMenu';
      menu.className = 'usr-floating-menu';
      menu.setAttribute('role', 'menu');
      menu.setAttribute('data-owner-btn', String(targetUser.id_user));
      menu.innerHTML =
        '<div class="usr-menu-head">' +
          '<strong>' + esc(targetUser.nama_lengkap) + '</strong>' +
          '<small>' + esc(targetUser.username_nisn) + '</small>' +
        '</div>' +
        '<button type="button" class="usr-menu-item" role="menuitem" data-u-rst="' + esc(targetUser.id_user) + '">' +
          '<i data-lucide="key-round"></i><span>Reset Sandi Sementara</span>' +
        '</button>' +
        '<button type="button" class="usr-menu-item" role="menuitem" data-u-tog="' + esc(targetUser.id_user) + '" data-u-st="' + (targetUser.status_aktif ? '0' : '1') + '">' +
          '<i data-lucide="' + (targetUser.status_aktif ? 'user-x' : 'user-check') + '"></i>' +
          '<span>' + (targetUser.status_aktif ? 'Nonaktifkan Akun' : 'Aktifkan Akun') + '</span>' +
        '</button>' +
        '<div class="usr-menu-sep" role="separator"></div>' +
        '<button type="button" class="usr-menu-item is-danger" role="menuitem" data-u-kick="' + esc(targetUser.id_user) + '">' +
          '<i data-lucide="log-out"></i><span>Akhiri Sesi Login</span>' +
        '</button>' +
        (canDeleteTarget
          ? '<button type="button" class="usr-menu-item is-danger" role="menuitem" data-u-del="' + esc(targetUser.id_user) + '">' +
              '<i data-lucide="trash-2"></i><span>Hapus Akun</span>' +
            '</button>'
          : '');

      document.body.appendChild(menu);
      refreshIcons();

      var rect = triggerBtn.getBoundingClientRect();
      var menuW = menu.offsetWidth || 218;
      var menuH = menu.offsetHeight || 160;
      var vw = window.innerWidth || document.documentElement.clientWidth;
      var vh = window.innerHeight || document.documentElement.clientHeight;

      var left = rect.right - menuW;
      if (left < 8) left = Math.max(8, rect.left);
      if (left + menuW > vw - 8) left = Math.max(8, vw - menuW - 8);

      var top = rect.bottom + 6;
      if (top + menuH > vh - 8 && rect.top - menuH - 6 >= 8) {
        top = rect.top - menuH - 6;
      } else if (top + menuH > vh - 8) {
        top = Math.max(8, vh - menuH - 8);
      }

      menu.style.left = Math.round(left) + 'px';
      menu.style.top = Math.round(top) + 'px';

      var onDocPointerDown = function (ev) {
        if (!menu.contains(ev.target) && !triggerBtn.contains(ev.target)) {
          closeActiveUsrMenu();
        }
      };
      var onDocKeyDown = function (ev) {
        if (ev.key === 'Escape') {
          closeActiveUsrMenu();
          triggerBtn.focus();
        }
      };
      var onScrollOrResize = function () {
        closeActiveUsrMenu();
      };

      document.addEventListener('pointerdown', onDocPointerDown, true);
      document.addEventListener('keydown', onDocKeyDown, true);
      document.addEventListener('scroll', onScrollOrResize, true);
      window.addEventListener('resize', onScrollOrResize);

      activeUsrMenuCleanup = function () {
        triggerBtn.setAttribute('aria-expanded', 'false');
        document.removeEventListener('pointerdown', onDocPointerDown, true);
        document.removeEventListener('keydown', onDocKeyDown, true);
        document.removeEventListener('scroll', onScrollOrResize, true);
        window.removeEventListener('resize', onScrollOrResize);
        if (menu && menu.parentNode) menu.parentNode.removeChild(menu);
      };

      menu.querySelector('[data-u-rst]').onclick = function () {
        closeActiveUsrMenu();
        executeIndividualReset(targetUser);
      };
      menu.querySelector('[data-u-tog]').onclick = function () {
        closeActiveUsrMenu();
        executeToggleStatus(targetUser);
      };
      menu.querySelector('[data-u-kick]').onclick = function () {
        closeActiveUsrMenu();
        executeTerminateSession(targetUser);
      };
      var delMenuItem = menu.querySelector('[data-u-del]');
      if (delMenuItem) {
        delMenuItem.onclick = function () {
          closeActiveUsrMenu();
          executeDeleteUser(targetUser);
        };
      }
    }

    function drawUserTable() {
      closeActiveUsrMenu();
      var sekEl = document.getElementById('usrFilterSek');
      var roleEl = document.getElementById('usrFilterRole');
      var statusEl = document.getElementById('usrFilterStatus');
      var searchEl = document.getElementById('usrSearchBox');

      var sekF = sekEl ? sekEl.value : '';
      var roleF = roleEl ? roleEl.value : '';
      var statusF = statusEl ? statusEl.value : '';
      var qRaw = searchEl ? searchEl.value : '';
      var qF = qRaw.toLowerCase().trim();

      state.userFilter = { sek: sekF, role: roleF, status: statusF, q: qRaw };

      var hasFilter = !!(sekF || roleF || statusF || qF);
      var resetFilterBtn = document.getElementById('btnResetUsrFilter');
      if (resetFilterBtn) resetFilterBtn.style.display = hasFilter ? 'inline-flex' : 'none';

      var shown = users.filter(function (u) {
        if (sekF && String(u.id_sekolah || '') !== sekF) return false;
        if (roleF && u.peran !== roleF) return false;
        if (statusF === 'active' && !u.status_aktif) return false;
        if (statusF === 'inactive' && u.status_aktif) return false;
        if (statusF === 'force_pw' && !u.wajib_ganti_sandi) return false;
        if (qF && (String(u.nama_lengkap) + ' ' + String(u.username_nisn) + ' ' + String(u.kelas_rombel || '') + ' ' + String(u.nama_sekolah || '') + ' ' + (!isGuruMode ? ((u.email || '') + ' ' + (u.no_wa || '') + ' ' + (u.npsn || '')) : '')).toLowerCase().indexOf(qF) === -1) return false;
        return true;
      });

      var metaEl = document.getElementById('usrResultMeta');
      if (metaEl) {
        metaEl.textContent = 'Menampilkan ' + shown.length + ' dari ' + users.length + ' akun pengguna' + (hasFilter ? ' (terfilter)' : '');
      }

      var loginInfo = buildLastLoginMap();
      var wrap = document.getElementById('usrTblWrap');
      wrap.innerHTML = shown.length
        ? '<div class="tbl-wrap"><table class="tbl usr-tbl"><thead><tr><th>Username / NISN</th><th>Nama Lengkap</th><th>Peran</th>' + (!isGuruMode ? '<th>Sekolah</th>' : '') + '<th>Kelas</th><th>Kata Sandi</th><th>Status</th><th>Informasi Keamanan</th><th>Aksi</th></tr></thead><tbody>' +
          shown.map(function (u) {
            var disableManage = !!isDemoUsrMgmt || (isGuruMode && (u.peran === 'Guru' || u.peran === 'Super Admin'));
            var sekLabel = u.nama_sekolah || (u.id_sekolah === 'PUSAT' ? 'Pusat' : (u.id_sekolah || '-'));
            var roleBadgeCls = u.peran === 'Super Admin' ? 'badge-purple' : (u.peran === 'Guru' ? 'badge-info' : 'badge-draft');
            var uidStr = String(u.id_user || '');
            var hasBackendLogin = Object.prototype.hasOwnProperty.call(u, 'last_login');
            var logTs = loginInfo.loaded ? String(loginInfo.map[uidStr] || '') : '';
            var uLoginTs = String(u.last_login || '');
            var lastLoginTs = (logTs && (!uLoginTs || logTs > uLoginTs)) ? logTs : uLoginTs;
            var lastLoginTxt = lastLoginTs
              ? fmtShortTime(lastLoginTs)
              : ((hasBackendLogin || loginInfo.loaded) ? 'Belum pernah login' : 'Belum tercatat');
            var hasResetReq = !!pendingResetMap[uidStr];
            var tokenVer = u.versi_sesi ? ('Token v' + esc(u.versi_sesi)) : '-';

            var waDigits = (!isGuruMode && u.no_wa) ? normalizeWaDigits(u.no_wa) : '';
            var contactLineHtml = (!isGuruMode && (waDigits || u.email))
              ? '<div class="usr-contact-line">' +
                  (waDigits ? '<a class="usr-contact-wa" href="https://wa.me/' + esc(waDigits) + '" target="_blank" rel="noopener noreferrer">' + esc(u.no_wa || waDigits) + '</a>' : '') +
                  (waDigits && u.email ? ' • ' : '') +
                  (u.email ? esc(u.email) : '') +
                '</div>'
              : '';
            var npsnLineHtml = (!isGuruMode && u.npsn)
              ? '<div class="usr-contact-line">NPSN: ' + esc(u.npsn) + '</div>'
              : '';

            var stuPassRaw = (String(u.peran || '') === 'Siswa' && !u.is_demo) ? String(u.sandi_kartu || '').trim() : '';
            var passCellHtml = '';
            if (String(u.peran || '') !== 'Siswa' || u.is_demo) {
              passCellHtml = '<span class="text-xs text-muted">Terenkripsi</span>';
            } else if (stuPassRaw) {
              passCellHtml =
                '<div class="row" style="gap:5px;flex-wrap:nowrap;align-items:center">' +
                  '<code class="stu-pw-code" data-pw-val="' + esc(stuPassRaw) + '" data-pw-vis="1" style="font-weight:700">' + esc(stuPassRaw) + '</code>' +
                  '<button type="button" class="btn btn-sm" data-pw-toggle style="height:26px;padding:0 6px" title="Sembunyikan / tampilkan sandi" aria-label="Sembunyikan atau tampilkan sandi"><i data-lucide="eye-off" style="width:13px;height:13px"></i></button>' +
                  '<button type="button" class="btn btn-sm" data-pw-copy="' + esc(stuPassRaw) + '" style="height:26px;padding:0 6px" title="Salin kata sandi" aria-label="Salin kata sandi"><i data-lucide="copy" style="width:13px;height:13px"></i></button>' +
                '</div>';
            } else {
              passCellHtml =
                '<div class="row" style="gap:6px;flex-wrap:nowrap;align-items:center">' +
                  '<span class="text-xs text-muted" title="Simpan ulang sandi siswa ini sekali agar tersimpan dan tampil di tabel serta kartu peserta">Belum tercatat</span>' +
                  (!disableManage ? '<button type="button" class="btn btn-sm" data-u-setpw="' + esc(u.id_user) + '" style="height:24px;padding:0 7px;font-size:11.5px">Atur Sandi</button>' : '') +
                '</div>';
            }

            return '<tr>' +
              '<td><code>' + esc(u.username_nisn) + '</code></td>' +
              '<td><div class="usr-name-cell"><strong>' + esc(u.nama_lengkap) + '</strong>' + contactLineHtml + '</div></td>' +
              '<td><span class="badge ' + roleBadgeCls + '">' + esc(u.peran) + '</span></td>' +
              (!isGuruMode ? '<td><span class="badge ' + (u.id_sekolah === 'PUSAT' ? 'badge-purple' : 'badge-draft') + '">' + esc(sekLabel) + '</span>' + npsnLineHtml + '</td>' : '') +
              '<td>' + esc(u.kelas_rombel || '-') + '</td>' +
              '<td>' + passCellHtml + '</td>' +
              '<td><span class="badge ' + (u.status_aktif ? 'badge-ok' : 'badge-bad') + '">' + (u.status_aktif ? 'Aktif' : 'Nonaktif') + '</span></td>' +
              '<td><div class="usr-sec-cell">' +
                '<div class="usr-sec-badges">' +
                  (u.wajib_ganti_sandi ? '<span class="badge badge-warn">Wajib Ganti Sandi</span>' : '<span class="badge badge-draft">Sandi Normal</span>') +
                  (hasResetReq ? '<span class="badge badge-warn">Minta Reset</span>' : '') +
                '</div>' +
                '<div class="usr-sec-line">Login terakhir: <b>' + esc(lastLoginTxt) + '</b></div>' +
                '<div class="usr-sec-line">Versi sesi: <b>' + tokenVer + '</b></div>' +
              '</div></td>' +
              '<td>' + (disableManage
                ? '<span class="text-sm text-muted">' + (isDemoUsrMgmt ? 'Mode Demo' : 'Akun Guru') + '</span>'
                : '<div class="usr-act-cell">' +
                    '<button type="button" class="btn btn-sm" data-u-edit="' + esc(u.id_user) + '">Edit</button>' +
                    '<button type="button" class="btn btn-sm usr-kebab-btn" data-u-menu="' + esc(u.id_user) + '" aria-haspopup="menu" aria-expanded="false" aria-label="Tindakan lainnya untuk ' + esc(u.nama_lengkap) + '" title="Tindakan keamanan &amp; hapus akun"><i data-lucide="more-vertical"></i></button>' +
                  '</div>') +
              '</td>' +
            '</tr>';
          }).join('') +
          '</tbody></table></div>'
        : '<div class="empty-state"><p>Belum ada data pengguna yang cocok dengan filter atau pencarian saat ini.</p></div>';

      wrap.querySelectorAll('[data-pw-toggle]').forEach(function (btn) {
        btn.onclick = function () {
          var codeEl = btn.parentNode && btn.parentNode.querySelector('.stu-pw-code');
          if (!codeEl) return;
          var isVis = codeEl.getAttribute('data-pw-vis') === '1';
          var rawVal = codeEl.getAttribute('data-pw-val') || '';
          codeEl.setAttribute('data-pw-vis', isVis ? '0' : '1');
          codeEl.textContent = isVis ? '••••••' : rawVal;
          btn.innerHTML = '<i data-lucide="' + (isVis ? 'eye' : 'eye-off') + '" style="width:13px;height:13px"></i>';
          refreshIcons();
        };
      });
      wrap.querySelectorAll('[data-pw-copy]').forEach(function (btn) {
        btn.onclick = function () {
          var val = btn.getAttribute('data-pw-copy') || '';
          if (!val) return;
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(val).then(function () {
              toast('Kata sandi siswa disalin.', 'ok');
            }).catch(function () { toast('Gagal menyalin otomatis.', 'warn'); });
          } else {
            try {
              var ta = document.createElement('textarea');
              ta.value = val;
              ta.style.position = 'fixed';
              ta.style.opacity = '0';
              document.body.appendChild(ta);
              ta.select();
              document.execCommand('copy');
              document.body.removeChild(ta);
              toast('Kata sandi siswa disalin.', 'ok');
            } catch (e) {
              toast('Gagal menyalin otomatis.', 'warn');
            }
          }
        };
      });
      wrap.querySelectorAll('[data-u-edit]').forEach(function (b) {
        b.onclick = function () {
          closeActiveUsrMenu();
          openUserModal(users.find(function (x) { return x.id_user === b.getAttribute('data-u-edit'); }), isGuruMode);
        };
      });
      wrap.querySelectorAll('[data-u-setpw]').forEach(function (b) {
        b.onclick = function () {
          closeActiveUsrMenu();
          var targetStu = users.find(function (x) { return x.id_user === b.getAttribute('data-u-setpw'); });
          if (!targetStu) return;
          openUserModal(targetStu, isGuruMode);
          var pwInp = document.getElementById('ufPass');
          if (pwInp) {
            pwInp.focus();
            pwInp.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        };
      });
      wrap.querySelectorAll('[data-u-menu]').forEach(function (b) {
        b.onclick = function () {
          var targetUser = users.find(function (x) { return x.id_user === b.getAttribute('data-u-menu'); });
          if (targetUser) openUserFloatingMenu(b, targetUser);
        };
      });
      refreshIcons();
    }

    function renderAccountLogsTable() {
      var area = document.getElementById('logsArea');
      if (!area) return;
      if (!Array.isArray(state.userLogsCache)) {
        area.innerHTML = 'Klik <b>Muat Riwayat Terbaru</b> untuk melihat audit aktivitas akun &amp; waktu login terakhir aktual.';
        return;
      }
      if (!state.userLogsCache.length) {
        area.innerHTML = '<div class="empty-state"><p>Belum ada catatan aktivitas di Log_Aktivitas_Akun.</p></div>';
        return;
      }
      area.innerHTML = '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Waktu</th><th>Aktor</th><th>Aksi</th><th>Target</th><th>Keterangan</th></tr></thead><tbody>' +
        state.userLogsCache.map(function (l) {
          var aksiStr = String(l.aksi || '');
          var badgeCls = /RESET|AKHIRI|NONAKTIF|LOCKOUT|HAPUS/i.test(aksiStr)
            ? 'badge-warn'
            : (/LOGIN/i.test(aksiStr) ? 'badge-info' : 'badge-draft');
          return '<tr><td>' + esc(fmtShortTime(l.timestamp)) + '</td><td><code>' + esc(l.aktor_id) + '</code></td><td><span class="badge ' + badgeCls + '">' + esc(aksiStr) + '</span></td><td><code>' + esc(l.target_id) + '</code></td><td>' + esc(l.keterangan) + '</td></tr>';
        }).join('') +
      '</tbody></table></div>';
    }

    if (document.getElementById('usrFilterSek')) document.getElementById('usrFilterSek').onchange = drawUserTable;
    document.getElementById('usrFilterRole').onchange = drawUserTable;
    document.getElementById('usrFilterStatus').onchange = drawUserTable;
    document.getElementById('usrSearchBox').oninput = drawUserTable;
    document.getElementById('btnResetUsrFilter').onclick = function () {
      if (document.getElementById('usrFilterSek')) document.getElementById('usrFilterSek').value = '';
      document.getElementById('usrFilterRole').value = '';
      document.getElementById('usrFilterStatus').value = '';
      document.getElementById('usrSearchBox').value = '';
      drawUserTable();
    };
    drawUserTable();
    renderAccountLogsTable();

    body.querySelectorAll('[data-req-rst]').forEach(function (b) {
      b.onclick = function () {
        var reqId = b.getAttribute('data-req-rst');
        var uTarget = users.find(function (x) { return String(x.id_user) === String(reqId); });
        if (uTarget) {
          executeIndividualReset(uTarget);
        }
      };
    });

    document.getElementById('btnAddUser').onclick = function () { openUserModal(null, isGuruMode); };

    var btnKartuPeserta = document.getElementById('btnCetakKartuPeserta');
    if (btnKartuPeserta) {
      btnKartuPeserta.onclick = function () {
        openKartuPesertaModal(users, isGuruMode);
      };
    }

    document.getElementById('btnResetMassalKelas').onclick = function () {
      // Bangun indeks sekolah aktual dari data siswa & ringkasan sekolah
      var schoolMap = {};
      ((state.boot && state.boot.schoolsSummary) || []).forEach(function (sk) {
        schoolMap[String(sk.id_sekolah)] = sk.nama_sekolah || sk.id_sekolah;
      });
      users.forEach(function (u) {
        if (u.peran === 'Siswa') {
          var sid = String(u.id_sekolah || 'PUSAT');
          if (!schoolMap[sid]) {
            schoolMap[sid] = u.nama_sekolah || (sid === 'PUSAT' ? 'Pusat' : sid);
          }
        }
      });

      var schoolKeys = Object.keys(schoolMap).sort(function (a, b) {
        return String(schoolMap[a]).localeCompare(String(schoolMap[b]));
      });
      var initialSek = isGuruMode
        ? String(curUser.id_sekolah || '')
        : ((state.userFilter && state.userFilter.sek && schoolMap[state.userFilter.sek]) ? state.userFilter.sek : (schoolKeys[0] || ''));

      openModal(
        'Konfirmasi Reset Sandi Massal per Kelas',
        '<form id="rmkForm">' +
          (!isGuruMode
            ? '<div class="field"><label for="rmkSekolah">Pilih Sekolah</label>' +
                (schoolKeys.length
                  ? '<select class="select" id="rmkSekolah">' +
                      schoolKeys.map(function (sid) {
                        var cnt = users.filter(function (u) { return u.peran === 'Siswa' && String(u.id_sekolah || 'PUSAT') === sid; }).length;
                        return '<option value="' + esc(sid) + '" ' + (sid === initialSek ? 'selected' : '') + '>' + esc(schoolMap[sid]) + ' (' + cnt + ' siswa)</option>';
                      }).join('') +
                    '</select>'
                  : '<div class="badge badge-draft">Belum ada sekolah siswa terdaftar.</div>') +
              '</div>'
            : '<div class="badge badge-info mb-12" style="padding:8px 12px;border-radius:10px;white-space:normal">Sekolah Anda: <b>' + esc(curUser.nama_sekolah || curUser.id_sekolah) + '</b></div>') +
          '<div class="field"><label for="rmkKelas">Pilih Kelas / Rombel</label><div id="rmkKelasWrap"></div></div>' +
          '<div id="rmkPreviewArea"></div>' +
          renderPasswordField('rmkNewPass', 'Kata Sandi Baru Seragam untuk Kelas Ini (Opsional)', 'Min. 6 karakter (mis. sdn01tka) — kosongkan untuk sandi acak unik per siswa', 'autocomplete="new-password"') +
          '<label class="usr-conf-check">' +
            '<input type="checkbox" id="rmkAckChk">' +
            '<span>Saya telah memverifikasi sekolah, nama kelas, dan jumlah siswa terdampak, serta memahami seluruh sesi siswa terpilih akan diakhiri.</span>' +
          '</label>' +
          '<div class="field"><label for="rmkPhrase">Ketik frasa konfirmasi: <code>RESET MASSAL</code></label><input class="input" id="rmkPhrase" placeholder="RESET MASSAL" autocomplete="off"></div>' +
          '<div id="rmkErr" class="field-err mb-12"></div>' +
          '<button class="btn btn-amber" id="rmkSubmitBtn" type="submit" style="width:100%" disabled>Reset Sandi Massal Siswa</button>' +
        '</form>',
        null, false
      );

      function getSelectedSchoolId() {
        if (isGuruMode) return String(curUser.id_sekolah || '');
        var sel = document.getElementById('rmkSekolah');
        return sel ? String(sel.value || '') : '';
      }

      function populateClassesForSchool() {
        var sekId = getSelectedSchoolId();
        var wrapK = document.getElementById('rmkKelasWrap');
        if (!wrapK) return;
        var kelasCountMap = {};
        users.forEach(function (u) {
          if (u.peran === 'Siswa' && String(u.id_sekolah || 'PUSAT') === sekId) {
            var k = String(u.kelas_rombel || '').trim();
            if (k) kelasCountMap[k] = (kelasCountMap[k] || 0) + 1;
          }
        });
        if (isGuruMode) {
          rombels.forEach(function (r) {
            var rk = String(r.nama_rombel || '').trim();
            if (rk && kelasCountMap[rk] === undefined) kelasCountMap[rk] = 0;
          });
        }
        var clsKeys = Object.keys(kelasCountMap).sort();
        if (clsKeys.length) {
          wrapK.innerHTML = '<select class="select" id="rmkKelas">' +
            clsKeys.map(function (k) {
              return '<option value="' + esc(k) + '">' + esc(k) + ' (' + kelasCountMap[k] + ' siswa di sekolah ini)</option>';
            }).join('') +
          '</select>';
          document.getElementById('rmkKelas').onchange = updateRmkPreview;
        } else {
          wrapK.innerHTML = '<input class="input" id="rmkKelas" placeholder="Contoh: 6A" required>';
          document.getElementById('rmkKelas').oninput = updateRmkPreview;
        }
      }

      function computeRmkState() {
        var sekId = getSelectedSchoolId();
        var kelasEl = document.getElementById('rmkKelas');
        var kelasVal = kelasEl ? String(kelasEl.value || '').trim() : '';

        var targetInSchool = users.filter(function (u) {
          return u.peran === 'Siswa' &&
            String(u.id_sekolah || 'PUSAT') === sekId &&
            String(u.kelas_rombel || '').trim() === kelasVal;
        });

        // Untuk Super Admin, deteksi siswa di sekolah lain dengan nama kelas sama karena backend belum menerima id_sekolah
        var collisionOthers = (!isGuruMode && kelasVal)
          ? users.filter(function (u) {
              return u.peran === 'Siswa' &&
                String(u.id_sekolah || 'PUSAT') !== sekId &&
                String(u.kelas_rombel || '').trim() === kelasVal;
            })
          : [];

        return {
          sekId: sekId,
          sekName: isGuruMode ? (curUser.nama_sekolah || curUser.id_sekolah) : (schoolMap[sekId] || sekId || '-'),
          kelasVal: kelasVal,
          targetInSchool: targetInSchool,
          collisionOthers: collisionOthers
        };
      }

      function updateRmkButtons() {
        var st = computeRmkState();
        var ackOk = !!(document.getElementById('rmkAckChk') && document.getElementById('rmkAckChk').checked);
        var phraseOk = String((document.getElementById('rmkPhrase') || {}).value || '').trim().toUpperCase() === 'RESET MASSAL';
        var btn = document.getElementById('rmkSubmitBtn');
        var blockedByCollision = st.collisionOthers.length > 0;
        if (btn) {
          btn.disabled = !(st.kelasVal && st.targetInSchool.length > 0 && !blockedByCollision && ackOk && phraseOk);
        }
      }

      function updateRmkPreview() {
        var st = computeRmkState();
        var prevEl = document.getElementById('rmkPreviewArea');
        if (!prevEl) return;

        var otherSchoolsBreakdown = {};
        st.collisionOthers.forEach(function (u) {
          var sLabel = u.nama_sekolah || u.id_sekolah || 'Sekolah Lain';
          otherSchoolsBreakdown[sLabel] = (otherSchoolsBreakdown[sLabel] || 0) + 1;
        });

        var sampleNames = st.targetInSchool.slice(0, 4).map(function (u) { return u.nama_lengkap; }).join(', ');
        var moreTxt = st.targetInSchool.length > 4 ? (' +' + (st.targetInSchool.length - 4) + ' lainnya') : '';

        var collisionBanner = st.collisionOthers.length
          ? '<div class="usr-conf-warn is-danger">' +
              '<i data-lucide="shield-alert"></i>' +
              '<div>' +
                '<b>Bentrok Nama Kelas Lintas Sekolah Terdeteksi:</b> Selain ' + st.targetInSchool.length + ' siswa di <b>' + esc(st.sekName) + '</b>, ditemukan <b>' + st.collisionOthers.length + ' siswa di sekolah lain</b> dengan nama kelas <code>' + esc(st.kelasVal) + '</code> (' +
                Object.keys(otherSchoolsBreakdown).map(function (sk) { return esc(sk) + ': ' + otherSchoolsBreakdown[sk] + ' siswa'; }).join('; ') +
                ').<br>API backend saat ini mencocokkan nama kelas secara global untuk Super Admin, sehingga reset massal otomatis diblokir agar sekolah lain tidak ikut tereset. Gunakan aksi <b>Reset Sandi</b> per siswa pada tabel.' +
              '</div>' +
            '</div>'
          : (st.targetInSchool.length > 0
              ? '<div class="usr-conf-warn">' +
                  '<i data-lucide="alert-triangle"></i>' +
                  '<div>Seluruh siswa pada kombinasi sekolah dan kelas ini akan mendapat kata sandi baru (tanpa paksa ganti sandi saat login) dan sesi aktifnya dihentikan. Kosongkan kolom sandi jika ingin tiap siswa dibuatkan sandi acak unik.</div>' +
                '</div>'
              : '<div class="usr-conf-warn"><i data-lucide="info"></i><div>Tidak ditemukan siswa aktif/terdaftar pada kombinasi sekolah dan kelas ini.</div></div>');

        prevEl.innerHTML =
          '<div class="usr-conf-summary">' +
            '<div class="usr-conf-row"><span>Sekolah Target</span><strong>' + esc(st.sekName) + '</strong></div>' +
            '<div class="usr-conf-row"><span>Kelas / Rombel</span><strong>' + esc(st.kelasVal || '-') + '</strong></div>' +
            '<div class="usr-conf-row"><span>Siswa Terdampak (Sekolah Ini)</span><strong>' + st.targetInSchool.length + ' siswa</strong></div>' +
            (sampleNames ? '<div class="usr-sec-line">Contoh peserta: ' + esc(sampleNames + moreTxt) + '</div>' : '') +
          '</div>' +
          collisionBanner;

        refreshIcons();
        updateRmkButtons();
      }

      if (document.getElementById('rmkSekolah')) {
        document.getElementById('rmkSekolah').onchange = function () {
          populateClassesForSchool();
          updateRmkPreview();
        };
      }
      document.getElementById('rmkAckChk').onchange = updateRmkButtons;
      document.getElementById('rmkPhrase').oninput = updateRmkButtons;

      populateClassesForSchool();
      updateRmkPreview();

      document.getElementById('rmkForm').onsubmit = async function (e) {
        e.preventDefault();
        var st = computeRmkState();
        var errBox = document.getElementById('rmkErr');
        var subBtn = document.getElementById('rmkSubmitBtn');
        var customMassPass = String((document.getElementById('rmkNewPass') || {}).value || '').trim();
        errBox.textContent = '';

        if (customMassPass && customMassPass.length < 6) {
          errBox.textContent = 'Kata sandi baru minimal 6 karakter (atau kosongkan untuk acak otomatis).';
          return;
        }
        if (!st.kelasVal || !st.targetInSchool.length) {
          errBox.textContent = 'Tidak ada siswa pada kombinasi sekolah dan kelas ini.';
          return;
        }
        if (st.collisionOthers.length > 0) {
          errBox.textContent = 'Diblokir demi keamanan: nama kelas dipakai juga oleh sekolah lain.';
          return;
        }

        var reqEpoch = ApiClient.getSessionEpoch();
        var reqToken = ApiClient.getToken();
        subBtn.disabled = true;
        subBtn.textContent = 'Mereset Sandi Massal...';
        var r = await ApiClient.call('resetPasswordByClass', { kelas_rombel: st.kelasVal, id_sekolah: st.sekId, newPassword: customMassPass });
        if (isStaleCall(r, reqEpoch, reqToken)) return;
        if (!r || !r.success) {
          var errMsg = (r && r.message) ? r.message : 'Gagal menjalankan reset sandi massal.';
          if (document.body.contains(errBox)) errBox.textContent = errMsg;
          toast(errMsg, 'err');
          updateRmkButtons();
          subBtn.textContent = 'Reset Sandi Massal Siswa';
          return;
        }
        closeModal();
        showOneTimeSlipsModal(
          r.data.slips,
          'Kartu Login Siswa Kelas ' + r.data.kelas_rombel,
          { noForceChange: true }
        );
        await refreshBoot(true);
        if (!isStaleCall(null, reqEpoch, reqToken)) renderRoutePage();
      };
    };

    document.getElementById('btnImporUserXls').onclick = function () {
      openModal(
        isGuruMode ? 'Impor Data Siswa (Excel)' : 'Impor Data Pengguna (Excel)',
        '<div class="row between mb-12" style="gap:8px;flex-wrap:wrap"><p class="text-sm text-muted" style="margin:0">Kolom: <code>username_nisn</code>, <code>nama_lengkap</code>, <code>peran</code>, <code>kelas_rombel</code>' + (!isGuruMode ? ', <code>nama_sekolah</code>' : '') + ', <code>password</code> <span class="text-xs">(opsional)</span></p>' +
        '<button type="button" class="btn btn-sm" id="btnDlTplUsr"><i data-lucide="download"></i> Template Excel</button></div>' +
        renderPasswordField('impUsrDefaultPass', 'Kata Sandi Bawaan Massal (Opsional, min. 6 karakter)', 'Dipakai untuk baris tanpa kolom password; kosongkan untuk acak otomatis', 'autocomplete="new-password"') +
        '<div class="field"><label for="impUserFile">Pilih File Excel (.xlsx, .xls, .csv)</label><input class="input" type="file" id="impUserFile" accept=".xlsx,.xls,.csv" style="height:auto;padding:8px"></div>' +
        '<div class="text-xs text-muted">Akun Siswa hasil impor langsung aktif untuk login tanpa wajib mengganti kata sandi. Kolom <code>username_nisn</code> pada template sudah berformat Teks agar angka 0 di depan NISN tidak hilang.</div>',
        null, false
      );
      document.getElementById('btnDlTplUsr').onclick = function () {
        if (!window.XLSX) return;
        var sample = isGuruMode
          ? [
              { username_nisn: '013500001', nama_lengkap: 'Ahmad Fauzi', peran: 'Siswa', kelas_rombel: '6A', password: 'siswa2027' },
              { username_nisn: '013500002', nama_lengkap: 'Dewi Lestari', peran: 'Siswa', kelas_rombel: '6A', password: '' }
            ]
          : [
              { username_nisn: 'guru.sdn02', nama_lengkap: 'Bapak Agus, S.Pd.', peran: 'Guru', kelas_rombel: '6A', nama_sekolah: 'SDN 02 Merdeka', password: '' },
              { username_nisn: '013500001', nama_lengkap: 'Ahmad Fauzi', peran: 'Siswa', kelas_rombel: '6A', nama_sekolah: 'SDN 02 Merdeka', password: 'siswa2027' }
            ];
        var ws = window.XLSX.utils.json_to_sheet(sample);
        var textColLetters = isGuruMode ? ['A', 'D', 'E'] : ['A', 'D', 'F'];
        var maxTplRow = 200;
        for (var tr = 2; tr <= maxTplRow; tr++) {
          textColLetters.forEach(function (colL) {
            var addr = colL + tr;
            if (ws[addr]) {
              ws[addr].t = 's';
              ws[addr].v = String(ws[addr].v !== undefined && ws[addr].v !== null ? ws[addr].v : '');
              ws[addr].z = '@';
            } else {
              ws[addr] = { t: 's', v: '', z: '@' };
            }
          });
        }
        ws['!ref'] = 'A1:' + (isGuruMode ? 'E' : 'F') + maxTplRow;
        ws['!cols'] = isGuruMode
          ? [{ wch: 18 }, { wch: 26 }, { wch: 10 }, { wch: 14 }, { wch: 16 }]
          : [{ wch: 18 }, { wch: 26 }, { wch: 12 }, { wch: 14 }, { wch: 24 }, { wch: 16 }];
        var wb = window.XLSX.utils.book_new();
        window.XLSX.utils.book_append_sheet(wb, ws, 'Template_Pengguna');
        window.XLSX.writeFile(wb, isGuruMode ? 'Template_Import_Siswa_CBT.xlsx' : 'Template_Import_Pengguna_CBT.xlsx');
      };
      var impUsrBusy = false;
      var impUserEl = document.getElementById('impUserFile');
      if (impUserEl) impUserEl.onchange = async function (ev) {
        if (impUsrBusy) return;
        var defPass = String((document.getElementById('impUsrDefaultPass') || {}).value || '').trim();
        if (defPass && defPass.length < 6) {
          toast('Kata sandi bawaan massal minimal 6 karakter (atau kosongkan).', 'err');
          ev.target.value = '';
          return;
        }
        var reqEpoch = ApiClient.getSessionEpoch();
        var reqToken = ApiClient.getToken();
        var f = ev.target.files && ev.target.files[0]; if (!f) return;
        impUsrBusy = true;
        impUserEl.disabled = true;
        try {
          var list = await FileImporter.parseUsersExcel(f);
          if (isStaleCall(null, reqEpoch, reqToken)) return;
          for (var li = 0; li < list.length; li++) {
            if (list[li].password && list[li].password.length < 6) {
              toast('Kata sandi di Excel untuk "' + list[li].username_nisn + '" minimal 6 karakter.', 'err');
              return;
            }
          }
          toast('Mengimpor ' + list.length + ' pengguna ke server...', 'info');
          var r = await ApiClient.call('importUsersBatch', { users: list, defaultPassword: defPass });
          if (isStaleCall(r, reqEpoch, reqToken)) return;
          if (r && r.success) {
            closeModal();
            toast(r.message);
            if (r.data && r.data.oneTimeCredentials && r.data.oneTimeCredentials.length) {
              var noForceImp = r.data.wajib_ganti_sandi === false;
              showOneTimeSlipsModal(
                r.data.oneTimeCredentials,
                noForceImp ? 'Kartu Login Siswa Baru' : 'Slip Sandi Pengguna Baru',
                { noForceChange: noForceImp }
              );
            }
            await refreshBoot(true);
            if (!isStaleCall(null, reqEpoch, reqToken)) renderRoutePage();
          } else toast((r && r.message) || 'Gagal mengimpor pengguna.', 'err');
        } catch (err) {
          if (!isStaleCall(null, reqEpoch, reqToken)) toast((err && err.message) || 'Gagal memproses file Excel.', 'err');
        } finally {
          impUsrBusy = false;
          if (document.body.contains(impUserEl)) {
            impUserEl.disabled = false;
            impUserEl.value = '';
          }
        }
      };
    };

    var logsBtn = document.getElementById('btnLoadLogs');
    if (logsBtn) {
      logsBtn.onclick = async function () {
        var reqEpoch = ApiClient.getSessionEpoch();
        var reqToken = ApiClient.getToken();
        logsBtn.disabled = true;
        var prevHtml = logsBtn.innerHTML;
        logsBtn.textContent = 'Memuat...';
        var r = await ApiClient.call('listAccountLogs', { limit: 150 });
        if (isStaleCall(r, reqEpoch, reqToken)) return;
        logsBtn.disabled = false;
        logsBtn.innerHTML = prevHtml;
        if (!r || !r.success) {
          toast((r && r.message) ? r.message : 'Gagal memuat riwayat aktivitas akun.', 'err');
          refreshIcons();
          return;
        }
        state.userLogsCache = Array.isArray(r.data) ? r.data : [];
        if (document.getElementById('logsArea')) {
          renderAccountLogsTable();
          drawUserTable();
        }
        logsBtn.innerHTML = '<i data-lucide="history"></i> Muat Ulang Riwayat';
        refreshIcons();
      };
    }

    body.querySelectorAll('[data-usr-subtab]').forEach(function (tabBtn) {
      tabBtn.onclick = function () {
        var nextSub = tabBtn.getAttribute('data-usr-subtab') || 'users';
        if (state.subTab.akunTab === nextSub) return;
        state.subTab.akunTab = nextSub;
        renderManajemenUser(body, opts);
      };
    });
  }

  function openKartuPesertaModal(allUsers, isGuruMode) {
    var curUser = state.boot.user || {};
    var s = getSettings();
    var allSiswa = (allUsers || []).filter(function (u) {
      if (String(u.peran || '') !== 'Siswa') return false;
      if (isGuruMode && String(u.id_sekolah || '') !== String(curUser.id_sekolah || '')) return false;
      return true;
    });
    if (!allSiswa.length) {
      toast('Belum ada data siswa yang dapat dibuatkan kartu peserta.', 'warn');
      return;
    }

    var schoolMap = {};
    ((state.boot && state.boot.schoolsSummary) || []).forEach(function (sk) {
      schoolMap[String(sk.id_sekolah)] = sk.nama_sekolah || sk.id_sekolah;
    });
    allSiswa.forEach(function (u) {
      var sid = String(u.id_sekolah || 'PUSAT');
      if (!schoolMap[sid]) schoolMap[sid] = u.nama_sekolah || (sid === 'PUSAT' ? (s.identitas_sekolah || 'Sekolah Dasar') : sid);
    });
    var schoolKeys = Object.keys(schoolMap).sort(function (a, b) {
      return String(schoolMap[a]).localeCompare(String(schoolMap[b]));
    });
    var initSek = isGuruMode
      ? String(curUser.id_sekolah || '')
      : ((state.userFilter && state.userFilter.sek && schoolMap[state.userFilter.sek]) ? state.userFilter.sek : (schoolKeys[0] || ''));

    var defaultPortal = '';
    try {
      if (window.location && /^https?:$/i.test(window.location.protocol)) {
        defaultPortal = window.location.origin + window.location.pathname;
      }
    } catch (e) {}

    openModal(
      'Cetak / Unduh Kartu Peserta Ujian Massal',
      '<div class="badge badge-info mb-12" style="padding:10px 14px;border-radius:10px;white-space:normal;display:flex">' +
        'Buat kartu peserta ujian siap potong untuk seluruh siswa atau per kelas sekaligus tanpa mengetik satu per satu.' +
      '</div>' +
      '<div class="stack" style="gap:10px">' +
        (!isGuruMode
          ? '<div class="field" style="margin-bottom:0"><label for="kpSekSel">Pilih Sekolah</label>' +
              '<select class="select" id="kpSekSel">' +
                schoolKeys.map(function (sid) {
                  var cnt = allSiswa.filter(function (u) { return String(u.id_sekolah || 'PUSAT') === sid; }).length;
                  return '<option value="' + esc(sid) + '" ' + (sid === initSek ? 'selected' : '') + '>' + esc(schoolMap[sid]) + ' (' + cnt + ' siswa)</option>';
                }).join('') +
              '</select>' +
            '</div>'
          : '') +
        '<div class="grid-2">' +
          '<div class="field" style="margin-bottom:0"><label for="kpKelasSel">Filter Kelas / Rombel</label><select class="select" id="kpKelasSel"></select></div>' +
          '<div class="field" style="margin-bottom:0"><label for="kpRuangInp">Ruang / Sesi Ujian (Opsional)</label><input class="input" id="kpRuangInp" placeholder="Mis. Ruang 1 / Sesi 1"></div>' +
        '</div>' +
        '<div class="grid-2">' +
          '<div class="field" style="margin-bottom:0"><label for="kpPerPageSel">Jumlah Kartu / Lembar A4</label>' +
            '<select class="select" id="kpPerPageSel">' +
              '<option value="10" selected>10 Kartu / Lembar A4 (Default • Super Hemat)</option>' +
              '<option value="8">8 Kartu / Lembar A4 (Lebih Lega untuk TTD)</option>' +
            '</select>' +
          '</div>' +
          '<div class="field" style="margin-bottom:0"><label for="kpTitleInp">Judul Kartu Ujian</label><input class="input" id="kpTitleInp" value="KARTU PESERTA UJIAN CBT TKA SD 2027"></div>' +
        '</div>' +
        '<div class="field" style="margin-bottom:0">' +
          '<label for="kpPortalInp">Alamat Portal Ujian (Otomatis Jadi QR Code)</label>' +
          '<input class="input" id="kpPortalInp" value="' + esc(defaultPortal) + '" placeholder="https://...">' +
          '<label style="display:flex;align-items:center;gap:7px;font-size:12.5px;cursor:pointer;margin-top:6px"><input type="checkbox" id="kpShowQr" checked> Tampilkan QR Code link portal pada kartu (siswa cukup scan pakai HP tanpa ketik link)</label>' +
          '<div id="kpQrPreviewBox" class="row mt-12" style="gap:10px;padding:8px 10px;border-radius:10px;background:var(--bg-subtle);border:1px solid var(--border-color);align-items:center;display:none"></div>' +
        '</div>' +
        '<div class="field" style="margin-bottom:0">' +
          '<label for="kpSignerRoleSel">Penanda Tangan Kartu (Opsional — Pilih Satu)</label>' +
          '<select class="select" id="kpSignerRoleSel">' +
            '<option value="">Tidak ditampilkan</option>' +
            '<option value="Kepala Sekolah">Kepala Sekolah</option>' +
            '<option value="Guru / Wali Kelas">Guru / Wali Kelas</option>' +
          '</select>' +
        '</div>' +
        '<div id="kpSignerFieldsWrap" class="grid-2" style="display:none">' +
          '<div class="field" style="margin-bottom:0"><label for="kpSignerNameInp">Nama Lengkap &amp; Gelar</label><input class="input" id="kpSignerNameInp" placeholder="Mis. Drs. Budi Santoso, M.Pd."></div>' +
          '<div class="field" style="margin-bottom:0"><label for="kpSignerNipInp">NIP (Opsional)</label><input class="input" id="kpSignerNipInp" placeholder="Kosongkan jika tidak ada"></div>' +
        '</div>' +
        '<div class="row" style="gap:14px;flex-wrap:wrap">' +
          '<label style="display:flex;align-items:center;gap:7px;font-size:13px;cursor:pointer"><input type="checkbox" id="kpOnlyActive" checked> Hanya siswa berstatus Aktif</label>' +
        '</div>' +
        '<div id="kpSummaryBox" class="card" style="padding:10px 14px;background:var(--bg-subtle);font-size:13px"></div>' +
        '<div class="row" style="gap:8px;flex-wrap:wrap">' +
          '<button type="button" class="btn btn-primary" id="btnKpDownloadPdf" style="flex:1;min-width:190px"><i data-lucide="download"></i> Unduh PDF Langsung (Siap Potong)</button>' +
          '<button type="button" class="btn btn-navy" id="btnKpOpenPrint" style="flex:1;min-width:190px"><i data-lucide="printer"></i> Lembar Cetak / Print (+ Logo)</button>' +
        '</div>' +
      '</div>',
      '<button type="button" class="btn" onclick="document.getElementById(\'modalCloseBtn\').click()">Tutup</button>',
      false
    );

    function getSelectedSek() {
      if (isGuruMode) return String(curUser.id_sekolah || '');
      var sel = document.getElementById('kpSekSel');
      return sel ? String(sel.value || '') : '';
    }

    function populateClasses() {
      var sid = getSelectedSek();
      var kSel = document.getElementById('kpKelasSel');
      if (!kSel) return;
      var kMap = {};
      allSiswa.forEach(function (u) {
        if (String(u.id_sekolah || 'PUSAT') !== sid) return;
        var k = String(u.kelas_rombel || '').trim() || 'Tanpa Kelas';
        kMap[k] = (kMap[k] || 0) + 1;
      });
      var keys = Object.keys(kMap).sort();
      var totalSek = allSiswa.filter(function (u) { return String(u.id_sekolah || 'PUSAT') === sid; }).length;
      kSel.innerHTML = '<option value="">Semua Kelas (' + totalSek + ' siswa)</option>' +
        keys.map(function (k) {
          return '<option value="' + esc(k) + '">Kelas ' + esc(k) + ' (' + kMap[k] + ' siswa)</option>';
        }).join('');
    }

    function getMatchedStudents() {
      var sid = getSelectedSek();
      var kls = (document.getElementById('kpKelasSel') || {}).value || '';
      var onlyAct = !!(document.getElementById('kpOnlyActive') && document.getElementById('kpOnlyActive').checked);
      return allSiswa.filter(function (u) {
        if (String(u.id_sekolah || 'PUSAT') !== sid) return false;
        if (onlyAct && !u.status_aktif) return false;
        if (kls) {
          var uk = String(u.kelas_rombel || '').trim() || 'Tanpa Kelas';
          if (uk !== kls) return false;
        }
        return true;
      }).sort(function (a, b) {
        var cmpK = String(a.kelas_rombel || '').localeCompare(String(b.kelas_rombel || ''), 'id');
        if (cmpK !== 0) return cmpK;
        return String(a.nama_lengkap || '').localeCompare(String(b.nama_lengkap || ''), 'id');
      });
    }

    function buildExportOpts() {
      var sid = getSelectedSek();
      var kls = (document.getElementById('kpKelasSel') || {}).value || '';
      var schoolLabel = isGuruMode
        ? (curUser.nama_sekolah || s.identitas_sekolah || 'Sekolah Dasar')
        : (schoolMap[sid] || s.identitas_sekolah || 'Sekolah Dasar');
      var signerRole = String((document.getElementById('kpSignerRoleSel') || {}).value || '').trim();
      var perPage = Number((document.getElementById('kpPerPageSel') || {}).value) === 8 ? 8 : 10;
      return {
        schoolName: schoolLabel,
        examTitle: String((document.getElementById('kpTitleInp') || {}).value || 'KARTU PESERTA UJIAN CBT TKA SD 2027').trim(),
        tahunAjaran: s.tahun_ajaran_aktif || '2026/2027',
        ruangSesi: String((document.getElementById('kpRuangInp') || {}).value || '').trim(),
        cardsPerPage: perPage,
        passwordMode: 'individual',
        portalUrl: String((document.getElementById('kpPortalInp') || {}).value || '').trim(),
        showQr: !!(document.getElementById('kpShowQr') && document.getElementById('kpShowQr').checked),
        logoUrl: s.logo_sekolah_url || s.logo_aplikasi_url || '',
        signerRole: signerRole,
        signerName: signerRole ? String((document.getElementById('kpSignerNameInp') || {}).value || '').trim() : '',
        signerNip: signerRole ? String((document.getElementById('kpSignerNipInp') || {}).value || '').trim() : '',
        kelasLabel: kls || 'Semua_Kelas'
      };
    }

    function refreshQrPreview() {
      var box = document.getElementById('kpQrPreviewBox');
      if (!box) return;
      var url = String((document.getElementById('kpPortalInp') || {}).value || '').trim();
      var showQr = !!(document.getElementById('kpShowQr') && document.getElementById('kpShowQr').checked);
      if (!showQr || !url) {
        box.style.display = 'none';
        box.innerHTML = '';
        return;
      }
      var qrImg = (window.ReportExporter && typeof ReportExporter.makeQrDataUrl === 'function')
        ? ReportExporter.makeQrDataUrl(url, 140)
        : '';
      if (!qrImg) {
        box.style.display = 'flex';
        box.innerHTML = '<span class="text-xs text-muted">Pustaka QR Code sedang dimuat. Pastikan koneksi internet aktif saat pertama membuka portal.</span>';
        return;
      }
      box.style.display = 'flex';
      box.innerHTML =
        '<img src="' + qrImg + '" alt="Pratinjau QR Portal" style="width:58px;height:58px;border-radius:6px;border:1px solid var(--border-color);background:#fff;padding:2px;flex-shrink:0">' +
        '<div style="min-width:0;flex:1"><div style="font-size:12px;font-weight:700">Pratinjau QR Code Portal</div><div class="text-xs text-muted" style="word-break:break-all">' + esc(url) + '</div></div>';
    }

    function refreshSummary() {
      var list = getMatchedStudents();
      var missingPassCnt = list.filter(function (u) { return !String(u.sandi_kartu || '').trim(); }).length;
      var box = document.getElementById('kpSummaryBox');
      var b1 = document.getElementById('btnKpDownloadPdf');
      var b2 = document.getElementById('btnKpOpenPrint');
      if (box) {
        box.innerHTML = list.length
          ? '<div><b>Siap dicetak:</b> ' + list.length + ' kartu peserta ujian. Kata sandi otomatis terisi sesuai sandi buatan Guru.</div>' +
            (missingPassCnt ? '<div class="text-xs text-muted" style="margin-top:4px">Catatan: ' + missingPassCnt + ' siswa lama belum tercatat sandinya — edit atau reset sandinya sekali agar otomatis tercetak di kartu.</div>' : '')
          : '<span style="color:var(--danger)">Tidak ada siswa yang sesuai filter saat ini.</span>';
      }
      if (b1) b1.disabled = !list.length;
      if (b2) b2.disabled = !list.length;
    }

    var kpSekEl = document.getElementById('kpSekSel');
    if (kpSekEl) {
      kpSekEl.onchange = function () {
        populateClasses();
        refreshSummary();
      };
    }
    document.getElementById('kpKelasSel').onchange = refreshSummary;
    document.getElementById('kpPerPageSel').onchange = refreshSummary;
    document.getElementById('kpOnlyActive').onchange = refreshSummary;
    document.getElementById('kpPortalInp').oninput = refreshQrPreview;
    document.getElementById('kpShowQr').onchange = refreshQrPreview;
    document.getElementById('kpSignerRoleSel').onchange = function () {
      var roleVal = this.value;
      var wrap = document.getElementById('kpSignerFieldsWrap');
      var nameInp = document.getElementById('kpSignerNameInp');
      if (wrap) wrap.style.display = roleVal ? 'grid' : 'none';
      if (roleVal === 'Guru / Wali Kelas' && nameInp && !nameInp.value.trim() && isGuruMode && curUser.nama) {
        nameInp.value = curUser.nama;
      }
    };

    document.getElementById('btnKpDownloadPdf').onclick = function () {
      var list = getMatchedStudents();
      if (!list.length) return;
      var ok = ReportExporter.exportKartuPesertaPdf(list, buildExportOpts());
      if (ok) toast('PDF Kartu Peserta (' + list.length + ' siswa) berhasil diunduh.');
    };

    document.getElementById('btnKpOpenPrint').onclick = function () {
      var list = getMatchedStudents();
      if (!list.length) return;
      var opened = ReportExporter.openPrintKartuPeserta(list, buildExportOpts());
      if (!opened) toast('Pop-up diblokir browser. Gunakan tombol Unduh PDF Langsung atau izinkan pop-up.', 'warn');
    };

    populateClasses();
    refreshSummary();
    refreshQrPreview();
    refreshIcons();
  }

  function showOneTimeSlipsModal(slips, title, opts) {
    var user = state.boot.user;
    var s = getSettings();
    var schoolName = (user.nama_sekolah && user.id_sekolah !== 'PUSAT') ? user.nama_sekolah : s.identitas_sekolah;
    var list = Array.isArray(slips) ? slips : [];
    var noForce = (opts && opts.noForceChange !== undefined)
      ? !!opts.noForceChange
      : (list.length > 0 && list.every(function (x) { return x.wajib_ganti_sandi === false || x.peran === 'Siswa'; }));
    var modalTitle = title || (noForce ? 'Kartu Akses Login Siswa' : 'Slip Kata Sandi Sementara');
    var footerBtns =
      '<button class="btn" id="btnDlSlipPdf">Unduh Daftar PDF</button>' +
      (noForce ? '<button class="btn btn-primary" id="btnDlKartuSiapPotong"><i data-lucide="id-card"></i> Unduh Kartu Peserta (Siap Potong)</button>' : '');
    openModal(
      modalTitle,
      '<div class="badge ' + (noForce ? 'badge-info' : 'badge-warn') + ' mb-16" style="padding:10px 14px;border-radius:10px;white-space:normal;display:flex">' +
        (noForce
          ? 'Simpan atau unduh PDF kartu peserta siap potong ini sekarang untuk dibagikan ke siswa. Siswa dapat langsung masuk tanpa diminta mengganti kata sandi lagi.'
          : 'Simpan atau cetak slip ini sekarang. Kata sandi hanya ditampilkan satu kali dan pengguna wajib menggantinya saat login pertama.') +
      '</div>' +
      '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Username / NISN</th><th>Nama</th><th>Kelas</th><th>' + (noForce ? 'Kata Sandi Login' : 'Sandi Sementara') + '</th></tr></thead><tbody>' +
      list.map(function (item) {
        return '<tr><td><code>' + esc(item.username_nisn) + '</code></td><td>' + esc(item.nama_lengkap) + '</td><td>' + esc(item.kelas_rombel || '-') + '</td><td><code style="font-weight:800">' + esc(item.oneTimeTempPassword || item.temp_password) + '</code></td></tr>';
      }).join('') +
      '</tbody></table></div>',
      footerBtns,
      true
    );
    document.getElementById('btnDlSlipPdf').onclick = function () {
      ReportExporter.exportPasswordSlipsPdf(list, schoolName, modalTitle, { noForceChange: noForce });
    };
    var kartuPotongBtn = document.getElementById('btnDlKartuSiapPotong');
    if (kartuPotongBtn) {
      kartuPotongBtn.onclick = function () {
        var portalUrl = '';
        try {
          if (window.location && /^https?:$/i.test(window.location.protocol)) portalUrl = window.location.origin + window.location.pathname;
        } catch (e) {}
        ReportExporter.exportKartuPesertaPdf(list, {
          schoolName: schoolName || 'Sekolah Dasar',
          examTitle: 'KARTU PESERTA UJIAN CBT TKA SD 2027',
          tahunAjaran: s.tahun_ajaran_aktif || '2026/2027',
          cardsPerPage: 10,
          passwordMode: 'individual',
          portalUrl: portalUrl,
          showQr: true,
          kelasLabel: (list[0] && list[0].kelas_rombel) ? list[0].kelas_rombel : 'Siswa'
        });
      };
    }
    refreshIcons();
  }

  function openUserModal(u, isGuruMode) {
    var curUser = state.boot.user;
    var d = u || { id_user: '', username_nisn: '', nama_lengkap: '', peran: 'Siswa', kelas_rombel: '6A', id_sekolah: isGuruMode ? curUser.id_sekolah : '', nama_sekolah: isGuruMode ? curUser.nama_sekolah : '', status_aktif: true };
    var schools = (state.boot && state.boot.schoolsSummary) || [];
    var isExistSek = d.id_sekolah && d.id_sekolah !== 'PUSAT' && schools.some(function (sk) { return sk.id_sekolah === d.id_sekolah; });
    var initSekMode = !d.id_user ? '__NEW__' : (d.id_sekolah === 'PUSAT' ? 'PUSAT' : (isExistSek ? d.id_sekolah : '__NEW__'));
    var passFieldLabel = d.id_user
      ? 'Ubah Kata Sandi (Opsional, min. 6 karakter)'
      : 'Kata Sandi Login (Min. 6 karakter — kosongkan untuk acak otomatis)';
    var passFieldPh = d.id_user
      ? 'Kosongkan jika tidak ingin mengubah kata sandi'
      : 'Ketik kata sandi (mis. sdn01tka) atau kosongkan untuk acak';

    openModal(
      u ? 'Edit Akun Pengguna' : (isGuruMode ? 'Tambah Siswa Sekolah' : 'Tambah Akun / Pengguna'),
      '<form id="userForm">' +
        '<div class="field"><label>Username / NISN</label><input class="input" id="ufUname" value="' + esc(d.username_nisn) + '" required></div>' +
        '<div class="field"><label>Nama Lengkap</label><input class="input" id="ufNama" value="' + esc(d.nama_lengkap) + '" required></div>' +
        '<div class="grid-2">' +
          '<div class="field"><label>Peran (RBAC)</label><select class="select" id="ufPeran">' +
            (isGuruMode
              ? '<option value="Siswa" selected>Siswa</option>'
              : '<option value="Siswa" ' + (d.peran === 'Siswa' ? 'selected' : '') + '>Siswa</option><option value="Guru" ' + (d.peran === 'Guru' ? 'selected' : '') + '>Guru</option><option value="Super Admin" ' + (d.peran === 'Super Admin' ? 'selected' : '') + '>Super Admin</option>') +
          '</select></div>' +
          '<div class="field"><label>Kelas / Rombel</label><input class="input" id="ufKelas" value="' + esc(d.kelas_rombel) + '"></div>' +
        '</div>' +
        renderPasswordField('ufPass', passFieldLabel, passFieldPh, 'autocomplete="new-password"') +
        '<div class="text-xs text-muted mb-12" style="margin-top:-8px">' +
          (d.id_user
            ? 'Isi bila ingin mengganti sandi akibat kesalahan ketik atau siswa lupa. Akun Siswa dapat langsung login tanpa wajib ganti sandi lagi.'
            : 'Akun Siswa dapat langsung login memakai kata sandi buatan Guru tanpa diminta mengganti sandi saat masuk pertama kali.') +
        '</div>' +
        (isGuruMode
          ? '<div class="badge badge-info mb-16" style="padding:8px 12px;border-radius:10px;white-space:normal">Akun otomatis terhubung ke sekolah Anda: <b>' + esc(curUser.nama_sekolah || curUser.id_sekolah) + '</b></div>'
          : '<div class="field"><label>Asal Sekolah (Tenant)</label>' +
              '<select class="select mb-12" id="ufSekMode">' +
                '<option value="__NEW__" ' + (initSekMode === '__NEW__' ? 'selected' : '') + '>+ Buat / Ketik Nama Sekolah Baru...</option>' +
                '<option value="PUSAT" ' + (initSekMode === 'PUSAT' ? 'selected' : '') + '>Pusat (Hanya untuk Admin Pusat)</option>' +
                schools.map(function (sk) {
                  return '<option value="' + esc(sk.id_sekolah) + '" ' + (initSekMode === sk.id_sekolah ? 'selected' : '') + '>' + esc(sk.nama_sekolah) + ' (' + esc(sk.id_sekolah) + ')</option>';
                }).join('') +
              '</select>' +
              '<input class="input" id="ufSekNama" value="' + esc(d.nama_sekolah || '') + '" placeholder="Nama sekolah pembeli, mis. SD Negeri 02 Merdeka" style="display:' + (initSekMode === '__NEW__' ? 'block' : 'none') + '">' +
            '</div>' +
            '<div class="field"><label for="ufNpsn">NPSN Sekolah (Opsional)</label><input class="input" id="ufNpsn" value="' + esc(d.npsn || '') + '" placeholder="8 digit NPSN sekolah" inputmode="numeric" maxlength="12"></div>' +
            '<div class="grid-2">' +
              '<div class="field"><label for="ufEmail">Email Aktif (Opsional)</label><input class="input" id="ufEmail" type="email" value="' + esc(d.email || '') + '" placeholder="Mis. guru@sekolah.sch.id"></div>' +
              '<div class="field"><label for="ufWa">No. WhatsApp (Opsional)</label><input class="input" id="ufWa" type="tel" value="' + esc(d.no_wa || '') + '" placeholder="Mis. 081234567890"></div>' +
            '</div>') +
        '<button class="btn btn-primary" type="submit" style="width:100%">Simpan Akun</button>' +
      '</form>',
      null, false
    );

    if (!isGuruMode) {
      var sekModeEl = document.getElementById('ufSekMode');
      var sekNamaEl = document.getElementById('ufSekNama');
      sekModeEl.onchange = function () {
        sekNamaEl.style.display = sekModeEl.value === '__NEW__' ? 'block' : 'none';
      };
    }

    var userFormEl = document.getElementById('userForm');
    if (userFormEl) userFormEl.onsubmit = function (e) {
      e.preventDefault();
      var subBtn = userFormEl.querySelector('button[type="submit"]');
      runWithBtnLock(subBtn, 'Menyimpan...', async function () {
        var ufPassVal = String((document.getElementById('ufPass') || {}).value || '').trim();
        if (ufPassVal && ufPassVal.length < 6) {
          toast('Kata sandi minimal 6 karakter (atau kosongkan).', 'err');
          return;
        }
        var payload = {
          id_user: d.id_user,
          username_nisn: document.getElementById('ufUname').value.trim(),
          nama_lengkap: document.getElementById('ufNama').value.trim(),
          peran: document.getElementById('ufPeran').value,
          kelas_rombel: document.getElementById('ufKelas').value.trim(),
          status_aktif: d.status_aktif
        };
        if (ufPassVal) payload.password = ufPassVal;
        if (!isGuruMode) {
          var emEl = document.getElementById('ufEmail');
          var waEl = document.getElementById('ufWa');
          var npsnEl = document.getElementById('ufNpsn');
          if (emEl) {
            var emVal = emEl.value.trim().toLowerCase();
            if (emVal && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emVal)) {
              toast('Format email tidak valid.', 'err');
              return;
            }
            payload.email = emVal;
          }
          if (waEl) payload.no_wa = waEl.value.trim();
          if (npsnEl) payload.npsn = npsnEl.value.trim();
        }
        if (!isGuruMode) {
          var mode = document.getElementById('ufSekMode').value;
          if (mode === 'PUSAT') {
            payload.id_sekolah = 'PUSAT';
            payload.nama_sekolah = 'Admin Pusat';
          } else if (mode === '__NEW__') {
            payload.id_sekolah = (d.id_user && !isExistSek && d.id_sekolah && d.id_sekolah !== 'PUSAT') ? d.id_sekolah : '';
            payload.nama_sekolah = document.getElementById('ufSekNama').value.trim();
          } else {
            var foundSek = schools.find(function (sk) { return sk.id_sekolah === mode; });
            payload.id_sekolah = mode;
            payload.nama_sekolah = foundSek ? foundSek.nama_sekolah : mode;
          }
        }
        var reqEpoch = ApiClient.getSessionEpoch();
        var reqToken = ApiClient.getToken();
        var r = await ApiClient.call('saveUser', payload);
        if (isStaleCall(r, reqEpoch, reqToken)) return;
        if (!r || !r.success) { toast((r && r.message) || 'Gagal menyimpan akun.', 'err'); return; }
        closeModal(); toast(r.message);
        if (r.data && r.data.oneTimeTempPassword) {
          var noForceOne = r.data.wajib_ganti_sandi === false;
          showOneTimeSlipsModal(
            [{
              username_nisn: r.data.user.username_nisn,
              nama_lengkap: r.data.user.nama_lengkap,
              kelas_rombel: r.data.user.kelas_rombel,
              peran: r.data.user.peran,
              wajib_ganti_sandi: r.data.wajib_ganti_sandi,
              oneTimeTempPassword: r.data.oneTimeTempPassword
            }],
            noForceOne ? 'Kartu Login Siswa Baru' : 'Sandi Sementara Akun Baru',
            { noForceChange: noForceOne }
          );
        }
        await refreshBoot(true);
        if (!isStaleCall(null, reqEpoch, reqToken)) renderRoutePage();
      });
    };
  }

  function renderSetAkademik(body) {
    var s = getSettings();
    var rombels = state.boot.rombels || [];
    body.innerHTML =
      '<div class="card mb-16"><h3 class="mb-12">C. Tahun Ajaran &amp; Semester Aktif</h3>' +
        '<form id="akPeriodForm" class="row">' +
          '<input class="input" id="akTa" value="' + esc(s.tahun_ajaran_aktif || '2026/2027') + '" style="max-width:200px">' +
          '<select class="select" id="akSem" style="max-width:160px"><option ' + (s.semester_aktif === 'Ganjil' ? 'selected' : '') + '>Ganjil</option><option ' + (s.semester_aktif === 'Genap' ? 'selected' : '') + '>Genap</option></select>' +
          '<button class="btn btn-primary" type="submit">Simpan Periode</button>' +
        '</form>' +
      '</div>' +
      '<div class="card"><div class="card-head"><h3>Pengelolaan Kelas &amp; Rombel</h3><button class="btn btn-primary btn-sm" id="btnAddRombel">+ Tambah Rombel</button></div>' +
        '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Rombel</th><th>Tingkat</th><th>Tahun Ajaran</th><th>Semester</th><th>Aksi</th></tr></thead><tbody>' +
        rombels.map(function (r) {
          return '<tr><td><b>' + esc(r.nama_rombel) + '</b></td><td>Kelas ' + esc(r.tingkat_kelas) + '</td><td>' + esc(r.tahun_ajaran) + '</td><td>' + esc(r.semester) + '</td>' +
            '<td><button class="btn btn-danger btn-sm" data-del-rmb="' + esc(r.id_rombel) + '">Hapus</button></td></tr>';
        }).join('') +
        '</tbody></table></div>' +
      '</div>';

    var akForm = document.getElementById('akPeriodForm');
    if (akForm) akForm.onsubmit = function (e) {
      e.preventDefault();
      var subBtn = akForm.querySelector('button[type="submit"]');
      runWithBtnLock(subBtn, 'Menyimpan...', async function () {
        var reqEpoch = ApiClient.getSessionEpoch();
        var reqToken = ApiClient.getToken();
        var r = await ApiClient.call('saveBrandingSettings', { settings: { tahun_ajaran_aktif: document.getElementById('akTa').value, semester_aktif: document.getElementById('akSem').value } });
        if (isStaleCall(r, reqEpoch, reqToken)) return;
        if (r && r.success) {
          toast('Periode akademik diperbarui.');
          await refreshBoot(true);
          if (!isStaleCall(null, reqEpoch, reqToken)) renderRoutePage();
        } else toast((r && r.message) || 'Gagal memperbarui periode akademik.', 'err');
      });
    };
    var addRmbBtn = document.getElementById('btnAddRombel');
    if (addRmbBtn) addRmbBtn.onclick = function () {
      openModal('Tambah Kelas / Rombel', '<form id="rmbForm"><div class="field"><label>Nama Rombel (mis. 6C)</label><input class="input" id="rmbNama" required></div><button class="btn btn-primary" type="submit" style="width:100%">Simpan</button></form>', null, false);
      var rmbFormEl = document.getElementById('rmbForm');
      if (rmbFormEl) rmbFormEl.onsubmit = function (e) {
        e.preventDefault();
        var subBtn = rmbFormEl.querySelector('button[type="submit"]');
        runWithBtnLock(subBtn, 'Menyimpan...', async function () {
          var reqEpoch = ApiClient.getSessionEpoch();
          var reqToken = ApiClient.getToken();
          var r = await ApiClient.call('saveAkademikRombel', { nama_rombel: document.getElementById('rmbNama').value, tahun_ajaran: s.tahun_ajaran_aktif, semester: s.semester_aktif, tingkat_kelas: '6' });
          if (isStaleCall(r, reqEpoch, reqToken)) return;
          if (r && r.success) {
            closeModal(); toast(r.message);
            await refreshBoot(true);
            if (!isStaleCall(null, reqEpoch, reqToken)) renderRoutePage();
          } else toast((r && r.message) || 'Gagal menambah rombel.', 'err');
        });
      };
    };
    body.querySelectorAll('[data-del-rmb]').forEach(function (b) {
      b.onclick = function () {
        runWithBtnLock(b, 'Menghapus...', async function () {
          var reqEpoch = ApiClient.getSessionEpoch();
          var reqToken = ApiClient.getToken();
          var r = await ApiClient.call('deleteAkademikRombel', { id_rombel: b.getAttribute('data-del-rmb') });
          if (isStaleCall(r, reqEpoch, reqToken)) return;
          if (r && r.success) {
            toast('Rombel dihapus.');
            await refreshBoot(true);
            if (!isStaleCall(null, reqEpoch, reqToken)) renderRoutePage();
          } else toast((r && r.message) || 'Gagal menghapus rombel.', 'err');
        });
      };
    });
  }

  function renderSetDefaults(body) {
    var s = getSettings();
    body.innerHTML =
      '<div class="card"><h3 class="mb-16">D. Pengaturan Default Ujian &amp; Survei</h3>' +
      '<form id="defForm">' +
        '<div class="grid-2">' +
          '<div class="field"><label>Durasi Ujian Default (Menit)</label><input class="input" id="dfDur" type="number" value="' + esc(s.durasi_default_menit || 60) + '"></div>' +
          '<div class="field"><label>Acak Soal Default</label><select class="select" id="dfAcak"><option value="true" ' + (s.acak_soal_default === 'true' ? 'selected' : '') + '>Ya</option><option value="false" ' + (s.acak_soal_default === 'false' ? 'selected' : '') + '>Tidak</option></select></div>' +
          '<div class="field"><label>Publikasi Nilai Default</label><select class="select" id="dfNilai"><option value="true" ' + (s.tampilkan_nilai_default === 'true' ? 'selected' : '') + '>Tampilkan ke Siswa</option><option value="false" ' + (s.tampilkan_nilai_default === 'false' ? 'selected' : '') + '>Sembunyikan</option></select></div>' +
          '<div class="field"><label>Mode Kerahasiaan Survei Default</label><select class="select" id="dfSvMode"><option ' + (s.mode_rahasia_default === 'Anonim' ? 'selected' : '') + '>Anonim</option><option ' + (s.mode_rahasia_default === 'Teridentifikasi' ? 'selected' : '') + '>Teridentifikasi</option></select></div>' +
        '</div>' +
        '<button class="btn btn-primary" type="submit">Simpan Pengaturan Default</button>' +
      '</form></div>';

    var defFormEl = document.getElementById('defForm');
    if (defFormEl) defFormEl.onsubmit = function (e) {
      e.preventDefault();
      var subBtn = defFormEl.querySelector('button[type="submit"]');
      runWithBtnLock(subBtn, 'Menyimpan...', async function () {
        var reqEpoch = ApiClient.getSessionEpoch();
        var reqToken = ApiClient.getToken();
        var r = await ApiClient.call('saveBrandingSettings', {
          settings: {
            durasi_default_menit: document.getElementById('dfDur').value,
            acak_soal_default: document.getElementById('dfAcak').value,
            tampilkan_nilai_default: document.getElementById('dfNilai').value,
            mode_rahasia_default: document.getElementById('dfSvMode').value
          }
        });
        if (isStaleCall(r, reqEpoch, reqToken)) return;
        if (r && r.success) { toast('Pengaturan default disimpan.'); await refreshBoot(true); }
        else toast((r && r.message) || 'Gagal menyimpan pengaturan default.', 'err');
      });
    };
  }

  function renderSetPengumuman(body) {
    var user = state.boot.user;
    var isSuper = user.role === 'Super Admin';
    var isDemoAnn = !!(user && user.is_demo);
    var list = sortAnnouncementsNewest(state.boot.allAnnouncements || []);
    body.innerHTML =
      '<div class="card mb-16">' +
      (isDemoAnn ? '<div class="badge badge-warn mb-12" style="padding:10px 14px;border-radius:10px;white-space:normal;display:flex"><b>Mode Demo Baca-Saja:</b> Pembuatan dan penghapusan pengumuman dinonaktifkan pada akun uji coba.</div>' : '') +
      '<div class="card-head"><h3>' + (isSuper ? 'E. Notifikasi &amp; Pengumuman' : 'Pengumuman Sekolah') + '</h3><button class="btn btn-primary btn-sm" id="btnNewAnn"' + (isDemoAnn ? ' disabled' : '') + '>+ Buat Pengumuman / Pengingat</button></div>' +
      (list.length
        ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Judul</th><th>Sumber</th><th>Jenis</th><th>Target</th><th>Isi Pesan</th><th>Aksi</th></tr></thead><tbody>' +
          list.map(function (a) {
            var aSek = a.id_sekolah || 'PUSAT';
            var canDel = !isDemoAnn && (isSuper || (aSek === user.id_sekolah));
            return '<tr><td><b>' + esc(a.judul) + '</b></td><td><span class="badge ' + (aSek === 'PUSAT' ? 'badge-purple' : 'badge-draft') + '">' + (aSek === 'PUSAT' ? 'Pusat' : 'Sekolah') + '</span></td><td><span class="badge badge-info">' + esc(a.jenis) + '</span></td><td>' + esc(a.target_peran) + '</td><td>' + esc(a.isi_pesan) + '</td>' +
              '<td>' + (canDel ? '<button class="btn btn-danger btn-sm" data-del-ann="' + esc(a.id_notif) + '">Hapus</button>' : '<span class="text-sm text-muted">' + (isDemoAnn ? 'Mode Demo' : 'Hanya baca') + '</span>') + '</td></tr>';
          }).join('') +
          '</tbody></table></div>'
        : '<div class="empty-state" style="padding:28px 16px"><p>Belum ada pengumuman aktif. Klik <b>+ Buat Pengumuman / Pengingat</b> untuk menerbitkan informasi ke siswa.</p></div>') +
      '</div>';

    var newAnnBtn = document.getElementById('btnNewAnn');
    if (newAnnBtn && !isDemoAnn) newAnnBtn.onclick = function () {
      openModal('Buat Pengumuman / Pengingat Survei',
        '<form id="annForm">' +
          '<div class="field"><label>Judul</label><input class="input" id="anJudul" required></div>' +
          '<div class="grid-2">' +
            '<div class="field"><label>Jenis</label><select class="select" id="anJenis"><option value="Pengumuman">Pengumuman</option><option value="Jadwal_Ujian">Jadwal Ujian</option><option value="Pengingat_Survei">Pengingat Survei</option></select></div>' +
            '<div class="field"><label>Target Peran</label><select class="select" id="anTarget"><option value="Semua">Semua Pengguna' + (!isSuper ? ' Sekolah Ini' : '') + '</option><option value="Siswa">Siswa</option>' + (isSuper ? '<option value="Guru">Guru</option>' : '') + '</select></div>' +
          '</div>' +
          '<div class="field"><label>Isi Pesan</label><textarea class="textarea" id="anIsi" required></textarea></div>' +
          '<button class="btn btn-primary" type="submit" style="width:100%">Terbitkan</button>' +
        '</form>', null, false);
      var annFormEl = document.getElementById('annForm');
      if (annFormEl) annFormEl.onsubmit = function (e) {
        e.preventDefault();
        var subBtn = annFormEl.querySelector('button[type="submit"]');
        runWithBtnLock(subBtn, 'Menerbitkan...', async function () {
          var reqEpoch = ApiClient.getSessionEpoch();
          var reqToken = ApiClient.getToken();
          var r = await ApiClient.call('savePengumuman', {
            judul: document.getElementById('anJudul').value,
            jenis: document.getElementById('anJenis').value,
            target_peran: document.getElementById('anTarget').value,
            isi_pesan: document.getElementById('anIsi').value,
            tanggal_mulai: new Date(Date.now() - 60000).toISOString()
          });
          if (isStaleCall(r, reqEpoch, reqToken)) return;
          if (r && r.success) { closeModal(); toast(r.message); await refreshBoot(true); }
          else toast((r && r.message) || 'Gagal menerbitkan pengumuman.', 'err');
        });
      };
    };

    body.querySelectorAll('[data-del-ann]').forEach(function (b) {
      b.onclick = function () {
        if (!confirm('Hapus pengumuman ini secara permanen?')) return;
        runWithBtnLock(b, 'Menghapus...', async function () {
          var reqEpoch = ApiClient.getSessionEpoch();
          var reqToken = ApiClient.getToken();
          var r = await ApiClient.call('deletePengumuman', { id_notif: b.getAttribute('data-del-ann') });
          if (isStaleCall(r, reqEpoch, reqToken)) return;
          if (r && r.success) { toast('Pengumuman berhasil dihapus.'); await refreshBoot(true); }
          else toast((r && r.message) || 'Gagal menghapus pengumuman.', 'err');
        });
      };
    });
  }

  function renderSetBackup(body) {
    var backups = state.boot.backups || [];
    body.innerHTML =
      '<div class="card mb-16"><h3 class="mb-12">F. Backup &amp; Pemulihan Data</h3>' +
        '<div class="row">' +
          '<button class="btn btn-primary" data-bkp="Penuh">Backup Data Penuh</button>' +
          '<button class="btn" data-bkp="Pengguna">Backup Pengguna</button>' +
          '<button class="btn" data-bkp="Bank_Soal_Paket">Backup Bank Soal &amp; Paket</button>' +
          '<button class="btn" data-bkp="Hasil_Ujian_Survei">Backup Hasil Ujian &amp; Survei</button>' +
        '</div>' +
      '</div>' +
      '<div class="card mb-16"><h3 class="mb-12">Riwayat Pencadangan</h3>' +
        '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Waktu</th><th>Cakupan</th><th>Nama File</th><th>Dibuat Oleh</th><th>Aksi</th></tr></thead><tbody>' +
        backups.map(function (b) {
          return '<tr><td>' + esc(String(b.waktu_backup).slice(0, 19)) + '</td><td><span class="badge badge-info">' + esc(b.cakupan) + '</span></td><td><code>' + esc(b.nama_file) + '</code></td><td>' + esc(b.dibuat_oleh) + '</td>' +
            '<td><div class="row"><button class="btn btn-sm" data-dl-bkp="' + esc(b.drive_file_id) + '" data-bkp-fn="' + esc(b.nama_file) + '">Unduh JSON</button><button class="btn btn-amber btn-sm" data-rst-bkp="' + esc(b.drive_file_id) + '">Pulihkan</button></div></td></tr>';
        }).join('') +
        '</tbody></table></div>' +
      '</div>' +
      '<div class="card" style="border-color:var(--danger)"><h3 style="color:var(--danger)" class="mb-12">Zona Berbahaya: Reset Data Modul</h3>' +
        '<div class="row">' +
          '<button class="btn btn-danger btn-sm" data-reset-mod="Hasil_Ujian">Reset Hasil Ujian</button>' +
          '<button class="btn btn-danger btn-sm" data-reset-mod="Respon_Survei">Reset Respon Survei</button>' +
        '</div>' +
      '</div>';

    body.querySelectorAll('[data-bkp]').forEach(function (b) {
      b.onclick = function () {
        runWithBtnLock(b, 'Membackup...', async function () {
          var reqEpoch = ApiClient.getSessionEpoch();
          var reqToken = ApiClient.getToken();
          toast('Membuat backup ke Google Drive...', 'info');
          var r = await ApiClient.call('createBackup', { cakupan: b.getAttribute('data-bkp') });
          if (isStaleCall(r, reqEpoch, reqToken)) return;
          if (r && r.success) {
            toast(r.message);
            await refreshBoot(true);
            if (!isStaleCall(null, reqEpoch, reqToken)) renderRoutePage();
          } else toast((r && r.message) || 'Gagal membuat backup.', 'err');
        });
      };
    });
    body.querySelectorAll('[data-dl-bkp]').forEach(function (b) {
      b.onclick = function () {
        runWithBtnLock(b, 'Mengunduh...', async function () {
          var reqEpoch = ApiClient.getSessionEpoch();
          var reqToken = ApiClient.getToken();
          var r = await ApiClient.call('downloadBackupData', { drive_file_id: b.getAttribute('data-dl-bkp') });
          if (isStaleCall(r, reqEpoch, reqToken)) return;
          if (r && r.success) ReportExporter.downloadJson(b.getAttribute('data-bkp-fn'), r.data);
          else toast((r && r.message) || 'Gagal mengunduh file backup.', 'err');
        });
      };
    });
    body.querySelectorAll('[data-rst-bkp]').forEach(function (b) {
      b.onclick = function () {
        openSecurityConfirmModal('Konfirmasi Pemulihan Data', 'PULIHKAN DATA', async function (pass, phrase) {
          var reqEpoch = ApiClient.getSessionEpoch();
          var reqToken = ApiClient.getToken();
          var r = await ApiClient.call('restoreBackup', { drive_file_id: b.getAttribute('data-rst-bkp'), adminPassword: pass, confirmPhrase: phrase });
          if (isStaleCall(r, reqEpoch, reqToken)) return;
          if (r.success) { closeModal(); toast(r.message); await refreshBoot(false); } else toast(r.message, 'err');
        });
      };
    });
    body.querySelectorAll('[data-reset-mod]').forEach(function (b) {
      b.onclick = function () {
        openSecurityConfirmModal('Konfirmasi Reset Data ' + b.getAttribute('data-reset-mod'), 'HAPUS DATA', async function (pass, phrase) {
          var reqEpoch = ApiClient.getSessionEpoch();
          var reqToken = ApiClient.getToken();
          var r = await ApiClient.call('resetModuleData', { target: b.getAttribute('data-reset-mod'), adminPassword: pass, confirmPhrase: phrase });
          if (isStaleCall(r, reqEpoch, reqToken)) return;
          if (r.success) { closeModal(); toast(r.message); await refreshBoot(false); } else toast(r.message, 'err');
        });
      };
    });
  }

  function openSecurityConfirmModal(title, requiredPhrase, onConfirm) {
    openModal(
      title,
      '<form id="secConfForm">' +
        '<div class="badge badge-bad mb-16" style="padding:10px 14px;border-radius:10px;white-space:normal;display:flex">Tindakan ini akan menimpa atau menghapus data. Masukkan sandi admin dan ketikkan frasa konfirmasi.</div>' +
        renderPasswordField('scPass', 'Kata Sandi Admin Anda', 'Masukkan sandi admin', 'required') +
        '<div class="field"><label>Ketik: <code>' + esc(requiredPhrase) + '</code></label><input class="input" id="scPhrase" required></div>' +
        '<button class="btn btn-danger" type="submit" style="width:100%">Konfirmasi &amp; Jalankan</button>' +
      '</form>',
      null, false
    );
    var secFormEl = document.getElementById('secConfForm');
    if (secFormEl) secFormEl.onsubmit = function (e) {
      e.preventDefault();
      var subBtn = secFormEl.querySelector('button[type="submit"]');
      runWithBtnLock(subBtn, 'Memproses...', function () {
        return Promise.resolve(onConfirm(document.getElementById('scPass').value, document.getElementById('scPhrase').value));
      });
    };
  }

  async function renderSetSistem(body) {
    var s = getSettings();
    body.innerHTML =
      '<div class="card mb-16"><h3 class="mb-12">G. Informasi Sistem &amp; Status Layanan</h3><div id="sysHealthArea"><div class="skeleton" style="height:120px"></div></div></div>' +
      '<div class="card">' +
        '<h3 class="mb-12">Utilitas Migrasi &amp; Sinkronisasi Database (Upgrade Tanpa Sentuh Spreadsheet Lama)</h3>' +
        '<p class="text-sm text-muted mb-16">Salin atau sinkronkan data dari Spreadsheet versi lama (baca-saja, berbasis header, idempoten). Selalu jalankan <b>Pindai (Dry-Run)</b> terlebih dahulu.</p>' +
        '<div class="row mb-12">' +
          '<input class="input" id="migUrl" placeholder="Tempel URL atau ID Spreadsheet lama..." style="flex:1">' +
          '<button class="btn" id="btnMigDry">1. Pindai (Dry-Run)</button>' +
          '<button class="btn btn-primary" id="btnMigExec">2. Eksekusi Delta-Sync</button>' +
        '</div>' +
        '<div id="migResult"></div>' +
      '</div>';

    var reqEpochSys = ApiClient.getSessionEpoch();
    var reqTokenSys = ApiClient.getToken();
    var hRes = await ApiClient.call('getSystemHealth', {});
    var healthArea = document.getElementById('sysHealthArea');
    if (!isStaleCall(hRes, reqEpochSys, reqTokenSys) && hRes.success && healthArea && document.body.contains(healthArea)) {
      var h = hRes.data;
      healthArea.innerHTML =
        '<div class="grid-3 mb-16">' +
          '<div class="card"><b>Versi Aplikasi</b><div>v' + esc(h.version) + '</div></div>' +
          '<div class="card"><b>Database Sheets</b><div><span class="badge badge-ok">' + esc(h.services.sheets) + '</span></div></div>' +
          '<div class="card"><b>Drive &amp; CacheX</b><div><span class="badge badge-ok">' + esc(h.services.drive) + ' • ' + esc(h.services.cache) + '</span></div></div>' +
        '</div>' +
        '<p class="text-sm text-muted">Pembaruan: ' + esc(s.catatan_pembaruan || '') + '</p>';
    }

    function runMig(dry, btnEl) {
      var src = (document.getElementById('migUrl') || {}).value ? document.getElementById('migUrl').value.trim() : '';
      if (!src) { toast('Masukkan URL/ID Spreadsheet sumber.', 'warn'); return; }
      runWithBtnLock(btnEl, dry ? 'Memindai...' : 'Menjalankan...', async function () {
        var reqEpoch = ApiClient.getSessionEpoch();
        var reqToken = ApiClient.getToken();
        var r = await ApiClient.call('runMigration', { sourceIdOrUrl: src, dryRun: dry });
        var out = document.getElementById('migResult');
        if (isStaleCall(r, reqEpoch, reqToken) || !out || !document.body.contains(out)) return;
        if (!r || !r.success) { out.innerHTML = '<div class="badge badge-bad">' + esc((r && r.message) || 'Gagal menjalankan migrasi.') + '</div>'; return; }
        out.innerHTML = '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Sheet Target</th><th>Ditambah</th><th>Diperbarui</th><th>Dilewati</th></tr></thead><tbody>' +
          r.data.report.map(function (x) {
            return '<tr><td><b>' + esc(x.target) + '</b></td><td>' + x.inserted + '</td><td>' + x.updated + '</td><td>' + x.skipped + '</td></tr>';
          }).join('') + '</tbody></table></div>';
        toast(r.message);
        if (!dry) await refreshBoot(true);
      });
    }

    var migDryBtn = document.getElementById('btnMigDry');
    if (migDryBtn) migDryBtn.onclick = function () { runMig(true, migDryBtn); };
    var migExecBtn = document.getElementById('btnMigExec');
    if (migExecBtn) migExecBtn.onclick = function () { if (confirm('Jalankan migrasi data ke database aktif?')) runMig(false, migExecBtn); };
  }

  // ============================================
  // HALAMAN PROFIL & GANTI SANDI MANDIRI
  // ============================================
  function renderProfilPage(c) {
    var u = state.boot.user;
    var isDemoProf = !!(u && u.is_demo);
    var isSiswaProf = !!(u && u.role === 'Siswa');
    var initials = String(u.nama || 'U').split(' ').map(function (w) { return w[0]; }).slice(0, 2).join('').toUpperCase();
    var curFoto = String(u.foto_profil_url || '');

    var avatarCardHtml =
      '<div class="card">' +
        '<h3 class="mb-16">Foto Profil &amp; Pilihan Avatar</h3>' +
        '<div class="row mb-16" style="gap:16px">' +
          '<div class="profile-avatar-lg" id="profAvatarPrev">' + renderAvatarHtml(u, initials) + '</div>' +
          '<div>' +
            '<div style="font-weight:700;font-size:16px">' + esc(u.nama) + '</div>' +
            '<div class="text-sm text-muted mb-12">' + esc(u.role) + ' • <code>' + esc(u.username) + '</code></div>' +
            '<div class="row" style="gap:8px">' +
              (!isDemoProf
                ? '<label class="btn btn-primary btn-sm" style="cursor:pointer"><i data-lucide="upload"></i> Unggah Foto<input type="file" id="profFotoInp" accept="image/*" hidden></label>' +
                  (curFoto ? '<button type="button" class="btn btn-sm" id="btnResetAvatar">Pakai Inisial</button>' : '')
                : '<span class="badge badge-draft">Foto dikunci di Mode Demo</span>') +
            '</div>' +
          '</div>' +
        '</div>' +
        (!isDemoProf
          ? '<div class="text-sm text-muted mb-12"><b>Atau pilih salah satu avatar siap pakai (klik langsung ganti):</b></div>' +
            '<div class="avatar-gallery">' +
              AVATAR_PRESETS.map(function (av) {
                var sel = curFoto === av.id ? 'selected' : '';
                return '<button type="button" class="avatar-opt ' + sel + '" data-pick-av="' + esc(av.id) + '">' +
                  '<img src="' + esc(av.src) + '" alt="' + esc(av.label) + '">' +
                  '<span>' + esc(av.label) + '</span>' +
                '</button>';
              }).join('') +
            '</div>'
          : '') +
      '</div>';

    var accountInfoCardHtml =
      '<div class="card" style="height:fit-content"><h3 class="mb-12">Informasi Akun</h3>' +
        '<p><b>Nama:</b> ' + esc(u.nama) + '</p>' +
        '<p><b>Username / NISN:</b> <code>' + esc(u.username) + '</code></p>' +
        '<p><b>Peran:</b> <span class="badge badge-info">' + esc(u.role) + '</span>' + (isDemoProf ? ' <span class="badge badge-warn">Demo</span>' : '') + '</p>' +
        '<p><b>Sekolah / Unit:</b> ' + esc(u.nama_sekolah || (u.id_sekolah === 'PUSAT' ? 'Admin Pusat' : (u.id_sekolah || '-'))) + (u.id_sekolah ? ' (<code>' + esc(u.id_sekolah) + '</code>)' : '') + '</p>' +
        (u.kelas_rombel ? '<p><b>Kelas:</b> ' + esc(u.kelas_rombel) + '</p>' : '') +
        '<div class="mt-12" style="padding-top:12px;border-top:1px solid var(--border-color)">' +
          '<button type="button" class="btn btn-danger btn-sm" id="btnProfileLogout" style="width:100%"><i data-lucide="log-out" aria-hidden="true"></i> Keluar dari Akun</button>' +
        '</div>' +
      '</div>';

    c.innerHTML =
      (isDemoProf ? '<div class="badge badge-warn mb-16" style="padding:10px 14px;border-radius:10px;white-space:normal;display:flex"><b>Mode Demo Baca-Saja:</b> Perubahan foto profil dan kata sandi akun demo dinonaktifkan agar akun uji coba tetap siap digunakan.</div>' : '') +
      (isSiswaProf
        ? '<div class="grid-2">' + avatarCardHtml + accountInfoCardHtml + '</div>'
        : '<div class="grid-2">' +
            '<div style="display:grid;gap:18px">' + avatarCardHtml + accountInfoCardHtml + '</div>' +
            '<div class="card" style="height:fit-content"><h3 class="mb-12">Ubah Kata Sandi Mandiri</h3>' +
              (isDemoProf
                ? '<div class="text-sm text-muted">Kata sandi akun uji coba dikelola oleh sistem dan tidak dapat diubah di Mode Demo.</div>'
                : '<form id="ownPassForm">' +
                    renderPasswordField('opOld', 'Kata Sandi Saat Ini', 'Masukkan sandi saat ini', 'required') +
                    renderPasswordField('opNew1', 'Kata Sandi Baru (min. 6 karakter)', 'Minimal 6 karakter', 'minlength="6" required') +
                    renderPasswordField('opNew2', 'Ulangi Kata Sandi Baru', 'Ketik ulang kata sandi baru', 'minlength="6" required') +
                    '<button class="btn btn-primary" type="submit">Perbarui Kata Sandi</button>' +
                  '</form>') +
            '</div>' +
          '</div>');

    bindPasswordToggles(c);
    refreshIcons();

    var profLogoutBtn = document.getElementById('btnProfileLogout');
    if (profLogoutBtn) {
      profLogoutBtn.onclick = performSafeLogout;
    }

    var isAvatarSaving = false;
    async function applyAvatarChange(payload, triggerBtn) {
      if (isAvatarSaving) return;
      isAvatarSaving = true;
      if (triggerBtn) triggerBtn.disabled = true;
      try {
        var reqEpoch = ApiClient.getSessionEpoch();
        var reqToken = ApiClient.getToken();
        toast('Menyimpan foto profil...', 'info');
        var res = await ApiClient.call('updateOwnProfileAvatar', payload);
        if (isStaleCall(res, reqEpoch, reqToken) || !state.boot || !state.boot.user) return;
        if (!res || !res.success) { toast((res && res.message) || 'Gagal memperbarui foto profil.', 'err'); return; }
        state.boot.user.foto_profil_url = (res.data && res.data.foto_profil_url) || '';
        ApiClient.setBootCache(state.boot);
        toast('Foto profil diperbarui!');
        renderAppShell();
      } finally {
        isAvatarSaving = false;
        if (triggerBtn && document.body.contains(triggerBtn)) triggerBtn.disabled = false;
      }
    }

    c.querySelectorAll('[data-pick-av]').forEach(function (btn) {
      btn.onclick = function () {
        applyAvatarChange({ mode: 'avatar', avatar_id: btn.getAttribute('data-pick-av') }, btn);
      };
    });

    var resetBtn = document.getElementById('btnResetAvatar');
    if (resetBtn) {
      resetBtn.onclick = function () {
        applyAvatarChange({ mode: 'reset' }, resetBtn);
      };
    }

    var profFotoInp = document.getElementById('profFotoInp');
    if (profFotoInp) {
      profFotoInp.onchange = async function (ev) {
        var file = ev.target.files && ev.target.files[0];
        if (!file) return;
        var reqEpoch = ApiClient.getSessionEpoch();
        var reqToken = ApiClient.getToken();
        profFotoInp.disabled = true;
        try {
          var cropped = await resizePhotoForUpload(file, 256, true);
          if (isStaleCall(null, reqEpoch, reqToken)) return;
          await applyAvatarChange({ mode: 'upload', mimeType: cropped.mimeType, base64: cropped.base64 });
        } catch (err) {
          if (!isStaleCall(null, reqEpoch, reqToken)) toast((err && err.message) || 'Gagal mengunggah foto.', 'err');
        } finally {
          if (document.body.contains(profFotoInp)) {
            profFotoInp.disabled = false;
            profFotoInp.value = '';
          }
        }
      };
    }

    var ownPassFormEl = document.getElementById('ownPassForm');
    if (ownPassFormEl) ownPassFormEl.onsubmit = function (e) {
      e.preventDefault();
      var p1 = document.getElementById('opNew1').value;
      var p2 = document.getElementById('opNew2').value;
      if (p1 !== p2) { toast('Konfirmasi sandi tidak cocok.', 'err'); return; }
      var subBtn = ownPassFormEl.querySelector('button[type="submit"]');
      runWithBtnLock(subBtn, 'Menyimpan...', async function () {
        var reqEpoch = ApiClient.getSessionEpoch();
        var reqToken = ApiClient.getToken();
        var r = await ApiClient.call('changeOwnPassword', { oldPassword: document.getElementById('opOld').value, newPassword: p1 });
        if (isStaleCall(r, reqEpoch, reqToken)) return;
        if (r && r.success) {
          if (r.data && r.data.token) ApiClient.setToken(r.data.token);
          toast(r.message);
          var ownFormEl = document.getElementById('ownPassForm');
          if (ownFormEl) ownFormEl.reset();
        } else toast((r && r.message) || 'Gagal memperbarui kata sandi.', 'err');
      });
    };
  }

  // ============================================
  // HALAMAN PANDUAN PENGGUNAAN (RUANG ADYNA HELP CENTER)
  // ============================================
  function renderPanduanPage(c) {
    var role = (state.boot && state.boot.user && state.boot.user.role) || 'Siswa';
    var verTxt = (state.boot && state.boot.version) ? ('v' + state.boot.version) : 'v1.0.0';
    var defaultTab = role === 'Super Admin' ? 'admin' : (role === 'Guru' ? 'guru' : 'siswa');
    var activeTab = state.subTab.panduan || defaultTab;

    var roleDefs = [];
    if (role === 'Super Admin') {
      roleDefs.push({
        id: 'admin',
        title: 'Panduan Admin Pusat',
        icon: 'shield-check',
        desc: 'Susun bank soal pusat berbasis Kisi-Kisi Pusmendik, daftarkan sekolah pembeli, serta pantau sesi nasional & pencadangan.',
        scopeLabel: 'Admin Pusat',
        steps: [
          {
            num: 1,
            category: 'Bank Soal & Kisi-Kisi',
            icon: 'layers',
            title: 'Susun Paket TKA & Labeli Indikator Pusmendik',
            desc: 'Buka menu <b>Paket &amp; Soal Ujian</b>, klik <b>+ Buat Paket Baru</b>, lalu input manual atau impor massal soal lewat <b>Template Word (.docx)</b> / <b>Excel (.xlsx)</b>. Pilih <b>Indikator Kisi-Kisi Pusmendik Kemendikdasmen</b> (BSKAP 047/2025) pada tiap soal agar analisis indikator lemah otomatis terpetakan.',
            route: 'paket_ujian',
            btnText: 'Kelola Paket Pusat'
          },
          {
            num: 2,
            category: 'Sekolah & Akun Guru',
            icon: 'building-2',
            title: 'Daftarkan Sekolah Pembeli, Kode Aktivasi & Akun',
            desc: 'Buka <b>Pengaturan &amp; Branding &rarr; B. Akun &amp; Keamanan</b> untuk menambah akun <b>Guru</b>, mencetak kartu peserta massal, memantau waktu <b>Login Terakhir</b>, serta mengatur <b>Kode Registrasi &amp; Mode Demo</b>.',
            route: 'pengaturan',
            subTabProp: 'pengaturan',
            subTabVal: 'akun',
            btnText: 'Kelola Akun'
          },
          {
            num: 3,
            category: 'Monitoring, Analisis & Backup',
            icon: 'activity',
            title: 'Pantau Nasional, Analisis Indikator, Survei & Backup',
            desc: 'Pantau ujian per sekolah di <b>Monitoring Ujian</b>, lihat peta kelemahan indikator TKA di <b>Rekap &amp; Grafik</b>, kelola <b>Survei Lingkungan Belajar</b> &amp; <b>Survei Karakter</b> secara terpisah, serta lakukan pencadangan berkala di tab <b>F. Backup &amp; Pemulihan</b>.',
            route: 'proktor',
            btnText: 'Monitoring Nasional'
          }
        ]
      });
    }
    roleDefs.push({
      id: 'guru',
      title: 'Panduan Guru / Sekolah',
      icon: 'graduation-cap',
      desc: 'Kelola akun & kartu peserta siswa, uji coba soal Non-DB, terbitkan pengumuman, pantau ujian & analisis indikator Kisi-Kisi Pusmendik.',
      scopeLabel: 'Guru / Sekolah',
      steps: [
        {
          num: 1,
          category: 'Siswa & Kartu Peserta',
          icon: 'users',
          title: 'Tambah Siswa, Lihat Kata Sandi & Cetak Kartu Peserta',
          desc: 'Buka menu <b>Siswa Sekolah</b> lalu klik <b>+ Tambah Siswa</b> atau <b>Impor Excel Siswa</b> (NISN berawalan angka <code>0</code> aman tersimpan). Kata sandi langsung dibuatkan Guru sehingga siswa tidak perlu mengganti sandi saat login. Sandi siswa tampil di tabel (dengan tombol mata, salin, &amp; <b>Atur Sandi</b> untuk siswa lama) beserta waktu <b>Login Terakhir</b>. Klik <b>Cetak Kartu Peserta</b> untuk mencetak massal <b>10 atau 8 kartu per lembar A4</b> lengkap dengan <b>QR Code portal</b> serta nama &amp; NIP Kepala Sekolah/Guru.',
          route: 'kelola_siswa',
          btnText: 'Buka Siswa Sekolah'
        },
        {
          num: 2,
          category: 'Simulasi Guru',
          icon: 'play-circle',
          title: 'Uji Coba Soal TKA & Survei (Non-DB)',
          desc: 'Buka <b>Paket &amp; Simulasi Ujian</b> (atau menu <b>Survei Lingkungan Belajar</b> &amp; <b>Survei Karakter</b>), lalu klik <b>Mulai Uji Coba</b>. Hasil uji coba tetap menampilkan skor dan pembahasan, namun bersifat <b>Non-DB</b> sehingga tidak masuk ke database nilai siswa.',
          route: 'paket_ujian',
          btnText: 'Mulai Uji Coba'
        },
        {
          num: 3,
          category: 'Jadwal & Token',
          icon: 'key-round',
          title: 'Atur Jadwal, Token & Aturan Kerjakan Ulang',
          desc: 'Di tab <b>2. Jadwal, Token &amp; Aturan Sekolah</b>, ubah Status menjadi <b>Aktif</b>, atur durasi &amp; jam jadwal, serta pilih apakah siswa <b>Wajib Token</b> dan boleh <b>Kerjakan Ulang</b>.',
          route: 'paket_ujian',
          btnText: 'Atur Token'
        },
        {
          num: 4,
          category: 'Pengumuman Sekolah',
          icon: 'megaphone',
          title: 'Terbitkan Pengumuman Sekolah ke Dashboard Siswa',
          desc: 'Buka menu <b>Pengumuman Sekolah</b> di sidebar Guru untuk membuat pengumuman jadwal ujian atau pengingat survei. Pengumuman terbaru otomatis tampil menonjol di bagian paling atas Dashboard Siswa sekolah Anda.',
          route: 'pengumuman_guru',
          btnText: 'Buka Pengumuman'
        },
        {
          num: 5,
          category: 'Monitoring Live',
          icon: 'monitor-check',
          title: 'Pantau Ujian, Jam Login & Cegah Kecurangan di Rumah',
          desc: 'Buka menu <b>Monitoring Ujian</b>. Klik <b>Mode Proyektor</b> agar token mudah dibaca kelas. Pantau kolom <b>Login Terakhir</b>, <b>Riwayat &amp; Durasi</b>, dan klik <b>Detail Riwayat</b> untuk memeriksa akses ujian dari rumah. Gunakan tombol <b>Tutup Sesi</b> setelah jam ujian berakhir.',
          route: 'proktor',
          btnText: 'Buka Monitoring'
        },
        {
          num: 6,
          category: 'Analisis & Rekap Nilai',
          icon: 'bar-chart-3',
          title: 'Analisis Indikator Kisi-Kisi Pusmendik & Ekspor Laporan',
          desc: 'Buka menu <b>Rekap &amp; Grafik</b>. Urutkan nilai (Tertinggi/Terendah/A–Z), klik <b>Detail</b> di baris siswa untuk melihat kekuatan &amp; kelemahan per anak, lalu buka tab <b>2. Analisis Indikator Lemah</b> (peta Kisi-Kisi resmi Pusmendik Kemendikdasmen: Bahasa Indonesia &amp; Matematika) dan tab <b>3. Butir Soal Tersulit</b>. Unduh lengkap lewat <b>Unduh Excel (+ Analisis)</b> atau <b>PDF Analisis Indikator</b>.',
          route: 'laporan',
          btnText: 'Buka Rekap & Analisis'
        }
      ]
    });
    roleDefs.push({
      id: 'siswa',
      title: 'Panduan Siswa Peserta',
      icon: 'user-check',
      desc: 'Masuk dengan scan QR Code atau NISN, cek pengumuman sekolah, kerjakan ujian TKA & survei, lalu lihat hasil nilai.',
      scopeLabel: 'Siswa Peserta',
      steps: [
        {
          num: 1,
          category: 'Masuk Portal',
          icon: 'shield',
          title: 'Masuk dengan Scan QR Kartu Peserta atau NISN',
          desc: 'Pindai <b>QR Code</b> pada Kartu Peserta menggunakan kamera HP agar langsung menuju alamat portal tanpa mengetik link. Masuk memakai <b>NISN</b> (termasuk yang berawalan angka <code>0</code>) dan kata sandi dari Guru — kamu bisa langsung masuk tanpa perlu mengganti kata sandi. Jika lupa kata sandi, hubungi Guru sekolahmu.',
          route: 'profil',
          btnText: 'Profil Saya'
        },
        {
          num: 2,
          category: 'Pengumuman & Ujian',
          icon: 'file-edit',
          title: 'Cek Pengumuman Sekolah & Mulai Ujian TKA',
          desc: 'Perhatikan kotak <b>Pengumuman Sekolah</b> di bagian paling atas Dashboard untuk info jadwal dari Guru. Lalu buka menu <b>Ujian TKA</b>, klik <b>Mulai Ujian</b>, dan masukkan 6 digit Token dari Guru (bila paket mewajibkan token).',
          route: 'ujian_siswa',
          btnText: 'Buka Ujian TKA'
        },
        {
          num: 3,
          category: 'Pelaksanaan CBT',
          icon: 'clock',
          title: 'Kerjakan Soal CBT dengan Tenang',
          desc: 'Jawaban otomatis tersimpan tiap berpindah soal maupun secara berkala. Gunakan tombol pengatur ukuran huruf untuk membaca teks panjang, tombol <b>Tandai Ragu-Ragu</b>, serta panel navigasi nomor di kanan. Jangan berpindah tab browser saat ujian berlangsung.',
          route: '',
          btnText: ''
        },
        {
          num: 4,
          category: 'Nilai & Survei',
          icon: 'award',
          title: 'Lihat Hasil Nilai & Isi Survei Lingkungan & Karakter',
          desc: 'Setelah klik <b>Selesai &amp; Kumpulkan</b>, jika Guru mengizinkan latihan ulang maka tombol <b>Kerjakan Ulang</b> akan tersedia. Cek riwayat nilai di menu <b>Hasil Nilai</b>, serta lengkapi <b>Survei Lingkungan Belajar</b> dan <b>Survei Karakter</b> di masing-masing menu sidebar.',
          route: 'laporan',
          btnText: 'Lihat Hasil Nilai'
        }
      ]
    });

    if (!roleDefs.some(function (t) { return t.id === activeTab; })) {
      activeTab = roleDefs[0].id;
    }
    state.subTab.panduan = activeTab;

    var faqs = [
      {
        idx: 0,
        q: '1. Bagaimana cara mengetahui jika siswa membuka ujian dari rumah di luar jam kelas?',
        a: 'Buka menu <b>Monitoring Ujian</b>, lalu lihat kolom <b>Login Terakhir</b> dan tombol <b>Detail Riwayat</b> pada baris siswa. Di sana tercatat lengkap jam mulai, jam selesai, durasi, serta percobaan ke-1, ke-2, dst. Guru juga bisa klik <b>Tutup Sesi</b> saat jam ujian kelas usai.'
      },
      {
        idx: 1,
        q: '2. Apakah uji coba simulasi Guru atau Admin masuk ke database dan nilai siswa?',
        a: 'Tidak. Mode uji coba (<b>Mulai Uji Coba</b>) bagi Guru maupun Admin untuk soal TKA serta Survei Lingkungan &amp; Karakter bersifat <b>Non-DB</b>: tetap menghitung penskoran nilai &amp; pembahasan, namun tidak disimpan ke database.'
      },
      {
        idx: 2,
        q: '3. Apa yang dilakukan bila HP/laptop siswa mati atau terputus saat ujian?',
        a: 'Jawaban tersimpan lokal &amp; otomatis ke server. Siswa cukup login kembali lalu klik <b>Lanjutkan Ujian</b> (atau Guru klik <b>Reset Login</b> di Monitoring Ujian bila sesi terkunci).'
      },
      {
        idx: 3,
        q: '4. Bagaimana cara mencetak Kartu Peserta dengan QR Code dan kata sandi siswa?',
        a: 'Buka menu <b>Siswa Sekolah &rarr; Cetak Kartu Peserta</b>. Pilih kelas, ukuran kertas <b>10 Kartu (Default)</b> atau <b>8 Kartu per lembar A4</b>, pastikan QR Code aktif, serta pilih penanda tangan opsional (Kepala Sekolah atau Guru beserta NIP). Untuk siswa lama yang sandinya tertulis <i>Belum tercatat</i>, klik tombol <b>Atur Sandi</b> (atau <b>Reset Sandi Massal per Kelas</b>) sekali agar kata sandinya otomatis tampil di tabel dan tercetak di kartu.'
      },
      {
        idx: 4,
        q: '5. Bagaimana cara melihat indikator Kisi-Kisi Pusmendik yang lemah untuk remedial?',
        a: 'Buka menu <b>Rekap &amp; Grafik</b>, pilih paket ujiannya, lalu buka tab <b>2. Analisis Indikator Lemah</b> untuk melihat peta capaian resmi Pusmendik Kemendikdasmen (BSKAP No. 047/H/AN/2025) beserta saran tindak lanjutnya, dan tab <b>3. Butir Soal Tersulit</b> untuk melihat nomor soal yang paling banyak salah. Seluruh analisis bisa diunduh lewat <b>Unduh Excel (+ Analisis)</b> atau <b>PDF Analisis Indikator</b>.'
      }
    ];

    if (!state.guideUI) {
      state.guideUI = { q: '', faqQ: '', openFaqs: { 0: true } };
    }
    var gState = state.guideUI;

    var allowedRoutes = {};
    getMenuItems(role).forEach(function (m) {
      allowedRoutes[m.id] = m.label;
    });

    function toPlainSearch(str) {
      return String(str || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&rarr;/g, '->')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
    }

    var roleCardsHtml = roleDefs.map(function (r) {
      var isAct = r.id === activeTab;
      return '<button type="button" class="guide-role-card ' + (isAct ? 'active' : '') + '" data-gmode="' + esc(r.id) + '" aria-pressed="' + (isAct ? 'true' : 'false') + '">' +
        '<div>' +
          '<div class="guide-role-head mb-12" style="margin-bottom:8px">' +
            '<div class="guide-role-head-left">' +
              '<div class="guide-role-ico"><i data-lucide="' + esc(r.icon) + '"></i></div>' +
              '<div class="guide-role-title">' + esc(r.title) + '</div>' +
            '</div>' +
            (isAct ? '<span class="badge badge-info" style="font-size:10.5px">Aktif</span>' : '') +
          '</div>' +
          '<p class="guide-role-desc">' + esc(r.desc) + '</p>' +
        '</div>' +
        '<div class="guide-role-foot">' +
          '<span>' + r.steps.length + ' Langkah Panduan</span>' +
          '<span>' + (isAct ? 'Sedang Dibuka' : 'Pilih Panduan') + '</span>' +
        '</div>' +
      '</button>';
    }).join('');

    c.innerHTML =
      '<div class="guide-page">' +
        '<section class="guide-hero" aria-label="Pusat Panduan RUANG ADYNA">' +
          '<div class="guide-hero-top">' +
            '<div class="guide-hero-brand">' +
              '<div class="guide-hero-ico"><i data-lucide="book-open-check"></i></div>' +
              '<div style="min-width:0">' +
                '<h2 class="guide-hero-title">Pusat Panduan RUANG ADYNA</h2>' +
                '<p class="guide-hero-desc">Panduan penggunaan interaktif CBT TKA SD 2027 serta Survei Lingkungan &amp; Karakter untuk Admin Pusat, Guru Sekolah, dan Siswa Peserta.</p>' +
              '</div>' +
            '</div>' +
            '<span class="guide-ver-pill"><i data-lucide="sparkles"></i> ' + esc(verTxt) + ' • ' + roleDefs.length + ' Panduan Peran</span>' +
          '</div>' +
          '<div class="guide-hero-search-row">' +
            '<div class="guide-search-wrap">' +
              '<span class="guide-search-ico"><i data-lucide="search"></i></span>' +
              '<input type="search" class="guide-search-input" id="guideSearchInput" value="' + esc(gState.q) + '" placeholder="Cari judul langkah, isi tutorial, kategori, atau FAQ (mis. token, simulasi)..." aria-label="Cari panduan dan FAQ">' +
              '<button type="button" class="guide-search-clear ' + (gState.q ? '' : 'hidden') + '" id="guideSearchClear" title="Hapus pencarian" aria-label="Hapus pencarian"><i data-lucide="x"></i></button>' +
            '</div>' +
            '<div class="guide-search-meta" id="guideSearchMeta"></div>' +
          '</div>' +
        '</section>' +
        '<div class="guide-role-grid ' + (roleDefs.length === 2 ? 'cols-2' : '') + '" id="guideRoleGrid">' +
          roleCardsHtml +
        '</div>' +
        '<section class="guide-section-card" id="guideStepsSection" aria-label="Panduan Langkah demi Langkah"></section>' +
        '<section class="guide-section-card" aria-label="Tanya Jawab Singkat FAQ">' +
          '<div class="guide-section-head">' +
            '<div class="row" style="gap:8px">' +
              '<i data-lucide="help-circle" style="width:19px;height:19px;color:var(--brand-accent)"></i>' +
              '<h3>Tanya Jawab Singkat (FAQ)</h3>' +
              '<span class="badge badge-info" id="guideFaqCountBadge">' + faqs.length + ' Pertanyaan</span>' +
            '</div>' +
            '<div class="guide-faq-tools">' +
              '<input type="search" class="input guide-faq-filter" id="guideFaqFilterInput" value="' + esc(gState.faqQ) + '" placeholder="Filter cepat FAQ..." aria-label="Cari pertanyaan FAQ">' +
            '</div>' +
          '</div>' +
          '<div id="guideFaqContainer"></div>' +
        '</section>' +
        '<div class="guide-footer-bar">' +
          '<span class="text-sm text-muted">Menampilkan panduan resmi <b>RUANG ADYNA</b> (' + esc(verTxt) + ') sesuai alur kerja sistem.</span>' +
          '<button type="button" class="btn btn-sm" id="btnGuideBackTop"><i data-lucide="arrow-up"></i> Kembali ke Atas</button>' +
        '</div>' +
      '</div>';

    function renderStepsSection() {
      var curRoleObj = roleDefs.find(function (r) { return r.id === state.subTab.panduan; }) || roleDefs[0];
      var qLow = String(gState.q || '').trim().toLowerCase();
      var allSteps = curRoleObj.steps;
      var matchedSteps = qLow
        ? allSteps.filter(function (st) {
            var hay = toPlainSearch(st.category + ' ' + st.title + ' ' + st.desc);
            return hay.indexOf(qLow) > -1;
          })
        : allSteps;

      var secEl = document.getElementById('guideStepsSection');
      if (!secEl) return 0;

      var stepsBody = matchedSteps.length
        ? '<div class="guide-timeline">' +
            matchedSteps.map(function (st) {
              var actionHtml = '';
              if (st.route && allowedRoutes[st.route]) {
                actionHtml = '<button type="button" class="btn btn-sm btn-primary" data-guide-go="' + esc(st.route) + '"' +
                  (st.subTabProp ? ' data-guide-subprop="' + esc(st.subTabProp) + '" data-guide-subval="' + esc(st.subTabVal) + '"' : '') +
                  '>' + esc(st.btnText) + ' <i data-lucide="arrow-right"></i></button>';
              } else if (st.route) {
                actionHtml = '<span class="badge badge-draft"><i data-lucide="lock" style="width:12px;height:12px"></i> Khusus akun ' + esc(curRoleObj.scopeLabel) + '</span>';
              }
              return '<article class="guide-step">' +
                '<div class="guide-step-node" aria-hidden="true">' + st.num + '</div>' +
                '<div class="guide-step-card">' +
                  '<div class="guide-step-top">' +
                    '<div class="guide-step-title-wrap">' +
                      '<div class="guide-step-ico"><i data-lucide="' + esc(st.icon) + '"></i></div>' +
                      '<div style="min-width:0">' +
                        '<div class="guide-step-cat">' + esc(st.category) + '</div>' +
                        '<h4 class="guide-step-title">' + esc(st.title) + '</h4>' +
                      '</div>' +
                    '</div>' +
                  '</div>' +
                  '<p class="guide-step-desc">' + st.desc + '</p>' +
                  (actionHtml ? '<div class="guide-step-actions">' + actionHtml + '</div>' : '') +
                '</div>' +
              '</article>';
            }).join('') +
          '</div>'
        : '<div class="empty-state" style="padding:28px 16px">' +
            '<div class="empty-icon"><i data-lucide="search-x" style="width:24px;height:24px"></i></div>' +
            '<h4 style="margin:0 0 6px;color:var(--text-primary)">Langkah Panduan Tidak Ditemukan</h4>' +
            '<p class="text-sm text-muted" style="margin:0 0 14px">Tidak ada tutorial pada <b>' + esc(curRoleObj.title) + '</b> yang cocok dengan kata kunci “' + esc(gState.q) + '”.</p>' +
            '<button type="button" class="btn btn-sm btn-primary" id="btnResetGuideSteps"><i data-lucide="rotate-ccw"></i> Reset Pencarian</button>' +
          '</div>';

      secEl.innerHTML =
        '<div class="guide-section-head">' +
          '<div class="row" style="gap:8px">' +
            '<i data-lucide="' + esc(curRoleObj.icon) + '" style="width:19px;height:19px;color:var(--brand-accent)"></i>' +
            '<h3>' + esc(curRoleObj.title) + '</h3>' +
          '</div>' +
          '<span class="badge badge-info">' + matchedSteps.length + ' dari ' + allSteps.length + ' Langkah</span>' +
        '</div>' +
        stepsBody;

      var rstBtn = document.getElementById('btnResetGuideSteps');
      if (rstBtn) rstBtn.onclick = resetGuideFilters;

      secEl.querySelectorAll('[data-guide-go]').forEach(function (b) {
        b.onclick = function () {
          var rt = b.getAttribute('data-guide-go');
          var sp = b.getAttribute('data-guide-subprop');
          var sv = b.getAttribute('data-guide-subval');
          if (sp && sv) state.subTab[sp] = sv;
          state.activeRoute = rt;
          renderAppShell();
        };
      });
      return matchedSteps.length;
    }

    function renderFaqSection() {
      var qMain = String(gState.q || '').trim().toLowerCase();
      var qFaq = String(gState.faqQ || '').trim().toLowerCase();
      var matchedFaqs = faqs.filter(function (f) {
        var hay = toPlainSearch(f.q + ' ' + f.a);
        if (qMain && hay.indexOf(qMain) === -1) return false;
        if (qFaq && hay.indexOf(qFaq) === -1) return false;
        return true;
      });

      var faqWrap = document.getElementById('guideFaqContainer');
      var badgeEl = document.getElementById('guideFaqCountBadge');
      if (badgeEl) badgeEl.textContent = matchedFaqs.length + ' dari ' + faqs.length + ' Pertanyaan';
      if (!faqWrap) return 0;

      if (!matchedFaqs.length) {
        faqWrap.innerHTML =
          '<div class="empty-state" style="padding:22px 16px">' +
            '<p class="text-sm text-muted" style="margin:0 0 10px">Tidak ada pertanyaan FAQ yang cocok dengan pencarian Anda.</p>' +
            '<button type="button" class="btn btn-sm" id="btnResetFaqSearch"><i data-lucide="rotate-ccw"></i> Tampilkan Semua FAQ</button>' +
          '</div>';
        var rstFaq = document.getElementById('btnResetFaqSearch');
        if (rstFaq) rstFaq.onclick = resetGuideFilters;
        return 0;
      }

      faqWrap.innerHTML =
        '<div class="guide-faq-list">' +
          matchedFaqs.map(function (item) {
            var isOpen = !!gState.openFaqs[item.idx] || !!(qMain || qFaq);
            return '<div class="guide-faq-item ' + (isOpen ? 'open' : '') + '" data-faq-idx="' + item.idx + '">' +
              '<button type="button" class="guide-faq-trigger" aria-expanded="' + (isOpen ? 'true' : 'false') + '" aria-controls="faqPanel_' + item.idx + '">' +
                '<span>' + esc(item.q) + '</span>' +
                '<i data-lucide="chevron-down" class="guide-faq-chev"></i>' +
              '</button>' +
              '<div class="guide-faq-panel" id="faqPanel_' + item.idx + '">' +
                '<div class="guide-faq-panel-inner">' +
                  '<div class="guide-faq-ans">' + item.a + '</div>' +
                '</div>' +
              '</div>' +
            '</div>';
          }).join('') +
        '</div>';

      faqWrap.querySelectorAll('.guide-faq-item').forEach(function (itemEl) {
        var trig = itemEl.querySelector('.guide-faq-trigger');
        var idx = Number(itemEl.getAttribute('data-faq-idx'));
        if (!trig) return;
        trig.onclick = function () {
          var nextOpen = !itemEl.classList.contains('open');
          itemEl.classList.toggle('open', nextOpen);
          trig.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
          gState.openFaqs[idx] = nextOpen;
        };
      });
      return matchedFaqs.length;
    }

    function resetGuideFilters() {
      gState.q = '';
      gState.faqQ = '';
      var mainInp = document.getElementById('guideSearchInput');
      var faqInp = document.getElementById('guideFaqFilterInput');
      if (mainInp) mainInp.value = '';
      if (faqInp) faqInp.value = '';
      var clrBtn = document.getElementById('guideSearchClear');
      if (clrBtn) clrBtn.classList.add('hidden');
      updateAllGuideResults();
    }

    function countMatchedSteps() {
      var curRoleObj = roleDefs.find(function (r) { return r.id === state.subTab.panduan; }) || roleDefs[0];
      var qLow = String(gState.q || '').trim().toLowerCase();
      return qLow
        ? curRoleObj.steps.filter(function (st) { return toPlainSearch(st.category + ' ' + st.title + ' ' + st.desc).indexOf(qLow) > -1; }).length
        : curRoleObj.steps.length;
    }

    function updateAllGuideResults() {
      var stepCnt = renderStepsSection();
      var faqCnt = renderFaqSection();
      var metaEl = document.getElementById('guideSearchMeta');
      if (metaEl) {
        metaEl.textContent = stepCnt + ' langkah • ' + faqCnt + ' FAQ';
      }
      refreshIcons();
    }

    var searchInp = document.getElementById('guideSearchInput');
    var clearBtn = document.getElementById('guideSearchClear');
    if (searchInp) {
      searchInp.oninput = function () {
        gState.q = searchInp.value;
        if (clearBtn) clearBtn.classList.toggle('hidden', !gState.q);
        updateAllGuideResults();
      };
    }
    if (clearBtn) {
      clearBtn.onclick = function () {
        gState.q = '';
        if (searchInp) {
          searchInp.value = '';
          searchInp.focus();
        }
        clearBtn.classList.add('hidden');
        updateAllGuideResults();
      };
    }

    var faqFilterInp = document.getElementById('guideFaqFilterInput');
    if (faqFilterInp) {
      faqFilterInp.oninput = function () {
        gState.faqQ = faqFilterInp.value;
        var faqCnt = renderFaqSection();
        var metaEl = document.getElementById('guideSearchMeta');
        if (metaEl) metaEl.textContent = countMatchedSteps() + ' langkah • ' + faqCnt + ' FAQ';
        refreshIcons();
      };
    }

    c.querySelectorAll('[data-gmode]').forEach(function (b) {
      b.onclick = function () {
        state.subTab.panduan = b.getAttribute('data-gmode');
        renderPanduanPage(c);
      };
    });

    var backTopBtn = document.getElementById('btnGuideBackTop');
    if (backTopBtn) {
      backTopBtn.onclick = function () {
        try { window.scrollTo({ top: 0, behavior: 'smooth' }); }
        catch (e) { window.scrollTo(0, 0); }
      };
    }

    updateAllGuideResults();
  }

  // Mulai Aplikasi
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
})();
