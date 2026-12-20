/**
 * RANDOO ARCADE HUB - CONTROLLER, THEME ENGINE & ANIMATED CANVAS BACKGROUND
 */

// Animated Arcade Canvas Background
class ArcadeBackgroundEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.animId = null;
    this.mouseX = -1000;
    this.mouseY = -1000;
    this.isDark = document.documentElement.getAttribute('data-theme') !== 'light';

    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('mousemove', (e) => {
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
    });

    this.initParticles();
    this.start();
  }

  setTheme(isDark) {
    this.isDark = isDark;
  }

  resize() {
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  }

  initParticles(count = 45) {
    this.particles = [];
    const shapes = ['diamond', 'plus', 'circle', 'square'];
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: Math.random() * this.canvas.width,
        y: Math.random() * this.canvas.height,
        vx: (Math.random() - 0.5) * 0.7,
        vy: (Math.random() - 0.5) * 0.7,
        size: Math.random() * 8 + 6,
        shape: shapes[Math.floor(Math.random() * shapes.length)],
        rotation: Math.random() * 360,
        rotSpeed: (Math.random() - 0.5) * 1.5,
        alpha: Math.random() * 0.35 + 0.15
      });
    }
  }

  start() {
    if (this.animId) cancelAnimationFrame(this.animId);
    const loop = () => {
      this.render();
      this.animId = requestAnimationFrame(loop);
    };
    loop();
  }

  render() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    const darkColors = ['#00f2fe', '#4facfe', '#9d4edd', '#00e676', '#ff007f'];
    const lightColors = ['#0284c7', '#2563eb', '#7c3aed', '#10b981', '#e11d48'];
    const colors = this.isDark ? darkColors : lightColors;

    this.particles.forEach((p, idx) => {
      p.x += p.vx;
      p.y += p.vy;
      p.rotation += p.rotSpeed;

      // Mouse gentle repulsion
      const dx = p.x - this.mouseX;
      const dy = p.y - this.mouseY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 120 && dist > 0) {
        p.x += (dx / dist) * 1.5;
        p.y += (dy / dist) * 1.5;
      }

      // Screen wrapping
      if (p.x < -20) p.x = this.canvas.width + 20;
      if (p.x > this.canvas.width + 20) p.x = -20;
      if (p.y < -20) p.y = this.canvas.height + 20;
      if (p.y > this.canvas.height + 20) p.y = -20;

      const color = colors[idx % colors.length];

      this.ctx.save();
      this.ctx.translate(p.x, p.y);
      this.ctx.rotate((p.rotation * Math.PI) / 180);
      this.ctx.globalAlpha = p.alpha;
      this.ctx.strokeStyle = color;
      this.ctx.lineWidth = 1.8;

      if (p.shape === 'diamond') {
        this.ctx.beginPath();
        this.ctx.moveTo(0, -p.size);
        this.ctx.lineTo(p.size, 0);
        this.ctx.lineTo(0, p.size);
        this.ctx.lineTo(-p.size, 0);
        this.ctx.closePath();
        this.ctx.stroke();
      } else if (p.shape === 'plus') {
        const arm = p.size * 0.8;
        this.ctx.beginPath();
        this.ctx.moveTo(-arm, 0);
        this.ctx.lineTo(arm, 0);
        this.ctx.moveTo(0, -arm);
        this.ctx.lineTo(0, arm);
        this.ctx.stroke();
      } else if (p.shape === 'circle') {
        this.ctx.beginPath();
        this.ctx.arc(0, 0, p.size * 0.6, 0, Math.PI * 2);
        this.ctx.stroke();
      } else {
        // square
        this.ctx.strokeRect(-p.size / 2, -p.size / 2, p.size, p.size);
      }

      this.ctx.restore();
    });
  }
}

// Global Stats Store
const STATS_KEY = 'randoo_arcade_profile';

function getArcadeProfile() {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (raw) return RankedStats.normalize(JSON.parse(raw));
  } catch (e) {}
  return {
    totalPlayed: 0,
    totalWins: 0,
    bestReactionMs: null,
    games: {
      rps: { played: 0, wins: 0 },
      ttt: { played: 0, wins: 0 },
      guess: { played: 0, wins: 0 },
      dice: { played: 0, wins: 0 },
      hangman: { played: 0, wins: 0 },
      rtt: { played: 0, bestMs: null }
    }
  };
}

// ==========================================
// CLIENT ENCRYPTED DATABASE VAULT (HYBRID ARCHITECTURE)
// Works seamlessly on Node server, Live Server, file://, Netlify, and Vercel
// ==========================================
class ClientEncryptedVault {
  constructor() {
    this.storageKey = 'randoo_encrypted_vault';
    this.sessionKey = 'randoo_active_session';
    this.secret = 'randoo_arcade_master_vault_key_2026';
    this.init();
  }

  hashPassword(password, salt) {
    let hash = 0x811c9dc5;
    const combined = salt + ':' + password + ':randoo_entropy_token';
    for (let i = 0; i < combined.length; i++) {
      hash ^= combined.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    const part1 = ('0000000' + (hash >>> 0).toString(16)).slice(-8);
    const part2 = ('0000000' + (Math.imul(hash, 0x5bd1e995) >>> 0).toString(16)).slice(-8);
    const part3 = ('0000000' + (Math.imul(hash, 0x27d4eb2f) >>> 0).toString(16)).slice(-8);
    const part4 = ('0000000' + (Math.imul(hash, 0x165667b1) >>> 0).toString(16)).slice(-8);
    return part1 + part2 + part3 + part4;
  }

  encrypt(data) {
    try {
      const json = JSON.stringify(data);
      const iv = Math.random().toString(36).slice(2, 10);
      let hex = '';
      for (let i = 0; i < json.length; i++) {
        const k = this.secret.charCodeAt(i % this.secret.length) ^ iv.charCodeAt(i % iv.length);
        const c = json.charCodeAt(i) ^ k;
        hex += ('00' + c.toString(16)).slice(-2);
      }
      return iv + ':' + hex;
    } catch (e) {
      return null;
    }
  }

  decrypt(ciphertext) {
    try {
      if (!ciphertext || !ciphertext.includes(':')) return null;
      const [iv, hex] = ciphertext.split(':');
      let json = '';
      for (let i = 0; i < hex.length; i += 2) {
        const c = parseInt(hex.substr(i, 2), 16);
        const k = this.secret.charCodeAt((i / 2) % this.secret.length) ^ iv.charCodeAt((i / 2) % iv.length);
        json += String.fromCharCode(c ^ k);
      }
      return JSON.parse(json);
    } catch (e) {
      return null;
    }
  }

  isBotUser(u) {
    if (!u) return false;
    if (u.isBot) return true;
    if (u.passwordHash && u.salt && !u.email) return false;
    const botEmails = ['neo@arcade.net', 'cyber@arcade.net', 'ninja@arcade.net', 'speed@arcade.net', 'viper@arcade.net'];
    const botNames = ['NeoGamer', 'CyberPixel', 'PixelNinja', 'QuantumSpeed', 'RetroViper', 'ArcadeMaster', 'ShadowStrike', 'LuckyRoller'];
    if (u.email && (botEmails.includes(u.email) || u.email.endsWith('@randoo.net') || u.email.endsWith('@arcade.net') || u.email.toLowerCase().includes('bot'))) return true;
    if (u.username && (botNames.includes(u.username) || /bot/i.test(u.username))) return true;
    return false;
  }

  load() {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (raw) {
        const data = this.decrypt(raw);
        if (data && data.users) {
          // Purge any dummy bots from older versions
          let changed = false;
          for (const [key, u] of Object.entries(data.users)) {
            if (this.isBotUser(u) || this.isBotUser({ username: key })) {
              delete data.users[key];
              changed = true;
            }
          }
          if (changed) this.save(data);
          return data;
        }
      }
    } catch (e) {}
    return this.seedInitial();
  }

  save(data) {
    try {
      const enc = this.encrypt(data);
      if (enc) localStorage.setItem(this.storageKey, enc);
    } catch (e) {}
  }

  seedInitial() {
    const initial = {
      users: {}
    };
    this.save(initial);
    return initial;
  }

  init() {
    // Clear old accounts, rankings, and login state once after the database reset.
    const resetVersion = '2026-09-28-v2-clean-reset';
    if (localStorage.getItem('randoo_data_reset_version') !== resetVersion) {
      localStorage.removeItem(this.storageKey);
      localStorage.removeItem(STATS_KEY);
      this.clearSession();
      localStorage.setItem('randoo_data_reset_version', resetVersion);
    }
    this.load();
  }

  register(username, password) {
    const data = this.load();
    const normUser = username.trim();

    if (!normUser || normUser.length < 2) {
      throw new Error('Username must be at least 2 characters long.');
    }

    for (const u of Object.values(data.users)) {
      if (u.username.toLowerCase() === normUser.toLowerCase()) {
        throw new Error('This username is already taken. Please choose another.');
      }
    }

    const salt = Math.random().toString(36).slice(2, 10);
    const passwordHash = this.hashPassword(password, salt);
    const user = {
      id: 'user_' + Math.random().toString(36).slice(2, 12),
      username: normUser,

      passwordHash,
      salt,
      stats: {
        totalPlayed: 0,
        totalWins: 0,
        bestReactionMs: null,
        games: {}
      },
      createdAt: new Date().toISOString()
    };

    data.users[normUser.toLowerCase()] = user;
    this.save(data);

    const token = 'token_' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    return { user: this.sanitize(user), token };
  }

  login(username, password) {
    const data = this.load();
    const cleanUser = (username || '').toLowerCase().trim();
    let user = data.users[cleanUser];
    if (!user) {
      user = Object.values(data.users).find(u => 
        u.username.toLowerCase() === cleanUser || (u.email && u.email.toLowerCase() === cleanUser)
      );
    }
    if (!user) {
      throw new Error('No player found with this username. Please check your spelling or register.');
    }

    const hash = this.hashPassword(password, user.salt);
    if (hash !== user.passwordHash) {
      throw new Error('Incorrect password. Please try again.');
    }

    const token = 'token_' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    return { user: this.sanitize(user), token };
  }

  syncUserStats(userId, newStats) {
    if (!userId || !newStats) return null;
    const data = this.load();
    for (const u of Object.values(data.users)) {
      if (u.id === userId) {
        u.stats.totalPlayed = Math.max(u.stats.totalPlayed || 0, newStats.totalPlayed || 0);
        u.stats.totalWins = Math.max(u.stats.totalWins || 0, newStats.totalWins || 0);
        if (newStats.bestReactionMs) {
          if (!u.stats.bestReactionMs || newStats.bestReactionMs < u.stats.bestReactionMs) {
            u.stats.bestReactionMs = newStats.bestReactionMs;
          }
        }
        if (newStats.games) {
          u.stats.games = u.stats.games || {};
          for (const [k, v] of Object.entries(newStats.games)) {
            if (!u.stats.games[k]) {
              u.stats.games[k] = { played: v.played || 0, wins: v.wins || 0, bestMs: v.bestMs || null };
            } else {
              u.stats.games[k].played = Math.max(u.stats.games[k].played || 0, v.played || 0);
              u.stats.games[k].wins = Math.max(u.stats.games[k].wins || 0, v.wins || 0);
              if (v.bestMs) {
                u.stats.games[k].bestMs = u.stats.games[k].bestMs ? Math.min(u.stats.games[k].bestMs, v.bestMs) : v.bestMs;
              }
            }
          }
        }
        this.save(data);
        return this.sanitize(u);
      }
    }
    return null;
  }

  getLeaderboard(sortBy = 'wins', limit = 25) {
    const data = this.load();
    const list = Object.values(data.users).filter(u => !this.isBotUser(u)).map(u => {
      const ranked = RankedStats.normalize(u.stats);
      const played = ranked.totalPlayed;
      const wins = ranked.totalWins;
      const rate = played > 0 ? Math.round((wins / played) * 100) : 0;
      return {
        id: u.id,
        username: u.username,
        avatar: u.avatar || null,
        totalWins: wins,
        totalPlayed: played,
        bestReactionMs: u.stats?.bestReactionMs || null,
        winRate: rate
      };
    });

    if (sortBy === 'reaction') {
      list.sort((a, b) => {
        if (a.bestReactionMs === null && b.bestReactionMs === null) return b.totalWins - a.totalWins;
        if (a.bestReactionMs === null) return 1;
        if (b.bestReactionMs === null) return -1;
        return a.bestReactionMs - b.bestReactionMs;
      });
    } else if (sortBy === 'played') {
      list.sort((a, b) => {
        if (b.totalPlayed !== a.totalPlayed) return b.totalPlayed - a.totalPlayed;
        return b.totalWins - a.totalWins;
      });
    } else {
      list.sort((a, b) => {
        if (b.totalWins !== a.totalWins) return b.totalWins - a.totalWins;
        return b.winRate - a.winRate;
      });
    }

    return list.slice(0, limit).map((p, i) => ({ rank: i + 1, ...p }));
  }

  saveSession(user, token, allowCookies) {
    const sessionObj = { user, token };
    try {
      localStorage.removeItem(this.sessionKey);
      if (location.protocol === 'file:') {
        (allowCookies ? localStorage : sessionStorage).setItem(this.sessionKey, JSON.stringify(sessionObj));
      }
      sessionStorage.setItem('randoo_session_token', token);
      if (!allowCookies) {
        document.cookie = 'randoo_session=; Path=/; Max-Age=0; SameSite=Lax';
      }
    } catch (e) {}
  }

  restoreSession() {
    const raw = sessionStorage.getItem(this.sessionKey) || localStorage.getItem(this.sessionKey);
    if (raw) {
      try {
        const sess = JSON.parse(raw);
        if (sess && sess.user) {
          const data = this.load();
          for (const u of Object.values(data.users)) {
            if (u.id === sess.user.id) return this.sanitize(u);
          }
          return sess.user;
        }
      } catch (e) {}
    }
    return null;
  }

  clearSession() {
    try {
      localStorage.removeItem(this.sessionKey);
      sessionStorage.removeItem(this.sessionKey);
      sessionStorage.removeItem('randoo_session_token');
      document.cookie = 'randoo_session=; Path=/; Max-Age=0; SameSite=Lax';
    } catch (e) {}
  }

  sanitize(user) {
    const copy = { ...user, stats: RankedStats.normalize(user.stats) };
    delete copy.passwordHash;
    delete copy.salt;
    return copy;
  }
}

// Main Hub Controller
document.addEventListener('DOMContentLoaded', () => {
  const audio = new ArcadeAudio();
  const vault = new ClientEncryptedVault();

  // State
  let currentUser = null;
  let activeLbSort = 'rating';
  let authMode = 'login';
  let currentTheme = localStorage.getItem('randoo_theme') || 'light';

  // Header & Theme Elements
  const themeToggleBtn = document.getElementById('themeToggleBtn');
  const themeIcon = document.getElementById('themeIcon');
  const themeText = document.getElementById('themeText');
  const soundToggleBtn = document.getElementById('soundToggleBtn');
  const soundIcon = document.getElementById('soundIcon');
  const resetStatsBtn = document.getElementById('resetStatsBtn');

  // User Auth & Avatar Elements
  const guestAuthActions = document.getElementById('guestAuthActions');
  const loginBtn = document.getElementById('loginBtn');
  const registerBtn = document.getElementById('registerBtn');
  const authBtn = document.getElementById('authBtn');
  const authBtnText = document.getElementById('authBtnText');
  const headerAvatarImg = document.getElementById('headerAvatarImg');
  const authIcon = document.getElementById('authIcon');
  const userDropdown = document.getElementById('userDropdown');
  const dropdownAvatarWrap = document.getElementById('dropdownAvatarWrap');
  const dropdownAvatarImg = document.getElementById('dropdownAvatarImg');
  const dropdownAvatar = document.getElementById('dropdownAvatar');
  const dropdownUsername = document.getElementById('dropdownUsername');
  const dropStatWins = document.getElementById('dropStatWins');
  const dropStatPlayed = document.getElementById('dropStatPlayed');
  const logoutBtn = document.getElementById('logoutBtn');

  // Stats Display Elements
  const statTotalPlayed = document.getElementById('statTotalPlayed');
  const statTotalWins = document.getElementById('statTotalWins');
  const statRating = document.getElementById('statRating');
  const statCardRPS = document.querySelector('#statCardRPS span');
  const statCardTTT = document.querySelector('#statCardTTT span');
  const statCardGuess = document.querySelector('#statCardGuess span');
  const statCardDice = document.querySelector('#statCardDice span');
  const statCardHangman = document.querySelector('#statCardHangman span');
  const statCardRTT = document.querySelector('#statCardRTT span');

  // Filter & Search
  const filterTabs = document.querySelectorAll('.filter-tab');
  const searchInput = document.getElementById('gameSearch');
  const gameCards = document.querySelectorAll('.game-card');
  const noResultsMsg = document.getElementById('noResultsMsg');

  // Auth Modal Elements
  const authModal = document.getElementById('authModal');
  const closeAuthModal = document.getElementById('closeAuthModal');
  const tabLogin = document.getElementById('tabLogin');
  const tabRegister = document.getElementById('tabRegister');
  const authForm = document.getElementById('authForm');
  const usernameGroup = document.getElementById('usernameGroup');
  const authUsername = document.getElementById('authUsername');
  const authPassword = document.getElementById('authPassword');
  const authCookieCheck = document.getElementById('authCookieCheck');
  const togglePasswordBtn = document.getElementById('togglePasswordBtn');
  const authErrorMsg = document.getElementById('authErrorMsg');
  const authSuccessMsg = document.getElementById('authSuccessMsg');
  const authSubmitBtn = document.getElementById('authSubmitBtn');
  const authSubmitText = document.getElementById('authSubmitText');
  const modalTitle = document.getElementById('modalTitle');
  const modalSubtitle = document.getElementById('modalSubtitle');

  // Leaderboard Elements
  const lbTabs = document.querySelectorAll('.lb-tab');
  const refreshLbBtn = document.getElementById('refreshLbBtn');
  const leaderboardBody = document.getElementById('leaderboardBody');
  const leaderboardLoading = document.getElementById('leaderboardLoading');
  const leaderboardEmpty = document.getElementById('leaderboardEmpty');
  const emptyLbJoinBtn = document.getElementById('emptyLbJoinBtn');

  // Animated Background Engine
  let bgEngine = null;
  const bgCanvas = document.getElementById('arcadeBgCanvas');
  if (bgCanvas) {
    bgEngine = new ArcadeBackgroundEngine(bgCanvas);
    bgEngine.setTheme(currentTheme === 'dark');
  }

  // Theme Functions
  function applyTheme(theme) {
    currentTheme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('randoo_theme', theme);

    if (themeIcon && themeText) {
      if (theme === 'light') {
        paintLabel(themeIcon, '[sun]');
        themeText.textContent = 'Light';
        if (themeToggleBtn) themeToggleBtn.title = 'Switch to Dark Theme';
      } else {
        paintLabel(themeIcon, '[moon]');
        themeText.textContent = 'Dark';
        if (themeToggleBtn) themeToggleBtn.title = 'Switch to Light Theme';
      }
    }
    if (bgEngine) bgEngine.setTheme(theme === 'dark');
  }
  applyTheme(currentTheme);

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', () => {
      const nextTheme = currentTheme === 'dark' ? 'light' : 'dark';
      applyTheme(nextTheme);
      audio.playPop();
    });
  }

  // Sound Engine UI
  function updateSoundUI() {
    if (!soundIcon || !soundToggleBtn) return;
    if (audio.isMuted) {
      paintLabel(soundIcon, '[mute]');
      soundToggleBtn.classList.add('muted');
    } else {
      paintLabel(soundIcon, '[sound]');
      soundToggleBtn.classList.remove('muted');
    }
  }
  updateSoundUI();

  if (soundToggleBtn) {
    soundToggleBtn.addEventListener('click', () => {
      const isMuted = audio.toggleMute();
      updateSoundUI();
      if (!isMuted) audio.playPop();
    });
  }

  // Reset Stats Button
  if (resetStatsBtn) {
    resetStatsBtn.addEventListener('click', () => {
      audio.playClick();
      if (confirm('Are you sure you want to reset all arcade scores and play history?')) {
        localStorage.removeItem(STATS_KEY);
        renderStats();
      }
    });
  }

  // Network Fetch with localhost port 8085 fallback (safe for both local dev and production CDN)
  const isHttp = ['http:', 'https:'].includes(window.location.protocol);
  async function apiFetch(endpoint, options = {}) {

    if (!isHttp) throw new Error('Static/file context');

    try {
      const res = await fetch(endpoint, { ...options, cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) { const error = new Error(data.error || 'Account service unavailable.'); error.apiResponse = true; throw error; }
      return data;
    } catch (e) {
      if (options.signal?.aborted) throw new Error('Request timed out. Please try again.');
      if (e.apiResponse) throw e;
    }

    // Only fallback to localhost:8085 when developing locally, avoiding Mixed-Content on Vercel
    const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (isLocalhost && window.location.port !== '8085') {
      try {
        const res = await fetch('http://localhost:8085' + endpoint, options);
        if (res.ok) return await res.json();
      } catch (e) {}
    }

    throw new Error('API server unavailable');
  }

  function getAuthHeaders() {
    const headers = { 'Content-Type': 'application/json' };
    let token = sessionStorage.getItem('randoo_session_token');
    if (!token) {
      try { token = JSON.parse(localStorage.getItem('randoo_active_session'))?.token; } catch (e) {}
    }
    if (token) headers['Authorization'] = `Bearer ${token}`;
    return headers;
  }

  // Update Header UI for User State
  function updateUserUI() {
    setLobbyAccount(currentUser?.id);
    if (currentUser) {
      if (guestAuthActions) guestAuthActions.classList.add('hidden');
      if (authBtn) {
        authBtn.classList.remove('hidden');
        authBtn.classList.add('logged-in');
      }
      if (authBtnText) authBtnText.textContent = currentUser.username;
      if (dropdownUsername) dropdownUsername.textContent = currentUser.username;

      // Handle Profile Photo / Avatar
      if (currentUser.avatar) {
        if (headerAvatarImg) {
          headerAvatarImg.src = currentUser.avatar;
          headerAvatarImg.classList.remove('hidden');
        }
        if (authIcon) authIcon.classList.add('hidden');

        if (dropdownAvatarImg) {
          dropdownAvatarImg.src = currentUser.avatar;
          dropdownAvatarImg.classList.remove('hidden');
        }
        if (dropdownAvatar) dropdownAvatar.classList.add('hidden');
      } else {
        if (headerAvatarImg) {
          headerAvatarImg.src = '';
          headerAvatarImg.classList.add('hidden');
        }
        if (authIcon) authIcon.classList.remove('hidden');

        if (dropdownAvatarImg) {
          dropdownAvatarImg.src = '';
          dropdownAvatarImg.classList.add('hidden');
        }
        if (dropdownAvatar) {
          dropdownAvatar.classList.remove('hidden');
          dropdownAvatar.textContent = currentUser.username ? currentUser.username.charAt(0).toUpperCase() : '?';
        }
      }

      if (dropStatWins) dropStatWins.textContent = currentUser.competition?.wins || 0;
      if (dropStatPlayed) dropStatPlayed.textContent = currentUser.competition?.played || 0;
    } else {
      if (guestAuthActions) guestAuthActions.classList.remove('hidden');
      if (authBtn) {
        authBtn.classList.add('hidden');
        authBtn.classList.remove('logged-in');
      }
      if (headerAvatarImg) headerAvatarImg.classList.add('hidden');
      if (authIcon) authIcon.classList.remove('hidden');
      if (dropdownAvatarImg) dropdownAvatarImg.classList.add('hidden');
      if (dropdownAvatar) dropdownAvatar.classList.remove('hidden');
      if (userDropdown) userDropdown.classList.add('hidden');
    }
  }

  function selectAccount(user) {
    const ownerKey = 'randoo_profile_owner';
    if (localStorage.getItem(ownerKey) !== user.id) {
      localStorage.setItem(STATS_KEY, JSON.stringify(RankedStats.normalize(user.stats)));
    }
    localStorage.setItem(ownerKey, user.id);
    currentUser = user;
  }

  // Sync Stats to Vault & Backend
  async function syncStatsToBackend() {
    if (!currentUser) return;
    if (localStorage.getItem('randoo_profile_owner') !== currentUser.id && window.location.protocol !== 'file:') return;
    const local = getArcadeProfile();
    vault.syncUserStats(currentUser.id, local);

    try {
      await apiFetch('/api/stats', {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(local)
      });
    } catch (e) {}
  }

  // Sync remote stats into local storage
  function syncLocalWithRemote(remoteStats) {
    if (!remoteStats) return;
    const local = getArcadeProfile();

    local.totalPlayed = Math.max(local.totalPlayed || 0, remoteStats.totalPlayed || 0);
    local.totalWins = Math.max(local.totalWins || 0, remoteStats.totalWins || 0);

    if (remoteStats.bestReactionMs) {
      if (!local.bestReactionMs || remoteStats.bestReactionMs < local.bestReactionMs) {
        local.bestReactionMs = remoteStats.bestReactionMs;
      }
    }

    if (remoteStats.games) {
      local.games = local.games || {};
      for (const [key, val] of Object.entries(remoteStats.games)) {
        if (!local.games[key]) {
          local.games[key] = { played: val.played || 0, wins: val.wins || 0 };
        } else {
          local.games[key].played = Math.max(local.games[key].played || 0, val.played || 0);
          local.games[key].wins = Math.max(local.games[key].wins || 0, val.wins || 0);
          if (val.bestMs) {
            local.games[key].bestMs = local.games[key].bestMs ? Math.min(local.games[key].bestMs, val.bestMs) : val.bestMs;
          }
        }
      }
    }

    try {
      localStorage.setItem(STATS_KEY, JSON.stringify(RankedStats.normalize(local)));
    } catch (e) {}
  }

  // Render Stats
  function renderStats() {
    const profile = getArcadeProfile();

    const ranked = currentUser?.competition;
    const totalPlayed = ranked?.played || 0;
    const totalWins = ranked?.wins || 0;
    statRating.textContent = totalPlayed ? ranked.rating : '--';
    const panel = document.getElementById('rankedBreakdown');
    panel.hidden = !currentUser;
    panel.replaceChildren();
    if (currentUser) {
      for (const [id, name] of Object.entries({ttt:'Tic-Tac-Toe',hangman:'Hangman',ugolki:'Ugolki'})) {
        const score = ranked?.games?.[id];
        const card = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = name;
        const record = document.createElement('span');
        record.textContent = score?.played
          ? score.wins + ' wins / ' + score.draws + ' draws / ' + score.losses + ' losses'
          : 'No ranked matches yet';
        card.append(title,record);
        panel.append(card);
      }
    }
    if (profile.games) {
      const g = profile.games;
      if (statCardRPS) statCardRPS.textContent = g.rps?.played || 0;
      if (statCardTTT) statCardTTT.textContent = g.ttt?.played || 0;
      if (statCardGuess) statCardGuess.textContent = g.guess?.played || 0;
      if (statCardDice) statCardDice.textContent = g.dice?.played || 0;
      if (statCardHangman) statCardHangman.textContent = g.hangman?.played || 0;

      const rttBest = profile.games?.rtt?.bestMs || profile.bestReactionMs;
      if (statCardRTT) {
        statCardRTT.textContent = rttBest ? `${Math.round(rttBest)} ms` : '--';
      }

    }

    const cornerKey = 'randoo_corners_' + (currentUser?.id || 'guest');
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(cornerKey)) || {}; }
    catch { /* A damaged replay should not prevent the arcade from loading. */ }
    const online = currentUser?.corners;
    if (online && JSON.stringify(online) !== JSON.stringify(saved.online)) {
      try { localStorage.setItem(cornerKey, JSON.stringify({...saved, online})); }
      catch { /* Online results remain available on the server. */ }
    }
    document.getElementById('cornerCount').textContent = (saved.stats?.played || 0) + (online?.played || 0);

    if (statTotalPlayed) statTotalPlayed.textContent = totalPlayed;
    if (statTotalWins) statTotalWins.textContent = totalWins;

    if (currentUser) {
      if (dropStatWins) dropStatWins.textContent = totalWins;
      if (dropStatPlayed) dropStatPlayed.textContent = totalPlayed;
      syncStatsToBackend();
    }
  }

  // Session Check
  async function checkSession() {
    const localUser = window.location.protocol === 'file:' ? vault.restoreSession() : null;
    if (localUser) {
      currentUser = localUser;
      syncLocalWithRemote(currentUser.stats);
      updateUserUI();
      renderStats();
    }

    try {
      const data = await apiFetch('/api/me', {
        headers: getAuthHeaders(),
        credentials: 'include'
      });
      if (data && data.ok && !data.user) {
        vault.clearSession();
        currentUser = null;
        updateUserUI();
      }
      if (data && data.ok && data.user) {
        selectAccount(data.user);
        syncLocalWithRemote(currentUser.stats);
        updateUserUI();
        renderStats();
        await syncStatsToBackend();
        fetchLeaderboard(activeLbSort);
      }
    } catch (e) {}
  }

  function setAuthMode(mode) {
    authMode = mode;
    authPassword.autocomplete = mode === 'register' ? 'new-password' : 'current-password';
    if (authErrorMsg) authErrorMsg.classList.add('hidden');
    if (authSuccessMsg) authSuccessMsg.classList.add('hidden');

    if (usernameGroup) usernameGroup.style.display = 'flex';
    if (authUsername) authUsername.setAttribute('required', 'true');

    if (mode === 'login') {
      if (tabLogin) {
        tabLogin.classList.add('active');
        tabLogin.setAttribute('aria-selected', 'true');
      }
      if (tabRegister) {
        tabRegister.classList.remove('active');
        tabRegister.setAttribute('aria-selected', 'false');
      }
      if (modalTitle) modalTitle.textContent = 'Sign In to Randoo';
      if (modalSubtitle) modalSubtitle.textContent = 'Enter your username and password to load your stats';
      if (authSubmitText) authSubmitText.textContent = 'Sign In';
    } else {
      if (tabRegister) {
        tabRegister.classList.add('active');
        tabRegister.setAttribute('aria-selected', 'true');
      }
      if (tabLogin) {
        tabLogin.classList.remove('active');
        tabLogin.setAttribute('aria-selected', 'false');
      }
      if (modalTitle) modalTitle.textContent = 'Create Arcade Account';
      if (modalSubtitle) modalSubtitle.textContent = 'Choose a nickname and password';
      if (authSubmitText) authSubmitText.textContent = 'Create Account';
    }
  }

  function openAuth(mode = 'login') {
    audio.playPop();
    if (authModal) authModal.classList.remove('hidden');
    setAuthMode(mode);
    setTimeout(() => {
      if (authUsername) authUsername.focus();
    }, 100);
  }

  function closeAuth() {
    authPassword.value = '';
    authPassword.type = 'password';
    if (authModal) authModal.classList.add('hidden');
  }

  // Wire Empty Leaderboard Join CTA
  if (emptyLbJoinBtn) {
    emptyLbJoinBtn.addEventListener('click', () => {
      audio.playPop();
      if (currentUser) document.getElementById('lobby').scrollIntoView({block:'center'});
      else openAuth('login');
    });
  }

  // Wire Header Auth Buttons
  if (loginBtn) {
    loginBtn.addEventListener('click', () => openAuth('login'));
  }

  if (registerBtn) {
    registerBtn.addEventListener('click', () => openAuth('register'));
  }

  if (authBtn) {
    authBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (currentUser && userDropdown) {
        userDropdown.classList.toggle('hidden');
        updateUserUI();
      } else {
        openAuth('login');
      }
    });
  }

  document.addEventListener('click', (e) => {
    if (userDropdown && !userDropdown.contains(e.target) && authBtn && !authBtn.contains(e.target)) {
      userDropdown.classList.add('hidden');
    }
  });

  if (closeAuthModal) closeAuthModal.addEventListener('click', closeAuth);
  if (authModal) {
    authModal.addEventListener('click', (e) => {
      if (e.target === authModal) closeAuth();
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && authModal && !authModal.classList.contains('hidden')) {
      closeAuth();
    }
  });

  if (tabLogin) tabLogin.addEventListener('click', () => { audio.playPop(); setAuthMode('login'); });
  if (tabRegister) tabRegister.addEventListener('click', () => { audio.playPop(); setAuthMode('register'); });

  if (togglePasswordBtn) {
    togglePasswordBtn.addEventListener('click', () => {
      const isPwd = authPassword.type === 'password';
      authPassword.type = isPwd ? 'text' : 'password';
      paintLabel(togglePasswordBtn, isPwd ? '[hidden]' : '[eye]');
    });
  }

  // Auth Form Submit
  if (authForm) {
    authForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      authErrorMsg.classList.add('hidden');
      authSuccessMsg.classList.add('hidden');

      const username = authUsername ? authUsername.value.trim() : '';
      const password = authPassword ? authPassword.value : '';
      const allowCookies = !!authCookieCheck?.checked;

      if (!username || username.length < 2) {
        authErrorMsg.textContent = 'Please enter your username (min 2 characters).';
        authErrorMsg.classList.remove('hidden');
        if (authUsername) authUsername.focus();
        return;
      }

      if (username.length > 25) {
        authErrorMsg.textContent = 'Username cannot exceed 25 characters.';
        authErrorMsg.classList.remove('hidden');
        return;
      }

      if (authMode === 'register' && username.includes('@')) {
        authErrorMsg.textContent = 'Use a nickname instead of an email address.';
        authErrorMsg.classList.remove('hidden');
        return;
      }
      if (!password || (authMode === 'register' && password.length < 6)) {
        authErrorMsg.textContent = password ? 'Password must be at least 6 characters long.' : 'Enter your password.';
        authErrorMsg.classList.remove('hidden');
        if (authPassword) authPassword.focus();
        return;
      }

      authSubmitBtn.disabled = true;
      authSubmitText.textContent = authMode === 'register' ? 'Creating...' : 'Signing In...';

      try {
        const registering = authMode === 'register';
        let result;
        if (window.location.protocol === 'file:') {
          result = registering ? vault.register(username, password) : vault.login(username, password);
        } else {
          result = await apiFetch(registering ? '/api/register' : '/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            signal: AbortSignal.timeout(15000),
            body: JSON.stringify({ username, password, allowCookies })
          });
        }
        if (!result?.user) throw new Error('Account service unavailable. Please try again.');
        selectAccount(result.user);
        vault.saveSession(currentUser, result.token, allowCookies);
        updateUserUI();
        closeAuth();
        setAuthMode('login');
        syncLocalWithRemote(currentUser.stats);
        renderStats();
        fetchLeaderboard(activeLbSort);
      } catch (error) {
        authErrorMsg.textContent = error.apiResponse || error.name === 'Error'
          ? error.message : 'Could not load your account. Refresh the page and try again.';
        authErrorMsg.classList.remove('hidden');
      } finally {
        authSubmitBtn.disabled = false;
        authSubmitText.textContent = authMode === 'register' ? 'Create Account' : 'Sign In';
      }
    });
  }

  // Logout Handler
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      audio.playClick();
      try {
        await apiFetch('/api/logout', {
          method: 'POST',
          headers: getAuthHeaders(),
          credentials: 'include'
        });
      } catch (e) {}

      vault.clearSession();
      localStorage.removeItem(STATS_KEY);
      localStorage.removeItem('randoo_profile_owner');
      currentUser = null;
      renderStats();
      updateUserUI();
      if (userDropdown) userDropdown.classList.add('hidden');
      fetchLeaderboard(activeLbSort);
    });
  }

  // Online rankings always come from the shared server database.
  let leaderboardRequest = 0;
  async function fetchLeaderboard(sort = 'rating') {
    activeLbSort = sort;
    const request = ++leaderboardRequest;
    if (window.location.protocol === 'file:') {
      renderLeaderboardRows([]);
      return;
    }
    if (leaderboardLoading) {
      leaderboardLoading.textContent = 'Loading rankings...';
      leaderboardLoading.classList.remove('hidden');
    }
    try {
      const data = await apiFetch('/api/leaderboard?sort=' + sort + '&limit=25');
      if (request !== leaderboardRequest) return;
      if (!data.ok || !Array.isArray(data.leaderboard)) throw new Error('Invalid rankings');
      renderLeaderboardRows(data.leaderboard);
    } catch (e) {
      if (request !== leaderboardRequest) return;
      if (leaderboardBody) leaderboardBody.innerHTML = '';
      if (leaderboardEmpty) leaderboardEmpty.classList.add('hidden');
      if (leaderboardLoading) {
        leaderboardLoading.textContent = 'Leaderboard unavailable. Please try again later.';
        leaderboardLoading.classList.remove('hidden');
      }
    }
  }

  function renderLeaderboardRows(players) {
    if (!leaderboardBody) return;
    if (leaderboardLoading) leaderboardLoading.classList.add('hidden');
    if (!players || players.length === 0) {
      if (leaderboardEmpty) leaderboardEmpty.classList.remove('hidden');
      leaderboardBody.innerHTML = '';
      return;
    }

    if (leaderboardEmpty) leaderboardEmpty.classList.add('hidden');
    if (leaderboardLoading) leaderboardLoading.classList.add('hidden');

    leaderboardBody.innerHTML = players.map(p => {
      let rankHtml = '';
      if (p.rank === 1) {
        rankHtml = '<span class="rank-badge rank-gold" title="1st Place Champion"><img class="art" src="art/gold.svg" alt=""></span>';
      } else if (p.rank === 2) {
        rankHtml = '<span class="rank-badge rank-silver" title="2nd Place"><img class="art" src="art/silver.svg" alt=""></span>';
      } else if (p.rank === 3) {
        rankHtml = '<span class="rank-badge rank-bronze" title="3rd Place"><img class="art" src="art/bronze.svg" alt=""></span>';
      } else {
        rankHtml = `<span class="rank-standard">#${p.rank}</span>`;
      }

      const isYou = currentUser && (currentUser.username.toLowerCase() === p.username.toLowerCase());
      const youBadge = isYou ? '<span class="player-tag-you">YOU</span>' : '';
      const winRate = p.winRate || 0;

      return `
        <tr class="${isYou ? 'current-player-row' : ''}">
          <td class="col-rank">${rankHtml}</td>
          <td class="col-player">
            <div class="player-cell">
              <div class="player-avatar-wrap">
                ${p.avatar
                  ? `<img class="player-avatar-img" src="${p.avatar}" alt="${escapeHtml(p.username)}">`
                  : `<span class="avatar-fallback-initial">${escapeHtml(p.username ? p.username.charAt(0).toUpperCase() : '?')}</span>`
                }
              </div>
              <span class="player-name">${escapeHtml(p.username)}</span>
              ${youBadge}
            </div>
          </td>
          <td class="col-wins wins-cell" data-label="Rating"><strong>${p.rating ?? 1000}</strong></td>
          <td class="col-played" data-label="W / D / L">${p.totalWins} / ${p.draws || 0} / ${p.losses || 0}</td>
          <td class="col-rate rate-cell" data-label="Win rate">
            <span class="win-rate-pill">
              <span>${winRate}%</span>
            </span>
          </td>
        </tr>
      `;
    }).join('');
  }

  function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // Wire Leaderboard Tabs
  lbTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      audio.playPop();
      lbTabs.forEach(t => {
        t.classList.remove('active');
        t.setAttribute('aria-selected', 'false');
      });
      tab.classList.add('active');
      tab.setAttribute('aria-selected', 'true');
      const sort = tab.getAttribute('data-sort');
      fetchLeaderboard(sort);
    });
  });

  if (refreshLbBtn) {
    refreshLbBtn.addEventListener('click', () => {
      audio.playPop();
      fetchLeaderboard(activeLbSort);
    });
  }

  // Filter Tabs & Search
  function applyFilters() {
    const query = searchInput ? searchInput.value.trim().toLowerCase() : '';
    let visibleCount = 0;

    gameCards.forEach(card => {
      const categories = card.getAttribute('data-category').toLowerCase();
      const text = card.textContent.toLowerCase();

      const matchesCategory = (activeFilter === 'all') || categories.includes(activeFilter);
      const matchesSearch = query === '' || text.includes(query);

      if (matchesCategory && matchesSearch) {
        card.classList.remove('hidden');
        visibleCount++;
      } else {
        card.classList.add('hidden');
      }
    });

    if (noResultsMsg) {
      if (visibleCount === 0) {
        noResultsMsg.classList.remove('hidden');
      } else {
        noResultsMsg.classList.add('hidden');
      }
    }
  }

  let activeFilter = 'all';
  filterTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      audio.playPop();
      filterTabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      activeFilter = tab.getAttribute('data-category');
      applyFilters();
    });
  });

  if (searchInput) {
    searchInput.addEventListener('input', applyFilters);
  }

  // Card & Button Sounds
  document.querySelectorAll('.play-btn, .card-media, .action-btn, .filter-tab').forEach(btn => {
    btn.addEventListener('mouseenter', () => audio.playPop());
  });
  document.querySelectorAll('.play-btn, .card-media').forEach(btn => {
    btn.addEventListener('click', () => audio.playClick());
  });

  // Re-check stats on page focus/return
  window.addEventListener('pageshow', () => {
    renderStats();
    fetchLeaderboard(activeLbSort);
  });
  window.addEventListener('focus', () => {
    renderStats();
    fetchLeaderboard(activeLbSort);
  });
  window.addEventListener('storage', renderStats);

  // Initialize Systems
  const lobby = document.getElementById('lobby');
  const control = name => lobby.querySelector('#room' + name);
  const picker = control('Game');
  for (const card of gameCards) {
    picker.add(new Option(card.querySelector('.card-title').textContent, card.dataset.gameId));
  }

  const arena = createArena(document.getElementById('arena'), requestRoom);
  let account, room, requestId = 0, poll;
  let preview, queued, early, previewUntil, receiptKey;
  const link = createMatchLink(body => apiFetch('/api/lobby', {
    method:'POST', headers:getAuthHeaders(), credentials:'include',
    signal:AbortSignal.timeout(5000), body:JSON.stringify(body)
  }), receiveMove);

  function showActivity(move, mine) {
    const text = activityText(room, move, mine);
    const tag = document.querySelector('#arena .duel-activity');
    if (!text || !tag || tag.textContent === text) return false;
    tag.textContent = text;
    setTimeout(() => { if (tag.textContent === text) tag.textContent = ''; }, 2500);
    return true;
  }

  async function receiveReceipt(receipt) {
    const snapshot = room;
    if (!receiptKey || changingRoom || snapshot.match.phase !== 'playing') return;
    const next = await verifyMatchReceipt(receiptKey, receipt);
    if (!next || room !== snapshot || changingRoom || next.id !== room.match.id) return;
    if (next.phase !== 'done' && next.moves <= room.match.moves) return;
    // A poll that began before the receipt can still carry an older board.
    requestId++;
    clearTimeout(poll);
    preview = queued = early = null;
    room = {...room, match:next};
    arena.busy(false);
    renderRoom();
    poll = setTimeout(() => requestRoom('status'), roomDelay());
  }

  function receiveMove(move) {
    if (!room || room.match?.id !== move.id) return;
    if (move.receipt) return receiveReceipt(move.receipt);
    if (room.game !== 'ttt' && room.game !== 'ugolki') {
      if (showActivity(move, false) && !changingRoom) {
        clearTimeout(poll);
        poll = setTimeout(() => requestRoom('status'), 90);
      }
      return;
    }
    if (changingRoom) { early = move; return; }
    if (preview || queued) return;
    const next = previewMove(room, move, false);
    if (!next) return;
    preview = next;
    previewUntil = Date.now() + 2500;
    renderRoom();
    clearTimeout(poll);
    poll = setTimeout(() => requestRoom('status'), 100);
  }

  function setLobbyAccount(id) {
    if (account === id) return;
    account = id;
    preview = queued = early = null;
    receiptKey = null;
    link.close();
    clearTimeout(poll);
    requestId++;
    room = null;
    control('Message').textContent = '';
    control('Code').value = '';
    renderRoom();
    if (id && isHttp) requestRoom('status');
  }

  function renderRoom() {
    const online = account && isHttp;
    control('Login').hidden = !!online || !isHttp;
    control('Entry').hidden = !online || !!room;
    control('Panel').hidden = control('Leave').hidden = !room;
    control('Hint').textContent = !isHttp ? 'Open Randoo online to use multiplayer.'
      : !account ? 'Sign in to host or join a private lobby.'
      : 'Create a private room or enter an invite code.';
    arena.render(queued?.next || preview || room);
    link.label();
    if (!room) return;
    control('Hint').textContent = (room.isHost ? 'Share your code and pick a game.' : 'The host picks the game.')
      + ' Closes at ' + new Date(room.expires).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'});
    control('Copy').textContent = room.code + '  ·  Copy';
    control('Leave').textContent = room.isHost ? 'Close lobby' : 'Leave lobby';
    control('Players').textContent = room.host + ' (host)  +  ' + (room.guest || 'Waiting for player…');
    picker.disabled = !room.isHost || room.match?.phase === 'playing';
    if (picker.value !== (room.game || '')) picker.value = room.game || '';
  }

  function roomDelay() {
    if (preview) return 80;
    if (document.hidden) return 3000;
    if (!room.guest || !room.game) return 1200;
    const m = room.match;
    const me = room.isHost ? 0 : 1;
    if (m?.ready?.[me]) return 200;
    if (m?.phase !== 'playing') return 800;
    if (room.game === 'rtt') return 200;
    if (room.game === 'rps' || room.game === 'dice') return 150;
    const waiting = m.locked ? m.locked[me] : m.turn !== me;
    return waiting ? 140 : 1000;
  }

  let changingRoom = false;
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && room && !changingRoom) requestRoom('status');
  });

  async function requestRoom(action, value) {
    // A very quick reply can precede the opponent's database commit.
    // Only submit it once the server confirms the expected position.
    if (preview && action === 'move') {
      const move = publicMove(preview, value);
      const next = previewMove(preview, move, true);
      queued = {value, next};
      if (next) {
        link.send(move);
        arena.render(next);
        link.label();
      }
      arena.busy(true);
      return;
    }
    if (action !== 'status') preview = queued = null;
    clearTimeout(poll);
    changingRoom = action !== 'status';
    const id = ++requestId;
    const code = room?.code || control('Code').value.trim().toUpperCase();
    const sent = performance.now();
    const buttons = lobby.querySelectorAll('button:not(#arena button)');
    if (action !== 'status') {
      buttons.forEach(button => button.disabled = true);
      picker.disabled = true;
      arena.busy(true);
    }
    try {
      if (action === 'move' && room?.match?.phase === 'playing') {
        const move = publicMove(room, value);
        const next = previewMove(room, move, true);
        if (next) {
          link.send(move);
          arena.render(next);
          link.label();
        } else if (showActivity(move, true)) link.send(move);
      }
      const data = await apiFetch('/api/lobby', {
        method: 'POST', headers: getAuthHeaders(), credentials: 'include',
        signal: AbortSignal.timeout(action === 'status' ? 5000 : 10000),
        body: JSON.stringify({ action, code, game: picker.value, value,
          variant: room?.variant, id: room?.match?.id ?? null, moves: room?.match?.moves })
      });
      if (id !== requestId) return;
      control('Message').textContent = room && !data.room && action === 'status' ? 'Lobby closed or expired.' : '';
      const abandoned = room?.match?.phase === 'playing' && (!data.room || !data.room.guest);
      if (abandoned && currentUser && data.competition?.played > (currentUser.competition?.played || 0)) {
        const won = data.competition.wins > (currentUser.competition?.wins || 0);
        showMatchResult(document.body, won ? 'win' : 'loss',
          won ? 'Your opponent left the ranked match.' : 'You left the ranked match.');
      }
      arena.sync(data.serverTime, sent);
      room = data.room;
      receiptKey = data.receiptKey;
      if (data.receipt) link.send({id:room.match.id, receipt:data.receipt});
      link.sync(room, data.signal);
      if (preview) {
        const expected = preview.match;
        const current = room?.match;
        if (current?.id !== expected.id || current.phase !== 'playing' ||
            current.moves >= expected.moves || Date.now() >= previewUntil) {
          if (current?.id !== expected.id || current.phase !== 'playing' ||
              current.moves !== expected.moves ||
              JSON.stringify(current.board || current.state.history) !== JSON.stringify(expected.board || expected.state.history)) queued = null;
          preview = null;
        }
      }
      const corners = data.corners || room?.corners;
      if (currentUser && data.competition && currentUser.competition?.played !== data.competition.played) {
        currentUser.competition = data.competition;
        if (corners) currentUser.corners = corners;
        renderStats();
        fetchLeaderboard(activeLbSort);
      }
      if (room?.isHost && !room.game && sessionStorage.getItem('ugolki-invite')) {
        sessionStorage.removeItem('ugolki-invite');
        setTimeout(() => {
          if (room?.isHost && !room.game) {
            picker.value = 'ugolki';
            requestRoom('select');
          }
        }, 0);
      }
      if (room) control('Code').value = '';
    } catch (error) {
      if (id !== requestId) return;
      if (preview && Date.now() >= previewUntil) preview = queued = null;
      control('Message').textContent = error.message;
    } finally {
      if (id === requestId) {
        changingRoom = false;
        if (early) {
          const move = early;
          early = null;
          receiveMove(move);
        }
        if (queued && !preview) {
          const reply = queued.value;
          queued = null;
          requestRoom('move', reply);
          return;
        }
        arena.busy(!!queued);
        buttons.forEach(button => button.disabled = false);
        renderRoom();
        clearTimeout(poll);
        if (room) poll = setTimeout(() => requestRoom('status'), roomDelay());
      }
    }
  }

  control('Login').onclick = () => openAuth('login');
  control('Create').onclick = () => requestRoom('create');
  control('Entry').onsubmit = event => { event.preventDefault(); requestRoom('join'); };
  control('Leave').onclick = () => {
    if (['ttt','hangman','ugolki'].includes(room?.game) && room.match?.phase === 'playing' &&
        !confirm('Leaving a ranked game counts as a loss. Leave?')) return;
    requestRoom('leave');
  };
  control('Copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      control('Message').textContent = 'Invite code copied.';
    } catch {
      control('Message').textContent = 'Copy the eight characters shown above.';
    }
  };
  picker.onchange = () => requestRoom('select');
  renderRoom();
  checkSession();
  renderStats();
  fetchLeaderboard('rating');
});

