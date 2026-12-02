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
          <div style="margin-top:6px;display:flex;gap:8px;flex-wrap:wrap;">
            <span class="badge badge-blue">Bank Soal Import: ${(d.summary.importedBankCount || 0).toLocaleString('id-ID')} Soal</span>
            <span class="badge badge-green">Mesin Variasi Acak: ${(d.summary.proceduralVariations || 50000).toLocaleString('id-ID')}+ Kombinasi</span>
          </div>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button id="btn-mgr-refresh" class="btn btn-outline btn-sm">Segarkan Data</button>
          <button id="btn-dl-template" class="btn btn-outline btn-sm">Unduh Template Excel (.xlsx)</button>
          <button id="btn-open-import" class="btn btn-success btn-sm">Import Excel / Soal</button>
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
      document.getElementById('btn-dl-template')?.addEventListener('click', downloadCsvTemplate);
      document.getElementById('btn-open-import')?.addEventListener('click', openImportSoalModal);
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
  // ==========================================================================
  // TEMPLATE EXCEL (.XLSX) RAPI & PARSER OTOMATIS EXCEL / CSV / JSON
  // ==========================================================================

  function downloadCsvTemplate() {
    if (!window.XLSX) {
      toast('Pustaka Excel belum termuat. Periksa koneksi internet lalu refresh halaman.', 'err');
      return;
    }

    const headerSoal = [
      'Subtes',
      'Submateri',
      'Pertanyaan',
      'Pilihan A',
      'Pilihan B',
      'Pilihan C',
      'Pilihan D',
      'Pilihan E',
      'Kunci / Bobot TKP',
      'Pembahasan'
    ];

    const contohSoal = [
      [
        'TWK',
        'Empat Konsensus Kebangsaan',
        'Pasal 37 ayat (5) UUD NRI Tahun 1945 menegaskan ketentuan khusus mengenai bagian yang tidak dapat dilakukan perubahan, yaitu ...',
        'Bentuk Negara Kesatuan Republik Indonesia',
        'Masa jabatan pimpinan lembaga tinggi negara',
        'Susunan kementerian dan badan nonkementerian',
        'Tata cara pemilihan kepala daerah secara teknis',
        'Alokasi anggaran belanja pendidikan tahunan',
        'A',
        'Pasal 37 ayat (5) UUD NRI 1945 secara tegas menetapkan bahwa bentuk NKRI tidak dapat dilakukan perubahan.'
      ],
      [
        'TIU',
        'Verbal - Penalaran Induktif',
        'Tiga unit layanan yang menerapkan formulir daring, antrean digital, dan tanda tangan elektronik memangkas waktu proses rata-rata 55%, sedangkan dua unit manual tetap stagnan. Generalisasi induktif paling kuat adalah ...',
        'Digitalisasi proses administrasi cenderung mempercepat waktu layanan publik secara signifikan.',
        'Semua unit layanan manual pasti ditutup tahun depan.',
        'Tanda tangan elektronik adalah satu-satunya penentu kepuasan masyarakat.',
        'Seluruh warga tidak lagi memerlukan layanan tatap muka.',
        'Waktu layanan manual selalu lebih dari satu minggu.',
        'A',
        'Penalaran induktif menarik prinsip umum proporsional dari fakta empiris tanpa klaim mutlak.'
      ],
      [
        'TKP',
        'Adaptasi terhadap Perkembangan TIK',
        'Instansi Anda meluncurkan aplikasi arsip digital baru yang wajib dipakai mulai bulan ini, namun beberapa rekan senior kesulitan menggunakannya. Sikap Anda adalah ...',
        'Segera menguasai aplikasi secara mandiri lalu membantu membimbing rekan senior dengan sabar.',
        'Mempelajari aplikasi untuk tugas sendiri dan menyarankan rekan ikut pelatihan resmi.',
        'Menggunakan aplikasi hanya untuk berkas penting agar tidak salah input.',
        'Menunggu sistem diperbaiki dulu sebelum mulai menggunakannya secara penuh.',
        'Mengusulkan agar unit tetap menggunakan pencatatan buku manual saja.',
        '5,4,3,2,1',
        'Adaptasi Perkembangan TIK poin 5 menggabungkan kemandirian belajar digital dan dukungan kolaboratif kepada rekan kerja.'
      ]
    ];

    const panduanRows = [
      ['PANDUAN PENGISIAN TEMPLATE BANK SOAL CPNS 2026 (KepmenPANRB No. 674 Tahun 2026)', ''],
      ['', ''],
      ['Nama Kolom', 'Aturan Pengisian'],
      ['Subtes', 'Isi salah satu: TWK, TIU, atau TKP.'],
      ['Submateri', 'Isi sesuai daftar resmi di bawah ini (aplikasi otomatis merapikan huruf besar/kecil).'],
      ['Pertanyaan', 'Tulis soal lengkap minimal 15 karakter. Boleh lebih dari satu baris.'],
      ['Pilihan A s.d. E', 'Isi teks masing-masing pilihan TANPA menuliskan huruf "A." atau "B." di depannya. Urutan pilihan akan diacak otomatis saat ujian.'],
      ['Kunci / Bobot TKP', 'Untuk TWK & TIU: isi huruf A, B, C, D, atau E. Untuk TKP: isi 5 angka bobot urut A-E (wajib 1 sampai 5 tanpa kembar), contoh: 5,4,3,2,1 atau 3-5-2-4-1 atau 54321.'],
      ['Pembahasan', 'Tulis penjelasan jawaban untuk bahan belajar peserta di halaman riwayat.'],
      ['', ''],
      ['DAFTAR SUBMATERI RESMI 2026', 'Subtes'],
      ['Nasionalisme', 'TWK'],
      ['Integritas', 'TWK'],
      ['Bela Negara', 'TWK'],
      ['Empat Konsensus Kebangsaan', 'TWK'],
      ['Bahasa Indonesia', 'TWK'],
      ['Verbal - Penalaran Induktif', 'TIU'],
      ['Verbal - Silogisme', 'TIU'],
      ['Verbal - Analitis', 'TIU'],
      ['Numerik - Berhitung', 'TIU'],
      ['Numerik - Deret Angka', 'TIU'],
      ['Numerik - Perbandingan Kuantitatif (2 Data)', 'TIU'],
      ['Numerik - Perbandingan Kuantitatif (3 Data)', 'TIU'],
      ['Numerik - Soal Cerita', 'TIU'],
      ['Pelayanan Publik', 'TKP'],
      ['Jejaring Kerja', 'TKP'],
      ['Sosial Budaya', 'TKP'],
      ['Adaptasi terhadap Perkembangan TIK', 'TKP'],
      ['Profesionalisme', 'TKP'],
      ['Anti Radikalisme', 'TKP']
    ];

    const wb = window.XLSX.utils.book_new();

    const wsSoal = window.XLSX.utils.aoa_to_sheet([headerSoal].concat(contohSoal));
    wsSoal['!cols'] = [
      { wch: 10 }, // Subtes
      { wch: 34 }, // Submateri
      { wch: 62 }, // Pertanyaan
      { wch: 36 }, // Pilihan A
      { wch: 36 }, // Pilihan B
      { wch: 36 }, // Pilihan C
      { wch: 36 }, // Pilihan D
      { wch: 36 }, // Pilihan E
      { wch: 20 }, // Kunci / Bobot TKP
      { wch: 52 }  // Pembahasan
    ];
    wsSoal['!autofilter'] = { ref: 'A1:J1' };
    window.XLSX.utils.book_append_sheet(wb, wsSoal, 'Template_Soal');

    const wsPanduan = window.XLSX.utils.aoa_to_sheet(panduanRows);
    wsPanduan['!cols'] = [{ wch: 46 }, { wch: 84 }];
    window.XLSX.utils.book_append_sheet(wb, wsPanduan, 'Panduan_Pengisian');

    window.XLSX.writeFile(wb, 'Template-Bank-Soal-CPNS-2026.xlsx');
    toast('Template Excel (.xlsx) rapi berhasil diunduh.', 'ok');
  }

  function mapExcelHeaderName(rawHeader) {
    const h = String(rawHeader || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!h) return '';
    if (h === 'subtes' || h === 'jenistes' || h === 'kategori' || h === 'tes') return 'subtes';
    if (h === 'submateri' || h === 'materi' || h === 'topik' || h === 'aspek') return 'submateri';
    if (h === 'pertanyaan' || h === 'soal' || h === 'tekssoal') return 'pertanyaan';
    if (h === 'pilihana' || h === 'opsia' || h === 'jawabana' || h === 'a') return 'opsi_a';
    if (h === 'pilihanb' || h === 'opsib' || h === 'jawabanb' || h === 'b') return 'opsi_b';
    if (h === 'pilihanc' || h === 'opsic' || h === 'jawabanc' || h === 'c') return 'opsi_c';
    if (h === 'pilihand' || h === 'opsid' || h === 'jawaband' || h === 'd') return 'opsi_d';
    if (h === 'pilihane' || h === 'opsie' || h === 'jawabane' || h === 'e') return 'opsi_e';
    if (h === 'bobota' || h === 'skora') return 'bobot_a';
    if (h === 'bobotb' || h === 'skorb') return 'bobot_b';
    if (h === 'bobotc' || h === 'skorc') return 'bobot_c';
    if (h === 'bobotd' || h === 'skord') return 'bobot_d';
    if (h === 'bobote' || h === 'skore') return 'bobot_e';
    if (h.includes('kunci') || h.includes('bobot')) return 'kunci_atau_bobot';
    if (h === 'pembahasan' || h === 'penjelasan' || h === 'keterangan') return 'pembahasan';
    return h;
  }

  function parseCsvMatrix(text) {
    const clean = String(text || '').replace(/^\uFEFF/, '').trim();
    if (!clean) return [];
    const firstLine = clean.split(/\r?\n/)[0] || '';
    const delimiter = (firstLine.split(';').length > firstLine.split(',').length) ? ';' : ',';

    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (inQuotes) {
        if (ch === '"') {
          if (clean[i + 1] === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delimiter) {
          row.push(field.trim());
          field = '';
        } else if (ch === '\r' || ch === '\n') {
          if (ch === '\r' && clean[i + 1] === '\n') i++;
          row.push(field.trim());
          if (row.some(cell => cell !== '')) rows.push(row);
          row = [];
          field = '';
        } else {
          field += ch;
        }
      }
    }
    row.push(field.trim());
    if (row.some(cell => cell !== '')) rows.push(row);
    return rows;
  }

  function normalizeImportedRecord(raw) {
    const subtes = String(raw.subtes || '').toUpperCase().trim();
    if (!['TWK', 'TIU', 'TKP'].includes(subtes)) return { error: 'Kolom Subtes harus TWK, TIU, atau TKP' };

    const pertanyaan = String(raw.pertanyaan || '').trim();
    if (pertanyaan.length < 15) return { error: 'Pertanyaan terlalu pendek (<15 karakter)' };

    const opsi = Array.isArray(raw.opsi)
      ? raw.opsi.map(x => String(x === undefined || x === null ? '' : x).trim())
      : [raw.opsi_a, raw.opsi_b, raw.opsi_c, raw.opsi_d, raw.opsi_e].map(x => String(x === undefined || x === null ? '' : x).trim());

    if (opsi.length !== 5 || opsi.some(x => !x)) return { error: 'Pilihan A sampai E harus terisi semua' };

    const item = {
      subtes,
      submateri: String(raw.submateri || '').trim(),
      pertanyaan,
      opsi,
      pembahasan: String(raw.pembahasan || '').trim()
    };

    if (subtes === 'TKP') {
      let w = raw.bobot_tkp;
      if (!Array.isArray(w)) {
        if (raw.bobot_a !== undefined && raw.bobot_a !== '') {
          w = [raw.bobot_a, raw.bobot_b, raw.bobot_c, raw.bobot_d, raw.bobot_e].map(Number);
        } else {
          const s = String(raw.kunci_atau_bobot || '').trim();
          if (/^[1-5]{5}$/.test(s)) w = s.split('').map(Number);
          else w = s.split(/[|;,/\-\s]+/).filter(Boolean).map(Number);
        }
      }
      if (!Array.isArray(w) || w.length !== 5) return { error: 'Bobot TKP harus 5 angka (misal 5,4,3,2,1)' };
      const sorted = w.slice().sort((a, b) => a - b);
      if (sorted[0] !== 1 || sorted[1] !== 2 || sorted[2] !== 3 || sorted[3] !== 4 || sorted[4] !== 5) {
        return { error: 'Bobot TKP harus memuat angka 1 sampai 5 tanpa kembar' };
      }
      item.bobot_tkp = w.map(Number);
    } else {
      let idx = raw.kunci_index;
      if (idx === undefined || idx === null || idx === '') {
        const cleaned = String(raw.kunci_atau_bobot || raw.kunci || '')
          .toUpperCase()
          .replace(/^(PILIHAN|OPSI|JAWABAN)\s*/i, '')
          .trim();
        const letterMatch = cleaned.match(/[A-E]/);
        const map = { A: 0, B: 1, C: 2, D: 3, E: 4 };
        if (letterMatch) idx = map[letterMatch[0]];
        else idx = Number(cleaned);
      }
      idx = Number(idx);
      if (!Number.isInteger(idx) || idx < 0 || idx > 4) return { error: 'Kunci TWK/TIU harus huruf A, B, C, D, atau E' };
      item.kunci_index = idx;
    }

    return { item };
  }

  function convertMatrixToResult(matrix) {
    if (!matrix || matrix.length < 2) return { valid: [], invalidRows: [] };
    const headers = matrix[0].map(mapExcelHeaderName);
    const valid = [];
    const invalidRows = [];

    for (let i = 1; i < matrix.length; i++) {
      const rowArr = matrix[i];
      if (!rowArr || rowArr.every(c => String(c === undefined || c === null ? '' : c).trim() === '')) continue;

      const obj = {};
      headers.forEach((h, idx) => {
        if (h) obj[h] = rowArr[idx] !== undefined && rowArr[idx] !== null ? rowArr[idx] : '';
      });

      const res = normalizeImportedRecord(obj);
      if (res.item) valid.push(res.item);
      else invalidRows.push({ rowNum: i + 1, reason: res.error });
    }
    return { valid, invalidRows };
  }

  function parseExcelArrayBuffer(arrayBuffer) {
    if (!window.XLSX) throw new Error('Pustaka Excel belum termuat. Silakan refresh halaman.');
    const wb = window.XLSX.read(arrayBuffer, { type: 'array' });
    // Pilih otomatis sheet Template_Soal atau sheet pertama yang bukan panduan
    const sheetName = wb.SheetNames.find(n => n.toLowerCase() === 'template_soal')
      || wb.SheetNames.find(n => !n.toLowerCase().includes('panduan') && !n.toLowerCase().includes('petunjuk'))
      || wb.SheetNames[0];
    const ws = wb.Sheets[sheetName];
    const matrix = window.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    return convertMatrixToResult(matrix);
  }

  function parseImportText(rawText) {
    const trimmed = String(rawText || '').replace(/^\uFEFF/, '').trim();
    if (!trimmed) return { valid: [], invalidRows: [] };

    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      const parsed = JSON.parse(trimmed);
      const rawRecords = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.soal) ? parsed.soal : [parsed]);
      const valid = [];
      const invalidRows = [];
      rawRecords.forEach((rec, idx) => {
        const res = normalizeImportedRecord(rec);
        if (res.item) valid.push(res.item);
        else invalidRows.push({ rowNum: idx + 1, reason: res.error });
      });
      return { valid, invalidRows };
    }

    const matrix = parseCsvMatrix(trimmed);
    return convertMatrixToResult(matrix);
  }

  function openImportSoalModal() {
    let parsedValid = [];

    showModal(`
      <div class="section-head" style="margin-bottom:12px;">
        <h3>Import Bank Soal dari Excel (.xlsx)</h3>
        <button id="m-imp-close" class="btn btn-outline btn-sm">Tutup</button>
      </div>
      <p style="font-size:0.86rem;color:#475569;margin-bottom:14px;">
        Isi soal pada file <strong>Excel (.xlsx / .xls)</strong> menggunakan template standar lalu unggah di sini. Aplikasi otomatis mengurai kolom, memvalidasi format, dan mengirim per 300 soal agar aman hingga puluhan ribu soal.
      </p>

      <div class="form-group">
        <label for="inp-file-soal">Pilih File Excel (.xlsx / .xls) — atau CSV / JSON</label>
        <input id="inp-file-soal" class="input-control" type="file" accept=".xlsx,.xls,.csv,.json,.txt" />
      </div>

      <div class="form-group">
        <label for="inp-paste-soal">Atau Tempel Langsung Data (Opsional — CSV / JSON)</label>
        <textarea id="inp-paste-soal" class="input-control" rows="4" placeholder="Tidak perlu diisi jika sudah memilih file Excel di atas..."></textarea>
      </div>

      <div id="imp-preview-box" style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:12px;font-size:0.86rem;color:#334155;margin-bottom:16px;">
        Belum ada file yang dibaca. Pilih file <strong>.xlsx</strong> dari komputer Anda untuk langsung memeriksa isinya.
      </div>

      <div id="imp-progress-wrap" style="display:none;margin-bottom:16px;">
        <div style="height:10px;background:#e2e8f0;border-radius:999px;overflow:hidden;">
          <div id="imp-progress-bar" style="height:100%;width:0%;background:#10b981;transition:width 0.2s;"></div>
        </div>
        <div id="imp-progress-text" style="font-size:0.8rem;color:#475569;margin-top:6px;">Memproses...</div>
      </div>

      <div style="display:flex;gap:10px;justify-content:space-between;flex-wrap:wrap;">
        <button id="m-imp-clear-bank" class="btn btn-danger btn-sm">Kosongkan Bank Import</button>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button id="m-imp-check" class="btn btn-outline">Periksa Teks</button>
          <button id="m-imp-start" class="btn btn-success" disabled>Mulai Import</button>
        </div>
      </div>
    `);

    const previewBox = document.getElementById('imp-preview-box');
    const txtArea = document.getElementById('inp-paste-soal');
    const btnStart = document.getElementById('m-imp-start');

    const showParseSummary = (res, fileLabel) => {
      parsedValid = res.valid || [];
      const bad = res.invalidRows || [];
      const cTwk = parsedValid.filter(x => x.subtes === 'TWK').length;
      const cTiu = parsedValid.filter(x => x.subtes === 'TIU').length;
      const cTkp = parsedValid.filter(x => x.subtes === 'TKP').length;
      const sampleBad = bad.slice(0, 4).map(b => `Baris ${b.rowNum}: ${esc(b.reason)}`).join('<br/>');

      previewBox.innerHTML = `
        ${fileLabel ? `<div style="font-size:0.8rem;color:#64748b;margin-bottom:4px;">Sumber: <strong>${esc(fileLabel)}</strong></div>` : ''}
        <strong>Hasil Urai Otomatis:</strong> ${parsedValid.length.toLocaleString('id-ID')} soal siap diimport
        (TWK: <b>${cTwk}</b> · TIU: <b>${cTiu}</b> · TKP: <b>${cTkp}</b>)
        ${bad.length ? `<div style="color:#dc2626;margin-top:6px;">${bad.length} baris dilewati:<br/>${sampleBad}${bad.length > 4 ? '<br/>...' : ''}</div>` : ''}`;
      btnStart.disabled = parsedValid.length === 0;
    };

    document.getElementById('m-imp-close')?.addEventListener('click', closeModal);

    document.getElementById('inp-file-soal')?.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const nameLow = file.name.toLowerCase();
      previewBox.innerHTML = 'Membaca dan mengurai file <strong>' + esc(file.name) + '</strong>...';

      const reader = new FileReader();
      if (nameLow.endsWith('.xlsx') || nameLow.endsWith('.xls')) {
        reader.onload = () => {
          try {
            const res = parseExcelArrayBuffer(reader.result);
            txtArea.value = '';
            showParseSummary(res, file.name);
          } catch (err) {
            parsedValid = [];
            previewBox.innerHTML = `<span style="color:#dc2626;">Gagal mengurai Excel: ${esc(err.message)}</span>`;
            btnStart.disabled = true;
          }
        };
        reader.readAsArrayBuffer(file);
      } else {
        reader.onload = () => {
          try {
            const content = String(reader.result || '');
            if (content.length < 120000) txtArea.value = content;
            else txtArea.value = '';
            const res = parseImportText(content);
            showParseSummary(res, file.name);
          } catch (err) {
            parsedValid = [];
            previewBox.innerHTML = `<span style="color:#dc2626;">Gagal membaca file: ${esc(err.message)}</span>`;
            btnStart.disabled = true;
          }
        };
        reader.readAsText(file, 'UTF-8');
      }
    });

    document.getElementById('m-imp-check')?.addEventListener('click', () => {
      try {
        const res = parseImportText(txtArea.value);
        showParseSummary(res, 'Teks Tempel');
      } catch (err) {
        parsedValid = [];
        previewBox.innerHTML = `<span style="color:#dc2626;">Format gagal dibaca: ${esc(err.message)}</span>`;
        btnStart.disabled = true;
      }
    });

    btnStart?.addEventListener('click', async () => {
      if (!parsedValid.length) return;
      btnStart.disabled = true;
      document.getElementById('m-imp-check').disabled = true;
      document.getElementById('m-imp-clear-bank').disabled = true;

      const wrap = document.getElementById('imp-progress-wrap');
      const bar = document.getElementById('imp-progress-bar');
      const lbl = document.getElementById('imp-progress-text');
      wrap.style.display = 'block';

      const chunkSize = 300;
      let totalAdded = 0;
      let totalSkipped = 0;

      try {
        for (let offset = 0; offset < parsedValid.length; offset += chunkSize) {
          const batch = parsedValid.slice(offset, offset + chunkSize);
          const pct = Math.min(99, Math.round((offset / parsedValid.length) * 100));
          bar.style.width = pct + '%';
          lbl.textContent = `Mengirim soal ${offset + 1}–${Math.min(parsedValid.length, offset + batch.length)} dari ${parsedValid.length}...`;

          const res = await apiCall('adminImportSoal', { items: batch });
          if (!res.ok) throw new Error(res.error || 'Gagal mengimport gelombang data.');
          totalAdded += Number(res.added || 0);
          totalSkipped += Number(res.skipped || 0);
        }

        bar.style.width = '100%';
        lbl.textContent = `Selesai! ${totalAdded.toLocaleString('id-ID')} soal ditambahkan` + (totalSkipped ? ` (${totalSkipped} duplikat dilewati).` : '.');
        toast(`${totalAdded} soal berhasil masuk ke BankSoal!`, 'ok');
        await loadManagerOverview();
        setTimeout(closeModal, 900);
      } catch (err) {
        toast(err.message, 'err');
        btnStart.disabled = false;
        document.getElementById('m-imp-check').disabled = false;
        document.getElementById('m-imp-clear-bank').disabled = false;
      }
    });

    document.getElementById('m-imp-clear-bank')?.addEventListener('click', async (ev) => {
      if (!confirm('Yakin mengosongkan seluruh soal hasil import di sheet BankSoal? Soal bawaan sistem tetap aman.')) return;
      const b = ev.currentTarget;
      b.disabled = true;
      b.textContent = 'Mengosongkan...';
      try {
        const res = await apiCall('adminClearBankSoal');
        if (!res.ok) throw new Error(res.error);
        toast(res.message, 'ok');
        await loadManagerOverview();
        closeModal();
      } catch (err) {
        toast(err.message, 'err');
        b.disabled = false;
        b.textContent = 'Kosongkan Bank Import';
      }
    });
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
