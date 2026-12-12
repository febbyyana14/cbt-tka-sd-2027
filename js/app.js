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
    subTab: {
      survei: 'daftar',
      pengaturan: 'branding',
      laporan: 'nilai'
    },
    exam: null,          // State ujian aktif siswa
    surveyRun: null,     // State pengisian survei aktif
    chartInstances: {},
    proktorTimer: null,
    examTimer: null,
    autosaveTimer: null,
    lastActivityTs: Date.now()
  };

  // ============================================
  // UTILITAS UI, TOAST, MODAL, ESCAPE HTML & BRANDING
  // ============================================
  function esc(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function toast(msg, type) {
    var cls = type === 'err' ? 'toast-err' : (type === 'warn' ? 'toast-warn' : (type === 'info' ? 'toast-info' : 'toast-ok'));
    var el = document.createElement('div');
    el.className = 'toast ' + cls;
    el.textContent = msg;
    toastRoot.appendChild(el);
    setTimeout(function () { el.remove(); }, 3500);
  }

  function openModal(title, bodyHtml, footHtml, large) {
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
    modalRoot.innerHTML = '';
  }

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      try { window.lucide.createIcons(); } catch (e) {}
    }
  }

  function getSettings() {
    if (state.boot && state.boot.settings) return state.boot.settings;
    if (state.publicBranding && state.publicBranding.branding) return state.publicBranding.branding;
    return {
      nama_aplikasi: 'CBT TKA SD 2027',
      nama_website: 'Portal Evaluasi & Survei SD',
      deskripsi_aplikasi: 'Computer Based Test Tes Kemampuan Akademik & Survei Lingkungan Belajar Sekolah Dasar',
      identitas_sekolah: 'Sekolah Dasar Negeri',
      warna_utama: '#0F275C',
      warna_aksen: '#2563EB',
      mode_tampilan: 'light',
      teks_footer: '© 2027 CBT TKA SD • Sistem Evaluasi Digital Sekolah Dasar'
    };
  }

  function applyBranding() {
    var s = getSettings();
    var doc = document.documentElement;
    if (s.warna_utama) doc.style.setProperty('--brand-primary', s.warna_utama);
    if (s.warna_aksen) doc.style.setProperty('--brand-accent', s.warna_aksen);

    var localTheme = '';
    try { localTheme = localStorage.getItem('cbt_tka_theme_override') || ''; } catch (e) {}
    var theme = localTheme || s.mode_tampilan || 'light';
    doc.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');

    var titleEl = document.getElementById('pageTitle');
    if (titleEl) titleEl.textContent = (s.nama_aplikasi || 'CBT TKA SD 2027') + ' — ' + (s.identitas_sekolah || '');
    var descEl = document.getElementById('pageDesc');
    if (descEl && s.deskripsi_aplikasi) descEl.setAttribute('content', s.deskripsi_aplikasi);
    var favEl = document.getElementById('pageFavicon');
    if (favEl && s.favicon_url) favEl.setAttribute('href', s.favicon_url);
  }

  function toggleThemeMode() {
    var cur = document.documentElement.getAttribute('data-theme') || 'light';
    var next = cur === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('cbt_tka_theme_override', next); } catch (e) {}
    document.documentElement.setAttribute('data-theme', next);
    toast('Mode ' + (next === 'dark' ? 'Gelap' : 'Terang') + ' diaktifkan.', 'info');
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
    if (state.autosaveTimer) { clearInterval(state.autosaveTimer); state.autosaveTimer = null; }
  }

  // ============================================
  // INITIALISASI APLIKASI (INSTANT BOOT + SWR)
  // ============================================
  async function initApp() {
    window.addEventListener('mousemove', function () { state.lastActivityTs = Date.now(); }, { passive: true });
    window.addEventListener('keydown', function () { state.lastActivityTs = Date.now(); }, { passive: true });

    var token = ApiClient.getToken();
    if (!token) {
      renderLoginScreen();
      ApiClient.publicConfig().then(function (pub) {
        if (pub) {
          state.publicBranding = pub;
          applyBranding();
          if (!ApiClient.getToken()) renderLoginScreen();
        }
      });
      return;
    }

    // SWR: Jika ada cache boot lokal, langsung render tanpa tunggu RTT GAS!
    var cached = ApiClient.getBootCache();
    if (cached && cached.data && cached.data.user) {
      state.boot = cached.data;
      applyBranding();
      renderAppShell();
      // Refresh diam-diam di latar belakang
      refreshBoot(true);
    } else {
      await refreshBoot(false);
    }
  }

  async function refreshBoot(silent) {
    var res = await ApiClient.call('boot', {});
    if (!res.success) {
      if (!silent) {
        ApiClient.setToken('');
        ApiClient.setBootCache(null);
        renderLoginScreen(res.message);
      }
      return false;
    }
    state.boot = res.data;
    ApiClient.setBootCache(res.data);
    applyBranding();
    if (!state.exam && !state.surveyRun) {
      renderAppShell();
    }
    return true;
  }

  // ============================================
  // HALAMAN 1: LOGIN & PAKSA GANTI SANDI SEMENTARA
  // ============================================
  function renderLoginScreen(bannerErr) {
    stopBackgroundTimers();
    destroyCharts();
    var s = getSettings();
    var hasConfig = !!ApiClient.getGasUrl();

    root.innerHTML =
      '<div class="login-shell">' +
        '<div class="login-grid">' +
          '<div class="login-hero">' +
            '<div>' +
              '<div class="login-brand-row mb-16">' +
                '<div class="login-brand-logo">' +
                  (s.logo_aplikasi_url ? '<img src="' + esc(s.logo_aplikasi_url) + '" alt="Logo">' : 'TKA') +
                '</div>' +
                '<div>' +
                  '<div style="font-size:12px;opacity:.82;text-transform:uppercase;letter-spacing:.08em">' + esc(s.identitas_sekolah || 'Sekolah Dasar') + '</div>' +
                  '<h2 style="font-size:20px;font-weight:800">' + esc(s.nama_aplikasi || 'CBT TKA SD 2027') + '</h2>' +
                '</div>' +
              '</div>' +
              '<p style="font-size:14px;opacity:.92;margin:0">' + esc(s.deskripsi_aplikasi || '') + '</p>' +
              '<div class="login-ann-list">' +
                '<div class="login-ann-item"><strong>📘 Evaluasi TKA SD 2027</strong><span>Bahasa Indonesia &amp; Matematika dengan timer otomatis dan koreksi instan.</span></div>' +
                '<div class="login-ann-item"><strong>🛡️ Survei Lingkungan Belajar</strong><span>Modul survei digital terpisah dengan jaminan kerahasiaan responden.</span></div>' +
              '</div>' +
            '</div>' +
            '<div style="font-size:12px;opacity:.75">' + esc(s.nama_website || '') + ' • Tahun Ajaran ' + esc(s.tahun_ajaran_aktif || '2026/2027') + '</div>' +
          '</div>' +
          '<div class="login-form-pane">' +
            '<h1 style="font-size:24px;font-weight:800;margin-bottom:6px">Masuk ke Portal</h1>' +
            '<p class="text-muted mb-20">Gunakan Username / NISN dan kata sandi akun Anda.</p>' +
            (!hasConfig ? '<div class="badge badge-warn mb-16" style="padding:10px 14px;border-radius:10px;white-space:normal">⚠️ <b>GAS_URL</b> di <code>js/config.js</code> belum diisi. Isi URL Web App Apps Script terlebih dahulu.</div>' : '') +
            (bannerErr ? '<div class="badge badge-bad mb-16" style="padding:10px 14px;border-radius:10px;white-space:normal">' + esc(bannerErr) + '</div>' : '') +
            '<form id="loginForm">' +
              '<div class="field"><label for="loginUser">Username / NISN</label><input class="input" id="loginUser" placeholder="Masukkan NISN atau username" required autocomplete="username"></div>' +
              renderPasswordField('loginPass', 'Kata Sandi', 'Masukkan kata sandi', 'required autocomplete="current-password"') +
              '<div id="loginErr" class="field-err mb-12"></div>' +
              '<button class="btn btn-primary btn-lg" id="loginBtn" type="submit" style="width:100%">Masuk Sekarang</button>' +
            '</form>' +
          '</div>' +
        '</div>' +
        '<div class="login-footer">' + esc(s.teks_footer || '') + '</div>' +
      '</div>';

    bindPasswordToggles(root);

    document.getElementById('loginForm').onsubmit = async function (e) {
      e.preventDefault();
      var btn = document.getElementById('loginBtn');
      var errEl = document.getElementById('loginErr');
      errEl.textContent = '';
      btn.disabled = true;
      btn.textContent = 'Memverifikasi...';

      var res = await ApiClient.call('login', {
        username: document.getElementById('loginUser').value.trim(),
        password: document.getElementById('loginPass').value
      });

      btn.disabled = false;
      btn.textContent = 'Masuk Sekarang';

      if (!res.success) {
        errEl.textContent = res.message || 'Login gagal.';
        return;
      }
      ApiClient.setToken(res.data.token);
      toast('Selamat datang, ' + res.data.user.nama + '!');
      await refreshBoot(false);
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

    document.getElementById('forcePassForm').onsubmit = async function (e) {
      e.preventDefault();
      var p1 = document.getElementById('fpNew1').value;
      var p2 = document.getElementById('fpNew2').value;
      var err = document.getElementById('fpErr');
      if (p1.length < 6) { err.textContent = 'Minimal 6 karakter.'; return; }
      if (p1 !== p2) { err.textContent = 'Konfirmasi kata sandi tidak cocok.'; return; }

      var res = await ApiClient.call('changeOwnPassword', { newPassword: p1 });
      if (!res.success) { err.textContent = res.message; return; }
      if (res.data && res.data.token) ApiClient.setToken(res.data.token);
      closeModal();
      toast('Kata sandi baru berhasil disimpan!');
      await refreshBoot(false);
    };
  }

  // ============================================
  // SHELL APLIKASI & NAVIGASI SIDEBAR / MOBILE
  // ============================================
  function getMenuItems(role) {
    var items = [{ id: 'dashboard', label: 'Dashboard', icon: 'layout-dashboard' }];
    if (role === 'Super Admin' || role === 'Guru') {
      items.push({ id: 'bank_soal', label: 'Bank Soal & Impor', icon: 'book-open' });
      items.push({ id: 'paket_ujian', label: 'Paket & Jadwal Ujian', icon: 'clipboard-list' });
    }
    if (role === 'Super Admin' || role === 'Proktor' || role === 'Guru') {
      items.push({ id: 'proktor', label: 'Ruang Proktor', icon: 'monitor-check' });
    }
    if (role === 'Siswa') {
      items.push({ id: 'ujian_siswa', label: 'Ujian TKA', icon: 'file-edit' });
    }
    items.push({ id: 'survei', label: 'Survei Lingkungan', icon: 'clipboard-check' });
    if (role === 'Super Admin' || role === 'Guru' || role === 'Siswa') {
      items.push({ id: 'laporan', label: role === 'Siswa' ? 'Hasil Nilai' : 'Rekap & Grafik', icon: 'bar-chart-3' });
    }
    if (role === 'Super Admin') {
      items.push({ id: 'pengaturan', label: 'Pengaturan & Branding', icon: 'settings' });
    }
    items.push({ id: 'profil', label: 'Profil & Sandi', icon: 'user-cog' });
    return items;
  }

  function renderAppShell() {
    if (!state.boot || !state.boot.user) return;
    stopBackgroundTimers();
    destroyCharts();

    var user = state.boot.user;
    var s = getSettings();
    var menus = getMenuItems(user.role);
    if (!menus.some(function (m) { return m.id === state.activeRoute; })) {
      state.activeRoute = 'dashboard';
    }

    var annCount = (state.boot.announcements || []).length;
    var initials = String(user.nama || 'U').split(' ').map(function (w) { return w[0]; }).slice(0, 2).join('').toUpperCase();

    var sidebarHtml =
      '<aside class="sidebar" id="sidebarNav">' +
        '<div class="sidebar-brand">' +
          '<div class="sidebar-logo">' + (s.logo_aplikasi_url ? '<img src="' + esc(s.logo_aplikasi_url) + '" alt="Logo">' : 'TKA') + '</div>' +
          '<div class="sidebar-brand-txt"><strong>' + esc(s.nama_aplikasi || 'CBT TKA SD') + '</strong><small>' + esc(s.identitas_sekolah || '') + '</small></div>' +
        '</div>' +
        '<div class="sidebar-nav">' +
          menus.map(function (m) {
            return '<button class="nav-item ' + (state.activeRoute === m.id ? 'active' : '') + '" data-route="' + m.id + '">' +
              '<i data-lucide="' + m.icon + '"></i><span>' + esc(m.label) + '</span>' +
            '</button>';
          }).join('') +
        '</div>' +
        '<div class="sidebar-foot">' +
          '<button class="nav-item nav-logout" id="logoutBtn"><i data-lucide="log-out"></i><span>Keluar</span></button>' +
        '</div>' +
      '</aside>';

    var bnavItems = menus.slice(0, 4);
    var bottomNavHtml =
      '<nav class="bottom-nav">' +
        bnavItems.map(function (m) {
          return '<button class="bnav-btn ' + (state.activeRoute === m.id ? 'active' : '') + '" data-route="' + m.id + '">' +
            '<i data-lucide="' + m.icon + '" style="width:18px;height:18px"></i><span>' + esc(m.label.split(' ')[0]) + '</span>' +
          '</button>';
        }).join('') +
      '</nav>';

    root.innerHTML =
      '<div class="app-shell">' +
        sidebarHtml +
        '<div class="main-wrap">' +
          '<header class="topbar">' +
            '<div class="topbar-left">' +
              '<button class="icon-btn mobile-toggle" id="menuToggleBtn" type="button"><i data-lucide="menu"></i></button>' +
              '<div class="topbar-greeting">' +
                '<h2>Selamat Datang, ' + esc(user.nama) + ' 👋</h2>' +
                '<p>' + esc(user.role) + (user.kelas_rombel ? ' • Kelas ' + esc(user.kelas_rombel) : '') + ' • TA ' + esc(s.tahun_ajaran_aktif || '2026/2027') + '</p>' +
              '</div>' +
            '</div>' +
            '<div class="topbar-right">' +
              '<button class="icon-btn" id="themeToggleBtn" type="button" title="Ubah Mode Terang/Gelap"><i data-lucide="sun-moon"></i></button>' +
              '<button class="icon-btn" id="notifBtn" type="button" title="Pengumuman">' +
                '<i data-lucide="bell"></i>' +
                (annCount > 0 ? '<span class="notif-dot">' + annCount + '</span>' : '') +
              '</button>' +
              '<div class="user-pill" data-route="profil">' +
                '<div class="user-avatar">' + esc(initials) + '</div>' +
                '<div class="user-meta"><strong>' + esc(user.username) + '</strong><small>' + esc(user.role) + '</small></div>' +
              '</div>' +
            '</div>' +
          '</header>' +
          '<main class="page-content" id="pageContent"></main>' +
          '<footer class="app-footer">' +
            '<span>' + esc(s.teks_footer || '') + '</span>' +
            '<span>v' + esc(state.boot.version || '1.0.0') + ' • ' + esc(s.semester_aktif || 'Genap') + '</span>' +
          '</footer>' +
        '</div>' +
        bottomNavHtml +
      '</div>';

    // Binding Navigasi Instan (0 ms)
    root.querySelectorAll('[data-route]').forEach(function (btn) {
      btn.onclick = function () {
        state.activeRoute = btn.getAttribute('data-route');
        var sb = document.getElementById('sidebarNav');
        if (sb) sb.classList.remove('open');
        renderAppShell();
      };
    });

    document.getElementById('menuToggleBtn').onclick = function () {
      document.getElementById('sidebarNav').classList.toggle('open');
    };
    document.getElementById('themeToggleBtn').onclick = toggleThemeMode;
    document.getElementById('notifBtn').onclick = showNotificationsModal;
    document.getElementById('logoutBtn').onclick = async function () {
      await ApiClient.call('logout', {});
      ApiClient.setToken('');
      ApiClient.setBootCache(null);
      state.boot = null;
      renderLoginScreen();
    };

    renderRoutePage();
    refreshIcons();

    if (user.wajib_ganti_sandi) {
      showForcedPasswordModal();
    }
  }

  function showNotificationsModal() {
    var list = state.boot.announcements || [];
    var html = !list.length
      ? '<div class="empty-state"><p>Tidak ada pengumuman aktif saat ini.</p></div>'
      : list.map(function (a) {
          var badgeCls = a.jenis === 'Jadwal_Ujian' ? 'badge-ok' : (a.jenis === 'Pengingat_Survei' ? 'badge-purple' : 'badge-info');
          return '<div class="card mb-12">' +
            '<div class="row between mb-12"><strong>' + esc(a.judul) + '</strong><span class="badge ' + badgeCls + '">' + esc(a.jenis) + '</span></div>' +
            '<p style="margin:0">' + esc(a.isi_pesan) + '</p>' +
          '</div>';
        }).join('');
    openModal('Pengumuman & Pemberitahuan', html, null, false);
  }

  function renderRoutePage() {
    var c = document.getElementById('pageContent');
    if (!c) return;
    destroyCharts();

    switch (state.activeRoute) {
      case 'dashboard': renderDashboard(c); break;
      case 'bank_soal': renderBankSoal(c); break;
      case 'paket_ujian': renderPaketUjian(c); break;
      case 'proktor': renderProktorRoom(c); break;
      case 'ujian_siswa': renderStudentExamList(c); break;
      case 'survei': renderSurveiModule(c); break;
      case 'laporan': renderLaporanModule(c); break;
      case 'pengaturan': renderPengaturanModule(c); break;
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

      c.innerHTML =
        '<div class="student-hero">' +
          '<div>' +
            '<h2 style="font-size:20px;font-weight:800;margin-bottom:4px">Semangat Belajar &amp; Ujian CBT TKA 2027! 🚀</h2>' +
            '<p style="margin:0;color:var(--text-secondary)">Selesaikan tryout Bahasa Indonesia &amp; Matematika serta isi Survei Lingkungan Belajar dengan tenang.</p>' +
          '</div>' +
          '<button class="btn btn-primary" id="btnGoUjian"><i data-lucide="play-circle"></i> Mulai Ujian</button>' +
        '</div>' +
        '<div class="kpi-grid">' +
          '<div class="kpi-card kpi-blue"><div class="kpi-icon"><i data-lucide="book-open"></i></div><div><div class="kpi-val">' + pakets.length + '</div><div class="kpi-lbl">Paket Ujian TKA</div><div class="kpi-sub">' + doneExams + ' selesai</div></div></div>' +
          '<div class="kpi-card kpi-green"><div class="kpi-icon"><i data-lucide="check-circle-2"></i></div><div><div class="kpi-val">' + doneExams + '</div><div class="kpi-lbl">Ujian Selesai</div><div class="kpi-sub">Tersimpan otomatis</div></div></div>' +
          '<div class="kpi-card kpi-purple"><div class="kpi-icon"><i data-lucide="clipboard-check"></i></div><div><div class="kpi-val">' + doneSurveys + '/' + surveis.length + '</div><div class="kpi-lbl">Survei Lingkungan</div><div class="kpi-sub">Rahasia &amp; Terpisah</div></div></div>' +
          '<div class="kpi-card kpi-amber"><div class="kpi-icon"><i data-lucide="award"></i></div><div><div class="kpi-val">' + esc(avgScore) + '</div><div class="kpi-lbl">Rata-rata Nilai</div><div class="kpi-sub">Sesuai kebijakan sekolah</div></div></div>' +
        '</div>' +
        '<div class="grid-dash">' +
          '<div class="card">' +
            '<div class="card-head"><h3>Daftar Ujian &amp; Survei Anda</h3></div>' +
            renderQuickStudentCards(pakets, surveis) +
          '</div>' +
          '<div class="card">' +
            '<div class="card-head"><h3>Pengumuman Sekolah</h3></div>' +
            renderAnnCards(anns) +
          '</div>' +
        '</div>';

      document.getElementById('btnGoUjian').onclick = function () { state.activeRoute = 'ujian_siswa'; renderAppShell(); };
      bindStudentQuickActions(c);
      return;
    }

    // Dashboard Admin / Guru / Proktor
    var totalSoal = b.soalCount !== undefined ? b.soalCount : (b.soalList ? b.soalList.length : '-');
    var activePakets = pakets.filter(function (p) { return p.status_paket === 'Aktif'; }).length;
    var numericScores = hasil.map(function (h) { return Number(h.skor_akhir || 0); });
    var avg = numericScores.length ? (numericScores.reduce(function (a, x) { return a + x; }, 0) / numericScores.length).toFixed(1) : '0.0';

    c.innerHTML =
      '<div class="kpi-grid">' +
        '<div class="kpi-card kpi-blue"><div class="kpi-icon"><i data-lucide="book-open"></i></div><div><div class="kpi-val">' + esc(totalSoal) + '</div><div class="kpi-lbl">Soal Bank TKA</div><div class="kpi-sub">Bahasa Indonesia &amp; Matematika</div></div></div>' +
        '<div class="kpi-card kpi-green"><div class="kpi-icon"><i data-lucide="clipboard-list"></i></div><div><div class="kpi-val">' + activePakets + '</div><div class="kpi-lbl">Paket Ujian Aktif</div><div class="kpi-sub">Total ' + pakets.length + ' paket</div></div></div>' +
        '<div class="kpi-card kpi-amber"><div class="kpi-icon"><i data-lucide="clipboard-check"></i></div><div><div class="kpi-val">' + surveis.length + '</div><div class="kpi-lbl">Survei Lingkungan</div><div class="kpi-sub">Penyimpanan Terisolasi</div></div></div>' +
        '<div class="kpi-card kpi-purple"><div class="kpi-icon"><i data-lucide="award"></i></div><div><div class="kpi-val">' + esc(avg) + '</div><div class="kpi-lbl">Rata-rata Skor TKA</div><div class="kpi-sub">' + hasil.length + ' peserta terkumpul</div></div></div>' +
      '</div>' +
      '<div class="grid-dash">' +
        '<div class="card">' +
          '<div class="card-head"><h3>Progres &amp; Statistik TKA (Bahasa Indonesia vs Matematika)</h3>' +
            '<span class="badge badge-info">Grafik Capaian</span>' +
          '</div>' +
          '<div style="height:270px;position:relative"><canvas id="dashChart"></canvas></div>' +
        '</div>' +
        '<div style="display:grid;gap:18px">' +
          '<div class="card">' +
            '<div class="card-head"><h3>Jadwal Ujian &amp; Survei Aktif</h3></div>' +
            (pakets.length ? pakets.slice(0, 4).map(function (p) {
              return '<div class="row between mb-12" style="padding-bottom:10px;border-bottom:1px solid var(--border-color)">' +
                '<div><strong>' + esc(p.nama_paket) + '</strong><div class="text-sm text-muted">' + esc(p.mapel) + ' • ' + p.durasi_menit + ' menit • Token: <b>' + esc(p.token_ujian || '-') + '</b></div></div>' +
                '<button class="btn btn-sm" data-goto="proktor">Pantau</button>' +
              '</div>';
            }).join('') : '<p class="text-muted">Belum ada paket ujian.</p>') +
          '</div>' +
          '<div class="card">' +
            '<div class="card-head"><h3>Pengumuman Sekolah</h3></div>' +
            renderAnnCards(anns) +
          '</div>' +
        '</div>' +
      '</div>';

    c.querySelectorAll('[data-goto]').forEach(function (el) {
      el.onclick = function () { state.activeRoute = el.getAttribute('data-goto'); renderAppShell(); };
    });

    renderDashboardChart(hasil);
  }

  function renderDashboardChart(hasil) {
    var canvas = document.getElementById('dashChart');
    if (!canvas || !window.Chart) return;
    var bi = hasil.filter(function (r) { return r.mapel === 'Bahasa Indonesia'; }).map(function (r) { return Number(r.skor_akhir || 0); });
    var mtk = hasil.filter(function (r) { return r.mapel === 'Matematika'; }).map(function (r) { return Number(r.skor_akhir || 0); });
    var avgBi = bi.length ? (bi.reduce(function (a, b) { return a + b; }, 0) / bi.length) : 0;
    var avgMtk = mtk.length ? (mtk.reduce(function (a, b) { return a + b; }, 0) / mtk.length) : 0;

    state.chartInstances.dash = new window.Chart(canvas, {
      type: 'bar',
      data: {
        labels: ['Bahasa Indonesia', 'Matematika'],
        datasets: [
          {
            label: 'Rata-rata Skor',
            data: [avgBi.toFixed(1), avgMtk.toFixed(1)],
            backgroundColor: ['#2563EB', '#10B981'],
            borderRadius: 10,
            barThickness: 48
          },
          {
            label: 'Jumlah Peserta Submit',
            data: [bi.length, mtk.length],
            backgroundColor: ['#93C5FD', '#6EE7B7'],
            borderRadius: 10,
            barThickness: 48
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: { y: { beginAtZero: true, max: 100 } }
      }
    });
  }

  function renderAnnCards(anns) {
    if (!anns.length) return '<p class="text-muted">Belum ada pengumuman aktif.</p>';
    return anns.slice(0, 3).map(function (a) {
      var cls = a.jenis === 'Pengingat_Survei' ? 'badge-purple' : 'badge-ok';
      return '<div style="padding:10px 12px;border-radius:12px;background:var(--bg-subtle);margin-bottom:8px">' +
        '<div class="row between mb-12" style="margin-bottom:4px"><strong>' + esc(a.judul) + '</strong><span class="badge ' + cls + '">' + esc(a.jenis) + '</span></div>' +
        '<div class="text-sm text-muted">' + esc(a.isi_pesan) + '</div>' +
      '</div>';
    }).join('');
  }

  function renderQuickStudentCards(pakets, surveis) {
    var html = '';
    pakets.forEach(function (p) {
      var isDone = p.status_sesi_siswa === 'Selesai';
      html += '<div class="row between mb-12" style="padding:12px;border:1px solid var(--border-color);border-radius:12px">' +
        '<div><strong>' + esc(p.nama_paket) + '</strong><div class="text-sm text-muted">' + esc(p.mapel) + ' • ' + p.jumlah_soal + ' soal • ' + p.durasi_menit + ' mnt</div></div>' +
        (isDone ? '<span class="badge badge-ok">Selesai</span>' : '<button class="btn btn-primary btn-sm" data-start-exam="' + esc(p.id_paket) + '">Kerjakan</button>') +
      '</div>';
    });
    surveis.forEach(function (sv) {
      var isDone = sv.status_respon_saya === 'Selesai';
      html += '<div class="row between mb-12" style="padding:12px;border:1px solid var(--border-color);border-radius:12px;background:var(--kpi-purple-bg)">' +
        '<div><strong>' + esc(sv.judul_survei) + '</strong><div class="text-sm text-muted">Survei Lingkungan • Progres ' + sv.progres_saya + '%</div></div>' +
        (isDone ? '<span class="badge badge-ok">Selesai</span>' : '<button class="btn btn-navy btn-sm" data-start-survey="' + esc(sv.id_survei) + '">Isi Survei</button>') +
      '</div>';
    });
    return html || '<div class="empty-state"><p>Belum ada ujian atau survei aktif untuk Anda.</p></div>';
  }

  function bindStudentQuickActions(c) {
    c.querySelectorAll('[data-start-exam]').forEach(function (btn) {
      btn.onclick = function () { promptStartExam(btn.getAttribute('data-start-exam')); };
    });
    c.querySelectorAll('[data-start-survey]').forEach(function (btn) {
      btn.onclick = function () { promptStartSurvey(btn.getAttribute('data-start-survey')); };
    });
  }

  // ============================================
  // HALAMAN 3: BANK SOAL & IMPOR MASSAL (EXCEL/WORD/PDF/GAMBAR)
  // ============================================
  function getKategoriPresets(mapelFilter) {
    var mapels = mapelFilter ? [mapelFilter] : ['Bahasa Indonesia', 'Matematika'];
    var list = [];
    mapels.forEach(function (m) {
      for (var t = 1; t <= 3; t++) list.push('Try Out ' + m + ' ' + t);
      for (var p = 1; p <= 5; p++) list.push('Prediksi TKA ' + m + ' ' + p);
    });
    list.push('Latihan Soal', 'Umum');
    (state.boot.soalList || []).forEach(function (s) {
      var k = String(s.kategori_paket || '').trim();
      if (k && list.indexOf(k) === -1) list.push(k);
    });
    return list;
  }

  function openImageLightbox(src, title) {
    if (!src) return;
    openModal(
      title || 'Pratinjau Gambar Soal',
      '<div style="text-align:center"><img src="' + esc(src) + '" alt="Gambar Soal" style="max-width:100%;max-height:70vh;border-radius:12px;border:1px solid var(--border-color)"></div>',
      null,
      true
    );
  }

  function renderBankSoal(c) {
    var selectedIds = {};
    var activeKatChip = '';

    c.innerHTML =
      '<div class="card mb-20">' +
        '<div class="row between">' +
          '<div><h3 style="font-size:18px">Bank Soal TKA SD (Bahasa Indonesia &amp; Matematika)</h3><p class="text-sm text-muted" style="margin:2px 0 0">Kelola per Try Out (1–3) &amp; Prediksi TKA (1–5). Mendukung impor Excel, Word (beserta gambar), PDF, dan file gambar soal.</p></div>' +
          '<div class="row">' +
            '<button class="btn btn-navy" id="btnImportSoal"><i data-lucide="upload"></i> Impor Massal (Excel / Word / PDF / Gambar)</button>' +
            '<button class="btn btn-primary" id="btnAddSoal"><i data-lucide="plus"></i> Tambah Soal Manual</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="cat-pills" id="bankKatChips"></div>' +
        '<div class="row between mb-16">' +
          '<div class="row">' +
            '<select class="select" id="filterMapel" style="max-width:190px"><option value="">Semua Mapel</option><option value="Bahasa Indonesia">Bahasa Indonesia</option><option value="Matematika">Matematika</option></select>' +
            '<select class="select" id="filterKat" style="max-width:250px"><option value="">Semua Try Out / Prediksi</option></select>' +
            '<input class="input" id="searchSoal" placeholder="Cari pertanyaan atau topik..." style="max-width:240px">' +
          '</div>' +
          '<div class="row hidden" id="bulkActionBar">' +
            '<span class="badge badge-info" id="bulkSelCount">0 dipilih</span>' +
            '<button class="btn btn-primary btn-sm" id="btnMakePaketFromSel">Jadikan Paket Ujian</button>' +
            '<button class="btn btn-danger btn-sm" id="btnDelSelectedSoal">Hapus Terpilih</button>' +
          '</div>' +
        '</div>' +
        '<div id="bankSoalTableWrap"></div>' +
      '</div>';

    function syncKatDropdownAndChips() {
      var all = state.boot.soalList || [];
      var counts = {};
      all.forEach(function (s) {
        var k = String(s.kategori_paket || 'Umum').trim() || 'Umum';
        counts[k] = (counts[k] || 0) + 1;
      });
      var katKeys = Object.keys(counts).sort();

      var sel = document.getElementById('filterKat');
      var curVal = sel.value || activeKatChip;
      sel.innerHTML = '<option value="">Semua Try Out / Prediksi</option>' +
        katKeys.map(function (k) { return '<option value="' + esc(k) + '">' + esc(k) + ' (' + counts[k] + ')</option>'; }).join('');
      if (curVal && katKeys.indexOf(curVal) > -1) sel.value = curVal;

      var chips = document.getElementById('bankKatChips');
      chips.innerHTML =
        '<button type="button" class="cat-chip ' + (!activeKatChip ? 'active' : '') + '" data-chip="">Semua <span class="cnt">' + all.length + '</span></button>' +
        katKeys.map(function (k) {
          return '<button type="button" class="cat-chip ' + (activeKatChip === k ? 'active' : '') + '" data-chip="' + esc(k) + '">' +
            esc(k) + ' <span class="cnt">' + counts[k] + '</span></button>';
        }).join('');

      chips.querySelectorAll('[data-chip]').forEach(function (ch) {
        ch.onclick = function () {
          activeKatChip = ch.getAttribute('data-chip');
          document.getElementById('filterKat').value = activeKatChip;
          syncKatDropdownAndChips();
          drawTable();
        };
      });
    }

    function updateBulkBar() {
      var keys = Object.keys(selectedIds).filter(function (k) { return selectedIds[k]; });
      var bar = document.getElementById('bulkActionBar');
      if (keys.length) {
        bar.classList.remove('hidden');
        document.getElementById('bulkSelCount').textContent = keys.length + ' dipilih';
      } else {
        bar.classList.add('hidden');
      }
    }

    function drawTable() {
      var mapelF = document.getElementById('filterMapel').value;
      var katF = document.getElementById('filterKat').value;
      var qF = document.getElementById('searchSoal').value.toLowerCase();
      var filtered = (state.boot.soalList || []).filter(function (s) {
        if (mapelF && s.mapel !== mapelF) return false;
        if (katF && (String(s.kategori_paket || 'Umum').trim() || 'Umum') !== katF) return false;
        if (qF && (String(s.pertanyaan_html) + ' ' + String(s.topik_kd) + ' ' + String(s.kategori_paket || '')).toLowerCase().indexOf(qF) === -1) return false;
        return true;
      });

      var wrap = document.getElementById('bankSoalTableWrap');
      if (!filtered.length) {
        wrap.innerHTML = '<div class="empty-state"><div class="empty-icon"><i data-lucide="book-open"></i></div><p>Belum ada soal yang cocok. Tambah manual atau impor dari file Excel/Word/PDF/Gambar.</p></div>';
        refreshIcons();
        return;
      }
      wrap.innerHTML =
        '<div class="tbl-wrap"><table class="tbl"><thead><tr>' +
          '<th style="width:36px"><input type="checkbox" id="chkAllSoal"></th>' +
          '<th>Mapel &amp; Grup</th><th>Gambar</th><th>Pertanyaan</th><th>Tipe</th><th>Kunci</th><th>Aksi</th>' +
        '</tr></thead><tbody>' +
        filtered.map(function (s) {
          var badge = s.mapel === 'Matematika' ? 'badge-ok' : 'badge-info';
          var kat = String(s.kategori_paket || 'Umum').trim() || 'Umum';
          var checked = selectedIds[s.id_soal] ? 'checked' : '';
          return '<tr>' +
            '<td><input type="checkbox" class="soal-row-chk" value="' + esc(s.id_soal) + '" ' + checked + '></td>' +
            '<td><span class="badge ' + badge + '">' + esc(s.mapel) + '</span><div class="text-sm text-muted" style="margin-top:4px">' + esc(kat) + ' • ' + esc(s.topik_kd) + '</div></td>' +
            '<td>' + (s.url_gambar_drive ? '<img src="' + esc(s.url_gambar_drive) + '" class="img-thumb-preview" data-zoom-img="' + esc(s.url_gambar_drive) + '" alt="Stimulus">' : '<span class="text-muted text-sm">-</span>') + '</td>' +
            '<td style="max-width:340px">' + esc(String(s.pertanyaan_html).replace(/<[^>]+>/g, '').slice(0, 110)) + '</td>' +
            '<td><span class="badge badge-draft">' + esc(s.tipe_soal) + '</span></td>' +
            '<td><b>' + esc(s.kunci_jawaban) + '</b></td>' +
            '<td><div class="row">' +
              '<button class="btn btn-sm" data-edit-soal="' + esc(s.id_soal) + '">Edit</button>' +
              '<button class="btn btn-danger btn-sm" data-del-soal="' + esc(s.id_soal) + '">Hapus</button>' +
            '</div></td>' +
          '</tr>';
        }).join('') +
        '</tbody></table></div>';

      var chkAll = document.getElementById('chkAllSoal');
      if (chkAll) {
        chkAll.onchange = function () {
          filtered.forEach(function (s) { selectedIds[s.id_soal] = chkAll.checked; });
          wrap.querySelectorAll('.soal-row-chk').forEach(function (cb) { cb.checked = chkAll.checked; });
          updateBulkBar();
        };
      }
      wrap.querySelectorAll('.soal-row-chk').forEach(function (cb) {
        cb.onchange = function () { selectedIds[cb.value] = cb.checked; updateBulkBar(); };
      });
      wrap.querySelectorAll('[data-zoom-img]').forEach(function (img) {
        img.onclick = function () { openImageLightbox(img.getAttribute('data-zoom-img'), 'Gambar Stimulus Soal'); };
      });
      wrap.querySelectorAll('[data-edit-soal]').forEach(function (b) {
        b.onclick = function () {
          var found = (state.boot.soalList || []).find(function (x) { return x.id_soal === b.getAttribute('data-edit-soal'); });
          openSoalEditorModal(found);
        };
      });
      wrap.querySelectorAll('[data-del-soal]').forEach(function (b) {
        b.onclick = async function () {
          if (!confirm('Hapus soal ini dari Bank Soal?')) return;
          var res = await ApiClient.call('deleteSoal', { id_soal: b.getAttribute('data-del-soal') });
          if (res.success) {
            state.boot.soalList = (state.boot.soalList || []).filter(function (x) { return x.id_soal !== b.getAttribute('data-del-soal'); });
            state.boot.soalCount = state.boot.soalList.length;
            delete selectedIds[b.getAttribute('data-del-soal')];
            toast('Soal dihapus.');
            syncKatDropdownAndChips();
            updateBulkBar();
            drawTable();
          } else toast(res.message, 'err');
        };
      });
      refreshIcons();
    }

    document.getElementById('btnDelSelectedSoal').onclick = async function () {
      var ids = Object.keys(selectedIds).filter(function (k) { return selectedIds[k]; });
      if (!ids.length || !confirm('Hapus ' + ids.length + ' soal terpilih?')) return;
      var res = await ApiClient.call('deleteSoal', { ids: ids });
      if (res.success) {
        state.boot.soalList = (state.boot.soalList || []).filter(function (x) { return ids.indexOf(x.id_soal) === -1; });
        state.boot.soalCount = state.boot.soalList.length;
        selectedIds = {};
        toast(ids.length + ' soal dihapus.');
        syncKatDropdownAndChips();
        updateBulkBar();
        drawTable();
      } else toast(res.message, 'err');
    };

    document.getElementById('btnMakePaketFromSel').onclick = function () {
      var ids = Object.keys(selectedIds).filter(function (k) { return selectedIds[k]; });
      if (!ids.length) return;
      openPaketEditorModal(null, ids);
    };

    document.getElementById('filterMapel').onchange = drawTable;
    document.getElementById('filterKat').onchange = function () {
      activeKatChip = document.getElementById('filterKat').value;
      syncKatDropdownAndChips();
      drawTable();
    };
    document.getElementById('searchSoal').oninput = drawTable;
    document.getElementById('btnAddSoal').onclick = function () { openSoalEditorModal(null); };
    document.getElementById('btnImportSoal').onclick = openBulkImportSoalModal;
    syncKatDropdownAndChips();
    drawTable();
  }

  function openSoalEditorModal(soal) {
    var s = soal || {
      id_soal: '', mapel: 'Bahasa Indonesia', kategori_paket: 'Try Out Bahasa Indonesia 1',
      topik_kd: '', tingkat_kesulitan: 'Sedang',
      tipe_soal: 'PG', pertanyaan_html: '', url_gambar_drive: '',
      opsi_a: '', opsi_b: '', opsi_c: '', opsi_d: '', kunci_jawaban: 'A', bobot_skor: 1, pembahasan: ''
    };
    var presets = getKategoriPresets();
    openModal(
      soal ? 'Edit Soal TKA' : 'Tambah Soal TKA Manual',
      '<form id="soalForm">' +
        '<div class="grid-2">' +
          '<div class="field"><label>Mata Pelajaran</label><select class="select" id="sfMapel"><option ' + (s.mapel === 'Bahasa Indonesia' ? 'selected' : '') + '>Bahasa Indonesia</option><option ' + (s.mapel === 'Matematika' ? 'selected' : '') + '>Matematika</option></select></div>' +
          '<div class="field"><label>Kategori / Grup Try Out &amp; Prediksi</label><input class="input" id="sfKat" list="katPresetList" value="' + esc(s.kategori_paket || 'Umum') + '" placeholder="Mis. Try Out Bahasa Indonesia 1">' +
            '<datalist id="katPresetList">' + presets.map(function (p) { return '<option value="' + esc(p) + '">'; }).join('') + '</datalist>' +
          '</div>' +
        '</div>' +
        '<div class="grid-3">' +
          '<div class="field"><label>Tipe Soal</label><select class="select" id="sfTipe"><option value="PG" ' + (s.tipe_soal === 'PG' ? 'selected' : '') + '>PG (Pilihan Ganda)</option><option value="PG_Kompleks" ' + (s.tipe_soal === 'PG_Kompleks' ? 'selected' : '') + '>PG Kompleks (Multi)</option><option value="Benar_Salah" ' + (s.tipe_soal === 'Benar_Salah' ? 'selected' : '') + '>Benar / Salah</option><option value="Isian_Singkat" ' + (s.tipe_soal === 'Isian_Singkat' ? 'selected' : '') + '>Isian Singkat</option></select></div>' +
          '<div class="field"><label>Topik / KD</label><input class="input" id="sfTopik" value="' + esc(s.topik_kd) + '" placeholder="Mis. Ide Pokok / Pecahan"></div>' +
          '<div class="field"><label>Bobot Skor</label><input class="input" id="sfBobot" type="number" min="1" value="' + esc(s.bobot_skor || 1) + '"></div>' +
        '</div>' +
        '<div class="field"><label>Pertanyaan (Opsional jika sudah unggah gambar soal)</label><textarea class="textarea" id="sfTanya">' + esc(s.pertanyaan_html) + '</textarea></div>' +
        '<div class="field"><label>Gambar Soal / Stimulus (Unggah ke Google Drive atau tempel link Drive)</label>' +
          '<div class="row"><input class="input" id="sfGambarUrl" value="' + esc(s.url_gambar_drive) + '" placeholder="URL thumbnail / link Google Drive" style="flex:1">' +
          '<input type="file" id="sfGambarFile" accept="image/*" style="max-width:210px"></div>' +
          '<div id="sfGambarPrev" class="mt-12">' + (s.url_gambar_drive ? '<img src="' + esc(s.url_gambar_drive) + '" style="max-height:110px;border-radius:10px;border:1px solid var(--border-color)">' : '') + '</div>' +
        '</div>' +
        '<div class="grid-2">' +
          '<div class="field"><label>Opsi A</label><input class="input" id="sfA" value="' + esc(s.opsi_a) + '"></div>' +
          '<div class="field"><label>Opsi B</label><input class="input" id="sfB" value="' + esc(s.opsi_b) + '"></div>' +
          '<div class="field"><label>Opsi C</label><input class="input" id="sfC" value="' + esc(s.opsi_c) + '"></div>' +
          '<div class="field"><label>Opsi D</label><input class="input" id="sfD" value="' + esc(s.opsi_d) + '"></div>' +
        '</div>' +
        '<div class="grid-2">' +
          '<div class="field"><label>Kunci Jawaban (Mis. B, atau A,C untuk PG Kompleks)</label><input class="input" id="sfKunci" value="' + esc(s.kunci_jawaban) + '" required></div>' +
          '<div class="field"><label>Pembahasan</label><input class="input" id="sfBahas" value="' + esc(s.pembahasan) + '"></div>' +
        '</div>' +
        '<button class="btn btn-primary" type="submit" style="width:100%">Simpan Soal</button>' +
      '</form>',
      null,
      true
    );

    document.getElementById('sfGambarFile').onchange = async function (ev) {
      var file = ev.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = async function () {
        toast('Mengunggah gambar ke Google Drive...', 'info');
        var res = await ApiClient.call('uploadMediaSoal', { filename: file.name, mimeType: file.type, base64: reader.result });
        if (res.success) {
          document.getElementById('sfGambarUrl').value = res.data.url;
          document.getElementById('sfGambarPrev').innerHTML = '<img src="' + esc(res.data.url) + '" style="max-height:110px;border-radius:10px;border:1px solid var(--border-color)">';
          toast('Gambar berhasil diunggah!');
        } else toast(res.message, 'err');
      };
      reader.readAsDataURL(file);
    };

    document.getElementById('soalForm').onsubmit = async function (e) {
      e.preventDefault();
      var payload = {
        id_soal: s.id_soal,
        mapel: document.getElementById('sfMapel').value,
        kategori_paket: document.getElementById('sfKat').value.trim() || 'Umum',
        tipe_soal: document.getElementById('sfTipe').value,
        topik_kd: document.getElementById('sfTopik').value,
        bobot_skor: Number(document.getElementById('sfBobot').value || 1),
        pertanyaan_html: document.getElementById('sfTanya').value,
        url_gambar_drive: document.getElementById('sfGambarUrl').value,
        opsi_a: document.getElementById('sfA').value,
        opsi_b: document.getElementById('sfB').value,
        opsi_c: document.getElementById('sfC').value,
        opsi_d: document.getElementById('sfD').value,
        kunci_jawaban: document.getElementById('sfKunci').value.trim(),
        pembahasan: document.getElementById('sfBahas').value
      };
      var res = await ApiClient.call('saveSoal', payload);
      if (!res.success) { toast(res.message, 'err'); return; }
      closeModal();
      toast('Soal berhasil disimpan!');
      await refreshBoot(true);
      renderRoutePage();
    };
  }

  function openBulkImportSoalModal() {
    var parsedRows = [];
    openModal(
      'Impor Soal Massal (Try Out / Prediksi TKA & Soal Gambar)',
      '<div class="grid-3 mb-12">' +
        '<div class="field" style="margin-bottom:0"><label>Mata Pelajaran</label><select class="select" id="impDefMapel"><option>Bahasa Indonesia</option><option>Matematika</option></select></div>' +
        '<div class="field" style="margin-bottom:0"><label>Pilih Seri Try Out / Prediksi</label><select class="select" id="impPresetJenis">' +
          '<option value="Try Out 1">Try Out 1</option>' +
          '<option value="Try Out 2">Try Out 2</option>' +
          '<option value="Try Out 3">Try Out 3</option>' +
          '<option value="Prediksi TKA 1">Prediksi TKA 1</option>' +
          '<option value="Prediksi TKA 2">Prediksi TKA 2</option>' +
          '<option value="Prediksi TKA 3">Prediksi TKA 3</option>' +
          '<option value="Prediksi TKA 4">Prediksi TKA 4</option>' +
          '<option value="Prediksi TKA 5">Prediksi TKA 5</option>' +
          '<option value="Latihan">Latihan Soal</option>' +
          '<option value="KUSTOM">Nama Kustom...</option>' +
        '</select></div>' +
        '<div class="field" style="margin-bottom:0"><label>Nama Grup / Paket Tujuan</label><input class="input" id="impNamaPaket" value="Try Out Bahasa Indonesia 1"></div>' +
      '</div>' +
      '<div class="row between mb-12">' +
        '<label style="display:flex;align-items:center;gap:8px;font-weight:600;font-size:13px"><input type="checkbox" id="impAutoPaket" checked> Sekaligus buat / masukkan ke Paket Ujian dengan nama ini ' +
          '<input class="input" id="impDurasi" type="number" min="10" value="60" style="width:72px;height:30px;display:inline-block"> mnt</label>' +
        '<button class="btn btn-sm" id="btnDlTplSoal" type="button"><i data-lucide="download"></i> Template Excel</button>' +
      '</div>' +
      '<div class="grid-2 mb-16">' +
        '<div class="dropzone" style="padding:14px">' +
          '<p style="margin:0 0 6px"><b>1. File Dokumen Soal</b></p>' +
          '<p class="text-sm text-muted" style="margin:0 0 8px">Excel (<code>.xlsx/.csv</code>), Word (<code>.docx</code> beserta gambar!), atau PDF</p>' +
          '<input type="file" id="impSoalFile" accept=".xlsx,.xls,.csv,.docx,.pdf" style="max-width:100%">' +
        '</div>' +
        '<div class="dropzone" style="padding:14px">' +
          '<p style="margin:0 0 6px"><b>2. Banyak Gambar Soal Sekaligus</b></p>' +
          '<p class="text-sm text-muted" style="margin:0 0 8px">Pilih banyak foto/screenshot soal (<code>.jpg/.png/.webp</code>)</p>' +
          '<input type="file" id="impImgFiles" accept="image/*" multiple style="max-width:100%">' +
        '</div>' +
      '</div>' +
      '<div id="impPreviewArea"></div>',
      '<button class="btn" onclick="document.getElementById(\'modalCloseBtn\').click()">Tutup</button>' +
      '<button class="btn btn-primary" id="btnSaveBatchSoal" disabled>Simpan Soal Valid ke Bank Soal</button>',
      true
    );

    function syncAutoName() {
      var preset = document.getElementById('impPresetJenis').value;
      var mapel = document.getElementById('impDefMapel').value;
      if (preset === 'KUSTOM') return;
      var nama = preset.replace(/^(Try Out|Prediksi TKA|Latihan)\s*(\d*)$/, function (_, j, n) {
        return j + ' ' + mapel + (n ? ' ' + n : '');
      });
      document.getElementById('impNamaPaket').value = nama;
      if (parsedRows.length) {
        parsedRows.forEach(function (r) {
          r.data.mapel = mapel;
          r.data.kategori_paket = nama;
        });
        drawPreview();
      }
    }

    document.getElementById('impDefMapel').onchange = syncAutoName;
    document.getElementById('impPresetJenis').onchange = syncAutoName;
    document.getElementById('impNamaPaket').oninput = function () {
      var val = this.value.trim() || 'Umum';
      parsedRows.forEach(function (r) { r.data.kategori_paket = val; });
    };
    document.getElementById('btnDlTplSoal').onclick = FileImporter.downloadTemplateSoal;

    document.getElementById('impSoalFile').onchange = async function (ev) {
      var file = ev.target.files[0];
      if (!file) return;
      var area = document.getElementById('impPreviewArea');
      area.innerHTML = '<div class="skeleton" style="height:120px"></div>';
      try {
        var defMapel = document.getElementById('impDefMapel').value;
        var defKat = document.getElementById('impNamaPaket').value.trim() || 'Umum';
        parsedRows = await FileImporter.parseSoalFile(file, defMapel, defKat);
        drawPreview();
      } catch (err) {
        area.innerHTML = '<div class="badge badge-bad">' + esc(err.message) + '</div>';
      }
    };

    document.getElementById('impImgFiles').onchange = async function (ev) {
      var files = ev.target.files;
      if (!files || !files.length) return;
      var area = document.getElementById('impPreviewArea');
      area.innerHTML = '<div class="skeleton" style="height:120px"></div>';
      try {
        var defMapel = document.getElementById('impDefMapel').value;
        var defKat = document.getElementById('impNamaPaket').value.trim() || 'Umum';
        parsedRows = await FileImporter.parseImageFiles(files, defMapel, defKat);
        drawPreview();
      } catch (err) {
        area.innerHTML = '<div class="badge badge-bad">' + esc(err.message) + '</div>';
      }
    };

    function drawPreview() {
      var area = document.getElementById('impPreviewArea');
      if (!parsedRows.length) { area.innerHTML = ''; return; }
      var validCount = parsedRows.filter(function (r) { return r.valid; }).length;
      document.getElementById('btnSaveBatchSoal').disabled = validCount === 0;

      area.innerHTML =
        '<div class="row between mb-12"><span class="badge badge-ok">Siap Disimpan: ' + validCount + '</span><span class="badge badge-bad">Perlu Kunci / Perbaikan: ' + (parsedRows.length - validCount) + '</span></div>' +
        '<div class="tbl-wrap" style="max-height:330px"><table class="tbl"><thead><tr><th>#</th><th>Status</th><th>Gambar</th><th>Pertanyaan</th><th>Tipe</th><th>Kunci Jawaban</th></tr></thead><tbody>' +
        parsedRows.map(function (r, idx) {
          var imgSrc = r.data._imageBase64 || r.data.url_gambar_drive;
          var keyBtns = (r.data.tipe_soal === 'PG' || r.data.tipe_soal === 'Benar_Salah')
            ? '<div class="key-pill-group">' +
                (r.data.tipe_soal === 'Benar_Salah' ? ['A', 'B'] : ['A', 'B', 'C', 'D']).map(function (k) {
                  return '<button type="button" class="key-pill ' + (r.data.kunci_jawaban === k ? 'selected' : '') + '" data-imp-kpill="' + idx + '" data-kval="' + k + '">' + k + '</button>';
                }).join('') +
              '</div>'
            : '<input class="input" style="height:30px;width:82px" data-imp-k="' + idx + '" value="' + esc(r.data.kunci_jawaban) + '" placeholder="A,C / teks">';

          return '<tr style="background:' + (r.valid ? '' : 'var(--bad-bg)') + '">' +
            '<td>' + r.rowNum + '</td>' +
            '<td>' + (r.valid ? '<span class="badge badge-ok">Valid</span>' : '<span class="badge badge-bad">' + esc(r.errors.join(', ')) + '</span>') + '</td>' +
            '<td>' +
              (imgSrc ? '<img src="' + esc(imgSrc) + '" class="img-thumb-preview" style="margin-bottom:4px" data-zoom-imp="' + idx + '">' : '') +
              '<label class="btn btn-sm" style="height:26px;font-size:11px;padding:0 8px">' + (imgSrc ? 'Ganti' : '+ Gambar') + '<input type="file" accept="image/*" hidden data-imp-img="' + idx + '"></label>' +
            '</td>' +
            '<td><input class="input" style="height:32px;min-width:190px" data-imp-q="' + idx + '" value="' + esc(r.data.pertanyaan_html) + '"></td>' +
            '<td><select class="select" style="height:32px;width:120px" data-imp-t="' + idx + '">' +
              ['PG', 'PG_Kompleks', 'Benar_Salah', 'Isian_Singkat'].map(function (tp) {
                return '<option value="' + tp + '" ' + (r.data.tipe_soal === tp ? 'selected' : '') + '>' + tp + '</option>';
              }).join('') +
            '</select></td>' +
            '<td>' + keyBtns + '</td>' +
          '</tr>';
        }).join('') +
        '</tbody></table></div>';

      area.querySelectorAll('[data-zoom-imp]').forEach(function (img) {
        img.onclick = function () {
          var row = parsedRows[Number(img.getAttribute('data-zoom-imp'))].data;
          openImageLightbox(row._imageBase64 || row.url_gambar_drive, 'Pratinjau Gambar Soal #' + (Number(img.getAttribute('data-zoom-imp')) + 1));
        };
      });
      area.querySelectorAll('[data-imp-img]').forEach(function (inp) {
        inp.onchange = async function (ev) {
          var f = ev.target.files[0]; if (!f) return;
          var i = Number(inp.getAttribute('data-imp-img'));
          parsedRows[i].data._imageBase64 = await FileImporter.readFileAsDataUrl(f);
          parsedRows[i].data._imageMime = f.type || 'image/png';
          parsedRows[i].data._imageName = f.name;
          if (!parsedRows[i].data.pertanyaan_html) parsedRows[i].data.pertanyaan_html = 'Perhatikan gambar soal berikut!';
          revalidate(i);
        };
      });
      area.querySelectorAll('[data-imp-q]').forEach(function (inp) {
        inp.onchange = function () {
          var i = Number(inp.getAttribute('data-imp-q'));
          parsedRows[i].data.pertanyaan_html = inp.value;
          revalidate(i);
        };
      });
      area.querySelectorAll('[data-imp-t]').forEach(function (sel) {
        sel.onchange = function () {
          var i = Number(sel.getAttribute('data-imp-t'));
          parsedRows[i].data.tipe_soal = sel.value;
          revalidate(i);
        };
      });
      area.querySelectorAll('[data-imp-k]').forEach(function (inp) {
        inp.onchange = function () {
          var i = Number(inp.getAttribute('data-imp-k'));
          parsedRows[i].data.kunci_jawaban = inp.value.trim().toUpperCase();
          revalidate(i);
        };
      });
      area.querySelectorAll('[data-imp-kpill]').forEach(function (btn) {
        btn.onclick = function () {
          var i = Number(btn.getAttribute('data-imp-kpill'));
          parsedRows[i].data.kunci_jawaban = btn.getAttribute('data-kval');
          revalidate(i);
        };
      });
    }

    function revalidate(i) {
      parsedRows[i] = FileImporter.validateSoalRow(parsedRows[i].data, i);
      drawPreview();
    }

    document.getElementById('btnSaveBatchSoal').onclick = async function () {
      var validItems = parsedRows.filter(function (r) { return r.valid; }).map(function (r) { return Object.assign({}, r.data); });
      if (!validItems.length) return;
      var btn = document.getElementById('btnSaveBatchSoal');
      btn.disabled = true;

      // Upload gambar yang masih berbentuk base64 (dari Word .docx / unggah gambar massal) ke Drive
      var needUpload = validItems.filter(function (it) { return it._imageBase64 && !it.url_gambar_drive; });
      if (needUpload.length) {
        var doneUp = 0;
        for (var i = 0; i < needUpload.length; i += 3) {
          var batch = needUpload.slice(i, i + 3);
          btn.textContent = 'Mengunggah gambar ' + Math.min(doneUp + batch.length, needUpload.length) + '/' + needUpload.length + '...';
          await Promise.all(batch.map(async function (item) {
            var up = await ApiClient.call('uploadMediaSoal', {
              filename: item._imageName || ('soal_' + Date.now() + '.png'),
              mimeType: item._imageMime || 'image/png',
              base64: item._imageBase64
            });
            if (up.success && up.data && up.data.url) {
              item.url_gambar_drive = up.data.url;
            }
          }));
          doneUp += batch.length;
        }
      }

      // Bersihkan field sementara base64 sebelum kirim ke importSoalBatch
      var cleanList = validItems.map(function (it) {
        delete it._imageBase64;
        delete it._imageMime;
        delete it._imageName;
        return it;
      });

      btn.textContent = 'Menyimpan soal...';
      var namaKat = document.getElementById('impNamaPaket').value.trim() || 'Umum';
      var res = await ApiClient.call('importSoalBatch', {
        soalList: cleanList,
        defaultMapel: document.getElementById('impDefMapel').value,
        kategori_paket: namaKat,
        autoCreatePaket: document.getElementById('impAutoPaket').checked,
        namaPaket: namaKat,
        durasiMenit: Number(document.getElementById('impDurasi').value || 60)
      });
      if (!res.success) { toast(res.message, 'err'); btn.disabled = false; btn.textContent = 'Simpan Soal Valid ke Bank Soal'; return; }
      closeModal();
      toast(res.message);
      await refreshBoot(true);
      renderRoutePage();
    };
  }

  // ============================================
  // HALAMAN 4: PAKET & JADWAL UJIAN
  // ============================================
  function renderPaketUjian(c) {
    var pakets = state.boot.pakets || [];
    c.innerHTML =
      '<div class="card mb-20"><div class="row between">' +
        '<div><h3 style="font-size:18px">Paket &amp; Jadwal Ujian TKA</h3><p class="text-sm text-muted" style="margin:2px 0 0">Susun paket tryout/prediksi, durasi, acak soal, dan kebijakan publikasi nilai.</p></div>' +
        '<button class="btn btn-primary" id="btnAddPaket"><i data-lucide="plus"></i> Buat Paket Ujian</button>' +
      '</div></div>' +
      '<div class="card">' +
        (pakets.length ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Nama Paket</th><th>Mapel</th><th>Durasi</th><th>Token</th><th>Status</th><th>Aksi</th></tr></thead><tbody>' +
        pakets.map(function (p) {
          var badge = p.status_paket === 'Aktif' ? 'badge-ok' : (p.status_paket === 'Draft' ? 'badge-draft' : 'badge-info');
          var cnt = Array.isArray(p.daftar_id_soal_json) ? p.daftar_id_soal_json.length : (JSON.parse(p.daftar_id_soal_json || '[]')).length;
          return '<tr>' +
            '<td><b>' + esc(p.nama_paket) + '</b><div class="text-sm text-muted">' + cnt + ' butir soal</div></td>' +
            '<td>' + esc(p.mapel) + '</td>' +
            '<td>' + p.durasi_menit + ' menit</td>' +
            '<td><code>' + esc(p.token_ujian) + '</code></td>' +
            '<td><span class="badge ' + badge + '">' + esc(p.status_paket) + '</span></td>' +
            '<td><div class="row">' +
              '<button class="btn btn-sm" data-edit-pkt="' + esc(p.id_paket) + '">Kelola</button>' +
              '<button class="btn btn-danger btn-sm" data-del-pkt="' + esc(p.id_paket) + '">Hapus</button>' +
            '</div></td>' +
          '</tr>';
        }).join('') + '</tbody></table></div>' : '<div class="empty-state"><p>Belum ada paket ujian.</p></div>') +
      '</div>';

    document.getElementById('btnAddPaket').onclick = function () { openPaketEditorModal(null); };
    c.querySelectorAll('[data-edit-pkt]').forEach(function (b) {
      b.onclick = function () {
        var found = pakets.find(function (x) { return x.id_paket === b.getAttribute('data-edit-pkt'); });
        openPaketEditorModal(found);
      };
    });
    c.querySelectorAll('[data-del-pkt]').forEach(function (b) {
      b.onclick = async function () {
        if (!confirm('Hapus paket ujian ini?')) return;
        var res = await ApiClient.call('deletePaketUjian', { id_paket: b.getAttribute('data-del-pkt') });
        if (res.success) { toast('Paket dihapus.'); await refreshBoot(true); renderRoutePage(); }
        else toast(res.message, 'err');
      };
    });
  }

  function openPaketEditorModal(paket, preselectedIds) {
    var defDur = (getSettings().durasi_default_menit) || 60;
    var p = paket || {
      id_paket: '', nama_paket: '', mapel: 'Bahasa Indonesia', daftar_id_soal_json: '[]',
      durasi_menit: defDur, jadwal_mulai: '', jadwal_selesai: '', token_ujian: '',
      acak_soal: true, acak_opsi: false, tampilkan_nilai: true, tampilkan_pembahasan: false, status_paket: 'Aktif'
    };
    var selectedMap = {};
    var initialArr = Array.isArray(preselectedIds) ? preselectedIds : [];
    try {
      if (!initialArr.length) initialArr = Array.isArray(p.daftar_id_soal_json) ? p.daftar_id_soal_json : JSON.parse(p.daftar_id_soal_json || '[]');
    } catch (e) {}
    initialArr.forEach(function (id) { selectedMap[id] = true; });

    var allSoal = state.boot.soalList || [];
    var katSet = {};
    allSoal.forEach(function (s) { katSet[String(s.kategori_paket || 'Umum').trim() || 'Umum'] = true; });
    var katOpts = Object.keys(katSet).sort();

    openModal(
      paket ? 'Edit Paket Ujian' : 'Buat Paket Ujian Baru',
      '<form id="pktForm">' +
        '<div class="grid-2">' +
          '<div class="field"><label>Nama Paket Ujian</label><input class="input" id="pkNama" value="' + esc(p.nama_paket) + '" placeholder="Mis. Try Out Bahasa Indonesia 1" required></div>' +
          '<div class="field"><label>Mata Pelajaran</label><select class="select" id="pkMapel"><option ' + (p.mapel === 'Bahasa Indonesia' ? 'selected' : '') + '>Bahasa Indonesia</option><option ' + (p.mapel === 'Matematika' ? 'selected' : '') + '>Matematika</option></select></div>' +
          '<div class="field"><label>Durasi (Menit)</label><input class="input" id="pkDur" type="number" min="5" value="' + esc(p.durasi_menit) + '"></div>' +
          '<div class="field"><label>Status Paket</label><select class="select" id="pkStatus"><option ' + (p.status_paket === 'Aktif' ? 'selected' : '') + '>Aktif</option><option ' + (p.status_paket === 'Terjadwal' ? 'selected' : '') + '>Terjadwal</option><option ' + (p.status_paket === 'Draft' ? 'selected' : '') + '>Draft</option><option ' + (p.status_paket === 'Selesai' ? 'selected' : '') + '>Selesai</option></select></div>' +
          '<div class="field"><label>Jadwal Mulai (Opsional)</label><input class="input" id="pkMulai" type="datetime-local" value="' + esc(p.jadwal_mulai) + '"></div>' +
          '<div class="field"><label>Jadwal Selesai (Opsional)</label><input class="input" id="pkSelesai" type="datetime-local" value="' + esc(p.jadwal_selesai) + '"></div>' +
        '</div>' +
        '<div class="row mb-16">' +
          '<label><input type="checkbox" id="pkAcakSoal" ' + (p.acak_soal ? 'checked' : '') + '> Acak Urutan Soal</label>' +
          '<label><input type="checkbox" id="pkAcakOpsi" ' + (p.acak_opsi ? 'checked' : '') + '> Acak Opsi Jawaban</label>' +
          '<label><input type="checkbox" id="pkTampilNilai" ' + (p.tampilkan_nilai ? 'checked' : '') + '> Tampilkan Nilai ke Siswa</label>' +
        '</div>' +
        '<div class="field">' +
          '<div class="row between mb-12">' +
            '<label style="margin:0">Pilih Soal dari Bank Soal (<span id="pkSelCnt">0</span> dipilih)</label>' +
            '<div class="row">' +
              '<select class="select" id="pkFilterKat" style="height:32px;max-width:220px"><option value="">Semua Grup / Try Out</option>' +
                katOpts.map(function (k) { return '<option value="' + esc(k) + '">' + esc(k) + '</option>'; }).join('') +
              '</select>' +
              '<button type="button" class="btn btn-sm" id="pkSelectAllVis">Pilih Semua Tampil</button>' +
              '<button type="button" class="btn btn-sm" id="pkClearSel">Bersihkan</button>' +
            '</div>' +
          '</div>' +
          '<div style="max-height:220px;overflow:auto;border:1px solid var(--border-color);border-radius:10px;padding:10px" id="pkSoalChecklist"></div>' +
        '</div>' +
        '<button class="btn btn-primary" type="submit" style="width:100%">Simpan Paket Ujian</button>' +
      '</form>',
      null,
      true
    );

    function drawChecklist() {
      var katF = document.getElementById('pkFilterKat').value;
      var vis = allSoal.filter(function (s) {
        return !katF || (String(s.kategori_paket || 'Umum').trim() || 'Umum') === katF;
      });
      var box = document.getElementById('pkSoalChecklist');
      box.innerHTML = vis.map(function (s) {
        var chk = selectedMap[s.id_soal] ? 'checked' : '';
        var kat = String(s.kategori_paket || 'Umum').trim() || 'Umum';
        return '<label style="display:flex;gap:8px;padding:6px 4px;border-bottom:1px solid var(--border-color);cursor:pointer">' +
          '<input type="checkbox" class="pk-soal-chk" value="' + esc(s.id_soal) + '" ' + chk + '>' +
          '<span><span class="badge ' + (s.mapel === 'Matematika' ? 'badge-ok' : 'badge-info') + '">' + esc(s.mapel) + '</span> <span class="badge badge-draft">' + esc(kat) + '</span> ' +
          (s.url_gambar_drive ? '🖼️ ' : '') + esc(String(s.pertanyaan_html).replace(/<[^>]+>/g, '').slice(0, 80)) + '</span>' +
        '</label>';
      }).join('');
      box.querySelectorAll('.pk-soal-chk').forEach(function (cb) {
        cb.onchange = function () { selectedMap[cb.value] = cb.checked; updateCnt(); };
      });
      updateCnt();
    }

    function updateCnt() {
      var n = Object.keys(selectedMap).filter(function (k) { return selectedMap[k]; }).length;
      document.getElementById('pkSelCnt').textContent = n;
    }

    document.getElementById('pkFilterKat').onchange = drawChecklist;
    document.getElementById('pkSelectAllVis').onclick = function () {
      document.querySelectorAll('#pkSoalChecklist .pk-soal-chk').forEach(function (cb) {
        cb.checked = true;
        selectedMap[cb.value] = true;
      });
      updateCnt();
    };
    document.getElementById('pkClearSel').onclick = function () {
      selectedMap = {};
      drawChecklist();
    };
    drawChecklist();

    document.getElementById('pktForm').onsubmit = async function (e) {
      e.preventDefault();
      var chosen = Object.keys(selectedMap).filter(function (k) { return selectedMap[k]; });
      if (!chosen.length) { toast('Pilih minimal 1 soal.', 'warn'); return; }
      var res = await ApiClient.call('savePaketUjian', {
        id_paket: p.id_paket,
        nama_paket: document.getElementById('pkNama').value,
        mapel: document.getElementById('pkMapel').value,
        durasi_menit: Number(document.getElementById('pkDur').value || 60),
        status_paket: document.getElementById('pkStatus').value,
        jadwal_mulai: document.getElementById('pkMulai').value,
        jadwal_selesai: document.getElementById('pkSelesai').value,
        token_ujian: p.token_ujian,
        acak_soal: document.getElementById('pkAcakSoal').checked,
        acak_opsi: document.getElementById('pkAcakOpsi').checked,
        tampilkan_nilai: document.getElementById('pkTampilNilai').checked,
        daftar_id_soal: chosen
      });
      if (!res.success) { toast(res.message, 'err'); return; }
      closeModal();
      toast('Paket ujian berhasil disimpan!');
      await refreshBoot(true);
      renderRoutePage();
    };
  }

  // ============================================
  // HALAMAN 5: RUANG KONTROL PROKTOR (REAL-TIME + POLLING ADAPTIF)
  // ============================================
  function renderProktorRoom(c) {
    var pakets = state.boot.pakets || [];
    var mon = state.boot.proktorMonitor || null;
    c.innerHTML =
      '<div class="card mb-20">' +
        '<div class="row between">' +
          '<div><h3 style="font-size:18px">Ruang Kontrol Proktor &amp; Pengawas</h3><p class="text-sm text-muted" style="margin:2px 0 0">Pantau peserta secara langsung, kelola token sesi, dan reset login peserta.</p></div>' +
          '<select class="select" id="prokPaketSel" style="max-width:340px">' +
            pakets.map(function (p) { return '<option value="' + esc(p.id_paket) + '">' + esc(p.nama_paket) + '</option>'; }).join('') +
          '</select>' +
        '</div>' +
      '</div>' +
      '<div id="proktorBody"><div class="skeleton" style="height:220px"></div></div>';

    async function loadMonitor() {
      var idP = document.getElementById('prokPaketSel') ? document.getElementById('prokPaketSel').value : '';
      var res = await ApiClient.call('getProktorMonitoring', { id_paket: idP });
      if (!res.success) return;
      mon = res.data;
      drawMonitor();
    }

    function drawMonitor() {
      var body = document.getElementById('proktorBody');
      if (!body) return;
      if (!mon || !mon.paket) {
        body.innerHTML = '<div class="card empty-state"><p>Belum ada paket ujian aktif untuk dipantau.</p></div>';
        return;
      }
      var p = mon.paket;
      var peserta = mon.peserta || [];
      var cntDone = peserta.filter(function (x) { return x.status_sesi === 'Selesai'; }).length;
      var cntRun = peserta.filter(function (x) { return x.status_sesi === 'Sedang_Mengerjakan'; }).length;

      body.innerHTML =
        '<div class="grid-2 mb-20">' +
          '<div class="card" style="background:var(--brand-primary);color:#FFFFFF">' +
            '<div class="row between">' +
              '<div><div style="font-size:12px;opacity:.8">TOKEN SESI UJIAN</div><div style="font-size:32px;font-weight:800;letter-spacing:.12em">' + esc(p.token_ujian) + '</div></div>' +
              '<button class="btn btn-primary" id="btnRotateToken"><i data-lucide="refresh-cw"></i> Acak Token Baru</button>' +
            '</div>' +
          '</div>' +
          '<div class="card">' +
            '<div class="row between">' +
              '<div><div class="text-sm text-muted">Sedang Mengerjakan</div><div style="font-size:26px;font-weight:800;color:var(--brand-accent)">' + cntRun + '</div></div>' +
              '<div><div class="text-sm text-muted">Selesai</div><div style="font-size:26px;font-weight:800;color:#10B981">' + cntDone + '</div></div>' +
              '<div><div class="text-sm text-muted">Total Peserta</div><div style="font-size:26px;font-weight:800">' + peserta.length + '</div></div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="card"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>NISN</th><th>Nama Siswa</th><th>Kelas</th><th>Status</th><th>Progres</th><th>Pelanggaran</th><th>Aksi</th></tr></thead><tbody>' +
        peserta.map(function (u) {
          var badge = u.status_sesi === 'Selesai' ? 'badge-ok' : (u.status_sesi === 'Sedang_Mengerjakan' ? 'badge-info' : 'badge-draft');
          var pct = u.total_soal ? Math.round((u.terjawab / u.total_soal) * 100) : 0;
          return '<tr>' +
            '<td><code>' + esc(u.username_nisn) + '</code></td>' +
            '<td><b>' + esc(u.nama_lengkap) + '</b></td>' +
            '<td>' + esc(u.kelas_rombel || '-') + '</td>' +
            '<td><span class="badge ' + badge + '">' + esc(u.status_sesi.replace('_', ' ')) + '</span></td>' +
            '<td style="min-width:140px"><div class="text-sm">' + u.terjawab + '/' + u.total_soal + ' (' + pct + '%)</div><div class="prog-track"><div class="prog-fill" style="width:' + pct + '%"></div></div></td>' +
            '<td>' + (u.jumlah_pelanggaran > 0 ? '<span class="badge badge-bad">' + u.jumlah_pelanggaran + 'x</span>' : '-') + '</td>' +
            '<td><div class="row">' +
              (u.status_sesi === 'Sedang_Mengerjakan' ? '<button class="btn btn-sm" data-rst-ses="' + esc(u.id_siswa) + '">Reset Login</button><button class="btn btn-danger btn-sm" data-end-ses="' + esc(u.id_siswa) + '">Akhiri</button>' : '-') +
            '</div></td>' +
          '</tr>';
        }).join('') +
        '</tbody></table></div></div>';

      document.getElementById('btnRotateToken').onclick = async function () {
        var r = await ApiClient.call('rotateExamToken', { id_paket: p.id_paket });
        if (r.success) { toast('Token baru: ' + r.data.token_ujian); loadMonitor(); }
        else toast(r.message, 'err');
      };
      body.querySelectorAll('[data-rst-ses]').forEach(function (b) {
        b.onclick = async function () {
          var r = await ApiClient.call('resetStudentSession', { id_paket: p.id_paket, id_siswa: b.getAttribute('data-rst-ses') });
          if (r.success) { toast(r.message); loadMonitor(); } else toast(r.message, 'err');
        };
      });
      body.querySelectorAll('[data-end-ses]').forEach(function (b) {
        b.onclick = async function () {
          if (!confirm('Akhiri paksa ujian siswa ini dan hitung skor sekarang?')) return;
          var r = await ApiClient.call('forceFinishSession', { id_paket: p.id_paket, id_siswa: b.getAttribute('data-end-ses') });
          if (r.success) { toast('Sesi diakhiri.'); loadMonitor(); } else toast(r.message, 'err');
        };
      });
      refreshIcons();
    }

    document.getElementById('prokPaketSel').onchange = loadMonitor;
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
    c.innerHTML =
      '<div class="card mb-20"><h3 style="font-size:18px">Daftar Ujian CBT TKA SD 2027</h3><p class="text-sm text-muted" style="margin:4px 0 0">Pilih paket ujian dan masukkan Token dari Proktor untuk memulai.</p></div>' +
      '<div class="grid-2">' +
        (pakets.length ? pakets.map(function (p) {
          var isDone = p.status_sesi_siswa === 'Selesai';
          var isRun = p.status_sesi_siswa === 'Sedang_Mengerjakan';
          return '<div class="card card-hover">' +
            '<div class="row between mb-12"><span class="badge ' + (p.mapel === 'Matematika' ? 'badge-ok' : 'badge-info') + '">' + esc(p.mapel) + '</span>' +
              '<span class="badge ' + (isDone ? 'badge-ok' : (isRun ? 'badge-warn' : 'badge-draft')) + '">' + esc(p.status_sesi_siswa.replace('_', ' ')) + '</span></div>' +
            '<h3 style="margin-bottom:6px">' + esc(p.nama_paket) + '</h3>' +
            '<p class="text-sm text-muted mb-16">' + p.jumlah_soal + ' soal • Durasi ' + p.durasi_menit + ' menit</p>' +
            (isDone ? '<button class="btn btn-sm" disabled>Sudah Diselesaikan</button>' : '<button class="btn btn-primary" data-start-exam="' + esc(p.id_paket) + '">' + (isRun ? 'Lanjutkan Ujian' : 'Mulai Ujian') + '</button>') +
          '</div>';
        }).join('') : '<div class="card empty-state"><p>Belum ada jadwal ujian aktif.</p></div>') +
      '</div>';

    c.querySelectorAll('[data-start-exam]').forEach(function (b) {
      b.onclick = function () { promptStartExam(b.getAttribute('data-start-exam')); };
    });
  }

  function promptStartExam(idPaket) {
    openModal(
      'Masukkan Token Ujian',
      '<p class="text-muted">Minta 6 digit Token Ujian dari Proktor / Guru di kelas.</p>' +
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
      var btn = document.getElementById('btnEnterExam');
      btn.disabled = true; btn.textContent = 'Memuat soal...';
      var res = await ApiClient.call('startExamSession', {
        id_paket: idPaket,
        token_ujian: document.getElementById('examTokenInp').value.trim().toUpperCase()
      });
      if (!res.success) {
        document.getElementById('examTokenErr').textContent = res.message;
        btn.disabled = false; btn.textContent = 'Verifikasi & Masuk Ruang Ujian';
        return;
      }
      closeModal();
      launchExamRunner(res.data);
    };
  }

  function launchExamRunner(data) {
    stopBackgroundTimers();
    destroyCharts();

    var localKey = 'cbt_exam_backup_' + data.sesi.id_sesi;
    var savedLocal = null;
    try { savedLocal = JSON.parse(localStorage.getItem(localKey) || 'null'); } catch (e) {}

    state.exam = {
      id_sesi: data.sesi.id_sesi,
      paket: data.paket,
      soal: data.soal,
      idx: 0,
      fontSize: 16,
      sisaDetik: savedLocal ? Math.min(data.sesi.sisa_waktu_detik, savedLocal.sisaDetik) : data.sesi.sisa_waktu_detik,
      jawaban: Object.assign({}, data.sesi.jawaban || {}, (savedLocal && savedLocal.jawaban) || {}),
      ragu: Object.assign({}, data.sesi.ragu_ragu || {}, (savedLocal && savedLocal.ragu) || {}),
      pelanggaran: data.sesi.jumlah_pelanggaran || 0,
      dirty: false
    };

    function persistLocal() {
      try {
        localStorage.setItem(localKey, JSON.stringify({
          sisaDetik: state.exam.sisaDetik,
          jawaban: state.exam.jawaban,
          ragu: state.exam.ragu
        }));
      } catch (e) {}
    }

    async function syncServer() {
      if (!state.exam) return;
      var pill = document.getElementById('examSyncPill');
      var res = await ApiClient.call('autosaveExam', {
        id_sesi: state.exam.id_sesi,
        sisa_waktu_detik: state.exam.sisaDetik,
        jawaban: state.exam.jawaban,
        ragu_ragu: state.exam.ragu,
        jumlah_pelanggaran: state.exam.pelanggaran
      });
      if (pill) {
        if (res.success) {
          pill.className = 'badge badge-ok';
          pill.textContent = 'Tersimpan otomatis';
          state.exam.dirty = false;
        } else {
          pill.className = 'badge badge-warn';
          pill.textContent = 'Offline • Disimpan lokal';
        }
      }
    }

    function fmtTime(sec) {
      var m = Math.floor(sec / 60);
      var s = sec % 60;
      return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    }

    function drawRunner() {
      var ex = state.exam;
      var q = ex.soal[ex.idx];
      var curAns = ex.jawaban[q.id_soal];
      var isDoubt = !!ex.ragu[q.id_soal];

      var optionsHtml = '';
      if (q.tipe_soal === 'Isian_Singkat') {
        optionsHtml = '<div class="field"><label>Jawaban Singkat Anda:</label><input class="input" id="isianInput" value="' + esc(curAns || '') + '" placeholder="Ketik jawaban singkat..."></div>';
      } else {
        var isMulti = q.tipe_soal === 'PG_Kompleks';
        optionsHtml = (q.opsi || []).map(function (o) {
          var selected = isMulti ? (Array.isArray(curAns) && curAns.indexOf(o.kode) > -1) : (String(curAns || '') === o.kode);
          return '<div class="option-card ' + (selected ? 'selected' : '') + '" data-opt="' + esc(o.kode) + '">' +
            '<div class="option-key">' + esc(o.kode) + '</div>' +
            '<div style="font-size:' + ex.fontSize + 'px">' + esc(o.teks) + '</div>' +
          '</div>';
        }).join('');
      }

      root.innerHTML =
        '<div class="exam-bar">' +
          '<div><strong>' + esc(ex.paket.nama_paket) + '</strong><div style="font-size:12px;opacity:.82">' + esc(ex.paket.mapel) + '</div></div>' +
          '<div class="row">' +
            '<span class="badge badge-ok" id="examSyncPill">Tersimpan otomatis</span>' +
            '<button class="btn btn-sm" id="btnFontMinus">A-</button><button class="btn btn-sm" id="btnFontPlus">A+</button>' +
            '<div class="exam-timer" id="examTimerTxt">' + fmtTime(ex.sisaDetik) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="exam-layout">' +
          '<div class="card">' +
            '<div class="row between mb-16">' +
              '<h2 style="font-size:18px">Soal No. ' + (ex.idx + 1) + ' <span class="text-sm text-muted">dari ' + ex.soal.length + '</span></h2>' +
              '<span class="badge badge-info">' + esc(q.tipe_soal.replace('_', ' ')) + '</span>' +
            '</div>' +
            (q.url_gambar_drive ? '<div class="mb-16"><img src="' + esc(q.url_gambar_drive) + '" alt="Gambar Soal" style="max-width:100%;max-height:300px;border-radius:12px;border:1px solid var(--border-color)"></div>' : '') +
            '<div style="font-size:' + ex.fontSize + 'px;margin-bottom:20px;line-height:1.65">' + q.pertanyaan_html + '</div>' +
            '<div>' + optionsHtml + '</div>' +
            '<div class="row between mt-12" style="padding-top:16px;border-top:1px solid var(--border-color)">' +
              '<button class="btn" id="btnPrevQ" ' + (ex.idx === 0 ? 'disabled' : '') + '>← Sebelumnya</button>' +
              '<button class="btn btn-amber" id="btnDoubtQ">' + (isDoubt ? 'Batal Ragu-Ragu' : 'Tandai Ragu-Ragu') + '</button>' +
              (ex.idx < ex.soal.length - 1
                ? '<button class="btn btn-primary" id="btnNextQ">Selanjutnya →</button>'
                : '<button class="btn btn-success" id="btnFinishQ">Selesai &amp; Kumpulkan</button>') +
            '</div>' +
          '</div>' +
          '<div class="card" style="height:fit-content">' +
            '<h3 style="margin-bottom:12px">Navigasi Nomor Soal</h3>' +
            '<div class="q-map-grid mb-16">' +
              ex.soal.map(function (item, idx) {
                var a = ex.jawaban[item.id_soal];
                var hasAns = Array.isArray(a) ? a.length > 0 : String(a || '') !== '';
                var cls = idx === ex.idx ? 'current ' : '';
                if (ex.ragu[item.id_soal]) cls += 'doubt';
                else if (hasAns) cls += 'answered';
                return '<button class="q-tile ' + cls + '" data-jump-q="' + idx + '">' + (idx + 1) + '</button>';
              }).join('') +
            '</div>' +
            '<button class="btn btn-success" id="btnFinishSide" style="width:100%">Kumpulkan Ujian</button>' +
          '</div>' +
        '</div>';

      // Bindings
      root.querySelectorAll('[data-opt]').forEach(function (card) {
        card.onclick = function () {
          var code = card.getAttribute('data-opt');
          if (q.tipe_soal === 'PG_Kompleks') {
            var arr = Array.isArray(ex.jawaban[q.id_soal]) ? ex.jawaban[q.id_soal].slice() : [];
            var pos = arr.indexOf(code);
            if (pos > -1) arr.splice(pos, 1); else arr.push(code);
            ex.jawaban[q.id_soal] = arr;
          } else {
            ex.jawaban[q.id_soal] = code;
          }
          ex.dirty = true;
          persistLocal();
          drawRunner();
        };
      });

      var isianInp = document.getElementById('isianInput');
      if (isianInp) {
        isianInp.oninput = function () {
          ex.jawaban[q.id_soal] = isianInp.value;
          ex.dirty = true;
          persistLocal();
        };
      }

      document.getElementById('btnFontMinus').onclick = function () { ex.fontSize = Math.max(13, ex.fontSize - 1); drawRunner(); };
      document.getElementById('btnFontPlus').onclick = function () { ex.fontSize = Math.min(22, ex.fontSize + 1); drawRunner(); };
      document.getElementById('btnDoubtQ').onclick = function () { ex.ragu[q.id_soal] = !ex.ragu[q.id_soal]; persistLocal(); drawRunner(); };
      if (document.getElementById('btnPrevQ')) document.getElementById('btnPrevQ').onclick = function () { ex.idx--; drawRunner(); syncServer(); };
      if (document.getElementById('btnNextQ')) document.getElementById('btnNextQ').onclick = function () { ex.idx++; drawRunner(); syncServer(); };
      root.querySelectorAll('[data-jump-q]').forEach(function (b) {
        b.onclick = function () { ex.idx = Number(b.getAttribute('data-jump-q')); drawRunner(); };
      });
      var finFn = function () { confirmSubmitExam(false); };
      if (document.getElementById('btnFinishQ')) document.getElementById('btnFinishQ').onclick = finFn;
      document.getElementById('btnFinishSide').onclick = finFn;
    }

    async function confirmSubmitExam(autoByTimer) {
      if (!autoByTimer && !confirm('Apakah Anda yakin ingin mengumpulkan seluruh jawaban ujian sekarang?')) return;
      stopBackgroundTimers();
      var res = await ApiClient.call('submitExam', {
        id_sesi: state.exam.id_sesi,
        sisa_waktu_detik: state.exam.sisaDetik,
        jawaban: state.exam.jawaban,
        ragu_ragu: state.exam.ragu
      });
      try { localStorage.removeItem(localKey); } catch (e) {}
      var resultData = res.data || {};
      state.exam = null;
      await refreshBoot(true);
      state.activeRoute = 'dashboard';
      renderAppShell();
      if (resultData.tampilkan_nilai) {
        openModal('Ujian Selesai!', '<div style="text-align:center;padding:16px"><h2>Skor Akhir Anda</h2><div style="font-size:48px;font-weight:800;color:var(--brand-accent);margin:8px 0">' + esc(resultData.skor_akhir) + '</div><p>Benar: <b>' + resultData.jumlah_benar + '</b> • Salah: <b>' + resultData.jumlah_salah + '</b></p></div>', null, false);
      } else {
        toast('Jawaban ujian berhasil dikumpulkan!');
      }
    }

    drawRunner();

    state.examTimer = setInterval(function () {
      if (!state.exam) return;
      state.exam.sisaDetik = Math.max(0, state.exam.sisaDetik - 1);
      var el = document.getElementById('examTimerTxt');
      if (el) el.textContent = fmtTime(state.exam.sisaDetik);
      if (state.exam.sisaDetik <= 0) confirmSubmitExam(true);
    }, 1000);

    state.autosaveTimer = setInterval(function () {
      if (state.exam && state.exam.dirty) syncServer();
    }, 25000);
  }

  // ============================================
  // HALAMAN 7: MODUL SURVEI LINGKUNGAN BELAJAR (TERISOLASI)
  // ============================================
  function renderSurveiModule(c) {
    var role = state.boot.user.role;
    var isAdmin = role === 'Super Admin';
    var isProktor = role === 'Proktor';

    var tabs = [{ id: 'daftar', label: 'Daftar & Isi Survei' }];
    if (isAdmin) tabs.push({ id: 'kelola', label: 'Kelola & Impor Survei' });
    if (isAdmin || isProktor) tabs.push({ id: 'monitoring', label: 'Monitoring Responden' });
    tabs.push({ id: 'analisis', label: 'Rekap, Analisis & Kerahasiaan' });

    if (!tabs.some(function (t) { return t.id === state.subTab.survei; })) state.subTab.survei = 'daftar';

    c.innerHTML =
      '<div class="card mb-20" style="border-left:4px solid #8B5CF6">' +
        '<div class="row between">' +
          '<div><h3 style="font-size:18px">Modul Survei Lingkungan Belajar</h3><p class="text-sm text-muted" style="margin:2px 0 0">Penyimpanan, pengaturan, dan laporan survei terisolasi sepenuhnya dari data nilai ujian TKA.</p></div>' +
          '<span class="badge badge-purple">Data Terisolasi</span>' +
        '</div>' +
      '</div>' +
      '<div class="tabs">' +
        tabs.map(function (t) {
          return '<button class="tab-btn ' + (state.subTab.survei === t.id ? 'active' : '') + '" data-stab="' + t.id + '">' + esc(t.label) + '</button>';
        }).join('') +
      '</div>' +
      '<div id="surveiTabBody"></div>';

    c.querySelectorAll('[data-stab]').forEach(function (b) {
      b.onclick = function () { state.subTab.survei = b.getAttribute('data-stab'); renderSurveiModule(c); };
    });

    var body = document.getElementById('surveiTabBody');
    var surveis = state.boot.surveis || [];

    if (state.subTab.survei === 'daftar') {
      body.innerHTML = '<div class="grid-2">' +
        (surveis.length ? surveis.map(function (sv) {
          var isDone = sv.status_respon_saya === 'Selesai';
          return '<div class="card card-hover">' +
            '<div class="row between mb-12"><span class="badge badge-purple">' + esc(sv.mode_rahasia) + '</span><span class="badge ' + (isDone ? 'badge-ok' : 'badge-warn') + '">' + esc(sv.status_respon_saya.replace('_', ' ')) + '</span></div>' +
            '<h3 style="margin-bottom:6px">' + esc(sv.judul_survei) + '</h3>' +
            '<p class="text-sm text-muted mb-12">' + esc(sv.deskripsi) + '</p>' +
            '<div class="text-sm mb-12">Progres Anda: <b>' + sv.progres_saya + '%</b> (' + sv.jumlah_pertanyaan + ' pertanyaan)</div>' +
            '<div class="prog-track mb-16"><div class="prog-fill" style="width:' + sv.progres_saya + '%;background:#8B5CF6"></div></div>' +
            (isDone ? '<button class="btn btn-sm" disabled>Sudah Mengisi</button>' : '<button class="btn btn-primary" data-start-survey="' + esc(sv.id_survei) + '">' + (sv.progres_saya > 0 ? 'Lanjutkan Mengisi' : 'Mulai Mengisi Survei') + '</button>') +
          '</div>';
        }).join('') : '<div class="card empty-state"><p>Belum ada survei aktif untuk kelompok responden Anda.</p></div>') +
      '</div>';

      body.querySelectorAll('[data-start-survey]').forEach(function (b) {
        b.onclick = function () { promptStartSurvey(b.getAttribute('data-start-survey')); };
      });
    } else if (state.subTab.survei === 'kelola') {
      renderSurveiAdminManage(body, surveis);
    } else if (state.subTab.survei === 'monitoring') {
      renderSurveiMonitoringTab(body, surveis);
    } else if (state.subTab.survei === 'analisis') {
      renderSurveiAnalyticsTab(body, surveis);
    }
  }

  function promptStartSurvey(idSurvei) {
    var sv = (state.boot.surveis || []).find(function (x) { return x.id_survei === idSurvei; });
    if (sv && sv.wajib_token) {
      openModal(
        'Token Akses Survei',
        '<form id="svTokForm"><div class="field"><label>Masukkan Token Survei</label><input class="input" id="svTokInp" required></div><div id="svTokErr" class="field-err mb-12"></div><button class="btn btn-primary" type="submit" style="width:100%">Masuk Survei</button></form>',
        null, false
      );
      document.getElementById('svTokForm').onsubmit = async function (e) {
        e.preventDefault();
        var r = await ApiClient.call('startSurvei', { id_survei: idSurvei, token_survei: document.getElementById('svTokInp').value.trim().toUpperCase() });
        if (!r.success) { document.getElementById('svTokErr').textContent = r.message; return; }
        closeModal();
        launchSurveyRunner(r.data);
      };
    } else {
      ApiClient.call('startSurvei', { id_survei: idSurvei, token_survei: '' }).then(function (r) {
        if (!r.success) { toast(r.message, 'err'); return; }
        launchSurveyRunner(r.data);
      });
    }
  }

  function launchSurveyRunner(data) {
    state.surveyRun = {
      id_respon: data.id_respon,
      survei: data.survei,
      pertanyaan: data.pertanyaan,
      jawaban: data.jawaban || {},
      progres: data.progres_persen || 0
    };

    function calcProg() {
      var tot = state.surveyRun.pertanyaan.length;
      if (!tot) return 0;
      var ans = state.surveyRun.pertanyaan.filter(function (q) {
        var v = state.surveyRun.jawaban[q.id_tanya];
        return Array.isArray(v) ? v.length > 0 : String(v || '').trim() !== '';
      }).length;
      return Math.round((ans / tot) * 100);
    }

    async function saveSurveyAuto() {
      var res = await ApiClient.call('autosaveSurvei', {
        id_respon: state.surveyRun.id_respon,
        jawaban: state.surveyRun.jawaban
      });
      var el = document.getElementById('svSaveStatus');
      if (el && res.success) el.textContent = 'Tersimpan otomatis (' + res.data.progres_persen + '%)';
    }

    function drawRunner() {
      var sr = state.surveyRun;
      sr.progres = calcProg();
      root.innerHTML =
        '<div class="exam-bar" style="background:#5B21B6">' +
          '<div><strong>' + esc(sr.survei.judul_survei) + '</strong><div style="font-size:12px;opacity:.85">Mode Kerahasiaan: ' + esc(sr.survei.mode_rahasia) + '</div></div>' +
          '<div class="row">' +
            '<span class="badge badge-ok" id="svSaveStatus">Progres ' + sr.progres + '%</span>' +
            '<button class="btn btn-sm" id="svExitBtn">Simpan &amp; Kembali</button>' +
          '</div>' +
        '</div>' +
        '<div style="max-width:860px;margin:20px auto;padding:0 16px 40px">' +
          '<div class="card mb-20">' +
            '<div class="row between mb-12"><strong>Indikator Progres Pengisian</strong><b>' + sr.progres + '%</b></div>' +
            '<div class="prog-track"><div class="prog-fill" style="width:' + sr.progres + '%;background:#8B5CF6"></div></div>' +
          '</div>' +
          sr.pertanyaan.map(function (q, idx) {
            var cur = sr.jawaban[q.id_tanya];
            var body = '';
            if (q.tipe_pertanyaan === 'Skala_Penilaian') {
              var labels = (q.opsi_atau_skala && q.opsi_atau_skala.labels) || ['1', '2', '3', '4'];
              body = '<div class="likert-row">' + labels.map(function (lbl, li) {
                var val = String(li + 1);
                return '<button type="button" class="likert-btn ' + (String(cur) === val ? 'selected' : '') + '" data-sv-q="' + esc(q.id_tanya) + '" data-sv-val="' + val + '"><div style="font-size:16px;font-weight:800">' + val + '</div><div>' + esc(lbl) + '</div></button>';
              }).join('') + '</div>';
            } else if (q.tipe_pertanyaan === 'PG' || q.tipe_pertanyaan === 'PG_Kompleks') {
              var opts = (q.opsi_atau_skala && q.opsi_atau_skala.options) || [];
              var isMulti = q.tipe_pertanyaan === 'PG_Kompleks';
              body = opts.map(function (op) {
                var sel = isMulti ? (Array.isArray(cur) && cur.indexOf(op) > -1) : (String(cur) === op);
                return '<div class="option-card ' + (sel ? 'selected' : '') + '" data-sv-q="' + esc(q.id_tanya) + '" data-sv-val="' + esc(op) + '" data-sv-multi="' + (isMulti ? '1' : '0') + '">' +
                  '<div class="option-key">' + (sel ? '✓' : '○') + '</div><div>' + esc(op) + '</div></div>';
              }).join('');
            } else {
              body = '<textarea class="textarea" data-sv-text="' + esc(q.id_tanya) + '" placeholder="Tuliskan jawaban Anda...">' + esc(cur || '') + '</textarea>';
            }

            return '<div class="card mb-16">' +
              '<div class="row between mb-12"><span class="badge badge-purple">' + esc(q.dimensi_aspek) + '</span><span class="text-sm text-muted">Pertanyaan ' + (idx + 1) + '</span></div>' +
              '<p style="font-weight:600;margin:0 0 12px">' + esc(q.teks_pertanyaan) + (q.wajib_isi ? ' <span style="color:var(--danger)">*</span>' : '') + '</p>' +
              body +
            '</div>';
          }).join('') +
          '<button class="btn btn-primary btn-lg" id="btnSubmitSurvei" style="width:100%;background:#7C3AED;border-color:#7C3AED">Kirim Jawaban Survei</button>' +
        '</div>';

      root.querySelectorAll('[data-sv-q]').forEach(function (btn) {
        btn.onclick = function () {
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
          drawRunner();
          saveSurveyAuto();
        };
      });

      root.querySelectorAll('[data-sv-text]').forEach(function (ta) {
        ta.onblur = function () {
          sr.jawaban[ta.getAttribute('data-sv-text')] = ta.value;
          saveSurveyAuto();
        };
      });

      document.getElementById('svExitBtn').onclick = async function () {
        await saveSurveyAuto();
        state.surveyRun = null;
        await refreshBoot(true);
        renderAppShell();
      };

      document.getElementById('btnSubmitSurvei').onclick = async function () {
        var missing = sr.pertanyaan.filter(function (q) {
          if (!q.wajib_isi) return false;
          var v = sr.jawaban[q.id_tanya];
          return Array.isArray(v) ? v.length === 0 : String(v || '').trim() === '';
        });
        if (missing.length) {
          toast('Masih ada ' + missing.length + ' pertanyaan wajib yang belum diisi.', 'warn');
          return;
        }
        var res = await ApiClient.call('submitSurvei', { id_respon: sr.id_respon, jawaban: sr.jawaban });
        if (!res.success) { toast(res.message, 'err'); return; }
        toast(res.message);
        state.surveyRun = null;
        await refreshBoot(true);
        renderAppShell();
      };
    }

    drawRunner();
  }

  function renderSurveiAdminManage(body, surveis) {
    body.innerHTML =
      '<div class="card mb-16"><div class="row between"><h3>Daftar Survei Lingkungan Belajar</h3><button class="btn btn-primary" id="btnNewSurvei"><i data-lucide="plus"></i> Buat Survei Baru</button></div></div>' +
      '<div class="card"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Judul Survei</th><th>Kelompok</th><th>Kerahasiaan</th><th>Status</th><th>Aksi</th></tr></thead><tbody>' +
      surveis.map(function (sv) {
        return '<tr>' +
          '<td><b>' + esc(sv.judul_survei) + '</b><div class="text-sm text-muted">' + sv.jumlah_pertanyaan + ' pertanyaan</div></td>' +
          '<td>' + esc(sv.kelompok_responden) + '</td>' +
          '<td><span class="badge badge-purple">' + esc(sv.mode_rahasia) + '</span></td>' +
          '<td><span class="badge ' + (sv.status_survei === 'Aktif' ? 'badge-ok' : 'badge-draft') + '">' + esc(sv.status_survei) + '</span></td>' +
          '<td><div class="row">' +
            '<button class="btn btn-sm" data-sv-edit="' + esc(sv.id_survei) + '">Pengaturan</button>' +
            '<button class="btn btn-navy btn-sm" data-sv-qs="' + esc(sv.id_survei) + '">Kelola / Impor Pertanyaan</button>' +
          '</div></td>' +
        '</tr>';
      }).join('') +
      '</tbody></table></div></div>';

    document.getElementById('btnNewSurvei').onclick = function () { openSurveiConfigModal(null); };
    body.querySelectorAll('[data-sv-edit]').forEach(function (b) {
      b.onclick = function () {
        var found = surveis.find(function (x) { return x.id_survei === b.getAttribute('data-sv-edit'); });
        openSurveiConfigModal(found);
      };
    });
    body.querySelectorAll('[data-sv-qs]').forEach(function (b) {
      b.onclick = function () { openSurveiQuestionsModal(b.getAttribute('data-sv-qs')); };
    });
    refreshIcons();
  }

  function openSurveiConfigModal(sv) {
    var s = sv || {
      id_survei: '', judul_survei: '', deskripsi: '', kelompok_responden: 'Siswa_Kelas_6',
      periode_mulai: '', periode_selesai: '', token_survei: '', wajib_token: false,
      status_survei: 'Aktif', mode_rahasia: 'Anonim', akses_hasil_roles: ['Super Admin']
    };
    var rolesArr = s.akses_hasil_roles || ['Super Admin'];
    openModal(
      sv ? 'Pengaturan Survei' : 'Buat Survei Baru',
      '<form id="svCfgForm">' +
        '<div class="field"><label>Judul Survei</label><input class="input" id="svJudul" value="' + esc(s.judul_survei) + '" required></div>' +
        '<div class="field"><label>Deskripsi</label><textarea class="textarea" id="svDesc">' + esc(s.deskripsi) + '</textarea></div>' +
        '<div class="grid-2">' +
          '<div class="field"><label>Kelompok Responden</label><select class="select" id="svKel"><option value="Siswa_Kelas_6">Siswa Kelas 6</option><option value="Semua_Siswa">Semua Siswa</option><option value="Guru">Guru</option><option value="Semua_Pengguna">Semua Pengguna</option></select></div>' +
          '<div class="field"><label>Status Survei</label><select class="select" id="svStatus"><option ' + (s.status_survei === 'Aktif' ? 'selected' : '') + '>Aktif</option><option ' + (s.status_survei === 'Draft' ? 'selected' : '') + '>Draft</option><option ' + (s.status_survei === 'Tutup' ? 'selected' : '') + '>Tutup</option></select></div>' +
          '<div class="field"><label>Periode Mulai</label><input class="input" id="svMulai" type="datetime-local" value="' + esc(s.periode_mulai) + '"></div>' +
          '<div class="field"><label>Periode Selesai</label><input class="input" id="svSelesai" type="datetime-local" value="' + esc(s.periode_selesai) + '"></div>' +
          '<div class="field"><label>Mode Kerahasiaan</label><select class="select" id="svRahasia"><option value="Anonim" ' + (s.mode_rahasia === 'Anonim' ? 'selected' : '') + '>Anonim (Identitas Disamarkan)</option><option value="Teridentifikasi" ' + (s.mode_rahasia === 'Teridentifikasi' ? 'selected' : '') + '>Teridentifikasi</option></select></div>' +
          '<div class="field"><label>Token Survei (Opsional)</label><input class="input" id="svToken" value="' + esc(s.token_survei) + '"></div>' +
        '</div>' +
        '<div class="mb-12"><label><input type="checkbox" id="svWajibTok" ' + (s.wajib_token ? 'checked' : '') + '> Wajibkan Token untuk Mengisi Survei</label></div>' +
        '<div class="field"><label>Hak Akses Melihat Hasil Analisis Survei (Selain Super Admin)</label>' +
          '<div class="row"><label><input type="checkbox" class="sv-role-chk" value="Guru" ' + (rolesArr.indexOf('Guru') > -1 ? 'checked' : '') + '> Guru</label>' +
          '<label><input type="checkbox" class="sv-role-chk" value="Proktor" ' + (rolesArr.indexOf('Proktor') > -1 ? 'checked' : '') + '> Proktor</label></div>' +
        '</div>' +
        '<button class="btn btn-primary" type="submit" style="width:100%">Simpan Pengaturan Survei</button>' +
      '</form>',
      null, true
    );
    document.getElementById('svKel').value = s.kelompok_responden || 'Siswa_Kelas_6';
    document.getElementById('svCfgForm').onsubmit = async function (e) {
      e.preventDefault();
      var roles = ['Super Admin'].concat(Array.from(document.querySelectorAll('.sv-role-chk:checked')).map(function (x) { return x.value; }));
      var res = await ApiClient.call('saveSurvei', {
        id_survei: s.id_survei,
        judul_survei: document.getElementById('svJudul').value,
        deskripsi: document.getElementById('svDesc').value,
        kelompok_responden: document.getElementById('svKel').value,
        status_survei: document.getElementById('svStatus').value,
        periode_mulai: document.getElementById('svMulai').value,
        periode_selesai: document.getElementById('svSelesai').value,
        mode_rahasia: document.getElementById('svRahasia').value,
        token_survei: document.getElementById('svToken').value,
        wajib_token: document.getElementById('svWajibTok').checked,
        akses_hasil_roles: roles
      });
      if (!res.success) { toast(res.message, 'err'); return; }
      closeModal(); toast(res.message); await refreshBoot(true); renderRoutePage();
    };
  }

  async function openSurveiQuestionsModal(idSurvei) {
    openModal('Pertanyaan Survei & Impor Massal', '<div class="skeleton" style="height:180px"></div>', null, true);
    var res = await ApiClient.call('getSurveiQuestions', { id_survei: idSurvei });
    var qs = res.success ? res.data : [];

    function renderQBody() {
      var mb = document.getElementById('modalBody');
      mb.innerHTML =
        '<div class="row between mb-12">' +
          '<button class="btn btn-sm" id="btnDlTplSv"><i data-lucide="download"></i> Template Excel Survei</button>' +
          '<div class="row"><input type="file" id="svImpFile" accept=".xlsx,.xls,.csv,.docx,.pdf" style="max-width:240px">' +
          '<button class="btn btn-navy btn-sm" id="btnAddSvQ">+ Tambah Manual</button></div>' +
        '</div>' +
        '<div id="svQList">' +
          qs.map(function (q, idx) {
            return '<div class="card mb-12" style="padding:12px">' +
              '<div class="row between mb-12"><b>#' + (idx + 1) + ' • ' + esc(q.dimensi_aspek) + '</b><span class="badge badge-purple">' + esc(q.tipe_pertanyaan) + '</span></div>' +
              '<input class="input mb-12" data-svq-txt="' + idx + '" value="' + esc(q.teks_pertanyaan) + '">' +
              '<div class="row"><select class="select" style="max-width:190px" data-svq-tp="' + idx + '">' +
                ['Skala_Penilaian', 'PG', 'PG_Kompleks', 'Isian'].map(function (tp) { return '<option ' + (q.tipe_pertanyaan === tp ? 'selected' : '') + '>' + tp + '</option>'; }).join('') +
              '</select><button class="btn btn-danger btn-sm" data-svq-del="' + idx + '">Hapus</button></div>' +
            '</div>';
          }).join('') +
        '</div>' +
        '<button class="btn btn-primary mt-12" id="btnSaveAllSvQ" style="width:100%">Simpan Semua Pertanyaan Survei</button>';

      document.getElementById('btnDlTplSv').onclick = FileImporter.downloadTemplateSurvei;
      document.getElementById('btnAddSvQ').onclick = function () {
        qs.push({ nomor_urut: qs.length + 1, dimensi_aspek: 'Iklim Belajar', tipe_pertanyaan: 'Skala_Penilaian', teks_pertanyaan: 'Pertanyaan baru...', opsi_atau_skala: { min: 1, max: 4, labels: ['Sangat Tidak Setuju', 'Tidak Setuju', 'Setuju', 'Sangat Setuju'] }, wajib_isi: true });
        renderQBody();
      };
      document.getElementById('svImpFile').onchange = async function (ev) {
        var f = ev.target.files[0]; if (!f) return;
        try {
          var parsed = await FileImporter.parseSurveiFile(f);
          parsed.filter(function (x) { return x.valid; }).forEach(function (x) { qs.push(x.data); });
          toast('Ditambahkan ' + parsed.length + ' pertanyaan ke daftar pratinjau.');
          renderQBody();
        } catch (err) { toast(err.message, 'err'); }
      };
      mb.querySelectorAll('[data-svq-txt]').forEach(function (inp) { inp.onchange = function () { qs[Number(inp.getAttribute('data-svq-txt'))].teks_pertanyaan = inp.value; }; });
      mb.querySelectorAll('[data-svq-tp]').forEach(function (sel) { sel.onchange = function () { qs[Number(sel.getAttribute('data-svq-tp'))].tipe_pertanyaan = sel.value; }; });
      mb.querySelectorAll('[data-svq-del]').forEach(function (b) { b.onclick = function () { qs.splice(Number(b.getAttribute('data-svq-del')), 1); renderQBody(); }; });
      document.getElementById('btnSaveAllSvQ').onclick = async function () {
        var r = await ApiClient.call('saveSurveiQuestionsBatch', { id_survei: idSurvei, questions: qs, replaceAll: true });
        if (r.success) { closeModal(); toast(r.message); await refreshBoot(true); renderRoutePage(); }
        else toast(r.message, 'err');
      };
      refreshIcons();
    }
    renderQBody();
  }

  async function renderSurveiMonitoringTab(body, surveis) {
    if (!surveis.length) { body.innerHTML = '<div class="card empty-state"><p>Belum ada survei.</p></div>'; return; }
    body.innerHTML =
      '<div class="card mb-16"><select class="select" id="svMonSel" style="max-width:360px">' +
      surveis.map(function (s) { return '<option value="' + esc(s.id_survei) + '">' + esc(s.judul_survei) + '</option>'; }).join('') +
      '</select></div><div id="svMonData"><div class="skeleton" style="height:180px"></div></div>';

    async function load() {
      var res = await ApiClient.call('getSurveiMonitoring', { id_survei: document.getElementById('svMonSel').value });
      var out = document.getElementById('svMonData');
      if (!res.success || !out) return;
      var d = res.data;
      out.innerHTML =
        '<div class="grid-3 mb-16">' +
          '<div class="card"><b>Selesai</b><div style="font-size:26px;font-weight:800;color:#10B981">' + d.selesai + '</div></div>' +
          '<div class="card"><b>Draft / Sedang Mengisi</b><div style="font-size:26px;font-weight:800;color:#F59E0B">' + d.draft + '</div></div>' +
          '<div class="card"><b>Belum Mengisi</b><div style="font-size:26px;font-weight:800;color:#64748B">' + d.belum + '</div></div>' +
        '</div>' +
        '<div class="card"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Nama</th><th>Peran / Kelas</th><th>Status</th><th>Progres</th></tr></thead><tbody>' +
        d.daftar.map(function (u) {
          var badge = u.status_pengisian === 'Selesai' ? 'badge-ok' : (u.status_pengisian === 'Draft' ? 'badge-warn' : 'badge-draft');
          return '<tr><td><b>' + esc(u.nama_lengkap) + '</b></td><td>' + esc(u.peran + ' ' + u.kelas_rombel) + '</td><td><span class="badge ' + badge + '">' + esc(u.status_pengisian.replace('_', ' ')) + '</span></td><td>' + u.progres_persen + '%</td></tr>';
        }).join('') +
        '</tbody></table></div></div>';
    }
    document.getElementById('svMonSel').onchange = load;
    load();
  }

  async function renderSurveiAnalyticsTab(body, surveis) {
    var viewable = surveis.filter(function (s) { return s.boleh_lihat_hasil; });
    if (!viewable.length) {
      body.innerHTML = '<div class="card empty-state"><p>Hasil Survei Lingkungan Belajar bersifat rahasia dan tidak dibuka untuk peran Anda.</p></div>';
      return;
    }
    body.innerHTML =
      '<div class="card mb-16"><div class="row between">' +
        '<select class="select" id="svAnaSel" style="max-width:340px">' + viewable.map(function (s) { return '<option value="' + esc(s.id_survei) + '">' + esc(s.judul_survei) + '</option>'; }).join('') + '</select>' +
        '<div class="row"><button class="btn btn-success btn-sm" id="btnExpSvXls">Unduh Excel</button><button class="btn btn-navy btn-sm" id="btnExpSvPdf">Unduh PDF</button></div>' +
      '</div></div><div id="svAnaData"><div class="skeleton" style="height:240px"></div></div>';

    var currentAnalytics = null;
    async function load() {
      var res = await ApiClient.call('getSurveiAnalytics', { id_survei: document.getElementById('svAnaSel').value });
      var out = document.getElementById('svAnaData');
      if (!res.success) { out.innerHTML = '<div class="card badge-bad">' + esc(res.message) + '</div>'; return; }
      currentAnalytics = res.data;
      out.innerHTML =
        '<div class="card mb-16"><h3>Grafik Skor Rata-rata per Dimensi Lingkungan Belajar</h3><div style="height:240px;position:relative"><canvas id="svChart"></canvas></div></div>' +
        '<div class="card">' +
          '<h3 class="mb-12">Rekapitulasi per Pertanyaan (Total Responden Selesai: ' + currentAnalytics.survei.total_responden_selesai + ')</h3>' +
          currentAnalytics.pertanyaan.map(function (q) {
            var info = q.rata_rata_skala !== null
              ? ('Rata-rata Skala: <b>' + q.rata_rata_skala + '</b>')
              : (q.tipe_pertanyaan === 'Isian' ? (q.isian.length + ' tanggapan teks') : JSON.stringify(q.distribusi));
            return '<div style="padding:10px 0;border-bottom:1px solid var(--border-color)">' +
              '<b>' + q.nomor_urut + '. [' + esc(q.dimensi_aspek) + ']</b> ' + esc(q.teks_pertanyaan) +
              '<div class="text-sm text-muted mt-12">' + info + '</div>' +
            '</div>';
          }).join('') +
        '</div>';

      if (window.Chart && currentAnalytics.dimensiSummary.length) {
        state.chartInstances.sv = new window.Chart(document.getElementById('svChart'), {
          type: 'bar',
          data: {
            labels: currentAnalytics.dimensiSummary.map(function (d) { return d.dimensi; }),
            datasets: [{ label: 'Skor Rata-rata', data: currentAnalytics.dimensiSummary.map(function (d) { return d.rata_rata; }), backgroundColor: '#8B5CF6', borderRadius: 8 }]
          },
          options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, max: 5 } } }
        });
      }
    }

    document.getElementById('svAnaSel').onchange = load;
    document.getElementById('btnExpSvXls').onclick = function () { if (currentAnalytics) ReportExporter.exportSurveyAnalyticsExcel(currentAnalytics); };
    document.getElementById('btnExpSvPdf').onclick = function () { if (currentAnalytics) ReportExporter.exportSurveyAnalyticsPdf(currentAnalytics, getSettings().identitas_sekolah); };
    load();
  }

  // ============================================
  // HALAMAN 8: PUSAT LAPORAN, ANALISIS & EKSPOR EXCEL/PDF
  // ============================================
  function renderLaporanModule(c) {
    var hasil = state.boot.hasil || [];
    var user = state.boot.user;
    if (user.role === 'Siswa') {
      c.innerHTML =
        '<div class="card"><div class="card-head"><h3>Riwayat Hasil Ujian TKA Anda</h3></div>' +
        (hasil.length ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Paket Ujian</th><th>Mapel</th><th>Skor</th><th>Benar / Salah</th><th>Waktu</th></tr></thead><tbody>' +
        hasil.map(function (r) {
          return '<tr><td><b>' + esc(r.nama_paket) + '</b></td><td>' + esc(r.mapel) + '</td><td><b>' + (r.tampilkan_nilai ? esc(r.skor_akhir) : 'Disembunyikan') + '</b></td><td>' + (r.tampilkan_nilai ? (r.jumlah_benar + ' / ' + r.jumlah_salah) : '-') + '</td><td>' + esc(String(r.waktu_submit).slice(0, 16)) + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="empty-state"><p>Belum ada hasil ujian.</p></div>') +
        '</div>';
      return;
    }

    var pakets = state.boot.pakets || [];
    c.innerHTML =
      '<div class="card mb-20"><div class="row between">' +
        '<div><h3 style="font-size:18px">Rekapitulasi, Analisis Butir &amp; Ekspor Nilai TKA</h3><p class="text-sm text-muted" style="margin:2px 0 0">Data akademik terpisah dari modul Survei Lingkungan Belajar.</p></div>' +
        '<div class="row"><button class="btn btn-success btn-sm" id="btnLapXls"><i data-lucide="file-spreadsheet"></i> Unduh Excel</button><button class="btn btn-navy btn-sm" id="btnLapPdf"><i data-lucide="file-text"></i> Unduh PDF</button></div>' +
      '</div></div>' +
      '<div class="card mb-20">' +
        '<div class="row mb-16">' +
          '<select class="select" id="lapPaketSel" style="max-width:300px"><option value="">Semua Paket Ujian</option>' + pakets.map(function (p) { return '<option value="' + esc(p.id_paket) + '">' + esc(p.nama_paket) + '</option>'; }).join('') + '</select>' +
          '<input class="input" id="lapSearch" placeholder="Cari nama siswa / kelas..." style="max-width:260px">' +
        '</div>' +
        '<div style="height:220px;position:relative" class="mb-16"><canvas id="lapChart"></canvas></div>' +
        '<div id="lapTableWrap"></div>' +
      '</div>';

    var filtered = [];
    function drawLap() {
      var idP = document.getElementById('lapPaketSel').value;
      var q = document.getElementById('lapSearch').value.toLowerCase();
      filtered = hasil.filter(function (r) {
        if (idP && r.id_paket !== idP) return false;
        if (q && (String(r.nama_siswa) + ' ' + String(r.kelas_rombel)).toLowerCase().indexOf(q) === -1) return false;
        return true;
      });
      document.getElementById('lapTableWrap').innerHTML = filtered.length
        ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Nama Siswa</th><th>Kelas</th><th>Paket Ujian</th><th>Mapel</th><th>Skor</th><th>Benar/Salah</th></tr></thead><tbody>' +
          filtered.map(function (r) {
            return '<tr><td><b>' + esc(r.nama_siswa) + '</b></td><td>' + esc(r.kelas_rombel || '-') + '</td><td>' + esc(r.nama_paket) + '</td><td>' + esc(r.mapel) + '</td><td><b>' + esc(r.skor_akhir) + '</b></td><td>' + r.jumlah_benar + ' / ' + r.jumlah_salah + '</td></tr>';
          }).join('') + '</tbody></table></div>'
        : '<div class="empty-state"><p>Belum ada hasil ujian sesuai filter.</p></div>';

      if (window.Chart) {
        if (state.chartInstances.lap) state.chartInstances.lap.destroy();
        state.chartInstances.lap = new window.Chart(document.getElementById('lapChart'), {
          type: 'bar',
          data: {
            labels: filtered.slice(0, 15).map(function (x) { return x.nama_siswa; }),
            datasets: [{ label: 'Skor TKA', data: filtered.slice(0, 15).map(function (x) { return x.skor_akhir; }), backgroundColor: '#2563EB', borderRadius: 6 }]
          },
          options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, max: 100 } } }
        });
      }
    }

    document.getElementById('lapPaketSel').onchange = drawLap;
    document.getElementById('lapSearch').oninput = drawLap;
    document.getElementById('btnLapXls').onclick = function () { ReportExporter.exportTkaResultsExcel(filtered, getSettings().identitas_sekolah); };
    document.getElementById('btnLapPdf').onclick = function () { ReportExporter.exportTkaResultsPdf(filtered, getSettings().identitas_sekolah); };
    drawLap();
  }

  // ============================================
  // HALAMAN 9: PENGATURAN SISTEM & BRANDING (A–G + MIGRASI)
  // ============================================
  function renderPengaturanModule(c) {
    var tabs = [
      { id: 'branding', label: 'A. Identitas & Branding' },
      { id: 'akun', label: 'B. Akun & Keamanan' },
      { id: 'akademik', label: 'C. Data Akademik' },
      { id: 'defaults', label: 'D. Default Ujian & Survei' },
      { id: 'pengumuman', label: 'E. Pengumuman' },
      { id: 'backup', label: 'F. Backup & Pemulihan' },
      { id: 'sistem', label: 'G. Info Sistem & Migrasi' }
    ];
    c.innerHTML =
      '<div class="tabs">' +
        tabs.map(function (t) {
          return '<button class="tab-btn ' + (state.subTab.pengaturan === t.id ? 'active' : '') + '" data-ptab="' + t.id + '">' + esc(t.label) + '</button>';
        }).join('') +
      '</div>' +
      '<div id="pengaturanBody"></div>';

    c.querySelectorAll('[data-ptab]').forEach(function (b) {
      b.onclick = function () { state.subTab.pengaturan = b.getAttribute('data-ptab'); renderPengaturanModule(c); };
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
  }

  function renderSetBranding(body) {
    var s = getSettings();
    body.innerHTML =
      '<div class="card"><h3 class="mb-16">A. Identitas &amp; Branding Aplikasi</h3>' +
      '<form id="brandForm">' +
        '<div class="grid-2">' +
          '<div class="field"><label>Nama Aplikasi</label><input class="input" id="brApp" value="' + esc(s.nama_aplikasi) + '"></div>' +
          '<div class="field"><label>Nama Website</label><input class="input" id="brWeb" value="' + esc(s.nama_website) + '"></div>' +
          '<div class="field"><label>Identitas Sekolah</label><input class="input" id="brSekolah" value="' + esc(s.identitas_sekolah) + '"></div>' +
          '<div class="field"><label>Teks Footer</label><input class="input" id="brFooter" value="' + esc(s.teks_footer) + '"></div>' +
          '<div class="field"><label>Warna Tema Utama (Sidebar)</label><input class="input" id="brPrimary" type="color" value="' + esc(s.warna_utama || '#0F275C') + '"></div>' +
          '<div class="field"><label>Warna Aksen (Tombol &amp; Sorotan)</label><input class="input" id="brAccent" type="color" value="' + esc(s.warna_aksen || '#2563EB') + '"></div>' +
          '<div class="field"><label>Mode Tampilan Default</label><select class="select" id="brMode"><option value="light" ' + (s.mode_tampilan === 'light' ? 'selected' : '') + '>Mode Terang (Light)</option><option value="dark" ' + (s.mode_tampilan === 'dark' ? 'selected' : '') + '>Mode Gelap (Dark)</option></select></div>' +
        '</div>' +
        '<div class="field"><label>Deskripsi Aplikasi</label><textarea class="textarea" id="brDesc">' + esc(s.deskripsi_aplikasi) + '</textarea></div>' +
        '<div class="grid-3 mb-16">' +
          renderAssetUploadBox('logo_aplikasi_url', 'Logo Aplikasi', s.logo_aplikasi_url) +
          renderAssetUploadBox('logo_sekolah_url', 'Logo Sekolah', s.logo_sekolah_url) +
          renderAssetUploadBox('favicon_url', 'Favicon', s.favicon_url) +
        '</div>' +
        '<button class="btn btn-primary" type="submit">Simpan Identitas &amp; Branding</button>' +
      '</form></div>';

    body.querySelectorAll('[data-up-asset]').forEach(function (inp) {
      inp.onchange = function (ev) {
        var file = ev.target.files[0]; if (!file) return;
        var key = inp.getAttribute('data-up-asset');
        var reader = new FileReader();
        reader.onload = async function () {
          toast('Mengunggah aset ke Drive...', 'info');
          var r = await ApiClient.call('uploadBrandingAsset', { key: key, filename: file.name, mimeType: file.type, base64: reader.result });
          if (r.success) { toast(r.message); await refreshBoot(true); renderRoutePage(); } else toast(r.message, 'err');
        };
        reader.readAsDataURL(file);
      };
    });
    body.querySelectorAll('[data-del-asset]').forEach(function (btn) {
      btn.onclick = async function () {
        var r = await ApiClient.call('deleteBrandingAsset', { key: btn.getAttribute('data-del-asset') });
        if (r.success) { toast('Aset dihapus.'); await refreshBoot(true); renderRoutePage(); }
      };
    });

    document.getElementById('brandForm').onsubmit = async function (e) {
      e.preventDefault();
      try { localStorage.removeItem('cbt_tka_theme_override'); } catch (err) {}
      var res = await ApiClient.call('saveBrandingSettings', {
        settings: {
          nama_aplikasi: document.getElementById('brApp').value,
          nama_website: document.getElementById('brWeb').value,
          identitas_sekolah: document.getElementById('brSekolah').value,
          teks_footer: document.getElementById('brFooter').value,
          warna_utama: document.getElementById('brPrimary').value,
          warna_aksen: document.getElementById('brAccent').value,
          mode_tampilan: document.getElementById('brMode').value,
          deskripsi_aplikasi: document.getElementById('brDesc').value
        }
      });
      if (res.success) { toast('Branding disimpan!'); await refreshBoot(false); } else toast(res.message, 'err');
    };
  }

  function renderAssetUploadBox(key, label, url) {
    return '<div class="card" style="padding:12px">' +
      '<b>' + esc(label) + '</b>' +
      (url ? '<div class="mt-12 mb-12"><img src="' + esc(url) + '" style="max-height:48px;border-radius:6px"></div>' : '<div class="text-sm text-muted mt-12 mb-12">Belum diunggah</div>') +
      '<input type="file" accept="image/*" data-up-asset="' + key + '" style="max-width:100%;margin-bottom:8px">' +
      (url ? '<button class="btn btn-danger btn-sm" type="button" data-del-asset="' + key + '">Hapus</button>' : '') +
    '</div>';
  }

  function renderSetAkun(body) {
    var users = state.boot.users || [];
    var rombels = state.boot.rombels || [];

    body.innerHTML =
      '<div class="card mb-16"><div class="row between">' +
        '<h3>B. Manajemen Akun &amp; Keamanan Password</h3>' +
        '<div class="row">' +
          '<button class="btn btn-amber btn-sm" id="btnResetMassalKelas">Reset Sandi Massal per Kelas</button>' +
          '<button class="btn btn-navy btn-sm" id="btnImporUserXls">Impor Excel Pengguna</button>' +
          '<button class="btn btn-primary btn-sm" id="btnAddUser">+ Tambah Akun</button>' +
        '</div>' +
      '</div></div>' +
      '<div class="card mb-16"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Username / NISN</th><th>Nama Lengkap</th><th>Peran</th><th>Kelas</th><th>Status</th><th>Aksi Keamanan</th></tr></thead><tbody>' +
      users.map(function (u) {
        return '<tr>' +
          '<td><code>' + esc(u.username_nisn) + '</code></td>' +
          '<td><b>' + esc(u.nama_lengkap) + '</b>' + (u.wajib_ganti_sandi ? ' <span class="badge badge-warn">Wajib Ganti Sandi</span>' : '') + '</td>' +
          '<td><span class="badge badge-info">' + esc(u.peran) + '</span></td>' +
          '<td>' + esc(u.kelas_rombel || '-') + '</td>' +
          '<td><span class="badge ' + (u.status_aktif ? 'badge-ok' : 'badge-bad') + '">' + (u.status_aktif ? 'Aktif' : 'Nonaktif') + '</span></td>' +
          '<td><div class="row">' +
            '<button class="btn btn-sm" data-u-edit="' + esc(u.id_user) + '">Edit</button>' +
            '<button class="btn btn-sm" data-u-rst="' + esc(u.id_user) + '">Reset Sandi</button>' +
            '<button class="btn btn-sm" data-u-tog="' + esc(u.id_user) + '" data-u-st="' + (u.status_aktif ? '0' : '1') + '">' + (u.status_aktif ? 'Nonaktifkan' : 'Aktifkan') + '</button>' +
            '<button class="btn btn-danger btn-sm" data-u-kick="' + esc(u.id_user) + '">Akhiri Sesi</button>' +
          '</div></td>' +
        '</tr>';
      }).join('') +
      '</tbody></table></div></div>' +
      '<div class="card"><div class="card-head"><h3>Riwayat Reset Sandi &amp; Aktivitas Akun</h3><button class="btn btn-sm" id="btnLoadLogs">Muat Riwayat Terbaru</button></div><div id="logsArea" class="text-muted text-sm">Klik "Muat Riwayat Terbaru" untuk melihat audit log.</div></div>';

    document.getElementById('btnAddUser').onclick = function () { openUserModal(null); };
    document.getElementById('btnResetMassalKelas').onclick = function () {
      openModal(
        'Reset Kata Sandi Massal Berdasarkan Kelas',
        '<form id="rmkForm"><div class="field"><label>Pilih Kelas / Rombel</label><select class="select" id="rmkKelas">' +
        rombels.map(function (r) { return '<option value="' + esc(r.nama_rombel) + '">' + esc(r.nama_rombel) + '</option>'; }).join('') +
        '</select></div><button class="btn btn-amber" type="submit" style="width:100%">Reset Sandi Semua Siswa di Kelas Ini</button></form>',
        null, false
      );
      document.getElementById('rmkForm').onsubmit = async function (e) {
        e.preventDefault();
        var r = await ApiClient.call('resetPasswordByClass', { kelas_rombel: document.getElementById('rmkKelas').value });
        if (!r.success) { toast(r.message, 'err'); return; }
        closeModal();
        showOneTimeSlipsModal(r.data.slips, 'Slip Reset Sandi Massal Kelas ' + r.data.kelas_rombel);
        await refreshBoot(true); renderRoutePage();
      };
    };

    document.getElementById('btnImporUserXls').onclick = function () {
      openModal('Impor Data Pengguna (Excel)', '<p class="text-sm text-muted">Kolom Excel: <code>username_nisn</code>, <code>nama_lengkap</code>, <code>peran</code>, <code>kelas_rombel</code></p><input type="file" id="impUserFile" accept=".xlsx,.xls,.csv">', null, false);
      document.getElementById('impUserFile').onchange = async function (ev) {
        var f = ev.target.files[0]; if (!f) return;
        var list = await FileImporter.parseUsersExcel(f);
        var r = await ApiClient.call('importUsersBatch', { users: list });
        if (r.success) {
          closeModal();
          toast(r.message);
          if (r.data.oneTimeCredentials && r.data.oneTimeCredentials.length) showOneTimeSlipsModal(r.data.oneTimeCredentials, 'Slip Sandi Pengguna Baru');
          await refreshBoot(true); renderRoutePage();
        } else toast(r.message, 'err');
      };
    };

    body.querySelectorAll('[data-u-edit]').forEach(function (b) {
      b.onclick = function () { openUserModal(users.find(function (x) { return x.id_user === b.getAttribute('data-u-edit'); })); };
    });
    body.querySelectorAll('[data-u-rst]').forEach(function (b) {
      b.onclick = async function () {
        if (!confirm('Reset sandi pengguna ini dan akhiri sesi aktifnya?')) return;
        var r = await ApiClient.call('resetUserPassword', { id_user: b.getAttribute('data-u-rst') });
        if (r.success) { showOneTimeSlipsModal([r.data], 'Kata Sandi Sementara (Sekali Tampil)'); await refreshBoot(true); renderRoutePage(); }
        else toast(r.message, 'err');
      };
    });
    body.querySelectorAll('[data-u-tog]').forEach(function (b) {
      b.onclick = async function () {
        var r = await ApiClient.call('toggleUserStatus', { id_user: b.getAttribute('data-u-tog'), status_aktif: b.getAttribute('data-u-st') === '1' });
        if (r.success) { toast(r.message); await refreshBoot(true); renderRoutePage(); } else toast(r.message, 'err');
      };
    });
    body.querySelectorAll('[data-u-kick]').forEach(function (b) {
      b.onclick = async function () {
        var r = await ApiClient.call('terminateUserSession', { id_user: b.getAttribute('data-u-kick') });
        if (r.success) toast(r.message); else toast(r.message, 'err');
      };
    });

    document.getElementById('btnLoadLogs').onclick = async function () {
      var r = await ApiClient.call('listAccountLogs', { limit: 100 });
      if (!r.success) return;
      document.getElementById('logsArea').innerHTML = '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Waktu</th><th>Aktor</th><th>Aksi</th><th>Target</th><th>Keterangan</th></tr></thead><tbody>' +
        r.data.map(function (l) {
          return '<tr><td>' + esc(String(l.timestamp).slice(0, 19)) + '</td><td>' + esc(l.aktor_id) + '</td><td><span class="badge badge-draft">' + esc(l.aksi) + '</span></td><td>' + esc(l.target_id) + '</td><td>' + esc(l.keterangan) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    };
  }

  function showOneTimeSlipsModal(slips, title) {
    openModal(
      title || 'Slip Kata Sandi Sementara',
      '<div class="badge badge-warn mb-16" style="padding:10px 14px;border-radius:10px;white-space:normal;display:flex">Simpan atau cetak slip ini sekarang. Kata sandi hanya ditampilkan satu kali dan pengguna wajib menggantinya saat login pertama.</div>' +
      '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Username / NISN</th><th>Nama</th><th>Kelas</th><th>Sandi Sementara</th></tr></thead><tbody>' +
      slips.map(function (s) {
        return '<tr><td><code>' + esc(s.username_nisn) + '</code></td><td>' + esc(s.nama_lengkap) + '</td><td>' + esc(s.kelas_rombel || '-') + '</td><td><code style="font-weight:800">' + esc(s.oneTimeTempPassword || s.temp_password) + '</code></td></tr>';
      }).join('') +
      '</tbody></table></div>',
      '<button class="btn btn-navy" id="btnDlSlipPdf">Unduh Slip PDF</button>',
      true
    );
    document.getElementById('btnDlSlipPdf').onclick = function () { ReportExporter.exportPasswordSlipsPdf(slips, getSettings().identitas_sekolah, title); };
  }

  function openUserModal(u) {
    var d = u || { id_user: '', username_nisn: '', nama_lengkap: '', peran: 'Siswa', kelas_rombel: '6A', status_aktif: true };
    openModal(
      u ? 'Edit Akun Pengguna' : 'Tambah Akun Pengguna',
      '<form id="userForm">' +
        '<div class="field"><label>Username / NISN</label><input class="input" id="ufUname" value="' + esc(d.username_nisn) + '" required></div>' +
        '<div class="field"><label>Nama Lengkap</label><input class="input" id="ufNama" value="' + esc(d.nama_lengkap) + '" required></div>' +
        '<div class="grid-2">' +
          '<div class="field"><label>Peran (RBAC)</label><select class="select" id="ufPeran"><option ' + (d.peran === 'Siswa' ? 'selected' : '') + '>Siswa</option><option ' + (d.peran === 'Guru' ? 'selected' : '') + '>Guru</option><option ' + (d.peran === 'Proktor' ? 'selected' : '') + '>Proktor</option><option ' + (d.peran === 'Super Admin' ? 'selected' : '') + '>Super Admin</option></select></div>' +
          '<div class="field"><label>Kelas / Rombel</label><input class="input" id="ufKelas" value="' + esc(d.kelas_rombel) + '"></div>' +
        '</div>' +
        '<button class="btn btn-primary" type="submit" style="width:100%">Simpan Akun</button>' +
      '</form>',
      null, false
    );
    document.getElementById('userForm').onsubmit = async function (e) {
      e.preventDefault();
      var r = await ApiClient.call('saveUser', {
        id_user: d.id_user,
        username_nisn: document.getElementById('ufUname').value.trim(),
        nama_lengkap: document.getElementById('ufNama').value.trim(),
        peran: document.getElementById('ufPeran').value,
        kelas_rombel: document.getElementById('ufKelas').value.trim(),
        status_aktif: d.status_aktif
      });
      if (!r.success) { toast(r.message, 'err'); return; }
      closeModal(); toast(r.message);
      if (r.data.oneTimeTempPassword) {
        showOneTimeSlipsModal([{ username_nisn: r.data.user.username_nisn, nama_lengkap: r.data.user.nama_lengkap, kelas_rombel: r.data.user.kelas_rombel, oneTimeTempPassword: r.data.oneTimeTempPassword }], 'Sandi Sementara Akun Baru');
      }
      await refreshBoot(true); renderRoutePage();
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

    document.getElementById('akPeriodForm').onsubmit = async function (e) {
      e.preventDefault();
      var r = await ApiClient.call('saveBrandingSettings', { settings: { tahun_ajaran_aktif: document.getElementById('akTa').value, semester_aktif: document.getElementById('akSem').value } });
      if (r.success) { toast('Periode akademik diperbarui.'); await refreshBoot(true); renderRoutePage(); }
    };
    document.getElementById('btnAddRombel').onclick = function () {
      openModal('Tambah Kelas / Rombel', '<form id="rmbForm"><div class="field"><label>Nama Rombel (mis. 6C)</label><input class="input" id="rmbNama" required></div><button class="btn btn-primary" type="submit" style="width:100%">Simpan</button></form>', null, false);
      document.getElementById('rmbForm').onsubmit = async function (e) {
        e.preventDefault();
        var r = await ApiClient.call('saveAkademikRombel', { nama_rombel: document.getElementById('rmbNama').value, tahun_ajaran: s.tahun_ajaran_aktif, semester: s.semester_aktif, tingkat_kelas: '6' });
        if (r.success) { closeModal(); toast(r.message); await refreshBoot(true); renderRoutePage(); }
      };
    };
    body.querySelectorAll('[data-del-rmb]').forEach(function (b) {
      b.onclick = async function () {
        var r = await ApiClient.call('deleteAkademikRombel', { id_rombel: b.getAttribute('data-del-rmb') });
        if (r.success) { toast('Rombel dihapus.'); await refreshBoot(true); renderRoutePage(); }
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

    document.getElementById('defForm').onsubmit = async function (e) {
      e.preventDefault();
      var r = await ApiClient.call('saveBrandingSettings', {
        settings: {
          durasi_default_menit: document.getElementById('dfDur').value,
          acak_soal_default: document.getElementById('dfAcak').value,
          tampilkan_nilai_default: document.getElementById('dfNilai').value,
          mode_rahasia_default: document.getElementById('dfSvMode').value
        }
      });
      if (r.success) { toast('Pengaturan default disimpan.'); await refreshBoot(true); }
    };
  }

  function renderSetPengumuman(body) {
    var list = state.boot.allAnnouncements || [];
    body.innerHTML =
      '<div class="card mb-16"><div class="card-head"><h3>E. Notifikasi &amp; Pengumuman</h3><button class="btn btn-primary btn-sm" id="btnNewAnn">+ Buat Pengumuman / Pengingat</button></div>' +
      '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Judul</th><th>Jenis</th><th>Target</th><th>Isi Pesan</th><th>Aksi</th></tr></thead><tbody>' +
      list.map(function (a) {
        return '<tr><td><b>' + esc(a.judul) + '</b></td><td><span class="badge badge-info">' + esc(a.jenis) + '</span></td><td>' + esc(a.target_peran) + '</td><td>' + esc(a.isi_pesan) + '</td>' +
          '<td><button class="btn btn-danger btn-sm" data-del-ann="' + esc(a.id_notif) + '">Hapus</button></td></tr>';
      }).join('') +
      '</tbody></table></div></div>';

    document.getElementById('btnNewAnn').onclick = function () {
      openModal('Buat Pengumuman / Pengingat Survei',
        '<form id="annForm">' +
          '<div class="field"><label>Judul</label><input class="input" id="anJudul" required></div>' +
          '<div class="grid-2">' +
            '<div class="field"><label>Jenis</label><select class="select" id="anJenis"><option value="Pengumuman">Pengumuman</option><option value="Jadwal_Ujian">Jadwal Ujian</option><option value="Pengingat_Survei">Pengingat Survei</option></select></div>' +
            '<div class="field"><label>Target Peran</label><select class="select" id="anTarget"><option value="Semua">Semua Pengguna</option><option value="Siswa">Siswa</option><option value="Guru">Guru</option><option value="Proktor">Proktor</option></select></div>' +
          '</div>' +
          '<div class="field"><label>Isi Pesan</label><textarea class="textarea" id="anIsi" required></textarea></div>' +
          '<button class="btn btn-primary" type="submit" style="width:100%">Terbitkan</button>' +
        '</form>', null, false);
      document.getElementById('annForm').onsubmit = async function (e) {
        e.preventDefault();
        var r = await ApiClient.call('savePengumuman', {
          judul: document.getElementById('anJudul').value,
          jenis: document.getElementById('anJenis').value,
          target_peran: document.getElementById('anTarget').value,
          isi_pesan: document.getElementById('anIsi').value
        });
        if (r.success) { closeModal(); toast(r.message); await refreshBoot(true); renderRoutePage(); }
      };
    };

    body.querySelectorAll('[data-del-ann]').forEach(function (b) {
      b.onclick = async function () {
        var r = await ApiClient.call('deletePengumuman', { id_notif: b.getAttribute('data-del-ann') });
        if (r.success) { toast('Dihapus.'); await refreshBoot(true); renderRoutePage(); }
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
      b.onclick = async function () {
        toast('Membuat backup ke Google Drive...', 'info');
        var r = await ApiClient.call('createBackup', { cakupan: b.getAttribute('data-bkp') });
        if (r.success) { toast(r.message); await refreshBoot(true); renderRoutePage(); } else toast(r.message, 'err');
      };
    });
    body.querySelectorAll('[data-dl-bkp]').forEach(function (b) {
      b.onclick = async function () {
        var r = await ApiClient.call('downloadBackupData', { drive_file_id: b.getAttribute('data-dl-bkp') });
        if (r.success) ReportExporter.downloadJson(b.getAttribute('data-bkp-fn'), r.data);
      };
    });
    body.querySelectorAll('[data-rst-bkp]').forEach(function (b) {
      b.onclick = function () {
        openSecurityConfirmModal('Konfirmasi Pemulihan Data', 'PULIHKAN DATA', async function (pass, phrase) {
          var r = await ApiClient.call('restoreBackup', { drive_file_id: b.getAttribute('data-rst-bkp'), adminPassword: pass, confirmPhrase: phrase });
          if (r.success) { closeModal(); toast(r.message); await refreshBoot(false); } else toast(r.message, 'err');
        });
      };
    });
    body.querySelectorAll('[data-reset-mod]').forEach(function (b) {
      b.onclick = function () {
        openSecurityConfirmModal('Konfirmasi Reset Data ' + b.getAttribute('data-reset-mod'), 'HAPUS DATA', async function (pass, phrase) {
          var r = await ApiClient.call('resetModuleData', { target: b.getAttribute('data-reset-mod'), adminPassword: pass, confirmPhrase: phrase });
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
    document.getElementById('secConfForm').onsubmit = function (e) {
      e.preventDefault();
      onConfirm(document.getElementById('scPass').value, document.getElementById('scPhrase').value);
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

    var hRes = await ApiClient.call('getSystemHealth', {});
    if (hRes.success) {
      var h = hRes.data;
      document.getElementById('sysHealthArea').innerHTML =
        '<div class="grid-3 mb-16">' +
          '<div class="card"><b>Versi Aplikasi</b><div>v' + esc(h.version) + '</div></div>' +
          '<div class="card"><b>Database Sheets</b><div><span class="badge badge-ok">' + esc(h.services.sheets) + '</span></div></div>' +
          '<div class="card"><b>Drive &amp; CacheX</b><div><span class="badge badge-ok">' + esc(h.services.drive) + ' • ' + esc(h.services.cache) + '</span></div></div>' +
        '</div>' +
        '<p class="text-sm text-muted">Pembaruan: ' + esc(s.catatan_pembaruan || '') + '</p>';
    }

    async function runMig(dry) {
      var src = document.getElementById('migUrl').value.trim();
      if (!src) { toast('Masukkan URL/ID Spreadsheet sumber.', 'warn'); return; }
      var r = await ApiClient.call('runMigration', { sourceIdOrUrl: src, dryRun: dry });
      var out = document.getElementById('migResult');
      if (!r.success) { out.innerHTML = '<div class="badge badge-bad">' + esc(r.message) + '</div>'; return; }
      out.innerHTML = '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Sheet Target</th><th>Ditambah</th><th>Diperbarui</th><th>Dilewati</th></tr></thead><tbody>' +
        r.data.report.map(function (x) {
          return '<tr><td><b>' + esc(x.target) + '</b></td><td>' + x.inserted + '</td><td>' + x.updated + '</td><td>' + x.skipped + '</td></tr>';
        }).join('') + '</tbody></table></div>';
      toast(r.message);
      if (!dry) await refreshBoot(true);
    }

    document.getElementById('btnMigDry').onclick = function () { runMig(true); };
    document.getElementById('btnMigExec').onclick = function () { if (confirm('Jalankan migrasi data ke database aktif?')) runMig(false); };
  }

  // ============================================
  // HALAMAN PROFIL & GANTI SANDI MANDIRI
  // ============================================
  function renderProfilPage(c) {
    var u = state.boot.user;
    c.innerHTML =
      '<div class="grid-2">' +
        '<div class="card"><h3 class="mb-12">Profil Akun Anda</h3>' +
          '<p><b>Nama:</b> ' + esc(u.nama) + '</p>' +
          '<p><b>Username / NISN:</b> <code>' + esc(u.username) + '</code></p>' +
          '<p><b>Peran:</b> <span class="badge badge-info">' + esc(u.role) + '</span></p>' +
          (u.kelas_rombel ? '<p><b>Kelas:</b> ' + esc(u.kelas_rombel) + '</p>' : '') +
        '</div>' +
        '<div class="card"><h3 class="mb-12">Ubah Kata Sandi Mandiri</h3>' +
          '<form id="ownPassForm">' +
            renderPasswordField('opOld', 'Kata Sandi Saat Ini', 'Masukkan sandi saat ini', 'required') +
            renderPasswordField('opNew1', 'Kata Sandi Baru (min. 6 karakter)', 'Minimal 6 karakter', 'minlength="6" required') +
            renderPasswordField('opNew2', 'Ulangi Kata Sandi Baru', 'Ketik ulang kata sandi baru', 'minlength="6" required') +
            '<button class="btn btn-primary" type="submit">Perbarui Kata Sandi</button>' +
          '</form>' +
        '</div>' +
      '</div>';

    bindPasswordToggles(c);

    document.getElementById('ownPassForm').onsubmit = async function (e) {
      e.preventDefault();
      var p1 = document.getElementById('opNew1').value;
      var p2 = document.getElementById('opNew2').value;
      if (p1 !== p2) { toast('Konfirmasi sandi tidak cocok.', 'err'); return; }
      var r = await ApiClient.call('changeOwnPassword', { oldPassword: document.getElementById('opOld').value, newPassword: p1 });
      if (r.success) {
        if (r.data && r.data.token) ApiClient.setToken(r.data.token);
        toast(r.message);
        document.getElementById('ownPassForm').reset();
      } else toast(r.message, 'err');
    };
  }

  // Mulai Aplikasi
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
})();
