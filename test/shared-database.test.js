const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { createDatabaseService } = require('../shared-database');
const { normalize } = require('../frontend/ranked-stats');

test('ranked statistics exclude historical dice and reaction scores', () => {
  assert.deepEqual(normalize({ totalPlayed: 999, totalWins: 999, bestReactionMs: 100,
    games: { rps: { played: 5, wins: 3 }, dice: { played: 900, wins: 900 }, rtt: { played: 94 } }
  }), { totalPlayed: 5, totalWins: 3, games: {
    rps: { played: 5, wins: 3 }, ttt: { played: 0, wins: 0 },
    guess: { played: 0, wins: 0 }, hangman: { played: 0, wins: 0 }
  } });
});

test('serverless cannot silently use a private temporary database', async () => {
  const db = createDatabaseService({ serverless: true });
  await assert.rejects(db.getLeaderboard(), /Shared database is not configured/);
});

test('independent instances share accounts, sessions and rankings without lost writes', async () => {
  const engine = new PGlite();
  // PGlite is single-connection PostgreSQL; queue transactions like pool clients.
  let tail = Promise.resolve();
  async function acquire() {
    const previous = tail;
    let release;
    tail = new Promise(resolve => { release = resolve; });
    await previous;
    return { query: (sql, args) => engine.query(sql, args), release };
  }
  const pool = {
    connect: acquire,
    async query(sql, args) {
      const client = await acquire();
      try { return await client.query(sql, args); } finally { client.release(); }
    }
  };
  try {
    const a = createDatabaseService({ pool });
    const b = createDatabaseService({ pool });
    const [alice, bob] = await Promise.all([
      a.register('Alice', 'password-1'), b.register('Bob', 'password-2')
    ]);
    const created = await a.lobby(alice.token, { action: 'create' });
    const code = created.room.code;
    const join = { action: 'join', code };
    assert.equal((await b.lobby(null, join)).status, 401);
    assert.equal((await b.lobby(alice.token, join)).status, 409);
    assert.equal((await b.lobby(bob.token, join)).room.guest, 'Bob');
    const select = { action: 'select', code, game: 'ttt' };
    assert.equal((await b.lobby(bob.token, select)).status, 403);
    assert.equal((await a.lobby(alice.token, { ...select, game: 'invalid' })).status, 400);
    await a.lobby(alice.token, select);
    assert.equal((await b.lobby(bob.token, { action: 'status' })).room.game, 'ttt');
    const ready = { action: 'ready', code, game: 'ttt', id: null };
    await Promise.all([a.lobby(alice.token, ready), b.lobby(bob.token, ready)]);
    const { match } = (await a.lobby(alice.token, { action: 'status' })).room;
    assert.equal(match.phase, 'playing');
    const token = match.turn === 0 ? alice.token : bob.token;
    const move = { ...ready, id: match.id, action: 'move', moves: 0 };
    const results = await Promise.all([
      a.lobby(token, { ...move, value: 0 }), b.lobby(token, { ...move, value: 1 })
    ]);
    assert.equal(results.filter(r => r.status === 409).length, 1);
    const confirmed = (await b.lobby(bob.token, { action: 'status' })).room.match;
    assert.equal(confirmed.moves, 1);
    assert.equal(confirmed.board.filter(cell => cell !== null).length, 1);
    await b.lobby(bob.token, { action: 'leave', code });
    await b.lobby(bob.token, join);
    await a.lobby(alice.token, { action: 'leave', code });
    assert.equal((await b.lobby(bob.token, { action: 'status' })).room, null);
    assert.equal((await b.validateSession(alice.token)).username, 'Alice');
    await Promise.all([
      a.syncUserStats(alice.user.id, { totalWins: 1000, games: { rps: { played: 5, wins: 3 }, dice: { played: 999, wins: 999 } } }),
      b.syncUserStats(bob.user.id, { games: { hangman: { played: 6, wins: 4 }, rtt: { played: 100 } } })
    ]);
    for (const instance of [a, b, createDatabaseService({ pool })]) {
      const list = await instance.getLeaderboard();
      assert.deepEqual(list.map(p => [p.username, p.totalPlayed, p.totalWins]), [['Alice', 1, 1], ['Bob', 1, 0]]);
      assert.equal(list[0].bestReactionMs, undefined);
    }
    await assert.rejects(a.register('alice', 'password-3'), /already taken/);
    assert.equal(await b.countUsers(), 2);
    assert.equal((await b.login('Alice', 'password-1')).user.id, alice.user.id);
    await a.destroySession(alice.token);
    assert.equal(await b.validateSession(alice.token), null);
    const { rows } = await pool.query('SELECT payload FROM randoo_store WHERE id = 1');
    assert.equal(Buffer.from(rows[0].payload).includes(Buffer.from('Alice')), false);

    // Test database reset on shared PostgreSQL instance
    await a.reset();
    assert.equal(await b.countUsers(), 0);
    assert.deepEqual(await b.getLeaderboard(), []);
  } finally { await engine.close(); }
});

test('leaderboard strictly excludes bots from rankings and user count', async t => {
  const EncryptedArcadeDB = require('../database');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'randoo-leaderboard-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const db = new EncryptedArcadeDB(path.join(directory, 'test.enc'));

  // Register real user
  await db.register('RealPlayer', 'password-123');

  // Manually insert bot users into memory to simulate legacy bot data
  db.data.users.push({
    id: 'user_bot1',
    username: 'NeoGamer',
    isBot: true,
    stats: { totalPlayed: 50, totalWins: 45, games: { rps: { played: 50, wins: 45 } } }
  });
  db.data.users.push({
    id: 'user_bot2',
    username: 'ArcadeMaster',
    stats: { totalPlayed: 100, totalWins: 90, games: { rps: { played: 100, wins: 90 } } }
  });
  db.data.users.push({
    id: 'user_bot3',
    username: 'RandomPlayer',
    email: 'bot@randoo.net',
    stats: { totalPlayed: 20, totalWins: 15, games: { rps: { played: 20, wins: 15 } } }
  });

  for (const user of db.data.users) user.corners = { played: 1, wins: 1 };
  const leaderboard = db.getLeaderboard();
  assert.equal(leaderboard.length, 1);
  assert.equal(leaderboard[0].username, 'RealPlayer');
  assert.equal(db.countUsers(), 1);

  // Clean reset
  db.reset();
  assert.equal(db.countUsers(), 0);
  assert.equal(db.getLeaderboard().length, 0);
});
