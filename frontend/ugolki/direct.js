// WebRTC carries only provisional moves. The authenticated lobby remains authoritative.
function createCornerLink(signal, receive) {
  let pc, channel, matchId, version, negotiating;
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
      if (move?.id === matchId && Array.isArray(move.path)) receive(move);
    };
  }
  async function sync(room, remote) {
    const m = room?.match;
    if (room?.game !== 'ugolki' || m?.phase !== 'playing' ||
        sessionStorage.getItem('ug-direct') === 'off' || !window.RTCPeerConnection) return close();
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
  if (room?.game !== 'ugolki' || m?.phase !== 'playing' || move.id !== m.id ||
      move.moves !== m.moves || (m.turn === (room.isHost ? 0 : 1)) !== mine ||
      !Corners.validateMove(m.state,move.path)) return null;
  const state = Corners.applyMove(m.state,move.path);
  if (state.winner !== null) return null;
  return {...room,match:{...m,state,turn:1-m.turn,moves:m.moves+1,offer:m.offer===m.turn?m.offer:null}};
}
