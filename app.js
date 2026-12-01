(() => {
  'use strict';

  const API_URL = 'https://script.google.com/macros/s/AKfycby7PPqKe6kH4ZIxtjfMlsHPPJBVq2JO4n3GkPetJAxJn-ZcEXy9NuBnYDT_6rhamcPC/exec';
  const STORAGE_TOKEN = 'cat2026_session_token';
  const STORAGE_USER = 'cat2026_user_cache';
  const STORAGE_EXAM = 'cat2026_active_exam_v1';
  const STORAGE_HIST = 'cat2026_history_cache';

  const state = {
    token: localStorage.getItem(STORAGE_TOKEN) || '',
    user: safeJsonParse(localStorage.getItem(STORAGE_USER), null),
    route: '/masuk',
    authMode: 'login',
    guideTab: 'ringkasan',
    historyList: safeJsonParse(sessionStorage.getItem(STORAGE_HIST), []),
    historyLoaded: Boolean(sessionStorage.getItem(STORAGE_HIST)),
    historyFetching: false,
    activeDetail: null,
    detailReviewFilter: 'ALL',
    exam: safeJsonParse(localStorage.getItem(STORAGE_EXAM), null),
    examTimerId: null,
    navSubFilter: 'ALL',
    mgrData: null,
    mgrFetching: false,
    mgrSearch: '',
    mgrFilter: 'ALL',
    mgrTab: 'peserta'
  };

  function safeJsonParse(str, fallback) {
    try { return str ? JSON.parse(str) : fallback; } catch { return fallback; }
  }

  function esc(val) {
    return String(val === undefined || val === null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(msg, type = 'info') {
    const box = document.getElementById('toast-container');
    if (!box) return;
    const el = document.createElement('div');
    el.className = 'toast ' + (type === 'ok' ? 'ok' : type === 'err' ? 'err' : '');
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => { el.remove(); }, type === 'err' ? 6500 : 3500);
  }

  function formatDateTime(iso) {
    if (!iso) return '-';
    try {
      return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit'
      }).format(new Date(iso));
    } catch { return iso; }
  }

  function formatClock(sec) {
    const s = Math.max(0, Math.floor(sec));
    const hh = String(Math.floor(s / 3600)).padStart(2, '0');
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }

  function formatDurationLabel(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m} mnt ${s} dtk`;
  }

  async function apiCall(action, payload = {}) {
    const body = Object.assign({ action }, payload);
    if (state.token && !body.token) body.token = state.token;

    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow'
    });
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      throw new Error('Respons server tidak valid.');
    }
  }

  function saveSession(token, user) {
    state.token = token;
    state.user = user;
    localStorage.setItem(STORAGE_TOKEN, token);
    localStorage.setItem(STORAGE_USER, JSON.stringify(user));
  }

  function clearSession() {
    stopExamTimer();
    state.token = '';
    state.user = null;
    state.exam = null;
    state.historyList = [];
    state.historyLoaded = false;
    state.mgrData = null;
    localStorage.removeItem(STORAGE_TOKEN);
    localStorage.removeItem(STORAGE_USER);
    localStorage.removeItem(STORAGE_EXAM);
    sessionStorage.removeItem(STORAGE_HIST);
  }

  function hasAccess() {
    return Boolean(state.user && (state.user.isManager || state.user.menuStatus === 'APPROVED'));
  }

  // ==========================================================================
  // HASH ROUTER (AMAN DI GITHUB PAGES & CLOUDFLARE PAGES)
  // ==========================================================================

  const ROUTE_TITLES = {
    '/masuk': 'Masuk Akun | CAT SKD CPNS 2026',
    '/daftar': 'Daftar Peserta | CAT SKD CPNS 2026',
    '/akses-menu': 'Aktivasi Akses Menu | CAT SKD CPNS 2026',
    '/beranda': 'Beranda | CAT SKD CPNS 2026',
    '/simulasi': 'Simulasi Ujian CAT | CAT SKD CPNS 2026',
    '/ruang-ujian': 'Sedang Ujian CAT (110 Soal) | CAT SKD CPNS 2026',
    '/panduan-materi': 'Panduan Materi & Trik 2026 | CAT SKD CPNS 2026',
    '/riwayat': 'Riwayat & Skor Ujian | CAT SKD CPNS 2026',
    '/hasil-ujian': 'Hasil & Pembahasan Ujian | CAT SKD CPNS 2026',
    '/akun': 'Pengaturan Akun | CAT SKD CPNS 2026',
    '/manajemen': 'Panel Manajemen & Monitoring | CAT SKD CPNS 2026'
  };

  function getRouteFromHash() {
    const h = window.location.hash.replace(/^#/, '').trim();
    if (h && h.startsWith('/')) return h;
    return '/beranda';
  }

  function navigate(path, replace = false) {
    let target = path || '/beranda';

    if (!state.token || !state.user) {
      if (target !== '/masuk' && target !== '/daftar') target = '/masuk';
    } else if (!hasAccess()) {
      target = '/akses-menu';
    } else if (state.exam && target !== '/ruang-ujian') {
      target = '/ruang-ujian';
    } else if (target === '/masuk' || target === '/daftar' || target === '/' || target === '/akses-menu') {
      target = '/beranda';
    } else if (target === '/manajemen' && !state.user.isManager) {
      target = '/beranda';
    }

    state.route = target;
    const baseTitle = ROUTE_TITLES[target] || 'CAT SKD CPNS 2026';
    document.title = baseTitle;

    const desiredHash = '#' + target;
    if (window.location.hash !== desiredHash) {
      if (replace) {
        try { window.history.replaceState(null, baseTitle, desiredHash); }
        catch { window.location.hash = desiredHash; }
      } else {
        window.location.hash = desiredHash;
      }
    }

    render();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  window.addEventListener('hashchange', () => {
    const r = getRouteFromHash();
    if (r !== state.route) navigate(r, true);
  });

  // ==========================================================================
  // SVG ILLUSTRATIONS & FIGURAL RENDERER
  // ==========================================================================

  function renderWorkstationSVG(compact = false) {
    const h = compact ? 150 : 210;
    return `
      <svg viewBox="0 0 420 220" width="420" height="${h}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Ilustrasi Komputer Ujian CAT">
        <defs>
          <linearGradient id="deskG" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.25"/>
            <stop offset="100%" stop-color="#818cf8" stop-opacity="0.25"/>
          </linearGradient>
          <linearGradient id="monG" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#1e293b"/>
            <stop offset="100%" stop-color="#0f172a"/>
          </linearGradient>
          <linearGradient id="scrG" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#eff6ff"/>
            <stop offset="100%" stop-color="#dbeafe"/>
          </linearGradient>
        </defs>
        <ellipse cx="210" cy="198" rx="168" ry="15" fill="url(#deskG)"/>
        <rect x="76" y="20" width="248" height="148" rx="14" fill="#334155"/>
        <rect x="72" y="16" width="248" height="148" rx="14" fill="url(#monG)" stroke="#64748b" stroke-width="2"/>
        <rect x="84" y="28" width="224" height="122" rx="8" fill="url(#scrG)"/>
        <rect x="84" y="28" width="224" height="22" rx="6" fill="#1e3a8a"/>
        <circle cx="96" cy="39" r="3.5" fill="#38bdf8"/>
        <rect x="106" y="36" width="68" height="6" rx="3" fill="#93c5fd"/>
        <rect x="252" y="34" width="46" height="10" rx="5" fill="#10b981"/>
        <rect x="94" y="60" width="132" height="8" rx="4" fill="#1e293b" opacity="0.8"/>
        <rect x="94" y="74" width="110" height="6" rx="3" fill="#64748b" opacity="0.7"/>
        <rect x="94" y="90" width="124" height="12" rx="4" fill="#2563eb" opacity="0.2" stroke="#2563eb" stroke-width="1.2"/>
        <rect x="94" y="108" width="124" height="10" rx="4" fill="#ffffff" stroke="#cbd5e1"/>
        <rect x="94" y="124" width="124" height="10" rx="4" fill="#ffffff" stroke="#cbd5e1"/>
        <rect x="234" y="60" width="64" height="76" rx="6" fill="#ffffff" stroke="#cbd5e1"/>
        <rect x="241" y="68" width="12" height="12" rx="3" fill="#10b981"/>
        <rect x="258" y="68" width="12" height="12" rx="3" fill="#10b981"/>
        <rect x="275" y="68" width="12" height="12" rx="3" fill="#2563eb"/>
        <rect x="241" y="85" width="12" height="12" rx="3" fill="#f59e0b"/>
        <rect x="258" y="85" width="12" height="12" rx="3" fill="#10b981"/>
        <rect x="275" y="85" width="12" height="12" rx="3" fill="#e2e8f0"/>
        <rect x="241" y="102" width="12" height="12" rx="3" fill="#e2e8f0"/>
        <rect x="258" y="102" width="12" height="12" rx="3" fill="#e2e8f0"/>
        <rect x="275" y="102" width="12" height="12" rx="3" fill="#e2e8f0"/>
        <path d="M174 164h48l8 22h-64z" fill="#64748b"/>
        <rect x="148" y="184" width="100" height="8" rx="4" fill="#94a3b8"/>
        <g transform="translate(296, 108)">
          <rect x="0" y="0" width="96" height="58" rx="12" fill="#0f172a" stroke="#38bdf8" stroke-width="2"/>
          <circle cx="22" cy="29" r="12" fill="#10b981"/>
          <path d="M17 29l3.5 3.5 7-7" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
          <text x="41" y="25" fill="#94a3b8" font-size="9" font-weight="700">CAT 2026</text>
          <text x="41" y="40" fill="#ffffff" font-size="13" font-weight="800">110 SOAL</text>
        </g>
        <g transform="translate(20, 44)">
          <rect x="0" y="0" width="74" height="44" rx="10" fill="#2563eb" stroke="#93c5fd" stroke-width="1.5"/>
          <text x="37" y="19" text-anchor="middle" fill="#dbeafe" font-size="8.5" font-weight="700">DURASI</text>
          <text x="37" y="35" text-anchor="middle" fill="#ffffff" font-size="12" font-weight="800">100 MNT</text>
        </g>
      </svg>`;
  }

  let patCounter = 0;
  function renderFiguralCellSVG(cell, size = 76) {
    if (!cell) return '<div class="fig-cell question-mark">?</div>';
    const uid = 'p' + (++patCounter);
    const fillAttr =
      cell.fill === 'solid' ? '#1e3a8a'
      : cell.fill === 'striped' ? `url(#${uid})`
      : '#ffffff';

    let shapeSvg = '';
    switch (cell.shape) {
      case 'triangle':
        shapeSvg = `<polygon points="50,18 80,74 20,74" fill="${fillAttr}" stroke="#0f172a" stroke-width="3.5" stroke-linejoin="round"/>`;
        break;
      case 'square':
        shapeSvg = `<rect x="22" y="22" width="56" height="56" rx="4" fill="${fillAttr}" stroke="#0f172a" stroke-width="3.5"/>`;
        break;
      case 'circle':
        shapeSvg = `<circle cx="50" cy="50" r="28" fill="${fillAttr}" stroke="#0f172a" stroke-width="3.5"/>`;
        break;
      case 'diamond':
        shapeSvg = `<polygon points="50,16 82,50 50,84 18,50" fill="${fillAttr}" stroke="#0f172a" stroke-width="3.5" stroke-linejoin="round"/>`;
        break;
      case 'pentagon':
        shapeSvg = `<polygon points="50,16 82,40 70,78 30,78 18,40" fill="${fillAttr}" stroke="#0f172a" stroke-width="3.5" stroke-linejoin="round"/>`;
        break;
      default:
        shapeSvg = `<polygon points="50,15 80,47 62,47 62,82 38,82 38,47 20,47" fill="${fillAttr}" stroke="#0f172a" stroke-width="3.2" stroke-linejoin="round"/>`;
        break;
    }

    const notch = `<circle cx="50" cy="11" r="3.2" fill="#ef4444"/>`;
    const dotsCount = Number(cell.dots || 1);
    const dotXs = dotsCount === 1 ? [50] : dotsCount === 2 ? [38, 62] : [30, 50, 70];
    const dotsSvg = dotXs.map(x => `<circle cx="${x}" cy="92" r="4" fill="#0f172a"/>`).join('');

    return `
      <div class="fig-cell">
        <svg viewBox="0 0 100 100" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <pattern id="${uid}" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="8" height="8" fill="#ffffff"/>
              <line x1="0" y1="0" x2="0" y2="8" stroke="#1e3a8a" stroke-width="3.5"/>
            </pattern>
          </defs>
          <g transform="rotate(${Number(cell.rot || 0)} 50 50)">
            ${shapeSvg}
            ${notch}
          </g>
          ${dotsSvg}
        </svg>
      </div>`;
  }

  function renderVisualStage(visual) {
    if (!visual) return '';
    if (visual.kind === 'matrix3x3' && Array.isArray(visual.cells)) {
      return `<div class="visual-stage"><div class="matrix-grid">${visual.cells.map(c => renderFiguralCellSVG(c, 74)).join('')}</div></div>`;
    }
    if (visual.kind === 'analogy') {
      return `
        <div class="visual-stage">
          <div class="analogy-row">
            ${renderFiguralCellSVG(visual.pairA[0], 74)}
            <span class="fig-symbol">→</span>
            ${renderFiguralCellSVG(visual.pairA[1], 74)}
            <span class="fig-symbol" style="margin:0 8px;">::</span>
            ${renderFiguralCellSVG(visual.pairBStart, 74)}
            <span class="fig-symbol">→</span>
            ${renderFiguralCellSVG(null, 74)}
          </div>
        </div>`;
    }
    if (visual.kind === 'serial' && Array.isArray(visual.frames)) {
      return `
        <div class="visual-stage">
          <div class="serial-row">
            ${visual.frames.map(f => renderFiguralCellSVG(f, 70) + '<span class="fig-symbol">→</span>').join('')}
            ${renderFiguralCellSVG(null, 70)}
          </div>
        </div>`;
    }
    return '';
  }

  // ==========================================================================
  // RENDER ROOT & SHELL
  // ==========================================================================

  function render() {
    const app = document.getElementById('app');
    if (!app) return;

    if (!state.token || !state.user) {
      app.innerHTML = renderAuthView();
      bindAuthEvents();
      return;
    }

    if (state.route === '/ruang-ujian' && state.exam) {
      app.innerHTML = renderExamRoom();
      bindExamEvents();
      startExamTimer();
      return;
    }

    stopExamTimer();

    if (!hasAccess()) {
      app.innerHTML = renderTopbar(true) + `<main class="page-container">${renderLockedView()}</main>`;
      bindTopbarEvents();
      bindLockedEvents();
      return;
    }

    let bodyHtml = '';
    switch (state.route) {
      case '/beranda':        bodyHtml = renderDashboard(); break;
      case '/simulasi':       bodyHtml = renderSimulasiBriefing(); break;
      case '/panduan-materi': bodyHtml = renderPanduanMateri(); break;
      case '/riwayat':        bodyHtml = renderHistoryView(); break;
      case '/hasil-ujian':    bodyHtml = renderDetailResultView(); break;
      case '/akun':           bodyHtml = renderAccountView(); break;
      case '/manajemen':      bodyHtml = renderManagerView(); break;
      default:                bodyHtml = renderDashboard(); break;
    }

    app.innerHTML = renderTopbar(false) + `<main class="page-container">${bodyHtml}</main>`;
    bindTopbarEvents();
    bindActivePageEvents();
  }

  function renderTopbar(isLocked) {
    const navItems = isLocked ? [] : [
      { path: '/beranda', label: 'Beranda' },
      { path: '/simulasi', label: 'Simulasi CAT' },
      { path: '/panduan-materi', label: 'Panduan & Trik' },
      { path: '/riwayat', label: 'Riwayat Skor' },
      { path: '/akun', label: 'Akun' }
    ];
    if (!isLocked && state.user && state.user.isManager) {
      navItems.push({ path: '/manajemen', label: 'Panel Monitoring' });
    }

    return `
      <header class="topbar">
        <div class="topbar-inner">
          <div class="brand" id="brand-home">
            <img src="./favicon.svg" alt="Logo CAT 2026" />
            <span>CAT SKD CPNS 2026</span>
          </div>
          <nav class="nav-links">
            ${navItems.map(item => `
              <button class="nav-btn ${state.route === item.path ? 'active' : ''}" data-nav="${item.path}">
                ${item.label}
              </button>`).join('')}
          </nav>
          <div class="user-pill">
            <span class="user-name">${esc(state.user.fullName)}</span>
            <button id="btn-logout" class="btn btn-outline btn-sm">Keluar</button>
          </div>
        </div>
      </header>`;
  }

  function bindTopbarEvents() {
    document.getElementById('brand-home')?.addEventListener('click', () => navigate(hasAccess() ? '/beranda' : '/akses-menu'));
    document.querySelectorAll('[data-nav]').forEach(btn => {
      btn.addEventListener('click', () => navigate(btn.getAttribute('data-nav')));
    });
    document.getElementById('btn-logout')?.addEventListener('click', async () => {
      const oldToken = state.token;
      clearSession();
      toast('Berhasil keluar dari akun.', 'ok');
      navigate('/masuk', true);
      try { await apiCall('logout', { token: oldToken }); } catch {}
    });
  }

  // ==========================================================================
  // VIEW: LOGIN & DAFTAR
  // ==========================================================================

  function renderAuthView() {
    const isRegister = state.route === '/daftar' || state.authMode === 'register';
    return `
      <div class="auth-wrapper">
        <section class="auth-hero">
          <div class="auth-hero-badge">Standar Resmi KepmenPANRB No. 674 Tahun 2026</div>
          <h1>Simulasi CAT SKD CPNS 2026</h1>
          <p>Sistem latihan berbasis komputer dengan acak soal dinamis per peserta, nilai ambang batas resmi, panduan belajar cepat, dan rekam jejak skor otomatis.</p>
          <div class="hero-illus-wrap">${renderWorkstationSVG(false)}</div>
          <div class="hero-stats">
            <div class="hero-stat"><strong>110</strong><span>Butir Soal SKD</span></div>
            <div class="hero-stat"><strong>100 Mnt</strong><span>Durasi Resmi</span></div>
            <div class="hero-stat"><strong>311</strong><span>Passing Grade</span></div>
          </div>
        </section>

        <section class="auth-card">
          <div class="auth-tabs">
            <button type="button" class="auth-tab ${!isRegister ? 'active' : ''}" id="tab-login">Masuk</button>
            <button type="button" class="auth-tab ${isRegister ? 'active' : ''}" id="tab-register">Daftar Akun</button>
          </div>

          ${!isRegister ? `
            <form id="form-login" autocomplete="on">
              <div class="form-group">
                <label for="login-username">Username</label>
                <input id="login-username" name="username" class="input-control" type="text" placeholder="Masukkan username" required minlength="3" />
              </div>
              <div class="form-group">
                <label for="login-password">Kata Sandi</label>
                <input id="login-password" name="password" class="input-control" type="password" placeholder="Masukkan kata sandi" required minlength="6" />
              </div>
              <button type="submit" id="btn-submit-login" class="btn btn-primary btn-block">Masuk ke Aplikasi</button>
            </form>
          ` : `
            <form id="form-register" autocomplete="off">
              <div class="form-group">
                <label for="reg-fullname">Nama Lengkap</label>
                <input id="reg-fullname" name="fullName" class="input-control" type="text" placeholder="Nama lengkap peserta" required minlength="3" maxlength="80" />
              </div>
              <div class="form-group">
                <label for="reg-username">Username</label>
                <input id="reg-username" name="username" class="input-control" type="text" placeholder="Contoh: budi.santoso" required pattern="[a-zA-Z0-9._]{4,30}" />
                <div class="input-hint">4–30 karakter (huruf, angka, titik, atau garis bawah).</div>
              </div>
              <div class="form-group">
                <label for="reg-password">Kata Sandi</label>
                <input id="reg-password" name="password" class="input-control" type="password" placeholder="Minimal 6 karakter" required minlength="6" maxlength="64" />
              </div>
              <div class="form-group">
                <label for="reg-password2">Ulangi Kata Sandi</label>
                <input id="reg-password2" name="password2" class="input-control" type="password" placeholder="Ketik ulang kata sandi" required minlength="6" maxlength="64" />
              </div>
              <button type="submit" id="btn-submit-reg" class="btn btn-success btn-block">Daftar Sekarang</button>
            </form>
          `}
        </section>
      </div>`;
  }

  function bindAuthEvents() {
    document.getElementById('tab-login')?.addEventListener('click', () => {
      state.authMode = 'login';
      navigate('/masuk');
    });
    document.getElementById('tab-register')?.addEventListener('click', () => {
      state.authMode = 'register';
      navigate('/daftar');
    });

    document.getElementById('form-login')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('btn-submit-login');
      const username = document.getElementById('login-username').value.trim();
      const password = document.getElementById('login-password').value;

      btn.disabled = true;
      btn.textContent = 'Memverifikasi...';
      try {
        const res = await apiCall('login', { username, password });
        if (!res.ok) throw new Error(res.error || 'Gagal masuk.');
        saveSession(res.token, res.user);
        toast('Berhasil masuk.', 'ok');
        navigate(hasAccess() ? '/beranda' : '/akses-menu', true);
      } catch (err) {
        toast(err.message, 'err');
        btn.disabled = false;
        btn.textContent = 'Masuk ke Aplikasi';
      }
    });

    document.getElementById('form-register')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('btn-submit-reg');
      const fullName = document.getElementById('reg-fullname').value.trim();
      const username = document.getElementById('reg-username').value.trim().toLowerCase();
      const password = document.getElementById('reg-password').value;
      const password2 = document.getElementById('reg-password2').value;

      if (password !== password2) {
        toast('Konfirmasi kata sandi tidak sama.', 'err');
        return;
      }

      btn.disabled = true;
      btn.textContent = 'Mendaftarkan...';
      try {
        const res = await apiCall('register', { fullName, username, password });
        if (!res.ok) throw new Error(res.error || 'Pendaftaran gagal.');
        toast(res.message || 'Pendaftaran berhasil. Silakan masuk.', 'ok');
        state.authMode = 'login';
        navigate('/masuk', true);
      } catch (err) {
        toast(err.message, 'err');
        btn.disabled = false;
        btn.textContent = 'Daftar Sekarang';
      }
    });
  }

  // ==========================================================================
  // VIEW: AKSES MENU TERKUNCI (TANPA MENYEBUT ADMIN)
  // ==========================================================================

  function renderLockedView() {
    const isRequested = state.user.menuStatus === 'REQUESTED';
    return `
      <section class="card-3d locked-box">
        <div class="locked-icon">
          <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="${isRequested ? '#d97706' : '#1d4ed8'}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="11" width="18" height="11" rx="2"/>
            <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
          </svg>
        </div>
        <h2>${isRequested ? 'Pengajuan Buka Menu Terkirim' : 'Menu Belum Terbuka'}</h2>
        <p>
          ${isRequested
            ? 'Pengajuan aktivasi menu Anda sudah tercatat dan sedang dalam proses verifikasi. Silakan tekan tombol di bawah secara berkala untuk memeriksa pembaruan status.'
            : 'Akun Anda berhasil terdaftar. Untuk mulai menggunakan simulasi ujian, panduan materi, dan riwayat skor, silakan ajukan buka menu terlebih dahulu.'}
        </p>
        <div style="display:flex; gap:12px; justify-content:center; flex-wrap:wrap;">
          ${!isRequested
            ? `<button id="btn-req-access" class="btn btn-primary">Ajukan Buka Menu</button>`
            : `<button id="btn-check-access" class="btn btn-success">Periksa Status Akses</button>`}
        </div>
      </section>`;
  }

  function bindLockedEvents() {
    document.getElementById('btn-req-access')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Mengirim pengajuan...';
      try {
        const res = await apiCall('requestMenuAccess');
        if (!res.ok) throw new Error(res.error || 'Gagal mengajukan buka menu.');
        saveSession(state.token, res.user);
        toast(res.message || 'Pengajuan berhasil dikirim.', 'ok');
        navigate(hasAccess() ? '/beranda' : '/akses-menu', true);
      } catch (err) {
        toast(err.message, 'err');
        btn.disabled = false;
        btn.textContent = 'Ajukan Buka Menu';
      }
    });

    document.getElementById('btn-check-access')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Memeriksa...';
      try {
        const res = await apiCall('validateSession');
        if (!res.ok) throw new Error('Sesi tidak valid.');
        saveSession(state.token, res.user);
        if (hasAccess()) {
          toast('Akses menu sudah terbuka!', 'ok');
          navigate('/beranda', true);
        } else {
          toast('Status masih dalam proses verifikasi.', 'info');
          btn.disabled = false;
          btn.textContent = 'Periksa Status Akses';
        }
      } catch (err) {
        toast(err.message, 'err');
        btn.disabled = false;
        btn.textContent = 'Periksa Status Akses';
      }
    });
  }

  // ==========================================================================
  // VIEW: BERANDA & BRIEFING
  // ==========================================================================

  function renderDashboard() {
    const h = state.historyList;
    const attempts = h.length;
    const best = attempts ? Math.max(...h.map(x => x.totalScore)) : 0;
    const passedCount = h.filter(x => x.passed).length;
    const latest = attempts ? h[0] : null;

    return `
      <section class="dash-hero">
        <div>
          <h1>Selamat Datang, ${esc(state.user.fullName)}</h1>
          <p>Latihan simulasi CAT SKD berbasis kisi-kisi terbaru KepmenPANRB Nomor 674 Tahun 2026. Setiap sesi menghasilkan paket 110 soal acak unik yang dinilai langsung oleh server.</p>
          <div class="dash-actions">
            <button class="btn btn-success" data-go="/simulasi">Mulai Simulasi CAT</button>
            <button class="btn btn-outline" data-go="/panduan-materi">Buka Panduan & Trik 2026</button>
            ${state.user.isManager ? `<button class="btn btn-warning" data-go="/manajemen">Buka Panel Monitoring</button>` : ''}
          </div>
        </div>
        <div>${renderWorkstationSVG(true)}</div>
      </section>

      <section class="grid-4" style="margin-bottom:24px;">
        <div class="stat-tile">
          <div class="label">Total Simulasi</div>
          <div class="val">${attempts}</div>
          <div class="sub">Riwayat tersimpan otomatis</div>
        </div>
        <div class="stat-tile" style="border-bottom-color:#059669;">
          <div class="label">Skor Tertinggi</div>
          <div class="val">${best} <span style="font-size:0.95rem;color:#64748b;">/ 550</span></div>
          <div class="sub">Passing Grade Umum: 311</div>
        </div>
        <div class="stat-tile" style="border-bottom-color:#0ea5e9;">
          <div class="label">Lulus Ambang Batas</div>
          <div class="val">${passedCount}</div>
          <div class="sub">TWK ≥65 · TIU ≥80 · TKP ≥166</div>
        </div>
        <div class="stat-tile" style="border-bottom-color:#d97706;">
          <div class="label">Skor Terakhir</div>
          <div class="val">${latest ? latest.totalScore : '-'}</div>
          <div class="sub">${latest ? (latest.passed ? 'Memenuhi PG' : 'Belum Memenuhi PG') : 'Belum ada tes'}</div>
        </div>
      </section>

      <section class="grid-3">
        <div class="card-soft">
          <span class="badge badge-blue">TWK · 30 Soal</span>
          <h3 style="margin:10px 0 6px;">Wawasan Kebangsaan</h3>
          <p style="font-size:0.9rem;color:#475569;">Empat Konsensus Kebangsaan, Nasionalisme, Integritas, Bela Negara, dan Bahasa Indonesia evaluatif. Ambang batas: <strong>65</strong>.</p>
        </div>
        <div class="card-soft">
          <span class="badge badge-amber">TIU · 35 Soal</span>
          <h3 style="margin:10px 0 6px;">Intelegensia Umum</h3>
          <p style="font-size:0.9rem;color:#475569;">Penalaran Induktif, Silogisme, Analitis, Deret, Perbandingan 2–3 Data, Soal Cerita, Analogi, Serial, dan Penalaran Matriks 3×3. Ambang batas: <strong>80</strong>.</p>
        </div>
        <div class="card-soft">
          <span class="badge badge-green">TKP · 45 Soal</span>
          <h3 style="margin:10px 0 6px;">Karakteristik Pribadi</h3>
          <p style="font-size:0.9rem;color:#475569;">Pelayanan Publik, Jejaring Kerja, Sosial Budaya, Adaptasi Perkembangan TIK, Profesionalisme, dan Anti Radikalisme. Ambang batas: <strong>166</strong>.</p>
        </div>
      </section>`;
  }

  function renderSimulasiBriefing() {
    return `
      <div class="grid-2" style="align-items:start;">
        <section class="card-3d">
          <span class="badge badge-blue">CAT BKN · Kisi-Kisi 2026</span>
          <h2 style="margin:12px 0 8px;">Persiapan Simulasi SKD 2026</h2>
          <p style="color:#475569;font-size:0.94rem;margin-bottom:18px;">
            Setiap kali memulai ujian, sistem secara otomatis membangkitkan kombinasi 110 soal acak beserta urutan opsi unik sesuai standar KepmenPANRB Nomor 674 Tahun 2026.
          </p>
          <div class="table-wrap" style="margin-bottom:20px;">
            <table class="data-table">
              <thead>
                <tr><th>Subtes</th><th>Soal</th><th>Penilaian</th><th>Passing Grade</th></tr>
              </thead>
              <tbody>
                <tr><td><strong>TWK</strong></td><td>30</td><td>Benar +5, Salah 0</td><td>65 / 150</td></tr>
                <tr><td><strong>TIU</strong></td><td>35</td><td>Benar +5, Salah 0</td><td>80 / 175</td></tr>
                <tr><td><strong>TKP</strong></td><td>45</td><td>Skala 1–5, Kosong 0</td><td>166 / 225</td></tr>
                <tr><td><strong>Total</strong></td><td><strong>110</strong></td><td><strong>Waktu 100 Menit</strong></td><td><strong>311 / 550</strong></td></tr>
              </tbody>
            </table>
          </div>
          <button id="btn-start-exam" class="btn btn-primary btn-block">Mulai Ujian CAT Sekarang</button>
        </section>

        <section class="card-soft">
          <div style="margin-bottom:16px;">${renderWorkstationSVG(true)}</div>
          <h3 style="margin-bottom:10px;">Tata Tertib Simulasi</h3>
          <ul class="materi-list">
            <li>Waktu hitung mundur berjalan 100 menit (6.000 detik) secara otomatis.</li>
            <li>Gunakan panel navigasi 110 nomor di kanan layar untuk berpindah antar subtes dengan cepat.</li>
            <li>Tandai <strong>Ragu-Ragu</strong> (kuning) pada soal yang ingin ditinjau ulang sebelum mengirim jawaban.</li>
            <li>Jika halaman dimuat ulang saat tes berlangsung, progres jawaban dan sisa waktu tetap aman.</li>
            <li>Skor akhir dan pembahasan lengkap langsung tersimpan di menu <strong>Riwayat Skor</strong>.</li>
          </ul>
        </section>
      </div>`;
  }

  // ==========================================================================
  // VIEW: RUANG UJIAN CAT (UPDATE DOM PARSIAL = 0 LAG)
  // ==========================================================================

  function renderExamRoom() {
    const ex = state.exam;
    const totalQ = ex.questions.length;
    const answeredCount = Object.keys(ex.answers).length;
    const remSec = getRemainingSeconds();

    return `
      <div class="cat-shell">
        <header class="cat-header">
          <div class="cat-header-inner">
            <div class="cat-meta">
              <strong style="font-size:1rem;">CAT SKD CPNS 2026</strong>
              <span class="cat-chip">Peserta: ${esc(state.user.fullName)}</span>
              <span class="cat-chip" style="color:#86efac;">Dijawab: <b id="exam-ans-cnt">${answeredCount}</b>/${totalQ}</span>
              <span class="cat-chip" style="color:#fca5a5;">Belum: <b id="exam-unans-cnt">${totalQ - answeredCount}</b></span>
            </div>
            <div class="cat-meta">
              <div id="cat-timer" class="cat-timer ${remSec <= 300 ? 'urgent' : ''}">${formatClock(remSec)}</div>
              <button id="btn-finish-exam" class="btn btn-danger btn-sm">Selesai Ujian</button>
            </div>
          </div>
        </header>

        <div class="cat-body">
          <section class="question-panel" id="exam-q-panel">${renderQuestionPanelInner()}</section>

          <aside class="nav-panel">
            <h3>Navigasi Soal (1–${totalQ})</h3>
            <div class="nav-subfilter">
              ${['ALL', 'TWK', 'TIU', 'TKP'].map(sf => `
                <button type="button" class="subf-btn ${state.navSubFilter === sf ? 'active' : ''}" data-subf="${sf}">
                  ${sf === 'ALL' ? 'Semua' : sf}
                </button>`).join('')}
            </div>
            <div class="num-grid" id="exam-num-grid">${renderNavGridInner()}</div>
            <div class="legend-row">
              <span><i class="leg-dot" style="background:#10b981;"></i>Dijawab</span>
              <span><i class="leg-dot" style="background:#f59e0b;"></i>Ragu-Ragu</span>
              <span><i class="leg-dot" style="background:#fff;border:1px solid #94a3b8;"></i>Belum</span>
            </div>
          </aside>
        </div>
      </div>`;
  }

  function renderQuestionPanelInner() {
    const ex = state.exam;
    const q = ex.questions[ex.currentIndex];
    const totalQ = ex.questions.length;
    const chosen = ex.answers[String(q.no)] || '';
    const isFlagged = Boolean(ex.flagged[String(q.no)]);
    const hasVisualOpts = q.options.some(o => Boolean(o.visual));

    return `
      <div class="question-head">
        <div class="question-num">Soal Nomor ${q.no} dari ${totalQ}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <span class="badge ${q.subtes === 'TWK' ? 'badge-blue' : q.subtes === 'TIU' ? 'badge-amber' : 'badge-green'}">${esc(q.subtes)}</span>
          <span class="badge badge-slate">${esc(q.submateri)}</span>
        </div>
      </div>
      <div class="question-content">
        <div class="question-text">${esc(q.text)}</div>
        ${renderVisualStage(q.visual)}
        <div class="${hasVisualOpts ? 'options-grid-visual' : 'options-list'}">
          ${q.options.map(o => `
            <button type="button" class="option-item ${hasVisualOpts ? 'visual-opt' : ''} ${chosen === o.key ? 'selected' : ''}" data-opt="${esc(o.key)}">
              <span class="opt-letter">${esc(o.key)}</span>
              ${o.visual ? renderFiguralCellSVG(o.visual, 72) : `<span class="opt-text">${esc(o.text)}</span>`}
            </button>`).join('')}
        </div>
      </div>
      <div class="question-footer">
        <button id="btn-prev-q" class="btn btn-outline" ${ex.currentIndex === 0 ? 'disabled' : ''}>← Sebelumnya</button>
        <button id="btn-flag-q" class="btn ${isFlagged ? 'btn-warning' : 'btn-outline'}">
          ${isFlagged ? '★ Ragu-Ragu (Aktif)' : '☆ Tandai Ragu-Ragu'}
        </button>
        <button id="btn-next-q" class="btn btn-primary">
          ${ex.currentIndex === totalQ - 1 ? 'Selesai & Kumpulkan' : 'Simpan & Lanjutkan →'}
        </button>
      </div>`;
  }

  function renderNavGridInner() {
    const ex = state.exam;
    const html = [];
    for (let i = 0; i < ex.questions.length; i++) {
      const item = ex.questions[i];
      if (state.navSubFilter !== 'ALL' && state.navSubFilter !== item.subtes) continue;
      const isAns = Boolean(ex.answers[String(item.no)]);
      const isFlg = Boolean(ex.flagged[String(item.no)]);
      const cls = ['num-btn', isFlg ? 'flagged' : (isAns ? 'answered' : ''), i === ex.currentIndex ? 'current' : ''].join(' ');
      html.push(`<button type="button" class="${cls}" data-jump="${i}">${item.no}</button>`);
    }
    return html.join('');
  }

  function refreshQuestionAndNav(prevIdx) {
    const panel = document.getElementById('exam-q-panel');
    if (panel) {
      panel.innerHTML = renderQuestionPanelInner();
      bindQuestionPanelEvents();
    }
    if (typeof prevIdx === 'number') {
      document.querySelector(`[data-jump="${prevIdx}"]`)?.classList.remove('current');
    }
    const currBtn = document.querySelector(`[data-jump="${state.exam.currentIndex}"]`);
    if (currBtn) {
      currBtn.classList.add('current');
      currBtn.scrollIntoView({ block: 'nearest' });
    }
  }

  function updateSingleNavButton(idx) {
    const ex = state.exam;
    const item = ex.questions[idx];
    const btn = document.querySelector(`[data-jump="${idx}"]`);
    if (btn && item) {
      const isAns = Boolean(ex.answers[String(item.no)]);
      const isFlg = Boolean(ex.flagged[String(item.no)]);
      btn.classList.toggle('flagged', isFlg);
      btn.classList.toggle('answered', !isFlg && isAns);
    }
    const ansCnt = Object.keys(ex.answers).length;
    const elA = document.getElementById('exam-ans-cnt');
    const elU = document.getElementById('exam-unans-cnt');
    if (elA) elA.textContent = ansCnt;
    if (elU) elU.textContent = ex.questions.length - ansCnt;
  }

  function bindQuestionPanelEvents() {
    const ex = state.exam;
    if (!ex) return;
    const q = ex.questions[ex.currentIndex];

    document.querySelectorAll('#exam-q-panel [data-opt]').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-opt');
        ex.answers[String(q.no)] = key;
        persistExam();
        document.querySelectorAll('#exam-q-panel [data-opt]').forEach(b => {
          b.classList.toggle('selected', b.getAttribute('data-opt') === key);
        });
        updateSingleNavButton(ex.currentIndex);
      });
    });

    document.getElementById('btn-prev-q')?.addEventListener('click', () => {
      if (ex.currentIndex > 0) {
        const old = ex.currentIndex;
        ex.currentIndex--;
        persistExam();
        refreshQuestionAndNav(old);
      }
    });

    document.getElementById('btn-flag-q')?.addEventListener('click', (e) => {
      const k = String(q.no);
      const isNowFlagged = !ex.flagged[k];
      if (isNowFlagged) ex.flagged[k] = true;
      else delete ex.flagged[k];
      persistExam();
      const b = e.currentTarget;
      b.className = 'btn ' + (isNowFlagged ? 'btn-warning' : 'btn-outline');
      b.textContent = isNowFlagged ? '★ Ragu-Ragu (Aktif)' : '☆ Tandai Ragu-Ragu';
      updateSingleNavButton(ex.currentIndex);
    });

    document.getElementById('btn-next-q')?.addEventListener('click', () => {
      if (ex.currentIndex < ex.questions.length - 1) {
        const old = ex.currentIndex;
        ex.currentIndex++;
        persistExam();
        refreshQuestionAndNav(old);
      } else {
        openFinishConfirmModal();
      }
    });
  }

  function bindExamEvents() {
    bindQuestionPanelEvents();

    document.querySelectorAll('[data-subf]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.navSubFilter = btn.getAttribute('data-subf');
        document.querySelectorAll('[data-subf]').forEach(b => b.classList.toggle('active', b === btn));
        const grid = document.getElementById('exam-num-grid');
        if (grid) grid.innerHTML = renderNavGridInner();
      });
    });

    // Event delegation untuk 110 tombol navigasi (1 listener saja, sangat cepat)
    document.getElementById('exam-num-grid')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-jump]');
      if (!btn) return;
      const old = state.exam.currentIndex;
      state.exam.currentIndex = Number(btn.getAttribute('data-jump'));
      persistExam();
      refreshQuestionAndNav(old);
    });

    document.getElementById('btn-finish-exam')?.addEventListener('click', openFinishConfirmModal);
  }

  function getRemainingSeconds() {
    if (!state.exam) return 0;
    const elapsed = Math.floor((Date.now() - state.exam.clientStartedMs) / 1000);
    return Math.max(0, state.exam.durationSec - elapsed);
  }

  function persistExam() {
    if (state.exam) localStorage.setItem(STORAGE_EXAM, JSON.stringify(state.exam));
    else localStorage.removeItem(STORAGE_EXAM);
  }

  function stopExamTimer() {
    if (state.examTimerId) {
      clearInterval(state.examTimerId);
      state.examTimerId = null;
    }
  }

  function startExamTimer() {
    stopExamTimer();
    state.examTimerId = setInterval(() => {
      if (!state.exam) { stopExamTimer(); return; }
      const rem = getRemainingSeconds();
      const el = document.getElementById('cat-timer');
      if (el) {
        el.textContent = formatClock(rem);
        el.classList.toggle('urgent', rem <= 300);
      }
      if (rem <= 0) {
        stopExamTimer();
        toast('Waktu habis. Jawaban dikirim otomatis.', 'info');
        executeSubmitExam();
      }
    }, 1000);
  }

  function openFinishConfirmModal() {
    const ex = state.exam;
    const answered = Object.keys(ex.answers).length;
    const total = ex.questions.length;
    const empty = total - answered;

    showModal(`
      <h2 style="margin-bottom:10px;">Konfirmasi Selesai Ujian</h2>
      <p style="color:#475569;margin-bottom:16px;">
        Anda telah menjawab <strong>${answered}</strong> dari <strong>${total}</strong> soal.
        ${empty > 0 ? `<span style="color:#dc2626;font-weight:700;">Masih terdapat ${empty} soal yang belum dijawab.</span>` : 'Seluruh soal sudah terjawab.'}
      </p>
      <p style="font-size:0.88rem;color:#64748b;margin-bottom:20px;">Setelah dikumpulkan, nilai akan dihitung di server dan disimpan ke riwayat pembelajaran Anda.</p>
      <div style="display:flex;gap:10px;justify-content:flex-end;">
        <button id="modal-cancel" class="btn btn-outline">Kembali ke Ujian</button>
        <button id="modal-confirm-submit" class="btn btn-danger">Ya, Kumpulkan Sekarang</button>
      </div>
    `);

    document.getElementById('modal-cancel')?.addEventListener('click', closeModal);
    document.getElementById('modal-confirm-submit')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Menilai jawaban...';
      await executeSubmitExam();
    });
  }

  async function executeSubmitExam() {
    if (!state.exam) return;
    stopExamTimer();
    const ex = state.exam;
    const usedSec = Math.max(1, Math.min(ex.durationSec, Math.floor((Date.now() - ex.clientStartedMs) / 1000)));

    try {
      const res = await apiCall('submitExam', {
        examId: ex.examId,
        answers: ex.answers,
        durationUsedSec: usedSec
      });
      if (!res.ok) throw new Error(res.error || 'Gagal mengumpulkan ujian.');

      state.exam = null;
      persistExam();
      closeModal();

      state.activeDetail = res.result;
      state.detailReviewFilter = 'ALL';
      state.historyLoaded = false;
      sessionStorage.removeItem(STORAGE_HIST);
      toast('Ujian selesai! Skor Anda telah terekam.', 'ok');
      navigate('/hasil-ujian', true);
    } catch (err) {
      closeModal();
      toast(err.message, 'err');
      startExamTimer();
    }
  }

  // ==========================================================================
  // VIEW: PANDUAN MATERI, RIWAYAT, DETAIL, AKUN, MONITORING
  // ==========================================================================

  function renderPanduanMateri() {
    const M = window.CAT_MATERI_2026;
    const tab = state.guideTab;
    let content = '';

    if (tab === 'ringkasan') {
      content = `
        <div class="card-3d" style="margin-bottom:20px;">
          <h3 style="margin-bottom:10px;">Struktur & Ambang Batas Resmi (${M.ringkasan.aturan})</h3>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Subtes</th><th>Jumlah</th><th>Sistem Skor</th><th>Maks</th><th>Passing Grade</th><th>Fokus Utama 2026</th></tr></thead>
              <tbody>
                ${M.ringkasan.struktur.map(r => `
                  <tr>
                    <td><strong>${r.subtes}</strong></td><td>${r.jumlah}</td><td>${r.skorBenar}</td><td>${r.maks}</td>
                    <td><span class="badge badge-blue">${r.pg}</span></td><td>${r.fokus}</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
        <div class="card-soft">
          <h3 style="margin-bottom:12px;">6 Perubahan Utama Kisi-Kisi 2026 vs Sebelumnya</h3>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Subtes</th><th>Kisi-Kisi Sebelumnya</th><th>Kisi-Kisi 2026</th><th>Implikasi Belajar</th></tr></thead>
              <tbody>
                ${M.ringkasan.perubahan.map(p => `
                  <tr>
                    <td><span class="badge badge-amber">${p.subtes}</span></td>
                    <td style="color:#64748b;">${p.lama}</td><td><strong>${p.baru}</strong></td><td>${p.catatan}</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>`;
    } else if (tab === 'twk' || tab === 'tiu' || tab === 'tkp') {
      content = M[tab].map(it => `
        <article class="card-soft" style="margin-bottom:16px;">
          <h3 style="color:#1e3a8a;margin-bottom:6px;">${esc(it.judul)}</h3>
          <p style="font-size:0.93rem;color:#334155;">${esc(it.inti)}</p>
          <ul class="materi-list">${it.poin.map(p => `<li>${esc(p)}</li>`).join('')}</ul>
          <div class="trick-box"><strong>${esc(it.trik)}</strong></div>
        </article>`).join('');
    } else if (tab === 'waktu') {
      content = `
        <div class="card-3d">
          <h3 style="margin-bottom:12px;">Strategi Pembagian 100 Menit Agar Tidak Kehabisan Waktu</h3>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Alokasi Waktu</th><th>Urutan Pengerjaan</th><th>Target Kecepatan</th><th>Alasan Taktis</th></tr></thead>
              <tbody>
                ${M.strategiWaktu.map(w => `
                  <tr>
                    <td><strong>${w.tahap}</strong></td><td><span class="badge badge-blue">${w.subtes}</span></td>
                    <td>${w.target}</td><td>${w.alasan}</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>`;
    }

    return `
      <div class="section-head">
        <h2>Panduan Materi & Trik Cepat Paham 2026</h2>
        <button class="btn btn-primary btn-sm" data-go="/simulasi">Uji Kemampuan di Simulasi</button>
      </div>
      <div class="guide-tabs">
        <button class="guide-tab ${tab === 'ringkasan' ? 'active' : ''}" data-gtab="ringkasan">Peta Perubahan 2026</button>
        <button class="guide-tab ${tab === 'twk' ? 'active' : ''}" data-gtab="twk">Materi & Trik TWK</button>
        <button class="guide-tab ${tab === 'tiu' ? 'active' : ''}" data-gtab="tiu">Materi & Trik TIU</button>
        <button class="guide-tab ${tab === 'tkp' ? 'active' : ''}" data-gtab="tkp">Rumus Poin 5 TKP</button>
        <button class="guide-tab ${tab === 'waktu' ? 'active' : ''}" data-gtab="waktu">Strategi 100 Menit</button>
      </div>
      ${content}`;
  }

  function renderHistoryView() {
    const list = state.historyList;
    return `
      <div class="section-head">
        <h2>Riwayat Hasil Simulasi</h2>
        <div style="display:flex;gap:10px;">
          <button id="btn-refresh-history" class="btn btn-outline btn-sm">Segarkan</button>
          <button class="btn btn-primary btn-sm" data-go="/simulasi">Ulangi Tes Baru</button>
        </div>
      </div>

      <section class="card-3d">
        ${!state.historyLoaded
          ? `<p style="text-align:center;padding:30px;color:#64748b;">Memuat riwayat skor...</p>`
          : list.length === 0
            ? `<div style="text-align:center;padding:36px 16px;">
                <p style="color:#64748b;margin-bottom:16px;">Belum ada riwayat simulasi tersimpan.</p>
                <button class="btn btn-primary" data-go="/simulasi">Mulai Simulasi Pertama</button>
               </div>`
            : `<div class="table-wrap">
                <table class="data-table">
                  <thead>
                    <tr><th>Tanggal</th><th>TWK (PG 65)</th><th>TIU (PG 80)</th><th>TKP (PG 166)</th><th>Total</th><th>Status</th><th>Durasi</th><th>Aksi</th></tr>
                  </thead>
                  <tbody>
                    ${list.map(item => `
                      <tr>
                        <td>${formatDateTime(item.createdAt)}</td>
                        <td><span class="badge ${item.twkScore >= 65 ? 'badge-green' : 'badge-red'}">${item.twkScore}</span></td>
                        <td><span class="badge ${item.tiuScore >= 80 ? 'badge-green' : 'badge-red'}">${item.tiuScore}</span></td>
                        <td><span class="badge ${item.tkpScore >= 166 ? 'badge-green' : 'badge-red'}">${item.tkpScore}</span></td>
                        <td><strong>${item.totalScore}</strong> / 550</td>
                        <td><span class="badge ${item.passed ? 'badge-green' : 'badge-red'}">${item.passed ? 'LULUS PG' : 'BELUM LULUS'}</span></td>
                        <td>${formatDurationLabel(item.durationSec)}</td>
                        <td><button class="btn btn-outline btn-sm" data-open-detail="${esc(item.historyId)}">Lihat Pembahasan</button></td>
                      </tr>`).join('')}
                  </tbody>
                </table>
               </div>`}
      </section>`;
  }

  function renderDetailResultView() {
    const d = state.activeDetail;
    if (!d) {
      return `
        <div class="card-soft" style="text-align:center;padding:40px;">
          <p style="color:#64748b;margin-bottom:16px;">Pilih salah satu riwayat ujian untuk melihat rincian skor dan pembahasan.</p>
          <button class="btn btn-primary" data-go="/riwayat">Ke Daftar Riwayat</button>
        </div>`;
    }

    const pg = d.passingGrade || { TWK: 65, TIU: 80, TKP: 166 };
    const f = state.detailReviewFilter;
    const filtered = (d.review || []).filter(r => {
      if (f === 'ALL') return true;
      if (f === 'WRONG') return r.subtes === 'TKP' ? r.earned < 5 : r.earned === 0;
      return r.subtes === f;
    });

    return `
      <div class="section-head">
        <div>
          <h2>Hasil & Pembahasan Simulasi</h2>
          <p style="font-size:0.86rem;color:#64748b;">
            ${d.fullName ? `Peserta: <strong>${esc(d.fullName)}</strong> · ` : ''}
            ${formatDateTime(d.createdAt)} · Durasi ${formatDurationLabel(d.durationSec)}
          </p>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button class="btn btn-outline btn-sm" data-go="/riwayat">← Riwayat</button>
          <button class="btn btn-primary btn-sm" data-go="/simulasi">Ulangi Simulasi Baru</button>
        </div>
      </div>

      <section class="grid-4" style="margin-bottom:22px;">
        <div class="stat-tile" style="border-bottom-color:${d.twkScore >= pg.TWK ? '#059669' : '#dc2626'};">
          <div class="label">Skor TWK</div>
          <div class="val">${d.twkScore} <span style="font-size:0.9rem;color:#64748b;">/ 150</span></div>
          <div class="sub">Ambang batas: ${pg.TWK} (${d.twkScore >= pg.TWK ? 'Lulus' : 'Kurang'})</div>
        </div>
        <div class="stat-tile" style="border-bottom-color:${d.tiuScore >= pg.TIU ? '#059669' : '#dc2626'};">
          <div class="label">Skor TIU</div>
          <div class="val">${d.tiuScore} <span style="font-size:0.9rem;color:#64748b;">/ 175</span></div>
          <div class="sub">Ambang batas: ${pg.TIU} (${d.tiuScore >= pg.TIU ? 'Lulus' : 'Kurang'})</div>
        </div>
        <div class="stat-tile" style="border-bottom-color:${d.tkpScore >= pg.TKP ? '#059669' : '#dc2626'};">
          <div class="label">Skor TKP</div>
          <div class="val">${d.tkpScore} <span style="font-size:0.9rem;color:#64748b;">/ 225</span></div>
          <div class="sub">Ambang batas: ${pg.TKP} (${d.tkpScore >= pg.TKP ? 'Lulus' : 'Kurang'})</div>
        </div>
        <div class="stat-tile" style="border-bottom-color:${d.passed ? '#059669' : '#dc2626'};">
          <div class="label">Total Skor</div>
          <div class="val">${d.totalScore} <span style="font-size:0.9rem;color:#64748b;">/ 550</span></div>
          <div class="sub"><span class="badge ${d.passed ? 'badge-green' : 'badge-red'}">${d.passed ? 'MEMENUHI AMBANG BATAS' : 'BELUM MEMENUHI PG'}</span></div>
        </div>
      </section>

      <div class="guide-tabs">
        ${[['ALL', 'Semua (110)'], ['WRONG', 'Perlu Evaluasi'], ['TWK', 'TWK'], ['TIU', 'TIU'], ['TKP', 'TKP']].map(([k, lbl]) => `
          <button class="guide-tab ${f === k ? 'active' : ''}" data-rfilter="${k}">${lbl}</button>`).join('')}
      </div>

      <div>
        ${filtered.map(r => {
          const cardCls = r.subtes === 'TKP' ? 'is-tkp' : (r.earned > 0 ? 'is-correct' : 'is-wrong');
          return `
            <article class="review-card ${cardCls}">
              <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
                <div><strong>No. ${r.no}</strong> <span class="badge badge-slate" style="margin-left:6px;">${esc(r.subtes)} · ${esc(r.submateri)}</span></div>
                <div>
                  <span class="badge ${r.earned > 0 ? 'badge-green' : 'badge-red'}">Skor: +${r.earned}</span>
                  <span class="badge badge-blue">Jawaban Anda: ${esc(r.chosen)}</span>
                  <span class="badge badge-green">${r.subtes === 'TKP' ? 'Poin 5' : 'Kunci'}: ${esc(r.correctKey)}</span>
                </div>
              </div>
              <div style="white-space:pre-line;margin-bottom:10px;font-size:0.95rem;">${esc(r.text)}</div>
              ${renderVisualStage(r.visual)}
              <div style="display:grid;gap:6px;font-size:0.88rem;margin-top:8px;">
<div style="display:grid;gap:6px;font-size:0.88rem;margin-top:8px;">
                ${(r.options || []).map(o => {
                  const isK = o.key === r.correctKey;
                  const isC = o.key === r.chosen;
                  return `
                    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:7px 10px;border-radius:8px;background:${isK ? '#ecfdf5' : isC ? '#eff6ff' : '#f8fafc'};border:1px solid ${isK ? '#6ee7b7' : isC ? '#93c5fd' : '#e2e8f0'};">
                      <strong>${esc(o.key)}.</strong>
                      ${o.visual ? renderFiguralCellSVG(o.visual, 56) : `<span>${esc(o.text)}</span>`}
                      ${r.subtes === 'TKP' ? `<span class="badge badge-slate">Bobot ${o.score}</span>` : ''}
                      ${isK ? `<span class="badge badge-green">Terbaik</span>` : ''}
                      ${isC ? `<span class="badge badge-blue">Pilihan Anda</span>` : ''}
                    </div>`;
                }).join('')}
              </div>
              <div class="explanation-box"><strong>Pembahasan:</strong> ${esc(r.explanation || '-')}</div>
            </article>`;
        }).join('')}
      </div>`;
  }

  function renderAccountView() {
    return `
      <div class="grid-2" style="align-items:start;">
        <section class="card-3d">
          <h2 style="margin-bottom:14px;">Informasi Akun</h2>
          <div style="display:grid;gap:12px;font-size:0.94rem;">
            <div><span style="color:#64748b;display:block;font-size:0.8rem;">Nama Lengkap</span><strong>${esc(state.user.fullName)}</strong></div>
            <div><span style="color:#64748b;display:block;font-size:0.8rem;">Username</span><strong>${esc(state.user.username)}</strong></div>
            <div><span style="color:#64748b;display:block;font-size:0.8rem;">Status Akses</span><span class="badge badge-green">Aktif</span></div>
          </div>
        </section>

        <section class="card-3d">
          <h2 style="margin-bottom:14px;">Ubah Kata Sandi</h2>
          <form id="form-change-pass">
            <div class="form-group"><label for="old-pass">Kata Sandi Lama</label><input id="old-pass" class="input-control" type="password" required minlength="6" /></div>
            <div class="form-group"><label for="new-pass">Kata Sandi Baru</label><input id="new-pass" class="input-control" type="password" required minlength="6" maxlength="64" /></div>
            <div class="form-group"><label for="new-pass2">Ulangi Kata Sandi Baru</label><input id="new-pass2" class="input-control" type="password" required minlength="6" maxlength="64" /></div>
            <button type="submit" id="btn-save-pass" class="btn btn-primary">Simpan Kata Sandi Baru</button>
          </form>
        </section>
      </div>`;
  }

  function renderManagerUserRows(users) {
    const q = state.mgrSearch.toLowerCase();
    const filtered = users.filter(u => {
      const matchTxt = u.fullName.toLowerCase().includes(q) || u.username.toLowerCase().includes(q);
      const matchStatus = state.mgrFilter === 'ALL' || u.menuStatus === state.mgrFilter;
      return matchTxt && matchStatus;
    });
    if (filtered.length === 0) {
      return `<tr><td colspan="5" style="text-align:center;color:#64748b;padding:24px;">Tidak ada peserta yang cocok.</td></tr>`;
    }
    return filtered.map(u => `
      <tr>
        <td><strong>${esc(u.fullName)}</strong><br/><span style="font-size:0.8rem;color:#64748b;">@${esc(u.username)}</span></td>
        <td>
          ${u.menuStatus === 'APPROVED' ? '<span class="badge badge-green">TERBUKA</span>'
            : u.menuStatus === 'REQUESTED' ? '<span class="badge badge-amber">MENGAJUKAN</span>'
            : '<span class="badge badge-slate">TERKUNCI</span>'}
        </td>
        <td>${u.attempts}x</td>
        <td><strong>${u.bestScore || '-'}</strong></td>
        <td>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${u.menuStatus !== 'APPROVED'
              ? `<button class="btn btn-success btn-sm" data-set-menu="${esc(u.userId)}" data-status="APPROVED">Buka Menu</button>`
              : `<button class="btn btn-outline btn-sm" data-set-menu="${esc(u.userId)}" data-status="LOCKED">Kunci</button>`}
            <button class="btn btn-warning btn-sm" data-reset-pw="${esc(u.userId)}" data-uname="${esc(u.fullName)}">Reset Password</button>
            <button class="btn btn-primary btn-sm" data-view-uhist="${esc(u.userId)}" data-uname="${esc(u.fullName)}">Riwayat</button>
          </div>
        </td>
      </tr>`).join('');
  }

  function renderManagerView() {
    if (!state.user.isManager) return '';
    const d = state.mgrData;
    if (!d) return `<div class="card-3d" style="text-align:center;padding:42px;color:#64748b;">Memuat data monitoring...</div>`;

    return `
      <div class="section-head">
        <div>
          <h2>Panel Monitoring & Pengelolaan Peserta</h2>
          <div style="margin-top:6px;">
            <span class="badge ${d.summary.hasGeminiKey ? 'badge-green' : 'badge-red'}">
              ${d.summary.hasGeminiKey ? 'Status AI: API Key Terpasang' : 'Status AI: API Key Belum Diatur'}
            </span>
          </div>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button id="btn-mgr-refresh" class="btn btn-outline btn-sm">Segarkan Data</button>
          <button id="btn-set-apikey" class="btn btn-warning btn-sm">Atur API Key AI</button>
          <button id="btn-gen-ai" class="btn btn-success btn-sm">Tambah Soal AI (${d.summary.extraAiBankCount})</button>
        </div>
      </div>
      <section class="grid-4" style="margin-bottom:22px;">
        <div class="stat-tile"><div class="label">Total Peserta</div><div class="val">${d.summary.totalUsers}</div></div>
        <div class="stat-tile" style="border-bottom-color:#d97706;"><div class="label">Pengajuan Buka Menu</div><div class="val">${d.summary.pendingRequests}</div></div>
        <div class="stat-tile" style="border-bottom-color:#059669;"><div class="label">Menu Terbuka</div><div class="val">${d.summary.approvedUsers}</div></div>
        <div class="stat-tile" style="border-bottom-color:#0ea5e9;"><div class="label">Total Ujian Selesai</div><div class="val">${d.summary.totalExams}</div></div>
      </section>

      <div class="guide-tabs">
        <button class="guide-tab ${state.mgrTab === 'peserta' ? 'active' : ''}" data-mtab="peserta">Kelola Peserta (${d.users.length})</button>
        <button class="guide-tab ${state.mgrTab === 'ujian' ? 'active' : ''}" data-mtab="ujian">Hasil Ujian Terbaru (${d.recentExams.length})</button>
      </div>

      ${state.mgrTab === 'peserta' ? `
        <section class="card-3d">
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px;">
            <input id="mgr-search-input" class="input-control" style="max-width:300px;" placeholder="Cari nama atau username..." value="${esc(state.mgrSearch)}" />
            <select id="mgr-status-filter" class="input-control" style="max-width:220px;">
              <option value="ALL" ${state.mgrFilter === 'ALL' ? 'selected' : ''}>Semua Status</option>
              <option value="REQUESTED" ${state.mgrFilter === 'REQUESTED' ? 'selected' : ''}>Mengajukan Buka Menu</option>
              <option value="APPROVED" ${state.mgrFilter === 'APPROVED' ? 'selected' : ''}>Sudah Terbuka</option>
              <option value="LOCKED" ${state.mgrFilter === 'LOCKED' ? 'selected' : ''}>Terkunci</option>
            </select>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Peserta</th><th>Status Menu</th><th>Tes</th><th>Skor Terbaik</th><th>Aksi Pengelolaan</th></tr></thead>
              <tbody id="mgr-user-tbody">${renderManagerUserRows(d.users)}</tbody>
            </table>
          </div>
        </section>
      ` : `
        <section class="card-3d">
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Waktu</th><th>Peserta</th><th>TWK</th><th>TIU</th><th>TKP</th><th>Total</th><th>Status</th><th>Aksi</th></tr></thead>
              <tbody>
                ${d.recentExams.length === 0
                  ? `<tr><td colspan="8" style="text-align:center;color:#64748b;padding:24px;">Belum ada hasil ujian.</td></tr>`
                  : d.recentExams.map(ex => `
                    <tr>
                      <td>${formatDateTime(ex.createdAt)}</td>
                      <td><strong>${esc(ex.fullName)}</strong><br/><span style="font-size:0.78rem;color:#64748b;">@${esc(ex.username)}</span></td>
                      <td>${ex.twkScore}</td><td>${ex.tiuScore}</td><td>${ex.tkpScore}</td>
                      <td><strong>${ex.totalScore}</strong></td>
                      <td><span class="badge ${ex.passed ? 'badge-green' : 'badge-red'}">${ex.passed ? 'LULUS' : 'BELUM'}</span></td>
                      <td><button class="btn btn-outline btn-sm" data-mgr-detail="${esc(ex.historyId)}">Bedah Hasil</button></td>
                    </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </section>`}`;
  }

  // ==========================================================================
  // PAGE EVENTS
  // ==========================================================================

  function bindActivePageEvents() {
    document.querySelectorAll('[data-go]').forEach(el => {
      el.addEventListener('click', () => navigate(el.getAttribute('data-go')));
    });

    if ((state.route === '/beranda' || state.route === '/riwayat') && !state.historyLoaded && !state.historyFetching) {
      loadHistory();
    }

    document.getElementById('btn-start-exam')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Menyiapkan 110 soal acak 2026...';
      try {
        const res = await apiCall('startExam');
        if (!res.ok) throw new Error(res.error || 'Gagal memulai simulasi.');
        state.exam = {
          examId: res.examId,
          durationSec: res.durationSec,
          startedAt: res.startedAt,
          clientStartedMs: Date.now(),
          questions: res.questions,
          answers: {},
          flagged: {},
          currentIndex: 0
        };
        state.navSubFilter = 'ALL';
        persistExam();
        navigate('/ruang-ujian', true);
      } catch (err) {
        toast(err.message, 'err');
        btn.disabled = false;
        btn.textContent = 'Mulai Ujian CAT Sekarang';
      }
    });

    document.querySelectorAll('[data-gtab]').forEach(btn => {
      btn.addEventListener('click', () => { state.guideTab = btn.getAttribute('data-gtab'); render(); });
    });

    document.getElementById('btn-refresh-history')?.addEventListener('click', () => {
      state.historyLoaded = false;
      sessionStorage.removeItem(STORAGE_HIST);
      loadHistory();
      render();
    });

    document.querySelectorAll('[data-open-detail]').forEach(btn => {
      btn.addEventListener('click', () => openHistoryDetail(btn.getAttribute('data-open-detail'), false));
    });

    document.querySelectorAll('[data-rfilter]').forEach(btn => {
      btn.addEventListener('click', () => { state.detailReviewFilter = btn.getAttribute('data-rfilter'); render(); });
    });

    document.getElementById('form-change-pass')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const oldPassword = document.getElementById('old-pass').value;
      const newPassword = document.getElementById('new-pass').value;
      const newPassword2 = document.getElementById('new-pass2').value;
      if (newPassword !== newPassword2) { toast('Konfirmasi kata sandi baru tidak cocok.', 'err'); return; }
      const btn = document.getElementById('btn-save-pass');
      btn.disabled = true;
      btn.textContent = 'Menyimpan...';
      try {
        const res = await apiCall('changePassword', { oldPassword, newPassword });
        if (!res.ok) throw new Error(res.error || 'Gagal memperbarui kata sandi.');
        toast(res.message || 'Kata sandi diperbarui.', 'ok');
        e.target.reset();
      } catch (err) {
        toast(err.message, 'err');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Simpan Kata Sandi Baru';
      }
    });

    if (state.route === '/manajemen' && state.user.isManager) {
      if (!state.mgrData && !state.mgrFetching) loadManagerOverview();

      document.getElementById('btn-mgr-refresh')?.addEventListener('click', loadManagerOverview);
      document.querySelectorAll('[data-mtab]').forEach(b => {
        b.addEventListener('click', () => { state.mgrTab = b.getAttribute('data-mtab'); render(); });
      });

      const updateMgrTable = () => {
        const tb = document.getElementById('mgr-user-tbody');
        if (tb && state.mgrData) tb.innerHTML = renderManagerUserRows(state.mgrData.users);
      };

      document.getElementById('mgr-search-input')?.addEventListener('input', (e) => {
        state.mgrSearch = e.target.value;
        updateMgrTable();
      });

      document.getElementById('mgr-status-filter')?.addEventListener('change', (e) => {
        state.mgrFilter = e.target.value;
        updateMgrTable();
      });

      // Delegasi klik aksi tabel peserta agar tetap aktif setelah filter/cari
      document.getElementById('mgr-user-tbody')?.addEventListener('click', async (e) => {
        const menuBtn = e.target.closest('[data-set-menu]');
        if (menuBtn) {
          menuBtn.disabled = true;
          try {
            const res = await apiCall('adminSetMenuStatus', {
              targetUserId: menuBtn.getAttribute('data-set-menu'),
              status: menuBtn.getAttribute('data-status')
            });
            if (!res.ok) throw new Error(res.error);
            toast(res.message, 'ok');
            await loadManagerOverview();
          } catch (err) {
            toast(err.message, 'err');
            menuBtn.disabled = false;
          }
          return;
        }

        const resetBtn = e.target.closest('[data-reset-pw]');
        if (resetBtn) {
          const targetUserId = resetBtn.getAttribute('data-reset-pw');
          const uname = resetBtn.getAttribute('data-uname');
          showModal(`
            <h3 style="margin-bottom:10px;">Reset Kata Sandi Peserta</h3>
            <p style="color:#475569;margin-bottom:18px;">Reset kata sandi <strong>${esc(uname)}</strong> menjadi <strong>123456</strong>? Sesi login aktif peserta tersebut akan otomatis dicabut.</p>
            <div style="display:flex;gap:10px;justify-content:flex-end;">
              <button id="m-cancel" class="btn btn-outline">Batal</button>
              <button id="m-ok-reset" class="btn btn-warning">Ya, Reset ke 123456</button>
            </div>
          `);
          document.getElementById('m-cancel')?.addEventListener('click', closeModal);
          document.getElementById('m-ok-reset')?.addEventListener('click', async (ev) => {
            ev.currentTarget.disabled = true;
            try {
              const res = await apiCall('adminResetPassword', { targetUserId });
              if (!res.ok) throw new Error(res.error);
              toast(res.message, 'ok');
              closeModal();
            } catch (err) {
              toast(err.message, 'err');
              ev.currentTarget.disabled = false;
            }
          });
          return;
        }

        const histBtn = e.target.closest('[data-view-uhist]');
        if (histBtn) {
          openManagerUserHistory(histBtn.getAttribute('data-view-uhist'), histBtn.getAttribute('data-uname'));
        }
      });

      document.querySelectorAll('[data-mgr-detail]').forEach(btn => {
        btn.addEventListener('click', () => openHistoryDetail(btn.getAttribute('data-mgr-detail'), true));
      });
      document.getElementById('btn-set-apikey')?.addEventListener('click', () => {
        showModal(`
          <h3 style="margin-bottom:8px;">Atur Gemini API Key</h3>
          <p style="font-size:0.88rem;color:#475569;margin-bottom:14px;">
            Tempel API Key dari Google AI Studio (<code>AIza...</code>) atau Vertex AI (<code>AQ....</code>). Kunci disimpan aman di server Apps Script.
          </p>
          <div class="form-group">
            <label for="inp-gemini-key">GEMINI_API_KEY</label>
            <input id="inp-gemini-key" class="input-control" type="password" placeholder="Tempel API Key di sini..." autocomplete="off" />
          </div>
          <div style="display:flex;gap:10px;justify-content:flex-end;">
            <button id="m-key-cancel" class="btn btn-outline">Batal</button>
            <button id="m-key-save" class="btn btn-primary">Simpan API Key</button>
          </div>
        `);
        document.getElementById('m-key-cancel')?.addEventListener('click', closeModal);
        document.getElementById('m-key-save')?.addEventListener('click', async (ev) => {
          const val = (document.getElementById('inp-gemini-key')?.value || '').trim();
          if (val.length < 15) { toast('Tempel API Key yang valid terlebih dahulu.', 'err'); return; }
          const b = ev.currentTarget;
          b.disabled = true;
          b.textContent = 'Menyimpan...';
          try {
            const res = await apiCall('adminSetApiKey', { apiKey: val });
            if (!res.ok) throw new Error(res.error);
            toast(res.message, 'ok');
            closeModal();
            await loadManagerOverview();
          } catch (err) {
            toast(err.message, 'err');
            b.disabled = false;
            b.textContent = 'Simpan API Key';
          }
        });
      });
      
      document.getElementById('btn-gen-ai')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        btn.textContent = 'Menghasilkan soal AI...';
        try {
          const res = await apiCall('adminGenerateAISoal');
          if (!res.ok) throw new Error(res.error);
          toast(res.message, 'ok');
          await loadManagerOverview();
        } catch (err) {
          toast(err.message, 'err');
          btn.disabled = false;
          render();
        }
      });
    }
  }

  // ==========================================================================
  // DATA LOADERS & MODAL
  // ==========================================================================

  async function loadHistory() {
    if (state.historyFetching) return;
    state.historyFetching = true;
    try {
      const res = await apiCall('getHistory');
      if (res.ok) {
        state.historyList = res.history || [];
        state.historyLoaded = true;
        sessionStorage.setItem(STORAGE_HIST, JSON.stringify(state.historyList));
        if (state.route === '/beranda' || state.route === '/riwayat') render();
      }
    } catch (err) {
      toast('Gagal memuat riwayat: ' + err.message, 'err');
    } finally {
      state.historyFetching = false;
    }
  }

  async function openHistoryDetail(historyId, isManager) {
    toast('Memuat rincian pembahasan...', 'info');
    try {
      const action = isManager ? 'adminGetHistoryDetail' : 'getHistoryDetail';
      const res = await apiCall(action, { historyId });
      if (!res.ok) throw new Error(res.error || 'Gagal memuat detail.');
      state.activeDetail = res.detail;
      state.detailReviewFilter = 'ALL';
      closeModal();
      navigate('/hasil-ujian');
    } catch (err) {
      toast(err.message, 'err');
    }
  }

  async function loadManagerOverview() {
    if (state.mgrFetching) return;
    state.mgrFetching = true;
    try {
      const res = await apiCall('adminGetOverview');
      if (!res.ok) throw new Error(res.error || 'Gagal memuat monitoring.');
      state.mgrData = res;
      if (state.route === '/manajemen') render();
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      state.mgrFetching = false;
    }
  }

  async function openManagerUserHistory(targetUserId, fullName) {
    showModal(`<p style="text-align:center;padding:24px;color:#64748b;">Memuat riwayat ${esc(fullName)}...</p>`);
    try {
      const res = await apiCall('adminGetUserHistory', { targetUserId });
      if (!res.ok) throw new Error(res.error);
      const list = res.history || [];
      showModal(`
        <div class="section-head" style="margin-bottom:14px;">
          <h3>Riwayat Skor: ${esc(fullName)}</h3>
          <button id="m-close-uh" class="btn btn-outline btn-sm">Tutup</button>
        </div>
        ${list.length === 0
          ? `<p style="color:#64748b;padding:16px 0;">Peserta ini belum menyelesaikan simulasi.</p>`
          : `<div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Waktu</th><th>TWK</th><th>TIU</th><th>TKP</th><th>Total</th><th>Status</th><th></th></tr></thead>
                <tbody>
                  ${list.map(x => `
                    <tr>
                      <td>${formatDateTime(x.createdAt)}</td>
                      <td>${x.twkScore}</td><td>${x.tiuScore}</td><td>${x.tkpScore}</td>
                      <td><strong>${x.totalScore}</strong></td>
                      <td><span class="badge ${x.passed ? 'badge-green' : 'badge-red'}">${x.passed ? 'LULUS' : 'BELUM'}</span></td>
                      <td><button class="btn btn-primary btn-sm" data-modal-detail="${esc(x.historyId)}">Detail</button></td>
                    </tr>`).join('')}
                </tbody>
              </table>
             </div>`}
      `);
      document.getElementById('m-close-uh')?.addEventListener('click', closeModal);
      document.querySelectorAll('[data-modal-detail]').forEach(b => {
        b.addEventListener('click', () => openHistoryDetail(b.getAttribute('data-modal-detail'), true));
      });
    } catch (err) {
      closeModal();
      toast(err.message, 'err');
    }
  }

  function showModal(innerHtml) {
    const root = document.getElementById('modal-root');
    root.innerHTML = `<div class="modal-backdrop"><div class="modal-box">${innerHtml}</div></div>`;
  }

  function closeModal() {
    const root = document.getElementById('modal-root');
    if (root) root.innerHTML = '';
  }

  // ==========================================================================
  // INSTANT BOOTSTRAP (TAMPIL INSTAN, VERIFIKASI SESI DI BACKGROUND)
  // ==========================================================================

  function boot() {
    const initialRoute = getRouteFromHash();

    if (state.token && state.user) {
      // Langsung tampilkan aplikasi tanpa menunggu cold-start server
      navigate(state.exam ? '/ruang-ujian' : initialRoute, true);

      // Validasi diam-diam di latar belakang
      apiCall('validateSession').then(res => {
        if (res && res.ok && res.user) {
          const changed = JSON.stringify(res.user) !== JSON.stringify(state.user);
          saveSession(state.token, res.user);
          if (changed) {
            navigate(state.exam ? '/ruang-ujian' : (hasAccess() ? '/beranda' : '/akses-menu'), true);
          }
        } else if (res && res.ok === false) {
          clearSession();
          toast('Sesi berakhir. Silakan masuk kembali.', 'err');
          navigate('/masuk', true);
        }
      }).catch(() => {});
      return;
    }

    navigate(initialRoute === '/daftar' ? '/daftar' : '/masuk', true);
  }

  boot();
})();
