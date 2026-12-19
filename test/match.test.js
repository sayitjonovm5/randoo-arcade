const { test } = require('node:test');
const assert = require('node:assert/strict');
const { advance, view } = require('../match');

function start(game) {
  const room = { game };
  const input = { action: 'ready', id: null };
  room.match = advance(room, 0, input, 0);
  assert.equal(room.match.phase, 'waiting');
  room.match = advance(room, 1, input, 0);
  assert.equal(room.match.phase, 'playing');
  return room;
}

function move(room, player, value, time = 0) {
  const { id, moves } = room.match;
  const result = advance(room, player, { action: 'move', id, moves, value }, time);
  if (!result.error) room.match = result;
  return result;
}

test('hands stay private until reveal and rematches reject stale moves', () => {
  const room = start('rps');
  const id = room.match.id;
  assert.ok(move(room, 0, 3).error);
  move(room, 0, 0);
  assert.equal(view(room, 1).mine, null);
  assert.equal(view(room, 1).picks, undefined);
  assert.ok(move(room, 0, 2).error);
  assert.equal(move(room, 1, 2).winner, 0);
  for (const i of [1,0]) room.match = advance(room, i, { action: 'ready', id }, 0);
  assert.notEqual(room.match.id, id);
  assert.ok(advance(room, 0, { action: 'move', id, value: 1 }, 0).error);
});

test('dice are server generated and cannot be rerolled', () => {
  const room = start('dice');
  move(room, 1, 99);
  assert.ok(move(room, 1).error);
  const { picks, winner } = move(room, 0);
  assert.ok(picks.every(n => n >= 1 && n <= 6));
  assert.equal(winner, picks[0] === picks[1] ? -1 : picks[0] > picks[1] ? 0 : 1);
});

test('tic tac toe enforces turns and occupied cells', () => {
  const room = start('ttt');
  const first = room.match.turn;
  assert.ok(move(room, 1-first, 0).error);
  move(room, first, 0);
  assert.ok(move(room, 1-first, 0).error);
  for (const i of [3,1,4,2]) move(room, room.match.turn, i);
  assert.equal(room.match.winner, first);
  assert.ok(move(room, 1-first, 5).error);
});

test('guess range narrows without disclosing the target', () => {
  const room = start('guess');
  room.match.secret = 42;
  assert.equal(view(room, 0).secret, undefined);
  move(room, room.match.turn, 50);
  assert.equal(room.match.high, 49);
  assert.ok(move(room, room.match.turn, 50).error);
  const player = room.match.turn;
  assert.equal(move(room, player, 42).winner, player);
});

test('hangman awards repeated letters once and shares misses', () => {
  const room = start('hangman');
  room.match.secret = 'PARROT';
  const player = room.match.turn;
  move(room, player, 'R');
  assert.equal(view(room, 1-player).word, '__RR__');
  assert.equal(view(room, player).secret, undefined);
  assert.ok(move(room, 1-player, 'R').error);
  for (const c of 'BCDEFG') move(room, room.match.turn, c);
  assert.equal(room.match.points[player], 2);
  assert.equal(room.match.winner, player);
  assert.equal(view(room, player).word, 'PARROT');
});

test('reaction duel resolves false starts and first valid tap', () => {
  const room = start('rtt');
  assert.equal(move(room, 0, 'tap', room.match.cue-1).winner, 1);
  const next = start('rtt');
  assert.equal(move(next, 0, 'tap', next.match.cue+250).winner, 0);
  assert.ok(move(next, 1, 'tap', next.match.cue+260).error);
});
