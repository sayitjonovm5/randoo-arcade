const { test } = require('node:test');
const assert = require('node:assert/strict');
const R = require('../frontend/ugolki/rules');
const AI = require('../frontend/ugolki/ai');
const { advance } = require('../match');
const DB = require('../database');

function setup(white, black, options = {}) {
  const s = R.createInitialState(options);
  s.board.fill(-1);
  white.forEach((i) => (s.board[i] = 0));
  black.forEach((i) => (s.board[i] = 1));
  s.positions = [R.hashPosition(s)];
  return s;
}

for (const variant of Object.keys(R.variants)) {
  test(variant + ' setup and legal openings', () => {
    const s = R.createInitialState({ variant });
    const n = variant.endsWith('4') ? 12 : 9;
    assert.equal(s.turn, 0);
    for (const p of [0, 1]) {
      assert.equal(s.board.filter((c) => c === p).length, n);
      assert.equal(R.calculateProgress(s, p).home, n);
      assert.equal(R.calculateProgress(s, p).inside, 0);
    }
    assert.equal(s.board[0], 1);
    assert.equal(s.board[63], 0);
    assert.equal(s.board[44], n === 12 ? 0 : -1);
    assert.equal(R.coord(44), 'E3');
    assert.equal(R.coord(19), 'D6');
    const moves = R.getLegalMoves(s);
    assert.ok(moves.length);
    for (const path of moves) assert.ok(R.validateMove(s, path));
    const diag = variant.startsWith('diagonal');
    assert.equal(R.validateMove(s, n === 12 ? [44, 35] : [45, 36]), diag);
    assert.equal(R.validateMove(setup([27], [36], { variant }), [27, 45]), diag);
  });
}
test('steps include backward, exclude wrapping, occupied cells and mixed moves', () => {
  const s = setup([27, 29, 7], [3, 19]);
  assert.deepEqual(R.getLegalSteps(s, 27).sort(), [26, 28, 35]);
  for (const m of [
    [7, 8],
    [7, 9],
    [3, 4],
    [27, 26, 25],
    [27, 28, 30],
    [27, 29],
    [27, 43],
    [27, 11, 12],
    [27, -5],
    [],
    [27],
    [27, '26'],
  ])
    assert.equal(R.validateMove(s, m), false, JSON.stringify(m));
  assert.throws(() => R.applyMove(s, [7, 8]));
  assert.equal(R.applyMove(s, [27, 35]).turn, 1);
});
test('jump graph supports corners, cycles, alternate routes, voluntary stops and both colors', () => {
  const s = setup([0, 1, 10], [8, 17, 62]);
  const a = [0, 2, 18],
    b = [0, 16, 18];
  for (const path of [a, b, [0, 2], [0, 2, 18, 16]]) {
    assert.ok(R.validateMove(s, path));
    const t = R.applyMove(s, path);
    assert.equal(t.board[0], -1);
    assert.equal(t.board[path.at(-1)], 0);
    for (const i of [1, 10, 8, 17]) assert.equal(t.board[i], s.board[i]);
  }
  assert.deepEqual(R.findJumpPath(s, 0, 18, [0, 16]), b);
  assert.equal(R.getLegalMoves(s).filter((p) => p[0] === 0 && p.at(-1) === 18).length, 1);
  for (const bad of [
    [0, 2, 0],
    [0, 2, 18, 16, 0],
    [0, 2, 18, 2],
    [0, 2, 4],
  ])
    assert.ok(!R.validateMove(s, bad));
  assert.deepEqual(R.getLegalJumps(s, [0, 2]), [18]);
  assert.equal(R.findJumpPath(s, 0, 0), null);
  assert.deepEqual(R.getLegalJumps(s, [0, 2, 18, 16]), []);
});
test('long winding jump chains cross the entire board without capture', () => {
  const path = [0, 2, 4, 6, 22, 20, 18, 16, 32, 34, 36, 38, 54, 52, 50, 48];
  const s = setup(
    [0],
    path.slice(1).map((i, n) => (path[n] + i) / 2),
  );
  assert.ok(R.validateMove(s, path));
  assert.equal(R.jumps(path), 15);
  assert.equal(R.findJumpPath(s, 0, 48).length, 16);
  assert.equal(R.applyMove(s, path).board[48], 0);
  s.board[34] = 1;
  assert.ok(!R.validateMove(s, path));
});
test('equal turns allow a final tie, a White win or an immediate Black win', () => {
  const initial = R.createInitialState();
  const white = R.getTargetRegion(initial, 0)
    .filter((i) => i !== 19)
    .concat(27);
  const black = R.getTargetRegion(initial, 1)
    .filter((i) => i !== 44)
    .concat(36);
  const s = setup(white, black);
  const final = R.applyMove(s, [27, 19]);
  assert.ok(final.final);
  assert.equal(final.winner, null);
  assert.ok(R.checkDraw(R.applyMove(final, [36, 44])));
  assert.equal(R.checkVictory(R.applyMove(final, [36, 35])), 0);
  assert.equal(R.applyMove(R.applyMove(s, [27, 28]), [36, 44]).winner, 1);
});
test('personal deadlines apply independently and re-entry loses', () => {
  const s = setup([44], [19], { deadline: 1 });
  assert.equal(R.applyMove(s, [44, 45]).winner, 1);
  const t = R.applyMove(s, [44, 36]);
  assert.equal(t.winner, null);
  assert.equal(R.applyMove(t, [19, 18]).winner, 0);
  assert.equal(R.applyMove(R.applyMove(t, [19, 27]), [36, 44]).winner, 1);
});
test('blocked side loses and optional cap checks complete rounds', () => {
  const s = setup([1, 2, 8, 16, 42], [0]);
  assert.equal(R.applyMove(s, [42, 43]).reason, 'No legal move');
  const t = R.applyMove(R.createInitialState({ limit: 1 }), [44, 36]);
  assert.equal(R.applyMove(t, [19, 27]).reason, 'Turn limit');
});
test('repetition includes side to move, undo and serialization rebuild state', () => {
  const cycle = [
    [44, 36],
    [19, 27],
    [36, 44],
    [27, 19],
  ];
  const s = R.createInitialState();
  assert.notEqual(R.hashPosition(s), R.hashPosition({ ...s, turn: 1 }));
  const t = [...cycle, ...cycle].reduce(R.applyMove, s);
  assert.equal(t.reason, 'Threefold repetition');
  assert.deepEqual(R.deserializeState(R.serializeState(t)), t);
  assert.deepEqual(R.replay(t), t);
  assert.deepEqual(R.applyMove(R.undoMove(t), t.history.at(-1)), t);
  assert.equal(
    [...cycle, ...cycle].reduce(R.applyMove, R.createInitialState({ repetition: false })).winner,
    null,
  );
});
test('all levels, search methods, assignment cost and cancellation', () => {
  assert.equal(AI.assignment([0, 63], [55, 9], false), 3);
  assert.equal(AI.assignment([0, 63], [55, 9], true), 2);
  for (const variant of Object.keys(R.variants)) {
    const s = R.createInitialState({ variant });
    for (const level of [1, 2, 3, 4, 5]) {
      const { move } = AI.choose(s, { level, ms: 25, random: AI.rng(7) });
      assert.ok(R.validateMove(s, move));
    }
    assert.ok(R.validateMove(s, AI.choose(s, { level: 5, ms: 15, method: 'hybrid' }).move));
    assert.throws(() => AI.choose(s, { level: 5, cancelled: () => true }), /Cancelled/);
  }
});
test('online game rejects wrong seat, variant, forged jump, duplicate and stale match', () => {
  const room = { game: 'ugolki', variant: 'classic4' };
  function send(p, action, value, extra = {}) {
    const input = {
      action,
      value,
      id: room.match?.id ?? null,
      moves: room.match?.moves,
      variant: room.variant,
      ...extra,
    };
    const m = advance(room, p, input, 0);
    if (!m.error) room.match = m;
    return m;
  }
  send(0, 'ready');
  send(1, 'ready');
  const id = room.match.id;
  const value = { action: 'play', path: [44, 36] };
  assert.ok(send(1, 'move', value).error);
  assert.ok(send(0, 'move', value, { variant: 'diagonal3' }).error);
  for (const path of [
    [19, 27],
    [44, 28, 12],
    [44, 36, 28],
    [44, 35],
  ])
    assert.ok(send(0, 'move', { action: 'play', path }).error);
  assert.ok(send(0, 'move', { winner: 0, board: [] }).error);
  send(0, 'move', value);
  assert.ok(send(0, 'move', value, { moves: 0 }).error);
  send(1, 'move', { action: 'offer' });
  assert.ok(send(1, 'move', { action: 'accept' }).error);
  assert.equal(send(0, 'move', { action: 'accept' }).winner, -1);
  send(1, 'ready');
  send(0, 'ready');
  assert.equal(room.match.turn, 1);
  assert.ok(send(1, 'move', value, { id }).error);
  assert.equal(send(1, 'move', { action: 'resign' }).winner, 0);
});
test('room restores board, commits results once and prevents offline score injection', () => {
  class Memory extends DB {
    init() {}
    save() {
      return true;
    }
  }
  const db = new Memory();
  const a = db.register('North', 'testpass'),
    b = db.register('South', 'testpass');
  const { code } = db.lobby(a.token, { action: 'create' }).room;
  const post = (who, action, other = {}) =>
    db.lobby(who.token, { action, game: 'ugolki', code, variant: 'classic4', ...other });
  post(b, 'join');
  post(a, 'select');
  post(a, 'ready', { id: null });
  const { id } = post(b, 'ready', { id: null }).room.match;
  assert.equal(post(a, 'select').status, 409);
  const state = post(a, 'move', { id, moves: 0, value: { action: 'play', path: [44, 36] } }).room.match.state;
  assert.deepEqual(post(b, 'status').room.match.state, state);
  assert.equal(post(a, 'status').room.match.turn, 1);
  post(b, 'leave');
  const results = db.validateSession(a.token).corners;
  assert.equal(results.wins, 1);
  assert.equal(results.variants.classic4.fastest, 1);
  assert.equal(results.last.winner, 0);
  assert.equal(results.last.reason, 'Player left');
  assert.deepEqual(R.replay(results.last).board, state.board);
  assert.equal(db.validateSession(b.token).corners.last.color, 1);
  assert.equal(db.validateSession(b.token).corners.losses, 1);
  db.syncUserStats(b.user.id, { games: { ugolki: { played: 100, wins: 99 } } });
  assert.equal(db.getLeaderboard()[0].totalWins, 1);
  assert.equal(db.getLeaderboard()[1].totalWins, 0);
  assert.equal(post(b, 'leave').status, 409);
});

test('direct connection signals stay within active seats and expire on resignation', () => {
  class Memory extends DB { init() {} save() { return true; } }
  const db = new Memory();
  const [host, guest, outsider] = ['North', 'South', 'West'].map(name => db.register(name,'testpass').token);
  const {code} = db.lobby(host,{action:'create'}).room;
  const post = (token,action,extra={}) => db.lobby(token,{action,code,game:'ugolki',variant:'classic4',...extra});
  post(guest,'join');
  post(host,'select');
  post(host,'ready',{id:null});
  const {id} = post(guest,'ready',{id:null}).room.match;
  const offer = {id,value:'v=0 offer'};
  assert.equal(post(outsider,'signal',offer).status,409);
  assert.equal(post(guest,'signal',offer).status,409);
  assert.equal(post(host,'signal',{...offer,id:'old'}).status,409);
  const {signal} = post(host,'signal',offer);
  assert.equal(signal.sdp,null);
  assert.equal(post(guest,'status').signal.sdp,offer.value);
  assert.equal(post(outsider,'status').signal,undefined);
  const answer = {id,version:signal.version,value:'v=0 answer'};
  post(guest,'signal',answer);
  assert.equal(post(host,'status').signal.sdp,answer.value);
  assert.equal(post(host,'status').room.match.moves,0);
  post(host,'move',{id,moves:0,value:{action:'resign'}});
  assert.equal(post(guest,'status').signal,undefined);
  assert.equal(post(host,'signal',offer).status,409);
});
