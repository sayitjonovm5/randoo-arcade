// WebRTC carries only provisional moves. The authenticated lobby remains authoritative.
function createMatchLink(signal, receive) {
  let pairing, pc, channel, matchId, version, negotiating;
  function label() {
    const tag = document.querySelector('.ug-link');
    if (tag) tag.textContent = channel?.readyState === 'open' ? 'Direct connection' : 'Server connection';
  }
  function close() {
    pc?.close();
    pc = channel = matchId = version = negotiating = null;
    label();
  }
  function attach(peer, dc) {
    if (pc !== peer || channel) return dc.close();
    channel = dc;
    dc.onopen = dc.onclose = label;
    dc.onmessage = ({data}) => {
      if (peer !== pc || typeof data !== 'string' || data.length > 1024) return;
      let move;
      try { move = JSON.parse(data); } catch { return; }
      if (matchId && move?.id === matchId) receive(move);
    };
  }
  async function sync(room, remote) {
    const m = room?.match;
    if (!room?.guest ||
        sessionStorage.getItem('ug-direct') === 'off' || !window.RTCPeerConnection) return close();
    // Keep a connected pair warm across rounds, never across guest changes.
    if (pairing !== room.pairing) close();
    pairing = room.pairing;
    if (channel?.readyState === 'open' && pairing && (!remote?.version || remote.version === version)) {
      matchId = m?.phase === 'playing' ? m.id : null;
      return;
    }
    if (m?.phase !== 'playing') return close();
    if (m.id !== matchId || (!room.isHost && remote?.version && version && remote.version !== version)) close();
    matchId = m.id;
    if (negotiating) return;
    if (pc && room.isHost && remote?.sdp && !pc.remoteDescription && remote.version === version) {
      const current = pc;
      negotiating = true;
      try { await current.setRemoteDescription({type:'answer', sdp:remote.sdp}); }
      catch { if (pc === current) close(); }
      finally { if (pc === current) negotiating = false; }
      return;
    }
    if (pc || (!room.isHost && !remote?.sdp)) return;
    let peer;
    try {
      negotiating = true;
      peer = pc = new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
      if (room.isHost) attach(peer, peer.createDataChannel('moves'));
      else {
        version = remote.version;
        peer.ondatachannel = e => attach(peer,e.channel);
        await peer.setRemoteDescription({type:'offer',sdp:remote.sdp});
      }
      await peer.setLocalDescription();
      if (peer.iceGatheringState !== 'complete') await new Promise(resolve => {
        peer.onicegatheringstatechange = () => {if (peer.iceGatheringState === 'complete') resolve();};
        setTimeout(resolve, 800);
      });
      if (pc !== peer) return;
      const reply = await signal({action:'signal',code:room.code,id:m.id,version,value:peer.localDescription.sdp});
      if (pc === peer) version = reply.signal.version;
    } catch {
      if (peer === pc) peer?.close();
    } finally {
      if (peer === pc) negotiating = false;
    }
  }
  function send(move) {
    if (channel?.readyState === 'open') {
      try { channel.send(JSON.stringify(move)); } catch { /* Normal server sync continues. */ }
    }
  }
  return {sync,send,close,label};
}

// Project a single legal move. Never declare a result from a peer message.
function previewCorner(room, move, mine) {
  const m = room?.match;
  if (!room?.guest || move.id !== m.id ||
      move.moves !== m.moves || (m.turn === (room.isHost ? 0 : 1)) !== mine ||
      !Corners.validateMove(m.state,move.path)) return null;
  const state = Corners.applyMove(m.state,move.path);
  if (state.winner !== null) return null;
  return {...room,match:{...m,state,turn:1-m.turn,moves:m.moves+1,offer:m.offer===m.turn?m.offer:null}};
}

// Only public inputs belong on the peer channel. For simultaneous games even
// the choice itself is private until both players have committed.
function publicMove(room, value) {
  const {game, match: m} = room;
  const move = {id:m.id, moves:m.moves};
  if (game === 'ugolki') return value?.action === 'play' ? {...move,path:value.path} : null;
  if (['ttt','guess','hangman'].includes(game)) move.value = value;
  return move;
}

function previewMove(room, move, mine) {
  if (!move) return null;
  if (room.game === 'ugolki') return previewCorner(room, move, mine);
  const m = room.match;
  const i = move.value;
  if (room.game !== 'ttt' || m?.phase !== 'playing' || m.id !== move.id || m.moves !== move.moves ||
      (m.turn === (room.isHost ? 0 : 1)) !== mine || !Number.isInteger(i) || m.board[i] !== null) return null;
  const board = m.board.slice();
  board[i] = m.turn;
  // Stop input on a possible win or draw until the server confirms the result.
  const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  const checking = m.moves === 8 || lines.some(line => line.every(n => board[n] === m.turn));
  const match = {...m,board,moves:m.moves+1,last:i,turn:1-m.turn};
  if (checking) Object.assign(match,{checking:true,turn:null});
  return {...room,match};
}

function activityText(room, move, mine) {
  const m = room.match;
  const seat = room.isHost ? 0 : 1;
  if (!move || m?.phase !== 'playing' || m.id !== move.id || m.moves !== move.moves) return '';
  const actor = mine ? 'You' : 'Opponent';
  if (m.locked) {
    if (m.locked[mine ? seat : 1-seat]) return '';
    if (room.game === 'rps') return actor + ' locked in';
    if (room.game === 'dice') return mine ? 'Rolling…' : 'Opponent rolled';
    if (room.game === 'rtt') return actor + ' tapped';
  }
  if ((m.turn === seat) !== mine) return '';
  const v = move.value;
  if (room.game === 'guess' && Number.isInteger(v) && v >= m.low && v <= m.high) return actor + ' guessed ' + v;
  if (room.game === 'hangman' && typeof v === 'string' && /^[A-Z]$/.test(v) && !m.letters.includes(v))
    return actor + ' picked ' + v;
  return '';
}

if (typeof module !== 'undefined') module.exports = {previewMove, publicMove, activityText};

// Authenticate relayed results with the recipient-only key from the lobby.
// Unsupported browsers, dropped packets and invalid messages fall back to polling.
async function verifyMatchReceipt(key, receipt) {
  try {
    const bytes = new TextEncoder();
    const verifier = await crypto.subtle.importKey('raw', bytes.encode(key),
      {name:'HMAC',hash:'SHA-256'}, false, ['verify']);
    const tag = Uint8Array.from(atob(receipt.tag), c => c.charCodeAt(0));
    if (await crypto.subtle.verify('HMAC', verifier, tag, bytes.encode(receipt.payload)))
      return JSON.parse(receipt.payload);
  } catch { /* Ignore untrusted data. */ }
  return null;
}
if (typeof module !== 'undefined') module.exports.verifyMatchReceipt = verifyMatchReceipt;
