(() => {
  'use strict';

  const API_URL = 'https://script.google.com/macros/s/AKfycby7PPqKe6kH4ZIxtjfMlsHPPJBVq2JO4n3GkPetJAxJn-ZcEXy9NuBnYDT_6rhamcPC/exec';
  const STORAGE_TOKEN = 'cat2026_session_token';
  const STORAGE_USER = 'cat2026_user_cache';
  const STORAGE_EXAM = 'cat2026_active_exam_v1';
  const STORAGE_HIST = 'cat2026_history_cache';
const STORAGE_SIM = 'cat2026_sim_config_v1';
  const STORAGE_PPPK = 'cat2026_pppk_config_v1';
  const STORAGE_MGR = 'cat2026_mgr_cache_v1';

  const DEFAULT_SIM = {
    tahun: 2026,
    regulasi: 'KepmenPANRB No. 674 Tahun 2026',
    durasiMenit: 100,
    pgTwk: 65,
    pgTiu: 80,
    pgTkp: 166,
    pgTotal: 311,
    bankMode: 'CAMPURAN',
    updatedAt: ''
  };

  const DEFAULT_PPPK = {
    tahun: 2026,
    regulasi: 'Standar Seleksi Kompetensi PPPK 2026',
    durasiMenit: 130,
    pgTeknis: 0,
    pgMansos: 0,
    pgWawancara: 0,
    pgTotal: 0,
    bankMode: 'RANKING',
    updatedAt: ''
  };

  const state = {
    token: localStorage.getItem(STORAGE_TOKEN) || '',
    user: safeJsonParse(localStorage.getItem(STORAGE_USER), null),
    simConfig: Object.assign({}, DEFAULT_SIM, safeJsonParse(localStorage.getItem(STORAGE_SIM), {})),
    pppkConfig: Object.assign({}, DEFAULT_PPPK, safeJsonParse(localStorage.getItem(STORAGE_PPPK), {})),
    cpnsMeta: { total: 0, TWK: 0, TIU: 0, TKP: 0 },
    cpnsMetaLoaded: false,
    pppkMeta: { tahun: '2026', total: 0, counts: { TEKNIS: 0, MANAJERIAL: 0, SOSIOKULTURAL: 0, WAWANCARA: 0 }, jabatanCounts: {} },
    pppkMetaLoaded: false,
    pppkMetaFetching: false,
    pppkMetaLastFetchMs: 0,
    activeModule: 'CPNS',
    selectedPppkJabatan: 'ALL',
    historyModFilter: 'ALL',
    route: '/masuk',
    authMode: 'login',
    guideTab: 'ringkasan',
    guideModule: 'CPNS',
    approverData: null,
    approverFetching: false,
    approverSearch: '',
    approverFilter: 'REQUESTED',
    historyList: safeJsonParse(sessionStorage.getItem(STORAGE_HIST), []),
    historyLoaded: Boolean(sessionStorage.getItem(STORAGE_HIST)),
    historyFetching: false,
    activeDetail: null,
    detailReviewFilter: 'ALL',
    exam: loadValidStoredExam(),
    examTimerId: null,
    examSubmitting: false,
    navSubFilter: 'ALL',
    mgrData: safeJsonParse(sessionStorage.getItem(STORAGE_MGR), null),
    mgrLastFetchMs: 0,
    mgrFetching: false,
    mgrSearch: '',
    mgrFilter: 'ALL',
    mgrTab: 'peserta',
    mgrSimTab: 'CPNS',
    adminNotif: null,
    adminNotifTab: 'ALL',
    adminNotifFetching: false,
    adminPollId: null,
    adminLoginAlerted: false,
    knownOngoingIds: new Set(),
    knownFinishedIds: new Set()
  };

  function getSim() {
    return Object.assign({}, DEFAULT_SIM, state.simConfig || {});
  }

  function getPppk() {
    return Object.assign({}, DEFAULT_PPPK, state.pppkConfig || {});
  }

  function getUserModules() {
    if (!state.user) return ['CPNS'];
    if (state.user.isManager) return ['CPNS', 'PPPK'];
    const arr = Array.isArray(state.user.modules) ? state.user.modules : ['CPNS'];
    return arr.length ? arr : ['CPNS'];
  }

  function syncActiveModule() {
    const mods = getUserModules();
    if (!mods.includes(state.activeModule)) state.activeModule = mods[0];
    return state.activeModule;
  }

  function applySimConfig(cfg, pppkCfg, pppkMeta, cpnsMeta) {
    let changed = false;
    if (cfg && typeof cfg === 'object') {
      const merged = Object.assign({}, DEFAULT_SIM, cfg);
      if (JSON.stringify(merged) !== JSON.stringify(state.simConfig)) changed = true;
      state.simConfig = merged;
      localStorage.setItem(STORAGE_SIM, JSON.stringify(merged));
    }
    if (pppkCfg && typeof pppkCfg === 'object') {
      const mergedP = Object.assign({}, DEFAULT_PPPK, pppkCfg);
      if (JSON.stringify(mergedP) !== JSON.stringify(state.pppkConfig)) changed = true;
      state.pppkConfig = mergedP;
      localStorage.setItem(STORAGE_PPPK, JSON.stringify(mergedP));
    }
    if (pppkMeta && typeof pppkMeta === 'object') {
      state.pppkMeta = pppkMeta;
      state.pppkMetaLoaded = true;
    }
    if (cpnsMeta && typeof cpnsMeta === 'object') {
      state.cpnsMeta = cpnsMeta;
      state.cpnsMetaLoaded = true;
    }
    return changed;
  }

  function safeJsonParse(str, fallback) {
    try { return str ? JSON.parse(str) : fallback; } catch { return fallback; }
  }
  function loadValidStoredExam() {
    const ex = safeJsonParse(localStorage.getItem(STORAGE_EXAM), null);
    if (!ex || typeof ex !== 'object' || !Array.isArray(ex.questions) || ex.questions.length === 0) {
      localStorage.removeItem(STORAGE_EXAM);
      return null;
    }
    const startMs = Number(ex.clientStartedMs || 0);
    const durSec = Number(ex.durationSec || 0);
    if (!startMs || !durSec || (Date.now() - startMs) > (durSec + 900) * 1000) {
      localStorage.removeItem(STORAGE_EXAM);
      return null;
    }
    if (!ex.answers || typeof ex.answers !== 'object') ex.answers = {};
    if (!ex.flagged || typeof ex.flagged !== 'object') ex.flagged = {};
    const idx = Number(ex.currentIndex || 0);
    ex.currentIndex = (Number.isInteger(idx) && idx >= 0 && idx < ex.questions.length) ? idx : 0;
    const q0 = ex.questions[ex.currentIndex];
    if (!q0 || !Array.isArray(q0.options)) {
      localStorage.removeItem(STORAGE_EXAM);
      return null;
    }
    return ex;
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
    deactivateExamLockdown(true);
    state.examSubmitting = false;
    stopAdminNotifPolling();
    state.token = '';
    state.user = null;
    state.exam = null;
    state.historyList = [];
    state.historyLoaded = false;
    state.mgrData = null;
    state.approverData = null;
    state.adminNotif = null;
    state.adminLoginAlerted = false;
    state.knownOngoingIds = new Set();
    state.knownFinishedIds = new Set();
    localStorage.removeItem(STORAGE_TOKEN);
    localStorage.removeItem(STORAGE_USER);
    localStorage.removeItem(STORAGE_EXAM);
    sessionStorage.removeItem(STORAGE_HIST);
    state.mgrLastFetchMs = 0;
    state.pppkMetaLoaded = false;
    state.cpnsMetaLoaded = false;
    state.pppkMetaLastFetchMs = 0;
    sessionStorage.removeItem(STORAGE_MGR);
  }

  function hasAccess() {
    return Boolean(state.user && (state.user.isManager || state.user.menuStatus === 'APPROVED'));
  }

  // ==========================================================================
  // HASH ROUTER (AMAN DI GITHUB PAGES & CLOUDFLARE PAGES)
  // ==========================================================================

function getRouteTitle(path) {
    const yr = getSim().tahun;
    const map = {
      '/masuk': 'Masuk Akun | Simulasi CAT ASN',
      '/daftar': 'Daftar Akun | Simulasi CAT ASN',
      '/akses-menu': 'Aktivasi Akses Menu | CAT ASN',
      '/beranda': `Beranda | CAT ASN ${yr}`,
      '/simulasi': `Simulasi Ujian CAT | CAT ASN ${yr}`,
      '/ruang-ujian': `Sedang Ujian CAT | CAT ASN ${yr}`,
      '/panduan-materi': `Panduan Materi & Trik | CAT ASN ${yr}`,
      '/riwayat': `Riwayat & Skor Ujian | CAT ASN ${yr}`,
      '/hasil-ujian': `Hasil & Pembahasan Ujian | CAT ASN ${yr}`,
      '/akun': `Pengaturan Akun | CAT ASN ${yr}`,
      '/persetujuan': `Persetujuan Akses Menu | CAT ASN ${yr}`,
      '/manajemen': `Panel Manajemen & Monitoring | CAT ASN ${yr}`
    };
    return map[path] || `CAT ASN ${yr}`;
  }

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
    } else if (target === '/persetujuan' && !(state.user.isManager || state.user.isApprover)) {
      target = '/beranda';
    }

    state.route = target;
    const baseTitle = getRouteTitle(target);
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

function renderWorkstationSVG(compact = false, neutral = false) {
    const h = compact ? 150 : 210;
    const badgeRightTop = neutral ? 'CAT ASN' : `CAT ${getSim().tahun}`;
    const badgeRightVal = neutral ? 'CPNS & PPPK' : '110 SOAL';
    const badgeLeftTop = neutral ? 'MODUL' : 'DURASI';
    const badgeLeftVal = neutral ? 'TERPADU' : `${getSim().durasiMenit} MNT`;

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
        <g transform="translate(284, 108)">
          <rect x="0" y="0" width="112" height="58" rx="12" fill="#0f172a" stroke="#38bdf8" stroke-width="2"/>
          <circle cx="20" cy="29" r="11" fill="#10b981"/>
          <path d="M15 29l3.5 3.5 6.5-6.5" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
          <text x="38" y="25" fill="#94a3b8" font-size="8.5" font-weight="700">${badgeRightTop}</text>
          <text x="38" y="40" fill="#ffffff" font-size="11" font-weight="800">${badgeRightVal}</text>
        </g>
        <g transform="translate(18, 44)">
          <rect x="0" y="0" width="78" height="44" rx="10" fill="#2563eb" stroke="#93c5fd" stroke-width="1.5"/>
          <text x="39" y="19" text-anchor="middle" fill="#dbeafe" font-size="8.5" font-weight="700">${badgeLeftTop}</text>
          <text x="39" y="35" text-anchor="middle" fill="#ffffff" font-size="11" font-weight="800">${badgeLeftVal}</text>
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
      try {
        app.innerHTML = renderExamRoom();
        bindExamEvents();
        startExamTimer();
        activateExamLockdown();
        return;
      } catch (err) {
        console.error('Gagal merender ruang ujian:', err);
        state.exam = null;
        persistExam();
        stopExamTimer();
        deactivateExamLockdown(true);
        toast('Sesi ujian lokal bermasalah dan telah direset.', 'err');
        navigate('/beranda', true);
        return;
      }
    }

    stopExamTimer();
    deactivateExamLockdown(true);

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
      case '/persetujuan':    bodyHtml = renderApproverView(); break;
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
    if (!isLocked && state.user && state.user.isApprover && !state.user.isManager) {
   navItems.push({ path: '/persetujuan', label: 'Persetujuan Menu' });
 }
 if (!isLocked && state.user && state.user.isManager) {
   navItems.push({ path: '/manajemen', label: 'Panel Monitoring' });
 }

    return `
      <header class="topbar">
        <div class="topbar-inner">
          <div class="brand" id="brand-home">
            <img src="./favicon.svg" alt="Logo CAT 2026" />
            <span>CAT ASN ${getSim().tahun}</span>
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
          <h1>Simulasi CAT ASN</h1>
          <p>Sistem latihan ujian berbasis komputer untuk persiapan seleksi CPNS dan PPPK dengan paket soal acak per peserta, panduan materi terpisah, serta rekam jejak skor dan pembahasan otomatis.</p>
          <div class="hero-illus-wrap">${renderWorkstationSVG(false, true)}</div>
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
              <div class="form-group">
                <label>Pilih Modul Simulasi (Bisa Pilih Keduanya)</label>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                  <label style="display:flex;align-items:center;gap:8px;padding:11px 12px;border:1.5px solid #cbd5e1;border-radius:12px;background:#f8fafc;cursor:pointer;margin:0;font-weight:700;">
                    <input type="checkbox" id="reg-mod-cpns" value="CPNS" checked />
                    <span>Modul CPNS</span>
                  </label>
                  <label style="display:flex;align-items:center;gap:8px;padding:11px 12px;border:1.5px solid #cbd5e1;border-radius:12px;background:#f8fafc;cursor:pointer;margin:0;font-weight:700;">
                    <input type="checkbox" id="reg-mod-pppk" value="PPPK" />
                    <span>Modul PPPK</span>
                  </label>
                </div>
                <div class="input-hint">Centang salah satu atau keduanya sesuai ujian yang ingin dilatih.</div>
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
        if (res.simConfig) applySimConfig(res.simConfig, res.pppkConfig, res.pppkMeta, res.cpnsMeta);
   saveSession(res.token, res.user);
   toast('Berhasil masuk.', 'ok');
   navigate(hasAccess() ? '/beranda' : '/akses-menu', true);
   if (res.user && res.user.isManager) {
     startAdminNotifPolling(true);
   }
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

      const modules = [];
      if (document.getElementById('reg-mod-cpns')?.checked) modules.push('CPNS');
      if (document.getElementById('reg-mod-pppk')?.checked) modules.push('PPPK');
      if (modules.length === 0) {
        toast('Pilih minimal satu modul simulasi (CPNS atau PPPK).', 'err');
        return;
      }

      btn.disabled = true;
      btn.textContent = 'Mendaftarkan...';
      try {
        const res = await apiCall('register', { fullName, username, password, modules });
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

function renderAdminDashboardNotif() {
    if (!state.user || !state.user.isManager) return '';
    const n = state.adminNotif;
    const sim = getSim();

    if (!n) {
      return `
        <section class="notif-panel">
          <div class="section-head" style="margin-bottom:8px;">
            <h3><span class="live-dot"></span>Notifikasi Aktivitas Ujian Peserta (Live)</h3>
            <span class="badge badge-blue">Memuat notifikasi...</span>
          </div>
        </section>`;
    }

    const c = n.counts || { ongoing: 0, totalFinished: 0, passed: 0, failed: 0, pendingRequests: 0 };
    const tab = state.adminNotifTab;

    let feedHtml = '';
    if (tab === 'ONGOING') {
      feedHtml = n.ongoingExams.length === 0
        ? `<p style="color:#64748b;font-size:0.9rem;padding:10px 0;">Saat ini belum ada peserta yang sedang mengerjakan ujian.</p>`
        : n.ongoingExams.map(ex => `
            <div class="notif-row is-ongoing">
              <div>
                <span class="badge ${ex.module === 'PPPK' ? 'badge-amber' : 'badge-blue'}">${esc(ex.module || 'CPNS')}</span>
                <span class="badge badge-blue">SEDANG UJIAN</span>
                <strong style="margin-left:6px;">${esc(ex.fullName)}</strong>
                <span style="font-size:0.82rem;color:#475569;">(@${esc(ex.username)})</span>
                <div style="font-size:0.8rem;color:#64748b;margin-top:3px;">
                  Mulai: ${formatDateTime(ex.startedAt)} · Berjalan ${ex.elapsedMin} mnt · Sisa ±${ex.remainingMin} mnt
                </div>
              </div>
              <span class="badge badge-blue"><span class="live-dot" style="width:8px;height:8px;"></span>Aktif</span>
            </div>`).join('');
    } else {
      const rows = [];
      if (tab === 'ALL') {
        n.ongoingExams.forEach(ex => {
          rows.push(`
            <div class="notif-row is-ongoing">
              <div>
                <span class="badge ${ex.module === 'PPPK' ? 'badge-amber' : 'badge-blue'}">${esc(ex.module || 'CPNS')}</span>
                <span class="badge badge-blue">SEDANG UJIAN</span>
                <strong style="margin-left:6px;">${esc(ex.fullName)}</strong>
                <span style="font-size:0.82rem;color:#475569;">(@${esc(ex.username)})</span>
                <div style="font-size:0.8rem;color:#64748b;margin-top:3px;">
                  Mulai ${formatDateTime(ex.startedAt)} · Sisa waktu ±${ex.remainingMin} menit
                </div>
              </div>
              <span class="badge badge-blue">Berlangsung</span>
            </div>`);
        });
      }

      const finList = n.recentFinished.filter(f => {
        if (tab === 'PASSED') return f.passed;
        if (tab === 'FAILED') return !f.passed;
        return true;
      }).slice(0, 15);

      finList.forEach(f => {
        const scoreLine = f.module === 'PPPK'
          ? `Skor Total: <strong>${f.totalScore}</strong> (Teknis ${f.twkScore} · Mansoskul ${f.tiuScore} · Wawancara ${f.tkpScore})`
          : `Skor Total: <strong>${f.totalScore}</strong> (TWK ${f.twkScore} · TIU ${f.tiuScore} · TKP ${f.tkpScore})`;
        rows.push(`
          <div class="notif-row ${f.passed ? 'is-passed' : 'is-failed'}">
            <div>
              <span class="badge ${f.module === 'PPPK' ? 'badge-amber' : 'badge-blue'}">${esc(f.module || 'CPNS')}</span>
              <span class="badge ${f.passed ? 'badge-green' : 'badge-red'}">${f.passed ? 'SELESAI · LULUS' : 'SELESAI · TIDAK LULUS'}</span>
              <strong style="margin-left:6px;">${esc(f.fullName)}</strong>
              <span style="font-size:0.82rem;color:#475569;">(@${esc(f.username)})</span>
              <div style="font-size:0.8rem;color:#475569;margin-top:3px;">
                ${scoreLine} · ${formatDateTime(f.createdAt)}
              </div>
            </div>
            <button class="btn btn-outline btn-sm" data-dash-detail="${esc(f.historyId)}">Bedah Hasil</button>
          </div>`);
      });

      feedHtml = rows.length
        ? rows.join('')
        : `<p style="color:#64748b;font-size:0.9rem;padding:10px 0;">Belum ada aktivitas ujian pada kategori ini.</p>`;
    }

    return `
      <section class="notif-panel">
        <div class="section-head" style="margin-bottom:14px;">
          <div>
            <h3><span class="live-dot"></span>Notifikasi Ujian Peserta (Live · CPNS ${sim.tahun} & PPPK ${getPppk().tahun})</h3>
            <p style="font-size:0.82rem;color:#64748b;margin-top:2px;">
              Pembaruan otomatis setiap 30 detik · Passing Grade CPNS: TWK ${sim.pgTwk} · TIU ${sim.pgTiu} · TKP ${sim.pgTkp} · Total ${sim.pgTotal}
            </p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button id="btn-dash-refresh-notif" class="btn btn-outline btn-sm">Segarkan Notif</button>
            <button id="btn-dash-go-simsetting" class="btn btn-primary btn-sm">Update Data Simulasi</button>
          </div>
        </div>

        <div class="grid-4" style="margin-bottom:16px;">
          <div class="stat-tile" style="border-bottom-color:#0ea5e9;padding:14px 16px;">
            <div class="label">Sedang Ujian</div>
            <div class="val" style="font-size:1.5rem;color:#0284c7;">${c.ongoing}</div>
            <div class="sub">Peserta aktif mengerjakan</div>
          </div>
          <div class="stat-tile" style="border-bottom-color:#059669;padding:14px 16px;">
            <div class="label">Selesai · Lulus</div>
            <div class="val" style="font-size:1.5rem;color:#059669;">${c.passed}</div>
            <div class="sub">Memenuhi ambang batas / lulus</div>
          </div>
          <div class="stat-tile" style="border-bottom-color:#dc2626;padding:14px 16px;">
            <div class="label">Selesai · Tidak Lulus</div>
            <div class="val" style="font-size:1.5rem;color:#dc2626;">${c.failed}</div>
            <div class="sub">Belum memenuhi ambang batas</div>
          </div>
          <div class="stat-tile" style="border-bottom-color:#d97706;padding:14px 16px;">
            <div class="label">Total Selesai / Ajuan</div>
            <div class="val" style="font-size:1.5rem;">${c.totalFinished} <span style="font-size:0.85rem;color:#d97706;">(${c.pendingRequests} ajuan)</span></div>
            <div class="sub">Total ujian terekam di server</div>
          </div>
        </div>

        <div class="guide-tabs" style="margin-bottom:12px;">
          <button class="guide-tab ${tab === 'ALL' ? 'active' : ''}" data-ntab="ALL">Semua (${c.ongoing + n.recentFinished.length})</button>
          <button class="guide-tab ${tab === 'ONGOING' ? 'active' : ''}" data-ntab="ONGOING">Sedang Ujian (${c.ongoing})</button>
          <button class="guide-tab ${tab === 'PASSED' ? 'active' : ''}" data-ntab="PASSED">Lulus (${c.passed})</button>
          <button class="guide-tab ${tab === 'FAILED' ? 'active' : ''}" data-ntab="FAILED">Tidak Lulus (${c.failed})</button>
        </div>

        <div class="notif-feed">${feedHtml}</div>
      </section>`;
  }

  function renderDashboard() {
    const sim = getSim();
    const h = state.historyList;
    const attempts = h.length;
    const best = attempts ? Math.max(...h.map(x => x.totalScore)) : 0;
    const passedCount = h.filter(x => x.passed).length;
    const latest = attempts ? h[0] : null;

    return `
      <section class="dash-hero">
        <div>
          <h1>Selamat Datang, ${esc(state.user.fullName)}</h1>
          <p>Latihan simulasi CAT SKD Tahun <strong>${sim.tahun}</strong> (${esc(sim.regulasi)}). Setiap sesi menghasilkan paket 110 soal acak berbeda yang dinilai langsung oleh server.</p>
          <div class="dash-actions">
            <button class="btn btn-success" data-go="/simulasi">Mulai Simulasi CAT</button>
            <button class="btn btn-outline" data-go="/panduan-materi">Buka Panduan & Trik ${sim.tahun}</button>
            ${state.user.isManager ? `<button class="btn btn-warning" data-go="/manajemen">Panel Monitoring</button>` : ''}
          </div>
        </div>
        <div>${renderWorkstationSVG(true)}</div>
      </section>

      ${state.user.isManager ? renderAdminDashboardNotif() : ''}
      ${(state.user.isApprover && !state.user.isManager) ? `
        <section class="card-3d" style="margin-bottom:22px;border-left:5px solid #d97706;">
          <div class="section-head" style="margin-bottom:0;">
            <div>
              <span class="badge badge-amber">AKSES APPROVER AKTIF</span>
              <h3 style="margin-top:6px;">Persetujuan Buka Menu Pendaftar</h3>
              <p style="font-size:0.86rem;color:#475569;margin-top:2px;">
                ${state.approverData
                  ? `Saat ini ada <strong>${state.approverData.summary.pendingRequests}</strong> pendaftar yang menunggu persetujuan buka menu.`
                  : 'Memeriksa antrean pengajuan buka menu...'}
              </p>
            </div>
            <button class="btn btn-warning btn-sm" data-go="/persetujuan">Buka Panel Persetujuan</button>
          </div>
        </section>` : ''}

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
        ${getUserModules().map(m => `<span class="badge ${m === 'PPPK' ? 'badge-amber' : 'badge-blue'}">Modul ${m} Aktif</span>`).join('')}
      </div>

      <section class="grid-4" style="margin-bottom:24px;">
        <div class="stat-tile">
          <div class="label">Total Simulasi</div>
          <div class="val">${attempts}</div>
          <div class="sub">Riwayat tersimpan otomatis</div>
        </div>
        <div class="stat-tile" style="border-bottom-color:#059669;">
          <div class="label">Skor Tertinggi</div>
          <div class="val">${best} <span style="font-size:0.95rem;color:#64748b;">/ 550</span></div>
          <div class="sub">Passing Grade Total: ${sim.pgTotal}</div>
        </div>
        <div class="stat-tile" style="border-bottom-color:#0ea5e9;">
          <div class="label">Lulus Ambang Batas</div>
          <div class="val">${passedCount}</div>
          <div class="sub">TWK ≥${sim.pgTwk} · TIU ≥${sim.pgTiu} · TKP ≥${sim.pgTkp}</div>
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
          <p style="font-size:0.9rem;color:#475569;">Empat Konsensus Kebangsaan, Nasionalisme, Integritas, Bela Negara, dan Bahasa Indonesia evaluatif. Ambang batas: <strong>${sim.pgTwk}</strong>.</p>
        </div>
        <div class="card-soft">
          <span class="badge badge-amber">TIU · 35 Soal</span>
          <h3 style="margin:10px 0 6px;">Intelegensia Umum</h3>
          <p style="font-size:0.9rem;color:#475569;">Penalaran Induktif, Silogisme, Analitis, Deret, Perbandingan 2–3 Data, Soal Cerita, Analogi, Serial, dan Penalaran Matriks 3×3. Ambang batas: <strong>${sim.pgTiu}</strong>.</p>
        </div>
        <div class="card-soft">
          <span class="badge badge-green">TKP · 45 Soal</span>
          <h3 style="margin:10px 0 6px;">Karakteristik Pribadi</h3>
          <p style="font-size:0.9rem;color:#475569;">Pelayanan Publik, Jejaring Kerja, Sosial Budaya, Adaptasi Perkembangan TIK, Profesionalisme, dan Anti Radikalisme. Ambang batas: <strong>${sim.pgTkp}</strong>.</p>
        </div>
      </section>`;
  }

  function renderSimulasiBriefing() {
    const mods = getUserModules();
    const activeMod = syncActiveModule();
    const sim = getSim();
    const pppk = getPppk();
    const pm = state.pppkMeta || { total: 0, counts: { TEKNIS: 0, MANAJERIAL: 0, SOSIOKULTURAL: 0, WAWANCARA: 0 }, jabatanCounts: {} };
    const jabList = Object.keys(pm.jabatanCounts || {}).sort();

    const modSwitcher = mods.length > 1 ? `
      <div class="guide-tabs" style="margin-bottom:18px;">
        <button class="guide-tab ${activeMod === 'CPNS' ? 'active' : ''}" data-simmod="CPNS">Modul CPNS (${sim.tahun})</button>
        <button class="guide-tab ${activeMod === 'PPPK' ? 'active' : ''}" data-simmod="PPPK">Modul PPPK (${pppk.tahun})</button>
      </div>` : '';

    if (activeMod === 'PPPK') {
      const availTeknis = state.selectedPppkJabatan === 'ALL'
        ? (pm.counts.TEKNIS || 0)
        : (pm.jabatanCounts[state.selectedPppkJabatan] || 0);
      const qTek = Math.min(90, availTeknis);
      const qMan = Math.min(25, pm.counts.MANAJERIAL || 0);
      const qSos = Math.min(20, pm.counts.SOSIOKULTURAL || 0);
      const qWaw = Math.min(10, pm.counts.WAWANCARA || 0);
      const estTotal = qTek + qMan + qSos + qWaw;

      return `
        ${modSwitcher}
        <div class="grid-2" style="align-items:start;">
          <section class="card-3d">
            <span class="badge badge-amber">MODUL PPPK · Tahun ${pppk.tahun}</span>
            <h2 style="margin:12px 0 8px;">Simulasi CAT Seleksi Kompetensi PPPK ${pppk.tahun}</h2>
            <p style="color:#475569;font-size:0.94rem;margin-bottom:14px;">
              Acuan: <strong>${esc(pppk.regulasi)}</strong>. Seluruh soal PPPK diambil langsung dari Bank Soal PPPK Tahun ${pppk.tahun} dan diacak berbeda pada setiap sesi.
            </p>

            <div class="form-group">
              <label for="sel-pppk-jabatan">Pilih Jabatan (Kompetensi Teknis)</label>
              <select id="sel-pppk-jabatan" class="input-control">
                <option value="ALL" ${state.selectedPppkJabatan === 'ALL' ? 'selected' : ''}>Semua Jabatan / Umum</option>
                ${jabList.map(j => `<option value="${esc(j)}" ${state.selectedPppkJabatan === j ? 'selected' : ''}>${esc(j)}</option>`).join('')}
              </select>
            </div>

            <div class="table-wrap" style="margin-bottom:18px;">
              <table class="data-table">
                <thead>
                  <tr><th>Kompetensi</th><th>Soal Sesi</th><th>Penilaian</th><th>Ambang Batas</th></tr>
                </thead>
                <tbody>
                  <tr><td><strong>Teknis</strong></td><td>${qTek} / 90</td><td>Benar +5, Salah 0</td><td>${pppk.bankMode === 'PASSING_GRADE' ? pppk.pgTeknis : 'Peringkat'}</td></tr>
                  <tr><td><strong>Manajerial</strong></td><td>${qMan} / 25</td><td>Skala 1–4, Kosong 0</td><td rowspan="2">${pppk.bankMode === 'PASSING_GRADE' ? pppk.pgMansos + ' (Gab.)' : 'Peringkat'}</td></tr>
                  <tr><td><strong>Sosial Kultural</strong></td><td>${qSos} / 20</td><td>Skala 1–4, Kosong 0</td></tr>
                  <tr><td><strong>Wawancara</strong></td><td>${qWaw} / 10</td><td>Skala 1–4, Kosong 0</td><td>${pppk.bankMode === 'PASSING_GRADE' ? pppk.pgWawancara : 'Peringkat'}</td></tr>
                  <tr><td><strong>Total Sesi</strong></td><td><strong>${estTotal} Soal</strong></td><td><strong>Waktu ${pppk.durasiMenit} Menit</strong></td><td><strong>${pppk.bankMode === 'PASSING_GRADE' ? pppk.pgTotal : 'Peringkat Terbaik'}</strong></td></tr>
                </tbody>
              </table>
            </div>
            <button id="btn-start-exam" class="btn btn-warning btn-block" ${estTotal === 0 ? 'disabled' : ''}>
              ${state.pppkMetaFetching && estTotal === 0
                ? 'Memuat data Bank Soal PPPK...'
                : (estTotal === 0
                    ? 'Bank Soal PPPK Tahun ' + pppk.tahun + ' Belum Tersedia'
                    : 'Mulai Ujian CAT PPPK ' + pppk.tahun + ' Sekarang')}
            </button>
          </section>

          <section class="card-soft">
            <div style="margin-bottom:16px;">${renderWorkstationSVG(true)}</div>
            <h3 style="margin-bottom:10px;">Ketentuan Simulasi PPPK</h3>
            <ul class="materi-list">
              <li>Durasi pengerjaan standar <strong>${pppk.durasiMenit} menit</strong> untuk maksimal 145 butir soal.</li>
              <li>Kompetensi Teknis menggunakan sistem benar <strong>+5</strong> dan salah <strong>0</strong>.</li>
              <li>Kompetensi Manajerial, Sosial Kultural, dan Wawancara memakai 4 opsi jawaban (A–D) dengan bobot skor <strong>1–4</strong>.</li>
              <li>Seluruh soal berasal murni dari <strong>BankSoalPPPK</strong> sehingga setiap kali mengulang soal akan diacak dari kumpulan soal yang belum pernah dikerjakan.</li>
            </ul>
          </section>
        </div>`;
    }

    const cm = state.cpnsMeta || { total: 0, TWK: 0, TIU: 0, TKP: 0 };
    const qTwk = Math.min(30, cm.TWK || 0);
    const qTiu = Math.min(35, cm.TIU || 0);
    const qTkp = Math.min(45, cm.TKP || 0);
    const estCpnsTotal = qTwk + qTiu + qTkp;

    return `
      ${modSwitcher}
      <div class="grid-2" style="align-items:start;">
        <section class="card-3d">
          <span class="badge badge-blue">MODUL CPNS · Tahun ${sim.tahun}</span>
          <h2 style="margin:12px 0 8px;">Persiapan Simulasi SKD CPNS ${sim.tahun}</h2>
          <p style="color:#475569;font-size:0.94rem;margin-bottom:18px;">
            Acuan aktif: <strong>${esc(sim.regulasi)}</strong>. Seluruh soal CPNS diambil langsung dari Bank Soal Tahun ${sim.tahun} dan diacak berbeda pada setiap sesi.
          </p>
          <div class="table-wrap" style="margin-bottom:20px;">
            <table class="data-table">
              <thead>
                <tr><th>Subtes</th><th>Soal Sesi</th><th>Penilaian</th><th>Passing Grade</th></tr>
              </thead>
              <tbody>
                <tr><td><strong>TWK</strong></td><td>${qTwk} / 30</td><td>Benar +5, Salah 0</td><td>${sim.pgTwk} / 150</td></tr>
                <tr><td><strong>TIU</strong></td><td>${qTiu} / 35</td><td>Benar +5, Salah 0</td><td>${sim.pgTiu} / 175</td></tr>
                <tr><td><strong>TKP</strong></td><td>${qTkp} / 45</td><td>Skala 1–5, Kosong 0</td><td>${sim.pgTkp} / 225</td></tr>
                <tr><td><strong>Total</strong></td><td><strong>${estCpnsTotal} Soal</strong></td><td><strong>Waktu ${sim.durasiMenit} Menit</strong></td><td><strong>${sim.pgTotal} / 550</strong></td></tr>
              </tbody>
            </table>
          </div>
          <button id="btn-start-exam" class="btn btn-primary btn-block" ${estCpnsTotal === 0 ? 'disabled' : ''}>
            ${state.pppkMetaFetching && estCpnsTotal === 0
              ? 'Memuat data Bank Soal CPNS...'
              : (estCpnsTotal === 0
                  ? 'Bank Soal CPNS Tahun ' + sim.tahun + ' Belum Tersedia'
                  : 'Mulai Ujian CAT CPNS ' + sim.tahun + ' Sekarang')}
          </button>
        </section>
        <section class="card-soft">
          <div style="margin-bottom:16px;">${renderWorkstationSVG(true)}</div>
          <h3 style="margin-bottom:10px;">Tata Tertib Simulasi CPNS</h3>
          <ul class="materi-list">
            <li>Waktu hitung mundur berjalan <strong>${sim.durasiMenit} menit</strong> secara otomatis.</li>
            <li>Kelulusan mensyaratkan nilai minimal di setiap subtes (TWK ≥ ${sim.pgTwk}, TIU ≥ ${sim.pgTiu}, TKP ≥ ${sim.pgTkp}) serta skor keseluruhan minimal <strong>${sim.pgTotal}</strong>.</li>
            <li>Gunakan panel navigasi 110 nomor di kanan layar untuk berpindah antar subtes dengan cepat.</li>
            <li>Jika halaman dimuat ulang saat tes berlangsung, progres jawaban dan sisa waktu tetap aman.</li>
            <li>Skor akhir dan pembahasan lengkap otomatis tersimpan di menu <strong>Riwayat Skor</strong>.</li>
          </ul>
        </section>
      </div>`;
  }
  // ==========================================================================
  // VIEW: RUANG UJIAN CAT (UPDATE DOM PARSIAL = 0 LAG)
  // ==========================================================================

function renderExamRoom() {
    const ex = state.exam;
    const isPppk = ex.module === 'PPPK';
    const subFilters = isPppk
      ? [['ALL', 'Semua'], ['TEKNIS', 'Teknis'], ['MANAJERIAL', 'Manaj'], ['SOSIOKULTURAL', 'Soskul'], ['WAWANCARA', 'Wawan']]
      : [['ALL', 'Semua'], ['TWK', 'TWK'], ['TIU', 'TIU'], ['TKP', 'TKP']];
    const totalQ = ex.questions.length;
    const answeredCount = Object.keys(ex.answers).length;
    const remSec = getRemainingSeconds();

    return `
      <div class="cat-shell">
        <header class="cat-header">
          <div class="cat-header-inner">
            <div class="cat-meta">
              <strong style="font-size:1rem;">${isPppk ? 'CAT SELEKSI PPPK ' + getPppk().tahun : 'CAT SKD CPNS ' + getSim().tahun}</strong>
              <span class="cat-chip">Peserta: ${esc(state.user.fullName)}</span>
              <span class="cat-chip" style="color:#86efac;">Dijawab: <b id="exam-ans-cnt">${answeredCount}</b>/${totalQ}</span>
              <span class="cat-chip" style="color:#fca5a5;">Belum: <b id="exam-unans-cnt">${totalQ - answeredCount}</b></span>
              <span class="cat-chip" style="color:${(ex.violations || 0) > 0 ? '#fca5a5' : '#93c5fd'};">
                Fokus: <b id="exam-viol-cnt">${(ex.violations || 0) > 0 ? `Peringatan ${ex.violations}/${ex.maxViolations || 3}` : 'Aman'}</b>
              </span>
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
            <div class="nav-subfilter" style="grid-template-columns:repeat(${subFilters.length},1fr);">
              ${subFilters.map(([sf, lbl]) => `
                <button type="button" class="subf-btn ${state.navSubFilter === sf ? 'active' : ''}" data-subf="${sf}">
                  ${lbl}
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
    const badgeCls = (q.subtes === 'TWK' || q.subtes === 'TEKNIS') ? 'badge-blue'
      : (q.subtes === 'TIU' || q.subtes === 'MANAJERIAL') ? 'badge-amber'
      : (q.subtes === 'TKP' || q.subtes === 'SOSIOKULTURAL') ? 'badge-green' : 'badge-slate';

    return `
      <div class="question-head">
        <div class="question-num">Soal Nomor ${q.no} dari ${totalQ}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <span class="badge ${badgeCls}">${esc(q.subtes)}</span>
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

const EXAM_MAX_VIOLATIONS = 3;
  let examLockActive = false;
  let examLockGraceUntil = 0;
  let lastViolationMs = 0;
  let lastShortcutToastMs = 0;

  function supportsFullscreen() {
    const el = document.documentElement;
    return Boolean(el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen);
  }

  function isInFullscreen() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement);
  }

  function requestExamFullscreen() {
    const el = document.documentElement;
    try {
      const fn = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
      if (fn) {
        const res = fn.call(el);
        if (res && typeof res.catch === 'function') res.catch(() => {});
      }
    } catch {}
  }

  function exitExamFullscreen() {
    try {
      if (!isInFullscreen()) return;
      const fn = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
      if (fn) {
        const res = fn.call(document);
        if (res && typeof res.catch === 'function') res.catch(() => {});
      }
    } catch {}
  }

  function removeLockOverlay() {
    document.getElementById('exam-lock-overlay')?.remove();
  }

  function showExamLockOverlay(title, desc, isViolation = true) {
    removeLockOverlay();
    if (!state.exam) return;
    const v = state.exam.violations || 0;
    const maxV = state.exam.maxViolations || EXAM_MAX_VIOLATIONS;

    const div = document.createElement('div');
    div.id = 'exam-lock-overlay';
    div.className = 'exam-lock-overlay';
    div.innerHTML = `
      <div class="exam-lock-card">
        <span class="badge ${isViolation ? 'badge-red' : 'badge-amber'}" style="margin-bottom:10px;">
          ${isViolation ? `PERINGATAN PELANGGARAN ${v} / ${maxV}` : 'MODE FOKUS UJIAN WAJIB'}
        </span>
        <h2>${esc(title)}</h2>
        <p>${esc(desc)}</p>
        ${isViolation ? `<p style="color:#dc2626;font-weight:700;font-size:0.88rem;">Jika mencapai ${maxV} kali pelanggaran, ujian otomatis dihentikan dan jawaban langsung dikumpulkan.</p>` : ''}
        <button type="button" id="btn-resume-lockdown" class="btn btn-primary btn-block" style="margin-top:14px;">
          Kembali Fokus & Aktifkan Layar Penuh
        </button>
      </div>`;
    document.body.appendChild(div);

    document.getElementById('btn-resume-lockdown')?.addEventListener('click', () => {
      examLockGraceUntil = Date.now() + 1500;
      requestExamFullscreen();
      removeLockOverlay();
    });
  }

  function recordExamViolation(reason) {
    if (!examLockActive || !state.exam || state.examSubmitting) return;
    const now = Date.now();
    if (now < examLockGraceUntil) return;
    // Debounce 2 detik agar 1 tindakan (misal Alt+Tab) tidak terhitung ganda
    if (now - lastViolationMs < 2000) return;
    lastViolationMs = now;

    const maxV = state.exam.maxViolations || EXAM_MAX_VIOLATIONS;
    state.exam.violations = (state.exam.violations || 0) + 1;
    persistExam();

    const elCnt = document.getElementById('exam-viol-cnt');
    if (elCnt) {
      elCnt.textContent = `Peringatan ${state.exam.violations}/${maxV}`;
      if (elCnt.parentElement) elCnt.parentElement.style.color = '#fca5a5';
    }

    if (state.exam.violations >= maxV) {
      removeLockOverlay();
      toast(`Pelanggaran fokus ke-${maxV} (${reason}). Ujian dihentikan dan dikumpulkan otomatis.`, 'err');
      executeSubmitExam(true);
      return;
    }

    showExamLockOverlay(
      'Fokus Ujian Terganggu!',
      `Sistem mendeteksi: ${reason}. Selama ujian berlangsung, Anda dilarang membuka tab lain, aplikasi lain, atau keluar dari mode Layar Penuh.`,
      true
    );
  }

  function onExamVisibilityChange() {
    if (document.hidden) recordExamViolation('Berpindah tab atau meminimalkan jendela browser');
  }

  function onExamWindowBlur() {
    setTimeout(() => {
      if (examLockActive && !document.hasFocus()) {
        recordExamViolation('Keluar dari jendela ujian / membuka aplikasi lain');
      }
    }, 150);
  }

  function onExamFullscreenChange() {
    if (examLockActive && supportsFullscreen() && !isInFullscreen()) {
      recordExamViolation('Keluar dari mode Layar Penuh (Fullscreen)');
    }
  }

  function onExamBlockEvent(e) {
    if (!examLockActive) return;
    e.preventDefault();
  }

  function onExamKeydown(e) {
    if (!examLockActive) return;
    const k = String(e.key || '').toLowerCase();
    const ctrl = e.ctrlKey || e.metaKey;

    const isDevtools = (k === 'f12') || (ctrl && e.shiftKey && ['i', 'j', 'c', 'k'].includes(k));
    const isBlockedCtrl = ctrl && ['c', 'v', 'x', 'a', 's', 'p', 'u', 'f', 'h', 'r', 't', 'n', 'w'].includes(k);
    const isBlockedNav = (k === 'f5') || (k === 'printscreen') || (e.altKey && (k === 'arrowleft' || k === 'arrowright' || k === 'tab'));

    if (isDevtools || isBlockedCtrl || isBlockedNav) {
      e.preventDefault();
      e.stopPropagation();
      const now = Date.now();
      if (now - lastShortcutToastMs > 2500) {
        lastShortcutToastMs = now;
        toast('Pintasan keyboard dan penyalinan dinonaktifkan selama simulasi ujian.', 'err');
      }
    }
  }

  function onExamBeforeUnload(e) {
    if (!examLockActive || state.examSubmitting) return;
    e.preventDefault();
    e.returnValue = '';
  }

  function activateExamLockdown() {
    document.body.classList.add('exam-locked-mode');
    examLockGraceUntil = Date.now() + 2000;

    if (!examLockActive) {
      examLockActive = true;
      document.addEventListener('visibilitychange', onExamVisibilityChange);
      window.addEventListener('blur', onExamWindowBlur);
      document.addEventListener('fullscreenchange', onExamFullscreenChange);
      document.addEventListener('webkitfullscreenchange', onExamFullscreenChange);
      document.addEventListener('contextmenu', onExamBlockEvent);
      document.addEventListener('copy', onExamBlockEvent);
      document.addEventListener('cut', onExamBlockEvent);
      document.addEventListener('paste', onExamBlockEvent);
      document.addEventListener('dragstart', onExamBlockEvent);
      document.addEventListener('selectstart', onExamBlockEvent);
      document.addEventListener('keydown', onExamKeydown, true);
      window.addEventListener('beforeunload', onExamBeforeUnload);
    }

    // Jika halaman dimuat ulang dan belum fullscreen, kunci layar sampai klik masuk Fullscreen
    if (supportsFullscreen() && !isInFullscreen()) {
      showExamLockOverlay(
        'Aktifkan Mode Layar Penuh',
        'Untuk menjaga kejujuran dan fokus pengerjaan, tekan tombol di bawah agar layar ujian terkunci penuh sebelum melanjutkan.',
        false
      );
    }
  }

  function deactivateExamLockdown(shouldExitFs = false) {
    examLockActive = false;
    document.body.classList.remove('exam-locked-mode');
    removeLockOverlay();
    document.removeEventListener('visibilitychange', onExamVisibilityChange);
    window.removeEventListener('blur', onExamWindowBlur);
    document.removeEventListener('fullscreenchange', onExamFullscreenChange);
    document.removeEventListener('webkitfullscreenchange', onExamFullscreenChange);
    document.removeEventListener('contextmenu', onExamBlockEvent);
    document.removeEventListener('copy', onExamBlockEvent);
    document.removeEventListener('cut', onExamBlockEvent);
    document.removeEventListener('paste', onExamBlockEvent);
    document.removeEventListener('dragstart', onExamBlockEvent);
    document.removeEventListener('selectstart', onExamBlockEvent);
    document.removeEventListener('keydown', onExamKeydown, true);
    window.removeEventListener('beforeunload', onExamBeforeUnload);
    if (shouldExitFs) exitExamFullscreen();
  }

  async function executeSubmitExam(isAutoViolation = false) {
    if (!state.exam || state.examSubmitting) return;
    state.examSubmitting = true;
    stopExamTimer();
    deactivateExamLockdown(false);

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
      state.examSubmitting = false;
      persistExam();
      closeModal();
      exitExamFullscreen();

      state.activeDetail = res.result;
      state.detailReviewFilter = 'ALL';
      state.historyLoaded = false;
      sessionStorage.removeItem(STORAGE_HIST);
      toast(
        isAutoViolation
          ? 'Ujian dihentikan otomatis karena batas pelanggaran fokus tercapai. Nilai Anda telah direkam.'
          : 'Ujian selesai! Skor Anda telah terekam.',
        isAutoViolation ? 'err' : 'ok'
      );
      navigate('/hasil-ujian', true);
    } catch (err) {
      state.examSubmitting = false;
      closeModal();
      const msg = String((err && err.message) || '');
      if (msg.includes('sudah diselesaikan') || msg.includes('tidak ditemukan') || msg.includes('Sesi tidak valid')) {
        state.exam = null;
        persistExam();
        deactivateExamLockdown(true);
        toast(msg, 'info');
        navigate('/riwayat', true);
        return;
      }
      toast(msg || 'Gagal mengumpulkan ujian.', 'err');
      startExamTimer();
      activateExamLockdown();
    }
  }

  // ==========================================================================
  // VIEW: PANDUAN MATERI, RIWAYAT, DETAIL, AKUN, MONITORING
  // ==========================================================================

function renderPanduanMateri() {
    const mods = getUserModules();
    if (!mods.includes(state.guideModule)) state.guideModule = mods[0];
    const activeMod = state.guideModule;
    const tab = state.guideTab;

    const modSwitcher = mods.length > 1 ? `
      <div class="guide-tabs" style="margin-bottom:14px;">
        <button class="guide-tab ${activeMod === 'CPNS' ? 'active' : ''}" data-gmod="CPNS">Panduan & Trik CPNS</button>
        <button class="guide-tab ${activeMod === 'PPPK' ? 'active' : ''}" data-gmod="PPPK">Panduan & Trik PPPK</button>
      </div>` : '';

    if (activeMod === 'PPPK') {
      const P = window.PPPK_MATERI_2026;
      if (!P) {
        return `<div class="card-soft">Data panduan PPPK belum termuat. Silakan tekan Ctrl + Shift + R.</div>`;
      }
      const validPppkTabs = ['ringkasan', 'teknis', 'manajerial', 'sosiokultural', 'wawancara', 'waktu'];
      const pTab = validPppkTabs.includes(tab) ? tab : 'ringkasan';
      let content = '';

      if (pTab === 'ringkasan') {
        content = `
          <div class="card-3d" style="margin-bottom:20px;">
            <h3 style="margin-bottom:10px;">Struktur & Penilaian Seleksi Kompetensi PPPK (${P.ringkasan.aturan})</h3>
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Komponen</th><th>Jumlah</th><th>Sistem Skor</th><th>Maks</th><th>Fokus Utama</th></tr></thead>
                <tbody>
                  ${P.ringkasan.struktur.map(r => `
                    <tr>
                      <td><strong>${esc(r.subtes)}</strong></td><td>${esc(r.jumlah)}</td><td>${esc(r.skorBenar)}</td>
                      <td><span class="badge badge-amber">${r.maks}</span></td><td>${esc(r.fokus)}</td>
                    </tr>`).join('')}
                </tbody>
              </table>
            </div>
            <p style="font-size:0.8rem;color:#64748b;margin-top:10px;">*Khusus jabatan Pengelola Umum Operasional, Kompetensi Teknis berjumlah 45 soal sehingga total 100 soal (skor maksimal 445).</p>
          </div>
          <div class="card-soft">
            <h3 style="margin-bottom:12px;">Perbedaan Penting PPPK vs CPNS Agar Tidak Salah Strategi</h3>
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Aspek</th><th>CPNS (SKD)</th><th>PPPK (Seleksi Kompetensi)</th></tr></thead>
                <tbody>
                  ${P.ringkasan.perbandingan.map(b => `
                    <tr>
                      <td><strong>${esc(b.aspek)}</strong></td>
                      <td style="color:#64748b;">${esc(b.cpns)}</td>
                      <td><strong>${esc(b.pppk)}</strong></td>
                    </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>`;
      } else if (pTab === 'teknis' || pTab === 'manajerial' || pTab === 'sosiokultural' || pTab === 'wawancara') {
        content = P[pTab].map(it => `
          <article class="card-soft" style="margin-bottom:16px;">
            <h3 style="color:#92400e;margin-bottom:6px;">${esc(it.judul)}</h3>
            <p style="font-size:0.93rem;color:#334155;">${esc(it.inti)}</p>
            <ul class="materi-list">${it.poin.map(p => `<li>${esc(p)}</li>`).join('')}</ul>
            <div class="trick-box" style="border-left-color:#d97706;background:#fffbeb;"><strong>${esc(it.trik)}</strong></div>
          </article>`).join('');
      } else {
        content = `
          <div class="card-3d">
            <h3 style="margin-bottom:12px;">Strategi Manajemen 130 Menit untuk 145 Soal PPPK</h3>
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Alokasi Waktu</th><th>Urutan Pengerjaan</th><th>Target Kecepatan</th><th>Alasan Taktis</th></tr></thead>
                <tbody>
                  ${P.strategiWaktu.map(w => `
                    <tr>
                      <td><strong>${esc(w.tahap)}</strong></td><td><span class="badge badge-amber">${esc(w.subtes)}</span></td>
                      <td>${esc(w.target)}</td><td>${esc(w.alasan)}</td>
                    </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>`;
      }

      return `
        <div class="section-head">
          <div>
            <h2>Panduan Materi & Trik PPPK</h2>
            <p style="font-size:0.86rem;color:#64748b;">Panduan terstruktur untuk menaklukkan Kompetensi Teknis, Manajerial, Sosial Kultural, dan Wawancara CAT.</p>
          </div>
          <button class="btn btn-warning btn-sm" id="btn-guide-go-pppk">Latihan Simulasi PPPK</button>
        </div>
        ${modSwitcher}
        <div class="guide-tabs">
          <button class="guide-tab ${pTab === 'ringkasan' ? 'active' : ''}" data-gtab="ringkasan">Struktur & Penilaian</button>
          <button class="guide-tab ${pTab === 'teknis' ? 'active' : ''}" data-gtab="teknis">Kompetensi Teknis</button>
          <button class="guide-tab ${pTab === 'manajerial' ? 'active' : ''}" data-gtab="manajerial">Manajerial (8 Aspek)</button>
          <button class="guide-tab ${pTab === 'sosiokultural' ? 'active' : ''}" data-gtab="sosiokultural">Sosial Kultural</button>
          <button class="guide-tab ${pTab === 'wawancara' ? 'active' : ''}" data-gtab="wawancara">Wawancara CAT</button>
          <button class="guide-tab ${pTab === 'waktu' ? 'active' : ''}" data-gtab="waktu">Strategi 130 Menit</button>
        </div>
        ${content}`;
    }

    // === PANDUAN MODUL CPNS ===
    const M = window.CAT_MATERI_2026;
    const validCpnsTabs = ['ringkasan', 'twk', 'tiu', 'tkp', 'waktu'];
    const cTab = validCpnsTabs.includes(tab) ? tab : 'ringkasan';
    let content = '';

    if (cTab === 'ringkasan') {
      content = `
        <div class="card-3d" style="margin-bottom:20px;">
          <h3 style="margin-bottom:10px;">Struktur & Ambang Batas Resmi (${M.ringkasan.aturan})</h3>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Subtes</th><th>Jumlah</th><th>Sistem Skor</th><th>Maks</th><th>Passing Grade</th><th>Fokus Utama</th></tr></thead>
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
          <h3 style="margin-bottom:12px;">6 Perubahan Utama Kisi-Kisi SKD Terbaru</h3>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Subtes</th><th>Kisi-Kisi Sebelumnya</th><th>Kisi-Kisi Terbaru</th><th>Implikasi Belajar</th></tr></thead>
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
    } else if (cTab === 'twk' || cTab === 'tiu' || cTab === 'tkp') {
      content = M[cTab].map(it => `
        <article class="card-soft" style="margin-bottom:16px;">
          <h3 style="color:#1e3a8a;margin-bottom:6px;">${esc(it.judul)}</h3>
          <p style="font-size:0.93rem;color:#334155;">${esc(it.inti)}</p>
          <ul class="materi-list">${it.poin.map(p => `<li>${esc(p)}</li>`).join('')}</ul>
          <div class="trick-box"><strong>${esc(it.trik)}</strong></div>
        </article>`).join('');
    } else {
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
        <div>
          <h2>Panduan Materi & Trik SKD CPNS</h2>
          <p style="font-size:0.86rem;color:#64748b;">Ringkasan materi, rumus cepat, dan strategi pengerjaan TWK, TIU, dan TKP.</p>
        </div>
        <button class="btn btn-primary btn-sm" id="btn-guide-go-cpns">Latihan Simulasi CPNS</button>
      </div>
      ${modSwitcher}
      <div class="guide-tabs">
        <button class="guide-tab ${cTab === 'ringkasan' ? 'active' : ''}" data-gtab="ringkasan">Peta Kisi-Kisi</button>
        <button class="guide-tab ${cTab === 'twk' ? 'active' : ''}" data-gtab="twk">Materi & Trik TWK</button>
        <button class="guide-tab ${cTab === 'tiu' ? 'active' : ''}" data-gtab="tiu">Materi & Trik TIU</button>
        <button class="guide-tab ${cTab === 'tkp' ? 'active' : ''}" data-gtab="tkp">Rumus Poin 5 TKP</button>
        <button class="guide-tab ${cTab === 'waktu' ? 'active' : ''}" data-gtab="waktu">Strategi 100 Menit</button>
      </div>
      ${content}`;
  }

function renderHistoryView() {
    const sim = getSim();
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
                    <tr><th>Tanggal & Modul</th><th>TWK / Teknis</th><th>TIU / Mansoskul</th><th>TKP / Wawancara</th><th>Total</th><th>Status</th><th>Durasi</th><th>Aksi</th></tr>
                  </thead>
                  <tbody>
                    ${list.map(item => {
                      const isP = item.module === 'PPPK';
                      const maxTot = isP ? ((item.scoreDetail && item.scoreDetail.maxScore) || 670) : 550;
                      return `
                        <tr>
                          <td>
                            <span class="badge ${isP ? 'badge-amber' : 'badge-blue'}" style="margin-right:6px;">${esc(item.module || 'CPNS')}</span>
                            ${formatDateTime(item.createdAt)}
                          </td>
                          <td><span class="badge ${isP ? 'badge-slate' : (item.twkScore >= sim.pgTwk ? 'badge-green' : 'badge-red')}">${isP ? 'Teknis: ' : ''}${item.twkScore}</span></td>
                          <td><span class="badge ${isP ? 'badge-slate' : (item.tiuScore >= sim.pgTiu ? 'badge-green' : 'badge-red')}">${isP ? 'Mansos: ' : ''}${item.tiuScore}</span></td>
                          <td><span class="badge ${isP ? 'badge-slate' : (item.tkpScore >= sim.pgTkp ? 'badge-green' : 'badge-red')}">${isP ? 'Wawan: ' : ''}${item.tkpScore}</span></td>
                          <td><strong>${item.totalScore}</strong> / ${maxTot}</td>
                          <td><span class="badge ${item.passed ? 'badge-green' : 'badge-red'}">${item.passed ? (isP ? 'SELESAI / LULUS' : 'LULUS PG') : 'BELUM LULUS'}</span></td>
                          <td>${formatDurationLabel(item.durationSec)}</td>
                          <td><button class="btn btn-outline btn-sm" data-open-detail="${esc(item.historyId)}">Lihat Pembahasan</button></td>
                        </tr>`;
                    }).join('')}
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

    const isPppk = d.module === 'PPPK';
    const sd = d.scoreDetail || {};
    const sim = getSim();
    const pg = d.passingGrade || (isPppk
      ? { TEKNIS: 0, MANSOS: 0, WAWANCARA: 0, TOTAL: 0, MODE: 'RANKING' }
      : { TWK: sim.pgTwk, TIU: sim.pgTiu, TKP: sim.pgTkp, TOTAL: sim.pgTotal });

    const f = state.detailReviewFilter;
    const filtered = (d.review || []).filter(r => {
      if (f === 'ALL') return true;
      if (f === 'WRONG') {
        if (r.subtes === 'TKP') return r.earned < 5;
        if (r.subtes === 'MANAJERIAL' || r.subtes === 'SOSIOKULTURAL' || r.subtes === 'WAWANCARA') return r.earned < 4;
        return r.earned === 0;
      }
      return r.subtes === f;
    });

    const filterTabs = isPppk
      ? [['ALL', `Semua (${(d.review || []).length})`], ['WRONG', 'Perlu Evaluasi'], ['TEKNIS', 'Teknis'], ['MANAJERIAL', 'Manajerial'], ['SOSIOKULTURAL', 'Soskul'], ['WAWANCARA', 'Wawancara']]
      : [['ALL', `Semua (${(d.review || []).length})`], ['WRONG', 'Perlu Evaluasi'], ['TWK', 'TWK'], ['TIU', 'TIU'], ['TKP', 'TKP']];

    const scoreCardsHtml = isPppk ? `
      <section class="grid-4" style="margin-bottom:22px;">
        <div class="stat-tile" style="border-bottom-color:#2563eb;">
          <div class="label">Kompetensi Teknis</div>
          <div class="val">${d.twkScore} <span style="font-size:0.9rem;color:#64748b;">/ ${sd.maxTeknis || 450}</span></div>
          <div class="sub">${pg.MODE === 'PASSING_GRADE' ? 'PG: ' + (pg.TEKNIS || 0) : 'Sistem Peringkat'} · Jabatan: ${esc(sd.jabatan || 'ALL')}</div>
        </div>
        <div class="stat-tile" style="border-bottom-color:#d97706;">
          <div class="label">Manajerial & Soskul</div>
          <div class="val">${d.tiuScore} <span style="font-size:0.9rem;color:#64748b;">/ ${sd.maxMansos || 180}</span></div>
          <div class="sub">Manajerial ${sd.manajerial || 0} · Soskul ${sd.sosiokultural || 0}</div>
        </div>
        <div class="stat-tile" style="border-bottom-color:#059669;">
          <div class="label">Wawancara CAT</div>
          <div class="val">${d.tkpScore} <span style="font-size:0.9rem;color:#64748b;">/ ${sd.maxWawancara || 40}</span></div>
          <div class="sub">${pg.MODE === 'PASSING_GRADE' ? 'PG: ' + (pg.WAWANCARA || 0) : 'Skala bobot 1–4'}</div>
        </div>
        <div class="stat-tile" style="border-bottom-color:${d.passed ? '#059669' : '#dc2626'};">
          <div class="label">Total Skor PPPK</div>
          <div class="val">${d.totalScore} <span style="font-size:0.9rem;color:#64748b;">/ ${sd.maxScore || 670}</span></div>
          <div class="sub">
            <span class="badge ${d.passed ? 'badge-green' : 'badge-red'}">${d.passed ? (pg.MODE === 'PASSING_GRADE' ? 'MEMENUHI PG' : 'SELESAI (PERINGKAT)') : 'BELUM MEMENUHI PG'}</span>
          </div>
        </div>
      </section>` : `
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
          <div class="sub">
            Ambang batas total: ${pg.TOTAL || sim.pgTotal} ·
            <span class="badge ${d.passed ? 'badge-green' : 'badge-red'}">${d.passed ? 'MEMENUHI PG' : 'BELUM MEMENUHI PG'}</span>
          </div>
        </div>
      </section>`;

    return `
      <div class="section-head">
        <div>
          <h2>Hasil & Pembahasan Simulasi <span class="badge ${isPppk ? 'badge-amber' : 'badge-blue'}" style="vertical-align:middle;">${isPppk ? 'MODUL PPPK' : 'MODUL CPNS'}</span></h2>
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

      ${scoreCardsHtml}

      <div class="guide-tabs">
        ${filterTabs.map(([k, lbl]) => `
          <button class="guide-tab ${f === k ? 'active' : ''}" data-rfilter="${k}">${lbl}</button>`).join('')}
      </div>

      <div>
        ${filtered.map(r => {
          const isWeighted = ['TKP', 'MANAJERIAL', 'SOSIOKULTURAL', 'WAWANCARA'].includes(r.subtes);
          const maxPt = r.subtes === 'TKP' ? '5' : '4';
          const cardCls = isWeighted ? 'is-tkp' : (r.earned > 0 ? 'is-correct' : 'is-wrong');
          return `
            <article class="review-card ${cardCls}">
              <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
                <div><strong>No. ${r.no}</strong> <span class="badge badge-slate" style="margin-left:6px;">${esc(r.subtes)} · ${esc(r.submateri)}</span></div>
                <div>
                  <span class="badge ${r.earned > 0 ? 'badge-green' : 'badge-red'}">Skor: +${r.earned}</span>
                  <span class="badge badge-blue">Jawaban Anda: ${esc(r.chosen)}</span>
                  <span class="badge badge-green">${isWeighted ? 'Poin ' + maxPt : 'Kunci'}: ${esc(r.correctKey)}</span>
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
                      ${isWeighted ? `<span class="badge badge-slate">Bobot ${o.score}</span>` : ''}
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
function renderApproverRows(users) {
    const q = state.approverSearch.toLowerCase();
    const filtered = users.filter(u => {
      const matchTxt = u.fullName.toLowerCase().includes(q) || u.username.toLowerCase().includes(q);
      const matchStatus = state.approverFilter === 'ALL' || u.menuStatus === state.approverFilter;
      return matchTxt && matchStatus;
    });
    if (filtered.length === 0) {
      return `<tr><td colspan="4" style="text-align:center;color:#64748b;padding:24px;">Tidak ada pendaftar pada filter ini.</td></tr>`;
    }
    return filtered.map(u => {
      const isSelf = state.user && u.userId === state.user.userId;
      return `
        <tr>
          <td>
            <strong>${esc(u.fullName)}</strong><br/>
            <span style="font-size:0.8rem;color:#64748b;">@${esc(u.username)}</span>
            <div style="margin-top:4px;display:flex;gap:4px;flex-wrap:wrap;">
              ${(u.modules || ['CPNS']).map(m => `<span class="badge ${m === 'PPPK' ? 'badge-amber' : 'badge-blue'}">${m}</span>`).join('')}
              ${u.isApprover ? '<span class="badge badge-green">APPROVER</span>' : ''}
            </div>
          </td>
          <td>
            ${u.menuStatus === 'APPROVED' ? '<span class="badge badge-green">TERBUKA</span>'
              : u.menuStatus === 'REQUESTED' ? '<span class="badge badge-amber">MENGAJUKAN</span>'
              : '<span class="badge badge-slate">TERKUNCI</span>'}
          </td>
          <td style="font-size:0.84rem;color:#475569;">${formatDateTime(u.requestedAt || u.createdAt)}</td>
          <td>
            ${isSelf
              ? '<span style="font-size:0.8rem;color:#64748b;">Akun Anda</span>'
              : (u.menuStatus !== 'APPROVED'
                  ? `<button class="btn btn-success btn-sm" data-app-menu="${esc(u.userId)}" data-status="APPROVED">Setujui & Buka Menu</button>`
                  : (u.isApprover
                      ? '<span style="font-size:0.8rem;color:#64748b;">Sesama Approver</span>'
                      : `<button class="btn btn-outline btn-sm" data-app-menu="${esc(u.userId)}" data-status="LOCKED">Kunci Menu</button>`))}
          </td>
        </tr>`;
    }).join('');
  }

  function renderApproverView() {
    if (!(state.user && (state.user.isApprover || state.user.isManager))) return '';
    const d = state.approverData;
    if (!d) return `<div class="card-3d" style="text-align:center;padding:42px;color:#64748b;">Memuat daftar pengajuan buka menu...</div>`;

    return `
      <div class="section-head">
        <div>
          <h2>Panel Persetujuan Buka Menu (Approver)</h2>
          <p style="font-size:0.86rem;color:#64748b;">Setujui pengajuan buka menu bagi pendaftar baru agar dapat langsung mengikuti simulasi CAT.</p>
        </div>
        <button id="btn-app-refresh" class="btn btn-outline btn-sm">Segarkan Antrean</button>
      </div>

      <section class="grid-4" style="margin-bottom:22px;">
        <div class="stat-tile"><div class="label">Total Peserta</div><div class="val">${d.summary.totalUsers}</div></div>
        <div class="stat-tile" style="border-bottom-color:#d97706;"><div class="label">Menunggu Persetujuan</div><div class="val" style="color:#d97706;">${d.summary.pendingRequests}</div></div>
        <div class="stat-tile" style="border-bottom-color:#059669;"><div class="label">Menu Terbuka</div><div class="val">${d.summary.approvedUsers}</div></div>
        <div class="stat-tile" style="border-bottom-color:#64748b;"><div class="label">Belum Mengajukan / Terkunci</div><div class="val">${d.summary.lockedUsers}</div></div>
      </section>

      <section class="card-3d">
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px;">
          <input id="app-search-input" class="input-control" style="max-width:300px;" placeholder="Cari nama atau username..." value="${esc(state.approverSearch)}" />
          <select id="app-status-filter" class="input-control" style="max-width:240px;">
            <option value="REQUESTED" ${state.approverFilter === 'REQUESTED' ? 'selected' : ''}>Mengajukan Buka Menu (${d.summary.pendingRequests})</option>
            <option value="ALL" ${state.approverFilter === 'ALL' ? 'selected' : ''}>Semua Peserta</option>
            <option value="APPROVED" ${state.approverFilter === 'APPROVED' ? 'selected' : ''}>Sudah Terbuka</option>
            <option value="LOCKED" ${state.approverFilter === 'LOCKED' ? 'selected' : ''}>Terkunci</option>
          </select>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Peserta & Modul</th><th>Status Menu</th><th>Waktu Daftar / Ajuan</th><th>Tindakan</th></tr></thead>
            <tbody id="app-user-tbody">${renderApproverRows(d.users)}</tbody>
          </table>
        </div>
      </section>`;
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
        <td>
          <strong>${esc(u.fullName)}</strong><br/>
          <span style="font-size:0.8rem;color:#64748b;">@${esc(u.username)}</span>
          <div style="margin-top:4px;display:flex;gap:4px;flex-wrap:wrap;">
            ${(u.modules || ['CPNS']).map(m => `<span class="badge ${m === 'PPPK' ? 'badge-amber' : 'badge-blue'}">${m}</span>`).join('')}
            ${u.isApprover ? '<span class="badge badge-green">APPROVER</span>' : ''}
          </div>
        </td>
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
            <button class="btn btn-outline btn-sm" data-edit-mod="${esc(u.userId)}" data-uname="${esc(u.fullName)}" data-umods="${esc((u.modules || ['CPNS']).join(','))}">Atur Modul</button>
            <button class="btn ${u.isApprover ? 'btn-danger' : 'btn-outline'} btn-sm" data-toggle-app="${esc(u.userId)}" data-next-app="${u.isApprover ? '0' : '1'}" data-uname="${esc(u.fullName)}">
  ${u.isApprover ? 'Cabut Approver' : 'Jadikan Approver'}
</button>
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

    const sim = d.simConfig || getSim();
    const pppk = d.pppkConfig || getPppk();
    const bankByYear = d.bankByYear || {};
    const pppkBankByYear = d.pppkBankByYear || {};
    const yearsList = Object.keys(bankByYear).sort((a, b) => Number(b) - Number(a));
    const pppkYearsList = Object.keys(pppkBankByYear).sort((a, b) => Number(b) - Number(a));
    const liveCount = (d.notifications && d.notifications.counts) ? d.notifications.counts.ongoing : 0;

    return `
      <div class="section-head">
        <div>
          <h2>Panel Monitoring & Pengelolaan Peserta</h2>
          <div style="margin-top:6px;display:flex;gap:8px;flex-wrap:wrap;">
            <span class="badge badge-blue">CPNS ${sim.tahun}: ${(d.summary.activeYearBankCount || 0).toLocaleString('id-ID')} Soal</span>
            <span class="badge badge-amber">PPPK ${pppk.tahun}: ${(d.summary.activeYearPppkBankCount || 0).toLocaleString('id-ID')} Soal</span>
            <span class="badge badge-green">Sedang Ujian: ${liveCount} Peserta</span>
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button id="btn-mgr-refresh" class="btn btn-outline btn-sm">Segarkan Data</button>
          <button id="btn-dl-template" class="btn btn-outline btn-sm">Template CPNS (.xlsx)</button>
          <button id="btn-dl-template-pppk" class="btn btn-outline btn-sm">Template PPPK (.xlsx)</button>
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
        <button class="guide-tab ${state.mgrTab === 'simulasi' ? 'active' : ''}" data-mtab="simulasi">Pengaturan Simulasi</button>
      </div>

      ${state.mgrTab === 'peserta' ? `
        <section class="card-3d">
          <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:space-between;align-items:center;margin-bottom:16px;">
       <div style="display:flex;gap:10px;flex-wrap:wrap;flex:1;">
         <input id="mgr-search-input" class="input-control" style="max-width:280px;" placeholder="Cari nama atau username..." value="${esc(state.mgrSearch)}" />
         <select id="mgr-status-filter" class="input-control" style="max-width:210px;">
           <option value="ALL" ${state.mgrFilter === 'ALL' ? 'selected' : ''}>Semua Status</option>
           <option value="REQUESTED" ${state.mgrFilter === 'REQUESTED' ? 'selected' : ''}>Mengajukan Buka Menu</option>
           <option value="APPROVED" ${state.mgrFilter === 'APPROVED' ? 'selected' : ''}>Sudah Terbuka</option>
           <option value="LOCKED" ${state.mgrFilter === 'LOCKED' ? 'selected' : ''}>Terkunci</option>
         </select>
       </div>
       <button id="btn-admin-add-user" class="btn btn-primary btn-sm">+ Tambah Akun Peserta</button>
     </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Peserta & Modul</th><th>Status Menu</th><th>Tes</th><th>Skor Terbaik</th><th>Aksi Pengelolaan</th></tr></thead>
              <tbody id="mgr-user-tbody">${renderManagerUserRows(d.users)}</tbody>
            </table>
          </div>
        </section>
      ` : state.mgrTab === 'ujian' ? `
        <section class="card-3d">
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Waktu & Modul</th><th>Peserta</th><th>TWK/Teknis</th><th>TIU/Mansos</th><th>TKP/Wawan</th><th>Total</th><th>Status</th><th>Aksi</th></tr></thead>
              <tbody>
                ${d.recentExams.length === 0
                  ? `<tr><td colspan="8" style="text-align:center;color:#64748b;padding:24px;">Belum ada hasil ujian.</td></tr>`
                  : d.recentExams.map(ex => `
                    <tr>
                      <td><span class="badge ${ex.module === 'PPPK' ? 'badge-amber' : 'badge-blue'}" style="margin-right:5px;">${esc(ex.module || 'CPNS')}</span>${formatDateTime(ex.createdAt)}</td>
                      <td><strong>${esc(ex.fullName)}</strong><br/><span style="font-size:0.78rem;color:#64748b;">@${esc(ex.username)}</span></td>
                      <td>${ex.twkScore}</td><td>${ex.tiuScore}</td><td>${ex.tkpScore}</td>
                      <td><strong>${ex.totalScore}</strong></td>
                      <td><span class="badge ${ex.passed ? 'badge-green' : 'badge-red'}">${ex.passed ? 'LULUS' : 'TIDAK LULUS'}</span></td>
                      <td><button class="btn btn-outline btn-sm" data-mgr-detail="${esc(ex.historyId)}">Bedah Hasil</button></td>
                    </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </section>
      ` : `
        <div class="guide-tabs" style="margin-bottom:16px;">
          <button class="guide-tab ${state.mgrSimTab === 'CPNS' ? 'active' : ''}" data-msim="CPNS">Modul CPNS (Tahun ${sim.tahun})</button>
          <button class="guide-tab ${state.mgrSimTab === 'PPPK' ? 'active' : ''}" data-msim="PPPK">Modul PPPK (Tahun ${pppk.tahun})</button>
        </div>

        ${state.mgrSimTab === 'CPNS' ? `
          <div class="grid-2" style="align-items:start;">
            <section class="card-3d">
              <h3 style="margin-bottom:6px;">Update Data Simulasi CPNS Global</h3>
              <p style="font-size:0.86rem;color:#475569;margin-bottom:16px;">
                Perubahan otomatis memperbarui tahun ujian, bank soal CPNS tahun terpilih, durasi, serta passing grade tiap subtes & keseluruhan untuk <strong>seluruh peserta CPNS</strong>.
              </p>
              <form id="form-sim-settings">
                <div class="grid-2" style="gap:12px;">
                  <div class="form-group">
                    <label for="sim-tahun">Tahun Simulasi CPNS</label>
                    <input id="sim-tahun" class="input-control" type="number" min="2020" max="2050" value="${sim.tahun}" required />
                  </div>
                  <div class="form-group">
                    <label for="sim-durasi">Durasi Ujian (Menit)</label>
                    <input id="sim-durasi" class="input-control" type="number" min="10" max="240" value="${sim.durasiMenit}" required />
                  </div>
                </div>
                <div class="form-group">
                  <label for="sim-regulasi">Dasar Regulasi / Keterangan CPNS</label>
                  <input id="sim-regulasi" class="input-control" type="text" value="${esc(sim.regulasi)}" required />
                </div>
                <div class="grid-2" style="gap:12px;">
                  <div class="form-group">
                    <label for="sim-pg-twk">Passing Grade TWK (Maks 150)</label>
                    <input id="sim-pg-twk" class="input-control" type="number" min="0" max="150" value="${sim.pgTwk}" required />
                  </div>
                  <div class="form-group">
                    <label for="sim-pg-tiu">Passing Grade TIU (Maks 175)</label>
                    <input id="sim-pg-tiu" class="input-control" type="number" min="0" max="175" value="${sim.pgTiu}" required />
                  </div>
                  <div class="form-group">
                    <label for="sim-pg-tkp">Passing Grade TKP (Maks 225)</label>
                    <input id="sim-pg-tkp" class="input-control" type="number" min="0" max="225" value="${sim.pgTkp}" required />
                  </div>
                  <div class="form-group">
                    <label for="sim-pg-total">Passing Grade Total (Maks 550)</label>
                    <input id="sim-pg-total" class="input-control" type="number" min="0" max="550" value="${sim.pgTotal}" required />
                  </div>
                </div>
                <div class="form-group">
                  <label for="sim-bank-mode">Mode Pengambilan Bank Soal Tahun ${sim.tahun}</label>
                  <select id="sim-bank-mode" class="input-control">
                    <option value="KHUSUS_IMPORT" ${sim.bankMode === 'KHUSUS_IMPORT' ? 'selected' : ''}>100% Bank Soal Import Tahun Aktif (Proporsional per Submateri)</option>
                    <option value="CAMPURAN" ${sim.bankMode === 'CAMPURAN' ? 'selected' : ''}>Acak Merata dari Bank Soal Tahun Aktif</option>
                  </select>
                </div>
                <button type="submit" id="btn-save-sim" class="btn btn-primary btn-block">Simpan & Terapkan Modul CPNS</button>
              </form>
            </section>

            <section class="card-3d">
              <div class="section-head" style="margin-bottom:12px;">
                <h3>Bank Soal CPNS per Tahun</h3>
                <button id="btn-import-active-yr" class="btn btn-success btn-sm">Import CPNS ${sim.tahun}</button>
              </div>
              <div class="table-wrap">
                <table class="data-table">
                  <thead><tr><th>Tahun</th><th>TWK</th><th>TIU</th><th>TKP</th><th>Total</th><th>Aksi</th></tr></thead>
                  <tbody>
                    ${yearsList.length === 0
                      ? `<tr><td colspan="6" style="text-align:center;color:#64748b;padding:20px;">Belum ada bank soal CPNS. Klik "Template CPNS (.xlsx)" lalu import soal CPNS di sini.</td></tr>`
                      : yearsList.map(yr => {
                          const row = bankByYear[yr];
                          const isActive = Number(yr) === Number(sim.tahun);
                          return `
                            <tr>
                              <td><strong>${esc(yr)}</strong> ${isActive ? '<span class="badge badge-green">Aktif</span>' : ''}</td>
                              <td>${row.TWK}</td><td>${row.TIU}</td><td>${row.TKP}</td>
                              <td><strong>${row.total}</strong></td>
                              <td>
                                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                                  <button class="btn btn-outline btn-sm" data-import-yr="${esc(yr)}">+ Import</button>
                                  <button class="btn btn-danger btn-sm" data-clear-yr="${esc(yr)}">Hapus</button>
                                </div>
                              </td>
                            </tr>`;
                        }).join('')}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        ` : `
          <div class="grid-2" style="align-items:start;">
            <section class="card-3d">
              <h3 style="margin-bottom:6px;">Update Data Simulasi PPPK Global</h3>
              <p style="font-size:0.86rem;color:#475569;margin-bottom:16px;">
                Seluruh soal PPPK diambil 100% dari sheet <strong>BankSoalPPPK</strong> sesuai tahun aktif di bawah ini.
              </p>
              <form id="form-pppk-settings">
                <div class="grid-2" style="gap:12px;">
                  <div class="form-group">
                    <label for="pppk-tahun">Tahun Simulasi PPPK</label>
                    <input id="pppk-tahun" class="input-control" type="number" min="2020" max="2050" value="${pppk.tahun}" required />
                  </div>
                  <div class="form-group">
                    <label for="pppk-durasi">Durasi Ujian (Menit)</label>
                    <input id="pppk-durasi" class="input-control" type="number" min="10" max="240" value="${pppk.durasiMenit}" required />
                  </div>
                </div>
                <div class="form-group">
                  <label for="pppk-regulasi">Dasar Regulasi / Keterangan PPPK</label>
                  <input id="pppk-regulasi" class="input-control" type="text" value="${esc(pppk.regulasi)}" required />
                </div>
                <div class="form-group">
                  <label for="pppk-mode">Sistem Penilaian Kelulusan PPPK</label>
                  <select id="pppk-mode" class="input-control">
                    <option value="RANKING" ${pppk.bankMode === 'RANKING' ? 'selected' : ''}>Sistem Peringkat Terbaik (Tanpa Passing Grade Mutlak)</option>
                    <option value="PASSING_GRADE" ${pppk.bankMode === 'PASSING_GRADE' ? 'selected' : ''}>Gunakan Passing Grade Subtes & Total</option>
                  </select>
                </div>
                <div class="grid-2" style="gap:12px;">
                  <div class="form-group">
                    <label for="pppk-pg-teknis">PG Teknis (Maks 450)</label>
                    <input id="pppk-pg-teknis" class="input-control" type="number" min="0" max="450" value="${pppk.pgTeknis}" required />
                  </div>
                  <div class="form-group">
                    <label for="pppk-pg-mansos">PG Manajerial+Soskul (Maks 180)</label>
                    <input id="pppk-pg-mansos" class="input-control" type="number" min="0" max="180" value="${pppk.pgMansos}" required />
                  </div>
                  <div class="form-group">
                    <label for="pppk-pg-wawan">PG Wawancara (Maks 40)</label>
                    <input id="pppk-pg-wawan" class="input-control" type="number" min="0" max="40" value="${pppk.pgWawancara}" required />
                  </div>
                  <div class="form-group">
                    <label for="pppk-pg-total">PG Total PPPK (Maks 670)</label>
                    <input id="pppk-pg-total" class="input-control" type="number" min="0" max="670" value="${pppk.pgTotal}" required />
                  </div>
                </div>
                <button type="submit" id="btn-save-pppk" class="btn btn-warning btn-block">Simpan & Terapkan Modul PPPK</button>
              </form>
            </section>

            <section class="card-3d">
              <div class="section-head" style="margin-bottom:12px;">
                <h3>Bank Soal PPPK per Tahun</h3>
                <button id="btn-import-active-pppk-yr" class="btn btn-success btn-sm">Import PPPK ${pppk.tahun}</button>
              </div>
              <div class="table-wrap">
                <table class="data-table">
                  <thead><tr><th>Tahun</th><th>Teknis</th><th>Manaj</th><th>Soskul</th><th>Wawan</th><th>Total</th><th>Aksi</th></tr></thead>
                  <tbody>
                    ${pppkYearsList.length === 0
                      ? `<tr><td colspan="7" style="text-align:center;color:#64748b;padding:20px;">Belum ada bank soal PPPK. Klik "Template PPPK (.xlsx)" lalu import soal PPPK di sini.</td></tr>`
                      : pppkYearsList.map(yr => {
                          const row = pppkBankByYear[yr];
                          const isActive = Number(yr) === Number(pppk.tahun);
                          return `
                            <tr>
                              <td><strong>${esc(yr)}</strong> ${isActive ? '<span class="badge badge-green">Aktif</span>' : ''}</td>
                              <td>${row.TEKNIS}</td><td>${row.MANAJERIAL}</td><td>${row.SOSIOKULTURAL}</td><td>${row.WAWANCARA}</td>
                              <td><strong>${row.total}</strong></td>
                              <td>
                                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                                  <button class="btn btn-outline btn-sm" data-import-pppk-yr="${esc(yr)}">+ Import</button>
                                  <button class="btn btn-danger btn-sm" data-clear-pppk-yr="${esc(yr)}">Hapus</button>
                                </div>
                              </td>
                            </tr>`;
                        }).join('')}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        `}`}`;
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
    if (state.route === '/beranda' && state.user.isManager) {
      if (!state.adminNotif && !state.adminNotifFetching) fetchAdminNotifications(false);

      document.getElementById('btn-dash-refresh-notif')?.addEventListener('click', () => fetchAdminNotifications(false));
      document.getElementById('btn-dash-go-simsetting')?.addEventListener('click', () => {
        state.mgrTab = 'simulasi';
        navigate('/manajemen');
      });
      document.querySelectorAll('[data-ntab]').forEach(b => {
        b.addEventListener('click', () => {
          state.adminNotifTab = b.getAttribute('data-ntab');
          render();
        });
      });
      document.querySelectorAll('[data-dash-detail]').forEach(b => {
        b.addEventListener('click', () => openHistoryDetail(b.getAttribute('data-dash-detail'), true));
      });
    }

    if (state.route === '/beranda' && state.user.isApprover && !state.user.isManager) {
      if (!state.approverData && !state.approverFetching) loadApproverQueue();
    }
const needBankMetaRefresh = !state.pppkMetaLoaded || !state.cpnsMetaLoaded ||
      ((state.pppkMeta.total === 0 || state.cpnsMeta.total === 0) && Date.now() - state.pppkMetaLastFetchMs > 30000);
    if (state.route === '/simulasi' && !state.pppkMetaFetching && needBankMetaRefresh) {
      state.pppkMetaFetching = true;
      state.pppkMetaLastFetchMs = Date.now();
      const startBtn = document.getElementById('btn-start-exam');
      if (startBtn && startBtn.disabled) {
        startBtn.textContent = syncActiveModule() === 'PPPK'
          ? 'Memuat data Bank Soal PPPK...'
          : 'Memuat data Bank Soal CPNS...';
      }
      apiCall('getPublicConfig').then(res => {
        if (res && res.ok) {
          applySimConfig(res.simConfig, res.pppkConfig, res.pppkMeta, res.cpnsMeta);
          state.pppkMetaLoaded = true;
        }
      }).catch(() => {}).finally(() => {
        state.pppkMetaFetching = false;
        if (state.route === '/simulasi') render();
      });
    }
document.querySelectorAll('[data-simmod]').forEach(b => {
      b.addEventListener('click', () => { state.activeModule = b.getAttribute('data-simmod'); render(); });
    });

    document.getElementById('sel-pppk-jabatan')?.addEventListener('change', (e) => {
      state.selectedPppkJabatan = e.target.value;
      render();
    });

document.getElementById('btn-start-exam')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const mod = syncActiveModule();
      btn.disabled = true;
      btn.textContent = mod === 'PPPK'
        ? `Menyiapkan soal PPPK ${getPppk().tahun}...`
        : `Menyiapkan 110 soal acak CPNS ${getSim().tahun}...`;

      // Aktifkan layar penuh langsung pada klik pengguna
      requestExamFullscreen();

      try {
        const res = await apiCall('startExam', { module: mod, jabatan: state.selectedPppkJabatan });
        if (!res.ok) throw new Error(res.error || 'Gagal memulai simulasi.');
        applySimConfig(res.simConfig, res.pppkConfig);
        state.exam = {
          examId: res.examId,
          module: res.module || mod,
          meta: res.meta || {},
          durationSec: res.durationSec,
          startedAt: res.startedAt,
          clientStartedMs: Date.now(),
          questions: res.questions,
          answers: {},
          flagged: {},
          currentIndex: 0,
          violations: 0,
          maxViolations: EXAM_MAX_VIOLATIONS
        };
        state.navSubFilter = 'ALL';
        persistExam();
        navigate('/ruang-ujian', true);
      } catch (err) {
        exitExamFullscreen();
        toast(err.message, 'err');
        btn.disabled = false;
        render();
      }
    });

    document.querySelectorAll('[data-gtab]').forEach(btn => {
      btn.addEventListener('click', () => { state.guideTab = btn.getAttribute('data-gtab'); render(); });
    });
  document.querySelectorAll('[data-gmod]').forEach(btn => {
   btn.addEventListener('click', () => {
     state.guideModule = btn.getAttribute('data-gmod');
     state.guideTab = 'ringkasan';
     render();
   });
 });
 document.getElementById('btn-guide-go-cpns')?.addEventListener('click', () => {
   state.activeModule = 'CPNS';
   navigate('/simulasi');
 });
 document.getElementById('btn-guide-go-pppk')?.addEventListener('click', () => {
   state.activeModule = 'PPPK';
   navigate('/simulasi');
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

  if (state.route === '/persetujuan' && (state.user.isApprover || state.user.isManager)) {
   if (!state.approverData && !state.approverFetching) loadApproverQueue();

   document.getElementById('btn-app-refresh')?.addEventListener('click', loadApproverQueue);

   const updateAppTable = () => {
     const tb = document.getElementById('app-user-tbody');
     if (tb && state.approverData) tb.innerHTML = renderApproverRows(state.approverData.users);
   };

   document.getElementById('app-search-input')?.addEventListener('input', (e) => {
     state.approverSearch = e.target.value;
     updateAppTable();
   });

   document.getElementById('app-status-filter')?.addEventListener('change', (e) => {
     state.approverFilter = e.target.value;
     updateAppTable();
   });

   document.getElementById('app-user-tbody')?.addEventListener('click', async (e) => {
     const btn = e.target.closest('[data-app-menu]');
     if (!btn) return;
     btn.disabled = true;
     try {
       const res = await apiCall('adminSetMenuStatus', {
         targetUserId: btn.getAttribute('data-app-menu'),
         status: btn.getAttribute('data-status')
       });
       if (!res.ok) throw new Error(res.error);
       toast(res.message, 'ok');
       await loadApproverQueue();
     } catch (err) {
       toast(err.message, 'err');
       btn.disabled = false;
     }
   });
 }

    if (state.route === '/manajemen' && state.user.isManager) {
      if (!state.mgrFetching && (!state.mgrData || Date.now() - state.mgrLastFetchMs > 20000)) {
  loadManagerOverview();
}

      document.getElementById('btn-mgr-refresh')?.addEventListener('click', loadManagerOverview);
      document.querySelectorAll('[data-mtab]').forEach(b => {
        b.addEventListener('click', () => { state.mgrTab = b.getAttribute('data-mtab'); render(); });
      });
      document.querySelectorAll('[data-msim]').forEach(b => {
        b.addEventListener('click', () => { state.mgrSimTab = b.getAttribute('data-msim'); render(); });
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

      document.getElementById('btn-admin-add-user')?.addEventListener('click', openCreateUserModal);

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

        const appBtn = e.target.closest('[data-toggle-app]');
        if (appBtn) {
          const targetUserId = appBtn.getAttribute('data-toggle-app');
          const nextApp = appBtn.getAttribute('data-next-app') === '1';
          const uname = appBtn.getAttribute('data-uname');
          const msg = nextApp
            ? `Jadikan ${uname} sebagai Peserta sekaligus Approver agar dapat menyetujui buka menu pendaftar baru?`
            : `Cabut hak Approver dari ${uname}?`;
          if (!confirm(msg)) return;
          appBtn.disabled = true;
          try {
            const res = await apiCall('adminSetApprover', { targetUserId, isApprover: nextApp });
            if (!res.ok) throw new Error(res.error);
            toast(res.message, 'ok');
            await loadManagerOverview();
          } catch (err) {
            toast(err.message, 'err');
            appBtn.disabled = false;
          }
          return;
        }

        const modBtn = e.target.closest('[data-edit-mod]');
        if (modBtn) {
          const targetUserId = modBtn.getAttribute('data-edit-mod');
          const uname = modBtn.getAttribute('data-uname');
          const curMods = String(modBtn.getAttribute('data-umods') || 'CPNS').split(',');
          showModal(`
            <h3 style="margin-bottom:8px;">Atur Modul Peserta</h3>
            <p style="color:#475569;margin-bottom:14px;">Pilih modul yang dapat diakses oleh <strong>${esc(uname)}</strong>:</p>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:18px;">
              <label style="display:flex;align-items:center;gap:8px;padding:12px;border:1.5px solid #cbd5e1;border-radius:12px;cursor:pointer;font-weight:700;">
                <input type="checkbox" id="m-mod-cpns" ${curMods.includes('CPNS') ? 'checked' : ''} /> Modul CPNS
              </label>
              <label style="display:flex;align-items:center;gap:8px;padding:12px;border:1.5px solid #cbd5e1;border-radius:12px;cursor:pointer;font-weight:700;">
                <input type="checkbox" id="m-mod-pppk" ${curMods.includes('PPPK') ? 'checked' : ''} /> Modul PPPK
              </label>
            </div>
            <div style="display:flex;gap:10px;justify-content:flex-end;">
              <button id="m-mod-cancel" class="btn btn-outline">Batal</button>
              <button id="m-mod-save" class="btn btn-primary">Simpan Modul</button>
            </div>
          `);
          document.getElementById('m-mod-cancel')?.addEventListener('click', closeModal);
          document.getElementById('m-mod-save')?.addEventListener('click', async (ev) => {
            const mods = [];
            if (document.getElementById('m-mod-cpns')?.checked) mods.push('CPNS');
            if (document.getElementById('m-mod-pppk')?.checked) mods.push('PPPK');
            if (!mods.length) { toast('Pilih minimal satu modul.', 'err'); return; }
            ev.currentTarget.disabled = true;
            try {
              const res = await apiCall('adminSetUserModules', { targetUserId, modules: mods });
              if (!res.ok) throw new Error(res.error);
              toast(res.message, 'ok');
              closeModal();
              await loadManagerOverview();
            } catch (err) {
              toast(err.message, 'err');
              ev.currentTarget.disabled = false;
            }
          });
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
      document.getElementById('btn-dl-template-pppk')?.addEventListener('click', downloadPppkExcelTemplate);
      document.getElementById('btn-open-import')?.addEventListener('click', () => {
        const mod = state.mgrTab === 'simulasi' ? state.mgrSimTab : 'CPNS';
        openImportSoalModal(mod === 'PPPK' ? getPppk().tahun : getSim().tahun, mod);
      });
      document.getElementById('btn-import-active-yr')?.addEventListener('click', () => openImportSoalModal(getSim().tahun, 'CPNS'));
      document.getElementById('btn-import-active-pppk-yr')?.addEventListener('click', () => openImportSoalModal(getPppk().tahun, 'PPPK'));

      document.querySelectorAll('[data-import-yr]').forEach(b => {
        b.addEventListener('click', () => openImportSoalModal(b.getAttribute('data-import-yr'), 'CPNS'));
      });
      document.querySelectorAll('[data-import-pppk-yr]').forEach(b => {
        b.addEventListener('click', () => openImportSoalModal(b.getAttribute('data-import-pppk-yr'), 'PPPK'));
      });

      document.querySelectorAll('[data-clear-yr]').forEach(b => {
        b.addEventListener('click', async () => {
          const yr = b.getAttribute('data-clear-yr');
          if (!confirm(`Hapus seluruh bank soal CPNS import Tahun ${yr}?`)) return;
          b.disabled = true;
          try {
            const res = await apiCall('adminClearBankSoal', { module: 'CPNS', targetYear: yr });
            if (!res.ok) throw new Error(res.error);
            toast(res.message, 'ok');
            await loadManagerOverview();
          } catch (err) {
            toast(err.message, 'err');
            b.disabled = false;
          }
        });
      });

      document.querySelectorAll('[data-clear-pppk-yr]').forEach(b => {
        b.addEventListener('click', async () => {
          const yr = b.getAttribute('data-clear-pppk-yr');
          if (!confirm(`Hapus seluruh bank soal PPPK Tahun ${yr}?`)) return;
          b.disabled = true;
          try {
            const res = await apiCall('adminClearBankSoal', { module: 'PPPK', targetYear: yr });
            if (!res.ok) throw new Error(res.error);
            toast(res.message, 'ok');
            await loadManagerOverview();
          } catch (err) {
            toast(err.message, 'err');
            b.disabled = false;
          }
        });
      });

      document.getElementById('form-sim-settings')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = document.getElementById('btn-save-sim');
        const payload = {
          module: 'CPNS',
          tahun: Number(document.getElementById('sim-tahun').value),
          durasiMenit: Number(document.getElementById('sim-durasi').value),
          regulasi: document.getElementById('sim-regulasi').value.trim(),
          pgTwk: Number(document.getElementById('sim-pg-twk').value),
          pgTiu: Number(document.getElementById('sim-pg-tiu').value),
          pgTkp: Number(document.getElementById('sim-pg-tkp').value),
          pgTotal: Number(document.getElementById('sim-pg-total').value),
          bankMode: document.getElementById('sim-bank-mode').value
        };
        btn.disabled = true;
        btn.textContent = 'Menyimpan & menerapkan...';
        try {
          const res = await apiCall('adminUpdateSimulasi', payload);
          if (!res.ok) throw new Error(res.error || 'Gagal memperbarui pengaturan CPNS.');
          applySimConfig(res.simConfig, res.pppkConfig, res.pppkMeta);
          document.title = getRouteTitle(state.route);
          toast(res.message, 'ok');
          await loadManagerOverview();
        } catch (err) {
          toast(err.message, 'err');
          btn.disabled = false;
          btn.textContent = 'Simpan & Terapkan Modul CPNS';
        }
      });

      document.getElementById('form-pppk-settings')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = document.getElementById('btn-save-pppk');
        const payload = {
          module: 'PPPK',
          tahun: Number(document.getElementById('pppk-tahun').value),
          durasiMenit: Number(document.getElementById('pppk-durasi').value),
          regulasi: document.getElementById('pppk-regulasi').value.trim(),
          bankMode: document.getElementById('pppk-mode').value,
          pgTeknis: Number(document.getElementById('pppk-pg-teknis').value),
          pgMansos: Number(document.getElementById('pppk-pg-mansos').value),
          pgWawancara: Number(document.getElementById('pppk-pg-wawan').value),
          pgTotal: Number(document.getElementById('pppk-pg-total').value)
        };
        btn.disabled = true;
        btn.textContent = 'Menyimpan & menerapkan...';
        try {
          const res = await apiCall('adminUpdateSimulasi', payload);
          if (!res.ok) throw new Error(res.error || 'Gagal memperbarui pengaturan PPPK.');
          applySimConfig(res.simConfig, res.pppkConfig, res.pppkMeta);
          toast(res.message, 'ok');
          await loadManagerOverview();
        } catch (err) {
          toast(err.message, 'err');
          btn.disabled = false;
          btn.textContent = 'Simpan & Terapkan Modul PPPK';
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
   state.mgrLastFetchMs = Date.now();
   try { sessionStorage.setItem(STORAGE_MGR, JSON.stringify(res)); } catch {}
      applySimConfig(res.simConfig, res.pppkConfig, res.pppkMeta);
      if (res.notifications) state.adminNotif = res.notifications;
      if (state.route === '/manajemen' || state.route === '/beranda') render();
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      state.mgrFetching = false;
    }
  }

async function loadApproverQueue() {
    if (state.approverFetching) return;
    state.approverFetching = true;
    try {
      const res = await apiCall('approverGetQueue');
      if (!res.ok) throw new Error(res.error || 'Gagal memuat daftar persetujuan.');
      state.approverData = res;
      if (state.route === '/persetujuan' || state.route === '/beranda') render();
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      state.approverFetching = false;
    }
  }

  function openCreateUserModal() {
    showModal(`
      <div class="section-head" style="margin-bottom:12px;">
        <h3>Tambah Akun Peserta Baru</h3>
        <button id="m-add-close" class="btn btn-outline btn-sm">Tutup</button>
      </div>
      <form id="form-admin-create-user" autocomplete="off">
        <div class="form-group">
          <label for="add-fullname">Nama Lengkap</label>
          <input id="add-fullname" class="input-control" type="text" placeholder="Nama lengkap peserta" required minlength="3" maxlength="80" />
        </div>
        <div class="grid-2" style="gap:12px;">
          <div class="form-group">
            <label for="add-username">Username</label>
            <input id="add-username" class="input-control" type="text" placeholder="Contoh: siti.rahma" required pattern="[a-zA-Z0-9._]{4,30}" />
          </div>
          <div class="form-group">
            <label for="add-password">Kata Sandi</label>
            <input id="add-password" class="input-control" type="password" placeholder="Minimal 6 karakter" required minlength="6" maxlength="64" />
          </div>
        </div>
        <div class="form-group">
          <label>Modul Simulasi yang Diakses</label>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <label style="display:flex;align-items:center;gap:8px;padding:10px 12px;border:1.5px solid #cbd5e1;border-radius:10px;cursor:pointer;font-weight:700;">
              <input type="checkbox" id="add-mod-cpns" checked /> Modul CPNS
            </label>
            <label style="display:flex;align-items:center;gap:8px;padding:10px 12px;border:1.5px solid #cbd5e1;border-radius:10px;cursor:pointer;font-weight:700;">
              <input type="checkbox" id="add-mod-pppk" /> Modul PPPK
            </label>
          </div>
        </div>
        <div class="form-group">
          <label for="add-menu-status">Status Akses Menu Awal</label>
          <select id="add-menu-status" class="input-control">
            <option value="APPROVED" selected>Langsung Terbuka (APPROVED)</option>
            <option value="LOCKED">Terkunci (LOCKED)</option>
          </select>
        </div>
        <div class="form-group">
          <label style="display:flex;align-items:center;gap:10px;padding:11px 12px;border:1.5px solid #fcd34d;border-radius:12px;background:#fffbeb;cursor:pointer;font-weight:700;">
            <input type="checkbox" id="add-is-approver" />
            <span>Jadikan Peserta sekaligus Approver (dapat menyetujui buka menu pendaftar)</span>
          </label>
        </div>
        <div style="display:flex;gap:10px;justify-content:flex-end;">
          <button type="button" id="m-add-cancel" class="btn btn-outline">Batal</button>
          <button type="submit" id="m-add-submit" class="btn btn-primary">Buat Akun Peserta</button>
        </div>
      </form>
    `);

    document.getElementById('m-add-close')?.addEventListener('click', closeModal);
    document.getElementById('m-add-cancel')?.addEventListener('click', closeModal);

    document.getElementById('form-admin-create-user')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const modules = [];
      if (document.getElementById('add-mod-cpns')?.checked) modules.push('CPNS');
      if (document.getElementById('add-mod-pppk')?.checked) modules.push('PPPK');
      if (!modules.length) {
        toast('Pilih minimal satu modul simulasi.', 'err');
        return;
      }

      const btn = document.getElementById('m-add-submit');
      btn.disabled = true;
      btn.textContent = 'Menyimpan akun...';
      try {
        const res = await apiCall('adminCreateUser', {
          fullName: document.getElementById('add-fullname').value.trim(),
          username: document.getElementById('add-username').value.trim().toLowerCase(),
          password: document.getElementById('add-password').value,
          modules: modules,
          menuStatus: document.getElementById('add-menu-status').value,
          isApprover: Boolean(document.getElementById('add-is-approver')?.checked)
        });
        if (!res.ok) throw new Error(res.error || 'Gagal membuat akun peserta.');
        toast(res.message, 'ok');
        closeModal();
        await loadManagerOverview();
      } catch (err) {
        toast(err.message, 'err');
        btn.disabled = false;
        btn.textContent = 'Buat Akun Peserta';
      }
    });
  }

  async function fetchAdminNotifications(isInitialLogin) {
    if (!state.user || !state.user.isManager || state.adminNotifFetching) return;
    state.adminNotifFetching = true;
    try {
      const res = await apiCall('adminGetNotifications');
      if (!res || !res.ok || !res.notifications) return;

      applySimConfig(res.simConfig, res.pppkConfig);
      const notif = res.notifications;
      const isFirstSnapshot = state.knownOngoingIds.size === 0 && state.knownFinishedIds.size === 0 && !state.adminLoginAlerted;

      if (isInitialLogin || isFirstSnapshot) {
        state.adminLoginAlerted = true;
        notif.ongoingExams.forEach(x => state.knownOngoingIds.add(x.examId));
        notif.recentFinished.forEach(x => state.knownFinishedIds.add(x.historyId));

        // Notifikasi langsung saat Admin login / membuka aplikasi
        if (notif.counts.ongoing > 0) {
          const names = notif.ongoingExams.slice(0, 3).map(x => x.fullName).join(', ');
          toast(`Live Ujian: ${notif.counts.ongoing} peserta sedang ujian (${names}${notif.counts.ongoing > 3 ? ', dll.' : ''}).`, 'info');
        }
        if (notif.counts.totalFinished > 0) {
          toast(`Info Hasil Peserta: ${notif.counts.passed} Lulus PG · ${notif.counts.failed} Tidak Lulus PG.`, notif.counts.passed > 0 ? 'ok' : 'info');
        }
      } else {
        // Deteksi perubahan baru secara live saat polling 30 detik
        notif.ongoingExams.forEach(ex => {
          if (!state.knownOngoingIds.has(ex.examId)) {
            state.knownOngoingIds.add(ex.examId);
            toast(`Mulai Ujian: ${ex.fullName} sedang mengerjakan simulasi CAT.`, 'info');
          }
        });
        notif.recentFinished.forEach(fin => {
          if (!state.knownFinishedIds.has(fin.historyId)) {
            state.knownFinishedIds.add(fin.historyId);
            if (fin.passed) {
              toast(`Selesai Ujian (LULUS): ${fin.fullName} — Skor ${fin.totalScore}`, 'ok');
            } else {
              toast(`Selesai Ujian (TIDAK LULUS): ${fin.fullName} — Skor ${fin.totalScore}`, 'err');
            }
          }
        });
      }

      state.adminNotif = notif;
      if (state.route === '/beranda') render();
    } catch {}
    finally {
      state.adminNotifFetching = false;
    }
  }

  function stopAdminNotifPolling() {
    if (state.adminPollId) {
      clearInterval(state.adminPollId);
      state.adminPollId = null;
    }
  }

  function startAdminNotifPolling(isInitialLogin) {
    stopAdminNotifPolling();
    if (!state.user || !state.user.isManager) return;
    fetchAdminNotifications(Boolean(isInitialLogin));
    state.adminPollId = setInterval(() => {
      if (!document.hidden && state.route !== '/ruang-ujian') {
        fetchAdminNotifications(false);
      }
    }, 30000);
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
                <thead><tr><th>Waktu & Modul</th><th>TWK/Teknis</th><th>TIU/Mansos</th><th>TKP/Wawan</th><th>Total</th><th>Status</th><th></th></tr></thead>
                <tbody>
                  ${list.map(x => `
                    <tr>
                      <td><span class="badge ${x.module === 'PPPK' ? 'badge-amber' : 'badge-blue'}" style="margin-right:5px;">${esc(x.module || 'CPNS')}</span>${formatDateTime(x.createdAt)}</td>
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

    window.XLSX.writeFile(wb, `Template-Bank-Soal-CPNS-${getSim().tahun}.xlsx`);
    toast('Template Excel (.xlsx) rapi berhasil diunduh.', 'ok');
  }

function downloadPppkExcelTemplate() {
    if (!window.XLSX) {
      toast('Pustaka Excel belum termuat. Silakan refresh halaman.', 'err');
      return;
    }

    const headerPppk = [
      'Kompetensi',
      'Jabatan',
      'Pertanyaan',
      'Pilihan A',
      'Pilihan B',
      'Pilihan C',
      'Pilihan D',
      'Pilihan E',
      'Kunci / Bobot',
      'Pembahasan'
    ];

    const contohPppk = [
      [
        'TEKNIS',
        'Pranata Komputer',
        'Dalam pengamanan aplikasi web layanan publik berbasis HTTPS, mekanisme terbaik untuk mencegah pencurian sesi melalui skrip lintas situs (XSS) pada cookie adalah ...',
        'Mengaktifkan atribut HttpOnly, Secure, dan SameSite pada cookie sesi',
        'Menyimpan token sesi dalam teks biasa pada parameter URL',
        'Menonaktifkan enkripsi TLS agar waktu muat halaman lebih cepat',
        'Menampilkan kode sesi di halaman beranda pengguna',
        'Menggunakan cookie tanpa batas waktu kedaluwarsa',
        'A',
        'Atribut HttpOnly mencegah akses JavaScript ke cookie, Secure mewajibkan HTTPS, dan SameSite mengurangi risiko CSRF.'
      ],
      [
        'MANAJERIAL',
        'UMUM',
        'Tim lintas bidang yang Anda pimpin mengalami keterlambatan penyelesaian target triwulan akibat perbedaan metode kerja antaranggota. Langkah manajerial paling tepat adalah ...',
        'Memfasilitasi rapat evaluasi terbuka untuk memetakan kendala, menyepakati standar kerja bersama, dan memantau progres berkala.',
        'Menegur anggota yang paling lambat lalu membagi ulang seluruh tugas secara sepihak.',
        'Membiarkan tim mencari solusi sendiri hingga mendekati batas akhir pengumpulan.',
        'Melaporkan kegagalan tim kepada pimpinan tanpa menawarkan rencana perbaikan.',
        '',
        '4,3,2,1',
        'Kompetensi Manajerial poin 4 berfokus pada solusi kolaboratif, standar kerja jelas, dan pemantauan terukur.'
      ],
      [
        'SOSIOKULTURAL',
        'UMUM',
        'Di wilayah penugasan baru dengan latar belakang adat beragam, terjadi salah paham komunikasi antara petugas loket dan tokoh masyarakat setempat. Sikap Anda adalah ...',
        'Mendengarkan kedua pihak dengan empati, menjembatani komunikasi secara inklusif, dan mendorong pendekatan layanan yang menghormati kearifan lokal.',
        'Menjelaskan peraturan tertulis kantor tanpa mendengarkan keluhan tokoh masyarakat.',
        'Meminta petugas loket menghindari pertemuan langsung dengan warga setempat.',
        'Menyalahkan warga karena dianggap tidak memahami prosedur birokrasi modern.',
        '',
        '4,3,2,1',
        'Kompetensi Sosial Kultural poin 4 menekankan empati, mediasi inklusif, dan peran ASN sebagai perekat bangsa.'
      ],
      [
        'WAWANCARA',
        'UMUM',
        'Seorang rekan kerja mengajak Anda memanipulasi daftar hadir lembur agar mendapatkan tambahan tunjangan saat akhir tahun. Jawaban paling berintegritas adalah ...',
        'Menolak tegas dengan santun serta mengingatkan bahwa kejujuran dan kepatuhan aturan adalah komitmen utama integritas ASN.',
        'Menolak untuk diri sendiri namun membiarkan rekan tersebut melakukannya.',
        'Menyetujui sekali saja asalkan pimpinan tidak mengetahuinya.',
        'Ikut menandatangani daftar hadir fiktif demi menjaga solidaritas tim.',
        '',
        '4,3,2,1',
        'Wawancara berbasis CAT menilai integritas dan moralitas; poin 4 tegas menolak penyimpangan sekaligus menjaga etika organisasi.'
      ]
    ];

    const panduanPppk = [
      ['PANDUAN PENGISIAN TEMPLATE BANK SOAL PPPK', ''],
      ['Kolom', 'Aturan Pengisian'],
      ['Kompetensi', 'Wajib diisi salah satu: TEKNIS, MANAJERIAL, SOSIOKULTURAL, atau WAWANCARA.'],
      ['Jabatan', 'Untuk TEKNIS: isi nama jabatan (misal: UMUM, Guru, Perawat, Pranata Komputer). Untuk MANAJERIAL/SOSIOKULTURAL/WAWANCARA: isi UMUM.'],
      ['Pilihan A s.d. E', 'TEKNIS: isi 4 atau 5 pilihan (A–D atau A–E). MANAJERIAL/SOSIOKULTURAL/WAWANCARA: isi tepat 4 pilihan (A–D) dan kosongkan Pilihan E.'],
      ['Kunci / Bobot', 'TEKNIS: huruf kunci A–E. MANAJERIAL/SOSIOKULTURAL/WAWANCARA: 4 angka bobot 1 sampai 4 tanpa kembar (contoh: 4,3,2,1).'],
      ['Pembahasan', 'Penjelasan jawaban untuk bahan belajar peserta pada menu Riwayat & Pembahasan.']
    ];

    const wb = window.XLSX.utils.book_new();
    const ws = window.XLSX.utils.aoa_to_sheet([headerPppk].concat(contohPppk));
    ws['!cols'] = [{ wch: 16 }, { wch: 24 }, { wch: 62 }, { wch: 36 }, { wch: 36 }, { wch: 36 }, { wch: 36 }, { wch: 34 }, { wch: 16 }, { wch: 52 }];
    ws['!autofilter'] = { ref: 'A1:J1' };
    window.XLSX.utils.book_append_sheet(wb, ws, 'Template_Soal');

    const wsG = window.XLSX.utils.aoa_to_sheet(panduanPppk);
    wsG['!cols'] = [{ wch: 26 }, { wch: 90 }];
    window.XLSX.utils.book_append_sheet(wb, wsG, 'Panduan_Pengisian');

    window.XLSX.writeFile(wb, `Template-Bank-Soal-PPPK-${getPppk().tahun}.xlsx`);
    toast('Template Excel PPPK (.xlsx) berhasil diunduh.', 'ok');
  }

  function mapExcelHeaderName(rawHeader) {
    const h = String(rawHeader || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!h) return '';
    if (h === 'kompetensi') return 'kompetensi';
    if (h === 'jabatan' || h === 'formasi') return 'jabatan';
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

  function normalizeImportedPppkRecord(raw) {
    const rawK = String(raw.kompetensi || raw.subtes || '').toLowerCase().trim();
    const komp = rawK.includes('manaj') ? 'MANAJERIAL'
      : (rawK.includes('sosio') || rawK.includes('sosial') || rawK.includes('kultural')) ? 'SOSIOKULTURAL'
      : rawK.includes('wawan') ? 'WAWANCARA'
      : rawK.includes('teknis') ? 'TEKNIS' : '';
    if (!komp) return { error: 'Kolom Kompetensi harus TEKNIS, MANAJERIAL, SOSIOKULTURAL, atau WAWANCARA' };

    const pertanyaan = String(raw.pertanyaan || '').trim();
    if (pertanyaan.length < 15) return { error: 'Pertanyaan terlalu pendek (<15 karakter)' };

    const opsiAll = Array.isArray(raw.opsi)
      ? raw.opsi.map(x => String(x === undefined || x === null ? '' : x).trim())
      : [raw.opsi_a, raw.opsi_b, raw.opsi_c, raw.opsi_d, raw.opsi_e].map(x => String(x === undefined || x === null ? '' : x).trim());
    const opsi = opsiAll.filter(Boolean);

    const item = {
      kompetensi: komp,
      jabatan: komp === 'TEKNIS' ? (String(raw.jabatan || raw.submateri || 'UMUM').trim() || 'UMUM') : 'UMUM',
      pertanyaan,
      opsi,
      pembahasan: String(raw.pembahasan || '').trim()
    };

    if (komp === 'TEKNIS') {
      if (opsi.length < 4 || opsi.length > 5) return { error: 'Soal TEKNIS harus memiliki 4 atau 5 pilihan jawaban' };
      let idx = raw.kunci_index;
      if (idx === undefined || idx === null || idx === '') {
        const cleaned = String(raw.kunci_atau_bobot || raw.kunci || '').toUpperCase().replace(/^(PILIHAN|OPSI|JAWABAN)\s*/i, '').trim();
        const m = cleaned.match(/[A-E]/);
        const map = { A: 0, B: 1, C: 2, D: 3, E: 4 };
        idx = m ? map[m[0]] : Number(cleaned);
      }
      idx = Number(idx);
      if (!Number.isInteger(idx) || idx < 0 || idx >= opsi.length) return { error: 'Kunci TEKNIS harus huruf A–E sesuai jumlah opsi' };
      item.kunci_index = idx;
    } else {
      if (opsi.length !== 4) return { error: `Soal ${komp} harus tepat 4 pilihan (A–D), kosongkan Pilihan E` };
      let w = raw.bobot;
      if (!Array.isArray(w)) {
        const s = String(raw.kunci_atau_bobot || '').trim();
        if (/^[1-4]{4}$/.test(s)) w = s.split('').map(Number);
        else w = s.split(/[|;,/\-\s]+/).filter(Boolean).map(Number);
      }
      if (!Array.isArray(w) || w.length !== 4) return { error: `Bobot ${komp} harus 4 angka (misal 4,3,2,1)` };
      const sorted = w.slice().sort((a, b) => a - b);
      if (sorted[0] !== 1 || sorted[1] !== 2 || sorted[2] !== 3 || sorted[3] !== 4) {
        return { error: `Bobot ${komp} wajib memuat angka 1 sampai 4 tanpa kembar` };
      }
      item.bobot = w.map(Number);
    }
    return { item };
  }

  function convertMatrixToResult(matrix, targetMod) {
    if (!matrix || matrix.length < 2) return { valid: [], invalidRows: [] };
    const headers = matrix[0].map(mapExcelHeaderName);
    const valid = [];
    const invalidRows = [];
    const normFn = targetMod === 'PPPK' ? normalizeImportedPppkRecord : normalizeImportedRecord;

    for (let i = 1; i < matrix.length; i++) {
      const rowArr = matrix[i];
      if (!rowArr || rowArr.every(c => String(c === undefined || c === null ? '' : c).trim() === '')) continue;

      const obj = {};
      headers.forEach((h, idx) => {
        if (h) obj[h] = rowArr[idx] !== undefined && rowArr[idx] !== null ? rowArr[idx] : '';
      });

      const res = normFn(obj);
      if (res.item) valid.push(res.item);
      else invalidRows.push({ rowNum: i + 1, reason: res.error });
    }
    return { valid, invalidRows };
  }

  function parseExcelArrayBuffer(arrayBuffer, targetMod) {
    if (!window.XLSX) throw new Error('Pustaka Excel belum termuat. Silakan refresh halaman.');
    const wb = window.XLSX.read(arrayBuffer, { type: 'array' });
    const sheetName = wb.SheetNames.find(n => n.toLowerCase() === 'template_soal')
      || wb.SheetNames.find(n => !n.toLowerCase().includes('panduan') && !n.toLowerCase().includes('petunjuk') && !n.toLowerCase().includes('ringkasan'))
      || wb.SheetNames[0];
    const ws = wb.Sheets[sheetName];
    const matrix = window.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
    return convertMatrixToResult(matrix, targetMod);
  }

  function parseImportText(rawText, targetMod) {
    const trimmed = String(rawText || '').replace(/^\uFEFF/, '').trim();
    if (!trimmed) return { valid: [], invalidRows: [] };
    const normFn = targetMod === 'PPPK' ? normalizeImportedPppkRecord : normalizeImportedRecord;

    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      const parsed = JSON.parse(trimmed);
      const rawRecords = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.soal) ? parsed.soal : [parsed]);
      const valid = [];
      const invalidRows = [];
      rawRecords.forEach((rec, idx) => {
        const res = normFn(rec);
        if (res.item) valid.push(res.item);
        else invalidRows.push({ rowNum: idx + 1, reason: res.error });
      });
      return { valid, invalidRows };
    }

    const matrix = parseCsvMatrix(trimmed);
    return convertMatrixToResult(matrix, targetMod);
  }

  function openImportSoalModal(defaultYear, defaultModule) {
    const initMod = String(defaultModule || 'CPNS').toUpperCase() === 'PPPK' ? 'PPPK' : 'CPNS';
    const initYear = Number(defaultYear) || (initMod === 'PPPK' ? getPppk().tahun : getSim().tahun);
    let parsedValid = [];
    let lastRawBuffer = null;
    let lastRawFileName = '';

    showModal(`
      <div class="section-head" style="margin-bottom:12px;">
        <h3>Import Bank Soal dari Excel (.xlsx)</h3>
        <button id="m-imp-close" class="btn btn-outline btn-sm">Tutup</button>
      </div>
      <p style="font-size:0.86rem;color:#475569;margin-bottom:14px;">
        Pilih Modul & Tahun tujuan, lalu unggah file <strong>Excel (.xlsx / .xls)</strong>, CSV, atau JSON. Pengiriman otomatis dibagi per 300 soal.
      </p>
      <div class="grid-2" style="gap:12px;">
        <div class="form-group">
          <label for="inp-target-mod">Modul Tujuan</label>
          <select id="inp-target-mod" class="input-control">
            <option value="CPNS" ${initMod === 'CPNS' ? 'selected' : ''}>Modul CPNS (TWK / TIU / TKP)</option>
            <option value="PPPK" ${initMod === 'PPPK' ? 'selected' : ''}>Modul PPPK (Teknis / Manajerial / Soskul / Wawancara)</option>
          </select>
        </div>
        <div class="form-group">
          <label for="inp-target-year">Target Tahun Bank Soal</label>
          <input id="inp-target-year" class="input-control" type="number" min="2020" max="2050" value="${initYear}" required />
        </div>
      </div>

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
        <button id="m-imp-clear-bank" class="btn btn-danger btn-sm">Kosongkan Bank Modul Ini</button>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button id="m-imp-check" class="btn btn-outline">Periksa Teks</button>
          <button id="m-imp-start" class="btn btn-success" disabled>Mulai Import</button>
        </div>
      </div>
    `);

    const modSelect = document.getElementById('inp-target-mod');
    const yearInput = document.getElementById('inp-target-year');
    const previewBox = document.getElementById('imp-preview-box');
    const txtArea = document.getElementById('inp-paste-soal');
    const btnStart = document.getElementById('m-imp-start');

    const getCurMod = () => (modSelect?.value === 'PPPK' ? 'PPPK' : 'CPNS');

    const showParseSummary = (res, fileLabel) => {
      const mod = getCurMod();
      parsedValid = res.valid || [];
      const bad = res.invalidRows || [];
      const sampleBad = bad.slice(0, 4).map(b => `Baris ${b.rowNum}: ${esc(b.reason)}`).join('<br/>');
      const breakdown = mod === 'PPPK'
        ? `Teknis: <b>${parsedValid.filter(x => x.kompetensi === 'TEKNIS').length}</b> · Manajerial: <b>${parsedValid.filter(x => x.kompetensi === 'MANAJERIAL').length}</b> · Soskul: <b>${parsedValid.filter(x => x.kompetensi === 'SOSIOKULTURAL').length}</b> · Wawancara: <b>${parsedValid.filter(x => x.kompetensi === 'WAWANCARA').length}</b>`
        : `TWK: <b>${parsedValid.filter(x => x.subtes === 'TWK').length}</b> · TIU: <b>${parsedValid.filter(x => x.subtes === 'TIU').length}</b> · TKP: <b>${parsedValid.filter(x => x.subtes === 'TKP').length}</b>`;

      previewBox.innerHTML = `
        ${fileLabel ? `<div style="font-size:0.8rem;color:#64748b;margin-bottom:4px;">Sumber: <strong>${esc(fileLabel)}</strong> · Modul <strong>${mod}</strong></div>` : ''}
        <strong>Hasil Urai Otomatis:</strong> ${parsedValid.length.toLocaleString('id-ID')} soal siap diimport (${breakdown})
        ${bad.length ? `<div style="color:#dc2626;margin-top:6px;">${bad.length} baris dilewati:<br/>${sampleBad}${bad.length > 4 ? '<br/>...' : ''}</div>` : ''}`;
      btnStart.disabled = parsedValid.length === 0;
    };

    modSelect?.addEventListener('change', () => {
      const m = getCurMod();
      if (yearInput) yearInput.value = m === 'PPPK' ? getPppk().tahun : getSim().tahun;
      if (lastRawBuffer) {
        try { showParseSummary(parseExcelArrayBuffer(lastRawBuffer, m), lastRawFileName); } catch (err) {
          parsedValid = [];
          previewBox.innerHTML = `<span style="color:#dc2626;">${esc(err.message)}</span>`;
          btnStart.disabled = true;
        }
      } else if (txtArea.value.trim()) {
        try { showParseSummary(parseImportText(txtArea.value, m), 'Teks Tempel'); } catch {}
      }
    });

    document.getElementById('m-imp-close')?.addEventListener('click', closeModal);

    document.getElementById('inp-file-soal')?.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const nameLow = file.name.toLowerCase();
      lastRawFileName = file.name;
      previewBox.innerHTML = 'Membaca dan mengurai file <strong>' + esc(file.name) + '</strong>...';

      const reader = new FileReader();
      if (nameLow.endsWith('.xlsx') || nameLow.endsWith('.xls')) {
        reader.onload = () => {
          try {
            lastRawBuffer = reader.result;
            const res = parseExcelArrayBuffer(reader.result, getCurMod());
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
            lastRawBuffer = null;
            const content = String(reader.result || '');
            if (content.length < 120000) txtArea.value = content;
            else txtArea.value = '';
            const res = parseImportText(content, getCurMod());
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
        lastRawBuffer = null;
        const res = parseImportText(txtArea.value, getCurMod());
        showParseSummary(res, 'Teks Tempel');
      } catch (err) {
        parsedValid = [];
        previewBox.innerHTML = `<span style="color:#dc2626;">Format gagal dibaca: ${esc(err.message)}</span>`;
        btnStart.disabled = true;
      }
    });

    btnStart?.addEventListener('click', async () => {
      if (!parsedValid.length) return;
      const targetMod = getCurMod();
      const targetYear = Number(yearInput?.value) || initYear;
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
          lbl.textContent = `Mengirim soal ${targetMod} ${offset + 1}–${Math.min(parsedValid.length, offset + batch.length)} dari ${parsedValid.length}...`;

          const res = await apiCall('adminImportSoal', { module: targetMod, items: batch, targetYear });
          if (!res.ok) throw new Error(res.error || 'Gagal mengimport gelombang data.');
          totalAdded += Number(res.added || 0);
          totalSkipped += Number(res.skipped || 0);
        }

        bar.style.width = '100%';
        lbl.textContent = `Selesai! ${totalAdded.toLocaleString('id-ID')} soal ${targetMod} Tahun ${targetYear} ditambahkan` + (totalSkipped ? ` (${totalSkipped} duplikat dilewati).` : '.');
        toast(`${totalAdded} soal ${targetMod} berhasil masuk ke Bank Soal!`, 'ok');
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
      const targetMod = getCurMod();
      if (!confirm(`Yakin mengosongkan seluruh soal di Bank Soal ${targetMod}?`)) return;
      const b = ev.currentTarget;
      b.disabled = true;
      b.textContent = 'Mengosongkan...';
      try {
        const res = await apiCall('adminClearBankSoal', { module: targetMod, targetYear: 'ALL' });
        if (!res.ok) throw new Error(res.error);
        toast(res.message, 'ok');
        await loadManagerOverview();
        closeModal();
      } catch (err) {
        toast(err.message, 'err');
        b.disabled = false;
        b.textContent = 'Kosongkan Bank Modul Ini';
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
      navigate(state.exam ? '/ruang-ujian' : initialRoute, true);

      apiCall('validateSession').then(res => {
        if (res && res.ok && res.user) {
          const simChanged = applySimConfig(res.simConfig, res.pppkConfig, res.pppkMeta, res.cpnsMeta)
          const userChanged = JSON.stringify(res.user) !== JSON.stringify(state.user);
          saveSession(state.token, res.user);
          if (simChanged || userChanged) {
            document.title = getRouteTitle(state.route);
            navigate(state.exam ? '/ruang-ujian' : (hasAccess() ? state.route : '/akses-menu'), true);
          }
          if (res.user.isManager && !state.adminPollId) {
            startAdminNotifPolling(true);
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
    apiCall('getPublicConfig').then(res => {
      if (res && res.ok && applySimConfig(res.simConfig, res.pppkConfig, res.pppkMeta, res.cpnsMeta)) {
        document.title = getRouteTitle(state.route);
        render();
      }
    }).catch(() => {});
  }

  boot();
})();
