const {test} = require('node:test');
const assert = require('node:assert/strict');
const {previewMove, publicMove, activityText, verifyMatchReceipt} = require('../frontend/direct');
const DB = require('../database');

test('tic-tac-toe previews validate revision, turn and occupancy, and leave results to server', () => {
  const room = {game:'ttt', isHost:true, match:{id:'abc', phase:'playing', moves:4, turn:0,
    board:[0,0,null,1,1,null,null,null,null]}};
  const move = publicMove(room, 2);
  for (const bad of [{value:0},{value:9},{value:'2'},{moves:3},{id:'old'}])
    assert.equal(previewMove(room, {...move,...bad}, true), null);
  assert.equal(previewMove(room, move, false), null);
  const next = previewMove(room, move, true).match;
  assert.equal(next.turn, null);
  assert.equal(next.winner, undefined);
  assert.equal(next.board[2], 0);
  assert.equal(room.match.board[2], null);
  assert.equal(previewMove(room, publicMove(room, 5), true).match.turn, 1);
});

test('private moves expose only activity and repeated or invalid guesses are ignored', () => {
  const match = {id:'abc',phase:'playing', moves:0,turn:1,locked:[false,false]};
  for (const game of ['dice','rps','rtt']) {
    const room = {game,match,isHost:true};
    assert.deepEqual(publicMove(room,0),publicMove(room,1));
    assert.ok(activityText(room,publicMove(room,1),false));
  }
  const room = {game:'hangman',match:{...match,locked:null,letters:'A'},isHost:true};
  for (const bad of ['A','ABC',3]) assert.equal(activityText(room,publicMove(room,bad),false),'');
  assert.equal(activityText(room,publicMove(room,'B'),false),'Opponent picked B');
});

test('verified result relay excludes pending hands and rejects altered or wrong-seat results', async () => {
  class Memory extends DB { init() {} save() { return true; } }
  const db = new Memory();
  const [a,b] = ['First','Second'].map(name=>db.register(name,'testpass').token);
  const {code}=db.lobby(a,{action:'create'}).room;
  const post=(token,action,extra={})=>db.lobby(token,{action,code,game:'rps',id:null,...extra});
  post(b,'join');
  post(a,'select');
  post(a,'ready');
  const second=post(b,'ready');
  const {id}=second.room.match;
  const first=post(a,'move',{id,value:0});
  assert.equal(first.receipt,undefined);
  assert.equal(post(b,'status').room.match.picks,undefined);
  const {receipt}=post(b,'move',{id,value:1});
  assert.equal((await verifyMatchReceipt(first.receiptKey,receipt)).winner,1);
  assert.equal(await verifyMatchReceipt(second.receiptKey,receipt),null);
  assert.equal(await verifyMatchReceipt(first.receiptKey,{...receipt,payload:'{}'}),null);
});
