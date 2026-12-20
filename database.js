/**
 * RANDOO ARCADE - SIMPLE ENCRYPTED DATABASE ENGINE
 * Uses AES-256-GCM Authenticated Encryption to protect all user credentials and player stats on disk.
 * Supports environment variable credential loading (.env) and serverless writable paths (/tmp).
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const competition = require('./competition');
const Corners = require('./frontend/ugolki/rules');
const { normalize: rankedStats } = require('./frontend/ranked-stats');
const DATA_RESET_VERSION = '2026-09-28-v2-clean-reset';

const BOT_USERNAMES = [
  'NeoGamer', 'CyberPixel', 'ArcadeMaster', 'ShadowStrike',
  'LuckyRoller', 'PixelNinja', 'QuantumSpeed', 'RetroViper'
];

function isBotUser(u) {
  if (!u) return false;
  if (u.isBot) return true;
  if (u.passwordHash && u.salt && !u.email) return false;
  if (u.email && (
    u.email.endsWith('@randoo.net') ||
    u.email.endsWith('@arcade.net') ||
    u.email.toLowerCase().includes('bot')
  )) return true;
  if (u.username && (
    BOT_USERNAMES.includes(u.username) ||
    /bot/i.test(u.username)
  )) return true;
  return false;
}

// Zero-dependency environment variable loader
function loadEnv() {
  const envPath = path.join(__dirname, '.env');
  if (typeof process.loadEnvFile === 'function') {
    if (fs.existsSync(envPath)) {
      try { process.loadEnvFile(envPath); } catch (e) {}
    }
  } else if (fs.existsSync(envPath)) {
    try {
      const content = fs.readFileSync(envPath, 'utf8');
      content.split('\n').forEach(line => {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith('#')) {
          const idx = trimmed.indexOf('=');
          if (idx !== -1) {
            const key = trimmed.slice(0, idx).trim();
            const val = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
            if (!process.env[key]) {
              process.env[key] = val;
            }
          }
        }
      });
    } catch (e) {}
  }
}

// Load env at module startup
loadEnv();

class EncryptedArcadeDB {
  constructor(dbFilePath, secretKey, salt) {
    loadEnv();

    // Determine database path with Serverless / Vercel compatibility
    this.dbFilePath = dbFilePath || this.resolveDbPath();

    // Load credentials from environment variables or constructor arguments with secure fallback
    const keyString = secretKey || process.env.DB_SECRET_KEY || 'randoo-arcade-master-cipher-secret-key-2026';
    const saltString = salt || process.env.DB_SALT || 'randoo-salt';

    // 32-byte master encryption key derived via scrypt
    this.masterKey = crypto.scryptSync(keyString, saltString, 32);

    this.data = {
      users: [],
      sessions: [],
      meta: {
        createdAt: new Date().toISOString(),
        version: '1.0',
        resetVersion: DATA_RESET_VERSION
      }
    };
    this.init();
  }

  resolveDbPath() {
    if (process.env.DB_FILE_PATH) {
      return process.env.DB_FILE_PATH;
    }
    // On Vercel / AWS Lambda / Serverless, root filesystem is read-only; use /tmp
    if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
      return path.join('/tmp', 'arcade_database.enc');
    }
    return path.join(__dirname, 'data', 'arcade_database.enc');
  }

  init() {
    const dir = path.dirname(this.dbFilePath);
    if (!fs.existsSync(dir)) {
      try {
        fs.mkdirSync(dir, { recursive: true });
      } catch (err) {
        console.warn('Could not create DB directory:', dir, err.message);
      }
    }

    // In serverless environments, seed /tmp/arcade_database.enc from bundled data file if needed
    if (!fs.existsSync(this.dbFilePath)) {
      const seedFile = path.join(__dirname, 'data', 'arcade_database.enc');
      if (fs.existsSync(seedFile) && this.dbFilePath !== seedFile) {
        try {
          fs.copyFileSync(seedFile, this.dbFilePath);
        } catch (seedErr) {
          console.warn('Could not copy seed DB file to writable path:', seedErr.message);
        }
      }
    }

    if (fs.existsSync(this.dbFilePath)) {
      this.load();
    } else {
      // Initialize fresh empty encrypted database - real users only, no bots
      this.save();
    }
  }

  countUsers() {
    return (this.data.users || []).filter(u => !isBotUser(u)).length;
  }

  reset() {
    this.data = {
      users: [],
      sessions: [],
      meta: {
        createdAt: new Date().toISOString(),
        version: '1.0',
        resetVersion: DATA_RESET_VERSION
      }
    };
    return this.save();
  }

  save() {
    try {
      const plaintext = Buffer.from(JSON.stringify(this.data), 'utf8');
      const iv = crypto.randomBytes(12); // Standard 96-bit IV for AES-GCM
      const cipher = crypto.createCipheriv('aes-256-gcm', this.masterKey, iv);
      
      const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
      const authTag = cipher.getAuthTag(); // 16-byte GCM authentication tag

      // Format: [12 bytes IV] [16 bytes AuthTag] [Ciphertext]
      const fileBuffer = Buffer.concat([iv, authTag, ciphertext]);
      fs.writeFileSync(this.dbFilePath, fileBuffer);
      return true;
    } catch (err) {
      console.warn('Warning: Failed to write database to disk (keeping in memory):', err.message);
      return false;
    }
  }

  load() {
    try {
      const fileBuffer = fs.readFileSync(this.dbFilePath);
      if (fileBuffer.length < 28) {
        throw new Error('Database file corrupted or too short');
      }

      const iv = fileBuffer.subarray(0, 12);
      const authTag = fileBuffer.subarray(12, 28);
      const ciphertext = fileBuffer.subarray(28);

      const decipher = crypto.createDecipheriv('aes-256-gcm', this.masterKey, iv);
      decipher.setAuthTag(authTag);

      const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      this.data = JSON.parse(plaintext.toString('utf8'));
      // Reset existing installations once; preserve accounts created afterwards.
      if (this.data.meta?.resetVersion !== DATA_RESET_VERSION) {
        this.data = {
          users: [], sessions: [],
          meta: { createdAt: new Date().toISOString(), version: '1.0', resetVersion: DATA_RESET_VERSION }
        };
        if (!this.save()) throw new Error('Could not persist database reset');
      }
      if (!this.data.users) this.data.users = [];
      if (!this.data.sessions) this.data.sessions = [];

      // Purge any dummy bots from older versions
      const initialCount = this.data.users.length;
      this.data.users = this.data.users.filter(u => !isBotUser(u));

      if (this.data.users.length !== initialCount) {
        const userIds = new Set(this.data.users.map(u => u.id));
        this.data.sessions = this.data.sessions.filter(s => userIds.has(s.userId));
        this.save();
      }

      return true;
    } catch (err) {
      console.error('Failed to decrypt database, initializing fresh store:', err.message);
      this.data = { users: [], sessions: [], meta: { createdAt: new Date().toISOString(), resetVersion: DATA_RESET_VERSION } };
      this.save();
      return false;
    }
  }

  // --- USER AUTHENTICATION LOGIC ---

  register(username, password) {
    if (!username || typeof username !== 'string' || username.trim().length < 2) {
      throw new Error('Username must be at least 2 characters long.');
    }
    if (username.trim().length > 25) {
      throw new Error('Username cannot exceed 25 characters.');
    }
    if (!password || password.length < 5) {
      throw new Error('Password must be at least 5 characters long.');
    }

    const cleanUsername = username.trim();
    if (cleanUsername.includes('@')) throw new Error('Use a nickname instead of an email address.');

    // Check existing
    const usernameExists = this.data.users.some(u => u.username.toLowerCase() === cleanUsername.toLowerCase());
    if (usernameExists) {
      throw new Error('This username is already taken. Please choose another.');
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = crypto.scryptSync(password, salt, 64).toString('hex');

    const newUser = {
      id: 'user_' + crypto.randomBytes(8).toString('hex'),
      username: cleanUsername,

      salt,
      passwordHash,
      createdAt: new Date().toISOString(),
      lastActive: new Date().toISOString(),
      stats: {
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
      }
    };

    this.data.users.push(newUser);
    const sessionToken = this.createSession(newUser.id);
    this.save();

    return { user: this.sanitizeUser(newUser), token: sessionToken };
  }

  login(username, password) {
    if (!username || !password) {
      throw new Error('Please enter your username and password.');
    }

    const cleanUser = username.trim().toLowerCase();
    const user = this.data.users.find(u => 
      u.username.toLowerCase() === cleanUser || (u.email && u.email.toLowerCase() === cleanUser)
    );

    if (!user) {
      throw new Error('Invalid username or password.');
    }

    const testHash = crypto.scryptSync(password, user.salt, 64).toString('hex');
    const match = crypto.timingSafeEqual(Buffer.from(testHash, 'hex'), Buffer.from(user.passwordHash, 'hex'));

    if (!match) {
      throw new Error('Invalid username or password.');
    }

    user.lastActive = new Date().toISOString();
    const sessionToken = this.createSession(user.id);
    this.save();

    return { user: this.sanitizeUser(user), token: sessionToken };
  }

  createSession(userId, durationDays = 30) {
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = Date.now() + (durationDays * 24 * 60 * 60 * 1000);
    this.data.sessions.push({ token, userId, expiresAt });
    return token;
  }

  validateSession(token) {
    if (!token) return null;
    const session = this.data.sessions.find(s => s.token === token && s.expiresAt > Date.now());
    if (!session) return null;

    const user = this.data.users.find(u => u.id === session.userId);
    if (!user) return null;

    return this.sanitizeUser(user);
  }

  destroySession(token) {
    if (!token) return false;
    const initialLen = this.data.sessions.length;
    this.data.sessions = this.data.sessions.filter(s => s.token !== token);
    if (this.data.sessions.length !== initialLen) {
      this.save();
      return true;
    }
    return false;
  }

  sanitizeUser(user) {
    return {
      id: user.id,
      username: user.username,
      avatar: user.avatar || null,
      createdAt: user.createdAt,
      lastActive: user.lastActive,
      corners: user.corners,
      competition: competition.record(user),
      stats: rankedStats(user.stats)
    };
  }

  // --- STATS MERGING & UPDATING ---

  syncUserStats(userId, clientStats) {
    const user = this.data.users.find(u => u.id === userId);
    if (!user) return null;

    if (!clientStats || typeof clientStats !== 'object') return this.sanitizeUser(user);

    user.lastActive = new Date().toISOString();
    const uStats = rankedStats(user.stats);
    user.stats = uStats;
    clientStats = rankedStats(clientStats);

    // Merge individual games
    if (clientStats.games && typeof clientStats.games === 'object') {
      for (const [key, g] of Object.entries(clientStats.games)) {
        if (!uStats.games[key]) uStats.games[key] = { played: 0, wins: 0 };
        uStats.games[key].played = Math.max(uStats.games[key].played || 0, g.played || 0);
        if (g.wins !== undefined) {
          uStats.games[key].wins = Math.max(uStats.games[key].wins || 0, g.wins || 0);
        }
        if (g.bestMs && typeof g.bestMs === 'number') {
          if (!uStats.games[key].bestMs || g.bestMs < uStats.games[key].bestMs) {
            uStats.games[key].bestMs = Math.round(g.bestMs);
          }
        }
      }
    }

    user.stats = rankedStats(uStats);
    this.save();
    return this.sanitizeUser(user);
  }

  // Private two-player rooms

  lobby(token, input = {}) {
    const user = this.validateSession(token);
    if (!user) return { status: 401, error: 'Sign in to use multiplayer.' };
    const { action, code, game } = input || {};
    const now = Date.now();
    const rooms = (this.data.lobbies || []).filter(r => r.expires > now);
    let room = rooms.find(r => r.host === user.id || r.guest === user.id);
    const activeCorners = room?.game === 'ugolki' && room.match?.phase === 'playing';
    const ranked = room?.match?.phase === 'playing' && competition.games.includes(room.game);
    let completed, receipt, winner;
    const conflict = error => ({ status: 409, error });

    if (action === 'create' || action === 'join') {
      if (room) return conflict('Leave your current lobby first.');
      if (action === 'create') {
        let invite;
        do {
          invite = crypto.randomBytes(4).toString('hex').toUpperCase();
        } while (rooms.some(r => r.code === invite));
        room = { code: invite, host: user.id, guest: null, game: null, expires: now + 3600000 };
        rooms.push(room);
      } else {
        const target = rooms.find(r => r.code === code);
        if (!target || target.guest) return conflict('This code is invalid, expired or full.');
        room = { ...target, guest: user.id, pairing: crypto.randomUUID() };
        rooms[rooms.indexOf(target)] = room;
      }
    } else if (action === 'leave' || action === 'select') {
      if (!room || room.code !== code) return conflict('Lobby no longer available.');
      const index = rooms.indexOf(room);
      if (action === 'leave') {
        if (ranked) winner = room.host === user.id ? 1 : 0;
        if (activeCorners) {
          const m = room.match;
          completed = Corners.end(m.state, (room.host === user.id ? 1 : 0) ^ m.white, 'Player left');
        }
        if (room.host === user.id) rooms.splice(index, 1);
        else rooms[index] = { ...room, guest: null, match: null, receiptKeys: undefined };
        room = null;
      } else {
        if (room.host !== user.id) return { status: 403, error: 'Only the host can pick a game.' };
        if (ranked) return conflict('Finish your ranked game first.');
        if (!['rps', 'ttt', 'guess', 'dice', 'hangman', 'rtt', 'ugolki'].includes(game)) {
          return { status: 400, error: 'Choose an arcade game.' };
        }
        const variant = game === 'ugolki' ? input.value?.variant ?? 'classic4' : undefined;
        if (game === 'ugolki' && (typeof variant !== 'string' || !Object.hasOwn(Corners.variants, variant))) {
          return conflict('Unknown variant.');
        }
        room = { ...room, game, variant, match: null, receiptKeys: undefined };
        rooms[index] = room;
      }
    } else if (action === 'signal') {
      const { id, value } = input;
      const host = room?.host === user.id;
      if (room?.match?.phase !== 'playing' || room.code !== code || room.match.id !== id ||
          typeof value !== 'string' || value.length > 8192 || !value.startsWith('v=0') ||
          (!host && (!room.offerSDP || input.version !== room.version))) {
        return conflict('Invalid direct connection request.');
      }
      const update = host ? { offerSDP: value, answerSDP: null, version: crypto.randomUUID() }
        : { answerSDP: value };
      const index = rooms.indexOf(room);
      room = { ...room, ...update };
      rooms[index] = room;
    } else if (action === 'ready' || action === 'move') {
      if (!room || room.code !== code || !room.guest || !room.game || room.game !== game) {
        return conflict('Check your lobby and selected game.');
      }
      const next = require('./match').advance(room, user.id === room.host ? 0 : 1, input, now);
      if (next.error) return conflict(next.error);
      const index = rooms.indexOf(room);
      if (ranked && next.phase === 'done') winner = next.winner;
      if (activeCorners && next.phase === 'done') completed = next.state;
      room = { ...room, match: next };
      if (room.game !== 'ugolki' && next.phase === 'playing' && action === 'ready') {
        room.receiptKeys = [0, 1].map(() => crypto.randomBytes(32).toString('hex'));
      }
      // Relay only public states. A hidden simultaneous pick must never leave the server
      // through a receipt. Each player receives only their own verification key.
      if (action === 'move' && room.receiptKeys &&
          (next.phase === 'done' || game === 'guess' || game === 'hangman')) {
        const recipient = room.host === user.id ? 1 : 0;
        const payload = JSON.stringify(require('./match').view(room, recipient));
        const tag = crypto.createHmac('sha256', room.receiptKeys[recipient]).update(payload).digest('base64');
        receipt = {payload, tag};
      }
      if (next.phase === 'done') delete room.receiptKeys;
      rooms[index] = room;
    } else if (action !== 'status') {
      return { status: 400, error: 'Unknown lobby action.' };
    }

    if (action !== 'status') {
      // Drop connection details when a seat empties or a game ends.
      const index = rooms.findIndex(r => r.code === code);
      if (rooms[index]?.version && rooms[index].match?.phase !== 'playing') {
        const { offerSDP, answerSDP, version, ...clean } = rooms[index];
        rooms[index] = clean;
        if (room) room = clean;
      }
      const previous = this.data.lobbies;
      const users = this.data.users;
      if (winner !== undefined) {
        const prior = previous.find(r => r.code === code);
        this.data.users = competition.settle(users, prior, winner);
        if (completed) this.data.users = this.data.users.map(u => {
          const seat = [prior.host, prior.guest].indexOf(u.id);
          if (seat < 0) return u;
          const color = seat ^ prior.match.white;
          const corners = Corners.record(u.corners, completed, color);
          corners.last = {rules: completed.rules, history: completed.history, winner: completed.winner,
            reason: completed.reason, color};
          return {...u, corners};
        });
      }
      this.data.lobbies = rooms;
      if (!this.save()) {
        this.data.users = users;
        this.data.lobbies = previous;
        throw new Error('Could not save lobby');
      }
    }
    const name = id => this.data.users.find(u => u.id === id)?.username;
    const signal = room?.version ? { version: room.version,
      sdp: room.host === user.id ? room.answerSDP : room.offerSDP } : undefined;
    const receiptKey = room?.receiptKeys?.[room.host === user.id ? 0 : 1];
    const personal = this.data.users.find(u => u.id === user.id);
    return { signal, receiptKey, receipt, competition: competition.record(personal), corners: completed || (!room && code && action === 'status') ? this.data.users.find(u=>u.id===user.id)?.corners : undefined, room: room && {
      code: room.code, game: room.game, variant: room.variant, expires: room.expires, pairing: room.pairing,
      corners: room.game === 'ugolki' ? this.data.users.find(u=>u.id===user.id)?.corners : undefined,
      match: require('./match').view(room, user.id === room.host ? 0 : 1),
      isHost: room.host === user.id, host: name(room.host), guest: name(room.guest)
    } || null };
  }

  getLeaderboard(sortBy = 'rating', limit = 25) {
    const list = this.data.users.filter(u => !isBotUser(u)).map(u => {
      const {played,wins,draws,losses,rating} = competition.record(u);
      return {
        id:u.id, username:u.username, avatar:u.avatar || null,
        totalPlayed:played, totalWins:wins, draws, losses, rating,
        winRate: played ? Math.round(wins * 100 / played) : 0
      };
    }).filter(p => p.totalPlayed > 0);
    list.sort((a,b) => (sortBy === 'wins' ? b.totalWins - a.totalWins : 0) ||
      b.rating - a.rating || b.winRate - a.winRate || a.username.localeCompare(b.username));

    return list.slice(0, limit).map((player, idx) => ({
      rank: idx + 1,
      ...player
    }));
  }
}

EncryptedArcadeDB.DATA_RESET_VERSION = DATA_RESET_VERSION;
EncryptedArcadeDB.isBotUser = isBotUser;
EncryptedArcadeDB.BOT_USERNAMES = BOT_USERNAMES;

module.exports = EncryptedArcadeDB;
