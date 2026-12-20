const {test} = require('node:test');
const assert = require('node:assert/strict');
const DB = require('../database');
const {settle,record,games} = require('../competition');

test('ranked games use opponent strength, keep old verified records and separate draws', () => {
  assert.deepEqual(games, ['ttt','hangman','ugolki']);
  const room = {host:'a',guest:'b',game:'ttt'};
  const users = [{id:'a',corners:{played:3,wins:1,draws:1}},{id:'b'}];
  const won = settle(users,room,0);
  assert.deepEqual(won.map(u=>record(u).rating),[1016,984]);
  assert.equal(record(won[0]).played,4);
  assert.equal(record(won[0]).games.ugolki.losses,1);
  const upset = settle(won,room,1);
  assert.ok(record(upset[1]).rating > 1000);
  const drawn = settle(won,room,-1);
  assert.equal(record(drawn[1]).games.ttt.draws,1);
  assert.equal(record(drawn[1]).wins,0);
  assert.equal(record(drawn[0]).rating + record(drawn[1]).rating,2000);
});

test('repeated reaction games cannot qualify, and a ranked draw counts only once', () => {
  class Memory extends DB {init(){} save(){return true;}}
  const db = new Memory();
  const seats = ['Alice','Boris'].map(n=>db.register(n,'password-1').token);
  const {code} = db.lobby(seats[0],{action:'create'}).room;
  let game = 'rtt', id = null;
  const post = (seat, action, extra={})=>db.lobby(seats[seat], {action,code,game,id,...extra});
  post(1,'join');
  post(0,'select');
  for(let i=0;i<5;i++){
    post(0,'ready');
    id = post(1,'ready').room.match.id;
    post(0,'move',{value:'early'});
  }
  assert.deepEqual(db.getLeaderboard(),[]);
  game = 'ttt';
  post(0,'select');
  id = null;
  post(0,'ready');
  let match = post(1,'ready').room.match;
  id = match.id;
  for (const value of [0,1,2,4,3,5,7,6,8]) {
    match = post(match.turn,'move',{moves:match.moves,value}).room.match;
  }
  assert.equal(match.winner,-1);
  assert.equal(post(0,'move',{moves:8,value:8}).status,409);
  for (const row of db.getLeaderboard()) {
    assert.equal(row.totalPlayed,1);
    assert.equal(row.draws,1);
    assert.equal(row.rating,1000);
  }
});
